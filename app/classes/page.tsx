import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { enroll } from "@/app/actions/lms";
import JoinForm from "@/components/JoinForm";

export default async function Catalog() {
  const { profile, supabase } = await requireProfile();
  const [{ data: classes }, { data: mine }] = await Promise.all([
    supabase.from("classes").select("id, code, title, schedule, description, profiles(full_name)").order("code"),
    supabase.from("enrollments").select("class_id").eq("student_id", profile.id),
  ]);
  const enrolled = new Set((mine ?? []).map((m) => m.class_id));
  return (
    <>
      <h1>Enroll in a class</h1>
      <p className="sub">Browse open classes or enter the join code your teacher gave you.</p>
      <JoinForm />
      <div className="grid">
        {(classes ?? []).map((c) => (
          <div key={c.id} className="card">
            <span className="pill">{c.code}</span>
            <h3 style={{ marginTop: 8 }}>{c.title}</h3>
            {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
            <p className="muted">{(c as any).profiles?.full_name} · {c.schedule || "TBA"}</p>
            {c.description && <p className="muted">{c.description}</p>}
            {enrolled.has(c.id) ? (
              <Link className="btn sm" href={`/classes/${c.id}`}>Enrolled · Open</Link>
            ) : (
              <form action={enroll}><input type="hidden" name="class_id" value={c.id} /><button className="btn sm p">Enroll</button></form>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
