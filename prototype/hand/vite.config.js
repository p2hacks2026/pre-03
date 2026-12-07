import basicSsl from '@vitejs/plugin-basic-ssl';
import { defineConfig } from 'vite';

// スマホのブラウザは HTTPS でないとカメラを使わせないので、自己署名の証明書で HTTPS にする。
// host: true で、同じ Wi-Fi のスマホから https://(PCのIP):5174 で開ける。
export default defineConfig({
  plugins: [basicSsl()],
  server: { host: true, port: 5174 },
});
