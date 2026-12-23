import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const serverDir = fileURLToPath(new URL('../server/', import.meta.url));
const { API_PORT = '4000' } = loadEnv('development', serverDir, 'API_PORT');
const target = process.env.VITE_DEV_API || `http://127.0.0.1:${API_PORT}`;

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': target,
      '/socket.io': { target, ws: true },
    },
  },
});
