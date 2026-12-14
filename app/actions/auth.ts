"use server";
import { redirect } from "next/navigation";
import { createClient, createServiceClient } from "@/lib/supabase/server";

export type FormState = { error?: string; message?: string } | undefined;

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(form.get("email")),
    password: String(form.get("password")),
  });
  if (error) return { error: error.message };
  redirect("/dashboard");
}

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const fullName = String(form.get("full_name") || "").trim();
  const teacherCode = String(form.get("teacher_code") || "").trim();
  if (!fullName) return { error: "Enter your full name" };
  const wantsTeacher = teacherCode.length > 0;
  if (wantsTeacher && teacherCode !== process.env.TEACHER_SIGNUP_CODE) return { error: "That teacher code is not valid" };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: String(form.get("email")),
    password: String(form.get("password")),
    options: { data: { full_name: fullName } },
  });
  if (error) return { error: error.message };
  if (wantsTeacher && data.user) {
    // The profile row is created by a database trigger; promote it with the service role.
    const { error: roleError } = await createServiceClient().from("profiles").update({ role: "teacher" }).eq("id", data.user.id);
    if (roleError) return { error: "Account created, but the teacher role could not be set: " + roleError.message };
  }
  if (!data.session) return { message: "Check your email to confirm your account, then sign in." };
  redirect("/dashboard");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
