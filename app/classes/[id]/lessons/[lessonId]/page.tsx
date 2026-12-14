import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";

function embedUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname.includes("youtube.com")) return u.searchParams.get("v") ? `https://www.youtube.com/embed/${u.searchParams.get("v")}` : null;
    if (u.hostname === "youtu.be") return `https://www.youtube.com/embed${u.pathname}`;
    if (u.hostname.includes("vimeo.com")) return `https://player.vimeo.com/video${u.pathname}`;
    if (u.hostname === "drive.google.com") return url.replace(/\/view.*$/, "/preview");
  } catch {}
  return null;
}

export default async function Lesson({ params }: { params: Promise<{ id: string; lessonId: string }> }) {
  const { id, lessonId } = await params;
  const { supabase } = await requireProfile();
  const { data: l } = await supabase.from("lessons").select("*, lesson_files(id, name, path), classes(code, title)").eq("id", lessonId).eq("class_id", id).single();
  if (!l) notFound();
  const paths = [...(l.lesson_files ?? []).map((f: { path: string }) => f.path)];
  const stored = l.video_url?.startsWith("storage:") ? l.video_url.slice(8) : null;
  if (stored) paths.push(stored);
  const { data: signed } = paths.length ? await supabase.storage.from("course-files").createSignedUrls(paths, 3600) : { data: [] };
  const urlFor = (p: string) => signed?.find((s) => s.path === p)?.signedUrl ?? undefined;
  const embed = l.video_url && !stored ? embedUrl(l.video_url) : null;
  return (
    <>
      <p className="muted"><Link href={`/classes/${id}`}>{l.classes?.code}</Link></p>
      <h1>{l.title}</h1>
      <div style={{ margin: "16px 0" }}>
        {stored && urlFor(stored) && <video className="video" src={urlFor(stored)} controls />}
        {embed && <iframe className="video" src={embed} allowFullScreen title="Lesson video" />}
        {l.video_url && !stored && !embed && <a href={l.video_url} target="_blank" rel="noreferrer">Watch the lesson video</a>}
      </div>
      <div style={{ whiteSpace: "pre-wrap", maxWidth: 760 }}>{l.body}</div>
      {(l.lesson_files ?? []).length > 0 && (
        <>
          <h2 style={{ marginTop: 24 }}>Materials</h2>
          <ul>{l.lesson_files.map((f: { id: string; name: string; path: string }) => <li key={f.id}><a href={urlFor(f.path)} target="_blank" rel="noreferrer">{f.name}</a></li>)}</ul>
        </>
      )}
    </>
  );
}
