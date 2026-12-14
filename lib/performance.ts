import type { SupabaseClient } from "@supabase/supabase-js";

export type ClassPerformance = Awaited<ReturnType<typeof classPerformance>>;

/** Per-student averages, per-assessment averages and multiple-choice item analysis for one class. */
export async function classPerformance(supabase: SupabaseClient, classId: string) {
  const [{ data: cls }, { data: roster }, { data: assessments }] = await Promise.all([
    supabase.from("classes").select("code, title").eq("id", classId).single(),
    supabase.from("enrollments").select("student_id, profiles(full_name)").eq("class_id", classId),
    supabase.from("assessments").select("id, title, due_at, published, questions(id, kind, prompt, points, position, answer_keys(answer_index))").eq("class_id", classId).order("created_at"),
  ]);
  const aIds = (assessments ?? []).map((a) => a.id);
  const { data: subs } = aIds.length
    ? await supabase.from("submissions").select("id, assessment_id, student_id, status, total, answers(question_id, response)").in("assessment_id", aIds)
    : { data: [] as never[] };

  const maxOf = new Map((assessments ?? []).map((a) => [a.id, (a.questions ?? []).reduce((t, q) => t + q.points, 0)]));
  const pct = (s: { assessment_id: string; total: number | null }) => {
    const m = maxOf.get(s.assessment_id) || 0;
    return m ? Math.round((100 * Number(s.total ?? 0)) / m) : 0;
  };
  const now = Date.now();

  const students = (roster ?? []).map((r) => {
    const mine = (subs ?? []).filter((s) => s.student_id === r.student_id);
    const graded = mine.filter((s) => s.status === "graded");
    const missing = (assessments ?? []).filter(
      (a) => a.published && a.due_at && new Date(a.due_at).getTime() < now && !mine.some((s) => s.assessment_id === a.id),
    ).length;
    return {
      id: r.student_id,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      name: ((r as any).profiles?.full_name as string) || "Student",
      average: graded.length ? Math.round(graded.reduce((t, s) => t + pct(s), 0) / graded.length) : null,
      graded: graded.length,
      missing,
    };
  });

  const perAssessment = (assessments ?? []).map((a) => {
    const ss = (subs ?? []).filter((s) => s.assessment_id === a.id);
    const g = ss.filter((s) => s.status === "graded");
    const items = (a.questions ?? [])
      .filter((q) => q.kind === "mcq")
      .sort((x, y) => x.position - y.position)
      .map((q) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const key = (q as any).answer_keys?.answer_index ?? (q as any).answer_keys?.[0]?.answer_index;
        const answered = ss.map((s) => s.answers?.find((x) => x.question_id === q.id)).filter(Boolean);
        const correct = answered.filter((x) => Number(x!.response) === key).length;
        return { prompt: q.prompt, percentCorrect: answered.length ? Math.round((100 * correct) / answered.length) : null };
      });
    return {
      id: a.id,
      title: a.title,
      submissions: ss.length,
      toGrade: ss.length - g.length,
      average: g.length ? Math.round(g.reduce((t, s) => t + pct(s), 0) / g.length) : null,
      items,
    };
  });

  const withAvg = students.filter((s) => s.average !== null);
  return {
    course: `${cls?.code ?? ""} ${cls?.title ?? ""}`.trim(),
    classAverage: withAvg.length ? Math.round(withAvg.reduce((t, s) => t + (s.average ?? 0), 0) / withAvg.length) : null,
    students: students.sort((a, b) => (b.average ?? -1) - (a.average ?? -1)),
    assessments: perAssessment,
  };
}
