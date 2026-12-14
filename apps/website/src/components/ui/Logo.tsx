import { BRAND } from '../../config/brand';

/** Schoolhunt mark: a green tile with an "S" and a saffron dot. */
export function LogoMark({ size = 28, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className={`shrink-0 ${className}`}>
      <rect width="32" height="32" rx="8" className="fill-brand-700 dark:fill-brand-600" />
      <path
        d="M20.6 11.2c-.9-1.5-2.6-2.4-4.7-2.4-2.9 0-4.9 1.6-4.9 3.9 0 2.2 1.6 3.2 4.4 3.8l1.3.3c1.6.4 2.2.8 2.2 1.6 0 1-1.1 1.7-2.8 1.7-1.6 0-2.8-.7-3.4-1.9l-2.6 1.4c1 2 3.2 3.3 6 3.3 3.2 0 5.4-1.7 5.4-4.2 0-2.2-1.4-3.3-4.5-4l-1.3-.3c-1.5-.3-2.1-.7-2.1-1.4 0-.9.9-1.5 2.3-1.5 1.2 0 2.1.5 2.6 1.3l2.1-1.6z"
        fill="#fff"
      />
      <circle cx="23.5" cy="23.5" r="2.2" fill="#F9A325" />
    </svg>
  );
}

export function Logo({ size = 28, inverted = false }: { size?: number; inverted?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark size={size} />
      <span
        className={[
          'font-display text-[19px] font-extrabold tracking-tight',
          inverted ? 'text-white' : 'text-ink-900 dark:text-white',
        ].join(' ')}
      >
        {BRAND.name}
      </span>
    </span>
  );
}
