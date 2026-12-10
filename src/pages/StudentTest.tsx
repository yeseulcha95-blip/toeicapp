import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../lib/api'
import type { Attempt, ReviewItem, StudentQuestion, Test } from '../lib/types'
import { BackButton } from '../components/ui'
import { Prompt } from '../components/QuestionUI'
import { errMsg, shortDate } from '../lib/util'
import { KIND_LABEL, formatSeconds, shuffle } from '../lib/study'
import { LC_INFO, groupSets, isLc, spokenChoices } from '../lib/lc'
import { LcAudio, LcScript } from '../components/LcUI'
import { ExplainBlock } from '../components/Explain'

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
      if (list.length === 0) return setErr('앱에서 풀 문제는 없어요. 종이 자료로 푼 뒤 아래 해설을 보세요.')
      // LC 세트(Part 3·4)는 섞어도 3문항이 붙어서 순서대로 나와요
      const groups = groupSets(list)
      setQs((test.shuffle ? shuffle(groups) : groups).flat())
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
  // LC: 음원이 있는 문항(세트의 첫 문항)은 음원이 끝난 뒤부터 시간이 줄어요
  const needsAudio = !!q && isLc(q.kind) && (!q.set_id || qs[i - 1]?.set_id !== q.set_id)
  const [heard, setHeard] = useState(false)

  useEffect(() => {
    setHeard(false)
  }, [i, phase])

  useEffect(() => {
    if (phase !== 'run' || !q) return
    setLeft(limit)
    if (needsAudio && !heard) return
    const t = window.setInterval(() => setLeft((l) => l - 1), 1000)
    return () => window.clearInterval(t)
  }, [phase, i, q, limit, needsAudio, heard])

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
            뜻 고르기, Part 5 빈칸, LC(듣기) 문제가 나올 수 있어요. LC 음원은 <b>한 번만</b> 들을 수 있고, 음원이 끝나면 시간이 줄기 시작해요. 소리를 켜 주세요. 시간이 지나면 다음 문항으로 넘어가고, 이전 문항으로는 돌아갈 수 없어요. 시작하면 응시 1회로 세지니 끝까지 풀어 주세요.
          </p>
          {best && <div className="notice small">지금까지 최고 점수 <b>{best.score} / {best.total}</b></div>}
          {err && <div className="error">{err}</div>}
          {test.bonus_day != null && <div className="tiny bold" style={{ color: 'var(--orange)' }}>Day {test.bonus_day} 단어 보너스 세션 · 하고 싶은 사람만 풀어요</div>}
          <button className="btn primary block" disabled={!st.open} onClick={start}>{st.open ? '시작하기' : st.label}</button>
          {!st.open && mine.length > 0 && (
            <button className="btn block" onClick={() => api.reviewTest(test.id).then((r) => { setReview(r); setResult({ score: mine[0].score, total: mine[0].total }); setPhase('done') }).catch((e) => setErr(errMsg(e)))}>
              정답과 해설 보기
            </button>
          )}
        </div>
        <ExplainBlock title="종이 지문 해설 (Part 7)" text={test.paper_note} urls={test.paper_photo_urls} />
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
                  {isLc(r.kind) && r.image_url && (!r.set_id || review[k - 1]?.set_id !== r.set_id) && <img className="lc-img" src={r.image_url} alt="문제 사진" />}
                  <Prompt text={r.prompt} kind={r.kind} />
                  <div className="q-choices">
                    {r.choices.map((c, j) => (
                      <div key={j} className={j === r.answer ? 'ans' : j === r.my_choice ? 'mine' : ''}>
                        <b>{'ABCD'[j]}</b> {c}
                      </div>
                    ))}
                  </div>
                  {r.explanation && <div className="tiny muted" style={{ lineHeight: 1.5 }}>{r.explanation}</div>}
                  {isLc(r.kind) && <ReviewLc r={r} first={!r.set_id || review[k - 1]?.set_id !== r.set_id} />}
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
            <span className="tiny muted">{isLc(q.kind) ? `${LC_INFO[q.kind].label} · ${LC_INFO[q.kind].howTo}` : q.kind === 'meaning' ? '알맞은 뜻을 고르세요' : '빈칸에 알맞은 것을 고르세요'}</span>
            {isLc(q.kind) && q.image_url && <img className="lc-img" src={q.image_url} alt="문제 사진" />}
            {needsAudio && <LcAudio key={q.question_id} src={q.audio_url} tts={q.tts} autoPlay maxPlays={1} onEnded={() => setHeard(true)} />}
            {isLc(q.kind) && !needsAudio && <span className="tiny muted">앞 문항과 같은 대화·담화예요.</span>}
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
                <b style={{ color: 'var(--muted)', marginRight: 8 }}>{spokenChoices(q.kind) ? `(${'ABCD'[k]})` : 'ABCD'[k]}</b>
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

/** 결과 화면: LC 음원 다시 듣기 + 스크립트·해석 (세트는 첫 문항에만) */
function ReviewLc({ r, first }: { r: ReviewItem; first: boolean }) {
  const [open, setOpen] = useState(false)
  if (!first) return <span className="tiny muted">스크립트는 이 세트의 첫 문항에서 볼 수 있어요.</span>
  return (
    <div className="stack" style={{ gap: 8 }}>
      <LcAudio src={r.audio_url} tts={r.audio_url ? null : r.script} />
      <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => setOpen(!open)}>{open ? '스크립트 닫기' : '스크립트·해석 보기'}</button>
      {open && <LcScript script={r.script} ko={r.script_ko} />}
    </div>
  )
}
