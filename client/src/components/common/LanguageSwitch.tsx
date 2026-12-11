import React from 'react';
import { Globe } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export const LanguageSwitch: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { user, preferredLanguage, setLanguage } = useAuth();
  const lang = user?.languagePreference || preferredLanguage || 'en';

  return (
    <div
      role="group"
      aria-label="Language switch"
      className={`inline-flex items-center rounded-lg border border-[#DED3DC] bg-[#FAF7F2] p-0.5 text-[11px] font-semibold shadow-[0_1px_1px_rgba(42,31,41,0.03)] ${className}`}
    >
      <span className="hidden sm:inline-flex items-center px-1.5 text-[#746773]">
        <Globe className="h-3.5 w-3.5" />
      </span>
      <button
        type="button"
        onClick={() => setLanguage('en')}
        aria-pressed={lang === 'en'}
        className={`rounded-md px-2 py-1 transition-colors ${
          lang === 'en'
            ? 'bg-[#8E2485] text-white shadow-sm'
            : 'text-[#5A4D58] hover:text-[#2A1F29]'
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setLanguage('ta')}
        aria-pressed={lang === 'ta'}
        className={`rounded-md px-2 py-1 transition-colors ${
          lang === 'ta'
            ? 'bg-[#8E2485] text-white shadow-sm'
            : 'text-[#5A4D58] hover:text-[#2A1F29]'
        }`}
      >
        தமிழ்
      </button>
    </div>
  );
};
