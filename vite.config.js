import react from '@vitejs/plugin-react'
import { env } from 'node:process'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  define: {
    __YATUT_DEPLOYMENT_ENV__: JSON.stringify(env.VERCEL_ENV || 'local'),
  },
})
