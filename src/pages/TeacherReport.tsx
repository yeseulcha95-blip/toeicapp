import { useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { api } from '../lib/api'
import type { StudentReport } from '../lib/types'
import { TeacherHeader } from './TeacherHome'
import { addDays, errMsg, hm, kstDate, monthRange } from '../lib/util'

type Period = 'this' | 'last' | '30' | 'all'
const PERIODS: [Period, string][] = [['this', '이번 달'], ['last', '지난 달'], ['30', '최근 30일'], ['all', '전체']]

function periodRange(p: Period, today: string, first: string): { from: string; to: string } {
  if (p === 'this') return { from: monthRange(today.slice(0, 7)).from, to: today }
  if (p === 'last') {
    const lm = addDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7)
    const r = monthRange(lm)
    return { from: r.from, to: r.to }
  }
  if (p === '30') return { from: addDays(today, -29), to: today }
  return { from: first < today ? first : today, to: today }
}

function dates(from: string, to: string) {
  const out: string[] = []
  for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d)
  return out
}

const pct = (s: number, t: number) => (t ? Math.round((s / t) * 100) : 0)

/** 한 학생의 기간별 학습 리포트 + CSV 내보내기 + 인쇄(PDF 저장) */
export default function TeacherReport() {
  const { id = '' } = useParams()
  const [qs] = useSearchParams()
  const classId = qs.get('class')
  const [rep, setRep] = useState<StudentReport | null>(null)
  const [err, setErr] = useState('')
  const [period, setPeriod] = useState<Period>('this')
  const today = kstDate()

  useEffect(() => {
    api.studentReport(id).then(setRep).catch((e) => setErr(errMsg(e)))
  }, [id])

  const data = useMemo(() => {
    if (!rep) return null
    const first = [rep.attendance[0], rep.timer[0]?.date, rep.sessions[0]?.created_at && kstDate(rep.sessions[0].created_at)].filter(Boolean).sort()[0] ?? today
    const { from, to } = periodRange(period, today, first as string)
    const inR = (d: string) => d >= from && d <= to
    const att = rep.attendance.filter(inR)
    const catt = (rep.classAttendance ?? []).filter(inR)
    const timer = rep.timer.filter((t) => inR(t.date))
    const sessions = rep.sessions.filter((s) => s.created_at && inR(kstDate(s.created_at)))
    const tests = sessions.filter((s) => s.mode === 'test')
    const recalls = sessions.filter((s) => s.mode === 'recall')
    const attempts = rep.attempts.filter((a) => inR(kstDate(a.submitted_at)))
    const planner = rep.planner.filter((p) => inR(p.date))
    const days = dates(from, to)
    const studyDays = days.filter((d) => rep.attendance.includes(d) || timer.some((t) => t.date === d) || sessions.some((s) => kstDate(s.created_at!) === d))
    const rows = days.map((d) => {
      const tm = timer.filter((t) => t.date === d).reduce((s, t) => s + t.seconds, 0)
      const ss = sessions.filter((s) => kstDate(s.created_at!) === d)
      const at = attempts.filter((a) => kstDate(a.submitted_at) === d)
      const pl = planner.filter((p) => p.date === d)
      return {
        date: d,
        att: rep.attendance.includes(d),
        catt: (rep.classAttendance ?? []).includes(d),
        minutes: Math.round(tm / 60),
        recall: ss.filter((s) => s.mode === 'recall').length,
        dayTests: ss.filter((s) => s.mode === 'test').map((s) => `${s.day ? `Day ${s.day}` : '오답'} ${s.score}/${s.total}`).join(', '),
        tTests: at.map((a) => `${rep.attempts.find((x) => x.id === a.id)?.test_title} ${a.score}/${a.total}`).join(', '),
        plan: pl.length ? `${pl.filter((p) => p.done).length}/${pl.length}` : '',
      }
    })
    return {
      from, to, days, rows, att, catt, timer, tests, recalls, attempts, planner, studyDays,
      totalSec: timer.reduce((s, t) => s + t.seconds, 0),
      autoSec: timer.filter((t) => t.source === 'auto').reduce((s, t) => s + t.seconds, 0),
      dayAvg: tests.length ? Math.round(tests.reduce((s, t) => s + pct(t.score, t.total), 0) / tests.length) : null,
      tAvg: attempts.length ? Math.round(attempts.reduce((s, a) => s + pct(a.score, a.total), 0) / attempts.length) : null,
    }
  }, [rep, period, today])

  function exportCsv() {
    if (!rep || !data) return
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`
    const head = ['날짜', '앱 출석', '수업 출석', '공부 시간(분)', '리콜학습(회)', 'Day 테스트', '선생님 테스트', '할 일 완료']
    const lines = [
      [`${rep.student.name} 학습 리포트`, `${data.from} ~ ${data.to}`].map(esc).join(','),
      ['앱 출석일', data.att.length, '수업 출석일', data.catt.length, '총 공부 시간(분)', Math.round(data.totalSec / 60), '외운 단어(누적)', rep.progress.known].map(esc).join(','),
      '',
      head.map(esc).join(','),
      ...data.rows.map((r) => [r.date, r.att ? 'O' : '', r.catt ? 'O' : '', r.minutes || '', r.recall || '', r.dayTests, r.tTests, r.plan].map(esc).join(',')),
    ]
    // 엑셀에서 한글이 깨지지 않도록 BOM 추가
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `report_${rep.student.username}_${data.from}_${data.to}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  if (err) return <><TeacherHeader /><main className="wide"><div className="error">{err}</div></main></>
  if (!rep || !data) return <><TeacherHeader /><main className="wide muted">불러오는 중…</main></>

  const maxMin = Math.max(30, ...data.rows.map((r) => r.minutes))
  const knownDays = Object.entries(rep.progress.knownByDay).sort((a, b) => Number(a[0]) - Number(b[0]))

  return (
    <>
      <TeacherHeader />
      <main className="wide report">
        <div className="between no-print" style={{ alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
          <div>
            {classId ? <Link to={`/t/class/${classId}`} className="small">‹ 반으로 돌아가기</Link> : <Link to="/t" className="small">‹ 내 반 목록</Link>}
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn sm" onClick={exportCsv}>엑셀(CSV) 내보내기</button>
            <button className="btn sm primary" onClick={() => window.print()}>인쇄 · PDF 저장</button>
          </div>
        </div>

        <div className="between" style={{ alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h1 style={{ fontSize: 26, fontWeight: 800 }}>{rep.student.name} 학습 리포트</h1>
            <div className="small muted">{data.from.replace(/-/g, '.')} ~ {data.to.replace(/-/g, '.')} · 아이디 {rep.student.username}</div>
          </div>
          <div className="seg no-print" role="tablist" aria-label="기간">
            {PERIODS.map(([p, l]) => (
              <button key={p} role="tab" aria-selected={period === p} className={period === p ? 'on' : ''} onClick={() => setPeriod(p)}>{l}</button>
            ))}
          </div>
        </div>

        <div className="report-stats">
          <div className="stat"><span className="tiny muted">앱 출석 · 수업 출석</span><b>{data.att.length}일 · <span style={{ color: 'var(--class-att-ink)' }}>{data.catt.length}일</span></b><span className="tiny muted">기간 {data.days.length}일 중</span></div>
          <div className="stat"><span className="tiny muted">공부 시간</span><b>{hm(data.totalSec)}</b><span className="tiny muted">공부한 날 평균 {data.studyDays.length ? hm(data.totalSec / data.studyDays.length) : '0분'}{data.autoSec > 0 && ` · 자동 ${hm(data.autoSec)} · 타이머 ${hm(data.totalSec - data.autoSec)}`}</span></div>
          <div className="stat"><span className="tiny muted">외운 단어 (지금)</span><b>{rep.progress.known}개</b><span className="tiny muted">모름 {rep.progress.unknown} · 오답노트 {rep.progress.wrongNote}</span></div>
          <div className="stat"><span className="tiny muted">Day 테스트</span><b>{data.dayAvg === null ? '-' : `${data.dayAvg}%`}</b><span className="tiny muted">{data.tests.length}회 · 리콜 {data.recalls.length}회</span></div>
          <div className="stat"><span className="tiny muted">선생님 테스트</span><b>{data.tAvg === null ? '-' : `${data.tAvg}%`}</b><span className="tiny muted">{data.attempts.length}회 응시</span></div>
          <div className="stat"><span className="tiny muted">할 일 완료</span><b>{data.planner.length ? `${pct(data.planner.filter((p) => p.done).length, data.planner.length)}%` : '-'}</b><span className="tiny muted">{data.planner.filter((p) => p.done).length}/{data.planner.length}개</span></div>
        </div>

        {data.days.length <= 62 && (
          <section className="card stack">
            <b>날짜별 앱·수업 출석 · 공부 시간</b>
            <div className="bars" role="img" aria-label="날짜별 공부 시간 막대 그래프">
              {data.rows.map((r) => (
                <div key={r.date} className="bar-col" title={`${r.date} · ${r.att ? '앱 출석' : '앱 미출석'}${r.catt ? ' · 수업 출석' : ''} · ${r.minutes}분`}>
                  <div className="bar-v" style={{ height: `${Math.max(r.minutes ? 4 : 0, (r.minutes / maxMin) * 100)}%` }} />
                  <span className={`att-dot ${r.att ? 'on' : ''} ${r.catt ? 'cls' : ''}`} />
                  <span className="tiny muted d">{Number(r.date.slice(8))}</span>
                </div>
              ))}
            </div>
            <div className="row tiny muted" style={{ gap: 12 }}>
              <span className="row" style={{ gap: 4 }}><span className="legend bar" /> 공부 시간</span>
              <span className="row" style={{ gap: 4 }}><span className="legend app" /> 앱 출석</span>
              <span className="row" style={{ gap: 4 }}><span className="legend cls" /> 수업 출석</span>
            </div>
          </section>
        )}

        <div className="two-col">
          <section className="card stack">
            <b>Day 테스트 기록</b>
            {data.tests.length === 0 ? <div className="small muted">이 기간에 본 Day 테스트가 없어요.</div> : (
              <table className="list compact">
                <thead><tr><th>날짜</th><th>범위</th><th>점수</th><th>시간</th></tr></thead>
                <tbody>
                  {[...data.tests].reverse().map((s, i) => (
                    <tr key={s.id ?? i}>
                      <td>{kstDate(s.created_at!).slice(5).replace('-', '.')}</td>
                      <td>{s.day ? `Day ${s.day}` : '오답노트'}</td>
                      <td style={{ fontWeight: 700, color: pct(s.score, s.total) >= 80 ? 'var(--indigo)' : 'var(--orange)' }}>{s.score}/{s.total}</td>
                      <td className="muted">{hm(s.seconds)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
          <section className="card stack">
            <b>선생님 테스트 기록</b>
            {data.attempts.length === 0 ? <div className="small muted">이 기간에 응시한 테스트가 없어요.</div> : (
              <table className="list compact">
                <thead><tr><th>날짜</th><th>테스트</th><th>점수</th></tr></thead>
                <tbody>
                  {[...data.attempts].reverse().map((a) => (
                    <tr key={a.id}>
                      <td>{kstDate(a.submitted_at).slice(5).replace('-', '.')}</td>
                      <td>{a.test_title}</td>
                      <td style={{ fontWeight: 700, color: pct(a.score, a.total) >= 80 ? 'var(--indigo)' : 'var(--orange)' }}>{a.score}/{a.total}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>

        <section className="card stack">
          <b>Day별 외운 단어 (누적)</b>
          {knownDays.length === 0 ? <div className="small muted">아직 ‘알아요’로 표시한 단어가 없어요.</div> : (
            <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
              {knownDays.map(([d, n]) => <span key={d} className="chip indigo">Day {d} · {n}개</span>)}
            </div>
          )}
        </section>

        {rep.archives.length > 0 && (
          <section className="card stack">
            <b>지난 단어 학습 기록</b>
            <span className="tiny muted">‘새 달 시작’으로 초기화하기 직전의 상태예요.</span>
            <table className="list compact">
              <thead><tr><th>기록</th><th>초기화한 날</th><th>외운 단어</th><th>모름</th><th>별표</th><th>오답노트</th></tr></thead>
              <tbody>
                {rep.archives.map((a) => (
                  <tr key={a.reset_id}>
                    <td className="bold">{a.label}{a.restored_at && <span className="chip" style={{ marginLeft: 6 }}>되돌림</span>}</td>
                    <td className="muted">{kstDate(a.created_at).replace(/-/g, '.')}</td>
                    <td>{a.known}개</td>
                    <td>{a.unknown}개</td>
                    <td>{a.starred}개</td>
                    <td>{a.wrong_note}개</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <p className="tiny muted no-print">공부 시간은 학생이 앱에서 단어 학습·수업 영상·과제를 하는 동안 자동으로 쌓인 시간과 공부 타이머로 기록한 시간을 더한 거예요. (타이머가 켜져 있는 동안은 두 번 세지 않아요) 리포트는 인쇄 화면에서 ‘PDF로 저장’을 고르면 파일로 보낼 수 있어요.</p>
      </main>
    </>
  )
}
