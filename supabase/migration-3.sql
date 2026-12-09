-- =====================================================================
-- 차력토익 3단계: 문제 은행, 선생님 테스트(만들기·배정·응시·결과)
-- migration-2.sql 다음에 실행하세요. 여러 번 실행해도 안전합니다.
-- 정답은 학생에게 내려보내지 않고 서버에서 채점합니다.
-- =====================================================================

-- ---------- 문제 은행 ----------
-- kind: meaning(뜻 고르기) / vocab(Part 5 어휘) / pos(Part 5 품사)
-- owner_id 가 비어 있으면 공용 문제(앱이 처음부터 넣어 둔 초안)
create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles (id) on delete set null,
  day int,
  word_id int references public.words (id) on delete set null,
  kind text not null check (kind in ('meaning', 'vocab', 'pos')),
  prompt text not null,
  choices text[] not null check (array_length(choices, 1) = 4),
  answer int not null check (answer between 0 and 3),
  explanation text not null default '',
  reviewed boolean not null default false,
  difficulty int check (difficulty between 1 and 10),   -- 난이도 1(쉬움) ~ 10(어려움), 비워 둘 수 있음
  source text not null default '',                     -- 참고한 자료 이름 (예: 기출 2권 test1)
  created_at timestamptz not null default now()
);
alter table public.questions add column if not exists difficulty int check (difficulty between 1 and 10);
alter table public.questions add column if not exists source text not null default '';
create index if not exists questions_day_kind on public.questions (day, kind);

-- ---------- 테스트 ----------
create table if not exists public.tests (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  class_id uuid references public.classes (id) on delete set null,
  title text not null,
  per_question_sec int not null default 20 check (per_question_sec between 5 and 300),
  shuffle boolean not null default true,
  start_at timestamptz,
  end_at timestamptz,
  max_attempts int not null default 1 check (max_attempts between 1 and 20),
  reveal text not null default 'after_submit' check (reveal in ('after_submit', 'after_end', 'never')),
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_at timestamptz not null default now()
);

