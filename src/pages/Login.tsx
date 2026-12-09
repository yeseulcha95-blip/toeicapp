import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import { errMsg } from '../lib/util'

export default function Login() {
  const { setUser } = useSession()
  const nav = useNavigate()
  const loc = useLocation()
  const from = (loc.state as { from?: string } | null)?.from
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function login(u: string, p: string) {
    setBusy(true)
    setErr('')
    try {
      const me = await api.signIn(u, p)
      setUser(me)
      nav(from && !['/login', '/settings'].includes(from) ? from : me.role === 'teacher' ? '/t' : '/s', { replace: true })
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    login(username, password)
  }

  return (
    <div className="mobile" style={{ paddingTop: 48 }}>
      <div className="brand">
        <img src="./favicon.svg" alt="" />
        차력토익
      </div>
      <h1 style={{ fontWeight: 800, lineHeight: 1.35, wordBreak: 'keep-all' }}>
        <span style={{ display: 'block', whiteSpace: 'nowrap', fontSize: 'clamp(13px, 4.6vw, 22px)' }}>시작부터 마무리까지 멱살잡고 끌고 가는</span>
        <span style={{ display: 'block', fontSize: 'clamp(22px, 7.4vw, 30px)' }}>차예슬T의 토익차력쇼</span>
      </h1>
      <form className="stack" onSubmit={submit}>
        <div className="field">
          <label htmlFor="u">아이디</label>
          <input id="u" className="input" autoCapitalize="none" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="p">비밀번호</label>
          <input id="p" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        {err && <div className="error">{err}</div>}
        <button className="btn primary block" disabled={busy}>{busy ? '로그인 중…' : '로그인'}</button>
      </form>
      <p className="center small muted">
        처음이신가요? <Link to="/signup" state={loc.state} className="bold">학생 회원가입</Link>
      </p>

      {api.mode === 'demo' && (
        <div className="card stack" style={{ marginTop: 8 }}>
          <div className="bold">체험 모드로 둘러보기</div>
          <p className="small muted" style={{ lineHeight: 1.5 }}>
            아직 서버(Supabase)를 연결하지 않아서 이 기기 안에서만 동작하는 체험판이에요. 아래 버튼으로 선생님과 학생 화면을 모두 눌러 볼 수 있어요.
          </p>
          <div className="row">
            <button className="btn dark grow" disabled={busy} onClick={() => login('teacher', '1234')}>선생님으로</button>
            <button className="btn grow" disabled={busy} onClick={() => login('student', '1234')}>학생으로</button>
          </div>
        </div>
      )}
    </div>
  )
}
