import { useEffect, useRef } from 'react';
import {
  axisLock,
  rubberBand,
  releaseVelocityX,
  swipeIntent,
  stepSpring,
  isSpringAtRest,
  SPRING_SETTLE
} from './gesture.js';
import { prefersReducedMotion } from './perf.jsx';
import { SWIPE_AXIS_SLOP, swipeStartAllowed, trackPointers } from './swipe.js';

const DEFAULT_DISTANCE_RATIO = 0.22;
const DEFAULT_VELOCITY = 420;

const setOffset = (el, x) => {
  el.style.willChange = 'translate';
  el.style.translate = `${Math.round(x * 100) / 100}px 0`;
};

const clearOffset = (el) => {
  if (!el) return;
  el.classList.remove('is-swiping');
  el.style.translate = '';
  el.style.willChange = '';
};

// One horizontal swipe gesture: pure 1:1 follow-finger translation, axis lock,
// momentum commit, spring snap-back, and reduced-motion detect-and-commit.
export function useHorizontalSwipe(options = {}) {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const mRef = useRef(null);
  if (!mRef.current) {
    mRef.current = {
      phase: 'idle',
      pointerId: null,
      el: null,
      startX: 0,
      startY: 0,
      startOffset: 0,
      x: 0,
      axis: null,
      samples: [],
      raf: 0,
      clickCleanup: null
    };
  }

  const cancelFrame = () => {
    const m = mRef.current;
    if (m.raf) {
      cancelAnimationFrame(m.raf);
      m.raf = 0;
    }
  };

  const cancelClickSuppression = () => {
    const m = mRef.current;
    if (m.clickCleanup) {
      m.clickCleanup();
      m.clickCleanup = null;
    }
  };

  const suppressNextClick = () => {
    const m = mRef.current;
    cancelClickSuppression();
    const onClick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      cleanup();
    };
    const timer = setTimeout(() => cleanup(), 450);
    const cleanup = () => {
      window.removeEventListener('click', onClick, true);
      clearTimeout(timer);
      m.clickCleanup = null;
    };
    m.clickCleanup = cleanup;
    window.addEventListener('click', onClick, true);
  };

  const resetIdle = (el) => {
    const m = mRef.current;
    cancelFrame();
    clearOffset(el || m.el);
    m.phase = 'idle';
    m.pointerId = null;
    m.el = null;
    m.axis = null;
    m.x = 0;
    m.samples = [];
  };

  const snapBack = (el, from, velocity) => {
    const m = mRef.current;
    cancelFrame();
    if (prefersReducedMotion() || Math.abs(from) < 0.5) {
      resetIdle(el);
      return;
    }
    m.phase = 'settling';
    m.el = el;
    m.pointerId = null;
    let x = from;
    let v = velocity;
    let prev = performance.now();
    const tick = (now) => {
      if (m.el !== el || m.phase !== 'settling') return;
      const dt = Math.min(0.05, Math.max(0, (now - prev) / 1000));
      prev = now;
      const next = stepSpring({ x, v, target: 0 }, dt, SPRING_SETTLE);
      x = next.x;
      v = next.v;
      m.x = x;
      setOffset(el, x);
      if (isSpringAtRest({ x, v, target: 0 })) {
        m.raf = 0;
        resetIdle(el);
        return;
      }
      m.raf = requestAnimationFrame(tick);
    };
    m.raf = requestAnimationFrame(tick);
  };

  const resolveOffset = (el, raw) => {
    const dir = raw >= 0 ? 1 : -1;
    const mode = optionsRef.current.directionMode?.(dir) ?? 'free';
    if (mode === 'none') return 0;
    if (mode === 'rubber') {
      const size = Math.max(1, el.clientWidth || el.offsetWidth || window.innerWidth);
      return dir * rubberBand(Math.abs(raw), size, 0.55);
    }
    return raw;
  };

  const releaseCapture = () => {
    const m = mRef.current;
    if (!m.el || m.pointerId === null) return;
    try {
      m.el.releasePointerCapture?.(m.pointerId);
    } catch {
      // Best effort.
    }
  };

  const finish = (cancelled) => {
    const m = mRef.current;
    if (!m.el || m.phase === 'idle') return;
    if (m.phase === 'settling') return;
    const el = m.el;
    const axis = m.axis;
    releaseCapture();
    m.pointerId = null;
    if (axis !== 'x') {
      resetIdle(el);
      return;
    }
    if (cancelled) {
      snapBack(el, m.x, 0);
      return;
    }
    const opts = optionsRef.current;
    const velocity = releaseVelocityX(m.samples);
    const size = Math.max(1, el.clientWidth || el.offsetWidth || window.innerWidth);
    const intent = swipeIntent({
      offset: m.x,
      velocity,
      size,
      distanceRatio: opts.distanceRatio ?? DEFAULT_DISTANCE_RATIO,
      velocityThreshold: opts.velocityThreshold ?? DEFAULT_VELOCITY
    });
    const dir = intent.direction || Math.sign(m.x) || Math.sign(velocity);
    const mode = opts.directionMode?.(dir) ?? 'free';
    if (intent.commit && dir !== 0 && mode === 'free') {
      const commit = opts.onCommit;
      resetIdle(el);
      commit?.(dir);
      return;
    }
    snapBack(el, m.x, velocity);
  };

  const cancelActive = () => {
    const m = mRef.current;
    if (m.phase === 'drag' || m.phase === 'pending') finish(true);
  };

  useEffect(() => {
    const untrack = trackPointers(cancelActive);
    return () => {
      untrack();
      const m = mRef.current;
      cancelFrame();
      cancelClickSuppression();
      clearOffset(m.el);
      m.phase = 'idle';
      m.pointerId = null;
      m.el = null;
    };
  }, []);

  const onPointerDown = (e) => {
    const m = mRef.current;
    const opts = optionsRef.current;
    if (opts.enabled === false) return;
    if (typeof opts.enabled === 'function' && !opts.enabled(e)) return;
    if (m.pointerId !== null || m.phase === 'drag') return;
    const allowed = swipeStartAllowed(e, {
      owner: opts.owner,
      stopAt: e.currentTarget,
      ignoreSelector: opts.ignoreSelector
    }) && (opts.canStart ? opts.canStart(e) : true);
    if (!allowed) return;
    // The listener surface and the dragged surface can differ: the app root
    // catches presses over blank space, while the view pane does the moving.
    const el = (typeof opts.resolveEl === 'function' ? opts.resolveEl(e) : null) || e.currentTarget;
    if (!el) return;
    cancelFrame();
    cancelClickSuppression();
    const current = m.phase === 'settling' && m.el === el ? m.x : 0;
    m.phase = 'pending';
    m.pointerId = e.pointerId;
    m.el = el;
    m.startX = e.clientX;
    m.startY = e.clientY;
    m.startOffset = current;
    m.x = current;
    m.axis = null;
    m.samples = [{ x: e.clientX, t: performance.now() }];
    try {
      el.setPointerCapture?.(e.pointerId);
    } catch {
      // Best effort.
    }
  };

  const onPointerMove = (e) => {
    const m = mRef.current;
    if (!m.el || m.pointerId !== e.pointerId || m.phase === 'settling' || m.phase === 'idle') return;
    const dx = e.clientX - m.startX;
    const dy = e.clientY - m.startY;
    if (!m.axis) {
      const nextAxis = axisLock(dx, dy, SWIPE_AXIS_SLOP);
      if (!nextAxis) return;
      if (nextAxis === 'y') {
        const el = m.el;
        releaseCapture();
        m.pointerId = null;
        m.phase = 'idle';
        if (Math.abs(m.x) > 0.5 && !prefersReducedMotion()) snapBack(el, m.x, 0);
        else resetIdle(el);
        return;
      }
      m.axis = 'x';
      m.phase = 'drag';
      if (!prefersReducedMotion()) m.el.classList.add('is-swiping');
      suppressNextClick();
    }
    if (m.axis !== 'x') return;
    if (e.cancelable) e.preventDefault();
    const raw = m.startOffset + dx;
    const x = resolveOffset(m.el, raw);
    m.x = x;
    if (!prefersReducedMotion()) setOffset(m.el, x);
    const t = performance.now();
    m.samples.push({ x: e.clientX, t });
    while (m.samples.length > 2 && t - m.samples[0].t > 160) m.samples.shift();
  };

  const onPointerUp = (e) => {
    const m = mRef.current;
    if (!m.el || m.pointerId !== e.pointerId) return;
    if (m.axis === 'x') {
      const t = performance.now();
      m.samples.push({ x: e.clientX, t });
      while (m.samples.length > 2 && t - m.samples[0].t > 160) m.samples.shift();
    }
    finish(false);
  };

  const onPointerCancel = (e) => {
    const m = mRef.current;
    if (!m.el || m.pointerId !== e.pointerId) return;
    finish(true);
  };

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel };
}
