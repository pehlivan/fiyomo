import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Two pages: the public landing page at / and the app at /app/.
export default defineConfig({
  build: {
    // Bundles go to /static so they never mix with the brand files in public/assets.
    assetsDir: 'static',
    rollupOptions: {
      input: {
        landing: resolve(import.meta.dirname, 'index.html'),
        app: resolve(import.meta.dirname, 'app/index.html'),
  gizlilik: resolve(import.meta.dirname, 'gizlilik/index.html'),
  kosullar: resolve(import.meta.dirname, 'kosullar/index.html'),
  admin: resolve(import.meta.dirname, 'admin/index.html'),
  growth: resolve(import.meta.dirname, 'growth/index.html')
      }
    }
  }
});
