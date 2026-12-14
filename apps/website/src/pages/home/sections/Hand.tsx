// Hand-drawn marks for the marketing pages: a pen underline and a margin
// note with an arrow, like a teacher marking up a page.
import type { ReactNode } from 'react';

/** Wraps words with a loose, hand-drawn underline. */
export function Underline({ children, className = 'text-saffron-400' }: { children: ReactNode; className?: string }) {
  return (
    <span className="relative inline-block whitespace-nowrap">
      {children}
      <svg
        aria-hidden="true"
        viewBox="0 0 240 14"
        preserveAspectRatio="none"
        className={`pointer-events-none absolute -bottom-2 left-0 h-[0.32em] w-full ${className}`}
      >
        <path
          d="M3 9.5C42 4.5 88 3 131 5.2c34 1.7 70 4.6 106-1.2"
          fill="none"
          stroke="currentColor"
          strokeWidth="5"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

/** A handwritten margin note with a curved arrow pointing left or down. */
export function Note({
  children,
  arrow = 'left',
  className = '',
}: {
  children: ReactNode;
  arrow?: 'left' | 'down';
  className?: string;
}) {
  return (
    <div className={`pointer-events-none select-none font-hand text-[22px] leading-none text-saffron-600 dark:text-saffron-400 ${className}`}>
      {arrow === 'down' ? (
        <div className="flex flex-col items-start">
          <span className="-rotate-3">{children}</span>
          <svg aria-hidden="true" viewBox="0 0 60 50" className="ml-6 mt-1 h-10 w-12">
            <path d="M6 4c18 4 32 16 36 38" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M34 36l8 8 5-10" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      ) : (
        <div className="flex items-center gap-1">
          <svg aria-hidden="true" viewBox="0 0 64 40" className="h-8 w-14 shrink-0">
            <path d="M60 30C44 34 22 30 8 12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M6 22l2-11 11 3" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="-rotate-2">{children}</span>
        </div>
      )}
    </div>
  );
}
