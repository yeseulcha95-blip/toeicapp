import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../lib/api'
import type { Lesson, AnswerFile, HomeworkAnswer, ClassRow, Homework, HomeworkSubmission, HomeworkSummary, HwStatus, Profile } from '../lib/types'
import { TeacherHeader } from './TeacherHome'
import { fromLocal, toLocal } from './TeacherTestEdit'
import { Bar, Icon, Modal, useToast } from '../components/ui'
import { PhotoStrip, PhotoViewer } from '../components/PhotoViewer'
import { Linkify } from './StudentLessons'
import { HwBadge, hwDue } from './StudentHomework'
import { AnswerKeyEditor, AnswerKeyView } from '../components/AnswerKey'
import { errMsg, classLabel } from '../lib/util'
import { dayNo } from '../lib/lesson'

/** 오늘 밤 10시 (한국 시간) → 마감 기본값 */
function defaultDue() {
  const d = new Date(Date.now() + 86400000)
  const ymd = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' })
  return `${ymd}T22:00`
}

/** 선생님: 숙제 목록 */
export default function TeacherHomework() {
  const nav = useNavigate()
  const [list, setList] = useState<HomeworkSummary[] | null>(null)
  const [classes, setClasses] = useState<ClassRow[]>([])
  const [err, setErr] = useState('')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    Promise.all([api.listHomework(), api.listClasses()])
      .then(([h, c]) => {
        setList(h)
        setClasses(c)
      })
      .catch((e) => setErr(errMsg(e)))
  }, [])

  return (
    <>
      <TeacherHeader />
      <main className="wide">
        <div className="between" style={{ alignItems: 'flex-end' }}>
          <div>
            <h1 style={{ fontSize: 26, fontWeight: 800 }}>숙제 인증</h1>
            <div className="small muted">숙제를 내면 학생이 앱의 ‘수업 복습’ 탭에서 숙제를 보고 사진으로 인증해요. 인증하면 학생 화면에 ‘완료’가 뜨고, 답지를 올려 두었다면 바로 열려요.</div>
          </div>
          <button className="btn primary" onClick={() => setCreating(true)} disabled={classes.length === 0}>{Icon.plus()} 숙제 내기</button>
        </div>
        {err && <div className="error">{err}</div>}
        {list && list.length === 0 && <div className="empty card">아직 낸 숙제가 없어요. ‘숙제 내기’로 시작해 보세요.</div>}
        {list && list.length > 0 && (
          <div className="table-wrap">
            <table className="list">
              <thead><tr><th>제목</th><th>반</th><th>마감</th><th style={{ minWidth: 180 }}>인증</th><th>확인 대기</th></tr></thead>
              <tbody>
                {list.map((h) => {
                  const due = hwDue(h)
                  const waiting = h.submitted - h.checked - h.redo
                  return (
                    <tr key={h.id} style={{ cursor: 'pointer' }} onClick={() => nav(`/t/homework/${h.id}`)}>
                      <td className="bold"><Link to={`/t/homework/${h.id}`}>{h.title}</Link>{h.has_answer && <span className="chip indigo" style={{ marginLeft: 6, fontSize: 11, padding: '1px 7px' }}>답지</span>}{h.lesson_id && <span className="chip indigo" style={{ marginLeft: 6, fontSize: 11, padding: '1px 7px' }}>수업 복습 안</span>}</td>
                      <td className="muted">{classLabel(classes.find((c) => c.id === h.class_id), h.class_name)}</td>
                      <td className={due.late ? 'muted' : ''}>{due.text}</td>
                      <td>
                        <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                          <div style={{ flex: 1, minWidth: 80 }}><Bar value={h.active ? (h.submitted / h.active) * 100 : 0} thin color="var(--ok)" /></div>
                          <span className="small"><b>{h.submitted}</b>/{h.active}명</span>
                        </div>
                      </td>
                      <td>{waiting > 0 ? <span className="chip orange">{waiting}명</span> : <span className="muted">-</span>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>
      {creating && <HomeworkForm classes={classes} onClose={() => setCreating(false)} onDone={(ids) => nav(ids.length === 1 ? `/t/homework/${ids[0]}` : '/t/homework', { replace: false })} />}
    </>
  )
}

/** 숙제 내기 / 고치기 */
function HomeworkForm({ classes, initial, openAnswer, onClose, onDone }: { classes: ClassRow[]; initial?: Homework; openAnswer?: boolean; onClose: () => void; onDone: (ids: string[]) => void }) {
  const [cls, setCls] = useState<Set<string>>(new Set(initial ? [initial.class_id] : classes[0] ? [classes[0].id] : []))
  const [title, setTitle] = useState(initial?.title ?? '')
  const [body, setBody] = useState(initial?.body ?? '')
  const [due, setDue] = useState(initial ? toLocal(initial.due_at) : defaultDue())
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [files, setFiles] = useState<AnswerFile[]>([])
  const [answerText, setAnswerText] = useState('')
  const [answerOpen, setAnswerOpen] = useState(!!initial?.has_answer || !!openAnswer)
  const [lessons, setLessons] = useState<Lesson[]>([])
  const [lessonId, setLessonId] = useState<string>(initial?.lesson_id ?? '')
  // 선생님이 직접 고르기 전에는 제목의 Day 번호로 수업을 자동으로 골라요 ('Day1 교재 숙제' → 'Day1 수업 복습')
  const [lessonTouched, setLessonTouched] = useState(!!initial?.lesson_id)
  const [autoPicked, setAutoPicked] = useState(false)
  useEffect(() => {
    api.listLessons().then((l) => setLessons(l.filter((x) => x.kind !== 'study'))).catch(() => {})
  }, [])
  useEffect(() => {
    if (lessonTouched) return
    const n = dayNo(title)
    const same = n == null ? [] : lessons.filter((l) => dayNo(l.title) === n)
    const pick = same.find((l) => l.assigns?.some((a) => cls.has(a.class_id))) ?? same[0]
    setLessonId(pick?.id ?? '')
    setAutoPicked(!!pick)
  }, [title, lessons, cls, lessonTouched])

  // 고칠 때는 올려 둔 답지 불러오기
  useEffect(() => {
    if (!initial?.has_answer) return
    api.getHomeworkAnswer(initial.id).then((a) => {
      if (!a) return
      setFiles(a.files)
      setAnswerText(a.answer_text)
    }).catch((e) => setErr(errMsg(e)))
  }, [initial])

  async function go() {
    if (!title.trim()) return setErr('제목을 입력해 주세요.')
    if (cls.size === 0) return setErr('반을 하나 이상 골라 주세요.')
    setBusy(true)
    setErr('')
    try {
      if (initial) {
        await api.updateHomework(initial.id, { title: title.trim().slice(0, 80), body: body.trim(), due_at: fromLocal(due), lesson_id: lessonId || null })
        if (initial.has_answer || (answerOpen && (files.length || answerText.trim()))) await api.saveHomeworkAnswer(initial.id, answerOpen ? files : [], answerOpen ? answerText : '')
        onDone([initial.id])
      } else {
        const ids: string[] = []
        for (const c of cls) {
          const id = (await api.createHomework({ class_id: c, title: title.trim().slice(0, 80), body: body.trim(), due_at: fromLocal(due), lesson_id: lessonId || null })).id
          if (answerOpen && (files.length || answerText.trim())) await api.saveHomeworkAnswer(id, files, answerText)
          ids.push(id)
        }
        onDone(ids)
      }
    } catch (e) {
      setErr(errMsg(e))
      setBusy(false)
    }
  }

  return (
    <Modal title={initial ? '숙제 고치기' : '숙제 내기'} onClose={onClose}>
      {!initial && (
        <div className="field">
          <label>반 (여러 반에 한 번에 낼 수 있어요)</label>
          <div className="row" style={{ gap: 6 }}>
            {classes.map((c) => (
              <label key={c.id} className={`pick-chip ${cls.has(c.id) ? 'on' : ''}`}>
                <input type="checkbox" checked={cls.has(c.id)} onChange={(e) => setCls((s) => { const n = new Set(s); if (e.target.checked) n.add(c.id); else n.delete(c.id); return n })} />
                {classLabel(c)}
              </label>
            ))}
          </div>
        </div>
      )}
      <div className="field"><label htmlFor="ht">제목</label><input id="ht" className="input" maxLength={80} value={title} placeholder="예: Day 3 단어 3번씩 쓰기" onChange={(e) => setTitle(e.target.value)} /></div>
      <div className="field"><label htmlFor="hb">설명 (선택)</label><textarea id="hb" className="input" style={{ height: 96, padding: 12, resize: 'vertical' }} maxLength={2000} value={body} placeholder="무엇을 해서 어떤 사진을 올리면 되는지 적어 주세요." onChange={(e) => setBody(e.target.value)} /></div>
      <div className="field">
        <label htmlFor="hl">어느 수업 복습에 넣을까요? (선택)</label>
        <select id="hl" className="input" value={lessonId} onChange={(e) => { setLessonId(e.target.value); setLessonTouched(true); setAutoPicked(false) }}>
          <option value="">연결 안 함 (모두에게 바로 열림)</option>
          {lessons.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
        </select>
        {autoPicked && lessonId && <span className="hint" style={{ color: 'var(--indigo)' }}>제목의 Day 번호를 보고 골랐어요. 다른 수업이면 바꿔 주세요.</span>}
        <span className="hint">고르면 학생 화면에서 그 수업 복습 안에 숙제가 들어가요. 수업에 출석한 학생은 바로 열리고, 결석한 학생은 수업 영상을 끝까지 봐야 열려요.</span>
      </div>
      <div className="field">
        <label htmlFor="hd">마감 (선택)</label>
        <input id="hd" type="datetime-local" className="input" value={due} onChange={(e) => setDue(e.target.value)} />
        <span className="hint">마감이 지나도 인증할 수 있고, ‘마감 뒤 제출’로 표시돼요.</span>
      </div>
      <div className="field">
        <label className="row" style={{ gap: 6, cursor: 'pointer' }}>
          <input type="checkbox" checked={answerOpen} onChange={(e) => setAnswerOpen(e.target.checked)} />
          답지 올리기 (선택)
        </label>
        <span className="hint">학생이 인증 사진을 올리면 그 학생에게만 답지가 자동으로 열려요. 인증 전에는 잠겨 있어요.</span>
        {answerOpen && <AnswerKeyEditor files={files} text={answerText} onFiles={setFiles} onText={setAnswerText} onError={setErr} />}
      </div>
      {err && <div className="error">{err}</div>}
      <button className="btn primary block" disabled={busy} onClick={go}>{busy ? '저장 중…' : initial ? '저장' : cls.size > 1 ? `${cls.size}개 반에 숙제 내기` : '숙제 내기'}</button>
    </Modal>
  )
}

type Filter = 'all' | 'waiting' | 'missing' | 'checked' | 'redo'

/** 선생님: 숙제 하나 — 학생별 인증 사진 보고 확인 */
export function TeacherHomeworkDetail() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const toast = useToast()
  const [hw, setHw] = useState<Homework | null>(null)
  const [subs, setSubs] = useState<HomeworkSubmission[]>([])
  const [students, setStudents] = useState<Profile[]>([])
  const [classes, setClasses] = useState<ClassRow[]>([])
  const [err, setErr] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [editing, setEditing] = useState<false | 'form' | 'answer'>(false)
  const [delAsk, setDelAsk] = useState(false)
  const [viewer, setViewer] = useState<{ urls: string[]; i: number } | null>(null)
  const [redo, setRedo] = useState<HomeworkSubmission | null>(null)
  const [answer, setAnswer] = useState<HomeworkAnswer | null>(null)

  const load = useCallback(async () => {
    try {
      const [g, c] = await Promise.all([api.getHomework(id), api.listClasses()])
      setAnswer(g.homework.has_answer ? await api.getHomeworkAnswer(id) : null)
      setHw(g.homework)
      setSubs(g.submissions)
      setStudents(g.students)
      setClasses(c)
    } catch (e) {
      setErr(errMsg(e))
    }
  }, [id])
  useEffect(() => {
    load()
  }, [load])

  async function review(s: HomeworkSubmission, status: HwStatus, comment: string) {
    try {
      await api.reviewHomework(s.id, status, comment)
      toast.show(status === 'checked' ? `${s.student?.name ?? '학생'} 확인 완료` : status === 'redo' ? '다시 제출을 요청했어요' : '확인을 취소했어요')
      await load()
    } catch (e) {
      toast.show(errMsg(e))
    }
  }

  if (err && !hw) return <><TeacherHeader /><main className="wide"><div className="error">{err}</div><Link to="/t/homework">숙제 목록으로</Link></main></>
  if (!hw) return <><TeacherHeader /><main className="wide muted">불러오는 중…</main></>

  const cname = classLabel(classes.find((c) => c.id === hw.class_id), '')
  const subOf = (sid: string) => subs.find((s) => s.student_id === sid) ?? null
  const rows = students.map((st) => ({ st, sub: subOf(st.id) }))
  const counts = {
    all: rows.length,
    waiting: rows.filter((r) => r.sub?.status === 'submitted').length,
    missing: rows.filter((r) => !r.sub).length,
    checked: rows.filter((r) => r.sub?.status === 'checked').length,
    redo: rows.filter((r) => r.sub?.status === 'redo').length,
  }
  const shown = rows.filter((r) =>
    filter === 'all' ? true : filter === 'missing' ? !r.sub : filter === 'waiting' ? r.sub?.status === 'submitted' : r.sub?.status === filter,
  )
  // 제출한 학생 먼저 (확인 대기 → 다시 제출 → 확인 완료), 미제출은 뒤로
  const order = (r: (typeof rows)[number]) => (!r.sub ? 3 : r.sub.status === 'submitted' ? 0 : r.sub.status === 'redo' ? 1 : 2)
  shown.sort((a, b) => order(a) - order(b) || a.st.name.localeCompare(b.st.name, 'ko'))
  const due = hwDue(hw)
  const done = counts.all - counts.missing - counts.redo

  return (
    <>
      <TeacherHeader />
      <main className="wide">
        <div className="between" style={{ alignItems: 'flex-end' }}>
          <div>
            <Link to="/t/homework" className="small">‹ 숙제 목록</Link>
            <h1 style={{ fontSize: 26, fontWeight: 800, marginTop: 4 }}>{hw.title}</h1>
            <div className="small muted">{cname} · {due.text}</div>
          </div>
          <div className="row">
            <button className="btn sm" onClick={() => setEditing('form')}>고치기</button>
            <button className="btn sm danger" onClick={() => setDelAsk(true)}>삭제</button>
          </div>
        </div>
        {hw.body && <div className="card tight"><Linkify text={hw.body} /></div>}
        {answer ? (
          <details className="card tight answer-card">
            <summary className="between">
              <span className="row" style={{ gap: 6 }}>{Icon.unlock(16)} <b>답지</b><span className="small muted">학생이 인증하면 자동으로 열려요</span></span>
              <span className="small" style={{ color: 'var(--indigo)' }}>보기</span>
            </summary>
            <AnswerKeyView answer={answer} />
          </details>
        ) : (
          <div className="card tight between small">
            <span className="row muted" style={{ gap: 6 }}>{Icon.lock(16)} 답지가 없어요. 올려 두면 학생이 인증한 뒤 바로 볼 수 있어요.</span>
            <button className="btn sm" onClick={() => setEditing('answer')}>답지 올리기</button>
          </div>
        )}
        <div className="card tight stack" style={{ gap: 8 }}>
          <div className="between"><b>완료 {done} / {counts.all}명</b><span className="small muted">확인 대기 {counts.waiting} · 다시 제출 {counts.redo} · 미제출 {counts.missing}</span></div>
          <Bar value={counts.all ? (done / counts.all) * 100 : 0} color="var(--ok)" />
        </div>
        <div className="seg" role="tablist">
          {([['all', '전체'], ['waiting', '확인 대기'], ['missing', '미제출'], ['redo', '다시 제출'], ['checked', '확인 완료']] as [Filter, string][]).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={filter === k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l} {counts[k]}</button>
          ))}
        </div>
        {shown.length === 0 && <div className="empty card">해당하는 학생이 없어요.</div>}
        <div className="hw-grid">
          {shown.map(({ st, sub }) => (
            <div key={st.id} className={`card hw-card ${sub ? '' : 'missing'}`}>
              <div className="between" style={{ gap: 8 }}>
                <span className="row" style={{ gap: 8 }}>
                  <span className="avatar" aria-hidden="true">{st.name.slice(0, 1)}</span>
                  <b>{st.name}</b>
                </span>
                <HwBadge sub={sub} due_at={hw.due_at} />
              </div>
              {sub ? (
                <>
                  <PhotoStrip urls={sub.photo_urls} size={84} onOpen={(i) => setViewer({ urls: sub.photo_urls, i })} />
                  {sub.note && <div className="small" style={{ whiteSpace: 'pre-wrap' }}>“{sub.note}”</div>}
                  <div className="tiny muted">
                    {new Date(sub.submitted_at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' })} 제출
                    {hw.due_at && sub.submitted_at > hw.due_at && <span style={{ color: 'var(--orange)' }}> · 마감 뒤</span>}
                  </div>
                  {sub.teacher_comment && <div className="teacher-note small">{sub.teacher_comment}</div>}
                  <div className="row" style={{ gap: 6 }}>
                    {sub.status !== 'checked' ? (
                      <button className="btn sm primary" onClick={() => review(sub, 'checked', sub.teacher_comment)}>{Icon.check(14)} 확인</button>
                    ) : (
                      <button className="btn sm" onClick={() => review(sub, 'submitted', '')}>확인 취소</button>
                    )}
                    {sub.status !== 'redo' && <button className="btn sm" onClick={() => setRedo(sub)}>다시 제출 요청</button>}
                    <Link className="btn sm ghost" to={`/t/chat/${st.id}`}>{Icon.chat(14)} 채팅</Link>
                  </div>
                </>
              ) : (
                <div className="row between">
                  <span className="small muted">아직 인증하지 않았어요</span>
                  <Link className="btn sm" to={`/t/chat/${st.id}`}>{Icon.chat(14)} 채팅으로 알리기</Link>
                </div>
              )}
            </div>
          ))}
        </div>
      </main>
      {editing && <HomeworkForm classes={classes} initial={hw} openAnswer={editing === 'answer'} onClose={() => setEditing(false)} onDone={() => { setEditing(false); load() }} />}
      {delAsk && (
        <Modal title="숙제 삭제" onClose={() => setDelAsk(false)}>
          <p className="small" style={{ lineHeight: 1.6 }}>‘{hw.title}’ 숙제와 학생들의 인증 기록 {subs.length}개를 지워요. 되돌릴 수 없어요.</p>
          <button className="btn danger block" onClick={async () => { try { await api.deleteHomework(hw.id); nav('/t/homework') } catch (e) { toast.show(errMsg(e)) } }}>삭제</button>
        </Modal>
      )}
      {redo && <RedoModal sub={redo} onClose={() => setRedo(null)} onSend={async (c) => { await review(redo, 'redo', c); setRedo(null) }} />}
      {viewer && <PhotoViewer urls={viewer.urls} start={viewer.i} onClose={() => setViewer(null)} />}
      {toast.node}
    </>
  )
}

function RedoModal({ sub, onClose, onSend }: { sub: HomeworkSubmission; onClose: () => void; onSend: (comment: string) => Promise<void> }) {
  const [c, setC] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Modal title={`${sub.student?.name ?? '학생'}에게 다시 제출 요청`} onClose={onClose}>
      <p className="small muted">학생 화면에서 이 숙제가 ‘다시 제출’로 바뀌고, 아래 말이 함께 보여요.</p>
      <textarea className="input" style={{ height: 88, padding: 12, resize: 'none' }} maxLength={500} placeholder="예: 3번씩 다 써서 다시 올려 주세요" value={c} onChange={(e) => setC(e.target.value)} autoFocus />
      <button className="btn orange block" disabled={busy} onClick={async () => { setBusy(true); await onSend(c.trim()) }}>다시 제출 요청</button>
    </Modal>
  )
}
