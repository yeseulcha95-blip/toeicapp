-- =====================================================================
-- 차력토익 6단계: 새 달 시작 (단어 학습 상태 초기화 + 백업 + 되돌리기)
-- migration-6.sql 다음에 실행하세요. 여러 번 실행해도 안전합니다.
--
-- 초기화하는 것: 암기카드 알아요/몰라요, 별표, 오답노트 (card_progress)
-- 그대로 두는 것: 출석, 공부 타이머, 플래너, 리콜·Day 테스트, 선생님 테스트, 수업 복습
-- 지우기 전에 학생별로 백업(term_archives)해 두고, '되돌리기'로 다시 넣을 수 있어요.
-- =====================================================================

create table if not exists public.term_resets (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  label text not null default '',
  student_count int not null default 0,
  restored_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists term_resets_class on public.term_resets (class_id, created_at desc);

create table if not exists public.term_archives (
  reset_id uuid not null references public.term_resets (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  known int not null default 0,       -- 알아요
  unknown int not null default 0,     -- 몰라요
  starred int not null default 0,     -- 별표
  wrong_note int not null default 0,  -- 오답노트
  data jsonb not null default '[]',   -- 지운 card_progress 원본 (되돌리기용)
  primary key (reset_id, student_id)
);

alter table public.term_resets enable row level security;
alter table public.term_archives enable row level security;

drop policy if exists tr_select on public.term_resets;
create policy tr_select on public.term_resets for select using (owns_class(class_id) or in_class(class_id));
drop policy if exists ta_select on public.term_archives;
create policy ta_select on public.term_archives for select using (
  student_id = auth.uid() or exists (select 1 from term_resets r where r.id = reset_id and owns_class(r.class_id))
);
grant select on public.term_resets, public.term_archives to authenticated;

-- 새 달 시작: 반 재원생의 단어 학습 상태를 백업한 뒤 지움. 돌려주는 값 = 초기화한 학생 수
create or replace function public.reset_class_words(p_class uuid, p_label text)
returns int
language plpgsql security definer set search_path = public as $$
declare v_reset uuid; v_n int;
begin
  if not owns_class(p_class) then raise exception '내 반이 아니에요'; end if;
  insert into term_resets (class_id, teacher_id, label)
  values (p_class, auth.uid(), coalesce(nullif(btrim(p_label), ''), to_char(kst_today(), 'YYYY"년" FMMM"월"')))
  returning id into v_reset;

  insert into term_archives (reset_id, student_id, known, unknown, starred, wrong_note, data)
  select v_reset, e.student_id,
    count(c.word_id) filter (where c.status = 'known'),
    count(c.word_id) filter (where c.status = 'unknown'),
    count(c.word_id) filter (where c.starred),
    count(c.word_id) filter (where c.in_wrong_note),
    coalesce(jsonb_agg(to_jsonb(c) - 'student_id') filter (where c.word_id is not null), '[]')
  from enrollments e left join card_progress c on c.student_id = e.student_id
  where e.class_id = p_class and e.status = 'active'
  group by e.student_id;
  get diagnostics v_n = row_count;

  delete from card_progress c using enrollments e
  where e.class_id = p_class and e.status = 'active' and c.student_id = e.student_id;

  update term_resets set student_count = v_n where id = v_reset;
  return v_n;
end $$;

-- 되돌리기: 백업한 상태를 다시 넣음. 초기화 뒤 학생이 새로 체크한 단어는 새 기록을 그대로 둠
create or replace function public.restore_class_words(p_reset uuid)
returns int
language plpgsql security definer set search_path = public as $$
declare r term_resets; v_n int := 0;
begin
  select * into r from term_resets where id = p_reset;
  if r.id is null or not owns_class(r.class_id) then raise exception '되돌릴 수 없는 기록이에요'; end if;
  if r.restored_at is not null then raise exception '이미 되돌렸어요'; end if;
  insert into card_progress (student_id, word_id, status, starred, in_wrong_note, updated_at)
  select a.student_id, x.word_id, x.status, coalesce(x.starred, false), coalesce(x.in_wrong_note, false), coalesce(x.updated_at, now())
  from term_archives a
  cross join lateral jsonb_to_recordset(a.data) as x(word_id int, status text, starred boolean, in_wrong_note boolean, updated_at timestamptz)
  where a.reset_id = p_reset and teaches_student(a.student_id)
    and exists (select 1 from words w where w.id = x.word_id)
  on conflict (student_id, word_id) do nothing;
  get diagnostics v_n = row_count;
  update term_resets set restored_at = now() where id = p_reset;
  return v_n;
end $$;

grant execute on function public.reset_class_words(uuid, text) to authenticated;
grant execute on function public.restore_class_words(uuid) to authenticated;

notify pgrst, 'reload schema';

select 'migration-7 완료' as result;
