import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SWIPE_EDGE_ZONE, SWIPE_AXIS_SLOP } from '../src/swipe.js';
import { DESKTOP_QUERY, stayGated } from '../src/desktop.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const css = read('../src/index.css');
const deferred = read('../src/deferred.css');
const app = read('../src/App.jsx');

const rule = (source, selector) => {
  let at = -1;
  while ((at = source.indexOf(selector, at + 1)) >= 0) {
    if (/^\s*\{/.test(source.slice(at + selector.length))) {
      return source.slice(at, source.indexOf('}', at));
    }
  }
  return '';
};

test('swipe edge zone is a narrow left-edge strip', () => {
  assert.ok(SWIPE_EDGE_ZONE > 0 && SWIPE_EDGE_ZONE <= 28);
  assert.ok(SWIPE_AXIS_SLOP > 0);
});

test('every swipe surface opts out of browser horizontal panning', () => {
  assert.match(rule(css, '.view-pane'), /touch-action:\s*pan-y/);
  assert.match(rule(css, '.cat-scroll-body'), /touch-action:\s*pan-y/);
  assert.match(rule(css, '.app'), /touch-action:\s*pan-y/);
});

test('pane, month and row surfaces declare their own swipe owner', () => {
  assert.match(app, /className=\{`view-pane pane-\$\{view\}`\}[\s\S]*?data-swipe-owner="pane"/);
  assert.match(app, /className="cat-scroll-body"[\s\S]*?data-swipe-owner="month"/);
  assert.match(app, /data-swipe-owner="row"/);
});

test('the app root catches pane swipes everywhere while the view pane does the moving', () => {
  assert.match(app, /<div className=\{`app view-\$\{view\}`\} \{\.\.\.paneSwipe\}>/);
  assert.doesNotMatch(app, /data-swipe-owner="pane"[\s\S]{0,120}\{\.\.\.paneSwipe\}/);
  assert.match(app, /resolveEl: \(e\) => e\.currentTarget\.querySelector\('\.view-pane'\)/);
  const hook = read('../src/useHorizontalSwipe.js');
  assert.match(hook, /typeof opts\.resolveEl === 'function' \? opts\.resolveEl\(e\) : null/);
});

test('pane swipes start anywhere except the left edge strip, including in Settings', () => {
  assert.match(app, /if \(current !== 'settings' && !MONEY_VIEWS\.some\(\(v\) => v\.id === current\)\) return false;\s*return e\.clientX > SWIPE_EDGE_ZONE;/);
  assert.doesNotMatch(app, /paneLeft \+ SWIPE_EDGE_ZONE/);
});

test('the header, rail and consent banner never start pane swipes', () => {
  const shell = read('../src/Shell.jsx');
  assert.match(shell, /<header className=\{`topbar \$\{scrolled \? 'is-scrolled' : ''\}`\} data-swipe-ignore>/);
  assert.match(shell, /<div className="rail" data-swipe-ignore>/);
  const consent = read('../src/ConsentBanner.jsx');
  assert.match(consent, /<aside className="consent" aria-labelledby="consent-title" data-swipe-ignore>/);
});

test('swipe navigation uses the shared horizontal view transition', () => {
  assert.match(deferred, /:root\[data-vt='swipe'\]::view-transition-old\(pane\),\s*:root\[data-vt='swipe'\]::view-transition-old\(month-body\)\s*\{[^}]*animation-name:\s*swipe-out-left/);
  assert.match(deferred, /:root\[data-vt='swipe'\]\[data-nav-dir='back'\]::view-transition-new\(pane\),\s*:root\[data-vt='swipe'\]\[data-nav-dir='back'\]::view-transition-new\(month-body\)\s*\{[^}]*animation-name:\s*swipe-in-left/);
  assert.match(app, /pendingVtRef\.current = 'swipe'/);
  assert.match(app, /goToPeriod\(periodOffset [+-] 1, 'swipe'\)/);
});

test('reduced motion replaces swipe transitions with a fade', () => {
  const reduce = deferred.slice(deferred.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(reduce, /::view-transition-old\(pane\),\s*::view-transition-old\(month-body\)\s*\{[^}]*animation:\s*sheet-fade-out[^;]*!important/);
  assert.match(reduce, /::view-transition-new\(pane\),\s*::view-transition-new\(month-body\)\s*\{[^}]*animation:\s*sheet-fade-in[^;]*!important/);
});

test('swipe guard blocks overlays, fields, interactive targets and multi-touch', () => {
  const swipe = read('../src/swipe.js');
  assert.match(swipe, /dialog\[open\], \.row-menu, \.acct-menu, \.fab-actions/);
  assert.match(swipe, /button, a, input, textarea, select, label/);
  assert.match(swipe, /fieldIsFocused/);
  assert.match(swipe, /activePointers\.size > 1/);
  assert.match(swipe, /hasHorizontalScroller/);
  assert.match(swipe, /\[data-swipe-owner\]/);
  assert.match(app, /current === 'settings'[\s\S]*?SWIPE_EDGE_ZONE/);
});

test('only overlays that are actually shown block a swipe start', () => {
  const swipe = read('../src/swipe.js');
  assert.match(swipe, /const overlayIsVisible = \(el\) =>/);
  assert.match(swipe, /style\.visibility === 'hidden'/);
  assert.match(swipe, /el\.getClientRects\(\)\.length > 0/);
  assert.match(swipe, /document\.querySelectorAll\(OVERLAY_SELECTOR\)\)\.some\(overlayIsVisible\)/);
});

test('row actions reveal instead of deleting on swipe', () => {
  assert.match(app, /const showRowSide = \(exp, row, side, from, velocity\) =>/);
  assert.match(app, /deleteRowAction/);
  assert.match(app, /editRowAction/);
  assert.doesNotMatch(app, /swipe.*deleteExpense\(exp\)/i);
});

test('desktop gate blocks widths from 1000px before mounting the app', () => {
  assert.equal(DESKTOP_QUERY, '(min-width: 1000px)');
  const boot = read('../src/boot.jsx');
  const root = boot.slice(boot.indexOf('function Root()'));
  assert.match(root, /const desktop = useDesktopGate\(\)/);
  assert.match(root, /if \(desktop\) return <DesktopGate \/>/);
  assert.match(root, /<AppComponent \/>/);
  assert.doesNotMatch(css + deferred, /@media\s*\([^)]*(?:width\s*>=\s*(?:1000|1280|1536)px|min-width:\s*(?:1000|1280|1536)px)/);
});

test('desktop gate latches open once the app mounts', () => {
  assert.equal(stayGated(true, true), true);
  assert.equal(stayGated(true, false), false);
  assert.equal(stayGated(false, true), false);
  assert.equal(stayGated(false, false), false);
});

test('desktop markup and table CSS are gone', () => {
  assert.doesNotMatch(app, /loans-desktop|subs-desktop|scroll-rail|history-table|accounts-head/);
  assert.doesNotMatch(deferred, /\.loan-table\b|\.loan-menu\b|\.due-list\b|\.payoff\b/);
});
