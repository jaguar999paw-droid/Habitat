import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Ports are env-configurable so Habitat can coexist with other local services.
//   VITE_PORT=3100 VITE_API_TARGET=http://localhost:3001 npm run dev
export default defineConfig({
  plugins: [react()],
  server: {
    port: Number(process.env.VITE_PORT) || 3000,
    proxy: {
      '/api': {
        target: process.env.VITE_API_TARGET || 'http://localhost:3001',
        changeOrigin: true,
      }
    }
  }
})
