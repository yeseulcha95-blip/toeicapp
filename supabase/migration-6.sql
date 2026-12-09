-- =====================================================================
-- 차력토익 5단계: 수업 복습 (스터디 · 동영상)
-- migration-5.sql 다음에 실행하세요. 여러 번 실행해도 안전합니다.
-- =====================================================================

-- ---------- 수업 (선생님이 반에 올리는 복습 자료) ----------
create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  teacher_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  lesson_date date not null default (now() at time zone 'Asia/Seoul')::date,
  title text not null check (char_length(title) between 1 and 80),
  body text not null default '',               -- 수업 자료 (글, 링크)
  video_url text not null default '',          -- 유튜브 링크 또는 영상 파일 주소
  video_due timestamptz,                       -- 영상 시청 마감 (없으면 마감 없음)
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_at timestamptz not null default now()
);
create index if not exists lessons_class on public.lessons (class_id, lesson_date desc);

create table if not exists public.lesson_questions (
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete cascade,
  position int not null default 0,
  primary key (lesson_id, question_id)
);

-- 학생별 마감 연장
create table if not exists public.lesson_extensions (
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  due timestamptz not null,
  primary key (lesson_id, student_id)
);

-- 영상 시청 기록
create table if not exists public.video_progress (
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  watched_seconds int not null default 0,   -- 실제로 재생한 시간(초)
  duration int not null default 0,          -- 영상 길이(초)
  last_pos int not null default 0,          -- 이어보기 위치(초)
  completed boolean not null default false, -- 90% 이상 보면 완료
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (lesson_id, student_id)
);

-- 스터디 기록: 문제마다 연속 정답 수, 2번 연속 맞히면 통과
create table if not exists public.study_progress (
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete cascade,
  streak int not null default 0,
  tries int not null default 0,
  wrong int not null default 0,
  cleared boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (lesson_id, student_id, question_id)
);

-- ---------- 도우미 ----------
create or replace function public.owns_lesson(lid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from lessons l join classes c on c.id = l.class_id where l.id = lid and c.teacher_id = auth.uid())
$$;

create or replace function public.can_see_lesson(lid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from lessons l join enrollments e on e.class_id = l.class_id
     where l.id = lid and l.status = 'published' and e.student_id = auth.uid() and e.status = 'active')
$$;

-- ---------- 보안 규칙 ----------
alter table public.lessons enable row level security;
alter table public.lesson_questions enable row level security;
alter table public.lesson_extensions enable row level security;
alter table public.video_progress enable row level security;
alter table public.study_progress enable row level security;

drop policy if exists lessons_select on public.lessons;
create policy lessons_select on public.lessons for select using (owns_class(class_id) or can_see_lesson(id));
drop policy if exists lessons_insert on public.lessons;
create policy lessons_insert on public.lessons for insert with check (owns_class(class_id) and teacher_id = auth.uid());
drop policy if exists lessons_update on public.lessons;
create policy lessons_update on public.lessons for update using (owns_class(class_id)) with check (owns_class(class_id));
drop policy if exists lessons_delete on public.lessons;
create policy lessons_delete on public.lessons for delete using (owns_class(class_id));

-- 학생은 문제(정답 포함)를 직접 못 읽고, 아래 함수로만 풀어요.
drop policy if exists lq_select on public.lesson_questions;
create policy lq_select on public.lesson_questions for select using (owns_lesson(lesson_id) or can_see_lesson(lesson_id));
drop policy if exists lq_write on public.lesson_questions;
create policy lq_write on public.lesson_questions for all using (owns_lesson(lesson_id)) with check (owns_lesson(lesson_id));

drop policy if exists ext_select on public.lesson_extensions;
create policy ext_select on public.lesson_extensions for select using (owns_lesson(lesson_id) or student_id = auth.uid());
drop policy if exists ext_write on public.lesson_extensions;
create policy ext_write on public.lesson_extensions for all using (owns_lesson(lesson_id)) with check (owns_lesson(lesson_id));

drop policy if exists vp_select on public.video_progress;
create policy vp_select on public.video_progress for select using (student_id = auth.uid() or owns_lesson(lesson_id));
drop policy if exists sp_select on public.study_progress;
create policy sp_select on public.study_progress for select using (student_id = auth.uid() or owns_lesson(lesson_id));

grant select, insert, update, delete on public.lessons, public.lesson_questions, public.lesson_extensions to authenticated;
grant select on public.video_progress, public.study_progress to authenticated;

