-- =====================================================================
-- 차력토익 8단계: 숙제 사진 인증 + 1:1 채팅 + 반 공지
-- migration-9.sql 다음에 실행하세요. 여러 번 실행해도 안전합니다.
--
-- 숙제: 선생님이 반에 숙제를 내면, 학생이 사진(최대 6장)을 찍어 올려 인증해요.
--       올리면 바로 '완료'로 표시되고, 선생님은 '확인' 또는 '다시 제출'을 눌러요.
-- 채팅: 선생님과 학생 한 명씩 1:1. 사진, 이모지, 답장, 리액션(한 사람당 1개), 읽음 표시.
-- 공지: 선생님이 반(여러 반 한 번에도)을 골라 보내는 단체 메시지. 누가 읽었는지 보여요.
-- 사진은 비공개 저장소(app-photos)에 두고, 볼 수 있는 사람에게만 1시간짜리 주소를 내줘요.
-- =====================================================================

-- ---------- 도우미 ----------
-- 이 선생님과 이 학생이 지금 같은 반(재원)인지
create or replace function public.chat_pair_active(t uuid, s uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from enrollments e join classes c on c.id = e.class_id
     where e.student_id = s and c.teacher_id = t and e.status = 'active')
$$;

-- 답장하는 메시지가 같은 대화방 메시지인지
create or replace function public.chat_reply_ok(r uuid, t uuid, s uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  return exists (select 1 from chat_messages m where m.id = r and m.teacher_id = t and m.student_id = s);
end $$;

-- 저장소 폴더 이름(올린 사람 id)으로 사진을 볼 수 있는지: 나, 내 학생, 내 선생님
create or replace function public.photo_visible(folder text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v uuid;
begin
  if folder !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  v := folder::uuid;
  return v = auth.uid() or teaches_student(v) or teaches_me(v);
end $$;

-- =====================================================================
-- 1) 숙제
-- =====================================================================
create table if not exists public.homeworks (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  teacher_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  body text not null default '' check (char_length(body) <= 2000),
  due_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists homeworks_class on public.homeworks (class_id, created_at desc);

create table if not exists public.homework_submissions (
  id uuid primary key default gen_random_uuid(),
  homework_id uuid not null references public.homeworks(id) on delete cascade,
  student_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  photos text[] not null check (array_length(photos, 1) between 1 and 6),   -- 저장소 경로
  note text not null default '' check (char_length(note) <= 500),
  status text not null default 'submitted' check (status in ('submitted', 'checked', 'redo')),
  teacher_comment text not null default '' check (char_length(teacher_comment) <= 500),
  submitted_at timestamptz not null default now(),
  checked_at timestamptz,
  unique (homework_id, student_id)
);

alter table public.homeworks enable row level security;
alter table public.homework_submissions enable row level security;

drop policy if exists hw_select on public.homeworks;
create policy hw_select on public.homeworks for select using (owns_class(class_id) or active_in_class(class_id));
drop policy if exists hw_insert on public.homeworks;
create policy hw_insert on public.homeworks for insert with check (owns_class(class_id) and teacher_id = auth.uid());
drop policy if exists hw_update on public.homeworks;
create policy hw_update on public.homeworks for update using (owns_class(class_id)) with check (owns_class(class_id));
drop policy if exists hw_delete on public.homeworks;
create policy hw_delete on public.homeworks for delete using (owns_class(class_id));

drop policy if exists hws_select on public.homework_submissions;
create policy hws_select on public.homework_submissions for select using (
  student_id = auth.uid()
  or exists (select 1 from homeworks h where h.id = homework_id and owns_class(h.class_id))
);

grant select, insert, update, delete on public.homeworks to authenticated;
grant select on public.homework_submissions to authenticated;

-- 학생: 숙제 인증 올리기 (다시 올리면 사진을 바꾸고 '제출'로 돌아가요)
create or replace function public.submit_homework(p_homework uuid, p_photos text[], p_note text)
returns homework_submissions
language plpgsql security definer set search_path = public as $$
declare h homeworks; r homework_submissions;
begin
  select * into h from homeworks where id = p_homework;
  if not found or not active_in_class(h.class_id) then raise exception '인증할 수 없는 숙제예요'; end if;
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

-- 선생님: 확인 / 다시 제출 요청
create or replace function public.review_homework(p_submission uuid, p_status text, p_comment text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_status not in ('checked', 'redo', 'submitted') then raise exception '상태가 올바르지 않아요'; end if;
  update homework_submissions s set status = p_status, teacher_comment = left(coalesce(p_comment, ''), 500),
         checked_at = case when p_status = 'submitted' then null else now() end
   where s.id = p_submission
     and exists (select 1 from homeworks h where h.id = s.homework_id and owns_class(h.class_id));
  if not found then raise exception '내 반 숙제가 아니에요'; end if;
end $$;

grant execute on function public.submit_homework(uuid, text[], text), public.review_homework(uuid, text, text) to authenticated;

-- =====================================================================
-- 2) 1:1 채팅
-- =====================================================================
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  sender_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body text not null default '' check (char_length(body) <= 2000),
  photo text,                                   -- 저장소 경로
  reply_to uuid references public.chat_messages(id) on delete set null,
  deleted boolean not null default false,
  created_at timestamptz not null default now(),
  check (sender_id = teacher_id or sender_id = student_id),
  check (deleted or char_length(body) > 0 or photo is not null)
);
create index if not exists chat_pair on public.chat_messages (teacher_id, student_id, created_at desc);

create table if not exists public.chat_reactions (
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  emoji text not null check (emoji in ('❤️', '👍', '😂', '😮', '😢', '✅')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

create table if not exists public.chat_reads (
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (teacher_id, student_id, user_id)
);

alter table public.chat_messages enable row level security;
alter table public.chat_reactions enable row level security;
alter table public.chat_reads enable row level security;

-- 대화 내용은 두 사람만 봐요. 보내기는 지금 같은 반(재원)일 때만.
drop policy if exists chat_select on public.chat_messages;
create policy chat_select on public.chat_messages for select using (auth.uid() = teacher_id or auth.uid() = student_id);
drop policy if exists chat_insert on public.chat_messages;
create policy chat_insert on public.chat_messages for insert with check (
  sender_id = auth.uid()
  and (auth.uid() = teacher_id or auth.uid() = student_id)
  and chat_pair_active(teacher_id, student_id)
  and not deleted
  and (photo is null or split_part(photo, '/', 1) = auth.uid()::text)
  and (reply_to is null or chat_reply_ok(reply_to, teacher_id, student_id))
);

drop policy if exists react_select on public.chat_reactions;
create policy react_select on public.chat_reactions for select using (
  exists (select 1 from chat_messages m where m.id = message_id));
drop policy if exists react_insert on public.chat_reactions;
create policy react_insert on public.chat_reactions for insert with check (
  user_id = auth.uid() and exists (select 1 from chat_messages m where m.id = message_id and not m.deleted));
drop policy if exists react_update on public.chat_reactions;
create policy react_update on public.chat_reactions for update using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists react_delete on public.chat_reactions;
create policy react_delete on public.chat_reactions for delete using (user_id = auth.uid());

drop policy if exists reads_select on public.chat_reads;
create policy reads_select on public.chat_reads for select using (auth.uid() = teacher_id or auth.uid() = student_id);
drop policy if exists reads_insert on public.chat_reads;
create policy reads_insert on public.chat_reads for insert with check (user_id = auth.uid() and (auth.uid() = teacher_id or auth.uid() = student_id));
drop policy if exists reads_update on public.chat_reads;
create policy reads_update on public.chat_reads for update using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert on public.chat_messages to authenticated;
grant select, insert, update, delete on public.chat_reactions to authenticated;
grant select, insert, update on public.chat_reads to authenticated;

-- 내가 보낸 메시지 지우기 ('삭제된 메시지예요'로 남아요)
create or replace function public.delete_chat(p_message uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update chat_messages set deleted = true, body = '', photo = null
   where id = p_message and sender_id = auth.uid();
  if not found then raise exception '내가 보낸 메시지만 지울 수 있어요'; end if;
  delete from chat_reactions where message_id = p_message;
end $$;
grant execute on function public.delete_chat(uuid) to authenticated;

-- 안 읽은 메시지 수 (대화 상대별)
create or replace function public.chat_unread() returns table (partner_id uuid, unread int)
language sql stable security definer set search_path = public as $$
  select case when m.teacher_id = auth.uid() then m.student_id else m.teacher_id end, count(*)::int
    from chat_messages m
    left join chat_reads r on r.teacher_id = m.teacher_id and r.student_id = m.student_id and r.user_id = auth.uid()
   where (m.teacher_id = auth.uid() or m.student_id = auth.uid())
     and m.sender_id <> auth.uid() and not m.deleted
     and m.created_at > coalesce(r.last_read_at, '-infinity')
   group by 1
$$;
grant execute on function public.chat_unread() to authenticated;

-- =====================================================================
-- 3) 반 공지
-- =====================================================================
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  teacher_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  photo text,
  pinned boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists announcements_class on public.announcements (class_id, created_at desc);

create table if not exists public.announcement_reads (
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  student_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (announcement_id, student_id)
);

alter table public.announcements enable row level security;
alter table public.announcement_reads enable row level security;

drop policy if exists ann_select on public.announcements;
create policy ann_select on public.announcements for select using (owns_class(class_id) or active_in_class(class_id));
drop policy if exists ann_insert on public.announcements;
create policy ann_insert on public.announcements for insert with check (
  owns_class(class_id) and teacher_id = auth.uid() and (photo is null or split_part(photo, '/', 1) = auth.uid()::text));
drop policy if exists ann_update on public.announcements;
create policy ann_update on public.announcements for update using (owns_class(class_id)) with check (owns_class(class_id));
drop policy if exists ann_delete on public.announcements;
create policy ann_delete on public.announcements for delete using (owns_class(class_id));

drop policy if exists annr_select on public.announcement_reads;
create policy annr_select on public.announcement_reads for select using (
  student_id = auth.uid() or exists (select 1 from announcements a where a.id = announcement_id and owns_class(a.class_id)));
drop policy if exists annr_insert on public.announcement_reads;
create policy annr_insert on public.announcement_reads for insert with check (
  student_id = auth.uid() and exists (select 1 from announcements a where a.id = announcement_id and active_in_class(a.class_id)));

grant select, insert, update, delete on public.announcements to authenticated;
grant select, insert on public.announcement_reads to authenticated;

-- =====================================================================
-- 4) 사진 저장소 (비공개, 사진만, 한 장 10MB까지 — 앱이 올리기 전에 줄여서 보통 0.3MB 안팎)
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('app-photos', 'app-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists app_photos_insert on storage.objects;
create policy app_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'app-photos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists app_photos_select on storage.objects;
create policy app_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'app-photos' and public.photo_visible((storage.foldername(name))[1]));
drop policy if exists app_photos_delete on storage.objects;
create policy app_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'app-photos' and (storage.foldername(name))[1] = auth.uid()::text);

grant execute on function public.chat_pair_active(uuid, uuid), public.chat_reply_ok(uuid, uuid, uuid), public.photo_visible(text) to authenticated;

-- =====================================================================
-- 5) 실시간: 새 메시지·리액션·공지가 바로 뜨도록
-- =====================================================================
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['chat_messages', 'chat_reactions', 'chat_reads', 'announcements'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

notify pgrst, 'reload schema';

select 'migration-10 완료' as result;
