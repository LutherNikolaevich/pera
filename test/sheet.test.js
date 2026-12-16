import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/deferred.css', import.meta.url), 'utf8');

const rule = (selector) => {
  const at = css.indexOf(selector);
  return at < 0 ? '' : css.slice(at, css.indexOf('}', at));
};

test('sheet-body with sheet-foot removes bottom padding', () => {
  assert.match(rule('.sheet-body:has(.sheet-foot)'), /padding-bottom:\s*0\b/);
});

test('sheet-foot has no negative bottom margin', () => {
  const foot = rule('.sheet-foot {');
  assert.match(foot, /margin:\s*0\s+-1rem;/);
  assert.doesNotMatch(foot, /margin-bottom:\s*-/);
});
