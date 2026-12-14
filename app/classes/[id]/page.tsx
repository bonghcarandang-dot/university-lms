import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { setPublished, uploadSyllabus } from "@/app/actions/lms";
import { classPerformance } from "@/lib/performance";
import { fmtDate, KIND_LABEL } from "@/lib/format";
import Insights from "@/components/Insights";

export default async function ClassPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { id } = await params;
  const { tab: tabParam } = await searchParams;
  const { profile, supabase } = await requireProfile();
  const { data: c } = await supabase.from("classes").select("*, profiles(full_name)").eq("id", id).single();
  if (!c) notFound();
  const isTeacher = c.teacher_id === profile.id;
  const { data: enr } = await supabase.from("enrollments").select("student_id").eq("class_id", id).eq("student_id", profile.id).maybeSingle();
  if (!isTeacher && !enr) {
    return (
      <>
        <h1>{c.title}</h1>
        <p className="sub">You're not enrolled in this class. <Link href="/classes">Enroll here</Link>.</p>
      </>
    );
  }

  const tabs: [string, string][] = isTeacher
    ? [["lessons", "Lessons"], ["syllabus", "Syllabus"], ["assessments", "Assessments"], ["submissions", "Submissions"], ["performance", "Performance"], ["people", "Students"]]
    : [["lessons", "Lessons"], ["syllabus", "Syllabus"], ["assessments", "Assignments and quizzes"]];
  const tab = tabs.some(([k]) => k === tabParam) ? tabParam! : "lessons";

  let body: React.ReactNode = null;

  if (tab === "lessons") {
    const { data: lessons } = await supabase.from("lessons").select("id, title, body, video_url, lesson_files(id)").eq("class_id", id).order("position");
    body = (
      <>
        {isTeacher && <p><Link className="btn p" href={`/classes/${id}/lessons/new`}>Add lesson</Link></p>}
        {(lessons ?? []).length ? (
          <div className="grid">
            {(lessons ?? []).map((l, i) => (
              <Link key={l.id} href={`/classes/${id}/lessons/${l.id}`} className="card" style={{ color: "inherit", textDecoration: "none" }}>
                <div className="muted">Lesson {i + 1}</div>
                <h3>{l.title}</h3>
                <p className="muted">{l.body.slice(0, 140)}{l.body.length > 140 ? "…" : ""}</p>
                <div className="row">
                  {l.video_url && <span className="pill">Video</span>}
                  {(l.lesson_files ?? []).length > 0 && <span className="pill">{l.lesson_files.length} file{l.lesson_files.length > 1 ? "s" : ""}</span>}
                </div>
              </Link>
            ))}
          </div>
        ) : <div className="empty">No lessons yet.</div>}
      </>
    );
  }

  if (tab === "syllabus") {
    let url: string | null = null;
    if (c.syllabus_path) {
      const { data } = await supabase.storage.from("course-files").createSignedUrl(c.syllabus_path, 3600);
      url = data?.signedUrl ?? null;
    }
    body = (
      <div className="card">
        {c.syllabus_path ? (
          <div className="row"><b className="sp">{c.syllabus_name}</b>{url && <a className="btn sm" href={url} target="_blank" rel="noreferrer">Open</a>}</div>
        ) : <p className="muted">{isTeacher ? "No syllabus uploaded yet." : "Your teacher hasn't posted the syllabus yet."}</p>}
        {c.description && <p>{c.description}</p>}
        {isTeacher && (
          <form action={uploadSyllabus} className="row" style={{ marginTop: 12, alignItems: "end" }}>
            <input type="hidden" name="class_id" value={id} />
            <div className="sp"><label htmlFor="file">{c.syllabus_path ? "Replace syllabus" : "Upload syllabus"}</label><input id="file" name="file" type="file" required accept=".pdf,.doc,.docx,.ppt,.pptx" /></div>
            <button className="btn p">Upload</button>
          </form>
        )}
      </div>
    );
  }

  if (tab === "assessments") {
    const { data: list } = await supabase.from("assessments").select("id, title, kind, due_at, published, questions(points), rubrics(name)").eq("class_id", id).order("created_at");
    const { data: mySubs } = isTeacher ? { data: [] as { id: string; assessment_id: string; status: string; total: number }[] } : await supabase.from("submissions").select("id, assessment_id, status, total").eq("student_id", profile.id);
    body = (
      <>
        {isTeacher && <p className="row"><Link className="btn ai" href={`/classes/${id}/assessments/new`}>Create with AI</Link><Link className="btn" href={`/classes/${id}/assessments/new?manual=1`}>Create manually</Link></p>}
        {(list ?? []).length ? (
          <div className="scroll"><table>
            <thead><tr><th>Title</th><th>Type</th><th className="n">Points</th><th>Due</th><th /></tr></thead>
            <tbody>
              {(list ?? []).map((a) => {
                const s = (mySubs ?? []).find((x) => x.assessment_id === a.id);
                const pts = (a.questions ?? []).reduce((t: number, q: { points: number }) => t + q.points, 0);
                return (
                  <tr key={a.id}>
                    <td><Link href={`/assessments/${a.id}`}><b>{a.title}</b></Link>
                      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                      {(a as any).rubrics?.name && <div className="muted">Rubric: {(a as any).rubrics.name}</div>}</td>
                    <td>{KIND_LABEL[a.kind]}{isTeacher && !a.published && <> <span className="pill">Draft</span></>}</td>
                    <td className="n">{pts}</td>
                    <td style={{ whiteSpace: "nowrap" }}>{fmtDate(a.due_at)}</td>
                    <td>
                      {isTeacher ? (
                        <form action={setPublished}>
                          <input type="hidden" name="assessment_id" value={a.id} />
                          <input type="hidden" name="published" value={String(!a.published)} />
                          <button className="btn sm">{a.published ? "Unpublish" : "Publish"}</button>
                        </form>
                      ) : s ? <Link className="btn sm" href={`/submissions/${s.id}`}>{s.status === "graded" ? `${Number(s.total)}/${pts}` : "Submitted"}</Link>
                        : <Link className="btn sm p" href={`/assessments/${a.id}`}>Start</Link>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        ) : <div className="empty">No assessments yet.</div>}
      </>
    );
  }

  if (tab === "submissions" && isTeacher) {
    const { data: subs } = await supabase
      .from("submissions")
      .select("id, submitted_at, status, total, profiles(full_name), assessments!inner(title, class_id)")
      .eq("assessments.class_id", id)
      .order("submitted_at", { ascending: false });
    body = (subs ?? []).length ? (
      <div className="scroll"><table>
        <thead><tr><th>Student</th><th>Assessment</th><th>Submitted</th><th>Status</th><th className="n">Score</th><th /></tr></thead>
        <tbody>
          {(subs ?? []).map((s) => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const x = s as any;
            return (
              <tr key={x.id}>
                <td>{x.profiles?.full_name}</td><td>{x.assessments?.title}</td>
                <td style={{ whiteSpace: "nowrap" }}>{fmtDate(x.submitted_at)}</td>
                <td>{x.status === "graded" ? <span className="pill ok">Graded</span> : <span className="pill due">To grade</span>}</td>
                <td className="n">{x.status === "graded" ? Number(x.total) : "·"}</td>
                <td><Link className="btn sm" href={`/submissions/${x.id}`}>{x.status === "graded" ? "Review" : "Grade"}</Link></td>
              </tr>
            );
          })}
        </tbody>
      </table></div>
    ) : <div className="empty">No submissions yet.</div>;
  }

  if (tab === "performance" && isTeacher) {
    const p = await classPerformance(supabase, id);
    const risk = p.students.filter((s) => (s.average !== null && s.average < 60) || s.missing > 0);
    body = (
      <>
        <div className="stats">
          <div className="card"><div className="muted">Class average</div><div className="big">{p.classAverage ?? "·"}{p.classAverage !== null && "%"}</div></div>
          <div className="card"><div className="muted">Students</div><div className="big">{p.students.length}</div></div>
          <div className="card"><div className="muted">Need attention</div><div className="big" style={{ color: "var(--bad)" }}>{risk.length}</div></div>
          <div className="card"><div className="muted">To grade</div><div className="big">{p.assessments.reduce((t, a) => t + a.toGrade, 0)}</div></div>
        </div>
        <div className="two">
          <section className="card">
            <h2>Average by student</h2>
            <p className="muted">Graded work only. Red marks below 60% or missing work.</p>
            {p.students.map((s) => (
              <div key={s.id} className="brow">
                <span>{s.name}{s.missing > 0 && <> <span className="pill due">{s.missing} missing</span></>}</span>
                <div className="meter"><i style={{ width: `${s.average ?? 0}%`, background: s.average !== null && s.average < 60 ? "var(--bad)" : undefined }} /></div>
                <b className="n">{s.average === null ? "·" : `${s.average}%`}</b>
              </div>
            ))}
            {!p.students.length && <p className="muted">No students yet. Share the join code {c.join_code}.</p>}
          </section>
          <section className="card">
            <h2>By assessment</h2>
            {p.assessments.map((a) => (
              <div key={a.id} style={{ marginBottom: 12 }}>
                <div className="brow"><span>{a.title}</span><div className="meter"><i style={{ width: `${a.average ?? 0}%` }} /></div><b className="n">{a.average === null ? "·" : `${a.average}%`}</b></div>
                {a.items.map((it, i) => (
                  <div key={i} className="brow" title={it.prompt}>
                    <span className="muted">Q{i + 1} correct</span>
                    <div className="meter"><i style={{ width: `${it.percentCorrect ?? 0}%`, background: (it.percentCorrect ?? 100) < 50 ? "var(--gold)" : undefined }} /></div>
                    <span className="n muted">{it.percentCorrect === null ? "·" : `${it.percentCorrect}%`}</span>
                  </div>
                ))}
              </div>
            ))}
          </section>
        </div>
        <Insights classId={id} />
      </>
    );
  }

  if (tab === "people" && isTeacher) {
    const { data: roster } = await supabase.from("enrollments").select("enrolled_at, profiles(full_name)").eq("class_id", id).order("enrolled_at");
    body = (
      <div className="card">
        <p>Students join with code <b>{c.join_code}</b>.</p>
        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
        <ol>{(roster ?? []).map((r, i) => <li key={i}>{(r as any).profiles?.full_name}</li>)}</ol>
      </div>
    );
  }

  return (
    <>
      <div className="row">
        <span className="pill">{c.code}</span>
        <span className="muted">{c.profiles?.full_name} · {c.schedule || "TBA"}{isTeacher && <> · Join code <b>{c.join_code}</b></>}</span>
      </div>
      <h1 style={{ marginTop: 8 }}>{c.title}</h1>
      <nav className="tabs">
        {tabs.map(([k, label]) => <Link key={k} className={k === tab ? "on" : ""} href={`/classes/${id}?tab=${k}`}>{label}</Link>)}
      </nav>
      {body}
    </>
  );
}
