import { posLabel } from '../lib/util'

/** 품사를 둥근 테두리 배지로, 뜻과 띄워서 보여줘요. */
export function PosBadge({ pos }: { pos: string }) {
  if (!pos) return null
  return <span className="pos-badge">{posLabel(pos)}</span>
}

export function PosMeaning({ pos, meaning, pos2, meaning2 }: { pos: string; meaning: string; pos2?: string; meaning2?: string }) {
  return (
    <>
      <PosBadge pos={pos} />{meaning}
      {pos2 ? <span className="pos-sep"><PosBadge pos={pos2} />{meaning2}</span> : null}
    </>
  )
}
