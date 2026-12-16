import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeBudget, foldDelta, cashOnlyBaseFix, suggestDaily, dueBillingDates, cashBalance, uncountedReason } from '../src/budget.js';
import { sanitizeData } from '../src/sanitize.js';

const todayStr = '2026-11-23';
const settings = { dailyBudget: 100, carryOver: true, dailyRolloverStartDate: '2026-11-20', dailyBudgetSince: '2026-11-01', rolloverBase: 0 };
const accounts = [
  { id: 'bank', type: 'bank' },
  { id: 'wallet', type: 'ewallet' }
];
const run = (expenses = [], income = []) => computeBudget({ settings, expenses, income, todayStr, accounts });

test('cash, bank and e-wallet entries count today by default', () => {
  const b = run(
    [
      { amount: 30, date: todayStr },
      { amount: 20, date: todayStr, accountId: 'bank' },
      { amount: 10, date: todayStr, accountId: 'wallet' }
    ],
    [{ amount: 50, date: todayStr, accountId: 'bank' }]
  );
  assert.equal(b.spentToday, 60);
  assert.equal(b.earnedToday, 50);
  assert.equal(b.availableToday, 100 + 300 - 60 + 50);
});

test('cash entries today do', () => {
  const b = run([{ amount: 30, date: todayStr }], [{ amount: 5, date: todayStr, accountId: null }]);
  assert.equal(b.spentToday, 30);
  assert.equal(b.availableToday, 100 + 300 - 30 + 5);
});

test('an unknown account counts as cash', () => {
  const b = computeBudget({
    settings,
    accounts,
    expenses: [{ amount: 12, date: todayStr, accountId: 'gone' }],
    income: [],
    todayStr
  });
  assert.equal(b.spentToday, 12);
});

test('a custom cash-only scope leaves account entries out', () => {
  const b = computeBudget({
    settings: { ...settings, todaySources: 'custom', todayCash: true, todayAccountIds: [] },
    accounts,
    expenses: [
      { amount: 30, date: todayStr },
      { amount: 20, date: todayStr, accountId: 'bank' },
      { amount: 10, date: todayStr, accountId: 'wallet' }
    ],
    income: [{ amount: 50, date: todayStr, accountId: 'wallet' }],
    todayStr
  });
  assert.equal(b.spentToday, 30);
  assert.equal(b.earnedToday, 0);
});

test('a custom scope counts only the picked bank account', () => {
  const b = computeBudget({
    settings: { ...settings, todaySources: 'custom', todayCash: false, todayAccountIds: ['bank'] },
    accounts,
    expenses: [
      { amount: 7, date: todayStr },
      { amount: 20, date: todayStr, accountId: 'bank' },
      { amount: 10, date: todayStr, accountId: 'wallet' }
    ],
    income: [{ amount: 5, date: todayStr }, { amount: 50, date: todayStr, accountId: 'wallet' }],
    todayStr
  });
  assert.equal(b.spentToday, 20);
  assert.equal(b.earnedToday, 0);
});

test('a custom bank and e-wallet scope leaves cash entries out', () => {
  const b = computeBudget({
    settings: { ...settings, todaySources: 'custom', todayCash: false, todayAccountIds: ['bank', 'wallet'] },
    accounts,
    expenses: [
      { amount: 7, date: todayStr },
      { amount: 20, date: todayStr, accountId: 'bank' },
      { amount: 10, date: todayStr, accountId: 'wallet' }
    ],
    income: [{ amount: 5, date: todayStr }, { amount: 50, date: todayStr, accountId: 'wallet' }],
    todayStr
  });
  assert.equal(b.spentToday, 30);
  assert.equal(b.earnedToday, 50);
});

test('an unknown account follows the cash rule under custom', () => {
  const counted = computeBudget({
    settings: { ...settings, todaySources: 'custom', todayCash: true, todayAccountIds: [] },
    accounts,
    expenses: [{ amount: 12, date: todayStr, accountId: 'gone' }],
    income: [],
    todayStr
  });
  assert.equal(counted.spentToday, 12);
  const skipped = computeBudget({
    settings: { ...settings, todaySources: 'custom', todayCash: false, todayAccountIds: [] },
    accounts,
    expenses: [{ amount: 12, date: todayStr, accountId: 'gone' }],
    income: [],
    todayStr
  });
  assert.equal(skipped.spentToday, 0);
});

