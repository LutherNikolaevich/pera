// Pure helpers for scrubbing the floating bottom nav bar.
// The pill follows the finger 1:1 between slot centers and releases commit a tab.

import { rubberBand } from './gesture.js';

export const NAV_SCRUB_VELOCITY = 420;

// Pill offset from the active slot for a horizontal finger delta, with rubber-band
// resistance past the first and last slot centers.
export const navPillOffset = ({ dx = 0, centers = [], activeIndex = 0, size = 1, rubber = 0.55 } = {}) => {
  if (centers.length === 0) return dx;
  const base = centers[Math.min(Math.max(activeIndex, 0), centers.length - 1)] ?? centers[0];
  const min = centers[0];
  const max = centers[centers.length - 1];
  const target = base + dx;
  if (target < min) return min - base - rubberBand(min - target, size, rubber);
  if (target > max) return max - base + rubberBand(target - max, size, rubber);
  return dx;
};

// The tab slot whose center is nearest to a pointer x position.
export const nearestNavSlot = (clientX, rects) => {
  if (!rects || rects.length === 0) return 0;
  let nearest = 0;
  let best = Infinity;
  rects.forEach((rect, i) => {
    const center = rect.left + rect.width / 2;
    const distance = Math.abs(clientX - center);
    if (distance < best) {
      best = distance;
      nearest = i;
    }
  });
  return nearest;
};

// Which tab to commit on release. Releasing over another tab picks it; releasing
// on the starting tab commits only a flick, one tab in the flick direction.
// Returns null when the pill should snap back without navigating.
export const navScrubTarget = ({ activeIndex = 0, hoverIndex = null, velocity = 0, count = 0 } = {}) => {
  if (count <= 0 || hoverIndex === null || hoverIndex === undefined) return null;
  const hover = Math.min(Math.max(hoverIndex, 0), count - 1);
  if (hover !== activeIndex) return hover;
  if (Math.abs(velocity) < NAV_SCRUB_VELOCITY) return null;
  const step = velocity < 0 ? 1 : -1;
  const next = activeIndex + step;
  return next >= 0 && next < count ? next : null;
};
