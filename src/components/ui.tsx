import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useSession } from '../lib/session'
import type { Accent } from '../lib/types'
import { ACCENTS, hasVoice, speak, speakAll, speakableWord, stopSpeaking } from '../lib/speech'
import { api } from '../lib/api'
import { resetDemo } from '../lib/demoApi'

const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }

export const Icon = {
  back: (s = 22) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>,
  next: (s = 18) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>,
  speaker: (s = 16) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} aria-hidden="true"><path d="M4 10v4h4l5 4V6L8 10zM16 9a4 4 0 010 6" /></svg>,
  star: (s = 22, filled = false) => (
    <svg width={s} height={s} viewBox="0 0 24 24" {...S} strokeWidth={1.8} fill={filled ? 'currentColor' : 'none'} aria-hidden="true">
      <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />
    </svg>
  ),
  user: (s = 22) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} strokeWidth={1.8} aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg>,
  close: (s = 22) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>,
  search: (s = 16) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>,
  copy: (s = 16) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a1 1 0 011-1h10" /></svg>,
  plus: (s = 18) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>,
  minus: (s = 18) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} aria-hidden="true"><path d="M5 12h14" /></svg>,
  book: (s = 18) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} aria-hidden="true"><path d="M4 5h7v14H4zM13 5h7v14h-7z" /></svg>,
  camera: (s = 20) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>,
  chat: (s = 20) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} aria-hidden="true"><path d="M5 5h14v10H10l-4 4v-4H5z" /></svg>,
  megaphone: (s = 20) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} aria-hidden="true"><path d="M4 10v4h3l8 4V6l-8 4zM18 9.5a3 3 0 010 5M7 14l1 5" /></svg>,
  check: (s = 18) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} strokeWidth={2.6} aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>,
  reply: (s = 18) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} aria-hidden="true"><path d="M10 7L5 12l5 5M5 12h9a5 5 0 015 5v1" /></svg>,
  smile: (s = 22) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} strokeWidth={1.8} aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M8.5 14.5a4.5 4.5 0 007 0M9 9.5h.01M15 9.5h.01" /></svg>,
  send: (s = 20) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" /></svg>,
  image: (s = 22) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} strokeWidth={1.8} aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="M5 17l5-5 4 4 2-2 3 3" /></svg>,
  more: (s = 18) => <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="6" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="18" cy="12" r="1.7" /></svg>,
  lock: (s = 16) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></svg>,
  unlock: (s = 16) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 017.5-2" /></svg>,
  file: (s = 18) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} aria-hidden="true"><path d="M7 3h7l4 4v14H7zM14 3v4h4M9.5 13h5M9.5 16.5h5" /></svg>,
  bell: (s = 20) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} aria-hidden="true"><path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15zM10 20.5a2 2 0 004 0" /></svg>,
  gift: (s = 18) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} aria-hidden="true"><rect x="4" y="9" width="16" height="11" rx="1.5" /><path d="M3 9h18M12 9v11M12 9c-2-4-6-4-6-1.5S10 9 12 9c2 0 6-0 6-1.5S14 5 12 9" /></svg>,
  cards: (s = 20) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} aria-hidden="true"><rect x="3" y="7" width="13" height="13" rx="2" /><path d="M7 4h12a2 2 0 012 2v10M7 13h5" /></svg>,
  pencil: (s = 20) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} aria-hidden="true"><path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3" /></svg>,
  phrase: (s = 22) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} aria-hidden="true"><path d="M4 5h16v11H9l-5 4zM8 9h8M8 12h5" /></svg>,
  pin: (s = 14) => <svg width={s} height={s} viewBox="0 0 24 24" {...S} aria-hidden="true"><path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7" /></svg>,
}

export function BackButton({ to }: { to?: string }) {
  const nav = useNavigate()
  return (
    <button className="icon-btn" aria-label="뒤로" onClick={() => (to ? nav(to) : nav(-1))}>
      {Icon.back()}
    </button>
  )
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="between">
          <h2>{title}</h2>
          <button className="icon-btn" aria-label="닫기" onClick={onClose}>{Icon.close()}</button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function useToast() {
  const [msg, setMsg] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const show = (m: string) => {
    setMsg(m)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setMsg(null), 2200)
  }
  const node = msg ? <div className="toast" role="status">{msg}</div> : null
  return { show, node }
}

/** US·UK·AU 발음 버튼. 길게 누르면 세 발음을 연달아 재생합니다. */
export function AccentButtons({ text, main, compact }: { text: string; main: Accent; compact?: boolean }) {
  const pressTimer = useRef<number | undefined>(undefined)
  const longPressed = useRef(false)
  const say = speakableWord(text)
  const start = () => {
    longPressed.current = false
    pressTimer.current = window.setTimeout(() => {
      longPressed.current = true
      speakAll(say)
    }, 550)
  }
  const end = () => window.clearTimeout(pressTimer.current)
  return (
    <div className="accents" onClick={(e) => e.stopPropagation()}>
      {ACCENTS.map((a) => (
        <button
          key={a.key}
          type="button"
          className={`accent-btn ${a.key === main ? 'main' : ''} ${hasVoice(a.key) ? '' : 'missing'}`}
          style={compact ? { height: 36, padding: '0 12px', fontSize: 13 } : undefined}
          aria-label={`${a.label} 발음 듣기`}
          title={hasVoice(a.key) ? undefined : '이 기기에 이 억양 음성이 없어 비슷한 음성으로 재생돼요'}
          onPointerDown={start}
          onPointerUp={end}
          onPointerLeave={end}
          onContextMenu={(e) => e.preventDefault()}
          onClick={() => {
            if (longPressed.current) return
            stopSpeaking()
            speak(say, a.key)
          }}
        >
          {Icon.speaker(compact ? 14 : 16)}
          {a.label}
        </button>
      ))}
    </div>
  )
}

/** 선생님이 학생 화면을 볼 때 맨 위에 뜨는 띠 */
export function PreviewBar() {
  const { user } = useSession()
  const loc = useLocation()
  if (user?.role !== 'teacher' || !loc.pathname.startsWith('/s')) return null
  return (
    <div className="preview-bar no-print">
      <span>학생 화면 미리보기 중 · 별표·학습 기록·출석·공부 시간은 저장되지 않아요</span>
      <Link to="/t" className="btn sm">선생님 화면으로 돌아가기</Link>
    </div>
  )
}

export function DemoFlag() {
  if (api.mode !== 'demo') return null
  return (
    <div className="demo-flag">
      체험 모드예요. 데이터는 이 기기에만 저장돼요.
      <button
        onClick={() => {
          resetDemo()
          location.hash = '#/'
          location.reload()
        }}
      >
        처음 상태로
      </button>
    </div>
  )
}

export function Bar({ value, thin, color }: { value: number; thin?: boolean; color?: string }) {
  return (
    <div className={`bar ${thin ? 'thin' : ''}`} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} />
    </div>
  )
}
