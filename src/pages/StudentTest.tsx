import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../lib/api'
import type { Attempt, ReviewItem, StudentQuestion, Test } from '../lib/types'
import { BackButton } from '../components/ui'
import { Prompt } from '../components/QuestionUI'
import { errMsg, shortDate } from '../lib/util'
import { KIND_LABEL, formatSeconds, shuffle } from '../lib/study'

export function studentTestState(t: Test, mine: Attempt[]) {
  const now = Date.now()
  if (t.start_at && now < Date.parse(t.start_at)) return { label: `${shortDate(t.start_at)} 시작`, open: false }
  if (t.end_at && now > Date.parse(t.end_at)) return { label: '마감', open: false }
  if (mine.length >= t.max_attempts) return { label: '응시 완료', open: false }
  return { label: mine.length ? `재응시 가능 (${mine.length}/${t.max_attempts})` : '응시 가능', open: true }
}

export default function StudentTest() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const [test, setTest] = useState<Test | null>(null)
  const [mine, setMine] = useState<Attempt[]>([])
  const [qs, setQs] = useState<StudentQuestion[]>([])
  const [i, setI] = useState(0)
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [picked, setPicked] = useState<number | null | undefined>(undefined)
  const [left, setLeft] = useState(20)
  const [phase, setPhase] = useState<'intro' | 'run' | 'sending' | 'done'>('intro')
  const [result, setResult] = useState<{ score: number; total: number } | null>(null)
  const [review, setReview] = useState<ReviewItem[] | null>(null)
  const [reviewMsg, setReviewMsg] = useState('')
  const [err, setErr] = useState('')
  const startedAt = useRef(0)

  const load = () =>
    Promise.all([api.myTests(), api.myAttempts()])
      .then(([ts, as]) => {
        const t = ts.find((x) => x.id === id) ?? null
        if (!t) setErr('이 테스트를 찾을 수 없어요. 배정이 취소되었을 수 있어요.')
        setTest(t)
        setMine(as.filter((a) => a.test_id === id))
      })
      .catch((e) => setErr(errMsg(e)))
  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  async function start() {
    if (!test) return
    setErr('')
    try {
      const list = await api.startTest(test.id)
      setQs(test.shuffle ? shuffle(list) : list)
      setAnswers({})
      setI(0)
      setPicked(undefined)
      startedAt.current = Date.now()
      setPhase('run')
    } catch (e) {
      setErr(errMsg(e))
    }
  }

  const q = qs[i]
  const limit = test?.per_question_sec ?? 20

  useEffect(() => {
    if (phase !== 'run' || !q) return
    setLeft(limit)
    const t = window.setInterval(() => setLeft((l) => l - 1), 1000)
    return () => window.clearInterval(t)
  }, [phase, i, q, limit])

  useEffect(() => {
    if (phase === 'run' && left <= 0 && picked === undefined) choose(-1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left])

  function choose(k: number) {
    if (picked !== undefined || !q) return
    setPicked(k)
    const next = { ...answers, [q.question_id]: k }
    setAnswers(next)
    window.setTimeout(() => {
      setPicked(undefined)
      if (i + 1 < qs.length) setI(i + 1)
      else submit(next)
    }, 300)
  }

  async function submit(all: Record<string, number>) {
    if (!test) return
    setPhase('sending')
    try {
      const r = await api.submitTest(test.id, all, Math.round((Date.now() - startedAt.current) / 1000))
      setResult(r)
      setPhase('done')
      load()
      api.reviewTest(test.id).then(setReview).catch((e) => setReviewMsg(errMsg(e)))
    } catch (e) {
      setErr(`제출하지 못했어요: ${errMsg(e)}`)
      setPhase('intro')
    }
  }

  const header = (
    <div className="topbar">
      <BackButton to="/s" />
      <div className="title">{test?.title ?? '테스트'}</div>
    </div>
  )

  if (err && phase === 'intro' && !test) return <div className="mobile">{header}<div className="error">{err}</div></div>
  if (!test) return <div className="mobile center muted" style={{ paddingTop: 80 }}>불러오는 중…</div>

  if (phase === 'intro') {
    const st = studentTestState(test, mine)
    const best = mine.reduce<Attempt | null>((b, a) => (!b || a.score > b.score ? a : b), null)
    return (
      <div className="mobile">
        {header}
        <div className="card stack">
          <div className="bold" style={{ fontSize: 20 }}>{test.title}</div>
          <div className="stat-row">
            <span>문항당 <b>{test.per_question_sec}초</b></span>
            <span>응시 <b>{mine.length}/{test.max_attempts}</b>회</span>
          </div>
          {(test.start_at || test.end_at) && <div className="small muted">응시 기간 {shortDate(test.start_at)} ~ {shortDate(test.end_at)}</div>}
          <p className="small muted" style={{ lineHeight: 1.6 }}>
            뜻 고르기와 Part 5 빈칸 문제가 섞여 나와요. 시간이 지나면 다음 문항으로 넘어가고, 이전 문항으로는 돌아갈 수 없어요. 시작하면 응시 1회로 세지니 끝까지 풀어 주세요.
          </p>
          {best && <div className="notice small">지금까지 최고 점수 <b>{best.score} / {best.total}</b></div>}
          {err && <div className="error">{err}</div>}
          <button className="btn primary block" disabled={!st.open} onClick={start}>{st.open ? '시작하기' : st.label}</button>
          {!st.open && mine.length > 0 && (
            <button className="btn block" onClick={() => api.reviewTest(test.id).then((r) => { setReview(r); setResult({ score: mine[0].score, total: mine[0].total }); setPhase('done') }).catch((e) => setErr(errMsg(e)))}>
              정답과 해설 보기
            </button>
          )}
        </div>
      </div>
    )
  }

  if (phase === 'sending') return <div className="mobile">{header}<div className="center muted" style={{ paddingTop: 60 }}>채점 중…</div></div>

  if (phase === 'done' && result) {
    const pct = Math.round((result.score / Math.max(1, result.total)) * 100)
    return (
      <div className="mobile">
        {header}
        <div className="card center stack">
          <div className="small muted">점수</div>
          <div style={{ fontSize: 44, fontWeight: 800, color: pct >= 80 ? 'var(--indigo)' : 'var(--orange)' }}>{result.score} / {result.total}</div>
          <div className="small muted">정답률 {pct}%{startedAt.current ? ` · ${formatSeconds(Math.round((Date.now() - startedAt.current) / 1000))}` : ''}</div>
        </div>
        {review ? (
          <div className="stack">
            <div className="bold">정답과 해설</div>
            {review.map((r, k) => {
              const ok = r.my_choice === r.answer
              return (
                <div key={r.question_id} className="card stack" style={{ gap: 8, borderColor: ok ? undefined : 'var(--orange)' }}>
                  <div className="row small">
                    <b>{k + 1}.</b>
                    <span className="chip">{KIND_LABEL[r.kind]}</span>
                    <span className={`chip ${ok ? 'indigo' : 'orange'}`}>{ok ? '정답' : r.my_choice < 0 ? '시간 초과' : '오답'}</span>
                  </div>
                  <Prompt text={r.prompt} kind={r.kind} />
                  <div className="q-choices">
                    {r.choices.map((c, j) => (
                      <div key={j} className={j === r.answer ? 'ans' : j === r.my_choice ? 'mine' : ''}>
                        <b>{'ABCD'[j]}</b> {c}
                      </div>
                    ))}
                  </div>
                  {r.explanation && <div className="tiny muted" style={{ lineHeight: 1.5 }}>{r.explanation}</div>}
                </div>
              )
            })}
          </div>
        ) : (
          reviewMsg && <div className="notice small">{reviewMsg}</div>
        )}
        <button className="btn block" onClick={() => nav('/s')}>홈으로</button>
      </div>
    )
  }

  return (
    <div className="mobile">
      {header}
      <div className="between small muted">
        <span>{i + 1} / {qs.length}</span>
        <span style={{ color: left <= 5 ? 'var(--orange)' : undefined, fontWeight: 700 }}>{Math.max(0, left)}초</span>
      </div>
      <div className="bar thin"><span style={{ width: `${(Math.max(0, left) / limit) * 100}%`, background: left <= 5 ? 'var(--orange)' : undefined, transition: 'width 1s linear' }} /></div>
      {q && (
        <>
          <div className="card stack" style={{ minHeight: 150, justifyContent: 'center', textAlign: q.kind === 'meaning' ? 'center' : 'left' }}>
            <span className="tiny muted">{q.kind === 'meaning' ? '알맞은 뜻을 고르세요' : '빈칸에 알맞은 것을 고르세요'}</span>
            <Prompt text={q.prompt} kind={q.kind} big />
          </div>
          <div className="stack" style={{ gap: 10 }}>
            {q.choices.map((c, k) => (
              <button
                key={k}
                className="btn block choice"
                data-state={picked === k ? 'picked' : ''}
                style={{ height: 'auto', minHeight: 54, whiteSpace: 'normal', justifyContent: 'flex-start', textAlign: 'left', padding: '12px 16px', fontWeight: 500 }}
                onClick={() => choose(k)}
              >
                <b style={{ color: 'var(--muted)', marginRight: 8 }}>{'ABCD'[k]}</b>
                {c}
              </button>
            ))}
          </div>
        </>
      )}
      {err && <div className="error">{err}</div>}
    </div>
  )
}
