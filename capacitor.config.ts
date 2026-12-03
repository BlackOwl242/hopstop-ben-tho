import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.cozytoy.bunnycartjam',
  appName: 'Bunny Cart Jam',
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  }
};

export default config;
