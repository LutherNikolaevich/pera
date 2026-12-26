import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const indexCss = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
const deferredCss = readFileSync(new URL('../src/deferred.css', import.meta.url), 'utf8');

const findUngatedHovers = (source, file) => {
  const lines = source.split('\n');
  const hits = [];
  let depth = 0;
  let hoverDepth = -1;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.includes('@media (hover: hover) and (pointer: fine)')) hoverDepth = depth + 1;
    if (line.includes(':hover') && hoverDepth === -1) hits.push(`${file}:${i + 1} ${line.trim()}`);
    for (const ch of line) {
      if (ch === '{') depth += 1;
      if (ch === '}') {
        if (depth === hoverDepth) hoverDepth = -1;
        depth -= 1;
      }
    }
  }
  return hits;
};

test('every hover selector is gated to hover-capable fine pointers', () => {
  const ungated = [
    ...findUngatedHovers(indexCss, 'src/index.css'),
    ...findUngatedHovers(deferredCss, 'src/deferred.css')
  ];
  assert.deepEqual(ungated, []);
});

test('FAB plus icon rests at 0deg and transitions to 90deg on fine-pointer hover', () => {
  const rest = indexCss.match(/\.fab svg\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(rest, /rotate:\s*0deg\b/);
  assert.match(rest, /transition:\s*rotate var\(--dur-ui\) var\(--ease-out\)/);
  assert.match(
    indexCss,
    /@media \(hover: hover\) and \(pointer: fine\)\s*\{[\s\S]*?\.fab:hover svg\s*\{\s*rotate:\s*90deg;/
  );
});

test('reduced motion replaces the global 0.01ms reset with targeted rules preserving gentle fades', () => {
  assert.doesNotMatch(
    indexCss,
    /\*,\s*\*::before,\s*\*::after\s*\{[^}]*transition-duration:\s*0\.01ms\s*!important/
  );
  assert.match(indexCss, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(indexCss, /\.legend li::before\s*\{[^}]*animation:\s*none;[^}]*transform:\s*scaleX\(1\);/);
  assert.match(indexCss, /\.btn,\s*\.fab\s*\{\s*transition:\s*background-color var\(--dur-ui\) ease, box-shadow var\(--dur-ui\) ease;/);
  assert.match(indexCss, /\.donut \.slice,\s*\.legend-btn \.cat-dot\s*\{\s*transition:\s*opacity 0\.2s ease;/);
  assert.match(indexCss, /\.fab:hover svg\s*\{\s*rotate:\s*0deg;/);
  assert.match(
    deferredCss,
    /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.trend-bar\s*\{\s*transition:\s*color var\(--dur-ui\) ease;\s*\}\s*\.trend-fill\s*\{\s*transition:\s*opacity 0\.2s ease, background-color var\(--dur-ui\) ease;\s*\}/
  );

  const appJsx = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  const wellJsx = readFileSync(new URL('../src/well.jsx', import.meta.url), 'utf8');
  const sheetJs = readFileSync(new URL('../src/useSheetMotion.js', import.meta.url), 'utf8');
  assert.match(appJsx, /const useTweened =[\s\S]*?prefersReducedMotion\(\)/);
  assert.match(wellJsx, /prefersReducedMotion/);
  assert.match(sheetJs, /opts\.reducedMotion\?\.\(\)/);
});

test('chart and metadata typography meets the 13px (0.8125rem) floor', () => {
  const nano = indexCss.match(/--text-nano:\s*([\d.]+)rem/)?.[1];
  assert.ok(nano && Number(nano) >= 0.8125, `--text-nano is ${nano}rem`);
  for (const [file, css] of [
    ['src/index.css', indexCss],
    ['src/deferred.css', deferredCss]
  ]) {
    const sub13 = [...css.matchAll(/font-size:\s*([\d.]+)rem/g)]
      .map((m) => Number(m[1]))
      .filter((v) => v < 0.8125);
    assert.deepEqual(sub13, [], `${file} has font-size below 0.8125rem: ${sub13.join(', ')}`);
  }
  assert.match(indexCss, /\.donut-k\s*\{[^}]*font-size:\s*var\(--text-caption\)/);
  assert.match(indexCss, /\.donut-a\s*\{[^}]*font-size:\s*var\(--text-caption\)/);
  assert.match(deferredCss, /\.trend-amt\s*\{[^}]*font-size:\s*var\(--text-caption\)/);
  assert.doesNotMatch(deferredCss, /\.bottom-nav a\s*\{\s*font-size:\s*var\(--text-nano\)/);
});

test('Settings Categories heading, backup status spacing, wrapped buttons, and trend bars are polished', () => {
  const appJsx = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(
    appJsx,
    /<section className="card pad settings-cats" id="categories-settings" aria-labelledby="categories-settings-heading">\s*<h2 id="categories-settings-heading" className="fold-heading">\s*<Fold/
  );
  assert.match(deferredCss, /\.fold-heading \.fold\s*\{[^}]*border-top:\s*0;/);
  assert.match(deferredCss, /\.backup-status\s*\{\s*margin-top:\s*var\(--space-2\);/);
  assert.doesNotMatch(deferredCss, /\.backup-status\s*\{[^}]*margin-top:\s*calc\(-1/);

  const btnRule = indexCss.match(/(?:^|\n)  \.btn\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(btnRule, /min-height:\s*3rem;/);
  assert.match(btnRule, /height:\s*auto;/);
  assert.doesNotMatch(btnRule, /(^|[\s;])height:\s*3rem;/);

  const btnBigRule = indexCss.match(/\.btn\.big\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(btnBigRule, /min-height:\s*3\.5rem;/);
  assert.match(btnBigRule, /height:\s*auto;/);
  assert.doesNotMatch(btnBigRule, /(^|[\s;])height:\s*3\.5rem;/);

  assert.match(deferredCss, /@media \(width <= 360px\)\s*\{\s*\.trend-bars\s*\{\s*gap:\s*var\(--space-1\);/);
  assert.match(indexCss, /\.cat-name\s*\{[^}]*flex:\s*1 1 7\.5rem;/);
});

test('key containers wrap cleanly for 320x568 200% text scaling reflow', () => {
  assert.match(indexCss, /\.card h1\s*\{[^}]*overflow-wrap:\s*anywhere;/);
  assert.match(indexCss, /\.month-line\s*\{[^}]*flex-wrap:\s*wrap;/);
  assert.match(indexCss, /\.radio-seg\s*\{[^}]*flex-wrap:\s*wrap;/);
  assert.match(indexCss, /\.radio-seg > label > span\s*\{[^}]*white-space:\s*normal;[^}]*height:\s*auto;/);
  assert.match(deferredCss, /\.account-tabs\s*\{[^}]*flex-wrap:\s*wrap;/);
  assert.match(deferredCss, /\.subs-toggle\s*\{[^}]*flex-wrap:\s*wrap;/);
  assert.match(deferredCss, /\.loan-list li\.loan-row\s*\{[^}]*flex-wrap:\s*wrap;/);
  assert.match(deferredCss, /\.loans-due\s*\{[^}]*flex-wrap:\s*wrap;/);
});

test('Today Earlier ledger wraps header and carried stamps under narrow container widths', () => {
  assert.match(indexCss, /\.day-card\s*\{\s*container:\s*today \/ inline-size;/);
  assert.doesNotMatch(indexCss, /\.today\s*\{\s*container:\s*today \/ inline-size;/);
  const start = deferredCss.indexOf('@container today (width < 15rem)');
  assert.ok(start >= 0, 'expected @container today (width < 15rem)');
  const block = deferredCss.slice(start, deferredCss.indexOf('@container history (width < 15rem)', start));
  assert.match(block, /\.ledger-head\s*\{[^}]*flex-wrap:\s*wrap;/);
  assert.match(block, /\.ledger-head span:first-child\s*\{[^}]*width:\s*auto;/);
  assert.match(block, /\.ledger-row\.past\s*\{[^}]*flex-wrap:\s*wrap;/);
  assert.match(block, /\.ledger-row \.mini-stamp\s*\{[^}]*max-width:\s*100%;[^}]*white-space:\s*normal;/);
});

test('segmented controls use concentric corner radii across outer tracks and inner segments', () => {
  const ruleBody = (css, selector) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return css.match(new RegExp(`(?:^|\\n)  ${escaped}\\s*\\{([^}]*)\\}`))?.[1] || '';
  };

  const innerSegments = [
    ['src/index.css', indexCss, '.kind-seg > button > span'],
    ['src/index.css', indexCss, '.sort-seg span'],
    ['src/index.css', indexCss, '.radio-seg > label > span'],
    ['src/deferred.css', deferredCss, '.goal-mode > button > span'],
    ['src/deferred.css', deferredCss, '.subs-toggle button'],
    ['src/deferred.css', deferredCss, '.account-tabs button']
  ];
  for (const [file, css, selector] of innerSegments) {
    const body = ruleBody(css, selector);
    assert.match(body, /border-radius:\s*var\(--radius-2xl\);/, `${file} ${selector} should use --radius-2xl`);
    assert.doesNotMatch(body, /border-radius:\s*var\(--radius-pill\);/, `${file} ${selector} should not use --radius-pill`);
  }

  const outerTracks = [
    ['src/index.css', indexCss, '.radio-seg', /border-radius:\s*calc\(var\(--radius-2xl\) \+ var\(--space-1\)\);/],
    ['src/index.css', indexCss, '.sort-seg', /border-radius:\s*calc\(var\(--radius-2xl\) \+ 3px\);/],
    ['src/deferred.css', deferredCss, '.subs-toggle', /border-radius:\s*calc\(var\(--radius-2xl\) \+ 0\.1875rem \+ 1px\);/],
    ['src/deferred.css', deferredCss, '.account-tabs', /border-radius:\s*calc\(var\(--radius-2xl\) \+ 0\.1875rem \+ 1px\);/]
  ];
  for (const [file, css, selector, pattern] of outerTracks) {
    const body = ruleBody(css, selector);
    assert.match(body, pattern, `${file} ${selector} should use concentric calc() border-radius`);
  }
});
