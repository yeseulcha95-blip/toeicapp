import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import type { Announcement, Attempt, ClassAttendance, ClassDay, Enrollment, MyHomework, LessonSummary, Progress, TermArchive, TermReset, Test, Word } from '../lib/types'
import { dueInfo, lessonDone } from '../lib/lesson'
import { studentTestState } from './StudentTest'
import { Bar, Icon } from '../components/ui'
import { StudyStart } from '../components/StudyStart'
import { JoinForm } from './Join'
import { errMsg, hm, kstDate, streak } from '../lib/util'
import { onStudySaved, pendingTodaySeconds } from '../lib/autoStudy'
import type { StudySession, WordScheduleRow } from '../lib/types'
import { WT_MAX_ATTEMPTS, WT_PASS, todaysDay, wordTestState } from '../lib/wordTest'

export function lastDay(): number | null {
  let v = 0
  try {
    v = Number(localStorage.getItem('lastDay'))
  } catch {
    /* 무시 */
  }
  return v > 0 ? v : null
}

function termSeen(id: string) {
  try {
    return localStorage.getItem(`termSeen:${id}`) === '1'
  } catch {
    return false
  }
}

function markTermSeen(id: string) {
  try {
    localStorage.setItem(`termSeen:${id}`, '1')
  } catch {
    /* 무시 */
  }
}

