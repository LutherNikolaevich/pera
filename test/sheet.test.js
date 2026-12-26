import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { byWhen, buildSheetMemory } from '../src/logic.js';

const css = readFileSync(new URL('../src/deferred.css', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');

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

test('byWhen and buildSheetMemory sort recent slips chronologically descending', () => {
  const categories = [
    { id: 'c1', name: 'Food & Drinks' },
    { id: 'c2', name: 'Transport' }
  ];
  const entries = [
    { id: 9000, date: '2026-12-20', time: '22:00', amount: 80, category: 'Food & Drinks', note: 'Old Backdated' },
    { id: 5000, date: '2026-12-25', time: '08:00', amount: 45, category: 'Food & Drinks', note: 'Morning Coffee' },
    { id: 4000, date: '2026-12-25', time: '15:30', amount: 120, category: 'Transport', note: 'Afternoon Ride' },
    { id: 4001, date: '2026-12-25', time: '15:30', amount: 100, category: 'Transport', note: 'Later Tie' },
    { id: 8000, date: '2026-12-26', time: '09:00', amount: 50, category: 'Food & Drinks', note: 'Sub Item', subId: 's1' },
    { id: 8001, date: '2026-12-26', time: '09:00', amount: 50, category: 'Food & Drinks', note: 'Debt Item', debtId: 'd1' },
    { id: 8002, date: '2026-12-26', time: '09:00', amount: 50, category: 'Deleted Cat', note: 'Orphan Cat' },
    { id: 3000, date: '2026-12-19', time: '10:00', amount: 30, category: 'Transport', note: 'Morning Coffee' },
    { id: 2000, date: '2026-12-18', time: '10:00', amount: 20, category: 'Food & Drinks', note: 'Morning Coffee' },
    { id: 1000, date: '2026-12-17', time: '10:00', amount: 10, category: 'Food & Drinks', note: 'Fifth Unique' }
  ];

  assert.deepEqual(
    entries.slice(0, 4).sort(byWhen).map((e) => e.id),
    [4001, 4000, 5000, 9000]
  );

  const mem = buildSheetMemory(entries, { kind: 'expense', categories });
  assert.deepEqual(
    mem.recent.map((e) => e.note),
    ['Later Tie', 'Afternoon Ride', 'Morning Coffee', 'Old Backdated']
  );
  assert.equal(mem.noteCategory.get('morning coffee'), 'Food & Drinks');
  assert.ok(mem.notes.includes('Orphan Cat'));

  const incomeMem = buildSheetMemory(
    [
      { id: 9000, date: '2026-12-20', time: '09:00', amount: 100, category: 'Custom', note: 'Old Gift' },
      { id: 5000, date: '2026-12-25', time: '09:00', amount: 200, category: 'Custom', note: 'New Gift' }
    ],
    { kind: 'income', categories }
  );
  assert.deepEqual(
    incomeMem.recent.map((e) => e.note),
    ['New Gift', 'Old Gift']
  );

  assert.match(app, /const sheetMemory = useMemo\(\s*\(\) => buildSheetMemory\(/);
  assert.doesNotMatch(app, /list\.filter\(\(e\) => !e\.subId && !e\.debtId\)\.sort\(\(a, b\) => \(Number\(b\.id\) \|\| 0\) - \(Number\(a\.id\) \|\| 0\)\)/);
});

test('small category sets wrap without horizontal clipping', () => {
  assert.match(
    app,
    /className=\{`chips cat-chips \$\{sheetCategories\.length <= 6 \? 'cat-chips-wrap' : 'cat-chips-scroll'\}`\}/
  );
  const wrap = rule('.cat-chips-wrap {');
  assert.match(wrap, /flex-wrap:\s*wrap\b/);
  assert.match(wrap, /overflow-x:\s*visible\b/);
});

test('collapsed timestamp summary hides when Note and Date is expanded', () => {
  const moreStart = app.indexOf('className="sheet-more"');
  const moreEnd = app.indexOf('</button>', moreStart);
  const moreBlock = app.slice(moreStart, moreEnd);
  assert.match(
    moreBlock,
    /sheetExtraOpen \?\s*\(\s*<span className="sheet-more-done">Done<\/span>\s*\)\s*:\s*\(\s*<span className="when-label">\{whenLabel\} · Change<\/span>\s*\)/
  );
  const extraStart = app.indexOf('id="sheet-extra"');
  const extraBlock = app.slice(extraStart, app.indexOf('id="sheet-when-fields"', extraStart));
  assert.match(extraBlock, /<span className="when-label">\{whenLabel\}<\/span>/);
});

test('Log Entry footer stays on one row at narrow widths with compact secondary button', () => {
  const footStart = app.indexOf('<div className="sheet-foot-row">');
  const footBlock = app.slice(footStart, app.indexOf('</div>', footStart));
  assert.match(footBlock, /data-again="1"\s+className="btn text-btn"/);
  assert.doesNotMatch(footBlock, /data-again="1"\s+className="btn text-btn big"/);
  assert.match(footBlock, /type="submit"\s+className="btn ink big"/);

  assert.doesNotMatch(css, /\.sheet-foot-row\s*\{\s*flex-wrap:\s*wrap/);
  assert.doesNotMatch(css, /\.sheet-foot-row\s*>\s*\.btn\s*\{\s*flex-basis:\s*100%/);

  const secondary = rule('.sheet-foot-row > .text-btn {');
  assert.match(secondary, /min-height:\s*3rem\b/);
  assert.match(secondary, /margin-inline-end:\s*0\b/);
});

test('programmatic sheet close avoids rAF spring, drops backdrop blur, and gates canDrag to <= 639px', () => {
  const sheetMotion = readFileSync(new URL('../src/useSheetMotion.js', import.meta.url), 'utf8');
  const closeStart = sheetMotion.indexOf('const close = (after) => {');
  const closeEnd = sheetMotion.indexOf('const onPointerDown = (e) => {', closeStart);
  const closeBody = sheetMotion.slice(closeStart, closeEnd);
  assert.doesNotMatch(closeBody, /runSpring\(/);
  assert.match(closeBody, /el\.animate\(/);
  assert.ok(closeBody.indexOf('readY(el)') < closeBody.indexOf('setClosing(true)'));

  const finalizeStart = sheetMotion.indexOf('const finalize = (el, after) => {');
  const finalizeEnd = sheetMotion.indexOf('const runSpring =', finalizeStart);
  const finalizeBody = sheetMotion.slice(finalizeStart, finalizeEnd);
  assert.ok(finalizeBody.indexOf('el.close()') < finalizeBody.indexOf('clearTimers()'));

  const backdropClosing = rule('.sheet.closing::backdrop {');
  assert.match(backdropClosing, /backdrop-filter:\s*none;/);
  assert.match(backdropClosing, /-webkit-backdrop-filter:\s*none;/);

  const motionStart = app.indexOf('const sheetMotion = useSheetMotion(');
  const motionBlock = app.slice(motionStart, app.indexOf('const [scrolled, setScrolled]', motionStart));
  assert.doesNotMatch(motionBlock, /canDrag:\s*\(\)\s*=>\s*true/);
  assert.match(app, /matchMedia\?\.\('\(max-width: 639px\)'\)\.matches/);
});
