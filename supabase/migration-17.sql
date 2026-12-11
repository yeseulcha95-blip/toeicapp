-- =====================================================================
-- 차력토익 17단계: 공부 시간 자동 기록
-- migration-16.sql 다음에 실행하세요. 여러 번 돌려도 괜찮아요.
--
-- 앱을 켜 두고 단어 학습(암기카드·리콜·테스트·오답노트), 수업 영상 시청,
-- 과제(수업 복습 문제·숙제·선생님 테스트)를 하는 동안의 시간이
-- 공부 시간에 자동으로 더해져요. 지금까지처럼 공부 타이머로도 기록할 수 있어요.
--
-- 공부 시간 기록(timer_logs)에 '어떻게 기록됐는지'(source)를 더해요.
--   'timer' = 학생이 공부 타이머(공부 시작)로 기록
--   'auto'  = 앱에서 공부하는 동안 자동 기록
-- 예전 기록은 모두 'timer' 로 남아요. 보안 규칙은 그대로예요.
-- =====================================================================

alter table public.timer_logs add column if not exists source text not null default 'timer';

alter table public.timer_logs drop constraint if exists timer_logs_source_check;
alter table public.timer_logs add constraint timer_logs_source_check check (source in ('timer', 'auto'));