export default function StudentHome() {
  const { user } = useSession()
  const nav = useNavigate()
  const [enrolls, setEnrolls] = useState<Enrollment[] | null>(null)
  const [words, setWords] = useState<Word[]>([])
  const [progress, setProgress] = useState<Progress[]>([])
  const [err, setErr] = useState('')
  const [tick, setTick] = useState(0)
  const [tests, setTests] = useState<Test[]>([])
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const [att, setAtt] = useState<string[] | null>(null)
  const [todaySec, setTodaySec] = useState(0)
  const [checking, setChecking] = useState<string | null>(null)
  const [cdays, setCdays] = useState<ClassDay[]>([])
  const [catt, setCatt] = useState<ClassAttendance[]>([])
  const [lessons, setLessons] = useState<LessonSummary[]>([])
  const [term, setTerm] = useState<{ reset: TermReset; archive: TermArchive | null } | null>(null)
  const [hw, setHw] = useState<MyHomework[]>([])
  const [unreadChat, setUnreadChat] = useState(0)
  const [notices, setNotices] = useState<Announcement[]>([])
  const [ws, setWs] = useState<WordScheduleRow[]>([])
  const [sessions, setSessions] = useState<StudySession[]>([])
  const [since, setSince] = useState<string | null>(null)
  const todayKst = kstDate()

  // 단어 학습·수업 영상·과제를 하며 자동으로 쌓인 공부 시간이 저장되면 다시 불러오기
  const reloadToday = () => {
    if (user?.role !== 'student') return
    const d = kstDate()
    api.myTimerLogs(d, d).then((l) => setTodaySec(l.reduce((s, x) => s + x.seconds, 0))).catch(() => {})
  }
  useEffect(() => {
    if (user?.role !== 'student') return
    return onStudySaved(reloadToday)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.role])

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const [e, w, p] = await Promise.all([api.myEnrollments(), api.listWords(), api.myProgress()])
        if (!alive) return
        setEnrolls(e)
        setWords(w)
        setProgress(p)
        if (user?.role === 'student') {
          const [t, a] = await Promise.all([api.myTests(), api.myAttempts()])
          if (!alive) return
          setTests(t)
          setAttempts(a)
          // 앱 출석: 앱에 들어오면 버튼 없이 자동으로
          if (e.some((x) => x.status === 'active')) await api.checkIn().catch(() => null)
          const [at, logs, cd, ca] = await Promise.all([
            api.myAttendance(), api.myTimerLogs(todayKst, todayKst), api.myClassDays().catch(() => []), api.myClassAttendance().catch(() => []),
          ])
          if (!alive) return
          setAtt(at)
          setCdays(cd)
          setCatt(ca)
          setTodaySec(logs.reduce((s2, l) => s2 + l.seconds, 0))
          const [ls, w, ss, sn] = await Promise.all([api.myLessons().catch(() => []), api.myWordSchedule().catch(() => []), api.mySessions().catch(() => []), api.wordTestSince().catch(() => null)])
          if (!alive) return
          setLessons(ls)
          setWs(w)
          setSessions(ss)
          setSince(sn)
          const [h, uc, an] = await Promise.all([api.myHomework().catch(() => []), api.chatUnread().catch(() => 0), api.listAnnouncements().catch(() => [])])
          if (!alive) return
          setHw(h)
          setUnreadChat(uc)
          setNotices(an)
          const tr = await api.myLatestReset().catch(() => null)
          if (alive && tr && Date.now() - new Date(tr.reset.created_at).getTime() < 14 * 86400000 && !termSeen(tr.reset.id)) setTerm(tr)
        } else {
          setAtt([]) // 선생님 미리보기: 빈 출석 카드
        }
      } catch (e) {
        setErr(errMsg(e))
      }
    })()
    return () => {
      alive = false
    }
  }, [tick])

  // 새 채팅·공지가 오면 배지만 다시 세요
  useEffect(() => {
    if (user?.role !== 'student') return
    return api.subscribe(() => {
      api.chatUnread().then(setUnreadChat).catch(() => {})
      api.listAnnouncements().then(setNotices).catch(() => {})
    })
  }, [user?.role])

  const days = useMemo(() => {
    const known = new Set(progress.filter((p) => p.status === 'known').map((p) => p.word_id))
    const m = new Map<number, { total: number; known: number }>()
    for (const w of words) {
      const d = m.get(w.day) ?? { total: 0, known: 0 }
      d.total++
      if (known.has(w.id)) d.known++
      m.set(w.day, d)
    }
    return [...m.entries()].sort((a, b) => a[0] - b[0])
  }, [words, progress])

  const isTeacher = user?.role === 'teacher'
  const active = enrolls?.filter((e) => e.status === 'active') ?? []
  const pending = enrolls?.filter((e) => e.status === 'pending') ?? []
  const canStudy = isTeacher || active.length > 0
  const totalKnown = days.reduce((s, [, d]) => s + d.known, 0)
  const wrongNote = progress.filter((p) => p.in_wrong_note).length
  const todayDay = todaysDay(ws, todayKst)
  const todayTest = todayDay != null ? wordTestState(sessions, todayDay, since) : null
  const cont = lastDay() ?? todayDay ?? 1
  const contStat = days.find(([d]) => d === cont)?.[1]
  const today = new Date().toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' })
  const attended = !!att?.includes(todayKst)
  const hwTodo = hw.filter((h) => !h.submission || h.submission.status === 'redo')
  const reviewCount = lessons.filter((l) => l.kind !== 'study').length
  const reviewTodo = lessons.filter((l) => l.kind !== 'study' && !lessonDone(l)).length
  const studyCount = lessons.filter((l) => l.kind === 'study').length
  const studyTodo = lessons.filter((l) => l.kind === 'study' && !lessonDone(l)).length
  const newNotices = notices.filter((a) => !a.read)

  // 수업 출석: 오늘 수업이 있는 반 (수업 날짜를 아직 안 정한 반은 언제든)
  const classToday = active.map((e) => {
    const days = cdays.filter((d) => d.class_id === e.class_id)
    const isDay = days.some((d) => d.date === todayKst)
    return { e, open: isDay || days.length === 0, isDay, done: catt.some((a) => a.class_id === e.class_id && a.date === todayKst) }
  })

  async function classCheckIn(cid: string) {
    if (isTeacher) return setErr('미리보기에서는 출석이 기록되지 않아요. 학생은 수업에 와서 이 버튼을 눌러요.')
    setChecking(cid)
    setErr('')
    try {
      const d = await api.classCheckIn(cid)
      setCatt((a) => [...a, { student_id: user!.id, class_id: cid, date: d, by_teacher: false }])
      setAtt((a) => (a && !a.includes(d) ? [...a, d] : a ?? [d]))
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setChecking(null)
    }
  }

  return (
    <div className="mobile">
      <div className="between">
        <div>
          <div className="small muted">{today}</div>
          <div style={{ fontSize: 20, fontWeight: 800 }}>안녕하세요, {user?.name}님</div>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: 'nowrap', flex: 'none' }}>
          {canStudy && (
            <Link to="/s/chat" className="chat-btn" aria-label={`채팅${unreadChat ? `, 안 읽은 메시지 ${unreadChat}개` : ''}`}>
              {Icon.chat(18)}
              <span>채팅</span>
              {unreadChat > 0 && <span className="badge red">{unreadChat > 99 ? '99+' : unreadChat}</span>}
            </Link>
          )}
          <button className="icon-btn" aria-label="마이페이지" style={{ border: '1px solid var(--line)', background: '#fff' }} onClick={() => nav('/settings')}>
            {Icon.user()}
          </button>
        </div>
      </div>

      {err && <div className="error">{err}</div>}
      {!enrolls && !err && <div className="muted center">불러오는 중…</div>}

      {enrolls && canStudy && days.length > 0 && att && (
        <div className="card attend-card">
          <div className="grow">
            <div className="tiny muted">{isTeacher ? '학생은 앱에 들어오면 자동으로 앱 출석돼요' : attended ? '오늘 앱 출석 완료 · 들어오면 자동으로 출석돼요' : '앱 출석'}</div>
            <div className="big"><span className="streak-num">{streak(att, todayKst)}일</span> 연속 토익공부 중</div>
          </div>
          <span className="streak-fire" aria-hidden="true">🔥</span>
        </div>
      )}

      {enrolls && !isTeacher && (
        <>
          {classToday.map(({ e, open, isDay, done }) => (
            <div key={e.id} className="class-pair">
              <div className="card myclass">
                <div className="pair-text">
                  <div className="tiny muted">내 반</div>
                  <div className="bold myclass-name">{e.class?.name}</div>
                </div>
                {e.class?.schedule && <span className="chip indigo pair-side">{e.class.schedule}</span>}
              </div>
              {att && canStudy && days.length > 0 ? (
                <div className={`card class-att half ${open || done ? '' : 'off'}`}>
                  <div className="pair-text">
                    <div className="tiny muted">{done ? '오늘 수업에 왔어요' : !open ? '오늘은 수업 없는 날' : isDay ? '오늘은 수업 날이에요' : '수업에 오면 눌러요'}</div>
                    <div className="bold">수업 출석</div>
                  </div>
                  {done ? (
                    <span className="chip catt-solid pair-side">수업 출석<br />완료</span>
                  ) : (
                    <button className={`btn sm catt pair-side ${open ? '' : 'off'}`} onClick={() => classCheckIn(e.class_id)} disabled={!open || checking === e.class_id}>수업<br />출석</button>
                  )}
                </div>
              ) : <div />}
            </div>
          ))}
          {term && (
            <div className="card term-note stack">
              <div className="between">
                <b>새 달이 시작됐어요</b>
                <button className="icon-btn" aria-label="안내 닫기" onClick={() => { markTermSeen(term.reset.id); setTerm(null) }}>{Icon.close(18)}</button>
              </div>
              <div className="small" style={{ lineHeight: 1.6 }}>
                선생님이 단어 학습 상태(알아요·몰라요, 별표, 오답노트)를 새로 시작했어요. 출석, 공부 시간, 테스트 기록은 그대로예요.
              </div>
              {term.archive && (
                <div className="small muted">
                  {term.reset.label}에는 단어 <b style={{ color: 'var(--indigo)' }}>{term.archive.known}개</b>를 외웠어요. 이번 달도 화이팅!
                </div>
              )}
            </div>
          )}
          {pending.map((e) => (
            <div key={e.id} className="notice">
              <b>{e.class?.name ?? '반'}</b> 에 가입 요청을 보냈어요. 선생님이 승인하거나, 초대 코드를 다시 입력하면 바로 가입돼요.
              <div className="mt8">
                <button className="btn sm" onClick={() => setTick((t) => t + 1)}>승인됐는지 확인</button>
              </div>
            </div>
          ))}
          {active.length === 0 && pending.length === 0 && (
            <div className="card stack">
              <div className="bold" style={{ fontSize: 17 }}>반에 가입해 주세요</div>
              <p className="small muted" style={{ lineHeight: 1.5 }}>선생님께 받은 6자리 초대 코드를 입력하면 바로 반에 가입돼요.</p>
              <JoinForm onDone={() => setTick((t) => t + 1)} />
            </div>
          )}
        </>
      )}

      {enrolls && canStudy && days.length > 0 && (
        <>
          {att && (
            <>
              {newNotices.length > 0 && (
                <Link to="/s/chat/notices" className="card tight notice-banner">
                  <span className="notice-ico" aria-hidden="true">{Icon.megaphone(18)}</span>
                  <span className="grow">
                    <span className="tiny bold" style={{ color: 'var(--orange)', display: 'block' }}>새 공지 {newNotices.length > 1 ? `${newNotices.length}개` : ''} · {newNotices[0].class_name}</span>
                    <span className="small ellipsis" style={{ display: 'block' }}>{newNotices[0].body.replace(/\s+/g, ' ')}</span>
                  </span>
                  {Icon.next()}
                </Link>
              )}
              <div className="quick three">
                <a href="#wordbook" onClick={(ev) => { ev.preventDefault(); document.getElementById('wordbook')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}>
                  <span className="q-ico">{Icon.cards(20)}</span>
                  <span className="bold">단어장</span>
                  <span className="tiny muted">외운 단어 {totalKnown}개</span>
                </a>
                <Link to="/s/lessons" className={hwTodo.length || reviewTodo ? 'alert' : ''}>
                  <span className="q-ico">{Icon.book(20)}</span>
                  <span className="bold">수업 복습</span>
                  <span className="tiny muted">{hwTodo.length ? `남은 숙제 ${hwTodo.length}개` : reviewTodo ? `남은 복습 ${reviewTodo}개` : reviewCount || hw.length ? '모두 완료 ✓' : '영상 · 숙제'}</span>
                </Link>
                <Link to="/s/lessons?tab=study">
                  <span className="q-ico">{Icon.pencil(20)}</span>
                  <span className="bold">스터디</span>
                  <span className="tiny muted">{studyTodo ? `남은 스터디 ${studyTodo}개` : studyCount ? '모두 완료 ✓' : '가로 풀기 해설'}</span>
                </Link>
              </div>
              <div className="class-pair">
                <div className="card timer-half">
                  <Link to="/s/timer" className="pair-text" style={{ color: 'var(--ink)' }}>
                    <span className="tiny muted">오늘 {hm(todaySec + pendingTodaySeconds(user?.id))}</span>
                    <span className="bold">공부 타이머</span>
                  </Link>
                  <StudyStart compact todaySec={todaySec + pendingTodaySeconds(user?.id)} preview={isTeacher} onSaved={reloadToday} />
                </div>
                <Link to="/s/calendar" className="card" style={{ color: 'var(--ink)' }}>
                  <span className="pair-text">
                    <span className="tiny muted">출석 · 할 일 · 기록</span>
                    <span className="bold">학습 캘린더</span>
                  </span>
                  <span className="pair-side" style={{ color: 'var(--muted)' }}>{Icon.next()}</span>
                </Link>
              </div>
            </>
          )}
          {todayTest && (
            <Link to={`/s/day/${todayTest.day}`} className={`card stack word-today ${todayTest.passed ? '' : 'reminder'}`} style={{ color: 'var(--ink)', gap: 8 }}>
              <div className="between">
                <span className="small bold" style={{ color: 'var(--orange)' }}>오늘의 단어 · 매일 필수</span>
                <span className={`chip ${todayTest.passed ? 'green' : todayTest.closed ? 'red' : 'orange'}`}>
                  {todayTest.passed ? `통과 ${todayTest.best}점` : todayTest.closed ? '기회 끝' : todayTest.used ? `최고 ${todayTest.best}점 · ${todayTest.left}번 남음` : '테스트 전'}
                </span>
              </div>
              <div style={{ fontSize: 24, fontWeight: 800 }}>Day {todayTest.day}</div>
              <div className="flow-steps">
                <span><span className="lbl">1. 암기</span>선택</span>
                <span><span className="lbl">2. 리콜</span>선택</span>
                <span className={todayTest.passed ? 'on' : 'need'}><span className="lbl">3. 테스트</span>{todayTest.passed ? '통과 ✓' : '필수'}</span>
                <span className={todayTest.passed ? '' : 'locked'}><span className="lbl">보너스</span>{todayTest.passed ? '열림' : '🔒'}</span>
              </div>
              <span className="tiny muted">60문제 · 문제당 5초 · {WT_MAX_ATTEMPTS}번까지 · {WT_PASS}점 이상 통과</span>
            </Link>
          )}
          <div className="card stack">
            <div className="between">
              <span className="small bold" style={{ color: 'var(--indigo)' }}>이어서 학습</span>
              <span className="tiny muted">누적 외운 단어 {totalKnown}개</span>
            </div>
            <div style={{ fontSize: 26, fontWeight: 800 }}>Day {cont}</div>
            {contStat && (
              <>
                <div className="between small muted">
                  <span>{contStat.known} / {contStat.total} 단어</span>
                  <span>{Math.round((contStat.known / contStat.total) * 100)}%</span>
                </div>
                <Bar value={(contStat.known / contStat.total) * 100} />
              </>
            )}
            <Link to={`/s/day/${cont}/cards`} className="btn dark block">암기카드 이어서 하기</Link>
          </div>

          {lessons.length > 0 && (() => {
            const todo = lessons.filter((l) => !lessonDone(l))
            const urgent = todo
              .filter((l) => l.due && Date.parse(l.due) - Date.now() < 72 * 3600000)
              .sort((a, b) => Date.parse(a.due!) - Date.parse(b.due!))
            return (
              <Link to="/s/lessons" className={`card stack ${urgent.length ? 'reminder' : ''}`} style={{ color: 'var(--ink)', gap: 8 }}>
                <div className="between">
                  <span className="small bold" style={{ color: 'var(--indigo)' }}>수업 복습</span>
                  <span className="tiny muted">남은 복습 {todo.length}개{hwTodo.length ? ` · 숙제 ${hwTodo.length}개` : ''} ›</span>
                </div>
                {urgent.length > 0 ? (
                  urgent.slice(0, 2).map((l) => {
                    const d = dueInfo(l.due, false)
                    return (
                      <div key={l.id} className="between" style={{ gap: 8 }}>
                        <span className="bold" style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.title}</span>
                        <span className={`chip ${d.tone === 'red' ? 'red' : 'orange'}`}>{d.text.split(' · ')[0]}</span>
                      </div>
                    )
                  })
                ) : (
                  <span className="small muted">{todo.length ? `최근 수업: ${todo[0].title}` : '모든 수업 복습을 끝냈어요 👏'}</span>
                )}
              </Link>
            )
          })()}

          {tests.length > 0 && (
            <div className="card stack" style={{ gap: 10 }}>
              <span className="small bold" style={{ color: 'var(--orange)' }}>선생님 테스트 · 단어 보너스</span>
              {tests.map((t) => {
                const mine = attempts.filter((a) => a.test_id === t.id)
                const st = studentTestState(t, mine)
                const best = mine.reduce((m, a) => Math.max(m, a.score), -1)
                return (
                  <Link key={t.id} to={`/s/tests/${t.id}`} className="between" style={{ color: 'var(--ink)', minHeight: 44 }}>
                    <span>
                      <span className="bold" style={{ display: 'block' }}>{t.bonus_day != null && <span style={{ color: 'var(--orange)' }}>{Icon.gift(14)} </span>}{t.title}</span>
                      <span className="tiny muted">{t.end_at ? `마감 ${new Date(t.end_at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : '마감 없음'}{best >= 0 ? ` · 최고 ${best}/${mine[0].total}` : ''}</span>
                    </span>
                    <span className={`chip ${st.open ? 'orange' : ''}`}>{st.label}</span>
                  </Link>
                )
              })}
            </div>
          )}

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

          <div className="between" id="wordbook" style={{ scrollMarginTop: 16 }}>
            <h2 style={{ fontSize: 17, fontWeight: 800 }}>단어장</h2>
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
      {enrolls && canStudy && days.length === 0 && (
        <div className="notice">단어장이 아직 비어 있어요. 선생님이 단어 데이터를 올리면 여기에 나타나요.</div>
      )}
    </div>
  )
}
