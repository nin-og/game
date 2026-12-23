import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    port: 5174,
    watch: {
      ignored: ['**/bevy-test/**'],
    },
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
  },
});
