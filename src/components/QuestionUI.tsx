import { useState } from 'react'
import type { NewQuestion, Question, QKind, Word } from '../lib/types'
import { KIND_LABEL } from '../lib/study'

/** Part 5 문장의 빈칸(-------)을 눈에 띄게 */
export function Prompt({ text, kind, big }: { text: string; kind: QKind; big?: boolean }) {
  if (kind === 'meaning') return <div style={{ fontSize: big ? 34 : 18, fontWeight: 800 }}>{text}</div>
  const parts = text.split(/-{3,}|_{3,}/)
  return (
    <div style={{ fontSize: big ? 18 : 15, lineHeight: 1.6, textAlign: 'left' }}>
      {parts.map((p, i) => (
        <span key={i}>
          {p}
          {i < parts.length - 1 && <span className="blank">&nbsp;</span>}
        </span>
      ))}
    </div>
  )
}

export function QuestionCard({ q, n, actions, words }: { q: Question; n?: number; actions?: React.ReactNode; words?: Map<number, Word> }) {
  const w = q.word_id ? words?.get(q.word_id) : undefined
  return (
    <div className="card stack" style={{ gap: 10 }}>
      <div className="between">
        <div className="row">
          {n !== undefined && <b>{n}.</b>}
          <span className={`chip ${q.kind === 'meaning' ? '' : 'indigo'}`}>{KIND_LABEL[q.kind]}</span>
          {q.day ? <span className="tiny muted">Day {q.day}</span> : null}
          {w && <span className="tiny muted">· {w.word}</span>}
          {q.difficulty ? <span className="chip">난이도 {q.difficulty}</span> : null}
          {!q.reviewed && <span className="chip orange">검수 전</span>}
        </div>
        <div className="row">{actions}</div>
      </div>
      <Prompt text={q.prompt} kind={q.kind} />
      <div className="q-choices">
        {q.choices.map((c, i) => (
          <div key={i} className={i === q.answer ? 'ans' : ''}>
            <b>{'ABCD'[i]}</b> {c}
          </div>
        ))}
      </div>
      {q.explanation && <div className="tiny muted" style={{ lineHeight: 1.5 }}>해설: {q.explanation}</div>}
      {q.source && <div className="tiny muted">참고: {q.source}</div>}
    </div>
  )
}

const EMPTY: NewQuestion = { day: 1, word_id: null, kind: 'vocab', prompt: '', choices: ['', '', '', ''], answer: 0, explanation: '', reviewed: true, difficulty: null, source: '' }

export function QuestionForm({ initial, words, onSave }: { initial?: Partial<NewQuestion>; words: Word[]; onSave: (q: NewQuestion) => Promise<void> }) {
  const [q, setQ] = useState<NewQuestion>({ ...EMPTY, ...initial, choices: [...(initial?.choices ?? EMPTY.choices)] })
  const initWord = initial?.word_id ? words.find((w) => w.id === initial.word_id)?.word ?? '' : ''
  const [wordText, setWordText] = useState(initWord)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof NewQuestion>(k: K, v: NewQuestion[K]) => setQ((x) => ({ ...x, [k]: v }))

  async function save() {
    setErr('')
    if (!q.prompt.trim()) return setErr(q.kind === 'meaning' ? '단어를 입력해 주세요.' : '문장을 입력해 주세요.')
    if (q.kind !== 'meaning' && !/-{3,}|_{3,}/.test(q.prompt)) return setErr('문장에 빈칸을 ------- 처럼 하이픈 3개 이상으로 표시해 주세요.')
    if (q.choices.some((c) => !c.trim())) return setErr('보기 4개를 모두 채워 주세요.')
    if (new Set(q.choices.map((c) => c.trim())).size < 4) return setErr('보기가 서로 겹쳐요.')
    let word_id: number | null = null
    if (wordText.trim()) {
      const match = words.find((w) => w.word.toLowerCase() === wordText.trim().toLowerCase() && (!q.day || w.day === q.day)) ?? words.find((w) => w.word.toLowerCase() === wordText.trim().toLowerCase())
      if (!match) return setErr(`단어장에서 "${wordText}" 를 찾지 못했어요. 비워 두거나 철자를 확인해 주세요.`)
      word_id = match.id
    }
    setBusy(true)
    try {
      await onSave({ ...q, prompt: q.prompt.trim(), choices: q.choices.map((c) => c.trim()), explanation: q.explanation.trim(), word_id })
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      <div className="row">
        <div className="field grow">
          <label htmlFor="qk">유형</label>
          <select id="qk" className="input" value={q.kind} onChange={(e) => set('kind', e.target.value as QKind)}>
            <option value="vocab">Part 5 어휘</option>
            <option value="pos">Part 5 품사</option>
            <option value="meaning">뜻 고르기</option>
          </select>
        </div>
        <div className="field" style={{ width: 90 }}>
          <label htmlFor="qd">Day</label>
          <input id="qd" className="input" inputMode="numeric" value={q.day ?? ''} onChange={(e) => set('day', Number(e.target.value) || null)} />
        </div>
        <div className="field" style={{ width: 110 }}>
          <label htmlFor="qv">난이도</label>
          <select id="qv" className="input" value={q.difficulty ?? ''} onChange={(e) => set('difficulty', e.target.value ? Number(e.target.value) : null)}>
            <option value="">-</option>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
        <div className="field grow">
          <label htmlFor="qw">관련 단어</label>
          <input id="qw" className="input" value={wordText} onChange={(e) => setWordText(e.target.value)} placeholder="예: negotiate" />
        </div>
      </div>
      <div className="field">
        <label htmlFor="qp">{q.kind === 'meaning' ? '영어 단어' : '문장 (빈칸은 -------)'}</label>
        <textarea id="qp" className="input" rows={q.kind === 'meaning' ? 1 : 3} style={{ height: 'auto', padding: 12, lineHeight: 1.5 }} value={q.prompt} onChange={(e) => set('prompt', e.target.value)} />
      </div>
      <div className="field">
        <label>보기 (정답에 체크)</label>
        {q.choices.map((c, i) => (
          <div key={i} className="row" style={{ flexWrap: 'nowrap' }}>
            <input type="radio" name="ans" aria-label={`${'ABCD'[i]} 정답`} checked={q.answer === i} onChange={() => set('answer', i)} style={{ width: 20, height: 20, accentColor: 'var(--indigo)' }} />
            <b style={{ width: 16 }}>{'ABCD'[i]}</b>
            <input className="input" value={c} onChange={(e) => set('choices', q.choices.map((x, k) => (k === i ? e.target.value : x)))} />
          </div>
        ))}
      </div>
      <div className="field">
        <label htmlFor="qe">해설 (선택)</label>
        <textarea id="qe" className="input" rows={2} style={{ height: 'auto', padding: 12, lineHeight: 1.5 }} value={q.explanation} onChange={(e) => set('explanation', e.target.value)} />
      </div>
      <label className="check">
        <input type="checkbox" checked={q.reviewed} onChange={(e) => set('reviewed', e.target.checked)} />
        검수 완료 (테스트에 써도 되는 문제)
      </label>
      {err && <div className="error">{err}</div>}
      <button className="btn primary block" disabled={busy} onClick={save}>{busy ? '저장 중…' : '저장'}</button>
    </div>
  )
}
