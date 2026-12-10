import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../lib/api'
import type { Attempt, ClassRow, Enrollment, Question, Test, Word } from '../lib/types'
import { Icon, Modal, useToast } from '../components/ui'
import { QuestionCard, QuestionForm } from '../components/QuestionUI'
import { LC_INFO, groupSets, isLc } from '../lib/lc'
import { TeacherHeader } from './TeacherHome'
import { testState } from './TeacherTests'
import { errMsg, formatPhone, shortDate, classLabel } from '../lib/util'
import { ExplainEditor, type EditPhoto } from '../components/Explain'
import { KIND_LABEL, formatSeconds, makeMeaningQuestion, shuffle } from '../lib/study'

type Tab = 'questions' | 'assign' | 'results'

/** datetime-local 입력값 <-> ISO */
export const toLocal = (iso: string | null) => {
  if (!iso) return ''
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
export const fromLocal = (v: string) => (v ? new Date(v).toISOString() : null)

export default function TeacherTestEdit() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const toast = useToast()
  const [test, setTest] = useState<Test | null>(null)
  const [qs, setQs] = useState<Question[]>([])
  const [bank, setBank] = useState<Question[]>([])
  const [words, setWords] = useState<Word[]>([])
  const [classes, setClasses] = useState<ClassRow[]>([])
  const [enrolls, setEnrolls] = useState<Enrollment[]>([])
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const [tab, setTab] = useState<Tab>('questions')
  const [modal, setModal] = useState<null | 'bank' | 'new' | 'delete' | { edit: Question }>(null)
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    try {
      const [t, b, w, c, e, a] = await Promise.all([api.getTest(id), api.listQuestions(), api.listWords(), api.listClasses(), api.listTeacherEnrollments(), api.testAttempts(id)])
      setTest(t.test)
      setQs(t.questions)
      setBank(b)
      setWords(w)
      setClasses(c)
      setEnrolls(e)
      setAttempts(a)
    } catch (e) {
      setErr(errMsg(e))
    }
  }, [id])
  useEffect(() => {
    load()
  }, [load])

  const wordMap = useMemo(() => new Map(words.map((w) => [w.id, w])), [words])
  if (err) return <><TeacherHeader /><main className="wide"><div className="error">{err}</div><Link to="/t/tests">테스트 목록으로</Link></main></>
  if (!test) return <><TeacherHeader /><main className="wide muted">불러오는 중…</main></>

  const setOrder = async (list: Question[]) => {
    await api.setTestQuestions(test.id, list.map((q) => q.id))
    setQs(list)
  }
  const remove = (q: Question) => setOrder(qs.filter((x) => x.id !== q.id)).then(() => toast.show('테스트에서 뺐어요'))

  async function regenerate(q: Question) {
    try {
      if (q.kind === 'meaning') {
        const w = q.word_id ? wordMap.get(q.word_id) : undefined
        if (!w) return toast.show('연결된 단어가 없어 다시 만들 수 없어요')
        const fresh = makeMeaningQuestion(w, words)
        await api.updateQuestion(q.id, { choices: fresh.choices, answer: fresh.answer })
        toast.show('보기를 새로 섞었어요')
        load()
        return
      }
      const used = new Set(qs.map((x) => x.id))
      const cand = shuffle(bank.filter((b) => b.kind === q.kind && !used.has(b.id) && (q.day === null || b.day === q.day)))
      const other = cand.find((b) => b.reviewed) ?? cand[0]
      if (!other) return toast.show('같은 유형·Day의 다른 문제가 문제 은행에 없어요')
      await setOrder(qs.map((x) => (x.id === q.id ? other : x)))
      toast.show('다른 문제로 바꿨어요')
    } catch (e) {
      toast.show(errMsg(e))
    }
  }

  const st = testState(test)
  const unreviewed = qs.filter((q) => !q.reviewed).length
  const counts = { meaning: 0, vocab: 0, pos: 0 } as Record<string, number>
  qs.forEach((q) => counts[q.kind]++)

  return (
    <>
      <TeacherHeader />
      <main className="wide">
        <div className="between" style={{ alignItems: 'flex-end' }}>
          <div className="grow">
            <Link to="/t/tests" className="small">‹ 테스트 목록</Link>
            <input
              className="title-input"
              aria-label="테스트 제목"
              defaultValue={test.title}
              onBlur={(e) => e.target.value.trim() && e.target.value !== test.title && api.updateTest(test.id, { title: e.target.value.trim() }).then(() => toast.show('제목을 바꿨어요'))}
            />
            <div className="row small muted">
              <span className={`chip ${st.cls}`}>{st.label}</span>
              <span>{(test.class_ids ?? []).map((id) => classes.find((c) => c.id === id)).filter(Boolean).map((c) => classLabel(c)).join(', ') || '반 미지정'}</span>
              <span>· {qs.length}문항 (뜻 {counts.meaning} · 어휘 {counts.vocab} · 품사 {counts.pos}) · 문항당 {test.per_question_sec}초</span>
            </div>
          </div>
        </div>

        <div className="seg" role="tablist">
          {([['questions', `문항 검수 ${qs.length}`], ['assign', '배정'], ['results', `결과 ${attempts.length ? attempts.length + '건' : ''}`]] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>

        {tab === 'questions' && (
          <>
            {unreviewed > 0 && <div className="banner small"><span className="grow"><b>검수 전 문항 {unreviewed}개</b>가 있어요. 내용을 확인하고 "검수 완료"를 눌러 주세요.</span></div>}
            {test.status === 'published' && attempts.length > 0 && <div className="notice small">이미 응시한 학생이 있어요. 문항을 바꾸면 그 뒤 응시자부터 적용돼요.</div>}
            <div className="row">
              <button className="btn sm" onClick={() => setModal('bank')}>문제 은행에서 추가</button>
              <button className="btn sm" onClick={() => setModal('new')}>{Icon.plus(14)} 새 문항 직접 작성</button>
            </div>
            <div className="q-grid">
              {qs.map((q, i) => (
                <QuestionCard
                  key={q.id}
                  q={q}
                  n={i + 1}
                  words={wordMap}
                  actions={
                    <>
                      {!q.reviewed && <button className="btn sm primary" onClick={() => api.updateQuestion(q.id, { reviewed: true }).then(load)}>검수 완료</button>}
                      {!isLc(q.kind) && <button className="btn sm" onClick={() => setModal({ edit: q })}>수정</button>}
                      {!isLc(q.kind) && <button className="btn sm" onClick={() => regenerate(q)} title={q.kind === 'meaning' ? '보기를 새로 뽑아요' : '같은 유형의 다른 문제로 바꿔요'}>다시 만들기</button>}
                      <button className="btn sm ghost" style={{ color: 'var(--orange)' }} onClick={() => remove(q)}>빼기</button>
                    </>
                  }
                />
              ))}
            </div>
            {qs.length === 0 && <div className="card empty">문항이 없어요. 위 버튼으로 추가해 주세요.</div>}
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn primary" onClick={() => setTab('assign')}>검수 끝, 배정하러 가기</button>
            </div>
          </>
        )}

        {tab === 'assign' && <AssignPanel test={test} classes={classes} unreviewed={unreviewed} count={qs.length} onSaved={(m) => { toast.show(m); load() }} />}

        {tab === 'results' && <Results test={test} qs={qs} attempts={attempts} enrolls={enrolls} words={wordMap} />}

        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button className="btn sm ghost" style={{ color: 'var(--red)' }} onClick={() => setModal('delete')}>이 테스트 삭제</button>
        </div>
      </main>

      {modal === 'new' && (
        <Modal title="새 문항" onClose={() => setModal(null)}>
          <QuestionForm
            words={words}
            initial={{ day: qs[0]?.day ?? 1 }}
            onSave={async (q) => {
              const [made] = await api.insertQuestions([q])
              await setOrder([...qs, made])
              setModal(null)
              toast.show('문항을 추가했어요 (문제 은행에도 저장됨)')
              load()
            }}
          />
        </Modal>
      )}
      {modal && typeof modal === 'object' && (
        <Modal title="문항 수정" onClose={() => setModal(null)}>
          {modal.edit.owner_id === null && <p className="tiny muted">공용 문제예요. 고치면 문제 은행의 원본도 같이 바뀌어요.</p>}
          <QuestionForm
            words={words}
            initial={modal.edit}
            onSave={async (q) => {
              await api.updateQuestion(modal.edit.id, q)
              setModal(null)
              toast.show('저장했어요')
              load()
            }}
          />
        </Modal>
      )}
      {modal === 'bank' && (
        <BankPicker
          bank={bank.filter((b) => b.kind !== 'meaning' && !qs.some((q) => q.id === b.id))}
          words={wordMap}
          onClose={() => setModal(null)}
          onPick={async (list) => {
            await setOrder([...qs, ...list])
            setModal(null)
            toast.show(`${list.length}문항을 추가했어요`)
          }}
        />
      )}
      {modal === 'delete' && (
        <Modal title="테스트 삭제" onClose={() => setModal(null)}>
          <p style={{ lineHeight: 1.6 }}>이 테스트와 학생들의 응시 기록이 모두 지워져요. 문제 은행의 문제는 남아요.</p>
          <button className="btn danger-fill block" onClick={() => api.deleteTest(test.id).then(() => nav('/t/tests', { replace: true }))}>삭제하기</button>
          <button className="btn block" onClick={() => setModal(null)}>취소</button>
        </Modal>
      )}
      {toast.node}
    </>
  )
}

function AssignPanel({ test, classes, unreviewed, count, onSaved }: { test: Test; classes: ClassRow[]; unreviewed: number; count: number; onSaved: (m: string) => void }) {
  const [classIds, setClassIds] = useState<string[]>(test.class_ids ?? (test.class_id ? [test.class_id] : []))
  const [start, setStart] = useState(toLocal(test.start_at))
  const [end, setEnd] = useState(toLocal(test.end_at))
  const [max, setMax] = useState(test.max_attempts)
  const [reveal, setReveal] = useState(test.reveal)
  const [sec, setSec] = useState(test.per_question_sec)
  const [shuffleOn, setShuffleOn] = useState(test.shuffle)
  const [err, setErr] = useState('')
  const [bonusOn, setBonusOn] = useState(test.bonus_day != null)
  const [bonusDay, setBonusDay] = useState(test.bonus_day ?? 1)
  const [paperNote, setPaperNote] = useState(test.paper_note ?? '')
  const [paperPhotos, setPaperPhotos] = useState<EditPhoto[]>((test.paper_photos ?? []).map((p, i) => ({ path: p, url: test.paper_photo_urls?.[i] ?? p })))
  const hasPaper = !!paperNote.trim() || paperPhotos.length > 0

  async function save(publish: boolean) {
    setErr('')
    if (publish && classIds.length === 0) return setErr('배정할 반을 하나 이상 골라 주세요.')
    if (publish && count === 0 && !hasPaper) return setErr('문항이 없어요. (종이 지문 해설만 올릴 때는 아래 해설을 채워 주세요)')
    if (start && end && new Date(start) >= new Date(end)) return setErr('마감이 시작보다 뒤여야 해요.')
    if (reveal === 'after_end' && !end) return setErr('"마감 후 공개"를 쓰려면 마감 시각을 정해 주세요.')
    try {
      await api.setTestClasses(test.id, classIds)
      await api.updateTest(test.id, {
        start_at: fromLocal(start),
        end_at: fromLocal(end),
        max_attempts: max,
        reveal,
        per_question_sec: sec,
        shuffle: shuffleOn,
        status: publish ? 'published' : 'draft',
        bonus_day: bonusOn ? bonusDay : null,
        paper_note: paperNote.trim(),
        paper_photos: paperPhotos.map((p) => p.path),
      })
      onSaved(publish ? '반에 배정했어요. 학생 앱에 바로 보여요.' : test.status === 'published' ? '배정을 취소했어요' : '저장했어요')
    } catch (e) {
      setErr(errMsg(e))
    }
  }

  return (
    <div className="card stack" style={{ maxWidth: 640 }}>
      <div className="field">
        <label>대상 반 (여러 반 고를 수 있어요)</label>
        <div className="row" style={{ gap: 8 }}>
          {classes.length === 0 && <span className="small muted">먼저 반을 만들어 주세요.</span>}
          {classes.map((c) => {
            const on = classIds.includes(c.id)
            return (
              <button key={c.id} type="button" className={`btn sm ${on ? 'primary' : ''}`} aria-pressed={on} onClick={() => setClassIds(on ? classIds.filter((x) => x !== c.id) : [...classIds, c.id])}>
                {on ? '✓ ' : ''}{classLabel(c)}
              </button>
            )
          })}
        </div>
      </div>
      <div className="row">
        <div className="field grow"><label htmlFor="as">응시 시작 (비우면 바로)</label><input id="as" className="input" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></div>
        <div className="field grow"><label htmlFor="ae">마감 (비우면 제한 없음)</label><input id="ae" className="input" type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
      </div>
      <div className="row">
        <div className="field" style={{ width: 150 }}><label htmlFor="am">응시 가능 횟수</label><input id="am" className="input" type="number" min={1} max={20} value={max} onChange={(e) => setMax(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} /></div>
        <div className="field" style={{ width: 150 }}><label htmlFor="sec">문항당 시간(초)</label><input id="sec" className="input" type="number" min={5} max={300} value={sec} onChange={(e) => setSec(Math.max(5, Math.min(300, Number(e.target.value) || 20)))} /></div>
        <div className="field grow">
          <label htmlFor="ar">정답 공개</label>
          <select id="ar" className="input" value={reveal} onChange={(e) => setReveal(e.target.value as Test['reveal'])}>
            <option value="after_submit">제출하자마자</option>
            <option value="after_end">마감 후</option>
            <option value="never">공개 안 함 (점수만)</option>
          </select>
        </div>
      </div>
      <label className="check"><input type="checkbox" checked={shuffleOn} onChange={(e) => setShuffleOn(e.target.checked)} /> 학생마다 문항 순서 섞기</label>
      <div className="card tight stack bonus-card" style={{ gap: 8 }}>
        <label className="check"><input type="checkbox" checked={bonusOn} onChange={(e) => setBonusOn(e.target.checked)} /> <b>단어 보너스 세션으로 쓰기</b></label>
        {bonusOn && (
          <div className="row" style={{ gap: 8, alignItems: 'center' }}>
            <span className="small">Day</span>
            <input className="input" type="number" min={1} max={60} style={{ width: 90 }} value={bonusDay} onChange={(e) => setBonusDay(Math.max(1, Math.min(60, Number(e.target.value) || 1)))} aria-label="Day 번호" />
            <span className="small muted">단어 테스트를 90점 이상으로 통과한 학생에게만 열려요 (선택 학습)</span>
          </div>
        )}
        <ExplainEditor label="종이 지문 해설 (Part 7 등, 선택)" hint="지문은 종이로 나눠 주고, 앱에서는 이 해설만 보여요. 문항 없이 해설만 올려도 돼요."
          text={paperNote} setText={setPaperNote} photos={paperPhotos} setPhotos={setPaperPhotos} />
      </div>
      {unreviewed > 0 && <div className="notice small">검수 전 문항이 {unreviewed}개 있어요. 그대로 배정해도 되지만, 먼저 확인하는 걸 권해요.</div>}
      {err && <div className="error">{err}</div>}
      <div className="row">
        <button className="btn primary" onClick={() => save(true)}>{test.status === 'published' ? '배정 내용 저장' : '반에 배정하기'}</button>
        {test.status === 'published' ? (
          <button className="btn" onClick={() => save(false)}>배정 취소 (학생에게 숨기기)</button>
        ) : (
          <button className="btn" onClick={() => save(false)}>임시 저장</button>
        )}
      </div>
    </div>
  )
}

function Results({ test, qs, attempts, enrolls, words }: { test: Test; qs: Question[]; attempts: Attempt[]; enrolls: Enrollment[]; words: Map<number, Word> }) {
  const cls = test.class_ids ?? (test.class_id ? [test.class_id] : [])
  const students = [...new Map(enrolls.filter((e) => cls.includes(e.class_id) && e.status === 'active').map((e) => [e.student_id, e])).values()]
  const byStudent = new Map<string, Attempt[]>()
  for (const a of attempts) byStudent.set(a.student_id, [...(byStudent.get(a.student_id) ?? []), a])
  const latest = [...byStudent.values()].map((list) => list[list.length - 1])
  const avg = latest.length ? Math.round((latest.reduce((s, a) => s + a.score / Math.max(1, a.total), 0) / latest.length) * 100) : 0

  const perQ = qs.map((q, i) => {
    const answered = latest.filter((a) => q.id in a.answers || true)
    const right = answered.filter((a) => a.answers[q.id] === q.answer).length
    return { q, n: i + 1, rate: answered.length ? Math.round((right / answered.length) * 100) : 0, wrong: answered.length - right }
  })
  const missedWords = new Map<number, number>()
  perQ.forEach(({ q, wrong }) => q.word_id && wrong > 0 && missedWords.set(q.word_id, (missedWords.get(q.word_id) ?? 0) + wrong))
  const topMissed = [...missedWords.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)

  if (test.status === 'draft' && attempts.length === 0) return <div className="card empty">반에 배정하면 결과가 여기에 쌓여요.</div>

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="stat-row" style={{ fontSize: 14 }}>
        <span>응시 <b>{byStudent.size}</b> / {students.length}명</span>
        <span>평균 정답률 <b>{avg}%</b></span>
      </div>
      <div className="table-wrap">
        <table className="list">
          <thead><tr><th>이름</th><th>휴대폰</th><th>최근 점수</th><th>최고 점수</th><th>응시 횟수</th><th>걸린 시간</th><th>제출</th></tr></thead>
          <tbody>
            {students.map((e) => {
              const list = byStudent.get(e.student_id) ?? []
              const last = list[list.length - 1]
              const best = list.reduce((m, a) => Math.max(m, a.score), 0)
              return (
                <tr key={e.id}>
                  <td className="bold">{e.student?.name}</td>
                  <td className="muted">{formatPhone(e.student?.phone ?? '')}</td>
                  {last ? (
                    <>
                      <td style={{ fontWeight: 700, color: last.score / last.total >= 0.8 ? 'var(--indigo)' : 'var(--orange)' }}>{last.score} / {last.total}</td>
                      <td>{best} / {last.total}</td>
                      <td>{list.length}회</td>
                      <td className="muted">{formatSeconds(last.seconds)}</td>
                      <td className="muted">{shortDate(last.submitted_at)}</td>
                    </>
                  ) : (
                    <td colSpan={5}><span className="chip orange">미응시</span></td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
        {students.length === 0 && <div className="empty">배정한 반에 재원생이 없어요.</div>}
      </div>

      {latest.length > 0 && (
        <div className="two-col">
          <div className="card stack">
            <div className="bold">문항별 정답률 (낮은 순)</div>
            {[...perQ].sort((a, b) => a.rate - b.rate).map(({ q, n, rate }) => (
              <div key={q.id} className="stack" style={{ gap: 4 }}>
                <div className="between small">
                  <span className="grow" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    <b>{n}.</b> <span className="muted">{KIND_LABEL[q.kind]}</span> {q.prompt || (q.script ?? '').split('\n')[0]}
                  </span>
                  <b style={{ color: rate < 60 ? 'var(--orange)' : 'var(--indigo)' }}>{rate}%</b>
                </div>
                <div className="bar thin"><span style={{ width: `${rate}%`, background: rate < 60 ? 'var(--orange)' : undefined }} /></div>
              </div>
            ))}
          </div>
          <div className="card stack">
            <div className="bold">많이 틀린 단어</div>
            {topMissed.length === 0 && <div className="small muted">틀린 단어가 없어요.</div>}
            {topMissed.map(([wid, n], i) => {
              const w = words.get(wid)
              return (
                <div key={wid} className="between small">
                  <span><b>{i + 1}</b> {w?.word} <span className="muted">{w?.meaning}</span></span>
                  <span className="chip orange">{n}명</span>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

export function BankPicker({ bank, words, onClose, onPick }: { bank: Question[]; words: Map<number, Word>; onClose: () => void; onPick: (q: Question[]) => void }) {
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [kind, setKind] = useState<'vocab' | 'pos' | 'lc'>('vocab')
  const list = bank.filter((q) => (kind === 'lc' ? isLc(q.kind) : q.kind === kind))
  // LC 세트(Part 3·4)는 3문항을 한꺼번에 고르고 빼요
  const groups = groupSets(list)
  const lcCount = bank.filter((q) => isLc(q.kind)).length
  return (
    <Modal title="문제 은행에서 추가" onClose={onClose}>
      <div className="seg">
        <button className={kind === 'vocab' ? 'on' : ''} onClick={() => setKind('vocab')}>어휘 {bank.filter((q) => q.kind === 'vocab').length}</button>
        <button className={kind === 'pos' ? 'on' : ''} onClick={() => setKind('pos')}>품사 {bank.filter((q) => q.kind === 'pos').length}</button>
        <button className={kind === 'lc' ? 'on' : ''} onClick={() => setKind('lc')}>LC {lcCount}</button>
      </div>
      <div className="stack" style={{ maxHeight: '50vh', overflow: 'auto', gap: 8 }}>
        {groups.length === 0 && <div className="empty">더 넣을 문제가 없어요.</div>}
        {groups.map((g) => {
          const q = g[0]
          const lc = isLc(q.kind)
          return (
            <label key={q.id} className="check card tight" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={sel.has(q.id)}
                onChange={(e) => {
                  const s = new Set(sel)
                  for (const x of g) {
                    if (e.target.checked) s.add(x.id)
                    else s.delete(x.id)
                  }
                  setSel(s)
                }}
              />
              <span className="small" style={{ lineHeight: 1.5 }}>
                <span className="muted">
                  {lc
                    ? `${LC_INFO[q.kind].label} ${LC_INFO[q.kind].title}${g.length > 1 ? ` · ${g.length}문항` : ''}${q.audio_url ? '' : ' · 임시 음성'}`
                    : `Day ${q.day ?? '-'} · ${q.word_id ? words.get(q.word_id)?.word ?? '' : ''}`}
                  {!q.reviewed && ' · 검수 전'}
                </span>
                <br />
                {lc ? (g.map((x) => x.prompt).filter(Boolean).join(' / ') || (q.script ?? '').split('\n')[0]) : q.prompt}
              </span>
            </label>
          )
        })}
      </div>
      <button className="btn primary block" disabled={sel.size === 0} onClick={() => onPick(bank.filter((q) => sel.has(q.id)))}>{sel.size}문항 추가</button>
    </Modal>
  )
}
