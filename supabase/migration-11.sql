-- =====================================================================
-- 차력토익: 테스트를 여러 반에 배정 + 테스트 폴더 + 수업 복습 보관함
-- migration-10.sql 다음에 실행하세요. 여러 번 실행해도 안전합니다.
--
-- 예전에는 테스트 하나에 반 하나(tests.class_id)였는데, 이제 test_classes 로 여러 반에 줄 수 있어요.
-- tests.class_id 는 예전 화면과의 호환용으로 '첫 번째 반'을 담아 둬요.
-- =====================================================================

create table if not exists public.test_classes (
  test_id uuid not null references public.tests (id) on delete cascade,
  class_id uuid not null references public.classes (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (test_id, class_id)
);
create index if not exists test_classes_class on public.test_classes (class_id);

-- 예전 배정을 그대로 옮겨요
insert into public.test_classes (test_id, class_id)
select id, class_id from public.tests where class_id is not null
on conflict do nothing;

create table if not exists public.test_folders (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  created_at timestamptz not null default now()
);
create table if not exists public.test_folder_items (
  folder_id uuid not null references public.test_folders (id) on delete cascade,
  test_id uuid not null references public.tests (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (folder_id, test_id)
);

-- 이 테스트가 내(학생) 반에 배정됐는지
create or replace function public.test_for_me(tid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from test_classes tc where tc.test_id = tid and active_in_class(tc.class_id))
$$;

alter table public.test_classes enable row level security;
alter table public.test_folders enable row level security;
alter table public.test_folder_items enable row level security;

drop policy if exists tc_select on public.test_classes;
create policy tc_select on public.test_classes for select using (owns_test(test_id) or active_in_class(class_id));
drop policy if exists tc_insert on public.test_classes;
create policy tc_insert on public.test_classes for insert with check (owns_test(test_id) and owns_class(class_id));
drop policy if exists tc_delete on public.test_classes;
create policy tc_delete on public.test_classes for delete using (owns_test(test_id));

drop policy if exists tf_all on public.test_folders;
create policy tf_all on public.test_folders for all using (teacher_id = auth.uid()) with check (teacher_id = auth.uid() and is_teacher());
drop policy if exists tfi_all on public.test_folder_items;
create policy tfi_all on public.test_folder_items for all
  using (exists (select 1 from test_folders f where f.id = folder_id and f.teacher_id = auth.uid()))
  with check (exists (select 1 from test_folders f where f.id = folder_id and f.teacher_id = auth.uid()) and owns_test(test_id));

grant select, insert, delete on public.test_classes to authenticated;
grant select, insert, update, delete on public.test_folders, public.test_folder_items to authenticated;

-- 학생이 볼 수 있는 테스트: 내 반 중 하나라도 배정됐으면
drop policy if exists t_select on public.tests;
create policy t_select on public.tests for select using (
  teacher_id = auth.uid() or (status = 'published' and test_for_me(id))
);

-- ---------- 응시 함수들: 여러 반 배정 기준으로 ----------
create or replace function public.start_test(p_test uuid)
returns table (question_id uuid, pos int, kind text, prompt text, choices text[],
               set_id uuid, set_pos int, audio_url text, image_url text, tts text)
language plpgsql security definer set search_path = public as $$
declare t tests; used int;
begin
  select * into t from tests where id = p_test and status = 'published';
  if not found or not test_for_me(t.id) then raise exception '응시할 수 없는 테스트예요'; end if;
  if t.start_at is not null and now() < t.start_at then raise exception '아직 응시 기간이 아니에요'; end if;
  if t.end_at is not null and now() > t.end_at then raise exception '응시 기간이 끝났어요'; end if;
  select count(*) into used from test_attempts where test_id = p_test and student_id = auth.uid();
  if used >= t.max_attempts then raise exception '응시 횟수를 모두 썼어요'; end if;
  return query
    select q.id, tq.position, q.kind, q.prompt, student_choices(q), q.set_id, q.set_pos, q.audio_url, q.image_url, tts_text(q)
    from test_questions tq join questions q on q.id = tq.question_id
    where tq.test_id = p_test order by tq.position;
end $$;

create or replace function public.submit_test(p_test uuid, p_answers jsonb, p_seconds int)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare t tests; used int; v_score int := 0; v_total int := 0; r record; a_id uuid; v_choice int;
begin
  select * into t from tests where id = p_test and status = 'published';
  if not found or not test_for_me(t.id) then raise exception '응시할 수 없는 테스트예요'; end if;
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

create or replace function public.review_test(p_test uuid)
returns table (question_id uuid, pos int, kind text, prompt text, choices text[], answer int, explanation text, my_choice int,
               set_id uuid, set_pos int, audio_url text, image_url text, script text, script_ko text)
language plpgsql security definer set search_path = public as $$
declare t tests; last_answers jsonb;
begin
  select * into t from tests where id = p_test and status = 'published';
  if not found or not test_for_me(t.id) then raise exception '볼 수 없는 테스트예요'; end if;
  if t.reveal = 'never' then raise exception '선생님이 정답을 공개하지 않았어요'; end if;
  if t.reveal = 'after_end' and (t.end_at is null or now() < t.end_at) then raise exception '정답은 응시 기간이 끝난 뒤에 공개돼요'; end if;
  select a.answers into last_answers from test_attempts a
    where a.test_id = p_test and a.student_id = auth.uid() order by a.submitted_at desc limit 1;
  if last_answers is null then raise exception '먼저 응시해 주세요'; end if;
  return query
    select q.id, tq.position, q.kind, q.prompt, q.choices, q.answer, q.explanation,
           coalesce((last_answers ->> q.id::text)::int, -1),
           q.set_id, q.set_pos, q.audio_url, q.image_url, q.script, q.script_ko
    from test_questions tq join questions q on q.id = tq.question_id
    where tq.test_id = p_test order by tq.position;
end $$;

grant execute on function public.test_for_me(uuid), public.start_test(uuid), public.submit_test(uuid, jsonb, int), public.review_test(uuid) to authenticated;

-- =====================================================================
-- 수업 복습 보관함: 반 없이 만들어 두고, 원할 때 반에 적용
-- 반마다 수업 날짜와 영상 마감을 따로 정해요 (매달 같은 내용을 다시 쓸 수 있게).
-- =====================================================================
alter table public.lessons alter column class_id drop not null;

create table if not exists public.lesson_classes (
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  class_id uuid not null references public.classes (id) on delete cascade,
  lesson_date date not null default (now() at time zone 'Asia/Seoul')::date,
  video_due timestamptz,
  added_at timestamptz not null default now(),
  primary key (lesson_id, class_id)
);
create index if not exists lesson_classes_class on public.lesson_classes (class_id);

-- 예전에 공개했던 수업은 그 반에 적용된 것으로 옮겨요
insert into public.lesson_classes (lesson_id, class_id, lesson_date, video_due)
select id, class_id, lesson_date, video_due from public.lessons where class_id is not null and status = 'published'
on conflict do nothing;

create or replace function public.owns_lesson(lid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from lessons l where l.id = lid and l.teacher_id = auth.uid())
$$;

create or replace function public.can_see_lesson(lid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from lesson_classes lc join enrollments e on e.class_id = lc.class_id
     where lc.lesson_id = lid and e.student_id = auth.uid() and e.status = 'active')
$$;

drop policy if exists lessons_select on public.lessons;
create policy lessons_select on public.lessons for select using (teacher_id = auth.uid() or can_see_lesson(id));
drop policy if exists lessons_insert on public.lessons;
create policy lessons_insert on public.lessons for insert with check (teacher_id = auth.uid() and is_teacher());
drop policy if exists lessons_update on public.lessons;
create policy lessons_update on public.lessons for update using (teacher_id = auth.uid()) with check (teacher_id = auth.uid());
drop policy if exists lessons_delete on public.lessons;
create policy lessons_delete on public.lessons for delete using (teacher_id = auth.uid());

alter table public.lesson_classes enable row level security;
drop policy if exists lc_select on public.lesson_classes;
create policy lc_select on public.lesson_classes for select using (owns_lesson(lesson_id) or active_in_class(class_id));
drop policy if exists lc_insert on public.lesson_classes;
create policy lc_insert on public.lesson_classes for insert with check (owns_lesson(lesson_id) and owns_class(class_id));
drop policy if exists lc_update on public.lesson_classes;
create policy lc_update on public.lesson_classes for update using (owns_lesson(lesson_id)) with check (owns_lesson(lesson_id) and owns_class(class_id));
drop policy if exists lc_delete on public.lesson_classes;
create policy lc_delete on public.lesson_classes for delete using (owns_lesson(lesson_id));
grant select, insert, update, delete on public.lesson_classes to authenticated;

notify pgrst, 'reload schema';

select 'migration-11 완료' as result;

-- =====================================================================
-- 내 반 순서 (드래그로 바꾼 순서 저장)
-- =====================================================================
alter table public.classes add column if not exists sort_order int;

create or replace function public.reorder_classes(p_ids uuid[]) returns void
language sql security definer set search_path = public as $$
  update classes c set sort_order = x.ord
    from unnest(p_ids) with ordinality as x(id, ord)
   where c.id = x.id and c.teacher_id = auth.uid();
$$;
grant execute on function public.reorder_classes(uuid[]) to authenticated;

notify pgrst, 'reload schema';
