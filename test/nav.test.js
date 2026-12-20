import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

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

test('nav surface view-transition group matches the bar corner radius across breakpoints', () => {
  assert.match(rule('::view-transition-group(nav-surface)'), /border-radius:\s*var\(--radius-2xl\)/);
  const narrow = css.slice(css.indexOf('@media (width <= 360px)'));
  assert.match(narrow, /::view-transition-group\(nav-surface\)\s*\{\s*border-radius:\s*1\.375rem;/);
  const landscape = css.slice(css.indexOf('@media (height <= 520px) and (orientation: landscape)'));
  assert.match(landscape, /::view-transition-group\(nav-surface\)\s*\{\s*border-radius:\s*1\.125rem;/);
});

test('fab stacks above nav and skips cross-fade when persisting across tabs', () => {
  const z = (selector) => Number(/z-index:\s*(\d+)/.exec(rule(selector))?.[1]);
  assert.ok(z('::view-transition-group(fab)') > z('::view-transition-group(nav-list)'));
  assert.match(rule('::view-transition-old(fab)'), /animation:\s*none/);
  assert.match(rule('::view-transition-old(fab)'), /display:\s*none/);
  assert.match(rule('::view-transition-new(fab)'), /animation:\s*none/);
  assert.match(rule('::view-transition-old(fab):only-child'), /display:\s*revert/);
  assert.match(rule('::view-transition-old(fab):only-child'), /animation:\s*revert/);
  assert.match(rule('::view-transition-new(fab):only-child'), /animation:\s*revert/);
  const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(reduced, /::view-transition-old\(fab\),\s*::view-transition-new\(fab\),[\s\S]*?animation:\s*none !important;/);
  assert.match(reduced, /::view-transition-old\(fab\):only-child\s*\{\s*display:\s*block;\s*animation:\s*sheet-fade-out 140ms ease both !important;/);
  assert.match(reduced, /::view-transition-new\(fab\):only-child\s*\{\s*animation:\s*sheet-fade-in 160ms ease both !important;/);
});

test('fab keeps one button element tree across all tabs with a fab', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  const start = app.indexOf('const fab = fabTarget ? (');
  const end = app.indexOf('const dueLabel', start);
  const block = app.slice(start, end);
  assert.equal(block.match(/className="fab compact"/g)?.length, 1);
});
