import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { pages } from './pages.ts'

export default defineConfig({
  plugins: [react(), tailwindcss(), pages()],
  server: {
    proxy: {
      '/api': 'http://localhost:3001'
    }
  }
})
