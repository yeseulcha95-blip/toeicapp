export type Role = 'student' | 'teacher'
export type Accent = 'us' | 'uk' | 'au'

export interface Profile {
  id: string
  username: string
  name: string
  phone: string
  role: Role
  accent: Accent
  nickname?: string
}

export interface ClassRow {
  id: string
  teacher_id: string
  name: string
  schedule: string
  invite_code: string
  created_at: string
  sort_order?: number | null
}

export type EnrollStatus = 'pending' | 'active' | 'rejected' | 'withdrawn'

export interface Enrollment {
  id: string
  class_id: string
  student_id: string
  status: EnrollStatus
  requested_at: string
  joined_at: string | null
  left_at: string | null
  student?: Profile
  class?: ClassRow
}

export interface Preadd {
  id: string
  class_id: string
  name: string
  phone: string
  created_at: string
}

export interface Word {
  id: number
  day: number
  no: number
  word: string
  pos: string
  meaning: string
  pos2: string
  meaning2: string
  example: string
  example_ko: string
}

export interface Progress {
  word_id: number
  status: 'known' | 'unknown' | null
  starred: boolean
  in_wrong_note: boolean
}

export interface StudySession {
  id?: string
  student_id?: string
  day: number
  mode: 'recall' | 'test'
  score: number
  total: number
  wrong_word_ids: number[]
  wrong_count: number
  seconds: number
  created_at?: string
}

export interface StudentStats {
  known: number
  wrongNote: number
  lastTest: StudySession | null
  testCount: number
  recallCount: number
  lastStudyAt: string | null
}

export type QKind = 'meaning' | 'vocab' | 'pos' | 'lc1' | 'lc2' | 'lc3' | 'lc4'

/** LC 문제의 음원·사진 (Part 1~4) */
export interface LcMedia {
  set_id?: string | null
  set_pos?: number | null
  audio_url?: string | null
  image_url?: string | null
  /** 음원이 없을 때 브라우저 음성으로 읽을 글 */
  tts?: string | null
}

export interface Question {
  id: string
  owner_id: string | null
  day: number | null
  word_id: number | null
  kind: QKind
  prompt: string
  choices: string[]
  answer: number
  explanation: string
  reviewed: boolean
  difficulty: number | null
  source: string
  created_at: string
  // LC (Part 1~4)
  set_id?: string | null
  set_pos?: number | null
  audio_url?: string | null
  image_url?: string | null
  script?: string
  script_ko?: string
}

export type NewQuestion = Omit<Question, 'id' | 'owner_id' | 'created_at'>

export interface Test {
  id: string
  sort_order?: number | null
  teacher_id: string
  class_id: string | null
  title: string
  per_question_sec: number
  shuffle: boolean
  start_at: string | null
  end_at: string | null
  max_attempts: number
  reveal: 'after_submit' | 'after_end' | 'never'
  status: 'draft' | 'published'
  created_at: string
  /** 배정된 반들 (선생님 목록에서만) */
  class_ids?: string[]
  /** 들어 있는 폴더들 (선생님 목록에서만) */
  folder_ids?: string[]
  /** 문항 수 (선생님 목록에서만) */
  q_count?: number
  /** 16단계: 단어 보너스 세션이면 Day 번호 (그 Day 단어 테스트를 통과해야 열려요) */
  bonus_day?: number | null
  /** 16단계: 종이로 나눠 준 지문(Part 7 등)의 해설 글·사진 */
  paper_note?: string
  paper_photos?: string[]
  /** 화면에 띄울 해설 사진 주소 */
  paper_photo_urls?: string[]
}

export interface TestFolder {
  id: string
  name: string
  created_at: string
}

export interface Attempt {
  id: string
  test_id: string
  student_id: string
  answers: Record<string, number>
  score: number
  total: number
  seconds: number
  submitted_at: string
  student?: Profile
}

