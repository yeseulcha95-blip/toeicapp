// 16단계: 단어 테스트 규칙 (매일 필수) — 화면과 체험 서버가 같이 써요
import type { StudySession, WordScheduleRow } from './types'

export const WT_QUESTIONS = 60 // Day마다 60문제
export const WT_SECONDS = 5 // 문제당 5초
export const WT_MAX_ATTEMPTS = 3 // 3번까지
export const WT_PASS = 90 // 90점 이상 통과

export function points(s: Pick<StudySession, 'score' | 'total'>) {
  return s.total ? Math.round((s.score * 100) / s.total) : 0
}

export function passed(s: Pick<StudySession, 'score' | 'total'>) {
  return s.total > 0 && s.score * 100 >= s.total * WT_PASS
}

export interface WordTestState {
  day: number
  attempts: StudySession[]
  used: number
  left: number
  best: number | null
  passed: boolean
  /** 더 볼 수 없음 (통과했거나 3번 다 씀) */
  closed: boolean
}

/** 내 기록으로 이 Day 단어 테스트 상태 계산 (since = 새 달 시작 이후만 셈) */
export function wordTestState(sessions: StudySession[], day: number, since: string | null): WordTestState {
  const attempts = sessions.filter((s) => s.mode === 'test' && s.day === day && (!since || (s.created_at ?? '') >= since))
  const used = attempts.length
  const ok = attempts.some(passed)
  const best = used ? Math.max(...attempts.map(points)) : null
  return { day, attempts, used, left: Math.max(0, WT_MAX_ATTEMPTS - used), best, passed: ok, closed: ok || used >= WT_MAX_ATTEMPTS }
}

/** 오늘 내 반 스케줄의 Day (여러 반이면 첫 번째) */
export function todaysDay(rows: WordScheduleRow[], date: string): number | null {
  return rows.find((r) => r.date === date)?.day ?? null
}
