/** Decorative header art for Enhance Resume: a resume card with a magic wand and sparkles (soft purple, same palette as the rest of the page). */
export function EnhanceIllustration({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 300 130" className={className} aria-hidden fill="none">
      <defs>
        <linearGradient id="ei-blob" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#ddd6fe" stopOpacity=".1" />
          <stop offset="1" stopColor="#c4b5fd" stopOpacity=".55" />
        </linearGradient>
        <linearGradient id="ei-wand" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8b5cf6" />
          <stop offset="1" stopColor="#4c1d95" />
        </linearGradient>
      </defs>
      <path d="M0 130C40 60 120 20 210 28c50 4 80 30 90 60v42z" fill="url(#ei-blob)" />
      <g transform="translate(40 36) rotate(-6)">
        <rect width="62" height="62" rx="9" fill="#fff" stroke="#ddd6fe" />
        <rect x="10" y="14" width="34" height="5" rx="2.5" fill="#c4b5fd" />
        <rect x="10" y="27" width="40" height="5" rx="2.5" fill="#ede9fe" />
        <rect x="10" y="40" width="28" height="5" rx="2.5" fill="#ede9fe" />
      </g>
      <g transform="translate(98 22)">
        <rect width="104" height="80" rx="10" fill="#fff" stroke="#ddd6fe" />
        <rect x="14" y="16" width="52" height="6" rx="3" fill="#8b5cf6" />
        <rect x="14" y="30" width="76" height="5" rx="2.5" fill="#ede9fe" />
        <rect x="14" y="43" width="66" height="5" rx="2.5" fill="#ede9fe" />
        <rect x="14" y="56" width="72" height="5" rx="2.5" fill="#ede9fe" />
      </g>
      <g transform="translate(190 52)">
        <path d="M0 52 L44 8" stroke="url(#ei-wand)" strokeWidth="9" strokeLinecap="round" />
        <path d="M46 6l3 9 9 3-9 3-3 9-3-9-9-3 9-3z" fill="#a78bfa" />
      </g>
      <g fill="#8b5cf6">
        <path d="M262 16l2.5 7 7 2.5-7 2.5-2.5 7-2.5-7-7-2.5 7-2.5z" />
        <path d="M232 8l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z" fill="#c4b5fd" />
        <circle cx="280" cy="40" r="2.5" fill="#c4b5fd" />
      </g>
    </svg>
  );
}
