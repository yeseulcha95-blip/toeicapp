import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import type { Announcement, ClassRow, Enrollment } from '../lib/types'
import { NoticeCard } from './StudentNotices'
import { Icon, Modal, useToast } from '../components/ui'
import { PhrasePanel } from '../components/Phrases'
import { PhotoViewer } from '../components/PhotoViewer'
import { uploadPhotoFile } from '../lib/photo'
import { errMsg, classLabel } from '../lib/util'

/** 선생님: 반별 공지 (단체 메시지). 채팅 화면 오른쪽 칸 ‘반 공지’에 들어가요. */
export function TeacherNoticePanel({ onChange }: { onChange?: () => void }) {
  const toast = useToast()
  const [classes, setClasses] = useState<ClassRow[]>([])
  const [enrolls, setEnrolls] = useState<Enrollment[]>([])
  const [list, setList] = useState<Announcement[] | null>(null)
  const [err, setErr] = useState('')
  const [pick, setPick] = useState<Set<string>>(new Set())
  const [body, setBody] = useState('')
  const [pinned, setPinned] = useState(false)
  const [photo, setPhoto] = useState<{ path: string; url: string } | null>(null)
  const [uploading, setUploading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [filter, setFilter] = useState('')
  const [viewer, setViewer] = useState<string | null>(null)
  const [phraseOpen, setPhraseOpen] = useState(false)
  const [readers, setReaders] = useState<Announcement | null>(null)
  const [del, setDel] = useState<Announcement | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    try {
      const [c, e, a] = await Promise.all([api.listClasses(), api.listTeacherEnrollments(), api.listAnnouncements()])
      setClasses(c)
      setEnrolls(e)
      setList(a)
      setPick((p) => (p.size === 0 && c[0] ? new Set([c[0].id]) : p))
    } catch (e) {
      setErr(errMsg(e))
    }
  }, [])
  useEffect(() => {
    load()
    return api.subscribe(load)
  }, [load])

  const activeCount = (cid: string) => enrolls.filter((e) => e.class_id === cid && e.status === 'active').length
  const reach = [...pick].reduce((s, c) => s + activeCount(c), 0)

  async function attach(f: File | undefined) {
    if (!f) return
    setUploading(true)
    try {
      const path = await uploadPhotoFile(f)
      setPhoto({ path, url: api.mode === 'demo' ? path : URL.createObjectURL(f) })
    } catch (e) {
      toast.show(errMsg(e))
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function send() {
    if (!body.trim()) return toast.show('공지 내용을 입력해 주세요')
    if (pick.size === 0) return toast.show('보낼 반을 골라 주세요')
    setBusy(true)
    try {
      const n = await api.createAnnouncement([...pick], body.trim(), photo?.path ?? null, pinned)
      toast.show(n > 1 ? `${n}개 반에 공지를 보냈어요` : '공지를 보냈어요')
      onChange?.()
      setBody('')
      setPhoto(null)
      setPinned(false)
      await load()
    } catch (e) {
      toast.show(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  const shown = (list ?? []).filter((a) => !filter || a.class_id === filter)

  return (
    <>
      <div className="notice-panel">
        <div className="small muted">반을 골라 단체 메시지를 보내요. 학생 채팅 탭의 ‘반 공지’와 홈에 ‘새 공지’로 뜨고, 누가 읽었는지 볼 수 있어요.</div>
        {err && <div className="error">{err}</div>}
        <div className="notice-cols">
          <div className="card stack">
            <b>새 공지 쓰기</b>
            <div className="field">
              <label>보낼 반</label>
              <div className="row" style={{ gap: 6 }}>
                {classes.map((c) => (
                  <label key={c.id} className={`pick-chip ${pick.has(c.id) ? 'on' : ''}`}>
                    <input type="checkbox" checked={pick.has(c.id)} onChange={(e) => setPick((s) => { const n = new Set(s); if (e.target.checked) n.add(c.id); else n.delete(c.id); return n })} />
                    {classLabel(c)} <span className="tiny muted">{activeCount(c.id)}명</span>
                  </label>
                ))}
                {classes.length > 1 && (
                  <button type="button" className="btn sm ghost" onClick={() => setPick(pick.size === classes.length ? new Set() : new Set(classes.map((c) => c.id)))}>{pick.size === classes.length ? '모두 빼기' : '모든 반'}</button>
                )}
              </div>
            </div>
            <textarea className="input" style={{ height: 140, padding: 12, resize: 'vertical' }} maxLength={2000} placeholder="예: 이번 주 금요일 수업은 18:30에 시작해요." value={body} onChange={(e) => setBody(e.target.value)} aria-label="공지 내용" />
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => attach(e.target.files?.[0])} />
            {photo && (
              <div className="reply-bar" style={{ borderRadius: 12 }}>
                <img src={photo.url} alt="" className="attach-thumb" />
                <span className="grow tiny muted">사진 1장</span>
                <button className="icon-btn" aria-label="사진 빼기" onClick={() => setPhoto(null)}>{Icon.close(18)}</button>
              </div>
            )}
            <div className="between">
              <span className="row" style={{ gap: 6 }}>
                <button type="button" className="btn sm" onClick={() => fileRef.current?.click()} disabled={uploading || !!photo}>{Icon.image(16)} {uploading ? '올리는 중…' : '사진'}</button>
                <button type="button" className={`btn sm ${phraseOpen ? 'on' : ''}`} aria-expanded={phraseOpen} onClick={() => setPhraseOpen((v) => !v)}>{Icon.phrase(16)} 자주 쓰는 문구</button>
              </span>
              <label className="row small" style={{ gap: 8, cursor: 'pointer' }}>
                <button type="button" className={`toggle ${pinned ? 'on' : ''}`} aria-pressed={pinned} aria-label="맨 위에 고정" onClick={() => setPinned(!pinned)} />
                맨 위에 고정
              </label>
            </div>
            {phraseOpen && (
              <div className="phrase-box">
                <PhrasePanel onToast={toast.show} onPick={(p) => { setBody((b) => (b.trim() ? `${b.replace(/\s+$/, '')}\n${p}` : p)); setPhraseOpen(false) }} />
              </div>
            )}
            <button className="btn primary block" disabled={busy || uploading || !body.trim() || pick.size === 0} onClick={send}>
              {Icon.megaphone(18)} {busy ? '보내는 중…' : pick.size > 1 ? `${pick.size}개 반 ${reach}명에게 보내기` : `${reach}명에게 보내기`}
            </button>
          </div>

          <div className="stack">
            <div className="between">
              <b>보낸 공지 {shown.length}</b>
              {classes.length > 1 && (
                <select className="input" style={{ height: 38, width: 'auto', fontSize: 14 }} value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="반 고르기">
                  <option value="">모든 반</option>
                  {classes.map((c) => <option key={c.id} value={c.id}>{classLabel(c)}</option>)}
                </select>
              )}
            </div>
            {list && shown.length === 0 && <div className="empty card">아직 보낸 공지가 없어요.</div>}
            {shown.map((a) => (
              <NoticeCard
                key={a.id}
                a={a}
                onPhoto={setViewer}
                footer={
                  <div className="between" style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}>
                    <button className="btn sm ghost" onClick={() => setReaders(a)}>읽음 <b style={{ marginLeft: 4 }}>{a.read_count}/{a.total}</b></button>
                    <span className="row" style={{ gap: 4 }}>
                      <button className="btn sm ghost" onClick={async () => { try { await api.updateAnnouncement(a.id, { pinned: !a.pinned }); await load() } catch (e) { toast.show(errMsg(e)) } }}>{a.pinned ? '고정 풀기' : '고정'}</button>
                      <button className="btn sm ghost" style={{ color: 'var(--red)' }} onClick={() => setDel(a)}>삭제</button>
                    </span>
                  </div>
                }
              />
            ))}
          </div>
        </div>
      </div>
      {readers && (() => {
        const names = enrolls.filter((e) => e.class_id === readers.class_id && e.status === 'active').map((e) => e.student?.name ?? '')
        const read = new Set(readers.readers ?? [])
        return (
          <Modal title={`읽음 ${readers.read_count}/${readers.total}`} onClose={() => setReaders(null)}>
            <div className="small muted">{classLabel(classes.find((c) => c.id === readers.class_id), readers.class_name)}</div>
            <div className="stack" style={{ gap: 6 }}>
              <b className="small">읽은 학생</b>
              <div className="row" style={{ gap: 6 }}>{names.filter((n) => read.has(n)).map((n) => <span key={n} className="chip green">{n}</span>)}{read.size === 0 && <span className="small muted">아직 없어요</span>}</div>
              <b className="small" style={{ marginTop: 8 }}>안 읽은 학생</b>
              <div className="row" style={{ gap: 6 }}>{names.filter((n) => !read.has(n)).map((n) => <span key={n} className="chip">{n}</span>)}{names.every((n) => read.has(n)) && <span className="small muted">모두 읽었어요</span>}</div>
            </div>
          </Modal>
        )
      })()}
      {del && (
        <Modal title="공지 삭제" onClose={() => setDel(null)}>
          <p className="small">{del.class_name} 공지를 지워요. 학생 화면에서도 사라져요.</p>
          <button className="btn danger block" onClick={async () => { try { await api.deleteAnnouncement(del.id); setDel(null); await load() } catch (e) { toast.show(errMsg(e)) } }}>삭제</button>
        </Modal>
      )}
      {viewer && <PhotoViewer urls={[viewer]} onClose={() => setViewer(null)} />}
      {toast.node}
    </>
  )
}
