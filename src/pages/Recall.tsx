import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import type { Word } from '../lib/types'
import { BackButton, Bar, Icon, useToast } from '../components/ui'
import { speak, speakableWord, stopSpeaking } from '../lib/speech'
import { errMsg } from '../lib/util'
import { PosMeaning } from '../components/Pos'
import { buildDeck, dayHome, dayNumber, dayTitle, formatSeconds, makeChoices, parseDayKey, shortMeaning, shuffle } from '../lib/study'

type Kind = 'meaning' | 'listen'

export default function Recall() {
  const day = parseDayKey(useParams().day)
  const [params, setParams] = useSearchParams()
  const kind = params.get('type') as Kind | null
  const nav = useNavigate()
  const { user } = useSession()
  const accent = user?.accent ?? 'us'
  const toast = useToast()

  const [pool, setPool] = useState<Word[]>([])
  const [deck, setDeck] = useState<Word[] | null>(null)
  const [queue, setQueue] = useState<Word[]>([])
  const [wrong, setWrong] = useState<Map<number, number>>(new Map())
  const [picked, setPicked] = useState<number | null>(null)
  const [reveal, setReveal] = useState<Word | null>(null)
  const [done, setDone] = useState(false)
  const [err, setErr] = useState('')
  const [elapsed, setElapsed] = useState(0)
  const startedAt = useRef(Date.now())
  const saved = useRef(false)

  useEffect(() => {
    Promise.all([api.listWords(), api.myProgress()])
      .then(([w, p]) => {
        const d = buildDeck(w, new Map(p.map((x) => [x.word_id, x])), day, null)
        setPool(w)
        setDeck(d)
      })
      .catch((e) => setErr(errMsg(e)))
    return () => stopSpeaking()
  }, [day])

  function start(k: Kind) {
    if (!deck) return
    setParams({ type: k }, { replace: true })
    setQueue(shuffle(deck))
    setWrong(new Map())
    setDone(false)
    setPicked(null)
    setReveal(null)
    saved.current = false
    startedAt.current = Date.now()
  }

  // 주소에 type 이 이미 있으면 바로 시작
  useEffect(() => {
    if (deck && kind && queue.length === 0 && !done) start(kind)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck])

  const current = queue[0]
  const choices = useMemo(() => (current ? makeChoices(current, pool) : []), [current, pool, queue.length])

  // 문제가 바뀌면 발음 자동 재생
  useEffect(() => {
    if (current && !reveal) speak(speakableWord(current.word), accent)
  }, [current, reveal, accent])

  function answer(w: Word) {
    if (!current || picked !== null || reveal) return
    setPicked(w.id)
    if (w.id === current.id) {
      window.setTimeout(() => {
        setPicked(null)
        const rest = queue.slice(1)
        setQueue(rest)
        if (rest.length === 0) finish()
      }, 450)
    } else {
      setWrong((m) => new Map(m).set(current.id, (m.get(current.id) ?? 0) + 1))
      window.setTimeout(() => {
        setPicked(null)
        setReveal(current)
        speak(speakableWord(current.word), accent)
        window.setTimeout(() => {
          setReveal(null)
          setQueue((q) => [...q.slice(1), q[0]])
        }, 2000)
      }, 450)
    }
  }

  function finish() {
    setDone(true)
    if (saved.current || !deck) return
    saved.current = true
    const seconds = Math.round((Date.now() - startedAt.current) / 1000)
    setElapsed(seconds)
    if (user?.role === 'student') {
      api
        .saveSession({
          day: dayNumber(day),
          mode: 'recall',
          score: deck.length,
          total: deck.length,
          wrong_word_ids: [...wrong.keys()],
          wrong_count: [...wrong.values()].reduce((a, b) => a + b, 0),
          seconds,
        })
        .catch((e) => toast.show(`기록 저장 실패: ${errMsg(e)}`))
    }
  }

  const title = `${dayTitle(day)} · 리콜학습`
  if (err) return <div className="mobile"><div className="error">{err}</div></div>
  if (!deck) return <div className="mobile center muted" style={{ paddingTop: 80 }}>불러오는 중…</div>

  const header = (
    <div className="topbar">
      <BackButton to={dayHome(day)} />
      <div className="title">{title}</div>
    </div>
  )

  if (deck.length === 0) return <div className="mobile">{header}<div className="notice">학습할 단어가 없어요.</div></div>

  if (!kind || (queue.length === 0 && !done)) {
    return (
      <div className="mobile">
        {header}
        <p className="muted small" style={{ lineHeight: 1.6 }}>
          단어 {deck.length}개의 뜻을 4개 중에서 골라요. 틀린 단어는 정답을 보여 준 뒤 뒤에서 다시 나와요. 모두 맞히면 끝나요.
        </p>
        <button className="card stack" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => start('meaning')}>
          <span className="bold" style={{ fontSize: 17 }}>뜻 고르기</span>
          <span className="small muted">단어를 보고 들으면서 뜻을 골라요</span>
        </button>
        <button className="card stack" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => start('listen')}>
          <span className="bold" style={{ fontSize: 17 }}>듣고 고르기 (LC 대비)</span>
          <span className="small muted">단어는 숨기고 발음만 듣고 뜻을 골라요</span>
        </button>
      </div>
    )
  }

  if (done) {
    const seconds = elapsed
    const hard = deck.filter((w) => wrong.has(w.id)).sort((a, b) => (wrong.get(b.id) ?? 0) - (wrong.get(a.id) ?? 0))
    return (
      <div className="mobile">
        {header}
        <div className="card center stack">
          <div className="bold" style={{ fontSize: 22 }}>리콜학습 완료!</div>
          <div className="small muted">
            {deck.length}단어 · 틀린 횟수 {[...wrong.values()].reduce((a, b) => a + b, 0)}번 · {formatSeconds(seconds)}
          </div>
        </div>
        {hard.length > 0 && (
          <div className="word-list">
            <div className="word-item small bold muted">헷갈렸던 단어</div>
            {hard.map((w) => (
              <div key={w.id} className="word-item">
                <div className="grow">
                  <div className="w">{w.word}</div>
                  <div className="m"><PosMeaning pos={w.pos} meaning={w.meaning} /></div>
                </div>
                <span className="chip orange">{wrong.get(w.id)}번</span>
              </div>
            ))}
          </div>
        )}
        <Link to={`/s/day/${day}/test`} className="btn primary block">테스트 보러 가기</Link>
        <button className="btn block" onClick={() => start(kind)}>다시 하기</button>
        <button className="btn ghost block" onClick={() => nav(dayHome(day))}>{dayTitle(day)} 목록으로</button>
        {toast.node}
      </div>
    )
  }

  const finished = deck.length - queue.length
  return (
    <div className="mobile">
      {header}
      <div className="row" style={{ gap: 10 }}>
        <div className="grow"><Bar value={(finished / deck.length) * 100} thin /></div>
        <span className="small muted">남은 단어 {queue.length}</span>
      </div>

      {reveal ? (
        <div className="card stack center" style={{ minHeight: 300, justifyContent: 'center', borderColor: 'var(--orange)' }}>
          <span className="chip orange" style={{ alignSelf: 'center' }}>정답 확인</span>
          <div style={{ fontSize: 34, fontWeight: 800 }}>{reveal.word}</div>
          <div style={{ fontSize: 18, fontWeight: 700 }}><PosMeaning pos={reveal.pos} meaning={reveal.meaning} /></div>
          <div className="small muted">이 단어는 뒤에서 다시 나와요</div>
        </div>
      ) : (
        current && (
          <>
            <div className="card stack center" style={{ minHeight: 200, justifyContent: 'center' }}>
              {kind === 'meaning' ? (
                <div style={{ fontSize: 36, fontWeight: 800 }}>{current.word}</div>
              ) : (
                <div className="small muted">발음을 듣고 뜻을 고르세요</div>
              )}
              <button
                className="btn"
                style={{ alignSelf: 'center', borderRadius: 24, color: 'var(--indigo)' }}
                onClick={() => {
                  stopSpeaking()
                  speak(speakableWord(current.word), accent)
                }}
              >
                {Icon.speaker(18)} 다시 듣기
              </button>
            </div>
            <div className="stack" style={{ gap: 10 }}>
              {choices.map((c) => {
                const state = picked === null ? '' : c.id === current.id ? 'right' : c.id === picked ? 'wrong' : ''
                return (
                  <button
                    key={c.id}
                    className="btn block choice"
                    data-state={state}
                    style={{ height: 'auto', minHeight: 56, whiteSpace: 'normal', justifyContent: 'flex-start', textAlign: 'left', padding: '12px 16px', fontWeight: 500 }}
                    onClick={() => answer(c)}
                  >
                    {shortMeaning(c)}
                  </button>
                )
              })}
            </div>
          </>
        )
      )}
      {toast.node}
    </div>
  )
}
