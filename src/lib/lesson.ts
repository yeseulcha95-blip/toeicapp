import type { LessonSummary } from './types'
import { kstDate } from './util'

/** 마감 표시: 남은 시간에 따라 색과 문구 */
export function dueInfo(due: string | null, done: boolean): { text: string; tone: '' | 'orange' | 'green' | 'red' } {
  if (done) return { text: '완료', tone: 'green' }
  if (!due) return { text: '마감 없음', tone: '' }
  const ms = Date.parse(due) - Date.now()
  const d = new Date(due).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' })
  if (ms < 0) return { text: `마감 지남 · ${d}`, tone: 'red' }
  // 한국 날짜 기준으로 오늘/내일/모레
  const days = Math.round((Date.parse(kstDate(due)) - Date.parse(kstDate())) / 86400000)
  if (days <= 0) return { text: `오늘 마감 · ${Math.max(1, Math.round(ms / 3600000))}시간 남음`, tone: 'orange' }
  if (days === 1) return { text: `내일 마감 · ${d}`, tone: 'orange' }
  if (days === 2) return { text: `모레 마감 · ${d}`, tone: 'orange' }
  return { text: `마감 ${d}`, tone: '' }
}

/** 수업 하나를 다 했는지: 영상(있고, 결석했으면) 완료 + 스터디(있으면) 모두 통과
 *  16단계: 수업에 출석한 학생은 영상이 선택이에요. 스터디 세션(해설)은 읽기만 하면 돼요. */
export function lessonDone(l: LessonSummary) {
  if (l.kind === 'study') return true
  const videoOk = !l.video_url || !!l.attended || !!l.video?.completed
  const studyOk = l.qTotal === 0 || l.qCleared >= l.qTotal
  return videoOk && studyOk
}

export function videoPct(watched: number, duration: number) {
  if (!duration) return 0
  return Math.min(100, Math.round((watched / (duration * 0.9)) * 100))
}

/** 제목 안의 Day 번호 ('Day1 교재 숙제', 'Day 1 수업 복습' → 1). 없으면 null */
export function dayNo(title: string): number | null {
  const m = /day\s*0*(\d+)/i.exec(title)
  return m ? Number(m[1]) : null
}
