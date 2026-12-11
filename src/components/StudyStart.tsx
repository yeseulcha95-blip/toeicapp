// 학생 홈 '공부 시작' 칸: 앱에 들어오자마자 눌러서 공부 시간을 기록해요.
// 공부 타이머 화면의 스톱워치와 같은 기록을 같이 써요(기기에 저장). 그래서 여기서 시작하고
// 타이머 화면에서 멈추거나 끝내도 이어지고, 켜져 있는 동안은 자동 기록이 멈춰 두 번 쌓이지 않아요.
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { TIMER_KEY } from '../lib/autoStudy'
import { errMsg, hm } from '../lib/util'

interface TimerState {
  startedAt: string
  runningSince: number | null
  accumulated: number
  mode?: 'stopwatch' | 'timer'
  target?: number
}

function load(): TimerState | null {
  try {
    const raw = localStorage.getItem(TIMER_KEY)
    return raw ? (JSON.parse(raw) as TimerState) : null
  } catch {
    return null
  }
}
function save(s: TimerState | null) {
  try {
    if (s) localStorage.setItem(TIMER_KEY, JSON.stringify(s))
    else localStorage.removeItem(TIMER_KEY)
  } catch {
    /* 무시 */
  }
}
const elapsed = (s: TimerState | null, now = Date.now()) =>
  s ? s.accumulated + (s.runningSince ? Math.floor((now - s.runningSince) / 1000) : 0) : 0

function clock(sec: number) {
  const p = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(sec / 3600)
  return `${h > 0 ? `${h}:` : ''}${p(Math.floor((sec % 3600) / 60))}:${p(sec % 60)}`
}

export function StudyStart({ todaySec, preview, onSaved }: { todaySec: number; preview: boolean; onSaved: () => void }) {
  const [st, setSt] = useState<TimerState | null>(load)
  const [now, setNow] = useState(Date.now())
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const stRef = useRef(st)
  stRef.current = st
  const running = !!st?.runningSince

  // 1초마다 시계 갱신
  useEffect(() => {
    if (!st) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [st])

  // 켜져 있는 동안 30초마다 온라인 독서실에 '공부 중' 알리기
  useEffect(() => {
    if (!running || preview) return
    const ping = () => {
      const s = stRef.current
      if (s?.runningSince) api.presencePing(true, s.startedAt).catch(() => {})
    }
    ping()
    const t = setInterval(ping, 30000)
    return () => clearInterval(t)
  }, [running, preview])

  function update(s: TimerState | null) {
    save(s)
    setSt(s)
    setNow(Date.now())
  }

  function start() {
    setMsg('')
    update(st ? { ...st, runningSince: Date.now() } : { startedAt: new Date().toISOString(), runningSince: Date.now(), accumulated: 0, mode: 'stopwatch' })
  }

  function pause() {
    if (!st) return
    update({ ...st, accumulated: elapsed(st), runningSince: null })
    if (!preview) api.presencePing(false).catch(() => {})
  }

  async function finish() {
    const cur = stRef.current
    if (!cur || busy) return
    const sec = elapsed(cur)
    setBusy(true)
    try {
      if (preview) setMsg('미리보기라 기록되지 않아요')
      else if (sec >= 60) {
        await api.saveTimer(cur.startedAt, sec, 'timer')
        setMsg(`${hm(sec)} 기록했어요`)
      } else setMsg('1분 미만은 기록하지 않아요')
      update(null)
      if (!preview) api.presencePing(false).catch(() => {})
      onSaved()
    } catch (e) {
      setMsg(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  // 공부 타이머 카드 하나: 왼쪽은 타이머 화면으로 가는 링크, 오른쪽 빈자리에 공부 시작 버튼
  const timerMode = st?.mode === 'timer'
  const sub = msg || (!st ? `오늘 ${hm(todaySec)} · 스톱워치 · 타이머` : timerMode ? '타이머 사용 중 · 눌러서 보기' : running ? '공부 중 · 기록되고 있어요' : '잠시 멈춤')
  return (
    <div className={`timer-card ${st && !timerMode ? (running ? 'on' : 'paused') : ''}`}>
      <Link to="/s/timer" className="grow timer-card-link">
        <span className="bold" style={{ display: 'block' }}>공부 타이머</span>
        <span className="tiny muted" style={{ display: 'block' }}>{sub}</span>
      </Link>
      {timerMode ? (
        <Link to="/s/timer" className="ss-clock">{clock(Math.max(0, (st!.target ?? 0) - elapsed(st, now)))}</Link>
      ) : !st ? (
        <button className="ss-btn primary" onClick={start}>
          <svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 1.8v10.4L12 7z" fill="currentColor" /></svg>
          공부 시작
        </button>
      ) : (
        <div className="ss-run" role="group" aria-label="공부 시간 기록">
          <span className="ss-clock" aria-live="off">{clock(elapsed(st, now))}</span>
          <span className="row" style={{ gap: 6 }}>
            {running ? <button className="ss-btn" onClick={pause}>멈춤</button> : <button className="ss-btn primary" onClick={start}>다시 시작</button>}
            <button className="ss-btn" onClick={finish} disabled={busy}>끝내기</button>
          </span>
        </div>
      )}
    </div>
  )
}
