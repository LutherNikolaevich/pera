import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { announceNewBuild, hasAnnouncedNewBuild, subscribeNewBuild } from '../src/buildUpdate.js';
import { prepareBackupPayload, readSavedBackup } from '../src/backup.js';
import { sanitizeData } from '../src/sanitize.js';

test('buildUpdate notifies subscribers on announceNewBuild and supports unsubscribe', () => {
  assert.equal(hasAnnouncedNewBuild(), false);
  let calls = 0;
  const unsub = subscribeNewBuild(() => {
    calls += 1;
  });
  announceNewBuild();
  assert.equal(hasAnnouncedNewBuild(), true);
  assert.equal(calls, 1);
  unsub();
  announceNewBuild();
  assert.equal(calls, 1);
});

test('readSavedBackup reads pera_data_v1, migrates legacy key, and returns null when empty', () => {
  const store = (init = {}) => {
    const map = new Map(Object.entries(init));
    return {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, v)
    };
  };

  assert.equal(readSavedBackup(store()), null);
  assert.equal(readSavedBackup(store({ pera_data_v1: '{"ok":1}' })), '{"ok":1}');

  const legacy = store({ stdynt_data_v1: '{"old":true}' });
  assert.equal(readSavedBackup(legacy), '{"old":true}');
  assert.equal(legacy.getItem('pera_data_v1'), '{"old":true}');
});

test('prepareBackupPayload handles empty, valid JSON, and corrupt raw strings', () => {
  assert.equal(prepareBackupPayload(null, '2026-12-25'), null);
  assert.equal(prepareBackupPayload('', '2026-12-25'), null);
  assert.equal(prepareBackupPayload('   \n\t  ', '2026-12-25'), null);

  const saved = JSON.stringify({
    settings: { currency: '$', monthlyBudget: 600, dailyBudget: 20 },
    expenses: [{ id: 1, date: '2026-12-25', category: 'Food & Drinks', amount: 12.5, note: 'Coffee' }]
  });
  const formatted = prepareBackupPayload(saved, '2026-12-25');
  const parsed = JSON.parse(formatted);
  assert.equal(parsed.exportedAt, '2026-12-25');
  const cleaned = sanitizeData(parsed, {
    todayStr: '2026-12-25',
    currencies: ['$'],
    defaultCategory: 'Food & Drinks',
    defaultSettings: { currency: '$', alertThreshold: 80 }
  });
  assert.equal(cleaned.settings.monthlyBudget, 600);
  assert.equal(cleaned.expenses.length, 1);
  assert.equal(cleaned.expenses[0].note, 'Coffee');

  assert.equal(prepareBackupPayload('{corrupt', '2026-12-25'), '{corrupt');
});

test('main.jsx bootstraps boot.jsx and App.jsx in parallel below 1000px without static heavy imports', () => {
  const main = readFileSync(new URL('../src/main.jsx', import.meta.url), 'utf8');
  const boot = readFileSync(new URL('../src/boot.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(main, /import\s+[\s\S]*?from\s+['"]\.\/App\.jsx['"]/);
  assert.doesNotMatch(main, /import\s+[\s\S]*?from\s+['"]react['"]/);
  assert.doesNotMatch(main, /import\s+[\s\S]*?from\s+['"]react-dom\/client['"]/);
  assert.doesNotMatch(main, /import\s+[\s\S]*?from\s+['"]\.\/DesktopGate\.jsx['"]/);
  assert.match(main, /DESKTOP_QUERY/);
  assert.match(main, /Promise\.all\(\[import\('\.\/boot\.jsx'\),\s*loadApp\(\)\]\)/);
  assert.match(main, /import \{ announceNewBuild \} from '\.\/buildUpdate\.js';/);
  assert.match(main, /controllerchange[\s\S]*?announceNewBuild\(\)/);

  assert.doesNotMatch(boot, /import\s+[\s\S]*?from\s+['"]\.\/App\.jsx['"]/);
  assert.match(boot, /React\.lazy\(loadApp\)/);
  assert.match(boot, /<React\.Suspense[\s\S]*?<AppComponent \/>[\s\S]*?<\/React\.Suspense>/);
  assert.match(boot, /ErrorBoundary/);
  assert.match(boot, /DesktopGate/);
  assert.match(boot, /ConsentBanner/);
});

test('DesktopGate uses plain language, conditional backup export, and never imports App.jsx', () => {
  const gate = readFileSync(new URL('../src/DesktopGate.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(gate, /App\.jsx/);
  assert.doesNotMatch(gate, /emulate|Ctrl|Shift|Cmd|Responsive Design Mode|Develop/i);
  assert.match(gate, /Export saved backup/);
  assert.match(gate, /readSavedBackup/);
  assert.match(gate, /prepareBackupPayload/);
  assert.match(gate, /downloadBackup/);
});

test('desktop gate CSS flattens the card surface without shadow or nested card box', () => {
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  const start = css.indexOf('.desktop-gate {');
  const end = css.indexOf('.no-js {');
  const section = css.slice(start, end);
  assert.doesNotMatch(section, /box-shadow\s*:/);
  assert.doesNotMatch(section, /\.desktop-gate-how\b/);
});
