import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import type { Progress, Word } from '../lib/types'
import { BackButton, Bar, Icon } from '../components/ui'
import { speak, speakableWord, stopSpeaking } from '../lib/speech'
import { errMsg, posLabel } from '../lib/util'

type Filter = 'all' | 'unknown' | 'starred'

export default function DayPage() {
  const day = Number(useParams().day)
  const nav = useNavigate()
  const { user } = useSession()
  const [words, setWords] = useState<Word[] | null>(null)
  const [prog, setProg] = useState<Map<number, Progress>>(new Map())
  const [filter, setFilter] = useState<Filter>('all')
  const [err, setErr] = useState('')

  useEffect(() => {
    Promise.all([api.listWords(), api.myProgress()])
      .then(([w, p]) => {
        setWords(w.filter((x) => x.day === day))
        setProg(new Map(p.map((x) => [x.word_id, x])))
      })
      .catch((e) => setErr(errMsg(e)))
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
  const accent = user?.accent ?? 'us'
  const start = (mode: Filter) => {
    try {
      localStorage.setItem('lastDay', String(day))
    } catch {
      /* 무시 */
    }
    nav(`/s/day/${day}/cards?mode=${mode}`)
  }

  return (
    <div className="mobile">
      <div className="topbar">
        <BackButton to="/s" />
        <div className="title">Day {day}</div>
      </div>
      {err && <div className="error">{err}</div>}
      {words && (
        <>
          <div className="card stack">
            <div className="between small muted">
              <span>{counts.known} / {total} 단어 외움</span>
              <span>{total ? Math.round((counts.known / total) * 100) : 0}%</span>
            </div>
            <Bar value={total ? (counts.known / total) * 100 : 0} />
            <button className="btn primary block" onClick={() => start('all')} disabled={!total}>암기카드 시작</button>
            <div className="row">
              <button className="btn grow" onClick={() => start('unknown')} disabled={!counts.unknown}>몰라요만 ({counts.unknown})</button>
              <button className="btn grow" onClick={() => start('starred')} disabled={!counts.starred}>별표만 ({counts.starred})</button>
            </div>
            <div className="row">
              <button className="btn grow" disabled title="다음 단계에서 열려요">리콜학습 · 준비 중</button>
              <button className="btn grow" disabled title="다음 단계에서 열려요">테스트 · 준비 중</button>
            </div>
            <p className="tiny muted">권장 순서: 암기카드 → 리콜학습 → 테스트</p>
          </div>

          <div className="seg" role="tablist" aria-label="단어 필터">
            {([['all', `전체 ${total}`], ['unknown', `몰라요 ${counts.unknown}`], ['starred', `별표 ${counts.starred}`]] as const).map(([k, label]) => (
              <button key={k} role="tab" aria-selected={filter === k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
                {label}
              </button>
            ))}
          </div>

          <div className="word-list">
            {shown.length === 0 && <div className="empty">해당하는 단어가 없어요.</div>}
            {shown.map((w) => {
              const p = prog.get(w.id)
              return (
                <div key={w.id} className="word-item">
                  <span className={`dot ${p?.status ?? 'none'}`} aria-label={p?.status === 'known' ? '알아요' : p?.status === 'unknown' ? '몰라요' : '아직 안 봄'} />
                  <div className="grow">
                    <div className="row" style={{ gap: 6 }}>
                      <span className="w">{w.word}</span>
                      {p?.starred && <span style={{ color: 'var(--orange)' }}>{Icon.star(14, true)}</span>}
                    </div>
                    <div className="m">
                      {posLabel(w.pos)} {w.meaning}
                      {w.pos2 && ` · ${posLabel(w.pos2)} ${w.meaning2}`}
                    </div>
                  </div>
                  <button
                    className="icon-btn"
                    aria-label={`${w.word} 발음 듣기`}
                    style={{ color: 'var(--indigo)' }}
                    onClick={() => {
                      stopSpeaking()
                      speak(speakableWord(w.word), accent)
                    }}
                  >
                    {Icon.speaker(20)}
                  </button>
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
