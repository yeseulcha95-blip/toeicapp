-- =====================================================================
-- 차력토익 16단계: 수업 → 단어 → 단어 보너스 → 스터디 학습 흐름
-- migration-15.sql 다음에 실행하세요. 여러 번 돌려도 괜찮아요.
--
-- 1) 수업 복습숙제 잠금
--    숙제에 '수업 복습'을 연결하면, 그 수업에 출석한 학생은 바로 열리고
--    결석한 학생은 수업 영상을 끝까지(90%) 봐야 열려요. (서버에서도 잠가요)
-- 2) 단어 테스트 (매일 필수)
--    Day마다 60문제 · 문제당 5초 · 3번까지 · 90점 이상 통과
--    ('새 달 시작'을 누르면 응시 횟수도 새로 세요)
--    월별 단어 스케줄표(날짜 → Day)를 반마다 정해요.
--    학생이 응시하면 선생님께 앱 안 알림: "ㅇㅇ반 ㅇㅇ 학생이 단어 테스트를 ㅇㅇ점 받았습니다"
-- 3) 단어 보너스 세션: 테스트에 'Day 번호'를 붙이면, 그 Day 단어 테스트를 통과한 학생에게만 열려요.
--    Part 7처럼 지문을 종이로 나눠 줄 때는 '해설'(글 + 사진)만 앱에 올릴 수 있어요.
-- 4) 스터디 세션(가로 풀기): 수업 복습과 같은 방식으로 올리는 해설 글·영상·사진
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) 수업 복습숙제 잠금
-- ---------------------------------------------------------------------
alter table public.homeworks add column if not exists lesson_id uuid references public.lessons(id) on delete set null;

-- 이 학생(나)에게 이 숙제가 열렸는지
create or replace function public.homework_open(p_homework uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare h homeworks; l lessons; d date;
begin
  select * into h from homeworks where id = p_homework;
  if not found then return false; end if;
  if h.lesson_id is null then return true; end if;
  select * into l from lessons where id = h.lesson_id;
  if not found then return true; end if;
  -- 그 반에 적용한 수업 날짜에 수업 출석했으면 열림
  select lc.lesson_date into d from lesson_classes lc where lc.lesson_id = l.id and lc.class_id = h.class_id;
  if d is null then d := l.lesson_date; end if;
  if exists (select 1 from class_attendance a where a.student_id = auth.uid() and a.class_id = h.class_id and a.date = d) then
    return true;
  end if;
  -- 결석: 영상이 없으면 열림, 있으면 끝까지 봐야 열림
  if coalesce(btrim(l.video_url), '') = '' then return true; end if;
  return exists (select 1 from video_progress v where v.lesson_id = l.id and v.student_id = auth.uid() and v.completed);
end $$;
grant execute on function public.homework_open(uuid) to authenticated;

create or replace function public.submit_homework(p_homework uuid, p_photos text[], p_note text)
returns homework_submissions
language plpgsql security definer set search_path = public as $$
declare h homeworks; r homework_submissions;
begin
  select * into h from homeworks where id = p_homework;
  if not found or not active_in_class(h.class_id) then raise exception '인증할 수 없는 숙제예요'; end if;
  if not homework_open(p_homework) then raise exception '수업 영상을 끝까지 보면 숙제가 열려요'; end if;
  if coalesce(array_length(p_photos, 1), 0) = 0 then raise exception '사진을 한 장 이상 올려 주세요'; end if;
  if array_length(p_photos, 1) > 6 then raise exception '사진은 6장까지 올릴 수 있어요'; end if;
  if exists (select 1 from unnest(p_photos) p where split_part(p, '/', 1) <> auth.uid()::text) then
    raise exception '내가 올린 사진만 인증할 수 있어요';
  end if;
  insert into homework_submissions as s (homework_id, student_id, photos, note)
  values (p_homework, auth.uid(), p_photos, left(coalesce(p_note, ''), 500))
  on conflict (homework_id, student_id) do update set
    photos = excluded.photos, note = excluded.note, status = 'submitted',
    submitted_at = now(), checked_at = null
  returning * into r;
  return r;
end $$;
grant execute on function public.submit_homework(uuid, text[], text) to authenticated;

-- ---------------------------------------------------------------------
-- 4) 스터디 세션 (가로 풀기) = 수업 복습의 한 종류 + 해설 사진
-- ---------------------------------------------------------------------
alter table public.lessons add column if not exists kind text not null default 'lesson';
alter table public.lessons drop constraint if exists lessons_kind_check;
alter table public.lessons add constraint lessons_kind_check check (kind in ('lesson', 'study'));
alter table public.lessons add column if not exists photos text[] not null default '{}';

-- ---------------------------------------------------------------------
-- 2) 단어 스케줄표 (반마다, 날짜 → Day)
-- ---------------------------------------------------------------------
create table if not exists public.word_schedule (
  class_id uuid not null references public.classes(id) on delete cascade,
  date date not null,
  day int not null check (day between 1 and 60),
  primary key (class_id, date)
);
alter table public.word_schedule enable row level security;
drop policy if exists ws_select on public.word_schedule;
create policy ws_select on public.word_schedule for select using (owns_class(class_id) or active_in_class(class_id));
drop policy if exists ws_insert on public.word_schedule;
create policy ws_insert on public.word_schedule for insert with check (owns_class(class_id));
drop policy if exists ws_update on public.word_schedule;
create policy ws_update on public.word_schedule for update using (owns_class(class_id)) with check (owns_class(class_id));
drop policy if exists ws_delete on public.word_schedule;
create policy ws_delete on public.word_schedule for delete using (owns_class(class_id));
grant select, insert, update, delete on public.word_schedule to authenticated;

