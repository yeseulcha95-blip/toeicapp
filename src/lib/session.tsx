import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api } from './api'
import type { Profile } from './types'

interface SessionValue {
  user: Profile | null
  loading: boolean
  setUser: (u: Profile | null) => void
  refresh: () => Promise<void>
}

const Ctx = createContext<SessionValue>({ user: null, loading: true, setUser: () => {}, refresh: async () => {} })

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const refresh = useCallback(async () => {
    setUser(await api.currentUser())
  }, [])
  useEffect(() => {
    refresh().finally(() => setLoading(false))
  }, [refresh])
  // 앱 출석: 학생이 로그인해 앱에 들어오면 버튼 없이 자동으로 (재원생이 아니면 조용히 넘어가요)
  useEffect(() => {
    if (user?.role !== 'student') return
    const go = () => { api.checkIn().catch(() => {}) }
    go()
    const onVis = () => { if (document.visibilityState === 'visible') go() } // 자정 넘겨 다시 열었을 때
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [user?.id, user?.role])
  return <Ctx.Provider value={{ user, loading, setUser, refresh }}>{children}</Ctx.Provider>
}

export const useSession = () => useContext(Ctx)
