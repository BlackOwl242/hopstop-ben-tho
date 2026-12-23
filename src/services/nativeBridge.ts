import { Capacitor } from '@capacitor/core';

export type HapticStyle = 'light' | 'medium' | 'heavy' | 'warning';

export const PRIVACY_POLICY_URL =
  import.meta.env.VITE_PRIVACY_POLICY_URL || 'https://hopstop-ben-tho.vercel.app/privacy';

export const SUPPORT_URL =
  import.meta.env.VITE_SUPPORT_URL || 'https://hopstop-ben-tho.vercel.app/support';

export function isNativeMobilePlatform(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function getNativePlatform(): 'android' | 'ios' | 'web' {
  try {
    const p = Capacitor.getPlatform();
    if (p === 'android' || p === 'ios') return p;
    return 'web';
  } catch {
    return 'web';
  }
}

export function isLowMemoryMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { deviceMemory?: number };
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4) return true;
  if (getNativePlatform() === 'ios') return true;
  return false;
}

export async function initNativeShell(onAndroidBackButton: () => boolean): Promise<() => void> {
  if (!isNativeMobilePlatform()) return () => {};

  const cleanups: Array<() => void> = [];

  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar');
    await StatusBar.setOverlaysWebView({ overlay: true });
    await StatusBar.setStyle({ style: Style.Light });
  } catch {
    // Ignore on platforms where StatusBar plugin is unavailable
  }

  try {
    const { SplashScreen } = await import('@capacitor/splash-screen');
    await SplashScreen.hide();
  } catch {
    // Ignore
  }

  try {
    const { App: CapApp } = await import('@capacitor/app');
    const listener = await CapApp.addListener('backButton', () => {
      const handled = onAndroidBackButton();
      if (!handled) {
        CapApp.minimizeApp().catch(() => {
          CapApp.exitApp().catch(() => {});
        });
      }
    });
    cleanups.push(() => {
      listener.remove().catch(() => {});
    });
  } catch {
    // Ignore
  }

  return () => {
    cleanups.forEach(fn => fn());
  };
}

export async function triggerNativeHaptic(style: HapticStyle): Promise<boolean> {
  if (!isNativeMobilePlatform()) return false;
  try {
    const { Haptics, ImpactStyle, NotificationType } = await import('@capacitor/haptics');
    if (style === 'warning') {
      await Haptics.notification({ type: NotificationType.Warning });
    } else if (style === 'heavy') {
      await Haptics.impact({ style: ImpactStyle.Heavy });
    } else if (style === 'medium') {
      await Haptics.impact({ style: ImpactStyle.Medium });
    } else {
      await Haptics.impact({ style: ImpactStyle.Light });
    }
    return true;
  } catch {
    return false;
  }
}

export function openExternalUrl(url: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.open(url, '_blank', 'noopener,noreferrer');
  } catch {
    window.location.href = url;
  }
}
