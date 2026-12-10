import { useEffect, useState, type ReactNode } from 'react'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import type { Announcement } from '../lib/types'
import { BackButton, Icon } from '../components/ui'
import { PhotoViewer } from '../components/PhotoViewer'
import { Linkify } from './StudentLessons'
import { errMsg } from '../lib/util'

export const noticeTime = (iso: string) =>
  new Date(iso).toLocaleString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' })

/** 공지 카드 (학생·선생님 공통) */
export function NoticeCard({ a, isNew, footer, onPhoto }: { a: Announcement; isNew?: boolean; footer?: ReactNode; onPhoto: (url: string) => void }) {
  return (
    <article className={`card notice-card ${a.pinned ? 'pinned' : ''}`}>
      <div className="between" style={{ gap: 8 }}>
        <span className="row" style={{ gap: 6 }}>
          <span className="notice-ico" aria-hidden="true">{Icon.megaphone(16)}</span>
          <span className="small bold">{a.class_name}</span>
          {a.pinned && <span className="chip indigo">{Icon.pin(12)} 고정</span>}
          {isNew && <span className="chip orange">새 공지</span>}
        </span>
        <span className="tiny muted">{noticeTime(a.created_at)}</span>
      </div>
      <Linkify text={a.body} />
      {a.photo_url && (
        <button type="button" className="notice-photo" onClick={() => onPhoto(a.photo_url!)}>
          <img src={a.photo_url} alt="공지 사진" loading="lazy" />
        </button>
      )}
      {footer}
    </article>
  )
}

/** 학생: 반 공지 */
export default function StudentNotices() {
  const { user } = useSession()
  const [list, setList] = useState<Announcement[] | null>(null)
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  const [err, setErr] = useState('')
  const [viewer, setViewer] = useState<string | null>(null)

  useEffect(() => {
    if (user?.role === 'teacher') {
      setList([])
      return
    }
    const load = async () => {
      try {
        const l = await api.listAnnouncements()
        setList(l)
        const unread = l.filter((a) => !a.read).map((a) => a.id)
        if (unread.length) {
          // 이번에 처음 본 공지에는 '새 공지' 표시를 남겨 두고, 읽음으로 기록해요
          setFresh((f) => new Set([...f, ...unread]))
          await api.markAnnouncementsRead(unread)
        }
      } catch (e) {
        setErr(errMsg(e))
      }
    }
    load()
    return api.subscribe(load)
  }, [user?.role])

  const sorted = (list ?? []).slice().sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.created_at.localeCompare(a.created_at))

  return (
    <div className="mobile">
      <div className="row">
        <BackButton to="/s" />
        <h1 style={{ fontSize: 18, fontWeight: 800 }}>반 공지</h1>
      </div>
      {user?.role === 'teacher' && <div className="notice">미리보기예요. 공지는 선생님 화면의 ‘공지’ 메뉴에서 반별로 보내요.</div>}
      {err && <div className="error">{err}</div>}
      {!list && !err && <div className="muted center">불러오는 중…</div>}
      {list && list.length === 0 && user?.role !== 'teacher' && <div className="notice">아직 공지가 없어요.</div>}
      {sorted.map((a) => <NoticeCard key={a.id} a={a} isNew={fresh.has(a.id)} onPhoto={setViewer} />)}
      {viewer && <PhotoViewer urls={[viewer]} onClose={() => setViewer(null)} />}
    </div>
  )
}
