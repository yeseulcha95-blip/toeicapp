-- =====================================================================
-- 차력토익 18단계: 채팅 '자주 쓰는 문구'
-- migration-17.sql 다음에 실행하세요. 여러 번 돌려도 괜찮아요.
--
-- 선생님이 채팅·반 공지에서 한 번에 넣을 수 있는 문구를 저장해요.
-- 선생님마다 한 줄(문구 목록, 순서대로)이고 다른 기기에서도 똑같이 보여요.
-- 아직 저장한 적이 없으면 앱이 기본 문구를 보여 줘요.
-- 내 문구만 보고 고칠 수 있어요.
-- =====================================================================

create table if not exists public.teacher_phrases (
  teacher_id uuid primary key references public.profiles(id) on delete cascade,
  phrases text[] not null default '{}',
  updated_at timestamptz not null default now()
);

alter table public.teacher_phrases drop constraint if exists teacher_phrases_size;
alter table public.teacher_phrases add constraint teacher_phrases_size check (coalesce(array_length(phrases, 1), 0) <= 50);

alter table public.teacher_phrases enable row level security;
drop policy if exists tp_all on public.teacher_phrases;
create policy tp_all on public.teacher_phrases for all
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid() and is_teacher());
grant select, insert, update, delete on public.teacher_phrases to authenticated;
