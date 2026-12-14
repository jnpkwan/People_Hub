/**
 * ACACIA HR — Apps Script backend  v1.0
 * ---------------------------------------------------------------------------
 * The Google Sheet is the database. This script is the JSON API that the
 * GitHub Pages portal (index.html) talks to.
 *
 * Deploy:  Deploy → New deployment → Web app
 *          Execute as: Me   ·   Who has access: Anyone
 * Then paste the /exec URL into API_URL at the top of index.html.
 *
 * Rules this file follows:
 *  - Every lookup is by header name. Add columns anywhere; never rename the
 *    ones listed in SCHEMA.
 *  - Blank is not zero. An empty cell stays '' all the way to the UI.
 *  - Errors surface to the caller. Nothing fails silently.
 *  - Don't put formulas inside the data tabs; build analysis on separate tabs.
 */

var VERSION = '1.0';
var TZ = Session.getScriptTimeZone() || 'Asia/Manila';
// Associate = HR without pay, payroll, government reports, reviews or discipline cases. 'HR' is the old name for Associate.
var ROLE_RANK = { Employee: 1, Training: 2, HR: 3, Associate: 3, Manager: 4, Admin: 5 };
/* ---------- Permissions: what each role may use, area by area. Admins always have everything (never locked out);
   employees always have their own pages. The defaults are how People Hub worked before permissions could be changed.
   Saved in Settings (key Permissions); every action, check and data share reads from here. ---------- */
var PERM_ROLES = ['Training', 'Associate', 'Manager'];
var AREAS = [
  { key: 'people', label: 'People directory & org chart', what: 'Everyone’s basic details, the directory, the org chart and team pages.', roles: ['Training', 'Associate', 'Manager'] },
  { key: 'records', label: 'Employee records', what: 'Add employees, edit profiles, 201 files and documents, onboarding and offboarding, certificates, password resets.', roles: ['Associate', 'Manager'] },
  { key: 'leave', label: 'Leave & requests', what: 'Approve, log and change anyone’s leave, and handle requests sent to HR.', roles: ['Associate', 'Manager'] },
  { key: 'attendance', label: 'Attendance', what: 'The attendance sheet (absences, lates, overtime hours), time in / out (fixing times and setting office sites and hours) and the attendance upload.', roles: ['Associate', 'Manager'] },
  { key: 'stores', label: 'Stores & merchandisers', what: 'Stores, coverage and who is assigned where.', roles: ['Associate', 'Manager'] },
  { key: 'pay', label: 'Payroll & salaries', what: 'Compute payroll, see salaries and payslips, pay rules, loans, government and tax reports, year-end payouts.', roles: ['Manager'] },
  { key: 'finalize', label: 'Finalize payroll', what: 'Release payslips to employees, and reopen a finalized payroll.', roles: [] },
  { key: 'holidays', label: 'Holidays', what: 'Add, change and delete holidays.', roles: ['Manager'] },
  { key: 'evalopen', label: 'Open evaluations', what: 'Open probation and regular evaluations and track when they’re due.', roles: ['Associate', 'Manager'] },
  { key: 'evals', label: 'Evaluations', what: 'Read and manage everyone’s evaluations, and the evaluation report.', roles: ['Manager'] },
  { key: 'cases', label: 'Cases & discipline', what: 'Incident reports, notices to explain and decisions.', roles: ['Manager'] },
  { key: 'training', label: 'Training', what: 'Courses, product training scores and modules.', roles: ['Training', 'Associate', 'Manager'] },
  { key: 'monitor', label: 'Monitoring', what: 'The people monitoring page: workloads, scores, leave, attendance, overtime and follow-through for the office staff.', roles: ['Manager'] },
  { key: 'reports', label: 'Reports', what: 'Download reports. Pay, evaluation and case reports also need those areas.', roles: ['Training', 'Associate', 'Manager'] },
  { key: 'surveys', label: 'Surveys', what: 'Create surveys and see who answered.', roles: ['Associate', 'Manager'] },
  { key: 'memos', label: 'Memos & announcements', what: 'Post memos and announcements to the office staff (emailed to them), see who acknowledged, and delete posts.', roles: ['Manager'] },
  { key: 'history', label: 'Change history', what: 'Who changed what on each record.', roles: ['Manager'] },
  { key: 'setup', label: 'Setup & corrections', what: 'Evaluation periods, product brands, and correcting or deleting any record.', roles: [] },
  { key: 'system', label: 'System health', what: 'The health check, activity log and sign-ins.', roles: [] }
];
var AREA_KEYS = {}; AREAS.forEach(function (a) { AREA_KEYS[a.key] = a; });
var ACTION_AREA = { punchLog: 'attendance', fixPunch: 'attendance', closePunchReport: 'attendance', saveSite: 'attendance', matCalc: 'pay', saveMatPay: 'pay', monitoring: 'monitor', monitoringExport: 'monitor', backupStatus: 'system', backupNow: 'system', postMemo: 'memos', memoAudience: 'memos', deleteMemo: 'memos', employees: 'people', dashboard: 'people', resetPassword: 'records', coe: 'records', file201: 'records', cancelChecklist: 'records', deleteTask: 'records', reminderItems: 'records', sendReminder: 'records', addEmployee: 'records', startChecklist: 'records', saveDocRecord: 'records', uploadRecordFile: 'records', closeFollowUp: 'records', importAttendance: 'attendance', deleteExtra: 'attendance', cutoffSheet: 'attendance', cutoffApply: 'attendance', cutoffClear: 'attendance', saveMerch: 'stores', stores: 'stores', saveStore: 'stores', saveRoster: 'stores', endRoster: 'stores', saveSurvey: 'surveys', deleteSurvey: 'surveys', deleteRequest: 'leave', deleteLeave: 'leave', payrollRuns: 'pay', computePayroll: 'pay', payrollRegister: 'pay', earnings: 'pay', separation: 'pay', deleteRun: 'pay', extraRates: 'pay', logExtra: 'pay', logIncentives: 'pay', runIncentives: 'pay', loans: 'pay', saveLoan: 'pay', deleteLoan: 'pay', remittances: 'pay', saveRemit: 'pay', deleteRemit: 'pay', payRules: 'pay', savePayRules: 'pay', saveTaxTable: 'pay', deleteHistory: 'pay', yearEnd: 'pay', saveYearEnd: 'pay', addHistory: 'pay', ceoReport: 'pay', bir2316: 'pay', finalizePayroll: 'finalize', reopenPayroll: 'finalize', releasePayslips: 'finalize', holidayList: 'holidays', saveHoliday: 'holidays', deleteHoliday: 'holidays', openEval: 'evalopen', evalOpenings: 'evalopen', evalReport: 'evals', cases: 'cases', saveCase: 'cases', uploadCaseFile: 'cases', deleteCase: 'cases', courses: 'training', trainingOverview: 'training', assignTraining: 'training', assignRequired: 'training', updateTraining: 'training', deleteTraining: 'training', productModules: 'training', saveModule: 'training', recordTraining: 'training', deleteTrainingRec: 'training', report: 'reports', activity: 'history', deleteEvalPeriod: 'setup', saveEvalPeriod: 'setup', addBrand: 'setup', deletePerson: 'setup', deletePersonCheck: 'setup', deleteStore: 'setup', editHistory: 'setup', saveLeaveAdj: 'setup', deleteLeaveAdj: 'setup', deleteRoster: 'setup', saveCourse: 'setup', deleteCourse: 'setup', deleteModule: 'setup', health: 'system' };
function roleKey_(r) { return r === 'HR' ? 'Associate' : r; }
function perms_() {
  return memo_('perms', function () {
    var saved = {}; try { saved = JSON.parse(String(S_('Permissions') || '{}')) || {}; } catch (x) { saved = {}; }
    var o = {}; AREAS.forEach(function (a) { var v = saved[a.key]; o[a.key] = Array.isArray(v) ? v.filter(function (r) { return PERM_ROLES.indexOf(r) >= 0; }) : a.roles.slice(); });
    return o;
  });
}
function can_(user, area) {
  if (!user) return false;
  if (user.role === 'Admin') return true;
  if (!AREA_KEYS[area]) return false;
  return perms_()[area].indexOf(roleKey_(user.role)) >= 0;
}
function myAreas_(user) { var o = {}; AREAS.forEach(function (a) { o[a.key] = can_(user, a.key); }); return o; }
/** An action's gate: its area if it has one, otherwise its role. */
function allowed_(a, user) {
  var byRole = !a.role || ROLE_RANK[user.role] >= ROLE_RANK[a.role];
  return a.area ? can_(user, a.area) && (!a.keepRole || byRole) : byRole;
}
function permsRead_(req, user) {
  var o = { mine: myAreas_(user) };
  if (user.role === 'Admin') { o.areas = AREAS.filter(function (a) { return !a.hidden; }).map(function (a) { return { key: a.key, label: a.label, what: a.what, defaults: a.roles }; }); o.grid = perms_(); o.roles = PERM_ROLES; }
  return o;
}
function savePermissions_(req, user) {
  var g = req.grid || {}, out = {};
  AREAS.forEach(function (a) { var v = Array.isArray(g[a.key]) ? g[a.key] : a.roles; out[a.key] = PERM_ROLES.filter(function (r) { return v.indexOf(r) >= 0; }); });
  var old = perms_(), changed = [];
  AREAS.forEach(function (a) { if (old[a.key].join() !== out[a.key].join()) changed.push(a.label + ': ' + (out[a.key].join(', ') || 'Admin only')); });
  setSetting_('Permissions', JSON.stringify(out)); delete MEMO.perms;
  if (changed.length) append_('ChangeLog', [{ ChangedAt: now_(), EmpID: '', Field: 'Permissions', OldValue: '', NewValue: changed.join(' · ').slice(0, 500), ChangedBy: user.empId }]);
  return { changed: changed.length, grid: out };
}
var LEVELS = ['Executive', 'Manager', 'Lead', 'Senior', 'Associate / Coordinator', 'Roving Merchandiser', 'Merchandiser'];
var MEMO = {};
// Read requests serve tab data from CacheService (≈20 ms) instead of the sheet (≈150–300 ms per tab).
// Any write through append_/update_/rewrite_ drops that tab's copy; onEdit drops it when someone types in the Sheet; copies expire after 5 minutes anyway.
var FAST = false, TAB_TTL = 300, TAB_CHUNK = 90000, TAB_MAX = 20, NO_TAB_CACHE = { Photos: 1 };

var SCHEMA = {
  Employees: ['EmpID', 'FirstName', 'MiddleName', 'LastName', 'Sex', 'Email', 'Mobile', 'Birthdate', 'Address',
    'EmploymentStatus', 'HireDate', 'RegularizationDate', 'SeparationDate', 'SeparationReason', 'SupervisorID',
    'PortalRole', 'TIN', 'SSS', 'PhilHealth', 'PagIBIG',
    'EmergencyContact', 'EmergencyPhone', 'DriveFolderURL', 'Notes', 'PasswordHash', 'PasswordSalt', 'MustChangePassword', 'EmployeeNo'],
  History: ['EmpID', 'EffectiveDate', 'Position', 'Level', 'Department', 'Location', 'PayType', 'BasicRate', 'Allowance', 'Reason', 'Notes'],
  LeaveTypes: ['Code', 'Name', 'Paid', 'RequiresBalance', 'AccrualPerMonth', 'AnnualGrant', 'EligibleFrom', 'CarryoverMax', 'ForSex', 'Notes', 'Counting', 'NoticeDays'],
  LeaveRequests: ['ReqID', 'EmpID', 'LeaveCode', 'StartDate', 'EndDate', 'HalfDay', 'Days', 'Reason', 'Status', 'FiledAt', 'DecidedBy', 'DecidedAt', 'DecisionNote', 'HalfDayPart', 'MedCert', 'MedCertFile', 'StartTime', 'EndTime', 'ReturnDate', 'MgrBy', 'MgrAt', 'MgrNote', 'LateNotice', 'GroupID'],
  LeaveAdjustments: ['EmpID', 'LeaveCode', 'Date', 'Days', 'Reason', 'EnteredBy'],
  Holidays: ['Date', 'Name', 'Type', 'Observed', 'Where'],
  Attendance: ['EmpID', 'Date', 'TimeIn', 'TimeOut', 'LateMins', 'UndertimeMins', 'OTHours', 'Remarks', 'Source'],
  Sites: ['Site', 'Latitude', 'Longitude', 'RadiusM', 'Active', 'ShiftStart', 'ShiftEnd'],
  Punches: ['PunchID', 'EmpID', 'At', 'Date', 'Action', 'Status', 'Reason', 'Site', 'Latitude', 'Longitude', 'AccuracyM', 'DistanceM', 'Device'],
  OTRequests: ['OTID', 'GroupID', 'EmpID', 'Date', 'Hours', 'Reason', 'RequestedBy', 'RequestedAt', 'ApproverID', 'Status', 'DecidedBy', 'DecidedAt', 'DecisionNote'],
  PunchReports: ['RepID', 'EmpID', 'Date', 'Missed', 'TimeIn', 'TimeOut', 'Note', 'ReportedBy', 'ReportedAt', 'Status', 'HandledBy', 'HandledAt', 'HRNote'],
  PayAdjustments: ['EmpID', 'Kind', 'Taxable', 'Amount', 'Description', 'From', 'To', 'EnteredBy', 'Type', 'Hours', 'PaidRun', 'Reversed', 'ReversedBy', 'ReversedAt'],
  Absences: ['AbsID', 'EmpID', 'Date', 'Kind', 'Minutes', 'Notes', 'EnteredBy', 'EnteredAt', 'PaidRun', 'Reversed', 'ReversedBy', 'ReversedAt'],
  LeaveYearEnd: ['Year', 'EmpID', 'LeaveCode', 'Balance', 'CarryOver', 'PayOut', 'Forfeit', 'PayDate', 'Amount', 'DecidedBy', 'DecidedAt'],
  PayrollRuns: ['RunID', 'Type', 'PeriodStart', 'PeriodEnd', 'PayDate', 'Status', 'Headcount', 'TotalGross', 'TotalNet', 'CreatedBy', 'CreatedAt', 'FinalizedBy', 'FinalizedAt', 'Notes', 'Release', 'ReleasedBy', 'ReleasedAt', 'Rules', 'Basis'],
  Payslips: ['RunID', 'EmpID', 'Name', 'Position', 'Department', 'PayType', 'Rate', 'DailyRate', 'DaysWorked', 'PaidLeaveDays',
    'AbsentDays', 'LateMins', 'UndertimeMins', 'OTHours', 'BasicPay', 'AbsenceDeduction', 'TardinessDeduction', 'OvertimePay',
    'HolidayPay', 'RestDayPay', 'Allowance', 'OtherEarnings', 'GrossPay', 'SSS_EE', 'PhilHealth_EE', 'PagIBIG_EE', 'TaxableIncome',
    'WithholdingTax', 'OtherDeductions', 'NetPay', 'SSS_ER', 'SSS_EC', 'PhilHealth_ER', 'PagIBIG_ER', 'Lines', 'Warnings', 'Basis', 'Settled'],
  EvalCriteria: ['Code', 'Criterion', 'Description', 'Weight', 'Section', 'Types'],
  Evaluations: ['EvalID', 'EmpID', 'Type', 'PeriodFrom', 'PeriodTo', 'Evaluator', 'EvalDate', 'OverallScore', 'Rating',
    'Strengths', 'Improvements', 'Goals', 'Recommendation', 'Status', 'AcknowledgedAt', 'EmployeeComment', 'EvaluatorID', 'Released', 'ReleasedAt', 'ReleasedBy', 'ExtendTo', 'FollowUp', 'FollowUpAt', 'FollowUpBy',
    'HRReviewBy', 'HRReviewAt', 'HRNote', 'DecideBy', 'Decision', 'DecisionAt', 'DecisionBy', 'DecisionNote', 'DecisionExtendTo'],
  EvalScores: ['EvalID', 'Code', 'Score', 'Comment'],
  EvalPeriods: ['PeriodID', 'Name', 'Type', 'Opens', 'Closes', 'Locked', 'Notes', 'UpdatedBy', 'UpdatedAt'],
  SelfReviews: ['SelfID', 'PeriodID', 'Type', 'EmpID', 'Status', 'SubmittedAt', 'UpdatedAt', 'OverallScore', 'Rating', 'Scores', 'Strengths', 'Improvements', 'Goals'],
  PeerReviews: ['PeerID', 'EvalID', 'EmpID', 'ReviewerID', 'Status', 'RequestedAt', 'RequestedBy', 'SubmittedAt', 'Strengths', 'Improvements'],
  Courses: ['CourseID', 'Title', 'Category', 'Provider', 'DurationHours', 'DefaultDueDays', 'RequiredFor', 'Notes'],
  TrainingPlan: ['ItemID', 'EmpID', 'CourseID', 'AssignedDate', 'DueDate', 'Status', 'CompletedDate', 'Score', 'CertificateURL', 'Notes', 'AssignedBy'],
  TaxTable: ['Frequency', 'Over', 'BaseTax', 'Rate'],
  Settings: ['Key', 'Value', 'Notes'],
  Photos: ['EmpID', 'Thumb', 'Photo', 'UpdatedAt', 'UpdatedBy'],
  ChangeLog: ['ChangedAt', 'EmpID', 'Field', 'OldValue', 'NewValue', 'ChangedBy'],
  Reminders: ['SentAt', 'EmpID', 'To', 'Subject', 'Items', 'Note', 'SentBy'],
  Activity: ['At', 'By', 'Action', 'Summary', 'EmpID', 'Ref'],
  Loans: ['LoanID', 'EmpID', 'Kind', 'Description', 'Principal', 'PerCutoff', 'StartDate', 'Status', 'Notes', 'EnteredBy', 'EnteredAt'],
  Remittances: ['Month', 'Agency', 'Amount', 'PaidOn', 'Reference', 'Notes', 'EnteredBy', 'EnteredAt'],
  Stores: ['StoreCode', 'StoreName', 'Island', 'Region', 'CoordinatorID', 'RequiredMerchandisers', 'Active'],
  Roster: ['RosterID', 'EmpID', 'StoreCode', 'Days', 'From', 'To', 'Notes'],
  ProductModules: ['ModuleID', 'Brand', 'Code', 'Title', 'ParentID', 'PassScore', 'Active', 'Notes'],
  ProductTraining: ['RecID', 'PersonID', 'ModuleID', 'Date', 'Score', 'Result', 'TrainerID', 'Notes', 'RecordedAt'],
  MerchReports: ['RepID', 'EmpID', 'Month', 'Report', 'Status', 'Notes', 'RecordedBy', 'RecordedAt', 'HRDoneBy', 'HRDoneAt', 'HRNote', 'Store'],
  Merchandisers: ['MerchID', 'FirstName', 'MiddleName', 'LastName', 'Agency', 'StoreCode', 'CoordinatorID', 'Mobile', 'Birthdate', 'StartDate', 'EndDate', 'Notes'],
  ChecklistItems: ['Type', 'Item', 'Owner', 'DueDays', 'AppliesTo', 'Order'],
  Tasks: ['TaskID', 'EmpID', 'Type', 'Item', 'Owner', 'DueDate', 'Status', 'DoneDate', 'DoneBy', 'Notes'],
  DocRecords: ['DocID', 'EmpID', 'DocType', 'Number', 'IssueDate', 'ExpiryDate', 'FileURL', 'Notes'],
  Requests: ['RequestID', 'EmpID', 'Type', 'Details', 'Status', 'FiledAt', 'HandledBy', 'HandledAt', 'Response', 'DocURL'],
  RequiredDocs: ['DocType', 'AppliesTo', 'Notes'],
  Surveys: ['SurveyID', 'Title', 'Description', 'FormURL', 'Opens', 'Closes', 'Audience', 'Status', 'CreatedBy', 'CreatedAt'],
  SurveyDone: ['SurveyID', 'EmpID', 'SubmittedAt'],
  Memos: ['MemoID', 'Kind', 'Title', 'Body', 'Departments', 'FileID', 'FileName', 'PostedBy', 'PostedAt', 'Emailed'],
  MemoAcks: ['MemoID', 'EmpID', 'AckAt'],
  Incidents: ['CaseID', 'EmpID', 'IncidentDate', 'Category', 'Description', 'Stage', 'NTEDate', 'ExplanationDue', 'ExplanationDate', 'HearingDate',
    'Decision', 'DecisionDate', 'SuspensionDays', 'FileURL', 'Notes', 'CreatedBy', 'UpdatedAt', 'FollowUp', 'FollowUpAt', 'FollowUpBy',
    'NoticeText', 'NoticeFileURL', 'DecisionText', 'Explanation', 'ExplainedAt', 'HearingRequested', 'NoticeSentAt', 'DecisionSentAt']
};

// Columns kept as plain text so Sheets never turns "0012" into 12, an SSS number into 1.2E+10, or "08:00" into a time.
var TEXT_COLS = { EmployeeNo: 1, RepID: 1, Month: 1, PunchID: 1, RequestID: 1, SurveyID: 1, ModuleID: 1, ParentID: 1, RecID: 1, PersonID: 1, TrainerID: 1, MerchID: 1, CoordinatorID: 1, StoreCode: 1, RosterID: 1, TaskID: 1, DocID: 1, CaseID: 1, Days: 1, Number: 1, EmpID: 1, ReqID: 1, RunID: 1, EvalID: 1, ItemID: 1, CourseID: 1, Code: 1, LeaveCode: 1, SupervisorID: 1,
  TIN: 1, SSS: 1, PhilHealth: 1, PagIBIG: 1, Mobile: 1, EmergencyPhone: 1, TimeIn: 1, TimeOut: 1,
  ShiftStart: 1, ShiftEnd: 1, WorkDays: 1, PasswordHash: 1, PasswordSalt: 1, Lines: 1, Thumb: 1, Photo: 1 };
var TIME_COLS = { TimeIn: 1, TimeOut: 1, ShiftStart: 1, ShiftEnd: 1, StartTime: 1, EndTime: 1 };

var DROPDOWNS = {
  Employees: { Sex: ['F', 'M'], EmploymentStatus: ['Probationary', 'Regular', 'Contractual', 'Project', 'Resigned', 'Terminated', 'End of Contract'],
    PortalRole: ['Employee', 'Training', 'HR Associate', 'HR Manager', 'Admin', 'Disabled'], MustChangePassword: ['Y', 'N'] },
  History: { Level: LEVELS, PayType: ['Monthly', 'Daily'], Reason: ['Hire', 'Regularization', 'Promotion', 'Merit Increase', 'Transfer', 'Adjustment', 'Demotion'] },
  LeaveTypes: { Paid: ['Y', 'N'], RequiresBalance: ['Y', 'N'], ForSex: ['F', 'M'], Counting: ['Working', 'Calendar'] },
  LeaveRequests: { Status: ['Pending', 'Approved', 'Rejected', 'Cancelled'], HalfDay: ['Y', 'N'] },
  Holidays: { Type: ['Regular', 'Special', 'Closed'], Observed: ['Y', 'N'], Where: ['Davao City', 'General Santos City'] },
  ProductModules: { Active: ['Y', 'N'] }, ProductTraining: { Result: ['Passed', 'Not yet', 'Attended'] },
  PayAdjustments: { Kind: ['Earning', 'Deduction'], Taxable: ['Y', 'N'] },
  PayrollRuns: { Status: ['Draft', 'Final'], Type: ['Regular', '13th Month', 'Test'] },
  Absences: { Kind: ['Absent', 'Late', 'Undertime'] },
  Loans: { Kind: ['SSS salary loan', 'SSS calamity loan', 'Pag-IBIG multi-purpose loan', 'Pag-IBIG calamity loan', 'Cash advance', 'Company loan', 'Other'], Status: ['Active', 'Stopped'] },
  Remittances: { Agency: ['SSS', 'PhilHealth', 'Pag-IBIG', 'BIR 1601-C'] },
  Evaluations: { Status: ['Open', 'Draft', 'Final'], Type: ['New Hire Probation', 'PIP', 'Quarterly', 'Semi-Annual', 'Annual'] }, EvalPeriods: { Type: ['Quarterly', 'Semi-Annual', 'Annual'] },
  TrainingPlan: { Status: ['Assigned', 'In Progress', 'Completed', 'Waived'] },
  TaxTable: { Frequency: ['SemiMonthly', 'Monthly', 'Annual'] },
  Stores: { Active: ['Y', 'N'] },
  ChecklistItems: { Type: ['Onboarding', 'Offboarding'], Owner: ['HR', 'Supervisor', 'Employee', 'Accounting', 'IT'] },
  PeerReviews: { Status: ['Requested', 'Submitted', 'Declined', 'Closed'] }, SelfReviews: { Status: ['Draft', 'Submitted'] },
  Tasks: { Status: ['Open', 'Done', 'N/A'], Type: ['Onboarding', 'Offboarding'] },
  DocRecords: { DocType: ['Employment contract', 'NBI clearance', 'Police clearance', 'Barangay clearance', 'Medical certificate', 'Health card', 'Birth certificate (PSA)', 'Resume', 'Diploma or transcript', '2x2 ID photo', 'Store ID / gate pass', 'Driver’s license', 'Training certificate', 'Other'] },
  Requests: { Status: ['Open', 'Done', 'Rejected', 'Cancelled'], Type: ['Certificate of employment', 'Payslip copy', 'BIR 2316', 'Company ID replacement', 'Other'] },
  Surveys: { Status: ['Draft', 'Open', 'Closed'] },
  Memos: { Kind: ['Memo', 'Announcement'] },
  Incidents: { Stage: ['Reported', 'NTE issued', 'Explanation received', 'Hearing', 'Decided', 'Closed'], Category: ['Attendance', 'Conduct', 'Performance', 'Policy', 'Safety', 'Store complaint', 'Other'],
    Decision: ['No action', 'Verbal warning', 'Written warning', 'Suspension', 'Termination'] }
};

var SETTINGS_DEFAULTS = [
  ['CompanyName', 'Acacia Home Builders Corporation', 'Printed on payslips and reports.'],
  ['WorkDays', 'Mon,Tue,Wed,Thu,Fri,Sat', 'The company work week. Leave only counts these days.'],
  ['ShiftStart', '08:00', 'Shift start (24h). Fills in leave start times and decides what counts as a half-day leave (half the shift or less). Also used by fingerprint attendance.'],
  ['ShiftEnd', '17:00', 'Shift end (24h). Fills in leave end times and decides what counts as a half-day leave. Also used by fingerprint attendance.'],
  ['GraceMinutes', '0', 'Late within this many minutes counts as on time.'],
  ['HoursPerDay', '8', ''],
  ['DaysPerYear', '313', 'Monthly↔daily factor. 313 = 6-day week, 261 = 5-day week.'],
  ['OTMultiplier', '1.25', 'Ordinary-day overtime rate.'],
  ['RegularHolidayPremium', '1.0', 'Extra on top of the day’s pay for working a regular holiday (200% total).'],
  ['SpecialHolidayPremium', '0.3', 'Extra for working a special non-working day (130% total).'],
  ['RestDayPremium', '0.3', 'Extra for working on a day off (130% total).'],
  ['ContributionTiming', 'Split', 'Split = half of SSS/PhilHealth/Pag-IBIG each cutoff. SecondCutoff = all on the 2nd cutoff.'],
  ['SSS_EE_Rate', '0.05', '2026 rate (RA 11199).'],
  ['SSS_ER_Rate', '0.10', '2026 rate.'],
  ['SSS_MSC_Min', '5000', ''],
  ['SSS_MSC_Max', '35000', ''],
  ['SSS_MSC_Step', '500', ''],
  ['SSS_EC_Low', '10', 'Employer EC when MSC is below SSS_EC_Threshold.'],
  ['SSS_EC_High', '30', ''],
  ['SSS_EC_Threshold', '15000', ''],
  ['PhilHealth_Rate', '0.05', 'Total premium, split 50/50.'],
  ['PhilHealth_Floor', '10000', ''],
  ['PhilHealth_Ceiling', '100000', ''],
  ['PagIBIG_EE_Rate', '0.02', ''],
  ['PagIBIG_EE_LowRate', '0.01', 'Applies when monthly pay ≤ PagIBIG_LowThreshold.'],
  ['PagIBIG_LowThreshold', '1500', ''],
  ['PagIBIG_ER_Rate', '0.02', ''],
  ['PagIBIG_MaxFundSalary', '10000', ''],
  ['ThirteenthMonthExempt', '90000', 'Tax-exempt ceiling for 13th month and other benefits.'],
  ['MerchMonthlyReports', 'Inventory count', 'Reports each merchandiser sends every month (comma-separated). Coordinators record them on Merchandiser reports.'],
  ['MerchReportDueDay', '5', 'A month’s reports are due by this day of the next month.'],
  ['PayCatchUpFrom', '', 'Catch-ups only reach back to cutoffs starting on or after this date (e.g. 2027-01-01, so test-year payrolls are never caught up). Blank: all.'],
  ['MatDiffExempt', 'N', 'Y only if DOLE approved the company’s exemption from paying the maternity salary differential (RA 11210). The SSS benefit is still advanced.'],
  ['ProbationMonths', '6', 'Drives regularization reminders.'],
  ['LeaveGoLive', '2026-01-01', 'Leave is accrued from this date. Enter balances carried in from before it as LeaveAdjustments dated on this date.'],
  ['DriveRootFolderId', '', 'Folder holding one subfolder per employee. Left blank, People Hub makes “People Hub – Employee files” next to this Sheet.'],
  ['DocSubfolders', 'Onboarding,Memos,Contracts,Offboarding,_HR Only', 'Made inside each employee folder. Folders starting with _ are hidden from the employee.'],
  ['SessionHours', '6', 'Login length. Max 6.'],
  ['BackupFolderId', '', 'Filled in by HR System → Backups → Turn on daily backup.'],
  ['PortalURL', 'https://jnpkwan.github.io/People_Hub/', 'Link used in emails.'],
  ['EmailNotifications', 'Y', 'Y = email employees when leave is decided and payslips are released. N = off.'],
  ['CompanyTIN', '', 'Printed on BIR 2316 summaries.'],
  ['CompanyAddress', '20 Old Airport Rd. Brgy. Sasa, Davao City, Davao Del Sur 8000', 'Printed on the letterhead of payslips, certificates and BIR 2316 summaries.'],
  ['ClosedDayTitle', 'Acacia Closed', 'All-day events with this title on the CalendarId calendars are days the company is closed. People Hub copies them into the Holidays tab (Type Closed) about every hour: no work that day, and leave doesn’t count it.'],
  ['CompanyPhone', '+63 953 188 1041', 'Printed on the letterhead of payslips, certificates and BIR 2316 summaries.'],
  ['Locations', 'Gensan Office, Davao Office, Davao Warehouse, Remote', 'Choices for Location on staff profiles. Comma-separated. Remote = works from home or on site at the stores.'],
  ['ProductBrands', '', 'Brands the trainer can write modules for. Only Admins add brands (Training → Modules → + Brand).'],
  ['YearEndPayoutDays', '5', 'Year-end leave: days of each leave type paid out by default. Whatever is left carries into next year. Change any person on Leave → Year-end before saving.'],
  ['ProductPassScore', '80', 'Product training: lowest score (out of 100) that counts as passed. A module can set its own PassScore.'],
  ['ExpiryWarningDays', '30', 'Records expiring within this many days are flagged in the To-do drawer and the People Report.'],
  ['LastBackup', '', 'Written by the nightly backup.'],
  ['MemoFolderId', '', 'Drive folder for files attached to memos and announcements. Made on the first upload.'],
  ['LastFileBackup', '', 'Written by the nightly backup: the Drive files mirror.'],
  ['BackupProblem', '', 'Written by the nightly backup when something didn’t copy. Blank means the last backup was complete.'],
  ['VLNoticeDays', '3', 'Vacation Leave notice when LeaveTypes → NoticeDays is blank for VL. Each type’s NoticeDays (LeaveTypes tab) decides how many days ahead it must be filed.'],
  ['LeaveBorrowDays', '2', 'Vacation and Sick Leave can go this many days below zero; the borrowed days come out of what they earn next.'],
  ['MedCertTypes', 'SL', 'Leave types that need a medical certificate uploaded once the person is back. Comma-separated codes.'],
  ['LeaveEscalateDays', '2', 'The To-do drawer flags leave still waiting on a supervisor after this many days (or starting within 2 days).'],
  ['MedCertFolderId', '', 'Drive folder for uploaded medical certificates. Filled in automatically on the first upload.'],
  ['LeaveLowDays', '1', 'The To-do drawer flags people with this many leave days left or fewer (and anyone over their allocation).'],
  ['RemittanceDueDay', '10', 'Day of the month the To-do drawer reminds you to remit SSS, PhilHealth, Pag-IBIG and file 1601-C for the month before. Match it to your actual due dates.'],
  ['CalendarId', '', 'Optional. Google Calendar IDs, comma-separated (Calendar settings → Integrate calendar → Calendar ID). Calendars from other Google accounts work once shared with the account that owns this Sheet (See all event details). The next 30 days show under Coming up on Home.'],
  ['PrivateLeaveTypes', 'VAWC,SLBW', 'Leave types kept private: they skip the manager and go straight to HR, and only the employee and HR see the type and reason (others see “Leave”).'],
  ['HiddenLeaveTypes', 'None', 'Leave type codes hidden everywhere (comma-separated). None = show every type in the LeaveTypes tab.'],
  ['PunchMaxAccuracyM', '100', 'Time in / out: rejects a punch when the phone’s GPS accuracy is worse than this many meters.'],
  ['PunchMaxShiftHours', '16', 'Time in / out: a time-in older than this with no time-out counts as a missed time-out.'],
  ['NoOTDepartments', 'Sales', 'Departments with no overtime scheme (comma-separated). Nobody can ask for, approve or log overtime or holiday/day-off work for them (Admins can still log it). None = every department.'],
  ['OvertimeDays', 'Sat', 'Days off where work is paid as overtime (hours × hourly rate × OTMultiplier) instead of day-off pay. Comma-separated, e.g. Sat. Work on other days off (Sunday) is day-off work at 130%. None = no overtime days.'],
  ['UseAttendance', 'N', 'N = no attendance yet: payroll pays every scheduled workday, minus unpaid leave. Put OT and holiday work in PayAdjustments. Y = payroll uses uploaded fingerprint attendance (absences, lates, OT) and the portal shows attendance pages.'],
  ['NoLoginLevels', 'Merchandiser,Roving Merchandiser', 'Job levels that never log in (comma-separated; None = everyone can). Their records are kept by HR and their coordinator (supervisor), who can log their leave.'],
  ['NoEmailLevels', 'Merchandiser,Roving Merchandiser', 'Job levels that never get People Hub emails (comma-separated; None = no exceptions).'],
  ['EmailSenderName', 'Acacia People Hub', 'Name shown as the sender of People Hub emails.'],
  ['EmailFrom', '', 'Send People Hub emails from this address instead of the script owner’s. It must first be added in the owner’s Gmail: Settings → Accounts → Send mail as. Blank = owner’s address.'],
  ['EmailReplyTo', '', 'Replies to People Hub emails go here, e.g. hr@yourcompany.com. Blank = the script owner’s address.']
];

// ===========================================================================
// HTTP
// ===========================================================================

function doGet() {
  return json_({ ok: true, service: 'Acacia HR API', version: VERSION });
}

function doPost(e) {
  MEMO = {};
  var req, user = null;
  try { req = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
  catch (err) { return json_({ ok: false, error: 'Bad request.' }); }
  try {
    var a = ACTIONS[req.action];
    if (!a) fail_('Unknown action: ' + req.action);
    FAST = !a.pub; // reads come from the 5-minute tab cache; a write drops the tabs it touches, and update_ checks the row is still where the cache says
    user = a.pub ? null : session_(req.token);
    if (user && req.pv) try { seenVersion_(user.empId, String(req.pv).slice(0, 12)); } catch (x) { }
    if (!a.pub && !allowed_(a, user)) fail_('You don’t have access to that.');
    if (!a.write) return json_({ ok: true, data: a.fn(req, user) });
    // A save answers with the rows it changed (only those this person may see), so the browser updates its copy without reloading.
    return json_(withLock_(function () {
      BUMP = {}; TOUCH = {}; ID_Q = Array.isArray(req._ids) ? req._ids.slice(0, 500) : []; MAILS_ = [];
      var before = effVers_(), data = a.fn(req, user);
      flushVers_();
      try { logActivity_(req.action, req, user, data); } catch (x) { }
      var mails = MAILS_; MAILS_ = null;
      return { ok: true, data: data, patch: patch_(user, before), mail: mails.length ? mails : undefined }; // the page shows who was emailed (and who wasn't)
    }));
  } catch (err) {
    if (!(err && (err.user || err.auth))) try { logError_('Server', req && req.action, user && user.empId, err); } catch (x) { }
    return json_({ ok: false, error: (err && err.message) || String(err), auth: !!(err && err.auth) });
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// A refusal or a message for the person (not a bug). Anything else that's thrown is a bug, and goes in the error log.
function fail_(msg, auth) { var e = new Error(msg); e.auth = !!auth; e.user = true; throw e; }
var CODE_VERSION = '203ed5d73e';

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) fail_('The system is busy. Try again in a moment.');
  try { return fn(); } finally { lock.releaseLock(); }
}

function A_(fn, o) { o = o || {}; return { fn: fn, role: o.role || null, write: !!o.write, pub: !!o.pub }; }

var ACTIONS = {
  login: A_(login_, { pub: true }),
  logout: A_(logout_),
  changePassword: A_(changePassword_, { write: true }),
  resetPassword: A_(resetPassword_, { role: 'HR', write: true }),

  profile: A_(profile_),
  employees: A_(employees_, { role: 'Training' }),
  dashboard: A_(dashboard_, { role: 'Training' }),

  leave: A_(leave_),
  fileLeave: A_(fileLeave_, { write: true }),
  leaveSpan: A_(leaveSpan_),
  cancelLeave: A_(cancelLeave_, { write: true }),
  leaveQueue: A_(leaveQueue_),
  decideLeave: A_(decideLeave_, { write: true }),

  attendance: A_(attendance_),
  importAttendance: A_(importAttendance_, { role: 'HR', write: true }),
  punch: A_(punch_, { write: true }),
  punchStatus: A_(punchStatus_),
  punchLog: A_(punchLog_, { role: 'HR' }),
  saveSite: A_(saveSite_, { role: 'HR', write: true }),
  fixPunch: A_(fixPunch_, { role: 'HR', write: true }),

  payslips: A_(payslips_),
  payslip: A_(payslip_),
  payrollRuns: A_(payrollRuns_, { role: 'Manager' }),
  computePayroll: A_(computePayroll_, { role: 'Manager', write: true }),
  payrollRegister: A_(payrollRegister_, { role: 'Manager' }),
  finalizePayroll: A_(finalizePayroll_, { role: 'Admin', write: true }),
  reopenPayroll: A_(reopenPayroll_, { role: 'Admin', write: true }),
  releasePayslips: A_(releasePayslips_, { role: 'Admin', write: true }),

  evals: A_(evals_),
  evalCriteria: A_(evalCriteria_),
  reopenLeave: A_(reopenLeave_, { write: true }),
  requests: A_(requests_),
  fileRequest: A_(fileRequest_, { write: true }),
  handleRequest: A_(handleRequest_, { write: true }),
  deleteRequest: A_(deleteRequest_, { role: 'Manager', write: true }),
  coe: A_(coe_, { role: 'HR' }),
  earnings: A_(earnings_, { role: 'Manager' }),
  separation: A_(separation_, { role: 'Manager' }),
  file201: A_(file201_, { role: 'HR' }),
  surveys: A_(surveys_),
  saveSurvey: A_(saveSurvey_, { role: 'HR', write: true }),
  deleteSurvey: A_(deleteSurvey_, { role: 'Manager', write: true }),
  surveyForm: A_(surveyForm_),
  submitSurvey: A_(submitSurvey_, { write: true }),
  memos: A_(memos_),
  memoFile: A_(memoFile_),
  postMemo: A_(postMemo_, { role: 'HR', write: true }),
  memoAudience: A_(memoAudience_, { role: 'HR', write: true }),
  ackMemo: A_(ackMemo_, { write: true }),
  deleteMemo: A_(deleteMemo_, { role: 'HR', write: true }),
  deleteLeave: A_(deleteLeave_, { role: 'Manager', write: true }),
  deleteEval: A_(deleteEval_, { write: true }),
  withdrawPeer: A_(withdrawPeer_, { write: true }),
  deleteEvalPeriod: A_(deleteEvalPeriod_, { role: 'Admin', write: true }),
  deleteTraining: A_(deleteTraining_, { role: 'Training', write: true }),
  cancelChecklist: A_(cancelChecklist_, { role: 'HR', write: true }),
  deleteTask: A_(deleteTask_, { role: 'HR', write: true }),
  deleteCase: A_(deleteCase_, { role: 'Manager', write: true }),
  deleteRun: A_(deleteRun_, { role: 'Manager', write: true }),
  evalScore: A_(function (req) { return scoreEval_(criteria_(req.type), req.scores || {}); }),
  saveEval: A_(saveEval_, { write: true }),
  closeFollowUp: A_(closeFollowUp_, { role: 'Manager', write: true }),
  reminderItems: A_(reminderItems_, { role: 'HR' }),
  extraRates: A_(extraRates_, { role: 'Manager' }),
  logExtra: A_(logExtra_, { role: 'Manager', write: true }),
  logIncentives: A_(logIncentives_, { role: 'Manager', write: true }),
  runIncentives: A_(runIncentives_, { role: 'Manager' }),
  deleteExtra: A_(deleteExtra_, { role: 'HR', write: true }),
  cutoffSheet: A_(cutoffSheet_, { role: 'HR' }),
  activity: A_(activity_, { role: 'Manager' }),
  loans: A_(loans_, { role: 'Manager' }),
  saveLoan: A_(saveLoan_, { role: 'Manager', write: true }),
  deleteLoan: A_(deleteLoan_, { role: 'Manager', write: true }),
  remittances: A_(remittances_, { role: 'Manager' }),
  saveRemit: A_(saveRemit_, { role: 'Manager', write: true }),
  deleteRemit: A_(deleteRemit_, { role: 'Manager', write: true }),
  perms: A_(permsRead_),
  savePermissions: A_(savePermissions_, { role: 'Admin', write: true }),
  deletePerson: A_(deletePerson_, { role: 'Admin', write: true }),
  deletePersonCheck: A_(deletePersonCheck_, { role: 'Admin' }),
  deleteStore: A_(deleteStore_, { role: 'Admin', write: true }),
  // Admin corrections: fix or remove any entry made by mistake, from the page it shows on.
  editHistory: A_(editHistory_, { role: 'Admin', write: true }),
  saveLeaveAdj: A_(saveLeaveAdj_, { role: 'Admin', write: true }),
  deleteLeaveAdj: A_(deleteLeaveAdj_, { role: 'Admin', write: true }),
  deleteRoster: A_(deleteRoster_, { role: 'Admin', write: true }),
  saveCourse: A_(saveCourse_, { role: 'Admin', write: true }),
  deleteCourse: A_(deleteCourse_, { role: 'Admin', write: true }),
  holidayList: A_(holidayList_, { role: 'Manager' }),
  saveHoliday: A_(saveHoliday_, { role: 'Manager', write: true }),
  deleteHoliday: A_(deleteHoliday_, { role: 'Manager', write: true }),
  deleteModule: A_(deleteModule_, { role: 'Admin', write: true }),
  health: A_(health_, { role: 'Admin' }),
  backupStatus: A_(backupStatus_, { role: 'Admin' }),
  backupNow: A_(backupNow_, { role: 'Admin', write: true }),
  logError: A_(logClientError_, {}),
  syncClosed: A_(syncClosed_, { role: 'HR', write: true }),
  cutoffApply: A_(cutoffApply_, { role: 'HR', write: true }),
  cutoffClear: A_(cutoffClear_, { role: 'HR', write: true }),
  payRules: A_(payRules_, { role: 'Manager' }),
  savePayRules: A_(savePayRules_, { role: 'Manager', write: true }),
  saveTaxTable: A_(saveTaxTable_, { role: 'Manager', write: true }),
  deleteHistory: A_(deleteHistory_, { role: 'Manager', write: true }),
  sendReminder: A_(sendReminder_, { role: 'HR', write: true }),
  reopenEval: A_(reopenEval_, { write: true }),
  releaseEval: A_(releaseEval_, { write: true }),
  requestPeers: A_(requestPeers_, { write: true }),
  myFeedback: A_(myFeedback_),
  peerOptions: A_(peerOptions_),
  submitPeer: A_(submitPeer_, { write: true }),
  mySelf: A_(mySelf_),
  monitoring: A_(monitoring_),
  monitoringExport: A_(monitoringExport_),
  matCalc: A_(matCalc0_, { role: 'Manager' }),
  merchReports: A_(merchReports_),
  saveMerchReports: A_(saveMerchReports_, { write: true }),
  merchFlagDone: A_(merchFlagDone_, { write: true }),
  reversePay: A_(reversePay_, { write: true }),
  saveMatPay: A_(saveMatPay_, { role: 'Manager', write: true }),
  saveSelf: A_(saveSelf_, { write: true }),
  acknowledgeEval: A_(acknowledgeEval_, { write: true }),
  endorseEval: A_(endorseEval_, { write: true }),
  decideProbation: A_(decideProb_, { write: true }),
  evalReport: A_(evalReport_, { role: 'Manager' }),
  yearEnd: A_(yearEnd_, { role: 'Manager' }),
  evalPeriods: A_(evalPeriods_),
  saveEvalPeriod: A_(saveEvalPeriod_, { role: 'Admin', write: true }),
  openEval: A_(openEval_, { role: 'HR', write: true }),
  logAbsence: A_(logAbsence_, { write: true }),
  editLeave: A_(editLeave_, { write: true }),
  shortenLeave: A_(shortenLeave_, { write: true }),
  uploadMedCert: A_(uploadMedCert_, { write: true }),
  setMedCert: A_(setMedCert_, { write: true }),
  medCert: A_(medCert_),
  leaveDates: A_(requestDates_),
  deleteAbsence: A_(deleteAbsence_, { write: true }),
  evalOpenings: A_(evalOpenings_, { role: 'HR' }),
  saveYearEnd: A_(saveYearEnd_, { role: 'Manager', write: true }),

  training: A_(training_),
  courses: A_(courses_, { role: 'Training' }),
  trainingOverview: A_(trainingOverview_, { role: 'Training' }),
  assignTraining: A_(assignTraining_, { role: 'Training', write: true }),
  assignRequired: A_(assignRequired_, { role: 'Training', write: true }),
  updateTraining: A_(updateTraining_, { role: 'Training', write: true }),

  docs: A_(docs_),
  doc: A_(doc_),
  uploadPhoto: A_(uploadPhoto_, { write: true }),
  updateProfile: A_(updateProfile_, { write: true }),
  addEmployee: A_(addEmployee_, { role: 'HR', write: true }),
  saveMerch: A_(saveMerch_, { role: 'HR', write: true }),
  productModules: A_(productModules_, { role: 'Training' }),
  saveModule: A_(saveModule_, { role: 'Training', write: true }),
  addBrand: A_(addBrand_, { role: 'Admin', write: true }),
  productMatrix: A_(productMatrix_),
  recordTraining: A_(recordTraining_, { role: 'Training', write: true }),
  deleteTrainingRec: A_(deleteTrainingRec_, { role: 'Training', write: true }),
  personProduct: A_(personProduct_),
  addHistory: A_(addHistory_, { role: 'Manager', write: true }),
  report: A_(report_, { role: 'Training' }),
  ceoReport: A_(ceoReport_, { role: 'Manager' }),
  home: A_(home_),
  forgotPassword: A_(forgotPassword_, { pub: true }),
  myTeam: A_(myTeam_),
  leadDash: A_(leadDash_),
  reportPunch: A_(reportPunch_, { write: true }),
  otRequest: A_(otRequest_, { write: true }),
  otDecide: A_(otDecide_, { write: true }),
  otCancel: A_(otCancel_, { write: true }),
  otList: A_(otList_),
  closePunchReport: A_(closePunchReport_, { role: 'HR', write: true }),
  stores: A_(stores_, { role: 'HR' }),
  saveStore: A_(saveStore_, { role: 'HR', write: true }),
  saveRoster: A_(saveRoster_, { role: 'HR', write: true }),
  endRoster: A_(endRoster_, { role: 'HR', write: true }),
  tasks: A_(tasks_),
  startChecklist: A_(startChecklist_, { role: 'HR', write: true }),
  updateTask: A_(updateTask_, { write: true }),
  docRecords: A_(docRecords_),
  saveDocRecord: A_(saveDocRecord_, { role: 'HR', write: true }),
  uploadRecordFile: A_(uploadRecordFile_, { role: 'HR', write: true }),
  cases: A_(cases_, { role: 'Manager' }),
  saveCase: A_(saveCase_, { role: 'Manager', write: true }),
  myCases: A_(myCases_),
  uploadCaseFile: A_(uploadCaseFile_, { role: 'Manager', write: true }),
  explainCase: A_(explainCase_, { write: true }),
  bir2316: A_(bir2316_, { role: 'Manager' }),
  inbox: A_(inbox_, { role: 'Training' }),
  bundle: A_(bundle_),
  sync: A_(sync_),
  removePhoto: A_(removePhoto_, { write: true })
};
Object.keys(ACTION_AREA).forEach(function (k) { if (ACTIONS[k]) ACTIONS[k].area = ACTION_AREA[k]; });
// These stay Manager-and-up even inside their area: deleting someone's leave, a request or a survey, and closing a follow-up.
['deleteLeave', 'deleteRequest', 'deleteSurvey', 'closeFollowUp'].forEach(function (k) { if (ACTIONS[k]) ACTIONS[k].keepRole = true; });

// ===========================================================================
// SHEET ACCESS
// ===========================================================================

function ss_() { return SpreadsheetApp.getActive(); }

function tbl_(name) {
  var key = 't:' + name;
  if (MEMO[key]) return MEMO[key];
  if (FAST && !NO_TAB_CACHE[name]) { var hit = tabGet_(name); if (hit) { MEMO[key] = hit; return hit; } }
  var sh = ss_().getSheetByName(name);
  if (!sh) fail_('Missing tab “' + name + '”. Run HR System → Repair → Set up / repair tabs.');
  var lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
  if (lastRow < 1 || lastCol < 1) fail_('Tab “' + name + '” has no header row. Run setup.');
  var rng = sh.getRange(1, 1, lastRow, lastCol), t0 = Date.now();
  var vals = rng.getValues();
  var headers = vals[0].map(function (h) { return String(h).trim(); });
  var needDisp = name === 'Settings' || headers.some(function (h) { return TIME_COLS[h]; });
  var disp = needDisp && lastRow > 1 ? rng.getDisplayValues() : null;
  var rows = [];
  for (var r = 1; r < vals.length; r++) {
    var o = { _row: r + 1, _raw: vals[r] }, any = false;
    for (var c = 0; c < headers.length; c++) {
      var h = headers[c];
      if (!h || headers.indexOf(h) !== c) continue; // a repeated header never overwrites the first column of that name
      var v = (disp && (TIME_COLS[h] || name === 'Settings')) ? disp[r][c] : vals[r][c];
      v = norm_(h, v);
      if (v !== '') any = true;
      o[h] = v;
    }
    if (any) rows.push(o);
  }
  var t = { name: name, sh: sh, headers: headers, rows: rows };
  MEMO[key] = t;
  if (FAST && !NO_TAB_CACHE[name]) tabPut_(name, headers, rows, t0);
  return t;
}

function tabGet_(name) {
  try {
    var c = CacheService.getScriptCache(), n = +(c.get('T:' + name) || 0);
    if (!n) return null;
    var keys = []; for (var i = 0; i < n; i++) keys.push('T:' + name + ':' + i);
    var got = c.getAll(keys), json = '';
    for (var j = 0; j < n; j++) { if (got[keys[j]] === undefined || got[keys[j]] === null) return null; json += got[keys[j]]; }
    var d = JSON.parse(json), t = { name: name, headers: d.h, rows: d.r, cached: true };
    Object.defineProperty(t, 'sh', { get: function () { return ss_().getSheetByName(name); } });
    return t;
  } catch (x) { return null; }
}
function tabPut_(name, headers, rows, t0) {
  try {
    if (+(CacheService.getScriptCache().get('D:' + name) || 0) >= t0) return; // a write landed while we were reading; don't cache a stale copy
    var json = JSON.stringify({ h: headers, r: rows.map(function (o) { var c = {}; for (var k in o) if (k !== '_raw') c[k] = o[k]; return c; }) });
    var n = Math.ceil(json.length / TAB_CHUNK); if (n > TAB_MAX) return;
    var put = {}; for (var i = 0; i < n; i++) put['T:' + name + ':' + i] = json.slice(i * TAB_CHUNK, (i + 1) * TAB_CHUNK);
    var c = CacheService.getScriptCache(); c.putAll(put, TAB_TTL); c.put('T:' + name, String(n), TAB_TTL);
  } catch (x) { }
}
function tabDrop_(name) { try { var c = CacheService.getScriptCache(); c.remove('T:' + name); c.put('D:' + name, String(Date.now()), 900); } catch (x) { } }
function dropAllTabs_() { try { CacheService.getScriptCache().removeAll(ss_().getSheets().map(function (sh) { return 'T:' + sh.getName(); })); } catch (x) { } }
/** Simple trigger: typing in the Sheet drops that tab's cached copy so the portal shows it right away. */
function onEdit(e) { try { var n = e.range.getSheet().getName(); tabDrop_(n); PropertiesService.getScriptProperties().setProperty('V:' + n, newVer_()); } catch (x) { } }

// ===========================================================================
// SYNC: the browser keeps its own copy of the rows this person may see and works out every page itself.
// Each tab has a version. A sync sends only tabs whose version changed; a save sends back the rows it touched.
// ===========================================================================
var SYNC_TABS = Object.keys(SCHEMA).filter(function (n) { return n !== 'Activity'; }); // the activity log stays on Google: Admins read it there
var BUMP = {}, TOUCH = {};
// Whose rows someone may see in a tab can depend on other tabs (a payslip shows once its run is final).
var DEPS = { Payslips: ['PayrollRuns'], Evaluations: ['PeerReviews'], PeerReviews: ['Evaluations'], EvalScores: ['Evaluations', 'PeerReviews'] };
function newVer_() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 5); }
function props_() { return memo_('props', function () { return PropertiesService.getScriptProperties().getProperties(); }); }
function ver_(name) { var p = props_(); return (p['V:' + name] || '0') + '.' + (p['V:*'] || '0'); }
function effVer_(name) { return [name].concat(DEPS[name] || []).map(ver_).join('|'); }
function effVers_() { var o = {}; SYNC_TABS.forEach(function (n) { o[n] = effVer_(n); }); return o; }
function touch_(name, row) { var t = TOUCH[name] || (TOUCH[name] = { full: false, rows: {} }); if (row === undefined) t.full = true; else t.rows[row] = 1; }
function flushVers_() {
  var names = Object.keys(BUMP); if (!names.length) return;
  var v = newVer_(), put = {}; names.forEach(function (n) { put['V:' + n] = v; });
  PropertiesService.getScriptProperties().setProperties(put); delete MEMO.props; BUMP = {};
}
/** Menu: every open portal reloads all its data on its next sync. For edits pasted in bulk or made by another tool. */
function refreshPortal() { bumpAll_(); dropAllTabs_(); try { SpreadsheetApp.getUi().alert('Done. Everyone’s portal reloads its data within two minutes.'); } catch (x) { } }
/** Setup, archiving and the demo data rewrite tabs wholesale: every device reloads everything. */
function bumpAll_() { try { PropertiesService.getScriptProperties().setProperty('V:*', newVer_()); delete MEMO.props; } catch (x) { } }

/** What this person may see. Ranks: Employee 1, Training 2, Associate 3, Manager 4, Admin 5. */
function scope_(user) {
  return memo_('scope:' + user.empId, function () {
    var me = user.empId, rank = ROLE_RANK[user.role] || 1, down = downline_(me), t = today_(), direct = {};
    people_().forEach(function (p) { if (p.SupervisorID === me && isActive_(p, t)) direct[p.EmpID] = 1; });
    var mine = function (id) { return id === me || !!down[id]; };
    var A = myAreas_(user), c = { me: me, rank: rank, down: down, direct: direct, mine: mine, a: A };
    // Evaluations: their own once released; their direct reports' in full (they write them); deeper reports' once released;
    // the basics of any evaluation they were asked to give feedback on.
    c.evFull = {}; c.evAnon = {}; c.evPeer = {}; c.peerRows = {};
    if (!A.evals) {
      rows_('Evaluations').forEach(function (v) {
        if (!v.EvalID) return;
        var rel = v.Status === 'Final' && v.Released === 'Y';
        if (direct[v.EmpID] || (v.DecideBy && v.DecideBy === me)) c.evFull[v.EvalID] = 1;
        else if (rel && mine(v.EmpID)) c.evAnon[v.EvalID] = 1;
      });
      rows_('PeerReviews').forEach(function (p) { if (p.PeerID && p.ReviewerID === me) { c.evPeer[p.EvalID] = 1; c.peerRows[p.PeerID] = 1; } });
    }
    c.sig = [me, rank, Object.keys(down).sort().join(','), Object.keys(direct).sort().join(','), Object.keys(c.evFull).length, AREAS.map(function (x) { return A[x.key] ? 1 : 0; }).join('')].join('/');
    return c;
  });
}
var EV_META = ['EvalID', 'EmpID', 'Type', 'PeriodFrom', 'PeriodTo', 'EvalDate', 'Status', 'Released', 'ReleasedAt', 'AcknowledgedAt', 'EvaluatorID'];
var DIR_COLS = ['EmpID', 'FirstName', 'MiddleName', 'LastName', 'SupervisorID', 'PortalRole', 'EmploymentStatus', 'HireDate', 'SeparationDate'];
var TEAM_HIDE = ['TIN', 'SSS', 'PhilHealth', 'PagIBIG', 'BankName', 'BankAccount', 'Address', 'EmergencyContact', 'EmergencyPhone', 'Notes'];
var EVERYONE_TABS = { Sites: 1, RequiredDocs: 1, LeaveTypes: 1, Holidays: 1, EvalCriteria: 1, EvalPeriods: 1, TaxTable: 1, Settings: 1, Courses: 1, ChecklistItems: 1, Stores: 1, ProductModules: 1 };
function blankCols_(o, cols) { cols.forEach(function (k) { if (k in o) o[k] = ''; }); return o; }
function keepCols_(o, cols) { var x = { _row: o._row }; cols.forEach(function (k) { if (k in o) x[k] = o[k]; }); return x; }
/** One tab, cut down to what this person may see. Rows keep their sheet row number (_row) so saves can patch them. */
function scopeTab_(name, c) {
  var rows = rows_(name), r = c.rank, A = c.a, out = [];
  var copy = function (o) { var x = {}; for (var k in o) if (k !== '_raw') x[k] = o[k]; return x; };
  var finalRuns = null, runOk = function (id) { if (!finalRuns) { finalRuns = {}; rows_('PayrollRuns').forEach(function (x) { if (shown_(x)) finalRuns[x.RunID] = 1; }); } return !!finalRuns[id]; };
  rows.forEach(function (o0) {
    var o = copy(o0), id = o.EmpID;
    if (EVERYONE_TABS[name]) return out.push(o);
    switch (name) {
      case 'Employees':
        o.PasswordHash = o.PasswordHash ? 'set' : ''; o.PasswordSalt = '';
        delete o.BankName; delete o.BankAccount; // bank details are kept outside the system, even if old columns remain in the Sheet
        if (A.people || A.records || id === c.me) return out.push(o);
        if (c.down[id]) { blankCols_(o, TEAM_HIDE); o.DriveFolderURL = o.DriveFolderURL ? 'set' : ''; return out.push(o); }
        var d = keepCols_(o, DIR_COLS); d.PasswordHash = o.PasswordHash; return out.push(d);
      case 'History':
        if (A.pay || id === c.me) return out.push(o);
        return out.push(blankCols_(o, ['BasicRate', 'Allowance']));
      case 'Photos':
        if (id !== c.me) o.Photo = '';
        return out.push(o);
      case 'Punches':
        if (A.attendance || A.people || id === c.me) out.push(o); return;
      case 'OTRequests': // the people on it, their leads, whoever asked or approves, and HR
        if (A.attendance || A.pay || c.mine(id) || o.RequestedBy === c.me || o.ApproverID === c.me) out.push(o); return;
      case 'PunchReports':
        if (A.attendance || c.mine(id) || o.ReportedBy === c.me) out.push(o); return;
      case 'LeaveRequests': case 'LeaveAdjustments': case 'Attendance': case 'Absences':
        if (!(A.people || A.leave || A.attendance || c.mine(id))) return;
        if (name === 'LeaveRequests' && !A.leave && id !== c.me && privLv_(o.LeaveCode)) { o.LeaveCode = 'Leave'; o.Reason = ''; o.DecisionNote = ''; o.MgrNote = ''; }
        if (name === 'LeaveAdjustments' && !A.leave && id !== c.me && privLv_(o.LeaveCode)) return;
        out.push(o); return;
      case 'TrainingPlan': case 'Roster':
        if (A.people || A.training || A.stores || c.mine(id)) out.push(o); return;
      case 'Merchandisers':
        if (A.people || A.stores || c.mine(o.MerchID)) out.push(o); return;
      case 'MerchReports':
        if (A.people || A.stores || c.mine(o.EmpID)) out.push(o); return;
      case 'ProductTraining':
        if (A.people || A.training || c.mine(o.PersonID)) out.push(o); return;
      case 'Tasks':
        if (A.records || c.mine(id)) out.push(o); return;
      case 'DocRecords':
        if (A.records || id === c.me) out.push(o); return;
      case 'LeaveYearEnd':
        if (A.pay) return out.push(o);
        if (c.mine(id)) out.push(blankCols_(o, ['Amount'])); return;
      case 'PayrollRuns':
        if (A.pay) return out.push(o);
        if (shown_(o)) out.push(blankCols_(o, ['TotalGross', 'TotalNet', 'CreatedBy', 'Notes', 'ReleasedBy'])); return;
      case 'Payslips':
        if (A.pay || (id === c.me && runOk(o.RunID))) out.push(o); return;
      case 'Evaluations':
        if (A.evals || c.evFull[o.EvalID] || c.evAnon[o.EvalID]) return out.push(o);
        if (id === c.me && o.Status === 'Final' && o.Released === 'Y') return out.push(blankCols_(o, EV_FLOW_));
        // HR staff see that an evaluation exists and where it stands (for due dates), never its scores or words.
        if (A.people || A.evalopen) return out.push(keepCols_(o, EV_META));
        if (c.evPeer[o.EvalID]) out.push(keepCols_(o, ['EvalID', 'EmpID', 'Type', 'PeriodFrom', 'PeriodTo', 'Status', 'Released'])); return;
      case 'PeerReviews':
        if (A.evals || c.evFull[o.EvalID] || c.peerRows[o.PeerID]) return out.push(o);
        var own = id === c.me && evRel_(o.EvalID);
        if ((own || c.evAnon[o.EvalID]) && o.Status === 'Submitted') out.push(blankCols_(o, ['ReviewerID', 'RequestedBy'])); return;
      case 'SelfReviews': // the employee's own; HR; and their managers once it's submitted
        if (A.evals || id === c.me || (c.down[id] && o.Status === 'Submitted')) out.push(o); return;
      case 'EvalScores':
        if (A.evals || c.evFull[o.EvalID] || c.evAnon[o.EvalID] || c.peerRows[o.EvalID] || scoreVisible_(o.EvalID, c)) out.push(o); return;
      case 'PayAdjustments': case 'Loans': case 'Remittances':
        if (A.pay) out.push(o); return;
      case 'ChangeLog':
        if (A.history) out.push(o); return;
      case 'Reminders':
        if (A.records) out.push(o); return;
      case 'Incidents':
        if (A.cases) return out.push(o);
        if (id === c.me && caseShared_(o)) out.push(caseForEmp_(o)); return; // the employee's copy: only what was served on them
      case 'Requests':
        if (A.leave || id === c.me) out.push(o); return;
      case 'SurveyDone':
        if (A.surveys || id === c.me) out.push(o); return;
      case 'Memos':
        if (A.memos || memoMine_(o, c.me)) out.push(o); return;
      case 'MemoAcks': // leads see whether their own team acknowledged
        if (A.memos || c.mine(id)) out.push(o); return;
      case 'Surveys':
        if (A.surveys) return out.push(o);
        if (o.Status === 'Open') out.push(blankCols_(o, ['FormURL', 'CreatedBy'])); return;
      default:
        if (c.rank >= 5) out.push(o); // anything not listed above: Admins only
    }
  });
  return out;
}
function evRel_(evalId) { return memo_('rel', function () { var m = {}; rows_('Evaluations').forEach(function (v) { if (v.Status === 'Final' && v.Released === 'Y') m[v.EvalID] = v.EmpID; }); return m; })[evalId]; }
/** Scores on someone's own released evaluation, and the submitted peer scores that go with any evaluation they can read. */
function scoreVisible_(key, c) {
  var m = memo_('sv:' + c.me, function () {
    var ok = {}, rel = {};
    rows_('Evaluations').forEach(function (v) { if (v.Status === 'Final' && v.Released === 'Y' && v.EmpID === c.me) { ok[v.EvalID] = 1; rel[v.EvalID] = 1; } });
    rows_('PeerReviews').forEach(function (p) { if (p.Status === 'Submitted' && (rel[p.EvalID] || c.evAnon[p.EvalID] || c.evFull[p.EvalID])) ok[p.PeerID] = 1; if (c.evFull[p.EvalID]) ok[p.PeerID] = 1; });
    return ok;
  });
  return !!m[key];
}
function tabHead_(name) { return tbl_(name).headers; }

function sync_(req, user) {
  var c = scope_(user), have = req.vers || {}, full = req.sig !== c.sig, out = { vers: {}, tabs: {}, sig: c.sig };
  SYNC_TABS.forEach(function (n) {
    var v = effVer_(n); out.vers[n] = v;
    if (!full && have[n] === v) return;
    out.tabs[n] = { h: tabHead_(n), r: scopeTab_(n, c) };
  });
  out.cal = calEvents_(); // the company calendar shows on everyone's Home and My leaves
  out.user = userInfo_(emp_(user.empId));
  return out;
}

/** After a save: the touched rows (or whole tabs), cut to what this person may see, with the version they apply on top of. */
function patch_(user, before) {
  delete MEMO.props; Object.keys(MEMO).forEach(function (k) { if (k.indexOf('t:') !== 0) delete MEMO[k]; });
  var c = scope_(user), out = {}, names = Object.keys(TOUCH);
  SYNC_TABS.forEach(function (n) { if (!TOUCH[n] && (DEPS[n] || []).some(function (d) { return TOUCH[d]; })) touch_(n); });
  Object.keys(TOUCH).forEach(function (n) {
    if (!SCHEMA[n]) return;
    delete MEMO['t:' + n];
    var rows = scopeTab_(n, c), t = TOUCH[n], p = { v: effVer_(n), prev: before[n] };
    if (t.full) { p.h = tabHead_(n); p.full = rows; }
    else {
      var want = t.rows, got = {};
      p.set = rows.filter(function (r) { if (want[r._row]) { got[r._row] = 1; return true; } return false; });
      p.gone = Object.keys(want).map(Number).filter(function (k) { return !got[k]; });
    }
    out[n] = p;
  });
  return { tabs: out, sig: c.sig };
}

/** A comma-separated list of job levels from Settings, lower-cased. 'None' = empty list. */
function locations_() { return String(S_('Locations') || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean); }
function levels_(key) { var v = String(S_(key) || '').trim(); if (/^(none|-)$/i.test(v)) return []; return v.split(',').map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean); }
function noLogin_(e) {
  if (e && e._agency) return true;
  try { var lv = String(summary_(e, false).Level || '').toLowerCase();
    return !!lv && levels_('NoLoginLevels').indexOf(lv) >= 0; } catch (x) { return false; }
}
var NO_LOGIN_MSG = 'Merchandisers don’t log in to People Hub. Your coordinator and HR keep your records.';
function uniq_(a) { var m = {}, o = []; a.forEach(function (x) { if (x && !m[x]) { m[x] = 1; o.push(x); } }); return o; }
function rows_(name) { return tbl_(name).rows; }

/* Dates in the Sheet are shown as mm/dd/yyyy (and mm/dd/yyyy hh:mm for "…At" times). Inside the hub they stay yyyy-mm-dd, so sorting
   and comparing always work; the Sheet holds real dates in that display format, and text dates typed as mm/dd/yyyy are read back the same. */
var DATE_NAMED_ = { From: 1, To: 1, PeriodFrom: 1, PeriodTo: 1, PeriodStart: 1, PeriodEnd: 1, Opens: 1, Closes: 1, PaidOn: 1, ExtendTo: 1, DecisionExtendTo: 1, ExplanationDue: 1, Birthdate: 1 }; // not EligibleFrom: it holds Hire, Regularization or a number of months
function dateKind_(h) { h = String(h || ''); if (/At$/.test(h)) return 'dt'; if (h === 'Date' || /Date$/.test(h) || DATE_NAMED_[h]) return 'd'; return ''; }
var US_FMT_ = { d: 'mm/dd/yyyy', dt: 'mm/dd/yyyy hh:mm' };
function usDate_(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}:\d{2}))?$/.exec(String(iso || '')); return m ? m[2] + '/' + m[3] + '/' + m[1] + (m[4] ? ' ' + m[4] : '') : iso; }
function norm_(h, v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') { var us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?: (\d{1,2}):(\d{2}))?$/.exec(v.trim());
    if (us) { var iso = us[3] + '-' + pad2_(us[1]) + '-' + pad2_(us[2]); if (isIso_(iso)) return iso + (us[4] ? ' ' + pad2_(us[4]) + ':' + us[5] : ''); } }
  if (TIME_COLS[h]) { var s = String(v).trim(); return normTime_(s) || s; }
  if (h === 'Type' && typeof v === 'string' && /^\s*new hire probation\s*$/i.test(v)) return 'New Hire Probation'; // older rows were saved in lower case
  if (v instanceof Date) return /At$/.test(h) ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd HH:mm') : Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  if (TEXT_COLS[h]) return String(v).trim();
  if (typeof v === 'string') return v.trim();
  return v;
}

function dirty_(name) { FAST = false; BUMP[name] = 1; tabDrop_(name); delete MEMO['t:' + name]; delete MEMO.people; delete MEMO.settings; delete MEMO.perms; delete MEMO.holidays; delete MEMO.holidaysOff; delete MEMO.roster; delete MEMO.curr; delete MEMO.currA; delete MEMO.pbest; }

function cellOut_(name, h, v) { return name === 'Settings' && h === 'Value' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? usDate_(v) : v; }
function toRow_(t, o) { return t.headers.map(function (h) { return h && o[h] !== undefined && o[h] !== null ? cellOut_(t.name, h, o[h]) : ''; }); }

function append_(name, objs) {
  if (!objs.length) return;
  var t = tbl_(name);
  var data = objs.map(function (o) { return toRow_(t, o); }), at = t.sh.getLastRow() + 1;
  t.sh.getRange(at, 1, data.length, t.headers.length).setValues(data);
  for (var i = 0; i < data.length; i++) touch_(name, at + i);
  dirty_(name);
}

function update_(name, row, changes) {
  var t = tbl_(name), key = t.headers[0];
  if (row && key && row[key] !== undefined && row[key] !== '') { // the row number may come from the cache: make sure it still holds this record
    var at = norm_(key, t.sh.getRange(row._row, 1, 1, 1).getValues()[0][0]);
    if (String(at) !== String(row[key])) {
      delete MEMO['t:' + name]; tabDrop_(name); var keep = FAST; FAST = false;
      var fresh = tbl_(name).rows.filter(function (r) { return String(r[key]) === String(row[key]); })[0]; FAST = keep;
      if (!fresh) fail_('That record changed while you were editing. Reload and try again.');
      row._row = fresh._row; t = tbl_(name);
    }
  }
  Object.keys(changes).forEach(function (k) {
    var c = t.headers.indexOf(k);
    if (c < 0) fail_('Column “' + k + '” is missing from ' + name + '. Run setup.');
    t.sh.getRange(row._row, c + 1).setValue(cellOut_(name, k, changes[k]));
  });
  touch_(name, row._row);
  dirty_(name);
}

/** Keeps rows where keep(row) is true, adds `add`, rewrites the body in one write. */
function rewrite_(name, keep, add) {
  dirty_(name);
  var t = tbl_(name);
  var width = t.headers.length;
  var kept = t.rows.filter(keep).map(function (r) {
    var raw = r._raw.slice(0, width);
    while (raw.length < width) raw.push('');
    return raw;
  });
  var all = kept.concat(add.map(function (o) { return toRow_(t, o); }));
  var oldBody = t.sh.getLastRow() - 1;
  if (all.length) t.sh.getRange(2, 1, all.length, width).setValues(all);
  if (oldBody > all.length) t.sh.getRange(all.length + 2, 1, oldBody - all.length, width).clearContent();
  touch_(name);
  dirty_(name);
}

function memo_(k, fn) { if (!(k in MEMO)) MEMO[k] = fn(); return MEMO[k]; }

function settings_() {
  return memo_('settings', function () {
    var m = {};
    SETTINGS_DEFAULTS.forEach(function (d) { m[d[0]] = d[1]; });
    rows_('Settings').forEach(function (r) { if (r.Key && r.Value !== '') m[r.Key] = String(r.Value).trim(); });
    return m;
  });
}
/* ---------- Company-closed days from Google Calendar ----------
   All-day events titled like Settings → ClosedDayTitle ("Acacia Closed") on the CalendarId calendars become Holidays rows
   with Type Closed, so leave, absences, the attendance sheet and payroll all see them. Rows for dates in a finalized payroll
   are left alone; a holiday already on that date wins. Runs about hourly from the outbox trigger, and when HR opens the
   attendance sheet. */
function syncClosed_(req, user) {
  var props = PropertiesService.getScriptProperties(), last = +(props.getProperty('CLOSED_SYNC') || 0);
  if (!(req && req.force) && Date.now() - last < 10 * 60 * 1000) return { skipped: true };
  var r = syncClosedRun_(); props.setProperty('CLOSED_SYNC', String(Date.now())); return r;
}
function syncClosedRun_() {
  var ids = String(S_('CalendarId') || '').split(/[,\s]+/).filter(Boolean), title = String(S_('ClosedDayTitle') || '').trim().toLowerCase();
  if (!ids.length || !title) return { added: 0, removed: 0, note: 'No calendar or ClosedDayTitle in Settings.' };
  var t = today_(), from = addDays_(t, -60), to = addDays_(t, 400), want = {}, ok = false;
  ids.forEach(function (cid) {
    try { var gc = CalendarApp.getCalendarById(cid); if (!gc) return; ok = true;
      gc.getEvents(D_(from), D_(addDays_(to, 1))).forEach(function (ev) {
        if (!ev.isAllDayEvent() || String(ev.getTitle()).trim().toLowerCase().indexOf(title) < 0) return;
        var s0 = Utilities.formatDate(ev.getAllDayStartDate(), TZ, 'yyyy-MM-dd'), e0 = addDays_(Utilities.formatDate(ev.getAllDayEndDate(), TZ, 'yyyy-MM-dd'), -1);
        dayList_(s0, e0 < s0 ? s0 : e0).forEach(function (d) { if (d >= from && d <= to) want[d] = String(ev.getTitle()).trim(); });
      });
    } catch (x) { }
  });
  if (!ok) return { added: 0, removed: 0, note: 'Couldn’t open the calendar.' };
  var rows = rows_('Holidays'), other = {}, have = {};
  rows.forEach(function (h) { if (!isIso_(h.Date)) return; if (/closed/i.test(h.Type)) have[h.Date] = h; else other[h.Date] = 1; });
  var gone = Object.keys(have).filter(function (d) { return d >= from && d <= to && !want[d]; }); // past cutoffs are put right by catch-ups
  var add = Object.keys(want).filter(function (d) { return !have[d] && !other[d]; }).sort();
  if (gone.length) { var g = {}; gone.forEach(function (d) { g[d] = 1; }); rewrite_('Holidays', function (h) { return !(/closed/i.test(h.Type) && g[h.Date]); }, []); }
  if (add.length) append_('Holidays', add.map(function (d) { return { Date: d, Name: want[d], Type: 'Closed', Observed: 'Y' }; }));
  return { added: add.length, removed: gone.length };
}
/* ---------- Activity log: every save, who made it, about whom ----------
   Written straight to the Activity tab (not synced to browsers). The person page, payroll runs and System health read it. */
function serverOnly_() { } // the browser's copy swaps this for SERVER(), so reads that need Google run there
var QUIET_ACTS_ = { logout: 1 };
function actLabel_(action, req, d) {
  var dt = function (x) { return isIso_(x) ? ld_(x) : ''; }, n = function (k, one, many) { return k + ' ' + (k === 1 ? one : many); };
  var L = {
    updateProfile: function () { var k = d && d.fields ? d.fields : Object.keys(req.fields || {}); return k.length ? 'Edited ' + k.join(', ') : 'Saved with no changes'; },
    addEmployee: 'Added a new employee', addHistory: 'Added a role or pay change', fixRole: 'Corrected a role record', deleteHistory: 'Deleted a role or pay entry',
    fileLeave: function () { return (req.empId && req.empId !== (d && d.EmpID) ? 'Logged ' : 'Filed ') + 'leave ' + dt(req.start) + (req.end && req.end !== req.start ? ' to ' + dt(req.end) : ''); },
    decideLeave: function () { return String(req.decision || 'Decided').replace(/ed$/, 'ed') + ' a leave request'; }, cancelLeave: 'Cancelled a leave request', editLeave: 'Changed a leave request',
    shortenLeave: function () { return 'Shortened leave to end ' + dt(req.end); }, deleteLeave: 'Deleted a leave request', reopenLeave: 'Reopened a leave request',
    logAbsence: function () { return 'Logged ' + String(req.kind || 'Absent').toLowerCase().replace('absent', 'an absence') + ' on ' + dt(req.date) + (req.dateTo && req.dateTo !== req.date ? ' to ' + dt(req.dateTo) : ''); },
    deleteAbsence: 'Removed an absence, late or undertime',
    logExtra: function () { return 'Logged ' + ({ ot: 'overtime', regular: 'regular holiday work', special: 'special day work', rest: 'day-off work', earning: 'an earning', deduction: 'a deduction' }[req.type] || 'extra pay') + ' on ' + dt(req.date); },
    deleteExtra: 'Removed a pay entry',
    cutoffApply: function () { return 'Marked ' + n((d && d.done) || 0, 'day', 'days') + ' as ' + ({ Absent: 'absent', Late: 'late', Undertime: 'undertime', leave: 'leave', ot: 'overtime', worked: 'holiday or day-off work' }[req.mark] || req.mark) + ' on the attendance sheet'; },
    cutoffClear: function () { return 'Cleared ' + n((d && d.cleared) || 0, 'mark', 'marks') + ' on the attendance sheet'; },
    computePayroll: function () { return 'Computed ' + (req.type === 'Test' ? 'a test' : req.type === '13th Month' ? 'the 13th month' : 'the') + ' payroll for ' + dt(req.start) + ' to ' + dt(req.end); },
    finalizePayroll: 'Finalized payroll and released payslips', reopenPayroll: 'Reopened a finalized payroll', deleteRun: 'Deleted a payroll run',
    savePayRules: 'Changed the pay rules', saveTaxTable: 'Changed the tax table', saveYearEnd: 'Saved year-end leave payouts', importAttendance: 'Uploaded attendance',
    saveEval: 'Saved an evaluation', releaseEval: 'Released an evaluation', reopenEval: 'Reopened an evaluation', deleteEval: 'Deleted an evaluation', acknowledgeEval: 'Acknowledged their evaluation',
    saveCase: 'Saved a case', deleteCase: 'Deleted a case', closeFollowUp: 'Closed a follow-up',
    resetPassword: 'Reset a password', changePassword: 'Changed their password', sendReminder: 'Sent a reminder email',
    uploadRecordFile: 'Uploaded a file', saveDocRecord: 'Saved a 201 record', uploadPhoto: 'Changed a photo', removePhoto: 'Removed a photo',
    fileRequest: 'Sent a request to HR', handleRequest: function () { return 'Marked a request ' + String(req.status || '').toLowerCase(); }, deleteRequest: 'Deleted a request',
    saveLoan: function () { return req.loanId ? (req.status === 'Stopped' ? 'Stopped a loan deduction' : req.status === 'Active' ? 'Resumed a loan deduction' : 'Changed a loan') : 'Added ' + String(req.kind || 'a loan').toLowerCase().replace(/^(sss|pag-ibig)/i, function (m) { return m.toUpperCase().replace('PAG-IBIG', 'Pag-IBIG'); }); },
    deletePerson: function () { return 'Deleted ' + ((d && d.name) || req.empId) + '’s record'; }, deleteStore: function () { return 'Deleted the store ' + ((d && d.name) || ''); },
    editHistory: 'Corrected a role or pay entry', saveLeaveAdj: function () { return (req.row ? 'Corrected' : 'Added') + ' a leave balance adjustment'; }, deleteLeaveAdj: 'Deleted a leave balance adjustment',
    deleteRoster: 'Deleted a store assignment', saveCourse: function () { return (req.course && req.course.CourseID ? 'Changed' : 'Added') + ' a course'; }, deleteCourse: function () { return 'Deleted the course ' + ((d && d.name) || ''); },
    saveHoliday: function () { return (req.row ? 'Changed' : 'Added') + ' the holiday ' + (req.name || ''); }, deleteHoliday: 'Deleted a holiday', deleteModule: function () { return 'Deleted the product module ' + ((d && d.name) || ''); },
    deleteLoan: 'Deleted a loan', saveRemit: function () { return 'Recorded the ' + req.agency + ' payment for ' + req.month; }, deleteRemit: function () { return 'Removed the ' + req.agency + ' payment for ' + req.month; },
    uploadMedCert: 'Uploaded a medical certificate', setMedCert: 'Updated a medical certificate', syncClosed: function () { return 'Updated company-closed days from the calendar'; }
  }[action];
  if (typeof L === 'function') return L();
  if (L) return L;
  return action.replace(/([A-Z])/g, ' $1').replace(/^./, function (c) { return c.toUpperCase(); }).replace(/ ([A-Z])/g, function (m, c) { return ' ' + c.toLowerCase(); });
}
function logActivity_(action, req, user, data) {
  if (QUIET_ACTS_[action] || (action === 'syncClosed' && !(data && (data.added || data.removed)))) return;
  var sh = ss_().getSheetByName('Activity'); if (!sh) return;
  var d = data && typeof data === 'object' ? data : {}, emp = req.empId || d.EmpID || '';
  var find = function (tab, key, val) { try { var r = rows_(tab).filter(function (x) { return x[key] === val; })[0]; return r ? r.EmpID : ''; } catch (x) { return ''; } };
  if (!emp && req.reqId) emp = find('LeaveRequests', 'ReqID', req.reqId);
  if (!emp && req.evalId) emp = find('Evaluations', 'EvalID', req.evalId);
  if (!emp && req.caseId) emp = find('Incidents', 'CaseID', req.caseId);
  if (!emp && req.requestId) emp = find('Requests', 'RequestID', req.requestId);
  if (action === 'changePassword' || action === 'acknowledgeEval' || action === 'fileRequest') emp = emp || user.empId;
  var ref = req.runId || (d.run && d.run.RunID) || req.reqId || req.evalId || req.caseId || req.requestId || '';
  sh.appendRow([now_(), user.empId, action, actLabel_(action, req, d).slice(0, 300), emp, ref]);
}
/** Recent activity, newest first: about one person (empId), one record (ref), or everything. Admins and HR managers. */
function activity_(req, user) {
  serverOnly_();
  var sh = ss_().getSheetByName('Activity'); if (!sh || sh.getLastRow() < 2) return { rows: [] };
  var n = Math.min(sh.getLastRow() - 1, 6000), vals = sh.getRange(sh.getLastRow() - n + 1, 1, n, 6).getValues(), names = {};
  people_().forEach(function (p) { names[p.EmpID] = name_(p); });
  var want = Math.min(+req.limit || 30, 500), from = isIso_(req.from) ? req.from : '', to = isIso_(req.to) ? req.to : '', out = [];
  for (var i = vals.length - 1; i >= 0 && out.length < want; i--) {
    var v = vals[i], at = v[0] instanceof Date ? Utilities.formatDate(v[0], TZ, 'yyyy-MM-dd HH:mm') : String(v[0]);
    if (String(v[2]).charAt(0) === '!') continue; // errors live in the health check, not the activity feed
    if (req.empId && v[4] !== req.empId && !(req.byToo && v[1] === req.empId)) continue;
    if (req.ref && String(v[5]) !== String(req.ref)) continue;
    if (from && at.slice(0, 10) < from) break;
    if (to && at.slice(0, 10) > to) continue;
    out.push({ At: at, By: v[1], ByName: names[v[1]] || v[1], Action: v[2], Summary: v[3], EmpID: v[4], Who: names[v[4]] || v[4] || '', Ref: v[5] });
  }
  return { rows: out };
}
/** Sign-ins: everyone who can use the hub, when they first and last signed in, and when they were last active. */
function signins_() {
  serverOnly_();
  var props = PropertiesService.getScriptProperties().getProperties(), t = today_(), ago = addDays_(t, -30);
  return people_().filter(function (e) { return !e._agency && isActive_(e, t) && e.PortalRole !== 'Disabled' && !noLogin_(e); }).map(function (e) {
    var s = summary_(e, false), last = props['LL:' + e.EmpID] || '', seen = props['LS:' + e.EmpID] || last;
    return { EmpID: e.EmpID, Name: name_(e), Department: s.Department || '', Position: s.Position || '', Role: ROLE_SHEET_[role_(e)] || role_(e), First: props['FL:' + e.EmpID] || '', Last: last, Seen: seen > last ? seen : last,
      Status: !last ? 'Never signed in' : (seen > last ? seen : last).slice(0, 10) < ago ? 'Not in 30 days' : 'Active', HasPassword: !!e.PasswordHash };
  }).sort(function (a, b) { var r = { 'Never signed in': 0, 'Not in 30 days': 1, Active: 2 }; return r[a.Status] - r[b.Status] || (a.Name < b.Name ? -1 : 1); });
}
/* ---------- Error log: bugs people actually hit, on the server or in their browser ----------
   Kept in the Activity tab as rows whose Action starts with "!". The same message is logged at most once per 10 minutes. */
function logError_(kind, where, empId, err) {
  var msg = String((err && err.message) || err || 'Unknown error').slice(0, 240), key = 'ERR:' + Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, kind + where + msg)).slice(0, 20);
  var cache = CacheService.getScriptCache(); if (cache.get(key)) return; cache.put(key, '1', 600);
  var sh = ss_().getSheetByName('Activity'); if (!sh) return;
  var stack = String((err && err.stack) || '').split('\n').slice(1, 3).map(function (x) { return x.trim(); }).join(' ← ').slice(0, 200);
  sh.appendRow([now_(), empId || '', '!' + kind.toLowerCase(), (kind + ': ' + msg).slice(0, 300), '', String(where || '').slice(0, 80) + (stack ? ' | ' + stack : '')]);
}
function logClientError_(req, user) {
  serverOnly_();
  logError_('Browser', String(req.where || '').slice(0, 80), user.empId, { message: String(req.message || ''), stack: '\n' + String(req.stack || '').slice(0, 200) });
  return true;
}
function recentErrors_(days) {
  var sh = ss_().getSheetByName('Activity'); if (!sh || sh.getLastRow() < 2) return [];
  var n = Math.min(sh.getLastRow() - 1, 6000), vals = sh.getRange(sh.getLastRow() - n + 1, 1, n, 6).getValues(), since = addDays_(today_(), -days), out = [], names = {};
  people_().forEach(function (p) { names[p.EmpID] = name_(p); });
  for (var i = vals.length - 1; i >= 0; i--) {
    var v = vals[i], at = v[0] instanceof Date ? Utilities.formatDate(v[0], TZ, 'yyyy-MM-dd HH:mm') : String(v[0]);
    if (at.slice(0, 10) < since) break;
    if (String(v[2]).charAt(0) === '!') out.push({ at: at, who: names[v[1]] || v[1] || '', msg: String(v[3]), where: String(v[5]) });
  }
  return out;
}
/* Opens every page's data the way people do, as each kind of user, and lists anything that breaks (a refusal or a "pick a
   date" message is fine; a crash is not). Stops after about 90 seconds and says how far it got. */
function selfTest_() {
  var t0 = Date.now(), t = today_(), ppl = people_().filter(function (e) { return !e._agency && isActive_(e, t) && e.PortalRole !== 'Disabled'; });
  var pick = {}; ppl.forEach(function (e) { var r = role_(e); if (!pick[r]) pick[r] = e; });
  var sup = ppl.filter(function (e) { return role_(e) === 'Employee' && ppl.some(function (p) { return p.SupervisorID === e.EmpID; }); })[0];
  var users = Object.keys(pick).map(function (r) { return pick[r]; }); if (sup && users.indexOf(sup) < 0) users.push(sup);
  var runs = rows_('PayrollRuns').slice().sort(function (a, b) { return a.PeriodEnd < b.PeriodEnd ? 1 : -1; }), run = runs[0] || {};
  var lv = rows_('LeaveRequests')[0] || {}, ev = rows_('Evaluations')[0] || {}, rq = (function () { try { return rows_('Requests')[0] || {}; } catch (x) { return {}; } })();
  var c = +t.slice(8) <= 15 ? [t.slice(0, 8) + '01', t.slice(0, 8) + '15'] : [t.slice(0, 8) + '16', addDays_(isoMonthNext_(t.slice(0, 7)) + '-01', -1)];
  var skip = { logout: 1, health: 1, logError: 1, bundle: 1, docs: 1, doc: 1, medCert: 1, surveyForm: 1, activity: 1 };
  var acts = Object.keys(ACTIONS).filter(function (k) { var a = ACTIONS[k]; return !a.write && !a.pub && !skip[k]; });
  var REPORTS_ = ['directory', 'headcount', 'history', 'roster', 'merchandisers', 'laborCost', 'leaveBalances', 'leaveRequests', 'product', 'reviews', 'expiring', 'cases', 'changes', 'signins'];
  var broken = [], done = 0, total = 0, stopped = false;
  users.forEach(function (e) {
    var u = { empId: e.EmpID, role: role_(e), name: name_(e) }, target = ppl.filter(function (p) { return p.EmpID !== e.EmpID; })[0] || e;
    var base = { empId: target.EmpID, runId: run.RunID, year: +t.slice(0, 4), month: addDays_(t.slice(0, 8) + '01', -1).slice(0, 7), date: t, start: c[0], end: c[1], from: t.slice(0, 8) + '01', to: t,
      reqId: lv.ReqID, evalId: ev.EvalID, requestId: rq.RequestID, limit: 5 };
    var jobs = [];
    acts.forEach(function (k) { if (allowed_(ACTIONS[k], u)) jobs.push([k, base]); });
    jobs.push(['profile', { empId: undefined }], ['leave', { empId: undefined }], ['payslips', { empId: undefined }]);
    if (can_(u, 'reports') && can_(u, 'records')) REPORTS_.forEach(function (r) { jobs.push(['report', { type: r, from: base.from, to: t }]); });
    jobs.forEach(function (j) {
      total++; if (stopped || Date.now() - t0 > 90000) { stopped = true; return; }
      Object.keys(MEMO).forEach(function (k) { if (k.indexOf('t:') !== 0) delete MEMO[k]; });
      try { ACTIONS[j[0]].fn(JSON.parse(JSON.stringify(Object.assign({}, base, j[1]))), u); }
      catch (err) { if (!(err && (err.user || err.auth))) broken.push({ name: j[0] + (j[1].type ? ' · ' + j[1].type : ''), note: 'as ' + u.role + ' (' + u.name + '): ' + String(err && err.message || err).slice(0, 140) }); }
      done++;
    });
  });
  Object.keys(MEMO).forEach(function (k) { if (k.indexOf('t:') !== 0) delete MEMO[k]; });
  return { broken: broken, done: done, total: total, stopped: stopped, users: users.length };
}
/* ---------- System health (Admins): is everything running, and is any data missing or out of place? ----------
   Each check returns ok / warn / bad, a plain sentence, the people or rows involved, and where to fix it. */
/** Remembers which site version each person last used (written only when it changes), so System Health can show who's behind. */
function seenVersion_(empId, pv) {
  if (!/^\d+\.\d+$/.test(pv)) return;
  var c = CacheService.getScriptCache(), k = 'pv:' + empId; if (c.get(k) === pv) return;
  PropertiesService.getScriptProperties().setProperty('PV:' + empId, pv + '|' + now_()); c.put(k, pv, 21600);
}
function verNum_(v) { var p = String(v || '0').split('.'); return (+p[0] || 0) * 1000 + (+(p[1] || 0) || 0); }
function health_(req, user) {
  serverOnly_();
  var out = [], t = today_(), y = +t.slice(0, 4), mo = +t.slice(5, 7);
  var add = function (area, level, title, detail, items, href) { out.push({ area: area, level: level, title: title, detail: detail || '', items: (items || []).slice(0, 200), count: (items || []).length, href: href || '' }); };
  var who = function (e, note) { return { id: e.EmpID, name: name_(e), note: note || '' }; };
  // --- Site version: who is still on an older copy of the page
  try {
    var pvs = PropertiesService.getScriptProperties().getProperties(), seen = [];
    Object.keys(pvs).forEach(function (k) { if (k.indexOf('PV:') !== 0) return; var v = String(pvs[k]).split('|'); seen.push({ id: k.slice(3), v: v[0], at: v[1] || '' }); });
    var newest = String(req.siteVersion || ''); seen.forEach(function (x) { if (verNum_(x.v) > verNum_(newest)) newest = x.v; });
    var behind = seen.filter(function (x) { return verNum_(x.v) < verNum_(newest); }).sort(function (a, b) { return a.at < b.at ? 1 : -1; });
    add('Code', behind.length ? 'warn' : 'ok', behind.length ? behind.length + (behind.length === 1 ? ' person is' : ' people are') + ' on an older version of the site' : 'Everyone who has signed in since versions were added is on ' + (newest || 'the newest version'),
      behind.length ? 'Newest is ' + newest + '. They need to refresh the page (or close and reopen it). The hub also tells them a newer version is ready.' : '',
      behind.map(function (x) { var e = null; try { e = emp_(x.id); } catch (z) { } return { id: x.id, name: e ? name_(e) : x.id, note: 'On ' + x.v + (x.at ? ' · last used ' + ld_(String(x.at).slice(0, 10)) : '') }; }));
  } catch (x) { }
  // --- Code
  var pv = String(req.pageVersion || '');
  add('Code', pv && pv !== CODE_VERSION ? 'bad' : 'ok', pv && pv !== CODE_VERSION ? 'Apps Script and the page are different versions' : 'Apps Script and the page match',
    pv && pv !== CODE_VERSION ? 'Paste the newest Code.gs into Apps Script and deploy it as a new version. Until then, some pages may fail or save the wrong way.' : '',
    pv && pv !== CODE_VERSION ? [{ name: 'Page expects ' + pv, note: 'Apps Script is ' + (CODE_VERSION || 'unstamped') }] : []);
  var ST = selfTest_();
  add('Code', ST.broken.length ? 'bad' : ST.stopped ? 'warn' : 'ok', ST.broken.length ? 'Pages that break when opened' : ST.stopped ? 'Checked ' + ST.done + ' of ' + ST.total + ' pages before time ran out' : 'All ' + ST.done + ' pages open without errors',
    ST.broken.length ? 'Opened every page’s data as each kind of user. These crashed. Send this list to whoever maintains the code.' : ST.stopped ? 'The rest weren’t tested this time. Run the check again.' : 'Opened as ' + ST.users + ' kinds of user.', ST.broken);
  var ERR = recentErrors_(7), srvE = ERR.filter(function (x) { return /^Server/.test(x.msg); }), brE = ERR.filter(function (x) { return !/^Server/.test(x.msg); });
  var errItem = function (x) { return { name: x.msg.replace(/^(Server|Browser): /, '').slice(0, 90), note: x.at.slice(5).replace(' ', ', ') + (x.who ? ' · ' + x.who : '') + (x.where ? ' · ' + x.where.split(' | ')[0] : '') }; };
  add('Code', srvE.length ? 'bad' : 'ok', srvE.length ? srvE.length + ' error' + (srvE.length > 1 ? 's' : '') + ' on Google in the last 7 days' : 'No errors on Google in the last 7 days', srvE.length ? 'Someone tried to do something and the system crashed. Newest first.' : '', srvE.map(errItem));
  add('Code', brE.length ? 'bad' : 'ok', brE.length ? brE.length + ' error' + (brE.length > 1 ? 's' : '') + ' in people’s browsers in the last 7 days' : 'No errors in people’s browsers in the last 7 days', brE.length ? 'A page broke on someone’s screen. Newest first.' : '', brE.map(errItem));
  var ob = +(PropertiesService.getScriptProperties().getProperty('OUTBOX_LAST') || 0), obAge = ob ? Math.round((Date.now() - ob) / 60000) : null;
  // --- System
  var ss = ss_(), missTabs = [], missCols = [], total = 0;
  Object.keys(SCHEMA).forEach(function (n) {
    var sh = ss.getSheetByName(n); if (!sh) { missTabs.push({ name: n }); return; }
    var have = sh.getLastColumn() ? sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String) : [];
    var gone = SCHEMA[n].filter(function (h) { return have.indexOf(h) < 0; }); if (gone.length) missCols.push({ name: n, note: 'missing ' + gone.join(', ') });
    var dupH = have.filter(function (h, i) { return h && have.indexOf(h) !== i; }); if (dupH.length) missCols.push({ name: n, note: 'header used twice: ' + dupH.join(', ') });
    var near = have.filter(function (h) { return h && SCHEMA[n].indexOf(h) < 0 && SCHEMA[n].some(function (x) { return x.toLowerCase() === h.trim().toLowerCase() || x.toLowerCase() === h.replace(/\s+/g, '').toLowerCase(); }); });
    if (near.length) missCols.push({ name: n, note: 'header typed differently: ' + near.map(function (h) { return '“' + h + '”'; }).join(', ') });
    total += sh.getMaxRows() * sh.getMaxColumns();
  });
  add('System', total > 7000000 ? 'warn' : 'ok', total > 7000000 ? 'The Sheet is getting full' : 'The Sheet has room to grow', total > 7000000 ? Math.round(total / 100000) + '% of Google’s 10 million cell limit. Delete empty rows and columns at the bottom and right of big tabs.' : '');
  add('System', missTabs.length || missCols.length ? 'bad' : 'ok', missTabs.length || missCols.length ? 'Sheet tabs or column headers are broken' : 'Every tab and column header is in place',
    missTabs.length || missCols.length ? 'In the Sheet: HR System → Repair → Set up / repair tabs. It adds what’s missing and leaves your data alone.' : '', missTabs.concat(missCols));
  var trig = []; try { trig = ScriptApp.getProjectTriggers().map(function (x) { return x.getHandlerFunction(); }); } catch (x) { }
  var obOk = trig.indexOf('flushOutbox') >= 0 && (obAge === null || obAge <= 15);
  add('System', obOk ? 'ok' : 'bad', trig.indexOf('flushOutbox') < 0 ? 'Emails aren’t being sent' : obAge !== null && obAge > 15 ? 'The background job stopped ' + (obAge > 120 ? Math.round(obAge / 60) + ' hours' : obAge + ' minutes') + ' ago' : 'Emails and hourly upkeep are running',
    trig.indexOf('flushOutbox') < 0 ? 'The every-minute job that sends emails and syncs company-closed days isn’t installed. In the Sheet: HR System → Repair → Set up / repair tabs.' : obOk ? '' : 'It normally runs every minute. Open Apps Script → Executions to see why it’s failing, or re-run setup.');
  var lb = String(S_('LastBackup') || ''), lbd = lb.slice(0, 10), bAge = isIso_(lbd) ? dayList_(lbd, t).length - 1 : null, bProb = String(S_('BackupProblem') || '');
  add('System', trig.indexOf('dailyBackup') < 0 ? 'bad' : bAge === null || bAge > 1 || bProb ? 'warn' : 'ok', trig.indexOf('dailyBackup') < 0 ? 'Daily backup is off' : bAge === null ? 'No backup yet' : bAge > 1 ? 'Last backup was ' + bAge + ' days ago' : bProb ? 'The last backup wasn’t complete' : 'Backed up ' + (bAge ? 'yesterday' : 'today') + ', with every file',
    trig.indexOf('dailyBackup') < 0 ? 'Nothing is being backed up. Turn it on in the Backups card at the top of this page.' : bProb || (bAge > 1 ? 'It should run every night around 2 AM. Open Apps Script → Executions to see why it didn’t.' : lb + (S_('LastFileBackup') ? ' · ' + S_('LastFileBackup') : '')));
  var quota = null; try { quota = MailApp.getRemainingDailyQuota(); } catch (x) { }
  if (quota !== null) add('System', quota < 20 ? 'warn' : 'ok', quota < 20 ? 'Only ' + quota + ' emails left today' : quota + ' emails left today', quota < 20 ? 'Google limits how many emails go out per day. The rest wait in the outbox until tomorrow.' : '');
  var cids = String(S_('CalendarId') || '').split(/[,\s]+/).filter(Boolean), badCal = [];
  cids.forEach(function (c) { try { if (!CalendarApp.getCalendarById(c)) badCal.push({ name: c }); } catch (x) { badCal.push({ name: c, note: x.message }); } });
  if (cids.length) add('System', badCal.length ? 'warn' : 'ok', badCal.length ? 'Can’t open the company calendar' : 'Company calendar connected', badCal.length ? 'Share it with the account that owns the Sheet (See all event details), or fix CalendarId in Settings. Company-closed days won’t update until then.' : '', badCal);
  var cs = +(PropertiesService.getScriptProperties().getProperty('CLOSED_SYNC') || 0), csAge = cs ? Math.round((Date.now() - cs) / 3600000) : null;
  if (cids.length) add('System', csAge === null || csAge > 3 ? 'warn' : 'ok', csAge === null ? 'Company-closed days haven’t synced yet' : csAge > 3 ? 'Company-closed days last synced ' + csAge + ' hours ago' : 'Company-closed days are in sync', csAge === null || csAge > 3 ? 'They sync with the email job. Check that emails are running.' : '');
  var blankSet = ['CompanyName', 'CompanyAddress', 'CompanyPhone', 'CompanyTIN', 'EmailFrom'].filter(function (k) { return !String(S_(k) || '').trim(); }).map(function (k) { return { name: k }; });
  add('System', blankSet.length ? 'warn' : 'ok', blankSet.length ? 'Settings left blank' : 'Company settings are filled in', blankSet.length ? 'Printed on payslips, certificates and the 2316. Fill them in the Settings tab.' : '', blankSet);
  var hol = allHolidays_();
  if (mo >= 10) { var nextY = Object.keys(hol).some(function (k) { return +k.slice(0, 4) === y + 1 && hol[k].Type !== 'Closed'; });
    add('System', nextY ? 'ok' : 'warn', nextY ? (y + 1) + ' holidays are in' : (y + 1) + ' holidays aren’t in yet', nextY ? '' : 'In the Sheet: HR System → Once a year → Add next year’s holidays.'); }
  // --- People
  var rawE = rows_('Employees'), seen = {}, dup = [], blank = [];
  rawE.forEach(function (r) { var id = String(r.EmpID || '').trim(); if (!id) { if (r.FirstName || r.LastName) blank.push({ name: [r.FirstName, r.LastName].join(' '), note: 'row ' + r._row }); return; }
    var k = id.toUpperCase(); if (seen[k]) dup.push({ id: id, name: [r.FirstName, r.LastName].join(' '), note: 'rows ' + seen[k] + ' and ' + r._row }); else seen[k] = r._row; });
  add('People', dup.length || blank.length ? 'bad' : 'ok', dup.length || blank.length ? 'Usernames that are blank or used twice' : 'Every employee has a unique username', dup.length || blank.length ? 'Fix them in the Employees tab (EmpID column). Records attach to people by username.' : '', dup.concat(blank));
  var staff = people_().filter(function (e) { return !e._agency; }), act = staff.filter(function (e) { return isActive_(e, t); }), ids = {};
  people_().forEach(function (e) { ids[String(e.EmpID).toUpperCase()] = e; });
  var noHire = staff.filter(function (e) { return !e.HireDate; }).map(function (e) { return who(e); });
  add('People', noHire.length ? 'bad' : 'ok', noHire.length ? 'No hire date' : 'Everyone has a hire date', noHire.length ? 'Leave, probation and payroll all start from the hire date. Payroll skips them.' : '', noHire, '#/team/people');
  var noRate = act.filter(function (e) { var c = compAsOf_(e, t); return !c || !(num_(c.BasicRate, 0) > 0); }).map(function (e) { return who(e, compAsOf_(e, t) ? 'no pay rate' : 'no role or pay record'); });
  add('People', noRate.length ? 'bad' : 'ok', noRate.length ? 'No pay rate' : 'Everyone has a pay rate', noRate.length ? 'Add a role and pay entry on their page. Payroll skips them until then.' : '', noRate);
  var badSup = act.filter(function (e) { if (!e.SupervisorID) return false; var s = ids[String(e.SupervisorID).toUpperCase()]; return !s || !isActive_(s, t); })
    .map(function (e) { var s = ids[String(e.SupervisorID).toUpperCase()]; return who(e, s ? 'reports to ' + name_(s) + ', who has left' : 'reports to ' + e.SupervisorID + ', who isn’t in the system'); });
  add('People', badSup.length ? 'warn' : 'ok', badSup.length ? 'Reporting to someone who isn’t here' : 'Every supervisor is current', badSup.length ? 'Their leave and evaluations have nobody to go to. Change “Reports to” on their page.' : '', badSup);
  var canLog = act.filter(function (e) { return e.PortalRole !== 'Disabled' && !noLogin_(e); });
  var noPw = canLog.filter(function (e) { return !e.PasswordHash; }).map(function (e) { return who(e); });
  add('People', noPw.length ? 'warn' : 'ok', noPw.length ? 'Can’t sign in yet: no password' : 'Everyone who should can sign in', noPw.length ? 'Give them a password from their page (Reset password).' : '', noPw);
  var noMail = canLog.filter(function (e) { return !String(e.Email || '').trim() && mailBlock_(e) !== 'level' && mailBlock_(e) !== 'off'; }).map(function (e) { return who(e); });
  var mails = {}, badMail = [];
  act.forEach(function (e) { var m = String(e.Email || '').trim().toLowerCase(); if (!m) return; if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m)) badMail.push(who(e, '“' + m + '” isn’t an email address')); else if (mails[m]) badMail.push(who(e, m + ' is also ' + name_(mails[m]) + '’s')); else mails[m] = e; });
  add('People', badMail.length ? 'warn' : 'ok', badMail.length ? 'Email addresses that won’t work' : 'Every email address looks right', badMail.length ? 'Their emails bounce, and a shared address lets one person reset the other’s password. Fix it on their page.' : '', badMail);
  add('People', noMail.length ? 'warn' : 'ok', noMail.length ? 'No email address' : 'Everyone who gets emails has an address', noMail.length ? 'They won’t get payslip, leave or reminder emails, and can’t reset a forgotten password.' : '', noMail);
  // --- Files and links: every Drive folder and file the system points to still opens and isn't in the bin
  var t1 = Date.now(), checked = 0, skipped = 0, lcache = CacheService.getScriptCache();
  var openLink = function (ref, folder) {
    var v = String(ref || '').trim(); if (!v) return 'blank';
    var m = v.match(/\/folders\/([-\w]{20,})/) || v.match(/\/d\/([-\w]{20,})/) || v.match(/[?&]id=([-\w]{20,})/) || v.match(/^([-\w]{25,})$/);
    if (!m) return /^https?:\/\/[^\s.]+\.[^\s]+$/i.test(v) ? 'external' : 'notlink';
    var id = m[1], ck = 'LK:' + id; if (lcache.get(ck)) return 'ok';
    if (Date.now() - t1 > 60000) { skipped++; return 'skip'; }
    checked++;
    try { var f = folder || /\/folders\//.test(v) ? DriveApp.getFolderById(id) : DriveApp.getFileById(id); if (f.isTrashed()) return 'trashed'; lcache.put(ck, '1', 21600); return 'ok'; }
    catch (x) { return 'missing'; }
  };
  var WHY = { trashed: 'in the Drive bin', missing: 'deleted, or the Sheet’s owner can’t open it', notlink: 'isn’t a link' };
  var dirs = [];
  [['DriveRootFolderId', 'Employee files folder'], ['BackupFolderId', 'Backup folder'], ['MedCertFolderId', 'Medical certificates folder']].forEach(function (k) {
    var v = String(S_(k[0]) || '').trim(); if (!v) return; var r = openLink(v, true); if (WHY[r]) dirs.push({ name: k[1], note: 'Settings → ' + k[0] + ': ' + WHY[r] });
  });
  add('Files', dirs.length ? 'bad' : 'ok', dirs.length ? 'Folders in Settings that won’t open' : 'Every folder in Settings opens', dirs.length ? 'Restore it from the Drive bin, or clear the setting so People Hub makes a new one.' : '', dirs);
  var noDir = [], badDir = [];
  act.forEach(function (e) { var r = openLink(e.DriveFolderURL, true); if (r === 'blank') noDir.push(who(e)); else if (WHY[r]) badDir.push(who(e, WHY[r])); });
  add('Files', badDir.length ? 'bad' : noDir.length ? 'warn' : 'ok', badDir.length ? 'Employee folders that won’t open' : noDir.length ? 'Employees with no Drive folder' : 'Every employee folder opens',
    badDir.length ? 'Their uploads have nowhere to go. Restore the folder from the Drive bin, or clear DriveFolderURL in the Employees tab and a new one is made on the next upload.' : noDir.length ? 'A folder is made on their next upload. Nothing is broken.' : '', badDir.concat(badDir.length ? [] : noDir));
  var LINKS = [['DocRecords', 'FileURL', 'DocType'], ['LeaveRequests', 'MedCertFile', 'LeaveCode'], ['TrainingPlan', 'CertificateURL', 'CourseID'], ['Requests', 'DocURL', 'Type'], ['Incidents', 'FileURL', 'Category'], ['Surveys', 'FormURL', 'Title']];
  var badLinks = [];
  LINKS.forEach(function (L) { try { rows_(L[0]).forEach(function (r) { var res = openLink(r[L[1]], false); if (!WHY[res]) return; var e = r.EmpID && ids[String(r.EmpID).toUpperCase()];
    badLinks.push({ id: e ? e.EmpID : '', name: (e ? name_(e) : L[0] + ' row ' + r._row), note: (r[L[2]] ? r[L[2]] + ': ' : '') + 'file ' + WHY[res] + ' (' + L[0] + ' row ' + r._row + ')' }); }); } catch (x) { } });
  add('Files', badLinks.length ? 'bad' : skipped ? 'warn' : 'ok', badLinks.length ? 'Files that won’t open' : skipped ? 'Checked ' + checked + ' files; the rest next time' : 'Every attached file opens',
    badLinks.length ? 'Someone clicking these gets an error. Restore them from the Drive bin, or upload them again.' : skipped ? 'Run the check again to finish. Files already checked are remembered for six hours.' : '', badLinks);
  // --- Cells: formula errors anywhere, and dropdowns that were removed
  var ferr = [], ERRV = /^#(REF!|N\/A|VALUE!|DIV\/0!|NAME\?|ERROR!|NUM!|NULL!)/;
  Object.keys(SCHEMA).forEach(function (n) { if (n === 'Activity') return; try { rows_(n).forEach(function (r) { SCHEMA[n].forEach(function (c) { if (typeof r[c] === 'string' && ERRV.test(r[c])) ferr.push({ name: n + ' row ' + r._row, note: c + ': ' + r[c] }); }); }); } catch (x) { } });
  add('System', ferr.length ? 'bad' : 'ok', ferr.length ? 'Cells showing an error' : 'No error cells', ferr.length ? 'A formula or pasted value broke in the Sheet. The system reads these as blank. Fix or retype the cell.' : '', ferr);
  var noVal = [];
  Object.keys(DROPDOWNS).forEach(function (n) { var sh = ss.getSheetByName(n); if (!sh || !SCHEMA[n]) return; var hdr = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
    Object.keys(DROPDOWNS[n]).forEach(function (c) { var ci = hdr.indexOf(c); if (ci < 0) return; try { if (!sh.getRange(2, ci + 1).getDataValidation()) noVal.push({ name: n, note: c }); } catch (x) { } }); });
  add('System', noVal.length ? 'warn' : 'ok', noVal.length ? 'Dropdowns removed from the Sheet' : 'Every dropdown is in place', noVal.length ? 'Anyone typing in these columns can enter something the system won’t recognise. In the Sheet: HR System → Repair → Set up / repair tabs puts them back.' : '', noVal);
  // --- Records
  var orphans = [];
  Object.keys(SCHEMA).forEach(function (n) {
    if (n === 'Employees' || n === 'Merchandisers' || n === 'Activity' || SCHEMA[n].indexOf('EmpID') < 0) return;
    var bad = {}; try { rows_(n).forEach(function (r) { var id = String(r.EmpID || '').trim(); if (id && !ids[id.toUpperCase()]) bad[id] = (bad[id] || 0) + 1; }); } catch (x) { return; }
    Object.keys(bad).forEach(function (id) { orphans.push({ name: n, note: id + ' · ' + bad[id] + ' row' + (bad[id] > 1 ? 's' : '') }); });
  });
  add('Records', orphans.length ? 'warn' : 'ok', orphans.length ? 'Rows for someone who isn’t in Employees' : 'Every record belongs to a real person', orphans.length ? 'Usually a typo in the Employee ID, or a person deleted from the Employees tab. Fix the ID in that tab.' : '', orphans);
  var DATECOLS = { Employees: ['HireDate', 'Birthdate', 'SeparationDate', 'RegularizationDate'], History: ['EffectiveDate'], LeaveRequests: ['StartDate', 'EndDate', 'ReturnDate'], Absences: ['Date'], PayAdjustments: ['From', 'To'], Holidays: ['Date'], PayrollRuns: ['PeriodStart', 'PeriodEnd', 'PayDate'] };
  var badDates = [];
  Object.keys(DATECOLS).forEach(function (n) { try { rows_(n).forEach(function (r) { DATECOLS[n].forEach(function (c) { if (c in r && r[c] !== '' && r[c] !== null && !isIso_(r[c])) badDates.push({ name: n + ' row ' + r._row, note: c + ': “' + String(r[c]).slice(0, 30) + '”' }); }); }); } catch (x) { } });
  add('Records', badDates.length ? 'bad' : 'ok', badDates.length ? 'Dates the system can’t read' : 'Every date is readable', badDates.length ? 'Type them as dates (e.g. 2026-12-03) in the Sheet. Unreadable dates are ignored, so leave or pay can come out wrong.' : '', badDates);
  var badDd = [];
  Object.keys(DROPDOWNS).forEach(function (n) { if (!SCHEMA[n]) return; try { rows_(n).forEach(function (r) { Object.keys(DROPDOWNS[n]).forEach(function (c) { var v = r[c]; if (v === '' || v === null || v === undefined || typeof v === 'boolean') return;
    if (DROPDOWNS[n][c].map(String).indexOf(String(v)) < 0) badDd.push({ name: n + ' row ' + r._row, note: c + ': “' + String(v).slice(0, 30) + '”' }); }); }); } catch (x) { } });
  add('Records', badDd.length ? 'warn' : 'ok', badDd.length ? 'Values that aren’t one of the choices' : 'Every choice column holds a valid choice', badDd.length ? 'Pick from the dropdown in the Sheet. The system may not recognise these.' : '', badDd);
  var lv = rows_('LeaveRequests').filter(function (r) { return r.Status === 'Approved' && isIso_(r.StartDate); }), over = [];
  var byE = {}; lv.forEach(function (r) { (byE[r.EmpID] = byE[r.EmpID] || []).push(r); });
  Object.keys(byE).forEach(function (id) { var L = byE[id].sort(function (a, b) { return a.StartDate < b.StartDate ? -1 : 1; });
    for (var i = 1; i < L.length; i++) if (L[i].StartDate <= (L[i - 1].EndDate || L[i - 1].StartDate) && !(yes_(L[i].HalfDay) && yes_(L[i - 1].HalfDay) && L[i].HalfDayPart !== L[i - 1].HalfDayPart)) { var e = ids[id.toUpperCase()]; over.push({ id: id, name: e ? name_(e) : id, note: ld_(L[i].StartDate) }); } });
  add('Records', over.length ? 'warn' : 'ok', over.length ? 'Approved leave that overlaps' : 'No overlapping leave', over.length ? 'The same day is counted twice against their balance. Cancel one on their Leave tab.' : '', over);
  // --- Payroll
  var runs = rows_('PayrollRuns'), slips = rows_('Payslips'), cnt = {}, runIds = {};
  slips.forEach(function (p) { cnt[p.RunID] = (cnt[p.RunID] || 0) + 1; });
  runs.forEach(function (r) { runIds[r.RunID] = 1; });
  var stale = runs.filter(function (r) { return r.Status === 'Draft' && r.Type !== 'Test' && isIso_(r.PeriodEnd) && dayList_(r.PeriodEnd, t).length > 10; }).map(function (r) { return { name: r.RunID, note: 'period ended ' + ld_(r.PeriodEnd) }; });
  add('Payroll', stale.length ? 'warn' : 'ok', stale.length ? 'Drafts never finalized' : 'No forgotten drafts', stale.length ? 'Finalize them, or delete them if they were only a try.' : '', stale, '#/team/payroll');
  var mism = runs.filter(function (r) { return r.Status === 'Final' && +r.Headcount !== (cnt[r.RunID] || 0); }).map(function (r) { return { name: r.RunID, note: (cnt[r.RunID] || 0) + ' payslips, run says ' + r.Headcount }; });
  var loose = Object.keys(cnt).filter(function (k) { return !runIds[k]; }).map(function (k) { return { name: k, note: cnt[k] + ' payslips without a run' }; });
  add('Payroll', mism.length || loose.length ? 'bad' : 'ok', mism.length || loose.length ? 'Payslips don’t match their run' : 'Every finalized run has all its payslips', mism.length || loose.length ? 'Rows were edited or deleted in the Payslips tab. Reopen and recompute the run.' : '', mism.concat(loose), '#/team/payroll');
  var pm = addDays_(t.slice(0, 8) + '01', -1).slice(0, 7), rd2 = Math.min(28, Math.max(1, Math.round(SN_('RemittanceDueDay') || 10))), dueDay = t.slice(0, 8) + (rd2 < 10 ? '0' : '') + rd2;
  if (pm >= LIVE_MONTH && remitDue_(pm).slips) { var R0 = remittances_({ month: pm }, user), miss = R0.rows.filter(function (r) { return !r.Paid; }).map(function (r) { return { name: r.Agency, note: '₱' + r.Due.toLocaleString('en-US', { minimumFractionDigits: 2 }) + ' due' }; }),
      off = R0.rows.filter(function (r) { return r.Paid && Math.abs(r.Diff) >= 1; }).map(function (r) { return { name: r.Agency, note: (r.Diff > 0 ? 'paid ₱' : 'short ₱') + Math.abs(r.Diff).toLocaleString('en-US', { minimumFractionDigits: 2 }) + (r.Diff > 0 ? ' more than payroll' : '') }; });
    var late = t > dueDay;
    add('Payroll', miss.length ? (late ? 'bad' : 'warn') : off.length ? 'warn' : 'ok', miss.length ? 'Remittances for ' + ld_(pm + '-01').replace(/ 1,/, '') + ' not recorded' + (late ? ' (past due)' : '') : off.length ? 'Remittances don’t match payroll' : 'Remittances for ' + ld_(pm + '-01').replace(/ 1,/, '') + ' are recorded',
      miss.length ? 'Record each payment on Government & tax once it’s paid.' : off.length ? 'What was paid differs from what payroll deducted. Check the amounts on Government & tax.' : '', miss.concat(off), '#/team/govt'); }
  var order = { bad: 0, warn: 1, ok: 2 };
  return { at: now_(), checks: out, bad: out.filter(function (c) { return c.level === 'bad'; }).length, warn: out.filter(function (c) { return c.level === 'warn'; }).length };
}
/* ---------- Loans and cash advances ----------
   Each has a total and an amount per cutoff. Payroll deducts it every cutoff from the start date until finalized payslips
   add up to the total. Stopped ones are skipped. Only finalized runs count toward what's been paid. */
function loanPaid_() {
  return memo_('loanPaid', function () {
    var runs = {}, m = {}; rows_('PayrollRuns').forEach(function (r) { if (r.Status === 'Final' && r.Type !== 'Test') runs[r.RunID] = 1; });
    rows_('Payslips').forEach(function (p) { if (!runs[p.RunID] || !p.Lines) return; var L = []; try { L = JSON.parse(p.Lines); } catch (x) { }
      L.forEach(function (l) { if (l.loan) m[l.loan] = r2_((m[l.loan] || 0) + num_(l.amount, 0)); }); });
    return m;
  });
}
function loanRows_() { try { return rows_('Loans').filter(function (l) { return l.LoanID && l.EmpID; }); } catch (x) { return []; } }
function loanView_(l) {
  var paid = loanPaid_()[l.LoanID] || 0, total = num_(l.Principal, 0), left = r2_(Math.max(0, total - paid));
  var status = l.Status === 'Stopped' ? 'Stopped' : left <= 0 ? 'Paid off' : isIso_(l.StartDate) && l.StartDate > today_() ? 'Starts ' + ld_(l.StartDate) : 'Active';
  var o = clean_(l); o.Paid = paid; o.Left = left; o.State = status; o.Label = l.Kind === 'Other' ? (l.Description || 'Deduction') : l.Kind + (l.Description ? ' (' + l.Description + ')' : ''); return o;
}
function loanDue_(empId, end) {
  return loanRows_().filter(function (l) { return l.EmpID === empId && l.Status !== 'Stopped' && (!isIso_(l.StartDate) || l.StartDate <= end); }).map(function (l) {
    var v = loanView_(l), per = num_(l.PerCutoff, 0), amt = r2_(Math.min(per, v.Left));
    return { LoanID: l.LoanID, Kind: l.Kind, label: v.Label, amt: amt, left: r2_(v.Left - amt) };
  }).filter(function (x) { return x.amt > 0; });
}
function loans_(req, user) {
  var list = loanRows_().filter(function (l) { return !req.empId || l.EmpID === req.empId; }).map(loanView_), names = {};
  people_().forEach(function (p) { names[p.EmpID] = name_(p); });
  list.forEach(function (l) { l.Name = names[l.EmpID] || l.EmpID; });
  return list.sort(function (a, b) { var r = function (x) { return x.State === 'Active' ? 0 : /^Starts/.test(x.State) ? 1 : x.State === 'Stopped' ? 2 : 3; }; return r(a) - r(b) || (a.Name < b.Name ? -1 : 1); });
}
function saveLoan_(req, user) {
  if (req.loanId) {
    var l = loanRows_().filter(function (x) { return x.LoanID === req.loanId; })[0]; if (!l) fail_('That loan is gone. Refresh the page.');
    var ch = {};
    if (req.status) { if (['Active', 'Stopped'].indexOf(req.status) < 0) fail_('Bad status.'); ch.Status = req.status; }
    if (req.perCutoff !== undefined) { var pc = r2_(num_(req.perCutoff, NaN)); if (!(pc > 0)) fail_('Enter the amount per cutoff.'); ch.PerCutoff = pc; }
    if (req.notes !== undefined) ch.Notes = String(req.notes || '').trim().slice(0, 300);
    update_('Loans', l, ch); return loanView_(Object.assign({}, l, ch));
  }
  var e = emp_(req.empId), kind = String(req.kind || ''), total = r2_(num_(req.principal, NaN)), per = r2_(num_(req.perCutoff, NaN)), start = String(req.start || '');
  if (DROPDOWNS.Loans.Kind.indexOf(kind) < 0) fail_('Pick what kind of loan it is.');
  if (kind === 'Other' && !String(req.description || '').trim()) fail_('Say what it’s for.');
  if (!(total > 0)) fail_('Enter the total to deduct.');
  if (!(per > 0)) fail_('Enter how much comes off each cutoff.');
  if (per > total) fail_('The amount per cutoff is more than the total.');
  if (!isIso_(start)) fail_('Pick the first cutoff to deduct from.');
  var row = { LoanID: id_('LN'), EmpID: e.EmpID, Kind: kind, Description: String(req.description || '').trim().slice(0, 120), Principal: total, PerCutoff: per, StartDate: start, Status: 'Active',
    Notes: String(req.notes || '').trim().slice(0, 300), EnteredBy: user.empId, EnteredAt: now_() };
  append_('Loans', [row]); return loanView_(row);
}
function deleteLoan_(req, user) {
  var l = loanRows_().filter(function (x) { return x.LoanID === req.loanId; })[0]; if (!l) fail_('That loan is gone.');
  if ((loanPaid_()[l.LoanID] || 0) > 0) fail_('Part of it was already deducted in a finalized payroll. Stop it instead, so the record stays.');
  rewrite_('Loans', function (x) { return x.LoanID !== l.LoanID; }, []);
  logDel_(user, l.EmpID, 'Loan ' + l.Kind + ' ' + l.Principal + ' from ' + l.StartDate);
  return true;
}

/* ---------- Remittance log: what was paid to SSS, PhilHealth, Pag-IBIG and BIR, and whether it matches payroll ---------- */
var REMIT_AG_ = ['SSS', 'PhilHealth', 'Pag-IBIG', 'BIR 1601-C'];
function remitDue_(month) {
  var end = addDays_(isoMonthNext_(month) + '-01', -1), sl = finalSlips_(month + '-01', end), S = function (k) { return r2_(sum_(sl, function (p) { return num_(p[k], 0); })); };
  return { SSS: r2_(S('SSS_EE') + S('SSS_ER') + S('SSS_EC')), PhilHealth: r2_(S('PhilHealth_EE') + S('PhilHealth_ER')), 'Pag-IBIG': r2_(S('PagIBIG_EE') + S('PagIBIG_ER')), 'BIR 1601-C': S('WithholdingTax'), slips: sl.length };
}
function isoMonthNext_(m) { var y = +m.slice(0, 4), mo = +m.slice(5, 7) + 1; if (mo > 12) { mo = 1; y++; } return y + '-' + (mo < 10 ? '0' : '') + mo; }
function remitRows_() { try { return rows_('Remittances').filter(function (r) { return r.Month && r.Agency; }).map(function (r) { var o = clean_(r); o.Month = String(r.Month).slice(0, 7); return o; }); } catch (x) { return []; } }
function remittances_(req, user) {
  var t = today_(), prev = addDays_(t.slice(0, 8) + '01', -1).slice(0, 7);
  var month = /^\d{4}-\d{2}$/.test(String(req.month || '')) ? req.month : prev, due = remitDue_(month), rec = remitRows_(), dd = Math.min(28, Math.max(1, Math.round(SN_('RemittanceDueDay') || 10)));
  var dueOn = isoMonthNext_(month) + '-' + (dd < 10 ? '0' : '') + dd;
  var rows = REMIT_AG_.map(function (a) { var r = rec.filter(function (x) { return x.Month === month && x.Agency === a; })[0];
    return { Agency: a, Due: due[a], Paid: r || null, Diff: r ? r2_(num_(r.Amount, 0) - due[a]) : null }; });
  // The hub has no data before its first finalized payroll, so months stop there (no empty history).
  var first = rows_('PayrollRuns').filter(function (r) { return r.Status === 'Final' && r.Type !== 'Test' && r.PayDate; }).reduce(function (a, r) { var mo = String(r.PayDate).slice(0, 7); return !a || mo < a ? mo : a; }, '') || prev;
  var months = []; for (var i = 0, m = month; i < 6 && m >= first; i++) { months.push(m); var d = addDays_(m + '-01', -1); m = d.slice(0, 7); }
  var history = months.map(function (m) { return { Month: m, Done: REMIT_AG_.map(function (a) { return rec.some(function (x) { return x.Month === m && x.Agency === a; }); }) }; });
  return { month: month, firstMonth: first, dueOn: dueOn, slips: due.slips, rows: rows, history: history, agencies: REMIT_AG_ };
}
function saveRemit_(req, user) {
  var month = String(req.month || ''), ag = String(req.agency || ''), amt = r2_(num_(req.amount, NaN));
  if (!/^\d{4}-\d{2}$/.test(month)) fail_('Pick the month it’s for.');
  if (REMIT_AG_.indexOf(ag) < 0) fail_('Pick the agency.');
  if (!(amt >= 0)) fail_('Enter the amount paid.');
  if (!isIso_(req.paidOn)) fail_('Enter the date it was paid.');
  var row = { Month: month, Agency: ag, Amount: amt, PaidOn: req.paidOn, Reference: String(req.reference || '').trim().slice(0, 80), Notes: String(req.notes || '').trim().slice(0, 300), EnteredBy: user.empId, EnteredAt: now_() };
  var old = remitRows_().filter(function (x) { return x.Month === month && x.Agency === ag; })[0];
  if (old) update_('Remittances', old, row); else append_('Remittances', [row]);
  return row;
}
function deleteRemit_(req, user) {
  var old = remitRows_().filter(function (x) { return x.Month === req.month && x.Agency === req.agency; })[0]; if (!old) fail_('That payment record is gone.');
  rewrite_('Remittances', function (x) { return !(String(x.Month).slice(0, 7) === req.month && x.Agency === req.agency); }, []);
  logDel_(user, '', 'Remittance ' + req.agency + ' ' + req.month + ' ' + old.Amount);
  return true;
}
/** What every printed document's letterhead shows. */
function lh_() { return { company: S_('CompanyName') || 'Acacia Home Builders Corporation', address: S_('CompanyAddress') || '', phone: String(S_('CompanyPhone') || '').replace(/^'/, '') }; }
var RULES_ = null; // while catching up an old cutoff: the pay rules that cutoff was finalized with
var RULE_KEYS_ = ['OvertimeDays', 'WorkDays', 'HoursPerDay', 'DaysPerYear', 'OTMultiplier', 'RegularHolidayPremium', 'SpecialHolidayPremium', 'RestDayPremium', 'GraceMinutes', 'ShiftStart', 'ShiftEnd', 'UseAttendance', 'ContributionTiming', 'MatDiffExempt'];
function S_(k) {
  if (RULES_ && Object.prototype.hasOwnProperty.call(RULES_, k)) return RULES_[k];
  var v = settings_()[k];
  if (v === undefined) { var d = SETTINGS_DEFAULTS.filter(function (x) { return x[0] === k; })[0]; return d ? d[1] : ''; } // new setting not added to the sheet yet
  return v;
}
function SN_(k) {
  var raw = String(S_(k)).replace(/,/g, ''), pct = /%$/.test(raw);
  var n = parseFloat(raw);
  if (isNaN(n)) fail_('Setting “' + k + '” must be a number.');
  return pct ? n / 100 : n;
}

// ===========================================================================
// SMALL HELPERS
// ===========================================================================

function today_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function now_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'); }
function D_(s) { var p = s.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
function iso_(d) { return d.toISOString().slice(0, 10); }
function addDays_(s, n) { var d = D_(s); d.setUTCDate(d.getUTCDate() + n); return iso_(d); }
function addMonths_(s, n) {
  var p = s.split('-').map(Number), m = p[1] - 1 + n;
  var last = new Date(Date.UTC(p[0], m + 1, 0)).getUTCDate();
  return iso_(new Date(Date.UTC(p[0], m, Math.min(p[2], last))));
}
function monthEnd_(y, m) { return iso_(new Date(Date.UTC(y, m, 0))); }
function dayList_(a, b) { var out = []; for (var d = a; d <= b; d = addDays_(d, 1)) out.push(d); return out; }
function dow_(s) { return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][D_(s).getUTCDay()]; }
function isIso_(s) { s = String(s || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false; var d = D_(s); return !isNaN(d) && iso_(d) === s; }
function maxS_() { return Array.prototype.slice.call(arguments).filter(Boolean).sort().pop(); }
function minS_() { return Array.prototype.slice.call(arguments).filter(Boolean).sort()[0]; }
function pad2_(n) { return ('0' + n).slice(-2); }
function r2_(n) { return Math.round((+n + Number.EPSILON) * 100) / 100; }
function yes_(v) { return v === true || /^(y|yes|true|1)$/i.test(String(v).trim()); }
function num_(v, d) {
  if (v === '' || v === null || v === undefined) return d;
  var n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[,₱\s]/g, ''));
  return isNaN(n) ? d : n;
}
// The browser shows a save before Google confirms it, so it makes the new record IDs and sends them along; the same code then uses the same IDs here.
var ID_Q = [];
function usedIds_() { return memo_('usedIds', function () { var m = {}; ['LeaveRequests', 'Evaluations', 'PeerReviews', 'PayrollRuns', 'TrainingPlan', 'Tasks', 'DocRecords', 'Incidents', 'Roster', 'ProductModules', 'ProductTraining', 'Merchandisers', 'EvalPeriods']
  .forEach(function (n) { try { rows_(n).forEach(function (r) { var k = r[SCHEMA[n][0]]; if (k) m[k] = 1; }); } catch (x) { } }); return m; }); }
function id_(prefix) {
  var x = ID_Q.length ? ID_Q.shift() : '';
  if (typeof x === 'string' && x.indexOf(prefix + '-') === 0 && /^[A-Z0-9]+-\d{6}-[A-Z0-9]{4}$/.test(x) && !usedIds_()[x]) return x;
  return prefix + '-' + Utilities.formatDate(new Date(), TZ, 'yyMMdd') + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
}
function groupBy_(arr, k) { var m = {}; arr.forEach(function (r) { (m[r[k]] = m[r[k]] || []).push(r); }); return m; }
function sum_(arr, f) { return arr.reduce(function (s, x) { return s + (f ? f(x) : x); }, 0); }
function clean_(r) { var o = {}; Object.keys(r).forEach(function (k) { if (k.charAt(0) !== '_') o[k] = r[k]; }); return o; }

function normTime_(s) {
  var m = String(s || '').trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp])?\.?\s*[Mm]?\.?$/);
  if (!m) return '';
  var h = +m[1], mi = +m[2], ap = m[3] ? m[3].toUpperCase() : '';
  if (ap === 'P' && h < 12) h += 12;
  if (ap === 'A' && h === 12) h = 0;
  if (h > 23 || mi > 59) return '';
  return pad2_(h) + ':' + pad2_(mi);
}
function mins_(t) { var p = t.split(':'); return +p[0] * 60 + +p[1]; }

function normDate_(v) {
  var s = String(v || '').trim();
  if (isIso_(s)) return s;
  var m = s.match(/^(\d{4})[\/.](\d{1,2})[\/.](\d{1,2})/);
  if (m) return m[1] + '-' + pad2_(m[2]) + '-' + pad2_(m[3]);
  m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/); // MM/DD/YYYY
  if (m) { var r = m[3] + '-' + pad2_(m[1]) + '-' + pad2_(m[2]); return isIso_(r) ? r : ''; }
  m = s.match(/^(\d{4}-\d{2}-\d{2})[T ]/);
  return m ? m[1] : '';
}

// ===========================================================================
// PEOPLE
// ===========================================================================

function people_() {
  return memo_('people', function () {
    var hist = groupBy_(rows_('History').filter(function (h) { return h.EmpID && (isIso_(h.EffectiveDate) || h.EffectiveDate === ''); }), 'EmpID');
    Object.keys(hist).forEach(function (k) { hist[k].sort(function (a, b) { return a.EffectiveDate < b.EffectiveDate ? -1 : 1; }); });
    var staff = rows_('Employees').filter(function (e) { return e.EmpID; }).map(function (e) {
      e._hist = hist[e.EmpID] || [];
      return e;
    });
    return staff.concat(agency_());
  });
}
/** Agency merchandisers live in their own tab (hired and paid by the agency). They show up as records-only people:
 *  in stores, coverage and their coordinator's team, never in payroll, government reports, leave balances or staff headcount. */
function agency_() {
  var sm = {}; rows_('Stores').forEach(function (x) { if (x.StoreCode) sm[x.StoreCode] = x.StoreName || x.StoreCode; });
  return rows_('Merchandisers').filter(function (m) { return m.MerchID; }).map(function (m) {
    return { EmpID: m.MerchID, FirstName: m.FirstName, MiddleName: m.MiddleName, LastName: m.LastName, Mobile: m.Mobile, Birthdate: m.Birthdate,
      HireDate: m.StartDate, SeparationDate: m.EndDate, SupervisorID: m.CoordinatorID, PortalRole: 'Disabled', EmploymentStatus: 'Agency',
      Agency: m.Agency, StoreCode: m.StoreCode, Notes: m.Notes, _agency: true, _src: m,
      _hist: [{ EmpID: m.MerchID, EffectiveDate: m.StartDate || '', Position: 'Store Merchandiser', Level: 'Merchandiser', Department: 'Merchandising', Location: sm[m.StoreCode] || m.StoreCode || '', PayType: '', BasicRate: '', Allowance: '', Reason: 'Agency' }] };
  });
}
var AGENCY_MAP = { HireDate: 'StartDate', SeparationDate: 'EndDate', SupervisorID: 'CoordinatorID' };
/** Write employee fields to whichever tab holds the person. */
function empUpdate_(e, ch) {
  if (!e._agency) return update_('Employees', e, ch);
  var out = {}, cols = SCHEMA.Merchandisers;
  Object.keys(ch).forEach(function (k) { var c = AGENCY_MAP[k] || k; if (cols.indexOf(c) >= 0 && c !== 'MerchID') out[c] = ch[k]; });
  if (Object.keys(out).length) update_('Merchandisers', e._src, out);
}
/** Store assignments: the Roster tab plus each agency merchandiser's home store (StoreCode in their tab). */
function rosterRows_() {
  return memo_('roster', function () {
    // Assignments have no days: someone assigned to a store covers it, full stop.
    return rows_('Roster').map(function (r) { var o = Object.assign({}, r); o.Days = DAYS.join(','); return o; }).concat(agency_().filter(function (a) { return a.StoreCode; }).map(function (a) {
      return { RosterID: 'AG-' + a.EmpID, EmpID: a.EmpID, StoreCode: a.StoreCode, Days: DAYS.join(','), From: a.HireDate || '', To: a.SeparationDate || '', Notes: 'Home store (Merchandisers tab)' };
    }));
  });
}
var AGENCY_OFF = { Code: 'OFF', Name: 'Day off / absent', Paid: 'N', RequiresBalance: false, Accrual: null, Grant: null, EligibleOn: '', Eligible: true, EligibleFrom: '',
  Opening: 0, Earned: 0, Adjustments: 0, Used: 0, Pending: 0, Balance: 0, Available: 0 };

function emp_(id) {
  var key = String(id || '').trim().toUpperCase();
  var e = people_().filter(function (p) { return p.EmpID.toUpperCase() === key; })[0];
  if (!e) fail_('Employee not found: ' + id);
  return e;
}

function compAsOf_(e, date) {
  var c = null;
  e._hist.forEach(function (h) { if (h.EffectiveDate <= date) c = h; });
  return c;
}
function isActive_(e, date) { return (!e.HireDate || e.HireDate <= date) && (!e.SeparationDate || e.SeparationDate >= date); }
function name_(e) { return [e.FirstName, e.LastName].filter(Boolean).join(' '); }
// The sheet says HR Associate / HR Manager; inside, the permissions use Associate / Manager. The old short words still work.
var ROLE_KEY_ = { 'HR Associate': 'Associate', 'HR Manager': 'Manager' }, ROLE_SHEET_ = { Associate: 'HR Associate', Manager: 'HR Manager' };
function role_(e) { var r = ROLE_KEY_[e.PortalRole] || e.PortalRole; return ROLE_RANK[r] ? r : 'Employee'; }
function workdays_(e) {
  var set = {};
  String(e.WorkDays || S_('WorkDays')).split(/[,\s]+/).forEach(function (d) {
    if (d) set[d.charAt(0).toUpperCase() + d.slice(1, 3).toLowerCase()] = true;
  });
  return set;
}

function tenure_(from, to) {
  if (!from) return '';
  var a = D_(from), b = D_(to);
  var months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth()) - (b.getUTCDate() < a.getUTCDate() ? 1 : 0);
  if (months < 0) return 'Starts ' + from;
  var y = Math.floor(months / 12), m = months % 12;
  return (y ? y + ' yr' + (y > 1 ? 's' : '') + ' ' : '') + m + ' mo';
}

function summary_(e, withPay) {
  var t = today_(), c = compAsOf_(e, t) || e._hist[0] || {};
  var sup = e.SupervisorID ? people_().filter(function (p) { return p.EmpID === e.SupervisorID; })[0] : null;
  var o = {
    EmpID: e.EmpID, EmployeeNo: e._agency ? '' : (e.EmployeeNo || ''), Name: name_(e), FirstName: e.FirstName, LastName: e.LastName,
    Position: c.Position || '', Level: c.Level || '', Department: c.Department || '', Location: c.Location || '',
    EmploymentStatus: e.EmploymentStatus, HireDate: e.HireDate, RegularizationDate: e.RegularizationDate, RegAssumed: e.RegularizationDate ? '' : regDate_(e),
    SeparationDate: e.SeparationDate, Active: isActive_(e, t), Tenure: tenure_(e.HireDate, e.SeparationDate || t),
    SupervisorID: e.SupervisorID, Supervisor: sup ? name_(sup) : '', PortalRole: role_(e),
    Email: e.Email, Mobile: e.Mobile, HasPassword: !!e.PasswordHash, HasDrive: !!e.DriveFolderURL
  };
  var lvl = String(o.Level || '').toLowerCase();
  o.NoLogin = !!e._agency || (!!lvl && levels_('NoLoginLevels').indexOf(lvl) >= 0);
  if (e._agency) { o.Agency = e.Agency || 'Agency'; o.StoreCode = e.StoreCode || ''; o.Notes = e.Notes || ''; o.Birthdate = e.Birthdate || ''; o.SeparationDate = e.SeparationDate || ''; o.FirstName = e.FirstName; o.MiddleName = e.MiddleName || ''; o.LastName = e.LastName; o.MerchID = e.EmpID; }
  if (withPay) { o.PayType = c.PayType || ''; o.BasicRate = c.BasicRate === undefined ? '' : c.BasicRate; o.Allowance = c.Allowance === undefined ? '' : c.Allowance; }
  return o;
}

/** Resolves whose data a request is about. Other people's data needs minRole. */
function target_(req, user, need, supOk) {
  if (!req.empId || String(req.empId).toUpperCase() === user.empId.toUpperCase()) return user.empId;
  if (AREA_KEYS[need] ? !can_(user, need) : ROLE_RANK[user.role] < ROLE_RANK[need || 'HR']) {
    var id; try { id = emp_(req.empId).EmpID; } catch (x) { fail_('You don’t have access to that.'); }
    if (supOk && downline_(user.empId)[id]) return id; // supervisors can read (never change) people below them
    fail_('You don’t have access to that.');
  }
  return emp_(req.empId).EmpID;
}
/** Everyone below `id` in the reporting line (active only): { EmpID: depth }. */
function downline_(id) {
  return memo_('down:' + id, function () {
    var t = today_(), kids = {}, out = {}, q = [[id, 0]];
    people_().forEach(function (p) { if (p.SupervisorID && isActive_(p, t)) (kids[p.SupervisorID] = kids[p.SupervisorID] || []).push(p.EmpID); });
    while (q.length) { var c = q.shift(); (kids[c[0]] || []).forEach(function (k) { if (!out[k] && k !== id) { out[k] = c[1] + 1; q.push([k, c[1] + 1]); } }); }
    return out;
  });
}
function isStaff_(user, minRole) { return ROLE_RANK[user.role] >= ROLE_RANK[minRole || 'HR']; }

// ===========================================================================
// AUTH
// ===========================================================================

function hashPw_(pw, salt) {
  var h = salt + ':' + pw;
  for (var i = 0; i < 300; i++) {
    h = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + salt, Utilities.Charset.UTF_8)
      .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
  }
  return h;
}
function newSalt_() { return Utilities.getUuid().replace(/-/g, ''); }

function session_(token) {
  if (!token) fail_('Please log in.', true);
  var raw = CacheService.getScriptCache().get('S:' + token);
  if (!raw) fail_('Your session expired. Please log in again.', true);
  var s = JSON.parse(raw), e;
  try { e = emp_(s.empId); } catch (x) { fail_('Account not found. Please log in again.', true); }
  if (e.PortalRole === 'Disabled') fail_('Portal access is disabled. Contact HR.', true);
  if (leftCo_(e)) fail_(LEFT_MSG_(e), true);
  if (noLogin_(e)) fail_(NO_LOGIN_MSG, true);
  // Last active, at most once an hour per person (for the Admin sign-ins report).
  try { var lc = CacheService.getScriptCache(); if (!lc.get('LS:' + e.EmpID)) { lc.put('LS:' + e.EmpID, '1', 3600); PropertiesService.getScriptProperties().setProperty('LS:' + e.EmpID, now_()); } } catch (x) { }
  return { empId: e.EmpID, role: role_(e), name: name_(e), token: token };
}

/** Access ends the day after the last day. Admins are never locked out. */
function leftCo_(e) { return !!e.SeparationDate && isIso_(e.SeparationDate) && e.SeparationDate < today_() && role_(e) !== 'Admin'; }
function LEFT_MSG_(e) { return 'Your access ended after your last day (' + ld_(e.SeparationDate) + '). For a payslip or certificate, contact HR.'; }

function userInfo_(e) {
  var s = summary_(e, false);
  return { empId: e.EmpID, name: s.Name, firstName: e.FirstName, role: role_(e), position: s.Position, level: s.Level, department: s.Department, level: s.Level, thumb: thumbs_()[e.EmpID.toUpperCase()] || '',
    isSupervisor: people_().some(function (p) { return p.SupervisorID === e.EmpID && isActive_(p, today_()); }), attendance: useAtt_(), locations: locations_(), areas: myAreas_({ empId: e.EmpID, role: role_(e) }) };
}

function login_(req) {
  var id = String(req.empId || '').trim().toUpperCase(), pw = String(req.password || '');
  if (!id || !pw) fail_('Enter your username and password.');
  var cache = CacheService.getScriptCache(), fk = 'F:' + id, fails = +(cache.get(fk) || 0);
  var e = people_().filter(function (p) { return p.EmpID.toUpperCase() === id; })[0], admin = e && role_(e) === 'Admin';
  // Admins are never locked out: the right password always works. After 5 misses each wrong try is slowed down instead.
  if (fails >= 5 && !admin) fail_('Too many wrong tries. Wait 15 minutes, or ask HR to reset your password.');
  var ok = e && e.PasswordHash && e.PasswordSalt && hashPw_(pw, e.PasswordSalt) === e.PasswordHash;
  if (!ok) { cache.put(fk, String(fails + 1), 900); if (admin && fails >= 5) Utilities.sleep(Math.min(8000, 1000 * (fails - 3))); fail_('Username or password is incorrect.'); }
  if (e.PortalRole === 'Disabled') fail_('Portal access is disabled. Contact HR.');
  if (leftCo_(e)) fail_(LEFT_MSG_(e));
  if (noLogin_(e)) fail_(NO_LOGIN_MSG);
  cache.remove(fk);
  try { var pr = PropertiesService.getScriptProperties(), at = now_(); pr.setProperty('LL:' + e.EmpID, at); if (!pr.getProperty('FL:' + e.EmpID)) pr.setProperty('FL:' + e.EmpID, at); } catch (x) { }
  var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  var ttl = Math.min(21600, Math.max(900, Math.round(SN_('SessionHours') * 3600)));
  cache.put('S:' + token, JSON.stringify({ empId: e.EmpID }), ttl);
  var out = { token: token, user: userInfo_(e), mustChangePassword: role_(e) !== 'Admin' && yes_(e.MustChangePassword) };
  if (req.withData) out.sync = sync_({}, { empId: e.EmpID, role: role_(e), name: name_(e), token: token }); // the first page needs no second trip
  return out;
}

function logout_(req) { CacheService.getScriptCache().remove('S:' + req.token); return true; }

function validPassword_(pw, empId, role) {
  if (role === 'Admin') { if (!pw) fail_('Enter a password.'); return; }
  if (pw.length < 8) fail_('Password must be at least 8 characters.');
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) fail_('Use at least one letter and one number.');
  if (/\s/.test(pw)) fail_('Password can’t contain spaces.');
  if (empId && pw.toLowerCase().indexOf(String(empId).toLowerCase()) >= 0) fail_('Don’t use your username in your password.');
}

function setPassword_(e, pw, mustChange) {
  var salt = newSalt_();
  update_('Employees', e, { PasswordHash: hashPw_(pw, salt), PasswordSalt: salt, MustChangePassword: mustChange ? 'Y' : 'N' });
}

function tempPassword_() {
  var A = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz', D = '23456789', all = A + D, pw;
  do {
    pw = '';
    for (var i = 0; i < 9; i++) pw += i === 4 ? '-' : all.charAt(Math.floor(Math.random() * all.length));
  } while (!/[A-Za-z]/.test(pw) || !/\d/.test(pw));
  return pw;
}

function changePassword_(req, user) {
  var e = emp_(user.empId), oldPw = String(req.oldPassword || ''), newPw = String(req.newPassword || '');
  if (hashPw_(oldPw, e.PasswordSalt) !== e.PasswordHash) fail_('Current password is incorrect.');
  validPassword_(newPw, e.EmpID, role_(e));
  if (newPw === oldPw) fail_('New password must be different.');
  setPassword_(e, newPw, false);
  return true;
}

function resetPassword_(req, user) {
  var e = emp_(req.empId);
  if (noLogin_(e)) fail_(name_(e) + ' is at a level that doesn’t log in (Settings → NoLoginLevels), so there’s no password to issue.');
  if (ROLE_RANK[role_(e)] >= ROLE_RANK.HR && user.role !== 'Admin' && e.EmpID !== user.empId) fail_('Only an Admin can reset an HR or Admin password.');
  var pw = tempPassword_();
  setPassword_(e, pw, true);
  CacheService.getScriptCache().remove('F:' + e.EmpID.toUpperCase());
  return { empId: e.EmpID, name: name_(e), tempPassword: pw };
}

// ===========================================================================
// PROFILE & DIRECTORY
// ===========================================================================

function profile_(req, user) {
  var id = target_(req, user, 'people', true);
  var e = emp_(id), self = id === user.empId, hr = can_(user, 'records');
  var seePay = self || can_(user, 'pay');
  var base = summary_(e, seePay);
  if (self || hr) {
    ['MiddleName', 'Sex', 'Birthdate', 'Address', 'TIN', 'SSS', 'PhilHealth', 'PagIBIG',
      'EmergencyContact', 'EmergencyPhone', 'SeparationReason']
      .forEach(function (k) { base[k] = e[k] === undefined ? '' : e[k]; });
  }
  if (hr) { base.Notes = e.Notes; base.DriveFolderURL = e.DriveFolderURL; base.MustChangePassword = yes_(e.MustChangePassword); }
  delete base.BankName; delete base.BankAccount; // kept outside the system
  var history = e._hist.map(function (h) {
    var o = { EffectiveDate: h.EffectiveDate, Position: h.Position, Level: h.Level, Department: h.Department, Location: h.Location, Reason: h.Reason, Notes: h.Notes };
    if (seePay) { o.PayType = h.PayType; o.BasicRate = h.BasicRate; o.Allowance = h.Allowance; o.Row = h._row; }
    return o;
  }).reverse();
  base.Photo = photo_(e.EmpID);
  base.CanEditPhoto = self || hr;
  base.Editable = hr ? HR_FIELDS.concat(user.role === 'Admin' ? ['PortalRole'] : []) : (self ? SELF_FIELDS : []);
  if (hr) { base.MiddleName = e.MiddleName; base.SupervisorID = e.SupervisorID; }
  var rems = hr && !self ? remindersFor_(e.EmpID) : [], lastRem = rems.length ? rems[0].At : '';
  return { employee: base, history: history, canSeePay: seePay, followUps: can_(user, 'pay') && !self ? followUps_(e.EmpID) : [], lastReminder: lastRem, reminders: rems };
}

function employees_(req, user) {
  var withPay = can_(user, 'pay');
  var th = thumbs_();
  return people_().map(function (e) { var o = summary_(e, withPay); o.Thumb = th[e.EmpID.toUpperCase()] || ''; return o; })
    .sort(function (a, b) { return (b.Active - a.Active) || levelRank_(a.Level) - levelRank_(b.Level) || String(a.LastName).localeCompare(String(b.LastName)); });
}

function levelRank_(l) { var i = LEVELS.indexOf(l); return i < 0 ? LEVELS.length : i; }
function byLevel_(list) {
  var m = {}; list.forEach(function (x) { var k = x.Level || 'Unassigned'; m[k] = m[k] || []; m[k].push(x); });
  return Object.keys(m).sort(function (a, b) { return levelRank_(a) - levelRank_(b); }).map(function (k) { return { Label: k, Items: m[k] }; });
}

// ===========================================================================
// HOLIDAYS & LEAVE
// ===========================================================================

/* Holidays. Where blank = nationwide. Where = a city (Davao City, General Santos City) = a local special day: it applies only to people
   whose Location is in that city (Davao Office and Davao Warehouse → Davao City; Gensan Office → General Santos City). */
function cityOf_(s) { s = String(s || ''); return /gen(eral)?\.?\s*san(tos)?/i.test(s) ? 'General Santos City' : /davao/i.test(s) ? 'Davao City' : s.trim(); }
function empCity_(e) { if (!e || !e.EmpID || e._agency) return ''; try { return cityOf_(summary_(e, false).Location || ''); } catch (x) { return ''; } }
function holRow_(h) { return { Name: h.Name, Type: /regular/i.test(h.Type) ? 'Regular' : /closed/i.test(h.Type) ? 'Closed' : 'Special', Observed: !/^(n|no|false)$/i.test(String(h.Observed).trim()), Where: String(h.Where || '').trim() ? cityOf_(h.Where) : '' }; }
/** Every holiday that applies to this person (no person: nationwide only). Observed false = the company stays open that day (premium pay still applies if worked). */
function allHolidays_(e) {
  var city = empCity_(e);
  return memo_('holidays:' + city, function () {
    var m = {};
    rows_('Holidays').forEach(function (h) { if (!isIso_(h.Date)) return; var o = holRow_(h);
      if (o.Where && o.Where !== city) return; if (m[h.Date] && !m[h.Date].Where && o.Where) return; // a nationwide holiday wins over a local one the same day
      m[h.Date] = o; });
    return m;
  });
}
/** Every holiday on file, local ones included (for lists and calendars): date → [holiday…]. */
function holidayAll_() { return memo_('holidayAll', function () { var m = {}; rows_('Holidays').forEach(function (h) { if (isIso_(h.Date)) (m[h.Date] = m[h.Date] || []).push(holRow_(h)); }); return m; }); }
/** Days off only: what leave counting, attendance, calendars and the team see. */
function holidays_(e) {
  var city = empCity_(e);
  return memo_('holidaysOff:' + city, function () { var a = allHolidays_(e), m = {}; Object.keys(a).forEach(function (d) { if (a[d].Observed) m[d] = a[d]; }); return m; });
}

var CNY_ = { 2027: '02-06', 2028: '01-26', 2029: '02-13', 2030: '02-03', 2031: '01-23', 2032: '02-11', 2033: '01-31', 2034: '02-19', 2035: '02-08', 2036: '01-28' };
function easter_(y) { var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1; return y + '-' + pad2_(mo) + '-' + pad2_(da); }
/** Next year's dates, estimated from this year's list: fixed dates copied, Holy Week and Heroes Day computed, Eid left for the proclamation. Keeps each holiday's Observed choice. */
function holidaysFor_(y) {
  var prev = rows_('Holidays').filter(function (h) { return isIso_(h.Date) && +h.Date.slice(0, 4) === y - 1; }), out = [], seen = {};
  var ea = easter_(y), aug = new Date(Date.UTC(y, 8, 0)); while (aug.getUTCDay() !== 1) aug.setUTCDate(aug.getUTCDate() - 1);
  var moved = { 'Maundy Thursday': addDays_(ea, -3), 'Good Friday': addDays_(ea, -2), 'Black Saturday': addDays_(ea, -1), 'National Heroes Day': Utilities.formatDate(aug, 'UTC', 'yyyy-MM-dd'), 'Chinese New Year': CNY_[y] ? y + '-' + CNY_[y] : '' };
  prev.forEach(function (h) {
    if (/eid/i.test(h.Name) || /closed/i.test(h.Type) || String(h.Where || '').trim() || seen[h.Name]) return; seen[h.Name] = 1; // local days are proclaimed each year
    var d = moved.hasOwnProperty(h.Name) ? moved[h.Name] : y + h.Date.slice(4);
    if (d) out.push({ Date: d, Name: h.Name, Type: h.Type, Observed: h.Observed || 'Y' });
  });
  return out;
}
function addNextYearHolidays() { try { return addNextYearHolidays__.apply(this, arguments); } finally { bumpAll_(); } }
function addNextYearHolidays__() {
  var y = +today_().slice(0, 4) + 1, have = rows_('Holidays').some(function (h) { return isIso_(h.Date) && +h.Date.slice(0, 4) === y; });
  var ui; try { ui = SpreadsheetApp.getUi(); } catch (x) {}
  if (have) { if (ui) ui.alert(y + ' holidays are already in the Holidays tab.'); return 0; }
  var rows = holidaysFor_(y); if (rows.length) append_('Holidays', rows);
  if (ui) ui.alert('Added ' + rows.length + ' holidays for ' + y + '. Eid’l Fitr and Eid’l Adha aren’t included: add them once the proclamation is out, and check the rest against it.');
  return rows.length;
}

var BIRTHDAY_LEAVE = { Code: 'BL', Name: 'Birthday Leave', Paid: 'Y', RequiresBalance: 'Y', AnnualGrant: 1, EligibleFrom: 'Regularization', CarryoverMax: 0, NoticeDays: 3, Notes: '1 day a year, taken in the birthday month (checked when a birthdate is on file). Doesn’t carry over.' };
function leaveNames_() { var m = { OFF: AGENCY_OFF.Name }; rows_('LeaveTypes').forEach(function (t) { if (t.Code) m[t.Code] = t.Name; }); return m; }
function leaveTypes_() {
  var hide = String(S_('HiddenLeaveTypes') || '').trim(), hidden = /^(none|-)$/i.test(hide) ? [] : hide.toUpperCase().split(/[,\s]+/);
  return rows_('LeaveTypes').filter(function (t) { return t.Code && hidden.indexOf(String(t.Code).toUpperCase()) < 0; }).map(function (t) {
    return {
      Code: t.Code, Name: t.Name || t.Code, Paid: t.Paid === '' ? true : yes_(t.Paid),
      RequiresBalance: t.RequiresBalance === '' ? (t.Paid === '' || yes_(t.Paid)) : yes_(t.RequiresBalance),
      Accrual: num_(t.AccrualPerMonth, null), Grant: num_(t.AnnualGrant, null),
      EligibleFrom: String(t.EligibleFrom || 'Hire'), Carry: num_(t.CarryoverMax, null), ForSex: String(t.ForSex || '').trim().toUpperCase().charAt(0), Notes: t.Notes,
      Calendar: /^cal/i.test(String(t.Counting || '')), Private: privLv_(t.Code),
      Notice: t.NoticeDays === '' || t.NoticeDays == null ? (t.Code === 'VL' ? num_(S_('VLNoticeDays'), 0) : 0) : num_(t.NoticeDays, 0)
    };
  });
}

/** When someone became regular. Status = Regular with no date: assume hire + probation (never later than today);
 *  no hire date either: assume the leave go-live date. Set the real date in the profile to override. */
function regDate_(e) {
  if (e.RegularizationDate) return e.RegularizationDate;
  if (!/^regular/i.test(String(e.EmploymentStatus || ''))) return '';
  var t = today_();
  if (!e.HireDate) { var g = S_('LeaveGoLive'); return isIso_(g) && g < t ? g : t; }
  var d = addMonths_(e.HireDate, SN_('ProbationMonths'));
  return d < t ? d : t;
}
function eligibleDate_(t, e) {
  var regular = /^regular/i.test(String(e.EmploymentStatus || ''));
  var hire = e.HireDate || (regular ? regDate_(e) : '');
  if (!hire) return '';
  var f = t.EligibleFrom.trim();
  if (/^regular/i.test(f)) return regDate_(e);
  if (/^\d+(\.\d+)?$/.test(f)) return addMonths_(hire, Math.round(+f));
  return hire;
}

/** Leave earned in calendar year y, counting up to `until`. Monthly accrual credits each full month after eligibility, at month-end. */
function earned_(t, elig, y, until) {
  if (!elig || elig > until) return 0;
  if (t.Accrual !== null) {
    var n = 0;
    for (var m = 1; m <= 12; m++) {
      var first = y + '-' + pad2_(m) + '-01', last = monthEnd_(y, m);
      if (first >= elig && last <= until) n++;
    }
    return n * t.Accrual;
  }
  if (t.Grant !== null) return +elig.slice(0, 4) <= y ? t.Grant : 0;
  return 0;
}

/** Leave types counted in calendar days (Maternity, Paternity, Special Leave Benefit for Women): every day in the range counts. */
function calLv_(code) { return !!code && leaveTypes_().some(function (t) { return t.Code === code && t.Calendar; }); }
/** Private leave types (Settings → PrivateLeaveTypes): HR only, the type and reason hidden from everyone else. */
function privLv_(code) { return !!code && String(S_('PrivateLeaveTypes') === '' || S_('PrivateLeaveTypes') == null ? 'VAWC,SLBW' : S_('PrivateLeaveTypes')).toUpperCase().split(/[,\s]+/).indexOf(String(code).toUpperCase()) >= 0; }
function leaveDays_(e, start, end, half, code) {
  if (calLv_(code)) { if (half) fail_('This leave is counted in whole calendar days.'); return dayList_(start, end).length; }
  var wd = workdays_(e), hol = holidays_(e), n = 0;
  dayList_(start, end).forEach(function (d) { if (wd[dow_(d)] && !hol[d]) n++; });
  if (half) { if (start !== end) fail_('A half-day leave must start and end on the same day.'); return n ? 0.5 : 0; }
  return n;
}

function balances_(e, asOf) {
  if (e._agency) return [AGENCY_OFF];
  var reqs = rows_('LeaveRequests').filter(function (r) { return r.EmpID === e.EmpID; });
  var adjs = rows_('LeaveAdjustments').filter(function (r) { return r.EmpID === e.EmpID && isIso_(r.Date); });
  var cur = +asOf.slice(0, 4), goLive = isIso_(S_('LeaveGoLive')) ? S_('LeaveGoLive') : '';
  var first = Math.max(e.HireDate ? +e.HireDate.slice(0, 4) : cur, goLive ? +goLive.slice(0, 4) : 0);
  adjs.forEach(function (a) { first = Math.min(first, +a.Date.slice(0, 4)); });
  first = Math.min(first, cur);
  var sex = String(e.Sex || '').trim().toUpperCase().charAt(0), ye = {};
  yeRows_().forEach(function (r) { if (r.EmpID === e.EmpID) ye[String(r.Year) + '|' + r.LeaveCode] = r; });
  return leaveTypes_().filter(function (t) { return !t.ForSex || t.ForSex === sex; }).map(function (t) { // sex-specific leave only for that sex; hidden until Sex is set
    var elig = eligibleDate_(t, e), bal = 0, last = null;
    var accrueFrom = elig && goLive && elig < goLive ? goLive : elig;
    var mine = reqs.filter(function (r) { return r.LeaveCode === t.Code; });
    for (var y = first; y <= cur; y++) {
      var prev = ye[(y - 1) + '|' + t.Code]; // a year-end decision overrides the CarryoverMax rule
      var opening = y === first ? 0 : prev ? num_(prev.CarryOver, 0) : (t.Carry === null ? bal : Math.max(0, Math.min(bal, t.Carry)));
      var earned = earned_(t, accrueFrom, y, y === cur ? asOf : y + '-12-31');
      var adj = sum_(adjs.filter(function (a) { return a.LeaveCode === t.Code && +a.Date.slice(0, 4) === y; }), function (a) { return num_(a.Days, 0); });
      var used = sum_(mine.filter(function (r) { return r.Status === 'Approved' && +String(r.StartDate).slice(0, 4) === y; }), function (r) { return num_(r.Days, 0); });
      bal = opening + earned + adj - used;
      last = { opening: opening, earned: earned, adjustments: adj, used: used };
    }
    var pending = sum_(mine.filter(function (r) { return r.Status === 'Pending'; }), function (r) { return num_(r.Days, 0); });
    return {
      Code: t.Code, Name: t.Name, Paid: t.Paid, RequiresBalance: t.RequiresBalance, Calendar: t.Calendar, Private: t.Private, Notice: t.Notice,
      Accrual: t.Accrual, Grant: t.Grant, EligibleOn: elig, Eligible: !!elig && elig <= asOf,
      EligibleFrom: t.EligibleFrom,
      Opening: r2_(last.opening), Earned: r2_(last.earned), Adjustments: r2_(last.adjustments), Used: r2_(last.used),
      Pending: r2_(pending), Balance: r2_(bal), Available: r2_(bal - pending)
    };
  });
}

/** Year-end decisions (LeaveYearEnd tab). Read safely so balances still work before setup adds the tab. */
function yeRows_() { try { return rows_('LeaveYearEnd'); } catch (x) { return []; } }
function yeTypes_() { return leaveTypes_().filter(function (t) { return t.Paid && t.RequiresBalance && t.Accrual !== null; }); }
/** Dates people read: "December 5, 2026". ISO stays in the Sheet and in code. */
var LMON_ = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function ld_(s) { s = String(s || ''); var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); return m ? LMON_[+m[2] - 1] + ' ' + (+m[3]) + ', ' + m[1] : s; }
/** Pay status of an entry: 'Paid · Dec 1–15' once a finalized run covered it; 'Next payroll' if its cutoff is already final; '' otherwise. */
function payState_(paidRun, d) {
  if (paidRun) { var r = rows_('PayrollRuns').filter(function (x) { return x.RunID === paidRun; })[0]; return 'Paid · ' + (r ? cutLbl_(r.PeriodStart, r.PeriodEnd) : paidRun); }
  return paidPeriod_(d) ? 'Next payroll' : '';
}
function paidPeriod_(d) {
  return rows_('PayrollRuns').some(function (r) { return r.Status === 'Final' && r.Type !== '13th Month' && r.PeriodStart <= d && d <= r.PeriodEnd; });
}
var YE_TAG = 'Leave conversion ';
/** Managers decide, per person and leave type, how many unused days carry into next year and how many are paid out. The rest is forfeited. */
function yearEnd_(req) {
  var y = +req.year || +today_().slice(0, 4), end = y + '-12-31', types = yeTypes_(), payDays = num_(S_('YearEndPayoutDays'), 5);
  var saved = {}; yeRows_().filter(function (r) { return +r.Year === y; }).forEach(function (r) { saved[r.EmpID + '|' + r.LeaveCode] = r; });
  var payDate = '';
  var people = people_().filter(function (e) { return !e._agency && isActive_(e, end); }).map(function (e) {
    var bals = balances_(e, end), c = compAsOf_(e, end), h = e._hist[e._hist.length - 1] || {}, rows = {}, any = false;
    types.forEach(function (t) {
      var b = bals.filter(function (x) { return x.Code === t.Code; })[0];
      if (!b || !b.EligibleOn || b.EligibleOn > end) return;
      var bal = b.Balance, s = saved[e.EmpID + '|' + t.Code], out = s ? num_(s.PayOut, 0) : 0;
      if (s && s.PayDate && !payDate) payDate = s.PayDate;
      // Default: pay out up to YearEndPayoutDays (5); the rest carries over.
      if (!s) out = r2_(Math.max(0, Math.min(bal, payDays))); // borrowed days (below zero) carry as they are
      rows[t.Code] = { Balance: r2_(bal), CarryOver: s ? num_(s.CarryOver, 0) : r2_(bal - out), PayOut: out,
        Saved: !!s, PayDate: s ? s.PayDate || '' : '', Locked: !!(s && out > 0 && isIso_(s.PayDate) && paidPeriod_(s.PayDate)) };
      any = true;
    });
    if (!any) return null;
    return { EmpID: e.EmpID, Name: name_(e), Position: h.Position || '', Department: h.Department || '', Daily: c && num_(c.BasicRate, 0) > 0 ? r2_(dailyRate_(c)) : null, rows: rows };
  }).filter(Boolean).sort(function (a, b) { return a.Name.localeCompare(b.Name); });
  return { year: y, payDays: payDays, types: types.map(function (t) { return { Code: t.Code, Name: t.Name, Carry: t.Carry }; }), people: people,
    payDate: payDate || y + '-12-30', decided: Object.keys(saved).length, taxFreeVL: 10 };
}

function saveYearEnd_(req, user) {
  var y = +req.year, payDate = String(req.payDate || '');
  if (!(y > 2000)) fail_('Pick a year.');
  var cur = yearEnd_({ year: y }), idx = {};
  cur.people.forEach(function (p) { idx[p.EmpID] = p; });
  var input = (req.rows || []), out = [], adds = [], touched = {}, tagOf = function (code) { return YE_TAG + y + ' · ' + code; };
  var payingNew = input.some(function (x) { var p = idx[x.EmpID], r = p && p.rows[x.LeaveCode]; return r && !r.Locked && num_(x.PayOut, 0) > 0; });
  if (payingNew) {
    if (!isIso_(payDate)) fail_('Pick the payroll date the payouts go out with.');
    if (paidPeriod_(payDate)) fail_('The payroll covering ' + ld_(payDate) + ' is already finalized. Pick a later cutoff.');
  }
  input.forEach(function (x) {
    var p = idx[x.EmpID], r = p && p.rows[x.LeaveCode];
    if (!r) fail_('No ' + x.LeaveCode + ' balance for ' + x.EmpID + ' in ' + y + '.');
    var carry = r2_(num_(x.CarryOver, 0)), pay = r2_(num_(x.PayOut, 0));
    if (pay < 0 || (carry < 0 && !(r.Balance < 0 && carry === r.Balance && pay === 0))) fail_(p.Name + ': days can’t be negative' + (r.Balance < 0 ? ' (borrowed days carry as they are: ' + r.Balance + ')' : '') + '.');
    if (carry + pay > r.Balance + 0.005) fail_(p.Name + ': ' + x.LeaveCode + ' carry-over and payout add up to ' + r2_(carry + pay) + ', but only ' + r.Balance + ' days are left.');
    if (r.Locked && pay !== r.PayOut) fail_(p.Name + ': the ' + x.LeaveCode + ' payout was already paid in a finalized payroll, so it can’t change.');
    if (pay > 0 && !r.Locked && p.Daily === null) fail_(p.Name + ' has no pay rate on file, so the payout can’t be computed.');
    var when = pay > 0 ? (r.Locked ? r.PayDate : payDate) : '';
    touched[p.EmpID + '|' + x.LeaveCode] = 1;
    out.push({ Year: y, EmpID: p.EmpID, LeaveCode: x.LeaveCode, Balance: r.Balance, CarryOver: carry, PayOut: pay, Forfeit: r2_(r.Balance - carry - pay),
      PayDate: when, Amount: pay > 0 && p.Daily !== null ? r2_(pay * p.Daily) : '', DecidedBy: user.empId, DecidedAt: now_() });
    if (r.Locked) return;
    if (pay > 0) {
      // Monetized unused vacation leave up to 10 days a year is tax-exempt (RR 11-2018); everything else is taxable.
      var free = x.LeaveCode === 'VL' ? Math.min(pay, cur.taxFreeVL) : 0, taxed = r2_(pay - free);
      if (free > 0) adds.push({ EmpID: p.EmpID, Kind: 'Earning', Taxable: 'N', Amount: r2_(free * p.Daily), Description: tagOf(x.LeaveCode) + ' (' + free + ' days, tax-exempt)', From: when, To: '', EnteredBy: user.empId });
      if (taxed > 0) adds.push({ EmpID: p.EmpID, Kind: 'Earning', Taxable: 'Y', Amount: r2_(taxed * p.Daily), Description: tagOf(x.LeaveCode) + ' (' + taxed + ' days)', From: when, To: '', EnteredBy: user.empId });
    }
  });
  if (!out.length) return { saved: 0 };
  rewrite_('LeaveYearEnd', function (r) { return !(+r.Year === y && touched[r.EmpID + '|' + r.LeaveCode]); }, out);
  var unlocked = {}; input.forEach(function (x) { var r = idx[x.EmpID].rows[x.LeaveCode]; if (!r.Locked) unlocked[x.EmpID + '|' + tagOf(x.LeaveCode)] = 1; });
  rewrite_('PayAdjustments', function (a) {
    var d = String(a.Description || ''), k = d.indexOf(YE_TAG + y + ' · ') === 0 ? a.EmpID + '|' + d.split(' (')[0] : '';
    return !(k && unlocked[k]);
  }, adds);
  return { saved: out.length, paidOut: adds.length, amount: r2_(adds.reduce(function (a, b) { return a + b.Amount; }, 0)) };
}

function leave_(req, user) {
  var id = target_(req, user, 'leave', true), e = emp_(id), t = today_();
  var types = leaveNames_();
  var requests = rows_('LeaveRequests').filter(function (r) { return r.EmpID === id; }).map(function (r) {
    var o = clean_(r); o.TypeName = types[r.LeaveCode] || r.LeaveCode; o.Stage = leaveStage_(r, e); o.CertNeeded = certNeeded_(r, t); delete o.MedCertFile; o.HasCert = !!r.MedCertFile; return o;
  }).sort(function (a, b) { return a.StartDate < b.StartDate ? 1 : -1; });
  var hol = holidays_(e);
  var upcoming = Object.keys(hol).filter(function (d) { return d >= t; }).sort().slice(0, 6)
    .map(function (d) { return { Date: d, Name: hol[d].Name, Type: hol[d].Type }; });
  return { balances: balances_(e, t), requests: requests, holidays: upcoming, workDays: e.WorkDays || S_('WorkDays'), absences: absencesOf_(id), extras: can_(user, 'pay') && (id !== user.empId || can_(user, 'setup')) ? extrasOf_(id) : [], adjustments: user.role === 'Admin' ? leaveAdjRows_(id) : [],
    rules: { vlNotice: num_(S_('VLNoticeDays'), 0), borrow: num_(S_('LeaveBorrowDays'), 0), certTypes: certTypes_() }, lateThisYear: lateFilings_(t.slice(0, 4))[e.EmpID] || 0, shift: { start: normTime_(e.ShiftStart || S_('ShiftStart')), end: normTime_(e.ShiftEnd || S_('ShiftEnd')) } };
}

/* Absences and undertime logged by HR or the supervisor (until attendance comes from the fingerprint machine).
   Every entry is deducted from pay in the cutoff its date falls in. */
function absRows_() { try { return rows_('Absences').filter(function (a) { return a.AbsID && a.EmpID && isIso_(a.Date) && a.Reversed !== 'Y'; }); } catch (x) { return []; } }
function absencesOf_(id) {
  var since = addDays_(today_(), -120);
  return rows_('Absences').filter(function (a) { return a.AbsID && a.EmpID === id && isIso_(a.Date) && a.Date >= since; }).map(function (a) { var o = clean_(a); o.Paid = payState_(a.PaidRun, a.Date); o.Reversed = a.Reversed === 'Y'; return o; })
    .sort(function (a, b) { return a.Date < b.Date ? 1 : -1; });
}
function canLogAbsence_(user, e) { return can_(user, 'attendance') || (e.SupervisorID === user.empId && e.EmpID !== user.empId); }
function logAbsence_(req, user) {
  var e = emp_(req.empId);
  if (e._agency) fail_('Agency merchandisers are paid by their agency.');
  if (!canLogAbsence_(user, e)) fail_('Only HR or ' + name_(e) + '’s supervisor can log this.');
  var date = String(req.date || ''), kind = req.kind === 'Undertime' || req.kind === 'Late' ? req.kind : 'Absent';
  var to = kind === 'Absent' && req.dateTo ? String(req.dateTo) : date;
  if (!isIso_(date) || !isIso_(to)) fail_('Pick the date.');
  if (to < date) fail_('The last day is before the first.');
  if (to > today_()) fail_('The date can’t be in the future.');
  if (dayList_(date, to).length > 31) fail_('Log at most a month at a time.');
  var mins = kind === 'Absent' ? '' : Math.round(num_(req.minutes, 0));
  if (kind !== 'Absent' && !(mins > 0 && mins < 600)) fail_(kind === 'Late' ? 'Enter how many minutes late, e.g. 15.' : 'Enter the minutes short, e.g. 45.');
  // Over several days, days off, holidays and days already logged are skipped; one day is checked as entered.
  var many = to > date, wd = workdays_(e), hol = allHolidays_(e), skipped = 0;
  var days = dayList_(date, to).filter(function (d) {
    var off = many && (!wd[dow_(d)] || (hol[d] && hol[d].Observed)), dup = kind === 'Absent' && absRows_().some(function (a) { return a.EmpID === e.EmpID && a.Date === d && a.Kind === 'Absent'; });
    if (off || (dup && many)) { skipped++; return false; }
    if (dup) fail_(name_(e) + ' is already logged absent on ' + ld_(d) + '.');
    if (hol[d] && hol[d].Observed && hol[d].Type === 'Closed') fail_('The company is closed on ' + ld_(d) + ' (' + hol[d].Name + ').');
    // A day can be leave or an absence, not both.
    var lv = rows_('LeaveRequests').filter(function (r) { return r.EmpID === e.EmpID && (r.Status === 'Approved' || r.Status === 'Pending') && r.StartDate <= d && (r.EndDate || r.StartDate) >= d; })[0];
    if (lv && (kind === 'Absent' || !yes_(lv.HalfDay))) fail_(name_(e) + ' has ' + (lv.Status === 'Pending' ? 'pending ' : '') + 'leave on ' + ld_(d) + '. ' + (lv.Status === 'Pending' ? 'Decide the leave first.' : 'Cancel the leave first if they were absent instead.'));
    return true;
  });
  if (!days.length) fail_('Nothing to log: every day in that range is a day off, a holiday or already logged.');
  var note = String(req.notes || '').trim().slice(0, 300), at = now_();
  var rows = days.map(function (d) { return { AbsID: id_('AB'), EmpID: e.EmpID, Date: d, Kind: kind, Minutes: mins, Notes: note, EnteredBy: user.empId, EnteredAt: at }; });
  append_('Absences', rows);
  var out = rows[0]; out.count = rows.length; out.skipped = skipped;
  return out;
}
/* Extra pay and deductions for one person, logged by the HR Manager or an Admin. Overtime and holiday or day-off work are
   suggested from the pay rules (hours × hourly rate × the rule's percentage) and saved as the amount HR confirms. */
function extraRates_(req, user) {
  // Pay entries are payroll's: HR Manager and Admins only, like every other pay record.
  var e = emp_(req.empId), c = compAsOf_(e, req.date || today_()), rate = c ? num_(c.BasicRate, NaN) : NaN;
  var hourly = !c || isNaN(rate) || rate <= 0 ? null : r2_(dailyRate_(c) / SN_('HoursPerDay'));
  var daily = c && c.PayType === 'Daily'; // the same rates logExtra_ uses; full = the whole day is paid at this rate (not a premium on top)
  return { hourly: hourly, ot: SN_('OTMultiplier'), regular: SN_('RegularHolidayPremium'), special: (daily ? 1 : 0) + SN_('SpecialHolidayPremium'), rest: 1 + SN_('RestDayPremium'),
    full: { ot: true, regular: false, special: !!daily, rest: true } };
}
function logExtra_(req, user) {
  var e = emp_(req.empId);
  if (e._agency) fail_('Agency merchandisers are paid by their agency.');
  var date = String(req.date || ''), type = String(req.type || ''), hours = num_(req.hours, 0), amt = r2_(num_(req.amount, NaN));
  if (!isIso_(date)) fail_('Pick the date.');
  var L = { ot: 'Overtime', regular: 'Regular holiday work', special: 'Special day work', rest: 'Day-off work', earning: 'Other earning', deduction: 'Deduction' };
  if (!L[type]) fail_('Pick what to log.');
  var timed = ['ot', 'regular', 'special', 'rest'].indexOf(type) >= 0;
  if (timed && !(hours > 0 && hours <= 24)) fail_('Enter the hours, e.g. 2.5.');
  if (timed) { var room = otRoom_(e, date, user); if (room !== null) {
    if (noOT_(e)) fail_(name_(e) + ' is in ' + (summary_(e, false) || {}).Department + ', which has no overtime scheme.');
    if (room <= 0) fail_('No approved overtime for ' + name_(e) + ' on ' + ld_(date) + '. Their manager files an overtime request first (My team → Request overtime).');
    if (hours > room + 1e-9) fail_('Only ' + num_(r2_(room), 0) + ' approved hour' + (room === 1 ? '' : 's') + ' left for ' + name_(e) + ' on ' + ld_(date) + '. More needs a new overtime request.'); } }
  if (timed && !(amt > 0)) {
    // No amount given (a supervisor, or HR left it blank): hours × hourly rate × the pay rule for that kind of work.
    var c = compAsOf_(e, date), rate = c ? num_(c.BasicRate, NaN) : NaN;
    if (!c || isNaN(rate) || rate <= 0) fail_(name_(e) + ' has no pay rate yet. Enter the amount instead.');
    // The premium alone where the day is already paid (regular holidays for everyone; special days for monthly pay); the full rate where it isn't
    // (a day off: 130%; a special day for daily pay: 130%). Overtime is always hours × hourly × OTMultiplier.
    var daily = c.PayType === 'Daily';
    var pct = { ot: SN_('OTMultiplier'), regular: SN_('RegularHolidayPremium'), special: (daily ? 1 : 0) + SN_('SpecialHolidayPremium'), rest: 1 + SN_('RestDayPremium') }[type];
    amt = r2_(hours * dailyRate_(c) / SN_('HoursPerDay') * pct);
  }
  if (!(amt > 0)) fail_('Enter the amount.');
  var note = String(req.notes || '').trim().slice(0, 200);
  var desc = timed ? L[type] + ', ' + hours + ' h on ' + ld_(date) : (note || L[type]);
  if (timed && note) desc += ' · ' + note;
  var row = { EmpID: e.EmpID, Kind: type === 'deduction' ? 'Deduction' : 'Earning', Taxable: type === 'deduction' ? 'N' : (type === 'earning' && req.taxable === 'N' ? 'N' : 'Y'),
    Amount: amt, Description: desc, From: date, To: date, EnteredBy: user.empId, Type: type, Hours: timed ? hours : '' };
  append_('PayAdjustments', [row]);
  return row;
}
/* Incentives for a whole draft run at once: one earning per person per label, dated the last day of the cutoff, so the run picks it up.
   Sending a person again with the same label changes their amount; sending 0 (a cleared box) removes it. */
function incRun_(req) {
  var run = rows_('PayrollRuns').filter(function (r) { return r.RunID === req.runId; })[0];
  if (!run) fail_('Payroll run not found.');
  return run;
}
function incSame_(p, run, label) { return p.Kind === 'Earning' && p.Type === 'earning' && isIso_(p.From) && p.From >= run.PeriodStart && p.From <= run.PeriodEnd && String(p.Description || '').trim().toLowerCase() === String(label).trim().toLowerCase(); }
function runIncentives_(req, user) {
  var run = incRun_(req), ids = {}; rows_('Payslips').forEach(function (p) { if (p.RunID === run.RunID) ids[p.EmpID] = 1; });
  return rows_('PayAdjustments').filter(function (p) { return ids[p.EmpID] && p.Kind === 'Earning' && p.Type === 'earning' && isIso_(p.From) && p.From >= run.PeriodStart && p.From <= run.PeriodEnd; })
    .map(function (p) { return { Row: p._row, EmpID: p.EmpID, Description: p.Description || '', Amount: num_(p.Amount, 0), Taxable: p.Taxable || 'Y', From: p.From }; });
}
function logIncentives_(req, user) {
  var run = incRun_(req);
  if (run.Status !== 'Draft' || run.Type !== 'Regular') fail_('Incentives go on a draft regular run.');
  var label = String(req.label || '').trim().slice(0, 120) || 'Incentive', tax = req.taxable === 'N' ? 'N' : 'Y';
  var added = 0, changed = 0, removed = 0, total = 0, errors = [], drop = {};
  (req.rows || []).forEach(function (x) {
    var amt = r2_(num_(x.amount, 0)), had = rows_('PayAdjustments').filter(function (p) { return p.EmpID === x.empId && incSame_(p, run, label); });
    try {
      if (!(amt > 0)) { had.forEach(function (p) { drop[p._row] = p; }); return; }
      total = r2_(total + amt);
      if (had.length) { update_('PayAdjustments', had[0], { Amount: amt, Taxable: tax }); had.slice(1).forEach(function (p) { drop[p._row] = p; }); changed++; return; }
      logExtra_({ empId: x.empId, type: 'earning', date: run.PeriodEnd, amount: amt, taxable: tax, notes: label }, user); added++;
    } catch (er) { errors.push(x.empId + ': ' + (er.message || er)); }
  });
  var rows = Object.keys(drop).map(function (k) { return drop[k]; });
  if (rows.length) {
    rewrite_('PayAdjustments', function (p) { return !drop[p._row]; }, []); removed = rows.length;
    rows.forEach(function (p) { logDel_(user, p.EmpID, 'PayAdjustment ' + p.From + ' Earning ' + p.Amount + ' ' + (p.Description || '')); });
  }
  return { done: added + changed, added: added, changed: changed, removed: removed, total: total, errors: errors };
}
function extrasOf_(id) {
  var since = addDays_(today_(), -120);
  return rows_('PayAdjustments').filter(function (p) { return p.EmpID === id && isIso_(p.From) && p.From >= since; })
    .map(function (p) { return { Row: p._row, Date: p.From, Kind: p.Kind, Taxable: p.Taxable, Amount: num_(p.Amount, 0), Description: p.Description, Paid: payState_(p.PaidRun, p.From), Reversed: p.Reversed === 'Y' }; })
    .sort(function (a, b) { return a.Date < b.Date ? 1 : -1; });
}
function deleteExtra_(req, user) {
  var mgr = can_(user, 'pay'); if (!mgr) serverOnly_(); // without pay access, pay records aren't on this device
  var p = rows_('PayAdjustments').filter(function (x) { return x._row === +req.row && x.EmpID === req.empId && String(x.From) === String(req.date); })[0];
  if (!p) fail_('That entry changed. Refresh and try again.');
  if (!mgr && TIMED_.indexOf(p.Type) < 0) fail_('Only the HR Manager can remove pay entries.');
  if (p.PaidRun) fail_('Already paid in payroll ' + p.PaidRun + '. Reverse it instead: the next payroll puts it right.');
  rewrite_('PayAdjustments', function (x) { return x._row !== p._row; }, []);
  logDel_(user, p.EmpID, 'PayAdjustment ' + p.From + ' ' + p.Kind + ' ' + p.Amount + ' ' + (p.Description || ''));
  return true;
}
var TIMED_ = ['ot', 'regular', 'special', 'rest']; // hours worked: attendance. Everything else in PayAdjustments is pay.
/* ---------- The cutoff sheet: everyone on payroll × every day of the cutoff, so HR can fix attendance, leave and
   overtime in one place before computing. Every mark is saved to the person's own records, same as from their profile. ---------- */
function cutoffPeople_(start, end) {
  return people_().filter(function (e) { return !e._agency && e.HireDate && e.HireDate <= end && !(e.SeparationDate && e.SeparationDate < start); });
}
function cutoffRange_(req) {
  var start = String(req.start || ''), end = String(req.end || '');
  if (!isIso_(start) || !isIso_(end) || start > end) fail_('Pick the cutoff dates.');
  if (dayList_(start, end).length > 16) fail_('A cutoff is at most 16 days.');
  return { start: start, end: end };
}
function cutoffSheet_(req, user) {
  // HR Associates encode attendance here too, but pay stays with the HR Manager: they see hours, never amounts or one-off pay.
  var mgr = can_(user, 'pay'); if (!mgr) serverOnly_();
  var R = cutoffRange_(req), start = R.start, end = R.end, hol = allHolidays_(), wdDefault = workdays_({});
  var days = dayList_(start, end).map(function (d) { var h = hol[d] && hol[d].Observed ? hol[d] : null, cl = h && h.Type === 'Closed';
    return { d: d, dow: dow_(d), hol: h && !cl ? { name: h.Name, type: h.Type } : null, closed: cl ? h.Name : '', rest: cl || !wdDefault[dow_(d)], paid: !!paidPeriod_(d) }; });
  var ppl = cutoffPeople_(start, end), M = {}, idx = {};
  ppl.forEach(function (e) { M[e.EmpID] = {}; idx[e.EmpID] = 1; });
  var put = function (id, d, x) { if (!idx[id] || d < start || d > end) return; (M[id][d] = M[id][d] || []).push(x); };
  absRows_().forEach(function (a) { put(a.EmpID, a.Date, { t: a.Kind === 'Late' ? 'late' : a.Kind === 'Undertime' ? 'ut' : 'abs', id: a.AbsID, m: num_(a.Minutes, 0), note: a.Notes || '', paid: a.PaidRun ? payState_(a.PaidRun) : '' }); });
  var LT = {}; leaveTypes_().forEach(function (t) { LT[t.Code] = t; });
  rows_('LeaveRequests').forEach(function (r) {
    if (!idx[r.EmpID] || (r.Status !== 'Approved' && r.Status !== 'Pending')) return;
    var e2 = r.EndDate || r.StartDate; if (r.StartDate > end || e2 < start) return;
    var t = LT[r.LeaveCode] || {};
    dayList_(maxS_(r.StartDate, start), minS_(e2, end)).forEach(function (d) {
      put(r.EmpID, d, { t: 'lv', id: r.ReqID, code: r.LeaveCode, name: t.Name || r.LeaveCode, unpaid: t.Paid === false, half: yes_(r.HalfDay), part: r.HalfDayPart || '', pending: r.Status === 'Pending', from: r.StartDate, to: e2, reason: r.Reason || '' });
    });
  });
  rows_('PayAdjustments').forEach(function (p) {
    if (!isIso_(p.From)) return;
    var t = p.Type || (p.Kind === 'Deduction' ? 'deduction' : 'earning');
    if (!mgr && TIMED_.indexOf(t) < 0) return;
    if (p.Reversed === 'Y') return;
    var x = { t: t, row: p._row, h: num_(p.Hours, 0), desc: p.Description || '', ded: p.Kind === 'Deduction', paid: p.PaidRun ? payState_(p.PaidRun) : '' };
    if (mgr) x.amt = num_(p.Amount, 0);
    put(p.EmpID, p.From, x);
  });
  if (useAtt_()) attRows_(start, end).forEach(function (a) { put(a.EmpID, a.Date, { t: 'att', tin: a.TimeIn || '', tout: a.TimeOut || '', ot: num_(a.OTHours, 0) }); });
  var leaveOpts = {};
  ppl.forEach(function (e) { leaveOpts[e.EmpID] = balances_(e, today_()).filter(function (b) { return !b.RequiresBalance || b.Eligible; }).map(function (b) { return b.Code; }); });
  return { start: start, end: end, days: days, rates: { ot: SN_('OTMultiplier'), regular: SN_('RegularHolidayPremium'), special: SN_('SpecialHolidayPremium'), rest: SN_('RestDayPremium') },
    leaveTypes: leaveTypes_().map(function (t) { return { Code: t.Code, Name: t.Name }; }), leaveOpts: leaveOpts,
    people: ppl.map(function (e) { var sm = summary_(e, false) || {}, mine = allHolidays_(e), lh = {};
        days.forEach(function (x) { var h = mine[x.d]; if (h && h.Observed && h.Where && !hol[x.d]) lh[x.d] = { name: h.Name + ' (' + h.Where + ')', type: h.Type }; }); // local special days for their city
        return { EmpID: e.EmpID, Name: name_(e), Department: sm.Department || '', Position: sm.Position || '', marks: M[e.EmpID], lh: lh }; })
      // Executive first, then departments A to Z, people A to Z within each.
      .sort(function (a, b) { var x = /^exec/i.test(a.Department) ? 0 : 1, y = /^exec/i.test(b.Department) ? 0 : 1;
        return x - y || (a.Department === b.Department ? (a.Name < b.Name ? -1 : 1) : a.Department < b.Department ? -1 : 1); }) };
}
/** Marks many days at once. Each day is checked the same way as logging it from the profile; days that can't take the mark are listed, not fatal. */
function cutoffApply_(req, user) {
  if (!can_(user, 'pay')) serverOnly_(); // overtime is worked out from pay rates, which only Google holds without pay access
  var cells = (req.cells || []).filter(function (c) { return c && c.empId && isIso_(c.date); }).slice(0, 2000), mark = String(req.mark || ''), done = 0, skipped = [];
  if (!cells.length) fail_('Pick at least one day.');
  var why = function (c, x) { var n = c.empId; try { n = name_(emp_(c.empId)); } catch (y) { } skipped.push({ name: n, date: c.date, why: String(x && x.message || x) }); };
  if (mark === 'leave') {
    // One request per person per run of days next to each other.
    var by = {}; cells.forEach(function (c) { (by[c.empId] = by[c.empId] || []).push(c.date); });
    Object.keys(by).forEach(function (id) {
      var ds = by[id].filter(function (d, i, a) { return a.indexOf(d) === i; }).sort(), runs = [];
      ds.forEach(function (d) { var last = runs[runs.length - 1]; if (last && addDays_(last.to, 1) === d) last.to = d; else runs.push({ from: d, to: d }); });
      runs.forEach(function (r) {
        try { var x = fileLeave_({ empId: id, code: req.code, start: r.from, end: r.to, halfDay: !!req.halfDay && r.from === r.to, halfDayPart: req.halfDayPart || 'AM', reason: String(req.reason || '').trim() || 'Logged from the payroll cutoff sheet' }, user, { sheet: true }); done += num_(x.Days, 0); }
        catch (x) { why({ empId: id, date: r.from }, x); }
      });
    });
    return { done: done, skipped: skipped, unit: 'leave days' };
  }
  cells.forEach(function (c) {
    try {
      if (mark === 'Absent' || mark === 'Late' || mark === 'Undertime') logAbsence_({ empId: c.empId, date: c.date, kind: mark, minutes: req.minutes, notes: req.notes }, user);
      else if (mark === 'worked') {
        // Holiday or day-off work: the day decides the premium.
        var h = allHolidays_(emp_(c.empId))[c.date], off = !workdays_({})[dow_(c.date)];
        var ty = h && h.Observed && h.Type !== 'Closed' ? (h.Type === 'Regular' ? 'regular' : 'special') : off && !h && otDays_()[dow_(c.date)] ? 'ot' : off || (h && h.Observed) ? 'rest' : '';
        if (!ty) fail_('That’s a regular workday. Use Overtime for extra hours.');
        logExtra_({ empId: c.empId, date: c.date, type: ty, hours: req.hours, notes: req.notes }, user);
      }
      else if (['ot', 'regular', 'special', 'rest'].indexOf(mark) >= 0) logExtra_({ empId: c.empId, date: c.date, type: mark, hours: req.hours, notes: req.notes }, user);
      else fail_('Pick what to mark.');
      done++;
    } catch (x) { why(c, x); }
  });
  return { done: done, skipped: skipped, unit: 'days' };
}
/** Clears the hub's own marks on the picked days: absences, lates, undertime and overtime or holiday work. Leave is cancelled
    only when the whole request is inside what was picked. One-off earnings and deductions stay; remove those from the day itself. */
function cutoffClear_(req, user) {
  if (!can_(user, 'pay')) serverOnly_();
  var cells = (req.cells || []).filter(function (c) { return c && c.empId && isIso_(c.date); }).slice(0, 2000), pick = {}, n = 0, kept = [];
  if (!cells.length) fail_('Pick at least one day.');
  cells.forEach(function (c) { pick[c.empId + '|' + c.date] = 1; });
  var hit = function (id, d) { return pick[id + '|' + d]; }, paidN = 0;
  var absGone = absRows_().filter(function (a) { if (!hit(a.EmpID, a.Date)) return false; if (a.PaidRun) { paidN++; return false; } return true; });
  if (absGone.length) { var ids = {}; absGone.forEach(function (a) { ids[a.AbsID] = 1; }); rewrite_('Absences', function (x) { return !ids[x.AbsID]; }, []); n += absGone.length; }
  var adjGone = rows_('PayAdjustments').filter(function (p) { if (!(TIMED_.indexOf(p.Type) >= 0 && hit(p.EmpID, p.From)) || p.Reversed === 'Y') return false; if (p.PaidRun) { paidN++; return false; } return true; });
  if (adjGone.length) { var rws = {}; adjGone.forEach(function (p) { rws[p._row] = 1; logDel_(user, p.EmpID, 'PayAdjustment ' + p.From + ' ' + p.Amount + ' ' + (p.Description || '')); }); rewrite_('PayAdjustments', function (x) { return !rws[x._row]; }, []); n += adjGone.length; }
  rows_('LeaveRequests').filter(function (r) { return (r.Status === 'Approved' || r.Status === 'Pending') && dayList_(r.StartDate, r.EndDate || r.StartDate).some(function (d) { return pick[r.EmpID + '|' + d]; }); }).forEach(function (r) {
    var all = dayList_(r.StartDate, r.EndDate || r.StartDate).every(function (d) { return pick[r.EmpID + '|' + d]; });
    if (!all) { kept.push(name_(emp_(r.EmpID)) + '’s leave ' + ld_(r.StartDate) + '–' + ld_(r.EndDate || r.StartDate)); return; }
    try { decideLeave_({ reqId: r.ReqID, decision: 'Cancelled' }, user); n++; } catch (x) { kept.push(name_(emp_(r.EmpID)) + ': ' + x.message); }
  });
  if (paidN) kept.push(paidN + ' already-paid entr' + (paidN === 1 ? 'y' : 'ies') + ' (reverse those from the person’s page)');
  return { cleared: n, kept: kept };
}
function deleteAbsence_(req, user) {
  var a = absRows_().filter(function (x) { return x.AbsID === req.absId; })[0];
  if (!a) fail_('That entry is gone.');
  if (!canLogAbsence_(user, emp_(a.EmpID))) fail_('Only HR or the supervisor can remove this.');
  if (a.PaidRun) fail_('Already deducted in payroll ' + a.PaidRun + '. Reverse it instead: the next payroll puts it right.');
  rewrite_('Absences', function (x) { return x.AbsID !== a.AbsID; }, []);
  return true;
}

/* One set of checks for filing a leave and for changing a pending one. */
function borrow_(bal) { return bal && bal.Accrual !== null ? num_(S_('LeaveBorrowDays'), 0) : 0; }
/* Half day comes from the times: a one-day leave covering half the person's shift or less counts as half a day
   (morning if it starts before 12:00, afternoon otherwise). Without times, the old halfDay flag still applies. */
function mins_(t) { var m = String(t || '').match(/^(\d{2}):(\d{2})$/); return m ? +m[1] * 60 + +m[2] : null; }
function halfFromTimes_(e, req) {
  if (req._part) { req.halfDay = false; req.halfDayPart = ''; return; } // a split leave is whole days
  var st = mins_(normTime_(req.startTime)), et = mins_(normTime_(req.endTime));
  if (st === null || et === null) return;
  var a = mins_(normTime_(e.ShiftStart || S_('ShiftStart'))), b = mins_(normTime_(e.ShiftEnd || S_('ShiftEnd'))), len = a !== null && b !== null && b > a ? b - a : 540;
  var one = (req.end || req.start) === req.start;
  req.halfDay = one && et > st && (et - st) * 2 <= len;
  req.halfDayPart = req.halfDay ? (st < 720 ? 'AM' : 'PM') : '';
}
function checkLeave_(e, req, user, selfFiled, exceptId) {
  halfFromTimes_(e, req); if (calLv_(String(req.code || ''))) { req.halfDay = false; req.halfDayPart = ''; }
  var code = String(req.code || ''), start = req.start, end = req.end || req.start, half = !!req.halfDay, t = today_();
  var bal = balances_(e, t).filter(function (b) { return b.Code === code; })[0];
  if (!bal) { var lt = leaveTypes_().filter(function (x) { return x.Code === code; })[0]; if (lt && lt.ForSex) fail_(lt.Name + (e.Sex ? ' doesn’t apply to this employee.' : ' needs the employee’s Sex on their profile first.')); }
  if (!bal) fail_('Unknown leave type.');
  if (!isIso_(start) || !isIso_(end)) fail_('Pick valid dates.');
  if (start > end) fail_('End date is before start date.');
  if (!String(req.reason || '').trim()) fail_('Add a short reason.');
  if (half && req.halfDayPart && ['AM', 'PM'].indexOf(req.halfDayPart) < 0) fail_('Pick morning or afternoon.');
  if (half && !req.halfDayPart) fail_('Pick which half: morning or afternoon.');
  // Vacation Leave needs notice when the employee files it; HR or a supervisor logging it on their behalf can enter any date.
  // Inside the notice period only HR can file it, and it's marked as a late filing on the person's record.
  var notice = bal.Notice || 0, late = notice > 0 && start < addDays_(t, notice);
  if (late && selfFiled) fail_(bal.Name + ' must be filed at least ' + notice + ' days ahead. The earliest you can start is ' + ld_(addDays_(t, notice)) + '. For anything sooner, ask HR to file it for you. HR keeps a record of late filings.');
  if (late && !exceptId && !can_(user, 'leave')) fail_(bal.Name + ' starting before ' + ld_(addDays_(t, notice)) + ' is a late filing. Only HR can file it.');
  if (code === 'BL' && !bmd_(e)) fail_(e.EmpID === user.empId ? 'Birthday Leave needs your birthdate on your profile. Ask HR to add it.' : 'Birthday Leave needs ' + name_(e) + '’s birthdate on their profile first.');
  if (code === 'BL' && bmd_(e) && (start.slice(5, 7) !== bmd_(e).slice(0, 2) || end.slice(5, 7) !== bmd_(e).slice(0, 2)))
    fail_('Birthday Leave is taken in your birthday month (' + ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][+bmd_(e).slice(0, 2) - 1] + ').');
  var logged = absRows_().filter(function (a) { return a.EmpID === e.EmpID && a.Date >= start && a.Date <= end && (a.Kind === 'Absent' || !half) && !a.PaidRun; })[0]; // a paid absence stays on record; the leave replaces it and the next payroll settles the difference
  if (logged) fail_(e.EmpID === user.empId ? 'You’re logged ' + (logged.Kind === 'Absent' ? 'absent' : 'with undertime') + ' on ' + ld_(logged.Date) + '. Ask HR or your supervisor to remove it if it should be leave.'
    : name_(e) + ' is logged ' + (logged.Kind === 'Absent' ? 'absent' : 'with undertime') + ' on ' + ld_(logged.Date) + '. Remove that entry first if it should be leave instead.');
  var days = leaveDays_(e, start, end, half, code);
  if (code === 'BL' && days !== 1) fail_('Birthday Leave is taken as one whole day.');
  if (!days) fail_('No working days in that range (days off and holidays don’t count).');
  var clash = rows_('LeaveRequests').filter(function (r) {
    return r.EmpID === e.EmpID && r.ReqID !== exceptId && (r.Status === 'Pending' || r.Status === 'Approved') && r.StartDate <= end && r.EndDate >= start;
  })[0];
  if (clash) fail_('Overlaps ' + (e.EmpID === user.empId ? 'your ' : name_(e) + '’s ') + clash.Status.toLowerCase() + ' leave on ' + ld_(clash.StartDate) + '.');
  if (bal.RequiresBalance) {
    if (!bal.Eligible) fail_(bal.Name + ' becomes available ' + (bal.EligibleOn ? 'on ' + ld_(bal.EligibleOn) : 'after regularization') + '.');
    var mine = exceptId ? rows_('LeaveRequests').filter(function (r) { return r.ReqID === exceptId && r.Status === 'Pending'; })[0] : null;
    var avail = r2_(bal.Available + (mine && mine.LeaveCode === code ? num_(mine.Days, 0) : 0)), can = r2_(avail + borrow_(bal));
    if (days > can) fail_('Not enough ' + bal.Name + '. Available: ' + avail + ' day(s)' + (borrow_(bal) ? ' (plus ' + borrow_(bal) + ' you can borrow)' : '') + ', requested: ' + days + '.');
  }
  return { code: code, start: start, end: end, half: half, days: days, bal: bal, part: half ? req.halfDayPart : '', late: late };
}

/* Leave goes to the person's direct manager first, then HR gives the final approval.
   A manager who is also HR (or has no one above them on the HR side) decides in one step. */
var LV_COLS_ = ['StartTime', 'EndTime', 'ReturnDate', 'MgrBy', 'MgrAt', 'MgrNote', 'LateNotice', 'GroupID'];
/** Late filings (leave filed inside its type's notice period, so HR had to file it), per person, for a year. */
function lateFilings_(year) { var n = {}; rows_('LeaveRequests').forEach(function (r) { if (r.LateNotice === 'Y' && String(r.StartDate).slice(0, 4) === String(year)) n[r.EmpID] = (n[r.EmpID] || 0) + 1; }); return n; }
function hrDecides_(user, e) {
  if (e.EmpID === user.empId) return canDecideLeave_(user, e) === 'self';
  return can_(user, 'leave') && (ROLE_RANK[role_(e)] >= ROLE_RANK.Manager ? ROLE_RANK[user.role] >= ROLE_RANK.Manager : true);
}
function mgrStep_(e) {
  if (!e.SupervisorID || e.SupervisorID === e.EmpID) return null;
  var s; try { s = emp_(e.SupervisorID); } catch (x) { return null; }
  if (!isActive_(s, today_()) || s.PortalRole === 'Disabled') return null;
  return hrDecides_({ empId: s.EmpID, role: role_(s), name: name_(s) }, e) ? null : s;
}
/** '' when decided; 'Manager' while it waits for the direct manager; 'HR' while it waits for HR's final approval. */
function leaveStage_(r, e) { if (r.Status !== 'Pending') return ''; if (privLv_(r.LeaveCode)) return 'HR'; try { e = e || emp_(r.EmpID); } catch (x) { return 'HR'; } return !r.MgrAt && mgrStep_(e) ? 'Manager' : 'HR'; }
/** Is this pending request waiting on this user right now? */
function leaveTurn_(user, r, e) {
  if (r.Status !== 'Pending') return false;
  try { e = e || emp_(r.EmpID); } catch (x) { return false; }
  return leaveStage_(r, e) === 'Manager' ? e.SupervisorID === user.empId : hrDecides_(user, e);
}
function hrDeciders_(e) { var t = today_(); return people_().filter(function (p) { return !p._agency && p.EmpID !== e.EmpID && isActive_(p, t) && p.PortalRole !== 'Disabled' && hrDecides_({ empId: p.EmpID, role: role_(p) }, e); }); }
/** Times and the return-to-work date, checked the same way for filing and changing. */
function leaveWhen_(req, c, need) {
  // need: the employee filing their own. HR or a manager logging for someone may leave any of these blank.
  var st = normTime_(req.startTime), et = normTime_(req.endTime), back = String(req.returnDate || '');
  if (!st && (need || req.startTime)) fail_('Add the time your leave starts.');
  if (!et && (need || req.endTime)) fail_('Add the time your leave ends.');
  if (st && et && c.start === c.end && et <= st) fail_('The end time is before the start time.');
  if (back || need) { if (!isIso_(back)) fail_('Add the date you’ll be back at work.'); if (back < c.end) fail_('Your return date is before your leave ends.'); }
  var o = {}; if (st) o.StartTime = st; if (et) o.EndTime = et; if (back) o.ReturnDate = back; return o;
}
function t12_(t) { var m = String(t || '').match(/^(\d{1,2}):(\d{2})/); return m ? ((+m[1] % 12) || 12) + ':' + m[2] + (+m[1] < 12 ? ' AM' : ' PM') : ''; }
function lvWhenTxt_(r) { return ld_(r.StartDate) + (r.StartTime ? ', ' + t12_(r.StartTime) : '') + ' to ' + ld_(r.EndDate || r.StartDate) + (r.EndTime ? ', ' + t12_(r.EndTime) : '') + (r.ReturnDate ? '<br>Back at work: <b>' + ld_(r.ReturnDate) + '</b>' : ''); }
/** Working days in a range for this person (days off and holidays skipped): the File a leave form uses it to offer a split. */
function leaveSpan_(req, user) {
  var id = req.empId ? target_(req, user, 'leave') : user.empId, e = emp_(id);
  if (!isIso_(req.start) || !isIso_(req.end || req.start) || (req.end || req.start) < req.start) return { days: 0 };
  return { days: calLv_(req.code) ? dayList_(req.start, req.end || req.start).length : workDates_(e, req.start, req.end || req.start).length };
}
/* A leave paid from more than one bucket (e.g. 2 days Vacation Leave + 2 days Sick Leave). The working days are handed out
   in order: the first type's days first, then the next. Each part is its own request (so balances and payroll stay per type),
   tied together by a GroupID: approving, rejecting or cancelling one does the whole leave. */
function fileSplit_(req, user, id, e, byLead) {
  var self = id === user.empId, dates = workDates_(e, req.start, req.end || req.start);
  if (!dates.length) fail_('No working days in that range (days off and holidays don’t count).');
  var parts = req.split.map(function (p) { return { code: String(p.code || ''), days: Number(p.days) }; }).filter(function (p) { return p.days > 0; });
  if (parts.some(function (p) { return p.days !== Math.floor(p.days); })) fail_('Split a leave in whole days.');
  var acc = {}; leaveTypes_().forEach(function (t) { if (t.Accrual !== null || t.Code === 'LWOP') acc[t.Code] = 1; });
  var seen = {}; parts.forEach(function (p) { if (p.code === 'BL') fail_('Birthday Leave can’t be part of a split. It’s taken as one whole day on its own.');
    if (!acc[p.code]) fail_((leaveNames_()[p.code] || p.code) + ' can’t be part of a split. It’s filed on its own.'); if (seen[p.code]) fail_('Each leave type once in a split.'); seen[p.code] = 1; });
  var sum = parts.reduce(function (a, p) { return a + p.days; }, 0);
  if (sum !== dates.length) fail_('The split adds up to ' + sum + ' day/s, but the leave is ' + dates.length + ' working day/s.');
  var sh = { s: normTime_(e.ShiftStart || S_('ShiftStart')) || '08:00', e: normTime_(e.ShiftEnd || S_('ShiftEnd')) || '17:00' };
  var gid = id_('LG'), i = 0, rows = [], at = now_(), reason = String(req.reason || '').trim().slice(0, 500);
  ensureCols_('LeaveRequests', LV_COLS_);
  parts.forEach(function (p, k) {
    var ds = dates.slice(i, i + p.days); i += p.days; var last = k === parts.length - 1;
    var pr = { code: p.code, start: ds[0], end: ds[ds.length - 1], reason: reason, _part: 1,
      startTime: k === 0 ? req.startTime : sh.s, endTime: last ? req.endTime : sh.e, returnDate: last ? req.returnDate : '' };
    var c = checkLeave_(e, pr, user, self, '');
    if (c.days !== p.days) fail_('Couldn’t split the days evenly. Try different dates.');
    var when = leaveWhen_(pr, c, self && last); if (!last) delete when.ReturnDate;
    if (c.late && !self) when.LateNotice = 'Y';
    rows.push(Object.assign({ ReqID: id_('LV'), EmpID: id, LeaveCode: c.code, StartDate: c.start, EndDate: c.end, HalfDay: 'N', HalfDayPart: '', Days: c.days, Reason: reason,
      Status: byLead ? 'Approved' : 'Pending', FiledAt: at, GroupID: gid }, when, byLead ? { DecidedBy: user.empId, DecidedAt: at, DecisionNote: 'Logged and approved by ' + user.name } : {}));
  });
  append_('LeaveRequests', rows); // all parts checked first, then saved together
  var names = leaveNames_(), what = rows.map(function (r) { return r.Days + (r.Days === 1 ? ' day ' : ' days ') + (names[r.LeaveCode] || r.LeaveCode); }).join(' + ');
  var out = Object.assign({}, rows[0], { Days: dates.length, parts: rows, GroupID: gid, What: what, EndDate: rows[rows.length - 1].EndDate, EndTime: rows[rows.length - 1].EndTime, ReturnDate: rows[rows.length - 1].ReturnDate });
  if (rows.some(function (r) { return r.LateNotice === 'Y'; })) out.lateCount = lateFilings_(rows[0].StartDate.slice(0, 4))[id] || 1;
  if (byLead) return out;
  var msg = name_(e) + ' filed <b>' + dates.length + ' day/s</b> of leave, paid from ' + what + ':<br>' + lvWhenTxt_(out) + '<br>Reason: ' + reason.replace(/</g, '&lt;');
  var mgr = mgrStep_(e);
  if (mgr) { try { notify_(mgr, name_(e) + ' filed a leave', msg + '<br><br>You approve it first, then HR gives the final approval. Open People Hub → My team.'); } catch (x) {} }
  else hrDeciders_(e).forEach(function (p) { try { notify_(p, name_(e) + ' filed a leave', msg + '<br><br>Approve or reject it in People Hub → Leave approvals.'); } catch (x) {} });
  out.Stage = mgr ? 'Manager' : 'HR';
  return out;
}
function fileLeave_(req, user, opt) { // opt.sheet: marked from the payroll cutoff sheet (bookkeeping: never a late filing)
  var byLead = false, id;
  if (req.empId && !can_(user, 'leave') && String(req.empId).toUpperCase() !== user.empId.toUpperCase()) {
    var t0 = emp_(req.empId);
    if (t0.SupervisorID !== user.empId) fail_('You can only log leave for people who report directly to you.');
    id = t0.EmpID; byLead = true;
  } else id = target_(req, user, 'leave');
  var e = emp_(id);
  if (!byLead && id === user.empId && noLogin_(e)) fail_(NO_LOGIN_MSG);
  if (Array.isArray(req.split) && req.split.filter(function (p) { return Number(p.days) > 0; }).length > 1) return fileSplit_(req, user, id, e, byLead || id !== user.empId);
  // The payroll sheet is bookkeeping, even for your own row: never a self-filing.
  var c = checkLeave_(e, req, user, id === user.empId && !(opt && opt.sheet), ''), code = c.code, start = c.start, end = c.end, half = c.half, days = c.days, bal = c.bal;
  if (byLead && privLv_(code)) fail_(bal.Name + ' is filed by the employee or by HR, not by their supervisor.');
  var when = leaveWhen_(req, c, id === user.empId); ensureCols_('LeaveRequests', LV_COLS_);
  if (c.late && id !== user.empId && !(opt && opt.sheet)) when.LateNotice = 'Y'; // filed by HR inside the notice period
  var row = Object.assign({ ReqID: id_('LV'), EmpID: id, LeaveCode: code, StartDate: start, EndDate: end, HalfDay: half ? 'Y' : 'N', HalfDayPart: c.part,
    Days: days, Reason: String(req.reason).trim().slice(0, 500), Status: 'Pending', FiledAt: now_() }, when);
  if (id !== user.empId) byLead = true; // HR or the coordinator logging it for someone: it's already their decision
  if (byLead) { row.Status = 'Approved'; row.DecidedBy = user.empId; row.DecidedAt = now_(); row.DecisionNote = 'Logged and approved by ' + user.name; }
  append_('LeaveRequests', [row]);
  if (row.LateNotice === 'Y') row.lateCount = lateFilings_(row.StartDate.slice(0, 4))[id] || 1;
  if (byLead) { var w = finalWarn_(row); if (w) row.warning = w; return row; }
  var msg = name_(e) + ' filed <b>' + row.Days + ' day/s</b> of ' + bal.Name + ':<br>' + lvWhenTxt_(row) + '<br>Reason: ' + row.Reason.replace(/</g, '&lt;');
  // Step 1 is the direct manager. With no manager step (or a private type), it goes straight to HR for the final approval.
  var mgr = privLv_(code) ? null : mgrStep_(e);
  if (mgr) { try { notify_(mgr, name_(e) + ' filed a leave', msg + '<br><br>You approve it first, then HR gives the final approval. Open People Hub → My team.'); } catch (x) {} }
  else hrDeciders_(e).forEach(function (p) { try { notify_(p, name_(e) + ' filed a leave', msg + '<br><br>Approve or reject it in People Hub → Leave approvals.'); } catch (x) {} });
  row.Stage = mgr ? 'Manager' : 'HR';
  return row;
}
/** The employee changes their own pending request (dates, type, half day, reason). Same checks as filing. */
function editLeave_(req, user) {
  var r = rows_('LeaveRequests').filter(function (x) { return x.ReqID === req.reqId; })[0];
  if (!r) fail_('Request not found.');
  var admin = user.role === 'Admin' && r.EmpID !== user.empId;
  if (r.GroupID && !admin) fail_('This leave is split across leave types. Cancel it and file it again to change it.');
  if (!admin) {
    if (r.EmpID !== user.empId) fail_('You can only change your own requests.');
    if (r.Status !== 'Pending') fail_('Only a pending request can be changed. It’s already ' + String(r.Status).toLowerCase() + '.');
  }
  // An Admin correcting someone's leave: any status. Days a finalized payroll already paid are put right as a catch-up in the next one.
  var c = checkLeave_(emp_(r.EmpID), req, user, !admin, r.ReqID);
  ensureCols_('LeaveRequests', LV_COLS_);
  var ch = Object.assign({ LeaveCode: c.code, StartDate: c.start, EndDate: c.end, HalfDay: c.half ? 'Y' : 'N', HalfDayPart: c.part, Days: c.days, Reason: String(req.reason || r.Reason || '').trim().slice(0, 500) }, leaveWhen_(req, c, !admin));
  if (!admin) { ch.FiledAt = now_(); if (r.MgrAt) { ch.MgrBy = ''; ch.MgrAt = ''; ch.MgrNote = ''; } } // changed after the manager approved: back to the manager
  else append_('ChangeLog', [{ ChangedAt: now_(), EmpID: r.EmpID, Field: 'Leave ' + r.ReqID, OldValue: r.LeaveCode + ' ' + r.StartDate + '–' + (r.EndDate || r.StartDate) + ' (' + r.Days + ')', NewValue: c.code + ' ' + c.start + '–' + c.end + ' (' + c.days + ')', ChangedBy: user.empId }]);
  update_('LeaveRequests', r, ch);
  return { ReqID: r.ReqID, Days: c.days };
}
/** Unpaid leave on dates already in a finalized payroll isn't deducted by the system: say so. */
/* ---------- Closing the loop: reopen, cancel and delete for every kind of open item. Deletes are for mistakes and are written to ChangeLog. ---------- */
function logDel_(user, empId, what) { try { append_('ChangeLog', [{ ChangedAt: now_(), EmpID: empId || '', Field: 'Deleted', OldValue: String(what).slice(0, 300), NewValue: '', ChangedBy: user.empId }]); } catch (x) { } }
/** Removes a role or pay entry made by mistake. Their only entry stays: fix that one in the History tab instead. */
function deleteHistory_(req, user) {
  var all = rows_('History').filter(function (h) { return h.EmpID === req.empId; });
  var h = all.filter(function (x) { return x._row === +req.row && String(x.EffectiveDate || '') === String(req.date || ''); })[0];
  if (!h) fail_('That entry changed since you opened the page. Refresh and try again.');
  if (all.length < 2) fail_('This is their only role record, so it stays. Fix it in the History tab instead.');
  rewrite_('History', function (x) { return x._row !== h._row; }, []);
  logDel_(user, h.EmpID, 'History ' + (h.EffectiveDate || 'no date') + ' ' + (h.Reason || '') + ': ' + (h.Position || '') + (h.BasicRate !== '' && h.BasicRate !== undefined ? ' @ ' + h.BasicRate : ''));
  return true;
}
function reopenLeave_(req, user) {
  var r = rows_('LeaveRequests').filter(function (x) { return x.ReqID === req.reqId; })[0];
  if (!r) fail_('Request not found.');
  var e = emp_(r.EmpID);
  if (!canDecideLeave_(user, e)) fail_('Only HR or ' + name_(e) + '’s supervisor can reopen this.');
  if (r.Status !== 'Rejected' && r.Status !== 'Cancelled') fail_('Only a rejected or cancelled request can be reopened.');
  checkLeave_(e, { code: r.LeaveCode, start: r.StartDate, end: r.EndDate, halfDay: r.HalfDay === 'Y', halfDayPart: r.HalfDayPart || (r.HalfDay === 'Y' ? 'AM' : ''), reason: r.Reason || 'Reopened' }, user, false, r.ReqID);
  ensureCols_('LeaveRequests', LV_COLS_);
  update_('LeaveRequests', r, { Status: 'Pending', DecidedBy: '', DecidedAt: '', MgrBy: '', MgrAt: '', MgrNote: '', DecisionNote: 'Reopened by ' + user.name + ' on ' + ld_(today_()) + '.' });
  return { ReqID: r.ReqID, Status: 'Pending' };
}
function deleteLeave_(req, user) {
  var r = rows_('LeaveRequests').filter(function (x) { return x.ReqID === req.reqId; })[0];
  if (!r) fail_('Request not found.');
  rewrite_('LeaveRequests', function (x) { return x.ReqID !== r.ReqID; }, []);
  logDel_(user, r.EmpID, 'Leave ' + r.LeaveCode + ' ' + r.StartDate + (r.EndDate && r.EndDate !== r.StartDate ? ' to ' + r.EndDate : '') + ' (' + r.Status + ')');
  return true;
}
function deleteEval_(req, user) {
  var v = rows_('Evaluations').filter(function (x) { return x.EvalID === req.evalId; })[0];
  if (!v) fail_('Evaluation not found.');
  var early = v.Status === 'Open' || (v.Status === 'Draft' && v.Released !== 'Y');
  if (!(can_(user, 'evals') || (can_(user, 'evalopen') && early))) fail_(early ? 'Only HR can delete an evaluation.' : 'Only a manager can delete a finished or released evaluation.');
  var peers = rows_('PeerReviews').filter(function (p) { return p.EvalID === v.EvalID; }).map(function (p) { return p.PeerID; }), gone = {}; gone[v.EvalID] = 1; peers.forEach(function (id) { gone[id] = 1; });
  rewrite_('EvalScores', function (x) { return !gone[x.EvalID]; }, []);
  rewrite_('PeerReviews', function (x) { return x.EvalID !== v.EvalID; }, []);
  rewrite_('Evaluations', function (x) { return x.EvalID !== v.EvalID; }, []);
  logDel_(user, v.EmpID, v.Type + ' evaluation ' + (v.EvalDate || '') + ' (' + v.Status + (v.Released === 'Y' ? ', released' : '') + (v.AcknowledgedAt ? ', acknowledged' : '') + ')');
  return true;
}
function withdrawPeer_(req, user) {
  var p = rows_('PeerReviews').filter(function (x) { return x.PeerID === req.peerId; })[0];
  if (!p) fail_('Request not found.');
  if (!managesEval_(user, p.EmpID) && !can_(user, 'evalopen')) fail_('Only HR or the evaluator can withdraw this.');
  if (p.Status !== 'Requested') fail_('Only an unanswered request can be withdrawn.');
  update_('PeerReviews', p, { Status: 'Closed', SubmittedAt: now_() });
  return true;
}
function deleteEvalPeriod_(req, user) {
  var p = periodRows_().filter(function (x) { return x.PeriodID === req.periodId; })[0];
  if (!p) fail_('Period not found.');
  rewrite_('EvalPeriods', function (x) { return x.PeriodID !== p.PeriodID; }, []);
  logDel_(user, '', 'Evaluation period ' + p.Name + ' (' + p.Opens + ' to ' + p.Closes + ')');
  return true;
}
function deleteTraining_(req, user) {
  var x = rows_('TrainingPlan').filter(function (r) { return r.ItemID === req.itemId; })[0];
  if (!x) fail_('Training item not found.');
  rewrite_('TrainingPlan', function (r) { return r.ItemID !== x.ItemID; }, []);
  logDel_(user, x.EmpID, 'Training ' + x.CourseID + ' (' + x.Status + ')');
  return true;
}
function cancelChecklist_(req, user) {
  var open = rows_('Tasks').filter(function (x) { return x.EmpID === req.empId && x.Type === req.type && x.Status === 'Open'; });
  if (!open.length) fail_('No open ' + String(req.type || '').toLowerCase() + ' tasks to cancel.');
  open.forEach(function (x) { update_('Tasks', x, { Status: 'N/A', DoneDate: today_(), DoneBy: user.empId, Notes: (x.Notes ? x.Notes + ' ' : '') + 'Checklist cancelled.' }); });
  return { cancelled: open.length };
}
function deleteTask_(req, user) {
  var x = rows_('Tasks').filter(function (r) { return r.TaskID === req.taskId; })[0];
  if (!x) fail_('Task not found.');
  rewrite_('Tasks', function (r) { return r.TaskID !== x.TaskID; }, []);
  logDel_(user, x.EmpID, x.Type + ' task: ' + x.Item);
  return true;
}
function deleteCase_(req, user) {
  var c = rows_('Incidents').filter(function (x) { return x.CaseID === req.caseId; })[0];
  if (!c) fail_('Case not found.');
  rewrite_('Incidents', function (x) { return x.CaseID !== c.CaseID; }, []);
  logDel_(user, c.EmpID, 'Case ' + c.CaseID + ' ' + (c.Category || '') + ' ' + (c.IncidentDate || '') + ' (' + c.Stage + ')');
  return true;
}
function deleteRun_(req, user) {
  var r = rows_('PayrollRuns').filter(function (x) { return x.RunID === req.runId; })[0];
  if (!r) fail_('Payroll run not found.');
  if (r.Status !== 'Draft') fail_('Only a draft can be deleted. An Admin can reopen a final run first.');
  rewrite_('Payslips', function (x) { return x.RunID !== r.RunID; }, []);
  rewrite_('PayrollRuns', function (x) { return x.RunID !== r.RunID; }, []);
  logDel_(user, '', 'Payroll draft ' + r.PeriodStart + ' to ' + r.PeriodEnd + ' (' + r.Type + ')');
  return true;
}
/* ---------- Employee requests: certificate of employment, payslip copy, 2316, ID replacement. HR works them like a queue. ---------- */
function requests_(req, user) {
  var hr = can_(user, 'leave'), names = {}; people_().forEach(function (p) { names[p.EmpID] = name_(p); });
  return rows_('Requests').filter(function (r) { return r.RequestID && (hr && !req.mine ? true : r.EmpID === user.empId); })
    .map(function (r) { var o = clean_(r); o.Name = names[r.EmpID] || r.EmpID; o.HandledByName = names[r.HandledBy] || ''; return o; })
    .sort(function (a, b) { return a.FiledAt < b.FiledAt ? 1 : -1; });
}
function fileRequest_(req, user) {
  var type = String(req.type || ''), d = String(req.details || '').trim();
  if (DROPDOWNS.Requests.Type.indexOf(type) < 0) fail_('Pick what you need.');
  if ((type === 'Certificate of employment' || type === 'Other') && !d) fail_(type === 'Other' ? 'Say what you need.' : 'Say what the certificate is for, e.g. a bank loan.');
  var e = emp_(user.empId);
  if (rows_('Requests').some(function (r) { return r.EmpID === e.EmpID && r.Type === type && r.Status === 'Open' && type !== 'Other'; })) fail_('You already have an open request for this. HR is on it.');
  var row = { RequestID: id_('RQ'), EmpID: e.EmpID, Type: type, Details: d.slice(0, 500), Status: 'Open', FiledAt: now_() };
  append_('Requests', [row]);
  return row;
}
function handleRequest_(req, user) {
  var r = rows_('Requests').filter(function (x) { return x.RequestID === req.requestId; })[0];
  if (!r) fail_('Request not found.');
  var st = String(req.status || '');
  if (st === 'Cancelled') {
    if (r.EmpID !== user.empId && !can_(user, 'leave')) fail_('You can only cancel your own requests.');
    if (r.Status !== 'Open') fail_('Only an open request can be cancelled.');
    update_('Requests', r, { Status: 'Cancelled', HandledBy: user.empId, HandledAt: now_() }); return { Status: 'Cancelled' };
  }
  if (!can_(user, 'leave')) fail_('Only HR can do that.');
  if (st === 'Open') { if (r.Status === 'Open') fail_('It’s already open.'); update_('Requests', r, { Status: 'Open', HandledBy: '', HandledAt: '' }); return { Status: 'Open' }; }
  if (st !== 'Done' && st !== 'Rejected') fail_('Bad status.');
  if (r.Status !== 'Open') fail_('This request is already ' + String(r.Status).toLowerCase() + '. Reopen it first.');
  var resp = String(req.response || '').trim(), url = String(req.docUrl || '').trim();
  if (st === 'Rejected' && !resp) fail_('Say why it can’t be done.');
  if (url && !/^https:\/\//.test(url)) fail_('The link should start with https://');
  update_('Requests', r, { Status: st, HandledBy: user.empId, HandledAt: now_(), Response: resp.slice(0, 500), DocURL: url });
  var e; try { e = emp_(r.EmpID); } catch (x) { }
  var mail = e ? notify_(e, 'Your ' + r.Type.toLowerCase() + ' request ' + (st === 'Done' ? 'is done' : 'can’t be done'),
    'Hi ' + e.FirstName + ',<br><br>Your request for a <b>' + r.Type.toLowerCase() + '</b>' + (st === 'Done' ? ' is done.' : ' can’t be done.') + (resp ? '<br>' + (st === 'Done' ? 'Note' : 'Reason') + ': ' + resp.replace(/</g, '&lt;') : '') + (url ? '<br><a href="' + url + '">Open the file</a>' : '')) : '';
  return { Status: st, emailed: mail };
}
function deleteRequest_(req, user) {
  var r = rows_('Requests').filter(function (x) { return x.RequestID === req.requestId; })[0];
  if (!r) fail_('Request not found.');
  rewrite_('Requests', function (x) { return x.RequestID !== r.RequestID; }, []);
  logDel_(user, r.EmpID, 'Request ' + r.Type + ' (' + r.Status + ')');
  return true;
}
/** What a certificate of employment needs, from the employee's record. */
function coe_(req, user) {
  // From an employee's request, or straight from their page (anyone, including people who've left).
  var r = req.requestId ? rows_('Requests').filter(function (x) { return x.RequestID === req.requestId; })[0] : { EmpID: req.empId, Details: String(req.purpose || '').trim().slice(0, 200) };
  if (!r || !r.EmpID) fail_('Request not found.');
  var e = emp_(r.EmpID);
  if (e._agency) fail_('Agency merchandisers get their certificate from their agency.');
  var s2 = summary_(e, false), me = {}; try { me = summary_(emp_(user.empId), false); } catch (x) { }
  return { lh: lh_(), company: S_('CompanyName') || 'Acacia Home Builders Corporation', address: S_('CompanyAddress') || '', name: name_(e), sex: e.Sex || '', position: s2.Position || '', department: s2.Department || '',
    hireDate: e.HireDate || '', separationDate: e.SeparationDate || '', status: e.EmploymentStatus || '', purpose: r.Details || '', signatory: user.name, signatoryPosition: me.Position || 'Human Resources', today: today_(), pay: req.withPay && can_(user, 'pay') ? coePay_(e) : null,
    ref: 'COE-' + String(today_()).replace(/-/g, '') + '-' + e.EmpID };
}
// Pay shown on a certificate with compensation: the rates on file as of today (or their last day), nothing worked out.
function coePay_(e) {
  var d = e.SeparationDate && e.SeparationDate <= today_() ? e.SeparationDate : today_(), c = compAsOf_(e, d) || {};
  return { PayType: c.PayType || '', BasicRate: num_(c.BasicRate, ''), Allowance: num_(c.Allowance, ''), AsOf: d };
}
/* Earnings and contributions statement: a year of finalized payslips, with the government shares and what was remitted. */
function earnings_(req, user) {
  var e = emp_(req.empId), all = {}, yrs = {};
  rows_('PayrollRuns').forEach(function (r) { if (r.Status === 'Final' && r.Type !== 'Test') all[r.RunID] = r; });
  rows_('Payslips').forEach(function (p) { if (p.EmpID === e.EmpID && all[p.RunID]) yrs[String(all[p.RunID].PayDate).slice(0, 4)] = 1; });
  var years = Object.keys(yrs).filter(function (k) { return +k >= FIRST_TAX_YEAR; }).sort().reverse(), y = String(taxYear_(+req.year || years[0] || Math.max(FIRST_TAX_YEAR, +today_().slice(0, 4)))), runs = {};
  Object.keys(all).forEach(function (k) { if (String(all[k].PayDate).slice(0, 4) === y) runs[k] = all[k]; });
  var rows = rows_('Payslips').filter(function (p) { return p.EmpID === e.EmpID && runs[p.RunID]; }).map(function (p) { var r = runs[p.RunID];
    return { RunID: r.RunID, Type: r.Type, PeriodStart: r.PeriodStart, PeriodEnd: r.PeriodEnd, PayDate: r.PayDate, Gross: num_(p.GrossPay, 0), Tax: num_(p.WithholdingTax, 0), Net: num_(p.NetPay, 0),
      SSS_EE: num_(p.SSS_EE, 0), SSS_ER: r2_(num_(p.SSS_ER, 0) + num_(p.SSS_EC, 0)), PH_EE: num_(p.PhilHealth_EE, 0), PH_ER: num_(p.PhilHealth_ER, 0), HDMF_EE: num_(p.PagIBIG_EE, 0), HDMF_ER: num_(p.PagIBIG_ER, 0) };
  }).sort(function (a, b) { return a.PayDate < b.PayDate ? -1 : 1; });
  var months = {}; rows.forEach(function (r) { months[String(r.PeriodEnd).slice(0, 7)] = 1; });
  var rem = []; try { rem = rows_('Remittances').filter(function (x) { return months[String(x.Month).slice(0, 7)]; }).map(function (x) { return { Month: String(x.Month).slice(0, 7), Agency: x.Agency, PaidOn: x.PaidOn || '', Reference: x.Reference || '' }; }); } catch (x) { }
  var s2 = summary_(e, false);
  return { lh: lh_(), year: y, years: years, name: name_(e), empId: e.EmployeeNo || e.EmpID, position: s2.Position || '', department: s2.Department || '', TIN: e.TIN || '', SSS: e.SSS || '', PhilHealth: e.PhilHealth || '', PagIBIG: e.PagIBIG || '',
    hireDate: e.HireDate || '', rows: rows, remitted: rem, today: today_(), preparedBy: user.name };
}
/* Separation packet: clearance, and a final pay worksheet built only from what the hub already holds:
   pay not yet released, the 13th month for the year so far (the same calculation as the 13th month run), unused leave at their daily rate, and loans still owed. */
function separation_(req, user) {
  var e = emp_(req.empId);
  if (e._agency) fail_('Agency merchandisers are separated by their agency.');
  if (!isIso_(e.SeparationDate)) fail_('Set ' + name_(e) + '’s last day (separation date) first.');
  var last = e.SeparationDate, y = last.slice(0, 4), s2 = summary_(e, false), c = compAsOf_(e, last) || {}, daily = num_(c.BasicRate, 0) > 0 ? r2_(dailyRate_(c)) : 0;
  var tasks = rows_('Tasks').filter(function (t) { return t.EmpID === e.EmpID && t.Type === 'Offboarding'; }).map(function (t) { return { Item: t.Item, Owner: t.Owner, Status: t.Status, DoneDate: t.DoneDate || '' }; });
  var runs = {}; rows_('PayrollRuns').forEach(function (r) { runs[r.RunID] = r; });
  var unreleased = rows_('Payslips').filter(function (p) { var r = runs[p.RunID]; return p.EmpID === e.EmpID && r && r.Type !== 'Test' && !shown_(r); })
    .map(function (p) { var r = runs[p.RunID]; return { Period: r.PeriodStart + '|' + r.PeriodEnd, Type: r.Type, Status: r.Status === 'Final' ? 'Final, not released' : 'Draft', Net: num_(p.NetPay, 0) }; });
  var lastRun = rows_('PayrollRuns').filter(function (r) { return r.Type === 'Regular' && r.Status === 'Final'; }).map(function (r) { return r.PeriodEnd; }).sort().pop() || '';
  var paid13 = rows_('Payslips').filter(function (p) { var r = runs[p.RunID]; return p.EmpID === e.EmpID && r && r.Type === '13th Month' && r.Status === 'Final' && String(r.PeriodEnd).slice(0, 4) === y; })
    .reduce(function (a, p) { return a + num_(p.GrossPay, 0); }, 0);
  var t13 = null; try { var x = slip13th_(e, y + '-01-01', last, payrollCtx_(y + '-01-01', last)); t13 = x.skip ? null : { amount: num_(x.GrossPay, 0), warnings: (x.Warnings || []) }; } catch (z) { }
  var leave = balances_(e, last).filter(function (b) { return b.Paid && b.RequiresBalance && b.Eligible && b.Balance > 0; }).map(function (b) { return { Name: b.Name, Days: b.Balance, Amount: daily ? r2_(b.Balance * daily) : '' }; });
  var loans = loanRows_().filter(function (l) { return l.EmpID === e.EmpID && l.Status !== 'Stopped'; }).map(loanView_).filter(function (l) { return l.Left > 0; }).map(function (l) { return { Label: l.Label, Left: l.Left }; });
  return { lh: lh_(), name: name_(e), empId: e.EmployeeNo || e.EmpID, position: s2.Position || '', department: s2.Department || '', hireDate: e.HireDate || '', lastDay: last, sex: e.Sex || '',
    daily: daily, tasks: tasks, unreleased: unreleased, lastFinalRun: lastRun, thirteenth: t13, paid13: r2_(paid13), leave: leave, loans: loans, today: today_(), preparedBy: user.name, preparedByPosition: (function () { try { return summary_(emp_(user.empId), false).Position || ''; } catch (q) { return ''; } })() };
}
/* ---------- 201 file: the documents each person should have on file (RequiredDocs tab), against what's in Records. ---------- */
function reqDocsFor_(e) {
  var s2 = summary_(e, false), keys = [s2.Level, s2.Department, s2.Position, e.EmploymentStatus].map(function (x) { return String(x || '').trim().toLowerCase(); });
  return rows_('RequiredDocs').filter(function (d) { if (!d.DocType) return false; var a = String(d.AppliesTo || 'All').split(',').map(function (x) { return x.trim().toLowerCase(); });
    return a.indexOf('all') >= 0 || a.some(function (x) { return x && keys.indexOf(x) >= 0; }); });
}
function file201Of_(e, t) {
  var recs = rows_('DocRecords').filter(function (r) { return r.EmpID === e.EmpID; }), items = [];
  reqDocsFor_(e).forEach(function (d) {
    var have = recs.filter(function (r) { return r.DocType === d.DocType; }).sort(function (a, b) { return String(a.ExpiryDate || '9') < String(b.ExpiryDate || '9') ? 1 : -1; })[0];
    items.push({ Item: d.DocType, Kind: 'doc', State: !have ? 'Missing' : have.ExpiryDate && have.ExpiryDate < t ? 'Expired' : 'On file', DocID: have ? have.DocID : '', Date: have ? (have.IssueDate || '') : '', Expiry: have ? (have.ExpiryDate || '') : '' });
  });
  [['TIN', 'TIN'], ['SSS', 'SSS number'], ['PhilHealth', 'PhilHealth number'], ['PagIBIG', 'Pag-IBIG number']].forEach(function (x) { items.push({ Item: x[1], Kind: 'id', Field: x[0], State: String(e[x[0]] || '').trim() ? 'On file' : 'Missing' }); });
  var ok = items.filter(function (i) { return i.State === 'On file'; }).length;
  return { EmpID: e.EmpID, Name: name_(e), Items: items, Done: ok, Total: items.length, Pct: items.length ? Math.round(ok / items.length * 100) : 100 };
}
function file201_(req, user) {
  var t = today_();
  if (req.empId) return file201Of_(emp_(req.empId), t);
  return people_().filter(function (e) { return !e._agency && isActive_(e, t); }).map(function (e) { var f = file201Of_(e, t); f.Missing = f.Items.filter(function (i) { return i.State !== 'On file'; }).map(function (i) { return i.Item + (i.State === 'Expired' ? ' (expired)' : ''); }); delete f.Items; return f; })
    .sort(function (a, b) { return a.Pct - b.Pct || (a.Name < b.Name ? -1 : 1); });
}
/* ---------- Surveys: the questions come from a Google Form and the answers go back into it, so the Form's own responses sheet keeps working.
   The hub only records that a person answered (SurveyDone), never what they answered. ---------- */
function surveyAudience_(sv, e) {
  var a = String(sv.Audience || 'All').split(',').map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
  if (!a.length || a.indexOf('all') >= 0) return true;
  var s2 = summary_(e, false); return [s2.Department, s2.Level, s2.Position].some(function (x) { return x && a.indexOf(String(x).toLowerCase()) >= 0; });
}
function surveyOpen_(sv, t) { return sv.Status === 'Open' && (!isIso_(sv.Opens) || sv.Opens <= t) && (!isIso_(sv.Closes) || sv.Closes >= t); }
function surveys_(req, user) {
  var t = today_(), me = emp_(user.empId), done = {}, hr = can_(user, 'surveys');
  rows_('SurveyDone').forEach(function (d) { (done[d.SurveyID] = done[d.SurveyID] || {})[d.EmpID] = d.SubmittedAt; });
  var act = people_().filter(function (e) { return !e._agency && isActive_(e, t) && !noLogin_(e); });
  return rows_('Surveys').filter(function (s) { return s.SurveyID && (hr && !req.mine || (surveyOpen_(s, t) && surveyAudience_(s, me))); }).map(function (s) {
    var o = clean_(s); o.IsOpen = surveyOpen_(s, t); o.Answered = !!(done[s.SurveyID] || {})[user.empId];
    if (hr && !req.mine) { var elig = act.filter(function (e) { return surveyAudience_(s, e); }); o.Eligible = elig.length; o.Responses = elig.filter(function (e) { return (done[s.SurveyID] || {})[e.EmpID]; }).length; }
    else delete o.FormURL;
    return o;
  }).sort(function (a, b) { return String(a.Closes || '9') < String(b.Closes || '9') ? -1 : 1; });
}
function saveSurvey_(req, user) {
  var x = req.survey || {}, cur = x.SurveyID ? rows_('Surveys').filter(function (s) { return s.SurveyID === x.SurveyID; })[0] : null;
  if (x.SurveyID && !cur) fail_('Survey not found.');
  if (req.status && cur) { if (DROPDOWNS.Surveys.Status.indexOf(req.status) < 0) fail_('Bad status.'); update_('Surveys', cur, { Status: req.status }); return { Status: req.status }; }
  var url = String(x.FormURL || '').trim();
  if (!/^https:\/\/docs\.google\.com\/forms\/d\/(?!e\/)/.test(url)) fail_('Paste the Form’s edit link: open the Form in Google Forms and copy the address bar (it has /forms/d/… and /edit). The “Send” link won’t work.');
  var title = String(x.Title || '').trim(), form;
  try { form = FormApp.openByUrl(url); } catch (e1) { if (e1 && e1.server) throw e1; fail_('Can’t open that Form. Make sure it belongs to, or is shared for editing with, the Google account that owns the HR Sheet.'); }
  if (!title) title = form.getTitle();
  if (isIso_(x.Opens) && isIso_(x.Closes) && x.Opens > x.Closes) fail_('The closing date is before the opening date.');
  var row = { Title: title.slice(0, 120), Description: String(x.Description || '').slice(0, 500), FormURL: url, Opens: isIso_(x.Opens) ? x.Opens : today_(), Closes: isIso_(x.Closes) ? x.Closes : '',
    Audience: String(x.Audience || 'All').trim() || 'All', Status: DROPDOWNS.Surveys.Status.indexOf(x.Status) >= 0 ? x.Status : 'Open' };
  if (cur) { update_('Surveys', cur, row); return Object.assign({ SurveyID: cur.SurveyID }, row); }
  row.SurveyID = id_('SV'); row.CreatedBy = user.empId; row.CreatedAt = now_(); append_('Surveys', [row]); return row;
}
function deleteSurvey_(req, user) {
  var sv = rows_('Surveys').filter(function (s) { return s.SurveyID === req.surveyId; })[0];
  if (!sv) fail_('Survey not found.');
  rewrite_('SurveyDone', function (d) { return d.SurveyID !== sv.SurveyID; }, []);
  rewrite_('Surveys', function (s) { return s.SurveyID !== sv.SurveyID; }, []);
  logDel_(user, '', 'Survey ' + sv.Title + ' (answers stay in the Google Form)');
  return true;
}
function surveyFor_(id, user) {
  var sv = rows_('Surveys').filter(function (s) { return s.SurveyID === id; })[0];
  if (!sv) fail_('Survey not found.');
  if (!can_(user, 'surveys') && !(surveyOpen_(sv, today_()) && surveyAudience_(sv, emp_(user.empId)))) fail_('This survey isn’t open for you.');
  return sv;
}
var FORM_TYPES_ = ['MULTIPLE_CHOICE', 'CHECKBOX', 'LIST', 'SCALE', 'TEXT', 'PARAGRAPH_TEXT', 'GRID', 'DATE', 'SECTION_HEADER', 'PAGE_BREAK'];
function surveyForm_(req, user) {
  var sv = surveyFor_(req.surveyId, user), form = FormApp.openByUrl(sv.FormURL), skipped = 0;
  var items = form.getItems().map(function (it) {
    var t = String(it.getType()), o = { id: it.getId(), type: t, title: it.getTitle(), help: it.getHelpText() || '' };
    if (FORM_TYPES_.indexOf(t) < 0) { skipped++; return null; }
    if (t === 'PAGE_BREAK' || t === 'SECTION_HEADER') { o.type = 'SECTION'; return o; }
    var x = t === 'MULTIPLE_CHOICE' ? it.asMultipleChoiceItem() : t === 'CHECKBOX' ? it.asCheckboxItem() : t === 'LIST' ? it.asListItem() : t === 'SCALE' ? it.asScaleItem() : t === 'TEXT' ? it.asTextItem() : t === 'PARAGRAPH_TEXT' ? it.asParagraphTextItem() : t === 'GRID' ? it.asGridItem() : it.asDateItem();
    o.required = x.isRequired();
    if (x.getChoices) o.choices = x.getChoices().map(function (c) { return c.getValue(); });
    if (t === 'SCALE') { o.low = x.getLowerBound(); o.high = x.getUpperBound(); o.lowLabel = x.getLeftLabel() || ''; o.highLabel = x.getRightLabel() || ''; }
    if (t === 'GRID') { o.rows = x.getRows(); o.cols = x.getColumns(); }
    return o;
  }).filter(Boolean);
  var done = rows_('SurveyDone').some(function (d) { return d.SurveyID === sv.SurveyID && d.EmpID === user.empId; });
  return { SurveyID: sv.SurveyID, Title: sv.Title, Description: sv.Description || form.getDescription() || '', Closes: sv.Closes, items: items, skipped: skipped, answered: done, publishedUrl: skipped ? form.getPublishedUrl() : '' };
}
function submitSurvey_(req, user) {
  var sv = surveyFor_(req.surveyId, user);
  if (!surveyOpen_(sv, today_())) fail_('This survey is closed.');
  if (rows_('SurveyDone').some(function (d) { return d.SurveyID === sv.SurveyID && d.EmpID === user.empId; })) fail_('You already answered this survey. Thank you.');
  var form = FormApp.openByUrl(sv.FormURL), ans = req.answers || {}, resp = form.createResponse(), n = 0;
  form.getItems().forEach(function (it) {
    var t = String(it.getType()), v = ans[it.getId()], x;
    if (['PAGE_BREAK', 'SECTION_HEADER'].indexOf(t) >= 0 || FORM_TYPES_.indexOf(t) < 0) return;
    x = t === 'MULTIPLE_CHOICE' ? it.asMultipleChoiceItem() : t === 'CHECKBOX' ? it.asCheckboxItem() : t === 'LIST' ? it.asListItem() : t === 'SCALE' ? it.asScaleItem() : t === 'TEXT' ? it.asTextItem() : t === 'PARAGRAPH_TEXT' ? it.asParagraphTextItem() : t === 'GRID' ? it.asGridItem() : it.asDateItem();
    var empty = v === undefined || v === null || v === '' || (Array.isArray(v) && !v.filter(function (q) { return q !== '' && q !== null; }).length);
    if (empty) { if (x.isRequired()) fail_('Answer “' + it.getTitle() + '”.'); return; }
    var ir = t === 'CHECKBOX' ? x.createResponse([].concat(v).map(String)) : t === 'SCALE' ? x.createResponse(+v) : t === 'GRID' ? x.createResponse([].concat(v).map(function (q) { return q === null ? null : String(q); }))
      : t === 'DATE' ? x.createResponse(D_(String(v))) : x.createResponse(String(v));
    resp.withItemResponse(ir); n++;
  });
  if (!n) fail_('Answer at least one question.');
  resp.submit();
  append_('SurveyDone', [{ SurveyID: sv.SurveyID, EmpID: user.empId, SubmittedAt: now_() }]);
  return { ok: true };
}

/* ---------- Memos & announcements: HR Managers and Admins post to the office staff (everyone who signs in to the hub), to all of them
   or to chosen departments. A memo needs each person to acknowledge it; an announcement is for their information. Posting emails
   everyone it goes to. MemoAcks is the dated record of who acknowledged. ---------- */
function memoDepts_(m) { return String(m.Departments || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean); }
function officeStaff_(t) { return people_().filter(function (e) { return !e._agency && isActive_(e, t) && !noLogin_(e); }); }
function memoFor_(m, e) { var d = memoDepts_(m); return !d.length || d.indexOf(String(summary_(e, false).Department || '')) >= 0; }
function memoMine_(m, empId) { try { var e = emp_(empId); return !noLogin_(e) && memoFor_(m, e); } catch (x) { return false; } }
function memos_(req, user) {
  var t = today_(), hr = can_(user, 'memos') && !req.mine, acks = {}, nm = function (id) { try { return name_(emp_(id)); } catch (x) { return 'HR'; } };
  rows_('MemoAcks').forEach(function (a) { (acks[a.MemoID] = acks[a.MemoID] || {})[a.EmpID] = a.AckAt; });
  var staff = hr ? officeStaff_(t) : [];
  var list = rows_('Memos').filter(function (m) { return m.MemoID && (hr || memoMine_(m, user.empId)); }).map(function (m) {
    var mine = acks[m.MemoID] || {}, o = { MemoID: m.MemoID, Kind: m.Kind === 'Announcement' ? 'Announcement' : 'Memo', Title: m.Title, Body: m.Body, Departments: memoDepts_(m),
      HasFile: !!m.FileID, FileName: m.FileID ? String(m.FileName || '') : '', PostedAt: String(m.PostedAt || ''), PostedBy: nm(m.PostedBy), ForMe: memoMine_(m, user.empId), AckAt: mine[user.empId] || '' };
    if (hr) {
      var who = staff.filter(function (e) { return memoFor_(m, e); });
      o.Reach = who.length; o.Acked = who.filter(function (e) { return mine[e.EmpID]; }).length; o.Emailed = String(m.Emailed || '');
      if (req.memoId === m.MemoID) o.People = who.map(function (e) { var s = summary_(e, false); return { EmpID: e.EmpID, Name: name_(e), Position: s.Position || '', Department: s.Department || '', AckAt: mine[e.EmpID] || '' }; })
        .sort(function (a, b) { return a.Name < b.Name ? -1 : 1; });
    }
    return o;
  }).sort(function (a, b) { return a.PostedAt < b.PostedAt ? 1 : -1; });
  var out = { memos: list };
  if (hr) { var dc = {}; staff.forEach(function (e) { var d = summary_(e, false).Department || ''; if (d) dc[d] = (dc[d] || 0) + 1; });
    out.depts = Object.keys(dc).sort().map(function (d) { return { name: d, n: dc[d] }; }); out.staff = staff.length; }
  return out;
}
function memoFolder_() {
  var id = S_('MemoFolderId');
  if (id) try { return DriveApp.getFolderById(id); } catch (x) { }
  var parent = DriveApp.getFileById(ss_().getId()).getParents(), f = (parent.hasNext() ? parent.next() : DriveApp.getRootFolder()).createFolder('People Hub – Memos & announcements');
  setSetting_('MemoFolderId', f.getId());
  return f;
}
function postMemo_(req, user) {
  var x = req.memo || {}, kind = x.Kind === 'Announcement' ? 'Announcement' : 'Memo';
  var title = String(x.Title || '').trim().slice(0, 150), body = String(x.Body || '').replace(/\r/g, '').trim();
  if (!title) fail_('Give it a title.');
  if (!body) fail_('Write the message.');
  if (body.length > 20000) fail_('That message is very long. Attach it as a PDF and write a short note instead.');
  var t = today_(), staff = officeStaff_(t), known = {};
  staff.forEach(function (e) { known[summary_(e, false).Department || ''] = 1; });
  var depts = [].concat(x.Departments || []).map(function (d) { return String(d).trim(); }).filter(Boolean);
  depts.forEach(function (d) { if (!known[d]) fail_('Nobody in ' + d + ' signs in to the hub.'); });
  var m = { MemoID: id_('MM'), Kind: kind, Title: title, Body: body, Departments: depts.join(', '), FileID: '', FileName: '', PostedBy: user.empId, PostedAt: now_(), Emailed: '' };
  var who = staff.filter(function (e) { return memoFor_(m, e); });
  if (!who.length) fail_('Nobody would get this. Pick a department.');
  var data = String(req.data || ''), mime = String(req.mime || '');
  if (data) {
    if (!/^image\/|^application\/pdf$/.test(mime)) fail_('Attach a PDF or a photo.');
    if (data.length > 14 * 1024 * 1024) fail_('That file is over 10 MB. Try a smaller PDF.');
    var f = memoFolder_().createFile(Utilities.newBlob(Utilities.base64Decode(data), mime,
      t + ' ' + title.replace(/[\\/:*?"<>|]/g, '-').slice(0, 80) + (/pdf/.test(mime) ? '.pdf' : /png/.test(mime) ? '.png' : '.jpg')));
    m.FileID = f.getId(); m.FileName = f.getName();
  }
  append_('Memos', [m]);
  var sent = memoMail_(m, who);
  var row = rows_('Memos').filter(function (r) { return r.MemoID === m.MemoID; })[0];
  if (row) update_('Memos', row, { Emailed: sent + ' of ' + who.length });
  return { MemoID: m.MemoID, reach: who.length, emailed: sent };
}
/** Emails a memo or announcement to these people. Returns how many emails went out. */
function memoMail_(m, who) {
  var title = m.Title, body = m.Body, kind = m.Kind === 'Announcement' ? 'Announcement' : 'Memo';
  var link = String(S_('PortalURL') || '').replace(/#.*$/, '') + '#/announcements/' + m.MemoID, sent = 0, memo = kind === 'Memo';
  var btn = '<a href="' + h_(link) + '" style="display:inline-block;background:#1B4DA0;color:#fff;text-decoration:none;font-weight:bold;padding:11px 22px;border-radius:999px">' + (memo ? 'Read and acknowledge' : 'Open in People Hub') + '</a>';
  who.forEach(function (e) {
    var first = e.FirstName || name_(e).split(' ')[0];
    var html = '<p>Good day, ' + h_(first) + '!</p><p>HR posted ' + (memo ? 'a memo' : 'an announcement') + ' for you in People Hub.</p>' +
      '<div style="border-left:4px solid #1B4DA0;padding:2px 0 2px 16px;margin:20px 0"><div style="font-size:19px;font-weight:bold;color:#10213B;line-height:1.3">' + h_(title) + '</div>' +
      '<div style="margin-top:10px">' + hLinks_(body).replace(/\n/g, '<br>') + '</div></div>' +
      (m.FileID ? '<p>A file is attached to it in People Hub.</p>' : '') +
      (memo ? '<p>Please read it and press <b>I’ve read and understood this</b> in People Hub.</p>' : '') + '<p>' + btn + '</p><p>Thank you!</p>';
    if (notify_(e, (memo ? 'Memo: ' : 'Announcement: ') + title, html) === 'sent') sent++;
  });
  return sent;
}
/** Widen who a post goes to: more departments, or all office staff. Only the people it newly reaches are emailed. */
function memoAudience_(req, user) {
  var m = rows_('Memos').filter(function (r) { return r.MemoID === req.memoId; })[0];
  if (!m) fail_('Post not found.');
  var t = today_(), staff = officeStaff_(t), known = {};
  staff.forEach(function (e) { known[summary_(e, false).Department || ''] = 1; });
  var had = memoDepts_(m); if (!had.length) fail_('This post already goes to all office staff.');
  var add = [].concat(req.departments || []).map(function (d) { return String(d).trim(); }).filter(function (d) { return d && had.indexOf(d) < 0; });
  add.forEach(function (d) { if (!known[d]) fail_('Nobody in ' + d + ' signs in to the hub.'); });
  if (!req.all && !add.length) fail_('Pick who else gets it.');
  var before = {}; staff.forEach(function (e) { if (memoFor_(m, e)) before[e.EmpID] = 1; });
  var deps = req.all ? '' : had.concat(add).join(', ');
  update_('Memos', m, { Departments: deps }); MEMO = {};
  var m2 = rows_('Memos').filter(function (r) { return r.MemoID === req.memoId; })[0];
  var fresh = staff.filter(function (e) { return !before[e.EmpID] && memoFor_(m2, e); });
  var sent = fresh.length ? memoMail_(m2, fresh) : 0;
  var was = /^(\d+) of (\d+)$/.exec(String(m2.Emailed || '').trim());
  update_('Memos', m2, { Emailed: was ? (+was[1] + sent) + ' of ' + (+was[2] + fresh.length) : sent + ' of ' + fresh.length });
  return { added: fresh.length, emailed: sent };
}
function ackMemo_(req, user) {
  var m = rows_('Memos').filter(function (r) { return r.MemoID === req.memoId; })[0];
  if (!m || !memoMine_(m, user.empId)) fail_('That memo isn’t for you.');
  if (m.Kind === 'Announcement') fail_('Announcements don’t need acknowledging.');
  var had = rows_('MemoAcks').filter(function (a) { return a.MemoID === m.MemoID && a.EmpID === user.empId; })[0];
  if (had) return { AckAt: had.AckAt };
  var at = now_(); append_('MemoAcks', [{ MemoID: m.MemoID, EmpID: user.empId, AckAt: at }]);
  return { AckAt: at };
}
function deleteMemo_(req, user) {
  var m = rows_('Memos').filter(function (r) { return r.MemoID === req.memoId; })[0];
  if (!m) fail_('Post not found.');
  rewrite_('MemoAcks', function (a) { return a.MemoID !== m.MemoID; }, []);
  rewrite_('Memos', function (r) { return r.MemoID !== m.MemoID; }, []);
  logDel_(user, '', (m.Kind || 'Memo') + ' “' + m.Title + '” posted ' + String(m.PostedAt || '').slice(0, 10) + (m.FileID ? ' (its file stays in Drive)' : ''));
  return true;
}
function memoFile_(req, user) {
  serverOnly_();
  var m = rows_('Memos').filter(function (r) { return r.MemoID === req.memoId; })[0];
  if (!m || !m.FileID || !(can_(user, 'memos') || memoMine_(m, user.empId))) fail_('File not found.');
  var f; try { f = DriveApp.getFileById(m.FileID); } catch (x) { fail_('The file was removed from Drive.'); }
  var b = f.getBlob();
  return { name: f.getName(), mime: b.getContentType(), data: Utilities.base64Encode(b.getBytes()) };
}
function finalWarn_(r) {
  var t = leaveTypes_().filter(function (x) { return x.Code === r.LeaveCode; })[0];
  if (!t || t.Paid) return '';
  var paid = dayList_(r.StartDate, r.EndDate || r.StartDate).filter(paidPeriod_);
  return paid.length ? 'Payroll for ' + ld_(paid[0]) + (paid.length > 1 ? ' to ' + ld_(paid[paid.length - 1]) : '') + ' is already final: these unpaid days are deducted in the next payroll as a catch-up.' : '';
}
/** Back early: end an approved leave sooner. The unused days go back to the balance. */
function shortenLeave_(req, user) {
  var r = rows_('LeaveRequests').filter(function (x) { return x.ReqID === req.reqId; })[0];
  if (!r) fail_('Request not found.');
  var e = emp_(r.EmpID);
  if (!canDecideLeave_(user, e)) fail_('Only HR or ' + name_(e) + '’s supervisor can change approved leave.');
  if (r.Status !== 'Approved') fail_('Only approved leave can be shortened.');
  var end = String(req.end || '');
  if (!isIso_(end) || end < r.StartDate || end >= (r.EndDate || r.StartDate)) fail_('Pick a last day between ' + ld_(r.StartDate) + ' and the day before ' + ld_(r.EndDate || r.StartDate) + '.');
  var days = leaveDays_(e, r.StartDate, end, false, r.LeaveCode);
  if (!days) fail_('There are no working days up to ' + ld_(end) + '. Cancel the leave instead.');
  var was = r.EndDate, paid = dayList_(addDays_(end, 1), was).filter(paidPeriod_);
  update_('LeaveRequests', r, { EndDate: end, Days: days, DecisionNote: (r.DecisionNote ? r.DecisionNote + ' ' : '') + 'Back early: shortened from ' + ld_(was) + ' to ' + ld_(end) + ' by ' + user.name + '.' });
  var t = leaveTypes_().filter(function (x) { return x.Code === r.LeaveCode; })[0];
  return { Days: days, warning: paid.length && t && !t.Paid ? 'Payroll for ' + ld_(paid[0]) + ' onward is already final: the next payroll refunds those unpaid days as a catch-up.' : '' };
}

/* Medical certificates for Sick Leave: uploaded by the employee once they're back; HR can mark one received on paper or waived. */
function certTypes_() { return String(S_('MedCertTypes') || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean); }
function certNeeded_(r, t) { return r.Status === 'Approved' && certTypes_().indexOf(r.LeaveCode) >= 0 && (r.EndDate || r.StartDate) < (t || today_()) && ['Uploaded', 'Received', 'Waived'].indexOf(r.MedCert) < 0; }
function certFolder_() {
  var id = S_('MedCertFolderId');
  if (id) try { return DriveApp.getFolderById(id); } catch (x) { }
  var parent = DriveApp.getFileById(SpreadsheetApp.getActive().getId()).getParents(), f = (parent.hasNext() ? parent.next() : DriveApp.getRootFolder()).createFolder('People Hub – Medical certificates');
  setSetting_('MedCertFolderId', f.getId());
  return f;
}
function uploadMedCert_(req, user) {
  var r = rows_('LeaveRequests').filter(function (x) { return x.ReqID === req.reqId; })[0];
  if (!r) fail_('Request not found.');
  if (r.EmpID !== user.empId && !can_(user, 'leave')) fail_('Only the employee or HR can upload this.');
  if (certTypes_().indexOf(r.LeaveCode) < 0 || r.Status !== 'Approved') fail_('This leave doesn’t need a medical certificate.');
  var data = String(req.data || ''), mime = String(req.mime || '');
  if (!data) fail_('Pick a photo or PDF of the certificate.');
  if (!/^image\/|^application\/pdf$/.test(mime)) fail_('Upload a photo or a PDF.');
  if (data.length > 14 * 1024 * 1024) fail_('That file is over 10 MB. Take a smaller photo or a PDF.');
  var name = r.EmpID + ' ' + r.StartDate + ' medical certificate' + (/pdf/.test(mime) ? '.pdf' : /png/.test(mime) ? '.png' : '.jpg');
  var file = certFolder_().createFile(Utilities.newBlob(Utilities.base64Decode(data), mime, name));
  update_('LeaveRequests', r, { MedCert: 'Uploaded', MedCertFile: file.getId() });
  return { MedCert: 'Uploaded' };
}
function setMedCert_(req, user) {
  var r = rows_('LeaveRequests').filter(function (x) { return x.ReqID === req.reqId; })[0];
  if (!r) fail_('Request not found.');
  if (!can_(user, 'leave')) fail_('Only HR can do that.');
  var st = req.status === 'Waived' ? 'Waived' : req.status === 'Received' ? 'Received' : req.status === 'Reset' ? (r.MedCertFile ? 'Uploaded' : '') : null;
  if (st === null) fail_('Bad status.');
  update_('LeaveRequests', r, { MedCert: st });
  return { MedCert: st };
}
function medCert_(req, user) {
  var r = rows_('LeaveRequests').filter(function (x) { return x.ReqID === req.reqId; })[0];
  if (!r || !r.MedCertFile) fail_('No certificate uploaded.');
  var e = emp_(r.EmpID);
  if (r.EmpID !== user.empId && !can_(user, 'leave') && e.SupervisorID !== user.empId) fail_('You don’t have access to that.');
  var f = DriveApp.getFileById(r.MedCertFile), b = f.getBlob();
  return { name: f.getName(), mime: b.getContentType(), data: Utilities.base64Encode(b.getBytes()) };
}

function cancelLeave_(req, user) {
  var r = rows_('LeaveRequests').filter(function (x) { return x.ReqID === req.reqId; })[0];
  if (!r) fail_('Request not found.');
  if (r.EmpID !== user.empId && !can_(user, 'leave')) fail_('You can only cancel your own requests.');
  if (r.Status !== 'Pending') fail_('Only pending requests can be cancelled here. Ask HR to cancel an approved one.');
  var sib = r.GroupID ? rows_('LeaveRequests').filter(function (x) { return x.GroupID === r.GroupID && x.Status === 'Pending'; }) : [r];
  sib.forEach(function (x) { update_('LeaveRequests', x, { Status: 'Cancelled', DecidedBy: user.empId, DecidedAt: now_(), DecisionNote: 'Cancelled by ' + user.name }); });
  return true;
}

/* Who decides leave: the person's supervisor, or HR (Associates and up). A Manager's or Admin's leave needs another
   Manager or Admin. Nobody decides their own, unless they're a Manager or Admin and no one else could; then it's marked self-approved. */
function seniorsBut_(id) { var t = today_(); return people_().filter(function (p) { return !p._agency && p.EmpID !== id && isActive_(p, t) && p.PortalRole !== 'Disabled' && ROLE_RANK[role_(p)] >= ROLE_RANK.Manager; }); }
function canDecideLeave_(user, e) {
  if (e.EmpID === user.empId) return ROLE_RANK[user.role] >= ROLE_RANK.Manager && !seniorsBut_(e.EmpID).length ? 'self' : false;
  if (e.SupervisorID === user.empId) return true;
  return can_(user, 'leave') && (ROLE_RANK[role_(e)] >= ROLE_RANK.Manager ? ROLE_RANK[user.role] >= ROLE_RANK.Manager : true);
}
function decidable_(user) {
  return memo_('decide:' + user.empId, function () { var m = {}; people_().forEach(function (p) { if (canDecideLeave_(user, p)) m[p.EmpID] = 1; }); return m; });
}
/** Who else on the same team (same supervisor or department) is on leave, approved or pending, during this request. */
function alsoOff_(e, r) {
  var dept = (summary_(e, false) || {}).Department, team = {}, t = today_();
  people_().forEach(function (p) { if (p.EmpID === e.EmpID || !isActive_(p, t)) return; var d2 = (summary_(p, false) || {}).Department;
    if ((e.SupervisorID && p.SupervisorID === e.SupervisorID) || p.EmpID === e.SupervisorID || (dept && d2 === dept)) team[p.EmpID] = name_(p); });
  var end = r.EndDate || r.StartDate;
  return rows_('LeaveRequests').filter(function (x) { return team[x.EmpID] && (x.Status === 'Approved' || x.Status === 'Pending') && x.StartDate <= end && (x.EndDate || x.StartDate) >= r.StartDate; })
    .map(function (x) { return { Name: team[x.EmpID], StartDate: x.StartDate, EndDate: x.EndDate || x.StartDate, Status: x.Status }; })
    .sort(function (a, b) { return a.StartDate < b.StartDate ? -1 : 1; });
}
/** The working days in a request, for approving some of them. */
/** Days off where work is paid as overtime (Settings → OvertimeDays, e.g. Sat). */
function otDays_() { var m = {}; String(S_('OvertimeDays') || '').split(',').forEach(function (x) { x = x.trim().slice(0, 3); if (x && !/^non/i.test(x)) m[x.charAt(0).toUpperCase() + x.slice(1).toLowerCase()] = 1; }); return m; }
function workDates_(e, s, en) { var wd = workdays_(e), hol = holidays_(e); return dayList_(s, en || s).filter(function (d) { return wd[dow_(d)] && !hol[d]; }); }
function requestDates_(req, user) {
  var r = rows_('LeaveRequests').filter(function (x) { return x.ReqID === req.reqId; })[0];
  if (!r) fail_('Request not found.');
  var e = emp_(r.EmpID);
  if (!canDecideLeave_(user, e)) fail_('You don’t have access to that.');
  var fin = hrDecides_(user, e) || leaveStage_(r, e) !== 'Manager';
  return { dates: yes_(r.HalfDay) ? [r.StartDate] : calLv_(r.LeaveCode) ? dayList_(r.StartDate, r.EndDate || r.StartDate) : workDates_(e, r.StartDate, r.EndDate), halfDay: yes_(r.HalfDay), alsoOff: alsoOff_(e, r), warning: fin ? finalWarn_(r) : '', final: fin, stage: leaveStage_(r, e) };
}
/** Approve only the ticked days. The request is split: each unbroken run of days becomes its own row, approved or rejected. */
function approveSome_(r, e, req, user, step1) { // step1: the manager's partial approval; the approved days go on to HR
  var all = calLv_(r.LeaveCode) ? dayList_(r.StartDate, r.EndDate || r.StartDate) : workDates_(e, r.StartDate, r.EndDate), pick = {}; req.days.forEach(function (x) { pick[x] = 1; });
  var sel = all.filter(function (x) { return pick[x]; }), note = String(req.note || '').trim();
  if (!sel.length) fail_('Tick at least one day, or reject the request.');
  if (sel.length === all.length) return null; // every day ticked: a plain approval
  if (!note) fail_('Add a note saying why the other days aren’t approved.');
  var b = balances_(e, today_()).filter(function (x) { return x.Code === r.LeaveCode; })[0];
  if (b && b.RequiresBalance && sel.length > r2_(b.Balance + borrow_(b))) fail_('Balance is only ' + b.Balance + ' day(s)' + (borrow_(b) ? ' (plus ' + borrow_(b) + ' they can borrow)' : '') + '. Approve fewer days, or add a LeaveAdjustment first.');
  var runs = [];
  all.forEach(function (x) { var on = !!pick[x], last = runs[runs.length - 1]; if (last && last.on === on) last.days.push(x); else runs.push({ on: on, days: [x] }); });
  if (step1) ensureCols_('LeaveRequests', LV_COLS_);
  var at = now_(), end0 = r.EndDate || r.StartDate, rows = runs.map(function (u) {
    var last = u.days[u.days.length - 1], o = { StartDate: u.days[0], EndDate: last, Days: u.days.length, ReturnDate: last === end0 ? r.ReturnDate || '' : '' };
    if (u.on && step1) return Object.assign(o, { Status: 'Pending', MgrBy: user.empId, MgrAt: at, MgrNote: 'Approved ' + sel.length + ' of ' + all.length + ' days. ' + note });
    return Object.assign(o, { Status: u.on ? 'Approved' : 'Rejected', DecidedBy: user.empId, DecidedAt: at, DecisionNote: (u.on ? 'Approved ' + sel.length + ' of ' + all.length + ' days. ' : 'Not approved. ') + note });
  });
  update_('LeaveRequests', r, rows[0]);
  append_('LeaveRequests', rows.slice(1).map(function (x) { return Object.assign({ ReqID: id_('LV'), EmpID: r.EmpID, LeaveCode: r.LeaveCode, HalfDay: 'N', Reason: r.Reason, FiledAt: r.FiledAt, StartTime: r.StartTime || '', EndTime: r.EndTime || '' }, x); }));
  var tn = {}; leaveTypes_().forEach(function (x) { tn[x.Code] = x.Name; });
  var span = function (u) { return u.days[0] + (u.days.length > 1 ? ' to ' + u.days[u.days.length - 1] : ''); };
  if (step1) {
    var ok = runs.filter(function (u) { return u.on; }).map(span).join(', '), no = runs.filter(function (u) { return !u.on; }).map(span).join(', '), what = tn[r.LeaveCode] || 'leave';
    hrDeciders_(e).forEach(function (p) { try { notify_(p, name_(e) + '’s leave is ready for final approval', user.name + ' approved <b>' + sel.length + ' of ' + all.length + ' days</b> of ' + name_(e) + '’s ' + what + '.<br>Approved by the manager: ' + ok +
      '<br>Not approved: ' + no + '<br>Manager’s note: ' + note.replace(/</g, '&lt;') + '<br><br>Give the final approval in People Hub → Leave approvals.'); } catch (x) {} });
    var m1 = notify_(e, 'Your ' + what + ' was partly approved by your manager', 'Hi ' + e.FirstName + ',<br><br>' + user.name + ' approved <b>' + sel.length + ' of ' + all.length + ' days</b> of your ' + what + ' request. HR gives the final approval on those days next.<br>Approved by your manager: ' +
      ok + '<br>Not approved: ' + no + '<br>Note: ' + note.replace(/</g, '&lt;'));
    return { forwarded: true, emailed: m1, approved: sel.length, of: all.length };
  }
  var mail = notify_(e, 'Your ' + (tn[r.LeaveCode] || 'leave') + ' was partly approved',
    'Hi ' + e.FirstName + ',<br><br>' + user.name + ' approved <b>' + sel.length + ' of ' + all.length + ' days</b> of your ' + (tn[r.LeaveCode] || 'leave') + ' request.<br>Approved: ' +
    runs.filter(function (u) { return u.on; }).map(span).join(', ') + '<br>Not approved: ' + runs.filter(function (u) { return !u.on; }).map(span).join(', ') + '<br>Note: ' + note.replace(/</g, '&lt;'));
  return { emailed: mail, approved: sel.length, of: all.length, warning: finalWarn_({ LeaveCode: r.LeaveCode, StartDate: sel[0], EndDate: sel[sel.length - 1] }) };
}
function leaveQueue_(req, user) {
  var t = today_(), since = addDays_(t, -60), cache = {}, hr = can_(user, 'leave');
  var mine = {}; people_().forEach(function (p) { if (p.SupervisorID === user.empId) mine[p.EmpID] = 1; });
  if (!hr && !Object.keys(mine).length) fail_('You don’t have access to that.');
  var types = leaveNames_();
  var can = decidable_(user);
  var out = rows_('LeaveRequests').filter(function (r) { return r.Status === 'Pending' ? !!can[r.EmpID] : (hr || mine[r.EmpID]) && r.DecidedAt && r.DecidedAt.slice(0, 10) >= since; })
    .map(function (r) {
      var o = clean_(r), e;
      try { e = emp_(r.EmpID); } catch (x) { o.Name = r.EmpID + ' (not found)'; return o; }
      var s = summary_(e, false);
      o.Name = s.Name; o.Position = s.Position; o.Department = s.Department; o.TypeName = types[r.LeaveCode] || r.LeaveCode;
      if (r.Status === 'Pending') {
        o.Stage = leaveStage_(r, e); o.MyTurn = leaveTurn_(user, r, e); o.CanAct = o.MyTurn || hrDecides_(user, e);
        if (r.MgrBy) { try { o.MgrName = name_(emp_(r.MgrBy)); } catch (x) { o.MgrName = r.MgrBy; } }
        else if (o.Stage === 'Manager') { try { o.MgrName = name_(emp_(e.SupervisorID)); } catch (x) { } }
        cache[r.EmpID] = cache[r.EmpID] || balances_(e, t);
        var b = cache[r.EmpID].filter(function (x) { return x.Code === r.LeaveCode; })[0];
        o.Balance = b ? b.Balance : '';
        o.RequiresBalance = b ? b.RequiresBalance : false;
        o.Borrow = b ? borrow_(b) : 0;
        o.AlsoOff = alsoOff_(e, r);
      }
      o.CertNeeded = certNeeded_(r, t); o.HasCert = !!r.MedCertFile; delete o.MedCertFile;
      return o;
    });
  return {
    pending: out.filter(function (r) { return r.Status === 'Pending'; }).sort(function (a, b) { return a.StartDate < b.StartDate ? -1 : 1; }),
    recent: out.filter(function (r) { return r.Status !== 'Pending'; }).sort(function (a, b) { return a.DecidedAt < b.DecidedAt ? 1 : -1; }),
    late: hr ? (function () { var y = t.slice(0, 4), n = lateFilings_(y), last = {}; rows_('LeaveRequests').forEach(function (r) { if (r.LateNotice === 'Y' && String(r.StartDate).slice(0, 4) === y && (!last[r.EmpID] || r.StartDate > last[r.EmpID])) last[r.EmpID] = r.StartDate; });
      return { year: y, people: Object.keys(n).map(function (id) { var nm = id; try { nm = name_(emp_(id)); } catch (x) {} return { EmpID: id, Name: nm, Count: n[id], Last: last[id] }; }).sort(function (a, b) { return b.Count - a.Count || (a.Last < b.Last ? 1 : -1); }) }; })() : null
  };
}

/** A split leave (GroupID) is decided as one: the other parts get the same decision, quietly. Ticking days only touches the one part. */
function decideLeave_(req, user) {
  var r = rows_('LeaveRequests').filter(function (x) { return x.ReqID === req.reqId; })[0];
  if (!r || !r.GroupID || Array.isArray(req.days)) return decideOne_(req, user);
  var ok = req.decision === 'Cancelled' ? ['Pending', 'Approved'] : ['Pending'];
  var sib = rows_('LeaveRequests').filter(function (x) { return x.GroupID === r.GroupID && x.ReqID !== r.ReqID && ok.indexOf(x.Status) >= 0; });
  var out = decideOne_(req, user);
  try { QUIET_ = true; sib.forEach(function (x) { decideOne_(Object.assign({}, req, { reqId: x.ReqID }), user); }); } finally { QUIET_ = false; }
  if (out && typeof out === 'object') out.parts = sib.length + 1;
  return out;
}
function decideOne_(req, user) {
  var r = rows_('LeaveRequests').filter(function (x) { return x.ReqID === req.reqId; })[0];
  if (!r) fail_('Request not found.');
  var d = req.decision;
  if (['Approved', 'Rejected', 'Cancelled'].indexOf(d) < 0) fail_('Bad decision.');
  if (d === 'Cancelled' ? ['Pending', 'Approved'].indexOf(r.Status) < 0 : r.Status !== 'Pending') fail_('This request is already ' + r.Status.toLowerCase() + '.');
  var reqEmp = emp_(r.EmpID), can = canDecideLeave_(user, reqEmp);
  if (!can) fail_(r.EmpID === user.empId ? 'Someone else has to decide your own leave.' : ROLE_RANK[role_(reqEmp)] >= ROLE_RANK.Manager && isStaff_(user)
    ? 'A Manager’s or Admin’s leave is decided by another Manager or Admin.' : 'Only HR or this person’s supervisor can decide this leave.');
  var stage = leaveStage_(r, reqEmp), hr = hrDecides_(user, reqEmp);
  if (d !== 'Cancelled' && !hr) {
    if (stage === 'HR') fail_(r.MgrBy === user.empId ? 'You already approved this. It’s with HR for the final approval.' : 'This is with HR for the final approval.');
    if (reqEmp.SupervisorID !== user.empId) fail_('Only ' + name_(reqEmp) + '’s direct manager or HR can decide this leave.');
    if (d === 'Approved' && Array.isArray(req.days) && !yes_(r.HalfDay)) { var p1 = approveSome_(r, reqEmp, req, user, true); if (p1) return p1; }
    if (d === 'Approved') { // the manager's approval: on to HR
      ensureCols_('LeaveRequests', LV_COLS_);
      var mn = String(req.note || '').trim().slice(0, 500);
      update_('LeaveRequests', r, { MgrBy: user.empId, MgrAt: now_(), MgrNote: mn });
      var tn0 = leaveNames_(), what = (tn0[r.LeaveCode] || 'leave');
      hrDeciders_(reqEmp).forEach(function (p) { try { notify_(p, name_(reqEmp) + '’s leave is ready for final approval', user.name + ' approved ' + name_(reqEmp) + '’s ' + what + ' (' + r.Days + ' day/s):<br>' + lvWhenTxt_(r) +
        '<br>Reason: ' + String(r.Reason || '').replace(/</g, '&lt;') + (mn ? '<br>Manager’s note: ' + mn.replace(/</g, '&lt;') : '') + '<br><br>Give the final approval in People Hub → Leave approvals.'); } catch (x) {} });
      var m0 = notify_(reqEmp, 'Your ' + what + ' is with HR', 'Hi ' + reqEmp.FirstName + ',<br><br>' + user.name + ' approved your ' + what + ' request for <b>' + ld_(r.StartDate) + (r.EndDate && r.EndDate !== r.StartDate ? ' to ' + ld_(r.EndDate) : '') + '</b>. HR gives the final approval next.');
      return { forwarded: true, emailed: m0 };
    }
  }
  if (d === 'Approved' && Array.isArray(req.days) && !yes_(r.HalfDay)) { var part = approveSome_(r, reqEmp, req, user); if (part) return part; }
  if (d === 'Approved') {
    var b = balances_(emp_(r.EmpID), today_()).filter(function (x) { return x.Code === r.LeaveCode; })[0];
    if (b && b.RequiresBalance && num_(r.Days, 0) > r2_(b.Balance + borrow_(b))) fail_('Balance is only ' + b.Balance + ' day(s)' + (borrow_(b) ? ' (plus ' + borrow_(b) + ' they can borrow)' : '') + '. Approve some days, reject it, or add a LeaveAdjustment first.');
  }
  if (d === 'Rejected' && !String(req.note || '').trim()) fail_('Add a reason when rejecting.');
  var note = String(req.note || '').trim();
  if (can === 'self') note = 'Self-' + d.toLowerCase() + ': no other Manager or Admin to decide it.' + (note ? ' ' + note : '');
  update_('LeaveRequests', r, { Status: d, DecidedBy: user.empId, DecidedAt: now_(), DecisionNote: note });
  var tn = {}; leaveTypes_().forEach(function (x) { tn[x.Code] = x.Name; });
  var span = ld_(r.StartDate) + (r.EndDate && r.EndDate !== r.StartDate ? ' to ' + ld_(r.EndDate) : '');
  var mail = notify_(reqEmp, 'Your ' + (tn[r.LeaveCode] || 'leave') + ' was ' + d.toLowerCase(),
    'Hi ' + reqEmp.FirstName + ',<br><br>Your ' + (tn[r.LeaveCode] || 'leave') + ' request for <b>' + span + '</b> (' + r.Days + ' day/s) was <b>' + d.toLowerCase() + '</b> by ' + user.name + '.' +
    (req.note ? '<br>Note: ' + String(req.note).replace(/</g, '&lt;') : ''));
  return { emailed: mail, warning: d === 'Approved' ? finalWarn_(r) : '' };
}

// ===========================================================================
// ATTENDANCE
// ===========================================================================

function attendance_(req, user, all) {
  var id = target_(req, user, 'attendance', true), e = emp_(id), t = today_();
  var to = isIso_(req.to) ? req.to : t;
  var from = isIso_(req.from) ? req.from : addDays_(to, -30);
  var rows = (all || attRows_(from, to)).filter(function (a) { return a.EmpID === id && a.Date >= from && a.Date <= to; });
  var byDate = {}; rows.forEach(function (a) { byDate[a.Date] = a; });
  var wd = workdays_(e), hol = holidays_(e), leaves = leaveDates_(e, from, to);
  var lastData = rows.reduce(function (m, a) { return a.Date > m ? a.Date : m; }, '');
  var days = [], sum = { present: 0, absent: 0, leave: 0, late: 0, lateMins: 0, undertimeMins: 0, otHours: 0 };
  dayList_(maxS_(from, e.HireDate), minS_(to, e.SeparationDate || to)).forEach(function (d) {
    var a = byDate[d], status;
    if (a && a.TimeIn) status = 'Present';
    else if (hol[d]) status = hol[d].Type === 'Closed' ? 'Day off' : 'Holiday';
    else if (!wd[dow_(d)]) status = 'Day off';
    else if (leaves[d]) status = 'On leave';
    else if (d <= lastData) status = 'Absent';
    else status = 'No record';
    if (status === 'Present') { sum.present++; if (num_(a.LateMins, 0) > 0) sum.late++; sum.lateMins += num_(a.LateMins, 0); sum.undertimeMins += num_(a.UndertimeMins, 0); sum.otHours += num_(a.OTHours, 0); }
    if (status === 'Absent') sum.absent++;
    if (status === 'On leave') sum.leave++;
    days.push({ Date: d, Day: dow_(d), Status: status, Holiday: hol[d] ? hol[d].Name : '', Leave: leaves[d] ? leaves[d].code : '',
      TimeIn: a ? a.TimeIn : '', TimeOut: a ? a.TimeOut : '', LateMins: a ? a.LateMins : '', UndertimeMins: a ? a.UndertimeMins : '',
      OTHours: a ? a.OTHours : '', Remarks: a ? a.Remarks : '' });
  });
  return { from: from, to: to, days: days.reverse(), summary: sum, shift: (e.ShiftStart || S_('ShiftStart')) + '–' + (e.ShiftEnd || S_('ShiftEnd')) };
}

/** Approved leave → { date: {code, paid, frac} } on scheduled workdays only. */
function leaveDates_(e, from, to) {
  var types = {}; leaveTypes_().forEach(function (t) { types[t.Code] = t; });
  var wd = workdays_(e), hol = holidays_(e), out = {};
  rows_('LeaveRequests').forEach(function (r) {
    if (r.EmpID !== e.EmpID || r.Status !== 'Approved' || !isIso_(r.StartDate) || r.StartDate > to || (r.EndDate || r.StartDate) < from) return;
    dayList_(maxS_(r.StartDate, from), minS_(r.EndDate || r.StartDate, to)).forEach(function (d) {
      if (!wd[dow_(d)] || hol[d]) return;
      out[d] = { code: r.LeaveCode, paid: types[r.LeaveCode] ? types[r.LeaveCode].Paid : false, frac: yes_(r.HalfDay) ? 0.5 : 1 };
    });
  });
  return out;
}

/* ----- Time in / Time out (office staff, from their phone). The server checks the phone's GPS against the approved sites
   (Sites tab) and uses its own clock. Every attempt is logged (Punches); accepted ones fill that day's row in the attendance
   log (Attendance: first time-in, last time-out, late and undertime minutes). Payroll reads the log only when UseAttendance = Y. ----- */
function sites_() { try { return rows_('Sites').filter(function (x) { return x.Site && yes_(x.Active) && isFinite(parseFloat(x.Latitude)) && isFinite(parseFloat(x.Longitude)); }); } catch (x) { return []; } }
function geoDist_(a, b, c, d) { var R = 6371000, r = Math.PI / 180, x = Math.sin((c - a) * r / 2), y = Math.sin((d - b) * r / 2), h = x * x + Math.cos(a * r) * Math.cos(c * r) * y * y; return 2 * R * Math.asin(Math.sqrt(h)); }
/** Office staff time in and out (not merchandisers). Admins can use it too, but they're exempt: not expected to, never listed as missing, never flagged. */
function canPunch_(e) { if (e._agency || noLogin_(e) || !isActive_(e, today_())) return false; return !isFieldStaff_(summary_(e, false)); }
function punchExempt_(e) { return role_(e) === 'Admin'; }
function punchRows_(id) { try { return rows_('Punches').filter(function (p) { return p.EmpID === id && p.Status === 'ACCEPTED' && (p.Action === 'IN' || p.Action === 'OUT'); }).sort(function (a, b) { return a.At < b.At ? -1 : 1; }); } catch (x) { return []; } }
function hrsBetween_(a, b) { var p = function (t) { return Date.UTC(+t.slice(0, 4), +t.slice(5, 7) - 1, +t.slice(8, 10), +t.slice(11, 13), +t.slice(14, 16)); }; return (p(b) - p(a)) / 36e5; }
/** Where someone stands right now: open time-in (and since when), or out. */
function punchState_(id) {
  var L = punchRows_(id), last = L[L.length - 1], max = SN_('PunchMaxShiftHours') || 16, at = now_();
  var open = last && last.Action === 'IN' && hrsBetween_(last.At, at) <= max ? last : null;
  var today = L.filter(function (p) { return p.Date === at.slice(0, 10); });
  return { open: open ? { At: open.At, Site: open.Site, Date: open.Date } : null, today: today.map(function (p) { return { Action: p.Action, At: p.At, Site: p.Site }; }),
    stale: last && last.Action === 'IN' && !open ? { At: last.At, Site: last.Site } : null };
}
function punchStatus_(req, user) {
  var e = emp_(user.empId), ok = canPunch_(e), S = sites_();
  return { can: ok && S.length > 0, exempt: punchExempt_(e), setup: !S.length && can_(user, 'attendance') && !e._agency, sites: S.map(function (x) { return x.Site; }), consented: ok ? rows_('Punches').some(function (p) { return p.EmpID === user.empId && p.Action === 'CONSENT'; }) : false,
    state: ok ? punchState_(user.empId) : null };
}
/** Office hours for a day: the hours of the office they timed in at (a manual fix uses the office of their latest real punch);
   an office with no hours of its own, or no office, uses the company hours (Settings ShiftStart / ShiftEnd). */
function siteHours_(e, L) {
  var real = function (p) { return p.Site && p.Site !== 'Manual'; };
  var p = L.filter(function (x) { return x.Action === 'IN' && real(x); })[0] || L.filter(real)[0] || punchRows_(e.EmpID).filter(real).pop();
  var st = p ? rows_('Sites').filter(function (x) { return x.Site === p.Site; })[0] : null;
  var cs = normTime_(e.ShiftStart || S_('ShiftStart')) || '08:00', ce = normTime_(e.ShiftEnd || S_('ShiftEnd')) || '17:00';
  var a = st ? normTime_(st.ShiftStart) : '', b = st ? normTime_(st.ShiftEnd) : '';
  return a && b ? { s: a, e: b, site: p.Site } : { s: cs, e: ce, site: '' };
}
/** Fill the attendance log for one person and day from their accepted punches: first in, last out. */
function attFromPunches_(e, date, src) {
  var L = punchRows_(e.EmpID).filter(function (p) { return p.Date === date; }), ins = L.filter(function (p) { return p.Action === 'IN'; }), outs = L.filter(function (p) { return p.Action === 'OUT'; });
  var tin = ins.length ? ins[0].At.slice(11, 16) : '', tout = outs.length ? outs[outs.length - 1].At.slice(11, 16) : '';
  var hrs = siteHours_(e, L), ss = hrs.s, se = hrs.e, grace = SN_('GraceMinutes') || 0;
  var late = tin ? Math.max(0, mins_(tin) - mins_(ss)) : ''; if (late !== '' && late <= grace) late = 0;
  var ut = tout ? Math.max(0, mins_(se) - mins_(tout)) : '';
  var old = rows_('Attendance').filter(function (a) { return a.EmpID === e.EmpID && a.Date === date; })[0];
  var row = { EmpID: e.EmpID, Date: date, TimeIn: tin, TimeOut: tout, LateMins: late, UndertimeMins: ut, OTHours: old ? old.OTHours : '',
    Remarks: tin && !tout ? 'No time-out yet' : (old && old.Remarks && !/^No time-out/.test(old.Remarks) ? old.Remarks : ''), Source: src || 'Time in / out' };
  rewrite_('Attendance', function (a) { return !(a.EmpID === e.EmpID && a.Date === date); }, [row]);
  return row;
}
function punch_(req, user) {
  var e = emp_(user.empId), at = now_(), date = at.slice(0, 10), act = req.kind === 'OUT' ? 'OUT' : 'IN';
  if (!canPunch_(e)) fail_('Time in / out is for office staff.');
  var S = sites_(); if (!S.length) fail_('No work sites are set up yet. Ask HR.');
  ensureCols_('Punches', ['PunchID', 'EmpID', 'At', 'Date', 'Action', 'Status', 'Reason', 'Site', 'Latitude', 'Longitude', 'AccuracyM', 'DistanceM', 'Device']);
  var log = function (status, reason, site, dist) {
    append_('Punches', [{ PunchID: 'P' + at.replace(/\D/g, '') + '-' + e.EmpID + '-' + Math.floor(Math.random() * 1e4), EmpID: e.EmpID, At: at, Date: date, Action: act, Status: status, Reason: reason || '',
      Site: site || '', Latitude: isFinite(lat) ? r6_(lat) : '', Longitude: isFinite(lng) ? r6_(lng) : '', AccuracyM: isFinite(acc) ? Math.round(acc) : '', DistanceM: dist === '' || dist == null ? '' : Math.round(dist), Device: String(req.device || '').slice(0, 120) }]);
  };
  var lat = parseFloat(req.lat), lng = parseFloat(req.lng), acc = parseFloat(req.acc);
  var consented = rows_('Punches').some(function (p) { return p.EmpID === e.EmpID && p.Action === 'CONSENT'; });
  if (!consented) { if (!req.consent) fail_('Please confirm you understand that your location is recorded with every time in and out.');
    append_('Punches', [{ PunchID: 'C-' + e.EmpID, EmpID: e.EmpID, At: at, Date: date, Action: 'CONSENT', Status: 'ACCEPTED', Reason: 'Agreed that location is recorded with every punch', Device: String(req.device || '').slice(0, 120) }]); }
  var reject = function (why, site, dist) { log('REJECTED', why, site, dist); return { ok: false, reason: why, at: at, distance: dist === undefined ? '' : Math.round(dist), site: site || '' }; };
  if (!isFinite(lat) || !isFinite(lng)) return reject('No location from the phone');
  var maxAcc = SN_('PunchMaxAccuracyM') || 100;
  if (isFinite(acc) && acc > maxAcc) return reject('Location too rough (±' + Math.round(acc) + ' m). Turn on Precise Location and try again near a window.');
  var best = null; S.forEach(function (x) { var d = geoDist_(lat, lng, parseFloat(x.Latitude), parseFloat(x.Longitude)), r = num_(x.RadiusM, 100) || 100; if (!best || d - r < best.d - best.r) best = { site: x.Site, d: d, r: r }; });
  if (best.d > best.r) return reject('You’re ' + (best.d >= 1000 ? (best.d / 1000).toFixed(1) + ' km' : Math.round(best.d) + ' m') + ' from ' + best.site + '.', best.site, best.d);
  var st = punchState_(e.EmpID), note = '';
  if (act === 'IN' && st.open) return reject('You’re already timed in (since ' + st.open.At.slice(11, 16) + ').', best.site, best.d);
  if (act === 'OUT' && !st.open) return reject(st.stale ? 'Your time-in on ' + ld_(st.stale.At.slice(0, 10)) + ' is too old to close. Ask HR to fix it, then time in again.' : 'You haven’t timed in.', best.site, best.d);
  if (act === 'IN' && st.stale) note = 'Missed time-out on ' + ld_(st.stale.At.slice(0, 10));
  var day = act === 'OUT' ? st.open.Date : date;
  log('ACCEPTED', note, best.site, best.d);
  MEMO = {}; var row = attFromPunches_(e, day);
  return { ok: true, action: act, at: at, site: best.site, distance: Math.round(best.d), note: note, late: row.LateMins || 0, undertime: act === 'OUT' ? row.UndertimeMins || 0 : 0 };
}
function r6_(x) { return Math.round(x * 1e6) / 1e6; }
/** HR: a day's punches (who's in, who's out, rejected attempts) and patterns worth a look. */
function punchLog_(req, user) {
  var t = today_(), from = isIso_(req.from) ? req.from : t, to = isIso_(req.to) ? req.to : from, nm = {};
  var staff = people_().filter(function (e) { return canPunch_(e); }); staff.forEach(function (e) { nm[e.EmpID] = name_(e); });
  var P = []; try { P = rows_('Punches').filter(function (p) { return p.Date >= from && p.Date <= to && p.Action !== 'CONSENT'; }); } catch (x) { }
  var att = {}; rows_('Attendance').forEach(function (a) { if (a.Date >= from && a.Date <= to) att[a.EmpID + '|' + a.Date] = a; });
  var days = dayList_(from, to), rows = [], ex = {}; staff.forEach(function (e) { if (punchExempt_(e)) ex[e.EmpID] = 1; });
  staff.forEach(function (e) { days.forEach(function (d) { var a = att[e.EmpID + '|' + d], mine = P.filter(function (p) { return p.EmpID === e.EmpID && p.Date === d; });
    if (ex[e.EmpID] && !a && !mine.length) return; // Admins are exempt: listed only on days they used it
    rows.push({ Exempt: ex[e.EmpID] ? 'Y' : '', EmpID: e.EmpID, Name: nm[e.EmpID], Date: d, TimeIn: a ? a.TimeIn : '', TimeOut: a ? a.TimeOut : '', LateMins: a ? a.LateMins : '', UndertimeMins: a ? a.UndertimeMins : '', Remarks: a ? a.Remarks : '',
      Source: a ? a.Source : '', Site: (mine.filter(function (p) { return p.Status === 'ACCEPTED'; })[0] || {}).Site || '', Rejected: mine.filter(function (p) { return p.Status === 'REJECTED'; }).length }); }); });
  // Patterns: the same exact point again and again, GPS accuracy that never changes, a new device, rejected then accepted soon after.
  var since = addDays_(to, -30), recent = []; try { recent = rows_('Punches').filter(function (p) { return p.Date >= since && p.Date <= to && (p.Action === 'IN' || p.Action === 'OUT'); }); } catch (x) { }
  var by = groupBy_(recent, 'EmpID'), watch = [];
  Object.keys(by).forEach(function (id) { if (ex[id]) return; var L = by[id].filter(function (p) { return p.Status === 'ACCEPTED'; }), pts = {}, accs = {}, devs = {};
    L.forEach(function (p) { pts[p.Latitude + ',' + p.Longitude] = (pts[p.Latitude + ',' + p.Longitude] || 0) + 1; accs[p.AccuracyM] = (accs[p.AccuracyM] || 0) + 1; if (p.Device) devs[p.Device] = 1; });
    var top = Object.keys(pts).sort(function (a, b) { return pts[b] - pts[a]; })[0];
    if (L.length >= 5 && pts[top] >= Math.max(5, L.length * 0.6)) watch.push({ EmpID: id, Name: nm[id] || id, What: 'Same exact location on ' + pts[top] + ' of ' + L.length + ' punches (real GPS drifts)' });
    if (L.length >= 5 && Object.keys(accs).length === 1) watch.push({ EmpID: id, Name: nm[id] || id, What: 'GPS accuracy exactly ' + Object.keys(accs)[0] + ' m on every punch' });
    if (Object.keys(devs).length > 1) watch.push({ EmpID: id, Name: nm[id] || id, What: Object.keys(devs).length + ' different phones in 30 days' });
    var sorted = by[id].slice().sort(function (a, b) { return a.At < b.At ? -1 : 1; });
    sorted.forEach(function (p, i) { var n = sorted[i + 1]; if (p.Status === 'REJECTED' && /from /.test(p.Reason) && n && n.Status === 'ACCEPTED' && n.Action === p.Action && hrsBetween_(p.At, n.At) <= 0.25)
      watch.push({ EmpID: id, Name: nm[id] || id, What: 'Rejected ' + (p.DistanceM ? Math.round(p.DistanceM) + ' m away' : '') + ', then accepted ' + Math.round(hrsBetween_(p.At, n.At) * 60) + ' min later (' + ld_(p.Date) + ')' }); });
  });
  return { from: from, to: to, rows: rows, punches: P.map(function (p) { var o = clean_(p); o.Name = nm[p.EmpID] || p.EmpID; return o; }).sort(function (a, b) { return a.At < b.At ? 1 : -1; }),
    reports: prRows_().filter(function (r) { return r.Status === 'Open'; }).map(function (r) { var o = clean_(r); try { o.Name = name_(emp_(r.EmpID)); } catch (x) { o.Name = r.EmpID; } try { o.By = name_(emp_(r.ReportedBy)); } catch (x) { o.By = r.ReportedBy; } return o; }).sort(function (a, b) { return a.Date < b.Date ? -1 : 1; }),
    watch: watch, sites: (function () { try { return rows_('Sites').map(clean_); } catch (x) { return []; } })(), use: useAtt_(), hours: { s: normTime_(S_('ShiftStart')) || '08:00', e: normTime_(S_('ShiftEnd')) || '17:00' } };
}
/** HR fixes a missed or wrong punch: sets that day's time in / out, with a reason. Logged as a MANUAL punch. */
function fixPunch_(req, user) {
  var e = emp_(req.empId), d = String(req.date || ''), why = String(req.reason || '').trim();
  if (!isIso_(d) || d > today_()) fail_('Pick a date up to today.');
  if (!why) fail_('Add the reason (who approved it).');
  var tin = req.timeIn ? normTime_(req.timeIn) : '', tout = req.timeOut ? normTime_(req.timeOut) : '';
  if ((req.timeIn && !tin) || (req.timeOut && !tout)) fail_('Times must be like 08:00.');
  if (!tin && !tout) fail_('Enter a time in, a time out, or both.');
  if (tin && tout && mins_(tout) <= mins_(tin)) fail_('Time out has to be after time in.');
  ensureCols_('Punches', ['PunchID', 'EmpID', 'At', 'Date', 'Action', 'Status', 'Reason', 'Site', 'Latitude', 'Longitude', 'AccuracyM', 'DistanceM', 'Device']);
  var add = []; [['IN', tin], ['OUT', tout]].forEach(function (x) { if (!x[1]) return;
    add.push({ PunchID: 'M' + d.replace(/-/g, '') + x[1].replace(':', '') + '-' + e.EmpID + '-' + x[0], EmpID: e.EmpID, At: d + ' ' + x[1], Date: d, Action: x[0], Status: 'ACCEPTED', Reason: 'Manual by ' + user.empId + ': ' + why.slice(0, 200), Site: 'Manual' }); });
  // A manual time replaces that day's punches of the same kind (they stay on record, marked replaced).
  var kinds = {}, repl = []; add.forEach(function (a) { kinds[a.Action] = 1; });
  rows_('Punches').forEach(function (p) { if (p.EmpID === e.EmpID && p.Date === d && kinds[p.Action] && p.Status === 'ACCEPTED') repl.push(p); });
  repl.forEach(function (p) { update_('Punches', p, { Status: 'REPLACED', Reason: (p.Reason ? p.Reason + ' · ' : '') + 'replaced by HR' }); });
  append_('Punches', add); MEMO = {};
  prRows_().forEach(function (r) { if (r.EmpID === e.EmpID && r.Date === d && r.Status === 'Open') update_('PunchReports', r, { Status: 'Fixed', HandledBy: user.empId, HandledAt: now_() }); });
  return attFromPunches_(e, d, 'Fixed by HR');
}
/* ----- Missed time in / out reports. A lead (or the person) tells HR a time was missed; HR fixes it (which closes the report) or closes it with a note. ----- */
function prRows_() { try { return rows_('PunchReports').filter(function (r) { return r.RepID && r.EmpID; }); } catch (x) { return []; } }
function reportPunch_(req, user) {
  var e = emp_(req.empId), d = String(req.date || ''), t = today_(), missed = String(req.missed || '');
  if (e.EmpID !== user.empId && !downline_(user.empId)[e.EmpID] && !can_(user, 'attendance')) fail_('You can report this only for yourself or people on your team.');
  if (!canPunch_(e)) fail_(name_(e) + ' doesn’t time in or out.');
  if (!isIso_(d) || d > t) fail_('Pick a date up to today.');
  if (d < addDays_(t, -31)) fail_('That’s over a month ago. Tell HR directly.');
  if (['IN', 'OUT', 'BOTH'].indexOf(missed) < 0) fail_('Pick what was missed.');
  var tin = req.timeIn ? normTime_(req.timeIn) : '', tout = req.timeOut ? normTime_(req.timeOut) : '';
  if ((req.timeIn && !tin) || (req.timeOut && !tout)) fail_('Times must be like 08:00.');
  if ((missed !== 'OUT' && !tin) || (missed !== 'IN' && !tout)) fail_(missed === 'BOTH' ? 'Enter the time they came in and the time they left.' : missed === 'IN' ? 'Enter the time they came in.' : 'Enter the time they left.');
  if (tin && tout && mins_(tout) <= mins_(tin)) fail_('Time out has to be after time in.');
  var note = String(req.note || '').trim().slice(0, 300);
  if (!note) fail_('Add what happened (for example: phone died, GPS wouldn’t lock).');
  ensureCols_('PunchReports', SCHEMA.PunchReports);
  var old = prRows_().filter(function (r) { return r.EmpID === e.EmpID && r.Date === d && r.Status === 'Open'; })[0];
  var row = { RepID: old ? old.RepID : 'PR-' + d.replace(/-/g, '') + '-' + e.EmpID, EmpID: e.EmpID, Date: d, Missed: missed, TimeIn: missed === 'OUT' ? '' : tin, TimeOut: missed === 'IN' ? '' : tout, Note: note,
    ReportedBy: user.empId, ReportedAt: now_(), Status: 'Open', HandledBy: '', HandledAt: '', HRNote: '' };
  if (old) update_('PunchReports', old, row); else append_('PunchReports', [row]);
  MEMO = {}; return { ok: true, RepID: row.RepID };
}
function closePunchReport_(req, user) {
  var r = prRows_().filter(function (x) { return x.RepID === req.repId; })[0]; if (!r) fail_('That report is gone. Refresh the page.');
  var note = String(req.note || '').trim(); if (!note) fail_('Add a short note on why (the lead sees it).');
  update_('PunchReports', r, { Status: 'Closed', HandledBy: user.empId, HandledAt: now_(), HRNote: note.slice(0, 300) }); MEMO = {}; return { ok: true };
}
/* ----- Overtime requests. Any extra work (weekday overtime, Saturdays, Sundays, holidays) needs one, approved, before HR can log it.
   A lead asks for people on their team (date, hours, why); their own manager approves (some or all); HR is told and logs the actual
   hours after the day, up to what was approved. Admins are never blocked: their requests approve themselves, and they can log without one. ----- */
/** Departments with no overtime scheme (Settings → NoOTDepartments, e.g. Sales). */
function noOT_(e) { var d = String((summary_(e, false) || {}).Department || '').trim().toLowerCase(); if (!d) return false;
  return String(S_('NoOTDepartments') || '').split(',').map(function (x) { return x.trim().toLowerCase(); }).filter(function (x) { return x && x !== 'none'; }).indexOf(d) >= 0; }
function otRows_() { try { return rows_('OTRequests').filter(function (r) { return r.OTID && r.EmpID; }); } catch (x) { return []; } }
function otApprover_(reqBy) { var r = emp_(reqBy); return r.SupervisorID && r.SupervisorID !== r.EmpID ? r.SupervisorID : ''; }
/** Approved hours left for a person on a day (approved minus what's already logged), or null when no request is needed (an Admin logging). */
function otRoom_(e, date, user) {
  if (user && role_(emp_(user.empId)) === 'Admin') return null;
  var ok = otRows_().filter(function (r) { return r.EmpID === e.EmpID && r.Date === date && r.Status === 'Approved'; }).reduce(function (a, r) { return a + num_(r.Hours, 0); }, 0);
  var used = rows_('PayAdjustments').filter(function (p) { return p.EmpID === e.EmpID && p.From === date && p.Reversed !== 'Y' && TIMED_.indexOf(p.Type) >= 0; }).reduce(function (a, p) { return a + num_(p.Hours, 0); }, 0);
  return ok - used;
}
function hrOtPeople_() { var t = today_(); return people_().filter(function (p) { return !p._agency && isActive_(p, t) && p.PortalRole !== 'Disabled' && role_(p) !== 'Admin' && can_({ empId: p.EmpID, role: role_(p) }, 'attendance'); }); }
function otRequest_(req, user) {
  var me = emp_(user.empId), down = downline_(user.empId), hr = can_(user, 'attendance'), d = String(req.date || ''), t = today_();
  var ids = (Array.isArray(req.empIds) ? req.empIds : String(req.empIds || '').split(',')).map(function (x) { return String(x).trim(); }).filter(Boolean);
  if (!ids.length) fail_('Pick who needs to work.');
  if (ids.indexOf(user.empId) >= 0 && role_(me) !== 'Admin') fail_('You can’t ask for your own overtime. Your manager asks for it.');
  if (!isIso_(d)) fail_('Pick the date.');
  if (d < addDays_(t, -7)) fail_('That’s over a week ago. Talk to HR.');
  if (d > addDays_(t, 120)) fail_('Pick a date within the next four months.');
  var hrs = num_(req.hours, NaN); if (!(hrs > 0 && hrs <= 16)) fail_('Enter the hours each person works, e.g. 3 or 8.');
  var why = String(req.reason || '').trim().slice(0, 300); if (!why) fail_('Say why (for example: Saturday shipment from Manila).');
  var people = ids.map(function (id) { var e = emp_(id);
    if (!down[id] && !hr) fail_(name_(e) + ' isn’t on your team.');
    if (e._agency || noLogin_(e)) fail_(name_(e) + ' is a merchandiser; their agency handles overtime.');
    if (noOT_(e)) fail_(name_(e) + ' is in ' + (summary_(e, false) || {}).Department + ', which has no overtime scheme.');
    if (!isActive_(e, d)) fail_(name_(e) + ' isn’t employed on ' + ld_(d) + '.');
    if (otRows_().some(function (r) { return r.EmpID === id && r.Date === d && (r.Status === 'Pending' || r.Status === 'Approved'); })) fail_(name_(e) + ' already has overtime asked for on ' + ld_(d) + '. Cancel that one to change it.');
    return e; });
  var admin = role_(me) === 'Admin', appr = admin ? '' : otApprover_(user.empId), now = now_(), gid = 'OTG-' + d.replace(/-/g, '') + '-' + Utilities.getUuid().slice(0, 6);
  var st = admin || !appr ? (admin ? 'Approved' : 'Pending') : 'Pending'; // no manager on file: an Admin approves
  ensureCols_('OTRequests', SCHEMA.OTRequests);
  var rows = people.map(function (e, i) { return { OTID: gid + '-' + (i + 1), GroupID: gid, EmpID: e.EmpID, Date: d, Hours: hrs, Reason: why, RequestedBy: user.empId, RequestedAt: now,
    ApproverID: appr, Status: st, DecidedBy: st === 'Approved' ? user.empId : '', DecidedAt: st === 'Approved' ? now : '', DecisionNote: st === 'Approved' ? 'Approved by the Admin who asked' : '' }; });
  append_('OTRequests', rows);
  var who = people.map(name_).join(', '), what = ld_(d) + ', ' + num_(hrs, 0) + ' h each: ' + who + '<br>Why: ' + why;
  if (st === 'Pending') { var to = appr ? [emp_(appr)] : people_().filter(function (p) { return !p._agency && role_(p) === 'Admin' && isActive_(p, t); });
    to.forEach(function (p) { try { notify_(p, name_(me) + ' asked for overtime', name_(me) + ' asked for overtime on ' + what + '<br><br>Approve or reject it in People Hub → My team.'); } catch (x) { } }); }
  else hrOtPeople_().forEach(function (p) { try { notify_(p, 'Overtime approved: ' + ld_(d), 'Approved overtime on ' + what + '<br><br>After the day, log the hours they actually worked on the payroll attendance sheet (up to the approved hours).'); } catch (x) { } });
  MEMO = {}; return { ok: true, GroupID: gid, Status: st };
}
function otDecide_(req, user) {
  var rows = otRows_(), ids = Array.isArray(req.otIds) ? req.otIds : [req.otId], ok = req.decision === 'Approved', note = String(req.note || '').trim().slice(0, 300), now = now_(), admin = can_(user, 'setup') || role_(emp_(user.empId)) === 'Admin';
  if (['Approved', 'Rejected'].indexOf(req.decision) < 0) fail_('Approve or reject.');
  if (!ok && !note) fail_('Add a short note on why (the person who asked sees it).');
  var done = [];
  ids.forEach(function (id) { var r = rows.filter(function (x) { return x.OTID === id; })[0]; if (!r) fail_('That request is gone. Refresh the page.');
    if (r.Status !== 'Pending') fail_('Already ' + r.Status.toLowerCase() + '.');
    if (r.ApproverID ? r.ApproverID !== user.empId && !admin : !admin) fail_('Only ' + (r.ApproverID ? name_(emp_(r.ApproverID)) : 'an Admin') + ' decides this one.');
    if (r.RequestedBy === user.empId && !admin) fail_('You can’t approve your own request.');
    update_('OTRequests', r, { Status: req.decision, DecidedBy: user.empId, DecidedAt: now, DecisionNote: note }); done.push(r); });
  MEMO = {};
  if (done.length) { var d = done[0].Date, who = done.map(function (r) { return name_(emp_(r.EmpID)); }).join(', '), what = ld_(d) + ', ' + num_(done[0].Hours, 0) + ' h each: ' + who;
    try { notify_(emp_(done[0].RequestedBy), 'Overtime ' + (ok ? 'approved' : 'not approved') + ': ' + ld_(d), (ok ? 'Approved' : 'Not approved') + ' by ' + name_(emp_(user.empId)) + ': ' + what + (note ? '<br>Note: ' + note : '')); } catch (x) { }
    if (ok) hrOtPeople_().forEach(function (p) { try { notify_(p, 'Overtime approved: ' + ld_(d), 'Approved overtime on ' + what + '<br>Why: ' + done[0].Reason + '<br><br>After the day, log the hours they actually worked on the payroll attendance sheet (up to the approved hours).'); } catch (x) { } }); }
  return { ok: true, n: done.length };
}
function otCancel_(req, user) {
  var r = otRows_().filter(function (x) { return x.OTID === req.otId; })[0]; if (!r) fail_('That request is gone. Refresh the page.');
  if (r.RequestedBy !== user.empId && !can_(user, 'attendance')) fail_('Only the person who asked, or HR, can cancel it.');
  if (r.Status === 'Cancelled' || r.Status === 'Rejected') fail_('Already ' + r.Status.toLowerCase() + '.');
  if (rows_('PayAdjustments').some(function (p) { return p.EmpID === r.EmpID && p.From === r.Date && p.Reversed !== 'Y' && TIMED_.indexOf(p.Type) >= 0; })) fail_('Hours are already logged for that day. Remove them on the attendance sheet first.');
  update_('OTRequests', r, { Status: 'Cancelled', DecidedBy: user.empId, DecidedAt: now_(), DecisionNote: String(req.note || 'Cancelled').slice(0, 300) }); MEMO = {}; return { ok: true };
}
/** For My team and HR: what's waiting on me, what I asked for, and (HR) approved overtime with hours still to log. */
function otList_(req, user) {
  var t = today_(), me = user.empId, admin = role_(emp_(me)) === 'Admin', hr = can_(user, 'attendance');
  var nm = function (id) { try { return name_(emp_(id)); } catch (x) { return id; } };
  var logged = {}; rows_('PayAdjustments').forEach(function (p) { if (p.Reversed !== 'Y' && TIMED_.indexOf(p.Type) >= 0) logged[p.EmpID + '|' + p.From] = (logged[p.EmpID + '|' + p.From] || 0) + num_(p.Hours, 0); });
  var out = function (r) { var o = clean_(r); o.Name = nm(r.EmpID); o.By = nm(r.RequestedBy); o.Approver = r.ApproverID ? nm(r.ApproverID) : 'an Admin'; o.Logged = logged[r.EmpID + '|' + r.Date] || 0; return o; };
  var all = otRows_();
  var toDecide = all.filter(function (r) { return r.Status === 'Pending' && (r.ApproverID === me || (!r.ApproverID && admin)) && r.RequestedBy !== me; }).map(out);
  var mine = all.filter(function (r) { return r.RequestedBy === me && (r.Date >= addDays_(t, -30) || r.Status === 'Pending'); }).map(out).sort(function (a, b) { return a.Date < b.Date ? 1 : -1; });
  var toLog = hr ? all.filter(function (r) { return r.Status === 'Approved' && r.Date <= t && r.Date >= addDays_(t, -45) && (logged[r.EmpID + '|' + r.Date] || 0) < num_(r.Hours, 0) - 1e-9; }).map(out).sort(function (a, b) { return a.Date < b.Date ? -1 : 1; }) : [];
  var upcoming = hr ? all.filter(function (r) { return r.Status === 'Approved' && r.Date > t; }).map(out).sort(function (a, b) { return a.Date < b.Date ? -1 : 1; }) : [];
  var down = downline_(me);
  var team = Object.keys(down).length || hr ? people_().filter(function (p) { return (down[p.EmpID] || hr) && !p._agency && !noLogin_(p) && isActive_(p, t) && p.EmpID !== me && !noOT_(p); }).map(function (p) { var sm = summary_(p, false) || {}; return { EmpID: p.EmpID, Name: name_(p), Position: sm.Position || '', Department: sm.Department || '' }; }).sort(function (a, b) { return a.Name.localeCompare(b.Name); }) : [];
  return { toDecide: toDecide, mine: mine, toLog: toLog, upcoming: upcoming, team: team, approver: admin ? '' : (otApprover_(me) ? nm(otApprover_(me)) : 'an Admin'), admin: admin };
}
/* ----- Lead dashboard (My team). Their own team only: who's in today, what needs them, leave coming up, and attendance patterns over 90 days.
   No pay, IDs, addresses, 201 files or cases. ----- */
function leadDash_(req, user) {
  var t = today_(), d90 = addDays_(t, -90), d14 = addDays_(t, 14), down = downline_(user.empId);
  var team = people_().filter(function (e) { return down[e.EmpID] && isActive_(e, t); }); if (!team.length) return { none: true };
  var nm = {}, ids = {}; team.forEach(function (e) { nm[e.EmpID] = name_(e); ids[e.EmpID] = e; });
  var days = function (a, b) { return Math.round((Date.parse(String(b).slice(0, 10)) - Date.parse(String(a).slice(0, 10))) / 864e5); };
  var leave = rows_('LeaveRequests').filter(function (r) { return ids[r.EmpID]; }), types = leaveNames_();
  var lvName = function (r) { return r.LeaveCode === 'Leave' ? 'Leave' : types[r.LeaveCode] || r.LeaveCode; };
  var att = {}; rows_('Attendance').forEach(function (a) { if (ids[a.EmpID] && a.Date === t) att[a.EmpID] = a; });
  var onLeave = {}; leave.forEach(function (r) { if (r.Status === 'Approved' && r.StartDate <= t && r.EndDate >= t) onLeave[r.EmpID] = r; });
  // Today: office staff who time in (not exempt), on a workday. Before their office opens they're "not in yet", not missing.
  var today = { in: [], late: [], notIn: [], onLeave: [], off: [], out: [] }, P = {}, nowM = mins_(now_().slice(11, 16)), grace = SN_('GraceMinutes') || 0;
  team.forEach(function (e) { if (canPunch_(e) && !punchExempt_(e)) P[e.EmpID] = 1; });
  team.forEach(function (e) { var id = e.EmpID, a = att[id];
    if (onLeave[id]) return today.onLeave.push({ EmpID: id, Name: nm[id], What: lvName(onLeave[id]), Until: onLeave[id].EndDate });
    if (!P[id]) return;
    if (!workDates_(e, t, t).length) return today.off.push({ EmpID: id, Name: nm[id] });
    if (!a || !a.TimeIn) { var h = siteHours_(e, []); return today.notIn.push({ EmpID: id, Name: nm[id], Due: nowM > mins_(h.s) + grace, Starts: h.s }); }
    var o = { EmpID: id, Name: nm[id], TimeIn: a.TimeIn, TimeOut: a.TimeOut || '', Late: num_(a.LateMins, 0) };
    (o.Late > 0 ? today.late : today.in).push(o); });
  var punchers = Object.keys(P).length;
  // Needs you
  var needs = [], me = user.empId;
  // Leave to approve has its own card on the page (with approve buttons), so it isn't repeated here.
  rows_('Evaluations').forEach(function (v) { var e = ids[v.EmpID]; if (!e || !(v.Status === 'Open' || v.Status === 'Draft')) return; if (v.EvaluatorID ? v.EvaluatorID !== me : e.SupervisorID !== me) return;
    needs.push({ Kind: 'eval', Name: nm[v.EmpID], EmpID: v.EmpID, EvalID: v.EvalID, What: v.Type + ' evaluation' + (v.Status === 'Draft' ? ', in draft' : ', not started'), Days: isIso_(v.EvalDate) ? Math.max(0, days(v.EvalDate, t)) : '' }); });
  var probM = SN_('ProbationMonths');
  team.forEach(function (e) { if (e.SupervisorID !== me || !e.HireDate || e.RegularizationDate || !/probation/i.test(e.EmploymentStatus || '')) return; var end = addMonths_(e.HireDate, probM), left = days(t, end);
    if (left <= 45) needs.push({ Kind: 'probation', Name: nm[e.EmpID], EmpID: e.EmpID, What: (left < 0 ? 'Probation passed six months on ' : 'Probation ends ') + ld_(end) + '. Finish their probation evaluation so HR can decide.', Days: left }); });
  var plan = []; try { plan = rows_('TrainingPlan'); } catch (x) { } var cn = {}; try { rows_('Courses').forEach(function (c) { cn[c.CourseID] = c.Title; }); } catch (x) { }
  plan.forEach(function (p) { if (ids[p.EmpID] && isIso_(p.DueDate) && p.DueDate < t && !/complet|done|passed|waived/i.test(p.Status || '') && !p.CompletedDate)
    needs.push({ Kind: 'training', Name: nm[p.EmpID], EmpID: p.EmpID, What: (cn[p.CourseID] || 'A course') + ' was due ' + ld_(p.DueDate), Days: days(p.DueDate, t) }); });
  // Missed time in / out reports for the team
  var reports = prRows_().filter(function (r) { return ids[r.EmpID] && (r.Status === 'Open' || String(r.HandledAt).slice(0, 10) >= addDays_(t, -14)); })
    .map(function (r) { var o = clean_(r); o.Name = nm[r.EmpID]; o.By = r.ReportedBy === me ? 'You' : (function () { try { return name_(emp_(r.ReportedBy)); } catch (x) { return r.ReportedBy; } })(); return o; })
    .sort(function (a, b) { return (a.Status === 'Open' ? 0 : 1) - (b.Status === 'Open' ? 0 : 1) || (a.Date < b.Date ? 1 : -1); });
  // Memos not acknowledged
  var memos = [], acks = {}; try { memos = rows_('Memos').filter(function (m) { return m.MemoID && m.Kind === 'Memo'; }); rows_('MemoAcks').forEach(function (a) { acks[a.MemoID + '|' + a.EmpID] = 1; }); } catch (x) { }
  var unread = []; team.forEach(function (e) { if (noLogin_(e)) return; var n = memos.filter(function (m) { return memoFor_(m, e) && !acks[m.MemoID + '|' + e.EmpID] && String(m.PostedAt).slice(0, 10) >= (e.HireDate || ''); });
    if (n.length) unread.push({ EmpID: e.EmpID, Name: nm[e.EmpID], N: n.length, Titles: n.map(function (m) { return m.Title; }).slice(0, 3).join(', ') }); });
  // Coming up: leave in the next 14 days (approved and waiting)
  var coming = leave.filter(function (r) { return (r.Status === 'Approved' || r.Status === 'Pending') && r.EndDate >= t && r.StartDate <= d14; })
    .map(function (r) { return { EmpID: r.EmpID, Name: nm[r.EmpID], What: lvName(r), From: r.StartDate < t ? t : r.StartDate, To: r.EndDate, Status: r.Status, Days: num_(r.Days, 0) }; })
    .sort(function (a, b) { return a.From < b.From ? -1 : a.From > b.From ? 1 : String(a.Name).localeCompare(String(b.Name)); });
  // Watch (90 days): lates (cutoff sheet and time-in), absences, undertime, Sick Leave next to a day off
  var late = {}, absent = {}, under = {}, slNear = {};
  rows_('Absences').forEach(function (a) { if (!ids[a.EmpID] || a.Reversed === 'Y' || !isIso_(a.Date) || a.Date < d90 || a.Date > t) return; var k = a.EmpID + '|' + a.Date;
    if (a.Kind === 'Late') late[k] = 1; else if (a.Kind === 'Absent') absent[k] = 1; else if (a.Kind === 'Undertime') under[k] = 1; });
  rows_('Attendance').forEach(function (a) { if (!ids[a.EmpID] || !isIso_(a.Date) || a.Date < d90 || a.Date > t) return; var k = a.EmpID + '|' + a.Date;
    if (num_(a.LateMins, 0) > 0) late[k] = 1; if (num_(a.UndertimeMins, 0) > 0 && a.TimeOut) under[k] = 1; });
  leave.forEach(function (r) { if (r.Status !== 'Approved' || r.LeaveCode !== 'SL' || r.EndDate < d90) return; var e = ids[r.EmpID];
    workDates_(e, r.StartDate < d90 ? d90 : r.StartDate, r.EndDate > t ? t : r.EndDate).forEach(function (d) { var pv = addDays_(d, -1), nx = addDays_(d, 1); if (!workDates_(e, pv, pv).length || !workDates_(e, nx, nx).length) slNear[r.EmpID] = (slNear[r.EmpID] || 0) + 1; }); });
  var tally = function (m) { var c = {}; Object.keys(m).forEach(function (k) { var id = k.split('|')[0]; c[id] = (c[id] || 0) + 1; }); return Object.keys(c).map(function (id) { return { EmpID: id, Name: nm[id], N: c[id] }; }).sort(function (a, b) { return b.N - a.N || String(a.Name).localeCompare(String(b.Name)); }); };
  var watch = [{ Key: 'late', Title: 'Most lates', Unit: 'late', List: tally(late) }, { Key: 'absent', Title: 'Most absences', Unit: 'absence', List: tally(absent) }, { Key: 'under', Title: 'Most undertime', Unit: 'day', List: tally(under) },
    { Key: 'sl', Title: 'Sick Leave next to a day off', Unit: 'day', List: Object.keys(slNear).map(function (id) { return { EmpID: id, Name: nm[id], N: slNear[id] }; }).sort(function (a, b) { return b.N - a.N; }) }];
  return { today: today, punchers: punchers, needs: needs.sort(function (a, b) { return (+b.Days || 0) - (+a.Days || 0); }), reports: reports, unread: unread, coming: coming, watch: watch,
    office: team.filter(function (e) { return P[e.EmpID]; }).map(function (e) { return { EmpID: e.EmpID, Name: nm[e.EmpID] }; }).sort(function (a, b) { return String(a.Name).localeCompare(String(b.Name)); }) };
}
function saveSite_(req, user) {
  var name = String(req.site || '').trim(), lat = parseFloat(req.lat), lng = parseFloat(req.lng), r = num_(req.radius, 100);
  if (!name) fail_('Name the site.');
  if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) fail_('Latitude and longitude must be numbers (e.g. 7.0731, 125.6128).');
  if (r < 50) fail_('Use at least 50 m: phone GPS indoors drifts 20–50 m.');
  if (r > 1000) fail_('That’s over 1 km. Use a tighter radius.');
  var hs = req.start ? normTime_(req.start) : '', he = req.end ? normTime_(req.end) : '';
  if ((req.start && !hs) || (req.end && !he)) fail_('Office hours must be times like 08:00.');
  if (!hs !== !he) fail_('Enter both the start and the end of office hours, or leave both blank for company hours.');
  if (hs && mins_(he) <= mins_(hs)) fail_('Office hours have to end after they start.');
  ensureCols_('Sites', ['Site', 'Latitude', 'Longitude', 'RadiusM', 'Active', 'ShiftStart', 'ShiftEnd']);
  var old = rows_('Sites').filter(function (x) { return x.Site === (req.was || name); })[0], row = { Site: name, Latitude: r6_(lat), Longitude: r6_(lng), RadiusM: Math.round(r), Active: req.active === false || req.active === 'N' ? 'N' : 'Y', ShiftStart: hs, ShiftEnd: he };
  if (old) update_('Sites', old, row); else append_('Sites', [row]);
  return row;
}
function importAttendance_(req, user) {
  var input = req.rows;
  if (!Array.isArray(input) || !input.length) fail_('No rows to import.');
  if (input.length > 25000) fail_('Too many rows in one upload. Split the file.');
  var byId = {}; people_().forEach(function (p) { byId[p.EmpID.toUpperCase()] = p; });
  var existing = {}; rows_('Attendance').forEach(function (a) { existing[a.EmpID + '|' + a.Date] = a; });
  var grace = SN_('GraceMinutes'), rejected = [], clean = {};
  input.forEach(function (r, i) {
    var line = r._line || i + 2, e = byId[String(r.EmpID || '').trim().toUpperCase()];
    if (!e) return rejected.push({ line: line, reason: 'Unknown EmpID “' + (r.EmpID || '') + '”' });
    var date = normDate_(r.Date);
    if (!date) return rejected.push({ line: line, reason: 'Unreadable date “' + (r.Date || '') + '”' });
    var tin = normTime_(r.TimeIn), tout = normTime_(r.TimeOut);
    if (r.TimeIn && !tin) return rejected.push({ line: line, reason: 'Unreadable time-in “' + r.TimeIn + '”' });
    if (r.TimeOut && !tout) return rejected.push({ line: line, reason: 'Unreadable time-out “' + r.TimeOut + '”' });
    if (tin && tout && tout === tin) tout = '';
    var ss = normTime_(e.ShiftStart || S_('ShiftStart')), se = normTime_(e.ShiftEnd || S_('ShiftEnd'));
    if (!ss || !se) fail_('Shift times for ' + e.EmpID + ' are not valid HH:MM.');
    var late = tin ? Math.max(0, mins_(tin) - mins_(ss)) : '';
    if (late !== '' && late <= grace) late = 0;
    var ut = tout ? Math.max(0, mins_(se) - mins_(tout)) : '';
    var key = e.EmpID + '|' + date, old = existing[key] || {};
    var ot = (r.OTHours === '' || r.OTHours === undefined || r.OTHours === null) ? (old.OTHours === undefined ? '' : old.OTHours) : num_(r.OTHours, '');
    var remarks = String(r.Remarks || '').trim() || (tin && !tout ? 'No time-out' : '') || old.Remarks || '';
    clean[key] = { EmpID: e.EmpID, Date: date, TimeIn: tin, TimeOut: tout, LateMins: late, UndertimeMins: ut,
      OTHours: ot, Remarks: remarks, Source: String(req.source || 'Upload').slice(0, 60) + ' · ' + user.empId };
  });
  var keys = {}; Object.keys(clean).forEach(function (k) { keys[k] = 1; });
  if (Object.keys(keys).length) rewrite_('Attendance', function (a) { return !keys[a.EmpID + '|' + a.Date]; }, Object.keys(clean).map(function (k) { return clean[k]; }));
  return { imported: Object.keys(keys).length, rejected: rejected };
}

// ===========================================================================
// PAYROLL
// ===========================================================================

function monthlyBase_(c) { var r = num_(c.BasicRate, 0); return c.PayType === 'Daily' ? r * SN_('DaysPerYear') / 12 : r; }
function dailyRate_(c) { var r = num_(c.BasicRate, 0); return c.PayType === 'Daily' ? r : r * 12 / SN_('DaysPerYear'); }

function sssMsc_(comp) {
  var min = SN_('SSS_MSC_Min'), max = SN_('SSS_MSC_Max'), step = SN_('SSS_MSC_Step');
  return Math.min(max, Math.max(min, Math.floor((comp + step / 2) / step) * step));
}

function statutory_(monthly) {
  var msc = sssMsc_(monthly);
  var ph = Math.min(SN_('PhilHealth_Ceiling'), Math.max(SN_('PhilHealth_Floor'), monthly)) * SN_('PhilHealth_Rate');
  var fund = Math.min(monthly, SN_('PagIBIG_MaxFundSalary'));
  return {
    SSS_EE: msc * SN_('SSS_EE_Rate'), SSS_ER: msc * SN_('SSS_ER_Rate'),
    SSS_EC: msc < SN_('SSS_EC_Threshold') ? SN_('SSS_EC_Low') : SN_('SSS_EC_High'),
    PhilHealth_EE: ph / 2, PhilHealth_ER: ph / 2,
    PagIBIG_EE: fund * (monthly <= SN_('PagIBIG_LowThreshold') ? SN_('PagIBIG_EE_LowRate') : SN_('PagIBIG_EE_Rate')),
    PagIBIG_ER: fund * SN_('PagIBIG_ER_Rate')
  };
}

function wtax_(taxable, freq) {
  var rows = rows_('TaxTable').filter(function (r) { return r.Frequency === freq; })
    .map(function (r) { return { over: num_(r.Over, 0), base: num_(r.BaseTax, 0), rate: num_(r.Rate, 0) }; })
    .sort(function (a, b) { return a.over - b.over; });
  if (!rows.length) fail_('TaxTable has no ' + freq + ' rows. Run setup.');
  var b = rows[0];
  rows.forEach(function (r) { if (taxable > r.over) b = r; });
  return Math.max(0, r2_(b.base + b.rate * (taxable - b.over)));
}

function useAtt_() { return yes_(S_('UseAttendance')); }

function payrollCtx_(start, end) {
  var att = {};
  attRows_(start, end).forEach(function (a) {
    (att[a.EmpID] = att[a.EmpID] || {})[a.Date] = a;
  });
  // An entry belongs to the cutoff holding its date (From), once. Reversed entries don't count.
  var adj = groupBy_(rows_('PayAdjustments').filter(function (p) { return p.EmpID && isIso_(p.From) && p.From >= start && p.From <= end && p.Reversed !== 'Y'; }), 'EmpID');
  var runs = {};
  rows_('PayrollRuns').forEach(function (r) { if (r.Status === 'Final' && r.Type !== '13th Month') runs[r.RunID] = r; });
  var finals = groupBy_(rows_('Payslips').filter(function (p) { return runs[p.RunID]; }).map(function (p) {
    var cu = 0; if (String(p.Lines || '').indexOf('"cu"') >= 0) try { JSON.parse(p.Lines).forEach(function (l) { if (l.cu) cu += l.comp === 'basic' ? num_(l.camt, 0) : l.comp === 'absence' || l.comp === 'tardy' ? -num_(l.camt, 0) : 0; }); } catch (x) { }
    return { EmpID: p.EmpID, PeriodStart: runs[p.RunID].PeriodStart, PeriodEnd: runs[p.RunID].PeriodEnd,
      basic: num_(p.BasicPay, 0) - num_(p.AbsenceDeduction, 0) - num_(p.TardinessDeduction, 0) + cu };
  }), 'EmpID');
  return { att: att, adj: adj, finals: finals, hol: allHolidays_(), matPaid: matPaid_() };
}
/** Maternity pay already in a finalized regular run: request ID → run ID. */
function matPaid_() {
  var fin = {}, out = {}; rows_('PayrollRuns').forEach(function (r) { if (r.Status === 'Final' && r.Type === 'Regular') fin[r.RunID] = 1; });
  rows_('Payslips').forEach(function (p) { if (!fin[p.RunID] || String(p.Lines || '').indexOf('"mat"') < 0) return;
    try { JSON.parse(p.Lines).forEach(function (l) { if (l.mat) out[l.mat] = p.RunID; }); } catch (x) { } });
  return out;
}
/* Maternity Leave pay (RA 11210, DOLE Advisory 01-2019, BIR RMC 105-2019). Her salary stops for the leave days. Instead, in one payroll
   (the first after she files, within the 30 days the law gives) she gets: the SSS maternity benefit, advanced by the company (SSS
   reimburses it), and the salary differential = full pay for the leave − SSS benefit − her own SSS/PhilHealth/Pag-IBIG share for the
   leave. Full pay = (monthly basic + allowance) × leave days ÷ 30; daily rates use DaysPerYear ÷ 12. Both are tax-exempt.
   Contributions keep going every cutoff of the leave; her share for those days is already netted out of the differential. */
function matCuts_(r) { // each cutoff the leave touches: the share of its calendar days, and how much of a month's contributions it takes
  var by = {}, second = /^second/i.test(S_('ContributionTiming'));
  dayList_(r.StartDate, r.EndDate || r.StartDate).forEach(function (d) { var h = +d.slice(8, 10) <= 15 ? 1 : 2, k = d.slice(0, 7) + '-' + h; (by[k] = by[k] || { n: 0, h: h, ym: d.slice(0, 7) }).n++; });
  return Object.keys(by).map(function (k) { var x = by[k], y = +x.ym.slice(0, 4), m = +x.ym.slice(5, 7), len = x.h === 1 ? 15 : dayList_(x.ym + '-16', monthEnd_(y, m)).length;
    return { frac: x.n / len, factor: second ? (x.h === 2 ? 1 : 0) : 0.5 }; });
}
function matCalc_(r, sssOverride) {
  var e = emp_(r.EmpID), c = compAsOf_(e, r.StartDate) || compAsOf_(e, today_());
  var days = dayList_(r.StartDate, r.EndDate || r.StartDate).length, o = { ReqID: r.ReqID, EmpID: r.EmpID, Name: name_(e), Start: r.StartDate, End: r.EndDate || r.StartDate, Days: days,
    Filed: String(r.FiledAt || r.StartDate).slice(0, 10), Exempt: yes_(S_('MatDiffExempt')) };
  o.AdvanceBy = addDays_(o.Filed, 30);
  if (!c || !(num_(c.BasicRate, 0) > 0)) { o.problem = 'No pay rate on file for ' + o.Name + '.'; return o; }
  var monthly = monthlyBase_(c), alw = num_(c.Allowance, 0), alwM = c.PayType === 'Daily' ? alw * SN_('DaysPerYear') / 12 : alw;
  var st = statutory_(monthly), eeM = st.SSS_EE + st.PhilHealth_EE + st.PagIBIG_EE;
  o.Monthly = r2_(monthly + alwM); o.FullPay = r2_((monthly + alwM) * days / 30);
  o.Premiums = r2_(matCuts_(r).reduce(function (a, k) { return a + eeM * k.factor * k.frac; }, 0));
  var sss = sssOverride !== undefined && sssOverride !== '' && sssOverride !== null ? num_(sssOverride, null) : num_(r.SSSBenefit, null);
  o.SSS = sss;
  if (sss === null) return o;
  var gap = o.FullPay - sss;
  o.Differential = o.Exempt ? 0 : r2_(Math.max(0, gap - o.Premiums));
  o.PremiumDeduction = r2_(o.Premiums - (o.Exempt ? 0 : Math.min(o.Premiums, Math.max(0, gap))));
  o.Net = r2_(sss + o.Differential - o.PremiumDeduction);
  return o;
}
function matCalc0_(req, user) {
  var r = rows_('LeaveRequests').filter(function (x) { return x.ReqID === req.reqId && x.LeaveCode === 'MAT'; })[0];
  if (!r) fail_('Maternity Leave request not found.');
  return matCalc_(r, req.sss);
}
function saveMatPay_(req, user) {
  var r = rows_('LeaveRequests').filter(function (x) { return x.ReqID === req.reqId && x.LeaveCode === 'MAT'; })[0];
  if (!r) fail_('Maternity Leave request not found.');
  var v = num_(req.sss, NaN); if (isNaN(v) || v < 0) fail_('Enter the SSS maternity benefit amount.');
  var paid = matPaid_()[r.ReqID];
  if (paid) fail_('Already paid in payroll ' + paid + '. An Admin has to reopen that run to change it.');
  ensureCols_('LeaveRequests', ['SSSBenefit']); r = rows_('LeaveRequests').filter(function (x) { return x.ReqID === req.reqId; })[0];
  update_('LeaveRequests', r, { SSSBenefit: r2_(v) });
  return matCalc_(rows_('LeaveRequests').filter(function (x) { return x.ReqID === req.reqId; })[0]);
}
/** Maternity Leave that touches a run: leave days inside its cutoff, or a lump sum paid in it. */
function runMaternity_(run, slips) {
  if (run.Type === '13th Month') return [];
  var inRun = {}; slips.forEach(function (s) { (s.Lines || []).forEach(function (l) { if (l.mat) inRun[l.mat] = 1; }); });
  var paid = matPaid_(), here = {}; slips.forEach(function (s) { here[s.EmpID] = 1; });
  return rows_('LeaveRequests').filter(function (r) { return r.LeaveCode === 'MAT' && r.Status === 'Approved' && here[r.EmpID] &&
    (inRun[r.ReqID] || (r.StartDate <= run.PeriodEnd && (r.EndDate || r.StartDate) >= run.PeriodStart) // leave days in this cutoff
      || (!paid[r.ReqID] && minS_(String(r.FiledAt || r.StartDate).slice(0, 10), r.StartDate) <= run.PeriodEnd)); }).map(function (r) { // or the lump sum is due here
    var o = matCalc_(r); o.PaidHere = !!inRun[r.ReqID]; o.PaidIn = paid[r.ReqID] && paid[r.ReqID] !== run.RunID ? paid[r.ReqID] : ''; return o; });
}

function slipRegular_(e, start, end, ctx) {
  var c = compAsOf_(e, end);
  if (!c) return { skip: 'No History row effective on or before ' + ld_(end) };
  var rate = num_(c.BasicRate, NaN);
  if (isNaN(rate) || rate <= 0) return { skip: 'BasicRate is blank or invalid in History' };
  var W = [], daily = dailyRate_(c), hourly = daily / SN_('HoursPerDay'), perMin = hourly / 60;
  var ws = maxS_(start, e.HireDate), we = minS_(end, e.SeparationDate || end);
  var full = ws === start && we === end;
  var useA = useAtt_(), wd = workdays_(e), hol = allHolidays_(e), att = useA ? (ctx.att[e.EmpID] || {}) : {}, lv = leaveDates_(e, ws, we);
  var hasAtt = useA && Object.keys(att).some(function (d) { return d >= ws && d <= we; });
  var logAbs = 0, logMins = 0; // logged by HR or the supervisor: deducted as entered
  var logLate = 0, otDays = otDays_();
  // Overtime from the attendance log only counts the approved hours for that day (less what HR already logged as extra pay).
  var otOk = {}, otUsed = {}, otCut = 0; otRows_().forEach(function (r) { if (r.EmpID === e.EmpID && r.Status === 'Approved') otOk[r.Date] = (otOk[r.Date] || 0) + num_(r.Hours, 0); });
  rows_('PayAdjustments').forEach(function (p) { if (p.EmpID === e.EmpID && p.Reversed !== 'Y' && TIMED_.indexOf(p.Type) >= 0) otUsed[p.From] = (otUsed[p.From] || 0) + num_(p.Hours, 0); });
  var otCap_ = function (d, h) { if (!(h > 0)) return 0; var room = Math.max(0, (otOk[d] || 0) - (otUsed[d] || 0)), use = Math.min(h, room); otCut += h - use; return use; };
  absRows_().forEach(function (x) { if (x.EmpID === e.EmpID && x.Date >= ws && x.Date <= we) { if (x.Kind === 'Absent' && lv[x.Date] && lv[x.Date].frac >= 1) return; // full-day leave approved for that day replaces the absence (paid or unpaid, the leave decides)
    if (x.Kind === 'Undertime') logMins += num_(x.Minutes, 0); else if (x.Kind === 'Late') logLate += num_(x.Minutes, 0); else logAbs++; } });
  var k = { sched: 0, schedFull: 0, worked: 0, paidLeave: 0, unpaid: 0, absent: 0, regWorked: 0, regOff: 0, specWorked: 0, restWorked: 0, late: 0, ut: 0, ot: 0 };
  dayList_(start, end).forEach(function (d) { if (wd[dow_(d)]) k.schedFull++; });
  // Maternity Leave days: no salary (she's paid through the SSS benefit and the differential instead).
  var matR = rows_('LeaveRequests').filter(function (r) { return r.EmpID === e.EmpID && r.Status === 'Approved' && r.LeaveCode === 'MAT' && isIso_(r.StartDate); }), mat = {}, matCal = 0;
  matR.forEach(function (r) { if (r.StartDate > we || (r.EndDate || r.StartDate) < ws) return; dayList_(maxS_(r.StartDate, ws), minS_(r.EndDate || r.StartDate, we)).forEach(function (d) { if (!mat[d]) { mat[d] = 1; matCal++; } });
    W.push('Maternity Leave ' + ld_(maxS_(r.StartDate, start)) + ' to ' + ld_(minS_(r.EndDate || r.StartDate, end)) + ': no salary for these days; paid through the SSS benefit and the salary differential'); });
  var cutCal = dayList_(start, end).length, matFrac = matCal / cutCal;
  dayList_(ws, we).forEach(function (d) {
    if (mat[d]) return;
    var a = att[d], h = hol[d], l = lv[d];
    // No attendance: assume they worked every scheduled, non-holiday day they weren't on full-day leave.
    var present = useA ? !!(a && a.TimeIn) : (!!wd[dow_(d)] && (!h || !h.Observed) && !(l && l.frac >= 1));
    if (a) k.ot += otCap_(d, num_(a.OTHours, 0));
    // A day the company is closed counts like a day off.
    if (!wd[dow_(d)] || (h && h.Observed && h.Type === 'Closed')) { if (present) { if (otDays[dow_(d)] && !h && a && a.TimeIn && a.TimeOut) k.ot += otCap_(d, Math.max(0, mins_(a.TimeOut) - mins_(a.TimeIn)) / 60); else k.restWorked++; } return; }
    k.sched++;
    if (h) { if (present) h.Type === 'Regular' ? k.regWorked++ : k.specWorked++; else if (h.Type === 'Regular') k.regOff++; return; }
    if (present) {
      k.worked += l && l.frac < 1 ? 1 - l.frac : 1; // half-day leave = half a day worked
      if (!l) { if (a) { k.late += num_(a.LateMins, 0); k.ut += num_(a.UndertimeMins, 0); } }
      else if (l.frac < 1) { if (l.paid) k.paidLeave += l.frac; else k.unpaid += l.frac; }
    } else if (l) {
      if (l.paid) k.paidLeave += l.frac; else k.unpaid += l.frac;
      if (l.frac < 1 && hasAtt) k.absent += 1 - l.frac;
    } else if (hasAtt) k.absent++;
  });
  if (k.restWorked) W.push(k.restWorked + ' day(s) off worked, paid at 130%');
  if (otCut > 0.01) W.push(num_(r2_(otCut), 0) + ' overtime hour(s) on the attendance log weren’t approved, so they aren’t paid');

  var RP = SN_('RegularHolidayPremium'), SP = SN_('SpecialHolidayPremium'), RDP = SN_('RestDayPremium');
  var basic, absence = 0, holidayPay;
  if (c.PayType === 'Daily') {
    basic = (k.worked + k.paidLeave) * daily;
    absence = logAbs * daily;
    holidayPay = k.regOff * daily + k.regWorked * daily * (1 + RP) + k.specWorked * daily * (1 + SP);
    if (useA && !hasAtt) W.push('No attendance in period: daily pay is zero');
  } else {
    basic = full ? rate / 2 * (1 - matFrac) : daily * k.sched;
    absence = (hasAtt ? k.absent : 0) * daily + k.unpaid * daily + logAbs * daily;
    holidayPay = k.regWorked * daily * RP + k.specWorked * daily * SP;
    if (useA && !hasAtt) W.push('No attendance in period: no absence or tardiness deductions applied');
    if (!full) W.push('Partial period (' + ws + ' to ' + we + '): basic prorated by scheduled days');
  }
  var tardy = (hasAtt ? (k.late + k.ut) * perMin : 0) + (logMins + logLate) * perMin;
  var otPay = k.ot * hourly * SN_('OTMultiplier');
  var restPay = k.restWorked * daily * (1 + RDP);
  var alw = num_(c.Allowance, 0);
  var allowance = c.PayType === 'Daily' ? alw * (k.worked + k.regWorked + k.specWorked + k.restWorked)
    : alw / 2 * (full ? 1 - matFrac : (k.schedFull ? k.sched / k.schedFull : 0));

  // Leave still waiting for a decision is paid as a worked day: say so before anyone finalizes.
  rows_('LeaveRequests').filter(function (r) { return r.EmpID === e.EmpID && r.Status === 'Pending' && r.StartDate <= we && (r.EndDate || r.StartDate) >= ws; })
    .forEach(function (r) { W.push('Pending leave ' + ld_(r.StartDate) + ((r.EndDate || r.StartDate) !== r.StartDate ? ' to ' + ld_(r.EndDate) : '') + ' (' + r.LeaveCode + ') is paid as worked until it’s decided'); });
  var lines = [], earnT = 0, earnN = 0, ded = 0;
  // Loans and cash advances: the set amount each cutoff until the balance is paid.
  if (!ctx.settle) loanDue_(e.EmpID, end).forEach(function (L) {
    lines.push({ kind: 'Deduction', taxable: false, description: L.label + ' · ' + (L.left > 0 ? '₱' + L.left.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' left after this' : 'paid off with this'), amount: L.amt, loan: L.LoanID, loanKind: L.Kind });
    ded += L.amt;
  });
  (ctx.adj[e.EmpID] || []).forEach(function (p) {
    var amt = num_(p.Amount, NaN);
    if (isNaN(amt)) { W.push('Ignored PayAdjustment with blank/invalid Amount: ' + (p.Description || '')); return; }
    var kind = /^ded/i.test(p.Kind) ? 'Deduction' : 'Earning', taxable = kind === 'Earning' && yes_(p.Taxable);
    lines.push({ kind: kind, taxable: taxable, description: p.Description || kind, amount: r2_(amt), src: 'adj' });
    if (kind === 'Deduction') ded += amt; else if (taxable) earnT += amt; else earnN += amt;
  });
  if (ctx.settle) return { skip: '', comps: { basic: r2_(basic), absence: r2_(absence), tardy: r2_(tardy), ot: r2_(otPay), holiday: r2_(holidayPay), rest: r2_(restPay), allowance: r2_(allowance),
    adjT: r2_(earnT), adjN: r2_(earnN), adjD: r2_(ded) } };
  // Catch-ups: anything that changed in an earlier, finalized cutoff since it was paid (late entries, reversals, leave, holidays, back pay).
  var cuTaxDed = 0, settled = {};
  if (ctx.catchUp) { var cu = catchUps_(e, start); settled = cu.settled;
    cu.lines.forEach(function (l) { lines.push(l); if (l.kind === 'Deduction') { ded += l.amount; if (l.taxable) cuTaxDed += l.amount; } else if (l.taxable) earnT += l.amount; else earnN += l.amount; });
  }
  // Pay that would have gone negative last time is taken back first.
  var owe = ctx.catchUp ? r2_(payPrior_().carry[e.EmpID] || 0) : 0;
  if (owe > 0) { lines.push({ kind: 'Deduction', taxable: false, description: 'Carried over from an earlier payroll (that pay would have been negative)', amount: owe, carryBack: 1 }); ded += owe; }
  // Maternity pay: once, in the first payroll after she files (the law gives the company 30 days to advance it).
  matR.forEach(function (r) {
    if (ctx.matPaid && ctx.matPaid[r.ReqID]) return;
    if (minS_(String(r.FiledAt || r.StartDate).slice(0, 10), r.StartDate) > end) return;
    var m = matCalc_(r);
    if (m.problem) { W.push('Maternity pay: ' + m.problem); return; }
    if (m.SSS === null) { W.push('Maternity pay: enter ' + m.Name + '’s SSS maternity benefit (on this run, Maternity Leave). The company advances it by ' + ld_(m.AdvanceBy) + '.'); return; }
    lines.push({ kind: 'Earning', taxable: false, description: 'SSS maternity benefit, advanced by the company (' + m.Days + ' days)', amount: r2_(m.SSS), mat: r.ReqID }); earnN += m.SSS;
    if (m.Differential > 0) { lines.push({ kind: 'Earning', taxable: false, description: 'Maternity salary differential (RA 11210)', amount: m.Differential, mat: r.ReqID }); earnN += m.Differential; }
    if (m.PremiumDeduction > 0) { lines.push({ kind: 'Deduction', taxable: false, description: 'Your SSS, PhilHealth and Pag-IBIG share for the maternity leave', amount: m.PremiumDeduction, mat: r.ReqID }); ded += m.PremiumDeduction; }
  });

  var cutoff = +end.slice(8, 10) <= 15 ? 1 : 2;
  var factor = /^second/i.test(S_('ContributionTiming')) ? (cutoff === 2 ? 1 : 0) : 0.5;
  var gross = basic - absence - tardy + otPay + holidayPay + restPay + allowance + earnT + earnN;
  var st = statutory_(monthlyBase_(c));
  Object.keys(st).forEach(function (x) { st[x] = r2_(st[x] * factor); });
  if (gross <= 0 && !matCal) { Object.keys(st).forEach(function (x) { st[x] = 0; }); W.push('No pay this period: contributions not deducted'); }
  var eeTotal = st.SSS_EE + st.PhilHealth_EE + st.PagIBIG_EE;
  // Contributions continue through Maternity Leave; her share for the leave days was already taken out of the maternity pay.
  var cover = matCal ? r2_(eeTotal * matFrac) : 0;
  if (cover > 0) { lines.push({ kind: 'Earning', taxable: false, description: 'Contributions during maternity leave (your share is settled in the maternity pay)', amount: cover, cover: 1 }); earnN += cover; gross += cover; }
  var taxable = Math.max(0, basic - absence - tardy + otPay + holidayPay + restPay + earnT - cuTaxDed - (eeTotal - cover));
  var tax = wtax_(taxable, 'SemiMonthly');
  var net = gross - eeTotal - tax - ded;
  if (net < -0.004) {
    if (ctx.catchUp) { var cv = r2_(-net); lines.push({ kind: 'Earning', taxable: false, description: 'Carried to the next payroll (this pay would be negative)', amount: cv, carry: 1 }); earnN += cv; gross += cv; net = 0;
      W.push('Pay would be negative: ₱' + cv.toFixed(2) + ' carried to the next payroll'); }
    else W.push('Net pay is negative: check deductions');
  }

  return {
    EmpID: e.EmpID, Name: name_(e), Position: c.Position, Department: c.Department, PayType: c.PayType || 'Monthly',
    Rate: rate, DailyRate: r2_(daily), DaysWorked: k.worked + k.regWorked + k.specWorked + k.restWorked, PaidLeaveDays: k.paidLeave,
    AbsentDays: (hasAtt ? k.absent + k.unpaid : k.unpaid) + logAbs, LateMins: k.late + logLate, UndertimeMins: k.ut + logMins, OTHours: k.ot,
    BasicPay: r2_(basic), AbsenceDeduction: r2_(absence), TardinessDeduction: r2_(tardy), OvertimePay: r2_(otPay),
    HolidayPay: r2_(holidayPay), RestDayPay: r2_(restPay), Allowance: r2_(allowance), OtherEarnings: r2_(earnT + earnN),
    GrossPay: r2_(gross), SSS_EE: st.SSS_EE, PhilHealth_EE: st.PhilHealth_EE, PagIBIG_EE: st.PagIBIG_EE,
    TaxableIncome: r2_(taxable), WithholdingTax: tax, OtherDeductions: r2_(ded), NetPay: r2_(net),
    SSS_ER: st.SSS_ER, SSS_EC: st.SSS_EC, PhilHealth_ER: st.PhilHealth_ER, PagIBIG_ER: st.PagIBIG_ER,
    Lines: lines, Warnings: W, Basis: payBasis_(e, start, end), Settled: Object.keys(settled).length ? JSON.stringify(settled) : ''
  };
}
/* ----- Catch-ups. Each finalized regular run is "what we paid". When anything behind an earlier cutoff changes afterwards (an
   absence or overtime logged late, an entry reversed, leave decided or changed, a holiday added, a backdated raise), the next run
   recomputes that cutoff with its own pay rules and pays or deducts the difference, per part of pay, as catch-up lines. Every
   catch-up records which cutoff it settles, so the same change is never paid twice. Entries a finalized run covered are stamped
   (PaidRun) and locked; to undo one, reverse it. ----- */
var PAY_COMPS_ = { basic: [1, 1, 'Basic pay'], absence: [-1, 1, 'Absences'], tardy: [-1, 1, 'Lates and undertime'], ot: [1, 1, 'Overtime'], holiday: [1, 1, 'Holiday pay'],
  rest: [1, 1, 'Day-off work'], allowance: [1, 0, 'Allowance'], adjT: [1, 1, 'Extra pay'], adjN: [1, 0, 'Extra pay (tax-exempt)'], adjD: [-1, 0, 'Deductions'] };
function hash_(str) { var h = 5381, g = 52711; for (var i = 0; i < str.length; i++) { var c = str.charCodeAt(i); h = ((h << 5) + h + c) | 0; g = ((g << 5) + g + c) | 0; } return (h >>> 0).toString(36) + (g >>> 0).toString(36) + str.length.toString(36); }
function payInputs_() {
  return memo_('payIn', function () {
    return { abs: groupBy_(rows_('Absences').filter(function (a) { return a.AbsID && isIso_(a.Date); }), 'EmpID'),
      adj: groupBy_(rows_('PayAdjustments').filter(function (p) { return p.EmpID && isIso_(p.From); }), 'EmpID'),
      lv: groupBy_(rows_('LeaveRequests').filter(function (r) { return r.EmpID && isIso_(r.StartDate); }), 'EmpID'),
      att: useAtt_() ? groupBy_(rows_('Attendance').filter(function (a) { return a.EmpID && isIso_(a.Date); }), 'EmpID') : {} };
  });
}
/** A fingerprint of everything behind one person's pay for a period. */
function payBasis_(e, s, en) {
  var I = payInputs_(), H = allHolidays_(e), out = [];
  (I.abs[e.EmpID] || []).forEach(function (a) { if (a.Date >= s && a.Date <= en) out.push('A' + a.AbsID + a.Date + a.Kind + a.Minutes + (a.Reversed === 'Y' ? 'R' : '')); });
  (I.adj[e.EmpID] || []).forEach(function (p) { if (p.From >= s && p.From <= en) out.push('J' + p.From + p.Kind + p.Taxable + p.Amount + p.Type + p.Hours + p.Description + (p.Reversed === 'Y' ? 'R' : '')); });
  (I.lv[e.EmpID] || []).forEach(function (r) { if (r.StartDate <= en && (r.EndDate || r.StartDate) >= s) out.push('L' + r.ReqID + r.Status + r.LeaveCode + r.StartDate + r.EndDate + r.HalfDay + r.HalfDayPart + r.Days + r.StartTime + r.EndTime); });
  (I.att[e.EmpID] || []).forEach(function (a) { if (a.Date >= s && a.Date <= en) out.push('T' + a.Date + a.TimeIn + a.TimeOut + a.LateMins + a.UndertimeMins + a.OTHours); });
  dayList_(s, en).forEach(function (d) { var h = H[d]; if (h) out.push('H' + d + h.Type + (h.Observed ? 1 : 0)); });
  var c = compAsOf_(e, en); out.push('C' + (c ? [c.EffectiveDate, c.BasicRate, c.Allowance, c.PayType].join('|') : '') + '|' + e.HireDate + '|' + (e.SeparationDate || ''));
  return hash_(out.sort().join(';'));
}
/** Finalized regular runs: what each slip paid, the catch-ups later runs took for it, and pay carried forward. */
function payPrior_() {
  return memo_('payPrior', function () {
    var runs = {}, list = [], slip = {}, cu = {}, settled = {}, carry = {};
    rows_('PayrollRuns').forEach(function (r) { if (r.Status === 'Final' && r.Type === 'Regular') { runs[r.RunID] = r; list.push(r); } });
    rows_('Payslips').forEach(function (p) {
      var R = runs[p.RunID]; if (!R) return; var s = unpackSlip_(p); slip[p.RunID + '|' + p.EmpID] = s;
      var st = {}; try { st = p.Settled ? JSON.parse(p.Settled) : {}; } catch (x) { }
      Object.keys(st).forEach(function (pid) { var k = pid + '|' + p.EmpID; if (!settled[k] || R.PeriodEnd > settled[k].at) settled[k] = { basis: st[pid], at: R.PeriodEnd, by: R.RunID }; });
      s.Lines.forEach(function (l) {
        if (l.cu) { var k = l.cu + '|' + p.EmpID; (cu[k] = cu[k] || {})[l.comp] = (cu[k][l.comp] || 0) + num_(l.camt, 0); }
        if (l.carry) carry[p.EmpID] = (carry[p.EmpID] || 0) + num_(l.amount, 0);
        if (l.carryBack) carry[p.EmpID] = (carry[p.EmpID] || 0) - num_(l.amount, 0);
      });
    });
    list.sort(function (a, b) { return a.PeriodEnd < b.PeriodEnd ? -1 : 1; });
    return { runs: runs, list: list, slip: slip, cu: cu, settled: settled, carry: carry };
  });
}
/** What a slip paid, part by part. */
function slipComps_(s) {
  var o = { basic: num_(s.BasicPay, 0), absence: num_(s.AbsenceDeduction, 0), tardy: num_(s.TardinessDeduction, 0), ot: num_(s.OvertimePay, 0), holiday: num_(s.HolidayPay, 0),
    rest: num_(s.RestDayPay, 0), allowance: num_(s.Allowance, 0), adjT: 0, adjN: 0, adjD: 0 };
  (s.Lines || []).forEach(function (l) { if (l.loan || l.mat || l.cu || l.carry || l.carryBack || l.cover) return; var a = num_(l.amount, 0);
    if (l.kind === 'Deduction') o.adjD += a; else if (l.taxable) o.adjT += a; else o.adjN += a; });
  return o;
}
/** Recompute an earlier cutoff for one person, with that cutoff's pay rules. */
function settleSlip_(e, r) {
  var ctx = memo_('settle:' + r.RunID, function () { var c = payrollCtx_(r.PeriodStart, r.PeriodEnd); c.settle = true; return c; }), keep = RULES_, out;
  try { RULES_ = r.Rules ? JSON.parse(r.Rules) : null; } catch (x) { RULES_ = null; }
  try { out = slipRegular_(e, r.PeriodStart, r.PeriodEnd, ctx); } finally { RULES_ = keep; }
  return out && out.comps ? out.comps : null;
}
function cutLbl_(a, b) { var M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], m1 = +a.slice(5, 7) - 1, m2 = +b.slice(5, 7) - 1;
  return M[m1] + ' ' + (+a.slice(8)) + '–' + (m1 === m2 ? '' : M[m2] + ' ') + (+b.slice(8)) + (a.slice(0, 4) !== b.slice(0, 4) ? ', ' + b.slice(0, 4) : ''); }
function sd_(d) { var M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']; return M[+d.slice(5, 7) - 1] + ' ' + (+d.slice(8)); }
/** Why a cutoff changed, in words, for the payslip line. */
function cuWhy_(e, r, comp) {
  var I = payInputs_(), s = r.PeriodStart, en = r.PeriodEnd, fin = String(r.FinalizedAt || '').slice(0, 16), out = [];
  if (comp === 'absence' || comp === 'tardy') {
    (I.abs[e.EmpID] || []).forEach(function (a) { if (a.Date < s || a.Date > en) return; if ((comp === 'absence') !== (a.Kind === 'Absent')) return;
      var t = a.Kind === 'Absent' ? 'absent ' + sd_(a.Date) : a.Kind.toLowerCase() + ' ' + sd_(a.Date) + ' (' + num_(a.Minutes, 0) + ' min)';
      if (a.Reversed === 'Y' && a.PaidRun) out.push('reversed: ' + t); else if (!a.PaidRun && a.Reversed !== 'Y') out.push(t); });
    if (comp === 'absence') (I.lv[e.EmpID] || []).forEach(function (q) { if (q.StartDate > en || (q.EndDate || q.StartDate) < s) return;
      if (String(q.DecidedAt || q.FiledAt || '').slice(0, 16) > fin) out.push((leaveNames_()[q.LeaveCode] || q.LeaveCode) + ' ' + sd_(maxS_(q.StartDate, s)) + (q.Status === 'Approved' ? '' : ' (' + String(q.Status).toLowerCase() + ')')); });
  } else if (comp === 'adjT' || comp === 'adjN' || comp === 'adjD' || comp === 'ot') {
    (I.adj[e.EmpID] || []).forEach(function (p) { if (p.From < s || p.From > en) return; var t = (p.Description || p.Kind) + (/\d{4}/.test(p.Description || '') ? '' : ' ' + sd_(p.From));
      if (p.Reversed === 'Y' && p.PaidRun) out.push('reversed: ' + t); else if (!p.PaidRun && p.Reversed !== 'Y') out.push(t); });
  }
  return out.join(', ');
}
/** Catch-up lines for one person in a run starting `start`. */
function catchUps_(e, start) {
  var P = payPrior_(), from = String(S_('PayCatchUpFrom') || ''), oldest = addDays_(start, -400), lines = [], settled = {};
  P.list.forEach(function (r) {
    if (r.PeriodEnd >= start || r.PeriodEnd < oldest || (isIso_(from) && r.PeriodStart < from)) return;
    var key = r.RunID + '|' + e.EmpID, paid = P.slip[key]; if (!paid) return;
    var basis = payBasis_(e, r.PeriodStart, r.PeriodEnd), last = P.settled[key], lastBasis = last ? last.basis : paid.Basis;
    if (lastBasis && lastBasis === basis) return; // nothing behind it changed since it was paid (or last caught up)
    var now = settleSlip_(e, r); if (!now) return;
    settled[r.RunID] = basis;
    var was = slipComps_(paid), prev = P.cu[key] || {}, lbl = cutLbl_(r.PeriodStart, r.PeriodEnd);
    Object.keys(PAY_COMPS_).forEach(function (k) {
      var d = r2_(now[k] - was[k] - (prev[k] || 0)); if (Math.abs(d) < 0.01) return;
      var m = PAY_COMPS_[k], eff = r2_(d * m[0]), why = cuWhy_(e, r, k);
      if (!why && k === 'basic') why = 'pay rate or days changed'; if (!why && k === 'holiday') why = 'holidays changed';
      lines.push({ kind: eff > 0 ? 'Earning' : 'Deduction', taxable: !!m[1], description: 'Catch-up ' + lbl + ' · ' + m[2] + (why ? ': ' + why : ''), amount: Math.abs(eff), cu: r.RunID, comp: k, camt: d, cut: lbl });
    });
  });
  return { lines: lines, settled: settled };
}
/** One fingerprint for a whole run: what it was computed from. Finalizing checks nothing changed since. */
function runBasis_(run, slips) {
  var from = addDays_(run.PeriodStart, -400), parts = [run.PeriodStart, run.PeriodEnd];
  slips.forEach(function (sl) { var e; try { e = emp_(sl.EmpID); } catch (x) { return; } parts.push(sl.EmpID + ':' + payBasis_(e, from, run.PeriodEnd)); });
  RULE_KEYS_.forEach(function (k) { parts.push(k + '=' + S_(k)); });
  rows_('LeaveRequests').forEach(function (r) { if (r.LeaveCode === 'MAT' && r.SSSBenefit !== '' && r.SSSBenefit != null) parts.push('M' + r.ReqID + r.SSSBenefit); });
  return hash_(parts.join(';'));
}
/** Entries a finalized run covered get its stamp (PaidRun): shown as paid and locked from then on. */
function stampRun_(run, ids, on) {
  [['Absences', 'Date'], ['PayAdjustments', 'From']].forEach(function (x) {
    var n = x[0], dk = x[1]; ensureCols_(n, ['PaidRun', 'Reversed', 'ReversedBy', 'ReversedAt']);
    var hit = {}, add = [];
    rows_(n).forEach(function (r) {
      var go = on ? ids[r.EmpID] && isIso_(r[dk]) && r[dk] <= run.PeriodEnd && !r.PaidRun && r.Reversed !== 'Y' : r.PaidRun === run.RunID;
      if (!go) return; hit[r._row] = 1; var o = {}; Object.keys(r).forEach(function (k) { if (k !== '_row' && k !== '_raw') o[k] = r[k]; }); o.PaidRun = on ? run.RunID : ''; add.push(o); });
    if (add.length) rewrite_(n, function (r) { return !hit[r._row]; }, add);
  });
}
/** Undo a paid entry: it stays on record, marked reversed, and the next run gives the money back (or takes it). */
function reversePay_(req, user) {
  var n = req.kind === 'adj' ? 'PayAdjustments' : 'Absences', r;
  if (n === 'Absences') { r = rows_(n).filter(function (x) { return x.AbsID === req.absId; })[0]; if (r && !canLogAbsence_(user, emp_(r.EmpID))) fail_('Only HR or the supervisor can reverse this.'); }
  else { if (!can_(user, 'pay')) fail_('Only the HR Manager can reverse pay entries.'); r = rows_(n).filter(function (x) { return x._row === +req.row && x.EmpID === req.empId && String(x.From) === String(req.date); })[0]; }
  if (!r) fail_('That entry changed. Refresh and try again.');
  if (!r.PaidRun) fail_('This one isn’t paid yet. Remove it instead.');
  if (r.Reversed === 'Y') fail_('Already reversed.');
  update_(n, r, { Reversed: 'Y', ReversedBy: user.empId, ReversedAt: now_() });
  return { ok: true, note: 'Reversed. The next payroll puts it right as a catch-up.' };
}

function slip13th_(e, start, end, ctx) {
  var total = 0, estMonths = 0, W = [];
  var y = +start.slice(0, 4), m = +start.slice(5, 7), y1 = +end.slice(0, 4), m1 = +end.slice(5, 7);
  var finals = ctx.finals[e.EmpID] || [];
  while (y < y1 || (y === y1 && m <= m1)) {
    var ms = y + '-' + pad2_(m) + '-01', me = monthEnd_(y, m);
    var ws = maxS_(ms, e.HireDate, start), we = minS_(me, e.SeparationDate || me, end);
    if (ws <= we) {
      var covered = {};
      finals.forEach(function (f) {
        if (f.PeriodEnd >= ms && f.PeriodEnd <= me) { total += f.basic; dayList_(maxS_(f.PeriodStart, ms), minS_(f.PeriodEnd, me)).forEach(function (d) { covered[d] = 1; }); }
      });
      var gap = dayList_(ws, we).filter(function (d) { return !covered[d]; });
      if (gap.length) {
        var c = compAsOf_(e, gap[gap.length - 1]);
        if (c && num_(c.BasicRate, 0) > 0) { total += monthlyBase_(c) * gap.length / dayList_(ms, me).length; estMonths += gap.length / dayList_(ms, me).length; }
      }
    }
    m++; if (m > 12) { m = 1; y++; }
  }
  if (total <= 0) return { skip: 'No basic pay found for the period' };
  if (estMonths > 0.01) W.push(r2_(estMonths) + ' month(s) estimated from rate history (no finalized payslips)');
  var amt = r2_(total / 12), exempt = SN_('ThirteenthMonthExempt');
  var taxablePart = r2_(Math.max(0, amt - exempt));
  if (taxablePart > 0) W.push('₱' + taxablePart + ' is above the ₱' + exempt + ' exemption: settle at year-end annualization');
  var c2 = compAsOf_(e, end) || e._hist[e._hist.length - 1] || {};
  return {
    EmpID: e.EmpID, Name: name_(e), Position: c2.Position || '', Department: c2.Department || '', PayType: c2.PayType || '',
    Rate: num_(c2.BasicRate, ''), DailyRate: '', DaysWorked: '', PaidLeaveDays: '', AbsentDays: '', LateMins: '', UndertimeMins: '', OTHours: '',
    BasicPay: 0, AbsenceDeduction: 0, TardinessDeduction: 0, OvertimePay: 0, HolidayPay: 0, RestDayPay: 0, Allowance: 0,
    OtherEarnings: amt, GrossPay: amt, SSS_EE: 0, PhilHealth_EE: 0, PagIBIG_EE: 0, TaxableIncome: taxablePart, WithholdingTax: 0,
    OtherDeductions: 0, NetPay: amt, SSS_ER: 0, SSS_EC: 0, PhilHealth_ER: 0, PagIBIG_ER: 0,
    Lines: [{ kind: 'Earning', taxable: taxablePart > 0, description: '13th month pay (' + ld_(start) + ' to ' + ld_(end) + ')', amount: amt }],
    Warnings: W
  };
}

function computePayroll_(req, user) {
  // Test: a regular cutoff for a few hand-picked people. It can't be finalized and never reaches anyone.
  var type = req.type === '13th Month' ? '13th Month' : req.type === 'Test' ? 'Test' : 'Regular';
  var only = null;
  if (type === 'Test') { only = {}; (req.empIds || []).forEach(function (x) { only[x] = 1; }); var n = Object.keys(only).length; if (!n) fail_('Pick at least one person for the test run.'); if (n > 10) fail_('A test run takes up to 10 people.'); }
  var start = req.start, end = req.end, runId0 = (type === 'Regular' ? 'REG-' : type === 'Test' ? 'TEST-' : '13M-') + end;
  // Recomputing keeps the run's pay date unless a new one is given.
  var was = rows_('PayrollRuns').filter(function (r) { return r.RunID === runId0; })[0], payDate = req.payDate || (was && was.PayDate) || req.end;
  if (!isIso_(start) || !isIso_(end) || !isIso_(payDate)) fail_('Enter valid period and pay dates.');
  if (start > end) fail_('Period start is after period end.');
  if (type !== '13th Month' && dayList_(start, end).length > 16) fail_('A semi-monthly period can’t be longer than 16 days.');
  var runId = (type === 'Regular' ? 'REG-' : type === 'Test' ? 'TEST-' : '13M-') + end;
  var existing = rows_('PayrollRuns').filter(function (r) { return r.RunID === runId; })[0];
  if (existing && existing.Status === 'Final') fail_('Run ' + runId + ' is final. An Admin has to reopen it before recomputing.');
  var ctx = payrollCtx_(start, end), slips = [], skipped = [];
  if (type !== '13th Month') { ctx.catchUp = true; ensureCols_('Payslips', ['Basis', 'Settled']); ensureCols_('PayrollRuns', ['Rules', 'Basis']); }
  people_().forEach(function (e) {
    if (e._agency) return; // agency pays them
    if (only && !only[e.EmpID]) return;
    if (!e.HireDate) { skipped.push(e.EmpID + ' ' + name_(e) + ': no HireDate'); return; }
    if (e.HireDate > end || (e.SeparationDate && e.SeparationDate < start)) return;
    var s = type === '13th Month' ? slip13th_(e, start, end, ctx) : slipRegular_(e, start, end, ctx);
    if (s.skip) skipped.push(e.EmpID + ' ' + name_(e) + ': ' + s.skip);
    else { s.RunID = runId; slips.push(s); }
  });
  rewrite_('Payslips', function (p) { return p.RunID !== runId; }, slips.map(function (s) {
    var o = {}; Object.keys(s).forEach(function (k) { o[k] = s[k]; });
    o.Lines = JSON.stringify(s.Lines); o.Warnings = s.Warnings.join('; ');
    return o;
  }));
  var run = { RunID: runId, Type: type, PeriodStart: start, PeriodEnd: end, PayDate: payDate, Status: 'Draft',
    Headcount: slips.length, TotalGross: r2_(sum_(slips, function (s) { return s.GrossPay; })),
    TotalNet: r2_(sum_(slips, function (s) { return s.NetPay; })), CreatedBy: user.empId, CreatedAt: now_(),
    Notes: skipped.length ? 'Skipped: ' + skipped.join(' | ') : '' };
  if (type !== '13th Month') run.Basis = runBasis_(run, slips);
  if (existing) update_('PayrollRuns', existing, run); else append_('PayrollRuns', [run]);
  return payrollRegister_({ runId: runId });
}

function unpackSlip_(p) {
  var o = clean_(p);
  try { o.Lines = p.Lines ? JSON.parse(p.Lines) : []; } catch (x) { o.Lines = []; }
  o.Warnings = p.Warnings ? String(p.Warnings).split('; ') : [];
  return o;
}

function payrollRuns_() {
  return rows_('PayrollRuns').map(clean_).sort(function (a, b) { return a.PeriodEnd < b.PeriodEnd ? 1 : -1; });
}

function payrollRegister_(req) {
  var run = rows_('PayrollRuns').filter(function (r) { return r.RunID === req.runId; })[0];
  if (!run) fail_('Payroll run not found.');
  var slips = rows_('Payslips').filter(function (p) { return p.RunID === req.runId; }).map(unpackSlip_)
    .sort(function (a, b) { return String(a.Department).localeCompare(String(b.Department)) || String(a.Name).localeCompare(String(b.Name)); });
  var cols = ['BasicPay', 'AbsenceDeduction', 'TardinessDeduction', 'OvertimePay', 'HolidayPay', 'RestDayPay', 'Allowance', 'OtherEarnings',
    'GrossPay', 'SSS_EE', 'PhilHealth_EE', 'PagIBIG_EE', 'WithholdingTax', 'OtherDeductions', 'NetPay', 'SSS_ER', 'SSS_EC', 'PhilHealth_ER', 'PagIBIG_ER'];
  var totals = {}; cols.forEach(function (c) { totals[c] = r2_(sum_(slips, function (s) { return num_(s[c], 0); })); });
  // People who left: changes to their paid cutoffs, and pay carried forward, can't land on a next run. They go into final pay.
  var finalPay = [];
  if (run.Type === 'Regular') { var inRun = {}, P0 = payPrior_(); slips.forEach(function (x) { inRun[x.EmpID] = 1; });
    people_().forEach(function (e) { if (inRun[e.EmpID] || !e.SeparationDate || e.SeparationDate < addDays_(run.PeriodStart, -120) || e.SeparationDate > run.PeriodEnd) return;
      var cu = catchUps_(e, run.PeriodStart), owe = r2_(P0.carry[e.EmpID] || 0), items = cu.lines.map(function (l) { return { what: l.description, amount: l.kind === 'Deduction' ? -l.amount : l.amount }; });
      if (owe > 0) items.push({ what: 'Pay carried over (a payroll would have been negative)', amount: -owe });
      if (items.length) finalPay.push({ EmpID: e.EmpID, Name: name_(e), Left: e.SeparationDate, items: items }); }); }
  var early = run.Type !== '13th Month' && String(run.CreatedAt || '').slice(0, 10) < run.PeriodEnd && run.Type !== 'Test' ? String(run.CreatedAt || '').slice(0, 10) : '';
  return { run: clean_(run), slips: slips, totals: totals, company: S_('CompanyName'), lh: lh_(), maternity: runMaternity_(run, slips), finalPay: finalPay, early: early,
    skipped: run.Notes && /^Skipped: /.test(run.Notes) ? run.Notes.replace(/^Skipped: /, '').split(' | ') : [] };
}

/* Finalizing locks the numbers and opens the Excel for accounting. Employees don't see the payslips (or get an email)
   until someone releases them, once accounting has sent the bank transfers. */
function finalizePayroll_(req, user) {
  var run = rows_('PayrollRuns').filter(function (r) { return r.RunID === req.runId; })[0];
  if (!run) fail_('Payroll run not found.');
  if (run.Status === 'Final') fail_('Already final.');
  if (run.Type === 'Test') fail_('A test run can’t be finalized. Delete it when you’re done.');
  var mt = runMaternity_(run, rows_('Payslips').filter(function (p) { return p.RunID === run.RunID; }).map(unpackSlip_));
  if (mt.length && !req.matOk) fail_('This run has Maternity Leave pay (' + mt.map(function (m) { return m.Name; }).join(', ') + '). Check it and tick the box to finalize.');
  var slips = rows_('Payslips').filter(function (p) { return p.RunID === run.RunID; });
  if (run.Type === 'Regular') {
    if (!run.Basis) fail_('Recompute this run once, then finalize. (It was computed before catch-ups existed.)');
    if (runBasis_(run, slips) !== run.Basis) fail_('Attendance, leave, extra pay, holidays, pay rates or pay rules changed since this run was computed. Recompute it, then finalize.');
  }
  ensureCols_('PayrollRuns', ['Release', 'ReleasedBy', 'ReleasedAt', 'Rules', 'Basis']); run = rows_('PayrollRuns').filter(function (r) { return r.RunID === req.runId; })[0];
  var rules = {}; RULE_KEYS_.forEach(function (k) { rules[k] = S_(k); });
  update_('PayrollRuns', run, { Status: 'Final', FinalizedBy: user.empId, FinalizedAt: now_(), Release: 'Held', ReleasedBy: '', ReleasedAt: '', Rules: JSON.stringify(rules) });
  if (run.Type === 'Regular') { var ids = {}; slips.forEach(function (p) { ids[p.EmpID] = 1; }); stampRun_(run, ids, true); }
  return { held: true };
}
// Employees see a run once it's final and released. Runs finalized before releasing existed have no Release value and count as released.
function shown_(r) { return r.Status === 'Final' && String(r.Release || '') !== 'Held'; }
function releasePayslips_(req, user) {
  var run = rows_('PayrollRuns').filter(function (r) { return r.RunID === req.runId; })[0];
  if (!run) fail_('Payroll run not found.');
  if (run.Status !== 'Final') fail_('Finalize the run first.');
  if (shown_(run)) fail_('These payslips are already released.');
  update_('PayrollRuns', run, { Release: 'Released', ReleasedBy: user.empId, ReleasedAt: now_() });
  var sent = 0, skipped = 0;
  rows_('Payslips').forEach(function (p) {
    if (p.RunID !== run.RunID) return;
    var e; try { e = emp_(p.EmpID); } catch (x) { return; }
    if (notify_(e, 'Your payslip for ' + ld_(run.PeriodStart) + ' to ' + ld_(run.PeriodEnd) + ' is ready', 'Hi ' + e.FirstName + ',<br><br>Your payslip for <b>' + ld_(run.PeriodStart) + ' to ' + ld_(run.PeriodEnd) + '</b> (pay date ' + ld_(run.PayDate) + ') is ready in People Hub.') === 'sent') sent++; else skipped++;
  });
  return { emailed: sent, notEmailed: skipped };
}
// Adds header cells a newer version needs, so a deploy works before setup is run again.
function ensureCols_(name, cols) {
  var t = tbl_(name), miss = cols.filter(function (c) { return t.headers.indexOf(c) < 0; });
  if (!miss.length) return;
  t.sh.getRange(1, t.headers.length + 1, 1, miss.length).setValues([miss]);
  miss.forEach(function (h, i) { var k = dateKind_(h); if (k) try { t.sh.getRange(2, t.headers.length + 1 + i, Math.max(t.sh.getMaxRows() - 1, 1), 1).setNumberFormat(US_FMT_[k]); } catch (x) { } });
  delete MEMO['t:' + name]; tabDrop_(name);
}

function reopenPayroll_(req, user) {
  var run = rows_('PayrollRuns').filter(function (r) { return r.RunID === req.runId; })[0];
  if (!run) fail_('Payroll run not found.');
  if (run.Type === 'Regular' && run.Status === 'Final') {
    // A later run that already caught this one up has to be reopened first, or the same change would be paid twice.
    var P = payPrior_(), later = {};
    Object.keys(P.slip).forEach(function (k) { var s = P.slip[k]; if (s.RunID === run.RunID) return;
      var st = {}; try { st = s.Settled ? JSON.parse(s.Settled) : {}; } catch (x) { }
      if (st[run.RunID] || s.Lines.some(function (l) { return l.cu === run.RunID; })) later[s.RunID] = 1; });
    var L = Object.keys(later); if (L.length) fail_('Payroll ' + L.join(', ') + ' already caught up changes from this one. Reopen ' + (L.length === 1 ? 'it' : 'those') + ' first.');
  }
  var ch = { Status: 'Draft', FinalizedBy: '', FinalizedAt: '' };
  if (tbl_('PayrollRuns').headers.indexOf('Release') >= 0) { ch.Release = ''; ch.ReleasedBy = ''; ch.ReleasedAt = ''; }
  update_('PayrollRuns', run, ch);
  if (run.Type === 'Regular') stampRun_(run, {}, false);
  return true;
}

function payslips_(req, user) {
  var id = target_(req, user, 'pay'), staff = can_(user, 'pay'); // drafts only for payroll managers
  var runs = {}; rows_('PayrollRuns').forEach(function (r) { if (shown_(r) || staff) runs[r.RunID] = r; });
  return rows_('Payslips').filter(function (p) { return p.EmpID === id && runs[p.RunID]; }).map(function (p) {
    var r = runs[p.RunID];
    return { RunID: p.RunID, Type: r.Type, PeriodStart: r.PeriodStart, PeriodEnd: r.PeriodEnd, PayDate: r.PayDate, Status: r.Status, GrossPay: p.GrossPay, NetPay: p.NetPay };
  }).sort(function (a, b) { return a.PeriodEnd < b.PeriodEnd ? 1 : -1; });
}

function payslip_(req, user) {
  var id = target_(req, user, 'pay');
  var run = rows_('PayrollRuns').filter(function (r) { return r.RunID === req.runId; })[0];
  if (!run || (!shown_(run) && !can_(user, 'pay'))) fail_('Payslip not available.');
  var p = rows_('Payslips').filter(function (x) { return x.RunID === req.runId && x.EmpID === id; })[0];
  if (!p) fail_('Payslip not found.');
  var e = emp_(id);
  return { run: can_(user, 'pay') ? clean_(run) : blankCols_(clean_(run), ['TotalGross', 'TotalNet', 'CreatedBy', 'Notes', 'ReleasedBy']), slip: unpackSlip_(p), company: S_('CompanyName'), lh: lh_(),
    employee: { EmpID: e.EmpID, EmployeeNo: e.EmployeeNo || '', Name: name_(e), TIN: e.TIN, SSS: e.SSS, PhilHealth: e.PhilHealth, PagIBIG: e.PagIBIG } };
}

// ===========================================================================
// EVALUATIONS
// ===========================================================================

/* Criteria per evaluation type: rows whose Types column lists the type; a type with none of its own uses the rows with Types blank.
   A type whose criteria have Sections (New Hire Probation) is scored the company's way: the average of each section, added up, out of 10. */
function criteria_(type) {
  var all = rows_('EvalCriteria').filter(function (c) { return c.Code; }), t = String(type || '').trim().toLowerCase();
  var own = t ? all.filter(function (c) { return String(c.Types || '').split(',').map(function (x) { return x.trim().toLowerCase(); }).indexOf(t) >= 0; }) : [];
  return (own.length ? own : all.filter(function (c) { return !String(c.Types || '').trim(); })).map(function (c) {
    return { Code: c.Code, Criterion: c.Criterion, Description: c.Description, Weight: num_(c.Weight, 1), Section: String(c.Section || '').trim() };
  });
}
function evalCriteria_(req) { var c = criteria_((req || {}).type); return { criteria: c, scheme: scheme_(c) }; }
function scheme_(crit) { return crit.some(function (c) { return c.Section; }) ? 'sections' : 'weighted'; }
/** Overall score and rating from 1–5 scores ({Code: n}). Works on a partial set too, for the running score. */
function scoreEval_(crit, sc) {
  var has = function (c) { var v = sc[c.Code]; return v !== '' && v !== null && v !== undefined && !isNaN(+v); };
  if (scheme_(crit) === 'sections') {
    var names = []; crit.forEach(function (c) { if (names.indexOf(c.Section) < 0) names.push(c.Section); });
    var secs = names.map(function (n) { var items = crit.filter(function (c) { return c.Section === n; }), got = items.filter(has);
      return { Section: n, Average: got.length ? r2_(sum_(got, function (c) { return +sc[c.Code]; }) / got.length) : '', Scored: got.length, Of: items.length }; });
    var done = secs.every(function (x) { return x.Average !== ''; }), total = done ? r2_(sum_(secs, function (x) { return +x.Average; })) : '';
    return { scheme: 'sections', overall: total, max: 5 * secs.length, rating: total === '' ? '' : ratingFor10_(total), sections: secs };
  }
  var w = 0, t2 = 0; crit.filter(has).forEach(function (c) { w += c.Weight; t2 += c.Weight * +sc[c.Code]; });
  var o = w ? r2_(t2 / w) : '';
  return { scheme: 'weighted', overall: o, max: 5, rating: ratingFor_(o), sections: [] };
}
/* The probation form's scoring: 9–10 exceeded, 7–8 met, 5–7 met some, below 5 needs improvement. */
function ratingFor10_(s) { return s >= 9 ? 'Exceeded Expectations' : s >= 7 ? 'Met Expectations' : s >= 5 ? 'Met Some Expectations' : 'Needs Improvement'; }

function ratingFor_(s) {
  if (s === '' || s === null) return '';
  return s >= 4.5 ? 'Outstanding' : s >= 3.5 ? 'Exceeds Expectations' : s >= 2.5 ? 'Meets Expectations' : s >= 1.5 ? 'Needs Improvement' : 'Unsatisfactory';
}

function scoresFor_(id, type) {
  var crit = criteria_(type), sc = {};
  rows_('EvalScores').forEach(function (s) { if (s.EvalID === id) sc[s.Code] = s; });
  // Scored before this type had its own criteria: show what was scored.
  if (Object.keys(sc).length && !crit.some(function (c) { return sc[c.Code]; })) crit = criteria_('');
  return crit.map(function (c) { var s = sc[c.Code] || {}; return { Code: c.Code, Criterion: c.Criterion, Weight: c.Weight, Score: s.Score === undefined ? '' : s.Score, Comment: s.Comment || '' }; });
}
/** peers: 'full' = names and status (manager/HR), 'anon' = submitted only, no names (the employee, after release), else none. */
function evalFull_(ev, peers) {
  var o = clean_(ev);
  o.Scores = scoresFor_(ev.EvalID, ev.Type); o.Scheme = scheme_(criteria_(ev.Type));
  o.Released = ev.Released === 'Y';
  try { var e = emp_(ev.EmpID), s2 = summary_(e, false); o.Name = s2.Name; o.Position = s2.Position; o.Level = s2.Level; o.Department = s2.Department; } catch (x) { o.Name = ev.EmpID; }
  if (peers === 'full') { var sf = selfFor_(ev); if (sf) o.Self = sf; }
  if (peers === 'full' || peers === 'anon') {
    var list = rows_('PeerReviews').filter(function (p) { return p.EvalID === ev.EvalID && p.PeerID; });
    if (peers === 'anon') list = list.filter(function (p) { return p.Status === 'Submitted'; });
    o.Peers = list.map(function (p, i) {
      var r = { PeerID: p.PeerID, Status: p.Status, SubmittedAt: p.SubmittedAt, Strengths: p.Strengths || '', Improvements: p.Improvements || '', Scores: p.Status === 'Submitted' ? scoresFor_(p.PeerID, ev.Type) : [] };
      if (peers === 'full') { r.ReviewerID = p.ReviewerID; try { r.Reviewer = name_(emp_(p.ReviewerID)); } catch (x) { r.Reviewer = p.ReviewerID; } r.RequestedAt = p.RequestedAt; }
      else r.Reviewer = 'Peer ' + (i + 1);
      return r;
    });
    var subm = o.Peers.filter(function (p) { return p.Status === 'Submitted'; });
    o.PeerAvg = criteria_(ev.Type).map(function (c) { var v = subm.map(function (p) { return (p.Scores.filter(function (x) { return x.Code === c.Code; })[0] || {}).Score; }).filter(function (x) { return x !== '' && x !== undefined; });
      return { Code: c.Code, Criterion: c.Criterion, Average: v.length ? r2_(sum_(v, function (x) { return +x; }) / v.length) : '', Count: v.length }; });
  }
  return o;
}
/* Evaluation periods: Admins open a window (Opens–Closes) and can lock it early or reopen it.
   Outside an open window nobody writes, scores or gives peer feedback. Probation evaluations are tied to each person's dates, so they stay open. */
function periodRows_() { try { return rows_('EvalPeriods').filter(function (p) { return p.PeriodID; }); } catch (x) { return []; } }
function periodState_(p, t) { return p.Locked === 'Y' ? 'Locked' : t < p.Opens ? 'Upcoming' : t > p.Closes ? 'Closed' : 'Open'; }
/* Evaluation types and who opens them:
   New Hire Probation: HR opens it when the person reaches 90 days (the To-do drawer warns two weeks ahead).
   PIP: HR (a Manager) opens it from a case.
   Quarterly, Semi-Annual and Annual: an Admin opens a period; while it's open, managers and supervisors write them. */
var EVAL_TYPES = ['New Hire Probation', 'PIP', 'Quarterly', 'Semi-Annual', 'Annual'];
var PERIOD_KINDS_ = ['Quarterly', 'Semi-Annual', 'Annual'];
function evKind_(type) { var x = String(type || ''); return /probation/i.test(x) ? 'probation' : /^pip\b|improvement/i.test(x) ? 'pip' : /quarter/i.test(x) ? 'Quarterly' : /semi/i.test(x) ? 'Semi-Annual' : 'Annual'; }
function evalWindow_() {
  var t = today_(), ps = periodRows_().filter(function (p) { return isIso_(p.Opens) && isIso_(p.Closes); });
  var pick = function (p) { return p && { PeriodID: p.PeriodID, Name: p.Name, Type: p.Type || '', Opens: p.Opens, Closes: p.Closes }; };
  var openFor = function (k) { return pick(ps.filter(function (p) { return periodState_(p, t) === 'Open' && (!p.Type || p.Type === k); })[0] || null); };
  var nextFor = function (k) { return pick(ps.filter(function (p) { return periodState_(p, t) === 'Upcoming' && (!p.Type || p.Type === k); }).sort(function (a, b) { return a.Opens < b.Opens ? -1 : 1; })[0] || null); };
  var byType = {}, next = {}; PERIOD_KINDS_.forEach(function (k) { byType[k] = openFor(k); next[k] = nextFor(k); });
  var first = function (m) { return PERIOD_KINDS_.map(function (k) { return m[k]; }).filter(Boolean)[0] || null; };
  return { byType: byType, nextByType: next, open: first(byType), next: first(next) };
}
function alwaysOpen_(type) { var k = evKind_(type); return k === 'probation' || k === 'pip'; }
function hasCase_(empId) { return rows_('Incidents').some(function (c) { return c.CaseID && c.EmpID === empId && c.Stage !== 'Closed'; }); }
/** Can this evaluation be written now? `existing` = it was already opened (a row exists). */
function needOpen_(type, user, empId, existing) {
  var k = evKind_(type);
  if (k === 'probation') { if (existing || (user && can_(user, 'evalopen'))) return; fail_('HR opens new hire probation evaluations. Once it’s open, you can fill it in.'); }
  if (k === 'pip') {
    if (existing) return;
    if (!user || !can_(user, 'cases')) fail_('A PIP evaluation is opened by HR from the employee’s case.');
    if (!hasCase_(empId)) fail_('A PIP evaluation starts from a case. Record the case first.');
    return;
  }
  var w = evalWindow_();
  if (!w.byType[k]) fail_(k + ' evaluations are closed right now' + (w.nextByType[k] ? '. ' + w.nextByType[k].Name + ' opens ' + ld_(w.nextByType[k].Opens) : '. An Admin opens the period') + '.');
}
/** HR opens a probation or PIP evaluation; it lands with the person's supervisor (or a manager) to fill in. */
function openEval_(req, user) {
  var e = emp_(req.empId), type = req.type === 'PIP' ? 'PIP' : 'New Hire Probation', k = evKind_(type), t = today_();
  if (e._agency) fail_('Agency merchandisers are evaluated by their agency.');
  needOpen_(type, user, e.EmpID, false);
  var open = rows_('Evaluations').filter(function (v) { return v.EmpID === e.EmpID && evKind_(v.Type) === k && (v.Status === 'Open' || v.Status === 'Draft'); })[0];
  if (open) fail_(name_(e) + ' already has an open ' + type + ' evaluation.');
  var sup = null; try { if (e.SupervisorID) sup = emp_(e.SupervisorID); } catch (x) { }
  var evaluator = sup && isActive_(sup, t) ? sup : (can_(user, 'evals') ? emp_(user.empId) : null);
  var row = { EvalID: id_('EV'), EmpID: e.EmpID, Type: type, PeriodFrom: k === 'probation' ? (e.HireDate || '') : (req.from || t), PeriodTo: k === 'probation' && e.HireDate ? addDays_(e.HireDate, 90) : '',
    Evaluator: evaluator ? name_(evaluator) : '', EvalDate: '', OverallScore: '', Rating: '', Strengths: '', Improvements: '', Goals: '', Recommendation: '', Status: 'Open',
    EvaluatorID: evaluator ? evaluator.EmpID : '', Released: 'N' };
  append_('Evaluations', [row]);
  var mail = evaluator && evaluator.EmpID !== user.empId ? notify_(evaluator, name_(e) + '’s ' + type + ' evaluation is open',
    'Hi ' + evaluator.FirstName + ',<br><br>HR opened a <b>' + type + '</b> evaluation for <b>' + name_(e) + '</b>. Fill it in from People Hub → My team → ' + e.FirstName + ' → Evaluations.') : '';
  return { EvalID: row.EvalID, Evaluator: row.Evaluator, emailed: mail };
}
/** What HR has to open: new hires at (or nearing) 90 days, people with a case, and evaluations already opened but not finished. */
/* Where someone's probation evaluations stand: the first one at 90 days, and a follow-up when an earlier one extended probation. */
function probNext_(e, evs) {
  var mine = evs.filter(function (v) { return v.EmpID === e.EmpID && evKind_(v.Type) === 'probation'; })
    .sort(function (a, b) { return String(a.EvalDate || a.PeriodTo || '') < String(b.EvalDate || b.PeriodTo || '') ? 1 : -1; });
  if (!mine.length) return { due: addDays_(e.HireDate, 90), follow: false };
  var last = mine.filter(function (v) { return v.Status === 'Open' || v.Status === 'Draft'; })[0];
  if (last) return null; // one is being filled in
  var lx = mine[0];
  if (lx.Status === 'Final' && lx.Decision === 'Extend probation' && isIso_(lx.DecisionExtendTo)) return { due: lx.DecisionExtendTo, follow: true };
  return null;
}
function evalOpenings_(req, user) {
  var t = today_(), evs = rows_('Evaluations').filter(function (v) { return v.EvalID; }), mgr = can_(user, 'evals');
  var has = function (id, k) { return evs.some(function (v) { return v.EmpID === id && evKind_(v.Type) === k; }); };
  var probation = people_().filter(function (e) { return !e._agency && isActive_(e, t) && /probation/i.test(e.EmploymentStatus) && e.HireDate; }).map(function (e) {
    var d90 = addDays_(e.HireDate, 90), nx = probNext_(e, evs), ev = evs.filter(function (v) { return v.EmpID === e.EmpID && evKind_(v.Type) === 'probation'; })[0], at = nx ? nx.due : d90;
    return { EmpID: e.EmpID, Name: name_(e), HireDate: e.HireDate, Day90: at, FollowUp: !!(nx && nx.follow), State: !nx ? (ev ? ev.Status : 'Final') : at <= t ? 'Due' : at <= addDays_(t, 14) ? 'Soon' : 'Later', Supervisor: e.SupervisorID ? (function () { try { return name_(emp_(e.SupervisorID)); } catch (x) { return ''; } })() : '' };
  }).sort(function (a, b) { return a.Day90 < b.Day90 ? -1 : 1; });
  // A PIP answers a performance problem, not a conduct one: only open Performance cases suggest one.
  var cases = mgr ? uniq_(rows_('Incidents').filter(function (c) { return c.CaseID && c.Stage !== 'Closed' && c.Category === 'Performance'; }).map(function (c) { return c.EmpID; })).map(function (id) {
    var e; try { e = emp_(id); } catch (x) { return null; }
    var ev = evs.filter(function (v) { return v.EmpID === id && evKind_(v.Type) === 'pip'; }).sort(function (a, b) { return String(a.EvalDate || a.PeriodFrom) < String(b.EvalDate || b.PeriodFrom) ? 1 : -1; })[0];
    return { EmpID: id, Name: name_(e), State: ev ? ev.Status : 'None' };
  }).filter(Boolean) : [];
  var names = {}; people_().forEach(function (p) { names[p.EmpID] = name_(p); });
  var inProgress = evs.filter(function (v) { return v.Status === 'Open' || v.Status === 'Draft'; }).map(function (v) {
    return { EvalID: v.EvalID, EmpID: v.EmpID, Name: names[v.EmpID] || v.EmpID, Type: v.Type, Status: v.Status, Evaluator: names[v.EvaluatorID] || v.Evaluator || '' }; });
  return { probation: probation, cases: cases, inProgress: inProgress, canPip: mgr, w: evalWindow_() };
}
function evalPeriods_(req, user) {
  var t = today_(), w = evalWindow_(), admin = ROLE_RANK[user.role] >= ROLE_RANK.Admin;
  return { open: w.open, next: w.next, byType: w.byType, nextByType: w.nextByType, canEdit: admin, periods: admin ? periodRows_().map(function (p) { var o = clean_(p); o.State = periodState_(p, t); return o; })
    .sort(function (a, b) { return a.Opens < b.Opens ? 1 : -1; }) : [] };
}
function saveEvalPeriod_(req, user) {
  var x = req.period || {}, all = periodRows_(), cur = x.PeriodID ? all.filter(function (p) { return p.PeriodID === x.PeriodID; })[0] : null;
  if (x.PeriodID && !cur) fail_('That period no longer exists.');
  if (req.lock !== undefined && cur) { update_('EvalPeriods', cur, { Locked: req.lock ? 'Y' : 'N', UpdatedBy: user.empId, UpdatedAt: now_() }); return evalPeriods_(req, user); }
  var name = String(x.Name || '').trim();
  if (!name) fail_('Name the period, e.g. 2026 Annual.');
  if (!isIso_(x.Opens) || !isIso_(x.Closes)) fail_('Pick the opening and closing dates.');
  if (x.Opens > x.Closes) fail_('The closing date is before the opening date.');
  var clash = all.filter(function (p) { return p.PeriodID !== x.PeriodID && (!p.Type || p.Type === x.Type) && p.Opens <= x.Closes && p.Closes >= x.Opens; })[0];
  if (clash) fail_('Overlaps ' + clash.Name + ' (' + ld_(clash.Opens) + ' to ' + ld_(clash.Closes) + ').');
  var type = PERIOD_KINDS_.indexOf(x.Type) >= 0 ? x.Type : '';
  if (!type) fail_('Pick whether this period is for Quarterly, Semi-Annual or Annual evaluations.');
  var row = { Name: name, Type: type, Opens: x.Opens, Closes: x.Closes, Notes: String(x.Notes || '').slice(0, 300), UpdatedBy: user.empId, UpdatedAt: now_() };
  if (cur) update_('EvalPeriods', cur, row);
  else { row.PeriodID = id_('EP'); row.Locked = 'N'; append_('EvalPeriods', [row]); }
  return evalPeriods_(req, user);
}
function managesEval_(user, empId) { return can_(user, 'evals') || supOf_(empId) === user.empId; }

function evals_(req, user) {
  // The person deciding a probation evaluation can read it, even if the employee isn't in their reporting line.
  var dec = function (v) { return v.DecideBy && v.DecideBy === user.empId && v.EmpID !== user.empId; };
  var decIds = {}; rows_('Evaluations').forEach(function (v) { if (dec(v)) decIds[String(v.EmpID).toUpperCase()] = v.EmpID; });
  var id = req.empId && decIds[String(req.empId).toUpperCase()] ? decIds[String(req.empId).toUpperCase()] : target_(req, user, 'evals', true);
  var mgr = id !== user.empId && managesEval_(user, id), boss = null, reviewer = hrReviewer_(user);
  return rows_('Evaluations').filter(function (v) { return v.EmpID === id && v.EvalID && (mgr || dec(v) || (v.Status === 'Final' && v.Released === 'Y')); })
    .map(function (v) {
      var full = mgr || dec(v), o = evalFull_(v, full ? 'full' : (v.Released === 'Y' ? 'anon' : ''));
      if (!full) { EV_FLOW_.forEach(function (k) { delete o[k]; }); return o; }
      var st = probStage_(v); o.Stage = st;
      if (st) {
        var nm = function (x) { if (!x) return ''; try { return name_(emp_(x)); } catch (y) { return x; } };
        o.HRReviewName = nm(v.HRReviewBy); o.DecideName = nm(v.DecideBy); o.DecisionByName = nm(v.DecisionBy);
        o.CanEndorse = st === 'HR' && reviewer && v.EmpID !== user.empId;
        if (o.CanEndorse) { boss = boss || probDecider_(user) || false; o.EndorseTo = boss ? name_(boss) : ''; }
        o.CanDecide = st === 'Decide' && (v.DecideBy === user.empId || user.role === 'Admin') && v.EmpID !== user.empId;
        o.HireDate = (function () { try { return emp_(v.EmpID).HireDate || ''; } catch (y) { return ''; } })();
      }
      return o;
    }).sort(function (a, b) { return a.EvalDate < b.EvalDate ? 1 : -1; });
}

function saveEval_(req, user) {
  var v = req.eval || {}, e = emp_(v.EmpID);
  if (!managesEval_(user, e.EmpID)) fail_('Only HR or ' + name_(e) + '’s direct supervisor can write this evaluation.');
  if (e.EmpID === user.empId) fail_('You can’t evaluate yourself.');
  var status = v.Status === 'Final' ? 'Final' : 'Draft';
  var opened = v.EvalID ? rows_('Evaluations').filter(function (x) { return x.EvalID === v.EvalID; })[0] : null;
  if (opened && opened.Type) v.Type = opened.Type; // an opened evaluation keeps its type
  if (!v.Type) fail_('Pick an evaluation type.');
  needOpen_(v.Type, user, e.EmpID, !!opened);
  if (!isIso_(v.EvalDate)) fail_('Enter the evaluation date.');
  var crit = criteria_(v.Type), scores = v.scores || {}, flat = {};
  crit.forEach(function (c) {
    var s = scores[c.Code] ? scores[c.Code].score : '';
    if (s === '' || s === null || s === undefined) { if (status === 'Final') fail_('Score every criterion before finalizing (' + c.Criterion + ').'); return; }
    s = +s; if (!(s >= 1 && s <= 5)) fail_('Scores must be 1–5.');
    flat[c.Code] = s;
  });
  var sc2 = scoreEval_(crit, flat), overall = sc2.overall, extendTo = '';
  if (v.Recommendation === 'Extend probation') {
    if (evKind_(v.Type) !== 'probation') fail_('Extending probation is for a new hire probation evaluation.');
    var cap = e.HireDate ? addMonths_(e.HireDate, 6) : '';
    extendTo = String(v.ExtendTo || '');
    if (!isIso_(extendTo)) { if (status === 'Final') fail_('Pick how long to extend probation.'); extendTo = ''; }
    else if (cap && extendTo > cap) fail_('Probation can’t run past 6 months. The latest follow-up date is ' + ld_(cap) + '.');
  }
  var existing = v.EvalID ? rows_('Evaluations').filter(function (x) { return x.EvalID === v.EvalID; })[0] : null;
  if (existing && existing.AcknowledgedAt) fail_('The employee already acknowledged this evaluation. It can’t be edited.');
  if (existing && existing.Status === 'Final') fail_('This evaluation is finished and locked. Reopen it to make changes.');
  var evalId = existing ? existing.EvalID : id_('EV');
  var row = { EvalID: evalId, EmpID: e.EmpID, Type: v.Type, PeriodFrom: v.PeriodFrom || '', PeriodTo: v.PeriodTo || '',
    Evaluator: v.Evaluator || user.name, EvalDate: v.EvalDate, OverallScore: overall, Rating: sc2.rating,
    Strengths: v.Strengths || '', Improvements: v.Improvements || '', Goals: v.Goals || '', Recommendation: v.Recommendation || '', ExtendTo: extendTo, Status: status,
    EvaluatorID: existing && existing.EvaluatorID ? existing.EvaluatorID : user.empId, Released: existing && existing.Released === 'Y' ? 'Y' : 'N' };
  if (existing && existing.Recommendation !== row.Recommendation) { row.FollowUp = ''; row.FollowUpAt = ''; row.FollowUpBy = ''; }
  if (existing) update_('Evaluations', existing, row); else append_('Evaluations', [row]);
  rewrite_('EvalScores', function (s) { return s.EvalID !== evalId; }, crit.filter(function (c) { return scores[c.Code] && scores[c.Code].score !== ''; })
    .map(function (c) { return { EvalID: evalId, Code: c.Code, Score: +scores[c.Code].score, Comment: scores[c.Code].comment || '' }; }));
  return evalFull_(rows_('Evaluations').filter(function (x) { return x.EvalID === evalId; })[0], 'full');
}

/* A finished evaluation that recommends a change leaves a follow-up until the change is in the person's record.
   It clears itself when the record shows it (regularization date, a History row, a separation date, a PIP evaluation),
   or when HR closes it as already done or not going ahead. Nothing here computes pay. */
var FOLLOW_KIND = { 'For regularization': 'regular', 'Regularize': 'regular', 'For promotion': 'promote', 'Promotion': 'promote',
  'For salary increase': 'raise', 'Merit increase': 'raise', 'End/terminate probationary period': 'end', 'End employment': 'end', 'Performance improvement plan': 'pip' };
function followUps_(empId) {
  var evs = rows_('Evaluations').filter(function (v) { return v.EvalID; }), out = [];
  evs.forEach(function (v) {
    var kind = FOLLOW_KIND[evKind_(v.Type) === 'probation' ? v.Decision || '' : v.Recommendation]; // probation: only once it's decided
    if (!kind || v.Status !== 'Final' || v.FollowUp || (empId && v.EmpID !== empId)) return;
    var e = people_().filter(function (p) { return p.EmpID === v.EmpID; })[0];
    if (!e || e._agency) return;
    var since = addDays_(v.EvalDate || today_(), -60), hist = e._hist || [];
    var histHas = function (reasons) { return hist.some(function (h) { return reasons.indexOf(h.Reason) >= 0 && String(h.EffectiveDate || '') >= since; }); };
    var done = kind === 'regular' ? !!e.RegularizationDate || /^regular/i.test(String(e.EmploymentStatus || ''))
      : kind === 'promote' ? histHas(['Promotion'])
      : kind === 'raise' ? histHas(['Merit Increase', 'Adjustment', 'Promotion', 'Regularization'])
      : kind === 'end' ? !!e.SeparationDate
      : evs.some(function (x) { return x.EmpID === v.EmpID && x.EvalID !== v.EvalID && evKind_(x.Type) === 'pip' && String(x.EvalDate || x.PeriodFrom || today_()) >= String(v.EvalDate || ''); });
    if (e.SeparationDate && kind !== 'end' && e.SeparationDate <= today_()) done = true; // they've left; nothing to carry out
    if (!done) out.push({ Src: 'eval', EvalID: v.EvalID, EmpID: v.EmpID, Name: name_(e), Kind: kind, Recommendation: evKind_(v.Type) === 'probation' ? v.Decision : v.Recommendation, Type: v.Type, EvalDate: evKind_(v.Type) === 'probation' ? String(v.DecisionAt || v.EvalDate).slice(0, 10) : v.EvalDate, EmploymentStatus: e.EmploymentStatus || '', Decided: evKind_(v.Type) === 'probation' });
  });
  // A case decided as Termination waits for the last day to be recorded (that also starts offboarding).
  rows_('Incidents').forEach(function (c) {
    if (!c.CaseID || c.Decision !== 'Termination' || c.FollowUp || (empId && c.EmpID !== empId)) return;
    var e = people_().filter(function (p) { return p.EmpID === c.EmpID; })[0];
    if (!e || e._agency || e.SeparationDate) return;
    out.push({ Src: 'case', CaseID: c.CaseID, EvalID: '', EmpID: c.EmpID, Name: name_(e), Kind: 'end', Recommendation: 'Termination', Type: c.Category || '', EvalDate: c.DecisionDate || today_(), EmploymentStatus: e.EmploymentStatus || '' });
  });
  return out.sort(function (a, b) { return a.EvalDate < b.EvalDate ? -1 : 1; });
}
function closeFollowUp_(req, user) {
  var how = req.how === 'Not going ahead' ? 'Not going ahead' : 'Already done';
  if (req.caseId) {
    var c = rows_('Incidents').filter(function (x) { return x.CaseID === req.caseId; })[0];
    if (!c) fail_('Case not found.');
    update_('Incidents', c, { FollowUp: how, FollowUpAt: now_(), FollowUpBy: user.empId });
    append_('ChangeLog', [{ ChangedAt: now_(), EmpID: c.EmpID, Field: 'Case follow-up', OldValue: c.Decision, NewValue: how, ChangedBy: user.empId }]);
    return { closed: how };
  }
  var v = rows_('Evaluations').filter(function (x) { return x.EvalID === req.evalId; })[0];
  if (!v) fail_('Evaluation not found.');
  update_('Evaluations', v, { FollowUp: how, FollowUpAt: now_(), FollowUpBy: user.empId });
  append_('ChangeLog', [{ ChangedAt: now_(), EmpID: v.EmpID, Field: 'Evaluation follow-up', OldValue: v.Recommendation, NewValue: how, ChangedBy: user.empId }]);
  return { closed: how };
}

/** A finished evaluation is locked. Reopening puts it back to draft (and hides it again if it was released). */
function reopenEval_(req, user) {
  var v = rows_('Evaluations').filter(function (x) { return x.EvalID === req.evalId; })[0];
  if (!v) fail_('Evaluation not found.');
  if (!managesEval_(user, v.EmpID)) fail_('Only HR or the direct supervisor can reopen this evaluation.');
  if (v.AcknowledgedAt) fail_('The employee already acknowledged this evaluation. It can’t be reopened.');
  if (v.Status !== 'Final') fail_('This evaluation isn’t finished.');
  if (v.Decision) fail_('This probation was already decided (' + v.Decision + '). It can’t be reopened.');
  var clear = { Status: 'Draft', Released: 'N', ReleasedAt: '', ReleasedBy: '' }; if (v.HRReviewAt) EV_FLOW_.forEach(function (k) { clear[k] = ''; }); // back to the start: HR reviews it again
  update_('Evaluations', v, clear);
  append_('ChangeLog', [{ ChangedAt: now_(), EmpID: v.EmpID, Field: 'Evaluation reopened', OldValue: v.Type, NewValue: 'Draft', ChangedBy: user.empId }]);
  return { reopened: true, wasReleased: v.Released === 'Y' };
}

/** The employee sees the review (and anonymized peer feedback) only after this. */
function releaseEval_(req, user) {
  var v = rows_('Evaluations').filter(function (x) { return x.EvalID === req.evalId; })[0];
  if (!v) fail_('Evaluation not found.');
  if (!managesEval_(user, v.EmpID)) fail_('Only HR or the direct supervisor can release this evaluation.');
  if (v.Status !== 'Final') fail_('Finish the evaluation (score every criterion) before releasing it.');
  if (v.Released === 'Y') fail_('Already released.');
  update_('Evaluations', v, { Released: 'Y', ReleasedAt: now_(), ReleasedBy: user.empId });
  rows_('PeerReviews').forEach(function (p) { if (p.EvalID === v.EvalID && p.Status === 'Requested') update_('PeerReviews', p, { Status: 'Closed' }); });
  if (evKind_(v.Type) === 'probation') people_().forEach(function (p) { if (p.EmpID === v.EmpID || p.EmpID === user.empId || !isActive_(p, today_()) || p.PortalRole === 'Disabled' || !hrReviewer_({ empId: p.EmpID, role: role_(p) }) || role_(p) !== 'Manager') return;
    try { notify_(p, 'Probation evaluation to review: ' + name_(emp_(v.EmpID)), 'Hi ' + p.FirstName + ',<br><br>' + user.name + ' finished and shared <b>' + name_(emp_(v.EmpID)) + '</b>’s new hire probation evaluation (recommendation: <b>' + (v.Recommendation || '—') + '</b>).<br><br>Review it and bring it to your manager for the decision: People Hub → To-do.'); } catch (x) { } });
  var e = emp_(v.EmpID), mail = notify_(e, 'Your ' + v.Type + ' evaluation is ready', 'Hi ' + e.FirstName + ',<br><br>Your <b>' + v.Type + '</b> evaluation is ready to read in People Hub. Please read it and acknowledge it.');
  return { emailed: mail };
}

function requestPeers_(req, user) {
  var v = rows_('Evaluations').filter(function (x) { return x.EvalID === req.evalId; })[0];
  if (!v) fail_('Save the evaluation as a draft first, then request peer feedback.');
  if (!managesEval_(user, v.EmpID)) fail_('Only HR or the direct supervisor can request peer feedback.');
  if (v.Released === 'Y') fail_('This evaluation is already released.');
  needOpen_(v.Type, user, v.EmpID, true);
  var have = {}; rows_('PeerReviews').forEach(function (p) { if (p.EvalID === v.EvalID) have[p.ReviewerID] = 1; });
  var add = [], skipped = [], subject = emp_(v.EmpID);
  (req.peerIds || []).forEach(function (pid) {
    var e; try { e = emp_(pid); } catch (x) { skipped.push(pid + ' (not found)'); return; }
    if (e.EmpID === v.EmpID) { skipped.push('the employee themself'); return; }
    if (e.EmpID === v.EvaluatorID || e.EmpID === subject.SupervisorID) { skipped.push(name_(e) + ' (evaluates or supervises them)'); return; }
    if (have[e.EmpID]) { skipped.push(name_(e) + ' (already asked)'); return; }
    if (noLogin_(e)) { skipped.push(name_(e) + ' (doesn’t log in)'); return; }
    add.push({ PeerID: id_('PR'), EvalID: v.EvalID, EmpID: v.EmpID, ReviewerID: e.EmpID, Status: 'Requested', RequestedAt: now_(), RequestedBy: user.empId });
    have[e.EmpID] = 1;
  });
  append_('PeerReviews', add);
  add.forEach(function (p) { try { var r = emp_(p.ReviewerID); notify_(r, 'Feedback request: ' + name_(subject), 'Hi ' + r.FirstName + ',<br><br>' + user.name + ' asked for your feedback on <b>' + name_(subject) +
    '</b> for their ' + v.Type + ' evaluation. It takes about five minutes. Your answers are not shown to ' + subject.FirstName + ' with your name.'); } catch (x) { } });
  return { requested: add.length, skipped: skipped };
}

/** People who can be asked for peer feedback: active, can log in. For HR and anyone who manages someone. */
function peerOptions_(req, user) {
  if (!can_(user, 'records') && !userIsSupervisor_(user.empId)) fail_('You don’t have access to that.');
  var t = today_(), v = req && req.evalId ? rows_('Evaluations').filter(function (x) { return x.EvalID === req.evalId; })[0] : null, skip = {};
  // Peers are colleagues: not the person, not who evaluates them, not their supervisor.
  skip[user.empId] = 1; if (v) { skip[v.EmpID] = 1; if (v.EvaluatorID) skip[v.EvaluatorID] = 1; try { var su = emp_(v.EmpID).SupervisorID; if (su) skip[su] = 1; } catch (x) { } }
  return people_().filter(function (e) { return isActive_(e, t) && !noLogin_(e) && e.PortalRole !== 'Disabled' && !skip[e.EmpID]; })
    .map(function (e) { var s = summary_(e, false); return { EmpID: e.EmpID, Name: s.Name, Position: s.Position, Department: s.Department }; })
    .sort(function (a, b) { return String(a.Department).localeCompare(String(b.Department)) || String(a.Name).localeCompare(String(b.Name)); });
}

function myFeedback_(req, user) {
  var t = today_();
  return rows_('PeerReviews').filter(function (p) { return p.ReviewerID === user.empId && p.PeerID && (p.Status === 'Requested' || p.Status === 'Submitted'); }).map(function (p) {
    var v = rows_('Evaluations').filter(function (x) { return x.EvalID === p.EvalID; })[0] || {}, o = clean_(p), e;
    try { e = summary_(emp_(p.EmpID), false); } catch (x) { e = { Name: p.EmpID }; }
    o.Name = e.Name; o.Position = e.Position; o.Type = v.Type || ''; o.PeriodFrom = v.PeriodFrom || ''; o.PeriodTo = v.PeriodTo || ''; o.Locked = v.Released === 'Y';
    o.Scores = scoresFor_(p.PeerID, v.Type); o.Criteria = criteria_(v.Type);
    return o;
  }).sort(function (a, b) { return (a.Status === 'Requested' ? 0 : 1) - (b.Status === 'Requested' ? 0 : 1) || (a.RequestedAt < b.RequestedAt ? 1 : -1); });
}

/* Self review (Quarterly, Semi-Annual and Annual): while a period is open, each office employee scores themselves on the same criteria
   their manager uses. Once submitted it's locked, and their manager and HR see it beside the manager's own scores. */
/* Monitoring (Admin and HR Manager): the office staff side by side, so it's easy to see who carries the most, who has nothing,
   who's slipping and who's doing well. Counts only, ranked; no limits or verdicts. Merchandisers aren't included. */
function monitoring_(req, user) {
  var t = today_(), y = t.slice(0, 4), d90 = addDays_(t, -90), d365 = addDays_(t, -365);
  var staff = people_().filter(function (e) { return !e._agency && isActive_(e, t) && !noLogin_(e); });
  var ids = {}; staff.forEach(function (e) { ids[e.EmpID] = e; });
  var nm = function (id) { try { return name_(emp_(id)); } catch (x) { return id || ''; } };
  var days = function (a, b) { return Math.round((Date.parse(String(b).slice(0, 10)) - Date.parse(String(a).slice(0, 10))) / 864e5); };
  var leave = rows_('LeaveRequests'), abs = rows_('Absences').filter(function (a) { return a.Reversed !== 'Y'; }), adj = rows_('PayAdjustments').filter(function (a) { return a.Reversed !== 'Y'; }), peers = rows_('PeerReviews'), evs = rows_('Evaluations').filter(function (v) { return v.EvalID; });
  var cases = rows_('Incidents').filter(function (c) { return c.CaseID; }), plan = []; try { plan = rows_('TrainingPlan'); } catch (x) { }
  var memos = [], acks = {}; try { memos = rows_('Memos').filter(function (m) { return m.MemoID; }); rows_('MemoAcks').forEach(function (a) { acks[a.MemoID + '|' + a.EmpID] = 1; }); } catch (x) { }
  var hist = {}; rows_('History').forEach(function (h) { if (isIso_(h.EffectiveDate)) (hist[h.EmpID] = hist[h.EmpID] || []).push(h); });
  var rel = {}; evs.forEach(function (v) { if (v.Status === 'Final' && v.Released === 'Y') rel[v.EvalID] = 1; });
  var reports = {}; staff.forEach(function (e) { if (e.SupervisorID) (reports[e.SupervisorID] = reports[e.SupervisorID] || []).push(e.EmpID); });
  var hol = holidays_(), probM = SN_('ProbationMonths'), recs = [];
  try { recs = docRecords_({ expiring: true }, user); } catch (x) { }
  var caseClock_ = function (c) { var start = String(c.IncidentDate || c.UpdatedAt).slice(0, 10), o = { Open: Math.max(0, days(start, t)), Where: '', Now: false, Since: '' };
    if (c.Stage === 'Reported') { o.Where = 'No notice to explain served yet'; o.Now = true; o.Since = start; }
    else if (c.Stage === 'NTE issued') { var late = isIso_(c.ExplanationDue) && c.ExplanationDue < t;
      o.Where = late ? 'Explanation was due ' + ld_(c.ExplanationDue) + ', none received' : 'Waiting on their explanation' + (isIso_(c.ExplanationDue) ? ', due ' + ld_(c.ExplanationDue) : ''); o.Now = late; o.Since = late ? c.ExplanationDue : String(c.NoticeSentAt || c.NTEDate).slice(0, 10); }
    else if (c.Stage === 'Explanation received') { var hr = c.HearingRequested === 'Y' && !c.HearingDate, inAt = String(c.ExplanationDate || c.ExplainedAt).slice(0, 10);
      o.Where = hr ? 'They asked for a hearing; none set yet' : c.HearingDate && c.HearingDate > t ? 'Hearing on ' + ld_(c.HearingDate) : 'Explanation in, no decision yet'; o.Now = !(c.HearingDate && c.HearingDate > t); o.Since = inAt; }
    else if (c.Stage === 'Decided') { o.Where = 'Decision served (' + (c.Decision || 'decided') + '), case not closed'; o.Since = String(c.DecisionSentAt || c.DecisionDate).slice(0, 10); }
    o.Waiting = isIso_(o.Since) ? Math.max(0, days(o.Since, t)) : o.Open; return o; };
  var rows = staff.map(function (e) {
    var id = e.EmpID, s = summary_(e, false), o = { EmpID: id, Name: name_(e), Department: s.Department || '', Position: s.Position || '', Manager: e.SupervisorID ? nm(e.SupervisorID) : '' };
    // Peer reviews: what they've been asked to give, and what came in for them.
    var mine = peers.filter(function (p) { return p.PeerID && p.ReviewerID === id && String(p.RequestedAt).slice(0, 4) === y; });
    var owed = mine.filter(function (p) { return p.Status === 'Requested' && !rel[p.EvalID]; });
    o.PeerAssigned = mine.length; o.PeerDone = mine.filter(function (p) { return p.Status === 'Submitted'; }).length; o.PeerOwed = owed.length;
    o.PeerOldest = owed.length ? Math.max.apply(null, owed.map(function (p) { return days(p.RequestedAt, t); })) : '';
    // Scores: the latest finished evaluation, the one before it, and the self review that goes with it.
    var fin = evs.filter(function (v) { return v.EmpID === id && v.Status === 'Final' && v.OverallScore !== '' && isIso_(v.EvalDate); }).sort(function (a, b) { return a.EvalDate < b.EvalDate ? 1 : -1; });
    var last = fin[0];
    if (last) {
      o.EvalType = last.Type; o.EvalDate = last.EvalDate; o.Score = +last.OverallScore; o.Rating = last.Rating || ''; o.Max = scheme_(criteria_(last.Type)) === 'sections' ? 10 : 5;
      o.Change = fin[1] && fin[1].OverallScore !== '' && (scheme_(criteria_(fin[1].Type)) === 'sections') === (o.Max === 10) ? r2_(o.Score - +fin[1].OverallScore) : '';
      var sf = selfFor_(last); o.SelfScore = sf && sf.Status === 'Submitted' && sf.OverallScore !== '' ? +sf.OverallScore : '';
      var pr = peers.filter(function (p) { return p.EvalID === last.EvalID; });
      o.PeerAsked = pr.length; o.PeerIn = pr.filter(function (p) { return p.Status === 'Submitted'; }).length;
    }
    // Leave this year.
    var lv = leave.filter(function (r) { return r.EmpID === id && String(r.StartDate).slice(0, 4) === y; }), ap = lv.filter(function (r) { return r.Status === 'Approved'; });
    var used = function (c) { return r2_(sum_(ap.filter(function (r) { return r.LeaveCode === c; }), function (r) { return num_(r.Days, 0); })); };
    o.VLUsed = used('VL'); o.SLUsed = used('SL'); o.LWOP = used('LWOP');
    o.OtherUsed = r2_(sum_(ap.filter(function (r) { return ['VL', 'SL', 'LWOP'].indexOf(r.LeaveCode) < 0; }), function (r) { return num_(r.Days, 0); }));
    o.Pending = r2_(sum_(lv.filter(function (r) { return r.Status === 'Pending'; }), function (r) { return num_(r.Days, 0); }));
    o.LateFiled = lv.filter(function (r) { return r.LateNotice === 'Y'; }).length;
    var bal = []; try { bal = balances_(e, t); } catch (x) { }
    var over = bal.filter(function (b) { return b.RequiresBalance && num_(b.Available, 0) < 0; });
    o.Over = over.length ? r2_(sum_(over, function (b) { return -num_(b.Available, 0); })) : 0; o.OverWhat = over.map(function (b) { return b.Name; }).join(', ');
    o.Unused = r2_(sum_(bal.filter(function (b) { return b.Code === 'VL' || b.Code === 'SL'; }), function (b) { return Math.max(0, num_(b.Available, 0)); }));
    // Sick Leave days right before or after a day off or a holiday.
    var near = 0; ap.filter(function (r) { return r.LeaveCode === 'SL'; }).forEach(function (r) { workDates_(e, r.StartDate, r.EndDate || r.StartDate).forEach(function (d) {
      var pv = addDays_(d, -1), nx = addDays_(d, 1); if (!workDates_(e, pv, pv).length || !workDates_(e, nx, nx).length) near++; }); });
    o.SLNear = near;
    // Attendance: this year and the last 90 days.
    var ab = abs.filter(function (a) { return a.EmpID === id && isIso_(a.Date) && a.Date.slice(0, 4) === y; });
    var k = function (kind, from) { var l = ab.filter(function (a) { return a.Kind === kind && (!from || a.Date >= from); }); return { n: l.length, m: sum_(l, function (a) { return num_(a.Minutes, 0); }) }; };
    var A = k('Absent'), L = k('Late'), U = k('Undertime'), A9 = k('Absent', d90), L9 = k('Late', d90), U9 = k('Undertime', d90);
    o.Absent = A.n; o.Late = L.n; o.LateMin = L.m; o.Under = U.n; o.UnderMin = U.m; o.Absent90 = A9.n; o.Late90 = L9.n; o.Under90 = U9.n;
    // Overtime and work on holidays or days off (hours).
    var ot = adj.filter(function (a) { return a.EmpID === id && isIso_(a.From) && a.From.slice(0, 4) === y && TIMED_.indexOf(a.Type) >= 0; });
    var hrs = function (l) { return r2_(sum_(l, function (a) { return num_(a.Hours, 0); })); };
    o.OTHours = hrs(ot.filter(function (a) { return a.Type === 'ot'; })); o.OT90 = hrs(ot.filter(function (a) { return a.Type === 'ot' && a.From >= d90; }));
    o.OTPay = r2_(sum_(ot.filter(function (a) { return a.Type === 'ot'; }), function (a) { return num_(a.Amount, 0); }));
    o.OffDayHours = hrs(ot.filter(function (a) { return a.Type !== 'ot'; }));
    // Cases in the last 12 months.
    var cs = cases.filter(function (c) { return c.EmpID === id && String(c.IncidentDate || c.UpdatedAt).slice(0, 10) >= d365; });
    o.Cases = cs.length; o.CasesOpen = cs.filter(function (c) { return c.Stage !== 'Closed'; }).length; o.Notices = cs.filter(function (c) { return c.NoticeSentAt || c.NTEDate; }).length;
    o.Decisions = cs.map(function (c) { return c.Decision; }).filter(Boolean).join(', ');
    // The oldest open case (any age) and where it's stuck.
    var oc = cases.filter(function (c) { return c.EmpID === id && c.Stage !== 'Closed'; }).map(caseClock_).sort(function (a, b) { return b.Open - a.Open; });
    o.CaseStage = oc.length ? oc[0].Where : ''; o.CaseDaysOpen = oc.length ? oc[0].Open : '';
    // Probation: the date they become regular by law (ProbationMonths from hire), until a regularization date is recorded.
    o.ProbationEnds = ''; o.ProbationDaysLeft = '';
    if (e.HireDate && /probation/i.test(e.EmploymentStatus || '') && !e.RegularizationDate) { o.ProbationEnds = addMonths_(e.HireDate, probM); o.ProbationDaysLeft = days(t, o.ProbationEnds); }
    // 201 file and records.
    var f2 = file201Of_(e, t), miss = f2.Items.filter(function (i) { return i.State === 'Missing'; }).map(function (i) { return i.Item; });
    o.Missing201 = miss.length; o.Missing201What = miss.join(', ');
    var rx = recs.filter(function (r) { return r.EmpID === id; });
    o.RecordsExpired = rx.filter(function (r) { return r.State !== 'Expiring'; }).length; o.RecordsExpiring = rx.filter(function (r) { return r.State === 'Expiring'; }).length;
    // Not acknowledged: memos meant for them, and released evaluations.
    o.MemosUnread = memos.filter(function (m) { return m.Kind === 'Memo' && memoFor_(m, e) && !acks[m.MemoID + '|' + id] && String(m.PostedAt).slice(0, 10) >= (e.HireDate || ''); }).length;
    o.EvalsUnacked = evs.filter(function (v) { return v.EmpID === id && rel[v.EvalID] && !v.AcknowledgedAt; }).length;
    // Training past its due date.
    o.TrainingOverdue = plan.filter(function (p) { return p.EmpID === id && isIso_(p.DueDate) && p.DueDate < t && !/complet|done|passed/i.test(p.Status || '') && !p.CompletedDate; }).length;
    // Time since the last raise or role change.
    var h = (hist[id] || []).sort(function (a, b) { return a.EffectiveDate < b.EffectiveDate ? -1 : 1; }), lastCh = '', what = '';
    for (var i = 1; i < h.length; i++) { var a0 = h[i - 1], b0 = h[i];
      if (num_(b0.BasicRate, 0) > num_(a0.BasicRate, 0)) { lastCh = b0.EffectiveDate; what = 'Raise'; }
      else if (b0.Position !== a0.Position || b0.Level !== a0.Level) { lastCh = b0.EffectiveDate; what = 'Role change'; } }
    var since = lastCh || e.HireDate || (h[0] || {}).EffectiveDate || '';
    o.LastMove = lastCh; o.LastMoveWhat = lastCh ? what : 'None since hire'; o.MonthsSince = since ? Math.max(0, Math.floor(days(since, t) / 30.44)) : '';
    // Managers: how quickly they act on their team's leave, what's waiting on them, and evaluations they haven't finished.
    var team = reports[id] || [];
    if (team.length) {
      var acted = leave.filter(function (r) { return team.indexOf(r.EmpID) >= 0 && String(r.FiledAt).slice(0, 4) === y && ((r.MgrBy === id && r.MgrAt) || (r.DecidedBy === id && r.DecidedAt && !r.MgrAt)); });
      var waits = acted.map(function (r) { return Math.max(0, days(r.FiledAt, r.MgrBy === id ? r.MgrAt : r.DecidedAt)); });
      o.Team = team.length; o.LeaveActed = acted.length; o.AvgDaysToAct = waits.length ? r2_(sum_(waits, function (x) { return x; }) / waits.length) : '';
      o.LeaveWaiting = leave.filter(function (r) { return team.indexOf(r.EmpID) >= 0 && r.Status === 'Pending' && leaveTurn_({ empId: id, role: role_(e) }, r); }).length;
      o.EvalsUnfinished = evs.filter(function (v) { return team.indexOf(v.EmpID) >= 0 && (v.Status === 'Open' || v.Status === 'Draft') && (v.EvaluatorID === id || !v.EvaluatorID); }).length;
    }
    return o;
  });
  var depts = []; rows.forEach(function (r) { if (r.Department && depts.indexOf(r.Department) < 0) depts.push(r.Department); });
  // What needs someone now (facts, not limits): sorted with the longest-waiting first.
  var items = [], add = function (pri, kind, id, detail, d, date) { var p = ids[id]; if (!p) return; var r = rows.filter(function (x) { return x.EmpID === id; })[0] || {};
    items.push({ Priority: pri, Kind: kind, EmpID: id, Name: r.Name || nm(id), Department: r.Department || '', Detail: detail, Days: d === undefined ? '' : d, Date: date || '' }); };
  rows.forEach(function (r) { if (+r.Over) add('now', 'Over leave allocation', r.EmpID, r.OverWhat + ': ' + r.Over + (+r.Over === 1 ? ' day' : ' days') + ' below zero. Extra days should be unpaid.'); });
  var types = leaveNames_();
  leave.filter(function (r) { return r.Status === 'Pending' && ids[r.EmpID]; }).forEach(function (r) {
    var e = ids[r.EmpID], st = leaveStage_(r, e), who = st === 'Manager' ? (e.SupervisorID ? nm(e.SupervisorID) : 'their manager') : 'HR';
    add(st === 'HR' ? 'now' : 'next', 'Leave waiting on ' + (st === 'HR' ? 'HR' : 'a manager'), r.EmpID, (types[r.LeaveCode] || r.LeaveCode) + ', ' + ld_(r.StartDate) + (r.EndDate && r.EndDate !== r.StartDate ? ' to ' + ld_(r.EndDate) : '') + ' · waiting on ' + who, Math.max(0, days(r.FiledAt, t)), String(r.StartDate)); });
  var cn = {}; try { rows_('Courses').forEach(function (c) { cn[c.CourseID] = c.Title; }); } catch (x) { }
  plan.forEach(function (p) { if (ids[p.EmpID] && isIso_(p.DueDate) && p.DueDate < t && !/complet|done|passed/i.test(p.Status || '') && !p.CompletedDate) add('now', 'Training past due', p.EmpID, (cn[p.CourseID] || 'A course') + ' was due ' + ld_(p.DueDate), days(p.DueDate, t), p.DueDate); });
  var w = evalWindow_(), closed = function (v) { var k = evKind_(v.Type); return PERIOD_KINDS_.indexOf(k) >= 0 && !w.byType[k]; };
  evs.filter(function (v) { return ids[v.EmpID] && (v.Status === 'Open' || v.Status === 'Draft'); }).forEach(function (v) {
    var who = v.EvaluatorID ? nm(v.EvaluatorID) : (ids[v.EmpID].SupervisorID ? nm(ids[v.EmpID].SupervisorID) : 'the manager');
    add(closed(v) ? 'now' : 'next', 'Evaluation not finished', v.EmpID, v.Type + (v.Status === 'Open' ? ', not started' : ', in draft') + ' · ' + who + (closed(v) ? ' · the period has closed' : ''), isIso_(v.EvalDate) ? days(v.EvalDate, t) : ''); });
  evs.filter(function (v) { return probStage_(v) === 'HR' || probStage_(v) === 'Decide'; }).forEach(function (v) { if (!ids[v.EmpID]) return;
    add('now', probStage_(v) === 'HR' ? 'Probation to review (HR)' : 'Probation decision needed', v.EmpID, probStage_(v) === 'HR' ? 'Released ' + ld_(String(v.ReleasedAt).slice(0, 10)) + '. HR reviews and endorses it.' : 'Waiting on ' + nm(v.DecideBy) + ' to decide.', days(String(v.HRReviewAt || v.ReleasedAt).slice(0, 10), t)); });
  rows.forEach(function (r) {
    if (r.PeerOwed) add('next', 'Peer reviews owed', r.EmpID, r.PeerOwed + ' to give, oldest asked ' + r.PeerOldest + (r.PeerOldest === 1 ? ' day' : ' days') + ' ago', r.PeerOldest);
    if (r.Missing201) add('now', '201 file incomplete', r.EmpID, 'Missing: ' + r.Missing201What);
    if (r.MemosUnread || r.EvalsUnacked) add('next', 'Not acknowledged', r.EmpID, [r.MemosUnread ? r.MemosUnread + (r.MemosUnread === 1 ? ' memo' : ' memos') : '', r.EvalsUnacked ? r.EvalsUnacked + (r.EvalsUnacked === 1 ? ' evaluation' : ' evaluations') : ''].filter(Boolean).join(' and '));
  });
  cases.filter(function (c) { return ids[c.EmpID] && c.Stage !== 'Closed'; }).forEach(function (c) { var k = caseClock_(c);
    add(k.Now ? 'now' : 'next', k.Now ? 'Case waiting on HR' : c.Stage === 'Decided' ? 'Case decided, not closed' : 'Case waiting on the employee', c.EmpID,
      (c.Category || 'Case') + ' · ' + k.Where + ' · open ' + k.Open + ' day' + (k.Open === 1 ? '' : 's'), k.Waiting, c.IncidentDate); });
  rows.forEach(function (r) { if (r.ProbationEnds === '' || r.ProbationDaysLeft > 45) return; var left = r.ProbationDaysLeft;
    add('now', left < 0 ? 'Probation past 6 months' : 'Probation ending', r.EmpID, (left < 0 ? 'Became regular by law on ' : 'Regular by law on ') + ld_(r.ProbationEnds) + ' unless probation is ended before then. Hired ' + ld_(ids[r.EmpID].HireDate) + '.', left, r.ProbationEnds); });
  recs.forEach(function (x) { if (!ids[x.EmpID]) return; var exp = x.State === 'Expiring';
    add(exp ? 'next' : 'now', exp ? 'Record expiring' : 'Record expired or missing', x.EmpID, x.DocType + (x.ExpiryDate ? (exp ? ' expires ' : ' expired ') + ld_(x.ExpiryDate) : ' not on file'), x.ExpiryDate ? Math.abs(days(t, x.ExpiryDate)) : '', x.ExpiryDate || ''); });
  PERIOD_KINDS_.forEach(function (k) { var p = w.byType[k]; if (!p) return; var sent = {}; selfRows_().forEach(function (x) { if (x.PeriodID === p.PeriodID && x.Type === k && x.Status === 'Submitted') sent[x.EmpID] = 1; });
    staff.forEach(function (e) { if (!sent[e.EmpID] && selfEligible_(e)) add('next', 'Self review not sent', e.EmpID, k + ' · ' + p.Name + ' closes ' + ld_(p.Closes), days(t, p.Closes), p.Closes); }); });
  var LEFT = { 'Probation ending': 1, 'Record expiring': 1, 'Self review not sent': 1 };
  items.forEach(function (x) { if (LEFT[x.Kind]) x.Left = 'Y'; if (x.Kind === 'Probation past 6 months') { x.Days = Math.abs(x.Days); } });
  var urg = function (x) { return x.Days === '' ? -1 : x.Left ? 100000 - x.Days : +x.Days; };
  items.sort(function (a, b) { return (a.Priority === b.Priority ? 0 : a.Priority === 'now' ? -1 : 1) || (urg(b) - urg(a)); });
  return { year: y, asOf: t, people: rows, departments: depts.sort(), items: items };
}
/* The Monitoring report: the same people, plus one row per record (leave, attendance, overtime, peer reviews, evaluations) so it can be pivoted in Excel. */
function monitoringExport_(req, user) {
  var m = monitoring_(req, user), y = m.year, ids = {}; m.people.forEach(function (p) { ids[p.EmpID] = p; });
  var nm = function (id) { return (ids[id] || {}).Name || (function () { try { return name_(emp_(id)); } catch (x) { return id || ''; } })(); };
  var dep = function (id) { return (ids[id] || {}).Department || ''; }, types = leaveNames_(), pay = can_(user, 'pay');
  var leave = rows_('LeaveRequests').filter(function (r) { return ids[r.EmpID] && String(r.StartDate).slice(0, 4) === y; }).map(function (r) {
    return { Employee: nm(r.EmpID), Department: dep(r.EmpID), Type: types[r.LeaveCode] || r.LeaveCode, Start: r.StartDate, End: r.EndDate || r.StartDate, Month: String(r.StartDate).slice(0, 7), Days: num_(r.Days, 0), Status: r.Status,
      Filed: String(r.FiledAt).slice(0, 10), LateFiling: r.LateNotice === 'Y' ? 'Yes' : '', SplitLeave: r.GroupID ? 'Yes' : '', ReturnDate: r.ReturnDate || '' }; });
  var att = rows_('Absences').filter(function (a) { return ids[a.EmpID] && a.Reversed !== 'Y' && isIso_(a.Date) && a.Date.slice(0, 4) === y; }).map(function (a) {
    return { Employee: nm(a.EmpID), Department: dep(a.EmpID), Date: a.Date, Month: a.Date.slice(0, 7), Kind: a.Kind, Minutes: num_(a.Minutes, 0), Notes: a.Notes || '' }; });
  var lab = { ot: 'Overtime', regular: 'Regular holiday work', special: 'Special day work', rest: 'Day-off work' };
  var ot = rows_('PayAdjustments').filter(function (a) { return ids[a.EmpID] && a.Reversed !== 'Y' && isIso_(a.From) && a.From.slice(0, 4) === y && TIMED_.indexOf(a.Type) >= 0; }).map(function (a) {
    var o = { Employee: nm(a.EmpID), Department: dep(a.EmpID), Date: a.From, Month: a.From.slice(0, 7), Kind: lab[a.Type] || a.Type, Hours: num_(a.Hours, 0) }; if (pay) o.Amount = num_(a.Amount, 0); return o; });
  var evIdx = {}; rows_('Evaluations').forEach(function (v) { evIdx[v.EvalID] = v; });
  var peer = rows_('PeerReviews').filter(function (p) { return p.PeerID && (ids[p.ReviewerID] || ids[p.EmpID]) && String(p.RequestedAt).slice(0, 4) === y; }).map(function (p) {
    return { Reviewer: nm(p.ReviewerID), ReviewerDepartment: dep(p.ReviewerID), For: nm(p.EmpID), Evaluation: (evIdx[p.EvalID] || {}).Type || '', Requested: String(p.RequestedAt).slice(0, 10), Status: p.Status, Submitted: String(p.SubmittedAt || '').slice(0, 10) }; });
  var ev = rows_('Evaluations').filter(function (v) { return v.EvalID && ids[v.EmpID] && v.Status === 'Final'; }).map(function (v) { var sf = selfFor_(v);
    return { Employee: nm(v.EmpID), Department: dep(v.EmpID), Type: v.Type, Date: v.EvalDate, Month: String(v.EvalDate).slice(0, 7), ManagerScore: v.OverallScore === '' ? '' : +v.OverallScore,
      SelfScore: sf && sf.Status === 'Submitted' && sf.OverallScore !== '' ? +sf.OverallScore : '', Rating: v.Rating || '', Recommendation: v.Recommendation || '', Released: v.Released === 'Y' ? 'Yes' : '', Acknowledged: v.AcknowledgedAt ? 'Yes' : '' }; });
  // Cases (no descriptions or notes: those stay in Cases) and records, all open or not, for the people on the page.
  var cs = can_(user, 'cases') ? rows_('Incidents').filter(function (c) { return c.CaseID && ids[c.EmpID]; }).map(function (c) {
    var open = c.Stage !== 'Closed', st = String(c.IncidentDate || c.UpdatedAt).slice(0, 10);
    return { Employee: nm(c.EmpID), Department: dep(c.EmpID), Category: c.Category || '', Stage: c.Stage, Incident: c.IncidentDate || '', Month: String(c.IncidentDate || '').slice(0, 7), NoticeServed: String(c.NoticeSentAt || c.NTEDate || '').slice(0, 10),
      ExplanationDue: c.ExplanationDue || '', ExplanationIn: String(c.ExplanationDate || c.ExplainedAt || '').slice(0, 10), HearingAsked: c.HearingRequested === 'Y' ? 'Yes' : '', Hearing: c.HearingDate || '', Decision: c.Decision || '',
      DecisionServed: String(c.DecisionSentAt || '').slice(0, 10), DaysOpen: open && isIso_(st) ? Math.max(0, Math.round((Date.parse(m.asOf) - Date.parse(st)) / 864e5)) : '' }; }) : [];
  var recs = [], warn = addDays_(m.asOf, SN_('ExpiryWarningDays')); m.people.forEach(function (p) { try { file201Of_(emp_(p.EmpID), m.asOf).Items.forEach(function (i) { recs.push({ Employee: p.Name, Department: p.Department, Item: i.Item, State: i.State === 'On file' && i.Expiry && i.Expiry <= warn ? 'Expiring' : i.State, Expires: i.Expiry || '' }); }); } catch (x) { } });
  return Object.assign(m, { leave: leave, attendance: att, overtime: ot, peers: peer, evals: ev, cases: cs, records: recs, pay: pay });
}

function selfEligible_(e) { return !noLogin_(e) && isActive_(e, today_()) && !/probation/i.test(e.EmploymentStatus || '') && e.PortalRole !== 'Disabled'; }
function selfRows_() { try { return rows_('SelfReviews').filter(function (x) { return x.SelfID; }); } catch (x) { return []; } }
function selfOut_(x, type) {
  var crit = criteria_(type || x.Type), sc = {}; try { sc = JSON.parse(x.Scores || '{}'); } catch (y) { }
  return { SelfID: x.SelfID || '', PeriodID: x.PeriodID, Type: x.Type || type, Status: x.Status || '', SubmittedAt: x.SubmittedAt || '', OverallScore: x.OverallScore === undefined ? '' : x.OverallScore, Rating: x.Rating || '',
    Strengths: x.Strengths || '', Improvements: x.Improvements || '', Goals: x.Goals || '',
    Scores: crit.map(function (c) { var v = sc[c.Code] || {}; return { Code: c.Code, Criterion: c.Criterion, Score: v.s === undefined ? '' : v.s, Comment: v.c || '' }; }) };
}
function mySelf_(req, user) {
  var e = emp_(user.empId), w = evalWindow_(), mine = selfRows_().filter(function (x) { return x.EmpID === e.EmpID; }), open = [];
  if (selfEligible_(e)) PERIOD_KINDS_.forEach(function (k) { var p = w.byType[k]; if (!p) return;
    var x = mine.filter(function (r) { return r.PeriodID === p.PeriodID && r.Type === k; })[0];
    open.push(Object.assign(selfOut_(x || { PeriodID: p.PeriodID, Type: k }, k), { PeriodName: p.Name, Opens: p.Opens, Closes: p.Closes })); });
  var openIds = open.map(function (o) { return o.PeriodID + k_(o.Type); });
  var past = mine.filter(function (x) { return x.Status === 'Submitted' && openIds.indexOf(x.PeriodID + k_(x.Type)) < 0; }).map(function (x) { var p = periodRows_().filter(function (q) { return q.PeriodID === x.PeriodID; })[0] || {}; return Object.assign(selfOut_(x), { PeriodName: p.Name || '' }); })
    .sort(function (a, b) { return a.SubmittedAt < b.SubmittedAt ? 1 : -1; });
  return { open: open, past: past, eligible: selfEligible_(e) };
}
function k_(t) { return '|' + t; }
function saveSelf_(req, user) {
  var e = emp_(user.empId), type = PERIOD_KINDS_.indexOf(req.type) >= 0 ? req.type : '';
  if (!type) fail_('Pick the review.');
  if (!selfEligible_(e)) fail_('Self reviews are for regular office staff.');
  var p = evalWindow_().byType[type]; if (!p || p.PeriodID !== req.periodId) fail_(type + ' reviews are closed right now.');
  var x = selfRows_().filter(function (r) { return r.EmpID === e.EmpID && r.PeriodID === p.PeriodID && r.Type === type; })[0];
  if (x && x.Status === 'Submitted') fail_('You already submitted this self review. It’s locked.');
  var crit = criteria_(type), scores = req.scores || {}, flat = {}, keep = {};
  crit.forEach(function (c) { var v = scores[c.Code] || {}, sv = v.score === undefined ? v : v.score;
    if (sv === '' || sv === null || sv === undefined || (typeof sv === 'object')) { if (req.submit) fail_('Score every criterion before submitting (' + c.Criterion + ').'); return; }
    sv = +sv; if (!(sv >= 1 && sv <= 5)) fail_('Scores must be 1–5.'); flat[c.Code] = sv; keep[c.Code] = { s: sv, c: String(v.comment || '').slice(0, 500) }; });
  if (req.submit && !String(req.strengths || '').trim()) fail_('Add at least one strength.');
  var sc = scoreEval_(crit, flat);
  var row = { PeriodID: p.PeriodID, Type: type, EmpID: e.EmpID, Status: req.submit ? 'Submitted' : 'Draft', SubmittedAt: req.submit ? now_() : '', UpdatedAt: now_(),
    OverallScore: Object.keys(flat).length ? sc.overall : '', Rating: Object.keys(flat).length === crit.length ? sc.rating : '', Scores: JSON.stringify(keep),
    Strengths: String(req.strengths || '').slice(0, 1500), Improvements: String(req.improvements || '').slice(0, 1500), Goals: String(req.goals || '').slice(0, 1500) };
  if (x) update_('SelfReviews', x, row); else { row.SelfID = id_('SR'); append_('SelfReviews', [row]); }
  if (req.submit && e.SupervisorID) { try { var sup = emp_(e.SupervisorID); notify_(sup, name_(e) + ' sent their self review', 'Hi ' + sup.FirstName + ',<br><br>' + name_(e) + ' submitted their ' + type + ' self review (' + p.Name + '). You’ll see their scores beside yours when you write their evaluation.'); } catch (y) { } }
  return { status: row.Status, SelfID: row.SelfID || x.SelfID };
}
/** The self review that goes with a manager's evaluation: same person and type, from the period the evaluation falls in (or the open one). */
function selfFor_(ev) {
  var k = evKind_(ev.Type); if (PERIOD_KINDS_.indexOf(k) < 0) return null;
  var when = isIso_(ev.EvalDate) ? ev.EvalDate : today_(), ps = periodRows_().filter(function (p) { return isIso_(p.Opens) && isIso_(p.Closes) && when >= p.Opens && when <= p.Closes; }).map(function (p) { return p.PeriodID; });
  var list = selfRows_().filter(function (x) { return x.EmpID === ev.EmpID && x.Type === k && x.Status === 'Submitted'; });
  var x = list.filter(function (r) { return ps.indexOf(r.PeriodID) >= 0; })[0];
  return x ? selfOut_(x, k) : { Status: 'Missing' };
}
function submitPeer_(req, user) {
  var p = rows_('PeerReviews').filter(function (x) { return x.PeerID === req.peerId; })[0];
  if (!p || p.ReviewerID !== user.empId) fail_('Feedback request not found.');
  var v = rows_('Evaluations').filter(function (x) { return x.EvalID === p.EvalID; })[0] || {};
  if (v.Released === 'Y' || p.Status === 'Closed') fail_('This evaluation was already released, so feedback is closed.');
  if (req.decline) { update_('PeerReviews', p, { Status: 'Declined', SubmittedAt: now_() }); return true; }
  needOpen_(v.Type, user, v.EmpID, true);
  var crit = criteria_(v.Type), scores = req.scores || {};
  crit.forEach(function (c) { var s = scores[c.Code]; if (s === undefined || s === '' || !(+s >= 1 && +s <= 5)) fail_('Score every criterion from 1 to 5 (' + c.Criterion + ').'); });
  if (!String(req.strengths || '').trim()) fail_('Add at least one strength.');
  update_('PeerReviews', p, { Status: 'Submitted', SubmittedAt: now_(), Strengths: String(req.strengths).slice(0, 1500), Improvements: String(req.improvements || '').slice(0, 1500) });
  rewrite_('EvalScores', function (s) { return s.EvalID !== p.PeerID; }, crit.map(function (c) { return { EvalID: p.PeerID, Code: c.Code, Score: +scores[c.Code], Comment: '' }; }));
  return true;
}

/* New Hire Probation, after the manager releases it: the HR Manager reviews it and endorses it to their own manager,
   who decides the next step (regularize, extend probation, or end it). HR then carries the decision out (the follow-up).
   The employee never sees HR's note or the decision here; HR tells them. */
var PROB_DECISIONS = ['Regularize', 'Extend probation', 'End/terminate probationary period'];
var EV_FLOW_ = ['HRReviewBy', 'HRReviewAt', 'HRNote', 'DecideBy', 'Decision', 'DecisionAt', 'DecisionBy', 'DecisionNote', 'DecisionExtendTo'];
function probStage_(v) { if (evKind_(v.Type) !== 'probation' || v.Status !== 'Final' || v.Released !== 'Y') return ''; return !v.HRReviewAt ? 'HR' : !v.Decision ? 'Decide' : 'Decided'; }
function hrReviewer_(user) { return user.role === 'Admin' || (user.role === 'Manager' && can_(user, 'evals')); }
function probDecider_(user) {
  var me; try { me = emp_(user.empId); } catch (x) { return null; }
  if (!me.SupervisorID || me.SupervisorID === me.EmpID) return null;
  try { var s = emp_(me.SupervisorID); return isActive_(s, today_()) && s.PortalRole !== 'Disabled' ? s : null; } catch (x) { return null; }
}
function evRow_(id) { var v = rows_('Evaluations').filter(function (x) { return x.EvalID === id; })[0]; if (!v) fail_('Evaluation not found.'); return v; }
function endorseEval_(req, user) {
  var v = evRow_(req.evalId), st = probStage_(v);
  if (!hrReviewer_(user)) fail_('The HR Manager reviews probation evaluations.');
  if (st !== 'HR') fail_(st ? 'This was already endorsed.' : 'This isn’t a released probation evaluation.');
  if (v.EmpID === user.empId) fail_('Someone else reviews your own evaluation.');
  var boss = probDecider_(user); if (boss && boss.EmpID === v.EmpID) boss = null;
  var note = String(req.note || '').trim().slice(0, 1000), e = emp_(v.EmpID);
  ensureCols_('Evaluations', EV_FLOW_);
  update_('Evaluations', v, { HRReviewBy: user.empId, HRReviewAt: now_(), HRNote: note, DecideBy: boss ? boss.EmpID : user.empId });
  append_('ChangeLog', [{ ChangedAt: now_(), EmpID: v.EmpID, Field: 'Probation evaluation', OldValue: 'With HR', NewValue: 'Endorsed to ' + (boss ? name_(boss) : user.name), ChangedBy: user.empId }]);
  var mail = '';
  if (boss) mail = notify_(boss, 'Probation decision needed: ' + name_(e), 'Hi ' + boss.FirstName + ',<br><br>' + user.name + ' reviewed <b>' + name_(e) + '</b>’s new hire probation evaluation and is bringing it to you to decide the next step.' +
    '<br><br>Manager’s recommendation: <b>' + (v.Recommendation || '—') + '</b>' + (v.Recommendation === 'Extend probation' && v.ExtendTo ? ' (until ' + ld_(v.ExtendTo) + ')' : '') + '<br>Overall: ' + (v.OverallScore || '—') + (v.Rating ? ' · ' + v.Rating : '') +
    (note ? '<br>' + user.name + '’s note: ' + note.replace(/</g, '&lt;') : '') + '<br><br>Decide in People Hub: open your To-do.');
  return { endorsedTo: boss ? name_(boss) : user.name, self: !boss, emailed: mail };
}
function decideProb_(req, user) {
  var v = evRow_(req.evalId), st = probStage_(v), e = emp_(v.EmpID);
  if (st !== 'Decide') fail_(st === 'Decided' ? 'This was already decided.' : st === 'HR' ? 'The HR Manager reviews it first.' : 'This isn’t a probation evaluation waiting for a decision.');
  if (v.DecideBy !== user.empId && user.role !== 'Admin') { var dn = v.DecideBy; try { dn = name_(emp_(v.DecideBy)); } catch (x) { } fail_(dn + ' decides this one.'); }
  if (v.EmpID === user.empId) fail_('Someone else decides your own probation.');
  var d = String(req.decision || ''); if (PROB_DECISIONS.indexOf(d) < 0) fail_('Pick a decision.');
  var ext = '';
  if (d === 'Extend probation') {
    ext = String(req.extendTo || ''); if (!isIso_(ext)) fail_('Pick the date probation is extended to.');
    var cap = e.HireDate ? addMonths_(e.HireDate, 6) : '';
    if (cap && ext > cap) fail_('Probation can’t run past 6 months. The latest is ' + ld_(cap) + '.');
    if (ext <= today_()) fail_('Pick a date after today.');
  }
  var note = String(req.note || '').trim().slice(0, 1000);
  ensureCols_('Evaluations', EV_FLOW_);
  update_('Evaluations', v, { Decision: d, DecisionAt: now_(), DecisionBy: user.empId, DecisionNote: note, DecisionExtendTo: ext, FollowUp: '', FollowUpAt: '', FollowUpBy: '' });
  append_('ChangeLog', [{ ChangedAt: now_(), EmpID: v.EmpID, Field: 'Probation decision', OldValue: v.Recommendation || '', NewValue: d + (ext ? ' until ' + ext : ''), ChangedBy: user.empId }]);
  var next = d === 'Regularize' ? 'Record the regularization date on their profile.' : d === 'Extend probation' ? 'A follow-up probation evaluation comes due on ' + ld_(ext) + '.' : 'Record their last day on their profile. That starts offboarding.';
  var told = {};
  [v.HRReviewBy, v.EvaluatorID].forEach(function (id) { if (!id || told[id] || id === user.empId) return; told[id] = 1; try { var p = emp_(id);
    notify_(p, 'Probation decided: ' + name_(e), 'Hi ' + p.FirstName + ',<br><br>' + user.name + ' decided <b>' + name_(e) + '</b>’s probation: <b>' + d + (ext ? ' until ' + ld_(ext) : '') + '</b>.' + (note ? '<br>Note: ' + note.replace(/</g, '&lt;') : '') +
      '<br><br>Next: ' + next + (id === v.HRReviewBy ? ' HR lets ' + e.FirstName + ' know.' : '')); } catch (x) { } });
  return { decision: d, next: next };
}
function acknowledgeEval_(req, user) {
  var v = rows_('Evaluations').filter(function (x) { return x.EvalID === req.evalId; })[0];
  if (!v || v.EmpID !== user.empId || v.Status !== 'Final' || v.Released !== 'Y') fail_('Evaluation not found.');
  if (v.AcknowledgedAt) fail_('Already acknowledged.');
  update_('Evaluations', v, { AcknowledgedAt: now_(), EmployeeComment: String(req.comment || '').slice(0, 1000) });
  return true;
}

function evalReport_(req) {
  var from = isIso_(req.from) ? req.from : '0000-01-01', to = isIso_(req.to) ? req.to : '9999-12-31';
  var list = rows_('Evaluations').filter(function (v) {
    return v.EvalDate >= from && v.EvalDate <= to && (!req.type || v.Type === req.type) && (req.includeDrafts || v.Status === 'Final');
  }).map(evalFull_);
  var b5 = ['Outstanding', 'Exceeds Expectations', 'Meets Expectations', 'Needs Improvement', 'Unsatisfactory'], b10 = ['Exceeded Expectations', 'Met Expectations', 'Met Some Expectations', 'Needs Improvement'];
  var bands = req.type ? (scheme_(criteria_(req.type)) === 'sections' ? b10 : b5) : b5.concat(b10.filter(function (b) { return b5.indexOf(b) < 0; }));
  var dist = bands.map(function (b) { return { Rating: b, Count: list.filter(function (v) { return v.Rating === b; }).length }; });
  var crit = criteria_(req.type).map(function (c) {
    var s = []; list.forEach(function (v) { v.Scores.forEach(function (x) { if (x.Code === c.Code && x.Score !== '') s.push(+x.Score); }); });
    return { Code: c.Code, Criterion: c.Criterion, Average: s.length ? r2_(sum_(s) / s.length) : '' };
  });
  var byDept = groupBy_(list.filter(function (v) { return v.OverallScore !== ''; }), 'Department');
  var depts = Object.keys(byDept).sort().map(function (d) {
    return { Department: d || 'Unassigned', Count: byDept[d].length, Average: r2_(sum_(byDept[d], function (v) { return +v.OverallScore; }) / byDept[d].length) };
  });
  var levels = byLevel_(list.filter(function (v) { return v.OverallScore !== ''; })).map(function (g) {
    return { Level: g.Label, Count: g.Items.length, Average: r2_(sum_(g.Items, function (v) { return +v.OverallScore; }) / g.Items.length) };
  });
  var types = {}; rows_('Evaluations').forEach(function (v) { if (v.Type) types[v.Type] = 1; });
  return { levels: levels, rows: list.sort(function (a, b) { return (+b.OverallScore || 0) - (+a.OverallScore || 0); }), distribution: dist, criteria: crit, departments: depts,
    types: Object.keys(types).sort(), from: req.from || '', to: req.to || '', company: S_('CompanyName') };
}

// ===========================================================================
// TRAINING
// ===========================================================================

function courseMap_() { var m = {}; rows_('Courses').forEach(function (c) { if (c.CourseID) m[c.CourseID] = c; }); return m; }

function trainingItem_(t, cm, today) {
  var o = clean_(t), c = cm[t.CourseID] || {};
  o.Title = c.Title || t.CourseID; o.Category = c.Category || ''; o.Provider = c.Provider || ''; o.DurationHours = c.DurationHours === undefined ? '' : c.DurationHours;
  o.Overdue = ['Completed', 'Waived'].indexOf(t.Status) < 0 && isIso_(t.DueDate) && t.DueDate < today;
  o.DisplayStatus = o.Overdue ? 'Overdue' : (t.Status || 'Assigned');
  return o;
}

function training_(req, user) {
  var id = target_(req, user, 'training', true), cm = courseMap_(), t = today_();
  return rows_('TrainingPlan').filter(function (x) { return x.EmpID === id; }).map(function (x) { return trainingItem_(x, cm, t); })
    .sort(function (a, b) { return (a.Status === 'Completed') - (b.Status === 'Completed') || (a.DueDate < b.DueDate ? -1 : 1); });
}

function courses_() { return rows_('Courses').filter(function (c) { return c.CourseID; }).map(clean_); }

function trainingOverview_() {
  var cm = courseMap_(), t = today_(), names = {};
  people_().forEach(function (e) { names[e.EmpID] = summary_(e, false); });
  var items = rows_('TrainingPlan').filter(function (x) { return x.EmpID; }).map(function (x) {
    var o = trainingItem_(x, cm, t), s = names[x.EmpID] || {};
    o.Name = s.Name || x.EmpID; o.Department = s.Department || ''; o.Active = !!s.Active; o._ok = !!s.Active; if (o._ok) try { o._ok = !noLogin_(emp_(x.EmpID)); } catch (err) { o._ok = false; } return o;
  }).filter(function (o) { var k = o._ok; delete o._ok; return k; }); // office staff only: merchandisers have product training
  var byCourse = groupBy_(items, 'CourseID');
  var courses = Object.keys(cm).map(function (id) {
    var list = byCourse[id] || [];
    return { CourseID: id, Title: cm[id].Title, Category: cm[id].Category, Assigned: list.length,
      Completed: list.filter(function (i) { return i.Status === 'Completed'; }).length,
      Overdue: list.filter(function (i) { return i.Overdue; }).length };
  });
  return { courses: courses, items: items.sort(function (a, b) { return (b.Overdue - a.Overdue) || (a.DueDate < b.DueDate ? -1 : 1); }) };
}

function assignTraining_(req, user) {
  var c = courseMap_()[req.courseId];
  if (!c) fail_('Course not found.');
  var ids = (req.empIds || []).map(function (i) { return emp_(i).EmpID; });
  if (!ids.length) fail_('Pick at least one employee.');
  var t = today_(), due = isIso_(req.dueDate) ? req.dueDate : addDays_(t, num_(c.DefaultDueDays, 30));
  var open = {}; rows_('TrainingPlan').forEach(function (x) { if (x.CourseID === c.CourseID && x.Status !== 'Waived') open[x.EmpID] = x.Status; });
  var skipped = [], add = [];
  ids.forEach(function (id) {
    if (noLogin_(emp_(id))) { skipped.push(id + ' (merchandiser: product training instead)'); return; }
    if (open[id]) { skipped.push(id + ' (' + open[id] + ')'); return; }
    add.push({ ItemID: id_('TR'), EmpID: id, CourseID: c.CourseID, AssignedDate: t, DueDate: due, Status: 'Assigned', AssignedBy: user.empId });
  });
  append_('TrainingPlan', add);
  var emailed = add.filter(function (x) { return courseMail_(x, c) === 'sent'; }).length;
  return { assigned: add.length, skipped: skipped, emailed: emailed };
}

function assignRequired_(req, user) {
  var e = emp_(req.empId), s = summary_(e, false), t = today_();
  if (noLogin_(e)) return { assigned: 0 }; // courses are for the office staff; merchandisers have product training
  var have = {}; rows_('TrainingPlan').forEach(function (x) { if (x.EmpID === e.EmpID && x.Status !== 'Waived') have[x.CourseID] = 1; });
  var add = [];
  courses_().forEach(function (c) {
    var reqFor = String(c.RequiredFor || '').split(',').map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
    var hit = reqFor.indexOf('all') >= 0 || reqFor.indexOf(String(s.Department).toLowerCase()) >= 0 || reqFor.indexOf(String(s.Position).toLowerCase()) >= 0 || reqFor.indexOf(String(s.Level).toLowerCase()) >= 0;
    if (hit && !have[c.CourseID]) add.push({ ItemID: id_('TR'), EmpID: e.EmpID, CourseID: c.CourseID, AssignedDate: t,
      DueDate: addDays_(maxS_(t, e.HireDate), num_(c.DefaultDueDays, 30)), Status: 'Assigned', AssignedBy: user.empId });
  });
  append_('TrainingPlan', add);
  var cm = courseMap_(); add.forEach(function (x) { courseMail_(x, cm[x.CourseID] || {}); });
  return { assigned: add.length };
}

/** One email when a course is assigned, so the person knows it's there (it also shows on their Home, To-do and My training). */
function courseMail_(x, c) {
  try {
    var e = emp_(x.EmpID); if (noLogin_(e)) return 'level';
    var first = e.FirstName || name_(e).split(' ')[0], link = String(S_('PortalURL') || '').replace(/#.*$/, '') + '#/training';
    var bits = [c.Category, c.Provider, c.DurationHours ? c.DurationHours + (+c.DurationHours === 1 ? ' hour' : ' hours') : ''].filter(String).join(' · ');
    var html = '<p>Good day, ' + h_(first) + '!</p><p>HR assigned you a course in People Hub:</p>' +
      '<div style="border-left:4px solid #22A749;padding:2px 0 2px 16px;margin:20px 0"><div style="font-size:19px;font-weight:bold;color:#10213B;line-height:1.3">' + h_(c.Title || x.CourseID) + '</div>' +
      (bits ? '<div style="margin-top:6px;color:#6E6E6E">' + h_(bits) + '</div>' : '') +
      '<div style="margin-top:10px">Please finish it by <b>' + h_(ld_(x.DueDate)) + '</b>.</div>' + (c.Notes ? '<div style="margin-top:10px">' + h_(c.Notes).replace(/\n/g, '<br>') + '</div>' : '') + '</div>' +
      '<p>When you’re done, send HR your certificate or proof of completion.</p>' +
      '<p><a href="' + h_(link) + '" style="display:inline-block;background:#1B4DA0;color:#fff;text-decoration:none;font-weight:bold;padding:11px 22px;border-radius:999px">See my training</a></p><p>Thank you!</p>';
    return notify_(e, 'New course: ' + (c.Title || x.CourseID), html);
  } catch (err) { return 'error'; }
}
function updateTraining_(req, user) {
  var x = rows_('TrainingPlan').filter(function (i) { return i.ItemID === req.itemId; })[0];
  if (!x) fail_('Training item not found.');
  var ch = {}, f = req.fields || {};
  if (f.Status !== undefined) {
    if (['Assigned', 'In Progress', 'Completed', 'Waived'].indexOf(f.Status) < 0) fail_('Bad status.');
    ch.Status = f.Status;
    if (f.Status === 'Completed' && !isIso_(f.CompletedDate || x.CompletedDate)) ch.CompletedDate = today_();
  }
  if (f.CompletedDate !== undefined) { if (f.CompletedDate && !isIso_(f.CompletedDate)) fail_('Bad completion date.'); ch.CompletedDate = f.CompletedDate; }
  if (f.DueDate !== undefined) { if (!isIso_(f.DueDate)) fail_('Bad due date.'); ch.DueDate = f.DueDate; }
  ['Score', 'CertificateURL', 'Notes'].forEach(function (k) { if (f[k] !== undefined) ch[k] = f[k]; });
  update_('TrainingPlan', x, ch);
  return true;
}

// ===========================================================================
// DASHBOARD
// ===========================================================================

function dashboard_(req, user) {
  var t = today_(), soon = addDays_(t, 45), mo = t.slice(5, 7);
  var all = people_().filter(function (e) { return !e._agency; }), act = all.filter(function (e) { return isActive_(e, t); });
  var sums = act.map(function (e) { return summary_(e, false); });
  var count = function (k) { var m = {}; sums.forEach(function (s) { var v = s[k] || 'Unassigned'; m[v] = (m[v] || 0) + 1; }); return Object.keys(m).sort().map(function (x) { return { Label: x, Count: m[x] }; }); };
  var probMonths = SN_('ProbationMonths');
  var evals = rows_('Evaluations');
  var regularization = [], evalsDue = [];
  act.forEach(function (e) {
    if (!e.HireDate || !/probation/i.test(e.EmploymentStatus) || e.RegularizationDate) return;
    var due = addMonths_(e.HireDate, probMonths);
    if (due <= soon) regularization.push({ EmpID: e.EmpID, Name: name_(e), Due: due, Overdue: due < t });
    var d = addDays_(e.HireDate, 90), done = evals.some(function (v) { return v.EmpID === e.EmpID && evKind_(v.Type) === 'probation'; });
    if (!done && d <= addDays_(t, 14)) evalsDue.push({ EmpID: e.EmpID, Name: name_(e), Type: 'New Hire Probation', Due: d });
  });
  var lq = rows_('LeaveRequests');
  var onLeave = lq.filter(function (r) { return r.Status === 'Approved' && r.StartDate <= t && r.EndDate >= t; }).map(function (r) {
    var e = all.filter(function (p) { return p.EmpID === r.EmpID; })[0]; return { EmpID: r.EmpID, Name: e ? name_(e) : r.EmpID, LeaveCode: r.LeaveCode, Until: r.EndDate };
  });
  var cm = courseMap_(), actIds = {}; act.forEach(function (e) { actIds[e.EmpID] = name_(e); });
  var overdue = rows_('TrainingPlan').filter(function (x) { return actIds[x.EmpID] && ['Completed', 'Waived'].indexOf(x.Status) < 0 && isIso_(x.DueDate) && x.DueDate < t; })
    .map(function (x) { return { EmpID: x.EmpID, Name: actIds[x.EmpID], Title: (cm[x.CourseID] || {}).Title || x.CourseID, DueDate: x.DueDate }; });
  return {
    today: t, product: user.role === 'Training' ? productPulse_() : null, headcount: act.length, agency: people_().filter(function (e) { return e._agency && isActive_(e, t); }).length, byDepartment: count('Department'),
    byLevel: byLevel_(sums).map(function (g) { return { Label: g.Label, Count: g.Items.length }; }), byStatus: count('EmploymentStatus'),
    pendingLeave: can_(user, 'leave') ? lq.filter(function (r) { return r.Status === 'Pending' && decidable_(user)[r.EmpID] && leaveTurn_(user, r); }).length : null,
    onLeave: onLeave, regularization: regularization.sort(function (a, b) { return a.Due < b.Due ? -1 : 1; }),
    evalsDue: evalsDue.sort(function (a, b) { return a.Due < b.Due ? -1 : 1; }),
    trainingOverdue: overdue.sort(function (a, b) { return a.DueDate < b.DueDate ? -1 : 1; }),
    birthdays: act.filter(function (e) { return bmd_(e).slice(0, 2) === mo; })
      .map(function (e) { return { Name: name_(e), Day: bmd_(e) }; }).sort(function (a, b) { return a.Day < b.Day ? -1 : 1; }),
    anniversaries: act.filter(function (e) { return isIso_(e.HireDate) && e.HireDate.slice(5, 7) === mo && e.HireDate.slice(0, 4) < t.slice(0, 4); })
      .map(function (e) { return { Name: name_(e), Day: e.HireDate.slice(5), Years: +t.slice(0, 4) - +e.HireDate.slice(0, 4) }; }),
    noPassword: act.filter(function (e) { return !e.PasswordHash && !noLogin_(e); }).length,
    noDrive: act.filter(function (e) { return !e.DriveFolderURL; }).length,
    lastBackup: can_(user, 'records') ? S_('LastBackup') : null,
    coverage: can_(user, 'stores') && rows_('Stores').length ? (function () { var c = stores_({}); return { stores: c.totals.stores, staffed: c.totals.stores - c.totals.empty, uncovered: c.totals.short, gaps: c.totals.gapsToday, empty: c.empty, noSupervisor: c.noSupervisor.length, unassigned: c.unassigned.length, list: c.stores.filter(function (x) { return x.Gap > 0; }).slice(0, 6) }; })() : null,
    expiring: can_(user, 'records') ? docRecords_({ expiring: true }, user).slice(0, 8) : [],
    openTasks: can_(user, 'records') ? (function () { var l = tasks_({ all: true }, user); return { total: l.length, overdue: l.filter(function (x) { return x.Overdue; }).length }; })() : null,
    openCases: can_(user, 'cases') ? rows_('Incidents').filter(function (c) { return c.CaseID && c.Stage !== 'Closed' && c.Stage !== 'Decided'; }).length : null,
  };
}

// ===========================================================================
// SELF-SERVICE & HR DATA ENTRY (every change is written to ChangeLog)
// ===========================================================================

var SELF_FIELDS = ['Email', 'Mobile', 'Birthdate', 'Address', 'EmergencyContact', 'EmergencyPhone', 'TIN', 'SSS', 'PhilHealth', 'PagIBIG']; // bank details are kept outside the system
var HR_FIELDS = SELF_FIELDS.concat(['FirstName', 'MiddleName', 'LastName', 'Sex', 'EmploymentStatus', 'HireDate', 'RegularizationDate', 'SeparationDate',
  'SeparationReason', 'SupervisorID', 'DriveFolderURL', 'Notes']);
var DATE_FIELDS = { Birthdate: 1, HireDate: 1, RegularizationDate: 1, SeparationDate: 1, EffectiveDate: 1 };
/** Birthday as MM-DD. Birthdate is a full date, or --MM-DD when only the month and day are known (no age shown). */
function bmd_(e) { var b = String(e.Birthdate || '').trim(); return isIso_(b) ? b.slice(5, 10) : /^--\d\d-\d\d$/.test(b) ? b.slice(2) : ''; }

function cleanField_(k, v) {
  v = v === null || v === undefined ? '' : String(v).trim();
  if (v.length > 300) fail_(k + ' is too long.');
  if (DATE_FIELDS[k] && v && !isIso_(v) && !(k === 'Birthdate' && /^--\d\d-\d\d$/.test(v))) fail_(k + ' must be a valid date.');
  if ((k === 'ShiftStart' || k === 'ShiftEnd') && v) { var t = normTime_(v); if (!t) fail_(k + ' must be a time like 08:00.'); v = t; }
  if (k === 'Email' && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) fail_('Email doesn’t look right.');
  if (k === 'SupervisorID' && v) v = emp_(v).EmpID;
  if (k === 'EmploymentStatus' && v && DROPDOWNS.Employees.EmploymentStatus.indexOf(v) < 0) fail_('Pick an employment status from the list.');
  if (k === 'PortalRole' && v) { v = ROLE_SHEET_[v] || v; if (DROPDOWNS.Employees.PortalRole.indexOf(v) < 0) fail_('Unknown portal role.'); }
  return v;
}

function logChanges_(empId, before, after, by) {
  var rows = [];
  Object.keys(after).forEach(function (k) {
    var o = before[k] === undefined ? '' : String(before[k]), n = String(after[k]);
    if (o !== n) rows.push({ ChangedAt: now_(), EmpID: empId, Field: k, OldValue: o, NewValue: n, ChangedBy: by });
  });
  if (rows.length) append_('ChangeLog', rows);
  return rows.length;
}

function updateProfile_(req, user) {
  var id = target_(req, user, 'records'), e = emp_(id), f = req.fields || {};
  var allowed = can_(user, 'records') ? HR_FIELDS.slice() : SELF_FIELDS.slice();
  if (user.role === 'Admin') allowed.push('PortalRole');
  if (f.SupervisorID && String(f.SupervisorID).toUpperCase() === e.EmpID.toUpperCase()) fail_('Someone can’t report to themselves.');
  if (f.SupervisorID) { // no loops: walking up from the new supervisor must never reach this person
    var seen = {}, at = f.SupervisorID;
    while (at && !seen[at]) { seen[at] = 1; var up; try { up = emp_(at); } catch (x) { break; } if (up.EmpID === e.EmpID) fail_(name_(emp_(f.SupervisorID)) + ' already reports up to ' + name_(e) + ', so ' + name_(e) + ' can’t report to them. Change the other one first.'); at = up.SupervisorID; }
  }
  var ch = {};
  Object.keys(f).forEach(function (k) {
    if (allowed.indexOf(k) < 0) fail_('You can’t change ' + k + '. Ask HR.');
    ch[k] = cleanField_(k, f[k]);
  });
  if (ch.Birthdate === '' && /^--/.test(String(e.Birthdate || ''))) delete ch.Birthdate; // month-day only on file: an untouched date box doesn't wipe it
  var roleN = 0, roleF = [];
  if (req.role && can_(user, 'records')) { var fr = fixRole_({ empId: e.EmpID, role: req.role }, user); roleN = fr.changed; roleF = fr.fields || []; }
  if (!Object.keys(ch).length) { if (req.role) return { changed: roleN, fields: roleF, offboarding: 0 }; fail_('Nothing to save.'); }
  var n = logChanges_(e.EmpID, e, ch, user.empId) + roleN, started = 0;
  if (n) empUpdate_(e, ch);
  if (ch.SeparationDate && ch.SeparationDate !== e.SeparationDate) { MEMO = {}; started = makeChecklist_(emp_(e.EmpID), 'Offboarding', user); }
  return { changed: n, fields: Object.keys(ch).concat(roleF), offboarding: started };
}

function nextId_(first, last) {
  var base = (String(first).split(/\s+/)[0] + String(last).replace(/\s+(jr\.?|sr\.?|ii|iii|iv)$/i, '').replace(/\s+/g, '')).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'emp';
  var taken = {}; people_().forEach(function (p) { taken[p.EmpID.toLowerCase()] = 1; });
  var id = base, i = 2;
  while (taken[id]) id = base + (i++);
  return id;
}

function histRow_(id, h) {
  var o = { EmpID: id };
  ['EffectiveDate', 'Position', 'Level', 'Department', 'Location', 'PayType', 'BasicRate', 'Allowance', 'Reason', 'Notes'].forEach(function (k) {
    var v = h[k] === undefined || h[k] === null ? '' : String(h[k]).trim();
    if (k === 'EffectiveDate' && v && !isIso_(v)) fail_('Effective date must be a valid date.');
    if (k === 'Level' && v && LEVELS.indexOf(v) < 0) fail_('Pick a level from the list.');
    if (k === 'PayType' && v && ['Monthly', 'Daily'].indexOf(v) < 0) fail_('Pay type is Monthly or Daily.');
    if ((k === 'BasicRate' || k === 'Allowance') && v !== '') { var n = num_(v, NaN); if (isNaN(n) || n < 0) fail_((k === 'Allowance' ? 'De minimis' : 'Basic rate') + ' must be a number.'); v = n; }
    o[k] = v;
  });
  if (!o.Position) fail_('Enter the position.');
  return o;
}

// ===========================================================================
// PRODUCT TRAINING: brands → modules → sub-modules, scored per person
// ===========================================================================
function codeKey_(c) { return String(c || '').split(/[.\s]+/).map(function (x) { return isNaN(+x) ? x : ('0000' + x).slice(-4); }).join('.'); }
/** Active curriculum, sorted. Leaves are what gets scored: a module's sub-modules, or the module itself if it has none. */
function curriculum_(all) {
  return memo_('curr' + (all ? 'A' : ''), function () {
    var mods = rows_('ProductModules').filter(function (m) { return m.ModuleID && (all || !/^n/i.test(String(m.Active))); }).map(function (m) {
      var o = clean_(m); o.PassScore = m.PassScore === '' || m.PassScore === undefined ? null : +m.PassScore; o.Active = !/^n/i.test(String(m.Active)); return o; });
    var byId = {}; mods.forEach(function (m) { byId[m.ModuleID] = m; m.Subs = []; });
    mods.forEach(function (m) { if (m.ParentID && byId[m.ParentID]) byId[m.ParentID].Subs.push(m); });
    var sort = function (a, b) { return codeKey_(a.Code) < codeKey_(b.Code) ? -1 : codeKey_(a.Code) > codeKey_(b.Code) ? 1 : (a.Title < b.Title ? -1 : 1); };
    var top = mods.filter(function (m) { return !m.ParentID || !byId[m.ParentID]; }).sort(sort);
    top.forEach(function (m) { m.Subs.sort(sort); m.Leaves = m.Subs.length ? m.Subs.map(function (x) { return x.ModuleID; }) : [m.ModuleID]; });
    var brands = []; top.forEach(function (m) { if (brands.indexOf(m.Brand) < 0) brands.push(m.Brand); });
    brands.sort(function (a, b) { return String(a).toLowerCase() < String(b).toLowerCase() ? -1 : 1; });
    return { brands: brands, modules: top, byId: byId };
  });
}
function passOf_(m) { var p = m && m.PassScore !== null && m.PassScore !== undefined ? m.PassScore : SN_('ProductPassScore'); return isNaN(p) ? 80 : p; }
/** Best attempt per person and leaf: { personId: { moduleId: {Score, Result, Date, Tries} } } */
function bestScores_() {
  return memo_('pbest', function () {
    var out = {};
    rows_('ProductTraining').forEach(function (r) {
      if (!r.RecID || !r.PersonID || !r.ModuleID) return;
      var p = out[r.PersonID] = out[r.PersonID] || {}, cur = p[r.ModuleID], score = r.Score === '' ? null : +r.Score;
      var rank = function (x) { return x.Result === 'Passed' ? 2 : x.Result === 'Attended' ? 1 : 0; };
      var me = { Score: score, Result: r.Result, Date: r.Date, Tries: (cur ? cur.Tries : 0) + 1 };
      if (!cur || rank(me) > rank(cur) || (rank(me) === rank(cur) && (me.Score || 0) > (cur.Score || 0)) || (rank(me) === rank(cur) && me.Score === cur.Score && me.Date > cur.Date)) p[r.ModuleID] = me;
      else cur.Tries = me.Tries;
    });
    return out;
  });
}
/** People who get product training: agency merchandisers plus field staff on payroll. */
function trainees_(t) {
  return people_().filter(function (e) { if (!isActive_(e, t)) return false; if (e._agency) return true; var s = summary_(e, false); return isFieldStaff_(s); });
}
function progress_(personId, cur, best) {
  var b = best[personId] || {}, byBrand = {};
  cur.modules.forEach(function (m) {
    var leaves = m.Leaves.map(function (id) { return b[id] || b[m.ModuleID] || null; }), done = leaves.filter(function (x) { return x && (x.Result === 'Passed' || x.Result === 'Attended'); }).length;
    var scores = leaves.filter(function (x) { return x && x.Score !== null; }).map(function (x) { return x.Score; });
    var g = byBrand[m.Brand] = byBrand[m.Brand] || { done: 0, total: 0, modulesDone: 0, modules: 0 };
    g.done += done; g.total += m.Leaves.length; g.modules++; if (done === m.Leaves.length) g.modulesDone++;
  });
  return byBrand;
}
/** Brands an Admin has added, plus any already used by a module. */
function brandList_() {
  var out = []; String(S_('ProductBrands') || '').split(',').concat(curriculum_(true).brands).forEach(function (b) { b = String(b || '').trim(); if (b && out.indexOf(b) < 0) out.push(b); });
  return out.sort(function (a, b) { return a.toLowerCase() < b.toLowerCase() ? -1 : 1; });
}
function addBrand_(req, user) {
  var b = String(req.brand || '').trim().slice(0, 40);
  if (!b) fail_('Type the brand name.');
  var list = brandList_();
  if (list.some(function (x) { return x.toLowerCase() === b.toLowerCase(); })) fail_(b + ' is already a brand.');
  var cur = String(S_('ProductBrands') || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean); cur.push(b);
  setSetting_('ProductBrands', cur.join(', '));
  return { brand: b, brands: brandList_() };
}
/** Trainer's numbers: who hasn't started, who needs a retake, overall and per-brand progress. */
function productPulse_() {
  var t = today_(), c = curriculum_(false), best = bestScores_(), ppl = trainees_(t), leaves = 0, brands = {};
  c.modules.forEach(function (m) { leaves += m.Leaves.length; });
  var notStarted = [], retake = [], done = 0;
  ppl.forEach(function (e) {
    var b = best[e.EmpID] || {}, any = false, fail = false;
    c.modules.forEach(function (m) { var g = brands[m.Brand] = brands[m.Brand] || { done: 0, total: 0 };
      m.Leaves.forEach(function (l) { var x = b[l] || b[m.ModuleID]; g.total++; if (x) { any = true; if (x.Result === 'Not yet') fail = true; else { g.done++; done++; } } }); });
    if (!any) notStarted.push(name_(e)); if (fail) retake.push(name_(e));
  });
  return { trainees: ppl.length, modules: c.modules.length, notStarted: notStarted, retake: retake, pct: leaves && ppl.length ? Math.round(done / (leaves * ppl.length) * 100) : 0,
    brands: Object.keys(brands).sort().map(function (k) { var g = brands[k]; return { Brand: k, Pct: g.total ? Math.round(g.done / g.total * 100) : 0 }; }) };
}
function productModules_(req, user) {
  var c = curriculum_(true), best = bestScores_(), t = today_(), ids = {}; trainees_(t).forEach(function (e) { ids[e.EmpID] = 1; });
  var n = Object.keys(ids).length;
  c.modules.forEach(function (m) { var done = 0; Object.keys(ids).forEach(function (p) { var b = best[p] || {}; if (m.Leaves.every(function (l) { var x = b[l] || b[m.ModuleID]; return x && x.Result !== 'Not yet'; })) done++; }); m.Completed = done; m.Trainees = n; });
  return { brands: c.brands, brandList: brandList_(), canAddBrand: user.role === 'Admin', modules: c.modules, passScore: SN_('ProductPassScore') };
}
function saveModule_(req, user) {
  var f = req.module || {}, title = String(f.Title || '').trim(), brand = String(f.Brand || '').trim();
  if (!title) fail_('Give the module a title.');
  var parent = f.ParentID ? rows_('ProductModules').filter(function (m) { return m.ModuleID === f.ParentID; })[0] : null;
  if (f.ParentID && !parent) fail_('Parent module not found.');
  if (parent) { if (parent.ParentID) fail_('Sub-modules can’t have their own sub-modules.'); brand = parent.Brand; }
  if (!brand) fail_('Pick a brand.');
  if (!parent && brandList_().indexOf(brand) < 0) fail_('Pick a brand from the list. Only an Admin can add a new brand.');
  var ps = String(f.PassScore === undefined || f.PassScore === null ? '' : f.PassScore).trim();
  if (ps !== '' && !(+ps >= 0 && +ps <= 100)) fail_('Passing score must be 0–100, or blank to use the default.');
  var row = { Brand: brand, Code: String(f.Code || '').trim(), Title: title.slice(0, 120), ParentID: parent ? parent.ModuleID : '', PassScore: ps === '' ? '' : +ps, Active: f.Active === false || f.Active === 'N' ? 'N' : 'Y', Notes: String(f.Notes || '').trim().slice(0, 300) };
  if (f.ModuleID) {
    var ex = rows_('ProductModules').filter(function (m) { return m.ModuleID === f.ModuleID; })[0]; if (!ex) fail_('Module not found.');
    if (row.ParentID === ex.ModuleID) fail_('A module can’t sit under itself.');
    update_('ProductModules', ex, row);
    if (!ex.ParentID && ex.Brand !== brand) rows_('ProductModules').forEach(function (s) { if (s.ParentID === ex.ModuleID) update_('ProductModules', s, { Brand: brand }); });
    row.ModuleID = ex.ModuleID;
  } else { row.ModuleID = id_('PM'); append_('ProductModules', [row]); }
  return row;
}
function productMatrix_(req, user) {
  var t = today_(), c = curriculum_(false), best = bestScores_(), sm = storeMap_();
  var brand = req.brand && c.brands.indexOf(req.brand) >= 0 ? req.brand : c.brands[0] || '';
  var mods = c.modules.filter(function (m) { return m.Brand === brand; });
  var mine = can_(user, 'training') ? null : downline_(user.empId);
  if (mine && !Object.keys(mine).length) fail_('You don’t have access to that.');
  var people = trainees_(t).filter(function (e) { return !mine || mine[e.EmpID]; }).map(function (e) {
    var s = summary_(e, false), b = best[e.EmpID] || {}, cells = {};
    mods.forEach(function (m) {
      var lv = m.Leaves.map(function (l) { return b[l] || b[m.ModuleID] || null; }), got = lv.filter(function (x) { return x && x.Result !== 'Not yet'; }).length;
      var sc = lv.filter(function (x) { return x && x.Score !== null; }).map(function (x) { return x.Score; });
      cells[m.ModuleID] = { done: got, of: m.Leaves.length, avg: sc.length ? r2_(sum_(sc, function (x) { return x; }) / sc.length) : null, failed: lv.some(function (x) { return x && x.Result === 'Not yet'; }) };
    });
    var pr = progress_(e.EmpID, c, best)[brand] || { done: 0, total: 0, modulesDone: 0, modules: 0 };
    return { EmpID: e.EmpID, Name: name_(e), Store: s.Location || '', Region: (sm[e.StoreCode] || {}).Region || '', Coordinator: s.Supervisor || '', CoordinatorID: e.SupervisorID || '', Agency: !!e._agency,
      Done: pr.done, Total: pr.total, ModulesDone: pr.modulesDone, Cells: cells };
  }).sort(function (a, b) { return a.Name < b.Name ? -1 : 1; });
  return { brands: c.brands, brand: brand, modules: mods, people: people, passScore: SN_('ProductPassScore') };
}
/** Grade a session: one module or sub-module, one date, many people. */
function recordTraining_(req, user) {
  var c = curriculum_(true), m = c.byId[req.moduleId];
  if (!m) fail_('Pick a module.');
  if (m.Subs && m.Subs.length) fail_(m.Title + ' has sub-modules. Score each sub-module instead.');
  var date = isIso_(req.date) ? req.date : today_();
  if (date > today_()) fail_('The session date can’t be in the future.');
  var pass = passOf_(m), rows = [], ok = {};
  trainees_(today_()).concat(people_()).forEach(function (e) { ok[e.EmpID] = 1; });
  (req.entries || []).forEach(function (x) {
    if (!x || !x.personId) return;
    if (!ok[x.personId]) fail_('Unknown person: ' + x.personId);
    var raw = x.score === undefined || x.score === null ? '' : String(x.score).trim();
    if (raw !== '' && !(+raw >= 0 && +raw <= 100)) fail_('Scores are 0–100 (' + x.personId + ').');
    var score = raw === '' ? '' : +raw, result = score === '' ? 'Attended' : (score >= pass ? 'Passed' : 'Not yet');
    rows.push({ RecID: id_('PT'), PersonID: x.personId, ModuleID: m.ModuleID, Date: date, Score: score, Result: result, TrainerID: user.empId, Notes: String(x.notes || '').trim().slice(0, 300), RecordedAt: now_() });
  });
  if (!rows.length) fail_('Tick at least one person.');
  append_('ProductTraining', rows);
  return { recorded: rows.length, passed: rows.filter(function (r) { return r.Result === 'Passed'; }).length, notYet: rows.filter(function (r) { return r.Result === 'Not yet'; }).length };
}
function deleteTrainingRec_(req, user) {
  var r = rows_('ProductTraining').filter(function (x) { return x.RecID === req.recId; })[0]; if (!r) fail_('Record not found.');
  rewrite_('ProductTraining', function (x) { return x.RecID !== r.RecID; }, []);
  return true;
}
/** One person's product training: progress by brand, every module, every attempt. Supervisors can read their people. */
function personProduct_(req, user) {
  var id = target_(req, user, 'training', true), c = curriculum_(false), best = bestScores_(), b = best[id] || {}, names = {};
  people_().forEach(function (e) { names[e.EmpID] = name_(e); });
  var hist = rows_('ProductTraining').filter(function (r) { return r.PersonID === id && r.RecID; }).map(function (r) {
    var o = clean_(r), m = c.byId[r.ModuleID] || {}, p = m.ParentID ? c.byId[m.ParentID] || {} : null;
    o.Brand = m.Brand || ''; o.Module = (p ? (p.Code ? p.Code + ' ' : '') + p.Title + ' › ' : '') + (m.Code ? m.Code + ' ' : '') + (m.Title || r.ModuleID); o.Trainer = names[r.TrainerID] || r.TrainerID; return o;
  }).sort(function (a, b) { return a.Date < b.Date ? 1 : -1; });
  var pr = progress_(id, c, best);
  return { brands: c.brands.map(function (br) { var g = pr[br] || { done: 0, total: 0, modulesDone: 0, modules: 0 };
      return { Brand: br, Done: g.done, Total: g.total, ModulesDone: g.modulesDone, Modules: g.modules,
        Items: c.modules.filter(function (m) { return m.Brand === br; }).map(function (m) {
          var leaf = function (x) { var s = b[x.ModuleID] || (x !== m ? b[m.ModuleID] : null) || null; return { ModuleID: x.ModuleID, Code: x.Code, Title: x.Title, Score: s ? s.Score : null, Result: s ? s.Result : '', Date: s ? s.Date : '', Tries: s ? s.Tries : 0 }; };
          var subs = m.Subs.map(leaf), self = m.Subs.length ? null : leaf(m), list = subs.length ? subs : [self];
          return { ModuleID: m.ModuleID, Code: m.Code, Title: m.Title, Subs: subs, Self: self, Done: list.filter(function (x) { return x.Result === 'Passed' || x.Result === 'Attended'; }).length, Of: list.length };
        }) }; }), history: hist, canEdit: can_(user, 'training'), passScore: SN_('ProductPassScore') };
}

/** Correct the current position, level, department or location in place (no new History row, no pay). */
function fixRole_(req, user) {
  var e = emp_(req.empId), f = req.role || {};
  if (e._agency) fail_('Edit agency merchandisers from their card.');
  var ch = {}; ['Position', 'Level', 'Department', 'Location'].forEach(function (k) { if (f[k] !== undefined) ch[k] = String(f[k] || '').trim().slice(0, 120); });
  if (ch.Level && LEVELS.indexOf(ch.Level) < 0) fail_('Pick a level from the list.');
  var hist = rows_('History').filter(function (h) { return h.EmpID === e.EmpID; }).sort(function (a, b) { return a.EffectiveDate < b.EffectiveDate ? -1 : a.EffectiveDate > b.EffectiveDate ? 1 : a._row - b._row; });
  var cur = hist[hist.length - 1];
  if (cur) {
    var diff = {}; Object.keys(ch).forEach(function (k) { if (String(cur[k] || '') !== ch[k]) diff[k] = ch[k]; });
    if (!Object.keys(diff).length) return { changed: 0 };
    logChanges_(e.EmpID, cur, diff, user.empId); update_('History', cur, diff); return { changed: Object.keys(diff).length, fields: Object.keys(diff) };
  }
  append_('History', [Object.assign({ EmpID: e.EmpID, EffectiveDate: e.HireDate || '', Reason: 'Hire' }, ch)]);
  logChanges_(e.EmpID, {}, ch, user.empId);
  return { changed: Object.keys(ch).length, fields: Object.keys(ch) };
}

/** Add or edit an agency merchandiser (Merchandisers tab). */
function saveMerch_(req, user) {
  var f = req.merch || {}, first = String(f.FirstName || '').trim(), last = String(f.LastName || '').trim();
  if (!first || !last) fail_('Enter first and last name.');
  var code = String(f.StoreCode || '').trim().toUpperCase(), sm = storeMap_();
  if (code && !sm[code]) fail_('Pick a store from the list.');
  var coord = String(f.CoordinatorID || '').trim() || (code ? sm[code].CoordinatorID || '' : '');
  if (coord) coord = emp_(coord).EmpID;
  ['Birthdate', 'StartDate', 'EndDate'].forEach(function (k) { if (f[k] && !isIso_(f[k]) && !(k === 'Birthdate' && /^--\d\d-\d\d$/.test(f[k]))) fail_(k + ' must be a valid date.'); });
  var row = { FirstName: first, MiddleName: String(f.MiddleName || '').trim(), LastName: last, Agency: String(f.Agency || '').trim(), StoreCode: code, CoordinatorID: coord,
    Mobile: String(f.Mobile || '').trim(), Birthdate: f.Birthdate || '', StartDate: f.StartDate || '', EndDate: f.EndDate || '', Notes: String(f.Notes || '').trim().slice(0, 300) };
  if (f.MerchID) {
    var ex = rows_('Merchandisers').filter(function (m) { return m.MerchID === f.MerchID; })[0]; if (!ex) fail_('Merchandiser not found.');
    if (/^--/.test(ex.Birthdate) && !row.Birthdate) delete row.Birthdate;
    logChanges_(ex.MerchID, ex, row, user.empId); update_('Merchandisers', ex, row); row.MerchID = ex.MerchID;
  } else { row.MerchID = nextId_(first, last); append_('Merchandisers', [row]); }
  return row;
}

/** The company Employee ID: initials of first name, middle name and last name, then hire month and year (Justin Nathan P. Kwan, hired 03/2026 → JPK032026).
   Given once and never changed; HR can still correct it in the Employees tab (EmployeeNo). If two people would get the same one, the second gets -2, and so on. Usernames (EmpID) stay for logging in. */
function empNoFor_(r, taken) {
  var ini = function (v) { var w = String(v || '').trim().replace(/[^A-Za-zÑñ ]/g, ''); return w ? w.charAt(0).toUpperCase() : ''; };
  var d = String(norm_('HireDate', r.HireDate) || today_()).slice(0, 10), base = ini(r.FirstName) + ini(r.MiddleName) + ini(r.LastName) + d.slice(5, 7) + d.slice(0, 4);
  var id = base, n = 1; while (taken[id.toUpperCase()]) id = base + '-' + (++n);
  taken[id.toUpperCase()] = 1; return id;
}
function takenEmpNos_() { var t = {}; rows_('Employees').forEach(function (r) { var v = String(r.EmployeeNo || '').trim(); if (v) t[v.toUpperCase()] = 1; }); return t; }
/** Anyone in Employees without an Employee ID gets one. Run by Set up / repair tabs. */
function fillEmpNos_() {
  var need = rows_('Employees').filter(function (r) { return String(r.EmpID || '').trim() && !String(r.EmployeeNo || '').trim(); });
  if (!need.length) return 0;
  var taken = takenEmpNos_();
  need.forEach(function (r) { update_('Employees', r, { EmployeeNo: empNoFor_(r, taken) }); });
  MEMO = {}; return need.length;
}
function addEmployee_(req, user) {
  var f = req.fields || {}, h = req.history || {};
  if (!String(f.FirstName || '').trim() || !String(f.LastName || '').trim()) fail_('First and last name are required.');
  var id = String(f.EmpID || '').trim() || nextId_(f.FirstName, f.LastName);
  if (!/^[A-Za-z0-9._-]{2,40}$/.test(id)) fail_('Username can use letters, numbers, dot, dash or underscore.');
  if (people_().some(function (p) { return p.EmpID.toLowerCase() === id.toLowerCase(); })) fail_('Username ' + id + ' is already taken.');
  var row = { EmpID: id, PortalRole: 'Employee', MustChangePassword: 'Y' };
  HR_FIELDS.forEach(function (k) { if (f[k] !== undefined && f[k] !== '') row[k] = cleanField_(k, f[k]); });
  row.EmployeeNo = empNoFor_(row, takenEmpNos_());
  if (user.role === 'Admin' && f.PortalRole) row.PortalRole = cleanField_('PortalRole', f.PortalRole);
  var hist = histRow_(id, h);
  if (!hist.EffectiveDate && row.HireDate) hist.EffectiveDate = row.HireDate;
  if (!hist.Reason) hist.Reason = 'Hire';
  append_('Employees', [row]);
  append_('History', [hist]);
  append_('ChangeLog', [{ ChangedAt: now_(), EmpID: id, Field: 'Created', OldValue: '', NewValue: name_(row), ChangedBy: user.empId }]);
  MEMO = {};
  var made = makeChecklist_(emp_(id), 'Onboarding', user);
  try { empFolder_(emp_(id)); MEMO = {}; } catch (x) { if (x && x.server) throw x; } // their Drive folder, ready for records
  return { empId: id, tasks: made, noLogin: noLogin_(emp_(id)) };
}

/** Nobody picks a reason: it's read from what changed. Follow-ups (regularization, a promotion) still pass their own. */
function histReason_(was, now) {
  var lv = function (x) { var i = LEVELS.indexOf(x || ''); return i < 0 ? null : i; }, a = lv(was.Level), b = lv(now.Level);
  if (a !== null && b !== null && b < a) return 'Promotion';
  if (a !== null && b !== null && b > a) return 'Demotion';
  if ((was.Department || '') !== (now.Department || '') || (was.Location || '') !== (now.Location || '')) return 'Transfer';
  return 'Adjustment';
}
function addHistory_(req, user) {
  var e = emp_(req.empId), h = histRow_(e.EmpID, req.history || {});
  if (!h.EffectiveDate) fail_('Enter the effective date.');
  if (!h.Reason) h.Reason = histReason_(compAsOf_(e, h.EffectiveDate) || e._hist[e._hist.length - 1] || {}, h);
  // The same change saved twice (a double click, or saving again because the page looked unchanged) is refused.
  var same = function (x) { return ['EffectiveDate', 'Position', 'Level', 'Department', 'Location', 'PayType'].every(function (k) { return String(x[k] || '') === String(h[k] || ''); })
    && ['BasicRate', 'Allowance'].every(function (k) { return num_(x[k], 0) === num_(h[k], 0); }); };
  if (e._hist.some(same)) fail_('That change is already recorded for ' + ld_(h.EffectiveDate) + '. To fix it, use Correct entry on it.');
  append_('History', [h]);
  append_('ChangeLog', [{ ChangedAt: now_(), EmpID: e.EmpID, Field: 'History', OldValue: '', NewValue: h.EffectiveDate + ' ' + h.Reason + ': ' + h.Position, ChangedBy: user.empId }]);
  return true;
}

// ===========================================================================
// REPORTS (rows + typed columns; the portal turns them into .xlsx)
// ===========================================================================

function report_(req, user) {
  var type = req.type, t = today_(), hr = can_(user, 'records');
  if (!hr && type !== 'training' && type !== 'product') fail_('You don’t have access to that report.');
  var needs = { cases: 'cases', reviews: 'evals', changes: 'history', history: 'pay', laborCost: 'pay', sss: 'pay', philhealth: 'pay', pagibig: 'pay', withholding: 'pay', alphalist: 'pay',
    directory: 'records', headcount: 'records', expiring: 'records', roster: 'stores', merchandisers: 'stores', leaveBalances: 'leave', leaveRequests: 'leave', attendance: 'attendance', product: 'training', signins: 'system', activity: 'system' }[type];
  if (needs && !can_(user, needs)) fail_('You don’t have access to that report.');
  if ((type === 'signins' || type === 'activity') && !can_(user, 'system')) fail_('That report is for Admins.');
  var C0 = function (k, l, ty) { return { k: k, l: l, t: ty || 'text' }; };
  if (type === 'signins') return { title: 'Sign-ins', columns: [C0('Name', 'Name'), C0('EmpID', 'Username'), C0('Department', 'Department'), C0('Position', 'Position'), C0('Role', 'Portal role'),
    C0('Status', 'Status'), C0('First', 'First sign-in'), C0('Last', 'Last sign-in'), C0('Seen', 'Last active')], rows: signins_() };
  if (type === 'activity') { var A = activity_({ from: req.from, to: req.to, limit: 500 }, user);
    return { title: 'Activity log', columns: [C0('At', 'When'), C0('ByName', 'By'), C0('Summary', 'What'), C0('Who', 'About'), C0('Ref', 'Record')], rows: A.rows }; }
  var C = function (k, l, ty) { return { k: k, l: l, t: ty || 'text' }; };
  var act = people_().filter(function (e) { return !e._agency && (req.includeSeparated || isActive_(e, t)); });
  var from = isIso_(req.from) ? req.from : t.slice(0, 8) + '01', to = isIso_(req.to) ? req.to : t;
  var out;
  if (type === 'directory') {
    out = { title: 'Employee directory', columns: [C('EmployeeNo', 'Employee ID'), C('LastName', 'Last name'), C('FirstName', 'First name'), C('MiddleName', 'Middle'),
      C('Position', 'Position'), C('Level', 'Level'), C('Department', 'Department'), C('Location', 'Location'), C('EmploymentStatus', 'Status'),
      C('HireDate', 'Hired', 'date'), C('RegularizationDate', 'Regularized', 'date'), C('SeparationDate', 'Separated', 'date'), C('Tenure', 'Tenure'), C('Supervisor', 'Supervisor'),
      C('Email', 'Email'), C('Mobile', 'Mobile'), C('Birthdate', 'Birthdate', 'date'), C('Gender', 'Gender'), C('Address', 'Address'), C('EmergencyContact', 'Emergency contact'), C('EmergencyPhone', 'Emergency phone'),
      C('TIN', 'TIN'), C('SSS', 'SSS'), C('PhilHealth', 'PhilHealth'), C('PagIBIG', 'Pag-IBIG'),
      C('PayType', 'Pay type'), C('BasicRate', 'Basic rate', 'money'), C('Allowance', 'De minimis', 'money'), C('PortalRole', 'Portal role'), C('EmpID', 'Username')],
      rows: act.map(function (e) { var s = summary_(e, true); ['MiddleName', 'Birthdate', 'Address', 'EmergencyContact', 'EmergencyPhone', 'TIN', 'SSS', 'PhilHealth', 'PagIBIG'].forEach(function (k) { s[k] = e[k]; }); s.PortalRole = ROLE_SHEET_[s.PortalRole] || s.PortalRole; s.Gender = /^f/i.test(e.Sex || '') ? 'Female' : /^m/i.test(e.Sex || '') ? 'Male' : ''; return s; }) };
    if (!can_(user, 'pay')) { var payCols = ['PayType', 'BasicRate', 'Allowance'];
      out.columns = out.columns.filter(function (c) { return payCols.indexOf(c.k) < 0; }); out.rows.forEach(function (r) { payCols.forEach(function (k) { delete r[k]; }); }); }
  } else if (type === 'product') {
    var cu = curriculum_(false), bs = bestScores_(), rowsP = [];
    trainees_(t).forEach(function (e) { var s = summary_(e, false), b = bs[e.EmpID] || {};
      cu.modules.forEach(function (m) { (m.Subs.length ? m.Subs : [m]).forEach(function (x) { var r = b[x.ModuleID] || (x !== m ? b[m.ModuleID] : null);
        rowsP.push({ EmpID: e.EmpID, Name: name_(e), Store: s.Location || '', Coordinator: s.Supervisor || '', Brand: m.Brand, Module: (m.Code ? m.Code + ' ' : '') + m.Title, Part: x === m ? '' : (x.Code ? x.Code + ' ' : '') + x.Title,
          Score: r && r.Score !== null ? r.Score : '', Result: r ? r.Result : 'Not taken', Date: r ? r.Date : '', Tries: r ? r.Tries : 0 }); }); }); });
    out = { title: 'Product training', columns: [C('EmpID', 'ID'), C('Name', 'Name'), C('Store', 'Store'), C('Coordinator', 'Coordinator'), C('Brand', 'Brand'), C('Module', 'Module'), C('Part', 'Part'),
      C('Score', 'Best score', 'num'), C('Result', 'Result'), C('Date', 'Date', 'date'), C('Tries', 'Tries', 'num')], rows: rowsP };
  } else if (type === 'merchandisers') {
    var sm2 = storeMap_();
    out = { title: 'Agency merchandisers', columns: [C('EmpID', 'ID'), C('LastName', 'Last name'), C('FirstName', 'First name'), C('Agency', 'Agency'), C('StoreName', 'Store'), C('Region', 'Region'),
      C('Coordinator', 'Coordinator'), C('Mobile', 'Mobile'), C('StartDate', 'Started', 'date'), C('EndDate', 'Ends', 'date')],
      rows: people_().filter(function (e) { return e._agency && (req.includeSeparated || isActive_(e, t)); }).map(function (e) { var st = sm2[e.StoreCode] || {}, c = e.SupervisorID ? people_().filter(function (p) { return p.EmpID === e.SupervisorID; })[0] : null;
        return { EmpID: e.EmpID, LastName: e.LastName, FirstName: e.FirstName, Agency: e.Agency || '', StoreName: st.StoreName || e.StoreCode || '', Region: st.Region || '', Coordinator: c ? name_(c) : '', Mobile: e.Mobile || '', StartDate: e.HireDate || '', EndDate: e.SeparationDate || '' }; })
        .sort(function (a, b) { return a.StoreName < b.StoreName ? -1 : 1; }) };
  } else if (type === 'headcount') {
    var m = {};
    act.forEach(function (e) { var s = summary_(e, false), k = (s.Department || 'Unassigned') + '|' + (s.Level || 'Unassigned'); m[k] = (m[k] || 0) + 1; });
    out = { title: 'Headcount by department and level', columns: [C('Department', 'Department'), C('Level', 'Level'), C('Count', 'Headcount', 'num')],
      rows: Object.keys(m).sort().map(function (k) { var p = k.split('|'); return { Department: p[0], Level: p[1], Count: m[k] }; }) };
  } else if (type === 'history') {
    var names = {}; people_().forEach(function (e) { names[e.EmpID] = name_(e); });
    out = { title: 'Role and pay history', columns: [C('EmpID', 'Username'), C('Name', 'Name'), C('EffectiveDate', 'Effective', 'date'), C('Reason', 'Reason'), C('Position', 'Position'), C('Level', 'Level'),
      C('Department', 'Department'), C('Location', 'Location'), C('PayType', 'Pay type'), C('BasicRate', 'Basic rate', 'money'), C('Allowance', 'De minimis', 'money'), C('Notes', 'Notes')],
      rows: rows_('History').filter(function (h) { return h.EmpID; }).map(function (h) { var o = clean_(h); o.Name = names[h.EmpID] || ''; return o; })
        .sort(function (a, b) { return a.Name.localeCompare(b.Name) || (a.EffectiveDate < b.EffectiveDate ? -1 : 1); }) };
  } else if (type === 'leaveBalances') {
    var rowsLB = [];
    act.forEach(function (e) { var s = summary_(e, false); balances_(e, t).forEach(function (b) { if (b.RequiresBalance) rowsLB.push({ EmpID: e.EmpID, Name: s.Name, Department: s.Department, Leave: b.Name,
      Eligible: b.Eligible ? 'Yes' : (b.EligibleOn ? 'From ' + ld_(b.EligibleOn) : 'After regularization'), CarriedIn: b.Opening + b.Adjustments, Earned: b.Earned, Used: b.Used, Pending: b.Pending, Available: b.Available }); }); });
    out = { title: 'Leave balances as of ' + t, columns: [C('EmpID', 'Username'), C('Name', 'Name'), C('Department', 'Department'), C('Leave', 'Leave type'), C('Eligible', 'Eligible'),
      C('CarriedIn', 'Carried in', 'num'), C('Earned', 'Earned', 'num'), C('Used', 'Used', 'num'), C('Pending', 'Pending', 'num'), C('Available', 'Available', 'num')], rows: rowsLB };
  } else if (type === 'leaveRequests') {
    var types = leaveNames_();
    var nm = {}; people_().forEach(function (e) { nm[e.EmpID] = name_(e); });
    out = { title: 'Leave requests ' + from + ' to ' + to, columns: [C('EmpID', 'Username'), C('Name', 'Name'), C('Type', 'Leave type'), C('StartDate', 'From', 'date'), C('EndDate', 'To', 'date'),
      C('Days', 'Days', 'num'), C('Reason', 'Reason'), C('Status', 'Status'), C('FiledAt', 'Filed'), C('DecidedBy', 'Decided by'), C('DecidedAt', 'Decided'), C('DecisionNote', 'Note')],
      rows: rows_('LeaveRequests').filter(function (r) { return r.StartDate <= to && (r.EndDate || r.StartDate) >= from; })
        .map(function (r) { var o = clean_(r); o.Name = nm[r.EmpID] || ''; o.Type = types[r.LeaveCode] || r.LeaveCode; return o; }) };
  } else if (type === 'attendance') {
    out = { title: 'Attendance summary ' + from + ' to ' + to, columns: [C('EmpID', 'Username'), C('Name', 'Name'), C('Department', 'Department'), C('Present', 'Days present', 'num'),
      C('Absent', 'Absences', 'num'), C('Leave', 'Days on leave', 'num'), C('Late', 'Days late', 'num'), C('LateMins', 'Late minutes', 'num'), C('UndertimeMins', 'Undertime minutes', 'num'), C('OTHours', 'OT hours', 'num')],
      rows: (function () { var all = attRows_(from, to); return act.map(function (e) { var a = attendance_({ empId: e.EmpID, from: from, to: to }, { empId: e.EmpID, role: 'Admin' }, all).summary, s = summary_(e, false);
        return { EmpID: e.EmpID, Name: s.Name, Department: s.Department, Present: a.present, Absent: a.absent, Leave: a.leave, Late: a.late, LateMins: a.lateMins, UndertimeMins: a.undertimeMins, OTHours: a.otHours }; }); })() };
  } else if (type === 'training') {
    var o2 = trainingOverview_();
    out = { title: 'Training status', columns: [C('Name', 'Employee'), C('Department', 'Department'), C('Title', 'Course'), C('Category', 'Category'), C('AssignedDate', 'Assigned', 'date'),
      C('DueDate', 'Due', 'date'), C('DisplayStatus', 'Status'), C('CompletedDate', 'Completed', 'date'), C('Score', 'Score', 'num'), C('CertificateURL', 'Certificate')], rows: o2.items };
  } else if (type === 'reviews') {
    var r2 = evalReport_({ from: req.from, to: req.to, includeDrafts: true });
    out = { title: 'Performance evaluations', columns: [C('Name', 'Employee'), C('Position', 'Position'), C('Level', 'Level'), C('Department', 'Department'), C('Type', 'Evaluation'),
      C('PeriodFrom', 'Period from', 'date'), C('PeriodTo', 'Period to', 'date'), C('EvalDate', 'Evaluated', 'date'), C('Evaluator', 'Evaluator'), C('OverallScore', 'Score', 'num'), C('Rating', 'Rating'),
      C('Recommendation', 'Recommendation'), C('Status', 'Status'), C('AcknowledgedAt', 'Acknowledged')], rows: r2.rows };
  } else if (type === 'sss' || type === 'philhealth' || type === 'pagibig' || type === 'withholding') {
    var mo = /^\d{4}-\d{2}$/.test(req.month || '') ? req.month : t.slice(0, 7), y = +mo.slice(0, 4), mm = +mo.slice(5, 7);
    var slips = finalSlips_(mo + '-01', monthEnd_(y, mm), 'Regular'), g = byEmp_(slips), rowsR = [];
    Object.keys(g).forEach(function (id) {
      var e; try { e = emp_(id); } catch (x) { return; }
      var ps = g[id], sm = function (k) { return r2_(sum_(ps, function (p) { return num_(p[k], 0); })); };
      var o = { EmpID: id, LastName: e.LastName, FirstName: e.FirstName, MiddleName: e.MiddleName, Birthdate: e.Birthdate };
      if (type === 'sss') { o.Number = e.SSS; o.EE = sm('SSS_EE'); o.ER = sm('SSS_ER'); o.EC = sm('SSS_EC'); o.MSC = SN_('SSS_EE_Rate') ? r2_(o.EE / SN_('SSS_EE_Rate')) : ''; o.Total = r2_(o.EE + o.ER + o.EC); }
      if (type === 'philhealth') { o.Number = e.PhilHealth; o.EE = sm('PhilHealth_EE'); o.ER = sm('PhilHealth_ER'); o.Base = SN_('PhilHealth_Rate') ? r2_((o.EE + o.ER) / SN_('PhilHealth_Rate')) : ''; o.Total = r2_(o.EE + o.ER); }
      if (type === 'pagibig') { o.Number = e.PagIBIG; o.EE = sm('PagIBIG_EE'); o.ER = sm('PagIBIG_ER'); o.Total = r2_(o.EE + o.ER); }
      if (type === 'withholding') { o.Number = e.TIN; o.Gross = sm('GrossPay'); o.Taxable = sm('TaxableIncome'); o.Tax = sm('WithholdingTax'); }
      o.Missing = o.Number ? '' : 'No ' + ({ sss: 'SSS', philhealth: 'PhilHealth', pagibig: 'Pag-IBIG', withholding: 'TIN' }[type]) + ' number on file';
      rowsR.push(o);
    });
    rowsR.sort(function (a, b) { return String(a.LastName).localeCompare(String(b.LastName)); });
    var idCol = { sss: 'SSS number', philhealth: 'PhilHealth PIN', pagibig: 'Pag-IBIG MID', withholding: 'TIN' }[type];
    var cols = [C('Number', idCol), C('LastName', 'Last name'), C('FirstName', 'First name'), C('MiddleName', 'Middle name'), C('Birthdate', 'Birthdate', 'date')];
    if (type === 'sss') cols = cols.concat([C('MSC', 'Monthly salary credit', 'money'), C('EE', 'Employee share', 'money'), C('ER', 'Employer share', 'money'), C('EC', 'EC', 'money'), C('Total', 'Total', 'money')]);
    if (type === 'philhealth') cols = cols.concat([C('Base', 'Monthly basic salary', 'money'), C('EE', 'Employee share', 'money'), C('ER', 'Employer share', 'money'), C('Total', 'Total premium', 'money')]);
    if (type === 'pagibig') cols = cols.concat([C('EE', 'Employee share', 'money'), C('ER', 'Employer share', 'money'), C('Total', 'Total', 'money')]);
    if (type === 'withholding') cols = cols.concat([C('Gross', 'Gross compensation', 'money'), C('Taxable', 'Taxable compensation', 'money'), C('Tax', 'Tax withheld', 'money')]);
    out = { title: ({ sss: 'SSS contributions (R3 data)', philhealth: 'PhilHealth premiums (RF1 data)', pagibig: 'Pag-IBIG contributions (MCRF data)', withholding: 'Tax withheld (1601-C support)' }[type]) + ' ' + mo,
      columns: cols.concat([C('EmpID', 'Username'), C('Missing', 'Check')]), rows: rowsR };
  } else if (type === 'alphalist') {
    var yr = taxYear_(+req.year || +t.slice(0, 4));
    var ids = {}; finalSlips_(yr + '-01-01', yr + '-12-31').forEach(function (p) { ids[p.EmpID] = 1; });
    out = { title: 'Alphalist of employees ' + yr, columns: [C('TIN', 'TIN'), C('LastName', 'Last name'), C('FirstName', 'First name'), C('MiddleName', 'Middle name'), C('From', 'Employed from', 'date'), C('To', 'Employed to', 'date'),
      C('Gross', 'Gross compensation', 'money'), C('Exempt13', '13th month & benefits (exempt)', 'money'), C('DeMinimis', 'De minimis', 'money'), C('Contributions', 'SSS, PhilHealth, Pag-IBIG (EE)', 'money'),
      C('OtherNonTaxable', 'Other non-taxable', 'money'), C('NonTaxable', 'Total non-taxable', 'money'), C('Taxable', 'Taxable compensation', 'money'), C('TaxDue', 'Tax due (annual)', 'money'),
      C('Withheld', 'Tax withheld', 'money'), C('Difference', 'Still due (refund if negative)', 'money'), C('EmpID', 'Username')],
      rows: Object.keys(ids).map(function (id) { try { return yearSummary_(emp_(id), yr); } catch (x) { return null; } }).filter(Boolean).sort(function (a, b) { return String(a.LastName).localeCompare(String(b.LastName)); }) };
  } else if (type === 'laborCost') {
    var slipsL = finalSlips_(from, to), sm2 = storeMap_(), alloc = {};
    var add = function (key, name, kind, emp, share, p) {
      var a = alloc[key] = alloc[key] || { Key: key, Name: name, Kind: kind, People: {}, Gross: 0, Employer: 0 };
      a.People[emp] = 1; a.Gross += share * num_(p.GrossPay, 0); a.Employer += share * (num_(p.SSS_ER, 0) + num_(p.SSS_EC, 0) + num_(p.PhilHealth_ER, 0) + num_(p.PagIBIG_ER, 0));
    };
    slipsL.forEach(function (p) {
      var ps = p._run.PeriodStart, pe = p._run.PeriodEnd, w = {};
      rows_('Roster').forEach(function (r) { if (r.EmpID === p.EmpID && (!r.From || r.From <= pe) && (!r.To || r.To >= ps)) w[r.StoreCode] = (w[r.StoreCode] || 0) + 1; });
      var tot = sum_(Object.keys(w), function (k) { return w[k]; });
      if (tot) Object.keys(w).forEach(function (k) { add(k, (sm2[k] || {}).StoreName || k, 'Store', p.EmpID, w[k] / tot, p); });
      else add('DEPT:' + (p.Department || 'Unassigned'), p.Department || 'Unassigned', 'Department (no store)', p.EmpID, 1, p);
    });
    out = { title: 'Labor cost ' + from + ' to ' + to, columns: [C('Kind', 'Type'), C('Key', 'Code'), C('Name', 'Store / department'), C('Headcount', 'People', 'num'), C('Gross', 'Gross pay', 'money'), C('Employer', 'Employer contributions', 'money'), C('Total', 'Total labor cost', 'money')],
      rows: Object.keys(alloc).map(function (k) { var a = alloc[k]; return { Kind: a.Kind, Key: a.Kind === 'Store' ? a.Key : '', Name: a.Name, Headcount: Object.keys(a.People).length, Gross: r2_(a.Gross), Employer: r2_(a.Employer), Total: r2_(a.Gross + a.Employer) }; })
        .sort(function (a, b) { return b.Total - a.Total; }) };
  } else if (type === 'roster') {
    var st2 = stores_({});
    out = { title: 'Store coverage ' + usDate_(st2.date), columns: [C('StoreName', 'Store'), C('Island', 'Island'), C('Region', 'Region'), C('Coordinator', 'Coordinator'), C('Required', 'Merchandisers needed', 'num'), C('Assigned', 'Assigned', 'num'), C('Gap', 'Short by', 'num'), C('People', 'People')],
      rows: st2.stores.map(function (x) { var o = { StoreName: x.StoreName, Island: x.Island, Region: x.Region, Coordinator: x.Coordinators.join(', '), Required: x.Required, Assigned: x.Assigned, Gap: x.Gap,
        People: st2.roster.filter(function (r) { return r.StoreCode === x.StoreCode; }).map(function (r) { return r.Name; }).join('; ') }; return o; }) };
  } else if (type === 'expiring') {
    out = { title: 'Expiring and missing records', columns: [C('EmpID', 'Username'), C('Name', 'Name'), C('DocType', 'Document'), C('State', 'State'), C('ExpiryDate', 'Expires', 'date'), C('Number', 'Number')], rows: docRecords_({ expiring: true }, user) };
  } else if (type === 'cases') {
    out = { title: 'Incidents and discipline', columns: [C('CaseID', 'Case'), C('Name', 'Employee'), C('IncidentDate', 'Incident', 'date'), C('Category', 'Category'), C('Stage', 'Stage'), C('NTEDate', 'NTE', 'date'),
      C('ExplanationDue', 'Explanation due', 'date'), C('ExplanationDate', 'Explained', 'date'), C('HearingDate', 'Hearing', 'date'), C('Decision', 'Decision'), C('DecisionDate', 'Decided', 'date'), C('SuspensionDays', 'Suspension days', 'num'), C('Description', 'What happened')],
      rows: cases_({}) };
  } else if (type === 'checklists') {
    out = { title: 'Open onboarding and offboarding tasks', columns: [C('Name', 'Employee'), C('Type', 'Checklist'), C('Item', 'Task'), C('Owner', 'Owner'), C('DueDate', 'Due', 'date'), C('Status', 'Status')], rows: tasks_({ all: true }, user) };
  } else if (type === 'changes') {
    out = { title: 'Profile change log', columns: [C('ChangedAt', 'When'), C('EmpID', 'Username'), C('Field', 'Field'), C('OldValue', 'Was'), C('NewValue', 'Now'), C('ChangedBy', 'Changed by')],
      rows: rows_('ChangeLog').map(clean_).reverse() };
  } else fail_('Unknown report.');
  out.columns.forEach(function (c) { out.rows.forEach(function (r) { if (r[c.k] === undefined) r[c.k] = ''; }); });
  out.company = S_('CompanyName'); out.generated = now_();
  return out;
}

// ===========================================================================
// EMAIL & SELF-SERVICE PASSWORD RESET
// ===========================================================================

/** Sends one email. Returns 'sent', 'off', 'noemail', 'quota' or 'error'. Never throws. */
/** Why an email to this person can't go out ('' = it can). Checked before anything irreversible, like a password reset. */
function mailBlock_(e) {
  try {
    if (/^n/i.test(S_('EmailNotifications'))) return 'off';
    var lv = String(summary_(e, false).Level || '').toLowerCase();
    if (lv && levels_('NoEmailLevels').indexOf(lv) >= 0) return 'level';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e.Email || '').trim())) return 'noemail';
    if (MailApp.getRemainingDailyQuota() < 1) return 'quota';
    return '';
  } catch (x) { return 'error'; }
}
/** Email goes into an outbox that a 1-minute trigger sends, so saving never waits on Gmail. Password emails go right away. */
var QUIET_ = false; // set while a split leave's other parts are decided, so people get one email, not one per part
var MAILS_ = null;  // during a save: every email it tried to send, and how it went, for the note on the page
function logMail_(e, subject, r) { if (!MAILS_) return; try { MAILS_.push({ to: e && e.FirstName ? (e.FirstName + ' ' + (e.LastName || '')).trim() : String((e && e.Email) || ''), subject: String(subject || '').slice(0, 140), r: r || 'error' }); } catch (x) { } }
function notify_(e, subject, html, now) {
  if (QUIET_) return '';
  var r = notifyRun_(e, subject, html, now); logMail_(e, subject, r); return r;
}
function notifyRun_(e, subject, html, now) {
  try {
    var why = mailBlock_(e); if (why) return why;
    var props = PropertiesService.getScriptProperties();
    if (!now && props.getProperty('OUTBOX_ON') === '1') {
      props.setProperty('OB:' + Date.now() + ':' + Math.random().toString(36).slice(2, 7), JSON.stringify({ to: String(e.Email).trim(), subject: subject, html: html }));
      return 'sent';
    }
    return sendNow_(String(e.Email).trim(), subject, html);
  } catch (x) { return 'error'; }
}
function flushOutbox() {
  try { PropertiesService.getScriptProperties().setProperty('OUTBOX_LAST', String(Date.now())); } catch (x) { }
  var lock = LockService.getScriptLock(); if (!lock.tryLock(5000)) return;
  try {
    MEMO = {}; FAST = true;
    var props = PropertiesService.getScriptProperties(), all = props.getProperties();
    Object.keys(all).filter(function (k) { return k.indexOf('OB:') === 0; }).sort().slice(0, 60).forEach(function (k) {
      try { var m = JSON.parse(all[k]); sendNow_(m.to, m.subject, m.html); } catch (x) { }
      props.deleteProperty(k);
    });
    // Keep the activity log to its newest 20,000 rows.
    try { var ash = ss_().getSheetByName('Activity'); if (ash && ash.getLastRow() > 25001) ash.deleteRows(2, ash.getLastRow() - 20001); } catch (x) { }
    // Company-closed days from the calendar, about once an hour.
    if (Date.now() - +(props.getProperty('CLOSED_SYNC') || 0) > 60 * 60 * 1000) { try { var cs = syncClosedRun_(); if (cs.added || cs.removed) bumpAll_(); } catch (x) { } props.setProperty('CLOSED_SYNC', String(Date.now())); }
  } finally { lock.releaseLock(); }
}
/* Every email: the message, then the company signature (navy rule, tree logo, People Hub · Human Resources, contact row, confidentiality note). */
var MAIL_LOGO_ = 'iVBORw0KGgoAAAANSUhEUgAAANAAAABgCAMAAABbsAwzAAAAwFBMVEUAqDQDmk8AkV0EW6ANVbAAUcIAKn4BaewBfCcFW6ECXlgA//8CMMwAeXgRWqsAqz0AyiwA/3sAHKwAnEgAoFQCO7sENMwAe3MCrDwfPz8APLsAOcAAqqoAqv8A/6p/AH9VAKpVVVVIbbZVVf9VqlVIkbZ//38AAAAApEcASq8BSKoAUbgAS7EAM5gBVKoAS68BR6gAsUwBSq0ASq4Af38APr0AqEgAAP4AqFAAqUkAp0gCR6kA/wACpEcBpUgBpUh2Cua3AAAAQHRSTlMIF/jlpP0EAwMPBQEI/GH+CAIFWqliZZpnBPn/AwMDAgMDBwMDBwIA/vtQ/NAGBbAv/W6QAgWuAQnQjxQBL05vm9vAeAAACZpJREFUeNrdWwl3osoSbsSwqDFmmTtz377c+4p9bWTX//+vXnUjAiqOMZDR1MlJjkGhvq7tq+qWwDiSkGf8TZJyu041TUuzDSH4qhQUIIQWMJqQce7KbluDqSXlL9YlgEKUGUnuBxBZIZpNlmq+rx2Jr21L/tBildwHIIq3LBkarUd8bZ1tNyXCIcUdAJoxOP1oakwsrEqYz28dkFKAkGmXypbjv2FAzwko259Zp22oTIHkdgFRzAXl+nI4DNGaPJNbBURwtTPtneKvk4Ezw0CACgVdZ5P62rsRZSDMbw7QM+YC2Ky1a8TfQqIQcjOAClpF9ZVwdrnuZiyksKw7E8ptqn1A1mtkejcBiHCKs/4QmjqUkhsAtAKyTTVfG0RKRsKLXwqIgLAeCA3zO4A5JodVQugvAkRg4w+HB3ODINR0kCj08wEpiEcbVNJ0vWY8vIqmRPlcQCvYaOOIz9pbbiw6+zxAZDQ8dUjxNpB8FiABBG1kQUNtyyu4+FWASEFSbXzx/df3N7XkKuo2ZL4+myeEgihkbEBJ8cfQeJ56Q4n5XDEuoAR+HxQP3msymfS6cLrewPN4gApcseH8jRXmNHsTdd2dJWUfX2eRNBIgSmJQNkPkgwn+pEiyceoIvz3oDyFaftv7bqFIxgBU4LAzKbP36Z2iOx3991E0xdeNgIPhzeZ1810UzenZDuQVhBEAKQL8D9s4//LYmIjmcmmaungE6HEy4U2HfxkbTMnlLe173vg+OCw09CB+0I8AaU9PT9q7iG0Gyj+GBZSwCdX76BjhsTETHycDxFyGKsyHA0SV3nnoyXXOyhnMyrfHE/FzNbdj6eOSBvACQAVqdzyhwhzF5YTd0s2Gh/jToMU342y1+DigggDJDsFsy33eKU/VF3947oCbFthVPNOPAsI16ZhnveXFg3VgbLWIsOlEe1NnPlanJpO3ND0BCRL6MUCkGz3clctXBEWIgOOr1sgHK87j4zAxM8EEaazw/pujyM2UnySH84Bw/6Y7fl+Xwm6fMU3ZCu6vZYIw1f/yV3EfRsL1k8cJ5nsDKVZyoozj6JjGVwNKCtheSvSz1cJsUnS6t9zkguzQvf70qOvfVn3jPjY6vhZQgtngHZU0Pe084mOrFGEeb6VynIpkbxN+veOrk+mP/hKekrOIzgAqruLVLXXTH1N9J98noig+Poq6ieFhitV4p2Tx/Y1dxv+a7ap11qSvOKG5BlDxnFyKh6Vpv6adS/K6ZcLGUQvLrAB9s/SW/Lb3ASq57QtvP8+Pvlaedav+a/T3Hn9jPMzflxqfD9uzjGH4ztR3F426EO40dc223ir21cKKPBcqeM1/TdMDEV10cp7xbqGYXwNo1jeoYiUi22ZV0KZI2poaC2y5zbAQcKabrJJiERs7Za3WXzO0a40cCBo8U0/l5po89feD660AV6ZtBToO59dBzpY64p8UBCKwoy5saoJD6RWZFSpXLUBNeWqlNO+4mhnylwbsEu8szhuPc41Qx5ub7o8+0oj85OeHG/pdjnTuxgyRCEK1oC7MZvVUc06U55o0yhBw1wokgBfKLRC2AVmVwTyg9fuN1kWdf9bK4VRPzKap/LxNciX1KTqjxGb3JuRP9eYqbqtSlC4Blmh13QocAJsBMlrBYxouN4HNLRTbDoVOSmBvsTyQ2KZTtwytq9kw+sD1bLtoXI7xHZoUfMVV7jQhqKcTSSxV4W9aQQ4LfL8nirWyD6Fa2Q+Yy8Yy4g8O8Oiuip+phjwJ23tiuYcdOUH3TD7Y4FGk0QyRj2mFbdlXYu+chJnolDixVNkIIRkQUfpfa1+LLJvbA22A5pP+/k8j6NrHxDBia8ZOaxF2WIsgVcR6xY5vDTMkEd6wAOL9hOZ2sWNb1SrLpz8jU1z2ykimAS8RuOLe4XiAmSEzEG3nNw5Gt0JDhai5bXMigyjDzOUUnIuwTahOWtkp4uZxD43HwPDqqmPg22tAZmjsgl5mbtXGY+qWG3g5c8MO70wSlkmTBGCgQSMn6gfWtmNvp6vc56sy5LW2BsZcbaFdvgtAjWNwWtnPCr3cZksRHa1RURSDDusLqhxam84dXhxdkJ2+j+EFr6o/lurpHY6A6STH6DOsVvlhzCKmzvmuYLzZtrQrLehOL1Ff94iUhlfgh9Do4rHyyIY8bFUm7qXDYLkOUF0MK1UcJ5JPaZPDctrhPDvxZGaePcgwB9WBX3uSJI5Vq3YWj1OFyJadxcK27Shy6sWW/hZNp/qRIClSO+ahNsCvPl7m1HyFJafQYNmpA5hyR0QWdATIdDFHNuZxPZBluIETjTVjq9fZdcMgCAwmnprvWOdLHE3FQ0Rei4syUrCI4SbOnDrtLHUorKSgH2EODA9NFBjtdCdxBnQbh2gdcIJ+SAhqidEVBYcman8knMUS3M65bRYlXhBaVsVx8Mc0u0wGuak3nZo9iM3w37EDt3SyPuaRv/AMIwjC0GUSsr9W0wcYcCrP7bKD6ji39t2HeeRIR3XVzo0mjQXLPgO5EXVu8sscVLYd+SWSJFmWJUlVZUb+9kRO7wszbEpncMvfTon3Qp0IU1fu6ueEN6V39HUb2u0NjsWDF7iv7w9JneHHoRij4hnpC1EL7B96MkIAi+L+ACHb9ty6tz7oh8bgO+MDYvMhjkjs1iLLsSW4S0DY4+UcQpf/eDCufUYEhNSzygzLFkPoHRbdAyCI+VaJuWyczrXj+I4B7TpBa9nK2A7cs4WADyXNpVVT0pzG9wwIHIm1tmbdRWAELeCuAe3Swr4tMmL73gF5jHLvx/UG3Dkghw1QxQaQN84U4XMBmTjb/lKAkPx8HUDRDpD4VQBJ/BTCdM+4v4KFOKCGmdpfoA6ZU0v/KmmbAcIz5uKXAWTjVF8Um3FjcP8WCh6mojvdz3/H74ZG7oei8GFqifsJt+vE9J4BUZw4ooWsPSBLve9+SMasjc1Qaw8CC9Fnd6x8oDunXGTZ4SJJUVvsyD4U9eC1hML+YDu0fGgAmYGTRwupfs/5e9jsOZ0HS5U6Dg7SuX5zpusxIHuntuOo8gvb+1XZB3H2Pv/4YqLHLR9aMwVrmCyHKy5RXGhq24vF4sXZi2xL9LTLSeqfuJh5rqp57h2KcZHgrmvAu9Vlex8lZNuxXC65R/upKvuV5zZqFOXOf+R/9blc9XAmYSVuI9aB6NdIe3Z6sNF3mVTPFvdatBTcqdwskZeT0O1oio98OBCzJfqnS+vhpxVr4cbteIPkee7k/FflT0ujttmytlmf0UYD0XrGsTnCjs9ypWsE7Of/5Ajzq9JlWWEAAAAASUVORK5CYII=';
function mailHtml_(html, logoSrc, link, email) {
  var A = 'font-family:Arial,Helvetica,sans-serif;', okMail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || ''));
  var contact = [link ? '<a href="' + link + '" style="color:#1B4DA0;font-weight:bold;text-decoration:none">Open People Hub &#8250;</a>' : '',
    okMail ? '<span style="color:#7FA6D9">&#9993;</span>&nbsp; <a href="mailto:' + email + '" style="color:#1B4DA0;text-decoration:underline">' + email + '</a>' : ''].filter(String).join('&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;');
  return '<div style="' + A + 'font-size:15px;color:#2C2C2C;line-height:1.55;max-width:620px">' + html +
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:620px;border-collapse:collapse;margin-top:36px">' +
    '<tr><td colspan="2" style="border-top:6px solid #10213B;font-size:0;line-height:0;padding:0">&nbsp;</td></tr>' +
    '<tr><td style="width:104px;padding:24px 20px 16px 0;vertical-align:middle"><img src="' + logoSrc + '" width="104" height="48" alt="Acacia Home Builders" style="display:block;border:0;outline:none"></td>' +
    '<td style="padding:24px 0 16px;vertical-align:middle"><div style="' + A + 'font-size:22px;font-weight:bold;color:#10213B;line-height:1.2">People Hub</div>' +
    '<div style="' + A + 'font-size:13px;font-weight:bold;letter-spacing:2.5px;color:#3E7B3A;margin-top:6px">HUMAN RESOURCES &nbsp;&middot;&nbsp; ACACIA HBC</div></td></tr>' +
    (contact ? '<tr><td colspan="2" style="background:#F6F8F6;border-top:1px solid #ECEFEC;border-bottom:1px solid #ECEFEC;padding:11px 14px;' + A + 'font-size:14px;color:#2C2C2C">' + contact + '</td></tr>' : '') +
    '<tr><td colspan="2" style="padding:12px 0 0;' + A + 'font-size:12px;line-height:1.6;color:#A3A3A3">This email and any attachments are confidential and intended solely for the use of the named recipient(s). If you have received this message in error, please notify the sender immediately and permanently delete it from your system.</td></tr>' +
    '</table></div>';
}
/* ---------- Manual reminder: HR picks what to mention, nothing goes out on its own ---------- */
/** Escaped text with web links made clickable, for emails. */
function hLinks_(x) { return h_(x).replace(/\b(https?:\/\/|www\.)[^\s<]+/gi, function (u) { var m = u.match(/[.,;:!?)\]]+$/), tail = m ? m[0] : '', url = tail ? u.slice(0, -tail.length) : u, href = /^www\./i.test(url) ? 'https://' + url : url;
  return '<a href="' + href + '" style="color:#1B4DA0">' + url + '</a>' + tail; }); }
function h_(x) { return String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
/** Everything this person still owes, each with the line that goes in the email and the page that fixes it. */
function owed_(e) {
  var t = today_(), out = [], link = String(S_('PortalURL') || '').replace(/#.*$/, '');
  var f = file201Of_(e, t), miss = f.Items.filter(function (i) { return i.State !== 'On file'; });
  if (miss.length) out.push({ key: '201', title: 'Submit your 201 requirements', detail: miss.map(function (i) { return i.Item + (i.State === 'Expired' ? ' (expired)' : ''); }).join(', '), how: 'Kindly send copies to HR.' + (miss.some(function (i) { return i.Kind === 'id'; }) ? ' You can also add your ID numbers yourself in People Hub under Profile.' : ''), href: link + '#/profile' });
  rows_('LeaveRequests').filter(function (r) { return r.EmpID === e.EmpID && certNeeded_(r, t); }).forEach(function (r) {
    out.push({ key: 'cert:' + r.ReqID, title: 'Upload your medical certificate', detail: 'Sick leave on ' + ld_(r.StartDate) + (r.EndDate && r.EndDate !== r.StartDate ? ' to ' + ld_(r.EndDate) : ''), page: 'Leave', href: link + '#/leave' });
  });
  rows_('Evaluations').filter(function (v) { return v.EmpID === e.EmpID && v.Status === 'Final' && v.Released !== 'N' && !v.AcknowledgedAt; }).forEach(function (v) {
    out.push({ key: 'eval:' + v.EvalID, title: 'Acknowledge your evaluation', detail: v.Type + (v.ReleasedAt ? ', released ' + ld_(String(v.ReleasedAt).slice(0, 10)) : ''), page: 'My evaluations', href: link + '#/reviews' });
  });
  var cmap = courseMap_();
  rows_('TrainingPlan').filter(function (x) { return x.EmpID === e.EmpID && trainingItem_(x, cmap, t).Overdue; }).forEach(function (x) {
    out.push({ key: 'course:' + x.CourseID, title: 'Finish an overdue course', detail: ((cmap[x.CourseID] || {}).Title || x.CourseID) + ', due ' + ld_(x.DueDate), page: 'Training', href: link + '#/training' });
  });
  try {
    if (!noLogin_(e)) memos_({ mine: true }, userInfo_(e)).memos.filter(function (m) { return m.Kind === 'Memo' && !m.AckAt; }).forEach(function (m) {
      out.push({ key: 'memo:' + m.MemoID, title: 'Read and acknowledge the memo', detail: m.Title, page: 'Announcements', href: link + '#/announcements/' + m.MemoID });
    });
  } catch (x) { }
  try {
    if (!noLogin_(e)) surveys_({ mine: true }, userInfo_(e)).filter(function (v) { return !v.Answered; }).forEach(function (v) {
      out.push({ key: 'survey:' + v.SurveyID, title: 'Answer the survey', detail: v.Title + (v.Closes ? ', closes ' + ld_(v.Closes) : ''), page: 'Home', href: link + '#/survey/' + v.SurveyID });
    });
  } catch (x) { }
  return out;
}
/** Reminder emails sent to one person, newest first: the Reminders tab, plus older ones that were only noted in the ChangeLog. */
function remindersFor_(empId) {
  var nm = function (id) { try { return name_(emp_(id)); } catch (x) { return id || ''; } }, seen = {}, out = [];
  try { rows_('Reminders').forEach(function (r) { if (r.EmpID !== empId) return; var at = String(r.SentAt || ''); seen[at.slice(0, 16)] = 1;
    out.push({ At: at, Subject: String(r.Subject || ''), Items: String(r.Items || ''), Note: String(r.Note || ''), By: nm(r.SentBy), To: String(r.To || '') }); }); } catch (x) { }
  try { rows_('ChangeLog').forEach(function (c) { if (c.EmpID !== empId || c.Field !== 'Reminder sent') return; var at = String(c.ChangedAt || ''); if (seen[at.slice(0, 16)]) return;
    out.push({ At: at, Subject: '', Items: String(c.NewValue || ''), Note: '', By: nm(c.ChangedBy), To: '' }); }); } catch (x) { }
  return out.sort(function (a, b) { return a.At < b.At ? 1 : -1; });
}
function reminderItems_(req, user) {
  var e = emp_(req.empId), why = mailBlock_(e), sup = e.SupervisorID ? people_().filter(function (p) { return p.EmpID === e.SupervisorID; })[0] : null;
  return { name: name_(e), first: e.FirstName || name_(e).split(' ')[0], email: String(e.Email || '').trim(), blocked: why === 'error' ? '' : why, coordinator: sup ? name_(sup) : '', lastReminder: (remindersFor_(e.EmpID)[0] || {}).At || '', items: owed_(e).map(function (i) { return { key: i.key, title: i.title, detail: i.detail }; }) };
}
function sendReminder_(req, user) {
  var e = emp_(req.empId), keys = req.keys || [], first = e.FirstName || name_(e).split(' ')[0];
  var items = owed_(e).filter(function (i) { return keys.indexOf(i.key) >= 0; });
  if (!items.length) fail_('Pick at least one thing to remind them about.');
  var why = mailBlock_(e);
  if (why === 'level') fail_('Merchandisers don’t get People Hub emails. Ask their coordinator to follow up.');
  if (why === 'noemail') fail_('There’s no email address on ' + first + '’s profile.');
  if (why === 'off') fail_('People Hub emails are turned off (EmailNotifications in Settings).');
  if (why === 'quota') fail_('Today’s email limit is used up. Try again tomorrow.');
  var subject = String(req.subject || '').trim() || (items.length === 1 ? items[0].title : items.length + ' things to finish in People Hub');
  var note = String(req.note || '').trim(), btn = function (href, label) { return '<a href="' + h_(href) + '" style="display:inline-block;background:#1B4DA0;color:#fff;text-decoration:none;font-weight:bold;padding:11px 22px;border-radius:999px">' + label + '</a>'; };
  var html = '<p>Good day, ' + h_(first) + '!</p>' + (note ? '<p>' + h_(note).replace(/\n/g, '<br>') + '</p>' : '') +
    (items.length === 1
      ? '<p>This is a friendly reminder to kindly ' + h_(items[0].title.charAt(0).toLowerCase() + items[0].title.slice(1)) + ': ' + h_(items[0].detail) + '. ' + h_(items[0].how || 'You can do it in People Hub under ' + items[0].page + '.') + '</p><p>' + btn(items[0].href, 'Do it now') + '</p>'
      : '<p>This is a friendly reminder to kindly accomplish the following in People Hub:</p><ul style="padding-left:20px">' + items.map(function (i) { return '<li style="margin-bottom:6px"><b>' + h_(i.title) + '</b>: ' + h_(i.detail) + '</li>'; }).join('') + '</ul><p>' + btn(String(S_('PortalURL') || ''), 'Open People Hub') + '</p>') +
    '<p>Thank you!</p>';
  var r = sendNow_(String(e.Email).trim(), subject, html); logMail_(e, subject, r);
  if (r !== 'sent') fail_('The email didn’t go out. Try again in a minute.');
  var at = now_(), what = items.map(function (i) { return i.title; }).join('; ');
  append_('ChangeLog', [{ ChangedAt: at, EmpID: e.EmpID, Field: 'Reminder sent', OldValue: '', NewValue: what, ChangedBy: user.empId }]);
  try { ensureCols_('Reminders', SCHEMA.Reminders); } catch (x) { }
  append_('Reminders', [{ SentAt: at, EmpID: e.EmpID, To: String(e.Email).trim(), Subject: subject, Items: what, Note: note.slice(0, 1000), SentBy: user.empId }]);
  return { sent: items.length, to: String(e.Email).trim() };
}

function sendNow_(to, subject, html) {
  try {
    var e = { Email: to };
    to = String(e.Email).trim(); var link = S_('PortalURL'), reply = String(S_('EmailReplyTo') || '').trim();
    var from = String(S_('EmailFrom') || '').trim(), ok = function (x) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x); };
    var opt = { to: to, subject: subject, name: S_('EmailSenderName') || 'Acacia People Hub', htmlBody: mailHtml_(html, 'cid:acaciaTree', link, reply || from) };
    try { opt.inlineImages = { acaciaTree: Utilities.newBlob(Utilities.base64Decode(MAIL_LOGO_), 'image/png', 'acacia.png') }; } catch (x) { }
    if (ok(reply)) opt.replyTo = reply;
    if (ok(from)) {
      try { GmailApp.sendEmail(to, subject, '', { htmlBody: opt.htmlBody, inlineImages: opt.inlineImages, from: from, name: opt.name, replyTo: opt.replyTo || from }); return 'sent'; }
      catch (x) { /* alias not set up in Gmail yet: fall through so the email still goes out */ }
    }
    MailApp.sendEmail(opt);
    return 'sent';
  } catch (x) { return 'error'; }
}

function forgotPassword_(req) {
  var id = String(req.empId || '').trim().toUpperCase();
  var generic = { message: 'If your account can get email, we sent a temporary password. Merchandisers and anyone with no email on file: ask HR or your coordinator to reset it.' };
  if (!id) fail_('Enter your username.');
  var cache = CacheService.getScriptCache(), k = 'R:' + id, n = +(cache.get(k) || 0);
  if (n >= 3) fail_('Too many reset requests. Try again in an hour, or ask HR.');
  cache.put(k, String(n + 1), 3600);
  var e = people_().filter(function (p) { return p.EmpID.toUpperCase() === id; })[0];
  if (!e || e.PortalRole === 'Disabled' || leftCo_(e) || noLogin_(e) || mailBlock_(e)) return generic; // never reset a password we can't deliver
  var pw = tempPassword_();
  var r = withLock_(function () { MEMO = {}; var fresh = emp_(e.EmpID); setPassword_(fresh, pw, true); return notify_(fresh, 'Your People Hub temporary password',
    'Hi ' + fresh.FirstName + ',<br><br>Someone asked to reset your People Hub password. Your temporary password is:<br><br><b style="font-size:20px;letter-spacing:2px">' + pw +
    '</b><br><br>Log in with your username (<b>' + fresh.EmpID + '</b>) and this password. You’ll pick a new one right after. If you didn’t ask for this, tell HR.', true); });
  if (r !== 'sent') fail_('We couldn’t send the email right now. Ask HR to reset your password.');
  return generic;
}

// ===========================================================================
// HOME (one call) & MY TEAM (for supervisors)
// ===========================================================================

function home_(req, user) {
  var t = today_(), e = emp_(user.empId);
  return {
    leave: leave_({}, user), payslips: payslips_({}, user).slice(0, 3), training: training_({}, user),
    tasks: rows_('Tasks').filter(function (x) { return x.EmpID === user.empId && x.Owner === 'Employee' && x.Status === 'Open'; }).map(clean_),
    stores: myStores_(e, t),
    feedback: rows_('PeerReviews').filter(function (p) { return p.ReviewerID === user.empId && p.Status === 'Requested'; }).map(function (p) { var n = p.EmpID; try { n = name_(emp_(p.EmpID)); } catch (x) { } return { PeerID: p.PeerID, Name: n, RequestedAt: p.RequestedAt }; }),
    certs: rows_('LeaveRequests').filter(function (r) { return r.EmpID === user.empId && certNeeded_(r, t); }).map(function (r) { return { ReqID: r.ReqID, StartDate: r.StartDate, EndDate: r.EndDate }; }),
    toFill: rows_('Evaluations').filter(function (v) { return v.EvalID && (v.Status === 'Open' || v.Status === 'Draft') && (v.EvaluatorID === user.empId || (!v.EvaluatorID && supOf_(v.EmpID) === user.empId)); })
      .map(function (v) { var n = v.EmpID; try { n = name_(emp_(v.EmpID)); } catch (x) { } return { EvalID: v.EvalID, EmpID: v.EmpID, Name: n, Type: v.Type, Status: v.Status, Direct: supOf_(v.EmpID) === user.empId }; }),
    surveys: surveys_({ mine: true }, user).filter(function (s) { return !s.Answered; }).map(function (s) { return { SurveyID: s.SurveyID, Title: s.Title, Closes: s.Closes }; }),
    memos: memos_({ mine: true }, user).memos.filter(function (m) { return m.Kind === 'Memo' && !m.AckAt; }).map(function (m) { return { MemoID: m.MemoID, Title: m.Title, PostedAt: m.PostedAt }; }),
    selfTodo: (function () { try { return mySelf_({}, user).open.filter(function (x) { return x.Status !== 'Submitted'; }).map(function (x) { return { Type: x.Type, PeriodName: x.PeriodName, Closes: x.Closes, PeriodID: x.PeriodID, Started: x.Status === 'Draft' }; }); } catch (y) { return []; } })(),
    probReview: hrReviewer_(user) ? rows_('Evaluations').filter(function (v) { return v.EvalID && v.EmpID !== user.empId && probStage_(v) === 'HR'; }).map(probItem_) : [],
    probDecide: rows_('Evaluations').filter(function (v) { return v.EvalID && v.EmpID !== user.empId && probStage_(v) === 'Decide' && v.DecideBy === user.empId; }).map(probItem_),
    toAck: rows_('Evaluations').filter(function (v) { return v.EmpID === user.empId && v.Status === 'Final' && v.Released === 'Y' && !v.AcknowledgedAt; }).map(function (v) { return { EvalID: v.EvalID, Type: v.Type }; }),
    teamPending: userIsSupervisor_(user.empId) ? rows_('LeaveRequests').filter(function (r) { return r.Status === 'Pending' && supOf_(r.EmpID) === user.empId && leaveTurn_(user, r); }).length : null
  };
}

function probItem_(v) { var n = v.EmpID; try { n = name_(emp_(v.EmpID)); } catch (x) { } return { EvalID: v.EvalID, EmpID: v.EmpID, Name: n, Recommendation: v.Recommendation || '', ReleasedAt: String(v.ReleasedAt || '').slice(0, 10), HRReviewAt: String(v.HRReviewAt || '').slice(0, 10) }; }
function supOf_(empId) { var p = people_().filter(function (x) { return x.EmpID === empId; })[0]; return p ? p.SupervisorID : ''; }
function userIsSupervisor_(id) { var t = today_(); return people_().some(function (p) { return p.SupervisorID === id && isActive_(p, t); }); }

function myTeam_(req, user) {
  var t = today_(), down = downline_(user.empId), team = people_().filter(function (p) { return down[p.EmpID] === 1; });
  var all = people_().filter(function (p) { return down[p.EmpID]; });
  if (!all.length && !can_(user, 'records')) fail_('You don’t have anyone reporting to you.');
  var th = thumbs_(), onLeave = {}, pend = {}, tr = {}, last = {}, cm = courseMap_();
  rows_('LeaveRequests').forEach(function (r) { if (!down[r.EmpID]) return; if (r.Status === 'Approved' && r.StartDate <= t && r.EndDate >= t) onLeave[r.EmpID] = r.EndDate; if (r.Status === 'Pending') pend[r.EmpID] = (pend[r.EmpID] || 0) + 1; });
  rows_('TrainingPlan').forEach(function (x) { if (!down[x.EmpID]) return; var i = trainingItem_(x, cm, t), a = tr[x.EmpID] = tr[x.EmpID] || { done: 0, total: 0, overdue: 0 };
    if (x.Status === 'Waived') return; a.total++; if (x.Status === 'Completed') a.done++; if (i.Overdue) a.overdue++; });
  rows_('Evaluations').forEach(function (v) { if (down[v.EmpID] && v.Status === 'Final' && (!last[v.EmpID] || last[v.EmpID].EvalDate < v.EvalDate)) last[v.EmpID] = v; });
  return {
    people: all.map(function (e) { var s = summary_(e, false); s.Thumb = th[e.EmpID.toUpperCase()] || ''; s.OnLeaveUntil = onLeave[e.EmpID] || ''; s.Depth = down[e.EmpID];
      s.Stores = myStores_(e, t).map(function (x) { return x.StoreName; }).join(', ');
      s.PendingLeave = pend[e.EmpID] || 0; var a = tr[e.EmpID] || { done: 0, total: 0, overdue: 0 }; s.TrainingDone = a.done; s.TrainingTotal = a.total; s.TrainingOverdue = a.overdue;
      var lv = last[e.EmpID]; s.LastReview = lv ? { Type: lv.Type, EvalDate: lv.EvalDate, Score: lv.OverallScore, Rating: lv.Rating } : null; return s; })
      .sort(function (a, b) { return a.Depth - b.Depth || levelRank_(a.Level) - levelRank_(b.Level) || String(a.Name).localeCompare(String(b.Name)); }),
    direct: team.length,
    queue: leaveQueue_(req, user),
    tasks: (function () { var ids = {}, nm = {}; team.forEach(function (e) { ids[e.EmpID] = 1; nm[e.EmpID] = name_(e); });
      return rows_('Tasks').filter(function (x) { return ids[x.EmpID] && x.Owner === 'Supervisor' && x.Status === 'Open'; })
        .map(function (x) { var o = clean_(x); o.Name = nm[x.EmpID]; o.Overdue = isIso_(x.DueDate) && x.DueDate < t; return o; }); })()
  };
}

// ===========================================================================
// STORES, ROSTER, COVERAGE, LABOR COST
// ===========================================================================

var DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
function daySet_(s) { var m = {}; String(s || '').split(/[,\s]+/).forEach(function (d) { d = d.charAt(0).toUpperCase() + d.slice(1, 3).toLowerCase(); if (DAYS.indexOf(d) >= 0) m[d] = 1; }); return m; }
function rosterActive_(r, date) { return r.EmpID && r.StoreCode && (!r.From || r.From <= date) && (!r.To || r.To >= date); }
function storeMap_() { return memo_('storeMap', function () { var m = {}; rows_('Stores').forEach(function (s) { if (s.StoreCode) m[s.StoreCode] = s; }); return m; }); }
function myStores_(e, date) {
  var sm = storeMap_();
  return rosterRows_().filter(function (r) { return r.EmpID === e.EmpID && rosterActive_(r, date); })
    .map(function (r) { var st = sm[r.StoreCode] || {}; return { StoreCode: r.StoreCode, StoreName: st.StoreName || r.StoreCode, Region: st.Region || st.Area || '', Days: Object.keys(daySet_(r.Days)).join(', ') }; });
}
/* ----- Merchandiser monthly reports (Inventory count first). Coordinators record each month: On time, Late or Missing.
   Dings: Missing 1, Late ½. Flagged for HR: any Missing, or Late two months in a row. A flag stays until HR marks it handled. ----- */
var MR_DING_ = { 'On time': 0, 'Late': 0.5, 'Missing': 1 };
function mrTypes_() { return String(S_('MerchMonthlyReports') || 'Inventory count').split(',').map(function (x) { return x.trim(); }).filter(Boolean); }
function mrDue_(month) { var y = +month.slice(0, 4), m = +month.slice(5, 7), n = m === 12 ? (y + 1) + '-01' : y + '-' + ('0' + (m + 1)).slice(-2), d = Math.max(1, Math.min(28, SN_('MerchReportDueDay') || 5)); return n + '-' + ('0' + d).slice(-2); }
function mrPrev_(month) { var y = +month.slice(0, 4), m = +month.slice(5, 7); return m === 1 ? (y - 1) + '-12' : y + '-' + ('0' + (m - 1)).slice(-2); }
function mrLbl_(month) { var M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']; return M[+month.slice(5, 7) - 1] + ' ' + month.slice(0, 4); }
/** Who the user may record for: HR (people or stores) everyone; a coordinator their own merchandisers. */
function mrScope_(user) { return can_(user, 'people') || can_(user, 'stores') ? null : downline_(user.empId); }
function mrRows_() { try { return rows_('MerchReports').filter(function (r) { return r.RepID && r.EmpID && /^\d{4}-\d{2}$/.test(String(r.Month)); }); } catch (x) { return []; } }
/** Flags: each Missing, and each Late when the same person was also late the month before (any store), until HR marks it handled. */
function mrFlags_(rows) {
  var late = {}, out = [], sm = storeMap_();
  rows.forEach(function (r) { if (r.Status === 'Late') late[r.EmpID + '|' + r.Report + '|' + r.Month] = r; });
  rows.forEach(function (r) {
    if (r.HRDoneAt) return;
    var prev = late[r.EmpID + '|' + r.Report + '|' + mrPrev_(r.Month)], at = r.Store ? ' at ' + ((sm[r.Store] || {}).StoreName || r.Store) : '';
    if (r.Status === 'Missing') out.push({ RepID: r.RepID, EmpID: r.EmpID, Report: r.Report, Month: r.Month, Store: r.Store || '', Why: r.Report + at + ' missing for ' + mrLbl_(r.Month) });
    else if (r.Status === 'Late' && prev) out.push({ RepID: r.RepID, EmpID: r.EmpID, Report: r.Report, Month: r.Month, Store: r.Store || '', Why: r.Report + at + ' late two months in a row (' + mrLbl_(prev.Month) + ', ' + mrLbl_(r.Month) + ')' });
  });
  return out;
}
/** Who owes a count for a month. A merchandiser assigned to one store owes their store's count (a rover may send it for them; it still counts as theirs).
   A rover (assigned to two or more stores that month) owes one count per store with nobody stationed there. */
function mrSlots_(people, month, mStart, mEnd, all, report) {
  var sm = storeMap_(), ids = {}; people.forEach(function (e) { ids[e.EmpID] = 1; });
  var stores = {};
  rosterRows_().forEach(function (r) { if (ids[r.EmpID] && r.StoreCode && (!r.From || r.From <= mEnd) && (!r.To || r.To >= mStart)) { var m = stores[r.EmpID] = stores[r.EmpID] || []; if (m.indexOf(r.StoreCode) < 0) m.push(r.StoreCode); } });
  var stationed = {}; Object.keys(stores).forEach(function (id) { if (stores[id].length === 1) stationed[stores[id][0]] = 1; });
  var out = [];
  people.forEach(function (e) {
    var mine = stores[e.EmpID] || [], had = all.filter(function (x) { return x.EmpID === e.EmpID && x.Month === month && x.Report === report; });
    if (mine.length < 2) { out.push({ e: e, Store: '', StoreName: mine[0] ? (sm[mine[0]] || {}).StoreName || mine[0] : '' }); return; }
    var codes = mine.filter(function (c) { return !stationed[c]; }).sort();
    had.forEach(function (x) { if (x.Store && codes.indexOf(x.Store) < 0) codes.push(x.Store); }); // already recorded: keep showing it
    codes.forEach(function (c) { out.push({ e: e, Store: c, StoreName: (sm[c] || {}).StoreName || c, Rover: true }); });
  });
  return out;
}
function mrDings_(rows, empId, since) { return rows.reduce(function (a, r) { return a + (r.EmpID === empId && r.Month > since ? MR_DING_[r.Status] || 0 : 0); }, 0); }
function merchReports_(req, user) {
  var t = today_(), mine = mrScope_(user), types = mrTypes_();
  if (mine && !Object.keys(mine).length) fail_('You don’t have access to that.');
  var cur = t.slice(0, 7), month = /^\d{4}-\d{2}$/.test(String(req.month || '')) ? req.month : t >= mrDue_(mrPrev_(cur)) ? mrPrev_(cur) : mrPrev_(mrPrev_(cur));
  if (month > cur) fail_('That month hasn’t started yet.');
  var report = types.indexOf(req.report) >= 0 ? req.report : types[0], all = mrRows_(), since = (+cur.slice(0, 4) - 1) + cur.slice(4); // dings count over the last 12 months (after this month last year)
  var mStart = month + '-01', mEnd = addDays_(mrDue_(month).slice(0, 7) + '-01', -1);
  var people = trainees_(t).concat(people_().filter(function (e) { var s = summary_(e, false); return isFieldStaff_(s) && isActive_(e, mStart) && !isActive_(e, t); }))
    .filter(function (e) { return (!mine || mine[e.EmpID]) && (!e.HireDate || e.HireDate <= mEnd); });
  var seen = {}, flags = mrFlags_(all), fl = {}; flags.forEach(function (f) { (fl[f.EmpID] = fl[f.EmpID] || []).push(f); });
  people = people.filter(function (e) { if (seen[e.EmpID]) return false; seen[e.EmpID] = 1; return true; });
  var list = mrSlots_(people, month, mStart, mEnd, all, report).map(function (x) {
    var e = x.e, s = summary_(e, false), r = all.filter(function (y) { return y.EmpID === e.EmpID && y.Month === month && y.Report === report && String(y.Store || '') === x.Store; })[0];
    return { EmpID: e.EmpID, Key: e.EmpID + (x.Store ? '@' + x.Store : ''), StoreCode: x.Store, Rover: !!x.Rover, Name: name_(e), Store: x.StoreName || s.Location || '', Coordinator: s.Supervisor || '', CoordinatorID: e.SupervisorID || '', Status: r ? r.Status : '', Notes: r ? r.Notes || '' : '',
      Dings: mrDings_(all, e.EmpID, since), Flags: fl[e.EmpID] || [] };
  }).sort(function (a, b) { return a.Name < b.Name ? -1 : a.Name > b.Name ? 1 : a.Store < b.Store ? -1 : 1; });
  var nm = {}; people_().forEach(function (e) { nm[e.EmpID] = name_(e); });
  var hr = !mine, hist = [];
  if (req.history) { var who = {}; people.concat(trainees_(t)).forEach(function (e) { if (!who[e.EmpID]) { var s = summary_(e, false); who[e.EmpID] = { Name: name_(e), Store: s.Location || '', Coordinator: s.Supervisor || '', Agency: e.Agency || '' }; } });
    hist = all.filter(function (r) { return !mine || mine[r.EmpID]; }).map(function (r) { var w = who[r.EmpID] || { Name: nm[r.EmpID] || r.EmpID, Store: '', Coordinator: '', Agency: '' };
      return { Month: r.Month, Report: r.Report, ID: r.EmpID, Name: w.Name, Store: r.Store ? (storeMap_()[r.Store] || {}).StoreName || r.Store : w.Store, Rover: r.Store ? 'Yes' : '', Coordinator: w.Coordinator, Agency: w.Agency, Status: r.Status, Ding: MR_DING_[r.Status] || 0, Notes: r.Notes || '',
        RecordedBy: nm[r.RecordedBy] || r.RecordedBy || '', RecordedAt: String(r.RecordedAt || '').slice(0, 16), HandledBy: nm[r.HRDoneBy] || r.HRDoneBy || '', HandledAt: String(r.HRDoneAt || '').slice(0, 16), HRNote: r.HRNote || '' }; })
      .sort(function (a, b) { return a.Month < b.Month ? 1 : a.Month > b.Month ? -1 : a.Name < b.Name ? -1 : 1; }); }
  return { month: month, report: report, types: types, due: mrDue_(month), people: list, hr: hr, history: hist,
    flagged: flags.filter(function (f) { return !mine || mine[f.EmpID]; }).map(function (f) { var o = Object.assign({}, f); o.Name = nm[f.EmpID] || f.EmpID; o.Dings = mrDings_(all, f.EmpID, since); return o; })
      .sort(function (a, b) { return a.Month < b.Month ? 1 : -1; }) };
}
function saveMerchReports_(req, user) {
  var mine = mrScope_(user), month = String(req.month || ''), report = String(req.report || ''), t = today_();
  if (!/^\d{4}-\d{2}$/.test(month)) fail_('Pick a month.');
  if (month > t.slice(0, 7)) fail_('That month hasn’t started yet.');
  if (mrTypes_().indexOf(report) < 0) fail_('Pick a report.');
  var ok = {}; trainees_(t).concat(people_()).forEach(function (e) { ok[e.EmpID] = 1; });
  var all = mrRows_(), keep = {}, add = [], n = 0, changed = 0;
  (req.entries || []).forEach(function (x) {
    if (!x || !ok[x.empId]) return;
    if (mine && !mine[x.empId]) fail_('You can only record your own merchandisers.');
    var st = String(x.status || ''); if (st && !MR_DING_.hasOwnProperty(st)) fail_('Status must be On time, Late or Missing.');
    var store = String(x.store || '').trim().toUpperCase().slice(0, 40);
    var old = all.filter(function (r) { return r.EmpID === x.empId && r.Month === month && r.Report === report && String(r.Store || '') === store; })[0];
    if (old && old.HRDoneAt && old.Status !== st) fail_(nm_(x.empId) + '’s ' + mrLbl_(month) + (store ? ' (' + ((storeMap_()[store] || {}).StoreName || store) + ')' : '') + ' was already handled by HR. Ask HR to change it.');
    if (old) keep[old._row] = 1;
    if (!st) { if (old) changed++; return; }
    if (old && old.Status === st && String(old.Notes || '') === String(x.notes || '')) { add.push(strip_(old)); return; }
    add.push({ RepID: old ? old.RepID : 'MR-' + month + '-' + x.empId + '-' + (mrTypes_().indexOf(report) + 1) + (store ? '-' + store : ''), EmpID: x.empId, Month: month, Report: report, Status: st, Notes: String(x.notes || '').slice(0, 300),
      RecordedBy: user.empId, RecordedAt: now_(), HRDoneBy: old ? old.HRDoneBy || '' : '', HRDoneAt: old ? old.HRDoneAt || '' : '', HRNote: old ? old.HRNote || '' : '', Store: store });
    n++;
  });
  rewrite_('MerchReports', function (r) { return !keep[r._row]; }, add);
  var flags = mrFlags_(mrRows_()).filter(function (f) { return f.Month === month && f.Report === report; });
  return { saved: n, cleared: changed, flagged: flags.length };
}
function nm_(id) { try { return name_(emp_(id)); } catch (x) { return id; } }
function strip_(r) { var o = {}; Object.keys(r).forEach(function (k) { if (k !== '_row' && k !== '_raw') o[k] = r[k]; }); return o; }
/** HR: a flag was handled (talked to them, coaching, or a case opened). It stays on record; the flag clears. */
function merchFlagDone_(req, user) {
  if (mrScope_(user)) fail_('Only HR can clear a flag.');
  var r = mrRows_().filter(function (x) { return x.RepID === req.repId; })[0]; if (!r) fail_('That record changed. Refresh and try again.');
  var note = String(req.note || '').trim(); if (!note) fail_('Add a note: what was done.');
  update_('MerchReports', r, { HRDoneBy: user.empId, HRDoneAt: now_(), HRNote: note.slice(0, 500) });
  return { ok: true };
}
function isFieldStaff_(s) { return /merchandiser/i.test(s.Level || '') || /merchandis/i.test(s.Department || '') || /merchandiser/i.test(s.Position || ''); }

function stores_(req) {
  var t = isIso_(req.date) ? req.date : today_(), dow = dow_(t), sm = storeMap_(), names = {}, th = thumbs_();
  var act = people_().filter(function (e) { return isActive_(e, t); }), supOf = {};
  act.forEach(function (e) { names[e.EmpID] = name_(e); supOf[e.EmpID] = e.SupervisorID; });
  var onLeave = {}; rows_('LeaveRequests').forEach(function (r) { if (r.Status === 'Approved' && r.StartDate <= t && r.EndDate >= t) onLeave[r.EmpID] = 1; });
  var roster = rosterRows_().filter(function (r) { return rosterActive_(r, t) && names[r.EmpID]; });
  var stores = Object.keys(sm).map(function (code) {
    var st = sm[code], req_ = num_(st.RequiredMerchandisers, 1), week = {};
    DAYS.forEach(function (d) { week[d] = roster.filter(function (r) { return r.StoreCode === code && daySet_(r.Days)[d]; }).length; });
    var todayList = roster.filter(function (r) { return r.StoreCode === code && daySet_(r.Days)[dow]; });
    var avail = todayList.filter(function (r) { return !onLeave[r.EmpID]; }).length;
    var cid = String(st.CoordinatorID || '').trim();
    return { StoreCode: code, StoreName: st.StoreName || code, Island: st.Island || '', Region: st.Region || st.Area || '', CoordinatorID: cid, Coordinator: names[cid] || '', Required: req_, Active: st.Active !== 'N',
      Today: todayList.map(function (r) { return { EmpID: r.EmpID, Name: names[r.EmpID], OnLeave: !!onLeave[r.EmpID] }; }),
      Available: avail, Gap: 0,
      Week: week, WeekGaps: st.Active === 'N' ? 0 : DAYS.filter(function (d) { return d !== 'Sun' && week[d] < req_; }).length,
      People: uniq_(roster.filter(function (r) { return r.StoreCode === code; }).map(function (r) { return names[r.EmpID]; })),
      Coordinators: names[cid] ? [names[cid]] : uniq_(roster.filter(function (r) { return r.StoreCode === code && supOf[r.EmpID] && names[supOf[r.EmpID]]; }).map(function (r) { return names[supOf[r.EmpID]]; })) };
  }).sort(function (a, b) { return String(a.StoreName).localeCompare(String(b.StoreName)); });
  // Coverage is headcount, not days: a store needs RequiredMerchandisers people assigned to it.
  stores.forEach(function (x) { x.Assigned = x.People.length; x.Gap = x.Active ? Math.max(0, x.Required - x.Assigned) : 0; });
  var assigned = {}; roster.forEach(function (r) { assigned[r.EmpID] = 1; });
  var unassigned = act.filter(function (e) { var s = summary_(e, false); return isFieldStaff_(s) && !assigned[e.EmpID]; })
    .map(function (e) { var s = summary_(e, false); return { EmpID: e.EmpID, Name: s.Name, Position: s.Position, Thumb: th[e.EmpID.toUpperCase()] || '' }; });
  var rosterOut = rosterRows_().filter(function (r) { return r.EmpID && (!r.To || r.To >= t); }).map(function (r) { var o = clean_(r); o.Name = names[r.EmpID] || r.EmpID; o.StoreName = (sm[r.StoreCode] || {}).StoreName || r.StoreCode; return o; });
  var field = act.filter(function (e) { return isFieldStaff_(summary_(e, false)); }).map(function (e) { return { EmpID: e.EmpID, Name: name_(e) }; });
  // Who each merchandiser reports to, grouped by coordinator, with the stores they cover
  var teams = {}, noSup = [];
  field.forEach(function (f) {
    var s = summary_(emp_(f.EmpID), false), st = uniq_(roster.filter(function (r) { return r.EmpID === f.EmpID; }).map(function (r) { return (sm[r.StoreCode] || {}).StoreName || r.StoreCode; }));
    var o = { EmpID: f.EmpID, Name: f.Name, Position: s.Position, Thumb: th[f.EmpID.toUpperCase()] || '', Stores: st };
    var sid = supOf[f.EmpID];
    if (!sid || !names[sid]) { noSup.push(o); return; }
    var g = teams[sid] = teams[sid] || (function () { var ss = summary_(emp_(sid), false); return { EmpID: sid, Name: names[sid], Position: ss.Position, Thumb: th[sid.toUpperCase()] || '', People: [] }; })();
    g.People.push(o);
  });
  stores.forEach(function (x) { var cid = x.CoordinatorID; if (!cid || !names[cid]) return;
    var g = teams[cid] = teams[cid] || (function () { var ss = summary_(emp_(cid), false); return { EmpID: cid, Name: names[cid], Position: ss.Position, Thumb: th[cid.toUpperCase()] || '', People: [] }; })();
    g.Stores = (g.Stores || 0) + 1; });
  return { date: t, day: dow, stores: stores, unassigned: unassigned, roster: rosterOut, field: field, hasRoster: roster.length > 0,
    teams: Object.keys(teams).map(function (k) { var g = teams[k], up = ''; try { up = emp_(k).SupervisorID || ''; } catch (x) { } g.Lead = teams[up] && up !== k ? up : ''; return g; })
      .sort(function (a, b) { return String(a.Name).localeCompare(String(b.Name)); }), noSupervisor: noSup,
    empty: stores.filter(function (x) { return x.Active && !x.People.length; }).map(function (x) { return { StoreCode: x.StoreCode, StoreName: x.StoreName, Region: x.Region, Island: x.Island }; }),
    totals: { empty: stores.filter(function (x) { return x.Active && !x.People.length; }).length, stores: stores.filter(function (x) { return x.Active; }).length, gapsToday: stores.reduce(function (a, x) { return a + x.Gap; }, 0), short: stores.filter(function (x) { return x.Active && x.Assigned && x.Gap > 0; }).length, uncovered: stores.filter(function (x) { return x.Active && x.Gap > 0; }).length } };
}

/* ---------- Admin corrections. Each one is noted in the ChangeLog tab with the old and new values. ---------- */
function editHistory_(req, user) {
  var h = rows_('History').filter(function (x) { return x.EmpID === req.empId && x._row === +req.row && String(x.EffectiveDate || '') === String(req.date || ''); })[0];
  if (!h) fail_('That entry changed since you opened the page. Refresh and try again.');
  var n = histRow_(h.EmpID, req.history || {});
  if (!n.EffectiveDate) fail_('Enter the effective date.');
  if (!n.Reason) n.Reason = h.Reason || '';
  var said = function (x) { return (x.EffectiveDate || 'no date') + ' ' + (x.Reason || '') + ': ' + (x.Position || '') + (x.BasicRate !== '' && x.BasicRate !== undefined ? ' @ ' + x.BasicRate : ''); };
  append_('ChangeLog', [{ ChangedAt: now_(), EmpID: h.EmpID, Field: 'History', OldValue: said(h), NewValue: said(n), ChangedBy: user.empId }]);
  update_('History', h, n);
  return true;
}
/** Leave balance corrections and opening balances: + adds days, − takes them away. */
function leaveAdjRows_(id) { return rows_('LeaveAdjustments').filter(function (a) { return a.EmpID === id; }).map(function (a) { return { Row: a._row, LeaveCode: a.LeaveCode, Date: a.Date, Days: num_(a.Days, 0), Reason: a.Reason || '', EnteredBy: a.EnteredBy || '' }; }).sort(function (a, b) { return a.Date < b.Date ? 1 : -1; }); }
function saveLeaveAdj_(req, user) {
  var e = emp_(req.empId), code = String(req.code || ''), date = String(req.date || ''), days = num_(req.days, NaN), why = String(req.reason || '').trim().slice(0, 200);
  if (!leaveTypes_().some(function (t) { return t.Code === code; })) fail_('Pick a leave type.');
  if (!isIso_(date)) fail_('Pick the date it counts from.');
  if (isNaN(days) || !days || Math.abs(days) > 365) fail_('Enter the days to add, or a minus number to take away, e.g. 2 or -1.5.');
  if (!why) fail_('Say why, e.g. Opening balance or Correction.');
  var row = { EmpID: e.EmpID, LeaveCode: code, Date: date, Days: Math.round(days * 100) / 100, Reason: why, EnteredBy: user.empId };
  if (req.row) {
    var ex = rows_('LeaveAdjustments').filter(function (a) { return a._row === +req.row && a.EmpID === e.EmpID; })[0];
    if (!ex) fail_('That adjustment changed. Refresh and try again.');
    append_('ChangeLog', [{ ChangedAt: now_(), EmpID: e.EmpID, Field: 'LeaveAdjustment', OldValue: ex.LeaveCode + ' ' + ex.Date + ' ' + ex.Days + ' ' + (ex.Reason || ''), NewValue: code + ' ' + date + ' ' + row.Days + ' ' + why, ChangedBy: user.empId }]);
    update_('LeaveAdjustments', ex, row);
  } else append_('LeaveAdjustments', [row]);
  return row;
}
function deleteLeaveAdj_(req, user) {
  var ex = rows_('LeaveAdjustments').filter(function (a) { return a._row === +req.row && a.EmpID === req.empId; })[0];
  if (!ex) fail_('That adjustment is gone already.');
  rewrite_('LeaveAdjustments', function (a) { return a._row !== ex._row; }, []);
  logDel_(user, ex.EmpID, 'LeaveAdjustment ' + ex.LeaveCode + ' ' + ex.Date + ' ' + ex.Days + ' ' + (ex.Reason || ''));
  return true;
}
/** A store assignment entered by mistake (ending one keeps it in the history; this removes it). */
function deleteRoster_(req, user) {
  var id = String(req.rosterId || '');
  if (/^AG-/.test(id)) { var m = rows_('Merchandisers').filter(function (x) { return 'AG-' + x.MerchID === id; })[0]; if (!m) fail_('That assignment is gone already.'); update_('Merchandisers', m, { StoreCode: '' }); logDel_(user, m.MerchID, 'Home store ' + m.StoreCode); return true; }
  var r = rows_('Roster').filter(function (x) { return x.RosterID === id; })[0]; if (!r) fail_('That assignment is gone already.');
  rewrite_('Roster', function (x) { return x.RosterID !== id; }, []);
  logDel_(user, r.EmpID, 'Store assignment ' + r.StoreCode + ' from ' + (r.From || '?') + (r.To ? ' to ' + r.To : ''));
  return true;
}
function saveCourse_(req, user) {
  var f = req.course || {}, title = String(f.Title || '').trim();
  if (!title) fail_('Give the course a title.');
  var hrs = f.DurationHours === '' || f.DurationHours === undefined ? '' : num_(f.DurationHours, NaN), due = f.DefaultDueDays === '' || f.DefaultDueDays === undefined ? '' : num_(f.DefaultDueDays, NaN);
  if (hrs !== '' && !(hrs >= 0)) fail_('Hours must be a number.'); if (due !== '' && !(due >= 0)) fail_('Days to finish must be a number.');
  var all = rows_('Courses'), row = { Title: title, Category: String(f.Category || '').trim(), Provider: String(f.Provider || '').trim(), DurationHours: hrs, DefaultDueDays: due, RequiredFor: String(f.RequiredFor || '').trim(), Notes: String(f.Notes || '').trim().slice(0, 300) };
  if (all.some(function (c) { return String(c.Title).trim().toLowerCase() === title.toLowerCase() && c.CourseID !== f.CourseID; })) fail_('There’s already a course called ' + title + '.');
  var ex = f.CourseID ? all.filter(function (c) { return c.CourseID === f.CourseID; })[0] : null;
  if (ex) { logChanges_('', ex, row, user.empId); update_('Courses', ex, row); row.CourseID = ex.CourseID; }
  else { row.CourseID = id_('C'); append_('Courses', [row]); }
  return row;
}
function deleteCourse_(req, user) {
  var c = rows_('Courses').filter(function (x) { return x.CourseID === req.courseId; })[0]; if (!c) fail_('That course is gone already.');
  var n = rows_('TrainingPlan').filter(function (t) { return t.CourseID === c.CourseID; }).length;
  if (n) rewrite_('TrainingPlan', function (t) { return t.CourseID !== c.CourseID; }, []);
  rewrite_('Courses', function (x) { return x.CourseID !== c.CourseID; }, []);
  logDel_(user, '', 'Course ' + c.Title + ' with ' + n + ' assignments');
  return { name: c.Title, removed: n };
}
/** Holidays by year. Company-closed days come from the calendar, so they're shown but changed there. */
function holidayList_(req) {
  var y = String(req.year || today_().slice(0, 4));
  return rows_('Holidays').filter(function (h) { return isIso_(h.Date) && h.Date.slice(0, 4) === y; }).map(function (h) {
    return { Row: h._row, Date: h.Date, Name: h.Name, Type: /regular/i.test(h.Type) ? 'Regular' : /closed/i.test(h.Type) ? 'Closed' : 'Special', Observed: !/^(n|no|false)$/i.test(String(h.Observed).trim()), Where: holRow_(h).Where, Paid: !!paidPeriod_(h.Date) };
  }).sort(function (a, b) { return a.Date < b.Date ? -1 : 1; });
}
function holidayRow_(req) {
  var r = req.row ? rows_('Holidays').filter(function (h) { return h._row === +req.row && String(h.Date) === String(req.was || ''); })[0] : null;
  if (req.row && !r) fail_('That holiday changed since you opened the page. Refresh and try again.');
  if (r && /closed/i.test(r.Type)) fail_('Company-closed days come from the calendar. Change it there.');
  return r;
}
function saveHoliday_(req, user) {
  var r = holidayRow_(req), date = String(req.date || ''), name = String(req.name || '').trim(), type = req.type === 'Regular' ? 'Regular' : 'Special';
  var where = String(req.where || '').trim() ? cityOf_(req.where) : '';
  if (where && type === 'Regular') fail_('Local holidays are special non-working days. Pick Special.');
  if (!isIso_(date)) fail_('Pick the date.'); if (!name) fail_('Name the holiday.');
  if (rows_('Holidays').some(function (h) { return h.Date === date && holRow_(h).Where === where && (!r || h._row !== r._row); })) fail_(ld_(date) + ' already has a holiday' + (where ? ' in ' + where : '') + '.');
  ensureCols_('Holidays', SCHEMA.Holidays);
  var row = { Date: date, Name: name, Type: type, Observed: req.observed === false || req.observed === 'N' ? 'N' : 'Y', Where: where };
  if (r) { append_('ChangeLog', [{ ChangedAt: now_(), EmpID: '', Field: 'Holiday', OldValue: r.Date + ' ' + r.Name + ' ' + r.Type + ' ' + r.Observed + ' ' + (r.Where || ''), NewValue: row.Date + ' ' + row.Name + ' ' + row.Type + ' ' + row.Observed + ' ' + row.Where, ChangedBy: user.empId }]); update_('Holidays', r, row); }
  else append_('Holidays', [row]);
  return row;
}
function deleteHoliday_(req, user) {
  var r = holidayRow_(req); if (!r) fail_('Pick a holiday.');
  rewrite_('Holidays', function (h) { return h._row !== r._row; }, []);
  logDel_(user, '', 'Holiday ' + r.Date + ' ' + r.Name);
  return true;
}
function deleteModule_(req, user) {
  var m = rows_('ProductModules').filter(function (x) { return x.ModuleID === req.moduleId; })[0]; if (!m) fail_('That module is gone already.');
  var ids = {}; ids[m.ModuleID] = 1; rows_('ProductModules').forEach(function (x) { if (x.ParentID === m.ModuleID) ids[x.ModuleID] = 1; });
  var n = rows_('ProductTraining').filter(function (t) { return ids[t.ModuleID]; }).length;
  if (n) rewrite_('ProductTraining', function (t) { return !ids[t.ModuleID]; }, []);
  rewrite_('ProductModules', function (x) { return !ids[x.ModuleID]; }, []);
  logDel_(user, '', 'Product module ' + m.Title + ' (' + (Object.keys(ids).length - 1) + ' sub-modules, ' + n + ' scores)');
  return { name: m.Title, subs: Object.keys(ids).length - 1, removed: n };
}
/* ---------- Admin clean-up: delete a record entered by mistake (a duplicate person, a test entry, a store that doesn't exist).
   Everything filed under it goes too. Anyone in a real payroll stays: payslips are records the company must keep, so for
   someone who really worked here, set a separation date instead. Every deletion is noted in the ChangeLog tab. ---------- */
var PERSON_TABS_ = { History: ['EmpID'], LeaveRequests: ['EmpID'], LeaveAdjustments: ['EmpID'], Attendance: ['EmpID'], PayAdjustments: ['EmpID'], Absences: ['EmpID'],
  LeaveYearEnd: ['EmpID'], Payslips: ['EmpID'], Evaluations: ['EmpID'], PeerReviews: ['EmpID', 'ReviewerID'], TrainingPlan: ['EmpID'], Photos: ['EmpID'], Loans: ['EmpID'],
  Roster: ['EmpID'], ProductTraining: ['PersonID'], Tasks: ['EmpID'], DocRecords: ['EmpID'], Requests: ['EmpID'], SurveyDone: ['EmpID'], Incidents: ['EmpID'] };
/** What deleting this person would remove, and what has to be fixed first. The page shows it before you confirm. */
function personRefs_(e) {
  var id = e.EmpID, block = [], count = 0, runs = {};
  rows_('PayrollRuns').forEach(function (r) { runs[r.RunID] = r; });
  var paid = [], draft = [];
  rows_('Payslips').forEach(function (x) { if (x.EmpID !== id) return; var r = runs[x.RunID]; if (!r || r.Type === 'Test') return; (r.Status === 'Final' ? paid : draft).push(r.Type === '13th Month' ? '13th month ' + String(r.PeriodEnd).slice(0, 4) : ld_(r.PeriodStart) + ' to ' + ld_(r.PeriodEnd)); });
  if (paid.length) block.push('They were paid in a finalized payroll (' + paid.slice(0, 2).join('; ') + (paid.length > 2 ? ' and ' + (paid.length - 2) + ' more' : '') + '). Payslips have to be kept, so set a separation date instead.');
  if (draft.length) block.push('They’re in a draft payroll (' + draft[0] + '). Delete that draft first, or recompute it without them.');
  var reports = people_().filter(function (p) { return p.SupervisorID === id && p.EmpID !== id; });
  if (reports.length) block.push(reports.length + (reports.length === 1 ? ' person reports' : ' people report') + ' to them (' + reports.slice(0, 3).map(name_).join(', ') + (reports.length > 3 ? '…' : '') + '). Give them a new supervisor first.');
  var st = rows_('Stores').filter(function (x) { return x.CoordinatorID === id; });
  if (st.length) block.push('They coordinate ' + st.length + (st.length === 1 ? ' store' : ' stores') + ' (' + st.slice(0, 3).map(function (x) { return x.StoreName; }).join(', ') + (st.length > 3 ? '…' : '') + '). Pick a new coordinator first.');
  Object.keys(PERSON_TABS_).forEach(function (t) { var cols = PERSON_TABS_[t]; count += rows_(t).filter(function (x) { return cols.some(function (c) { return x[c] === id; }); }).length; });
  return { block: block, records: count };
}
function deletePersonCheck_(req, user) { var e = emp_(req.empId); var r = personRefs_(e); r.name = name_(e); r.agency = !!e._agency; return r; }
function deletePerson_(req, user) {
  var e = emp_(req.empId), id = e.EmpID, nm = name_(e);
  if (id === user.empId) fail_('You can’t delete your own record.');
  var r = personRefs_(e); if (r.block.length) fail_(r.block.join(' '));
  var evals = {}; rows_('Evaluations').forEach(function (v) { if (v.EmpID === id) evals[v.EvalID] = 1; });
  Object.keys(PERSON_TABS_).forEach(function (t) {
    var cols = PERSON_TABS_[t], hit = function (x) { return cols.some(function (c) { return x[c] === id; }); };
    if (rows_(t).some(hit)) rewrite_(t, function (x) { return !hit(x); }, []);
  });
  if (rows_('EvalScores').some(function (x) { return evals[x.EvalID]; })) rewrite_('EvalScores', function (x) { return !evals[x.EvalID]; }, []);
  if (e._agency) rewrite_('Merchandisers', function (x) { return x.MerchID !== id; }, []);
  else rewrite_('Employees', function (x) { return x.EmpID !== id; }, []);
  try { var P = PropertiesService.getScriptProperties(); ['LL:', 'FL:', 'LS:'].forEach(function (k) { P.deleteProperty(k + id); }); } catch (x) { }
  logDel_(user, id, (e._agency ? 'Agency merchandiser ' : 'Person ') + nm + ' and ' + r.records + ' related records');
  return { name: nm, removed: r.records };
}
function deleteStore_(req, user) {
  var code = String(req.storeCode || ''), st = rows_('Stores').filter(function (x) { return x.StoreCode === code; })[0];
  if (!st) fail_('That store is gone already.');
  var ros = rows_('Roster').filter(function (x) { return x.StoreCode === code; }), home = rows_('Merchandisers').filter(function (m) { return m.StoreCode === code; });
  if (ros.length) rewrite_('Roster', function (x) { return x.StoreCode !== code; }, []);
  home.forEach(function (m) { update_('Merchandisers', m, { StoreCode: '' }); });
  rewrite_('Stores', function (x) { return x.StoreCode !== code; }, []);
  logDel_(user, '', 'Store ' + st.StoreName + ' (' + code + ') with ' + (ros.length + home.length) + ' assignments');
  return { name: st.StoreName, unassigned: ros.length + home.length };
}
function saveStore_(req, user) {
  var f = req.store || {}, name = String(f.StoreName || '').trim(), code = String(f.StoreCode || '').trim().toUpperCase();
  if (!name) fail_('Enter the store name.');
  var all = rows_('Stores');
  if (all.some(function (x) { return String(x.StoreName).trim().toLowerCase() === name.toLowerCase() && x.StoreCode !== code; })) fail_('There’s already a store called ' + name + '.');
  if (!code) { // internal key only; never shown
    var base = name.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || 'STORE', c = base, n = 2;
    while (all.some(function (x) { return x.StoreCode === c; })) c = base + '-' + n++;
    code = c;
  }
  var reqd = num_(f.RequiredMerchandisers, 1); if (!(reqd >= 0 && reqd <= 20)) fail_('Merchandisers needed must be 0–20.');
  var cid = String(f.CoordinatorID || '').trim(); if (cid) cid = emp_(cid).EmpID;
  var row = { StoreCode: code, StoreName: name, Island: String(f.Island || '').trim(), Region: String(f.Region || '').trim(), CoordinatorID: cid, RequiredMerchandisers: reqd, Active: f.Active === 'N' ? 'N' : 'Y' };
  var ex = all.filter(function (x) { return x.StoreCode === code; })[0];
  if (ex) update_('Stores', ex, row); else append_('Stores', [row]);
  return row;
}

function saveRoster_(req, user) {
  var f = req.roster || {}, e = emp_(f.EmpID), code = String(f.StoreCode || '').trim().toUpperCase();
  if (!storeMap_()[code]) fail_('Pick a store.');
  var from = isIso_(f.From) ? f.From : today_(), to = isIso_(f.To) ? f.To : '';
  if (to && to < from) fail_('End date is before start date.');
  if (String(f.RosterID || '').indexOf('AG-') === 0) { // an agency merchandiser's home store lives in their tab
    update_('Merchandisers', e._src, { StoreCode: code }); return { RosterID: f.RosterID, EmpID: e.EmpID, StoreCode: code };
  }
  // Rovers cover several stores, so only the same store twice is a clash.
  var clash = rosterRows_().filter(function (r) { return r.EmpID === e.EmpID && r.StoreCode === code && r.RosterID !== f.RosterID && (!r.To || r.To >= from) && (!to || !r.From || r.From <= to); })[0];
  if (clash) fail_(name_(e) + ' is already assigned to this store for those dates.');
  var row = { RosterID: f.RosterID || id_('RS'), EmpID: e.EmpID, StoreCode: code, Days: '', From: from, To: to, Notes: String(f.Notes || '').trim() };
  var ex = f.RosterID ? rows_('Roster').filter(function (r) { return r.RosterID === f.RosterID; })[0] : null;
  if (ex) update_('Roster', ex, row); else append_('Roster', [row]);
  return row;
}

function endRoster_(req) {
  if (String(req.rosterId || '').indexOf('AG-') === 0) { var a = emp_(req.rosterId.slice(3)); if (a._agency) update_('Merchandisers', a._src, { StoreCode: '' }); return true; }
  var r = rows_('Roster').filter(function (x) { return x.RosterID === req.rosterId; })[0];
  if (!r) fail_('Assignment not found.');
  var end = isIso_(req.date) ? req.date : addDays_(today_(), -1);
  if (r.From && end < r.From) { rewrite_('Roster', function (x) { return x.RosterID !== r.RosterID; }, []); return true; }
  update_('Roster', r, { To: end });
  return true;
}

// ===========================================================================
// ONBOARDING / OFFBOARDING CHECKLISTS
// ===========================================================================

function makeChecklist_(e, type, user) {
  var s = summary_(e, false), noLog = s.NoLogin, base = type === 'Onboarding' ? (e.HireDate || today_()) : (e.SeparationDate || today_());
  var have = {}; rows_('Tasks').forEach(function (x) { if (x.EmpID === e.EmpID && x.Type === type) have[x.Item] = 1; });
  var add = rows_('ChecklistItems').filter(function (c) {
    if (c.Type !== type || !c.Item || have[c.Item]) return false;
    var to = String(c.AppliesTo || 'All').split(',').map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
    return !to.length || to.indexOf('all') >= 0 || to.indexOf(String(s.Department).toLowerCase()) >= 0 || to.indexOf(String(s.Level).toLowerCase()) >= 0;
  }).sort(function (a, b) { return num_(a.Order, 99) - num_(b.Order, 99); })
    .filter(function (c) { return !(noLog && /password|people hub access|headshot|in people hub/i.test(c.Item)); })
    .map(function (c) { var own = c.Owner || 'HR'; if (noLog && own === 'Employee') own = 'HR';
      return { TaskID: id_('TK'), EmpID: e.EmpID, Type: type, Item: c.Item, Owner: own, DueDate: addDays_(base, Math.round(num_(c.DueDays, 0))), Status: 'Open' }; });
  append_('Tasks', add);
  return add.length;
}

function startChecklist_(req, user) {
  var type = req.type === 'Offboarding' ? 'Offboarding' : 'Onboarding';
  return { added: makeChecklist_(emp_(req.empId), type, user) };
}

function tasks_(req, user) {
  var hr = can_(user, 'records'), t = today_(), names = {};
  people_().forEach(function (e) { names[e.EmpID] = name_(e); });
  var list;
  if (req.all) { if (!hr) fail_('You don’t have access to that.'); list = rows_('Tasks').filter(function (x) { return x.Status === 'Open'; }); }
  else { var id = target_(req, user, 'records'); list = rows_('Tasks').filter(function (x) { return x.EmpID === id; }); }
  return list.map(function (x) { var o = clean_(x); o.Name = names[x.EmpID] || x.EmpID; o.Overdue = x.Status === 'Open' && isIso_(x.DueDate) && x.DueDate < t; return o; })
    .sort(function (a, b) { return (a.Status === 'Open' ? 0 : 1) - (b.Status === 'Open' ? 0 : 1) || (a.DueDate < b.DueDate ? -1 : 1); });
}

function updateTask_(req, user) {
  var x = rows_('Tasks').filter(function (r) { return r.TaskID === req.taskId; })[0];
  if (!x) fail_('Task not found.');
  var hr = can_(user, 'records');
  if (!hr && !(x.EmpID === user.empId && x.Owner === 'Employee') && !(x.Owner === 'Supervisor' && supOf_(x.EmpID) === user.empId)) fail_('You can’t update that task.');
  var st = req.status; if (['Open', 'Done', 'N/A'].indexOf(st) < 0) fail_('Bad status.');
  update_('Tasks', x, { Status: st, DoneDate: st === 'Open' ? '' : today_(), DoneBy: st === 'Open' ? '' : user.empId, Notes: req.notes !== undefined ? String(req.notes).slice(0, 300) : x.Notes });
  return true;
}

// ===========================================================================
// EMPLOYEE RECORDS WITH EXPIRY (clearances, medicals, contracts)
// ===========================================================================

/** One page for the CEO: store coverage, labor cost and compliance risk for a month. Nothing here is a new computation:
    it reads the same numbers as the Store coverage, Labor cost and Expiring records reports. */
function ceoReport_(req, user) {
  var t = today_(), mo = /^\d{4}-\d{2}$/.test(req.month || '') ? req.month : t.slice(0, 7);
  var from = mo + '-01', end = addDays_(addMonths_(from, 1), -1), asOf = end < t ? end : t;
  var pm = addMonths_(from, -1), pend = addDays_(from, -1);
  var labor = function (a, b) { var r = report_({ type: 'laborCost', from: a, to: b }, user).rows; return { rows: r, total: r2_(sum_(r, function (x) { return x.Total; })), gross: r2_(sum_(r, function (x) { return x.Gross; })), employer: r2_(sum_(r, function (x) { return x.Employer; })) }; };
  var lc = labor(from, end), prev = labor(pm, pend);
  var st = stores_({ date: asOf }), act = st.stores.filter(function (x) { return x.Active; });
  var short = act.filter(function (x) { return x.Gap > 0; }).map(function (x) { return { StoreName: x.StoreName, Region: x.Region, Required: x.Required, Assigned: x.Assigned, Gap: x.Gap }; })
    .sort(function (a, b) { return b.Gap - a.Gap || String(a.StoreName).localeCompare(String(b.StoreName)); });
  var recs = docRecords_({ expiring: true }, user);
  var cnt = function (k) { return recs.filter(function (r) { return r.State === k; }).length; };
  return {
    month: mo, from: from, to: end, asOf: asOf, today: t, company: S_('CompanyName') || 'Acacia Home Builders Corporation', preparedBy: user.name,
    coverage: { stores: act.length, staffed: act.length - short.length, short: short, peopleShort: sum_(short, function (x) { return x.Gap; }), merchandisers: uniq_(st.roster.filter(function (r) { return !r.To || r.To >= asOf; }).map(function (r) { return r.EmpID; })).length },
    labor: { total: lc.total, gross: lc.gross, employer: lc.employer, prevTotal: prev.total, prevMonth: pm.slice(0, 7), rows: lc.rows.sort(function (a, b) { return b.Total - a.Total; }).slice(0, 6), places: lc.rows.length },
    records: { expired: cnt('Expired'), expiring: cnt('Expiring'), missing: cnt('Missing'), list: recs.slice(0, 8).map(function (r) { return { Name: r.Name, DocType: r.DocType, State: r.State, ExpiryDate: r.ExpiryDate || '' }; }), more: Math.max(0, recs.length - 8) }
  };
}

function docRecords_(req, user) {
  var t = today_(), warn = addDays_(t, SN_('ExpiryWarningDays')), names = {};
  people_().forEach(function (e) { names[e.EmpID] = name_(e); });
  var dec = function (r) { var o = clean_(r); o.Name = names[r.EmpID] || r.EmpID; o.State = !r.ExpiryDate ? 'No expiry' : r.ExpiryDate < t ? 'Expired' : r.ExpiryDate <= warn ? 'Expiring' : 'Valid'; return o; };
  if (req.expiring) {
    if (!can_(user, 'records')) fail_('You don’t have access to that.');
    var act = {}; people_().forEach(function (e) { if (isActive_(e, t)) act[e.EmpID] = e; });
    var latest = {};
    rows_('DocRecords').forEach(function (r) { if (!act[r.EmpID] || !r.ExpiryDate) return; var k = r.EmpID + '|' + r.DocType; if (!latest[k] || latest[k].ExpiryDate < r.ExpiryDate) latest[k] = r; });
    var list = Object.keys(latest).map(function (k) { return dec(latest[k]); }).filter(function (o) { return o.State === 'Expired' || o.State === 'Expiring'; });
    var noContract = Object.keys(act).filter(function (id) { return /contract|project/i.test(act[id].EmploymentStatus) && !rows_('DocRecords').some(function (r) { return r.EmpID === id && /contract/i.test(r.DocType) && r.ExpiryDate && r.ExpiryDate >= t; }); })
      .map(function (id) { return { EmpID: id, Name: names[id], DocType: 'Employment contract', State: 'Missing' }; });
    return list.concat(noContract).sort(function (a, b) { return (a.ExpiryDate || '') < (b.ExpiryDate || '') ? -1 : 1; });
  }
  var id = target_(req, user, 'records');
  return rows_('DocRecords').filter(function (r) { return r.EmpID === id; }).map(dec).sort(function (a, b) { return (b.ExpiryDate || '') < (a.ExpiryDate || '') ? -1 : 1; });
}

function saveDocRecord_(req, user) {
  var f = req.record || {}, e = emp_(f.EmpID);
  if (req.remove) { rewrite_('DocRecords', function (r) { return r.DocID !== f.DocID; }, []); return true; }
  if (!f.DocType) fail_('Pick a document type.');
  ['IssueDate', 'ExpiryDate'].forEach(function (k) { if (f[k] && !isIso_(f[k])) fail_(k + ' must be a valid date.'); });
  var row = { DocID: f.DocID || id_('DR'), EmpID: e.EmpID, DocType: f.DocType, Number: String(f.Number || '').trim(), IssueDate: f.IssueDate || '', ExpiryDate: f.ExpiryDate || '', FileURL: String(f.FileURL || '').trim(), Notes: String(f.Notes || '').trim() };
  var ex = f.DocID ? rows_('DocRecords').filter(function (r) { return r.DocID === f.DocID; })[0] : null;
  if (ex) update_('DocRecords', ex, row); else append_('DocRecords', [row]);
  return row;
}

// ===========================================================================
// INCIDENTS & DISCIPLINE (twin-notice: NTE, at least 5 calendar days to explain, decision)
// ===========================================================================

function cases_(req) {
  var names = {}; people_().forEach(function (e) { names[e.EmpID] = summary_(e, false); });
  return rows_('Incidents').filter(function (c) { return c.CaseID && (!req.empId || c.EmpID === req.empId); }).map(function (c) {
    var o = clean_(c), s = names[c.EmpID] || {}; o.Name = s.Name || c.EmpID; o.Position = s.Position || '';
    o.Overdue = c.Stage === 'NTE issued' && isIso_(c.ExplanationDue) && c.ExplanationDue < today_();
    return o; }).sort(function (a, b) { return ((a.Stage === 'Closed') - (b.Stage === 'Closed')) || (a.IncidentDate < b.IncidentDate ? 1 : -1); });
}
/* ---------- Cases and due process ----------
   Twin-notice rule (Labor Code Art. 297 and 299; DOLE D.O. 147-15): a written Notice to Explain with the specific charge, at least
   5 calendar days to reply in writing, a hearing or conference when asked for or when facts are disputed, and a written decision with reasons.
   Data Privacy Act: the employee sees what was served on them, and nothing else. Each case has two halves:
     shared with the employee: the notice as served, the dates, the decision and its reasons, their own reply;
     HR only: what happened (HR's account), internal notes, internal files, who recorded it, follow-ups.
   The employee's copy is built from an allow-list, so a column added later stays HR-only unless it's added here on purpose.
   Nothing reaches the employee before a notice is actually served (a reported incident under review stays invisible). */
var CASE_SHARED_ = ['CaseID', 'EmpID', 'IncidentDate', 'Category', 'Stage', 'NTEDate', 'ExplanationDue', 'ExplanationDate', 'HearingDate', 'NoticeText', 'NoticeFileURL', 'Explanation', 'ExplainedAt', 'HearingRequested', 'NoticeSentAt'];
var CASE_COLS_ = ['NoticeText', 'NoticeFileURL', 'DecisionText', 'Explanation', 'ExplainedAt', 'HearingRequested', 'NoticeSentAt', 'DecisionSentAt'];
var CASE_DECIDED_ = ['Decision', 'DecisionDate', 'SuspensionDays', 'DecisionText', 'DecisionSentAt'];
// HR drafts freely; the employee sees the notice, and later the decision, only once HR presses Save and send.
function caseShared_(c) { return !!(c.CaseID && isIso_(c.NTEDate) && String(c.NoticeText || '').trim() && c.NoticeSentAt); }
function caseDecided_(c) { return !!(c.Decision && String(c.DecisionText || '').trim() && c.DecisionSentAt); }
function caseForEmp_(c) { var o = keepCols_(c, CASE_SHARED_.concat(caseDecided_(c) ? CASE_DECIDED_ : [])); if (!caseDecided_(c) && (o.Stage === 'Decided' || o.Stage === 'Closed')) o.Stage = 'Being decided'; return o; }
function myCases_(req, user) {
  return rows_('Incidents').filter(function (c) { return c.EmpID === user.empId && caseShared_(c); }).map(function (c) { var o = clean_(caseForEmp_(c)); delete o._row; return o; })
    .sort(function (a, b) { return a.NTEDate < b.NTEDate ? 1 : -1; });
}
// The employee's written reply, filed on the case with the date it came in. Sent once: it's their statement on record.
function explainCase_(req, user) {
  var c = rows_('Incidents').filter(function (x) { return x.CaseID === req.caseId && x.EmpID === user.empId; })[0];
  if (!c || !caseShared_(c)) fail_('Case not found.');
  if (String(c.Explanation || '').trim()) fail_('Your explanation is already on file. To add to it, write to HR.');
  if (c.Decision) fail_('This case has been decided. Write to HR if you have something to add.');
  var text = String(req.text || '').trim();
  if (text.length < 20) fail_('Write your explanation in a few sentences.');
  ensureCols_('Incidents', CASE_COLS_);
  c = rows_('Incidents').filter(function (x) { return x.CaseID === req.caseId; })[0];
  var ch = { Explanation: text.slice(0, 6000), ExplainedAt: now_(), HearingRequested: req.hearing ? 'Y' : '', UpdatedAt: now_() };
  if (!c.ExplanationDate) ch.ExplanationDate = today_();
  if (c.Stage === 'NTE issued') ch.Stage = 'Explanation received';
  update_('Incidents', c, ch);
  try { var hr = emp_(c.CreatedBy); notify_(hr, name_(emp_(c.EmpID)) + ' sent their written explanation (' + c.CaseID + ')', 'Hi ' + hr.FirstName + ',<br><br>' + name_(emp_(c.EmpID)) + ' replied to the notice for case <b>' + c.CaseID + '</b>' + (req.hearing ? ', and asked for a hearing or conference' : '') + '. Read it in People Hub under Cases.'); } catch (x) { }
  return { ok: true, late: isIso_(c.ExplanationDue) && today_() > c.ExplanationDue };
}
// Save draft keeps everything with HR. Save and send shares what's complete: the notice (with its NTE date), then later the decision.
function saveCase_(req, user) {
  var f = req.case || {}, e = emp_(f.EmpID), send = !!req.send;
  ensureCols_('Incidents', CASE_COLS_);
  var ex = f.CaseID ? rows_('Incidents').filter(function (c) { return c.CaseID === f.CaseID; })[0] : null;
  ['IncidentDate', 'NTEDate', 'ExplanationDue', 'ExplanationDate', 'HearingDate', 'DecisionDate'].forEach(function (k) { if (f[k] && !isIso_(f[k])) fail_(k + ' must be a valid date.'); });
  if (!isIso_(f.IncidentDate)) fail_('Enter the incident date.');
  if (!String(f.Description || '').trim()) fail_('Describe what happened (HR only).');
  var notice = String(f.NoticeText || '').trim(), reasons = String(f.DecisionText || '').trim();
  var due = f.ExplanationDue || (f.NTEDate ? addDays_(f.NTEDate, 5) : '');
  var noticeSent = ex && ex.NoticeSentAt ? ex.NoticeSentAt : '', decisionSent = ex && ex.DecisionSentAt ? ex.DecisionSentAt : '';
  var noticeReady = !!(f.NTEDate && notice), decisionReady = !!(f.Decision && reasons);
  // What's shared, or about to be, has to meet due process. Drafts don't.
  var checkNotice = noticeSent || (send && noticeReady), checkDecision = decisionSent || (send && decisionReady && (noticeSent || noticeReady || f.Decision === 'No action'));
  if (noticeSent && !noticeReady) fail_('This notice was already sent to the employee. Keep its NTE date and text.');
  if (checkNotice && due < addDays_(f.NTEDate, 5)) fail_('Give at least 5 calendar days to explain after the NTE.');
  if (checkDecision && f.Decision !== 'No action' && !f.ExplanationDate && !(ex && ex.Explanation) && !(f.NTEDate && due < today_())) fail_('Wait for the written explanation, or for the explanation period to end, before deciding.');
  if (checkDecision && f.Decision !== 'No action' && ex && ex.HearingRequested === 'Y' && !f.HearingDate) fail_('They asked for a hearing or conference. Hold it and enter its date before deciding.');
  if (decisionSent && !decisionReady) fail_('This decision was already sent to the employee. Keep the decision and its reasons.');
  if (send) {
    if (!noticeSent && !noticeReady && !decisionReady) fail_('Nothing is ready to send. Fill in the NTE date and the notice as served, or the decision and its reasons.');
    if (!noticeSent && noticeReady) noticeSent = now_();
    if (!decisionSent && decisionReady && (noticeSent || f.Decision === 'No action')) decisionSent = now_();
    if (noticeSent === ((ex && ex.NoticeSentAt) || '') && decisionSent === ((ex && ex.DecisionSentAt) || '')) fail_(decisionSent ? 'The notice and the decision are already with them. Use Save draft for other changes.' : 'The notice is already with them. To send the decision, fill in the decision and its reasons, or use Save draft.');
  }
  if (ex) ex = rows_('Incidents').filter(function (c) { return c.CaseID === f.CaseID; })[0];
  var replied = !!(f.ExplanationDate || (ex && ex.Explanation));
  var row = { CaseID: f.CaseID || id_('IR'), EmpID: e.EmpID, IncidentDate: f.IncidentDate, Category: f.Category || 'Other', Description: String(f.Description).slice(0, 2000),
    Stage: f.Stage === 'Closed' ? 'Closed' : decisionSent ? 'Decided' : replied && noticeSent ? 'Explanation received' : noticeSent ? 'NTE issued' : 'Reported',
    NTEDate: f.NTEDate || '', ExplanationDue: due, ExplanationDate: f.ExplanationDate || (ex && ex.ExplanationDate) || '', HearingDate: f.HearingDate || '', Decision: f.Decision || '', DecisionDate: f.DecisionDate || (decisionSent && f.Decision ? today_() : ''),
    SuspensionDays: f.Decision === 'Suspension' && num_(f.SuspensionDays, 0) > 0 ? Math.round(num_(f.SuspensionDays, 0)) : (f.Decision === 'Suspension' && ex ? ex.SuspensionDays || '' : ''), // days are written in the decision itself FileURL: String(f.FileURL || '').trim(), Notes: String(f.Notes || '').slice(0, 1000),
    NoticeText: notice.slice(0, 4000), NoticeFileURL: String(f.NoticeFileURL || '').trim(), DecisionText: reasons.slice(0, 4000), NoticeSentAt: noticeSent, DecisionSentAt: decisionSent,
    CreatedBy: ex ? ex.CreatedBy : user.empId, UpdatedAt: now_() };
  var wasShared = !!(ex && caseShared_(ex)), wasDecided = !!(ex && caseDecided_(ex));
  if (ex) update_('Incidents', ex, row); else append_('Incidents', [row]);
  // Tell the employee there's something to read. The email never carries the contents.
  try {
    if (!wasShared && caseShared_(row)) notify_(e, 'A notice from HR needs your reply', 'Hi ' + e.FirstName + ',<br><br>HR has served you a notice. Please read it and reply in writing by <b>' + ld_(due) + '</b>. Open People Hub and go to <b>My cases</b>.<br><br>This email doesn’t include the notice itself, to keep it private.');
    if (!wasDecided && caseDecided_(row) && caseShared_(row)) notify_(e, 'HR’s decision on your case', 'Hi ' + e.FirstName + ',<br><br>HR has decided your case. Read the decision and its reasons in People Hub under <b>My cases</b>.<br><br>This email doesn’t include the decision itself, to keep it private.');
  } catch (x) { }
  var o = clean_(row); o.sent = send ? (row.NoticeSentAt && !wasShared ? 'notice' : row.DecisionSentAt && !wasDecided ? 'decision' : '') : ''; return o;
}

// ===========================================================================
// GOVERNMENT REMITTANCE DATA, ALPHALIST, 2316 (from finalized payslips)
// ===========================================================================

function finalSlips_(from, to, type) {
  var runs = {}; rows_('PayrollRuns').forEach(function (r) { if (r.Status === 'Final' && r.PeriodEnd >= from && r.PeriodEnd <= to && (!type || r.Type === type)) runs[r.RunID] = r; });
  return rows_('Payslips').filter(function (p) { return runs[p.RunID]; }).map(function (p) { var o = clean_(p); o._run = runs[p.RunID]; return o; });
}
function byEmp_(slips) { return groupBy_(slips, 'EmpID'); }
function annualTax_(taxable) {
  var rows = rows_('TaxTable').filter(function (r) { return r.Frequency === 'Annual'; }).map(function (r) { return { over: num_(r.Over, 0), base: num_(r.BaseTax, 0), rate: num_(r.Rate, 0) }; }).sort(function (a, b) { return a.over - b.over; });
  if (!rows.length) fail_('TaxTable has no Annual rows. Run setup.');
  var b = rows[0]; rows.forEach(function (r) { if (taxable > r.over) b = r; });
  return Math.max(0, r2_(b.base + b.rate * (taxable - b.over)));
}
function yearSummary_(e, year) {
  var slips = finalSlips_(year + '-01-01', year + '-12-31');
  var mine = slips.filter(function (p) { return p.EmpID === e.EmpID; }), sum = function (k) { return r2_(sum_(mine, function (p) { return num_(p[k], 0); })); };
  var reg = mine.filter(function (p) { return p._run.Type !== '13th Month'; }), m13 = mine.filter(function (p) { return p._run.Type === '13th Month'; });
  var gross = sum('GrossPay'), thirteenth = r2_(sum_(m13, function (p) { return num_(p.GrossPay, 0); })), deminimis = r2_(sum_(reg, function (p) { return num_(p.Allowance, 0); }));
  var contrib = r2_(sum('SSS_EE') + sum('PhilHealth_EE') + sum('PagIBIG_EE'));
  var exempt13 = Math.min(thirteenth, SN_('ThirteenthMonthExempt'));
  var nonTaxableOther = r2_(sum_(reg, function (p) { return (p.Lines ? (function () { try { return JSON.parse(p.Lines); } catch (x) { return []; } })() : []).filter(function (l) { return l.kind === 'Earning' && !l.taxable; }).reduce(function (a, l) { return a + num_(l.amount, 0); }, 0); }));
  var nonTaxable = r2_(exempt13 + deminimis + contrib + nonTaxableOther);
  var taxable = r2_(Math.max(0, gross - nonTaxable));
  var withheld = sum('WithholdingTax'), due = annualTax_(taxable);
  return { EmpID: e.EmpID, TIN: e.TIN, LastName: e.LastName, FirstName: e.FirstName, MiddleName: e.MiddleName, Address: e.Address, Birthdate: e.Birthdate,
    From: e.HireDate && e.HireDate > year + '-01-01' ? e.HireDate : year + '-01-01', To: e.SeparationDate && e.SeparationDate < year + '-12-31' ? e.SeparationDate : year + '-12-31',
    Gross: gross, Thirteenth: thirteenth, Exempt13: exempt13, DeMinimis: deminimis, Contributions: contrib, OtherNonTaxable: nonTaxableOther, NonTaxable: nonTaxable,
    Taxable: taxable, TaxDue: due, Withheld: withheld, Difference: r2_(due - withheld), Payslips: mine.length };
}
/** Yearly tax documents start in 2027: 2026 was the hub's test year, and its year-end tax was done outside the hub. */
var FIRST_TAX_YEAR = 2027, LIVE_MONTH = FIRST_TAX_YEAR + '-01'; // 2026 is the test year: no remittance or year-end reminders before this
function taxYear_(y) { y = +y; if (y < FIRST_TAX_YEAR) fail_('Yearly tax documents start with ' + FIRST_TAX_YEAR + '. ' + y + ' was handled outside the hub.'); return y; }
function bir2316_(req) {
  var year = taxYear_(+req.year || +today_().slice(0, 4));
  var list = req.empId ? [emp_(req.empId)] : people_().filter(function (e) { return finalSlips_(year + '-01-01', year + '-12-31').some(function (p) { return p.EmpID === e.EmpID; }); });
  return { year: year, lh: lh_(), company: S_('CompanyName'), companyTIN: S_('CompanyTIN'), companyAddress: S_('CompanyAddress'), people: list.map(function (e) { return yearSummary_(e, year); }) };
}

// ===========================================================================
// TODAY: the HR team's daily workspace. Every flag links to where it gets fixed;
// flags clear themselves when the data is fixed.
// ===========================================================================

/** Many reads in one request: each sheet tab is read once and shared, so a whole app's worth of pages
 *  costs about one round trip. items = [[action, params, key], ...]; returns { key: {data} | {error} }. */
/** Events from the Google Calendars in Settings → CalendarId, for the next 30 days, one entry per day. */
function calEvents_() {
  var ids = String(S_('CalendarId') || '').split(/[,\s]+/).filter(Boolean), t = today_(), horizon = addDays_(t, 30);
  if (!ids.length) return { events: [], note: '' };
  var key = 'CAL2:' + t + ':' + ids.join(',');
  try { var hit = CacheService.getScriptCache().get(key); if (hit) return JSON.parse(hit); } catch (x) { }
  var events = [], note = [];
  ids.forEach(function (cid) {
    try { var gc = CalendarApp.getCalendarById(cid);
      if (!gc) { note.push('Can’t open calendar ' + cid + '. In that account, share it with the account that owns the HR Sheet (See all event details).'); return; }
      var label = gc.getName();
      gc.getEvents(D_(t), D_(addDays_(horizon, 1))).slice(0, 60).forEach(function (ev) {
        // An event that spans several days shows on each of them (all-day end dates are exclusive).
        var allDay = ev.isAllDayEvent(), s0 = Utilities.formatDate(ev.getStartTime(), TZ, 'yyyy-MM-dd'), e0 = ev.getEndTime();
        var last = allDay ? addDays_(Utilities.formatDate(e0, TZ, 'yyyy-MM-dd'), -1) : Utilities.formatDate(e0, TZ, 'yyyy-MM-dd');
        if (last < s0) last = s0;
        var days = dayList_(s0, last), when = allDay ? 'All day' : Utilities.formatDate(ev.getStartTime(), TZ, 'h:mm a');
        days.forEach(function (d, n) { if (d < t || d > horizon) return;
          events.push({ d: d, title: ev.getTitle(), detail: (days.length > 1 ? 'Day ' + (n + 1) + ' of ' + days.length + ' · ' : '') + (n === 0 || allDay ? when : 'Continues') + ' · ' + label, s: s0, e: last, when: when, cal: label }); });
      });
    } catch (x) { note.push('Calendar ' + cid + ': ' + x.message); }
  });
  var out = { events: events, note: note.join(' ') };
  try { CacheService.getScriptCache().put(key, JSON.stringify(out), 900); } catch (x) { }
  return out;
}

function bundle_(req, user) {
  var out = {}, t0 = Date.now();
  (req.items || []).slice(0, 80).forEach(function (it) {
    var name = it[0], a = ACTIONS[name], key = it[2] || name;
    if (Date.now() - t0 > 20000) { out[key] = { error: 'later' }; return; }
    if (!a || a.write || a.pub || name === 'bundle') { out[key] = { error: 'Not allowed in a bundle.' }; return; }
    try {
      if (!allowed_(a, user)) fail_('You don’t have access to that.');
      out[key] = { data: a.fn(it[1] || {}, user) };
    } catch (x) { out[key] = { error: (x && x.message) || String(x) }; }
  });
  return out;
}

function inbox_(req, user) {
  var t = today_(), hr = can_(user, 'records') || can_(user, 'leave'), wk = addDays_(t, 7), horizon = addDays_(t, 30), y = +t.slice(0, 4), m = +t.slice(5, 7), d = +t.slice(8, 10);
  var all = people_().filter(function (e) { return !e._agency; }), act = all.filter(function (e) { return isActive_(e, t); }), nm = {}; people_().forEach(function (e) { nm[e.EmpID] = name_(e); });
  var flags = [], cal = [];
  // Lines that start with a person's name also carry their EmpID, so the drawer can name them and open them directly.
  var byName = {}; people_().forEach(function (e) { var n = name_(e); byName[n] = byName.hasOwnProperty(n) ? '' : e.EmpID; });
  var F = function (sev, area, title, detail, href, action, list) {
    list = list || [];
    var who = [], ids = [];
    list.forEach(function (x) { var n = String(x).split(' · ')[0].split(' → ')[0]; if (who.indexOf(n) < 0) { who.push(n); ids.push(byName[n] || ''); } });
    flags.push({ sev: sev, area: area, title: title, detail: detail || '', href: href || '', action: action || 'Open', list: list.slice(0, 8), more: Math.max(0, list.length - 8), who: who.slice(0, 150), ids: ids.slice(0, 150) });
  };
  var C = function (date, kind, title, detail, href) { if (date >= t && date <= horizon) cal.push({ date: date, kind: kind, title: title, detail: detail || '', href: href || '' }); };
  var days = function (a, b) { return Math.round((D_(b) - D_(a)) / 864e5); };
  var plural = function (n, w, ws) { return n + ' ' + (n === 1 ? w : (ws || w + 's')); };
  var MO = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var fmt = ld_;

  if (hr) {
    // ---- Leave approvals
    var pend = rows_('LeaveRequests').filter(function (r) { return r.Status === 'Pending' && nm[r.EmpID] && decidable_(user)[r.EmpID] && leaveTurn_(user, r); });
    if (pend.length) {
      var oldest = pend.reduce(function (a, r) { var f = String(r.FiledAt || '').slice(0, 10); return isIso_(f) && (!a || f < a) ? f : a; }, '');
      var soonest = pend.reduce(function (a, r) { return !a || r.StartDate < a ? r.StartDate : a; }, '');
      var urgent = pend.some(function (r) { return r.StartDate <= addDays_(t, 2); }) || (oldest && days(oldest, t) >= 3);
      F(urgent ? 'high' : 'med', 'Leave', plural(pend.length, 'leave request') + ' waiting for approval',
        (oldest ? 'Oldest filed ' + plural(days(oldest, t), 'day') + ' ago' : '') + (soonest ? (oldest ? ' · ' : '') + 'earliest starts ' + fmt(soonest) : ''), '#/team/leave', 'Review',
        pend.map(function (r) { return nm[r.EmpID] + ' · ' + r.LeaveCode + ' ' + fmt(r.StartDate); }));
    }
    // ---- Leave stuck with a supervisor (they may be away): HR can decide it instead
    var esc = SN_('LeaveEscalateDays') || 2;
    var stuck = rows_('LeaveRequests').filter(function (r) {
      if (r.Status !== 'Pending' || !nm[r.EmpID]) return false;
      var sup = supOf_(r.EmpID); if (!sup || ROLE_RANK[role_((people_().filter(function (p) { return p.EmpID === sup; })[0]) || {})] >= ROLE_RANK.HR) return false;
      var f = String(r.FiledAt || '').slice(0, 10);
      return (isIso_(f) && days(f, t) >= esc) || r.StartDate <= addDays_(t, 2);
    });
    if (stuck.length) F('high', 'Leave', plural(stuck.length, 'leave request') + ' stuck with a supervisor', 'Waiting ' + esc + '+ days or starting soon. You can decide it instead.', '#/team/leave', 'Decide',
      stuck.map(function (r) { var s2 = supOf_(r.EmpID); return nm[r.EmpID] + ' · ' + fmt(r.StartDate) + ' · with ' + (nm[s2] || s2); }));
    // ---- Medical certificates still missing after sick leave
    var noCert = rows_('LeaveRequests').filter(function (r) { return nm[r.EmpID] && certNeeded_(r, t); });
    if (noCert.length) F('med', 'Leave', plural(noCert.length, 'sick leave') + ' without a medical certificate', 'Due once they’re back. Mark one received if it came on paper.', '#/team/leave', 'Review',
      noCert.map(function (r) { return nm[r.EmpID] + ' · ' + fmt(r.StartDate) + (r.EndDate && r.EndDate !== r.StartDate ? '–' + fmt(r.EndDate) : ''); }));
    // ---- Leave allocation: over or nearly out
    var low = SN_('LeaveLowDays'), over = [], near = [];
    act.forEach(function (e) {
      try { balances_(e, t).forEach(function (b) {
        if (!b.RequiresBalance || !b.Eligible) return;
        // Available is already the balance minus pending requests.
        if (b.Available < -borrow_(b)) over.push(nm[e.EmpID] + ' · ' + b.Code + ' ' + r2_(b.Available) + (b.Pending ? ' after pending' : ''));
        // Only the yearly allocations (VL, SL) are worth a heads-up; a used Birthday Leave is just used.
        else if (b.Accrual !== null && b.Available <= low && (b.Used > 0 || b.Pending > 0)) near.push(nm[e.EmpID] + ' · ' + b.Code + ' ' + r2_(b.Available) + ' left');
      }); } catch (x) { }
    });
    if (over.length) F('high', 'Leave', plural(over.length, 'person', 'people') + ' over their leave allocation', 'Approving more would go negative. Excess days should be unpaid.', '#/team/reports', 'Balances', over);
    if (near.length) F('low', 'Leave', plural(near.length, 'person', 'people') + ' nearly out of leave', low + ' day' + (low == 1 ? '' : 's') + ' or less left this year', '#/team/reports', 'Balances', near);
    // ---- Stores
    if (rows_('Stores').length) {
      var st = stores_({});
      if (!st.hasRoster) F('med', 'Stores', 'No merchandisers assigned to stores yet', st.totals.stores + ' active stores are set up. Assign merchandisers so coverage and gaps can be tracked.', '#/team/stores', 'Assign');
      else if (st.empty.length) F('low', 'Stores', plural(st.empty.length, 'store') + ' with no merchandiser', 'Fill when someone’s hired or moved.', '#/team/stores', 'Assign', st.empty.map(function (x) { return x.StoreName; }));
      var noCo = st.stores.filter(function (x) { return x.Active && !x.Coordinator; });
      if (noCo.length) F('low', 'Stores', plural(noCo.length, 'store') + ' with no coordinator', '', '#/team/stores', 'Assign', noCo.map(function (x) { return x.StoreName; }));
      var short = st.stores.filter(function (x) { return x.Active && x.Assigned && x.Gap > 0; });
      if (short.length) F('low', 'Stores', plural(short.length, 'store') + ' below the merchandisers it needs', 'Fill when someone’s hired or moved.', '#/team/stores', 'Assign', short.map(function (x) { return x.StoreName + ' · ' + x.Assigned + ' of ' + x.Required; }));
      if (st.unassigned.length) F('med', 'Stores', plural(st.unassigned.length, 'merchandiser') + ' with no store', '', '#/team/stores', 'Assign', st.unassigned.map(function (x) { return x.Name; }));
      if (st.noSupervisor.length) F('low', 'Stores', plural(st.noSupervisor.length, 'merchandiser') + ' not under a coordinator', 'Their leave goes to HR only.', '#/team/org', 'Fix', st.noSupervisor.map(function (x) { return x.Name; }));
    }
    // ---- Payroll & attendance
    var cut = d <= 15 ? { s: t.slice(0, 8) + '01', e: t.slice(0, 8) + '15' } : { s: t.slice(0, 8) + '16', e: monthEnd_(y, m) };
    var runs = rows_('PayrollRuns').filter(function (r) { return r.RunID; });
    var thisRun = runs.filter(function (r) { return r.Type === 'Regular' && r.PeriodStart === cut.s; })[0];
    var left = days(t, cut.e);
    if (!thisRun && left <= 3) F(left <= 1 ? 'high' : 'med', 'Payroll', 'Payroll for ' + fmt(cut.s) + '–' + fmt(cut.e) + ' not computed yet', left <= 0 ? 'Pay date is today.' : 'Pay date in ' + plural(left, 'day') + '.', '#/team/payroll', 'Compute');
    var drafts = runs.filter(function (r) { return r.Status === 'Draft'; });
    if (drafts.length) F(drafts.some(function (r) { return r.PayDate <= addDays_(t, 1); }) ? 'high' : 'med', 'Payroll', plural(drafts.length, 'draft payroll run') + ' not finalized', 'Employees can’t see payslips until an Admin finalizes.', '#/team/run/' + drafts[0].RunID, 'Review',
      drafts.map(function (r) { return fmt(r.PeriodStart) + '–' + fmt(r.PeriodEnd) + ' · pay ' + fmt(r.PayDate); }));
    var lastAtt = rows_('Attendance').reduce(function (a, r) { return r.Date > a ? r.Date : a; }, '');
    if (useAtt_() && act.length && (!lastAtt || days(lastAtt, t) > 4)) F(days(t, cut.e) <= 3 ? 'high' : 'med', 'Payroll', 'Attendance not uploaded recently', lastAtt ? 'Latest day on file: ' + fmt(lastAtt) + '. Payroll counts missing days as absent.' : 'No attendance on file yet.', '#/team/attendance', 'Upload');
    if (m === 12 && y >= FIRST_TAX_YEAR && !runs.some(function (r) { return r.Type === '13th Month' && r.Status === 'Final' && r.PeriodStart.slice(0, 4) === String(y); }))
      F(d >= 15 ? 'high' : 'med', 'Payroll', '13th month pay due by Dec 24', 'No finalized 13th-month run for ' + y + ' yet. Compute it under Payroll → type 13th Month.', '#/team/payroll', 'Compute');
    var ew = evalWindow_();
    if (ew.open && days(t, ew.open.Closes) <= 7) {
      var dr = rows_('Evaluations').filter(function (v) { return v.EvalID && v.Status === 'Draft' && !alwaysOpen_(v.Type); });
      F(days(t, ew.open.Closes) <= 2 ? 'high' : 'med', 'People', ew.open.Name + ' evaluations close ' + fmt(ew.open.Closes), dr.length ? plural(dr.length, 'evaluation') + ' still in draft. After the period closes, no one can edit or score them.' : 'After the period closes, no one can write or score evaluations.', '#/team/reviews', 'Open');
    }
    if (m === 12 && d >= 10 && !yeRows_().some(function (r) { return +r.Year === y; }))
      F(d >= 20 ? 'high' : 'med', 'Payroll', 'Year-end leave not decided yet', 'Choose how many unused leave days carry into ' + (y + 1) + ' and how many are paid out with the last cutoff.', '#/team/yearend', 'Decide');
    var noIds = act.filter(function (e) { return !e.SSS || !e.PhilHealth || !e.PagIBIG || !e.TIN; });
    if (noIds.length) F('low', 'Payroll', plural(noIds.length, 'person', 'people') + ' missing a government ID number', 'Remittance sheets flag them. Office staff can fill it in from their Profile; HR enters it for merchandisers.', '#/team/people', 'Open',
      noIds.map(function (e) { return nm[e.EmpID] + ' · ' + ['SSS', 'PhilHealth', 'PagIBIG', 'TIN'].filter(function (k) { return !e[k]; }).join(', '); }));
    // ---- Probation & reviews
    var probMonths = SN_('ProbationMonths'), evals = rows_('Evaluations'), reg = [], evDue = [], evSoon = [], decided = {};
    if (can_(user, 'pay')) followUps_().forEach(function (x) { if (x.Kind === 'regular' || x.Kind === 'end') decided[x.EmpID] = 1; }); // the follow-up line replaces "decide"
    act.forEach(function (e) {
      if (!e.HireDate || !/probation/i.test(e.EmploymentStatus) || e.RegularizationDate) return;
      var due = addMonths_(e.HireDate, probMonths);
      if (due <= addDays_(t, 30) && !decided[e.EmpID]) reg.push(nm[e.EmpID] + ' · ' + (due < t ? 'was due ' : 'due ') + fmt(due));
      C(due, 'Regularization', nm[e.EmpID] + ' reaches ' + probMonths + ' months', 'Decide: regularize or not, before this date', '#/team/person/' + e.EmpID);
      // New Hire Probation evaluation: HR opens it at 90 days; the To-do drawer warns two weeks ahead.
      var nx = probNext_(e, evals.filter(function (v) { return v.EvalID; }));
      if (nx && nx.due <= addDays_(t, 14)) (nx.due <= t ? evDue : evSoon).push(nm[e.EmpID] + (nx.follow ? ' · follow-up ' : ' · 90 days ') + (nx.due === t ? 'today' : (nx.due < t ? 'was ' : '') + fmt(nx.due)));
      if (nx) C(nx.due, 'Evaluation', nm[e.EmpID] + (nx.follow ? ' · probation follow-up' : ' reaches 90 days'), 'Open the new hire probation evaluation', '#/team/openeval');
    });
    var noReg = act.filter(function (e) { return /^regular/i.test(String(e.EmploymentStatus || '')) && !e.RegularizationDate; });
    if (noReg.length) F('low', 'People', plural(noReg.length, 'regular employee') + ' with no regularization date', 'Leave counts from an assumed date (hire + ' + probMonths + ' months). Enter the real date under Employment → Edit to be exact.', '#/team/people', 'Open',
      noReg.map(function (e) { return nm[e.EmpID] + ' · assumed ' + fmt(regDate_(e)); }));
    var histIds = {}; rows_('History').forEach(function (h) { if (h.EmpID) histIds[String(h.EmpID).toUpperCase()] = 1; });
    var noRole = act.filter(function (e) { return !histIds[e.EmpID.toUpperCase()]; });
    if (noRole.length) F('high', 'People', plural(noRole.length, 'person', 'people') + ' with no role on file', 'Position, level and pay come from the History tab. Record a change on their profile, or check that the History EmpID matches.', '#/team/people', 'Open', noRole.map(function (e) { return nm[e.EmpID] + ' · ' + e.EmpID; }));
    var empIds = {}; all.forEach(function (e) { empIds[e.EmpID.toUpperCase()] = 1; });
    var orphans = uniq_(rows_('History').filter(function (h) { return h.EmpID && !empIds[String(h.EmpID).toUpperCase()]; }).map(function (h) { return String(h.EmpID); }));
    if (orphans.length) F('high', 'People', plural(orphans.length, 'History row') + ' with an ID that isn’t in Employees', 'Usually a typo in the EmpID. Fix it in the History tab so the role shows.', '', '', orphans);
    var noHire = act.filter(function (e) { return !e.HireDate; });
    if (noHire.length) F('med', 'People', plural(noHire.length, 'person', 'people') + ' with no hire date', 'Tenure, anniversaries and leave can’t be exact without it.', '#/team/people', 'Open', noHire.map(function (e) { return nm[e.EmpID]; }));
    if (reg.length) F(reg.some(function (x) { return x.indexOf('was due') >= 0; }) ? 'high' : 'med', 'People', plural(reg.length, 'regularization') + ' due within 30 days', 'Probation can’t legally run past 6 months. Decide and record it.', '#/team/openeval', 'Review', reg);
    if (evDue.length) F('high', 'People', plural(evDue.length, 'new hire probation evaluation') + ' to open', 'They’ve reached 90 days, or the date an earlier evaluation extended probation to. Open it so their supervisor can fill it in.', '#/team/openeval', 'Open', evDue);
    if (evSoon.length) F('low', 'People', plural(evSoon.length, 'probation evaluation') + ' coming up', 'They reach 90 days within two weeks.', '#/team/openeval', 'See', evSoon);
    var toRelease = evals.filter(function (v) { return v.Status === 'Final' && v.Released === 'N' && nm[v.EmpID]; });
    if (toRelease.length) F('med', 'People', plural(toRelease.length, 'finished evaluation') + ' not released yet', 'The employee can’t see it until the manager or HR releases it.', '#/team/reviews', 'Release', toRelease.map(function (v) { return nm[v.EmpID] + ' · ' + v.Type; }));
    // Evaluation follow-ups show the recommendation, so only managers (who see evaluations in full) get them.
    if (can_(user, 'pay')) followUps_().forEach(function (x) {
      var who = x.Name, first = who.split(' ')[0], late = days(x.EvalDate || t, t) > 14;
      var title = { regular: 'Regularize ' + who, promote: 'Record ' + who + '’s promotion', raise: 'Record ' + who + '’s salary increase', end: 'Record ' + who + '’s last day', pip: 'Open a PIP for ' + who }[x.Kind];
      F(late ? 'high' : 'med', 'People', title, (x.Src === 'case' ? 'Termination decided in a case on ' + fmt(x.EvalDate) + '. Recording it starts offboarding. ' : x.Decided ? 'Decided on ' + fmt(x.EvalDate) + ' after the probation evaluation. ' : 'Recommended in the ' + x.Type + ' evaluation of ' + fmt(x.EvalDate) + '. ') + 'Clears once it’s in ' + first + '’s record.', '#/team/person/' + x.EmpID, 'Record');
    });
    var peerWait = rows_('PeerReviews').filter(function (p) { return p.Status === 'Requested' && String(p.RequestedAt || '').slice(0, 10) <= addDays_(t, -7) && nm[p.ReviewerID]; });
    if (peerWait.length) F('low', 'People', plural(peerWait.length, 'peer feedback request') + ' waiting over a week', '', '#/team/reviews', 'Open', peerWait.map(function (p) { return nm[p.ReviewerID] + ' → ' + (nm[p.EmpID] || p.EmpID); }));
    var draftEv = evals.filter(function (v) { return (v.Status === 'Draft' || v.Status === 'Open') && nm[v.EmpID]; });
    if (draftEv.length) F('low', 'People', plural(draftEv.length, 'evaluation') + ' still in draft', 'Released evaluations need the employee’s acknowledgment.', '#/team/reviews?drafts=1', 'Finish', draftEv.map(function (v) { return nm[v.EmpID] + ' · ' + v.Type; }));
    var unack = evals.filter(function (v) { return v.Status === 'Final' && v.Released !== 'N' && !v.AcknowledgedAt && nm[v.EmpID] && v.EvalDate && days(v.EvalDate, t) > 7; });
    if (unack.length) F('high', 'People', plural(unack.length, 'evaluation') + ' not acknowledged after a week', 'Open their profile and send a reminder.', '#/team/reviews', 'Open', unack.map(function (v) { return nm[v.EmpID]; }));
    // ---- Onboarding, records, cases
    var tk = tasks_({ all: true }, user), tkOver = tk.filter(function (x) { return x.Overdue; });
    if (tkOver.length) F('med', 'People', plural(tkOver.length, 'onboarding/offboarding task') + ' overdue', '', '#/team/checklists', 'Open', tkOver.map(function (x) { return x.Name + ' · ' + x.Item; }));
    // ---- Employee requests waiting on HR
    var rqOpen = rows_('Requests').filter(function (r) { return r.Status === 'Open' && nm[r.EmpID]; });
    if (rqOpen.length) F(rqOpen.some(function (r) { return days(String(r.FiledAt).slice(0, 10), t) >= 3; }) ? 'high' : 'med', 'People', plural(rqOpen.length, 'employee request') + ' waiting', 'Certificates, payslip copies and other requests. The employee is emailed when you mark one done.', '#/team/requests', 'Open', rqOpen.map(function (r) { return nm[r.EmpID] + ' · ' + r.Type; }));
    // ---- 201 files with something missing
    if (rows_('RequiredDocs').length) { var f201 = act.filter(function (e) { return !e._agency; }).map(function (e) { return file201Of_(e, t); }).filter(function (f) { return f.Done < f.Total; });
      if (f201.length) F('high', 'Records', plural(f201.length, 'person', 'people') + ' with an incomplete 201 file', 'Open their profile and send a reminder, or upload what HR already has.', '#/team/records', 'Review', f201.map(function (f) { return f.Name + ' · ' + (f.Total - f.Done) + ' missing'; })); }
    // ---- Surveys closing soon
    rows_('Surveys').filter(function (s) { return surveyOpen_(s, t) && isIso_(s.Closes) && s.Closes <= addDays_(t, 3); }).forEach(function (s) {
      var elig = act.filter(function (e) { return !e._agency && !noLogin_(e) && surveyAudience_(s, e); }), got = rows_('SurveyDone').filter(function (d) { return d.SurveyID === s.SurveyID; }).length;
      if (got < elig.length) F('med', 'People', 'Survey “' + s.Title + '” closes ' + fmt(s.Closes), got + ' of ' + elig.length + ' answered so far.', '#/team/surveys', 'See', []);
    });
    // ---- Assigned courses past their due date
    var cmap = courseMap_(), trOver = rows_('TrainingPlan').filter(function (x) { return nm[x.EmpID] && trainingItem_(x, cmap, t).Overdue; });
    if (trOver.length) F('med', 'Training', plural(trOver.length, 'assigned course') + ' overdue', 'Mark them Completed, move the due date, or Waive them.', '#/team/training', 'Open', trOver.map(function (x) { return nm[x.EmpID] + ' · ' + ((cmap[x.CourseID] || {}).Title || x.CourseID) + ' · due ' + fmt(x.DueDate); }));
    var ex = docRecords_({ expiring: true }, user), expd = ex.filter(function (r) { return r.State === 'Expired' || r.State === 'Missing'; }), soonEx = ex.filter(function (r) { return r.State === 'Expiring'; });
    if (expd.length) F('high', 'Records', plural(expd.length, 'record') + ' expired or missing', 'Stores may refuse entry without valid clearances and health cards.', '#/team/records', 'Renew', expd.map(function (r) { return r.Name + ' · ' + r.DocType; }));
    if (soonEx.length) F('med', 'Records', plural(soonEx.length, 'record') + ' expiring within ' + SN_('ExpiryWarningDays') + ' days', '', '#/team/records', 'Renew', soonEx.map(function (r) { return r.Name + ' · ' + r.DocType + ' ' + fmt(r.ExpiryDate); }));
    ex.forEach(function (r) { if (r.ExpiryDate) C(r.ExpiryDate, /contract/i.test(r.DocType) ? 'Contract ends' : 'Expires', r.Name + ' · ' + r.DocType, '', '#/team/person/' + r.EmpID + '/records'); });
    var cs = cases_({}), csOver = cs.filter(function (c) { return c.Overdue; }), csNew = cs.filter(function (c) { return c.Stage === 'Reported'; });
    if (csOver.length) F('high', 'Cases', plural(csOver.length, 'case') + ' ready for a decision', 'The 5-day explanation period has ended.', '#/team/cases', 'Decide', csOver.map(function (c) { return c.Name + ' · ' + c.Category; }));
    if (csNew.length) F('med', 'Cases', plural(csNew.length, 'incident') + ' without a Notice to Explain', 'Serve the NTE so the 5-day clock starts.', '#/team/cases', 'Open', csNew.map(function (c) { return c.Name + ' · ' + c.Category + ' ' + fmt(c.IncidentDate); }));
    cs.forEach(function (c) { if (c.Stage === 'NTE issued' && c.ExplanationDue) C(c.ExplanationDue, 'Case', 'Explanation due: ' + c.Name, c.Category, '#/team/cases'); if (c.HearingDate && c.Stage !== 'Closed') C(c.HearingDate, 'Case', 'Hearing: ' + c.Name, c.Category, '#/team/cases'); });
    // ---- Setup gaps
    var noPw = act.filter(function (e) { return !e.PasswordHash && !noLogin_(e); });
    if (noPw.length) F('low', 'Setup', plural(noPw.length, 'person', 'people') + ' can’t log in yet', 'Issue a password from their profile.', '#/team/people', 'Open', noPw.map(function (e) { return nm[e.EmpID]; }));
    // ---- Calendar: people moves and leave. Pay days, remittances and BIR dates stay off it (fixed dates, clutter); due remittances show as a to-do instead.
    var rd = Math.min(28, Math.max(1, Math.round(SN_('RemittanceDueDay') || 10))), prevMo = MO[(m + 10) % 12];
    var pmIso = addDays_(t.slice(0, 8) + '01', -1).slice(0, 7), notPaid = REMIT_AG_.filter(function (a) { return !remitRows_().some(function (x) { return x.Month === pmIso && x.Agency === a; }); });
    if (pmIso >= LIVE_MONTH && notPaid.length && d <= rd && days(t, t.slice(0, 8) + pad2_(rd)) <= 5) F('med', 'Payroll', (notPaid.length < 4 ? notPaid.join(', ') : 'Remittances and 1601-C') + ' for ' + prevMo + ' due ' + fmt(t.slice(0, 8) + pad2_(rd)), 'Export the data sheets and file, then record each payment on Government & tax so this reminder clears.', '#/team/govt', 'Open');
    all.forEach(function (e) {
      if (e.HireDate && e.HireDate > t) C(e.HireDate, 'Start', nm[e.EmpID] + ' starts', '', '#/team/person/' + e.EmpID + '/checklist');
      if (e.SeparationDate && e.SeparationDate >= t) C(e.SeparationDate, 'Last day', nm[e.EmpID] + '’s last day', 'Offboarding and final pay', '#/team/person/' + e.EmpID + '/checklist');
    });
    rows_('LeaveRequests').forEach(function (r) { if (r.Status === 'Approved' && nm[r.EmpID] && r.EndDate >= t) C(r.StartDate < t ? t : r.StartDate, 'Leave', nm[r.EmpID] + ' on leave', r.LeaveCode + ' until ' + fmt(r.EndDate), '#/team/leave'); });
  }
  // ---- Overtime: waiting on me to approve; approved and worked but hours not logged (HR)
  try { var ol = otList_({}, user);
    if (ol.toDecide.length) F('high', 'Overtime', plural(ol.toDecide.length, 'overtime request') + ' to approve', 'Your team leads asked for overtime. Approve or reject it.', '#/myteam', 'Open', ol.toDecide.map(function (r) { return r.Name + ' · ' + ld_(r.Date) + ' · ' + num_(r.Hours, 0) + ' h'; }));
    if (ol.toLog.length) F('high', 'Attendance', plural(ol.toLog.length, 'approved overtime day') + ' to log', 'The day has passed. Log the hours they actually worked on the payroll attendance sheet (up to the approved hours).', '#/team/cutoff', 'Open', ol.toLog.map(function (r) { return r.Name + ' · ' + ld_(r.Date) + ' · ' + num_(r.Hours, 0) + ' h approved' + (r.Logged ? ', ' + num_(r.Logged, 0) + ' logged' : ''); }));
  } catch (x) { }
  // ---- Missed time in / out reported by leads
  if (can_(user, 'attendance')) { var pr = prRows_().filter(function (r) { return r.Status === 'Open'; });
    if (pr.length) F('high', 'Attendance', plural(pr.length, 'missed time-in/out report'), 'A lead or the person says a time was missed. Fix it on Time in / out, or close it with a note.', '#/team/punches', 'Open', pr.map(function (r) { var n = r.EmpID; try { n = name_(emp_(r.EmpID)); } catch (x) { } return n + ' · ' + ld_(r.Date); })); }
  // ---- Merchandiser monthly reports flagged for HR
  if (can_(user, 'people') || can_(user, 'stores')) { var mf = mrFlags_(mrRows_());
    if (mf.length) F('high', 'Merchandisers', plural(mf.length, 'merchandiser report flag') + ' for HR', 'Missing a monthly report, or late two months in a row. Talk to them, then mark it handled.', '#/merch/reports', 'Open', mf.map(function (f) { return (nm[f.EmpID] || f.EmpID) + ' · ' + f.Why; })); }
  // Staff courses are retired from the workspace; product training lives on its own page.
  if (user.role === 'Training') {
    var pp = productPulse_();
    if (!pp.modules) F('med', 'Training', 'No product modules yet', 'Add each brand’s modules so you can start recording scores.', '#/team/product/modules', 'Set up');
    else {
      if (pp.retake.length) F('med', 'Training', plural(pp.retake.length, 'merchandiser') + ' need a retake', 'Their best score on at least one module is below the pass mark.', '#/team/product', 'Open', pp.retake);
      if (pp.notStarted.length) F('low', 'Training', plural(pp.notStarted.length, 'merchandiser') + ' haven’t started product training', '', '#/team/product/record', 'Record scores', pp.notStarted);
    }
  }
  // ---- Holidays, birthdays, anniversaries
  var hol = allHolidays_(); if (can_(user, 'attendance')) { var HL = holidayAll_(); Object.keys(HL).forEach(function (k) { HL[k].forEach(function (h) { if (h.Where && h.Observed && !hol[k]) C(k, 'Holiday', h.Name + ' (' + h.Where + ')', 'Local special non-working day · ' + h.Where + ' only · 130% if worked', ''); }); }); }
  else { var mineH = allHolidays_(emp_(user.empId)); Object.keys(mineH).forEach(function (k) { var h = mineH[k]; if (h.Where && h.Observed && !hol[k]) C(k, 'Holiday', h.Name, 'Local special non-working day in ' + h.Where, ''); }); }
  Object.keys(hol).forEach(function (k) { var h = hol[k]; if (h.Type === 'Closed') return; // already on the calendar
    if (h.Observed) C(k, 'Holiday', h.Name, h.Type === 'Regular' ? 'Regular holiday · double pay if worked' : 'Special non-working day', '');
    else C(k, 'Open', h.Name + ' · we’re open', h.Type === 'Regular' ? 'Not a day off here. Anyone who works gets 200%.' : 'Not a day off here. Anyone who works gets 130%.', ''); });
  if (m >= 10 && !Object.keys(hol).some(function (k) { return +k.slice(0, 4) === y + 1 && hol[k].Type !== 'Closed'; }))
    F(m === 12 ? 'med' : 'low', 'Setup', (y + 1) + ' holidays aren’t in the sheet yet', 'In the Sheet: HR System → Once a year → Add next year’s holidays. It copies this year’s list (and your Observed choices) with Holy Week and Heroes Day moved; add Eid dates from the proclamation.', '', '');
  act.forEach(function (e) {
    [y, y + 1].forEach(function (yy) {
      if (bmd_(e) && bmd_(e) !== '02-29') C(yy + '-' + bmd_(e), 'Birthday', nm[e.EmpID] + '’s birthday', '', '');
      if (isIso_(e.HireDate) && +e.HireDate.slice(0, 4) < yy && e.HireDate.slice(5) !== '02-29') C(yy + e.HireDate.slice(4), 'Anniversary', nm[e.EmpID] + ' · ' + plural(yy - +e.HireDate.slice(0, 4), 'year'), 'Work anniversary', '');
    });
  });
  // ---- Optional Google Calendar (fetched on the server, kept for 15 minutes)
  var ce = calEvents_();
  ce.events.forEach(function (x) { C(x.d, 'Calendar', x.title, x.detail, ''); });
  var calNote = ce.note;
  var rank = { high: 0, med: 1, low: 2 };
  flags.sort(function (a, b) { return rank[a.sev] - rank[b.sev]; });
  cal.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  // each item only for those who can use its area
  var cp = can_(user, 'pay'), cc = can_(user, 'cases'), ce = can_(user, 'evals');
  flags = flags.filter(function (f) { return (cp || f.area !== 'Payroll') && (cc || f.area !== 'Cases') && (ce || !/review|evaluation|feedback/i.test(f.title)); });
  cal = cal.filter(function (c) { var k = c.kind || c.Kind; return (cp || ['Payroll', 'Remittance', 'BIR'].indexOf(k) < 0) && (ce || k !== 'Review'); });
  return { today: t, flags: flags, calendar: cal.slice(0, 80), calendarNote: calNote, counts: { high: flags.filter(function (f) { return f.sev === 'high'; }).length, total: flags.length,
    leave: hr ? rows_('LeaveRequests').filter(function (r) { return r.Status === 'Pending' && nm[r.EmpID] && decidable_(user)[r.EmpID] && leaveTurn_(user, r); }).length : 0 } };
}

// ===========================================================================
// ATTENDANCE ARCHIVE (keeps the live tab small; reads stitch the years back)
// ===========================================================================

function attRows_(from, to) {
  var out = rows_('Attendance').filter(function (a) { return a.Date >= from && a.Date <= to; });
  var cur = +today_().slice(0, 4);
  for (var y = +from.slice(0, 4); y <= +to.slice(0, 4) && y < cur; y++) {
    if (ss_().getSheetByName('Attendance ' + y)) out = out.concat(rows_('Attendance ' + y).filter(function (a) { return a.Date >= from && a.Date <= to; }));
  }
  return out;
}

function archiveAttendance() { try { return archiveAttendance__.apply(this, arguments); } finally { bumpAll_(); } }
function archiveAttendance__() {
  MEMO = {}; FAST = false; dropAllTabs_();
  var cut = today_().slice(0, 4) + '-01-01', t = tbl_('Attendance'), old = t.rows.filter(function (r) { return r.Date && r.Date < cut; });
  if (!old.length) { try { SpreadsheetApp.getUi().alert('Nothing to archive. Attendance only holds this year.'); } catch (x) {} return 0; }
  var years = {}; old.forEach(function (r) { (years[r.Date.slice(0, 4)] = years[r.Date.slice(0, 4)] || []).push(r); });
  Object.keys(years).forEach(function (y) {
    var name = 'Attendance ' + y, sh = ss_().getSheetByName(name);
    if (!sh) { sh = ss_().insertSheet(name); sh.getRange(1, 1, 1, t.headers.length).setValues([t.headers]); sh.setFrozenRows(1);
      t.headers.forEach(function (h, i) { var r = sh.getRange(2, i + 1, Math.max(sh.getMaxRows() - 1, 1), 1); if (TEXT_COLS[h]) r.setNumberFormat('@'); else if (dateKind_(h)) r.setNumberFormat(US_FMT_[dateKind_(h)]); }); }
    var raw = years[y].map(function (r) { var a = r._raw.slice(0, t.headers.length); while (a.length < t.headers.length) a.push(''); return a; });
    sh.getRange(sh.getLastRow() + 1, 1, raw.length, t.headers.length).setValues(raw);
  });
  rewrite_('Attendance', function (r) { return !(r.Date && r.Date < cut); }, []);
  try { SpreadsheetApp.getUi().alert(old.length + ' attendance rows moved to yearly tabs.'); } catch (x) {}
  return old.length;
}

// ===========================================================================
// HEADSHOTS (small JPEGs kept in the Photos tab: Thumb ~96px, Photo ~320px)
// ===========================================================================

function photoSheet_() {
  var sh = ss_().getSheetByName('Photos');
  if (!sh) fail_('Missing tab “Photos”. Run HR System → Repair → Set up / repair tabs.');
  return sh;
}
function photoHeaders_(sh) { return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); }); }

function thumbs_() {
  return memo_('thumbs', function () {
    var m = {}, sh = ss_().getSheetByName('Photos');
    if (!sh || sh.getLastRow() < 2) return m;
    var h = photoHeaders_(sh), ci = h.indexOf('EmpID'), ti = h.indexOf('Thumb');
    if (ci < 0 || ti < 0) return m;
    sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(ci, ti) + 1).getValues().forEach(function (r) {
      if (r[ci]) m[String(r[ci]).trim().toUpperCase()] = String(r[ti] || '');
    });
    return m;
  });
}

function photoRow_(empId) {
  var sh = ss_().getSheetByName('Photos');
  if (!sh || sh.getLastRow() < 2) return null;
  var h = photoHeaders_(sh), ci = h.indexOf('EmpID');
  var hit = sh.getRange(2, ci + 1, sh.getLastRow() - 1, 1).createTextFinder(empId).matchEntireCell(true).matchCase(false).findNext();
  if (!hit) return null;
  var vals = sh.getRange(hit.getRow(), 1, 1, h.length).getValues()[0], o = { _row: hit.getRow() };
  h.forEach(function (k, i) { o[k] = vals[i]; });
  return o;
}
function photo_(empId) { var r = photoRow_(empId); return r ? String(r.Photo || '') : ''; }

function uploadPhoto_(req, user) {
  var id = target_(req, user, 'records');
  var img = function (s, max) { return typeof s === 'string' && s.length < max && /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(s); };
  if (!img(req.photo, 49000) || !img(req.thumb, 12000)) fail_('That photo couldn’t be saved. Try a different image.');
  var sh = photoSheet_(), h = photoHeaders_(sh), r = photoRow_(id);
  var o = { EmpID: id, Thumb: req.thumb, Photo: req.photo, UpdatedAt: now_(), UpdatedBy: user.empId };
  var row = h.map(function (k) { return o[k] === undefined ? '' : o[k]; });
  if (r) sh.getRange(r._row, 1, 1, h.length).setValues([row]);
  else sh.getRange(sh.getLastRow() + 1, 1, 1, h.length).setValues([row]);
  touch_('Photos'); BUMP.Photos = 1;
  delete MEMO.thumbs;
  return { thumb: req.thumb };
}

function removePhoto_(req, user) {
  var id = target_(req, user, 'records'), r = photoRow_(id);
  if (r) { var sh = photoSheet_(); sh.getRange(r._row, 1, 1, sh.getLastColumn()).clearContent(); }
  touch_('Photos'); BUMP.Photos = 1;
  delete MEMO.thumbs;
  return true;
}

// ===========================================================================
// DOCUMENTS (Google Drive, served through the API so employees need no Google account)
// ===========================================================================

function folderId_(url) { var m = String(url || '').match(/[-\w]{25,}/); return m ? m[0] : ''; }

function docs_(req, user) {
  var id = target_(req, user, 'records'), e = emp_(id), staff = can_(user, 'records');
  var fid = folderId_(e.DriveFolderURL);
  if (!fid) return { files: [], folderUrl: '', note: 'No Drive folder linked yet. HR adds it in Employees.DriveFolderURL.' };
  var out = [], root;
  try { root = DriveApp.getFolderById(fid); } catch (x) { fail_('The linked Drive folder can’t be opened. HR should check Employees.DriveFolderURL.'); }
  (function walk(f, path, depth) {
    var it = f.getFiles();
    while (it.hasNext()) {
      var x = it.next();
      out.push({ id: x.getId(), name: x.getName(), folder: path || 'General', mime: x.getMimeType(),
        updated: Utilities.formatDate(x.getLastUpdated(), TZ, 'yyyy-MM-dd'), size: x.getSize() });
    }
    if (depth >= 2) return;
    var sf = f.getFolders();
    while (sf.hasNext()) {
      var s = sf.next(), nm = s.getName();
      if (nm.charAt(0) === '_' && !staff) continue;
      walk(s, path ? path + ' / ' + nm : nm, depth + 1);
    }
  })(root, '', 0);
  out.sort(function (a, b) { return a.folder.localeCompare(b.folder) || a.name.localeCompare(b.name); });
  return { files: out, folderUrl: staff ? e.DriveFolderURL : '' };
}

function inFolder_(file, rootId, staff) {
  var queue = [], it = file.getParents();
  while (it.hasNext()) queue.push({ f: it.next(), d: 0 });
  while (queue.length) {
    var q = queue.shift();
    if (q.f.getId() === rootId) return true;
    if (q.f.getName().charAt(0) === '_' && !staff) continue;
    if (q.d < 3) { var p = q.f.getParents(); while (p.hasNext()) queue.push({ f: p.next(), d: q.d + 1 }); }
  }
  return false;
}

function doc_(req, user) {
  var id = target_(req, user, 'records'), e = emp_(id), fid = folderId_(e.DriveFolderURL);
  if (!fid || !req.fileId) fail_('File not found.');
  var file;
  try { file = DriveApp.getFileById(req.fileId); } catch (x) { fail_('File not found.'); }
  if (!inFolder_(file, fid, can_(user, 'records'))) fail_('File not found.');
  var mime = file.getMimeType(), name = file.getName(), blob;
  if (mime.indexOf('application/vnd.google-apps') === 0) { blob = file.getAs('application/pdf'); name += '.pdf'; }
  else blob = file.getBlob();
  var bytes = blob.getBytes();
  if (bytes.length > 20 * 1024 * 1024) fail_('That file is over 20 MB. Ask HR for a copy.');
  return { name: name, mime: blob.getContentType(), data: Utilities.base64Encode(bytes) };
}

// ===========================================================================
// SHEET MENU & SETUP
// ===========================================================================

function onOpen() {
  var ui = SpreadsheetApp.getUi();
  ui.createMenu('HR System')
    .addItem('Refresh everyone’s portal (after big Sheet edits)', 'refreshPortal')
    .addItem('Set an employee’s password…', 'menuSetPassword')
    .addItem('Unlock logins (after too many wrong tries)', 'menuUnlockLogins')
    .addSeparator()
    .addSubMenu(ui.createMenu('Backups')
      .addItem('Back up now', 'dailyBackup')
      .addItem('Restore a tab from a backup…', 'restoreTabFromBackup')
      .addItem('Turn on daily backup (keeps 30 days)', 'turnOnDailyBackup'))
    .addSubMenu(ui.createMenu('Once a year')
      .addItem('Add next year’s holidays', 'addNextYearHolidays')
      .addItem('Archive old attendance (by year)', 'archiveAttendance'))
    .addSubMenu(ui.createMenu('Repair')
      .addItem('Set up / repair tabs (also fixes dates)', 'setup')
      .addItem('Create missing Drive folders', 'createDriveFolders'))
    .addToUi();
}

/** Every date column in every tab: shown as mm/dd/yyyy (times as mm/dd/yyyy hh:mm). Dates saved as text are turned into real dates;
   dates in Settings are written as mm/dd/yyyy text. Safe to run again. */
function datesToUS() { try { return datesToUS__.apply(this, arguments); } finally { bumpAll_(); } }
function datesToUS__(quiet) {
  MEMO = {}; FAST = false; dropAllTabs_();
  var ss = ss_(), n = 0;
  ss.getSheets().forEach(function (sh) {
    var name = sh.getName(), lc = sh.getLastColumn(), lr = sh.getLastRow(); if (!lc) return;
    var hs = sh.getRange(1, 1, 1, lc).getValues()[0].map(function (h) { return String(h).trim(); });
    if (name === 'Settings') { var vi = hs.indexOf('Value'); if (vi >= 0 && lr > 1) { var r0 = sh.getRange(2, vi + 1, lr - 1, 1), v0 = r0.getDisplayValues(), ch = false;
      v0.forEach(function (row) { if (/^\d{4}-\d{2}-\d{2}$/.test(String(row[0]).trim())) { row[0] = usDate_(String(row[0]).trim()); ch = true; n++; } }); if (ch) r0.setValues(v0); } return; }
    hs.forEach(function (h, i) { var k = dateKind_(h); if (!k || TEXT_COLS[h]) return;
      var col = sh.getRange(2, i + 1, Math.max(sh.getMaxRows() - 1, 1), 1);
      if (lr > 1) { var r = sh.getRange(2, i + 1, lr - 1, 1), vals = r.getValues(), ch2 = false;
        vals.forEach(function (row) { var s = typeof row[0] === 'string' ? row[0].trim() : ''; var m = /^(\d{4}-\d{2}-\d{2})(?: (\d{2}:\d{2}))?$/.exec(s) || /^(\d{1,2}\/\d{1,2}\/\d{4})(?: (\d{1,2}:\d{2}))?$/.exec(s);
          if (!m) return; var iso = normDate_(m[1]); if (!iso) return; row[0] = Utilities.parseDate(iso + ' ' + (m[2] || '00:00'), TZ, 'yyyy-MM-dd HH:mm'); ch2 = true; n++; });
        col.setNumberFormat(US_FMT_[k]); if (ch2) r.setValues(vals); }
      else col.setNumberFormat(US_FMT_[k]); });
  });
  if (quiet === true) return n;
  try { SpreadsheetApp.getUi().alert('Done. Dates now show as mm/dd/yyyy' + (n ? ' (' + n + ' text dates turned into real dates)' : '') + '. Then run Refresh everyone’s portal.'); } catch (x) { }
  return n;
}
function setup() { try { return setup__.apply(this, arguments); } finally { bumpAll_(); } }
function setup__() {
  MEMO = {}; FAST = false; dropAllTabs_();
  var ss = ss_();
  Object.keys(SCHEMA).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    var want = SCHEMA[name];
    if (name === 'Stores' && sh.getLastColumn()) {
      var hs = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
      if (hs.indexOf('Region') < 0 && hs.indexOf('Area') >= 0) sh.getRange(1, hs.indexOf('Area') + 1).setValue('Region');
    }
    if (name === 'Employees' && sh.getLastColumn()) {
      var old = { PinHash: 'PasswordHash', PinSalt: 'PasswordSalt', PinMustChange: 'MustChangePassword' };
      sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].forEach(function (h, i) { if (old[h]) sh.getRange(1, i + 1).setValue(old[h]); });
    }
    var have = sh.getLastColumn() ? sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); }) : [];
    if (!have.filter(Boolean).length) { sh.getRange(1, 1, 1, want.length).setValues([want]); have = want.slice(); }
    else {
      var missing = want.filter(function (h) { return have.indexOf(h) < 0; });
      if (missing.length) { sh.getRange(1, have.length + 1, 1, missing.length).setValues([missing]); have = have.concat(missing); }
    }
    var maxRows = Math.max(sh.getMaxRows(), 200);
    if (sh.getMaxRows() < maxRows) sh.insertRowsAfter(sh.getMaxRows(), maxRows - sh.getMaxRows());
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, have.length).setFontWeight('bold').setFontColor('#FFFFFF').setBackground('#1B4DA0');
    have.forEach(function (h, i) {
      var col = sh.getRange(2, i + 1, maxRows - 1, 1);
      if (TEXT_COLS[h] || (name === 'Settings' && h === 'Value')) col.setNumberFormat('@');
      else if (dateKind_(h)) col.setNumberFormat(US_FMT_[dateKind_(h)]);
      var dd = (DROPDOWNS[name] || {})[h];
      if (dd) col.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(dd, true).setAllowInvalid(false).build());
      if (/^(Basic|Total|Gross|Net|Amount|Allowance)|_(EE|ER|EC)$|Pay$|Deduction|Earnings|Tax$|TaxableIncome|^Rate$|DailyRate|^BaseTax$|^Over$/.test(h)) col.setNumberFormat('#,##0.00');
    });
    if (name === 'Employees') ['PasswordHash', 'PasswordSalt'].forEach(function (h) { var i = have.indexOf(h); if (i >= 0) sh.hideColumns(i + 1); });
  });
  seedDefaults_();
  try { // emails go out from an outbox every minute so saving never waits on Gmail
    if (!ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'flushOutbox'; })) ScriptApp.newTrigger('flushOutbox').timeBased().everyMinutes(1).create();
    PropertiesService.getScriptProperties().setProperty('OUTBOX_ON', '1');
  } catch (x) { }
  var s1 = ss.getSheetByName('Sheet1');
  if (s1 && s1.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s1);
  MEMO = {}; FAST = false; dropAllTabs_();
  fillEmpNos_();
  datesToUS__(true);
  try { SpreadsheetApp.getUi().alert('HR tabs are ready. Next: add employees, then HR System → Set an employee’s password.'); } catch (x) {}
}

/** Leave the law grants on an event (not earned monthly). Counted in calendar or working days as the law says; adjust per case on Leave → Adjust. */
var LEGAL_LEAVE_ = {
  MAT: { Code: 'MAT', Name: 'Maternity Leave', Paid: 'Y', RequiresBalance: 'Y', AnnualGrant: 105, EligibleFrom: 'Hire', CarryoverMax: 0, ForSex: 'F', Counting: 'Calendar', NoticeDays: 30, Notes: 'RA 11210 (Expanded Maternity Leave). 105 calendar days for a live birth (add 15 for a solo parent; 60 for a miscarriage or emergency termination: adjust the balance). Paid through SSS plus the salary differential.' },
  PAT: { Code: 'PAT', Name: 'Paternity Leave', Paid: 'Y', RequiresBalance: 'Y', AnnualGrant: 7, EligibleFrom: 'Hire', CarryoverMax: 0, ForSex: 'M', Counting: 'Calendar', Notes: 'RA 8187. 7 calendar days per delivery of his legitimate spouse, first 4 deliveries.' },
  SPL: { Code: 'SPL', Name: 'Solo Parent Leave', Paid: 'Y', RequiresBalance: 'Y', AnnualGrant: 7, EligibleFrom: '6', CarryoverMax: 0, Counting: 'Working', Notes: 'RA 8972 as amended by RA 11861 (Expanded Solo Parents Welfare Act). 7 working days a year after 6 months of service. Needs a Solo Parent ID.' },
  SLBW: { Code: 'SLBW', Name: 'Special Leave Benefit for Women', Paid: 'Y', RequiresBalance: 'Y', AnnualGrant: 60, EligibleFrom: '6', CarryoverMax: 0, ForSex: 'F', Counting: 'Calendar', Notes: 'RA 9710 (Magna Carta of Women). Up to 2 months (60 calendar days) with full pay after surgery for a gynecological disorder. Needs 6 months of service in the last 12 months and a medical certificate. Private.' },
  VAWC: { Code: 'VAWC', Name: 'VAWC Leave', Paid: 'Y', RequiresBalance: 'Y', AnnualGrant: 10, EligibleFrom: 'Hire', CarryoverMax: 0, ForSex: 'F', Counting: 'Working', Notes: 'RA 9262. Up to 10 working days with full pay for a woman who is a victim of violence (or whose child is). Needs a barangay, police, prosecutor or court certification. Private: goes straight to HR.' }
};
function seedDefaults_() {
  MEMO = {}; FAST = false; dropAllTabs_();
  var have = {}; rows_('Settings').forEach(function (r) { have[r.Key] = 1; });
  // A leading + or = would make the Sheet read it as a formula (a phone number became #ERROR!): store it as text.
  append_('Settings', SETTINGS_DEFAULTS.filter(function (d) { return !have[d[0]]; }).map(function (d) { var v = String(d[1]); return { Key: d[0], Value: /^[+=]/.test(v) ? "'" + v : v, Notes: d[2] }; }));
  if (!rows_('LeaveTypes').length) append_('LeaveTypes', [
    { Code: 'VL', Name: 'Vacation Leave', Paid: 'Y', RequiresBalance: 'Y', AccrualPerMonth: 0.416667, EligibleFrom: 'Regularization', CarryoverMax: '', NoticeDays: 3, Notes: '5 days/yr, earned monthly (5 ÷ 12). Covers the 5-day Service Incentive Leave.' },
    { Code: 'SL', Name: 'Sick Leave', Paid: 'Y', RequiresBalance: 'Y', AccrualPerMonth: 0.416667, EligibleFrom: 'Regularization', CarryoverMax: '', Notes: '5 days/yr, earned monthly (5 ÷ 12).' },
    LEGAL_LEAVE_.SPL, LEGAL_LEAVE_.PAT, LEGAL_LEAVE_.MAT, LEGAL_LEAVE_.SLBW, LEGAL_LEAVE_.VAWC,
    BIRTHDAY_LEAVE,
    { Code: 'LWOP', Name: 'Leave Without Pay', Paid: 'N', RequiresBalance: 'N', EligibleFrom: 'Hire', Notes: 'Deducted in payroll.' }
  ]);
  else { var lt0 = {}; rows_('LeaveTypes').forEach(function (t) { lt0[t.Code] = t; });
    if (!lt0.BL) append_('LeaveTypes', [BIRTHDAY_LEAVE]);
    var add = Object.keys(LEGAL_LEAVE_).filter(function (k) { return !lt0[k]; }).map(function (k) { return LEGAL_LEAVE_[k]; }); if (add.length) { ensureCols_('LeaveTypes', ['Counting']); append_('LeaveTypes', add); }
    Object.keys(LEGAL_LEAVE_).forEach(function (k) { if (lt0[k] && !lt0[k].Counting) { ensureCols_('LeaveTypes', ['Counting']); update_('LeaveTypes', lt0[k], { Counting: LEGAL_LEAVE_[k].Counting }); } }); }
  rows_('Employees').forEach(function (e) { var r = { HR: 'HR Associate', Associate: 'HR Associate', Manager: 'HR Manager' }[e.PortalRole]; if (e.EmpID && r) update_('Employees', e, { PortalRole: r }); }); // the sheet spells out HR Associate and HR Manager
  rows_('LeaveTypes').forEach(function (t) { var f = { MAT: 'F', PAT: 'M' }[t.Code]; if (f && !t.ForSex) update_('LeaveTypes', t, { ForSex: f }); });
  // Reviews finalized before release existed were already visible: mark them released (new reviews always get Y or N).
  rows_('Evaluations').forEach(function (v) { if (v.EvalID && v.Released === '' && v.Status === 'Final') update_('Evaluations', v, { Released: 'Y', ReleasedAt: v.EvalDate || '' }); });
  rows_('Holidays').forEach(function (h) { if (isIso_(h.Date) && h.Observed === '') update_('Holidays', h, { Observed: 'Y' }); });
  if (!rows_('TaxTable').length) append_('TaxTable', [
    ['SemiMonthly', 0, 0, 0], ['SemiMonthly', 10417, 0, 0.15], ['SemiMonthly', 16667, 937.5, 0.20], ['SemiMonthly', 33333, 4270.70, 0.25],
    ['SemiMonthly', 83333, 16770.70, 0.30], ['SemiMonthly', 333333, 91770.70, 0.35],
    ['Monthly', 0, 0, 0], ['Monthly', 20833, 0, 0.15], ['Monthly', 33333, 1875, 0.20], ['Monthly', 66667, 8541.80, 0.25],
    ['Monthly', 166667, 33541.80, 0.30], ['Monthly', 666667, 183541.80, 0.35]
  ].map(function (r) { return { Frequency: r[0], Over: r[1], BaseTax: r[2], Rate: r[3] }; }));
  if (!rows_('Holidays').length) append_('Holidays', [
    ['2026-01-01', 'New Year’s Day', 'Regular'], ['2026-02-17', 'Chinese New Year', 'Special'], ['2026-03-20', 'Eid’l Fitr', 'Regular'],
    ['2026-04-02', 'Maundy Thursday', 'Regular'], ['2026-04-03', 'Good Friday', 'Regular'], ['2026-04-04', 'Black Saturday', 'Special'],
    ['2026-04-09', 'Araw ng Kagitingan', 'Regular'], ['2026-05-01', 'Labor Day', 'Regular'], ['2026-05-27', 'Eid’l Adha', 'Regular'],
    ['2026-06-12', 'Independence Day', 'Regular'], ['2026-08-21', 'Ninoy Aquino Day', 'Special'], ['2026-08-31', 'National Heroes Day', 'Regular'],
    ['2026-11-01', 'All Saints’ Day', 'Special'], ['2026-11-02', 'All Souls’ Day', 'Special'], ['2026-11-30', 'Bonifacio Day', 'Regular'],
    ['2026-12-08', 'Immaculate Conception', 'Special'], ['2026-12-24', 'Christmas Eve', 'Special'], ['2026-12-25', 'Christmas Day', 'Regular'],
    ['2026-12-30', 'Rizal Day', 'Regular'], ['2026-12-31', 'Last Day of the Year', 'Special'],
    ['2027-01-01', 'New Year’s Day', 'Regular'], ['2027-02-06', 'Chinese New Year', 'Special'], ['2027-03-25', 'Maundy Thursday', 'Regular'],
    ['2027-03-26', 'Good Friday', 'Regular'], ['2027-03-27', 'Black Saturday', 'Special'], ['2027-04-09', 'Araw ng Kagitingan', 'Regular'],
    ['2027-05-01', 'Labor Day', 'Regular'], ['2027-06-12', 'Independence Day', 'Regular'], ['2027-08-21', 'Ninoy Aquino Day', 'Special'],
    ['2027-08-30', 'National Heroes Day', 'Regular'], ['2027-11-01', 'All Saints’ Day', 'Special'], ['2027-11-02', 'All Souls’ Day', 'Special'],
    ['2027-11-30', 'Bonifacio Day', 'Regular'], ['2027-12-08', 'Immaculate Conception', 'Special'], ['2027-12-24', 'Christmas Eve', 'Special'],
    ['2027-12-25', 'Christmas Day', 'Regular'], ['2027-12-30', 'Rizal Day', 'Regular'], ['2027-12-31', 'Last Day of the Year', 'Special']
  ].map(function (r) { return { Date: r[0], Name: r[1], Type: r[2], Observed: 'Y' }; }));
  if (!rows_('TaxTable').some(function (r) { return r.Frequency === 'Annual'; })) append_('TaxTable', [
    ['Annual', 0, 0, 0], ['Annual', 250000, 0, 0.15], ['Annual', 400000, 22500, 0.20], ['Annual', 800000, 102500, 0.25], ['Annual', 2000000, 402500, 0.30], ['Annual', 8000000, 2202500, 0.35]
  ].map(function (r) { return { Frequency: r[0], Over: r[1], BaseTax: r[2], Rate: r[3] }; }));
  if (!rows_('ChecklistItems').length) append_('ChecklistItems', [
    ['Onboarding', 'Signed job offer and employment contract', 'HR', 0], ['Onboarding', 'Issue People Hub password', 'HR', 0],
    ['Onboarding', 'Fill in contact, emergency contact and government IDs in People Hub', 'Employee', 3], ['Onboarding', 'Upload a headshot in People Hub', 'Employee', 3],
    ['Onboarding', 'First-day orientation and introductions', 'Supervisor', 0], ['Onboarding', 'Assign store or work area and schedule', 'Supervisor', 1],
    ['Onboarding', 'NBI or police clearance on file', 'HR', 7], ['Onboarding', 'Pre-employment medical results on file', 'HR', 7], ['Onboarding', 'Company ID issued', 'HR', 7],
    ['Onboarding', 'Added to payroll and bank enrollment', 'Accounting', 7], ['Onboarding', 'SSS, PhilHealth and Pag-IBIG registration or update', 'HR', 30],
    ['Onboarding', 'Company orientation training assigned', 'HR', 1], ['Onboarding', '3rd month evaluation scheduled', 'Supervisor', 85],
    ['Offboarding', 'Resignation letter or notice on file', 'HR', -30], ['Offboarding', 'Turnover of tasks, files and store keys', 'Supervisor', -1],
    ['Offboarding', 'Return of company ID, uniform and equipment', 'HR', 0], ['Offboarding', 'Clearance of cash advances and loans', 'Accounting', 0],
    ['Offboarding', 'Exit interview', 'HR', 0], ['Offboarding', 'Certificate of employment issued', 'HR', 3],
    ['Offboarding', 'Final pay computed and released', 'Accounting', 30], ['Offboarding', 'BIR 2316 issued', 'HR', 30]
  ].map(function (r, i) { return { Type: r[0], Item: r[1], Owner: r[2], DueDays: r[3], AppliesTo: 'All', Order: i + 1 }; }));
  if (!rows_('RequiredDocs').length) append_('RequiredDocs', [
    ['Employment contract', 'All'], ['NBI clearance', 'All'], ['Barangay clearance', 'All'], ['Medical certificate', 'All'], ['Birth certificate (PSA)', 'All'], ['Resume', 'All'],
    ['Health card', 'Merchandiser, Roving Merchandiser']
  ].map(function (r) { return { DocType: r[0], AppliesTo: r[1], Notes: 'Starter list. Edit to match your 201 file requirements.' }; }));
  if (!rows_('EvalCriteria').some(function (c) { return /new hire probation/i.test(String(c.Types || '')); })) append_('EvalCriteria', [
    ['PB-JOB', 'Job Knowledge', 'Knows and understands the nature of his job and its relation to other jobs; displays technical proficiency and mastery of work.', 'I. Performance factors'],
    ['PB-PROD', 'Productivity', 'Completes large amount of work; makes an outstanding contribution to the team’s productivity levels.', 'I. Performance factors'],
    ['PB-QUAL', 'Quality of Work', 'Thorough and neat in his work and produces accurate, reliable and rarely commits errors.', 'I. Performance factors'],
    ['PB-TIME', 'Timeliness', 'Submits report or completes tasks within a given period of time.', 'I. Performance factors'],
    ['PB-THINK', 'Critical Thinking and Problem Solving Skills', 'Displays the ability to identify problems early on and is proactive in finding effective and creative solutions.', 'II. Character traits and company values'],
    ['PB-ATT', 'Work Attitude', 'Shows enthusiasm and energy towards duties assigned; flexible and adjust immediately to change conditions; willing to exert extra effort to meet the demands of the job.', 'II. Character traits and company values'],
    ['PB-DEP', 'Dependability', 'Has exceptional sense of responsibility; reliable in starting and seeing a job to its completion.', 'II. Character traits and company values'],
    ['PB-HON', 'Honesty & Adherence to Office Rules & Regulation', 'Respects and abides by company policies and regulations; discloses possible conflicts of interests; admits own mistakes and reports irregularities committed by others in order to protect the interests of the company.', 'II. Character traits and company values'],
    ['PB-TEAM', 'Team Work & Interpersonal Relations', 'Cooperative and willing to work in harmony for and with others; encourages open communication among peers and superiors; gives and accepts criticisms.', 'II. Character traits and company values'],
    ['PB-COND', 'Conduct, Attendance & Punctuality', 'Develops goodwill and gains respect from colleagues, practices professionalism in all undertaking; regular in attendance and comes to work on time.', 'II. Character traits and company values']
  ].map(function (r) { return { Code: r[0], Criterion: r[1], Description: r[2], Weight: 1, Section: r[3], Types: 'New Hire Probation' }; }));
  if (!rows_('EvalCriteria').some(function (c) { return !String(c.Types || '').trim(); })) append_('EvalCriteria', [
    ['JOB', 'Job Knowledge', 'Knows the products, processes and tools the role needs.', 1],
    ['QUAL', 'Quality of Work', 'Accurate, complete, to standard the first time.', 1.5],
    ['PROD', 'Productivity', 'Gets the expected volume done on time.', 1.5],
    ['ATT', 'Attendance & Punctuality', 'Reports on time, follows schedule, files leave properly.', 1],
    ['TEAM', 'Teamwork & Communication', 'Works well with co-workers, store partners and supervisors.', 1],
    ['INIT', 'Initiative & Ownership', 'Spots problems and acts without being told.', 1],
    ['CONDUCT', 'Conduct & Compliance', 'Follows company policy, safety and display standards.', 1]
  ].map(function (r) { return { Code: r[0], Criterion: r[1], Description: r[2], Weight: r[3] }; }));
  if (!rows_('Courses').length) append_('Courses', [
    ['ORIENT', 'Company Orientation', 'Onboarding', 'HR', 4, 7, 'All'],
    ['DPA', 'Data Privacy Act Basics', 'Compliance', 'HR', 2, 30, 'All'],
    ['PRODKNOW', 'Product Knowledge: Core Range', 'Product', 'Sales', 6, 30, 'Sales,Merchandising'],
    ['DISPLAY', 'Display & Planogram Standards', 'Skills', 'Sales', 4, 14, 'Merchandising'],
    ['SAFETY', 'Warehouse Safety & Handling', 'Safety', 'Warehouse Lead', 4, 14, 'Warehouse'],
    ['INVCOUNT', 'Cycle Count & Stock Accuracy', 'Skills', 'Inventory Lead', 3, 30, 'Inventory,Warehouse']
  ].map(function (r) { return { CourseID: r[0], Title: r[1], Category: r[2], Provider: r[3], DurationHours: r[4], DefaultDueDays: r[5], RequiredFor: r[6] }; }));
  MEMO = {}; FAST = false; dropAllTabs_();
}

/** Clears the 15-minute lockout after five wrong passwords, for everyone. Passwords don't change. */
function menuUnlockLogins() {
  MEMO = {}; FAST = false;
  var keys = people_().map(function (p) { return 'F:' + String(p.EmpID).toUpperCase(); });
  CacheService.getScriptCache().removeAll(keys);
  try { SpreadsheetApp.getUi().alert('Logins unlocked. Anyone locked out can try again now.'); } catch (x) { }
}
function menuSetPassword() { try { return menuSetPassword__.apply(this, arguments); } finally { bumpAll_(); } }
function menuSetPassword__() {
  var ui = SpreadsheetApp.getUi();
  var a = ui.prompt('Set password', 'Username (as in the EmpID column):', ui.ButtonSet.OK_CANCEL);
  if (a.getSelectedButton() !== ui.Button.OK) return;
  MEMO = {}; FAST = false; dropAllTabs_();
  var e = emp_(a.getResponseText());
  var b = ui.prompt('Set password for ' + name_(e), 'Temporary password: 8+ characters with a letter and a number. They’ll choose their own on first login.', ui.ButtonSet.OK_CANCEL);
  if (b.getSelectedButton() !== ui.Button.OK) return;
  var pw = b.getResponseText();
  var admin = role_(e) === 'Admin';
  validPassword_(pw, e.EmpID, role_(e));
  setPassword_(e, pw, !admin);
  CacheService.getScriptCache().remove('F:' + e.EmpID.toUpperCase());
  ui.alert('Password set for ' + name_(e) + '.' + (admin ? '' : ' They’ll be asked to change it when they first log in.'));
}

// ===========================================================================
// DAILY BACKUP: a full copy of this Sheet every night, last 30 days kept
// ===========================================================================

/* ---------- Pay rules: the payroll Settings and the withholding tax table, edited in the hub by the HR Manager or an Admin ---------- */
// [key, min, max] — values are stored as plain numbers (5% = 0.05).
var PAY_RULE_KEYS = [['SSS_EE_Rate', 0, 1], ['SSS_ER_Rate', 0, 1], ['SSS_MSC_Min', 0, 1e6], ['SSS_MSC_Max', 0, 1e6], ['SSS_MSC_Step', 1, 1e5], ['SSS_EC_Low', 0, 1e4], ['SSS_EC_High', 0, 1e4], ['SSS_EC_Threshold', 0, 1e6],
  ['PhilHealth_Rate', 0, 1], ['PhilHealth_Floor', 0, 1e6], ['PhilHealth_Ceiling', 0, 1e7],
  ['PagIBIG_EE_Rate', 0, 1], ['PagIBIG_EE_LowRate', 0, 1], ['PagIBIG_LowThreshold', 0, 1e6], ['PagIBIG_ER_Rate', 0, 1], ['PagIBIG_MaxFundSalary', 0, 1e6],
  ['OTMultiplier', 1, 5], ['RegularHolidayPremium', 0, 5], ['SpecialHolidayPremium', 0, 5], ['RestDayPremium', 0, 5], ['HoursPerDay', 1, 24], ['DaysPerYear', 200, 366], ['ThirteenthMonthExempt', 0, 1e7]];
function payRules_(req, user) {
  var vals = {};
  PAY_RULE_KEYS.forEach(function (k) { vals[k[0]] = SN_(k[0]); });
  vals.ContributionTiming = S_('ContributionTiming') === 'SecondCutoff' ? 'SecondCutoff' : 'Split';
  var log = rows_('ChangeLog').filter(function (c) { return /^Pay rule|^Tax table/.test(String(c.Field)); }).slice(-1)[0];
  return { values: vals, tax: rows_('TaxTable').map(function (r) { return { Frequency: r.Frequency, Over: num_(r.Over, 0), BaseTax: num_(r.BaseTax, 0), Rate: num_(r.Rate, 0) }; }),
    last: log ? { at: String(log.ChangedAt), by: (function () { var e = people_().filter(function (p) { return p.EmpID === log.ChangedBy; })[0]; return e ? name_(e) : log.ChangedBy; })() } : null };
}
function savePayRules_(req, user) {
  var v = req.values || {}, changed = [];
  PAY_RULE_KEYS.forEach(function (k) {
    if (!(k[0] in v)) return;
    var n = Number(v[k[0]]);
    if (v[k[0]] === '' || !isFinite(n)) fail_('Enter a number for ' + k[0] + '.');
    if (n < k[1] || n > k[2]) fail_(k[0] + ' must be between ' + k[1] + ' and ' + k[2] + '.');
    n = Math.round(n * 1e6) / 1e6;
    var old = SN_(k[0]);
    if (old !== n) { setSetting_(k[0], n); changed.push([k[0], old, n]); }
  });
  if ('ContributionTiming' in v) {
    var t = v.ContributionTiming === 'SecondCutoff' ? 'SecondCutoff' : 'Split', ot = S_('ContributionTiming');
    if (t !== ot) { setSetting_('ContributionTiming', t); changed.push(['ContributionTiming', ot, t]); }
  }
  if (+v.SSS_MSC_Min > +v.SSS_MSC_Max || +v.PhilHealth_Floor > +v.PhilHealth_Ceiling) fail_('A lowest amount is above its highest amount. Check SSS salary credits and the PhilHealth floor and ceiling.');
  if (changed.length) append_('ChangeLog', changed.map(function (c) { return { ChangedAt: now_(), EmpID: '', Field: 'Pay rule ' + c[0], OldValue: c[1], NewValue: c[2], ChangedBy: user.empId }; }));
  return { changed: changed.length };
}
function saveTaxTable_(req, user) {
  var f = req.frequency;
  if (['SemiMonthly', 'Monthly', 'Annual'].indexOf(f) < 0) fail_('Pick a pay frequency.');
  var rows = (req.rows || []).map(function (r) { return { Frequency: f, Over: Number(r.Over), BaseTax: Number(r.BaseTax), Rate: Number(r.Rate) }; });
  if (!rows.length) fail_('A tax table needs at least one bracket.');
  rows.forEach(function (r) {
    if (![r.Over, r.BaseTax, r.Rate].every(isFinite) || r.Over < 0 || r.BaseTax < 0) fail_('Every bracket needs a starting amount, base tax and rate.');
    if (r.Rate < 0 || r.Rate > 1) fail_('Tax rates go from 0% to 100%.');
  });
  rows.sort(function (a, b) { return a.Over - b.Over; });
  if (rows[0].Over !== 0) fail_('The first bracket has to start at ₱0.');
  for (var i = 1; i < rows.length; i++) if (rows[i].Over === rows[i - 1].Over) fail_('Two brackets start at the same amount.');
  var before = rows_('TaxTable').filter(function (r) { return r.Frequency === f; }).length;
  rewrite_('TaxTable', function (r) { return r.Frequency !== f; }, rows);
  append_('ChangeLog', [{ ChangedAt: now_(), EmpID: '', Field: 'Tax table ' + f, OldValue: before + ' brackets', NewValue: rows.length + ' brackets', ChangedBy: user.empId }]);
  return { saved: rows.length };
}

function setSetting_(k, v) {
  var r = rows_('Settings').filter(function (x) { return x.Key === k; })[0];
  if (r) update_('Settings', r, { Value: v }); else append_('Settings', [{ Key: k, Value: v, Notes: '' }]);
}

function backupFolder_(file) {
  var id = S_('BackupFolderId');
  if (id) { try { return DriveApp.getFolderById(id); } catch (x) {} }
  var parents = file.getParents(), parent = parents.hasNext() ? parents.next() : DriveApp.getRootFolder();
  var f = parent.createFolder(file.getName() + ' backups');
  setSetting_('BackupFolderId', f.getId());
  return f;
}

/* ---------- Daily backup: everything the hub keeps, every night, 30 days back ----------
   1. A full copy of this Sheet: every tab (people, pay, leave, cases, evaluations, photos, attendance archives, settings, activity).
   2. A "Backup info" tab inside that copy with what lives outside the tabs (sign-in records, emails still waiting to send,
      sync marks) and each tab's row count, checked against the live Sheet so a bad copy is caught the same night.
   3. A mirror of every Drive file the hub keeps or links to (employee folders, medical certificates, case files, anything
      linked from a cell). New and changed files are copied each night. A copy that was replaced, or whose original was
      deleted, stays 30 more days. Big first runs carry on by themselves a minute later until done. */
var BK_DAYS = 30, BK_MARK = ' — backup ', BK_BUDGET = 270000;

function dailyBackup() { return backupRun_(BK_BUDGET); }
function backupRun_(budget, label) {
  var t0 = Date.now(); MEMO = {}; FAST = false; dropAllTabs_();
  var ss = ss_(), file = DriveApp.getFileById(ss.getId()), folder = backupFolder_(file), problems = [];
  var stamp = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HHmm');
  var copy = file.makeCopy(file.getName() + BK_MARK + stamp + (label ? ' (' + label + ')' : ''), folder), tabs = 0;
  try { tabs = backupInfo_(ss, copy, problems); } catch (x) { problems.push('Couldn’t check the copy: ' + x.message); }
  var removed = 0, it = folder.getFiles(), cutoff = new Date(Date.now() - BK_DAYS * 864e5);
  while (it.hasNext()) { var f = it.next(); if (!f.isTrashed() && f.getName().indexOf(BK_MARK) >= 0 && f.getDateCreated() < cutoff) { f.setTrashed(true); removed++; } }
  var fl = null; try { fl = mirrorFiles_(t0 + budget); } catch (x) { problems.push('Files: ' + x.message); }
  MEMO = {}; FAST = false; dropAllTabs_();
  setSetting_('LastBackup', stamp + ' · ' + tabs + ' tabs checked' + (removed ? ' · removed ' + removed + ' older than ' + BK_DAYS + ' days' : ''));
  if (fl) setSetting_('LastFileBackup', stamp + ' · ' + fl.kept + ' files kept, ' + fl.copied + ' copied' + (fl.left ? ', ' + fl.left + ' still to copy (continues automatically)' : ''));
  if (fl && fl.failed.length) problems.push(fl.failed.length + ' file' + (fl.failed.length > 1 ? 's' : '') + ' couldn’t be copied: ' + fl.failed.slice(0, 5).join(', '));
  setSetting_('BackupProblem', problems.join(' · '));
  bumpAll_();
  return { stamp: stamp, problems: problems, files: fl };
}

/** Writes the "Backup info" tab into the copy and checks every tab against the live Sheet. Returns how many tabs matched. */
function backupInfo_(ss, copyFile, problems) {
  var c = SpreadsheetApp.openById(copyFile.getId()), rows = [['What', 'Value'], ['Backed up', now_()], ['Copied from', ss.getUrl()]], ok = 0;
  ss.getSheets().forEach(function (sh) {
    var n = sh.getName(), cs = c.getSheetByName(n), lr = sh.getLastRow(), lc = sh.getLastColumn();
    var same = !!cs && cs.getLastRow() === lr && cs.getLastColumn() === lc;
    if (same) ok++; else problems.push('Tab “' + n + '” didn’t copy completely');
    rows.push(['Tab ' + n, Math.max(0, lr - 1) + ' rows × ' + lc + ' columns' + (same ? '' : ' · DIDN’T MATCH THE LIVE SHEET')]);
  });
  var props = PropertiesService.getScriptProperties().getProperties();
  Object.keys(props).sort().forEach(function (k) { if (k.indexOf('V:') !== 0) rows.push(['Property ' + k, String(props[k]).slice(0, 45000)]); });
  var info = c.getSheetByName('Backup info') || c.insertSheet('Backup info', 0);
  info.clear(); info.getRange(1, 1, rows.length, 2).setNumberFormat('@').setValues(rows); info.setFrozenRows(1);
  return ok;
}

/** Every Drive file the hub keeps or links to: { id: { file, path } }. Never the backups themselves or this Sheet. */
function backupSources_() {
  var out = {}, seen = {}, bk = S_('BackupFolderId'), me = ss_().getId();
  // dirs: the folder names from the top folder down, so the mirror is laid out like the real folders.
  var addFile = function (f, dirs) { var id = f.getId(); if (id !== me && !out[id]) out[id] = { file: f, dirs: dirs, path: dirs.concat(f.getName()).join(' › ') }; };
  var walk = function (folder, dirs, depth) {
    var fid = folder.getId(); if (seen[fid] || fid === bk || depth > 8) return; seen[fid] = 1;
    var it = folder.getFiles(); while (it.hasNext()) { var f = it.next(); if (!f.isTrashed() && f.getName().indexOf(BK_MARK) < 0) addFile(f, dirs); }
    var sub = folder.getFolders(); while (sub.hasNext()) { var s = sub.next(); walk(s, dirs.concat(s.getName()), depth + 1); }
  };
  var tryFolder = function (id, dirs) { if (!id) return; try { var fo = DriveApp.getFolderById(id); if (!fo.isTrashed()) walk(fo, dirs || [fo.getName()], 0); } catch (x) { } };
  tryFolder(folderId_(S_('DriveRootFolderId')) || S_('DriveRootFolderId'));
  tryFolder(S_('MedCertFolderId'));
  tryFolder(S_('MemoFolderId'));
  // Anything linked from a cell: employee folders kept elsewhere, uploads, case files, notices.
  var re = /https?:\/\/(?:drive|docs)\.google\.com\/[^\s"'<>]*/g;
  ss_().getSheets().forEach(function (sh) {
    if (sh.getName() === 'Photos' || sh.getLastRow() < 2) return;
    sh.getDataRange().getValues().forEach(function (r) { r.forEach(function (v) {
      if (typeof v !== 'string' || v.indexOf('google.com') < 0) return;
      (v.match(re) || []).forEach(function (u) {
        var id = folderId_(u); if (!id || id === me) return;
        if (/\/folders\//.test(u)) return tryFolder(id, null);
        if (out[id]) return;
        try { var f = DriveApp.getFileById(id); if (!f.isTrashed()) addFile(f, ['Linked from the Sheet', sh.getName()]); } catch (x) { }
      });
    }); });
  });
  return out;
}

/** Brings the Files mirror up to date. Each copy's description holds {o: original id, m: original's last change, r: when it stopped being current}. */
function mirrorFiles_(deadline) {
  var mirror = subFolder_(backupFolder_(DriveApp.getFileById(ss_().getId())), 'Files'), src = backupSources_(), have = {}, now = Date.now(), dirs = {};
  var scan = function (fo, depth) {
    var it = fo.getFiles();
    while (it.hasNext()) { var f = it.next(), d = {}; if (f.isTrashed()) continue; try { d = JSON.parse(f.getDescription() || '{}'); } catch (x) { } if (!d.o) continue; (have[d.o] = have[d.o] || []).push({ f: f, d: d }); }
    if (depth < 10) { var sub = fo.getFolders(); while (sub.hasNext()) { var s = sub.next(); if (!s.isTrashed()) scan(s, depth + 1); } }
  };
  scan(mirror, 0);
  var dirOf = function (segs) { var key = segs.join('\u0001'); if (!dirs[key]) dirs[key] = segs.reduce(function (fo, n) { return subFolder_(fo, String(n).slice(0, 200)); }, mirror); return dirs[key]; };
  var copied = 0, failed = [], left = 0;
  Object.keys(src).forEach(function (id) {
    var s = src[id], m = 0; try { m = s.file.getLastUpdated().getTime(); } catch (x) { }
    var list = have[id] || [], cur = list.filter(function (x) { return x.d.m === m; })[0];
    if (cur) { if (cur.d.r) { delete cur.d.r; cur.f.setDescription(JSON.stringify(cur.d)); } }
    else if (Date.now() > deadline) { left++; return; }
    else {
      try { var c = s.file.makeCopy(s.file.getName(), dirOf(s.dirs)), d = { o: id, m: m, p: s.path }; c.setDescription(JSON.stringify(d)); cur = { f: c, d: d }; list.push(cur); have[id] = list; copied++; }
      catch (x) { failed.push(s.path); return; }
    }
    list.forEach(function (x) { if (x !== cur && !x.d.r) { x.d.r = now; x.f.setDescription(JSON.stringify(x.d)); } }); // replaced: keep 30 more days
  });
  var kept = 0, cutoff = now - BK_DAYS * 864e5;
  Object.keys(have).forEach(function (id) { have[id].forEach(function (x) {
    if (!src[id] && !x.d.r) { x.d.r = now; x.f.setDescription(JSON.stringify(x.d)); } // original deleted: keep 30 more days
    if (x.d.r && x.d.r < cutoff) x.f.setTrashed(true); else kept++;
  }); });
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'continueFileBackup') ScriptApp.deleteTrigger(t); });
  if (left) ScriptApp.newTrigger('continueFileBackup').timeBased().after(60 * 1000).create();
  return { kept: kept, copied: copied, failed: failed, left: left };
}
function continueFileBackup() {
  var stamp = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HHmm'), fl;
  try { fl = mirrorFiles_(Date.now() + BK_BUDGET); } catch (x) { setSetting_('BackupProblem', 'Files: ' + x.message); return; }
  setSetting_('LastFileBackup', stamp + ' · ' + fl.kept + ' files kept, ' + fl.copied + ' copied' + (fl.left ? ', ' + fl.left + ' still to copy (continues automatically)' : ''));
  if (fl.failed.length) setSetting_('BackupProblem', fl.failed.length + ' file' + (fl.failed.length > 1 ? 's' : '') + ' couldn’t be copied: ' + fl.failed.slice(0, 5).join(', '));
}

function backupOnTrigger_() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'dailyBackup') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('dailyBackup').timeBased().everyDays(1).atHour(2).inTimezone(TZ).create();
}
function turnOnDailyBackup() {
  backupOnTrigger_(); dailyBackup();
  SpreadsheetApp.getUi().alert('Daily backup is on. Every night around 2 AM a full copy of this Sheet, plus every file the hub keeps in Drive, goes to the “' +
    ss_().getName() + ' backups” folder next to it. ' + BK_DAYS + ' days are kept. The first backup was just made.');
}

/* System Health → Backups card (Admins). */
function backupStatus_(req, user) {
  serverOnly_();
  var on = false; try { on = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'dailyBackup'; }); } catch (x) { }
  var id = S_('BackupFolderId'), copies = 0, url = '';
  if (id) try { var fo = DriveApp.getFolderById(id); url = fo.getUrl(); var it = fo.getFiles(); while (it.hasNext()) { var bf = it.next(); if (!bf.isTrashed() && bf.getName().indexOf(BK_MARK) >= 0) copies++; } } catch (x) { }
  return { on: on, last: String(S_('LastBackup') || ''), files: String(S_('LastFileBackup') || ''), problem: String(S_('BackupProblem') || ''), copies: copies, days: BK_DAYS, folderUrl: url };
}
function backupNow_(req, user) {
  serverOnly_();
  if (req.turnOn) backupOnTrigger_();
  var r = backupRun_(150000, req.turnOn ? '' : 'by ' + name_(emp_(user.empId)));
  return backupStatus_(req, user);
}

/* Sheet menu: put one tab back the way it was on a backup's date. The Sheet as it is now is backed up first. */
function restoreTabFromBackup() {
  var ui = SpreadsheetApp.getUi(), folder = backupFolder_(DriveApp.getFileById(ss_().getId())), list = [], it = folder.getFiles();
  while (it.hasNext()) { var f = it.next(); if (!f.isTrashed() && f.getName().indexOf(BK_MARK) >= 0 && f.getMimeType() === MimeType.GOOGLE_SHEETS) list.push(f); }
  if (!list.length) return ui.alert('There are no backups yet.');
  list.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); }); list = list.slice(0, 40);
  var a = ui.prompt('Restore a tab from a backup', 'Which backup? Type its number.\n\n' + list.map(function (f, i) { return (i + 1) + '.  ' + f.getName().split(BK_MARK)[1]; }).join('\n'), ui.ButtonSet.OK_CANCEL);
  if (a.getSelectedButton() !== ui.Button.OK) return;
  var pick = list[+a.getResponseText().trim() - 1]; if (!pick) return ui.alert('That number isn’t on the list.');
  var b = ui.prompt('Which tab?', 'Type the tab’s name exactly as it appears at the bottom of the Sheet (for example LeaveRequests).', ui.ButtonSet.OK_CANCEL);
  if (b.getSelectedButton() !== ui.Button.OK) return;
  var name = b.getResponseText().trim(), live = ss_().getSheetByName(name), from = SpreadsheetApp.openById(pick.getId()).getSheetByName(name);
  if (!live || !from) return ui.alert('“' + name + '” isn’t in ' + (live ? 'that backup' : 'this Sheet') + '.');
  if (ui.alert('Replace “' + name + '”?', 'Everything in “' + name + '” becomes what it was in the backup from ' + pick.getName().split(BK_MARK)[1] +
    '. The whole Sheet is backed up first, so this can be undone the same way.', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  backupRun_(60000, 'before restoring ' + name);
  var rg = from.getDataRange(), vals = rg.getValues(), fmts = rg.getNumberFormats();
  live.clearContents();
  if (live.getMaxRows() < vals.length) live.insertRowsAfter(live.getMaxRows(), vals.length - live.getMaxRows());
  if (live.getMaxColumns() < vals[0].length) live.insertColumnsAfter(live.getMaxColumns(), vals[0].length - live.getMaxColumns());
  live.getRange(1, 1, vals.length, vals[0].length).setNumberFormats(fmts).setValues(vals);
  MEMO = {}; FAST = false; dropAllTabs_(); bumpAll_();
  ui.alert('“' + name + '” is back to ' + pick.getName().split(BK_MARK)[1] + ' (' + Math.max(0, vals.length - 1) + ' rows). Everyone’s portal picks it up on their next refresh.');
}

/* ---------- One Drive folder per employee, made automatically ----------
   The root is DriveRootFolderId, or a "People Hub – Employee files" folder next to the Sheet (made on first use). */
function rootFolder_() {
  var id = folderId_(S_('DriveRootFolderId')) || S_('DriveRootFolderId');
  if (id) try { return DriveApp.getFolderById(id); } catch (x) { }
  var parent; try { var ps = DriveApp.getFileById(SpreadsheetApp.getActive().getId()).getParents(); parent = ps.hasNext() ? ps.next() : null; } catch (x) { }
  var f = (parent || DriveApp.getRootFolder()).createFolder('People Hub – Employee files');
  setSetting_('DriveRootFolderId', f.getId());
  return f;
}
function subFolder_(f, name) { var it = f.getFoldersByName(name); return it.hasNext() ? it.next() : f.createFolder(name); }
function empFolder_(e) {
  var id = folderId_(e.DriveFolderURL);
  if (id) try { return DriveApp.getFolderById(id); } catch (x) { }
  var root = rootFolder_(), name = e.EmpID + ' — ' + (e.LastName || '') + ', ' + (e.FirstName || '');
  var f = subFolder_(root, name);
  String(S_('DocSubfolders') || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean).concat(['Records']).forEach(function (s) { subFolder_(f, s); });
  if (!e._agency) update_('Employees', e, { DriveFolderURL: f.getUrl() });
  return f;
}
/** Saves a scan into the employee's folder (Contracts or Records) and returns its link for the record. */
/* Case files go into the person's Drive folder: HR's evidence into _HR Only (never shown to them), the signed notice or decision into Memos (they can open it under Documents). */
function uploadCaseFile_(req, user) {
  var e = emp_(req.empId), data = String(req.data || ''), mime = String(req.mime || '');
  if (!data) fail_('Pick a file to upload.');
  if (!/^image\/|^application\/pdf$/.test(mime)) fail_('Upload a PDF or a photo.');
  if (data.length > 14 * 1024 * 1024) fail_('That file is over 10 MB. Try a smaller scan.');
  var shared = req.kind === 'notice', ext = /pdf/.test(mime) ? '.pdf' : /png/.test(mime) ? '.png' : '.jpg';
  var folder = subFolder_(empFolder_(e), shared ? 'Memos' : '_HR Only');
  var file = folder.createFile(Utilities.newBlob(Utilities.base64Decode(data), mime, e.EmpID + ' ' + String(req.caseId || 'Case') + ' ' + (shared ? 'signed notice' : 'HR file') + ' ' + today_() + ext));
  return { url: file.getUrl(), name: file.getName() };
}
function uploadRecordFile_(req, user) {
  var e = emp_(req.empId), data = String(req.data || ''), mime = String(req.mime || '');
  if (!data) fail_('Pick a file to upload.');
  if (!/^image\/|^application\/pdf$/.test(mime)) fail_('Upload a PDF or a photo.');
  if (data.length > 14 * 1024 * 1024) fail_('That file is over 10 MB. Try a smaller scan.');
  var type = String(req.docType || 'Record').replace(/[\\/:*?"<>|]/g, '-');
  var ext = /pdf/.test(mime) ? '.pdf' : /png/.test(mime) ? '.png' : '.jpg';
  var folder = subFolder_(empFolder_(e), /contract/i.test(type) ? 'Contracts' : 'Records');
  var file = folder.createFile(Utilities.newBlob(Utilities.base64Decode(data), mime, e.EmpID + ' ' + type + ' ' + today_() + ext));
  return { url: file.getUrl(), name: file.getName() };
}

function createDriveFolders() { try { return createDriveFolders__.apply(this, arguments); } finally { bumpAll_(); } }
function createDriveFolders__() {
  MEMO = {}; FAST = false; dropAllTabs_();
  var made = 0;
  people_().forEach(function (e) {
    if (e.DriveFolderURL || !e.EmpID || e._agency) return;
    empFolder_(e); made++;
  });
  SpreadsheetApp.getUi().alert(made + ' folder(s) created.');
}

