import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { orderMoneyViews } from '../src/logic.js';

const css = ['../src/index.css', '../src/deferred.css']
  .map((path) => readFileSync(new URL(path, import.meta.url), 'utf8'))
  .join('\n');

const rule = (selector) => {
  const at = css.indexOf(selector);
  return at < 0 ? '' : css.slice(at, css.indexOf('}', at));
};

test('nav surface, pill and content are separate view-transition groups', () => {
  assert.match(css, /\.nav-surface\s*\{[^}]*view-transition-name:\s*nav-surface\b/);
  assert.match(css, /\.nav-ink\s*\{[^}]*view-transition-name:\s*nav-ink\b/);
  assert.match(css, /\.nav-list\s*\{[^}]*view-transition-name:\s*nav-list\b/);
});

test('nav surface and content do not cross-fade between snapshots', () => {
  assert.match(rule('::view-transition-old(nav-surface)'), /animation:\s*none/);
  assert.match(rule('::view-transition-old(nav-surface)'), /display:\s*none/);
  assert.match(rule('::view-transition-new(nav-surface)'), /animation:\s*none/);
});

test('the active pill slides between tabs on a spring', () => {
  const group = rule('::view-transition-group(nav-ink)');
  assert.match(group, /animation-duration:\s*var\(--dur-move\)/);
  assert.match(group, /animation-timing-function:\s*var\(--spring\)/);
  assert.match(rule('::view-transition-old(nav-ink)'), /display:\s*none/);
  assert.match(rule('::view-transition-new(nav-ink)'), /animation:\s*none/);
});

test('nav layers stack surface below pill below content', () => {
  const z = (selector) => Number(/z-index:\s*(\d+)/.exec(rule(selector))?.[1]);
  assert.ok(z('::view-transition-group(nav-surface)') < z('::view-transition-group(nav-ink)'));
  assert.ok(z('::view-transition-group(nav-ink)') < z('::view-transition-group(nav-list)'));
});

test('reduced motion fades the pill instead of sliding it', () => {
  assert.match(css, /::view-transition-group\(nav-ink\) \{\s*animation: none !important;/);
  assert.match(css, /::view-transition-new\(nav-ink\) \{\s*animation: sheet-fade-in 140ms ease both !important;/);
});

test('orderMoneyViews puts today first on desktop', () => {
  const views = ['categories', 'subs', 'today', 'loans', 'accounts'].map((id) => ({ id }));
  assert.deepEqual(
    orderMoneyViews(views, true).map((v) => v.id),
    ['today', 'categories', 'subs', 'loans', 'accounts']
  );
});

test('orderMoneyViews puts today in the middle on mobile', () => {
  const views = ['categories', 'subs', 'today', 'loans', 'accounts'].map((id) => ({ id }));
  assert.deepEqual(
    orderMoneyViews(views, false).map((v) => v.id),
    ['categories', 'subs', 'today', 'loans', 'accounts']
  );
});
