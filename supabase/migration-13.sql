-- =====================================================================
-- 차력토익 13단계: 초대 코드로 가입하면 선생님 승인 없이 바로 재원생
-- (코드를 아는 학생 = 선생님이 코드를 준 학생. 코드가 새면 '코드 새로 만들기'로 바꿔 주세요)
-- 여러 번 돌려도 괜찮아요.
-- =====================================================================
create or replace function public.request_join(p_code text)
returns text
language plpgsql security definer set search_path = public as $$
declare c classes; e enrollments;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  if exists (select 1 from profiles where id = auth.uid() and role = 'teacher') then
    raise exception '선생님 계정은 반에 가입할 수 없어요';
  end if;
  select * into c from classes where invite_code = upper(trim(p_code));
  if not found then raise exception '초대 코드를 찾을 수 없어요. 선생님께 다시 확인해 주세요'; end if;
  select * into e from enrollments
    where class_id = c.id and student_id = auth.uid() and status in ('pending', 'active');
  if found and e.status = 'active' then return 'active'; end if;
  if found then
    -- 예전에 보낸 가입 요청이 남아 있으면 바로 승인
    update enrollments set status = 'active', joined_at = now(), left_at = null where id = e.id;
  else
    insert into enrollments (class_id, student_id, status, joined_at) values (c.id, auth.uid(), 'active', now());
  end if;
  return 'joined';
end $$;

notify pgrst, 'reload schema';
