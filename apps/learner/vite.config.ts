import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => ({
  envDir: '../..',
  plugins: [
    react(),
    // Ảnh xem trước link (og:image) cần địa chỉ đầy đủ: lấy VITE_LEARNER_URL (không có → đường dẫn tương đối).
    {
      name: 'oe-og-base',
      transformIndexHtml: (html: string) => html.split('__OE_BASE__').join((loadEnv(mode, '../..', 'VITE_').VITE_LEARNER_URL ?? process.env.VITE_LEARNER_URL ?? '').trim().replace(/\/+$/, '')),
    },
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'OPEN-EDU Góc học tập',
        short_name: 'OPEN-EDU',
        description: 'Góc học tập cho học sinh tiểu học',
        lang: 'vi',
        theme_color: '#2f7bf6',
        background_color: '#eaf4ff',
        display: 'standalone',
        orientation: 'any',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
      // oe-sw-offline.js (public/): ảnh/âm thanh bài đã tải về + Background Sync hàng đợi (docs/PHASE6_OFFLINE.md).
      // oe-sw-push.js (public/): thông báo đẩy (SQL 23, docs/PHU_HUYNH_THONG_BAO.md).
      workbox: { globPatterns: ['**/*.{js,css,html,svg,woff2}'], navigateFallback: 'index.html', importScripts: ['oe-sw-offline.js', 'oe-sw-push.js'] },
    }),
  ],
  server: { port: 5173, host: true },
  preview: { port: 4173, host: true },
  build: { target: ['chrome87', 'safari14'], chunkSizeWarningLimit: 400 },
}));
