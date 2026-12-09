-- =====================================================================
-- 차력토익 4단계 추가: 온라인 독서실 (자리 모양 '같이 공부 중')
-- 같은 선생님의 모든 반 재원생이 한 독서실에 함께 보여요.
-- migration-4.sql 다음에 실행하세요. 여러 번 실행해도 안전합니다.
-- 자리 아래에는 학생이 정한 별명이 보여요. 별명이 없으면 이름 가운데를 가려서(박*민) 보여요.
-- =====================================================================

-- 공부방 별명 (마이페이지에서 학생이 직접 정함, 10자 이내)
alter table public.profiles add column if not exists nickname text not null default '';
do $$ begin
  alter table public.profiles add constraint profiles_nickname_len check (char_length(nickname) <= 10);
exception when duplicate_object then null; end $$;
grant update (nickname) on public.profiles to authenticated;

create or replace function public.mask_name(n text) returns text
language sql immutable as $$
  select case
    when n is null or char_length(n) = 0 then '친구'
    when char_length(n) = 1 then n
    when char_length(n) = 2 then left(n, 1) || '*'
    else left(n, 1) || repeat('*', char_length(n) - 2) || right(n, 1)
  end
$$;

-- 같은 선생님 반(모든 반)의 재원생 모두: 자리 번호, 가린 이름, 공부 중인지, 이번 공부 시작 시각, 오늘 기록한 공부 시간
create or replace function public.class_room()
returns table (seat int, label text, studying boolean, started_at timestamptz, today_seconds int, me boolean)
language sql stable security definer set search_path = public as $$
  with teachers as (
    select distinct c.teacher_id
      from enrollments a join classes c on c.id = a.class_id
     where a.student_id = auth.uid() and a.status = 'active'
  ), mates as (
    select b.student_id, min(b.joined_at) as joined_at
      from enrollments b
      join classes c on c.id = b.class_id
     where b.status = 'active' and c.teacher_id in (select teacher_id from teachers)
     group by b.student_id
  )
  select (row_number() over (order by m.joined_at, m.student_id))::int as seat,
         case when m.student_id = auth.uid() then '나' else coalesce(nullif(btrim(p.nickname), ''), mask_name(p.name)) end as label,
         (pr.last_seen is not null and pr.last_seen > now() - interval '90 seconds') as studying,
         case when pr.last_seen > now() - interval '90 seconds' then pr.started_at end as started_at,
         coalesce((select sum(t.seconds) from timer_logs t where t.student_id = m.student_id and t.date = kst_today()), 0)::int as today_seconds,
         m.student_id = auth.uid() as me
    from mates m
    join profiles p on p.id = m.student_id
    left join study_presence pr on pr.student_id = m.student_id
   order by seat
$$;

grant execute on function public.mask_name(text) to authenticated;
grant execute on function public.class_room() to authenticated;

-- 예전 '같이 공부 중' 목록 함수도 이름을 가려서 보내도록 바꿈
create or replace function public.studying_now()
returns table (student_id uuid, name text, started_at timestamptz, me boolean)
language sql stable security definer set search_path = public as $$
  select distinct p.student_id, case when p.student_id = auth.uid() then pr.name else coalesce(nullif(btrim(pr.nickname), ''), mask_name(pr.name)) end, p.started_at, p.student_id = auth.uid()
    from study_presence p
    join profiles pr on pr.id = p.student_id
   where p.last_seen > now() - interval '90 seconds'
     and (p.student_id = auth.uid() or exists (
       select 1 from enrollments a join classes ca on ca.id = a.class_id
         join classes cb on cb.teacher_id = ca.teacher_id
         join enrollments b on b.class_id = cb.id
        where a.student_id = auth.uid() and a.status = 'active'
          and b.student_id = p.student_id and b.status = 'active'))
$$;

notify pgrst, 'reload schema';

select 'migration-5 완료' as result;