create table if not exists public.test_questions (
  test_id uuid not null references public.tests (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete cascade,
  position int not null,
  primary key (test_id, question_id)
);

create table if not exists public.test_attempts (
  id uuid primary key default gen_random_uuid(),
  test_id uuid not null references public.tests (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  answers jsonb not null default '{}',   -- { "문항id": 고른 보기 번호(0~3, 시간 초과 -1) }
  score int not null default 0,
  total int not null default 0,
  seconds int not null default 0,
  submitted_at timestamptz not null default now()
);
create index if not exists attempts_test on public.test_attempts (test_id);

-- ---------- 도우미 ----------
create or replace function public.owns_test(tid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from tests where id = tid and teacher_id = auth.uid())
$$;

create or replace function public.active_in_class(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from enrollments where class_id = cid and student_id = auth.uid() and status = 'active')
$$;

-- ---------- 보안 규칙 ----------
alter table public.questions enable row level security;
alter table public.tests enable row level security;
alter table public.test_questions enable row level security;
alter table public.test_attempts enable row level security;

-- 문제 은행: 선생님만 (학생은 아래 RPC로 정답 없이 받음)
drop policy if exists q_select on public.questions;
create policy q_select on public.questions for select using (is_teacher());
drop policy if exists q_insert on public.questions;
create policy q_insert on public.questions for insert with check (is_teacher() and owner_id = auth.uid());
drop policy if exists q_update on public.questions;
create policy q_update on public.questions for update using (is_teacher() and (owner_id = auth.uid() or owner_id is null));
drop policy if exists q_delete on public.questions;
create policy q_delete on public.questions for delete using (is_teacher() and (owner_id = auth.uid() or owner_id is null));

-- 테스트: 선생님은 자기 것, 학생은 자기 반에 배정된 것만 보기
drop policy if exists t_select on public.tests;
create policy t_select on public.tests for select using (
  teacher_id = auth.uid() or (status = 'published' and class_id is not null and active_in_class(class_id))
);
drop policy if exists t_insert on public.tests;
create policy t_insert on public.tests for insert with check (is_teacher() and teacher_id = auth.uid() and (class_id is null or owns_class(class_id)));
drop policy if exists t_update on public.tests;
create policy t_update on public.tests for update using (teacher_id = auth.uid()) with check (class_id is null or owns_class(class_id));
drop policy if exists t_delete on public.tests;
create policy t_delete on public.tests for delete using (teacher_id = auth.uid());

drop policy if exists tq_all on public.test_questions;
create policy tq_all on public.test_questions for all using (owns_test(test_id)) with check (owns_test(test_id));

drop policy if exists ta_select on public.test_attempts;
create policy ta_select on public.test_attempts for select using (student_id = auth.uid() or owns_test(test_id));

grant select, insert, update, delete on public.questions, public.tests, public.test_questions to authenticated;
grant select on public.test_attempts to authenticated;
grant select on public.questions, public.tests, public.test_questions, public.test_attempts to anon;

-- ---------- 학생: 문제 받기 (정답 없이) ----------
create or replace function public.start_test(p_test uuid)
returns table (question_id uuid, pos int, kind text, prompt text, choices text[])
language plpgsql security definer set search_path = public as $$
declare t tests; used int;
begin
  select * into t from tests where id = p_test and status = 'published';
  if not found or t.class_id is null or not active_in_class(t.class_id) then
    raise exception '응시할 수 없는 테스트예요';
  end if;
  if t.start_at is not null and now() < t.start_at then raise exception '아직 응시 기간이 아니에요'; end if;
  if t.end_at is not null and now() > t.end_at then raise exception '응시 기간이 끝났어요'; end if;
  select count(*) into used from test_attempts where test_id = p_test and student_id = auth.uid();
  if used >= t.max_attempts then raise exception '응시 횟수를 모두 썼어요'; end if;
  return query
    select q.id, tq.position, q.kind, q.prompt, q.choices
    from test_questions tq join questions q on q.id = tq.question_id
    where tq.test_id = p_test order by tq.position;
end $$;

-- ---------- 학생: 제출하고 채점 ----------
create or replace function public.submit_test(p_test uuid, p_answers jsonb, p_seconds int)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare t tests; used int; v_score int := 0; v_total int := 0; r record; a_id uuid; v_choice int;
begin
  select * into t from tests where id = p_test and status = 'published';
  if not found or t.class_id is null or not active_in_class(t.class_id) then
    raise exception '응시할 수 없는 테스트예요';
  end if;
  if t.end_at is not null and now() > t.end_at + interval '10 minutes' then raise exception '응시 기간이 끝났어요'; end if;
  select count(*) into used from test_attempts where test_id = p_test and student_id = auth.uid();
  if used >= t.max_attempts then raise exception '응시 횟수를 모두 썼어요'; end if;

  for r in select q.id, q.answer from test_questions tq join questions q on q.id = tq.question_id where tq.test_id = p_test loop
    v_total := v_total + 1;
    v_choice := coalesce((p_answers ->> r.id::text)::int, -1);
    if v_choice = r.answer then v_score := v_score + 1; end if;
  end loop;

  insert into test_attempts (test_id, student_id, answers, score, total, seconds)
  values (p_test, auth.uid(), coalesce(p_answers, '{}'), v_score, v_total, greatest(0, coalesce(p_seconds, 0)))
  returning id into a_id;
  return jsonb_build_object('attempt_id', a_id, 'score', v_score, 'total', v_total);
end $$;

-- ---------- 학생: 정답·해설 보기 (선생님이 정한 공개 시점에 따라) ----------
create or replace function public.review_test(p_test uuid)
returns table (question_id uuid, pos int, kind text, prompt text, choices text[], answer int, explanation text, my_choice int)
language plpgsql security definer set search_path = public as $$
declare t tests; last_answers jsonb;
begin
  select * into t from tests where id = p_test and status = 'published';
  if not found or t.class_id is null or not active_in_class(t.class_id) then raise exception '볼 수 없는 테스트예요'; end if;
  if t.reveal = 'never' then raise exception '선생님이 정답을 공개하지 않았어요'; end if;
  if t.reveal = 'after_end' and (t.end_at is null or now() < t.end_at) then raise exception '정답은 응시 기간이 끝난 뒤에 공개돼요'; end if;
  select a.answers into last_answers from test_attempts a
    where a.test_id = p_test and a.student_id = auth.uid() order by a.submitted_at desc limit 1;
  if last_answers is null then raise exception '먼저 응시해 주세요'; end if;
  return query
    select q.id, tq.position, q.kind, q.prompt, q.choices, q.answer, q.explanation,
           coalesce((last_answers ->> q.id::text)::int, -1)
    from test_questions tq join questions q on q.id = tq.question_id
    where tq.test_id = p_test order by tq.position;
end $$;

grant execute on function public.owns_test(uuid), public.active_in_class(uuid),
  public.start_test(uuid), public.submit_test(uuid, jsonb, int), public.review_test(uuid) to authenticated;

-- 퇴원 시 테스트 응시 기록도 학습 기록으로 보고 함께 삭제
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
  end if;
end $$;
grant execute on function public.withdraw_student(uuid) to authenticated;

notify pgrst, 'reload schema';
