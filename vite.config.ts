import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base './' : 어떤 주소(하위 폴더 포함)에 올려도 동작하도록 상대 경로로 빌드합니다.
export default defineConfig({
  base: './',
  plugins: [react()],
})
