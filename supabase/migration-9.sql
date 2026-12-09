-- =====================================================================
-- 차력토익: 전체 학생 화면 - 여러 학생을 여러 반에 한 번에 배정
-- migration-8.sql 다음에 실행하세요. 여러 번 실행해도 안전합니다.
-- =====================================================================

-- 고른 학생들을 고른 반들에 재원생으로 넣어요.
-- 이미 그 반 재원생이면 그대로, 가입 요청 중이면 승인으로 바꿔요.
-- 내 반에 한 번이라도 다닌 적 있는 학생만 배정할 수 있어요.
-- 돌려주는 값 = 새로 배정된 (학생, 반) 수
create or replace function public.assign_students(p_students uuid[], p_classes uuid[])
returns int
language plpgsql security definer set search_path = public as $$
declare v_s uuid; v_c uuid; v_n int := 0;
begin
  if exists (select 1 from unnest(p_classes) c where not owns_class(c)) then raise exception '내 반이 아닌 반이 있어요'; end if;
  if exists (select 1 from unnest(p_students) s where not teaches_student(s)) then raise exception '내 반 학생이 아닌 학생이 있어요'; end if;
  foreach v_s in array p_students loop
    foreach v_c in array p_classes loop
      update enrollments set status = 'active', joined_at = now()
       where class_id = v_c and student_id = v_s and status = 'pending';
      if found then
        v_n := v_n + 1;
      elsif not exists (select 1 from enrollments where class_id = v_c and student_id = v_s and status = 'active') then
        insert into enrollments (class_id, student_id, status, joined_at) values (v_c, v_s, 'active', now());
        v_n := v_n + 1;
      end if;
    end loop;
  end loop;
  return v_n;
end $$;

grant execute on function public.assign_students(uuid[], uuid[]) to authenticated;

notify pgrst, 'reload schema';

select 'migration-9 완료' as result;
