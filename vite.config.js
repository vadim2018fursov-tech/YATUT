import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  define: {
    __YATUT_DEPLOYMENT_ENV__: JSON.stringify(process.env.VERCEL_ENV || 'local'),
  },
  define: {
    __YATUT_DEPLOYMENT_ENV__: JSON.stringify(process.env.VERCEL_ENV || 'local'),
  },
})
