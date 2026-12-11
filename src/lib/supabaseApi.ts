import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { AnswerFile, ClassSheet, ClassSheetKey, SheetKind, HomeworkAnswer, Announcement, Api, Attempt, ChatMessage, ChatThread, Homework, HomeworkSubmission, HomeworkSummary, MyHomework, Reaction, ClassAttendance, ClassDay, ClassRow, ClassSeat, Lesson, LessonAssign, LessonExtension, LessonSummary, StudyAnswer, StudyItem, StudyProgressRow, VideoProgress, Enrollment, PlannerItem, Preadd, Presence, Profile, Progress, Question, ReviewItem, StudentQuestion, WordScheduleRow, TeacherNotification, ClassWordSession, StudentStats, StudySession, TermArchive, TermReset, Test, TestFolder, TimerLog, Word } from './types'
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


  // ---------- 8단계: 비공개 사진 → 1시간짜리 주소 (같은 사진은 50분 동안 다시 받지 않아요) ----------
  const signed = new Map<string, { url: string; exp: number }>()
  async function photoUrls(paths: (string | null | undefined)[]): Promise<Map<string, string>> {
    const want = [...new Set(paths.filter((p): p is string => !!p))]
    const need = want.filter((p) => (signed.get(p)?.exp ?? 0) <= Date.now())
    if (need.length) {
      const { data, error } = await sb.storage.from('app-photos').createSignedUrls(need, 3600)
      if (error) throw new Error(friendly(error.message))
      for (const d of data ?? []) if (d.signedUrl && d.path) signed.set(d.path, { url: d.signedUrl, exp: Date.now() + 50 * 60000 })
    }
    const out = new Map<string, string>()
    for (const p of want) {
      const u = signed.get(p)?.url
      if (u) out.set(p, u)
    }
    return out
  }

  let myRole: Profile['role'] | null = null
  async function role(): Promise<Profile['role']> {
    if (!myRole) myRole = (await loadProfile(await uid())).role
    return myRole
  }
  /** 대화방 열쇠: 선생님이면 (나, 상대), 학생이면 (상대, 나) */
  async function pair(partnerId: string) {
    const me = await uid()
    return (await role()) === 'teacher' ? { teacher_id: me, student_id: partnerId } : { teacher_id: partnerId, student_id: me }
  }
  type RawMsg = Omit<ChatMessage, 'photo_url' | 'reactions'> & { reactions: { user_id: string; emoji: Reaction }[] | null }
  async function withPhotos(rows: RawMsg[]): Promise<ChatMessage[]> {
    const urls = await photoUrls(rows.map((r) => r.photo))
    return rows.map((r) => ({ ...r, reactions: r.reactions ?? [], photo_url: r.photo ? urls.get(r.photo) ?? null : null }))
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
      myRole = null
      signed.clear()
      await sb.auth.signOut()
    },

    async updateMe(patch) {
      check(await sb.from('profiles').update(patch).eq('id', await uid()))
    },

    async listClasses() {
      const id = await uid()
      return check(
        await sb.from('classes').select('*').eq('teacher_id', id).order('sort_order', { ascending: true, nullsFirst: false }).order('created_at', { ascending: true }),
      ) as ClassRow[]
    },

    async reorderTests(ids) {
      check(await sb.rpc('reorder_tests', { p_ids: ids }))
    },

    async reorderLessons(ids) {
      check(await sb.rpc('reorder_lessons', { p_ids: ids }))
    },

    async reorderClasses(ids) {
      check(await sb.rpc('reorder_classes', { p_ids: ids }))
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
      const rows = check(
        await sb.from('tests').select('*, test_classes(class_id), test_folder_items(folder_id), test_questions(count)').eq('teacher_id', id).order('sort_order', { ascending: true, nullsFirst: true }).order('created_at', { ascending: false }),
      ) as unknown as (Test & { test_classes: { class_id: string }[] | null; test_folder_items: { folder_id: string }[] | null; test_questions: { count: number }[] | null })[]
      return rows.map(({ test_classes, test_folder_items, test_questions, ...t }) => ({
        ...t,
        class_ids: test_classes ? test_classes.map((x) => x.class_id) : t.class_id ? [t.class_id] : [],
        folder_ids: (test_folder_items ?? []).map((x) => x.folder_id),
        q_count: test_questions?.[0]?.count ?? 0,
      }))
    },

    async getTest(tid) {
      const test = check(await sb.from('tests').select('*, test_classes(class_id)').eq('id', tid).single()) as unknown as Test & { test_classes: { class_id: string }[] | null }
      const { test_classes, ...rest } = test
      const rows = check(
        await sb.from('test_questions').select('position, question:questions(*)').eq('test_id', tid).order('position'),
      ) as unknown as { position: number; question: Question }[]
      const urls = await photoUrls(rest.paper_photos ?? [])
      return { test: { ...rest, paper_photo_urls: (rest.paper_photos ?? []).map((p) => urls.get(p) ?? ''), class_ids: test_classes ? test_classes.map((x) => x.class_id) : rest.class_id ? [rest.class_id] : [] }, questions: rows.map((r) => r.question).filter(Boolean) }
    },

    async addTestsToClasses(testIds, classIds) {
      if (!testIds.length || !classIds.length) return
      check(await sb.from('test_classes').upsert(testIds.flatMap((t) => classIds.map((c) => ({ test_id: t, class_id: c }))), { onConflict: 'test_id,class_id', ignoreDuplicates: true }))
      for (const t of testIds) {
        const cur = check(await sb.from('tests').select('class_id').eq('id', t).single()) as { class_id: string | null }
        check(await sb.from('tests').update({ status: 'published', ...(cur.class_id ? {} : { class_id: classIds[0] }) }).eq('id', t))
      }
    },

    async setTestClasses(testId, classIds) {
      check(await sb.from('test_classes').delete().eq('test_id', testId))
      if (classIds.length) check(await sb.from('test_classes').insert(classIds.map((c) => ({ test_id: testId, class_id: c }))))
      check(await sb.from('tests').update({ class_id: classIds[0] ?? null }).eq('id', testId))
    },

    async removeTestsFromClass(testIds, classId) {
      check(await sb.from('test_classes').delete().in('test_id', testIds).eq('class_id', classId))
      for (const t of testIds) {
        const left = check(await sb.from('test_classes').select('class_id').eq('test_id', t)) as { class_id: string }[]
        check(await sb.from('tests').update({ class_id: left[0]?.class_id ?? null }).eq('id', t))
      }
    },

    async listTestFolders() {
      return check(await sb.from('test_folders').select('id, name, created_at').order('created_at')) as TestFolder[]
    },

    async createTestFolder(name) {
      const id = await uid()
      return check(await sb.from('test_folders').insert({ teacher_id: id, name: name.trim().slice(0, 40) }).select('id, name, created_at').single()) as TestFolder
    },

    async renameTestFolder(fid, name) {
      check(await sb.from('test_folders').update({ name: name.trim().slice(0, 40) }).eq('id', fid))
    },

    async deleteTestFolder(fid) {
      check(await sb.from('test_folders').delete().eq('id', fid))
    },

    async addTestsToFolder(testIds, folderId) {
      if (!testIds.length) return
      check(await sb.from('test_folder_items').upsert(testIds.map((t) => ({ folder_id: folderId, test_id: t })), { onConflict: 'folder_id,test_id', ignoreDuplicates: true }))
    },

    async removeTestsFromFolder(testIds, folderId) {
      check(await sb.from('test_folder_items').delete().in('test_id', testIds).eq('folder_id', folderId))
    },


    async createTest(t, questionIds) {
      const id = await uid()
      const test = check(await sb.from('tests').insert({ ...t, teacher_id: id }).select('*').single()) as Test
      await api.setTestQuestions(test.id, questionIds)
      if (t.class_id) await sb.from('test_classes').insert({ test_id: test.id, class_id: t.class_id })
      return test
    },

    async updateTest(tid, patch) {
      const { class_ids: _c, folder_ids: _f, q_count: _q, paper_photo_urls: _u, ...rest } = patch as Partial<Test>
      void _c; void _f; void _q; void _u
      check(await sb.from('tests').update(rest).eq('id', tid))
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
      const list = check(await sb.from('tests').select('*').eq('status', 'published').order('created_at', { ascending: false })) as Test[]
      const urls = await photoUrls(list.flatMap((t) => t.paper_photos ?? []))
      return list.map((t) => ({ ...t, paper_photo_urls: (t.paper_photos ?? []).map((p) => urls.get(p) ?? '') }))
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

    async classCheckIn(cid) {
      return check(await sb.rpc('class_check_in', { p_class: cid })) as string
    },

    async myClassAttendance() {
      const id = await uid()
      return check(await sb.from('class_attendance').select('student_id, class_id, date, by_teacher').eq('student_id', id).order('date')) as ClassAttendance[]
    },

    async myClassDays() {
      const id = await uid()
      const en = check(await sb.from('enrollments').select('class_id').eq('student_id', id).eq('status', 'active')) as { class_id: string }[]
      if (!en.length) return []
      return check(await sb.from('class_days').select('class_id, date').in('class_id', en.map((e) => e.class_id)).order('date')) as ClassDay[]
    },

    async listClassDays(cid, from, to) {
      const rows = check(await sb.from('class_days').select('date').eq('class_id', cid).gte('date', from).lte('date', to).order('date')) as { date: string }[]
      return rows.map((r) => r.date)
    },

    async setClassDays(cid, add, remove) {
      if (add.length) check(await sb.from('class_days').upsert(add.map((date) => ({ class_id: cid, date })), { onConflict: 'class_id,date', ignoreDuplicates: true }))
      if (remove.length) check(await sb.from('class_days').delete().eq('class_id', cid).in('date', remove))
    },

    async listClassAttendance(cid, from, to) {
      return check(await sb.from('class_attendance').select('student_id, class_id, date, by_teacher').eq('class_id', cid).gte('date', from).lte('date', to)) as ClassAttendance[]
    },

    async setClassAttendance(cid, sid, date, on) {
      if (on) check(await sb.from('class_attendance').upsert({ class_id: cid, student_id: sid, date, by_teacher: true }, { onConflict: 'student_id,class_id,date', ignoreDuplicates: true }))
      else check(await sb.from('class_attendance').delete().eq('class_id', cid).eq('student_id', sid).eq('date', date))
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

    async saveTimer(startedAt, seconds, source = 'timer') {
      const id = await uid()
      const sec = Math.min(86400, Math.max(1, Math.round(seconds)))
      const row = { student_id: id, date: kstDate(startedAt), started_at: startedAt, seconds: sec }
      if (source === 'timer') {
        check(await sb.from('timer_logs').insert(row))
        return
      }
      const res = await sb.from('timer_logs').insert({ ...row, source })
      // migration-17 을 아직 안 돌렸으면 source 칸이 없어요. 그래도 공부 시간은 남기기
      if (res.error && /source/i.test(res.error.message)) check(await sb.from('timer_logs').insert(row))
      else check(res)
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
      const rows = check(await sb.from('lessons').select('*, assigns:lesson_classes(*), video_progress(completed)').eq('teacher_id', id).order('sort_order', { ascending: true, nullsFirst: true }).order('created_at', { ascending: false })) as Lesson[]
      return (rows as (Lesson & { video_progress?: { completed: boolean }[] })[]).map(({ video_progress, ...l }) => ({
        ...l,
        assigns: l.assigns ?? [],
        video_done: (video_progress ?? []).filter((v) => v.completed).length,
      }))
    },

    async assignLessons(lessonIds, classIds, lessonDate, videoDue) {
      if (!lessonIds.length || !classIds.length) return
      check(await sb.from('lesson_classes').upsert(lessonIds.flatMap((l) => classIds.map((c) => ({ lesson_id: l, class_id: c, lesson_date: lessonDate, video_due: videoDue })))))
    },

    async updateLessonAssign(lid, cid, patch) {
      check(await sb.from('lesson_classes').update(patch).eq('lesson_id', lid).eq('class_id', cid))
    },

    async unassignLessons(lessonIds, cid) {
      check(await sb.from('lesson_classes').delete().in('lesson_id', lessonIds).eq('class_id', cid))
    },

    async getLesson(lid) {
      const lesson = check(await sb.from('lessons').select('*, assigns:lesson_classes(*)').eq('id', lid).single()) as Lesson
      const rows = check(await sb.from('lesson_questions').select('position, question:questions(*)').eq('lesson_id', lid).order('position')) as unknown as { question: Question }[]
      const extensions = check(await sb.from('lesson_extensions').select('*').eq('lesson_id', lid)) as LessonExtension[]
      const video = check(await sb.from('video_progress').select('*').eq('lesson_id', lid)) as VideoProgress[]
      const study = await fetchAll<StudyProgressRow>((f, t) => sb.from('study_progress').select('*').eq('lesson_id', lid).range(f, t))
      const purls = await photoUrls(lesson.photos ?? [])
      return { lesson: { ...lesson, photo_urls: (lesson.photos ?? []).map((p) => purls.get(p) ?? '') }, questions: rows.map((r) => r.question).filter(Boolean), extensions, video, study }
    },

    async createLesson(l) {
      const id = await uid()
      return check(await sb.from('lessons').insert({ ...l, teacher_id: id }).select('*').single()) as Lesson
    },

    async updateLesson(lid, patch) {
      const { assigns: _a, photo_urls: _p, video_done: _v, ...rest } = patch as Partial<Lesson>
      void _a; void _p; void _v
      check(await sb.from('lessons').update(rest).eq('id', lid))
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
      // 내 반에 적용된 수업만, 반마다 정한 날짜·마감으로 (여러 반이면 가장 최근 적용)
      const enr = check(await sb.from('enrollments').select('class_id').eq('student_id', id).eq('status', 'active')) as { class_id: string }[]
      if (enr.length === 0) return []
      const asg = check(await sb.from('lesson_classes').select('*').in('class_id', enr.map((e) => e.class_id))) as LessonAssign[]
      if (asg.length === 0) return []
      const latest = new Map<string, LessonAssign>()
      for (const a of asg) if (!latest.has(a.lesson_id) || a.added_at > latest.get(a.lesson_id)!.added_at) latest.set(a.lesson_id, a)
      const base = check(await sb.from('lessons').select('*').in('id', [...latest.keys()])) as Lesson[]
      const lessons = base
        .map((l) => ({ ...l, class_id: latest.get(l.id)!.class_id, lesson_date: latest.get(l.id)!.lesson_date, video_due: latest.get(l.id)!.video_due }))
        .sort((a, b) => b.lesson_date.localeCompare(a.lesson_date))
      if (lessons.length === 0) return []
      const ids = lessons.map((l) => l.id)
      const [lq, vp, sp, ext, ca] = await Promise.all([
        sb.from('lesson_questions').select('lesson_id').in('lesson_id', ids),
        sb.from('video_progress').select('*').eq('student_id', id).in('lesson_id', ids),
        sb.from('study_progress').select('lesson_id, cleared').eq('student_id', id).eq('cleared', true).in('lesson_id', ids),
        sb.from('lesson_extensions').select('*').eq('student_id', id).in('lesson_id', ids),
        sb.from('class_attendance').select('class_id, date').eq('student_id', id),
      ])
      const aRows = (ca.data ?? []) as { class_id: string; date: string }[]
      const purls = await photoUrls(lessons.flatMap((l) => l.photos ?? []))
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
        attended: aRows.some((a) => a.class_id === l.class_id && a.date === l.lesson_date),
        photo_urls: (l.photos ?? []).map((p) => purls.get(p) ?? ''),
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
      const catt = ((await sb.from('class_attendance').select('date').eq('student_id', sid).order('date')).data ?? []) as { date: string }[]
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
        classAttendance: [...new Set(catt.map((r) => r.date))],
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

    // ---------- 8단계: 사진 ----------
    async uploadPhoto(file) {
      const id = await uid()
      const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : file.type === 'image/gif' ? 'gif' : 'jpg'
      const path = `${id}/${crypto.randomUUID()}.${ext}`
      const { error } = await sb.storage.from('app-photos').upload(path, file, { contentType: file.type || 'image/jpeg', upsert: false })
      if (error) throw new Error(/bucket|not found/i.test(error.message) ? '사진 저장소가 아직 없어요. migration-10.sql 을 먼저 실행해 주세요.' : friendly(error.message))
      return path
    },

    // ---------- 8단계: 숙제 인증 ----------
    async listHomework() {
      const id = await uid()
      const [hw, classes, enr] = await Promise.all([
        sb.from('homeworks').select('*').eq('teacher_id', id).order('created_at', { ascending: false }),
        sb.from('classes').select('id, name').eq('teacher_id', id),
        sb.from('enrollments').select('class_id, student_id, class:classes!inner(teacher_id)').eq('class.teacher_id', id).eq('status', 'active'),
      ])
      const list = check(hw) as Homework[]
      const cls = check(classes) as { id: string; name: string }[]
      const act = check(enr) as unknown as { class_id: string; student_id: string }[]
      const subs = list.length
        ? await fetchAll<{ homework_id: string; student_id: string; status: string }>((f, t) => sb.from('homework_submissions').select('homework_id, student_id, status').in('homework_id', list.map((h) => h.id)).range(f, t))
        : []
      return list.map((h): HomeworkSummary => {
        const members = new Set(act.filter((e) => e.class_id === h.class_id).map((e) => e.student_id))
        const mine = subs.filter((x) => x.homework_id === h.id && members.has(x.student_id))
        return {
          ...h,
          class_name: cls.find((c) => c.id === h.class_id)?.name ?? '',
          active: members.size,
          submitted: mine.length,
          checked: mine.filter((x) => x.status === 'checked').length,
          redo: mine.filter((x) => x.status === 'redo').length,
        }
      })
    },

    async getHomework(hid) {
      const homework = check(await sb.from('homeworks').select('*').eq('id', hid).single()) as Homework
      const [subs, enr] = await Promise.all([
        sb.from('homework_submissions').select('*').eq('homework_id', hid),
        sb.from('enrollments').select('student:profiles!enrollments_student_id_fkey(*)').eq('class_id', homework.class_id).eq('status', 'active'),
      ])
      const rows = check(subs) as Omit<HomeworkSubmission, 'photo_urls'>[]
      const students = (check(enr) as unknown as { student: Profile }[]).map((e) => e.student).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, 'ko'))
      const urls = await photoUrls(rows.flatMap((r) => r.photos))
      const submissions = rows.map((r): HomeworkSubmission => ({
        ...r,
        photo_urls: r.photos.map((p) => urls.get(p) ?? ''),
        student: students.find((st) => st.id === r.student_id),
      }))
      return { homework, submissions, students }
    },

    async createHomework(h) {
      const id = await uid()
      return check(await sb.from('homeworks').insert({ ...h, teacher_id: id }).select('*').single()) as Homework
    },

    async updateHomework(hid, patch) {
      check(await sb.from('homeworks').update(patch).eq('id', hid))
    },

    async deleteHomework(hid) {
      check(await sb.from('homeworks').delete().eq('id', hid))
    },

    async reviewHomework(sid, status, comment) {
      check(await sb.rpc('review_homework', { p_submission: sid, p_status: status, p_comment: comment }))
    },

    async myHomework() {
      const id = await uid()
      const enr = check(await sb.from('enrollments').select('class_id, class:classes(name)').eq('student_id', id).eq('status', 'active')) as unknown as { class_id: string; class: { name: string } | null }[]
      if (enr.length === 0) return []
      const list = check(await sb.from('homeworks').select('*').in('class_id', enr.map((e) => e.class_id)).order('created_at', { ascending: false })) as Homework[]
      if (list.length === 0) return []
      const subs = check(await sb.from('homework_submissions').select('*').eq('student_id', id).in('homework_id', list.map((h) => h.id))) as Omit<HomeworkSubmission, 'photo_urls'>[]
      const urls = await photoUrls(subs.flatMap((r) => r.photos))
      const lessons = list.some((h) => h.lesson_id) ? await api.myLessons().catch(() => []) : []
      return list.map((h): MyHomework => {
        const sub = subs.find((x) => x.homework_id === h.id)
        const l = h.lesson_id ? lessons.find((x) => x.id === h.lesson_id) : undefined
        return {
          ...h,
          class_name: enr.find((e) => e.class_id === h.class_id)?.class?.name ?? '',
          submission: sub ? { ...sub, photo_urls: sub.photos.map((p) => urls.get(p) ?? '') } : null,
          lesson_title: l?.title,
          locked: !sub && !!l && !l.attended && !!l.video_url && !l.video?.completed,
        }
      })
    },

    async submitHomework(hid, photos, note) {
      check(await sb.rpc('submit_homework', { p_homework: hid, p_photos: photos, p_note: note }))
    },

    // ---------- 15단계: 숙제 답지 ----------
    async uploadAnswerFile(file, name) {
      const id = await uid()
      const pdf = file.type === 'application/pdf'
      const ext = pdf ? 'pdf' : file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : file.type === 'image/gif' ? 'gif' : 'jpg'
      const path = `${id}/${crypto.randomUUID()}.${ext}`
      const { error } = await sb.storage.from('answer-keys').upload(path, file, { contentType: file.type || 'image/jpeg', upsert: false })
      if (error) throw new Error(/bucket|not found/i.test(error.message) ? '답지 저장소가 아직 없어요. migration-15.sql 을 먼저 실행해 주세요.' : friendly(error.message))
      return { path, name: name.slice(0, 120), kind: pdf ? 'pdf' : 'image' }
    },

    async getHomeworkAnswer(hid) {
      const { data, error } = await sb.from('homework_answers').select('*').eq('homework_id', hid).maybeSingle()
      if (error) {
        if (/homework_answers/.test(error.message) && /exist|find|schema/i.test(error.message)) return null // 15단계 전
        throw new Error(friendly(error.message))
      }
      if (!data) return null
      const a = data as HomeworkAnswer
      const files = (a.files ?? []) as AnswerFile[]
      if (files.length) {
        const { data: urls, error: e2 } = await sb.storage.from('answer-keys').createSignedUrls(files.map((f) => f.path), 3600)
        if (e2) throw new Error(friendly(e2.message))
        const m = new Map((urls ?? []).map((u) => [u.path, u.signedUrl]))
        for (const f of files) f.url = m.get(f.path) ?? ''
      }
      return { ...a, files }
    },

    async saveHomeworkAnswer(hid, files, text) {
      const clean = files.map(({ path, name, kind }) => ({ path, name, kind }))
      if (clean.length === 0 && !text.trim()) {
        check(await sb.from('homework_answers').delete().eq('homework_id', hid))
        return
      }
      const id = await uid()
      check(await sb.from('homework_answers').upsert({ homework_id: hid, teacher_id: id, files: clean, answer_text: text.trim().slice(0, 4000), updated_at: new Date().toISOString() }))
    },

    // ---------- 19단계: 수업 중 시험지 (단어 / 퀴즈) ----------
    async myClassSheets(cid, date) {
      const id = await uid()
      const { data, error } = await sb.from('class_sheets').select('*').eq('class_id', cid).eq('date', date).eq('student_id', id)
      if (error) {
        if (/class_sheets/.test(error.message) && /exist|find|schema/i.test(error.message)) throw new Error('수업 시험지 기능이 아직 준비 중이에요. 선생님께 알려 주세요. (migration-19.sql)')
        throw new Error(friendly(error.message))
      }
      const rows = (data ?? []) as Omit<ClassSheet, 'photo_urls' | 'graded_urls'>[]
      const urls = await photoUrls(rows.flatMap((r) => [...r.photos, ...r.graded_photos]))
      const sheets = rows.map((r): ClassSheet => ({ ...r, photo_urls: r.photos.map((p) => urls.get(p) ?? ''), graded_urls: r.graded_photos.map((p) => urls.get(p) ?? '') }))
      const keys = (check(await sb.rpc('class_sheet_key_kinds', { p_class: cid, p_date: date })) ?? []) as SheetKind[]
      return { sheets, keys }
    },

    async submitClassSheet(cid, date, kind, photos) {
      check(await sb.rpc('submit_class_sheet', { p_class: cid, p_date: date, p_kind: kind, p_photos: photos }))
    },

    async gradeClassSheet(cid, date, kind, photos, score, passed) {
      check(await sb.rpc('grade_class_sheet', { p_class: cid, p_date: date, p_kind: kind, p_photos: photos, p_score: score, p_passed: passed }))
    },

    async getClassSheetKey(cid, date, kind) {
      const { data, error } = await sb.from('class_sheet_keys').select('*').eq('class_id', cid).eq('date', date).eq('kind', kind).maybeSingle()
      if (error) {
        if (/class_sheet_keys/.test(error.message) && /exist|find|schema/i.test(error.message)) return null // 19단계 전
        throw new Error(friendly(error.message))
      }
      if (!data) return null
      const a = data as ClassSheetKey
      const files = (a.files ?? []) as AnswerFile[]
      if (files.length) {
        const { data: urls, error: e2 } = await sb.storage.from('answer-keys').createSignedUrls(files.map((f) => f.path), 3600)
        if (e2) throw new Error(friendly(e2.message))
        const m = new Map((urls ?? []).map((u) => [u.path, u.signedUrl]))
        for (const f of files) f.url = m.get(f.path) ?? ''
      }
      return { ...a, files }
    },

    async listClassSheets(cid, date) {
      const { data, error } = await sb.from('class_sheets').select('*').eq('class_id', cid).eq('date', date)
      if (error) {
        if (/class_sheets/.test(error.message) && /exist|find|schema/i.test(error.message)) throw new Error('수업 시험지를 쓰려면 Supabase에서 migration-19.sql 을 먼저 실행해 주세요.')
        throw new Error(friendly(error.message))
      }
      const rows = (data ?? []) as Omit<ClassSheet, 'photo_urls' | 'graded_urls'>[]
      const urls = await photoUrls(rows.flatMap((r) => [...r.photos, ...r.graded_photos]))
      return rows.map((r): ClassSheet => ({ ...r, photo_urls: r.photos.map((p) => urls.get(p) ?? ''), graded_urls: r.graded_photos.map((p) => urls.get(p) ?? '') }))
    },

    async saveClassSheetKey(cid, date, kind, files, text) {
      const clean = files.map(({ path, name, kind: k }) => ({ path, name, kind: k }))
      if (clean.length === 0 && !text.trim()) {
        check(await sb.from('class_sheet_keys').delete().eq('class_id', cid).eq('date', date).eq('kind', kind))
        return
      }
      const id = await uid()
      check(await sb.from('class_sheet_keys').upsert({ class_id: cid, date, kind, teacher_id: id, files: clean, answer_text: text.trim().slice(0, 4000), updated_at: new Date().toISOString() }))
    },

    subscribeClassSheets(cid, onChange) {
      // 실시간 알림 + 혹시 놓친 경우를 위해 8초마다, 화면에 돌아올 때 한 번 더
      const ch = sb.channel(`sheets-${crypto.randomUUID()}`)
      ch.on('postgres_changes', { event: '*', schema: 'public', table: 'class_sheets', filter: `class_id=eq.${cid}` }, () => onChange())
      ch.subscribe()
      const t = window.setInterval(onChange, 8000)
      const vis = () => document.visibilityState === 'visible' && onChange()
      document.addEventListener('visibilitychange', vis)
      return () => {
        window.clearInterval(t)
        document.removeEventListener('visibilitychange', vis)
        sb.removeChannel(ch)
      }
    },

    // ---------- 8단계: 1:1 채팅 ----------
    async chatThreads() {
      const me = await uid()
      const teacher = (await role()) === 'teacher'
      // 대화 상대 후보: 선생님 → 내 반 학생(재원·과거), 학생 → 내 반 선생님
      type Row = { status: string; student?: Profile; class: { name: string; teacher_id: string } }
      const enr = teacher
        ? (check(await sb.from('enrollments').select('status, student:profiles!enrollments_student_id_fkey(*), class:classes!inner(name, teacher_id)').eq('class.teacher_id', me)) as unknown as Row[])
        : (check(await sb.from('enrollments').select('status, class:classes!inner(name, teacher_id)').eq('student_id', me)) as unknown as Row[])
      const people = new Map<string, { partner: Profile | null; classes: string[]; active: boolean }>()
      for (const e of enr) {
        if (e.status === 'pending' || e.status === 'rejected') continue
        const pid = teacher ? e.student?.id : e.class.teacher_id
        if (!pid) continue
        const cur = people.get(pid) ?? { partner: teacher ? e.student ?? null : null, classes: [], active: false }
        if (e.status === 'active') {
          cur.active = true
          if (!cur.classes.includes(e.class.name)) cur.classes.push(e.class.name)
        }
        people.set(pid, cur)
      }
      if (!teacher && people.size) {
        const ps = check(await sb.from('profiles').select('*').in('id', [...people.keys()])) as Profile[]
        for (const p of ps) people.get(p.id)!.partner = p
      }
      const col = teacher ? 'teacher_id' : 'student_id'
      const recent = check(await sb.from('chat_messages').select('*, reactions:chat_reactions(user_id, emoji)').eq(col, me).order('created_at', { ascending: false }).limit(500)) as RawMsg[]
      const unread = check(await sb.rpc('chat_unread')) as { partner_id: string; unread: number }[]
      const out: ChatThread[] = []
      for (const [pid, v] of people) {
        if (!v.partner) continue
        const last = recent.find((m) => (teacher ? m.student_id : m.teacher_id) === pid) ?? null
        if (!v.active && !last) continue // 지난 학생은 대화가 있을 때만
        out.push({
          partner: v.partner,
          class_names: v.classes,
          last: last ? { ...last, reactions: last.reactions ?? [], photo_url: null } : null,
          unread: unread.find((u) => u.partner_id === pid)?.unread ?? 0,
          active: v.active,
        })
      }
      return out.sort((a, b) => (b.last?.created_at ?? '').localeCompare(a.last?.created_at ?? '') || a.partner.name.localeCompare(b.partner.name, 'ko'))
    },

    async chatRoom(partnerId) {
      const p = await pair(partnerId)
      const me = await uid()
      const rows = check(
        await sb.from('chat_messages').select('*, reactions:chat_reactions(user_id, emoji)')
          .eq('teacher_id', p.teacher_id).eq('student_id', p.student_id)
          .order('created_at', { ascending: false }).limit(300),
      ) as RawMsg[]
      const reads = check(await sb.from('chat_reads').select('user_id, last_read_at').eq('teacher_id', p.teacher_id).eq('student_id', p.student_id)) as { user_id: string; last_read_at: string }[]
      return { messages: await withPhotos(rows.reverse()), partner_read_at: reads.find((r) => r.user_id !== me)?.last_read_at ?? null }
    },

    async sendChat(partnerId, m) {
      const p = await pair(partnerId)
      const { error } = await sb.from('chat_messages').insert({ ...p, sender_id: await uid(), body: m.body.trim().slice(0, 2000), photo: m.photo ?? null, reply_to: m.reply_to ?? null })
      if (error) throw new Error(/row-level security/i.test(error.message) ? '지금은 이 대화방에 보낼 수 없어요. (같은 반 재원생과만 대화할 수 있어요)' : friendly(error.message))
    },

    async reactChat(mid, emoji) {
      const me = await uid()
      if (emoji) check(await sb.from('chat_reactions').upsert({ message_id: mid, user_id: me, emoji }, { onConflict: 'message_id,user_id' }))
      else check(await sb.from('chat_reactions').delete().eq('message_id', mid).eq('user_id', me))
    },

    async deleteChat(mid) {
      check(await sb.rpc('delete_chat', { p_message: mid }))
    },

    async markChatRead(partnerId) {
      const p = await pair(partnerId)
      check(await sb.from('chat_reads').upsert({ ...p, user_id: await uid(), last_read_at: new Date().toISOString() }, { onConflict: 'teacher_id,student_id,user_id' }))
    },

    async listPhrases() {
      const r = check(await sb.from('teacher_phrases').select('phrases').eq('teacher_id', await uid()).maybeSingle()) as { phrases: string[] } | null
      return r?.phrases ?? null
    },

    async savePhrases(list) {
      const phrases = list.map((x) => x.trim().slice(0, 500)).filter(Boolean).slice(0, 50)
      check(await sb.from('teacher_phrases').upsert({ teacher_id: await uid(), phrases, updated_at: new Date().toISOString() }))
    },

    async chatUnread() {
      const rows = check(await sb.rpc('chat_unread')) as { unread: number }[]
      return rows.reduce((s2, r) => s2 + r.unread, 0)
    },

    // ---------- 8단계: 반 공지 ----------
    async listAnnouncements() {
      const me = await uid()
      const teacher = (await role()) === 'teacher'
      if (teacher) {
        const [cls, ann, enr] = await Promise.all([
          sb.from('classes').select('id, name').eq('teacher_id', me),
          sb.from('announcements').select('*').eq('teacher_id', me).order('created_at', { ascending: false }).limit(200),
          sb.from('enrollments').select('class_id, student_id, student:profiles!enrollments_student_id_fkey(name), class:classes!inner(teacher_id)').eq('class.teacher_id', me).eq('status', 'active'),
        ])
        const classes = check(cls) as { id: string; name: string }[]
        const list = check(ann) as Omit<Announcement, 'photo_url' | 'class_name'>[]
        const act = check(enr) as unknown as { class_id: string; student_id: string; student: { name: string } | null }[]
        const reads = list.length
          ? await fetchAll<{ announcement_id: string; student_id: string }>((f, t) => sb.from('announcement_reads').select('announcement_id, student_id').in('announcement_id', list.map((a) => a.id)).range(f, t))
          : []
        const urls = await photoUrls(list.map((a) => a.photo))
        return list.map((a): Announcement => {
          const members = act.filter((e) => e.class_id === a.class_id)
          const readers = members.filter((m) => reads.some((r) => r.announcement_id === a.id && r.student_id === m.student_id))
          return {
            ...a,
            photo_url: a.photo ? urls.get(a.photo) ?? null : null,
            class_name: classes.find((c) => c.id === a.class_id)?.name ?? '',
            read_count: readers.length,
            total: members.length,
            readers: readers.map((r) => r.student?.name ?? ''),
          }
        })
      }
      const enr = check(await sb.from('enrollments').select('class_id, class:classes(name)').eq('student_id', me).eq('status', 'active')) as unknown as { class_id: string; class: { name: string } | null }[]
      if (enr.length === 0) return []
      const list = check(await sb.from('announcements').select('*').in('class_id', enr.map((e) => e.class_id)).order('created_at', { ascending: false }).limit(100)) as Omit<Announcement, 'photo_url' | 'class_name'>[]
      if (list.length === 0) return []
      const reads = check(await sb.from('announcement_reads').select('announcement_id').eq('student_id', me).in('announcement_id', list.map((a) => a.id))) as { announcement_id: string }[]
      const urls = await photoUrls(list.map((a) => a.photo))
      return list.map((a): Announcement => ({
        ...a,
        photo_url: a.photo ? urls.get(a.photo) ?? null : null,
        class_name: enr.find((e) => e.class_id === a.class_id)?.class?.name ?? '',
        read: reads.some((r) => r.announcement_id === a.id),
      }))
    },

    async createAnnouncement(classIds, body, photo, pinned) {
      const me = await uid()
      check(await sb.from('announcements').insert(classIds.map((c) => ({ class_id: c, teacher_id: me, body: body.trim().slice(0, 2000), photo, pinned }))))
      return classIds.length
    },

    async updateAnnouncement(aid, patch) {
      check(await sb.from('announcements').update(patch).eq('id', aid))
    },

    async deleteAnnouncement(aid) {
      check(await sb.from('announcements').delete().eq('id', aid))
    },

    async markAnnouncementsRead(ids) {
      if (ids.length === 0) return
      const me = await uid()
      check(await sb.from('announcement_reads').upsert(ids.map((a) => ({ announcement_id: a, student_id: me })), { onConflict: 'announcement_id,student_id', ignoreDuplicates: true }))
    },

    // ---------- 16단계: 단어 스케줄표 · 단어 테스트 · 선생님 알림 ----------
    async listWordSchedule(cid, from, to) {
      return check(await sb.from('word_schedule').select('*').eq('class_id', cid).gte('date', from).lte('date', to).order('date')) as WordScheduleRow[]
    },

    async setWordSchedule(classIds, rows) {
      const put = rows.filter((r) => r.day != null)
      const del = rows.filter((r) => r.day == null).map((r) => r.date)
      for (const c of classIds) {
        if (put.length) check(await sb.from('word_schedule').upsert(put.map((r) => ({ class_id: c, date: r.date, day: r.day }))))
        if (del.length) check(await sb.from('word_schedule').delete().eq('class_id', c).in('date', del))
      }
    },

    async myWordSchedule() {
      const id = await uid()
      const enr = check(await sb.from('enrollments').select('class_id').eq('student_id', id).eq('status', 'active')) as { class_id: string }[]
      if (!enr.length) return []
      const from = `${kstDate().slice(0, 7)}-01`
      const prev = new Date(Date.parse(`${from}T00:00:00Z`) - 40 * 86400000).toISOString().slice(0, 10)
      return check(await sb.from('word_schedule').select('*').in('class_id', enr.map((e) => e.class_id)).gte('date', prev).order('date')) as WordScheduleRow[]
    },

    async wordTestSince() {
      const id = await uid()
      const v = check(await sb.rpc('word_test_since', { p_student: id })) as string | null
      return v && !v.startsWith('-') ? v : null
    },

    async classWordSessions(cid, from) {
      const enr = check(await sb.from('enrollments').select('student_id').eq('class_id', cid).eq('status', 'active')) as { student_id: string }[]
      if (!enr.length) return []
      return await fetchAll<ClassWordSession>((f, t) => sb.from('study_sessions').select('*').eq('mode', 'test').gt('day', 0).in('student_id', enr.map((e) => e.student_id)).gte('created_at', from).order('created_at').range(f, t))
    },

    async listNotifications() {
      const id = await uid()
      return check(await sb.from('teacher_notifications').select('*').eq('teacher_id', id).order('created_at', { ascending: false }).limit(100)) as TeacherNotification[]
    },

    async markNotificationsRead() {
      const id = await uid()
      check(await sb.from('teacher_notifications').update({ read_at: new Date().toISOString() }).eq('teacher_id', id).is('read_at', null))
    },

    subscribe(onChange) {
      // 실시간 알림 + 혹시 놓친 경우를 위해 20초마다, 화면에 돌아올 때 한 번 더
      const name = `chat-${crypto.randomUUID()}`
      const ch = sb.channel(name)
      for (const table of ['chat_messages', 'chat_reactions', 'chat_reads', 'announcements', 'teacher_notifications']) {
        ch.on('postgres_changes', { event: '*', schema: 'public', table }, () => onChange())
      }
      ch.subscribe()
      const t = window.setInterval(onChange, 20000)
      const vis = () => document.visibilityState === 'visible' && onChange()
      document.addEventListener('visibilitychange', vis)
      return () => {
        window.clearInterval(t)
        document.removeEventListener('visibilitychange', vis)
        sb.removeChannel(ch)
      }
    },
  }
  return api
}
