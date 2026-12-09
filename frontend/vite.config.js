import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'
import path from 'path'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  root: process.cwd(),
  server: {
    fs: {
      strict: false,
    },
    // CTO FIX (E22, 2026-12-09): no /api proxy meant local `npm run dev` returned Vite's
    // HTML for every API call ("Unexpected token '<'" on all Sidekick/Admin features).
    // Run the API locally with `npm run dev` inside backend/ (listens on :3001).
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
})