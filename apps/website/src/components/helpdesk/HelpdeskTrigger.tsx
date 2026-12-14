import { Icon } from '../ui/Icon';

function ChatIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z" />
    </svg>
  );
}

export function HelpdeskTrigger({ isOpen, onClick }: { isOpen: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-label={isOpen ? 'Close Schoolhunt Helpdesk' : 'Open Schoolhunt Helpdesk'}
      aria-expanded={isOpen}
      style={{ bottom: 'calc(1.25rem + var(--fab-offset, 0px))' }}
      className={[
        'fixed right-4 z-50 flex h-11 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold sm:right-6',
        'bg-ink-900 text-white shadow-pop transition-colors hover:bg-ink-800',
        'dark:bg-white dark:text-ink-900 dark:hover:bg-ink-100',
      ].join(' ')}
    >
      {isOpen ? <Icon name="x" size={18} /> : <ChatIcon />}
      <span className={isOpen ? 'sr-only' : 'hidden sm:inline'}>Help</span>
    </button>
  );
}
