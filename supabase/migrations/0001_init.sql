-- University LMS: initial schema
-- Run in the Supabase SQL editor, or with `supabase db push`.

create extension if not exists pgcrypto;

-- ---------- Profiles ----------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  role text not null default 'student' check (role in ('student', 'teacher', 'admin')),
  created_at timestamptz not null default now()
);

-- New users always start as students. The app promotes teachers on the server
-- (service role) after checking the teacher sign-up code.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users for each row execute function public.handle_new_user();

-- ---------- Classes ----------
create table public.classes (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  title text not null,
  schedule text not null default '',
  description text not null default '',
  teacher_id uuid not null references public.profiles (id) on delete restrict,
  join_code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 6)),
  syllabus_path text,
  syllabus_name text,
  created_at timestamptz not null default now()
);

create table public.enrollments (
  class_id uuid not null references public.classes (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  enrolled_at timestamptz not null default now(),
  primary key (class_id, student_id)
);

-- ---------- Lessons and materials ----------
create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  title text not null,
  body text not null default '',
  video_url text,
  position int not null default 0,
  created_at timestamptz not null default now()
);

create table public.lesson_files (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  name text not null,
  path text not null,
  created_at timestamptz not null default now()
);

-- ---------- Rubrics ----------
-- criteria: [{ "name": text, "description": text, "max": int }]
create table public.rubrics (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  criteria jsonb not null default '[]',
  created_at timestamptz not null default now()
);

-- ---------- Assessments ----------
create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  title text not null,
  kind text not null default 'quiz' check (kind in ('quiz', 'assignment', 'homework', 'exam')),
  instructions text not null default '',
  due_at timestamptz,
  rubric_id uuid references public.rubrics (id) on delete set null,
  published boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  position int not null default 0,
  kind text not null check (kind in ('mcq', 'short', 'essay')),
  prompt text not null,
  choices jsonb not null default '[]',
  points int not null default 1 check (points >= 0)
);

-- Kept apart from questions so students can never read the answer key.
create table public.answer_keys (
  question_id uuid primary key references public.questions (id) on delete cascade,
  answer_index int not null
);

-- ---------- Submissions ----------
create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  submitted_at timestamptz not null default now(),
  status text not null default 'submitted' check (status in ('submitted', 'graded')),
  total numeric,
  released_at timestamptz,
  unique (assessment_id, student_id)
);

-- score/feedback/criteria are what the student sees once released.
create table public.answers (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete cascade,
  response text not null default '',
  score numeric,
  criteria jsonb,
  feedback text,
  unique (submission_id, question_id)
);

-- AI grading drafts: teacher-only until the teacher releases a grade.
create table public.grading_drafts (
  answer_id uuid primary key references public.answers (id) on delete cascade,
  criteria jsonb not null,
  feedback text not null default '',
  score numeric not null,
  model text not null,
  created_at timestamptz not null default now()
);

create index on public.enrollments (student_id);
create index on public.lessons (class_id, position);
create index on public.assessments (class_id);
create index on public.questions (assessment_id, position);
create index on public.submissions (assessment_id);
create index on public.submissions (student_id);
create index on public.answers (submission_id);

-- ---------- Helper functions for policies ----------
create function public.is_teacher_of(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from classes where id = cid and teacher_id = auth.uid())
$$;

create function public.is_enrolled(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from enrollments where class_id = cid and student_id = auth.uid())
$$;

create function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid()
$$;

