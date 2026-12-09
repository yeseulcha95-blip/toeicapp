import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { api } from '../lib/api'
import type { NewQuestion, Question } from '../lib/types'
import { LC_INFO, composeScript, isSetKind, spokenChoices } from '../lib/lc'
import { mmss } from './VideoPlayer'

export interface LcAudioHandle {
  play(): void
}

// ---------- 브라우저 음성(TTS): 음원이 없을 때 임시로 ----------
function speakerOf(line: string) {
  const m = line.match(/^\s*(M|W|Man|Woman|남|여|[A-Z][a-z]*)\s*\d?\s*:/)
  return m ? m[1] : ''
}

function pickVoices(): SpeechSynthesisVoice[] {
  const all = window.speechSynthesis?.getVoices() ?? []
  const en = all.filter((v) => /^en[-_]US/i.test(v.lang))
  return en.length ? en : all.filter((v) => /^en/i.test(v.lang))
}

function speak(text: string, onEnd: () => void): () => void {
  const synth = window.speechSynthesis
  if (!synth) {
    onEnd()
    return () => {}
  }
  synth.cancel()
  // 음성이 없는 기기에서 끝 신호가 안 올 수 있어서, 예상 시간이 지나면 끝난 걸로 봐요
  let done = false
  const words = text.split(/\s+/).length
  const guard = window.setTimeout(() => finishOnce(), (words * 0.5 + 3) * 1000)
  const finishOnce = () => {
    if (done) return
    done = true
    window.clearTimeout(guard)
    onEnd()
  }
  const voices = pickVoices()
  const speakers: string[] = []
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
  let left = lines.length
  if (!left) finishOnce()
  for (const line of lines) {
    const sp = speakerOf(line)
    if (sp && !speakers.includes(sp)) speakers.push(sp)
    const u = new SpeechSynthesisUtterance(line.replace(/^\s*[^:]{1,12}:\s*/, (m) => (speakerOf(m) ? '' : m)).replace(/^\(([A-D])\)\s*/, '$1. '))
    u.lang = 'en-US'
    u.rate = 0.95
    const v = voices[Math.max(0, speakers.indexOf(sp)) % Math.max(1, voices.length)]
    if (v) u.voice = v
    u.onend = u.onerror = () => {
      left--
      if (left <= 0) finishOnce()
    }
    synth.speak(u)
  }
  return () => {
    done = true
    window.clearTimeout(guard)
    synth.cancel()
  }
}

/**
 * LC 음원 재생 버튼
 * - maxPlays: 테스트에서는 1번만 (다시 듣기 막기)
 * - 음원이 없으면 스크립트를 브라우저 음성으로 읽어요
 */
export const LcAudio = forwardRef<LcAudioHandle, {
  src?: string | null
  tts?: string | null
  autoPlay?: boolean
  maxPlays?: number
  onEnded?: () => void
}>(function LcAudio({ src, tts, autoPlay, maxPlays, onEnded }, ref) {
  const audio = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [plays, setPlays] = useState(0)
  const [pos, setPos] = useState(0)
  const [dur, setDur] = useState(0)
  const [err, setErr] = useState('')
  const stopTts = useRef<() => void>(() => {})
  const ended = useRef(onEnded)
  ended.current = onEnded
  const used = maxPlays !== undefined && plays >= maxPlays

  function finish() {
    setPlaying(false)
    ended.current?.()
  }

  function play() {
    if (maxPlays !== undefined && plays >= maxPlays) return
    setErr('')
    if (src && audio.current) {
      const a = audio.current
      a.currentTime = 0
      a.play().then(() => {
        setPlaying(true)
        setPlays((n) => n + 1)
      }).catch(() => setErr('재생 버튼을 눌러 주세요'))
    } else if (tts) {
      setPlaying(true)
      setPlays((n) => n + 1)
      stopTts.current = speak(tts, finish)
    } else {
      setErr('음원이 없어요')
      ended.current?.()
    }
  }

  function pause() {
    if (src) audio.current?.pause()
    else stopTts.current()
    setPlaying(false)
  }

  useImperativeHandle(ref, () => ({ play }))

  useEffect(() => {
    if (autoPlay) play()
    return () => {
      stopTts.current()
      audio.current?.pause()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, tts])

  const pct = dur ? Math.min(100, (pos / dur) * 100) : 0
  return (
    <div className="lc-audio">
      {src && (
        <audio
          ref={audio}
          src={src}
          preload="auto"
          onLoadedMetadata={(e) => setDur(e.currentTarget.duration || 0)}
          onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)}
          onEnded={finish}
          onPause={() => setPlaying(false)}
          onError={() => {
            setErr('음원을 불러오지 못했어요')
            setPlaying(false)
            ended.current?.()
          }}
        />
      )}
      <button
        type="button"
        className="lc-play"
        aria-label={playing ? '일시정지' : plays ? '다시 듣기' : '듣기'}
        disabled={used && !playing}
        onClick={() => (playing && maxPlays === undefined ? pause() : play())}
      >
        {playing ? (maxPlays === undefined ? '❚❚' : '♪') : '▶'}
      </button>
      <div className="grow stack" style={{ gap: 4 }}>
        <div className="small bold">
          {playing ? '듣는 중…' : used ? '한 번만 들을 수 있어요' : plays ? '다시 듣기' : '듣기'}
          {!src && tts && <span className="tiny muted"> · 임시 음성</span>}
        </div>
        {src ? (
          <div className="lc-track"><span style={{ width: `${pct}%` }} /></div>
        ) : null}
        {err && <div className="tiny" style={{ color: 'var(--orange)' }}>{err}</div>}
      </div>
      {src && dur > 0 && <span className="tiny muted">{mmss(pos)} / {mmss(dur)}</span>}
    </div>
  )
})

