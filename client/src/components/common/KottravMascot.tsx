import React, { useId } from 'react';

interface KottravMascotProps {
  size?: number;
  thinking?: boolean;
  wave?: boolean;
  className?: string;
}

/**
 * Animated Kottravai artisan mascot portrait used inside the floating chatbot
 * launcher, chat header, and assistant message bubbles.
 */
export const KottravMascot: React.FC<KottravMascotProps> = ({
  size = 36,
  thinking = false,
  wave = true,
  className = '',
}) => {
  const clipId = useId();
  const bgId = useId();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 select-none ${className}`}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={bgId} cx="50%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#FFFBF5" />
          <stop offset="100%" stopColor="#F5E6F3" />
        </radialGradient>
        <clipPath id={clipId}>
          <circle cx="32" cy="32" r="29" />
        </clipPath>
      </defs>

      {/* Outer medallion ring */}
      <circle cx="32" cy="32" r="30.5" fill={`url(#${bgId})`} stroke="#D8BFD5" strokeWidth="1.5" />

      <g clipPath={`url(#${clipId})`}>
        {/* Subtle decorative aura behind head */}
        <circle cx="32" cy="30" r="22" fill="#8E2485" fillOpacity="0.06" />

        {/* Shoulders & Saree */}
        <g>
          {/* Teal blouse & saree base */}
          <path
            d="M11 63C12.5 50.5 21 45 32 45C43 45 51.5 50.5 53 63H11Z"
            fill="#1B6B56"
          />
          {/* Plum & Gold draped pallu */}
          <path
            d="M16 63C19 52 26 46.5 34 45.5L47 63H16Z"
            fill="#8E2485"
          />
          {/* Golden zari border */}
          <path
            d="M19 63C22 53 28 47.5 35 46"
            stroke="#E5B342"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          {/* Gold necklace dot */}
          <path
            d="M26.5 46.5C28.2 49.2 35.8 49.2 37.5 46.5"
            stroke="#E8BE54"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </g>

        {/* Animated Head Group */}
        <g className="animate-char-head">
          {/* Hair back bun (Kondai) */}
          <circle cx="32" cy="15.5" r="8.5" fill="#2A1C27" />
          {/* Jasmine (Malli poo) garland along bun */}
          <g fill="#FFFDF8" stroke="#E6DCE4" strokeWidth="0.4">
            <circle cx="24.5" cy="17.5" r="2.1" />
            <circle cx="27.2" cy="14.5" r="2.2" />
            <circle cx="31.2" cy="13.2" r="2.3" />
            <circle cx="35.4" cy="14" r="2.2" />
            <circle cx="38.5" cy="16.8" r="2.1" />
          </g>

          {/* Neck */}
          <rect x="28.2" y="38.5" width="7.6" height="8" rx="3.5" fill="#D4946A" />
          <path d="M28.2 41.2C30.4 42.6 33.6 42.6 35.8 41.2" fill="#B8764E" fillOpacity="0.45" />

          {/* Main hair crown */}
          <circle cx="32" cy="28" r="13.8" fill="#2A1C27" />

          {/* Ears & Gold Jhumkas */}
          <circle cx="19" cy="30.5" r="2.5" fill="#DDA076" />
          <circle cx="45" cy="30.5" r="2.5" fill="#DDA076" />
          <path d="M18 33L19.8 36.2H16.2L18 33Z" fill="#E8B948" />
          <circle cx="18" cy="36.8" r="0.8" fill="#E8B948" />
          <path d="M46 33L47.8 36.2H44.2L46 33Z" fill="#E8B948" />
          <circle cx="46" cy="36.8" r="0.8" fill="#E8B948" />

          {/* Face oval */}
          <path
            d="M20.2 28.5C20.2 21.8 25.4 17.6 32 17.6C38.6 17.6 43.8 21.8 43.8 28.5C43.8 35.8 38.6 41.2 32 41.2C25.4 41.2 20.2 35.8 20.2 28.5Z"
            fill="#E3A97F"
          />

          {/* Side-parted hair bangs */}
          <path
            d="M20 27.2C21.2 21.2 26.8 18.2 32.5 18.2C38.2 18.2 43 21.2 44 27.2C40.5 22.8 36 21.2 32 22C28 21.2 23.4 23 20 27.2Z"
            fill="#2A1C27"
          />

          {/* Warm cheek blush */}
          <ellipse cx="24.2" cy="32.4" rx="2.3" ry="1.3" fill="#D9746B" fillOpacity="0.32" />
          <ellipse cx="39.8" cy="32.4" rx="2.3" ry="1.3" fill="#D9746B" fillOpacity="0.32" />

          {/* Traditional Pottu / Bindi */}
          <circle cx="32" cy="24.2" r="1.25" fill="#8E2485" />

          {/* Eyebrows */}
          <path
            d={thinking ? 'M24.2 26.2Q26.5 24.8 28.8 26' : 'M24.2 26.5Q26.5 25.4 28.8 26.5'}
            stroke="#2A1C27"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
          <path
            d={thinking ? 'M35.2 25.6Q37.5 24.4 39.8 25.8' : 'M35.2 26.5Q37.5 25.4 39.8 26.5'}
            stroke="#2A1C27"
            strokeWidth="1.2"
            strokeLinecap="round"
          />

          {/* Animated Blinking Eyes */}
          <g className="animate-char-blink">
            <ellipse cx="26.5" cy="29.4" rx="1.65" ry="1.85" fill="#231620" />
            <circle cx="27.0" cy="28.8" r="0.55" fill="#FFFFFF" />
            <ellipse cx="37.5" cy="29.4" rx="1.65" ry="1.85" fill="#231620" />
            <circle cx="38.0" cy="28.8" r="0.55" fill="#FFFFFF" />
          </g>

          {/* Subtle nose */}
          <path
            d="M31.7 30.8C31.3 32.1 31.8 32.8 32.6 32.8"
            stroke="#BA7C55"
            strokeWidth="1"
            strokeLinecap="round"
          />

          {/* Expression Mouth */}
          {thinking ? (
            <path
              d="M29.6 35.8Q32 35.1 34.4 35.8"
              stroke="#7A3248"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          ) : (
            <path
              d="M28.4 34.9C29.8 37.1 34.2 37.1 35.6 34.9"
              stroke="#7A3248"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          )}
        </g>

        {/* Animated Waving Hand (shown when idle/greeting, not thinking) */}
        {wave && !thinking && (
          <g className="animate-char-wave">
            <path
              d="M49 52.5C47.5 47.5 48.2 43 51.2 41.2C52.6 40.3 54.4 41.2 54.4 43C54.4 45.2 53.3 49 52 53.5"
              fill="#E3A97F"
              stroke="#C9885D"
              strokeWidth="0.7"
              strokeLinecap="round"
            />
            {/* Gold bangle on wrist */}
            <path d="M48.5 51.2L52.6 52.1" stroke="#E8B948" strokeWidth="1.6" strokeLinecap="round" />
          </g>
        )}

        {/* Sparkle accents when thinking */}
        {thinking && (
          <g fill="#8E2485">
            <circle cx="49" cy="18" r="1.7" className="animate-ping" />
            <circle cx="15" cy="21" r="1.4" className="animate-pulse" />
          </g>
        )}
      </g>
    </svg>
  );
};
