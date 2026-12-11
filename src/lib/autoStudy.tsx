// 공부 시간 자동 기록
// 앱을 켜 두고 단어 학습(Day 단어장·암기카드·리콜·테스트·오답노트), 수업 영상 시청,
// 과제(수업 복습 문제·숙제·선생님 테스트)를 하는 동안 공부 시간이 저절로 쌓여요.
//  - 화면이 꺼지거나 다른 앱·탭으로 가면 멈춰요
//  - 3분 동안 아무것도 누르지 않으면 멈춰요 (영상이 재생 중이면 계속)
//  - 홈·채팅·캘린더 같은 화면은 세지 않아요
//  - 공부 타이머(공부 시작)가 돌아가는 동안은 타이머 쪽에서만 세서 두 번 쌓이지 않아요
//  - 선생님 '학생 화면 미리보기'에서는 기록하지 않아요
// 쌓인 시간은 기기에 먼저 모아 두었다가 5분마다, 그리고 공부 화면을 나갈 때 공부 시간 기록으로 보내요.
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { api } from './api'
import { useSession } from './session'
import { hm, kstDate } from './util'

/** 공부 타이머가 기기에 저장하는 상태 키 (StudyTimer 와 같이 써요) */
export const TIMER_KEY = 'chalyeok-timer'
const KEY = 'chalyeok-auto-study'
const IDLE_MS = 3 * 60 * 1000
const SAVE_EVERY = 300 // 초
const MIN_SAVE = 60 // 초. 이보다 짧으면 다음에 이어서 모아요
const SAVED_EVENT = 'chalyeok-study-saved'

/** 공부 시간이 쌓이는 화면 */
const STUDY_PATHS = [
  /^\/s\/day\/[^/]+(\/(cards|recall|test))?$/, // 단어 학습 · 오답노트
  /^\/s\/tests\/[^/]+$/, // 선생님 테스트 · 단어 보너스
  /^\/s\/lessons\/[^/]+(\/study)?$/, // 수업 영상 · 복습 문제 · 숙제
]
export const isStudyPath = (p: string) => STUDY_PATHS.some((r) => r.test(p))

interface Pending {
  uid: string
  startedAt: string
  seconds: number
}

let lastInput = Date.now()
let lastVideo = 0

/** 수업 영상이 재생 중일 때 1초마다 불러 주세요 (영상 보는 동안은 화면을 안 눌러도 계속 세요) */
export function markVideoPlaying() {
  lastVideo = Date.now()
}

function load(): Pending | null {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as Pending) : null
  } catch {
    return null
  }
}
function store(p: Pending | null) {
  try {
    if (p && p.seconds > 0) localStorage.setItem(KEY, JSON.stringify(p))
    else localStorage.removeItem(KEY)
  } catch {
    /* 무시 */
  }
}

/** 공부 타이머가 지금 돌아가는 중인지 */
export function manualTimerRunning() {
  try {
    const raw = localStorage.getItem(TIMER_KEY)
    return !!(raw && (JSON.parse(raw) as { runningSince?: number | null }).runningSince)
  } catch {
    return false
  }
}

/** 아직 보내지 않은 오늘 자동 기록(초). 화면의 '오늘 공부 시간'에 더해서 보여 줘요 */
export function pendingTodaySeconds(uid: string | undefined) {
  const p = load()
  return p && p.uid === uid && kstDate(p.startedAt) === kstDate() ? Math.floor(p.seconds) : 0
}

/** 자동 기록이 서버에 저장될 때마다 불려요 (오늘 공부 시간을 다시 불러오려고) */
export function onStudySaved(cb: () => void) {
  window.addEventListener(SAVED_EVENT, cb)
  return () => window.removeEventListener(SAVED_EVENT, cb)
}

let saving = false
let failedAt = 0 // 보내기에 실패하면 1분 동안은 다시 보내지 않아요
async function flush(uid: string, force = false) {
  const p = load()
  if (!p || saving) return
  if (p.uid !== uid) return store(null) // 다른 계정이 남긴 기록은 보낼 수 없어요
  const old = kstDate(p.startedAt) !== kstDate()
  if (!force && !old && (p.seconds < MIN_SAVE || Date.now() - failedAt < 60000)) return
  if (p.seconds < 1) return store(null)
  saving = true
  store(null)
  try {
    await api.saveTimer(p.startedAt, p.seconds, 'auto')
    window.dispatchEvent(new Event(SAVED_EVENT))
  } catch {
    failedAt = Date.now()
    // 못 보냈으면 다시 모아 두었다가 다음에 (지난 날짜 기록은 버려요)
    if (!old) {
      const cur = load()
      store(cur && cur.uid === uid ? { ...cur, startedAt: p.startedAt, seconds: cur.seconds + p.seconds } : p)
    }
  } finally {
    saving = false
  }
}

