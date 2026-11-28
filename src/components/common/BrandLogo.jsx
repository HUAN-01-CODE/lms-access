export function BrandLogo({ compact = false, onDark = false, size = 'md' }) {
  const iconClass = compact
    ? 'h-8 w-8'
    : size === 'lg'
    ? 'h-8 w-8'
    : 'h-7 w-7';
  const textClass =
    size === 'lg'
      ? 'text-[1.35rem]'
      : size === 'sm'
      ? 'text-[1.06rem]'
      : 'text-[1.2rem]';

  return (
    <span className="inline-flex items-center gap-2">
      <svg
        viewBox="0 0 56 56"
        fill="none"
        aria-hidden="true"
        className={`${iconClass} shrink-0`}
      >
        <rect
          x="12"
          y="4"
          width="34"
          height="40"
          rx="7"
          transform="rotate(9 29 24)"
          fill="var(--deck)"
        />
        <rect
          x="6"
          y="8"
          width="34"
          height="40"
          rx="7"
          fill={onDark ? 'var(--navy-2)' : 'var(--navy)'}
        />
        <rect x="12" y="18" width="18" height="3" rx="1.5" fill="var(--navy-ink)" />
        <rect
          x="12"
          y="25"
          width="12"
          height="3"
          rx="1.5"
          fill="var(--navy-ink)"
          opacity="0.55"
        />
        <circle cx="38" cy="39" r="10.5" fill="var(--hl)" />
        <path
          d="M38 34V44M33 39H43"
          stroke={onDark ? '#1B2A4A' : 'var(--navy)'}
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>
      {!compact && (
        <span
          className={`${textClass} font-bold tracking-tight ${
            onDark ? 'text-white' : 'text-[var(--navy)]'
          }`}
        >
          Access<span className={onDark ? 'text-[var(--hl)]' : 'text-[var(--navy)]'}>+</span>
        </span>
      )}
    </span>
  );
}
