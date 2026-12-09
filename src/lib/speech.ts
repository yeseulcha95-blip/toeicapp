// 발음 재생: 1단계에서는 비용이 들지 않는 기기 내장 음성(Web Speech API)을 씁니다.
// 나중에 고품질 음성 파일(뉴럴 TTS)로 바꿀 때는 이 파일만 고치면 됩니다.
import type { Accent } from './types'

export const ACCENTS: { key: Accent; label: string; lang: string }[] = [
  { key: 'us', label: 'US', lang: 'en-US' },
  { key: 'uk', label: 'UK', lang: 'en-GB' },
  { key: 'au', label: 'AU', lang: 'en-AU' },
]

let voices: SpeechSynthesisVoice[] = []

function refresh() {
  if (!('speechSynthesis' in window)) return
  voices = window.speechSynthesis.getVoices()
}
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  refresh()
  window.speechSynthesis.addEventListener?.('voiceschanged', refresh)
}

const QUALITY = /(natural|neural|premium|enhanced|google|siri)/i

function pickVoice(lang: string): SpeechSynthesisVoice | undefined {
  if (voices.length === 0) refresh()
  const norm = (l: string) => l.replace('_', '-').toLowerCase()
  const exact = voices.filter((v) => norm(v.lang) === lang.toLowerCase())
  return exact.find((v) => QUALITY.test(v.name)) ?? exact[0]
}

export function hasVoice(accent: Accent) {
  const a = ACCENTS.find((x) => x.key === accent)!
  return !!pickVoice(a.lang)
}

export function speechSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
}

export function stopSpeaking() {
  if (speechSupported()) window.speechSynthesis.cancel()
}

export function speak(text: string, accent: Accent, rate = 0.9): Promise<void> {
  return new Promise((resolve) => {
    if (!speechSupported() || !text) return resolve()
    const a = ACCENTS.find((x) => x.key === accent)!
    const u = new SpeechSynthesisUtterance(text)
    u.lang = a.lang
    const v = pickVoice(a.lang)
    if (v) u.voice = v
    u.rate = rate
    u.onend = () => resolve()
    u.onerror = () => resolve()
    window.speechSynthesis.speak(u)
  })
}

export async function speakAll(text: string) {
  stopSpeaking()
  for (const a of ACCENTS) {
    await speak(text, a.key)
    await new Promise((r) => setTimeout(r, 350))
  }
}

// "pack (up)", "(re)pave" 처럼 괄호가 있는 표제어는 괄호를 빼고 읽습니다.
export function speakableWord(word: string) {
  return word.replace(/[()[\]]/g, '').replace(/\s+/g, ' ').trim()
}
