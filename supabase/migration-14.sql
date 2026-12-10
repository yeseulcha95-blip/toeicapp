-- =====================================================================
-- 차력토익 14단계: 만든 테스트·수업 복습 순서를 ≡ 손잡이로 끌어서 바꾸기
-- (반 순서는 11단계에서 이미 저장돼요) 여러 번 돌려도 괜찮아요.
-- =====================================================================
alter table public.tests add column if not exists sort_order int;
alter table public.lessons add column if not exists sort_order int;

create or replace function public.reorder_tests(p_ids uuid[]) returns void
language sql security definer set search_path = public as $$
  update tests t set sort_order = x.ord
    from unnest(p_ids) with ordinality as x(id, ord)
   where t.id = x.id and t.teacher_id = auth.uid();
$$;

create or replace function public.reorder_lessons(p_ids uuid[]) returns void
language sql security definer set search_path = public as $$
  update lessons l set sort_order = x.ord
    from unnest(p_ids) with ordinality as x(id, ord)
   where l.id = x.id and l.teacher_id = auth.uid();
$$;

grant execute on function public.reorder_tests(uuid[]), public.reorder_lessons(uuid[]) to authenticated;

notify pgrst, 'reload schema';
