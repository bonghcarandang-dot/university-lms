# University LMS

A learning management system for the university. Students enroll in classes, follow lessons (text, videos, materials), take quizzes and assignments, and see their scores. Teachers create classes, upload syllabi and lessons, build assessments with AI, grade essays with AI against rubrics, and track class performance.

Built with Next.js (App Router, TypeScript), Supabase (Postgres, auth, file storage) and the Claude API (Claude Opus 5.5).

## What's in this version

**Students**
- Sign up, browse the class catalog, enroll directly or with a join code
- Lessons with embedded video (YouTube, Vimeo, Google Drive or an uploaded file) and downloadable materials
- Syllabus per class
- Take quizzes and assignments (multiple choice, short answer, essay). Multiple choice is scored immediately on the server; the answer key is never sent to the browser
- See released scores, per-criterion rubric scores and teacher feedback; dashboard of what's due

**Teachers**
- Create classes (each gets a join code), upload the syllabus, add lessons with videos and files
- **Create with AI**: pick a lesson, choose how many multiple-choice, short-answer and essay questions, and Claude drafts them with answer keys. Everything is editable before publishing; assessments can stay as drafts
- **Rubric library** with **Draft criteria with AI**
- **Grade with AI**: Claude scores each written answer criterion by criterion, quotes the student's work in its comments, and writes feedback. The result is a draft only teachers can see; the teacher adjusts any score and then releases the grade
- **Performance**: class average, per-student averages, missing work, per-assessment averages, multiple-choice item analysis, and an **AI insights** summary with suggested next steps

## How the AI works

All Claude calls are in [`lib/ai.ts`](lib/ai.ts) and run on the server only.
- Model `claude-opus-5-5`, with structured outputs (a Zod schema) so questions and grades always come back in a fixed shape.
- Server-side refusal fallbacks are enabled (`fallbacks: "default"`).
- Effort: `medium` for question generation and insights, `high` for essay grading, `low` for rubric drafts.
- Student answers are wrapped and treated as data; the grader is told to ignore instructions inside them.
- AI grades never reach students until a teacher releases them (`grading_drafts` is teacher-only by row level security).

## Security model

Row level security is on for every table (see [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql)):
- Students see lessons, files and published assessments only for classes they're enrolled in, and only their own submissions.
- Answer keys live in `answer_keys`, readable only by the class teacher. Submissions go through the `submit_assessment` function, which scores multiple choice against the hidden key. Students can review the key only after their submission is graded.
- Students can't change scores. Teachers can only touch their own classes.
- New accounts are students. An account becomes a teacher only if it signs up with `TEACHER_SIGNUP_CODE`, checked on the server.
- Files live in a private storage bucket and are served with short-lived signed links.

## Setup

1. **Supabase**: create a project at [supabase.com](https://supabase.com). In the SQL editor, run `supabase/migrations/0001_init.sql`. Under Authentication, decide whether to require email confirmation.
2. **Claude API key**: create one at [platform.claude.com](https://platform.claude.com).
3. **Environment**: copy `.env.example` to `.env.local` and fill in the values. `SUPABASE_SERVICE_ROLE_KEY` and `ANTHROPIC_API_KEY` are server-only.
4. **Run**:
   ```bash
   npm install
   npm run dev
   ```
   Open http://localhost:3000, sign up once with the teacher code (teacher) and once without (student).
5. **Deploy**: import the repo in [Vercel](https://vercel.com), add the same environment variables, and deploy. Uploads go through server actions with a 25 MB limit (`next.config.ts`); for longer lecture videos, link them from YouTube or Google Drive.

## Not yet included

- Admin screens (assigning teachers, departments, terms)
- Editing or deleting lessons and assessments after publishing
- Enrollment approval and class capacity
- Late penalties, multiple attempts and timed exams
- Gradebook export (CSV) and email notifications
