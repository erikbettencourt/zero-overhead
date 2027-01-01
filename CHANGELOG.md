# What's new

Each version's changes, newest first. The app checks this repo's version every night and shows **Update available** in the header when there's a newer one. To update, bring the latest changes into your copy of the code on GitHub; Cloudflare deploys them as usual.

## 0.2.12

- **A January tax payment counts toward last year.** Recording one from the new year's Taxes page now puts it under last year's Q4, with the amount still due, and takes you to last year's page to see it. The same goes for one you made in December. The payment keeps its own date. To count it toward another quarter, pick one under For.

## 0.2.11

- **New entries open in a form.** Add entry and N open a New entry form over the day, so a half-typed row never sits in the list. Enter saves from anywhere in it, Shift+Enter starts a new line in Notes, and Esc or Cancel leaves nothing behind. Entries you already have still edit right in the line, and a note with more than one line now keeps its line breaks there.
- **One Add entry button.** It's solid now, at the bottom of the day. Clicking it, or any other button, while a line is open saves the line first and still does what you clicked.
- **Delete and Backspace no longer delete.** Nothing gets removed by accident from the keyboard. Delete is in each line's menu, and still asks first. Enter in another form, or on Keep it, no longer confirms that question. To dismiss a suggestion, select it and press S.
- **Shortcuts you can put away.** Close the keyboard shortcuts under the day with the X, and press ? or the small keyboard icon to bring them back. This device remembers.
- **Empty days say 0h.** In the week at the top of the Day view, a day with nothing logged shows 0h instead of a blank.
- **Suggestions stop after two weeks.** Anything you haven't logged in the last two weeks is no longer suggested. After a break longer than that, there are no suggestions until you log time again.

## 0.2.10

- **The main button is always on the right.** Reconnect on a bank, Connect a bank on an empty Transactions page, and Delete when you remove an entry now sit to the right of the button beside them, like the rest of the app.

## 0.2.9

- **Suggestions use your usual time.** A suggestion's hours now come from the last five days you logged that same thing. If one time shows up on most of them, it's used exactly, so a 20 minute stand-up is suggested at 20 minutes. Otherwise it's the middle one, rounded to 5 minutes under an hour and 15 minutes above.
- **A repeat's own time, not the whole task's.** When a suggestion has a note, like Standup, only entries with that note count toward its time, so a long review logged on the same task no longer stretches it. Two repeats on one task, like a stand-up and a research block, now show as two suggestions, each with its own time. Logging or dismissing one leaves the other.
- **Clicking away saves.** On the Day view, clicking outside an open row saves it and closes it. Clicking another entry saves the open one and opens the one you clicked. A new row with nothing typed in it just closes.
- **Quieter editing.** The open row no longer shows the Enter, Esc and arrow key hints. They're all in the keyboard shortcuts line under the list, which now also says that up and down in Hours add or take off 30 minutes.
- **No Track time button.** Add entry on the Day view does the same job. On the Week view, the grid's last row picks a new project or task, and the keyboard goes straight to its first open day. Empty days in any row already take hours when you click them.

## 0.2.8

- **Faster time entry on the Day view.** Click an entry, or select it and press Tab, to change its task, description and hours right in the line. Enter saves and Esc puts it back. To change the project or day, use the line's menu, which opens the full form.
- **Keyboard all the way.** Left and right change days, up and down move between entries, N adds a row at the bottom, and Delete asks first, inline. In Hours, up and down add or take off 30 minutes; anything you type is kept exactly.
- **Suggestions.** Under "Suggestions", the Day view offers the project and task you log on at least half of your last 10 logged days, with recent days counting more and days off left out. Each comes with your typical time, in a dashed box so it reads as not logged yet, with small filled Add and Dismiss buttons. Logging on the same weekday helps a little, nothing already logged that day is offered, and fewer show once the day is close to your usual total. Nothing shows when nothing clears the bar. Add makes it a real entry, Dismiss hides it for that day, and Add all and Dismiss all do the same for every suggestion at once. Five a day at most (when more qualify, the ones you log on the most days win), and they never count toward a total until added. Days of the week you don't log time on, like Saturdays, get no suggestions.
- **A clearer header.** The title is Timesheet in both views, with hours then money underneath: 6h today, 33h 14m this week, $4,985 billable. Track time is a solid button on both.
- **Hours read 2h 30m** across the Day and Week views, and days with nothing tracked stay blank instead of 0:00.

