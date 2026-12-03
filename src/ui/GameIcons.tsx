import React from 'react';
import { SeasonId } from '../themes/WorldThemeRegistry';

interface IconProps {
  className?: string;
}

const INK = '#5C3B28';

/** Official HOPSTOP · Bến Thỏ Brand Emblem (matching Panel 01 of the Studio Brand Kit!):
 *  Strawberry arched transit-stop badge + cocoa-ink looping route arrow embracing a negative-space bunny! */
export const HopstopLogoMark: React.FC<IconProps> = ({ className = 'w-10 h-10' }) => (
  <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
    {/* Soft rounded-arch strawberry transit-stop shield */}
    <path
      d="M10 30C10 15.6 19.8 7 32 7s22 8.6 22 23v18c0 5-4 9-9 9H19c-5 0-9-4-9-9V30Z"
      fill="#FF8FA9"
      stroke={INK}
      strokeWidth="3"
    />
    {/* Iconic Cocoa-Ink Looping Route Arrow curving around the Bunny + Bus-Stop Post */}
    <path
      d="M32 45v10"
      stroke={INK}
      strokeWidth="6.5"
      strokeLinecap="round"
    />
    <path
      d="M44 33a12 12 0 1 0-24 0v12h25"
      stroke={INK}
      strokeWidth="8.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M41.5 39.5L49 45l-7.5 5.5"
      fill={INK}
      stroke={INK}
      strokeWidth="2.4"
      strokeLinejoin="round"
    />
    {/* Crisp Cream Negative-Space Bunny inside the Route Loop (1 upright ear + 1 playful bent ear!) */}
    <path
      d="M27.5 29c-2-5.5-2.6-10.5-.5-11.5 2.1-1 4.2 3.2 4.8 8.5"
      fill="#FFFDF8"
      stroke={INK}
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <path
      d="M35 28c1.5-5.2 4.8-9.2 6.8-7.8 1.9 1.3.4 5.8-2.6 9.5"
      fill="#FFFDF8"
      stroke={INK}
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <ellipse cx="32" cy="34.2" rx="8.8" ry="7.4" fill="#FFFDF8" stroke={INK} strokeWidth="1.8" />
    {/* Minimal dot eyes & cozy bunny nose */}
    <circle cx="29" cy="34" r="1.45" fill={INK} />
    <circle cx="35" cy="34" r="1.45" fill={INK} />
    <path d="M30.8 36.6h2.4l-1.2 1.5-1.2-1.5Z" fill={INK} />
  </svg>
);

/** Glossy Golden Carrot Coin — Replaces generic AI sparkles for currency! */
export const CarrotCoinIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="coinGold" x1="8" y1="6" x2="40" y2="42" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFF099" />
        <stop offset="48%" stopColor="#FFC12B" />
        <stop offset="100%" stopColor="#D97A08" />
      </linearGradient>
      <linearGradient id="coinInner" x1="12" y1="10" x2="36" y2="38" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFE169" />
        <stop offset="100%" stopColor="#E68A0C" />
      </linearGradient>
    </defs>
    <circle cx="24" cy="25" r="20" fill="#B55D06" />
    <circle cx="24" cy="23" r="20" fill="url(#coinGold)" stroke={INK} strokeWidth="2.6" />
    <circle cx="24" cy="23" r="14.5" fill="url(#coinInner)" stroke="#C96F06" strokeWidth="1.8" />
    {/* Embossed Cute Carrot */}
    <path
      d="M27.5 14.5c2.2 0 4 1.8 4 4 0 3.6-5.2 11.4-8.8 14.6-1.2 1.1-3.1.2-3-1.4.4-4.8 3.2-13.2 5.4-15.9.6-.8 1.5-1.3 2.4-1.3Z"
      fill="#FF7B1A"
      stroke={INK}
      strokeWidth="2.2"
      strokeLinejoin="round"
    />
    <path
      d="M28 14.2c-.2-2.7 1.4-4.6 3.6-5.2.6 2.1-.3 4.3-2 5.4M30.5 16c2.2-1 4.4-.5 5.6 1.2-1.8 1.3-4.1 1.4-5.7.2"
      fill="#52C44B"
      stroke={INK}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* Specular Jelly Gleam */}
    <ellipse cx="16.5" cy="13.5" rx="5" ry="2.6" transform="rotate(-32 16.5 13.5)" fill="#FFFFFF" fillOpacity="0.65" />
  </svg>
);

