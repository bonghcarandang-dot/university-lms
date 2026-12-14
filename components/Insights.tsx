"use client";
import { useState, useTransition } from "react";
import { aiClassInsights } from "@/app/actions/lms";

type Insight = {
  summary: string;
  strengths: string[];
  weak_topics: string[];
  students_to_follow_up: { name: string; reason: string }[];
  next_steps: string[];
};

export default function Insights({ classId }: { classId: string }) {
  const [data, setData] = useState<Insight | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const run = () =>
    start(async () => {
      setError("");
      const r = await aiClassInsights(classId);
      if (r.error) setError(r.error);
      else setData(r.insights as Insight);
    });
  const list = (title: string, items: string[]) =>
    items.length > 0 && (<><h3 style={{ marginTop: 12 }}>{title}</h3><ul>{items.map((x, i) => <li key={i}>{x}</li>)}</ul></>);
  return (
    <section className="card" style={{ marginTop: 16 }}>
      <div className="row">
        <h2 className="sp">AI insights</h2>
        <button className="btn ai" onClick={run} disabled={pending}>{pending ? "Analyzing…" : data ? "Refresh" : "Summarize class performance"}</button>
      </div>
      {error && <p className="err">{error}</p>}
      {data && (
        <div>
          <p>{data.summary}</p>
          {list("Strengths", data.strengths)}
          {list("Weak topics", data.weak_topics)}
          {list("Follow up with", data.students_to_follow_up.map((s) => `${s.name}: ${s.reason}`))}
          {list("Next steps", data.next_steps)}
        </div>
      )}
    </section>
  );
}