test('account entries in the carry window are left out under custom cash-only', () => {
  const b = computeBudget({
    settings: { ...settings, todaySources: 'custom', todayCash: true, todayAccountIds: [] },
    accounts,
    expenses: [{ amount: 40, date: '2026-11-21', accountId: 'bank' }, { amount: 10, date: '2026-11-21' }],
    income: [],
    todayStr
  });
  assert.equal(b.rolloverCarryover, 300 - 10);
  assert.equal(b.dayRows.find((r) => r.date === '2026-11-21').expenses.length, 1);
});

test('foldDelta follows the today scope', () => {
  const cash = { amount: 20, date: '2026-11-10' };
  const bank = { amount: 20, date: '2026-11-10', accountId: 'bank' };
  assert.equal(foldDelta(settings, todayStr, bank, 'expense', accounts), -20);
  assert.equal(foldDelta(settings, todayStr, cash, 'expense', accounts), -20);
  const cashOnly = { ...settings, todaySources: 'custom', todayCash: true, todayAccountIds: [] };
  assert.equal(foldDelta(cashOnly, todayStr, bank, 'expense', accounts), 0);
  assert.equal(foldDelta(cashOnly, todayStr, cash, 'expense', accounts), -20);
  const picked = { ...settings, todaySources: 'custom', todayCash: false, todayAccountIds: ['bank'] };
  assert.equal(foldDelta(picked, todayStr, bank, 'expense', accounts), -20);
  assert.equal(foldDelta(picked, todayStr, cash, 'expense', accounts), 0);
});

test('cashOnlyBaseFix gives back account entries baked into the base', () => {
  const expenses = [
    { amount: 20, date: '2026-11-10', accountId: 'bank' },
    { amount: 7, date: '2026-11-10' },
    { amount: 9, date: '2026-10-01', accountId: 'bank' }
  ];
  const income = [{ amount: 5, date: '2026-11-12', accountId: 'bank' }];
  assert.equal(cashOnlyBaseFix(settings, expenses, income, todayStr), 15);
});

test('sanitize runs the fix once', () => {
  const opts = { todayStr, currencies: ['$'], defaultCategory: 'Other', defaultSettings: { currency: '$', alertThreshold: 80 } };
  const raw = {
    settings: { ...settings, rolloverBase: 50 },
    accounts: [{ id: 'bank', name: 'Bank', type: 'bank', balance: 0 }],
    expenses: [{ id: 1, amount: 20, date: '2026-11-10', category: 'Other', accountId: 'bank' }]
  };
  const once = sanitizeData(raw, opts);
  assert.equal(once.settings.rolloverBase, 70);
  assert.equal(once.settings.cashOnlyCarry, true);
  const twice = sanitizeData({ ...raw, settings: once.settings, expenses: once.expenses, accounts: once.accounts }, opts);
  assert.equal(twice.settings.rolloverBase, 70);
});

test('sanitize defaults and migrates the today sources', () => {
  const opts = { todayStr, currencies: ['$'], defaultCategory: 'Other', defaultSettings: { currency: '$', alertThreshold: 80 } };
  const bank = { id: 'bank', name: 'Bank', type: 'bank', balance: 0 };
  const wallet = { id: 7, name: 'Wallet', type: 'ewallet', balance: 0 };
  const old = sanitizeData({ settings: {} }, opts).settings;
  assert.equal(old.todaySources, 'all');
  assert.equal(old.todayCash, true);
  assert.deepEqual(old.todayAccountIds, []);
  const custom = sanitizeData(
    {
      settings: { todaySources: 'custom', todayCash: false, todayAccountIds: [7, '7', 'gone', 'bank'] },
      accounts: [bank, wallet]
    },
    opts
  ).settings;
  assert.equal(custom.todaySources, 'custom');
  assert.equal(custom.todayCash, false);
  assert.deepEqual(custom.todayAccountIds, ['bank', 7]);
  const looseCash = sanitizeData({ settings: { todayCash: 'yes' } }, opts).settings;
  assert.equal(looseCash.todayCash, true);
  const migrated = sanitizeData(
    { settings: { todaySources: 'custom', todaySourceTypes: ['cash', 'ewallet'] }, accounts: [bank, wallet] },
    opts
  ).settings;
  assert.equal(migrated.todayCash, true);
  assert.deepEqual(migrated.todayAccountIds, [7]);
  const migratedBank = sanitizeData(
    { settings: { todaySources: 'custom', todaySourceTypes: ['bank'] }, accounts: [bank, wallet] },
    opts
  ).settings;
  assert.equal(migratedBank.todayCash, false);
  assert.deepEqual(migratedBank.todayAccountIds, ['bank']);
  assert.equal(sanitizeData({ settings: { todaySources: 'nope' } }, opts).settings.todaySources, 'all');
});

