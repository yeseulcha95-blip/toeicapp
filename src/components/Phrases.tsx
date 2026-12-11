import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import { errMsg } from '../lib/util'
import { GripIcon, useDragReorder } from '../lib/dragReorder'
import { Icon, Modal } from './ui'

/** 처음 쓰는 선생님에게 보여 주는 기본 문구 (지우거나 고칠 수 있어요) */
export const DEFAULT_PHRASES = [
  '숙제 확인했어요. 수고했어요!',
  '단어 테스트 다시 응시해 주세요.',
  '오늘 수업 영상 꼭 보세요.',
  '오답노트 정리해서 사진으로 보내 주세요.',
  '잘했어요 👏',
  '궁금한 점 있으면 언제든 물어보세요 😊',
]

// 여러 화면(채팅·공지)이 같은 목록을 쓰도록 한 번만 불러와 나눠 써요
let cache: string[] | null = null
const listeners = new Set<(l: string[]) => void>()
function publish(l: string[]) {
  cache = l
  listeners.forEach((f) => f(l))
}

export function usePhrases() {
  const [list, setList] = useState<string[] | null>(cache)
  useEffect(() => {
    listeners.add(setList)
    if (!cache) api.listPhrases().then((l) => publish(l ?? DEFAULT_PHRASES)).catch(() => publish(DEFAULT_PHRASES))
    return () => void listeners.delete(setList)
  }, [])
  async function save(next: string[]) {
    const prev = cache
    publish(next)
    try {
      await api.savePhrases(next)
    } catch (e) {
      if (prev) publish(prev)
      throw e
    }
  }
  return { list, save }
}

/** 문구 버튼 모음. 누르면 onPick(문구). 맨 끝 ‘편집’으로 추가·수정·삭제·순서 바꾸기 */
export function PhrasePanel({ onPick, onToast }: { onPick: (text: string) => void; onToast: (msg: string) => void }) {
  const { list, save } = usePhrases()
  const [editing, setEditing] = useState(false)
  return (
    <div className="phrase-panel" aria-label="자주 쓰는 문구">
      <div className="between" style={{ margin: '4px 2px 6px' }}>
        <span className="tiny muted bold">자주 쓰는 문구 · 누르면 입력창에 들어가요</span>
        <button type="button" className="btn sm ghost" onClick={() => setEditing(true)}>{Icon.pencil(14)} 편집</button>
      </div>
      {!list && <div className="tiny muted" style={{ padding: 6 }}>불러오는 중…</div>}
      {list && list.length === 0 && (
        <button type="button" className="phrase-chip add" onClick={() => setEditing(true)}>{Icon.plus(14)} 문구 추가하기</button>
      )}
      <div className="phrase-list">
        {list?.map((p, i) => (
          <button key={`${i}-${p}`} type="button" className="phrase-chip" onClick={() => onPick(p)} title={p}>{p}</button>
        ))}
      </div>
      {editing && list && (
        <PhraseEditor
          initial={list}
          onClose={() => setEditing(false)}
          onSave={async (next) => {
            try {
              await save(next)
              setEditing(false)
              onToast('문구를 저장했어요')
            } catch (e) {
              onToast(errMsg(e))
            }
          }}
        />
      )}
    </div>
  )
}

type Row = { id: string; text: string }
let seq = 0
const toRows = (l: string[]): Row[] => l.map((text) => ({ id: `p${++seq}`, text }))

function PhraseEditor({ initial, onClose, onSave }: { initial: string[]; onClose: () => void; onSave: (l: string[]) => Promise<void> }) {
  const [rows, setRows] = useState<Row[]>(() => toRows(initial))
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const addRef = useRef<HTMLInputElement>(null)
  const { dragId, handle } = useDragReorder('phrase', rows, setRows, (r) => r.id, () => {})

  function add() {
    const t = draft.trim()
    if (!t) return
    setRows((r) => [...r, ...toRows([t])])
    setDraft('')
    addRef.current?.focus()
  }

  const clean = [...rows.map((r) => r.text), draft].map((t) => t.trim()).filter(Boolean).slice(0, 50)
  const full = rows.length >= 50

  return (
    <Modal title="자주 쓰는 문구 편집" onClose={onClose}>
      <div className="small muted">채팅과 반 공지에서 한 번에 넣을 문구예요. ≡ 를 끌어서 순서를 바꿀 수 있어요.</div>
      <ul className="phrase-edit">
        {rows.map((r) => (
          <li key={r.id} data-dnd={`phrase:${r.id}`} className={dragId === r.id ? 'dragging' : ''}>
            <span {...handle(r.id, r.text || '문구')}><GripIcon size={18} /></span>
            <AutoText value={r.text} onChange={(v) => setRows((l) => l.map((x) => (x.id === r.id ? { ...x, text: v } : x)))} />
            <button type="button" className="icon-btn" aria-label={`${r.text} 지우기`} onClick={() => setRows((l) => l.filter((x) => x.id !== r.id))}>{Icon.close(18)}</button>
          </li>
        ))}
        {rows.length === 0 && <li className="small muted" style={{ padding: '8px 4px' }}>문구가 없어요. 아래에서 추가해 보세요.</li>}
      </ul>
      <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
        <input
          ref={addRef}
          className="input"
          style={{ flex: 1, minWidth: 0 }}
          maxLength={500}
          placeholder={full ? '문구는 50개까지 저장할 수 있어요' : '새 문구 입력'}
          value={draft}
          disabled={full}
          aria-label="새 문구"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault()
              add()
            }
          }}
        />
        <button type="button" className="btn" disabled={!draft.trim() || full} onClick={add}>{Icon.plus(16)} 추가</button>
      </div>
      <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
        <button type="button" className="btn ghost" onClick={() => setRows(toRows(DEFAULT_PHRASES))}>기본 문구로</button>
        <button type="button" className="btn primary grow" disabled={busy} onClick={async () => { setBusy(true); await onSave(clean); setBusy(false) }}>
          {busy ? '저장 중…' : '저장'}
        </button>
      </div>
    </Modal>
  )
}

/** 글 길이에 맞춰 높이가 늘어나는 입력칸 */
function AutoText({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [value])
  return <textarea ref={ref} className="input" rows={1} maxLength={500} value={value} aria-label="문구" onChange={(e) => onChange(e.target.value)} />
}
