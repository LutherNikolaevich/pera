# pera

pera answers one question: how much can I spend today. You give it this month's allowance and a daily number, and it shows what's left after what you've already logged.

<img src="screenshots/today.png" width="260" alt="Today: $12.60 left, from a $20 daily budget and $5 carried over" />

## Get it

[stdynt-czx.vercel.app](https://stdynt-czx.vercel.app). On iPhone, Share then Add to Home Screen. On Android, the menu then Install app. It opens offline after the first visit, and long-pressing the icon gives you Log expense, Accounts and Loans.

pera is built for a phone. Tablets between 640 and 999px get a wider single-column layout, while opening pera in a window 1000px or wider shows a full-screen prompt to open pera on your phone or emulate a phone in your browser's developer tools. Drop under 1000px and the app mounts automatically, then stays open if widened later.

Swipe left or right anywhere in the content area to move between the five money tabs, drag along the floating bottom bar to scrub through tabs and release to jump to one, swipe between months in Categories, and swipe right anywhere in Settings to go back. Swiping an entry right reveals Edit; swiping it left reveals Delete. The row stays open until you tap an action or tap away.

## A day

Daily budget is $20, $5 carried over from yesterday, so $25 for today. Log a $6.50 lunch and a $5.90 jeepney ride and the card says $12.60 left. Tomorrow that $12.60 joins the pool. Carry over is a switch in Settings; turn it off and each day starts fresh instead.

## Beyond today

- Recurring charges: set the billing day once, the charge logs itself when it arrives.
- Loans both ways: partial payments, installment schedules, and a flag when something is late.
- Accounts: bank, e-wallet and cash balances, plus transfers you can back-date.
- Goals: a target and what you've put toward it.

## What it doesn't do

No bank connection, so you add spending yourself or import a CSV. No sync between devices: the data sits in one browser, and JSON export/import is how you move it to a new phone. No account, which also means clearing site data deletes everything, so export first.

Built with React and Vite. The source is in this repo.
