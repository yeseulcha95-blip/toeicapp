import { useState } from 'react'
import { PhotoStrip, PhotoViewer } from './PhotoViewer'
import { Linkify } from '../pages/StudentLessons'
import { api } from '../lib/api'
import { uploadPhotoFile } from '../lib/photo'
import { errMsg } from '../lib/util'

/** 16단계: 해설 글 + 해설 사진 (Part 7 종이 지문 해설, 스터디 가로 풀기 해설) */
export function ExplainBlock({ title, text, urls }: { title: string; text?: string; urls?: string[] }) {
  const [viewer, setViewer] = useState<number | null>(null)
  const list = (urls ?? []).filter(Boolean)
  if (!text?.trim() && list.length === 0) return null
  return (
    <div className="card stack">
      <b>{title}</b>
      {text?.trim() && <Linkify text={text} />}
      {list.length > 0 && <PhotoStrip urls={list} size={96} onOpen={(i) => setViewer(i)} />}
      {viewer != null && <PhotoViewer urls={list} start={viewer} onClose={() => setViewer(null)} />}
    </div>
  )
}

export interface EditPhoto { path: string; url: string }

/** 선생님: 해설 글 + 사진 고치기 */
export function ExplainEditor({ label, hint, text, setText, photos, setPhotos }: {
  label: string; hint?: string; text?: string; setText?: (v: string) => void; photos: EditPhoto[]; setPhotos: (f: (p: EditPhoto[]) => EditPhoto[]) => void
}) {
  const [busy, setBusy] = useState(0)
  const [err, setErr] = useState('')
  async function add(files: FileList | null) {
    if (!files?.length) return
    setErr('')
    const pick = [...files].slice(0, Math.max(0, 10 - photos.length))
    setBusy(pick.length)
    for (const f of pick) {
      try {
        const path = await uploadPhotoFile(f)
        setPhotos((p) => [...p, { path, url: api.mode === 'demo' ? path : URL.createObjectURL(f) }])
      } catch (e) {
        setErr(errMsg(e))
      } finally {
        setBusy((n) => n - 1)
      }
    }
  }
  return (
    <div className="field">
      <label>{label}</label>
      {hint && <span className="tiny muted">{hint}</span>}
      {setText && <textarea className="input" style={{ height: 120, padding: 12 }} maxLength={4000} value={text ?? ''} onChange={(e) => setText(e.target.value)} placeholder="예: 147. (B) 두 번째 문단 첫 문장…" />}
      {photos.length > 0 && <PhotoStrip urls={photos.map((p) => p.url)} size={72} onOpen={() => {}} onRemove={(i) => setPhotos((p) => p.filter((_, k) => k !== i))} />}
      <label className="btn sm" style={{ alignSelf: 'flex-start', cursor: 'pointer' }}>
        <input type="file" accept="image/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = '' }} />
        {busy > 0 ? `올리는 중… (${busy})` : '해설 사진 넣기'}
      </label>
      {err && <div className="error">{err}</div>}
    </div>
  )
}
