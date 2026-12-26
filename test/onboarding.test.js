import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeBudget } from '../src/budget.js';
import { sanitizeData } from '../src/sanitize.js';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');

const introDialog = () => {
  const start = app.indexOf('ref={introRef}');
  assert.ok(start >= 0, 'onboarding dialog ref={introRef} exists');
  const end = app.indexOf('</dialog>', start);
  assert.ok(end > start, 'onboarding dialog closes');
  return app.slice(start, end);
};

test('onboarding Step 1 explains how a monthly allowance becomes today’s spending number', () => {
  const dialog = introDialog();
  const s1Start = dialog.indexOf('{introStep === 1 && (');
  const s2Start = dialog.indexOf('{introStep === 2 && (');
  assert.ok(s1Start >= 0 && s2Start > s1Start);
  const step1 = dialog.slice(s1Start, s2Start);
  assert.match(step1, /className="intro-lead"[\s\S]*monthly allowance[\s\S]*spend today/i);
  assert.match(step1, /Set my allowance/);
  assert.match(step1, /Install as an app/);
  assert.match(step1, /Set up later/);
});

test('onboarding Step 2 offers an opt-in Carry Over toggle defaulting to off', () => {
  assert.match(app, /const \[introCarryOver, setIntroCarryOver\] = useState\(false\);/);
  const effectStart = app.indexOf('if (!firstRun || introRef.current?.open');
  assert.ok(effectStart >= 0);
  const effectBody = app.slice(effectStart, app.indexOf('}, [firstRun', effectStart));
  assert.match(effectBody, /setIntroCarryOver\(false\);/);

  const dialog = introDialog();
  const s2Start = dialog.indexOf('{introStep === 2 && (');
  const s3Start = dialog.indexOf('{introStep === 3 && introSaved && (');
  assert.ok(s2Start >= 0 && s3Start > s2Start);
  const step2 = dialog.slice(s2Start, s3Start);
  assert.match(step2, /type="checkbox"/);
  assert.match(step2, /name="carryOver"/);
  assert.match(step2, /checked=\{introCarryOver\}/);
  assert.match(step2, /aria-describedby="intro-carry-help"/);
  assert.match(step2, /id="intro-carry-help"[\s\S]*unspent money[\s\S]*overspending/i);
});

test('finishing onboarding commits Carry Over choice and adapts Step 3 copy', () => {
  const fnStart = app.indexOf('const finishIntroSetup = (e) => {');
  assert.ok(fnStart >= 0);
  const fnBody = app.slice(fnStart, app.indexOf('const leaveIntro', fnStart));
  assert.match(fnBody, /commitSettings\(\{[\s\S]*carryOver:\s*introCarryOver[\s\S]*\}\);/);
  assert.match(fnBody, /setSettingsFormKey\(\(k\) => k \+ 1\);/);
  assert.match(fnBody, /setIntroSaved\(\{[\s\S]*carryOver:\s*introCarryOver[\s\S]*\}\);/);

  const dialog = introDialog();
  const s3Start = dialog.indexOf('{introStep === 3 && introSaved && (');
  assert.ok(s3Start >= 0);
  const step3 = dialog.slice(s3Start);
  assert.match(step3, /introSaved\.carryOver\s*\?/);
  assert.match(step3, /Unspent money and overspending will carry over/i);
  assert.match(step3, /Each day starts fresh/i);
});

test('Carry Over choice saved from onboarding controls day-two rollover', () => {
  const opts = {
    todayStr: '2026-11-10',
    currencies: ['$'],
    defaultCategory: 'Food & Drinks',
    defaultSettings: { currency: '$', alertThreshold: 80 }
  };
  const offSettings = sanitizeData(
    {
      settings: {
        currency: '$',
        monthlyBudget: 600,
        dailyBudget: 20,
        dailyRolloverStartDate: '2026-11-09',
        carryOver: false
      }
    },
    opts
  ).settings;
  const onSettings = sanitizeData(
    {
      settings: {
        currency: '$',
        monthlyBudget: 600,
        dailyBudget: 20,
        dailyRolloverStartDate: '2026-11-09',
        carryOver: true
      }
    },
    opts
  ).settings;
  const expenses = [{ amount: 5, date: '2026-11-09' }];

  const offBudget = computeBudget({ settings: offSettings, expenses, income: [], todayStr: '2026-11-10' });
  assert.equal(offBudget.rolloverCarryover, 0);
  assert.equal(offBudget.availableToday, 20);

  const onBudget = computeBudget({ settings: onSettings, expenses, income: [], todayStr: '2026-11-10' });
  assert.equal(onBudget.rolloverCarryover, 15);
  assert.equal(onBudget.availableToday, 35);
});

test('onboarding Step 3 hides the background Daylight Well while previewing', () => {
  assert.match(app, /const \[introOpen, setIntroOpen\] = useState\(false\);/);
  assert.match(app, /const introPreviewOpen = introOpen && introStep === 3 && Boolean\(introSaved\);/);

  const effectStart = app.indexOf('if (!firstRun || introRef.current?.open');
  const effectBody = app.slice(effectStart, app.indexOf('}, [firstRun', effectStart));
  assert.match(effectBody, /setIntroOpen\(true\);/);

  const skipStart = app.indexOf('const skipIntro = () => {');
  const skipBody = app.slice(skipStart, app.indexOf('const introZero', skipStart));
  assert.match(skipBody, /setIntroOpen\(false\);/);

  const leaveStart = app.indexOf('const leaveIntro = (logFirst) => {');
  const leaveBody = app.slice(leaveStart, app.indexOf('const BACKUP_MAX_BYTES', leaveStart));
  assert.match(leaveBody, /setIntroOpen\(false\);/);

  assert.match(introDialog(), /onClose=\{\(\) => setIntroOpen\(false\)\}/);
  assert.match(app, /className="card day-card" aria-labelledby=\{introPreviewOpen \? undefined : 'today-label'\}/);
  assert.match(app, /\{!introPreviewOpen && \(\s*<div className=\{`well /);
});
