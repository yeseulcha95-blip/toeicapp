import { useEffect, useState, type FormEvent } from 'react'
import { GripIcon, useDragReorder } from '../lib/dragReorder'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import type { ClassRow, Enrollment, TeacherNotification } from '../lib/types'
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

/** 16단계: 선생님 알림 (단어 테스트 응시) */
function NotificationBell() {
  const [list, setList] = useState<TeacherNotification[]>([])
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const load = () => api.listNotifications().then(setList).catch(() => {})
    load()
    return api.subscribe(load)
  }, [])
  const unread = list.filter((n) => !n.read_at).length
  function toggle() {
    const next = !open
    setOpen(next)
    if (!next && unread) {
      api.markNotificationsRead().catch(() => {})
      setList((l) => l.map((n) => ({ ...n, read_at: n.read_at ?? new Date().toISOString() })))
    }
  }
  return (
    <div style={{ position: 'relative' }}>
      <button className="icon-btn" aria-label={`알림${unread ? ` ${unread}개` : ''}`} aria-expanded={open} onClick={toggle} style={{ position: 'relative' }}>
        {Icon.bell(20)}
        {unread > 0 && <span className="badge" style={{ position: 'absolute', top: 2, right: 0 }}>{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="notif-pop" role="dialog" aria-label="알림">
          <div className="between" style={{ padding: '4px 6px 8px' }}>
            <b>알림</b>
            <button className="btn sm ghost" onClick={toggle}>닫기</button>
          </div>
          {list.length === 0 && <div className="empty small">아직 알림이 없어요. 학생이 단어 테스트를 보면 여기에 떠요.</div>}
          {list.map((n) => (
            <div key={n.id} className={`notif-item ${n.read_at ? '' : 'new'}`}>
              <div>{n.body.replace(/ \(통과\)$/, '')} {n.passed != null && <span className={`chip ${n.passed ? 'green' : 'orange'}`} style={{ fontSize: 11, padding: '1px 7px' }}>{n.passed ? '통과' : '미달'}</span>}</div>
              <div className="tiny muted">{new Date(n.created_at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' })}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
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
          <NavLink to="/t/study">스터디</NavLink>
          <NavLink to="/t/tests">테스트</NavLink>
          <NavLink to="/t/bank">문제 은행</NavLink>
          <NavLink to="/t/homework">숙제</NavLink>
          <NavLink to="/t/sheets">수업 시험지</NavLink>
          <NavLink to="/t/chat">채팅·공지{unread > 0 && <span className="badge red" style={{ marginLeft: 4 }}>{unread > 99 ? '99+' : unread}</span>}</NavLink>
        </nav>
        <div className="grow" />
        <NotificationBell />
        <Link to="/s" className="btn sm">{Icon.book(16)} 학생 화면</Link>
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

  // 드래그로 반 순서 바꾸기: ≡ 손잡이를 누른 채 끌면 마우스·터치 모두 돼요
  const [saved, setSaved] = useState('')
  const { dragId, handle } = useDragReorder('class', classes, setClasses, (c) => c.id, async (ids) => {
    try {
      await api.reorderClasses(ids)
      setSaved('순서를 저장했어요')
      setTimeout(() => setSaved(''), 1800)
    } catch (e) {
      setErr(errMsg(e))
    }
  })

  const count = (cid: string, status: Enrollment['status']) => enrolls.filter((e) => e.class_id === cid && e.status === status).length

  return (
    <>
      <TeacherHeader />
      <main className="wide">
        <div className="between">
          <div>
            <div className="small muted">반을 눌러 학생을 관리하세요{classes && classes.length > 1 ? ' · ≡ 손잡이를 끌면 순서가 바뀌어요' : ''}</div>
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
              <Link key={c.id} to={`/t/class/${c.id}`} data-dnd={`class:${c.id}`} className={`class-card ${dragId === c.id ? 'dragging' : ''}`} draggable={false}>
                <div className="between">
                  <span className="row" style={{ gap: 6, flexWrap: 'nowrap', minWidth: 0 }}>
                    {classes.length > 1 && <span {...handle(c.id, c.name)}><GripIcon /></span>}
                    <span className="name">{c.name}</span>
                  </span>
                  {pending > 0 && <span className="chip orange">가입 요청 {pending}</span>}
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