/** 스크립트 (영어 / 한글 해석) */
export function LcScript({ script, ko, title }: { script?: string | null; ko?: string | null; title?: string }) {
  if (!script && !ko) return null
  return (
    <div className="lc-script stack">
      {title && <b className="small">{title}</b>}
      {script && <div className="en">{script}</div>}
      {ko && <div className="ko">{ko}</div>}
    </div>
  )
}

/** 문제 은행에서 보는 LC 문제 카드 (세트는 한 장에) */
export function LcSetCard({ qs, actions, n }: { qs: Question[]; actions?: React.ReactNode; n?: number }) {
  const q0 = qs[0]
  const info = LC_INFO[q0.kind]
  const [open, setOpen] = useState(false)
  return (
    <div className="card stack" style={{ gap: 10 }}>
      <div className="between">
        <div className="row">
          {n !== undefined && <b>{n}.</b>}
          <span className="chip indigo">{info.label} {info.title}</span>
          {qs.length > 1 && <span className="tiny muted">{qs.length}문항</span>}
          {!q0.audio_url && <span className="chip">음원 없음 · 임시 음성</span>}
          {qs.some((q) => !q.reviewed) && <span className="chip orange">검수 전</span>}
        </div>
        <div className="row">{actions}</div>
      </div>
      {q0.image_url && <img className="lc-img" src={q0.image_url} alt={`${info.label} 사진`} />}
      {q0.audio_url && <audio controls preload="none" src={q0.audio_url} style={{ width: '100%' }} />}
      {qs.map((q, n) => (
        <div key={q.id} className="stack" style={{ gap: 6 }}>
          {q.prompt && <div className="small"><b>{qs.length > 1 ? `${n + 1}. ` : ''}</b>{q.prompt}</div>}
          <div className="q-choices">
            {q.choices.map((c, i) => (
              <div key={i} className={i === q.answer ? 'ans' : ''}>
                <b>{'ABCD'[i]}</b> {c}
              </div>
            ))}
          </div>
          {q.explanation && <div className="tiny muted" style={{ lineHeight: 1.5 }}>해설: {q.explanation}</div>}
        </div>
      ))}
      <button className="btn sm ghost" style={{ alignSelf: 'flex-start', padding: 0 }} onClick={() => setOpen(!open)}>
        {open ? '스크립트 닫기' : '스크립트·해석 보기'}
      </button>
      {open && <LcScript script={q0.script} ko={q0.script_ko} />}
    </div>
  )
}

// ---------- LC 문제 만들기·수정 ----------
interface Item {
  id?: string
  prompt: string
  choices: string[]
  answer: number
  explanation: string
}

const blankItem = (n: number): Item => ({ prompt: '', choices: Array(n).fill(''), answer: 0, explanation: '' })

function FileField({ id, label, accept, url, onUrl, kind }: { id: string; label: string; accept: string; url: string; onUrl: (u: string) => void; kind: 'audio' | 'image' }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <input
          id={id}
          type="file"
          accept={accept}
          className="input"
          style={{ padding: 8 }}
          onChange={async (e) => {
            const f = e.target.files?.[0]
            if (!f) return
            setErr('')
            setBusy(true)
            try {
              onUrl(await api.uploadMedia(f))
            } catch (x) {
              setErr(x instanceof Error ? x.message : String(x))
            } finally {
              setBusy(false)
              e.target.value = ''
            }
          }}
        />
        {url && <button type="button" className="btn sm" onClick={() => onUrl('')}>빼기</button>}
      </div>
      {busy && <div className="tiny muted">올리는 중…</div>}
      {err && <div className="tiny" style={{ color: 'var(--orange)' }}>{err}</div>}
      {url && kind === 'audio' && <audio controls preload="metadata" src={url} style={{ width: '100%' }} />}
      {url && kind === 'image' && <img className="lc-img" src={url} alt="올린 사진" />}
    </div>
  )
}

