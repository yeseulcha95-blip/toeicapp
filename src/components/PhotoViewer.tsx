import { useEffect, useState } from 'react'
import { Icon } from './ui'

/** 사진 크게 보기 (여러 장이면 좌우로 넘겨요) */
export function PhotoViewer({ urls, start = 0, onClose }: { urls: string[]; start?: number; onClose: () => void }) {
  const [i, setI] = useState(start)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') setI((x) => Math.min(urls.length - 1, x + 1))
      if (e.key === 'ArrowLeft') setI((x) => Math.max(0, x - 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [urls.length, onClose])
  return (
    <div className="photo-viewer" role="dialog" aria-modal="true" aria-label="사진 크게 보기" onClick={onClose}>
      <div className="pv-top" onClick={(e) => e.stopPropagation()}>
        <span>{urls.length > 1 ? `${i + 1} / ${urls.length}` : ''}</span>
        <a className="pv-btn" href={urls[i]} target="_blank" rel="noreferrer" download>원본 열기</a>
        <button className="icon-btn" aria-label="닫기" style={{ color: '#fff' }} onClick={onClose}>{Icon.close()}</button>
      </div>
      <img src={urls[i]} alt={`사진 ${i + 1}`} onClick={(e) => e.stopPropagation()} />
      {urls.length > 1 && (
        <div className="pv-nav" onClick={(e) => e.stopPropagation()}>
          <button className="btn sm" disabled={i === 0} onClick={() => setI(i - 1)}>‹ 이전</button>
          <button className="btn sm" disabled={i === urls.length - 1} onClick={() => setI(i + 1)}>다음 ›</button>
        </div>
      )}
    </div>
  )
}

/** 사진 썸네일 줄 */
export function PhotoStrip({ urls, size = 72, onOpen, onRemove }: { urls: string[]; size?: number; onOpen?: (i: number) => void; onRemove?: (i: number) => void }) {
  return (
    <div className="photo-strip">
      {urls.map((u, i) => (
        <div key={i} className="thumb" style={{ width: size, height: size }}>
          <button type="button" onClick={() => onOpen?.(i)} aria-label={`사진 ${i + 1} 크게 보기`}>
            <img src={u} alt="" />
          </button>
          {onRemove && <button type="button" className="thumb-x" aria-label={`사진 ${i + 1} 빼기`} onClick={() => onRemove(i)}>{Icon.close(14)}</button>}
        </div>
      ))}
    </div>
  )
}
