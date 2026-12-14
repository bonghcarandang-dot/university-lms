import Link from "next/link";
import { requireProfile } from "@/lib/auth";

export default async function Grades() {
  const { supabase, profile } = await requireProfile();
  const { data: enr } = await supabase.from("enrollments").select("class_id").eq("student_id", profile.id);
  const ids = (enr ?? []).map((e) => e.class_id);
  const [{ data: list }, { data: subs }] = await Promise.all([
    ids.length
      ? supabase.from("assessments").select("id, title, classes(code), questions(points)").in("class_id", ids).eq("published", true).order("created_at")
      : Promise.resolve({ data: [] as never[] }),
    supabase.from("submissions").select("id, assessment_id, status, total").eq("student_id", profile.id),
  ]);
  return (
    <>
      <h1>My grades</h1>
      <p className="sub">Scores appear when your teacher releases them. Multiple-choice-only quizzes are scored right away.</p>
      <div className="scroll"><table>
        <thead><tr><th>Class</th><th>Assessment</th><th>Status</th><th className="n">Score</th></tr></thead>
        <tbody>
          {(list ?? []).map((a) => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const x = a as any;
            const s = (subs ?? []).find((y) => y.assessment_id === x.id);
            const max = (x.questions ?? []).reduce((t: number, q: { points: number }) => t + q.points, 0);
            return (
              <tr key={x.id}>
                <td>{x.classes?.code}</td>
                <td>{s ? <Link href={`/submissions/${s.id}`}>{x.title}</Link> : <Link href={`/assessments/${x.id}`}>{x.title}</Link>}</td>
                <td>{!s ? "Not submitted" : s.status === "graded" ? "Graded" : "Awaiting grade"}</td>
                <td className="n">{s?.status === "graded" ? `${Number(s.total)}/${max}` : "·"}</td>
              </tr>
            );
          })}
        </tbody>
      </table></div>
    </>
  );
}
