import React from 'react';
import { AppLanguage, SEASON_EN_LABELS, getWorldTitle, tr } from '../i18n/locale';
import {
  resolveSeasonForLevel,
  resolveWorldThemeForLevel,
  SeasonConfig
} from '../themes/WorldThemeRegistry';
import { WeatherArtIcon } from './GameIcons';

export interface CloudTransitionState {
  phase: 'entering' | 'holding' | 'exiting';
  targetLevel: number;
  seasonOverride?: SeasonConfig | null;
}

interface CloudTransitionOverlayProps {
  lang?: AppLanguage;
  transition: CloudTransitionState | null;
}

interface SoftPlumeSpec {
  left: string;
  top: string;
  w: string;
  h: string;
  opacity: number;
}

const REAR_MIST_PLUMES: SoftPlumeSpec[] = [
  { left: '-18%', top: '-12%', w: '68%', h: '48%', opacity: 0.92 },
  { left: '28%', top: '-16%', w: '72%', h: '52%', opacity: 0.90 },
  { left: '62%', top: '-8%', w: '62%', h: '48%', opacity: 0.88 },
  { left: '-20%', top: '26%', w: '76%', h: '54%', opacity: 0.95 },
  { left: '22%', top: '22%', w: '82%', h: '58%', opacity: 0.96 },
  { left: '58%', top: '30%', w: '68%', h: '52%', opacity: 0.92 },
  { left: '-14%', top: '64%', w: '72%', h: '52%', opacity: 0.94 },
  { left: '34%', top: '68%', w: '78%', h: '50%', opacity: 0.92 }
];

const FRONT_CUMULUS_PLUMES: SoftPlumeSpec[] = [
  { left: '-12%', top: '2%', w: '58%', h: '40%', opacity: 0.96 },
  { left: '38%', top: '-4%', w: '64%', h: '44%', opacity: 0.95 },
  { left: '-16%', top: '38%', w: '66%', h: '46%', opacity: 0.98 },
  { left: '26%', top: '32%', w: '74%', h: '50%', opacity: 0.98 },
  { left: '62%', top: '42%', w: '60%', h: '44%', opacity: 0.94 },
  { left: '-8%', top: '72%', w: '64%', h: '44%', opacity: 0.96 },
  { left: '42%', top: '74%', w: '68%', h: '46%', opacity: 0.95 }
];

/**
 * Full-screen cinema-soft volumetric mist & painterly cumulus cloud-wipe transition
 * (zero hard vector strokes or flat geometric bubbles — pure feathered atmospheric light!).
 */
