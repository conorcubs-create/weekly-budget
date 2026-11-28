# Weekly Budget

A blank, offline-first budget planner for GitHub Pages. The public files contain the application and its icons. They contain no budget records, accounts, analytics, or server credentials.

## Publish on GitHub Pages

1. Extract the ZIP. Use a new GitHub repository so old files and commit history cannot carry over. Initialize it with a README to create the `main` branch, then replace that README with this one if desired.
2. Open the repository and choose **Add file → Upload files**. Upload the extracted files to the root of `main`. The root should contain `index.html`, `style.css`, `app.js`, `budget.js`, `manifest.webmanifest`, `sw.js`, `icon-192.png`, `icon-512.png`, and `.nojekyll`. This README is optional. If the upload picker hides `.nojekyll`, use **Add file → Create new file** with that exact filename, or include it using Git.
3. Commit the files. Under **Settings → Pages**, select **Deploy from a branch**, select `main` and `/(root)`, then click **Save**. Open the published HTTPS URL from that page once deployment completes.
4. Open the app while connected and wait for **Ready for offline use**. Use your browser's install or add-to-home-screen menu if offered. Once cached, try reopening the same URL offline.

See [GitHub’s Pages publishing instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

## Use the app

- Create a passphrase of at least 12 characters. Use **Planner** for calendar-month totals and to see a selected week's expenses and bills. Choose another week or add an expense from the same screen. Weeks run Monday through Sunday and may include days from adjacent months. The monthly totals include only dates within that month.
- Select the **Income** box in **Month overview** to add, edit or remove a paycheck. Its date determines the week and month it contributes to. Individual paychecks appear in the income editor and in History. The planner shows the income totals.
- Add weekly, biweekly, monthly or annual bills. Short months use their final day when the original due day is missing. Mark a bill paid in its due week. The payment is logged on its scheduled date, and the planned amount is counted once.
- Add a savings target and date each contribution. History lists entries, paid bills and savings contributions. Removing a recurring schedule or savings goal preserves previous payments or contributions. Removing an individual record also removes it from history.
- **Available to save** shows what is left in the selected week or calendar month after planned expenses, bills and recorded savings. If expenses and savings exceed income, the summary shows a **Planned shortfall**. Record contributions in **Savings goals** as you make them.
- Use **Backups → Download encrypted backup**. On another browser or device, choose **Restore encrypted backup** and enter the passphrase used for the file. Successful restore replaces the existing local budget after confirmation. Use the backup's passphrase for later unlocks.
- Keep backups off GitHub, including out of issues, releases and repository history. The app reads the chosen file locally. It supports its own encrypted version 1 backups. If your older app produced a different file format, use the old app to read it and enter the records here manually.

## Privacy and limits

The vault and downloads use AES-256-GCM with a fresh IV for every save. The app derives the key from your passphrase with PBKDF2-SHA-256, a random salt and 600,000 iterations. Private records stay in the current browser profile unless you download a backup. The app shell is downloaded from GitHub Pages. There is no account, sync, bank connection or passphrase recovery. The unlocked budget is readable on screen until you lock or close it. Use only a site you control and trust, because its code runs when you unlock the budget. A repository update can change that code.

Use HTTPS or localhost and a current browser with Web Crypto, Web Locks, service workers and site storage. Opening the ZIP or HTML file directly cannot enable the full app. Data is scoped to the site URL and browser profile. Browser data clearing, private browsing, storage eviction or changing the site URL can make the vault unavailable. Export backups before changing URLs or browsers. The app supports USD, with a 4 MiB encrypted backup limit and any lower limits imposed by the browser. History is a record list and can change if you remove entries or restore an older backup.

When updating the published source, change the cache version in `sw.js` whenever precached files change. Close all open tabs for the app and reopen it to let a waiting service worker activate.
