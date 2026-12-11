import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api'
import type { ClassAttendance, ClassRow, Enrollment } from '../lib/types'
import { Icon } from '../components/ui'
import { errMsg, kstDate, monthRange } from '../lib/util'
import { shiftMonth } from './StudentCalendar'
import ClassSheetsTeacher from './ClassSheetsTeacher'

const DOW = ['일', '월', '화', '수', '목', '금', '토']

/** 반 화면: 이번 달 수업 날짜 정하기 + 날짜별 수업 출석 */
export default function ClassDaysPanel({ cls, active, toast }: { cls: ClassRow; active: Enrollment[]; toast: (m: string) => void }) {
  const today = kstDate()
  const [ym, setYm] = useState(today.slice(0, 7))
  const [days, setDays] = useState<string[]>([])
  const [att, setAtt] = useState<ClassAttendance[]>([])
  const [sel, setSel] = useState(today)
  const [editing, setEditing] = useState(false)
  const [dows, setDows] = useState<number[]>([])
  const [err, setErr] = useState('')
  const r = monthRange(ym)

  const load = useCallback(async () => {
    try {
      const [d, a] = await Promise.all([api.listClassDays(cls.id, r.from, r.to), api.listClassAttendance(cls.id, r.from, r.to)])
      setDays(d)
      setAtt(a)
      // 처음엔 지난 달 요일을 보고 '요일로 채우기'를 미리 골라 둬요
      if (!d.length && !dows.length) {
        const prev = monthRange(shiftMonth(ym, -1))
        const pd = await api.listClassDays(cls.id, prev.from, prev.to)
        setDows([...new Set(pd.map((x) => new Date(`${x}T12:00:00Z`).getUTCDay()))].sort())
      }
    } catch (e) {
      setErr(errMsg(e))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cls.id, r.from, r.to])
  useEffect(() => {
    load()
  }, [load])

  const daySet = useMemo(() => new Set(days), [days])
  const cells: (string | null)[] = [...Array(r.firstDow).fill(null), ...Array.from({ length: r.days }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`)]
  const [yy, mm] = ym.split('-').map(Number)
  const count = (d: string) => att.filter((a) => a.date === d && active.some((e) => e.student_id === a.student_id)).length

  async function toggleDay(d: string) {
    const on = !daySet.has(d)
    setDays(on ? [...days, d].sort() : days.filter((x) => x !== d))
    try {
      await api.setClassDays(cls.id, on ? [d] : [], on ? [] : [d])
    } catch (e) {
      setErr(errMsg(e))
      load()
    }
  }

  async function fillByDow() {
    const add = cells.filter((d): d is string => !!d && dows.includes(new Date(`${d}T12:00:00Z`).getUTCDay()) && !daySet.has(d))
    try {
      await api.setClassDays(cls.id, add, [])
      setDays([...days, ...add].sort())
      toast(`${mm}월 수업 날짜 ${add.length}일을 넣었어요`)
    } catch (e) {
      setErr(errMsg(e))
    }
  }

  async function clearMonth() {
    try {
      await api.setClassDays(cls.id, [], days)
      setDays([])
      toast(`${mm}월 수업 날짜를 비웠어요`)
    } catch (e) {
      setErr(errMsg(e))
    }
  }

  async function mark(sid: string, on: boolean) {
    try {
      await api.setClassAttendance(cls.id, sid, sel, on)
      setAtt(on ? [...att, { student_id: sid, class_id: cls.id, date: sel, by_teacher: true }] : att.filter((a) => !(a.student_id === sid && a.date === sel)))
    } catch (e) {
      setErr(errMsg(e))
    }
  }

  const selLabel = new Date(`${sel}T12:00:00+09:00`).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short', timeZone: 'Asia/Seoul' })
  const monthDays = days.length

  return (
    <div className="two-col">
      <section className="card stack">
        <div className="between">
          <button className="icon-btn" aria-label="이전 달" onClick={() => setYm(shiftMonth(ym, -1))}>{Icon.back(20)}</button>
          <b>{yy}년 {mm}월 · 수업 {monthDays}일</b>
          <button className="icon-btn" aria-label="다음 달" onClick={() => setYm(shiftMonth(ym, 1))}>{Icon.next(20)}</button>
        </div>
        <div className="between" style={{ flexWrap: 'wrap', gap: 8 }}>
          <span className="small muted">{editing ? '날짜를 눌러 수업 날을 넣고 빼요' : '날짜를 누르면 그날 수업 출석을 볼 수 있어요'}</span>
          <button className={`btn sm ${editing ? 'primary' : ''}`} onClick={() => setEditing(!editing)}>{editing ? '편집 끝내기' : '수업 날짜 편집'}</button>
        </div>
        {editing && (
          <div className="card tight stack" style={{ gap: 8, background: 'var(--class-day)' }}>
            <span className="small bold">요일로 한 번에 채우기</span>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              {DOW.map((d, i) => (
                <button key={d} className={`btn sm ${dows.includes(i) ? 'primary' : ''}`} style={{ minWidth: 40 }} aria-pressed={dows.includes(i)}
                  onClick={() => setDows(dows.includes(i) ? dows.filter((x) => x !== i) : [...dows, i].sort())}>{d}</button>
              ))}
            </div>
            <div className="row" style={{ gap: 6 }}>
              <button className="btn sm primary" disabled={!dows.length} onClick={fillByDow}>{mm}월에 채우기</button>
              <button className="btn sm ghost" disabled={!days.length} onClick={clearMonth}>{mm}월 비우기</button>
            </div>
            <span className="tiny muted">공휴일·휴강일은 채운 뒤 달력에서 눌러 빼 주세요.</span>
          </div>
        )}
        <div className="cal">
          {DOW.map((d, i) => <div key={d} className={`cal-dow ${i === 0 ? 'sun' : ''}`}>{d}</div>)}
          {cells.map((d, i) => {
            if (!d) return <div key={`e${i}`} />
            const n = count(d)
            return (
              <button key={d}
                className={`cal-day ${daySet.has(d) ? 'cday' : ''} ${!editing && d === sel ? 'sel' : ''} ${d === today ? 'today' : ''}`}
                aria-label={`${Number(d.slice(8))}일${daySet.has(d) ? ', 수업 날' : ''}${n ? `, 수업 출석 ${n}명` : ''}`}
                aria-pressed={editing ? daySet.has(d) : undefined}
                onClick={() => (editing ? toggleDay(d) : setSel(d))}>
                <span className="n">{Number(d.slice(8))}</span>
                <span className="m" style={{ color: 'var(--att-class)' }}>{n ? `${n}명` : ''}</span>
              </button>
            )
          })}
        </div>
        <div className="row tiny muted" style={{ gap: 12, flexWrap: 'wrap' }}>
          <span className="row" style={{ gap: 4 }}><span className="legend day" /> 수업 있는 날 (학생 캘린더에도 바탕색으로 보여요)</span>
          <span style={{ color: 'var(--att-class)' }}>숫자 = 수업 출석한 학생</span>
        </div>
        {err && <div className="error">{err}</div>}
      </section>

      <div className="stack">
      <section className="card stack">
        <div className="between">
          <b>{selLabel} 수업 출석</b>
          <span className="small muted">{count(sel)}/{active.length}명</span>
        </div>
        {!daySet.has(sel) && days.length > 0 && <div className="tiny muted">이 날은 수업 날이 아니라 학생 화면에 수업 출석 버튼이 회색(누를 수 없음)으로 떠요.</div>}
        {days.length === 0 && <div className="tiny muted">수업 날짜를 아직 안 정하면 학생은 아무 날이나 수업 출석을 누를 수 있어요.</div>}
        {active.length === 0 && <div className="empty">재원생이 없어요.</div>}
        {active.map((e) => {
          const a = att.find((x) => x.student_id === e.student_id && x.date === sel)
          const monthN = new Set(att.filter((x) => x.student_id === e.student_id && daySet.has(x.date)).map((x) => x.date)).size
          return (
            <div key={e.id} className="between plan-item">
              <span className="grow">
                <b>{e.student?.name}</b>
                <span className="tiny muted"> · {mm}월 {monthN}/{monthDays}회</span>
              </span>
              {a ? <span className="chip catt-solid">{a.by_teacher ? '출석 (선생님 체크)' : '출석'}</span> : <span className="chip">{sel <= today ? '결석' : '-'}</span>}
              <button className="btn sm ghost" onClick={() => mark(e.student_id, !a)}>{a ? '취소' : '출석 체크'}</button>
            </div>
          )
        })}
      </section>
      <ClassSheetsTeacher cls={cls} active={active} date={sel} label={selLabel} toast={toast} />
      </div>
    </div>
  )
}
