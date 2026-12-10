import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import type { ClassRow, Enrollment, Profile } from '../lib/types'
import { Icon, Modal, useToast } from '../components/ui'
import { TeacherHeader } from './TeacherHome'
import { addDays, errMsg, formatPhone, kstDate, monthRange, shortDate, classLabel } from '../lib/util'

interface Row {
  student: Profile
  enrolls: Enrollment[]
  /** 지금 재원 중인 반 */
  active: Enrollment[]
  pending: Enrollment[]
  firstJoined: string | null
  /** 이 달 처음 등록 */
  isNew: boolean
  /** 이 달에 퇴원해서 지금은 어느 반에도 없음 */
  leftOnly: boolean
}

const monthLabel = (ym: string) => `${ym.slice(0, 4)}년 ${Number(ym.slice(5, 7))}월`

/** 반에 상관없이 학생 전체를 한 목록으로 보고, 여러 반에 한 번에 배정 */
export default function TeacherStudents() {
  const toast = useToast()
  const [classes, setClasses] = useState<ClassRow[]>([])
  const [all, setAll] = useState<Enrollment[] | null>(null)
  const [err, setErr] = useState('')
  const thisMonth = kstDate().slice(0, 7)
  const [month, setMonth] = useState<string>(thisMonth) // 'now' = 지금 재원생 전체
  const [classFilter, setClassFilter] = useState<string>('all') // all | none | class id
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [modal, setModal] = useState<null | 'assign' | 'remove'>(null)

  const load = useCallback(async () => {
    try {
      const [c, e] = await Promise.all([api.listClasses(), api.listTeacherEnrollments()])
      setClasses(c)
      setAll(e)
    } catch (x) {
      setErr(errMsg(x))
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  // 고를 수 있는 달: 처음 등록한 달 ~ 이번 달
  const months = useMemo(() => {
    const first = (all ?? []).map((e) => e.joined_at ?? e.requested_at).filter(Boolean).sort()[0]
    const start = first ? kstDate(first).slice(0, 7) : thisMonth
    const out: string[] = []
    for (let m = thisMonth; m >= start && out.length < 36; m = addDays(`${m}-01`, -1).slice(0, 7)) out.push(m)
    return out
  }, [all, thisMonth])

  const rows = useMemo<Row[]>(() => {
    if (!all) return []
    const range = month === 'now' ? null : monthRange(month)
    const by = new Map<string, Enrollment[]>()
    for (const e of all) {
      if (e.status === 'rejected' || !e.student) continue
      by.set(e.student_id, [...(by.get(e.student_id) ?? []), e])
    }
    const out: Row[] = []
    for (const enrolls of by.values()) {
      const student = enrolls[0].student!
      const active = enrolls.filter((e) => e.status === 'active')
      const pending = enrolls.filter((e) => e.status === 'pending')
      const joins = enrolls.map((e) => e.joined_at).filter((x): x is string => !!x).sort()
      const firstJoined = joins[0] ?? null
      let inMonth: boolean
      if (!range) inMonth = active.length > 0 || pending.length > 0
      else
        inMonth = enrolls.some((e) => {
          if (e.status === 'pending') return kstDate(e.requested_at) <= range.to
          if (!e.joined_at) return false
          return kstDate(e.joined_at) <= range.to && (!e.left_at || kstDate(e.left_at) >= range.from)
        })
      if (!inMonth) continue
      out.push({
        student, enrolls, active, pending, firstJoined,
        isNew: !!range && !!firstJoined && kstDate(firstJoined).slice(0, 7) === month,
        leftOnly: active.length === 0 && pending.length === 0,
      })
    }
    return out.sort((a, b) => a.student.name.localeCompare(b.student.name, 'ko'))
  }, [all, month])

  const shown = rows.filter((r) => {
    if (q.trim() && !r.student.name.includes(q.trim()) && !(r.student.username ?? '').includes(q.trim())) return false
    if (classFilter === 'none') return r.active.length === 0
    if (classFilter !== 'all') return r.active.some((e) => e.class_id === classFilter)
    return true
  })
  const selRows = rows.filter((r) => sel.has(r.student.id))
  const allShownSelected = shown.length > 0 && shown.every((r) => sel.has(r.student.id))
  const className = (id: string) => classLabel(classes.find((c) => c.id === id))

  function toggle(id: string, on: boolean) {
    const s = new Set(sel)
    if (on) s.add(id)
    else s.delete(id)
    setSel(s)
  }

  return (
    <>
      <TeacherHeader />
      <main className="wide">
        <div className="between" style={{ alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <div className="small muted">반에 상관없이 학생 전체를 한눈에 보고, 여러 반에 한 번에 배정해요.</div>
            <h1 style={{ fontSize: 26, fontWeight: 800, marginTop: 4 }}>전체 학생</h1>
          </div>
          <div className="row">
            <select className="input" style={{ width: 210, height: 44 }} aria-label="달" value={month} onChange={(e) => { setMonth(e.target.value); setSel(new Set()) }}>
              {months.map((m) => <option key={m} value={m}>{monthLabel(m)} 재원생</option>)}
              <option value="now">지금 재원생 전체</option>
            </select>
          </div>
        </div>
        {err && <div className="error">{err}</div>}

        <div className="report-stats" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
          <div className="stat"><span className="tiny muted">{month === 'now' ? '지금 재원생' : `${monthLabel(month)} 재원생`}</span><b>{rows.length}명</b><span className="tiny muted">반 상관없이 한 명씩</span></div>
          {month !== 'now' && <div className="stat"><span className="tiny muted">이 달 신규 등록</span><b>{rows.filter((r) => r.isNew).length}명</b><span className="tiny muted">처음 등록한 달 기준</span></div>}
          <div className="stat"><span className="tiny muted">여러 반 수강</span><b>{rows.filter((r) => r.active.length > 1).length}명</b><span className="tiny muted">지금 2개 반 이상</span></div>
          <div className="stat"><span className="tiny muted">반 미배정</span><b>{rows.filter((r) => r.active.length === 0).length}명</b><span className="tiny muted">요청 중·퇴원 포함</span></div>
        </div>

        {(() => {
          // 같은 반 이름끼리 한 줄로 묶고, 요일은 알약 버튼으로
          const groups: { name: string; list: typeof classes }[] = []
          for (const c of classes) {
            const g = groups.find((x) => x.name === c.name)
            if (g) g.list.push(c)
            else groups.push({ name: c.name, list: [c] })
          }
          const pill = (key: string, label: string, n: number, on: boolean, click: () => void) => (
            <button key={key} type="button" className={`pill ${on ? 'on' : ''} ${n ? 'has' : 'zero'}`} aria-pressed={on} onClick={click}>
              {label} <b>{n}</b>
            </button>
          )
          const cnt = (cid: string) => rows.filter((r) => r.active.some((e) => e.class_id === cid)).length
          return (
            <div className="class-filter" role="group" aria-label="반 필터">
              <div className="cf-row">
                <span className="cf-name">전체 보기</span>
                <div className="cf-pills">
                  {pill('all', '전체', rows.length, classFilter === 'all', () => setClassFilter('all'))}
                  {pill('none', '미배정', rows.filter((r) => r.active.length === 0).length, classFilter === 'none', () => setClassFilter('none'))}
                </div>
                <label className="search cf-search">
                  {Icon.search()}
                  <span style={{ position: 'absolute', left: -9999 }}>학생 검색</span>
                  <input placeholder="이름·아이디로 검색" value={q} onChange={(e) => setQ(e.target.value)} />
                </label>
              </div>
              {groups.map((g) => (
                <div key={g.name} className="cf-row">
                  <span className="cf-name">{g.name}</span>
                  <div className="cf-pills">
                    {g.list.map((c) => pill(c.id, c.schedule?.trim() || '요일 미정', cnt(c.id), classFilter === c.id, () => setClassFilter(c.id)))}
                  </div>
                </div>
              ))}
            </div>
          )
        })()}

        {sel.size > 0 && (
          <div className="select-bar">
            <b>{sel.size}명 선택</b>
            <span className="small muted grow">{selRows.map((r) => r.student.name).slice(0, 6).join(', ')}{sel.size > 6 ? ' 외' : ''}</span>
            <button className="btn sm primary" onClick={() => setModal('assign')}>{Icon.plus(14)} 반 배정</button>
            <button className="btn sm danger" onClick={() => setModal('remove')}>반에서 빼기</button>
            <button className="btn sm ghost" onClick={() => setSel(new Set())}>선택 해제</button>
          </div>
        )}

        <div className="table-wrap">
          <table className="list">
            <thead>
              <tr>
                <th style={{ width: 36 }}>
                  <input
                    type="checkbox"
                    aria-label="보이는 학생 전체 선택"
                    checked={allShownSelected}
                    onChange={(e) => {
                      const s = new Set(sel)
                      for (const r of shown) {
                        if (e.target.checked) s.add(r.student.id)
                        else s.delete(r.student.id)
                      }
                      setSel(s)
                    }}
                  />
                </th>
                <th>이름</th><th>아이디</th><th>휴대폰</th><th>처음 등록</th><th>배정된 반</th><th />
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.student.id} className={sel.has(r.student.id) ? 'selected' : ''}>
                  <td><input type="checkbox" aria-label={`${r.student.name} 선택`} checked={sel.has(r.student.id)} onChange={(e) => toggle(r.student.id, e.target.checked)} /></td>
                  <td className="bold">
                    {r.student.name}
                    {r.isNew && <span className="chip green" style={{ marginLeft: 6 }}>신규</span>}
                  </td>
                  <td className="muted">{r.student.username}</td>
                  <td className="muted">{formatPhone(r.student.phone ?? '')}</td>
                  <td>{shortDate(r.firstJoined)}</td>
                  <td>
                    <div className="row" style={{ gap: 6 }}>
                      {r.active.map((e) => <Link key={e.id} to={`/t/class/${e.class_id}`} className="chip indigo">{className(e.class_id)}</Link>)}
                      {r.pending.map((e) => <span key={e.id} className="chip orange">{className(e.class_id)} 요청 중</span>)}
                      {r.leftOnly && <span className="chip">퇴원 {shortDate(r.enrolls.map((e) => e.left_at ?? '').sort().pop())}</span>}
                    </div>
                  </td>
                  <td>
                    <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                      <button className="btn sm" onClick={() => { setSel(new Set([r.student.id])); setModal('assign') }}>반 배정</button>
                      <Link className="btn sm ghost" to={`/t/report/${r.student.id}`}>리포트</Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {all && shown.length === 0 && <div className="empty">조건에 맞는 학생이 없어요.</div>}
          {!all && <div className="empty">불러오는 중…</div>}
        </div>
        <p className="tiny muted">반 초대 코드로 가입 요청을 보냈거나, 선생님이 반에 추가한 적이 있는 학생이 보여요. 아직 어느 반에도 들어온 적 없는 학생은 반 화면의 ‘학생 추가’로 넣어 주세요.</p>
      </main>

      {modal === 'assign' && (
        <AssignModal
          rows={selRows}
          classes={classes}
          onClose={() => setModal(null)}
          onDone={(m) => { setModal(null); setSel(new Set()); toast.show(m); load() }}
        />
      )}
      {modal === 'remove' && (
        <RemoveModal
          rows={selRows}
          classes={classes}
          onClose={() => setModal(null)}
          onDone={(m) => { setModal(null); setSel(new Set()); toast.show(m); load() }}
        />
      )}
      {toast.node}
    </>
  )
}

function AssignModal({ rows, classes, onClose, onDone }: { rows: Row[]; classes: ClassRow[]; onClose: () => void; onDone: (msg: string) => void }) {
  const [pick, setPick] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const inClass = (cid: string) => rows.filter((r) => r.active.some((e) => e.class_id === cid)).length
  const adds = [...pick].reduce((s, cid) => s + rows.length - inClass(cid), 0)

  async function go() {
    setErr('')
    setBusy(true)
    try {
      const n = await api.assignStudents(rows.map((r) => r.student.id), [...pick])
      onDone(n ? `${n}건 배정했어요` : '이미 모두 배정되어 있어요')
    } catch (e) {
      setErr(errMsg(e))
      setBusy(false)
    }
  }

  return (
    <Modal title="반 배정" onClose={onClose}>
      <p className="small" style={{ lineHeight: 1.6 }}>
        <b>{rows.map((r) => r.student.name).join(', ')}</b> 학생을 넣을 반을 모두 골라 주세요. 지금 있는 반은 그대로 두고 더해져요.
      </p>
      <div className="stack" style={{ gap: 8 }}>
        {classes.map((c) => {
          const n = inClass(c.id)
          const full = n === rows.length
          return (
            <label key={c.id} className="check card tight" style={{ cursor: full ? 'default' : 'pointer', opacity: full ? 0.6 : 1 }}>
              <input
                type="checkbox"
                disabled={full}
                checked={full || pick.has(c.id)}
                onChange={(e) => {
                  const s = new Set(pick)
                  if (e.target.checked) s.add(c.id)
                  else s.delete(c.id)
                  setPick(s)
                }}
              />
              <span className="grow">
                <b>{c.name}</b> <span className="small muted">{c.schedule}</span>
              </span>
              <span className="tiny muted">{full ? '모두 이미 수강 중' : n ? `${n}명은 이미 수강 중` : ''}</span>
            </label>
          )
        })}
      </div>
      {rows.some((r) => r.pending.length) && <p className="tiny muted">가입 요청 중인 반에 배정하면 요청이 승인돼요.</p>}
      {err && <div className="error">{err}</div>}
      <button className="btn primary block" disabled={pick.size === 0 || busy} onClick={go}>
        {busy ? '배정 중…' : pick.size ? `${pick.size}개 반에 배정 (${adds}건)` : '반을 골라 주세요'}
      </button>
      <button className="btn block" onClick={onClose}>취소</button>
    </Modal>
  )
}

function RemoveModal({ rows, classes, onClose, onDone }: { rows: Row[]; classes: ClassRow[]; onClose: () => void; onDone: (msg: string) => void }) {
  const [pick, setPick] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const targets = rows.flatMap((r) => r.active.filter((e) => pick.has(e.class_id)))
  // 이 반들에서 빠지면 어느 반에도 남지 않는 학생 → 학습 기록이 지워짐
  const lastOnes = rows.filter((r) => r.active.length > 0 && r.active.every((e) => pick.has(e.class_id)))
  const usable = classes.filter((c) => rows.some((r) => r.active.some((e) => e.class_id === c.id)))

  async function go() {
    setErr('')
    setBusy(true)
    try {
      for (const e of targets) await api.withdraw(e.id)
      onDone(`${targets.length}건 반에서 뺐어요`)
    } catch (e) {
      setErr(errMsg(e))
      setBusy(false)
    }
  }

  return (
    <Modal title="반에서 빼기" onClose={onClose}>
      <p className="small" style={{ lineHeight: 1.6 }}>선택한 학생을 뺄 반을 골라 주세요. 다른 반 수강은 그대로예요.</p>
      {usable.length === 0 && <div className="empty">선택한 학생이 수강 중인 반이 없어요.</div>}
      <div className="stack" style={{ gap: 8 }}>
        {usable.map((c) => (
          <label key={c.id} className="check card tight" style={{ cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={pick.has(c.id)}
              onChange={(e) => {
                const s = new Set(pick)
                if (e.target.checked) s.add(c.id)
                else s.delete(c.id)
                setPick(s)
              }}
            />
            <span className="grow"><b>{c.name}</b> {c.schedule && <span className="small muted">{c.schedule}</span>}</span>
            <span className="tiny muted">{rows.filter((r) => r.active.some((e) => e.class_id === c.id)).length}명 수강 중</span>
          </label>
        ))}
      </div>
      {lastOnes.length > 0 && (
        <div className="notice" style={{ background: 'var(--red-soft)', color: 'var(--ink)' }}>
          <b>{lastOnes.map((r) => r.student.name).join(', ')}</b> 학생은 남는 반이 없어서 <b>퇴원</b> 처리돼요. 퇴원하면 학습 기록이 지워지고 회원 정보만 2년간 남아요.
        </div>
      )}
      {err && <div className="error">{err}</div>}
      <button className="btn danger-fill block" disabled={targets.length === 0 || busy} onClick={go}>
        {busy ? '처리 중…' : `${targets.length}건 빼기`}
      </button>
      <button className="btn block" onClick={onClose}>취소</button>
    </Modal>
  )
}
