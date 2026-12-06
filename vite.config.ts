import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // 同じ Wi-Fi のスマホから開けるようにする（カメラと向きセンサーは HTTPS が必要なので、それは Vercel の URL で確かめる）
  server: { host: true },
})