## 0.2.7

- **Fix: Download PDF works.** In 0.2.6 the app's security settings stopped the PDF from being made ("Couldn't make the PDF"). They now allow the PDF library's layout engine (WebAssembly) to run, and nothing else.

## 0.2.6

- **Download PDF on invoices.** One click saves the invoice, with its hours report, as a PDF named "Invoice 1042 Acme Co.pdf". No print dialog, and no date, time or page title from the browser at the top of each page. Page numbers stay at the bottom. It replaces Print or save PDF.

## 0.2.5

- **A smaller logo on invoices.** It now fits within about 2¼ inches wide and ⅜ inch tall, so a wide wordmark no longer dominates the page.

## 0.2.4

- **The next tax payment shows what to pay.** On Taxes, the Due next row now matches the amount at the top: the quarter's share, plus any shortfall from earlier quarters, less any overpayment. The share itself shows underneath.
- **Short says which.** A quarter where only one payment fell short says "Federal short" or, for example, "CO short".
- The note under the table explains overpaying as well as underpaying.

## 0.2.3

- **Spending is now Transactions.** The page holds every bank and card transaction, money in and out, so it's named for that. Its address stays `#/spending`, so bookmarks still work. Settings › Spending rules is now Transaction rules.
- **A tidier header.** Sync now sits beside when it last synced (with the time), and one **Import** menu holds Bank statement and From QuickBooks, all on the right.
- **Filter by Income.** The category filter has Income, so Business › Income shows the business money that came in.
- **Better rule suggestions for bank transfers.** The wand now suggests just the company for ACH payments ("Acme Co", not "Acme Co DES:Bill"), so a rule keeps matching when the payer changes their note. If you made a rule from one before, check it in Settings › Transaction rules.
- A rule's match count now opens Transactions through your local date, not the server's.

## 0.2.2

- **Restoring a backup keeps your transfers.** Before, a restore turned every transaction and rule marked Transfer into Personal.
- **Restores check the backup fits.** Backups now record their database version, and a restore stops before changing anything if the backup is from a newer version than the app. Backup files with unexpected column names are refused.
- **Taxes use your date, not the server's.** In the evening the server's clock (UTC) is already on tomorrow, which could move a payment due date or the year a little early.
- **For contributors:** every pull request is now type-checked, built and tested (CI), packages are updated monthly by pull request, and [SECURITY.md](SECURITY.md) says how to report a security problem privately.

## 0.2.1

- **Docs.** A step-by-step [setup guide](docs/setup.md) with the Deploy to Cloudflare button, [bank and card transactions](docs/bank.md) with or without Plaid, [staying up to date](docs/updating.md), [tax figures](docs/tax-figures.md), and [CONTRIBUTING.md](CONTRIBUTING.md).
- **Settings › App version.** Your version and update check now have their own tab, apart from your data.
- **Update from upstream workflow** for your copy: checks daily for a new version and opens a pull request. Turn it on with one setting; see [Stay up to date](docs/updating.md). If your copy was made before this version, copy `.github/workflows/update-from-upstream.yml` over by hand once.

## 0.2.0

- **Update available notice.** Settings › Data shows your version and whether a newer one is out (checked nightly, or with Check now), and the header says so when there is.
- **Tax figures reminder.** Each November and February a GitHub workflow opens an issue listing the federal or state tax figures the coming year still needs, so they're added from the official sources and checked by a person.

## 0.1.0

First public version.

- Time tracking by client, project and task, with Harvest import.
- Reports and invoices, with the hours report on page 2.
- Spending from your bank (Plaid) or imported statements (CSV), sorted business or personal, with rules, business-only accounts and transfers.
- Invoices paid by matching their deposits, including one deposit for several invoices.
- Quarterly federal and state tax estimates for every state, and a year-end summary for your accountant (PDF and CSV).
- Nightly backups to R2, and a QuickBooks Self-Employed import.