export interface StudentQuestion extends LcMedia {
  question_id: string
  pos: number
  kind: QKind
  prompt: string
  choices: string[]
}

export interface ReviewItem extends StudentQuestion {
  answer: number
  explanation: string
  my_choice: number
  script?: string
  script_ko?: string
}

// 4단계: 출석·플래너·타이머·리포트
export interface PlannerItem {
  id: string
  student_id: string
  date: string // YYYY-MM-DD (한국 시간)
  text: string
  done: boolean
  created_at: string
}

export interface TimerLog {
  id: string
  student_id: string
  date: string
  started_at: string
  seconds: number
  /** 'timer' = 공부 타이머로 기록, 'auto' = 앱에서 공부하는 동안 자동 기록 (migration-17 전 기록은 없음 = 타이머) */
  source?: 'timer' | 'auto'
  created_at: string
}

export interface Presence {
  student_id: string
  name: string
  started_at: string
  me: boolean
}

export interface ClassSeat {
  seat: number
  label: string // 친구가 정한 별명, 없으면 이름 가운데를 가림(박*민). 나는 '나'
  studying: boolean
  started_at: string | null
  today_seconds: number
  me: boolean
}

/** 반별 수업 날짜 */
export interface ClassDay {
  class_id: string
  date: string
}

/** 수업 출석 (수업에 와서 누른 버튼, 또는 선생님이 직접 찍음) */
export interface ClassAttendance {
  student_id: string
  class_id: string
  date: string
  by_teacher: boolean
}

export interface StudentReport {
  student: Profile
  /** 앱 출석 */
  attendance: string[]
  /** 수업 출석 날짜 */
  classAttendance?: string[]
  timer: TimerLog[]
  sessions: StudySession[]
  attempts: (Attempt & { test_title: string })[]
  planner: PlannerItem[]
  progress: { known: number; unknown: number; starred: number; wrongNote: number; knownByDay: Record<number, number> }
  archives: TermArchive[]
}

// 6단계: 새 달 시작 (단어 학습 상태 초기화)
export interface TermReset {
  id: string
  class_id: string
  label: string
  student_count: number
  restored_at: string | null
  created_at: string
}

/** 초기화 직전 한 학생의 단어 학습 상태 요약 */
export interface TermArchive {
  reset_id: string
  student_id: string
  known: number
  unknown: number
  starred: number
  wrong_note: number
  label: string
  created_at: string
  restored_at: string | null
}

// 5단계: 수업 복습
/** 수업 복습을 반에 적용한 기록 (반마다 날짜·마감이 달라요) */
export interface LessonAssign {
  lesson_id: string
  class_id: string
  lesson_date: string
  video_due: string | null
  added_at: string
}

export interface Lesson {
  id: string
  /** 선생님 목록용: 영상 시청 완료한 학생 수 */
  video_done?: number
  sort_order?: number | null
  /** 예전 방식(수업 하나에 반 하나)의 반. 새로 만든 수업은 비어 있어요 */
  class_id: string | null
  teacher_id: string
  lesson_date: string
  title: string
  body: string
  video_url: string
  video_due: string | null
  status: 'draft' | 'published'
  created_at: string
  /** 선생님 화면: 적용된 반들 */
  assigns?: LessonAssign[]
  /** 16단계: lesson = 수업 복습, study = 스터디 세션(가로 풀기 해설) */
  kind?: 'lesson' | 'study'
  /** 16단계: 해설 사진 (저장소 경로) */
  photos?: string[]
  photo_urls?: string[]
}

export interface VideoProgress {
  lesson_id: string
  student_id: string
  watched_seconds: number
  duration: number
  last_pos: number
  completed: boolean
  completed_at: string | null
  updated_at: string
}

export interface StudyProgressRow {
  lesson_id: string
  student_id: string
  question_id: string
  streak: number
  tries: number
  wrong: number
  cleared: boolean
  miss?: number
}

