import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import type { Progress, Word } from '../lib/types'
import { AccentButtons, BackButton, Bar, Icon, useToast } from '../components/ui'
import { speak, speakableWord, stopSpeaking } from '../lib/speech'
import { errMsg, posLabel } from '../lib/util'
import { buildDeck, dayHome, dayTitle, parseDayKey } from '../lib/study'

type Mark = 'known' | 'unknown'

/** 예문 안에서 표제어(변형 포함)를 굵게 표시 */
function highlight(sentence: string, word: string): ReactNode[] {
  const stems = speakableWord(word)
    .toLowerCase()
    .split(' ')
    .filter((t) => t.length > 2)
    .map((t) => (/[ey]$/.test(t) && t.length > 3 ? t.slice(0, -1) : t))
  return sentence.split(/([A-Za-z][A-Za-z'-]*)/).map((part, i) =>
    i % 2 === 1 && stems.some((s) => part.toLowerCase().startsWith(s)) ? <b key={i}>{part}</b> : part,
  )
}

export default function Flashcards() {
  const day = parseDayKey(useParams().day)
  const [params] = useSearchParams()
  const mode = params.get('mode') ?? 'all'
  const nav = useNavigate()
  const { user } = useSession()
  const accent = user?.accent ?? 'us'
  const canSave = user?.role === 'student'
  const toast = useToast()

  const [deck, setDeck] = useState<Word[] | null>(null)
  const [prog, setProg] = useState<Map<number, Progress>>(new Map())
  const [idx, setIdx] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [showKo, setShowKo] = useState(false)
  const [results, setResults] = useState<Map<number, Mark>>(new Map())
  const [auto, setAuto] = useState(false)
  const [err, setErr] = useState('')
  const [drag, setDrag] = useState(0)
  const dragStart = useRef<number | null>(null)

  useEffect(() => {
    Promise.all([api.listWords(), api.myProgress()])
      .then(([w, p]) => {
        const pm = new Map(p.map((x) => [x.word_id, x]))
        setProg(pm)
        setDeck(buildDeck(w, pm, day, mode))
      })
      .catch((e) => setErr(errMsg(e)))
    return () => stopSpeaking()
  }, [day, mode])

  const card = deck?.[idx]
  const finished = deck !== null && deck.length > 0 && idx >= deck.length

  const go = useCallback(
    (next: number) => {
      stopSpeaking()
      setFlipped(false)
      setShowKo(false)
      setDrag(0)
      setIdx(next)
    },
    [],
  )

  const mark = useCallback(
    (m: Mark) => {
      if (!card) return
      setResults((r) => new Map(r).set(card.id, m))
      setProg((p) => new Map(p).set(card.id, { word_id: card.id, starred: p.get(card.id)?.starred ?? false, in_wrong_note: p.get(card.id)?.in_wrong_note ?? false, status: m }))
      if (canSave) api.saveProgress(card.id, { status: m }).catch((e) => toast.show(`저장 실패: ${errMsg(e)}`))
      go(idx + 1)
    },
    [card, canSave, go, idx, toast],
  )

  const toggleStar = () => {
    if (!card) return
    const starred = !prog.get(card.id)?.starred
    setProg((p) => new Map(p).set(card.id, { word_id: card.id, status: p.get(card.id)?.status ?? null, in_wrong_note: p.get(card.id)?.in_wrong_note ?? false, starred }))
    if (canSave) api.saveProgress(card.id, { starred }).catch((e) => toast.show(`저장 실패: ${errMsg(e)}`))
    toast.show(starred ? '별표 단어에 넣었어요' : '별표를 뺐어요')
  }

  // 자동 넘김: 발음 → 2.5초 뒤 뒷면 → 3.5초 뒤 다음 카드
  useEffect(() => {
    if (!auto || !card) return
    let cancelled = false
    const timers: number[] = []
    speak(speakableWord(card.word), accent).then(() => {
      if (cancelled) return
      timers.push(window.setTimeout(() => setFlipped(true), 2500))
      timers.push(window.setTimeout(() => go(idx + 1), 6000))
    })
    return () => {
      cancelled = true
      timers.forEach(clearTimeout)
    }
  }, [auto, card, accent, go, idx])

  // 키보드(PC): ← 몰라요, → 알아요, 스페이스 뒤집기
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!card) return
      if (e.key === 'ArrowRight') mark('known')
      else if (e.key === 'ArrowLeft') mark('unknown')
      else if (e.key === ' ') {
        e.preventDefault()
        setFlipped((f) => !f)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [card, mark])

  const summary = useMemo(() => {
    let known = 0
    let unknown = 0
    results.forEach((v) => (v === 'known' ? known++ : unknown++))
    return { known, unknown }
  }, [results])

  if (err) return <div className="mobile"><div className="error">{err}</div></div>
  if (!deck) return <div className="mobile center muted" style={{ paddingTop: 80 }}>불러오는 중…</div>
  if (deck.length === 0)
    return (
      <div className="mobile">
        <div className="topbar"><BackButton to={dayHome(day)} /><div className="title">{dayTitle(day)} · 암기카드</div></div>
        <div className="notice">학습할 카드가 없어요.</div>
      </div>
    )

  if (finished) {
    const unknownWords = deck.filter((w) => results.get(w.id) === 'unknown')
    return (
      <div className="mobile">
        <div className="topbar"><BackButton to={dayHome(day)} /><div className="title">{dayTitle(day)} · 암기 결과</div></div>
        <div className="big-stats">
          <div className="card"><div className="small muted">알아요</div><div className="num" style={{ color: 'var(--indigo)' }}>{summary.known}</div></div>
          <div className="card"><div className="small muted">몰라요</div><div className="num" style={{ color: 'var(--orange)' }}>{summary.unknown}</div></div>
        </div>
        {!canSave && <div className="notice">선생님 계정으로 미리 보기 중이라 기록은 저장되지 않아요.</div>}
        <button
          className="btn orange block"
          disabled={unknownWords.length === 0}
          onClick={() => {
            setDeck(unknownWords)
            setResults(new Map())
            go(0)
          }}
        >
          몰라요 카드만 다시 보기 ({unknownWords.length})
        </button>
        <button className="btn primary block" onClick={() => nav(`/s/day/${day}/recall`)}>리콜학습으로 가기</button>
        <button className="btn block" onClick={() => { setResults(new Map()); go(0) }}>처음부터 다시</button>
        <button className="btn ghost block" onClick={() => nav(dayHome(day))}>{dayTitle(day)} 단어 목록으로</button>
      </div>
    )
  }

  const p = card ? prog.get(card.id) : undefined
  const swipeOpacity = Math.min(1, Math.abs(drag) / 90)

  return (
    <div className="mobile" style={{ minHeight: '100dvh' }}>
      <div className="topbar">
        <BackButton to={dayHome(day)} />
        <div className="title">{dayTitle(day)} · 암기카드</div>
        <span className="small muted">자동 넘김</span>
        <button className={`toggle ${auto ? 'on' : ''}`} role="switch" aria-checked={auto} aria-label="자동 넘김" onClick={() => setAuto((a) => !a)} />
      </div>
      <div className="row" style={{ gap: 10 }}>
        <div className="grow"><Bar value={(idx / deck.length) * 100} thin /></div>
        <span className="small muted">{idx + 1} / {deck.length}</span>
      </div>

      {card && (
        <div className="fc-wrap">
          <div
            className={`fc ${dragStart.current !== null ? 'dragging' : ''}`}
            style={{ transform: `translateX(${drag}px) rotate(${drag / 30}deg)` }}
            onPointerDown={(e) => {
              dragStart.current = e.clientX
            }}
            onPointerMove={(e) => {
              if (dragStart.current !== null) setDrag(e.clientX - dragStart.current)
            }}
            onPointerUp={() => {
              const dx = drag
              dragStart.current = null
              if (dx > 90) mark('known')
              else if (dx < -90) mark('unknown')
              else {
                setDrag(0)
                if (Math.abs(dx) < 8) setFlipped((f) => !f)
              }
            }}
            onPointerCancel={() => {
              dragStart.current = null
              setDrag(0)
            }}
            role="button"
            aria-label={flipped ? '카드 뒷면, 누르면 앞면' : '카드 앞면, 누르면 뒷면'}
          >
            <span className="swipe-label right" style={{ opacity: drag > 0 ? swipeOpacity : 0 }}>알아요</span>
            <span className="swipe-label left" style={{ opacity: drag < 0 ? swipeOpacity : 0 }}>몰라요</span>
            <div className="between">
              <span className="face-tag">{flipped ? '뒷면' : '앞면'}</span>
              <button
                className="icon-btn"
                aria-label={p?.starred ? '별표 빼기' : '별표 하기'}
                aria-pressed={!!p?.starred}
                style={{ color: 'var(--orange)' }}
                onPointerDown={(e) => e.stopPropagation()}
                onPointerUp={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  toggleStar()
                }}
              >
                {Icon.star(22, !!p?.starred)}
              </button>
            </div>

            {!flipped ? (
              <div className="front-body">
                <div className="word">{card.word}</div>
                <div onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
                  <AccentButtons text={card.word} main={accent} />
                </div>
                <div className="tap-hint">카드를 누르면 뜻이 보여요 · 버튼을 길게 누르면 세 발음 연속 재생</div>
              </div>
            ) : (
              <div className="stack" style={{ gap: 16 }}>
                <div className="word" style={{ fontSize: 30 }}>{card.word}</div>
                <div onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
                  <AccentButtons text={card.word} main={accent} compact />
                </div>
                <div style={{ height: 1, background: 'var(--line)' }} />
                <div className="meaning-row">
                  <span className="chip">{posLabel(card.pos)}</span>
                  <span className="mean">{card.meaning}</span>
                </div>
                {card.pos2 && (
                  <div className="meaning-row">
                    <span className="chip">{posLabel(card.pos2)}</span>
                    <span className="mean">{card.meaning2}</span>
                  </div>
                )}
                {card.example ? (
                  <div className="example" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
                    <div className="between">
                      <span className="tiny bold muted">예문</span>
                      <button
                        className="icon-btn"
                        style={{ height: 32, color: 'var(--indigo)' }}
                        aria-label="예문 듣기"
                        onClick={(e) => {
                          e.stopPropagation()
                          stopSpeaking()
                          speak(card.example, accent)
                        }}
                      >
                        {Icon.speaker(18)}
                      </button>
                    </div>
                    <div className="en">{highlight(card.example, card.word)}</div>
                    {showKo ? (
                      <div className="ko">{card.example_ko}</div>
                    ) : (
                      <button className="reveal" onClick={(e) => { e.stopPropagation(); setShowKo(true) }}>해석 보기</button>
                    )}
                  </div>
                ) : (
                  <div className="example"><span className="small muted">예문은 준비 중이에요.</span></div>
                )}
              </div>
            )}
          </div>

          <div className="fc-actions">
            <button className="btn danger" onClick={() => mark('unknown')}>몰라요</button>
            <button className="btn primary" onClick={() => mark('known')}>알아요</button>
          </div>
          <div className="center tiny muted">오른쪽으로 밀면 알아요, 왼쪽으로 밀면 몰라요</div>
        </div>
      )}
      {toast.node}
    </div>
  )
}
