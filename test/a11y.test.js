import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sanitizeData } from '../src/sanitize.js';
import { runViewTransition } from '../src/logic.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const rule = (source, selector) => {
  let at = -1;
  while ((at = source.indexOf(selector, at + 1)) >= 0) {
    if (/^\s*\{/.test(source.slice(at + selector.length))) {
      return source.slice(at, source.indexOf('}', at));
    }
  }
  return '';
};

const todayStr = '2026-12-25';
const baseOpts = {
  todayStr,
  currencies: ['$'],
  defaultCategory: 'Food & Drinks',
  defaultSettings: { currency: '$', alertThreshold: 80, keyboardShortcuts: true }
};

test('sanitizeData defaults keyboardShortcuts to true and preserves explicit boolean', () => {
  assert.equal(sanitizeData({}, baseOpts).settings.keyboardShortcuts, true);
  assert.equal(sanitizeData({ settings: { keyboardShortcuts: 'off' } }, baseOpts).settings.keyboardShortcuts, true);
  assert.equal(sanitizeData({ settings: { keyboardShortcuts: null } }, baseOpts).settings.keyboardShortcuts, true);
  assert.equal(sanitizeData({ settings: { keyboardShortcuts: false } }, baseOpts).settings.keyboardShortcuts, false);
  assert.equal(sanitizeData({ settings: { keyboardShortcuts: true } }, baseOpts).settings.keyboardShortcuts, true);
});

test('runViewTransition swallows aborted transition rejections and restores dataset.vt', async () => {
  const rejections = [];
  const onRejection = (reason) => rejections.push(reason);
  process.on('unhandledRejection', onRejection);
  try {
    let commits = 0;
    const doc = {
      documentElement: { dataset: {} },
      startViewTransition: (cb) => {
        cb();
        return {
          ready: Promise.reject(new Error('AbortError')),
          updateCallbackDone: Promise.reject(new Error('AbortError')),
          finished: Promise.reject(new Error('AbortError'))
        };
      }
    };
    await runViewTransition('nav', () => { commits += 1; }, { doc });
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(commits, 1);
    assert.equal(rejections.length, 0);
    assert.equal(doc.documentElement.dataset.vt, undefined);

    const docWithPrev = {
      documentElement: { dataset: { vt: 'swipe' } },
      startViewTransition: (cb) => {
        cb();
        return {
          ready: Promise.reject(new Error('AbortError')),
          finished: Promise.reject(new Error('AbortError'))
        };
      }
    };
    await runViewTransition('rows', () => { commits += 1; }, { doc: docWithPrev });
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(commits, 2);
    assert.equal(rejections.length, 0);
    assert.equal(docWithPrev.documentElement.dataset.vt, 'swipe');

    await runViewTransition('nav', () => { commits += 1; }, { doc: { documentElement: { dataset: {} } } });
    assert.equal(commits, 3);

    const throwingDoc = {
      documentElement: { dataset: {} },
      startViewTransition: () => {
        throw new Error('boom');
      }
    };
    await runViewTransition('nav', () => { commits += 1; }, { doc: throwingDoc });
    assert.equal(commits, 4);
    assert.equal(throwingDoc.documentElement.dataset.vt, undefined);
  } finally {
    process.off('unhandledRejection', onRejection);
  }
});