export interface LessonExtension {
  lesson_id: string
  student_id: string
  due: string
}

export interface LessonSummary extends Lesson {
  due: string | null // 연장 반영한 내 마감
  video: VideoProgress | null
  qTotal: number
  qCleared: number
  /** 16단계: 이 수업 날 수업 출석했는지 (출석하면 영상은 선택, 복습숙제가 바로 열려요) */
  attended?: boolean
}

export interface StudyItem extends LcMedia {
  question_id: string
  pos: number
  kind: QKind
  prompt: string
  choices: string[]
  streak: number
  tries: number
  cleared: boolean
  miss?: number
}

export interface StudyAnswer {
  correct: boolean
  /** LC에서 틀렸을 때는 -1 (정답을 알려주지 않음) */
  answer: number
  explanation: string
  streak: number
  cleared: boolean
  /** LC에서 틀림: 같은 문제를 다시 풀어요 */
  retry?: boolean
  /** 1 다시 듣기 · 2 영어 스크립트 · 3 스크립트 + 한글 해석 */
  hint?: number
  script?: string | null
  script_ko?: string | null
  /** LC 정답 뒤 Part 1·2 보기 글 */
  choices?: string[] | null
}

// 8단계: 숙제 사진 인증 · 1:1 채팅 · 반 공지
export interface Homework {
  id: string
  class_id: string
  teacher_id: string
  title: string
  body: string
  due_at: string | null
  created_at: string
  /** 16단계: 연결된 수업 복습 (출석했거나 영상을 다 봐야 열려요) */
  lesson_id?: string | null
  /** 답지가 있는지 (15단계). 학생은 인증해야 내용을 볼 수 있어요 */
  has_answer?: boolean
}

/** 15단계: 숙제 답지 파일 */
export interface AnswerFile {
  /** 저장소 경로 (체험 모드에서는 파일 데이터) */
  path: string
  name: string
  kind: 'image' | 'pdf'
  /** 화면에 띄울 주소 */
  url?: string
}

/** 15단계: 숙제 답지 — 학생은 인증한 뒤에만 받을 수 있어요 */
export interface HomeworkAnswer {
  homework_id: string
  files: AnswerFile[]
  answer_text: string
  updated_at: string
}

export type HwStatus = 'submitted' | 'checked' | 'redo'

/** 19단계: 수업 중에 내는 시험지 (단어 / 퀴즈) */
export type SheetKind = 'word' | 'quiz'

/** 학생이 낸 수업 시험지: ① 푼 시험지 사진 → 답지 열림 → ② 채점한 사진 + 점수(단어) / 통과(퀴즈) */
export interface ClassSheet {
  id: string
  class_id: string
  date: string
  kind: SheetKind
  student_id: string
  photos: string[]
  photo_urls: string[]
  graded_photos: string[]
  graded_urls: string[]
  /** 단어: 60개 중 맞은 개수 */
  score: number | null
  /** 퀴즈: 통과 / 불통과 */
  passed: boolean | null
  submitted_at: string
  graded_at: string | null
}

/** 선생님이 올린 수업 시험지 답지 (반 · 날짜 · 종류마다 하나) */
export interface ClassSheetKey {
  class_id: string
  date: string
  kind: SheetKind
  files: AnswerFile[]
  answer_text: string
  updated_at: string
}

export interface HomeworkSubmission {
  id: string
  homework_id: string
  student_id: string
  /** 저장소 경로 (체험 모드에서는 사진 데이터) */
  photos: string[]
  /** 화면에 띄울 사진 주소 */
  photo_urls: string[]
  note: string
  status: HwStatus
  teacher_comment: string
  submitted_at: string
  checked_at: string | null
  student?: Profile
}

export interface HomeworkSummary extends Homework {
  class_name: string
  active: number
  submitted: number
  checked: number
  redo: number
}

