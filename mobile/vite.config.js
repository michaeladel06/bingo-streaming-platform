import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { nodePolyfills } from 'vite-plugin-node-polyfills'

export default defineConfig({
  plugins: [
    react(),
    nodePolyfills({
      globals: {
        Buffer: true,
        global: true,
        process: true,
      },
      protocolImports: true,
    }),
  ],
  resolve: {
    alias: {
      path: 'path-browserify',
      events: 'events',
      buffer: 'buffer',
    },
  },
  define: {
    'process.env.NODE_DEBUG': 'false',
  },
  server: {
    proxy: {
      '/admin': {
        target: 'http://localhost:5174',
        changeOrigin: true,
      },
    },
  },
  build: {
    sourcemap: true,
  },
})
