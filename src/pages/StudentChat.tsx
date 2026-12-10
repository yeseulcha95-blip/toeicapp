import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import type { ChatThread } from '../lib/types'
import { BackButton } from '../components/ui'
import { ChatRoomView, previewText } from '../components/Chat'
import { errMsg } from '../lib/util'

/** 학생: 선생님과 1:1 채팅. 선생님이 한 분이면 바로 대화방, 여러 분이면 목록 */
export default function StudentChat() {
  const { id } = useParams()
  const { user } = useSession()
  const [threads, setThreads] = useState<ChatThread[] | null>(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    if (user?.role === 'teacher') return
    const load = () => api.chatThreads().then(setThreads).catch((e) => setErr(errMsg(e)))
    load()
    return api.subscribe(load)
  }, [user?.role])

  if (user?.role === 'teacher')
    return (
      <div className="mobile">
        <div className="row"><BackButton to="/s" /><h1 style={{ fontSize: 18, fontWeight: 800 }}>선생님과 채팅</h1></div>
        <div className="notice">학생은 여기서 선생님과 1:1로 대화해요. 선생님은 위쪽 ‘선생님 화면’의 <b>채팅</b> 메뉴에서 학생별 대화방을 열어요.</div>
        <Link to="/t/chat" className="btn primary block">선생님 채팅 화면으로</Link>
      </div>
    )

  const pick = id ? threads?.find((t) => t.partner.id === id) : threads?.length === 1 ? threads[0] : undefined

  if (pick)
    return (
      <div className="chat-page">
        <div className="chat-head">
          <BackButton to={id && threads && threads.length > 1 ? '/s/chat' : '/s'} />
          <div className="grow">
            <div className="bold">{pick.partner.name} 선생님</div>
            <div className="tiny muted ellipsis">{pick.class_names.join(' · ') || '지난 반'}</div>
          </div>
        </div>
        <ChatRoomView partnerId={pick.partner.id} partnerName={`${pick.partner.name} 선생님`} active={pick.active} />
      </div>
    )

  return (
    <div className="mobile">
      <div className="row"><BackButton to="/s" /><h1 style={{ fontSize: 18, fontWeight: 800 }}>선생님과 채팅</h1></div>
      {err && <div className="error">{err}</div>}
      {!threads && !err && <div className="muted center">불러오는 중…</div>}
      {threads && threads.length === 0 && <div className="notice">반에 가입이 승인되면 선생님과 대화할 수 있어요.</div>}
      {threads && threads.length > 1 && (
        <div className="thread-list card" style={{ padding: 0 }}>
          {threads.map((t) => (
            <Link key={t.partner.id} to={`/s/chat/${t.partner.id}`} className="thread-item">
              <span className="avatar lg" aria-hidden="true">{t.partner.name.slice(0, 1)}</span>
              <span className="grow">
                <span className="bold" style={{ display: 'block' }}>{t.partner.name} 선생님</span>
                <span className="tiny muted ellipsis" style={{ display: 'block' }}>{previewText(t.last, user?.id)}</span>
              </span>
              {t.unread > 0 && <span className="badge">{t.unread}</span>}
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
