import { Suspense, useEffect, useRef, useState } from 'react';
import { lazyPage } from '../../lib/lazy-page';
import { matchPath, useLocation } from 'react-router-dom';
import { HelpdeskTrigger } from './HelpdeskTrigger';
import { useHelpdeskChat } from './useHelpdeskChat';
import { HELPDESK_TOGGLE_EVENT } from './toggle';

// The trigger button must load instantly on every route; the full chat
// surface (markdown rendering, message list, composer) is only needed once
// a user actually opens it.
const HelpdeskPanel = lazyPage(() => import('./HelpdeskPanel').then((m) => ({ default: m.HelpdeskPanel })));

/**
 * Mounted once at the application root (see App.tsx), outside <Routes> —
 * this is what keeps the floating "+" and any in-progress conversation
 * available across every route without per-page duplication.
 */
export function GlobalHelpdesk() {
  const [isOpen, setIsOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const chat = useHelpdeskChat();
  // Never available while a student is taking an exam: it is an AI assistant,
  // and its button covers the exam's action bar on phones.
  const { pathname } = useLocation();
  const inExam = !!matchPath('/student/attempts/:attemptId/exam', pathname);

  useEffect(() => {
    const toggle = () => setIsOpen((v) => !v);
    window.addEventListener(HELPDESK_TOGGLE_EVENT, toggle);
    return () => window.removeEventListener(HELPDESK_TOGGLE_EVENT, toggle);
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    function handleOutsideClick(e: MouseEvent) {
      const target = e.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      if (target instanceof Element && target.closest('[data-helpdesk-toggle]')) return;
      setIsOpen(false);
    }
    function handleEscape(e: globalThis.KeyboardEvent) {
      if (e.key === 'Escape') setIsOpen(false);
    }

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  if (inExam) return null;

  return (
    <>
      {/* Phones reach Help from the top bar (app) or the menu (site), never a floating button. */}
      <div ref={triggerRef} className="max-md:hidden">
        <HelpdeskTrigger isOpen={isOpen} onClick={() => setIsOpen((v) => !v)} />
      </div>

      {isOpen && (
        <Suspense fallback={null}>
          <HelpdeskPanel
            panelRef={panelRef}
            messages={chat.messages}
            isSubmitting={chat.isSubmitting}
            onSubmit={chat.submit}
            onRetry={chat.retry}
            onClose={() => setIsOpen(false)}
          />
        </Suspense>
      )}
    </>
  );
}
