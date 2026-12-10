import { useRef, useState } from 'react'
import { api } from '../lib/api'
import type { AnswerFile, HomeworkAnswer } from '../lib/types'
import { shrinkPhoto } from '../lib/photo'
import { errMsg } from '../lib/util'
import { Icon } from './ui'
import { PhotoViewer } from './PhotoViewer'
import { Linkify } from '../pages/StudentLessons'

export const MAX_ANSWER_FILES = 10

/** PDF 열기: 체험판(파일 데이터)은 잠깐 쓰는 주소로 바꿔서 새 창에 */
async function openPdf(f: AnswerFile) {
  const url = f.url || f.path
  if (url.startsWith('data:')) {
    const blob = await (await fetch(url)).blob()
    window.open(URL.createObjectURL(blob), '_blank', 'noopener')
  } else {
    window.open(url, '_blank', 'noopener')
  }
}

/** 답지 보기: 사진은 눌러서 크게, PDF는 새 창 */
export function AnswerKeyView({ answer }: { answer: HomeworkAnswer }) {
  const [viewer, setViewer] = useState<number | null>(null)
  const images = answer.files.filter((f) => f.kind === 'image')
  const pdfs = answer.files.filter((f) => f.kind === 'pdf')
  const urls = images.map((f) => f.url || f.path)
  return (
    <div className="answer-key">
      {images.length > 0 && (
        <div className="answer-imgs">
          {urls.map((u, i) => (
            <button key={i} type="button" onClick={() => setViewer(i)} aria-label={`답지 사진 ${i + 1} 크게 보기`}>
              <img src={u} alt="" />
            </button>
          ))}
        </div>
      )}
      {pdfs.map((f, i) => (
        <button key={i} type="button" className="answer-file" onClick={() => openPdf(f).catch(() => {})}>
          <span className="answer-file-ico">{Icon.file(18)}</span>
          <span className="grow ellipsis">{f.name || `답지 PDF ${i + 1}`}</span>
          <span className="tiny bold" style={{ color: 'var(--indigo)' }}>열기</span>
        </button>
      ))}
      {answer.answer_text && <div className="answer-text"><Linkify text={answer.answer_text} /></div>}
      {viewer !== null && <PhotoViewer urls={urls} start={viewer} onClose={() => setViewer(null)} />}
    </div>
  )
}

/** 선생님: 숙제 낼 때 답지 올리기 */
export function AnswerKeyEditor({ files, text, onFiles, onText, onError }: {
  files: AnswerFile[]
  text: string
  onFiles: (f: AnswerFile[] | ((p: AnswerFile[]) => AnswerFile[])) => void
  onText: (t: string) => void
  onError: (m: string) => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(0)

  async function add(list: FileList | null) {
    if (!list?.length) return
    const room = MAX_ANSWER_FILES - files.length
    const pick = [...list].slice(0, room)
    if (list.length > room) onError(`답지 파일은 ${MAX_ANSWER_FILES}개까지 올릴 수 있어요`)
    setUploading(pick.length)
    for (const f of pick) {
      try {
        const pdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name)
        if (!pdf && !f.type.startsWith('image/')) throw new Error('사진이나 PDF만 올릴 수 있어요')
        const blob = pdf ? f : await shrinkPhoto(f, true)
        const saved = await api.uploadAnswerFile(pdf && !f.type ? new Blob([f], { type: 'application/pdf' }) : blob, f.name)
        onFiles((p) => [...p, { ...saved, url: api.mode === 'demo' ? saved.path : URL.createObjectURL(f) }])
      } catch (e) {
        onError(errMsg(e))
      } finally {
        setUploading((n) => n - 1)
      }
    }
    if (ref.current) ref.current.value = ''
  }

  return (
    <div className="stack" style={{ gap: 8 }}>
      <input ref={ref} type="file" accept="image/*,application/pdf,.pdf" multiple hidden onChange={(e) => add(e.target.files)} />
      {files.length > 0 && (
        <div className="stack" style={{ gap: 6 }}>
          {files.map((f, i) => (
            <div key={i} className="answer-file">
              {f.kind === 'image' ? <img className="answer-file-thumb" src={f.url || f.path} alt="" /> : <span className="answer-file-ico">{Icon.file(18)}</span>}
              <span className="grow ellipsis small">{f.name || (f.kind === 'pdf' ? '답지 PDF' : '답지 사진')}</span>
              <button type="button" className="icon-btn" aria-label={`${f.name} 빼기`} onClick={() => onFiles((p) => p.filter((_, k) => k !== i))}>{Icon.close(14)}</button>
            </div>
          ))}
        </div>
      )}
      {files.length < MAX_ANSWER_FILES && (
        <button type="button" className="btn block" onClick={() => ref.current?.click()} disabled={uploading > 0}>
          {Icon.file(16)} {uploading > 0 ? `올리는 중… (${uploading})` : files.length ? '파일 더 넣기' : '답지 사진·PDF 올리기'}
        </button>
      )}
      <textarea className="input" style={{ height: 72, padding: 12, resize: 'vertical' }} maxLength={4000} value={text}
        placeholder="정답 메모 (선택) 예: 1.B 2.C 3.A 4.D" onChange={(e) => onText(e.target.value)} />
    </div>
  )
}
