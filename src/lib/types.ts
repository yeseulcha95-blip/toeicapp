export type Role = 'student' | 'teacher'
export type Accent = 'us' | 'uk' | 'au'

export interface Profile {
  id: string
  username: string
  name: string
  phone: string
  role: Role
  accent: Accent
}

export interface ClassRow {
  id: string
  teacher_id: string
  name: string
  schedule: string
  invite_code: string
  created_at: string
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
  updateMe(patch: Partial<Pick<Profile, 'name' | 'phone' | 'accent'>>): Promise<void>

  // 선생님
  listClasses(): Promise<ClassRow[]>
  createClass(name: string, schedule: string): Promise<ClassRow>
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

  // 학생
  myEnrollments(): Promise<Enrollment[]>
  requestJoin(code: string): Promise<string>
  listWords(): Promise<Word[]>
  myProgress(): Promise<Progress[]>
  saveProgress(wordId: number, patch: Partial<Omit<Progress, 'word_id'>>): Promise<void>
  saveProgressMany(rows: (Partial<Progress> & { word_id: number })[]): Promise<void>
  saveSession(s: StudySession): Promise<void>
  mySessions(): Promise<StudySession[]>
}
