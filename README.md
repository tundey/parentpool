# ParentPool

A shared ledger for a family that supports its parents: what everyone puts in, which allowances are sent, and what is left. Plain HTML, CSS and JavaScript with no build step.

Version 3 is a rewrite in progress. The screens run on a made-up family (`js/store-demo.js`), and nothing is saved. The Firebase store, the people and backup pages, and the email function's security fix are still to come.

- `js/calc.js` has every sum and date rule. Months are saved as `2026-12` and days as `2026-12-28`, so neither can shift with a timezone.
- `js/app.js` draws the screens.
- Run the tests with `node --test tests/*.test.mjs`.
