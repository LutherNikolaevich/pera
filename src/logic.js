import { foldDelta } from './budget.js';
import { parseEntryClock } from './sanitize.js';

export const round2 = (n) => Math.round(n * 100) / 100;

export const has = (v) => v !== undefined && v !== null;

export const moneyFitKey = (full, width) => `${String(full || '').replace(/\d/g, '0')}|${Math.round(Number(width) || 0)}`;

export const nextMoneyFit = (prev, { key, tier, scrollWidth, clientWidth, maxTiers = 3 }) => {
  if (!(clientWidth > 0) || tier >= maxTiers) return prev;
  if (scrollWidth <= clientWidth + 0.5) return prev;
  const nextTier = Math.min(maxTiers, tier + 1);
  if (prev.key === key && prev.tier >= nextTier) return prev;
  return { key, tier: nextTier };
};

export const byWhen = (a, b) =>
  (b.date || '').localeCompare(a.date || '') ||
  (parseEntryClock(b) || '').localeCompare(parseEntryClock(a) || '') ||
  (Number(b.id) || 0) - (Number(a.id) || 0);

export const buildSheetMemory = (list, { kind = 'expense', categories = [] } = {}) => {
  const newestFirst = list.filter((e) => !e.subId && !e.debtId).sort(byWhen);
  const recent = [];
  const recentKeys = new Set();
  const notes = [];
  const noteCategory = new Map();
  for (const e of newestFirst) {
    const note = (e.note || '').trim();
    const key = `${note.toLowerCase()}|${e.category || ''}`;
    const usable = kind === 'income' || categories.some((c) => c.name === e.category);
    if (recent.length < 4 && usable && !recentKeys.has(key)) {
      recentKeys.add(key);
      recent.push(e);
    }
    if (note && !noteCategory.has(note.toLowerCase())) {
      noteCategory.set(note.toLowerCase(), e.category);
      if (notes.length < 50) notes.push(note);
    }
  }
  return { recent, notes, noteCategory };
};

export const withAccount = (x, accountId) => {
  const { accountId: _old, ...rest } = x;
  return has(accountId) ? { ...rest, accountId } : rest;
};

export const dropAccount = (d, accountId) => {
  const strip = (x) => (x.accountId === accountId ? withAccount(x, null) : x);
  return {
    ...d,
    accounts: d.accounts.filter((a) => a.id !== accountId),
    transfers: d.transfers.filter((t) => t.fromId !== accountId && t.toId !== accountId),
    expenses: d.expenses.map(strip),
    income: d.income.map(strip),
    subscriptions: d.subscriptions.map(strip),
    goals: d.goals.map((g) => ({ ...g, contributions: g.contributions.map(strip) })),
    debts: d.debts.map((debt) => {
      const payments = Array.isArray(debt.payments) ? debt.payments : [];
      const touched = debt.accountId === accountId || payments.some((p) => p.accountId === accountId);
      return touched ? { ...strip(debt), payments: payments.map(strip) } : debt;
    })
  };
};

export const accountLinks = (d, accountId) => {
  const ids = (rows) => new Set(rows.filter((x) => x.accountId === accountId).map((x) => x.id));
  const payments = d.debts.flatMap((debt) => (Array.isArray(debt.payments) ? debt.payments : []));
  return {
    expenses: ids(d.expenses),
    income: ids(d.income),
    subscriptions: ids(d.subscriptions),
    contributions: ids(d.goals.flatMap((g) => g.contributions)),
    debts: ids(d.debts),
    payments: ids(payments),
    transfers: d.transfers.filter((t) => t.fromId === accountId || t.toId === accountId)
  };
};

