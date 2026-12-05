/** Decorative, purely visual SVGs for the Search Resume page (soft purple, matches the app palette). */

export function SearchIllustration({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 260 170" className={className} aria-hidden fill="none">
      <defs>
        <linearGradient id="si-blob" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#c4b5fd" stopOpacity=".55" />
          <stop offset="1" stopColor="#e9d5ff" stopOpacity=".15" />
        </linearGradient>
        <linearGradient id="si-lens" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#a78bfa" />
          <stop offset="1" stopColor="#6d28d9" />
        </linearGradient>
      </defs>
      <path d="M10 150c20-70 70-120 150-130 50-6 90 14 100 40v90z" fill="url(#si-blob)" />
      <g transform="translate(24 52) rotate(-8)">
        <rect width="64" height="82" rx="8" fill="#fff" stroke="#ddd6fe" />
        <circle cx="20" cy="22" r="9" fill="#c4b5fd" />
        <rect x="14" y="40" width="38" height="5" rx="2.5" fill="#e9d5ff" />
        <rect x="14" y="52" width="30" height="5" rx="2.5" fill="#e9d5ff" />
      </g>
      <g transform="translate(70 22)">
        <rect width="98" height="122" rx="10" fill="#fff" stroke="#ddd6fe" />
        <rect x="14" y="14" width="30" height="30" rx="7" fill="#ede9fe" />
        <circle cx="29" cy="26" r="6" fill="#8b5cf6" />
        <path d="M18 40c3-7 18-7 22 0" stroke="#8b5cf6" strokeWidth="3" strokeLinecap="round" />
        <rect x="54" y="18" width="30" height="5" rx="2.5" fill="#ddd6fe" />
        <rect x="54" y="30" width="22" height="5" rx="2.5" fill="#ede9fe" />
        <rect x="14" y="62" width="70" height="5" rx="2.5" fill="#ede9fe" />
        <rect x="14" y="76" width="58" height="5" rx="2.5" fill="#ede9fe" />
        <rect x="14" y="90" width="64" height="5" rx="2.5" fill="#ede9fe" />
      </g>
      <g transform="translate(150 70)">
        <circle cx="34" cy="34" r="30" fill="#fff" fillOpacity=".55" stroke="url(#si-lens)" strokeWidth="9" />
        <path d="M56 57l28 28" stroke="url(#si-lens)" strokeWidth="12" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function ResumeIllustration({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 220 150" className={className} aria-hidden fill="none">
      <defs>
        <linearGradient id="ri-blob" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ddd6fe" stopOpacity=".7" />
          <stop offset="1" stopColor="#f3e8ff" stopOpacity=".1" />
        </linearGradient>
      </defs>
      <path d="M0 150C30 90 90 60 160 70c30 4 50 20 60 40v40z" fill="url(#ri-blob)" />
      <g transform="translate(80 18) rotate(10)">
        <rect width="96" height="108" rx="10" fill="#fff" stroke="#ddd6fe" />
        <rect x="12" y="12" width="26" height="26" rx="6" fill="#8b5cf6" />
        <circle cx="25" cy="22" r="5" fill="#fff" />
        <path d="M16 35c3-6 15-6 18 0" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
        <rect x="46" y="15" width="38" height="5" rx="2.5" fill="#c4b5fd" />
        <rect x="46" y="27" width="28" height="5" rx="2.5" fill="#ddd6fe" />
        <rect x="12" y="52" width="72" height="5" rx="2.5" fill="#ede9fe" />
        <rect x="12" y="66" width="60" height="5" rx="2.5" fill="#ede9fe" />
        <rect x="12" y="80" width="66" height="5" rx="2.5" fill="#ede9fe" />
      </g>
      <g transform="translate(58 44) rotate(4)">
        <rect width="48" height="60" rx="8" fill="#fff" stroke="#ede9fe" />
        <rect x="9" y="12" width="30" height="4" rx="2" fill="#ede9fe" />
        <rect x="9" y="24" width="22" height="4" rx="2" fill="#ede9fe" />
      </g>
    </svg>
  );
}
