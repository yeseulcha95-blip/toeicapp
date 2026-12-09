// 체험 모드: Supabase 연결 전에도 앱을 눌러 볼 수 있도록 브라우저 안(localStorage)에 가짜 데이터를 둡니다.
// 실제 서버와 같은 규칙(초대 코드, 승인, 퇴원 시 학습 기록 삭제 등)을 흉내 냅니다.
import type { Api, Attempt, ClassRow, Enrollment, PlannerItem, Preadd, Profile, Progress, Question, StudentStats, StudySession, Test, TimerLog, Word } from './types'
import demoQuestions from '../data/demo-questions.json'
import demoWords from '../data/demo-words.json'
import { addDays, digits, kstDate, maskName } from './util'

interface DB {
  users: (Profile & { password: string })[]
  classes: ClassRow[]
  enrollments: Enrollment[]
  preadds: Preadd[]
  progress: (Progress & { student_id: string; updated_at?: string })[]
  sessions?: StudySession[]
  questions?: Question[]
  tests?: Test[]
  testQuestions?: { test_id: string; question_id: string; position: number }[]
  attempts?: Attempt[]
  attendance?: { student_id: string; date: string }[]
  planner?: PlannerItem[]
  timer?: TimerLog[]
  presence?: { student_id: string; started_at: string; last_seen: number }[]
  session: string | null
}

const KEY = 'chalyeok-demo-v5'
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
    { ...mk('s-haneul', 'haneul', '김하늘', '01023412341'), nickname: '하늘빛' },
    mk('s-seojun', 'seojun', '이서준', '01088128812'),
    mk('s-jiwoo', 'jiwoo', '최지우', '01033103310'),
    mk('s-hyunwoo', 'hyunwoo', '강현우', '01099219921'),
    mk('s-doyun', 'doyun', '정도윤', '01066046604'),
    mk('s-yuna', 'yuna', '윤유나', '01045674567'),
    { ...mk('s-dohyun', 'dohyun', '한도현', '01078907890'), nickname: '토익900' },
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
      e('s-yuna', 'active', 6),
      e('s-dohyun', 'active', 5),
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
    questions: demoQuestions as Question[],
    tests: [],
    testQuestions: [],
    attempts: [],
    ...demoStage4(),
    session: null,
  }
}

