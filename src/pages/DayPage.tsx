import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import type { Progress, StudySession, Word } from '../lib/types'
import { buildDeck, dayTitle, parseDayKey } from '../lib/study'
import { BackButton, Bar, Icon } from '../components/ui'
import { speak, speakableWord, stopSpeaking } from '../lib/speech'
import { PosMeaning } from '../components/Pos'
import { errMsg, shortDate } from '../lib/util'
import { WT_MAX_ATTEMPTS, WT_PASS, wordTestState } from '../lib/wordTest'

type Filter = 'all' | 'unknown' | 'starred'
const GROUP = 10

export default function DayPage() {
  const day = parseDayKey(useParams().day)
  const isWrong = day === 'wrong'
  const nav = useNavigate()
  const { user } = useSession()
  const [words, setWords] = useState<Word[] | null>(null)
  const [prog, setProg] = useState<Map<number, Progress>>(new Map())
  const [filter, setFilter] = useState<Filter>('all')
  const [err, setErr] = useState('')
  const [sessions, setSessions] = useState<StudySession[]>([])
  // 단어만 보여주고, 누른 단어만 품사·뜻을 펼쳐요
  const [opened, setOpened] = useState<Set<number>>(new Set())
  const [showAll, setShowAll] = useState(false)
  // 10개씩 묶은 구간 중 접어 둔 구간 (구간 번호 0 = 1~10번)
  const [folded, setFolded] = useState<Set<number>>(new Set())
  const [since, setSince] = useState<string | null>(null)
  const [bonusId, setBonusId] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([api.listWords(), api.myProgress(), api.mySessions()])
      .then(([w, p, ss]) => {
        const pm = new Map(p.map((x) => [x.word_id, x]))
        setWords(buildDeck(w, pm, day, null))
        setProg(pm)
        setSessions(ss.filter((x) => x.day === (day === 'wrong' ? 0 : day)))
      })
      .catch((e) => setErr(errMsg(e)))
    if (day !== 'wrong' && user?.role === 'student') {
      api.wordTestSince().then(setSince).catch(() => {})
      api.myTests().then((t) => setBonusId(t.find((x) => x.bonus_day === day)?.id ?? null)).catch(() => {})
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day])

  const counts = useMemo(() => {
    const list = words ?? []
    return {
      known: list.filter((w) => prog.get(w.id)?.status === 'known').length,
      unknown: list.filter((w) => prog.get(w.id)?.status === 'unknown').length,
      starred: list.filter((w) => prog.get(w.id)?.starred).length,
    }
  }, [words, prog])

  const shown = (words ?? []).filter((w) =>
    filter === 'all' ? true : filter === 'unknown' ? prog.get(w.id)?.status === 'unknown' : prog.get(w.id)?.starred,
  )
  const total = words?.length ?? 0
  // 필터를 걸어도 Day 안 원래 번호를 그대로 보여줘요
  const numOf = useMemo(() => new Map((words ?? []).map((w, i) => [w.id, i + 1])), [words])
  // 10개씩 구간으로 묶기 (1~10, 11~20, …)
  const groups: { g: number; list: Word[] }[] = []
  for (const w of shown) {
    const g = Math.floor(((numOf.get(w.id) ?? 1) - 1) / GROUP)
    const last = groups[groups.length - 1]
    if (last && last.g === g) last.list.push(w)
    else groups.push({ g, list: [w] })
  }
  const toggleFold = (g: number) =>
    setFolded((f) => {
      const n = new Set(f)
      if (n.has(g)) n.delete(g)
      else n.add(g)
      return n
    })
  const accent = user?.accent ?? 'us'
  const remember = () => {
    if (isWrong) return
    try {
      localStorage.setItem('lastDay', String(day))
    } catch {
      /* 무시 */
    }
  }
  const start = (mode: Filter) => {
    remember()
    nav(`/s/day/${day}/cards?mode=${mode}`)
  }
  const lastTest = sessions.find((x) => x.mode === 'test')
  const wt = isWrong ? null : wordTestState(sessions, day as number, since)
  const recallDone = sessions.filter((x) => x.mode === 'recall').length
  function toggleOpen(id: number) {
    setOpened((o) => {
      const n = new Set(o)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  }
  async function toggleStar(w: Word) {
    const cur = prog.get(w.id)
    const starred = !cur?.starred
    const next = new Map(prog)
    next.set(w.id, { word_id: w.id, status: cur?.status ?? null, starred, in_wrong_note: cur?.in_wrong_note ?? false })
    setProg(next)
    // 선생님 '학생 화면으로 보기'에서는 화면에서만 바뀌고 저장하지 않아요 (학생 기록이 아니라서)
    if (user?.role !== 'student') return
    try {
      await api.saveProgress(w.id, { starred })
    } catch (e) {
      setProg(prog)
      setErr(errMsg(e))
    }
  }
  async function removeFromNote(w: Word) {
    if (user?.role !== 'student') {
      setWords((list) => (list ?? []).filter((x) => x.id !== w.id))
      return
    }
    try {
      await api.saveProgress(w.id, { in_wrong_note: false })
      setWords((list) => (list ?? []).filter((x) => x.id !== w.id))
    } catch (e) {
      setErr(errMsg(e))
    }
  }

  return (
    <div className="mobile">
      <div className="topbar">
        <BackButton to="/s" />
        <div className="title">{dayTitle(day)}</div>
      </div>
      {err && <div className="error">{err}</div>}
      {words && (
        <>
          <div className="card stack">
            {isWrong ? (
              <p className="small muted" style={{ lineHeight: 1.6 }}>테스트에서 틀린 단어 {total}개가 모여 있어요. 다음 테스트에서 맞히면 자동으로 빠지고, 다 외운 단어는 직접 뺄 수도 있어요.</p>
            ) : (
              <>
                <div className="between small muted">
                  <span>{counts.known} / {total} 단어 외움</span>
                  <span>{total ? Math.round((counts.known / total) * 100) : 0}%</span>
                </div>
                <Bar value={total ? (counts.known / total) * 100 : 0} />
              </>
            )}
            <button className="btn primary block" onClick={() => start('all')} disabled={!total}>암기카드 시작</button>
            <div className="row">
              <button className="btn grow" onClick={() => start('unknown')} disabled={!counts.unknown}>몰라요만 ({counts.unknown})</button>
              <button className="btn grow" onClick={() => start('starred')} disabled={!counts.starred}>별표만 ({counts.starred})</button>
            </div>
            <div className="row">
              <button className="btn grow" disabled={!total} onClick={() => { remember(); nav(`/s/day/${day}/recall`) }}>리콜학습{recallDone ? ` · ${recallDone}회 완료` : ''}</button>
              <button className={`btn grow ${wt && !wt.passed ? 'orange' : ''}`} disabled={!total} onClick={() => { remember(); nav(`/s/day/${day}/test`) }}>
                {isWrong ? '테스트' : wt?.passed ? '단어 테스트 통과 ✓' : wt?.closed ? '단어 테스트 (기회 끝)' : `단어 테스트 · 필수`}
              </button>
            </div>
            {wt && (
              <div className="between small">
                <span className="muted">{WT_PASS}점 이상 통과 · {WT_MAX_ATTEMPTS}번 중 {wt.used}번 응시</span>
                {wt.best != null && <b style={{ color: wt.passed ? 'var(--ok)' : 'var(--orange)' }}>최고 {wt.best}점</b>}
              </div>
            )}
            {wt && (wt.passed && bonusId ? (
              <button className="btn block bonus-card" onClick={() => nav(`/s/tests/${bonusId}`)}>{Icon.gift(18)} 단어 보너스 세션 열림</button>
            ) : !wt.passed ? (
              <div className="tiny muted row" style={{ gap: 4 }}>{Icon.lock(12)} 단어 테스트를 통과하면 단어 보너스 세션이 열려요</div>
            ) : null)}
            {isWrong && lastTest && (
              <div className="between small">
                <span className="muted">최근 테스트 {shortDate(lastTest.created_at)}</span>
                <b style={{ color: lastTest.score / lastTest.total >= 0.8 ? 'var(--indigo)' : 'var(--orange)' }}>{lastTest.score} / {lastTest.total}점</b>
              </div>
            )}
            <p className="tiny muted">순서: 암기카드(선택) → 리콜학습(선택) → 단어 테스트(매일 필수)</p>
          </div>

          <div className="between" style={{ gap: 8, flexWrap: 'wrap' }}>
          <div className="seg" role="tablist" aria-label="단어 필터">
            {([['all', `전체 ${total}`], ['unknown', `몰라요 ${counts.unknown}`], ['starred', `별표 ${counts.starred}`]] as const).map(([k, label]) => (
              <button key={k} role="tab" aria-selected={filter === k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
                {label}
              </button>
            ))}
          </div>
            <button className="btn sm" aria-pressed={showAll} onClick={() => { setShowAll(!showAll); setOpened(new Set()) }}>
              {showAll ? '뜻 가리기' : '뜻 모두 보기'}
            </button>
          </div>
          {!showAll && <div className="tiny muted" style={{ marginTop: -6 }}>단어를 누르면 품사와 뜻이 보여요.</div>}

          <div className="word-groups">
            {shown.length === 0 && <div className="word-list"><div className="empty">해당하는 단어가 없어요.</div></div>}
            {groups.map(({ g, list }) => {
              const isFolded = folded.has(g)
              const from = g * GROUP + 1
              const to = Math.min((g + 1) * GROUP, total)
              return (
                <section key={g} className="word-group">
                  <button
                    type="button"
                    className="word-group-head"
                    aria-expanded={!isFolded}
                    aria-label={`${from}~${to}번 단어 ${isFolded ? '펼치기' : '접기'}`}
                    onClick={() => toggleFold(g)}
                  >
                    <span className="fold-btn" aria-hidden="true">{isFolded ? Icon.plus(14) : Icon.minus(14)}</span>
                    <b>{from}~{to}</b>
                    <span className="tiny muted">{list.length}단어</span>
                  </button>
                  {!isFolded && (
                    <div className="word-list">
                      {list.map((w) => {
                        const p = prog.get(w.id)
                        const open = showAll || opened.has(w.id)
                        return (
                          <div key={w.id} className="word-item">
                            <span className="word-no" aria-hidden="true">{numOf.get(w.id)}</span>
                            <button
                              className="icon-btn word-star"
                              aria-label={p?.starred ? `${w.word} 별표 빼기` : `${w.word} 별표 하기`}
                              aria-pressed={!!p?.starred}
                              style={{ color: p?.starred ? 'var(--orange)' : 'var(--line-strong)' }}
                              onClick={() => toggleStar(w)}
                            >
                              {Icon.star(18, !!p?.starred)}
                            </button>
                            <button
                              type="button"
                              className={`grow word-flip ${open ? 'open' : ''}`}
                              aria-expanded={open}
                              aria-label={open ? `${w.word} 뜻 가리기` : `${w.word} 뜻 보기`}
                              onClick={() => !showAll && toggleOpen(w.id)}
                            >
                              <span className="face front" aria-hidden={open}>
                                <span className="w">{w.word}</span>
                              </span>
                              <span className="face back" aria-hidden={!open}>
                                <span className="tiny muted">{w.word}</span>
                                <span className="m">
                                  <PosMeaning pos={w.pos} meaning={w.meaning} pos2={w.pos2} meaning2={w.meaning2} />
                                </span>
                              </span>
                            </button>
                            {isWrong && (
                              <button className="btn sm" onClick={() => removeFromNote(w)}>
                                다 외웠어요
                              </button>
                            )}
                            <button
                              className="icon-btn"
                              aria-label={`${w.word} 발음 듣기`}
                              style={{ color: 'var(--indigo)' }}
                              onClick={() => {
                                stopSpeaking()
                                speak(speakableWord(w.word), accent)
                              }}
                            >
                              {Icon.speaker(18)}
                            </button>
                          </div>
                        )
                        })}
                    </div>
                  )}
                </section>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
