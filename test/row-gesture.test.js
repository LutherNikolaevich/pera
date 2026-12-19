import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');

const rule = (selector) => {
  let at = -1;
  while ((at = css.indexOf(selector, at + 1)) >= 0) {
    if (/^\s*\{/.test(css.slice(at + selector.length))) {
      return css.slice(at, css.indexOf('}', at));
    }
  }
  return '';
};

test('row gesture does not clip focus rings at rest', () => {
  assert.doesNotMatch(rule('.row-gesture'), /overflow:\s*hidden/);
});

test('row gesture clips while dragging, settling and open', () => {
  assert.match(
    css,
    /\.row-gesture\.is-dragging,\s*\.row-gesture\.is-settling,\s*\.row-gesture\.is-open-edit,\s*\.row-gesture\.is-open-delete\s*\{[^}]*overflow:\s*hidden/
  );
});

test('revealed row actions sit behind the translating row open button', () => {
  assert.match(rule('.row-gesture .row-quick'), /position:\s*absolute/);
  assert.match(rule('.row-gesture .row-quick'), /pointer-events:\s*none/);
  assert.match(rule('.row-gesture .row-open'), /translate:\s*var\(--row-swipe/);
  assert.match(css, /\.row-gesture\.is-open-edit\s*\{[^}]*--row-swipe:\s*5\.25rem/);
  assert.match(css, /\.row-gesture\.is-open-delete\s*\{[^}]*--row-swipe:\s*-5\.25rem/);
  assert.match(
    css,
    /\.row-gesture\.is-open-edit \.row-edit,\s*\.row-gesture\.is-open-delete \.row-del\s*\{[^}]*pointer-events:\s*auto/
  );
});

test('touch-action keeps vertical scrolling native on gesture surfaces', () => {
  assert.match(rule('.row-gesture'), /touch-action:\s*pan-y/);
  assert.match(rule('.view-pane'), /touch-action:\s*pan-y/);
  assert.match(rule('.cat-scroll-body'), /touch-action:\s*pan-y/);
});

test('row strike paints above row buttons', () => {
  assert.match(rule('.row-strike::after'), /\bz-index:\s*\d+/);
});
