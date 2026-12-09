import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Api, Attempt, ClassRow, ClassSeat, Lesson, LessonExtension, LessonSummary, StudyAnswer, StudyItem, StudyProgressRow, VideoProgress, Enrollment, PlannerItem, Preadd, Presence, Profile, Progress, Question, ReviewItem, StudentQuestion, StudentStats, StudySession, TermArchive, TermReset, Test, TimerLog, Word } from './types'
import { kstDate, usernameToEmail } from './util'

function friendly(message: string): string {
  if (/Invalid login credentials/i.test(message)) return '아이디 또는 비밀번호가 맞지 않아요.'
  if (/already registered|already exists|duplicate key.*username/i.test(message)) return '이미 사용 중인 아이디예요.'
  if (/Password should be at least/i.test(message)) return '비밀번호는 6자 이상으로 정해 주세요.'
  if (/Email not confirmed/i.test(message))
    return '이메일 인증이 켜져 있어요. Supabase 설정에서 "Confirm email"을 꺼 주세요.'
  if (/Failed to fetch|NetworkError/i.test(message)) return '인터넷 연결을 확인해 주세요.'
  return message
}

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(friendly(res.error.message))
  return res.data
}

async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const page = 1000
  const all: T[] = []
  for (let from = 0; ; from += page) {
    const rows = check(await build(from, from + page - 1)) ?? []
    all.push(...rows)
    if (rows.length < page) return all
  }
}

