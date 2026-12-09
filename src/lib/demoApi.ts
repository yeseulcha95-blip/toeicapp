// 체험 모드: Supabase 연결 전에도 앱을 눌러 볼 수 있도록 브라우저 안(localStorage)에 가짜 데이터를 둡니다.
// 실제 서버와 같은 규칙(초대 코드, 승인, 퇴원 시 학습 기록 삭제 등)을 흉내 냅니다.
import type { Api, Attempt, ClassRow, Enrollment, Lesson, LessonExtension, LessonSummary, StudyProgressRow, VideoProgress, PlannerItem, Preadd, Profile, Progress, Question, StudentStats, StudySession, TermArchive, TermReset, Test, TimerLog, Word } from './types'
import demoQuestions from '../data/demo-questions.json'
import demoWords from '../data/demo-words.json'
import { demoLc } from '../data/demo-lc'
import { addDays, digits, kstDate, maskName } from './util'
import { isLc, studentChoices, ttsText } from './lc'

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
  lessons?: Lesson[]
  lessonQuestions?: { lesson_id: string; question_id: string; position: number }[]
  extensions?: LessonExtension[]
  video?: VideoProgress[]
  study?: StudyProgressRow[]
  termResets?: (TermReset & { teacher_id: string })[]
  termArchives?: (Omit<TermArchive, 'label' | 'created_at' | 'restored_at'> & { data: DB['progress'] })[]
  session: string | null
}

const KEY = 'chalyeok-demo-v8'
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
  // 두 번째 반 (전체 학생 화면에서 여러 반 배정을 해 볼 수 있게)
  const c2: ClassRow = {
    id: 'demo-class-2', teacher_id: t.id, name: '토익 900 · 주말반', schedule: '토·일 10:00', invite_code: 'W9R4TX', created_at: daysAgo(40),
  }
  const e = (student_id: string, status: Enrollment['status'], req: number, left?: number, class_id = c.id): Enrollment => ({
    id: uuid(), class_id, student_id, status, requested_at: daysAgo(req),
    joined_at: status === 'pending' ? null : daysAgo(req), left_at: left === undefined ? null : daysAgo(left),
  })
  return {
    users: [t, ...students],
    classes: [c, c2],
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
      e('s-haneul', 'active', 35, undefined, c2.id),
      e('s-doyun', 'active', 38, undefined, c2.id),
      e('s-hyunwoo', 'withdrawn', 39, 20, c2.id),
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
    questions: [...(demoQuestions as Question[]), ...demoLc],
    tests: [],
    testQuestions: [],
    attempts: [],
    ...demoStage4(),
    ...demoStage5(),
    session: null,
  }
}

