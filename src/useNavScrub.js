import { useEffect, useRef, useState } from 'react';
import { axisLock, isSpringAtRest, releaseVelocityX, stepSpring, SPRING_SETTLE } from './gesture.js';
import { nearestNavSlot, navPillOffset, navScrubTarget } from './navScrub.js';
import { prefersReducedMotion } from './perf.jsx';
import { SWIPE_AXIS_SLOP, swipeStartAllowed, trackPointers } from './swipe.js';

const NAV_SLOTS = '.nav-list a';
// Safety net: drop a pending preview if the view never catches up.
const COMMIT_FALLBACK_MS = 1000;

const slotRects = (nav) =>
  Array.from(nav?.querySelectorAll?.(NAV_SLOTS) || [], (el) => el.getBoundingClientRect());

const setPillX = (pill, x) => {
  if (!pill) return;
  pill.style.translate = `${Math.round(x * 100) / 100}px 0`;
};

// iOS-style tab bar scrubbing: press anywhere on the bar, drag horizontally
// after the shared axis lock. The pill is driven imperatively 1:1 with the
// finger (no transition, no re-render per move); releasing over a tab commits
// through the normal view change, otherwise the pill springs back.
export function useNavScrub(options = {}) {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const [previewIndex, setPreviewIndex] = useState(null);
  const [scrubbing, setScrubbing] = useState(false);
  const previewRef = useRef(null);

  const mRef = useRef(null);
  if (!mRef.current) {
    mRef.current = {
      phase: 'idle',
      pointerId: null,
      el: null,
      pill: null,
      startX: 0,
      startY: 0,
      startOffset: 0,
      x: 0,
      axis: null,
      centers: [],
      size: 1,
      samples: [],
      raf: 0,
      clickCleanup: null,
      commitTimer: 0
    };
  }

  const showPreview = (index) => {
    previewRef.current = index;
    setPreviewIndex(index);
  };

  const clearTimer = (key) => {
    const m = mRef.current;
    if (m[key]) {
      clearTimeout(m[key]);
      m[key] = 0;
    }
  };

  const cancelFrame = () => {
    const m = mRef.current;
    if (m.raf) {
      cancelAnimationFrame(m.raf);
      m.raf = 0;
    }
  };

  const releasePill = (pill) => {
    if (!pill) return;
    pill.style.translate = '';
    pill.style.willChange = '';
  };

  const cancelClickSuppression = () => {
    const m = mRef.current;
    if (m.clickCleanup) {
      m.clickCleanup();
      m.clickCleanup = null;
    }
  };

  const suppressNextClick = () => {
    cancelClickSuppression();
    const m = mRef.current;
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

  const releaseCapture = () => {
    const m = mRef.current;
    if (!m.el || m.pointerId === null) return;
    try {
      m.el.releasePointerCapture?.(m.pointerId);
    } catch {
      // Best effort.
    }
  };

  const resetIdle = () => {
    releaseCapture();
    const m = mRef.current;
    m.phase = 'idle';
    m.pointerId = null;
    m.el = null;
    m.axis = null;
    m.samples = [];
  };

  // Spring the pill home from its current finger offset. Interruptible: a new
  // press picks up from m.x instead of jumping back to the slot first.
  const snapBack = (pill, from, velocity) => {
    const m = mRef.current;
    cancelFrame();
    if (!pill || prefersReducedMotion() || Math.abs(from) < 0.5) {
      releasePill(pill);
      m.phase = 'idle';
      m.el = null;
      m.x = 0;
      return;
    }
    m.phase = 'settling';
    m.el = null;
    m.pill = pill;
    m.pointerId = null;
    pill.style.willChange = 'translate';
    let x = from;
    let v = velocity;
    let prev = performance.now();
    const tick = (now) => {
      if (m.phase !== 'settling' || m.pill !== pill) return;
      const dt = Math.min(0.05, Math.max(0, (now - prev) / 1000));
      prev = now;
      const next = stepSpring({ x, v, target: 0 }, dt, SPRING_SETTLE);
      x = next.x;
      v = next.v;
      m.x = x;
      setPillX(pill, x);
      if (isSpringAtRest({ x, v, target: 0 })) {
        m.raf = 0;
        m.phase = 'idle';
        m.pill = null;
        m.x = 0;
        releasePill(pill);
        return;
      }
      m.raf = requestAnimationFrame(tick);
    };
    m.raf = requestAnimationFrame(tick);
  };

  const finish = (cancelled, clientX) => {
    const m = mRef.current;
    if (m.phase !== 'drag') {
      // A plain tap (possibly one that caught a settling pill): let it go home.
      const idlePill = m.pill;
      const offset = m.phase === 'pending' ? m.startOffset : 0;
      resetIdle();
      m.x = 0;
      if (offset) snapBack(idlePill, offset, 0);
      return;
    }
    const pill = m.pill;
    const opts = optionsRef.current;
    const active = opts.activeIndex ?? 0;
    const velocity = releaseVelocityX(m.samples);
    const from = m.x;
    let target = null;
    if (!cancelled && m.el) {
      target = navScrubTarget({
        activeIndex: active,
        hoverIndex: nearestNavSlot(clientX, slotRects(m.el)),
        velocity,
        count: opts.count ?? 0
      });
    }
    resetIdle();
    if (target === null || target === active) {
      showPreview(null);
      snapBack(pill, from, cancelled ? 0 : velocity);
      return;
    }
    // Commit: park the pill on the target slot and hand over to the view.
    // Keep the inline translate until the view has landed so there is no flash
    // back to the old slot in between.
    cancelFrame();
    const to = m.targetLefts?.[target] ?? m.baseLeft ?? 0;
    m.phase = 'idle';
    m.pill = null;
    m.x = 0;
    setPillX(pill, to);
    showPreview(target);
    clearTimer('commitTimer');
    m.commitTimer = setTimeout(() => {
      m.commitTimer = 0;
      showPreview(null);
      releasePill(pill);
    }, COMMIT_FALLBACK_MS);
    opts.onCommit?.(target);
  };

  const cancelActive = () => {
    const m = mRef.current;
    if (m.phase === 'drag') {
      finish(true, null);
      setScrubbing(false);
    } else if (m.phase === 'pending') {
      resetIdle();
    }
  };

  // Drop the preview override and inline pill offset once the view has landed
  // on the committed tab, or if the view moved elsewhere.
  const activeIndex = options.activeIndex;
  useEffect(() => {
    const m = mRef.current;
    if (m.phase !== 'idle') return;
    clearTimer('commitTimer');
    releasePill(m.pill || document.querySelector('.nav-ink'));
    m.pill = null;
    if (previewRef.current !== null) showPreview(null);
  }, [activeIndex]);

  useEffect(() => {
    const untrack = trackPointers(cancelActive);
    return () => {
      untrack();
      cancelFrame();
      clearTimer('commitTimer');
      cancelClickSuppression();
      releaseCapture();
      const m = mRef.current;
      releasePill(m.pill);
      m.pill = null;
      m.phase = 'idle';
      m.pointerId = null;
      m.el = null;
    };
  }, []);

  const onPointerDown = (e) => {
    const m = mRef.current;
    if (m.phase === 'drag' || m.phase === 'pending' || m.pointerId !== null) return;
    // The nav is a row of links; allow starting on a link but keep every other
    // gate (primary pointer, single pointer, open overlays, focused fields).
    if (!swipeStartAllowed(e, { blockedTarget: false })) return;
    cancelClickSuppression();
    clearTimer('commitTimer');
    cancelFrame();
    // Catch a settling pill where it is so a re-grab continues from there.
    const settledOffset = m.phase === 'settling' ? m.x : 0;
    m.phase = 'pending';
    m.pointerId = e.pointerId;
    m.el = e.currentTarget;
    m.pill = m.el.querySelector('.nav-ink');
    m.startX = e.clientX;
    m.startY = e.clientY;
    m.startOffset = settledOffset;
    m.x = settledOffset;
    m.axis = null;
    m.samples = [{ x: e.clientX, t: performance.now() }];
  };

  const onPointerMove = (e) => {
    const m = mRef.current;
    if (m.phase === 'idle' || m.phase === 'settling' || m.pointerId !== e.pointerId) return;
    const dx = e.clientX - m.startX;
    const dy = e.clientY - m.startY;
    if (!m.axis) {
      const nextAxis = axisLock(dx, dy, SWIPE_AXIS_SLOP);
      if (!nextAxis) return;
      if (nextAxis === 'y') {
        if (m.phase === 'pending') resetIdle();
        return;
      }
      m.axis = 'x';
      m.phase = 'drag';
      const rects = slotRects(m.el);
      const active = optionsRef.current.activeIndex ?? 0;
      m.centers = rects.map((r) => r.left + r.width / 2);
      // The pill's untransformed position is the list's left edge; its resting
      // translate is the active slot's left edge. Inline translate replaces the
      // CSS `--nav-idx` offset, so include that base here.
      m.baseLeft = (rects[active]?.left ?? 0) - (rects[0]?.left ?? 0);
      m.targetLefts = rects.map((r) => r.left - (rects[0]?.left ?? 0));
      m.size = Math.max(1, m.el.clientWidth || window.innerWidth);
      try {
        m.el.setPointerCapture?.(m.pointerId);
      } catch {
        // Best effort.
      }
      suppressNextClick();
      if (!prefersReducedMotion()) {
        if (m.pill) m.pill.style.willChange = 'translate';
        setScrubbing(true);
      }
    }
    if (e.cancelable) e.preventDefault();
    const t = performance.now();
    m.samples.push({ x: e.clientX, t });
    while (m.samples.length > 2 && t - m.samples[0].t > 160) m.samples.shift();
    const reduced = prefersReducedMotion();
    // Reduced motion skips the live tracking and preview; release decides.
    if (!reduced) {
      const raw = m.startOffset + dx;
      m.x = navPillOffset({
        dx: raw,
        centers: m.centers,
        activeIndex: optionsRef.current.activeIndex ?? 0,
        size: m.size
      });
      setPillX(m.pill, (m.baseLeft ?? 0) + m.x);
      const hover = nearestNavSlot(e.clientX, slotRects(m.el));
      if (hover !== previewRef.current) showPreview(hover);
    }
  };

  const onPointerUp = (e) => {
    const m = mRef.current;
    if (m.phase === 'settling' || m.pointerId !== e.pointerId) return;
    if (m.axis === 'x') {
      const t = performance.now();
      m.samples.push({ x: e.clientX, t });
      while (m.samples.length > 2 && t - m.samples[0].t > 160) m.samples.shift();
    }
    const wasDrag = m.phase === 'drag';
    finish(false, e.clientX);
    if (wasDrag) setScrubbing(false);
  };

  const onPointerCancel = (e) => {
    const m = mRef.current;
    if (m.pointerId !== e.pointerId) return;
    const wasDrag = m.phase === 'drag';
    finish(true, null);
    if (wasDrag) setScrubbing(false);
  };

  return {
    scrubbing,
    previewIndex,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel }
  };
}
