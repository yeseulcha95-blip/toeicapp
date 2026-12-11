// 체험 모드: Supabase 연결 전에도 앱을 눌러 볼 수 있도록 브라우저 안(localStorage)에 가짜 데이터를 둡니다.
// 실제 서버와 같은 규칙(초대 코드, 승인, 퇴원 시 학습 기록 삭제 등)을 흉내 냅니다.
import type { ClassSheet, ClassSheetKey, WordScheduleRow, TeacherNotification, HomeworkAnswer, Announcement, Api, Attempt, ChatMessage, ChatThread, Homework, HomeworkSubmission, HomeworkSummary, MyHomework, Reaction, ClassRow, Enrollment, Lesson, ClassAttendance, ClassDay, LessonAssign, LessonExtension, LessonSummary, StudyProgressRow, VideoProgress, PlannerItem, Preadd, Profile, Progress, Question, StudentStats, StudySession, TermArchive, TermReset, Test, TestFolder, TimerLog, Word } from './types'
import demoQuestions from '../data/demo-questions.json'
import demoWords from '../data/demo-words.json'
import { demoLc } from '../data/demo-lc'
import { addDays, digits, kstDate, maskName } from './util'
import { isLc, studentChoices, ttsText } from './lc'
import { passed, points, WT_MAX_ATTEMPTS } from './wordTest'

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
  classDays?: ClassDay[]
  classAtt?: ClassAttendance[]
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
  homeworks?: Homework[]
  hwSubs?: Omit<HomeworkSubmission, 'photo_urls' | 'student'>[]
  hwAnswers?: HomeworkAnswer[]
  chat?: Omit<ChatMessage, 'photo_url'>[]
  phrases?: Record<string, string[]>
  chatReads?: { teacher_id: string; student_id: string; user_id: string; last_read_at: string }[]
  announcements?: Omit<Announcement, 'photo_url' | 'class_name' | 'read' | 'read_count' | 'total' | 'readers'>[]
  annReads?: { announcement_id: string; student_id: string }[]
  testClasses?: { test_id: string; class_id: string }[]
  lessonClasses?: LessonAssign[]
  testFolders?: (TestFolder & { teacher_id: string })[]
  testFolderItems?: { folder_id: string; test_id: string }[]
  wordSchedule?: WordScheduleRow[]
  notifications?: (TeacherNotification & { teacher_id: string })[]
  classSheets?: Omit<ClassSheet, 'photo_urls' | 'graded_urls'>[]
  classSheetKeys?: ClassSheetKey[]
  session: string | null
}

const KEY = 'chalyeok-demo-v11'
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
    ...demoTests(),
    attempts: [],
    ...demoStage4(),
    ...demoStage5(),
    ...demoStage8(),
    session: null,
  }
}

