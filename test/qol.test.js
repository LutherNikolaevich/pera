import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evalAmountExpr, goalProgress, accountBalance } from '../src/budget.js';
import { readMigratedStorage } from '../src/logic.js';
import { buildCsv, parseCsv, sanitizeData } from '../src/sanitize.js';

const todayStr = '2026-12-12';

test('evalAmountExpr evaluates arithmetic with standard precedence', () => {
  assert.equal(evalAmountExpr('42.50'), 42.5);
  assert.equal(evalAmountExpr('12.50 + 3.25'), 15.75);
  assert.equal(evalAmountExpr('10+20*3'), 70);
  assert.equal(evalAmountExpr('10-3-2'), 5);
  assert.equal(evalAmountExpr('100/3'), 33.33);
  assert.equal(evalAmountExpr('1000/3', true), 333);
  assert.equal(evalAmountExpr('200*1.5-50', true), 250);
  assert.ok(Number.isNaN(evalAmountExpr('10/0')));
  assert.ok(Number.isNaN(evalAmountExpr('10+')));
  assert.ok(Number.isNaN(evalAmountExpr('+10')));
  assert.ok(Number.isNaN(evalAmountExpr('10-20')));
  assert.ok(Number.isNaN(evalAmountExpr('abc')));
});

test('goalProgress and accountBalance support withdrawals and spent goals', () => {
  const goal = {
    id: 1,
    name: 'Laptop',
    target: 1000,
    spent: true,
    spentDate: '2026-12-10',
    contributions: [
      { id: 10, amount: 600, date: '2026-12-01', accountId: 'a1' },
      { id: 11, amount: 150, date: '2026-12-05', accountId: 'a1', type: 'withdraw' }
    ]
  };
  const prog = goalProgress(goal);
  assert.deepEqual(prog, { saved: 450, remaining: 550, pct: 45, done: false, spent: true });

  const overWithdrawn = {
    id: 2,
    name: 'Trip',
    target: 500,
    contributions: [
      { id: 20, amount: 100, date: '2026-12-01' },
      { id: 21, amount: 200, date: '2026-12-02', type: 'withdraw' }
    ]
  };
  assert.equal(goalProgress(overWithdrawn).saved, 0);

  const bal = accountBalance({ id: 'a1', balance: 1000 }, { goals: [goal] });
  assert.equal(bal, 550);
});

test('parseCsv round-trips buildCsv with BOM, formula escapes, accounts, and transfers', () => {
  const accounts = [
    { id: 'b1', name: 'BPI', type: 'bank', balance: 0 },
    { id: 'w1', name: 'GCash', type: 'ewallet', balance: 0 }
  ];
  const entries = [
    { id: 1, kind: 'expense', date: '2026-12-10', time: '09:15', category: 'Food & Drinks', amount: 120.5, note: '=SUM(A1)', accountId: 'w1' },
    { id: 2, kind: 'income', date: '2026-12-11', time: '14:00', amount: 500, note: 'Allowance' }
  ];
  const transfers = [
    { id: 3, date: '2026-12-11', time: '15:30', amount: 200, note: 'Cash in', fromId: null, toId: 'w1' }
  ];
  const csv = `\uFEFF${buildCsv(entries, { accounts, transfers, todayStr })}`;
  const parsed = parseCsv(csv, { todayStr, accounts, defaultCategory: 'Food & Drinks' });

  assert.equal(parsed.dropped, 0);
  assert.equal(parsed.expenses.length, 1);
  assert.equal(parsed.expenses[0].note, '=SUM(A1)');
  assert.equal(parsed.expenses[0].accountId, 'w1');
  assert.equal(parsed.expenses[0].amount, 120.5);
  assert.equal(parsed.income.length, 1);
  assert.equal(parsed.income[0].accountId, undefined);
  assert.equal(parsed.transfers.length, 1);
  assert.equal(parsed.transfers[0].fromId, null);
  assert.equal(parsed.transfers[0].toId, 'w1');
});

