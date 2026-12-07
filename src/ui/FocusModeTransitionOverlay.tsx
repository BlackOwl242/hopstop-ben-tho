import React from 'react';
import { AppLanguage, tr } from '../i18n/locale';

export interface FocusModeTransitionState {
  phase: 'entering' | 'loading' | 'exiting';
  targetHighContrast: boolean;
  progressPct: number;
}

interface FocusModeTransitionOverlayProps {
  lang?: AppLanguage;
  transition: FocusModeTransitionState | null;
}

/**
 * Pure GPU-Composited (60 FPS, zero backdrop-blur) Loading Transition Curtain
 * masking the diorama rebuild + WebGL shader pre-compilation when switching
 * between Full Color Storybook World and High-Contrast Focus Mode!
 */
export const FocusModeTransitionOverlay: React.FC<FocusModeTransitionOverlayProps> = ({
  lang = 'vi',
  transition
}) => {
  if (!transition) return null;

  const { phase, targetHighContrast, progressPct } = transition;
  const isExiting = phase === 'exiting';
  const isEntering = phase === 'entering';

  const curtainClass = isEntering
    ? 'focus-curtain-in'
    : isExiting
      ? 'focus-curtain-out'
      : 'opacity-100';

  const cardClass = isEntering
    ? 'focus-card-in'
    : isExiting
      ? 'focus-card-out'
      : 'opacity-100 scale-100';

  return (
    <div
      data-testid="focus-mode-transition"
      data-phase={phase}
      data-target={targetHighContrast ? 'high-contrast' : 'full-color'}
      className={`pointer-events-auto fixed inset-0 z-[60] flex items-center justify-center overflow-hidden p-5 select-none ${curtainClass}`}
      aria-live="polite"
      aria-busy={phase !== 'exiting'}
      style={{
        background: targetHighContrast
          ? 'radial-gradient(ellipse at 50% 42%, #F8F8F5 0%, #E7E7E1 58%, #D3D3CB 100%)'
          : 'radial-gradient(ellipse at 50% 42%, #FFFDF8 0%, #FFEED4 56%, #DDF4E2 100%)'
      }}
    >
      {/* Soft Diagonal Accent Ribbon Sweep (pure CSS transform, 0 blur!) */}
      <div
        className="pointer-events-none absolute -inset-x-24 top-1/2 h-44 -translate-y-1/2 -rotate-6 opacity-35"
        style={{
          background: targetHighContrast
            ? 'linear-gradient(90deg, transparent 0%, #2B2B2B 35%, #5A5A56 65%, transparent 100%)'
            : 'linear-gradient(90deg, transparent 0%, #FF8BA7 28%, #FFD84D 52%, #4CD97B 76%, transparent 100%)'
        }}
      />

      {/* Compact Mobile-Safe Storybook Loading Card */}
      <div
        className={`relative flex w-full max-w-[300px] flex-col items-center rounded-[28px] border-[3px] px-5 py-5 text-center ${cardClass}`}
        style={{
          background: targetHighContrast ? '#FAF9F6' : '#FFFDF8',
          borderColor: targetHighContrast ? '#2B2B2B' : '#5C3B28',
          boxShadow: targetHighContrast
            ? '0 7px 0 #BDBDB4, 0 18px 34px -10px rgba(24, 24, 22, 0.24)'
            : '0 7px 0 #D8BE9E, 0 18px 34px -10px rgba(76, 48, 30, 0.26)'
        }}
      >
        {/* Top Mode Pill */}
        <div
          className="-mt-9 mb-3 rounded-2xl border-[2.5px] px-4 py-1 text-[11.5px] font-black tracking-wide text-white"
          style={{
            background: targetHighContrast ? '#2B2B2B' : '#FF8BA7',
            borderColor: targetHighContrast ? '#171717' : '#5C3B28',
            boxShadow: targetHighContrast ? '0 3.5px 0 #141414' : '0 3.5px 0 #D96885'
          }}
        >
          {targetHighContrast
            ? tr(lang, 'HIGH-CONTRAST MODE', 'TƯƠNG PHẢN CAO')
            : tr(lang, 'FULL COLOR WORLD', 'TOÀN CẢNH MÀU SẮC')}
        </div>

        {/* Visual Color <-> High-Contrast Switching Track */}
        <div
          className="relative mb-3.5 flex h-16 w-full items-center justify-between overflow-hidden rounded-2xl border-2 px-3.5"
          style={{
            borderColor: targetHighContrast ? '#CBCBC2' : '#E2C89E',
            background: targetHighContrast
              ? 'linear-gradient(90deg, #FFF5E4 0%, #ECECE7 48%, #DFDFD8 100%)'
              : 'linear-gradient(90deg, #E6E6E0 0%, #FFF7E8 52%, #E5FAEC 100%)'
          }}
        >
          {/* Dashed road guide */}
          <div className="pointer-events-none absolute inset-x-10 bottom-3 border-b-2 border-dashed border-[#8E7A68]/45" />

          {/* Origin Mode Emblem */}
          <div
            className={`relative z-10 flex h-10 w-10 items-center justify-center rounded-full border-2 shadow-sm transition-transform duration-300 ${
              progressPct >= 70 ? 'scale-90 opacity-65' : 'scale-100'
            }`}
            style={{
              borderColor: '#5C3B28',
              background: targetHighContrast
                ? 'conic-gradient(#FF5A7E, #FFD43B, #38D390, #3898FF, #A264FF, #FF5A7E)'
                : '#2B2B2B'
            }}
          >
            {targetHighContrast ? (
              <span className="h-3.5 w-3.5 rounded-full border-2 border-[#5C3B28] bg-[#FFFDF8]" />
            ) : (
              <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true">
                <circle cx="12" cy="12" r="9" fill="#2B2B2B" stroke="#FFFFFF" strokeWidth="2.2" />
                <path d="M12 3A9 9 0 0 1 12 21Z" fill="#FFFFFF" />
              </svg>
            )}
          </div>

          {/* Animated Hopping Bunny Courier */}
          <div className="focus-bunny-hop relative z-10 flex items-center gap-1">
            <img
              src="/assets/sprites/bunny_yellow.png"
              alt=""
              className="h-11 w-11 object-contain drop-shadow"
            />
          </div>

          {/* Destination Mode Emblem */}
          <div
            className={`relative z-10 flex h-10 w-10 items-center justify-center rounded-full border-2 shadow-sm transition-transform duration-300 ${
              progressPct >= 70 ? 'scale-110 ring-2 ring-[#FFD84D]' : 'scale-95 opacity-80'
            }`}
            style={{
              borderColor: targetHighContrast ? '#2B2B2B' : '#5C3B28',
              background: targetHighContrast
                ? '#2B2B2B'
                : 'conic-gradient(#FF5A7E, #FFD43B, #38D390, #3898FF, #A264FF, #FF5A7E)'
            }}
          >
            {targetHighContrast ? (
              <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true">
                <circle cx="12" cy="12" r="9" fill="#2B2B2B" stroke="#FFFFFF" strokeWidth="2.2" />
                <path d="M12 3A9 9 0 0 1 12 21Z" fill="#FFFFFF" />
              </svg>
            ) : (
              <span className="h-3.5 w-3.5 rounded-full border-2 border-[#5C3B28] bg-[#FFFDF8]" />
            )}
          </div>
        </div>

        {/* Title + Concise Hint */}
        <h2
          className="text-[15.5px] font-black leading-snug"
          style={{ color: targetHighContrast ? '#242422' : '#4A2812' }}
        >
          {targetHighContrast
            ? tr(lang, 'Switching to High-Contrast...', 'Đang chuyển Tương phản cao...')
            : tr(lang, 'Restoring Full Color World...', 'Đang khôi phục Màu sắc...')}
        </h2>
        <p
          className="mt-1 text-[11.5px] font-bold leading-snug"
          style={{ color: targetHighContrast ? '#5E5E58' : '#7B5740' }}
        >
          {targetHighContrast
            ? tr(
                lang,
                'Hiding scenery & FX to keep cars and bunnies sharp',
                'Ẩn màu cảnh & hiệu ứng để tập trung xe và thỏ'
              )
            : tr(
                lang,
                'Bringing back the cozy village, weather & effects',
                'Bật lại làng thỏ, thời tiết và hiệu ứng sinh động'
              )}
        </p>

        {/* Smooth Candy Progress Bar */}
        <div
          className="mt-3.5 h-3.5 w-full overflow-hidden rounded-full border-2 p-0.5"
          style={{
            borderColor: targetHighContrast ? '#2B2B2B' : '#5C3B28',
            background: targetHighContrast ? '#E4E4DC' : '#F3E5CF'
          }}
        >
          <div
            className="subway-progress-stripes h-full rounded-full transition-[width] duration-200 ease-out"
            style={{
              width: `${Math.max(12, Math.min(100, progressPct))}%`,
              backgroundColor: targetHighContrast ? '#2E2E2B' : '#4CD97B'
            }}
          />
        </div>
      </div>
    </div>
  );
};
