# Acacia People Hub — setup

Two files run the whole thing:

- **Code.gs** → Apps Script inside the HR Google Sheet (the database + API)
- **index.html** → the portal on GitHub Pages (self-contained, no CDN)
- **manifest.webmanifest, sw.js, icon-\*.png, apple-touch-icon.png** → lets people add the portal to their phone's home screen

## 1. Backend (Google Sheet)

1. Create a blank Google Sheet, e.g. **Acacia HR**. Share it with HR only.
2. **Extensions → Apps Script.** Delete the sample code and paste all of `Code.gs`. Save.
3. **Project Settings (gear) → Time zone → (GMT+08:00) Manila.**
4. Reload the Sheet. A **HR System** menu appears. Run **Set up / repair tabs** and authorize. All tabs, headers, dropdowns, 2026–2027 holidays, PH tax table, leave types, evaluation criteria and a starter course catalog are created.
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
4. **Phones:** iPhone → open the link in Safari → Share → **Add to Home Screen**. Android → Chrome → ⋮ → **Add to Home screen** (or the **Install app** button on Home/Profile). It opens full screen like an app.

## 4. Load real data

| Tab | What goes in |
|---|---|
| **Employees** | One row per person. EmpID with letters (e.g. `AHB-0001`). PortalRole: Employee / Training / Associate / Manager / Admin / Disabled. WorkDays & shift only if different from Settings. |
| **History** | The single source for position, level, department, store and pay. Level is one of: Executive, Manager, Lead, Senior, Associate / Coordinator, Roving Merchandiser, Merchandiser. One **Hire** row per person, then a **new row** for every promotion, transfer or raise. Never edit old rows; that's the tenure record. PayType Monthly or Daily. Allowance = per month (Monthly) or per day worked (Daily). |
| **LeaveAdjustments** | Opening balances from before go-live, dated on the `LeaveGoLive` setting (default 2026-01-01). Also manual corrections (+/−). |
| **Settings** | Check `DaysPerYear` (313 for 6-day weeks, 261 for 5-day), `WorkDays`, shift times, `ContributionTiming`. Paste the Drive folder ID into `DriveRootFolderId`. |
| **Holidays** | Add Davao local holidays and the 2027 Eid'l dates once proclaimed. |
| **PayAdjustments** | Incentives, cash advances, loan amortization. One-time: fill `From` with a date in the cutoff. Recurring: fill `From` and `To`. |

Then:

- **HR System → Set an employee’s password…** for yourself (PortalRole = Admin). The Employee ID is the username. Passwords: 8+ characters, at least one letter and one number, no spaces, can’t contain the Employee ID.
- Everyone else: Portal → Team → People → person → **Issue password**. The portal shows a one-time temporary password; they choose their own on first login.
- **HR System → Create missing Drive folders** makes `EmpID — Last, First` with Onboarding / Memos / Contracts / Offboarding / _HR Only. Employees download through the portal (no Google account needed). Folders starting with `_` are hidden from them.

## Home and the To-do drawer

Everyone lands on the same **Home**: their leave balances and latest pay, anything waiting on them, **Coming up** (the next 30 days) and their pending requests. Employees' Coming up shows the company calendar and their own approved leave. HR, trainers and managers also see what HR tracks there (birthdays, anniversaries, regularizations, expiries and so on), with a filter per area.

Everyone has a **To-do** handle on the right edge of every page (the number is also on the Home badge). It opens a drawer listing what's waiting on that person: a medical certificate to upload, an evaluation to fill in, acknowledge or give feedback on, team leave to approve, onboarding tasks. HR, trainers and managers also get a big To-do bar on Home, and their drawer adds the pulse (headcount, stores staffed, leave to approve, regularizations, records) and everything that needs someone, ranked **Do today / This week / When you can**. Each item has a button that goes straight to the fix, and items clear themselves once the data is fixed. Old `#/team` links open Home with the drawer open.

It flags: leave waiting for approval (urgent if it starts within 2 days or was filed 3+ days ago) · people over or nearly out of leave (`LeaveLowDays`) · stores with no merchandiser, stores short today, short days this week, approved leave that leaves a store uncovered · merchandisers with no store or no coordinator · payroll not computed near cutoff, drafts not finalized, attendance not uploaded · 13th month (December) · remittance/1601-C reminder (`RemittanceDueDay`) · missing government IDs · regularizations and probation evaluations due · draft or unacknowledged evaluations · overdue onboarding tasks · expired/expiring records · cases ready for decision or missing an NTE · stale applicants and hires with no employee record · overdue training · people who can't log in yet.

