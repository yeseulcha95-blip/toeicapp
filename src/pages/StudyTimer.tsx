import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import type { ClassSeat } from '../lib/types'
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
  const [seats, setSeats] = useState<ClassSeat[]>([])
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
      setSeats(await api.classRoom())
    } catch {
      /* 친구 목록은 실패해도 타이머는 계속 */
    }
  }, [])

  useEffect(() => {
    loadToday()
  }, [loadToday])

  // 1초마다 화면 갱신 (내 타이머와 공부방 친구들 시간)
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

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

      <StudyRoom seats={seats} now={now} mySec={running ? sec : null} />

      <Link to="/s/calendar" className="card tight between" style={{ color: 'var(--ink)' }}>
        <span className="bold">학습 캘린더에서 기록 보기</span>
        <span className="muted">›</span>
      </Link>
    </div>
  )
}

/** 책상과 스탠드만 있는 빈자리 / 사람이 앉아 공부하는 자리 (직접 그린 단순 아이콘) */
function Desk({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 64 56" width="100%" style={{ maxWidth: 60 }} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      {/* 스탠드 */}
      <path d="M50 30V18M45 18h10l-2.5-7h-5z" />
      {on && <path d="M50 18l-6 9M50 18l6 9" opacity=".35" />}
      {on ? (
        <>
          {/* 앉은 사람 + 펼친 책 */}
          <circle cx="26" cy="13" r="6" />
          <path d="M15 30c0-6.5 5-10.5 11-10.5S37 23.5 37 30" />
          <path d="M18 30l8-3 8 3" />
        </>
      ) : (
        <>
          {/* 빈 의자 등받이 */}
          <path d="M19 30v-9a3 3 0 013-3h8a3 3 0 013 3v9" opacity=".7" />
        </>
      )}
      {/* 책상 */}
      <path d="M6 30h52M10 30v20M54 30v20M10 38h44" />
    </svg>
  )
}

function hms(sec: number) {
  const s = Math.max(0, Math.floor(sec))
  const p = (n: number) => String(n).padStart(2, '0')
  return `${Math.floor(s / 3600)}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`
}

/** 온라인 독서실: 선생님의 모든 반 재원생마다 자리 하나. 공부 중이면 색이 켜지고 시간이 1초씩 늘어나요. */
function StudyRoom({ seats, now, mySec }: { seats: ClassSeat[]; now: number; mySec: number | null }) {
  const view = seats.map((s) => {
    const live = s.me ? mySec !== null : s.studying
    const cur = s.me ? mySec ?? 0 : s.started_at ? (now - Date.parse(s.started_at)) / 1000 : 0
    return { ...s, live, total: s.today_seconds + (live ? cur : 0) }
  })
  const n = view.filter((s) => s.live).length
  // 공부 중인 자리를 앞에, 그다음 자리 번호 순서
  view.sort((a, b) => Number(b.live) - Number(a.live) || a.seat - b.seat)
  return (
    <div className="card stack">
      <div className="between">
        <b>온라인 독서실</b>
        <span className="small muted">공부 중 <b style={{ color: 'var(--orange)' }}>{n}명</b></span>
      </div>
      {view.length === 0 ? (
        <div className="small muted">반에 가입하면 함께 공부하는 친구들 자리가 여기에 보여요.</div>
      ) : (
        <div className="room">
          {view.map((s) => (
            <div key={s.seat} className={`seat ${s.live ? 'on' : ''} ${s.me ? 'me' : ''}`} aria-label={`${s.label}, ${s.live ? '공부 중' : '쉬는 중'}, 오늘 ${hms(s.total)}`}>
              <Desk on={s.live} />
              <span className="lb">{s.label}</span>
              <span className="tm">{hms(s.total)}</span>
            </div>
          ))}
        </div>
      )}
      <div className="tiny muted" style={{ lineHeight: 1.5 }}>
        선생님 반 전체 친구들이 한 독서실에 모여 있어요. 색이 켜진 자리는 지금 공부 중인 친구이고, 시간은 오늘 공부한 시간이 실시간으로 올라가요. 친구는 마이페이지에서 정한 별명으로 보이고, 별명이 없으면 이름 가운데를 가려서 보여요. 
      </div>
    </div>
  )
}
