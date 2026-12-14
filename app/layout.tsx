import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/actions/auth";

export const metadata: Metadata = { title: "University LMS", description: "Classes, lessons, assessments and AI-assisted grading" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: profile } = user
    ? await supabase.from("profiles").select("full_name, role").eq("id", user.id).single()
    : { data: null };
  const teacher = profile && profile.role !== "student";
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          href="https://fonts.googleapis.com/css2?family=Archivo:wght@700;800&family=Public+Sans:wght@400;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <header className="top">
          <Link href="/dashboard" className="brand">University LMS</Link>
          {profile && (
            <>
              <Link href="/dashboard">Dashboard</Link>
              {teacher ? <Link href="/rubrics">Rubrics</Link> : <Link href="/classes">Enroll</Link>}
              {!teacher && <Link href="/grades">My grades</Link>}
              <span style={{ opacity: 0.85, fontSize: 14 }}>
                {profile.full_name} · {profile.role}
              </span>
              <form action={signOut}>
                <button className="btn sm">Sign out</button>
              </form>
            </>
          )}
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