**Coming up** shows the next 30 days: holidays you observe (and the ones you stay open on), birthdays, anniversaries, regularizations, evaluation due dates, contract and record expiries, starts and last days, approved leave, hearings, training due dates. **Calendars from any Google account:** in that account open Google Calendar → the calendar's **Settings and sharing → Share with specific people → add the email that owns the HR Sheet → See all event details**. Then copy **Integrate calendar → Calendar ID** into Settings → `CalendarId`. Several calendars: separate the IDs with commas. If one can't be opened, the To-do drawer says which.

## Agency merchandisers

Store merchandisers are hired and paid by the agency, so they live in their own **Merchandisers** tab, never in Employees or History. One row each: MerchID, name, Agency, **StoreCode** (their home store), **CoordinatorID**, Mobile, Birthdate, StartDate, EndDate, WorkDays, Notes. Add or edit them from People → **Add merchandiser** (or type rows in the tab). Set EndDate when they leave.

They show up in Stores coverage, in their coordinator's My team, and in People under the **Agency merchandisers** filter. They're left out of payroll, government reports, 13th month, leave balances, staff headcount and staff to-dos. Their coordinator logs days off as **Day off / absent** so store gaps show. A store's RequiredMerchandisers is how many it should have; set it to 2 or more where a store runs several. Extra or relief assignments still go in the Roster tab with their MerchID.

## Merchandisers on staff (records only)

Merchandisers and roving merchandisers on Acacia's own payroll **don't log in** (Settings → `NoLoginLevels`; write `None` to let everyone log in). HR keeps their records, and their coordinator monitors them from **My team**. So:

- Set each merchandiser's **Supervisor** to their Sales Coordinator. That's what puts them under the coordinator.
- When a merchandiser calls or texts in for leave, the coordinator opens **My team → the person → Leave → Log leave**. It's saved as approved with the coordinator's name on it. HR can do the same from Team → People → person → Leave. Either can cancel it if it was logged wrong.
- Their government IDs, contact details and photos are entered by HR on their profile.
- No passwords, no emails, no "can't log in yet" flags. Onboarding skips the portal tasks (password, headshot, fill in your details) and gives the employee's own tasks to HR.

## Employee requests

Employees ask HR for a **certificate of employment, payslip copy, BIR 2316, company ID replacement** or anything else from My profile → Requests. HR works them under Approvals → Requests: **Mark done** (with an optional note and a link to the file) or **Can't do** (with a reason); the employee is emailed either way. A certificate of employment has **Print certificate**, which fills in the name, position, department, hire date (and last day, if separated), the purpose they gave, and you as the signatory. Requests waiting show in the To-do drawer, urgent after 3 days. They live in the **Requests** tab.

## 201 files

The **RequiredDocs** tab lists the documents everyone should have on file: one row per document, with **AppliesTo** = All, or levels, departments or positions separated by commas (for example, Health card for Merchandiser, Roving Merchandiser). It starts with a list to edit. A person's Records tab shows their 201 file: each required document (on file, expired or missing, with Add or Renew) plus their TIN, SSS, PhilHealth and Pag-IBIG numbers, and a percent complete. People → Records lists everyone whose file is incomplete, and the To-do drawer counts them.

## Surveys

Build the questions in Google Forms as usual, then add the survey under Reports → Surveys with the Form's **edit link** (the address bar while editing, with /forms/d/…/edit), the dates, and who answers (All, or departments or levels). Employees answer in the hub (Home and the To-do drawer remind them), and their answers go straight into the Form's responses and its linked sheet, so your existing analysis keeps working. The hub only records who answered, never what they answered.

- The Form must belong to, or be shared for editing with, the Google account that owns the HR Sheet. The first Set up / repair tabs after this update asks for permission to use Google Forms.
- In the Form's settings, turn **off** "Collect email addresses" and "Limit to 1 response": every answer is sent from the Sheet owner's account, and the hub already stops anyone answering twice.
- Questions the hub shows: multiple choice, checkboxes, dropdown, linear scale, short and long answer, date, multiple-choice grid, and section titles. Anything else gets an "Open the Form" link.

## Extending probation

On a new hire probation evaluation, the recommendation **Extend probation** asks for the follow-up date: a month at a time, never past 6 months from the hire date. Once the evaluation is finished, Open evaluations and the To-do drawer bring the person back on that date so HR opens the follow-up evaluation.

