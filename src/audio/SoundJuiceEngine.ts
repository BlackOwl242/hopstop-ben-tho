import { isNativeMobilePlatform, triggerNativeHaptic } from '../services/nativeBridge';

const IS_NATIVE_PLATFORM = isNativeMobilePlatform();
const MAX_ACTIVE_VOICES = 8;

/**
 * Procedural Polyphonic WebAudio Synthesizer & Tactile Haptics Engine
 * Produces warm marimba/toy-pop pentatonic scales, wooden knocks, whistles, and fanfare
 * with zero-allocation web haptics + voice-polyphony protection so rapid multi-car taps never stutter!
 */
class SoundJuiceEngine {
  private ctx: AudioContext | null = null;
  private lastVibrateMs = 0;
  private lastDispatchAudioMs = 0;
  private lastSeatedAudioMs = 0;
  private activeVoices = 0;
  public soundEnabled = true;
  public hapticsEnabled = true;

  // C Major Pentatonic Scale across 2.5 octaves (C5 -> G7) for joyful combo escalation!
  private readonly pentatonicHz = [
    523.25, 587.33, 659.25, 783.99, 880.0,
    1046.5, 1174.66, 1318.51, 1567.98, 1760.0,
    2093.0, 2349.32
  ];

  private ensureContext(): AudioContext | null {
    if (!this.soundEnabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /** Pre-warms AudioContext on Play button / UI tap so the first car dispatch has ZERO audio init stall! */
  public warmUp(): void {
    this.ensureContext();
  }

  public stopVibrate(): void {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(0);
      } catch {
        // Ignore on unsupported browsers
      }
    }
  }

  public setSoundEnabled(enabled: boolean): void {
    this.soundEnabled = enabled;
    if (enabled) {
      this.warmUp();
      this.playTone(587.33, 0.08, 'triangle', 0.14, 0, 783.99);
    }
  }

  public setHapticsEnabled(enabled: boolean): void {
    this.hapticsEnabled = enabled;
    if (!enabled) {
      this.stopVibrate();
      this.playTone(320, 0.06, 'sine', 0.10, 0, 240);
    } else {
      this.lastVibrateMs = 0;
      this.vibrate(18);
      this.playTone(480, 0.07, 'triangle', 0.12, 0, 640);
    }
  }

  public vibrate(pattern: number | number[]): void {
    if (!this.hapticsEnabled) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    // Throttle haptics IPC cleanly so rapid consecutive car dispatches never block mobile Chromium's main thread!
    if (now - this.lastVibrateMs < 140) return;
    this.lastVibrateMs = now;

    if (IS_NATIVE_PLATFORM) {
      const style = Array.isArray(pattern)
        ? pattern[0] >= 16
          ? 'warning'
          : 'medium'
        : pattern >= 14
        ? 'medium'
        : 'light';
      void triggerNativeHaptic(style);
      return;
    }

    // Synchronous zero-Promise web path (avoids per-tap Promise + microtask churn!)
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore on unsupported browsers
      }
    }
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.16,
    delaySec = 0,
    slideToFreq?: number
  ): void {
    if (this.activeVoices >= MAX_ACTIVE_VOICES) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideToFreq) {
      osc.frequency.exponentialRampToValueAtTime(slideToFreq, now + duration);
    }

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    this.activeVoices++;
    osc.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // Already disconnected
      }
    };
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playDispatchCart(): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.vibrate(10);
    if (now - this.lastDispatchAudioMs < 48) return;
    this.lastDispatchAudioMs = now;
    this.playTone(340, 0.11, 'triangle', 0.18, 0, 520);
  }

  public playRotatorTurn(): void {
    this.vibrate(14);
    // Crisp mechanical 90-degree turntable snap-whirl!
    this.playTone(440, 0.07, 'triangle', 0.16, 0, 660);
    this.playTone(660, 0.08, 'sine', 0.14, 0.055, 880);
  }

  public playEmergencySiren(): void {
    this.vibrate([16, 28, 16]);
    // Cheerful two-tone toy rescue siren chime ("wee-woo!")
    this.playTone(740, 0.13, 'triangle', 0.17, 0, 988);
    this.playTone(988, 0.14, 'triangle', 0.16, 0.12, 740);
  }

  public playBlockedBump(): void {
    this.vibrate([18, 30, 18]);
    // Comical wooden 'bonk-bonk'
    this.playTone(165, 0.09, 'triangle', 0.22, 0, 115);
    this.playTone(145, 0.11, 'triangle', 0.18, 0.08, 98);
  }

  public playBunnySeated(comboIndex: number): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    // Skip per-bunny vibrator IPC & cap rapid multi-car boarding chimes to 1 per 60ms!
    if (now - this.lastSeatedAudioMs < 60) return;
    this.lastSeatedAudioMs = now;
    const hz = this.pentatonicHz[Math.min(comboIndex, this.pentatonicHz.length - 1)];
    this.playTone(hz, 0.13, 'sine', 0.15, 0, hz * 1.06);
  }

  public playCartDeparted(): void {
    this.vibrate([12, 25, 20]);
    this.playTone(659.25, 0.16, 'triangle', 0.15, 0);
    this.playTone(880.0, 0.22, 'sine', 0.16, 0.06);
  }

  public playBoosterActivate(): void {
    this.vibrate(22);
    this.playTone(523.25, 0.12, 'sine', 0.16, 0, 783.99);
    this.playTone(783.99, 0.18, 'triangle', 0.16, 0.08, 1174.66);
  }

  public playLevelVictory(): void {
    this.vibrate([25, 40, 25, 40, 60]);
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.28, 'triangle', 0.17, idx * 0.085);
    });
  }
}

export const soundJuice = new SoundJuiceEngine();