export function LcForm({ initial, onSave }: { initial?: Question[]; onSave: (qs: (NewQuestion & { id?: string })[]) => Promise<void> }) {
  const first = initial?.[0]
  const [kind, setKind] = useState<'lc1' | 'lc2' | 'lc3' | 'lc4'>((first?.kind as 'lc1') ?? 'lc2')
  const info = LC_INFO[kind]
  const [audio, setAudio] = useState(first?.audio_url ?? '')
  const [image, setImage] = useState(first?.image_url ?? '')
  // Part 2: 질문 문장은 스크립트 첫 줄
  const [question, setQuestion] = useState(() => (first?.kind === 'lc2' ? (first.script ?? '').split('\n')[0].replace(/^\([A-D]\).*$/, '') : ''))
  const [script, setScript] = useState(first?.script ?? '')
  const [ko, setKo] = useState(first?.script_ko ?? '')
  const [items, setItems] = useState<Item[]>(() =>
    initial?.length
      ? initial.map((q) => ({ id: q.id, prompt: q.prompt, choices: [...q.choices], answer: q.answer, explanation: q.explanation }))
      : [blankItem(3)],
  )
  const [difficulty, setDifficulty] = useState<number | null>(first?.difficulty ?? null)
  const [source, setSource] = useState(first?.source ?? '')
  const [reviewed, setReviewed] = useState(first?.reviewed ?? true)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  function changeKind(k: typeof kind) {
    setKind(k)
    const n = LC_INFO[k].choices
    const count = isSetKind(k) ? 3 : 1
    setItems((its) =>
      Array.from({ length: count }, (_, i) => {
        const it = its[i] ?? blankItem(n)
        const ch = [...it.choices.slice(0, n), ...Array(Math.max(0, n - it.choices.length)).fill('')]
        return { ...it, choices: ch, answer: Math.min(it.answer, n - 1) }
      }),
    )
  }

  const spoken = spokenChoices(kind)
  const autoScript = spoken ? composeScript(kind, question, items[0]?.choices ?? []) : ''
  const setItem = (i: number, patch: Partial<Item>) => setItems((its) => its.map((x, k) => (k === i ? { ...x, ...patch } : x)))

  async function save() {
    setErr('')
    if (kind === 'lc1' && !image) return setErr('Part 1은 사진을 올려 주세요.')
    if (kind === 'lc2' && !question.trim()) return setErr('질문 문장을 입력해 주세요.')
    const finalScript = spoken ? autoScript : script.trim()
    if (!spoken && !finalScript) return setErr('영어 스크립트를 입력해 주세요.')
    for (const [i, it] of items.entries()) {
      const n = items.length > 1 ? `${i + 1}번 문항: ` : ''
      if (!spoken && !it.prompt.trim()) return setErr(`${n}질문을 입력해 주세요.`)
      if (it.choices.some((c) => !c.trim())) return setErr(`${n}보기 ${info.choices}개를 모두 채워 주세요.`)
    }
    const setId = isSetKind(kind) ? first?.set_id ?? crypto.randomUUID() : null
    setBusy(true)
    try {
      await onSave(
        items.map((it, i) => ({
          id: it.id,
          kind,
          day: null,
          word_id: null,
          prompt: spoken ? '' : it.prompt.trim(),
          choices: it.choices.map((c) => c.trim()),
          answer: it.answer,
          explanation: it.explanation.trim(),
          reviewed,
          difficulty,
          source: source.trim(),
          set_id: setId,
          set_pos: setId ? i + 1 : null,
          audio_url: audio || null,
          image_url: image || null,
          script: finalScript,
          script_ko: ko.trim(),
        })),
      )
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      <div className="field">
        <label htmlFor="lk">파트</label>
        <select id="lk" className="input" value={kind} disabled={!!first} onChange={(e) => changeKind(e.target.value as typeof kind)}>
          {(['lc1', 'lc2', 'lc3', 'lc4'] as const).map((k) => (
            <option key={k} value={k}>{LC_INFO[k].label} · {LC_INFO[k].title}{isSetKind(k) ? ' (문항 3개)' : ''}</option>
          ))}
        </select>
      </div>

      <FileField id="la" label="음원 (mp3 등)" accept="audio/*" url={audio} onUrl={setAudio} kind="audio" />
      {!audio && <div className="tiny muted" style={{ marginTop: -8 }}>음원 없이 저장하면 학생 화면에서 스크립트를 브라우저 음성으로 임시로 읽어 줘요.</div>}
      {(kind === 'lc1' || isSetKind(kind)) && (
        <FileField id="li" label={kind === 'lc1' ? '사진' : '시각 자료 (선택: 표, 일정표 등)'} accept="image/*" url={image} onUrl={setImage} kind="image" />
      )}

      {kind === 'lc2' && (
        <div className="field">
          <label htmlFor="lq">질문 문장 (학생에게는 소리로만 나와요)</label>
          <input id="lq" className="input" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="예: When will the new printer arrive?" />
        </div>
      )}

      {!spoken && (
        <div className="field">
          <label htmlFor="ls">영어 스크립트 (화자는 M: / W: 처럼 줄 앞에)</label>
          <textarea id="ls" className="input" rows={6} style={{ height: 'auto', padding: 12, lineHeight: 1.5 }} value={script} onChange={(e) => setScript(e.target.value)} />
        </div>
      )}

      {items.map((it, i) => (
        <div key={i} className={items.length > 1 ? 'card tight stack' : 'stack'}>
          {items.length > 1 && <b className="small">{i + 1}번 문항</b>}
          {!spoken && (
            <div className="field">
              <label htmlFor={`lp${i}`}>질문 (학생 화면에 글로 보여요)</label>
              <input id={`lp${i}`} className="input" value={it.prompt} onChange={(e) => setItem(i, { prompt: e.target.value })} placeholder="예: Where most likely are the speakers?" />
            </div>
          )}
          <div className="field">
            <label>{spoken ? '보기 (학생에게는 소리로만 나와요) · 정답에 체크' : '보기 · 정답에 체크'}</label>
            {it.choices.map((c, k) => (
              <div key={k} className="row" style={{ flexWrap: 'nowrap' }}>
                <input type="radio" name={`la${i}`} aria-label={`${i + 1}번 ${'ABCD'[k]} 정답`} checked={it.answer === k} onChange={() => setItem(i, { answer: k })} style={{ width: 20, height: 20, accentColor: 'var(--indigo)' }} />
                <b style={{ width: 16 }}>{'ABCD'[k]}</b>
                <input className="input" aria-label={`${i + 1}번 보기 ${'ABCD'[k]}`} value={c} onChange={(e) => setItem(i, { choices: it.choices.map((x, j) => (j === k ? e.target.value : x)) })} />
              </div>
            ))}
          </div>
          <div className="field">
            <label htmlFor={`le${i}`}>해설 (선택)</label>
            <input id={`le${i}`} className="input" value={it.explanation} onChange={(e) => setItem(i, { explanation: e.target.value })} />
          </div>
        </div>
      ))}

      {spoken && (
        <div className="field">
          <label>영어 스크립트 (자동)</label>
          <div className="lc-script"><div className="en">{autoScript || '질문과 보기를 채우면 여기에 만들어져요.'}</div></div>
        </div>
      )}

      <div className="field">
        <label htmlFor="lko">한글 해석</label>
        <textarea id="lko" className="input" rows={spoken ? 4 : 6} style={{ height: 'auto', padding: 12, lineHeight: 1.5 }} value={ko} onChange={(e) => setKo(e.target.value)} placeholder={spoken ? '(A) ...\n(B) ...' : '남: ...\n여: ...'} />
      </div>

      <div className="row">
        <div className="field" style={{ width: 150 }}>
          <label htmlFor="ld">난이도 (나만 보기)</label>
          <select id="ld" className="input" value={difficulty ?? ''} onChange={(e) => setDifficulty(Number(e.target.value) || null)}>
            <option value="">-</option>
            {Array.from({ length: 10 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
          </select>
        </div>
        <div className="field grow">
          <label htmlFor="lsrc">참고 자료 (선택)</label>
          <input id="lsrc" className="input" value={source} onChange={(e) => setSource(e.target.value)} />
        </div>
      </div>
      <label className="check">
        <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />
        검수 완료 (테스트에 써도 되는 문제)
      </label>
      {err && <div className="error">{err}</div>}
      <button className="btn primary block" disabled={busy} onClick={save}>{busy ? '저장 중…' : '저장'}</button>
    </div>
  )
}
