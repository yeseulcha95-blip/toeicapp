import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import type { Word } from '../lib/types'
import { BackButton, Icon, useToast } from '../components/ui'
import { speak, speakableWord, stopSpeaking } from '../lib/speech'
import { errMsg } from '../lib/util'
import { PosMeaning } from '../components/Pos'
import { buildDeck, dayHome, dayNumber, dayTitle, formatSeconds, makeChoices, parseDayKey, shortMeaning, shuffle } from '../lib/study'

const PER_QUESTION = 10 // 문항당 제한 시간(초)
const MAX_QUESTIONS = 20

interface Q {
  word: Word
  choices: Word[]
}

export default function TestPage() {
  const day = parseDayKey(useParams().day)
  const nav = useNavigate()
  const { user } = useSession()
  const accent = user?.accent ?? 'us'
  const toast = useToast()

  const [pool, setPool] = useState<Word[]>([])
  const [deck, setDeck] = useState<Word[] | null>(null)
  const [qs, setQs] = useState<Q[]>([])
  const [i, setI] = useState(0)
  const [answers, setAnswers] = useState<(number | null)[]>([])
  const [picked, setPicked] = useState<number | null | undefined>(undefined)
  const [left, setLeft] = useState(PER_QUESTION)
  const [phase, setPhase] = useState<'intro' | 'run' | 'done'>('intro')
  const [elapsed, setElapsed] = useState(0)
  const [err, setErr] = useState('')
  const startedAt = useRef(0)

  useEffect(() => {
    Promise.all([api.listWords(), api.myProgress()])
      .then(([w, p]) => {
        setPool(w)
        setDeck(buildDeck(w, new Map(p.map((x) => [x.word_id, x])), day, null))
      })
      .catch((e) => setErr(errMsg(e)))
    return () => stopSpeaking()
  }, [day])

  function start() {
    if (!deck) return
    const words = shuffle(deck).slice(0, MAX_QUESTIONS)
    setQs(words.map((w) => ({ word: w, choices: makeChoices(w, pool) })))
    setAnswers([])
    setI(0)
    setPicked(undefined)
    setLeft(PER_QUESTION)
    startedAt.current = Date.now()
    setPhase('run')
  }

  const q = qs[i]

  // 문제마다 발음 재생 + 타이머
  useEffect(() => {
    if (phase !== 'run' || !q) return
    setLeft(PER_QUESTION)
    speak(speakableWord(q.word.word), accent)
    const t = window.setInterval(() => setLeft((l) => l - 1), 1000)
    return () => window.clearInterval(t)
  }, [phase, i, q, accent])

  useEffect(() => {
    if (phase === 'run' && left <= 0 && picked === undefined) choose(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left])

  function choose(id: number | null) {
    if (picked !== undefined || !q) return
    setPicked(id)
    const next = [...answers, id]
    setAnswers(next)
    window.setTimeout(() => {
      setPicked(undefined)
      if (i + 1 < qs.length) setI(i + 1)
      else finish(next)
    }, id === q.word.id ? 500 : 1100)
  }

  function finish(all: (number | null)[]) {
    stopSpeaking()
    const seconds = Math.round((Date.now() - startedAt.current) / 1000)
    setElapsed(seconds)
    setPhase('done')
    if (user?.role !== 'student') return
    const wrongIds = qs.filter((x, k) => all[k] !== x.word.id).map((x) => x.word.id)
    const score = qs.length - wrongIds.length
    // 틀린 단어는 오답노트에 넣고, 맞힌 단어는 오답노트에서 뺍니다
    api
      .saveProgressMany(qs.map((x) => ({ word_id: x.word.id, in_wrong_note: wrongIds.includes(x.word.id) })))
      .then(() => api.saveSession({ day: dayNumber(day), mode: 'test', score, total: qs.length, wrong_word_ids: wrongIds, wrong_count: wrongIds.length, seconds }))
      .catch((e) => toast.show(`기록 저장 실패: ${errMsg(e)}`))
  }

  const header = (
    <div className="topbar">
      <BackButton to={dayHome(day)} />
      <div className="title">{dayTitle(day)} · 테스트</div>
    </div>
  )

  if (err) return <div className="mobile">{header}<div className="error">{err}</div></div>
  if (!deck) return <div className="mobile center muted" style={{ paddingTop: 80 }}>불러오는 중…</div>
  if (deck.length === 0) return <div className="mobile">{header}<div className="notice">테스트할 단어가 없어요.</div></div>

  if (phase === 'intro') {
    const n = Math.min(MAX_QUESTIONS, deck.length)
    return (
      <div className="mobile">
        {header}
        <div className="card stack">
          <div className="bold" style={{ fontSize: 20 }}>뜻 고르기 테스트</div>
          <div className="stat-row"><span>문항 <b>{n}</b></span><span>문항당 <b>{PER_QUESTION}초</b></span></div>
          <p className="small muted" style={{ lineHeight: 1.6 }}>
            영어 단어를 보고 알맞은 뜻을 4개 중에서 고르세요. 시간이 지나면 틀린 것으로 처리되고, 이전 문항으로는 돌아갈 수 없어요. 틀린 단어는 오답노트에 자동으로 모여요.
          </p>
          <button className="btn primary block" onClick={start}>시작하기</button>
        </div>
        {user?.role !== 'student' && <div className="notice">선생님 계정으로 미리 보기 중이라 결과는 저장되지 않아요.</div>}
      </div>
    )
  }

  if (phase === 'done') {
    const wrongQs = qs.filter((x, k) => answers[k] !== x.word.id)
    const score = qs.length - wrongQs.length
    const pct = Math.round((score / qs.length) * 100)
    return (
      <div className="mobile">
        {header}
        <div className="card center stack">
          <div className="small muted">점수</div>
          <div style={{ fontSize: 44, fontWeight: 800, color: pct >= 80 ? 'var(--indigo)' : 'var(--orange)' }}>{score} / {qs.length}</div>
          <div className="small muted">정답률 {pct}% · {formatSeconds(elapsed)}</div>
        </div>
        {wrongQs.length > 0 ? (
          <div className="word-list">
            <div className="word-item small bold muted">틀린 단어 {wrongQs.length}개 · 오답노트에 저장했어요</div>
            {wrongQs.map((x) => {
              const k = qs.indexOf(x)
              const mine = x.choices.find((c) => c.id === answers[k])
              return (
                <div key={x.word.id} className="word-item">
                  <div className="grow">
                    <div className="w">{x.word.word}</div>
                    <div className="m"><PosMeaning pos={x.word.pos} meaning={x.word.meaning} /></div>
                    <div className="tiny" style={{ color: 'var(--orange)' }}>내 답: {mine ? shortMeaning(mine) : '시간 초과'}</div>
                  </div>
                  <button className="icon-btn" aria-label={`${x.word.word} 발음 듣기`} style={{ color: 'var(--indigo)' }} onClick={() => speak(speakableWord(x.word.word), accent)}>
                    {Icon.speaker(20)}
                  </button>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="notice">전부 맞혔어요! 👏</div>
        )}
        {wrongQs.length > 0 && <button className="btn orange block" onClick={() => nav('/s/day/wrong/cards')}>오답 학습하기</button>}
        <button className="btn block" onClick={start}>다시 테스트</button>
        <button className="btn ghost block" onClick={() => nav(dayHome(day))}>{dayTitle(day)} 목록으로</button>
        {toast.node}
      </div>
    )
  }

  return (
    <div className="mobile">
      {header}
      <div className="between small muted">
        <span>{i + 1} / {qs.length}</span>
        <span style={{ color: left <= 3 ? 'var(--orange)' : undefined, fontWeight: 700 }}>{Math.max(0, left)}초</span>
      </div>
      <div className="bar thin"><span style={{ width: `${(Math.max(0, left) / PER_QUESTION) * 100}%`, background: left <= 3 ? 'var(--orange)' : undefined, transition: 'width 1s linear' }} /></div>
      {q && (
        <>
          <div className="card stack center" style={{ minHeight: 180, justifyContent: 'center' }}>
            <div style={{ fontSize: 36, fontWeight: 800 }}>{q.word.word}</div>
            <button className="btn" style={{ alignSelf: 'center', borderRadius: 24, color: 'var(--indigo)' }} onClick={() => speak(speakableWord(q.word.word), accent)}>
              {Icon.speaker(18)} 듣기
            </button>
          </div>
          <div className="stack" style={{ gap: 10 }}>
            {q.choices.map((c, k) => {
              const state = picked === undefined ? '' : c.id === q.word.id ? 'right' : c.id === picked ? 'wrong' : ''
              return (
                <button
                  key={c.id}
                  className="btn block choice"
                  data-state={state}
                  style={{ height: 'auto', minHeight: 56, whiteSpace: 'normal', justifyContent: 'flex-start', textAlign: 'left', padding: '12px 16px', fontWeight: 500 }}
                  onClick={() => choose(c.id)}
                >
                  <b style={{ color: 'var(--muted)', marginRight: 8 }}>{'ABCD'[k]}</b>
                  {shortMeaning(c)}
                </button>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