create function public.class_of_assessment(aid uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select class_id from assessments where id = aid
$$;

create function public.class_of_lesson(lid uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select class_id from lessons where id = lid
$$;

-- ---------- Row level security ----------
alter table public.profiles enable row level security;
alter table public.classes enable row level security;
alter table public.enrollments enable row level security;
alter table public.lessons enable row level security;
alter table public.lesson_files enable row level security;
alter table public.rubrics enable row level security;
alter table public.assessments enable row level security;
alter table public.questions enable row level security;
alter table public.answer_keys enable row level security;
alter table public.submissions enable row level security;
alter table public.answers enable row level security;
alter table public.grading_drafts enable row level security;

-- Profiles: everyone signed in can see names (class rosters); you edit only your name.
create policy "profiles readable" on public.profiles for select to authenticated using (true);
create policy "profiles self update" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid() and role = (select role from public.profiles where id = auth.uid()));

-- Classes: catalog is visible to all signed-in users; teachers manage their own.
create policy "classes readable" on public.classes for select to authenticated using (true);
create policy "teachers create classes" on public.classes for insert to authenticated
  with check (teacher_id = auth.uid() and public.my_role() in ('teacher', 'admin'));
create policy "teachers update own classes" on public.classes for update to authenticated
  using (teacher_id = auth.uid()) with check (teacher_id = auth.uid());
create policy "teachers delete own classes" on public.classes for delete to authenticated
  using (teacher_id = auth.uid());

-- Enrollments: students enroll themselves; teachers see their rosters.
create policy "enrollments readable" on public.enrollments for select to authenticated
  using (student_id = auth.uid() or public.is_teacher_of(class_id));
create policy "students enroll" on public.enrollments for insert to authenticated
  with check (student_id = auth.uid());
create policy "students or teacher unenroll" on public.enrollments for delete to authenticated
  using (student_id = auth.uid() or public.is_teacher_of(class_id));

-- Lessons and files: teacher writes, teacher and enrolled students read.
create policy "lessons read" on public.lessons for select to authenticated
  using (public.is_teacher_of(class_id) or public.is_enrolled(class_id));
create policy "lessons write" on public.lessons for all to authenticated
  using (public.is_teacher_of(class_id)) with check (public.is_teacher_of(class_id));
create policy "lesson files read" on public.lesson_files for select to authenticated
  using (public.is_teacher_of(public.class_of_lesson(lesson_id)) or public.is_enrolled(public.class_of_lesson(lesson_id)));
create policy "lesson files write" on public.lesson_files for all to authenticated
  using (public.is_teacher_of(public.class_of_lesson(lesson_id)))
  with check (public.is_teacher_of(public.class_of_lesson(lesson_id)));

-- Rubrics: owners manage; anyone in a class can read rubrics attached to its assessments.
create policy "rubrics read" on public.rubrics for select to authenticated using (
  owner_id = auth.uid() or exists (
    select 1 from public.assessments a where a.rubric_id = rubrics.id
      and (public.is_teacher_of(a.class_id) or (a.published and public.is_enrolled(a.class_id)))));
create policy "rubrics write" on public.rubrics for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid() and public.my_role() in ('teacher', 'admin'));

-- Assessments and questions: students see published ones in their classes.
create policy "assessments read" on public.assessments for select to authenticated
  using (public.is_teacher_of(class_id) or (published and public.is_enrolled(class_id)));
create policy "assessments write" on public.assessments for all to authenticated
  using (public.is_teacher_of(class_id)) with check (public.is_teacher_of(class_id));
create policy "questions read" on public.questions for select to authenticated using (
  exists (select 1 from public.assessments a where a.id = assessment_id
    and (public.is_teacher_of(a.class_id) or (a.published and public.is_enrolled(a.class_id)))));
create policy "questions write" on public.questions for all to authenticated
  using (public.is_teacher_of(public.class_of_assessment(assessment_id)))
  with check (public.is_teacher_of(public.class_of_assessment(assessment_id)));
create policy "answer keys teacher only" on public.answer_keys for all to authenticated
  using (exists (select 1 from public.questions q where q.id = question_id
    and public.is_teacher_of(public.class_of_assessment(q.assessment_id))))
  with check (exists (select 1 from public.questions q where q.id = question_id
    and public.is_teacher_of(public.class_of_assessment(q.assessment_id))));

-- Submissions and answers: students read their own (inserted via submit_assessment);
-- only the class teacher can change scores.
create policy "submissions read" on public.submissions for select to authenticated
  using (student_id = auth.uid() or public.is_teacher_of(public.class_of_assessment(assessment_id)));
create policy "submissions teacher update" on public.submissions for update to authenticated
  using (public.is_teacher_of(public.class_of_assessment(assessment_id)))
  with check (public.is_teacher_of(public.class_of_assessment(assessment_id)));
