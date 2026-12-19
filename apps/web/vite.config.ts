import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    // The web app calls /api/*; in dev, Vite forwards those calls to the Hono server.
    proxy: { '/api': 'http://localhost:8787' },
  },
});
