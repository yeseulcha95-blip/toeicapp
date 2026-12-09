-- =====================================================================
-- 차력토익 7단계: LC 문제 (Part 1~4) + 음원 + 틀릴 때 단계별 힌트
-- migration-7.sql 다음에 실행하세요. 여러 번 실행해도 안전합니다.
--
-- kind: lc1(사진 묘사) / lc2(질의 응답) / lc3(짧은 대화) / lc4(짧은 담화)
-- Part 3·4는 음원 하나에 문항 3개 → 같은 set_id 로 묶어요.
-- 스크립트·해석은 학생이 직접 볼 수 없고, 스터디에서 틀린 횟수에 따라 서버가 내려줘요.
--   1번 틀림: 다시 듣기 / 2번: 영어 스크립트 / 3번 이상: 스크립트 + 한글 해석
-- =====================================================================

-- ---------- 문제 은행에 LC 칸 추가 ----------
alter table public.questions drop constraint if exists questions_kind_check;
alter table public.questions add constraint questions_kind_check
  check (kind in ('meaning', 'vocab', 'pos', 'lc1', 'lc2', 'lc3', 'lc4'));
alter table public.questions drop constraint if exists questions_choices_check;
alter table public.questions add constraint questions_choices_check
  check (array_length(choices, 1) between 3 and 4);   -- Part 2는 보기 3개

alter table public.questions add column if not exists set_id uuid;          -- Part 3·4 세트 묶음
alter table public.questions add column if not exists set_pos int;          -- 세트 안 순서 (1~3)
alter table public.questions add column if not exists audio_url text;       -- 음원 주소
alter table public.questions add column if not exists image_url text;       -- Part 1 사진, Part 3·4 시각 자료
alter table public.questions add column if not exists script text not null default '';     -- 영어 스크립트
alter table public.questions add column if not exists script_ko text not null default '';  -- 한글 해석
create index if not exists questions_set on public.questions (set_id);

-- 스터디에서 '지금 연속으로 틀린 횟수' (맞히면 0으로)
alter table public.study_progress add column if not exists miss int not null default 0;

