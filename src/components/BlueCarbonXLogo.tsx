import React from 'react';

interface BlueCarbonXLogoProps {
  size?: number;
  className?: string;
}

/**
 * Official BlueCarbonX circular marine wave + sonar/seed nodes logo (PRD v2.3 Section 8)
 * Transparent background, crisp scalable vector fidelity matching the official emblem.
 */
export const BlueCarbonXLogo: React.FC<BlueCarbonXLogoProps> = ({
  size = 38,
  className = '',
}) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="BlueCarbonX Resmi Logosu"
    >
      <defs>
        <linearGradient id="bcxArcGrad" x1="12" y1="55" x2="72" y2="15" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0E6BA8" />
          <stop offset="55%" stopColor="#00B4D8" />
          <stop offset="100%" stopColor="#10D98D" />
        </linearGradient>
        <linearGradient id="bcxWaveTop" x1="8" y1="62" x2="90" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0E6BA8" />
          <stop offset="55%" stopColor="#00B4D8" />
          <stop offset="100%" stopColor="#10D98D" />
        </linearGradient>
        <linearGradient id="bcxWaveMid" x1="12" y1="74" x2="86" y2="66" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0A4C86" />
          <stop offset="65%" stopColor="#0096C7" />
          <stop offset="100%" stopColor="#00B4D8" />
        </linearGradient>
        <linearGradient id="bcxWaveBot" x1="20" y1="88" x2="74" y2="76" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#083668" />
          <stop offset="100%" stopColor="#0E6BA8" />
        </linearGradient>
      </defs>

      {/* Outer concentric sonar arc + green hollow node */}
      <path
        d="M 15 51 A 36 36 0 0 1 60 17"
        stroke="url(#bcxArcGrad)"
        strokeWidth="5.4"
        strokeLinecap="butt"
      />
      <circle cx="64.5" cy="18.5" r="4.5" stroke="#10D98D" strokeWidth="3.2" fill="none" />

      {/* Middle concentric sonar arc + cyan/emerald hollow node */}
      <path
        d="M 24 47 A 27 27 0 0 1 62 28"
        stroke="url(#bcxArcGrad)"
        strokeWidth="5.0"
        strokeLinecap="butt"
      />
      <circle cx="66.5" cy="30.5" r="4.2" stroke="#0FD1A8" strokeWidth="3.0" fill="none" />

      {/* Inner concentric sonar arc + cyan hollow node */}
      <path
        d="M 34 45 A 17 17 0 0 1 58 39"
        stroke="url(#bcxArcGrad)"
        strokeWidth="4.6"
        strokeLinecap="butt"
      />
      <circle cx="62" cy="41.5" r="3.9" stroke="#00B4D8" strokeWidth="2.8" fill="none" />

      {/* Upper-right floating beacon ring */}
      <circle cx="78" cy="23.5" r="4.4" stroke="#19C4DC" strokeWidth="3.0" fill="none" />

      {/* Right vertical sonar arc + green hollow node */}
      <path
        d="M 81.5 55 A 31 31 0 0 0 80 41.5"
        stroke="url(#bcxArcGrad)"
        strokeWidth="5.2"
        strokeLinecap="round"
      />
      <circle cx="77.5" cy="37.5" r="4.1" stroke="#10D98D" strokeWidth="3.0" fill="none" />

      {/* Stylized leaping marine wave crests */}
      <path
        d="M 65.5 58 C 66.5 47, 73 41, 76.5 43.5 C 79 45.2, 74.5 48, 75.5 52.5 C 76.5 56, 76 58, 72 58 Z"
        fill="url(#bcxWaveTop)"
      />
      <path
        d="M 57.5 57.5 C 58 51.5, 62.5 48.5, 65 51 C 66.8 53, 64.5 57.5, 61.5 57.5 Z"
        fill="url(#bcxWaveMid)"
      />

      {/* Sweeping S-Curve Ocean Wave 1 (Top) */}
      <path
        d="M 7 63 C 22 46, 38 48, 52 57 C 66 65, 81 62, 91 49 C 85 65, 69 72, 50 63 C 34 55, 20 54, 7 63 Z"
        fill="url(#bcxWaveTop)"
      />

      {/* Sweeping S-Curve Ocean Wave 2 (Middle) */}
      <path
        d="M 10 72 C 25 57, 41 60, 54 68 C 68 76, 80 71, 88 59 C 80 75, 66 82, 48 73 C 33 65, 21 65, 10 72 Z"
        fill="url(#bcxWaveMid)"
      />

      {/* Lower Ocean Crescent Wave 3 (Bottom) */}
      <path
        d="M 18 76 C 24 89, 44 95, 64 85 C 70 82, 74 78, 77 75 C 66 84, 48 86, 34 78 C 28 74, 23 69, 27 67 C 31 65, 39 74, 52 78 C 39 78, 26 72, 18 76 Z"
        fill="url(#bcxWaveBot)"
      />
    </svg>
  );
};
