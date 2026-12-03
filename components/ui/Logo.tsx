/** The Wink: a closed eye with a lime glint. Nobody's watching — and we know it. */
export function LogoMark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden fill="none">
      <path d="M3.5 15.5 Q14.5 26 25.5 15.5" stroke="#ECEFE8" strokeWidth="2.2" strokeLinecap="round" />
      <g stroke="#ECEFE8" strokeWidth="1.8" strokeLinecap="round">
        <line x1="8" y1="19.4" x2="6.3" y2="23.2" />
        <line x1="14.5" y1="21" x2="14.5" y2="25.2" />
        <line x1="21" y1="19.4" x2="22.7" y2="23.2" />
      </g>
      <path className="logo-glint" d="M26 3.5 L27.2 7.3 L31 8.5 L27.2 9.7 L26 13.5 L24.8 9.7 L21 8.5 L24.8 7.3 Z" fill="#C6FF4A" />
    </svg>
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`group/logo inline-flex items-center gap-2 ${className}`}>
      <LogoMark />
      <span className="text-[15px] font-semibold tracking-[0.14em]">NUNYA</span>
    </span>
  );
}
