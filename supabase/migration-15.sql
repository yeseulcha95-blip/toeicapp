-- =====================================================================
-- 차력토익 15단계: 숙제 답지 — 학생이 인증 사진을 올리면 그 숙제 답지가 자동으로 열려요
-- 선생님은 숙제를 낼 때 답지(사진·PDF)와 정답 메모를 함께 올려요.
-- 인증 전에는 학생이 답지 내용도, 파일 주소도 받을 수 없어요(서버에서 잠금).
-- migration-10.sql 다음에 실행하세요. 여러 번 돌려도 괜찮아요.
-- =====================================================================

-- 학생 목록에 ‘인증하면 답지가 열려요’를 띄우기 위한 표시 (답지 내용은 아님)
alter table public.homeworks add column if not exists has_answer boolean not null default false;

create table if not exists public.homework_answers (
  homework_id uuid primary key references public.homeworks(id) on delete cascade,
  teacher_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  -- [{ "path": "<선생님 id>/<파일>.pdf", "name": "답지.pdf", "kind": "pdf" | "image" }]
  files jsonb not null default '[]'::jsonb,
  answer_text text not null default '',
  updated_at timestamptz not null default now(),
  constraint homework_answers_files_array check (jsonb_typeof(files) = 'array' and jsonb_array_length(files) <= 10),
  constraint homework_answers_text_len check (char_length(answer_text) <= 4000)
);

-- 이 학생이 이 숙제를 인증했는지 (지금 그 반 학생일 때만)
create or replace function public.answer_unlocked(p_homework uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  return exists (
    select 1 from homework_submissions s join homeworks h on h.id = s.homework_id
     where s.homework_id = p_homework and s.student_id = auth.uid() and active_in_class(h.class_id)
  );
end $$;

alter table public.homework_answers enable row level security;

drop policy if exists hwa_select on public.homework_answers;
create policy hwa_select on public.homework_answers for select using (
  exists (select 1 from homeworks h where h.id = homework_id and owns_class(h.class_id))
  or answer_unlocked(homework_id)
);
drop policy if exists hwa_insert on public.homework_answers;
create policy hwa_insert on public.homework_answers for insert with check (
  teacher_id = auth.uid() and exists (select 1 from homeworks h where h.id = homework_id and owns_class(h.class_id))
);
drop policy if exists hwa_update on public.homework_answers;
create policy hwa_update on public.homework_answers for update
  using (exists (select 1 from homeworks h where h.id = homework_id and owns_class(h.class_id)))
  with check (teacher_id = auth.uid() and exists (select 1 from homeworks h where h.id = homework_id and owns_class(h.class_id)));
drop policy if exists hwa_delete on public.homework_answers;
create policy hwa_delete on public.homework_answers for delete using (
  exists (select 1 from homeworks h where h.id = homework_id and owns_class(h.class_id))
);
grant select, insert, update, delete on public.homework_answers to authenticated;

-- 답지가 생기거나 없어지면 homeworks.has_answer 맞추기
create or replace function public.sync_has_answer() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    update homeworks set has_answer = false where id = old.homework_id;
    return old;
  end if;
  update homeworks set has_answer = (jsonb_array_length(new.files) > 0 or btrim(new.answer_text) <> '')
   where id = new.homework_id;
  return new;
end $$;
drop trigger if exists homework_answers_sync on public.homework_answers;
create trigger homework_answers_sync after insert or update or delete on public.homework_answers
  for each row execute function public.sync_has_answer();

-- =====================================================================
-- 답지 파일 저장소 (비공개, 사진·PDF, 한 개 20MB까지)
-- 경로: <선생님 id>/<임의 이름>.<확장자> — 여러 반에 낸 같은 숙제는 같은 파일을 함께 써요.
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('answer-keys', 'answer-keys', false, 20971520, array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- 답지 파일을 볼 수 있는지: 올린 선생님, 또는 그 파일이 붙은 숙제를 인증한 학생
create or replace function public.answer_file_visible(p_name text) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  if split_part(p_name, '/', 1) = auth.uid()::text then return true; end if;
  return exists (
    select 1 from homework_answers a
     where a.files @> jsonb_build_array(jsonb_build_object('path', p_name))
       and answer_unlocked(a.homework_id)
  );
end $$;

drop policy if exists answer_keys_insert on storage.objects;
create policy answer_keys_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'answer-keys' and (storage.foldername(name))[1] = auth.uid()::text
              and exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'teacher'));
drop policy if exists answer_keys_select on storage.objects;
create policy answer_keys_select on storage.objects for select to authenticated
  using (bucket_id = 'answer-keys' and public.answer_file_visible(name));
drop policy if exists answer_keys_delete on storage.objects;
create policy answer_keys_delete on storage.objects for delete to authenticated
  using (bucket_id = 'answer-keys' and (storage.foldername(name))[1] = auth.uid()::text);

grant execute on function public.answer_unlocked(uuid), public.answer_file_visible(text) to authenticated;
