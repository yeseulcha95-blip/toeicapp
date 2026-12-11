import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../lib/api'
import type { ClassRow, ClassSheet, Enrollment, SheetKind } from '../lib/types'
import { TeacherHeader } from './TeacherHome'
import { Icon, useToast } from '../components/ui'
import { PhotoViewer } from '../components/PhotoViewer'
import { addDays, errMsg, kstDate } from '../lib/util'
import { lessonDateLabel } from './StudentLessons'
import { SHEET_NAME, WORD_SHEET_TOTAL, sheetStatus } from './ClassSheets'
import { KeyBox } from './ClassSheetsTeacher'

const KINDS: SheetKind[] = ['word', 'quiz']

/** 선생님: 수업 시험지 실시간 현황 (반 · 날짜) */
export default function TeacherSheets() {
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const today = kstDate()
  const date = params.get('date') || today
  const [classes, setClasses] = useState<ClassRow[]>([])
  const [enrolls, setEnrolls] = useState<Enrollment[]>([])
  const [days, setDays] = useState<string[]>([])
  const [sheets, setSheets] = useState<ClassSheet[] | null>(null)
  const [day, setDay] = useState<number | null>(null)
  const [at, setAt] = useState<Date | null>(null)
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  const [showKeys, setShowKeys] = useState(false)
  const [viewer, setViewer] = useState<{ urls: string[]; i: number } | null>(null)
  const [err, setErr] = useState('')
  const seen = useRef<Map<string, string> | null>(null)
  const [todayClass, setTodayClass] = useState('')
  // 반을 안 골랐으면: 오늘 수업이 있는 반 → 첫 번째 반
  const cid = params.get('class') || todayClass || classes[0]?.id || ''
  const cls = classes.find((c) => c.id === cid)
  const set = (k: string, v: string) => setParams((p) => { const n = new URLSearchParams(p); n.set(k, v); return n }, { replace: true })

  useEffect(() => {
    Promise.all([api.listClasses(), api.listTeacherEnrollments()]).then(([c, e]) => {
      setClasses(c)
      setEnrolls(e)
      if (c.length > 1) {
        Promise.all(c.map((x) => api.listClassDays(x.id, today, today).then((d) => (d.length ? x.id : '')).catch(() => '')))
          .then((ids) => setTodayClass(ids.find(Boolean) ?? ''))
      }
    }).catch((e) => setErr(errMsg(e)))
  }, [])

  // 반이나 날짜가 바뀌면 처음부터
  useEffect(() => {
    seen.current = null
    setSheets(null)
    setFresh(new Set())
    if (!cid) return
    api.listWordSchedule(cid, date, date).then((w) => setDay(w[0]?.day ?? null)).catch(() => setDay(null))
    const from = addDays(date, -45)
    api.listClassDays(cid, from, addDays(date, 45)).then(setDays).catch(() => setDays([]))
  }, [cid, date])

  const load = useCallback(async () => {
    if (!cid) return
    try {
      const s = await api.listClassSheets(cid, date)
      // 새로 들어오거나 바뀐 시험지는 잠깐 강조
      const sig = new Map(s.map((x) => [x.id, `${x.submitted_at}|${x.graded_at}|${x.score}|${x.passed}`]))
      if (seen.current) {
        const changed = s.filter((x) => seen.current!.get(x.id) !== sig.get(x.id)).map((x) => x.student_id)
        if (changed.length) {
          setFresh((f) => new Set([...f, ...changed]))
          window.setTimeout(() => setFresh((f) => new Set([...f].filter((id) => !changed.includes(id)))), 6000)
        }
      }
      seen.current = sig
      setSheets(s)
      setAt(new Date())
      setErr('')
    } catch (e) {
      setErr(errMsg(e))
    }
  }, [cid, date])
  useEffect(() => {
    load()
    if (!cid) return
    return api.subscribeClassSheets(cid, load)
  }, [cid, load])

  const active = useMemo(() => enrolls.filter((e) => e.class_id === cid && e.status === 'active')
    .sort((a, b) => (a.student?.name ?? '').localeCompare(b.student?.name ?? '', 'ko')), [enrolls, cid])
  const of = (sid: string, k: SheetKind) => sheets?.find((s) => s.student_id === sid && s.kind === k)
  const count = (k: SheetKind, f: (s: ClassSheet) => boolean) => active.filter((e) => { const s = of(e.student_id, k); return !!s && f(s) }).length
  const wordGraded = active.map((e) => of(e.student_id, 'word')).filter((s): s is ClassSheet => !!s?.graded_at)
  const avg = wordGraded.length ? Math.round((wordGraded.reduce((a, s) => a + (s.score ?? 0), 0) / wordGraded.length) * 10) / 10 : null
  const classDay = days.includes(date)
  // 가까운 수업 날로 옮기기
  const prevDay = [...days].reverse().find((d) => d < date)
  const nextDay = days.find((d) => d > date)

  return (
    <>
      <TeacherHeader />
      <main className="wide">
        <div className="between" style={{ alignItems: 'flex-end', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 800 }}>수업 시험지</h1>
            <div className="small muted">학생이 단어·퀴즈 시험지를 올리고 점수를 적으면 바로 여기에 떠요.</div>
          </div>
          <span className="live-dot" aria-live="polite"><span className="dot" />실시간{at ? ` · ${at.toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit', second: '2-digit' })}` : ''}</span>
        </div>

        {classes.length > 1 && (
          <div className="seg" role="tablist" style={{ flexWrap: 'wrap' }}>
            {classes.map((c) => (
              <button key={c.id} role="tab" aria-selected={c.id === cid} className={c.id === cid ? 'on' : ''} onClick={() => set('class', c.id)}>{c.name}</button>
            ))}
          </div>
        )}

        <div className="card sheet-date">
          <button className="icon-btn" aria-label="이전 수업 날" disabled={!prevDay} onClick={() => prevDay && set('date', prevDay)}>{Icon.back(20)}</button>
          <div className="grow center">
            <b style={{ fontSize: 17 }}>{lessonDateLabel(date)}</b>
            <div className="tiny muted">
              {classDay ? '수업 날' : days.length ? '수업 없는 날' : '수업 날짜 미정'}{day != null ? ` · 단어 Day ${day}` : ''}
              {date !== today && <> · <button type="button" className="link-btn" onClick={() => set('date', today)}>오늘로</button></>}
            </div>
          </div>
          <button className="icon-btn" aria-label="다음 수업 날" disabled={!nextDay} onClick={() => nextDay && set('date', nextDay)}>{Icon.next(20)}</button>
        </div>

        <div className="sheet-stats">
          <div className="card"><span className="tiny muted">단어 시험지 제출</span><b>{count('word', () => true)}<small>/{active.length}명</small></b></div>
          <div className="card"><span className="tiny muted">단어 평균 ({wordGraded.length}명 채점)</span><b>{avg ?? '-'}<small>/{WORD_SHEET_TOTAL}</small></b></div>
          <div className="card"><span className="tiny muted">퀴즈 시험지 제출</span><b>{count('quiz', () => true)}<small>/{active.length}명</small></b></div>
          <div className="card"><span className="tiny muted">퀴즈 통과 · 불통과</span><b><span style={{ color: 'var(--ok)' }}>{count('quiz', (s) => s.passed === true)}</span><small> · </small><span style={{ color: 'var(--red)' }}>{count('quiz', (s) => s.passed === false)}</span></b></div>
        </div>

        <div className="between">
          <b>학생별 현황</b>
          {cls && <button className={`btn sm ${showKeys ? 'primary' : ''}`} onClick={() => setShowKeys(!showKeys)}>{Icon.file(14)} {showKeys ? '답지 닫기' : '이 날 답지 올리기'}</button>}
        </div>
        {showKeys && cls && (
          <div className="sheet-keys">
            {KINDS.map((k) => <KeyBox key={`${cid}-${date}-${k}`} cls={cls} date={date} kind={k} day={day} toast={toast.show} />)}
          </div>
        )}
        {err && <div className="error">{err}</div>}
        {!sheets && !err && <div className="muted center">불러오는 중…</div>}
        {sheets && active.length === 0 && <div className="empty">이 반에 재원생이 없어요.</div>}
        {sheets && active.length > 0 && (
          <div className="sheet-board">
            {active.map((e) => (
              <div key={e.id} className={`card sheet-row ${fresh.has(e.student_id) ? 'fresh' : ''}`}>
                <div className="between">
                  <b>{e.student?.name}</b>
                  {fresh.has(e.student_id) && <span className="chip orange">방금 올림</span>}
                </div>
                {KINDS.map((k) => {
                  const s = of(e.student_id, k)
                  const st = sheetStatus(s)
                  return (
                    <div key={k} className="sheet-line">
                      <span className="small bold kind">{k === 'word' ? '단어' : '퀴즈'}</span>
                      <span className="thumbs">
                        {s ? (
                          <>
                            {s.photo_urls.slice(0, 1).map((u) => <button key={u} type="button" aria-label={`${e.student?.name} ${SHEET_NAME[k]} 푼 사진`} onClick={() => setViewer({ urls: s.photo_urls, i: 0 })}><img src={u} alt="" /><span>푼</span></button>)}
                            {s.graded_urls.slice(0, 1).map((u) => <button key={u} type="button" aria-label={`${e.student?.name} ${SHEET_NAME[k]} 채점 사진`} onClick={() => setViewer({ urls: s.graded_urls, i: 0 })}><img src={u} alt="" /><span>채점</span></button>)}
                          </>
                        ) : <span className="tiny muted">아직 안 냄</span>}
                      </span>
                      <span className={`chip ${s ? st.tone : ''} result`}>{s ? st.text : '미제출'}</span>
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        )}
      </main>
      {viewer && <PhotoViewer urls={viewer.urls} start={viewer.i} onClose={() => setViewer(null)} />}
      {toast.node}
    </>
  )
}
