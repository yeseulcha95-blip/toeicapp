import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api } from '../lib/api'
import type { LessonSummary, MyHomework } from '../lib/types'
import { ExplainBlock } from '../components/Explain'
import { BackButton, Bar, Icon } from '../components/ui'
import { VideoPlayer, mmss } from '../components/VideoPlayer'
import { dueInfo, lessonDone, videoPct } from '../lib/lesson'
import { errMsg } from '../lib/util'
import { useSession } from '../lib/session'
import { HomeworkRow, HomeworkSheet, hwIsDone } from './StudentHomework'

/** 수업 날짜 '12월 9일 (화)' */
export function lessonDateLabel(d: string) {
  return new Date(`${d}T12:00:00+09:00`).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short', timeZone: 'Asia/Seoul' })
}

/** 글 안의 링크를 눌러서 열 수 있게 */
export function Linkify({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g)
  return (
    <div className="lesson-body">
      {parts.map((p, i) => (/^https?:\/\//.test(p) ? <a key={i} href={p} target="_blank" rel="noreferrer">{p}</a> : <span key={i}>{p}</span>))}
    </div>
  )
}

function LessonStatus({ l }: { l: LessonSummary }) {
  const done = lessonDone(l)
  const due = dueInfo(l.due, done)
  return (
    <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
      {l.kind !== 'study' && <span className={`chip ${l.attended ? 'catt-solid' : ''}`}>{l.attended ? '수업 출석' : '결석'}</span>}
      {l.video_url && <span className={`chip ${l.video?.completed ? 'green' : ''}`}>영상 {l.video?.completed ? '완료' : `${videoPct(l.video?.watched_seconds ?? 0, l.video?.duration ?? 0)}%`}{l.attended && !l.video?.completed ? ' · 선택' : ''}</span>}
      {l.qTotal > 0 && <span className={`chip ${l.qCleared >= l.qTotal ? 'green' : ''}`}>{l.kind === 'study' ? '스터디' : '복습 문제'} {l.qCleared}/{l.qTotal}</span>}
      {l.kind !== 'study' && <span className={`chip ${due.tone === 'red' ? 'orange' : due.tone}`}>{due.text}</span>}
    </div>
  )
}

/** 수업 복습 목록 */
export default function StudentLessons() {
  const { user } = useSession()
  const [list, setList] = useState<LessonSummary[] | null>(null)
  const [hw, setHw] = useState<MyHomework[]>([])
  const [open, setOpen] = useState<MyHomework | null>(null)
  const [err, setErr] = useState('')
  const load = useCallback(async () => {
    try {
      const [l, h] = await Promise.all([api.myLessons(), api.myHomework().catch(() => [] as MyHomework[])])
      setList(l)
      setHw(h)
      setOpen((o) => (o ? h.find((x) => x.id === o.id) ?? null : o))
    } catch (e) {
      setErr(errMsg(e))
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])
  const [params] = useSearchParams()
  // 스터디(수업 외 추가 자료)는 수업 복습에 안 넣고, 홈의 '스터디' 칸에서 따로 열어요 (?tab=study)
  const tab: 'lesson' | 'study' = params.get('tab') === 'study' ? 'study' : 'lesson'
  const all = list ?? []
  const shown = all.filter((l) => (tab === 'study' ? l.kind === 'study' : l.kind !== 'study'))
  const hwOf = (lid: string) => hw.filter((h) => h.lesson_id === lid)
  const done = (l: LessonSummary) => lessonDone(l) && hwOf(l.id).every(hwIsDone)
  const todo = all.filter((l) => l.kind !== 'study' && !done(l))
  // 수업과 연결하지 않은 숙제 (또는 내 수업 목록에 없는 수업의 숙제)
  const loose = hw.filter((h) => !h.lesson_id || !all.some((l) => l.id === h.lesson_id))
  const hwLeft = hw.filter((h) => !hwIsDone(h)).length
  return (
    <div className="mobile">
      <div className="row">
        <BackButton to="/s" />
        <h1 style={{ fontSize: 18, fontWeight: 800 }}>{tab === 'study' ? '스터디' : '수업 복습'}</h1>
      </div>
      {err && <div className="error">{err}</div>}
      {!list && !err && <div className="muted center">불러오는 중…</div>}
      {list && tab === 'lesson' && shown.length === 0 && loose.length === 0 && <div className="notice">아직 선생님이 올린 수업 복습이 없어요.</div>}
      {list && tab === 'lesson' && (shown.length > 0 || hw.length > 0) && (
        <div className="small muted" style={{ lineHeight: 1.5 }}>
          남은 복습 {todo.length}개 · 남은 숙제 <b style={{ color: hwLeft ? 'var(--orange)' : 'var(--ok)' }}>{hwLeft}개</b><br />
          수업 복습은 ① 영상 보기 ② 교재 숙제 제출 ③ 복습 문제 풀기 순서예요. 수업에 출석했으면 교재 숙제가 바로 열리고, 결석했으면 영상을 끝까지(90%) 봐야 열려요. 교재 숙제를 사진으로 인증하면 답지가 열려요.
        </div>
      )}
      {list && tab === 'lesson' && loose.length > 0 && (
        <div className="stack" style={{ gap: 8 }}>
          <span className="small bold">숙제</span>
          {loose.map((h) => <HomeworkRow key={h.id} h={h} onOpen={setOpen} />)}
        </div>
      )}
      {list && tab === 'study' && <div className="small muted">현장에서 시간 재고 푼 가로 풀기 문제의 해설이에요.</div>}
      {list && tab === 'study' && shown.length === 0 && <div className="notice">아직 선생님이 올린 스터디가 없어요.</div>}
      {shown.map((l) => {
        const lh = hwOf(l.id)
        return (
          <div key={l.id} className="card stack lesson-card" style={{ gap: 10 }}>
            <Link to={`/s/lessons/${l.id}`} className="stack" style={{ color: 'var(--ink)', gap: 8 }}>
              <div className="between">
                <span className="tiny muted">{lessonDateLabel(l.lesson_date)}</span>
                {l.kind !== 'study' && done(l) && <span className="chip green">복습 완료</span>}
              </div>
              <b style={{ fontSize: 16 }}>{l.title}</b>
              <LessonStatus l={l} />
            </Link>
            {/* 이 수업에 연결된 숙제 (교재 숙제 등): 눌러서 사진으로 인증 */}
            {lh.length > 0 && (
              <div className="stack lesson-hw" style={{ gap: 8 }}>
                {lh.map((h) => <HomeworkRow key={h.id} h={h} onOpen={setOpen} showLesson={false} />)}
              </div>
            )}
          </div>
        )
      })}
      {open && <HomeworkSheet hw={open} onClose={() => setOpen(null)} onDone={load} preview={user?.role === 'teacher'} />}
    </div>
  )
}

/** 수업 하나: 1. 영상 보기 → 2. 교재 숙제 제출 → 3. 복습 문제 풀기 (스터디 세션이면 해설 + 스터디) */
export function StudentLesson() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const [l, setL] = useState<LessonSummary | null>(null)
  const [err, setErr] = useState('')
  const [liveAdd, setLiveAdd] = useState(0)
  const [liveDur, setLiveDur] = useState(0)
  const [hw, setHw] = useState<MyHomework[]>([])
  const [open, setOpen] = useState<MyHomework | null>(null)
  const { user } = useSession()
  const load = useCallback(async () => {
    try {
      const all = await api.myLessons()
      const found = all.find((x) => x.id === id)
      if (!found) throw new Error('볼 수 없는 수업이에요')
      setL(found)
      const h = (await api.myHomework().catch(() => [] as MyHomework[])).filter((x) => x.lesson_id === id)
      setHw(h)
      setOpen((o) => (o ? h.find((x) => x.id === o.id) ?? null : o))
    } catch (e) {
      setErr(errMsg(e))
    }
  }, [id])
  useEffect(() => {
    load()
  }, [load])

  const onProgress = useCallback(
    (add: number, duration: number, pos: number) => {
      api.saveVideoProgress(id, add, duration, pos).then(load).catch(() => {})
    },
    [id, load],
  )
  const onLive = useCallback((p: number, d: number) => {
    setLiveAdd(p)
    if (d) setLiveDur(d)
  }, [])

  if (err) return <div className="mobile"><BackButton to="/s/lessons" /><div className="error">{err}</div></div>
  if (!l) return <div className="mobile muted center" style={{ paddingTop: 80 }}>불러오는 중…</div>
  const v = l.video
  // 저장된 시청 시간 + 지금 보고 있는 중인 시간 (15초마다 저장돼요)
  const dur = v?.duration || liveDur
  const watched = Math.min(dur || Infinity, (v?.watched_seconds ?? 0) + liveAdd)
  const pct = v?.completed ? 100 : videoPct(watched, dur)

  return (
    <div className="mobile">
      <div className="row">
        <BackButton to="/s/lessons" />
        <div className="grow">
          <div className="tiny muted">{lessonDateLabel(l.lesson_date)}</div>
          <h1 style={{ fontSize: 18, fontWeight: 800 }}>{l.title}</h1>
        </div>
      </div>
      <LessonStatus l={l} />

      {l.kind !== 'study' && (
        <div className="flow-steps" aria-label="수업 복습 순서">
          <span className={!l.video_url || v?.completed ? 'on' : l.attended ? '' : 'need'}><span className="lbl">1. 영상 보기</span>{!l.video_url ? '없음' : v?.completed ? '완료 ✓' : l.attended ? '출석 · 선택' : '필수'}</span>
          <span className={hw.length && hw.every((h) => h.submission) ? 'on' : hw.some((h) => h.locked) ? 'locked' : ''}><span className="lbl">2. 교재 숙제</span>{hw.length === 0 ? '없음' : hw.every((h) => h.submission) ? '인증 ✓' : hw.some((h) => h.locked) ? '잠김' : '열림'}</span>
          <span className={l.qTotal === 0 || l.qCleared >= l.qTotal ? 'on' : ''}><span className="lbl">3. 복습 문제</span>{l.qTotal === 0 ? '없음' : l.qCleared >= l.qTotal ? '통과 ✓' : `${l.qCleared}/${l.qTotal}`}</span>
        </div>
      )}
      {hw.some((h) => h.locked) && (
        <div className="lock-note">
          <span className="answer-lock-ico">🔒</span>
          <span className="grow small"><b style={{ display: 'block' }}>교재 숙제가 잠겨 있어요</b>수업에 결석했다면 아래 영상을 끝까지(90%) 보면 열려요.</span>
        </div>
      )}

      {l.video_url && l.kind !== 'study' && (
        <div className="between">
          <b>1. 영상 보기</b>
          <span className="tiny muted">90% 이상 보면 완료예요</span>
        </div>
      )}
      {l.video_url && (
        <div className="card stack" style={{ padding: 12 }}>
          <VideoPlayer url={l.video_url} startAt={v && !v.completed ? v.last_pos : 0} onProgress={onProgress} onLive={onLive} />
          <div className="between" style={{ alignItems: 'baseline' }}>
            <span><b style={{ fontSize: 20, color: v?.completed ? 'var(--ok)' : 'var(--indigo)' }}>{pct}%</b> <span className="small muted">{v?.completed ? '시청 완료' : '시청'}</span></span>
            <span className="small muted">{dur ? `본 시간 ${mmss(watched)} / 영상 ${mmss(dur)}` : '재생하면 시청 시간이 쌓여요'}</span>
          </div>
          <Bar value={pct} thin color={v?.completed ? 'var(--ok)' : undefined} />
          <div className="tiny muted" style={{ lineHeight: 1.5 }}>
            90% 이상 보면 완료예요. 꼭 <b>이 화면 안에서</b> 재생해 주세요. 유튜브 앱이나 새 창으로 열면 시청 기록이 남지 않아요. 건너뛴 부분은 시청 시간에 들어가지 않고, 선생님도 내 시청 기록을 볼 수 있어요.
          </div>
        </div>
      )}

      {l.body.trim() && (
        <div className="card stack">
          <b>{l.kind === 'study' ? '해설' : '수업 자료'}</b>
          <Linkify text={l.body} />
        </div>
      )}
      <ExplainBlock title={l.kind === 'study' ? '해설 사진' : '자료 사진'} urls={l.photo_urls} />

      {hw.length > 0 && (
        <div className="stack" style={{ gap: 8 }}>
          <div className="between">
            <b>{l.kind === 'study' ? '숙제' : '2. 교재 숙제 제출하기'}</b>
            <span className="tiny muted">사진으로 인증하면 답지가 열려요</span>
          </div>
          {hw.map((h) => <HomeworkRow key={h.id} h={h} onOpen={setOpen} showLesson={false} />)}
        </div>
      )}

      {l.qTotal > 0 && (() => {
        // 교재 숙제 칸과 같은 모양: 제목은 카드 밖, 카드는 한 줄 (눌러서 문제 풀기)
        const w = l.kind === 'study' ? '스터디' : '복습 문제'
        const passed = l.qCleared >= l.qTotal
        return (
          <div className="stack" style={{ gap: 8 }}>
            <div className="between">
              <b>{l.kind === 'study' ? '스터디' : '3. 복습 문제 풀기'}</b>
              <span className="tiny muted">문제마다 2번 연속 맞히면 통과예요</span>
            </div>
            <button type="button" className={`card hw-item ${passed ? 'is-done' : ''}`} onClick={() => nav(`/s/lessons/${l.id}/study${l.kind === 'study' ? '' : '?review=1'}`)}>
              <span className={`hw-check ${passed ? 'on' : ''}`} aria-hidden="true">{passed ? Icon.check(18) : Icon.pencil(18)}</span>
              <span className="grow" style={{ textAlign: 'left' }}>
                <span className="bold" style={{ display: 'block', fontSize: 16 }}>{w} {l.qTotal}문제</span>
                <span className="tiny muted" style={{ display: 'block' }}>{passed ? '모두 통과했어요 · 눌러서 다시 보기' : l.qCleared > 0 ? `${l.qCleared}문제 통과 · 눌러서 이어서 풀기` : '틀린 문제는 다시 나와요 · 눌러서 풀기'}</span>
              </span>
              <span className={`chip ${passed ? 'green done-chip' : 'orange'}`}>{passed ? <>{Icon.check(13)} {l.qCleared}/{l.qTotal} 통과</> : l.qCleared > 0 ? `${l.qCleared}/${l.qTotal} 통과` : '풀기 전'}</span>
            </button>
          </div>
        )
      })()}
      {open && <HomeworkSheet hw={open} onClose={() => setOpen(null)} onDone={load} preview={user?.role === 'teacher'} />}
    </div>
  )
}
