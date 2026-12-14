import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { submitAssessment } from "@/app/actions/lms";
import { fmtDate, KIND_LABEL } from "@/lib/format";

type Q = { id: string; kind: string; prompt: string; choices: string[]; points: number; position: number; answer_keys?: { answer_index: number } | null };

export default async function Assessment({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { profile, supabase } = await requireProfile();
  const { data: a } = await supabase.from("assessments").select("*, classes(id, code, teacher_id), rubrics(name, criteria), questions(*)").eq("id", id).single();
  if (!a) notFound();
  const isTeacher = a.classes.teacher_id === profile.id;
  const qs = ((a.questions ?? []) as Q[]).sort((x, y) => x.position - y.position);
  const total = qs.reduce((t, q) => t + q.points, 0);
  const rubric = a.rubrics as { name: string; criteria: { name: string; description: string; max: number }[] } | null;

  let keys = new Map<string, number>();
  if (isTeacher) {
    const { data } = await supabase.from("answer_keys").select("question_id, answer_index").in("question_id", qs.map((q) => q.id));
    keys = new Map((data ?? []).map((k) => [k.question_id, k.answer_index]));
  } else {
    const { data: existing } = await supabase.from("submissions").select("id").eq("assessment_id", id).eq("student_id", profile.id).maybeSingle();
    if (existing) redirect(`/submissions/${existing.id}`);
  }

  return (
    <>
      <p className="muted"><Link href={`/classes/${a.classes.id}?tab=assessments`}>{a.classes.code}</Link></p>
      <h1>{a.title}</h1>
      <p className="sub">{KIND_LABEL[a.kind]} · {total} points · Due {fmtDate(a.due_at)}{isTeacher && !a.published && " · Draft, not visible to students"}</p>
      {a.instructions && <p style={{ whiteSpace: "pre-wrap" }}>{a.instructions}</p>}
      {isTeacher ? (
        <>
          <p><Link className="btn" href={`/classes/${a.classes.id}?tab=submissions`}>See submissions</Link></p>
          {qs.map((q, i) => (
            <div key={q.id} className="q">
              <div className="row"><b className="sp">{i + 1}. {q.prompt}</b><span className="pill">{q.points} pts</span></div>
              {q.kind === "mcq" ? (
                <ol type="A">{q.choices.map((c, k) => <li key={k} style={keys.get(q.id) === k ? { fontWeight: 700, color: "var(--ok)" } : undefined}>{c}{keys.get(q.id) === k && " (correct)"}</li>)}</ol>
              ) : <p className="muted">{q.kind === "essay" ? "Essay" : "Short answer"}{rubric ? `, graded with "${rubric.name}"` : ""}</p>}
            </div>
          ))}
        </>
      ) : (
        <form action={submitAssessment}>
          <input type="hidden" name="assessment_id" value={id} />
          {qs.map((q, i) => (
            <div key={q.id} className="q">
              <div className="row"><b className="sp">{i + 1}. {q.prompt}</b><span className="pill">{q.points} pts</span></div>
              {q.kind === "mcq" ? (
                q.choices.map((c, k) => (
                  <label key={k} className="opt"><input type="radio" name={`q_${q.id}`} value={k} required />{c}</label>
                ))
              ) : (
                <>
                  <textarea name={`q_${q.id}`} required aria-label={`Answer to question ${i + 1}`} style={{ minHeight: q.kind === "essay" ? 220 : 90, marginTop: 10 }} />
                  {rubric && (
                    <details style={{ marginTop: 8 }}>
                      <summary className="muted">How this is graded</summary>
                      {rubric.criteria.map((c) => <div key={c.name} className="muted">{c.name} ({c.max}): {c.description}</div>)}
                    </details>
                  )}
                </>
              )}
            </div>
          ))}
          <p className="muted">You can submit once. Multiple choice is scored right away; written answers are graded by your teacher.</p>
          <button className="btn p">Submit</button>
        </form>
      )}
    </>
  );
}
