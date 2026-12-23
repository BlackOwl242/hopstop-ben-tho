import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Hopstop: Bunny Jam — Capacitor Native Configuration (Android & iOS)
 *
 * IMPORTANT BEFORE FIRST GOOGLE PLAY UPLOAD:
 * Once uploaded to Google Play Console, `appId` can NEVER be changed.
 * Change `com.hopstop.bunnyjam` below if you prefer your own reverse-domain ID
 * (and update `android/app/build.gradle` applicationId to match).
 */
const config: CapacitorConfig = {
  appId: 'com.hopstop.bunnyjam',
  appName: 'Hopstop: Bunny Jam',
  webDir: 'dist-android',
  server: {
    androidScheme: 'https',
    iosScheme: 'capacitor'
  },
  android: {
    backgroundColor: '#FBF6EE',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false
  },
  ios: {
    backgroundColor: '#FBF6EE',
    contentInset: 'never',
    limitsNavigationsToAppBoundDomains: true
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 900,
      launchAutoHide: true,
      backgroundColor: '#FFFBF5',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false
    },
    StatusBar: {
      style: 'LIGHT',
      overlaysWebView: true,
      backgroundColor: '#FFFBF5'
    }
  }
};

export default config;