-- ---------- 음원·사진 저장소 (Supabase Storage, 무료 1GB) ----------
-- 공개 버킷: 주소를 아는 사람은 파일을 받을 수 있어요(주소는 길고 무작위). 스크립트는 여기 두지 않아요.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lc-media', 'lc-media', true, 20971520,
        array['audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/webm',
              'image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- 선생님만 자기 폴더(선생님 id/…)에 올리고 지울 수 있어요
drop policy if exists lc_media_insert on storage.objects;
create policy lc_media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'lc-media' and public.is_teacher() and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists lc_media_update on storage.objects;
create policy lc_media_update on storage.objects for update to authenticated
  using (bucket_id = 'lc-media' and public.is_teacher() and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists lc_media_delete on storage.objects;
create policy lc_media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'lc-media' and public.is_teacher() and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- 학생에게 보낼 보기: Part 1·2는 보기 글을 숨김 (소리로만 들어요) ----------
create or replace function public.student_choices(q questions) returns text[]
language sql immutable as $$
  select case when q.kind in ('lc1', 'lc2') then array_fill(''::text, array[array_length(q.choices, 1)]) else q.choices end
$$;

-- 음원이 없을 때 브라우저 음성(TTS)으로 읽을 글. 음원이 있으면 보내지 않아요.
create or replace function public.tts_text(q questions) returns text
language sql immutable as $$
  select case when q.kind like 'lc%' and coalesce(q.audio_url, '') = '' then q.script else null end
$$;

-- ---------- 테스트: 문제 받기 ----------
drop function if exists public.start_test(uuid);
create function public.start_test(p_test uuid)
returns table (question_id uuid, pos int, kind text, prompt text, choices text[],
               set_id uuid, set_pos int, audio_url text, image_url text, tts text)
language plpgsql security definer set search_path = public as $$
declare t tests; used int;
begin
  select * into t from tests where id = p_test and status = 'published';
  if not found or t.class_id is null or not active_in_class(t.class_id) then
    raise exception '응시할 수 없는 테스트예요';
  end if;
  if t.start_at is not null and now() < t.start_at then raise exception '아직 응시 기간이 아니에요'; end if;
  if t.end_at is not null and now() > t.end_at then raise exception '응시 기간이 끝났어요'; end if;
  select count(*) into used from test_attempts where test_id = p_test and student_id = auth.uid();
  if used >= t.max_attempts then raise exception '응시 횟수를 모두 썼어요'; end if;
  return query
    select q.id, tq.position, q.kind, q.prompt, student_choices(q), q.set_id, q.set_pos, q.audio_url, q.image_url, tts_text(q)
    from test_questions tq join questions q on q.id = tq.question_id
    where tq.test_id = p_test order by tq.position;
end $$;

-- ---------- 테스트: 정답·해설 (스크립트·해석 포함) ----------
drop function if exists public.review_test(uuid);
create function public.review_test(p_test uuid)
returns table (question_id uuid, pos int, kind text, prompt text, choices text[], answer int, explanation text, my_choice int,
               set_id uuid, set_pos int, audio_url text, image_url text, script text, script_ko text)
language plpgsql security definer set search_path = public as $$
declare t tests; last_answers jsonb;
begin
  select * into t from tests where id = p_test and status = 'published';
  if not found or t.class_id is null or not active_in_class(t.class_id) then raise exception '볼 수 없는 테스트예요'; end if;
  if t.reveal = 'never' then raise exception '선생님이 정답을 공개하지 않았어요'; end if;
  if t.reveal = 'after_end' and (t.end_at is null or now() < t.end_at) then raise exception '정답은 응시 기간이 끝난 뒤에 공개돼요'; end if;
  select a.answers into last_answers from test_attempts a
    where a.test_id = p_test and a.student_id = auth.uid() order by a.submitted_at desc limit 1;
  if last_answers is null then raise exception '먼저 응시해 주세요'; end if;
  return query
    select q.id, tq.position, q.kind, q.prompt, q.choices, q.answer, q.explanation,
           coalesce((last_answers ->> q.id::text)::int, -1),
           q.set_id, q.set_pos, q.audio_url, q.image_url, q.script, q.script_ko
    from test_questions tq join questions q on q.id = tq.question_id
    where tq.test_id = p_test order by tq.position;
end $$;

-- ---------- 수업 스터디: 문제 받기 ----------
drop function if exists public.lesson_study(uuid);
create function public.lesson_study(p_lesson uuid)
returns table (question_id uuid, pos int, kind text, prompt text, choices text[], streak int, tries int, cleared boolean,
               set_id uuid, set_pos int, audio_url text, image_url text, tts text, miss int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not can_see_lesson(p_lesson) then raise exception '볼 수 없는 수업이에요'; end if;
  return query
    select q.id, lq.position, q.kind, q.prompt, student_choices(q),
           coalesce(sp.streak, 0), coalesce(sp.tries, 0), coalesce(sp.cleared, false),
           q.set_id, q.set_pos, q.audio_url, q.image_url, tts_text(q), coalesce(sp.miss, 0)
      from lesson_questions lq
      join questions q on q.id = lq.question_id
      left join study_progress sp on sp.lesson_id = lq.lesson_id and sp.question_id = q.id and sp.student_id = auth.uid()
     where lq.lesson_id = p_lesson
     order by lq.position;
end $$;

-- ---------- 수업 스터디: 답 제출 ----------
-- Part 5: 예전처럼 바로 정답·해설.
-- LC: 틀리면 정답을 알려주지 않고 같은 문제를 다시 풀게 해요.
--     연속 1번 틀림 → hint 1 (다시 듣기), 2번 → hint 2 (영어 스크립트), 3번 이상 → hint 3 (스크립트 + 한글 해석)
--     맞히면 정답·해설·스크립트·해석과 보기 글을 모두 보여줘요.
create or replace function public.lesson_answer(p_lesson uuid, p_question uuid, p_choice int)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_q questions; v_ok boolean; v_sp study_progress; v_lc boolean; v_hint int;
begin
  if not can_see_lesson(p_lesson) then raise exception '볼 수 없는 수업이에요'; end if;
  select q.* into v_q from questions q join lesson_questions lq on lq.question_id = q.id
   where lq.lesson_id = p_lesson and q.id = p_question;
  if v_q.id is null then raise exception '이 수업의 문제가 아니에요'; end if;
  v_ok := coalesce(p_choice = v_q.answer, false);
  v_lc := v_q.kind like 'lc%';
  insert into study_progress as s (lesson_id, student_id, question_id, streak, tries, wrong, cleared, miss)
  values (p_lesson, auth.uid(), p_question, case when v_ok then 1 else 0 end, 1, case when v_ok then 0 else 1 end, false,
          case when v_ok then 0 else 1 end)
  on conflict (lesson_id, student_id, question_id) do update set
    streak = case when v_ok then s.streak + 1 else 0 end,
    tries = s.tries + 1,
    wrong = s.wrong + case when v_ok then 0 else 1 end,
    miss = case when v_ok then 0 else s.miss + 1 end,
    cleared = s.cleared or (v_ok and s.streak + 1 >= 2),
    updated_at = now()
  returning * into v_sp;

  if v_lc and not v_ok then
    v_hint := least(v_sp.miss, 3);
    return jsonb_build_object('correct', false, 'answer', -1, 'explanation', '', 'streak', v_sp.streak, 'cleared', v_sp.cleared,
      'retry', true, 'hint', v_hint,
      'script', case when v_hint >= 2 then v_q.script else null end,
      'script_ko', case when v_hint >= 3 then v_q.script_ko else null end);
  end if;
  return jsonb_build_object('correct', v_ok, 'answer', v_q.answer, 'explanation', v_q.explanation,
                            'streak', v_sp.streak, 'cleared', v_sp.cleared, 'retry', false, 'hint', 0,
                            'script', case when v_lc then v_q.script else null end,
                            'script_ko', case when v_lc then v_q.script_ko else null end,
                            'choices', case when v_lc then to_jsonb(v_q.choices) else null end);
end $$;

-- 처음부터 다시: 연속으로 틀린 횟수도 함께 지워요 (기존 함수 그대로)

grant execute on function public.student_choices(questions), public.tts_text(questions) to authenticated;
grant execute on function public.start_test(uuid), public.review_test(uuid) to authenticated;
grant execute on function public.lesson_study(uuid), public.lesson_answer(uuid, uuid, int) to authenticated;

notify pgrst, 'reload schema';

select 'migration-8 완료' as result;