create policy "answers read" on public.answers for select to authenticated using (
  exists (select 1 from public.submissions s where s.id = submission_id
    and (s.student_id = auth.uid() or public.is_teacher_of(public.class_of_assessment(s.assessment_id)))));
create policy "answers teacher update" on public.answers for update to authenticated using (
  exists (select 1 from public.submissions s where s.id = submission_id
    and public.is_teacher_of(public.class_of_assessment(s.assessment_id))));
create policy "drafts teacher only" on public.grading_drafts for all to authenticated
  using (exists (select 1 from public.answers an join public.submissions s on s.id = an.submission_id
    where an.id = answer_id and public.is_teacher_of(public.class_of_assessment(s.assessment_id))))
  with check (exists (select 1 from public.answers an join public.submissions s on s.id = an.submission_id
    where an.id = answer_id and public.is_teacher_of(public.class_of_assessment(s.assessment_id))));

-- ---------- RPCs ----------
-- Join a class by its code.
create function public.join_class(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  select id into cid from classes where join_code = upper(trim(p_code));
  if cid is null then raise exception 'No class has that join code'; end if;
  insert into enrollments (class_id, student_id) values (cid, auth.uid()) on conflict do nothing;
  return cid;
end $$;

-- Submit answers once. Multiple choice is scored here against the hidden key;
-- written answers wait for the teacher. p_responses: { "<question_id>": "<text or choice index>" }
create function public.submit_assessment(p_assessment uuid, p_responses jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  sid uuid; a record; q record; resp text; pending boolean := false; tot numeric := 0; sc numeric;
begin
  select * into a from assessments where id = p_assessment;
  if a is null or not a.published or not is_enrolled(a.class_id) then
    raise exception 'You cannot submit this assessment';
  end if;
  insert into submissions (assessment_id, student_id) values (p_assessment, auth.uid()) returning id into sid;
  for q in select qq.*, k.answer_index from questions qq left join answer_keys k on k.question_id = qq.id
           where qq.assessment_id = p_assessment loop
    resp := coalesce(p_responses ->> q.id::text, '');
    if q.kind = 'mcq' then
      sc := case when resp ~ '^\d+$' and resp::int = q.answer_index then q.points else 0 end;
      tot := tot + sc;
    else
      sc := null; pending := true;
    end if;
    insert into answers (submission_id, question_id, response, score) values (sid, q.id, resp, sc);
  end loop;
  if not pending then
    update submissions set status = 'graded', total = tot, released_at = now() where id = sid;
  end if;
  return sid;
end $$;

-- Answer key for a student's own, already-graded submission (for review after grading).
create function public.review_key(p_submission uuid) returns table (question_id uuid, answer_index int)
language sql stable security definer set search_path = public as $$
  select k.question_id, k.answer_index from submissions s
  join questions q on q.assessment_id = s.assessment_id
  join answer_keys k on k.question_id = q.id
  where s.id = p_submission and s.status = 'graded'
    and (s.student_id = auth.uid() or is_teacher_of(class_of_assessment(s.assessment_id)))
$$;

revoke execute on function public.join_class(text) from anon;
revoke execute on function public.submit_assessment(uuid, jsonb) from anon;
revoke execute on function public.review_key(uuid) from anon;

-- ---------- Storage: syllabus, lesson materials, videos ----------
-- Files are stored under "<class_id>/...".
insert into storage.buckets (id, name, public) values ('course-files', 'course-files', false)
  on conflict (id) do nothing;

create policy "course files read" on storage.objects for select to authenticated using (
  bucket_id = 'course-files' and (
    public.is_teacher_of(((storage.foldername(name))[1])::uuid)
    or public.is_enrolled(((storage.foldername(name))[1])::uuid)));
create policy "course files teacher write" on storage.objects for insert to authenticated with check (
  bucket_id = 'course-files' and public.is_teacher_of(((storage.foldername(name))[1])::uuid));
create policy "course files teacher delete" on storage.objects for delete to authenticated using (
  bucket_id = 'course-files' and public.is_teacher_of(((storage.foldername(name))[1])::uuid));