## Closing the loop

Every open item can be finished, reopened, cancelled or deleted. Deleting is for entries made by mistake; each deletion is written to the ChangeLog tab.

| Item | Finish | Reopen | Cancel | Delete | Reminder |
|---|---|---|---|---|---|
| Leave request | Approve / reject (or approve some days) | HR or supervisor reopens a rejected or cancelled one | Employee (pending), HR or supervisor (pending or approved, or Back early) | Manager, unless it's in a finalized payroll | To-do drawer (waiting, stuck with a supervisor), email to supervisor |
| Medical certificate | Uploaded, Received or Waived | Undo | Waive | — | Employee's drawer and Home, HR drawer |
| Absence / undertime | Deducted in payroll | — | Remove until that payroll is final | Remove | — |
| Evaluation | Finish → release → employee acknowledges | Edit until acknowledged | — | HR (not started or draft), Manager (any) | Evaluator's drawer and email, HR drawer (to open, draft, not released, not acknowledged) |
| Peer feedback request | Submitted or declined; closes on release | — | Withdraw | Goes with the evaluation | Reviewer's drawer and email, HR drawer after a week |
| Evaluation period | Closes on its date | Reopen | Lock | Admin | Drawer before it closes |
| Assigned course | Completed | Set back to Assigned | Waived | Remove (Training → Courses or person) | HR drawer when overdue |
| Onboarding / offboarding task | Done or N/A | Reopen | Cancel open tasks (whole checklist) | HR | Owner's drawer, HR drawer when overdue |
| Record (clearance, medical, contract) | Renew (new expiry) | Edit | — | Delete | HR drawer (expired, expiring) |
| Case | Decide, then Close | Edit the stage | — | Manager | HR drawer (no NTE, ready to decide) |
| Opening / applicant | Filled / Hired | Change status or stage | Cancelled / Rejected / Withdrawn | HR (not an opening with applicants, not a hired applicant with a record) | HR drawer (untouched a week, hired with no record) |
| Payroll run | Finalize | Admin reopens | — | Delete draft | HR drawer (not computed, not finalized) |
| Employee request | Done or Can't do (employee emailed) | Reopen | Employee cancels while open | Manager | HR drawer, urgent after 3 days |
| Survey | Closes on its date or Close | Reopen | Close | Manager (answers stay in the Form) | Employee's Home and drawer, HR drawer when closing soon |

## Who approves leave

A person's supervisor, or HR (Associates and up). A Manager's or Admin's leave can only be decided by another Manager or Admin, and it's emailed to them. Nobody approves their own leave: it doesn't appear in their own Approvals list. The one exception is a Manager or Admin when there's no other active Manager or Admin; then they can decide it, and the decision is noted as self-approved.

## Supervisors

Anyone with people reporting to them (Supervisor field on the profile) gets **My team**: everyone below them, including their leads' people, with stores, pending leave, training progress and last evaluation. They can approve their **direct** reports' leave and open each person's leave, attendance, training and released evaluations (read-only, no pay or government IDs). The employee is emailed when leave is decided.

## Sidebar

Everyone sees the same personal pages in the same order: Home (leave balances, latest pay, requests, Coming up), My profile, My leaves, My payslips, My evaluations, and My team if people report to them. HR, Training and Managers also get an **HR work** list (**Training work** for trainers) below it (People, Stores, Approvals, Payroll, Training, Evaluations, Reports), filtered by role. Everyone lands on Home after login.

## Stores, onboarding, records, cases

- **Stores**: each store has a name, island, region, coordinator and merchandisers needed per day (the StoreCode column is an internal key; leave it alone). Filter by island, region, coordinator or status; assign merchandisers to stores and days; see who's working today, the week at a glance, and stores with nobody. Coordinator → merchandiser lines come from each merchandiser's Supervisor.
- **People → Onboarding**: adding an employee starts onboarding; setting a separation date starts offboarding. Tasks come from the **ChecklistItems** tab (edit freely). Employee-owned tasks show on the employee's Home; supervisor-owned ones on My team.
- **People → Records**: clearances, medicals, health cards, contracts with expiry dates. Warning window = `ExpiryWarningDays`.
- **People → Cases**: incident and discipline log. Enforces the twin-notice minimum: no decision before an explanation is received or 5 calendar days pass after the NTE.

## Government & tax