export interface MyHomework extends Homework {
  class_name: string
  submission: HomeworkSubmission | null
  /** 16단계: 연결된 수업 복습 제목 */
  lesson_title?: string
  /** 16단계: 결석해서 수업 영상을 아직 다 안 봄 → 잠김 */
  locked?: boolean
}

export const REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '✅'] as const
export type Reaction = (typeof REACTIONS)[number]

export interface ChatMessage {
  id: string
  teacher_id: string
  student_id: string
  sender_id: string
  body: string
  photo: string | null
  photo_url: string | null
  reply_to: string | null
  deleted: boolean
  created_at: string
  reactions: { user_id: string; emoji: Reaction }[]
}

export interface ChatThread {
  /** 대화 상대 (선생님이면 학생, 학생이면 선생님) */
  partner: Profile
  class_names: string[]
  last: ChatMessage | null
  unread: number
  /** 지금 같은 반이 아니면 보내기 막힘 */
  active: boolean
}

export interface ChatRoom {
  messages: ChatMessage[]
  /** 상대가 마지막으로 읽은 시각 (내 메시지 '읽음' 표시용) */
  partner_read_at: string | null
}

export interface Announcement {
  id: string
  class_id: string
  teacher_id: string
  body: string
  photo: string | null
  photo_url: string | null
  pinned: boolean
  created_at: string
  class_name: string
  /** 학생: 내가 읽었는지 */
  read?: boolean
  /** 선생님: 읽은 학생 수 / 재원생 수 */
  read_count?: number
  total?: number
  readers?: string[]
}

export interface ChatMessageInput {
  body: string
  photo?: string | null
  reply_to?: string | null
}

// 16단계: 단어 스케줄표 · 선생님 알림
export interface WordScheduleRow {
  class_id: string
  date: string
  day: number
}

export interface TeacherNotification {
  id: string
  student_id: string | null
  class_id: string | null
  kind: string
  body: string
  score: number | null
  passed: boolean | null
  read_at: string | null
  created_at: string
}

/** 반 화면: 학생별 단어 테스트 기록 */
export interface ClassWordSession extends StudySession {
  student_id: string
  created_at: string
}

export interface SignUpInput {
  username: string
  password: string
  name: string
  phone: string
}

export interface Api {
  mode: 'supabase' | 'demo'
  currentUser(): Promise<Profile | null>
  signUp(input: SignUpInput): Promise<Profile>
  signIn(username: string, password: string): Promise<Profile>
  signOut(): Promise<void>
  updateMe(patch: Partial<Pick<Profile, 'name' | 'phone' | 'accent' | 'nickname'>>): Promise<void>

  // 선생님
  listClasses(): Promise<ClassRow[]>
  createClass(name: string, schedule: string): Promise<ClassRow>
  /** 내 반 순서 저장 (드래그) */
  reorderClasses(ids: string[]): Promise<void>
  /** 만든 테스트·수업 복습 순서 저장 (드래그) */
  reorderTests(ids: string[]): Promise<void>
  reorderLessons(ids: string[]): Promise<void>
  updateClass(id: string, name: string, schedule: string): Promise<void>
  deleteClass(id: string): Promise<void>
  resetInviteCode(id: string): Promise<string>
  listTeacherEnrollments(): Promise<Enrollment[]>
  listPreadds(classId: string): Promise<Preadd[]>
  addStudentDirect(classId: string, name: string, phone: string): Promise<'enrolled' | 'waiting'>
  deletePreadd(id: string): Promise<void>
  decideRequest(enrollmentId: string, approve: boolean): Promise<void>
  withdraw(enrollmentId: string): Promise<void>
  reenroll(classId: string, studentId: string): Promise<void>
  studentStats(studentIds: string[]): Promise<Record<string, StudentStats>>
  /** 여러 학생을 여러 반에 한 번에 배정 → 새로 배정된 (학생, 반) 수 */
  assignStudents(studentIds: string[], classIds: string[]): Promise<number>