/** Juicy Glossy Ruby Heart (Candy Crush Lives Icon) */
export const RubyHeartIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="rubyGrad" x1="12" y1="8" x2="36" y2="42" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FF86A4" />
        <stop offset="45%" stopColor="#F23B68" />
        <stop offset="100%" stopColor="#B81642" />
      </linearGradient>
    </defs>
    <path
      d="M24 41.5C24 41.5 6.5 30.8 6.5 17.8c0-6.2 4.7-11 10.6-11 3.6 0 6.1 2 6.9 4.3.8-2.3 3.3-4.3 6.9-4.3 5.9 0 10.6 4.8 10.6 11 0 13-17.5 23.7-17.5 23.7Z"
      fill="url(#rubyGrad)"
      stroke={INK}
      strokeWidth="2.8"
      strokeLinejoin="round"
    />
    <path
      d="M12.5 16.2c0-3.2 2.4-5.6 5.2-5.6"
      stroke="#FFFFFF"
      strokeWidth="3.4"
      strokeLinecap="round"
      strokeOpacity="0.72"
    />
    <circle cx="14.5" cy="21.5" r="1.8" fill="#FFFFFF" fillOpacity="0.55" />
  </svg>
);

/** Plump Beveled Game Star (Victory 1-3★ & Saga Node Stars — zero thin AI stars!) */
export const GoldStarIcon: React.FC<IconProps & { filled?: boolean }> = ({
  className = 'w-6 h-6',
  filled = true
}) => (
  <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="starRich" x1="10" y1="6" x2="38" y2="42" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFF29C" />
        <stop offset="50%" stopColor="#FFBF24" />
        <stop offset="100%" stopColor="#D97406" />
      </linearGradient>
    </defs>
    <path
      d="M24 5.5l5.5 11.2 12.4 1.8-9 8.7 2.1 12.3L24 33.7 13 39.5l2.1-12.3-9-8.7 12.4-1.8L24 5.5Z"
      fill={filled ? 'url(#starRich)' : '#DFD3C3'}
      stroke={filled ? INK : '#B5A38F'}
      strokeWidth="2.8"
      strokeLinejoin="round"
    />
    {filled && (
      <path
        d="M23.5 10.5l-3.2 6.8-6.4 1"
        stroke="#FFFFFF"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeOpacity="0.7"
      />
    )}
  </svg>
);

/** Striped Coral-Cream Hot-Air Balloon (VIP Lift Booster!) */
export const BalloonVipIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="balRed" x1="10" y1="6" x2="38" y2="34" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FF8BA0" />
        <stop offset="55%" stopColor="#F2436A" />
        <stop offset="100%" stopColor="#BF1F47" />
      </linearGradient>
    </defs>
    <path d="M19 32l1.2 5M29 32l-1.2 5" stroke={INK} strokeWidth="2.2" strokeLinecap="round" />
    <rect x="18.5" y="36" width="11" height="7" rx="2.5" fill="#D28945" stroke={INK} strokeWidth="2.4" />
    <path
      d="M24 5C14.5 5 9 11.8 9 19.8c0 6.8 6.8 12.2 10.5 13.7h9c3.7-1.5 10.5-6.9 10.5-13.7C39 11.8 33.5 5 24 5Z"
      fill="url(#balRed)"
      stroke={INK}
      strokeWidth="2.6"
      strokeLinejoin="round"
    />
    <path
      d="M24 5.5c-4.4 0-7 6.8-7 14.3 0 6.2 2.4 11.8 5 13.5h4c2.6-1.7 5-7.3 5-13.5 0-7.5-2.6-14.3-7-14.3Z"
      fill="#FFF2CE"
      stroke={INK}
      strokeWidth="2.1"
    />
    <ellipse cx="15.5" cy="14" rx="2.5" ry="4.5" transform="rotate(20 15.5 14)" fill="#FFFFFF" fillOpacity="0.6" />
  </svg>
);