// 5단계 체험용 수업 복습: 이번 주 수업(마감 이틀 뒤)과 지난 수업(마감 지남)
function demoStage5(): Pick<DB, 'lessons' | 'lessonQuestions' | 'extensions' | 'video' | 'study'> {
  const qs = (demoQuestions as Question[]).map((q) => q.id)
  const mk = (id: string, daysAgoN: number, title: string, body: string, dueInDays: number): Lesson => ({
    id, class_id: 'demo-class', teacher_id: 'demo-teacher', lesson_date: kstDate(daysAgo(daysAgoN)), title, body,
    // 유튜브 IFrame API 공식 예제 영상
    video_url: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
    video_due: new Date(Date.now() + dueInDays * 86400000).toISOString(), status: 'published', created_at: daysAgo(daysAgoN),
  })
  const l1 = mk('demo-lesson-2', 0, 'Day 1 수업 복습 · Part 5 어휘', '오늘 수업 정리\n- Day 1 핵심 동사: adjust, replace, arrange\n- Part 5 어휘 문제는 빈칸 앞뒤 단어와의 짝(collocation)을 먼저 보세요.\n\n영상을 끝까지 보고 스터디 문제를 모두 통과하세요.', 2)
  const l2 = mk('demo-lesson-1', 7, '오리엔테이션 · 공부 방법', '차력토익 공부 순서: 암기카드 → 리콜학습 → Day 테스트\n매일 출석하고 공부 타이머를 켜 주세요.', -2)
  const lessonQuestions = [
    ...qs.slice(0, 6).map((q, i) => ({ lesson_id: l1.id, question_id: q, position: i + 1 })),
    ...demoLc.map((q, i) => ({ lesson_id: l1.id, question_id: q.id, position: 7 + i })),
    ...qs.slice(6, 9).map((q, i) => ({ lesson_id: l2.id, question_id: q, position: i + 1 })),
  ]
  const vp = (lesson_id: string, student_id: string, watched: number, completed: boolean): VideoProgress => ({
    lesson_id, student_id, watched_seconds: watched, duration: 300, last_pos: Math.min(watched, 300), completed, completed_at: completed ? daysAgo(1) : null, updated_at: daysAgo(1),
  })
  return {
    lessons: [l1, l2],
    lessonQuestions,
    extensions: [{ lesson_id: l2.id, student_id: 's-seojun', due: new Date(Date.now() + 3 * 86400000).toISOString() }],
    video: [vp(l2.id, 's-haneul', 300, true), vp(l2.id, 's-jimin', 280, true), vp(l2.id, 's-seojun', 90, false), vp(l1.id, 's-haneul', 150, false)],
    study: qs.slice(6, 9).map((q) => ({ lesson_id: l2.id, student_id: 's-haneul', question_id: q, streak: 2, tries: 3, wrong: 1, cleared: true })),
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

    async assignStudents(studentIds, classIds) {
      await wait()
      for (const c of classIds) myClass(c)
      const mine = new Set(db.classes.filter((c) => c.teacher_id === me().id).map((c) => c.id))
      if (studentIds.some((s) => !db.enrollments.some((e) => e.student_id === s && mine.has(e.class_id)))) throw new Error('내 반 학생이 아닌 학생이 있어요')
      let n = 0
      for (const s of studentIds)
        for (const c of classIds) {
          const pend = db.enrollments.find((e) => e.class_id === c && e.student_id === s && e.status === 'pending')
          if (pend) {
            Object.assign(pend, { status: 'active', joined_at: now() })
            n++
          } else if (!db.enrollments.some((e) => e.class_id === c && e.student_id === s && e.status === 'active')) {
            db.enrollments.push({ id: uuid(), class_id: c, student_id: s, status: 'active', requested_at: now(), joined_at: now(), left_at: null })
            n++
          }
        }
      commit()
      return n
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
        db.video = (db.video ?? []).filter((x) => x.student_id !== e.student_id)
        db.study = (db.study ?? []).filter((x) => x.student_id !== e.student_id)
        db.extensions = (db.extensions ?? []).filter((x) => x.student_id !== e.student_id)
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

    async uploadMedia(file) {
      // 체험판은 서버가 없어서 이 기기에만 저장해요 (용량 제한 때문에 작은 파일만)
      if (file.size > 1.5 * 1024 * 1024) throw new Error('체험판에서는 1.5MB 이하 파일만 올릴 수 있어요. 실제 앱에서는 20MB까지 돼요.')
      return await new Promise<string>((res, rej) => {
        const r = new FileReader()
        r.onload = () => res(String(r.result))
        r.onerror = () => rej(new Error('파일을 읽지 못했어요'))
        r.readAsDataURL(file)
      })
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
      return questions.map((q, i) => ({
        question_id: q.id, pos: i + 1, kind: q.kind, prompt: q.prompt, choices: studentChoices(q),
        set_id: q.set_id ?? null, set_pos: q.set_pos ?? null, audio_url: q.audio_url ?? null, image_url: q.image_url ?? null, tts: ttsText(q),
      }))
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
      return questions.map((q, i) => ({
        question_id: q.id, pos: i + 1, kind: q.kind, prompt: q.prompt, choices: q.choices, answer: q.answer, explanation: q.explanation, my_choice: last.answers[q.id] ?? -1,
        set_id: q.set_id ?? null, set_pos: q.set_pos ?? null, audio_url: q.audio_url ?? null, image_url: q.image_url ?? null, script: q.script ?? '', script_ko: q.script_ko ?? '',
      }))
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

    // ---------- 5단계: 수업 복습 ----------
    async listLessons() {
      const mine = new Set(db.classes.filter((c) => c.teacher_id === me().id).map((c) => c.id))
      return (db.lessons ?? []).filter((l) => mine.has(l.class_id)).sort((a, b) => b.lesson_date.localeCompare(a.lesson_date) || b.created_at.localeCompare(a.created_at))
    },

    async getLesson(lid) {
      const lesson = (db.lessons ?? []).find((l) => l.id === lid)
      if (!lesson) throw new Error('수업을 찾을 수 없어요')
      myClass(lesson.class_id)
      const qids = (db.lessonQuestions ?? []).filter((x) => x.lesson_id === lid).sort((a, b) => a.position - b.position).map((x) => x.question_id)
      return {
        lesson: { ...lesson },
        questions: qids.map((id) => (db.questions ?? []).find((q) => q.id === id)).filter((q): q is Question => !!q),
        extensions: (db.extensions ?? []).filter((x) => x.lesson_id === lid),
        video: (db.video ?? []).filter((x) => x.lesson_id === lid),
        study: (db.study ?? []).filter((x) => x.lesson_id === lid),
      }
    },

    async createLesson(l) {
      myClass(l.class_id)
      const lesson: Lesson = { id: uuid(), teacher_id: me().id, body: '', video_url: '', video_due: null, status: 'draft', created_at: now(), ...l }
      ;(db.lessons ??= []).push(lesson)
      commit()
      return { ...lesson }
    },

    async updateLesson(lid, patch) {
      const l = (db.lessons ?? []).find((x) => x.id === lid)
      if (!l) throw new Error('수업을 찾을 수 없어요')
      myClass(l.class_id)
      if (patch.class_id) myClass(patch.class_id)
      Object.assign(l, patch)
      commit()
    },

    async setLessonQuestions(lid, qids) {
      db.lessonQuestions = (db.lessonQuestions ?? []).filter((x) => x.lesson_id !== lid)
      qids.forEach((q, i) => db.lessonQuestions!.push({ lesson_id: lid, question_id: q, position: i + 1 }))
      commit()
    },

    async deleteLesson(lid) {
      db.lessons = (db.lessons ?? []).filter((x) => x.id !== lid)
      db.lessonQuestions = (db.lessonQuestions ?? []).filter((x) => x.lesson_id !== lid)
      db.extensions = (db.extensions ?? []).filter((x) => x.lesson_id !== lid)
      db.video = (db.video ?? []).filter((x) => x.lesson_id !== lid)
      db.study = (db.study ?? []).filter((x) => x.lesson_id !== lid)
      commit()
    },

    async setExtension(lid, sid, due) {
      db.extensions = (db.extensions ?? []).filter((x) => !(x.lesson_id === lid && x.student_id === sid))
      if (due) db.extensions.push({ lesson_id: lid, student_id: sid, due })
      commit()
    },

    async myLessons() {
      const id = me().id
      const cls = new Set(db.enrollments.filter((e) => e.student_id === id && e.status === 'active').map((e) => e.class_id))
      return (db.lessons ?? [])
        .filter((l) => l.status === 'published' && cls.has(l.class_id))
        .sort((a, b) => b.lesson_date.localeCompare(a.lesson_date))
        .map((l): LessonSummary => ({
          ...l,
          due: (db.extensions ?? []).find((e) => e.lesson_id === l.id && e.student_id === id)?.due ?? l.video_due,
          video: (db.video ?? []).find((v) => v.lesson_id === l.id && v.student_id === id) ?? null,
          qTotal: (db.lessonQuestions ?? []).filter((x) => x.lesson_id === l.id).length,
          qCleared: (db.study ?? []).filter((x) => x.lesson_id === l.id && x.student_id === id && x.cleared).length,
        }))
    },

    async saveVideoProgress(lid, add, duration, pos) {
      const id = me().id
      if (!(await this.myLessons()).some((l) => l.id === lid)) throw new Error('볼 수 없는 수업이에요')
      db.video ??= []
      let v = db.video.find((x) => x.lesson_id === lid && x.student_id === id)
      if (!v) {
        v = { lesson_id: lid, student_id: id, watched_seconds: 0, duration: 0, last_pos: 0, completed: false, completed_at: null, updated_at: now() }
        db.video.push(v)
      }
      const dur = Math.max(v.duration, Math.round(duration))
      v.duration = dur
      v.watched_seconds = Math.min(v.watched_seconds + Math.min(Math.max(Math.round(add), 0), 600), dur * 3 || 1e9)
      v.last_pos = Math.max(0, Math.round(pos))
      v.updated_at = now()
      if (!v.completed && dur > 0 && v.watched_seconds >= dur * 0.9) {
        v.completed = true
        v.completed_at = now()
      }
      commit()
    },

    async lessonStudy(lid) {
      const id = me().id
      if (!(await this.myLessons()).some((l) => l.id === lid)) throw new Error('볼 수 없는 수업이에요')
      return (db.lessonQuestions ?? [])
        .filter((x) => x.lesson_id === lid)
        .sort((a, b) => a.position - b.position)
        .map((x) => {
          const q = (db.questions ?? []).find((y) => y.id === x.question_id)!
          const sp = (db.study ?? []).find((y) => y.lesson_id === lid && y.question_id === q.id && y.student_id === id)
          return {
            question_id: q.id, pos: x.position, kind: q.kind, prompt: q.prompt, choices: studentChoices(q), streak: sp?.streak ?? 0, tries: sp?.tries ?? 0, cleared: sp?.cleared ?? false,
            set_id: q.set_id ?? null, set_pos: q.set_pos ?? null, audio_url: q.audio_url ?? null, image_url: q.image_url ?? null, tts: ttsText(q), miss: sp?.miss ?? 0,
          }
        })
    },

    async lessonAnswer(lid, qid, choice) {
      const id = me().id
      if (!(db.lessonQuestions ?? []).some((x) => x.lesson_id === lid && x.question_id === qid)) throw new Error('이 수업의 문제가 아니에요')
      const q = (db.questions ?? []).find((y) => y.id === qid)!
      const ok = choice === q.answer
      db.study ??= []
      let sp = db.study.find((y) => y.lesson_id === lid && y.question_id === qid && y.student_id === id)
      if (!sp) {
        sp = { lesson_id: lid, student_id: id, question_id: qid, streak: 0, tries: 0, wrong: 0, cleared: false }
        db.study.push(sp)
      }
      sp.streak = ok ? sp.streak + 1 : 0
      sp.tries++
      if (!ok) sp.wrong++
      sp.miss = ok ? 0 : (sp.miss ?? 0) + 1
      if (ok && sp.streak >= 2) sp.cleared = true
      commit()
      const lc = isLc(q.kind)
      if (lc && !ok) {
        const hint = Math.min(sp.miss, 3)
        return { correct: false, answer: -1, explanation: '', streak: sp.streak, cleared: sp.cleared, retry: true, hint, script: hint >= 2 ? q.script ?? '' : null, script_ko: hint >= 3 ? q.script_ko ?? '' : null }
      }
      return {
        correct: ok, answer: q.answer, explanation: q.explanation, streak: sp.streak, cleared: sp.cleared, retry: false, hint: 0,
        script: lc ? q.script ?? '' : null, script_ko: lc ? q.script_ko ?? '' : null, choices: lc ? q.choices : null,
      }
    },

    async lessonStudyReset(lid) {
      const id = me().id
      db.study = (db.study ?? []).filter((y) => !(y.lesson_id === lid && y.student_id === id))
      commit()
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
        archives: await this.studentArchives(sid),
      }
    },

    async studentArchives(sid) {
      return (db.termArchives ?? [])
        .filter((a) => a.student_id === sid)
        .map(({ data: _d, ...a }) => {
          void _d
          const r = (db.termResets ?? []).find((x) => x.id === a.reset_id)
          return { ...a, label: r?.label ?? '', created_at: r?.created_at ?? '', restored_at: r?.restored_at ?? null }
        })
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
    },

    async listTermResets(classId) {
      myClass(classId)
      return (db.termResets ?? [])
        .filter((r) => r.class_id === classId)
        .map(({ teacher_id: _t, ...r }) => (void _t, { ...r }))
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
    },

    async resetClassWords(classId, label) {
      await wait()
      myClass(classId)
      const ids = db.enrollments.filter((e) => e.class_id === classId && e.status === 'active').map((e) => e.student_id)
      const today = kstDate()
      const reset = {
        id: uuid(), class_id: classId, teacher_id: me().id,
        label: label.trim() || `${today.slice(0, 4)}년 ${Number(today.slice(5, 7))}월`,
        student_count: ids.length, restored_at: null, created_at: now(),
      }
      db.termResets = [...(db.termResets ?? []), reset]
      for (const sid of ids) {
        const rows = db.progress.filter((p) => p.student_id === sid)
        db.termArchives = [...(db.termArchives ?? []), {
          reset_id: reset.id, student_id: sid,
          known: rows.filter((r) => r.status === 'known').length,
          unknown: rows.filter((r) => r.status === 'unknown').length,
          starred: rows.filter((r) => r.starred).length,
          wrong_note: rows.filter((r) => r.in_wrong_note).length,
          data: rows.map((r) => ({ ...r })),
        }]
      }
      db.progress = db.progress.filter((p) => !ids.includes(p.student_id))
      commit()
      return ids.length
    },

    async restoreClassWords(resetId) {
      await wait()
      const r = (db.termResets ?? []).find((x) => x.id === resetId)
      if (!r) throw new Error('되돌릴 수 없는 기록이에요')
      myClass(r.class_id)
      if (r.restored_at) throw new Error('이미 되돌렸어요')
      let n = 0
      for (const a of (db.termArchives ?? []).filter((x) => x.reset_id === resetId)) {
        for (const row of a.data) {
          if (db.progress.some((p) => p.student_id === row.student_id && p.word_id === row.word_id)) continue
          db.progress.push({ ...row })
          n++
        }
      }
      r.restored_at = now()
      commit()
      return n
    },

    async myLatestReset() {
      const id = me().id
      const cls = db.enrollments.filter((e) => e.student_id === id && e.status === 'active').map((e) => e.class_id)
      const r = (db.termResets ?? []).filter((x) => cls.includes(x.class_id) && !x.restored_at).sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
      if (!r) return null
      const { teacher_id: _t, ...reset } = r
      void _t
      const a = (db.termArchives ?? []).find((x) => x.reset_id === r.id && x.student_id === id)
      if (!a) return { reset, archive: null }
      const { data: _d, ...rest } = a
      void _d
      return { reset, archive: { ...rest, label: r.label, created_at: r.created_at, restored_at: null } }
    },
  }
}
