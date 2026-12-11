import type { ReactNode } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { SessionProvider, useSession } from './lib/session'
import { DemoFlag, PreviewBar } from './components/ui'
import { AutoStudyTracker } from './lib/autoStudy'
import Login from './pages/Login'
import Signup from './pages/Signup'
import Join from './pages/Join'
import StudentHome from './pages/StudentHome'
import DayPage from './pages/DayPage'
import Flashcards from './pages/Flashcards'
import Recall from './pages/Recall'
import TestPage from './pages/TestPage'
import Settings from './pages/Settings'
import TeacherHome from './pages/TeacherHome'
import TeacherClass from './pages/TeacherClass'
import TeacherStudents from './pages/TeacherStudents'
import TeacherTests from './pages/TeacherTests'
import TeacherTestEdit from './pages/TeacherTestEdit'
import TeacherBank from './pages/TeacherBank'
import StudentTest from './pages/StudentTest'
import StudentCalendar from './pages/StudentCalendar'
import StudyTimer from './pages/StudyTimer'
import TeacherReport from './pages/TeacherReport'
import TeacherLessons, { TeacherLessonEdit } from './pages/TeacherLessons'
import StudentLessons, { StudentLesson } from './pages/StudentLessons'
import StudentWordbook from './pages/StudentWordbook'
import LessonStudy from './pages/LessonStudy'
import StudentChat from './pages/StudentChat'
import TeacherHomework, { TeacherHomeworkDetail } from './pages/TeacherHomework'
import TeacherChat from './pages/TeacherChat'
import ClassSheets from './pages/ClassSheets'
import TeacherSheets from './pages/TeacherSheets'

function RequireLogin({ children, role }: { children: ReactNode; role?: 'teacher' }) {
  const { user, loading } = useSession()
  const loc = useLocation()
  if (loading) return <div className="mobile center muted" style={{ paddingTop: 80 }}>불러오는 중…</div>
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname }} />
  if (role === 'teacher' && user.role !== 'teacher') return <Navigate to="/s" replace />
  return <>{children}</>
}

function Home() {
  const { user, loading } = useSession()
  if (loading) return null
  if (!user) return <Navigate to="/login" replace />
  return <Navigate to={user.role === 'teacher' ? '/t' : '/s'} replace />
}

export default function App() {
  return (
    <SessionProvider>
      <HashRouter>
        <DemoFlag />
        <PreviewBar />
        <AutoStudyTracker />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/join/:code?" element={<Join />} />
          <Route path="/s" element={<RequireLogin><StudentHome /></RequireLogin>} />
          <Route path="/s/words" element={<RequireLogin><StudentWordbook /></RequireLogin>} />
          <Route path="/s/day/:day" element={<RequireLogin><DayPage /></RequireLogin>} />
          <Route path="/s/day/:day/cards" element={<RequireLogin><Flashcards /></RequireLogin>} />
          <Route path="/s/day/:day/recall" element={<RequireLogin><Recall /></RequireLogin>} />
          <Route path="/s/day/:day/test" element={<RequireLogin><TestPage /></RequireLogin>} />
          <Route path="/s/tests/:id" element={<RequireLogin><StudentTest /></RequireLogin>} />
          <Route path="/t/tests" element={<RequireLogin role="teacher"><TeacherTests /></RequireLogin>} />
          <Route path="/t/tests/:id" element={<RequireLogin role="teacher"><TeacherTestEdit /></RequireLogin>} />
          <Route path="/s/calendar" element={<RequireLogin><StudentCalendar /></RequireLogin>} />
          <Route path="/s/timer" element={<RequireLogin><StudyTimer /></RequireLogin>} />
          <Route path="/t/report/:id" element={<RequireLogin role="teacher"><TeacherReport /></RequireLogin>} />
          <Route path="/s/lessons" element={<RequireLogin><StudentLessons /></RequireLogin>} />
          <Route path="/s/lessons/:id" element={<RequireLogin><StudentLesson /></RequireLogin>} />
          <Route path="/s/class/:id" element={<RequireLogin><ClassSheets /></RequireLogin>} />
          <Route path="/s/lessons/:id/study" element={<RequireLogin><LessonStudy /></RequireLogin>} />
          <Route path="/t/lessons" element={<RequireLogin role="teacher"><TeacherLessons /></RequireLogin>} />
          <Route path="/t/lessons/:id" element={<RequireLogin role="teacher"><TeacherLessonEdit /></RequireLogin>} />
          <Route path="/t/study" element={<RequireLogin role="teacher"><TeacherLessons kind="study" /></RequireLogin>} />
          <Route path="/t/study/:id" element={<RequireLogin role="teacher"><TeacherLessonEdit /></RequireLogin>} />
          <Route path="/t/bank" element={<RequireLogin role="teacher"><TeacherBank /></RequireLogin>} />
          <Route path="/s/homework" element={<Navigate to="/s/lessons" replace />} />
          <Route path="/s/chat/:id?" element={<RequireLogin><StudentChat /></RequireLogin>} />
          <Route path="/s/notices" element={<Navigate to="/s/chat/notices" replace />} />
          <Route path="/t/sheets" element={<RequireLogin role="teacher"><TeacherSheets /></RequireLogin>} />
          <Route path="/t/homework" element={<RequireLogin role="teacher"><TeacherHomework /></RequireLogin>} />
          <Route path="/t/homework/:id" element={<RequireLogin role="teacher"><TeacherHomeworkDetail /></RequireLogin>} />
          <Route path="/t/chat/:id?" element={<RequireLogin role="teacher"><TeacherChat /></RequireLogin>} />
          <Route path="/t/notices" element={<Navigate to="/t/chat/notices" replace />} />
          <Route path="/s/wrong" element={<Navigate to="/s/day/wrong" replace />} />
          <Route path="/settings" element={<RequireLogin><Settings /></RequireLogin>} />
          <Route path="/t" element={<RequireLogin role="teacher"><TeacherHome /></RequireLogin>} />
          <Route path="/t/students" element={<RequireLogin role="teacher"><TeacherStudents /></RequireLogin>} />
          <Route path="/t/class/:id" element={<RequireLogin role="teacher"><TeacherClass /></RequireLogin>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </HashRouter>
    </SessionProvider>
  )
}
