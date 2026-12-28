// A native form listener runs before React's bubbling keydown handler.
export function shortcutBlocked(event: KeyboardEvent) {
  return event.defaultPrevented || event.isComposing || event.repeat ||
    event.ctrlKey || event.altKey || event.metaKey || event.shiftKey ||
    (event.target instanceof Element && !!event.target.closest('dialog, [role="dialog"]')) ||
    !!document.querySelector('dialog[open], [aria-modal="true"][role="dialog"], :is(.theme-popover:popover-open)');
}
