import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

// npm run dev:lan で、スマホや Quest から https で開けるようにする（WebXR とカメラは https が必要）
export default defineConfig(({ mode }) => ({
  plugins: mode === 'lan' ? [react(), basicSsl()] : [react()],
  server:
    mode === 'lan'
      ? { host: true, allowedHosts: ['.trycloudflare.com'] }
      : undefined,
}));
