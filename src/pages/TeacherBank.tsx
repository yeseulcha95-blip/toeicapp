import { useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api'
import type { NewQuestion, Question, QKind, Word } from '../lib/types'
import { Icon, Modal, useToast } from '../components/ui'
import { QuestionCard, QuestionForm } from '../components/QuestionUI'
import { LcForm, LcSetCard } from '../components/LcUI'
import { groupSets, isLc } from '../lib/lc'
import { TeacherHeader } from './TeacherHome'
import { errMsg } from '../lib/util'

/** 붙여 넣은 문제 줄 읽기: 유형<TAB>단어<TAB>문장<TAB>정답|오답|오답|오답<TAB>해설 (Day는 단어장에서 찾음) */
export function parsePasted(text: string, words: Word[]): { ok: NewQuestion[]; bad: string[] } {
  const ok: NewQuestion[] = []
  const bad: string[] = []
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const parts = line.split('\t')
    const kindRaw = (parts[0] ?? '').trim().toLowerCase()
    const kind: QKind | null = /^(vocab|어휘)$/.test(kindRaw) ? 'vocab' : /^(pos|품사)$/.test(kindRaw) ? 'pos' : null
    const opts = (parts[3] ?? '').split('|').map((x) => x.trim())
    if (!kind || parts.length < 4 || opts.length !== 4 || !/-{3,}|_{3,}/.test(parts[2] ?? '')) {
      bad.push(line)
      continue
    }
    const w = words.find((x) => x.word.toLowerCase() === (parts[1] ?? '').trim().toLowerCase())
    const answer = Math.floor(Math.random() * 4)
    const choices = opts.slice(1)
    choices.splice(answer, 0, opts[0])
    ok.push({ kind, day: w?.day ?? null, word_id: w?.id ?? null, prompt: parts[2].trim(), choices, answer, explanation: (parts[4] ?? '').trim(), reviewed: false, difficulty: Number(parts[5]) >= 1 && Number(parts[5]) <= 10 ? Number(parts[5]) : null, source: '' })
  }
  return { ok, bad }
}

