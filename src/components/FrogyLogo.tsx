import React from 'react';

interface FrogyLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES = {
  sm: 'w-8 h-8',
  md: 'w-9 h-9',
  lg: 'w-11 h-11',
};

/**
 * Crisp FrogyStudy vector brand emblem: sculpted frog head with twin eye domes,
 * rosy pink cheeks, cheerful smile, and Deep Navy Slate badge framing.
 */
export function FrogyLogo({ size = 'md', className = '' }: FrogyLogoProps) {
  return (
    <span
      className={`${SIZE_CLASSES[size]} rounded-xl bg-[#0a192f] dark:bg-[#0a192f] border border-[#2d486e] flex items-center justify-center shrink-0 shadow-xs overflow-hidden ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 40 40" className="w-full h-full" fill="none" xmlns="http://www.w3.org/2000/svg">
        {/* Subtle navy-slate radial backdrop */}
        <rect width="40" height="40" rx="10" fill="#0d213d" />
        <circle cx="20" cy="21" r="16" fill="#64ffda" opacity="0.08" />

        {/* Twin frog eye domes + continuous head silhouette */}
        <path
          d="M8.5 14.5 C8.5 9.2 15.8 8.2 17.5 13 C19.1 12.6 20.9 12.6 22.5 13 C24.2 8.2 31.5 9.2 31.5 14.5 C34.2 16.5 35.5 19.6 35.5 23 C35.5 29.8 28.6 34.5 20 34.5 C11.4 34.5 4.5 29.8 4.5 23 C4.5 19.6 5.8 16.5 8.5 14.5 Z"
          fill="#6FC28E"
          stroke="#469364"
          strokeWidth="1.2"
        />

        {/* Soft cream chin / lower face */}
        <ellipse cx="20" cy="28.2" rx="10.8" ry="5.6" fill="#E6F1FF" opacity="0.92" />

        {/* Eye whites inside domes */}
        <circle cx="13.5" cy="14.5" r="3.9" fill="#FFFFFF" />
        <circle cx="26.5" cy="14.5" r="3.9" fill="#FFFFFF" />

        {/* Pupils + glossy catchlights */}
        <circle cx="13.8" cy="14.7" r="2.1" fill="#0a192f" />
        <circle cx="26.2" cy="14.7" r="2.1" fill="#0a192f" />
        <circle cx="13" cy="13.8" r="0.85" fill="#FFFFFF" />
        <circle cx="25.4" cy="13.8" r="0.85" fill="#FFFFFF" />

        {/* Signature Frogy rosy cheeks */}
        <ellipse cx="10" cy="22.8" rx="2.7" ry="1.65" fill="#FF4081" opacity="0.85" />
        <ellipse cx="30" cy="22.8" rx="2.7" ry="1.65" fill="#FF4081" opacity="0.85" />

        {/* Tiny nostrils */}
        <circle cx="18.3" cy="19.6" r="0.7" fill="#1b4332" />
        <circle cx="21.7" cy="19.6" r="0.7" fill="#1b4332" />

        {/* Cheerful wide frog smile */}
        <path
          d="M14.5 23.2 Q20 27.6 25.5 23.2"
          stroke="#0a192f"
          strokeWidth="2.1"
          strokeLinecap="round"
          fill="none"
        />

        {/* Small mint study sparkle top-right */}
        <path
          d="M34 5.5 L34.7 7.3 L36.5 8 L34.7 8.7 L34 10.5 L33.3 8.7 L31.5 8 L33.3 7.3 Z"
          fill="#64ffda"
        />
      </svg>
    </span>
  );
}
