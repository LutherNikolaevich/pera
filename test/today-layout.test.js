import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const indexCss = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
const deferredCss = readFileSync(new URL('../src/deferred.css', import.meta.url), 'utf8');
const css = `${indexCss}\n${deferredCss}`;

test('Today month link is at least 48px tall with right-aligned chevron', () => {
  assert.match(css, /\.month-link\s*\{[^}]*min-height:\s*3rem\b/);
  assert.match(css, /\.month-chev\s*\{[^}]*margin-inline-start:\s*auto\b/);
  assert.match(app, /<ChevronRight\s+className="month-chev"/);
});

test('Today month strip restores progress bar with alert threshold tick when Allowance is set', () => {
  const start = app.indexOf('<div className={`month ${monthState}`}>');
  assert.ok(start >= 0, 'Today month strip markup should exist');
  const block = app.slice(start, start + 2000);
  assert.match(block, /monthlyBudget > 0 && \(\s*<span className="month-bar"/);
  assert.match(block, /'--pct':\s*Math\.min\(1,\s*Math\.max\(0,\s*percentMonthlyUsed\s*\/\s*100\)\)/);
  assert.match(block, /<b style=\{\{\s*left:\s*`\$\{Math\.min\(100,\s*Math\.max\(0,\s*alertThresh\)\)\}%`\s*\}\} \/>/);
});

test('toasts stay top-anchored without bottom override and animate from top', () => {
  assert.match(deferredCss, /\.toast\s*\{[^}]*top:\s*calc\(4\.5rem \+ env\(safe-area-inset-top, 0px\)\)/);
  assert.doesNotMatch(deferredCss, /\.toast\s*\{[^}]*top:\s*auto/);
  assert.match(deferredCss, /@keyframes toast-in\s*\{[^}]*translateY\(-100%\)/);
  assert.match(deferredCss, /@keyframes toast-out\s*\{[^}]*translateY\(-14px\)/);
});

test('FAB and FAB actions align to the 47.5rem container edge at 640px and wider without duplicate rule', () => {
  const expected =
    /\.fab,\s*\.fab\.compact,\s*\.fab-actions\s*\{\s*left:\s*calc\(50% \+ min\(50%, 23\.75rem\) - max\(1\.5rem, env\(safe-area-inset-right, 0px\)\)\);/;
  assert.match(indexCss, expected);
  assert.doesNotMatch(deferredCss, expected);
  assert.match(
    deferredCss,
    /@media \(width <= 639px\)\s*\{\s*\.fab\.compact,\s*\.fab-actions\s*\{\s*left:\s*calc\(100% - max\(1rem, env\(safe-area-inset-right, 0px\)\)\);/
  );
});

test('Daylight Well header uses a flex row so date stamp never drops onto the liquid line at 320px', () => {
  const start = app.indexOf('<div className={`well ${showWell && isNeg');
  assert.ok(start >= 0, 'Today Daylight Well markup should exist');
  const block = app.slice(start, start + 1800);
  assert.match(block, /<div className="well-head">[\s\S]*id="today-label"[\s\S]*className="date-stamp"[\s\S]*<\/div>/);
  assert.match(indexCss, /\.well-head\s*\{[^}]*display:\s*flex\b/);
  assert.match(indexCss, /\.well-head \.date-stamp\s*\{[^}]*position:\s*static\b/);
  assert.doesNotMatch(deferredCss, /\.well \.date-stamp\s*\{[^}]*top:\s*2\.375rem/);
});

test('Today summary figures forward explicit signs and tighten negative currency spacing', () => {
  assert.match(app, /const Money = \(\{ value, sym, sign \}\) => \{[\s\S]*?parts=\{\[\{ value: tweened, sign \}\]\}/);
  const start = app.indexOf('<dl className="math today-math"');
  assert.ok(start >= 0, 'Today summary math markup should exist');
  const block = app.slice(start, start + 900);
  assert.match(block, /<Money value=\{rolloverCarryover\} sym=\{sym\} sign="both" \/>/);
  assert.match(block, /<Money value=\{earnedToday\} sym=\{sym\} sign=\{earnedToday > 0 \? '\+' : 'neg'\} \/>/);
  assert.match(app, /u-mark\$\{mark === '−' \? ' u-mark-neg' : ''\}/);
  const baseMark = indexCss.match(/\.u-mark\s*\{([^}]*)\}/)?.[1] || '';
  const negMark = indexCss.match(/\.u-mark-neg\s*\{([^}]*)\}/)?.[1] || '';
  const baseGap = parseFloat(baseMark.match(/margin-right:\s*([\d.]+)em/)?.[1]);
  const negGap = parseFloat(negMark.match(/margin-right:\s*([\d.]+)em/)?.[1]);
  assert.match(negMark, /min-width:\s*auto\b/);
  assert.ok(negGap < baseGap, `expected .u-mark-neg margin-right (${negGap}em) < .u-mark (${baseGap}em)`);
});
