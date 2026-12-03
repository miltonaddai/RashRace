import { defineConfig } from 'vite';

export default defineConfig({
  envDir: '..',
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 2500 },
  server: { port: 5173 },
});