  // 학생
  myEnrollments(): Promise<Enrollment[]>
  requestJoin(code: string): Promise<string>
  listWords(): Promise<Word[]>
  myProgress(): Promise<Progress[]>
  saveProgress(wordId: number, patch: Partial<Omit<Progress, 'word_id'>>): Promise<void>
  saveProgressMany(rows: (Partial<Progress> & { word_id: number })[]): Promise<void>
  saveSession(s: StudySession): Promise<void>
  mySessions(): Promise<StudySession[]>

  // 3단계: 문제 은행·테스트 (선생님)
  listQuestions(): Promise<Question[]>
  insertQuestions(qs: NewQuestion[]): Promise<Question[]>
  updateQuestion(id: string, patch: Partial<NewQuestion>): Promise<void>
  /** LC 음원·사진 올리기 → 공개 주소 */
  uploadMedia(file: File): Promise<string>
  deleteQuestion(id: string): Promise<void>
  listTests(): Promise<Test[]>
  getTest(id: string): Promise<{ test: Test; questions: Question[] }>
  createTest(t: Pick<Test, 'title' | 'class_id' | 'per_question_sec' | 'shuffle'>, questionIds: string[]): Promise<Test>
  updateTest(id: string, patch: Partial<Omit<Test, 'id' | 'teacher_id' | 'created_at'>>): Promise<void>
  setTestQuestions(id: string, questionIds: string[]): Promise<void>
  deleteTest(id: string): Promise<void>
  /** 테스트를 반에 배정 (여러 개 → 여러 반). 작성 중이면 배정하면서 공개해요 */
  addTestsToClasses(testIds: string[], classIds: string[]): Promise<void>
  /** 이 테스트를 배정할 반을 통째로 정하기 */
  setTestClasses(testId: string, classIds: string[]): Promise<void>
  removeTestsFromClass(testIds: string[], classId: string): Promise<void>
  listTestFolders(): Promise<TestFolder[]>
  createTestFolder(name: string): Promise<TestFolder>
  renameTestFolder(id: string, name: string): Promise<void>
  deleteTestFolder(id: string): Promise<void>
  addTestsToFolder(testIds: string[], folderId: string): Promise<void>
  removeTestsFromFolder(testIds: string[], folderId: string): Promise<void>
  testAttempts(testId: string): Promise<Attempt[]>

  // 3단계: 학생
  myTests(): Promise<Test[]>
  myAttempts(): Promise<Attempt[]>
  startTest(id: string): Promise<StudentQuestion[]>
  submitTest(id: string, answers: Record<string, number>, seconds: number): Promise<{ score: number; total: number }>
  reviewTest(id: string): Promise<ReviewItem[]>

  // 4단계: 학생
  /** 앱 출석 (앱에 들어오면 자동) */
  checkIn(): Promise<string>
  myAttendance(): Promise<string[]>
  /** 수업 출석 버튼 */
  classCheckIn(classId: string): Promise<string>
  myClassAttendance(): Promise<ClassAttendance[]>
  /** 내 반들의 수업 날짜 */
  myClassDays(): Promise<ClassDay[]>
  // 선생님: 수업 날짜·수업 출석
  listClassDays(classId: string, from: string, to: string): Promise<string[]>
  setClassDays(classId: string, add: string[], remove: string[]): Promise<void>
  listClassAttendance(classId: string, from: string, to: string): Promise<ClassAttendance[]>
  setClassAttendance(classId: string, studentId: string, date: string, on: boolean): Promise<void>
  myPlanner(from: string, to: string): Promise<PlannerItem[]>
  addPlanner(date: string, text: string): Promise<PlannerItem>
  updatePlanner(id: string, patch: Partial<Pick<PlannerItem, 'text' | 'done'>>): Promise<void>
  deletePlanner(id: string): Promise<void>
  saveTimer(startedAt: string, seconds: number, source?: 'timer' | 'auto'): Promise<void>
  myTimerLogs(from: string, to: string): Promise<TimerLog[]>
  presencePing(active: boolean, startedAt?: string): Promise<void>
  studyingNow(): Promise<Presence[]>
  classRoom(): Promise<ClassSeat[]>