/** Golden Brass Parade Bugle / Horn (Arrange Booster!) */
export const HornArrangeIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="hornGold" x1="8" y1="12" x2="40" y2="36" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFF099" />
        <stop offset="50%" stopColor="#F5B427" />
        <stop offset="100%" stopColor="#C46B08" />
      </linearGradient>
    </defs>
    <path
      d="M8 29l4 4 10-7.5 14 7.5c2.2 1.2 4.8-.6 4.4-3.1l-2.8-15c-.4-2.1-2.8-3-4.6-1.8L20 22 8 29Z"
      fill="url(#hornGold)"
      stroke={INK}
      strokeWidth="2.6"
      strokeLinejoin="round"
    />
    <ellipse cx="36.5" cy="21.5" rx="4" ry="9.5" transform="rotate(-14 36.5 21.5)" fill="#FFDC73" stroke={INK} strokeWidth="2.4" />
    <path d="M18 28c1.5 3.6 5.8 5.2 9.4 3.4" stroke="#E63962" strokeWidth="3.2" strokeLinecap="round" />
    <path d="M15 24l9-4.8" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeOpacity="0.7" />
  </svg>
);

/** Swirling Magic Crystal Orb on Gold Stand (Jumble Booster!) */
export const MagicOrbJumbleIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
    <defs>
      <radialGradient id="orbGrad" cx="38%" cy="32%" r="65%">
        <stop offset="0%" stopColor="#E9D5FF" />
        <stop offset="45%" stopColor="#A855F7" />
        <stop offset="100%" stopColor="#581C87" />
      </radialGradient>
    </defs>
    <path d="M14 39h20l-2.5-6h-15L14 39Z" fill="#F5B427" stroke={INK} strokeWidth="2.6" strokeLinejoin="round" />
    <circle cx="24" cy="21" r="14.5" fill="url(#orbGrad)" stroke={INK} strokeWidth="2.6" />
    <path d="M15.5 23.5c3.5-5 12-6.5 17-1.5" stroke="#5EEAD4" strokeWidth="3" strokeLinecap="round" />
    <path d="M17.5 28c3.2-2.2 9.5-2.6 13 .4" stroke="#FDE047" strokeWidth="2.6" strokeLinecap="round" />
    <ellipse cx="18.5" cy="14" rx="4.2" ry="2.4" transform="rotate(-30 18.5 14)" fill="#FFFFFF" fillOpacity="0.72" />
  </svg>
);

/** Chunky Crimson Horseshoe Magnet (Magnet Instant-Fill Booster!) */
export const MagnetBoostIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="magRed" x1="10" y1="8" x2="38" y2="40" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FF7A7A" />
        <stop offset="55%" stopColor="#E5324B" />
        <stop offset="100%" stopColor="#9E162B" />
      </linearGradient>
    </defs>
    <path
      d="M11 11h8.5v13.5c0 2.8 2 4.8 4.5 4.8s4.5-2 4.5-4.8V11H37v13.5c0 7.6-5.7 13.5-13 13.5S11 32.1 11 24.5V11Z"
      fill="url(#magRed)"
      stroke={INK}
      strokeWidth="2.6"
      strokeLinejoin="round"
    />
    <rect x="11" y="10" width="8.5" height="7" rx="1.5" fill="#E5ECF4" stroke={INK} strokeWidth="2.4" />
    <rect x="28.5" y="10" width="8.5" height="7" rx="1.5" fill="#E5ECF4" stroke={INK} strokeWidth="2.4" />
    <path d="M21 5l2.5 3.5L26 5" stroke="#FFB703" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** Festive Wrapped Gift Box (Daily Reward!) */
export const GiftBoxIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
    <rect x="9" y="21" width="30" height="20" rx="4" fill="#F44E72" stroke={INK} strokeWidth="2.6" />
    <rect x="6.5" y="14.5" width="35" height="8.5" rx="3.5" fill="#FF7090" stroke={INK} strokeWidth="2.6" />
    <rect x="20.5" y="14.5" width="7" height="26.5" fill="#FFD452" stroke={INK} strokeWidth="2.2" />
    <path
      d="M24 14.5c-2.8-5.5-9.5-6.5-10.2-2.2-.5 3 4.2 3.4 10.2 2.2ZM24 14.5c2.8-5.5 9.5-6.5 10.2-2.2.5 3-4.2 3.4-10.2 2.2Z"
      fill="#FFD452"
      stroke={INK}
      strokeWidth="2.4"
      strokeLinejoin="round"
    />
  </svg>
);

