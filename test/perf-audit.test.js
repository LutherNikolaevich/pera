import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { moneyFitKey, nextMoneyFit } from '../src/logic.js';
import { serveDist } from '../scripts/audit.mjs';
import { patchInlinedCssDeps } from '../vite.config.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

const requestRaw = (url, headers = {}) =>
  new Promise((resolve, reject) => {
    const req = http.get(url, { headers }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () =>
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks).toString('utf8')
        })
      );
    });
    req.on('error', reject);
  });

test('global keydown listener binds once with an empty dependency array and reads state via ref', () => {
  const app = read('../src/App.jsx');
  const start = app.indexOf('const onKey = (e) => {');
  assert.ok(start >= 0, 'expected global onKey handler');
  const effectEnd = app.indexOf("window.removeEventListener('keydown', onKey);", start);
  assert.ok(effectEnd >= 0, 'expected keydown listener cleanup');
  const afterCleanup = app.slice(effectEnd, effectEnd + 80);
  assert.match(afterCleanup, /\},\s*\[\]\);/);
  const effectBody = app.slice(start, effectEnd);
  assert.match(effectBody, /keyStateRef\.current/);
});

test('moneyFitKey stays stable across digit-only tween frames and reacts to shape or width changes', () => {
  assert.equal(moneyFitKey('$1,012.34', 120), moneyFitKey('$1,987.65', 120));
  assert.notEqual(moneyFitKey('$999.99', 120), moneyFitKey('$1,000.00', 120));
  assert.notEqual(moneyFitKey('$12.34', 120), moneyFitKey('−$12.34', 120));
  assert.notEqual(moneyFitKey('$12.34', 120), moneyFitKey('$12.34', 121));
  assert.equal(moneyFitKey('$12.34', 120.2), moneyFitKey('$12.34', 120.4));
});

test('nextMoneyFit converges in bounded passes and ignores hidden or fitting elements', () => {
  const key = moneyFitKey('$1,234.56', 100);
  const start = { key, tier: 0 };

  assert.equal(
    nextMoneyFit(start, { key, tier: 0, scrollWidth: 200, clientWidth: 0, maxTiers: 3 }),
    start
  );
  assert.equal(
    nextMoneyFit(start, { key, tier: 0, scrollWidth: 100.4, clientWidth: 100, maxTiers: 3 }),
    start
  );

  const t1 = nextMoneyFit(start, { key, tier: 0, scrollWidth: 160, clientWidth: 100, maxTiers: 3 });
  assert.deepEqual(t1, { key, tier: 1 });
  const t2 = nextMoneyFit(t1, { key, tier: 1, scrollWidth: 140, clientWidth: 100, maxTiers: 3 });
  assert.deepEqual(t2, { key, tier: 2 });
  const t3 = nextMoneyFit(t2, { key, tier: 2, scrollWidth: 120, clientWidth: 100, maxTiers: 3 });
  assert.deepEqual(t3, { key, tier: 3 });
  assert.equal(
    nextMoneyFit(t3, { key, tier: 3, scrollWidth: 120, clientWidth: 100, maxTiers: 3 }),
    t3
  );
});

test('MoneyFit uses bounded layout effect dependencies and tabular numerals', () => {
  const app = read('../src/App.jsx');
  const css = read('../src/index.css');
  const start = app.indexOf('function MoneyFit(');
  const block = app.slice(start, app.indexOf('const Money =', start));
  assert.match(block, /moneyFitKey\(full,\s*width\)/);
  assert.match(block, /nextMoneyFit\(/);
  assert.match(block, /useLayoutEffect\([\s\S]*?\},\s*\[key,\s*tier\]\);/);
  assert.match(css, /\.money-fit\s*\{[^}]*font-variant-numeric:\s*tabular-nums;/);
});

test('toasts, toggles, filters, and trend bars use composite-only transform and opacity transitions', () => {
  const deferred = read('../src/deferred.css');
  const app = read('../src/App.jsx');

  const toastIn = deferred.match(/@keyframes toast-in\s*\{[\s\S]*?\n  \}/)?.[0] || '';
  const toastOut = deferred.match(/@keyframes toast-out\s*\{[\s\S]*?\n  \}/)?.[0] || '';
  assert.ok(toastIn && toastOut, 'expected toast keyframes');
  assert.doesNotMatch(toastIn, /filter:|blur\(|clip-path:/);
  assert.doesNotMatch(toastOut, /filter:|blur\(|clip-path:/);

  assert.doesNotMatch(deferred, /@supports\s*\(interpolate-size:\s*allow-keywords\)/);
  assert.doesNotMatch(deferred, /@supports\s*\(anchor-name:\s*--a\)/);
  assert.doesNotMatch(deferred, /\.history-filters[\s\S]{0,200}transition:[\s\S]{0,120}\bheight\b/);
  assert.doesNotMatch(deferred, /\.trend-fill\s*\{[^}]*transition:[^}]*\bheight\b/);
  assert.doesNotMatch(deferred, /\.radio-seg::before\s*\{[^}]*transition:[^}]*\b(left|right)\b/);

  assert.match(
    deferred,
    /\.history-filters\.is-open\s*\{[^}]*transition:\s*opacity 0\.24s var\(--ease-out\),\s*transform var\(--dur-enter\) var\(--spring\);/
  );
  assert.match(
    deferred,
    /\.trend-fill\s*\{[^}]*height:\s*100%;[^}]*transform:\s*scaleY\(var\(--bar-scale,\s*0\)\);[^}]*transform-origin:\s*bottom;[^}]*transition:\s*transform 0\.5s var\(--ease-out\),\s*opacity 0\.2s ease,\s*background-color var\(--dur-ui\) ease;/
  );
  const trendFillJsx = app.match(/<span className="trend-fill"[^>]*>/)?.[0] || '';
  assert.ok(trendFillJsx, 'expected .trend-fill element in App.jsx');
  assert.doesNotMatch(trendFillJsx, /\bheight:/);
  assert.match(trendFillJsx, /'--bar-scale':\s*fillPct\s*\/\s*100/);
  assert.match(
    deferred,
    /\.radio-seg > label > span::before,[\s\S]*?transition:\s*opacity var\(--dur-ui\) var\(--ease-out\),\s*transform var\(--dur-ui\) var\(--spring\);/
  );
});

