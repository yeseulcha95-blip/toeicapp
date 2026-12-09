import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import type { ClassRow, Question, Test, Word } from '../lib/types'
import { Icon, Modal } from '../components/ui'
import { TeacherHeader } from './TeacherHome'
import { errMsg, shortDate } from '../lib/util'
import { makeMeaningQuestion, shuffle } from '../lib/study'

export function testState(t: Test) {
  if (t.status === 'draft') return { label: '작성 중', cls: '' }
  const now = Date.now()
  if (t.start_at && now < Date.parse(t.start_at)) return { label: '시작 전', cls: 'indigo' }
  if (t.end_at && now > Date.parse(t.end_at)) return { label: '마감', cls: '' }
  return { label: '응시 중', cls: 'green' }
}

export default function TeacherTests() {
  const [tests, setTests] = useState<Test[] | null>(null)
  const [classes, setClasses] = useState<ClassRow[]>([])
  const [creating, setCreating] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    Promise.all([api.listTests(), api.listClasses()])
      .then(([t, c]) => {
        setTests(t)
        setClasses(c)
      })
      .catch((e) => setErr(errMsg(e)))
  }, [])

  const className = (id: string | null) => classes.find((c) => c.id === id)?.name ?? '반 미지정'

  return (
    <>
      <TeacherHeader />
      <main className="wide">
        <div className="between">
          <div>
            <div className="small muted">범위와 유형을 고르면 문항이 만들어지고, 검수한 뒤 반에 배정해요.</div>
            <h1 style={{ fontSize: 26, fontWeight: 800, marginTop: 4 }}>테스트</h1>
          </div>
          <button className="btn primary" onClick={() => setCreating(true)}>{Icon.plus()} 테스트 만들기</button>
        </div>
        {err && <div className="error">{err}</div>}
        {tests && tests.length === 0 && <div className="card empty">아직 만든 테스트가 없어요.</div>}
        {tests && tests.length > 0 && (
          <div className="table-wrap">
            <table className="list">
              <thead><tr><th>제목</th><th>반</th><th>상태</th><th>응시 기간</th><th>만든 날</th></tr></thead>
              <tbody>
                {tests.map((t) => {
                  const st = testState(t)
                  return (
                    <tr key={t.id}>
                      <td className="bold"><Link to={`/t/tests/${t.id}`}>{t.title}</Link></td>
                      <td>{className(t.class_id)}</td>
                      <td><span className={`chip ${st.cls}`}>{st.label}</span></td>
                      <td className="muted">{t.start_at || t.end_at ? `${shortDate(t.start_at)} ~ ${shortDate(t.end_at)}` : '제한 없음'}</td>
                      <td className="muted">{shortDate(t.created_at)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>
      {creating && <CreateTestModal classes={classes} onClose={() => setCreating(false)} />}
    </>
  )
}

function CreateTestModal({ classes, onClose }: { classes: ClassRow[]; onClose: () => void }) {
  const nav = useNavigate()
  const [words, setWords] = useState<Word[]>([])
  const [bank, setBank] = useState<Question[]>([])
  const [days, setDays] = useState<Set<number>>(new Set([1]))
  const [title, setTitle] = useState('')
  const [classId, setClassId] = useState(classes[0]?.id ?? '')
  const [nMeaning, setNMeaning] = useState(20)
  const [nVocab, setNVocab] = useState(6)
  const [nPos, setNPos] = useState(4)
  const [sec, setSec] = useState(20)
  const [shuffleOn, setShuffleOn] = useState(true)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    Promise.all([api.listWords(), api.listQuestions()]).then(([w, q]) => {
      setWords(w)
      setBank(q)
    })
  }, [])

  const allDays = useMemo(() => [...new Set(words.map((w) => w.day))].sort((a, b) => a - b), [words])
  const inRange = (d: number | null) => d !== null && days.has(d)
  const avail = {
    meaning: words.filter((w) => days.has(w.day)).length,
    vocab: bank.filter((q) => q.kind === 'vocab' && inRange(q.day)).length,
    pos: bank.filter((q) => q.kind === 'pos' && inRange(q.day)).length,
  }
  const dayLabel = [...days].sort((a, b) => a - b).map((d) => `Day ${d}`).join(', ')

  async function create() {
    setErr('')
    if (days.size === 0) return setErr('범위(Day)를 하나 이상 골라 주세요.')
    if (nMeaning + nVocab + nPos === 0) return setErr('문항 수를 정해 주세요.')
    setBusy(true)
    try {
      const pool = words.filter((w) => days.has(w.day))
      const meaningQs = shuffle(pool).slice(0, nMeaning).map((w) => makeMeaningQuestion(w, words))
      const made = await api.insertQuestions(meaningQs)
      // 검수 완료된 문제를 먼저 쓰고, 모자라면 검수 전 문제도 씀
      const pick = (kind: 'vocab' | 'pos', n: number) => {
        const list = bank.filter((q) => q.kind === kind && inRange(q.day))
        return [...shuffle(list.filter((q) => q.reviewed)), ...shuffle(list.filter((q) => !q.reviewed))].slice(0, n)
      }
      const ids = [...made.map((q) => q.id), ...pick('vocab', nVocab).map((q) => q.id), ...pick('pos', nPos).map((q) => q.id)]
      const test = await api.createTest(
        { title: title.trim() || `${dayLabel} 단어 테스트`, class_id: classId || null, per_question_sec: sec, shuffle: shuffleOn },
        ids,
      )
      nav(`/t/tests/${test.id}`)
    } catch (e) {
      setErr(errMsg(e))
      setBusy(false)
    }
  }

  const num = (v: number, set: (n: number) => void, max: number, label: string) => (
    <div className="field grow" style={{ minWidth: 110 }}>
      <label>{label}</label>
      <input className="input" type="number" min={0} max={max} value={v} onChange={(e) => set(Math.max(0, Math.min(max, Number(e.target.value) || 0)))} />
      <span className="hint">최대 {max}</span>
    </div>
  )

  return (
    <Modal title="테스트 만들기" onClose={onClose}>
      <div className="field">
        <label>범위 (Day)</label>
        <div className="day-pick">
          {allDays.map((d) => (
            <button
              key={d}
              type="button"
              className={days.has(d) ? 'on' : ''}
              aria-pressed={days.has(d)}
              onClick={() => {
                const s = new Set(days)
                if (s.has(d)) s.delete(d)
                else s.add(d)
                setDays(s)
              }}
            >
              {d}
            </button>
          ))}
        </div>
      </div>
      <div className="row" style={{ alignItems: 'flex-start' }}>
        {num(nMeaning, setNMeaning, avail.meaning, '뜻 고르기')}
        {num(nVocab, setNVocab, avail.vocab, 'Part 5 어휘')}
        {num(nPos, setNPos, avail.pos, 'Part 5 품사')}
      </div>
      {(avail.vocab === 0 || avail.pos === 0) && (
        <p className="tiny muted">이 범위에는 Part 5 문제가 아직 {avail.vocab + avail.pos}개뿐이에요. 문제 은행에 더 넣으면 고를 수 있어요.</p>
      )}
      <div className="field">
        <label htmlFor="tt">제목</label>
        <input id="tt" className="input" placeholder={`${dayLabel || 'Day'} 단어 테스트`} value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="row">
        <div className="field grow">
          <label htmlFor="tc">배정할 반</label>
          <select id="tc" className="input" value={classId} onChange={(e) => setClassId(e.target.value)}>
            <option value="">나중에 정하기</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="field" style={{ width: 130 }}>
          <label htmlFor="ts">문항당 시간(초)</label>
          <input id="ts" className="input" type="number" min={5} max={300} value={sec} onChange={(e) => setSec(Math.max(5, Math.min(300, Number(e.target.value) || 20)))} />
        </div>
      </div>
      <label className="check"><input type="checkbox" checked={shuffleOn} onChange={(e) => setShuffleOn(e.target.checked)} /> 학생마다 문항 순서 섞기</label>
      {err && <div className="error">{err}</div>}
      <button className="btn primary block" disabled={busy} onClick={create}>{busy ? '문항 만드는 중…' : `${nMeaning + Math.min(nVocab, avail.vocab) + Math.min(nPos, avail.pos)}문항 만들고 검수하기`}</button>
    </Modal>
  )
}
