import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { api } from '../lib/api'
import { PhrasePanel } from './Phrases'
import { useSession } from '../lib/session'
import { REACTIONS, type ChatMessage, type Reaction } from '../lib/types'
import { uploadPhotoFile } from '../lib/photo'
import { copyText, errMsg } from '../lib/util'
import { Icon, useToast } from './ui'
import { PhotoViewer } from './PhotoViewer'

/** 기본 이모지 (분류별) */
export const EMOJI_SETS: [string, string[]][] = [
  ['표정', ['😀', '😄', '😁', '😂', '🤣', '😊', '🙂', '😉', '😍', '🥰', '😘', '😋', '😎', '🤓', '🤔', '😮', '😳', '🥲', '😢', '😭', '😤', '😡', '😴', '🥱', '😱', '🫠', '🤗', '🙏']],
  ['손·하트', ['👍', '👎', '👏', '🙌', '👌', '✌️', '🤞', '💪', '👋', '🫶', '❤️', '🧡', '💛', '💚', '💙', '💜', '💯', '✨']],
  ['공부', ['📚', '📖', '✏️', '📝', '📌', '📅', '⏰', '🎧', '💡', '✅', '❌', '⭕', '🔥', '🎉', '🏆', '🍀', '☕', '🌙']],
]

const ALL_EMOJI = new Set(EMOJI_SETS.flatMap(([, e]) => e))

/** 이모지만 1~3개 보낸 메시지는 말풍선 없이 크게 */
function bigEmoji(body: string) {
  const t = body.trim()
  if (!t || t.length > 24) return false
  const seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? [...new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(t)].map((x) => x.segment).filter((x) => x.trim()) : [...t].filter((x) => x.trim())
  return seg.length > 0 && seg.length <= 3 && seg.every((g) => ALL_EMOJI.has(g) || /\p{Extended_Pictographic}/u.test(g))
}

const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' })
const dayLabel = (iso: string) => new Date(iso).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long', timeZone: 'Asia/Seoul' })
const dayKey = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' })

/** 목록에 보여 줄 한 줄 미리보기 */
export function previewText(m: ChatMessage | null, myId?: string) {
  if (!m) return '아직 대화가 없어요'
  if (m.deleted) return '삭제된 메시지예요'
  const who = m.sender_id === myId ? '나: ' : ''
  if (m.body) return who + m.body.replace(/\s+/g, ' ')
  return `${who}사진`
}

