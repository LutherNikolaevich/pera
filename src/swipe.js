import { swipeGuard } from './gesture.js';

export const SWIPE_EDGE_ZONE = 24;
export const SWIPE_AXIS_SLOP = 10;

const INTERACTIVE_SELECTOR =
  'button, a, input, textarea, select, label, summary, [role="button"], [role="link"], [contenteditable]:not([contenteditable="false"])';
const OVERLAY_SELECTOR = 'dialog[open], .row-menu, .acct-menu, .fab-actions, [role="menu"]';

const activePointers = new Set();
const startSnapshots = new Map();
const multiHandlers = new Set();
let tracking = false;

// Capture overlay/focus state on the window capture phase, before app
// handlers can close a menu or move focus in response to the same press.
const onPointerDown = (e) => {
  activePointers.add(e.pointerId);
  startSnapshots.set(e.pointerId, {
    overlayOpen: overlayIsOpen(),
    fieldFocused: fieldIsFocused()
  });
  if (activePointers.size > 1) {
    for (const fn of multiHandlers) fn(e);
  }
};

const onPointerUp = (e) => {
  activePointers.delete(e.pointerId);
  startSnapshots.delete(e.pointerId);
};

const cancelPointers = () => {
  const had = activePointers.size > 0;
  activePointers.clear();
  startSnapshots.clear();
  if (!had) return;
  for (const fn of multiHandlers) fn();
};

const ensureTracking = () => {
  if (tracking || typeof window === 'undefined') return;
  tracking = true;
  window.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('pointerup', onPointerUp, true);
  window.addEventListener('pointercancel', onPointerUp, true);
  window.addEventListener('blur', cancelPointers);
};

export const trackPointers = (onMulti) => {
  ensureTracking();
  multiHandlers.add(onMulti);
  return () => multiHandlers.delete(onMulti);
};

// Menus like the account row popover stay in the DOM at all times and are only
// hidden with CSS, so an overlay counts as open only when it is actually shown.
const overlayIsVisible = (el) => {
  if (el.matches?.('dialog[open]')) return true;
  const style = getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.pointerEvents === 'none') return false;
  return el.getClientRects().length > 0;
};

export const overlayIsOpen = () => {
  if (typeof document === 'undefined') return false;
  return Array.from(document.querySelectorAll(OVERLAY_SELECTOR)).some(overlayIsVisible);
};

export const fieldIsFocused = () => {
  if (typeof document === 'undefined') return false;
  const el = document.activeElement;
  if (!el || el === document.body) return false;
  if (el.isContentEditable) return true;
  return !!el.matches?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])');
};

export const hasHorizontalScroller = (target, stopAt) => {
  let el = target instanceof Element ? target : target?.parentElement;
  while (el && el !== stopAt && el !== document.body && el !== document.documentElement) {
    const style = getComputedStyle(el);
    if ((style.overflowX === 'auto' || style.overflowX === 'scroll') && el.scrollWidth > el.clientWidth + 2) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
};

export const targetBlocksSwipe = (target, { owner, stopAt, allowInteractive = false, extraSelector, ignoreSelector } = {}) => {
  if (!(target instanceof Element)) return false;
  const extra = extraSelector || ignoreSelector;
  if (extra && target.closest(extra)) return true;
  if (target.closest('[data-swipe-ignore]')) return true;
  const ownerEl = target.closest('[data-swipe-owner]');
  if (ownerEl && owner !== ownerEl.dataset.swipeOwner) return true;
  if (!allowInteractive && target.closest(INTERACTIVE_SELECTOR)) return true;
  return hasHorizontalScroller(target, stopAt);
};

// One gate for every swipe start: primary pointer, no multi-touch, no open
// dialog/menu, no focused field, and no competing target.
export const swipeStartAllowed = (e, guardOptions = {}) => {
  const blockedTarget =
    guardOptions.blockedTarget ?? targetBlocksSwipe(e.target, guardOptions);
  const snapshot = startSnapshots.get(e.pointerId);
  return swipeGuard({
    primary: e.isPrimary !== false,
    button: e.button ?? 0,
    pointers: activePointers.size || 1,
    overlayOpen: snapshot ? snapshot.overlayOpen : overlayIsOpen(),
    fieldFocused: snapshot ? snapshot.fieldFocused : fieldIsFocused(),
    blockedTarget
  });
};
