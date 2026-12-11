import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import type { Announcement, ChatThread } from '../lib/types'
import { TeacherNoticePanel } from './TeacherNotices'
import { TeacherHeader } from './TeacherHome'
import { ChatRoomView, previewText } from '../components/Chat'
import { Icon } from '../components/ui'
import { errMsg } from '../lib/util'

const listTime = (iso: string) => {
  const d = new Date(iso)
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' })
  const day = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' })
  return day === today
    ? d.toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' })
    : d.toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric', timeZone: 'Asia/Seoul' })
}

/** 선생님: 학생별 1:1 채팅 (왼쪽 학생 목록, 오른쪽 대화방) */
export default function TeacherChat() {
  const { id } = useParams()
  const nav = useNavigate()
  const { user } = useSession()
  const [threads, setThreads] = useState<ChatThread[] | null>(null)
  const [err, setErr] = useState('')
  const [q, setQ] = useState('')
  const [cls, setCls] = useState('')
  const [lastNotice, setLastNotice] = useState<Announcement | null>(null)
  const isNotices = id === 'notices'

  const load = useCallback(() => {
    api.chatThreads().then(setThreads).catch((e) => setErr(errMsg(e)))
    api.listAnnouncements().then((l) => setLastNotice(l[0] ?? null)).catch(() => {})
  }, [])
  useEffect(() => {
    load()
    return api.subscribe(load)
  }, [load])

  const classNames = [...new Set((threads ?? []).flatMap((t) => t.class_names))].sort()
  const shown = (threads ?? []).filter((t) => (!q.trim() || t.partner.name.includes(q.trim())) && (!cls || t.class_names.includes(cls)))
  const cur = threads?.find((t) => t.partner.id === id)
  const totalUnread = (threads ?? []).reduce((s, t) => s + t.unread, 0)

  return (
    <div className="t-chat-page">
      <TeacherHeader />
      <main className={`t-chat ${id ? 'has-room' : ''}`}>
        <aside className="t-chat-list">
          <div className="stack" style={{ gap: 8, padding: '14px 14px 10px' }}>
            <div className="between">
              <h1 style={{ fontSize: 20, fontWeight: 800 }}>채팅 · 공지</h1>
              {totalUnread > 0 && <span className="badge red" aria-label={`안 읽은 메시지 ${totalUnread}개`}>{totalUnread > 99 ? '99+' : totalUnread}</span>}
            </div>
            <div className="search" style={{ minWidth: 0 }}>
              {Icon.search()}
              <input placeholder="학생 이름 찾기" value={q} onChange={(e) => setQ(e.target.value)} aria-label="학생 이름 찾기" />
            </div>
            {classNames.length > 1 && (
              <select className="input" style={{ height: 38, fontSize: 14 }} value={cls} onChange={(e) => setCls(e.target.value)} aria-label="반 고르기">
                <option value="">모든 반</option>
                {classNames.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            )}
          </div>
          {err && <div className="error" style={{ margin: 12 }}>{err}</div>}
          {!threads && !err && <div className="muted small center" style={{ padding: 20 }}>불러오는 중…</div>}
          {threads && shown.length === 0 && <div className="muted small center" style={{ padding: 20 }}>{threads.length ? '찾는 학생이 없어요' : '재원생이 생기면 여기서 대화할 수 있어요'}</div>}
          <div className="thread-list">
            <Link to="/t/chat/notices" className={`thread-item notice-thread ${isNotices ? 'on' : ''}`}>
              <span className="avatar lg notice-avatar" aria-hidden="true">{Icon.megaphone(20)}</span>
              <span className="grow" style={{ minWidth: 0 }}>
                <span className="between" style={{ gap: 6, flexWrap: 'nowrap' }}>
                  <span className="bold">반 공지</span>
                  {lastNotice && <span className="tiny muted" style={{ flex: 'none' }}>{listTime(lastNotice.created_at)}</span>}
                </span>
                <span className="tiny muted ellipsis" style={{ display: 'block' }}>{lastNotice ? `${lastNotice.class_name} · ${lastNotice.body.replace(/\s+/g, ' ')}` : '반 전체에 단체 메시지 보내기'}</span>
              </span>
            </Link>
            {shown.map((t) => (
              <Link key={t.partner.id} to={`/t/chat/${t.partner.id}`} className={`thread-item ${t.partner.id === id ? 'on' : ''}`}>
                <span className="avatar lg" aria-hidden="true">{t.partner.name.slice(0, 1)}</span>
                <span className="grow" style={{ minWidth: 0 }}>
                  <span className="between" style={{ gap: 6, flexWrap: 'nowrap' }}>
                    <span className="bold ellipsis">{t.partner.name}{!t.active && <span className="tiny muted"> · 퇴원</span>}</span>
                    {t.last && <span className="tiny muted" style={{ flex: 'none' }}>{listTime(t.last.created_at)}</span>}
                  </span>
                  <span className="between" style={{ gap: 6, flexWrap: 'nowrap' }}>
                    <span className={`tiny ellipsis ${t.unread ? '' : 'muted'}`} style={{ fontWeight: t.unread ? 700 : 400 }}>{t.last ? previewText(t.last, user?.id) : t.class_names.join(' · ')}</span>
                    {t.unread > 0 && <span className="badge red">{t.unread}</span>}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </aside>
        <section className="t-chat-room">
          {isNotices ? (
            <>
              <div className="chat-head">
                <button className="icon-btn only-narrow" aria-label="목록으로" onClick={() => nav('/t/chat')}>{Icon.back()}</button>
                <span className="avatar notice-avatar" aria-hidden="true">{Icon.megaphone(16)}</span>
                <div className="grow">
                  <div className="bold">반 공지</div>
                  <div className="tiny muted">반별 단체 메시지 · 읽음 확인</div>
                </div>
              </div>
              <div className="chat-body-scroll"><TeacherNoticePanel onChange={load} /></div>
            </>
          ) : cur ? (
            <>
              <div className="chat-head">
                <button className="icon-btn only-narrow" aria-label="목록으로" onClick={() => nav('/t/chat')}>{Icon.back()}</button>
                <span className="avatar" aria-hidden="true">{cur.partner.name.slice(0, 1)}</span>
                <div className="grow">
                  <div className="bold">{cur.partner.name}</div>
                  <div className="tiny muted ellipsis">{cur.class_names.join(' · ') || '지난 수강생'}</div>
                </div>
                <Link to={`/t/report/${cur.partner.id}`} className="btn sm">학습 리포트</Link>
              </div>
              <ChatRoomView partnerId={cur.partner.id} partnerName={cur.partner.name} active={cur.active} onRead={load} />
            </>
          ) : (
            <div className="chat-empty" style={{ margin: 'auto' }}>
              {Icon.chat(32)}
              <b>{id && threads ? '대화할 수 없는 학생이에요' : '왼쪽에서 학생이나 반 공지를 고르세요'}</b>
              <span className="small muted">학생마다 1:1로 대화해요. 사진, 이모티콘, 답장, 리액션을 쓸 수 있어요.<br />반 전체에 알릴 내용은 맨 위 <Link to="/t/chat/notices">반 공지</Link>로 보내세요.</span>
            </div>
          )}
        </section>
      </main>
    </div>
  )
}
