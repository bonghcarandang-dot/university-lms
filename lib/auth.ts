import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Role = "student" | "teacher" | "admin";
export type Profile = { id: string; full_name: string; role: Role };

/** The signed-in user's profile, or a redirect to /login. */
export async function requireProfile(): Promise<{ profile: Profile; supabase: Awaited<ReturnType<typeof createClient>> }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("id, full_name, role").eq("id", user.id).single();
  if (!profile) redirect("/login");
  return { profile: profile as Profile, supabase };
}

export async function requireTeacher() {
  const ctx = await requireProfile();
  if (ctx.profile.role === "student") redirect("/dashboard");
  return ctx;
}

/** Throws unless the signed-in user teaches this class. */
export async function assertTeacherOf(classId: string) {
  const ctx = await requireTeacher();
  const { data } = await ctx.supabase.from("classes").select("id").eq("id", classId).eq("teacher_id", ctx.profile.id).maybeSingle();
  if (!data) throw new Error("You don't teach this class");
  return ctx;
}
