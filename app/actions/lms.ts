"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { assertTeacherOf, requireProfile, requireTeacher } from "@/lib/auth";
import * as ai from "@/lib/ai";
import { classPerformance } from "@/lib/performance";

const BUCKET = "course-files";
const safeName = (n: string) => n.replace(/[^\w.\-]+/g, "_").slice(-120);

async function upload(supabase: Awaited<ReturnType<typeof requireProfile>>["supabase"], classId: string, folder: string, file: File) {
  const path = `${classId}/${folder}/${crypto.randomUUID()}-${safeName(file.name)}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined });
  if (error) throw new Error("Upload failed: " + error.message);
  return path;
}

// ---------- Classes and enrollment ----------
export async function createClass(form: FormData) {
  const { supabase, profile } = await requireTeacher();
  const { data, error } = await supabase
    .from("classes")
    .insert({
      code: String(form.get("code")).trim(),
      title: String(form.get("title")).trim(),
      schedule: String(form.get("schedule") || "").trim(),
      description: String(form.get("description") || "").trim(),
      teacher_id: profile.id,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  redirect(`/classes/${data.id}?tab=syllabus`);
}

export async function enroll(form: FormData) {
  const { supabase, profile } = await requireProfile();
  const classId = String(form.get("class_id"));
  const { error } = await supabase.from("enrollments").insert({ class_id: classId, student_id: profile.id });
  if (error && !error.message.includes("duplicate")) throw new Error(error.message);
  redirect(`/classes/${classId}`);
}

export async function joinByCode(_: unknown, form: FormData): Promise<{ error?: string } | undefined> {
  const { supabase } = await requireProfile();
  const { data, error } = await supabase.rpc("join_class", { p_code: String(form.get("code") || "") });
  if (error) return { error: error.message.includes("join code") ? "No class has that join code" : error.message };
  redirect(`/classes/${data}`);
}

export async function uploadSyllabus(form: FormData) {
  const classId = String(form.get("class_id"));
  const { supabase } = await assertTeacherOf(classId);
  const file = form.get("file") as File | null;
  if (!file || file.size === 0) throw new Error("Choose a file");
  const path = await upload(supabase, classId, "syllabus", file);
  await supabase.from("classes").update({ syllabus_path: path, syllabus_name: file.name }).eq("id", classId);
  revalidatePath(`/classes/${classId}`);
}

// ---------- Lessons ----------
export async function addLesson(form: FormData) {
  const classId = String(form.get("class_id"));
  const { supabase } = await assertTeacherOf(classId);
  const { count } = await supabase.from("lessons").select("id", { count: "exact", head: true }).eq("class_id", classId);
  let videoUrl = String(form.get("video_url") || "").trim() || null;
  const video = form.get("video") as File | null;
  if (video && video.size > 0) videoUrl = "storage:" + (await upload(supabase, classId, "videos", video));
  const { data: lesson, error } = await supabase
    .from("lessons")
    .insert({ class_id: classId, title: String(form.get("title")), body: String(form.get("body") || ""), video_url: videoUrl, position: count ?? 0 })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  for (const f of form.getAll("files") as File[]) {
    if (!f || f.size === 0) continue;
    const path = await upload(supabase, classId, "materials", f);
    await supabase.from("lesson_files").insert({ lesson_id: lesson.id, name: f.name, path });
  }
  redirect(`/classes/${classId}/lessons/${lesson.id}`);
}

// ---------- Rubrics ----------
export async function aiDraftRubric(task: string, total: number) {
  await requireTeacher();
  try {
    return { criteria: await ai.draftRubric(task, total) };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function saveRubric(input: { name: string; criteria: ai.RubricCriterion[] }) {
  const { supabase, profile } = await requireTeacher();
  const criteria = input.criteria.filter((c) => c.name.trim()).map((c) => ({ ...c, max: Math.max(0, Math.round(+c.max || 0)) }));
  if (!input.name.trim() || !criteria.length) return { error: "Give the rubric a name and at least one criterion" };
  const { error } = await supabase.from("rubrics").insert({ owner_id: profile.id, name: input.name.trim(), criteria });
  if (error) return { error: error.message };
  revalidatePath("/rubrics");
  return {};
}

// ---------- Assessments ----------
export async function aiGenerateQuestions(input: {
  classId: string;
  lessonId: string | null;
  topic: string;
  kind: string;
  mcq: number;
  short: number;
  essay: number;
  difficulty: string;
  extra: string;
}) {
  const { supabase } = await assertTeacherOf(input.classId);
  const { data: cls } = await supabase.from("classes").select("code, title").eq("id", input.classId).single();
  let lessonText = "";
  if (input.lessonId) {
    const { data: l } = await supabase.from("lessons").select("title, body").eq("id", input.lessonId).single();
    if (l) lessonText = `${l.title}\n\n${l.body}`;
  }
  try {
    const questions = await ai.generateQuestions({
      course: `${cls?.code} ${cls?.title}`,
      topic: input.topic,
      lessonText,
      kind: input.kind,
      mcq: clamp(input.mcq, 0, 30),
      short: clamp(input.short, 0, 10),
      essay: clamp(input.essay, 0, 5),
      difficulty: input.difficulty,
      extra: input.extra,
    });
    return { questions };
  } catch (e) {
    return { error: (e as Error).message };
  }
}
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(+n || 0)));

export type DraftQuestion = { kind: "mcq" | "short" | "essay"; prompt: string; choices: string[]; answer_index: number; points: number };

export async function saveAssessment(input: {
  classId: string;
  title: string;
  kind: string;
  instructions: string;
  dueAt: string | null;
  rubricId: string | null;
  publish: boolean;
  questions: DraftQuestion[];
}) {
  const { supabase } = await assertTeacherOf(input.classId);
  if (!input.title.trim()) return { error: "Add a title" };
  if (!input.questions.length) return { error: "Add at least one question" };
  for (const [i, q] of input.questions.entries()) {
    if (!q.prompt.trim()) return { error: `Question ${i + 1} has no text` };
    if (q.kind === "mcq" && (q.choices.filter((c) => c.trim()).length < 2 || !q.choices[q.answer_index]?.trim()))
      return { error: `Question ${i + 1} needs at least two choices and a correct answer` };
  }
  const { data: a, error } = await supabase
    .from("assessments")
    .insert({
      class_id: input.classId,
      title: input.title.trim(),
      kind: input.kind,
      instructions: input.instructions,
      due_at: input.dueAt ? new Date(input.dueAt).toISOString() : null,
      rubric_id: input.rubricId || null,
      published: input.publish,
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  for (const [i, q] of input.questions.entries()) {
    const { data: row, error: qe } = await supabase
      .from("questions")
      .insert({ assessment_id: a.id, position: i, kind: q.kind, prompt: q.prompt, choices: q.kind === "mcq" ? q.choices : [], points: clamp(q.points, 0, 1000) })
      .select("id")
      .single();
    if (qe) return { error: qe.message };
    if (q.kind === "mcq") await supabase.from("answer_keys").insert({ question_id: row.id, answer_index: q.answer_index });
  }
  revalidatePath(`/classes/${input.classId}`);
  return { id: a.id as string };
}

export async function setPublished(form: FormData) {
  const id = String(form.get("assessment_id"));
  const { supabase } = await requireTeacher();
  const { data: a } = await supabase.from("assessments").select("class_id").eq("id", id).single();
  if (!a) throw new Error("Not found");
  await assertTeacherOf(a.class_id);
  await supabase.from("assessments").update({ published: form.get("published") === "true" }).eq("id", id);
  revalidatePath(`/assessments/${id}`);
}

export async function submitAssessment(form: FormData) {
  const { supabase } = await requireProfile();
  const assessmentId = String(form.get("assessment_id"));
  const responses: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (k.startsWith("q_")) responses[k.slice(2)] = String(v);
  const { data, error } = await supabase.rpc("submit_assessment", { p_assessment: assessmentId, p_responses: responses });
  if (error) throw new Error(error.message.includes("duplicate") ? "You already submitted this" : error.message);
  redirect(`/submissions/${data}`);
}

// ---------- Grading ----------
async function loadForGrading(answerId: string) {
  const { supabase } = await requireTeacher();
  const { data: an } = await supabase
    .from("answers")
    .select("id, response, submission_id, questions(id, prompt, points, assessment_id, assessments(class_id, rubric_id, rubrics(criteria)))")
    .eq("id", answerId)
    .single();
  if (!an) throw new Error("Answer not found");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const q = an.questions as any;
  await assertTeacherOf(q.assessments.class_id);
  return { supabase, an, q };
}

export async function aiGradeAnswer(answerId: string) {
  const { supabase, an, q } = await loadForGrading(answerId);
  try {
    const grade = await ai.gradeEssay({
      question: q.prompt,
      points: q.points,
      rubric: (q.assessments.rubrics?.criteria ?? []) as ai.RubricCriterion[],
      answer: an.response,
    });
    await supabase.from("grading_drafts").upsert({
      answer_id: answerId,
      criteria: grade.criteria,
      feedback: grade.feedback,
      score: grade.score,
      model: ai.MODEL,
    });
    return { grade };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function releaseGrades(input: {
  submissionId: string;
  answers: { id: string; score: number; feedback: string; criteria: unknown }[];
}) {
  const { supabase } = await requireTeacher();
  const { data: sub } = await supabase.from("submissions").select("id, assessment_id, assessments(class_id)").eq("id", input.submissionId).single();
  if (!sub) return { error: "Submission not found" };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await assertTeacherOf((sub.assessments as any).class_id);
  for (const a of input.answers) {
    const { error } = await supabase.from("answers").update({ score: a.score, feedback: a.feedback, criteria: a.criteria }).eq("id", a.id).eq("submission_id", sub.id);
    if (error) return { error: error.message };
  }
  const { data: all } = await supabase.from("answers").select("score").eq("submission_id", sub.id);
  if (all?.some((r) => r.score === null)) return { error: "Every answer needs a score before release" };
  const total = (all ?? []).reduce((t, r) => t + Number(r.score), 0);
  await supabase.from("submissions").update({ status: "graded", total, released_at: new Date().toISOString() }).eq("id", sub.id);
  revalidatePath(`/submissions/${sub.id}`);
  return { total };
}

// ---------- Performance ----------
export async function aiClassInsights(classId: string) {
  const { supabase } = await assertTeacherOf(classId);
  try {
    const stats = await classPerformance(supabase, classId);
    return { insights: await ai.classInsights(stats) };
  } catch (e) {
    return { error: (e as Error).message };
  }
}
