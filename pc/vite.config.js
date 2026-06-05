import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    proxy: {
      '/admin': {
        target: 'http://localhost:5174',
        changeOrigin: true,
      }
    }
  },
  build: {
    sourcemap: true
  }
})
