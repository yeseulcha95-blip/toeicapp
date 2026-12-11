import { useEffect, useRef, useState } from 'react'
import { markVideoPlaying } from '../lib/autoStudy'

/** 유튜브 주소에서 영상 ID 뽑기 (watch?v=, youtu.be/, shorts/, embed/, live/) */
export function youtubeId(url: string): string | null {
  const u = url.trim()
  const m =
    u.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/) ??
    u.match(/^([A-Za-z0-9_-]{11})$/)
  return m ? m[1] : null
}

export function isVideoFile(url: string) {
  return /^https?:\/\/.+\.(mp4|webm|m4v|mov)(\?.*)?$/i.test(url.trim())
}

/** 영상 시간 */
export function mmss(sec: number) {
  const s = Math.max(0, Math.round(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const p = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`
}

// ---------- 유튜브 IFrame API ----------
interface YTPlayer {
  getCurrentTime(): number
  getDuration(): number
  getPlayerState(): number
  getPlaybackRate(): number
  destroy(): void
}
interface YTNamespace {
  Player: new (el: HTMLElement, opts: Record<string, unknown>) => YTPlayer
}
declare global {
  interface Window {
    YT?: YTNamespace
    onYouTubeIframeAPIReady?: () => void
  }
}

let ytPromise: Promise<YTNamespace> | null = null
function loadYouTube(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  if (ytPromise) return ytPromise
  ytPromise = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      prev?.()
      if (window.YT) resolve(window.YT)
    }
    const s = document.createElement('script')
    s.src = 'https://www.youtube.com/iframe_api'
    s.onerror = () => {
      ytPromise = null
      reject(new Error('유튜브를 불러오지 못했어요'))
    }
    document.head.appendChild(s)
    setTimeout(() => reject(new Error('유튜브를 불러오지 못했어요')), 15000)
  })
  return ytPromise
}

/**
 * 수업 영상 플레이어. 재생하는 동안 1초씩 시청 시간을 세고, 15초마다·멈출 때·나갈 때 onProgress로 보내요.
 * (빨리감기로 건너뛴 부분은 시청 시간에 들어가지 않아요)
 */
export function VideoPlayer({ url, startAt, onProgress, onLive }: {
  url: string; startAt: number; onProgress: (addSeconds: number, duration: number, pos: number) => void
  /** 1초마다: 아직 저장 안 한 시청 시간, 영상 길이 (화면의 시청률을 바로바로 올리려고) */
  onLive?: (pendingSeconds: number, duration: number) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const vid = useRef<HTMLVideoElement>(null)
  const pending = useRef(0)
  const cb = useRef(onProgress)
  cb.current = onProgress
  const live = useRef(onLive)
  live.current = onLive
  const [err, setErr] = useState('')
  const yt = youtubeId(url)
  const file = !yt && isVideoFile(url)

  useEffect(() => {
    let player: YTPlayer | null = null
    let dur = 0
    let pos = 0
    let alive = true
    const flush = () => {
      if (pending.current >= 1) {
        const add = pending.current
        pending.current = 0
        cb.current(add, dur, pos)
      }
    }
    // 1초마다: 재생 중이면 시청 시간 +1초 (재생 속도 반영)
    const tick = setInterval(() => {
      if (player) {
        try {
          dur = player.getDuration() || dur
          pos = player.getCurrentTime() || pos
          if (player.getPlayerState() === 1) {
            pending.current += Math.min(player.getPlaybackRate() || 1, 2)
            markVideoPlaying()
          }
        } catch {
          /* 준비 전 */
        }
      } else if (vid.current) {
        const v = vid.current
        dur = Number.isFinite(v.duration) ? v.duration : dur
        pos = v.currentTime
        if (!v.paused && !v.ended) {
          pending.current += Math.min(v.playbackRate || 1, 2)
          markVideoPlaying()
        }
      }
      live.current?.(pending.current, dur)
    }, 1000)
    const saver = setInterval(flush, 15000)
    const onHide = () => document.visibilityState === 'hidden' && flush()
    document.addEventListener('visibilitychange', onHide)

    if (yt && box.current) {
      const el = document.createElement('div')
      box.current.innerHTML = ''
      box.current.appendChild(el)
      loadYouTube()
        .then((YT) => {
          if (!alive) return
          player = new YT.Player(el, {
            videoId: yt,
            width: '100%',
            height: '100%',
            playerVars: { start: Math.max(0, Math.floor(startAt) - 2), rel: 0, playsinline: 1, modestbranding: 1 },
            events: {
              onStateChange: (e: { data: number }) => {
                // 멈춤(2)·끝(0)일 때 바로 저장
                if (e.data === 2 || e.data === 0) flush()
              },
            },
          })
        })
        .catch((e: Error) => alive && setErr(e.message))
    }
    return () => {
      alive = false
      clearInterval(tick)
      clearInterval(saver)
      document.removeEventListener('visibilitychange', onHide)
      flush()
      try {
        player?.destroy()
      } catch {
        /* 무시 */
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url])

  if (!url.trim()) return null
  if (!yt && !file)
    return (
      <div className="notice">
        이 영상은 앱 안에서 재생할 수 없어요. <a href={url} target="_blank" rel="noreferrer">새 창에서 열기</a> (이 경우 시청 기록이 남지 않아요)
      </div>
    )
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="video-box">
        {yt ? (
          <div ref={box} style={{ width: '100%', height: '100%' }} />
        ) : (
          <video
            ref={vid}
            src={url}
            controls
            playsInline
            preload="metadata"
            onLoadedMetadata={(e) => {
              if (startAt > 3) e.currentTarget.currentTime = startAt - 2
            }}
            onPause={() => {
              const v = vid.current
              if (v && pending.current > 0) {
                const add = pending.current
                pending.current = 0
                cb.current(add, v.duration || 0, v.currentTime)
              }
            }}
          />
        )}
      </div>
      {err && (
        <div className="error">
          {err}. <a href={url} target="_blank" rel="noreferrer">유튜브에서 열기</a> (유튜브에서 보면 시청 기록이 남지 않아요. 잠시 뒤 새로고침해서 앱 안에서 봐 주세요)
        </div>
      )}
    </div>
  )
}
