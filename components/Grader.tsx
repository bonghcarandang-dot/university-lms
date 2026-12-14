"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { aiGradeAnswer, releaseGrades } from "@/app/actions/lms";

type Crit = { name: string; max: number; score: number; comment: string };
type Item = {
  answerId: string;
  kind: string;
  prompt: string;
  points: number;
  choices: string[];
  correct: number | null;
  response: string;
  score: number | null;
  feedback: string;
  criteria: Crit[] | null;
  draft: { score: number; feedback: string; criteria: Crit[] } | null;
};
type Rubric = { name: string; description: string; max: number }[];

/** Rubric criteria to use for an item: the released grade, then the AI draft, then empty. */
function initialCriteria(it: Item, rubric: Rubric): Crit[] {
  const src = it.criteria ?? it.draft?.criteria ?? null;
  const base = rubric.length ? rubric : [{ name: "Overall quality", description: "", max: it.points }];
  return base.map((c, i) => {
    const g = src?.find((x) => x.name === c.name) ?? src?.[i];
    return { name: c.name, max: c.max, score: g?.score ?? NaN, comment: g?.comment ?? "" };
  });
}

export default function Grader({ submissionId, rubric, items }: { submissionId: string; rubric: Rubric; items: Item[] }) {
  const router = useRouter();
  const [state, setState] = useState(() =>
    items.map((it) => ({
      crit: initialCriteria(it, rubric),
      feedback: it.feedback || it.draft?.feedback || "",
      fromAI: !it.criteria && !!it.draft,
    })),
  );
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();

  const scoreOf = (i: number) => {
    const it = items[i];
    if (it.kind === "mcq") return it.score ?? 0;
    const c = state[i].crit;
    if (c.some((x) => Number.isNaN(x.score))) return null;
    const max = c.reduce((t, x) => t + x.max, 0) || 1;
    return Math.round((c.reduce((t, x) => t + x.score, 0) * it.points * 10) / max) / 10;
  };

  const gradeWithAI = async (i: number) => {
    setBusy(i);
    setError("");
    const r = await aiGradeAnswer(items[i].answerId);
    setBusy(null);
    if (r.error || !r.grade) return setError(r.error ?? "Grading failed");
    setState((s) => s.map((x, k) => (k === i ? { crit: r.grade.criteria, feedback: r.grade.feedback, fromAI: true } : x)));
  };

  const release = () =>
    start(async () => {
      setError("");
      setMsg("");
      const written = items.map((it, i) => ({ it, i })).filter(({ it }) => it.kind !== "mcq");
      if (written.some(({ i }) => scoreOf(i) === null)) return setError("Score every criterion first, or use Grade with AI.");
      const r = await releaseGrades({
        submissionId,
        answers: written.map(({ it, i }) => ({ id: it.answerId, score: scoreOf(i)!, feedback: state[i].feedback, criteria: state[i].crit })),
      });
      if (r.error) return setError(r.error);
      setMsg(`Released. Total ${r.total} points.`);
      router.refresh();
    });

  const total = items.reduce((t, it) => t + it.points, 0);
  const sum = items.reduce((t, _, i) => t + (scoreOf(i) ?? 0), 0);

  return (
    <>
      {items.map((it, i) => (
        <div key={it.answerId || i} className="q">
          <div className="row"><b className="sp">{i + 1}. {it.prompt}</b><span className="pill">{scoreOf(i) ?? "·"}/{it.points}</span></div>
          {it.kind === "mcq" ? (
            <div className="muted">
              Answered: {it.choices[Number(it.response)] ?? "(none)"} {it.correct === Number(it.response) ? <span className="pill ok">Correct</span> : <>· Correct: {it.correct !== null ? it.choices[it.correct] : "?"}</>}
            </div>
          ) : (
            <>
              <div className="ans" style={{ marginTop: 10 }}>{it.response || "(blank)"}</div>
              <div className="row" style={{ margin: "12px 0" }}>
                <button className="btn ai" disabled={busy !== null} onClick={() => gradeWithAI(i)}>
                  {busy === i ? "Claude is reading the answer…" : state[i].fromAI ? "Re-grade with AI" : "Grade with AI"}
                </button>
                {state[i].fromAI && <span className="pill ai">AI draft: check each score before releasing</span>}
              </div>
              {state[i].crit.map((c, k) => (
                <div key={c.name} className="crit">
                  <div>
                    <b>{c.name}</b> <span className="muted">(max {c.max})</span>
                    {rubric[k]?.description && <div className="muted">{rubric[k].description}</div>}
                    {c.comment && <div style={{ fontSize: 14, marginTop: 4 }}>{c.comment}</div>}
                  </div>
                  <input
                    type="number" min={0} max={c.max} aria-label={`${c.name} score`}
                    value={Number.isNaN(c.score) ? "" : c.score}
                    onChange={(e) => setState((s) => s.map((x, j) => (j === i ? { ...x, crit: x.crit.map((y, m) => (m === k ? { ...y, score: e.target.value === "" ? NaN : Math.min(c.max, Math.max(0, +e.target.value)) } : y)) } : x)))}
                  />
                </div>
              ))}
              <label htmlFor={`fb-${i}`}>Feedback to student</label>
              <textarea id={`fb-${i}`} style={{ minHeight: 80 }} value={state[i].feedback} onChange={(e) => setState((s) => s.map((x, j) => (j === i ? { ...x, feedback: e.target.value } : x)))} />
            </>
          )}
        </div>
      ))}
      {error && <p className="err">{error}</p>}
      {msg && <p className="pill ok">{msg}</p>}
      <div className="row">
        <button className="btn p" onClick={release} disabled={pending}>Save and release grade</button>
        <span className="muted">Total {Math.round(sum * 10) / 10}/{total}. Students see scores and feedback after release.</span>
      </div>
    </>
  );
}