test('runViewTransition handles overlapping transitions without restoring stale dataset.vt', async () => {
  const deferred = () => {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
  const flushMicrotasks = () => new Promise((r) => setTimeout(r, 0));

  const rejections = [];
  const onRejection = (reason) => rejections.push(reason);
  process.on('unhandledRejection', onRejection);
  try {
    const tA = deferred();
    const tB = deferred();
    const queue = [tA, tB];
    const doc = {
      documentElement: { dataset: {} },
      startViewTransition: (cb) => {
        cb();
        const d = queue.shift();
        return {
          ready: Promise.resolve(),
          updateCallbackDone: Promise.resolve(),
          finished: d.promise
        };
      }
    };

    const pA = runViewTransition('nav', () => {}, { doc });
    const pB = runViewTransition('rows', () => {}, { doc });
    assert.equal(doc.documentElement.dataset.vt, 'rows');

    tA.reject(new Error('AbortError'));
    await pA;
    await flushMicrotasks();
    assert.equal(doc.documentElement.dataset.vt, 'rows');

    tB.resolve();
    await pB;
    await flushMicrotasks();
    assert.equal(doc.documentElement.dataset.vt, undefined);

    const tC = deferred();
    const tD = deferred();
    queue.push(tC, tD);
    const pC = runViewTransition('nav', () => {}, { doc });
    const pD = runViewTransition('swipe', () => {}, { doc });
    assert.equal(doc.documentElement.dataset.vt, 'swipe');

    tD.resolve();
    await pD;
    await flushMicrotasks();
    assert.equal(doc.documentElement.dataset.vt, undefined);

    tC.resolve();
    await pC;
    await flushMicrotasks();
    assert.equal(doc.documentElement.dataset.vt, undefined);
    assert.equal(rejections.length, 0);
  } finally {
    process.off('unhandledRejection', onRejection);
  }
});

test('mobile pinch-to-zoom and body text selection are allowed while controls stay protected', () => {
  const html = read('../index.html');
  const css = read('../src/index.css');
  const main = read('../src/main.jsx');

  const viewport = html.match(/<meta[^>]*name="viewport"[^>]*>/i)?.[0] || '';
  assert.doesNotMatch(viewport, /user-scalable\s*=\s*no/i);
  assert.doesNotMatch(viewport, /maximum-scale\s*=\s*1(\.0)?\b/i);

  assert.doesNotMatch(rule(css, 'html'), /touch-action:\s*pan-x\s+pan-y/);
  for (const sel of ['.app', '.view-pane', '.well.live', '.row-gesture', '.cat-scroll-body', '.bottom-nav', '.bottom-nav a']) {
    assert.match(rule(css, sel), /touch-action:\s*pan-y\s+pinch-zoom/);
  }
  assert.match(css, /button,\s*label,\s*select,\s*input,\s*a\s*\{[^}]*touch-action:\s*manipulation/);

  const bodyRule = rule(css, 'body');
  assert.doesNotMatch(bodyRule, /user-select:\s*none/);
  assert.doesNotMatch(bodyRule, /-webkit-user-select:\s*none/);
  assert.doesNotMatch(bodyRule, /-webkit-touch-callout:\s*none/);
  assert.match(rule(css, '.well.live.stirring'), /user-select:\s*none/);
  assert.match(css, /button,\s*\.chip,[\s\S]*?\{[^}]*user-select:\s*none/);

  assert.doesNotMatch(main, /gesturestart|gesturechange|gestureend/);
  assert.match(main, /NO_TOUCH_CALLOUT/);
  assert.doesNotMatch(main, /const TEXT_ENTRY/);
});

test('edit sheet delete button, settings shortcut toggle, and keydown gating are wired', () => {
  const app = read('../src/App.jsx');

  const sheetFootAt = app.indexOf('<div className="sheet-foot">');
  const sheetFootBlock = app.slice(sheetFootAt, app.indexOf('</form>', sheetFootAt));
  assert.match(sheetFootBlock, /\{editing && \(\s*<button\s+type="button"\s+className="btn danger full"/);
  assert.match(sheetFootBlock, /closeSheet\(\(\) => deleteExpense\(target\)\)/);
  assert.doesNotMatch(sheetFootBlock, /startFresh/);

  const settingsAppAt = app.indexOf('className="card pad settings-app"');
  const settingsAppBlock = app.slice(settingsAppAt, app.indexOf('</section>', settingsAppAt));
  assert.match(settingsAppBlock, /Keyboard shortcuts/);
  assert.match(settingsAppBlock, /name="keyboardShortcuts"/);
  assert.match(settingsAppBlock, /commitSettings\(\{\s*keyboardShortcuts:\s*true\s*\}\)/);
  assert.match(settingsAppBlock, /commitSettings\(\{\s*keyboardShortcuts:\s*false\s*\}\)/);

  const keyAt = app.indexOf('const onKey = (e) => {');
  const keyBlock = app.slice(keyAt, app.indexOf("window.addEventListener('keydown'", keyAt));
  const undoAt = keyBlock.indexOf("e.key.toLowerCase() === 'z'");
  const escAt = keyBlock.indexOf("e.key === 'Escape'");
  const gateAt = keyBlock.indexOf('if (!keyboardShortcuts) return;');
  const numAt = keyBlock.indexOf('const n = Number(e.key);');
  assert.ok(undoAt > -1 && escAt > -1 && gateAt > -1 && numAt > -1);
  assert.ok(undoAt < gateAt);
  assert.ok(escAt < gateAt);
  assert.ok(gateAt < numAt);
});
