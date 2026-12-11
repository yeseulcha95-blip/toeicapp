import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { api } from '../lib/api'
import type { ClassSheet, ClassSheetKey, Enrollment, SheetKind, Word } from '../lib/types'
import { AnswerKeyView } from '../components/AnswerKey'
import { BackButton, Icon, Modal, useToast } from '../components/ui'
import { PhotoStrip, PhotoViewer } from '../components/PhotoViewer'
import { uploadPhotoFile } from '../lib/photo'
import { errMsg, kstDate } from '../lib/util'
import { useSession } from '../lib/session'
import { lessonDateLabel } from './StudentLessons'

export const WORD_SHEET_TOTAL = 60
const MAX_SHEET_PHOTOS = 6

export const SHEET_NAME: Record<SheetKind, string> = { word: '단어 시험지', quiz: '퀴즈 시험지' }

/** 시험지 상태: 제출 전 → 채점 전 → 52/60 · 통과 · 불통과 */
export function sheetStatus(s: ClassSheet | undefined | null): { text: string; tone: 'orange' | 'indigo' | 'green' | 'red'; done: boolean } {
  if (!s) return { text: '제출 전', tone: 'orange', done: false }
  if (!s.graded_at) return { text: '채점 전', tone: 'indigo', done: false }
  if (s.kind === 'word') return { text: `${s.score ?? 0}/${WORD_SHEET_TOTAL}`, tone: 'green', done: true }
  return s.passed ? { text: '통과', tone: 'green', done: true } : { text: '불통과', tone: 'red', done: true }
}

