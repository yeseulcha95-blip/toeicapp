import { createDemoApi } from './demoApi'
import { createSupabaseApi } from './supabaseApi'
import type { Api } from './types'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_KEY as string | undefined

// Supabase 주소와 키가 설정되어 있으면 실제 서버, 없으면 체험 모드로 동작합니다.
export const api: Api = url && key ? createSupabaseApi(url, key) : createDemoApi()
