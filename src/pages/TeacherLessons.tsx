import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../lib/api'
import { GripIcon, useDragReorder } from '../lib/dragReorder'
import type { ClassRow, Enrollment, HomeworkSummary, Lesson, LessonAssign, LessonExtension, Question, StudyProgressRow, VideoProgress, Word } from '../lib/types'
import { ExplainEditor, type EditPhoto } from '../components/Explain'
import { TeacherHeader } from './TeacherHome'
import { BankPicker, fromLocal, toLocal } from './TeacherTestEdit'
import { Bar, Icon, Modal, useToast } from '../components/ui'
import { QuestionCard } from '../components/QuestionUI'
import { VideoPlayer, isVideoFile, mmss, youtubeId } from '../components/VideoPlayer'
import { lessonDateLabel } from './StudentLessons'
import { dayNo, videoPct } from '../lib/lesson'
import { errMsg, kstDate, shortDate, classLabel } from '../lib/util'

type View = { kind: 'all' } | { kind: 'unassigned' } | { kind: 'class'; id: string }

const dueLabel = (d: string | null) =>
  d ? new Date(d).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '마감 없음'

/** 수업 날짜 + 이틀 뒤 밤 11:59 (한국 시간) */
function defaultDue(date: string) {
  const d = new Date(`${date}T23:59:00+09:00`)
  return new Date(d.getTime() + 2 * 86400000).toISOString()
}