/** 사진 고르기 + 올리기 (숙제 인증과 같은 모양) */
function PhotoPick({ photos, setPhotos, label, onError }: {
  photos: { path: string; url: string }[]
  setPhotos: (f: (p: { path: string; url: string }[]) => { path: string; url: string }[]) => void
  label: string
  onError: (m: string) => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(0)
  const [viewer, setViewer] = useState<number | null>(null)
  async function add(files: FileList | null) {
    if (!files?.length) return
    const room = MAX_SHEET_PHOTOS - photos.length
    const pick = [...files].slice(0, room)
    if (files.length > room) onError(`사진은 ${MAX_SHEET_PHOTOS}장까지 올릴 수 있어요`)
    setUploading(pick.length)
    for (const f of pick) {
      try {
        const path = await uploadPhotoFile(f)
        setPhotos((p) => [...p, { path, url: api.mode === 'demo' ? path : URL.createObjectURL(f) }])
      } catch (e) {
        onError(errMsg(e))
      } finally {
        setUploading((n) => n - 1)
      }
    }
    if (ref.current) ref.current.value = ''
  }
  return (
    <>
      <input ref={ref} type="file" accept="image/*" multiple hidden onChange={(e) => add(e.target.files)} />
      {photos.length > 0 && <PhotoStrip urls={photos.map((p) => p.url)} size={76} onOpen={setViewer} onRemove={(i) => setPhotos((p) => p.filter((_, k) => k !== i))} />}
      {photos.length < MAX_SHEET_PHOTOS && (
        <button type="button" className={`hw-drop sheet-drop ${photos.length ? 'more' : ''}`} onClick={() => ref.current?.click()} disabled={uploading > 0}>
          {Icon.camera(photos.length ? 20 : 24)}
          <b>{uploading > 0 ? `사진 올리는 중… (${uploading})` : photos.length ? '사진 더 넣기' : label}</b>
          {!photos.length && <span className="tiny muted">사진 찍기 · 앨범에서 고르기 (최대 {MAX_SHEET_PHOTOS}장)</span>}
        </button>
      )}
      {viewer !== null && <PhotoViewer urls={photos.map((p) => p.url)} start={viewer} onClose={() => setViewer(null)} />}
    </>
  )
}

/** 시험지 하나: ① 푼 시험지 올리기 → 답지 열림 → ② 채점한 시험지 + 점수/통과 */
function SheetModal({ kind, classId, date, sheet, hasKey, day, onClose, onDone, preview }: {
  kind: SheetKind
  classId: string
  date: string
  sheet: ClassSheet | undefined
  hasKey: boolean
  day: number | null
  onClose: () => void
  onDone: () => Promise<void>
  preview: boolean
}) {
  const toast = useToast()
  const [first, setFirst] = useState<{ path: string; url: string }[]>([])
  const [graded, setGraded] = useState<{ path: string; url: string }[]>([])
  const [redoFirst, setRedoFirst] = useState(false)
  const [regrade, setRegrade] = useState(false)
  const [score, setScore] = useState(sheet?.score != null ? String(sheet.score) : '')
  const [passed, setPassed] = useState<boolean | null>(sheet?.passed ?? null)
  const [busy, setBusy] = useState(false)
  const [viewer, setViewer] = useState<string[] | null>(null)
  const [viewerAt, setViewerAt] = useState(0)
  const gradeBox = useRef<HTMLDivElement>(null)
  const st = sheetStatus(sheet)
  const name = SHEET_NAME[kind]
  const showFirstPick = !sheet || redoFirst
  const showGradeForm = !!sheet && (!sheet.graded_at || regrade)
  const n = Number(score)
  const scoreOk = score.trim() !== '' && Number.isInteger(n) && n >= 0 && n <= WORD_SHEET_TOTAL

  async function submitFirst() {
    if (preview) return toast.show('미리보기에서는 기록되지 않아요')
    if (!first.length) return toast.show('시험지 사진을 한 장 이상 올려 주세요')
    setBusy(true)
    try {
      await api.submitClassSheet(classId, date, kind, first.map((p) => p.path))
      setFirst([])
      setRedoFirst(false)
      await onDone()
    } catch (e) {
      toast.show(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  async function submitGrade() {
    if (preview) return toast.show('미리보기에서는 기록되지 않아요')
    if (!graded.length && !sheet?.graded_photos.length) return toast.show('채점한 시험지 사진을 올려 주세요')
    if (kind === 'word' && !scoreOk) return toast.show(`맞은 개수를 0~${WORD_SHEET_TOTAL} 사이로 적어 주세요`)
    if (kind === 'quiz' && passed == null) return toast.show('통과 / 불통과를 골라 주세요')
    setBusy(true)
    try {
      const photos = graded.length ? graded.map((p) => p.path) : sheet!.graded_photos
      await api.gradeClassSheet(classId, date, kind, photos, kind === 'word' ? n : null, kind === 'quiz' ? passed : null)
      setGraded([])
      setRegrade(false)
      await onDone()
      toast.show(kind === 'word' ? `${n}/${WORD_SHEET_TOTAL}개로 저장했어요` : passed ? '통과로 저장했어요' : '불통과로 저장했어요')
    } catch (e) {
      toast.show(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  const open = (urls: string[], i: number) => {
    setViewer(urls)
    setViewerAt(i)
  }

  return (
    <Modal title={name} onClose={onClose}>
      <div className="row" style={{ gap: 6 }}>
        <span className="chip indigo">{lessonDateLabel(date)}</span>
        {kind === 'word' && day != null && <span className="chip">Day {day} · {WORD_SHEET_TOTAL}문제</span>}
        <span className={`chip ${st.tone} ${st.done ? 'done-chip' : ''}`}>{st.text}</span>
      </div>

      {/* ① 푼 시험지 */}
      <div className="sheet-step">
        <div className="between">
          <b>① 푼 시험지 올리기</b>
          {sheet && !redoFirst && <span className="tiny ok-text">{Icon.check(13)} 올렸어요</span>}
        </div>
        {sheet && !redoFirst && (
          <>
            <PhotoStrip urls={sheet.photo_urls} size={76} onOpen={(i) => open(sheet.photo_urls, i)} />
            {!sheet.graded_at && <button className="btn sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setRedoFirst(true)}>사진 다시 올리기</button>}
          </>
        )}
        {showFirstPick && (
          <>
            <span className="tiny muted">채점하기 전에 푼 시험지를 찍어 올려요. 올리면 바로 답지가 열려요.</span>
            <PhotoPick photos={first} setPhotos={setFirst} label={`${name} 사진 찍기`} onError={toast.show} />
            <button className="btn primary block" disabled={busy || !first.length} onClick={submitFirst}>
              {busy ? '올리는 중…' : sheet ? '다시 올리기' : '올리고 답지 열기'}
            </button>
            {redoFirst && <button className="btn ghost block" onClick={() => { setRedoFirst(false); setFirst([]) }}>취소</button>}
          </>
        )}
      </div>

      {/* 답지 */}
      <SheetAnswer classId={classId} date={date} kind={kind} unlocked={!!sheet} hasKey={hasKey} day={day} onOpened={() => setTimeout(() => gradeBox.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 500)} />

      {/* ② 채점한 시험지 + 점수 */}
      <div ref={gradeBox} className={`sheet-step ${sheet ? '' : 'locked'}`}>
        <div className="between">
          <b>② 채점한 시험지 올리기</b>
          {sheet?.graded_at && !regrade && <span className={`chip ${st.tone} done-chip`}>{st.text}</span>}
        </div>
        {!sheet && <span className="tiny muted">{Icon.lock(12)} 푼 시험지를 올리면 열려요</span>}
        {sheet?.graded_at && !regrade && (
          <>
            <PhotoStrip urls={sheet.graded_urls} size={76} onOpen={(i) => open(sheet.graded_urls, i)} />
            <div className="sheet-result">
              {kind === 'word' ? <><b className="big-num">{sheet.score}</b><span className="muted">/ {WORD_SHEET_TOTAL}개 맞았어요</span></> : <b className={sheet.passed ? 'ok-text' : 'bad-text'}>{sheet.passed ? '통과' : '불통과'}</b>}
            </div>
            <button className="btn sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setRegrade(true)}>고치기</button>
          </>
        )}
        {showGradeForm && (
          <>
            <span className="tiny muted">답지로 채점한 시험지를 한 번 더 찍어 올려요.</span>
            {regrade && sheet?.graded_urls.length && !graded.length ? <PhotoStrip urls={sheet.graded_urls} size={64} /> : null}
            <PhotoPick photos={graded} setPhotos={setGraded} label={regrade ? '채점한 사진 새로 찍기 (선택)' : '채점한 시험지 사진 찍기'} onError={toast.show} />
            {kind === 'word' ? (
              <label className="score-input">
                <span className="small bold">{WORD_SHEET_TOTAL}개 중</span>
                <input className="input" type="number" inputMode="numeric" min={0} max={WORD_SHEET_TOTAL} placeholder="0" value={score}
                  onChange={(e) => setScore(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))} aria-label={`${WORD_SHEET_TOTAL}개 중 맞은 개수`} />
                <span className="small bold">개 맞았어요</span>
              </label>
            ) : (
              <div className="pass-pick" role="radiogroup" aria-label="퀴즈 결과">
                <button type="button" role="radio" aria-checked={passed === true} className={passed === true ? 'on pass' : ''} onClick={() => setPassed(true)}>통과</button>
                <button type="button" role="radio" aria-checked={passed === false} className={passed === false ? 'on fail' : ''} onClick={() => setPassed(false)}>불통과</button>
              </div>
            )}
            <button className="btn primary block" disabled={busy || (!graded.length && !sheet?.graded_photos.length) || (kind === 'word' ? !scoreOk : passed == null)} onClick={submitGrade}>
              {busy ? '저장하는 중…' : '채점 결과 저장'}
            </button>
            {regrade && <button className="btn ghost block" onClick={() => { setRegrade(false); setGraded([]) }}>취소</button>}
          </>
        )}
      </div>
      {viewer && <PhotoViewer urls={viewer} start={viewerAt} onClose={() => setViewer(null)} />}
      {toast.node}
    </Modal>
  )
}

/** 답지: 시험지를 올리기 전에는 잠겨 있고, 올리면 바로 열려요. 단어 답지가 없으면 그날 Day 단어 목록을 보여줘요 */
function SheetAnswer({ classId, date, kind, unlocked, hasKey, day, onOpened }: {
  classId: string; date: string; kind: SheetKind; unlocked: boolean; hasKey: boolean; day: number | null; onOpened: () => void
}) {
  const [key, setKey] = useState<ClassSheetKey | null | undefined>(undefined)
  const [words, setWords] = useState<Word[]>([])
  const [err, setErr] = useState('')
  const wasLocked = useRef(!unlocked)
  useEffect(() => {
    if (!unlocked) return
    ;(async () => {
      try {
        const k = hasKey ? await api.getClassSheetKey(classId, date, kind) : null
        setKey(k)
        if (!k && kind === 'word' && day != null) setWords((await api.listWords()).filter((w) => w.day === day).sort((a, b) => a.no - b.no))
        if (wasLocked.current) onOpened()
        wasLocked.current = false
      } catch (e) {
        setErr(errMsg(e))
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classId, date, kind, unlocked, hasKey, day])

  const nothing = !hasKey && !(kind === 'word' && day != null)
  if (!unlocked) {
    return (
      <div className="answer-locked">
        <span className="answer-lock-ico">{Icon.lock(20)}</span>
        <span className="grow">
          <b className="small" style={{ display: 'block' }}>답지가 잠겨 있어요</b>
          <span className="tiny muted">{nothing ? '선생님이 아직 답지를 안 올렸어요. 시험지를 올려 두면 답지가 올라오는 대로 열려요.' : '푼 시험지를 사진으로 올리면 바로 열려요.'}</span>
        </span>
      </div>
    )
  }
  return (
    <div className="stack answer-open sheet-answer" style={{ gap: 8 }}>
      <div className="row" style={{ gap: 6 }}>
        <span className="answer-lock-ico on">{Icon.unlock(16)}</span>
        <b>{kind === 'word' ? '단어 답지' : '퀴즈 답지'}</b>
        <span className="tiny muted">{!key && kind === 'word' && day != null ? `Day ${day} 단어 목록` : '시험지를 올려서 열렸어요'}</span>
      </div>
      {err && <div className="error">{err}</div>}
      {key === undefined && !err && <div className="small muted">답지 불러오는 중…</div>}
      {key && <AnswerKeyView answer={{ homework_id: '', files: key.files, answer_text: key.answer_text, updated_at: key.updated_at }} />}
      {key === null && kind === 'word' && day != null && (
        words.length ? (
          <ol className="sheet-words">
            {words.map((w) => (
              <li key={w.id}><span className="no">{w.no}</span><b>{w.word}</b><span className="muted">{w.meaning}{w.meaning2 ? `; ${w.meaning2}` : ''}</span></li>
            ))}
          </ol>
        ) : <div className="small muted">Day {day} 단어 불러오는 중…</div>
      )}
      {key === null && nothing && <div className="small muted">선생님이 아직 답지를 안 올렸어요. 올라오면 여기에 바로 보여요.</div>}
    </div>
  )
}

/** 수업 시험지 화면: 홈의 '수업 출석' 칸을 누르면 열려요 */
export default function ClassSheets() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const date = params.get('date') || kstDate()
  const { user } = useSession()
  const [enroll, setEnroll] = useState<Enrollment | null>(null)
  const [data, setData] = useState<{ sheets: ClassSheet[]; keys: SheetKind[] } | null>(null)
  const [day, setDay] = useState<number | null>(null)
  const [isClassDay, setIsClassDay] = useState(true)
  const [open, setOpen] = useState<SheetKind | null>(null)
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    try {
      const [d, en, ws, cd] = await Promise.all([api.myClassSheets(id, date), api.myEnrollments(), api.myWordSchedule().catch(() => []), api.myClassDays().catch(() => [])])
      setData(d)
      setEnroll(en.find((e) => e.class_id === id && e.status === 'active') ?? null)
      setDay(ws.find((w) => w.class_id === id && w.date === date)?.day ?? null)
      const mine = cd.filter((x) => x.class_id === id)
      setIsClassDay(!mine.length || mine.some((x) => x.date === date))
    } catch (e) {
      setErr(errMsg(e))
    }
  }, [id, date])
  useEffect(() => {
    load()
  }, [load])

  const sheetOf = (k: SheetKind) => data?.sheets.find((s) => s.kind === k)
  const kinds: SheetKind[] = ['word', 'quiz']

  return (
    <div className="mobile">
      <div className="row">
        <BackButton to="/s" />
        <div className="grow">
          <div className="tiny muted">{lessonDateLabel(date)}{enroll?.class?.name ? ` · ${enroll.class.name}` : ''}</div>
          <h1 style={{ fontSize: 18, fontWeight: 800 }}>수업 시험지 제출</h1>
        </div>
      </div>
      {err && <div className="error">{err}</div>}
      {!data && !err && <div className="muted center">불러오는 중…</div>}
      {data && (
        <>
          <div className="flow-steps sheet-flow" aria-label="수업 시험지">
            {kinds.map((k, i) => {
              const st = sheetStatus(sheetOf(k))
              return <span key={k} className={st.done ? 'on' : sheetOf(k) ? 'mid' : ''}><span className="lbl">{i + 1}. {SHEET_NAME[k]}</span>{st.done ? `${st.text} ✓` : st.text}</span>
            })}
          </div>
          {!isClassDay && <div className="notice small">오늘은 이 반 수업 날이 아니에요. 수업 날에 낸 시험지는 그날 날짜로 저장돼요.</div>}
          <div className="small muted" style={{ lineHeight: 1.5 }}>
            시험지를 풀고 사진으로 올리면 답지가 열려요. 답지로 채점한 뒤 채점한 시험지를 한 번 더 찍어 올리고, 단어는 맞은 개수를, 퀴즈는 통과 / 불통과를 적어요.
          </div>
          {kinds.map((k, i) => {
            const s = sheetOf(k)
            const st = sheetStatus(s)
            const sub = !s
              ? (data.keys.includes(k) || (k === 'word' && day != null) ? '사진으로 올리면 답지가 열려요' : '사진으로 올려 두면 답지가 올라오는 대로 열려요')
              : !s.graded_at ? '답지가 열렸어요 · 채점하고 한 번 더 올려요' : '눌러서 다시 보기'
            return (
              <div key={k} className="stack" style={{ gap: 8 }}>
                <div className="between">
                  <b>{i + 1}. {SHEET_NAME[k]}</b>
                  <span className="tiny muted">{k === 'word' ? `${day != null ? `Day ${day} · ` : ''}${WORD_SHEET_TOTAL}개 중 맞은 개수` : '통과 / 불통과'}</span>
                </div>
                <button type="button" className={`card hw-item sheet-item ${st.done ? 'is-done' : ''}`} onClick={() => setOpen(k)}>
                  <span className={`hw-check ${st.done ? 'on' : ''}`} aria-hidden="true">{st.done ? Icon.check(18) : s ? Icon.unlock(18) : Icon.camera(18)}</span>
                  <span className="grow" style={{ textAlign: 'left' }}>
                    <span className="bold" style={{ display: 'block', fontSize: 16 }}>{SHEET_NAME[k]}{k === 'word' && day != null ? ` · Day ${day}` : ''}</span>
                    <span className="tiny muted" style={{ display: 'block' }}>{sub}</span>
                  </span>
                  <span className={`chip ${st.tone} ${st.done ? 'done-chip' : ''}`}>{st.done && Icon.check(13)} {st.text}</span>
                </button>
              </div>
            )
          })}
        </>
      )}
      {open && data && (
        <SheetModal key={open} kind={open} classId={id} date={date} sheet={sheetOf(open)} hasKey={data.keys.includes(open)} day={day}
          onClose={() => setOpen(null)} onDone={load} preview={user?.role === 'teacher'} />
      )}
    </div>
  )
}