-- ---------------------------------------------------------------------
-- 2) 단어 테스트 규칙: 3번까지, 90점 이상 통과
-- ---------------------------------------------------------------------
-- 응시 횟수를 세기 시작하는 때: 내 반의 가장 최근 '새 달 시작' (되돌린 것은 빼고)
create or replace function public.word_test_since(p_student uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select coalesce(max(r.created_at), '-infinity'::timestamptz)
    from term_resets r join enrollments e on e.class_id = r.class_id
   where e.student_id = p_student and e.status = 'active' and r.restored_at is null
$$;

-- 이 학생이 이 Day 단어 테스트를 통과했는지
create or replace function public.word_test_passed(p_student uuid, p_day int) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from study_sessions s
     where s.student_id = p_student and s.mode = 'test' and s.day = p_day and s.total > 0
       and s.score * 100 >= s.total * 90 and s.created_at >= word_test_since(p_student))
$$;
grant execute on function public.word_test_since(uuid), public.word_test_passed(uuid, int) to authenticated;

create or replace function public.word_test_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if new.mode <> 'test' or new.day <= 0 then return new; end if;  -- 오답노트 테스트는 제한 없음
  select count(*) into n from study_sessions s
   where s.student_id = new.student_id and s.mode = 'test' and s.day = new.day
     and s.created_at >= word_test_since(new.student_id);
  if n >= 3 then raise exception '이 Day 단어 테스트는 3번까지 볼 수 있어요'; end if;
  return new;
end $$;
drop trigger if exists study_sessions_word_test_guard on public.study_sessions;
create trigger study_sessions_word_test_guard before insert on public.study_sessions
  for each row execute function public.word_test_guard();

-- ---------------------------------------------------------------------
-- 2) 선생님 알림 (앱 안)
-- ---------------------------------------------------------------------
create table if not exists public.teacher_notifications (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid references public.profiles(id) on delete cascade,
  class_id uuid references public.classes(id) on delete cascade,
  kind text not null default 'word_test',
  body text not null,
  score int,
  passed boolean,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists teacher_notifications_teacher on public.teacher_notifications (teacher_id, created_at desc);
alter table public.teacher_notifications enable row level security;
drop policy if exists tn_select on public.teacher_notifications;
create policy tn_select on public.teacher_notifications for select using (teacher_id = auth.uid());
drop policy if exists tn_update on public.teacher_notifications;
create policy tn_update on public.teacher_notifications for update using (teacher_id = auth.uid()) with check (teacher_id = auth.uid());
drop policy if exists tn_delete on public.teacher_notifications;
create policy tn_delete on public.teacher_notifications for delete using (teacher_id = auth.uid());
grant select, update, delete on public.teacher_notifications to authenticated;

-- 단어 테스트를 보면 그 학생의 반 선생님께 알림
create or replace function public.word_test_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare pts int; nm text;
begin
  if new.mode <> 'test' or new.day <= 0 or new.total <= 0 then return new; end if;
  pts := round(new.score * 100.0 / new.total);
  select name into nm from profiles where id = new.student_id;
  insert into teacher_notifications (teacher_id, student_id, class_id, kind, body, score, passed)
  select c.teacher_id, new.student_id, c.id, 'word_test',
         format('%s %s 학생이 Day %s 단어 테스트를 %s점 받았습니다%s', c.name, nm, new.day, pts,
                case when pts >= 90 then ' (통과)' else '' end),
         pts, pts >= 90
    from enrollments e join classes c on c.id = e.class_id
   where e.student_id = new.student_id and e.status = 'active';
  return new;
end $$;
drop trigger if exists study_sessions_word_test_notify on public.study_sessions;
create trigger study_sessions_word_test_notify after insert on public.study_sessions
  for each row execute function public.word_test_notify();

-- 실시간으로 알림 배지가 바뀌게
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'teacher_notifications') then
    alter publication supabase_realtime add table public.teacher_notifications;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 3) 단어 보너스 세션 = Day 번호가 붙은 테스트 (+ 종이 지문 해설)
-- ---------------------------------------------------------------------
alter table public.tests add column if not exists bonus_day int;
alter table public.tests add column if not exists paper_note text not null default '';
alter table public.tests add column if not exists paper_photos text[] not null default '{}';

-- 내 반에 배정됐고, 보너스면 그 Day 단어 테스트를 통과했을 때만
create or replace function public.test_for_me(tid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from test_classes tc where tc.test_id = tid and active_in_class(tc.class_id))
     and coalesce((select t.bonus_day is null or word_test_passed(auth.uid(), t.bonus_day) from tests t where t.id = tid), false)
$$;

notify pgrst, 'reload schema';

select 'migration-16 완료' as result;
