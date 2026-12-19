import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NAV_SCRUB_VELOCITY, nearestNavSlot, navPillOffset, navScrubTarget } from '../src/navScrub.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const css = read('../src/index.css');
const deferred = read('../src/deferred.css');
const shell = read('../src/Shell.jsx');
const app = read('../src/App.jsx');
const hook = read('../src/useNavScrub.js');

const rule = (source, selector) => {
  let at = -1;
  while ((at = source.indexOf(selector, at + 1)) >= 0) {
    if (/^\s*\{/.test(source.slice(at + selector.length))) {
      return source.slice(at, source.indexOf('}', at));
    }
  }
  return '';
};

const SLOTS = [0, 80, 160, 240, 320].map((left) => ({ left, width: 80, right: left + 80 }));

test('nearest slot tracks the pointer and clamps to the bar ends', () => {
  assert.equal(nearestNavSlot(10, SLOTS), 0);
  assert.equal(nearestNavSlot(119, SLOTS), 1);
  assert.equal(nearestNavSlot(161, SLOTS), 2);
  assert.equal(nearestNavSlot(-40, SLOTS), 0);
  assert.equal(nearestNavSlot(900, SLOTS), 4);
  assert.equal(nearestNavSlot(50, []), 0);
});

test('releasing over another tab commits that tab', () => {
  assert.equal(navScrubTarget({ activeIndex: 2, hoverIndex: 4, velocity: 0, count: 5 }), 4);
  assert.equal(navScrubTarget({ activeIndex: 2, hoverIndex: 0, velocity: 0, count: 5 }), 0);
  assert.equal(navScrubTarget({ activeIndex: 2, hoverIndex: 4, velocity: -3000, count: 5 }), 4);
});

test('releasing over the starting tab commits only a flick, one tab over', () => {
  assert.equal(navScrubTarget({ activeIndex: 2, hoverIndex: 2, velocity: 0, count: 5 }), null);
  assert.equal(navScrubTarget({ activeIndex: 2, hoverIndex: 2, velocity: NAV_SCRUB_VELOCITY - 1, count: 5 }), null);
  assert.equal(navScrubTarget({ activeIndex: 2, hoverIndex: 2, velocity: -NAV_SCRUB_VELOCITY, count: 5 }), 3);
  assert.equal(navScrubTarget({ activeIndex: 2, hoverIndex: 2, velocity: NAV_SCRUB_VELOCITY, count: 5 }), 1);
});

test('flicks clamp at the ends of the bar', () => {
  assert.equal(navScrubTarget({ activeIndex: 0, hoverIndex: 0, velocity: NAV_SCRUB_VELOCITY, count: 5 }), null);
  assert.equal(navScrubTarget({ activeIndex: 4, hoverIndex: 4, velocity: -NAV_SCRUB_VELOCITY, count: 5 }), null);
  assert.equal(navScrubTarget({ activeIndex: 2, hoverIndex: null, velocity: 900, count: 5 }), null);
});

test('the nav bar declares its own swipe owner and drags the pill slot by slot', () => {
  assert.match(shell, /className=\{`bottom-nav \$\{navSwipe\.scrubbing \? 'is-scrubbing' : ''\}`\}[\s\S]*?data-swipe-owner="nav"/);
  assert.match(shell, /'--nav-count': String\(moneyViews\.length\), '--nav-idx': String\(pillIndex\)/);
  assert.equal(shell.match(/className="nav-ink"/g)?.length, 1);
  assert.match(shell, /const pillIndex = navSwipe\.previewIndex \?\? activeIndex/);
});

test('the pill follows the preview while the tab link stays aria-current until commit', () => {
  assert.match(shell, /aria-current=\{view === id \? 'page' : undefined\}/);
  assert.match(shell, /className=\{navSwipe\.scrubbing && navSwipe\.previewIndex === i \? 'is-scrub-target' : undefined\}/);
  assert.doesNotMatch(shell, /aria-current=\{[^}]*previewIndex/);
});

test('app commits a scrubbed tab through the normal navigation path', () => {
  assert.match(app, /const navScrub = useNavScrub\(\{[\s\S]*?count: navViews\.length,[\s\S]*?activeIndex: navViews\.findIndex\(\(v\) => v\.id === view\),[\s\S]*?if \(next\) go\(next\.id\)/);
  assert.match(app, /navSwipe=\{navScrub\}/);
});

test('pill offset follows the finger 1:1 and rubber-bands past the bar ends', () => {
  const centers = [55, 125, 195, 265, 335];
  assert.equal(navPillOffset({ dx: 30, centers, activeIndex: 2, size: 360 }), 30);
  assert.equal(navPillOffset({ dx: -140, centers, activeIndex: 2, size: 360 }), -140);
  assert.equal(navPillOffset({ dx: 10, centers: [], activeIndex: 0, size: 360 }), 10);
  const pastEnd = navPillOffset({ dx: 300, centers, activeIndex: 4, size: 360 });
  assert.ok(pastEnd > 0 && pastEnd < 300, `expected rubber-band resistance, got ${pastEnd}`);
  const pastStart = navPillOffset({ dx: -300, centers, activeIndex: 0, size: 360 });
  assert.ok(pastStart < 0 && pastStart > -300, `expected rubber-band resistance, got ${pastStart}`);
});

test('the nav scrub hook reuses the shared pointer gates and click suppression', () => {
  assert.match(hook, /swipeStartAllowed\(e, \{ blockedTarget: false \}\)/);
  assert.match(hook, /axisLock\(dx, dy, SWIPE_AXIS_SLOP\)/);
  assert.match(hook, /releaseVelocityX\(m\.samples\)/);
  assert.match(hook, /trackPointers\(cancelActive\)/);
  assert.match(hook, /window\.addEventListener\('click', onClick, true\)/);
  assert.match(hook, /setPointerCapture/);
  assert.match(hook, /prefersReducedMotion\(\)/);
});

test('the pill tracks the finger directly with no CSS transition chasing it', () => {
  const ink = rule(css, '.nav-ink');
  assert.match(ink, /width:\s*calc\(100% \/ var\(--nav-count, 5\)\)/);
  assert.match(ink, /translate:\s*calc\(var\(--nav-idx, 0\) \* 100%\) 0/);
  assert.match(ink, /pointer-events:\s*none/);
  assert.match(rule(css, '.bottom-nav a'), /z-index:\s*1/);
  assert.doesNotMatch(css, /\.bottom-nav\.is-scrubbing \.nav-ink\s*\{[^}]*transition:/);
  assert.match(hook, /pill\.style\.translate = `\$\{Math\.round\(x \* 100\) \/ 100\}px 0`/);
  assert.match(hook, /m\.baseLeft = \(rects\[active\]\?\.left \?\? 0\) - \(rects\[0\]\?\.left \?\? 0\)/);
  assert.match(hook, /setPillX\(m\.pill, \(m\.baseLeft \?\? 0\) \+ m\.x\)/);
  assert.match(hook, /navPillOffset\(/);
  assert.match(hook, /stepSpring\(\{ x, v, target: 0 \}, dt, SPRING_SETTLE\)/);
  assert.match(hook, /requestAnimationFrame\(tick\)/);
});

test('nav and its links allow vertical scrolling but claim horizontal drags', () => {
  assert.match(rule(css, '.bottom-nav'), /touch-action:\s*pan-y/);
  assert.match(rule(css, '.bottom-nav a'), /touch-action:\s*pan-y/);
});

test('scrub preview highlights icons and labels like the active tab', () => {
  assert.match(css, /\.bottom-nav a\[aria-current='page'\],\s*\.bottom-nav a\.is-scrub-target\s*\{[^}]*color:\s*var\(--text\)[^}]*font-weight:\s*700/);
  assert.match(css, /\.bottom-nav a\[aria-current='page'\] svg,\s*\.bottom-nav a\.is-scrub-target svg\s*\{[^}]*stroke-width:\s*2\.4/);
});

test('landscape tab radius lives on the bar so the pill matches the slots', () => {
  const landscape = deferred.slice(deferred.indexOf('@media (height <= 520px) and (orientation: landscape)'));
  assert.match(landscape.slice(0, landscape.indexOf('.nav-surface')), /--tab-radius:\s*0\.875rem/);
});