  // 4단계: 선생님
  studentReport(studentId: string): Promise<StudentReport>

  // 5단계: 수업 복습 (선생님)
  listLessons(): Promise<Lesson[]>
  getLesson(id: string): Promise<{ lesson: Lesson; questions: Question[]; extensions: LessonExtension[]; video: VideoProgress[]; study: StudyProgressRow[] }>
  createLesson(l: Pick<Lesson, 'title'>): Promise<Lesson>
  /** 수업 복습을 반에 적용 (학생 화면에 보여요) */
  assignLessons(lessonIds: string[], classIds: string[], lessonDate: string, videoDue: string | null): Promise<void>
  updateLessonAssign(lessonId: string, classId: string, patch: Partial<Pick<LessonAssign, 'lesson_date' | 'video_due'>>): Promise<void>
  unassignLessons(lessonIds: string[], classId: string): Promise<void>
  updateLesson(id: string, patch: Partial<Omit<Lesson, 'id' | 'teacher_id' | 'created_at'>>): Promise<void>
  setLessonQuestions(id: string, questionIds: string[]): Promise<void>
  deleteLesson(id: string): Promise<void>
  setExtension(lessonId: string, studentId: string, due: string | null): Promise<void>

  // 5단계: 학생
  myLessons(): Promise<LessonSummary[]>
  saveVideoProgress(lessonId: string, addSeconds: number, duration: number, pos: number): Promise<void>
  lessonStudy(lessonId: string): Promise<StudyItem[]>
  lessonAnswer(lessonId: string, questionId: string, choice: number): Promise<StudyAnswer>
  lessonStudyReset(lessonId: string): Promise<void>

  // 6단계: 새 달 시작
  listTermResets(classId: string): Promise<TermReset[]>
  studentArchives(studentId: string): Promise<TermArchive[]>
  resetClassWords(classId: string, label: string): Promise<number>
  restoreClassWords(resetId: string): Promise<number>
  /** 학생: 내 반에서 가장 최근의 새 달 시작 + 내 지난 기록 */
  myLatestReset(): Promise<{ reset: TermReset; archive: TermArchive | null } | null>

  // 8단계: 사진 (숙제·채팅·공지 공통) → 저장소 경로
  uploadPhoto(file: Blob): Promise<string>

  // 8단계: 숙제 인증 (선생님)
  listHomework(): Promise<HomeworkSummary[]>
  getHomework(id: string): Promise<{ homework: Homework; submissions: HomeworkSubmission[]; students: Profile[] }>
  createHomework(h: Pick<Homework, 'class_id' | 'title' | 'body' | 'due_at' | 'lesson_id'>): Promise<Homework>
  updateHomework(id: string, patch: Partial<Pick<Homework, 'title' | 'body' | 'due_at' | 'lesson_id'>>): Promise<void>
  deleteHomework(id: string): Promise<void>
  reviewHomework(submissionId: string, status: HwStatus, comment: string): Promise<void>
  // 8단계: 숙제 인증 (학생)
  myHomework(): Promise<MyHomework[]>
  submitHomework(homeworkId: string, photos: string[], note: string): Promise<void>
  /** 15단계: 답지 파일 올리기(선생님) → 경로 */
  uploadAnswerFile(file: Blob, name: string): Promise<AnswerFile>
  /** 15단계: 답지 받기. 학생이 아직 인증하지 않았으면 null */
  getHomeworkAnswer(homeworkId: string): Promise<HomeworkAnswer | null>
  /** 15단계: 답지 저장(파일·메모가 모두 비면 지워요) */
  saveHomeworkAnswer(homeworkId: string, files: AnswerFile[], answerText: string): Promise<void>

