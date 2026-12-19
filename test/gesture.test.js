import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  projectVelocity,
  rubberBand,
  releaseVelocity,
  releaseVelocityX,
  axisLock,
  swipeIntent,
  swipeGuard,
  stepSpring,
  isSpringAtRest,
  SPRING_SETTLE,
  SPRING_CLOSE
} from '../src/gesture.js';

test('projectVelocity matches the exponential-decay projection', () => {
  assert.equal(projectVelocity(0), 0);
  assert.ok(Math.abs(projectVelocity(1000) - 499) < 0.01);
  assert.ok(projectVelocity(1000) > projectVelocity(500));
  assert.ok(projectVelocity(-500) < 0);
});

test('rubberBand resists progressively and never exceeds the dimension', () => {
  const d = 600;
  const a = rubberBand(10, d);
  const b = rubberBand(100, d);
  assert.ok(a > 0 && a < 10);
  assert.ok(b > a && b < 100);
  assert.ok(rubberBand(1e6, d) < d);
});

test('releaseVelocity uses the recent window, not the whole drag', () => {
  const samples = [
    { y: 0, t: 0 },
    { y: 5, t: 200 },
    { y: 5, t: 900 },
    { y: 25, t: 950 }
  ];
  // Last 100ms: 20px over 50ms = 400px/s. The earlier 200ms pause is ignored.
  assert.equal(releaseVelocity(samples), 400);
  assert.equal(releaseVelocity([{ y: 0, t: 0 }]), 0);
  assert.equal(releaseVelocity([]), 0);
});

test('releaseVelocityX reads horizontal movement in the recent window', () => {
  const samples = [
    { x: 0, t: 0 },
    { x: 50, t: 100 },
    { x: 50, t: 900 },
    { x: 10, t: 950 }
  ];
  // Last 100ms: -40px over 50ms = -800px/s.
  assert.equal(releaseVelocityX(samples), -800);
  assert.equal(releaseVelocityX([{ x: 0, t: 0 }]), 0);
  assert.equal(releaseVelocityX([]), 0);
});

test('axisLock ignores slop and picks the dominant axis', () => {
  assert.equal(axisLock(4, 6, 10), null);
  assert.equal(axisLock(14, 6, 10), 'x');
  assert.equal(axisLock(6, 14, 10), 'y');
});

test('swipeIntent commits past distance or with a same-direction fling', () => {
  const size = 400;
  assert.equal(swipeIntent({ offset: 20, velocity: 0, size }).commit, false);
  assert.equal(swipeIntent({ offset: 200, velocity: 0, size }).commit, true);
  assert.equal(swipeIntent({ offset: 30, velocity: 900, size }).direction, 1);
  assert.equal(swipeIntent({ offset: 30, velocity: 900, size }).commit, true);
  // A hard fling back the other way carries the gesture with it.
  const back = swipeIntent({ offset: 30, velocity: -900, size });
  assert.equal(back.commit, true);
  assert.equal(back.direction, -1);
  assert.equal(swipeIntent({ offset: -30, velocity: -900, size }).direction, -1);
});

test('swipeGuard blocks every disallowed start condition', () => {
  assert.equal(swipeGuard(), true);
  for (const bad of [
    { primary: false },
    { button: 1 },
    { pointers: 2 },
    { overlayOpen: true },
    { fieldFocused: true },
    { blockedTarget: true }
  ]) {
    assert.equal(swipeGuard(bad), false);
  }
});

test('stepSpring settles critically with no overshoot', () => {
  let state = { x: 300, v: 0, target: 0 };
  let maxOvershoot = 0;
  for (let i = 0; i < 120; i++) {
    state = stepSpring(state, 1 / 60, SPRING_SETTLE);
    maxOvershoot = Math.max(maxOvershoot, -state.x);
  }
  assert.ok(maxOvershoot < 0.01, `expected no overshoot, got ${maxOvershoot}`);
  assert.ok(isSpringAtRest(state));
});

test('stepSpring carries initial velocity through the settle', () => {
  let state = { x: 100, v: 900, target: 0 };
  const first = stepSpring(state, 1 / 60, SPRING_SETTLE);
  // Still moving down briefly: momentum is continued, not cut.
  assert.ok(first.x > 100);
  for (let i = 0; i < 120; i++) state = stepSpring(state, 1 / 60, SPRING_SETTLE);
  assert.ok(isSpringAtRest(state));
});

test('stepSpring reaches the dismiss target from rest', () => {
  let state = { x: 0, v: 0, target: 700 };
  for (let i = 0; i < 120; i++) state = stepSpring(state, 1 / 60, SPRING_CLOSE);
  assert.ok(isSpringAtRest(state));
  assert.ok(state.x > 699);
});