export const CloudTransitionOverlay: React.FC<CloudTransitionOverlayProps> = ({
  lang = 'en',
  transition
}) => {
  if (!transition) return null;

  const { phase, targetLevel, seasonOverride } = transition;
  const destTheme = resolveWorldThemeForLevel(targetLevel);
  const destSeason = seasonOverride ?? resolveSeasonForLevel(targetLevel);
  const cleanWorldName = getWorldTitle(lang, targetLevel, destTheme.viTitle);

  const isEntering = phase === 'entering';
  const isHolding = phase === 'holding';
  const isExiting = phase === 'exiting';

  const layerAnimBack = isEntering
    ? 'cloud-bank-in-slow'
    : isHolding
      ? 'cloud-bank-hold'
      : 'cloud-bank-out-slow';

  const layerAnimFront = isEntering
    ? 'cloud-bank-in-fast'
    : isHolding
      ? 'cloud-bank-hold'
      : 'cloud-bank-out-fast';

  const cardAnim = isExiting ? 'cloud-banner-out' : 'cloud-banner-in';

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-50 overflow-hidden select-none"
      aria-live="polite"
      aria-label={tr(lang, `Driving to Level ${targetLevel}`, `Đang lái xe sang Màn ${targetLevel}`)}
    >
      {/* 1. Soft Luminous Atmospheric Sky Wash */}
      <div
        className={`absolute inset-0 transition-opacity duration-300 ${
          isExiting ? 'opacity-0' : 'opacity-100'
        }`}
        style={{
          background: `radial-gradient(ellipse at 50% 42%, rgba(255,253,249,0.96) 0%, ${destTheme.biomeSkyMidHex}cc 62%, ${destTheme.biomeSkyTopHex}dd 100%)`
        }}
      />

      {/* 2. Rear Soft Feathered Sky-Mist Layer (Cool Atmospheric Depth, Slower Parallax) */}
      <div className={`absolute -inset-x-[15%] -inset-y-[8%] ${layerAnimBack}`}>
        {REAR_MIST_PLUMES.map((p, idx) => (
          <div
            key={`rear-${idx}`}
            className="absolute rounded-full"
            style={{
              left: p.left,
              top: p.top,
              width: p.w,
              height: p.h,
              opacity: p.opacity,
              background:
                'radial-gradient(ellipse at 48% 42%, rgba(255,254,251,0.96) 0%, rgba(255,246,232,0.82) 44%, rgba(255,232,216,0.34) 72%, rgba(255,232,216,0) 100%)'
            }}
          />
        ))}
      </div>

      {/* 3. Foreground Sunlit Warm-Cream Volumetric Cumulus Layer (Soft Golden-Lit Wisps!) */}
      <div className={`absolute -inset-x-[15%] -inset-y-[8%] ${layerAnimFront}`}>
        {FRONT_CUMULUS_PLUMES.map((p, idx) => (
          <div
            key={`front-${idx}`}
            className="absolute rounded-full"
            style={{
              left: p.left,
              top: p.top,
              width: p.w,
              height: p.h,
              opacity: p.opacity,
              background:
                'radial-gradient(ellipse at 45% 38%, rgba(255,255,253,0.98) 0%, rgba(255,250,242,0.86) 46%, rgba(255,240,224,0.30) 76%, rgba(255,240,224,0) 100%)'
            }}
          />
        ))}
      </div>

      {/* 4. Carved Wooden Storybook Travel Signboard (Center Focus During Cloud Wipe!) */}
      <div className="absolute inset-0 flex items-center justify-center p-5">
        <div
          className={`game-parchment-panel flex w-full max-w-[310px] flex-col items-center rounded-[28px] px-5 py-5 text-center ${cardAnim}`}
        >
          <div className="game-wood-ribbon -mt-9 mb-3 rounded-2xl px-6 py-1.5 text-sm font-black tracking-wide">
            {tr(lang, `HEADING TO LEVEL ${targetLevel}`, `LÁI SANG MÀN ${targetLevel}`)}
          </div>

          {/* Animated Hopping Bunny & Caravan Road Track */}
          <div className="relative mb-3 flex h-16 w-full items-center justify-center overflow-hidden rounded-2xl border-2 border-[#E2C89E] bg-gradient-to-b from-[#E6F4FF] to-[#FFF7E6]">
            <div className="absolute bottom-2.5 inset-x-4 h-2 rounded-full bg-[#B98B63]/40 border-b-2 border-dashed border-[#8A5A32]/50" />
            <div className="cloud-bunny-ride relative z-10 flex items-center gap-1.5">
              <img
                src="/assets/sprites/bunny_yellow.png"
                alt=""
                className="h-11 w-11 object-contain drop-shadow-md"
              />
              <span className="rounded-full bg-[#2EC466] px-2 py-0.5 text-[11px] font-black text-white shadow">
                ➔
              </span>
            </div>
          </div>

          <h2 className="text-lg font-black leading-tight text-[#4A2812]">
            {cleanWorldName}
          </h2>

          <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border-2 border-[#DFC49B] bg-[#FFF5E2] px-3 py-1 text-xs font-black text-[#6E462A]">
            <WeatherArtIcon season={destSeason.id} className="h-5 w-5" />
            <span>{lang === 'vi' ? destSeason.viName : SEASON_EN_LABELS[destSeason.id].name}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
