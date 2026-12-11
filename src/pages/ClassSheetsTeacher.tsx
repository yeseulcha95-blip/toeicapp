import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import type { AnswerFile, ClassRow, ClassSheet, Enrollment, SheetKind } from '../lib/types'
import { AnswerKeyEditor } from '../components/AnswerKey'
import { Icon, Modal } from '../components/ui'
import { PhotoStrip, PhotoViewer } from '../components/PhotoViewer'
import { errMsg } from '../lib/util'
import { SHEET_NAME, WORD_SHEET_TOTAL, sheetStatus } from './ClassSheets'

const KINDS: SheetKind[] = ['word', 'quiz']

/** 선생님: 그날 답지 한 칸 (단어 / 퀴즈) */
export function KeyBox({ cls, date, kind, day, toast }: { cls: ClassRow; date: string; kind: SheetKind; day: number | null; toast: (m: string) => void }) {
  const [files, setFiles] = useState<AnswerFile[]>([])
  const [text, setText] = useState('')
  const [saved, setSaved] = useState<{ n: string; t: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => {
    api.getClassSheetKey(cls.id, date, kind).then((k) => {
      setFiles(k?.files ?? [])
      setText(k?.answer_text ?? '')
      setSaved({ n: (k?.files ?? []).map((f) => f.path).join('|'), t: k?.answer_text ?? '' })
    }).catch((e) => setErr(errMsg(e)))
  }, [cls.id, date, kind])
  const dirty = !!saved && (files.map((f) => f.path).join('|') !== saved.n || text.trim() !== saved.t.trim())
  const has = files.length > 0 || !!text.trim()

  async function save() {
    setBusy(true)
    setErr('')
    try {
      await api.saveClassSheetKey(cls.id, date, kind, files, text)
      setSaved({ n: files.map((f) => f.path).join('|'), t: text })
      toast(has ? `${SHEET_NAME[kind].replace('시험지', '답지')}를 저장했어요` : `${SHEET_NAME[kind].replace('시험지', '답지')}를 지웠어요`)
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="sheet-key">
      <div className="between">
        <b>{kind === 'word' ? '단어 답지' : '퀴즈 답지'}</b>
        {kind === 'word' && (day != null ? <span className="chip indigo">Day {day}</span> : <span className="tiny muted">단어 스케줄 없음</span>)}
      </div>
      <span className="tiny muted" style={{ lineHeight: 1.5 }}>
        학생이 푼 시험지를 사진으로 올리면 이 답지가 열려요.
        {kind === 'word' && (day != null ? ` 답지를 안 올리면 Day ${day} 단어 목록이 답지로 보여요.` : ' 이 날 단어 스케줄에 Day가 없어서, 답지를 올려야 학생에게 보여요.')}
      </span>
      <AnswerKeyEditor files={files} text={text} onFiles={setFiles} onText={setText} onError={setErr} />
      {err && <div className="error">{err}</div>}
      <button className="btn sm primary" disabled={busy || !dirty} onClick={save}>{busy ? '저장 중…' : dirty ? '답지 저장' : saved && (saved.n || saved.t.trim()) ? '저장됨 ✓' : '답지 저장'}</button>
    </div>
  )
}

/** 학생 한 명의 시험지 사진·결과 */
export function SheetDetail({ name, sheets, onClose }: { name: string; sheets: ClassSheet[]; onClose: () => void }) {
  const [viewer, setViewer] = useState<{ urls: string[]; i: number } | null>(null)
  return (
    <Modal title={`${name} · 수업 시험지`} onClose={onClose}>
      {KINDS.map((k) => {
        const s = sheets.find((x) => x.kind === k)
        const st = sheetStatus(s)
        return (
          <div key={k} className="sheet-step">
            <div className="between">
              <b>{SHEET_NAME[k]}</b>
              <span className={`chip ${st.tone}`}>{st.text}</span>
            </div>
            {!s && <span className="small muted">아직 안 냈어요.</span>}
            {s && (
              <>
                <span className="tiny muted">푼 시험지 · {new Date(s.submitted_at).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' })}</span>
                <PhotoStrip urls={s.photo_urls} size={84} onOpen={(i) => setViewer({ urls: s.photo_urls, i })} />
                {s.graded_at ? (
                  <>
                    <span className="tiny muted">채점한 시험지 · {new Date(s.graded_at).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' })}</span>
                    <PhotoStrip urls={s.graded_urls} size={84} onOpen={(i) => setViewer({ urls: s.graded_urls, i })} />
                  </>
                ) : <span className="tiny muted">아직 채점 결과를 안 올렸어요.</span>}
              </>
            )}
          </div>
        )
      })}
      {viewer && <PhotoViewer urls={viewer.urls} start={viewer.i} onClose={() => setViewer(null)} />}
    </Modal>
  )
}

/** 반 화면 > 수업 날짜·출석: 고른 날의 단어·퀴즈 답지 올리기 + 학생들이 낸 시험지 */
export default function ClassSheetsTeacher({ cls, active, date, label, toast }: { cls: ClassRow; active: Enrollment[]; date: string; label: string; toast: (m: string) => void }) {
  const [sheets, setSheets] = useState<ClassSheet[] | null>(null)
  const [day, setDay] = useState<number | null>(null)
  const [err, setErr] = useState('')
  const [detail, setDetail] = useState<Enrollment | null>(null)

  const load = useCallback(async () => {
    setErr('')
    try {
      const [s, ws] = await Promise.all([api.listClassSheets(cls.id, date), api.listWordSchedule(cls.id, date, date).catch(() => [])])
      setSheets(s)
      setDay(ws[0]?.day ?? null)
    } catch (e) {
      setSheets([])
      setErr(errMsg(e))
    }
  }, [cls.id, date])
  useEffect(() => {
    load()
  }, [load])

  const of = (sid: string, k: SheetKind) => sheets?.find((s) => s.student_id === sid && s.kind === k)
  const words = active.map((e) => of(e.student_id, 'word')).filter((s): s is ClassSheet => !!s?.graded_at)
  const avg = words.length ? Math.round((words.reduce((a, s) => a + (s.score ?? 0), 0) / words.length) * 10) / 10 : null
  const quizPass = active.filter((e) => of(e.student_id, 'quiz')?.passed === true).length
  const quizDone = active.filter((e) => of(e.student_id, 'quiz')?.graded_at).length

  return (
    <section className="card stack">
      <div className="between">
        <b>{label} 수업 시험지</b>
        <Link className="btn sm" to={`/t/sheets?class=${cls.id}&date=${date}`}><span className="live-dot-mini" /> 실시간 현황</Link>
      </div>
      <div className="sheet-keys">
        {KINDS.map((k) => <KeyBox key={`${date}-${k}`} cls={cls} date={date} kind={k} day={day} toast={toast} />)}
      </div>
      {err && <div className="error">{err}</div>}
      <div className="between" style={{ flexWrap: 'wrap', gap: 6 }}>
        <b className="small">학생 제출</b>
        <span className="tiny muted">
          단어 채점 {words.length}/{active.length}명{avg != null ? ` · 평균 ${avg}/${WORD_SHEET_TOTAL}` : ''} · 퀴즈 통과 {quizPass}/{quizDone}명
        </span>
      </div>
      {active.length === 0 && <div className="empty">재원생이 없어요.</div>}
      {sheets && active.map((e) => (
        <div key={e.id} className="between plan-item">
          <b className="grow">{e.student?.name}</b>
          {KINDS.map((k) => {
            const st = sheetStatus(of(e.student_id, k))
            const s = of(e.student_id, k)
            return (
              <span key={k} className="sheet-cell">
                <span className="tiny muted">{k === 'word' ? '단어' : '퀴즈'}</span>
                {s ? (
                  <button type="button" className={`chip ${st.tone}`} onClick={() => setDetail(e)} aria-label={`${e.student?.name} ${SHEET_NAME[k]} 사진 보기`}>{Icon.image(13)} {st.text}</button>
                ) : <span className="chip">-</span>}
              </span>
            )
          })}
        </div>
      ))}
      {detail && <SheetDetail name={detail.student?.name ?? ''} sheets={(sheets ?? []).filter((s) => s.student_id === detail.student_id)} onClose={() => setDetail(null)} />}
    </section>
  )
}
