"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { aiGenerateQuestions, saveAssessment, type DraftQuestion } from "@/app/actions/lms";

type Lesson = { id: string; title: string };
type Rubric = { id: string; name: string };
type Q = DraftQuestion & { explanation?: string };

const blank = (kind: Q["kind"]): Q => ({ kind, prompt: "", choices: kind === "mcq" ? ["", "", "", ""] : [], answer_index: 0, points: kind === "mcq" ? 2 : kind === "short" ? 5 : 20 });

export default function AssessmentBuilder({ classId, lessons, rubrics, manual }: { classId: string; lessons: Lesson[]; rubrics: Rubric[]; manual: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [generatedBy, setGeneratedBy] = useState(false);
  const [gen, setGen] = useState({ lessonId: lessons.at(-1)?.id ?? "", topic: lessons.at(-1)?.title ?? "", mcq: 5, short: 0, essay: 1, difficulty: "Intermediate", extra: "" });
  const [meta, setMeta] = useState({ title: "", kind: "quiz", instructions: "", dueAt: "", rubricId: rubrics[0]?.id ?? "" });
  const [qs, setQs] = useState<Q[]>(manual ? [blank("mcq")] : []);

  const upd = (i: number, patch: Partial<Q>) => setQs((all) => all.map((q, k) => (k === i ? { ...q, ...patch } : q)));

  const generate = () =>
    start(async () => {
      setError("");
      const r = await aiGenerateQuestions({ classId, lessonId: gen.lessonId || null, topic: gen.topic, kind: meta.kind, mcq: gen.mcq, short: gen.short, essay: gen.essay, difficulty: gen.difficulty, extra: gen.extra });
      if (r.error || !r.questions) return setError(r.error ?? "Nothing came back");
      setQs((prev) => [...prev, ...r.questions.map((q) => ({ ...q, choices: q.kind === "mcq" ? q.choices : [], answer_index: Math.max(0, Math.round(q.answer_index)), points: Math.round(q.points) }))]);
      if (!meta.title) setMeta((m) => ({ ...m, title: `${m.kind === "quiz" ? "Quiz" : "Assignment"}: ${gen.topic}` }));
      setGeneratedBy(true);
    });

  const save = (publish: boolean) =>
    start(async () => {
      setError("");
      const r = await saveAssessment({ classId, ...meta, dueAt: meta.dueAt || null, rubricId: meta.rubricId || null, publish, questions: qs });
      if (r.error) return setError(r.error);
      router.push(`/assessments/${r.id}`);
    });

  const total = qs.reduce((t, q) => t + (+q.points || 0), 0);
  const hasWritten = qs.some((q) => q.kind !== "mcq");

  return (
    <>
      {!manual && (
        <section className="card" style={{ marginBottom: 16 }}>
          <h2>Generate with AI</h2>
          <p className="muted">Claude writes questions from your lesson. Nothing is shared with students until you review and publish.</p>
          <div className="two">
            <div>
              <label htmlFor="g-lesson">Base it on</label>
              <select id="g-lesson" value={gen.lessonId} onChange={(e) => { const l = lessons.find((x) => x.id === e.target.value); setGen({ ...gen, lessonId: e.target.value, topic: l?.title ?? gen.topic }); }}>
                {lessons.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
                <option value="">Topic only</option>
              </select>
            </div>
            <div><label htmlFor="g-topic">Topic or focus</label><input id="g-topic" value={gen.topic} onChange={(e) => setGen({ ...gen, topic: e.target.value })} /></div>
          </div>
          <div className="two">
            <div className="two">
              <div><label htmlFor="g-mcq">Multiple choice</label><input id="g-mcq" type="number" min={0} max={30} value={gen.mcq} onChange={(e) => setGen({ ...gen, mcq: +e.target.value })} /></div>
              <div><label htmlFor="g-short">Short answer</label><input id="g-short" type="number" min={0} max={10} value={gen.short} onChange={(e) => setGen({ ...gen, short: +e.target.value })} /></div>
            </div>
            <div className="two">
              <div><label htmlFor="g-essay">Essay</label><input id="g-essay" type="number" min={0} max={5} value={gen.essay} onChange={(e) => setGen({ ...gen, essay: +e.target.value })} /></div>
              <div><label htmlFor="g-diff">Difficulty</label>
                <select id="g-diff" value={gen.difficulty} onChange={(e) => setGen({ ...gen, difficulty: e.target.value })}><option>Introductory</option><option>Intermediate</option><option>Advanced</option></select></div>
            </div>
          </div>
          <label htmlFor="g-extra">Notes for the AI (optional)</label>
          <input id="g-extra" value={gen.extra} placeholder="e.g. Use Philippine examples; focus on computing elasticity" onChange={(e) => setGen({ ...gen, extra: e.target.value })} />
          <div className="row" style={{ marginTop: 14 }}>
            <button className="btn ai" onClick={generate} disabled={pending || (!gen.topic && !gen.lessonId)}>{pending ? "Claude is writing questions…" : qs.length ? "Generate more" : "Generate questions"}</button>
          </div>
        </section>
      )}

      <section className="card">
        <div className="row"><h2 className="sp">Assessment details</h2>{generatedBy && <span className="pill ai">Draft written by Claude, review before publishing</span>}</div>
        <div className="two">
          <div><label htmlFor="title">Title</label><input id="title" value={meta.title} onChange={(e) => setMeta({ ...meta, title: e.target.value })} /></div>
          <div className="two">
            <div><label htmlFor="kind">Type</label>
              <select id="kind" value={meta.kind} onChange={(e) => setMeta({ ...meta, kind: e.target.value })}><option value="quiz">Quiz</option><option value="assignment">Assignment</option><option value="homework">Homework</option><option value="exam">Exam</option></select></div>
            <div><label htmlFor="due">Due</label><input id="due" type="datetime-local" value={meta.dueAt} onChange={(e) => setMeta({ ...meta, dueAt: e.target.value })} /></div>
          </div>
        </div>
        <label htmlFor="instr">Instructions</label>
        <textarea id="instr" style={{ minHeight: 70 }} value={meta.instructions} onChange={(e) => setMeta({ ...meta, instructions: e.target.value })} />
        {hasWritten && (
          <>
            <label htmlFor="rubric">Rubric for written answers</label>
            <select id="rubric" value={meta.rubricId} onChange={(e) => setMeta({ ...meta, rubricId: e.target.value })}>
              <option value="">No rubric (AI grades overall quality)</option>
              {rubrics.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            {!rubrics.length && <p className="muted">Create rubrics on the <a href="/rubrics">Rubrics</a> page.</p>}
          </>
        )}

        {qs.map((q, i) => (
          <div key={i} className="q">
            <div className="row">
              <b className="sp">Question {i + 1}</b>
              <select aria-label="Question type" value={q.kind} style={{ width: "auto" }} onChange={(e) => upd(i, { ...blank(e.target.value as Q["kind"]), prompt: q.prompt })}>
                <option value="mcq">Multiple choice</option><option value="short">Short answer</option><option value="essay">Essay</option>
              </select>
              <input aria-label="Points" type="number" min={0} value={q.points} style={{ width: 80 }} onChange={(e) => upd(i, { points: +e.target.value })} /> pts
              <button className="btn sm" onClick={() => setQs(qs.filter((_, k) => k !== i))}>Remove</button>
            </div>
            <textarea aria-label="Question text" style={{ minHeight: 60, marginTop: 8 }} value={q.prompt} onChange={(e) => upd(i, { prompt: e.target.value })} />
            {q.kind === "mcq" && q.choices.map((ch, k) => (
              <div key={k} className="opt">
                <input type="radio" name={`key-${i}`} aria-label={`Choice ${k + 1} is correct`} checked={q.answer_index === k} onChange={() => upd(i, { answer_index: k })} />
                <input aria-label={`Choice ${k + 1}`} value={ch} onChange={(e) => upd(i, { choices: q.choices.map((c, j) => (j === k ? e.target.value : c)) })} />
              </div>
            ))}
            {q.explanation && <p className="muted">Answer note: {q.explanation}</p>}
          </div>
        ))}
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn sm" onClick={() => setQs([...qs, blank("mcq")])}>Add multiple choice</button>
          <button className="btn sm" onClick={() => setQs([...qs, blank("short")])}>Add short answer</button>
          <button className="btn sm" onClick={() => setQs([...qs, blank("essay")])}>Add essay</button>
          <span className="sp" /><span className="muted">{qs.length} questions · {total} points</span>
        </div>
        {error && <p className="err">{error}</p>}
        <div className="row" style={{ marginTop: 16 }}>
          <button className="btn p" disabled={pending || !qs.length} onClick={() => save(true)}>Publish to students</button>
          <button className="btn" disabled={pending || !qs.length} onClick={() => save(false)}>Save as draft</button>
        </div>
      </section>
    </>
  );
}
