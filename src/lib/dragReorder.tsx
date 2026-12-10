import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'

/**
 * 손잡이(≡)를 끌어서 순서 바꾸기. 마우스·터치 모두 돼요.
 * 줄(또는 카드)에 data-dnd={`${group}:${id}`} 를 달고, 손잡이에 handle(id) 를 펼쳐 주세요.
 * 끌기가 끝나면 onDone(새 순서 id 목록)을 불러요. 순서가 그대로면 부르지 않아요.
 */
export function useDragReorder<T>(group: string, list: T[] | null, setList: (l: T[]) => void, idOf: (t: T) => string, onDone: (ids: string[]) => void | Promise<void>) {
  const [dragId, setDragId] = useState<string | null>(null)
  const before = useRef('')
  // 끄는 동안 마우스(손가락)를 따라다니는 반투명 복사본
  const ghost = useRef<{ el: HTMLElement; dx: number; dy: number } | null>(null)
  const dropGhost = () => {
    ghost.current?.el.remove()
    ghost.current = null
    document.body.classList.remove('dnd-active')
  }
  useEffect(() => dropGhost, [])
  const live = useRef(list)
  live.current = list
  const endRef = useRef<() => void>(() => {})
  endRef.current = () => {
    dropGhost()
    if (!dragId) return
    setDragId(null)
    const ids = (live.current ?? []).map(idOf)
    if (ids.join() !== before.current) onDone(ids)
  }
  useEffect(() => {
    if (!dragId) return
    const end = () => endRef.current()
    const mv = (e: PointerEvent) => moveRef.current(e)
    window.addEventListener('pointermove', mv)
    window.addEventListener('pointerup', end)
    window.addEventListener('touchend', end)
    window.addEventListener('touchcancel', end)
    return () => {
      window.removeEventListener('pointermove', mv)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('touchend', end)
      window.removeEventListener('touchcancel', end)
    }
  }, [dragId])

  const moveRef = useRef<(e: { clientX: number; clientY: number }) => void>(() => {})
  moveRef.current = move
  function move(e: { clientX: number; clientY: number }) {
    const g0 = ghost.current
    if (g0) g0.el.style.transform = `translate(${e.clientX - g0.dx}px, ${e.clientY - g0.dy}px)`
    const cur = live.current
    if (!dragId || !cur) return
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-dnd]') as HTMLElement | null
    const [g, over] = (el?.dataset.dnd ?? '').split(':')
    if (g !== group || !over || over === dragId) return
    const next = [...cur]
    const from = next.findIndex((t) => idOf(t) === dragId)
    const to = next.findIndex((t) => idOf(t) === over)
    if (from < 0 || to < 0) return
    next.splice(to, 0, next.splice(from, 1)[0])
    setList(next)
  }

  const handle = (id: string, label: string) => ({
    className: 'drag-handle',
    role: 'button' as const,
    'aria-label': `${label} 순서 옮기기`,
    title: '끌어서 순서 바꾸기',
    onClick: (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation() },
    onPointerDown: (e: RPointerEvent) => {
      e.preventDefault()
      e.stopPropagation()
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      before.current = (live.current ?? []).map(idOf).join()
      const row = (e.currentTarget as HTMLElement).closest('[data-dnd]') as HTMLElement | null
      if (row) {
        dropGhost()
        const r = row.getBoundingClientRect()
        const el = row.cloneNode(true) as HTMLElement
        el.removeAttribute('data-dnd')
        el.classList.remove('dragging')
        el.classList.add('drag-ghost')
        Object.assign(el.style, { position: 'fixed', left: '0px', top: '0px', width: `${r.width}px`, height: `${r.height}px`, margin: '0', pointerEvents: 'none', zIndex: '1000' })
        const dx = e.clientX - r.left
        const dy = e.clientY - r.top
        el.style.transform = `translate(${r.left}px, ${r.top}px)`
        document.body.appendChild(el)
        document.body.classList.add('dnd-active')
        ghost.current = { el, dx, dy }
      }
      setDragId(id)
    },
    onPointerUp: () => endRef.current(),
    onPointerCancel: () => endRef.current(),
  })
  return { dragId, handle }
}

/** ≡ 모양 손잡이 아이콘 */
export function GripIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M4 6h12M4 10h12M4 14h12" />
    </svg>
  )
}
