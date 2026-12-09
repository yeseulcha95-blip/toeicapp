-- =====================================================================
-- 차력토익 1단계 데이터베이스
-- Supabase 대시보드 > SQL Editor 에 이 파일 전체를 붙여 넣고 Run 하세요.
-- 여러 번 실행해도 안전하도록 작성했습니다.
-- =====================================================================

-- ---------- 1. 회원 정보 (profiles) ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique,          -- 로그인 아이디
  name text not null,                     -- 이름
  phone text not null default '',         -- 휴대폰 번호(숫자만)
  role text not null default 'student' check (role in ('student', 'teacher')),
  accent text not null default 'us' check (accent in ('us', 'uk', 'au')),
  created_at timestamptz not null default now()
);

-- ---------- 2. 반 (classes) ----------
create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  schedule text not null default '',      -- 예: 월·수·금 19:00
  invite_code text not null unique,       -- 6자리 초대 코드
  created_at timestamptz not null default now()
);

-- ---------- 3. 등록 (enrollments) ----------
-- status: pending(가입 요청) / active(재원) / rejected(거절) / withdrawn(퇴원)
-- 퇴원해도 행은 남겨서 수강 이력으로 씁니다.
create table if not exists public.enrollments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  status text not null check (status in ('pending', 'active', 'rejected', 'withdrawn')),
  requested_at timestamptz not null default now(),
  joined_at timestamptz,
  left_at timestamptz
);
-- 한 반에 같은 학생은 동시에 하나의 '요청 중/재원' 상태만 가질 수 있음
create unique index if not exists enrollments_one_open
  on public.enrollments (class_id, student_id)
  where status in ('pending', 'active');

-- ---------- 4. 선생님이 직접 추가한 학생 (가입 대기) ----------
-- 아직 앱에 가입하지 않은 학생을 이름·휴대폰으로 미리 등록해 두면,
-- 그 번호로 가입하는 순간 자동으로 반에 들어갑니다.
create table if not exists public.class_preadds (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  name text not null,
  phone text not null,
  created_at timestamptz not null default now(),
  unique (class_id, phone)
);

-- ---------- 5. 단어장 (words) ----------
create table if not exists public.words (
  id serial primary key,
  day int not null,
  no int not null,
  word text not null,
  pos text not null default '',
  meaning text not null default '',
  pos2 text not null default '',
  meaning2 text not null default '',
  example text not null default '',
  example_ko text not null default '',
  unique (day, no)
);

-- ---------- 6. 암기카드 기록 (card_progress) ----------
create table if not exists public.card_progress (
  student_id uuid not null references public.profiles (id) on delete cascade,
  word_id int not null references public.words (id) on delete cascade,
  status text check (status in ('known', 'unknown')),
  starred boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (student_id, word_id)
);

-- =====================================================================
-- 도우미 함수
-- =====================================================================
create or replace function public.digits_only(t text) returns text
language sql immutable as $$ select regexp_replace(coalesce(t, ''), '\D', '', 'g') $$;

create or replace function public.is_teacher() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'teacher')
$$;

create or replace function public.is_active_student() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from enrollments where student_id = auth.uid() and status = 'active')
$$;

create or replace function public.teaches_student(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from enrollments e join classes c on c.id = e.class_id
    where e.student_id = sid and c.teacher_id = auth.uid()
  )
$$;

create or replace function public.owns_class(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from classes where id = cid and teacher_id = auth.uid())
$$;

create or replace function public.in_class(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from enrollments where class_id = cid and student_id = auth.uid())
$$;

create or replace function public.teaches_me(tid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from enrollments e join classes c on c.id = e.class_id
    where e.student_id = auth.uid() and c.teacher_id = tid
  )
$$;

create or replace function public.new_invite_code() returns text
language plpgsql volatile as $$
declare
  chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- 헷갈리는 0,O,1,I 제외
  code text;
begin
  loop
    code := '';
    for i in 1..6 loop
      code := code || substr(chars, 1 + floor(random() * length(chars))::int, 1);
    end loop;
    exit when not exists (select 1 from public.classes where invite_code = code);
  end loop;
  return code;
end $$;

