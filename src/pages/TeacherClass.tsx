import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../lib/api'
import type { ClassRow, Enrollment, Preadd, StudentStats, TermReset } from '../lib/types'
import { Icon, Modal, useToast } from '../components/ui'
import { ClassForm, TeacherHeader } from './TeacherHome'
import ClassDaysPanel from './ClassDaysPanel'
import WordSchedulePanel from './WordSchedulePanel'
import { copyText, digits, errMsg, formatPhone, inviteLink, kstDate, shortDate } from '../lib/util'

type Tab = 'active' | 'pending' | 'waiting' | 'withdrawn' | 'days' | 'words'

export default function TeacherClass() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const toast = useToast()
  const [cls, setCls] = useState<ClassRow | null>(null)
  const [all, setAll] = useState<Enrollment[]>([])
  const [preadds, setPreadds] = useState<Preadd[]>([])
  const [stats, setStats] = useState<Record<string, StudentStats>>({})
  const [tab, setTab] = useState<Tab>('active')
  const [q, setQ] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [err, setErr] = useState('')
  const [modal, setModal] = useState<null | 'add' | 'edit' | 'delete' | 'code' | 'term' | { withdraw: Enrollment[] }>(null)
  const [resets, setResets] = useState<TermReset[]>([])
  const [loaded, setLoaded] = useState(false)

  const load = useCallback(async () => {
    try {
      const [classes, enrolls, pre] = await Promise.all([api.listClasses(), api.listTeacherEnrollments(), api.listPreadds(id)])
      const c = classes.find((x) => x.id === id) ?? null
      setCls(c)
      setAll(enrolls)
      setPreadds(pre)
      const activeIds = enrolls.filter((e) => e.class_id === id && e.status === 'active').map((e) => e.student_id)
      setStats(await api.studentStats(activeIds))
      if (c) setResets(await api.listTermResets(id).catch(() => []))
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setLoaded(true)
    }
  }, [id])

  useEffect(() => {
    load()
  }, [load])

  const mine = useMemo(() => all.filter((e) => e.class_id === id), [all, id])
  const active = mine.filter((e) => e.status === 'active')
  const pending = mine.filter((e) => e.status === 'pending')
  const openIds = new Set([...active, ...pending].map((e) => e.student_id))
  const withdrawn = useMemo(() => {
    const latest = new Map<string, Enrollment>()
    for (const e of mine) {
      if (e.status !== 'withdrawn' || openIds.has(e.student_id)) continue
      const prev = latest.get(e.student_id)
      if (!prev || (e.left_at ?? '') > (prev.left_at ?? '')) latest.set(e.student_id, e)
    }
    return [...latest.values()].sort((a, b) => (b.left_at ?? '').localeCompare(a.left_at ?? ''))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mine])

  /** 이 선생님의 반을 예전에 다니다 퇴원한 적이 있으면 '이전 수강생' */
  const isReturning = (e: Enrollment) =>
    all.some((x) => x.student_id === e.student_id && x.status === 'withdrawn' && (x.left_at ?? '') <= e.requested_at && x.id !== e.id)

  const match = (e: { student?: { name: string } ; name?: string }) => {
    const n = e.student?.name ?? e.name ?? ''
    return !q.trim() || n.includes(q.trim())
  }

  async function run(fn: () => Promise<unknown>, okMsg: string) {
    try {
      await fn()
      toast.show(okMsg)
      setSelected(new Set())
      await load()
    } catch (e) {
      toast.show(errMsg(e))
    }
  }

  if (loaded && !cls)
    return (
      <>
        <TeacherHeader />
        <main className="wide"><div className="error">{err || '반을 찾을 수 없어요.'}</div><Link to="/t">내 반 목록으로</Link></main>
      </>
    )
  if (!cls) return <><TeacherHeader /><main className="wide muted">불러오는 중…</main></>

  const nameCell = (e: Enrollment) => (
    <td className="bold">
      {e.student?.name ?? '(이름 없음)'}
      {isReturning(e) && <span className="chip indigo" style={{ marginLeft: 8 }}>이전 수강생</span>}
    </td>
  )

  const tabs: [Tab, string, number][] = [
    ['active', '재원생', active.length],
    ['pending', '가입 요청', pending.length],
    ['waiting', '가입 대기', preadds.length],
    ['withdrawn', '퇴원생', withdrawn.length],
  ]

  return (
    <>
      <TeacherHeader />
      <main className="wide">
        <div className="between" style={{ alignItems: 'flex-end' }}>
          <div>
            <Link to="/t" className="small">‹ 내 반 목록</Link>
            <h1 style={{ fontSize: 26, fontWeight: 800, marginTop: 4 }}>{cls.name}</h1>
            <div className="small muted">{cls.schedule || '수업 시간 미정'} · 만든 날 {shortDate(cls.created_at)}</div>
          </div>
          <div className="row">
            <button className="btn sm" onClick={() => setModal('edit')}>반 정보 수정</button>
            <button className="btn sm" onClick={() => setModal('term')}>새 달 시작</button>
            <button className="btn primary" onClick={() => setModal('add')}>{Icon.plus()} 학생 추가</button>
          </div>
        </div>

        <div className="row" style={{ gap: 12 }}>
          <div className="code-box">
            <span className="small muted">초대 코드</span>
            <span className="code">{cls.invite_code}</span>
            <button className="btn sm" onClick={() => copyText(inviteLink(cls.invite_code)).then(() => toast.show('초대 링크를 복사했어요'))}>
              {Icon.copy(14)} 링크 복사
            </button>
          </div>
          <button
            className="btn sm ghost"
            onClick={() => setModal('code')}
          >
            코드 새로 만들기
          </button>
        </div>

        {pending.length > 0 && tab !== 'pending' && (
          <div className="banner">
            <span className="grow small"><b>가입 요청 {pending.length}건</b>이 기다리고 있어요 · {pending.map((e) => e.student?.name).join(', ')}</span>
            <button className="btn sm orange" onClick={() => setTab('pending')}>요청 확인</button>
          </div>
        )}

        <div className="between">
          <div className="seg" role="tablist">
            {tabs.map(([k, label, n]) => (
              <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => { setTab(k); setSelected(new Set()) }}>
                {label} {n}
              </button>
            ))}
            <button role="tab" aria-selected={tab === 'days'} className={tab === 'days' ? 'on' : ''} onClick={() => { setTab('days'); setSelected(new Set()) }}>
              수업 날짜·출석
            </button>
            <button role="tab" aria-selected={tab === 'words'} className={tab === 'words' ? 'on' : ''} onClick={() => { setTab('words'); setSelected(new Set()) }}>
              단어 스케줄·테스트
            </button>
          </div>
          <label className="search" style={tab === 'days' || tab === 'words' ? { visibility: 'hidden' } : undefined}>
            {Icon.search()}
            <span style={{ position: 'absolute', left: -9999 }}>학생 검색</span>
            <input placeholder="이름으로 검색" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
        </div>

        {tab === 'active' && (
          <>
            <div className="table-wrap">
              <table className="list">
                <thead>
                  <tr>
                    <th style={{ width: 36 }}>
                      <input
                        type="checkbox"
                        aria-label="전체 선택"
                        checked={active.length > 0 && selected.size === active.length}
                        onChange={(e) => setSelected(e.target.checked ? new Set(active.map((x) => x.id)) : new Set())}
                      />
                    </th>
                    <th>이름</th><th>아이디</th><th>휴대폰</th><th>등록일</th><th>외운 단어</th><th>최근 테스트</th><th>리콜·테스트</th><th>오답노트</th><th>마지막 학습</th><th />
                  </tr>
                </thead>
                <tbody>
                  {active.filter(match).map((e) => (
                    <tr key={e.id}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`${e.student?.name} 선택`}
                          checked={selected.has(e.id)}
                          onChange={(ev) => {
                            const s = new Set(selected)
                            if (ev.target.checked) s.add(e.id)
                            else s.delete(e.id)
                            setSelected(s)
                          }}
                        />
                      </td>
                      {nameCell(e)}
                      <td className="muted">{e.student?.username}</td>
                      <td className="muted">{formatPhone(e.student?.phone ?? '')}</td>
                      <td>{shortDate(e.joined_at)}</td>
                      {(() => {
                        const st = stats[e.student_id]
                        const idle = !st?.lastStudyAt || Date.now() - new Date(st.lastStudyAt).getTime() > 3 * 86400000
                        const t = st?.lastTest
                        return (
                          <>
                            <td>{st?.known ?? 0}개</td>
                            <td>
                              {t ? (
                                <span style={{ color: t.score / t.total >= 0.8 ? 'var(--indigo)' : 'var(--orange)', fontWeight: 700 }}>
                                  {t.day ? `Day ${t.day}` : '오답'} {t.score}/{t.total}
                                </span>
                              ) : (
                                <span className="muted">-</span>
                              )}
                            </td>
                            <td className="muted">{st ? `${st.recallCount}회 · ${st.testCount}회` : '-'}</td>
                            <td>{st?.wrongNote ?? 0}개</td>
                            <td>{idle ? <span className="chip orange">미학습{st?.lastStudyAt ? ` · ${shortDate(st.lastStudyAt)}` : ''}</span> : shortDate(st?.lastStudyAt)}</td>
                          </>
                        )
                      })()}
                      <td>
                        <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                          <Link className="btn sm" to={`/t/report/${e.student_id}?class=${cls.id}`}>리포트</Link>
                          <button className="btn sm danger" onClick={() => setModal({ withdraw: [e] })}>퇴원</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {active.length === 0 && <div className="empty">아직 재원생이 없어요. 오른쪽 위 ‘학생 추가’로 초대해 보세요.</div>}
            </div>
            {selected.size > 0 && (
              <div className="row small muted">
                <span>선택한 학생 {selected.size}명을</span>
                <button className="btn sm danger" onClick={() => setModal({ withdraw: active.filter((e) => selected.has(e.id)) })}>퇴원 처리</button>
              </div>
            )}
          </>
        )}

        {tab === 'pending' && (
          <>
            {pending.length > 1 && (
              <div className="row">
                <button className="btn sm primary" onClick={() => run(async () => { for (const e of pending) await api.decideRequest(e.id, true) }, `${pending.length}명을 모두 승인했어요`)}>
                  전체 승인
                </button>
              </div>
            )}
            <div className="table-wrap">
              <table className="list">
                <thead><tr><th>이름</th><th>아이디</th><th>휴대폰</th><th>요청일</th><th /></tr></thead>
                <tbody>
                  {pending.filter(match).map((e) => (
                    <tr key={e.id}>
                      {nameCell(e)}
                      <td className="muted">{e.student?.username}</td>
                      <td className="muted">{formatPhone(e.student?.phone ?? '')}</td>
                      <td>{shortDate(e.requested_at)}</td>
                      <td>
                        <div className="row">
                          <button className="btn sm primary" onClick={() => run(() => api.decideRequest(e.id, true), `${e.student?.name} 학생을 승인했어요`)}>승인</button>
                          <button className="btn sm" onClick={() => run(() => api.decideRequest(e.id, false), '요청을 거절했어요')}>거절</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {pending.length === 0 && <div className="empty">새 가입 요청이 없어요.</div>}
            </div>
            <p className="tiny muted">모르는 사람이 코드를 알아내도 승인 전에는 반에 들어올 수 없어요.</p>
          </>
        )}

        {tab === 'waiting' && (
          <>
            <div className="table-wrap">
              <table className="list">
                <thead><tr><th>이름</th><th>휴대폰</th><th>추가한 날</th><th /></tr></thead>
                <tbody>
                  {preadds.filter(match).map((p) => (
                    <tr key={p.id}>
                      <td className="bold">{p.name}</td>
                      <td className="muted">{formatPhone(p.phone)}</td>
                      <td>{shortDate(p.created_at)}</td>
                      <td><button className="btn sm" onClick={() => run(() => api.deletePreadd(p.id), '가입 대기에서 뺐어요')}>취소</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {preadds.length === 0 && <div className="empty">가입을 기다리는 학생이 없어요.</div>}
            </div>
            <p className="tiny muted">직접 추가했지만 아직 앱에 가입하지 않은 학생이에요. 이 휴대폰 번호로 가입하면 자동으로 재원생이 돼요.</p>
          </>
        )}

        {tab === 'days' && <ClassDaysPanel cls={cls} active={active} toast={toast.show} />}
        {tab === 'words' && <WordSchedulePanel cls={cls} active={active} toast={toast.show} />}

        {tab === 'withdrawn' && (
          <div className="table-wrap">
            <table className="list">
              <thead><tr><th>이름</th><th>아이디</th><th>수강 기간</th><th>퇴원일</th><th>회원 정보 보관</th><th /></tr></thead>
              <tbody>
                {withdrawn.filter(match).map((e) => {
                  const expire = e.left_at ? new Date(new Date(e.left_at).setFullYear(new Date(e.left_at).getFullYear() + 2)).toISOString() : null
                  return (
                    <tr key={e.id}>
                      <td className="bold">{e.student?.name}</td>
                      <td className="muted">{e.student?.username}</td>
                      <td>{shortDate(e.joined_at)} ~ {shortDate(e.left_at)}</td>
                      <td>{shortDate(e.left_at)}</td>
                      <td className="muted">{shortDate(expire)}까지</td>
                      <td><button className="btn sm" onClick={() => run(() => api.reenroll(cls.id, e.student_id), `${e.student?.name} 학생을 다시 등록했어요`)}>재등록</button></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {withdrawn.length === 0 && <div className="empty">퇴원한 학생이 없어요.</div>}
          </div>
        )}

        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button className="btn sm ghost" style={{ color: 'var(--red)' }} onClick={() => setModal('delete')}>이 반 삭제</button>
        </div>
      </main>

      {modal === 'term' && (
        <TermResetModal
          cls={cls}
          active={active}
          stats={stats}
          resets={resets}
          onClose={() => setModal(null)}
          onDone={(m) => { toast.show(m); load() }}
        />
      )}

      {modal === 'add' && <AddStudentModal cls={cls} onClose={() => setModal(null)} onAdded={(m) => { toast.show(m); load() }} />}

      {modal === 'edit' && (
        <Modal title="반 정보 수정" onClose={() => setModal(null)}>
          <ClassForm
            initial={cls}
            submitLabel="저장"
            onSubmit={async (name, schedule) => {
              await api.updateClass(cls.id, name, schedule)
              setModal(null)
              toast.show('저장했어요')
              load()
            }}
          />
        </Modal>
      )}

      {modal === 'code' && (
        <Modal title="초대 코드 새로 만들기" onClose={() => setModal(null)}>
          <p style={{ lineHeight: 1.6 }}>새 코드를 만들면 예전 코드와 링크로는 더 이상 가입 요청을 할 수 없어요. 이미 반에 있는 학생은 그대로예요.</p>
          <button className="btn primary block" onClick={() => { setModal(null); run(() => api.resetInviteCode(cls.id), '새 초대 코드를 만들었어요') }}>새로 만들기</button>
          <button className="btn block" onClick={() => setModal(null)}>취소</button>
        </Modal>
      )}

      {modal === 'delete' && (
        <Modal title="반 삭제" onClose={() => setModal(null)}>
          <p style={{ lineHeight: 1.6 }}>
            <b>{cls.name}</b> 을 삭제하면 이 반의 학생 명단과 수강 이력이 모두 지워지고 되돌릴 수 없어요. 학생 계정 자체는 남아요.
          </p>
          <button
            className="btn danger-fill block"
            onClick={async () => {
              try {
                await api.deleteClass(cls.id)
                nav('/t', { replace: true })
              } catch (e) {
                toast.show(errMsg(e))
              }
            }}
          >
            삭제하기
          </button>
          <button className="btn block" onClick={() => setModal(null)}>취소</button>
        </Modal>
      )}

      {modal && typeof modal === 'object' && (
        <Modal title="퇴원 확인" onClose={() => setModal(null)}>
          <div className="notice" style={{ background: 'var(--red-soft)', color: 'var(--ink)' }}>
            <b>{modal.withdraw.map((e) => e.student?.name).join(', ')}</b> 학생을 퇴원 처리할까요?
          </div>
          <p className="small muted" style={{ lineHeight: 1.6 }}>
            퇴원하면 반 목록에서 빠지고 단어장에 더 이상 접근할 수 없어요. 학습 기록은 삭제되고, 회원 정보와 수강 이력만 마지막 수강일로부터 2년간 남아요. 나중에 다시 등록하면 ‘이전 수강생’으로 표시돼요.
          </p>
          <button
            className="btn danger-fill block"
            onClick={() => {
              const list = modal.withdraw
              setModal(null)
              run(async () => { for (const e of list) await api.withdraw(e.id) }, `${list.length}명을 퇴원 처리했어요`)
            }}
          >
            퇴원 처리
          </button>
          <button className="btn block" onClick={() => setModal(null)}>취소</button>
        </Modal>
      )}
      {toast.node}
    </>
  )
}

function AddStudentModal({ cls, onClose, onAdded }: { cls: ClassRow; onClose: () => void; onAdded: (msg: string) => void }) {
  const [mode, setMode] = useState<'invite' | 'direct'>('invite')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState('')
  const link = inviteLink(cls.invite_code)
  const message = `[차력토익] ${cls.name} 단어 학습 초대\n아래 링크로 가입한 뒤 가입 요청을 보내 주세요.\n${link}\n(초대 코드: ${cls.invite_code})`

  async function add() {
    setErr('')
    if (!name.trim()) return setErr('이름을 입력해 주세요.')
    if (digits(phone).length < 10) return setErr('휴대폰 번호를 확인해 주세요.')
    setBusy(true)
    try {
      const r = await api.addStudentDirect(cls.id, name, phone)
      onAdded(r === 'enrolled' ? `${name} 학생을 바로 재원생으로 등록했어요` : `${name} 학생을 가입 대기에 넣었어요`)
      setName('')
      setPhone('')
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="학생 추가" onClose={onClose}>
      <div className="seg" role="tablist">
        <button role="tab" aria-selected={mode === 'invite'} className={mode === 'invite' ? 'on' : ''} onClick={() => setMode('invite')}>초대 링크 보내기</button>
        <button role="tab" aria-selected={mode === 'direct'} className={mode === 'direct' ? 'on' : ''} onClick={() => setMode('direct')}>이름·번호로 직접 추가</button>
      </div>
      {mode === 'invite' ? (
        <div className="stack">
          <p className="small muted" style={{ lineHeight: 1.5 }}>아래 메시지를 카카오톡이나 문자로 보내 주세요. 학생이 가입해서 요청을 보내면 ‘가입 요청’ 탭에서 승인하면 돼요.</p>
          <div className="code-box" style={{ justifyContent: 'space-between' }}>
            <span className="code">{cls.invite_code}</span>
            <button className="btn sm" onClick={() => copyText(cls.invite_code).then(() => setCopied('code'))}>{copied === 'code' ? '복사됨' : '코드 복사'}</button>
          </div>
          <textarea className="input" readOnly value={message} rows={5} style={{ height: 'auto', padding: 12, fontSize: 14, lineHeight: 1.5, resize: 'none' }} />
          <button className="btn primary block" onClick={() => copyText(message).then(() => setCopied('msg'))}>{copied === 'msg' ? '복사했어요' : '초대 메시지 복사'}</button>
        </div>
      ) : (
        <div className="stack">
          <p className="small muted" style={{ lineHeight: 1.5 }}>
            이미 앱에 가입한 학생이면 바로 재원생이 되고, 아직 가입 전이면 ‘가입 대기’에 들어가요. 학생이 이 번호로 가입하는 순간 자동으로 반에 들어와요.
          </p>
          <div className="field">
            <label htmlFor="sn">이름</label>
            <input id="sn" className="input" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="sp">휴대폰 번호</label>
            <input id="sp" className="input" inputMode="numeric" placeholder="010-0000-0000" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          {err && <div className="error">{err}</div>}
          <button className="btn primary block" disabled={busy} onClick={add}>{busy ? '추가 중…' : '추가하기'}</button>
          <p className="tiny muted">초대 문자 자동 발송은 비용이 들어서 다음 단계로 미뤘어요. 지금은 ‘초대 링크 보내기’ 메시지를 함께 보내 주세요.</p>
        </div>
      )}
    </Modal>
  )
}

/** 초기화 이름 기본값: 달 초(1~10일)면 지난 달, 아니면 이번 달 */
function defaultTermLabel() {
  const t = kstDate()
  let y = Number(t.slice(0, 4))
  let m = Number(t.slice(5, 7))
  if (Number(t.slice(8, 10)) <= 10) {
    m -= 1
    if (m === 0) { m = 12; y -= 1 }
  }
  return `${y}년 ${m}월`
}

function TermResetModal({ cls, active, stats, resets, onClose, onDone }: {
  cls: ClassRow; active: Enrollment[]; stats: Record<string, StudentStats>; resets: TermReset[]
  onClose: () => void; onDone: (msg: string) => void
}) {
  const [label, setLabel] = useState(defaultTermLabel)
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const total = active.reduce((s, e) => s + (stats[e.student_id]?.known ?? 0), 0)
  const ok = confirm.trim() === cls.name.trim()

  async function go() {
    setErr('')
    setBusy(true)
    try {
      const n = await api.resetClassWords(cls.id, label)
      onClose()
      onDone(`${n}명의 단어 학습 상태를 초기화했어요`)
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  async function restore(r: TermReset) {
    setErr('')
    setBusy(true)
    try {
      const n = await api.restoreClassWords(r.id)
      onClose()
      onDone(`‘${r.label}’ 기록을 되돌렸어요 (단어 ${n}개)`)
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="새 달 시작" onClose={onClose}>
      <p style={{ lineHeight: 1.6 }}>
        <b>{cls.name}</b> 재원생 {active.length}명의 <b>단어 학습 상태</b>를 처음으로 되돌려요.
      </p>
      <ul className="small term-list">
        <li><b>초기화:</b> 암기카드 알아요·몰라요, 별표, 오답노트</li>
        <li><b>그대로:</b> 출석, 공부 타이머, 플래너, 리콜·Day 테스트, 선생님 테스트, 수업 복습</li>
      </ul>
      {active.length > 0 && (
        <div className="table-wrap" style={{ maxHeight: 200, overflow: 'auto' }}>
          <table className="list compact">
            <thead><tr><th>학생</th><th>외운 단어</th><th>오답노트</th></tr></thead>
            <tbody>
              {active.map((e) => (
                <tr key={e.id}>
                  <td>{e.student?.name}</td>
                  <td>{stats[e.student_id]?.known ?? 0}개</td>
                  <td>{stats[e.student_id]?.wrongNote ?? 0}개</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="small muted" style={{ lineHeight: 1.6 }}>
        지우기 전에 학생별 기록(외운 단어 {total}개 등)을 ‘지난 기록’으로 보관해요. 학생 리포트에서 볼 수 있고, 잘못 눌렀으면 아래에서 되돌릴 수 있어요.
      </p>
      <div className="field">
        <label htmlFor="tl">보관할 기록 이름</label>
        <input id="tl" className="input" value={label} maxLength={20} onChange={(e) => setLabel(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="tc">확인을 위해 반 이름 <b>{cls.name}</b> 을 똑같이 입력해 주세요</label>
        <input id="tc" className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder={cls.name} />
      </div>
      {err && <div className="error">{err}</div>}
      <button className="btn danger-fill block" disabled={!ok || busy || active.length === 0} onClick={go}>
        {busy ? '처리 중…' : '단어 학습 상태 초기화'}
      </button>
      <button className="btn block" onClick={onClose}>취소</button>

      {resets.length > 0 && (
        <div className="stack" style={{ marginTop: 8 }}>
          <b className="small">지난 초기화</b>
          {resets.map((r) => (
            <div key={r.id} className="between small">
              <span>
                {r.label} <span className="muted">· {shortDate(r.created_at)} · {r.student_count}명</span>
              </span>
              {r.restored_at
                ? <span className="chip">되돌림 {shortDate(r.restored_at)}</span>
                : <button className="btn sm" disabled={busy} onClick={() => restore(r)}>되돌리기</button>}
            </div>
          ))}
          <p className="tiny muted">되돌리면 보관한 상태를 다시 넣어요. 초기화 뒤 학생이 새로 체크한 단어는 새 기록을 그대로 둬요.</p>
        </div>
      )}
    </Modal>
  )
}