Payroll → **Government & tax**: monthly SSS (R3), PhilHealth (RF1), Pag-IBIG (MCRF) and tax-withheld sheets; yearly alphalist; printable 2316 data sheets. Built from **finalized** payroll only. These are data sheets laid out like the forms for encoding into the agency portals and eBIRForms, not the agencies' upload files. Set `CompanyTIN` and `CompanyAddress` in Settings.

## Email and password reset

Leave decisions, payslip releases, leave filed (to the supervisor) and password resets are emailed. Turn all of it off with Settings → `EmailNotifications` = N.

- **Merchandisers never get email** (Settings → `NoEmailLevels`; they don't log in either).
- **Sending from another address:** in the Gmail of the account that owns the Sheet, go to **Settings → Accounts and Import → Send mail as → Add another email address** and verify it. Then put that address in Settings → `EmailFrom`. If it isn't verified yet, emails still go out from the owner's address. `EmailSenderName` sets the display name; `EmailReplyTo` sets where replies go. Gmail's limit of about 100 emails a day still applies.
- The first time you run **Set up / repair tabs** after this update, Google asks for permission to send email as you and read calendars. That's for the two features above.

## Language and theme

Anyone can switch their own pages to **Taglish** in Profile → Language. **Dark mode** uses the same neutral blacks as the Accounting hub and follows the phone/computer setting; switch with the moon button in the sidebar or Profile → Appearance. Printouts are always light.

## Speed

The portal works like the Accounting Hub. At login, Google sends each person the rows they're allowed to see, and the browser keeps them (cleared at logout). Every page is worked out in the browser with the same code Google runs, so switching pages never waits on the network. A save is one short trip: Google checks the rules, writes the rows and sends back only the rows it changed. Other people's changes come in when the app comes back into view and every two minutes while it's open; only tabs that changed are sent.

What each role receives: employees get their own records plus a names-only staff list; supervisors also get their team's leave, attendance, training and released evaluations (no pay or government IDs); HR associates and trainers get everyone's records without pay or evaluation contents; managers and admins get everything. Password hashes never leave Google.

Saves show on the page straight away. The browser runs the same rules Google does, then sends the change; a small pill in the corner says **Saving…**, then **All changes saved**. If Google refuses a change (say someone else changed the same thing a moment earlier), it's taken back off the page and a notice explains what wasn't saved. With no connection the pill says so and the change goes through once the device is back online; closing the tab while something is still saving asks first. Payroll, passwords, photos, attendance imports and year-end payouts wait for Google's answer instead.

Typing in the Sheet is picked up automatically. If you paste a lot of data in at once or edit with another tool, use **HR System → Refresh everyone's portal**.

## Absences and undertime (deducted from pay)

Until attendance comes from the fingerprint machine, HR (any person) or the direct supervisor logs these on the person's **Leave** tab → **Log absence**: a date, then either *Absent, whole day* or *Undertime* with the minutes short, and an optional note. Every entry is deducted in the cutoff its date falls in: a day at monthly rate × 12 ÷ 313, a minute at that day ÷ 8 ÷ 60. Entries can be removed until that payroll is finalized. They live in the **Absences** tab.

## Attendance (off for now)

Settings → `UseAttendance` = **N** (default). Attendance pages are hidden and payroll pays everyone for every scheduled workday except unpaid leave. Put OT and holiday work in PayAdjustments. When the fingerprint machine is ready, set it to **Y**, log out and in, and upload its CSV from Leave → Attendance upload.

## Leave rules

- **Vacation Leave** is filed at least `VLNoticeDays` (3) days ahead when the employee files it. HR or the supervisor logging it for them can use any date.
- **Sick Leave** can be filed the same day. Once they're back, it needs a medical certificate (`MedCertTypes` = SL): the employee uploads a photo or PDF from My leaves (saved to a Drive folder only HR and the sheet owner see; `MedCertFolderId` fills itself). HR can mark one **Received** (on paper) or **Waive** it. The To-do drawer lists sick leave still missing one.
- **Half day**: pick morning or afternoon.
- **Borrowing**: accruing types (VL, SL) can go up to `LeaveBorrowDays` (2) days below zero. It still counts against their allocation; a negative balance carries into next year as is.
- **Change a request**: the employee can change or cancel a pending request. Once decided, only HR or the supervisor can change it.
- **Back early**: HR or the supervisor shortens approved leave from its Requests row; the days after go back to the balance.
- **Who else is off**: approvers see teammates (same supervisor or department) already off or pending on those dates, on the approval list and in the approve box.
- **Final payroll**: unpaid leave logged or shortened inside a finalized cutoff shows a heads-up to add the deduction (or refund) as a PayAdjustment.
- **Supervisor away**: a request pending `LeaveEscalateDays` (2) days, or starting within 2 days, shows in HR's To-do drawer so HR can decide it.

## Regular employees and leave

VL, SL and Birthday Leave start at regularization. VL and SL are 5 days a year each, earned monthly: 5 ÷ 12 (0.42 day) for every full month after regularization, so a full year adds up to exactly 5. Change the rate in LeaveTypes → AccrualPerMonth. If Status = Regular but **RegularizationDate** is blank, the system assumes hire date + `ProbationMonths` (or today, if that's later). The To-do drawer lists everyone on an assumed date; enter the real dates under Employment → Edit to be exact. Solo Parent, Paternity and Maternity Leave are hidden for now (Settings → `HiddenLeaveTypes` = `SPL,PAT,MAT`; write `None` to show them again). When shown, Maternity Leave appears only for employees with Sex = F and Paternity only for Sex = M (Employment → Edit); neither appears until Sex is set. The LeaveTypes `ForSex` column controls this. **Birthday Leave**: 1 day a year for regular staff, taken in the birthday month (checked when a birthdate is on file), no carry-over.

## Year-end leave (Managers and Admins)

Leave → **Year-end** lists every regular employee with their Vacation and Sick Leave balance as of Dec 31. Each one starts with **5 days paid out** (Settings → `YearEndPayoutDays`) and **the rest carried** into next year. Change any person's Carry or Pay out before saving; anything left after both lapses.

Pick the payroll date the payouts go with (default Dec 30), then **Save decisions**. Payouts become PayAdjustments rows (days × daily rate as of Dec 31), labelled “Leave conversion <year> · VL/SL”. Saving again replaces them until that payroll is finalized; after that the payout is locked. Next year's opening balance is the carry-over saved here. If nothing is saved for a year, the whole balance carries. Decisions live in the **LeaveYearEnd** tab. The To-do drawer reminds you from Dec 10 if nothing's saved yet.

## Evaluation types

| Type | Who opens it | When |
|---|---|---|
| **New hire probation** | HR (Associate and up) | At 90 days. The To-do drawer warns two weeks before and again on the day. |
| **PIP** | HR Manager or Admin | From a case: the person needs an open case first. |
| **Quarterly** and **Annual** | Admin | By opening a period (name, Quarterly or Annual, opens, closes). Lock it early or reopen it any time. |

Opening a probation or PIP evaluation (Training → **Open evaluations**) assigns it to the person's supervisor, emails them, and puts it on their Home under "evaluation waiting for you". If the person has no supervisor, it goes to the manager who opened it. The supervisor fills it in and saves; a manager releases it to the employee. During an open Quarterly or Annual period, supervisors write those for their direct reports and HR managers for anyone. Outside it, nobody can write, score or give peer feedback on that type; releasing and acknowledging still work.

## Evaluation criteria and scoring

Criteria live in the **EvalCriteria** tab. The **Types** column says which evaluation type a row belongs to; a type with no rows of its own uses the rows with Types blank. **New hire probation** uses the company appraisal form: Section I, Performance factors (4) and Section II, Character traits and company values (6), each scored 1 Poor to 5 Excellent. Total = the average of Section I + the average of Section II, out of 10: 9–10 Exceeded Expectations, 7 up to 9 Met Expectations, 5 up to 7 Met Some Expectations, below 5 Needs Improvement. Other types keep the weighted 1–5 average (Weight column). The editor shows the score as you go. Peers can't be the employee's supervisor or evaluator.

## Old attendance

**HR System → Archive old attendance (by year)** moves past years into `Attendance 2025`-style tabs. Reports and payslips still read them.

## Daily backup

In the Sheet: **HR System → Turn on daily backup (keeps 30 days)**. Every night around 2 AM a full copy of the Sheet goes to a “People Hub backups” folder next to it; copies older than 30 days are deleted. **Back up now** makes an extra copy any time. The Team dashboard shows the last backup. To restore, open a backup copy and copy the tabs you need back.

## Everyday data entry (no Sheet editing needed)

- **Employees update their own** contact details, emergency contact and government IDs from Profile → Edit. Bank details are kept outside the system, and upload a headshot.
- **HR** adds new hires (Team → People → Add employee), edits employment details, and records promotions, transfers and raises (person → Record a change).
- Every change lands in the **ChangeLog** tab: who, what, before and after.

## Reports

Team → Reports is grouped by subject (People, Stores and cost, Leave and time, Growth, Records and compliance). Pick the period once at the top; reports that use dates show it, the rest are a snapshot of today. Every report downloads as Excel, including the agency merchandiser list. Numbers stay numbers, IDs and phone numbers stay text, so nothing turns into scientific notation.

## Who sees what

Portal access is set by **PortalRole** in Employees, not by job level. Rule of thumb: anything an associate shouldn't see is hidden from them, not just greyed out. Old `HR` values become **Associate** the next time you run Set up / repair tabs.


| Role | Sees |
|---|---|
| Employee | Own leave, payslips (final runs only), attendance, training, evaluations, documents, role & pay history, records |
| Supervisor (any role) | + My team: read-only leave, attendance, training and released evaluations of everyone below them; approve direct reports' leave |
| Training | + directory (no pay), To-do drawer, assign/update training, reports without pay |
| Associate | + leave approvals, stores, agency merchandisers, onboarding, records, documents, password resets. **No** pay, payslips, payroll, government & tax, performance reviews, discipline cases or change log |
| Manager | + everything an associate can't see: pay, payroll drafts, government & tax, evaluations (and releasing them), cases, pay reports, year-end leave carry-over and payouts |
| Admin | + finalize/reopen payroll, open and lock evaluation periods, change anyone's PortalRole, reset Manager/Admin passwords |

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

## Data checks

The To-do drawer flags anyone with **no role on file** (no History row) and any **History row whose EmpID isn't in Employees**, which is usually a typo. Roles, levels and pay only show when the IDs match exactly.

## Rules for the Sheet

- Don't rename headers. Adding columns anywhere is fine.
- No formulas inside the data tabs. Build analysis on separate tabs.
- Blank ≠ zero: leave a cell empty when the value is unknown.

## Performance evaluations and peer feedback

HR managers and a person's **direct supervisor** write evaluations (Performance → Evaluations, or My team → person → Evaluations → New evaluation). Nothing is visible to the employee until it's **released**:

1. **Save draft** as often as you like. Then **Ask peers**: pick colleagues who work with them. Each gets an email (if they have one) and a request on their Home page. They score the same criteria 1–5 and write strengths and what would help.
2. **Finish evaluation** once every criterion is scored. It's still hidden. Peer averages show next to your scores, and you can read what each peer wrote (with names).
3. **Release to employee** when you're ready. Open peer requests close, the employee gets an email, and they can read the evaluation plus peer feedback **without names** ("Peer 1"), then acknowledge it.

The To-do drawer flags finished evaluations that haven't been released and peer requests waiting more than a week.

## Holidays

The Holidays tab has an **Observed** column (Y/N). Set N for national holidays you stay open on: they disappear from Home, Leave and the calendar as days off, leave filed on them counts as a work day, and payroll pays the legal premium to anyone who works (200% regular, 130% special). Each October, The To-do drawer reminds you to load next year: **HR System → Add next year's holidays** copies this year's list and your Observed choices, moves Holy Week, Heroes Day and Chinese New Year, and leaves the Eid dates for you to add from the proclamation.

## Birthdays without a year

Birthdate can be a full date or month and day only, written `--MM-DD` (e.g. `--09-23`). Month-day birthdays drive the calendar and Birthday Leave; no age is shown.

## Product training

Training → **Product training** is the trainer's grade book for merchandisers (agency and on payroll).

- **Modules**: per brand, numbered modules (1, 2, 3) with optional parts under them (1.1, 1.2). Each can have its own passing score; otherwise Settings → `ProductPassScore` (80). Retire a module by unticking Active; past scores stay.
- **Record scores**: pick the module or part and the session date, tick who took it, type scores out of 100. Blank score = attended only (for modules with no test). Several tries are kept; the best one counts.
- **The grid**: one brand at a time, a row per merchandiser, a column per module. Green = passed (average score), yellow = some parts passed, red = not passed yet. Filter by coordinator or status; click a row for the person's full record and every attempt.
- Coordinators see their own merchandisers' grid from My team → Product training progress, and each person's record, read-only.
- Reports → **Product training** exports every person × module with best score, result, date and tries. Data lives in the **ProductModules** and **ProductTraining** tabs.
