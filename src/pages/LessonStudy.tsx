import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { api } from '../lib/api'
import type { StudyAnswer, StudyItem } from '../lib/types'
import { BackButton, Bar } from '../components/ui'
import { Prompt } from '../components/QuestionUI'
import { errMsg } from '../lib/util'
import { shuffle } from '../lib/study'
import { LC_INFO, isLc, spokenChoices } from '../lib/lc'
import { LcAudio, LcScript, type LcAudioHandle } from '../components/LcUI'

/**
 * 수업 스터디: 아직 통과 못 한 문제를 돌아가며 풀어요.
 * 맞히면 연속 정답 +1, 틀리면 0으로. 2번 연속 맞히면 통과.
 * 틀린 문제는 몇 문제 뒤에 다시 나와요.
 * LC는 틀리면 같은 문제를 바로 다시 풀어요:
 *   1번째 틀림 → 다시 듣기, 2번째 → 영어 스크립트, 3번째부터 → 스크립트 + 한글 해석
 */
export default function LessonStudy() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  // 수업 복습의 선택 문제는 '복습 보너스 문제', 스터디 세션은 '스터디'
  const title = params.get('bonus') ? '복습 보너스 문제' : '스터디'
  const [items, setItems] = useState<StudyItem[] | null>(null)
  const [queue, setQueue] = useState<string[]>([])
  const [res, setRes] = useState<StudyAnswer | null>(null)
  const [picked, setPicked] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [stats, setStats] = useState({ right: 0, wrong: 0 })
  const [tried, setTried] = useState<number[]>([])
  const [showScript, setShowScript] = useState(false)
  const player = useRef<LcAudioHandle>(null)

  async function load(reset = false) {
    try {
      if (reset) await api.lessonStudyReset(id)
      const it = await api.lessonStudy(id)
      setItems(it)
      setQueue(shuffle(it.filter((x) => !x.cleared).map((x) => x.question_id)))
      setRes(null)
      setPicked(null)
      setStats({ right: 0, wrong: 0 })
    } catch (e) {
      setErr(errMsg(e))
    }
  }
  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  if (err) return <div className="mobile"><BackButton to={`/s/lessons/${id}`} /><div className="error">{err}</div></div>
  if (!items) return <div className="mobile muted center" style={{ paddingTop: 80 }}>불러오는 중…</div>

  const cleared = items.filter((x) => x.cleared).length
  const total = items.length
  const q = items.find((x) => x.question_id === queue[0])
  const lc = !!q && isLc(q.kind)

  async function choose(k: number) {
    if (!q || (res && !res.retry) || busy || tried.includes(k)) return
    setBusy(true)
    setPicked(k)
    try {
      const r = await api.lessonAnswer(id, q.question_id, k)
      setRes(r)
      if (r.retry) {
        setTried((t) => [...t, k])
        // 1번째로 틀리면 바로 다시 들려줘요
        if (r.hint === 1) window.setTimeout(() => player.current?.play(), 400)
      }
      setStats((s) => ({ right: s.right + (r.correct ? 1 : 0), wrong: s.wrong + (r.correct ? 0 : 1) }))
      setItems((its) => its!.map((x) => (x.question_id === q.question_id ? { ...x, streak: r.streak, cleared: r.cleared, tries: x.tries + 1 } : x)))
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  function next() {
    if (!q || !res) return
    setQueue((qu) => {
      const rest = qu.slice(1)
      if (res.cleared) return rest
      // 아직 통과 못 했으면: 틀렸으면 2~3문제 뒤에, 맞혔으면(1번 연속) 맨 뒤에 다시
      const at = res.correct ? rest.length : Math.min(rest.length, 2)
      return [...rest.slice(0, at), q.question_id, ...rest.slice(at)]
    })
    setRes(null)
    setPicked(null)
    setTried([])
    setShowScript(false)
  }

  if (!q)
    return (
      <div className="mobile">
        <div className="row">
          <BackButton to={`/s/lessons/${id}`} />
          <h1 style={{ fontSize: 18, fontWeight: 800 }}>{title}</h1>
        </div>
        <div className="card stack center" style={{ padding: 28 }}>
          <div style={{ fontSize: 40 }} aria-hidden="true">🎉</div>
          <b style={{ fontSize: 20 }}>모든 문제 통과!</b>
          <div className="small muted">{total}문제를 모두 2번 연속으로 맞혔어요.{stats.right + stats.wrong > 0 && ` 이번에 ${stats.right + stats.wrong}번 풀었고 ${stats.wrong}번 틀렸어요.`}</div>
          <Link to={`/s/lessons/${id}`} className="btn primary block">수업으로 돌아가기</Link>
          <button className="btn block" onClick={() => load(true)}>처음부터 다시 풀기</button>
        </div>
      </div>
    )

  return (
    <div className="mobile">
      <div className="row">
        <BackButton to={`/s/lessons/${id}`} />
        <h1 style={{ fontSize: 18, fontWeight: 800 }} className="grow">{title}</h1>
        <span className="small muted">{cleared}/{total} 통과</span>
      </div>
      <Bar value={(cleared / total) * 100} thin />

      <div className="card stack" style={{ minHeight: 150, justifyContent: 'center' }}>
        <div className="between">
          <span className="tiny muted">{lc ? `${LC_INFO[q.kind].label} · ${LC_INFO[q.kind].howTo}` : '빈칸에 알맞은 것을 고르세요'}</span>
          <span className="streak" aria-label={`연속 정답 ${q.streak}번`}>
            {[0, 1].map((i) => <span key={i} className={i < q.streak ? 'on' : ''} />)}
          </span>
        </div>
        {lc && q.image_url && <img className="lc-img" src={q.image_url} alt="문제 사진" />}
        {lc && <LcAudio key={q.question_id} ref={player} src={q.audio_url} tts={q.tts} />}
        <Prompt text={q.prompt} kind={q.kind} big />
      </div>

      <div className="stack" style={{ gap: 10 }}>
        {q.choices.map((c, k) => {
          const done = res && !res.retry
          const state = done ? (k === res.answer ? 'right' : k === picked ? 'wrong' : '') : tried.includes(k) ? 'wrong' : picked === k && busy ? 'picked' : ''
          const text = done && res.choices ? res.choices[k] : c
          return (
            <button
              key={k}
              className="btn block choice"
              data-state={state}
              disabled={!!done || tried.includes(k)}
              style={{ height: 'auto', minHeight: 54, whiteSpace: 'normal', justifyContent: 'flex-start', textAlign: 'left', padding: '12px 16px', fontWeight: 500, opacity: 1 }}
              onClick={() => choose(k)}
            >
              <b style={{ color: 'var(--muted)', marginRight: 8 }}>{spokenChoices(q.kind) ? `(${'ABCD'[k]})` : 'ABCD'[k]}</b>
              {text}
            </button>
          )
        })}
      </div>

      {res?.retry && (
        <div className="card stack bad-card" aria-live="polite">
          <b>{res.hint === 1 ? '아쉬워요. 한 번 더 들어 보세요' : res.hint === 2 ? '영어 스크립트를 보면서 다시 골라 보세요' : '스크립트와 해석을 보고 다시 골라 보세요'}</b>
          {res.hint === 1 && <div className="small muted">음원을 다시 들려줄게요. 위의 ▶ 버튼으로 몇 번이든 들을 수 있어요.</div>}
          {(res.hint ?? 0) >= 2 && <LcScript script={res.script} ko={(res.hint ?? 0) >= 3 ? res.script_ko : null} />}
        </div>
      )}

      {res && !res.retry && (
        <div className={`card stack ${res.correct ? 'ok-card' : 'bad-card'}`}>
          <b>{res.correct ? (res.cleared ? '정답! 이 문제 통과 ✓' : '정답! 한 번 더 맞히면 통과') : '아쉬워요. 이 문제는 조금 뒤에 다시 나와요'}</b>
          {res.explanation && <div className="small" style={{ lineHeight: 1.6 }}>{res.explanation}</div>}
          {lc && (res.script || res.script_ko) && (
            <>
              <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => setShowScript(!showScript)}>{showScript ? '스크립트 닫기' : '스크립트·해석 보기'}</button>
              {showScript && <LcScript script={res.script} ko={res.script_ko} />}
            </>
          )}
          <button className="btn primary block" onClick={next}>다음</button>
        </div>
      )}
    </div>
  )
}
