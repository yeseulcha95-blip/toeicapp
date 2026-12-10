import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import type { Homework, HomeworkAnswer, HomeworkSubmission, MyHomework } from '../lib/types'
import { AnswerKeyView } from '../components/AnswerKey'
import { BackButton, Icon, Modal, useToast } from '../components/ui'
import { PhotoStrip, PhotoViewer } from '../components/PhotoViewer'
import { Linkify } from './StudentLessons'
import { uploadPhotoFile } from '../lib/photo'
import { errMsg } from '../lib/util'

export const MAX_HW_PHOTOS = 6

/** 마감 표시: '오늘 21:00까지' / 'D-3' / '마감 지남' */
export function hwDue(h: Pick<Homework, 'due_at'>) {
  if (!h.due_at) return { text: '마감 없음', late: false, soon: false }
  const due = new Date(h.due_at)
  const ms = due.getTime() - Date.now()
  const time = due.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' })
  if (ms < 0) return { text: `마감 지남 · ${time}`, late: true, soon: false }
  // 한국 날짜로 며칠 남았는지 (오늘 / 내일 / D-3)
  const kst = (d: Date) => Date.parse(d.toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' }))
  const days = Math.round((kst(due) - kst(new Date())) / 86400000)
  const head = days <= 0 ? '오늘' : days === 1 ? '내일' : `D-${days}`
  return { text: `${head} · ${time}까지`, late: false, soon: days <= 1 }
}

/** 숙제 상태 배지. 인증하면 바로 '완료' */
export function HwBadge({ sub, due_at, big }: { sub: HomeworkSubmission | null; due_at: string | null; big?: boolean }) {
  const style = big ? { fontSize: 14, padding: '5px 12px' } : undefined
  if (!sub) {
    const late = !!due_at && Date.parse(due_at) < Date.now()
    return <span className={`chip ${late ? 'red' : 'orange'}`} style={style}>{late ? '미제출' : '인증 전'}</span>
  }
  if (sub.status === 'redo') return <span className="chip orange" style={style}>다시 제출</span>
  return (
    <span className="chip green done-chip" style={style}>
      {Icon.check(big ? 16 : 13)} {sub.status === 'checked' ? '완료 · 선생님 확인' : '완료'}
    </span>
  )
}

/** 학생: 숙제 인증 탭 */
export default function StudentHomework() {
  const { user } = useSession()
  const [list, setList] = useState<MyHomework[] | null>(null)
  const [err, setErr] = useState('')
  const [tab, setTab] = useState<'todo' | 'done'>('todo')
  const [open, setOpen] = useState<MyHomework | null>(null)

  const load = useCallback(async () => {
    try {
      const l = await api.myHomework()
      setList(l)
      setOpen((o) => (o ? l.find((x) => x.id === o.id) ?? null : o))
    } catch (e) {
      setErr(errMsg(e))
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const isDone = (h: MyHomework) => !!h.submission && h.submission.status !== 'redo'
  const todo = (list ?? []).filter((h) => !isDone(h))
  const done = (list ?? []).filter(isDone)
  const shown = tab === 'todo' ? todo : done

  return (
    <div className="mobile">
      <div className="row">
        <BackButton to="/s" />
        <h1 style={{ fontSize: 18, fontWeight: 800 }}>숙제 인증</h1>
      </div>
      {user?.role === 'teacher' && <div className="notice">미리보기예요. 학생은 여기서 숙제를 사진으로 인증해요. 숙제는 ‘숙제’ 메뉴에서 내요.</div>}
      {err && <div className="error">{err}</div>}
      {!list && !err && <div className="muted center">불러오는 중…</div>}
      {list && (
        <>
          <div className="small muted">숙제를 하고 사진을 찍어 올리면 바로 <b style={{ color: 'var(--ok)' }}>완료</b>로 바뀌어요.</div>
          <div className="seg" role="tablist">
            <button role="tab" aria-selected={tab === 'todo'} className={tab === 'todo' ? 'on' : ''} onClick={() => setTab('todo')}>해야 할 숙제 {todo.length}</button>
            <button role="tab" aria-selected={tab === 'done'} className={tab === 'done' ? 'on' : ''} onClick={() => setTab('done')}>완료 {done.length}</button>
          </div>
          {shown.length === 0 && (
            <div className="card center stack" style={{ padding: 28, gap: 6 }}>
              {tab === 'todo' ? (
                <>
                  <span className="hw-check big">{Icon.check(28)}</span>
                  <b>남은 숙제가 없어요</b>
                  <span className="small muted">{list.length ? '모든 숙제를 인증했어요. 잘했어요!' : '선생님이 숙제를 내면 여기에 나타나요.'}</span>
                </>
              ) : (
                <span className="small muted">아직 인증한 숙제가 없어요.</span>
              )}
            </div>
          )}
          {shown.map((h) => {
            const due = hwDue(h)
            return (
              <button key={h.id} type="button" className={`card hw-item ${isDone(h) ? 'is-done' : ''}`} onClick={() => setOpen(h)}>
                <span className={`hw-check ${isDone(h) ? 'on' : ''}`} aria-hidden="true">{isDone(h) ? Icon.check(18) : Icon.camera(18)}</span>
                <span className="grow" style={{ textAlign: 'left' }}>
                  <span className="bold" style={{ display: 'block', fontSize: 16 }}>{h.title}</span>
                  <span className={`tiny ${!isDone(h) && (due.late || due.soon) ? '' : 'muted'}`} style={{ color: !isDone(h) && due.late ? '#c62828' : !isDone(h) && due.soon ? 'var(--orange)' : undefined }}>
                    {h.class_name} · {due.text}
                  </span>
                  {h.lesson_title && (
                    <span className="tiny" style={{ display: 'block', color: h.locked ? 'var(--orange)' : 'var(--muted)' }}>
                      {h.locked ? <>{Icon.lock(12)} 수업 영상을 끝까지 보면 열려요 · {h.lesson_title}</> : <>수업 복습숙제 · {h.lesson_title}</>}
                    </span>
                  )}
                  {h.has_answer && (
                    <span className={`tiny hw-answer-tag ${isDone(h) || h.submission ? 'open' : ''}`}>
                      {h.submission ? <>{Icon.unlock(12)} 답지 열림</> : <>{Icon.lock(12)} 인증하면 답지가 열려요</>}
                    </span>
                  )}
                </span>
                <HwBadge sub={h.submission} due_at={h.due_at} />
              </button>
            )
          })}
        </>
      )}
      {open && <HomeworkSheet hw={open} onClose={() => setOpen(null)} onDone={load} preview={user?.role === 'teacher'} />}
    </div>
  )
}

function HomeworkSheet({ hw, onClose, onDone, preview }: { hw: MyHomework; onClose: () => void; onDone: () => Promise<void>; preview: boolean }) {
  const toast = useToast()
  const sub = hw.submission
  const [editing, setEditing] = useState(!sub || sub.status === 'redo')
  const [photos, setPhotos] = useState<{ path: string; url: string }[]>([])
  const [note, setNote] = useState(sub?.note ?? '')
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(0)
  const [viewer, setViewer] = useState<{ urls: string[]; i: number } | null>(null)
  const [celebrate, setCelebrate] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const due = hwDue(hw)

  async function add(files: FileList | null) {
    if (!files?.length) return
    const room = MAX_HW_PHOTOS - photos.length
    const pick = [...files].slice(0, room)
    if (files.length > room) toast.show(`사진은 ${MAX_HW_PHOTOS}장까지 올릴 수 있어요`)
    setUploading(pick.length)
    for (const f of pick) {
      try {
        const path = await uploadPhotoFile(f)
        setPhotos((p) => [...p, { path, url: api.mode === 'demo' ? path : URL.createObjectURL(f) }])
      } catch (e) {
        toast.show(errMsg(e))
      } finally {
        setUploading((n) => n - 1)
      }
    }
    if (fileRef.current) fileRef.current.value = ''
  }

  async function submit() {
    if (preview) return toast.show('미리보기에서는 인증이 기록되지 않아요')
    if (photos.length === 0) return toast.show('사진을 한 장 이상 올려 주세요')
    setBusy(true)
    try {
      await api.submitHomework(hw.id, photos.map((p) => p.path), note.trim())
      setCelebrate(true)
      setEditing(false)
      setPhotos([])
      await onDone()
    } catch (e) {
      toast.show(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={hw.title} onClose={onClose}>
      <div className="row" style={{ gap: 6 }}>
        <span className="chip indigo">{hw.class_name}</span>
        <span className={`chip ${due.late && !sub ? 'red' : ''}`}>{due.text}</span>
      </div>
      {hw.locked && (
        <div className="lock-note">
          <span className="answer-lock-ico">{Icon.lock(20)}</span>
          <span className="grow small">
            <b style={{ display: 'block' }}>아직 잠겨 있어요</b>
            수업에 결석했다면 <b>{hw.lesson_title}</b> 영상을 끝까지(90%) 보면 이 숙제가 열려요.
            {hw.lesson_id && <> <a href={`#/s/lessons/${hw.lesson_id}`}>영상 보러 가기 ›</a></>}
          </span>
        </div>
      )}
      {hw.body && !hw.locked && <div className="card tight" style={{ background: 'var(--bg)', border: 'none' }}><Linkify text={hw.body} /></div>}

      {celebrate && (
        <div className="hw-celebrate" role="status">
          <span className="hw-check big on">{Icon.check(30)}</span>
          <b>숙제 완료!</b>
          <span className="small muted">인증 사진을 선생님께 보냈어요.{hw.has_answer && ' 아래 답지로 채점해 보세요.'}</span>
        </div>
      )}

      {sub && !editing && (
        <div className="stack" style={{ gap: 10 }}>
          <div className="between">
            <b>내 인증</b>
            <HwBadge sub={sub} due_at={hw.due_at} big />
          </div>
          <PhotoStrip urls={sub.photo_urls} size={88} onOpen={(i) => setViewer({ urls: sub.photo_urls, i })} />
          {sub.note && <div className="small" style={{ whiteSpace: 'pre-wrap' }}>{sub.note}</div>}
          <div className="tiny muted">
            {new Date(sub.submitted_at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' })}에 올림
            {hw.due_at && sub.submitted_at > hw.due_at && ' · 마감 뒤 제출'}
          </div>
          {sub.teacher_comment && (
            <div className={`teacher-note ${sub.status === 'redo' ? 'redo' : ''}`}>
              <span className="tiny bold">선생님 한마디</span>
              <span className="small">{sub.teacher_comment}</span>
            </div>
          )}
          {sub.status !== 'checked' && <button className="btn block" onClick={() => setEditing(true)}>사진 다시 올리기</button>}
        </div>
      )}

      {hw.has_answer && <AnswerSection hwId={hw.id} unlocked={!!sub} />}

      {editing && !hw.locked && (
        <div className="stack" style={{ gap: 10 }}>
          {sub?.status === 'redo' && sub.teacher_comment && (
            <div className="teacher-note redo"><span className="tiny bold">선생님 한마디</span><span className="small">{sub.teacher_comment}</span></div>
          )}
          <b>사진으로 인증하기</b>
          <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => add(e.target.files)} />
          {photos.length > 0 && <PhotoStrip urls={photos.map((p) => p.url)} size={88} onOpen={(i) => setViewer({ urls: photos.map((p) => p.url), i })} onRemove={(i) => setPhotos((p) => p.filter((_, k) => k !== i))} />}
          {photos.length < MAX_HW_PHOTOS && (
            <button type="button" className="hw-drop" onClick={() => fileRef.current?.click()} disabled={uploading > 0}>
              {Icon.camera(26)}
              <b>{uploading > 0 ? `사진 올리는 중… (${uploading})` : photos.length ? '사진 더 넣기' : '사진 찍기 · 앨범에서 고르기'}</b>
              <span className="tiny muted">최대 {MAX_HW_PHOTOS}장 · 사진은 선생님만 볼 수 있어요</span>
            </button>
          )}
          <textarea className="input" style={{ height: 72, padding: 12, resize: 'none' }} maxLength={500} placeholder="선생님께 남길 말 (선택)" value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn primary block" disabled={busy || uploading > 0 || photos.length === 0} onClick={submit}>
            {busy ? '보내는 중…' : `인증하기${photos.length ? ` (사진 ${photos.length}장)` : ''}`}
          </button>
          {sub && <button className="btn ghost block" onClick={() => { setEditing(false); setPhotos([]) }}>취소</button>}
        </div>
      )}
      {viewer && <PhotoViewer urls={viewer.urls} start={viewer.i} onClose={() => setViewer(null)} />}
      {toast.node}
    </Modal>
  )
}

/** 답지: 인증하기 전에는 잠겨 있고, 인증하면 바로 열려요 */
function AnswerSection({ hwId, unlocked }: { hwId: string; unlocked: boolean }) {
  const [answer, setAnswer] = useState<HomeworkAnswer | null>(null)
  const [err, setErr] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const wasLocked = useRef(!unlocked)
  useEffect(() => {
    if (!unlocked) return
    api.getHomeworkAnswer(hwId).then((a) => {
      setAnswer(a)
      // 방금 인증해서 열렸으면 답지로 내려 주기
      if (wasLocked.current) setTimeout(() => box.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 600)
      wasLocked.current = false
    }).catch((e) => setErr(errMsg(e)))
  }, [hwId, unlocked])

  if (!unlocked) {
    return (
      <div className="answer-locked">
        <span className="answer-lock-ico">{Icon.lock(20)}</span>
        <span className="grow">
          <b className="small" style={{ display: 'block' }}>답지가 잠겨 있어요</b>
          <span className="tiny muted">숙제 사진으로 인증하면 바로 열려요.</span>
        </span>
      </div>
    )
  }
  return (
    <div ref={box} className="stack answer-open" style={{ gap: 8 }}>
      <div className="row" style={{ gap: 6 }}>
        <span className="answer-lock-ico on">{Icon.unlock(16)}</span>
        <b>답지</b>
        <span className="tiny muted">인증해서 열렸어요</span>
      </div>
      {err && <div className="error">{err}</div>}
      {!answer && !err && <div className="small muted">답지 불러오는 중…</div>}
      {answer && <AnswerKeyView answer={answer} />}
    </div>
  )
}
