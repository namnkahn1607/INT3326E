import react from '@vitejs/plugin-react'
import { cwd } from 'node:process'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, cwd(), '')
  const localGeocoding = command === 'serve' && env.LOCAL_GEOCODING_PROXY === 'true'
  const cloudApi = localGeocoding ? new URL(env.VITE_API_URL) : null
  if (cloudApi && (cloudApi.protocol !== 'https:' || cloudApi.pathname.replace(/\/$/, '') !== '/v1' || cloudApi.username || cloudApi.password)) {
    throw new Error('Local geocoding proxy requires an HTTPS business API ending in /v1')
  }
  return {
    plugins: [react()],
    optimizeDeps: { include: ['@parcelflow/types'] },
    // Chỉ dev: địa chỉ qua API local dùng VIETMAP; nghiệp vụ vẫn qua API Cloud hiện có.
    // Build production giữ VITE_API_URL thật, không đóng gói địa chỉ proxy localhost.
    ...(localGeocoding && cloudApi ? {
      define: { 'import.meta.env.VITE_API_URL': JSON.stringify('/v1') },
      server: { proxy: {
        '/v1/geocoding': { target: 'http://127.0.0.1:3001', changeOrigin: false },
        '/v1': { target: cloudApi.origin, changeOrigin: true },
      } },
    } : {}),
  }
})
