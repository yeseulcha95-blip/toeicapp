import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import { digits, errMsg, validUsername } from '../lib/util'
import { BackButton } from '../components/ui'

export default function Signup() {
  const { setUser } = useSession()
  const nav = useNavigate()
  const loc = useLocation()
  const from = (loc.state as { from?: string } | null)?.from
  const [f, setF] = useState({ name: '', username: '', password: '', password2: '', phone: '' })
  const [agree, setAgree] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })

  async function submit(e: FormEvent) {
    e.preventDefault()
    setErr('')
    const username = f.username.trim().toLowerCase()
    if (!f.name.trim()) return setErr('이름을 입력해 주세요.')
    if (!validUsername(username)) return setErr('아이디는 영어 소문자, 숫자, _ 로 4~20자예요.')
    if (f.password.length < 6) return setErr('비밀번호는 6자 이상으로 정해 주세요.')
    if (f.password !== f.password2) return setErr('비밀번호가 서로 달라요.')
    if (digits(f.phone).length < 10) return setErr('휴대폰 번호를 확인해 주세요.')
    if (!agree) return setErr('개인정보 수집·이용에 동의해 주세요.')
    setBusy(true)
    try {
      const me = await api.signUp({ username, password: f.password, name: f.name.trim(), phone: digits(f.phone) })
      setUser(me)
      nav(from ?? '/s', { replace: true })
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mobile">
      <div className="topbar">
        <BackButton to="/login" />
        <div className="title">학생 회원가입</div>
      </div>
      <form className="stack" onSubmit={submit}>
        <div className="field">
          <label htmlFor="name">이름</label>
          <input id="name" className="input" value={f.name} onChange={set('name')} autoComplete="name" />
        </div>
        <div className="field">
          <label htmlFor="un">아이디</label>
          <input id="un" className="input" value={f.username} onChange={set('username')} autoCapitalize="none" autoComplete="username" />
          <span className="hint">영어 소문자, 숫자, _ 로 4~20자</span>
        </div>
        <div className="field">
          <label htmlFor="pw">비밀번호</label>
          <input id="pw" className="input" type="password" value={f.password} onChange={set('password')} autoComplete="new-password" />
        </div>
        <div className="field">
          <label htmlFor="pw2">비밀번호 확인</label>
          <input id="pw2" className="input" type="password" value={f.password2} onChange={set('password2')} autoComplete="new-password" />
        </div>
        <div className="field">
          <label htmlFor="ph">휴대폰 번호</label>
          <input id="ph" className="input" inputMode="numeric" placeholder="010-0000-0000" value={f.phone} onChange={set('phone')} autoComplete="tel" />
          <span className="hint">선생님이 이 번호로 미리 등록해 두셨다면 가입하자마자 반에 들어가요.</span>
        </div>

        <div className="consent" tabIndex={0} aria-label="개인정보 수집·이용 동의 내용">
          <b>[필수] 개인정보 수집·이용 동의</b>
          <br />
          차력토익은 회원 가입과 학습 관리를 위해 아래와 같이 개인정보를 수집·이용합니다.
          <br />
          · 수집 항목: 이름, 아이디, 비밀번호, 휴대폰 번호, 소속 반, 수강 이력(수강한 반과 기간), 학습 기록(단어 학습 진도, 테스트 결과, 동영상 시청 기록)
          <br />
          · 이용 목적: 회원 식별, 반 등록과 퇴원 관리, 학습 자료 제공, 담당 선생님의 학습 현황 확인과 리포트 작성, 재등록 시 수강 이력 확인
          <br />
          · 보유 기간: 학습 기록은 매달 개강일에 초기화하며 퇴원 시 즉시 삭제합니다. 회원 정보와 수강 이력은 마지막 수강일로부터 2년간 보관한 뒤 지체 없이 파기합니다. 회원 탈퇴를 요청하면 바로 파기합니다.
          <br />
          · 동의를 거부할 권리: 위 동의를 거부할 수 있습니다. 다만 필수 항목이므로 동의하지 않으면 회원 가입과 반 등록이 어렵습니다.
        </div>
        <label className="check">
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          위 내용을 확인했으며 개인정보 수집·이용에 동의합니다.
        </label>

        {err && <div className="error">{err}</div>}
        <button className="btn primary block" disabled={busy}>{busy ? '가입 중…' : '가입하기'}</button>
      </form>
      <p className="center small muted">
        이미 계정이 있나요? <Link to="/login" state={loc.state} className="bold">로그인</Link>
      </p>
    </div>
  )
}
