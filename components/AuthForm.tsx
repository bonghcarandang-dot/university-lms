"use client";
import Link from "next/link";
import { useActionState } from "react";
import { signIn, signUp } from "@/app/actions/auth";

export default function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const [state, action, pending] = useActionState(mode === "login" ? signIn : signUp, undefined);
  return (
    <form action={action} className="card auth">
      <h1>{mode === "login" ? "Sign in" : "Create your account"}</h1>
      {mode === "signup" && (
        <>
          <label htmlFor="full_name">Full name</label>
          <input id="full_name" name="full_name" required autoComplete="name" />
        </>
      )}
      <label htmlFor="email">University email</label>
      <input id="email" name="email" type="email" required autoComplete="email" />
      <label htmlFor="password">Password</label>
      <input id="password" name="password" type="password" required minLength={8} autoComplete={mode === "login" ? "current-password" : "new-password"} />
      {mode === "signup" && (
        <>
          <label htmlFor="teacher_code">Teacher code (faculty only)</label>
          <input id="teacher_code" name="teacher_code" placeholder="Leave blank if you're a student" />
        </>
      )}
      {state?.error && <p className="err">{state.error}</p>}
      {state?.message && <p>{state.message}</p>}
      <div className="row" style={{ marginTop: 16 }}>
        <button className="btn p" disabled={pending}>{mode === "login" ? "Sign in" : "Sign up"}</button>
        <span className="sp" />
        {mode === "login" ? <Link href="/signup">Create an account</Link> : <Link href="/login">I have an account</Link>}
      </div>
    </form>
  );
}
