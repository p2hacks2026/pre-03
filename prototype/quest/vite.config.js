import basicSsl from '@vitejs/plugin-basic-ssl';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Quest のブラウザで WebXR を使うには https が必要。LAN の中で開けるように host: true にする。
// 本体の見本の宇宙（src/sample.ts）と数字（src/config.ts）をそのまま使うため、リポジトリの一番上まで読めるようにする。
// 同じ Wi-Fi にいないときは Cloudflare のトンネル（https://〜.trycloudflare.com）から開けるようにする。
export default defineConfig({
  plugins: [react(), basicSsl()],
  server: { host: true, port: 5175, fs: { allow: ['../..'] }, allowedHosts: ['.trycloudflare.com'] },
});
