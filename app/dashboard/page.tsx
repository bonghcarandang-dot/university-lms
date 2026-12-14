import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { createClass } from "@/app/actions/lms";
import { fmtDate, KIND_LABEL } from "@/lib/format";

type Cls = { id: string; code: string; title: string; schedule: string; join_code: string };

function ClassCard({ c, extra }: { c: Cls; extra?: string }) {
  return (
    <Link href={`/classes/${c.id}`} className="ccard">
      <div className="band">{c.code}</div>
      <div className="in">
        <h3>{c.title}</h3>
        <div className="muted">{c.schedule || "Schedule to be announced"}</div>
        {extra && <div className="muted">{extra}</div>}
      </div>
    </Link>
  );
}

export default async function Dashboard() {
  const { profile, supabase } = await requireProfile();

  if (profile.role === "student") {
    const { data: enr } = await supabase.from("enrollments").select("classes(id, code, title, schedule, join_code)").eq("student_id", profile.id);
    const classes = (enr ?? []).map((e) => e.classes as unknown as Cls).filter(Boolean);
    const ids = classes.map((c) => c.id);
    const [{ data: open }, { data: subs }] = await Promise.all([
      ids.length
        ? supabase.from("assessments").select("id, title, kind, due_at, class_id").in("class_id", ids).eq("published", true).order("due_at", { ascending: true, nullsFirst: false })
        : Promise.resolve({ data: [] as { id: string; title: string; kind: string; due_at: string | null; class_id: string }[] }),
      supabase.from("submissions").select("id, assessment_id, status, total, submitted_at, assessments(title)").eq("student_id", profile.id).order("submitted_at", { ascending: false }).limit(8),
    ]);
    const done = new Set((subs ?? []).map((s) => s.assessment_id));
    const todo = (open ?? []).filter((a) => !done.has(a.id));
    const code = (id: string) => classes.find((c) => c.id === id)?.code ?? "";
    return (
      <>
        <h1>Good day, {profile.full_name.split(" ")[0] || "there"}</h1>
        <p className="sub">{todo.length ? `You have ${todo.length} task${todo.length > 1 ? "s" : ""} to finish.` : "You're all caught up."}</p>
        <div className="two">
          <section className="card">
            <h2>To do</h2>
            {todo.length ? todo.map((a) => (
              <div key={a.id} className="row" style={{ padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
                <div className="sp"><b>{a.title}</b><div className="muted">{code(a.class_id)} · {KIND_LABEL[a.kind]}</div></div>
                <span className="pill due">Due {fmtDate(a.due_at)}</span>
                <Link className="btn sm p" href={`/assessments/${a.id}`}>Start</Link>
              </div>
            )) : <p className="muted">Nothing due.</p>}
          </section>
          <section className="card">
            <h2>Recent scores</h2>
            {(subs ?? []).length ? (subs ?? []).map((s) => (
              <div key={s.id} className="row" style={{ padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
                <Link className="sp" href={`/submissions/${s.id}`}>{(s.assessments as unknown as { title: string })?.title}</Link>
                {s.status === "graded" ? <b>{Number(s.total)} pts</b> : <span className="pill">Awaiting grade</span>}
              </div>
            )) : <p className="muted">No submissions yet.</p>}
          </section>
        </div>
        <div className="row" style={{ margin: "26px 0 12px" }}>
          <h2 className="sp">My classes</h2>
          <Link className="btn sm" href="/classes">Enroll in a class</Link>
        </div>
        <div className="grid">{classes.length ? classes.map((c) => <ClassCard key={c.id} c={c} />) : <div className="empty">You're not enrolled in any class yet.</div>}</div>
      </>
    );
  }

  const { data: classes } = await supabase.from("classes").select("id, code, title, schedule, join_code").eq("teacher_id", profile.id).order("created_at");
  const ids = (classes ?? []).map((c) => c.id);
  const { data: pending } = ids.length
    ? await supabase.from("submissions").select("id, submitted_at, profiles(full_name), assessments!inner(title, class_id)").eq("status", "submitted").in("assessments.class_id", ids).order("submitted_at").limit(20)
    : { data: [] as never[] };
  return (
    <>
      <h1>Teaching dashboard</h1>
      <p className="sub">{(pending ?? []).length} submission{(pending ?? []).length === 1 ? "" : "s"} waiting for grading.</p>
      <div className="two">
        <section className="card">
          <h2>Needs grading</h2>
          {(pending ?? []).length ? (pending ?? []).map((s) => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const x = s as any;
            return (
              <div key={x.id} className="row" style={{ padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
                <div className="sp"><b>{x.profiles?.full_name}</b><div className="muted">{x.assessments?.title}</div></div>
                <Link className="btn sm p" href={`/submissions/${x.id}`}>Grade</Link>
              </div>
            );
          }) : <p className="muted">All caught up.</p>}
        </section>
        <form action={createClass} className="card">
          <h2>Add a class</h2>
          <div className="two">
            <div><label htmlFor="code">Course code</label><input id="code" name="code" required placeholder="HIST 101" /></div>
            <div><label htmlFor="schedule">Schedule</label><input id="schedule" name="schedule" placeholder="MWF 10:00 to 11:00" /></div>
          </div>
          <label htmlFor="title">Course title</label>
          <input id="title" name="title" required placeholder="Readings in Philippine History" />
          <label htmlFor="description">Description</label>
          <textarea id="description" name="description" style={{ minHeight: 70 }} />
          <div style={{ marginTop: 12 }}><button className="btn p">Create class</button></div>
        </form>
      </div>
      <h2 style={{ margin: "26px 0 12px" }}>Classes I teach</h2>
      <div className="grid">{(classes ?? []).length ? (classes ?? []).map((c) => <ClassCard key={c.id} c={c} extra={`Join code ${c.join_code}`} />) : <div className="empty">Create your first class.</div>}</div>
    </>
  );
}
