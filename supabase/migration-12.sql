-- =====================================================================
-- 차력토익 12단계: 출석을 '앱 출석'과 '수업 출석'으로 나누기
--  · 앱 출석  = 예전 attendance 표 그대로 (앱에 들어오면 자동으로 기록)
--  · 수업 출석 = 수업에 와서 학생이 누르는 버튼 (class_attendance)
--  · 반별 수업 날짜 (class_days) → 학생 캘린더에 바탕색으로 표시
-- 여러 번 돌려도 괜찮아요.
-- =====================================================================

-- ---------- 반별 수업 날짜 ----------
create table if not exists public.class_days (
  class_id uuid not null references public.classes (id) on delete cascade,
  date date not null,
  primary key (class_id, date)
);

-- ---------- 수업 출석 ----------
create table if not exists public.class_attendance (
  student_id uuid not null references public.profiles (id) on delete cascade,
  class_id uuid not null references public.classes (id) on delete cascade,
  date date not null,
  checked_at timestamptz not null default now(),
  by_teacher boolean not null default false,
  primary key (student_id, class_id, date)
);
create index if not exists class_attendance_class on public.class_attendance (class_id, date);

alter table public.class_days enable row level security;
alter table public.class_attendance enable row level security;

drop policy if exists cd_select on public.class_days;
create policy cd_select on public.class_days for select using (owns_class(class_id) or active_in_class(class_id));
drop policy if exists cd_insert on public.class_days;
create policy cd_insert on public.class_days for insert with check (owns_class(class_id));
drop policy if exists cd_delete on public.class_days;
create policy cd_delete on public.class_days for delete using (owns_class(class_id));

drop policy if exists ca_select on public.class_attendance;
create policy ca_select on public.class_attendance for select using (student_id = auth.uid() or owns_class(class_id));
-- 선생님은 직접 출석을 찍거나 지울 수 있어요 (학생이 깜빡했을 때)
drop policy if exists ca_insert on public.class_attendance;
create policy ca_insert on public.class_attendance for insert with check (
  owns_class(class_id) and by_teacher
  and exists (select 1 from enrollments e where e.class_id = class_attendance.class_id and e.student_id = class_attendance.student_id)
);
drop policy if exists ca_delete on public.class_attendance;
create policy ca_delete on public.class_attendance for delete using (owns_class(class_id));

grant select, insert, delete on public.class_days, public.class_attendance to authenticated;

-- 학생이 수업에서 누르는 '수업 출석'
-- 그 반에 수업 날짜를 정해 뒀다면 오늘이 수업 날일 때만 눌러져요. (아직 안 정했으면 언제든)
create or replace function public.class_check_in(p_class uuid) returns date
language plpgsql security definer set search_path = public as $$
begin
  if not active_in_class(p_class) then raise exception '이 반 재원생만 수업 출석을 할 수 있어요'; end if;
  if exists (select 1 from class_days where class_id = p_class)
     and not exists (select 1 from class_days where class_id = p_class and date = kst_today()) then
    raise exception '오늘은 이 반 수업 날이 아니에요';
  end if;
  insert into class_attendance (student_id, class_id, date) values (auth.uid(), p_class, kst_today()) on conflict do nothing;
  -- 수업에 왔으면 앱 출석도 같이
  insert into attendance (student_id, date) values (auth.uid(), kst_today()) on conflict do nothing;
  return kst_today();
end $$;
grant execute on function public.class_check_in(uuid) to authenticated;

notify pgrst, 'reload schema';
