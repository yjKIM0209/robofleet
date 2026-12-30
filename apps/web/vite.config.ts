/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  // 머신별 설정(.env)은 저장소 루트 한 곳에만 둡니다.
  envDir: '../..',
  plugins: [react(), tailwindcss()],
  resolve: {
    // @/ = src/, @protocol/ = 저장소 루트 protocol/ (계약 파일 · 골든 샘플). tsconfig.app.json paths와 같게 둡니다.
    alias: [
      { find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
      { find: '@protocol', replacement: fileURLToPath(new URL('../../protocol', import.meta.url)) },
    ],
  },
  server: { port: 5173, strictPort: true },
  worker: { format: 'es' },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
