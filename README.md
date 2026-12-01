# Acacia People Hub — setup

Two files run the whole thing:

- **Code.gs** → Apps Script inside the HR Google Sheet (the database + API)
- **index.html** → the portal on GitHub Pages (self-contained, no CDN)

## 1. Backend (Google Sheet)

1. Create a blank Google Sheet, e.g. **Acacia HR**. Share it with HR only.
2. **Extensions → Apps Script.** Delete the sample code and paste all of `Code.gs`. Save.
3. **Project Settings (gear) → Time zone → (GMT+08:00) Manila.**
4. Reload the Sheet. A **HR System** menu appears. Run **Set up / repair tabs** and authorize. All tabs, headers, dropdowns, 2026–2027 holidays, PH tax table, leave types, review criteria and a starter course catalog are created.
5. Optional test drive: **HR System → Load demo data**, then log in as `DEMO-001` / `People2026` (Admin) or `DEMO-005` / `People2026` (merchandiser). Run **Remove demo data** before go-live.

## 2. Deploy the API

1. In Apps Script: **Deploy → New deployment → Web app.**
   Execute as: **Me** · Who has access: **Anyone**. Copy the URL ending in `/exec`.
2. After any later edit to Code.gs: **Deploy → Manage deployments → Edit → Version: New version → Deploy.** The URL stays the same.

"Anyone" only means the URL is reachable. Every call except login needs a session token from a valid Employee ID + password.

## 3. Front end (GitHub Pages)

1. Open `index.html`, paste the `/exec` URL into `const API_URL = '';` near the top of the script.
2. Commit it to a repo as `index.html`. **Settings → Pages → Deploy from branch → main / root.**
3. Hard refresh after each update (Safari: ⌘⌥R).

## 4. Load real data

| Tab | What goes in |
|---|---|
| **Employees** | One row per person. EmpID with letters (e.g. `AHB-0001`). PortalRole: Employee / Training / HR / Admin / Disabled. WorkDays & shift only if different from Settings. |
| **History** | The single source for position, level, department, store and pay. Level is one of: Executive, Manager, Lead, Senior, Associate / Coordinator, Roving Merchandiser, Merchandiser. One **Hire** row per person, then a **new row** for every promotion, transfer or raise. Never edit old rows; that's the tenure record. PayType Monthly or Daily. Allowance = per month (Monthly) or per day worked (Daily). |
| **LeaveAdjustments** | Opening balances from before go-live, dated on the `LeaveGoLive` setting (default 2026-01-01). Also manual corrections (+/−). |
| **Settings** | Check `DaysPerYear` (313 for 6-day weeks, 261 for 5-day), `WorkDays`, shift times, `ContributionTiming`. Paste the Drive folder ID into `DriveRootFolderId`. |
| **Holidays** | Add Davao local holidays and the 2027 Eid'l dates once proclaimed. |
| **PayAdjustments** | Incentives, cash advances, loan amortization. One-time: fill `From` with a date in the cutoff. Recurring: fill `From` and `To`. |

Then:

- **HR System → Set an employee’s password…** for yourself (PortalRole = Admin). The Employee ID is the username. Passwords: 8+ characters, at least one letter and one number, no spaces, can’t contain the Employee ID.
- Everyone else: Portal → Team → People → person → **Issue password**. The portal shows a one-time temporary password; they choose their own on first login.
- **HR System → Create missing Drive folders** makes `EmpID — Last, First` with Onboarding / Memos / Contracts / Offboarding / _HR Only. Employees download through the portal (no Google account needed). Folders starting with `_` are hidden from them.

## Daily backup

In the Sheet: **HR System → Turn on daily backup (keeps 30 days)**. Every night around 2 AM a full copy of the Sheet goes to a “People Hub backups” folder next to it; copies older than 30 days are deleted. **Back up now** makes an extra copy any time. The Team dashboard shows the last backup. To restore, open a backup copy and copy the tabs you need back.

## Everyday data entry (no Sheet editing needed)

- **Employees update their own** contact details, emergency contact, government IDs and bank from Profile → Edit, and upload a headshot.
- **HR** adds new hires (Team → People → Add employee), edits employment details, and records promotions, transfers and raises (person → Record a change).
- Every change lands in the **ChangeLog** tab: who, what, before and after.

## Reports

Team → Reports downloads Excel files: directory, headcount, role and pay history, leave balances, leave requests, attendance summary, training status, reviews, and the change log. Numbers stay numbers, IDs and phone numbers stay text, so nothing turns into scientific notation.

## Who sees what

Portal access is set by **PortalRole** in Employees, not by job level. An Associate-level HR staffer still needs PortalRole = HR.


| Role | Sees |
|---|---|
| Employee | Own leave, payslips (final runs only), attendance, training, reviews, documents, role & pay history |
| Training | + directory (no pay), dashboard, assign/update training |
| HR | + leave approvals, attendance upload, payroll drafts, reviews, password resets, documents |
| Admin | + finalize/reopen payroll, reset HR/Admin passwords |

## Payroll, semi-monthly

Computed per cutoff from History rates, uploaded attendance, approved leave, Holidays and PayAdjustments:

- Basic, absences, late/undertime, OT (×1.25), regular holiday (200% worked / paid unworked for daily), special day (130%), rest day (130%)
- SSS 5%/10% on MSC ₱5,000–₱35,000 + EC · PhilHealth 5% split, ₱10k–₱100k · Pag-IBIG 2% capped at ₱10k · BIR semi-monthly table (TRAIN 2023+)
- All rates live in Settings / TaxTable, so a new circular is a cell edit, not a code change.
- 13th month run: uses finalized payslips where they exist and estimates the rest from History (flagged).

Not handled: night differential, OT on rest days/holidays beyond the base premium, year-end tax annualization, final pay. Allowances are treated as non-taxable de minimis.

Workflow: upload attendance → clear leave approvals → enter OT hours and PayAdjustments → **Compute draft** → review warnings → Admin **Finalize** (employees see payslips) → **Export CSV** for the bank/Accounting.

## Attendance CSV

Either layout works; headers are matched by name:

- One row per day: `EmpID, Date, TimeIn, TimeOut` (+ `OTHours`, `Remarks`)
- Raw biometric punches: `EmpID` (or AC-No / User ID) + `DateTime` / `Check Time`. First punch = in, last = out.

Dates as YYYY-MM-DD or MM/DD/YYYY. Re-uploading a day replaces it but keeps OT already entered. Rejected lines are listed after import.

## Rules for the Sheet

- Don't rename headers. Adding columns anywhere is fine.
- No formulas inside the data tabs. Build analysis on separate tabs.
- Blank ≠ zero: leave a cell empty when the value is unknown.