/** Carved Oak & Gold Treasure Chest (5-Level Episode Milestone!) */
export const TreasureChestIcon: React.FC<IconProps> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
    <rect x="7" y="19" width="34" height="20" rx="4" fill="#B86B32" stroke={INK} strokeWidth="2.6" />
    <path d="M7 20c0-6.5 4.8-10 17-10s17 3.5 17 10v3H7v-3Z" fill="#D48442" stroke={INK} strokeWidth="2.6" />
    <rect x="7" y="21" width="34" height="4.5" fill="#FFCA3A" stroke={INK} strokeWidth="2" />
    <rect x="19.5" y="19.5" width="9" height="9" rx="2.5" fill="#FFE066" stroke={INK} strokeWidth="2.4" />
    <circle cx="24" cy="24" r="1.8" fill={INK} />
  </svg>
);

/** Rolled Storybook Treasure Map (Saga Map Tab!) */
export const SagaMapIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
    <path
      d="M7 12l11-4 12 4 11-4v28l-11 4-12-4-11 4V12Z"
      fill="#FCE9C0"
      stroke={INK}
      strokeWidth="2.6"
      strokeLinejoin="round"
    />
    <path d="M18 8v28M30 12v28" stroke="#D9B77A" strokeWidth="2" />
    <path d="M13 28c4-2 6-8 11-7s6 6 11 2" stroke="#E63956" strokeWidth="2.8" strokeLinecap="round" strokeDasharray="3.5 4" />
    <circle cx="34.5" cy="19.5" r="3.5" fill="#2BB66A" stroke={INK} strokeWidth="2" />
  </svg>
);

/** Cozy Storybook Cottage (Home / Sanctuary Tab!) */
export const CottageHomeIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
    <path d="M11 22v17a3 3 0 0 0 3 3h20a3 3 0 0 0 3-3V22H11Z" fill="#FFF2D6" stroke={INK} strokeWidth="2.6" />
    <path d="M6 24L24 8l18 16H6Z" fill="#E8604C" stroke={INK} strokeWidth="2.6" strokeLinejoin="round" />
    <path d="M20 42V30a4 4 0 0 1 8 0v12h-8Z" fill="#B56A36" stroke={INK} strokeWidth="2.4" />
    <circle cx="24" cy="18.5" r="3" fill="#FFE066" stroke={INK} strokeWidth="2" />
  </svg>
);

/** Lush Flower Garden Patch (Sanctuary Tab!) */
export const GardenPatchIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
    <ellipse cx="24" cy="36" rx="17" ry="6" fill="#52C44B" stroke={INK} strokeWidth="2.6" />
    <path d="M24 35V20" stroke="#2D8A3E" strokeWidth="3.2" strokeLinecap="round" />
    <path d="M24 29c-5-1-8-4-9-8 4.5-.2 8 2.2 9 8ZM24 27c5-1 8-4 9-8-4.5-.2-8 2.2-9 8Z" fill="#5ED158" stroke={INK} strokeWidth="2.2" strokeLinejoin="round" />
    <circle cx="24" cy="15" r="5" fill="#FF7FA8" stroke={INK} strokeWidth="2.4" />
    <circle cx="17.5" cy="17.5" r="4" fill="#FF98B9" stroke={INK} strokeWidth="2.2" />
    <circle cx="30.5" cy="17.5" r="4" fill="#FF98B9" stroke={INK} strokeWidth="2.2" />
    <circle cx="24" cy="17.5" r="4.2" fill="#FFD84D" stroke={INK} strokeWidth="2.2" />
  </svg>
);

/** Miniature Painted Wooden Bunny Cart (3D Showroom / Garage Tab!) */
export const WoodCartIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
    <path d="M8 18h26l-3 15H11L8 18Z" fill="#F9B83C" stroke={INK} strokeWidth="2.6" strokeLinejoin="round" />
    <path d="M33 21l7-6" stroke="#B86B32" strokeWidth="3.2" strokeLinecap="round" />
    <rect x="13" y="13" width="16" height="5" rx="2" fill="#FFE68C" stroke={INK} strokeWidth="2.2" />
    <circle cx="15" cy="35" r="5.5" fill="#C97834" stroke={INK} strokeWidth="2.5" />
    <circle cx="15" cy="35" r="1.8" fill="#FFF2CE" />
    <circle cx="29" cy="35" r="5.5" fill="#C97834" stroke={INK} strokeWidth="2.5" />
    <circle cx="29" cy="35" r="1.8" fill="#FFF2CE" />
  </svg>
);

