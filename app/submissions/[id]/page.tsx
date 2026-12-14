import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import Grader from "@/components/Grader";

type Q = { id: string; kind: string; prompt: string; choices: string[]; points: number; position: number };
type Crit = { name: string; max: number; score: number; comment: string };

export default async function Submission({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { profile, supabase } = await requireProfile();
  const { data: s } = await supabase
    .from("submissions")
    .select("*, profiles(full_name), assessments(id, title, class_id, classes(code, teacher_id), rubrics(name, criteria), questions(*)), answers(*)")
    .eq("id", id)
    .single();
  if (!s) notFound();
  const a = s.assessments;
  const isTeacher = a.classes.teacher_id === profile.id;
  const qs = ((a.questions ?? []) as Q[]).sort((x, y) => x.position - y.position);
  const total = qs.reduce((t, q) => t + q.points, 0);
  const answerFor = (qid: string) => (s.answers ?? []).find((x: { question_id: string }) => x.question_id === qid);
  const graded = s.status === "graded";

  if (isTeacher) {
    const ids = (s.answers ?? []).map((x: { id: string }) => x.id);
    const { data: drafts } = ids.length ? await supabase.from("grading_drafts").select("*").in("answer_id", ids) : { data: [] };
    const { data: keyRows } = await supabase.from("answer_keys").select("question_id, answer_index").in("question_id", qs.map((q) => q.id));
    const keys = Object.fromEntries((keyRows ?? []).map((k) => [k.question_id, k.answer_index]));
    return (
      <>
        <p className="muted"><Link href={`/classes/${a.class_id}?tab=submissions`}>{a.classes.code} submissions</Link></p>
        <h1>{s.profiles?.full_name}</h1>
        <p className="sub">{a.title} · submitted {fmtDate(s.submitted_at)}{graded && ` · released ${Number(s.total)}/${total}`}</p>
        <Grader
          submissionId={id}
          rubric={(a.rubrics?.criteria ?? []) as { name: string; description: string; max: number }[]}
          items={qs.map((q) => {
            const an = answerFor(q.id);
            const d = (drafts ?? []).find((x) => x.answer_id === an?.id);
            return {
              answerId: an?.id ?? "",
              kind: q.kind,
              prompt: q.prompt,
              points: q.points,
              choices: q.choices,
              correct: keys[q.id] ?? null,
              response: an?.response ?? "",
              score: an?.score === null || an?.score === undefined ? null : Number(an.score),
              feedback: an?.feedback ?? "",
              criteria: (an?.criteria as Crit[] | null) ?? null,
              draft: d ? { score: Number(d.score), feedback: d.feedback, criteria: d.criteria as Crit[] } : null,
            };
          })}
        />
      </>
    );
  }

  const { data: keyRows } = graded ? await supabase.rpc("review_key", { p_submission: id }) : { data: [] };
  const keys = new Map(((keyRows ?? []) as { question_id: string; answer_index: number }[]).map((k) => [k.question_id, k.answer_index]));
  return (
    <>
      <p className="muted"><Link href={`/classes/${a.class_id}?tab=assessments`}>{a.classes.code}</Link></p>
      <h1>{a.title}</h1>
      <p className="sub">{graded ? <>Score: <b>{Number(s.total)}/{total}</b> ({total ? Math.round((100 * Number(s.total)) / total) : 0}%)</> : "Submitted. Multiple choice is scored; written answers are waiting for your teacher."}</p>
      {qs.map((q, i) => {
        const an = answerFor(q.id);
        const show = q.kind === "mcq" || graded;
        return (
          <div key={q.id} className="q">
            <div className="row"><b className="sp">{i + 1}. {q.prompt}</b><span className="pill">{show && an?.score !== null ? Number(an?.score) : "·"}/{q.points}</span></div>
            {q.kind === "mcq" ? (
              <div className="muted">
                Your answer: {q.choices[Number(an?.response)] ?? "(none)"}
                {keys.has(q.id) && (keys.get(q.id) === Number(an?.response) ? <> <span className="pill ok">Correct</span></> : <> · Correct answer: {q.choices[keys.get(q.id)!]}</>)}
              </div>
            ) : (
              <>
                <div className="ans" style={{ marginTop: 8 }}>{an?.response}</div>
                {graded && (an?.criteria as Crit[] | null)?.map((c) => (
                  <div key={c.name} className="crit"><div><b>{c.name}</b>{c.comment && <div className="muted">{c.comment}</div>}</div><b className="n">{c.score}/{c.max}</b></div>
                ))}
                {graded && an?.feedback && <div className="fb">{an.feedback}</div>}
              </>
            )}
          </div>
        );
      })}
    </>
  );
}
