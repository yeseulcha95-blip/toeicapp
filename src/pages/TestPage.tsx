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
import { WT_MAX_ATTEMPTS, WT_PASS, WT_QUESTIONS, WT_SECONDS, wordTestState, type WordTestState } from '../lib/wordTest'
import type { Test } from '../lib/types'

// 16단계: Day 단어 테스트는 60문제 · 문제당 5초 · 3번까지 · 90점 통과 (오답노트 테스트는 연습이라 제한 없음)
const PER_QUESTION = WT_SECONDS
const MAX_QUESTIONS = WT_QUESTIONS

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
  const isStudent = user?.role === 'student'
  const [st, setSt] = useState<WordTestState | null>(null)
  const [bonus, setBonus] = useState<Test[]>([])

  async function loadState() {
    if (day === 'wrong' || !isStudent) return
    const [ss, since] = await Promise.all([api.mySessions(), api.wordTestSince().catch(() => null)])
    const s = wordTestState(ss, day, since)
    setSt(s)
    if (s.passed) api.myTests().then((t) => setBonus(t.filter((x) => x.bonus_day === day))).catch(() => {})
  }

  useEffect(() => {
    Promise.all([api.listWords(), api.myProgress()])
      .then(([w, p]) => {
        setPool(w)
        setDeck(buildDeck(w, new Map(p.map((x) => [x.word_id, x])), day, null))
      })
      .catch((e) => setErr(errMsg(e)))
    loadState().catch((e) => setErr(errMsg(e)))
    return () => stopSpeaking()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day])

  function start() {
    if (!deck) return
    if (st?.closed) return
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
      .then(() => loadState())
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
          <div className="between">
            <div className="bold" style={{ fontSize: 20 }}>{day === 'wrong' ? '오답 테스트' : '단어 테스트'}</div>
            {day !== 'wrong' && <span className="chip orange">매일 필수</span>}
          </div>
          <div className="stat-row">
            <span>문항 <b>{n}</b></span><span>문항당 <b>{PER_QUESTION}초</b></span>
            {day !== 'wrong' && <><span>통과 <b>{WT_PASS}점</b></span><span>기회 <b>{WT_MAX_ATTEMPTS}번</b></span></>}
          </div>
          {st && <AttemptDots st={st} />}
          <p className="small muted" style={{ lineHeight: 1.6 }}>
            영어 단어를 보고 알맞은 뜻을 4개 중에서 고르세요. 시간이 지나면 틀린 것으로 처리되고, 이전 문항으로는 돌아갈 수 없어요. 틀린 단어는 오답노트에 자동으로 모여요.
            {day !== 'wrong' && ` ${WT_PASS}점 이상이면 통과이고, 통과하면 단어 보너스 세션이 열려요. 응시하면 선생님께 점수가 전달돼요.`}
          </p>
          {st?.passed ? (
            <div className="notice">이미 통과했어요 (최고 {st.best}점). 보너스 세션을 풀어 보세요!</div>
          ) : st?.closed ? (
            <div className="error">{WT_MAX_ATTEMPTS}번을 모두 봤어요. 오답노트로 복습하고 선생님께 말씀드려 주세요.</div>
          ) : (
            <button className="btn primary block" onClick={start}>{st && st.used ? `다시 보기 (${st.left}번 남음)` : '시작하기'}</button>
          )}
          {st?.passed && bonus.map((b) => <button key={b.id} className="btn orange block" onClick={() => nav(`/s/tests/${b.id}`)}>{Icon.gift(18)} {b.title}</button>)}
        </div>
        {user?.role !== 'student' && <div className="notice">선생님 계정으로 미리 보기 중이라 결과는 저장되지 않아요.</div>}
      </div>
    )
  }

  if (phase === 'done') {
    const wrongQs = qs.filter((x, k) => answers[k] !== x.word.id)
    const score = qs.length - wrongQs.length
    const pct = Math.round((score / qs.length) * 100)
    const ok = pct >= WT_PASS
    return (
      <div className="mobile">
        {header}
        <div className="card center stack">
          <div className="small muted">점수</div>
          <div style={{ fontSize: 44, fontWeight: 800, color: ok ? 'var(--indigo)' : 'var(--orange)' }}>{pct}점</div>
          <div className="small muted">{score} / {qs.length} 정답 · {formatSeconds(elapsed)}</div>
          {day !== 'wrong' && <div className={`chip ${ok ? 'green' : 'orange'}`} style={{ alignSelf: 'center', fontSize: 14, padding: '5px 12px' }}>{ok ? '통과! 🎉' : `통과 기준 ${WT_PASS}점`}</div>}
          {st && <AttemptDots st={st} />}
        </div>
        {ok && bonus.length > 0 && (
          <div className="card stack bonus-card">
            <b>{Icon.gift(18)} 단어 보너스 세션이 열렸어요</b>
            <span className="small muted">하고 싶은 사람만 더 풀어 보는 추가 문제예요.</span>
            {bonus.map((b) => <button key={b.id} className="btn orange block" onClick={() => nav(`/s/tests/${b.id}`)}>{b.title}</button>)}
          </div>
        )}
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
        {(day === 'wrong' || (!st?.closed)) && <button className="btn block" onClick={start}>다시 테스트{st ? ` (${st.left}번 남음)` : ''}</button>}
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

/** 3번 기회 중 몇 번 봤는지: ● 통과 / ● 미달 / ○ 남음 */
function AttemptDots({ st }: { st: WordTestState }) {
  return (
    <div className="row attempt-dots" style={{ gap: 6, justifyContent: 'center' }} aria-label={`${WT_MAX_ATTEMPTS}번 중 ${st.used}번 응시`}>
      {Array.from({ length: WT_MAX_ATTEMPTS }, (_, i) => {
        const a = st.attempts[st.attempts.length - 1 - i]
        const p = a ? Math.round((a.score * 100) / (a.total || 1)) : null
        return <span key={i} className={`dot ${p == null ? '' : p >= WT_PASS ? 'ok' : 'no'}`}>{p == null ? `${i + 1}회` : `${p}점`}</span>
      })}
    </div>
  )
}