test('serveDist falls back from missing .br to .gz to raw file and returns 404 only when absent', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pera-audit-test-'));
  let local;
  try {
    await writeFile(join(dir, 'app.js'), 'raw-js');
    await writeFile(join(dir, 'app.js.gz'), 'gz-js');
    await writeFile(join(dir, 'app.js.br'), 'br-js');
    await writeFile(join(dir, 'only-gz.css'), 'raw-css');
    await writeFile(join(dir, 'only-gz.css.gz'), 'gz-css');
    await writeFile(join(dir, 'font.woff2'), 'raw-font');

    local = await serveDist(dir);
    const accept = { 'Accept-Encoding': 'gzip, deflate, br' };

    const brRes = await requestRaw(`${local.url}app.js`, accept);
    assert.equal(brRes.status, 200);
    assert.equal(brRes.headers['content-encoding'], 'br');
    assert.equal(brRes.body, 'br-js');

    const gzRes = await requestRaw(`${local.url}only-gz.css`, accept);
    assert.equal(gzRes.status, 200);
    assert.equal(gzRes.headers['content-encoding'], 'gzip');
    assert.equal(gzRes.body, 'gz-css');

    const rawRes = await requestRaw(`${local.url}font.woff2`, accept);
    assert.equal(rawRes.status, 200);
    assert.equal(rawRes.headers['content-encoding'], undefined);
    assert.equal(rawRes.body, 'raw-font');

    const missingRes = await requestRaw(`${local.url}missing.png`, accept);
    assert.equal(missingRes.status, 404);

    const { mkdir } = await import('node:fs/promises');
    await mkdir(join(dir, 'assets'), { recursive: true });
    await writeFile(join(dir, 'assets', 'app-123.js'), 'asset-js');
    await writeFile(join(dir, 'index.html'), '<!doctype html>');
    await writeFile(join(dir, 'sw.js'), '');
    await writeFile(join(dir, 'manifest.json'), '{}');

    const assetRes = await requestRaw(`${local.url}assets/app-123.js`, accept);
    assert.equal(assetRes.headers['cache-control'], 'public, max-age=31536000, immutable');
    const htmlRes = await requestRaw(`${local.url}index.html`, accept);
    assert.equal(htmlRes.headers['cache-control'], 'public, max-age=0, must-revalidate');
    const swRes = await requestRaw(`${local.url}sw.js`, accept);
    assert.equal(swRes.headers['cache-control'], 'public, max-age=0, must-revalidate');
    const manifestRes = await requestRaw(`${local.url}manifest.json`, accept);
    assert.equal(manifestRes.headers['cache-control'], 'public, max-age=0, must-revalidate');
    assert.equal(rawRes.headers['cache-control'], 'public, max-age=3600');
  } finally {
    local?.server.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('audit captures firstVisitRequests before taps and route walks', () => {
  const audit = read('../scripts/audit.mjs');
  const snapAt = audit.indexOf('const firstVisitRequests = requests.slice();');
  const tapsAt = audit.indexOf('const taps = [');
  assert.ok(snapAt >= 0 && tapsAt >= 0 && snapAt < tapsAt, 'firstVisitRequests should be captured before taps');
});

test('patchInlinedCssDeps strips inlined CSS references and throws if any remain', () => {
  const inlined = new Set(['index-abc123.css']);
  const source =
    'const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/index-abc123.css","assets/App-xyz.js"])))=>i.map(i=>d[i]);';
  const patched = patchInlinedCssDeps(source, inlined, 'assets/index.js');
  assert.doesNotMatch(patched, /index-abc123\.css/);
  assert.match(patched, /\.filter\(Boolean\)/);
  assert.match(patched, /assets\/App-xyz\.js/);

  const renamed = 'const __vite__mapDeps=(a,b=__vite__mapDeps,c=["assets/index-abc123.css"])=>a.map(x=>c[x]);';
  assert.throws(() => patchInlinedCssDeps(renamed, inlined, 'assets/index.js'), /index-abc123\.css/);
});
