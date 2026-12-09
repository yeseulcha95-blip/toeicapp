import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import type { Accent } from '../lib/types'
import { ACCENTS, hasVoice, speak, speechSupported } from '../lib/speech'
import { BackButton, useToast } from '../components/ui'
import { errMsg, formatPhone } from '../lib/util'

export default function Settings() {
  const { user, setUser } = useSession()
  const nav = useNavigate()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  if (!user) return null

  async function setAccent(a: Accent) {
    try {
      await api.updateMe({ accent: a })
      setUser({ ...user!, accent: a })
      speak('negotiate', a)
    } catch (e) {
      toast.show(errMsg(e))
    }
  }

  return (
    <div className="mobile">
      <div className="topbar">
        <BackButton />
        <div className="title">마이페이지</div>
      </div>
      <div className="card stack">
        <div className="bold" style={{ fontSize: 18 }}>{user.name}</div>
        <div className="small muted">아이디 {user.username} · {formatPhone(user.phone)}</div>
        <span className="chip indigo" style={{ alignSelf: 'flex-start' }}>{user.role === 'teacher' ? '선생님' : '학생'}</span>
      </div>

      <div className="card stack">
        <div className="bold">기본 억양</div>
        <p className="small muted">카드에서 가장 먼저 강조되고, 자동 넘김과 예문 읽기에 쓰는 억양이에요.</p>
        <div className="seg" role="radiogroup" aria-label="기본 억양">
          {ACCENTS.map((a) => (
            <button key={a.key} role="radio" aria-checked={user.accent === a.key} className={user.accent === a.key ? 'on' : ''} onClick={() => setAccent(a.key)}>
              {a.label === 'US' ? '미국' : a.label === 'UK' ? '영국' : '호주'}
            </button>
          ))}
        </div>
        {!speechSupported() && <div className="error">이 브라우저는 음성 재생을 지원하지 않아요.</div>}
        {speechSupported() && ACCENTS.some((a) => !hasVoice(a.key)) && (
          <p className="tiny muted" style={{ lineHeight: 1.5 }}>
            이 기기에는 {ACCENTS.filter((a) => !hasVoice(a.key)).map((a) => a.label).join(', ')} 음성이 설치되어 있지 않아 비슷한 영어 음성으로 재생돼요. 휴대폰(아이폰·안드로이드)에는 대부분 세 억양이 모두 있어요.
          </p>
        )}
      </div>

      <button
        className="btn block"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          await api.signOut()
          nav('/login', { replace: true })
          setUser(null)
        }}
      >
        로그아웃
      </button>
      {toast.node}
    </div>
  )
}
