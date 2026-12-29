/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // 머신별 설정(.env)은 저장소 루트 한 곳에만 둡니다.
  envDir: '../..',
  plugins: [react(), tailwindcss()],
  server: { port: 5173, strictPort: true },
  worker: { format: 'es' },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
