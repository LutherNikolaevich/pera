import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('Accounts > Transfers shows empty state with Add account CTA when no accounts exist', () => {
  const app = read('../src/App.jsx');
  assert.doesNotMatch(app, /\{accountsTab === 'transfers' && hasAccounts && \(/);
  assert.match(app, /\{accountsTab === 'transfers' && \(/);

  const start = app.indexOf("{accountsTab === 'transfers' && (");
  const end = app.indexOf("{accountsTab === 'goals' && (");
  const block = app.slice(start, end);

  assert.match(block, /!hasAccounts\s*\?/);
  assert.match(block, /className="empty-state"/);
  assert.match(block, /openAddSheet\('account'\)/);
  assert.match(block, />\s*Add account\s*</);
  assert.match(block, /hasAccounts && transfersByWhen\.length > TRANSFERS_SHOWN/);
});

test('Accounts shows Excluding overdrawn accounts copy and touch-accessible overdraft warning', () => {
  const app = read('../src/App.jsx');
  const css = read('../src/index.css');

  assert.match(app, /Excluding overdrawn accounts:\s*<span className="num">\{fmt\(beforeDeficit\)\}<\/span>/);
  assert.doesNotMatch(app, /Net of \{overdraftAccounts/);
  assert.doesNotMatch(app, /overdraft-flag/);
  assert.doesNotMatch(app, /overdraft-pop/);
  assert.match(app, /className="overdraft-warn"/);
  assert.match(app, /Overdrawn · Transfer in to clear/);
  assert.match(app, /Overdrawn · Edit balance/);

  assert.doesNotMatch(css, /\.overdraft-flag/);
  assert.doesNotMatch(css, /\.overdraft-pop/);
  const warnAt = css.indexOf('\n  .overdraft-warn {');
  assert.ok(warnAt >= 0, 'missing .overdraft-warn rule');
  const warnRule = css.slice(warnAt, css.indexOf('}', warnAt));
  assert.match(warnRule, /min-height:\s*3rem/);
  assert.match(warnRule, /background:\s*var\(--ground\)/);
});

test('Accounts segmented control uses a single border without radio-seg inset shadow', () => {
  const app = read('../src/App.jsx');
  const css = read('../src/deferred.css');

  assert.doesNotMatch(app, /className="radio-seg account-tabs"/);
  assert.match(app, /className="account-tabs"/);

  const tabsAt = css.indexOf('.account-tabs {');
  assert.ok(tabsAt >= 0, 'missing .account-tabs rule');
  const tabsRule = css.slice(tabsAt, css.indexOf('}', tabsAt));
  assert.match(tabsRule, /border:\s*1px solid var\(--control-border\)/);
  assert.doesNotMatch(tabsRule, /box-shadow:/);
  assert.match(tabsRule, /gap:\s*var\(--space-1\)/);
});

test('Loan detail sheet wires drag-to-dismiss grip motion and clears rowEdit on close', () => {
  const app = read('../src/App.jsx');
  const css = read('../src/deferred.css');

  assert.match(app, /const loanSheetMotion = useSheetMotion\(loanSheetRef, setLoanSheetClosing/);
  const loanDialogAt = app.indexOf('ref={loanSheetRef}');
  assert.ok(loanDialogAt >= 0, 'missing loanSheetRef dialog');
  const loanDialogBlock = app.slice(loanDialogAt, app.indexOf('</dialog>', loanDialogAt));
  assert.match(loanDialogBlock, /className=\{`sheet loan-sheet \$\{loanSheetClosing \? 'closing' : ''\}`\}/);
  assert.match(loanDialogBlock, /onClose=\{\(\) => \{/);
  assert.match(loanDialogBlock, /onPointerDown=\{loanSheetMotion\.onPointerDown\}/);
  assert.match(loanDialogBlock, /onPointerMove=\{loanSheetMotion\.onPointerMove\}/);
  assert.match(loanDialogBlock, /onPointerUp=\{loanSheetMotion\.onPointerUp\}/);
  assert.match(loanDialogBlock, /onPointerCancel=\{loanSheetMotion\.onPointerCancel\}/);

  assert.doesNotMatch(css, /\.loan-sheet\[open\]\s*\{/);
});

test('Subscriptions mutes paused items with a Paused badge and dedupes toggle SR labels', () => {
  const app = read('../src/App.jsx');
  const css = read('../src/deferred.css');

  const toggleAt = app.indexOf('className="subs-toggle"');
  assert.ok(toggleAt >= 0, 'missing .subs-toggle');
  const toggleBlock = app.slice(toggleAt, app.indexOf('</div>', toggleAt));
  assert.doesNotMatch(toggleBlock, /sr-only/);

  const subsAt = app.indexOf("{view === 'subs' && (");
  const subsBlock = app.slice(subsAt, app.indexOf("{view === 'loans' && (", subsAt));
  assert.match(subsBlock, /className=\{sub\.paused \? 'sub-row is-paused' : 'sub-row'\}/);
  assert.match(subsBlock, /className="sub-badge">Paused<\/span>/);
  assert.doesNotMatch(subsBlock, /sub\.paused\s*\?\s*'Paused'/);

  assert.match(css, /\.sub-badge\s*\{/);
  assert.match(css, /\.sub-row\.is-paused\s+\.row-open\s*\{/);
});

test('Goals nests Set aside as h3 and Accounts FAB labels goal creation New goal', () => {
  const app = read('../src/App.jsx');

  assert.doesNotMatch(app, /<h2 className="loan-sub">Set aside<\/h2>/);
  assert.match(app, /<h3 className="loan-sub">Set aside<\/h3>/);

  const fabAt = app.indexOf("openAddSheet('goal');");
  assert.ok(fabAt >= 0, 'missing Accounts FAB goal action');
  const fabBlock = app.slice(fabAt, app.indexOf('</button>', fabAt));
  assert.match(fabBlock, /aria-label="New goal"/);
  assert.match(fabBlock, /<span>New goal<\/span>/);
  assert.doesNotMatch(fabBlock, /Savings goals/);
});
