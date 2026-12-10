import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import { errMsg } from '../lib/util'
import { BackButton } from '../components/ui'

export function JoinForm({ initial = '', onDone }: { initial?: string; onDone: (status: string) => void }) {
  const [code, setCode] = useState(initial.toUpperCase())
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setErr('')
    if (code.trim().length !== 6) return setErr('초대 코드는 6자리예요.')
    setBusy(true)
    try {
      onDone(await api.requestJoin(code))
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="stack" onSubmit={submit}>
      <input
        className="input code"
        aria-label="초대 코드 6자리"
        maxLength={6}
        autoCapitalize="characters"
        placeholder="ABC123"
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase())}
      />
      {err && <div className="error">{err}</div>}
      <button className="btn primary block" disabled={busy}>{busy ? '가입하는 중…' : '반 가입하기'}</button>
    </form>
  )
}

export default function Join() {
  const { code = '' } = useParams()
  const { user, loading } = useSession()
  const nav = useNavigate()
  const [done, setDone] = useState<string | null>(null)
  if (loading) return null

  return (
    <div className="mobile">
      <div className="topbar">
        <BackButton to="/" />
        <div className="title">반 가입하기</div>
      </div>
      {!user ? (
        <div className="stack">
          <div className="notice">
            선생님이 보내 준 초대 코드 <b>{code.toUpperCase() || '------'}</b> 로 반에 가입해요.
            <br />
            먼저 회원가입이나 로그인을 해 주세요.
          </div>
          <Link to="/signup" state={{ from: `/join/${code}` }} className="btn primary block">회원가입하고 계속하기</Link>
          <Link to="/login" state={{ from: `/join/${code}` }} className="btn block">이미 계정이 있어요</Link>
        </div>
      ) : done ? (
        <div className="stack">
          <div className="notice">
            {done === 'active'
              ? '이미 이 반의 재원생이에요. 바로 학습할 수 있어요.'
              : done === 'pending'
                ? '가입 요청을 보냈어요. 선생님이 승인하면 단어 학습을 시작할 수 있어요.'
                : '반에 가입했어요! 바로 단어 학습을 시작할 수 있어요.'}
          </div>
          <button className="btn primary block" onClick={() => nav('/s', { replace: true })}>홈으로</button>
        </div>
      ) : (
        <div className="stack">
          <p className="muted small">선생님께 받은 6자리 초대 코드를 입력하세요.</p>
          <JoinForm initial={code} onDone={setDone} />
        </div>
      )}
    </div>
  )
}
