// 체험 모드: Supabase 연결 전에도 앱을 눌러 볼 수 있도록 브라우저 안(localStorage)에 가짜 데이터를 둡니다.
// 실제 서버와 같은 규칙(초대 코드, 승인, 퇴원 시 학습 기록 삭제 등)을 흉내 냅니다.
import type { Api, ClassRow, Enrollment, Preadd, Profile, Progress, StudentStats, StudySession, Word } from './types'
import demoWords from '../data/demo-words.json'
import { digits } from './util'

interface DB {
  users: (Profile & { password: string })[]
  classes: ClassRow[]
  enrollments: Enrollment[]
  preadds: Preadd[]
  progress: (Progress & { student_id: string; updated_at?: string })[]
  sessions?: StudySession[]
  session: string | null
}

const KEY = 'chalyeok-demo-v2'
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

const uuid = () => crypto.randomUUID()
const now = () => new Date().toISOString()
const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString()

function seed(): DB {
  const t: Profile & { password: string } = {
    id: 'demo-teacher', username: 'teacher', name: '김선생', phone: '01000000000', role: 'teacher', accent: 'us', password: '1234',
  }
  const mk = (id: string, username: string, name: string, phone: string) =>
    ({ id, username, name, phone, role: 'student' as const, accent: 'us' as const, password: '1234' })
  const students = [
    mk('s-jimin', 'student', '박지민', '01020450457'),
    mk('s-haneul', 'haneul', '김하늘', '01023412341'),
    mk('s-seojun', 'seojun', '이서준', '01088128812'),
    mk('s-jiwoo', 'jiwoo', '최지우', '01033103310'),
    mk('s-hyunwoo', 'hyunwoo', '강현우', '01099219921'),
    mk('s-doyun', 'doyun', '정도윤', '01066046604'),
  ]
  const c: ClassRow = {
    id: 'demo-class', teacher_id: t.id, name: '토익 750 · 12월반', schedule: '월·수·금 19:00', invite_code: 'K7Q2PM', created_at: daysAgo(10),
  }
  const e = (student_id: string, status: Enrollment['status'], req: number, left?: number): Enrollment => ({
    id: uuid(), class_id: c.id, student_id, status, requested_at: daysAgo(req),
    joined_at: status === 'pending' ? null : daysAgo(req), left_at: left === undefined ? null : daysAgo(left),
  })
  return {
    users: [t, ...students],
    classes: [c],
    enrollments: [
      e('s-seojun', 'withdrawn', 90, 60),
      e('s-jimin', 'active', 8),
      e('s-haneul', 'active', 8),
      e('s-seojun', 'active', 7),
      e('s-doyun', 'withdrawn', 40, 12),
      e('s-jiwoo', 'pending', 1),
      e('s-hyunwoo', 'pending', 0),
    ],
    preadds: [{ id: uuid(), class_id: c.id, name: '오민재', phone: '01012871287', created_at: daysAgo(2) }],
    progress: [
      ...(demoWords as Word[]).slice(0, 31).map((w) => ({ student_id: 's-haneul', word_id: w.id, status: 'known' as const, starred: false, in_wrong_note: false })),
      ...(demoWords as Word[]).slice(0, 12).map((w, i) => ({ student_id: 's-seojun', word_id: w.id, status: i % 3 ? ('known' as const) : ('unknown' as const), starred: false, in_wrong_note: i % 3 === 0 })),
    ],
    sessions: [
      { student_id: 's-haneul', day: 1, mode: 'recall', score: 80, total: 80, wrong_word_ids: [], wrong_count: 9, seconds: 540, created_at: daysAgo(2) },
      { student_id: 's-haneul', day: 1, mode: 'test', score: 18, total: 20, wrong_word_ids: [], wrong_count: 2, seconds: 150, created_at: daysAgo(1) },
      { student_id: 's-seojun', day: 1, mode: 'test', score: 12, total: 20, wrong_word_ids: [], wrong_count: 8, seconds: 170, created_at: daysAgo(1) },
    ],
    session: null,
  }
}

function load(): DB {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as DB
  } catch { /* 새로 만듦 */ }
  const db = seed()
  save(db)
  return db
}

function save(db: DB) {
  try {
    localStorage.setItem(KEY, JSON.stringify(db))
  } catch {
    /* 저장소를 쓸 수 없는 환경(미리보기 등)에서는 새로고침 전까지만 유지 */
  }
}

const wait = () => new Promise((r) => setTimeout(r, 120))

export function resetDemo() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* 무시 */
  }
}