/** 선생님: 수업 복습 보관함 (미리 만들어 두고, 원할 때 반에 적용) */
export default function TeacherLessons() {
  const nav = useNavigate()
  const toast = useToast()
  const [lessons, setLessons] = useState<Lesson[] | null>(null)
  const [classes, setClasses] = useState<ClassRow[]>([])
  const [err, setErr] = useState('')
  const [creating, setCreating] = useState(false)
  const [view, setView] = useState<View>({ kind: 'all' })
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [lastClicked, setLastClicked] = useState<string | null>(null)
  const [modal, setModal] = useState<null | 'apply' | 'delete'>(null)

  const load = useCallback(async () => {
    try {
      const [l, c] = await Promise.all([api.listLessons(), api.listClasses()])
      setLessons(l)
      setClasses(c)
    } catch (e) {
      setErr(errMsg(e))
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const className = (id: string) => classLabel(classes.find((c) => c.id === id))
  const match = (l: Lesson, v: View) =>
    v.kind === 'all' ? true : v.kind === 'unassigned' ? !(l.assigns ?? []).length : (l.assigns ?? []).some((a) => a.class_id === v.id)
  const shown = (lessons ?? []).filter((l) => match(l, view) && (!q.trim() || l.title.toLowerCase().includes(q.trim().toLowerCase())))
  const selected = (lessons ?? []).filter((l) => sel.has(l.id))
  const allOn = shown.length > 0 && shown.every((l) => sel.has(l.id))
  const viewTitle = view.kind === 'all' ? '만든 수업 복습' : view.kind === 'unassigned' ? '반 미적용' : className(view.id)
  const count = (v: View) => (lessons ?? []).filter((l) => match(l, v)).length
  const same = (a: View, b: View) => a.kind === b.kind && ('id' in a ? a.id : '') === ('id' in b ? b.id : '')

  function go(v: View) {
    setView(v)
    setSel(new Set())
  }
  function check(id: string, on: boolean, shift: boolean) {
    const s = new Set(sel)
    if (shift && lastClicked) {
      const ids = shown.map((l) => l.id)
      const a = ids.indexOf(lastClicked)
      const b = ids.indexOf(id)
      if (a >= 0 && b >= 0) for (const x of ids.slice(Math.min(a, b), Math.max(a, b) + 1)) on ? s.add(x) : s.delete(x)
    } else on ? s.add(id) : s.delete(id)
    setSel(s)
    setLastClicked(id)
  }
  async function run(fn: () => Promise<unknown>, msg: string) {
    try {
      await fn()
      toast.show(msg)
      setModal(null)
      setSel(new Set())
      await load()
    } catch (e) {
      toast.show(errMsg(e))
    }
  }

  // ≡ 손잡이로 순서 바꾸기 (목록·왼쪽 반 목록)
  const saveOrder = (fn: () => Promise<unknown>) => fn().then(() => toast.show('순서를 저장했어요')).catch((e) => toast.show(errMsg(e)))
  const rowDrag = useDragReorder('lesson', lessons, setLessons as (l: NonNullable<typeof lessons>) => void, (x) => x.id, (ids) => saveOrder(() => api.reorderLessons(ids)))
  const sideDrag = useDragReorder('side', classes, setClasses, (c) => c.id, (ids) => saveOrder(() => api.reorderClasses(ids)))

  const sideItem = ({ v, icon, label, sub, drag }: { v: View; icon: string; label: string; sub?: string; drag?: string }) => (
    <button key={'id' in v ? v.id : v.kind} data-dnd={drag ? `side:${drag}` : undefined} className={`side-item ${same(view, v) ? 'on' : ''} ${drag && sideDrag.dragId === drag ? 'dragging' : ''}`} onClick={() => go(v)}>
      {drag && classes.length > 1 ? <span {...sideDrag.handle(drag, label)}><GripIcon size={16} /></span> : <span aria-hidden="true">{icon}</span>}
      <span className="grow ellipsis">{label}{sub ? <span className="side-sub">{sub}</span> : null}</span>
      <span className="tiny muted">{count(v)}</span>
    </button>
  )

  return (
    <>
      <TeacherHeader />
      <main className="wide">
        <div className="between">
          <div>
            <div className="small muted">수업 복습은 반 없이 미리 만들어 두고, 체크해서 반에 적용하면 그 반 학생들에게 보여요.</div>
            <h1 style={{ fontSize: 26, fontWeight: 800, marginTop: 4 }}>수업 복습</h1>
          </div>
          <button className="btn primary" onClick={() => setCreating(true)}>{Icon.plus()} 수업 복습 만들기</button>
        </div>
        {err && <div className="error">{err}</div>}

        <div className="tests-layout">
          <aside className="tests-side card">
            {sideItem({ v: { kind: 'all' }, icon: '▤', label: '만든 수업 전체' })}
            {sideItem({ v: { kind: 'unassigned' }, icon: '○', label: '반 미적용' })}
            <div className="side-head"><b className="small">내 반 ({classes.length})</b></div>
            {classes.length === 0 && <div className="tiny muted" style={{ padding: '0 10px' }}>아직 반이 없어요.</div>}
            {classes.map((c) => sideItem({ v: { kind: 'class', id: c.id }, icon: '👥', label: c.name, sub: c.schedule, drag: c.id }))}
          </aside>

          <section className="stack" style={{ minWidth: 0 }}>
            <div className="between" style={{ flexWrap: 'wrap', gap: 10 }}>
              <div className="row" style={{ gap: 8 }}>
                <h2 style={{ fontSize: 20, fontWeight: 800 }}>{viewTitle}</h2>
                <span className="small muted">{shown.length}개</span>
                {view.kind === 'class' && <Link className="btn sm ghost" to={`/t/class/${view.id}`}>반 화면 ›</Link>}
              </div>
              <label className="search">
                {Icon.search()}
                <span style={{ position: 'absolute', left: -9999 }}>수업 검색</span>
                <input placeholder="수업 이름 검색" value={q} onChange={(e) => setQ(e.target.value)} />
              </label>
            </div>

            <div className="tests-toolbar">
              <span className="small muted grow">{sel.size ? `${sel.size}개 선택` : '체크해서 반에 적용하세요 (Shift+클릭으로 범위 선택)'}</span>
              <button className="btn sm primary" disabled={!sel.size} onClick={() => setModal('apply')}>반에 적용</button>
              {view.kind === 'class' && <button className="btn sm" disabled={!sel.size} onClick={() => run(() => api.unassignLessons([...sel], view.id), '이 반 학생들에게서 내렸어요')}>이 반에서 빼기</button>}
              <button className="btn sm ghost" style={{ color: 'var(--red)' }} disabled={!sel.size} onClick={() => setModal('delete')}>삭제</button>
              <input type="checkbox" className="big-check" aria-label="보이는 수업 모두 선택" checked={allOn}
                onChange={(e) => {
                  const s = new Set(sel)
                  for (const l of shown) e.target.checked ? s.add(l.id) : s.delete(l.id)
                  setSel(s)
                }} />
            </div>

            <div className="test-list card">
              {!lessons && <div className="empty">불러오는 중…</div>}
              {lessons && shown.length === 0 && <div className="empty">{lessons.length === 0 ? '아직 만든 수업 복습이 없어요. 오른쪽 위 ‘수업 복습 만들기’로 시작해 보세요.' : '이 목록에 수업이 없어요.'}</div>}
              {shown.map((l) => {
                const here = view.kind === 'class' ? (l.assigns ?? []).find((a) => a.class_id === view.id) : undefined
                const n = (l.assigns ?? []).length
                return (
                  <div key={l.id} data-dnd={`lesson:${l.id}`} className={`test-row ${sel.has(l.id) ? 'on' : ''} ${rowDrag.dragId === l.id ? 'dragging' : ''}`}>
                    <span {...rowDrag.handle(l.id, l.title)}><GripIcon /></span>
                    <span className={`chip ${n ? 'green' : ''}`} style={{ minWidth: 52, justifyContent: 'center' }}>{n ? '적용 중' : '보관'}</span>
                    {l.kind === 'study' && <span className="chip orange">스터디</span>}
                    <div className="grow" style={{ minWidth: 0, cursor: 'pointer' }} onClick={() => nav(`/t/lessons/${l.id}`)}>
                      <Link to={`/t/lessons/${l.id}`} className="bold test-title">{l.title}</Link>
                      <div className="row tiny muted" style={{ gap: 6, marginTop: 4 }}>
                        <span>{l.video_url ? <>영상 시청 완료 <b style={{ color: 'var(--indigo)' }}>{l.video_done ?? 0}명</b></> : '영상 없음'}</span>
                        <span>· 만든 날 {shortDate(l.created_at)}</span>
                        {here && <span>· 수업 {lessonDateLabel(here.lesson_date)} · 영상 마감 {dueLabel(here.video_due)}</span>}
                        {(l.assigns ?? []).map((a) => <span key={a.class_id} className="chip indigo">{className(a.class_id)}</span>)}
                      </div>
                    </div>
                    <input type="checkbox" className="big-check" aria-label={`${l.title} 선택`} checked={sel.has(l.id)}
                      onClick={(e) => check(l.id, !sel.has(l.id), e.shiftKey)} onChange={() => {}} />
                  </div>
                )
              })}
            </div>
          </section>
        </div>
      </main>

      {creating && <CreateLesson onClose={() => setCreating(false)} onDone={(l) => nav(`/t/lessons/${l.id}`)} />}
      {modal === 'apply' && (
        <ApplyModal classes={classes} count={selected.length} initialClass={view.kind === 'class' ? view.id : undefined}
          already={(cid) => selected.filter((l) => (l.assigns ?? []).some((a) => a.class_id === cid)).length}
          onClose={() => setModal(null)}
          onApply={(cids, date, due) => run(() => api.assignLessons([...sel], cids, date, due), `${cids.length}개 반 학생들에게 보여요`)} />
      )}
      {modal === 'delete' && (
        <Modal title="수업 복습 삭제" onClose={() => setModal(null)}>
          <p style={{ lineHeight: 1.6 }}><b>{selected.map((l) => l.title).join(', ')}</b><br />{selected.length}개 수업과 학생들의 시청·스터디 기록이 모두 지워지고 되돌릴 수 없어요. 다음 달에 다시 쓸 거라면 지우지 말고 ‘이 반에서 빼기’만 해 주세요.</p>
          <button className="btn danger-fill block" onClick={() => run(async () => { for (const l of selected) await api.deleteLesson(l.id) }, `${selected.length}개 삭제했어요`)}>삭제하기</button>
          <button className="btn block" onClick={() => setModal(null)}>취소</button>
        </Modal>
      )}
      {toast.node}
    </>
  )
}

/** 반 고르기 + 수업 날짜 + 영상 마감 */
function ApplyModal({ classes, count, initialClass, already, onClose, onApply }: {
  classes: ClassRow[]; count: number; initialClass?: string; already: (cid: string) => number
  onClose: () => void; onApply: (cids: string[], date: string, due: string | null) => void
}) {
  const [pick, setPick] = useState<string[]>(initialClass ? [initialClass] : [])
  const [date, setDate] = useState(kstDate())
  const [useDue, setUseDue] = useState(true)
  const [due, setDue] = useState(toLocal(defaultDue(kstDate())))
  const [busy, setBusy] = useState(false)
  return (
    <Modal title="반에 적용" onClose={onClose}>
      <p className="small" style={{ lineHeight: 1.6 }}>{count}개 수업을 고른 반 학생들의 ‘수업 복습’에 띄워요. 이미 적용된 반이면 날짜와 마감만 새로 바뀌어요.</p>
      {classes.length === 0 && <div className="tiny muted">먼저 반을 만들어 주세요.</div>}
      <div className="stack" style={{ gap: 8, maxHeight: '35vh', overflow: 'auto' }}>
        {classes.map((c) => {
          const n = already(c.id)
          return (
            <label key={c.id} className="check card tight" style={{ cursor: 'pointer' }}>
              <input type="checkbox" checked={pick.includes(c.id)} onChange={(e) => setPick(e.target.checked ? [...pick, c.id] : pick.filter((x) => x !== c.id))} />
              <span className="grow bold">{c.name} {c.schedule && <span className="small muted" style={{ fontWeight: 400 }}>{c.schedule}</span>}</span>
              {n > 0 && <span className="tiny muted">{n}/{count}개 이미 적용</span>}
            </label>
          )
        })}
      </div>
      <div className="field"><label htmlFor="ad">수업 날짜</label>
        <input id="ad" type="date" className="input" value={date} onChange={(e) => { setDate(e.target.value); if (e.target.value) setDue(toLocal(defaultDue(e.target.value))) }} />
      </div>
      <label className="check"><input type="checkbox" checked={useDue} onChange={(e) => setUseDue(e.target.checked)} /> 영상 시청 마감 정하기</label>
      {useDue && <div className="field"><label htmlFor="au">영상 시청 마감</label><input id="au" type="datetime-local" className="input" value={due} onChange={(e) => setDue(e.target.value)} /></div>}
      <button className="btn primary block" disabled={busy || !pick.length || !date} onClick={() => { setBusy(true); onApply(pick, date, useDue && due ? fromLocal(due) : null) }}>
        {busy ? '처리 중…' : `${pick.length || ''}${pick.length ? '개 반에 ' : ''}적용하기`}
      </button>
      <button className="btn block" onClick={onClose}>취소</button>
    </Modal>
  )
}

function CreateLesson({ onClose, onDone }: { onClose: () => void; onDone: (l: Lesson) => void }) {
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<'lesson' | 'study'>('lesson')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function go() {
    if (!title.trim()) return setErr('제목을 입력해 주세요.')
    setBusy(true)
    try {
      const l = await api.createLesson({ title: title.trim().slice(0, 80) })
      if (kind === 'study') await api.updateLesson(l.id, { kind })
      onDone({ ...l, kind })
    } catch (e) {
      setErr(errMsg(e))
      setBusy(false)
    }
  }
  return (
    <Modal title="수업 복습 만들기" onClose={onClose}>
      <p className="small muted" style={{ lineHeight: 1.6 }}>반은 나중에 정해요. 내용을 채운 뒤 목록에서 체크해서 ‘반에 적용’하면 학생들에게 보여요.</p>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); go() }}>
        <div className="seg" role="tablist">
          <button type="button" role="tab" aria-selected={kind === 'lesson'} className={kind === 'lesson' ? 'on' : ''} onClick={() => setKind('lesson')}>수업 복습</button>
          <button type="button" role="tab" aria-selected={kind === 'study'} className={kind === 'study' ? 'on' : ''} onClick={() => setKind('study')}>스터디 세션 (가로 풀기 해설)</button>
        </div>
        {kind === 'study' && <p className="tiny muted" style={{ lineHeight: 1.5 }}>현장에서 시간 재고 푼 문제의 해설을 글·사진·영상으로 올려요.</p>}
        <div className="field"><label htmlFor="lt">제목</label><input id="lt" className="input" autoFocus value={title} maxLength={80} placeholder="예: Day 3 수업 복습 · Part 5 품사" onChange={(e) => setTitle(e.target.value)} /></div>
        {err && <div className="error">{err}</div>}
        <button className="btn primary block" disabled={busy}>만들고 내용 채우기</button>
      </form>
    </Modal>
  )
}