-- ---------- 함수 ----------
-- 영상 시청 기록 저장: 재생한 시간은 더해서, 영상 길이·위치는 최신으로
create or replace function public.save_video_progress(p_lesson uuid, p_add int, p_duration int, p_pos int)
returns void
language plpgsql security definer set search_path = public as $$
declare v_dur int := greatest(coalesce(p_duration, 0), 0);
begin
  if not can_see_lesson(p_lesson) then raise exception '볼 수 없는 수업이에요'; end if;
  insert into video_progress as v (lesson_id, student_id, watched_seconds, duration, last_pos)
  values (p_lesson, auth.uid(), least(greatest(p_add, 0), 600), v_dur, greatest(p_pos, 0))
  on conflict (lesson_id, student_id) do update set
    watched_seconds = least(v.watched_seconds + least(greatest(p_add, 0), 600), greatest(v_dur, v.duration) * 3),
    duration = greatest(v_dur, v.duration),
    last_pos = greatest(p_pos, 0),
    updated_at = now();
  update video_progress set completed = true, completed_at = coalesce(completed_at, now())
   where lesson_id = p_lesson and student_id = auth.uid() and not completed
     and duration > 0 and watched_seconds >= duration * 0.9;
end $$;

-- 스터디 문제 (정답 없이) + 내 진행 상황
create or replace function public.lesson_study(p_lesson uuid)
returns table (question_id uuid, pos int, kind text, prompt text, choices text[], streak int, tries int, cleared boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not can_see_lesson(p_lesson) then raise exception '볼 수 없는 수업이에요'; end if;
  return query
    select q.id, lq.position, q.kind, q.prompt, q.choices,
           coalesce(sp.streak, 0), coalesce(sp.tries, 0), coalesce(sp.cleared, false)
      from lesson_questions lq
      join questions q on q.id = lq.question_id
      left join study_progress sp on sp.lesson_id = lq.lesson_id and sp.question_id = q.id and sp.student_id = auth.uid()
     where lq.lesson_id = p_lesson
     order by lq.position;
end $$;

-- 스터디 답 제출: 서버에서 채점하고 정답·해설·연속 정답 수를 돌려줌
create or replace function public.lesson_answer(p_lesson uuid, p_question uuid, p_choice int)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_q questions; v_ok boolean; v_sp study_progress;
begin
  if not can_see_lesson(p_lesson) then raise exception '볼 수 없는 수업이에요'; end if;
  select q.* into v_q from questions q join lesson_questions lq on lq.question_id = q.id
   where lq.lesson_id = p_lesson and q.id = p_question;
  if v_q.id is null then raise exception '이 수업의 문제가 아니에요'; end if;
  v_ok := coalesce(p_choice = v_q.answer, false);
  insert into study_progress as s (lesson_id, student_id, question_id, streak, tries, wrong, cleared)
  values (p_lesson, auth.uid(), p_question, case when v_ok then 1 else 0 end, 1, case when v_ok then 0 else 1 end, false)
  on conflict (lesson_id, student_id, question_id) do update set
    streak = case when v_ok then s.streak + 1 else 0 end,
    tries = s.tries + 1,
    wrong = s.wrong + case when v_ok then 0 else 1 end,
    cleared = s.cleared or (v_ok and s.streak + 1 >= 2),
    updated_at = now()
  returning * into v_sp;
  return jsonb_build_object('correct', v_ok, 'answer', v_q.answer, 'explanation', v_q.explanation,
                            'streak', v_sp.streak, 'cleared', v_sp.cleared);
end $$;

-- 스터디 처음부터 다시
create or replace function public.lesson_study_reset(p_lesson uuid)
returns void
language sql security definer set search_path = public as $$
  delete from study_progress where lesson_id = p_lesson and student_id = auth.uid();
$$;

grant execute on function public.owns_lesson(uuid), public.can_see_lesson(uuid) to authenticated;
grant execute on function public.save_video_progress(uuid, int, int, int) to authenticated;
grant execute on function public.lesson_study(uuid) to authenticated;
grant execute on function public.lesson_answer(uuid, uuid, int) to authenticated;
grant execute on function public.lesson_study_reset(uuid) to authenticated;

-- 퇴원 시 수업 복습 기록도 함께 삭제
create or replace function public.withdraw_student(p_enrollment uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare v_student uuid;
begin
  update enrollments e set status = 'withdrawn', left_at = now()
    from classes c
   where e.id = p_enrollment and c.id = e.class_id
     and c.teacher_id = auth.uid() and e.status = 'active'
  returning e.student_id into v_student;
  if v_student is null then raise exception '재원 중인 학생을 찾을 수 없어요'; end if;
  if not exists (select 1 from enrollments where student_id = v_student and status = 'active') then
    delete from card_progress where student_id = v_student;
    delete from study_sessions where student_id = v_student;
    delete from test_attempts where student_id = v_student;
    delete from attendance where student_id = v_student;
    delete from planner_items where student_id = v_student;
    delete from timer_logs where student_id = v_student;
    delete from study_presence where student_id = v_student;
    delete from video_progress where student_id = v_student;
    delete from study_progress where student_id = v_student;
    delete from lesson_extensions where student_id = v_student;
  end if;
end $$;
grant execute on function public.withdraw_student(uuid) to authenticated;

notify pgrst, 'reload schema';

select 'migration-6 완료' as result;
