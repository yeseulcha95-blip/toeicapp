-- =====================================================================
-- 차력토익 19단계: 수업 중 시험지 제출 (1. 단어 시험지 · 2. 퀴즈 시험지)
-- 학생 홈의 '수업 출석' 칸을 누르면 그날 수업 시험지를 내는 화면이 열려요.
--   ① 푼 시험지를 사진으로 올리면 → 그날 답지가 자동으로 열려요 (올리기 전에는 서버에서 잠금)
--   ② 스스로 채점한 시험지를 한 번 더 찍어 올리고
--      단어 시험지는 60개 중 맞은 개수, 퀴즈 시험지는 통과 / 불통과를 적어요.
-- 선생님은 반 화면 > 수업 날짜·출석에서 날짜별로 단어 답지·퀴즈 답지를 올리고
-- 학생들이 올린 사진과 점수를 봐요.
-- migration-15.sql(답지 저장소) 다음에 실행하세요 (18단계와는 상관없어요). 여러 번 돌려도 괜찮아요.
-- =====================================================================

-- 선생님이 올리는 답지 (반 · 날짜 · 종류마다 하나)
create table if not exists public.class_sheet_keys (
  class_id uuid not null references public.classes(id) on delete cascade,
  date date not null,
  kind text not null check (kind in ('word', 'quiz')),
  teacher_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  -- [{ "path": "<선생님 id>/<파일>.pdf", "name": "답지.pdf", "kind": "pdf" | "image" }]
  files jsonb not null default '[]'::jsonb,
  answer_text text not null default '',
  updated_at timestamptz not null default now(),
  primary key (class_id, date, kind),
  constraint class_sheet_keys_files_array check (jsonb_typeof(files) = 'array' and jsonb_array_length(files) <= 10),
  constraint class_sheet_keys_text_len check (char_length(answer_text) <= 4000)
);

-- 학생이 내는 시험지 (반 · 날짜 · 종류 · 학생마다 하나)
create table if not exists public.class_sheets (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  date date not null,
  kind text not null check (kind in ('word', 'quiz')),
  student_id uuid not null references public.profiles(id) on delete cascade,
  photos text[] not null default '{}',          -- 푼 시험지 사진 (app-photos 경로)
  graded_photos text[] not null default '{}',   -- 채점한 시험지 사진
  score int check (score between 0 and 60),     -- 단어: 60개 중 맞은 개수
  passed boolean,                               -- 퀴즈: 통과 / 불통과
  submitted_at timestamptz not null default now(),
  graded_at timestamptz,
  unique (class_id, date, kind, student_id)
);
create index if not exists class_sheets_class_date on public.class_sheets (class_id, date);

-- 이 학생이 그날 시험지를 올렸는지 (지금 그 반 학생일 때만) → 답지 열림
create or replace function public.class_sheet_unlocked(p_class uuid, p_date date, p_kind text) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  return active_in_class(p_class) and exists (
    select 1 from class_sheets s
     where s.class_id = p_class and s.date = p_date and s.kind = p_kind and s.student_id = auth.uid()
  );
end $$;

alter table public.class_sheet_keys enable row level security;
drop policy if exists csk_select on public.class_sheet_keys;
create policy csk_select on public.class_sheet_keys for select using (
  owns_class(class_id) or class_sheet_unlocked(class_id, date, kind)
);
drop policy if exists csk_insert on public.class_sheet_keys;
create policy csk_insert on public.class_sheet_keys for insert with check (teacher_id = auth.uid() and owns_class(class_id));
drop policy if exists csk_update on public.class_sheet_keys;
create policy csk_update on public.class_sheet_keys for update
  using (owns_class(class_id)) with check (teacher_id = auth.uid() and owns_class(class_id));
drop policy if exists csk_delete on public.class_sheet_keys;
create policy csk_delete on public.class_sheet_keys for delete using (owns_class(class_id));
grant select, insert, update, delete on public.class_sheet_keys to authenticated;

-- 시험지: 학생은 내 것만, 선생님은 내 반 것만 볼 수 있어요. 쓰기는 아래 함수로만.
alter table public.class_sheets enable row level security;
drop policy if exists cs_select on public.class_sheets;
create policy cs_select on public.class_sheets for select using (student_id = auth.uid() or owns_class(class_id));
grant select on public.class_sheets to authenticated;

-- 학생: 그날 답지가 있는지만 알려줘요 (답지 내용은 아님)
create or replace function public.class_sheet_key_kinds(p_class uuid, p_date date) returns text[]
language plpgsql stable security definer set search_path = public as $$
begin
  if not (active_in_class(p_class) or owns_class(p_class)) then return '{}'; end if;
  return coalesce((select array_agg(kind order by kind) from class_sheet_keys
                    where class_id = p_class and date = p_date
                      and (jsonb_array_length(files) > 0 or btrim(answer_text) <> '')), '{}');