-- =====================================================================
-- 회원 가입 시 profiles 자동 생성 + 선생님이 미리 추가한 반에 자동 등록
-- =====================================================================
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_phone text := digits_only(new.raw_user_meta_data ->> 'phone');
begin
  insert into profiles (id, username, name, phone)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'username', ''), split_part(new.email, '@', 1)),
    coalesce(nullif(new.raw_user_meta_data ->> 'name', ''), split_part(new.email, '@', 1)),
    v_phone
  );

  if v_phone <> '' then
    insert into enrollments (class_id, student_id, status, joined_at)
    select p.class_id, new.id, 'active', now()
    from class_preadds p
    where p.phone = v_phone
    on conflict do nothing;
    delete from class_preadds where phone = v_phone;
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =====================================================================
-- 앱에서 부르는 기능 (RPC)
-- =====================================================================

-- 반 만들기 (선생님)
create or replace function public.create_class(p_name text, p_schedule text)
returns public.classes
language plpgsql security definer set search_path = public as $$
declare r classes;
begin
  if not is_teacher() then raise exception '선생님 계정만 반을 만들 수 있어요'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception '반 이름을 입력해 주세요'; end if;
  insert into classes (teacher_id, name, schedule, invite_code)
  values (auth.uid(), trim(p_name), coalesce(trim(p_schedule), ''), new_invite_code())
  returning * into r;
  return r;
end $$;

-- 초대 코드 새로 만들기 (예전 코드는 더 이상 쓸 수 없음)
create or replace function public.reset_invite_code(p_class uuid)
returns text
language plpgsql security definer set search_path = public as $$
declare v text := new_invite_code();
begin
  update classes set invite_code = v where id = p_class and teacher_id = auth.uid();
  if not found then raise exception '내 반이 아니에요'; end if;
  return v;
end $$;

-- 초대 코드로 가입 요청 (학생)
create or replace function public.request_join(p_code text)
returns text
language plpgsql security definer set search_path = public as $$
declare c classes; e enrollments;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  select * into c from classes where invite_code = upper(trim(p_code));
  if not found then raise exception '초대 코드를 찾을 수 없어요. 선생님께 다시 확인해 주세요'; end if;
  select * into e from enrollments
    where class_id = c.id and student_id = auth.uid() and status in ('pending', 'active');
  if found then return e.status; end if;
  insert into enrollments (class_id, student_id, status) values (c.id, auth.uid(), 'pending');
  return 'pending';
end $$;

-- 가입 요청 승인/거절 (선생님)
create or replace function public.decide_request(p_enrollment uuid, p_approve boolean)
returns void
language plpgsql security definer set search_path = public as $$
begin
  update enrollments e
     set status = case when p_approve then 'active' else 'rejected' end,
         joined_at = case when p_approve then now() else null end,
         left_at = case when p_approve then null else now() end
    from classes c
   where e.id = p_enrollment and c.id = e.class_id
     and c.teacher_id = auth.uid() and e.status = 'pending';
  if not found then raise exception '처리할 요청을 찾을 수 없어요'; end if;
end $$;

-- 학생 직접 추가 (선생님): 이미 가입한 학생이면 바로 재원, 아니면 가입 대기
create or replace function public.add_student_direct(p_class uuid, p_name text, p_phone text)
returns text
language plpgsql security definer set search_path = public as $$
declare v_phone text := digits_only(p_phone); s profiles;
begin
  if not exists (select 1 from classes where id = p_class and teacher_id = auth.uid()) then
    raise exception '내 반이 아니에요';
  end if;
  if length(v_phone) < 10 then raise exception '휴대폰 번호를 확인해 주세요'; end if;
  select * into s from profiles where phone = v_phone and role = 'student' limit 1;
  if found then
    update enrollments set status = 'active', joined_at = now()
      where class_id = p_class and student_id = s.id and status = 'pending';
    if not found then
      insert into enrollments (class_id, student_id, status, joined_at)
      values (p_class, s.id, 'active', now())
      on conflict do nothing;
    end if;
    return 'enrolled';
  end if;
  insert into class_preadds (class_id, name, phone) values (p_class, trim(p_name), v_phone)
  on conflict (class_id, phone) do update set name = excluded.name;
  return 'waiting';
end $$;

-- 퇴원 (선생님): 수강 이력은 남기고, 다른 반에 재원 중이 아니면 학습 기록 삭제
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
  end if;
end $$;

-- 재등록 (선생님): 퇴원생을 다시 재원으로
create or replace function public.reenroll_student(p_class uuid, p_student uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from classes where id = p_class and teacher_id = auth.uid()) then
    raise exception '내 반이 아니에요';
  end if;
  insert into enrollments (class_id, student_id, status, joined_at)
  values (p_class, p_student, 'active', now())
  on conflict do nothing;