export function createSupabaseApi(url: string, key: string): Api {
  const sb: SupabaseClient = createClient(url, key, { auth: { persistSession: true } })
  let wordsCache: Word[] | null = null

  async function uid(): Promise<string> {
    const { data } = await sb.auth.getSession()
    const id = data.session?.user.id
    if (!id) throw new Error('다시 로그인해 주세요.')
    return id
  }

  async function loadProfile(id: string): Promise<Profile> {
    return check(await sb.from('profiles').select('*').eq('id', id).single()) as Profile
  }

  const api: Api = {
    mode: 'supabase',

    async currentUser() {
      const { data } = await sb.auth.getSession()
      if (!data.session) return null
      try {
        return await loadProfile(data.session.user.id)
      } catch {
        return null
      }
    },

    async signUp({ username, password, name, phone }) {
      const res = await sb.auth.signUp({
        email: usernameToEmail(username),
        password,
        options: { data: { username, name, phone } },
      })
      if (res.error) throw new Error(friendly(res.error.message))
      if (!res.data.session) {
        throw new Error('가입은 됐지만 바로 로그인되지 않았어요. Supabase에서 "Confirm email"을 꺼 주세요.')
      }
      return loadProfile(res.data.session.user.id)
    },

    async signIn(username, password) {
      const res = await sb.auth.signInWithPassword({ email: usernameToEmail(username), password })
      if (res.error) throw new Error(friendly(res.error.message))
      return loadProfile(res.data.user.id)
    },

    async signOut() {
      wordsCache = null
      await sb.auth.signOut()
    },

    async updateMe(patch) {
      check(await sb.from('profiles').update(patch).eq('id', await uid()))
    },

    async listClasses() {
      const id = await uid()
      return check(
        await sb.from('classes').select('*').eq('teacher_id', id).order('created_at', { ascending: true }),
      ) as ClassRow[]
    },

    async createClass(name, schedule) {
      return check(await sb.rpc('create_class', { p_name: name, p_schedule: schedule })) as ClassRow
    },

    async updateClass(id, name, schedule) {
      check(await sb.from('classes').update({ name, schedule }).eq('id', id))
    },

    async deleteClass(id) {
      check(await sb.from('classes').delete().eq('id', id))
    },

    async resetInviteCode(id) {
      return check(await sb.rpc('reset_invite_code', { p_class: id })) as string
    },

    async listTeacherEnrollments() {
      const id = await uid()
      const rows = check(
        await sb
          .from('enrollments')
          .select('*, student:profiles!enrollments_student_id_fkey(*), class:classes!inner(*)')
          .eq('class.teacher_id', id)
          .order('requested_at', { ascending: true }),
      )
      return rows as unknown as Enrollment[]
    },

    async listPreadds(classId) {
      return check(
        await sb.from('class_preadds').select('*').eq('class_id', classId).order('created_at'),
      ) as Preadd[]
    },

    async addStudentDirect(classId, name, phone) {
      return check(
        await sb.rpc('add_student_direct', { p_class: classId, p_name: name, p_phone: phone }),
      ) as 'enrolled' | 'waiting'
    },

    async deletePreadd(id) {
      check(await sb.from('class_preadds').delete().eq('id', id))
    },

    async decideRequest(enrollmentId, approve) {
      check(await sb.rpc('decide_request', { p_enrollment: enrollmentId, p_approve: approve }))
    },

    async withdraw(enrollmentId) {
      check(await sb.rpc('withdraw_student', { p_enrollment: enrollmentId }))
    },

    async reenroll(classId, studentId) {
      check(await sb.rpc('reenroll_student', { p_class: classId, p_student: studentId }))
    },

    async assignStudents(studentIds, classIds) {
      return check(await sb.rpc('assign_students', { p_students: studentIds, p_classes: classIds })) as number
    },

    async studentStats(studentIds) {
      const out: Record<string, StudentStats> = {}
      if (studentIds.length === 0) return out
      for (const id of studentIds) out[id] = { known: 0, wrongNote: 0, lastTest: null, testCount: 0, recallCount: 0, lastStudyAt: null }
      const prog = await fetchAll<{ student_id: string; status: string | null; in_wrong_note: boolean; updated_at: string }>((from, to) =>
        sb.from('card_progress').select('student_id, status, in_wrong_note, updated_at').in('student_id', studentIds).range(from, to),
      )
      for (const r of prog) {
        const o = out[r.student_id]
        if (!o) continue
        if (r.status === 'known') o.known++
        if (r.in_wrong_note) o.wrongNote++
        if (!o.lastStudyAt || r.updated_at > o.lastStudyAt) o.lastStudyAt = r.updated_at
      }
      const sessions = await fetchAll<StudySession & { student_id: string; created_at: string }>((from, to) =>
        sb.from('study_sessions').select('*').in('student_id', studentIds).order('created_at', { ascending: false }).range(from, to),
      )
      for (const r of sessions) {
        const o = out[r.student_id]
        if (!o) continue
        if (r.mode === 'test') {
          o.testCount++
          if (!o.lastTest) o.lastTest = r
        } else o.recallCount++
        if (!o.lastStudyAt || r.created_at > o.lastStudyAt) o.lastStudyAt = r.created_at
      }
      return out
    },

    async myEnrollments() {
      const id = await uid()
      return check(
        await sb
          .from('enrollments')
          .select('*, class:classes(*)')
          .eq('student_id', id)
          .order('requested_at', { ascending: false }),
      ) as unknown as Enrollment[]
    },

    async requestJoin(code) {
      return check(await sb.rpc('request_join', { p_code: code })) as string
    },

    async listWords() {
      if (wordsCache) return wordsCache
      const rows = await fetchAll<Word>((from, to) =>
        sb.from('words').select('*').order('day').order('no').range(from, to),
      )
      wordsCache = rows
      return rows
    },

    async myProgress() {
      const id = await uid()
      return fetchAll<Progress>((from, to) =>
        sb.from('card_progress').select('word_id, status, starred, in_wrong_note').eq('student_id', id).range(from, to),
      )
    },

    async saveProgress(wordId, patch) {
      const id = await uid()
      check(
        await sb
          .from('card_progress')
          .upsert({ student_id: id, word_id: wordId, ...patch, updated_at: new Date().toISOString() }),
      )
    },

    async saveProgressMany(rows) {
      if (rows.length === 0) return
      const id = await uid()
      const now = new Date().toISOString()
      check(await sb.from('card_progress').upsert(rows.map((r) => ({ ...r, student_id: id, updated_at: now }))))
    },

    async saveSession(s) {
      const id = await uid()
      check(await sb.from('study_sessions').insert({ ...s, student_id: id }))
    },

    async mySessions() {
      const id = await uid()
      return check(
        await sb.from('study_sessions').select('*').eq('student_id', id).order('created_at', { ascending: false }).limit(200),
      ) as StudySession[]
    },

    async listQuestions() {
      return fetchAll<Question>((from, to) => sb.from('questions').select('*').order('day').order('kind').order('created_at').range(from, to))
    },

    async insertQuestions(qs) {
      if (qs.length === 0) return []
      const id = await uid()
      return check(await sb.from('questions').insert(qs.map((q) => ({ ...q, owner_id: id }))).select('*')) as Question[]
    },

    async updateQuestion(qid, patch) {
      check(await sb.from('questions').update(patch).eq('id', qid))
    },

    async uploadMedia(file) {
      const id = await uid()
      const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin'
      const path = `${id}/${crypto.randomUUID()}.${ext}`
      const { error } = await sb.storage.from('lc-media').upload(path, file, { contentType: file.type || undefined, upsert: false })
      if (error) throw new Error(/bucket|not found/i.test(error.message) ? '음원 저장소가 아직 없어요. migration-8.sql 을 먼저 실행해 주세요.' : error.message)
      return sb.storage.from('lc-media').getPublicUrl(path).data.publicUrl
    },

    async deleteQuestion(qid) {
      check(await sb.from('questions').delete().eq('id', qid))
    },

    async listTests() {
      const id = await uid()
      return check(await sb.from('tests').select('*').eq('teacher_id', id).order('created_at', { ascending: false })) as Test[]
    },

    async getTest(tid) {
      const test = check(await sb.from('tests').select('*').eq('id', tid).single()) as Test
      const rows = check(
        await sb.from('test_questions').select('position, question:questions(*)').eq('test_id', tid).order('position'),
      ) as unknown as { position: number; question: Question }[]
      return { test, questions: rows.map((r) => r.question).filter(Boolean) }
    },

    async createTest(t, questionIds) {
      const id = await uid()
      const test = check(await sb.from('tests').insert({ ...t, teacher_id: id }).select('*').single()) as Test
      await api.setTestQuestions(test.id, questionIds)
      return test
    },

    async updateTest(tid, patch) {
      check(await sb.from('tests').update(patch).eq('id', tid))
    },

    async setTestQuestions(tid, questionIds) {
      check(await sb.from('test_questions').delete().eq('test_id', tid))
      if (questionIds.length === 0) return
      check(await sb.from('test_questions').insert(questionIds.map((q, i) => ({ test_id: tid, question_id: q, position: i + 1 }))))
    },

    async deleteTest(tid) {
      check(await sb.from('tests').delete().eq('id', tid))
    },

    async testAttempts(tid) {
      return check(
        await sb.from('test_attempts').select('*, student:profiles(*)').eq('test_id', tid).order('submitted_at'),
      ) as unknown as Attempt[]
    },

    async myTests() {
      return check(await sb.from('tests').select('*').eq('status', 'published').order('created_at', { ascending: false })) as Test[]
    },

    async myAttempts() {
      const id = await uid()
      return check(await sb.from('test_attempts').select('*').eq('student_id', id).order('submitted_at', { ascending: false })) as Attempt[]
    },

    async startTest(tid) {
      return check(await sb.rpc('start_test', { p_test: tid })) as StudentQuestion[]
    },

    async submitTest(tid, answers, seconds) {
      return check(await sb.rpc('submit_test', { p_test: tid, p_answers: answers, p_seconds: seconds })) as { score: number; total: number }
    },

    async reviewTest(tid) {
      return check(await sb.rpc('review_test', { p_test: tid })) as ReviewItem[]
    },
    // ---------- 4단계 ----------
    async checkIn() {
      return check(await sb.rpc('check_in')) as string
    },

    async myAttendance() {
      const id = await uid()
      const rows = check(await sb.from('attendance').select('date').eq('student_id', id).order('date')) as { date: string }[]
      return rows.map((r) => r.date)
    },

    async myPlanner(from, to) {
      const id = await uid()
      return check(await sb.from('planner_items').select('*').eq('student_id', id).gte('date', from).lte('date', to).order('created_at')) as PlannerItem[]
    },

    async addPlanner(date, text) {
      const id = await uid()
      return check(await sb.from('planner_items').insert({ student_id: id, date, text }).select().single()) as PlannerItem
    },

    async updatePlanner(pid, patch) {
      check(await sb.from('planner_items').update(patch).eq('id', pid))
    },

    async deletePlanner(pid) {
      check(await sb.from('planner_items').delete().eq('id', pid))
    },

    async saveTimer(startedAt, seconds) {
      const id = await uid()
      const sec = Math.min(86400, Math.max(1, Math.round(seconds)))
      check(await sb.from('timer_logs').insert({ student_id: id, date: kstDate(startedAt), started_at: startedAt, seconds: sec }))
    },

    async myTimerLogs(from, to) {
      const id = await uid()
      return check(await sb.from('timer_logs').select('*').eq('student_id', id).gte('date', from).lte('date', to).order('started_at')) as TimerLog[]
    },

    async presencePing(active, startedAt) {
      check(await sb.rpc('presence_ping', { p_active: active, p_started: startedAt ?? null }))
    },

    async studyingNow() {
      return check(await sb.rpc('studying_now')) as Presence[]
    },

    async classRoom() {
      return check(await sb.rpc('class_room')) as ClassSeat[]
    },

    // ---------- 5단계: 수업 복습 ----------
    async listLessons() {
      const id = await uid()
      return check(await sb.from('lessons').select('*').eq('teacher_id', id).order('lesson_date', { ascending: false }).order('created_at', { ascending: false })) as Lesson[]
    },

    async getLesson(lid) {
      const lesson = check(await sb.from('lessons').select('*').eq('id', lid).single()) as Lesson
      const rows = check(await sb.from('lesson_questions').select('position, question:questions(*)').eq('lesson_id', lid).order('position')) as unknown as { question: Question }[]
      const extensions = check(await sb.from('lesson_extensions').select('*').eq('lesson_id', lid)) as LessonExtension[]
      const video = check(await sb.from('video_progress').select('*').eq('lesson_id', lid)) as VideoProgress[]
      const study = await fetchAll<StudyProgressRow>((f, t) => sb.from('study_progress').select('*').eq('lesson_id', lid).range(f, t))
      return { lesson, questions: rows.map((r) => r.question).filter(Boolean), extensions, video, study }
    },

    async createLesson(l) {
      const id = await uid()
      return check(await sb.from('lessons').insert({ ...l, teacher_id: id }).select('*').single()) as Lesson
    },

    async updateLesson(lid, patch) {
      check(await sb.from('lessons').update(patch).eq('id', lid))
    },

    async setLessonQuestions(lid, qids) {
      check(await sb.from('lesson_questions').delete().eq('lesson_id', lid))
      if (qids.length === 0) return
      check(await sb.from('lesson_questions').insert(qids.map((q, i) => ({ lesson_id: lid, question_id: q, position: i + 1 }))))
    },

    async deleteLesson(lid) {
      check(await sb.from('lessons').delete().eq('id', lid))
    },

    async setExtension(lid, sid, due) {
      if (due) check(await sb.from('lesson_extensions').upsert({ lesson_id: lid, student_id: sid, due }))
      else check(await sb.from('lesson_extensions').delete().eq('lesson_id', lid).eq('student_id', sid))
    },

    async myLessons() {
      const id = await uid()
      const lessons = check(await sb.from('lessons').select('*').eq('status', 'published').order('lesson_date', { ascending: false })) as Lesson[]
      if (lessons.length === 0) return []
      const ids = lessons.map((l) => l.id)
      const [lq, vp, sp, ext] = await Promise.all([
        sb.from('lesson_questions').select('lesson_id').in('lesson_id', ids),
        sb.from('video_progress').select('*').eq('student_id', id).in('lesson_id', ids),
        sb.from('study_progress').select('lesson_id, cleared').eq('student_id', id).eq('cleared', true).in('lesson_id', ids),
        sb.from('lesson_extensions').select('*').eq('student_id', id).in('lesson_id', ids),
      ])
      const qRows = check(lq) as { lesson_id: string }[]
      const vRows = check(vp) as VideoProgress[]
      const sRows = check(sp) as { lesson_id: string }[]
      const eRows = check(ext) as LessonExtension[]
      return lessons.map((l): LessonSummary => ({
        ...l,
        due: eRows.find((e) => e.lesson_id === l.id)?.due ?? l.video_due,
        video: vRows.find((v) => v.lesson_id === l.id) ?? null,
        qTotal: qRows.filter((r) => r.lesson_id === l.id).length,
        qCleared: sRows.filter((r) => r.lesson_id === l.id).length,
      }))
    },

    async saveVideoProgress(lid, add, duration, pos) {
      check(await sb.rpc('save_video_progress', { p_lesson: lid, p_add: Math.round(add), p_duration: Math.round(duration), p_pos: Math.round(pos) }))
    },

    async lessonStudy(lid) {
      return check(await sb.rpc('lesson_study', { p_lesson: lid })) as StudyItem[]
    },

    async lessonAnswer(lid, qid, choice) {
      return check(await sb.rpc('lesson_answer', { p_lesson: lid, p_question: qid, p_choice: choice })) as StudyAnswer
    },

    async lessonStudyReset(lid) {
      check(await sb.rpc('lesson_study_reset', { p_lesson: lid }))
    },

    async studentReport(sid) {
      const student = check(await sb.from('profiles').select('*').eq('id', sid).single()) as Profile
      const att = check(await sb.from('attendance').select('date').eq('student_id', sid).order('date')) as { date: string }[]
      const timer = await fetchAll<TimerLog>((f, t) => sb.from('timer_logs').select('*').eq('student_id', sid).order('started_at').range(f, t))
      const sessions = await fetchAll<StudySession>((f, t) => sb.from('study_sessions').select('*').eq('student_id', sid).order('created_at').range(f, t))
      const attempts = check(await sb.from('test_attempts').select('*, test:tests(title)').eq('student_id', sid).order('submitted_at')) as (Attempt & { test: { title: string } | null })[]
      const planner = await fetchAll<PlannerItem>((f, t) => sb.from('planner_items').select('*').eq('student_id', sid).order('date').range(f, t))
      const prog = await fetchAll<{ word_id: number; status: string | null; starred: boolean; in_wrong_note: boolean }>((f, t) =>
        sb.from('card_progress').select('word_id, status, starred, in_wrong_note').eq('student_id', sid).range(f, t),
      )
      const words = await this.listWords()
      const dayOf = new Map(words.map((w) => [w.id, w.day]))
      const progress = { known: 0, unknown: 0, starred: 0, wrongNote: 0, knownByDay: {} as Record<number, number> }
      for (const r of prog) {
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
        student,
        attendance: att.map((r) => r.date),
        timer,
        sessions,
        attempts: attempts.map(({ test, ...a }) => ({ ...a, test_title: test?.title ?? '(삭제된 테스트)' })),
        planner,
        progress,
        archives: await this.studentArchives(sid),
      }
    },

    async studentArchives(sid) {
      const rows = check(
        await sb.from('term_archives').select('reset_id, student_id, known, unknown, starred, wrong_note, r:term_resets(label, created_at, restored_at)').eq('student_id', sid),
      ) as unknown as (Omit<TermArchive, 'label' | 'created_at' | 'restored_at'> & { r: { label: string; created_at: string; restored_at: string | null } | null })[]
      return rows
        .map(({ r, ...a }) => ({ ...a, label: r?.label ?? '', created_at: r?.created_at ?? '', restored_at: r?.restored_at ?? null }))
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
    },

    async listTermResets(classId) {
      return check(await sb.from('term_resets').select('id, class_id, label, student_count, restored_at, created_at').eq('class_id', classId).order('created_at', { ascending: false })) as TermReset[]
    },

    async resetClassWords(classId, label) {
      return check(await sb.rpc('reset_class_words', { p_class: classId, p_label: label })) as number
    },

    async restoreClassWords(resetId) {
      return check(await sb.rpc('restore_class_words', { p_reset: resetId })) as number
    },

    async myLatestReset() {
      const id = await uid()
      const enr = check(await sb.from('enrollments').select('class_id').eq('student_id', id).eq('status', 'active')) as { class_id: string }[]
      if (enr.length === 0) return null
      const resets = check(
        await sb.from('term_resets').select('id, class_id, label, student_count, restored_at, created_at').in('class_id', enr.map((e) => e.class_id)).is('restored_at', null).order('created_at', { ascending: false }).limit(1),
      ) as TermReset[]
      if (resets.length === 0) return null
      const arch = check(await sb.from('term_archives').select('reset_id, student_id, known, unknown, starred, wrong_note').eq('reset_id', resets[0].id).eq('student_id', id)) as TermArchive[]
      const reset = resets[0]
      return { reset, archive: arch[0] ? { ...arch[0], label: reset.label, created_at: reset.created_at, restored_at: null } : null }
    },

  }
  return api
}
