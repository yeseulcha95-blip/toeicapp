import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../lib/api'
import type { ClassRow, Enrollment, Lesson, LessonExtension, Question, StudyProgressRow, VideoProgress, Word } from '../lib/types'
import { TeacherHeader } from './TeacherHome'
import { BankPicker, fromLocal, toLocal } from './TeacherTestEdit'
import { Modal, useToast } from '../components/ui'
import { QuestionCard } from '../components/QuestionUI'
import { VideoPlayer, isVideoFile, mmss, youtubeId } from '../components/VideoPlayer'
import { lessonDateLabel } from './StudentLessons'
import { videoPct } from '../lib/lesson'
import { errMsg, kstDate } from '../lib/util'

/** 선생님: 수업 복습 목록 */
export default function TeacherLessons() {
  const nav = useNavigate()
  const [lessons, setLessons] = useState<Lesson[] | null>(null)
  const [classes, setClasses] = useState<ClassRow[]>([])
  const [err, setErr] = useState('')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    Promise.all([api.listLessons(), api.listClasses()])
      .then(([l, c]) => {
        setLessons(l)
        setClasses(c)
      })
      .catch((e) => setErr(errMsg(e)))
  }, [])

  const cname = (id: string) => classes.find((c) => c.id === id)?.name ?? ''

  return (
    <>
      <TeacherHeader />
      <main className="wide">
        <div className="between" style={{ alignItems: 'flex-end' }}>
          <div>
            <h1 style={{ fontSize: 26, fontWeight: 800 }}>수업 복습</h1>
            <div className="small muted">수업마다 자료·영상·스터디 문제를 올리면 반 학생들의 ‘수업 복습’에 보여요.</div>
          </div>
          <button className="btn primary" onClick={() => setCreating(true)} disabled={classes.length === 0}>+ 수업 올리기</button>
        </div>
        {err && <div className="error">{err}</div>}
        {lessons && lessons.length === 0 && <div className="empty card">아직 올린 수업이 없어요. ‘수업 올리기’로 시작해 보세요.</div>}
        {lessons && lessons.length > 0 && (
          <div className="table-wrap">
            <table className="list">
              <thead><tr><th>수업 날짜</th><th>제목</th><th>반</th><th>영상</th><th>마감</th><th>상태</th></tr></thead>
              <tbody>
                {lessons.map((l) => (
                  <tr key={l.id} style={{ cursor: 'pointer' }} onClick={() => nav(`/t/lessons/${l.id}`)}>
                    <td>{lessonDateLabel(l.lesson_date)}</td>
                    <td className="bold"><Link to={`/t/lessons/${l.id}`}>{l.title}</Link></td>
                    <td className="muted">{cname(l.class_id)}</td>
                    <td>{l.video_url ? '있음' : <span className="muted">-</span>}</td>
                    <td>{l.video_due ? new Date(l.video_due).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : <span className="muted">없음</span>}</td>
                    <td>{l.status === 'published' ? <span className="chip indigo">공개</span> : <span className="chip">작성 중</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
      {creating && <CreateLesson classes={classes} onClose={() => setCreating(false)} onDone={(l) => nav(`/t/lessons/${l.id}`)} />}
    </>
  )
}

function CreateLesson({ classes, onClose, onDone }: { classes: ClassRow[]; onClose: () => void; onDone: (l: Lesson) => void }) {
  const [cls, setCls] = useState(classes[0]?.id ?? '')
  const [date, setDate] = useState(kstDate())
  const [title, setTitle] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function go() {
    if (!title.trim()) return setErr('제목을 입력해 주세요.')
    setBusy(true)
    try {
      onDone(await api.createLesson({ class_id: cls, lesson_date: date, title: title.trim().slice(0, 80) }))
    } catch (e) {
      setErr(errMsg(e))
      setBusy(false)
    }
  }
  return (
    <Modal title="수업 올리기" onClose={onClose}>
      <div className="field"><label htmlFor="lc">반</label>
        <select id="lc" className="input" value={cls} onChange={(e) => setCls(e.target.value)}>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      </div>
      <div className="field"><label htmlFor="ld">수업 날짜</label><input id="ld" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
      <div className="field"><label htmlFor="lt">제목</label><input id="lt" className="input" value={title} maxLength={80} placeholder="예: Day 3 수업 복습 · Part 5 품사" onChange={(e) => setTitle(e.target.value)} /></div>
      {err && <div className="error">{err}</div>}
      <button className="btn primary block" disabled={busy} onClick={go}>만들고 내용 채우기</button>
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
  const [err, setErr] = useState('')
  const [dirty, setDirty] = useState(false)

  async function load() {
    try {
      const [g, c, e, b, w] = await Promise.all([api.getLesson(id), api.listClasses(), api.listTeacherEnrollments(), api.listQuestions(), api.listWords()])
      setLesson(g.lesson)
      setQs(g.questions)
      setExt(g.extensions)
      setVideo(g.video)
      setStudy(g.study)
      setClasses(c)
      setEnrolls(e)
      setBank(b)
      setWords(w)
      setDirty(false)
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

  async function save(publish?: boolean) {
    if (!lesson) return
    if (!lesson.title.trim()) return setErr('제목을 입력해 주세요.')
    const url = lesson.video_url.trim()
    if (url && !youtubeId(url) && !isVideoFile(url) && !/^https?:\/\//.test(url)) return setErr('영상 주소는 https:// 로 시작하는 링크로 넣어 주세요.')
    setErr('')
    try {
      const status = publish === undefined ? lesson.status : publish ? 'published' : 'draft'
      await api.updateLesson(lesson.id, {
        class_id: lesson.class_id, lesson_date: lesson.lesson_date, title: lesson.title.trim().slice(0, 80), body: lesson.body,
        video_url: url, video_due: lesson.video_due, status,
      })
      await api.setLessonQuestions(lesson.id, qs.map((q) => q.id))
      setLesson({ ...lesson, status, video_url: url })
      setDirty(false)
      toast.show(publish ? '학생들에게 공개했어요' : publish === false ? '비공개로 바꿨어요' : '저장했어요')
    } catch (e) {
      setErr(errMsg(e))
    }
  }

  const students = enrolls.filter((e) => e.class_id === lesson.class_id && e.status === 'active')
  const yt = youtubeId(lesson.video_url)

  return (
    <>
      <TeacherHeader />
      <main className="wide">
        <div className="between" style={{ alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <Link to="/t/lessons" className="small">‹ 수업 복습 목록</Link>
            <h1 style={{ fontSize: 24, fontWeight: 800, marginTop: 4 }}>{lesson.title || '(제목 없음)'}</h1>
            <div className="small muted">{classes.find((c) => c.id === lesson.class_id)?.name} · {lessonDateLabel(lesson.lesson_date)} · {lesson.status === 'published' ? '학생에게 공개 중' : '작성 중 (학생에게 안 보여요)'}</div>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn sm danger" onClick={() => setDelAsk(true)}>삭제</button>
            <button className="btn sm" disabled={!dirty} onClick={() => save()}>저장</button>
            {lesson.status === 'published'
              ? <button className="btn sm" onClick={() => save(false)}>비공개로</button>
              : <button className="btn sm primary" onClick={() => save(true)}>저장하고 공개</button>}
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
              <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                <div className="field grow"><label htmlFor="ec">반</label>
                  <select id="ec" className="input" value={lesson.class_id} onChange={(e) => set('class_id', e.target.value)}>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
                </div>
                <div className="field"><label htmlFor="ed">수업 날짜</label><input id="ed" type="date" className="input" value={lesson.lesson_date} onChange={(e) => set('lesson_date', e.target.value)} /></div>
              </div>
              <div className="field"><label htmlFor="et">제목</label><input id="et" className="input" maxLength={80} value={lesson.title} onChange={(e) => set('title', e.target.value)} /></div>
              <div className="field"><label htmlFor="eb">수업 자료 (글, 링크)</label>
                <textarea id="eb" className="input" rows={8} style={{ height: 'auto', padding: 12, lineHeight: 1.6 }} value={lesson.body} placeholder={'오늘 수업 정리, 숙제, 참고 링크 등을 적어 주세요.\n링크(https://...)는 학생 화면에서 눌러서 열 수 있어요.'} onChange={(e) => set('body', e.target.value)} />
              </div>
              <div className="field"><label htmlFor="ev">수업 영상 링크</label><input id="ev" className="input" value={lesson.video_url} placeholder="유튜브 링크 (https://youtu.be/...) 또는 영상 파일(.mp4) 주소" onChange={(e) => set('video_url', e.target.value)} />
                <span className="tiny muted">유튜브는 ‘일부 공개’로 올리면 링크가 있는 학생만 볼 수 있어요. 시청 기록은 유튜브 링크와 mp4 파일에서 남아요.</span>
              </div>
              {lesson.video_url.trim() && (yt || isVideoFile(lesson.video_url)) && <VideoPlayer url={lesson.video_url} startAt={0} onProgress={() => {}} />}
              <div className="field"><label htmlFor="eu">영상 시청 마감 (비우면 마감 없음)</label>
                <input id="eu" type="datetime-local" className="input" value={toLocal(lesson.video_due)} onChange={(e) => set('video_due', fromLocal(e.target.value))} />
                <span className="tiny muted">마감 사흘 전부터 학생 홈에 알림이 떠요. 학생별 연장은 ‘학생 현황’에서 할 수 있어요.</span>
              </div>
            </section>
            <section className="card stack">
              <div className="between">
                <b>스터디 문제 {qs.length}개</b>
                <button className="btn sm" onClick={() => setPicking(true)}>+ 문제 은행에서 추가</button>
              </div>
              <p className="tiny muted" style={{ lineHeight: 1.5 }}>학생은 틀린 문제를 반복해서 풀고, 문제마다 2번 연속 맞히면 통과해요.</p>
              {qs.length === 0 && <div className="empty">문제 은행에서 이번 수업에 맞는 문제를 골라 주세요.</div>}
              {qs.map((q, i) => (
                <QuestionCard key={q.id} q={q} n={i + 1} words={wordMap} actions={<button className="btn sm ghost" onClick={() => { setQs(qs.filter((x) => x.id !== q.id)); setDirty(true) }}>빼기</button>} />
              ))}
            </section>
          </div>
        )}

        {tab === 'students' && (
          <StudentsTab lesson={lesson} students={students} qCount={qs.length} video={video} study={study} ext={ext}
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

function StudentsTab({ lesson, students, qCount, video, study, ext, onExtend }: {
  lesson: Lesson; students: Enrollment[]; qCount: number; video: VideoProgress[]; study: StudyProgressRow[]; ext: LessonExtension[]
  onExtend: (studentId: string, due: string | null) => void
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const [val, setVal] = useState('')
  const now = Date.now()
  const rows = students.map((e) => {
    const v = video.find((x) => x.student_id === e.student_id)
    const sc = study.filter((x) => x.student_id === e.student_id && x.cleared).length
    const tries = study.filter((x) => x.student_id === e.student_id).reduce((s, x) => s + x.tries, 0)
    const x = ext.find((y) => y.student_id === e.student_id)
    const due = x?.due ?? lesson.video_due
    const videoDone = !lesson.video_url || !!v?.completed
    const late = !!due && Date.parse(due) < now && !videoDone
    return { e, v, sc, tries, x, due, videoDone, late }
  })
  const doneCount = rows.filter((r) => r.videoDone && (qCount === 0 || r.sc >= qCount)).length
  return (
    <section className="stack">
      <div className="small muted">복습 완료 {doneCount}/{rows.length}명 · 영상은 90% 이상 보면 완료</div>
      <div className="table-wrap">
        <table className="list">
          <thead><tr><th>이름</th>{lesson.video_url && <><th>영상 시청</th><th>본 시간</th></>}{qCount > 0 && <th>스터디</th>}<th>마감</th><th /></tr></thead>
          <tbody>
            {rows.map(({ e, v, sc, tries, x, due, late }) => (
              <tr key={e.id}>
                <td className="bold">{e.student?.name}</td>
                {lesson.video_url && (
                  <>
                    <td>{v?.completed ? <span className="chip green">완료</span> : v ? `${videoPct(v.watched_seconds, v.duration)}%` : <span className="muted">안 봄</span>}</td>
                    <td className="muted">{v ? `${mmss(v.watched_seconds)} / ${mmss(v.duration)}` : '-'}</td>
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
        {rows.length === 0 && <div className="empty">이 반에 재원생이 없어요.</div>}
      </div>
    </section>
  )
}
