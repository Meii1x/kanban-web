import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, 'BACKEND_')
  return {
    plugins: [react()],
    server: {
      // ส่งต่อ /api ไป backend ให้ browser เห็นเป็นที่อยู่เดียวกัน (ไม่ติด CORS และ cookie ไม่หาย)
      proxy: { '/api': env.BACKEND_URL || 'http://127.0.0.1:8000' },
    },
  }
})
