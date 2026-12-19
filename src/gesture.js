// Gesture physics for fluid, interruptible sheet motion.
// Pure functions so they can be unit-tested without a DOM.

export const DECELERATION_RATE = 0.998;

// Apple's momentum projection: where a flick is heading, in px.
export const projectVelocity = (velocity, rate = DECELERATION_RATE) => (velocity / 1000) * (rate / (1 - rate));

// Progressive resistance past a boundary (px in, px out).
export const rubberBand = (overshoot, dimension, constant = 0.55) =>
  (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));

// Instantaneous velocity in px/s from recent pointer samples ({ y, t } in px and ms).
export const releaseVelocity = (samples, windowMs = 100) => {
  if (!samples || samples.length < 2) return 0;
  const last = samples[samples.length - 1];
  const cutoff = last.t - windowMs;
  let first = last;
  for (let i = samples.length - 2; i >= 0; i--) {
    if (samples[i].t < cutoff) {
      // Sparse events: fall back to the sample just before the window.
      if (first === last) first = samples[i];
      break;
    }
    first = samples[i];
  }
  const dt = last.t - first.t;
  if (dt <= 0) return 0;
  return ((last.y - first.y) / dt) * 1000;
};

// Horizontal velocity from samples ({ x, t } in px and ms).
export const releaseVelocityX = (samples, windowMs = 100) => {
  if (!samples || samples.length < 2) return 0;
  const last = samples[samples.length - 1];
  const cutoff = last.t - windowMs;
  let first = last;
  for (let i = samples.length - 2; i >= 0; i--) {
    if (samples[i].t < cutoff) {
      if (first === last) first = samples[i];
      break;
    }
    first = samples[i];
  }
  const dt = last.t - first.t;
  if (dt <= 0) return 0;
  return ((last.x - first.x) / dt) * 1000;
};

// Decide once which axis a pointer gesture belongs to.
export const axisLock = (dx, dy, slop = 10) => {
  if (Math.abs(dx) < slop && Math.abs(dy) < slop) return null;
  return Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
};

// Whether a horizontal drag should commit or spring back.
export const swipeIntent = ({ offset, velocity, size, distanceRatio = 0.35, velocityThreshold = 500 }) => {
  const projected = offset + projectVelocity(velocity);
  const fling = Math.abs(velocity) >= velocityThreshold && Math.sign(velocity) === Math.sign(offset || velocity);
  const commit = Math.abs(projected) >= size * distanceRatio || fling;
  const direction = Math.sign(commit ? projected : offset || velocity);
  return { commit, direction, projected };
};

// Shared gate for starting any horizontal swipe or row drag.
export const swipeGuard = ({
  primary = true,
  button = 0,
  pointers = 1,
  overlayOpen = false,
  fieldFocused = false,
  blockedTarget = false
} = {}) =>
  primary && button <= 0 && pointers <= 1 && !overlayOpen && !fieldFocused && !blockedTarget;

export const SPRING_SETTLE = { response: 0.3, damping: 1 };
export const SPRING_CLOSE = { response: 0.28, damping: 1 };

// One frame of a damped spring stepped at 240Hz internally for stability.
export const stepSpring = (state, dt, { response = 0.3, damping = 1 } = {}) => {
  const omega = (2 * Math.PI) / response;
  let left = Math.min(Math.max(dt, 0), 1 / 30);
  let { x, v } = state;
  const target = state.target ?? 0;
  const step = 1 / 240;
  while (left > 1e-6) {
    const h = Math.min(step, left);
    left -= h;
    const a = -omega * omega * (x - target) - 2 * damping * omega * v;
    v += a * h;
    x += v * h;
  }
  return { ...state, x, v };
};

export const isSpringAtRest = ({ x, v, target = 0 }) => Math.abs(x - target) < 0.5 && Math.abs(v) < 5;
