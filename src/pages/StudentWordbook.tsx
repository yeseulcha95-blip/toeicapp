import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import type { Attempt, Progress, StudySession, Test, Word, WordScheduleRow } from '../lib/types'
import { todaysDay, wordTestState } from '../lib/wordTest'
import { lastDay } from './StudentHome'
import { BackButton, Bar, Icon } from '../components/ui'
import { errMsg, kstDate } from '../lib/util'
import { studentTestState } from './StudentTest'

const STAGES = ['암기', '리콜', '테스트', '보너스']
const STAGE_PATH = [(d: number) => `/s/day/${d}/cards`, (d: number) => `/s/day/${d}/recall`, (d: number) => `/s/day/${d}/test`]

/** 단어장: 오답노트 · 오늘 외울 Day(암기→리콜→테스트→보너스) · Day별 단어 */
export default function StudentWordbook() {
  const { user } = useSession()
  const [words, setWords] = useState<Word[] | null>(null)
  const [progress, setProgress] = useState<Progress[]>([])
  const [tests, setTests] = useState<Test[]>([])
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const [ws, setWs] = useState<WordScheduleRow[]>([])
  const [sessions, setSessions] = useState<StudySession[]>([])
  const [since, setSince] = useState<string | null>(null)
  const [showBonus, setShowBonus] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const [w, p] = await Promise.all([api.listWords(), api.myProgress()])
        if (!alive) return
        setWords(w)
        setProgress(p)
        if (user?.role === 'student') {
          const [t, a] = await Promise.all([api.myTests(), api.myAttempts()])
          if (!alive) return
          setTests(t)
          setAttempts(a)
          const [w2, ss, sn] = await Promise.all([api.myWordSchedule().catch(() => []), api.mySessions().catch(() => []), api.wordTestSince().catch(() => null)])
          if (!alive) return
          setWs(w2)
          setSessions(ss)
          setSince(sn)
        }
      } catch (e) {
        setErr(errMsg(e))
      }
    })()
    return () => {
      alive = false
    }
  }, [user?.role])

  const days = useMemo(() => {
    const known = new Set(progress.filter((p) => p.status === 'known').map((p) => p.word_id))
    const m = new Map<number, { total: number; known: number }>()
    for (const w of words ?? []) {
      const d = m.get(w.day) ?? { total: 0, known: 0 }
      d.total++
      if (known.has(w.id)) d.known++
      m.set(w.day, d)
    }
    return [...m.entries()].sort((a, b) => a[0] - b[0])
  }, [words, progress])
  const wrongNote = progress.filter((p) => p.in_wrong_note).length
  const totalKnown = days.reduce((s, [, d]) => s + d.known, 0)

  // 오늘 외울 Day (스케줄이 없으면 마지막으로 본 Day) 와 단계
  const scheduled = todaysDay(ws, kstDate())
  const isToday = scheduled != null
  const todayN = scheduled ?? lastDay() ?? days[0]?.[0] ?? null
  const stat = days.find(([d]) => d === todayN)?.[1]
  const today = todayN != null && stat ? { day: todayN, ...stat } : null
  const wt = today ? wordTestState(sessions, today.day, since) : null
  const recallDone = today ? sessions.some((x) => x.mode === 'recall' && x.day === today.day && (!since || (x.created_at ?? '') >= since)) : false
  // 보너스: 이 Day 단어 보너스(테스트 통과 후 열림) + 선생님이 낸 다른 테스트
  const bonusTests = tests.filter((t) => t.bonus_day == null || t.bonus_day === today?.day)
  const bonusOpen = !!wt?.passed && bonusTests.length > 0
  const bonusDone = bonusTests.length > 0 && bonusTests.every((t) => attempts.some((a) => a.test_id === t.id))
  const stageDone = [!!today && today.known > 0, recallDone, !!wt?.passed, !!wt?.passed && bonusDone]
  const cur = stageDone.findIndex((d) => !d) === -1 ? 4 : stageDone.findIndex((d) => !d)

  return (
    <div className="mobile">
      <div className="row">
        <BackButton to="/s" />
        <h1 style={{ fontSize: 18, fontWeight: 800 }} className="grow">단어장</h1>
        <span className="tiny muted">외운 단어 {totalKnown}개</span>
      </div>
      {err && <div className="error">{err}</div>}
      {!words && !err && <div className="muted center">불러오는 중…</div>}
      {words && words.length === 0 && <div className="notice">단어장이 아직 비어 있어요. 선생님이 단어 데이터를 올리면 여기에 나타나요.</div>}
      {words && words.length > 0 && (
        <>
          <Link to="/s/day/wrong" className="card tight between" style={{ color: 'var(--ink)' }}>
            <span>
              <span className="bold" style={{ display: 'block' }}>오답노트</span>
              <span className="tiny muted">테스트에서 틀린 단어를 모아 다시 학습해요</span>
            </span>
            <span className="row">
              <span className={`chip ${wrongNote ? 'orange' : ''}`}>{wrongNote}개</span>
              {Icon.next()}
            </span>
          </Link>

          {today && (
            <div className="card stack word-today" style={{ gap: 10 }}>
              <div className="between">
                <span className="small bold" style={{ color: 'var(--orange)' }}>{isToday ? '오늘 외울 단어' : '이어서 할 단어'}</span>
                <span className={`chip ${cur === 4 ? 'green' : 'orange'}`}>{cur === 4 ? '오늘 단계 모두 완료' : `지금: ${STAGES[cur]}`}</span>
              </div>
              <div className="between">
                <span style={{ fontSize: 24, fontWeight: 800 }}>Day {today.day}</span>
                <span className="tiny muted">{today.known} / {today.total} 외움</span>
              </div>
              <div className="flow-steps stage-steps">
                {STAGES.map((name, i) => {
                  const done = stageDone[i]
                  const locked = i === 3 && !bonusOpen
                  const cls = done ? 'on' : i === cur ? 'need' : locked ? 'locked' : ''
                  const sub = done ? '완료 ✓' : locked ? '🔒' : i === cur ? '지금' : '전'
                  const body = <><span className="lbl">{i + 1 < 4 ? `${i + 1}. ` : ''}{name}</span>{sub}</>
                  if (i === 3) {
                    return (
                      <button key={name} className={cls} disabled={locked} onClick={() => setShowBonus((v) => !v)} aria-expanded={showBonus}>
                        {body}
                      </button>
                    )
                  }
                  return <Link key={name} to={STAGE_PATH[i](today.day)} className={cls}>{body}</Link>
                })}
              </div>
              {!bonusOpen && <span className="tiny muted">테스트를 통과하면 보너스가 열려요</span>}
              {showBonus && bonusOpen && (
                <div className="stack" style={{ gap: 6 }}>
                  {bonusTests.map((t) => {
                    const mine = attempts.filter((a) => a.test_id === t.id)
                    const st = studentTestState(t, mine)
                    const best = mine.reduce((m, a) => Math.max(m, a.score), -1)
                    return (
                      <Link key={t.id} to={`/s/tests/${t.id}`} className="between bonus-row">
                        <span style={{ minWidth: 0 }}>
                          <span className="bold" style={{ display: 'block' }}>{Icon.gift(14)} {t.title}</span>
                          <span className="tiny muted">{t.end_at ? `마감 ${new Date(t.end_at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : '마감 없음'}{best >= 0 ? ` · 최고 ${best}/${mine[0].total}` : ''}</span>
                        </span>
                        <span className={`chip ${st.open ? 'orange' : ''}`}>{st.label}</span>
                      </Link>
                    )
                  })}
                </div>
              )}
            </div>
          )}


          <div className="between">
            <h2 style={{ fontSize: 17, fontWeight: 800 }}>Day별 단어</h2>
            <span className="tiny muted">Day를 눌러 단어를 확인하세요</span>
          </div>
          {api.mode === 'demo' && <p className="tiny muted">체험 모드에는 Day 1만 들어 있어요. 서버를 연결하면 Day 1~20 전체(1,612단어)가 보여요.</p>}
          <div className="day-grid">
            {days.map(([d, s]) => {
              const pct = Math.round((s.known / s.total) * 100)
              return (
                <Link key={d} to={`/s/day/${d}`} className={`day-tile ${pct === 100 ? 'done' : ''}`}>
                  <div className="between">
                    <span className="n">Day {d}</span>
                    {pct === 100 && <span className="chip indigo">완료</span>}
                  </div>
                  <span className="tiny muted">{s.known} / {s.total} 외움</span>
                  <Bar value={pct} thin />
                </Link>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
