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
  return <Ctx.Provider value={{ user, loading, setUser, refresh }}>{children}</Ctx.Provider>
}

export const useSession = () => useContext(Ctx)
