import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api'
import type { ClassRow, ClassWordSession, Enrollment, WordScheduleRow } from '../lib/types'
import { Icon } from '../components/ui'
import { addDays, errMsg, kstDate, monthRange, classLabel } from '../lib/util'
import { shiftMonth } from './StudentCalendar'
import { WT_MAX_ATTEMPTS, WT_PASS, points, passed } from '../lib/wordTest'

const DOW = ['일', '월', '화', '수', '목', '금', '토']

/** 반 화면 '단어' 탭: 월별 단어 스케줄표 + 날짜별 단어 테스트 결과 */
export default function WordSchedulePanel({ cls, active, toast }: { cls: ClassRow; active: Enrollment[]; toast: (m: string) => void }) {
  const today = kstDate()
  const [ym, setYm] = useState(today.slice(0, 7))
  const [rows, setRows] = useState<WordScheduleRow[]>([])
  const [sessions, setSessions] = useState<ClassWordSession[]>([])
  const [sel, setSel] = useState(today)
  const [editing, setEditing] = useState(false)
  const [classes, setClasses] = useState<ClassRow[]>([])
  const [also, setAlso] = useState<string[]>([])
  const [fill, setFill] = useState({ from: today, startDay: 1, dows: [1, 2, 3, 4, 5] })
  const [err, setErr] = useState('')
  const r = monthRange(ym)

  const load = useCallback(async () => {
    try {
      const [w, s] = await Promise.all([
        api.listWordSchedule(cls.id, r.from, r.to),
        api.classWordSessions(cls.id, new Date(Date.parse(`${r.from}T00:00:00+09:00`) - 31 * 86400000).toISOString()),
      ])
      setRows(w)
      setSessions(s)
    } catch (e) {
      setErr(errMsg(e))
    }
  }, [cls.id, r.from, r.to])
  useEffect(() => {
    load()
  }, [load])
  useEffect(() => {
    api.listClasses().then((c) => setClasses(c.filter((x) => x.id !== cls.id))).catch(() => {})
  }, [cls.id])

  const dayOf = useMemo(() => new Map(rows.map((x) => [x.date, x.day])), [rows])
  const cells: (string | null)[] = [...Array(r.firstDow).fill(null), ...Array.from({ length: r.days }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`)]
  const [yy, mm] = ym.split('-').map(Number)
  const targets = [cls.id, ...also]

  async function save(list: { date: string; day: number | null }[], msg: string) {
    try {
      await api.setWordSchedule(targets, list)
      toast(also.length ? `${msg} (${targets.length}개 반)` : msg)
      load()
    } catch (e) {
      setErr(errMsg(e))
    }
  }

  function editDate(d: string) {
    const cur = dayOf.get(d)
    const v = window.prompt(`${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일에 할 Day 번호 (비우면 지워요)`, cur ? String(cur) : '')
    if (v === null) return
    const n = Number(v.trim())
    save([{ date: d, day: v.trim() && n >= 1 && n <= 60 ? Math.round(n) : null }], v.trim() ? `${Number(d.slice(8))}일 = Day ${n}` : '지웠어요')
  }

  function autoFill() {
    const list: { date: string; day: number }[] = []
    let day = fill.startDay
    for (let d = fill.from; d <= r.to && day <= 60; d = addDays(d, 1)) {
      if (!fill.dows.includes(new Date(`${d}T12:00:00Z`).getUTCDay())) continue
      list.push({ date: d, day: day++ })
    }
    if (!list.length) return setErr('채울 날짜가 없어요. 시작 날짜와 요일을 확인해 주세요.')
    save(list, `${mm}월 스케줄 ${list.length}일을 채웠어요`)
  }

  function clearMonth() {
    save(rows.map((x) => ({ date: x.date, day: null })), `${mm}월 스케줄을 비웠어요`)
  }

  // 날짜별 결과: 그날의 Day를 학생마다 (응시 횟수, 최고 점수, 통과)
  const selDay = dayOf.get(sel)
  const result = (sid: string) => {
    const mine = sessions.filter((s) => s.student_id === sid && s.day === selDay)
    return { n: mine.length, best: mine.length ? Math.max(...mine.map(points)) : null, ok: mine.some(passed) }
  }
  const passCount = selDay ? active.filter((e) => result(e.student_id).ok).length : 0
  const selLabel = new Date(`${sel}T12:00:00+09:00`).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short', timeZone: 'Asia/Seoul' })

  return (
    <div className="two-col">
      <section className="card stack">
        <div className="between">
          <button className="icon-btn" aria-label="이전 달" onClick={() => setYm(shiftMonth(ym, -1))}>{Icon.back(20)}</button>
          <b>{yy}년 {mm}월 단어 스케줄 · {rows.length}일</b>
          <button className="icon-btn" aria-label="다음 달" onClick={() => setYm(shiftMonth(ym, 1))}>{Icon.next(20)}</button>
        </div>
        <div className="between" style={{ flexWrap: 'wrap', gap: 8 }}>
          <span className="small muted">{editing ? '날짜를 눌러 Day 번호를 넣거나 지워요' : '날짜를 누르면 그날 단어 테스트 결과를 봐요'}</span>
          <button className={`btn sm ${editing ? 'primary' : ''}`} onClick={() => setEditing(!editing)}>{editing ? '편집 끝내기' : '스케줄 편집'}</button>
        </div>
        {editing && (
          <div className="card tight stack" style={{ gap: 8, background: 'var(--class-day)' }}>
            <span className="small bold">한 번에 채우기</span>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input type="date" className="input" style={{ width: 160 }} value={fill.from} onChange={(e) => e.target.value && setFill({ ...fill, from: e.target.value })} aria-label="시작 날짜" />
              <span className="small">부터 Day</span>
              <input type="number" className="input" style={{ width: 80 }} min={1} max={60} value={fill.startDay} onChange={(e) => setFill({ ...fill, startDay: Math.max(1, Math.min(60, Number(e.target.value) || 1)) })} aria-label="시작 Day" />
              <span className="small">부터 차례로</span>
            </div>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              {DOW.map((d, i) => (
                <button key={d} className={`btn sm ${fill.dows.includes(i) ? 'primary' : ''}`} style={{ minWidth: 40 }} aria-pressed={fill.dows.includes(i)}
                  onClick={() => setFill({ ...fill, dows: fill.dows.includes(i) ? fill.dows.filter((x) => x !== i) : [...fill.dows, i].sort() })}>{d}</button>
              ))}
            </div>
            {classes.length > 0 && (
              <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <span className="small">같이 적용할 반</span>
                {classes.map((c) => {
                  const on = also.includes(c.id)
                  return <button key={c.id} className={`btn sm ${on ? 'primary' : ''}`} aria-pressed={on} onClick={() => setAlso(on ? also.filter((x) => x !== c.id) : [...also, c.id])}>{on ? '✓ ' : ''}{classLabel(c)}</button>
                })}
              </div>
            )}
            <div className="row" style={{ gap: 6 }}>
              <button className="btn sm primary" disabled={!fill.dows.length} onClick={autoFill}>{mm}월에 채우기</button>
              <button className="btn sm ghost" disabled={!rows.length} onClick={clearMonth}>{mm}월 비우기</button>
            </div>
            <span className="tiny muted">공휴일은 채운 뒤 날짜를 눌러 지워 주세요. 학생 ‘학습 캘린더’에 이 스케줄표가 보여요.</span>
          </div>
        )}
        <div className="cal ws-cal">
          {DOW.map((d, i) => <div key={d} className={`cal-dow ${i === 0 ? 'sun' : ''}`}>{d}</div>)}
          {cells.map((d, i) => {
            if (!d) return <div key={`e${i}`} />
            const day = dayOf.get(d)
            return (
              <button key={d} className={`cal-day ${!editing && d === sel ? 'sel' : ''} ${d === today ? 'today' : ''}`}
                aria-label={`${Number(d.slice(8))}일${day ? `, Day ${day}` : ''}`}
                onClick={() => (editing ? editDate(d) : setSel(d))}>
                <span className="n">{Number(d.slice(8))}</span>
                <span className="m">{day ? `D${day}` : ''}</span>
              </button>
            )
          })}
        </div>
        {err && <div className="error">{err}</div>}
      </section>

      <section className="card stack">
        <div className="between">
          <b>{selLabel} {selDay ? `· Day ${selDay}` : ''}</b>
          {selDay && <span className="small muted">통과 {passCount}/{active.length}명</span>}
        </div>
        {!selDay && <div className="tiny muted">이 날은 스케줄이 없어요.</div>}
        <div className="tiny muted">60문제 · 문제당 5초 · {WT_MAX_ATTEMPTS}번까지 · {WT_PASS}점 이상 통과. 학생이 응시할 때마다 알림(🔔)이 와요.</div>
        {selDay && active.length === 0 && <div className="empty">재원생이 없어요.</div>}
        {selDay && active.map((e) => {
          const x = result(e.student_id)
          return (
            <div key={e.id} className="between plan-item">
              <b className="grow">{e.student?.name}</b>
              <span className="tiny muted">{x.n}/{WT_MAX_ATTEMPTS}회</span>
              {x.ok ? <span className="chip green">통과 {x.best}점</span>
                : x.n >= WT_MAX_ATTEMPTS ? <span className="chip red">미통과 {x.best}점</span>
                : x.n ? <span className="chip orange">{x.best}점</span>
                : <span className="chip">{sel <= today ? '미응시' : '-'}</span>}
            </div>
          )
        })}
      </section>
    </div>
  )
}
