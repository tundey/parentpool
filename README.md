# ParentPool

A shared ledger for a family that supports its parents: what everyone puts in, which allowances are sent, and what is left. Plain HTML, CSS and JavaScript on Firebase, with no build step.

Add `?preview` to the address to look around with a made-up family. No account is needed and nothing is saved.

## Set up Firebase (once)

You need the Firebase CLI (`npm install -g firebase-tools`, then `firebase login`) and the Blaze plan. The project is already named in `.firebaserc`.

1. **Keep a copy of the current database rules.** Firebase console > Firestore Database > Rules. Copy everything into a text file, in case you need to go back.
2. **Publish the new rules:** `firebase deploy --only firestore:rules`. They cover the old app too, so it keeps working. Do this again whenever `firestore.rules` changes. Pushing to GitHub does not publish them.
3. **Publish the email functions:** `cd functions && npm install && cd ..`, then `firebase deploy --only functions`. Answer yes if it asks to turn on Cloud Scheduler, or to delete `helloWorld`, a leftover sample. The Resend key (`RESEND_API_KEY`) is already saved from the old app. If it asks for one, use a key from resend.com.
4. **Try it on your computer before switching:** run `npx serve` in this folder and open the `localhost` address it shows. This is the live app with your real database.
5. **Bring over the data:** Backup > Bring over the old app's data. Check the balance and the number of payments against the old app.
6. **Set how the site is published:** in the GitHub repo, Settings > Pages > Source > **GitHub Actions**. The workflow in `.github/workflows/pages.yml` runs the tests and publishes only the app's own files. Without this the site still works, but open apps do not notice new versions.
7. **Switch over:** merge `version_3` into `main`. Then bring the data over once more, in case payments were added in the old app in the meantime.
8. **Turn on automatic reminders** on the Reminders page.

Once everyone has switched, delete the `sendEmail` function and the `pools` block in `firestore.rules`.

## Testing without sending emails

On the Reminders page, switch off **Send emails**. The app then shows who would have been emailed and sends nothing, and a bar on every page says so to admins until it is switched back on. It applies to every admin and to automatic reminders. Reminders that come due while it is off are skipped, not sent later. The setting is `mailOff` in `admin/settings`. The app and the email functions both check it, so publish the functions for it to cover automatic reminders. The old app does not know about it and still sends.

Everything else is real: payments added while testing are saved, so delete them afterwards.

## Offline and new versions

After one visit the app opens without a connection and shows what was last loaded. Changes need a connection. Logging out removes the saved copy from the device. An app left open checks for a new version when someone returns to it, and every 15 minutes, and offers a reload. The publishing workflow stamps the version, so there is no number to change. If you add or rename a file in the app, update the list in `sw.js`.

## Who can do what

Everyone on the sign-in list can see the pool. Only admins can change anything or send email. The list is in Firestore at `config/settings` and can be edited on the People page. It can be arrays or one line of text. The old app reads arrays only if each item is exactly one email. `firestore.rules` and the email functions both enforce it.

## Files

- `js/calc.js` has every sum and date rule. Months are saved as `2026-12` and days as `2026-12-28`, so neither can shift with a timezone.
- `js/letters.js` has the wording of every email. The app previews them and the functions send them.
- `js/mail.js` is how every email looks. Its logo and wave are `img/mail-logo.png` and `img/mail-wave.png`, and they are attached to each email.
- `js/remind.js` decides when automatic reminders go out and who gets one. Times are Eastern.
- `js/backup.js` reads and checks backup files, including exports from the old app.
- `js/lock.js` locks backups with a password chosen at download (AES-256), the same way as BoundFor. A lost password cannot be recovered. Older files without a password still restore.
- `js/store-firebase.js` talks to Firebase. `js/store-demo.js` is the made-up family.
- `functions/` has the email functions. `functions/shared/` is copied from `js/` by `node functions/sync.mjs`, which runs before each deploy. Do not edit the copies.

## Tests

`node --test tests/*.test.mjs`. The database rules have their own test in `tests/rules.emulator.mjs`, which needs Java. The steps are at the top of that file.
