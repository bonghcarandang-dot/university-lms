import { requireTeacher } from "@/lib/auth";
import RubricForm from "@/components/RubricForm";

type C = { name: string; description: string; max: number };

export default async function Rubrics() {
  const { supabase, profile } = await requireTeacher();
  const { data: rubrics } = await supabase.from("rubrics").select("id, name, criteria").eq("owner_id", profile.id).order("created_at");
  return (
    <>
      <h1>Rubric library</h1>
      <p className="sub">Attach a rubric to any written assignment. AI grading scores each criterion and explains why; you confirm before students see it.</p>
      {(rubrics ?? []).map((r) => {
        const crit = r.criteria as C[];
        return (
          <section key={r.id} className="card" style={{ marginBottom: 14 }}>
            <div className="row"><h2 className="sp">{r.name}</h2><span className="pill">{crit.reduce((t, c) => t + c.max, 0)} pts</span></div>
            <div className="scroll"><table>
              <thead><tr><th>Criterion</th><th>Full marks look like</th><th className="n">Max</th></tr></thead>
              <tbody>{crit.map((c) => <tr key={c.name}><td><b>{c.name}</b></td><td>{c.description}</td><td className="n">{c.max}</td></tr>)}</tbody>
            </table></div>
          </section>
        );
      })}
      <RubricForm />
    </>
  );
}
