import type { LessonSummary } from './types'

/** 마감 표시: 남은 시간에 따라 색과 문구 */
export function dueInfo(due: string | null, done: boolean): { text: string; tone: '' | 'orange' | 'green' | 'red' } {
  if (done) return { text: '완료', tone: 'green' }
  if (!due) return { text: '마감 없음', tone: '' }
  const ms = Date.parse(due) - Date.now()
  const d = new Date(due).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' })
  if (ms < 0) return { text: `마감 지남 · ${d}`, tone: 'red' }
  const h = ms / 3600000
  if (h < 48) return { text: h < 24 ? `오늘 마감 · ${Math.max(1, Math.round(h))}시간 남음` : `내일 마감 · ${d}`, tone: 'orange' }
  return { text: `마감 ${d}`, tone: '' }
}

/** 수업 하나를 다 했는지: 영상(있으면) 완료 + 스터디(있으면) 모두 통과 */
export function lessonDone(l: LessonSummary) {
  const videoOk = !l.video_url || !!l.video?.completed
  const studyOk = l.qTotal === 0 || l.qCleared >= l.qTotal
  return videoOk && studyOk
}

export function videoPct(watched: number, duration: number) {
  if (!duration) return 0
  return Math.min(100, Math.round((watched / (duration * 0.9)) * 100))
}