end $$;

-- 학생: ① 푼 시험지 사진 올리기
create or replace function public.submit_class_sheet(p_class uuid, p_date date, p_kind text, p_photos text[])
returns class_sheets
language plpgsql security definer set search_path = public as $$
declare r class_sheets; today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if not active_in_class(p_class) then raise exception '이 반 재원생만 시험지를 낼 수 있어요'; end if;
  if p_kind not in ('word', 'quiz') then raise exception '시험지 종류가 올바르지 않아요'; end if;
  if p_date > today or p_date < today - 30 then raise exception '이 날짜의 시험지는 낼 수 없어요'; end if;
  if coalesce(array_length(p_photos, 1), 0) = 0 then raise exception '사진을 한 장 이상 올려 주세요'; end if;
  if array_length(p_photos, 1) > 6 then raise exception '사진은 6장까지 올릴 수 있어요'; end if;
  if exists (select 1 from unnest(p_photos) p where split_part(p, '/', 1) <> auth.uid()::text) then
    raise exception '내가 올린 사진만 낼 수 있어요';
  end if;
  insert into class_sheets as s (class_id, date, kind, student_id, photos)
  values (p_class, p_date, p_kind, auth.uid(), p_photos)
  on conflict (class_id, date, kind, student_id) do update set photos = excluded.photos, submitted_at = now()
  returning * into r;
  return r;
end $$;

-- 학생: ② 채점한 시험지 사진 + 단어 맞은 개수(0~60) 또는 퀴즈 통과/불통과
create or replace function public.grade_class_sheet(p_class uuid, p_date date, p_kind text, p_photos text[], p_score int, p_passed boolean)
returns class_sheets
language plpgsql security definer set search_path = public as $$
declare r class_sheets;
begin
  if not active_in_class(p_class) then raise exception '이 반 재원생만 시험지를 낼 수 있어요'; end if;
  if coalesce(array_length(p_photos, 1), 0) = 0 then raise exception '채점한 시험지 사진을 한 장 이상 올려 주세요'; end if;
  if array_length(p_photos, 1) > 6 then raise exception '사진은 6장까지 올릴 수 있어요'; end if;
  if exists (select 1 from unnest(p_photos) p where split_part(p, '/', 1) <> auth.uid()::text) then
    raise exception '내가 올린 사진만 낼 수 있어요';
  end if;
  if p_kind = 'word' and (p_score is null or p_score < 0 or p_score > 60) then raise exception '맞은 개수를 0~60 사이로 적어 주세요'; end if;
  if p_kind = 'quiz' and p_passed is null then raise exception '통과 / 불통과를 골라 주세요'; end if;
  update class_sheets s set graded_photos = p_photos,
         score = case when p_kind = 'word' then p_score else null end,
         passed = case when p_kind = 'quiz' then p_passed else null end,
         graded_at = now()
   where s.class_id = p_class and s.date = p_date and s.kind = p_kind and s.student_id = auth.uid()
  returning * into r;
  if not found then raise exception '먼저 푼 시험지 사진을 올려 주세요'; end if;
  return r;
end $$;

grant execute on function public.class_sheet_unlocked(uuid, date, text), public.class_sheet_key_kinds(uuid, date),
  public.submit_class_sheet(uuid, date, text, text[]), public.grade_class_sheet(uuid, date, text, text[], int, boolean) to authenticated;

-- 답지 파일(answer-keys 저장소)을 볼 수 있는지: 숙제 답지(15단계) + 수업 시험지 답지
create or replace function public.answer_file_visible(p_name text) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  if split_part(p_name, '/', 1) = auth.uid()::text then return true; end if;
  if exists (
    select 1 from homework_answers a
     where a.files @> jsonb_build_array(jsonb_build_object('path', p_name))
       and answer_unlocked(a.homework_id)
  ) then return true; end if;
  return exists (
    select 1 from class_sheet_keys k
     where k.files @> jsonb_build_array(jsonb_build_object('path', p_name))
       and class_sheet_unlocked(k.class_id, k.date, k.kind)
  );
end $$;
grant execute on function public.answer_file_visible(text) to authenticated;

notify pgrst, 'reload schema';

-- 선생님 '수업 시험지' 화면: 학생이 시험지를 내거나 점수를 적으면 바로 보이도록 (실시간)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'class_sheets') then
    alter publication supabase_realtime add table public.class_sheets;
  end if;
end $$;

notify pgrst, 'reload schema';
