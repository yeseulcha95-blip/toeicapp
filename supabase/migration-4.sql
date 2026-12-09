-- =====================================================================
-- 차력토익 4단계: 출석, 학습 플래너, 공부 타이머, 같이 공부하기
-- migration-3.sql 다음에 실행하세요. 여러 번 실행해도 안전합니다.
-- 날짜는 모두 한국 시간(Asia/Seoul) 기준입니다.
-- =====================================================================

create or replace function public.kst_today() returns date
language sql stable as $$ select (now() at time zone 'Asia/Seoul')::date $$;

-- ---------- 출석: 하루에 한 번 ----------
create table if not exists public.attendance (
  student_id uuid not null references public.profiles (id) on delete cascade,
  date date not null,
  checked_at timestamptz not null default now(),
  primary key (student_id, date)
);

-- ---------- 학습 플래너: 날짜별 할 일 ----------
create table if not exists public.planner_items (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  date date not null,
  text text not null check (char_length(text) between 1 and 200),
  done boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists planner_student_date on public.planner_items (student_id, date);

-- ---------- 공부 타이머 기록 ----------
create table if not exists public.timer_logs (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  date date not null,
  started_at timestamptz not null,
  seconds int not null check (seconds between 1 and 86400),
  created_at timestamptz not null default now()
);
create index if not exists timer_student_date on public.timer_logs (student_id, date);

-- ---------- 같이 공부하기: 지금 타이머를 켠 사람 ----------
create table if not exists public.study_presence (
  student_id uuid primary key references public.profiles (id) on delete cascade,
  started_at timestamptz not null,
  last_seen timestamptz not null default now()
);

-- ---------- 보안 규칙 ----------
alter table public.attendance enable row level security;
alter table public.planner_items enable row level security;
alter table public.timer_logs enable row level security;
alter table public.study_presence enable row level security;

drop policy if exists att_select on public.attendance;
create policy att_select on public.attendance for select using (student_id = auth.uid() or teaches_student(student_id));

drop policy if exists plan_select on public.planner_items;
create policy plan_select on public.planner_items for select using (student_id = auth.uid() or teaches_student(student_id));
drop policy if exists plan_insert on public.planner_items;
create policy plan_insert on public.planner_items for insert with check (student_id = auth.uid() and is_active_student());
drop policy if exists plan_update on public.planner_items;
create policy plan_update on public.planner_items for update using (student_id = auth.uid()) with check (student_id = auth.uid());
drop policy if exists plan_delete on public.planner_items;
create policy plan_delete on public.planner_items for delete using (student_id = auth.uid());

drop policy if exists timer_select on public.timer_logs;
create policy timer_select on public.timer_logs for select using (student_id = auth.uid() or teaches_student(student_id));
drop policy if exists timer_insert on public.timer_logs;
create policy timer_insert on public.timer_logs for insert with check (student_id = auth.uid() and is_active_student());

-- study_presence 는 직접 읽거나 쓰지 않고 아래 함수로만 다룹니다.

grant select on public.attendance, public.planner_items, public.timer_logs to authenticated;
grant insert, update, delete on public.planner_items to authenticated;
grant insert on public.timer_logs to authenticated;

-- ---------- 함수 ----------
-- 출석 체크: 오늘 날짜로 한 번만 기록, 오늘 날짜를 돌려줌
create or replace function public.check_in() returns date
language plpgsql security definer set search_path = public as $$
begin
  if not is_active_student() then raise exception '재원 중인 학생만 출석할 수 있어요'; end if;
  insert into attendance (student_id, date) values (auth.uid(), kst_today()) on conflict do nothing;
  return kst_today();
end $$;

-- 타이머 켜짐 신호 (켜는 동안 30초마다 호출). p_active = false 면 꺼짐
create or replace function public.presence_ping(p_active boolean, p_started timestamptz default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not p_active then
    delete from study_presence where student_id = auth.uid();
    return;
  end if;
  if not is_active_student() then return; end if;
  insert into study_presence (student_id, started_at, last_seen)
  values (auth.uid(), coalesce(p_started, now()), now())
  on conflict (student_id) do update set last_seen = now(), started_at = coalesce(p_started, study_presence.started_at);
end $$;

-- 같은 반(재원 중)에서 지금 타이머를 켠 사람: 이름과 시작 시각만 보여줌
create or replace function public.studying_now()
returns table (student_id uuid, name text, started_at timestamptz, me boolean)
language sql stable security definer set search_path = public as $$
  select distinct p.student_id, pr.name, p.started_at, p.student_id = auth.uid()
    from study_presence p
    join profiles pr on pr.id = p.student_id
   where p.last_seen > now() - interval '90 seconds'
     and (p.student_id = auth.uid() or exists (
       select 1 from enrollments a join enrollments b on a.class_id = b.class_id
        where a.student_id = auth.uid() and a.status = 'active'
          and b.student_id = p.student_id and b.status = 'active'))
$$;

grant execute on function public.kst_today() to authenticated;
grant execute on function public.check_in() to authenticated;
grant execute on function public.presence_ping(boolean, timestamptz) to authenticated;
grant execute on function public.studying_now() to authenticated;

-- 퇴원 시 새 기록도 함께 삭제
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
  end if;
end $$;
grant execute on function public.withdraw_student(uuid) to authenticated;

notify pgrst, 'reload schema';

select 'migration-4 완료' as result;
