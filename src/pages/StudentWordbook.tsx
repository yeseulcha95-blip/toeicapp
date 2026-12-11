import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import type { Attempt, Progress, Test, Word } from '../lib/types'
import { BackButton, Bar, Icon } from '../components/ui'
import { errMsg } from '../lib/util'
import { studentTestState } from './StudentTest'

/** 단어장: 오답노트 · 선생님 테스트(단어 보너스) · Day별 단어 */
export default function StudentWordbook() {
  const { user } = useSession()
  const [words, setWords] = useState<Word[] | null>(null)
  const [progress, setProgress] = useState<Progress[]>([])
  const [tests, setTests] = useState<Test[]>([])
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const [err, setErr] = useState('')

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const [w, p] = await Promise.all([api.listWords(), api.myProgress()])
        if (!alive) return
        setWords(w)
        setProgress(p)
        if (user?.role === 'student') {
          const [t, a] = await Promise.all([api.myTests(), api.myAttempts()])
          if (!alive) return
          setTests(t)
          setAttempts(a)
        }
      } catch (e) {
        setErr(errMsg(e))
      }
    })()
    return () => {
      alive = false
    }
  }, [user?.role])

  const days = useMemo(() => {
    const known = new Set(progress.filter((p) => p.status === 'known').map((p) => p.word_id))
    const m = new Map<number, { total: number; known: number }>()
    for (const w of words ?? []) {
      const d = m.get(w.day) ?? { total: 0, known: 0 }
      d.total++
      if (known.has(w.id)) d.known++
      m.set(w.day, d)
    }
    return [...m.entries()].sort((a, b) => a[0] - b[0])
  }, [words, progress])
  const wrongNote = progress.filter((p) => p.in_wrong_note).length
  const totalKnown = days.reduce((s, [, d]) => s + d.known, 0)

  return (
    <div className="mobile">
      <div className="row">
        <BackButton to="/s" />
        <h1 style={{ fontSize: 18, fontWeight: 800 }} className="grow">단어장</h1>
        <span className="tiny muted">외운 단어 {totalKnown}개</span>
      </div>
      {err && <div className="error">{err}</div>}
      {!words && !err && <div className="muted center">불러오는 중…</div>}
      {words && words.length === 0 && <div className="notice">단어장이 아직 비어 있어요. 선생님이 단어 데이터를 올리면 여기에 나타나요.</div>}
      {words && words.length > 0 && (
        <>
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


          <div className="between">
            <h2 style={{ fontSize: 17, fontWeight: 800 }}>Day별 단어</h2>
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
    </div>
  )
}
