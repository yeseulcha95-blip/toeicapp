import { useEffect, useRef, useState, type FormEvent, type PointerEvent as RPointerEvent } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import type { ClassRow, Enrollment } from '../lib/types'
import { Icon, Modal } from '../components/ui'
import { errMsg } from '../lib/util'

/** 안 읽은 채팅 수 (메뉴 배지) */
function useChatUnread() {
  const [n, setN] = useState(0)
  useEffect(() => {
    const load = () => api.chatUnread().then(setN).catch(() => {})
    load()
    return api.subscribe(load)
  }, [])
  return n
}

export function TeacherHeader() {
  const { user } = useSession()
  const unread = useChatUnread()
  return (
    <header className="t-header">
      <div className="inner">
        <Link to="/t" className="brand">
          <img src="./favicon.svg" alt="" />
          차력토익 <span className="small muted" style={{ fontWeight: 500 }}>선생님</span>
        </Link>
        <nav className="t-nav" aria-label="선생님 메뉴">
          <NavLink to="/t" end>내 반</NavLink>
          <NavLink to="/t/students">전체 학생</NavLink>
          <NavLink to="/t/lessons">수업 복습</NavLink>
          <NavLink to="/t/tests">테스트</NavLink>
          <NavLink to="/t/bank">문제 은행</NavLink>
          <NavLink to="/t/homework">숙제</NavLink>
          <NavLink to="/t/chat">채팅{unread > 0 && <span className="badge" style={{ marginLeft: 4 }}>{unread > 99 ? '99+' : unread}</span>}</NavLink>
          <NavLink to="/t/notices">공지</NavLink>
        </nav>
        <div className="grow" />
        <Link to="/s" className="btn sm">{Icon.book(16)} 학생 화면으로 보기</Link>
        <Link to="/settings" className="btn sm">{user?.name}</Link>
      </div>
    </header>
  )
}

export function ClassForm({ initial, onSubmit, submitLabel }: { initial?: { name: string; schedule: string }; onSubmit: (name: string, schedule: string) => Promise<void>; submitLabel: string }) {
  const [name, setName] = useState(initial?.name ?? '')
  const [schedule, setSchedule] = useState(initial?.schedule ?? '')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return setErr('반 이름을 입력해 주세요.')
    setBusy(true)
    setErr('')
    try {
      await onSubmit(name.trim(), schedule.trim())
    } catch (e) {
      setErr(errMsg(e))
      setBusy(false)
    }
  }
  return (
    <form className="stack" onSubmit={submit}>
      <div className="field">
        <label htmlFor="cn">반 이름</label>
        <input id="cn" className="input" placeholder="예: 토익 750 · 1월반" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </div>
      <div className="field">
        <label htmlFor="cs">수업 요일·시간 (선택)</label>
        <input id="cs" className="input" placeholder="예: 월·수·금 19:00" value={schedule} onChange={(e) => setSchedule(e.target.value)} />
      </div>
      {err && <div className="error">{err}</div>}
      <button className="btn primary block" disabled={busy}>{busy ? '저장 중…' : submitLabel}</button>
    </form>
  )
}