export const restoreAccount = (d, account, index, links) => {
  if (d.accounts.some((a) => a.id === account.id)) return d;
  const accounts = [...d.accounts];
  accounts.splice(Math.max(0, Math.min(index, accounts.length)), 0, account);
  const relink = (set) => (x) => (set.has(x.id) && !has(x.accountId) ? { ...x, accountId: account.id } : x);
  const known = (id) => id === null || accounts.some((a) => a.id === id);
  const back = links.transfers.filter(
    (t) => known(t.fromId) && known(t.toId) && !d.transfers.some((x) => x.id === t.id)
  );
  return {
    ...d,
    accounts,
    transfers: [...d.transfers, ...back],
    expenses: d.expenses.map(relink(links.expenses)),
    income: d.income.map(relink(links.income)),
    subscriptions: d.subscriptions.map(relink(links.subscriptions)),
    goals: d.goals.map((g) => ({ ...g, contributions: g.contributions.map(relink(links.contributions)) })),
    debts: d.debts.map((debt) => {
      const payments = Array.isArray(debt.payments) ? debt.payments : [];
      const touched = links.debts.has(debt.id) || payments.some((p) => links.payments.has(p.id));
      return touched ? { ...relink(links.debts)(debt), payments: payments.map(relink(links.payments)) } : debt;
    })
  };
};

export const applyEntryChange = (d, kind, before, after, todayStr, index = 0) => {
  const key = kind === 'income' ? 'income' : 'expenses';
  let list = d[key];
  if (before && after) {
    list = list.map((x) => (x.id === before.id ? after : x));
  } else if (after) {
    if (list.some((x) => x.id === after.id)) return d;
    list = [...list];
    list.splice(Math.max(0, Math.min(index, list.length)), 0, after);
  } else if (before) {
    list = list.filter((x) => x.id !== before.id);
  }
  const delta = foldDelta(d.settings, todayStr, after, kind, d.accounts) - foldDelta(d.settings, todayStr, before, kind, d.accounts);
  return {
    ...d,
    [key]: list,
    settings: delta
      ? { ...d.settings, rolloverBase: round2((Number(d.settings.rolloverBase) || 0) + delta) }
      : d.settings
  };
};

export const syncDebtFromEntry = (d, entry) => {
  if (!has(entry.debtId)) return d;
  const sync = (x) => withAccount({ ...x, amount: entry.amount, date: entry.date }, entry.accountId);
  return {
    ...d,
    debts: d.debts.map((debt) => {
      if (debt.id !== entry.debtId) return debt;
      if (!has(entry.payId)) return sync(debt);
      return { ...debt, payments: (debt.payments || []).map((p) => (p.id === entry.payId ? sync(p) : p)) };
    })
  };
};

export const readMigratedStorage = (storage, nextKey, legacyKey) => {
  try {
    const current = storage.getItem(nextKey);
    if (current !== null) return current;
    const legacy = storage.getItem(legacyKey);
    if (legacy !== null) {
      try {
        storage.setItem(nextKey, legacy);
      } catch {
      }
      return legacy;
    }
    return null;
  } catch {
    return null;
  }
};

const vtState = new WeakMap();

export const runViewTransition = (
  kind,
  commit,
  { doc = typeof document === 'undefined' ? null : document, flush = (fn) => fn() } = {}
) => {
  if (!doc || !doc.startViewTransition) {
    commit();
    return Promise.resolve();
  }
  const root = doc.documentElement;
  const state = vtState.get(root) || { seq: 0, active: 0, base: undefined };
  if (state.active === 0) state.base = root.dataset.vt;
  const id = ++state.seq;
  state.active += 1;
  vtState.set(root, state);
  root.dataset.vt = kind;
  const cleanup = () => {
    state.active = Math.max(0, state.active - 1);
    if (state.active === 0) vtState.delete(root);
    if (state.seq !== id) return;
    if (state.base) root.dataset.vt = state.base;
    else delete root.dataset.vt;
  };
  try {
    const transition = doc.startViewTransition(() => flush(commit));
    transition.ready?.catch(() => {});
    transition.updateCallbackDone?.catch(() => {});
    return transition.finished.catch(() => {}).then(cleanup);
  } catch {
    cleanup();
    commit();
    return Promise.resolve();
  }
};