test('sanitize migrates weekday settings to daily days and keeps starting cash', () => {
  const opts = { todayStr, currencies: ['$'], defaultCategory: 'Other', defaultSettings: { currency: '$', alertThreshold: 80 } };
  const legacy = sanitizeData({ settings: { skipWeekends: true, cashBalance: 25.5 } }, opts).settings;
  assert.deepEqual(legacy.dailyDays, [1, 2, 3, 4, 5]);
  assert.equal('skipWeekends' in legacy, false);
  assert.equal(legacy.cashBalance, 25.5);
  assert.deepEqual(sanitizeData({ settings: { skipWeekends: false } }, opts).settings.dailyDays, [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(sanitizeData({ settings: { dailyDays: [5, 1, 1, 9, 'x', 0] } }, opts).settings.dailyDays, [0, 1, 5]);
  assert.deepEqual(sanitizeData({ settings: { dailyDays: [] } }, opts).settings.dailyDays, [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(sanitizeData({ settings: { cashBalance: 'nope' } }, opts).settings.cashBalance, 0);
  assert.equal(sanitizeData({ settings: { cashBalance: -12.346 } }, opts).settings.cashBalance, -12.35);
});

test('monthly totals count all accounts by default and ignore internal transfers', async () => {
  const { computeMonthlyCash } = await import('../src/budget.js');
  assert.equal(typeof computeMonthlyCash, 'function');
  const period = { start: '2026-11-01', end: '2026-12-01' };
  const totals = computeMonthlyCash({
    expenses: [
      { amount: 30, date: todayStr },
      { amount: 40, date: todayStr, accountId: 'bank' },
      { amount: 60, date: todayStr, accountId: 'wallet' },
      { amount: 999, date: '2026-10-31' }
    ],
    income: [{ amount: 5, date: todayStr }, { amount: 50, date: todayStr, accountId: 'bank' }],
    subscriptions: [{ id: 'cash-sub', cost: 20 }, { id: 'bank-sub', cost: 80, accountId: 'bank' }],
    transfers: [
      { amount: 10, date: todayStr, fromId: null, toId: 'bank' },
      { amount: 25, date: todayStr, fromId: 'bank', toId: null },
      { amount: 100, date: todayStr, fromId: 'bank', toId: 'wallet' },
      { amount: 7, date: '2026-10-31', fromId: 'bank', toId: null }
    ],
    period
  });
  assert.deepEqual(totals, { spent: 130, earned: 55, moved: 0, pending: 100 });
  const committed = totals.spent + totals.pending;
  const available = 500 + totals.earned + totals.moved;
  assert.equal(committed, 230);
  assert.equal(available, 555);
  assert.equal(available - committed, 325);
});

test('monthly totals follow custom Today scope', async () => {
  const { computeMonthlyCash } = await import('../src/budget.js');
  const period = { start: '2026-11-01', end: '2026-12-01' };
  const accounts = [{ id: 'bank' }, { id: 'wallet' }];
  const settings = { todaySources: 'custom', todayCash: false, todayAccountIds: ['bank'] };
  const totals = computeMonthlyCash({
    expenses: [
      { amount: 30, date: todayStr },
      { amount: 40, date: todayStr, accountId: 'bank' },
      { amount: 60, date: todayStr, accountId: 'wallet' }
    ],
    income: [{ amount: 5, date: todayStr }, { amount: 50, date: todayStr, accountId: 'bank' }],
    subscriptions: [{ id: 'cash-sub', cost: 20 }, { id: 'bank-sub', cost: 80, accountId: 'bank' }],
    transfers: [
      { amount: 10, date: todayStr, fromId: null, toId: 'bank' },
      { amount: 25, date: todayStr, fromId: 'bank', toId: null }
    ],
    period,
    settings,
    accounts
  });
  assert.deepEqual(totals, { spent: 40, earned: 50, moved: -15, pending: 80 });
});

test('monthly pending subscriptions follow scope and logged payments', async () => {
  const { computeMonthlyCash } = await import('../src/budget.js');
  assert.equal(typeof computeMonthlyCash, 'function');
  const period = { start: '2026-11-01', end: '2026-12-01' };
  const totals = computeMonthlyCash({
    expenses: [
      { amount: 40, date: todayStr, accountId: 'bank', subId: 'a' },
      { amount: 10, date: todayStr, subId: 'b' }
    ],
    income: [],
    subscriptions: [
      { id: 'a', cost: 20 },
      { id: 'b', cost: 10 },
      { id: 'c', cost: 30, existing: true, since: '2026-11-20', billingDay: 15 },
      { id: 'd', cost: 50, accountId: 'bank' }
    ],
    period
  });
  assert.deepEqual(totals, { spent: 50, earned: 0, moved: 0, pending: 50 });
});

test('cash<->account transfers leave today and carry unchanged', () => {
  const b = computeBudget({
    settings, expenses: [], income: [], todayStr,
    transfers: [
      { fromId: null, toId: 'bank', amount: 20, date: todayStr },
      { fromId: 'bank', toId: null, amount: 15, date: '2026-11-21' }
    ]
  });
  assert.equal(b.availableToday, 100 + 300);
  assert.equal(b.spentToday, 0);
  assert.equal(b.earnedToday, 0);
  assert.deepEqual(b.dayRows.map((r) => r.carried), [300, 200, 100]);
  assert.ok(b.dayRows.every((r) => !('moved' in r)));
});

test('suggestDaily spreads an allowance over the days left, in whole money', () => {
  assert.equal(suggestDaily(600, 30), 20);
  assert.equal(suggestDaily(100, 3), 33.33);
  assert.equal(suggestDaily(1000, 3, true), 333);
  assert.equal(suggestDaily(0, 30), 0);
  assert.equal(suggestDaily(600, 0), 0);
  assert.equal(suggestDaily(-10, 3), 0);
});

test('a subscription logs only the billing days after its last one', () => {
  const sub = { since: '2026-01-05', billingDay: 5, lastLogged: '2026-10-05' };
  assert.deepEqual(dueBillingDates(sub, '2026-11-12'), ['2026-11-05']);
  assert.deepEqual(dueBillingDates({ ...sub, lastLogged: '2026-11-05' }, '2026-11-12'), []);
});

test('changing the billing day to a later one keeps the coming bill', () => {
  const sub = { since: '2026-01-05', billingDay: 25, lastLogged: '2026-11-05' };
  assert.deepEqual(dueBillingDates(sub, '2026-11-12'), []);
  assert.deepEqual(dueBillingDates(sub, '2026-11-25'), ['2026-11-25']);
});

test('custom daily budget days add the daily amount only on the picked days', () => {
  const weekend = computeBudget({
    settings: { ...settings, dailyDays: [0, 6] },
    expenses: [{ amount: 30, date: '2026-11-21' }],
    income: [],
    todayStr,
    accounts
  });
  assert.equal(weekend.dailyToday, 0);
  assert.equal(weekend.rolloverCarryover, 170);
  assert.equal(weekend.availableToday, 170);
  assert.equal(weekend.dayRows.find((r) => r.date === '2026-11-21').offDay, false);
  assert.equal(weekend.dayRows.find((r) => r.date === '2026-11-20').offDay, true);

  const fridays = computeBudget({
    settings: { ...settings, dailyDays: [5] },
    expenses: [],
    income: [],
    todayStr,
    accounts
  });
  assert.equal(fridays.rolloverCarryover, 100);
  assert.equal(fridays.dailyToday, 0);
  assert.equal(fridays.availableToday, 100);
});

test('legacy skipWeekends still budgets weekdays only', () => {
  const b = computeBudget({ settings: { ...settings, skipWeekends: true }, expenses: [], income: [], todayStr, accounts });
  assert.equal(b.rolloverCarryover, 100);
  assert.equal(b.dailyToday, 100);
});

test('cash balance follows cash-only entries, transfers and savings goals', () => {
  const total = cashBalance({
    settings: { cashBalance: 50 },
    income: [
      { amount: 200, date: todayStr },
      { amount: 999, date: todayStr, accountId: 'bank' }
    ],
    expenses: [
      { amount: 30, date: todayStr },
      { amount: 40, date: todayStr, accountId: 'bank' }
    ],
    transfers: [
      { amount: 20, fromId: null, toId: 'bank' },
      { amount: 10, fromId: 'bank', toId: null },
      { amount: 100, fromId: 'bank', toId: 'wallet' }
    ],
    goals: [
      {
        contributions: [
          { amount: 15, type: 'save' },
          { amount: 5, type: 'withdraw' },
          { amount: 50, type: 'save', accountId: 'bank' }
        ]
      }
    ]
  });
  assert.equal(total, 200);
  assert.equal(cashBalance({}), 0);
});

test('scoped balance follows live balances and the today sources', async () => {
  const { scopedBalance } = await import('../src/budget.js');
  const expenses = [
    { amount: 83, date: todayStr },
    { amount: 20, date: todayStr, accountId: 'bank' }
  ];
  const income = [
    { amount: 200, date: todayStr },
    { amount: 50, date: todayStr, accountId: 'bank' }
  ];
  const base = {
    settings: { cashBalance: -117 },
    accounts: [{ id: 'bank', type: 'bank', balance: 100 }],
    expenses,
    income,
    transfers: [],
    goals: []
  };
  assert.equal(cashBalance({ settings: base.settings, expenses, income }), 0);
  assert.equal(scopedBalance(base), 130);
  const custom = (patch) => ({ ...base, settings: { ...base.settings, todaySources: 'custom', ...patch } });
  assert.equal(scopedBalance(custom({ todayCash: true, todayAccountIds: [] })), 0);
  assert.equal(scopedBalance(custom({ todayCash: false, todayAccountIds: ['bank'] })), 130);
  assert.equal(scopedBalance(custom({ todayCash: false, todayAccountIds: [] })), 0);
  assert.equal(scopedBalance({}), 0);
});

test('carry over is off unless enabled', () => {
  const off = { ...settings, carryOver: false };
  const b = computeBudget({
    settings: off,
    expenses: [{ amount: 30, date: '2026-11-21' }, { amount: 20, date: todayStr }],
    income: [{ amount: 5, date: todayStr }],
    todayStr,
    accounts
  });
  assert.equal(b.rolloverCarryover, 0);
  assert.equal(b.availableToday, 100 - 20 + 5);
  assert.ok(b.dayRows.every((r) => r.carried === 0));
  assert.equal(b.dayRows.find((r) => r.date === '2026-11-21').spent, 30);
  assert.equal(foldDelta(off, todayStr, { amount: 20, date: '2026-11-10' }, 'expense', accounts), 0);
  assert.equal(uncountedReason(off, todayStr, '2026-11-22'), 'no-carry');
  assert.equal(uncountedReason(off, todayStr, todayStr), null);
  const missing = computeBudget({ settings: { ...settings, carryOver: undefined }, expenses: [], income: [], todayStr });
  assert.equal(missing.rolloverCarryover, 0);
  assert.equal(missing.availableToday, 100);
});

test('sanitize leaves carry over off unless explicitly enabled', () => {
  const opts = { todayStr, currencies: ['$'], defaultCategory: 'Other', defaultSettings: { currency: '$', alertThreshold: 80 } };
  assert.equal(sanitizeData({ settings: {} }, opts).settings.carryOver, false);
  assert.equal(sanitizeData({ settings: { carryOver: true } }, opts).settings.carryOver, true);
  assert.equal(sanitizeData({ settings: { carryOver: 'yes' } }, opts).settings.carryOver, false);
});

test('an old carry window still yields a carried total but a bounded history list', () => {
  const settings = { dailyBudget: 10, carryOver: true, dailyRolloverStartDate: '2020-01-01', rolloverBase: 0, monthStartDay: 1 };
  const budget = computeBudget({ settings, expenses: [], income: [], todayStr: '2026-11-10' });
  const days = Math.round((Date.parse('2026-11-10') - Date.parse('2020-01-01')) / 86400000);
  assert.equal(budget.rolloverCarryover, days * 10);
  assert.equal(budget.dayRows.length, 60);
  assert.equal(budget.dayRows[0].date, '2026-11-09');
});
