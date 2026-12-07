import { defineConfig } from 'vite';
export default defineConfig({
  server: { port: 5317, strictPort: true },
  // three.js changes far less often than the app, so it gets its own long-cached file
  build: { target: 'es2022', rollupOptions: { output: { manualChunks: (id) => (id.includes('node_modules/three') ? 'three' : undefined) } } },
  worker: { format: 'es' },
});