/** 1:1 대화방 (선생님·학생 공통). partnerId = 대화 상대 id */
export function ChatRoomView({ partnerId, partnerName, active, onRead }: { partnerId: string; partnerName: string; active: boolean; onRead?: () => void }) {
  const { user } = useSession()
  const toast = useToast()
  const [msgs, setMsgs] = useState<ChatMessage[] | null>(null)
  const [readAt, setReadAt] = useState<string | null>(null)
  const [err, setErr] = useState('')
  const [text, setText] = useState('')
  const [photo, setPhoto] = useState<{ path: string; url: string } | null>(null)
  const [uploading, setUploading] = useState(false)
  const [sending, setSending] = useState(false)
  const [reply, setReply] = useState<ChatMessage | null>(null)
  const [menu, setMenu] = useState<ChatMessage | null>(null)
  const [emojiOpen, setEmojiOpen] = useState(false)
  const [phraseOpen, setPhraseOpen] = useState(false)
  const [viewer, setViewer] = useState<string | null>(null)
  const [flash, setFlash] = useState<string | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const nearBottom = useRef(true)
  const lastCount = useRef(0)
  const myId = user?.id ?? ''

  const load = useCallback(async () => {
    try {
      const r = await api.chatRoom(partnerId)
      setMsgs(r.messages)
      setReadAt(r.partner_read_at)
      setErr('')
      if (document.visibilityState === 'visible') {
        await api.markChatRead(partnerId).catch(() => {})
        onRead?.()
      }
    } catch (e) {
      setErr(errMsg(e))
    }
  }, [partnerId, onRead])

  useEffect(() => {
    setMsgs(null)
    setReply(null)
    setText('')
    setPhoto(null)
    lastCount.current = 0
    nearBottom.current = true
    load()
    let t: number | undefined
    const off = api.subscribe(() => {
      window.clearTimeout(t)
      t = window.setTimeout(load, 250)
    })
    return () => {
      off()
      window.clearTimeout(t)
    }
  }, [load])

  // 새 메시지가 오면 맨 아래로 (위로 올려 보고 있을 때는 그대로)
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el || !msgs) return
    const mineNew = msgs.length > lastCount.current && msgs[msgs.length - 1]?.sender_id === myId
    if (lastCount.current === 0 || nearBottom.current || mineNew) el.scrollTop = el.scrollHeight
    lastCount.current = msgs.length
  }, [msgs, myId])

  const byId = useMemo(() => new Map((msgs ?? []).map((m) => [m.id, m])), [msgs])
  // 상대가 읽은 내 마지막 메시지
  const lastReadMine = useMemo(() => {
    if (!readAt || !msgs) return null
    const mine = msgs.filter((m) => m.sender_id === myId && m.created_at <= readAt)
    return mine[mine.length - 1]?.id ?? null
  }, [msgs, readAt, myId])

  async function pickPhoto(f: File | undefined) {
    if (!f) return
    setUploading(true)
    try {
      const path = await uploadPhotoFile(f)
      setPhoto({ path, url: api.mode === 'demo' ? path : URL.createObjectURL(f) })
    } catch (e) {
      toast.show(errMsg(e))
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function send() {
    const body = text.trim()
    if ((!body && !photo) || sending) return
    setSending(true)
    try {
      await api.sendChat(partnerId, { body, photo: photo?.path ?? null, reply_to: reply?.id ?? null })
      setText('')
      setPhoto(null)
      setReply(null)
      setEmojiOpen(false)
      nearBottom.current = true
      await load()
      input.current?.focus()
    } catch (e) {
      toast.show(errMsg(e))
    } finally {
      setSending(false)
    }
  }

  function onKey(e: ReactKeyboardEvent<HTMLTextAreaElement>) {
    // 한글 입력 중(조합 중) Enter는 글자 확정이라 보내지 않아요. 휴대폰은 Enter = 줄바꿈.
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(pointer: fine)').matches) {
      e.preventDefault()
      send()
    }
  }

  async function react(m: ChatMessage, emoji: Reaction) {
    setMenu(null)
    const mine = m.reactions.find((r) => r.user_id === myId)?.emoji
    try {
      await api.reactChat(m.id, mine === emoji ? null : emoji)
      await load()
    } catch (e) {
      toast.show(errMsg(e))
    }
  }

  function jumpTo(id: string) {
    const el = document.getElementById(`msg-${id}`)
    if (!el) return
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    setFlash(id)
    window.setTimeout(() => setFlash(null), 1400)
  }

  // 길게 누르면 메뉴 (휴대폰), 마우스는 말풍선 옆 ⋯ 버튼
  const press = useRef<number | undefined>(undefined)
  const startPress = (m: ChatMessage) => {
    window.clearTimeout(press.current)
    press.current = window.setTimeout(() => setMenu(m), 480)
  }
  const endPress = () => window.clearTimeout(press.current)

  const name = (id: string) => (id === myId ? '나' : partnerName)

  return (
    <div className="chat">
      <div
        className="chat-scroll"
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget
          nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
        }}
      >
        {err && <div className="error">{err}</div>}
        {!msgs && !err && <div className="muted center small" style={{ padding: 24 }}>불러오는 중…</div>}
        {msgs && msgs.length === 0 && (
          <div className="chat-empty">
            {Icon.chat(28)}
            <b>{partnerName}님과의 대화</b>
            <span className="small muted">궁금한 점, 숙제 질문, 결석 연락 무엇이든 편하게 보내세요.</span>
          </div>
        )}
        {msgs?.map((m, i) => {
          const prev = msgs[i - 1]
          const next = msgs[i + 1]
          const mine = m.sender_id === myId
          const newDay = !prev || dayKey(prev.created_at) !== dayKey(m.created_at)
          const sameMinute = (a?: ChatMessage) => !!a && a.sender_id === m.sender_id && timeLabel(a.created_at) === timeLabel(m.created_at) && dayKey(a.created_at) === dayKey(m.created_at)
          const groupStart = newDay || !sameMinute(prev)
          const showTime = !sameMinute(next)
          const quoted = m.reply_to ? byId.get(m.reply_to) : null
          const big = !m.deleted && !m.photo && !quoted && bigEmoji(m.body)
          const counts = new Map<string, { n: number; mine: boolean }>()
          for (const r of m.reactions) {
            const c = counts.get(r.emoji) ?? { n: 0, mine: false }
            c.n++
            if (r.user_id === myId) c.mine = true
            counts.set(r.emoji, c)
          }
          return (
            <div key={m.id}>
              {newDay && <div className="chat-day"><span>{dayLabel(m.created_at)}</span></div>}
              <div id={`msg-${m.id}`} className={`msg-row ${mine ? 'mine' : 'theirs'} ${groupStart ? 'start' : ''} ${flash === m.id ? 'flash' : ''}`}>
                {!mine && (groupStart ? <span className="avatar" aria-hidden="true">{partnerName.slice(0, 1)}</span> : <span className="avatar ghost" aria-hidden="true" />)}
                <div className="msg-col">
                  {!mine && groupStart && <span className="msg-name">{partnerName}</span>}
                  <div className="msg-line">
                    <div
                      className={`bubble ${big ? 'big' : ''} ${m.deleted ? 'deleted' : ''} ${m.photo && !m.body ? 'photo-only' : ''}`}
                      onPointerDown={() => !m.deleted && startPress(m)}
                      onPointerUp={endPress}
                      onPointerLeave={endPress}
                      onPointerCancel={endPress}
                      onContextMenu={(e) => {
                        if (m.deleted) return
                        e.preventDefault()
                        setMenu(m)
                      }}
                    >
                      {m.deleted ? (
                        <span>삭제된 메시지예요</span>
                      ) : (
                        <>
                          {m.reply_to && (
                            <button type="button" className="quote" onClick={() => quoted && jumpTo(quoted.id)}>
                              <span className="q-who">{quoted ? `${name(quoted.sender_id)}에게 답장` : '답장'}</span>
                              <span className="q-text">{quoted ? (quoted.deleted ? '삭제된 메시지예요' : quoted.body || '사진') : '지난 메시지'}</span>
                            </button>
                          )}
                          {m.photo_url && (
                            <button type="button" className="msg-photo" onClick={() => setViewer(m.photo_url)}>
                              <img src={m.photo_url} alt="보낸 사진" loading="lazy" />
                            </button>
                          )}
                          {m.body && <span className="msg-text">{m.body}</span>}
                        </>
                      )}
                    </div>
                    {!m.deleted && (
                      <button type="button" className="msg-more" aria-label="답장·리액션 메뉴" onClick={() => setMenu(m)}>{Icon.more(16)}</button>
                    )}
                    <span className="msg-meta">
                      {mine && lastReadMine === m.id && <span className="read">읽음</span>}
                      {showTime && <span>{timeLabel(m.created_at)}</span>}
                    </span>
                  </div>
                  {counts.size > 0 && (
                    <div className="reacts">
                      {[...counts.entries()].map(([e, c]) => (
                        <button key={e} type="button" className={`react-chip ${c.mine ? 'on' : ''}`} onClick={() => react(m, e as Reaction)} aria-label={`${e} ${c.n}`}>
                          {e}{c.n > 1 && <b>{c.n}</b>}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {!active && <div className="chat-closed small">지금 같은 반이 아니어서 메시지를 보낼 수 없어요. 지난 대화만 볼 수 있어요.</div>}

      {active && (
        <div className="composer-wrap">
          {reply && (
            <div className="reply-bar">
              <div className="grow">
                <div className="tiny bold" style={{ color: 'var(--indigo)' }}>{name(reply.sender_id)}에게 답장</div>
                <div className="tiny muted ellipsis">{reply.body || '사진'}</div>
              </div>
              <button className="icon-btn" aria-label="답장 취소" onClick={() => setReply(null)}>{Icon.close(18)}</button>
            </div>
          )}
          {(photo || uploading) && (
            <div className="reply-bar">
              {photo ? <img src={photo.url} alt="보낼 사진" className="attach-thumb" /> : <span className="attach-thumb" />}
              <div className="grow tiny muted">{uploading ? '사진 올리는 중…' : '사진 1장 · 글과 함께 보내도 돼요'}</div>
              {photo && <button className="icon-btn" aria-label="사진 빼기" onClick={() => setPhoto(null)}>{Icon.close(18)}</button>}
            </div>
          )}
          <div className="composer">
            <button type="button" className="icon-btn" aria-label="사진 보내기" onClick={() => fileRef.current?.click()} disabled={uploading}>{Icon.image()}</button>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => pickPhoto(e.target.files?.[0])} />
            <textarea
              ref={input}
              className="composer-input"
              rows={1}
              value={text}
              maxLength={2000}
              placeholder="메시지 보내기"
              aria-label="메시지"
              onChange={(e) => {
                setText(e.target.value)
                const el = e.target
                el.style.height = 'auto'
                el.style.height = `${Math.min(120, el.scrollHeight)}px`
              }}
              onKeyDown={onKey}
            />
            {user?.role === 'teacher' && (
              <button type="button" className={`icon-btn ${phraseOpen ? 'on' : ''}`} aria-label="자주 쓰는 문구" aria-expanded={phraseOpen} onClick={() => { setPhraseOpen((v) => !v); setEmojiOpen(false) }}>{Icon.phrase()}</button>
            )}
            <button type="button" className={`icon-btn ${emojiOpen ? 'on' : ''}`} aria-label="이모티콘" aria-expanded={emojiOpen} onClick={() => { setEmojiOpen((v) => !v); setPhraseOpen(false) }}>{Icon.smile()}</button>
            <button type="button" className="send-btn" aria-label="보내기" disabled={sending || uploading || (!text.trim() && !photo)} onClick={send}>{Icon.send()}</button>
          </div>
          {phraseOpen && (
            <PhrasePanel
              onToast={toast.show}
              onPick={(p) => {
                const el = input.current
                const nextText = text.trim() ? `${text.replace(/\s+$/, '')} ${p}` : p
                setText(nextText)
                setPhraseOpen(false)
                window.requestAnimationFrame(() => {
                  if (!el) return
                  el.focus()
                  el.setSelectionRange(nextText.length, nextText.length)
                  el.style.height = 'auto'
                  el.style.height = `${Math.min(120, el.scrollHeight)}px`
                })
              }}
            />
          )}
          {emojiOpen && (
            <div className="emoji-panel" role="listbox" aria-label="이모티콘">
              {EMOJI_SETS.map(([label, list]) => (
                <div key={label}>
                  <div className="tiny muted bold" style={{ margin: '6px 4px' }}>{label}</div>
                  <div className="emoji-grid">
                    {list.map((e) => (
                      <button
                        key={e}
                        type="button"
                        onClick={() => {
                          const el = input.current
                          const at = el?.selectionStart ?? text.length
                          const nextText = text.slice(0, at) + e + text.slice(el?.selectionEnd ?? at)
                          setText(nextText)
                          window.requestAnimationFrame(() => {
                            el?.focus()
                            el?.setSelectionRange(at + e.length, at + e.length)
                          })
                        }}
                      >
                        {e}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {menu && (
        <div className="overlay" onClick={() => setMenu(null)}>
          <div className="sheet msg-menu" role="dialog" aria-label="메시지 메뉴" onClick={(e) => e.stopPropagation()}>
            <div className="small muted ellipsis">{menu.body || '사진'}</div>
            <div className="react-pick">
              {REACTIONS.map((e) => (
                <button key={e} type="button" className={menu.reactions.some((r) => r.user_id === myId && r.emoji === e) ? 'on' : ''} onClick={() => react(menu, e)} aria-label={`${e} 남기기`}>{e}</button>
              ))}
            </div>
            {active && (
              <button className="btn block" onClick={() => { setReply(menu); setMenu(null); input.current?.focus() }}>{Icon.reply()} 답장</button>
            )}
            {menu.body && (
              <button className="btn block" onClick={() => copyText(menu.body).then(() => { setMenu(null); toast.show('복사했어요') })}>{Icon.copy()} 복사</button>
            )}
            {menu.sender_id === myId && (
              <button
                className="btn danger block"
                onClick={async () => {
                  const m = menu
                  setMenu(null)
                  try {
                    await api.deleteChat(m.id)
                    await load()
                  } catch (e) {
                    toast.show(errMsg(e))
                  }
                }}
              >
                삭제
              </button>
            )}
          </div>
        </div>
      )}
      {viewer && <PhotoViewer urls={[viewer]} onClose={() => setViewer(null)} />}
      {toast.node}
    </div>
  )
}
