import Link from "next/link";
import { assertTeacherOf } from "@/lib/auth";
import AssessmentBuilder from "@/components/AssessmentBuilder";

export default async function NewAssessment({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ manual?: string }> }) {
  const { id } = await params;
  const { manual } = await searchParams;
  const { supabase, profile } = await assertTeacherOf(id);
  const [{ data: c }, { data: lessons }, { data: rubrics }] = await Promise.all([
    supabase.from("classes").select("code, title").eq("id", id).single(),
    supabase.from("lessons").select("id, title").eq("class_id", id).order("position"),
    supabase.from("rubrics").select("id, name").eq("owner_id", profile.id).order("created_at"),
  ]);
  return (
    <>
      <p className="muted"><Link href={`/classes/${id}?tab=assessments`}>{c?.code}</Link></p>
      <h1>{manual ? "New assessment" : "Create an assessment with AI"}</h1>
      <p className="sub">{c?.title}</p>
      <AssessmentBuilder classId={id} lessons={lessons ?? []} rubrics={rubrics ?? []} manual={!!manual} />
    </>
  );
}