end $$;

-- =====================================================================
-- 보안 규칙 (Row Level Security): 누가 어떤 데이터를 볼 수 있는지
-- =====================================================================
alter table public.profiles enable row level security;
alter table public.classes enable row level security;
alter table public.enrollments enable row level security;
alter table public.class_preadds enable row level security;
alter table public.words enable row level security;
alter table public.card_progress enable row level security;

-- profiles: 본인 + 내 반 학생(선생님) + 내 반 선생님(학생)
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select using (
  id = auth.uid()
  or teaches_student(id)
  or teaches_me(id)
);
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update using (id = auth.uid());
-- 역할(role)은 앱에서 바꿀 수 없게: 이름·번호·억양만 수정 가능
revoke update on public.profiles from anon, authenticated;
grant update (name, phone, accent) on public.profiles to authenticated;

-- classes: 선생님은 자기 반, 학생은 등록(요청 포함)된 반만 보기
drop policy if exists classes_select on public.classes;
create policy classes_select on public.classes for select using (
  teacher_id = auth.uid() or in_class(id)
);
drop policy if exists classes_update on public.classes;
create policy classes_update on public.classes for update using (teacher_id = auth.uid());
drop policy if exists classes_delete on public.classes;
create policy classes_delete on public.classes for delete using (teacher_id = auth.uid());
revoke update on public.classes from anon, authenticated;
grant update (name, schedule) on public.classes to authenticated;

-- enrollments: 선생님은 자기 반 것, 학생은 자기 것만 보기 (변경은 위 RPC로만)
drop policy if exists enrollments_select on public.enrollments;
create policy enrollments_select on public.enrollments for select using (
  student_id = auth.uid() or owns_class(class_id)
);

-- class_preadds: 선생님 자기 반 것만 보기·삭제
drop policy if exists preadds_select on public.class_preadds;
create policy preadds_select on public.class_preadds for select using (owns_class(class_id));
drop policy if exists preadds_delete on public.class_preadds;
create policy preadds_delete on public.class_preadds for delete using (owns_class(class_id));

-- words: 선생님과 재원생만 보기 (모르는 사람 차단)
drop policy if exists words_select on public.words;
create policy words_select on public.words for select using (is_teacher() or is_active_student());

-- card_progress: 본인 기록 읽기·쓰기, 선생님은 내 반 학생 기록 보기
drop policy if exists progress_select on public.card_progress;
create policy progress_select on public.card_progress for select using (
  student_id = auth.uid() or teaches_student(student_id)
);
drop policy if exists progress_insert on public.card_progress;
create policy progress_insert on public.card_progress for insert with check (
  student_id = auth.uid() and is_active_student()
);
drop policy if exists progress_update on public.card_progress;
create policy progress_update on public.card_progress for update using (student_id = auth.uid());

-- 테이블 기본 권한 정리
revoke insert, delete on public.profiles, public.classes, public.enrollments from anon, authenticated;
revoke insert, update on public.class_preadds from anon, authenticated;
revoke insert, update, delete on public.words from anon, authenticated;
revoke delete on public.card_progress from anon, authenticated;
revoke all on public.profiles, public.classes, public.enrollments, public.class_preadds,
  public.words, public.card_progress from anon;

-- 내부용 함수는 앱에서 직접 부르지 못하게
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.new_invite_code() from public, anon, authenticated;

-- =====================================================================
-- 앱(로그인한 사용자)에 필요한 권한을 명시적으로 줍니다.
-- (최근 Supabase 프로젝트는 새 표에 권한을 자동으로 주지 않을 수 있음)
-- =====================================================================
grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.classes, public.enrollments, public.class_preadds,
  public.words, public.card_progress to anon, authenticated;
grant update (name, phone, accent) on public.profiles to authenticated;
grant update (name, schedule) on public.classes to authenticated;
grant delete on public.classes, public.class_preadds to authenticated;
grant insert, update on public.card_progress to authenticated;
grant execute on function
  public.digits_only(text), public.is_teacher(), public.is_active_student(), public.teaches_student(uuid),
  public.owns_class(uuid), public.in_class(uuid), public.teaches_me(uuid),
  public.create_class(text, text), public.reset_invite_code(uuid), public.request_join(text),
  public.decide_request(uuid, boolean), public.add_student_direct(uuid, text, text),
  public.withdraw_student(uuid), public.reenroll_student(uuid, uuid)
to anon, authenticated;
notify pgrst, 'reload schema';