type State = 'off' | 'on' | 'idle' | 'timer'

/** 라우터 안에 한 번만 두세요. 공부 화면에서 공부 시간을 세고, 작은 표시를 보여 줘요. */
export function AutoStudyTracker() {
  const { user } = useSession()
  const { pathname } = useLocation()
  const uid = user?.role === 'student' ? user.id : null
  const onStudy = !!uid && isStudyPath(pathname)
  const [state, setState] = useState<State>('off')
  const [today, setToday] = useState(0)
  const [, setTick] = useState(0)
  const last = useRef(Date.now())

  // 손가락·키보드·스크롤이 있으면 '공부 중'
  useEffect(() => {
    const mark = () => {
      lastInput = Date.now()
    }
    const evs = ['pointerdown', 'keydown', 'touchstart', 'wheel', 'scroll'] as const
    evs.forEach((e) => window.addEventListener(e, mark, { passive: true, capture: true }))
    return () => evs.forEach((e) => window.removeEventListener(e, mark, { capture: true }))
  }, [])

  // 앱을 열었을 때 지난번에 모아 둔 기록 보내기
  useEffect(() => {
    if (uid) flush(uid)
  }, [uid])

  // 오늘 기록된 공부 시간 (표시용)
  useEffect(() => {
    if (!onStudy || !uid) return
    let alive = true
    const get = () => {
      const d = kstDate()
      api.myTimerLogs(d, d).then((l) => alive && setToday(l.reduce((s, x) => s + x.seconds, 0))).catch(() => {})
    }
    get()
    const off = onStudySaved(get)
    return () => {
      alive = false
      off()
    }
  }, [onStudy, uid])

  // 공부 화면을 나가거나 화면이 꺼지면 바로 보내기
  useEffect(() => {
    if (!uid) return
    if (!onStudy) {
      flush(uid)
      return
    }
    lastInput = Date.now() // 공부 화면에 막 들어옴
    last.current = Date.now()
    const onVis = () => {
      if (document.visibilityState === 'hidden') flush(uid)
      last.current = Date.now()
    }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pagehide', onVis)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('pagehide', onVis)
    }
  }, [uid, onStudy])

  // 1초마다 세기
  useEffect(() => {
    if (!onStudy || !uid) {
      setState('off')
      return
    }
    const t = setInterval(() => {
      const now = Date.now()
      // 브라우저가 잠시 멈췄다 돌아오면 그 사이는 세지 않아요 (최대 5초)
      const dt = Math.min(5, Math.max(0, (now - last.current) / 1000))
      last.current = now
      let s: State
      if (document.visibilityState !== 'visible') s = 'off'
      else if (manualTimerRunning()) s = 'timer'
      else if (now - lastVideo < 2500 || now - lastInput < IDLE_MS) s = 'on'
      else s = 'idle'
      setState(s)
      if (s !== 'on') return
      let p = load()
      if (p && (p.uid !== uid || kstDate(p.startedAt) !== kstDate())) {
        flush(uid, true) // 자정이 지났거나 다른 계정: 지난 기록은 정리하고 새로 시작
        p = load()
      }
      p = p ?? { uid, startedAt: new Date(now).toISOString(), seconds: 0 }
      p = { ...p, seconds: p.seconds + dt }
      store(p)
      setTick((n) => n + 1)
      if (p.seconds >= SAVE_EVERY) flush(uid)
    }, 1000)
    return () => clearInterval(t)
  }, [onStudy, uid])

  if (state === 'off') return null
  const total = today + pendingTodaySeconds(uid ?? undefined)
  return (
    <div className={`auto-study ${state}`} role="status" aria-live="off">
      <span className="dot" aria-hidden="true" />
      {state === 'on' && <>공부 시간 기록 중 · 오늘 {hm(total)}</>}
      {state === 'timer' && <>공부 타이머로 기록 중</>}
      {state === 'idle' && <>잠시 멈춤 · 화면을 누르면 다시 기록돼요</>}
    </div>
  )
}