test('parseCsv handles generic CSVs, missing Amount column, and bad rows', () => {
  const missing = parseCsv('Date,Note\n2026-12-01,Coffee', { todayStr, defaultCategory: 'Other' });
  assert.equal(missing.error, 'missing-columns');

  const generic = parseCsv(
    'Date,Category,Amount,Description\n2026-12-01,Transport,45.25,"Jeepney, fare"\nbad-date,Food,nope,Bad\n2026-12-02,,10,Snack',
    { todayStr, defaultCategory: 'Other' }
  );
  assert.equal(generic.dropped, 1);
  assert.equal(generic.expenses.length, 2);
  assert.equal(generic.expenses[0].note, 'Jeepney, fare');
  assert.equal(generic.expenses[1].category, 'Other');
  assert.deepEqual(generic.newCategories, ['Transport']);
});

test('sanitizeData preserves goal spent status and withdrawal contributions', () => {
  const clean = sanitizeData(
    {
      goals: [
        {
          id: 1,
          name: 'Phone',
          target: 500,
          spent: true,
          spentDate: '2026-12-09',
          contributions: [
            { id: 10, amount: 500, date: '2026-12-01' },
            { id: 11, amount: 100, date: '2026-12-08', type: 'withdraw' }
          ]
        }
      ]
    },
    { todayStr, currencies: ['$'], defaultCategory: 'Other', defaultSettings: { currency: '$', alertThreshold: 80 } }
  );
  assert.equal(clean.goals[0].spent, true);
  assert.equal(clean.goals[0].spentDate, '2026-12-09');
  assert.equal(clean.goals[0].contributions[1].type, 'withdraw');
});

test('readMigratedStorage prefers current key, migrates legacy key, and handles errors', () => {
  const store = (init = {}) => {
    const map = new Map(Object.entries(init));
    return {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, v)
    };
  };

  const both = store({ pera_k: 'new', stdynt_k: 'old' });
  assert.equal(readMigratedStorage(both, 'pera_k', 'stdynt_k'), 'new');
  assert.equal(both.getItem('pera_k'), 'new');

  const legacyOnly = store({ stdynt_k: 'old' });
  assert.equal(readMigratedStorage(legacyOnly, 'pera_k', 'stdynt_k'), 'old');
  assert.equal(legacyOnly.getItem('pera_k'), 'old');

  const empty = store();
  assert.equal(readMigratedStorage(empty, 'pera_k', 'stdynt_k'), null);

  const broken = {
    getItem: () => {
      throw new Error('blocked');
    }
  };
  assert.equal(readMigratedStorage(broken, 'pera_k', 'stdynt_k'), null);
});

test('parseCsv handles unquoted quotes, negative debits, and invalid vs blank dates', () => {
  const parsed = parseCsv(
    [
      'Date,Category,Amount,Note',
      '2026-12-01,Food,15,12" pizza',
      '2026-12-02,Transport,-45.25,Bus card',
      '12/01/2026,Food,10,Bad slash date',
      ',Food,12,Blank date defaults'
    ].join('\n'),
    { todayStr, defaultCategory: 'Other' }
  );
  assert.equal(parsed.dropped, 1);
  assert.equal(parsed.expenses.length, 3);
  assert.equal(parsed.expenses[0].note, '12" pizza');
  assert.equal(parsed.expenses[1].amount, 45.25);
  assert.equal(parsed.expenses[2].date, todayStr);

  const negIncome = parseCsv('Date,Type,Amount,Note\n2026-12-01,Income,-50,Bad', {
    todayStr,
    defaultCategory: 'Other'
  });
  assert.equal(negIncome.dropped, 1);
  assert.equal(negIncome.income.length, 0);
});

test('App.jsx imports isCash before using it in history filters', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(app, /\bisCash\b[\s\S]*from '\.\/budget\.js'/);
});