export default function TeacherHome() {
  const nav = useNavigate()
  const [classes, setClasses] = useState<ClassRow[] | null>(null)
  const [enrolls, setEnrolls] = useState<Enrollment[]>([])
  const [creating, setCreating] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    Promise.all([api.listClasses(), api.listTeacherEnrollments()])
      .then(([c, e]) => {
        setClasses(c)
        setEnrolls(e)
      })
      .catch((e) => setErr(errMsg(e)))
  }, [])

  // 드래그로 반 순서 바꾸기: 손잡이(⠿)를 누른 채 끌면 마우스·터치 모두 돼요
  const [dragId, setDragId] = useState<string | null>(null)
  const [saved, setSaved] = useState('')
  const before = useRef<string>('')
  function dragStart(e: RPointerEvent, id: string) {
    e.preventDefault()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    before.current = (classes ?? []).map((c) => c.id).join()
    setDragId(id)
  }
  function dragMove(e: RPointerEvent) {
    if (!dragId || !classes) return
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-cid]') as HTMLElement | null
    const over = el?.dataset.cid
    if (!over || over === dragId) return
    const list = [...classes]
    const from = list.findIndex((c) => c.id === dragId)
    const to = list.findIndex((c) => c.id === over)
    list.splice(to, 0, list.splice(from, 1)[0])
    setClasses(list)
  }
  const live = useRef<ClassRow[] | null>(null)
  live.current = classes
  const dragEndRef = useRef<() => void>(() => {})
  dragEndRef.current = async () => {
    const list = live.current
    if (!dragId || !list) return
    setDragId(null)
    const ids = list.map((c) => c.id)
    if (ids.join() === before.current) return
    try {
      await api.reorderClasses(ids)
      setSaved('순서를 저장했어요')
      setTimeout(() => setSaved(''), 1800)
    } catch (e) {
      setErr(errMsg(e))
    }
  }
  const dragEnd = () => dragEndRef.current()
  // 손가락을 손잡이 밖에서 떼도 끝나도록
  useEffect(() => {
    if (!dragId) return
    const end = () => dragEndRef.current()
    window.addEventListener('pointerup', end)
    window.addEventListener('touchend', end)
    window.addEventListener('touchcancel', end)
    return () => {
      window.removeEventListener('pointerup', end)
      window.removeEventListener('touchend', end)
      window.removeEventListener('touchcancel', end)
    }
  }, [dragId])

  const count = (cid: string, status: Enrollment['status']) => enrolls.filter((e) => e.class_id === cid && e.status === status).length

  return (
    <>
      <TeacherHeader />
      <main className="wide">
        <div className="between">
          <div>
            <div className="small muted">반을 눌러 학생을 관리하세요{classes && classes.length > 1 ? ' · 카드 오른쪽 점 손잡이를 끌면 순서가 바뀌어요' : ''}</div>
            <h1 style={{ fontSize: 26, fontWeight: 800, marginTop: 4 }}>내 반</h1>
          </div>
          <button className="btn primary" onClick={() => setCreating(true)}>{Icon.plus()} 반 만들기</button>
        </div>
        {err && <div className="error">{err}</div>}
        {classes && classes.length === 0 && (
          <div className="card center stack" style={{ padding: 32 }}>
            <div className="bold" style={{ fontSize: 17 }}>아직 만든 반이 없어요</div>
            <p className="small muted">반을 만들면 학생을 초대할 수 있는 6자리 코드가 생겨요.</p>
            <div><button className="btn primary" onClick={() => setCreating(true)}>첫 반 만들기</button></div>
          </div>
        )}
        {saved && <div className="toast" role="status">{saved}</div>}
        <div className="class-grid">
          {classes?.map((c) => {
            const pending = count(c.id, 'pending')
            return (
              <Link key={c.id} to={`/t/class/${c.id}`} data-cid={c.id} className={`class-card ${dragId === c.id ? 'dragging' : ''}`} draggable={false}>
                <div className="between">
                  <span className="name">{c.name}</span>
                  <span className="row" style={{ gap: 6 }}>
                    {pending > 0 && <span className="chip orange">가입 요청 {pending}</span>}
                    {classes.length > 1 && (
                      <span
                        className="drag-handle"
                        role="button"
                        aria-label={`${c.name} 순서 옮기기`}
                        title="끌어서 순서 바꾸기"
                        onClick={(e) => e.preventDefault()}
                        onPointerDown={(e) => dragStart(e, c.id)}
                        onPointerMove={dragMove}
                        onPointerUp={dragEnd}
                        onPointerCancel={dragEnd}
                      >
                        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" fill="currentColor">
                          {[4, 9, 14].map((y) => [6, 12].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" />))}
                        </svg>
                      </span>
                    )}
                  </span>
                </div>
                <div className="small muted">{c.schedule || '수업 시간 미정'}</div>
                <div className="stat-row">
                  <span>재원생 <b>{count(c.id, 'active')}</b></span>
                  <span>퇴원생 <b>{count(c.id, 'withdrawn')}</b></span>
                  <span>초대 코드 <b style={{ letterSpacing: 1 }}>{c.invite_code}</b></span>
                </div>
              </Link>
            )
          })}
        </div>
      </main>
      {creating && (
        <Modal title="반 만들기" onClose={() => setCreating(false)}>
          <ClassForm
            submitLabel="만들기"
            onSubmit={async (name, schedule) => {
              const c = await api.createClass(name, schedule)
              nav(`/t/class/${c.id}`)
            }}
          />
        </Modal>
      )}
    </>
  )
}
