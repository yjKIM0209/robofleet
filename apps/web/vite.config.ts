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
  // 5173(Vite 기본)은 다른 Vite 프로젝트와 자주 겹쳐 15173을 씁니다 (백엔드 18080과 같은 규칙)
  server: { port: 15173, strictPort: true },
  worker: { format: 'es' },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
