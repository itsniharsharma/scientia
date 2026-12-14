// Lets any button (e.g. the phone top bar's Help) open or close the helpdesk
// mounted once in App.tsx. Mark such buttons with data-helpdesk-toggle so the
// panel's outside-click handler doesn't close it first.
export const HELPDESK_TOGGLE_EVENT = 'helpdesk:toggle';
export const toggleHelpdesk = () => window.dispatchEvent(new Event(HELPDESK_TOGGLE_EVENT));