// 4단계 체험용 기록: 최근 3주 동안의 출석·타이머·플래너
function demoStage4(): Pick<DB, 'attendance' | 'planner' | 'timer'> {
  const today = kstDate()
  const attendance: { student_id: string; date: string }[] = []
  const timer: TimerLog[] = []
  const planner: PlannerItem[] = []
  const plan = (student_id: string, date: string, text: string, done: boolean) =>
    planner.push({ id: uuid(), student_id, date, text, done, created_at: `${date}T09:00:00+09:00` })
  for (let i = 20; i >= 1; i--) {
    const date = addDays(today, -i)
    for (const [sid, skip, base] of [['s-jimin', 3, 35], ['s-haneul', 5, 55], ['s-seojun', 2, 20]] as const) {
      if (i % skip === 0) continue
      attendance.push({ student_id: sid, date })
      const sec = (base + ((i * 7) % 30)) * 60
      timer.push({ id: uuid(), student_id: sid, date, started_at: `${date}T20:00:00+09:00`, seconds: sec, created_at: `${date}T21:00:00+09:00` })
    }
  }
  plan('s-jimin', addDays(today, -1), 'Day 1 암기카드 끝내기', true)
  plan('s-jimin', addDays(today, -1), '리콜학습 1회', false)
  plan('s-jimin', today, 'Day 1 테스트 보기', false)
  plan('s-jimin', today, '오답노트 복습', false)
  plan('s-haneul', addDays(today, -2), 'Day 1 리콜학습', true)
  // 오늘 이미 기록한 공부 시간 (공부방에서 쉬는 자리에 표시)
  for (const [sid, min] of [['s-yuna', 75], ['s-haneul', 40], ['s-dohyun', 30]] as const)
    timer.push({ id: uuid(), student_id: sid, date: today, started_at: `${today}T08:00:00+09:00`, seconds: min * 60, created_at: `${today}T09:00:00+09:00` })
  return { attendance, planner, timer }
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
      if (patch.nickname !== undefined) patch = { ...patch, nickname: patch.nickname.trim().slice(0, 10) }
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
        db.attempts = (db.attempts ?? []).filter((x) => x.student_id !== e.student_id)
        db.attendance = (db.attendance ?? []).filter((x) => x.student_id !== e.student_id)
        db.planner = (db.planner ?? []).filter((x) => x.student_id !== e.student_id)
        db.timer = (db.timer ?? []).filter((x) => x.student_id !== e.student_id)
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

    async listQuestions() {
      if (me().role !== 'teacher') return []
      return db.questions ?? []
    },

    async insertQuestions(qs) {
      const made = qs.map((q) => ({ ...q, id: uuid(), owner_id: me().id, created_at: now() }))
      db.questions = [...(db.questions ?? []), ...made]
      commit()
      return made
    },

    async updateQuestion(id, patch) {
      const q = (db.questions ?? []).find((x) => x.id === id)
      if (q) Object.assign(q, patch)
      commit()
    },

    async deleteQuestion(id) {
      db.questions = (db.questions ?? []).filter((x) => x.id !== id)
      db.testQuestions = (db.testQuestions ?? []).filter((x) => x.question_id !== id)
      commit()
    },

    async listTests() {
      return (db.tests ?? []).filter((t) => t.teacher_id === me().id).reverse()
    },

    async getTest(id) {
      const test = (db.tests ?? []).find((t) => t.id === id)
      if (!test) throw new Error('테스트를 찾을 수 없어요')
      const qs = (db.testQuestions ?? [])
        .filter((x) => x.test_id === id)
        .sort((a, b) => a.position - b.position)
        .map((x) => (db.questions ?? []).find((q) => q.id === x.question_id))
        .filter((q): q is Question => !!q)
      return { test, questions: qs }
    },

    async createTest(t, ids) {
      const test: Test = { id: uuid(), teacher_id: me().id, start_at: null, end_at: null, max_attempts: 1, reveal: 'after_submit', status: 'draft', created_at: now(), ...t }
      db.tests = [...(db.tests ?? []), test]
      commit()
      await this.setTestQuestions(test.id, ids)
      return test
    },

    async updateTest(id, patch) {
      const t = (db.tests ?? []).find((x) => x.id === id && x.teacher_id === me().id)
      if (t) Object.assign(t, patch)
      commit()
    },

    async setTestQuestions(id, ids) {
      db.testQuestions = [...(db.testQuestions ?? []).filter((x) => x.test_id !== id), ...ids.map((q, i) => ({ test_id: id, question_id: q, position: i + 1 }))]
      commit()
    },

    async deleteTest(id) {
      db.tests = (db.tests ?? []).filter((x) => x.id !== id)
      db.testQuestions = (db.testQuestions ?? []).filter((x) => x.test_id !== id)
      db.attempts = (db.attempts ?? []).filter((x) => x.test_id !== id)
      commit()
    },

    async testAttempts(id) {
      return (db.attempts ?? [])
        .filter((a) => a.test_id === id)
        .map((a) => {
          const u = db.users.find((x) => x.id === a.student_id)
          return { ...a, student: u && strip(u) }
        })
    },

    async myTests() {
      const sid = me().id
      return (db.tests ?? [])
        .filter((t) => t.status === 'published' && db.enrollments.some((e) => e.class_id === t.class_id && e.student_id === sid && e.status === 'active'))
        .reverse()
    },

    async myAttempts() {
      return (db.attempts ?? []).filter((a) => a.student_id === me().id).reverse()
    },

    async startTest(id) {
      const t = (await this.myTests()).find((x) => x.id === id)
      if (!t) throw new Error('응시할 수 없는 테스트예요')
      if (t.start_at && Date.now() < Date.parse(t.start_at)) throw new Error('아직 응시 기간이 아니에요')
      if (t.end_at && Date.now() > Date.parse(t.end_at)) throw new Error('응시 기간이 끝났어요')
      if ((db.attempts ?? []).filter((a) => a.test_id === id && a.student_id === me().id).length >= t.max_attempts) throw new Error('응시 횟수를 모두 썼어요')
      const { questions } = await this.getTest(id)
      return questions.map((q, i) => ({ question_id: q.id, pos: i + 1, kind: q.kind, prompt: q.prompt, choices: q.choices }))
    },

    async submitTest(id, answers, seconds) {
      const { questions } = await this.getTest(id)
      const score = questions.filter((q) => answers[q.id] === q.answer).length
      db.attempts = [...(db.attempts ?? []), { id: uuid(), test_id: id, student_id: me().id, answers, score, total: questions.length, seconds, submitted_at: now() }]
      commit()
      return { score, total: questions.length }
    },

    async reviewTest(id) {
      const t = (db.tests ?? []).find((x) => x.id === id)
      if (!t) throw new Error('볼 수 없는 테스트예요')
      if (t.reveal === 'never') throw new Error('선생님이 정답을 공개하지 않았어요')
      if (t.reveal === 'after_end' && (!t.end_at || Date.now() < Date.parse(t.end_at))) throw new Error('정답은 응시 기간이 끝난 뒤에 공개돼요')
      const mine = (db.attempts ?? []).filter((a) => a.test_id === id && a.student_id === me().id)
      const last = mine[mine.length - 1]
      if (!last) throw new Error('먼저 응시해 주세요')
      const { questions } = await this.getTest(id)
      return questions.map((q, i) => ({ question_id: q.id, pos: i + 1, kind: q.kind, prompt: q.prompt, choices: q.choices, answer: q.answer, explanation: q.explanation, my_choice: last.answers[q.id] ?? -1 }))
    },

    async mySessions() {
      const id = me().id
      return (db.sessions ?? []).filter((x) => x.student_id === id).reverse()
    },

    // ---------- 4단계 ----------
    async checkIn() {
      await wait()
      const id = me().id
      if (!isActive(id)) throw new Error('재원 중인 학생만 출석할 수 있어요')
      const date = kstDate()
      db.attendance ??= []
      if (!db.attendance.some((a) => a.student_id === id && a.date === date)) db.attendance.push({ student_id: id, date })
      commit()
      return date
    },

    async myAttendance() {
      const id = me().id
      return (db.attendance ?? []).filter((a) => a.student_id === id).map((a) => a.date).sort()
    },

    async myPlanner(from, to) {
      const id = me().id
      return (db.planner ?? []).filter((x) => x.student_id === id && x.date >= from && x.date <= to).map((x) => ({ ...x }))
    },

    async addPlanner(date, text) {
      const id = me().id
      if (!isActive(id)) throw new Error('재원 중인 학생만 쓸 수 있어요')
      const t = text.trim().slice(0, 200)
      if (!t) throw new Error('할 일을 입력해 주세요')
      const item: PlannerItem = { id: uuid(), student_id: id, date, text: t, done: false, created_at: now() }
      ;(db.planner ??= []).push(item)
      commit()
      return { ...item }
    },

    async updatePlanner(pid, patch) {
      const it = (db.planner ?? []).find((x) => x.id === pid && x.student_id === me().id)
      if (it) Object.assign(it, patch)
      commit()
    },

    async deletePlanner(pid) {
      db.planner = (db.planner ?? []).filter((x) => !(x.id === pid && x.student_id === me().id))
      commit()
    },

    async saveTimer(startedAt, seconds) {
      const id = me().id
      if (!isActive(id)) return
      const sec = Math.min(86400, Math.max(1, Math.round(seconds)))
      ;(db.timer ??= []).push({ id: uuid(), student_id: id, date: kstDate(startedAt), started_at: startedAt, seconds: sec, created_at: now() })
      commit()
    },

    async myTimerLogs(from, to) {
      const id = me().id
      return (db.timer ?? []).filter((x) => x.student_id === id && x.date >= from && x.date <= to)
    },

    async presencePing(active, startedAt) {
      const id = me().id
      db.presence = (db.presence ?? []).filter((p) => p.student_id !== id)
      if (active && isActive(id)) db.presence.push({ student_id: id, started_at: startedAt ?? now(), last_seen: Date.now() })
      commit()
    },

    async studyingNow() {
      const id = me().id
      const myClasses = new Set(db.enrollments.filter((e) => e.student_id === id && e.status === 'active').map((e) => e.class_id))
      const mates = new Set(db.enrollments.filter((e) => myClasses.has(e.class_id) && e.status === 'active').map((e) => e.student_id))
      const name = (sid: string) => db.users.find((u) => u.id === sid)?.name ?? ''
      const label = (sid: string) => { const u = db.users.find((x) => x.id === sid); return u?.nickname?.trim() || maskName(u?.name ?? '') }
      const out = (db.presence ?? [])
        .filter((p) => Date.now() - p.last_seen < 90000 && (p.student_id === id || mates.has(p.student_id)))
        .map((p) => ({ student_id: p.student_id, name: p.student_id === id ? name(p.student_id) : label(p.student_id), started_at: p.started_at, me: p.student_id === id }))
            // 체험 모드: 같은 반 친구들이 공부 중인 것처럼 보여줌
      for (const [sid, min] of [['s-haneul', 25], ['s-seojun', 52], ['s-dohyun', 101]] as const) {
        if (!mates.has(sid) || id === sid) continue
        const t = new Date()
        t.setMinutes(t.getMinutes() - (min + (t.getMinutes() % 10)))
        out.push({ student_id: sid, name: label(sid), started_at: t.toISOString(), me: false })
      }
      return out
    },

    async classRoom() {
      // 같은 선생님의 모든 반 재원생이 한 독서실에
      const id = me().id
      const teacherOf = (cid: string) => db.classes.find((c) => c.id === cid)?.teacher_id
      const myTeachers = new Set(db.enrollments.filter((e) => e.student_id === id && e.status === 'active').map((e) => teacherOf(e.class_id)))
      const mates = db.enrollments
        .filter((e) => myTeachers.has(teacherOf(e.class_id)) && e.status === 'active')
        .sort((a, b) => (a.joined_at ?? '').localeCompare(b.joined_at ?? '') || a.student_id.localeCompare(b.student_id))
        .map((e) => e.student_id)
        .filter((v, i, arr) => arr.indexOf(v) === i)
      const live = new Map((await this.studyingNow()).map((p) => [p.student_id, p.started_at]))
      const today = kstDate()
      return mates.map((sid, i) => ({
        seat: i + 1,
        label: sid === id ? '나' : (() => { const u = db.users.find((x) => x.id === sid); return u?.nickname?.trim() || maskName(u?.name ?? '') })(),
        studying: live.has(sid),
        started_at: live.get(sid) ?? null,
        today_seconds: (db.timer ?? []).filter((t) => t.student_id === sid && t.date === today).reduce((s, t) => s + t.seconds, 0),
        me: sid === id,
      }))
    },

    async studentReport(sid) {
      const u = db.users.find((x) => x.id === sid)
      if (!u) throw new Error('학생을 찾을 수 없어요')
      const teaches = db.enrollments.some((e) => e.student_id === sid && db.classes.some((c) => c.id === e.class_id && c.teacher_id === me().id))
      if (!teaches) throw new Error('내 반 학생이 아니에요')
      const words = demoWords as Word[]
      const dayOf = new Map(words.map((w) => [w.id, w.day]))
      const progress = { known: 0, unknown: 0, starred: 0, wrongNote: 0, knownByDay: {} as Record<number, number> }
      for (const r of db.progress.filter((p) => p.student_id === sid)) {
        if (r.status === 'known') {
          progress.known++
          const d = dayOf.get(r.word_id)
          if (d) progress.knownByDay[d] = (progress.knownByDay[d] ?? 0) + 1
        }
        if (r.status === 'unknown') progress.unknown++
        if (r.starred) progress.starred++
        if (r.in_wrong_note) progress.wrongNote++
      }
      return {
        student: strip(u),
        attendance: (db.attendance ?? []).filter((a) => a.student_id === sid).map((a) => a.date).sort(),
        timer: (db.timer ?? []).filter((x) => x.student_id === sid),
        sessions: (db.sessions ?? []).filter((x) => x.student_id === sid),
        attempts: (db.attempts ?? []).filter((x) => x.student_id === sid).map((a) => ({ ...a, test_title: (db.tests ?? []).find((t) => t.id === a.test_id)?.title ?? '(삭제된 테스트)' })),
        planner: (db.planner ?? []).filter((x) => x.student_id === sid),
        progress,
      }
    },
  }
}
