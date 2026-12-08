import React from 'react';
import { GraphicsQualityMode } from '../core/types';
import { AppLanguage, tr } from '../i18n/locale';

export interface FocusModeTransitionState {
  kind?: 'focus' | 'rtx';
  phase: 'entering' | 'loading' | 'exiting';
  targetHighContrast?: boolean;
  targetQuality?: GraphicsQualityMode;
  progressPct: number;
}

interface FocusModeTransitionOverlayProps {
  lang?: AppLanguage;
  transition: FocusModeTransitionState | null;
}

/**
 * Pure GPU-Composited (60 FPS, zero backdrop-blur) Cozy Storybook Loading Transition Curtain
 * masking diorama/lighting shader pre-compilation when switching between:
 * - Full Color World <-> High-Contrast Focus Mode (`kind: 'focus'`)
 * - Graphics & Lighting Quality Tiers (`kind: 'rtx'`)
 */
export const FocusModeTransitionOverlay: React.FC<FocusModeTransitionOverlayProps> = ({
  lang = 'vi',
  transition
}) => {
  if (!transition) return null;

  const kind = transition.kind ?? 'focus';
  const { phase, progressPct } = transition;
  const isGfxKind = kind === 'rtx';
  const targetUltra = isGfxKind && transition.targetQuality === 'rtx';
  const targetHighContrast = !isGfxKind && Boolean(transition.targetHighContrast);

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

  // Always preserve the familiar warm storybook cream/pastel visual identity!
  const bgGradient = targetHighContrast
    ? 'radial-gradient(ellipse at 50% 42%, #F8F8F5 0%, #E7E7E1 58%, #D3D3CB 100%)'
    : 'radial-gradient(ellipse at 50% 42%, #FFFDF8 0%, #FFEED4 56%, #DDF4E2 100%)';

  const ribbonGradient = targetHighContrast
    ? 'linear-gradient(90deg, transparent 0%, #2B2B2B 35%, #5A5A56 65%, transparent 100%)'
    : 'linear-gradient(90deg, transparent 0%, #FF8BA7 28%, #FFD84D 52%, #4CD97B 76%, transparent 100%)';

  const pillText = isGfxKind
    ? targetUltra
      ? tr(lang, 'ULTRA GRAPHICS', 'ĐỒ HỌA SIÊU NÉT')
      : transition.targetQuality === 'smooth'
        ? tr(lang, 'SMOOTH GRAPHICS', 'ĐỒ HỌA MƯỢT')
        : tr(lang, 'HIGH GRAPHICS', 'ĐỒ HỌA ĐẸP')
    : targetHighContrast
      ? tr(lang, 'HIGH-CONTRAST MODE', 'TƯƠNG PHẢN CAO')
      : tr(lang, 'FULL COLOR WORLD', 'TOÀN CẢNH MÀU SẮC');

  const headingText = isGfxKind
    ? targetUltra
      ? tr(lang, 'Enabling Ultra Graphics...', 'Đang bật đồ họa Siêu nét...')
      : tr(lang, 'Updating Graphics Quality...', 'Đang cập nhật chất lượng đồ họa...')
    : targetHighContrast
      ? tr(lang, 'Switching to High-Contrast...', 'Đang chuyển Tương phản cao...')
      : tr(lang, 'Restoring Full Color World...', 'Đang khôi phục Màu sắc...');

  const subtitleText = isGfxKind
    ? targetUltra
      ? tr(
          lang,
          'Updating realistic lighting, soft shadows & maximum clarity',
          'Nâng cấp ánh sáng chân thực, phản chiếu & đổ bóng siêu mịn'
        )
      : tr(
          lang,
          'Adjusting shadows & resolution for steady 60 FPS',
          'Cân chỉnh đổ bóng & độ phân giải để giữ khung hình mượt mà'
        )
    : targetHighContrast
      ? tr(
          lang,
          'Hiding scenery & FX to keep cars and bunnies sharp',
          'Ẩn màu cảnh & hiệu ứng để tập trung xe và thỏ'
        )
      : tr(
          lang,
          'Bringing back the cozy village, weather & effects',
          'Bật lại làng thỏ, thời tiết và hiệu ứng sinh động'
        );

  return (
    <div
      data-testid="focus-mode-transition"
      data-kind={kind}
      data-phase={phase}
      data-target={isGfxKind ? (transition.targetQuality ?? 'high') : targetHighContrast ? 'high-contrast' : 'full-color'}
      className={`pointer-events-auto fixed inset-0 z-[60] flex items-center justify-center overflow-hidden p-5 select-none ${curtainClass}`}
      aria-live="polite"
      aria-busy={phase !== 'exiting'}
      style={{ background: bgGradient }}
    >
      {/* Soft Diagonal Accent Ribbon Sweep (pure CSS transform, 0 blur!) */}
      <div
        className="pointer-events-none absolute -inset-x-24 top-1/2 h-44 -translate-y-1/2 -rotate-6 opacity-35"
        style={{ background: ribbonGradient }}
      />

      {/* Familiar Cozy Storybook Cream Loading Card */}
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
          {pillText}
        </div>

        {/* Visual Switching Track with Hopping Bunny */}
        <div
          className="relative mb-3.5 flex h-16 w-full items-center justify-between overflow-hidden rounded-2xl border-2 px-3.5"
          style={{
            borderColor: targetHighContrast ? '#CBCBC2' : '#E2C89E',
            background: targetHighContrast
              ? 'linear-gradient(90deg, #FFF5E4 0%, #ECECE7 48%, #DFDFD8 100%)'
              : 'linear-gradient(90deg, #FFF5E4 0%, #FFF9EE 52%, #E8FAEE 100%)'
          }}
        >
          <div className="pointer-events-none absolute inset-x-10 bottom-3 border-b-2 border-dashed border-[#8E7A68]/45" />

          {/* Origin Emblem */}
          <div
            className={`relative z-10 flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#5C3B28] shadow-sm transition-transform duration-300 ${
              progressPct >= 70 ? 'scale-90 opacity-65' : 'scale-100'
            }`}
            style={{
              background: isGfxKind
                ? '#FFF6D6'
                : targetHighContrast
                  ? 'conic-gradient(#FF5A7E, #FFD43B, #38D390, #3898FF, #A264FF, #FF5A7E)'
                  : '#2B2B2B'
            }}
          >
            {isGfxKind ? (
              <svg viewBox="0 0 24 24" className="h-5 w-5 text-[#5C3B28]" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="12" r="4" fill="#FFD84D" />
                <path d="M12 3v2M12 19v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M3 12h2M19 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
              </svg>
            ) : targetHighContrast ? (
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

          {/* Destination Emblem */}
          <div
            className={`relative z-10 flex h-10 w-10 items-center justify-center rounded-full border-2 shadow-sm transition-transform duration-300 ${
              progressPct >= 70 ? 'scale-110 ring-2 ring-[#FFD84D]' : 'scale-95 opacity-80'
            }`}
            style={{
              borderColor: targetHighContrast ? '#2B2B2B' : '#5C3B28',
              background: isGfxKind
                ? targetUltra
                  ? '#FFD84D'
                  : '#E8F7EE'
                : targetHighContrast
                  ? '#2B2B2B'
                  : 'conic-gradient(#FF5A7E, #FFD43B, #38D390, #3898FF, #A264FF, #FF5A7E)'
            }}
          >
            {isGfxKind ? (
              <svg viewBox="0 0 24 24" className="h-5 w-5 text-[#5C3B28]" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="4" width="18" height="12" rx="2.5" fill="#FFFDF8" />
                <path d="M8 20h8M12 16v4" />
              </svg>
            ) : targetHighContrast ? (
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
          {headingText}
        </h2>
        <p
          className="mt-1 text-[11.5px] font-bold leading-snug"
          style={{ color: targetHighContrast ? '#5E5E58' : '#7B5740' }}
        >
          {subtitleText}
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