// 체험용 숙제 사진: 공책에 단어를 쓴 모양의 그림 (실제 사진 대신)
function notePhoto(lines: string[], tint = '#fffdf5') {
  const rows = lines.map((t, i) => `<text x="36" y="${96 + i * 44}" font-size="26" font-family="'Noto Sans KR',sans-serif" fill="#2b3350">${t}</text>`).join('')
  const rules = Array.from({ length: 12 }, (_, i) => `<line x1="20" x2="580" y1="${104 + i * 44}" y2="${104 + i * 44}" stroke="#c9d3ee" stroke-width="1.5"/>`).join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="640" viewBox="0 0 600 640"><rect width="600" height="640" fill="${tint}"/><line x1="24" x2="24" y1="0" y2="640" stroke="#f1a7a0" stroke-width="2"/>${rules}${rows}</svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

// 8단계 체험용: 숙제 2개(하나는 인증 몇 명), 선생님-학생 대화, 반 공지
function demoStage8(): Pick<DB, 'homeworks' | 'hwSubs' | 'chat' | 'chatReads' | 'announcements' | 'annReads'> {
  const T = 'demo-teacher'
  const hw1: Homework = {
    id: 'demo-hw-1', class_id: 'demo-class', teacher_id: T, title: 'Day 1 단어 3번씩 쓰기',
    body: 'Day 1 단어를 공책에 3번씩 쓰고 사진으로 인증하세요.\n뜻도 옆에 같이 적어 주세요.',
    due_at: new Date(Date.now() + 1 * 86400000).toISOString(), created_at: daysAgo(1),
  }
  const hw2: Homework = {
    id: 'demo-hw-2', class_id: 'demo-class', teacher_id: T, title: 'Part 5 오답 정리',
    body: '이번 주 테스트에서 틀린 Part 5 문제를 오답노트에 정리해서 올려 주세요.',
    due_at: new Date(Date.now() + 4 * 86400000).toISOString(), created_at: daysAgo(0),
  }
  const sub = (homework_id: string, student_id: string, lines: string[], status: HomeworkSubmission['status'], ago: number, comment = '') => ({
    id: uuid(), homework_id, student_id, photos: [notePhoto(lines)], note: '', status, teacher_comment: comment,
    submitted_at: daysAgo(ago), checked_at: status === 'submitted' ? null : daysAgo(ago / 2),
  })
  const msg = (sender: 'T' | 'S', student_id: string, body: string, minsAgo: number, extra: Partial<ChatMessage> = {}): Omit<ChatMessage, 'photo_url'> => ({
    id: uuid(), teacher_id: T, student_id, sender_id: sender === 'T' ? T : student_id, body, photo: null, reply_to: null, deleted: false,
    created_at: new Date(Date.now() - minsAgo * 60000).toISOString(), reactions: [], ...extra,
  })
  const m1 = msg('S', 's-jimin', '선생님 Day 1 테스트에서 adjust 뜻이 헷갈려요 😢', 180)
  const m2 = msg('T', 's-jimin', 'adjust는 ‘조정하다, 적응하다’예요. adjust to + 명사 형태로 많이 나와요!', 170, { reply_to: m1.id, reactions: [{ user_id: 's-jimin', emoji: '❤️' }] })
  const m3 = msg('S', 's-jimin', '감사합니다! 내일 숙제 사진도 올릴게요', 165)
  const m4 = msg('T', 's-haneul', '하늘 학생, 이번 주 Day 테스트 18점 축하해요 👏', 600, { reactions: [{ user_id: 's-haneul', emoji: '😂' }] })
  const m5 = msg('S', 's-haneul', '감사합니다!! 다음엔 만점 받을게요', 590)
  const m6 = msg('S', 's-seojun', '선생님 혹시 다음 수업 교재 가져가야 하나요?', 25)
  return {
    homeworks: [hw1, hw2],
    hwSubs: [
      sub(hw1.id, 's-haneul', ['adjust  조정하다', 'adjust  조정하다', 'adjust  조정하다', 'replace  교체하다', 'replace  교체하다', 'replace  교체하다', 'arrange  준비하다'], 'checked', 0.6, '글씨 깔끔해요! 👍'),
      sub(hw1.id, 's-seojun', ['adjust  조정하다', 'adjust', 'replace  교체하다', 'replace'], 'redo', 0.5, '3번씩 다 써서 다시 올려 주세요'),
      sub(hw1.id, 's-yuna', ['adjust  조정하다', 'adjust  조정하다', 'adjust  조정하다', 'replace  교체하다', 'replace  교체하다'], 'submitted', 0.2),
    ],
    chat: [m4, m5, m1, m2, m3, m6],
    chatReads: [
      { teacher_id: T, student_id: 's-jimin', user_id: T, last_read_at: new Date(Date.now() - 160 * 60000).toISOString() },
      { teacher_id: T, student_id: 's-jimin', user_id: 's-jimin', last_read_at: new Date(Date.now() - 166 * 60000).toISOString() },
      { teacher_id: T, student_id: 's-haneul', user_id: T, last_read_at: new Date(Date.now() - 500 * 60000).toISOString() },
      { teacher_id: T, student_id: 's-haneul', user_id: 's-haneul', last_read_at: new Date(Date.now() - 590 * 60000).toISOString() },
    ],
    announcements: [
      { id: 'demo-ann-1', class_id: 'demo-class', teacher_id: T, body: '이번 주 금요일 수업은 30분 일찍(18:30) 시작해요. 모의고사 RC 파트를 풀 예정이니 연필과 시계를 챙겨 오세요!', photo: null, pinned: true, created_at: daysAgo(2) },
      { id: 'demo-ann-2', class_id: 'demo-class', teacher_id: T, body: '숙제는 이제 ‘수업 복습’ 탭 안에 있어요. 숙제를 하고 사진을 찍어 올리면 ‘완료’로 바뀌고 답지가 열려요 📸', photo: null, pinned: false, created_at: daysAgo(0.3) },
      { id: 'demo-ann-3', class_id: 'demo-class-2', teacher_id: T, body: '주말반은 이번 주 토요일 휴강이에요. 일요일에 만나요.', photo: null, pinned: false, created_at: daysAgo(1) },
    ],
    annReads: [
      { announcement_id: 'demo-ann-1', student_id: 's-haneul' },
      { announcement_id: 'demo-ann-1', student_id: 's-seojun' },
      { announcement_id: 'demo-ann-1', student_id: 's-yuna' },
      { announcement_id: 'demo-ann-2', student_id: 's-haneul' },
    ],
  }
}

// 체험용 테스트 2개 + 폴더 하나
function demoTests(): Pick<DB, 'tests' | 'testQuestions' | 'testClasses' | 'testFolders' | 'testFolderItems'> {
  const qs = (demoQuestions as Question[]).map((q) => q.id)
  const base = { teacher_id: 'demo-teacher', per_question_sec: 20, shuffle: true, start_at: null, end_at: null, max_attempts: 2, reveal: 'after_submit' as const }
  const t1: Test = { ...base, id: 'demo-test-1', class_id: 'demo-class', title: 'Day 1 Part 5 어휘 테스트', status: 'published', created_at: daysAgo(3) }
  const t2: Test = { ...base, id: 'demo-test-2', class_id: null, title: 'LC 미니 테스트 (Part 2·3)', status: 'draft', created_at: daysAgo(1), per_question_sec: 10 }
  return {
    tests: [t1, t2],
    testQuestions: [
      ...qs.slice(10, 20).map((q, i) => ({ test_id: t1.id, question_id: q, position: i + 1 })),
      ...['demo-lc2-1', 'demo-lc2-2', 'demo-lc3-1', 'demo-lc3-2', 'demo-lc3-3'].map((q, i) => ({ test_id: t2.id, question_id: q, position: i + 1 })),
    ],
    testClasses: [{ test_id: t1.id, class_id: 'demo-class' }],
    testFolders: [{ id: 'demo-folder-1', teacher_id: 'demo-teacher', name: 'Day 테스트', created_at: daysAgo(3) }],
    testFolderItems: [{ folder_id: 'demo-folder-1', test_id: t1.id }],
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
  const l1 = mk('demo-lesson-2', 0, 'Day 1 수업 복습 · Part 5 어휘', '오늘 수업 정리\n- Day 1 핵심 동사: adjust, replace, arrange\n- Part 5 어휘 문제는 빈칸 앞뒤 단어와의 짝(collocation)을 먼저 보세요.\n\n영상을 보고 교재 숙제를 사진으로 인증한 뒤 복습 문제를 풀어 보세요.', 2)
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
      timer.push({ id: uuid(), student_id: sid, date, started_at: `${date}T20:00:00+09:00`, seconds: sec, source: 'timer', created_at: `${date}T21:00:00+09:00` })
      // 단어 학습·수업 영상·과제를 하는 동안 자동으로 쌓인 시간
      const auto = (10 + ((i * 11) % 25)) * 60
      timer.push({ id: uuid(), student_id: sid, date, started_at: `${date}T18:30:00+09:00`, seconds: auto, source: 'auto', created_at: `${date}T19:00:00+09:00` })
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

// 12단계 체험용: 반별 수업 날짜(지난달~다음달)와 지난 수업 출석
function demoClassDays(db: DB): Pick<DB, 'classDays' | 'classAtt'> {
  const today = kstDate()
  const dow = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay()
  const plan: [string, number[]][] = [['demo-class', [1, 3, 5]], ['demo-class-2', [0, 6]]]
  const classDays: ClassDay[] = []
  const classAtt: ClassAttendance[] = []
  const start = `${addDays(today, -40).slice(0, 7)}-01`
  for (let d = start; d <= addDays(today, 45); d = addDays(d, 1)) {
    for (const [cid, dows] of plan) {
      if (!dows.includes(dow(d))) continue
      classDays.push({ class_id: cid, date: d })
      if (d >= today) continue
      db.enrollments.filter((e) => e.class_id === cid && e.status === 'active').forEach((e, i) => {
        // 학생마다 조금씩 빠진 날이 있게
        if ((Number(d.slice(8)) + i * 3) % 7 !== 0) classAtt.push({ student_id: e.student_id, class_id: cid, date: d, by_teacher: (Number(d.slice(8)) + i) % 11 === 0 })
      })
    }
  }
  return { classDays, classAtt }
}

// 15단계 체험용: Day 1 숙제에 답지(사진 한 장 + 정답 메모)
function demoStage15(db: DB) {
  db.hwAnswers = []
  const hw = (db.homeworks ?? []).find((h) => h.id === 'demo-hw-1')
  if (!hw) return
  hw.has_answer = true
  db.hwAnswers.push({
    homework_id: hw.id,
    files: [{ path: notePhoto(['Day 1 답지', 'adjust  조정하다, 적응하다', 'replace  교체하다, 대신하다', 'arrange  준비하다, 정리하다', 'attend  참석하다', 'confirm  확인하다', 'submit  제출하다'], '#f3f7ff'), name: 'Day 1 답지.jpg', kind: 'image' }],
    answer_text: '뜻까지 맞게 썼는지 스스로 채점해 보세요.\n헷갈린 단어는 채팅으로 물어봐도 돼요!',
    updated_at: daysAgo(1),
  })
}

// 16단계 체험용: 단어 스케줄표(오늘 = Day 1), 수업과 연결된 복습숙제, Day 1 단어 보너스, 스터디 세션, 선생님 알림
function demoStage16(db: DB) {
  const today = kstDate()
  const ws: WordScheduleRow[] = []
  for (const cid of ['demo-class', 'demo-class-2']) {
    let day = 1
    for (let d = today; day <= 20; d = addDays(d, 1)) {
      const dow = new Date(`${d}T12:00:00Z`).getUTCDay()
      if (dow === 0 || dow === 6) continue
      ws.push({ class_id: cid, date: d, day: day++ })
    }
  }
  db.wordSchedule = ws
  const hw1 = (db.homeworks ?? []).find((h) => h.id === 'demo-hw-1')
  if (hw1) hw1.lesson_id = 'demo-lesson-2'
  const qs = (demoQuestions as Question[]).map((q) => q.id)
  const bonus: Test = {
    id: 'demo-bonus-1', teacher_id: 'demo-teacher', class_id: 'demo-class', title: 'Day 1 단어 보너스 · Part 5 어휘·문법', per_question_sec: 30, shuffle: false,
    start_at: null, end_at: null, max_attempts: 3, reveal: 'after_submit', status: 'published', created_at: daysAgo(0.5), bonus_day: 1,
    paper_note: 'Part 7 (나눠 준 종이 지문) 해설\n\n147. (B) 두 번째 문단 첫 문장에서 행사 날짜가 바뀌었다고 했어요.\n148. (D) "reimbursed"는 비용을 돌려받는다는 뜻이라 refunded와 같아요.\n149. (A) 이메일을 쓴 목적은 마지막 문단에 나와요.',
    paper_photos: [notePhoto(['Part 7 해설 147-149', '147 (B) 날짜 변경 → 2문단', '148 (D) reimbursed = refunded', '149 (A) 목적 → 마지막 문단'], '#f3f7ff')],
  }
  db.tests = [...(db.tests ?? []).filter((t) => t.id !== bonus.id), bonus]
  db.testQuestions = [...(db.testQuestions ?? []), ...qs.slice(20, 28).map((q, i) => ({ test_id: bonus.id, question_id: q, position: i + 1 }))]
  db.testClasses = [...(db.testClasses ?? []), { test_id: bonus.id, class_id: 'demo-class' }]
  const study: Lesson = {
    id: 'demo-study-1', kind: 'study', class_id: null, teacher_id: 'demo-teacher', lesson_date: addDays(today, -2), title: '스터디 · RC 가로 풀기 1회 해설',
    body: '수업 시간에 시간 재고 푼 RC 가로 풀기 해설이에요.\n\n101. (C) 빈칸 뒤 명사 → 형용사 자리\n102. (A) 주어가 단수 → has\n103. (D) "~에도 불구하고" → despite + 명사\n\n헷갈린 문제는 채팅으로 물어보세요!',
    video_url: '', video_due: null, status: 'published', created_at: daysAgo(2),
    photos: [notePhoto(['RC 가로 풀기 1회', '101 (C)  102 (A)  103 (D)', '104 (B)  105 (A)  106 (C)', '시간: 10분 / 목표 8개 이상'], '#fff8ef')],
  }
  db.lessonClasses ??= (db.lessons ?? []).filter((l) => l.class_id && l.status === 'published').map((l) => ({ lesson_id: l.id, class_id: l.class_id!, lesson_date: l.lesson_date, video_due: l.video_due, added_at: l.created_at }))
  db.lessons = [...(db.lessons ?? []).filter((l) => l.id !== study.id), study]
  db.lessonClasses = [...(db.lessonClasses ?? []), { lesson_id: study.id, class_id: 'demo-class', lesson_date: study.lesson_date, video_due: null, added_at: study.created_at }]
  const nm = (id: string) => db.users.find((u) => u.id === id)?.name ?? ''
  db.notifications = (db.sessions ?? []).filter((x) => x.mode === 'test' && x.day > 0).map((x) => ({
    id: uuid(), teacher_id: 'demo-teacher', student_id: x.student_id ?? null, class_id: 'demo-class', kind: 'word_test',
    body: `토익 750 · 12월반 ${nm(x.student_id ?? '')} 학생이 Day ${x.day} 단어 테스트를 ${points(x)}점 받았습니다${passed(x) ? ' (통과)' : ''}`,
    score: points(x), passed: passed(x), read_at: null, created_at: x.created_at ?? now(),
  }))
}

// 19단계 체험용: 가장 최근 수업 날(데모 반)에 퀴즈 답지 + 몇 학생의 단어·퀴즈 시험지
function demoStage18(db: DB) {
  const today = kstDate()
  const day = (db.classDays ?? []).filter((d) => d.class_id === 'demo-class' && d.date <= today).map((d) => d.date).sort().pop() ?? today
  db.classSheetKeys = [{
    class_id: 'demo-class', date: day, kind: 'quiz', updated_at: daysAgo(0.2), answer_text: '7개 이상 맞으면 통과예요.',
    files: [{ path: notePhoto(['퀴즈 답지 (Part 5)', '1 (B)   2 (C)   3 (A)', '4 (D)   5 (B)   6 (A)', '7 (C)   8 (D)   9 (B)   10 (A)', '7개 이상 → 통과'], '#f3f7ff'), name: '퀴즈 답지.jpg', kind: 'image' }],
  }]
  const sheet = (student_id: string, kind: 'word' | 'quiz', lines: string[], graded?: { score?: number; passed?: boolean; lines: string[] }) => ({
    id: uuid(), class_id: 'demo-class', date: day, kind, student_id, photos: [notePhoto(lines)],
    graded_photos: graded ? [notePhoto(graded.lines, '#fff6f6')] : [], score: graded?.score ?? null, passed: graded?.passed ?? null,
    submitted_at: daysAgo(0.1), graded_at: graded ? daysAgo(0.05) : null,
  })
  db.classSheets = [
    sheet('s-haneul', 'word', ['Day 1 단어 시험', '1. hold  들다', '2. adjust  조정하다', '3. attend  참석하다'], { score: 54, lines: ['Day 1 단어 시험  54/60', '1. hold  들다  O', '2. adjust  조정하다  O', '3. attend  참가하다  X'] }),
    sheet('s-haneul', 'quiz', ['퀴즈 (Part 5)', '1 B  2 C  3 A  4 D  5 B'], { passed: true, lines: ['퀴즈 8/10  통과', '1 B O  2 C O  3 A O', '4 D O  5 C X'] }),
    sheet('s-seojun', 'word', ['Day 1 단어 시험', '1. hold  잡다', '2. adjust  ?', '3. attend  참석']),
    sheet('s-yuna', 'word', ['Day 1 단어 시험', '1. hold  들다', '2. replace  교체하다'], { score: 47, lines: ['Day 1 단어 시험  47/60', '1. hold  들다  O', '2. replace  교체하다  O'] }),
    sheet('s-yuna', 'quiz', ['퀴즈 (Part 5)', '1 B  2 A  3 A  4 C  5 B'], { passed: false, lines: ['퀴즈 5/10  불통과', '2 A X  4 C X'] }),
  ]
}

function load(): DB {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const db = JSON.parse(raw) as DB
      if (!db.homeworks) Object.assign(db, demoStage8()) // 예전에 저장한 체험 데이터에 8단계 예시 더하기
      if (!db.hwAnswers) demoStage15(db) // 15단계 답지 예시 더하기
      if (!db.wordSchedule) demoStage16(db) // 16단계 예시 더하기
      if (!db.classSheets) demoStage18(db) // 19단계 예시 더하기
      return db
    }
  } catch { /* 새로 만듦 */ }
  const db = seed()
  demoStage15(db)
  if (!db.classDays) Object.assign(db, demoClassDays(db))
  demoStage16(db)
  demoStage18(db)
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
  // 예전 체험 기록: 테스트 하나에 반 하나 → 여러 반 배정으로 옮김
  db.testClasses ??= (db.tests ?? []).filter((t) => t.class_id).map((t) => ({ test_id: t.id, class_id: t.class_id! }))
  // 예전 체험 기록: 공개한 수업 → 그 반에 적용
  db.lessonClasses ??= (db.lessons ?? []).filter((l) => l.class_id && l.status === 'published').map((l) => ({ lesson_id: l.id, class_id: l.class_id!, lesson_date: l.lesson_date, video_due: l.video_due, added_at: l.created_at }))
  if (!db.classDays) Object.assign(db, demoClassDays(db))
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
  /** 테스트가 배정된 반들 (예전 기록은 class_id 하나) */
  const testClassIds = (t: Test) => (db.testClasses ?? []).filter((x) => x.test_id === t.id).map((x) => x.class_id)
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
  // 8단계: 채팅·공지가 바뀌면 열린 화면에 알려요 (같은 기기의 다른 탭도)
  const listeners = new Set<() => void>()
  const changed = () => {
    commit()
    listeners.forEach((f) => f())
  }
  const activeIn = (sid: string, cid: string) => db.enrollments.some((e) => e.student_id === sid && e.class_id === cid && e.status === 'active')
  const pairOf = (partnerId: string) => (me().role === 'teacher' ? { teacher_id: me().id, student_id: partnerId } : { teacher_id: partnerId, student_id: me().id })
  const pairActive = (t: string, sid: string) => db.enrollments.some((e) => e.student_id === sid && e.status === 'active' && db.classes.find((c) => c.id === e.class_id)?.teacher_id === t)
  const profile = (id: string) => {
    const u = db.users.find((x) => x.id === id)
    return u ? strip(u) : undefined
  }
  const unreadFor = (t: string, sid: string) => {
    const meId = me().id
    const r = (db.chatReads ?? []).find((x) => x.teacher_id === t && x.student_id === sid && x.user_id === meId)?.last_read_at ?? ''
    return (db.chat ?? []).filter((m) => m.teacher_id === t && m.student_id === sid && m.sender_id !== meId && !m.deleted && m.created_at > r).length
  }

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
      const key = (c: ClassRow) => c.sort_order ?? 1e9
      return db.classes.filter((c) => c.teacher_id === me().id).sort((a, b) => key(a) - key(b) || a.created_at.localeCompare(b.created_at))
    },

    async reorderTests(ids) {
      ids.forEach((id, i) => {
        const t = (db.tests ?? []).find((x) => x.id === id && x.teacher_id === me().id)
        if (t) t.sort_order = i + 1
      })
      commit()
    },

    async reorderLessons(ids) {
      ids.forEach((id, i) => {
        const l = (db.lessons ?? []).find((x) => x.id === id && x.teacher_id === me().id)
        if (l) l.sort_order = i + 1
      })
      commit()
    },

    async reorderClasses(ids) {
      ids.forEach((id, i) => {
        const c = db.classes.find((x) => x.id === id && x.teacher_id === me().id)
        if (c) c.sort_order = i + 1
      })
      commit()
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
      if (me().role === 'teacher') throw new Error('선생님 계정은 반에 가입할 수 없어요')
      const open = db.enrollments.find((e) => e.class_id === c.id && e.student_id === me().id && (e.status === 'pending' || e.status === 'active'))
      if (open?.status === 'active') return 'active'
      // 초대 코드가 있으면 승인 없이 바로 재원생
      if (open) Object.assign(open, { status: 'active', joined_at: now(), left_at: null })
      else db.enrollments.push({ id: uuid(), class_id: c.id, student_id: me().id, status: 'active', requested_at: now(), joined_at: now(), left_at: null })
      commit()
      return 'joined'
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
      const sid = me().id
      if (x.mode === 'test' && x.day > 0) {
        const since = (await this.wordTestSince()) ?? ''
        const n = (db.sessions ?? []).filter((s) => s.student_id === sid && s.mode === 'test' && s.day === x.day && (s.created_at ?? '') >= since).length
        if (n >= WT_MAX_ATTEMPTS) throw new Error(`이 Day 단어 테스트는 ${WT_MAX_ATTEMPTS}번까지 볼 수 있어요`)
      }
      db.sessions = [...(db.sessions ?? []), { ...x, student_id: sid, created_at: now() }]
      if (x.mode === 'test' && x.day > 0 && x.total > 0) {
        for (const e of db.enrollments.filter((e) => e.student_id === sid && e.status === 'active')) {
          const c = db.classes.find((c) => c.id === e.class_id)
          if (!c) continue
          ;(db.notifications ??= []).push({
            id: uuid(), teacher_id: c.teacher_id, student_id: sid, class_id: c.id, kind: 'word_test',
            body: `${c.name} ${me().name} 학생이 Day ${x.day} 단어 테스트를 ${points(x)}점 받았습니다${passed(x) ? ' (통과)' : ''}`,
            score: points(x), passed: passed(x), read_at: null, created_at: now(),
          })
        }
        changed()
        return
      }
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
      return (db.tests ?? [])
        .filter((t) => t.teacher_id === me().id)
        .map((t) => ({
          ...t,
          class_ids: testClassIds(t),
          folder_ids: (db.testFolderItems ?? []).filter((x) => x.test_id === t.id).map((x) => x.folder_id),
          q_count: (db.testQuestions ?? []).filter((x) => x.test_id === t.id).length,
        }))
        .reverse()
        .sort((a, b) => (a.sort_order ?? -1) - (b.sort_order ?? -1))
    },

    async addTestsToClasses(testIds, classIds) {
      await wait()
      for (const c of classIds) myClass(c)
      db.testClasses ??= []
      for (const tid of testIds) {
        const t = (db.tests ?? []).find((x) => x.id === tid && x.teacher_id === me().id)
        if (!t) continue
        for (const c of classIds) if (!db.testClasses.some((x) => x.test_id === tid && x.class_id === c)) db.testClasses.push({ test_id: tid, class_id: c })
        t.status = 'published'
        t.class_id ??= classIds[0] ?? null
      }
      commit()
    },

    async setTestClasses(testId, classIds) {
      for (const c of classIds) myClass(c)
      db.testClasses = [...(db.testClasses ?? []).filter((x) => x.test_id !== testId), ...classIds.map((c) => ({ test_id: testId, class_id: c }))]
      const t = (db.tests ?? []).find((x) => x.id === testId)
      if (t) t.class_id = classIds[0] ?? null
      commit()
    },

    async removeTestsFromClass(testIds, classId) {
      db.testClasses = (db.testClasses ?? []).filter((x) => !(testIds.includes(x.test_id) && x.class_id === classId))
      for (const t of db.tests ?? []) if (testIds.includes(t.id)) t.class_id = db.testClasses.find((x) => x.test_id === t.id)?.class_id ?? null
      commit()
    },

    async listTestFolders() {
      return (db.testFolders ?? []).filter((f) => f.teacher_id === me().id).map(({ teacher_id: _t, ...f }) => (void _t, f))
    },

    async createTestFolder(name) {
      const f = { id: uuid(), teacher_id: me().id, name: name.trim().slice(0, 40), created_at: now() }
      db.testFolders = [...(db.testFolders ?? []), f]
      commit()
      return { id: f.id, name: f.name, created_at: f.created_at }
    },

    async renameTestFolder(id, name) {
      const f = (db.testFolders ?? []).find((x) => x.id === id && x.teacher_id === me().id)
      if (f) f.name = name.trim().slice(0, 40)
      commit()
    },

    async deleteTestFolder(id) {
      db.testFolders = (db.testFolders ?? []).filter((x) => x.id !== id)
      db.testFolderItems = (db.testFolderItems ?? []).filter((x) => x.folder_id !== id)
      commit()
    },

    async addTestsToFolder(testIds, folderId) {
      db.testFolderItems ??= []
      for (const t of testIds) if (!db.testFolderItems.some((x) => x.folder_id === folderId && x.test_id === t)) db.testFolderItems.push({ folder_id: folderId, test_id: t })
      commit()
    },

    async removeTestsFromFolder(testIds, folderId) {
      db.testFolderItems = (db.testFolderItems ?? []).filter((x) => !(x.folder_id === folderId && testIds.includes(x.test_id)))
      commit()
    },

    async getTest(id) {
      const found = (db.tests ?? []).find((t) => t.id === id)
      if (!found) throw new Error('테스트를 찾을 수 없어요')
      const test = { ...found, class_ids: testClassIds(found), paper_photo_urls: found.paper_photos ?? [] }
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
      if (test.class_id) db.testClasses = [...(db.testClasses ?? []), { test_id: test.id, class_id: test.class_id }]
      commit()
      await this.setTestQuestions(test.id, ids)
      return test
    },

    async updateTest(id, patch) {
      const t = (db.tests ?? []).find((x) => x.id === id && x.teacher_id === me().id)
      const { class_ids: _c, folder_ids: _f, q_count: _q, paper_photo_urls: _u, ...rest } = patch as Partial<Test>
      void _c; void _f; void _q; void _u
      if (t) Object.assign(t, rest)
      commit()
    },

    async setTestQuestions(id, ids) {
      db.testQuestions = [...(db.testQuestions ?? []).filter((x) => x.test_id !== id), ...ids.map((q, i) => ({ test_id: id, question_id: q, position: i + 1 }))]
      commit()
    },

    async deleteTest(id) {
      db.tests = (db.tests ?? []).filter((x) => x.id !== id)
      db.testClasses = (db.testClasses ?? []).filter((x) => x.test_id !== id)
      db.testFolderItems = (db.testFolderItems ?? []).filter((x) => x.test_id !== id)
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
      const since = (await this.wordTestSince()) ?? ''
      const passedDay = (d: number) => (db.sessions ?? []).some((s) => s.student_id === sid && s.mode === 'test' && s.day === d && (s.created_at ?? '') >= since && passed(s))
      return (db.tests ?? [])
        .filter((t) => t.status === 'published' && db.enrollments.some((e) => testClassIds(t).includes(e.class_id) && e.student_id === sid && e.status === 'active'))
        .filter((t) => t.bonus_day == null || passedDay(t.bonus_day))
        .map((t) => ({ ...t, paper_photo_urls: t.paper_photos ?? [] }))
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

    async classCheckIn(cid) {
      await wait()
      const id = me().id
      if (!db.enrollments.some((e) => e.student_id === id && e.class_id === cid && e.status === 'active')) throw new Error('이 반 재원생만 수업 출석을 할 수 있어요')
      const date = kstDate()
      const days = (db.classDays ?? []).filter((d) => d.class_id === cid)
      if (days.length && !days.some((d) => d.date === date)) throw new Error('오늘은 이 반 수업 날이 아니에요')
      db.classAtt ??= []
      if (!db.classAtt.some((a) => a.student_id === id && a.class_id === cid && a.date === date)) db.classAtt.push({ student_id: id, class_id: cid, date, by_teacher: false })
      db.attendance ??= []
      if (!db.attendance.some((a) => a.student_id === id && a.date === date)) db.attendance.push({ student_id: id, date })
      commit()
      return date
    },

    async myClassAttendance() {
      const id = me().id
      return (db.classAtt ?? []).filter((a) => a.student_id === id).map((a) => ({ ...a }))
    },

    async myClassDays() {
      const id = me().id
      const cls = new Set(db.enrollments.filter((e) => e.student_id === id && e.status === 'active').map((e) => e.class_id))
      return (db.classDays ?? []).filter((d) => cls.has(d.class_id)).map((d) => ({ ...d }))
    },

    async listClassDays(cid, from, to) {
      myClass(cid)
      return (db.classDays ?? []).filter((d) => d.class_id === cid && d.date >= from && d.date <= to).map((d) => d.date).sort()
    },

    async setClassDays(cid, add, remove) {
      myClass(cid)
      db.classDays = (db.classDays ?? []).filter((d) => !(d.class_id === cid && (remove.includes(d.date) || add.includes(d.date))))
      for (const date of add) db.classDays.push({ class_id: cid, date })
      commit()
    },

    async listClassAttendance(cid, from, to) {
      myClass(cid)
      return (db.classAtt ?? []).filter((a) => a.class_id === cid && a.date >= from && a.date <= to).map((a) => ({ ...a }))
    },

    async setClassAttendance(cid, sid, date, on) {
      myClass(cid)
      db.classAtt = (db.classAtt ?? []).filter((a) => !(a.class_id === cid && a.student_id === sid && a.date === date))
      if (on) db.classAtt.push({ student_id: sid, class_id: cid, date, by_teacher: true })
      commit()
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

    async saveTimer(startedAt, seconds, source = 'timer') {
      const id = me().id
      if (!isActive(id)) return
      const sec = Math.min(86400, Math.max(1, Math.round(seconds)))
      ;(db.timer ??= []).push({ id: uuid(), student_id: id, date: kstDate(startedAt), started_at: startedAt, seconds: sec, source, created_at: now() })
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
      const id = me().id
      return (db.lessons ?? [])
        .filter((l) => l.teacher_id === id)
        .map((l) => ({
          ...l,
          assigns: (db.lessonClasses ?? []).filter((a) => a.lesson_id === l.id).map((a) => ({ ...a })),
          video_done: (db.video ?? []).filter((v) => v.lesson_id === l.id && v.completed).length,
        }))
        .sort((a, b) => (a.sort_order ?? -1) - (b.sort_order ?? -1) || b.created_at.localeCompare(a.created_at))
    },

    async assignLessons(lessonIds, classIds, lessonDate, videoDue) {
      await wait()
      for (const c of classIds) myClass(c)
      db.lessonClasses ??= []
      for (const lid of lessonIds) {
        if (!(db.lessons ?? []).some((l) => l.id === lid && l.teacher_id === me().id)) continue
        for (const c of classIds) {
          db.lessonClasses = db.lessonClasses.filter((a) => !(a.lesson_id === lid && a.class_id === c))
          db.lessonClasses.push({ lesson_id: lid, class_id: c, lesson_date: lessonDate, video_due: videoDue, added_at: now() })
        }
      }
      commit()
    },

    async updateLessonAssign(lid, cid, patch) {
      const a = (db.lessonClasses ?? []).find((x) => x.lesson_id === lid && x.class_id === cid)
      if (a) Object.assign(a, patch)
      commit()
    },

    async unassignLessons(lessonIds, cid) {
      db.lessonClasses = (db.lessonClasses ?? []).filter((a) => !(lessonIds.includes(a.lesson_id) && a.class_id === cid))
      commit()
    },

    async getLesson(lid) {
      const lesson = (db.lessons ?? []).find((l) => l.id === lid && l.teacher_id === me().id)
      if (!lesson) throw new Error('수업을 찾을 수 없어요')
      const qids = (db.lessonQuestions ?? []).filter((x) => x.lesson_id === lid).sort((a, b) => a.position - b.position).map((x) => x.question_id)
      return {
        lesson: { ...lesson, photo_urls: lesson.photos ?? [], assigns: (db.lessonClasses ?? []).filter((a) => a.lesson_id === lid).map((a) => ({ ...a })) },
        questions: qids.map((id) => (db.questions ?? []).find((q) => q.id === id)).filter((q): q is Question => !!q),
        extensions: (db.extensions ?? []).filter((x) => x.lesson_id === lid),
        video: (db.video ?? []).filter((x) => x.lesson_id === lid),
        study: (db.study ?? []).filter((x) => x.lesson_id === lid),
      }
    },

    async createLesson(l) {
      const lesson: Lesson = { id: uuid(), teacher_id: me().id, class_id: null, lesson_date: kstDate(), body: '', video_url: '', video_due: null, status: 'draft', created_at: now(), ...l }
      ;(db.lessons ??= []).push(lesson)
      commit()
      return { ...lesson }
    },

    async updateLesson(lid, patch) {
      const l = (db.lessons ?? []).find((x) => x.id === lid && x.teacher_id === me().id)
      if (!l) throw new Error('수업을 찾을 수 없어요')
      const { assigns: _a, photo_urls: _p, video_done: _v, ...rest } = patch as Partial<Lesson>
      void _a; void _p; void _v
      Object.assign(l, rest)
      commit()
    },

    async setLessonQuestions(lid, qids) {
      db.lessonQuestions = (db.lessonQuestions ?? []).filter((x) => x.lesson_id !== lid)
      qids.forEach((q, i) => db.lessonQuestions!.push({ lesson_id: lid, question_id: q, position: i + 1 }))
      commit()
    },

    async deleteLesson(lid) {
      db.lessons = (db.lessons ?? []).filter((x) => x.id !== lid)
      db.lessonClasses = (db.lessonClasses ?? []).filter((x) => x.lesson_id !== lid)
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
      const latest = new Map<string, LessonAssign>()
      for (const a of db.lessonClasses ?? []) if (cls.has(a.class_id) && (!latest.has(a.lesson_id) || a.added_at > latest.get(a.lesson_id)!.added_at)) latest.set(a.lesson_id, a)
      return (db.lessons ?? [])
        .filter((l) => latest.has(l.id))
        .map((l) => ({ ...l, class_id: latest.get(l.id)!.class_id, lesson_date: latest.get(l.id)!.lesson_date, video_due: latest.get(l.id)!.video_due }))
        .sort((a, b) => b.lesson_date.localeCompare(a.lesson_date))
        .map((l): LessonSummary => ({
          ...l,
          due: (db.extensions ?? []).find((e) => e.lesson_id === l.id && e.student_id === id)?.due ?? l.video_due,
          video: (db.video ?? []).find((v) => v.lesson_id === l.id && v.student_id === id) ?? null,
          qTotal: (db.lessonQuestions ?? []).filter((x) => x.lesson_id === l.id).length,
          qCleared: (db.study ?? []).filter((x) => x.lesson_id === l.id && x.student_id === id && x.cleared).length,
          attended: (db.classAtt ?? []).some((a) => a.student_id === id && a.class_id === l.class_id && a.date === l.lesson_date),
          photo_urls: l.photos ?? [],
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
        classAttendance: [...new Set((db.classAtt ?? []).filter((a) => a.student_id === sid).map((a) => a.date))].sort(),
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
    // ---------- 8단계: 사진 ----------
    async uploadPhoto(file) {
      // 체험판은 서버가 없어서 이 기기에만 저장해요 (앱이 미리 줄여서 보내요)
      if (file.size > 900 * 1024) throw new Error('체험판에서는 작은 사진만 올릴 수 있어요. 실제 앱에서는 큰 사진도 자동으로 줄여서 올라가요.')
      return await new Promise<string>((res, rej) => {
        const r = new FileReader()
        r.onload = () => res(String(r.result))
        r.onerror = () => rej(new Error('사진을 읽지 못했어요'))
        r.readAsDataURL(file)
      })
    },

    // ---------- 8단계: 숙제 인증 ----------
    async listHomework() {
      const mine = db.classes.filter((c) => c.teacher_id === me().id)
      return (db.homeworks ?? [])
        .filter((h) => mine.some((c) => c.id === h.class_id))
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((h): HomeworkSummary => {
          const members = new Set(db.enrollments.filter((e) => e.class_id === h.class_id && e.status === 'active').map((e) => e.student_id))
          const subs = (db.hwSubs ?? []).filter((x) => x.homework_id === h.id && members.has(x.student_id))
          return {
            ...h, class_name: mine.find((c) => c.id === h.class_id)?.name ?? '', active: members.size,
            submitted: subs.length, checked: subs.filter((x) => x.status === 'checked').length, redo: subs.filter((x) => x.status === 'redo').length,
          }
        })
    },

    async getHomework(hid) {
      const homework = (db.homeworks ?? []).find((h) => h.id === hid)
      if (!homework) throw new Error('숙제를 찾을 수 없어요')
      myClass(homework.class_id)
      const students = db.enrollments
        .filter((e) => e.class_id === homework.class_id && e.status === 'active')
        .map((e) => profile(e.student_id))
        .filter((p): p is Profile => !!p)
        .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
      const submissions = (db.hwSubs ?? []).filter((x) => x.homework_id === hid).map((x): HomeworkSubmission => ({ ...x, photo_urls: x.photos, student: profile(x.student_id) }))
      return { homework: { ...homework }, submissions, students }
    },

    async createHomework(h) {
      myClass(h.class_id)
      if (!h.title.trim()) throw new Error('숙제 제목을 입력해 주세요')
      const hw: Homework = { id: uuid(), teacher_id: me().id, created_at: now(), ...h, title: h.title.trim().slice(0, 80) }
      ;(db.homeworks ??= []).push(hw)
      changed()
      return { ...hw }
    },

    async updateHomework(hid, patch) {
      const h = (db.homeworks ?? []).find((x) => x.id === hid)
      if (!h) throw new Error('숙제를 찾을 수 없어요')
      myClass(h.class_id)
      Object.assign(h, patch)
      changed()
    },

    async deleteHomework(hid) {
      const h = (db.homeworks ?? []).find((x) => x.id === hid)
      if (h) myClass(h.class_id)
      db.homeworks = (db.homeworks ?? []).filter((x) => x.id !== hid)
      db.hwSubs = (db.hwSubs ?? []).filter((x) => x.homework_id !== hid)
      db.hwAnswers = (db.hwAnswers ?? []).filter((x) => x.homework_id !== hid)
      changed()
    },

    async reviewHomework(sid, status, comment) {
      const x = (db.hwSubs ?? []).find((r) => r.id === sid)
      const h = x && (db.homeworks ?? []).find((r) => r.id === x.homework_id)
      if (!x || !h) throw new Error('인증 기록을 찾을 수 없어요')
      myClass(h.class_id)
      Object.assign(x, { status, teacher_comment: comment.slice(0, 500), checked_at: status === 'submitted' ? null : now() })
      changed()
    },

    async myHomework() {
      const id = me().id
      const cls = db.enrollments.filter((e) => e.student_id === id && e.status === 'active').map((e) => e.class_id)
      const lessons = await this.myLessons()
      const lockInfo = (h: Homework) => {
        const l = h.lesson_id ? lessons.find((x) => x.id === h.lesson_id) : undefined
        return { lesson_title: l?.title, locked: !(db.hwSubs ?? []).some((x) => x.homework_id === h.id && x.student_id === id) && !!l && !l.attended && !!l.video_url && !l.video?.completed }
      }
      return (db.homeworks ?? [])
        .filter((h) => cls.includes(h.class_id))
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((h): MyHomework => {
          const sub = (db.hwSubs ?? []).find((x) => x.homework_id === h.id && x.student_id === id)
          return { ...h, ...lockInfo(h), class_name: db.classes.find((c) => c.id === h.class_id)?.name ?? '', submission: sub ? { ...sub, photo_urls: sub.photos } : null }
        })
    },

    async submitHomework(hid, photos, note) {
      await wait()
      const id = me().id
      const h = (db.homeworks ?? []).find((x) => x.id === hid)
      if (!h || !activeIn(id, h.class_id)) throw new Error('인증할 수 없는 숙제예요')
      if ((await this.myHomework()).find((x) => x.id === hid)?.locked) throw new Error('수업 영상을 끝까지 보면 숙제가 열려요')
      if (photos.length === 0) throw new Error('사진을 한 장 이상 올려 주세요')
      if (photos.length > 6) throw new Error('사진은 6장까지 올릴 수 있어요')
      db.hwSubs ??= []
      const cur = db.hwSubs.find((x) => x.homework_id === hid && x.student_id === id)
      const patch = { photos, note: note.slice(0, 500), status: 'submitted' as const, submitted_at: now(), checked_at: null }
      if (cur) Object.assign(cur, patch)
      else db.hwSubs.push({ id: uuid(), homework_id: hid, student_id: id, teacher_comment: '', ...patch })
      try {
        changed()
      } catch {
        throw new Error('이 기기 저장 공간이 꽉 찼어요. 위쪽 ‘처음 상태로’를 누르고 다시 해 보세요.')
      }
    },

    // ---------- 15단계: 숙제 답지 ----------
    async uploadAnswerFile(file, name) {
      if (me().role !== 'teacher') throw new Error('선생님만 답지를 올릴 수 있어요')
      if (file.size > 900 * 1024) throw new Error('체험판에서는 작은 파일만 올릴 수 있어요. 실제 앱에서는 20MB까지 올라가요.')
      const path = await new Promise<string>((res, rej) => {
        const r = new FileReader()
        r.onload = () => res(String(r.result))
        r.onerror = () => rej(new Error('파일을 읽지 못했어요'))
        r.readAsDataURL(file)
      })
      return { path, name: name.slice(0, 120), kind: file.type === 'application/pdf' ? 'pdf' : 'image' }
    },

    async getHomeworkAnswer(hid) {
      const h = (db.homeworks ?? []).find((x) => x.id === hid)
      if (!h) return null
      const u = me()
      const teacher = u.role === 'teacher' && db.classes.some((c) => c.id === h.class_id && c.teacher_id === u.id)
      const unlocked = activeIn(u.id, h.class_id) && (db.hwSubs ?? []).some((x) => x.homework_id === hid && x.student_id === u.id)
      if (!teacher && !unlocked) return null
      const a = (db.hwAnswers ?? []).find((x) => x.homework_id === hid)
      return a ? { ...a, files: a.files.map((f) => ({ ...f, url: f.path })) } : null
    },

    async saveHomeworkAnswer(hid, files, text) {
      const h = (db.homeworks ?? []).find((x) => x.id === hid)
      if (!h) throw new Error('숙제를 찾을 수 없어요')
      myClass(h.class_id)
      db.hwAnswers = (db.hwAnswers ?? []).filter((x) => x.homework_id !== hid)
      const clean = files.map(({ path, name, kind }) => ({ path, name, kind }))
      h.has_answer = clean.length > 0 || !!text.trim()
      if (h.has_answer) db.hwAnswers.push({ homework_id: hid, files: clean, answer_text: text.trim().slice(0, 4000), updated_at: now() })
      try {
        changed()
      } catch {
        throw new Error('이 기기 저장 공간이 꽉 찼어요. 위쪽 ‘처음 상태로’를 누르고 다시 해 보세요.')
      }
    },

    // ---------- 19단계: 수업 중 시험지 (단어 / 퀴즈) ----------
    async myClassSheets(cid, date) {
      await wait()
      const id = me().id
      const sheets = (db.classSheets ?? []).filter((x) => x.class_id === cid && x.date === date && x.student_id === id)
        .map((x): ClassSheet => ({ ...x, photo_urls: x.photos, graded_urls: x.graded_photos }))
      const keys = activeIn(id, cid) ? (db.classSheetKeys ?? []).filter((k) => k.class_id === cid && k.date === date && (k.files.length > 0 || !!k.answer_text.trim())).map((k) => k.kind).sort() : []
      return { sheets, keys }
    },

    async submitClassSheet(cid, date, kind, photos) {
      await wait()
      const id = me().id
      if (!activeIn(id, cid)) throw new Error('이 반 재원생만 시험지를 낼 수 있어요')
      const today = kstDate()
      if (date > today || date < addDays(today, -30)) throw new Error('이 날짜의 시험지는 낼 수 없어요')
      if (!photos.length) throw new Error('사진을 한 장 이상 올려 주세요')
      if (photos.length > 6) throw new Error('사진은 6장까지 올릴 수 있어요')
      db.classSheets ??= []
      const cur = db.classSheets.find((x) => x.class_id === cid && x.date === date && x.kind === kind && x.student_id === id)
      if (cur) Object.assign(cur, { photos, submitted_at: now() })
      else db.classSheets.push({ id: uuid(), class_id: cid, date, kind, student_id: id, photos, graded_photos: [], score: null, passed: null, submitted_at: now(), graded_at: null })
      try {
        commit()
      } catch {
        throw new Error('이 기기 저장 공간이 꽉 찼어요. 위쪽 ‘처음 상태로’를 누르고 다시 해 보세요.')
      }
    },

    async gradeClassSheet(cid, date, kind, photos, score, passed) {
      await wait()
      const id = me().id
      if (!activeIn(id, cid)) throw new Error('이 반 재원생만 시험지를 낼 수 있어요')
      if (!photos.length) throw new Error('채점한 시험지 사진을 한 장 이상 올려 주세요')
      if (photos.length > 6) throw new Error('사진은 6장까지 올릴 수 있어요')
      if (kind === 'word' && (score == null || score < 0 || score > 60)) throw new Error('맞은 개수를 0~60 사이로 적어 주세요')
      if (kind === 'quiz' && passed == null) throw new Error('통과 / 불통과를 골라 주세요')
      const cur = (db.classSheets ?? []).find((x) => x.class_id === cid && x.date === date && x.kind === kind && x.student_id === id)
      if (!cur) throw new Error('먼저 푼 시험지 사진을 올려 주세요')
      Object.assign(cur, { graded_photos: photos, score: kind === 'word' ? score : null, passed: kind === 'quiz' ? passed : null, graded_at: now() })
      try {
        commit()
      } catch {
        throw new Error('이 기기 저장 공간이 꽉 찼어요. 위쪽 ‘처음 상태로’를 누르고 다시 해 보세요.')
      }
    },

    async getClassSheetKey(cid, date, kind) {
      const u = me()
      const teacher = u.role === 'teacher' && db.classes.some((c) => c.id === cid && c.teacher_id === u.id)
      const unlocked = activeIn(u.id, cid) && (db.classSheets ?? []).some((x) => x.class_id === cid && x.date === date && x.kind === kind && x.student_id === u.id)
      if (!teacher && !unlocked) return null
      const k = (db.classSheetKeys ?? []).find((x) => x.class_id === cid && x.date === date && x.kind === kind)
      return k ? { ...k, files: k.files.map((f) => ({ ...f, url: f.path })) } : null
    },

    async listClassSheets(cid, date) {
      myClass(cid)
      return (db.classSheets ?? []).filter((x) => x.class_id === cid && x.date === date).map((x): ClassSheet => ({ ...x, photo_urls: x.photos, graded_urls: x.graded_photos }))
    },

    async saveClassSheetKey(cid, date, kind, files, text) {
      myClass(cid)
      db.classSheetKeys = (db.classSheetKeys ?? []).filter((x) => !(x.class_id === cid && x.date === date && x.kind === kind))
      const clean = files.map(({ path, name, kind: k }) => ({ path, name, kind: k }))
      if (clean.length || text.trim()) db.classSheetKeys.push({ class_id: cid, date, kind, files: clean, answer_text: text.trim().slice(0, 4000), updated_at: now() })
      try {
        changed()
      } catch {
        throw new Error('이 기기 저장 공간이 꽉 찼어요. 위쪽 ‘처음 상태로’를 누르고 다시 해 보세요.')
      }
    },

    subscribeClassSheets(cid, onChange) {
      // 체험판: 같은 기기의 다른 탭(학생 화면)에서 낸 시험지를 바로 가져와요
      void cid
      const onStorage = (e: StorageEvent) => {
        if (e.key !== KEY || !e.newValue) return
        try {
          const fresh = JSON.parse(e.newValue) as DB
          db.classSheets = fresh.classSheets
          db.classSheetKeys = fresh.classSheetKeys
          onChange()
        } catch { /* 무시 */ }
      }
      window.addEventListener('storage', onStorage)
      const t = window.setInterval(onChange, 3000)
      return () => {
        window.removeEventListener('storage', onStorage)
        window.clearInterval(t)
      }
    },

    // ---------- 8단계: 1:1 채팅 ----------
    async chatThreads() {
      const u = me()
      const teacher = u.role === 'teacher'
      const people = new Map<string, { classes: string[]; active: boolean }>()
      if (teacher) {
        for (const e of db.enrollments) {
          const c = db.classes.find((x) => x.id === e.class_id)
          if (!c || c.teacher_id !== u.id || e.status === 'pending' || e.status === 'rejected') continue
          const cur = people.get(e.student_id) ?? { classes: [], active: false }
          if (e.status === 'active') { cur.active = true; cur.classes.push(c.name) }
          people.set(e.student_id, cur)
        }
      } else {
        for (const e of db.enrollments.filter((x) => x.student_id === u.id && (x.status === 'active' || x.status === 'withdrawn'))) {
          const c = db.classes.find((x) => x.id === e.class_id)
          if (!c) continue
          const cur = people.get(c.teacher_id) ?? { classes: [], active: false }
          if (e.status === 'active') { cur.active = true; cur.classes.push(c.name) }
          people.set(c.teacher_id, cur)
        }
      }
      const out: ChatThread[] = []
      for (const [pid, v] of people) {
        const partner = profile(pid)
        if (!partner) continue
        const p = teacher ? { t: u.id, s: pid } : { t: pid, s: u.id }
        const msgs = (db.chat ?? []).filter((m) => m.teacher_id === p.t && m.student_id === p.s)
        const last = msgs.reduce<(typeof msgs)[number] | null>((a, m) => (!a || m.created_at > a.created_at ? m : a), null)
        if (!v.active && !last) continue
        out.push({ partner, class_names: v.classes, last: last ? { ...last, photo_url: null } : null, unread: unreadFor(p.t, p.s), active: v.active })
      }
      return out.sort((a, b) => (b.last?.created_at ?? '').localeCompare(a.last?.created_at ?? '') || a.partner.name.localeCompare(b.partner.name, 'ko'))
    },

    async chatRoom(partnerId) {
      const p = pairOf(partnerId)
      const msgs = (db.chat ?? []).filter((m) => m.teacher_id === p.teacher_id && m.student_id === p.student_id).sort((a, b) => a.created_at.localeCompare(b.created_at))
      const other = (db.chatReads ?? []).find((r) => r.teacher_id === p.teacher_id && r.student_id === p.student_id && r.user_id !== me().id)
      return { messages: msgs.map((m) => ({ ...m, reactions: [...m.reactions], photo_url: m.photo })), partner_read_at: other?.last_read_at ?? null }
    },

    async sendChat(partnerId, m) {
      const p = pairOf(partnerId)
      if (!pairActive(p.teacher_id, p.student_id)) throw new Error('지금은 이 대화방에 보낼 수 없어요. (같은 반 재원생과만 대화할 수 있어요)')
      const body = m.body.trim().slice(0, 2000)
      if (!body && !m.photo) return
      ;(db.chat ??= []).push({ id: uuid(), ...p, sender_id: me().id, body, photo: m.photo ?? null, reply_to: m.reply_to ?? null, deleted: false, created_at: now(), reactions: [] })
      try {
        changed()
      } catch {
        db.chat.pop()
        throw new Error('이 기기 저장 공간이 꽉 찼어요. 사진을 줄이거나 ‘처음 상태로’를 눌러 주세요.')
      }
    },

    async reactChat(mid, emoji) {
      const m = (db.chat ?? []).find((x) => x.id === mid)
      if (!m || m.deleted) throw new Error('메시지를 찾을 수 없어요')
      const id = me().id
      if (m.teacher_id !== id && m.student_id !== id) throw new Error('내 대화가 아니에요')
      m.reactions = m.reactions.filter((r) => r.user_id !== id)
      if (emoji) m.reactions.push({ user_id: id, emoji: emoji as Reaction })
      changed()
    },

    async deleteChat(mid) {
      const m = (db.chat ?? []).find((x) => x.id === mid)
      if (!m || m.sender_id !== me().id) throw new Error('내가 보낸 메시지만 지울 수 있어요')
      Object.assign(m, { deleted: true, body: '', photo: null, reactions: [] })
      changed()
    },

    async markChatRead(partnerId) {
      const p = pairOf(partnerId)
      db.chatReads ??= []
      const id = me().id
      const r = db.chatReads.find((x) => x.teacher_id === p.teacher_id && x.student_id === p.student_id && x.user_id === id)
      if (r) r.last_read_at = now()
      else db.chatReads.push({ ...p, user_id: id, last_read_at: now() })
      commit()
    },

    async listPhrases() {
      return db.phrases?.[me().id] ?? null
    },

    async savePhrases(list) {
      db.phrases ??= {}
      db.phrases[me().id] = list.map((x) => x.trim().slice(0, 500)).filter(Boolean).slice(0, 50)
      commit()
    },

    async chatUnread() {
      const id = me().id
      const pairs = new Set((db.chat ?? []).filter((m) => m.teacher_id === id || m.student_id === id).map((m) => `${m.teacher_id}|${m.student_id}`))
      let n = 0
      for (const k of pairs) {
        const [t, sid] = k.split('|')
        n += unreadFor(t, sid)
      }
      return n
    },

    // ---------- 8단계: 반 공지 ----------
    async listAnnouncements() {
      const u = me()
      const list = (db.announcements ?? []).slice().sort((a, b) => b.created_at.localeCompare(a.created_at))
      const cname = (cid: string) => db.classes.find((c) => c.id === cid)?.name ?? ''
      if (u.role === 'teacher') {
        const mine = new Set(db.classes.filter((c) => c.teacher_id === u.id).map((c) => c.id))
        return list.filter((a) => mine.has(a.class_id)).map((a): Announcement => {
          const members = db.enrollments.filter((e) => e.class_id === a.class_id && e.status === 'active').map((e) => e.student_id)
          const readers = members.filter((sid) => (db.annReads ?? []).some((r) => r.announcement_id === a.id && r.student_id === sid))
          return { ...a, photo_url: a.photo, class_name: cname(a.class_id), read_count: readers.length, total: members.length, readers: readers.map((sid) => profile(sid)?.name ?? '') }
        })
      }
      return list
        .filter((a) => activeIn(u.id, a.class_id))
        .map((a): Announcement => ({ ...a, photo_url: a.photo, class_name: cname(a.class_id), read: (db.annReads ?? []).some((r) => r.announcement_id === a.id && r.student_id === u.id) }))
    },

    async createAnnouncement(classIds, body, photo, pinned) {
      if (classIds.length === 0) throw new Error('보낼 반을 골라 주세요')
      if (!body.trim()) throw new Error('공지 내용을 입력해 주세요')
      for (const c of classIds) myClass(c)
      for (const c of classIds) (db.announcements ??= []).push({ id: uuid(), class_id: c, teacher_id: me().id, body: body.trim().slice(0, 2000), photo, pinned, created_at: now() })
      changed()
      return classIds.length
    },

    async updateAnnouncement(aid, patch) {
      const a = (db.announcements ?? []).find((x) => x.id === aid)
      if (!a) throw new Error('공지를 찾을 수 없어요')
      myClass(a.class_id)
      Object.assign(a, patch)
      changed()
    },

    async deleteAnnouncement(aid) {
      const a = (db.announcements ?? []).find((x) => x.id === aid)
      if (a) myClass(a.class_id)
      db.announcements = (db.announcements ?? []).filter((x) => x.id !== aid)
      db.annReads = (db.annReads ?? []).filter((x) => x.announcement_id !== aid)
      changed()
    },

    async markAnnouncementsRead(ids) {
      const id = me().id
      if (me().role !== 'student') return
      db.annReads ??= []
      for (const a of ids) if (!db.annReads.some((r) => r.announcement_id === a && r.student_id === id)) db.annReads.push({ announcement_id: a, student_id: id })
      commit()
    },

    // ---------- 16단계 ----------
    async listWordSchedule(cid, from, to) {
      return (db.wordSchedule ?? []).filter((r) => r.class_id === cid && r.date >= from && r.date <= to).sort((a, b) => a.date.localeCompare(b.date))
    },

    async setWordSchedule(classIds, rows) {
      for (const c of classIds) {
        myClass(c)
        for (const r of rows) {
          db.wordSchedule = (db.wordSchedule ?? []).filter((x) => !(x.class_id === c && x.date === r.date))
          if (r.day != null) db.wordSchedule.push({ class_id: c, date: r.date, day: r.day })
        }
      }
      commit()
    },

    async myWordSchedule() {
      const id = me().id
      const cls = db.enrollments.filter((e) => e.student_id === id && e.status === 'active').map((e) => e.class_id)
      return (db.wordSchedule ?? []).filter((r) => cls.includes(r.class_id)).sort((a, b) => a.date.localeCompare(b.date))
    },

    async wordTestSince() {
      const id = me().id
      const cls = db.enrollments.filter((e) => e.student_id === id && e.status === 'active').map((e) => e.class_id)
      const r = (db.termResets ?? []).filter((x) => cls.includes(x.class_id) && !x.restored_at).map((x) => x.created_at).sort().pop()
      return r ?? null
    },

    async classWordSessions(cid, from) {
      myClass(cid)
      const ids = new Set(db.enrollments.filter((e) => e.class_id === cid && e.status === 'active').map((e) => e.student_id))
      return (db.sessions ?? [])
        .filter((s) => s.mode === 'test' && s.day > 0 && ids.has(s.student_id ?? '') && (s.created_at ?? '') >= from)
        .map((s) => ({ ...s, student_id: s.student_id!, created_at: s.created_at! }))
    },

    async listNotifications() {
      const id = me().id
      return (db.notifications ?? []).filter((n) => n.teacher_id === id).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 100)
    },

    async markNotificationsRead() {
      const id = me().id
      for (const n of db.notifications ?? []) if (n.teacher_id === id && !n.read_at) n.read_at = now()
      changed()
    },

    subscribe(onChange) {
      listeners.add(onChange)
      // 같은 기기의 다른 탭(예: 선생님 탭 ↔ 학생 탭)에서 바꾼 것도 반영
      const onStorage = (e: StorageEvent) => {
        if (e.key !== KEY || !e.newValue) return
        try {
          const fresh = JSON.parse(e.newValue) as DB
          Object.assign(db, fresh)
          onChange()
        } catch {
          /* 무시 */
        }
      }
      window.addEventListener('storage', onStorage)
      return () => {
        listeners.delete(onChange)
        window.removeEventListener('storage', onStorage)
      }
    },
  }
}
