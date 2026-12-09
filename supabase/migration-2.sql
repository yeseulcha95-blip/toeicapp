-- =====================================================================
-- 차력토익 2단계: 리콜학습·테스트 기록, 오답노트
-- schema.sql 을 이미 실행한 프로젝트에 추가로 실행하세요. 여러 번 실행해도 안전합니다.
-- =====================================================================

-- 오답노트: 테스트에서 틀린 단어에 표시
alter table public.card_progress add column if not exists in_wrong_note boolean not null default false;

-- 리콜학습·테스트 한 번 끝낼 때마다 한 줄씩 기록
create table if not exists public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  day int not null,
  mode text not null check (mode in ('recall', 'test')),
  score int not null default 0,          -- 테스트: 맞힌 개수 / 리콜: 끝낸 단어 수
  total int not null default 0,          -- 문항 수 / 단어 수
  wrong_word_ids int[] not null default '{}',
  wrong_count int not null default 0,    -- 리콜: 틀린 횟수 합계
  seconds int not null default 0,        -- 걸린 시간(초)
  created_at timestamptz not null default now()
);
create index if not exists study_sessions_student on public.study_sessions (student_id, created_at desc);

alter table public.study_sessions enable row level security;

drop policy if exists sessions_select on public.study_sessions;
create policy sessions_select on public.study_sessions for select using (
  student_id = auth.uid() or teaches_student(student_id)
);
drop policy if exists sessions_insert on public.study_sessions;
create policy sessions_insert on public.study_sessions for insert with check (
  student_id = auth.uid() and is_active_student()
);

grant select on public.study_sessions to anon, authenticated;
grant insert on public.study_sessions to authenticated;
grant insert, update on public.card_progress to authenticated;

-- 퇴원 시 학습 기록(카드·리콜·테스트)을 함께 삭제하도록 바꿈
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
  end if;
end $$;
grant execute on function public.withdraw_student(uuid) to authenticated;

notify pgrst, 'reload schema';

select 'migration-2 완료' as result;