export default function TeacherBank() {
  const toast = useToast()
  const [qs, setQs] = useState<Question[] | null>(null)
  const [words, setWords] = useState<Word[]>([])
  const [kind, setKind] = useState<'all' | 'lc' | QKind>('all')
  const [day, setDay] = useState<number | 0>(0)
  const [onlyUnreviewed, setOnlyUnreviewed] = useState(false)
  const [editing, setEditing] = useState<Question | 'new' | null>(null)
  const [lcEditing, setLcEditing] = useState<Question[] | 'new' | null>(null)
  const [pasting, setPasting] = useState(false)
  const [err, setErr] = useState('')

  const load = () =>
    Promise.all([api.listQuestions(), api.listWords()])
      .then(([q, w]) => {
        setQs(q)
        setWords(w)
      })
      .catch((e) => setErr(errMsg(e)))
  useEffect(() => {
    load()
  }, [])

  const wordMap = useMemo(() => new Map(words.map((w) => [w.id, w])), [words])
  const days = useMemo(() => [...new Set((qs ?? []).map((q) => q.day).filter((d): d is number => !!d))].sort((a, b) => a - b), [qs])
  const shown = (qs ?? []).filter(
    (q) => q.kind !== 'meaning' && (kind === 'all' || q.kind === kind || (kind === 'lc' && isLc(q.kind))) && (!day || q.day === day || isLc(q.kind)) && (!onlyUnreviewed || !q.reviewed),
  )
  const groups = groupSets(shown)
  const unreviewed = (qs ?? []).filter((q) => q.kind !== 'meaning' && !q.reviewed).length

  return (
    <>
      <TeacherHeader />
      <main className="wide">
        <div className="between">
          <div>
            <div className="small muted">Part 5와 LC(Part 1~4) 문제를 검수하고 쌓아 두는 곳이에요. 테스트를 만들 때 여기서 꺼내 써요.</div>
            <h1 style={{ fontSize: 26, fontWeight: 800, marginTop: 4 }}>문제 은행</h1>
          </div>
          <div className="row">
            <button className="btn" onClick={() => setPasting(true)}>여러 문제 붙여 넣기</button>
            <button className="btn" onClick={() => setLcEditing('new')}>{Icon.plus()} 새 LC 문제</button>
            <button className="btn primary" onClick={() => setEditing('new')}>{Icon.plus()} 새 Part 5 문제</button>
          </div>
        </div>
        {err && <div className="error">{err}</div>}
        {unreviewed > 0 && (
          <div className="banner">
            <span className="grow small"><b>검수 전 문제 {unreviewed}개</b> · AI가 만든 초안이에요. 문장과 정답을 확인하고 "검수 완료"를 눌러 주세요.</span>
            <button className="btn sm orange" onClick={() => setOnlyUnreviewed(true)}>검수 전만 보기</button>
          </div>
        )}
        <div className="row">
          <div className="seg">
            {(['all', 'vocab', 'pos', 'lc'] as const).map((k) => (
              <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
                {k === 'all' ? '전체' : k === 'vocab' ? '어휘' : k === 'pos' ? '품사' : 'LC'}
              </button>
            ))}
          </div>
          <select className="input" style={{ width: 130, height: 44 }} value={day} onChange={(e) => setDay(Number(e.target.value))} aria-label="Day">
            <option value={0}>모든 Day</option>
            {days.map((d) => <option key={d} value={d}>Day {d}</option>)}
          </select>
          <label className="check"><input type="checkbox" checked={onlyUnreviewed} onChange={(e) => setOnlyUnreviewed(e.target.checked)} /> 검수 전만</label>
          <span className="small muted">{shown.length}문항</span>
        </div>
        {!qs && <div className="muted">불러오는 중…</div>}
        {qs && shown.length === 0 && <div className="card empty">조건에 맞는 문제가 없어요.</div>}
        <div className="q-grid">
          {groups.map((g) => {
            const q = g[0]
            if (isLc(q.kind))
              return (
                <LcSetCard
                  key={q.id}
                  qs={g}
                  actions={
                    <>
                      {g.some((x) => !x.reviewed) && (
                        <button className="btn sm primary" onClick={async () => { for (const x of g) await api.updateQuestion(x.id, { reviewed: true }); toast.show('검수 완료했어요'); load() }}>검수 완료</button>
                      )}
                      <button className="btn sm" onClick={() => setLcEditing(g)}>수정</button>
                      <button
                        className="btn sm ghost"
                        style={{ color: 'var(--orange)' }}
                        onClick={async () => {
                          try {
                            for (const x of g) await api.deleteQuestion(x.id)
                            toast.show('삭제했어요')
                            load()
                          } catch (e) {
                            toast.show(errMsg(e))
                          }
                        }}
                      >
                        삭제
                      </button>
                    </>
                  }
                />
              )
            return (
            <QuestionCard
              key={q.id}
              q={q}
              words={wordMap}
              actions={
                <>
                  {!q.reviewed && (
                    <button className="btn sm primary" onClick={async () => { await api.updateQuestion(q.id, { reviewed: true }); toast.show('검수 완료했어요'); load() }}>검수 완료</button>
                  )}
                  <button className="btn sm" onClick={() => setEditing(q)}>수정</button>
                  <button
                    className="btn sm ghost"
                    style={{ color: 'var(--orange)' }}
                    onClick={async () => {
                      try {
                        await api.deleteQuestion(q.id)
                        toast.show('삭제했어요')
                        load()
                      } catch (e) {
                        toast.show(errMsg(e))
                      }
                    }}
                  >
                    삭제
                  </button>
                </>
              }
            />
            )
          })}
        </div>
      </main>

      {editing && (
        <Modal title={editing === 'new' ? '새 문제' : '문제 수정'} onClose={() => setEditing(null)}>
          <QuestionForm
            initial={editing === 'new' ? undefined : editing}
            words={words}
            onSave={async (q) => {
              if (editing === 'new') await api.insertQuestions([q])
              else await api.updateQuestion(editing.id, q)
              setEditing(null)
              toast.show('저장했어요')
              load()
            }}
          />
        </Modal>
      )}
      {lcEditing && (
        <Modal title={lcEditing === 'new' ? '새 LC 문제' : 'LC 문제 수정'} onClose={() => setLcEditing(null)}>
          <LcForm
            initial={lcEditing === 'new' ? undefined : lcEditing}
            onSave={async (list) => {
              const fresh = list.filter((x) => !x.id)
              for (const { id, ...rest } of list) if (id) await api.updateQuestion(id, rest)
              if (fresh.length) await api.insertQuestions(fresh.map(({ id: _id, ...rest }) => (void _id, rest)))
              setLcEditing(null)
              toast.show('저장했어요')
              load()
            }}
          />
        </Modal>
      )}
      {pasting && <PasteModal words={words} onClose={() => setPasting(false)} onDone={(n) => { setPasting(false); toast.show(`${n}문제를 넣었어요 (검수 전)`); load() }} />}
      {toast.node}
    </>
  )
}

function PasteModal({ words, onClose, onDone }: { words: Word[]; onClose: () => void; onDone: (n: number) => void }) {
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  const parsed = useMemo(() => parsePasted(text, words), [text, words])
  return (
    <Modal title="여러 문제 붙여 넣기" onClose={onClose}>
      <p className="small muted" style={{ lineHeight: 1.6 }}>
        엑셀에서 한 줄에 한 문제씩 아래 순서로 칸을 만들어 복사해 붙여 넣으세요. 정답을 맨 앞에 쓰면 보기 순서는 앱이 섞어요.
        <br />
        <b>유형</b>(어휘/품사) · <b>단어</b> · <b>문장</b>(빈칸은 -------) · <b>정답|오답|오답|오답</b> · <b>해설</b>
      </p>
      <textarea className="input" rows={8} style={{ height: 'auto', padding: 12, fontSize: 13 }} value={text} onChange={(e) => setText(e.target.value)} placeholder={'어휘\tnegotiate\tWe need to ------- the terms before Friday.\tnegotiate|occupy|postpone|inspect\t계약 조건을 협상하다'} />
      <div className="small">
        읽은 문제 <b>{parsed.ok.length}</b>개
        {parsed.ok.some((q) => !q.word_id) && <span className="muted"> · 단어장에 없는 단어 {parsed.ok.filter((q) => !q.word_id).length}개(단어 연결 없이 저장)</span>}
        {parsed.bad.length > 0 && <span style={{ color: 'var(--orange)' }}> · 형식이 맞지 않는 줄 {parsed.bad.length}개</span>}
      </div>
      {err && <div className="error">{err}</div>}
      <button
        className="btn primary block"
        disabled={parsed.ok.length === 0}
        onClick={async () => {
          try {
            await api.insertQuestions(parsed.ok)
            onDone(parsed.ok.length)
          } catch (e) {
            setErr(errMsg(e))
          }
        }}
      >
        {parsed.ok.length}문제 넣기
      </button>
    </Modal>
  )
}
