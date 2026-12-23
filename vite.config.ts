import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { unlinkSync } from 'node:fs';
import { resolve } from 'node:path';

export default defineConfig(({ mode }) => ({
  build: { outDir: mode === 'android' ? 'dist-android' : 'dist' },
  plugins: [
    react(),
    {
      name: 'omit-unused-legacy-models',
      apply: 'build',
      closeBundle() {
        // These legacy models are not referenced at runtime; source assets remain untouched.
        const output = resolve(mode === 'android' ? 'dist-android' : 'dist', 'assets/models');
        for (const name of ['rabbits_6breeds.glb', 'watermill-t3.glb', 'timber-cottage-t3.glb', 'stone-guildhall.glb', 'iron-lantern.glb']) {
          try { unlinkSync(resolve(output, name)); } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
          }
        }
      }
    }
  ],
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
}));
