"use client";
import { useState, useTransition } from "react";
import { aiDraftRubric, saveRubric } from "@/app/actions/lms";

type C = { name: string; description: string; max: number };

export default function RubricForm() {
  const [name, setName] = useState("");
  const [total, setTotal] = useState(20);
  const [crit, setCrit] = useState<C[]>([]);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const draft = () =>
    start(async () => {
      setError("");
      const r = await aiDraftRubric(name, total);
      if (r.error || !r.criteria) return setError(r.error ?? "No criteria returned");
      setCrit(r.criteria);
    });
  const save = () =>
    start(async () => {
      const r = await saveRubric({ name, criteria: crit });
      if (r.error) return setError(r.error);
      setName(""); setCrit([]); setError("");
    });
  const sum = crit.reduce((t, c) => t + (+c.max || 0), 0);
  return (
    <section className="card">
      <h2>New rubric</h2>
      <div className="two">
        <div><label htmlFor="rb-name">Assignment or rubric name</label><input id="rb-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Argumentative essay on rice price controls" /></div>
        <div><label htmlFor="rb-total">Total points</label><input id="rb-total" type="number" min={1} value={total} onChange={(e) => setTotal(+e.target.value)} /></div>
      </div>
      {crit.map((c, i) => (
        <div key={i} className="row" style={{ marginTop: 8, alignItems: "start" }}>
          <input aria-label="Criterion" style={{ flex: "1 1 160px" }} value={c.name} onChange={(e) => setCrit(crit.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} />
          <input aria-label="What full marks look like" style={{ flex: "3 1 260px" }} value={c.description} onChange={(e) => setCrit(crit.map((x, k) => (k === i ? { ...x, description: e.target.value } : x)))} />
          <input aria-label="Max points" type="number" min={0} style={{ width: 80 }} value={c.max} onChange={(e) => setCrit(crit.map((x, k) => (k === i ? { ...x, max: +e.target.value } : x)))} />
          <button className="btn sm" onClick={() => setCrit(crit.filter((_, k) => k !== i))}>Remove</button>
        </div>
      ))}
      {crit.length > 0 && <p className="muted">Criteria add up to {sum} points.</p>}
      {error && <p className="err">{error}</p>}
      <div className="row" style={{ marginTop: 14 }}>
        <button className="btn ai" onClick={draft} disabled={pending || !name}>{pending ? "Working…" : "Draft criteria with AI"}</button>
        <button className="btn" onClick={() => setCrit([...crit, { name: "", description: "", max: 5 }])}>Add criterion</button>
        <button className="btn p" onClick={save} disabled={pending || !crit.length}>Save rubric</button>
      </div>
    </section>
  );
}
