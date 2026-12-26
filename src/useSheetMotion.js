import { useEffect, useRef } from 'react';
import {
  projectVelocity,
  releaseVelocity,
  rubberBand,
  stepSpring,
  isSpringAtRest,
  SPRING_SETTLE,
  SPRING_CLOSE
} from './gesture.js';

const DISMISS_PROJECTION = 0.4;
const REDUCED_CLOSE_MS = 180;
const CSS_CLOSE_MS = 220;
const WAAPI_CLOSE_MS = 200;

const heightOf = (el) => el.offsetHeight || el.getBoundingClientRect().height || window.innerHeight;

const applyY = (el, y) => {
  el.style.transform = y === 0 ? '' : `translateY(${y}px)`;
};

// Read the live (presentation) translateY, never the logical target.
const readY = (el) => {
  const t = getComputedStyle(el).transform;
  if (!t || t === 'none') return 0;
  try {
    return new DOMMatrixReadOnly(t).m42;
  } catch {
    return 0;
  }
};

// A <dialog> that can be dragged down to dismiss: 1:1 tracking, momentum
// projection on release, velocity handoff into the spring, and re-grabbing at
// any point (including mid-settle or mid-close) from the on-screen value.
export function useSheetMotion(dialogRef, setClosing, options = {}) {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const mRef = useRef(null);
  if (!mRef.current) {
    mRef.current = {
      raf: 0,
      timer: 0,
      anim: null,
      phase: 'idle',
      y: 0,
      v: 0,
      startY: 0,
      pointerId: null,
      samples: []
    };
  }

  useEffect(
    () => () => {
      const m = mRef.current;
      if (m.raf) cancelAnimationFrame(m.raf);
      if (m.timer) clearTimeout(m.timer);
      if (m.anim) {
        m.anim.cancel();
        m.anim = null;
      }
    },
    []
  );

  const clearTimers = () => {
    const m = mRef.current;
    if (m.raf) {
      cancelAnimationFrame(m.raf);
      m.raf = 0;
    }
    if (m.timer) {
      clearTimeout(m.timer);
      m.timer = 0;
    }
    if (m.anim) {
      m.anim.cancel();
      m.anim = null;
    }
  };

  const finalize = (el, after) => {
    const m = mRef.current;
    if (el.open) el.close();
    clearTimers();
    el.style.transform = '';
    el.style.animation = '';
    el.style.willChange = '';
    m.y = 0;
    m.v = 0;
    m.phase = 'idle';
    m.pointerId = null;
    m.samples = [];
    setClosing(false);
    if (typeof after === 'function') after();
  };

  const runSpring = (target, velocity, config, onDone) => {
    const m = mRef.current;
    const el = dialogRef.current;
    if (!el) return;
    if (m.raf) cancelAnimationFrame(m.raf);
    el.style.willChange = 'transform';
    m.v = velocity;
    let prev = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, Math.max(0, (now - prev) / 1000));
      prev = now;
      const next = stepSpring({ x: m.y, v: m.v, target }, dt, config);
      m.y = next.x;
      m.v = next.v;
      if (isSpringAtRest({ x: m.y, v: m.v, target })) {
        m.y = target;
        m.raf = 0;
        applyY(el, target);
        onDone?.();
        return;
      }
      applyY(el, m.y);
      m.raf = requestAnimationFrame(tick);
    };
    m.raf = requestAnimationFrame(tick);
  };

  const reset = () => {
    const m = mRef.current;
    clearTimers();
    const el = dialogRef.current;
    if (el) {
      el.style.transform = '';
      el.style.animation = '';
      el.style.willChange = '';
    }
    m.phase = 'idle';
    m.y = 0;
    m.v = 0;
    m.pointerId = null;
    m.samples = [];
  };

  const close = (after) => {
    const m = mRef.current;
    const el = dialogRef.current;
    if (!el || !el.open || m.phase === 'closing') return;
    const opts = optionsRef.current;
    const startY = m.phase === 'idle' ? 0 : Math.max(0, readY(el));
    clearTimers();
    m.pointerId = null;
    m.phase = 'closing';
    setClosing(true);
    if (opts.reducedMotion?.()) {
      m.timer = setTimeout(() => {
        m.timer = 0;
        finalize(el, after);
      }, REDUCED_CLOSE_MS);
      return;
    }
    if (!opts.canDrag?.()) {
      m.timer = setTimeout(() => {
        m.timer = 0;
        finalize(el, after);
      }, CSS_CLOSE_MS);
      return;
    }
    if (typeof el.animate === 'function') {
      const anim = el.animate(
        [
          { transform: startY ? `translateY(${startY}px)` : 'translateY(0)' },
          { transform: 'translateY(100%)' }
        ],
        { duration: WAAPI_CLOSE_MS, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'forwards' }
      );
      m.anim = anim;
      anim.finished.then(
        () => {
          if (m.anim !== anim) return;
          finalize(el, after);
        },
        () => {}
      );
      return;
    }
    m.timer = setTimeout(() => {
      m.timer = 0;
      finalize(el, after);
    }, CSS_CLOSE_MS);
  };

  const onPointerDown = (e) => {
    const opts = optionsRef.current;
    if (!opts.canDrag?.() || e.button > 0) return;
    if (e.target.closest('button, a, input, select, textarea, label')) return;
    const m = mRef.current;
    const el = dialogRef.current;
    if (!el) return;
    if (m.pointerId !== null && m.pointerId !== e.pointerId) return;
    const y = readY(el);
    clearTimers();
    if (m.phase === 'closing') setClosing(false);
    opts.onGrab?.();
    m.phase = 'drag';
    m.y = y;
    m.v = 0;
    m.startY = e.clientY;
    m.pointerId = e.pointerId;
    m.samples = [{ y: e.clientY, t: performance.now() }];
    el.style.animation = 'none';
    el.style.willChange = 'transform';
    applyY(el, y);
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Pointer capture is best effort.
    }
  };

  const onPointerMove = (e) => {
    const m = mRef.current;
    if (m.phase !== 'drag' || e.pointerId !== m.pointerId) return;
    const el = dialogRef.current;
    if (!el) return;
    const raw = e.clientY - m.startY;
    const y = raw < 0 ? -rubberBand(-raw, heightOf(el), 0.55) : raw;
    m.y = y;
    applyY(el, y);
    const t = performance.now();
    m.samples.push({ y: e.clientY, t });
    while (m.samples.length > 2 && t - m.samples[0].t > 150) m.samples.shift();
  };

  const finishDrag = (e, cancelled) => {
    const m = mRef.current;
    if (m.phase !== 'drag') return;
    if (e && e.pointerId !== undefined && e.pointerId !== m.pointerId) return;
    const el = dialogRef.current;
    if (!el) return;
    m.pointerId = null;
    const opts = optionsRef.current;
    const height = heightOf(el);
    const velocity = cancelled ? 0 : releaseVelocity(m.samples);
    const projected = m.y + projectVelocity(velocity);
    const dismiss = !cancelled && projected > height * DISMISS_PROJECTION;
    if (opts.reducedMotion?.()) {
      if (dismiss) {
        finalize(el, null);
      } else {
        m.phase = 'idle';
        m.y = 0;
        m.v = 0;
        applyY(el, 0);
        el.style.willChange = '';
      }
      return;
    }
    if (dismiss) {
      m.phase = 'closing';
      setClosing(true);
      opts.haptic?.();
      runSpring(height, Math.max(0, velocity), SPRING_CLOSE, () => finalize(el, null));
    } else {
      m.phase = 'settling';
      runSpring(0, velocity, SPRING_SETTLE, () => {
        m.phase = 'idle';
        el.style.willChange = '';
      });
    }
  };

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: (e) => finishDrag(e, false),
    onPointerCancel: (e) => finishDrag(e, true),
    close,
    reset,
    isInteracting: () => mRef.current.phase !== 'idle'
  };
}
