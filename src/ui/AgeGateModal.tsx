import React, { useState } from 'react';
import { AppLanguage, tr } from '../i18n/locale';
import { PRIVACY_POLICY_URL, openExternalUrl } from '../services/nativeBridge';

interface AgeGateModalProps {
  lang: AppLanguage;
  onConfirmBirthYear: (birthYear: number) => void;
}

/**
 * Neutral Age Screen compliant with Google Play Families Policy & COPPA.
 * Does NOT nudge users to enter an adult age and never blocks play based on age;
 * simply configures child-safe non-personalized ads when age < 13 / < 16.
 */
export const AgeGateModal: React.FC<AgeGateModalProps> = ({ lang, onConfirmBirthYear }) => {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear - 18);

  const years = Array.from({ length: 85 }, (_, i) => currentYear - 4 - i);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#4A3224]/65 p-4">
      <div className="game-parchment-panel animate-sheet-up w-full max-w-sm rounded-[28px] p-6 text-center">
        <div className="game-wood-ribbon -mt-10 mx-auto mb-3 w-fit rounded-2xl px-6 py-2 text-base font-black">
          {tr(lang, 'Welcome to Hopstop!', 'Chào mừng đến Hopstop!')}
        </div>

        <img
          src="/assets/sprites/bunny_yellow.png"
          alt="Hopstop bunny"
          className="mx-auto h-16 w-16 object-contain"
        />

        <p className="mt-2 text-sm font-extrabold text-[#5E3818]">
          {tr(
            lang,
            'Please select your year of birth so we can configure privacy-friendly settings for your device.',
            'Vui lòng chọn năm sinh để chúng tôi thiết lập cấu hình quyền riêng tư phù hợp cho thiết bị của bạn.'
          )}
        </p>

        <div className="mt-4">
          <label
            htmlFor="hopstop-birth-year"
            className="mb-1.5 block text-xs font-black uppercase tracking-wide text-[#9A6326]"
          >
            {tr(lang, 'Year of Birth', 'Năm sinh')}
          </label>
          <select
            id="hopstop-birth-year"
            value={selectedYear}
            onChange={e => setSelectedYear(Number(e.target.value))}
            className="w-full rounded-2xl border-[2.5px] border-[#5C3B28] bg-[#FFFDF8] px-4 py-3 text-center text-lg font-black text-[#4A2812] focus:outline-none focus:ring-2 focus:ring-[#4CD97B]"
          >
            {years.map(y => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <button
          onClick={() => onConfirmBirthYear(selectedYear)}
          className="game-cta-green mt-5 flex h-[54px] w-full items-center justify-center text-base font-black"
        >
          {tr(lang, 'CONTINUE', 'TIẾP TỤC')}
        </button>

        <p className="mt-3 text-[11px] font-bold text-[#7A5434]">
          {tr(lang, 'Stored locally on your device only. ', 'Chỉ lưu cục bộ trên máy của bạn. ')}
          <button
            type="button"
            onClick={() => openExternalUrl(PRIVACY_POLICY_URL)}
            className="underline font-black text-[#C24B6B]"
          >
            {tr(lang, 'Privacy Policy', 'Chính sách bảo mật')}
          </button>
        </p>
      </div>
    </div>
  );
};
