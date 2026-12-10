import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { GripIcon, useDragReorder } from '../lib/dragReorder'
import type { ClassRow, Question, Test, TestFolder, Word } from '../lib/types'
import { Icon, Modal, useToast } from '../components/ui'
import { TeacherHeader } from './TeacherHome'
import { errMsg, shortDate, classLabel } from '../lib/util'
import { makeMeaningQuestion, shuffle } from '../lib/study'

export function testState(t: Test) {
  if (t.status === 'draft') return { label: '작성 중', cls: '' }
  const now = Date.now()
  if (t.start_at && now < Date.parse(t.start_at)) return { label: '시작 전', cls: 'indigo' }
  if (t.end_at && now > Date.parse(t.end_at)) return { label: '마감', cls: '' }
  return { label: '응시 중', cls: 'green' }
}

type View = { kind: 'all' } | { kind: 'unassigned' } | { kind: 'class'; id: string } | { kind: 'folder'; id: string }

export default function TeacherTests() {
  const toast = useToast()
  const [tests, setTests] = useState<Test[] | null>(null)
  const [classes, setClasses] = useState<ClassRow[]>([])
  const [folders, setFolders] = useState<TestFolder[]>([])
  const [creating, setCreating] = useState(false)
  const [err, setErr] = useState('')
  const [view, setView] = useState<View>({ kind: 'all' })
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [lastClicked, setLastClicked] = useState<string | null>(null)
  const [modal, setModal] = useState<null | 'class' | 'folder' | 'delete' | 'newFolder' | { rename: TestFolder } | { delFolder: TestFolder }>(null)

  const load = useCallback(async () => {
    try {
      const [t, c, f] = await Promise.all([api.listTests(), api.listClasses(), api.listTestFolders().catch(() => [] as TestFolder[])])
      setTests(t)
      setClasses(c)
      setFolders(f)
    } catch (e) {
      setErr(errMsg(e))
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const className = (id: string) => classLabel(classes.find((c) => c.id === id))
  const inView = (t: Test) =>
    view.kind === 'all' ? true
      : view.kind === 'unassigned' ? !(t.class_ids ?? []).length
        : view.kind === 'class' ? (t.class_ids ?? []).includes(view.id)
          : (t.folder_ids ?? []).includes(view.id)
  const shown = (tests ?? []).filter((t) => inView(t) && (!q.trim() || t.title.toLowerCase().includes(q.trim().toLowerCase())))
  const selected = (tests ?? []).filter((t) => sel.has(t.id))
  const allOn = shown.length > 0 && shown.every((t) => sel.has(t.id))
  const viewTitle =
    view.kind === 'all' ? '만든 테스트' : view.kind === 'unassigned' ? '반 미배정' : view.kind === 'class' ? className(view.id) : folders.find((f) => f.id === view.id)?.name ?? '폴더'
  const count = (v: View) => (tests ?? []).filter((t) => {
    if (v.kind === 'all') return true
    if (v.kind === 'unassigned') return !(t.class_ids ?? []).length
    if (v.kind === 'class') return (t.class_ids ?? []).includes(v.id)
    return (t.folder_ids ?? []).includes(v.id)
  }).length
  const same = (a: View, b: View) => a.kind === b.kind && ('id' in a ? a.id : '') === ('id' in b ? b.id : '')

  function go(v: View) {
    setView(v)
    setSel(new Set())
  }

  // 체크: Shift를 누른 채 누르면 사이에 있는 테스트를 한꺼번에
  function check(id: string, on: boolean, shift: boolean) {
    const s = new Set(sel)
    if (shift && lastClicked) {
      const ids = shown.map((t) => t.id)
      const a = ids.indexOf(lastClicked)
      const b = ids.indexOf(id)
      if (a >= 0 && b >= 0) for (const x of ids.slice(Math.min(a, b), Math.max(a, b) + 1)) on ? s.add(x) : s.delete(x)
    } else on ? s.add(id) : s.delete(id)
    setSel(s)
    setLastClicked(id)
  }

  async function run(fn: () => Promise<unknown>, msg: string) {
    try {
      await fn()
      toast.show(msg)
      setModal(null)
      setSel(new Set())
      await load()
    } catch (e) {
      toast.show(errMsg(e))
    }
  }

  // ≡ 손잡이로 순서 바꾸기 (목록·왼쪽 반 목록)
  const saveOrder = (fn: () => Promise<unknown>) => fn().then(() => toast.show('순서를 저장했어요')).catch((e) => toast.show(errMsg(e)))
  const rowDrag = useDragReorder('test', tests, setTests as (l: NonNullable<typeof tests>) => void, (x) => x.id, (ids) => saveOrder(() => api.reorderTests(ids)))
  const sideDrag = useDragReorder('side', classes, setClasses, (c) => c.id, (ids) => saveOrder(() => api.reorderClasses(ids)))

  const sideItem = ({ v, icon, label, sub, drag }: { v: View; icon: string; label: string; sub?: string; drag?: string }) => (
    <button key={'id' in v ? v.id : v.kind} data-dnd={drag ? `side:${drag}` : undefined} className={`side-item ${same(view, v) ? 'on' : ''} ${drag && sideDrag.dragId === drag ? 'dragging' : ''}`} onClick={() => go(v)}>
      {drag && classes.length > 1 ? <span {...sideDrag.handle(drag, label)}><GripIcon size={16} /></span> : <span aria-hidden="true">{icon}</span>}
      <span className="grow ellipsis">{label}{sub ? <span className="side-sub">{sub}</span> : null}</span>
      <span className="tiny muted">{count(v)}</span>
    </button>
  )

  return (
    <>
      <TeacherHeader />
      <main className="wide">
        <div className="between">
          <div>
            <div className="small muted">만든 테스트는 왼쪽 목록에 쌓여요. 체크해서 반에 배정하거나 폴더로 정리하세요.</div>
            <h1 style={{ fontSize: 26, fontWeight: 800, marginTop: 4 }}>테스트</h1>
          </div>
          <button className="btn primary" onClick={() => setCreating(true)}>{Icon.plus()} 테스트 만들기</button>
        </div>
        {err && <div className="error">{err}</div>}

        <div className="tests-layout">
          <aside className="tests-side card">
            {sideItem({ v: { kind: 'all' }, icon: '▤', label: '만든 테스트 전체' })}
            {sideItem({ v: { kind: 'unassigned' }, icon: '○', label: '반 미배정' })}
            <div className="side-head">
              <b className="small">내 반 ({classes.length})</b>
            </div>
            {classes.length === 0 && <div className="tiny muted" style={{ padding: '0 10px' }}>아직 반이 없어요.</div>}
            {classes.map((c) => sideItem({ v: { kind: 'class', id: c.id }, icon: '👥', label: c.name, sub: c.schedule, drag: c.id }))}
            <div className="side-head">
              <b className="small">내 폴더 ({folders.length})</b>
              <button className="btn sm" onClick={() => setModal('newFolder')}>+ 폴더</button>
            </div>
            {folders.length === 0 && <div className="tiny muted" style={{ padding: '0 10px' }}>폴더로 테스트를 묶어 둘 수 있어요.</div>}
            {folders.map((f) => sideItem({ v: { kind: 'folder', id: f.id }, icon: '📁', label: f.name }))}
          </aside>

          <section className="stack" style={{ minWidth: 0 }}>
            <div className="between" style={{ flexWrap: 'wrap', gap: 10 }}>
              <div className="row" style={{ gap: 8 }}>
                <h2 style={{ fontSize: 20, fontWeight: 800 }}>{viewTitle}</h2>
                <span className="small muted">{shown.length}개</span>
                {view.kind === 'folder' && (
                  <>
                    <button className="btn sm ghost" onClick={() => setModal({ rename: folders.find((f) => f.id === view.id)! })}>이름 바꾸기</button>
                    <button className="btn sm ghost" style={{ color: 'var(--red)' }} onClick={() => setModal({ delFolder: folders.find((f) => f.id === view.id)! })}>폴더 삭제</button>
                  </>
                )}
                {view.kind === 'class' && <Link className="btn sm ghost" to={`/t/class/${view.id}`}>반 화면 ›</Link>}
              </div>
              <label className="search">
                {Icon.search()}
                <span style={{ position: 'absolute', left: -9999 }}>테스트 검색</span>
                <input placeholder="테스트 이름 검색" value={q} onChange={(e) => setQ(e.target.value)} />
              </label>
            </div>

            <div className="tests-toolbar">
              <span className="small muted grow">{sel.size ? `${sel.size}개 선택` : '체크하면 여러 개를 한 번에 옮길 수 있어요 (Shift+클릭으로 범위 선택)'}</span>
              <button className="btn sm" disabled={!sel.size} onClick={() => setModal('class')}>반에 추가</button>
              <button className="btn sm" disabled={!sel.size} onClick={() => setModal('folder')}>폴더에 추가</button>
              {view.kind === 'class' && <button className="btn sm" disabled={!sel.size} onClick={() => run(() => api.removeTestsFromClass([...sel], view.id), '이 반에서 뺐어요')}>이 반에서 빼기</button>}
              {view.kind === 'folder' && <button className="btn sm" disabled={!sel.size} onClick={() => run(() => api.removeTestsFromFolder([...sel], view.id), '폴더에서 뺐어요')}>폴더에서 빼기</button>}
              <button className="btn sm ghost" style={{ color: 'var(--red)' }} disabled={!sel.size} onClick={() => setModal('delete')}>삭제</button>
              <input
                type="checkbox"
                className="big-check"
                aria-label="보이는 테스트 모두 선택"
                checked={allOn}
                onChange={(e) => {
                  const s = new Set(sel)
                  for (const t of shown) e.target.checked ? s.add(t.id) : s.delete(t.id)
                  setSel(s)
                }}
              />
            </div>

            <div className="test-list card">
              {!tests && <div className="empty">불러오는 중…</div>}
              {tests && shown.length === 0 && <div className="empty">{tests.length === 0 ? '아직 만든 테스트가 없어요. 오른쪽 위 ‘테스트 만들기’로 시작해 보세요.' : '이 목록에 테스트가 없어요.'}</div>}
              {shown.map((t) => {
                const st = testState(t)
                return (
                  <div key={t.id} data-dnd={`test:${t.id}`} className={`test-row ${sel.has(t.id) ? 'on' : ''} ${rowDrag.dragId === t.id ? 'dragging' : ''}`}>
                    <span {...rowDrag.handle(t.id, t.title)}><GripIcon /></span>
                    <span className={`chip ${st.cls}`} style={{ minWidth: 52, justifyContent: 'center' }}>{st.label}</span>
                    <div className="grow" style={{ minWidth: 0 }}>
                      <Link to={`/t/tests/${t.id}`} className="bold test-title">{t.title}</Link>{t.bonus_day != null && <span className="chip orange" style={{ marginLeft: 6, fontSize: 11, padding: '1px 7px' }}>Day {t.bonus_day} 보너스</span>}
                      <div className="row tiny muted" style={{ gap: 6, marginTop: 4 }}>
                        <span>{t.q_count ?? 0}문항</span>
                        <span>· {shortDate(t.created_at)}</span>
                        {t.start_at || t.end_at ? <span>· {shortDate(t.start_at)} ~ {shortDate(t.end_at)}</span> : null}
                        {(t.class_ids ?? []).map((c) => <span key={c} className="chip indigo">{className(c)}</span>)}
                        {(t.folder_ids ?? []).map((f) => <span key={f} className="chip">📁 {folders.find((x) => x.id === f)?.name}</span>)}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      className="big-check"
                      aria-label={`${t.title} 선택`}
                      checked={sel.has(t.id)}
                      onClick={(e) => check(t.id, !sel.has(t.id), e.shiftKey)}
                      onChange={() => {}}
                    />
                  </div>
                )
              })}
            </div>
          </section>
        </div>
      </main>

      {creating && <CreateTestModal classes={classes} onClose={() => setCreating(false)} />}
      {modal === 'class' && (
        <PickModal
          title="반에 추가"
          note={`${selected.length}개 테스트를 고른 반 학생들에게 배정해요. 작성 중인 테스트는 배정하면서 학생에게 공개돼요.`}
          items={classes.map((c) => ({ id: c.id, label: classLabel(c), sub: `${selected.filter((t) => (t.class_ids ?? []).includes(c.id)).length}/${selected.length}개 이미 배정` }))}
          multi
          empty="먼저 반을 만들어 주세요."
          action="배정하기"
          onClose={() => setModal(null)}
          onPick={(ids) => run(() => api.addTestsToClasses([...sel], ids), `${ids.length}개 반에 배정했어요`)}
        />
      )}
      {modal === 'folder' && (
        <PickModal
          title="폴더에 추가"
          note={`${selected.length}개 테스트를 넣을 폴더를 골라 주세요.`}
          items={folders.map((f) => ({ id: f.id, label: f.name, sub: `${(tests ?? []).filter((t) => (t.folder_ids ?? []).includes(f.id)).length}개 들어 있음` }))}
          empty="아직 폴더가 없어요. 아래에서 새로 만들어 넣을 수 있어요."
          action="넣기"
          allowNew
          onClose={() => setModal(null)}
          onPick={(ids, newName) =>
            run(async () => {
              const target = newName ? [(await api.createTestFolder(newName)).id] : ids
              for (const f of target) await api.addTestsToFolder([...sel], f)
            }, '폴더에 넣었어요')
          }
        />
      )}
      {modal === 'delete' && (
        <Modal title="테스트 삭제" onClose={() => setModal(null)}>
          <p style={{ lineHeight: 1.6 }}><b>{selected.map((t) => t.title).join(', ')}</b><br />{selected.length}개 테스트와 학생들의 응시 기록이 모두 지워지고 되돌릴 수 없어요. 문제 은행의 문제는 남아요.</p>
          <button className="btn danger-fill block" onClick={() => run(async () => { for (const t of selected) await api.deleteTest(t.id) }, `${selected.length}개 삭제했어요`)}>삭제하기</button>
          <button className="btn block" onClick={() => setModal(null)}>취소</button>
        </Modal>
      )}
      {modal === 'newFolder' && (
        <NameModal title="새 폴더" initial="" onClose={() => setModal(null)} onSave={(n) => run(() => api.createTestFolder(n), '폴더를 만들었어요')} />
      )}
      {modal && typeof modal === 'object' && 'rename' in modal && (
        <NameModal title="폴더 이름 바꾸기" initial={modal.rename.name} onClose={() => setModal(null)} onSave={(n) => run(() => api.renameTestFolder(modal.rename.id, n), '이름을 바꿨어요')} />
      )}
      {modal && typeof modal === 'object' && 'delFolder' in modal && (
        <Modal title="폴더 삭제" onClose={() => setModal(null)}>
          <p style={{ lineHeight: 1.6 }}><b>{modal.delFolder.name}</b> 폴더만 지워요. 안에 있던 테스트와 반 배정은 그대로 남아요.</p>
          <button className="btn danger-fill block" onClick={() => run(async () => { await api.deleteTestFolder(modal.delFolder.id); go({ kind: 'all' }) }, '폴더를 지웠어요')}>폴더 삭제</button>
          <button className="btn block" onClick={() => setModal(null)}>취소</button>
        </Modal>
      )}
      {toast.node}
    </>
  )
}

function PickModal({ title, note, items, multi, empty, action, allowNew, onClose, onPick }: {
  title: string; note: string; items: { id: string; label: string; sub?: string }[]; multi?: boolean; empty: string; action: string; allowNew?: boolean
  onClose: () => void; onPick: (ids: string[], newName?: string) => void
}) {
  const [pick, setPick] = useState<string[]>([])
  const [newName, setNewName] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Modal title={title} onClose={onClose}>
      <p className="small" style={{ lineHeight: 1.6 }}>{note}</p>
      {items.length === 0 && <div className="tiny muted">{empty}</div>}
      <div className="stack" style={{ gap: 8, maxHeight: '45vh', overflow: 'auto' }}>
        {items.map((it) => (
          <label key={it.id} className="check card tight" style={{ cursor: 'pointer' }}>
            <input
              type={multi ? 'checkbox' : 'radio'}
              name="pick"
              checked={pick.includes(it.id)}
              onChange={(e) => { setNewName(''); setPick(multi ? (e.target.checked ? [...pick, it.id] : pick.filter((x) => x !== it.id)) : [it.id]) }}
            />
            <span className="grow bold">{it.label}</span>
            {it.sub && <span className="tiny muted">{it.sub}</span>}
          </label>
        ))}
      </div>
      {allowNew && (
        <div className="field">
          <label htmlFor="nf">또는 새 폴더 만들어 넣기</label>
          <input id="nf" className="input" maxLength={40} placeholder="예: 2LC, 빈출표현 750+" value={newName} onChange={(e) => { setNewName(e.target.value); if (e.target.value) setPick([]) }} />
        </div>
      )}
      <button className="btn primary block" disabled={busy || (!pick.length && !newName.trim())} onClick={() => { setBusy(true); onPick(pick, newName.trim() || undefined) }}>
        {busy ? '처리 중…' : action}
      </button>
      <button className="btn block" onClick={onClose}>취소</button>
    </Modal>
  )
}

function NameModal({ title, initial, onClose, onSave }: { title: string; initial: string; onClose: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState(initial)
  return (
    <Modal title={title} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onSave(name.trim()) }}>
        <div className="field">
          <label htmlFor="fn">폴더 이름</label>
          <input id="fn" className="input" autoFocus maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="예: Day 테스트, 2LC" />
        </div>
        <button className="btn primary block" disabled={!name.trim()}>저장</button>
      </form>
    </Modal>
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
            {classes.map((c) => <option key={c.id} value={c.id}>{classLabel(c)}</option>)}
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
