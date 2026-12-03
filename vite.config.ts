import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5188,
    strictPort: false,
    allowedHosts: true,
    watch: {
      ignored: ['**/public/assets/models/**']
    }
  },
  preview: {
    host: '0.0.0.0',
    port: 5188,
    allowedHosts: true
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts']
  }
});