  // 19단계: 수업 중 시험지 (단어 / 퀴즈)
  /** 학생: 그날 내가 낸 시험지와, 선생님이 답지를 올린 종류 */
  myClassSheets(classId: string, date: string): Promise<{ sheets: ClassSheet[]; keys: SheetKind[] }>
  /** 학생: ① 푼 시험지 사진 올리기 (올리면 답지가 열려요) */
  submitClassSheet(classId: string, date: string, kind: SheetKind, photos: string[]): Promise<void>
  /** 학생: ② 채점한 시험지 사진 + 단어 맞은 개수 / 퀴즈 통과 여부 */
  gradeClassSheet(classId: string, date: string, kind: SheetKind, photos: string[], score: number | null, passed: boolean | null): Promise<void>
  /** 답지 받기. 학생이 아직 시험지를 안 올렸거나 답지가 없으면 null */
  getClassSheetKey(classId: string, date: string, kind: SheetKind): Promise<ClassSheetKey | null>
  /** 선생님: 그날 반 학생들이 낸 시험지 */
  listClassSheets(classId: string, date: string): Promise<ClassSheet[]>
  /** 선생님: 답지 저장 (파일·메모가 모두 비면 지워요) */
  saveClassSheetKey(classId: string, date: string, kind: SheetKind, files: AnswerFile[], answerText: string): Promise<void>
  /** 선생님: 반 학생이 시험지를 내거나 점수를 적으면 바로 부름 (실시간). 돌려주는 함수로 구독을 끊어요. */
  subscribeClassSheets(classId: string, onChange: () => void): () => void

  // 8단계: 1:1 채팅 (partnerId = 선생님이면 학생 id, 학생이면 선생님 id)
  chatThreads(): Promise<ChatThread[]>
  chatRoom(partnerId: string): Promise<ChatRoom>
  sendChat(partnerId: string, m: ChatMessageInput): Promise<void>
  reactChat(messageId: string, emoji: Reaction | null): Promise<void>
  deleteChat(messageId: string): Promise<void>
  markChatRead(partnerId: string): Promise<void>
  chatUnread(): Promise<number>
  /** 18단계: 선생님 '자주 쓰는 문구'. 저장한 적이 없으면 null (기본 문구를 보여 줘요) */
  listPhrases(): Promise<string[] | null>
  savePhrases(phrases: string[]): Promise<void>

  // 8단계: 반 공지
  listAnnouncements(): Promise<Announcement[]>
  createAnnouncement(classIds: string[], body: string, photo: string | null, pinned: boolean): Promise<number>
  updateAnnouncement(id: string, patch: { pinned?: boolean }): Promise<void>
  deleteAnnouncement(id: string): Promise<void>
  markAnnouncementsRead(ids: string[]): Promise<void>

  // 16단계: 단어 스케줄표 · 단어 테스트 · 선생님 알림
  listWordSchedule(classId: string, from: string, to: string): Promise<WordScheduleRow[]>
  /** 여러 반에 같은 스케줄 저장. day 가 null 이면 그 날짜를 비워요 */
  setWordSchedule(classIds: string[], rows: { date: string; day: number | null }[]): Promise<void>
  myWordSchedule(): Promise<WordScheduleRow[]>
  /** 단어 테스트 응시 횟수를 세기 시작하는 때 (새 달 시작) */
  wordTestSince(): Promise<string | null>
  /** 반 학생들의 단어 테스트 기록 (from 이후) */
  classWordSessions(classId: string, from: string): Promise<ClassWordSession[]>
  listNotifications(): Promise<TeacherNotification[]>
  markNotificationsRead(): Promise<void>

  /** 채팅·공지가 바뀌면 부름 (실시간). 돌려주는 함수로 구독을 끊어요. */
  subscribe(onChange: () => void): () => void
}
