import { useEffect, useRef } from 'react';
import { ChatMessage, type HelpdeskMessage } from './ChatMessage';
import { HelpdeskEmptyState } from './HelpdeskEmptyState';
import { ChatComposer } from './ChatComposer';

function CloseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
      <path d="M12 4L4 12M4 4l8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

interface HelpdeskPanelProps {
  messages: HelpdeskMessage[];
  isSubmitting: boolean;
  onSubmit: (query: string) => void;
  onRetry: (assistantMessageId: string) => void;
  onClose: () => void;
  panelRef: React.RefObject<HTMLDivElement>;
}

export function HelpdeskPanel({ messages, isSubmitting, onSubmit, onRetry, onClose, panelRef }: HelpdeskPanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="false"
      aria-label="Schoolhunt Helpdesk"
      className={[
        'fixed z-50 flex flex-col overflow-hidden rounded-2xl border border-ink-200 bg-white shadow-xl',
        'dark:border-ink-700 dark:bg-ink-900',
        // Phones: a sheet below the top bar. Larger screens: docked above the floating trigger.
        'inset-x-2 bottom-2 top-16',
        'sm:inset-x-auto sm:top-auto sm:bottom-24 sm:right-6 sm:h-[600px] sm:w-[420px] sm:max-h-[calc(100vh-7.5rem)]',
      ].join(' ')}
    >
      {/* Header */}
      <div className="flex items-start justify-between border-b border-ink-100 px-4 py-3.5 dark:border-ink-800">
        <div>
          <h2 className="text-sm font-bold text-ink-900 dark:text-white">Schoolhunt Helpdesk</h2>
          <p className="mt-0.5 text-xs text-ink-500 dark:text-ink-400">Knowledge, whenever you need it.</p>
        </div>
        <button
          onClick={onClose}
          aria-label="Close Schoolhunt Helpdesk"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-400 transition-colors hover:bg-ink-100 hover:text-ink-600 dark:text-ink-500 dark:hover:bg-ink-800 dark:hover:text-ink-300"
        >
          <CloseIcon />
        </button>
      </div>

      {/* Body */}
      {messages.length === 0 ? (
        <HelpdeskEmptyState onSelectQuestion={onSubmit} />
      ) : (
        <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
          {messages.map((message) => (
            <ChatMessage key={message.id} message={message} onRetry={message.status === 'error' ? () => onRetry(message.id) : undefined} />
          ))}
        </div>
      )}

      <ChatComposer onSubmit={onSubmit} disabled={isSubmitting} />
    </div>
  );
}
