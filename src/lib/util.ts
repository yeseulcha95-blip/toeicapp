// 학생은 이메일 대신 '아이디'로 가입합니다. Supabase는 이메일 형식을 요구하므로
// 내부적으로만 아이디@students.chalyeok.app 형태의 주소로 바꿔서 씁니다. (실제 메일은 보내지 않음)
export const LOGIN_DOMAIN = 'students.chalyeok.app'

export function usernameToEmail(username: string) {
  return `${username.trim().toLowerCase()}@${LOGIN_DOMAIN}`
}

export function validUsername(u: string) {
  return /^[a-z0-9_]{4,20}$/.test(u)
}

export function digits(s: string) {
  return s.replace(/\D/g, '')
}

export function formatPhone(p: string) {
  const d = digits(p)
  if (d.length === 11) return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`
  if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`
  return p
}

export function shortDate(iso: string | null | undefined) {
  if (!iso) return '-'
  const d = new Date(iso)
  return `${d.getFullYear() % 100}.${d.getMonth() + 1}.${d.getDate()}`
}

export const POS_LABEL: Record<string, string> = {
  v: '동사',
  n: '명사',
  a: '형용사',
  ad: '부사',
  prep: '전치사',
  phr: '구',
  conj: '접속사',
  'n/a': '명사·형용사',
}

export function posLabel(p: string) {
  return POS_LABEL[p] ?? p
}

export function inviteLink(code: string) {
  return `${location.origin}${location.pathname}#/join/${code}`
}

export function copyText(text: string) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text)
  const ta = document.createElement('textarea')
  ta.value = text
  document.body.appendChild(ta)
  ta.select()
  document.execCommand('copy')
  ta.remove()
  return Promise.resolve()
}

export function errMsg(e: unknown) {
  return e instanceof Error ? e.message : String(e)
}

/** 친구 이름 가운데 가리기: 박지민 → 박*민 */
export function maskName(n: string) {
  const c = [...(n ?? '')]
  if (c.length === 0) return '친구'
  if (c.length === 1) return c[0]
  if (c.length === 2) return `${c[0]}*`
  return c[0] + '*'.repeat(c.length - 2) + c[c.length - 1]
}

// ---------- 4단계: 한국 시간 기준 날짜 ----------
const KST = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' })
/** 한국 시간 기준 YYYY-MM-DD */
export function kstDate(d: Date | string = new Date()) {
  return KST.format(typeof d === 'string' ? new Date(d) : d)
}
/** YYYY-MM-DD 에 n일 더하기 */
export function addDays(ymd: string, n: number) {
  const [y, m, d] = ymd.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + n))
  return t.toISOString().slice(0, 10)
}
/** 그 달의 첫날·마지막날 */
export function monthRange(ym: string) {
  const [y, m] = ym.split('-').map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, '0')}`, days: last, firstDow: new Date(Date.UTC(y, m - 1, 1)).getUTCDay() }
}
/** 초 → '1시간 5분' */
export function hm(sec: number) {
  const m = Math.round(sec / 60)
  if (m < 60) return `${m}분`
  return `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}`
}
/** 오늘부터 거꾸로 이어진 출석 일수 */
export function streak(dates: string[], today = kstDate()) {
  const set = new Set(dates)
  let n = 0
  let d = set.has(today) ? today : addDays(today, -1)
  while (set.has(d)) { n++; d = addDays(d, -1) }
  return n
}

/** 반 이름 + 요일 (이름이 같은 반이 여러 개일 때 구분용). 예: '차력토익 750반 · 화목금' */
export function classLabel(c: { name: string; schedule?: string | null } | null | undefined, fallback = '(삭제된 반)') {
  if (!c) return fallback
  return c.schedule?.trim() ? `${c.name} · ${c.schedule.trim()}` : c.name
}
