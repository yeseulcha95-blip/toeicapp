import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import type { Presence } from '../lib/types'
import { BackButton } from '../components/ui'
import { errMsg, hm, kstDate } from '../lib/util'

// 타이머 상태는 기기에 저장해서, 다른 화면에 다녀와도 이어져요.
interface TimerState {
  startedAt: string // 처음 시작한 시각
  runningSince: number | null // 지금 돌아가는 중이면 그 시각(ms)
  accumulated: number // 멈추기 전까지 쌓인 초
}
const KEY = 'chalyeok-timer'

function loadState(): TimerState | null {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as TimerState) : null
  } catch {
    return null
  }
}
function saveState(s: TimerState | null) {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s))
    else localStorage.removeItem(KEY)
  } catch {
    /* 무시 */
  }
}
const elapsed = (s: TimerState | null, now = Date.now()) =>
  s ? s.accumulated + (s.runningSince ? Math.floor((now - s.runningSince) / 1000) : 0) : 0

function clock(sec: number) {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  const p = (n: number) => String(n).padStart(2, '0')
  return `${h > 0 ? `${h}:` : ''}${p(m)}:${p(s)}`
}

export default function StudyTimer() {
  const [st, setSt] = useState<TimerState | null>(loadState)
  const [now, setNow] = useState(Date.now())
  const [todaySec, setTodaySec] = useState(0)
  const [mates, setMates] = useState<Presence[]>([])
  const [err, setErr] = useState('')
  const [saved, setSaved] = useState('')
  const running = !!st?.runningSince
  const preview = useSession().user?.role === 'teacher'
  const stRef = useRef(st)
  stRef.current = st

  const loadToday = useCallback(async () => {
    const d = kstDate()
    try {
      const logs = await api.myTimerLogs(d, d)
      setTodaySec(logs.reduce((s, l) => s + l.seconds, 0))
    } catch (e) {
      setErr(errMsg(e))
    }
  }, [])

  const refreshMates = useCallback(async () => {
    try {
      setMates(await api.studyingNow())
    } catch {
      /* 친구 목록은 실패해도 타이머는 계속 */
    }
  }, [])

  useEffect(() => {
    loadToday()
  }, [loadToday])

  // 1초마다 화면 갱신
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [running])

  // 30초마다: 켜져 있으면 "공부 중" 신호 보내고, 같이 공부하는 친구 목록 새로고침
  useEffect(() => {
    let alive = true
    const tick = async () => {
      const s = stRef.current
      if (s?.runningSince) await api.presencePing(true, s.startedAt).catch(() => {})
      if (alive) refreshMates()
    }
    tick()
    const t = setInterval(tick, 30000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [running, refreshMates])

  function update(s: TimerState | null) {
    saveState(s)
    setSt(s)
    setNow(Date.now())
  }

  async function start() {
    setSaved('')
    const s: TimerState = st ? { ...st, runningSince: Date.now() } : { startedAt: new Date().toISOString(), runningSince: Date.now(), accumulated: 0 }
    update(s)
    await api.presencePing(true, s.startedAt).catch(() => {})
    refreshMates()
  }

  async function pause() {
    if (!st) return
    update({ ...st, accumulated: elapsed(st), runningSince: null })
    await api.presencePing(false).catch(() => {})
    refreshMates()
  }

  async function finish() {
    if (!st) return
    const sec = elapsed(st)
    setErr('')
    try {
      if (preview) {
        setSaved('미리보기라 공부 시간은 기록되지 않아요.')
      } else if (sec >= 60) {
        await api.saveTimer(st.startedAt, sec)
        setSaved(`${hm(sec)} 공부를 기록했어요.`)
      } else {
        setSaved('1분 미만은 기록하지 않아요.')
      }
      update(null)
      await api.presencePing(false).catch(() => {})
      loadToday()
      refreshMates()
    } catch (e) {
      setErr(errMsg(e))
    }
  }

  const sec = elapsed(st, now)
  const others = mates.filter((m) => !m.me)

  return (
    <div className="mobile">
      <div className="row">
        <BackButton to="/s" />
        <h1 style={{ fontSize: 18, fontWeight: 800 }}>공부 타이머</h1>
      </div>

      {err && <div className="error">{err}</div>}

      <div className="card stack center" style={{ padding: '28px 18px', gap: 14 }}>
        <div className="tiny muted">{running ? '공부 중' : st ? '잠시 멈춤' : '시작을 눌러 공부를 기록해요'}</div>
        <div className={`timer-clock ${running ? 'on' : ''}`} aria-live="off">{clock(sec)}</div>
        <div className="row" style={{ justifyContent: 'center', gap: 10 }}>
          {!running && <button className="btn primary" style={{ minWidth: 120 }} onClick={start}>{st ? '다시 시작' : '시작'}</button>}
          {running && <button className="btn" style={{ minWidth: 120 }} onClick={pause}>잠시 멈춤</button>}
          {st && <button className="btn dark" style={{ minWidth: 120 }} onClick={finish}>끝내고 기록</button>}
        </div>
        {saved && <div className="small" style={{ color: 'var(--indigo)' }}>{saved}</div>}
        <div className="small muted">오늘 기록한 공부 시간 <b style={{ color: 'var(--ink)' }}>{hm(todaySec)}</b></div>
      </div>

      <div className="card stack">
        <div className="between">
          <b>같이 공부 중</b>
          <span className="tiny muted">같은 반 친구 {others.length}명</span>
        </div>
        {others.length === 0 && <div className="small muted">지금 타이머를 켠 친구가 없어요. 먼저 시작해 보세요!</div>}
        {others.map((m) => (
          <div key={m.student_id} className="between">
            <span className="row" style={{ gap: 8 }}>
              <span className="live-dot" aria-hidden="true" />
              <span className="bold">{m.name}</span>
            </span>
            <span className="small muted">{hm(Math.max(60, (Date.now() - Date.parse(m.started_at)) / 1000))}째</span>
          </div>
        ))}
        <div className="tiny muted" style={{ lineHeight: 1.5 }}>
          타이머를 켜고 이 화면을 열어 두면 같은 반 친구들에게 이름이 보여요. 공부 시간은 ‘끝내고 기록’을 눌러야 저장돼요.
        </div>
      </div>

      <Link to="/s/calendar" className="card tight between" style={{ color: 'var(--ink)' }}>
        <span className="bold">학습 캘린더에서 기록 보기</span>
        <span className="muted">›</span>
      </Link>
    </div>
  )
}