export function createDemoApi(): Api {
  const db = load()
  const commit = () => save(db)
  const strip = (u: DB['users'][number]): Profile => {
    const { password: _pw, ...p } = u
    void _pw
    return p
  }
  const me = () => {
    const u = db.users.find((x) => x.id === db.session)
    if (!u) throw new Error('다시 로그인해 주세요.')
    return u
  }
  const myClass = (id: string) => {
    const c = db.classes.find((x) => x.id === id && x.teacher_id === me().id)
    if (!c) throw new Error('내 반이 아니에요')
    return c
  }
  const newCode = () => {
    let code = ''
    do {
      code = Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('')
    } while (db.classes.some((c) => c.invite_code === code))
    return code
  }
  const isActive = (sid: string) => db.enrollments.some((e) => e.student_id === sid && e.status === 'active')

  return {
    mode: 'demo',

    async currentUser() {
      const u = db.users.find((x) => x.id === db.session)
      return u ? strip(u) : null
    },

    async signUp({ username, password, name, phone }) {
      await wait()
      if (db.users.some((u) => u.username === username)) throw new Error('이미 사용 중인 아이디예요.')
      const u = { id: uuid(), username, name, phone: digits(phone), role: 'student' as const, accent: 'us' as const, password }
      db.users.push(u)
      const pre = db.preadds.filter((p) => p.phone === u.phone)
      for (const p of pre) {
        db.enrollments.push({ id: uuid(), class_id: p.class_id, student_id: u.id, status: 'active', requested_at: now(), joined_at: now(), left_at: null })
      }
      db.preadds = db.preadds.filter((p) => p.phone !== u.phone)
      db.session = u.id
      commit()
      return strip(u)
    },

    async signIn(username, password) {
      await wait()
      const u = db.users.find((x) => x.username === username.trim().toLowerCase() && x.password === password)
      if (!u) throw new Error('아이디 또는 비밀번호가 맞지 않아요.')
      db.session = u.id
      commit()
      return strip(u)
    },

    async signOut() {
      db.session = null
      commit()
    },

    async updateMe(patch) {
      Object.assign(me(), patch)
      commit()
    },

    async listClasses() {
      return db.classes.filter((c) => c.teacher_id === me().id)
    },

    async createClass(name, schedule) {
      if (me().role !== 'teacher') throw new Error('선생님 계정만 반을 만들 수 있어요')
      if (!name.trim()) throw new Error('반 이름을 입력해 주세요')
      const c: ClassRow = { id: uuid(), teacher_id: me().id, name: name.trim(), schedule: schedule.trim(), invite_code: newCode(), created_at: now() }
      db.classes.push(c)
      commit()
      return c
    },

    async updateClass(id, name, schedule) {
      Object.assign(myClass(id), { name, schedule })
      commit()
    },

    async deleteClass(id) {
      myClass(id)
      db.classes = db.classes.filter((c) => c.id !== id)
      db.enrollments = db.enrollments.filter((e) => e.class_id !== id)
      db.preadds = db.preadds.filter((p) => p.class_id !== id)
      commit()
    },

    async resetInviteCode(id) {
      const c = myClass(id)
      c.invite_code = newCode()
      commit()
      return c.invite_code
    },

    async listTeacherEnrollments() {
      const mine = new Set(db.classes.filter((c) => c.teacher_id === me().id).map((c) => c.id))
      return db.enrollments
        .filter((e) => mine.has(e.class_id))
        .map((e) => {
          const s = db.users.find((u) => u.id === e.student_id)
          return { ...e, student: s && strip(s), class: db.classes.find((c) => c.id === e.class_id) }
        })
    },

    async listPreadds(classId) {
      myClass(classId)
      return db.preadds.filter((p) => p.class_id === classId)
    },

    async addStudentDirect(classId, name, phone) {
      await wait()
      myClass(classId)
      const d = digits(phone)
      if (d.length < 10) throw new Error('휴대폰 번호를 확인해 주세요')
      const s = db.users.find((u) => u.phone === d && u.role === 'student')
      if (s) {
        const open = db.enrollments.find((e) => e.class_id === classId && e.student_id === s.id && (e.status === 'pending' || e.status === 'active'))
        if (open) Object.assign(open, { status: 'active', joined_at: open.joined_at ?? now() })
        else db.enrollments.push({ id: uuid(), class_id: classId, student_id: s.id, status: 'active', requested_at: now(), joined_at: now(), left_at: null })
        commit()
        return 'enrolled'
      }
      const ex = db.preadds.find((p) => p.class_id === classId && p.phone === d)
      if (ex) ex.name = name.trim()
      else db.preadds.push({ id: uuid(), class_id: classId, name: name.trim(), phone: d, created_at: now() })
      commit()
      return 'waiting'
    },

    async deletePreadd(id) {
      db.preadds = db.preadds.filter((p) => !(p.id === id && myClass(p.class_id)))
      commit()
    },

    async decideRequest(id, approve) {
      const e = db.enrollments.find((x) => x.id === id && x.status === 'pending')
      if (!e) throw new Error('처리할 요청을 찾을 수 없어요')
      myClass(e.class_id)
      Object.assign(e, approve ? { status: 'active', joined_at: now() } : { status: 'rejected', left_at: now() })
      commit()
    },

    async withdraw(id) {
      const e = db.enrollments.find((x) => x.id === id && x.status === 'active')
      if (!e) throw new Error('재원 중인 학생을 찾을 수 없어요')
      myClass(e.class_id)
      Object.assign(e, { status: 'withdrawn', left_at: now() })
      if (!isActive(e.student_id)) {
        db.progress = db.progress.filter((p) => p.student_id !== e.student_id)
        db.sessions = (db.sessions ?? []).filter((x) => x.student_id !== e.student_id)
      }
      commit()
    },

    async reenroll(classId, studentId) {
      myClass(classId)
      const open = db.enrollments.some((e) => e.class_id === classId && e.student_id === studentId && (e.status === 'pending' || e.status === 'active'))
      if (!open) db.enrollments.push({ id: uuid(), class_id: classId, student_id: studentId, status: 'active', requested_at: now(), joined_at: now(), left_at: null })
      commit()
    },

    async studentStats(ids) {
      const out: Record<string, StudentStats> = {}
      for (const id of ids) out[id] = { known: 0, wrongNote: 0, lastTest: null, testCount: 0, recallCount: 0, lastStudyAt: null }
      for (const p of db.progress) {
        const o = out[p.student_id]
        if (!o) continue
        if (p.status === 'known') o.known++
        if (p.in_wrong_note) o.wrongNote++
      }
      const ss = [...(db.sessions ?? [])].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))
      for (const x of ss) {
        const o = out[x.student_id ?? '']
        if (!o) continue
        if (x.mode === 'test') {
          o.testCount++
          if (!o.lastTest) o.lastTest = x
        } else o.recallCount++
        if (!o.lastStudyAt) o.lastStudyAt = x.created_at ?? null
      }
      return out
    },

    async myEnrollments() {
      const id = me().id
      return db.enrollments
        .filter((e) => e.student_id === id)
        .map((e) => ({ ...e, class: db.classes.find((c) => c.id === e.class_id) }))
        .reverse()
    },

    async requestJoin(code) {
      await wait()
      const c = db.classes.find((x) => x.invite_code === code.trim().toUpperCase())
      if (!c) throw new Error('초대 코드를 찾을 수 없어요. 선생님께 다시 확인해 주세요')
      const open = db.enrollments.find((e) => e.class_id === c.id && e.student_id === me().id && (e.status === 'pending' || e.status === 'active'))
      if (open) return open.status
      db.enrollments.push({ id: uuid(), class_id: c.id, student_id: me().id, status: 'pending', requested_at: now(), joined_at: null, left_at: null })
      commit()
      return 'pending'
    },

    async listWords() {
      const u = me()
      if (u.role !== 'teacher' && !isActive(u.id)) return []
      return demoWords as Word[]
    },

    async myProgress() {
      const id = me().id
      return db.progress.filter((p) => p.student_id === id).map(({ word_id, status, starred, in_wrong_note }) => ({ word_id, status, starred, in_wrong_note: !!in_wrong_note }))
    },

    async saveProgress(wordId, patch) {
      const id = me().id
      let p = db.progress.find((x) => x.student_id === id && x.word_id === wordId)
      if (!p) {
        p = { student_id: id, word_id: wordId, status: null, starred: false, in_wrong_note: false }
        db.progress.push(p)
      }
      Object.assign(p, patch)
      commit()
    },

    async saveProgressMany(rows) {
      for (const r of rows) {
        const { word_id, ...patch } = r
        await this.saveProgress(word_id, patch)
      }
    },

    async saveSession(x) {
      if (me().role !== 'student' || !isActive(me().id)) return
      db.sessions = [...(db.sessions ?? []), { ...x, student_id: me().id, created_at: now() }]
      commit()
    },

    async mySessions() {
      const id = me().id
      return (db.sessions ?? []).filter((x) => x.student_id === id).reverse()
    },
  }
}