type Tab = 'content' | 'students'

/** 선생님: 수업 하나 편집 + 학생 현황 */
export function TeacherLessonEdit() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const toast = useToast()
  const [tab, setTab] = useState<Tab>('content')
  const [lesson, setLesson] = useState<Lesson | null>(null)
  const [qs, setQs] = useState<Question[]>([])
  const [ext, setExt] = useState<LessonExtension[]>([])
  const [video, setVideo] = useState<VideoProgress[]>([])
  const [study, setStudy] = useState<StudyProgressRow[]>([])
  const [classes, setClasses] = useState<ClassRow[]>([])
  const [enrolls, setEnrolls] = useState<Enrollment[]>([])
  const [bank, setBank] = useState<Question[]>([])
  const [words, setWords] = useState<Word[]>([])
  const [picking, setPicking] = useState(false)
  const [delAsk, setDelAsk] = useState(false)
  const [applying, setApplying] = useState(false)
  const [err, setErr] = useState('')
  const [dirty, setDirty] = useState(false)
  const [hws, setHws] = useState<HomeworkSummary[]>([])
  const [photos, setPhotosRaw] = useState<EditPhoto[]>([])
  const setPhotos = (f: (p: EditPhoto[]) => EditPhoto[]) => { setPhotosRaw(f); setDirty(true) }

  async function load() {
    try {
      const [g, c, e, b, w] = await Promise.all([api.getLesson(id), api.listClasses(), api.listTeacherEnrollments(), api.listQuestions(), api.listWords()])
      setLesson(g.lesson)
      setPhotosRaw((g.lesson.photos ?? []).map((p, i) => ({ path: p, url: g.lesson.photo_urls?.[i] ?? p })))
      setQs(g.questions)
      setExt(g.extensions)
      setVideo(g.video)
      setStudy(g.study)
      setClasses(c)
      setEnrolls(e)
      setBank(b)
      setWords(w)
      setDirty(false)
      api.listHomework().then(setHws).catch(() => {})
    } catch (e) {
      setErr(errMsg(e))
    }
  }
  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const wordMap = useMemo(() => new Map(words.map((w) => [w.id, w])), [words])
  if (err && !lesson) return <><TeacherHeader /><main className="wide"><div className="error">{err}</div><Link to="/t/lessons">목록으로</Link></main></>
  if (!lesson) return <><TeacherHeader /><main className="wide muted">불러오는 중…</main></>

  const set = <K extends keyof Lesson>(k: K, v: Lesson[K]) => {
    setLesson({ ...lesson, [k]: v })
    setDirty(true)
  }

  async function save() {
    if (!lesson) return
    if (!lesson.title.trim()) return setErr('제목을 입력해 주세요.')
    const url = lesson.video_url.trim()
    if (url && !youtubeId(url) && !isVideoFile(url) && !/^https?:\/\//.test(url)) return setErr('영상 주소는 https:// 로 시작하는 링크로 넣어 주세요.')
    setErr('')
    try {
      await api.updateLesson(lesson.id, { title: lesson.title.trim().slice(0, 80), body: lesson.body, video_url: url, status: 'published', kind: lesson.kind ?? 'lesson', photos: photos.map((p) => p.path) })
      await api.setLessonQuestions(lesson.id, qs.map((q) => q.id))
      setLesson({ ...lesson, video_url: url })
      setDirty(false)
      toast.show('저장했어요')
    } catch (e) {
      setErr(errMsg(e))
    }
  }

  const assigns = lesson.assigns ?? []
  // 적용된 반 학생 (여러 반에 있으면 한 번만)
  const students: { e: Enrollment; a: LessonAssign }[] = []
  for (const a of assigns)
    for (const e of enrolls)
      if (e.class_id === a.class_id && e.status === 'active' && !students.some((x) => x.e.student_id === e.student_id)) students.push({ e, a })
  const cname = (id: string) => classLabel(classes.find((c) => c.id === id))
  async function patchAssign(cid: string, patch: Partial<Pick<LessonAssign, 'lesson_date' | 'video_due'>>) {
    if (!lesson) return
    try {
      await api.updateLessonAssign(lesson.id, cid, patch)
      setLesson({ ...lesson, assigns: assigns.map((a) => (a.class_id === cid ? { ...a, ...patch } : a)) })
      toast.show('바꿨어요')
    } catch (e) {
      setErr(errMsg(e))
    }
  }
  const yt = youtubeId(lesson.video_url)

  return (
    <>
      <TeacherHeader />
      <main className="wide">
        <div className="between" style={{ alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <Link to="/t/lessons" className="small">‹ 수업 복습 목록</Link>
            <h1 style={{ fontSize: 24, fontWeight: 800, marginTop: 4 }}>{lesson.title || '(제목 없음)'}</h1>
            <div className="small muted">{assigns.length ? `${assigns.map((a) => cname(a.class_id)).join(', ')} 학생들에게 보이는 중` : '아직 어느 반에도 적용 안 됨 (학생에게 안 보여요)'}</div>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn sm danger" onClick={() => setDelAsk(true)}>삭제</button>
            <button className="btn sm" onClick={() => setApplying(true)}>반에 적용</button>
            <button className="btn sm primary" disabled={!dirty} onClick={() => save()}>저장</button>
          </div>
        </div>
        {err && <div className="error">{err}</div>}

        <div className="seg" role="tablist">
          <button role="tab" aria-selected={tab === 'content'} className={tab === 'content' ? 'on' : ''} onClick={() => setTab('content')}>수업 내용</button>
          <button role="tab" aria-selected={tab === 'students'} className={tab === 'students' ? 'on' : ''} onClick={() => setTab('students')}>학생 현황 {students.length}</button>
        </div>

        {tab === 'content' && (
          <div className="two-col">
            <section className="card stack">
              <div className="seg" role="tablist">
                <button role="tab" aria-selected={lesson.kind !== 'study'} className={lesson.kind !== 'study' ? 'on' : ''} onClick={() => set('kind', 'lesson')}>수업 복습</button>
                <button role="tab" aria-selected={lesson.kind === 'study'} className={lesson.kind === 'study' ? 'on' : ''} onClick={() => set('kind', 'study')}>스터디 세션 (가로 풀기)</button>
              </div>
              <div className="field"><label htmlFor="et">제목</label><input id="et" className="input" maxLength={80} value={lesson.title} onChange={(e) => set('title', e.target.value)} /></div>
              <div className="field"><label htmlFor="eb">수업 자료 (글, 링크)</label>
                <textarea id="eb" className="input" rows={8} style={{ height: 'auto', padding: 12, lineHeight: 1.6 }} value={lesson.body} placeholder={'오늘 수업 정리, 숙제, 참고 링크 등을 적어 주세요.\n링크(https://...)는 학생 화면에서 눌러서 열 수 있어요.'} onChange={(e) => set('body', e.target.value)} />
              </div>
              <div className="field"><label htmlFor="ev">수업 영상 링크</label><input id="ev" className="input" value={lesson.video_url} placeholder="유튜브 링크 (https://youtu.be/...) 또는 영상 파일(.mp4) 주소" onChange={(e) => set('video_url', e.target.value)} />
                <span className="tiny muted">유튜브는 ‘일부 공개’로 올리면 링크가 있는 학생만 볼 수 있어요. 학생이 앱 안 플레이어로 보면 학생별 시청률이 ‘학생 현황’과 학생 화면에 남아요 (유튜브 링크·mp4). 유튜브 앱으로 따로 보면 기록되지 않아요.</span>
              </div>
              {lesson.video_url.trim() && (yt || isVideoFile(lesson.video_url)) && <VideoPlayer url={lesson.video_url} startAt={0} onProgress={() => {}} />}
              <ExplainEditor label={lesson.kind === 'study' ? '해설 사진 (가로 풀기 해설지 등)' : '자료 사진 (선택)'} photos={photos} setPhotos={setPhotos} />
            </section>
            {lesson.kind !== 'study' && (
              <LessonHomework lesson={lesson} hws={hws} cname={cname}
                onLink={async (hid, on) => {
                  try {
                    await api.updateHomework(hid, { lesson_id: on ? lesson.id : null })
                    setHws((x) => x.map((h) => (h.id === hid ? { ...h, lesson_id: on ? lesson.id : null } : h)))
                    toast.show(on ? '수업 복습 안에 넣었어요' : '수업 복습에서 뺐어요')
                  } catch (e) {
                    setErr(errMsg(e))
                  }
                }} />
            )}
            <section className="card stack">
              <div className="between">
                <b>적용된 반 {assigns.length}개</b>
                <button className="btn sm" onClick={() => setApplying(true)}>+ 반에 적용</button>
              </div>
              <p className="tiny muted" style={{ lineHeight: 1.5 }}>반마다 수업 날짜와 영상 마감을 따로 정할 수 있어요. 마감 사흘 전부터 학생 홈에 알림이 떠요. 학생별 연장은 ‘학생 현황’에서 해요.</p>
              {assigns.length === 0 && <div className="empty">아직 학생들에게 안 보여요. ‘반에 적용’을 눌러 주세요.</div>}
              {assigns.map((a) => (
                <div key={a.class_id} className="card tight stack" style={{ gap: 8 }}>
                  <div className="between"><b>{cname(a.class_id)}</b>
                    <button className="btn sm ghost" style={{ color: 'var(--orange)' }} onClick={async () => {
                      try {
                        await api.unassignLessons([lesson.id], a.class_id)
                        setLesson({ ...lesson, assigns: assigns.filter((x) => x.class_id !== a.class_id) })
                        toast.show('이 반에서 뺐어요')
                      } catch (e) { setErr(errMsg(e)) }
                    }}>이 반에서 빼기</button>
                  </div>
                  <div className="stack" style={{ gap: 8 }}>
                    <div className="field"><label htmlFor={`d-${a.class_id}`}>수업 날짜</label>
                      <input id={`d-${a.class_id}`} type="date" className="input" value={a.lesson_date} onChange={(e) => e.target.value && patchAssign(a.class_id, { lesson_date: e.target.value })} /></div>
                    <div className="field"><label htmlFor={`u-${a.class_id}`}>영상 마감 (비우면 없음)</label>
                      <input id={`u-${a.class_id}`} type="datetime-local" className="input" value={toLocal(a.video_due)} onChange={(e) => patchAssign(a.class_id, { video_due: fromLocal(e.target.value) })} /></div>
                  </div>
                </div>
              ))}
            </section>
            <section className="card stack">
              <div className="between">
                <b>{lesson.kind === 'study' ? '스터디 문제' : '복습 보너스 문제 (선택)'} {qs.length}개</b>
                <button className="btn sm" onClick={() => setPicking(true)}>+ 문제 은행에서 추가</button>
              </div>
              <p className="tiny muted" style={{ lineHeight: 1.5 }}>{lesson.kind === 'study' ? '' : '학생이 원하면 풀어 보는 선택 문제예요. 안 풀어도 복습 완료에 영향이 없어요. '}학생은 틀린 문제를 반복해서 풀고, 문제마다 2번 연속 맞히면 통과해요. 다 고른 뒤 ‘저장’을 눌러 주세요.</p>
              {qs.length === 0 && <div className="empty">문제 은행에서 이번 수업에 맞는 문제를 골라 주세요.</div>}
              {qs.map((q, i) => (
                <QuestionCard key={q.id} q={q} n={i + 1} words={wordMap} actions={<button className="btn sm ghost" onClick={() => { setQs(qs.filter((x) => x.id !== q.id)); setDirty(true) }}>빼기</button>} />
              ))}
            </section>
          </div>
        )}

        {tab === 'students' && (
          <StudentsTab lesson={lesson} students={students} cname={cname} multi={assigns.length > 1} qCount={qs.length} video={video} study={study} ext={ext}
            onExtend={async (sid, due) => {
              try {
                await api.setExtension(lesson.id, sid, due)
                setExt((x) => [...x.filter((e) => e.student_id !== sid), ...(due ? [{ lesson_id: lesson.id, student_id: sid, due }] : [])])
                toast.show(due ? '마감을 연장했어요' : '연장을 취소했어요')
              } catch (e) {
                setErr(errMsg(e))
              }
            }} />
        )}
      </main>
      {picking && (
        <BankPicker bank={bank.filter((b) => b.kind !== 'meaning' && !qs.some((q) => q.id === b.id))} words={wordMap} onClose={() => setPicking(false)}
          onPick={(p) => { setQs([...qs, ...p]); setDirty(true); setPicking(false) }} />
      )}
      {applying && (
        <ApplyModal classes={classes} count={1} already={(cid) => (assigns.some((a) => a.class_id === cid) ? 1 : 0)} onClose={() => setApplying(false)}
          onApply={async (cids, date, due) => {
            try {
              await api.assignLessons([lesson.id], cids, date, due)
              const g = await api.getLesson(lesson.id)
              setLesson({ ...lesson, assigns: g.lesson.assigns })
              setApplying(false)
              toast.show(`${cids.length}개 반 학생들에게 보여요`)
            } catch (e) {
              setErr(errMsg(e))
              setApplying(false)
            }
          }} />
      )}
      {delAsk && (
        <Modal title="수업을 삭제할까요?" onClose={() => setDelAsk(false)}>
          <p className="small">학생들의 시청 기록과 스터디 기록도 함께 지워져요.</p>
          <button className="btn danger block" onClick={async () => { await api.deleteLesson(lesson.id); nav('/t/lessons') }}>삭제</button>
        </Modal>
      )}
      {toast.node}
    </>
  )
}

function StudentsTab({ lesson, students, cname, multi, qCount, video, study, ext, onExtend }: {
  lesson: Lesson; students: { e: Enrollment; a: LessonAssign }[]; cname: (id: string) => string; multi: boolean; qCount: number; video: VideoProgress[]; study: StudyProgressRow[]; ext: LessonExtension[]
  onExtend: (studentId: string, due: string | null) => void
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const [val, setVal] = useState('')
  const now = Date.now()
  const rows = students.map(({ e, a }) => {
    const v = video.find((x) => x.student_id === e.student_id)
    const sc = study.filter((x) => x.student_id === e.student_id && x.cleared).length
    const tries = study.filter((x) => x.student_id === e.student_id).reduce((s, x) => s + x.tries, 0)
    const x = ext.find((y) => y.student_id === e.student_id)
    const due = x?.due ?? a.video_due
    const videoDone = !lesson.video_url || !!v?.completed
    const late = !!due && Date.parse(due) < now && !videoDone
    return { e, a, v, sc, tries, x, due, videoDone, late }
  })
  const doneCount = rows.filter((r) => r.videoDone && (qCount === 0 || r.sc >= qCount)).length
  return (
    <section className="stack">
      <div className="report-stats" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
        <div className="stat"><span className="tiny muted">복습 완료</span><b>{doneCount}/{rows.length}명</b></div>
        {lesson.video_url && (
          <>
            <div className="stat"><span className="tiny muted">영상 시청 완료</span><b>{rows.filter((r) => r.v?.completed).length}/{rows.length}명</b><span className="tiny muted">90% 이상 보면 완료</span></div>
            <div className="stat"><span className="tiny muted">평균 시청률</span><b>{rows.length ? Math.round(rows.reduce((s, r) => s + (r.v?.completed ? 100 : r.v ? videoPct(r.v.watched_seconds, r.v.duration) : 0), 0) / rows.length) : 0}%</b><span className="tiny muted">안 본 학생 {rows.filter((r) => !r.v).length}명</span></div>
          </>
        )}
      </div>
      <div className="table-wrap">
        <table className="list">
          <thead><tr><th>이름</th>{multi && <th>반</th>}{lesson.video_url && <><th>영상 시청</th><th>본 시간</th></>}{qCount > 0 && <th>{lesson.kind === 'study' ? '스터디' : '보너스 문제'}</th>}<th>마감</th><th /></tr></thead>
          <tbody>
            {rows.map(({ e, a, v, sc, tries, x, due, late }) => (
              <tr key={e.id}>
                <td className="bold">{e.student?.name}</td>
                {multi && <td className="muted">{cname(a.class_id)}</td>}
                {lesson.video_url && (
                  <>
                    <td style={{ minWidth: 150 }}>
                      {v ? (
                        <div className="stack" style={{ gap: 4 }}>
                          <span className="row" style={{ gap: 6 }}>
                            <b style={{ color: v.completed ? 'var(--ok)' : 'var(--indigo)' }}>{v.completed ? 100 : videoPct(v.watched_seconds, v.duration)}%</b>
                            {v.completed && <span className="chip green">완료</span>}
                          </span>
                          <Bar value={v.completed ? 100 : videoPct(v.watched_seconds, v.duration)} thin color={v.completed ? 'var(--ok)' : undefined} />
                        </div>
                      ) : <span className="muted">안 봄</span>}
                    </td>
                    <td className="muted">
                      {v ? `${mmss(v.watched_seconds)} / ${mmss(v.duration)}` : '-'}
                      {v && <div className="tiny">마지막 {new Date(v.updated_at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' })}</div>}
                    </td>
                  </>
                )}
                {qCount > 0 && <td>{sc >= qCount ? <span className="chip green">통과 {sc}/{qCount}</span> : `${sc}/${qCount}`}{tries > 0 && <span className="tiny muted"> · {tries}번 풀이</span>}</td>}
                <td>
                  {due ? new Date(due).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : <span className="muted">없음</span>}
                  {x && <span className="chip indigo" style={{ marginLeft: 6 }}>연장</span>}
                  {late && <span className="chip red" style={{ marginLeft: 6 }}>마감 지남</span>}
                </td>
                <td>
                  {editing === e.student_id ? (
                    <span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                      <input type="datetime-local" className="input" style={{ height: 36 }} value={val} onChange={(ev) => setVal(ev.target.value)} aria-label="연장 마감" />
                      <button className="btn sm primary" disabled={!val} onClick={() => { onExtend(e.student_id, fromLocal(val)); setEditing(null) }}>확인</button>
                      <button className="btn sm ghost" onClick={() => setEditing(null)}>취소</button>
                    </span>
                  ) : (
                    <span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                      <button className="btn sm" onClick={() => { setEditing(e.student_id); setVal(toLocal(new Date(Math.max(Date.now(), due ? Date.parse(due) : 0) + 3 * 86400000).toISOString())) }}>마감 연장</button>
                      {x && <button className="btn sm ghost" onClick={() => onExtend(e.student_id, null)}>연장 취소</button>}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <div className="empty">적용된 반에 재원생이 없어요. ‘수업 내용’ 탭에서 반에 적용해 주세요.</div>}
      </div>
    </section>
  )
}

/** 이 수업 복습 안에 들어가는 숙제 (교재 숙제 등). 학생은 수업 복습 안에서 사진으로 인증해요 */
function LessonHomework({ lesson, hws, cname, onLink }: { lesson: Lesson; hws: HomeworkSummary[]; cname: (id: string) => string; onLink: (hid: string, on: boolean) => void }) {
  const nav = useNavigate()
  const [pick, setPick] = useState('')
  const inside = hws.filter((h) => h.lesson_id === lesson.id)
  const classIds = new Set((lesson.assigns ?? []).map((a) => a.class_id))
  const n = dayNo(lesson.title)
  // 아직 어느 수업에도 안 들어간 숙제. 같은 Day 번호인 숙제를 먼저 보여요
  const free = hws
    .filter((h) => !h.lesson_id && (classIds.size === 0 || classIds.has(h.class_id)))
    .sort((a, b) => Number(n != null && dayNo(b.title) === n) - Number(n != null && dayNo(a.title) === n))
  const suggest = free.filter((h) => n != null && dayNo(h.title) === n)
  return (
    <section className="card stack">
      <div className="between">
        <b>이 수업의 숙제 {inside.length}개</b>
        <button className="btn sm" onClick={() => nav('/t/homework')}>+ 새 숙제 내기</button>
      </div>
      <p className="tiny muted" style={{ lineHeight: 1.5 }}>여기 넣은 숙제(교재 숙제 등)는 학생 화면의 이 수업 복습 안에 보여요. 학생은 사진을 찍어 인증하고, 인증하면 답지가 열려요. 수업에 출석한 학생은 바로 열리고, 결석한 학생은 영상을 끝까지 봐야 열려요.</p>
      {inside.length === 0 && <div className="empty">아직 이 수업에 넣은 숙제가 없어요.</div>}
      {inside.map((h) => (
        <div key={h.id} className="card tight between" style={{ gap: 8 }}>
          <div className="grow" style={{ minWidth: 0 }}>
            <Link to={`/t/homework/${h.id}`} className="bold">{h.title}</Link>
            <div className="tiny muted">{cname(h.class_id) || h.class_name} · 인증 {h.submitted}/{h.active}명</div>
          </div>
          <button className="btn sm ghost" onClick={() => onLink(h.id, false)}>빼기</button>
        </div>
      ))}
      {suggest.map((h) => (
        <div key={h.id} className="card tight between" style={{ gap: 8, background: 'var(--indigo-soft)', borderColor: 'transparent' }}>
          <div className="grow" style={{ minWidth: 0 }}>
            <span className="bold">{h.title}</span>
            <div className="tiny muted">{cname(h.class_id) || h.class_name} · 같은 Day 숙제예요. 이 수업 안에 넣을까요?</div>
          </div>
          <button className="btn sm primary" onClick={() => onLink(h.id, true)}>넣기</button>
        </div>
      ))}
      {free.length > suggest.length && (
        <div className="row" style={{ gap: 8 }}>
          <select className="input grow" aria-label="이미 낸 숙제 넣기" value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">이미 낸 숙제 넣기…</option>
            {free.filter((h) => !suggest.includes(h)).map((h) => <option key={h.id} value={h.id}>{h.title} · {cname(h.class_id) || h.class_name}</option>)}
          </select>
          <button className="btn sm" disabled={!pick} onClick={() => { onLink(pick, true); setPick('') }}>넣기</button>
        </div>
      )}
    </section>
  )
}