/** Chunky Carved Bronze Gear (Settings / Pause Button!) */
export const GearSettingsIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
    <path
      d="M21 6h6l1.5 5.2c1.2.4 2.3.9 3.4 1.6l4.8-2.6 4.2 4.2-2.6 4.8c.7 1.1 1.2 2.2 1.6 3.4L45 24v6l-5.2 1.5c-.4 1.2-.9 2.3-1.6 3.4l2.6 4.8-4.2 4.2-4.8-2.6c-1.1.7-2.2 1.2-3.4 1.6L27 45h-6l-1.5-5.2c-1.2-.4-2.3-.9-3.4-1.6l-4.8 2.6-4.2-4.2 2.6-4.8c-.7-1.1-1.2-2.2-1.6-3.4L3 30v-6l5.2-1.5c.4-1.2.9-2.3 1.6-3.4l-2.6-4.8 4.2-4.2 4.8 2.6c1.1-.7 2.2-1.2 3.4-1.6L21 6Z"
      fill="#F5C056"
      stroke={INK}
      strokeWidth="2.6"
      strokeLinejoin="round"
    />
    <circle cx="24" cy="25.5" r="7" fill="#FFF4D6" stroke={INK} strokeWidth="2.6" />
  </svg>
);

/** Chunky Curved Return Arrow (Undo!) */
export const UndoWoodIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
    <path
      d="M19 10L7 20.5 19 31v-6.5c7.5 0 13 2.8 16.5 9.5 1.5-9.5-3.2-18-16.5-18.5V10Z"
      fill="#FFBE3B"
      stroke={INK}
      strokeWidth="2.6"
      strokeLinejoin="round"
    />
  </svg>
);

/** Warm Glowing Hint Bulb / Lantern */
export const HintLanternIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
    <path
      d="M24 7c-7.5 0-13 5.5-13 12.6 0 4.6 2.6 7.8 5.2 10.6.9 1 1.5 2.2 1.8 3.8h12c.3-1.6.9-2.8 1.8-3.8 2.6-2.8 5.2-6 5.2-10.6C37 12.5 31.5 7 24 7Z"
      fill="#FFE159"
      stroke={INK}
      strokeWidth="2.6"
      strokeLinejoin="round"
    />
    <rect x="18" y="34" width="12" height="6.5" rx="2.5" fill="#D28945" stroke={INK} strokeWidth="2.4" />
    <ellipse cx="19" cy="15.5" rx="3" ry="4.5" transform="rotate(24 19 15.5)" fill="#FFFFFF" fillOpacity="0.7" />
  </svg>
);

/** Cute Toy Brass & Wood Camera */
export const ToyCameraIcon: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
    <path d="M16 12l3-4h10l3 4h7a4 4 0 0 1 4 4v18a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V16a4 4 0 0 1 4-4h7Z" fill="#E8A95C" stroke={INK} strokeWidth="2.6" strokeLinejoin="round" />
    <circle cx="24" cy="25" r="9.5" fill="#5BC0EB" stroke={INK} strokeWidth="2.6" />
    <circle cx="24" cy="25" r="4.8" fill="#1D6FA3" />
    <circle cx="21" cy="22" r="2.2" fill="#FFFFFF" fillOpacity="0.85" />
    <circle cx="36" cy="17.5" r="2" fill="#FF6B6B" />
  </svg>
);

/** Layered Cartoon Flame & Golden Crown (Win Streak!) */
export const StreakBadgeIcon: React.FC<IconProps & { crowned?: boolean }> = ({
  className = 'w-6 h-6',
  crowned = false
}) =>
  crowned ? (
    <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
      <path
        d="M7 36L5 15l10 8 9-13 9 13 10-8-2 21H7Z"
        fill="#FFC83D"
        stroke={INK}
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <rect x="8" y="34" width="32" height="6" rx="2.5" fill="#E59312" stroke={INK} strokeWidth="2.4" />
      <circle cx="24" cy="25" r="3" fill="#F2436A" stroke={INK} strokeWidth="1.8" />
    </svg>
  ) : (
    <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
      <path
        d="M25.5 6C25.5 6 37 15.5 37 26.5c0 7.5-5.8 14-13 14S11 34 11 26.5c0-5.4 3.2-10 6.5-13.2-.5 3.6 1 6 3 6.8C19 14.5 22 9.5 25.5 6Z"
        fill="#FF7B29"
        stroke={INK}
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path
        d="M24 21c3.5 3.5 6 7 6 11.2 0 3.6-2.7 6.3-6 6.3s-6-2.7-6-6.3c0-3.2 2.4-7.2 6-11.2Z"
        fill="#FFE052"
      />
    </svg>
  );

