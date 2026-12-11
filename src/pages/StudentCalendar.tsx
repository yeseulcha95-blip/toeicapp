import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import type { Attempt, ClassAttendance, ClassDay, PlannerItem, StudySession, TimerLog } from '../lib/types'
import { BackButton, Icon } from '../components/ui'
import { addDays, errMsg, hm, kstDate, monthRange, streak } from '../lib/util'
import type { WordScheduleRow } from '../lib/types'
import { wordTestState } from '../lib/wordTest'

const DOW = ['일', '월', '화', '수', '목', '금', '토']

export function shiftMonth(ym: string, n: number) {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  return d.toISOString().slice(0, 7)
}

/** 출석·공부 시간·플래너를 한 달 달력으로 보여주고, 날짜를 누르면 그날 기록과 할 일을 보여줘요. */
export default function StudentCalendar() {
  const today = kstDate()
  const preview = useSession().user?.role === 'teacher'
  const [ym, setYm] = useState(today.slice(0, 7))
  const [sel, setSel] = useState(today)
  const [att, setAtt] = useState<string[]>([])
  const [catt, setCatt] = useState<ClassAttendance[]>([])
  const [cdays, setCdays] = useState<ClassDay[]>([])
  const [timer, setTimer] = useState<TimerLog[]>([])
  const [plan, setPlan] = useState<PlannerItem[]>([])
  const [sessions, setSessions] = useState<StudySession[]>([])
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const [ws, setWs] = useState<WordScheduleRow[]>([])
  const [since, setSince] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const r = monthRange(ym)

  const load = useCallback(async () => {
    try {
      const [a, t, p, s, at, ca, cd] = await Promise.all([
        api.myAttendance(), api.myTimerLogs(r.from, r.to), api.myPlanner(r.from, r.to), api.mySessions(), api.myAttempts(),
        api.myClassAttendance().catch(() => []), api.myClassDays().catch(() => []),
      ])
      setAtt(a)
      setCatt(ca)
      setCdays(cd)
      setTimer(t)
      setPlan(p)
      setSessions(s)
      setAttempts(at)
      api.myWordSchedule().then(setWs).catch(() => {})
      api.wordTestSince().then(setSince).catch(() => {})
    } catch (e) {
      setErr(errMsg(e))
    }
  }, [r.from, r.to])

  useEffect(() => {
    load()
  }, [load])

  const attSet = useMemo(() => new Set(att), [att])
  const cattSet = useMemo(() => new Set(catt.map((x) => x.date)), [catt])
  const daySet = useMemo(() => new Set(cdays.map((x) => x.date)), [cdays])
  const secByDay = useMemo(() => {
    const m = new Map<string, number>()
    for (const t of timer) m.set(t.date, (m.get(t.date) ?? 0) + t.seconds)
    return m
  }, [timer])
  const planByDay = useMemo(() => {
    const m = new Map<string, PlannerItem[]>()
    for (const p of plan) m.set(p.date, [...(m.get(p.date) ?? []), p])
    return m
  }, [plan])

  const inMonth = (d: string) => d >= r.from && d <= r.to
  // 단어 스케줄표: 날짜 → Day (여러 반이면 첫 번째 반)
  const dayByDate = useMemo(() => {
    const m = new Map<string, number>()
    for (const x of ws) if (!m.has(x.date)) m.set(x.date, x.day)
    return m
  }, [ws])
  const monthSchedule = [...dayByDate.entries()].filter(([d]) => inMonth(d)).sort((a, b) => a[0].localeCompare(b[0]))
  const monthAtt = att.filter(inMonth).length
  const monthClassDays = [...daySet].filter(inMonth)
  const monthClassAtt = [...cattSet].filter(inMonth).length
  const monthSec = timer.reduce((s, t) => s + t.seconds, 0)
  const planDone = plan.filter((p) => p.done).length
  const selPlan = planByDay.get(sel) ?? []
  const selSessions = sessions.filter((s) => s.created_at && kstDate(s.created_at) === sel)
  const selAttempts = attempts.filter((a) => kstDate(a.submitted_at) === sel)

  async function add() {
    if (preview) return setErr('미리보기에서는 할 일이 저장되지 않아요.')
    if (!text.trim()) return
    setBusy(true)
    setErr('')
    try {
      const it = await api.addPlanner(sel, text)
      setPlan((p) => [...p, it])
      setText('')
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  async function toggle(it: PlannerItem) {
    const done = !it.done
    setPlan((p) => p.map((x) => (x.id === it.id ? { ...x, done } : x)))
    try {
      await api.updatePlanner(it.id, { done })
    } catch (e) {
      setErr(errMsg(e))
      load()
    }
  }

  async function remove(it: PlannerItem) {
    setPlan((p) => p.filter((x) => x.id !== it.id))
    try {
      await api.deletePlanner(it.id)
    } catch (e) {
      setErr(errMsg(e))
      load()
    }
  }

  const cells: (string | null)[] = [...Array(r.firstDow).fill(null), ...Array.from({ length: r.days }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`)]
  const [yy, mm] = ym.split('-').map(Number)
  const selLabel = new Date(`${sel}T12:00:00+09:00`).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short', timeZone: 'Asia/Seoul' })

  return (
    <div className="mobile">
      <div className="row">
        <BackButton to="/s" />
        <h1 style={{ fontSize: 18, fontWeight: 800 }}>학습 캘린더</h1>
      </div>

      {err && <div className="error">{err}</div>}

      <div className="mini-stats four">
        <div className="stat"><span className="tiny muted">연속 토익공부</span><b style={{ color: 'var(--att-app)' }}>{streak(att, today)}일</b></div>
        <div className="stat"><span className="tiny muted">이번 달 앱 출석</span><b>{monthAtt}일</b></div>
        <div className="stat"><span className="tiny muted">수업 출석</span><b style={{ color: 'var(--class-att-ink)' }}>{monthClassAtt}{monthClassDays.length ? `/${monthClassDays.length}` : ''}일</b></div>
        <div className="stat"><span className="tiny muted">공부 시간</span><b>{hm(monthSec)}</b></div>
      </div>

      <div className="card" style={{ padding: 14 }}>
        <div className="between" style={{ marginBottom: 10 }}>
          <button className="icon-btn" aria-label="이전 달" onClick={() => setYm(shiftMonth(ym, -1))}>{Icon.back(20)}</button>
          <b>{yy}년 {mm}월</b>
          <button className="icon-btn" aria-label="다음 달" onClick={() => setYm(shiftMonth(ym, 1))}>{Icon.next(20)}</button>
        </div>
        <div className="cal">
          {DOW.map((d, i) => <div key={d} className={`cal-dow ${i === 0 ? 'sun' : ''}`}>{d}</div>)}
          {cells.map((d, i) => {
            if (!d) return <div key={`e${i}`} />
            const sec = secByDay.get(d) ?? 0
            const items = planByDay.get(d) ?? []
            const allDone = items.length > 0 && items.every((x) => x.done)
            return (
              <button
                key={d}
                className={`cal-day ${d === sel ? 'sel' : ''} ${d === today ? 'today' : ''} ${attSet.has(d) ? 'att' : ''} ${cattSet.has(d) ? 'catt' : ''} ${daySet.has(d) ? 'cday' : ''}`}
                onClick={() => setSel(d)}
                aria-label={`${Number(d.slice(8))}일${daySet.has(d) ? ', 수업 날' : ''}${attSet.has(d) ? ', 앱 출석' : ''}${cattSet.has(d) ? ', 수업 출석' : ''}${sec ? `, 공부 ${hm(sec)}` : ''}`}
              >
                <span className="n">{Number(d.slice(8))}</span>
                <span className="m">{sec ? `${Math.round(sec / 60)}분` : ''}</span>
                {dayByDate.has(d) && <span className="tiny" style={{ fontSize: 9, color: 'var(--indigo)', fontWeight: 700, lineHeight: 1 }}>D{dayByDate.get(d)}</span>}
                {items.length > 0 && <span className={`p ${allDone ? 'done' : ''}`} />}
              </button>
            )
          })}
        </div>
        <div className="row tiny muted" style={{ gap: 12, marginTop: 10, flexWrap: 'wrap' }}>
          <span className="row" style={{ gap: 4 }}><span className="legend app" /> 앱 출석</span>
          <span className="row" style={{ gap: 4 }}><span className="legend cls" /> 수업 출석</span>
          <span className="row" style={{ gap: 4 }}><span className="legend day" /> 수업 있는 날</span>
          <span className="row" style={{ gap: 4 }}><span className="legend plan" /> 할 일 있음</span>
          <span className="row" style={{ gap: 4 }}><span className="legend plan done" /> 할 일 완료</span>
          <span>숫자 = 공부 시간 (자동 + 타이머)</span>
        </div>
      </div>

      <div className="card stack">
        <div className="between">
          <b>{selLabel}</b>
          <span className="row" style={{ gap: 4 }}>
            {daySet.has(sel) && <span className="chip orange">수업 날</span>}
            {attSet.has(sel) ? <span className="chip app-chip">앱 출석</span> : <span className="chip">앱 미출석</span>}
            {cattSet.has(sel) && <span className="chip catt-solid">수업 출석</span>}
          </span>
        </div>
        <div className="small muted" style={{ lineHeight: 1.6 }}>
          공부 시간 {hm(secByDay.get(sel) ?? 0)}
          {(() => {
            const day = timer.filter((t) => t.date === sel)
            const auto = day.filter((t) => t.source === 'auto').reduce((s, t) => s + t.seconds, 0)
            return auto > 0 ? ` (자동 ${hm(auto)} · 타이머 ${hm(day.reduce((s, t) => s + t.seconds, 0) - auto)})` : ''
          })()}
          {selSessions.length > 0 && ` · 리콜 ${selSessions.filter((s) => s.mode === 'recall').length}회 · Day 테스트 ${selSessions.filter((s) => s.mode === 'test').length}회`}
          {selAttempts.length > 0 && ` · 선생님 테스트 ${selAttempts.length}회`}
        </div>

        <div className="bold small" style={{ marginTop: 4 }}>할 일 {selPlan.length > 0 && <span className="muted">({selPlan.filter((x) => x.done).length}/{selPlan.length})</span>}</div>
        {selPlan.length === 0 && <div className="tiny muted">아직 할 일이 없어요. 아래에 적어 보세요.</div>}
        {selPlan.map((it) => (
          <div key={it.id} className="plan-item">
            <label className="check grow" style={{ alignItems: 'center' }}>
              <input type="checkbox" checked={it.done} onChange={() => toggle(it)} />
              <span style={{ textDecoration: it.done ? 'line-through' : 'none', color: it.done ? 'var(--muted)' : 'var(--ink)' }}>{it.text}</span>
            </label>
            <button className="icon-btn" aria-label={`${it.text} 지우기`} onClick={() => remove(it)}>{Icon.close(18)}</button>
          </div>
        ))}
        <form className="row" onSubmit={(e) => { e.preventDefault(); add() }}>
          <input className="input grow" placeholder="예: Day 3 암기카드" value={text} maxLength={200} onChange={(e) => setText(e.target.value)} aria-label="할 일" />
          <button className="btn primary" disabled={busy || !text.trim()}>추가</button>
        </form>
        {sel < today && <div className="tiny muted">지난 날짜에도 기록을 남길 수 있어요.</div>}
        {sel === today && (
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn sm" onClick={() => setSel(addDays(today, 1))}>내일 계획 세우기</button>
            <Link to="/s/timer" className="btn sm">공부 타이머</Link>
          </div>
        )}
      </div>

      {monthSchedule.length > 0 && (
        <div className="card stack">
          <div className="between">
            <b>{mm}월 단어 스케줄</b>
            <span className="tiny muted">단어 테스트 매일 필수 · 90점 통과</span>
          </div>
          <table className="ws-table">
            <thead><tr><th>날짜</th><th>Day</th><th>단어 테스트</th></tr></thead>
            <tbody>
              {monthSchedule.map(([d, day]) => {
                const stt = wordTestState(sessions, day, since)
                const late = d < today
                const label = stt.passed ? `통과 ${stt.best}점` : stt.used ? `${stt.best}점 · ${stt.used}/3회` : d > today ? '-' : late ? '미응시' : '오늘'
                return (
                  <tr key={d} style={d === today ? { background: '#f2f4ff' } : undefined}>
                    <td>{Number(d.slice(5, 7))}/{Number(d.slice(8))} ({DOW[new Date(`${d}T12:00:00Z`).getUTCDay()]})</td>
                    <td><Link to={`/s/day/${day}`}>Day {day}</Link></td>
                    <td style={{ color: stt.passed ? 'var(--ok)' : stt.used || (late && d <= today) ? 'var(--orange)' : 'var(--muted)', fontWeight: 600 }}>{label}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <span className="tiny muted">선생님이 매달 올려 주는 스케줄이에요.</span>
        </div>
      )}

      <div className="tiny muted center">이번 달 할 일 {planDone}/{plan.length} 완료</div>
    </div>
  )
}
