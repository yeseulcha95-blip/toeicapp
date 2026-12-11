import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import type { Announcement, ChatThread } from '../lib/types'
import { BackButton, Icon } from '../components/ui'
import { ChatRoomView, previewText } from '../components/Chat'
import { StudentNoticeList } from './StudentNotices'
import { errMsg } from '../lib/util'

/**
 * 학생: 채팅 탭. 위쪽에서 ‘선생님 채팅’과 ‘반 공지’를 골라요.
 * /s/chat → 1:1 채팅 (선생님이 한 분이면 바로 대화방), /s/chat/notices → 반 공지, /s/chat/:선생님id → 그 대화방
 */
export default function StudentChat() {
  const { id } = useParams()
  const nav = useNavigate()
  const { user } = useSession()
  const [threads, setThreads] = useState<ChatThread[] | null>(null)
  const [notices, setNotices] = useState<Announcement[]>([])
  const [err, setErr] = useState('')
  const tab: 'chat' | 'notices' = id === 'notices' ? 'notices' : 'chat'
  const teacher = user?.role === 'teacher'

  const loadNotices = useCallback(() => {
    if (!teacher) api.listAnnouncements().then(setNotices).catch(() => {})
  }, [teacher])
  useEffect(() => {
    if (teacher) return
    const load = () => {
      api.chatThreads().then(setThreads).catch((e) => setErr(errMsg(e)))
      loadNotices()
    }
    load()
    return api.subscribe(load)
  }, [teacher, loadNotices])

  const roomId = tab === 'chat' ? (id ?? (threads?.length === 1 ? threads[0].partner.id : undefined)) : undefined
  const room = roomId ? threads?.find((t) => t.partner.id === roomId) : undefined
  const chatUnread = (threads ?? []).reduce((s, t) => s + t.unread, 0)
  const newNotices = notices.filter((a) => !a.read).length
  const pinned = notices.filter((a) => a.pinned).sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
  const backTo = id && id !== 'notices' && threads && threads.length > 1 ? '/s/chat' : '/s'

  return (
    <div className="chat-page">
      <div className="chat-head">
        <BackButton to={backTo} />
        <div className="grow">
          {room ? (
            <>
              <div className="bold">{room.partner.name} 선생님</div>
              <div className="tiny muted ellipsis">{room.class_names.join(' · ') || '지난 반'}</div>
            </>
          ) : (
            <div className="bold">채팅</div>
          )}
        </div>
      </div>
      <div className="chat-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'chat'} className={tab === 'chat' ? 'on' : ''} onClick={() => nav('/s/chat')}>
          {Icon.chat(16)} 선생님 채팅{chatUnread > 0 && <span className="badge red">{chatUnread > 99 ? '99+' : chatUnread}</span>}
        </button>
        <button role="tab" aria-selected={tab === 'notices'} className={tab === 'notices' ? 'on' : ''} onClick={() => nav('/s/chat/notices')}>
          {Icon.megaphone(16)} 반 공지{newNotices > 0 && <span className="badge red">{newNotices > 99 ? '99+' : newNotices}</span>}
        </button>
      </div>

      {tab === 'notices' && (
        <div className="chat-body-scroll">
          <StudentNoticeList onRead={loadNotices} />
        </div>
      )}

      {tab === 'chat' && teacher && (
        <div className="chat-body-scroll stack" style={{ padding: 16 }}>
          <div className="notice">학생은 여기서 선생님과 1:1로 대화하고, 위 ‘반 공지’ 탭에서 공지를 봐요. 선생님은 선생님 화면의 <b>채팅</b> 메뉴에서 학생별 대화방과 반 공지를 함께 관리해요.</div>
          <Link to="/t/chat" className="btn primary block">선생님 채팅 화면으로</Link>
        </div>
      )}

      {tab === 'chat' && !teacher && room && (
        <>
          {pinned && (
            <button type="button" className="pinned-bar" onClick={() => nav('/s/chat/notices')}>
              <span className="notice-ico" aria-hidden="true">{Icon.megaphone(14)}</span>
              <span className="grow ellipsis">{pinned.body.replace(/\s+/g, ' ')}</span>
              {Icon.next(16)}
            </button>
          )}
          <ChatRoomView partnerId={room.partner.id} partnerName={`${room.partner.name} 선생님`} active={room.active} />
        </>
      )}

      {tab === 'chat' && !teacher && !room && (
        <div className="chat-body-scroll stack" style={{ padding: 12 }}>
          {err && <div className="error">{err}</div>}
          {!threads && !err && <div className="muted center small" style={{ padding: 24 }}>불러오는 중…</div>}
          {threads && threads.length === 0 && <div className="notice">반에 가입이 승인되면 선생님과 대화할 수 있어요.</div>}
          {threads && threads.length > 0 && (
            <div className="thread-list card" style={{ padding: 0 }}>
              {threads.map((t) => (
                <Link key={t.partner.id} to={`/s/chat/${t.partner.id}`} className="thread-item">
                  <span className="avatar lg" aria-hidden="true">{t.partner.name.slice(0, 1)}</span>
                  <span className="grow" style={{ minWidth: 0 }}>
                    <span className="bold" style={{ display: 'block' }}>{t.partner.name} 선생님</span>
                    <span className="tiny muted ellipsis" style={{ display: 'block' }}>{previewText(t.last, user?.id)}</span>
                  </span>
                  {t.unread > 0 && <span className="badge red">{t.unread}</span>}
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