/** Chunky Sound Speaker Icon */
export const SoundWoodIcon: React.FC<IconProps & { muted?: boolean }> = ({
  className = 'w-6 h-6',
  muted = false
}) => (
  <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
    <path
      d="M8 19h8l11-9v28l-11-9H8a3 3 0 0 1-3-3v-4a3 3 0 0 1 3-3Z"
      fill={muted ? '#C9BCB0' : '#FFB732'}
      stroke={INK}
      strokeWidth="2.6"
      strokeLinejoin="round"
    />
    {muted ? (
      <path d="M33 18l9 12M42 18l-9 12" stroke="#D93B58" strokeWidth="3.2" strokeLinecap="round" />
    ) : (
      <>
        <path d="M33 18.5c2.8 2.8 2.8 8.2 0 11" stroke={INK} strokeWidth="2.8" strokeLinecap="round" />
        <path d="M38 14c5 5 5 15 0 20" stroke={INK} strokeWidth="2.8" strokeLinecap="round" />
      </>
    )}
  </svg>
);

/** Illustrated 5-Season Weather Medallion Icons! */
export const WeatherArtIcon: React.FC<IconProps & { season: SeasonId }> = ({
  className = 'w-6 h-6',
  season
}) => {
  if (season === 'spring') {
    return (
      <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
        {[0, 72, 144, 216, 288].map(deg => (
          <ellipse
            key={deg}
            cx="24"
            cy="13"
            rx="6"
            ry="9"
            transform={`rotate(${deg} 24 24)`}
            fill="#FFA8C5"
            stroke={INK}
            strokeWidth="2.2"
          />
        ))}
        <circle cx="24" cy="24" r="5.5" fill="#FFE052" stroke={INK} strokeWidth="2.2" />
      </svg>
    );
  }
  if (season === 'summer') {
    return (
      <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
        {[0, 45, 90, 135, 180, 225, 270, 315].map(deg => (
          <line
            key={deg}
            x1="24"
            y1="5"
            x2="24"
            y2="11"
            transform={`rotate(${deg} 24 24)`}
            stroke="#F59E0B"
            strokeWidth="3.6"
            strokeLinecap="round"
          />
        ))}
        <circle cx="24" cy="24" r="10.5" fill="#FFE047" stroke={INK} strokeWidth="2.6" />
      </svg>
    );
  }
  if (season === 'rain') {
    return (
      <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
        <path
          d="M14 29h21a7 7 0 0 0 1-13.9A10 10 0 0 0 17 13a8 8 0 0 0-3 16Z"
          fill="#9EC8F5"
          stroke={INK}
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <path d="M16 34l-2 6M24 34l-2 6M32 34l-2 6" stroke="#2B84E8" strokeWidth="3.2" strokeLinecap="round" />
      </svg>
    );
  }
  if (season === 'autumn') {
    return (
      <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
        <path
          d="M24 6l4 10 10-3-4 9 7 5-10 3 1 5-8-2-8 2 1-5-10-3 7-5-4-9 10 3 4-10Z"
          fill="#F26A2E"
          stroke={INK}
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <path d="M24 33v9" stroke={INK} strokeWidth="3" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
      {[0, 60, 120].map(deg => (
        <line
          key={deg}
          x1="24"
          y1="7"
          x2="24"
          y2="41"
          transform={`rotate(${deg} 24 24)`}
          stroke="#4BA8F0"
          strokeWidth="4.2"
          strokeLinecap="round"
        />
      ))}
      <circle cx="24" cy="24" r="6" fill="#E6F5FF" stroke={INK} strokeWidth="2.4" />
    </svg>
  );
};
