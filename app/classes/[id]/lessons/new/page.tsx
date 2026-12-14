import { assertTeacherOf } from "@/lib/auth";
import { addLesson } from "@/app/actions/lms";

export default async function NewLesson({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await assertTeacherOf(id);
  return (
    <form action={addLesson} className="card" style={{ maxWidth: 760 }}>
      <h1>New lesson</h1>
      <input type="hidden" name="class_id" value={id} />
      <label htmlFor="title">Title</label>
      <input id="title" name="title" required placeholder="Week 4: Consumer choice" />
      <label htmlFor="body">Lesson content</label>
      <textarea id="body" name="body" style={{ minHeight: 220 }} placeholder="Notes, readings, instructions. AI uses this text when it writes questions." />
      <label htmlFor="video_url">Video link (YouTube, Vimeo or Google Drive)</label>
      <input id="video_url" name="video_url" type="url" placeholder="https://www.youtube.com/watch?v=…" />
      <label htmlFor="video">Or upload a video file</label>
      <input id="video" name="video" type="file" accept="video/*" />
      <label htmlFor="files">Materials (slides, PDFs, worksheets)</label>
      <input id="files" name="files" type="file" multiple />
      <div className="row" style={{ marginTop: 16 }}><button className="btn p">Publish lesson</button></div>
    </form>
  );
}
