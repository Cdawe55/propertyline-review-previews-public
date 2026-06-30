import * as pdfjsLib from "../vendor/pdfjs/pdf.min.mjs";

const API_BASE = window.PAYLINE_CONFIG?.apiBase || "http://127.0.0.1:8000/api";
const SIDEBAR_COLLAPSED_KEY = "assetline_sidebar_collapsed";
const PAYLINE_PILOT_STORAGE_KEY = "payline_pilot_state_v1";
const BRAND_SYMBOL_SRC = "./assets/brand/property-line-symbol.png";
pdfjsLib.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker.min.mjs";

let selectedLeaseFile = null;
let selectedLeaseBytes = null;
let selectedAmendmentFile = null;
let selectedAmendmentBytes = null;
let loadedPdfDocument = null;
let loadedAmendmentPdfDocument = null;
let lastRenderedPdfKey = "";
let lastRenderedAmendmentPdfKey = "";

const helpText = {
  leaseType: {
    label: "Asset Category",
    definition: "The fixed asset class that drives capitalization treatment, useful life, convention, depreciation method, and GL mapping.",
    decide: "Use the invoice, purchase order, capitalization memo, project support, and reviewer policy for asset class, threshold, and repairs-vs-capital treatment.",
    mistake: "Do not let the document label drive the accounting treatment by itself. The asset description, cost basis, policy, and reviewer conclusion drive the workflow.",
  },
  leaseCommencement: {
    label: "Invoice Date",
    definition: "The invoice or support date used for capitalization review and audit traceability.",
    decide: "Look for invoice date, purchase date, closing date, project draw date, or capitalization memo date.",
    mistake: "Do not default to the upload date when source support is missing.",
  },
  rentCommencement: {
    label: "In-Service Date",
    definition: "Date the asset is placed in service and depreciation can begin.",
    decide: "Look for placed-in-service language, installation completion, project closeout, delivery acceptance, or reviewer support.",
    mistake: "Do not start depreciation before the in-service date is supported.",
  },
  expiration: {
    label: "Useful Life End",
    definition: "Expected end of depreciable life based on the approved useful-life policy.",
    decide: "Use the selected asset category, useful life, method, and convention from the policy snapshot.",
    mistake: "Do not override useful life without reviewer rationale and approval support.",
  },
  baseRent: {
    label: "Depreciation Schedule",
    definition: "Monthly depreciation, accumulated depreciation, NBV, and remaining useful life by asset.",
    decide: "Use approved cost basis, in-service date, useful life, method, and convention.",
    mistake: "Do not mix unsupported estimates into the governed depreciation schedule.",
  },
  rsf: {
    label: "Gross Cost",
    definition: "Approved cost basis used for the fixed asset register and depreciation schedule.",
    decide: "Use invoice line items plus directly attributable tax, freight, shipping, installation, and labor when supported.",
    mistake: "Do not include repair/maintenance costs without reviewer conclusion.",
  },
};

const reviewStatuses = ["AI Extracted", "User Edited", "Reviewed", "Needs Support"];
const reviewFieldLabels = {
  tenant: "Asset Description",
  property: "Property / Entity",
  suite: "Vendor",
  type: "Asset Category",
  rsf: "Gross Cost",
  leaseCommencement: "Invoice Date",
  rentCommencement: "In-Service Date",
  expiration: "Useful Life End",
  rentEscalation: "Useful Life / Method / Convention",
  freeRent: "Capitalization Recommendation",
  camTerms: "Tax / Freight / Installation / Allocation",
};
const requiredReviewKeys = ["tenant", "property", "type", "rsf", "leaseCommencement", "rentCommencement", "expiration"];
const evidenceFieldMap = {
  tenant: ["asset", "description", "item"],
  property: ["property"],
  suite: ["vendor", "supplier", "contractor"],
  type: ["asset category", "fixed asset", "capital", "expense"],
  rsf: ["gross cost", "invoice total", "cost basis", "amount"],
  camTerms: ["allocation", "policy", "shipping", "freight", "installation", "tax"],
  leaseCommencement: ["invoice date", "purchase date", "closing date"],
  rentCommencement: ["in-service", "placed in service", "installation complete"],
  expiration: ["useful life", "depreciable life"],
  rentEscalation: ["useful life", "straight-line", "method", "convention"],
  freeRent: ["cip", "held for sale", "not placed in service"],
  baseRentSchedule: ["depreciation", "accumulated depreciation", "nbv"],
};

const defaultFieldReviews = () => Object.fromEntries(
  Object.keys(reviewFieldLabels).map((key) => [key, { status: "AI Extracted", comment: "" }]),
);

function fieldLabelFromKey(key) {
  return reviewFieldLabels[key] || String(key || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

const users = {
  "Sarah Smith": { role: "Reviewer", title: "Property Accountant" },
  "Mike Johnson": { role: "Approver", title: "Controller" },
  "Chris Lee": { role: "Reviewer", title: "Property Manager" },
};

const paylineDemoAccounts = {
  "sarah.smith@example.com": { full_name: "Sarah Smith", role: "Reviewer", title: "Property Accountant" },
  "mike.johnson@example.com": { full_name: "Mike Johnson", role: "Approver", title: "Controller" },
  "alex.admin@example.com": { full_name: "Alex Morgan", role: "Admin", title: "AP Admin" },
};

const propertyProfiles = {
  "Greenwood Plaza": { totalRsf: 185000, manager: "Chris Lee", market: "Suburban retail", type: "Commercial retail", ownership: "Single-asset LLC" },
  "Lakeside Center": { totalRsf: 142000, manager: "Chris Lee", market: "Medical office", type: "Commercial office", ownership: "Health office JV" },
  "Riverview Commons": { totalRsf: 210000, manager: "Sarah Smith", market: "Mixed-use retail", type: "Mixed-use", ownership: "Joint venture" },
  "Cedar Park Apartments": { totalRsf: 318000, manager: "Sarah Smith", market: "Multifamily", type: "Multifamily", ownership: "Fund III multifamily" },
  "Harbor Suites Hotel": { totalRsf: 98000, manager: "Mike Johnson", market: "Hospitality", type: "Hospitality", ownership: "Hotel operating venture" },
};

const paylineProperties = [
  { id: "P-100", name: "Greenwood Plaza", entity: "Greenwood Retail Owner LLC", manager: "Chris Lee", type: "Commercial retail", ownership: "Single-asset LLC" },
  { id: "P-200", name: "Lakeside Center", entity: "Lakeside MOB Holdings LLC", manager: "Sarah Smith", type: "Commercial office", ownership: "Health office JV" },
  { id: "P-300", name: "Riverview Commons", entity: "Riverview Mixed Use JV", manager: "Mike Johnson", type: "Mixed-use", ownership: "Joint venture" },
  { id: "P-400", name: "Cedar Park Apartments", entity: "Cedar Park Multifamily Owner LP", manager: "Sarah Smith", type: "Multifamily", ownership: "Fund III multifamily" },
  { id: "P-500", name: "Harbor Suites Hotel", entity: "Harbor Suites Hotel Venture LLC", manager: "Mike Johnson", type: "Hospitality", ownership: "Hotel operating venture" },
];

const recordlineEntities = [
  { code: "GRE", name: "Greenwood Retail Owner LLC", type: "Single-asset LLC", properties: ["Greenwood Plaza"], basis: "GAAP", erp: "Yardi" },
  { code: "MOB", name: "Lakeside MOB Holdings LLC", type: "JV holding company", properties: ["Lakeside Center"], basis: "GAAP", erp: "MRI" },
  { code: "RVJ", name: "Riverview Mixed Use JV", type: "Joint venture", properties: ["Riverview Commons"], basis: "GAAP", erp: "NetSuite" },
  { code: "MF3", name: "Fund III Multifamily LP", type: "Fund", properties: ["Cedar Park Apartments"], basis: "GAAP", erp: "Sage Intacct" },
];

const recordlineAccounts = [
  { number: "1000", name: "Operating Cash", type: "Asset", normal: "Debit", category: "Cash", mapping: "Mapped", source: "Yardi 1000" },
  { number: "1200", name: "Tenant Receivables", type: "Asset", normal: "Debit", category: "Receivables", mapping: "AI Review", source: "MRI AR-120" },
  { number: "1500", name: "Prepaid Insurance", type: "Asset", normal: "Debit", category: "Prepaids", mapping: "Mapped", source: "NetSuite 1500" },
  { number: "1600", name: "Building Improvements", type: "Asset", normal: "Debit", category: "Fixed Assets", mapping: "Mapped", source: "AssetLine" },
  { number: "2000", name: "Accounts Payable", type: "Liability", normal: "Credit", category: "Payables", mapping: "Mapped", source: "PayLine" },
  { number: "3100", name: "Member Equity", type: "Equity", normal: "Credit", category: "Equity", mapping: "Mapped", source: "ERP import" },
  { number: "4100", name: "Base Rent Revenue", type: "Revenue", normal: "Credit", category: "Rental Revenue", mapping: "AI Review", source: "LeaseLine" },
  { number: "5200", name: "Repairs & Maintenance", type: "Expense", normal: "Debit", category: "Operating Expenses", mapping: "Mapped", source: "PayLine" },
  { number: "6100", name: "Interest Expense", type: "Expense", normal: "Debit", category: "Debt", mapping: "Mapped", source: "LoanLine" },
];

const recordlineTrialBalanceRows = [
  { account: "1000", name: "Operating Cash", entity: "GRE", property: "Greenwood Plaza", beginning: 1280000, activity: -182000, ending: 1098000, status: "Reconciled", ai: "Cash activity ties to bank package; no unusual movement." },
  { account: "1200", name: "Tenant Receivables", entity: "RVJ", property: "Riverview Commons", beginning: 322000, activity: 84000, ending: 406000, status: "Review", ai: "Receivable aging increased 26%; reviewer should inspect tenant concentration." },
  { account: "1600", name: "Building Improvements", entity: "GRE", property: "Greenwood Plaza", beginning: 8410000, activity: 420000, ending: 8830000, status: "Evidence Ready", ai: "Activity links to approved AssetLine roof package and PayLine invoice support." },
  { account: "2000", name: "Accounts Payable", entity: "MOB", property: "Lakeside Center", beginning: -515000, activity: -73000, ending: -588000, status: "Review", ai: "AP balance includes contract variance hold; inspect PayLine exceptions before close." },
  { account: "4100", name: "Base Rent Revenue", entity: "RVJ", property: "Riverview Commons", beginning: -2930000, activity: -252000, ending: -3182000, status: "Reconciled", ai: "LeaseLine rent schedule agrees to current period revenue expectation." },
  { account: "6100", name: "Interest Expense", entity: "MF3", property: "Cedar Park Apartments", beginning: 425000, activity: 62000, ending: 487000, status: "Evidence Ready", ai: "LoanLine amortization support is attached for reviewer signoff." },
];

const recordlineGlTransactions = [
  { id: "GL-10001", date: "05/01/2026", account: "4100", entity: "RVJ", property: "Riverview Commons", debit: 0, credit: 84000, source: "LeaseLine", memo: "Monthly base rent revenue posting", evidence: "Lease schedule support" },
  { id: "GL-10002", date: "05/03/2026", account: "1600", entity: "GRE", property: "Greenwood Plaza", debit: 420000, credit: 0, source: "AssetLine", memo: "Roof replacement capitalization", evidence: "Capitalization package" },
  { id: "GL-10003", date: "05/05/2026", account: "2000", entity: "MOB", property: "Lakeside Center", debit: 0, credit: 12100, source: "PayLine", memo: "Property management AP accrual", evidence: "Invoice and contract variance" },
  { id: "GL-10004", date: "05/06/2026", account: "6100", entity: "MF3", property: "Cedar Park Apartments", debit: 62000, credit: 0, source: "LoanLine", memo: "Interest expense accrual", evidence: "Debt amortization support" },
];

const recordlineJournalEntries = [
  { id: "JE-2026-051", period: "May 2026", title: "Monthly rent revenue accrual", status: "Reviewed", debit: 84000, credit: 84000, source: "LeaseLine", evidence: "Rent roll and schedule support", preparer: "RecordLine AI", reviewer: "Sarah Smith", approver: "Mike Johnson", aiDrafted: true, exception: "Tenant concentration changed", reviewerSummary: "Rent roll ties; review concentration before approval.", support: 2, unsupported: 0 },
  { id: "JE-2026-052", period: "May 2026", title: "Capitalize roof replacement", status: "Approved & Locked", debit: 420000, credit: 420000, source: "AssetLine + PayLine", evidence: "Capitalization approval and invoice package", preparer: "Sarah Smith", reviewer: "Chris Lee", approver: "Mike Johnson", aiDrafted: false, exception: "None", reviewerSummary: "Approved package and invoice support are locked.", support: 3, unsupported: 0, lineageAction: "Original", supersededBy: "JE-2026-052-SUP", reversal: "JE-2026-052-REV", changeNarrative: "Original posted capex entry remains immutable; supersession explains the corrected useful-life classification." },
  { id: "JE-2026-052-REV", period: "May 2026", title: "Reverse roof replacement posting", status: "Approved & Locked", debit: 420000, credit: 420000, source: "RecordLine", evidence: "Lineage reversal support", preparer: "Mike Johnson", reviewer: "System control", approver: "Mike Johnson", aiDrafted: false, exception: "Reversal", reviewerSummary: "Explicit reversal preserves posted history before superseding entry.", support: 1, unsupported: 0, lineageAction: "Reversal", reverses: "JE-2026-052", changeNarrative: "Reversal created after May period close to avoid hidden mutation." },
  { id: "JE-2026-052-SUP", period: "May 2026", title: "Superseding roof replacement posting", status: "Approved & Locked", debit: 420000, credit: 420000, source: "AssetLine + PayLine", evidence: "Supersession memo and invoice package", preparer: "Sarah Smith", reviewer: "Chris Lee", approver: "Mike Johnson", aiDrafted: false, exception: "Supersession", reviewerSummary: "Superseding JE corrects classification with visible lineage.", support: 3, unsupported: 0, lineageAction: "Superseding", supersedes: "JE-2026-052", changeNarrative: "Corrected capitalization classification after reviewer evidence." },
  { id: "JE-2026-053", period: "May 2026", title: "Interest expense accrual", status: "Prepared", debit: 62000, credit: 62000, source: "LoanLine", evidence: "Amortization schedule", preparer: "RecordLine AI", reviewer: "Unassigned", approver: "Mike Johnson", aiDrafted: true, exception: "Needs reviewer commentary", reviewerSummary: "AI drafted from amortization support; reviewer note pending.", support: 1, unsupported: 1 },
];

const recordlinePeriodLocks = [
  { period: "May 2026", book: "GAAP", scope: "All entities", state: "Hard Closed", actor: "Mike Johnson", reason: "Month-end close certified; changes require reversal or supersession.", version: 3, reopen: "Controller/Admin only with emergency reason and audit event." },
  { period: "June 2026", book: "GAAP", scope: "Riverview Commons", state: "Soft Closed", actor: "Sarah Smith", reason: "Reviewer close in progress; controller override allowed." },
  { period: "April 2026", book: "GAAP", scope: "Greenwood Plaza", state: "Reopened", actor: "Mike Johnson", reason: "Emergency reopen logged for bank support correction; all JE mutations require refresh-safe versions.", version: 4, reopen: "Reopened by controller with immutable event trail." },
];

const recordlineMigrationSessions = [
  { id: "MIG-MRI-0526", source: "MRI", type: "Trial Balance", mode: "Dry Run", status: "Needs Review", readiness: 76, rows: 1842, exceptions: 9, mappings: 142, summary: "AI normalized the TB and found property/entity gaps before any accounting mutation." },
  { id: "MIG-YARDI-COA", source: "Yardi", type: "Chart of Accounts", mode: "Dry Run", status: "Ready for Signoff", readiness: 94, rows: 318, exceptions: 1, mappings: 318, summary: "Most account hierarchy and normal-balance suggestions are high confidence." },
];

const recordlineConnectorHealth = [
  { source: "Yardi", status: "Import Ready", health: "Dry Run Active", lastSync: "Not posted", imports: "COA, TB, GL, JE", credential: "Pending" },
  { source: "MRI", status: "Import Ready", health: "Dry Run Active", lastSync: "Not posted", imports: "COA, TB, GL", credential: "Pending" },
  { source: "RealPage", status: "Planned", health: "Not Checked", lastSync: "Not connected", imports: "TB, GL, Property", credential: "Not configured" },
  { source: "NetSuite", status: "Connected", health: "Healthy", lastSync: "May 15, 2026", imports: "COA, TB, GL, JE", credential: "Configured" },
];

const recordlineMigrationOrchestration = [
  { session: "MIG-MRI-0526", stage: "Exception Review", snapshot: "Dry-run checksum locked", rerun: "Reproducible", rollback: "Rollback-safe", next: "Resolve 2 blocking mapping issues" },
  { session: "MIG-YARDI-COA", stage: "Staged Approval", snapshot: "Mapping decisions versioned", rerun: "Ready", rollback: "No commit posted", next: "Controller signoff" },
];

const recordlineConnectorSyncJobs = [
  { connector: "MRI", status: "Retry Queued", freshness: "Stale", latency: "610 ms", detail: "Credential rotation required before next TB sync." },
  { connector: "NetSuite", status: "Completed", freshness: "Fresh", latency: "420 ms", detail: "COA/TB metadata refreshed for migration dry run." },
];

const recordlineOperationTasks = [
  { id: "TASK-CASH-REC", workflow: "Reconciliation", title: "Cash reconciliation", owner: "Sarah Smith", due: "Jun 2", stale: 32, priority: "High", summary: "Bank support is linked; reviewer should confirm final tie-out." },
  { id: "TASK-ACCRUAL-JE", workflow: "Journal Entry", title: "Monthly accrual JE", owner: "RecordLine AI", due: "Jun 3", stale: 46, priority: "Normal", summary: "AI drafted from source schedules; independent reviewer still required." },
  { id: "TASK-STALE-CLOSE", workflow: "Close Cadence", title: "Resolve stale reviewer queue", owner: "Sarah Smith", due: "Jun 1", stale: 91, priority: "Urgent", summary: "Reviewer queue is stale and should be reassigned or escalated before close certification." },
];

const recordlineIntelligenceSignals = [
  { type: "JE risk", object: "JE-2026-053", severity: "High", score: 85, summary: "AI-drafted JE has support pending and reviewer commentary missing.", action: "Review support and route to independent approver." },
  { type: "Recon anomaly", object: "REC-1200-RVJ", severity: "High", score: 78, summary: "Tenant receivable variance exceeds threshold and support is incomplete.", action: "Attach LeaseLine aging support and resolve variance." },
  { type: "Failed sync", object: "MRI", severity: "High", score: 80, summary: "Credential rotation required before next TB sync.", action: "Rotate credential and retry connector job." },
  { type: "Reviewer bottleneck", object: "TASK-STALE-CLOSE", severity: "Critical", score: 91, summary: "Close cadence task is stale in Sarah Smith's queue.", action: "Escalate or reassign reviewer ownership." },
];

const recordlineCloseChecklists = [
  { id: "CLOSE-2026-06-RVJ", scope: "Riverview Commons", status: "Blocked", open: 3, blockers: 1, owner: "Sarah Smith", summary: "Tenant AR reconciliation and MRI sync need resolution before certification." },
  { id: "CLOSE-2026-06-GRE", scope: "Greenwood Plaza", status: "Ready for Certification", open: 0, blockers: 0, owner: "Mike Johnson", summary: "Checklist dependencies are complete; controller package is ready." },
];

const recordlineClosePackages = [
  { id: "CLOSE-PKG-2026-06", type: "Close Management", status: "Generated", period: "2026-06", summary: "Controller package includes close checklist, risk signals, reconciliations, JEs, evidence, and audit trail." },
  { id: "REC-PKG-2026-06", type: "Reconciliation Support", status: "Draft", period: "2026-06", summary: "Open recon support package awaiting AR variance disposition." },
];

const recordlineDeploymentChecks = [
  { name: "Environment", status: "Attention", detail: "APP_ENV should be separated for staging/production." },
  { name: "Storage", status: "Local Only", detail: "S3-compatible storage should be configured before institutional rollout." },
  { name: "Queue", status: "Ready", detail: "Database-backed queue supports retry metadata and worker handoff." },
  { name: "Observability", status: "Attention", detail: "Sentry or OTEL endpoint should be configured before production." },
];

const recordlineBackgroundJobs = [
  { id: "JOB-CLOSE-DIGEST", type: "notification_digest", status: "Queued", priority: "High", object: "2026-06 close", attempts: 0, summary: "Generate low-noise close digest for escalations and reviewer blockers." },
  { id: "JOB-SYNC-RETRY", type: "connector_retry", status: "Completed", priority: "Urgent", object: "MRI sync", attempts: 1, summary: "Retry job records source freshness and connector recovery metadata." },
];

const recordlineNotificationDigests = [
  { id: "DIGEST-CLOSE-2026-06", audience: "Accounting Reviewers", status: "Ready", events: 4, high: 2, summary: "Grouped close blockers, reviewer escalations, and failed sync risk into one reviewer digest." },
];

const recordlineResilienceEvidence = [
  { id: "REL-BACKUP-RESTORE", title: "Backup / restore drill", status: "Passed", score: 98, owner: "Platform Ops", lastRun: "May 15, 2026 5:31 PM", artifact: "recordline_backup_restore_drill.json", summary: "Backup checksum, isolated restore, table-count comparison, audit marker verification, and recovery-time evidence are captured for release signoff.", action: "Attach managed-provider restore evidence before production.", tone: "green" },
  { id: "REL-ROLLBACK", title: "Rollback validation", status: "Passed", score: 96, owner: "Controller", lastRun: "May 15, 2026 5:31 PM", artifact: "recordline_rollback_validation.json", summary: "Hard-close mutation protection, explicit JE reversal/supersession lineage, period-lock preservation, and migration snapshot safety all validate.", action: "Repeat against staged deployment promotion.", tone: "green" },
  { id: "REL-TENANT-BOUNDARY", title: "Tenant isolation report", status: "Passed", score: 95, owner: "Security Admin", lastRun: "May 15, 2026 5:31 PM", artifact: "recordline_tenant_isolation_report.json", summary: "Account-scoped journals, trial balance batches, permission grants, and audit markers remain separated across release-gate tenants.", action: "Format isolation evidence for institutional package export.", tone: "green" },
  { id: "REL-EXPORT-CERT", title: "Export reproducibility", status: "Passed", score: 94, owner: "Controller", lastRun: "May 15, 2026 5:32 PM", artifact: "recordline_export_reproducibility.json", summary: "JE and close packages rerun with stable canonical workbook hashes and export certification metadata.", action: "Extend certification to migration, governance, and reconciliation package families.", tone: "green" },
  { id: "REL-STAGED-DEPLOY", title: "Staged deployment validation", status: "Ready for strict gate", score: 78, owner: "Release Owner", lastRun: "May 15, 2026 6:50 PM", artifact: "recordline_staged_deployment_validation.json", summary: "Release-state validation now orchestrates production readiness, backup/restore, rollback, tenant isolation, and export reproducibility with checksum evidence.", action: "Run in staging with strict mode and managed PostgreSQL restore metadata.", tone: "amber" },
  { id: "REL-PROVIDER-RESTORE", title: "Provider restore evidence", status: "Needs Provider Evidence", score: 58, owner: "Platform Ops", lastRun: "Pending managed target", artifact: "recordline_backup_restore_drill.json", summary: "The local restore drill is executable; managed PostgreSQL restore proof requires provider snapshot, restore target, integrity result, and evidence checksum metadata.", action: "Set provider restore evidence variables in the staged deployment pipeline.", tone: "amber" },
];

const recordlinePermissionPolicies = [
  { role: "Property Accountant", scope: "Prepare + review", controls: "Can change accounting workflow state, generate reviewer digests, and export support packages; cannot approve platform operations." },
  { role: "Controller / Approver", scope: "Approve + operate", controls: "Can approve accounting records, operate background jobs, and publish platform events with immutable audit logging." },
  { role: "Auditor", scope: "Read + audit", controls: "Can view audit/control trails without mutating accounting state or downloading RecordLine packages." },
  { role: "Scoped Grant", scope: "Entity / property / workflow", controls: "Persistent allow/deny grants can narrow exports, close signoff, connector admin, notifications, or report visibility without changing the calm workspace." },
  { role: "Service Account", scope: "API token scopes", controls: "Connector and ecosystem service accounts carry explicit scope records for future SSO, SCIM, and cross-module orchestration." },
];

const recordlineSecurityGrants = [
  { id: "GRANT-CONTROLLERS-BGJOBS", principal: "group:controllers", scope: "Workflow | background_jobs", permission: "operate_platform", effect: "Allow", source: "Role inheritance", reason: "Controllers operate RecordLine production worker queues.", updated: "May 15, 2026 10:14 AM", owner: "Controller", risk: "Low" },
  { id: "GRANT-AUDITORS-EXPORT-DENY", principal: "group:auditors", scope: "Object family | exports", permission: "download_package", effect: "Deny", source: "Scoped override", reason: "Auditors can inspect package metadata without downloading customer evidence bundles.", updated: "May 15, 2026 10:18 AM", owner: "Security Admin", risk: "Medium" },
  { id: "GRANT-RVJ-CLOSE-SIGNOFF", principal: "Sarah Smith", scope: "Property | Riverview Commons", permission: "close_signoff", effect: "Allow", source: "Controller escalation", reason: "Temporary signoff route while Mike Johnson is handling AP support exceptions.", updated: "May 15, 2026 10:22 AM", owner: "Controller", risk: "Medium" },
  { id: "GRANT-MRI-CONNECTOR", principal: "svc:mri-sync", scope: "Connector | MRI", permission: "integration:read", effect: "Allow", source: "Service account token", reason: "Read-only source freshness, TB import, and mapping dry-run operations.", updated: "May 15, 2026 10:25 AM", owner: "Integration Owner", risk: "Low" },
];

const recordlineApiTokenSummaries = [
  { id: "TOKEN-MRI-SYNC", name: "MRI read-only sync", service: "svc:mri-sync", scopes: "integration:read, migration:dry_run", status: "Active", lastUsed: "May 15, 2026 10:37 AM", expires: "Jul 15, 2026", risk: "Low", detail: "Limited to connector freshness, normalized imports, and mapping previews." },
  { id: "TOKEN-CLOSELINE-EXPORT", name: "CloseLine package handoff", service: "svc:closeline-handoff", scopes: "close:read, report:read", status: "Active", lastUsed: "May 15, 2026 9:58 AM", expires: "Jun 30, 2026", risk: "Low", detail: "Allows CloseLine to read certified packages without mutating RecordLine records." },
  { id: "TOKEN-LEGACY-YARDI", name: "Yardi migration dry-run", service: "svc:yardi-migration", scopes: "migration:dry_run", status: "Rotation due", lastUsed: "May 14, 2026 4:11 PM", expires: "May 22, 2026", risk: "Medium", detail: "Rotation required before the next client onboarding rehearsal." },
];

const recordlineGovernanceExceptions = [
  { id: "GOV-SOD-RVJ-001", type: "SOD Exception", severity: "Review", object: "CLOSE-2026-06-RVJ", owner: "Controller", summary: "Temporary close signoff grant overlaps with reconciliation reviewer ownership.", recommendation: "Route certification to Mike Johnson or capture controller override narrative before signoff.", area: "Close signoff", ai: "Risk is contained to Riverview Commons and expires after the June close package is generated." },
  { id: "GOV-EXPORT-002", type: "Export Visibility", severity: "Attention", object: "REC-PKG-2026-06", owner: "Sarah Smith", summary: "Reconciliation support package contains PayLine evidence with restricted invoice attachments.", recommendation: "Confirm export audience before generating the auditor bundle.", area: "Export controls", ai: "Evidence links are valid, but external package access should be logged at generation time." },
  { id: "GOV-TOKEN-003", type: "Token Rotation", severity: "Review", object: "TOKEN-LEGACY-YARDI", owner: "Integration Owner", summary: "Yardi migration dry-run token expires in seven days and is tied to onboarding simulation tests.", recommendation: "Rotate token after the next deterministic dry-run snapshot.", area: "Connector security", ai: "No mutation scopes are present; operational risk is migration delay rather than accounting mutation." },
];

const recordlineAccessTimeline = [
  { id: "ACCESS-001", time: "May 15, 2026 10:14 AM", actor: "Admin User", action: "Permission grant created", object: "GRANT-CONTROLLERS-BGJOBS", detail: "Controllers received background job operation permission with immutable reason text.", tone: "blue" },
  { id: "ACCESS-002", time: "May 15, 2026 10:18 AM", actor: "Admin User", action: "Export restriction applied", object: "GRANT-AUDITORS-EXPORT-DENY", detail: "Auditor download restriction preserved read-only audit visibility while blocking evidence package download.", tone: "green" },
  { id: "ACCESS-003", time: "May 15, 2026 10:25 AM", actor: "RecordLine API", action: "Service token issued", object: "TOKEN-MRI-SYNC", detail: "SHA-256 token hash stored; token secret is not retrievable after issuance.", tone: "green" },
  { id: "ACCESS-004", time: "May 15, 2026 10:31 AM", actor: "Sarah Smith", action: "Evidence package viewed", object: "EV-AP-HOLD", detail: "Restricted PayLine evidence was previewed in drawer; download was not requested.", tone: "blue" },
];

const recordlineCloseCollaboration = [
  { id: "THREAD-RVJ-AR", object: "CLOSE-2026-06-RVJ", title: "Tenant AR tie-out blocker", status: "Open", priority: "Urgent", owner: "Sarah Smith", assigned: "Mike Johnson", escalation: "Escalated", due: "Jun 2", summary: "LeaseLine aging support is linked, but reviewer needs final variance disposition before certification." },
  { id: "THREAD-MRI-SYNC", object: "MRI", title: "MRI sync freshness", status: "Open", priority: "High", owner: "RecordLine AI", assigned: "Integration Owner", escalation: "At Risk", due: "Jun 1", summary: "Credential rotation is delaying final TB refresh; close risk is propagated into the blocker queue." },
  { id: "THREAD-GRE-PKG", object: "CLOSE-2026-06-GRE", title: "Controller package signoff", status: "Resolved", priority: "Normal", owner: "Mike Johnson", assigned: "Sarah Smith", escalation: "None", due: "Jun 3", summary: "Greenwood package reviewed and ready for certification archive." },
];

const recordlineMigrationExceptions = [
  { id: "MEX-001", session: "MIG-MRI-0526", type: "Unmapped Account", severity: "Review", message: "2200 Due To Affiliate appears intercompany and needs reciprocal entity treatment.", confidence: 86, action: "Review mapping rationale" },
  { id: "MEX-002", session: "MIG-MRI-0526", type: "Orphaned Property", severity: "Review", message: "Three rows have entity segments but no property segment.", confidence: 74, action: "Assign property or mark entity-level" },
  { id: "MEX-003", session: "MIG-YARDI-COA", type: "Inactive Account", severity: "Review", message: "6105 Repairs Expense is inactive in source but had current-year activity.", confidence: 81, action: "Confirm migrate, merge, or archive" },
];

const recordlineEvidenceLinks = [
  { id: "EV-REV-ROLL", object: "JE-2026-051", type: "Journal Entry", title: "LeaseLine rent roll tie-out", source: "LeaseLine", attribution: "Rent roll export | May 2026", status: "Accepted", confidence: 93, ai: "Supports rent revenue accrual; one tenant concentration movement flagged for reviewer awareness.", preview: "Top tenants, schedule total, and booked revenue agree within threshold.", reviewer: "Sarah Smith" },
  { id: "EV-ROOF-PKG", object: "JE-2026-052", type: "Journal Entry", title: "Capitalization approval packet", source: "AssetLine + PayLine", attribution: "Approved asset package and invoice PAY-1004", status: "Approved", confidence: 96, ai: "Invoice, approval, and capitalization policy support are complete.", preview: "Roof invoice, capitalization memo, and controller approval are linked.", reviewer: "Mike Johnson" },
  { id: "EV-INT-AMORT", object: "JE-2026-053", type: "Journal Entry", title: "LoanLine amortization support", source: "LoanLine", attribution: "Debt schedule | Cedar Park Apartments", status: "Needs Review", confidence: 88, ai: "Schedule supports the amount, but reviewer commentary is still missing.", preview: "Interest expense row ties to LoanLine schedule; approval note not yet captured.", reviewer: "Unassigned" },
  { id: "EV-AP-HOLD", object: "REC-2000-MOB", type: "Reconciliation", title: "PayLine contract variance hold", source: "PayLine", attribution: "Invoice PAY-1003 exception", status: "Needs Support", confidence: 74, ai: "Variance likely ties to contract hold; reviewer should attach disposition before close.", preview: "AP invoice, contract variance, and approval disposition are partially linked.", reviewer: "Sarah Smith" },
];

const recordlineReconciliations = [
  { id: "REC-1000-GRE", account: "1000", name: "Operating Cash", entity: "GRE", property: "Greenwood Plaza", gl: 1098000, support: 1098000, variance: 0, status: "Reconciled", risk: "Low", ai: "Bank support ties to GL; no unusual reconciling items." },
  { id: "REC-1200-RVJ", account: "1200", name: "Tenant Receivables", entity: "RVJ", property: "Riverview Commons", gl: 406000, support: 392500, variance: 13500, status: "Needs Review", risk: "Medium", ai: "Aging support is short by one tenant balance; AI suggests LeaseLine rent roll tie-out." },
  { id: "REC-2000-MOB", account: "2000", name: "Accounts Payable", entity: "MOB", property: "Lakeside Center", gl: -588000, support: -575900, variance: -12100, status: "Needs Evidence", risk: "High", ai: "Variance matches PayLine contract hold for Northstar invoice; attach approval disposition before close." },
];

const paylineVendors = [
  { id: "V-001", name: "Summit HVAC Services", terms: "Net 30", status: "Active", risk: "Insurance expires in 18 days", compliance: "Insurance pending renewal", defaultGl: "Repairs & Maintenance", defaultProperty: "Greenwood Plaza" },
  { id: "V-002", name: "Evergreen Landscaping", terms: "Net 30", status: "Active", risk: "None", compliance: "W-9 and contract current", defaultGl: "Landscaping", defaultProperty: "Riverview Commons" },
  { id: "V-003", name: "Northstar Property Management", terms: "Net 15", status: "Active", risk: "Management agreement renewal pending", compliance: "Agreement expires this quarter", defaultGl: "Property Management Fees", defaultProperty: "Lakeside Center" },
  { id: "V-004", name: "Metro Roofing Group", terms: "Net 15", status: "Active", risk: "High-dollar capex vendor", compliance: "Insurance and lien waiver checklist required", defaultGl: "Building Improvements", defaultProperty: "Greenwood Plaza" },
  { id: "V-005", name: "Harbor Insurance Partners", terms: "Due on receipt", status: "Active", risk: "Policy allocation needs review", compliance: "Policy schedule attached", defaultGl: "Insurance", defaultProperty: "Riverview Commons" },
  { id: "V-006", name: "CityGrid Utilities", terms: "Net 20", status: "Active", risk: "Autopay disabled for MVP", compliance: "Utility account verified", defaultGl: "Utilities", defaultProperty: "Lakeside Center" },
  { id: "V-007", name: "Foundation Draw Services", terms: "Net 10", status: "Active", risk: "Draw support required", compliance: "Lien waiver placeholder required", defaultGl: "Construction in Progress", defaultProperty: "Greenwood Plaza" },
  { id: "V-008", name: "Bennett & Rowe LLP", terms: "Net 30", status: "Inactive", risk: "Matter code missing", compliance: "Engagement letter pending update", defaultGl: "Legal Fees", defaultProperty: "Riverview Commons" },
  { id: "V-009", name: "CAM Recovery Services", terms: "Net 30", status: "Active", risk: "Tenant recovery classification needed", compliance: "Service agreement placeholder", defaultGl: "Recoverable CAM", defaultProperty: "Lakeside Center" },
  { id: "V-010", name: "ResidentCare Waste Services", terms: "Net 30", status: "Active", risk: "Recurring multifamily allocation", compliance: "Service agreement current", defaultGl: "Trash Removal", defaultProperty: "Cedar Park Apartments" },
  { id: "V-011", name: "Harbor Linen & Amenities", terms: "Net 15", status: "Active", risk: "Hospitality operating volume variance", compliance: "COI and vendor packet current", defaultGl: "Rooms Operating Supplies", defaultProperty: "Harbor Suites Hotel" },
];

const paylineInvoices = [
  {
    id: "PAY-1001",
    vendor: "Summit HVAC Services",
    invoiceNumber: "HVAC-44218",
    property: "Greenwood Plaza",
    entity: "Greenwood Retail Owner LLC",
    amount: 18450,
    invoiceDate: "05/02/2026",
    dueDate: "05/31/2026",
    status: "Coding",
    exception: "Low confidence",
    gl: "Repairs & Maintenance",
    servicePeriod: "May 2026",
    projectCode: "GW-OPS-26",
    capex: "Opex",
    approvalStage: "Property Accountant",
    approver: "Sarah Smith",
    paymentStatus: "Not ready",
    matchStatus: "2-way variance",
    confidence: 72,
    duplicateRisk: "Low",
    ai: { gl: "Repairs & Maintenance", property: "Greenwood Plaza", route: "Property manager then controller", note: "Recurring HVAC vendor and prior repair coding support this recommendation." },
    lineItems: [
      { description: "RTU compressor repair", amount: 9800, gl: "Repairs & Maintenance", variance: "Within tolerance" },
      { description: "After-hours HVAC labor and materials", amount: 8650, gl: "Repairs & Maintenance", variance: "Needs support" },
    ],
    comments: [
      { user: "Sarah Smith", text: "Please confirm whether the compressor work was repair-only or part of a larger replacement scope.", status: "Open" },
      { user: "Chris Lee", text: "Work order says emergency repair to existing unit. No replacement project opened.", status: "Open" },
    ],
    audit: [
      ["May 14, 2026 9:18 AM", "PayLine AI", "Fields extracted", "Invoice total, vendor, due date, and property detected."],
      ["May 14, 2026 9:22 AM", "Sarah Smith", "Coding review started", "GL, property, and approval route under review."],
    ],
  },
  {
    id: "PAY-1002",
    vendor: "Evergreen Landscaping",
    invoiceNumber: "EL-88102",
    property: "Riverview Commons",
    entity: "Riverview Mixed Use JV",
    amount: 6425,
    invoiceDate: "04/28/2026",
    dueDate: "06/12/2026",
    status: "Pending Approval",
    exception: "None",
    gl: "Landscaping",
    servicePeriod: "May 2026",
    projectCode: "RV-OPS-26",
    capex: "Opex",
    approvalStage: "Asset Manager",
    approver: "Mike Johnson",
    paymentStatus: "Not ready",
    matchStatus: "3-way matched",
    confidence: 94,
    duplicateRisk: "Low",
    ai: { gl: "Landscaping", property: "Riverview Commons", route: "Asset manager approval", note: "Vendor default coding, contract, and receipt support are consistent." },
    lineItems: [
      { description: "Monthly landscape maintenance", amount: 6425, gl: "Landscaping", variance: "Matched" },
    ],
    comments: [{ user: "Sarah Smith", text: "Contract match is clean. Ready for approval.", status: "Resolved" }],
    audit: [
      ["May 13, 2026 4:44 PM", "Sarah Smith", "Submitted for approval", "No open exceptions."],
      ["May 13, 2026 4:40 PM", "PayLine AI", "3-way match completed", "PO, contract, and receipt support aligned."],
    ],
  },
  {
    id: "PAY-1003",
    vendor: "Northstar Property Management",
    invoiceNumber: "NPM-5530",
    property: "Lakeside Center",
    entity: "Lakeside MOB Holdings LLC",
    amount: 12100,
    invoiceDate: "05/05/2026",
    dueDate: "05/20/2026",
    status: "Exception",
    exception: "Contract variance",
    gl: "Property Management Fees",
    servicePeriod: "Apr 2026",
    projectCode: "LS-MGMT-26",
    capex: "Opex",
    approvalStage: "AP review",
    approver: "Sarah Smith",
    paymentStatus: "Hold",
    matchStatus: "Contract variance",
    confidence: 88,
    duplicateRisk: "Low",
    ai: { gl: "Property Management Fees", property: "Lakeside Center", route: "Controller approval", note: "Amount is above monthly fee schedule and needs contract variance review." },
    lineItems: [
      { description: "Monthly management fee", amount: 9800, gl: "Property Management Fees", variance: "Matched" },
      { description: "Special project administration", amount: 2300, gl: "Property Management Fees", variance: "Contract variance" },
    ],
    comments: [{ user: "Sarah Smith", text: "Please attach support for the special project administration fee.", status: "Open" }],
    audit: [
      ["May 12, 2026 11:03 AM", "PayLine AI", "Contract variance flagged", "Invoice includes a fee outside the monthly agreement."],
      ["May 12, 2026 11:04 AM", "Sarah Smith", "Question added", "Requested management agreement support."],
    ],
  },
  {
    id: "PAY-1004",
    vendor: "Metro Roofing Group",
    invoiceNumber: "MRG-9022",
    property: "Greenwood Plaza",
    entity: "Greenwood Retail Owner LLC",
    amount: 128900,
    invoiceDate: "04/30/2026",
    dueDate: "05/18/2026",
    status: "Ready for Payment",
    exception: "Owner approval required",
    gl: "Building Improvements",
    servicePeriod: "Apr 2026",
    projectCode: "GW-CAPEX-ROOF",
    capex: "Capex",
    approvalStage: "Approved",
    approver: "Mike Johnson",
    paymentStatus: "Ready",
    matchStatus: "2-way matched",
    confidence: 91,
    duplicateRisk: "Low",
    ai: { gl: "Building Improvements", property: "Greenwood Plaza", route: "Owner approval required", note: "High-dollar roof replacement is capex and can be sent to AssetLine after approval." },
    lineItems: [
      { description: "Roof membrane replacement", amount: 128900, gl: "Building Improvements", variance: "Matched" },
    ],
    comments: [{ user: "Mike Johnson", text: "Approved for payment readiness and AssetLine handoff.", status: "Resolved" }],
    audit: [
      ["May 10, 2026 2:12 PM", "Mike Johnson", "Approved", "Owner approval flag confirmed."],
      ["May 10, 2026 2:20 PM", "Sarah Smith", "Payment readiness confirmed", "Ready for export batch placeholder."],
    ],
  },
  {
    id: "PAY-1005",
    vendor: "Harbor Insurance Partners",
    invoiceNumber: "HIP-2026-77",
    property: "Riverview Commons",
    entity: "Riverview Mixed Use JV",
    amount: 76250,
    invoiceDate: "05/01/2026",
    dueDate: "05/15/2026",
    status: "Exception",
    exception: "Allocation review",
    gl: "Insurance",
    servicePeriod: "06/01/2026 - 05/31/2027",
    projectCode: "RV-INS-26",
    capex: "Opex",
    approvalStage: "Controller review",
    approver: "Mike Johnson",
    paymentStatus: "Hold",
    matchStatus: "Policy support attached",
    confidence: 86,
    duplicateRisk: "Low",
    ai: { gl: "Insurance", property: "Riverview Commons", route: "Controller approval", note: "Annual premium should be reviewed for property/entity allocation before payment readiness." },
    lineItems: [{ description: "Annual property insurance premium", amount: 76250, gl: "Insurance", variance: "Allocation review" }],
    comments: [{ user: "Sarah Smith", text: "Need allocation schedule before export.", status: "Open" }],
    audit: [["May 11, 2026 10:20 AM", "PayLine AI", "Allocation flag added", "Multi-period premium detected."], ["May 11, 2026 10:26 AM", "Sarah Smith", "Payment hold applied", "Awaiting allocation support."]],
  },
  {
    id: "PAY-1006",
    vendor: "CityGrid Utilities",
    invoiceNumber: "CGU-448102",
    property: "Lakeside Center",
    entity: "Lakeside MOB Holdings LLC",
    amount: 28940,
    invoiceDate: "05/06/2026",
    dueDate: "05/26/2026",
    status: "Ready for Payment",
    exception: "None",
    gl: "Utilities",
    servicePeriod: "Apr 2026",
    projectCode: "LS-UTIL-26",
    capex: "Opex",
    approvalStage: "Approved",
    approver: "Sarah Smith",
    paymentStatus: "Ready",
    matchStatus: "2-way matched",
    confidence: 96,
    duplicateRisk: "Low",
    ai: { gl: "Utilities", property: "Lakeside Center", route: "Auto-route to AP lead", note: "Recurring utility invoice matches prior months and property coding." },
    lineItems: [{ description: "Electric and water utilities", amount: 28940, gl: "Utilities", variance: "Matched" }],
    comments: [{ user: "Sarah Smith", text: "Usage spike reviewed against meter report.", status: "Resolved" }],
    audit: [["May 9, 2026 8:40 AM", "PayLine AI", "Recurring vendor detected", "Prior invoice pattern matched."], ["May 9, 2026 9:01 AM", "Sarah Smith", "Approved for readiness", "No open support issues."]],
  },
  {
    id: "PAY-1007",
    vendor: "Foundation Draw Services",
    invoiceNumber: "FDS-DRAW-14",
    property: "Greenwood Plaza",
    entity: "Greenwood Retail Owner LLC",
    amount: 214300,
    invoiceDate: "05/03/2026",
    dueDate: "05/17/2026",
    status: "Matching",
    exception: "Draw support required",
    gl: "Construction in Progress",
    servicePeriod: "Apr 2026",
    projectCode: "GW-DRAW-26",
    capex: "Capex",
    approvalStage: "Construction manager",
    approver: "Mike Johnson",
    paymentStatus: "Not ready",
    matchStatus: "Missing lien waiver",
    confidence: 89,
    duplicateRisk: "Low",
    ai: { gl: "Construction in Progress", property: "Greenwood Plaza", route: "Construction manager then controller", note: "Construction draw should link to LoanLine and lender reimbursement support." },
    lineItems: [{ description: "Construction draw support package", amount: 214300, gl: "Construction in Progress", variance: "Lien waiver missing" }],
    comments: [{ user: "Chris Lee", text: "Need signed lien waiver and draw schedule before approval.", status: "Open" }],
    audit: [["May 8, 2026 1:14 PM", "PayLine AI", "LoanLine link recommended", "Invoice appears tied to construction draw support."], ["May 8, 2026 1:29 PM", "Chris Lee", "Support requested", "Lien waiver and draw package required."]],
  },
  {
    id: "PAY-1008",
    vendor: "Bennett & Rowe LLP",
    invoiceNumber: "BR-LEGAL-3321",
    property: "Riverview Commons",
    entity: "Riverview Mixed Use JV",
    amount: 17380,
    invoiceDate: "05/07/2026",
    dueDate: "06/06/2026",
    status: "Coding",
    exception: "Matter code missing",
    gl: "Legal Fees",
    servicePeriod: "Apr 2026",
    projectCode: "",
    capex: "Opex",
    approvalStage: "AP review",
    approver: "Sarah Smith",
    paymentStatus: "Not ready",
    matchStatus: "No PO required",
    confidence: 82,
    duplicateRisk: "Medium",
    ai: { gl: "Legal Fees", property: "Riverview Commons", route: "Controller approval", note: "Matter code is missing and a similar legal invoice was received last week." },
    lineItems: [{ description: "Lease dispute legal services", amount: 17380, gl: "Legal Fees", variance: "Matter code missing" }],
    comments: [{ user: "Sarah Smith", text: "Please add matter code and confirm whether this is tenant recoverable.", status: "Open" }],
    audit: [["May 8, 2026 3:42 PM", "PayLine AI", "Duplicate risk flagged", "Similar legal services invoice detected."], ["May 8, 2026 3:44 PM", "Sarah Smith", "Coding question opened", "Matter code requested."]],
  },
  {
    id: "PAY-1009",
    vendor: "CAM Recovery Services",
    invoiceNumber: "CAM-2026-118",
    property: "Lakeside Center",
    entity: "Lakeside MOB Holdings LLC",
    amount: 9400,
    invoiceDate: "05/04/2026",
    dueDate: "06/03/2026",
    status: "Pending Approval",
    exception: "Tenant recovery review",
    gl: "Recoverable CAM",
    servicePeriod: "Apr 2026",
    projectCode: "LS-CAM-26",
    capex: "Opex",
    approvalStage: "Property manager",
    approver: "Chris Lee",
    paymentStatus: "Not ready",
    matchStatus: "Support attached",
    confidence: 90,
    duplicateRisk: "Low",
    ai: { gl: "Recoverable CAM", property: "Lakeside Center", route: "Property manager approval", note: "Invoice appears CAM-related and can link to LeaseLine recovery review." },
    lineItems: [{ description: "CAM recovery analysis support", amount: 9400, gl: "Recoverable CAM", variance: "Tenant recovery review" }],
    comments: [{ user: "Sarah Smith", text: "Route to property manager for recovery classification.", status: "Resolved" }],
    audit: [["May 7, 2026 12:05 PM", "PayLine AI", "LeaseLine link recommended", "CAM-related vendor invoice detected."], ["May 7, 2026 12:16 PM", "Sarah Smith", "Submitted for approval", "Recovery classification noted."]],
  },
  {
    id: "PAY-1010",
    vendor: "ResidentCare Waste Services",
    invoiceNumber: "RCW-77421",
    property: "Cedar Park Apartments",
    entity: "Cedar Park Multifamily Owner LP",
    amount: 11875,
    invoiceDate: "05/08/2026",
    dueDate: "06/07/2026",
    status: "Pending Approval",
    exception: "Allocation review",
    gl: "Trash Removal",
    servicePeriod: "May 2026",
    projectCode: "CP-MF-OPS",
    capex: "Opex",
    approvalStage: "Property manager",
    approver: "Sarah Smith",
    paymentStatus: "Not ready",
    matchStatus: "Contract support attached",
    confidence: 92,
    duplicateRisk: "Low",
    ai: { gl: "Trash Removal", property: "Cedar Park Apartments", route: "Property manager approval", note: "Recurring multifamily vendor; allocation should follow occupied unit count." },
    lineItems: [{ description: "Monthly multifamily trash and bulk pickup", amount: 11875, gl: "Trash Removal", variance: "Allocation review" }],
    comments: [{ user: "Sarah Smith", text: "Confirm unit-count allocation before approval.", status: "Open" }],
    audit: [["May 8, 2026 10:12 AM", "PayLine AI", "Recurring vendor detected", "Multifamily monthly service pattern matched."], ["May 8, 2026 10:20 AM", "Sarah Smith", "Allocation question opened", "Unit-count allocation requested."]],
  },
  {
    id: "PAY-1011",
    vendor: "Harbor Linen & Amenities",
    invoiceNumber: "HLA-6205",
    property: "Harbor Suites Hotel",
    entity: "Harbor Suites Hotel Venture LLC",
    amount: 24680,
    invoiceDate: "05/09/2026",
    dueDate: "05/24/2026",
    status: "Exception",
    exception: "Volume variance",
    gl: "Rooms Operating Supplies",
    servicePeriod: "May 2026",
    projectCode: "HS-HOTEL-OPS",
    capex: "Opex",
    approvalStage: "Controller review",
    approver: "Mike Johnson",
    paymentStatus: "Hold",
    matchStatus: "Service agreement variance",
    confidence: 87,
    duplicateRisk: "Low",
    ai: { gl: "Rooms Operating Supplies", property: "Harbor Suites Hotel", route: "Controller approval", note: "Hospitality operating invoice is above expected occupied-room volume and needs variance review." },
    lineItems: [{ description: "Linen replacement and room amenities", amount: 24680, gl: "Rooms Operating Supplies", variance: "Volume variance" }],
    comments: [{ user: "Mike Johnson", text: "Tie variance to occupancy report before payment readiness.", status: "Open" }],
    audit: [["May 9, 2026 2:08 PM", "PayLine AI", "Hospitality variance flagged", "Invoice amount exceeds occupied-room benchmark."], ["May 9, 2026 2:19 PM", "Mike Johnson", "Payment hold applied", "Awaiting occupancy support."]],
  },
];

const PILOT_QA_STORAGE_KEY = "assetline_pilot_qa_findings";
const ONBOARDING_STORAGE_KEY = "assetline_onboarding_setup";
const GETTING_STARTED_COLLAPSED_KEY = "assetline_getting_started_collapsed";
const SAVED_VIEWS_STORAGE_KEY = "assetline_saved_views";
const RECENT_RECORDS_STORAGE_KEY = "assetline_recent_records";
const HIDDEN_DEMO_LEASES_STORAGE_KEY = "assetline_hidden_demo_assets";

function pilotQaScenarios() {
  return [
    {
      key: "lease_upload",
      label: "Invoice Upload / Extraction",
      role: "Reviewer",
      launch: { view: "upload" },
      target: "New asset package reaches a clean review workspace.",
      steps: ["Upload invoice/support or create sample package", "Confirm extracted asset fields populate", "Confirm evidence and warnings are easy to understand"],
      success: "Reviewer can start fixed-asset review without spreadsheet cleanup or hidden blockers.",
    },
    {
      key: "review_submit",
      label: "Reviewer Review / Submit",
      role: "Reviewer",
      launch: { scenario: "review_ready" },
      target: "Reviewer marks evidence once, adds notes only where needed, and submits.",
      steps: ["Review critical fields", "Resolve weak evidence from linked checklist items", "Submit without duplicate certification"],
      success: "The control flow feels like one clear review, not repeated attestations.",
    },
    {
      key: "approval_packet",
      label: "Approver Packet",
      role: "Approver",
      launch: { scenario: "pending_approval" },
      target: "Approver sees evidence, readiness, and decision options in one packet.",
      steps: ["Open pending approval", "Review traceability and warnings", "Approve or send back with a clear reason"],
      success: "Approver can make the two-person control decision quickly.",
    },
    {
      key: "amendment_change",
      label: "Capitalization Change Control",
      role: "Reviewer / Approver",
      launch: { scenario: "amendment_approval" },
      target: "Capitalization conclusion, useful-life impact, and workpaper support are clear.",
      steps: ["Analyze asset support", "Review capitalization and useful-life changes", "Confirm approver packet and workpaper support"],
      success: "Asset treatment impact is easy to inspect before approval.",
    },
    {
      key: "cam_reconciliation",
      label: "Depreciation Governance",
      role: "Reviewer",
      launch: { scenario: "cam_reconciliation" },
      target: "Useful-life policy, depreciation support, exceptions, and JE support tie together.",
      steps: ["Select property", "Review depreciation support", "Confirm governance status and export readiness"],
      success: "Reviewer can explain depreciation support without leaving AssetLine.",
    },
    {
      key: "exports_records",
      label: "Exports / Locked Record",
      role: "Reviewer / Approver",
      launch: { scenario: "approved_locked" },
      target: "Approved records and exports are complete and professionally formatted.",
      steps: ["Open locked record", "Download package or workpaper", "Confirm documents, audit log, and schedules are available"],
      success: "Customer can leave the pilot with polished audit-ready artifacts.",
    },
  ];
}

function defaultPilotQaFindings() {
  return Object.fromEntries(pilotQaScenarios().map((scenario) => [scenario.key, {
    status: "Not Run",
    severity: "Follow-up",
    note: "",
    updatedAt: "",
  }]));
}

function loadPilotQaFindings() {
  try {
    return { ...defaultPilotQaFindings(), ...(JSON.parse(localStorage.getItem(PILOT_QA_STORAGE_KEY) || "{}") || {}) };
  } catch {
    return defaultPilotQaFindings();
  }
}

function savePilotQaFindings(findings) {
  localStorage.setItem(PILOT_QA_STORAGE_KEY, JSON.stringify(findings));
}

function defaultOnboardingSetup() {
  return {
    companyName: "Customer Portfolio",
    primaryContact: "",
    accountingOwner: "Property Accounting",
    targetGoLive: "",
    camDefaultBasis: "property_rsf",
    camVacancyTreatment: "landlord_absorbs",
    exportLeasePackage: true,
    exportAmendmentWorkpaper: true,
    exportCamWorkbook: true,
    exportEvidenceTraceability: true,
    exportPilotFindings: true,
    userGuideNeeded: true,
  };
}

function loadOnboardingSetup() {
  try {
    return { ...defaultOnboardingSetup(), ...(JSON.parse(localStorage.getItem(ONBOARDING_STORAGE_KEY) || "{}") || {}) };
  } catch {
    return defaultOnboardingSetup();
  }
}

function saveOnboardingSetup(setup) {
  localStorage.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify(setup));
}

function defaultSavedViews() {
  return { portfolio: [], reports: [] };
}

function loadSavedViews() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED_VIEWS_STORAGE_KEY) || "{}") || {};
    return { ...defaultSavedViews(), ...saved };
  } catch {
    return defaultSavedViews();
  }
}

function saveSavedViews(savedViews) {
  localStorage.setItem(SAVED_VIEWS_STORAGE_KEY, JSON.stringify(savedViews));
}

function loadRecentRecords() {
  try {
    return JSON.parse(localStorage.getItem(RECENT_RECORDS_STORAGE_KEY) || "[]").filter((item) => item?.id).slice(0, 6);
  } catch {
    return [];
  }
}

function saveRecentRecords(records) {
  localStorage.setItem(RECENT_RECORDS_STORAGE_KEY, JSON.stringify(records.slice(0, 6)));
}

function loadHiddenDemoLeases() {
  try {
    return JSON.parse(localStorage.getItem(HIDDEN_DEMO_LEASES_STORAGE_KEY) || "[]").filter(Boolean);
  } catch {
    return [];
  }
}

function saveHiddenDemoLeases(hiddenIds) {
  localStorage.setItem(HIDDEN_DEMO_LEASES_STORAGE_KEY, JSON.stringify([...new Set(hiddenIds.filter(Boolean))]));
}

function loadPaylinePilotState() {
  try {
    const saved = JSON.parse(localStorage.getItem(PAYLINE_PILOT_STORAGE_KEY) || "{}") || {};
    return {
      paylineScenarioInvoices: Array.isArray(saved.paylineScenarioInvoices) ? saved.paylineScenarioInvoices : [],
      paylineScenarioReviews: saved.paylineScenarioReviews || {},
      paylineInvoiceOverrides: saved.paylineInvoiceOverrides || {},
      paylineCodingDrafts: saved.paylineCodingDrafts || {},
      paylineCodingStatus: saved.paylineCodingStatus || {},
      paylineExtractionRuns: Array.isArray(saved.paylineExtractionRuns) ? saved.paylineExtractionRuns : [],
      paylineRole: saved.paylineRole || "Property Accountant",
      paylineApprovalDecisionNotes: saved.paylineApprovalDecisionNotes || {},
      selectedPaylineInvoiceId: saved.selectedPaylineInvoiceId || "PAY-1001",
      paylineAuditFilter: saved.paylineAuditFilter || "",
    };
  } catch {
    return {};
  }
}

function savePaylinePilotState(nextState) {
  const payload = {
    paylineScenarioInvoices: nextState.paylineScenarioInvoices || [],
    paylineScenarioReviews: nextState.paylineScenarioReviews || {},
    paylineInvoiceOverrides: nextState.paylineInvoiceOverrides || {},
    paylineCodingDrafts: nextState.paylineCodingDrafts || {},
    paylineCodingStatus: nextState.paylineCodingStatus || {},
    paylineExtractionRuns: nextState.paylineExtractionRuns || [],
    paylineRole: nextState.paylineRole || "Property Accountant",
    paylineApprovalDecisionNotes: nextState.paylineApprovalDecisionNotes || {},
    selectedPaylineInvoiceId: nextState.selectedPaylineInvoiceId || "PAY-1001",
    paylineAuditFilter: nextState.paylineAuditFilter || "",
  };
  localStorage.setItem(PAYLINE_PILOT_STORAGE_KEY, JSON.stringify(payload));
}

const initialState = {
  view: "dashboard",
  authStatus: "checking",
  sessionToken: localStorage.getItem("loanline_session") || localStorage.getItem("leaseline_session") || "",
  loginDraft: {
    email: "sarah.smith@example.com",
    password: "",
  },
  role: "Reviewer",
  user: "Sarah Smith",
  recordTab: "summary",
  adminTab: "setup",
  guideTopic: "reviewer",
  guidePanelOpen: false,
  sidebarCollapsed: localStorage.getItem(SIDEBAR_COLLAPSED_KEY)
    ? localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true"
    : window.matchMedia("(max-width: 1180px)").matches,
  selectedDocumentId: "",
  comparisonChangedOnly: true,
  comparisonNotes: {},
  comparisonReviewDrafts: {},
  camProperty: "",
  camYear: "2026",
  camPoolAmount: "250,000",
  camAllocationBasis: "property_rsf",
  camVacancyTreatment: "landlord_absorbs",
  camTreatmentDrafts: {},
  camStep: "property",
  camDrawer: null,
  activeCamEvidenceKey: "",
  evidenceFilter: "all",
  activeEvidenceSupportKey: "",
  evidenceSupportComment: "",
  camCategories: [
    { category: "Gross Asset Cost", budget: "920,000", amount: "964,500", excluded: "0", note: "Cost-basis support uploaded from approved invoices and asset register detail." },
    { category: "Monthly Depreciation", budget: "540,000", amount: "552,800", excluded: "0", note: "Depreciation support tied to current useful-life policy and in-service dates." },
    { category: "Net Book Value", budget: "12,000,000", amount: "12,450,000", excluded: "0", note: "NBV support ties accumulated depreciation to the fixed asset register." },
    { category: "CIP / Reserves", budget: "600,000", amount: "640,000", excluded: "35,000", note: "CIP normalization and reserve items remain flagged for reviewer support." },
    { category: "Asset Population", budget: "85", amount: "88", excluded: "0", note: "Population support comes from property asset rollforward and management report." },
    { category: "Reporting Package", budget: "1", amount: "1", excluded: "0", note: "Asset accounting checklist includes register, depreciation, JE support, evidence, and approval history." },
  ],
  activeReviewCommentKey: "",
  activeComparisonCommentKey: "",
  commandPaletteOpen: false,
  commandQuery: "",
  notificationsOpen: false,
  approvalDecisionMode: "",
  showDemoActions: false,
  scheduleRows: "all",
  tableDensity: "comfortable",
  monthFilter: "",
  rentStepsExpanded: false,
  selectedEvidenceIndex: 0,
  selectedAmendmentEvidenceIndex: 0,
  activeLeaseId: "L-1044",
  leaseCollection: [],
  properties: [],
  adminUsers: [],
  approvalRules: [],
  demoScenarios: [],
  demoReadiness: null,
  demoQa: null,
  demoResetSummary: null,
  hiddenDemoLeaseIds: loadHiddenDemoLeases(),
  systemReadiness: null,
  pilotQaFindings: loadPilotQaFindings(),
  onboardingSetup: loadOnboardingSetup(),
  activeDemoScenario: null,
  activeDemoPreset: "executive",
  demoGuideDismissed: false,
  demoCompletion: null,
  customerMode: localStorage.getItem("leaseline_customer_mode") === "true",
  gettingStartedCollapsed: localStorage.getItem(GETTING_STARTED_COLLAPSED_KEY)
    ? localStorage.getItem(GETTING_STARTED_COLLAPSED_KEY) === "true"
    : true,
  taskQueueFilter: "all",
  paylineQueueFilters: {
    search: "",
    status: "",
    exception: "",
    due: "",
    property: "",
    vendor: "",
  },
  paylineScenarioInvoices: [],
  paylineScenarioReviews: {},
  paylineRole: "Property Accountant",
  paylineSelectedInvoices: [],
  selectedPaylineInvoiceId: "PAY-1001",
  paylineInvoiceOverrides: {},
  paylineCodingDrafts: {},
  paylineCodingStatus: {},
  paylineExtractionRuns: [],
  paylineCommentDraft: "",
  paylineApprovalDecisionNotes: {},
  paylineAuditFilter: "",
  selectedPaylineVendorId: "V-001",
  paylineIntegrationNotice: "",
  paylineIntegrationNoticeInvoiceId: "",
  paylineFixtureCatalog: [],
  selectedPaylineFixtureIndex: 0,
  paylineFixtureStatus: "Not loaded",
  paylineUploadedFixture: null,
  paylineFixtureMatchDecisions: {},
  recordlineFilters: {
    search: "",
    entity: "",
    property: "",
    status: "",
    source: "",
  },
  recordlineDrawer: null,
  recordlineGovernance: null,
  recordlineGovernanceStatus: "demo",
  recordlineGovernanceMessage: "",
  recordlineProduction: null,
  recordlineProductionStatus: "demo",
  recordlineProductionMessage: "",
  ...loadPaylinePilotState(),
  workspaceTab: "terms",
  evidenceDrawerOpen: false,
  presenterMode: false,
  presenterHidden: false,
  demoRecapOpen: false,
  extractionManualMode: false,
  adminDraft: {
    fullName: "",
    email: "",
    role: "Reviewer",
    title: "",
    active: true,
    propertyName: "",
    propertyRsf: "",
    propertyAddress: "",
  },
  dataStatus: "idle",
  assetPackages: [],
  selectedAssetRegisterId: "",
  portfolioFilters: {
    search: "",
    property: "",
    category: "",
    status: "",
    vendor: "",
    inServiceFrom: "",
    inServiceTo: "",
    threshold: "",
    reviewer: "",
    approver: "",
    locked: "",
  },
  reportFilters: {
    property: "",
    status: "",
    reviewer: "",
    approver: "",
    locked: "",
    expirationFrom: "",
    expirationTo: "",
  },
  reportStep: "scope",
  reportDrawer: null,
  savedViews: loadSavedViews(),
  recentRecords: loadRecentRecords(),
  backendLeaseId: null,
  apiStatus: "idle",
  apiMessage: "",
  certificationOpen: false,
  submittedChecklist: [],
  reviewChecklist: [],
  approvalNotes: "",
  sendBackReason: "",
  approvalStep: "packet",
  approvalDrawer: null,
  amendment: {
    fileName: "",
    status: "idle",
    message: "",
    analysis: null,
    pendingVersion: false,
    pendingFromVersion: null,
    pendingToVersion: null,
    pendingUseDemo: false,
    userAction: "",
    overrideReason: "",
  },
  amendmentStep: "analyze",
  amendmentDrawer: null,
  selectedProperty: "Greenwood Plaza",
  upload: {
    property: "",
    tenant: "",
    fileName: "",
    hasFile: false,
    pdfUrl: "",
  },
  lease: {
    id: "L-1044",
    tenant: "ABC Retail LLC",
    property: "Greenwood Plaza",
    suite: "120",
    type: "Modified Gross",
    rsf: "14,500",
    status: "Review Needed",
    locked: false,
    uploadedBy: "Chris Lee",
    reviewer: "Sarah Smith",
    approver: "Mike Johnson",
    version: "1.0",
    versions: [
      { version_no: 1, version_type: "Original Loan Agreement", status: "Approved & Locked", document_name: "Executed Loan Agreement.pdf", created_at: "Apr 24, 2025 10:12 AM" },
    ],
    leaseCommencement: "01/01/2025",
    rentCommencement: "02/01/2025",
    expiration: "01/31/2030",
    rentEscalation: "3% annually",
    freeRent: "1 month",
    camTerms: {
      cam_eligible: "Needs Review",
      allocation_basis: "Property-level assets",
      vacancy_treatment: "Landlord absorbs vacancy",
      admin_fee: "",
      cap_or_limit: "",
      exclusions: "",
      gross_up: "",
      audit_rights: "",
      source_page: "",
      source_clause: "",
      confidence: "Needs Review",
    },
    rentSteps: [
      { start: "02/01/2025", end: "12/31/2025", rent: 8000 },
      { start: "01/01/2026", end: "12/31/2026", rent: 8240 },
      { start: "01/01/2027", end: "12/31/2027", rent: 8487.2 },
      { start: "01/01/2028", end: "12/31/2028", rent: 8741.82 },
      { start: "01/01/2029", end: "12/31/2029", rent: 9004.07 },
      { start: "01/01/2030", end: "01/31/2030", rent: 9274.19 },
    ],
    fieldReviews: defaultFieldReviews(),
    documents: [],
  },
  changes: [
    { label: "Rent Commencement Date", detail: "02/01/2025 was 01/01/2025", tone: "ok" },
    { label: "Free Rent Period", detail: "1 month, no change", tone: "ok" },
    { label: "Base Rent (Starting)", detail: "$8,000.00, no change", tone: "ok" },
  ],
  audit: [
    ["Apr 24, 2025 9:10 AM", "Chris Lee", "Uploaded Asset Support", "Original invoice and asset support uploaded"],
    ["Apr 24, 2025 9:14 AM", "System (AI)", "Draft Created", "AI extraction completed"],
    ["Apr 24, 2025 10:05 AM", "Sarah Smith", "Reviewed", "Submitted for approval"],
    ["Apr 24, 2025 10:12 AM", "Mike Johnson", "Approved", "Version 1.0 approved"],
    ["May 1, 2025 2:18 PM", "Chris Lee", "Change Requested", "Amendment uploaded"],
    ["May 1, 2025 2:35 PM", "Mike Johnson", "Change Authorized", "Authorized revision"],
    ["May 1, 2025 3:02 PM", "Chris Lee", "Schedule Updated", "Version 2.0 prepared"],
    ["May 1, 2025 3:45 PM", "Mike Johnson", "Approved", "Version 2.0 approved"],
  ],
};

let state = structuredClone(initialState);
const editBaselines = new Map();

const app = document.querySelector("#app");

function paylineVisibleHtml(markup) {
  const protectedMarkup = markup
    .replaceAll("./assets/brand/", "__PAYLINE_BRAND_ASSET__/")
    .replaceAll("/assets/brand/", "__PAYLINE_ROOT_BRAND_ASSET__/")
    .replaceAll('data-payline-handoff="AssetLine"', 'data-payline-handoff="__PAYLINE_ASSETLINE_TARGET__"')
    .replaceAll('data-payline-handoff="LoanLine"', 'data-payline-handoff="__PAYLINE_LOANLINE_TARGET__"')
    .replaceAll('data-payline-handoff="LeaseLine"', 'data-payline-handoff="__PAYLINE_LEASELINE_TARGET__"')
    .replaceAll("Send to AssetLine", "Send to __PAYLINE_ASSETLINE_LABEL__")
    .replaceAll("Send to LoanLine", "Send to __PAYLINE_LOANLINE_LABEL__")
    .replaceAll("Send to LeaseLine", "Send to __PAYLINE_LEASELINE_LABEL__")
    .replaceAll("AssetLine handoff", "__PAYLINE_ASSETLINE_LABEL__ handoff")
    .replaceAll("LoanLine handoff", "__PAYLINE_LOANLINE_LABEL__ handoff")
    .replaceAll("LeaseLine handoff", "__PAYLINE_LEASELINE_LABEL__ handoff");
  const replacements = [
    [/\bLoanLine\b/g, "PayLine"],
    [/\bLeaseLine\b/g, "PayLine"],
    [/\bAssetLine\b/g, "PayLine"],
    [/\bAsset Line\b/g, "PayLine"],
    [/\basset line\b/g, "PayLine"],
    [/\bFixed Asset Workflow\b/g, "Invoice Workflow"],
    [/\bfixed asset workflow\b/g, "invoice workflow"],
    [/\bFixed Asset Register\b/g, "Vendor Invoice Register"],
    [/\bfixed asset register\b/g, "vendor invoice register"],
    [/\bAsset Register\b/g, "Invoice Queue"],
    [/\basset register\b/g, "invoice queue"],
    [/\bAsset Dashboard\b/g, "AP Dashboard"],
    [/\basset dashboard\b/g, "AP dashboard"],
    [/\bAsset Workspace\b/g, "Invoice Workspace"],
    [/\basset workspace\b/g, "invoice workspace"],
    [/\bAsset Intake\b/g, "Invoice Intake"],
    [/\basset intake\b/g, "invoice intake"],
    [/\bAsset Package\b/g, "Invoice Package"],
    [/\basset package\b/g, "invoice package"],
    [/\bAsset packages\b/g, "Invoice packages"],
    [/\basset packages\b/g, "invoice packages"],
    [/\bAsset Reporting\b/g, "AP Reporting"],
    [/\bAsset Reports\b/g, "AP Reports"],
    [/\bAsset Readiness\b/g, "Payment Readiness"],
    [/\bAsset Evidence\b/g, "Invoice Support"],
    [/\basset evidence\b/g, "invoice support"],
    [/\bAsset Fields\b/g, "Invoice Fields"],
    [/\bAsset Record\b/g, "Invoice Record"],
    [/\basset record\b/g, "invoice record"],
    [/\bAsset records\b/g, "Invoice records"],
    [/\basset records\b/g, "invoice records"],
    [/\bAsset Support\b/g, "Invoice Support"],
    [/\basset support\b/g, "invoice support"],
    [/\bAsset Accounting\b/g, "AP Accounting"],
    [/\basset accounting\b/g, "AP accounting"],
    [/\bAsset Governance\b/g, "AP Governance"],
    [/\basset governance\b/g, "AP governance"],
    [/\bAssets\b/g, "Invoices"],
    [/\bassets\b/g, "invoices"],
    [/\bAsset\b/g, "Invoice"],
    [/\basset\b/g, "invoice"],
    [/\bCapitalization Review\b/g, "Invoice Coding Review"],
    [/\bcapitalization review\b/g, "invoice coding review"],
    [/\bCapitalization Recommendation\b/g, "Coding Recommendation"],
    [/\bcapitalization recommendation\b/g, "coding recommendation"],
    [/\bCapitalization\b/g, "Coding"],
    [/\bcapitalization\b/g, "coding"],
    [/\bDepreciation Governance\b/g, "Payment Readiness"],
    [/\bDepreciation Support\b/g, "Invoice Matching"],
    [/\bDepreciation Review\b/g, "Matching Review"],
    [/\bDepreciation Schedule\b/g, "Approval Timeline"],
    [/\bDepreciation Package\b/g, "Payment Readiness Package"],
    [/\bdepreciation package\b/g, "payment readiness package"],
    [/\bDepreciation\b/g, "Matching"],
    [/\bdepreciation\b/g, "matching"],
    [/\bAccumulated Matching\b/g, "Approval History"],
    [/\baccumulated matching\b/g, "approval history"],
    [/\bUseful Life \/ Method \/ Convention\b/g, "Service Period / GL / Property"],
    [/\buseful life \/ method \/ convention\b/g, "service period / GL / property"],
    [/\bUseful Life End\b/g, "Due Date"],
    [/\buseful life end\b/g, "due date"],
    [/\bUseful Life\b/g, "Service Period"],
    [/\buseful life\b/g, "service period"],
    [/\bIn-Service Date\b/g, "Service Period Start"],
    [/\bin-service date\b/g, "service period start"],
    [/\bplaced in service\b/g, "approved for payment readiness"],
    [/\bPlaced-in-service\b/g, "Payment-readiness"],
    [/\bCIP\b/g, "Capex"],
    [/\bDisposal\b/g, "Exception"],
    [/\bdisposal\b/g, "exception"],
    [/\bimpairment\b/g, "vendor risk"],
    [/\bOrigination Date\b/g, "Invoice Date"],
    [/\borigination date\b/g, "invoice date"],
    [/\bMaturity Date\b/g, "Due Date"],
    [/\bmaturity date\b/g, "due date"],
    [/\bInterest Rate\b/g, "Invoice Rate"],
    [/\binterest rate\b/g, "invoice rate"],
    [/\bRate \/ Spread Terms\b/g, "Service Period / GL / Property"],
    [/\brate \/ spread terms\b/g, "service period / GL / property"],
    [/\bRate Type\b/g, "Invoice Type"],
    [/\brate type\b/g, "invoice type"],
    [/\bFirst Payment Date\b/g, "Due Date"],
    [/\bSOFR\b/g, "PO Match"],
    [/\bSpread\b/g, "Service Period"],
    [/\bspread\b/g, "service period"],
    [/\bCap Rate\b/g, "Approval Threshold"],
    [/\bcap rate\b/g, "approval threshold"],
    [/\bCaps \/ Limits\b/g, "PO / Contract Support"],
    [/\bcap\/floor\b/g, "policy threshold"],
    [/\bCap \/ Floor\b/g, "Policy Threshold"],
    [/\bFloor\b/g, "Threshold"],
    [/\bfloor\b/g, "threshold"],
    [/\bRate Reset\b/g, "Policy Review"],
    [/\brate reset\b/g, "policy review"],
    [/\bDSCR\b/g, "Coverage"],
    [/\bLTV\b/g, "Cost Basis"],
    [/\bDebt Yield\b/g, "NBV Yield"],
    [/\bPromissory Note\b/g, "Asset Support"],
    [/\bpromissory note\b/g, "asset support"],
    [/\bDeferred Financing Costs\b/g, "Capitalized Direct Costs"],
    [/\bdeferred financing costs\b/g, "capitalized direct costs"],
    [/\bDebt Command Center\b/g, "AP Command Center"],
    [/\bPortfolio Debt\b/g, "Invoice Queue"],
    [/\bDebt Reporting\b/g, "AP Reporting"],
    [/\bDebt Reports\b/g, "AP Reports"],
    [/\bDebt Readiness\b/g, "Payment Readiness"],
    [/\bDebt Package\b/g, "Invoice Package"],
    [/\bDebt package\b/g, "invoice package"],
    [/\bdebt package\b/g, "invoice package"],
    [/\bDebt packages\b/g, "Invoice packages"],
    [/\bdebt packages\b/g, "invoice packages"],
    [/\bLoan Agreement Upload \/ Extraction\b/g, "Invoice Upload / Extraction"],
    [/\bUpload Loan Agreement\b/g, "Upload Invoice"],
    [/\bUpload Loan\b/g, "Upload Invoice"],
    [/\bLoan Intake\b/g, "Invoice Intake"],
    [/\bNew Loan Intake\b/g, "New Invoice Intake"],
    [/\bLoan Terms Review\b/g, "Invoice Coding Review"],
    [/\bConfirm Loan Terms\b/g, "Confirm Invoice Coding"],
    [/\bLoan Terms\b/g, "Invoice Fields"],
    [/\bLoan Evidence\b/g, "Invoice Support"],
    [/\bloan evidence\b/g, "invoice support"],
    [/\bLoan Record\b/g, "Invoice Record"],
    [/\bloan record\b/g, "invoice record"],
    [/\bLoan records\b/g, "Invoice records"],
    [/\bloan records\b/g, "invoice records"],
    [/\bLoans\b/g, "Invoices"],
    [/\bloans\b/g, "invoices"],
    [/\bLoan\b/g, "Invoice"],
    [/\bloan\b/g, "invoice"],
    [/\bBorrowers\b/g, "Properties / Entities"],
    [/\bBorrower\b/g, "Property / Entity"],
    [/\bborrower\b/g, "property/entity"],
    [/\bLenders\b/g, "Vendors"],
    [/\bLender\b/g, "Vendor"],
    [/\blender\b/g, "vendor"],
    [/\bCovenant Compliance\b/g, "Depreciation Support"],
    [/\bCovenant Testing\b/g, "Depreciation Review"],
    [/\bCovenant Inputs\b/g, "Useful Life Inputs"],
    [/\bCovenant Support\b/g, "Asset Support"],
    [/\bCovenant Status\b/g, "Depreciation Status"],
    [/\bCovenant Exceptions\b/g, "Asset Support Exceptions"],
    [/\bCovenants \/ Reserves\b/g, "Useful Life / Policy"],
    [/\bCovenants\b/g, "Policy Checks"],
    [/\bcovenants\b/g, "policy checks"],
    [/\bCovenant\b/g, "Policy Check"],
    [/\bcovenant\b/g, "policy check"],
    [/\bDebt Amortization Schedule\b/g, "Depreciation Schedule"],
    [/\bDebt Amortization\b/g, "Depreciation"],
    [/\bFull Debt Amortization Schedule\b/g, "Full Depreciation Schedule"],
    [/\bamortization\b/g, "depreciation"],
    [/\bAmortization\b/g, "Depreciation"],
    [/\bASC 470 Decision\b/g, "Capitalization Decision"],
    [/\bASC 470\b/g, "Capitalization Review"],
    [/\bModification Workpaper\b/g, "Capitalization Workpaper"],
    [/\bModification approval packet\b/g, "Capitalization approval packet"],
    [/\bAmendment approval packet\b/g, "Capitalization approval packet"],
    [/\bApprover Amendment Packet\b/g, "Approver Capitalization Packet"],
    [/\bAmendment Readiness\b/g, "Capitalization Readiness"],
    [/\bModification Analysis\b/g, "Capitalization Review"],
    [/\bModification Change Control\b/g, "Asset Change Control"],
    [/\bModification Actions\b/g, "Asset Change Actions"],
    [/\bModification Package\b/g, "Asset Change Package"],
    [/\bModification package\b/g, "Asset change package"],
    [/\bModifications\b/g, "Asset Changes"],
    [/\bmodifications\b/g, "asset changes"],
    [/\bModification\b/g, "Asset Change"],
    [/\bmodification\b/g, "asset change"],
    [/\bDebt Service\b/g, "Depreciation Expense"],
    [/\bdebt service\b/g, "depreciation expense"],
    [/\bDebt\b/g, "Invoice"],
    [/\bdebt\b/g, "invoice"],
    [/\bMaturity\b/g, "Due Date"],
    [/\bmaturity\b/g, "due date"],
    [/\bPrincipal\b/g, "Gross Cost"],
    [/\bprincipal\b/g, "gross cost"],
    [/\bInterest\b/g, "Depreciation"],
    [/\binterest\b/g, "depreciation"],
    [/\bRefinancing\b/g, "Reclassification"],
    [/\brefinancing\b/g, "reclassification"],
    [/\bTenant CAM Allocation\b/g, "CAM Recovery Allocation"],
    [/\bCAM Reconciliation\b/g, "CAM Recovery Review"],
    [/\bCAM Guide\b/g, "CAM Recovery Guide"],
    [/\bCAM workbook\b/g, "CAM recovery workbook"],
    [/\bCAM Workbook\b/g, "CAM Recovery Workbook"],
    [/\bCAM & Close\b/g, "CAM Recovery & Export"],
    [/\bCAM\b/g, "CAM"],
    [/\blease package\b/g, "invoice package"],
    [/\bLease package\b/g, "Invoice package"],
    [/\bFull Lease Package\b/g, "Full Invoice Package"],
    [/\bleases\b/g, "invoices"],
    [/\bLeases\b/g, "Invoices"],
    [/\blease\b/g, "invoice"],
    [/\bLease\b/g, "Invoice"],
  ];
  return replacements
    .reduce((html, [pattern, replacement]) => html.replace(pattern, replacement), protectedMarkup)
    .replaceAll("__PAYLINE_BRAND_ASSET__/", "./assets/brand/")
    .replaceAll("__PAYLINE_ROOT_BRAND_ASSET__/", "/assets/brand/")
    .replaceAll("__PAYLINE_ASSETLINE_TARGET__", "AssetLine")
    .replaceAll("__PAYLINE_LOANLINE_TARGET__", "LoanLine")
    .replaceAll("__PAYLINE_LEASELINE_TARGET__", "LeaseLine")
    .replaceAll("__PAYLINE_ASSETLINE_LABEL__", "AssetLine")
    .replaceAll("__PAYLINE_LOANLINE_LABEL__", "LoanLine")
    .replaceAll("__PAYLINE_LEASELINE_LABEL__", "LeaseLine");
}

function assetPackageFromApi(payload = {}) {
  const asset = payload.asset_register?.[0] || {};
  const summary = payload.asset_register_summary || {};
  const classification = payload.classification || {};
  const extraction = payload.extraction || {};
  const fields = extraction.fields || {};
  const schedule = payload.depreciation_schedule || payload.asset_register?.flatMap((item) => item.depreciation_rows || []) || [];
  const usefulLifeYears = asset.useful_life_years || classification.policy?.useful_life_years || "";
  const inServiceDate = parseDate(asset.in_service_date || fields.likely_in_service_date?.value || "");
  const usefulLifeEnd = inServiceDate && usefulLifeYears
    ? `${String(inServiceDate.getMonth() + 1).padStart(2, "0")}/${String(inServiceDate.getDate()).padStart(2, "0")}/${inServiceDate.getFullYear() + Number(usefulLifeYears)}`
    : "";
  const depreciationMethod = asset.depreciation_method || classification.depreciation_method || "Straight-line";
  const convention = asset.convention || classification.convention || "Mid-month";
  return {
    id: payload.package_number || `AL-${String(payload.id || "").padStart(4, "0")}`,
    tenant: asset.asset_description || fields.asset_description?.value || "Fixed Asset Package",
    property: asset.property_entity || fields.property_entity?.value || "Property / Entity",
    suite: asset.vendor || fields.vendor?.value || "",
    type: classification.asset_category || asset.category || "Needs Review",
    rsf: summary.gross_cost || asset.gross_cost || 0,
    leaseCommencement: asset.invoice_date || fields.invoice_date?.value || "",
    rentCommencement: asset.in_service_date || fields.likely_in_service_date?.value || "",
    expiration: usefulLifeEnd,
    rentEscalation: [usefulLifeYears ? `${usefulLifeYears} years` : "", depreciationMethod, convention].filter(Boolean).join(" | "),
    freeRent: classification.capitalization_treatment || fields.capitalization_vs_expense_recommendation?.value || "Needs Review",
    rentSteps: schedule.slice(0, 12).map((row) => ({
      start: row.period || "",
      end: row.period || "",
      rent: Number(row.monthly_depreciation || 0),
    })),
    loanTerms: {
      product_domain: "assetline",
      asset_package_id: payload.id,
      asset_id: asset.asset_id,
      asset_category: classification.asset_category || asset.category,
      capitalization_treatment: classification.capitalization_treatment,
      useful_life_years: asset.useful_life_years || classification.policy?.useful_life_years,
      depreciation_method: asset.depreciation_method,
      convention: asset.convention,
      gross_cost: summary.gross_cost || asset.gross_cost,
      accumulated_depreciation: summary.accumulated_depreciation,
      net_book_value: summary.net_book_value,
      current_year_depreciation: summary.current_year_depreciation,
    },
    assetPackage: payload,
    backendSchedule: schedule,
    sourceEvidence: Object.entries(fields).map(([key, field]) => ({
      field,
      label: fieldLabelFromKey(key),
      value: field?.value || "",
      source_page: field?.source_page || "",
      source_clause: field?.source_clause || "",
      confidence: field?.confidence || "Needs Review",
      reasoning: field?.reasoning || "",
    })),
    status: payload.status || "Needs Review",
    reviewer: payload.reviewer_name || state.user,
    approver: payload.approver_name || "Mike Johnson",
    uploadedBy: payload.reviewer_name || state.user,
    fieldReviews: defaultFieldReviews(),
    documents: [],
    reviewSnapshot: {},
    intakeQuality: { status: "AssetLine package", score: 70 },
    locked: Boolean(payload.locked),
  };
}

function assetPackageSummaryFromApi(payload = {}) {
  const assetLease = assetPackageFromApi(payload);
  const route = assetLease.locked || assetLease.status === "Approved & Locked" ? "record" : "workspace";
  return {
    id: assetLease.id,
    backendId: payload.id,
    backendAssetPackageId: payload.id,
    tenant: assetLease.tenant,
    property: assetLease.property,
    suite: assetLease.suite,
    rsf: assetLease.rsf,
    version: "1.0",
    status: assetLease.status,
    dueDate: "Needs Review",
    reviewer: assetLease.reviewer,
    approver: assetLease.approver,
    uploader: assetLease.uploadedBy,
    route,
    locked: assetLease.locked,
    flags: ["AssetLine", "Capitalization", "Depreciation"],
    product_domain: "assetline",
  };
}

const money = (value) => {
  const normalized = Math.abs(Number(value) || 0) < 0.005 ? 0 : Number(value) || 0;
  return normalized.toLocaleString("en-US", { style: "currency", currency: "USD" });
};

function parseDate(value) {
  const [month, day, year] = String(value || "").split(/[/-]/).map(Number);
  if (!month || !day || !year) return null;
  const date = new Date(year, month - 1, day);
  return Number.isNaN(date.getTime()) ? null : date;
}

function toIsoDate(value) {
  const date = parseDate(value);
  if (!date) return "";
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function fromIsoDate(value) {
  const [year, month, day] = String(value || "").split("-").map(Number);
  return year && month && day ? `${String(month).padStart(2, "0")}/${String(day).padStart(2, "0")}/${year}` : "";
}

function normalizeDisplayDate(value) {
  const date = parseDate(value);
  if (!date) return value || "";
  return `${String(date.getMonth() + 1).padStart(2, "0")}/${String(date.getDate()).padStart(2, "0")}/${date.getFullYear()}`;
}

function formatMonth(date) {
  return date.toLocaleString("en-US", { month: "short", year: "numeric" });
}

function monthRange(start, end) {
  const months = [];
  const current = new Date(start.getFullYear(), start.getMonth(), 1);
  const final = new Date(end.getFullYear(), end.getMonth(), 1);
  while (current <= final) {
    months.push(new Date(current));
    current.setMonth(current.getMonth() + 1);
  }
  return months;
}

function scheduleFor(lease) {
  if (lease.loanTerms?.product_domain === "assetline" && Array.isArray(lease.backendSchedule) && lease.backendSchedule.length) {
    return lease.backendSchedule.map((row) => ({
      month: row.period || "",
      cash: cleanMoney(row.monthly_depreciation),
      gaap: cleanMoney(row.monthly_depreciation),
      deferred: cleanMoney(row.net_book_value),
      principal: cleanMoney(row.monthly_depreciation),
      interest: cleanMoney(row.accumulated_depreciation),
      endingBalance: cleanMoney(row.net_book_value),
      currentPortion: cleanMoney(row.monthly_depreciation),
      longTermDebt: cleanMoney(row.net_book_value),
      remainingLifeMonths: row.remaining_useful_life_months,
    }));
  }
  if (lease.loanTerms?.product_domain === "loanline" && Array.isArray(lease.backendSchedule) && lease.backendSchedule.length) {
    return lease.backendSchedule.map((row) => ({
      month: row.month || row.Month || "",
      cash: cleanMoney(row.payment),
      gaap: cleanMoney(row.interest),
      deferred: cleanMoney(row.ending_balance),
      principal: cleanMoney(row.principal),
      interest: cleanMoney(row.interest),
      endingBalance: cleanMoney(row.ending_balance),
      currentPortion: cleanMoney(row.current_portion),
      longTermDebt: cleanMoney(row.long_term_debt),
    }));
  }
  const start = parseDate(lease.leaseCommencement);
  const end = parseDate(lease.expiration);
  if (!start || !end || end < start) return [];

  const months = monthRange(start, end);
  const rows = months.map((month) => {
    const step = lease.rentSteps.find((item) => {
      const stepStart = parseDate(item.start);
      const stepEnd = parseDate(item.end);
      return stepStart && stepEnd && stepStart <= month && month <= stepEnd;
    });
    return { month, cash: step ? Number(step.rent) : 0 };
  });
  const totalCash = rows.reduce((sum, row) => sum + row.cash, 0);
  const gaap = rows.length ? totalCash / rows.length : 0;
  let deferred = 0;
  return rows.map((row) => {
    deferred += gaap - row.cash;
    return { month: formatMonth(row.month), cash: cleanMoney(row.cash), gaap: cleanMoney(gaap), deferred: cleanMoney(deferred) };
  });
}

function scheduleSummaryFromRows(rows) {
  const totalCash = rows.reduce((sum, row) => sum + row.cash, 0);
  return {
    months: rows.length,
    total_cash: totalCash,
    avg_gaap: rows[0]?.gaap || 0,
    ending_deferred: rows.at(-1)?.deferred || 0,
  };
}

function cleanMoney(value) {
  const rounded = Math.round((Number(value) || 0) * 100) / 100;
  return Object.is(rounded, -0) || Math.abs(rounded) < 0.005 ? 0 : rounded;
}

function isLoanRecord(lease = state.lease) {
  return lease?.loanTerms?.product_domain === "loanline" || String(lease?.id || "").startsWith("LN-");
}

function isAssetLineRecord(lease = state.lease) {
  return lease?.loanTerms?.product_domain === "assetline" || String(lease?.id || "").startsWith("AL-");
}

function validateLease(lease) {
  if (isLoanRecord(lease) || isAssetLineRecord(lease)) {
    const warnings = [];
    const origination = parseDate(lease.leaseCommencement);
    const firstPayment = parseDate(lease.rentCommencement);
    const maturity = parseDate(lease.expiration);
    if (!origination) warnings.push("Invoice date is missing or invalid. Confirm the supported purchase date.");
    if (!firstPayment) warnings.push("In-service date is missing or invalid. Confirm when depreciation should begin.");
    if (!maturity) warnings.push("Useful life end date is missing or invalid. Confirm the policy-supported life.");
    if (origination && maturity && maturity < origination) warnings.push("Useful life end cannot be before the invoice date.");
    if (firstPayment && maturity && firstPayment > maturity) warnings.push("In-service date cannot be after useful life end.");
    return warnings;
  }
  const warnings = [];
  const leaseStart = parseDate(lease.leaseCommencement);
  const rentStart = parseDate(lease.rentCommencement);
  const end = parseDate(lease.expiration);
  if (!leaseStart) warnings.push("Invoice date is missing or invalid. Confirm the supported purchase date.");
  if (!rentStart) warnings.push("In-service date is missing or invalid. Confirm when depreciation should begin.");
  if (!end) warnings.push("Useful life end date is missing or invalid. Confirm the policy-supported life.");
  if (leaseStart && rentStart && rentStart < leaseStart) {
    warnings.push("In-service date is before invoice date. This can be valid, but should be reviewed.");
  }
  if (leaseStart && end && end < leaseStart) {
    warnings.push("Useful life end is before invoice date. Confirm date entry.");
  }
  if (rentStart && end && rentStart > end) {
    warnings.push("In-service date cannot be after useful life end. Correct this before submitting.");
  }
  if (!lease.rentSteps.length) warnings.push("No depreciation rows entered. Schedule cannot be supported.");
  lease.rentSteps.forEach((step, index) => {
    const start = parseDate(step.start);
    const stepEnd = parseDate(step.end);
    if (!start || !stepEnd) warnings.push(`Depreciation row ${index + 1} is missing or has an invalid date.`);
    if (start && end && start > end) warnings.push(`Depreciation row ${index + 1} starts after useful life end.`);
    if (stepEnd && leaseStart && stepEnd < leaseStart) warnings.push(`Depreciation row ${index + 1} ends before invoice date.`);
    if ((Number(step.rent) || 0) < 0) warnings.push(`Depreciation row ${index + 1} has negative monthly depreciation.`);
  });
  warnings.push(...rentStepCoverageWarnings(lease));
  return warnings;
}

function blockingLeaseErrors(lease) {
  if (isLoanRecord(lease) || isAssetLineRecord(lease)) {
    const errors = [];
    const origination = parseDate(lease.leaseCommencement);
    const firstPayment = parseDate(lease.rentCommencement);
    const maturity = parseDate(lease.expiration);
    if (origination && maturity && maturity < origination) errors.push("Useful life end cannot be before invoice date.");
    if (firstPayment && maturity && firstPayment > maturity) errors.push("In-service date cannot be after useful life end.");
    return errors;
  }
  const errors = [];
  const leaseStart = parseDate(lease.leaseCommencement);
  const rentStart = parseDate(lease.rentCommencement);
  const end = parseDate(lease.expiration);
  if (leaseStart && end && end < leaseStart) errors.push("Useful life end cannot be before invoice date.");
  if (rentStart && end && rentStart > end) errors.push("In-service date cannot be after useful life end.");
  lease.rentSteps.forEach((step, index) => {
    const start = parseDate(step.start);
    const stepEnd = parseDate(step.end);
    if (start && stepEnd && stepEnd < start) errors.push(`Depreciation row ${index + 1} cannot end before it starts.`);
    if (start && end && start > end) errors.push(`Depreciation row ${index + 1} cannot start after useful life end.`);
    if (stepEnd && leaseStart && stepEnd < leaseStart) errors.push(`Depreciation row ${index + 1} cannot end before invoice date.`);
  });
  return errors;
}

function rentStepCoverageWarnings(lease) {
  const warnings = [];
  const leaseStart = parseDate(lease.leaseCommencement);
  const leaseEnd = parseDate(lease.expiration);
  const validSteps = lease.rentSteps
    .map((step, index) => ({ ...step, index, startDate: parseDate(step.start), endDate: parseDate(step.end), rent: Number(step.rent) || 0 }))
    .filter((step) => step.startDate && step.endDate && step.endDate >= step.startDate)
    .sort((a, b) => a.startDate - b.startDate);
  validSteps.forEach((step, index) => {
    const prior = validSteps[index - 1];
    if (prior && step.startDate <= prior.endDate) warnings.push(`Rent step ${step.index + 1} overlaps rent step ${prior.index + 1}. Confirm the rent periods do not double count cash rent.`);
    if (prior) {
      const expectedNext = new Date(prior.endDate.getFullYear(), prior.endDate.getMonth(), prior.endDate.getDate() + 1);
      if (step.startDate > expectedNext) warnings.push(`There is a gap between rent step ${prior.index + 1} and rent step ${step.index + 1}. Confirm whether this is free rent or missing rent.`);
    }
    if (step.rent === 0) warnings.push(`Rent step ${step.index + 1} has $0.00 monthly rent. Confirm this is intentional free rent.`);
  });
  if (leaseStart && leaseEnd && validSteps.length) {
    if (validSteps[0].startDate > leaseStart) warnings.push("Base rent schedule starts after lease commencement. Confirm whether the uncovered period is free rent.");
    if (validSteps.at(-1).endDate < leaseEnd) warnings.push("Base rent schedule ends before lease expiration. Confirm the missing period before approval.");
  }
  return warnings;
}

function setState(patch) {
  state = typeof patch === "function" ? patch(state) : { ...state, ...patch };
  savePaylinePilotState(state);
  render();
  queuePdfRender();
}

async function apiFetch(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (state.sessionToken) headers["x-session-token"] = state.sessionToken;
  if (options.body && !(options.body instanceof FormData) && !headers["content-type"] && !headers["Content-Type"]) {
    headers["content-type"] = "application/json";
  }
  const response = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && state.authStatus === "authenticated") {
      localStorage.removeItem("loanline_session");
      localStorage.removeItem("leaseline_session");
      setState((current) => ({ ...current, authStatus: "signed-out", sessionToken: "", apiStatus: "error", apiMessage: "Session expired. Please sign in again." }));
    }
    const detail = typeof payload.detail === "object" ? [payload.detail.message, ...(payload.detail.errors || [])].filter(Boolean).join(" ") : payload.detail;
    throw new Error(detail || `API request failed: ${response.status}`);
  }
  return payload;
}

function paylineBackendSyncEnabled() {
  const token = String(state.sessionToken || "");
  return Boolean(token && !token.startsWith("payline-local-demo:"));
}

function notePaylineBackendSyncFailure(error) {
  console.warn("PayLine backend sync failed", error);
  if (!paylineBackendSyncEnabled()) return;
  setState((current) => ({
    ...current,
    apiStatus: "error",
    apiMessage: "PayLine saved locally. Backend sync is unavailable; retry after the API is reachable.",
  }));
}

function recordlineGovernanceFallback() {
  return {
    security_grants: recordlineSecurityGrants,
    api_tokens: recordlineApiTokenSummaries,
    exceptions: recordlineGovernanceExceptions,
    access_timeline: recordlineAccessTimeline,
    readiness: {
      open_exceptions: recordlineGovernanceExceptions.length,
      sod_exceptions: recordlineGovernanceExceptions.filter((item) => /sod/i.test(item.type || "")).length,
      restricted_access: recordlineSecurityGrants.filter((grant) => /deny|restricted|temporary/i.test(`${grant.effect} ${grant.reason}`)).length,
      token_attention: recordlineApiTokenSummaries.filter((token) => /rotation|medium|high|expired/i.test(`${token.status} ${token.risk}`)).length,
      access_events: recordlineAccessTimeline.length,
      export_evidence_events: recordlineAccessTimeline.filter((event) => /export|evidence|package/i.test(`${event.action} ${event.detail}`)).length,
      last_refreshed: "Demo mode",
    },
    summary: "Demo governance controls are available while live RecordLine governance is offline.",
  };
}

function recordlineGovernanceModel() {
  return state.recordlineGovernance || recordlineGovernanceFallback();
}

function recordlineProductionFallback() {
  return {
    status: "attention",
    score: 89,
    checks: recordlineDeploymentChecks,
    jobs: {
      total: recordlineBackgroundJobs.length,
      queued: recordlineBackgroundJobs.filter((job) => /queued/i.test(job.status)).length,
      retry: recordlineBackgroundJobs.filter((job) => /retry/i.test(job.status)).length,
      failed: 0,
      dead_letter: 0,
      completed: recordlineBackgroundJobs.filter((job) => /completed/i.test(job.status)).length,
    },
    exports: { failed: 0, latest_package: "Close Binder | v1", packages: 1 },
    notifications: { digests: recordlineNotificationDigests.length },
    connector_sync: { total: recordlineConnectorSyncJobs.length, failed: recordlineConnectorSyncJobs.filter((job) => /failed/i.test(job.status)).length, stale: recordlineConnectorSyncJobs.filter((job) => /stale/i.test(job.freshness)).length },
    resilience_evidence: recordlineResilienceEvidence,
    release_lineage: {
      status: "Attention",
      total: 3,
      latest_release_id: "RL-fa609cf",
      latest_drift_status: "Changed",
      drift_count: 1,
      timeline: [
        { release_id: "RL-fa609cf", status: "Passed", target_env: "local", promote_from: "local", promote_to: "local", commit: "fa609cf", drift_status: "Changed", drift_summary: "Staged deployment certification introduced provider restore and release-state evidence.", certified_at: "May 15, 2026 6:55 PM", strict: false },
        { release_id: "RL-2e82b50", status: "Passed", target_env: "local", promote_from: "local", promote_to: "local", commit: "2e82b50", drift_status: "Aligned", drift_summary: "Production resilience workspace evidence remained aligned with prior release gate.", certified_at: "May 15, 2026 6:40 PM", strict: false },
        { release_id: "RL-6c2180c", status: "Passed", target_env: "local", promote_from: "local", promote_to: "local", commit: "6c2180c", drift_status: "Baseline", drift_summary: "Initial recovery and tenant-boundary release-gate evidence established.", certified_at: "May 15, 2026 5:36 PM", strict: false },
      ],
      comparison: {
        status: "Changed",
        latest_release_id: "RL-fa609cf",
        predecessor_release_id: "RL-2e82b50",
        changed_count: 3,
        summary: "3 operational comparison items changed between RL-2e82b50 and RL-fa609cf.",
        release_state_diff_narrative: "Release-state checksum changed; review promotion, recovery, and runtime posture before signoff.",
        readiness_variance: "Status Passed -> Passed; duration delta +0.412s.",
        rollback_delta_summary: "Restore verified -> verified; rollback passed -> passed.",
        observability_variance_summary: "Trace Not captured -> trace-hosted-demo.",
        unresolved_risk_trend: "Release actions reduced or stayed stable.",
        changed_fields: [
          { field: "Commit", previous: "2e82b50", current: "fa609cf", impact: "Release identity changed; preserve lineage before promotion or rollback." },
          { field: "Hosted provider", previous: "Not captured", current: "render", impact: "Runtime posture changed; review environment consistency, access boundaries, and deployment assumptions." },
          { field: "Observability trace", previous: "Not captured", current: "trace-hosted-demo", impact: "Observability evidence changed; confirm operators can trace incidents and recovery timing." },
        ],
      },
      summary: "Release lineage is persisted locally; strict deployed validation still needs provider evidence.",
    },
    environment_drift: {
      status: "Changed",
      drift_count: 2,
      latest_release_id: "RL-fa609cf",
      summary: "Local demo environment differs from the last staged certification because provider restore and durable storage evidence are not attached.",
      items: [
        { area: "Storage Backend", status: "Attention", detail: "Local evidence/export storage is acceptable for demo, but staged deployment needs durable object storage.", certified: "durable object storage expected", current: "local" },
        { area: "Observability", status: "Attention", detail: "Hosted deployment needs Sentry or OTEL evidence before certification.", certified: "observability configured", current: "missing" },
      ],
    },
    recommended_actions: [
      "Run staged deployment simulation with managed restore target.",
      "Surface backup/rollback/tenant-boundary artifacts in certified package history.",
      "Format tenant-isolation evidence for controller review packages.",
    ],
    narrative: "Release gates are executable and mostly green; staged deployment/provider evidence remains the main production-confidence gap.",
  };
}

function recordlineProductionModel() {
  const live = state.recordlineProduction;
  if (!live) return recordlineProductionFallback();
  const fallback = recordlineProductionFallback();
  return {
    ...fallback,
    ...live,
    checks: live.checks || live.summary?.checks || fallback.checks,
    jobs: live.jobs || live.background_jobs || live.queue || fallback.jobs,
    exports: live.exports ? { ...live.exports, failed: live.exports.failed ?? live.exports.failure_events ?? 0 } : fallback.exports,
    notifications: live.notifications || fallback.notifications,
    connector_sync: live.connector_sync || live.sync || fallback.connector_sync,
    resilience_evidence: live.resilience_evidence || fallback.resilience_evidence,
    release_lineage: live.release_lineage || fallback.release_lineage,
    environment_drift: live.environment_drift || fallback.environment_drift,
    recommended_actions: live.recommended_actions || live.recommendedActions || fallback.recommended_actions,
    narrative: live.narrative || live.summary_text || live.summary || fallback.narrative,
  };
}

async function loadRecordlineProductionState({ silent = false } = {}) {
  if (!state.authToken) {
    if (!silent) setState((current) => ({ ...current, recordlineProductionStatus: "demo", recordlineProductionMessage: "Using local RecordLine production readiness story." }));
    return;
  }
  if (!silent) setState((current) => ({ ...current, recordlineProductionStatus: "loading", recordlineProductionMessage: "Refreshing operational readiness..." }));
  try {
    const payload = await apiFetch("/recordline/operational-observability");
    const summary = payload.summary || payload;
    setState((current) => ({
      ...current,
      recordlineProduction: summary,
      recordlineProductionStatus: "live",
      recordlineProductionMessage: summary.narrative || "Operational readiness refreshed from live RecordLine controls.",
    }));
  } catch (error) {
    console.warn("RecordLine production readiness refresh failed", error);
    setState((current) => ({
      ...current,
      recordlineProductionStatus: "error",
      recordlineProductionMessage: `Live operational readiness unavailable. Showing release-gate demo evidence. ${error.message}`,
    }));
  }
}

async function loadRecordlineGovernanceState({ silent = false } = {}) {
  if (!paylineBackendSyncEnabled()) {
    setState((current) => ({ ...current, recordlineGovernanceStatus: "demo", recordlineGovernanceMessage: "Using local RecordLine governance demo data." }));
    return;
  }
  if (!silent) setState((current) => ({ ...current, recordlineGovernanceStatus: "loading", recordlineGovernanceMessage: "Refreshing governance readiness..." }));
  try {
    const payload = await apiFetch("/recordline/governance-readiness");
    setState((current) => ({
      ...current,
      recordlineGovernance: payload,
      recordlineGovernanceStatus: "live",
      recordlineGovernanceMessage: payload.summary || "Governance readiness refreshed from live RecordLine controls.",
    }));
  } catch (error) {
    console.warn("RecordLine governance refresh failed", error);
    setState((current) => ({
      ...current,
      recordlineGovernanceStatus: "error",
      recordlineGovernanceMessage: `Live governance refresh unavailable. Showing demo control story. ${error.message}`,
    }));
  }
}

async function performRecordlineGovernanceAction(kind, key) {
  if (!kind || !key) return;
  if (!paylineBackendSyncEnabled()) {
    setState((current) => ({
      ...current,
      recordlineGovernanceStatus: "demo",
      recordlineGovernanceMessage: "Lifecycle actions require a live RecordLine session. Demo mode keeps governance controls read-only.",
    }));
    return;
  }
  const endpoint = kind === "revoke-grant"
    ? `/recordline/permissions/grants/${encodeURIComponent(key)}/revoke`
    : kind === "revoke-token"
      ? `/recordline/api-tokens/${encodeURIComponent(key)}/revoke`
      : kind === "rotate-token"
        ? `/recordline/api-tokens/${encodeURIComponent(key)}/rotate`
        : "";
  if (!endpoint) return;
  setState((current) => ({ ...current, recordlineGovernanceStatus: "loading", recordlineGovernanceMessage: "Updating governance controls..." }));
  try {
    const payload = await apiFetch(endpoint, {
      method: "POST",
      body: JSON.stringify({
        note: kind === "rotate-token"
          ? "Controller rotated service-account token from the governance drawer."
          : "Controller revoked access from the governance drawer.",
      }),
    });
    setState((current) => ({
      ...current,
      recordlineGovernance: payload,
      recordlineGovernanceStatus: "live",
      recordlineGovernanceMessage: payload.summary || "Governance controls updated with immutable audit history.",
      recordlineDrawer: null,
    }));
  } catch (error) {
    setState((current) => ({
      ...current,
      recordlineGovernanceStatus: "error",
      recordlineGovernanceMessage: `Governance action could not be completed. ${error.message}`,
    }));
  }
}

async function syncPaylineInvoiceToBackend(id, reason = "invoice_update") {
  if (!paylineBackendSyncEnabled()) return;
  const invoice = paylineInvoiceById(id);
  if (!invoice?.id) return;
  try {
    await apiFetch("/payline/invoices", {
      method: "POST",
      body: JSON.stringify({ invoice: { ...invoice, syncReason: reason } }),
    });
  } catch (error) {
    notePaylineBackendSyncFailure(error);
  }
}

async function syncPaylineCommentToBackend(id, text, status = "Open") {
  if (!paylineBackendSyncEnabled()) return;
  try {
    await apiFetch(`/payline/invoices/${encodeURIComponent(id)}/comments`, {
      method: "POST",
      body: JSON.stringify({ body: text, status, payload: { source: "payline_frontend" } }),
    });
  } catch (error) {
    notePaylineBackendSyncFailure(error);
  }
}

async function syncPaylineApprovalToBackend(id, decision, reason) {
  if (!paylineBackendSyncEnabled()) return;
  try {
    await apiFetch(`/payline/invoices/${encodeURIComponent(id)}/approvals`, {
      method: "POST",
      body: JSON.stringify({ decision, reason, payload: { source: "payline_frontend" } }),
    });
  } catch (error) {
    notePaylineBackendSyncFailure(error);
  }
}

async function syncPaylineExtractionRunToBackend(run) {
  if (!paylineBackendSyncEnabled() || !run) return;
  try {
    await apiFetch("/payline/extraction-runs", {
      method: "POST",
      body: JSON.stringify({
        invoice_id: run.invoiceId || run.invoice_id || "",
        document_id: run.documentId || run.document_id || run.fileName || "",
        provider: run.provider || "local-pilot-parser",
        status: run.status || "review_ready",
        confidence: Number(run.confidence || run.score || 0),
        fields: run.fields || {},
        payload: run,
      }),
    });
  } catch (error) {
    notePaylineBackendSyncFailure(error);
  }
}

async function loadPaylineBackendState() {
  if (!paylineBackendSyncEnabled()) return;
  try {
    const [invoicePayload, extractionPayload] = await Promise.all([
      apiFetch("/payline/invoices").catch(() => ({ invoices: [] })),
      apiFetch("/payline/extraction-runs").catch(() => ({ runs: [] })),
    ]);
    const backendInvoices = Array.isArray(invoicePayload.invoices) ? invoicePayload.invoices : [];
    const baseIds = new Set(paylineInvoices.map((invoice) => invoice.id));
    const backendScenarioInvoices = backendInvoices.filter((invoice) => invoice?.id && !baseIds.has(invoice.id));
    const backendOverrides = Object.fromEntries(
      backendInvoices
        .filter((invoice) => invoice?.id)
        .map((invoice) => [invoice.id, invoice])
    );
    setState((current) => ({
      ...current,
      paylineScenarioInvoices: backendScenarioInvoices.length ? backendScenarioInvoices : current.paylineScenarioInvoices,
      paylineInvoiceOverrides: { ...(current.paylineInvoiceOverrides || {}), ...backendOverrides },
      paylineExtractionRuns: Array.isArray(extractionPayload.runs) && extractionPayload.runs.length
        ? extractionPayload.runs
        : current.paylineExtractionRuns,
    }));
  } catch (error) {
    console.warn("PayLine backend state load failed", error);
  }
}

async function uploadPaylineInvoiceForExtraction(file) {
  if (!paylineBackendSyncEnabled() || !file) return null;
  const form = new FormData();
  form.append("file", file);
  return apiFetch("/payline/extract", { method: "POST", body: form });
}

function leaseFromApi(payload, currentLease = state.lease) {
  const terms = payload.terms || {};
  const schedule = payload.schedule || [];
  const isLoan = terms.product_domain === "loanline" || payload.loan_number;
  const hasPayload = (key) => Object.prototype.hasOwnProperty.call(payload, key);
  const hasTerm = (key) => Object.prototype.hasOwnProperty.call(terms, key);
  const apiValue = (payloadKey, termKey, fallback) => {
    if (hasPayload(payloadKey) && payload[payloadKey] !== null && payload[payloadKey] !== "") return payload[payloadKey];
    if (hasTerm(termKey)) return terms[termKey] ?? "";
    if (hasPayload(payloadKey)) return payload[payloadKey] ?? "";
    return fallback;
  };
  const termValue = (termKey, fallback) => (hasTerm(termKey) ? terms[termKey] ?? "" : fallback);
  const rentSteps = (terms.base_rent_schedule || []).map((step) => ({
    start: step.start_date || "",
    end: step.end_date || "",
    rent: Number(step.monthly_rent || 0),
  }));
  const loanCovenantTerms = {
    cam_eligible: terms.covenants?.length ? "Yes" : "Needs Review",
    allocation_basis: terms.covenants?.map((item) => item.type).filter(Boolean).join(" / ") || "Debt covenant testing",
    vacancy_treatment: terms.covenant_inputs?.period || "Current period",
    admin_fee: "",
    cap_or_limit: terms.covenants?.map((item) => `${item.type}: ${item.threshold}`).filter(Boolean).join("; "),
    exclusions: terms.reserves || "",
    gross_up: terms.extension_options || "",
    audit_rights: "Reviewer allocation support",
    source_page: terms.covenants?.[0]?.source_page || "",
    source_clause: terms.covenants?.[0]?.source_clause || "",
    confidence: terms.covenants?.length ? "Medium" : "Needs Review",
  };
  const rateTerms = [terms.benchmark, terms.spread ? `+ ${terms.spread}% spread` : "", terms.interest_rate ? `${terms.interest_rate}% current rate` : "", terms.cap_rate ? `${terms.cap_rate}% cap` : ""].filter(Boolean).join(" | ");
  const ioTerms = terms.io_period_months ? `${terms.io_period_months} month interest-only period` : terms.payment_frequency || "";
  return {
    ...currentLease,
    id: payload.loan_number || payload.lease_number || `${isLoan ? "LN" : "L"}-${String(payload.id || "").padStart(4, "0")}`,
    tenant: isLoan ? (terms.borrower_name || payload.borrower_name || currentLease.tenant) : apiValue("tenant_name", "tenant_name", currentLease.tenant),
    property: terms.property_name || apiValue("property_name", "property_name", currentLease.property),
    suite: isLoan ? (terms.lender_name || payload.lender_name || currentLease.suite) : apiValue("suite_or_unit", "suite_or_unit", currentLease.suite),
    type: isLoan ? (terms.interest_rate_type || terms.document_type || "Loan Agreement") : apiValue("lease_type", "lease_type", currentLease.type),
    rsf: isLoan ? money(terms.current_balance || terms.original_principal || 0) : apiValue("leased_square_feet", "leased_square_feet", currentLease.rsf),
    status: payload.status || currentLease.status,
    locked: Boolean(payload.locked ?? currentLease.locked),
    version: String(payload.current_version || currentLease.version),
    uploadedBy: payload.uploaded_by || currentLease.uploadedBy || currentLease.reviewer,
    reviewer: payload.reviewer_name || currentLease.reviewer,
    approver: payload.approver_name || currentLease.approver,
    leaseCommencement: isLoan ? termValue("origination_date", currentLease.leaseCommencement) : termValue("lease_commencement_date", currentLease.leaseCommencement),
    rentCommencement: isLoan ? termValue("first_payment_date", currentLease.rentCommencement) : termValue("rent_commencement_date", currentLease.rentCommencement),
    expiration: isLoan ? termValue("maturity_date", currentLease.expiration) : termValue("lease_expiration_date", currentLease.expiration),
    rentEscalation: isLoan ? rateTerms : currentLease.rentEscalation,
    freeRent: isLoan ? ioTerms : currentLease.freeRent,
    camTerms: isLoan ? normalizeCamTerms(loanCovenantTerms) : hasTerm("cam_terms") ? normalizeCamTerms(terms.cam_terms) : currentLease.camTerms,
    rentSteps: isLoan ? rentSteps : hasTerm("base_rent_schedule") ? rentSteps : currentLease.rentSteps,
    backendSchedule: schedule,
    loanTerms: isLoan ? terms : currentLease.loanTerms || {},
    dfcSchedule: payload.deferred_financing_cost_schedule || currentLease.dfcSchedule || [],
    covenantRows: payload.covenant_rows || currentLease.covenantRows || [],
    covenantEvaluation: payload.covenant_evaluation || currentLease.covenantEvaluation || {},
    covenantPeriodHistory: payload.covenant_period_history || currentLease.covenantPeriodHistory || [],
    operationalPersistence: payload.loan_operational_persistence || currentLease.operationalPersistence || {},
    backendWarnings: payload.warnings || [],
    intakeQuality: hasPayload("intake_quality") ? payload.intake_quality || {} : currentLease.intakeQuality || {},
    sourceEvidence: payload.source_evidence || [],
    fieldReviews: normalizeFieldReviews(hasTerm("field_reviews") ? terms.field_reviews : {}),
    reviewSnapshot: hasPayload("review_snapshot") ? payload.review_snapshot || {} : currentLease.reviewSnapshot || {},
    reviewChecklist: hasPayload("review_checklist") ? payload.review_checklist || currentLease.reviewChecklist || {} : currentLease.reviewChecklist || {},
    versionComparison: hasPayload("version_comparison") ? payload.version_comparison || currentLease.versionComparison || {} : currentLease.versionComparison || {},
    versions: hasPayload("versions") ? payload.versions || [] : currentLease.versions || [],
    documents: hasPayload("documents") ? payload.documents || [] : currentLease.documents || [],
  };
}

function leaseSummaryFromApi(payload) {
  const terms = payload.terms || {};
  const isLoan = terms.product_domain === "loanline" || payload.loan_number;
  const leaseNumber = payload.loan_number || payload.lease_number || `${isLoan ? "LN" : "L"}-${String(payload.id || "").padStart(4, "0")}`;
  const status = payload.status || "Draft";
  const locked = Boolean(payload.locked);
  const route = locked ? "record" : status === "Pending Approval" ? "approvals" : /change/i.test(status) ? "change" : "workspace";
  const property = payload.property_name || terms.property_name || "Unassigned Property";
  return {
    id: leaseNumber,
    backendId: payload.id,
    tenant: isLoan ? (payload.borrower_name || terms.borrower_name || "Unnamed Borrower") : (payload.tenant_name || terms.tenant_name || "Unnamed Tenant"),
    suite: isLoan ? (payload.lender_name || terms.lender_name || "") : (terms.suite_or_unit || payload.suite_or_unit || ""),
    property,
    propertyId: payload.property_id || null,
    rsf: isLoan ? Number(terms.current_balance || terms.original_principal || 0) : numberFromText(payload.leased_square_feet || terms.leased_square_feet),
    camTerms: normalizeCamTerms(terms.cam_terms || {}),
    version: versionLabel(payload.current_version || 1),
    status: locked ? "Approved & Locked" : status,
    dueDate: payload.submitted_for_approval_at || payload.updated_at || "No due date",
    reviewer: payload.reviewer_name || "Sarah Smith",
    approver: payload.approver_name || "Mike Johnson",
    uploader: payload.uploaded_by || payload.reviewer_name || "Sarah Smith",
    route,
    locked,
    evidenceExceptionCount: Number(payload.evidence_exception_count || 0),
    flags: leaseControlFlags(status, locked, payload.warnings || [], Number(payload.evidence_exception_count || 0)),
    warnings: payload.warnings || [],
    expiration: isLoan ? terms.maturity_date || "" : terms.lease_expiration_date || "",
    leaseCommencement: isLoan ? terms.origination_date || "" : terms.lease_commencement_date || "",
    rentCommencement: isLoan ? terms.first_payment_date || "" : terms.rent_commencement_date || "",
    scheduleSummary: payload.schedule_summary || {},
  };
}

function leaseControlFlags(status, locked, warnings = [], evidenceExceptionCount = 0) {
  if (locked) return ["Record only"];
  const flags = [];
  if (/pending approval/i.test(status)) flags.push("Approval assigned");
  if (/sent back/i.test(status)) flags.push("Needs reviewer response");
  if (/change/i.test(status)) flags.push("Modification package");
  if (evidenceExceptionCount) flags.push(`${evidenceExceptionCount} item${evidenceExceptionCount === 1 ? "" : "s"} need support`);
  if (/draft/i.test(status)) flags.push("Draft");
  if (warnings.length) flags.push("Warnings");
  return flags.length ? flags : ["Reviewer assigned"];
}

function normalizeCamTerms(camTerms = {}) {
  return {
    cam_eligible: camTerms.cam_eligible || "Needs Review",
    allocation_basis: camTerms.allocation_basis || "Property-level debt",
    vacancy_treatment: camTerms.vacancy_treatment || "Landlord absorbs vacancy",
    admin_fee: camTerms.admin_fee || "",
    cap_or_limit: camTerms.cap_or_limit || "",
    exclusions: camTerms.exclusions || "",
    gross_up: camTerms.gross_up || "",
    audit_rights: camTerms.audit_rights || "",
    source_page: camTerms.source_page || "",
    source_clause: camTerms.source_clause || "",
    confidence: camTerms.confidence || "Needs Review",
  };
}

function propertyProfileMap() {
  const map = { ...propertyProfiles };
  state.properties.forEach((property) => {
    map[property.property_name] = {
      totalRsf: Number(property.total_rsf || 0),
      manager: property.manager || "Unassigned",
      market: property.address || "Portfolio property",
      backendId: property.id,
    };
  });
  return map;
}

function activeLeaseSummaries() {
  return state.leaseCollection.length ? state.leaseCollection : portfolioDemoItems();
}

async function loadAppData() {
  setState((current) => ({ ...current, dataStatus: "loading" }));
  try {
    const [leases, assetPackages, properties, appConfig, adminConfig] = await Promise.all([
      apiFetch("/loans").catch(() => []),
      apiFetch("/assetline/packages").catch(() => []),
      apiFetch("/properties"),
      apiFetch("/app/config"),
      currentUserRole() === "Admin" ? apiFetch("/admin/config") : Promise.resolve({}),
    ]);
    const leaseCollection = [...assetPackages.map(assetPackageSummaryFromApi), ...leases.map(leaseSummaryFromApi)];
    setState((current) => ({
      ...current,
      dataStatus: "success",
      assetPackages,
      leaseCollection,
      properties: appConfig.properties || properties,
      adminUsers: adminConfig.users || [],
      approvalRules: appConfig.approval_rules || adminConfig.approval_rules || [],
      demoReadiness: adminConfig.demo_readiness || current.demoReadiness,
      demoQa: adminConfig.demo_qa || current.demoQa,
      systemReadiness: adminConfig.system_readiness || current.systemReadiness,
      apiStatus: current.apiStatus === "error" ? "idle" : current.apiStatus,
      apiMessage: current.apiStatus === "error" ? "" : current.apiMessage,
    }));
    await loadPaylineBackendState();
    await loadRecordlineGovernanceState({ silent: true });
    await loadRecordlineProductionState({ silent: true });
  } catch (error) {
    setState((current) => ({
      ...current,
      dataStatus: "error",
      apiStatus: "error",
      apiMessage: `Could not load backend loan data. Showing demo portfolio. ${error.message}`,
    }));
  }
}

async function initializeAuth() {
  if (!state.sessionToken) {
    setState({ authStatus: "signed-out" });
    return;
  }
  try {
    const payload = await apiFetch("/auth/me");
    setState((current) => ({ ...current, ...applyAuthenticatedUser(payload.user), authStatus: "authenticated" }));
    await loadAppData();
  } catch (error) {
    localStorage.removeItem("loanline_session");
    setState({ authStatus: "signed-out", sessionToken: "", apiStatus: "idle", apiMessage: "" });
  }
}

async function loginUser() {
  setState({ apiStatus: "loading", apiMessage: "Signing in..." });
  try {
    const payload = await apiFetch("/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(state.loginDraft),
    });
    setState((current) => ({ ...current, ...applyAuthenticatedUser(payload.user, payload.token), view: "recordline", loginDraft: { ...current.loginDraft, password: "" } }));
    await loadAppData();
  } catch (error) {
    const demoEmail = String(state.loginDraft.email || "").trim().toLowerCase();
    if (paylineDemoAccounts[demoEmail] || /fetch|failed|network|refused|load/i.test(error.message || "")) {
      setState((current) => ({ ...current, ...applyLocalDemoLogin(current.loginDraft.email) }));
      return;
    }
    setState({ authStatus: "signed-out", apiStatus: "error", apiMessage: error.message });
  }
}

async function logoutUser() {
  try {
    if (state.sessionToken) {
      await apiFetch("/auth/logout", { method: "POST" });
    }
  } catch (error) {
    // Local sign-out should still complete if the backend session is already gone.
  }
  localStorage.removeItem("loanline_session");
  setState((current) => ({ ...current, authStatus: "signed-out", sessionToken: "", view: "dashboard", apiStatus: "idle", apiMessage: "" }));
}

function upsertLeaseSummary(collection, summary) {
  if (!summary.backendId) return collection;
  const productDomain = summary.product_domain || (summary.backendAssetPackageId ? "assetline" : "");
  const index = collection.findIndex((item) => item.backendId && item.backendId === summary.backendId && (item.product_domain || (item.backendAssetPackageId ? "assetline" : "")) === productDomain);
  if (index === -1) return [summary, ...collection];
  return collection.map((item, itemIndex) => (itemIndex === index ? summary : item));
}

function upsertAssetPackage(collection, assetPackage) {
  if (!assetPackage?.id) return collection || [];
  const index = (collection || []).findIndex((item) => item.id === assetPackage.id);
  if (index === -1) return [assetPackage, ...(collection || [])];
  return collection.map((item, itemIndex) => (itemIndex === index ? assetPackage : item));
}

async function openAssetPackageRoute(route, packageNumber, backendId) {
  if (!backendId) {
    setState({ view: route, activeLeaseId: packageNumber || state.activeLeaseId, helpKey: "" });
    return;
  }
  setState({ apiStatus: "loading", apiMessage: "Loading fixed asset package..." });
  try {
    const payload = await apiFetch(`/assetline/packages/${backendId}`);
    const assetLease = assetPackageFromApi(payload);
    setState((current) => ({
      ...current,
      view: route,
      activeLeaseId: assetLease.id || packageNumber,
      backendAssetPackageId: payload.id,
      backendLeaseId: null,
      selectedEvidenceIndex: 0,
      apiStatus: "success",
      apiMessage: "",
      lease: { ...current.lease, ...assetLease },
      assetPackages: upsertAssetPackage(current.assetPackages || [], payload),
      leaseCollection: upsertLeaseSummary(current.leaseCollection, assetPackageSummaryFromApi(payload)),
      audit: (payload.audit_log || current.audit).map((row) => Array.isArray(row)
        ? row
        : [row.timestamp, row.user, row.action, row.notes || row.status || ""]),
      recentRecords: rememberRecentRecord(current.recentRecords, assetPackageSummaryFromApi(payload), "summary"),
    }));
  } catch (error) {
    setState({ view: route, activeLeaseId: packageNumber || state.activeLeaseId, apiStatus: "error", apiMessage: error.message });
  }
}

async function openLeaseRoute(route, leaseId, backendId) {
  const summary = state.leaseCollection.find((item) => item.id === leaseId || (backendId && item.backendId === backendId && item.product_domain === "assetline"));
  if (summary?.product_domain === "assetline" || String(leaseId || "").startsWith("AL-")) {
    await openAssetPackageRoute(route, leaseId, summary?.backendAssetPackageId || backendId);
    return;
  }
  if (!backendId) {
    setState({ view: route, activeLeaseId: leaseId || state.activeLeaseId, helpKey: "" });
    return;
  }
  setState({ apiStatus: "loading", apiMessage: "Loading loan record..." });
  try {
    const payload = await apiFetch(`/loans/${backendId}`);
    setState((current) => ({
      ...current,
      view: route,
      activeLeaseId: payload.lease_number || leaseId,
      backendLeaseId: payload.id,
      selectedEvidenceIndex: 0,
      apiStatus: "success",
      apiMessage: "",
      lease: leaseFromApi(payload, current.lease),
      leaseCollection: upsertLeaseSummary(current.leaseCollection, leaseSummaryFromApi(payload)),
      audit: (payload.audit_log || current.audit).map((row) => Array.isArray(row)
        ? row
        : [row.timestamp, row.user, row.action, row.notes || row.status || ""]),
      recentRecords: rememberRecentRecord(current.recentRecords, payload, "summary"),
    }));
  } catch (error) {
    setState({ view: route, activeLeaseId: leaseId || state.activeLeaseId, apiStatus: "error", apiMessage: error.message });
  }
}

function rememberRecentRecord(records = [], lease = {}, recordTab = "summary") {
  const entry = {
    id: lease.lease_number || lease.id || "",
    backendId: lease.id || lease.backendId || null,
    tenant: lease.terms?.borrower_name || lease.terms?.tenant_name || lease.borrower_name || lease.tenant_name || lease.tenant || "Loan Record",
    property: lease.terms?.property_name || lease.property_name || lease.property || "",
    status: lease.status || "",
    recordTab,
  };
  if (!entry.id) return records;
  const next = [entry, ...(records || []).filter((item) => item.id !== entry.id)].slice(0, 6);
  saveRecentRecords(next);
  return next;
}

async function openGuidedTask(button) {
  const route = button.dataset.guidedRoute;
  const view = button.dataset.guidedView;
  const target = button.dataset.guidedTarget;
  if (route) {
    await openLeaseRoute(route, button.dataset.guidedLeaseId, Number(button.dataset.guidedBackendId) || null);
  } else if (view) {
    setState({ view, helpKey: "", notificationsOpen: false });
  }
  if (route) setState({ notificationsOpen: false });
  if (target) {
    requestAnimationFrame(() => document.querySelector(target)?.scrollIntoView({ behavior: "smooth", block: "center" }));
  }
}

async function extractUploadedLease() {
  if (!selectedLeaseFile) return;
  if (currentUserRole() !== "Reviewer") {
    setState({ apiStatus: "error", apiMessage: "Only a reviewer can upload and prepare an asset package." });
    return;
  }
  setState({ apiStatus: "loading", apiMessage: "Extracting invoice and asset support with OpenAI..." });
  const form = new FormData();
  form.append("file", selectedLeaseFile);
  form.append("approver_name", state.lease.approver || "Mike Johnson");
  const selectedProperty = propertyList().find((property) => property.property_name === state.upload.property);
  if (selectedProperty?.id) form.append("property_id", selectedProperty.id);

  try {
    const payload = await apiFetch("/assetline/packages/extract", {
      method: "POST",
      body: form,
    });
    const assetLease = assetPackageFromApi(payload);
    setState((current) => ({
      ...current,
      view: "workspace",
      backendAssetPackageId: payload.id,
      backendLeaseId: null,
      activeLeaseId: assetLease.id,
      selectedEvidenceIndex: 0,
      apiStatus: "success",
      apiMessage: "AI extraction complete. Review capitalization, evidence, useful-life inputs, and depreciation support before submitting.",
      lease: { ...current.lease, ...assetLease },
      assetPackages: upsertAssetPackage(current.assetPackages || [], payload),
      leaseCollection: upsertLeaseSummary(current.leaseCollection, assetPackageSummaryFromApi(payload)),
      audit: (payload.audit_log || current.audit).map((row) => Array.isArray(row)
        ? row
        : [row.timestamp, row.user, row.action, row.notes || row.status || ""]),
    }));
  } catch (error) {
    setState({
      apiStatus: "error",
      apiMessage: `${error.message}. The prototype data is still available, but live extraction needs the backend running.`,
    });
  }
}

async function createSampleLeasePackage() {
  if (currentUserRole() !== "Reviewer") {
    setState({ apiStatus: "error", apiMessage: "Only a reviewer can create an asset package." });
    return;
  }
  try {
    setState({ apiStatus: "loading", apiMessage: "Creating sample AssetLine package..." });
    const payload = await apiFetch("/assetline/packages/sample", { method: "POST" });
    selectedLeaseFile = null;
    selectedLeaseBytes = null;
    loadedPdfDocument = null;
    lastRenderedPdfKey = "";
    const assetLease = assetPackageFromApi(payload);
    setState((current) => ({
      ...current,
      view: "workspace",
      backendAssetPackageId: payload.id,
      activeLeaseId: assetLease.id,
      selectedEvidenceIndex: 0,
      apiStatus: "success",
      apiMessage: "Sample asset package created. Review capitalization, useful life, depreciation, JE support, and evidence before approval.",
      upload: { ...current.upload, hasFile: false, fileName: "Sample HVAC Invoice - Greenwood Plaza.pdf", pdfUrl: "" },
      lease: { ...current.lease, ...assetLease },
      assetPackages: upsertAssetPackage(current.assetPackages || [], payload),
      leaseCollection: upsertLeaseSummary(current.leaseCollection, assetPackageSummaryFromApi(payload)),
      audit: [[nowAuditDisplay(), state.user, "Asset Package Created", "Sample AssetLine package created with register, depreciation, and JE support."], ...current.audit],
    }));
    return;
  } catch (assetError) {
    setState({ apiStatus: "error", apiMessage: `${assetError.message}. Falling back to inherited demo package is still available if needed.` });
  }
  const selectedProperty = propertyList().find((property) => property.property_name === state.upload.property);
  const form = new FormData();
  form.append("approver_name", state.lease.approver || "Mike Johnson");
  if (selectedProperty?.id) form.append("property_id", selectedProperty.id);
  try {
    setState({ apiStatus: "loading", apiMessage: "Creating compatibility sample asset package..." });
    const payload = await apiFetch("/loans/sample", {
      method: "POST",
      body: form,
    });
    selectedLeaseFile = null;
    selectedLeaseBytes = null;
    loadedPdfDocument = null;
    lastRenderedPdfKey = "";
    setState((current) => ({
      ...current,
      view: "workspace",
      backendLeaseId: payload.id,
      activeLeaseId: payload.loan_number || payload.lease_number || `LN-${String(payload.id || "").padStart(4, "0")}`,
      selectedEvidenceIndex: 0,
      apiStatus: "success",
      apiMessage: "Compatibility sample created. Review the extracted asset inputs, evidence, depreciation support, and policy checks before submitting.",
      upload: { ...current.upload, hasFile: false, fileName: "Sample Asset Support - Greenwood Plaza.pdf", pdfUrl: "" },
      lease: leaseFromApi(payload, current.lease),
      leaseCollection: upsertLeaseSummary(current.leaseCollection, leaseSummaryFromApi(payload)),
      audit: (payload.audit_log || current.audit).map((row) => Array.isArray(row)
        ? row
        : [row.timestamp, row.user, row.action, row.notes || row.status || ""]),
    }));
  } catch (error) {
    setState({ apiStatus: "error", apiMessage: error.message });
  }
}

function selectedFileIntakeQuality() {
  if (!selectedLeaseFile) {
    return {
      status: "Awaiting document",
      tone: "amber",
      summary: "Upload an invoice or asset support package, or use the sample asset package to start the workflow.",
      fileType: "None",
      size: "",
      preview: false,
      warnings: ["No document selected yet."],
    };
  }
  const name = selectedLeaseFile.name || "";
  const extension = name.split(".").pop()?.toUpperCase() || "Unknown";
  const isPdf = selectedLeaseFile.type === "application/pdf" || /\.pdf$/i.test(name);
  const isTiff = /\.(tif|tiff)$/i.test(name);
  const warnings = [];
  if (!isPdf) warnings.push(isTiff ? "TIFF files may require OCR before reliable extraction." : "Preview/source highlighting may be limited for this file type.");
  if (selectedLeaseFile.size > 50 * 1024 * 1024) warnings.push("File is larger than the recommended 50MB limit.");
  return {
    status: warnings.length ? "Review before extraction" : "Ready for extraction",
    tone: warnings.length ? "amber" : "green",
    summary: warnings.length ? warnings[0] : "PDF preview and extraction should be available.",
    fileType: extension,
    size: formatBytes(selectedLeaseFile.size),
    preview: isPdf,
    warnings,
  };
}

function termsFromLease(lease) {
  if (lease.loanTerms?.product_domain === "loanline") {
    return {
      ...lease.loanTerms,
      borrower_name: lease.tenant,
      property_name: lease.property,
      lender_name: lease.suite,
      document_type: lease.loanTerms.document_type || "Loan Agreement",
      origination_date: lease.leaseCommencement,
      first_payment_date: lease.rentCommencement,
      maturity_date: lease.expiration,
      field_reviews: normalizeFieldReviews(lease.fieldReviews),
    };
  }
  return {
    tenant_name: lease.tenant,
    property_name: lease.property,
    suite_or_unit: lease.suite,
    lease_type: lease.type,
    leased_square_feet: lease.rsf,
    lease_commencement_date: lease.leaseCommencement,
    rent_commencement_date: lease.rentCommencement,
    lease_expiration_date: lease.expiration,
    cam_terms: normalizeCamTerms(lease.camTerms),
    base_rent_schedule: lease.rentSteps.map((step) => ({
      start_date: step.start,
      end_date: step.end,
      monthly_rent: step.rent,
      confidence: "User Reviewed",
    })),
    field_reviews: normalizeFieldReviews(lease.fieldReviews),
  };
}

function currentEvidenceList() {
  return state.lease.sourceEvidence?.length ? state.lease.sourceEvidence : fallbackEvidence();
}

function effectiveFieldReviews() {
  const reviews = normalizeFieldReviews(state.lease.fieldReviews);
  weakEvidenceItems().forEach(({ key }) => {
    if (!reviews[key].comment && reviews[key].status === "AI Extracted") {
      reviews[key] = { ...reviews[key], status: "Needs Support" };
    }
  });
  return reviews;
}

function evidenceForField(key) {
  const needles = evidenceFieldMap[key] || [];
  return currentEvidenceList().find((item) => {
    const field = String(item.field || "").toLowerCase();
    return needles.some((needle) => field.includes(needle));
  });
}

function isWeakEvidence(item) {
  if (!item) return true;
  const confidence = String(item.confidence || "").toLowerCase();
  return !item.source_clause || confidence === "low" || confidence === "" || confidence === "needs review";
}

function evidenceConfidenceLabel(item = {}) {
  const confidence = String(item.confidence || item.source_status || "").toLowerCase();
  if (confidence === "high" || confidence === "captured") return "Strong support";
  if (confidence === "medium" || confidence === "demo") return "Support available";
  if (confidence === "low") return "Needs support";
  if (item.source_clause || item.source_page) return "Support available";
  return "Needs review";
}

function evidenceTone(item = {}) {
  const label = evidenceConfidenceLabel(item);
  if (label === "Strong support") return "green";
  if (label === "Needs support" || label === "Needs review") return "amber";
  return "blue";
}

function evidenceFieldKey(item = {}) {
  const haystack = `${item.field || ""} ${item.evidence_type || ""}`.toLowerCase();
  return Object.entries(evidenceFieldMap).find(([, needles]) => needles.some((needle) => haystack.includes(needle)))?.[0] || "";
}

function evidenceReviewState(item = {}) {
  const key = evidenceFieldKey(item);
  const review = key ? normalizeFieldReviews(state.lease.fieldReviews)[key] || {} : {};
  const persisted = item.evidence_review || {};
  const persistedStatus = item.review_status || persisted.status || "";
  const needsSupport = persistedStatus === "Needs Support";
  const reviewed = persistedStatus === "Accepted" || (!needsSupport && ["Reviewed", "User Edited"].includes(review.status));
  const comment = persisted.comment || item.reviewer_comment || review.comment || "";
  return {
    key,
    reviewed,
    needsSupport,
    comment,
    persistedStatus,
    reviewedBy: persisted.reviewed_by || item.reviewed_by || "",
    reviewedAt: persisted.reviewed_at || item.reviewed_at || "",
    label: persistedStatus === "Accepted" ? "Source Accepted" : persistedStatus === "Needs Support" ? "Needs Support" : reviewed ? "Reviewed" : comment ? "Comment added" : "Open",
  };
}

function evidenceSummary(list = currentEvidenceList()) {
  const total = list.length;
  const strong = list.filter((item) => evidenceConfidenceLabel(item) === "Strong support").length;
  const needsReview = list.filter((item) => isWeakEvidence(item) || evidenceReviewState(item).needsSupport).length;
  const reviewed = list.filter((item) => evidenceReviewState(item).reviewed).length;
  const exceptions = list.filter((item) => evidenceReviewState(item).needsSupport).length;
  return { total, strong, needsReview, reviewed, exceptions };
}

function filteredEvidenceItems(list = currentEvidenceList()) {
  return list
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => {
      if (state.evidenceFilter === "needs_support") return evidenceReviewState(item).needsSupport || isWeakEvidence(item) || !evidenceReviewState(item).reviewed;
      if (state.evidenceFilter === "accepted") return evidenceReviewState(item).reviewed;
      return true;
    });
}

function weakEvidenceItems() {
  return requiredReviewKeys
    .map((key) => ({ key, label: reviewFieldLabels[key], evidence: evidenceForField(key) }))
    .filter((item) => isWeakEvidence(item.evidence) || evidenceReviewState(item.evidence || {}).needsSupport);
}

function preSubmitChecklist() {
  const persisted = Object.fromEntries(((state.lease.reviewChecklist?.items || state.reviewChecklist || [])).map((item) => [item.key || item.item_key || item.label, item]));
  const reviews = effectiveFieldReviews();
  const warnings = validateLease(state.lease);
  const blockers = blockingLeaseErrors(state.lease);
  const requiredUnreviewed = requiredReviewKeys.filter((key) => !["Reviewed", "User Edited"].includes(reviews[key]?.status));
  const weakItems = weakEvidenceItems();
  const unaddressedWeak = weakItems.filter(({ key, evidence }) => evidenceReviewState(evidence || {}).needsSupport || (reviews[key]?.status !== "Reviewed" && !reviews[key]?.comment));
  const gapWarnings = warnings.filter((warning) => /gap|overlap|uncovered|missing period|\$0\.00/i.test(warning));
  const scheduleReviewed = ["rentEscalation", "freeRent"].some((key) => ["Reviewed", "User Edited"].includes(reviews[key]?.status) || reviews[key]?.comment);
  const amendmentIssues = amendmentFieldReviewIssues();
  const requiredUnreviewedFields = requiredUnreviewed.map((key) => ({ key, label: reviewFieldLabels[key] || key }));
  const weakFields = weakItems.map(({ key, label }) => ({ key, label }));
  const unaddressedWeakFields = unaddressedWeak.map(({ key, label }) => ({ key, label }));
  return [
    {
      key: "required_fields_reviewed",
      label: "Required fields reviewed",
      detail: requiredUnreviewed.length ? `${requiredUnreviewed.length} field${requiredUnreviewed.length === 1 ? "" : "s"} still need review: ${requiredUnreviewedFields.map((item) => item.label).join(", ")}` : "Core asset intake fields have review status",
      fields: requiredUnreviewedFields,
      ok: requiredUnreviewed.length === 0,
      required: true,
    },
    {
      key: "source_evidence_attached",
      label: "Asset evidence attached",
      detail: unaddressedWeak.length ? `${unaddressedWeak.length} field${unaddressedWeak.length === 1 ? "" : "s"} need review or comment: ${unaddressedWeakFields.map((item) => item.label).join(", ")}` : "Asset support has been reviewed",
      fields: unaddressedWeakFields,
      ok: unaddressedWeak.length === 0,
      required: true,
    },
    {
      key: "no_blocking_date_errors",
      label: "No blocking date errors",
      detail: blockers.length ? blockers[0] : "Submission blockers clear",
      ok: blockers.length === 0,
      blocking: blockers.length > 0,
      required: true,
    },
    {
      key: "rent_schedule_coverage_reviewed",
      label: "Depreciation inputs reviewed",
      detail: scheduleReviewed ? "Useful-life, method, convention, and capitalization recommendation have support or reviewer acknowledgement" : "Review useful-life, method, convention, and capitalization recommendation before submission",
      fields: !scheduleReviewed ? [{ key: "rentEscalation", label: "Useful Life / Method / Convention" }, { key: "freeRent", label: "Capitalization Recommendation" }] : [],
      ok: gapWarnings.length === 0 || scheduleReviewed,
      required: true,
    },
    {
      key: "weak_evidence_addressed",
      label: "Weak evidence addressed",
      detail: unaddressedWeak.length ? `${unaddressedWeak.length} item${unaddressedWeak.length === 1 ? "" : "s"} need a note or Reviewed status: ${unaddressedWeakFields.map((item) => item.label).join(", ")}` : "Low-confidence items are addressed",
      fields: unaddressedWeakFields,
      ok: unaddressedWeak.length === 0,
      required: true,
    },
    {
      key: "free_rent_reviewed",
      label: "Capitalization recommendation checked",
      detail: state.lease.freeRent ? `Recommendation: ${state.lease.freeRent}` : "No capitalization recommendation captured yet",
      ok: true,
      required: true,
    },
    {
      key: "slr_schedule_reviewed",
      label: "Depreciation schedule reviewed",
      detail: `${scheduleFor(state.lease).length} monthly depreciation row${scheduleFor(state.lease).length === 1 ? "" : "s"} generated`,
      ok: scheduleFor(state.lease).length > 0,
      required: true,
    },
    {
      key: "amendment_field_reviews_complete",
      label: "Amendment field reviews complete",
      detail: amendmentIssues.length ? amendmentIssues[0].detail : "All changed amendment terms have acceptable saved dispositions",
      ok: amendmentIssues.length === 0,
      blocking: amendmentIssues.some((item) => item.blocking),
      required: true,
    },
  ].map((item) => {
    const saved = persisted[item.key] || {};
    const autoCertified = item.ok && !item.blocking;
    return {
      ...item,
      certified: Boolean(saved.certified) || autoCertified,
      comment: saved.comment || saved.reviewer_comment || "",
      certified_by: saved.certified_by || (autoCertified ? state.user : ""),
      certified_at: saved.certified_at || "",
    };
  });
}

function amendmentFieldReviewIssues() {
  const comparison = state.lease.versionComparison || {};
  if (!comparison.available || !(comparison.term_changes || []).length) return [];
  const reviews = comparison.field_reviews || {};
  return (comparison.term_changes || []).flatMap((row) => {
    const key = comparisonNoteKey(row, comparison);
    const review = reviews[key] || {};
    const label = row.field || key;
    if (!review.disposition) return [{ key, label, disposition: "Unreviewed", detail: `${label}: save a field disposition before submission.`, blocking: true }];
  if (review.disposition === "Accepted" && !review.source_verified) return [{ key, label, disposition: review.disposition, detail: `${label}: verify modification evidence before accepting the field.`, blocking: true }];
    if (review.disposition === "Needs Support") return [{ key, label, disposition: review.disposition, detail: `${label}: Needs Support must be resolved before submission.`, blocking: true }];
    if (["Adjusted", "Excluded"].includes(review.disposition) && !String(review.note || "").trim()) {
      return [{ key, label, disposition: review.disposition, detail: `${label}: reviewer note is required.`, blocking: true }];
    }
    return [];
  });
}

function approverExceptions() {
  const reviews = effectiveFieldReviews();
  const fields = Object.keys(reviewFieldLabels)
    .map((key) => {
      const review = reviews[key];
      const evidence = evidenceForField(key);
      const evidenceState = evidenceReviewState(evidence || {});
      const needsSupport = evidenceState.needsSupport || review.status === "Needs Support" || isWeakEvidence(evidence);
      const edited = review.status === "User Edited";
      const hasNote = Boolean(review.comment || evidenceState.comment);
      return { key, label: reviewFieldLabels[key], review, evidence, needsSupport, edited, hasNote };
    })
    .filter((item) => item.needsSupport || item.edited || item.hasNote);
  const snapshotChecklist = state.lease.reviewSnapshot?.checklist || state.submittedChecklist || [];
  const warnings = (snapshotChecklist.length ? snapshotChecklist : preSubmitChecklist()).filter((item) => !item.ok);
  const blockers = blockingLeaseErrors(state.lease);
  const amendmentFields = amendmentFieldReviewSummary().filter((item) => item.disposition !== "Accepted" || !item.sourceVerified);
  return { fields, amendmentFields, warnings, blockers };
}

function amendmentFieldReviewSummary() {
  const comparison = state.lease.versionComparison || {};
  if (!comparison.available) return [];
  const reviews = comparison.field_reviews || {};
  return (comparison.term_changes || []).map((row) => {
    const key = comparisonNoteKey(row, comparison);
    const review = reviews[key] || {};
    return {
      key,
      label: row.field || key,
      disposition: review.disposition || "Unreviewed",
      note: review.note || "",
      source: sourceLabel(row),
      sourceVerified: Boolean(review.source_verified),
    };
  });
}


function versionLabel(version) {
  const numeric = Number(version || state.lease.version || 1);
  return Number.isFinite(numeric) ? `${numeric.toFixed(1)}` : String(version || "1.0");
}

function latestAmendmentVersion() {
  return (state.lease.versions || []).find((version) => String(version.version_type || "").toLowerCase().includes("amendment"));
}

function latestAmendmentAnalysis() {
  if (state.amendment.analysis) return state.amendment.analysis;
  const version = latestAmendmentVersion();
  if (!version) return null;
  const detected = safeJson(version.detected_changes_json, {});
  const recommendation = safeJson(version.recommendation_json, {});
  return {
    detected_changes: detected.detected_changes || [],
    recommended_treatment: recommendation.recommended_treatment || "",
    recommendation_rationale: recommendation.rationale || recommendation.recommendation_rationale || "",
    review_questions: recommendation.review_questions || [],
    source_evidence: recommendation.source_evidence || [],
    field_reviews: recommendation.field_reviews || {},
    reviewer_action: recommendation.reviewer_action || "",
    override_reason: recommendation.override_reason || "",
  };
}

function safeJson(value, fallback) {
  if (!value) return fallback;
  if (typeof value === "object") return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function amendmentImpactedFieldKeys(analysis = latestAmendmentAnalysis()) {
  const detected = analysis?.detected_changes || [];
  const keys = new Set();
  detected.forEach((change) => {
    const text = `${change.change_type || ""} ${change.description || ""}`.toLowerCase();
    if (/term|extension|expiration|early termination|renewal/.test(text)) keys.add("expiration");
    if (/rent|consideration|payment|abatement|free rent/.test(text)) {
      keys.add("rentCommencement");
      keys.add("freeRent");
    }
    if (/space|square|rsf|premises|scope/.test(text)) keys.add("rsf");
  });
  return [...keys];
}

function reviewsWithAmendmentImpacts(reviews, analysis) {
  return amendmentImpactedFieldKeys(analysis).reduce((next, key) => nextFieldReviews(next, key, { status: "Needs Support", comment: "Review modification impact and loan evidence." }), normalizeFieldReviews(reviews));
}

function isLeaseLocked() {
  return Boolean(state.lease.locked) || state.lease.status === "Approved & Locked";
}

function appUsers() {
  if (!state.adminUsers.length) return users;
  return state.adminUsers.reduce((acc, user) => {
    if (user.active === 0 || user.active === false) return acc;
    acc[user.full_name] = { role: user.role, title: user.title || user.role, email: user.email || "" };
    return acc;
  }, {});
}

function usersByRole(role) {
  return Object.entries(appUsers()).filter(([, profile]) => profile.role === role).map(([name]) => name);
}

function approvalRuleForProperty(propertyName) {
  const property = propertyList().find((item) => item.property_name === propertyName);
  if (!property) return null;
  return state.approvalRules.find((rule) => Number(rule.property_id) === Number(property.id)) || null;
}

function currentUserRole() {
  return appUsers()[state.user]?.role || state.role;
}

function syncRoleForUser(user) {
  return appUsers()[user]?.role || state.role;
}

function applyAuthenticatedUser(user, token = state.sessionToken) {
  localStorage.setItem("loanline_session", token);
  return {
    authStatus: "authenticated",
    sessionToken: token,
    user: user.full_name,
    role: user.role,
    apiStatus: "idle",
    apiMessage: "",
  };
}

function applyLocalDemoLogin(email = state.loginDraft.email) {
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const user = paylineDemoAccounts[normalizedEmail] || paylineDemoAccounts["sarah.smith@example.com"];
  return {
    ...applyAuthenticatedUser(user, `payline-local-demo:${normalizedEmail || "reviewer"}`),
    view: "recordline",
    loginDraft: { email: normalizedEmail || "sarah.smith@example.com", password: "" },
    apiStatus: "success",
    apiMessage: "Signed in with local RecordLine demo mode.",
  };
}

function canEditLease() {
  return !isLeaseLocked() && currentUserRole() === "Reviewer" && state.user === state.lease.reviewer;
}

function canSubmitForApproval() {
  return canEditLease()
    && blockingLeaseErrors(state.lease).length === 0
    && amendmentFieldReviewIssues().length === 0
    && checklistComplete(preSubmitChecklist());
}

function canApproveLease() {
  return !isLeaseLocked()
    && state.lease.status === "Pending Approval"
    && currentUserRole() === "Approver"
    && state.user === state.lease.approver
    && state.user !== state.lease.reviewer
    && state.user !== state.lease.uploadedBy;
}

function canSendBackLease() {
  return !isLeaseLocked()
    && state.lease.status === "Pending Approval"
    && currentUserRole() === "Approver"
    && state.user === state.lease.approver;
}

function canStartAmendment() {
  return currentUserRole() === "Reviewer" && state.user === state.lease.reviewer;
}

function submitDisabledReason() {
  if (canSubmitForApproval()) return "";
  const restrictions = controlRestrictions();
  if (restrictions.length) return restrictions[0];
  const blockers = blockingLeaseErrors(state.lease);
  if (blockers.length) return blockers[0];
  const checklistItem = preSubmitChecklist().find((item) => item.required && !item.ok);
  if (checklistItem) return checklistItem.detail || checklistItem.label;
  return "Complete the required review checks before submitting.";
}

function approvalDisabledReason(packet = approvalPacketModel()) {
  if (canApproveLease() && !packet.blockers.length) return "";
  const controls = approvalControlMessages();
  if (controls.length) return controls[0];
  if (packet.blockers.length) return packet.blockers[0].detail || packet.blockers[0].label || "Resolve the blocking item before approval.";
  return "Review the packet before approving.";
}

function amendmentDisabledReason() {
  if (!canStartAmendment()) return amendmentControlMessages()[0] || "Only the assigned reviewer can create an amendment package.";
  if (!selectedAmendmentFile) return "Select a modification PDF first, or use Demo tools.";
  if (state.amendment.status === "loading") return "Analysis is already running.";
  return "";
}

function controlRestrictions() {
  const restrictions = [];
  if (isLeaseLocked()) restrictions.push(`Version ${versionLabel()} is approved and locked. Create an amendment to make changes.`);
  if (currentUserRole() !== "Reviewer") restrictions.push("Only the assigned reviewer can edit and submit the lease package.");
  if (currentUserRole() === "Reviewer" && state.user !== state.lease.reviewer) restrictions.push(`This lease is assigned to ${state.lease.reviewer} for review.`);
  const amendmentIssues = amendmentFieldReviewIssues();
  if (amendmentIssues.length) restrictions.push(amendmentIssues[0].detail);
  return restrictions;
}

async function saveDraft() {
  if (!canEditLease()) {
    setState({ apiStatus: "error", apiMessage: controlRestrictions()[0] || "You are not assigned to edit this lease." });
    return;
  }
  if (!state.backendLeaseId) {
    setState((current) => ({ ...current, lease: { ...current.lease, status: "Draft Saved" } }));
    return;
  }
  try {
    const payload = await apiFetch(`/leases/${state.backendLeaseId}/terms`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ user: state.user, terms: termsFromLease(state.lease) }),
    });
    setState((current) => ({
      ...current,
      apiStatus: "success",
      apiMessage: "Draft saved to the backend.",
      lease: leaseFromApi(payload, current.lease),
      leaseCollection: upsertLeaseSummary(current.leaseCollection, leaseSummaryFromApi(payload)),
      audit: (payload.audit_log || current.audit).map((row) => Array.isArray(row)
        ? row
        : [row.timestamp, row.user, row.action, row.notes || row.status || ""]),
    }));
  } catch (error) {
    setState({ apiStatus: "error", apiMessage: error.message });
  }
}

async function workflowAction(path, successView = state.view) {
  const notes = path === "approve"
    ? document.querySelector("[data-approval-comment]")?.value || ""
    : document.querySelector("[data-send-back-reason]")?.value || "";
  if (path === "submit" && !canSubmitForApproval()) {
    setState({ certificationOpen: false, apiStatus: "error", apiMessage: controlRestrictions()[0] || "Only the assigned reviewer can submit this lease for approval." });
    return;
  }
  if (path === "approve" && !canApproveLease()) {
    setState({ apiStatus: "error", apiMessage: "Only the assigned approver can approve, and they cannot be the uploader or reviewer for this version." });
    return;
  }
  if (path === "send-back" && !canSendBackLease()) {
    setState({ apiStatus: "error", apiMessage: "Only the assigned approver can send this lease back." });
    return;
  }
  if (path === "send-back" && !notes.trim()) {
    setState({ apiStatus: "error", apiMessage: "Enter a send back reason before returning the lease to the reviewer." });
    return;
  }
  const checklist = path === "submit" ? collectCertificationChecklist() : undefined;
  if (!state.backendLeaseId) {
    setState({
      view: successView,
      certificationOpen: false,
      submittedChecklist: checklist || state.submittedChecklist,
      approvalDecisionMode: "",
      approvalNotes: path === "approve" ? notes : state.approvalNotes,
      sendBackReason: path === "send-back" ? notes : state.sendBackReason,
      apiStatus: "success",
      apiMessage: path === "send-back" ? "Lease returned to reviewer." : "Workflow status saved.",
      demoCompletion: demoCompletionForWorkflow(path),
      lease: {
        ...state.lease,
        status: path === "submit" ? "Pending Approval" : path === "approve" ? "Approved & Locked" : "Draft",
        locked: path === "approve",
        versions: state.lease.versions.map((version) => Number(version.version_no) === Number(state.lease.version)
          ? { ...version, status: path === "submit" ? "Pending Approval" : path === "approve" ? "Approved & Locked" : "Draft" }
          : version),
      },
      audit: [[nowAuditDisplay(), state.user, path === "submit" ? "Submitted for approval" : path === "approve" ? "Approved" : "Sent back", notes || `Version ${versionLabel()} ${path}`], ...state.audit],
    });
    return;
  }
  try {
    const payload = await apiFetch(`/leases/${state.backendLeaseId}/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ user: state.user, role: state.role, notes, terms: path === "submit" ? termsFromLease(state.lease) : undefined, checklist }),
    });
    setState((current) => ({
      ...current,
      view: successView,
      certificationOpen: false,
      approvalDecisionMode: "",
      submittedChecklist: checklist || current.submittedChecklist,
      approvalNotes: path === "approve" ? notes : current.approvalNotes,
      sendBackReason: path === "send-back" ? notes : current.sendBackReason,
      apiStatus: "success",
      apiMessage: "Workflow status saved.",
      demoCompletion: demoCompletionForWorkflow(path),
      lease: leaseFromApi(payload, current.lease),
      leaseCollection: upsertLeaseSummary(current.leaseCollection, leaseSummaryFromApi(payload)),
      audit: (payload.audit_log || current.audit).map((row) => Array.isArray(row)
        ? row
        : [row.timestamp, row.user, row.action, row.notes || row.status || ""]),
    }));
  } catch (error) {
    setState({ apiStatus: "error", apiMessage: error.message });
  }
}

function demoCompletionForWorkflow(path) {
  if (!state.activeDemoScenario) return null;
  if (path === "approve") {
    return {
      title: "Version approved and locked.",
      detail: "The audit trail and final record are ready to inspect.",
      action: "demoOpenAudit",
      actionLabel: "Open Audit Log",
    };
  }
  if (path === "send-back") {
    return {
      title: "Package sent back to the reviewer.",
      detail: "The reviewer response workflow is the next place to inspect.",
      action: "returnDemoLauncher",
      actionLabel: "Launch Reviewer Scenario",
    };
  }
  if (path === "submit") {
    return {
      title: "Package submitted to the approver.",
      detail: "Switch to the approval packet to complete the two-person flow.",
      action: "returnDemoLauncher",
      actionLabel: "Launch Approval Scenario",
    };
  }
  return null;
}

async function analyzeAmendment(useDemo = false) {
  if (!canStartAmendment()) {
    setState((current) => ({ ...current, amendment: { ...current.amendment, status: "error", message: controlRestrictions()[0] || "Only the assigned reviewer can upload and analyze amendments." } }));
    return;
  }
  if (!selectedAmendmentFile && !useDemo) {
    setState((current) => ({ ...current, amendment: { ...current.amendment, status: "error", message: "Upload a modification document before running analysis." } }));
    return;
  }
  if (useDemo) {
    selectedAmendmentBytes = null;
    loadedAmendmentPdfDocument = null;
    lastRenderedAmendmentPdfKey = "";
  }
  setState((current) => ({ ...current, amendment: { ...current.amendment, status: "loading", fileName: useDemo ? "Demo Amendment - Term and Rent.pdf" : current.amendment.fileName, message: "Analyzing amendment against the current lease version..." } }));
  if (!state.backendLeaseId) {
    const fallback = fallbackAmendmentAnalysis();
    setState((current) => ({
      ...current,
      amendment: { ...current.amendment, status: "success", message: "Amendment preview ready. Confirm before creating the next version.", analysis: fallback, pendingVersion: true, pendingFromVersion: Number(current.lease.version || 1), pendingToVersion: Number(current.lease.version || 1) + 1, pendingUseDemo: useDemo },
      selectedAmendmentEvidenceIndex: 0,
    }));
    return;
  }
  try {
    const form = new FormData();
    form.append("user", state.user);
    if (!useDemo) form.append("file", selectedAmendmentFile);
    const payload = await apiFetch(`/leases/${state.backendLeaseId}/amendments/${useDemo ? "demo-preview" : "preview"}`, {
      method: "POST",
      body: form,
    });
    const analysis = payload.analysis || {};
    setState((current) => {
      return {
        ...current,
        apiStatus: "success",
        apiMessage: `Amendment preview ready for Version ${versionLabel(payload.to_version)}. Confirm before creating the version.`,
        amendment: {
          ...current.amendment,
          status: "success",
          message: `Preview ready. Review proposed Version ${versionLabel(payload.to_version)} before creating it.`,
          analysis,
          pendingVersion: true,
          pendingFromVersion: payload.from_version,
          pendingToVersion: payload.to_version,
          pendingUseDemo: useDemo,
        },
        selectedAmendmentEvidenceIndex: 0,
      };
    });
  } catch (error) {
    setState((current) => ({ ...current, amendment: { ...current.amendment, status: "error", message: error.message } }));
  }
}

async function createAmendmentVersion() {
  const analysis = state.amendment.analysis;
  if (!analysis || !state.amendment.pendingVersion) {
    setState((current) => ({ ...current, amendment: { ...current.amendment, status: "error", message: "Run amendment analysis before creating a version." } }));
    return;
  }
  setState((current) => ({ ...current, amendment: { ...current.amendment, status: "loading", message: `Creating Version ${versionLabel(current.amendment.pendingToVersion)}...` } }));
  if (!state.backendLeaseId) {
    setState((current) => ({
      ...current,
      amendment: { ...current.amendment, status: "success", message: `Version ${versionLabel(current.amendment.pendingToVersion)} created. Review the comparison before approval routing.`, pendingVersion: false },
      lease: {
        ...current.lease,
        status: "Draft",
        locked: false,
        version: versionLabel(current.amendment.pendingToVersion),
        fieldReviews: reviewsWithAmendmentImpacts(current.lease.fieldReviews, analysis),
        versions: [
          { version_no: current.amendment.pendingToVersion, version_type: "Amendment", status: "Draft", document_name: current.amendment.fileName || "Amendment.pdf", created_at: nowAuditDisplay(), detected_changes_json: JSON.stringify({ detected_changes: analysis.detected_changes }), recommendation_json: JSON.stringify({ recommended_treatment: analysis.recommended_treatment, rationale: analysis.recommendation_rationale }) },
          ...(current.lease.versions || []),
        ],
      },
      changes: amendmentChangesForQueue(analysis),
    }));
    return;
  }
  try {
    const form = new FormData();
    form.append("user", state.user);
    form.append("analysis_json", JSON.stringify(analysis));
    form.append("preview_from_version", String(state.amendment.pendingFromVersion || state.lease.version || 1));
    if (!state.amendment.pendingUseDemo && selectedAmendmentFile) form.append("file", selectedAmendmentFile);
    const payload = await apiFetch(`/leases/${state.backendLeaseId}/amendments/create`, { method: "POST", body: form });
    const leasePayload = payload.lease || {};
    setState((current) => {
      const nextLease = leaseFromApi(leasePayload, current.lease);
      return {
        ...current,
        apiStatus: "success",
        apiMessage: `Version ${versionLabel(nextLease.version)} created. Comparison is ready for review.`,
        amendment: { ...current.amendment, status: "success", message: `Version ${versionLabel(nextLease.version)} created. Review the comparison before approval routing.`, analysis, pendingVersion: false },
        lease: { ...nextLease, fieldReviews: reviewsWithAmendmentImpacts(nextLease.fieldReviews, analysis) },
        leaseCollection: upsertLeaseSummary(current.leaseCollection, leaseSummaryFromApi(leasePayload)),
        changes: amendmentChangesForQueue(analysis),
        audit: (leasePayload.audit_log || current.audit).map((row) => Array.isArray(row) ? row : [row.timestamp, row.user, row.action, row.notes || row.status || ""]),
      };
    });
  } catch (error) {
    setState((current) => ({ ...current, amendment: { ...current.amendment, status: "error", message: error.message } }));
  }
}

function cancelAmendmentPreview() {
  setState((current) => ({ ...current, amendment: { ...current.amendment, status: "idle", message: "Amendment preview canceled. No version was created.", analysis: null, pendingVersion: false, pendingFromVersion: null, pendingToVersion: null, pendingUseDemo: false } }));
}

function fallbackAmendmentAnalysis() {
  return {
    detected_changes: [
      { change_type: "Term Extension", description: "Amendment appears to extend the lease term by 24 months.", source_page: "1", source_clause: "Tenant and Landlord agree to extend the term.", confidence: "Demo" },
      { change_type: "Rent Change", description: "Base rent appears to increase beginning 07/01/2025.", source_page: "1", source_clause: "Base rent shall increase effective July 1, 2025.", confidence: "Demo" },
    ],
    recommended_treatment: "Appears to be lease modification",
    recommendation_rationale: "This appears to modify the existing lease because the amendment changes term and fixed payments for the same tenant and premises.",
    review_questions: ["Confirm whether any additional space was added.", "Confirm whether the new rent is standalone market pricing."],
  };
}

function amendmentChangesForQueue(analysis) {
  const changes = (analysis.detected_changes || []).map((change) => ({
    label: change.change_type || "Detected Change",
    detail: change.description || change.source_clause || "Review amendment support.",
    tone: String(change.confidence || "").toLowerCase() === "low" ? "warn" : "ok",
  }));
  return changes.length ? changes : [{ label: "Amendment Reviewed", detail: analysis.recommendation_rationale || "No discrete changes were detected.", tone: "warn" }];
}

async function recordAmendmentDecision(action, reason) {
  if (!canEditLease()) {
    setState({ apiStatus: "error", apiMessage: controlRestrictions()[0] || "Only the assigned reviewer can decide amendment treatment." });
    return;
  }
  const detail = action === "Override"
    ? `Reviewer overrode recommendation: ${reason}`
    : `Reviewer accepted recommendation: ${state.amendment.analysis?.recommended_treatment || "Needs further review"}`;
  if (state.backendLeaseId) {
    try {
      const payload = await apiFetch(`/leases/${state.backendLeaseId}/amendments/decision`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ user: state.user, action, reason }),
      });
      setState((current) => ({
        ...current,
        apiStatus: "success",
        apiMessage: "Amendment decision saved to the version record. Submit the updated version for approval when ready.",
        amendment: { ...current.amendment, userAction: action, overrideReason: reason, status: "success", message: detail },
        lease: leaseFromApi(payload, current.lease),
        leaseCollection: upsertLeaseSummary(current.leaseCollection, leaseSummaryFromApi(payload)),
        changes: [{ label: `Recommendation ${action}`, detail, tone: action === "Override" ? "warn" : "ok" }, ...current.changes],
        audit: (payload.audit_log || current.audit).map((row) => Array.isArray(row)
          ? row
          : [row.timestamp, row.user, row.action, row.notes || row.status || ""]),
      }));
      return;
    } catch (error) {
      setState((current) => ({ ...current, amendment: { ...current.amendment, status: "error", message: error.message }, apiStatus: "error", apiMessage: error.message }));
      return;
    }
  }
  setState((current) => ({
    ...current,
    apiStatus: "success",
    apiMessage: "Amendment decision recorded. Submit the updated version for approval when ready.",
    amendment: { ...current.amendment, userAction: action, overrideReason: reason, status: "success", message: detail },
    changes: [{ label: `Recommendation ${action}`, detail, tone: action === "Override" ? "warn" : "ok" }, ...current.changes],
    audit: [[nowAuditDisplay(), current.user, `Amendment ${action}`, detail], ...current.audit],
  }));
}

async function saveAmendmentFieldReview(fieldKey) {
  const comparison = state.lease.versionComparison || {};
  const row = (comparison.term_changes || []).find((item) => String(item.field_key || item.field) === fieldKey);
  const review = comparisonFieldReview(row || { field_key: fieldKey }, comparison);
  if (review.disposition === "Unreviewed") {
    setState({ apiStatus: "error", apiMessage: "Select a field disposition before saving." });
    return;
  }
  if (["Needs Support", "Excluded", "Adjusted"].includes(review.disposition) && !review.note.trim()) {
    setState({ apiStatus: "error", apiMessage: "Reviewer note is required for this disposition." });
    return;
  }
  if (review.disposition === "Accepted" && !review.sourceVerified) {
      setState({ apiStatus: "error", apiMessage: "Mark loan evidence reviewed before accepting this changed field." });
    return;
  }
  if (!state.backendLeaseId) {
    setState({ apiStatus: "success", apiMessage: "Field review saved locally for this demo record." });
    return;
  }
  try {
    const payload = await apiFetch(`/leases/${state.backendLeaseId}/amendments/field-review`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        user: state.user,
        field_key: fieldKey,
        field_label: row?.field || fieldKey,
        disposition: review.disposition,
        note: review.note,
        source_verified: Boolean(review.sourceVerified),
      }),
    });
    setState((current) => ({
      ...current,
      apiStatus: "success",
      apiMessage: "Amendment field review saved.",
      lease: leaseFromApi(payload, current.lease),
      leaseCollection: upsertLeaseSummary(current.leaseCollection, leaseSummaryFromApi(payload)),
      audit: (payload.audit_log || current.audit).map((auditRow) => Array.isArray(auditRow) ? auditRow : [auditRow.timestamp, auditRow.user, auditRow.action, auditRow.notes || auditRow.status || ""]),
    }));
  } catch (error) {
    setState({ apiStatus: "error", apiMessage: error.message });
  }
}

async function applyAmendmentFieldDisposition(fieldKey, disposition) {
  if (!fieldKey || !disposition) return;
  const needsComment = ["Needs Support", "Excluded", "Adjusted"].includes(disposition);
  setState((current) => ({
    ...current,
    activeComparisonCommentKey: needsComment ? fieldKey : current.activeComparisonCommentKey === fieldKey ? "" : current.activeComparisonCommentKey,
    comparisonReviewDrafts: {
      ...current.comparisonReviewDrafts,
      [fieldKey]: {
        ...(current.comparisonReviewDrafts[fieldKey] || {}),
        disposition,
        sourceVerified: disposition === "Accepted" ? true : Boolean(current.comparisonReviewDrafts[fieldKey]?.sourceVerified),
      },
    },
  }));
  if (!needsComment) await saveAmendmentFieldReview(fieldKey);
}

function openCertification() {
  const blockers = blockingLeaseErrors(state.lease);
  if (blockers.length) {
    setState({ apiStatus: "error", apiMessage: "Correct blocking validation errors before submitting for approval." });
    return;
  }
  if (!canSubmitForApproval()) {
    setState({ apiStatus: "error", apiMessage: controlRestrictions()[0] || "Only the assigned reviewer can submit this lease for approval." });
    return;
  }
  setState({ certificationOpen: true });
}

function icon(name) {
  const paths = {
    home: "M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z",
    lease: "M6 3h9l3 3v15H6z M15 3v4h4 M9 11h6 M9 15h6",
    payline: "M6 3h12v18H6z M9 7h6 M9 11h6 M9 15h3 M16 15h.01",
    review: "M5 12l4 4L19 6",
    approval: "M12 3l7 4v5c0 5-3 8-7 9-4-1-7-4-7-9V7z",
    change: "M4 12a8 8 0 0 1 13-6 M20 12a8 8 0 0 1-13 6 M17 3v5h-5 M7 21v-5h5",
    report: "M5 3h14v18H5z M8 8h8 M8 12h8 M8 16h5",
    chart: "M4 19h16 M7 16V9 M12 16V5 M17 16v-7",
    checklist: "M5 7h2 M10 7h9 M5 12h2 M10 12h9 M5 17h2 M10 17h9",
    calculator: "M6 3h12v18H6z M9 7h6 M9 11h2 M13 11h2 M9 15h2 M13 15h2",
    journal: "M5 4h14v16H5z M8 8h8 M8 12h8 M8 16h5",
    settings: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M4 12h2 M18 12h2 M12 4v2 M12 18v2 M6.3 6.3l1.4 1.4 M16.3 16.3l1.4 1.4 M17.7 6.3l-1.4 1.4 M7.7 16.3l-1.4 1.4",
    help: "M9.5 9a2.5 2.5 0 1 1 4.3 1.7c-.9.9-1.8 1.4-1.8 2.8 M12 18h.01 M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
    search: "M10.5 5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z M15 15l4 4",
    folder: "M3 6h7l2 2h9v10H3z",
    upload: "M12 17V6 M7 11l5-5 5 5 M5 19h14",
    bell: "M18 16v-5a6 6 0 0 0-12 0v5l-2 2h16z M10 20h4",
    lock: "M7 10V8a5 5 0 0 1 10 0v2 M6 10h12v11H6z",
    shield: "M12 3l7 4v5c0 5-3 8-7 9-4-1-7-4-7-9V7z M9 12l2 2 4-5",
    plus: "M12 5v14 M5 12h14",
    export: "M12 3v12 M7 8l5-5 5 5 M5 21h14",
    refresh: "M4 12a8 8 0 0 1 13-6 M17 3v5h-5 M20 12a8 8 0 0 1-13 6 M7 21v-5h5",
    check: "M5 12l4 4L19 6",
    warning: "M12 3l10 18H2z M12 9v5 M12 18h.01",
    close: "M6 6l12 12 M18 6L6 18",
    chevronLeft: "M15 18l-6-6 6-6",
    chevronRight: "M9 6l6 6-6 6",
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name] || paths.lease}"/></svg>`;
}

function sidebar() {
  const allItems = [
    ["recordline", "Dashboard", "home"],
    ["recordline-hierarchy", "Entities", "folder"],
    ["recordline-coa", "Chart", "journal"],
    ["recordline-tb", "Trial Balance", "checklist"],
    ["recordline-gl", "GL Drilldown", "search"],
    ["recordline-journals", "Journals", "calculator"],
    ["recordline-reconciliations", "Reconciliations", "review"],
    ["recordline-operations", "Operations", "checklist"],
    ["recordline-production", "Production", "shield"],
    ["recordline-governance", "Governance", "shield"],
    ["recordline-close", "Close", "shield"],
    ["recordline-evidence", "Evidence", "lease"],
    ["recordline-migration", "Migration", "refresh"],
    ["recordline-audit", "Audit", "shield"],
    ["admin", "Admin", "settings", ["Admin"]],
  ];
  const role = currentUserRole();
  const items = allItems.filter(([, , , roles]) => !roles || roles.includes(role));
  const activeUsers = appUsers();
  const profile = activeUsers[state.user] || { role: state.role, title: "Team Member" };
  const initials = state.user.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  const toggleLabel = state.sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar";
  return `
    <aside class="sidebar" aria-label="Primary navigation">
      <div class="sidebar-head">
        <button class="brand" data-view="recordline" aria-label="RecordLine home" title="RecordLine">
          <img class="brand-symbol brand-symbol-sidebar" src="${BRAND_SYMBOL_SRC}" alt="RecordLine" />
          <strong>RecordLine</strong>
        </button>
      </div>
      <nav>${items.map(([view, label, glyph]) => `
        <button class="nav-item ${state.view === view ? "active" : ""}" data-view="${view}" title="${escapeAttr(label)}" aria-label="${escapeAttr(label)}">
          ${icon(glyph)}<span>${label}</span>
        </button>`).join("")}</nav>
      <button class="sidebar-toggle" data-action="toggleSidebar" title="${toggleLabel}" aria-label="${toggleLabel}" aria-expanded="${state.sidebarCollapsed ? "false" : "true"}">
        ${icon(state.sidebarCollapsed ? "chevronRight" : "chevronLeft")}<span>${toggleLabel}</span>
      </button>
      <div class="sidebar-account">
        <div class="avatar">${initials}</div>
        <div>
          <strong>${escapeHtml(state.user)}</strong>
          <span>${escapeHtml(profile.title)} | ${escapeHtml(profile.role)}</span>
        </div>
        <button class="ghost small" data-action="logout" title="Sign out" aria-label="Sign out">${icon("close")}<span>Sign Out</span></button>
      </div>
    </aside>`;
}

function topbar(title, subtitle, action = "") {
  return `
    <header class="topbar workflow-header">
      <div class="topbar-title">
        <h1>${title}</h1>
        <p>${subtitle}</p>
      </div>
      ${state.apiMessage ? `<div class="api-toast ${state.apiStatus}">${state.apiMessage}</div>` : ""}
      <div class="top-actions">
        ${action}
        <button class="ghost small help-trigger" data-action="openGuidePanel">${icon("help")}Help</button>
        <button class="icon-button command-trigger" title="Search" aria-label="Search" data-action="openCommandPalette">${icon("search")}</button>
        ${notificationBellMarkup()}
      </div>
    </header>
    ${commandPaletteMarkup()}
    ${guideDrawerMarkup()}
    ${notificationPanelMarkup()}
    ${demoGuideMarkup()}
    ${demoCompletionMarkup()}
    ${demoPresenterMarkup()}`;
}

function workflowHeaderMarkup({ title, subtitle, actions = "" }) {
  return topbar(title, subtitle, actions);
}

function guideButton(topic, label = "Guide") {
  return `<button class="ghost small context-guide-link" data-guide-open="${escapeAttr(topic)}">${icon("help")}${escapeHtml(label)}</button>`;
}

function notificationBellMarkup() {
  const notifications = notificationItems();
  const urgent = notifications.filter((item) => item.priority === "urgent").length;
  return `<button class="icon-button notification-bell ${state.notificationsOpen ? "active" : ""}" title="Notifications" data-action="toggleNotifications">
    ${icon("bell")}
    ${notifications.length ? `<b class="${urgent ? "urgent" : ""}">${notifications.length}</b>` : ""}
  </button>`;
}

function notificationPanelMarkup() {
  if (!state.notificationsOpen) return "";
  const notifications = notificationItems();
  return `<section class="notification-popover" role="dialog" aria-label="Notifications">
    <div class="notification-head">
      <div><strong>Notifications</strong><span>${notifications.length ? `${notifications.length} item${notifications.length === 1 ? "" : "s"} need attention` : "Nothing needs action right now"}</span></div>
      <button class="icon-button subtle" title="Close notifications" data-action="toggleNotifications">${icon("close")}</button>
    </div>
    <div class="notification-list">
      ${notifications.length ? notifications.slice(0, 6).map(notificationItemMarkup).join("") : `<div class="notification-empty">${icon("check")}Your queue is clear.</div>`}
    </div>
    <div class="notification-actions">
      <button class="ghost small" data-view="tasks">${icon("checklist")}Open My Tasks</button>
      <button class="ghost small" data-view="reports">${icon("chart")}Open Reports</button>
    </div>
  </section>`;
}

function notificationItems() {
  const taskItems = taskCenterItems().map((task, index) => ({
    key: `task-${index}`,
    title: task.title,
    detail: `${task.meta}: ${task.detail}`,
    group: task.group,
    priority: task.priority,
    tone: task.tone,
    glyph: task.glyph,
    route: task.route,
    item: task.item,
    view: task.view,
    target: task.target,
    actionLabel: task.route || task.view ? "Open" : "Review",
  }));
  return taskItems.slice(0, 8);
}

function notificationItemMarkup(item) {
  const attrs = item.item
    ? `data-guided-route="${escapeAttr(item.route)}" data-guided-lease-id="${escapeAttr(item.item.id)}" data-guided-backend-id="${escapeAttr(item.item.backendId || "")}"`
    : `data-guided-view="${escapeAttr(item.view || "tasks")}" data-guided-target="${escapeAttr(item.target || "")}"`;
  return `<button class="notification-item ${escapeAttr(item.tone || "blue")}" data-guided-task ${attrs}>
    <span>${icon(item.glyph || "bell")}</span>
    <div>
      <strong>${escapeHtml(item.title)}</strong>
      <small>${escapeHtml(item.detail)}</small>
    </div>
    <em>${escapeHtml(item.priority === "urgent" ? "Now" : item.group || "Open")}</em>
  </button>`;
}

function commandPaletteMarkup() {
  if (!state.commandPaletteOpen) return "";
  const query = state.commandQuery.trim().toLowerCase();
  const commands = commandPaletteItems(query).filter((item) => {
    if (!query) return true;
    return commandSearchText(item).includes(query);
  }).slice(0, 10);
  return `<section class="command-palette-backdrop" data-command-backdrop>
    <div class="command-palette" role="dialog" aria-label="Go to command palette">
      <div class="command-search">
        ${icon("review")}
        <input data-command-search value="${escapeAttr(state.commandQuery)}" placeholder="Search assets, invoices, depreciation, evidence, reports..." autofocus />
        <button class="icon-button subtle" data-action="closeCommandPalette" title="Close">${icon("close")}</button>
      </div>
      <div class="command-results">
        ${commands.length ? commands.map(commandPaletteItemMarkup).join("") : `<div class="command-empty">No shortcuts found.</div>`}
      </div>
    </div>
  </section>`;
}

function guideDrawerMarkup() {
  if (!state.guidePanelOpen) return "";
  const topics = guideTopics();
  const active = topics.find((topic) => topic.key === state.guideTopic) || topics[0];
  const concepts = guideConceptsFor(active.key);
  return `<section class="guide-drawer-backdrop" data-guide-backdrop>
    <aside class="guide-drawer" role="dialog" aria-label="AssetLine help guide">
      <div class="guide-drawer-head">
        <div>
          <span class="eyebrow">Quick Help</span>
          <h2>${escapeHtml(active.label)}</h2>
          <p>${escapeHtml(active.description)}</p>
        </div>
        <button class="icon-button" title="Close help" data-action="closeGuidePanel">${icon("close")}</button>
      </div>
      <div class="guide-drawer-tabs">
        ${topics.map((topic) => `<button class="${topic.key === active.key ? "active" : ""}" data-guide-open="${escapeAttr(topic.key)}">${icon(topic.icon)}<span>${escapeHtml(topic.label)}</span></button>`).join("")}
      </div>
      <div class="guide-drawer-body">
        <section>
          <div class="mini-head"><strong>Do This</strong><span>${active.steps.length}</span></div>
          <div class="guide-drawer-steps">
            ${active.steps.map((step, index) => `<div class="guide-drawer-step">
              <span>${index + 1}</span>
              <div><strong>${escapeHtml(step.title)}</strong><p>${escapeHtml(step.detail)}</p></div>
            </div>`).join("")}
          </div>
        </section>
        <section>
          <div class="mini-head"><strong>Check Before Moving On</strong><span>${active.checks.length}</span></div>
          <ul class="guide-drawer-checks">${active.checks.map((item) => `<li>${icon("check")}${escapeHtml(item)}</li>`).join("")}</ul>
        </section>
        <section>
          <div class="mini-head"><strong>Concepts</strong><span>${concepts.length}</span></div>
          <div class="guide-concept-list">
            ${concepts.map((item) => `<details>
              <summary>${escapeHtml(item.term)}</summary>
              <p>${escapeHtml(item.definition)}</p>
            </details>`).join("")}
          </div>
        </section>
      </div>
      <div class="guide-drawer-actions">
        ${active.actions.slice(0, 2).map((action) => `<button class="${action.primary ? "primary" : "ghost"} small" ${actionAttrs(action)}>${icon(action.icon || "review")}${escapeHtml(action.label)}</button>`).join("")}
      <button class="ghost small" data-view="guidance">${icon("help")}Open Full Guide</button>
        <button class="ghost small" data-action="downloadUserGuide">${icon("export")}Export</button>
      </div>
    </aside>
  </section>`;
}

function commandPaletteItemMarkup(item) {
  return `<button class="command-result" data-command-key="${escapeAttr(item.key)}">
    <span>${icon(item.icon || "review")}</span>
    <div><strong>${escapeHtml(item.label)}</strong><small>${escapeHtml(item.detail)}</small></div>
    <em>${escapeHtml(item.group || "Open")}</em>
  </button>`;
}

function commandSearchText(item) {
  return [item.label, item.detail, item.group, item.searchText, ...(item.keywords || [])].join(" ").toLowerCase();
}

function commandPaletteItems(query = "") {
  const role = currentUserRole();
  const items = [
    { key: "dashboard", label: "Open Fixed Asset Workflow", detail: "Return to today's asset capitalization focus and getting started.", group: "Navigation", icon: "home", view: "dashboard", keywords: ["home"] },
    { key: "tasks", label: "Open My Asset Tasks", detail: "Reviews, approvals, classifications, and support exceptions assigned to you.", group: "Navigation", icon: "checklist", view: "tasks" },
    { key: "leases", label: "Open Asset Register", detail: "Browse asset intake packages, approved assets, and locked records.", group: "Navigation", icon: "lease", view: "leases" },
    { key: "cam", label: "Open Depreciation", detail: "Review depreciation support, schedule readiness, JE support, and exceptions.", group: "Workflow", icon: "report", view: "cam", keywords: ["depreciation", "useful life", "nbv"] },
    { key: "reports", label: "Open Asset Reporting", detail: "Fixed asset readiness and reporting package preview.", group: "Reports", icon: "report", view: "reports" },
    { key: "guide-reviewer", label: "Open Reviewer Guide", detail: "Invoice upload, asset evidence review, and submit workflow.", group: "Guide", icon: "review", guide: "reviewer" },
    { key: "guide-approver", label: "Open Approver Guide", detail: "Asset package review, approve, or send back.", group: "Guide", icon: "approval", guide: "approver" },
    { key: "guide-amendments", label: "Open Capitalization Guide", detail: "Analyze, compare, version, and approve classification or cost-basis changes.", group: "Guide", icon: "change", guide: "amendments" },
    { key: "guide-cam", label: "Open Depreciation Guide", detail: "Useful life setup, depreciation support, evidence, and JE readiness.", group: "Guide", icon: "report", guide: "cam" },
    { key: "guide-exports", label: "Open Export Guide", detail: "Which fixed-asset package to use and what each export includes.", group: "Guide", icon: "export", guide: "exports" },
    { key: "export-user-guide", label: "Export User Guide", detail: "Download AssetLine user guide workbook.", group: "Export", icon: "export", action: "downloadUserGuide" },
  ];
  if (role === "Reviewer" || role === "Admin") {
    items.splice(3, 0,
      { key: "upload", label: "Upload Invoice", detail: "Start a reviewer-owned asset intake package.", group: "Workflow", icon: "upload", view: "upload" },
      { key: "change", label: "Create Capitalization Review", detail: "Analyze a classification, cost-basis, disposal, or support change and create the next version.", group: "Workflow", icon: "change", view: "change", keywords: ["capitalization", "classification", "disposal"] },
    );
  }
  if (role === "Approver" || role === "Admin") {
    items.splice(4, 0, { key: "approvals", label: "Open Asset Approvals", detail: "Asset review packages assigned for decision.", group: "Workflow", icon: "approval", view: "approvals" });
  }
  if (role === "Admin") {
    items.push(
      { key: "admin", label: "Open Admin Setup", detail: "Implementation wizard, users, properties, and approval rules.", group: "Admin", icon: "shield", view: "admin", keywords: ["setup"] },
      { key: "pilot-qa", label: "Open Pilot QA Console", detail: "Track pass, follow-up, blockers, and pilot findings.", group: "Admin", icon: "review", view: "admin", target: ".pilot-qa-panel", keywords: ["qa"] },
      { key: "production-readiness", label: "Open Production Readiness", detail: "Review production gaps and export implementation plan.", group: "Admin", icon: "shield", view: "admin", target: ".production-readiness-panel" },
      { key: "export-pilot", label: "Export Pilot QA Findings", detail: "Download pilot QA workbook.", group: "Export", icon: "export", action: "downloadPilotFindings" },
      { key: "export-production", label: "Export Production Readiness", detail: "Download production readiness workbook.", group: "Export", icon: "export", action: "downloadProductionReadiness" },
    );
  }
  return [...items, ...workflowShortcutCommandItems(query), ...dynamicCommandItems(query)];
}

function workflowShortcutCommandItems(query = "") {
  if (!String(query || "").trim()) return [];
  const role = currentUserRole();
  const items = [
    { key: "workspace-terms", label: "Jump to Asset Inputs", detail: "Review extracted invoice, capitalization, and reviewer fields.", group: "Shortcut", icon: "lease", view: "workspace", workspaceTab: "terms", keywords: ["review inputs", "fields"] },
    { key: "workspace-evidence", label: "Jump to Asset Evidence", detail: "Inspect invoice support, source provenance, and extraction confidence.", group: "Shortcut", icon: "shield", view: "workspace", workspaceTab: "evidence", keywords: ["source", "support", "pdf"] },
    { key: "workspace-schedule", label: "Jump to Depreciation Schedule", detail: "Open useful-life, depreciation, NBV, and accumulated depreciation detail.", group: "Shortcut", icon: "report", view: "workspace", workspaceTab: "schedule", keywords: ["depreciation", "useful life", "nbv"] },
    { key: "workspace-checks", label: "Jump to Review Checks", detail: "Open readiness checks before submission.", group: "Shortcut", icon: "checklist", view: "workspace", workspaceTab: "checks", keywords: ["checklist", "readiness"] },
    { key: "cam-property", label: "Jump to Depreciation Scope", detail: "Confirm property, period, and fixed-asset population.", group: "Shortcut", icon: "report", view: "cam", camStep: "property", keywords: ["depreciation", "setup"] },
    { key: "cam-costs", label: "Jump to Depreciation Inputs", detail: "Review cost basis, useful life, and support status.", group: "Shortcut", icon: "report", view: "cam", camStep: "costs", keywords: ["depreciation", "inputs"] },
    { key: "cam-allocation", label: "Jump to Allocation Review", detail: "Review freight, shipping, installation, and shared-cost allocation support.", group: "Shortcut", icon: "report", view: "cam", camStep: "allocation", keywords: ["allocation", "freight", "installation"] },
    { key: "cam-invoices", label: "Jump to JE Support", detail: "Preview depreciation journal entry support detail.", group: "Shortcut", icon: "export", view: "cam", camStep: "invoices", keywords: ["journal entry", "je"] },
    { key: "cam-export", label: "Jump to Depreciation Export", detail: "Export the depreciation and fixed-asset support package.", group: "Shortcut", icon: "export", view: "cam", camStep: "export", keywords: ["depreciation", "workbook"] },
    { key: "reports-scope", label: "Jump to Report Scope", detail: "Review reporting filters and population.", group: "Shortcut", icon: "report", view: "reports", reportStep: "scope", keywords: ["reports", "filters"] },
    { key: "reports-readiness", label: "Jump to Asset Readiness", detail: "Review fixed-asset readiness by property and owner.", group: "Shortcut", icon: "checklist", view: "reports", reportStep: "readiness", keywords: ["reports", "assets"] },
    { key: "reports-exceptions", label: "Jump to Asset Exceptions", detail: "Review blockers and open fixed-asset reporting items.", group: "Shortcut", icon: "warning", view: "reports", reportStep: "exceptions", keywords: ["reports", "blockers"] },
    { key: "reports-support", label: "Jump to Evidence Support", detail: "Review source coverage and supporting detail.", group: "Shortcut", icon: "shield", view: "reports", reportStep: "support", keywords: ["reports", "evidence"] },
    { key: "reports-package", label: "Jump to Asset Package", detail: "Prepare or export the fixed-asset reporting package.", group: "Shortcut", icon: "export", view: "reports", reportStep: "package", keywords: ["reports", "export"] },
  ];
  if (role === "Reviewer" || role === "Admin") {
    items.push(
      { key: "change-analyze", label: "Jump to Capitalization Analysis", detail: "Upload or analyze a capitalization, disposal, or support change.", group: "Shortcut", icon: "change", view: "change", amendmentStep: "analyze", keywords: ["capitalization", "change"] },
      { key: "change-review", label: "Jump to Asset Change Review", detail: "Review detected category, cost, or useful-life changes.", group: "Shortcut", icon: "change", view: "change", amendmentStep: "review", keywords: ["capitalization", "comparison"] },
      { key: "change-decision", label: "Jump to Capitalization Decision", detail: "Accept or override reviewer-controlled accounting treatment.", group: "Shortcut", icon: "approval", view: "change", amendmentStep: "decide", keywords: ["capitalization", "decision"] },
      { key: "change-package", label: "Jump to Capitalization Package", detail: "Open capitalization export and support package.", group: "Shortcut", icon: "export", view: "change", amendmentStep: "package", keywords: ["capitalization", "export"] },
    );
  }
  if (role === "Approver" || role === "Admin") {
    items.push(
      { key: "approval-packet", label: "Jump to Asset Review Package", detail: "Review packet readiness and open items.", group: "Shortcut", icon: "approval", view: "approvals", approvalStep: "packet", keywords: ["approver"] },
      { key: "approval-support", label: "Jump to Approval Evidence", detail: "Inspect source support and schedule detail.", group: "Shortcut", icon: "shield", view: "approvals", approvalStep: "support", keywords: ["approver", "evidence"] },
      { key: "approval-decision", label: "Jump to Approval Decision", detail: "Approve or send back the asset package.", group: "Shortcut", icon: "approval", view: "approvals", approvalStep: "decision", keywords: ["approver", "approve", "send back"] },
      { key: "approval-audit", label: "Jump to Approval Audit", detail: "Inspect packet history and audit support.", group: "Shortcut", icon: "review", view: "approvals", approvalStep: "audit", keywords: ["approver", "audit"] },
    );
  }
  return items;
}

function dynamicCommandItems(query = "") {
  const hasQuery = Boolean(String(query || "").trim());
  if (!hasQuery) return recentRecordCommandItems();
  return [
    ...leaseRecordCommandItems(),
    ...leaseSupportCommandItems(),
    ...reportDrillCommandItems(),
  ];
}

function recentRecordCommandItems() {
  return (state.recentRecords || []).map((item) => ({
    key: `recent-${item.id}`,
    label: `Recent: ${item.tenant}`,
    detail: `${item.id} | ${item.property || "Portfolio"} | ${item.status || "Record"}`,
    group: "Recent Records",
    icon: "lease",
    leaseRoute: "record",
    leaseId: item.id,
    backendId: item.backendId,
    recordTab: item.recordTab || "summary",
    searchText: `${item.tenant} ${item.id} ${item.property} ${item.status}`,
  }));
}

function leaseRecordCommandItems() {
  return portfolioItems().flatMap((lease) => {
    const base = {
      leaseRoute: lease.route === "workspace" || lease.route === "approvals" || lease.route === "change" ? lease.route : "record",
      leaseId: lease.id,
      backendId: lease.backendId,
      searchText: `${lease.id} ${lease.tenant} ${lease.property} ${lease.status} ${lease.reviewer} ${lease.approver} ${(lease.flags || []).join(" ")}`,
    };
    return [
      {
        ...base,
        key: `lease-${lease.id}`,
        label: `${lease.tenant}`,
        detail: `${lease.id} | ${lease.property} | ${lease.status}`,
        group: "Asset Records",
        icon: lease.route === "approvals" ? "approval" : lease.route === "change" ? "change" : "lease",
      },
      {
        ...base,
        key: `lease-${lease.id}-evidence`,
        label: `Evidence: ${lease.tenant}`,
        detail: `${lease.id} asset evidence and traceability`,
        group: "Support",
        icon: "shield",
        leaseRoute: "record",
        recordTab: "evidence",
        keywords: ["source", "support", "clause", "pdf"],
      },
      {
        ...base,
        key: `lease-${lease.id}-docs`,
        label: `Documents: ${lease.tenant}`,
        detail: `${lease.id} PDFs, schedules, packages, and audit exports`,
        group: "Documents",
        icon: "export",
        leaseRoute: "record",
        recordTab: "documents",
        keywords: ["document", "pdf", "workbook", "export"],
      },
    ];
  });
}

function leaseSupportCommandItems() {
  const currentId = state.lease.id || state.activeLeaseId;
  return [
    { key: "current-summary", label: "Current Asset Summary", detail: `${currentId} summary, category, capitalization, and useful-life inputs`, group: "Current Record", icon: "lease", view: "record", recordTab: "summary", keywords: ["summary", "abstract"] },
    { key: "current-schedule", label: "Current Depreciation Schedule", detail: `${currentId} depreciation, accumulated depreciation, and NBV schedule`, group: "Current Record", icon: "report", view: "record", recordTab: "schedule", keywords: ["schedule", "depreciation", "nbv"] },
    { key: "current-comparison", label: "Current Capitalization Review", detail: `${currentId} classification, cost-basis, useful-life, and support changes`, group: "Current Record", icon: "change", view: "record", recordTab: "comparison", keywords: ["version", "capitalization", "changed inputs"] },
    { key: "current-audit", label: "Current Audit Log", detail: `${currentId} workflow and approval trail`, group: "Current Record", icon: "review", view: "record", recordTab: "audit", keywords: ["audit", "approval", "history"] },
  ];
}

function reportDrillCommandItems() {
  return [
    { key: "report-close-narrative", label: "Fixed Asset Package Summary", detail: "What the fixed-asset package proves and what needs review.", group: "Reports", icon: "export", view: "reports", target: ".close-package-narrative", keywords: ["asset package", "sign-off", "narrative"] },
    { key: "report-risk", label: "Open Items Needing Attention", detail: "Support items, pending approvals, drafts, and warnings.", group: "Reports", icon: "warning", view: "reports", target: ".risk-queue-panel", keywords: ["exceptions", "risk", "open items"] },
    { key: "report-evidence", label: "Asset Evidence Coverage", detail: "Required asset inputs, invoices, schedules, overrides, and support confidence.", group: "Reports", icon: "shield", view: "reports", target: ".evidence-coverage-panel", keywords: ["evidence", "source", "support", "coverage"] },
    { key: "report-property-rollup", label: "Property Asset Rollup", detail: "Property cost basis, depreciation status, and exception rollup.", group: "Reports", icon: "report", view: "reports", target: ".property-rollup-panel", keywords: ["depreciation", "property", "assets"] },
  ];
}

function demoGuideMarkup() {
  if (!state.activeDemoScenario || state.demoGuideDismissed || state.authStatus !== "authenticated") return "";
  const guide = demoGuideConfig(state.activeDemoScenario.key);
  if (!guide) return "";
  const scenario = state.activeDemoScenario;
  const profile = appUsers()[state.user] || { role: state.role };
  return `<section class="demo-guide-bar">
    <div class="demo-guide-main">
      ${badge("Demo Mode", "blue")}
      <div>
        <strong>${escapeHtml(scenario.label || guide.title)}</strong>
        <span>${escapeHtml(guide.goal)}</span>
        <small>Viewing as ${escapeHtml(state.user)}, ${escapeHtml(profile.role || state.role)}.</small>
      </div>
    </div>
    ${demoProgressRailMarkup(guide)}
    <div class="demo-guide-actions">
      <button class="primary small" data-action="demoGuideNext">${escapeHtml(guide.nextLabel)}</button>
      ${state.presenterMode ? "" : `<button class="ghost small" data-action="returnDemoLauncher">Back to Launcher</button>`}
      <button class="icon-button subtle" data-action="dismissDemoGuide" title="Hide demo guide">${icon("close")}</button>
    </div>
  </section>`;
}

function demoCompletionMarkup() {
  if (!state.activeDemoScenario || !state.demoCompletion) return "";
  const item = state.demoCompletion;
  return `<section class="demo-completion-bar">
    <div>
      ${badge("Next Step", "green")}
      <strong>${escapeHtml(item.title)}</strong>
      <span>${escapeHtml(item.detail)}</span>
    </div>
    <div class="demo-guide-actions">
      <button class="primary small" data-action="${escapeAttr(item.action)}">${escapeHtml(item.actionLabel)}</button>
      ${item.hideBack ? "" : `<button class="ghost small" data-action="returnDemoLauncher">Back to Launcher</button>`}
    </div>
  </section>`;
}

function demoPresenterMarkup() {
  if (!state.presenterMode || !state.activeDemoScenario || state.authStatus !== "authenticated") return "";
  if (state.presenterHidden) {
    return `<section class="presenter-collapsed">
      <span>${badge("Presenter Mode", "blue")} Notes hidden</span>
      <button class="ghost small" data-action="togglePresenterNotes">Show Presenter Notes</button>
    </section>`;
  }
  const scenario = state.activeDemoScenario;
  const guide = demoGuideConfig(scenario.key) || {};
  const next = nextPresenterScenario();
  const steps = scenario.demo_steps?.length ? scenario.demo_steps : guide.steps || [];
  return `<aside class="presenter-drawer" aria-label="Presenter notes">
    <div class="presenter-head">
      <div>
        ${badge("Presenter Mode", "blue")}
        <strong>${escapeHtml(scenario.label || guide.title || "Guided demo")}</strong>
      </div>
      <button class="icon-button subtle" data-action="togglePresenterNotes" title="Hide presenter notes">${icon("close")}</button>
    </div>
    ${presenterScenarioRailMarkup()}
    <div class="presenter-grid">
      ${presenterNoteBlock("What to say", scenario.talk_track || guide.goal || "Walk through the workflow and call out the control value.")}
      ${presenterNoteBlock("Buyer value", scenario.story || "Shows how LoanLine reduces manual debt work while preserving audit support.")}
      ${presenterNoteBlock("Control point", scenario.control || "Demonstrates evidence, role separation, workflow status, and auditability.")}
      <section>
        <span>Click path</span>
        <ol>${steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("") || "<li>Follow the highlighted next action.</li>"}</ol>
      </section>
    </div>
    <div class="presenter-actions">
      <button class="ghost small" data-action="returnDemoLauncher">Back to Launcher</button>
      ${next ? `<button class="primary small" data-action="presenterNextScenario">Next: ${escapeHtml(next.label)}</button>` : `<button class="primary small" data-action="finishGuidedDemo">Finish Demo</button>`}
    </div>
  </aside>`;
}

function presenterNoteBlock(label, value) {
  return `<section><span>${escapeHtml(label)}</span><p>${escapeHtml(value || "")}</p></section>`;
}

function presenterScenarioRailMarkup() {
  const scenarios = state.demoScenarios.length ? state.demoScenarios : defaultDemoScenarios();
  const path = presenterScenarioPath();
  const currentIndex = path.indexOf(state.activeDemoScenario?.key || "");
  return `<ol class="presenter-scenario-rail" aria-label="Customer walkthrough scenes">
    ${path.map((key, index) => {
      const scenario = scenarios.find((item) => item.key === key) || {};
      const status = index < currentIndex ? "complete" : index === currentIndex ? "current" : "upcoming";
      return `<li class="${status}">
        <button data-demo-scenario="${escapeAttr(key)}" title="${escapeAttr(scenario.talk_track || scenario.story || "")}">
          <span>${index + 1}</span>
          <strong>${escapeHtml(scenario.label || key.replaceAll("_", " "))}</strong>
        </button>
      </li>`;
    }).join("")}
  </ol>`;
}

function presenterScenarioPath() {
  return demoPresetPath(state.activeDemoPreset || "executive");
}

function demoPresetPath(key = "executive") {
  if (key === "controls") return ["review_ready", "pending_approval", "sent_back", "approved_locked"];
  if (key === "accounting") return ["cam_reconciliation", "approved_locked", "amendment_approval"];
  return ["pending_approval", "amendment_approval", "cam_reconciliation", "approved_locked"];
}

function nextPresenterScenario() {
  const path = presenterScenarioPath();
  const currentIndex = path.indexOf(state.activeDemoScenario?.key || "");
  const nextKey = currentIndex >= 0 ? path[currentIndex + 1] : path[0];
  if (!nextKey) return null;
  return (state.demoScenarios.length ? state.demoScenarios : defaultDemoScenarios()).find((item) => item.key === nextKey) || null;
}

function demoProgressRailMarkup(guide) {
  const steps = demoProgressSteps(guide);
  if (!steps.length) return "";
  const activeIndex = demoActiveProgressIndex(steps);
  return `<ol class="demo-progress-rail" aria-label="Demo progress">
    ${steps.map((step, index) => {
      const status = index < activeIndex ? "complete" : index === activeIndex ? "current" : "upcoming";
      return `<li class="${status}">
        <button type="button" data-demo-progress="${index}" aria-current="${status === "current" ? "step" : "false"}" title="${escapeAttr(step.hint || step.label)}">
          <span>${index + 1}</span>
          <strong>${escapeHtml(step.label)}</strong>
        </button>
      </li>`;
    }).join("")}
  </ol>`;
}

function demoProgressSteps(guide) {
  return guide.progress || guide.steps.map((label, index) => ({
    label,
    target: index === 0 ? guide.target : "",
  }));
}

function demoActiveProgressIndex(steps) {
  if (state.demoCompletion) {
    const completionIndex = steps.findIndex((step) => step.completionAction === state.demoCompletion.action || step.afterCompletion);
    return completionIndex >= 0 ? completionIndex : steps.length - 1;
  }
  const exactIndex = steps.findIndex((step) => demoProgressStepMatches(step));
  if (exactIndex >= 0) return exactIndex;
  const viewIndex = steps.findIndex((step) => step.view === state.view || step.views?.includes(state.view));
  return viewIndex >= 0 ? viewIndex : 0;
}

function demoProgressStepMatches(step) {
  if (step.recordTab && state.view === "record" && state.recordTab === step.recordTab) return true;
  if (step.recordTabs?.includes(state.recordTab) && state.view === "record") return true;
  if (step.view && state.view === step.view && !step.recordTab && !step.recordTabs) return true;
  if (step.views?.includes(state.view)) return true;
  return false;
}

function demoGuideConfig(key) {
  return {
    fresh_upload: {
      title: "New loan intake story",
      goal: "Start in the reviewer workspace and confirm loan readiness, loan evidence, and debt schedule review.",
      steps: ["Check QA", "Review source", "Submit"],
      nextLabel: "Review Terms",
      target: ".terms-panel",
      progress: [
        { label: "Start", view: "upload", hint: "Open the upload starting point." },
      { label: "Reviewer Review", view: "workspace", target: ".terms-panel", hint: "Review extracted debt terms and loan evidence." },
        { label: "Schedule", view: "schedule", action: "openSchedule", hint: "Inspect the straight-line rent schedule." },
        { label: "Submit", view: "approvals", afterCompletion: true, hint: "Submit and hand off to the approver." },
      ],
    },
    review_ready: {
      title: "Reviewer cleanup with one exception",
      goal: "Resolve the visible support item, then submit a clean package to the approver.",
      steps: ["Open exception", "Check support", "Submit"],
      nextLabel: "Show Checklist",
      target: "#pre-submit-checklist",
      progress: [
        { label: "Reviewer Review", view: "workspace", target: "#pre-submit-checklist", hint: "Clear the specific reviewer items." },
        { label: "Schedule", view: "schedule", action: "openSchedule", hint: "Check rent schedule coverage." },
        { label: "Submit", view: "approvals", afterCompletion: true, hint: "Submit the package to approval." },
      ],
    },
    pending_approval: {
      title: "Controller approval packet",
      goal: "Inspect the submitted packet, support trail, and decision controls.",
      steps: ["Review packet", "Inspect support", "Decide"],
      nextLabel: "Open Decision",
      target: ".approval-decision-card",
      progress: [
        { label: "Approver Packet", view: "approvals", target: ".approval-decision-card", hint: "Review the submitted approval packet." },
        { label: "Decision", view: "approvals", target: ".approval-decision-card", hint: "Approve or send the package back." },
        { label: "Locked Record", view: "record", hint: "Open the approved lease record." },
        { label: "Audit / Export", recordTabs: ["audit", "documents"], completionAction: "demoOpenAudit", action: "demoOpenAudit", hint: "Inspect audit trail and export support." },
      ],
    },
    sent_back: {
      title: "Sent-back package",
      goal: "See what the reviewer needs to fix before resubmitting.",
      steps: ["Read request", "Update support", "Resubmit"],
      nextLabel: "Show Warnings",
      target: "#validation-banner",
      progress: [
        { label: "Send-back Note", view: "workspace", target: "#validation-banner", hint: "Read the approver request." },
        { label: "Reviewer Response", view: "workspace", target: ".terms-panel", hint: "Update the fields that need attention." },
        { label: "Resubmit", view: "approvals", afterCompletion: true, hint: "Resubmit to the approver." },
      ],
    },
    approved_locked: {
      title: "Approved locked lease",
      goal: "Inspect the final record, audit trail, and supporting documents.",
      steps: ["Summary", "Audit", "Documents"],
      nextLabel: "Open Documents",
      recordTab: "documents",
      progress: [
        { label: "Locked Record", view: "record", recordTab: "summary", hint: "Review final lease terms." },
        { label: "Audit Trail", view: "record", recordTab: "audit", hint: "Inspect the control trail." },
        { label: "Documents / Export", view: "record", recordTab: "documents", hint: "Open supporting files and exports." },
      ],
    },
    amendment_reviewer: {
      title: "Amendment reviewer workflow",
      goal: "Review detected amendment changes and record the reviewer decision.",
      steps: ["Review changes", "Check source", "Decide"],
      nextLabel: "Open Decision",
      target: ".amendment-decision",
      progress: [
        { label: "Change Request", views: ["change", "record"], target: ".version-comparison-panel", hint: "Review detected amendment changes." },
      { label: "Support Review", target: ".source-panel", hint: "Check loan evidence for changed terms." },
        { label: "Reviewer Decision", target: ".amendment-decision", hint: "Accept or override the recommendation." },
        { label: "Comparison", view: "record", recordTab: "comparison", action: "openVersionComparison", hint: "Open version comparison." },
      ],
    },
    amendment_approval: {
      title: "Amendment approval packet",
      goal: "Approve or send back the amendment packet with the changed terms in view.",
      steps: ["Review version", "Inspect fields", "Decide"],
      nextLabel: "Open Amendment Packet",
      target: ".approver-amendment-packet",
      progress: [
        { label: "Approver Packet", view: "approvals", target: ".approver-amendment-packet", hint: "Review amendment approval packet." },
        { label: "Changed Terms", view: "record", recordTab: "comparison", action: "openVersionComparison", hint: "Inspect the version comparison." },
        { label: "Locked Version", view: "record", hint: "Open the approved version record." },
        { label: "Audit / Export", recordTabs: ["audit", "documents"], completionAction: "demoOpenAudit", action: "demoOpenAudit", hint: "Inspect audit and export support." },
      ],
    },
    cam_reconciliation: {
      title: "Covenant testing and lender support",
      goal: "Review covenant inputs, debt analytics, exceptions, and lender support for the property.",
      steps: ["Loan Scope", "Inputs", "Testing", "Support"],
      nextLabel: "Open Lender Support",
      target: ".cam-invoice-panel",
      progress: [
        { label: "Inputs", view: "cam", target: ".cam-category-panel", hint: "Review covenant inputs." },
        { label: "Testing", view: "cam", target: ".cam-allocation-panel", hint: "Inspect covenant calculations." },
        { label: "Lender Support", view: "cam", target: ".cam-invoice-panel", hint: "Preview lender support detail." },
      ],
    },
  }[key];
}

function dashboard() {
  const queue = workQueueItems();
  const records = lockedQueueItems();
  const tasks = taskCenterItems();
  const model = personaCommandModel(queue, records, tasks);
  const dashboardAction = currentUserRole() === "Reviewer" && !tasks.length ? `<button class="primary small" data-view="upload">${icon("plus")}Upload Invoice</button>` : "";
  const primaryTasks = tasks.slice(0, 4);
  return `
    ${topbar("Fixed Asset Workflow", `Welcome back, ${state.user.split(" ")[0]}.`, dashboardAction)}
    <div class="dashboard-calm-stack">
      ${assetlineWorkflowStrip()}
      ${personaCommandCenterMarkup(queue, records, tasks)}
      ${dashboardCompactSummaryMarkup(model.stats)}
      <section class="panel dashboard-primary-work">
        <div class="panel-head">
          <div><h2>${currentUserRole() === "Admin" ? "Asset Workflow Attention" : "Next Asset Work"}</h2><p>${tasks.length ? "Start with the highest-priority item. Supporting detail stays in the task or asset record." : queueSubheading(queue.length)}</p></div>
          <button class="ghost small" data-view="tasks">${icon("checklist")}Open Asset Tasks</button>
        </div>
        <div class="task-list">
          ${primaryTasks.length ? primaryTasks.map(taskCard).join("") : queue.length ? queue.slice(0, 4).map(queueCard).join("") : emptyQueueMarkup()}
        </div>
      </section>
      ${collapsibleSectionMarkup("Getting Started", "Shortcuts and role guidance when you need them.", gettingStartedDisclosureBodyMarkup(), { className: "dashboard-support-disclosure" })}
      ${collapsibleSectionMarkup("Recent Activity", "Latest asset and control events.", recentActivityPanelMarkup(5), { className: "activity-disclosure dashboard-support-disclosure" })}
    </div>`;
}

function assetlineWorkflowStrip() {
  const steps = [
    ["Asset Intake", "Upload invoice/support"],
    ["Classification", "Category and policy"],
    ["Capitalization", "Cost basis review"],
    ["Depreciation", "Schedule and JE"],
    ["Approval", "Two-person control"],
    ["Export", "Audit package"],
  ];
  return `<section class="panel assetline-workflow-strip" aria-label="AssetLine fixed asset workflow">
    <div class="panel-head">
      <div><h2>AssetLine / Fixed Asset Workflow</h2><p>Invoice evidence moves through classification, capitalization, depreciation, approval, and export without turning the workspace into a spreadsheet.</p></div>
      ${badge("Needs Review by default", "amber")}
    </div>
    <div class="workflow-progress">${steps.map(([label, detail], index) => `
      <div class="workflow-step ${index === 0 ? "active" : ""}">
        <strong>${escapeHtml(label)}</strong>
        <span>${escapeHtml(detail)}</span>
      </div>`).join("")}</div>
  </section>`;
}

function roleOnboardingPathMarkup(queue, tasks) {
  const role = currentUserRole();
  const openTasks = tasks.length;
  const hasQueue = queue.length > 0;
  const paths = {
    Reviewer: {
      title: "Asset Reviewer Path",
      detail: "A simple path from invoice intake to a clean fixed asset package.",
      steps: [
        { label: "Start or open work", detail: hasQueue ? `${queue.length} asset package${queue.length === 1 ? "" : "s"} waiting` : "Upload an invoice or support document when ready", ok: hasQueue || Boolean(state.backendLeaseId), action: hasQueue ? { view: "tasks" } : { view: "upload" } },
        { label: "Review asset evidence", detail: openTasks ? `${openTasks} task${openTasks === 1 ? "" : "s"} to clear` : "No open review tasks", ok: openTasks === 0, action: { view: "tasks" } },
        { label: "Submit for approval", detail: "Approver receives one clean packet", ok: Boolean(state.lease.status && /approval|locked/i.test(state.lease.status)), action: { view: "workspace" } },
      ],
    },
    Approver: {
      title: "Approver Path",
      detail: "Start with asset packages that need a decision, then review evidence only where needed.",
      steps: [
        { label: "Open assigned packet", detail: hasQueue ? `${queue.length} approval packet${queue.length === 1 ? "" : "s"}` : "No packets waiting", ok: hasQueue, action: { view: "tasks" } },
        { label: "Check readiness", detail: "Review blockers, asset evidence, capitalization, and depreciation support", ok: !tasks.some((task) => /block|support|attention/i.test(`${task.title} ${task.detail}`)), action: { view: "approvals" } },
        { label: "Approve or send back", detail: "Keep the decision in the packet", ok: !hasQueue, action: { view: "approvals" } },
      ],
    },
    Admin: {
      title: "Admin Path",
      detail: "Keep asset workflow setup, portfolio health, and demo readiness organized.",
      steps: [
        { label: "Check workflow health", detail: `${openTasks} open task${openTasks === 1 ? "" : "s"}`, ok: openTasks === 0, action: { view: "dashboard" } },
        { label: "Confirm setup", detail: "Users, properties, and approval rules", ok: Boolean(state.onboardingSetup), action: { view: "admin", adminTab: "setup" } },
        { label: "Review bottlenecks", detail: "Use asset reports for capitalization, depreciation, and approval readiness", ok: false, action: { view: "reports" } },
      ],
    },
  };
  const model = paths[role] || paths.Reviewer;
  return `<section class="role-onboarding-path panel">
    <div class="role-onboarding-head">
      <div><span class="eyebrow">${escapeHtml(role)} Guide</span><strong>${escapeHtml(model.title)}</strong><small>${escapeHtml(model.detail)}</small></div>
      <button class="ghost small" data-guide-open="${escapeAttr(role === "Admin" ? "admin" : role === "Approver" ? "approver" : "reviewer")}">${icon("help")}Open Guide</button>
    </div>
    <div class="role-onboarding-steps">
      ${model.steps.map((step, index) => `<button class="${step.ok ? "done" : index === 0 ? "current" : "open"}" ${step.action?.adminTab ? `data-admin-tab="${escapeAttr(step.action.adminTab)}"` : ""} data-view="${escapeAttr(step.action?.view || "tasks")}">
        <span>${step.ok ? icon("check") : index + 1}</span>
        <strong>${escapeHtml(step.label)}</strong>
        <small>${escapeHtml(step.detail)}</small>
      </button>`).join("")}
    </div>
  </section>`;
}

function roleDashboardMetrics(queue, records, tasks) {
  const role = currentUserRole();
  const urgentTasks = tasks.filter((task) => task.priority === "urgent").length;
  const supportTasks = tasks.filter((task) => /exception|support/i.test(`${task.group} ${task.title} ${task.detail}`)).length;
  if (role === "Approver") {
    const buckets = approvalQueueBuckets(queue);
    return [
      metric("Ready Packets", String(buckets.ready), "Clean approvals", "shield", buckets.ready ? "green" : "blue"),
      metric("Need Attention", String(buckets.attention), "Review support", "warning", buckets.attention ? "amber" : "green"),
      metric("Blocked Packets", String(buckets.blockers), "Send back likely", "warning", buckets.blockers ? "orange" : "green"),
      metric("Recent Decisions", String(records.length), "Locked records", "lock", "blue"),
    ];
  }
  if (role === "Admin") {
    const report = portfolioReport();
    return [
      metric("Open Work", String(tasks.length), "Across roles", "checklist", tasks.length ? "amber" : "green"),
      metric("Pending Approvals", String(report.leases.filter((item) => item.route === "approvals").length), "Asset review queue", "shield", "orange"),
      metric("Asset Readiness", `${report.readiness}%`, "Portfolio status", "chart", report.readiness >= 90 ? "green" : "amber"),
      metric("Support Gaps", String(supportTasks), "Needs review", "warning", supportTasks ? "amber" : "green"),
    ];
  }
  return [
    metric("Assigned Reviews", String(queue.length), "Reviewer queue", "checklist", queue.length ? "amber" : "green"),
    metric("Urgent Items", String(urgentTasks), "Needs action", "warning", urgentTasks ? "orange" : "green"),
    metric("Support Items", String(supportTasks), "Resolve support", "shield", supportTasks ? "amber" : "green"),
    metric("Locked Records", String(records.length), "Recently completed", "lock", "blue"),
  ];
}

function roleDashboardPanel(queue, records, tasks) {
  const role = currentUserRole();
  const urgent = tasks.filter((task) => task.priority === "urgent").slice(0, 3);
  if (role === "Approver") {
    const ready = queue.filter((item) => item.route === "approvals").slice(0, 3);
    return `<article class="panel dashboard-focus-panel">
      <div class="panel-head"><div><h2>Approval Focus</h2><p>Packets that need a decision, with blockers surfaced first.</p></div>${badge(`${ready.length} shown`, ready.length ? "orange" : "green")}</div>
      <div class="task-list">${urgent.length ? urgent.map(taskCard).join("") : ready.length ? ready.map(queueCard).join("") : emptyDashboardRoleState("No approval packets are waiting.", "Submitted asset packages and capitalization reviews will appear here when reviewers send them for approval.", "Open Asset Register", "leases")}</div>
    </article>`;
  }
  if (role === "Admin") {
    const report = portfolioReport();
    const bottlenecks = report.exceptions.slice(0, 3);
    return `<article class="panel dashboard-focus-panel" data-admin-section="users">
      <div class="panel-head"><div><h2>Asset Workflow Health</h2><p>Bottlenecks, readiness, and setup actions for the demo environment.</p></div>${badge(`${report.readiness}% ready`, report.readiness >= 90 ? "green" : "amber")}</div>
      <div class="dashboard-health-list">
        ${bottlenecks.length ? bottlenecks.map((item) => `<button class="quick-action" data-view="reports"><span>${icon("warning")}</span><strong>${escapeHtml(item.issue || item.type || "Open item")}</strong><small>${escapeHtml(`${item.lease || item.id || "Portfolio"} | ${item.owner || "Unassigned"}`)}</small></button>`).join("") : emptyDashboardRoleState("No workflow bottlenecks are open.", "The current portfolio is ready for review, reporting, or a customer walkthrough.", "Open Admin", "admin")}
        <button class="quick-action" data-view="admin"><span>${icon("settings")}</span><strong>Admin Setup</strong><small>Users, properties, approval rules, demo data.</small></button>
      </div>
    </article>`;
  }
  const sentBackOrChange = tasks.filter((task) => /sent back|amendment|change/i.test(`${task.group} ${task.title}`)).slice(0, 3);
  const focusItems = urgent.length ? urgent : sentBackOrChange;
  return `<article class="panel dashboard-focus-panel">
    <div class="panel-head"><div><h2>Asset Reviewer Focus</h2><p>Reviews, sent-back items, and capitalization requests that need attention.</p></div>${badge(focusItems.length ? `${focusItems.length} active` : "Clear", focusItems.length ? "amber" : "green")}</div>
    <div class="task-list">${focusItems.length ? focusItems.map(taskCard).join("") : emptyDashboardRoleState("Your asset review queue is clear.", "Start a new invoice intake when you are ready, or open the asset register to inspect existing records.", "Upload Invoice", "upload")}</div>
  </article>`;
}

function emptyDashboardRoleState(title, detail, label, view) {
  return `<div class="empty-inline empty-state dashboard-empty"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(detail)}</span><button class="ghost small" data-view="${escapeAttr(view)}">${escapeHtml(label)}</button></div>`;
}

function recentActivityPanelMarkup(limit = 5) {
  const items = recentActivityItems(limit);
  return `<article class="panel activity-stream-panel">
    <div class="panel-head"><div><h2>Recent Activity</h2><p>Recent loan activity and task movement.</p></div></div>
    <div class="activity-stream">
      ${items.length ? items.map(activityStreamItemMarkup).join("") : `<div class="empty-inline">No recent activity recorded yet.</div>`}
    </div>
  </article>`;
}

function recentActivityItems(limit = 6) {
  const auditItems = auditRows().slice(0, limit).map((row, index) => ({
    key: `audit-${index}`,
    title: row.action || "Loan activity",
    detail: row.detail || row.user || "Audit event recorded",
    meta: row.timestamp || "Recently",
    glyph: auditIcon(row.action || ""),
    view: "record",
    recordTab: "audit",
  }));
  const taskItems = taskCenterItems().slice(0, Math.max(0, limit - auditItems.length)).map((task, index) => ({
    key: `task-activity-${index}`,
    title: task.title,
    detail: task.detail,
    meta: task.meta,
    glyph: task.glyph,
    route: task.route,
    item: task.item,
    view: task.view,
    target: task.target,
  }));
  return [...auditItems, ...taskItems].slice(0, limit);
}

function activityStreamItemMarkup(item) {
  const attrs = item.item
    ? `data-guided-task data-guided-route="${escapeAttr(item.route)}" data-guided-lease-id="${escapeAttr(item.item.id)}" data-guided-backend-id="${escapeAttr(item.item.backendId || "")}" data-guided-target="${escapeAttr(item.target || "")}"`
    : item.recordTab
      ? `data-view="${escapeAttr(item.view || "record")}" data-record-tab="${escapeAttr(item.recordTab)}"`
      : `data-guided-task data-guided-view="${escapeAttr(item.view || "tasks")}" data-guided-target="${escapeAttr(item.target || "")}"`;
  return `<button class="activity-stream-item" ${attrs}>
    <span>${icon(item.glyph || "review")}</span>
    <div><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.detail)}</small></div>
    <em>${escapeHtml(item.meta || "")}</em>
  </button>`;
}

function gettingStartedChecklistMarkup() {
  const items = gettingStartedItems();
  const complete = items.filter((item) => item.done).length;
  const collapsed = state.gettingStartedCollapsed;
  return `<section class="getting-started-panel panel ${collapsed ? "collapsed" : ""}">
    <div class="getting-started-head">
      <div>
        <span class="eyebrow">${escapeHtml(currentUserRole())} Start</span>
        <strong>Getting Started</strong>
        <small>${complete}/${items.length} complete. Use these shortcuts when you are new or returning to the main path.</small>
      </div>
      <div class="getting-started-actions">
        ${badge(`${complete}/${items.length}`, complete === items.length ? "green" : "blue")}
        <button class="ghost small" data-action="toggleGettingStarted">${collapsed ? "Show" : "Hide"}</button>
      </div>
    </div>
    ${collapsed ? "" : `<div class="getting-started-list">
      ${items.map((item, index) => gettingStartedItemMarkup(item, index + 1)).join("")}
    </div>`}
  </section>`;
}

function gettingStartedDisclosureBodyMarkup() {
  const items = gettingStartedItems();
  return `<div class="getting-started-list dashboard-getting-started-list">
    ${items.map((item, index) => gettingStartedItemMarkup(item, index + 1)).join("")}
  </div>`;
}

function gettingStartedItemMarkup(item, index) {
  const attrs = item.guide
    ? `data-guide-open="${escapeAttr(item.guide)}"`
    : item.scenario
      ? `data-demo-scenario="${escapeAttr(item.scenario)}"`
      : item.view
        ? `data-view="${escapeAttr(item.view)}"`
        : "";
  return `<button class="getting-started-item ${item.done ? "done" : ""}" ${attrs}>
    <span>${item.done ? icon("check") : index}</span>
    <div>
      <strong>${escapeHtml(item.label)}</strong>
      <small>${escapeHtml(item.detail)}</small>
    </div>
  </button>`;
}

function gettingStartedItems() {
  const role = currentUserRole();
  const hasLease = Boolean(state.backendLeaseId || state.leaseCollection.length);
  const hasReviewed = Object.values(effectiveFieldReviews()).some((review) => ["Reviewed", "User Edited"].includes(review.status));
  const hasSubmitted = state.lease.status === "Pending Approval" || auditRows().some((row) => /submitted/i.test(row.action));
  const hasApproved = isLeaseLocked() || auditRows().some((row) => /approved/i.test(row.action));
  if (role === "Approver") {
    return [
      { label: "Open approval work", detail: "Start with packets assigned to you.", view: "tasks", done: workQueueItems().length > 0 },
      { label: "Review packet readiness", detail: "Inspect evidence, schedule, and open exceptions.", scenario: "pending_approval", done: hasSubmitted || state.lease.status === "Pending Approval" },
      { label: "Approve or send back", detail: "Record the second-person control decision.", view: "approvals", done: hasApproved },
      { label: "Open approver guide", detail: "Short reference for packet decisions.", guide: "approver", done: state.guideTopic === "approver" },
    ];
  }
  if (role === "Admin") {
    const setup = onboardingSteps({ ...defaultOnboardingSetup(), ...(state.onboardingSetup || {}) });
    const setupComplete = setup.filter((step) => step.done).length;
    const pilotFindings = Object.values({ ...defaultPilotQaFindings(), ...(state.pilotQaFindings || {}) });
    return [
      { label: "Complete setup wizard", detail: `${setupComplete}/${setup.length} implementation items complete.`, view: "admin", done: setupComplete >= setup.length - 1 },
      { label: "Review users and routing", detail: "Confirm users, properties, and approval rules.", view: "admin", done: state.approvalRules.length > 0 },
      { label: "Export user guide", detail: "Give customers a reference artifact.", guide: "exports", done: state.guideTopic === "exports" },
      { label: "Test customer walkthrough", detail: "Track pass/follow-up/blockers before customer handoff.", view: "admin", done: pilotFindings.some((finding) => finding.status === "Passed") },
    ];
  }
  return [
    { label: "Upload first invoice", detail: "Create a reviewer-owned fixed asset package.", view: "upload", done: hasLease },
    { label: "Review asset evidence", detail: "Mark invoice, cost basis, classification, and depreciation inputs reviewed.", view: "workspace", done: hasReviewed },
    { label: "Submit package", detail: "Send a clean asset package to the assigned approver.", view: "workspace", done: hasSubmitted },
    { label: "Open reviewer guide", detail: "Short reference for upload and review.", guide: "reviewer", done: state.guideTopic === "reviewer" },
  ];
}

function dashboardQuickActions() {
  if (currentUserRole() === "Approver") {
    return [
      { label: "Approval Packets", detail: "Open decisions assigned to you.", view: "tasks", glyph: "approval" },
      { label: "Approved Records", detail: "Inspect locked asset files.", view: "leases", glyph: "lock" },
      { label: "Asset Reports", detail: "Review depreciation and capitalization readiness.", view: "reports", glyph: "report" },
    ];
  }
  if (currentUserRole() === "Admin") {
    return [
      { label: "Demo Manager", detail: "Reset data and launch scenarios.", view: "admin", glyph: "shield" },
      { label: "Asset Register", detail: "Inspect asset workflow status.", view: "leases", glyph: "lease" },
      { label: "Reports", detail: "Review asset control readiness.", view: "reports", glyph: "report" },
    ];
  }
  return [
    { label: "Upload Invoice", detail: "Start a reviewer-owned asset package.", view: "upload", glyph: "plus" },
    { label: "My Tasks", detail: "Open asset reviews and exceptions.", view: "tasks", glyph: "bell" },
    { label: "Depreciation", detail: "Review schedule and JE support.", view: "cam", glyph: "report" },
  ];
}

function personaCommandCenterMarkup(queue, records, tasks) {
  const model = personaCommandModel(queue, records, tasks);
  const primary = model.primary;
  const primaryAttrs = primary
    ? `${primary.route ? ` data-guided-route="${escapeAttr(primary.route)}" data-guided-lease-id="${escapeAttr(primary.item?.id || "")}" data-guided-backend-id="${escapeAttr(primary.item?.backendId || "")}"` : ""} data-guided-view="${escapeAttr(primary.view || "")}" data-guided-target="${escapeAttr(primary.target || "")}"`
    : ` data-guided-view="${currentUserRole() === "Reviewer" ? "upload" : currentUserRole() === "Approver" ? "leases" : "admin"}"`;
  return `<section class="persona-command dashboard-focus-hero panel ${escapeAttr(model.tone)}">
    <div class="persona-command-main">
      <span class="eyebrow">${escapeHtml(model.role)} Home</span>
      <h2>Today's Focus</h2>
      <p>${escapeHtml(model.summary)}</p>
      <button class="primary small" data-guided-task${primaryAttrs}>${icon(model.glyph)}${escapeHtml(model.actionLabel)}</button>
    </div>
  </section>`;
}

function dashboardCompactSummaryMarkup(stats) {
  if (!stats?.length) return "";
  return `<section class="dashboard-compact-summary" aria-label="Operational summary">
    ${stats.map((item) => `<article class="compact-status-card ${escapeAttr(item.tone || "blue")}">
      <span>${escapeHtml(item.label)}</span>
      <strong>${escapeHtml(String(item.value))}</strong>
      <small>${escapeHtml(item.detail || "")}</small>
    </article>`).join("")}
  </section>`;
}

function personaCommandModel(queue, records, tasks) {
  const role = currentUserRole();
  const primary = tasks.find((task) => task.priority === "urgent") || tasks[0];
  if (role === "Approver") {
    const buckets = approvalQueueBuckets(queue);
    return {
      role,
      tone: buckets.blockers ? "orange" : buckets.attention ? "amber" : "green",
      glyph: "approval",
      summary: buckets.total
        ? `${buckets.ready} ready debt package${buckets.ready === 1 ? "" : "s"}, ${buckets.attention} attention item${buckets.attention === 1 ? "" : "s"}, and ${buckets.blockers} blocker${buckets.blockers === 1 ? "" : "s"} are assigned to you.`
        : "No approvals are waiting. Approved loan records and debt reports are ready for inspection.",
      actionLabel: primary ? primary.title : "Open Portfolio Debt",
      primary: primary || { view: "leases", target: ".portfolio-grid" },
      stats: [
        { label: "Ready", value: buckets.ready, detail: "Clean packets", tone: buckets.ready ? "green" : "blue" },
        { label: "Attention", value: buckets.attention, detail: "Review support", tone: buckets.attention ? "amber" : "green" },
        { label: "Blockers", value: buckets.blockers, detail: "Send back likely", tone: buckets.blockers ? "orange" : "green" },
      ],
    };
  }
  if (role === "Admin") {
    const readiness = state.demoReadiness || {};
    const qa = readiness.qa_console || {};
    const scenarioCount = Number(readiness.scenario_count || state.demoScenarios.length || 0);
    return {
      role,
      tone: readiness.ready ? "green" : "amber",
      glyph: "shield",
      summary: readiness.ready ? "Demo data, QA signals, role launchers, and exports are ready for a customer walkthrough." : "Review demo readiness, QA status, and scenario setup before presenting.",
      actionLabel: "Open Demo Manager",
      primary: readiness.ready ? { view: "admin", target: ".customer-demo-manager" } : { view: "admin", target: ".readiness-panel" },
      stats: [
        { label: "QA Score", value: `${Number(qa.score || 0)}%`, detail: "Customer readiness", tone: Number(qa.score || 0) >= 90 ? "green" : "amber" },
        { label: "Scenarios", value: scenarioCount, detail: "Demo scenes", tone: scenarioCount >= 8 ? "green" : "amber" },
        { label: "Users", value: state.adminUsers.length || Object.keys(appUsers()).length, detail: "Role accounts", tone: "blue" },
      ],
    };
  }
  const sentBack = queue.filter((item) => /sent back/i.test(item.status) || item.flags?.some((flag) => /sent back/i.test(flag))).length;
  const amendments = queue.filter((item) => item.route === "change").length;
  return {
    role,
    tone: sentBack ? "orange" : queue.length ? "amber" : "green",
    glyph: queue.length ? "review" : "plus",
    summary: queue.length
        ? `${queue.length} debt review package${queue.length === 1 ? "" : "s"} need action. Start with the highest priority item and submit once evidence, covenants, and schedule support are clean.`
      : "Your reviewer queue is clear. Start a new loan intake, inspect covenant support, or review a locked record.",
    actionLabel: primary ? primary.title : "Upload Loan Agreement",
    primary: primary || { view: "upload", target: ".upload-panel" },
    stats: [
      { label: "Reviews", value: queue.length, detail: "Assigned to you", tone: queue.length ? "amber" : "green" },
      { label: "Sent Back", value: sentBack, detail: "Fix requested", tone: sentBack ? "orange" : "green" },
      { label: "Amendments", value: amendments, detail: "Change review", tone: amendments ? "blue" : "green" },
    ],
  };
}

function approvalQueueBuckets(queue) {
  return queue.reduce((memo, item) => {
    const exceptions = Number(item.evidenceExceptionCount || 0);
    const blockers = (item.warnings || []).filter((warning) => /blocking|expiration|commencement/i.test(String(warning))).length;
    memo.total += 1;
    if (blockers) memo.blockers += 1;
    else if (exceptions || item.flags?.some((flag) => /exception|support|attention/i.test(flag))) memo.attention += 1;
    else memo.ready += 1;
    return memo;
  }, { total: 0, ready: 0, attention: 0, blockers: 0 });
}

function tasksView() {
  const tasks = taskCenterItems();
  const activeFilter = state.taskQueueFilter || "all";
  const filteredTasks = filterTaskQueue(tasks, activeFilter);
  const grouped = groupTasks(filteredTasks);
  const lockedRecords = lockedQueueItems();
  const uploadAction = currentUserRole() === "Reviewer" ? `<button class="primary small" data-view="upload">${icon("plus")}Upload Invoice</button>` : "";
  return `
    ${topbar("My Asset Tasks", "Asset work assigned to you, ordered by what needs action first.", uploadAction)}
    ${taskFocusStripMarkup(tasks)}
    ${taskQueueFilterMarkup(tasks, activeFilter)}
    ${filteredTasks.length ? `<section class="task-center clean-task-center">
      ${grouped.map(([group, items]) => `<article class="task-group panel">
        <div class="panel-head"><div><h2>${escapeHtml(taskGroupLabel(group))}</h2><p>${taskGroupSubtitle(group, items.length)}</p></div><span>${badge(String(items.length), taskGroupTone(group))}</span></div>
        <div class="task-list">${items.map(taskCard).join("")}</div>
      </article>`).join("")}
    </section>` : `<section class="panel">${activeFilter === "all" ? emptyAction("Your asset task center is clear.", "No intake, classification, approval, depreciation, or support items need your action right now.", currentUserRole() === "Reviewer" ? "Upload Invoice" : "Open Asset Register", currentUserRole() === "Reviewer" ? "upload" : "leases") : filteredTaskEmptyMarkup()}</section>`}
    ${lockedRecords.length ? collapsibleSectionMarkup("Recently Completed", "Locked records and finished work stay available without crowding today's queue.", `<div class="queue-list compact">${lockedRecords.map(queueCard).join("")}</div>`, { className: "task-secondary-disclosure" }) : ""}
    ${collapsibleSectionMarkup("Recent Activity", "Latest loan and control events.", recentActivityPanelMarkup(4), { className: "activity-disclosure task-secondary-disclosure" })}`;
}

function filteredTaskEmptyMarkup() {
  return `<div class="empty-action">
    <div><strong>No tasks match this filter.</strong><p>Choose another filter or return to all active work.</p></div>
    <button class="ghost small" data-task-filter="all">Show All Tasks</button>
  </div>`;
}

function taskQueueFilterMarkup(tasks, activeFilter) {
  const filters = [
    ["all", "All Active", tasks.length],
    ["urgent", "Due Now", tasks.filter((task) => task.priority === "urgent").length],
    ["review", currentUserRole() === "Approver" ? "Approvals" : "Reviews", tasks.filter((task) => ["Needs My Review", "Ready to Approve"].includes(task.group)).length],
    ["support", "Support", tasks.filter((task) => /exception|support|sent back/i.test(`${task.group} ${task.title} ${task.detail}`)).length],
    ["amendments", "Modifications", tasks.filter((task) => /amendment|modification|change/i.test(`${task.group} ${task.title}`)).length],
  ];
  return `<section class="task-filter-row" aria-label="Task filters">
    ${filters.map(([key, label, count]) => `<button class="${activeFilter === key ? "active" : ""}" data-task-filter="${escapeAttr(key)}">
      <span>${escapeHtml(label)}</span><strong>${escapeHtml(String(count))}</strong>
    </button>`).join("")}
  </section>`;
}

function filterTaskQueue(tasks, filter) {
  if (filter === "urgent") return tasks.filter((task) => task.priority === "urgent");
  if (filter === "review") return tasks.filter((task) => ["Needs My Review", "Ready to Approve"].includes(task.group));
  if (filter === "support") return tasks.filter((task) => /exception|support|sent back/i.test(`${task.group} ${task.title} ${task.detail}`));
  if (filter === "amendments") return tasks.filter((task) => /amendment|modification|change/i.test(`${task.group} ${task.title}`));
  return tasks;
}

function taskFocusStripMarkup(tasks) {
  const primary = tasks.find((task) => task.priority === "urgent") || tasks[0];
  const clear = !primary;
  const attrs = primary
    ? `${primary.route ? ` data-guided-route="${escapeAttr(primary.route)}" data-guided-lease-id="${escapeAttr(primary.item?.id || "")}" data-guided-backend-id="${escapeAttr(primary.item?.backendId || "")}"` : ""} data-guided-view="${escapeAttr(primary.view || "")}" data-guided-target="${escapeAttr(primary.target || "")}"`
    : ` data-guided-view="${currentUserRole() === "Reviewer" ? "upload" : "leases"}"`;
  return `<section class="task-focus-strip panel ${clear ? "clear" : escapeAttr(primary.tone)}">
    <div>
      <span class="eyebrow">${escapeHtml(currentUserRole())} Priority</span>
      <strong>${escapeHtml(clear ? "No tasks need action" : primary.title)}</strong>
      <p>${escapeHtml(clear ? "Your queue is clear. Use the quick action to keep moving." : `${primary.meta}: ${primary.detail}`)}</p>
    </div>
    <button class="${clear ? "ghost" : "primary"} small" data-guided-task${attrs}>${escapeHtml(clear ? (currentUserRole() === "Reviewer" ? "Upload Loan Agreement" : "Open Portfolio Debt") : "Open Priority")}</button>
  </section>`;
}

function taskCenterItems() {
  const role = currentUserRole();
  const leases = portfolioItems().filter(Boolean);
  const tasks = [];

  leases.forEach((item) => {
    const assignedToReviewer = item.reviewer === state.user && ["workspace", "change"].includes(item.route) && !item.locked;
    const assignedToApprover = item.approver === state.user && item.route === "approvals" && !item.locked;
    const userCanSee = role === "Admin" || assignedToReviewer || assignedToApprover || (item.locked && [item.reviewer, item.approver, item.uploader].includes(state.user));
    if (!userCanSee) return;

    const evidenceCount = Number(item.evidenceExceptionCount || 0);
    if (evidenceCount) {
      tasks.push(taskCenterItem({
        group: "Exceptions",
        priority: "urgent",
        glyph: "shield",
        tone: "amber",
        title: `${evidenceCount} item${evidenceCount === 1 ? "" : "s"} need support`,
        meta: `${item.id} | ${item.tenant}`,
        detail: "Open loan evidence to resolve support before approval.",
        route: item.route === "approvals" ? "approvals" : "workspace",
        item,
        target: ".evidence-workbench-shell",
      }));
    }

    if (assignedToApprover || (role === "Admin" && item.route === "approvals")) {
      tasks.push(taskCenterItem({
        group: "Ready to Approve",
        priority: "urgent",
        glyph: "approval",
        tone: "orange",
        title: item.version !== "1.0" || /amend/i.test(item.flags?.join(" ") || "") ? "Modification package ready" : "Debt review package ready",
        meta: `${item.id} | ${item.tenant}`,
    detail: "Review the debt package, loan evidence, covenant support, schedule impact, and approval decision.",
        route: "approvals",
        item,
        target: ".approval-decision-card",
      }));
    }

    if (assignedToReviewer || (role === "Admin" && ["workspace", "change"].includes(item.route) && !item.locked)) {
      const sentBack = /sent back/i.test(item.status) || item.flags?.some((flag) => /sent back|reviewer response/i.test(flag));
      tasks.push(taskCenterItem({
        group: sentBack ? "Sent Back" : item.route === "change" ? "Modification Actions" : "Needs My Review",
        priority: sentBack || item.route === "change" ? "urgent" : "normal",
        glyph: sentBack ? "warning" : item.route === "change" ? "change" : "review",
        tone: sentBack ? "orange" : item.route === "change" ? "blue" : "amber",
        title: sentBack ? "Reviewer response needed" : item.route === "change" ? "Review debt modification" : "Finish loan terms review",
        meta: `${item.id} | ${item.tenant}`,
        detail: sentBack ? "Open the sent-back request and fix the exact support issue." : item.route === "change" ? "Review changed debt terms and save the modification field decisions." : "Review required loan terms, evidence, covenants, and schedule before submission.",
        route: item.route,
        item,
        target: sentBack ? "#validation-banner" : item.route === "change" ? ".version-comparison-panel" : ".terms-panel",
      }));
    }
  });

  const camTask = camTaskItem();
  if (camTask && (role === "Reviewer" || role === "Admin")) tasks.push(camTask);
  if (role === "Admin") tasks.push(...adminTaskItems(leases));

  return tasks.sort((a, b) => taskPriorityRank(a) - taskPriorityRank(b) || a.group.localeCompare(b.group) || a.title.localeCompare(b.title));
}

function taskCenterItem(config) {
  return { priority: "normal", tone: "blue", ...config };
}

function camTaskItem() {
  const selectedProperty = state.camProperty || portfolioItems().find((item) => item.property)?.property || "";
  const model = camAllocationModel(selectedProperty);
  const exceptions = model.exceptions.length;
  const unreviewed = Object.values(state.camTreatmentDrafts || {}).filter((review) => review.status === "Needs Support").length;
  if (!exceptions && !unreviewed) return null;
  return taskCenterItem({
    group: "Covenant Exceptions",
    priority: exceptions ? "normal" : "low",
    glyph: "report",
    tone: exceptions ? "amber" : "blue",
    title: exceptions ? `${exceptions} covenant support exception${exceptions === 1 ? "" : "s"}` : "Covenant support review",
    meta: `${selectedProperty || "Portfolio Debt"} | ${state.camYear}`,
    detail: "Open covenant compliance to inspect tests, support, and lender reporting status.",
    view: "cam",
    target: ".cam-allocation-panel",
  });
}

function adminTaskItems(leases) {
  const openControls = leases.filter((item) => !item.locked).length;
  const evidenceExceptions = leases.reduce((sum, item) => sum + Number(item.evidenceExceptionCount || 0), 0);
  return [
    taskCenterItem({
      group: "Debt Reporting Readiness",
      priority: evidenceExceptions || openControls ? "normal" : "low",
      glyph: "report",
      tone: evidenceExceptions || openControls ? "amber" : "green",
      title: "Review debt reporting readiness",
      meta: `${openControls} open workflow item${openControls === 1 ? "" : "s"}`,
    detail: "Open debt reports for exceptions, aging, covenant support coverage, and export readiness.",
      view: "reports",
      target: ".close-drilldown-grid",
    }),
  ];
}

function taskPriorityRank(task) {
  const groupRank = {
    Exceptions: 0,
    "Ready to Approve": 1,
    "Sent Back": 2,
    "Modification Actions": 3,
    "Needs My Review": 4,
    "Covenant Exceptions": 5,
    "Debt Reporting Readiness": 6,
  };
  const priorityRank = { urgent: 0, normal: 1, low: 2 };
  return (priorityRank[task.priority] ?? 1) * 10 + (groupRank[task.group] ?? 9);
}

function groupTasks(tasks) {
  const groups = [];
  tasks.forEach((task) => {
    let group = groups.find(([name]) => name === task.group);
    if (!group) {
      group = [task.group, []];
      groups.push(group);
    }
    group[1].push(task);
  });
  return groups;
}

function taskSummaryTile(label, value, tone) {
  return `<article class="task-summary-tile ${escapeAttr(tone)}"><span>${escapeHtml(label)}</span><strong>${escapeHtml(String(value))}</strong></article>`;
}

function taskGroupSubtitle(group, count) {
  const copy = {
    Exceptions: "Loan evidence items to resolve before approval.",
    "Ready to Approve": "Debt packages waiting for your approval decision.",
    "Sent Back": "Reviewer fixes requested by an approver.",
    "Modification Actions": "Changed debt terms that need reviewer disposition.",
    "Needs My Review": "Loan packages still in reviewer prep.",
    "Covenant Exceptions": "Covenant support and lender compliance items.",
    "Debt Reporting Readiness": "Portfolio-level debt reporting controls.",
  };
  return escapeHtml(copy[group] || `${count} item${count === 1 ? "" : "s"} need attention.`);
}

function taskGroupLabel(group) {
  return {
    Exceptions: "Needs Support",
    "Ready to Approve": "Waiting for My Approval",
    "Modification Actions": "Modifications to Review",
  }[group] || group;
}

function taskGroupTone(group) {
  if (group === "Exceptions" || group === "Sent Back" || group === "Covenant Exceptions") return "amber";
  if (group === "Ready to Approve") return "orange";
  if (group === "Modification Actions") return "blue";
  return "green";
}

function taskCard(task) {
  const itemAttrs = task.item
    ? ` data-guided-route="${escapeAttr(task.route)}" data-guided-lease-id="${escapeAttr(task.item.id)}" data-guided-backend-id="${escapeAttr(task.item.backendId || "")}"`
    : "";
  return `<button class="task-card ${escapeAttr(task.tone)}" data-guided-task data-guided-view="${escapeAttr(task.view || "")}" data-guided-target="${escapeAttr(task.target || "")}"${itemAttrs}>
    <span class="task-card-icon">${icon(task.glyph)}</span>
    <span class="task-card-main">
      <strong>${escapeHtml(task.title)}</strong>
      <small>${escapeHtml(task.meta)}</small>
      <em>${escapeHtml(task.detail)}</em>
    </span>
    <span class="task-card-status">${escapeHtml(task.priority === "urgent" ? "Now" : "Open")}</span>
  </button>`;
}

function guidedWorkspaceMarkup(queue, records) {
  const tasks = guidedWorkspaceTasks(queue, records);
  const steps = guidedWorkspaceSteps();
  return `<section class="guided-workspace panel">
    <div class="guided-workspace-head">
      <div>
        <span class="eyebrow">${escapeHtml(currentUserRole())} Workspace</span>
        <h2>${escapeHtml(guidedWorkspaceTitle(queue))}</h2>
        <p>${escapeHtml(guidedWorkspaceSubtitle(queue, records))}</p>
      </div>
      <div class="guided-step-row" aria-label="Role workflow">
        ${steps.map((step, index) => `<span class="${index === 0 ? "active" : ""}">${escapeHtml(step)}</span>`).join("")}
      </div>
    </div>
    <div class="guided-task-grid">
      ${tasks.map(guidedTaskCard).join("")}
    </div>
  </section>`;
}

function guidedWorkspaceTasks(queue, records) {
  const role = currentUserRole();
  const firstReview = queue.find((item) => item.route === "workspace" || item.route === "change");
  const firstApproval = queue.find((item) => item.route === "approvals");
  const firstRecord = records[0] || portfolioItems().find((item) => item.locked);

  if (role === "Approver") {
    return [
      firstApproval
    ? guidedTask("Review approval packet", `${firstApproval.id} | ${firstApproval.tenant}`, "Open the submitted packet with loan evidence and debt schedule impact.", "approval", "orange", { route: "approvals", item: firstApproval, target: ".approval-decision-card" })
        : guidedTask("Approval queue clear", "No packets waiting", "Open the portfolio or inspect approved records while you wait.", "review", "green", { view: "leases" }),
      firstRecord
        ? guidedTask("Inspect locked record", `${firstRecord.id} | ${firstRecord.tenant}`, "Review the audit-ready package, documents, and timeline.", "lock", "blue", { route: "record", item: firstRecord, target: ".record-command-center" })
        : guidedTask("Open portfolio", "All debt records", "Browse loan status, reviewer, approver, and record readiness.", "lease", "blue", { view: "leases" }),
    guidedTask("Debt reporting", "Portfolio readiness", "Review exceptions, loan evidence coverage, and debt package status.", "report", "green", { view: "reports" }),
    ];
  }

  if (role === "Admin") {
    return [
      guidedTask("Demo readiness", demoReadinessStatus(), "Check health, smoke status, and customer demo scenarios.", "shield", demoReadinessTone(), { view: "admin", target: ".readiness-panel" }),
      guidedTask("User and property setup", `${state.adminUsers.length || Object.keys(appUsers()).length} users configured`, "Maintain role assignments, properties, and approval rules.", "approval", "blue", { view: "admin", target: ".admin-grid" }),
      guidedTask("Portfolio control view", `${portfolioItems().length} debt records`, "Inspect record status, ownership, and open workflow items.", "lease", "green", { view: "leases" }),
    ];
  }

  return [
    firstReview
      ? guidedTask(firstReview.route === "change" ? "Finish modification review" : "Finish loan review", `${firstReview.id} | ${firstReview.tenant}`, "Open the exact package that needs reviewer action.", firstReview.route === "change" ? "change" : "review", "amber", { route: firstReview.route, item: firstReview, target: firstReview.route === "change" ? ".amendment-decision" : ".terms-panel" })
    : guidedTask("Start a loan review", "Upload a new loan", "Create the next reviewer package with extraction and loan evidence.", "plus", "green", { view: "upload" }),
    guidedTask("Review covenant testing", state.selectedProperty || "Covenant compliance", "Check covenant inputs, exceptions, and lender support detail.", "report", "blue", { view: "cam", target: ".cam-allocation-panel" }),
    firstRecord
      ? guidedTask("Inspect approved record", `${firstRecord.id} | ${firstRecord.tenant}`, "Open the audit-ready record package and source documents.", "lock", "green", { route: "record", item: firstRecord, target: ".record-command-center" })
      : guidedTask("Open portfolio", "All debt records", "Browse active drafts, approvals, modifications, and locked records.", "lease", "blue", { view: "leases" }),
  ];
}

function guidedTask(title, meta, detail, glyph, tone, action) {
  return { title, meta, detail, glyph, tone, ...action };
}

function guidedTaskCard(task) {
  const itemAttrs = task.item
    ? ` data-guided-route="${escapeAttr(task.route)}" data-guided-lease-id="${escapeAttr(task.item.id)}" data-guided-backend-id="${escapeAttr(task.item.backendId || "")}"`
    : "";
  return `<button class="guided-task-card ${escapeAttr(task.tone)}" data-guided-task data-guided-view="${escapeAttr(task.view || "")}" data-guided-target="${escapeAttr(task.target || "")}"${itemAttrs}>
    <span class="guided-task-icon">${icon(task.glyph)}</span>
    <span>
      <strong>${escapeHtml(task.title)}</strong>
      <small>${escapeHtml(task.meta)}</small>
      <em>${escapeHtml(task.detail)}</em>
    </span>
  </button>`;
}

function guidedWorkspaceSteps() {
  if (currentUserRole() === "Approver") return ["Open packet", "Review support", "Approve or send back"];
  if (currentUserRole() === "Admin") return ["Check readiness", "Maintain setup", "Launch demo"];
  return ["Upload", "Review support", "Submit"];
}

function guidedWorkspaceTitle(queue) {
  if (currentUserRole() === "Approver") return queue.length ? "Your next approval is ready" : "No approvals are waiting";
  if (currentUserRole() === "Admin") return "Customer demo command center";
  return queue.length ? "Your next review is ready" : "Your review queue is clear";
}

function guidedWorkspaceSubtitle(queue, records) {
  if (currentUserRole() === "Approver") return queue.length ? `${queue.length} approval package${queue.length === 1 ? "" : "s"} assigned to you.` : `${records.length} recent locked record${records.length === 1 ? "" : "s"} available for inspection.`;
  if (currentUserRole() === "Admin") return "Health, demo readiness, users, properties, and approval rules in one starting point.";
  return queue.length ? `${queue.length} reviewer item${queue.length === 1 ? "" : "s"} need attention.` : "Start with a new upload, covenant review, or an approved record.";
}

function demoReadinessStatus() {
  const status = state.demoReadiness?.status || "";
  return status ? status.replace(/-/g, " ") : "Readiness pending";
}

function demoReadinessTone() {
  const status = state.demoReadiness?.status || "";
  if (/ready|customer/i.test(status)) return "green";
  if (/issue|fail|red/i.test(status)) return "orange";
  return "amber";
}

function loginView() {
  const demoAccounts = [
    ["sarah.smith@example.com", "Reviewer", "Sarah Smith"],
    ["mike.johnson@example.com", "Approver", "Mike Johnson"],
    ["alex.admin@example.com", "Admin", "Alex Morgan"],
  ];
  return `<main class="login-page">
    <section class="login-brand">
      <img class="brand-symbol brand-symbol-login" src="${BRAND_SYMBOL_SRC}" alt="RecordLine" />
      <h1>RecordLine</h1>
      <p>AI-native accounting infrastructure purpose-built for real estate operators.</p>
      <div class="login-control-list">
        <div><strong>Accounting Reviewer</strong><span>Reviews mappings, trial balance exceptions, evidence, reconciliations, and journal support.</span></div>
        <div><strong>Approver</strong><span>Approves accounting decisions with concise evidence and audit context.</span></div>
        <div><strong>Admin</strong><span>Maintains entities, properties, COA, integrations, users, and controls.</span></div>
      </div>
    </section>
    <section class="login-card">
      <div>
        <h2>Sign In</h2>
      <p>Use the demo password provided for this RecordLine workspace.</p>
      </div>
      ${state.apiMessage ? `<div class="api-toast ${state.apiStatus} login-toast">${state.apiMessage}</div>` : ""}
      <label class="field"><span>Email</span><input data-login="email" value="${escapeAttr(state.loginDraft.email)}" autocomplete="username" /></label>
      <label class="field"><span>Password</span><input data-login="password" value="${escapeAttr(state.loginDraft.password)}" type="password" autocomplete="current-password" /></label>
      <button class="primary" data-action="login" ${state.apiStatus === "loading" ? "disabled" : ""}>${state.apiStatus === "loading" ? "Signing In..." : "Sign In"}</button>
      <div class="demo-account-list">
        ${demoAccounts.map(([email, role, name]) => `<button class="demo-account" data-demo-login="${email}">
          <strong>${name}</strong><span>${role}</span><small>${email}</small>
        </button>`).join("")}
      </div>
    </section>
  </main>`;
}

function workQueueItems() {
  return portfolioItems()
    .filter(Boolean)
    .filter((item) => !item.locked)
    .filter((item) => {
      if (currentUserRole() === "Approver") return item.route === "approvals" && item.approver === state.user;
      return item.reviewer === state.user && ["workspace", "change"].includes(item.route);
    });
}

function lockedQueueItems() {
  return portfolioItems()
    .filter(Boolean)
    .filter((item) => item.locked)
    .filter((item) => item.reviewer === state.user || item.approver === state.user || item.uploader === state.user)
    .slice(0, 3);
}

function currentLeaseQueueItem() {
  const status = state.lease.status || "Draft";
  const locked = isLeaseLocked();
  const route = locked ? "record" : status === "Pending Approval" ? "approvals" : latestAmendmentAnalysis() ? "change" : "workspace";
  return {
    id: state.lease.id,
    backendId: state.backendLeaseId,
    tenant: state.lease.tenant,
    suite: state.lease.suite,
    property: state.lease.property,
    rsf: numberFromText(state.lease.rsf),
    version: versionLabel(),
    status: locked ? "Approved & Locked" : status,
    dueDate: route === "approvals" ? "Today" : "Apr 26, 2025",
    reviewer: state.lease.reviewer,
    approver: state.lease.approver,
    uploader: state.lease.uploadedBy,
    route,
    locked,
    evidenceExceptionCount: evidenceSummary(currentEvidenceList()).exceptions,
    flags: queueFlags(route, locked, evidenceSummary(currentEvidenceList()).exceptions),
    warnings: validateLease(state.lease),
    expiration: state.lease.expiration,
    leaseCommencement: state.lease.leaseCommencement,
    rentCommencement: state.lease.rentCommencement,
    scheduleSummary: scheduleSummaryFromRows(scheduleFor(state.lease)),
  };
}

function demoQueueItems() {
  return [
    { id: "L-1098", tenant: "Smith Dental Group", suite: "210", property: "Lakeside Center", rsf: 8200, version: "1.0", status: "Pending Approval", dueDate: "Apr 26, 2025", reviewer: "Chris Lee", approver: "Mike Johnson", uploader: "Chris Lee", route: "approvals", locked: false, flags: ["Approval assigned"] },
    { id: "L-1101", tenant: "Sunrise Fitness", suite: "100", property: "Riverview Commons", rsf: 22000, version: "2.0", status: "Change Request", dueDate: "Apr 27, 2025", reviewer: "Sarah Smith", approver: "Mike Johnson", uploader: "Chris Lee", route: "change", locked: false, flags: ["Modification package"] },
    { id: "L-1105", tenant: "Blue Sky Cafe", suite: "18", property: "Greenwood Plaza", rsf: 3600, version: "1.0", status: "Sent Back", dueDate: "Apr 28, 2025", reviewer: "Sarah Smith", approver: "Mike Johnson", uploader: "Chris Lee", route: "workspace", locked: false, flags: ["Needs reviewer response"] },
    { id: "L-1033", tenant: "North Market Books", suite: "305", property: "Lakeside Center", rsf: 12400, version: "1.0", status: "Approved & Locked", dueDate: "Apr 25, 2025", reviewer: "Sarah Smith", approver: "Mike Johnson", uploader: "Chris Lee", route: "record", locked: true, flags: ["Record only"] },
  ];
}

function queueFlags(route, locked, evidenceExceptionCount = 0) {
  if (locked) return ["Read-only record"];
  const flags = [];
  if (route === "approvals") flags.push("Approval assigned", state.lease.reviewer === state.user ? "SoD blocked" : "Reviewer complete");
  else if (route === "change") flags.push("Modification package", "Reviewer action needed");
  else flags.push("Reviewer assigned");
  if (evidenceExceptionCount) flags.push(`${evidenceExceptionCount} item${evidenceExceptionCount === 1 ? "" : "s"} need support`);
  return flags;
}

function queueSubheading(count) {
  if (currentUserRole() === "Approver") return count ? "Approval packages assigned to you." : "No approval packages assigned to you.";
  return count ? "Drafts, sent-back items, and amendment packages assigned to you." : "No reviewer items assigned to you.";
}

function queueCard(item) {
  return `<button class="queue-card ${item.locked ? "locked" : ""}" data-queue-view="${item.route}" data-queue-id="${item.id}" data-backend-id="${item.backendId || ""}">
    <span class="queue-icon">${icon(item.locked ? "lock" : item.route === "approvals" ? "shield" : item.route === "change" ? "change" : "lease")}</span>
    <span class="queue-main">
      <strong>${item.id} | ${escapeHtml(item.tenant)}</strong>
      <small>${escapeHtml(item.property)} | Version ${item.version} | Due ${item.dueDate}</small>
      <span class="queue-flags">${item.flags.map((flag) => `<em>${escapeHtml(flag)}</em>`).join("")}</span>
    </span>
    <span class="queue-status">${badge(item.status, queueTone(item.status))}</span>
  </button>`;
}

function queueTone(status) {
  if (/approved|locked/i.test(status)) return "green";
  if (/approval/i.test(status)) return "orange";
  if (/change/i.test(status)) return "blue";
  return "amber";
}

function emptyQueueMarkup() {
  if (currentUserRole() === "Reviewer") {
    return recoveryEmptyState({
      title: "Your review queue is clear.",
      detail: "Start a new loan review or open the portfolio if you want to inspect existing debt records.",
      actions: [
        { label: "Upload Loan Agreement", view: "upload", primary: true },
        { label: "Open Portfolio", view: "leases" },
      ],
    });
  }
  if (currentUserRole() === "Approver") {
    return recoveryEmptyState({
      title: "No approval packets are waiting for you.",
      detail: "Submitted debt packages and modification packets will appear here automatically.",
      actions: [
        { label: "Open Pending Packages", savedViewKind: "portfolio", savedViewKey: "pending", view: "leases", primary: true },
        { label: "Open Reports", view: "reports" },
      ],
    });
  }
  return recoveryEmptyState({
    title: "No items require your action right now.",
    detail: "Use Admin to reset demo scenarios or open the portfolio.",
    actions: [
      { label: "Open Portfolio", view: "leases", primary: true },
      { label: "Open Admin", view: "admin" },
    ],
  });
}

function emptyAction(title, detail, actionLabel = "", view = "", action = "") {
  return `<div class="empty-action empty-state">
    <div><strong>${escapeHtml(title)}</strong><p>${escapeHtml(detail)}</p></div>
    ${actionLabel && view ? `<button class="ghost small" data-view="${escapeAttr(view)}">${escapeHtml(actionLabel)}</button>` : ""}
    ${actionLabel && action ? `<button class="ghost small" data-action="${escapeAttr(action)}">${escapeHtml(actionLabel)}</button>` : ""}
  </div>`;
}

function recoveryEmptyState({ title, detail, filters = null, actions = [], compact = false }) {
  const activeFilters = filters ? activeFilterEntries(filters) : [];
  return `<div class="recovery-empty empty-state ${compact ? "compact" : ""}">
    <div>
      <strong>${escapeHtml(title)}</strong>
      <p>${escapeHtml(detail)}</p>
      ${activeFilters.length ? `<div class="empty-filter-list" aria-label="Active filters">${activeFilters.map(([key, value]) => `<span>${escapeHtml(cleanFilterLabel(key))}: ${escapeHtml(value)}</span>`).join("")}</div>` : ""}
    </div>
    ${actions.length ? `<div class="empty-action-row">${actions.map(emptyStateButton).join("")}</div>` : ""}
  </div>`;
}

function emptyStateButton(action) {
  const attrs = [
    action.view ? `data-view="${escapeAttr(action.view)}"` : "",
    action.action ? `data-action="${escapeAttr(action.action)}"` : "",
    action.savedViewKind ? `data-saved-view-kind="${escapeAttr(action.savedViewKind)}"` : "",
    action.savedViewKey ? `data-saved-view-key="${escapeAttr(action.savedViewKey)}"` : "",
    action.property ? `data-property="${escapeAttr(action.property)}"` : "",
    action.help ? `data-help="${escapeAttr(action.help)}"` : "",
    action.recordTab ? `data-record-tab="${escapeAttr(action.recordTab)}" data-view="record"` : "",
  ].filter(Boolean).join(" ");
  return `<button class="${action.primary ? "primary" : "ghost"} small" ${attrs}>${action.icon ? icon(action.icon) : ""}${escapeHtml(action.label)}</button>`;
}

function emptyStateMarkup({ title, detail, actions = [], filters = null, compact = false }) {
  return recoveryEmptyState({ title, detail, actions, filters, compact });
}

function actionRowMarkup({ primary = [], secondary = [], className = "" }) {
  const actions = [...secondary.map((item) => ({ ...item, primary: false })), ...primary.map((item) => ({ ...item, primary: true }))];
  return `<div class="action-row ${escapeAttr(className)}">${actions.map(emptyStateButton).join("")}</div>`;
}

function statusChipMarkup(label, tone = "blue") {
  return badge(label, tone);
}

function operationalCardMarkup({ label, value, detail = "", tone = "blue", iconName = "" }) {
  return `<article class="operational-card ${escapeAttr(tone)}">
    ${iconName ? `<span>${icon(iconName)}</span>` : ""}
    <div><small>${escapeHtml(label)}</small><strong>${escapeHtml(String(value))}</strong>${detail ? `<em>${escapeHtml(detail)}</em>` : ""}</div>
  </article>`;
}

function readinessStripMarkup(items, options = {}) {
  return `<section class="readiness-strip ${escapeAttr(options.className || "")}">
    ${items.map((item) => operationalCardMarkup(item)).join("")}
  </section>`;
}

function compactFilterBarMarkup({ primary = [], advanced = [], actions = [], className = "", advancedOpen = false }) {
  return `<section class="portfolio-toolbar panel compact-filter-panel compact-filter-bar ${escapeAttr(className)}">
    ${primary.join("")}
    ${actions.map(emptyStateButton).join("")}
    ${advanced.length ? `<details class="advanced-filters" ${advancedOpen ? "open" : ""}>
      <summary>More filters</summary>
      <div>${advanced.join("")}</div>
    </details>` : ""}
  </section>`;
}

function portfolioEmptyState() {
  return recoveryEmptyState({
    title: "No assets match these filters.",
    detail: "Clear the filters, upload an invoice, or create a sample asset package to populate the fixed asset register.",
    filters: state.portfolioFilters,
    actions: [
      { label: "Clear Filters", action: "resetPortfolioFilters", primary: true },
      currentUserRole() === "Reviewer" ? { label: "Upload Invoice", view: "upload" } : { label: "All Assets", savedViewKind: "portfolio", savedViewKey: "all", view: "leases" },
    ],
  });
}

function leasesView() {
  const assets = filteredAssetRegisterRows();
  const allAssets = assetRegisterRows();
  const properties = uniqueAssetRegisterValues("propertyEntity");
  const categories = uniqueAssetRegisterValues("assetCategory");
  const statuses = uniqueAssetRegisterValues("status");
  const vendors = uniqueAssetRegisterValues("vendor");
  const advancedOpen = Boolean(state.portfolioFilters.vendor || state.portfolioFilters.inServiceFrom || state.portfolioFilters.inServiceTo || state.portfolioFilters.threshold);
  const uploadAction = currentUserRole() === "Reviewer" ? `<button class="primary small" data-view="upload">${icon("plus")}Upload Invoice</button>` : "";
  const totals = assetRegisterTotals(assets);
  return `
    ${topbar("Asset Register", "Operational fixed asset source of truth", `${uploadAction}<button class="ghost small" data-action="downloadFullLeasePackage">${icon("export")}Export Register</button>`)}
    <section class="portfolio-toolbar panel compact-filter-panel">
      <label class="field"><span>Search</span><input data-portfolio-filter="search" value="${escapeAttr(state.portfolioFilters.search)}" placeholder="Asset, invoice, vendor, property" /></label>
      <label class="field"><span>Property / Entity</span><select data-portfolio-filter="property">${filterOptions(["", ...properties], state.portfolioFilters.property, "All properties")}</select></label>
      <label class="field"><span>Category</span><select data-portfolio-filter="category">${filterOptions(["", ...categories], state.portfolioFilters.category, "All categories")}</select></label>
      <label class="field"><span>Status</span><select data-portfolio-filter="status">${filterOptions(["", ...statuses], state.portfolioFilters.status, "All statuses")}</select></label>
      <button class="ghost small portfolio-reset" data-action="resetPortfolioFilters">Clear Filters</button>
      <details class="advanced-filters" ${advancedOpen ? "open" : ""}>
        <summary>More filters</summary>
        <div>
          <label class="field"><span>Vendor</span><select data-portfolio-filter="vendor">${filterOptions(["", ...vendors], state.portfolioFilters.vendor, "All vendors")}</select></label>
          <label class="field"><span>In-Service From</span><input type="date" data-portfolio-filter="inServiceFrom" value="${escapeAttr(state.portfolioFilters.inServiceFrom)}" /></label>
          <label class="field"><span>In-Service To</span><input type="date" data-portfolio-filter="inServiceTo" value="${escapeAttr(state.portfolioFilters.inServiceTo)}" /></label>
          <label class="field"><span>Capitalization Threshold</span><select data-portfolio-filter="threshold">${filterOptions(["", "Above threshold", "Below threshold"], state.portfolioFilters.threshold, "All cost basis")}</select></label>
        </div>
      </details>
    </section>
    <section class="portfolio-summary">
      ${metric("Assets", String(assets.length), `${allAssets.length} total`, "lease", "blue")}
      ${metric("Gross Cost", money(totals.grossCost), "Filtered basis", "report", "blue")}
      ${metric("Accumulated Depreciation", money(totals.accumulatedDepreciation), "Through schedule", "calculator", "green")}
      ${metric("Net Book Value", money(totals.netBookValue), "Filtered NBV", "chart", "amber")}
    </section>
    ${assetLifecycleDashboardMarkup(assets)}
    <section class="panel asset-register-workflow">
      <div class="panel-head"><div><h2>Fixed Asset Register</h2><p>Filtered assets stay scannable here. Open a row for evidence, governance, depreciation, JE, and audit support.</p></div>${badge(`${assets.length} visible`, assets.length ? "green" : "amber")}</div>
      ${assets.length ? assetRegisterTableMarkup(assets) : portfolioEmptyState()}
    </section>
    ${state.selectedAssetRegisterId ? assetRegisterDetailDrawer() : ""}`;
}

function assetRegisterRows() {
  const packages = state.assetPackages?.length
    ? state.assetPackages
    : state.lease?.assetPackage ? [state.lease.assetPackage] : [];
  return packages.flatMap((assetPackage) => {
    const packageSchedule = assetPackage.depreciation_schedule || [];
    const extraction = assetPackage.extraction || {};
    const fields = extraction.fields || {};
    return (assetPackage.asset_register || []).map((asset, index) => {
      const scheduleRows = packageSchedule.filter((row) => String(row.asset_id || asset.asset_id || "") === String(asset.asset_id || ""));
      const schedule = scheduleRows.length ? scheduleRows : packageSchedule;
      const monthlyDepreciation = Number(schedule[0]?.monthly_depreciation || asset.monthly_depreciation || 0);
      const currentYearDepreciation = Number(asset.current_year_depreciation || schedule.reduce((sum, row) => sum + Number(row.monthly_depreciation || 0), 0));
      const accumulatedDepreciation = Number(asset.accumulated_depreciation || schedule.at(-1)?.accumulated_depreciation || 0);
      const grossCost = Number(asset.gross_cost || asset.cost_basis || assetPackage.asset_register_summary?.gross_cost || 0);
      const netBookValue = Number(asset.net_book_value || schedule.at(-1)?.net_book_value || Math.max(0, grossCost - accumulatedDepreciation));
      const status = normalizeAssetRegisterStatus(asset.status || assetPackage.status || "Needs Review");
      return {
        rowId: `${assetPackage.id || assetPackage.package_number || "package"}:${asset.asset_id || index}`,
        packageId: assetPackage.id,
        packageNumber: assetPackage.package_number || `AL-${String(assetPackage.id || "").padStart(4, "0")}`,
        assetId: asset.asset_id || `${assetPackage.package_number || "AL"}-${index + 1}`,
        propertyEntity: asset.property_entity || fields.property_entity?.value || assetPackage.property_name || "Property / Entity",
        vendor: asset.vendor || fields.vendor?.value || "",
        invoiceNumber: asset.invoice_number || fields.invoice_number?.value || "Needs Review",
        invoiceDate: asset.invoice_date || fields.invoice_date?.value || "",
        inServiceDate: asset.in_service_date || fields.likely_in_service_date?.value || "",
        assetDescription: asset.asset_description || fields.asset_description?.value || "Fixed asset",
        assetCategory: asset.category || asset.asset_category || assetPackage.classification?.asset_category || "Needs Review",
        usefulLife: asset.useful_life_years ? `${asset.useful_life_years} years` : "Needs Review",
        depreciationMethod: asset.depreciation_method || "Straight-line",
        convention: asset.convention || "Mid-month",
        grossCost,
        accumulatedDepreciation,
        netBookValue,
        currentYearDepreciation,
        monthlyDepreciation,
        status,
        lastReviewed: assetPackage.updated_at || assetPackage.created_at || "",
        evidenceCount: Object.keys(fields).length,
        assetPackage,
        asset,
        schedule,
      };
    });
  });
}

function normalizeAssetRegisterStatus(status) {
  const value = String(status || "").toLowerCase();
  if (value.includes("cip") || value.includes("construction")) return "CIP";
  if (value.includes("disposed") || value.includes("retirement")) return "Disposed";
  if (value.includes("held")) return "Held for Sale";
  if (value.includes("fully")) return "Fully Depreciated";
  if (value.includes("expense")) return "Expensed";
  if (value.includes("approved") || value.includes("active")) return "Active";
  return "Needs Review";
}

function filteredAssetRegisterRows() {
  const filters = state.portfolioFilters;
  const search = String(filters.search || "").trim().toLowerCase();
  const from = filters.inServiceFrom ? new Date(filters.inServiceFrom) : null;
  const to = filters.inServiceTo ? new Date(filters.inServiceTo) : null;
  return assetRegisterRows().filter((row) => {
    const haystack = `${row.assetId} ${row.assetDescription} ${row.invoiceNumber} ${row.vendor} ${row.propertyEntity} ${row.assetCategory}`.toLowerCase();
    const serviceDate = parseDate(row.inServiceDate);
    if (search && !haystack.includes(search)) return false;
    if (filters.property && row.propertyEntity !== filters.property) return false;
    if (filters.category && row.assetCategory !== filters.category) return false;
    if (filters.status && row.status !== filters.status) return false;
    if (filters.vendor && row.vendor !== filters.vendor) return false;
    if (from && (!serviceDate || serviceDate < from)) return false;
    if (to && (!serviceDate || serviceDate > to)) return false;
    if (filters.threshold === "Above threshold" && row.grossCost < 5000) return false;
    if (filters.threshold === "Below threshold" && row.grossCost >= 5000) return false;
    return true;
  });
}

function uniqueAssetRegisterValues(key) {
  return [...new Set(assetRegisterRows().map((item) => item[key]).filter(Boolean))].sort();
}

function assetRegisterTotals(rows) {
  return rows.reduce((totals, row) => ({
    grossCost: totals.grossCost + row.grossCost,
    accumulatedDepreciation: totals.accumulatedDepreciation + row.accumulatedDepreciation,
    netBookValue: totals.netBookValue + row.netBookValue,
    currentYearDepreciation: totals.currentYearDepreciation + row.currentYearDepreciation,
    monthlyDepreciation: totals.monthlyDepreciation + row.monthlyDepreciation,
  }), { grossCost: 0, accumulatedDepreciation: 0, netBookValue: 0, currentYearDepreciation: 0, monthlyDepreciation: 0 });
}

function assetLifecycleDashboardMarkup(rows) {
  const totals = assetRegisterTotals(rows);
  const statuses = rows.reduce((acc, row) => ({ ...acc, [row.status]: (acc[row.status] || 0) + 1 }), {});
  const cipCount = statuses.CIP || 0;
  const disposalCount = (statuses.Disposed || 0) + (statuses["Held for Sale"] || 0);
  const exceptionCount = rows.filter((row) => row.status === "Needs Review" || row.usefulLife === "Needs Review").length;
  const closeReady = rows.length > 0 && !exceptionCount;
  return `<section class="panel asset-lifecycle-panel">
    <div class="panel-head">
      <div><h2>Accounting Lifecycle</h2><p>Rollforward, monthly close, CIP transfer, disposal, useful-life exceptions, impairment, and audit package readiness.</p></div>
      ${badge(closeReady ? "Close ready" : "Needs Review", closeReady ? "green" : "amber")}
    </div>
    <section class="cam-compact-summary">
      ${camSummaryCard("Depreciation Rollforward", money(totals.currentYearDepreciation), "Current-year depreciation", rows.length ? "green" : "amber")}
      ${camSummaryCard("Monthly Close", money(totals.monthlyDepreciation), "JE support amount", closeReady ? "green" : "amber")}
      ${camSummaryCard("CIP Transfer", String(cipCount), "Assets awaiting in-service review", cipCount ? "amber" : "green")}
      ${camSummaryCard("Disposal / Retirement", String(disposalCount), "Lifecycle events in scope", disposalCount ? "amber" : "blue")}
      ${camSummaryCard("Useful-Life Exceptions", String(exceptionCount), "Policy overrides or missing support", exceptionCount ? "amber" : "green")}
      ${camSummaryCard("Impairment Review", String(rows.filter((row) => row.status === "Held for Sale" || row.status === "Disposed").length), "Indicator monitoring", "blue")}
    </section>
    <div class="asset-lifecycle-actions">
      <button class="ghost small" data-view="cam" data-cam-step="allocation">${icon("calculator")}Open Depreciation Review</button>
      <button class="ghost small" data-view="cam" data-cam-step="invoices">${icon("journal")}Open JE Support</button>
      <button class="ghost small" data-view="reports">${icon("export")}Audit-ready Support Package</button>
    </div>
  </section>`;
}

function assetRegisterTableMarkup(rows) {
  const headers = ["Asset ID", "Property / Entity", "Vendor", "Invoice Number", "Invoice Date", "In-Service Date", "Asset Description", "Asset Category", "Useful Life", "Depreciation Method", "Convention", "Gross Cost", "Accumulated Depreciation", "Net Book Value", "Current Year Depreciation", "Monthly Depreciation", "Status", "Last Reviewed", "Package / Evidence"];
  return denseTableMarkup(headers, rows.map((row) => [
    `<button class="text-link" data-asset-register-detail="${escapeAttr(row.rowId)}">${escapeHtml(row.assetId)}</button>`,
    escapeHtml(row.propertyEntity),
    escapeHtml(row.vendor || "Needs Review"),
    escapeHtml(row.invoiceNumber),
    escapeHtml(row.invoiceDate || "Needs Review"),
    escapeHtml(row.inServiceDate || "Needs Review"),
    escapeHtml(row.assetDescription),
    escapeHtml(row.assetCategory),
    escapeHtml(row.usefulLife),
    escapeHtml(row.depreciationMethod),
    escapeHtml(row.convention),
    money(row.grossCost),
    money(row.accumulatedDepreciation),
    money(row.netBookValue),
    money(row.currentYearDepreciation),
    money(row.monthlyDepreciation),
    badge(row.status, assetRegisterStatusTone(row.status)),
    escapeHtml(row.lastReviewed || "Not reviewed"),
    `<button class="ghost small" data-asset-register-detail="${escapeAttr(row.rowId)}">${icon("folder")}Evidence</button>`,
  ]), { className: "asset-register-table", compact: true });
}

function assetRegisterStatusTone(status) {
  if (["Active", "Fully Depreciated"].includes(status)) return "green";
  if (["CIP", "Held for Sale", "Needs Review"].includes(status)) return "amber";
  if (["Disposed", "Expensed"].includes(status)) return "blue";
  return "blue";
}

function selectedAssetRegisterRow() {
  return assetRegisterRows().find((row) => row.rowId === state.selectedAssetRegisterId) || null;
}

function assetPackageWorkflowPayload(assetPackage, workflowType) {
  const workflows = assetPackage?.workflows || [];
  const match = workflows.find((row) => row.workflow_type === workflowType);
  return match?.payload || assetPackage?.[workflowType] || {};
}

function assetPackageWorkflowPayloadAny(assetPackage, workflowTypes = []) {
  for (const workflowType of workflowTypes) {
    const payload = assetPackageWorkflowPayload(assetPackage, workflowType);
    if (payload && Object.keys(payload).length) return payload;
  }
  return null;
}

function assetLifecycleFallback(row) {
  const accumulated = row.accumulatedDepreciation;
  return {
    review_status: row.status === "Needs Review" ? "Needs Review" : "Ready for Approval",
    depreciation_rollforward: {
      beginning_gross_cost: 0,
      additions: row.grossCost,
      disposals: row.status === "Disposed" ? row.grossCost : 0,
      cip_transfers_in: row.status === "CIP" ? 0 : row.grossCost,
      ending_gross_cost: row.grossCost,
      period_depreciation: row.monthlyDepreciation,
      current_year_depreciation: row.currentYearDepreciation,
      accumulated_depreciation: accumulated,
      net_book_value: row.netBookValue,
      cip_balance: row.status === "CIP" ? row.grossCost : 0,
      property_rollforward: [{ name: row.propertyEntity, gross_cost: row.grossCost, accumulated_depreciation: row.accumulatedDepreciation, period_depreciation: row.monthlyDepreciation, net_book_value: row.netBookValue }],
      category_rollforward: [{ name: row.assetCategory, gross_cost: row.grossCost, accumulated_depreciation: row.accumulatedDepreciation, period_depreciation: row.monthlyDepreciation, net_book_value: row.netBookValue }],
    },
    monthly_close: {
      review_status: row.status === "Needs Review" ? "Needs Review" : "Ready for Approval",
      journal_entry_support: row.assetPackage?.journal_entry_support || [],
      checklist: [
        { label: "Register additions tied to approved support", status: row.status === "Needs Review" ? "Needs Review" : "Ready" },
        { label: "Depreciation schedule generated", status: row.schedule.length ? "Ready" : "Needs Review" },
        { label: "JE support prepared", status: row.assetPackage?.journal_entry_support?.length ? "Ready" : "Needs Review" },
      ],
    },
    journal_entry_review: {
      review_status: row.assetPackage?.journal_entry_support?.length ? "Ready for Approval" : "Needs Review",
      total_debits: row.monthlyDepreciation,
      total_credits: row.monthlyDepreciation,
      journal_entry_lines: row.assetPackage?.journal_entry_support?.flatMap((item) => [
        { period: item.period, account: item.debit_account || "Depreciation Expense", debit: item.amount || 0, credit: 0, memo: item.support || "Monthly depreciation support" },
        { period: item.period, account: item.credit_account || "Accumulated Depreciation", debit: 0, credit: item.amount || 0, memo: item.support || "Monthly depreciation support" },
      ]) || [],
    },
    erp_integration: {
      review_status: row.propertyEntity && row.assetCategory !== "Needs Review" ? "Ready for Export" : "Needs Review",
      missing_fields: row.propertyEntity && row.assetCategory !== "Needs Review" ? [] : ["Property/entity and asset category mapping require review."],
      records: [{
        asset_id: row.assetId,
        property_entity: row.propertyEntity,
        vendor: row.vendor,
        invoice_number: row.invoiceNumber,
        asset_category: row.assetCategory,
        gross_cost: row.grossCost,
        status: row.status,
      }],
    },
    disposal_accounting: row.status === "Disposed" ? [{
      review_status: "Needs Review",
      disposed_cost: row.grossCost,
      accumulated_depreciation_relieved: row.accumulatedDepreciation,
      net_book_value_relieved: row.netBookValue,
      proceeds: 0,
      gain_loss: -row.netBookValue,
    }] : [],
    cip_transfers: row.status === "CIP" ? [{
      review_status: "Needs Review",
      placed_in_service_amount: row.grossCost,
      in_service_date: row.inServiceDate || "Needs Review",
      target_category: row.assetCategory === "Construction in progress" ? "Needs Review" : row.assetCategory,
    }] : [],
    disposal_cip: [row.assetPackage?.disposal_cip_review || {}],
    useful_life_exceptions: [{
      asset_id: row.assetId,
      review_status: row.usefulLife === "Needs Review" ? "Needs Review" : "Policy Aligned",
      exceptions: row.usefulLife === "Needs Review" ? ["Useful life requires reviewer confirmation."] : [],
    }],
    impairment_reviews: [{
      asset_id: row.assetId,
      review_status: row.status === "Held for Sale" || row.status === "Disposed" ? "Needs Review" : "Monitor",
      recommendation: row.status === "Held for Sale" || row.status === "Disposed" ? "Needs Review" : "No impairment indicators captured",
      carrying_value: row.netBookValue,
    }],
  };
}

function assetLifecycleForRow(row) {
  const workflowPayload = assetPackageWorkflowPayload(row.assetPackage, "asset_accounting_lifecycle");
  const lifecycle = workflowPayload && Object.keys(workflowPayload).length
    ? workflowPayload
    : row.assetPackage?.asset_accounting_lifecycle || assetLifecycleFallback(row);
  return {
    ...lifecycle,
    depreciation_rollforward: assetPackageWorkflowPayloadAny(row.assetPackage, ["depreciation_rollforward"]) || lifecycle.depreciation_rollforward || {},
    monthly_close: assetPackageWorkflowPayloadAny(row.assetPackage, ["monthly_close_depreciation", "month_end_depreciation_close"]) || lifecycle.monthly_close || {},
    journal_entry_review: assetPackageWorkflowPayloadAny(row.assetPackage, ["journal_entry_review"]) || lifecycle.journal_entry_review || {},
    erp_integration: assetPackageWorkflowPayloadAny(row.assetPackage, ["erp_integration_mapping"]) || lifecycle.erp_integration || {},
  };
}

function accountingStatusTone(status) {
  return /ready|approved|aligned|balanced|export/i.test(String(status || "")) ? "green" : "amber";
}

function rollforwardSummaryMarkup(rollforward = {}, row = {}) {
  const propertyRows = rollforward.property_rollforward || [];
  const categoryRows = rollforward.category_rollforward || [];
  return `<div class="accounting-workflow-stack">
    <section class="accounting-rollforward-grid">
      ${operationalCardMarkup({ label: "Beginning Cost", value: money(rollforward.beginning_gross_cost || 0), detail: "Opening register basis", tone: "blue", iconName: "report" })}
      ${operationalCardMarkup({ label: "Additions", value: money(rollforward.additions || row.grossCost || 0), detail: "Approved invoice support", tone: "green", iconName: "plus" })}
      ${operationalCardMarkup({ label: "Disposals", value: money(rollforward.disposals || 0), detail: "Cost relieved", tone: Number(rollforward.disposals || 0) ? "amber" : "blue", iconName: "change" })}
      ${operationalCardMarkup({ label: "Transfers", value: money(rollforward.cip_transfers_in || 0), detail: "CIP placed in service", tone: Number(rollforward.cip_transfers_in || 0) ? "amber" : "blue", iconName: "change" })}
      ${operationalCardMarkup({ label: "Depreciation Expense", value: money(rollforward.period_depreciation || row.monthlyDepreciation || 0), detail: "Selected close period", tone: "green", iconName: "calculator" })}
      ${operationalCardMarkup({ label: "Ending Cost", value: money(rollforward.ending_gross_cost || row.grossCost || 0), detail: "Ending register basis", tone: "blue", iconName: "report" })}
      ${operationalCardMarkup({ label: "Accumulated Depreciation", value: money(rollforward.accumulated_depreciation || row.accumulatedDepreciation || 0), detail: "Rollforward balance", tone: "green", iconName: "calculator" })}
      ${operationalCardMarkup({ label: "NBV", value: money(rollforward.net_book_value || row.netBookValue || 0), detail: "Ending carrying value", tone: "amber", iconName: "chart" })}
    </section>
    ${propertyRows.length ? collapsibleSectionMarkup("Property Rollup", "Property/entity rollforward detail.", denseTableMarkup(["Property / Entity", "Gross Cost", "Depreciation", "Accumulated", "NBV"], propertyRows.map((item) => [escapeHtml(item.name || "Unassigned"), money(item.gross_cost), money(item.period_depreciation), money(item.accumulated_depreciation), money(item.net_book_value)]), { compact: true }), { className: "asset-detail-disclosure" }) : ""}
    ${categoryRows.length ? collapsibleSectionMarkup("Category Rollup", "Asset class rollforward detail.", denseTableMarkup(["Category", "Gross Cost", "Depreciation", "Accumulated", "NBV"], categoryRows.map((item) => [escapeHtml(item.name || "Needs Review"), money(item.gross_cost), money(item.period_depreciation), money(item.accumulated_depreciation), money(item.net_book_value)]), { compact: true }), { className: "asset-detail-disclosure" }) : ""}
  </div>`;
}

function monthEndCloseMarkup(closePackage = {}) {
  const checklist = closePackage.checklist || [];
  return checklist.length
    ? `<div class="close-checklist-grid">${checklist.map((item) => {
        const ready = /ready|approved/i.test(item.status || "");
        return `<article class="close-check-item ${ready ? "" : "warn"}"><span>${icon(ready ? "check" : "warning")}</span><div><strong>${escapeHtml(item.label || "Close control")}</strong><small>${escapeHtml(item.status || "Needs Review")}</small></div>${badge(item.status || "Needs Review", ready ? "green" : "amber")}</article>`;
      }).join("")}</div>`
    : `<div class="empty-inline">Run month-end close to stage depreciation, rollforward, JE, exception, and export controls.</div>`;
}

function journalEntryReviewMarkup(jeReview = {}, fallbackRows = []) {
  const lines = jeReview.journal_entry_lines || fallbackRows.flatMap((item) => [
    { period: item.period, account: item.debit_account || "Depreciation Expense", debit: item.amount || 0, credit: 0, memo: item.support || "Monthly depreciation support" },
    { period: item.period, account: item.credit_account || "Accumulated Depreciation", debit: 0, credit: item.amount || 0, memo: item.support || "Monthly depreciation support" },
  ]);
  const balanced = Number(jeReview.total_debits || 0) === Number(jeReview.total_credits || 0) && lines.length;
  return `<div class="accounting-workflow-stack">
    <section class="readiness-strip">
      ${operationalCardMarkup({ label: "Debit Total", value: money(jeReview.total_debits || lines.reduce((sum, line) => sum + Number(line.debit || 0), 0)), detail: "Depreciation expense", tone: "blue", iconName: "journal" })}
      ${operationalCardMarkup({ label: "Credit Total", value: money(jeReview.total_credits || lines.reduce((sum, line) => sum + Number(line.credit || 0), 0)), detail: "Accumulated depreciation", tone: "blue", iconName: "report" })}
      ${operationalCardMarkup({ label: "Balanced", value: balanced ? "Yes" : "Needs Review", detail: "Approval status", tone: balanced ? "green" : "amber", iconName: balanced ? "check" : "warning" })}
    </section>
    ${lines.length ? denseTableMarkup(["Period", "Account", "Debit", "Credit", "Memo"], lines.map((line) => [escapeHtml(line.period || ""), escapeHtml(line.account || ""), money(line.debit || 0), money(line.credit || 0), escapeHtml(line.memo || "")]), { compact: true }) : `<div class="empty-inline">JE support appears after depreciation is generated for the close period.</div>`}
  </div>`;
}

function disposalAccountingMarkup(disposals = [], row = {}) {
  if (!disposals.length && row.status !== "Disposed") return `<div class="empty-inline">No disposal accounting event is open for this asset.</div>`;
  const items = disposals.length ? disposals : [{
    disposed_cost: row.grossCost,
    accumulated_depreciation_relieved: row.accumulatedDepreciation,
    net_book_value_relieved: row.netBookValue,
    proceeds: 0,
    gain_loss: -row.netBookValue,
    review_status: "Needs Review",
  }];
  return denseTableMarkup(["Disposed Asset", "Cost Relieved", "Accumulated Relieved", "Proceeds", "Gain / Loss", "Status"], items.map((item) => [
    escapeHtml(item.asset_id || row.assetId || ""),
    money(item.disposed_cost || 0),
    money(item.accumulated_depreciation_relieved || 0),
    money(item.proceeds || 0),
    money(item.gain_loss || 0),
    badge(item.review_status || "Needs Review", accountingStatusTone(item.review_status)),
  ]), { compact: true });
}

function cipTransferMarkup(transfers = [], row = {}) {
  if (!transfers.length && row.status !== "CIP") return `<div class="empty-inline">No CIP transfer is open for this asset.</div>`;
  const items = transfers.length ? transfers : [{
    placed_in_service_amount: row.grossCost,
    in_service_date: row.inServiceDate || "Needs Review",
    target_category: row.assetCategory,
    review_status: "Needs Review",
  }];
  return denseTableMarkup(["CIP Asset", "Transfer Amount", "Placed-In-Service Date", "Target Category", "Depreciation Start", "Approval"], items.map((item) => [
    escapeHtml(item.asset_id || row.assetId || ""),
    money(item.placed_in_service_amount || 0),
    escapeHtml(item.in_service_date || "Needs Review"),
    escapeHtml(item.target_category || "Needs Review"),
    escapeHtml(item.in_service_date || "After approval"),
    badge(item.review_status || "Needs Review", accountingStatusTone(item.review_status)),
  ]), { compact: true });
}

function erpPrepMarkup(erp = {}) {
  const rows = erp.records || [];
  const missing = erp.missing_fields || [];
  return `<div class="accounting-workflow-stack">
    <section class="readiness-strip">
      ${operationalCardMarkup({ label: "ERP Readiness", value: erp.review_status || "Needs Review", detail: "Export gate", tone: accountingStatusTone(erp.review_status), iconName: "export" })}
      ${operationalCardMarkup({ label: "Missing Mappings", value: String(missing.length), detail: "GL/entity fields", tone: missing.length ? "amber" : "green", iconName: missing.length ? "warning" : "check" })}
    </section>
    ${rows.length ? denseTableMarkup(["Asset", "Property / Entity", "Vendor", "Invoice", "Cost Account", "Accumulated Depreciation", "Expense Account"], rows.slice(0, 6).map((item) => [
      escapeHtml(item.asset_id || ""),
      escapeHtml(item.property_entity || "Needs Review"),
      escapeHtml(item.vendor || ""),
      escapeHtml(item.invoice_number || ""),
      escapeHtml(item.cost_account || "Needs Review"),
      escapeHtml(item.accumulated_depreciation_account || "Needs Review"),
      escapeHtml(item.depreciation_expense_account || "Needs Review"),
    ]), { compact: true }) : `<div class="empty-inline">ERP export mapping appears after register rows are available.</div>`}
    ${missing.length ? `<div class="empty-inline">Missing mappings: ${escapeHtml(missing.slice(0, 4).join("; "))}</div>` : ""}
  </div>`;
}

function accountingLifecycleOverviewMarkup({ row = {}, rollforward = {}, closePackage = {}, jeReview = {}, disposalAccounting = [], cipTransfers = [], erpIntegration = {} }) {
  const closeStatus = closePackage.review_status || (closePackage.checklist?.length ? "Needs Review" : "Not refreshed");
  const jeBalanced = Number(jeReview.total_debits || 0) === Number(jeReview.total_credits || 0) && (jeReview.journal_entry_lines || []).length;
  const disposalStatus = disposalAccounting[0]?.review_status || (row.status === "Disposed" ? "Needs Review" : "Monitor");
  const cipStatus = cipTransfers[0]?.review_status || (row.status === "CIP" ? "Needs Review" : "Monitor");
  const erpStatus = erpIntegration.review_status || "Needs Review";
  return `<section class="accounting-command-surface" aria-label="Accounting lifecycle status">
    ${operationalCardMarkup({ label: "Rollforward", value: money(rollforward.net_book_value || row.netBookValue || 0), detail: "Ending NBV", tone: accountingStatusTone(rollforward.review_status || "Ready"), iconName: "chart" })}
    ${operationalCardMarkup({ label: "Month-End Close", value: closeStatus, detail: "Close controls", tone: accountingStatusTone(closeStatus), iconName: "checklist" })}
    ${operationalCardMarkup({ label: "JE Review", value: jeBalanced ? "Balanced" : (jeReview.review_status || "Needs Review"), detail: "Debit / credit support", tone: jeBalanced ? "green" : accountingStatusTone(jeReview.review_status), iconName: "journal" })}
    ${operationalCardMarkup({ label: "Disposal / CIP", value: row.status === "CIP" ? cipStatus : disposalStatus, detail: row.status === "CIP" ? "Transfer readiness" : "Lifecycle status", tone: accountingStatusTone(row.status === "CIP" ? cipStatus : disposalStatus), iconName: "change" })}
    ${operationalCardMarkup({ label: "ERP Prep", value: erpStatus, detail: `${erpIntegration.missing_fields?.length || 0} missing mappings`, tone: accountingStatusTone(erpStatus), iconName: "export" })}
  </section>`;
}

function assetRegisterDetailDrawer() {
  const row = selectedAssetRegisterRow();
  if (!row) return "";
  const packageFields = row.assetPackage?.extraction?.fields || {};
  const lifecycle = assetLifecycleForRow(row);
  const rollforward = lifecycle.depreciation_rollforward || {};
  const closePackage = lifecycle.monthly_close || {};
  const jeReview = lifecycle.journal_entry_review || {};
  const disposalAccounting = lifecycle.disposal_accounting || [];
  const cipTransfers = lifecycle.cip_transfers || [];
  const erpIntegration = lifecycle.erp_integration || {};
  const lifecycleRows = [
    ["CIP Transfer", lifecycle.disposal_cip?.[0]?.recommended_status || (row.status === "CIP" ? "Needs Review" : "Monitor"), row.status === "CIP" ? "Placed-in-service support required before depreciation starts." : "No open CIP transfer captured."],
    ["Disposal / Retirement", row.status === "Disposed" ? "Needs Review" : "Monitor", row.status === "Disposed" ? "Disposal support, proceeds, accumulated depreciation, and gain/loss support require review." : "No disposal event captured."],
    ["Useful-Life Exception", lifecycle.useful_life_exceptions?.[0]?.review_status || "Monitor", (lifecycle.useful_life_exceptions?.[0]?.exceptions || []).join(" ") || "Policy mapping is available for reviewer confirmation."],
    ["Impairment Review", lifecycle.impairment_reviews?.[0]?.review_status || "Monitor", lifecycle.impairment_reviews?.[0]?.recommendation || "No impairment indicators captured."],
  ];
  const evidenceRows = Object.entries(packageFields).slice(0, 6).map(([key, field]) => [
    escapeHtml(fieldLabelFromKey(key)),
    escapeHtml(String(field?.value || "Needs Review")),
    escapeHtml(field?.source_page ? `Page ${field.source_page}` : "Needs Review"),
    badge(field?.confidence || "Needs Review", /high|medium/i.test(field?.confidence || "") ? "green" : "amber"),
  ]);
  const body = `<div class="asset-register-detail">
    <section class="asset-detail-identity">
      <div>
        <span class="eyebrow">Fixed Asset</span>
        <strong>${escapeHtml(row.assetId)}</strong>
        <p>${escapeHtml(row.propertyEntity)} | ${escapeHtml(row.vendor || "Vendor needs review")} | ${escapeHtml(row.invoiceNumber)}</p>
      </div>
      ${badge(row.status, assetRegisterStatusTone(row.status))}
    </section>
    ${accountingLifecycleOverviewMarkup({ row, rollforward, closePackage, jeReview, disposalAccounting, cipTransfers, erpIntegration })}
    <section class="asset-detail-mini-ledger">
      ${record("Gross Cost", money(row.grossCost))}
      ${record("Accumulated Depreciation", money(row.accumulatedDepreciation))}
      ${record("NBV", money(row.netBookValue))}
      ${record("Monthly Depreciation", money(row.monthlyDepreciation))}
      ${record("Category", escapeHtml(row.assetCategory))}
      ${record("Useful Life", escapeHtml(row.usefulLife))}
    </section>
    <div class="drawer-actions compact">
      <button class="ghost small" data-action="loadAssetLineWorkflow" data-asset-workflow="depreciation-rollforward">${icon("calculator")}Rollforward</button>
      <button class="ghost small" data-action="loadAssetLineWorkflow" data-asset-workflow="month-end-close">${icon("checklist")}Close</button>
      <button class="ghost small" data-action="loadAssetLineWorkflow" data-asset-workflow="je-review">${icon("journal")}JE</button>
      <button class="ghost small" data-action="loadAssetLineWorkflow" data-asset-workflow="erp-integration">${icon("export")}ERP</button>
      <button class="primary small" data-action="downloadSchedule">${icon("export")}Export</button>
    </div>
    ${collapsibleSectionMarkup("Accounting Detail", "Rollforward, close controls, JE support, lifecycle events, and ERP readiness.", `
      <div class="accounting-detail-group">
        ${collapsibleSectionMarkup("Depreciation Rollforward", "Beginning cost, additions, disposals, transfers, depreciation expense, ending cost, accumulated depreciation, and NBV.", rollforwardSummaryMarkup(rollforward, row), { className: "asset-detail-disclosure" })}
        ${collapsibleSectionMarkup("Month-End Close", "Depreciation calculated, JE reviewed, rollforward reviewed, exceptions cleared, and exports prepared.", monthEndCloseMarkup(closePackage), { className: "asset-detail-disclosure" })}
        ${collapsibleSectionMarkup("JE Review", "Debit/credit support, balanced status, GL mapping, and property/entity mapping.", journalEntryReviewMarkup(jeReview, row.assetPackage?.journal_entry_support || []), { className: "asset-detail-disclosure" })}
        ${collapsibleSectionMarkup("Lifecycle Events", "Disposal accounting, CIP transfer, useful-life exceptions, and impairment monitoring.", `
          ${disposalAccountingMarkup(disposalAccounting, row)}
          ${cipTransferMarkup(cipTransfers, row)}
          ${denseTableMarkup(["Workflow", "Status", "Accounting Support"], lifecycleRows.map(([label, status, detail]) => [escapeHtml(label), badge(status, /ready|aligned|monitor/i.test(status) ? "green" : "amber"), escapeHtml(detail)]), { compact: true })}
        `, { className: "asset-detail-disclosure" })}
        ${collapsibleSectionMarkup("ERP Export Prep", "Export readiness, missing GL mappings, property/entity mapping, and vendor/invoice support.", erpPrepMarkup(erpIntegration), { className: "asset-detail-disclosure" })}
      </div>
    `, { className: "asset-detail-disclosure", open: false })}
    ${collapsibleSectionMarkup("Policy + Evidence", "Capitalization conclusion, useful-life policy, depreciation schedule, source evidence, and audit trail.", `
      ${collapsibleSectionMarkup("Capitalization Review", "Reviewer-owned accounting treatment and cost-basis support.", `<p>${escapeHtml(row.assetPackage?.classification?.capitalization_treatment || "Needs Review")}</p><p>${escapeHtml(row.assetPackage?.classification?.recommendation_rationale || "Review invoice evidence, allocation support, and capitalization policy before approval.")}</p>`, { className: "asset-detail-disclosure" })}
      ${collapsibleSectionMarkup("Useful-Life Governance", "Policy mapping used for depreciation.", `<dl class="drawer-record">${record("Useful Life", escapeHtml(row.usefulLife))}${record("Method", escapeHtml(row.depreciationMethod))}${record("Convention", escapeHtml(row.convention))}</dl>`, { className: "asset-detail-disclosure" })}
      ${collapsibleSectionMarkup("Depreciation Schedule", "Monthly depreciation, accumulated depreciation, net book value, and close support.", row.schedule.length ? denseTableMarkup(["Period", "Monthly Depreciation", "Accumulated Depreciation", "Net Book Value"], row.schedule.slice(0, 6).map((item) => [escapeHtml(item.period || ""), money(item.monthly_depreciation), money(item.accumulated_depreciation), money(item.net_book_value)]), { compact: true }) : `<div class="empty-inline">No depreciation rows attached yet.</div>`, { className: "asset-detail-disclosure" })}
      ${collapsibleSectionMarkup("Source Evidence", "Field-level provenance for invoice and asset support.", evidenceRows.length ? denseTableMarkup(["Field", "Value", "Source", "Confidence"], evidenceRows, { compact: true }) : `<div class="empty-inline">No field-level evidence attached yet.</div>`, { className: "asset-detail-disclosure" })}
      ${collapsibleSectionMarkup("Audit / Provenance", "Package lifecycle, reviewer comments, approval history, and export trail.", `<p>${escapeHtml(row.assetPackage?.status || row.status)} | Last reviewed ${escapeHtml(row.lastReviewed || "not recorded")}</p><p>Package ${escapeHtml(row.packageNumber)} retains account-scoped evidence, workflow reviews, and export history.</p>`, { className: "asset-detail-disclosure" })}
    `, { className: "asset-detail-disclosure" })}
  </div>`;
  return contextDrawerMarkup({
    eyebrow: "Asset Register Detail",
    title: `${row.assetId} | ${row.assetDescription}`,
    body,
    closeAction: "closeAssetRegisterDrawer",
    className: "asset-register-detail-drawer",
    ariaLabel: "Asset register detail",
  });
}

function portfolioItems() {
  const backendItems = activeLeaseSummaries();
  const items = state.leaseCollection.length
    ? (state.backendLeaseId ? upsertLeaseSummary(backendItems, currentLeaseQueueItem()) : backendItems)
    : portfolioDemoItems();
  if (!state.hiddenDemoLeaseIds?.length) return items;
  const hidden = new Set(state.hiddenDemoLeaseIds);
  return items.filter((item) => !hidden.has(String(item.backendId || item.id || "")));
}

function portfolioDemoItems() {
  return [currentLeaseQueueItem(), ...demoQueueItems(), ...additionalPortfolioItems()];
}

function additionalPortfolioItems() {
  return [
    { id: "L-1040", tenant: "Harbor Physical Therapy", suite: "4A", property: "Riverview Commons", rsf: 6100, version: "1.0", status: "Draft", dueDate: "Apr 29, 2025", reviewer: "Chris Lee", approver: "Mike Johnson", uploader: "Chris Lee", route: "workspace", locked: false, flags: ["Needs Evidence", "Draft"] },
    { id: "L-1021", tenant: "Oak & Stone Market", suite: "14", property: "Greenwood Plaza", rsf: 9700, version: "2.0", status: "Pending Approval", dueDate: "Apr 30, 2025", reviewer: "Sarah Smith", approver: "Mike Johnson", uploader: "Chris Lee", route: "approvals", locked: false, flags: ["Amendment", "Approval assigned"] },
    { id: "L-1022", tenant: "BrightPath Tutoring", suite: "118", property: "Lakeside Center", rsf: 5400, version: "1.0", status: "Approved & Locked", dueDate: "Apr 24, 2025", reviewer: "Chris Lee", approver: "Mike Johnson", uploader: "Chris Lee", route: "record", locked: true, flags: ["Record only"] },
  ];
}

function filteredPortfolioItems() {
  const filters = state.portfolioFilters;
  const search = filters.search.trim().toLowerCase();
  return portfolioItems().filter((item) => {
    const haystack = `${item.id} ${item.tenant} ${item.property} ${item.status} ${item.reviewer} ${item.approver}`.toLowerCase();
    if (search && !haystack.includes(search)) return false;
    if (filters.property && item.property !== filters.property) return false;
    if (filters.status && item.status !== filters.status) return false;
    if (filters.reviewer && item.reviewer !== filters.reviewer) return false;
    if (filters.approver && item.approver !== filters.approver) return false;
    if (filters.locked === "Locked" && !item.locked) return false;
    if (filters.locked === "Unlocked" && item.locked) return false;
    return true;
  });
}

function savedViewsMarkup(kind) {
  const views = savedViewsFor(kind);
  const filters = kind === "reports" ? state.reportFilters : state.portfolioFilters;
  const activeKey = activeSavedViewKey(kind, filters);
  return `<section class="saved-views panel ${escapeAttr(kind)}">
    <div class="saved-views-head">
      <div><strong>Saved Views</strong><small>${kind === "reports" ? "Close and reporting filters" : "Portfolio filters"} you can reuse.</small></div>
      <button class="ghost small" data-action="${kind === "reports" ? "saveCurrentReportView" : "saveCurrentPortfolioView"}">${icon("plus")}Save Current</button>
    </div>
    <div class="saved-view-chip-row">
      ${views.map((view) => `<span class="saved-view-wrap">
        <button class="saved-view-chip ${activeKey === view.key ? "active" : ""} ${view.system ? "system" : "custom"}" data-saved-view-kind="${escapeAttr(kind)}" data-saved-view-key="${escapeAttr(view.key)}">
          ${icon(view.system ? "shield" : "review")}<strong>${escapeHtml(view.label)}</strong><small>${escapeHtml(view.detail || "")}</small>
        </button>
        ${view.system ? "" : `<button class="saved-view-remove" title="Remove saved view" data-remove-saved-view-kind="${escapeAttr(kind)}" data-remove-saved-view-key="${escapeAttr(view.key)}">${icon("close")}</button>`}
      </span>`).join("")}
    </div>
  </section>`;
}

function savedViewsFor(kind) {
  const custom = (state.savedViews?.[kind] || []).map((view) => ({ ...view, system: false }));
  return [...systemSavedViews(kind), ...custom];
}

function systemSavedViews(kind) {
  if (kind === "reports") {
    const dates = nextTwelveMonthRange();
    return [
      { key: "all", label: "All Reports", detail: "Clear reporting filters", system: true, filters: structuredClone(initialState.reportFilters) },
      { key: "pending", label: "Pending Approval", detail: "Approver-ready packages", system: true, filters: { ...initialState.reportFilters, status: "Pending Approval" } },
      { key: "unlocked", label: "Unlocked", detail: "Open close items", system: true, filters: { ...initialState.reportFilters, locked: "Unlocked" } },
      { key: "next12", label: "Next 12 Months", detail: "Upcoming expirations", system: true, filters: { ...initialState.reportFilters, expirationFrom: dates.from, expirationTo: dates.to } },
    ];
  }
  return [
    { key: "all", label: "All Assets", detail: "Clear register filters", system: true, filters: structuredClone(initialState.portfolioFilters) },
    { key: "pending", label: "Pending Approval", detail: "Awaiting approver action", system: true, filters: { ...initialState.portfolioFilters, status: "Pending Approval" } },
    { key: "unlocked", label: "Unlocked", detail: "Still in workflow", system: true, filters: { ...initialState.portfolioFilters, locked: "Unlocked" } },
    { key: "greenwood", label: "Greenwood Plaza", detail: "Primary demo property", system: true, filters: { ...initialState.portfolioFilters, property: "Greenwood Plaza" } },
  ];
}

function nextTwelveMonthRange() {
  const now = new Date();
  const to = new Date(now.getFullYear() + 1, now.getMonth(), now.getDate());
  return { from: toIsoInputDate(now), to: toIsoInputDate(to) };
}

function toIsoInputDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function activeSavedViewKey(kind, filters) {
  const normalized = JSON.stringify(filters || {});
  return savedViewsFor(kind).find((view) => JSON.stringify(view.filters || {}) === normalized)?.key || "";
}

function applySavedView(kind, key) {
  const view = savedViewsFor(kind).find((item) => item.key === key);
  if (!view) return;
  if (kind === "reports") setState({ reportFilters: { ...initialState.reportFilters, ...(view.filters || {}) } });
  else setState({ portfolioFilters: { ...initialState.portfolioFilters, ...(view.filters || {}) } });
}

function saveCurrentView(kind) {
  const label = window.prompt(`Name this ${kind === "reports" ? "report" : "portfolio"} view`);
  if (!label?.trim()) return;
  const filters = kind === "reports" ? state.reportFilters : state.portfolioFilters;
  const key = `${Date.now()}`;
  const view = { key, label: label.trim().slice(0, 40), detail: activeFilterSummary(filters), filters: { ...filters } };
  const savedViews = { ...defaultSavedViews(), ...(state.savedViews || {}) };
  savedViews[kind] = [...(savedViews[kind] || []), view].slice(-8);
  saveSavedViews(savedViews);
  setState({ savedViews, apiStatus: "success", apiMessage: "Saved view added." });
}

function removeSavedView(kind, key) {
  const savedViews = { ...defaultSavedViews(), ...(state.savedViews || {}) };
  savedViews[kind] = (savedViews[kind] || []).filter((view) => view.key !== key);
  saveSavedViews(savedViews);
  setState({ savedViews, apiStatus: "success", apiMessage: "Saved view removed." });
}

function activeFilterSummary(filters) {
  const values = activeFilterEntries(filters);
  if (!values.length) return "No filters";
  return values.slice(0, 3).map(([key, value]) => `${cleanFilterLabel(key)}: ${value}`).join(" | ");
}

function activeFilterEntries(filters) {
  return Object.entries(filters || {}).filter(([, value]) => value).map(([key, value]) => [key, String(value)]);
}

function cleanFilterLabel(key) {
  return String(key).replace(/([A-Z])/g, " $1").replace(/^./, (char) => char.toUpperCase());
}

function uniquePortfolioValues(key) {
  return [...new Set(portfolioItems().map((item) => item[key]).filter(Boolean))].sort();
}

function filterOptions(options, selected, emptyLabel) {
  return options.map((item) => {
    const value = Array.isArray(item) ? item[0] : item;
    const label = Array.isArray(item) ? item[1] : item;
    return `<option value="${escapeAttr(value)}" ${value === selected ? "selected" : ""}>${label || emptyLabel}</option>`;
  }).join("");
}

function numberFromText(value) {
  return Number(String(value || "").replace(/[^0-9.]/g, "")) || 0;
}

function portfolioCard(item) {
  const loanRecord = String(item.id || "").startsWith("LN-");
  const basisLabel = loanRecord ? `${money(item.rsf)} debt balance` : `${item.rsf.toLocaleString("en-US")} RSF`;
  return `<article class="portfolio-card panel">
    <div class="portfolio-card-head">
      <div>
        <strong>${item.id} | ${escapeHtml(item.tenant)}</strong>
        <button class="text-link property-link" data-property="${escapeAttr(item.property)}">${escapeHtml(item.property)}</button>
        <span>Version ${item.version} | ${basisLabel}</span>
      </div>
      ${badge(item.status, queueTone(item.status))}
    </div>
    <dl>
      ${record("Reviewer", item.reviewer)}
      ${record("Approver", item.approver)}
      ${record("Due Date", item.dueDate)}
      ${record("Control Status", item.flags.join(", "))}
    </dl>
    <div class="portfolio-actions">
      <button class="ghost small" data-queue-view="${item.route}" data-queue-id="${item.id}" data-backend-id="${item.backendId || ""}">${item.locked ? "Open Record" : item.route === "approvals" ? "Review Approval" : item.route === "change" ? "Open Change" : "Open Workspace"}</button>
      <button class="ghost small" data-queue-view="schedule" data-queue-id="${item.id}" data-backend-id="${item.backendId || ""}">Schedule</button>
      <button class="ghost small" data-queue-view="change" data-queue-id="${item.id}" data-backend-id="${item.backendId || ""}" ${item.locked || item.route === "change" ? "" : ""}>Modification</button>
    </div>
  </article>`;
}

function propertyView() {
  const property = state.selectedProperty || "Greenwood Plaza";
  const profile = propertyProfileMap()[property] || { totalRsf: 0, manager: "Unassigned", market: "Portfolio property" };
  const leases = portfolioItems().filter((item) => item.property === property);
  const leasedRsf = leases.reduce((sum, item) => sum + item.rsf, 0);
  const occupancy = profile.totalRsf ? (leasedRsf / profile.totalRsf) * 100 : 0;
  const exceptions = propertyExceptions(leases);
  const uploadAction = currentUserRole() === "Reviewer" ? `<button class="primary small" data-view="upload">${icon("plus")}Upload Loan</button>` : "";
  return `
    ${topbar(property, `${profile.market} | ${profile.manager}`, `<button class="ghost small" data-view="leases">${icon("lease")}Back to Asset Register</button>${uploadAction}`)}
    <section class="property-hero panel">
      <div>
        <span>Property Control Status</span>
        <h2>${property}</h2>
        <p>${leasedRsf.toLocaleString("en-US")} leased RSF of ${profile.totalRsf.toLocaleString("en-US")} total RSF.</p>
      </div>
      <div class="occupancy-ring" aria-label="Occupancy ${occupancy.toFixed(1)} percent">
        <strong>${occupancy.toFixed(1)}%</strong>
        <span>RSF mapped</span>
      </div>
    </section>
    <section class="portfolio-summary">
      ${metric("Debt Basis", profile.totalRsf.toLocaleString("en-US"), "Property basis", "report", "blue")}
      ${metric("Debt Basis", leasedRsf.toLocaleString("en-US"), "Loan population", "lease", "green")}
      ${metric("Pending Approval", String(leases.filter((item) => item.route === "approvals" && !item.locked).length), "Approval queue", "approval", "orange")}
      ${metric("Open Exceptions", String(exceptions.length), "Control items", "review", exceptions.length ? "amber" : "green")}
    </section>
    <section class="property-grid">
      <article class="panel property-leases-panel">
        <div class="panel-head"><div><h2>Loan Population</h2><p>${leases.length} loan${leases.length === 1 ? "" : "s"} tied to this property.</p></div><button class="ghost small" data-action="filterPortfolioProperty" data-property="${escapeAttr(property)}">View in Portfolio</button></div>
        <div class="property-lease-list">
          ${leases.map(propertyLeaseRow).join("")}
        </div>
      </article>
      <article class="panel" data-admin-section="user-form">
        <div class="panel-head"><div><h2>Covenant Exposure Preview</h2><p>Debt basis as a share of the property testing basis.</p></div></div>
        <div class="cam-list">
          ${leases.map((lease) => camRow(lease, profile.totalRsf)).join("")}
        </div>
      </article>
    </section>
    <section class="property-grid">
      <article class="panel" data-admin-section="properties">
        <div class="panel-head"><div><h2>Open Control Exceptions</h2><p>Items that need reviewer or approver attention.</p></div>${badge(`${exceptions.length} open`, exceptions.length ? "amber" : "green")}</div>
        <div class="activity-list">
          ${exceptions.length ? exceptions.map((item) => `<div class="change-row"><span>${icon(item.route === "approvals" ? "approval" : "review")}</span><div><strong>${item.id} | ${escapeHtml(item.tenant)}</strong><p>${escapeHtml(item.detail)}</p></div></div>`).join("") : `<div class="empty-inline">No open property-level control exceptions.</div>`}
        </div>
      </article>
      <article class="panel" data-admin-section="property-form">
        <div class="panel-head"><div><h2>Property Actions</h2><p>Property-scoped actions for debt operations and covenant controls.</p></div></div>
        <div class="property-action-list">
          ${currentUserRole() === "Reviewer" ? `<button class="ghost" data-view="upload">${icon("upload")}Upload loan to ${property}</button>` : ""}
      <button class="ghost" data-view="cam" data-cam-property-open="${escapeAttr(property)}">${icon("calculator")}Open covenant compliance</button>
          <button class="ghost" data-queue-view="schedule">${icon("export")}Export property debt schedule</button>
          <button class="ghost" data-action="filterPortfolioProperty" data-property="${escapeAttr(property)}">${icon("lease")}Open filtered loan list</button>
        </div>
      </article>
    </section>`;
}

function propertyLeaseRow(lease) {
  const loanRecord = String(lease.id || "").startsWith("LN-");
  const basisLabel = loanRecord ? `${money(lease.rsf)} debt balance` : `${lease.rsf.toLocaleString("en-US")} RSF`;
  return `<div class="property-lease-row">
    <div>
      <strong>${lease.id} | ${escapeHtml(lease.tenant)}</strong>
      <span>Version ${lease.version} | ${basisLabel} | Due ${lease.dueDate}</span>
    </div>
    ${badge(lease.status, queueTone(lease.status))}
    <button class="ghost small" data-queue-view="${lease.route}" data-queue-id="${lease.id}" data-backend-id="${lease.backendId || ""}">${lease.locked ? "Record" : lease.route === "approvals" ? "Approve" : lease.route === "change" ? "Change" : "Open"}</button>
  </div>`;
}

function camRow(lease, totalRsf) {
  const percent = totalRsf ? (lease.rsf / totalRsf) * 100 : 0;
  return `<div class="cam-row">
    <div>
      <strong>${escapeHtml(lease.tenant)}</strong>
      <span>${lease.rsf.toLocaleString("en-US")} RSF / ${totalRsf.toLocaleString("en-US")} RSF</span>
    </div>
    <div class="cam-bar"><span style="width: ${Math.min(100, percent).toFixed(2)}%"></span></div>
    <b>${percent.toFixed(2)}%</b>
  </div>`;
}

function propertyExceptions(leases) {
  return leases
    .filter((lease) => !lease.locked && (lease.route === "approvals" || lease.route === "change" || /sent back|draft/i.test(lease.status) || lease.flags.some((flag) => /evidence|needs/i.test(flag))))
    .map((lease) => ({
      ...lease,
      detail: lease.route === "approvals"
        ? "Pending approver review."
        : lease.route === "change"
          ? "Modification package requires reviewer decision."
          : lease.flags.join(", "),
    }));
}

function camTermsPanel() {
  const cam = normalizeCamTerms(state.lease.camTerms || {});
  const evidence = evidenceForField("camTerms");
  return `<section class="cam-terms-review" data-term-key="camTerms">
    <div class="cam-terms-head">
      <div><strong>Cost Allocation Support</strong><span>${escapeHtml(cam.cam_eligible || "Needs Review")} | ${escapeHtml(cam.allocation_basis || "Relative purchase price allocation")}</span></div>
      ${badge(cam.confidence || evidence?.confidence || "Needs Review", String(cam.confidence || evidence?.confidence || "").toLowerCase() === "high" ? "green" : "amber")}
    </div>
    <div class="cam-terms-grid">
      ${camTermField("Capitalization Treatment", "cam_eligible", cam.cam_eligible, "select", ["Capitalize", "Expense", "CIP", "Disposal / Retirement", "Needs Review"])}
      ${camTermField("Allocation Basis", "allocation_basis", cam.allocation_basis, "select", ["Relative purchase price", "Direct line item", "User override", "Not applicable", "Needs Review"])}
      ${camTermField("Cost Treatment", "vacancy_treatment", cam.vacancy_treatment, "select", ["Directly attributable", "Repair / maintenance expense", "Shared cost allocation", "Exclude from cost basis", "Needs Review"])}
      ${camTermField("Sales Tax", "admin_fee", cam.admin_fee)}
      ${camTermField("Freight / Shipping / Handling", "cap_or_limit", cam.cap_or_limit)}
      ${camTermField("Installation / Labor / Materials", "exclusions", cam.exclusions, "textarea")}
      ${camTermField("Depreciation Convention", "gross_up", cam.gross_up)}
      ${camTermField("Reviewer Allocation Note", "audit_rights", cam.audit_rights)}
    </div>
    <div class="cam-source-strip compact">
      <div><strong>Source</strong><span>${escapeHtml(cam.source_clause || evidence?.source_clause || "No cost allocation source captured yet.")}${cam.source_page || evidence?.source_page ? ` Page ${escapeHtml(cam.source_page || evidence?.source_page)}` : ""}</span></div>
      ${fieldReviewControls("camTerms")}
    </div>
  </section>`;
}

function camTermField(label, key, value, type = "text", options = []) {
  const disabled = canEditLease() ? "" : "disabled";
  const leaseKey = `cam.${key}`;
  if (type === "select") {
    return `<label class="field cam-term-field"><span>${label}</span><select data-lease="${leaseKey}" ${disabled}>${filterOptions(options, value || "", `Select ${label.toLowerCase()}`)}</select></label>`;
  }
  if (type === "textarea") {
    return `<label class="field cam-term-field wide"><span>${label}</span><textarea data-lease="${leaseKey}" rows="2" ${disabled}>${escapeHtml(value || "")}</textarea></label>`;
  }
  return `<label class="field cam-term-field"><span>${label}</span><input data-lease="${leaseKey}" value="${escapeAttr(value || "")}" placeholder="Not stated" ${disabled} /></label>`;
}

function camAllocationEmptyState(selectedProperty) {
  return recoveryEmptyState({
    title: "No loans are mapped to this property.",
    detail: "Covenant testing needs a scoped loan population, debt balances, and lender support before compliance can be calculated.",
    compact: true,
    actions: [
      selectedProperty ? { label: "Open Filtered Portfolio", action: "filterPortfolioProperty", property: selectedProperty, primary: true } : { label: "Open Portfolio", view: "leases", primary: true },
      { label: "Property Setup", view: "admin" },
    ],
  });
}

function camInvoiceEmptyState(selectedProperty) {
  return recoveryEmptyState({
    title: "No JE support lines are available yet.",
    detail: "Journal entry support appears after assets are scoped and depreciation inputs are mapped.",
    compact: true,
    actions: [
      selectedProperty ? { label: "Open Filtered Portfolio", action: "filterPortfolioProperty", property: selectedProperty, primary: true } : { label: "Open Portfolio", view: "leases", primary: true },
      { label: "Depreciation Guide", help: "cam" },
    ],
  });
}

function camToolView() {
  const properties = propertyList().map((property) => property.property_name).filter(Boolean);
  const selectedProperty = properties.includes(state.camProperty)
    ? state.camProperty
    : state.reportFilters.property && properties.includes(state.reportFilters.property)
      ? state.reportFilters.property
      : state.selectedProperty && properties.includes(state.selectedProperty)
        ? state.selectedProperty
        : properties[0] || "";
  const model = camAllocationModel(selectedProperty);
  const activeStep = state.camStep || "property";
  return `
    ${topbar("Depreciation Support", selectedProperty ? `${selectedProperty} | ${escapeHtml(state.camYear)}` : "Fixed asset depreciation, useful-life policy, JE support, and exceptions", `${guideButton("cam")}<button class="ghost small" data-view="leases">${icon("lease")}Open Asset Register</button>${activeStep === "export" ? `<button class="primary small" data-action="downloadCamAllocation">${icon("export")}Export Depreciation Package</button>` : ""}`)}
    ${camReadinessStripMarkup(model)}
    ${camStepperMarkup(model, activeStep)}
    <section class="cam-step-shell">
      ${camStepContent(activeStep, model, properties, selectedProperty)}
    </section>
    ${camSupportingDetailMarkup(model)}
    ${state.camDrawer ? camContextDrawerMarkup(model) : ""}`;
}

function camStepperMarkup(model, activeStep = state.camStep || "property") {
  const steps = camWorkflowSteps(model);
  return `<nav class="cam-stepper" aria-label="Depreciation support workflow">
    ${steps.map((step, index) => `<button class="${activeStep === step.key ? "active" : ""} ${step.ok ? "ok" : "open"}" data-cam-step="${escapeAttr(step.key)}">
      <span>${step.ok ? icon("check") : index + 1}</span>
      <strong>${escapeHtml(step.label)}</strong>
      <small>${escapeHtml(step.detail)}</small>
    </button>`).join("")}
  </nav>`;
}

function camWorkflowSteps(model) {
  const costReady = model.camPool > 0;
  const allocationReady = model.rows.length > 0 && !model.exceptions.length;
  const invoiceReady = model.invoiceRows.length > 0;
  return [
    { key: "property", label: "Asset Scope", detail: model.propertyName || "Select property", ok: Boolean(model.propertyName && model.totalRsf) },
    { key: "costs", label: "Useful Life Inputs", detail: costReady ? `${money(model.camPool)} cost basis` : "Map inputs", ok: costReady },
    { key: "allocation", label: "Depreciation Review", detail: allocationReady ? "Schedule ready" : "Review metrics", ok: model.rows.length > 0 },
    { key: "exceptions", label: "Exceptions", detail: model.exceptions.length ? `${model.exceptions.length} open` : "Clear", ok: !model.exceptions.length },
    { key: "invoices", label: "JE Support", detail: invoiceReady ? `${model.invoiceRows.length} support lines` : "Build package", ok: invoiceReady },
    { key: "approval", label: "Approval", detail: allocationReady ? "Ready for approval" : "Resolve exceptions", ok: allocationReady },
    { key: "export", label: "Export", detail: invoiceReady && allocationReady ? "Package ready" : "Resolve open items", ok: invoiceReady && allocationReady },
  ];
}

function camFormulaCard(model) {
  return `<section class="panel cam-formula-card">
    <div>
      <span class="eyebrow">Depreciation Support Model</span>
      <h2>Cost basis + useful life policy = audit-ready depreciation support</h2>
      <p>Use the workflow to confirm scoped assets, map useful-life policy, review depreciation/NBV metrics, and package JE support for accounting close.</p>
    </div>
    <div class="cam-formula-grid">
      <div><strong>Cost Basis</strong><span>${money(model.grossCamPool)} support base - ${money(model.excludedCamPool)} adjustments = ${money(model.camPool)}</span></div>
      <div><strong>Asset Basis</strong><span>Capitalized cost / ${escapeHtml(model.allocationBasisLabel)}</span></div>
      <div><strong>Depreciation</strong><span>${money(model.allocatedCam)} monthly depreciation, ${money(model.vacancyCam)} review reserve</span></div>
    </div>
  </section>`;
}

function camReadinessStripMarkup(model) {
  const steps = camWorkflowSteps(model);
  return `<section class="cam-readiness-strip" aria-label="Depreciation readiness">
    <div><span class="eyebrow">Depreciation Status</span><strong>${steps.filter((step) => step.ok).length}/${steps.length} ready</strong></div>
    <div class="cam-readiness-items">
      ${steps.map((step) => `<button class="${step.ok ? "ok" : "open"}" data-cam-step="${escapeAttr(step.key)}">
        <span>${step.ok ? icon("check") : ""}</span>${escapeHtml(step.label)}
      </button>`).join("")}
    </div>
  </section>`;
}

function camStepContent(step, model, properties, selectedProperty) {
  if (step === "costs") return camCostsStepMarkup(model);
  if (step === "allocation") return camAllocationStepMarkup(model, selectedProperty);
  if (step === "exceptions") return camExceptionsStepMarkup(model);
  if (step === "invoices") return camInvoicesStepMarkup(model, selectedProperty);
  if (step === "approval") return camApprovalStepMarkup(model);
  if (step === "export") return camExportStepMarkup(model);
  return camPropertyStepMarkup(model, properties, selectedProperty);
}

function camPropertyStepMarkup(model, properties, selectedProperty) {
  return `<article class="panel cam-step-panel cam-property-step">
    <div class="panel-head"><div><h2>Confirm asset scope and period</h2><p>Start with the property, reporting period, and asset population that will drive depreciation support.</p></div>${badge(model.totalRsf ? "Scope ready" : "Needs setup", model.totalRsf ? "green" : "amber")}</div>
    <section class="portfolio-toolbar cam-toolbar cam-step-form">
      <label class="field"><span>Property</span><select data-cam-property>${filterOptions(properties, selectedProperty, "Select property")}</select></label>
      <label class="field"><span>Close Period</span><input data-cam-year value="${escapeAttr(state.camYear)}" placeholder="2026" /></label>
      <label class="field"><span>Asset Basis</span><select data-cam-allocation-basis>${filterOptions([["property_rsf", "Property-level assets"], ["occupied_rsf", "Placed-in-service assets"]], state.camAllocationBasis, "")}</select></label>
      <label class="field"><span>Review Treatment</span><select data-cam-vacancy-treatment>${filterOptions([["landlord_absorbs", "Controller review"], ["exclude_vacancy", "Exclude unsupported assets"], ["spread_to_tenants", "Allocate to active assets"]], state.camVacancyTreatment, "")}</select></label>
    </section>
    <section class="cam-compact-summary">
      ${camSummaryCard("Property Size", model.totalRsf.toLocaleString("en-US"), "Configured property basis", "blue")}
      ${camSummaryCard("Asset Records", String(model.leases.length), "Assets in scope", "green")}
      ${camSummaryCard("Placed In Service", `${model.occupancy.toFixed(2)}%`, "Context for depreciation review", model.overAllocated ? "amber" : "blue")}
    </section>
    <div class="cam-step-actions">
      <button class="primary small" data-cam-step="costs">${icon("check")}Continue to Inputs</button>
      <button class="ghost small" data-view="admin">${icon("settings")}Property Setup</button>
    </div>
  </article>`;
}

function camCostsStepMarkup(model) {
  return `<article class="panel cam-step-panel cam-category-panel">
    <div class="panel-head"><div><h2>Review useful life inputs</h2><p>Confirm cost basis, in-service support, useful life, convention, and support notes before depreciation review.</p></div>${badge(`${money(model.camPool)} cost basis`, "blue")}</div>
    <section class="cam-compact-summary">
      ${camSummaryCard("Gross Cost", money(model.grossCamPool), "Supported asset cost basis", "blue")}
      ${camSummaryCard("Adjustments", money(model.excludedCamPool), "Excluded or normalized amount", model.excludedCamPool ? "amber" : "green")}
      ${camSummaryCard("Depreciable Base", money(model.camPool), "Amount used for depreciation", "green")}
    </section>
    <div class="cam-recon-table cam-step-table">
      ${table(["Input", "Prior Period", "Current Period", "Adjustment", "Testing Base", "Variance", "Support Note", "Detail"], state.camCategories.map((item, index) => [...camReconciliationRow(item, index), `<button class="ghost small" data-cam-drawer="cost" data-cam-drawer-key="${index}">Detail</button>`]))}
    </div>
    <div class="cam-step-actions">
      <button class="ghost small" data-cam-step="property">Back</button>
      <button class="primary small" data-cam-step="allocation">${icon("check")}Continue to Testing</button>
    </div>
  </article>`;
}

function camAllocationStepMarkup(model, selectedProperty) {
  return `<article class="panel cam-step-panel cam-allocation-panel">
    <div class="panel-head"><div><h2>Review depreciation schedule</h2><p>Confirm scoped assets, depreciable basis, useful-life support, and calculated depreciation status.</p></div>${badge(model.exceptions.length ? `${model.exceptions.length} issue${model.exceptions.length === 1 ? "" : "s"}` : "Ready", model.exceptions.length ? "amber" : "green")}</div>
    <section class="cam-compact-summary">
      ${camSummaryCard("Policy Basis", escapeHtml(model.allocationBasisLabel), "Current depreciation method", "blue")}
      ${camSummaryCard("Asset Allocation", `${model.allocationTotal.toFixed(2)}%`, "Mapped share of property assets", Math.abs(model.allocationTotal - 100) > 1 && state.camVacancyTreatment !== "landlord_absorbs" ? "amber" : "green")}
      ${camSummaryCard("Depreciation", money(model.allocatedCam), `${money(model.capAdjustments)} adjustments`, model.capAdjustments ? "amber" : "green")}
    </section>
    ${model.rows.length ? `<div class="cam-recon-table cam-step-table">${table(["Asset", "Vendor", "Property / Entity", "Cost Basis", "Policy Treatment", "Asset Share", "Depreciation", "Status", "Detail"], model.rows.map((row) => [...camAllocationRow(row), `<button class="ghost small" data-cam-drawer="allocation" data-cam-drawer-key="${escapeAttr(row.id)}">Detail</button>`]))}</div>` : camAllocationEmptyState(selectedProperty)}
    <div class="cam-step-actions">
      <button class="ghost small" data-cam-step="costs">Back</button>
      <button class="primary small" data-cam-step="exceptions">${icon("check")}Review Exceptions</button>
    </div>
  </article>`;
}

function camInvoicesStepMarkup(model, selectedProperty) {
  return `<article class="panel cam-step-panel cam-invoice-panel">
    <div class="panel-head"><div><h2>Build JE support</h2><p>Review depreciation support lines by asset, category, and calculated depreciation before export.</p></div>${badge(`${model.invoiceRows.length} lines`, "blue")}</div>
    <section class="cam-compact-summary">
      ${camSummaryCard("Support Lines", String(model.invoiceRows.length), "Asset/category rows", "blue")}
      ${camSummaryCard("Depreciation", money(model.allocatedCam), "Total monthly depreciation", "green")}
      ${camSummaryCard("Review Reserve", money(model.vacancyCam), "Unmapped or unsupported cost", model.vacancyCam ? "amber" : "green")}
    </section>
    ${model.invoiceRows.length ? `<div class="cam-recon-table cam-step-table">${table(["Asset", "Category", "Depreciable Base", "Share", "Depreciation", "Support Note", "Detail"], model.invoiceRows.map((row, index) => [...camInvoicePreviewRow(row), `<button class="ghost small" data-cam-drawer="invoice" data-cam-drawer-key="${index}">Preview</button>`]))}</div>` : camInvoiceEmptyState(selectedProperty)}
    <div class="cam-step-actions">
      <button class="ghost small" data-cam-step="allocation">Back</button>
      <button class="primary small" data-cam-step="approval">${icon("check")}Continue to Approval</button>
    </div>
  </article>`;
}

function camExceptionsStepMarkup(model) {
  return `<article class="panel cam-step-panel cam-exceptions-panel">
    <div class="panel-head"><div><h2>Clear asset support exceptions</h2><p>Resolve missing source support, unmapped assets, policy exceptions, and JE support blockers before approval.</p></div>${badge(model.exceptions.length ? `${model.exceptions.length} open` : "Clear", model.exceptions.length ? "amber" : "green")}</div>
    ${camExceptionsMarkup(model)}
    <div class="cam-step-actions">
      <button class="ghost small" data-cam-step="allocation">Back</button>
      <button class="primary small" data-cam-step="invoices">${icon("check")}Build JE Support</button>
    </div>
  </article>`;
}

function camApprovalStepMarkup(model) {
  const ready = model.rows.length > 0 && !model.exceptions.length && model.invoiceRows.length > 0;
  return `<article class="panel cam-step-panel cam-approval-panel">
    <div class="panel-head"><div><h2>Approve depreciation package</h2><p>Reviewer-confirmed useful-life inputs, depreciation results, exceptions, and JE support are staged for approval.</p></div>${badge(ready ? "Approval ready" : "Needs review", ready ? "green" : "amber")}</div>
    <section class="cam-compact-summary">
      ${camSummaryCard("Assets Reviewed", String(model.rows.length), "Asset records in scope", "blue")}
      ${camSummaryCard("Open Exceptions", String(model.exceptions.length), "Must be resolved or explained", model.exceptions.length ? "amber" : "green")}
      ${camSummaryCard("JE Support", String(model.invoiceRows.length), "Support lines in package", model.invoiceRows.length ? "green" : "amber")}
    </section>
    <div class="approval-decision-card nested-card">
      <span class="eyebrow">Approval Control</span>
      <h3>${ready ? "Ready for depreciation package export" : "Review package before approval"}</h3>
      <p>${ready ? "The depreciation package has scoped assets, mapped policy inputs, support lines, and no open blocking exceptions." : "Resolve open exceptions or document reviewer conclusions before export."}</p>
    </div>
    <div class="cam-step-actions">
      <button class="ghost small" data-cam-step="invoices">Back</button>
      <button class="primary small" data-cam-step="export">${icon("check")}Continue to Export</button>
    </div>
  </article>`;
}

function camExportStepMarkup(model) {
  return `<article class="panel cam-step-panel cam-export-panel">
    <div class="panel-head"><div><h2>Export depreciation package</h2><p>Asset scope, useful-life inputs, depreciation status, exceptions, and JE support are ready for workbook export.</p></div>${badge(model.exceptions.length ? "Review exceptions" : "Ready to export", model.exceptions.length ? "amber" : "green")}</div>
    <section class="cam-compact-summary">
      ${camSummaryCard("Assets", String(model.rows.length), "Included in depreciation review", "blue")}
      ${camSummaryCard("Depreciable Base", money(model.camPool), "Supported input base", "green")}
      ${camSummaryCard("Asset Allocation", `${model.allocationTotal.toFixed(2)}%`, "Mapped asset share", "blue")}
    </section>
    ${camFormulaCard(model)}
    <div class="cam-export-actions">
      <button class="primary" data-action="downloadCamAllocation">${icon("export")}Export Depreciation Package</button>
      <button class="ghost" data-cam-step="invoices">Review JE Support</button>
    </div>
  </article>`;
}

function camSummaryCard(label, value, detail, tone = "blue") {
  return `<article class="compact-status-card ${escapeAttr(tone)}"><span>${label}</span><strong>${value}</strong><small>${detail}</small></article>`;
}

function camSupportingDetailMarkup(model) {
  return `<section class="cam-supporting-detail">
    ${collapsibleSectionMarkup("Depreciation analytics summary", "Property-level fixed asset context, depreciation, and cost-basis totals.", camAllocationSummaryMarkup(model), { className: "cam-detail-disclosure" })}
    ${collapsibleSectionMarkup("Useful life evidence support", "Policy language, source support, and special depreciation treatment by asset.", `<div class="cam-treatment-list">${model.rows.length ? model.rows.map(camTreatmentCard).join("") : `<div class="empty-inline">No useful-life treatments are available for this property.</div>`}</div>`, { className: "cam-treatment-panel cam-detail-disclosure", open: model.rows.some((row) => row.treatment.needsReview), badge: badge(`${model.rows.filter((row) => row.treatment.needsReview).length} review`, model.rows.some((row) => row.treatment.needsReview) ? "amber" : "green") })}
    ${collapsibleSectionMarkup("Asset support exceptions", "Items to fix before relying on depreciation or JE support.", camExceptionsMarkup(model), { className: "cam-detail-disclosure", badge: badge(model.exceptions.length ? "Review" : "Clear", model.exceptions.length ? "amber" : "green") })}
  </section>`;
}

function camAllocationSummaryMarkup(model) {
  return `<article class="cam-summary-detail">
    <div class="cam-summary-stack">
      ${camSummaryBar("Mapped asset population", model.leasedRsf, model.totalRsf, "green")}
      ${camSummaryBar(model.overAllocated ? "Over mapped" : "Unmapped asset basis", model.overAllocated ? model.leasedRsf - model.totalRsf : model.vacantRsf, model.totalRsf, model.overAllocated ? "amber" : "blue")}
    </div>
    <dl class="record-list compact-record-list">
      ${record("Placed In Service", `${model.occupancy.toFixed(2)}%`)}
      ${record("Asset Basis Total", `${model.allocationTotal.toFixed(2)}%`)}
      ${record("Depreciation Basis", escapeHtml(model.allocationBasisLabel))}
      ${record("Review Treatment", escapeHtml(model.vacancyTreatmentLabel))}
      ${record("Gross Asset Inputs", money(model.grossCamPool))}
      ${record("Adjustments", money(model.excludedCamPool))}
      ${record("Depreciable Base", money(model.camPool))}
      ${record("Monthly Depreciation", money(model.allocatedCam))}
      ${record("Support Adjustments", money(model.capAdjustments))}
      ${record("Unmapped Asset Basis", money(model.vacancyCam))}
    </dl>
  </article>`;
}

function camExceptionsMarkup(model) {
  return `<div class="activity-list">
    ${model.exceptions.length ? model.exceptions.map((item) => `<div class="change-row"><span>${icon("review")}</span><div><strong>${escapeHtml(item.label)}</strong><p>${escapeHtml(item.detail)}</p></div></div>`).join("") : `<div class="empty-inline">No depreciation or asset support exceptions for this property.</div>`}
  </div>`;
}

function camContextDrawerMarkup(model) {
  const drawer = state.camDrawer || {};
  const key = String(drawer.key || "");
  let title = "Covenant Detail";
  let body = "";
  if (drawer.type === "cost") {
    const index = Number(key);
    const item = state.camCategories[index] || {};
    const category = camCategories()[index] || {};
    title = item.category || "Cost Category";
    body = `<dl class="record-list compact-record-list">
      ${record("Budget", money(category.budget || 0))}
      ${record("Current Period", money(category.grossAmount || 0))}
      ${record("Adjustment", money(category.excluded || 0))}
      ${record("Testing Base", money(category.amount || 0))}
      ${record("Support Note", escapeHtml(item.note || "No support note entered."))}
    </dl>`;
  } else if (drawer.type === "allocation") {
    const row = model.rows.find((item) => item.id === key) || {};
    title = row.tenant || "Depreciation Detail";
    body = `<dl class="record-list compact-record-list">
      ${record("Asset", escapeHtml(row.id || ""))}
      ${record("Vendor", escapeHtml(row.suite || "Not captured"))}
      ${record("Cost Basis", row.rsf ? row.rsf.toLocaleString("en-US") : "Missing")}
      ${record("Treatment", escapeHtml(row.treatment?.label || ""))}
      ${record("Asset Share", `${Number(row.camShare || 0).toFixed(4)}%`)}
      ${record("Monthly Depreciation", money(row.camAllocation || 0))}
    </dl>`;
  } else if (drawer.type === "invoice") {
    const row = model.invoiceRows[Number(key)] || {};
    title = row.tenant || "JE Support";
    body = `<dl class="record-list compact-record-list">
      ${record("Asset", escapeHtml(row.tenant || ""))}
      ${record("Input", escapeHtml(row.category || ""))}
      ${record("Depreciable Base", money(row.amount || 0))}
      ${record("Share", `${Number(row.camShare || 0).toFixed(4)}%`)}
      ${record("Monthly Depreciation", money(row.allocation || 0))}
      ${record("Treatment", escapeHtml(row.treatment?.label || "Standard pro-rata charge"))}
    </dl>`;
  }
  return contextDrawerMarkup({
    eyebrow: "Depreciation Support",
    title,
    body,
    closeAction: "closeCamDrawer",
    className: "cam-context-drawer",
    ariaLabel: "Depreciation detail",
  });
}

function workflowStepperMarkup(title, detail, steps, className = "") {
  const complete = steps.filter((step) => step.ok).length;
  return `<section class="workflow-stepper ${escapeAttr(className)}">
    <div class="workflow-stepper-head">
      <div><span class="eyebrow">${escapeHtml(title)}</span><strong>${complete}/${steps.length} complete</strong><small>${escapeHtml(detail)}</small></div>
    </div>
    <div class="workflow-stepper-steps">
      ${steps.map((step, index) => `<button class="${step.ok ? "ok" : "open"}" data-guidance-target="${escapeAttr(step.target)}">
        <span>${step.ok ? icon("check") : index + 1}</span>
        <strong>${escapeHtml(step.label)}</strong>
        <small>${escapeHtml(step.detail)}</small>
      </button>`).join("")}
    </div>
  </section>`;
}

function workflowStepButtonsMarkup({ steps, activeStep = "", actionAttr = "data-workflow-step", className = "" }) {
  return `<nav class="workflow-step-buttons ${escapeAttr(className)}" aria-label="Workflow steps">
    ${steps.map((step, index) => `<button class="${activeStep === step.key ? "active" : ""} ${step.ok ? "ok" : "open"}" ${actionAttr}="${escapeAttr(step.key)}">
      <span>${step.ok ? icon("check") : index + 1}</span>
      <strong>${escapeHtml(step.label)}</strong>
      <small>${escapeHtml(step.detail || "")}</small>
    </button>`).join("")}
  </nav>`;
}

function workflowTabsMarkup({ tabs, activeTab = "", actionAttr = "data-workflow-tab", className = "" }) {
  return `<nav class="workflow-tabs ${escapeAttr(className)}" aria-label="Workflow tabs">
    ${tabs.map((tab) => `<button class="${activeTab === tab.key ? "active" : ""}" ${actionAttr}="${escapeAttr(tab.key)}">
      <strong>${escapeHtml(tab.label)}</strong>${tab.detail ? `<small>${escapeHtml(tab.detail)}</small>` : ""}
    </button>`).join("")}
  </nav>`;
}

function camAllocationModel(propertyName) {
  const profile = propertyProfileMap()[propertyName] || { totalRsf: 0 };
  const totalRsf = Number(profile.totalRsf || 0);
  const backendLeases = portfolioItems().filter((lease) => lease.property === propertyName);
  const demoLeases = portfolioDemoItems().filter((lease) => lease.property === propertyName && !backendLeases.some((item) => item.id === lease.id));
  const isLoanPortfolioItem = (item = {}) => String(item.id || "").startsWith("LN-") || item.loanTerms?.product_domain === "loanline";
  const loanScoped = backendLeases.some(isLoanPortfolioItem);
  const leases = backendLeases.some((lease) => numberFromText(lease.rsf)) ? backendLeases : [...backendLeases, ...demoLeases];
  const categories = camCategories();
  const occupancyInput = numberFromText(categories.find((item) => /occupancy/i.test(item.category || ""))?.amount || 0);
  const leasedRsf = loanScoped && occupancyInput && totalRsf
    ? totalRsf * (occupancyInput / 100)
    : leases.reduce((sum, lease) => sum + numberFromText(lease.rsf), 0);
  const camPool = categories.reduce((sum, item) => sum + item.amount, 0);
  const grossCamPool = categories.reduce((sum, item) => sum + item.grossAmount, 0);
  const excludedCamPool = categories.reduce((sum, item) => sum + item.excluded, 0);
  const vacantRsf = Math.max(0, totalRsf - leasedRsf);
  const overAllocated = Boolean(totalRsf && leasedRsf > totalRsf);
  const spreadVacancy = state.camAllocationBasis === "occupied_rsf" || state.camVacancyTreatment === "spread_to_tenants";
  const denominator = spreadVacancy ? leasedRsf : totalRsf;
  const vacancyShare = totalRsf && !spreadVacancy ? Math.max(0, vacantRsf / totalRsf) : 0;
  const rows = leases
    .map((lease) => {
      const rsf = loanScoped && isLoanPortfolioItem(lease) && totalRsf ? totalRsf : numberFromText(lease.rsf);
      const treatment = camTreatmentForLease(lease);
      const effectiveDenominator = treatment.type === "special_denominator" && treatment.specialDenominator ? treatment.specialDenominator : denominator;
      const isExcluded = treatment.type === "excluded";
      const fixedAmount = treatment.type === "fixed_amount" ? treatment.fixedAmount : 0;
      const overrideOccupied = treatment.type === "occupied_rsf";
      const rowDenominator = overrideOccupied ? leasedRsf : effectiveDenominator;
      const camShare = isExcluded ? 0 : fixedAmount ? 0 : rowDenominator ? (rsf / rowDenominator) * 100 : 0;
      const occupiedShare = leasedRsf ? (rsf / leasedRsf) * 100 : 0;
      const rawCategoryAllocations = categories.map((category) => ({ ...category, allocation: fixedAmount ? fixedAmount * (category.amount / (camPool || 1)) : category.amount * (camShare / 100) }));
      const uncappedCam = isExcluded ? 0 : rawCategoryAllocations.reduce((sum, item) => sum + item.allocation, 0);
      const capAmount = camLeaseCapAmount(lease);
      const camAllocation = capAmount && uncappedCam > capAmount ? capAmount : uncappedCam;
      const capAdjustment = Math.max(0, uncappedCam - camAllocation);
      const capFactor = uncappedCam ? camAllocation / uncappedCam : 1;
      const categoryAllocations = rawCategoryAllocations.map((category) => ({ ...category, allocation: category.allocation * capFactor }));
      return { ...lease, rsf, treatment, camShare, occupiedShare, uncappedCam, capAmount, capAdjustment, camAllocation, categoryAllocations };
    })
    .sort((a, b) => b.rsf - a.rsf || a.tenant.localeCompare(b.tenant));
  const exceptions = camExceptions(propertyName, totalRsf, leasedRsf, rows);
  const allocatedCam = rows.reduce((sum, row) => sum + row.camAllocation, 0);
  const capAdjustments = rows.reduce((sum, row) => sum + row.capAdjustment, 0);
  const invoiceRows = rows.flatMap((row) => row.categoryAllocations.map((item) => ({
    ...item,
    leaseId: row.id,
    tenant: row.tenant,
    suite: row.suite || "Not captured",
    camShare: row.camShare,
    treatment: row.treatment,
    capAmount: row.capAmount,
    capAdjustment: row.capAdjustment,
  })));
  return {
    propertyName,
    leases,
    rows,
    categories,
    totalRsf,
    leasedRsf,
    vacantRsf,
    overAllocated,
    occupancy: totalRsf ? (leasedRsf / totalRsf) * 100 : 0,
    allocationTotal: rows.reduce((sum, row) => sum + row.camShare, 0),
    allocationBasisLabel: spreadVacancy ? "Stabilized Property Debt" : "Property-level Debt",
    vacancyTreatmentLabel: camVacancyTreatmentLabel(),
    camPool,
    grossCamPool,
    excludedCamPool,
    allocatedCam,
    capAdjustments,
    vacancyCam: Math.max(0, camPool - allocatedCam),
    vacancyShare,
    invoiceRows,
    exceptions,
  };
}

function camCategories() {
  return state.camCategories.map((item) => ({
    category: item.category,
    budget: numberFromText(item.budget),
    grossAmount: numberFromText(item.amount),
    excluded: numberFromText(item.excluded),
    amount: Math.max(0, numberFromText(item.amount) - numberFromText(item.excluded)),
    note: item.note || "",
  }));
}

function camTreatmentForLease(lease) {
  const key = camTreatmentKey(lease);
  const draft = state.camTreatmentDrafts[key] || {};
  const inferred = inferCamTreatment(lease);
  const type = draft.type || inferred.type;
  return {
    ...inferred,
    ...draft,
    type,
    label: camTreatmentLabel(type),
    fixedAmount: numberFromText(draft.fixedAmount),
    specialDenominator: numberFromText(draft.specialDenominator),
    needsReview: inferred.confidence !== "High" || type !== "standard",
  };
}

function inferCamTreatment(lease) {
  const cam = normalizeCamTerms(lease.camTerms || {});
  const eligibility = String(cam.cam_eligible || "").trim().toLowerCase();
  const allocationBasis = String(cam.allocation_basis || "").trim().toLowerCase();
  const text = `${lease.type || ""} ${cam.cam_eligible || ""} ${cam.allocation_basis || ""} ${(lease.warnings || []).join(" ")} ${lease.flags?.join(" ") || ""}`.toLowerCase();
  const evidence = camEvidenceForLease(lease);
  if (/^(no|not eligible|included|included in rent|gross|full service)$/.test(eligibility) || /\b(excluded|included in rent|gross|full service)\b/.test(allocationBasis)) {
    return { type: "excluded", confidence: cam.confidence || "Medium", source: cam.source_clause || "Extracted covenant terms indicate the loan may be excluded from this test.", evidence };
  }
  if (/fixed/.test(allocationBasis)) {
    return { type: "fixed_amount", confidence: cam.confidence || "Medium", source: cam.source_clause || "Extracted covenant terms indicate fixed debt service treatment.", evidence };
  }
  if (/occupied/.test(allocationBasis)) {
    return { type: "occupied_rsf", confidence: cam.confidence || "Medium", source: cam.source_clause || "Extracted covenant terms indicate stabilized basis testing.", evidence };
  }
  if (/gross|full service/.test(text)) {
    return { type: "excluded", confidence: "Medium", source: "Document type suggests this covenant may be waived or internally monitored. Confirm lender language.", evidence };
  }
  if (/nnn|triple net|net/.test(text)) {
    return { type: "standard", confidence: "High", source: "Lease type indicates tenant pays allocated operating expenses.", evidence };
  }
  return { type: "standard", confidence: evidence.source ? "Medium" : "Needs Review", source: evidence.source || "No covenant clause source captured yet. Review loan agreement language.", evidence };
}

function camEvidenceForLease(lease) {
  const cam = normalizeCamTerms(lease.camTerms || {});
  if (cam.source_clause) {
    return {
      source: cam.source_clause,
      page: cam.source_page || "",
      confidence: cam.confidence || "Needs Review",
    };
  }
  const currentLeaseMatch = lease.id === state.lease.id || lease.backendId === state.backendLeaseId;
  const evidence = currentLeaseMatch ? currentEvidenceList().find((item) => /cam|operating|expense|tax|insurance|maintenance|common area|gross/i.test(`${item.field || ""} ${item.source_clause || ""}`)) : null;
  if (evidence) {
    return {
    source: evidence.source_clause || "Covenant support captured.",
      page: evidence.source_page || "",
      confidence: evidence.confidence || "Needs Review",
    };
  }
  return { source: "", page: "", confidence: "Needs Review" };
}

function camLeaseCapAmount(lease) {
  const capText = normalizeCamTerms(lease.camTerms || {}).cap_or_limit || "";
  if (!capText || /not stated|none|no cap/i.test(capText)) return 0;
  return numberFromText(capText);
}

function camTreatmentKey(lease) {
  return lease.backendId ? `backend-${lease.backendId}` : lease.id;
}

function camTreatmentLabel(type) {
  return {
    standard: "Standard covenant test",
    excluded: "Excluded from testing",
    fixed_amount: "Fixed debt service",
    occupied_rsf: "Stabilized basis override",
    special_denominator: "Special testing basis",
  }[type] || "Standard covenant test";
}

function camVacancyTreatmentLabel() {
  if (state.camVacancyTreatment === "spread_to_tenants") return "Allocate to active loans";
  if (state.camVacancyTreatment === "exclude_vacancy") return "Exclude unsupported exposure";
  return "Owner retains exposure";
}

function camExceptions(propertyName, totalRsf, leasedRsf, rows) {
  const exceptions = [];
  const categories = camCategories();
  if (!propertyName) exceptions.push({ label: "No property selected", detail: "Select a property before calculating covenant compliance." });
  if (!totalRsf) exceptions.push({ label: "Missing property basis", detail: "Admin property setup needs a property basis before covenant testing can be calculated." });
  categories.filter((category) => !category.grossAmount).forEach((category) => exceptions.push({ label: `${category.category} missing current value`, detail: "Enter current-period support before sending lender compliance detail." }));
  categories.filter((category) => category.excluded > category.grossAmount).forEach((category) => exceptions.push({ label: `${category.category} adjustment exceeds value`, detail: "Adjustment amount cannot exceed the supported current-period value." }));
  categories.filter((category) => category.excluded && !String(category.note || "").trim()).forEach((category) => exceptions.push({ label: `${category.category} adjustment needs support`, detail: "Add a support note explaining the covenant adjustment." }));
  categories.filter((category) => category.budget && Math.abs(category.grossAmount - category.budget) / category.budget > 0.1 && !String(category.note || "").trim()).forEach((category) => exceptions.push({ label: `${category.category} variance needs note`, detail: "Current value varies by more than 10% from prior period. Add a support note for lender review." }));
  rows.filter((row) => !row.rsf).forEach((row) => exceptions.push({ label: `${row.id} missing balance basis`, detail: `${row.tenant} cannot be tested until debt balance or covenant basis is captured.` }));
  rows.filter((row) => row.treatment.type !== "standard" && !String(row.treatment.note || "").trim()).forEach((row) => exceptions.push({ label: `${row.id} covenant treatment needs support`, detail: `${row.tenant} has ${row.treatment.label.toLowerCase()} selected. Add a reviewer note and verify source language.` }));
  rows.filter((row) => !row.treatment.evidence?.source && row.treatment.confidence !== "High").forEach((row) => exceptions.push({ label: `${row.id} missing covenant support`, detail: `${row.tenant} needs covenant or lender compliance support attached.` }));
  rows.filter((row) => row.capAdjustment > 0).forEach((row) => exceptions.push({ label: `${row.id} support adjustment applied`, detail: `${row.tenant} has ${money(row.capAdjustment)} reduced from the calculated debt service. Verify covenant language before lender reporting.` }));
  if (totalRsf && leasedRsf > totalRsf) exceptions.push({ label: "Mapped basis exceeds property basis", detail: `${(leasedRsf - totalRsf).toLocaleString("en-US")} basis units are over mapped. Review property setup or loan basis.` });
  if (!rows.length && propertyName) exceptions.push({ label: "No loans mapped", detail: "No loan records are currently tied to this property." });
  return exceptions;
}

function camAllocationRow(row) {
  return [
    row.backendId ? `<button class="text-link" data-queue-view="${row.route}" data-queue-id="${row.id}" data-backend-id="${row.backendId}">${escapeHtml(row.id)}</button>` : escapeHtml(row.id),
    escapeHtml(row.suite || "Not captured"),
    escapeHtml(row.tenant),
    row.rsf ? row.rsf.toLocaleString("en-US") : badge("Missing", "amber"),
    badge(row.treatment.label, row.treatment.type === "standard" ? "green" : "amber"),
    `${row.camShare.toFixed(4)}%`,
    money(row.camAllocation),
    badge(row.status || "Draft", queueTone(row.status || "Draft")),
  ];
}

function camReconciliationRow(item, index) {
  const category = camCategories()[index] || {};
  const variance = category.grossAmount - category.budget;
  return [
    `<input class="table-input" data-cam-category-index="${index}" data-cam-category-field="category" value="${escapeAttr(item.category)}" />`,
    `<input class="table-input" data-cam-category-index="${index}" data-cam-category-field="budget" value="${escapeAttr(item.budget || "")}" placeholder="0" />`,
    `<input class="table-input" data-cam-category-index="${index}" data-cam-category-field="amount" value="${escapeAttr(item.amount || "")}" placeholder="0" />`,
    `<input class="table-input" data-cam-category-index="${index}" data-cam-category-field="excluded" value="${escapeAttr(item.excluded || "")}" placeholder="0" />`,
    money(category.amount || 0),
    category.budget ? `<span class="${Math.abs(variance) / category.budget > 0.1 ? "text-warn" : ""}">${money(variance)}</span>` : "N/A",
    `<input class="table-input wide-note" data-cam-category-index="${index}" data-cam-category-field="note" value="${escapeAttr(item.note || "")}" placeholder="Support note" />`,
  ];
}

function camInvoicePreviewRow(row) {
  const invoiceNote = row.capAdjustment
    ? `Capped charge; ${money(row.capAdjustment)} reduction applied.`
    : row.excluded
      ? `${money(row.excluded)} excluded from ${row.category}.`
      : row.treatment.type !== "standard"
        ? row.treatment.label
        : "Standard pro-rata charge.";
  return [
    `<strong>${escapeHtml(row.tenant)}</strong><span>${escapeHtml(row.leaseId)} | Unit ${escapeHtml(row.suite)}</span>`,
    escapeHtml(row.category),
    money(row.amount),
    `${row.camShare.toFixed(4)}%`,
    money(row.allocation),
    escapeHtml(invoiceNote),
  ];
}

function camTreatmentCard(row) {
  const key = camTreatmentKey(row);
  const evidenceOpen = state.activeCamEvidenceKey === key;
  const treatmentOptions = [
    ["standard", "Standard covenant test"],
    ["excluded", "Exclude from testing"],
    ["fixed_amount", "Fixed debt service"],
    ["occupied_rsf", "Use stabilized basis"],
    ["special_denominator", "Special testing basis"],
  ];
  return `<article class="cam-treatment-card">
    <header>
      <div><strong>${escapeHtml(row.tenant)}</strong><span>${escapeHtml(row.id)} | Lender ${escapeHtml(row.suite || "Not captured")} | ${row.rsf.toLocaleString("en-US")} basis</span></div>
      ${badge(evidenceConfidenceLabel(row.treatment.evidence || { confidence: row.treatment.confidence, source_clause: row.treatment.source }), evidenceTone(row.treatment.evidence || { confidence: row.treatment.confidence, source_clause: row.treatment.source }))}
    </header>
    <div class="cam-treatment-grid">
      <label class="field"><span>Treatment</span><select data-cam-treatment-key="${escapeAttr(key)}" data-cam-treatment-field="type">${filterOptions(treatmentOptions, row.treatment.type, "")}</select></label>
      ${row.treatment.type === "fixed_amount" ? `<label class="field"><span>Fixed Debt Service</span><input data-cam-treatment-key="${escapeAttr(key)}" data-cam-treatment-field="fixedAmount" value="${escapeAttr(state.camTreatmentDrafts[key]?.fixedAmount || "")}" placeholder="12,000" /></label>` : ""}
      ${row.treatment.type === "special_denominator" ? `<label class="field"><span>Special Testing Basis</span><input data-cam-treatment-key="${escapeAttr(key)}" data-cam-treatment-field="specialDenominator" value="${escapeAttr(state.camTreatmentDrafts[key]?.specialDenominator || "")}" placeholder="100,000" /></label>` : ""}
      <label class="field wide"><span>Reviewer Note</span><input data-cam-treatment-key="${escapeAttr(key)}" data-cam-treatment-field="note" value="${escapeAttr(row.treatment.note || "")}" placeholder="Required for exclusions or special treatments" /></label>
    </div>
    <div class="cam-source-strip">
      <div>
        <strong>Covenant Support</strong>
        <span>${escapeHtml(row.treatment.source || "No covenant source captured yet.")}${row.treatment.evidence?.page ? ` Page ${escapeHtml(row.treatment.evidence.page)}` : ""}</span>
      </div>
      <button class="ghost small" data-cam-evidence-toggle="${escapeAttr(key)}">${evidenceOpen ? "Hide Source" : "View Source"}</button>
    </div>
    ${evidenceOpen ? `<div class="cam-evidence-drawer">
      <strong>${escapeHtml(evidenceConfidenceLabel(row.treatment.evidence || { confidence: row.treatment.confidence, source_clause: row.treatment.source }))}</strong>
      <small>${row.treatment.evidence?.page ? `Page ${escapeHtml(row.treatment.evidence.page)}` : "Page not identified"}</small>
      <p>${escapeHtml(row.treatment.evidence?.source || row.treatment.source || "Source clause has not been captured. Upload/extract the loan agreement or add a reviewer note for this treatment.")}</p>
    </div>` : ""}
  </article>`;
}

function camSummaryBar(label, value, total, tone) {
  const percent = total ? Math.min(100, (value / total) * 100) : 0;
  return `<div class="report-bar-row cam-summary-row">
    <div><strong>${label}</strong><span>${value.toLocaleString("en-US")} RSF${total ? ` of ${total.toLocaleString("en-US")}` : ""}</span></div>
    <div class="report-bar-track"><i class="${tone}" style="width:${percent.toFixed(2)}%"></i></div>
  </div>`;
}

function upload() {
  if (currentUserRole() !== "Reviewer") {
    return `${topbar("Asset Intake", "Restricted reviewer workflow")}
      <article class="panel">${emptyAction("Reviewer access required.", "Only reviewers can upload invoices and prepare draft asset packages.", "Open Asset Register", "leases")}</article>`;
  }
  const generateDisabledReason = !state.upload.hasFile
    ? "Select an invoice or support file first."
    : state.apiStatus === "loading"
      ? "Extraction is already running."
      : "";
  const intake = selectedFileIntakeQuality();
  return `
    ${topbar("Asset Intake", "Create a reviewer-owned fixed asset package in a few calm steps.", guideButton("reviewer"))}
    ${pageActionHeaderMarkup("upload")}
    <section class="first-lease-hero">
      <div>
        <span class="eyebrow">New Asset Intake</span>
        <strong>Start with an invoice or support document, or try the workflow with a sample asset package.</strong>
        <p>AssetLine will create a draft package, assign you as reviewer, route to an independent approver, and open the review screen automatically.</p>
      </div>
      <button class="ghost" data-action="createSampleLease">${icon("lease")}Use Sample Asset</button>
    </section>
    <section class="upload-prereq-grid">
      ${uploadPrereq("Property Selected", state.upload.property || state.lease.property, "Routes the package and ties the asset to reporting.")}
      ${uploadPrereq("Independent Approver", state.lease.approver !== state.user && state.lease.approver, "Keeps this as a two-person review and approval flow.")}
        ${uploadPrereq("Invoice / Support", state.upload.hasFile, "PDF is best for source evidence and document preview.")}
    </section>
    <section class="upload-grid">
      <article class="drop-zone ${state.upload.hasFile ? "ready" : ""}">
        <input type="file" id="lease-file" accept=".pdf,.docx,.tif,.tiff" hidden />
        <label for="lease-file">
          ${icon("upload")}
          <strong>${state.upload.hasFile ? state.upload.fileName : "Drag & drop your file here"}</strong>
          <span>or</span>
          <em>Upload File</em>
          <small>PDF, DOCX, TIFF (Max 50MB)</small>
        </label>
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Setup</h2><p>Only choose what affects routing. You are automatically the reviewer.</p></div><span>Two-person workflow</span></div>
        ${field("Property Name", "property", state.upload.property, "select", ["", ...propertyList().map((property) => property.property_name)])}
        ${field("Assigned Approver", "approver", state.lease.approver, "select", usersByRole("Approver"))}
        ${intakeQualityCard(intake)}
        <div class="help-inline">
          <strong>You are the reviewer for invoices and support you upload.</strong>
          <span>The only routing selection needed here is the independent approver.</span>
        </div>
        <div class="upload-next-card">
          <strong>After extraction</strong>
          <span>Review extracted fields, accept invoice evidence, confirm classification and cost basis, inspect depreciation support, then submit to the approver.</span>
        </div>
      </article>
    </section>
    <div class="upload-footer">
      <span>${icon("lock")}Your files are secure and encrypted.</span>
      ${generateDisabledReason ? `<small class="action-reason">${escapeHtml(generateDisabledReason)}</small>` : ""}
      <button class="primary" data-action="generate" ${state.upload.hasFile && state.apiStatus !== "loading" && currentUserRole() === "Reviewer" ? "" : "disabled"}>
        ${state.apiStatus === "loading" ? "Extracting..." : "Create Draft Asset Package"}
      </button>
    </div>`;
}

function intakeQualityCard(intake) {
  return `<div class="intake-quality-card ${escapeAttr(intake.tone || "amber")}">
    <div>
      ${badge(intake.status || "Intake pending", intake.tone || "amber")}
      <strong>Document Intake Quality</strong>
      <span>${escapeHtml(intake.summary || "")}</span>
    </div>
    <div class="intake-quality-facts">
      <span><b>Type</b>${escapeHtml(intake.fileType || "Unknown")}</span>
      <span><b>Size</b>${escapeHtml(intake.size || "Not selected")}</span>
      <span><b>Preview</b>${intake.preview ? "Available" : "Limited"}</span>
    </div>
    ${intake.warnings?.length ? `<p>${escapeHtml(intake.warnings.join(" "))}</p>` : ""}
  </div>`;
}

function uploadPrereq(label, ok, detail) {
  return `<article class="upload-prereq ${ok ? "ok" : ""}">
    <span>${ok ? icon("check") : icon("warning")}</span>
    <div><strong>${escapeHtml(label)}</strong><small>${escapeHtml(detail)}</small></div>
  </article>`;
}

function workspace() {
  const schedule = scheduleFor(state.lease);
  const warnings = validateLease(state.lease);
  const blockers = blockingLeaseErrors(state.lease);
  const checklist = preSubmitChecklist();
  const visibleWarnings = reviewVisibleWarnings(warnings, checklist);
  const sourceEvidence = currentEvidenceList();
  const submitReason = submitDisabledReason();
  const saveReason = canEditLease() ? "" : controlRestrictions()[0] || "Only the assigned reviewer can save this draft.";
  const activeTab = state.workspaceTab || "terms";
  return `
    ${topbar("Asset Package Review", `${state.lease.id} | ${state.lease.tenant} | ${state.lease.property}`, `${guideButton("reviewer")}<button class="ghost small">${icon("lease")}View Asset Evidence</button>`)}
    ${reviewProgressStripMarkup(checklist, sourceEvidence, schedule)}
    <div id="validation-banner">${validationMarkup(visibleWarnings, blockers)}</div>
    ${versionBannerMarkup()}
    ${amendmentImpactSummaryMarkup()}
    ${workspaceTabsMarkup(activeTab, checklist, sourceEvidence, schedule)}
    <section class="workspace-single-flow">
      ${activeTab === "terms" ? workspaceTermsPanelMarkup() : ""}
      ${activeTab === "intelligence" ? extractionReconciliationReviewMarkup() : ""}
      ${activeTab === "evidence" ? workspaceEvidencePanelMarkup(sourceEvidence) : ""}
      ${activeTab === "schedule" ? schedulePanel(schedule, true) : ""}
      ${activeTab === "checklist" ? `<div class="workspace-support-stack">${preSubmitChecklistMarkup(checklist)}${collapsibleSectionMarkup("Control assignment", "Reviewer and approver separation for this asset package.", controlPanelMarkup("review"), { className: "control-disclosure" })}${collapsibleSectionMarkup("Extraction quality", "AI confidence, source support, and recovery actions.", `${extractionQaReviewMarkup()}${pageActionHeaderMarkup("workspace", { checklist, blockers, warnings: visibleWarnings })}`, { className: "control-disclosure" })}</div>` : ""}
    </section>
    ${activeTab !== "checklist" ? collapsibleSectionMarkup("Review checks and controls", "Submission checks, control assignment, and extraction QA are available when needed.", `${preSubmitChecklistMarkup(checklist)}${collapsibleSectionMarkup("Control assignment", "Reviewer and approver separation for this asset package.", controlPanelMarkup("review"), { className: "control-disclosure" })}${collapsibleSectionMarkup("Extraction quality", "AI confidence, source support, and recovery actions.", extractionQaReviewMarkup(), { className: "control-disclosure" })}`, { className: "workspace-support-disclosure" }) : ""}
    <footer class="workspace-actions">
      ${saveReason || submitReason ? `<small class="action-reason">${escapeHtml(saveReason || submitReason)}</small>` : ""}
      <button class="ghost" data-action="save" ${canEditLease() ? "" : "disabled"}>Save Draft</button>
      <button id="submit-approval-button" class="primary" data-action="submitApproval" ${canSubmitForApproval() ? "" : "disabled"}>Submit Version ${versionLabel()} for Approval</button>
    </footer>
    ${state.evidenceDrawerOpen ? evidenceDrawerMarkup(sourceEvidence) : ""}`;
}

function workspaceTermsPanelMarkup() {
  return `<article class="panel terms-panel workspace-primary-panel">
    <div class="panel-head"><div><h2>Confirm Asset Intake Fields</h2><p>Review invoice, cost basis, classification, useful-life, and depreciation inputs. Open source support only when you need field-level evidence.</p></div></div>
    ${termField("Asset Description", "tenant", state.lease.tenant)}
    ${termField("Property / Entity", "property", state.lease.property)}
    ${termField("Vendor", "suite", state.lease.suite)}
    ${termField("Asset Category", "type", state.lease.type, "select", ["Building", "Building improvements", "Tenant improvements", "FF&E", "Land improvements", "Equipment", "Computer equipment", "Vehicles", "Construction in progress", "Repairs and maintenance expense", "Disposal / retirement", "Needs Review"], "leaseType")}
    ${termField("Gross Cost / Cost Basis", "rsf", state.lease.rsf, "text", [], "rsf")}
    ${termField("Invoice Date", "leaseCommencement", state.lease.leaseCommencement, "date", [], "leaseCommencement")}
    ${termField("In-Service Date", "rentCommencement", state.lease.rentCommencement, "date", [], "rentCommencement")}
    ${termField("Useful Life End", "expiration", state.lease.expiration, "date", [], "expiration")}
    ${termField("Useful Life / Method / Convention", "rentEscalation", state.lease.rentEscalation)}
    ${termField("Capitalization Recommendation", "freeRent", state.lease.freeRent)}
    ${camTermsPanel()}
  </article>`;
}

function workspaceEvidencePanelMarkup(sourceEvidence) {
  return `<article class="panel evidence-panel source-panel workspace-primary-panel">
    <div class="panel-head"><div><h2>Asset Evidence</h2><p>Review invoice rows, vendor support, allocation evidence, and source documents when a deeper support pass is needed.</p></div><span>${state.lease.sourceEvidence?.length ? `${state.lease.sourceEvidence.length} support items` : "Awaiting extraction"}</span></div>
    ${postExtractionQualityMarkup()}
    ${leaseEvidenceWorkbenchMarkup(sourceEvidence)}
  </article>`;
}

function extractionReconciliationModel() {
  const evidence = currentEvidenceList();
  const reviews = effectiveFieldReviews();
  const evidenceByKey = Object.fromEntries(traceabilityFieldSpecs().map(([key]) => [key, evidenceForField(key)]));
  const groupSpecs = [
    {
      label: "Invoice and Asset Identity",
      dependency: "asset register, audit evidence",
      fields: ["tenant", "property", "suite", "rsf", "leaseCommencement", "expiration"],
    },
    {
      label: "Capitalization and Depreciation Inputs",
      dependency: "capitalization review, depreciation schedule",
      fields: ["type", "rentCommencement", "rentEscalation", "freeRent"],
    },
    {
      label: "Allocation Support",
      dependency: "sales tax, freight, installation, shared cost allocation",
      fields: ["camTerms"],
    },
    {
      label: "Depreciation Schedule",
      dependency: "monthly depreciation, accumulated depreciation, NBV",
      fields: ["baseRentSchedule"],
    },
  ];
  const groups = groupSpecs.map((group) => {
    const rows = group.fields.map((key) => {
      const evidenceItem = evidenceByKey[key];
      const review = reviews[key] || {};
      const state = evidenceReviewState(evidenceItem || {});
      const value = approvalFieldValue(key);
      const weak = isWeakEvidence(evidenceItem);
      const status = state.needsSupport || review.status === "Needs Support" || (value && weak)
        ? "Needs review"
        : state.reviewed || ["Reviewed", "User Edited"].includes(review.status)
          ? "Reviewed"
          : value ? "Extracted" : "Missing";
      return {
        key,
        label: reviewFieldLabels[key] || traceabilityFieldSpecs().find(([fieldKey]) => fieldKey === key)?.[1] || key,
        value,
        status,
        confidence: evidenceItem ? evidenceConfidenceLabel(evidenceItem) : "Needs review",
        source: evidenceItem?.source_clause || "",
        page: evidenceItem?.source_page || "",
        note: state.comment || review.comment || "",
      };
    });
    const needsReview = rows.filter((row) => row.status === "Needs review" || row.status === "Missing").length;
    const reviewed = rows.filter((row) => row.status === "Reviewed").length;
    return { ...group, rows, needsReview, reviewed };
  });
  const conflicts = reconciliationConflictCards(groups);
  const weakEvidence = evidence.filter((item) => isWeakEvidence(item) || evidenceReviewState(item).needsSupport).length;
  return {
    groups,
    conflicts,
    evidenceCount: evidence.length,
    weakEvidence,
    reviewedEvidence: evidenceSummary(evidence).reviewed,
    openItems: groups.reduce((sum, group) => sum + group.needsReview, 0) + conflicts.filter((item) => item.tone !== "green").length,
  };
}

function reconciliationConflictCards() {
  const cards = [];
  const comparison = state.lease.versionComparison || {};
  const changedTerms = comparison.term_changes || [];
  const covenantRows = state.lease.covenantRows || [];
  const covenantFails = covenantRows.filter((row) => /fail|breach|exception/i.test(`${row.Status || row.status || ""}`));
  const weakEvidence = weakEvidenceItems();
  if (changedTerms.length) {
    cards.push({
      title: "Original loan vs modification",
      tone: amendmentFieldReviewIssues().length ? "amber" : "green",
      detail: `${changedTerms.length} changed term${changedTerms.length === 1 ? "" : "s"} detected for ASC 470 review.`,
      documents: ["Original loan agreement", "Modification / refinance support"],
      values: changedTerms.slice(0, 3).map((row) => `${row.field}: ${formatComparisonValue(row.prior_value)} -> ${formatComparisonValue(row.current_value)}`),
      action: amendmentFieldReviewIssues().length ? "Complete changed-term disposition and source verification." : "Changed terms reviewed for approval routing.",
    });
  }
  if (covenantRows.length) {
    cards.push({
      title: "Loan covenant terms vs certificate status",
      tone: covenantFails.length ? "orange" : "green",
      detail: covenantFails.length ? `${covenantFails.length} covenant exception${covenantFails.length === 1 ? "" : "s"} require reviewer attention.` : "Captured covenant tests are aligned with current support.",
      documents: ["Loan agreement covenant clauses", "Covenant certificate / support"],
      values: covenantRows.slice(0, 4).map((row) => `${row.Covenant || row.type}: ${row.Threshold || row.threshold || ""} | ${row.Actual || row.actual || ""} | ${row.Status || row.status || "Needs Support"}`),
      action: covenantFails.length ? "Review lender support and remediation workflow." : "No covenant conflict blocking the package.",
    });
  }
  if (weakEvidence.length) {
    cards.push({
      title: "Extraction support requiring reviewer judgment",
      tone: "amber",
      detail: `${weakEvidence.length} field${weakEvidence.length === 1 ? "" : "s"} have weak, missing, or disputed support.`,
      documents: ["Uploaded asset support", "Source evidence matrix"],
      values: weakEvidence.slice(0, 4).map((item) => item.label),
      action: "Open the evidence tab, accept support, add a note, or mark Needs Support.",
    });
  }
  if (!cards.length) {
    cards.push({
      title: "No reconciliation conflicts detected",
      tone: "green",
      detail: "Invoice fields, asset evidence, and workflow support are ready for reviewer confirmation.",
      documents: ["Asset package"],
      values: ["No cross-document exceptions are currently flagged."],
      action: "Proceed with review checks or submit for approval.",
    });
  }
  return cards;
}

function extractionReconciliationReviewMarkup() {
  const model = extractionReconciliationModel();
  return `<article class="panel extraction-review-panel workspace-primary-panel">
    <div class="panel-head">
      <div><h2>Extraction & Reconciliation Review</h2><p>Review extracted invoice fields, source support, and cost-basis or classification conflicts requiring reviewer judgment.</p></div>
      ${badge(model.openItems ? `${model.openItems} open` : "Review ready", model.openItems ? "amber" : "green")}
    </div>
    <section class="extraction-review-summary">
      ${comparisonStat("Evidence Rows", model.evidenceCount)}
      ${comparisonStat("Reviewed", model.reviewedEvidence)}
      ${comparisonStat("Weak Support", model.weakEvidence)}
      ${comparisonStat("Conflicts", model.conflicts.filter((item) => item.tone !== "green").length)}
    </section>
    <section class="extraction-review-grid">
      ${model.groups.map(extractionReviewGroupCard).join("")}
    </section>
    <section class="reconciliation-card-list">
      <div class="mini-head"><strong>Reconciliation Review</strong><span>${model.conflicts.length} item${model.conflicts.length === 1 ? "" : "s"}</span></div>
      ${model.conflicts.map(reconciliationCardMarkup).join("")}
    </section>
  </article>`;
}

function extractionReviewGroupCard(group) {
  const tone = group.needsReview ? "amber" : "green";
  return `<section class="extraction-review-card ${tone}">
    <div class="extraction-review-card-head">
      <div><strong>${escapeHtml(group.label)}</strong><small>${escapeHtml(group.dependency)}</small></div>
      ${badge(group.needsReview ? `${group.needsReview} review` : "Ready", tone)}
    </div>
    <div class="extraction-field-list">
      ${group.rows.map((row) => `<button type="button" data-attention-field="${escapeAttr(row.key)}" class="extraction-field-row ${row.status === "Needs review" || row.status === "Missing" ? "needs-review" : ""}">
        <span><strong>${escapeHtml(row.label)}</strong><small>${escapeHtml(row.value || "Not captured")}</small></span>
        <span><em>${escapeHtml(row.confidence)}</em>${badge(row.status, row.status === "Reviewed" ? "green" : row.status === "Extracted" ? "blue" : "amber")}</span>
      </button>`).join("")}
    </div>
  </section>`;
}

function reconciliationCardMarkup(card) {
  return `<section class="reconciliation-card ${card.tone}">
    <div class="reconciliation-card-head">
      <span>${icon(card.tone === "green" ? "check" : card.tone === "orange" ? "warning" : "shield")}</span>
      <div><strong>${escapeHtml(card.title)}</strong><small>${escapeHtml(card.detail)}</small></div>
      ${badge(card.tone === "green" ? "Clear" : "Review", card.tone)}
    </div>
    <dl>
      <div><dt>Documents</dt><dd>${escapeHtml(card.documents.join(" | "))}</dd></div>
      <div><dt>Values</dt><dd>${card.values.map((value) => `<span>${escapeHtml(value)}</span>`).join("")}</dd></div>
      <div><dt>Reviewer Action</dt><dd>${escapeHtml(card.action)}</dd></div>
    </dl>
  </section>`;
}

function workspaceTabsMarkup(activeTab, checklist, sourceEvidence, schedule) {
  const evidenceSummaryData = evidenceSummary(sourceEvidence);
  const openChecks = checklist.filter((item) => !item.ok).length;
  const tabs = [
    ["terms", "Terms", (checklist.find((item) => item.key === "required_fields_reviewed") || {}).ok ? "Ready" : "Review"],
    ["intelligence", "Review Intelligence", extractionReconciliationModel().openItems ? `${extractionReconciliationModel().openItems} open` : "Ready"],
    ["evidence", "Evidence", evidenceSummaryData.needsReview ? `${evidenceSummaryData.needsReview} open` : "Ready"],
    ["schedule", "Schedule", `${schedule.length} rows`],
    ["checklist", "Checks", openChecks ? `${openChecks} open` : "Ready"],
  ];
  return `<nav class="workspace-tabs" aria-label="Loan review sections">
    ${tabs.map(([key, label, meta]) => `<button class="${activeTab === key ? "active" : ""}" data-workspace-tab="${escapeAttr(key)}"><span>${escapeHtml(label)}</span><small>${escapeHtml(meta)}</small></button>`).join("")}
  </nav>`;
}

function evidenceDrawerMarkup(sourceEvidence = currentEvidenceList()) {
  const selected = sourceEvidence[state.selectedEvidenceIndex] || sourceEvidence[0] || {};
  return `<aside class="evidence-drawer" role="dialog" aria-label="Selected loan evidence">
    <div class="evidence-drawer-head">
      <div><span class="eyebrow">Source Support</span><strong>${escapeHtml(selected.field || "Selected term")}</strong></div>
      <button class="icon-button" data-action="closeEvidenceDrawer" title="Close evidence" aria-label="Close evidence">${icon("close")}</button>
    </div>
    ${evidenceDetailCallout(selected, { canReview: canEditLease() })}
    <button class="ghost small" data-workspace-tab="evidence">${icon("folder")}Open full evidence package</button>
  </aside>`;
}

function postExtractionQualityMarkup() {
  const quality = state.lease.intakeQuality || {};
  const qa = quality.extraction_qa || {};
  if (!Object.keys(quality).length) return "";
  return `<section class="post-intake-quality ${escapeAttr(quality.tone || "amber")}">
    <div>
      ${badge(quality.status || "Quality reviewed", quality.tone || "amber")}
      <strong>${escapeHtml(quality.summary || "Document intake quality has been checked.")}</strong>
      <span>${escapeHtml(quality.file_name || state.upload.fileName || "Source document")} | ${formatBytes(quality.size_bytes)} | ${Number(quality.source_evidence_count || 0)} evidence items${qa.score !== undefined ? ` | QA ${Number(qa.score)}%` : ""}</span>
    </div>
    ${quality.warnings?.length ? `<ul>${quality.warnings.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>` : ""}
  </section>`;
}

function reviewProgressStripMarkup(checklist = [], evidence = [], schedule = []) {
  const required = checklist.find((item) => item.key === "required_fields_reviewed") || {};
  const support = checklist.find((item) => item.key === "source_evidence_attached") || {};
  const scheduleCoverage = checklist.find((item) => item.key === "rent_schedule_coverage_reviewed") || {};
  const blockers = checklist.find((item) => item.key === "no_blocking_date_errors") || {};
  const steps = [
    { label: "Fields", detail: required.ok ? "Required fields reviewed" : "Review required fields", ok: required.ok, target: ".terms-panel" },
    { label: "Support", detail: support.ok ? `${evidenceSummary(evidence).reviewed}/${evidence.length || 0} support items accepted` : "Resolve support items", ok: support.ok, target: ".source-panel" },
    { label: "Schedule", detail: scheduleCoverage.ok ? `${schedule.length} monthly rows ready` : "Review depreciation coverage", ok: scheduleCoverage.ok, target: ".schedule-panel" },
    { label: "Submit", detail: blockers.ok && checklistComplete(checklist) ? "Ready for approval" : "Open items remain", ok: blockers.ok && checklistComplete(checklist), target: "#pre-submit-checklist" },
  ];
  const completeCount = steps.filter((step) => step.ok).length;
  return `<section class="review-progress-strip">
    <div class="review-progress-head">
      <div><span class="eyebrow">Reviewer Progress</span><strong>${completeCount}/${steps.length} ready</strong></div>
      ${badge(completeCount === steps.length ? "Ready to Submit" : "In Review", completeCount === steps.length ? "green" : "amber")}
    </div>
    <div class="review-progress-steps">
      ${steps.map((step, index) => `<button class="${step.ok ? "ok" : "open"}" data-guidance-target="${escapeAttr(step.target)}">
        <span>${step.ok ? icon("check") : index + 1}</span>
        <strong>${escapeHtml(step.label)}</strong>
        <small>${escapeHtml(step.detail)}</small>
      </button>`).join("")}
    </div>
  </section>`;
}

function extractionQaReviewMarkup() {
  const qa = state.lease.intakeQuality?.extraction_qa || {};
  if (!Object.keys(qa).length) return "";
  const items = qa.items || [];
  const missing = qa.missing_critical || [];
  const weak = qa.weak_source_support || [];
  const suspicious = qa.suspicious_items || [];
  const score = Number(qa.score || 0);
  const recovery = extractionRecoveryPlan(qa);
  return `<section class="panel extraction-qa-panel ${escapeAttr(qa.tone || "amber")}">
    <div class="extraction-qa-head">
      <div class="extraction-score ${escapeAttr(qa.tone || "amber")}">
        <span>Readiness Check</span>
        <strong>${score}%</strong>
      </div>
      <div>
        ${badge(qa.status || "Review extraction", qa.tone || "amber")}
        <h2>${escapeHtml(qa.summary || "Review asset package readiness before submitting this package.")}</h2>
    <p>${missing.length ? `${missing.length} critical field${missing.length === 1 ? "" : "s"} missing. ` : ""}${weak.length ? `${weak.length} critical field${weak.length === 1 ? "" : "s"} need stronger asset evidence. ` : ""}${suspicious.length ? `${suspicious.length} suspicious output${suspicious.length === 1 ? "" : "s"} flagged.` : "No suspicious extraction outputs flagged."}</p>
      </div>
    </div>
    ${extractionRecoveryPathMarkup(recovery)}
    <div class="extraction-qa-grid">
      ${items.map(extractionQaItemMarkup).join("")}
    </div>
    ${suspicious.length ? `<div class="extraction-qa-issues">
      <strong>Suspicious Outputs</strong>
      ${suspicious.map((item) => `<button type="button" class="extraction-issue" data-guidance-target=".terms-panel"><span>${icon("warning")}</span><div><b>${escapeHtml(item.label || "Review item")}</b><small>${escapeHtml(item.detail || "")}</small></div></button>`).join("")}
    </div>` : ""}
  </section>`;
}

function extractionRecoveryPlan(qa) {
  const missingItems = (qa.items || []).filter((item) => item.status === "Missing" && item.field_key);
  const weakItems = (qa.items || []).filter((item) => item.status === "Needs source" && item.field_key);
  const suspicious = qa.suspicious_items || [];
  const actions = [];
  if ((state.lease.intakeQuality?.text_length || 0) < 500 && !state.lease.intakeQuality?.sample) {
    actions.push({ label: "Upload searchable PDF", detail: "The extracted text is limited. Use OCR or upload a searchable PDF before relying on AI output.", action: "upload", tone: "amber" });
  }
  if (missingItems.length) {
    actions.push({ label: "Enter missing terms", detail: `${missingItems.length} critical field${missingItems.length === 1 ? "" : "s"} need manual entry.`, action: "manual", tone: "amber" });
  }
  if (weakItems.length) {
    actions.push({ label: "Resolve weak asset evidence", detail: `${weakItems.length} field${weakItems.length === 1 ? "" : "s"} need support accepted or a reviewer note.`, action: "source", tone: "amber" });
  }
  if (suspicious.length) {
    actions.push({ label: "Review suspicious outputs", detail: "Date, rent, or schedule logic needs a reviewer check before submission.", action: "suspicious", tone: "amber" });
  }
  if (!actions.length) {
    actions.push({ label: "Continue normal review", detail: "No recovery path is needed. Confirm fields and asset evidence before submission.", action: "continue", tone: "green" });
  }
  return {
    status: actions.some((item) => item.action !== "continue") ? "Recovery recommended" : "No recovery needed",
    missingItems,
    weakItems,
    suspicious,
    actions,
  };
}

function extractionRecoveryPathMarkup(plan) {
  const manualOn = state.extractionManualMode;
  const remaining = preSubmitChecklist().filter((item) => !item.ok);
  return `<section class="extraction-recovery-card ${manualOn ? "active" : ""}">
    <div class="mini-head"><strong>Recovery Path</strong>${badge(manualOn ? "Manual entry mode" : plan.status, manualOn ? "blue" : plan.actions.some((item) => item.action !== "continue") ? "amber" : "green")}</div>
    <div class="extraction-recovery-actions">
      ${plan.actions.map((item) => extractionRecoveryActionMarkup(item, plan)).join("")}
    </div>
    ${manualOn ? `<div class="manual-entry-guide">
      <strong>Manual entry mode is on.</strong>
      <span>Edit the highlighted fields, add reviewer comments where loan evidence is weak, then use the checklist below to confirm what remains.</span>
    </div>` : ""}
    <div class="extraction-recovery-checklist">
      <strong>Remaining before submit</strong>
      ${remaining.length ? remaining.slice(0, 4).map((item) => `<button type="button" data-guidance-target="${escapeAttr(guidanceTargetForChecklistItem(item))}"><span>${icon(item.blocking ? "shield" : "warning")}</span><div><b>${escapeHtml(item.label)}</b><small>${escapeHtml(item.detail || "")}</small></div></button>`).join("") : `<div class="empty-inline">No recovery items remain before submission.</div>`}
    </div>
  </section>`;
}

function extractionRecoveryActionMarkup(item, plan) {
  if (item.action === "upload") {
    return `<button class="extraction-recovery-action ${escapeAttr(item.tone)}" data-view="upload"><strong>${escapeHtml(item.label)}</strong><small>${escapeHtml(item.detail)}</small></button>`;
  }
  if (item.action === "manual") {
    const first = plan.missingItems[0]?.field_key || "tenant";
    return `<button class="extraction-recovery-action ${escapeAttr(item.tone)}" data-action="toggleManualEntryMode" data-attention-field="${escapeAttr(first)}"><strong>${escapeHtml(item.label)}</strong><small>${escapeHtml(item.detail)}</small></button>`;
  }
  if (item.action === "source") {
    const first = plan.weakItems[0]?.field_key || "tenant";
    return `<button class="extraction-recovery-action ${escapeAttr(item.tone)}" data-attention-field="${escapeAttr(first)}"><strong>${escapeHtml(item.label)}</strong><small>${escapeHtml(item.detail)}</small></button>`;
  }
  return `<button class="extraction-recovery-action ${escapeAttr(item.tone)}" data-guidance-target=".terms-panel"><strong>${escapeHtml(item.label)}</strong><small>${escapeHtml(item.detail)}</small></button>`;
}

function extractionQaItemMarkup(item) {
  const key = item.field_key || "";
  const evidenceIndex = evidenceIndexForLeaseField(key);
  const canReview = canEditLease() && item.has_value;
  return `<article class="extraction-qa-item ${escapeAttr(item.tone || "amber")}">
    <div>
      <strong>${escapeHtml(item.label || key)}</strong>
      ${badge(item.status || "Review", item.tone || "amber")}
      <small>${escapeHtml(item.detail || "")}</small>
    </div>
    <div class="extraction-qa-actions">
      <button class="ghost small" data-attention-field="${escapeAttr(key)}">Open Field</button>
      ${canReview ? `<button class="ghost small" data-qa-accept="${escapeAttr(key)}" data-qa-evidence-index="${evidenceIndex}">Accept Source</button>` : ""}
      ${canReview ? `<button class="ghost small" data-qa-support="${escapeAttr(key)}" data-qa-evidence-index="${evidenceIndex}">Needs Support</button>` : ""}
    </div>
  </article>`;
}

function controlPanelMarkup(mode) {
  const reviewerAssigned = state.user === state.lease.reviewer;
  const approverAssigned = state.user === state.lease.approver;
  const messages = mode === "approval"
    ? approvalControlMessages()
    : mode === "amendment"
      ? amendmentControlMessages()
    : controlRestrictions();
  return `<section class="control-panel">
    <div>
      <strong>Control Assignment</strong>
      <span>Uploader: ${state.lease.uploadedBy || "Not assigned"}</span>
      <span>Reviewer: ${state.lease.reviewer} ${reviewerAssigned ? "(you)" : ""}</span>
      <span>Approver: ${state.lease.approver} ${approverAssigned ? "(you)" : ""}</span>
    </div>
    <div>
      ${badge(isLeaseLocked() ? "Locked" : state.lease.status || "Draft", isLeaseLocked() ? "green" : "amber")}
      ${messages.length ? `<p>${messages[0]}</p>` : `<p>${mode === "approval" ? "You are the assigned approver for this version." : mode === "amendment" ? "You can create the next amendment version for this lease." : "You are the assigned reviewer for this version."}</p>`}
    </div>
  </section>`;
}

function workflowGuideMarkup(flow, context = {}) {
  const model = workflowGuideModel(flow, context);
  if (!model.steps.length) return "";
  const next = model.steps.find((step) => step.status !== "done") || model.steps[model.steps.length - 1];
  const firstOpenIndex = model.steps.findIndex((step) => step.status !== "done");
  const allDone = firstOpenIndex === -1;
  return `<section class="workflow-guide ${escapeAttr(flow)}">
    <div class="workflow-guide-head">
      <div>
        <span class="eyebrow">${escapeHtml(model.label)}</span>
        <strong>${escapeHtml(model.title)}</strong>
        <small>${escapeHtml(next?.nextText || model.detail)}</small>
      </div>
      ${!allDone && next?.target ? `<button class="ghost small" data-guidance-target="${escapeAttr(next.target)}">Go to Next</button>` : ""}
    </div>
    <div class="workflow-guide-steps">
      ${model.steps.map((step, index) => {
        const status = step.status === "done" ? "done" : index === firstOpenIndex ? "current" : "pending";
        return `<button type="button" class="${escapeAttr(status)}" ${step.fieldKey ? `data-attention-field="${escapeAttr(step.fieldKey)}"` : `data-guidance-target="${escapeAttr(step.target || ".content")}"`}>
        <span>${step.status === "done" ? icon("check") : index + 1}</span>
        <strong>${escapeHtml(step.label)}</strong>
        <small>${escapeHtml(step.detail)}</small>
      </button>`;
      }).join("")}
    </div>
  </section>`;
}

function pageActionHeaderMarkup(flow, context = {}) {
  const model = workflowGuideModel(flow, context);
  const action = nextBestActionModel(flow, context);
  const steps = model.steps || [];
  const firstOpenIndex = steps.findIndex((step) => step.status !== "done");
  const current = firstOpenIndex === -1 ? steps[steps.length - 1] : steps[firstOpenIndex];
  const complete = steps.filter((step) => step.status === "done").length;
  const meta = action?.meta?.length ? action.meta : [];
  if (!steps.length && !action) return "";
  return `<section class="page-action-header ${escapeAttr(flow)} ${escapeAttr(action?.tone || "blue")}">
    <div class="page-action-main">
      <span class="next-best-icon">${icon(action?.icon || "bell")}</span>
      <div>
        <small>${escapeHtml(model.label || "Next Step")}</small>
        <strong>${escapeHtml(action?.title || current?.label || model.title || "Next step")}</strong>
        <p>${escapeHtml(action?.detail || current?.detail || model.detail || "")}</p>
        ${meta.length ? `<div class="next-best-meta">${meta.map((item) => `<span>${escapeHtml(item)}</span>`).join("")}</div>` : ""}
      </div>
    </div>
    <div class="page-action-side">
      <div class="page-action-buttons">
        ${action ? nextBestActionButton(action.primary, true) : current?.target ? `<button class="primary small" data-guidance-target="${escapeAttr(current.target)}">${icon("review")}Go to Next</button>` : ""}
        ${action?.secondary?.slice(0, 1).map((item) => nextBestActionButton(item, false)).join("") || ""}
      </div>
      ${steps.length ? `<details class="page-action-details">
        <summary>${complete}/${steps.length} workflow steps complete</summary>
        <div class="page-action-steps">
          ${steps.map((step, index) => {
            const status = step.status === "done" ? "done" : index === firstOpenIndex ? "current" : "pending";
            return `<button type="button" class="${escapeAttr(status)}" ${step.fieldKey ? `data-attention-field="${escapeAttr(step.fieldKey)}"` : `data-guidance-target="${escapeAttr(step.target || ".content")}"`}>
              <span>${step.status === "done" ? icon("check") : index + 1}</span>
              <strong>${escapeHtml(step.label)}</strong>
              <small>${escapeHtml(step.detail)}</small>
            </button>`;
          }).join("")}
        </div>
      </details>` : ""}
    </div>
  </section>`;
}

function collapsibleSectionMarkup(title, detail, content, options = {}) {
  return `<details class="collapsible-section supporting-detail ${escapeAttr(options.className || "")}" ${options.open ? "open" : ""}>
    <summary>
      <span><strong>${escapeHtml(title)}</strong><small>${escapeHtml(detail || "")}</small></span>
      ${options.badge || ""}
    </summary>
    <div class="collapsible-section-body">${content}</div>
  </details>`;
}

function supportingDetailsMarkup(sections, options = {}) {
  return `<section class="supporting-details ${escapeAttr(options.className || "")}">
    ${sections.map((section) => collapsibleSectionMarkup(section.title, section.detail, section.content, section)).join("")}
  </section>`;
}

function contextDrawerMarkup({ eyebrow = "Detail", title, body, closeAction, className = "", ariaLabel = "" }) {
  return `<aside class="evidence-drawer context-drawer ${escapeAttr(className)}" role="dialog" aria-label="${escapeAttr(ariaLabel || title || eyebrow)}">
    <div class="evidence-drawer-head context-drawer-head">
      <div><span class="eyebrow">${escapeHtml(eyebrow)}</span><strong>${escapeHtml(title || "Detail")}</strong></div>
      <button class="icon-button" data-action="${escapeAttr(closeAction)}" title="Close detail" aria-label="Close detail">${icon("close")}</button>
    </div>
    ${body}
  </aside>`;
}

function workflowGuideModel(flow, context = {}) {
  if (flow === "upload") {
    return {
      label: "Reviewer Guide",
      title: "Upload to review",
      detail: "Start with property and document, then let extraction open the review workspace.",
      steps: [
        workflowStep("Property", Boolean(state.upload.property || state.lease.property), "Choose property", ".upload-grid"),
        workflowStep("Document", state.upload.hasFile, "Upload PDF or use sample", ".drop-zone"),
        workflowStep("Extract", Boolean(state.backendLeaseId), "Generate draft package", ".upload-footer"),
        workflowStep("Review", state.view === "workspace" || Boolean(state.backendLeaseId), "Confirm terms and evidence", ".terms-panel"),
      ],
    };
  }
  if (flow === "workspace") {
    const checklist = context.checklist || preSubmitChecklist();
    const blockers = context.blockers || [];
    const reviewed = Object.values(effectiveFieldReviews()).filter((review) => ["Reviewed", "User Edited"].includes(review.status)).length;
    const reviewComplete = reviewed >= requiredReviewKeys.length && !blockers.length;
    const evidenceOk = checklist.find((item) => item.key === "source_evidence_attached")?.ok && checklist.find((item) => item.key === "weak_evidence_addressed")?.ok;
    const scheduleOk = checklist.find((item) => item.key === "rent_schedule_coverage_reviewed")?.ok || checklist.find((item) => item.key === "slr_schedule_reviewed")?.ok;
    return {
      label: "Reviewer Guide",
      title: "Review to submit",
      detail: "Work left to right: terms, evidence, schedule, submit.",
      steps: [
        workflowStep("Review Fields", reviewComplete, `${Math.min(reviewed, requiredReviewKeys.length)}/${requiredReviewKeys.length} required reviewed`, ".terms-panel"),
    workflowStep("Support", Boolean(evidenceOk), evidenceOk ? "Loan evidence addressed" : "Accept or add support", ".evidence-workbench-shell"),
        workflowStep("Schedule", Boolean(scheduleOk), scheduleOk ? "Schedule reviewed" : "Confirm schedule coverage", ".schedule-panel"),
        workflowStep("Submit", false, canSubmitForApproval() ? "Ready to send" : "Resolve open controls", "#pre-submit-checklist"),
      ],
    };
  }
  if (flow === "approval") {
    const packet = context.packet || approvalPacketModel();
    return {
      label: "Approver Guide",
      title: "Packet to decision",
      detail: "Review exceptions first, then approve or send back with one clear request.",
      steps: [
        workflowStep("Open Packet", true, "Packet loaded", ".approval-packet-hero"),
        workflowStep("Exceptions", !packet.openCount, packet.openCount ? `${packet.openCount} item${packet.openCount === 1 ? "" : "s"} to inspect` : "No open exceptions", ".approval-evidence-card"),
        workflowStep("Schedule", Boolean(packet.schedule.length), `${packet.schedule.length} months`, ".approval-schedule-panel"),
        workflowStep("Decision", false, canApproveLease() && !packet.blockers.length ? "Approve or send back" : "Decision blocked", ".approval-decision-card"),
      ],
    };
  }
  if (flow === "cam") {
    const model = context.model || camAllocationModel(state.camProperty || "");
    return {
      label: "Covenant Guide",
      title: "Covenant testing to lender package",
      detail: "Confirm loan scope, covenant inputs, testing, exceptions, lender support, approval, then export.",
      steps: [
        workflowStep("Loan Scope", Boolean(model.totalRsf), model.totalRsf ? `${model.rows.length} loans scoped` : "Set property basis", ".cam-toolbar"),
        workflowStep("Inputs", model.camPool > 0, model.camPool ? `${money(model.camPool)} testing base` : "Map inputs", ".cam-category-panel"),
        workflowStep("Testing", !model.exceptions.length && Boolean(model.rows.length), model.exceptions.length ? `${model.exceptions.length} issue${model.exceptions.length === 1 ? "" : "s"}` : `${model.rows.length} loans`, ".cam-allocation-panel"),
        workflowStep("Export", false, Boolean(model.rows.length) && !model.exceptions.length ? "Covenant package ready" : "Resolve exceptions first", ".cam-invoice-panel"),
      ],
    };
  }
  if (flow === "admin") {
    const readiness = state.demoReadiness || {};
    const qa = readiness.qa_console || {};
    return {
      label: "Admin Guide",
      title: "Prepare customer walkthrough",
      detail: "Reset data, confirm QA, then launch the guided path.",
      steps: [
        workflowStep("Reset Data", Boolean(readiness.last_reset_at), readiness.last_reset_at ? "Workspace reset" : "Reset before demo", ".customer-demo-manager"),
        workflowStep("Check QA", Number(qa.score || 0) >= 90, `${Number(qa.score || 0)}% QA score`, ".demo-qa-console"),
        workflowStep("Launch", false, readiness.ready ? "Ready to launch" : "Review readiness", ".demo-primary-path"),
        workflowStep("Export", false, "Script and leave-behind", ".demo-manager-actions"),
      ],
    };
  }
  return { label: "Workflow Guide", title: "Next steps", detail: "", steps: [] };
}

function workflowStep(label, done, detail, target = "", fieldKey = "") {
  return {
    label,
    detail,
    target,
    fieldKey,
    status: done ? "done" : "current",
    nextText: done ? `${label} complete.` : detail,
  };
}

function approvalControlMessages() {
  const messages = [];
  if (isLeaseLocked()) messages.push(`Version ${versionLabel()} has already been approved and locked.`);
  if (state.lease.status !== "Pending Approval") messages.push("This debt package is not currently pending approval.");
  if (currentUserRole() !== "Approver") messages.push("Only users with the Approver role can approve loan versions.");
  if (state.user !== state.lease.approver) messages.push(`This approval is assigned to ${state.lease.approver}.`);
  if (state.user === state.lease.reviewer || state.user === state.lease.uploadedBy) messages.push("The uploader/reviewer cannot approve their own loan version.");
  return messages;
}

function amendmentControlMessages() {
  const messages = [];
  if (currentUserRole() !== "Reviewer") messages.push("Only a reviewer can create an amendment package.");
  if (state.user !== state.lease.reviewer) messages.push(`Amendments for this lease are assigned to ${state.lease.reviewer}.`);
  if (isLeaseLocked() && !messages.length) messages.push(`Approved Version ${versionLabel()} is locked. Uploading an amendment will create the next editable version.`);
  return messages;
}

function versionBannerMarkup() {
  const analysis = latestAmendmentAnalysis();
  const current = versionLabel();
  if (!analysis && current === "1.0") return "";
  return `<section class="version-banner">
    <div>
      <strong>Version ${current} Draft${analysis ? " - Amendment" : ""}</strong>
      <span>${analysis ? `Based on prior approved Version ${Math.max(1, Number(state.lease.version || 1) - 1).toFixed(1)}` : "Original debt review package"}</span>
    </div>
    ${badge(state.lease.status || "Draft", state.lease.status === "Approved & Locked" ? "green" : "amber")}
  </section>`;
}

function amendmentImpactSummaryMarkup() {
  const analysis = latestAmendmentAnalysis();
  if (!analysis) return "";
  const impacted = amendmentImpactedFieldKeys(analysis).map((key) => reviewFieldLabels[key]).filter(Boolean);
  const reviewerAction = state.amendment.userAction || analysis.reviewer_action || "";
  const overrideReason = state.amendment.overrideReason || analysis.override_reason || "";
  return `<section class="panel amendment-impact-panel">
    <div class="panel-head">
      <div><h2>Amendment Impact Summary</h2><p>Detected amendment impact carried into this version review.</p></div>
      ${badge(reviewerAction || "Reviewer action pending", reviewerAction ? "green" : "amber")}
    </div>
    ${amendmentAnalysisMarkup(analysis)}
    <div class="impact-footer">
      <strong>Fields reset for review:</strong>
      <span>${impacted.length ? impacted.join(", ") : "No mapped fields identified"}</span>
      ${overrideReason ? `<span>Override reason: ${escapeHtml(overrideReason)}</span>` : ""}
    </div>
  </section>`;
}

function scheduleView() {
  const blockers = blockingLeaseErrors(state.lease);
  const schedule = scheduleFor(state.lease);
  const isLoan = state.lease.loanTerms?.product_domain === "loanline";
  return `
    ${topbar(isLoan ? "Debt Amortization" : "Straight-Line Rent Schedule", `${state.lease.id} | ${state.lease.tenant}`, `${guideButton("reviewer")}<button class="ghost small" data-action="downloadSchedule">${icon("export")}Export Excel</button>`)}
    ${blockers.length ? `<div class="warning blocking">${blockers.map((item) => `<span>${item}</span>`).join("")}</div>` : ""}
    <article class="panel schedule-full-page">
      <div class="panel-head">
        <div><h2>${isLoan ? "Full Debt Amortization Schedule" : "Full SLR Schedule"}</h2><p>${schedule.length} months with sticky headers and month filtering.</p></div>
        <label class="field compact-filter"><span>Filter Month</span><input data-month-filter value="${state.monthFilter}" placeholder="Jan 2025" /></label>
      </div>
      ${scheduleTableContent(schedule, true)}
    </article>
    <div class="workspace-actions"><button class="primary" data-action="submitApproval" ${canSubmitForApproval() ? "" : "disabled"}>Submit Version ${versionLabel()} for Approval</button></div>`;
}

function approvalView() {
  const samePerson = state.user === state.lease.reviewer || state.user === state.lease.uploadedBy;
  const packet = approvalPacketModel();
  const steps = approvalWorkflowSteps(packet);
  const activeStep = steps.some((step) => step.key === state.approvalStep) ? state.approvalStep : "packet";
  return `
    ${workflowHeaderMarkup({ title: "Debt Review Package", subtitle: `${state.lease.id} | ${state.lease.tenant}`, actions: guideButton("approver") })}
    ${approvalReadinessStripMarkup(packet)}
    ${workflowStepButtonsMarkup({ steps, activeStep, actionAttr: "data-approval-step", className: "approval-stepper" })}
    ${samePerson ? `<div class="warning blocking"><span>Control rule: the reviewer/uploader cannot approve the same loan package.</span></div>` : ""}
    <section class="approval-workflow-shell">${approvalStepContent(activeStep, packet)}</section>
    ${supportingDetailsMarkup([
      { title: "Approval Controls", detail: "Role separation and packet status.", content: controlPanelMarkup("approval"), className: "control-disclosure" },
      { title: "Audit Detail", detail: "Support matrix, modification packet, reviewer work, and schedule detail.", content: `${evidenceTraceabilityMatrixMarkup("approval")}${approverAmendmentPacketMarkup()}${approvalReviewerWorkCard(packet)}<article class="panel approval-schedule-panel"><div class="panel-head"><div><h2>Debt Schedule Summary</h2><p>Approver view of the submitted debt amortization schedule.</p></div></div>${scheduleTableContent(scheduleFor(state.lease), true)}</article>`, className: "audit-detail-disclosure" },
    ], { className: "approval-supporting-details" })}
    ${state.approvalDrawer ? approvalContextDrawerMarkup(packet) : ""}`;
}

function approvalWorkflowSteps(packet) {
  return [
    { key: "packet", label: "Packet", detail: `${packet.openCount} open item${packet.openCount === 1 ? "" : "s"}`, ok: packet.readiness !== "blocking" },
    { key: "support", label: "Support", detail: `${packet.evidenceRows.length} review row${packet.evidenceRows.length === 1 ? "" : "s"}`, ok: packet.evidenceRows.length === 0 },
    { key: "decision", label: "Decision", detail: packet.readiness === "ready" ? "Ready to approve" : "Review first", ok: packet.readiness === "ready" },
    { key: "audit", label: "Audit", detail: "Review trail", ok: auditRows().length > 0 },
  ];
}

function approvalReadinessStripMarkup(packet) {
  return readinessStripMarkup([
    { label: "Open Items", value: String(packet.openCount), detail: `${packet.blockingCount} blocking`, tone: packet.blockingCount ? "amber" : packet.openCount ? "blue" : "green", iconName: "warning" },
    { label: "Evidence", value: String(packet.evidenceRows.length), detail: "approver review rows", tone: packet.evidenceRows.length ? "amber" : "green", iconName: "shield" },
    { label: "Schedule", value: String(packet.schedule.length), detail: "schedule months", tone: packet.schedule.length ? "green" : "amber", iconName: "report" },
    { label: "Decision", value: packet.readiness === "ready" ? "Ready" : "Review", detail: "approval status", tone: packet.readiness === "ready" ? "green" : "amber", iconName: "approval" },
  ], { className: "approval-readiness-strip" });
}

function approvalStepContent(step, packet) {
  if (step === "support") return approvalSupportStep(packet);
  if (step === "decision") return approvalDecisionStep(packet);
  if (step === "audit") return approvalAuditStep(packet);
  return approvalPacketStep(packet);
}

function approvalStepAction(label, step, primary = false) {
  return `<button class="${primary ? "primary" : "ghost"} small" data-approval-step="${escapeAttr(step)}">${primary ? icon("check") : ""}${escapeHtml(label)}</button>`;
}

function approvalPacketStep(packet) {
  return `<section class="approval-packet-step">
    ${approvalPacketHero(packet)}
    <section class="approval-packet-layout focused">
      ${approvalSnapshotCard(packet)}
      ${approvalReadinessNarrativeMarkup(packet)}
    </section>
    <div class="report-step-actions">
      ${approvalStepAction("Review Support", "support", true)}
      ${approvalStepAction("Skip to Decision", "decision")}
    </div>
  </section>`;
}

function approvalSupportStep(packet) {
  return `<section class="approval-support-step">
    ${approvalEvidenceReviewCard(packet)}
    ${state.lease.versionComparison?.available ? approverAmendmentPacketMarkup() : ""}
    <div class="report-step-actions">
      ${approvalStepAction("Back", "packet")}
      ${approvalStepAction("Make Decision", "decision", true)}
    </div>
  </section>`;
}

function approvalDecisionStep(packet) {
  return `<section class="approval-decision-step">
    ${approvalDecisionCard(packet)}
    ${collapsibleSectionMarkup("Packet Summary", "Submitted loan terms, covenant status, schedule total, and reviewer.", approvalSnapshotCard(packet), { badge: badge("Summary", "blue") })}
    <div class="report-step-actions">
      ${approvalStepAction("Back", "support")}
      ${approvalStepAction("Audit Detail", "audit")}
    </div>
  </section>`;
}

function approvalAuditStep(packet) {
  return `<section class="approval-audit-step">
    <article class="panel workflow-panel">
      <div class="panel-head"><div><span class="eyebrow">Audit</span><h2>Review approval support trail</h2><p>Inspect traceability, reviewer work, amendment packet, schedule detail, and audit events before or after decision.</p></div>${badge(`${auditRows().length} events`, auditRows().length ? "blue" : "amber")}</div>
      ${auditTimelineMarkup(6)}
    </article>
    ${evidenceTraceabilityMatrixMarkup("approval")}
    ${approvalReviewerWorkCard(packet)}
    <div class="report-step-actions">
      ${approvalStepAction("Back", "decision")}
    </div>
  </section>`;
}

function approvalPacketModel() {
  const exceptions = approverExceptions();
  const fieldIssues = exceptions.fields;
  const checklistWarnings = exceptions.warnings;
  const amendmentFields = exceptions.amendmentFields;
  const blockers = exceptions.blockers || [];
  const evidenceRows = approvalEvidenceRows(fieldIssues);
  const schedule = scheduleFor(state.lease);
  const cam = normalizeCamTerms(state.lease.camTerms || {});
  const openCount = fieldIssues.length + checklistWarnings.length + amendmentFields.length + blockers.length;
  const blockingCount = blockers.length + checklistWarnings.filter((item) => item.blocking).length + amendmentFields.filter((item) => item.disposition === "Needs Support" || item.disposition === "Unreviewed").length;
  const controlMessages = approvalControlMessages();
  const readiness = controlMessages.length || blockingCount ? "blocking" : openCount ? "attention" : "ready";
  const snapshotChecklist = state.lease.reviewSnapshot?.checklist || [];
  const reviewerChecklist = snapshotChecklist.length ? snapshotChecklist : state.submittedChecklist.length ? state.submittedChecklist : preSubmitChecklist();
  return { exceptions, fieldIssues, checklistWarnings, amendmentFields, blockers, evidenceRows, schedule, cam, openCount, blockingCount, readiness, reviewerChecklist, controlMessages };
}

function approvalPacketHero(packet) {
  const tone = packet.readiness === "ready" ? "green" : packet.readiness === "attention" ? "amber" : "orange";
  const title = packet.controlMessages.length ? "Approval unavailable" : packet.readiness === "ready" ? "Approve-ready" : packet.readiness === "attention" ? "Needs approver attention" : "Blocking issue";
  const subtitle = packet.controlMessages.length ? packet.controlMessages[0] : packet.readiness === "ready"
    ? "Reviewer support is complete and no open approver exceptions are flagged."
    : packet.readiness === "attention"
      ? "Review highlighted items below. Approval is still available if these are supportable."
      : "Resolve blocking validation or send back to the reviewer before approval.";
  return `<section class="panel approval-packet-hero ${packet.readiness}">
    <div>
      <span>Version ${versionLabel()} Debt Review Package</span>
      <h2>${title}</h2>
      <p>${subtitle}</p>
    </div>
    <div class="approval-packet-stats">
      ${comparisonStat("Open Items", packet.openCount)}
      ${comparisonStat("Blocking", packet.blockingCount)}
      ${comparisonStat("Evidence Rows", packet.evidenceRows.length)}
      ${comparisonStat("Schedule Months", packet.schedule.length)}
    </div>
  </section>`;
}

function approvalReadinessNarrative(packet) {
  const evidence = evidenceSummary(currentEvidenceList());
  const checklistTotal = packet.reviewerChecklist.length;
  const checklistComplete = packet.reviewerChecklist.filter((item) => item.ok).length;
  const blockerText = packet.controlMessages[0] || packet.blockers[0] || packet.checklistWarnings.find((item) => item.blocking)?.detail || "";
  const hasOpenAmendmentControls = packet.amendmentFields.length > 0;
  const hasOpenFieldSupport = packet.fieldIssues.some((item) => item.needsSupport && !item.hasNote);
  const ready = packet.readiness === "ready";
  const attention = !ready && !packet.blockingCount && !packet.controlMessages.length;
  const title = ready ? `Approve Version ${versionLabel()}` : attention ? "Review highlighted support before approving" : "Send back or resolve blockers";
  const summary = ready
    ? "The reviewer completed the control work, loan evidence is available, and the debt schedule is ready for approver sign-off."
    : attention
      ? "The packet can still be approved, but the highlighted support items should be reviewed first so the decision is easy to defend."
      : blockerText || "One or more control items prevents approval until the reviewer updates the packet.";
  const recommendation = ready
    ? "Recommended action: approve and lock this version."
    : attention
      ? "Recommended action: review the flagged items, then approve or send back with one request."
      : "Recommended action: send back with a focused request.";
  const evidenceTone = evidence.exceptions || hasOpenFieldSupport ? "amber" : "green";
  const checklistTone = checklistTotal && checklistComplete === checklistTotal ? "green" : "amber";
  const scheduleTone = packet.blockers.length ? "orange" : packet.schedule.length ? "green" : "amber";
  const amendmentTone = hasOpenAmendmentControls ? "amber" : "green";
  return {
    tone: ready ? "ready" : attention ? "attention" : "blocking",
    title,
    summary,
    recommendation,
    items: [
      {
        label: "Loan evidence",
        value: `${evidence.reviewed}/${evidence.total} reviewed`,
        detail: evidence.exceptions ? `${evidence.exceptions} support item${evidence.exceptions === 1 ? "" : "s"} still open.` : "No unresolved support items.",
        tone: evidenceTone,
      },
      {
        label: "Reviewer controls",
        value: `${checklistComplete}/${checklistTotal} complete`,
        detail: checklistComplete === checklistTotal ? "Reviewer checklist is complete." : "Review checklist has open attention items.",
        tone: checklistTone,
      },
      {
        label: "Debt schedule",
        value: `${packet.schedule.length} months`,
        detail: packet.blockers.length ? packet.blockers[0] : "Debt schedule coverage is available for approval review.",
        tone: scheduleTone,
      },
      {
        label: "Open exceptions",
        value: String(packet.openCount),
        detail: hasOpenAmendmentControls ? `${packet.amendmentFields.length} modification control item${packet.amendmentFields.length === 1 ? "" : "s"} need review.` : "No modification controls blocking the packet.",
        tone: amendmentTone,
      },
    ],
  };
}

function approvalReadinessNarrativeMarkup(packet) {
  const narrative = approvalReadinessNarrative(packet);
  return `<section class="panel approval-readiness-narrative ${narrative.tone}">
    <div class="approval-readiness-copy">
      <span>Approval Summary</span>
      <h2>${escapeHtml(narrative.title)}</h2>
      <p>${escapeHtml(narrative.summary)}</p>
      <strong>${escapeHtml(narrative.recommendation)}</strong>
    </div>
    <div class="approval-readiness-grid">
      ${narrative.items.map((item) => `<div class="approval-readiness-item ${item.tone}">
        <small>${escapeHtml(item.label)}</small>
        <strong>${escapeHtml(item.value)}</strong>
        <span>${escapeHtml(item.detail)}</span>
      </div>`).join("")}
    </div>
  </section>`;
}

function approvalDecisionCard(packet) {
  const sendBackMode = state.approvalDecisionMode === "sendBack";
  const templates = approvalSendBackTemplates(packet);
  const approveReason = approvalDisabledReason(packet);
  return `<article class="panel approval-decision-card">
    <div class="panel-head"><div><h2>Decision</h2><p>Approve the packet, or send it back with one clear request. No duplicate certification required.</p></div>${badge(packet.readiness === "ready" ? "Ready" : "Review", packet.readiness === "ready" ? "green" : "amber")}</div>
    ${sendBackMode ? `<div class="sendback-template-list">
      ${templates.map((template) => `<button class="ghost small" data-sendback-template="${escapeAttr(template)}">${escapeHtml(template)}</button>`).join("")}
    </div>
    <label class="field"><span>Send Back Reason</span><textarea data-send-back-reason placeholder="What should the reviewer fix?">${escapeHtml(state.sendBackReason || templates[0] || "")}</textarea></label>` : `<label class="field"><span>Approval Comment</span><textarea data-approval-comment placeholder="Optional approver comment">${escapeHtml(state.approvalNotes || "")}</textarea></label>`}
    <div class="approval-actions stacked">
      ${sendBackMode ? `<button class="ghost" data-action="cancelSendBack">Cancel</button><button class="danger" data-action="sendBack" ${canSendBackLease() ? "" : "disabled"}>Send Back to Reviewer</button>` : `<button class="ghost" data-action="prepareSendBack" ${canSendBackLease() ? "" : "disabled"}>Send Back</button>`}
      <button class="success" data-action="approve" ${canApproveLease() && !packet.blockers.length ? "" : "disabled"}>Approve & Lock Version ${versionLabel()}</button>
    </div>
    ${approveReason ? `<small class="action-reason">${escapeHtml(approveReason)}</small>` : ""}
  </article>`;
}

function approvalSnapshotCard(packet) {
  const camSummary = `${packet.cam.cam_eligible || "Needs Review"} | ${packet.cam.allocation_basis || "Covenant testing"}`;
  const totalCash = packet.schedule.reduce((sum, row) => sum + row.cash, 0);
  return `<article class="panel approval-snapshot-card">
    <div class="panel-head"><div><h2>Packet Summary</h2><p>What the reviewer submitted for approval.</p></div></div>
    <dl class="record-list compact-record-list">
      ${record("Borrower", escapeHtml(state.lease.tenant))}
      ${record("Property / Lender", `${escapeHtml(state.lease.property)} | ${escapeHtml(state.lease.suite || "Not captured")}`)}
      ${record("Loan Term", `${escapeHtml(state.lease.leaseCommencement)} to ${escapeHtml(state.lease.expiration)}`)}
      ${record("Debt Balance", escapeHtml(String(state.lease.rsf || "Not captured")))}
      ${record("Covenant Status", escapeHtml(camSummary))}
      ${record("Debt Service Total", money(totalCash))}
      ${record("Reviewer", escapeHtml(state.lease.reviewer))}
    </dl>
  </article>`;
}

function approvalEvidenceReviewCard(packet) {
  const exceptionCount = evidenceSummary(currentEvidenceList()).exceptions;
  return `<article class="panel approval-evidence-card">
    <div class="panel-head"><div><h2>Loan Evidence Review</h2><p>Only fields that were edited, weakly supported, commented, or still need support appear here.</p></div>${badge(exceptionCount ? `${exceptionCount} support item${exceptionCount === 1 ? "" : "s"}` : packet.evidenceRows.length ? `${packet.evidenceRows.length} rows` : "Clear", exceptionCount || packet.evidenceRows.length ? "amber" : "green")}</div>
    ${packet.evidenceRows.length ? table(["Field", "Submitted Value", "Loan Evidence", "Reviewer Note", "Action"], packet.evidenceRows.map(approvalEvidenceRow)) : `<div class="empty-inline">No flagged fields. Reviewer support is clean for approver review.</div>`}
  </article>`;
}

function approvalReviewerWorkCard(packet) {
  const completed = packet.reviewerChecklist.filter((item) => item.ok).length;
  return `<article class="panel approval-reviewer-work">
    <div class="panel-head"><div><h2>Reviewer Work Completed</h2><p>Read-only record of reviewer controls already completed. This is support, not a second certification.</p></div>${badge(`${completed}/${packet.reviewerChecklist.length} complete`, completed === packet.reviewerChecklist.length ? "green" : "amber")}</div>
    <div class="approval-reviewer-chip-list">
      ${packet.reviewerChecklist.map((item) => `<span class="reviewer-work-chip ${item.ok ? "ok" : "warn"}">${icon(item.ok ? "review" : "shield")}<strong>${escapeHtml(item.label)}</strong><small>${escapeHtml(item.detail || (item.ok ? "Complete" : "Needs attention"))}</small></span>`).join("")}
    </div>
  </article>`;
}

function approvalEvidenceRows(fields) {
  return fields.map((item) => ({
    ...item,
    value: approvalFieldValue(item.key),
    source: item.evidence?.source_clause || "No source clause captured.",
    page: item.evidence?.source_page || "",
    confidence: evidenceReviewState(item.evidence || {}).needsSupport ? "Needs Support" : evidenceConfidenceLabel(item.evidence || {}),
  }));
}

function approvalEvidenceRow(row) {
  return [
    `<strong>${escapeHtml(row.label)}</strong>${row.edited ? `<span>User edited</span>` : ""}`,
    escapeHtml(row.value || "Not captured"),
    `<strong>${escapeHtml(row.confidence)}</strong><span>${escapeHtml(row.source)}${row.page ? ` Page ${escapeHtml(row.page)}` : ""}</span>`,
    evidenceReviewState(row.evidence || {}).comment || row.review.comment ? escapeHtml(evidenceReviewState(row.evidence || {}).comment || row.review.comment) : "None",
    `<button class="ghost small" data-approver-field="${row.key}">View Evidence</button>`,
  ];
}

function approvalContextDrawerMarkup(packet) {
  const drawer = state.approvalDrawer || {};
  const rows = evidenceTraceabilityRows();
  const row = rows.find((item) => item.key === drawer.key) || {};
  const recordItem = (label, value) => `<div><dt>${escapeHtml(label)}</dt><dd>${value || "None"}</dd></div>`;
  const body = `<dl class="drawer-record">
    ${recordItem("Submitted Value", escapeHtml(row.value || approvalFieldValue(drawer.key) || "Not captured"))}
    ${recordItem("Source Status", row.sourceStatus ? badge(row.sourceStatus, row.decision === "Needs Support" ? "amber" : row.sourceStatus === "Supported" ? "green" : "blue") : "Not reviewed")}
    ${recordItem("Reviewer Decision", escapeHtml(row.decision || "Open"))}
    ${recordItem("Reviewer Note", escapeHtml(row.note || "No reviewer note"))}
    ${recordItem("Source", escapeHtml(`${row.source || "No source clause captured."}${row.page ? ` Page ${row.page}` : ""}`))}
  </dl>
  <div class="action-row approval-drawer-actions">
    <button class="ghost small" data-action="openApprovalEvidenceWorkspace" data-approval-evidence-key="${escapeAttr(drawer.key || "")}">${icon("lease")}Open in Workspace</button>
  </div>`;
  return contextDrawerMarkup({
    eyebrow: "Approval Support",
    title: row.label || "Loan Evidence",
    body,
    closeAction: "closeApprovalDrawer",
    className: "approval-context-drawer",
    ariaLabel: row.label || "Approval support",
  });
}

function approvalFieldValue(key) {
  const map = {
    tenant: state.lease.tenant,
    property: state.lease.property,
    suite: state.lease.suite,
    type: state.lease.type,
    rsf: state.lease.rsf,
    leaseCommencement: state.lease.leaseCommencement,
    rentCommencement: state.lease.rentCommencement,
    expiration: state.lease.expiration,
    rentEscalation: state.lease.rentEscalation,
    freeRent: state.lease.freeRent,
    camTerms: `${normalizeCamTerms(state.lease.camTerms || {}).cam_eligible} | ${normalizeCamTerms(state.lease.camTerms || {}).allocation_basis}`,
    baseRentSchedule: `${state.lease.rentSteps.length} rent period${state.lease.rentSteps.length === 1 ? "" : "s"}`,
  };
  return map[key] || "";
}

function traceabilityFieldSpecs() {
  return [
    ["tenant", "Asset Description"],
    ["property", "Property / Entity"],
    ["suite", "Vendor"],
    ["type", "Asset Category"],
    ["rsf", "Gross Cost / Cost Basis"],
    ["leaseCommencement", "Invoice Date"],
    ["rentCommencement", "In-Service Date"],
    ["expiration", "Useful Life End"],
    ["rentEscalation", "Useful Life / Method / Convention"],
    ["freeRent", "Capitalization Recommendation"],
    ["camTerms", "Tax / Freight / Installation / Allocation"],
    ["baseRentSchedule", "Depreciation Schedule"],
  ];
}

function evidenceTraceabilityRows() {
  const reviews = effectiveFieldReviews();
  return traceabilityFieldSpecs().map(([key, label]) => {
    const evidence = evidenceForField(key);
    const evidenceState = evidenceReviewState(evidence || {});
    const fieldReview = reviews[key] || {};
    const hasSource = Boolean(evidence?.source_clause || evidence?.source_page) && !isWeakEvidence(evidence);
    const needsSupport = evidenceState.needsSupport || fieldReview.status === "Needs Support" || (!hasSource && Boolean(approvalFieldValue(key)));
    const reviewStatus = evidenceState.persistedStatus || fieldReview.status || "AI Extracted";
    const decision = ["Accepted", "Reviewed", "User Edited"].includes(reviewStatus) || evidenceState.reviewed
      ? "Accepted"
      : needsSupport ? "Needs Support" : "Open";
    const sourceStatus = needsSupport ? "Needs Support" : hasSource ? "Supported" : "Missing Source";
    return {
      key,
      label,
      value: approvalFieldValue(key) || "Not captured",
      sourceStatus,
      reviewStatus,
      decision,
      note: evidenceState.comment || fieldReview.comment || "",
      source: evidence?.source_clause || "No source clause captured.",
      page: evidence?.source_page || "",
      confidence: evidence ? evidenceConfidenceLabel(evidence) : "Needs review",
    };
  });
}

function evidenceTraceabilitySummary(rows) {
  return {
    supported: rows.filter((row) => row.sourceStatus === "Supported").length,
    accepted: rows.filter((row) => row.decision === "Accepted").length,
    needsSupport: rows.filter((row) => row.decision === "Needs Support").length,
  };
}

function evidenceTraceabilityMatrixMarkup(context = "record") {
  const rows = evidenceTraceabilityRows();
  const summary = evidenceTraceabilitySummary(rows);
  const compact = context === "approval";
  const visibleRows = compact ? rows.filter((row) => row.decision !== "Accepted" || row.sourceStatus !== "Supported").concat(rows.filter((row) => row.decision === "Accepted" && row.sourceStatus === "Supported").slice(0, 4)) : rows;
  return `<article class="panel traceability-panel ${compact ? "compact" : ""}">
    <div class="panel-head"><div><h2>Loan Evidence Matrix</h2><p>Critical debt terms tied to support, reviewer decision, and approver-facing status.</p></div>${badge(`${summary.accepted}/${rows.length} accepted`, summary.needsSupport ? "amber" : "green")}</div>
    <div class="traceability-summary">
      ${comparisonStat("Supported", summary.supported)}
      ${comparisonStat("Accepted", summary.accepted)}
      ${comparisonStat("Needs Support", summary.needsSupport)}
    </div>
    <div class="traceability-table-wrap">
      ${table(["Field", "Value", "Status", "Reviewer Decision", "Source", "Action"], visibleRows.map(traceabilityRowCells))}
    </div>
    ${compact && visibleRows.length < rows.length ? `<div class="empty-inline">${rows.length - visibleRows.length} additional accepted field(s) included in the debt package export.</div>` : ""}
  </article>`;
}

function traceabilityRowCells(row) {
  const tone = row.decision === "Needs Support" ? "amber" : row.sourceStatus === "Supported" ? "green" : "blue";
  const source = row.source === "No source clause captured." ? row.source : `${row.source}${row.page ? ` Page ${row.page}` : ""}`;
  return [
    `<strong>${escapeHtml(row.label)}</strong>`,
    escapeHtml(row.value),
    `${badge(row.sourceStatus, tone)}<span>${escapeHtml(row.confidence)}</span>`,
    `<strong>${escapeHtml(row.decision)}</strong><span>${escapeHtml(row.note || row.reviewStatus || "No reviewer note")}</span>`,
    escapeHtml(source),
    `<button class="ghost small" data-approver-field="${escapeAttr(row.key)}">View Evidence</button>`,
  ];
}

function approvalSendBackTemplates(packet) {
  const templates = [];
  if (packet.blockers.length) templates.push(`Resolve blocking validation: ${packet.blockers[0]}`);
  if (packet.fieldIssues.some((item) => item.needsSupport)) templates.push("Please strengthen loan evidence or add reviewer support for the flagged field(s).");
  if (packet.fieldIssues.some((item) => item.key === "camTerms")) templates.push("Please confirm covenant / reserve treatment and source language.");
  if (packet.checklistWarnings.length) templates.push(`Please resolve checklist item: ${packet.checklistWarnings[0].label}.`);
  if (packet.amendmentFields.length) templates.push("Please complete modification field disposition and source verification before approval.");
  if (!templates.length) templates.push("Please review the approver note and resubmit the package.");
  return [...new Set(templates)].slice(0, 4);
}

function approverAmendmentPacketMarkup() {
  const comparison = state.lease.versionComparison || {};
  if (!comparison.available) return "";
  const recommendation = comparison.recommendation || {};
  const termChanges = comparison.term_changes || [];
  const sourceEvidence = recommendation.source_evidence || [];
  const openItems = amendmentFieldReviewIssues();
  const verifiedCount = termChanges.filter((row) => {
    const review = comparison.field_reviews?.[comparisonNoteKey(row, comparison)] || {};
    return review.disposition === "Accepted" && review.source_verified;
  }).length;
  const scheduleMonths = (comparison.schedule_variances || []).filter((row) => row.changed).length;
  const readinessTone = openItems.length ? "attention" : "ready";
  const reviewerDecision = recommendation.reviewer_action || "";
  const decisionSaved = Boolean(reviewerDecision);
  const termVerificationLabel = termChanges.length ? `${verifiedCount}/${termChanges.length} changed terms verified` : "No changed terms";
  const allTermsVerified = termChanges.length ? verifiedCount === termChanges.length : true;
  const readinessTitle = openItems.length ? "Review amendment controls before approval" : `Amendment ready for Version ${versionLabel(comparison.to_version)} approval`;
  const readinessSummary = openItems.length
    ? "The amendment packet has changed terms that still need source verification, disposition, or reviewer support before approval."
    : "Changed terms, reviewer decision, and amendment support are packaged for approver review.";
  const readinessRecommendation = openItems.length
    ? "Recommended action: send back the amendment packet with one focused request."
    : "Recommended action: approve the amended version if the business treatment is acceptable.";
  return `<article class="panel approver-amendment-packet">
    <div class="panel-head">
        <div><h2>Approver Modification Packet</h2><p>Reviewer-confirmed modification changes, loan evidence, and control status for Version ${versionLabel(comparison.to_version)}.</p></div>
      <button class="ghost small" data-action="downloadAmendmentWorkpaper">${icon("export")}Export Workpaper</button>
    </div>
    <section class="amendment-readiness ${readinessTone}">
      <div>
        <span>Amendment Readiness</span>
        <h3>${escapeHtml(readinessTitle)}</h3>
        <p>${escapeHtml(readinessSummary)}</p>
        <strong>${escapeHtml(readinessRecommendation)}</strong>
      </div>
      <div class="amendment-readiness-list">
        <span>${badge(termVerificationLabel, allTermsVerified ? "green" : "amber")}</span>
        <span>${badge(decisionSaved ? "Reviewer decision saved" : "Reviewer decision open", decisionSaved ? "green" : "amber")}</span>
        <span>${badge(openItems.length ? `${openItems.length} open control${openItems.length === 1 ? "" : "s"}` : "Controls clear", openItems.length ? "amber" : "green")}</span>
      </div>
    </section>
    <div class="comparison-stat-row">
      ${comparisonStat("Changed Terms", termChanges.length)}
      ${comparisonStat("Source Verified", `${verifiedCount}/${termChanges.length}`)}
      ${comparisonStat("Open Controls", openItems.length)}
      ${comparisonStat("Changed Schedule Months", scheduleMonths)}
    </div>
    <section class="approver-packet-grid">
      <div class="approver-packet-summary">
        <h3>Reviewer Recommendation</h3>
        <dl class="record-list compact-record-list">
          ${record("Treatment", escapeHtml(recommendation.recommended_treatment || "Needs further review"))}
          ${record("Decision", escapeHtml(recommendation.reviewer_action || "Open"))}
          ${record("Rationale", escapeHtml(recommendation.rationale || ""))}
          ${record("Override Reason", escapeHtml(recommendation.override_reason || ""))}
        </dl>
      </div>
      <div class="approver-packet-summary">
        <h3>Control Status</h3>
        ${openItems.length ? `<div class="activity-list">${openItems.map((item) => `<div class="change-row"><span>${icon("shield")}</span><div><strong>${escapeHtml(item.label)}</strong><p>${escapeHtml(item.detail)}</p></div></div>`).join("")}</div>` : `<div class="empty-inline">No amendment controls are open.</div>`}
      </div>
    </section>
    <section class="approver-packet-section">
      <h3>Changed Terms</h3>
      ${termChanges.length ? `<div class="approver-term-table">${table(["Field", "Prior", "Current", "Disposition", "Verified", "Source"], termChanges.map((row) => {
        const review = comparison.field_reviews?.[comparisonNoteKey(row, comparison)] || {};
        return [
          escapeHtml(row.field || ""),
          escapeHtml(formatComparisonValue(row.prior_value)),
          escapeHtml(formatComparisonValue(row.current_value)),
          escapeHtml(review.disposition || "Unreviewed"),
          review.source_verified ? "Yes" : "No",
          escapeHtml(sourceLabel(row)),
        ];
      }))}</div>` : `<div class="empty-inline">No changed terms found for this amendment.</div>`}
    </section>
    <section class="approver-packet-section">
      <h3>Loan Evidence</h3>
      ${sourceEvidence.length ? table(["Field", "Evidence Type", "Page", "Confidence", "Clause"], sourceEvidence.map((item) => [
        escapeHtml(item.field || ""),
        escapeHtml(item.evidence_type || "Amendment Source"),
        escapeHtml(item.source_page || ""),
        escapeHtml(item.confidence || item.source_status || ""),
        escapeHtml(item.source_clause || ""),
          ])) : `<div class="empty-inline">No modification evidence captured.</div>`}
    </section>
  </article>`;
}

function submittedChecklistMarkup() {
  const snapshotItems = state.lease.reviewSnapshot?.checklist || [];
  const items = snapshotItems.length ? snapshotItems : preSubmitChecklist();
  return `<div class="pre-submit-grid">
    ${items.map((item) => `<div class="check-item ${item.ok ? "ok" : item.blocking ? "blocking" : "warn"}">
      <span>${icon(item.ok ? "review" : item.blocking ? "shield" : "change")}</span>
      <div>
        <strong>${escapeHtml(item.label)}</strong>
        <small>${escapeHtml(item.detail || "")}</small>
        <small>${item.certified ? `Certified by ${escapeHtml(item.certified_by || state.lease.reviewSnapshot?.certified_by || state.lease.reviewer)}${item.certified_at ? ` on ${escapeHtml(item.certified_at)}` : ""}` : "Not certified"}</small>
        ${item.comment || item.reviewer_comment ? `<small>Reviewer comment: ${escapeHtml(item.comment || item.reviewer_comment)}</small>` : ""}
      </div>
    </div>`).join("")}
  </div>`;
}

function approverExceptionMarkup(exceptions) {
  const fieldRows = exceptions.fields.length
    ? exceptions.fields.map((item) => `<div class="approver-exception-row">
        <div>
          <strong>${item.label}</strong>
          <p>${exceptionReason(item)}</p>
          ${item.review.comment ? `<small>Reviewer note: ${escapeHtml(item.review.comment)}</small>` : `<small>No reviewer note entered.</small>`}
        </div>
        <button class="ghost small" data-approver-field="${item.key}">View Evidence</button>
      </div>`).join("")
    : `<div class="empty-inline">No field-level exceptions.</div>`;
  const warningRows = exceptions.warnings.length
    ? exceptions.warnings.map((item) => `<div class="check-item ${item.blocking ? "blocking" : "warn"}"><span>${icon(item.blocking ? "shield" : "change")}</span><div><strong>${item.label}</strong><small>${item.detail}</small></div></div>`).join("")
    : `<div class="empty-inline">No checklist warnings.</div>`;
  const amendmentRows = exceptions.amendmentFields.length
    ? exceptions.amendmentFields.map((item) => `<div class="check-item ${item.disposition === "Needs Support" || item.disposition === "Unreviewed" ? "blocking" : "warn"}"><span>${icon("change")}</span><div><strong>${escapeHtml(item.label)}: ${escapeHtml(item.disposition)}</strong><small>${escapeHtml(item.note || item.source || "No reviewer note entered.")}</small></div></div>`).join("")
    : `<div class="empty-inline">No amendment field exceptions.</div>`;
  return `<div class="approver-exceptions">
    <h3>Flagged Fields</h3>
    ${fieldRows}
    <h3>Amendment Field Dispositions</h3>
    ${amendmentRows}
    <h3>Submitted Checklist Warnings</h3>
    ${warningRows}
  </div>`;
}

function exceptionReason(item) {
  const reasons = [];
  if (item.edited) reasons.push("edited by reviewer");
  if (item.needsSupport) reasons.push("needs stronger loan evidence");
  if (item.hasNote) reasons.push("reviewer note added");
  return reasons.join("; ") || "flagged for approver review";
}

function escapeHtml(value) {
  return String(value || "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function recordView() {
  return `
    ${topbar("Loan Record", `${state.lease.id} | ${state.lease.tenant}`, `${guideButton("exports")}${badge(state.lease.status || "Draft", isLeaseLocked() ? "green" : "amber")}`)}
    ${leaseRecordCommandCenter(recordDocuments())}
    <section class="record-grid archive-focused">
      <article class="panel">
        <div class="tabs record-tabs">${[
          ["summary", "Overview"],
          ["schedule", "Amortization"],
          ["evidence", "Support"],
          ["changes", "Modifications"],
          ["documents", "Documents"],
        ].map(([tab, label]) => `<button class="${state.recordTab === tab ? "active" : ""}" data-record-tab="${tab}">${label}</button>`).join("")}
          <details class="tab-more" ${["comparison", "versions", "audit"].includes(state.recordTab) ? "open" : ""}>
            <summary>History</summary>
            <div>
              <button class="${state.recordTab === "comparison" ? "active" : ""}" data-record-tab="comparison">Version Comparison</button>
              <button class="${state.recordTab === "versions" ? "active" : ""}" data-record-tab="versions">Version History</button>
              <button class="${state.recordTab === "audit" ? "active" : ""}" data-record-tab="audit">Audit Log</button>
            </div>
          </details>
        </div>
        ${recordContent()}
      </article>
    </section>`;
}

function leaseRecordCommandCenter(docs = recordDocuments()) {
  const summary = evidenceSummary(currentEvidenceList());
  const latestApproval = auditRows().find((row) => /approved/i.test(row.action)) || {};
  const latestSubmit = auditRows().find((row) => /submitted/i.test(row.action)) || {};
  const packageItems = auditPackageItems(docs, summary);
  const packageReady = packageItems.every((item) => item.ok);
  const readinessText = isLeaseLocked()
    ? "This version is locked. Loan evidence, debt schedule, approval history, and export workpapers are packaged for controller review."
    : "This record is still active. Review controls remain visible until the version is approved and locked.";
  return `<section class="record-command-center">
    <article class="record-hero panel">
      <div>
        ${badge(isLeaseLocked() ? "Locked Version" : "Active Version", isLeaseLocked() ? "green" : "amber")}
        <h2>${escapeHtml(state.lease.tenant)}</h2>
        <p>${escapeHtml(state.lease.property)}${state.lease.suite ? ` | Unit ${escapeHtml(state.lease.suite)}` : ""} | Version ${versionLabel()}</p>
        <small>${escapeHtml(readinessText)}</small>
      </div>
      <div class="record-hero-actions">
        <button class="primary small" data-action="downloadFullLeasePackage">${icon("export")}Full Debt Package</button>
        <details class="record-export-menu">
          <summary>${icon("export")}More Exports</summary>
          <div>
            <button class="ghost small" data-action="downloadSchedule">${icon("export")}Debt Workbook</button>
            <button class="ghost small" data-action="downloadAuditCsv">${icon("review")}Audit Log</button>
            <button class="ghost small" data-action="downloadClosePackage">${icon("export")}Debt Reporting Package</button>
            ${state.lease.versionComparison?.available ? `<button class="ghost small" data-action="downloadAmendmentWorkpaper">${icon("change")}Modification Workpaper</button>` : ""}
          </div>
        </details>
        <button class="ghost small" data-view="change">${icon("plus")}Create Modification</button>
      </div>
    </article>
    ${supportingDetailsMarkup([
      {
        title: "Record Support Summary",
        detail: packageReady ? "Core support is available for this record." : "Open support items remain on this record.",
        badge: badge(packageReady ? "Complete" : "Review", packageReady ? "green" : "amber"),
        content: `<div class="audit-package-grid">${packageItems.map((item) => `<div class="audit-package-item ${item.ok ? "ok" : "warn"}"><span>${icon(item.ok ? "check" : "warning")}</span><div><strong>${escapeHtml(item.label)}</strong><small>${escapeHtml(item.detail)}</small></div></div>`).join("")}</div>`,
      },
      {
        title: "Controller Review",
        detail: "Approval, submission, support, and change-control summary.",
        content: `<dl class="record-list compact-record-list">
          ${record("Approval", latestApproval.user ? `${escapeHtml(latestApproval.user)} | ${escapeHtml(latestApproval.timestamp)}` : "Not approved yet")}
          ${record("Submission", latestSubmit.user ? `${escapeHtml(latestSubmit.user)} | ${escapeHtml(latestSubmit.timestamp)}` : "Not submitted")}
          ${record("Evidence", `${summary.strong}/${summary.total} strong support`)}
          ${record("Change Control", state.lease.versionComparison?.available ? "Version comparison available" : "No modification on current version")}
        </dl>
        <div class="record-link-actions">
          <button class="ghost small" data-view="cam" data-cam-property-open="${escapeAttr(state.lease.property)}">${icon("calculator")}Covenant Support</button>
          ${state.lease.versionComparison?.available ? `<button class="ghost small" data-record-tab="comparison">${icon("change")}Version Comparison</button>` : ""}
        </div>`,
      },
      {
        title: "Audit Timeline",
        detail: "Recent control events.",
        content: `<div class="panel-head compact-head embedded-head"><button class="text-link" data-record-tab="audit">Open full audit log</button></div>${auditTimelineMarkup(4)}`,
      },
    ], { className: "record-supporting-details" })}
  </section>`;
}

function auditPackageItems(docs, summary) {
  const extractionQa = state.lease.intakeQuality?.extraction_qa || {};
  return [
    { label: "Source document", ok: docs.some((doc) => /original lease|original loan|amendment/i.test(doc.category || "")), detail: "Loan agreement or modification support is attached." },
    { label: "Loan readiness check", ok: Number(extractionQa.score || 0) >= 65, detail: extractionQa.score !== undefined ? `${Number(extractionQa.score)}% readiness score - ${extractionQa.status || "reviewed"}.` : "Loan readiness has not been captured." },
    { label: "Debt workbook", ok: docs.some((doc) => /schedule export|loan workbook|debt workbook|lease package/i.test(`${doc.category} ${doc.title}`)), detail: "Workbook includes terms, evidence, schedule, versions, and audit log." },
    { label: "Debt schedule", ok: scheduleFor(state.lease).length > 0, detail: `${scheduleFor(state.lease).length} schedule months available.` },
    { label: "Support summary", ok: summary.total > 0 && summary.needsReview === 0, detail: summary.needsReview ? `${summary.needsReview} support item(s) need attention.` : `${summary.total} support item(s) captured.` },
    { label: "Approval log", ok: auditRows().some((row) => /approved|submitted/i.test(row.action)), detail: "Submission and approval events are retained." },
    { label: "Modification history", ok: true, detail: state.lease.versionComparison?.available ? "Current version includes comparison support." : "No modification required for this version." },
  ];
}

function auditRows() {
  return (state.audit || []).map((row) => Array.isArray(row)
    ? { timestamp: row[0] || "", user: row[1] || "", action: row[2] || "", detail: row[3] || "" }
    : { timestamp: row.timestamp || "", user: row.user || "", action: row.action || "", detail: row.notes || row.status || "" });
}

function auditTimelineMarkup(limit = 5) {
  const rows = auditRows().slice(0, limit);
  if (!rows.length) return `<div class="empty-inline">No audit activity recorded yet.</div>`;
  return `<div class="audit-timeline">${rows.map((row) => `<div class="audit-timeline-item">
    <span>${icon(auditIcon(row.action))}</span>
    <div><strong>${escapeHtml(row.action || "Activity")}</strong><small>${escapeHtml(row.timestamp)} | ${escapeHtml(row.user || "System")}</small><p>${escapeHtml(row.detail || "")}</p></div>
  </div>`).join("")}</div>`;
}

function auditIcon(action = "") {
  if (/approved/i.test(action)) return "approval";
  if (/submitted|checklist|review/i.test(action)) return "review";
  if (/amendment|change/i.test(action)) return "change";
  return "shield";
}

function changeView() {
  const analysis = state.amendment.analysis || latestAmendmentAnalysis();
  const pendingPreview = Boolean(state.amendment.pendingVersion && state.amendment.analysis);
  const hasPacket = Boolean((analysis && !pendingPreview) || (state.lease.versionComparison?.available && !pendingPreview));
  const steps = amendmentWorkflowSteps({ analysis, pendingPreview, hasPacket });
  const activeStep = steps.some((step) => step.key === state.amendmentStep) ? state.amendmentStep : "analyze";
  const queueCount = amendmentQueueItems().length;
  return `
    ${workflowHeaderMarkup({ title: "Modification Analysis", subtitle: `${state.lease.id} | ${state.lease.tenant}`, actions: guideButton("amendments") })}
    ${amendmentReadinessStripMarkup({ analysis, pendingPreview, hasPacket })}
    ${workflowStepButtonsMarkup({ steps, activeStep, actionAttr: "data-amendment-step", className: "amendment-stepper" })}
    <section class="amendment-workflow-shell">${changeStepContent(activeStep, { analysis, pendingPreview, hasPacket })}</section>
    ${supportingDetailsMarkup([
      { title: "Modification Queue", detail: "Other open debt modification work assigned to this user.", content: changeRequestsQueueMarkup(), badge: badge(`${queueCount} open`, queueCount ? "blue" : "green") },
      { title: "Modification Controls", detail: "Reviewer ownership, version status, and routing controls.", content: controlPanelMarkup("amendment"), className: "control-disclosure" },
    ], { className: "amendment-supporting-details" })}
    ${state.amendmentDrawer ? amendmentContextDrawerMarkup(analysis) : ""}`;
}

function changeRequestsQueueMarkup() {
  const items = amendmentQueueItems();
  return `<section class="change-queue-panel">
    <div class="panel-head"><div><h2>Modification Queue</h2><p>Open debt modification work stays here, then the loan record keeps the final support package.</p></div>${badge(items.length ? `${items.length} open` : "Clear", items.length ? "blue" : "green")}</div>
    <div class="change-queue-grid">
      ${items.length ? items.map(changeQueueCard).join("") : emptyDashboardRoleState("No modification work is open.", "Upload an amendment or refinancing document from a loan record when a signed change needs accounting review.", "Open Portfolio Debt", "leases")}
    </div>
  </section>`;
}

function amendmentWorkflowSteps({ analysis, pendingPreview, hasPacket }) {
  const decision = state.amendment.userAction || analysis?.reviewer_action || "";
  return [
    { key: "analyze", label: "Analyze", detail: analysis ? "Analysis ready" : "Upload or demo", ok: Boolean(analysis || state.amendment.fileName || state.amendment.pendingUseDemo) },
    { key: "review", label: "Review Changes", detail: analysis ? `${(analysis.detected_changes || []).length} detected` : "Awaiting analysis", ok: Boolean(analysis) },
    { key: "decide", label: "Decide Treatment", detail: decision || (pendingPreview ? "Create version" : "Reviewer decision"), ok: Boolean(decision || state.lease.versionComparison?.available) },
    { key: "package", label: "Package / Export", detail: hasPacket ? "Packet ready" : "Build packet", ok: Boolean(hasPacket) },
  ];
}

function amendmentReadinessStripMarkup({ analysis, pendingPreview, hasPacket }) {
  const openIssues = amendmentFieldReviewIssues();
  return readinessStripMarkup([
    { label: "Analysis", value: analysis ? "Ready" : "Needed", detail: analysis ? `${(analysis.detected_changes || []).length} detected changes` : "Upload or use demo modification", tone: analysis ? "green" : "amber", iconName: "change" },
    { label: "Version", value: state.lease.versionComparison?.available ? versionLabel() : pendingPreview ? "Preview" : "Not created", detail: pendingPreview ? `Version ${versionLabel(state.amendment.pendingToVersion)}` : "Modification version status", tone: state.lease.versionComparison?.available ? "green" : "blue", iconName: "lease" },
    { label: "Decision", value: state.amendment.userAction || analysis?.reviewer_action || "Open", detail: "ASC 470 treatment", tone: state.amendment.userAction || analysis?.reviewer_action ? "green" : "amber", iconName: "review" },
    { label: "Packet", value: hasPacket ? "Ready" : "Pending", detail: openIssues.length ? `${openIssues.length} control item(s)` : "Support and export", tone: hasPacket && !openIssues.length ? "green" : "amber", iconName: "export" },
  ], { className: "amendment-readiness-strip" });
}

function changeStepContent(step, context) {
  if (step === "review") return amendmentReviewChangesStep(context.analysis);
  if (step === "decide") return amendmentDecisionStep(context);
  if (step === "package") return amendmentPackageStep(context);
  return amendmentAnalyzeStep(context.analysis);
}

function amendmentStepAction(label, step, primary = false, disabled = false) {
  return `<button class="${primary ? "primary" : "ghost"} small" data-amendment-step="${escapeAttr(step)}" ${disabled ? "disabled" : ""}>${primary ? icon("check") : ""}${escapeHtml(label)}</button>`;
}

function amendmentAnalyzeStep(analysis) {
  const amendmentReason = amendmentDisabledReason();
  return `<article class="panel workflow-panel amendment-step-panel amendment-analyze-step">
    <div class="panel-head"><div><span class="eyebrow">Analyze</span><h2>Upload or analyze modification</h2><p>Start with the amendment, refinancing, or lender document, then compare it to the current loan version.</p></div>${badge(analysis ? "Analysis ready" : "Start here", analysis ? "green" : "blue")}</div>
    <section class="form-page amendment-page amendment-step-form">
      <article>
        ${field("Reason for Change", "reason", "Debt Modification", "select", ["Debt Modification", "Refinancing", "Covenant Waiver", "Rate Change", "Correction", "Other"])}
        ${field("Effective Date", "effectiveDate", "07/01/2025", "text")}
        <label class="field"><span>Description of Change</span><textarea data-amendment-description>Borrower and lender executed a modification changing maturity, rate, fees, or debt service terms.</textarea></label>
        <label class="field amendment-upload">
          <span>Upload Modification Document</span>
          <input type="file" id="amendment-file" accept=".pdf" hidden ${canStartAmendment() ? "" : "disabled"} />
          <label for="amendment-file" class="file-chip action-chip ${canStartAmendment() ? "" : "disabled-chip"}">${icon("upload")}<strong>${state.amendment.fileName || "Select modification PDF"}</strong><span>Amendment, refinance, or lender support document</span></label>
        </label>
        ${state.amendment.message ? `<div class="help-inline ${state.amendment.status === "error" ? "error-inline" : ""}"><strong>${state.amendment.status === "loading" ? "Working" : state.amendment.status === "error" ? "Needs attention" : "Ready"}</strong><span>${state.amendment.message}</span></div>` : ""}
        <div class="amendment-run-actions action-row">
          <button class="primary" data-action="analyzeAmendment" ${selectedAmendmentFile && state.amendment.status !== "loading" && canStartAmendment() ? "" : "disabled"}>${state.amendment.status === "loading" ? "Analyzing..." : "Analyze Modification"}</button>
          <button class="text-link" data-action="toggleDemoActions">Demo tools</button>
          ${state.showDemoActions ? `<button class="ghost" data-action="analyzeDemoAmendment" ${state.amendment.status !== "loading" && canStartAmendment() ? "" : "disabled"}>${icon("change")}Use Demo Modification</button>` : ""}
        </div>
        ${amendmentReason ? `<small class="action-reason">${escapeHtml(amendmentReason)}</small>` : ""}
      </article>
    </section>
    <div class="report-step-actions">${amendmentStepAction("Review Changes", "review", true, !analysis)}</div>
  </article>`;
}

function amendmentReviewChangesStep(analysis) {
  if (!analysis) return `<article class="panel workflow-panel amendment-step-panel">${emptyStateMarkup({ title: "No modification analysis is ready.", detail: "Analyze a modification before reviewing changed terms.", actions: [] })}<div class="report-step-actions">${amendmentStepAction("Go to Analyze", "analyze", true)}</div></article>`;
  return `<article class="panel workflow-panel amendment-step-panel recommendation">
    <div class="panel-head"><div><span class="eyebrow">Review Changes</span><h2>Review detected amendment changes</h2><p>Focus on changed terms and open source detail only when needed.</p></div>${badge(`${(analysis.detected_changes || []).length} changes`, (analysis.detected_changes || []).length ? "blue" : "amber")}</div>
    ${amendmentRecommendationSummary(analysis)}
    ${amendmentChangeListMarkup(analysis)}
    ${collapsibleSectionMarkup("Amendment Support", "Source clauses and PDF support for detected changes.", amendmentSourcePanel(analysis), { className: "amendment-source-disclosure", badge: badge(`${amendmentEvidenceList(analysis).length} items`, amendmentEvidenceList(analysis).length ? "blue" : "amber") })}
    <div class="report-step-actions">
      ${amendmentStepAction("Back", "analyze")}
      ${amendmentStepAction("Decide Treatment", "decide", true)}
    </div>
  </article>`;
}

function amendmentRecommendationSummary(analysis) {
  return `<section class="report-narrative-summary amendment-recommendation-summary">
    <div>
      ${badge("Reviewer decides", "blue")}
      <strong>${escapeHtml(analysis.recommended_treatment || "Needs further review")}</strong>
      <p>${escapeHtml(analysis.recommendation_rationale || "Review the detected changes and loan evidence before deciding how to proceed.")}</p>
    </div>
    ${analysis.review_questions?.length ? `<ul>${analysis.review_questions.slice(0, 4).map((question) => `<li>${escapeHtml(question)}</li>`).join("")}</ul>` : `<span class="quiet-chip">No additional reviewer questions captured.</span>`}
  </section>`;
}

function amendmentChangeListMarkup(analysis) {
  const changes = analysis.detected_changes || [];
  if (!changes.length) return `<div class="empty-inline">No discrete changes detected.</div>`;
  return `<div class="amendment-change-list">
    ${changes.map((change, index) => `<article class="detected-change">
      <header><strong>${escapeHtml(change.change_type || `Change ${index + 1}`)}</strong>${badge(change.confidence || "Needs Review", String(change.confidence || "").toLowerCase() === "high" ? "green" : "amber")}</header>
      <p>${escapeHtml(change.description || "No description supplied.")}</p>
      <small>${change.source_page ? `Page ${escapeHtml(String(change.source_page))}` : "Page not identified"}${change.source_clause ? ` | ${escapeHtml(change.source_clause)}` : ""}</small>
      <div class="action-row amendment-row-actions"><button class="ghost small" data-amendment-drawer="change" data-amendment-drawer-key="${index}">Detail</button></div>
    </article>`).join("")}
  </div>`;
}

function amendmentDecisionStep({ analysis, pendingPreview }) {
  if (!analysis) return `<article class="panel workflow-panel amendment-step-panel">${emptyStateMarkup({ title: "Analyze the modification first.", detail: "The reviewer decision is available after LoanLine detects changed debt terms.", actions: [] })}<div class="report-step-actions">${amendmentStepAction("Go to Analyze", "analyze", true)}</div></article>`;
  return `<section class="amendment-decision-step">
    ${pendingPreview ? amendmentVersionConfirmationPanel(analysis) : ""}
    ${analysis ? amendmentDecisionPanel(analysis) : ""}
    ${state.lease.versionComparison?.available ? collapsibleSectionMarkup("Version Comparison Preview", "Changed terms and schedule impact for the amendment version.", amendmentComparisonPreview(), { className: "amendment-comparison-disclosure", badge: badge("Comparison", "blue") }) : ""}
    <div class="report-step-actions">
      ${amendmentStepAction("Back", "review")}
      ${amendmentStepAction("Review Package", "package", true, !(state.lease.versionComparison?.available || state.amendment.userAction))}
    </div>
  </section>`;
}

function amendmentPackageStep({ analysis, hasPacket }) {
  if (!hasPacket) return `<article class="panel workflow-panel amendment-step-panel">${emptyStateMarkup({ title: "Modification package is not ready yet.", detail: "Create the modification version and save the reviewer decision before exporting the workpaper.", actions: [] })}<div class="report-step-actions">${amendmentStepAction("Go to Decision", "decide", true)}</div></article>`;
  return `<section class="amendment-package-step">
    ${amendmentReviewPacketMarkup(analysis)}
    <div class="report-step-actions">
      ${amendmentStepAction("Back", "decide")}
      ${state.lease.versionComparison?.available ? `<button class="primary small" data-action="downloadAmendmentWorkpaper">${icon("export")}Export Modification Workpaper</button>` : ""}
    </div>
  </section>`;
}

function amendmentQueueItems() {
  return portfolioItems()
    .filter(Boolean)
    .filter((item) => !item.locked && (item.route === "change" || /amend|change request/i.test(`${item.status} ${(item.flags || []).join(" ")}`)))
    .filter((item) => currentUserRole() === "Admin" || item.reviewer === state.user)
    .sort((a, b) => String(a.dueDate || "").localeCompare(String(b.dueDate || "")));
}

function changeQueueCard(item) {
  const active = item.id === state.lease.id;
  return `<button class="change-queue-card ${active ? "active" : ""}" data-queue-view="change" data-queue-id="${escapeAttr(item.id)}" data-backend-id="${escapeAttr(item.backendId || "")}">
    <span>${icon("change")}</span>
    <div><strong>${escapeHtml(item.tenant)}</strong><small>${escapeHtml(`${item.id} | ${item.property} | Due ${item.dueDate || "Not set"}`)}</small></div>
    ${badge(active ? "Current" : item.status || "Open", active ? "blue" : queueTone(item.status || "Open"))}
  </button>`;
}

function amendmentStepperMarkup({ analysis, pendingPreview, hasPacket }) {
  const steps = [
    { label: "Upload", detail: state.amendment.fileName || state.amendment.pendingUseDemo ? "Modification selected" : "Add modification PDF", ok: Boolean(state.amendment.fileName || state.amendment.pendingUseDemo || analysis), target: ".amendment-page" },
    { label: "Review Changes", detail: analysis ? "Changed terms detected" : "Analyze amendment", ok: Boolean(analysis), target: ".recommendation" },
    { label: "Create Version", detail: state.lease.versionComparison?.available ? `Version ${versionLabel()} ready` : pendingPreview ? "Confirm version" : "Not created yet", ok: Boolean(state.lease.versionComparison?.available), target: pendingPreview ? ".version-confirmation-panel" : ".recommendation" },
    { label: "Approve", detail: hasPacket ? "Packet available" : "Submit after review", ok: Boolean(hasPacket && state.lease.status === "Pending Approval"), target: ".amendment-review-packet" },
  ];
  return workflowStepperMarkup("Amendment Flow", "Focus on changed terms, then create and approve the next version.", steps, "amendment-flow-strip");
}

function amendmentReviewPacketMarkup(analysis) {
  return `<section class="amendment-review-packet">
    <div class="packet-head">
        <div><h2>Modification Review Packet</h2><p>Recommendation, changed debt terms, loan evidence, and reviewer decision in one place.</p></div>
      ${state.lease.versionComparison?.available ? badge("Export ready", "green") : badge("In progress", "amber")}
    </div>
    ${analysis ? amendmentAnalysisMarkup(analysis) : ""}
    ${state.lease.versionComparison?.available ? amendmentComparisonPreview() : ""}
    ${state.lease.versionComparison?.available ? amendmentWorkpaperPreviewMarkup() : ""}
    ${analysis ? amendmentDecisionPanel(analysis) : ""}
  </section>`;
}

function amendmentVersionConfirmationPanel(analysis) {
  const proposed = normalizeLeaseLikeTerms(analysis.updated_terms || {});
  const currentTerms = termsFromLease(state.lease);
  const rows = [
    ["Lease Expiration", currentTerms.lease_expiration_date, proposed.lease_expiration_date],
    ["Leased Square Feet", currentTerms.leased_square_feet, proposed.leased_square_feet],
    ["Rent Commencement", currentTerms.rent_commencement_date, proposed.rent_commencement_date],
    ["Base Rent Steps", rentStepSummary(currentTerms.base_rent_schedule), rentStepSummary(proposed.base_rent_schedule)],
  ].filter((row) => formatComparisonValue(row[1]) !== formatComparisonValue(row[2]));
  return `<article class="panel amendment-confirmation">
    <div class="panel-head">
      <div><h2>Confirm Version ${versionLabel(state.amendment.pendingToVersion)} Creation</h2><p>Review proposed amendment terms before updating the lease record, schedule, version history, documents, and audit log.</p></div>
      ${badge("Preview only", "amber")}
    </div>
    ${rows.length ? `<div class="comparison-term-list">${rows.map(([label, before, after]) => `<article class="comparison-term-card">
      <header><strong>${escapeHtml(label)}</strong></header>
      <div class="comparison-values">
        <div><span>Current Version ${versionLabel(state.amendment.pendingFromVersion)}</span><p>${escapeHtml(formatComparisonValue(before))}</p></div>
        <div><span>Proposed Version ${versionLabel(state.amendment.pendingToVersion)}</span><p>${escapeHtml(formatComparisonValue(after))}</p></div>
      </div>
    </article>`).join("")}</div>` : `<div class="empty-inline">No changed accounting terms detected in the preview.</div>`}
    ${amendmentSourcePanel(analysis)}
    <div class="amendment-actions">
      <button class="primary" data-action="createAmendmentVersion">${icon("plus")}Create Version ${versionLabel(state.amendment.pendingToVersion)}</button>
      <button class="ghost" data-action="cancelAmendmentPreview">Cancel Preview</button>
    </div>
  </article>`;
}

function amendmentSourcePanel(analysis) {
  const evidence = amendmentEvidenceList(analysis);
  const selected = evidence[state.selectedAmendmentEvidenceIndex] || evidence[0];
  return `<section class="amendment-source-panel">
    <div class="panel-head nested-head"><div><h3>Modification Support</h3><p>Detected changes mapped to the uploaded modification document.</p></div>${badge(`${evidence.length} support item${evidence.length === 1 ? "" : "s"}`, evidence.length ? "blue" : "amber")}</div>
    ${evidence.length ? evidenceSummaryMarkup(evidence) : ""}
    ${evidence.length ? `<div class="evidence-workbench amendment-evidence-workbench">
      <div class="evidence-list">
        ${evidence.map((item, index) => amendmentEvidenceCard(item, index)).join("")}
      </div>
      <div class="pdf-preview">
        ${selectedAmendmentBytes ? `<div class="pdf-canvas-shell"><div class="pdf-page-stage"><canvas id="amendment-pdf-source-canvas"></canvas><div id="amendment-pdf-highlight-layer" class="pdf-highlight-layer"></div></div></div>` : `<div class="pdf-placeholder">${icon("lease")}<strong>${state.amendment.pendingUseDemo ? "Demo modification text preview" : "Upload a PDF modification to preview loan evidence."}</strong></div>`}
        ${amendmentEvidenceDetailCallout(selected)}
      </div>
      </div>` : `<div class="empty-inline">No modification evidence was captured for this preview.</div>`}
  </section>`;
}

function amendmentEvidenceList(analysis) {
  if (analysis?.source_evidence?.length) return analysis.source_evidence;
  return (analysis?.detected_changes || []).map((change) => ({
    field: change.change_type || "Amendment Change",
    value: change.description || "",
    source_page: change.source_page || "",
    source_clause: change.source_clause || "",
    confidence: change.confidence || "",
  }));
}

function amendmentEvidenceCard(item, index) {
  return `<button type="button" class="evidence-card ${state.selectedAmendmentEvidenceIndex === index ? "selected" : ""}" data-amendment-evidence-index="${index}">
    <header><strong>${escapeHtml(item.field || "Amendment Change")}</strong>${badge(evidenceConfidenceLabel(item), evidenceTone(item))}</header>
    <p class="evidence-value">${escapeHtml(formatEvidenceValue(item))}</p>
    <p>${escapeHtml(item.source_clause || "No source clause captured from the modification document.")}</p>
    <small>${escapeHtml(item.evidence_type || "Loan Evidence")} | Page ${escapeHtml(String(item.source_page || "not identified"))}</small>
  </button>`;
}

function amendmentEvidenceDetailCallout(item = {}) {
  return `<div class="highlight-callout evidence-detail-callout">
    <div class="evidence-detail-head">
      <div><strong>${escapeHtml(item?.field || "Selected amendment change")}</strong><span>${badge(evidenceConfidenceLabel(item), evidenceTone(item))}</span></div>
    </div>
    <div class="evidence-detail-grid">
      <section><span>Detected Change</span><p>${escapeHtml(formatEvidenceValue(item || {}))}</p></section>
      <section><span>Amendment Clause</span><p>${escapeHtml(item?.source_clause || "Select a detected change to review amendment support.")}</p><small>Page ${escapeHtml(String(item?.source_page || "not identified"))}</small></section>
    </div>
  </div>`;
}

function amendmentContextDrawerMarkup(analysis) {
  const drawer = state.amendmentDrawer || {};
  const record = (label, value) => `<div><dt>${escapeHtml(label)}</dt><dd>${value || "None"}</dd></div>`;
  const changes = analysis?.detected_changes || [];
  const evidence = amendmentEvidenceList(analysis);
  let title = "Amendment Detail";
  let body = "";
  if (drawer.type === "evidence") {
    const item = evidence[Number(drawer.key)] || {};
    title = item.field || "Amendment Support";
    body = `<dl class="drawer-record">
      ${record("Detected Change", escapeHtml(formatEvidenceValue(item)))}
      ${record("Source Page", escapeHtml(String(item.source_page || "Not identified")))}
      ${record("Confidence", escapeHtml(evidenceConfidenceLabel(item)))}
      ${record("Source Clause", escapeHtml(item.source_clause || "No source clause captured."))}
    </dl>`;
  } else {
    const item = changes[Number(drawer.key)] || {};
    title = item.change_type || "Detected Change";
    body = `<dl class="drawer-record">
      ${record("Description", escapeHtml(item.description || "No description supplied."))}
      ${record("Source Page", escapeHtml(String(item.source_page || "Not identified")))}
      ${record("Confidence", escapeHtml(item.confidence || "Needs Review"))}
      ${record("Source Clause", escapeHtml(item.source_clause || "No source clause captured."))}
    </dl>`;
  }
  return contextDrawerMarkup({
    eyebrow: "Amendment Detail",
    title,
    body,
    closeAction: "closeAmendmentDrawer",
    className: "amendment-context-drawer",
    ariaLabel: title,
  });
}

function normalizeLeaseLikeTerms(terms) {
  return {
    lease_expiration_date: terms.lease_expiration_date || "",
    leased_square_feet: terms.leased_square_feet || "",
    rent_commencement_date: terms.rent_commencement_date || "",
    base_rent_schedule: terms.base_rent_schedule || [],
  };
}

function rentStepSummary(steps = []) {
  return (steps || []).map((step) => `${step.start_date || step.start || ""} to ${step.end_date || step.end || ""}: ${money(step.monthly_rent ?? step.rent ?? 0)}`).join("; ");
}

function amendmentAnalysisMarkup(analysis) {
  const changes = analysis.detected_changes || [];
  return `<div class="amendment-analysis">
    <p><strong>${analysis.recommended_treatment || "Needs further review"}</strong></p>
        <p>${analysis.recommendation_rationale || "Review the detected changes and loan evidence before deciding how to proceed."}</p>
    <h3>Detected Changes</h3>
    ${changes.length ? changes.map((change, index) => `<div class="detected-change">
      <header><strong>${change.change_type || `Change ${index + 1}`}</strong>${badge(change.confidence || "Needs Review", String(change.confidence || "").toLowerCase() === "high" ? "green" : "amber")}</header>
      <p>${change.description || "No description supplied."}</p>
      <small>${change.source_page ? `Page ${change.source_page}` : "Page not identified"}${change.source_clause ? ` | ${change.source_clause}` : ""}</small>
    </div>`).join("") : `<div class="empty-inline">No discrete changes detected.</div>`}
    ${analysis.review_questions?.length ? `<h3>Reviewer Questions</h3><ul>${analysis.review_questions.map((question) => `<li>${question}</li>`).join("")}</ul>` : ""}
  </div>`;
}

function amendmentDecisionPanel(analysis) {
  const reviewerAction = state.amendment.userAction || analysis.reviewer_action || "";
  const overrideReason = state.amendment.overrideReason || analysis.override_reason || "";
  return `<article class="panel amendment-decision">
    <div class="panel-head"><div><h2>Reviewer Action</h2><p>Accept the recommendation or override with support before approval routing.</p></div>${badge(reviewerAction || `Version ${Number(state.lease.version || 1).toFixed(1)}`, reviewerAction ? "green" : "blue")}</div>
    <div class="amendment-actions">
      <button class="success" data-action="acceptAmendment">Accept Recommendation</button>
      <button class="ghost" data-action="overrideAmendment">Override</button>
    </div>
    <label class="field"><span>Override Reason</span><textarea data-amendment-override placeholder="Required if overriding the AI recommendation">${overrideReason}</textarea></label>
    <div class="help-inline"><strong>Current recommendation</strong><span>${analysis.recommended_treatment || "Needs further review"}</span></div>
    ${reviewerAction ? `<div class="help-inline"><strong>Saved reviewer decision</strong><span>${escapeHtml(reviewerAction)}${overrideReason ? `: ${escapeHtml(overrideReason)}` : ""}</span></div>` : ""}
  </article>`;
}

function amendmentComparisonPreview() {
  const comparison = state.lease.versionComparison || {};
  if (!comparison.available) return "";
  const termChanges = comparison.term_changes || [];
  const changedScheduleCount = (comparison.schedule_variances || []).filter((row) => row.changed).length;
  return `<article class="panel amendment-comparison-preview">
    <div class="panel-head"><div><h2>Version ${versionLabel(comparison.to_version)} Comparison Preview</h2><p>${escapeHtml(comparison.summary || "Review what changed before routing the amended version for approval.")}</p></div><button class="ghost small" data-action="openVersionComparison">${icon("review")}Open Full Comparison</button></div>
    <div class="comparison-stat-row">
      ${comparisonStat("Changed Terms", termChanges.length)}
      ${comparisonStat("Schedule Months", changedScheduleCount)}
      ${comparisonStat("Detected Items", (comparison.detected_changes || []).length)}
    </div>
    <section class="comparison-summary-grid">
      ${(comparison.impact_summary || []).slice(0, 3).map((item) => `<article class="comparison-impact-card">
        <span>${escapeHtml(item.area)}</span>
        <strong>${escapeHtml(item.impact)}</strong>
        ${item.detail ? `<small>${escapeHtml(item.detail)}</small>` : ""}
      </article>`).join("")}
    </section>
    ${termChanges.length ? comparisonTermRows(termChanges.slice(0, 5), comparison, true) : `<div class="empty-inline">No changed terms detected for this modification version.</div>`}
  </article>`;
}

function amendmentWorkpaperPreviewMarkup() {
  const comparison = state.lease.versionComparison || {};
  if (!comparison.available) return "";
  const recommendation = comparison.recommendation || {};
  const changedTerms = comparison.term_changes || [];
  const sourceEvidence = recommendation.source_evidence || [];
  const changedSchedule = (comparison.schedule_variances || []).filter((row) => row.changed);
  const openItems = amendmentFieldReviewIssues();
  const summaryRows = [
    ["Loan", state.lease.id],
    ["Borrower", state.lease.tenant],
    ["Version", `${versionLabel(comparison.from_version)} to ${versionLabel(comparison.to_version)}`],
    ["Recommendation", recommendation.recommended_treatment || "Needs further review"],
    ["Reviewer Decision", recommendation.reviewer_action || "Open"],
    ["Reviewer", state.lease.reviewer],
    ["Approver", state.lease.approver],
  ];
  return `<article class="panel workpaper-preview">
    <div class="panel-head">
      <div><h2>Modification Workpaper Preview</h2><p>Preview of the audit-ready workbook before export.</p></div>
      <button class="primary small" data-action="downloadAmendmentWorkpaper">${icon("export")}Export Modification Workpaper</button>
    </div>
    <section class="workpaper-section">
      <h3>Modification Summary</h3>
      <dl class="record-list compact-record-list">${summaryRows.map(([label, value]) => record(escapeHtml(label), escapeHtml(value || ""))).join("")}</dl>
      ${recommendation.rationale ? `<div class="help-inline"><strong>Rationale</strong><span>${escapeHtml(recommendation.rationale)}</span></div>` : ""}
    </section>
    <section class="workpaper-section">
      <h3>Changed Terms</h3>
      ${changedTerms.length ? `<div class="workpaper-term-grid">${changedTerms.map((row) => {
        const review = comparisonFieldReview(row, comparison);
        return `<article class="workpaper-term">
          <header><strong>${escapeHtml(row.field || "Changed Term")}</strong>${badge(escapeHtml(review.disposition || "Unreviewed"), dispositionTone(review.disposition || "Unreviewed"))}</header>
          <dl>
            ${record("Prior", escapeHtml(formatComparisonValue(row.prior_value)))}
            ${record("Current", escapeHtml(formatComparisonValue(row.current_value)))}
            ${record("Source", escapeHtml(sourceLabel(row)))}
            ${record("Source Verified", review.sourceVerified ? "Yes" : "No")}
            ${record("Reviewer Note", escapeHtml(review.note || ""))}
          </dl>
        </article>`;
      }).join("")}</div>` : `<div class="empty-inline">No changed terms available.</div>`}
    </section>
    <section class="workpaper-section workpaper-two-col">
      <div>
        <h3>Loan Evidence</h3>
        ${sourceEvidence.length ? table(["Field", "Support", "Page", "Clause", "Confidence", "Verified"], sourceEvidence.slice(0, 8).map((item) => {
          const review = comparison.field_reviews?.[item.field_key] || {};
          return [escapeHtml(item.field || ""), escapeHtml(item.evidence_type || item.value || ""), escapeHtml(item.source_page || ""), escapeHtml(item.source_clause || ""), escapeHtml(item.confidence || item.source_status || ""), review.source_verified ? "Yes" : "No"];
        })) : `<div class="empty-inline">No modification support captured.</div>`}
      </div>
      <div>
        <h3>Open Control Items</h3>
        ${openItems.length ? `<div class="activity-list">${openItems.map((item) => `<div class="change-row"><span>${icon("shield")}</span><div><strong>${escapeHtml(item.label)}</strong><p>${escapeHtml(item.detail)}</p></div></div>`).join("")}</div>` : `<div class="empty-inline">No modification field review blockers.</div>`}
      </div>
    </section>
    <section class="workpaper-section">
      <h3>Schedule Impact</h3>
      ${changedSchedule.length ? table(["Month", "Prior Cash", "Current Cash", "Cash Variance", "Prior GAAP", "Current GAAP", "Deferred Variance"], changedSchedule.slice(0, 8).map((row) => [escapeHtml(row.month), money(row.prior_cash), money(row.current_cash), money(row.cash_variance), money(row.prior_gaap), money(row.current_gaap), money(row.deferred_variance)])) : `<div class="empty-inline">No schedule variance months.</div>`}
      ${changedSchedule.length > 8 ? `<div class="empty-inline">${changedSchedule.length - 8} additional changed month(s) included in the export.</div>` : ""}
    </section>
    <section class="workpaper-section">
      <h3>Audit Trail</h3>
      ${state.audit?.length ? table(["Date / Time", "User", "Action", "Details"], state.audit.slice(0, 8).map((row) => Array.isArray(row) ? row.map(escapeHtml) : [escapeHtml(row.timestamp), escapeHtml(row.user), escapeHtml(row.action), escapeHtml(row.notes || "")])) : `<div class="empty-inline">No audit entries available.</div>`}
    </section>
  </article>`;
}

function comparisonStat(label, value) {
  return `<span><strong>${escapeHtml(String(value))}</strong>${escapeHtml(label)}</span>`;
}

function auditView() {
  return `
    ${topbar("Audit Log", `${state.lease.id} | ${state.lease.tenant}`, `${guideButton("exports")}<button class="ghost small">${icon("export")}Export Audit Log</button>`)}
    <article class="panel">${table(["Date / Time", "User", "Action", "Details"], state.audit)}</article>`;
}

function reportEmptyState() {
  return `<section class="panel">${recoveryEmptyState({
    title: "No report results match these filters.",
    detail: "Clear the filters, open a saved reporting view, or save this filter set if it is a planned exception population.",
    filters: state.reportFilters,
    actions: [
      { label: "Clear Filters", action: "resetReportFilters", primary: true },
      { label: "All Reports", savedViewKind: "reports", savedViewKey: "all", view: "reports" },
      { label: "Save View", action: "saveCurrentReportView" },
    ],
  })}</section>`;
}

function reportsView() {
  const report = portfolioReport();
  const properties = uniquePortfolioValues("property");
  const statuses = uniquePortfolioValues("status");
  const steps = reportWorkflowSteps(report);
  const activeStep = steps.some((step) => step.key === state.reportStep) ? state.reportStep : "scope";
  const advancedOpen = Boolean(state.reportFilters.reviewer || state.reportFilters.approver || state.reportFilters.locked || state.reportFilters.expirationFrom || state.reportFilters.expirationTo);
  return `
    ${topbar("Debt Reporting", "Review debt readiness, resolve exceptions, validate covenant support, and export the reporting package.", `${guideButton("exports")}<button class="ghost small" data-view="leases">${icon("lease")}Open Portfolio Debt</button>`)}
    <section class="portfolio-toolbar panel report-toolbar compact-filter-panel report-filter-bar">
      <label class="field"><span>Property</span><select data-report-filter="property">${filterOptions(["", ...properties], state.reportFilters.property, "All properties")}</select></label>
      <label class="field"><span>Status</span><select data-report-filter="status">${filterOptions(["", ...statuses], state.reportFilters.status, "All statuses")}</select></label>
      <div class="field report-view-field"><span>Reporting View</span><div class="report-view-pills">${reportSystemViewButtons()}</div></div>
      <button class="ghost small portfolio-reset" data-action="resetReportFilters">Clear Filters</button>
      <details class="advanced-filters" ${advancedOpen ? "open" : ""}>
        <summary>More filters</summary>
        <div>
          <label class="field"><span>Reviewer</span><select data-report-filter="reviewer">${filterOptions(["", ...usersByRole("Reviewer")], state.reportFilters.reviewer, "All reviewers")}</select></label>
          <label class="field"><span>Approver</span><select data-report-filter="approver">${filterOptions(["", ...usersByRole("Approver")], state.reportFilters.approver, "All approvers")}</select></label>
          <label class="field"><span>Record Status</span><select data-report-filter="locked">${filterOptions(["", "Unlocked", "Locked"], state.reportFilters.locked, "All records")}</select></label>
          <label class="field"><span>Maturity From</span><input type="date" data-report-filter="expirationFrom" value="${escapeAttr(state.reportFilters.expirationFrom)}" /></label>
          <label class="field"><span>Maturity To</span><input type="date" data-report-filter="expirationTo" value="${escapeAttr(state.reportFilters.expirationTo)}" /></label>
        </div>
      </details>
    </section>
    ${report.leases.length ? "" : reportEmptyState()}
    ${reportReadinessStripMarkup(report)}
    ${reportWorkflowStepperMarkup(steps, activeStep)}
    <section class="report-step-shell">${reportStepContent(activeStep, report)}</section>
    ${reportSupportingDetailMarkup(report)}
    ${state.reportDrawer ? reportContextDrawerMarkup(report) : ""}`;
}

function reportSystemViewButtons() {
  const activeKey = activeSavedViewKey("reports", state.reportFilters);
  return savedViewsFor("reports").slice(0, 4).map((view) => `<button class="saved-view-chip ${activeKey === view.key ? "active" : ""} ${view.system ? "system" : "custom"}" data-saved-view-kind="reports" data-saved-view-key="${escapeAttr(view.key)}">${escapeHtml(view.label)}</button>`).join("");
}

function reportWorkflowSteps(report) {
  const openChecklist = report.closeChecklist.filter((item) => !item.ok).length;
  const supportOpen = report.evidenceRows.filter((row) => row.openItems.length).length;
  return [
    { key: "scope", label: "Scope", detail: `${report.leases.length} loan${report.leases.length === 1 ? "" : "s"}`, ok: report.leases.length > 0 },
    { key: "readiness", label: "Readiness", detail: `${report.readiness}% ready`, ok: report.readiness >= 90 && openChecklist === 0 },
    { key: "exceptions", label: "Exceptions", detail: `${report.exceptions.length} open`, ok: report.exceptions.length === 0 },
    { key: "support", label: "Support", detail: `${supportOpen} gap${supportOpen === 1 ? "" : "s"}`, ok: supportOpen === 0 },
    { key: "package", label: "Package", detail: "Debt export", ok: report.leases.length > 0 },
  ];
}

function reportReadinessStripMarkup(report) {
  const openChecklist = report.closeChecklist.filter((item) => !item.ok).length;
  const supportOpen = report.evidenceRows.filter((row) => row.openItems.length).length;
  return `<section class="report-readiness-strip">
    ${reportSummaryCard("Population", `${report.leases.length}`, "filtered loans", "blue")}
    ${reportSummaryCard("Readiness", `${report.readiness}%`, `${openChecklist} checklist open`, report.readiness >= 90 ? "green" : "amber")}
    ${reportSummaryCard("Exceptions", `${report.exceptions.length}`, "need attention", report.exceptions.length ? "amber" : "green")}
    ${reportSummaryCard("Support", `${report.evidenceCoverage}%`, `${supportOpen} evidence gaps`, report.evidenceCoverage >= 90 ? "green" : "amber")}
  </section>`;
}

function reportSummaryCard(label, value, detail, tone = "blue") {
  return `<article class="report-summary-card ${tone}">
    <span>${escapeHtml(label)}</span>
    <strong>${escapeHtml(String(value))}</strong>
    <small>${escapeHtml(detail)}</small>
  </article>`;
}

function reportWorkflowStepperMarkup(steps, activeStep) {
  return `<nav class="report-stepper" aria-label="Reporting workflow">
    ${steps.map((step, index) => `<button class="${activeStep === step.key ? "active" : ""} ${step.ok ? "ok" : "open"}" data-report-step="${escapeAttr(step.key)}">
      <span>${step.ok ? icon("check") : index + 1}</span>
      <strong>${escapeHtml(step.label)}</strong>
      <small>${escapeHtml(step.detail)}</small>
    </button>`).join("")}
  </nav>`;
}

function reportStepContent(step, report) {
  if (step === "readiness") return reportReadinessStepMarkup(report);
  if (step === "exceptions") return reportExceptionsStepMarkup(report);
  if (step === "support") return reportSupportStepMarkup(report);
  if (step === "package") return reportPackageStepMarkup(report);
  return reportScopeStepMarkup(report);
}

function reportScopeStepMarkup(report) {
  const filters = state.reportFilters;
  const activeFilters = [
    filters.property ? `Property: ${filters.property}` : "All properties",
    filters.status ? `Status: ${filters.status}` : "All statuses",
    filters.locked ? `Records: ${filters.locked}` : "",
    filters.expirationFrom || filters.expirationTo ? `Maturities: ${filters.expirationFrom || "Start"} to ${filters.expirationTo || "End"}` : "",
  ].filter(Boolean);
  return `<article class="panel report-step-panel">
    <div class="panel-head"><div><span class="eyebrow">Scope</span><h2>Confirm debt reporting population</h2><p>Use the filters above to define the loan population before reviewing debt readiness.</p></div>${badge(`${report.leases.length} records`, report.leases.length ? "blue" : "amber")}</div>
    <div class="report-scope-summary">
      ${activeFilters.map((item) => `<span>${escapeHtml(item)}</span>`).join("")}
    </div>
    <div class="report-step-grid">
      ${reportSummaryCard("Properties", String(new Set(report.leases.map((lease) => lease.property).filter(Boolean)).size), "in scope", "blue")}
      ${reportSummaryCard("Locked Records", String(report.leases.filter((lease) => lease.locked).length), "approved debt support", "green")}
      ${reportSummaryCard("Pending Approval", String(report.leases.filter((lease) => lease.status === "Pending Approval").length), "approver queue", "amber")}
    </div>
    <div class="report-step-actions">
      <button class="primary small" data-report-step="readiness">${icon("check")}Review Debt Readiness</button>
      <button class="ghost small" data-action="saveCurrentReportView">${icon("plus")}Save View</button>
    </div>
  </article>`;
}

function reportReadinessStepMarkup(report) {
  const propertyRows = closeReadinessByPropertyRows(report).map((row, index) => [...row, `<button class="ghost small" data-report-drawer="property" data-report-drawer-key="${index}">Detail</button>`]);
  const ownerRows = closeReadinessByOwnerRows(report).map((row, index) => [...row, `<button class="ghost small" data-report-drawer="owner" data-report-drawer-key="${index}">Detail</button>`]);
  return `<article class="panel report-step-panel close-readiness-panel">
    <div class="panel-head"><div><span class="eyebrow">Readiness</span><h2>Review debt reporting readiness</h2><p>Confirm whether the filtered debt portfolio is ready or which area needs attention first.</p></div>${badge(`${report.readiness}% ready`, report.readiness >= 90 ? "green" : "amber")}</div>
    ${reportCloseNarrativeSummary(report)}
    <section class="close-drilldown-grid report-drilldown-grid">
      <div>
        <h3>By Property</h3>
        ${table(["Property", "Loans", "Ready", "Open Exceptions", "Evidence", "Action", "Detail"], propertyRows)}
      </div>
      <div>
        <h3>By Owner</h3>
        ${table(["Owner", "Open Reviews", "Open Approvals", "Aged Items", "Exceptions", "Detail"], ownerRows)}
      </div>
    </section>
    <div class="report-step-actions">
      <button class="ghost small" data-report-step="scope">Back</button>
      <button class="primary small" data-report-step="exceptions">${icon("check")}Review Exceptions</button>
    </div>
  </article>`;
}

function reportCloseNarrativeSummary(report) {
  const narrative = closePackageNarrative(report);
  const exceptions = [
    ...narrative.openChecklist.slice(0, 3).map((item) => item.label),
    ...report.exceptions.slice(0, 3).map((item) => `${item.id}: ${item.issue}`),
  ].slice(0, 4);
  return `<section class="report-narrative-summary ${narrative.ready ? "ready" : "review"}">
    <div>
      ${badge(narrative.ready ? "Ready" : "Needs Review", narrative.ready ? "green" : "amber")}
      <strong>${escapeHtml(narrative.title)}</strong>
      <p>${escapeHtml(narrative.proof)}</p>
    </div>
    ${exceptions.length ? `<ul>${exceptions.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>` : `<span class="quiet-chip">No close package exceptions in this filtered population.</span>`}
  </section>`;
}

function reportExceptionsStepMarkup(report) {
  const rows = report.exceptions.slice(0, 12).map((item, index) => [...reportExceptionRow(item), `<button class="ghost small" data-report-drawer="exception" data-report-drawer-key="${index}">Detail</button>`]);
  return `<article class="panel report-step-panel risk-queue-panel" data-admin-section="approval-rules">
    <div class="panel-head"><div><span class="eyebrow">Exceptions</span><h2>Clear items needing attention</h2><p>Start with the open blockers that affect close readiness, support, or approval status.</p></div>${badge(`${report.exceptions.length} items`, report.exceptions.length ? "amber" : "green")}</div>
    ${report.exceptions.length ? table(["Loan", "Borrower", "Property", "Control Type", "Issue", "Owner", "Action", "Detail"], rows) : `<div class="empty-inline">No open report exceptions.</div>`}
    <div class="report-step-actions">
      <button class="ghost small" data-report-step="readiness">Back</button>
      <button class="primary small" data-report-step="support">${icon("check")}Validate Support</button>
    </div>
  </article>`;
}

function reportSupportStepMarkup(report) {
  const rows = report.evidenceRows.map((row, index) => [...evidenceCoverageRow(row), `<button class="ghost small" data-report-drawer="support" data-report-drawer-key="${index}">Detail</button>`]);
  return `<article class="panel report-step-panel evidence-coverage-panel">
    <div class="panel-head"><div><span class="eyebrow">Support</span><h2>Validate loan evidence coverage</h2><p>Check evidence, covenants, debt schedules, modifications, and confidence gaps before exporting.</p></div>${badge(`${report.evidenceCoverage}% covered`, report.evidenceCoverage >= 90 ? "green" : "amber")}</div>
    ${table(["Loan", "Borrower", "Required Terms", "Covenants", "Debt Schedule", "Modification", "Confidence", "Open Items", "Detail"], rows)}
    <div class="report-step-actions">
      <button class="ghost small" data-report-step="exceptions">Back</button>
      <button class="primary small" data-report-step="package">${icon("check")}Review Package</button>
    </div>
  </article>`;
}

function reportPackageStepMarkup(report) {
  return `<article class="panel report-step-panel close-preview-panel">
    <div class="panel-head"><div><span class="eyebrow">Package</span><h2>Export debt reporting package</h2><p>Preview the workbook contents for the current reporting scope, then export when ready.</p></div><button class="primary small" data-action="downloadClosePackage">${icon("export")}Export Debt Package</button></div>
    ${closePackagePreviewMarkup(report)}
    <div class="report-step-actions">
      <button class="ghost small" data-report-step="support">Back</button>
      <button class="ghost small" data-report-drawer="package" data-report-drawer-key="preview">${icon("report")}Workbook Detail</button>
    </div>
  </article>`;
}

function reportSupportingDetailMarkup(report) {
  return `<section class="report-supporting-detail">
    ${collapsibleSectionMarkup("Supporting Reports", "Status mix, exception mix, property rollup, maturities, workload, and checklist detail.", `<div class="reports-layout supporting-reports-layout">
      <article class="panel">
        <div class="panel-head"><div><h2>Loan Status Mix</h2><p>Control state across the active debt portfolio.</p></div></div>
        <div class="report-bars">${statusReportRows(report).join("")}</div>
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Exception Mix</h2><p>Warnings grouped by review issue.</p></div></div>
        <div class="exception-stack">${exceptionReportRows(report).join("")}</div>
      </article>
      <article class="panel wide-report property-rollup-panel">
        <div class="panel-head"><div><h2>Property Debt Rollup</h2><p>Loan counts, balance coverage, and control exceptions by property.</p></div></div>
        ${table(["Property", "Loans", "Debt Balance", "Coverage", "Open Exceptions", "Action"], propertyRollupRows(report))}
      </article>
      <article class="panel wide-report">
        <div class="panel-head"><div><h2>Debt Reporting Checklist</h2><p>Controls to clear before the debt reporting package is signed off.</p></div>${badge(`${report.closeChecklist.filter((item) => !item.ok).length} open`, report.closeChecklist.some((item) => !item.ok) ? "amber" : "green")}</div>
        <div class="close-checklist-grid">${report.closeChecklist.map(closeChecklistItem).join("")}</div>
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Upcoming Maturities</h2><p>Next loan maturities by record.</p></div></div>
        ${report.expirations.length ? table(["Loan", "Borrower", "Maturity", "Status"], report.expirations.map((item) => [item.id, escapeHtml(item.tenant), item.expiration || "Missing", badge(item.status, queueTone(item.status))])) : `<div class="empty-inline">No maturity dates available.</div>`}
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Reviewer & Approver Workload</h2><p>Assigned open work by person.</p></div></div>
        ${table(["User", "Reviews", "Approvals", "Locked"], workloadRows(report))}
      </article>
    </div>`, { className: "report-detail-disclosure", badge: badge("Details", "blue") })}
  </section>`;
}

function reportContextDrawerMarkup(report) {
  const drawer = state.reportDrawer || {};
  const record = (label, value) => `<div><dt>${escapeHtml(label)}</dt><dd>${value || "None"}</dd></div>`;
  let title = "Report Detail";
  let body = "";
  if (drawer.type === "exception") {
    const item = report.exceptions[Number(drawer.key)] || {};
    title = item.issue || "Exception Detail";
    body = `<dl class="drawer-record">
      ${record("Loan", escapeHtml(item.id || "Not captured"))}
      ${record("Borrower", escapeHtml(item.tenant || "Not captured"))}
      ${record("Property", escapeHtml(item.property || "Not captured"))}
      ${record("Owner", escapeHtml(item.owner || item.reviewer || item.approver || "Unassigned"))}
      ${record("Control Type", escapeHtml(item.type || "Report exception"))}
      ${record("Recommended Action", reportExceptionAction(item))}
    </dl>`;
  } else if (drawer.type === "support") {
    const item = report.evidenceRows[Number(drawer.key)] || {};
    title = `${item.id || "Loan"} Evidence`;
    body = `<dl class="drawer-record">
      ${record("Borrower", escapeHtml(item.tenant || "Not captured"))}
      ${record("Required Terms", item.requiredTerms || "")}
      ${record("Covenants", item.cam || "")}
      ${record("Debt Schedule", item.schedule || "")}
      ${record("Modification", item.amendment || "")}
      ${record("Confidence", item.confidence || "")}
      ${record("Open Items", Array.isArray(item.openItems) && item.openItems.length ? escapeHtml(item.openItems.join(", ")) : "No open support gaps")}
    </dl>`;
  } else if (drawer.type === "property") {
    const rows = closeReadinessByPropertyRows(report);
    const item = rows[Number(drawer.key)] || [];
    title = `${stripHtml(item[0] || "Property")} Readiness`;
    body = `<dl class="drawer-record">
      ${record("Leases", item[1] || "")}
      ${record("Ready", item[2] || "")}
      ${record("Open Exceptions", item[3] || "")}
      ${record("Evidence", item[4] || "")}
      ${record("Action", item[5] || "")}
    </dl>`;
  } else if (drawer.type === "owner") {
    const rows = closeReadinessByOwnerRows(report);
    const item = rows[Number(drawer.key)] || [];
    title = `${stripHtml(item[0] || "Owner")} Workload`;
    body = `<dl class="drawer-record">
      ${record("Open Reviews", item[1] || "")}
      ${record("Open Approvals", item[2] || "")}
      ${record("Aged Items", item[3] || "")}
      ${record("Exceptions", item[4] || "")}
    </dl>`;
  } else {
    title = "Debt Reporting Package";
    body = `<div class="close-preview-list">${closePackagePreviewMarkup(report)}</div>`;
  }
  return contextDrawerMarkup({
    eyebrow: "Report Detail",
    title: stripHtml(title),
    body,
    closeAction: "closeReportDrawer",
    className: "report-context-drawer",
    ariaLabel: title,
  });
}

function reportExceptionAction(item) {
  const route = item.route || "";
  const view = route === "approvals" ? "approvals" : route === "change" ? "change" : "workspace";
  return `<button class="ghost small" data-view="${escapeAttr(view)}">${icon("arrowRight")}Open ${escapeHtml(view === "workspace" ? "Review" : view)}</button>`;
}

function stripHtml(value) {
  return String(value || "").replace(/<[^>]*>/g, "").trim();
}

function reportStartHereMarkup(report) {
  const openChecklist = report.closeChecklist.filter((item) => !item.ok).length;
  const leasesNeedSupport = report.evidenceRows.filter((row) => row.openItems.length).length;
  const ready = report.leases.length > 0 && !openChecklist && !report.exceptions.length;
  const steps = [
    { label: "Close Status", detail: ready ? "Ready for sign-off" : `${openChecklist} close item${openChecklist === 1 ? "" : "s"} open`, ok: ready, target: ".close-readiness-panel" },
    { label: "Attention Items", detail: `${report.exceptions.length} item${report.exceptions.length === 1 ? "" : "s"}`, ok: report.exceptions.length === 0, target: ".risk-queue-panel" },
    { label: "Loan Evidence", detail: `${leasesNeedSupport} loan${leasesNeedSupport === 1 ? "" : "s"} need support`, ok: leasesNeedSupport === 0, target: ".evidence-coverage-panel" },
    { label: "Export", detail: "Close package ready to download", ok: report.leases.length > 0, target: ".close-preview-panel" },
  ];
  return workflowStepperMarkup("Close Dashboard Flow", "Start with close status, clear open items, then export the package.", steps, "report-flow-strip");
}

function portfolioReport() {
  const leases = filteredReportItems();
  const statusCounts = countBy(leases, (lease) => lease.status || "Draft");
  const exceptions = reportExceptions(leases);
  const closeChecklist = closeChecklistRows(leases, exceptions);
  const evidenceRows = evidenceCoverageRows(leases);
  const agingRows = agingBottleneckRows(leases, exceptions);
  const readiness = closeChecklist.length ? Math.round((closeChecklist.filter((item) => item.ok).length / closeChecklist.length) * 100) : 100;
  const evidenceChecks = evidenceRows.flatMap((row) => row.checks);
  const evidenceCoverage = evidenceChecks.length ? Math.round((evidenceChecks.filter((item) => item.ok).length / evidenceChecks.length) * 100) : 100;
  return {
    leases,
    statusCounts,
    exceptions,
    locked: leases.filter((lease) => lease.locked).length,
    closeChecklist,
    readiness,
    evidenceRows,
    evidenceCoverage,
    agingRows,
    expirations: leases
      .filter((lease) => lease.expiration)
      .sort((a, b) => (parseDate(a.expiration)?.getTime() || 0) - (parseDate(b.expiration)?.getTime() || 0))
      .slice(0, 6),
  };
}

function closePackageNarrative(report) {
  const openChecklist = report.closeChecklist.filter((item) => !item.ok);
  const openEvidence = report.evidenceRows.filter((row) => row.openItems.length);
  const locked = report.leases.filter((lease) => lease.locked).length;
  const pending = report.leases.filter((lease) => lease.status === "Pending Approval").length;
  const drafts = report.leases.filter((lease) => lease.status === "Draft").length;
  const amendments = report.leases.filter((lease) => Number(lease.version || 1) >= 2 || /amendment|change/i.test(`${lease.status} ${(lease.flags || []).join(" ")}`)).length;
  const ready = report.leases.length > 0 && !openChecklist.length && !report.exceptions.length && locked === report.leases.length;
  return {
    ready,
    locked,
    pending,
    drafts,
    amendments,
    openChecklist,
    openEvidence,
    title: ready ? "Close package is ready for sign-off" : "Close package needs review",
    proof: ready
    ? "The filtered loan population is locked, supported by loan evidence, and ready to export as a controller debt package."
      : "The package can be exported now, but the open items below should be reviewed before month-end sign-off.",
  };
}

function closePackageNarrativeMarkup(report) {
  const narrative = closePackageNarrative(report);
  const included = [
    ["Loan population", `${report.leases.length} filtered loan record${report.leases.length === 1 ? "" : "s"}`],
    ["Loan evidence coverage", `${report.evidenceRows.length - narrative.openEvidence.length}/${report.evidenceRows.length} complete`],
    ["Schedules", `${report.leases.filter((lease) => lease.scheduleSummary?.months || lease.scheduleSummary?.total_cash).length} with schedule support`],
    ["Approvals", `${narrative.locked} locked, ${narrative.pending} pending`],
    ["Modifications", `${narrative.amendments} version/change item${narrative.amendments === 1 ? "" : "s"}`],
    ["Covenant support", `${new Set(report.leases.map((lease) => lease.property).filter(Boolean)).size} property rollup${new Set(report.leases.map((lease) => lease.property).filter(Boolean)).size === 1 ? "" : "s"}`],
    ["Audit trail", "Approval rules, owner queues, and exception rows"],
  ];
  const exceptions = [
    ...narrative.openChecklist.slice(0, 3).map((item) => item.label),
    ...report.exceptions.slice(0, 3).map((item) => `${item.id}: ${item.issue}`),
  ].slice(0, 5);
  return `<article class="panel close-package-narrative ${narrative.ready ? "ready" : "review"}">
    <div class="close-package-hero">
      <div>
        ${badge(narrative.ready ? "Ready" : "Needs Review", narrative.ready ? "green" : "amber")}
        <h2>${escapeHtml(narrative.title)}</h2>
        <p>${escapeHtml(narrative.proof)}</p>
      </div>
      <button class="primary small" data-action="downloadClosePackage">${icon("export")}Export Debt Package</button>
    </div>
    <div class="close-package-proof-grid">
      ${included.map(([label, detail]) => `<div><strong>${escapeHtml(label)}</strong><span>${escapeHtml(detail)}</span></div>`).join("")}
    </div>
      ${exceptions.length ? `<div class="close-package-exceptions"><strong>Review before sign-off</strong>${exceptions.map((item) => `<span>${escapeHtml(item)}</span>`).join("")}</div>` : `<div class="close-package-exceptions clear"><strong>No debt package exceptions in this filtered population.</strong><span>Export includes narrative, executive summary, loan evidence coverage, risk queue, aging, population, property rollup, workload, maturities, and approval rules.</span></div>`}
  </article>`;
}

function filteredReportItems() {
  const filters = state.reportFilters;
  const from = filters.expirationFrom ? new Date(filters.expirationFrom) : null;
  const to = filters.expirationTo ? new Date(filters.expirationTo) : null;
  return portfolioItems().filter((item) => {
    const expiration = parseDate(item.expiration);
    if (filters.property && item.property !== filters.property) return false;
    if (filters.status && item.status !== filters.status) return false;
    if (filters.reviewer && item.reviewer !== filters.reviewer) return false;
    if (filters.approver && item.approver !== filters.approver) return false;
    if (filters.locked === "Locked" && !item.locked) return false;
    if (filters.locked === "Unlocked" && item.locked) return false;
    if (from && (!expiration || expiration < from)) return false;
    if (to && (!expiration || expiration > to)) return false;
    return true;
  });
}

function closeChecklistRows(leases, exceptions) {
  const rules = state.approvalRules.filter((rule) => rule.active !== 0 && rule.active !== false);
  return [
    { label: "All loans approved or intentionally open", ok: leases.every((lease) => lease.locked), detail: "Open loans remain in the debt reporting population." },
    { label: "No draft packages waiting on reviewer", ok: !leases.some((lease) => lease.status === "Draft"), detail: "Drafts should be submitted or scoped out before close." },
    { label: "No pending approval packages", ok: !leases.some((lease) => lease.status === "Pending Approval"), detail: "Approver action remains outstanding." },
    { label: "No unresolved report exceptions", ok: exceptions.length === 0, detail: "Open risk queue contains unresolved items." },
    { label: "All loans have maturity dates", ok: leases.every((lease) => lease.expiration), detail: "Maturity support is required for reporting and controls." },
    { label: "All loans have debt basis", ok: leases.every((lease) => Number(lease.rsf || 0) > 0), detail: "Debt basis is required for covenant and property rollups." },
    { label: "Approval rules configured", ok: rules.length > 0, detail: "At least one active property approval rule must exist." },
    { label: "Segregation of duties enforced", ok: rules.every((rule) => rule.enforce_segregation), detail: "Reviewer and approver should be separate control roles." },
  ];
}

function evidenceCoverageRows(leases) {
  return leases.map((lease) => {
    const warnings = `${(lease.warnings || []).join(" ")} ${(lease.flags || []).join(" ")}`.toLowerCase();
    const requiredOk = Boolean(lease.tenant && lease.property && lease.type && lease.rsf && lease.leaseCommencement && lease.rentCommencement && lease.expiration);
    const cam = normalizeCamTerms(lease.camTerms || {});
    const camOk = Boolean(cam.cam_eligible && cam.cam_eligible !== "Needs Review" && cam.allocation_basis && cam.allocation_basis !== "Not stated");
    const scheduleOk = Boolean(lease.scheduleSummary?.months || lease.scheduleSummary?.total_cash || (lease.id === state.lease.id && state.lease.rentSteps?.length));
    const amendmentOk = lease.route !== "change" || /amendment|change/i.test((lease.flags || []).join(" "));
    const confidenceOk = !lease.evidenceExceptionCount && !/warning|needs support|weak|evidence|missing/i.test(warnings);
    const checks = [
      { label: "Required Terms", ok: requiredOk },
      { label: "Covenants", ok: camOk },
      { label: "Debt Schedule", ok: scheduleOk },
      { label: "Modification Fields", ok: amendmentOk },
      { label: "Source Confidence", ok: confidenceOk },
    ];
    return { ...lease, checks, openItems: checks.filter((item) => !item.ok) };
  });
}

function evidenceCoverageRow(row) {
  const statusFor = (label) => row.checks.find((item) => item.label === label)?.ok;
  return [
    `<button class="text-link" data-queue-view="${row.route}" data-queue-id="${row.id}" data-backend-id="${row.backendId || ""}">${escapeHtml(row.id)}</button>`,
    escapeHtml(row.tenant),
    badge(statusFor("Required Terms") ? "Covered" : "Open", statusFor("Required Terms") ? "green" : "amber"),
    badge(statusFor("Covenants") ? "Covered" : "Open", statusFor("Covenants") ? "green" : "amber"),
    badge(statusFor("Debt Schedule") ? "Covered" : "Open", statusFor("Debt Schedule") ? "green" : "amber"),
    badge(statusFor("Modification Fields") ? "N/A or Covered" : "Open", statusFor("Modification Fields") ? "green" : "amber"),
    badge(statusFor("Source Confidence") ? "Clear" : "Needs Support", statusFor("Source Confidence") ? "green" : "amber"),
    row.evidenceExceptionCount ? `${row.evidenceExceptionCount} support item${row.evidenceExceptionCount === 1 ? "" : "s"}` : row.openItems.length ? escapeHtml(row.openItems.map((item) => item.label).join(", ")) : "None",
  ];
}

function agingBottleneckRows(leases, exceptions) {
  return leases
    .filter((lease) => !lease.locked || exceptions.some((item) => item.id === lease.id))
    .map((lease) => {
      const owner = lease.route === "approvals" ? lease.approver : lease.reviewer;
      const ageDays = reportAgeDays(lease.dueDate);
      const bottleneck = lease.route === "approvals"
        ? "Approver action"
        : lease.route === "change"
          ? "Amendment review"
          : /sent back/i.test(lease.status)
            ? "Reviewer response"
            : "Reviewer completion";
      return { ...lease, owner, ageDays, bottleneck };
    })
    .sort((a, b) => b.ageDays - a.ageDays || a.tenant.localeCompare(b.tenant));
}

function agingBottleneckRow(row) {
  return [
    `<button class="text-link" data-queue-view="${row.route}" data-queue-id="${row.id}" data-backend-id="${row.backendId || ""}">${escapeHtml(row.id)}</button>`,
    escapeHtml(row.tenant),
    badge(row.status, queueTone(row.status)),
    escapeHtml(row.owner || "Unassigned"),
    badge(`${row.ageDays} day${row.ageDays === 1 ? "" : "s"}`, row.ageDays >= 14 ? "amber" : row.ageDays >= 7 ? "orange" : "blue"),
    escapeHtml(row.bottleneck),
    `<button class="ghost small" data-queue-view="${row.route}" data-queue-id="${row.id}" data-backend-id="${row.backendId || ""}">${exceptionActionLabel(row)}</button>`,
  ];
}

function reportAgeDays(value) {
  const parsed = parseDate(value);
  if (!parsed) return 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  parsed.setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((today - parsed) / 86400000));
}

function closeChecklistItem(item) {
  return `<div class="close-check-item ${item.ok ? "ok" : "warn"}">
    <span>${icon(item.ok ? "review" : "shield")}</span>
    <div><strong>${escapeHtml(item.label)}</strong><small>${item.ok ? "Complete" : escapeHtml(item.detail)}</small></div>
    ${badge(item.ok ? "Pass" : "Open", item.ok ? "green" : "amber")}
  </div>`;
}

function countBy(items, fn) {
  return items.reduce((acc, item) => {
    const key = fn(item);
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
}

function reportExceptions(leases) {
  return leases.flatMap((lease) => {
    const issues = [];
    if (!lease.locked && lease.status === "Draft") issues.push("Draft not submitted");
    if (lease.route === "approvals") issues.push("Pending approver action");
    if (lease.route === "change") issues.push("Modification package open");
    if (lease.flags?.some((flag) => /warning|support|evidence|sent back|review/i.test(flag))) issues.push(lease.flags.join(", "));
    (lease.warnings || []).forEach((warning) => issues.push(warning));
    if (!lease.expiration) issues.push("Missing loan maturity date");
    if (!lease.rsf) issues.push("Missing debt basis for covenant/reporting");
    return [...new Set(issues)].map((issue) => ({ ...lease, issue }));
  });
}

function statusReportRows(report) {
  const statuses = ["Draft", "Pending Approval", "Approved & Locked", "Sent Back", "Change Request"];
  const max = Math.max(1, ...Object.values(report.statusCounts));
  return statuses.map((status) => {
    const count = report.statusCounts[status] || 0;
    return reportBar(status, count, max, queueTone(status));
  });
}

function reportBar(label, count, max, tone) {
  const width = Math.max(4, (count / max) * 100);
  return `<div class="report-bar-row">
    <div><strong>${label}</strong><span>${count} loan${count === 1 ? "" : "s"}</span></div>
    <div class="report-bar-track"><i class="${tone}" style="width:${width}%"></i></div>
  </div>`;
}

function exceptionReportRows(report) {
  const counts = countBy(report.exceptions, (item) => exceptionBucket(item.issue));
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  if (!entries.length) return [`<div class="empty-inline">No open exceptions.</div>`];
  const max = Math.max(...entries.map(([, count]) => count), 1);
  return entries.map(([label, count]) => reportBar(label, count, max, "amber"));
}

function exceptionBucket(issue) {
  if (/rsf|cam|covenant|debt basis/i.test(issue)) return "Covenant support";
  if (/date|expiration|commencement/i.test(issue)) return "Date support";
  if (/approval|approver/i.test(issue)) return "Approval workflow";
  if (/amendment|change/i.test(issue)) return "Amendments";
  if (/warning|evidence|support/i.test(issue)) return "Evidence support";
  return "Review workflow";
}

function reportExceptionRow(item) {
  return [
    `<button class="text-link" data-queue-view="${item.route}" data-queue-id="${item.id}" data-backend-id="${item.backendId || ""}">${escapeHtml(item.id)}</button>`,
    escapeHtml(item.tenant),
    `<button class="text-link property-link" data-property="${escapeAttr(item.property)}">${escapeHtml(item.property)}</button>`,
    escapeHtml(exceptionBucket(item.issue)),
    escapeHtml(item.issue),
    item.route === "approvals" ? item.approver : item.reviewer,
    `<button class="ghost small" data-queue-view="${item.route}" data-queue-id="${item.id}" data-backend-id="${item.backendId || ""}">${exceptionActionLabel(item)}</button>`,
  ];
}

function exceptionActionLabel(item) {
  const issue = `${item.issue || ""} ${item.route || ""}`;
  if (/approval|approver/i.test(issue)) return "Review Approval";
  if (/amendment|change/i.test(issue)) return "Open Amendment";
  if (/schedule|rent|gap|overlap|period/i.test(issue)) return "Review Schedule";
  if (/evidence|support|warning|confidence/i.test(issue)) return "Fix Evidence";
  if (/date|expiration|commencement/i.test(issue)) return "Fix Dates";
  return "Open Lease";
}

function workloadRows(report) {
  return Object.keys(appUsers()).map((user) => {
    const reviews = report.leases.filter((lease) => !lease.locked && lease.reviewer === user && ["workspace", "change"].includes(lease.route)).length;
    const approvals = report.leases.filter((lease) => !lease.locked && lease.approver === user && lease.route === "approvals").length;
    const locked = report.leases.filter((lease) => lease.locked && (lease.reviewer === user || lease.approver === user || lease.uploader === user)).length;
    return [user, String(reviews), String(approvals), String(locked)];
  });
}

function closeReadinessByPropertyRows(report) {
  const properties = [...new Set(report.leases.map((lease) => lease.property).filter(Boolean))].sort();
  return properties.map((property) => {
    const leases = report.leases.filter((lease) => lease.property === property);
    const exceptions = report.exceptions.filter((item) => item.property === property);
    const evidence = report.evidenceRows.filter((row) => row.property === property);
    const readyCount = leases.filter((lease) => lease.locked && !exceptions.some((item) => item.id === lease.id)).length;
    const evidenceRate = evidence.length ? Math.round((evidence.filter((row) => !row.openItems.length).length / evidence.length) * 100) : 100;
    return [
      `<button class="text-link property-link" data-property="${escapeAttr(property)}">${escapeHtml(property)}</button>`,
      String(leases.length),
      `${readyCount}/${leases.length}`,
      exceptions.length ? badge(String(exceptions.length), "amber") : badge("0", "green"),
      `${evidenceRate}%`,
      `<button class="ghost small" data-view="cam" data-cam-property-open="${escapeAttr(property)}">Open Covenants</button>`,
    ];
  });
}

function closeReadinessByOwnerRows(report) {
  return Object.keys(appUsers()).map((user) => {
    const openReviews = report.agingRows.filter((row) => row.owner === user && row.route !== "approvals").length;
    const openApprovals = report.agingRows.filter((row) => row.owner === user && row.route === "approvals").length;
    const aged = report.agingRows.filter((row) => row.owner === user && row.ageDays >= 7).length;
    const exceptions = report.exceptions.filter((row) => (row.route === "approvals" ? row.approver : row.reviewer) === user).length;
    return [
      escapeHtml(user),
      String(openReviews),
      String(openApprovals),
      aged ? badge(String(aged), "amber") : badge("0", "green"),
      exceptions ? badge(String(exceptions), "amber") : badge("0", "green"),
    ];
  });
}

function propertyRollupRows(report) {
  const profiles = propertyProfileMap();
  const properties = [...new Set(report.leases.map((lease) => lease.property).filter(Boolean))].sort();
  return properties.map((property) => {
    const leases = report.leases.filter((lease) => lease.property === property);
    const leasedRsf = leases.reduce((sum, lease) => sum + (lease.rsf || 0), 0);
    const totalRsf = profiles[property]?.totalRsf || 0;
    const occupancy = totalRsf ? `${Math.round((leasedRsf / totalRsf) * 100)}%` : "N/A";
    const exceptions = report.exceptions.filter((item) => item.property === property).length;
    return [
      `<button class="text-link property-link" data-property="${escapeAttr(property)}">${escapeHtml(property)}</button>`,
      String(leases.length),
      leasedRsf.toLocaleString("en-US"),
      occupancy,
      exceptions ? badge(String(exceptions), "amber") : badge("0", "green"),
      `<button class="ghost small" data-view="cam" data-cam-property-open="${escapeAttr(property)}">Open Covenants</button>`,
    ];
  });
}

function closePackagePreviewMarkup(report) {
  const tabs = [
    ["Package Narrative", report.leases.length ? `${closePackageNarrative(report).ready ? "Ready" : "Needs review"} close story` : "No population"],
    ["Executive Summary", `${report.leases.length} leases, ${report.exceptions.length} open exceptions`],
    ["Close Checklist", `${report.closeChecklist.filter((item) => !item.ok).length} open controls`],
    ["Items Needing Attention", `${report.exceptions.length} drilldown row${report.exceptions.length === 1 ? "" : "s"}`],
    ["Loan Evidence Coverage", `${report.evidenceRows.filter((row) => row.openItems.length).length} loan${report.evidenceRows.filter((row) => row.openItems.length).length === 1 ? "" : "s"} need support`],
    ["Aging & Bottlenecks", `${report.agingRows.length} open workflow item${report.agingRows.length === 1 ? "" : "s"}`],
    ["Loan Population", `${report.leases.length} filtered records`],
    ["Property Rollup", `${new Set(report.leases.map((lease) => lease.property).filter(Boolean)).size} propert${new Set(report.leases.map((lease) => lease.property).filter(Boolean)).size === 1 ? "y" : "ies"}`],
    ["Workload", `${Object.keys(appUsers()).length} users`],
    ["Expirations", `${report.expirations.length} upcoming rows`],
  ];
  return `<div class="close-preview-grid">
    ${tabs.map(([name, detail]) => `<div class="close-preview-item"><strong>${escapeHtml(name)}</strong><span>${escapeHtml(detail)}</span></div>`).join("")}
  </div>`;
}

function metric(label, value, link, glyph, color) {
  return `<article class="metric ${color}"><div>${icon(glyph)}</div><span>${label}</span><strong>${value}</strong><button class="text-link">${link}</button></article>`;
}

function table(headers, rows) {
  return `<div class="table-shell dense-table-shell ${state.tableDensity === "compact" ? "compact-table" : ""}"><table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((cell, index) => {
    const plain = String(cell).replace(/<[^>]*>/g, "").trim();
    const numeric = /^[$(]?[0-9,.-]+%?[)]?$/.test(plain) || /^[$0-9].*(RSF|months?|days?)$/i.test(plain);
    return `<td class="${[index === 0 ? "key-cell" : "", numeric ? "numeric-cell" : ""].filter(Boolean).join(" ")}">${cell}</td>`;
  }).join("")}</tr>`).join("")}</tbody></table></div>`;
}

function denseTableMarkup(headers, rows, options = {}) {
  const densityClass = options.compact || state.tableDensity === "compact" ? "compact-table" : "";
  return `<div class="table-shell dense-table-shell ${densityClass} ${escapeAttr(options.className || "")}"><table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((cell, index) => {
    const plain = String(cell).replace(/<[^>]*>/g, "").trim();
    const numeric = /^[$(]?[0-9,.-]+%?[)]?$/.test(plain) || /^[$0-9].*(RSF|months?|days?)$/i.test(plain);
    return `<td class="${[index === 0 ? "key-cell" : "", numeric ? "numeric-cell" : ""].filter(Boolean).join(" ")}">${cell}</td>`;
  }).join("")}</tr>`).join("")}</tbody></table></div>`;
}

function tableDensityControlMarkup() {
  return `<div class="table-density-control" role="group" aria-label="Table density">
    <span>Table density</span>
    <button class="${state.tableDensity !== "compact" ? "active" : ""}" data-table-density="comfortable">Comfortable</button>
    <button class="${state.tableDensity === "compact" ? "active" : ""}" data-table-density="compact">Compact</button>
  </div>`;
}

function recordlineStatusTone(status) {
  if (/lock|closed|approve|mapped|reconciled|validated|ready|pass|certified/i.test(status || "")) return "green";
  if (/review|ai|exception|prepared|changed|drift/i.test(status || "")) return "amber";
  if (/blocked|unmapped|fail/i.test(status || "")) return "orange";
  return "blue";
}

function recordlineFilteredTbRows() {
  const filters = state.recordlineFilters || {};
  const search = String(filters.search || "").trim().toLowerCase();
  return recordlineTrialBalanceRows.filter((row) => {
    const haystack = `${row.account} ${row.name} ${row.entity} ${row.property} ${row.status} ${row.ai}`.toLowerCase();
    return (!search || haystack.includes(search))
      && (!filters.entity || row.entity === filters.entity)
      && (!filters.property || row.property === filters.property)
      && (!filters.status || row.status === filters.status);
  });
}

function recordlineFilterOptions(values, selected, emptyLabel) {
  return filterOptions(["", ...new Set(values.filter(Boolean))], selected || "", emptyLabel);
}

function recordlineNav(active = "dashboard") {
  const items = [
    ["dashboard", "Dashboard", "home"],
    ["hierarchy", "Entities", "folder"],
    ["coa", "Chart", "journal"],
    ["tb", "Trial Balance", "checklist"],
    ["gl", "GL", "search"],
    ["journals", "Journals", "calculator"],
    ["reconciliations", "Reconciliations", "review"],
    ["operations", "Operations", "checklist"],
    ["production", "Production", "shield"],
    ["governance", "Governance", "shield"],
    ["close", "Close", "shield"],
    ["evidence", "Evidence", "lease"],
    ["migration", "Migration", "refresh"],
    ["audit", "Audit", "shield"],
  ];
  return `<nav class="payline-tabs recordline-tabs" aria-label="RecordLine workflow navigation">
    ${items.map(([key, label, glyph]) => `<button class="${active === key ? "active" : ""}" data-view="${key === "dashboard" ? "recordline" : `recordline-${key}`}">${icon(glyph)}<span>${label}</span></button>`).join("")}
  </nav>`;
}

function recordlineActionCardMarkup(action) {
  const attrs = action.drawer
    ? `data-recordline-drawer="${escapeAttr(action.drawer)}" data-recordline-key="${escapeAttr(action.key || "")}"`
    : `data-view="${escapeAttr(action.view || "recordline")}"`;
  return `<button class="quick-action" ${attrs}>
    <span>${icon(action.iconName || "review")}</span>
    <strong>${escapeHtml(action.title)}</strong>
    <small>${escapeHtml(action.detail)}</small>
    <em>${escapeHtml(action.cue || "Open review")}</em>
  </button>`;
}

function recordlinePersonaActionRailMarkup() {
  const staffActions = [
    {
      title: "Resolve TB variance",
      detail: "Start with accounts flagged for review, then open GL support before preparing any JE.",
      cue: "Staff path: TB -> GL -> Evidence",
      drawer: "tb",
      key: recordlineTrialBalanceRows.find((row) => /review/i.test(row.status))?.account || recordlineTrialBalanceRows[0]?.account || "",
      iconName: "warning",
    },
    {
      title: "Attach missing support",
      detail: `${recordlineEvidenceLinks.filter((row) => /needs/i.test(row.status)).length} evidence item(s) need reviewer disposition or source notes.`,
      cue: "Staff path: Evidence drawer",
      view: "recordline-evidence",
      iconName: "lease",
    },
    {
      title: "Clear JE review gap",
      detail: `${recordlineJournalEntries.filter((entry) => /prepared|needs/i.test(entry.status) || entry.unsupported).length} JE(s) need support, commentary, or reviewer ownership.`,
      cue: "Staff path: JE packet",
      drawer: "journal",
      key: recordlineJournalEntries.find((entry) => /prepared|needs/i.test(entry.status) || entry.unsupported)?.id || recordlineJournalEntries[0]?.id || "",
      iconName: "calculator",
    },
  ];
  const controllerActions = [
    {
      title: "Confirm close blockers",
      detail: `${recordlineCloseChecklists.reduce((sum, item) => sum + Number(item.blockers || 0), 0)} close blocker(s) feed signoff confidence and package readiness.`,
      cue: "Controller path: Close readiness",
      view: "recordline-close",
      iconName: "shield",
    },
    {
      title: "Review governance exceptions",
      detail: `${(recordlineGovernanceModel().exceptions || []).length} governance item(s) affect access, export, or SOD posture.`,
      cue: "Controller path: Governance queue",
      view: "recordline-governance",
      iconName: "review",
    },
    {
      title: "Check package evidence",
      detail: "Controller exports should be generated only after support gaps, audit posture, and release evidence are clear.",
      cue: "Controller path: Packages",
      view: "recordline-close",
      iconName: "export",
    },
  ];
  return `<section class="payline-dashboard-grid recordline-dashboard-grid">
    <article class="panel">
      <div class="panel-head"><div><h2>Staff Accountant Next Actions</h2><p>Work the accounting exceptions in the order that clears review fastest.</p></div>${badge("Prepare", "blue")}</div>
      <div class="payline-stack">${staffActions.map(recordlineActionCardMarkup).join("")}</div>
    </article>
    <article class="panel">
      <div class="panel-head"><div><h2>Controller Confidence Checks</h2><p>Focus on blockers, controls, and package readiness before approving or exporting.</p></div>${badge("Signoff", "green")}</div>
      <div class="payline-stack">${controllerActions.map(recordlineActionCardMarkup).join("")}</div>
    </article>
  </section>`;
}

function recordlineDashboardView() {
  const tbRows = recordlineFilteredTbRows();
  const reviewRows = recordlineTrialBalanceRows.filter((row) => /review/i.test(row.status));
  const governance = recordlineGovernanceModel();
  const governanceExceptions = (governance.exceptions || []).filter((item) => !/resolved|closed/i.test(item.severity || ""));
  return `${topbar("RecordLine", "AI-native accounting infrastructure for real estate operators.", `<button class="primary small" data-view="recordline-tb">${icon("checklist")}Review TB</button><button class="ghost small" data-view="recordline-migration">${icon("refresh")}Open Migration</button><button class="ghost small" data-view="recordline-governance">${icon("shield")}Governance</button>`)}
    ${recordlineNav("dashboard")}
    ${readinessStripMarkup([
      { label: "Operating Mode", value: "Modular", detail: "Works in RecordLine or alongside ERP", tone: "green", iconName: "settings" },
      { label: "TB Review", value: `${reviewRows.length} open`, detail: "AI-highlighted exceptions", tone: reviewRows.length ? "amber" : "green", iconName: "checklist" },
      { label: "Evidence", value: "Native", detail: "Support linked to accounting objects", tone: "blue", iconName: "lease" },
      { label: "Ops Intel", value: recordlineIntelligenceSignals.filter((item) => /high|critical/i.test(item.severity)).length, detail: "needs attention now", tone: "amber", iconName: "warning" },
      { label: "Governance", value: governanceExceptions.length, detail: "control items", tone: governanceExceptions.length ? "amber" : "green", iconName: "shield" },
      { label: "Close", value: recordlineCloseChecklists.filter((item) => /blocked/i.test(item.status)).length, detail: "blocked scopes", tone: recordlineCloseChecklists.some((item) => /blocked/i.test(item.status)) ? "amber" : "green", iconName: "shield" },
      { label: "Integrations", value: "6 modules", detail: "LeaseLine, LoanLine, AssetLine, PayLine, CloseLine, OrgLine", tone: "blue", iconName: "refresh" },
    ], { className: "recordline-readiness-strip" })}
    ${recordlinePersonaActionRailMarkup()}
    <section class="payline-dashboard-grid recordline-dashboard-grid">
      <article class="panel">
        <div class="panel-head"><div><h2>Accounting Focus</h2><p>Entity hierarchy, COA, trial balance, GL drilldown, journals, reconciliations, and migration support stay in one calm review surface.</p></div>${badge("M1", "blue")}</div>
        <div class="operational-grid">
          ${operationalCardMarkup({ label: "Entities", value: recordlineEntities.length, detail: "Legal and property hierarchy", tone: "blue", iconName: "folder" })}
          ${operationalCardMarkup({ label: "Chart Accounts", value: recordlineAccounts.length, detail: "Mapped across ERP sources", tone: "green", iconName: "journal" })}
          ${operationalCardMarkup({ label: "TB Rows", value: tbRows.length, detail: "Current period sample", tone: "blue", iconName: "checklist" })}
          ${operationalCardMarkup({ label: "Journals", value: recordlineJournalEntries.length, detail: "Draft to locked workflow", tone: "amber", iconName: "calculator" })}
          ${operationalCardMarkup({ label: "Reconciliations", value: recordlineReconciliations.filter((row) => !/reconciled/i.test(row.status)).length, detail: "open reviewer tie-outs", tone: "amber", iconName: "review" })}
          ${operationalCardMarkup({ label: "Operation Tasks", value: recordlineOperationTasks.filter((row) => !/done|closed/i.test(row.status || "")).length, detail: "recurring work queue", tone: "blue", iconName: "checklist" })}
          ${operationalCardMarkup({ label: "Close Packages", value: recordlineClosePackages.length, detail: "controller-ready exports", tone: "green", iconName: "export" })}
        </div>
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>AI Review Queue</h2><p>Embedded accounting intelligence stays review-gated and evidence-aware.</p></div>${badge(`${reviewRows.length} exceptions`, reviewRows.length ? "amber" : "green")}</div>
        <div class="payline-stack">
          ${reviewRows.map((row) => `<button class="quick-action" data-recordline-drawer="tb" data-recordline-key="${escapeAttr(row.account)}"><span>${icon("warning")}</span><strong>${escapeHtml(row.account)} | ${escapeHtml(row.name)}</strong><small>${escapeHtml(row.ai)}</small></button>`).join("")}
          <button class="quick-action" data-view="recordline-migration"><span>${icon("refresh")}</span><strong>AI account mapping</strong><small>Review ERP mappings before migration batches affect accounting records.</small></button>
          <button class="quick-action" data-view="recordline-operations"><span>${icon("warning")}</span><strong>What needs attention</strong><small>${escapeHtml(recordlineIntelligenceSignals[0]?.summary || "No high-risk operations signals.")}</small></button>
          <button class="quick-action" data-view="recordline-governance"><span>${icon("shield")}</span><strong>Governance readiness</strong><small>${escapeHtml((governance.exceptions || [])[0]?.summary || "No open governance exceptions.")}</small></button>
          <button class="quick-action" data-view="recordline-close"><span>${icon("shield")}</span><strong>Close management</strong><small>${escapeHtml(recordlineCloseChecklists[0]?.summary || "Close checklists are ready.")}</small></button>
        </div>
      </article>
    </section>`;
}

function recordlineHierarchyView() {
  return `${topbar("Entity + Property Hierarchy", "Legal entities, properties, books, and source-system mappings without ERP lock-in.", `<button class="ghost small" data-view="recordline-migration">${icon("refresh")}Map ERP Source</button>`)}
    ${recordlineNav("hierarchy")}
    ${readinessStripMarkup([
      { label: "Hierarchy", value: "Account-scoped", detail: "Entity/property mappings", tone: "green", iconName: "folder" },
      { label: "ERP Mode", value: "Optional", detail: "Works with Yardi, MRI, RealPage, NetSuite, Sage", tone: "blue", iconName: "settings" },
      { label: "Future Modules", value: "Ready", detail: "CloseLine, RevLine, DealLine, reporting", tone: "blue", iconName: "refresh" },
    ])}
    ${denseTableMarkup(["Entity", "Type", "Properties", "Basis", "Source"], recordlineEntities.map((entity) => [
      `<strong>${escapeHtml(entity.code)}</strong><br><span>${escapeHtml(entity.name)}</span>`,
      escapeHtml(entity.type),
      escapeHtml(entity.properties.join(", ")),
      escapeHtml(entity.basis),
      `<span class="status-chip blue">${escapeHtml(entity.erp)}</span>`,
    ]), { className: "recordline-table" })}`;
}

function recordlineCoaView() {
  return `${topbar("Chart of Accounts", "ERP-agnostic account architecture with AI-assisted mapping and reviewer control.", `<button class="ghost small" data-view="recordline-migration">${icon("refresh")}Review Mappings</button>`)}
    ${recordlineNav("coa")}
    ${denseTableMarkup(["Account", "Type", "Normal", "Category", "Mapping", "Source"], recordlineAccounts.map((account) => [
      `<strong>${escapeHtml(account.number)}</strong><br><span>${escapeHtml(account.name)}</span>`,
      escapeHtml(account.type),
      escapeHtml(account.normal),
      escapeHtml(account.category),
      `<span class="status-chip ${recordlineStatusTone(account.mapping)}">${escapeHtml(account.mapping)}</span>`,
      escapeHtml(account.source),
    ]), { className: "recordline-table" })}`;
}

function recordlineTrialBalanceView() {
  const rows = recordlineFilteredTbRows();
  const filters = state.recordlineFilters || {};
  const total = rows.reduce((sum, row) => sum + Number(row.ending || 0), 0);
  const reviewRows = rows.filter((row) => /review/i.test(row.status) || Math.abs(Number(row.activity || 0)) >= 100000);
  return `${topbar("Trial Balance", "Ingest, validate, and review balances with drilldown instead of spreadsheet sprawl.", `${tableDensityControlMarkup()}<button class="ghost small" data-view="recordline-gl">${icon("search")}Open GL</button>`)}
    ${recordlineNav("tb")}
    ${compactFilterBarMarkup({
      className: "recordline-filter-bar",
      primary: [
        `<label class="field"><span>Search</span><input data-recordline-filter="search" value="${escapeAttr(filters.search || "")}" placeholder="Account, property, AI note" /></label>`,
        `<label class="field"><span>Entity</span><select data-recordline-filter="entity">${recordlineFilterOptions(recordlineTrialBalanceRows.map((row) => row.entity), filters.entity, "All entities")}</select></label>`,
        `<label class="field"><span>Property</span><select data-recordline-filter="property">${recordlineFilterOptions(recordlineTrialBalanceRows.map((row) => row.property), filters.property, "All properties")}</select></label>`,
        `<label class="field"><span>Status</span><select data-recordline-filter="status">${recordlineFilterOptions(recordlineTrialBalanceRows.map((row) => row.status), filters.status, "All statuses")}</select></label>`,
      ],
      actions: [{ label: "Clear", action: "resetRecordlineFilters" }],
    })}
    ${readinessStripMarkup([
      { label: "Rows", value: rows.length, detail: "filtered trial balance", tone: "blue", iconName: "checklist" },
      { label: "Net Balance", value: money(total), detail: "sample ending balance", tone: Math.abs(total) < 1 ? "green" : "amber", iconName: "calculator" },
      { label: "AI Exceptions", value: rows.filter((row) => /review/i.test(row.status)).length, detail: "review-gated", tone: rows.some((row) => /review/i.test(row.status)) ? "amber" : "green", iconName: "warning" },
    ])}
    <section class="payline-dashboard-grid recordline-dashboard-grid">
      <article class="panel">
        <div class="panel-head"><div><h2>TB Review Queue</h2><p>Start with balances that need explanation, support, or GL drilldown before the table review.</p></div>${badge(`${reviewRows.length} focus`, reviewRows.length ? "amber" : "green")}</div>
        <div class="payline-stack">
          ${reviewRows.slice(0, 4).map((row) => recordlineActionCardMarkup({
            title: `${row.account} | ${row.name}`,
            detail: `${row.entity} / ${row.property}: ${money(row.activity)} activity, ${money(row.ending)} ending. ${row.ai}`,
            cue: /review/i.test(row.status) ? "Review exception" : "Explain material activity",
            drawer: "tb",
            key: row.account,
            iconName: /review/i.test(row.status) ? "warning" : "search",
          })).join("") || recordlineActionCardMarkup({ title: "No TB exceptions", detail: "Filtered trial balance has no review-gated balances.", cue: "Continue close review", view: "recordline-close", iconName: "check" })}
        </div>
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Controller Tie-Out Lens</h2><p>Keep signoff focused on whether balances have support, movement explanations, and close impact.</p></div>${badge(Math.abs(total) < 1 ? "Balanced" : "Attention", Math.abs(total) < 1 ? "green" : "amber")}</div>
        <div class="operational-grid">
          ${operationalCardMarkup({ label: "Material Activity", value: rows.filter((row) => Math.abs(Number(row.activity || 0)) >= 100000).length, detail: "needs movement explanation", tone: "amber", iconName: "calculator" })}
          ${operationalCardMarkup({ label: "Evidence Ready", value: rows.filter((row) => /evidence ready/i.test(row.status)).length, detail: "support linked", tone: "green", iconName: "lease" })}
          ${operationalCardMarkup({ label: "Net Balance", value: money(total), detail: "current filter", tone: Math.abs(total) < 1 ? "green" : "amber", iconName: "shield" })}
        </div>
      </article>
    </section>
    ${denseTableMarkup(["Account", "Entity", "Property", "Beginning", "Activity", "Ending", "Status", "Detail"], rows.map((row) => [
      `<strong>${escapeHtml(row.account)}</strong><br><span>${escapeHtml(row.name)}</span>`,
      escapeHtml(row.entity),
      escapeHtml(row.property),
      money(row.beginning),
      money(row.activity),
      money(row.ending),
      `<span class="status-chip ${recordlineStatusTone(row.status)}">${escapeHtml(row.status)}</span>`,
      `<button class="ghost small" data-recordline-drawer="tb" data-recordline-key="${escapeAttr(row.account)}">${icon("search")}Open</button>`,
    ]), { className: "recordline-table" })}
    ${recordlineContextDrawerMarkup()}`;
}

function recordlineGlView() {
  const filters = state.recordlineFilters || {};
  const rows = recordlineGlTransactions.filter((row) => !filters.source || row.source === filters.source);
  const missingEvidence = rows.filter((row) => !/attached|ready|schedule|rent roll|invoice/i.test(row.evidence || ""));
  const materialRows = rows.filter((row) => Math.max(Number(row.debit || 0), Number(row.credit || 0)) >= 50000);
  return `${topbar("General Ledger Drilldown", "Move from balance to transaction, source module, evidence, and journal support.", `<button class="ghost small" data-view="recordline-tb">${icon("checklist")}Back to TB</button>`)}
    ${recordlineNav("gl")}
    ${compactFilterBarMarkup({
      className: "recordline-filter-bar",
      primary: [
        `<label class="field"><span>Source</span><select data-recordline-filter="source">${recordlineFilterOptions(recordlineGlTransactions.map((row) => row.source), filters.source, "All sources")}</select></label>`,
      ],
      actions: [{ label: "Clear", action: "resetRecordlineFilters" }],
    })}
    <section class="payline-dashboard-grid recordline-dashboard-grid">
      <article class="panel">
        <div class="panel-head"><div><h2>GL Drilldown Focus</h2><p>Review source activity by materiality, evidence posture, and module attribution before jumping into journals.</p></div>${badge(`${materialRows.length} material`, materialRows.length ? "amber" : "green")}</div>
        <div class="payline-stack">
          ${materialRows.slice(0, 4).map((row) => recordlineActionCardMarkup({
            title: `${row.id} | ${row.account}`,
            detail: `${row.entity} / ${row.property}: ${money(row.debit || row.credit)} from ${row.source}. ${row.memo}`,
            cue: row.evidence ? `Evidence: ${row.evidence}` : "Evidence needed",
            drawer: "gl",
            key: row.id,
            iconName: row.evidence ? "search" : "warning",
          })).join("") || recordlineActionCardMarkup({ title: "No material GL focus items", detail: "Current source filter has no material activity requiring review.", cue: "Return to TB", view: "recordline-tb", iconName: "check" })}
        </div>
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Accounting Context</h2><p>Controllers need traceability; staff need the fastest path from transaction to support.</p></div>${badge("Source-aware", "blue")}</div>
        <div class="operational-grid">
          ${operationalCardMarkup({ label: "Transactions", value: rows.length, detail: "current filter", tone: "blue", iconName: "journal" })}
          ${operationalCardMarkup({ label: "Evidence Gaps", value: missingEvidence.length, detail: "needs source support", tone: missingEvidence.length ? "amber" : "green", iconName: "warning" })}
          ${operationalCardMarkup({ label: "Sources", value: new Set(rows.map((row) => row.source)).size, detail: "module/ERP attribution", tone: "green", iconName: "refresh" })}
        </div>
      </article>
    </section>
    ${denseTableMarkup(["Transaction", "Date", "Account", "Entity", "Property", "Debit", "Credit", "Source", "Evidence"], rows.map((row) => [
      `<button class="link-button" data-recordline-drawer="gl" data-recordline-key="${escapeAttr(row.id)}">${escapeHtml(row.id)}</button><br><span>${escapeHtml(row.memo)}</span>`,
      escapeHtml(row.date),
      escapeHtml(row.account),
      escapeHtml(row.entity),
      escapeHtml(row.property),
      money(row.debit),
      money(row.credit),
      `<span class="status-chip blue">${escapeHtml(row.source)}</span>`,
      escapeHtml(row.evidence),
    ]), { className: "recordline-table" })}
    ${recordlineContextDrawerMarkup()}`;
}

function recordlineJournalView() {
  const needsReview = recordlineJournalEntries.filter((entry) => /prepared|needs/i.test(entry.status) || entry.unsupported);
  const aiDrafted = recordlineJournalEntries.filter((entry) => entry.aiDrafted).length;
  const locked = recordlineJournalEntries.filter((entry) => /locked/i.test(entry.status)).length;
  const lineageCount = recordlineJournalEntries.filter((entry) => entry.lineageAction && entry.lineageAction !== "Original").length;
  const reopened = recordlinePeriodLocks.filter((lock) => /reopen/i.test(lock.state));
  const lineageEntries = recordlineJournalEntries.filter((entry) => entry.lineageAction && entry.lineageAction !== "Original");
  return `${topbar("Journal Entries", "Draft, review, approve, and lock balanced entries with linked evidence.", `<button class="ghost small" data-view="recordline-evidence">${icon("lease")}Evidence</button>`)}
    ${recordlineNav("journals")}
    ${readinessStripMarkup([
      { label: "Needs Review", value: needsReview.length, detail: "prepared or unsupported JEs", tone: needsReview.length ? "amber" : "green", iconName: "review" },
      { label: "AI Drafted", value: aiDrafted, detail: "human review required", tone: aiDrafted ? "blue" : "green", iconName: "calculator" },
      { label: "Locked", value: locked, detail: "approved audit records", tone: locked ? "green" : "blue", iconName: "shield" },
      { label: "Lineage Events", value: lineageCount, detail: "reversals and supersessions", tone: lineageCount ? "amber" : "green", iconName: "change" },
    ], { className: "recordline-readiness-strip" })}
    <section class="payline-dashboard-grid recordline-dashboard-grid">
      <article class="panel">
        <div class="panel-head"><div><h2>JE Review Packets</h2><p>Each packet answers what changed, what lacks support, and what the reviewer should do next.</p></div>${badge(`${needsReview.length} open`, needsReview.length ? "amber" : "green")}</div>
        <div class="payline-stack">
          ${needsReview.map((entry) => recordlineActionCardMarkup({
            title: `${entry.id} | ${entry.title}`,
            detail: `${entry.aiDrafted ? "AI drafted" : "Human prepared"} by ${entry.preparer}; ${Number(entry.support || 0)} support link(s), ${Number(entry.unsupported || 0)} gap(s). ${entry.reviewerSummary}`,
            cue: entry.unsupported ? "Add support or reviewer note" : "Review and route approval",
            drawer: "journal",
            key: entry.id,
            iconName: entry.unsupported ? "warning" : "review",
          })).join("") || recordlineActionCardMarkup({ title: "No JE packets need review", detail: "Prepared, unsupported, and needs-review entries are clear.", cue: "Review locked lineage", view: "recordline-journals", iconName: "check" })}
        </div>
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Control Signals</h2><p>Locked entries stay immutable while exceptions and lineage remain visible for controller signoff.</p></div>${badge(lineageEntries.length ? "Lineage visible" : "Current", lineageEntries.length ? "amber" : "green")}</div>
        <div class="operational-grid">
          ${operationalCardMarkup({ label: "Support Gaps", value: recordlineJournalEntries.reduce((sum, entry) => sum + Number(entry.unsupported || 0), 0), detail: "evidence or notes missing", tone: recordlineJournalEntries.some((entry) => entry.unsupported) ? "amber" : "green", iconName: "warning" })}
          ${operationalCardMarkup({ label: "Reviewer Notes", value: recordlineJournalEntries.filter((entry) => entry.reviewer && !/unassigned/i.test(entry.reviewer)).length, detail: "human review captured", tone: "green", iconName: "review" })}
          ${operationalCardMarkup({ label: "Period Locks", value: recordlinePeriodLocks.length, detail: "soft/hard close controls", tone: "blue", iconName: "shield" })}
          ${operationalCardMarkup({ label: "Emergency Reopens", value: reopened.length, detail: "reason + authority logged", tone: reopened.length ? "amber" : "green", iconName: "change" })}
          ${operationalCardMarkup({ label: "Lineage Items", value: lineageEntries.length, detail: "reversal/supersession history", tone: lineageEntries.length ? "amber" : "green", iconName: "change" })}
        </div>
      </article>
    </section>
    <section class="panel">
      <div class="panel-head"><div><h2>Period Lock Signals</h2><p>Closed periods stay calm on the surface and strict underneath.</p></div>${badge("CloseLine-ready", "blue")}</div>
      ${denseTableMarkup(["Period", "Scope", "State", "Authority", "Control", "Version"], recordlinePeriodLocks.map((lock) => [
        `<strong>${escapeHtml(lock.period)}</strong><br><span>${escapeHtml(lock.book)}</span>`,
        escapeHtml(lock.scope),
        `<span class="status-chip ${recordlineStatusTone(lock.state)}">${escapeHtml(lock.state)}</span>`,
        escapeHtml(lock.actor),
        `${escapeHtml(lock.reason)}${lock.reopen ? `<br><small>${escapeHtml(lock.reopen)}</small>` : ""}`,
        `v${Number(lock.version || 1)}`,
      ]), { className: "recordline-table" })}
    </section>
    ${denseTableMarkup(["Journal", "Review Path", "Period", "Debit", "Credit", "Status", "Support", "Detail"], recordlineJournalEntries.map((entry) => [
      `<strong>${escapeHtml(entry.id)}</strong><br><span>${escapeHtml(entry.title)}</span>`,
      `${entry.aiDrafted ? badge("AI drafted", "blue") : badge("Human prepared", "green")}<br><small>${escapeHtml(entry.preparer)} -> ${escapeHtml(entry.reviewer)} -> ${escapeHtml(entry.approver)}</small>`,
      escapeHtml(entry.period),
      money(entry.debit),
      money(entry.credit),
      `<span class="status-chip ${recordlineStatusTone(entry.status)}">${escapeHtml(entry.status)}</span>`,
      `${escapeHtml(entry.evidence)}<br><small>${Number(entry.support || 0)} linked | ${Number(entry.unsupported || 0)} gap${Number(entry.unsupported || 0) === 1 ? "" : "s"}</small>`,
      `<button class="ghost small" data-recordline-drawer="journal" data-recordline-key="${escapeAttr(entry.id)}">${icon("review")}Review</button>`,
    ]), { className: "recordline-table" })}`;
}

function recordlineReconciliationView() {
  const openCount = recordlineReconciliations.filter((row) => !/reconciled/i.test(row.status)).length;
  const openRecons = recordlineReconciliations.filter((row) => !/reconciled/i.test(row.status) || Math.abs(Number(row.variance || 0)) > 0);
  const highRisk = recordlineReconciliations.filter((row) => /high/i.test(row.risk));
  return `${topbar("Account Reconciliations", "Tie GL balances to evidence, subledgers, and reviewer support without turning close into a maze.", `<button class="ghost small" data-view="recordline-gl">${icon("search")}Open GL</button><button class="ghost small" data-view="recordline-evidence">${icon("lease")}Evidence</button>`)}
    ${recordlineNav("reconciliations")}
    ${readinessStripMarkup([
      { label: "Open Items", value: openCount, detail: "review-gated tie-outs", tone: openCount ? "amber" : "green", iconName: "warning" },
      { label: "Ledger Integrity", value: "Variance tracked", detail: "GL vs support balance", tone: "blue", iconName: "calculator" },
      { label: "Close Readiness", value: openCount ? "Attention" : "Ready", detail: "feeds CloseLine later", tone: openCount ? "amber" : "green", iconName: "shield" },
    ])}
    <section class="payline-dashboard-grid recordline-dashboard-grid">
      <article class="panel">
        <div class="panel-head"><div><h2>Reconciliation Variance Queue</h2><p>Work the variance, evidence, and review owner before the full reconciliation table.</p></div>${badge(`${openRecons.length} focus`, openRecons.length ? "amber" : "green")}</div>
        <div class="payline-stack">
          ${openRecons.map((row) => recordlineActionCardMarkup({
            title: `${row.id} | ${row.name}`,
            detail: `${row.entity} / ${row.property}: ${money(row.variance)} variance. ${row.ai}`,
            cue: /evidence/i.test(row.status) ? "Attach support before close" : "Explain variance and route review",
            drawer: "reconciliation",
            key: row.id,
            iconName: /high/i.test(row.risk) ? "warning" : "review",
          })).join("") || recordlineActionCardMarkup({ title: "No reconciliation variances", detail: "All reconciliations in the current sample tie to support.", cue: "Continue close packet", view: "recordline-close", iconName: "check" })}
        </div>
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Controller Recon Risk</h2><p>Controller review starts with unresolved variance, evidence posture, and close impact.</p></div>${badge(highRisk.length ? `${highRisk.length} high risk` : "Controlled", highRisk.length ? "amber" : "green")}</div>
        <div class="operational-grid">
          ${operationalCardMarkup({ label: "Open Recons", value: openCount, detail: "review-gated tie-outs", tone: openCount ? "amber" : "green", iconName: "review" })}
          ${operationalCardMarkup({ label: "Net Variance", value: money(recordlineReconciliations.reduce((sum, row) => sum + Number(row.variance || 0), 0)), detail: "across sample recons", tone: openCount ? "amber" : "green", iconName: "calculator" })}
          ${operationalCardMarkup({ label: "High Risk", value: highRisk.length, detail: "close blocker candidates", tone: highRisk.length ? "amber" : "green", iconName: "warning" })}
        </div>
      </article>
    </section>
    ${denseTableMarkup(["Reconciliation", "Entity", "Property", "GL", "Support", "Variance", "Risk", "Status", "Detail"], recordlineReconciliations.map((row) => [
      `<strong>${escapeHtml(row.id)}</strong><br><span>${escapeHtml(row.account)} | ${escapeHtml(row.name)}</span>`,
      escapeHtml(row.entity),
      escapeHtml(row.property),
      money(row.gl),
      money(row.support),
      money(row.variance),
      `<span class="status-chip ${recordlineStatusTone(row.risk)}">${escapeHtml(row.risk)}</span>`,
      `<span class="status-chip ${recordlineStatusTone(row.status)}">${escapeHtml(row.status)}</span>`,
      `<button class="ghost small" data-recordline-drawer="reconciliation" data-recordline-key="${escapeAttr(row.id)}">${icon("review")}Review</button>`,
    ]), { className: "recordline-table" })}
    ${recordlineContextDrawerMarkup()}`;
}

function recordlineOperationsView() {
  const highRisk = recordlineIntelligenceSignals.filter((item) => /high|critical/i.test(item.severity));
  const staleTasks = recordlineOperationTasks.filter((task) => Number(task.stale) >= 70);
  return `${topbar("Accounting Operations Intelligence", "Recurring work, reviewer queues, and risk signals focused on what needs attention now.", `<button class="ghost small" data-view="recordline-journals">${icon("calculator")}Open JEs</button><button class="ghost small" data-view="recordline-reconciliations">${icon("review")}Open Recons</button>`)}
    ${recordlineNav("operations")}
    ${readinessStripMarkup([
      { label: "Open Tasks", value: recordlineOperationTasks.length, detail: "recurring accounting work", tone: "blue", iconName: "checklist" },
      { label: "High Risk", value: highRisk.length, detail: "review now", tone: highRisk.length ? "amber" : "green", iconName: "warning" },
      { label: "Stale Queues", value: staleTasks.length, detail: "escalation candidates", tone: staleTasks.length ? "amber" : "green", iconName: "review" },
      { label: "Summary", value: "AI-assisted", detail: "reviewer remains in control", tone: "blue", iconName: "shield" },
    ], { className: "recordline-readiness-strip" })}
    <section class="payline-dashboard-grid recordline-dashboard-grid">
      <article class="panel">
        <div class="panel-head"><div><h2>Recurring Operations</h2><p>Monthly JEs, reconciliation schedules, and close cadence items become lightweight reviewer tasks.</p></div>${badge("Continuous", "green")}</div>
        ${denseTableMarkup(["Task", "Owner", "Due", "Stale"], recordlineOperationTasks.map((task) => [
          `<strong>${escapeHtml(task.title)}</strong><br><span>${escapeHtml(task.workflow)} | ${escapeHtml(task.priority)}</span>`,
          escapeHtml(task.owner),
          escapeHtml(task.due),
          `<span class="status-chip ${Number(task.stale) >= 70 ? "amber" : "green"}">${Number(task.stale)}%</span><br><small>${escapeHtml(task.summary)}</small>`,
        ]), { className: "recordline-table" })}
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>What Needs Attention</h2><p>Risk scoring combines JE support, reconciliation anomalies, stale evidence, failed syncs, and reviewer bottlenecks.</p></div>${badge(`${highRisk.length} high risk`, highRisk.length ? "amber" : "green")}</div>
        <div class="payline-stack">
          ${recordlineIntelligenceSignals.map((signal) => `<button class="quick-action"><span>${icon(signal.severity === "Critical" ? "warning" : "review")}</span><strong>${escapeHtml(signal.type)} | ${escapeHtml(signal.object)}</strong><small>${Number(signal.score)} risk | ${escapeHtml(signal.summary)} ${escapeHtml(signal.action)}</small></button>`).join("")}
        </div>
      </article>
    </section>`;
}

function recordlineProductionView() {
  const production = recordlineProductionModel();
  const checks = production.checks || recordlineDeploymentChecks;
  const evidence = production.resilience_evidence || recordlineResilienceEvidence;
  const jobs = production.jobs || {};
  const connectorSync = production.connector_sync || {};
  const exports = production.exports || {};
  const releaseLineage = production.release_lineage || {};
  const releaseTimeline = releaseLineage.timeline || [];
  const releaseComparison = releaseLineage.comparison || {};
  const comparisonItems = releaseComparison.changed_fields || [];
  const environmentDrift = production.environment_drift || {};
  const driftItems = environmentDrift.items || [];
  const blockingChecks = checks.filter((check) => /attention|missing|failed|local only|manual/i.test(`${check.status} ${check.detail}`));
  const queuedJobs = Number(jobs.queued || 0) + Number(jobs.retry || 0) + Number(jobs.dead_letter || 0);
  const evidenceAttention = evidence.filter((item) => !/pass|ready|certified/i.test(`${item.status}`));
  const productionTone = blockingChecks.length || evidenceAttention.length ? "amber" : "green";
  const liveBadge = state.recordlineProductionStatus === "live" ? badge("Live", "green") : state.recordlineProductionStatus === "loading" ? badge("Refreshing", "blue") : state.recordlineProductionStatus === "error" ? badge("Demo fallback", "amber") : badge("Demo", "blue");
  return `${topbar("Production Readiness", "Deployment resilience, recovery evidence, tenant-boundary reporting, and release certification without infrastructure-console clutter.", `<button class="primary small" data-action="refreshRecordlineProduction">${icon("refresh")}Refresh</button><button class="ghost small" data-view="recordline-operations">${icon("checklist")}Operations</button><button class="ghost small" data-view="recordline-governance">${icon("shield")}Governance</button><button class="ghost small" data-view="recordline-audit">${icon("shield")}Audit</button>`)}
    ${recordlineNav("production")}
    ${readinessStripMarkup([
      { label: "Release Score", value: `${Number(production.score || 0)}%`, detail: "deployment confidence", tone: productionTone, iconName: "shield" },
      { label: "Blocking", value: blockingChecks.length, detail: "before production", tone: blockingChecks.length ? "amber" : "green", iconName: "warning" },
      { label: "Recovery Gates", value: evidence.length, detail: `${evidenceAttention.length} needs evidence`, tone: evidenceAttention.length ? "amber" : "green", iconName: "refresh" },
      { label: "Release Drift", value: (Number(releaseLineage.drift_count || 0) + Number(environmentDrift.drift_count || 0)), detail: `${releaseLineage.total || 0} certifications`, tone: (Number(releaseLineage.drift_count || 0) + Number(environmentDrift.drift_count || 0)) ? "amber" : "green", iconName: "checklist" },
    ], { className: "recordline-readiness-strip" })}
    <section class="payline-dashboard-grid recordline-dashboard-grid">
      <article class="panel">
        <div class="panel-head"><div><h2>Production Priority</h2><p>Start with release blockers and missing evidence; operational telemetry stays secondary unless it affects certification.</p></div>${badge(blockingChecks.length || evidenceAttention.length ? "Action required" : "Controlled", blockingChecks.length || evidenceAttention.length ? "amber" : "green")}</div>
        <div class="readiness-list">
          ${readinessListItem(!blockingChecks.length, blockingChecks.length ? `${blockingChecks.length} deployment gate(s) need disposition before production certification.` : "Deployment gates are not blocking certification.", "Critical gates")}
          ${readinessListItem(!evidenceAttention.length, evidenceAttention.length ? `${evidenceAttention.length} resilience evidence item(s) need hosted or provider proof.` : "Recovery evidence is available for release review.", "Recovery evidence")}
          ${readinessListItem(!driftItems.length, driftItems.length ? "Current environment differs from certified state; review drift before promotion." : "No current environment drift is blocking the release narrative.", "Environment drift")}
        </div>
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Certification Boundary</h2><p>Accounting teams see whether production posture affects close or exports; operator detail remains available below.</p></div>${badge(state.recordlineProductionStatus === "live" ? "Live evidence" : "Evidence-gated", state.recordlineProductionStatus === "live" ? "green" : "amber")}</div>
        <div class="operational-grid">
          ${operationalCardMarkup({ label: "Hosted Evidence", value: state.recordlineProductionStatus === "live" ? "Captured" : "Required", detail: "strict promotion proof", tone: state.recordlineProductionStatus === "live" ? "green" : "amber", iconName: "shield" })}
          ${operationalCardMarkup({ label: "Accounting Impact", value: Number(exports.failed || 0) ? "Export risk" : "No export failures", detail: "controller package path", tone: Number(exports.failed || 0) ? "amber" : "green", iconName: "export" })}
          ${operationalCardMarkup({ label: "Operator Detail", value: `${queuedJobs} jobs`, detail: "lower-priority unless stale", tone: queuedJobs ? "amber" : "green", iconName: "refresh" })}
        </div>
      </article>
    </section>
    <section class="panel recordline-release-panel">
      <div class="panel-head"><div><h2>Release Certification Summary</h2><p>${escapeHtml(production.narrative || "Operational readiness evidence is being prepared for release signoff.")}</p><small>${escapeHtml(state.recordlineProductionMessage || "")}</small></div>${liveBadge}</div>
      <div class="operational-grid">
        ${operationalCardMarkup({ label: "Backup / Restore", value: evidence.find((item) => /backup/i.test(item.title || ""))?.status || "Pending", detail: "restore evidence", tone: recordlineStatusTone(evidence.find((item) => /backup/i.test(item.title || ""))?.status || ""), iconName: "shield" })}
        ${operationalCardMarkup({ label: "Rollback", value: evidence.find((item) => /rollback/i.test(item.title || ""))?.status || "Pending", detail: "lineage validation", tone: recordlineStatusTone(evidence.find((item) => /rollback/i.test(item.title || ""))?.status || ""), iconName: "refresh" })}
        ${operationalCardMarkup({ label: "Tenant Boundary", value: evidence.find((item) => /tenant/i.test(item.title || ""))?.status || "Pending", detail: "scoped evidence", tone: recordlineStatusTone(evidence.find((item) => /tenant/i.test(item.title || ""))?.status || ""), iconName: "shield" })}
        ${operationalCardMarkup({ label: "Exports", value: evidence.find((item) => /export/i.test(item.title || ""))?.status || "Pending", detail: `${Number(exports.packages || 0)} packages`, tone: Number(exports.failed || 0) ? "amber" : "green", iconName: "export" })}
      </div>
    </section>
    <section class="payline-dashboard-grid recordline-dashboard-grid">
      <article class="panel">
        <div class="panel-head"><div><h2>Resilience Evidence</h2><p>Executable release gates are summarized for controllers, auditors, and operators as certification evidence.</p></div>${badge(`${evidenceAttention.length} needs evidence`, evidenceAttention.length ? "amber" : "green")}</div>
        <div class="payline-stack">
          ${evidence.map((item) => `<button class="quick-action" data-recordline-drawer="resilience" data-recordline-key="${escapeAttr(item.id)}"><span>${icon(item.tone === "amber" ? "warning" : "check")}</span><strong>${escapeHtml(item.title)} | ${escapeHtml(item.status)}</strong><small>${Number(item.score || 0)} score | ${escapeHtml(item.summary)} ${escapeHtml(item.action)}</small></button>`).join("")}
        </div>
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Deployment Gates</h2><p>Production readiness tracks durable storage, queue mode, observability, backup posture, and configuration separation without exposing secrets.</p></div>${badge(`${blockingChecks.length} attention`, blockingChecks.length ? "amber" : "green")}</div>
        ${denseTableMarkup(["Gate", "Status", "Detail"], checks.map((check) => [
          `<strong>${escapeHtml(check.name)}</strong>`,
          `<span class="status-chip ${recordlineStatusTone(check.status)}">${escapeHtml(check.status)}</span>`,
          escapeHtml(check.detail),
        ]), { className: "recordline-table" })}
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Release Lineage</h2><p>Deployment certification history is preserved as an operational timeline with drift and supersession context.</p></div>${badge(releaseLineage.status || "Needs Evidence", recordlineStatusTone(releaseLineage.status || ""))}</div>
        ${denseTableMarkup(["Release", "Promotion", "Drift", "Certified"], releaseTimeline.map((item) => [
          `<strong>${escapeHtml(item.release_id)}</strong><br><span>${escapeHtml(item.commit || "")}</span>`,
          `${escapeHtml(item.promote_from || "")} -> ${escapeHtml(item.promote_to || item.target_env || "")}`,
          `<span class="status-chip ${recordlineStatusTone(item.drift_status)}">${escapeHtml(item.drift_status || "Unknown")}</span><br><small>${escapeHtml(item.drift_summary || "")}</small>`,
          `${escapeHtml(item.certified_at || "")}<br><small>${item.strict ? "Strict gate" : "Local gate"}</small>`,
        ]), { className: "recordline-table" })}
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Release Comparison</h2><p>${escapeHtml(releaseComparison.summary || "Run a second release certification to compare readiness, recovery, rollback, and observability changes.")}</p></div>${badge(releaseComparison.status || "Needs Baseline", recordlineStatusTone(releaseComparison.status || ""))}</div>
        <div class="operational-grid">
          ${operationalCardMarkup({ label: "Changed Items", value: Number(releaseComparison.changed_count || comparisonItems.length), detail: `${escapeHtml(releaseComparison.latest_release_id || "latest")} vs ${escapeHtml(releaseComparison.predecessor_release_id || "baseline")}`, tone: Number(releaseComparison.changed_count || comparisonItems.length) ? "amber" : "green", iconName: "checklist" })}
          ${operationalCardMarkup({ label: "Readiness Variance", value: releaseComparison.status || "Baseline", detail: releaseComparison.readiness_variance || "No prior certification yet", tone: recordlineStatusTone(releaseComparison.status || ""), iconName: "shield" })}
        </div>
        <p class="microcopy">${escapeHtml(releaseComparison.release_state_diff_narrative || "Release-state comparison will become available after two persisted certifications.")}</p>
        ${denseTableMarkup(["Area", "Previous", "Current", "Why It Matters"], comparisonItems.map((item) => [
          `<strong>${escapeHtml(item.field || "")}</strong>`,
          escapeHtml(item.previous || ""),
          escapeHtml(item.current || ""),
          escapeHtml(item.impact || ""),
        ]), { className: "recordline-table" })}
        <div class="readiness-list">
          ${readinessListItem(!/more/i.test(releaseComparison.unresolved_risk_trend || ""), releaseComparison.unresolved_risk_trend || "Risk trend will appear after comparison evidence is available.", "Operational trend")}
          ${readinessListItem(!/changed|missing|not captured/i.test(releaseComparison.rollback_delta_summary || ""), releaseComparison.rollback_delta_summary || "Rollback and restore comparison will appear after hosted evidence is captured.", "Recovery comparison")}
          ${readinessListItem(!/not captured|changed/i.test(releaseComparison.observability_variance_summary || ""), releaseComparison.observability_variance_summary || "Observability comparison will appear after hosted traces are attached.", "Observability comparison")}
        </div>
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Environment Drift</h2><p>Certified state is compared with the current runtime posture so deployment changes remain operationally explainable.</p></div>${badge(environmentDrift.status || "Needs Baseline", recordlineStatusTone(environmentDrift.status || ""))}</div>
        <p class="microcopy">${escapeHtml(environmentDrift.summary || "Run the environment drift report to compare current deployment posture with the latest release certification.")}</p>
        ${denseTableMarkup(["Area", "Certified", "Current", "Detail"], driftItems.map((item) => [
          `<strong>${escapeHtml(item.area || "")}</strong><br><span>${escapeHtml(item.status || "")}</span>`,
          escapeHtml(item.certified || ""),
          escapeHtml(item.current || ""),
          escapeHtml(item.detail || ""),
        ]), { className: "recordline-table" })}
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Background Jobs</h2><p>Queueable work carries retry metadata, ownership, status, and audit-visible outcomes for deployment resilience.</p></div>${badge(`${queuedJobs} queued/retry`, queuedJobs ? "amber" : "green")}</div>
        ${denseTableMarkup(["Metric", "Status", "Detail"], [
          ["Total jobs", jobs.total ?? recordlineBackgroundJobs.length, "database-backed operational work"],
          ["Queued / Retry", queuedJobs, "requires worker attention only if stale"],
          ["Completed", jobs.completed ?? recordlineBackgroundJobs.filter((job) => /completed/i.test(job.status)).length, "processed without reviewer disruption"],
          ["Failed / Dead Letter", Number(jobs.failed || 0) + Number(jobs.dead_letter || 0), "release blocker if non-zero"],
        ].map((row) => [
          `<strong>${escapeHtml(row[0])}</strong>`,
          `<span class="status-chip ${Number(row[1]) && /failed|dead|queued|retry/i.test(row[0]) ? "amber" : "green"}">${escapeHtml(row[1])}</span>`,
          escapeHtml(row[2]),
        ]), { className: "recordline-table" })}
        <div class="nested-table-wrap">${denseTableMarkup(["Job", "Priority", "Attempts", "Summary"], recordlineBackgroundJobs.map((job) => [
          `<strong>${escapeHtml(job.id)}</strong><br><span>${escapeHtml(job.type)} | ${escapeHtml(job.object)}</span>`,
          `<span class="status-chip ${recordlineStatusTone(job.priority)}">${escapeHtml(job.priority)}</span><br><small>${escapeHtml(job.status)}</small>`,
          Number(job.attempts),
          escapeHtml(job.summary),
        ]), { className: "recordline-table" })}</div>
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Operational Signals</h2><p>Connector sync, exports, and notification posture stay exception-oriented and controller-readable.</p></div>${badge("Low-noise", "green")}</div>
        ${denseTableMarkup(["Signal", "Value", "Detail"], [
          ["Connector sync", `${Number(connectorSync.failed || 0)} failed`, `${Number(connectorSync.stale || 0)} stale of ${Number(connectorSync.total || recordlineConnectorSyncJobs.length)} jobs`],
          ["Export failures", Number(exports.failed || 0), "package generation and access events"],
          ["Latest package", exports.latest_package || "Close Binder | v1", "certified package history"],
          ["Notification digests", Number(production.notifications?.digests || recordlineNotificationDigests.length), "grouped reviewer signal"],
        ].map((row) => [`<strong>${escapeHtml(row[0])}</strong>`, escapeHtml(row[1]), escapeHtml(row[2])]), { className: "recordline-table" })}
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Recommended Actions</h2><p>Release guidance stays focused on the few operational items that actually move production confidence.</p></div>${badge("Actionable", "blue")}</div>
        <div class="readiness-list">
          ${(production.recommended_actions || []).map((item) => readinessListItem(false, item, "Release-readiness action")).join("") || readinessListItem(true, "No open production actions", "Current release evidence is complete.")}
        </div>
      </article>
    </section>
    ${recordlineContextDrawerMarkup()}`;
}

function recordlineGovernanceView() {
  const governance = recordlineGovernanceModel();
  const exceptions = governance.exceptions || [];
  const grants = governance.security_grants || [];
  const tokens = governance.api_tokens || [];
  const timeline = governance.access_timeline || [];
  const readiness = governance.readiness || {};
  const openExceptions = exceptions.filter((item) => !/resolved|closed/i.test(item.severity || ""));
  const sodExceptions = exceptions.filter((item) => /sod/i.test(item.type || ""));
  const restrictedAccess = grants.filter((grant) => /deny|restricted|temporary|medium|high/i.test(`${grant.effect} ${grant.reason} ${grant.risk}`));
  const tokenAttention = tokens.filter((token) => /rotation|medium|high|expired|no expiry|invalid/i.test(`${token.status} ${token.risk}`));
  const exportEvents = timeline.filter((event) => /export|evidence|package/i.test(`${event.action} ${event.detail}`));
  const readinessTone = openExceptions.length || tokenAttention.length ? "amber" : "green";
  const liveBadge = state.recordlineGovernanceStatus === "live" ? badge("Live", "green") : state.recordlineGovernanceStatus === "loading" ? badge("Refreshing", "blue") : state.recordlineGovernanceStatus === "error" ? badge("Demo fallback", "amber") : badge("Demo", "blue");
  return `${topbar("Security + Governance", "Controller-readable access controls, token activity, and audit-sensitive exceptions without enterprise admin clutter.", `<button class="primary small" data-recordline-drawer="governance" data-recordline-key="${escapeAttr(openExceptions[0]?.id || exceptions[0]?.id || "")}">${icon("review")}Review Exception</button><button class="ghost small" data-action="refreshRecordlineGovernance">${icon("refresh")}Refresh</button><button class="ghost small" data-view="recordline-production">${icon("shield")}Production</button><button class="ghost small" data-view="recordline-audit">${icon("shield")}Audit Trail</button>`)}
    ${recordlineNav("governance")}
    ${readinessStripMarkup([
      { label: "Governance Risk", value: readiness.open_exceptions ?? openExceptions.length, detail: "open control items", tone: readinessTone, iconName: "warning" },
      { label: "Scoped Grants", value: grants.length, detail: `${readiness.restricted_access ?? restrictedAccess.length} restricted or elevated`, tone: restrictedAccess.length ? "amber" : "green", iconName: "shield" },
      { label: "Token Activity", value: tokens.length, detail: `${readiness.token_attention ?? tokenAttention.length} needs attention`, tone: tokenAttention.length ? "amber" : "green", iconName: "refresh" },
      { label: "Access Audit", value: readiness.access_events ?? timeline.length, detail: `${readiness.export_evidence_events ?? exportEvents.length} export/evidence events`, tone: "blue", iconName: "review" },
    ], { className: "recordline-readiness-strip" })}
    <section class="payline-dashboard-grid recordline-dashboard-grid">
      <article class="panel">
        <div class="panel-head"><div><h2>Governance Priority</h2><p>Controller review starts with action-required control issues; access inventory and token detail remain below.</p></div>${badge(openExceptions.length ? "Action required" : "Controlled", openExceptions.length ? "amber" : "green")}</div>
        <div class="readiness-list">
          ${readinessListItem(!sodExceptions.length, sodExceptions.length ? "Resolve or document SOD overlap before close signoff." : "No SOD exception is blocking close signoff.", "SOD posture")}
          ${readinessListItem(!exceptions.filter((item) => /export/i.test(item.type || "")).length, exceptions.filter((item) => /export/i.test(item.type || "")).length ? "Confirm export audience before generating restricted support packages." : "Export visibility exceptions are clear.", "Export controls")}
          ${readinessListItem(!tokenAttention.length, tokenAttention.length ? "Rotate or disposition stale service-account tokens before onboarding rehearsals." : "Service-account token posture is current.", "Token hygiene")}
        </div>
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Monitoring Detail</h2><p>Informational security posture stays visible without competing with controller decisions.</p></div>${badge("Secondary", "blue")}</div>
        <div class="operational-grid">
          ${operationalCardMarkup({ label: "Scoped Grants", value: grants.length, detail: `${restrictedAccess.length} restricted`, tone: restrictedAccess.length ? "amber" : "green", iconName: "shield" })}
          ${operationalCardMarkup({ label: "Access Events", value: timeline.length, detail: "immutable timeline", tone: "blue", iconName: "review" })}
          ${operationalCardMarkup({ label: "Evidence Views", value: exportEvents.length, detail: "export/evidence activity", tone: "blue", iconName: "lease" })}
        </div>
      </article>
    </section>
    <section class="payline-dashboard-grid recordline-dashboard-grid">
      <article class="panel">
        <div class="panel-head"><div><h2>Governance Readiness</h2><p>Security posture is expressed as operational work: exceptions, access changes, token freshness, and SOD visibility.</p><small>${escapeHtml(state.recordlineGovernanceMessage || governance.summary || "")}</small></div>${liveBadge}</div>
        <div class="operational-grid">
          ${operationalCardMarkup({ label: "Open Exceptions", value: openExceptions.length, detail: "controller disposition", tone: openExceptions.length ? "amber" : "green", iconName: "warning" })}
          ${operationalCardMarkup({ label: "SOD Signals", value: sodExceptions.length, detail: "preparer/reviewer/approver overlap", tone: sodExceptions.length ? "amber" : "green", iconName: "shield" })}
          ${operationalCardMarkup({ label: "Export Visibility", value: exportEvents.length, detail: "package and evidence access", tone: "blue", iconName: "export" })}
          ${operationalCardMarkup({ label: "Token Rotation", value: tokenAttention.length, detail: "service-account hygiene", tone: tokenAttention.length ? "amber" : "green", iconName: "refresh" })}
        </div>
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>What Needs Attention</h2><p>Control exceptions stay grouped around reviewer decisions, not raw security configuration.</p></div>${badge(`${openExceptions.length} open`, openExceptions.length ? "amber" : "green")}</div>
        <div class="payline-stack">
          ${exceptions.map((item) => `<button class="quick-action" data-recordline-drawer="governance" data-recordline-key="${escapeAttr(item.id)}"><span>${icon(item.severity === "Attention" ? "warning" : "review")}</span><strong>${escapeHtml(item.type)} | ${escapeHtml(item.object)}</strong><small>${escapeHtml(item.summary)} ${escapeHtml(item.recommendation)}</small></button>`).join("") || `<button class="quick-action"><span>${icon("check")}</span><strong>No governance exceptions</strong><small>Live controls are not surfacing SOD, export, or token issues right now.</small></button>`}
        </div>
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Scoped Access</h2><p>Entity, property, workflow, and object-family grants stay readable enough for controllers and auditors.</p></div>${badge("Context-aware", "blue")}</div>
        ${denseTableMarkup(["Principal", "Scope", "Permission", "Effect", "Detail"], grants.map((grant) => [
          `<strong>${escapeHtml(grant.principal)}</strong><br><span>${escapeHtml(grant.owner)}</span>`,
          escapeHtml(grant.scope),
          escapeHtml(grant.permission),
          `<span class="status-chip ${recordlineStatusTone(grant.effect)}">${escapeHtml(grant.effect)}</span><br><small>${escapeHtml(grant.risk)} risk</small>`,
          `<button class="ghost small" data-recordline-drawer="grant" data-recordline-key="${escapeAttr(grant.id)}">${icon("review")}Explain</button>`,
        ]), { className: "recordline-table" })}
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Service Accounts</h2><p>API tokens are summarized by purpose, scope, freshness, and rotation posture without exposing secrets.</p></div>${badge(`${tokenAttention.length} attention`, tokenAttention.length ? "amber" : "green")}</div>
        ${denseTableMarkup(["Token", "Scopes", "Status", "Last Used", "Detail"], tokens.map((token) => [
          `<strong>${escapeHtml(token.name)}</strong><br><span>${escapeHtml(token.service)}</span>`,
          escapeHtml(token.scopes),
          `<span class="status-chip ${recordlineStatusTone(token.status)}">${escapeHtml(token.status)}</span><br><small>Expires ${escapeHtml(token.expires)}</small>`,
          escapeHtml(token.lastUsed),
          `<button class="ghost small" data-recordline-drawer="token" data-recordline-key="${escapeAttr(token.id)}">${icon("shield")}Token Summary</button>`,
        ]), { className: "recordline-table" })}
      </article>
    </section>
    <section class="panel">
      <div class="panel-head"><div><h2>Access Change Timeline</h2><p>Permission changes, export visibility, token issuance, and evidence access remain audit-visible in plain language.</p></div>${badge("Immutable posture", "green")}</div>
      ${denseTableMarkup(["Time", "Actor", "Event", "Object", "Detail"], timeline.map((event) => [
        escapeHtml(event.time),
        escapeHtml(event.actor),
        `<span class="status-chip ${escapeHtml(event.tone)}">${escapeHtml(event.action)}</span>`,
        `<button class="link-button" data-recordline-drawer="access" data-recordline-key="${escapeAttr(event.id)}">${escapeHtml(event.object)}</button>`,
        escapeHtml(event.detail),
      ]), { className: "recordline-table" })}
    </section>
    ${recordlineContextDrawerMarkup()}`;
}

function recordlineCloseView() {
  const blockers = recordlineCloseChecklists.reduce((sum, item) => sum + Number(item.blockers || 0), 0);
  const escalations = recordlineCloseCollaboration.filter((thread) => !/resolved|closed/i.test(thread.status) && !/none/i.test(thread.escalation));
  const lateRiskScore = Math.min(100, blockers * 28 + escalations.length * 18 + recordlineCloseChecklists.reduce((sum, item) => sum + Number(item.open || 0), 0) * 4);
  const openRecons = recordlineReconciliations.filter((row) => !/reconciled/i.test(row.status));
  const jeSupportGaps = recordlineJournalEntries.reduce((sum, entry) => sum + Number(entry.unsupported || 0), 0);
  const governance = recordlineGovernanceModel();
  const governanceExceptions = (governance.exceptions || []).filter((item) => !/resolved|closed/i.test(item.severity || ""));
  const production = recordlineProductionModel();
  const exportState = production.exports || {};
  const releaseLineage = production.release_lineage || {};
  const signoffBlockers = blockers + openRecons.length + jeSupportGaps + governanceExceptions.length + Number(exportState.failed || 0);
  const packageReady = signoffBlockers === 0 && recordlineClosePackages.some((pkg) => /generated/i.test(pkg.status));
  return `${topbar("Close Management", "CloseLine-ready checklist orchestration, blockers, certifications, and controller packages.", `<button class="ghost small" data-view="recordline-operations">${icon("checklist")}Operations</button><button class="ghost small" data-view="recordline-reconciliations">${icon("review")}Recons</button>`)}
    ${recordlineNav("close")}
    ${readinessStripMarkup([
      { label: "Checklists", value: recordlineCloseChecklists.length, detail: "entity/property rollups", tone: "blue", iconName: "checklist" },
      { label: "Blockers", value: blockers, detail: "requires disposition", tone: blockers ? "amber" : "green", iconName: "warning" },
      { label: "Escalations", value: escalations.length, detail: "collaboration threads", tone: escalations.length ? "amber" : "green", iconName: "review" },
      { label: "Late Risk", value: `${lateRiskScore}%`, detail: "predicted pressure", tone: lateRiskScore >= 70 ? "amber" : "green", iconName: "shield" },
    ], { className: "recordline-readiness-strip" })}
    <section class="panel recordline-release-panel">
      <div class="panel-head"><div><h2>Controller Signoff Confidence</h2><p>${packageReady ? "This period is ready for controller package signoff based on current blockers, evidence, governance, and export posture." : "Signoff should wait until the attention items below are resolved or documented with an override narrative."}</p></div>${badge(packageReady ? "Ready to sign off" : `${signoffBlockers} attention`, packageReady ? "green" : "amber")}</div>
      <div class="operational-grid">
        ${operationalCardMarkup({ label: "Close Blockers", value: blockers, detail: "checklist dependencies", tone: blockers ? "amber" : "green", iconName: "warning" })}
        ${operationalCardMarkup({ label: "Recon Variances", value: openRecons.length, detail: "unreconciled tie-outs", tone: openRecons.length ? "amber" : "green", iconName: "review" })}
        ${operationalCardMarkup({ label: "JE Support Gaps", value: jeSupportGaps, detail: "unsupported packet items", tone: jeSupportGaps ? "amber" : "green", iconName: "calculator" })}
        ${operationalCardMarkup({ label: "Governance Exceptions", value: governanceExceptions.length, detail: "SOD/export/token review", tone: governanceExceptions.length ? "amber" : "green", iconName: "shield" })}
        ${operationalCardMarkup({ label: "Export Certification", value: Number(exportState.failed || 0) ? "Attention" : (releaseLineage.status || "Tracked"), detail: `${Number(exportState.packages || recordlineClosePackages.length)} package records`, tone: Number(exportState.failed || 0) ? "amber" : "green", iconName: "export" })}
      </div>
      <div class="readiness-list">
        ${readinessListItem(!blockers, blockers ? "Resolve close checklist blockers before certification." : "Close checklist blockers are clear.", "Close blockers")}
        ${readinessListItem(!openRecons.length, openRecons.length ? "Resolve or document open reconciliation variance before exporting the controller package." : "Reconciliation support is ready for controller review.", "Tie-out readiness")}
        ${readinessListItem(!jeSupportGaps, jeSupportGaps ? "Attach JE support or reviewer commentary before signoff." : "JE support gaps are clear.", "JE packet support")}
        ${readinessListItem(!governanceExceptions.length, governanceExceptions.length ? "Review governance exceptions that affect signoff, export, or evidence visibility." : "Governance exceptions are not blocking controller signoff.", "Control posture")}
      </div>
    </section>
    <section class="payline-dashboard-grid recordline-dashboard-grid">
      <article class="panel">
        <div class="panel-head"><div><h2>Checklist Rollups</h2><p>Close dependencies stay grouped by entity and property so reviewers see blockers before signoff.</p></div>${badge(`${blockers} blockers`, blockers ? "amber" : "green")}</div>
        ${denseTableMarkup(["Scope", "Status", "Open", "Owner", "Summary"], recordlineCloseChecklists.map((item) => [
          `<strong>${escapeHtml(item.id)}</strong><br><span>${escapeHtml(item.scope)}</span>`,
          `<span class="status-chip ${recordlineStatusTone(item.status)}">${escapeHtml(item.status)}</span>`,
          `${Number(item.open)} open<br><small>${Number(item.blockers)} blocker${Number(item.blockers) === 1 ? "" : "s"}</small>`,
          escapeHtml(item.owner),
          escapeHtml(item.summary),
        ]), { className: "recordline-table" })}
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Close Collaboration</h2><p>Reviewer communication stays attached to close objects, assignments, and escalation context without becoming a separate chat surface.</p></div>${badge(`${escalations.length} escalated`, escalations.length ? "amber" : "green")}</div>
        ${denseTableMarkup(["Thread", "Owner", "Escalation", "Summary"], recordlineCloseCollaboration.map((thread) => [
          `<strong>${escapeHtml(thread.title)}</strong><br><span>${escapeHtml(thread.object)} | ${escapeHtml(thread.priority)}</span>`,
          `${escapeHtml(thread.assigned)}<br><small>${escapeHtml(thread.due)}</small>`,
          `<span class="status-chip ${/none|resolved/i.test(thread.escalation) ? "green" : "amber"}">${escapeHtml(thread.escalation)}</span><br><small>${escapeHtml(thread.status)}</small>`,
          escapeHtml(thread.summary),
        ]), { className: "recordline-table" })}
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Reporting Packages</h2><p>Controller review, reconciliation support, audit exports, and tie-out bundles are generated from the operational record.</p></div>${badge(packageReady ? "Export-ready" : "Review first", packageReady ? "green" : "amber")}</div>
        <div class="payline-stack">
          ${recordlineClosePackages.map((pkg) => `<button class="quick-action"><span>${icon("export")}</span><strong>${escapeHtml(pkg.type)} | ${escapeHtml(pkg.period)}</strong><small>${escapeHtml(pkg.status)} | ${escapeHtml(pkg.summary)} ${packageReady ? "Certification posture is clear." : "Resolve attention items before final export."}</small></button>`).join("")}
        </div>
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Recommended Actions</h2><p>Close intelligence prioritizes the few operational risks most likely to delay certification.</p></div>${badge("AI-assisted", "blue")}</div>
        <div class="payline-stack">
          <button class="quick-action"><span>${icon("warning")}</span><strong>Resolve blocking dependencies</strong><small>Start with Tenant AR tie-out and MRI freshness before certification routing.</small></button>
          <button class="quick-action"><span>${icon("review")}</span><strong>Balance reviewer load</strong><small>Sarah has the stale close queue; reassign one blocker or escalate ownership.</small></button>
          <button class="quick-action"><span>${icon("export")}</span><strong>Generate controller binder</strong><small>After blocker disposition, refresh the period-close binder with collaboration and risk history.</small></button>
        </div>
      </article>
    </section>`;
}

function recordlineEvidenceView() {
  const needsReview = recordlineEvidenceLinks.filter((row) => /needs/i.test(row.status));
  const avgConfidence = Math.round(recordlineEvidenceLinks.reduce((sum, row) => sum + Number(row.confidence || 0), 0) / Math.max(recordlineEvidenceLinks.length, 1));
  return `${topbar("Evidence + Reviewer Support", "Source support stays attached to accounting objects and audit decisions.", `<button class="ghost small" data-view="recordline-journals">${icon("calculator")}Open JEs</button>`)}
    ${recordlineNav("evidence")}
    ${readinessStripMarkup([
      { label: "Evidence Links", value: recordlineEvidenceLinks.length, detail: "attached to accounting objects", tone: "blue", iconName: "lease" },
      { label: "Needs Review", value: needsReview.length, detail: "support or notes pending", tone: needsReview.length ? "amber" : "green", iconName: "warning" },
      { label: "Confidence", value: `${avgConfidence}%`, detail: "AI extraction summary", tone: avgConfidence >= 90 ? "green" : "amber", iconName: "review" },
    ], { className: "recordline-readiness-strip" })}
    <section class="panel">
      <div class="panel-head"><div><h2>Frictionless Evidence Drawer Model</h2><p>Support is reviewed where the accounting object lives; this surface stays compact for triage.</p></div>${badge("Drawer-first", "blue")}</div>
      <div class="drop-zone recordline-evidence-drop">
        <strong>${icon("upload")}Drop support here</strong>
        <span>Attach rent rolls, bank packages, ERP exports, invoices, schedules, or reviewer notes to the selected JE, reconciliation, GL row, or balance.</span>
      </div>
    </section>
    ${denseTableMarkup(["Object", "Evidence", "Source", "Confidence", "Review"], recordlineEvidenceLinks.map((row) => [
      `<strong>${escapeHtml(row.object)}</strong><br><span>${escapeHtml(row.type)}</span>`,
      `${escapeHtml(row.title)}<br><small>${escapeHtml(row.preview)}</small>`,
      `${escapeHtml(row.source)}<br><small>${escapeHtml(row.attribution)}</small>`,
      `<span class="status-chip ${Number(row.confidence) >= 90 ? "green" : "amber"}">${Number(row.confidence)}%</span>`,
      `<span class="status-chip ${recordlineStatusTone(row.status)}">${escapeHtml(row.status)}</span><br><button class="ghost small" data-recordline-drawer="evidence" data-recordline-key="${escapeAttr(row.id)}">${icon("review")}Preview</button>`,
    ]), { className: "recordline-table" })}`;
}

function recordlineMigrationView() {
  const mappings = recordlineAccounts.filter((account) => /AI Review/i.test(account.mapping));
  const openExceptions = recordlineMigrationExceptions.filter((item) => /review|blocking/i.test(item.severity));
  const avgReadiness = Math.round(recordlineMigrationSessions.reduce((sum, item) => sum + Number(item.readiness || 0), 0) / Math.max(recordlineMigrationSessions.length, 1));
  const migrationActionGroups = [
    { label: "Map account", detail: "Resolve AI-reviewed COA suggestions and source account classifications.", items: recordlineMigrationExceptions.filter((item) => /account|inactive|intercompany/i.test(`${item.type} ${item.message}`)), iconName: "review" },
    { label: "Fix dimension", detail: "Assign missing entity/property segments or mark valid entity-level rows.", items: recordlineMigrationExceptions.filter((item) => /property|dimension|segment|orphan/i.test(`${item.type} ${item.message}`)), iconName: "folder" },
    { label: "Signoff readiness", detail: "Confirm dry-run readiness, rollback posture, and reviewer override notes.", items: recordlineMigrationSessions.filter((session) => Number(session.readiness || 0) < 90), iconName: "shield" },
  ];
  return `${topbar("ERP Migration + Mapping", "AI-assisted onboarding for customers adopting RecordLine or operating alongside external ERPs.", "")}
    ${recordlineNav("migration")}
    ${readinessStripMarkup([
      { label: "Import Sessions", value: recordlineMigrationSessions.length, detail: "dry-run normalized", tone: "blue", iconName: "refresh" },
      { label: "AI Mappings", value: mappings.length + recordlineMigrationSessions.reduce((sum, item) => sum + Number(item.mappings || 0), 0), detail: "review-gated suggestions", tone: "amber", iconName: "review" },
      { label: "Readiness", value: `${avgReadiness}%`, detail: "onboarding score", tone: avgReadiness >= 90 ? "green" : "amber", iconName: "shield" },
      { label: "Mode", value: "Dry-run first", detail: "No silent accounting mutation", tone: "green", iconName: "shield" },
    ])}
    <section class="payline-dashboard-grid recordline-dashboard-grid">
      <article class="panel">
        <div class="panel-head"><div><h2>Migration Next Actions</h2><p>Exceptions are grouped by reviewer action so onboarding feels guided instead of spreadsheet-driven.</p></div>${badge(`${openExceptions.length} exceptions`, openExceptions.length ? "amber" : "green")}</div>
        <div class="payline-stack">
          ${migrationActionGroups.map((group) => recordlineActionCardMarkup({
            title: group.label,
            detail: `${group.items.length} item(s). ${group.detail}`,
            cue: group.items.length ? "Review grouped exceptions" : "No action needed",
            view: "recordline-migration",
            iconName: group.iconName,
          })).join("")}
        </div>
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Controller Migration Signoff</h2><p>Dry-run migration should be approved only when mapping confidence, rollback safety, and exception disposition are clear.</p></div>${badge(avgReadiness >= 90 && !openExceptions.length ? "Ready" : "Review first", avgReadiness >= 90 && !openExceptions.length ? "green" : "amber")}</div>
        <div class="readiness-list">
          ${readinessListItem(avgReadiness >= 90, avgReadiness >= 90 ? "Migration readiness is at signoff threshold." : `Average migration readiness is ${avgReadiness}%; resolve exception groups first.`, "Readiness threshold")}
          ${readinessListItem(!openExceptions.length, openExceptions.length ? "Open migration exceptions require reviewer disposition before signoff." : "No open migration exceptions remain.", "Exception disposition")}
          ${readinessListItem(recordlineMigrationOrchestration.every((item) => /safe|ready|available|captured/i.test(`${item.rollback} ${item.snapshot}`)), "Snapshots and rollback posture are visible for dry-run review.", "Rollback posture")}
        </div>
      </article>
    </section>
    <section class="payline-dashboard-grid recordline-dashboard-grid">
      <article class="panel">
        <div class="panel-head"><div><h2>Guided Import Sessions</h2><p>Normalize source files, map accounts, and route only exceptions to reviewers.</p></div>${badge(`${openExceptions.length} open`, openExceptions.length ? "amber" : "green")}</div>
        ${denseTableMarkup(["Session", "Source", "Readiness", "Rows", "Exceptions", "Summary"], recordlineMigrationSessions.map((session) => [
          `<strong>${escapeHtml(session.id)}</strong><br><span>${escapeHtml(session.type)} | ${escapeHtml(session.mode)}</span>`,
          escapeHtml(session.source),
          `<span class="status-chip ${session.readiness >= 90 ? "green" : "amber"}">${Number(session.readiness)}%</span><br><small>${escapeHtml(session.status)}</small>`,
          Number(session.rows).toLocaleString(),
          Number(session.exceptions).toLocaleString(),
          escapeHtml(session.summary),
        ]), { className: "recordline-table" })}
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Exception Queue</h2><p>Detailed source exceptions remain available after the grouped action path.</p></div>${badge("AI-assisted", "blue")}</div>
        <div class="payline-stack">
          ${recordlineMigrationExceptions.map((item) => `<button class="quick-action"><span>${icon(item.severity === "Blocking" ? "warning" : "review")}</span><strong>${escapeHtml(item.type)} | ${escapeHtml(item.session)}</strong><small>${escapeHtml(item.action)} | ${escapeHtml(item.message)} ${Number(item.confidence)}% confidence.</small></button>`).join("")}
        </div>
      </article>
    </section>
    <section class="panel">
      <div class="panel-head"><div><h2>Adapter + Connector Readiness</h2><p>Source-specific adapters stay isolated while RecordLine uses one normalized migration contract.</p></div>${badge("ERP-agnostic", "green")}</div>
      ${denseTableMarkup(["Source", "Status", "Health", "Supported Imports", "Credential"], recordlineConnectorHealth.map((connector) => [
        `<strong>${escapeHtml(connector.source)}</strong><br><span>${escapeHtml(connector.lastSync)}</span>`,
        escapeHtml(connector.status),
        `<span class="status-chip ${recordlineStatusTone(connector.health)}">${escapeHtml(connector.health)}</span>`,
        escapeHtml(connector.imports),
        escapeHtml(connector.credential),
      ]), { className: "recordline-table" })}
    </section>
    <section class="payline-dashboard-grid recordline-dashboard-grid">
      <article class="panel">
        <div class="panel-head"><div><h2>Migration Orchestration</h2><p>Snapshots, deterministic reruns, staged approvals, and rollback-safe review stay visible without adding setup sprawl.</p></div>${badge("Control-ready", "green")}</div>
        ${denseTableMarkup(["Session", "Stage", "Snapshot", "Next Action"], recordlineMigrationOrchestration.map((item) => [
          `<strong>${escapeHtml(item.session)}</strong><br><span>${escapeHtml(item.rerun)} | ${escapeHtml(item.rollback)}</span>`,
          escapeHtml(item.stage),
          escapeHtml(item.snapshot),
          escapeHtml(item.next),
        ]), { className: "recordline-table" })}
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Sync Observability</h2><p>Connector jobs surface freshness, retry posture, and failure recovery as operational signals.</p></div>${badge("Retry-aware", "amber")}</div>
        <div class="payline-stack">
          ${recordlineConnectorSyncJobs.map((job) => `<button class="quick-action"><span>${icon(job.status === "Completed" ? "check" : "refresh")}</span><strong>${escapeHtml(job.connector)} | ${escapeHtml(job.status)}</strong><small>${escapeHtml(job.freshness)} source | ${escapeHtml(job.latency)} | ${escapeHtml(job.detail)}</small></button>`).join("")}
        </div>
      </article>
    </section>
    ${denseTableMarkup(["Source", "Suggested RecordLine Account", "Confidence", "Reviewer Action"], mappings.map((account) => [
      escapeHtml(account.source),
      `<strong>${escapeHtml(account.number)}</strong> ${escapeHtml(account.name)}`,
      `<span class="status-chip amber">Needs review</span>`,
      "Accept, override, or request evidence",
    ]), { className: "recordline-table" })}`;
}

function recordlineAuditView() {
  const governance = recordlineGovernanceModel();
  const timeline = governance.access_timeline || [];
  const events = [
    ["May 15, 2026 9:20 AM", "RecordLine AI", "Mapping suggested", "Tenant Receivables mapped from MRI AR-120 with reviewer approval required."],
    ["May 15, 2026 9:23 AM", "Sarah Smith", "TB exception opened", "Riverview receivable variance routed to GL drilldown."],
    ["May 15, 2026 9:31 AM", "Mike Johnson", "Journal locked", "Roof capitalization JE approved with AssetLine and PayLine evidence."],
  ];
  return `${topbar("Audit Trail", "Evidence-native accounting actions, reviewer decisions, AI recommendations, and security-sensitive access events.", `<button class="ghost small" data-view="recordline-governance">${icon("shield")}Governance</button>`)}
    ${recordlineNav("audit")}
    <section class="payline-dashboard-grid recordline-dashboard-grid">
      <article class="panel">
        <div class="panel-head"><div><h2>Accounting Audit Events</h2><p>Reviewer decisions and AI recommendations remain evidence-native and timestamped.</p></div>${badge("Accounting", "blue")}</div>
        ${denseTableMarkup(["Time", "Actor", "Action", "Detail"], events.map((event) => event.map(escapeHtml)), { className: "recordline-table" })}
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Security Access Events</h2><p>Permission changes, token issuance, export restrictions, and evidence access stay in the same audit posture.</p></div>${badge("Governance", "green")}</div>
        ${denseTableMarkup(["Time", "Actor", "Action", "Object", "Detail"], timeline.map((event) => [
          escapeHtml(event.time),
          escapeHtml(event.actor),
          escapeHtml(event.action),
          `<button class="link-button" data-recordline-drawer="access" data-recordline-key="${escapeAttr(event.id)}">${escapeHtml(event.object)}</button>`,
          escapeHtml(event.detail),
        ]), { className: "recordline-table" })}
      </article>
    </section>
    ${recordlineContextDrawerMarkup()}`;
}

function recordlineContextDrawerMarkup() {
  const drawer = state.recordlineDrawer;
  if (!drawer) return "";
  let item = null;
  const governance = recordlineGovernanceModel();
  if (drawer.type === "tb") item = recordlineTrialBalanceRows.find((row) => row.account === drawer.key);
  if (drawer.type === "gl") item = recordlineGlTransactions.find((row) => row.id === drawer.key);
  if (drawer.type === "journal") item = recordlineJournalEntries.find((row) => row.id === drawer.key);
  if (drawer.type === "evidence") item = recordlineEvidenceLinks.find((row) => row.id === drawer.key);
  if (drawer.type === "reconciliation") item = recordlineReconciliations.find((row) => row.id === drawer.key);
  if (drawer.type === "governance") item = (governance.exceptions || []).find((row) => row.id === drawer.key);
  if (drawer.type === "grant") item = (governance.security_grants || []).find((row) => row.id === drawer.key);
  if (drawer.type === "token") item = (governance.api_tokens || []).find((row) => row.id === drawer.key);
  if (drawer.type === "access") item = (governance.access_timeline || []).find((row) => row.id === drawer.key);
  if (drawer.type === "resilience") item = (recordlineProductionModel().resilience_evidence || []).find((row) => row.id === drawer.key);
  if (!item) return "";
  const body = drawer.type === "tb"
    ? `<dl class="drawer-record">
        ${record("Account", `${escapeHtml(item.account)} | ${escapeHtml(item.name)}`)}
        ${record("Scope", `${escapeHtml(item.entity)} | ${escapeHtml(item.property)}`)}
        ${record("Ending Balance", money(item.ending))}
        ${record("AI Reviewer Summary", escapeHtml(item.ai))}
      </dl><div class="drawer-actions compact"><button class="primary small" data-view="recordline-gl">${icon("search")}Open GL Drilldown</button><button class="ghost small" data-view="recordline-evidence">${icon("lease")}Evidence</button></div>`
    : drawer.type === "journal"
      ? `<dl class="drawer-record">
        ${record("Journal", `${escapeHtml(item.id)} | ${escapeHtml(item.title)}`)}
        ${record("Status", escapeHtml(item.status))}
        ${record("AI / Human", item.aiDrafted ? "AI drafted, human review required" : "Human prepared")}
        ${record("Review Path", `${escapeHtml(item.preparer)} -> ${escapeHtml(item.reviewer)} -> ${escapeHtml(item.approver)}`)}
        ${record("Exception", escapeHtml(item.exception))}
        ${record("Reviewer Summary", escapeHtml(item.reviewerSummary))}
        ${record("Lineage", escapeHtml(item.lineageAction || "Original"))}
        ${item.reverses ? record("Reverses", escapeHtml(item.reverses)) : ""}
        ${item.supersedes ? record("Supersedes", escapeHtml(item.supersedes)) : ""}
        ${item.reversal ? record("Reversal Entry", escapeHtml(item.reversal)) : ""}
        ${item.supersededBy ? record("Superseded By", escapeHtml(item.supersededBy)) : ""}
        ${item.changeNarrative ? record("Change Narrative", escapeHtml(item.changeNarrative)) : ""}
        ${record("Evidence", `${Number(item.support || 0)} linked | ${Number(item.unsupported || 0)} support gap${Number(item.unsupported || 0) === 1 ? "" : "s"}`)}
      </dl><div class="drawer-actions compact"><button class="primary small" data-view="recordline-evidence">${icon("lease")}Open Evidence</button><button class="ghost small" data-view="recordline-audit">${icon("shield")}Audit</button><button class="ghost small" data-view="recordline-reconciliations">${icon("review")}Close Feed</button><button class="ghost small">${icon("download")}JE Package</button></div>`
    : drawer.type === "evidence"
      ? `<dl class="drawer-record">
        ${record("Evidence", `${escapeHtml(item.id)} | ${escapeHtml(item.title)}`)}
        ${record("Supports", `${escapeHtml(item.type)} ${escapeHtml(item.object)}`)}
        ${record("Source", `${escapeHtml(item.source)} | ${escapeHtml(item.attribution)}`)}
        ${record("Confidence", `${Number(item.confidence || 0)}%`)}
        ${record("AI Summary", escapeHtml(item.ai))}
        ${record("Preview", escapeHtml(item.preview))}
        ${record("Reviewer", escapeHtml(item.reviewer))}
      </dl><div class="drawer-actions compact"><button class="primary small" data-view="recordline-journals">${icon("calculator")}Open JE</button><button class="ghost small" data-view="recordline-audit">${icon("shield")}Audit</button></div>`
    : drawer.type === "reconciliation"
      ? `<dl class="drawer-record">
        ${record("Reconciliation", `${escapeHtml(item.id)} | ${escapeHtml(item.name)}`)}
        ${record("Variance", money(item.variance))}
        ${record("Risk", escapeHtml(item.risk))}
        ${record("AI Reviewer Summary", escapeHtml(item.ai))}
      </dl><div class="drawer-actions compact"><button class="primary small" data-view="recordline-gl">${icon("search")}Open GL</button><button class="ghost small" data-view="recordline-evidence">${icon("lease")}Attach Evidence</button><button class="ghost small" data-view="recordline-audit">${icon("shield")}Audit</button></div>`
    : drawer.type === "governance"
      ? `<dl class="drawer-record">
        ${record("Exception", `${escapeHtml(item.id)} | ${escapeHtml(item.type)}`)}
        ${record("Area", escapeHtml(item.area))}
        ${record("Object", escapeHtml(item.object))}
        ${record("Owner", escapeHtml(item.owner))}
        ${record("Severity", escapeHtml(item.severity))}
        ${record("Summary", escapeHtml(item.summary))}
        ${record("Recommended Action", escapeHtml(item.recommendation))}
        ${record("AI Governance Summary", escapeHtml(item.ai))}
      </dl><div class="drawer-actions compact"><button class="primary small" data-view="recordline-audit">${icon("shield")}Open Audit Trail</button><button class="ghost small" data-view="recordline-production">${icon("settings")}Production Readiness</button></div>`
    : drawer.type === "resilience"
      ? `<dl class="drawer-record">
        ${record("Release Gate", `${escapeHtml(item.id)} | ${escapeHtml(item.title)}`)}
        ${record("Status", escapeHtml(item.status))}
        ${record("Score", `${Number(item.score || 0)}%`)}
        ${record("Owner", escapeHtml(item.owner))}
        ${record("Last Run", escapeHtml(item.lastRun))}
        ${record("Evidence Artifact", escapeHtml(item.artifact))}
        ${record("Operational Summary", escapeHtml(item.summary))}
        ${record("Recommended Action", escapeHtml(item.action))}
        ${record("Audit Posture", "Release-gate evidence is preserved as operational certification support before institutional deployment.")}
      </dl><div class="drawer-actions compact"><button class="primary small" data-view="recordline-audit">${icon("shield")}Open Audit Trail</button><button class="ghost small" data-view="recordline-governance">${icon("review")}Governance</button><button class="ghost small" data-action="refreshRecordlineProduction">${icon("refresh")}Refresh Evidence</button></div>`
    : drawer.type === "grant"
      ? `<dl class="drawer-record">
        ${record("Grant", escapeHtml(item.id))}
        ${record("Principal", escapeHtml(item.principal))}
        ${record("Scope", escapeHtml(item.scope))}
        ${record("Permission", escapeHtml(item.permission))}
        ${record("Effect", escapeHtml(item.effect))}
        ${record("Source", escapeHtml(item.source))}
        ${record("Reason", escapeHtml(item.reason))}
        ${record("Last Changed", escapeHtml(item.updated))}
        ${record("Risk", `${escapeHtml(item.risk)} | Owner: ${escapeHtml(item.owner)}`)}
      </dl><div class="drawer-actions compact"><button class="primary small" data-view="recordline-audit">${icon("shield")}Access Timeline</button><button class="ghost small" data-recordline-governance-action="revoke-grant" data-recordline-key="${escapeAttr(item.id)}">${icon("close")}Revoke Grant</button><button class="ghost small" data-view="recordline-governance">${icon("review")}Governance Queue</button></div>`
    : drawer.type === "token"
      ? `<dl class="drawer-record">
        ${record("Token", `${escapeHtml(item.id)} | ${escapeHtml(item.name)}`)}
        ${record("Service Account", escapeHtml(item.service))}
        ${record("Scopes", escapeHtml(item.scopes))}
        ${record("Status", escapeHtml(item.status))}
        ${record("Last Used", escapeHtml(item.lastUsed))}
        ${record("Expires", escapeHtml(item.expires))}
        ${record("Risk", escapeHtml(item.risk))}
        ${record("Control Narrative", escapeHtml(item.detail))}
      </dl><div class="drawer-actions compact"><button class="primary small" data-recordline-governance-action="rotate-token" data-recordline-key="${escapeAttr(item.id)}">${icon("refresh")}Rotate Token</button><button class="ghost small" data-recordline-governance-action="revoke-token" data-recordline-key="${escapeAttr(item.id)}">${icon("close")}Revoke Token</button><button class="ghost small" data-view="recordline-audit">${icon("shield")}Token Audit</button></div>`
    : drawer.type === "access"
      ? `<dl class="drawer-record">
        ${record("Event", `${escapeHtml(item.id)} | ${escapeHtml(item.action)}`)}
        ${record("Time", escapeHtml(item.time))}
        ${record("Actor", escapeHtml(item.actor))}
        ${record("Object", escapeHtml(item.object))}
        ${record("Detail", escapeHtml(item.detail))}
        ${record("Audit Posture", "Immutable operational event; visible to controllers and authorized auditors.")}
      </dl><div class="drawer-actions compact"><button class="primary small" data-view="recordline-governance">${icon("shield")}Governance Controls</button><button class="ghost small" data-view="recordline-audit">${icon("review")}Full Audit</button></div>`
      : `<dl class="drawer-record">
        ${record("Transaction", escapeHtml(item.id))}
        ${record("Source", escapeHtml(item.source))}
        ${record("Debit / Credit", `${money(item.debit)} / ${money(item.credit)}`)}
        ${record("Evidence", escapeHtml(item.evidence))}
      </dl><div class="drawer-actions compact"><button class="primary small" data-view="recordline-journals">${icon("calculator")}Open Journal Support</button><button class="ghost small" data-view="recordline-audit">${icon("shield")}Audit Trail</button></div>`;
  return contextDrawerMarkup({
    eyebrow: "RecordLine Detail",
    title: drawer.type === "tb" ? "Trial Balance Review" : drawer.type === "reconciliation" ? "Reconciliation Review" : drawer.type === "journal" ? "Journal Review" : drawer.type === "evidence" ? "Evidence Preview" : drawer.type === "governance" ? "Governance Exception" : drawer.type === "resilience" ? "Release Gate Evidence" : drawer.type === "grant" ? "Scoped Access Grant" : drawer.type === "token" ? "Service Account Token" : drawer.type === "access" ? "Access Change Event" : "GL Transaction Detail",
    body,
    closeAction: "closeRecordlineDrawer",
    className: "recordline-context-drawer",
  });
}

function badge(label, tone) {
  return `<span class="badge status-chip ${tone}">${label}</span>`;
}

function activity(title, time) {
  return `<div class="activity"><span>${icon("review")}</span><div><strong>${title}</strong><small>${time}</small></div></div>`;
}

function field(label, key, value, type = "text", options = [], placeholder = "") {
  if (type === "select") {
    return `<label class="field"><span>${label}</span><select data-upload="${key}">${options.map((item) => `<option ${item === value ? "selected" : ""}>${item || "Select " + label.toLowerCase()}</option>`).join("")}</select></label>`;
  }
  return `<label class="field"><span>${label}</span><input data-upload="${key}" value="${value || ""}" placeholder="${placeholder}" /></label>`;
}

function termField(label, key, value, type = "text", options = [], helpKey = "") {
  const disabled = canEditLease() ? "" : "disabled";
  const evidenceIndex = evidenceIndexForLeaseField(key, -1);
  const sourceControl = evidenceIndex >= 0
    ? `<button type="button" class="source-chip" data-open-evidence-drawer="${key}" data-evidence-index="${evidenceIndex}" title="View source support">${icon("folder")}Source</button>`
    : `<span class="source-chip muted" title="No field-specific source support found">${icon("folder")}No source</span>`;
  const input = type === "select"
    ? `<select data-lease="${key}" ${disabled}>${options.map((item) => `<option ${item === value ? "selected" : ""}>${item}</option>`).join("")}</select>`
    : type === "date"
      ? `<input data-lease="${key}" value="${value}" placeholder="MM/DD/YYYY" inputmode="numeric" ${disabled} />`
      : `<input data-lease="${key}" value="${value}" ${disabled} />`;
  const calendar = type === "date" ? `<input class="calendar-input" type="date" data-calendar="${key}" value="${toIsoDate(value)}" aria-label="Select ${label}" title="Select date" ${disabled} />` : "";
  return `<label class="term-field" data-term-key="${key}"><span class="term-label">${label}${calendar}</span><div>${input}${helpKey ? `<button type="button" class="help-dot" data-help="${helpKey}" title="Field guidance">?</button>` : ""}${sourceControl}</div>${fieldReviewControls(key)}</label>`;
}

function normalizeFieldReviews(reviews = {}) {
  return Object.fromEntries(
    Object.keys(reviewFieldLabels).map((key) => {
      const review = reviews?.[key] || {};
      const status = reviewStatuses.includes(review.status) ? review.status : "AI Extracted";
      return [key, { status, comment: review.comment || "" }];
    }),
  );
}

function fieldReviewControls(key) {
  const review = effectiveFieldReviews()[key];
  const disabled = canEditLease() ? "" : "disabled";
  const reviewed = ["Reviewed", "User Edited"].includes(review.status);
  const commentOpen = state.activeReviewCommentKey === key || Boolean(review.comment);
  return `<div class="field-review-controls">
    <label class="review-chip ${reviewed ? "checked" : ""}"><input type="checkbox" data-review-reviewed="${key}" ${reviewed ? "checked" : ""} ${disabled} /> Reviewed</label>
    <button type="button" class="comment-chip ${commentOpen ? "active" : ""}" data-comment-toggle="${key}" ${disabled}>${review.comment ? "Comment added" : "Comment"}</button>
    ${commentOpen ? `<div class="review-comment-popover">
      <textarea data-review-comment="${key}" placeholder="Optional reviewer comment">${escapeHtml(review.comment)}</textarea>
      <div><button type="button" class="primary small" data-comment-close="${key}">Save</button><button type="button" class="ghost small" data-comment-clear="${key}" ${review.comment ? "" : "disabled"}>Clear</button></div>
    </div>` : ""}
  </div>`;
}

function escapeAttr(value) {
  return String(value || "").replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
}

function rentStepsEditor() {
  if (isLoanRecord()) return "";
  return `<section class="rent-steps">
    <div class="rent-steps-head">
      <div><strong>Base Rent Schedule</strong><span>${state.lease.rentSteps.length} rent period${state.lease.rentSteps.length === 1 ? "" : "s"}</span></div>
    </div>
    <div class="rent-step-row rent-step-header"><span>Start Date</span><span>End Date</span><span>Monthly Base Rent</span></div>
    ${state.lease.rentSteps.map((step, index) => `<div class="rent-step-row">
      <input data-rent-step="${index}" data-rent-field="start" value="${step.start}" placeholder="Start" ${canEditLease() ? "" : "disabled"} />
      <input data-rent-step="${index}" data-rent-field="end" value="${step.end}" placeholder="End" ${canEditLease() ? "" : "disabled"} />
      <input data-rent-step="${index}" data-rent-field="rent" value="${money(step.rent)}" placeholder="Monthly rent" ${canEditLease() ? "" : "disabled"} />
    </div>`).join("")}
  </section>`;
}

function evidenceCard(item, index) {
  const review = evidenceReviewState(item);
  return `<button type="button" class="evidence-card ${state.selectedEvidenceIndex === index ? "selected" : ""}" data-evidence-index="${index}">
    <header><strong>${escapeHtml(item.field || "Extracted Term")}</strong>${badge(evidenceConfidenceLabel(item), evidenceTone(item))}</header>
    <p class="evidence-value">${escapeHtml(formatEvidenceValue(item))}</p>
    <p>${escapeHtml(item.source_clause || "No source clause captured from the uploaded PDF.")}</p>
    <small>${review.label} | Page ${escapeHtml(String(item.source_page || "not identified"))}</small>
  </button>`;
}

function leaseEvidenceWorkbenchMarkup(sourceEvidence = currentEvidenceList(), options = {}) {
  const selectedEvidence = sourceEvidence[state.selectedEvidenceIndex] || sourceEvidence[0];
  const filtered = filteredEvidenceItems(sourceEvidence);
  const canReview = canEditLease() && !options.readOnly;
  const supportTitle = "Loan Evidence";
  const documentTitle = isLoanRecord() ? "Uploaded loan agreement" : "Uploaded lease PDF";
  return `
    ${evidenceSummaryMarkup(sourceEvidence)}
    ${evidenceFilterMarkup(sourceEvidence)}
    <div class="document-shell evidence-workbench-shell">
      <div class="document-toolbar"><span>${escapeHtml(options.title || state.upload.fileName || documentTitle)}</span><div><b>${supportTitle}</b></div></div>
      <div class="evidence-workbench">
        <details class="evidence-list support-list-disclosure" open>
          <summary>Support items (${filtered.length})</summary>
          <div>${filtered.length ? filtered.map(({ item, index }) => evidenceCard(item, index)).join("") : `<div class="empty-inline">No support items match this filter.</div>`}</div>
        </details>
        <div class="pdf-preview">
          ${state.upload.pdfUrl && !options.hidePdf ? `<div class="pdf-canvas-shell"><div class="pdf-page-stage"><canvas id="pdf-source-canvas"></canvas><div id="pdf-highlight-layer" class="pdf-highlight-layer"></div></div></div>` : `<div class="pdf-placeholder">${icon("lease")}<strong>${options.hidePdf ? "Record support package" : "Upload a PDF to preview the agreement here."}</strong></div>`}
          ${evidenceDetailCallout(selectedEvidence, { canReview })}
        </div>
      </div>
    </div>`;
}

function evidenceFilterMarkup(list) {
  const summary = evidenceSummary(list);
  const filters = [
    ["all", "All Evidence", summary.total],
    ["needs_support", "Needs Support", list.filter((item) => isWeakEvidence(item) || !evidenceReviewState(item).reviewed).length],
    ["accepted", "Accepted", summary.reviewed],
  ];
  return `<div class="evidence-filter-row" aria-label="Evidence filters">
    ${filters.map(([key, label, count]) => `<button type="button" class="${state.evidenceFilter === key ? "active" : ""}" data-evidence-filter="${key}">${escapeHtml(label)} <span>${count}</span></button>`).join("")}
  </div>`;
}

function evidenceSummaryMarkup(list) {
  const summary = evidenceSummary(list);
  return `<div class="evidence-summary-strip">
    ${evidenceSummaryItem("Source Items", summary.total, "blue")}
    ${evidenceSummaryItem("Strong Support", summary.strong, summary.strong === summary.total ? "green" : "blue")}
    ${evidenceSummaryItem("Reviewed", summary.reviewed, summary.reviewed ? "green" : "amber")}
    ${evidenceSummaryItem("Exceptions", summary.exceptions, summary.exceptions ? "amber" : "green")}
    ${evidenceSummaryItem("Needs Attention", summary.needsReview, summary.needsReview ? "amber" : "green")}
  </div>`;
}

function evidenceSummaryItem(label, value, tone) {
  return `<div class="evidence-summary-item ${tone}"><span>${escapeHtml(label)}</span><strong>${escapeHtml(String(value))}</strong></div>`;
}

function evidenceDetailCallout(item = {}, options = {}) {
  const review = evidenceReviewState(item);
  const canReview = Boolean(options.canReview && review.key);
  const supportOpen = state.activeEvidenceSupportKey === review.key;
  const sourceText = item?.source_clause || "Select a source term to review the extracted support.";
  return `<div class="highlight-callout evidence-detail-callout">
    <div class="evidence-detail-head">
      <div><strong>${escapeHtml(item?.field || "Selected term")}</strong><span>${badge(evidenceConfidenceLabel(item), evidenceTone(item))}${badge(review.label, review.reviewed ? "green" : review.comment ? "blue" : "amber")}</span></div>
      ${state.upload.pdfUrl ? `<a class="text-link" href="${state.upload.pdfUrl}${item?.source_page ? `#page=${item.source_page}` : ""}" target="_blank" rel="noreferrer">Open PDF Page</a>` : ""}
    </div>
    <div class="evidence-detail-grid">
      <section><span>Extracted Value</span><p>${escapeHtml(formatEvidenceValue(item || {}))}</p></section>
      <section><span>Source Clause</span><p>${escapeHtml(sourceText)}</p><small>Page ${escapeHtml(String(item?.source_page || "not identified"))}</small></section>
    </div>
    <div class="evidence-action-row">
      ${canReview ? `<button class="primary small" data-action="acceptEvidenceSource" data-evidence-review-key="${escapeAttr(review.key)}">${review.reviewed ? "Source Accepted" : "Accept Source"}</button>` : ""}
      ${canReview ? `<button class="ghost small" data-action="prepareEvidenceSupport" data-evidence-review-key="${escapeAttr(review.key)}">Needs Support</button>` : ""}
      ${review.key ? `<button class="ghost small" data-attention-field="${escapeAttr(review.key)}">Open Field</button>` : ""}
      ${review.needsSupport ? badge("Needs support", "amber") : isWeakEvidence(item) ? badge("Needs stronger support", "amber") : badge("Audit support ready", "green")}
    </div>
    ${supportOpen ? `<div class="evidence-support-box">
        <label><span>Reason Required</span><textarea data-evidence-support-comment placeholder="Explain what loan evidence is missing">${escapeHtml(state.evidenceSupportComment)}</textarea></label>
      <div><button class="primary small" data-action="saveEvidenceSupport" data-evidence-review-key="${escapeAttr(review.key)}">Save Exception</button><button class="ghost small" data-action="cancelEvidenceSupport">Cancel</button></div>
    </div>` : ""}
    ${review.reviewedAt ? `<div class="evidence-review-note"><strong>Evidence Decision</strong><p>${escapeHtml(review.label)}${review.reviewedBy ? ` by ${escapeHtml(review.reviewedBy)}` : ""}${review.reviewedAt ? ` at ${escapeHtml(review.reviewedAt)}` : ""}</p></div>` : ""}
    ${review.comment ? `<div class="evidence-review-note"><strong>Reviewer Comment</strong><p>${escapeHtml(review.comment)}</p></div>` : ""}
  </div>`;
}

function formatEvidenceValue(item) {
  let value = String(item.value || "");
  value = value.replace(/\b(\d{1,2})-(\d{1,2})-(\d{4})\b/g, (_, m, d, y) => `${m.padStart(2, "0")}/${d.padStart(2, "0")}/${y}`);
  value = value.replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, (_, m, d, y) => `${m.padStart(2, "0")}/${d.padStart(2, "0")}/${y}`);
  value = value.replace(/: ?(\d+(?:\.\d+)?)/g, (_, amount) => `: ${money(Number(amount))}`);
  if ((item.field || "").toLowerCase().includes("rent") && /^\d+(\.\d+)?$/.test(value)) return money(Number(value));
  return value || "No value extracted";
}

function fallbackEvidence() {
  return [
    { field: "Invoice Date", value: state.lease.leaseCommencement, confidence: "Demo", source_clause: "Upload an invoice or fixed-asset support document to replace this with AI-extracted source evidence.", source_page: "" },
    { field: "In-Service Date", value: state.lease.rentCommencement, confidence: "Demo", source_clause: "Placed-in-service support will appear here when captured from the invoice, project support, or reviewer override.", source_page: "" },
    { field: "Gross Cost / Cost Basis", value: state.lease.rsf, confidence: "Demo", source_clause: "Invoice totals, sales tax, freight, shipping, installation, and allocation support will appear here after extraction.", source_page: "" },
  ];
}

function schedulePanel(schedule, compact) {
  const total = schedule.reduce((sum, row) => sum + row.cash, 0);
  const totalInterest = schedule.reduce((sum, row) => sum + (row.interest || row.gaap || 0), 0);
  const endingBalance = schedule.at(-1)?.balance ?? schedule.at(-1)?.deferred ?? 0;
  const gaap = schedule[0]?.gaap || 0;
  const deferred = schedule.at(-1)?.deferred || 0;
  const showAll = !compact || state.scheduleRows === "all";
  const visibleRows = showAll ? schedule : schedule.slice(0, 8);
  return `
    <article class="panel schedule-panel ${compact ? "compact" : ""}">
      <div class="panel-head">
        <div><h2>Depreciation Schedule</h2><p>${schedule.length} months. Updates as reviewed cost basis, in-service date, useful life, method, and convention change.</p></div>
        ${compact ? `<span class="schedule-mode">Full schedule</span>` : ""}
      </div>
      <div class="schedule-summary">
        <div><span>Total Depreciation</span><strong>${money(total)}</strong></div>
        <div><span>Accumulated Depreciation</span><strong>${money(totalInterest || total)}</strong></div>
        <div><span>Monthly Depreciation</span><strong>${money(gaap || (schedule[0]?.cash || 0))}</strong></div>
        <div><span>Net Book Value</span><strong>${money(endingBalance || deferred)}</strong></div>
      </div>
      <div class="schedule-table-wrap compact-wrap">${scheduleGrid(visibleRows)}</div>
    </article>`;
}

function validationMarkup(warnings, blockers) {
  if (blockers.length) return `<div class="warning blocking">${blockers.map((item) => `<span>${item}</span>`).join("")}</div>`;
  if (warnings.length) return `<div class="warning">${warnings.map((item) => `<span>${item}</span>`).join("")}</div>`;
  return "";
}

function reviewVisibleWarnings(warnings, checklist) {
  const scheduleCoverage = checklist.find((item) => item.key === "rent_schedule_coverage_reviewed");
  return (warnings || []).filter((warning) => {
    if (/gap|overlap|uncovered|missing period|\$0\.00/i.test(warning)) return !scheduleCoverage?.ok;
    return true;
  });
}

function contextualGuidanceBanner(view, context = {}) {
  const items = contextualGuidanceItems(view, context).slice(0, 4);
  if (!items.length) return "";
  const title = {
    workspace: "Finish these review items",
    approval: "Approver focus",
    change: "Amendment next steps",
    cam: "Covenant items to resolve",
  }[view] || "Next steps";
  const detail = {
    workspace: "Open the item that needs attention, then submit when the review is ready.",
    approval: "Review these items before approving or sending the packet back.",
    change: "Complete the changed-term review without opening a separate checklist.",
    cam: "Resolve testing and support items before sending lender package detail.",
  }[view] || "Open the item that needs attention.";
  return `<section class="context-guidance ${escapeAttr(view)}">
    <span class="context-guidance-icon">${icon(items.some((item) => item.blocking) ? "warning" : "bell")}</span>
    <div class="context-guidance-main">
      <strong>${escapeHtml(title)}</strong>
      <small>${escapeHtml(detail)}</small>
      <div class="context-guidance-actions">
        ${items.map(contextualGuidanceButton).join("")}
      </div>
    </div>
  </section>`;
}

function nextBestActionMarkup(view, context = {}) {
  const action = nextBestActionModel(view, context);
  if (!action) return "";
  const meta = action.meta?.length ? action.meta : [];
  return `<section class="next-best-action ${escapeAttr(action.tone || "blue")}">
    <span class="next-best-icon">${icon(action.icon || "bell")}</span>
    <div class="next-best-copy">
      <small>Next best action</small>
      <strong>${escapeHtml(action.title)}</strong>
      <p>${escapeHtml(action.detail)}</p>
      ${meta.length ? `<div class="next-best-meta">${meta.map((item) => `<span>${escapeHtml(item)}</span>`).join("")}</div>` : ""}
    </div>
    <div class="next-best-actions">
      ${nextBestActionButton(action.primary, true)}
      ${(action.secondary || []).map((item) => nextBestActionButton(item, false)).join("")}
    </div>
  </section>`;
}

function nextBestActionButton(action = {}, primary = false) {
  if (!action.label) return "";
  const attrs = [
    action.action ? `data-action="${escapeAttr(action.action)}"` : "",
    action.view ? `data-view="${escapeAttr(action.view)}"` : "",
    action.target ? `data-guidance-target="${escapeAttr(action.target)}"` : "",
    action.fieldKey ? `data-attention-field="${escapeAttr(action.fieldKey)}"` : "",
    action.recordTab ? `data-record-tab="${escapeAttr(action.recordTab)}"` : "",
    action.camPropertyOpen ? `data-cam-property-open="${escapeAttr(action.camPropertyOpen)}"` : "",
  ].filter(Boolean).join(" ");
  return `<button class="${primary ? "primary" : "ghost"} small" ${attrs}>${action.icon ? icon(action.icon) : ""}${escapeHtml(action.label)}</button>`;
}

function nextBestActionModel(view, context = {}) {
  if (view === "workspace") return reviewerNextBestAction(context);
  if (view === "approval") return approverNextBestAction(context);
  if (view === "change") return amendmentNextBestAction(context);
  if (view === "cam") return camNextBestAction(context);
  if (view === "record") return recordNextBestAction(context);
  return null;
}

function reviewerNextBestAction(context = {}) {
  const checklist = context.checklist || preSubmitChecklist();
  const openItems = contextualGuidanceItems("workspace", context);
  const blockers = context.blockers || [];
  if (canSubmitForApproval()) {
    return {
      tone: "green",
      icon: "approval",
      title: `Submit Version ${versionLabel()} for approval`,
      detail: "Required fields, evidence support, and schedule checks are complete enough to route to the approver.",
      meta: ["Reviewer-owned upload", `${scheduleFor(state.lease).length} schedule months`, `${currentEvidenceList().length} source items`],
      primary: { label: "Submit to Approver", action: "submitApproval", icon: "approval" },
      secondary: [{ label: "Review Schedule", target: ".schedule-panel" }],
    };
  }
  const first = openItems[0];
  return {
    tone: blockers.length || first?.blocking ? "amber" : "blue",
    icon: blockers.length || first?.blocking ? "warning" : "review",
    title: first ? first.label : "Finish reviewer checks",
    detail: first?.detail || "Complete the remaining field, evidence, and schedule checks before routing this version.",
    meta: [`${openItems.length || checklist.filter((item) => !item.ok).length} item${(openItems.length || checklist.filter((item) => !item.ok).length) === 1 ? "" : "s"} left`, `${Object.values(effectiveFieldReviews()).filter((review) => ["Reviewed", "User Edited"].includes(review.status)).length}/${requiredReviewKeys.length} fields reviewed`],
    primary: first?.fieldKey ? { label: "Open Field", fieldKey: first.fieldKey } : { label: "Go to Item", target: first?.target || "#pre-submit-checklist" },
    secondary: [{ label: "Open Checklist", target: "#pre-submit-checklist" }],
  };
}

function approverNextBestAction(context = {}) {
  const packet = context.packet || approvalPacketModel();
  const openItems = contextualGuidanceItems("approval", { packet });
  if (canApproveLease() && !packet.blockers.length && !packet.blockingCount) {
    return {
      tone: "green",
      icon: "approval",
      title: `Approve and lock Version ${versionLabel()}`,
      detail: "The packet has no blocking support items. Approve when the loan evidence and debt schedule look reasonable.",
      meta: [`${packet.evidenceRows.length} evidence rows`, `${packet.schedule.length} schedule months`, "Independent approver"],
      primary: { label: "Approve Version", action: "approve", icon: "approval" },
      secondary: [{ label: "Open Schedule", target: ".approval-schedule-panel" }],
    };
  }
  const first = openItems[0];
  return {
    tone: first?.blocking || packet.blockingCount ? "amber" : "blue",
    icon: first?.blocking || packet.blockingCount ? "warning" : "review",
    title: first ? first.label : "Review packet exceptions",
    detail: first?.detail || "Inspect open support items, then approve or send back with one focused request.",
    meta: [`${packet.openCount} open item${packet.openCount === 1 ? "" : "s"}`, `${packet.blockingCount} blocking`],
    primary: { label: "Open Item", target: first?.target || ".approval-evidence-card" },
    secondary: [{ label: "Prepare Send Back", action: "prepareSendBack" }],
  };
}

function amendmentNextBestAction(context = {}) {
  const analysis = context.analysis || state.amendment.analysis || latestAmendmentAnalysis();
  const issues = amendmentFieldReviewIssues();
  if (context.pendingPreview) {
    return {
      tone: "amber",
      icon: "change",
      title: `Confirm Version ${versionLabel(state.amendment.pendingToVersion)} creation`,
      detail: "Review the side-by-side changed terms and loan evidence before creating the next loan version.",
      meta: [`${(analysis?.detected_changes || []).length} detected changes`, "Preview only"],
      primary: { label: "Open Preview", target: ".amendment-confirmation" },
      secondary: [{ label: "Create Version", action: "createAmendmentVersion" }],
    };
  }
  if (issues.length) {
    const first = issues[0];
    return {
      tone: first.blocking ? "amber" : "blue",
      icon: "checklist",
      title: first.label,
      detail: first.detail || "Review changed-term disposition before routing the amended version.",
      meta: [`${issues.length} field review item${issues.length === 1 ? "" : "s"}`],
      primary: { label: "Open Changed Terms", target: ".version-comparison-panel" },
      secondary: state.lease.versionComparison?.available ? [{ label: "Export Workpaper", action: "downloadAmendmentWorkpaper" }] : [],
    };
  }
  if (state.lease.versionComparison?.available) {
    return {
      tone: "green",
      icon: "export",
      title: "Amendment packet is workpaper-ready",
      detail: "Changed terms, reviewer decision, loan evidence, and schedule impact are available for export.",
      meta: [`Version ${versionLabel(state.lease.versionComparison?.to_version || state.lease.version)}`, "Decision retained"],
      primary: { label: "Export Workpaper", action: "downloadAmendmentWorkpaper", icon: "export" },
      secondary: [{ label: "Open Comparison", action: "openVersionComparison" }],
    };
  }
  return {
    tone: selectedAmendmentFile ? "blue" : "amber",
    icon: "change",
    title: selectedAmendmentFile ? "Analyze the modification" : "Upload a modification PDF",
      detail: selectedAmendmentFile ? "Run analysis to compare the modification against the current loan version." : "Start with the modification document, then LoanLine will detect ASC 470 changes and source support.",
    meta: [state.amendment.fileName || "No amendment selected"],
    primary: selectedAmendmentFile ? { label: "Analyze Amendment", action: "analyzeAmendment" } : { label: "Open Upload Area", target: ".amendment-upload" },
    secondary: [{ label: "Use Demo Amendment", action: "analyzeDemoAmendment" }],
  };
}

function camNextBestAction(context = {}) {
  const model = context.model || camAllocationModel(state.camProperty || "");
  const first = (model.exceptions || [])[0];
  if (!first && model.rows.length) {
    return {
      tone: "green",
      icon: "export",
      title: "Export covenant package",
      detail: "Loan scope, covenant inputs, test results, and lender support are ready for workbook export.",
      meta: [`${model.rows.length} loans`, `${money(model.camPool)} testing base`, `${model.allocationTotal.toFixed(2)}% mapped`],
      primary: { label: "Export Covenant Package", action: "downloadCamAllocation", icon: "export" },
      secondary: [{ label: "Review Lender Support", target: ".cam-invoice-panel" }],
    };
  }
  return {
    tone: first?.blocking ? "amber" : "blue",
    icon: first ? "warning" : "report",
    title: first?.label || "Complete covenant setup",
    detail: first?.detail || "Select a property, confirm debt basis, map covenant inputs, and review testing treatment.",
    meta: [`${(model.exceptions || []).length} item${(model.exceptions || []).length === 1 ? "" : "s"} to resolve`, `${model.rows.length} loan rows`],
    primary: { label: "Open Item", target: first ? camGuidanceTarget(first.label) : ".cam-toolbar" },
    secondary: [{ label: "Property Setup", view: "admin" }],
  };
}

function recordNextBestAction(context = {}) {
  const docs = context.docs || recordDocuments();
  const summary = evidenceSummary(currentEvidenceList());
  const packageItems = auditPackageItems(docs, summary);
  const open = packageItems.filter((item) => !item.ok);
  if (!open.length && isLeaseLocked()) {
    return {
      tone: "green",
      icon: "export",
      title: "Export the audit-ready debt package",
      detail: "This locked record has loan evidence, schedule, support summary, and approval history available for controller review.",
      meta: [`${docs.length} documents`, `${summary.strong}/${summary.total} strong evidence`, `Version ${versionLabel()}`],
      primary: { label: "Debt Review Package", action: "downloadFullLeasePackage", icon: "export" },
      secondary: [{ label: "Open Documents", recordTab: "documents" }],
    };
  }
  const first = open[0];
  return {
    tone: "amber",
    icon: "warning",
    title: first?.label || "Complete the record package",
    detail: first?.detail || "Finish the open support items before treating this record as audit-ready.",
    meta: [`${open.length} package item${open.length === 1 ? "" : "s"} open`, `Version ${versionLabel()}`],
    primary: { label: /source/i.test(first?.label || "") ? "Open Documents" : "Open Evidence", recordTab: /source|workbook/i.test(first?.label || "") ? "documents" : "evidence" },
    secondary: [{ label: "Download Debt Package", action: "downloadClosePackage" }],
  };
}

function contextualGuidanceItems(view, context = {}) {
  if (view === "workspace") {
    const checklist = context.checklist || preSubmitChecklist();
    const blockers = (context.blockers || []).map((item) => ({ label: "Fix date blocker", detail: item, target: ".terms-panel", blocking: true }));
    const openChecklist = checklist
      .filter((item) => !item.ok)
      .flatMap((item) => {
        if (item.fields?.length) {
          return item.fields.map((field) => ({ label: field.label, detail: item.label, fieldKey: field.key, blocking: item.blocking }));
        }
        return [{ label: item.label, detail: item.detail, target: guidanceTargetForChecklistItem(item), blocking: item.blocking }];
      });
    return [...blockers, ...dedupeGuidanceItems(openChecklist)];
  }

  if (view === "approval") {
    const packet = context.packet || approvalPacketModel();
    const controlMessages = (packet.controlMessages || []).map((message) => ({ label: "Control restriction", detail: message, target: ".approval-decision-card", blocking: true }));
    const blockers = (packet.blockers || []).map((message) => ({ label: "Blocking issue", detail: message, target: ".approval-decision-card", blocking: true }));
  const fields = (packet.fieldIssues || []).map((item) => ({ label: item.label, detail: item.needsSupport ? "Needs loan evidence" : item.edited ? "Reviewer edited field" : "Reviewer note available", target: ".approval-evidence-card" }));
    const modification = (packet.amendmentFields || []).map((item) => ({ label: item.label, detail: item.disposition || "Changed term needs review", target: ".approver-amendment-packet", blocking: item.disposition === "Needs Support" || item.disposition === "Unreviewed" }));
    const warnings = (packet.checklistWarnings || []).map((item) => ({ label: item.label, detail: item.detail, target: ".approval-reviewer-work", blocking: item.blocking }));
    return [...controlMessages, ...blockers, ...modification, ...fields, ...warnings];
  }

  if (view === "change") {
    const issues = amendmentFieldReviewIssues().map((item) => ({
      label: item.label,
      detail: item.detail || item.disposition || "Changed term needs disposition",
      target: ".version-comparison-panel",
      blocking: item.blocking,
    }));
    if (issues.length) return issues;
    if (context.analysis && !state.lease.versionComparison?.available) {
      return [{ label: "Create modification version", detail: "Review the preview, then create the next version when ready.", target: ".amendment-confirmation" }];
    }
    return [];
  }

  if (view === "cam") {
    const model = context.model || camAllocationModel(state.camProperty || "");
    return (model.exceptions || []).map((item) => ({
      label: item.label,
      detail: item.detail,
      target: camGuidanceTarget(item.label),
      blocking: /missing|exceeds|over allocated/i.test(item.label),
    }));
  }

  return [];
}

function contextualGuidanceButton(item) {
  const attrs = item.fieldKey
    ? `data-attention-field="${escapeAttr(item.fieldKey)}"`
    : `data-guidance-target="${escapeAttr(item.target || ".content")}"`;
  return `<button type="button" class="${item.blocking ? "danger-soft" : "ghost"} small" ${attrs}>
    <span>${escapeHtml(item.label)}</span>
    <em>${escapeHtml(item.detail || "Open item")}</em>
  </button>`;
}

function guidanceTargetForChecklistItem(item) {
  if (item.key === "source_evidence_attached" || item.key === "weak_evidence_addressed") return ".evidence-workbench-shell";
  if (item.key === "rent_schedule_coverage_reviewed" || item.key === "slr_schedule_reviewed") return ".schedule-panel";
  if (item.key === "amendment_field_reviews_complete") return ".version-comparison-panel";
  return ".terms-panel";
}

function camGuidanceTarget(label) {
  if (/cost|variance|exclusion/i.test(label)) return ".cam-category-panel";
  if (/source|treatment|cap/i.test(label)) return ".cam-treatment-panel";
  if (/invoice/i.test(label)) return ".cam-invoice-panel";
  return ".cam-allocation-panel";
}

function dedupeGuidanceItems(items) {
  const seen = new Set();
  return items.filter((item) => {
    const key = `${item.fieldKey || item.target}:${item.label}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function preSubmitChecklistMarkup(items) {
  const complete = checklistComplete(items);
  return `<section class="panel pre-submit-panel" id="pre-submit-checklist">
    <div class="panel-head"><div><h2>Review Checks</h2><p>What still needs attention before this loan package goes to the approver.</p></div>${badge(complete ? "Ready for Approval" : "Open Items", complete ? "green" : "amber")}</div>
    <div class="pre-submit-grid">
      ${items.map((item) => `<div class="check-item ${item.ok ? "ok" : item.blocking ? "blocking" : "warn"}">
        <span>${icon(item.ok ? "review" : item.blocking ? "shield" : "change")}</span>
        <div>
          <strong>${item.label}</strong>
          <small>${item.detail}${item.certified ? ` | Certified${item.certified_by ? ` by ${item.certified_by}` : ""}` : ""}${item.comment ? ` | Note: ${escapeHtml(item.comment)}` : ""}</small>
          ${item.fields?.length ? `<div class="attention-links">${item.fields.map((field) => `<button type="button" class="text-link" data-attention-field="${escapeAttr(field.key)}">${escapeHtml(field.label)}</button>`).join("")}</div>` : ""}
        </div>
      </div>`).join("")}
    </div>
  </section>`;
}

function record(label, value) {
  return `<dt>${label}</dt><dd>${value}</dd>`;
}

function recordContent() {
  const isAssetLine = state.lease.loanTerms?.product_domain === "assetline";
  if (state.recordTab === "schedule") return `<div class="panel-head nested-head"><div><h2>${isAssetLine ? "Depreciation Schedule" : "Debt Amortization Schedule"}</h2><p>${isAssetLine ? "Reviewer-controlled monthly depreciation, accumulated depreciation, NBV, and JE support." : "Downloadable schedule generated from reviewed loan terms."}</p></div><div class="record-schedule-tools"><label class="field compact-filter"><span>Filter Month</span><input data-month-filter value="${state.monthFilter}" placeholder="${isAssetLine ? "2026-05" : "Jan 2025"}" /></label><button class="ghost download-link" data-action="downloadSchedule">${icon("export")}Download Excel</button></div></div>${tableDensityControlMarkup()}${scheduleTableContent(scheduleFor(state.lease), true)}`;
  if (state.recordTab === "evidence") return recordEvidencePackageMarkup();
  if (state.recordTab === "comparison") return versionComparisonMarkup();
  if (state.recordTab === "versions") return versionHistoryMarkup();
  if (state.recordTab === "audit") return table(["Date / Time", "User", "Action", "Details"], state.audit);
  if (state.recordTab === "changes" && isAssetLine) return assetLineChangeControlMarkup();
  if (state.recordTab === "changes") return `<div class="panel-head nested-head"><div><h2>Modification Requests</h2><p>Modifications, refinancings, and reviewer decisions for this loan record.</p></div><div class="record-schedule-tools"><button class="primary small" data-view="change">${icon("plus")}Upload Modification</button>${state.lease.versionComparison?.available ? `<button class="ghost small" data-action="downloadAmendmentWorkpaper">${icon("export")}Export Modification Workpaper</button>` : ""}</div></div><div class="activity-list">${state.changes.map((change) => `<div class="change-row"><span>${icon("change")}</span><div><strong>${change.label}</strong><p>${change.detail}</p></div></div>`).join("")}</div>${state.amendment.analysis ? amendmentAnalysisMarkup(state.amendment.analysis) : ""}${state.lease.versionComparison?.available ? amendmentWorkpaperPreviewMarkup() : ""}`;
  if (state.recordTab === "documents") return documentsCenterMarkup();
  if (isAssetLine) return assetLineRecordSummaryMarkup();
  return `<dl class="record-list">
    ${record("Property", state.lease.property)}
    ${record("Lender", state.lease.suite)}
    ${record("Origination Date", state.lease.leaseCommencement)}
    ${record("First Payment Date", state.lease.rentCommencement)}
    ${record("Maturity Date", state.lease.expiration)}
    ${record("Status", badge(state.lease.status || "Approved & Locked", "green"))}
    ${record("Version", versionLabel())}
    ${record("Reviewer", state.lease.reviewer)}
    ${record("Approver", state.lease.approver)}
  </dl>`;
}

function assetLineRecordSummaryMarkup() {
  const terms = state.lease.loanTerms || {};
  const packagePayload = state.lease.assetPackage || {};
  const asset = packagePayload.asset_register?.[0] || {};
  return `<dl class="record-list">
    ${record("Property / Entity", state.lease.property)}
    ${record("Vendor", state.lease.suite || asset.vendor || "Needs Review")}
    ${record("Invoice Date", state.lease.leaseCommencement || asset.invoice_date || "Needs Review")}
    ${record("In-Service Date", state.lease.rentCommencement || asset.in_service_date || "Needs Review")}
    ${record("Asset Category", terms.asset_category || asset.category || "Needs Review")}
    ${record("Useful Life", terms.useful_life_years ? `${escapeHtml(String(terms.useful_life_years))} years` : "Needs Review")}
    ${record("Depreciation Method", terms.depreciation_method || "straight-line")}
    ${record("Convention", terms.convention || "Needs Review")}
    ${record("Gross Cost", money(terms.gross_cost || asset.gross_cost || 0))}
    ${record("Accumulated Depreciation", money(terms.accumulated_depreciation || 0))}
    ${record("Net Book Value", money(terms.net_book_value || asset.net_book_value || 0))}
    ${record("Status", badge(state.lease.status || "Needs Review", /approved|active|ready/i.test(state.lease.status || "") ? "green" : "amber"))}
    ${record("Reviewer", state.lease.reviewer)}
    ${record("Approver", state.lease.approver)}
  </dl>`;
}

function assetLineChangeControlMarkup() {
  const packagePayload = state.lease.assetPackage || {};
  const workflows = packagePayload.workflows || [];
  const rows = workflows.slice(0, 8).map((workflow) => [
    escapeHtml(workflow.workflow_type ? fieldLabelFromKey(workflow.workflow_type) : "Asset Workflow"),
    badge(workflow.status || workflow.payload?.review_status || "Needs Review", /ready|approved|locked/i.test(`${workflow.status || workflow.payload?.review_status || ""}`) ? "green" : "amber"),
    escapeHtml(workflow.updated_at || workflow.created_at || "Open"),
  ]);
  const actions = [
    ["Capitalization Review", "capitalization-review"],
    ["Useful-Life Governance", "useful-life-governance"],
    ["Depreciation Governance", "depreciation-governance"],
    ["Disposal / CIP", "disposal-cip"],
    ["Depreciation Rollforward", "depreciation-rollforward"],
    ["Month-End Close", "month-end-close"],
    ["JE Review", "je-review"],
    ["ERP Prep", "erp-integration"],
    ["Accounting Lifecycle", "accounting-lifecycle"],
    ["Audit Provenance", "audit-provenance"],
  ];
  return `<div class="panel-head nested-head"><div><h2>Asset Governance Workflows</h2><p>Capitalization, useful life, depreciation, lifecycle status, and provenance reviews for this asset package.</p></div><button class="ghost small" data-action="downloadSchedule">${icon("export")}Export Asset Package</button></div>
    <div class="action-row">${actions.map(([label, workflow]) => `<button class="ghost small" data-action="loadAssetLineWorkflow" data-asset-workflow="${escapeAttr(workflow)}">${icon("review")}${escapeHtml(label)}</button>`).join("")}</div>
    ${rows.length ? table(["Workflow", "Status", "Updated"], rows) : `<div class="empty-inline">No governed workflow snapshots have been refreshed yet.</div>`}`;
}

function recordEvidencePackageMarkup() {
  if (state.lease.loanTerms?.product_domain === "assetline") {
    const evidence = currentEvidenceList();
    return `<div class="panel-head nested-head"><div><h2>Asset Evidence Package</h2><p>Invoice, capitalization, useful-life, depreciation, and provenance support behind this asset package.</p></div>${badge(`${evidenceSummary(evidence).reviewed}/${evidence.length} accepted`, evidence.length && evidenceSummary(evidence).reviewed === evidence.length ? "green" : "amber")}</div>
      ${evidenceTraceabilityMatrixMarkup("record")}
      ${leaseEvidenceWorkbenchMarkup(evidence, { title: `${state.lease.id} asset evidence package`, readOnly: true, hidePdf: !state.upload.pdfUrl })}`;
  }
  const evidence = currentEvidenceList();
  return `<div class="panel-head nested-head"><div><h2>Loan Evidence Package</h2><p>Accepted loan evidence behind this loan record.</p></div>${badge(`${evidenceSummary(evidence).reviewed}/${evidence.length} accepted`, evidenceSummary(evidence).reviewed === evidence.length ? "green" : "amber")}</div>
    ${evidenceTraceabilityMatrixMarkup("record")}
    ${leaseEvidenceWorkbenchMarkup(evidence, { title: `${state.lease.id} evidence package`, readOnly: true, hidePdf: !state.upload.pdfUrl })}`;
}

function documentsCenterMarkup() {
  const docs = recordDocuments();
  const sourceCategories = ["Original Loan Agreement", "Modification"];
  const versionDocs = docs.filter((doc) => sourceCategories.includes(doc.category));
  const generatedDocs = docs.filter((doc) => !sourceCategories.includes(doc.category));
  const sourceDocs = docs.filter((doc) => sourceCategories.includes(doc.category));
  const workpaperDocs = docs.filter((doc) => !sourceDocs.includes(doc) && /schedule|workpaper|export/i.test(`${doc.category} ${doc.title}`));
  const auditDocs = docs.filter((doc) => /audit/i.test(`${doc.category} ${doc.title}`));
  const selectedDoc = docs.find((doc) => doc.id === state.selectedDocumentId) || docs.find((doc) => doc.previewable) || docs[0];
  return `<div class="panel-head nested-head">
    <div><h2>Documents & Export Center</h2><p>Version-aware support files and audit-ready exports for this loan record.</p></div>
    <div class="document-toolbar">
      ${canReplaceOriginalDocument() ? `<button class="ghost small" data-action="replaceOriginalDocument">${icon("upload")}Replace Source PDF</button><input id="replace-original-document" type="file" accept=".pdf,.doc,.docx,.tif,.tiff" hidden />` : ""}
      <button class="primary small" data-action="downloadFullLeasePackage">${icon("export")}Download Debt Package</button>
    </div>
  </div>
  <section class="document-summary-grid">
    ${metric("Support Files", String(versionDocs.length), "Loan and modification uploads", "lease", "blue")}
    ${metric("Generated Exports", String(generatedDocs.length), "Schedules and control logs", "export", "green")}
    ${metric("Current Version", versionLabel(), state.lease.status || "Draft", "lock", isLeaseLocked() ? "green" : "amber")}
  </section>
  ${documentPackageReadinessMarkup({ sourceDocs, workpaperDocs, auditDocs, docs })}
  <div class="document-center-layout">
    <div class="document-center">
      ${documentGroupMarkup("Source Documents", sourceDocs, selectedDoc, "Source PDFs appear here after the loan agreement or modification upload is stored.", [{ label: "Upload Loan", view: "upload", primary: true }])}
      ${documentGroupMarkup("Generated Workpapers", workpaperDocs, selectedDoc, "Debt workbooks and modification workpapers appear after schedule generation or modification review.", [{ label: "Download Debt Workbook", action: "downloadSchedule", primary: true }])}
      ${documentGroupMarkup("Audit Evidence", auditDocs, selectedDoc, "Audit exports appear once review, approval, amendment, or document actions are recorded.", [{ label: "Open Audit Log", recordTab: "audit", primary: true }])}
    </div>
    ${documentPreviewPanel(selectedDoc)}
  </div>`;
}

function documentPackageReadinessMarkup({ sourceDocs, workpaperDocs, auditDocs, docs }) {
  const items = [
    { label: "Source documents", ok: sourceDocs.length > 0, detail: sourceDocs.length ? `${sourceDocs.length} loan/modification file${sourceDocs.length === 1 ? "" : "s"}` : "Upload or replace source PDFs from this record." },
    { label: "Generated workpapers", ok: workpaperDocs.length > 0, detail: workpaperDocs.length ? `${workpaperDocs.length} workbook/export item${workpaperDocs.length === 1 ? "" : "s"}` : "Generate schedules or modification workpapers as needed." },
    { label: "Audit evidence", ok: auditDocs.length > 0 || state.audit.length > 0, detail: auditDocs.length ? `${auditDocs.length} audit export${auditDocs.length === 1 ? "" : "s"}` : `${state.audit.length} audit event${state.audit.length === 1 ? "" : "s"} available in History.` },
    { label: "Full package", ok: docs.length > 1, detail: "Download the complete debt package when the record is ready." },
  ];
  return `<section class="document-readiness-panel">
    <div><span class="eyebrow">Package Readiness</span><strong>Everything stays with the loan record.</strong><small>Documents, exports, and audit support remain connected to this loan instead of becoming a separate workspace.</small></div>
    <div class="document-readiness-list">
      ${items.map((item) => `<div class="${item.ok ? "ok" : "open"}"><span>${item.ok ? icon("check") : icon("warning")}</span><strong>${escapeHtml(item.label)}</strong><small>${escapeHtml(item.detail)}</small></div>`).join("")}
    </div>
  </section>`;
}

function documentGroupMarkup(title, docs, selectedDoc, emptyDetail = "", emptyActions = []) {
  if (!docs.length) return `<section class="document-group"><div class="mini-head"><strong>${escapeHtml(title)}</strong><span>0 items</span></div>${recoveryEmptyState({
    title: `No ${title.toLowerCase()} yet.`,
    detail: emptyDetail || "This section fills in automatically as the debt workflow creates support.",
    actions: emptyActions,
    compact: true,
  })}</section>`;
  return `<section class="document-group">
    <div class="mini-head"><strong>${escapeHtml(title)}</strong><span>${docs.length} item${docs.length === 1 ? "" : "s"}</span></div>
    ${docs.map((doc) => documentPackageRow(doc, selectedDoc?.id === doc.id)).join("")}
  </section>`;
}

function recordDocuments() {
  const storedDocs = state.lease.documents || [];
  const virtualDocs = generatedRecordDocuments();
  if (storedDocs.length) {
    const storedKeys = new Set(storedDocs.map((doc) => `${doc.category || ""}:${doc.title || ""}`.toLowerCase()));
    return [
      ...storedDocs,
      ...virtualDocs.filter((doc) => !storedKeys.has(`${doc.category || ""}:${doc.title || ""}`.toLowerCase())),
    ];
  }
  return [
    {
      id: "local-original",
      title: state.upload.fileName || "Executed Loan Agreement.pdf",
      category: "Original Loan Agreement",
      version: "1.0",
      status: state.upload.pdfUrl ? "Available" : "Not stored",
      description: "Uploaded loan agreement that supports the original version.",
      downloadable: Boolean(state.upload.pdfUrl),
      localAction: "downloadPdf",
    },
    ...virtualDocs,
  ];
}

function generatedRecordDocuments() {
  const docs = [
    {
      id: "local-excel",
      title: `${state.lease.id}_Debt_Workbook.xlsx`,
      category: "Schedule Export",
      version: versionLabel(),
      status: "Generated",
    description: "Debt terms, loan evidence, amortization schedule, version history, and audit log.",
      downloadable: true,
      localAction: "downloadSchedule",
    },
  ];
  if (state.lease.versionComparison?.available) {
    docs.push({
      id: "local-amendment-workpaper",
      title: `${state.lease.id}_Modification_Workpaper_v${versionLabel()}.xlsx`,
      category: "Modification Workpaper",
      version: versionLabel(),
      status: "Generated",
    description: "Modification recommendation, changed terms, loan evidence, field dispositions, schedule impact, checklist, and audit trail.",
      downloadable: true,
      localAction: "downloadAmendmentWorkpaper",
    });
  }
  if (state.audit?.length) {
    docs.push({
      id: "local-audit",
      title: `${state.lease.id}_audit_log.csv`,
      category: "Audit Log",
      version: "All",
      status: "Generated",
      description: "Timestamped control trail for the debt package.",
      downloadable: true,
      localAction: "downloadAuditCsv",
    });
  }
  return docs;
}

function documentMiniRow(doc) {
  return `<div>
    ${icon(documentIcon(doc.category))}
    <strong>${escapeHtml(doc.title)}</strong>
    <span>${escapeHtml(doc.category)} | Version ${escapeHtml(doc.version || "All")}</span>
    ${documentDownloadButton(doc)}
  </div>`;
}

function documentPackageRow(doc, selected = false) {
  return `<article class="document-package-row">
    <div class="document-package-icon">${icon(documentIcon(doc.category))}</div>
    <div>
      <div class="document-package-title">
        <strong>${escapeHtml(doc.title)}</strong>
        ${badge(doc.status || "Available", doc.downloadable ? "green" : "amber")}
      </div>
      <p>${escapeHtml(doc.description || "")}</p>
      <small>${documentMetadataLine(doc)}</small>
    </div>
    <div class="document-actions">
      ${documentPreviewButton(doc, selected)}
      ${documentDownloadButton(doc)}
    </div>
  </article>`;
}

function documentMetadataLine(doc) {
  return [
    doc.category,
    `Version ${doc.version || "All"}`,
    doc.file_type || "",
    doc.size_bytes ? formatBytes(doc.size_bytes) : "",
    doc.uploaded_by ? `By ${doc.uploaded_by}` : "",
    doc.created_at || "",
    doc.source || "",
  ].filter(Boolean).map(escapeHtml).join(" | ");
}

function documentPreviewButton(doc, selected) {
  if (!doc.previewable) return `<button class="ghost small" disabled title="Preview is available after the source document is stored.">Preview</button>`;
  return `<button class="${selected ? "primary" : "ghost"} small" data-doc-preview="${escapeAttr(doc.id)}">${icon("lease")}Preview</button>`;
}

function documentDownloadButton(doc) {
  if (!doc.downloadable) return `<button class="ghost small" disabled title="This generated item is not available yet.">Unavailable</button>`;
  if (doc.localAction) return `<button class="ghost small" data-action="${doc.localAction}">${icon("export")}Download</button>`;
  return `<button class="ghost small" data-doc-download="${escapeAttr(doc.download_url || "")}" data-doc-title="${escapeAttr(doc.title || "document")}">${icon("export")}Download</button>`;
}

function documentPreviewPanel(doc) {
  if (!doc) return `<aside class="document-preview-panel">${emptyAction("No document selected.", "Choose a document on the left to preview or download support.")}</aside>`;
  const previewUrl = doc.localAction === "downloadPdf" && state.upload.pdfUrl
    ? state.upload.pdfUrl
    : doc.preview_url
      ? state.signedPreviewUrls?.[doc.id] || authenticatedDocumentUrl(doc.preview_url)
      : "";
  const isPdf = /pdf/i.test(`${doc.content_type || ""} ${doc.file_type || ""} ${doc.title || ""}`);
  return `<aside class="document-preview-panel">
    <div class="panel-head compact-head"><div><h3>${escapeHtml(doc.title)}</h3><p>${escapeHtml(doc.content_type || doc.file_type || "Document")}</p></div>${badge(doc.status || "Available", doc.downloadable ? "green" : "amber")}</div>
    <dl class="document-metadata">
      ${record("Type", doc.file_type || "File")}
      ${record("Uploaded By", doc.uploaded_by || "System")}
      ${record("Storage", doc.storage_backend || "local")}
      ${record("Size", doc.size_bytes ? formatBytes(doc.size_bytes) : "Generated on download")}
      ${record("Date", doc.created_at || "Not available")}
    </dl>
    ${previewUrl && isPdf
      ? `<iframe class="document-preview-frame" src="${escapeAttr(previewUrl)}" title="${escapeAttr(doc.title || "Document preview")}"></iframe>`
      : `<div class="document-preview-empty">${icon("lease")}<strong>${doc.previewable ? "Preview opens from the stored source file." : "Preview is not available for this generated file."}</strong></div>`}
  </aside>`;
}

async function loadSignedDocumentUrl(path, disposition = "download") {
  if (!path) return "";
  const match = path.match(/\/leases\/(\d+)\/documents\/([^/]+)\/(?:download|preview)$/);
  if (!match) return authenticatedDocumentUrl(path);
  const [, leaseId, documentId] = match;
  const payload = await apiFetch(`/leases/${leaseId}/documents/${encodeURIComponent(documentId)}/signed-url?disposition=${encodeURIComponent(disposition)}`, { method: "POST" });
  return payload.url ? `${API_BASE}${payload.url}` : authenticatedDocumentUrl(path);
}

async function openSignedPreview(documentId) {
  const doc = recordDocuments().find((item) => item.id === documentId);
  if (!doc?.preview_url || doc.localAction) {
    previewBackendDocument(documentId);
    return;
  }
  setState((current) => ({ ...current, selectedDocumentId: documentId }));
  try {
    const url = await loadSignedDocumentUrl(doc.preview_url, "preview");
    setState((current) => ({
      ...current,
      signedPreviewUrls: { ...(current.signedPreviewUrls || {}), [documentId]: url },
      selectedDocumentId: documentId,
    }));
  } catch (error) {
    setState({ apiStatus: "error", apiMessage: error.message || "Could not create a secure preview link." });
  }
}

function canReplaceOriginalDocument() {
  return Boolean(state.backendLeaseId && currentUserRole() === "Reviewer" && !isLeaseLocked() && state.user === state.lease.reviewer);
}

function documentIcon(category) {
  if (/schedule|export/i.test(category || "")) return "export";
  if (/audit/i.test(category || "")) return "review";
  if (/modification|amendment|change/i.test(category || "")) return "change";
  return "lease";
}

function versionComparisonMarkup() {
  const comparison = state.lease.versionComparison || {};
  if (!comparison.available) {
    return `<div class="panel-head nested-head"><div><h2>Version Comparison</h2><p>${escapeHtml(comparison.summary || "Upload a modification to compare versions.")}</p></div><button class="primary small" data-view="change">${icon("plus")}Upload Modification</button></div>`;
  }
  const changedSchedule = (comparison.schedule_variances || []).filter((row) => row.changed || !state.comparisonChangedOnly);
  const termChanges = comparison.term_changes || [];
  const changedScheduleCount = (comparison.schedule_variances || []).filter((row) => row.changed).length;
  return `<div class="panel-head nested-head">
    <div><h2>Version Comparison</h2><p>${escapeHtml(comparison.summary || "")}</p></div>
    <div class="record-schedule-tools">
      <label class="toggle-row compact"><input type="checkbox" data-comparison-changed-only ${state.comparisonChangedOnly ? "checked" : ""} /> Changed only</label>
      <button class="ghost small" data-action="downloadSchedule">${icon("export")}Export Workbook</button>
    </div>
  </div>
  <div class="comparison-stat-row">
    ${comparisonStat("Changed Terms", termChanges.length)}
    ${comparisonStat("Changed Schedule Months", changedScheduleCount)}
    ${comparisonStat("Stored Decision", comparison.recommendation?.reviewer_action || "Open")}
  </div>
  <section class="comparison-executive-summary">
    <article>
      <span>What changed</span>
      <strong>${termChanges.length ? `${termChanges.length} loan term${termChanges.length === 1 ? "" : "s"}` : "No term changes"}</strong>
      <small>${changedScheduleCount ? `${changedScheduleCount} schedule month${changedScheduleCount === 1 ? "" : "s"} changed` : "No schedule changes detected"}</small>
    </article>
    <article>
      <span>Accounting impact</span>
      <strong>${escapeHtml((comparison.impact_summary || [])[0]?.impact || "Review not required")}</strong>
      <small>${escapeHtml((comparison.impact_summary || [])[0]?.detail || comparison.summary || "No accounting impact summary available.")}</small>
    </article>
    <article>
      <span>Reviewer decision</span>
      <strong>${escapeHtml(comparison.recommendation?.reviewer_action || "Open")}</strong>
      <small>${escapeHtml(comparison.recommendation?.override_reason || comparison.recommendation?.rationale || "Decision support is shown below.")}</small>
    </article>
  </section>
  <section class="comparison-summary-grid">
    ${(comparison.impact_summary || []).map((item) => `<article class="comparison-impact-card">
      <span>${escapeHtml(item.area)}</span>
      <strong>${escapeHtml(item.impact)}</strong>
      ${item.detail ? `<small>${escapeHtml(item.detail)}</small>` : ""}
    </article>`).join("")}
  </section>
  <section class="comparison-split">
    <article>
      <h3>Changed Loan Terms</h3>
      ${termChanges.length ? comparisonTermRows(termChanges, comparison) : `<div class="empty-inline">No term changes detected.</div>`}
    </article>
    <article>
      <h3>Amendment Decision Support</h3>
      ${(comparison.detected_changes || []).length ? `<div class="activity-list">${comparison.detected_changes.map((change) => `<div class="change-row"><span>${icon("change")}</span><div><strong>${escapeHtml(change.change_type || "Detected Change")}</strong><p>${escapeHtml(change.description || change.source_clause || "Review amendment support.")}</p>${change.source_page || change.source_clause ? `<small>${escapeHtml(sourceLabel(change))}</small>` : ""}</div></div>`).join("")}</div>` : `<div class="empty-inline">No AI-detected amendment changes stored for this version.</div>`}
      ${comparison.recommendation?.recommended_treatment ? `<div class="help-inline"><strong>${escapeHtml(comparison.recommendation.recommended_treatment)}</strong><span>${escapeHtml(comparison.recommendation.rationale || "")}</span></div>` : ""}
    </article>
  </section>
  <section class="comparison-schedule">
    <h3>Schedule Variance</h3>
    <div class="schedule-table-wrap">${table(["Month", "Prior Cash", "Current Cash", "Cash Variance", "Prior GAAP", "Current GAAP", "Deferred Variance"], changedSchedule.map((row) => [row.month, money(row.prior_cash), money(row.current_cash), money(row.cash_variance), money(row.prior_gaap), money(row.current_gaap), money(row.deferred_variance)]))}</div>
  </section>`;
}

function comparisonTermRows(rows, comparison, compact = false) {
  return `<div class="comparison-term-list">${rows.map((row) => {
    const key = comparisonNoteKey(row, comparison);
    const review = comparisonFieldReview(row, comparison);
    const commentOpen = state.activeComparisonCommentKey === key || (["Needs Support", "Adjusted", "Excluded"].includes(review.disposition) && review.note);
    const actions = ["Accepted", "Needs Support", "Adjusted", "Excluded"];
    return `<article class="comparison-term-card">
      <header><strong>${escapeHtml(row.field)}</strong><span>${row.confidence ? badge(escapeHtml(row.confidence), String(row.confidence).toLowerCase() === "high" ? "green" : "amber") : ""}${badge(escapeHtml(review.disposition || "Unreviewed"), dispositionTone(review.disposition))}</span></header>
      <div class="comparison-values">
        <div><span>Version ${versionLabel(comparison.from_version)}</span><p>${escapeHtml(formatComparisonValue(row.prior_value))}</p></div>
        <div><span>Version ${versionLabel(comparison.to_version)}</span><p>${escapeHtml(formatComparisonValue(row.current_value))}</p></div>
      </div>
      <div class="comparison-support">
        <div><span>Source</span>${sourceMarkup(row)}</div>
        <div class="field-review-controls">
          <span>Field Review</span>
          <div class="amendment-field-action-row">
            ${actions.map((item) => `<button class="amendment-field-action ${review.disposition === item ? "active" : ""}" data-amendment-disposition="${escapeHtml(item)}" data-field-review-key="${escapeHtml(key)}">${item === "Accepted" ? "Accept" : item === "Adjusted" ? "Adjust" : item === "Excluded" ? "Exclude" : "Needs Support"}</button>`).join("")}
            <button class="amendment-field-action comment ${commentOpen ? "active" : ""}" data-comparison-comment-toggle="${escapeHtml(key)}">Comment${review.note ? " Added" : ""}</button>
          </div>
      <small class="review-status-line">${review.sourceVerified ? "Support reviewed" : "Accepting confirms the mapped loan evidence."}</small>
          ${commentOpen ? `<div class="comparison-comment-drawer">
            <label><span>Reviewer Comment</span><textarea class="comparison-note" data-comparison-note="${escapeHtml(key)}" placeholder="Required for Needs Support, Adjust, or Exclude">${escapeHtml(review.note || "")}</textarea></label>
            <div class="drawer-actions">
              <button class="ghost small" data-comparison-comment-close="${escapeHtml(key)}">Close</button>
              <button class="primary small" data-action="saveAmendmentFieldReview" data-field-review-key="${escapeHtml(key)}">${icon("review")}Save</button>
            </div>
          </div>` : ""}
        </div>
      </div>
    </article>`;
  }).join("")}</div>${compact && (comparison.term_changes || []).length > rows.length ? `<div class="empty-inline">${comparison.term_changes.length - rows.length} more changed term(s) in the full comparison.</div>` : ""}`;
}

function comparisonNoteKey(row, comparison) {
  return String(row.field_key || row.field || "term");
}

function comparisonFieldReview(row, comparison) {
  const key = comparisonNoteKey(row, comparison);
  const saved = comparison.field_reviews?.[key] || {};
  const draft = state.comparisonReviewDrafts[key] || {};
  return {
    disposition: draft.disposition || saved.disposition || "Unreviewed",
    note: draft.note ?? saved.note ?? "",
    sourceVerified: draft.sourceVerified ?? Boolean(saved.source_verified),
  };
}

function dispositionTone(disposition) {
  if (disposition === "Accepted") return "green";
  if (disposition === "Adjusted") return "blue";
  return disposition ? "amber" : "blue";
}

function sourceMarkup(row) {
  if (!row.source_page && !row.source_clause) return `<span class="muted-cell">No source captured</span>`;
  return `<div class="source-cell">${row.source_page ? `<strong>Page ${escapeHtml(String(row.source_page))}</strong>` : ""}${row.confidence ? badge(escapeHtml(row.confidence), String(row.confidence).toLowerCase() === "high" ? "green" : "amber") : ""}${row.source_clause ? `<small>${escapeHtml(row.source_clause)}</small>` : ""}</div>`;
}

function sourceLabel(row) {
  const page = row.source_page ? `Page ${row.source_page}` : "Page not identified";
  return `${page}${row.source_clause ? ` | ${row.source_clause}` : ""}`;
}

function formatComparisonValue(value) {
  if (Array.isArray(value)) return value.join("; ");
  if (value && typeof value === "object") return JSON.stringify(value);
  return String(value || "Blank");
}

function versionHistoryMarkup() {
  const versions = (state.lease.versions || []).length ? state.lease.versions : [
    { version_no: 1, version_type: "Original Loan Agreement", status: "Approved & Locked", document_name: state.upload.fileName || "Executed Loan Agreement.pdf", created_at: "Apr 24, 2025 10:12 AM" },
  ];
  const rows = versions
    .slice()
    .sort((a, b) => Number(a.version_no || 0) - Number(b.version_no || 0))
    .map((version) => [
      `Version ${versionLabel(version.version_no)}`,
      version.version_type || "Loan Version",
      version.status || (Number(version.version_no) === Number(state.lease.version) ? state.lease.status : "Draft"),
      version.document_name || "Document not named",
      version.created_at || "",
      versionDecision(version),
    ]);
  return `<div class="panel-head nested-head"><div><h2>Version History</h2><p>Original loan and modification versions with control status.</p></div><button class="primary small" data-view="change">${icon("plus")}Upload Modification</button></div>${table(["Version", "Type", "Status", "Document", "Created", "Decision"], rows)}`;
}

function versionDecision(version) {
  const recommendation = safeJson(version.recommendation_json, {});
  if (state.amendment.userAction && Number(version.version_no) === Number(state.lease.version)) return state.amendment.userAction;
  const fieldReviews = Object.values(recommendation.field_reviews || {});
  const fieldSummary = fieldReviews.length ? ` | ${fieldReviews.length} field review${fieldReviews.length === 1 ? "" : "s"}` : "";
  if (recommendation.reviewer_action) {
    return `${recommendation.override_reason ? `${recommendation.reviewer_action}: ${recommendation.override_reason}` : recommendation.reviewer_action}${fieldSummary}`;
  }
  return `${recommendation.recommended_treatment || recommendation.rationale || ""}${fieldSummary}`;
}

function scheduleTableContent(schedule, filterable = false) {
  const isAssetLine = state.lease.loanTerms?.product_domain === "assetline";
  const isLoan = state.lease.loanTerms?.product_domain === "loanline";
  const filteredSchedule = filterable && state.monthFilter
    ? schedule.filter((row) => row.month.toLowerCase().includes(state.monthFilter.toLowerCase()))
    : schedule;
  const total = schedule.reduce((sum, row) => sum + row.cash, 0);
  const gaap = schedule[0]?.gaap || 0;
  const deferred = schedule.at(-1)?.deferred || 0;
  if (isAssetLine) {
    const grossCost = Number(state.lease.loanTerms?.gross_cost || state.lease.rsf || 0);
    const accumulated = Number(state.lease.loanTerms?.accumulated_depreciation || schedule.at(-1)?.interest || 0);
    const nbv = Number(state.lease.loanTerms?.net_book_value || schedule.at(-1)?.endingBalance || grossCost);
    return `<div class="schedule-summary embedded-summary">
      <div><span>Gross Cost</span><strong>${money(grossCost)}</strong></div>
      <div><span>Monthly Depreciation</span><strong>${money(schedule[0]?.cash || 0)}</strong></div>
      <div><span>Accumulated Depreciation</span><strong>${money(accumulated)}</strong></div>
      <div><span>Net Book Value</span><strong>${money(nbv)}</strong></div>
    </div>
    <div class="schedule-table-wrap">${scheduleGrid(filteredSchedule)}</div>
    ${assetLineContextSchedulePanels()}`;
  }
  if (isLoan) {
    const principal = schedule.reduce((sum, row) => sum + (Number(row.principal) || 0), 0);
    const interest = schedule.reduce((sum, row) => sum + (Number(row.interest) || 0), 0);
    const ending = schedule.at(-1)?.endingBalance || 0;
    return `<div class="schedule-summary embedded-summary">
      <div><span>Total Debt Service</span><strong>${money(total)}</strong></div>
      <div><span>Principal</span><strong>${money(principal)}</strong></div>
      <div><span>Interest</span><strong>${money(interest)}</strong></div>
      <div><span>Ending Debt Balance</span><strong>${money(ending)}</strong></div>
    </div>
    <div class="schedule-table-wrap">${scheduleGrid(filteredSchedule)}</div>
    ${loanContextSchedulePanels()}`;
  }
  return `<div class="schedule-summary embedded-summary">
    <div><span>Total Lease Revenue</span><strong>${money(total)}</strong></div>
    <div><span>Monthly Average (GAAP Rent)</span><strong>${money(gaap)}</strong></div>
    <div><span>Total Cash Rent</span><strong>${money(total)}</strong></div>
    <div><span>Deferred Rent Balance</span><strong>${money(deferred)}</strong></div>
  </div>
  <div class="schedule-table-wrap">${scheduleGrid(filteredSchedule)}</div>`;
}

function scheduleGrid(rows) {
  const isAssetLine = state.lease.loanTerms?.product_domain === "assetline";
  const isLoan = state.lease.loanTerms?.product_domain === "loanline";
  if (isAssetLine) {
    return `<div class="schedule-grid loan-schedule-grid" role="table" aria-label="Depreciation schedule">
      <div class="schedule-grid-row schedule-grid-head" role="row">
        <span role="columnheader">Period</span>
        <span role="columnheader">Depreciation</span>
        <span role="columnheader">Accumulated</span>
        <span role="columnheader">NBV</span>
        <span role="columnheader">Remaining Life</span>
      </div>
      ${rows.map((row) => `<div class="schedule-grid-row" role="row">
        <span class="key-cell" role="cell">${escapeHtml(row.month || "")}</span>
        <span role="cell">${money(row.cash)}</span>
        <span role="cell">${money(row.interest)}</span>
        <span role="cell">${money(row.endingBalance)}</span>
        <span role="cell">${escapeHtml(String(row.remainingLifeMonths ?? row.currentPortion ?? ""))} months</span>
      </div>`).join("")}
    </div>`;
  }
  if (isLoan) {
    return `<div class="schedule-grid loan-schedule-grid" role="table" aria-label="Debt amortization schedule">
      <div class="schedule-grid-row schedule-grid-head" role="row">
        <span role="columnheader">Month</span>
        <span role="columnheader">Payment</span>
        <span role="columnheader">Principal</span>
        <span role="columnheader">Interest</span>
        <span role="columnheader">Ending Balance</span>
      </div>
      ${rows.map((row) => `<div class="schedule-grid-row" role="row">
        <span class="key-cell" role="cell">${row.month}</span>
        <span role="cell">${money(row.cash)}</span>
        <span role="cell">${money(row.principal)}</span>
        <span role="cell">${money(row.interest)}</span>
        <span role="cell">${money(row.endingBalance)}</span>
      </div>`).join("")}
    </div>`;
  }
  return `<div class="schedule-grid" role="table" aria-label="Straight-line rent schedule">
    <div class="schedule-grid-row schedule-grid-head" role="row">
      <span role="columnheader">Month</span>
      <span role="columnheader">Cash Rent</span>
      <span role="columnheader">GAAP Rent (Straight-Line)</span>
      <span role="columnheader">Deferred Rent Balance</span>
    </div>
    ${rows.map((row) => `<div class="schedule-grid-row" role="row">
      <span class="key-cell" role="cell">${row.month}</span>
      <span role="cell">${money(row.cash)}</span>
      <span role="cell">${money(row.gaap)}</span>
      <span role="cell">${money(row.deferred)}</span>
    </div>`).join("")}
  </div>`;
}

function assetLineContextSchedulePanels() {
  const packagePayload = state.lease.assetPackage || {};
  const terms = state.lease.loanTerms || {};
  const register = packagePayload.asset_register || [];
  const asset = register[0] || {};
  const workflows = packagePayload.workflows || [];
  const workflowByType = Object.fromEntries(workflows.map((row) => [row.workflow_type, row.payload || row]));
  const capitalization = workflowByType.capitalization_review || packagePayload.capitalization_review || {};
  const usefulLife = workflowByType.useful_life_governance || packagePayload.useful_life_governance || {};
  const depreciation = workflowByType.depreciation_governance || packagePayload.depreciation_governance || {};
  const disposal = workflowByType.disposal_cip || packagePayload.disposal_cip_review || {};
  const lifecycle = workflowByType.asset_accounting_lifecycle || packagePayload.asset_accounting_lifecycle || {};
  const rollforward = workflowByType.depreciation_rollforward || lifecycle.depreciation_rollforward || {};
  const closePackage = workflowByType.monthly_close_depreciation || workflowByType.month_end_depreciation_close || lifecycle.monthly_close || {};
  const jeReview = workflowByType.journal_entry_review || lifecycle.journal_entry_review || {};
  const erpIntegration = workflowByType.erp_integration_mapping || lifecycle.erp_integration || {};
  const disposalAccounting = lifecycle.disposal_accounting || [];
  const cipTransfers = lifecycle.cip_transfers || [];
  const provenance = workflowByType.asset_audit_provenance || packagePayload.audit_provenance || {};
  const extraction = packagePayload.extraction || {};
  const fields = extraction.fields || {};
  const evidenceRows = Object.entries(fields).slice(0, 8).map(([key, field]) => [
    escapeHtml(fieldLabelFromKey(key)),
    escapeHtml(String(field?.value || "Needs Review")),
    escapeHtml(field?.source_page ? `Page ${field.source_page}` : "Needs Review"),
    badge(field?.confidence || "Needs Review", /high|medium/i.test(field?.confidence || "") ? "green" : "amber"),
  ]);
  const schedule = scheduleFor(state.lease);
  const registerRows = register.slice(0, 4).map((row) => [
    escapeHtml(row.asset_id || terms.asset_id || ""),
    escapeHtml(row.asset_description || state.lease.tenant || ""),
    escapeHtml(row.category || terms.asset_category || "Needs Review"),
    money(row.gross_cost || terms.gross_cost || 0),
    badge(row.status || state.lease.status || "Needs Review", /active|approved|ready/i.test(`${row.status || state.lease.status || ""}`) ? "green" : "amber"),
  ]);
  const jeRows = (packagePayload.journal_entry_support || []).slice(0, 4).map((row) => [
    escapeHtml(row.period || ""),
    escapeHtml(row.debit_account || "Depreciation Expense"),
    escapeHtml(row.credit_account || "Accumulated Depreciation"),
    money(row.amount || 0),
  ]);
  const depreciationRows = schedule.slice(0, 6).map((row) => [
    escapeHtml(row.month || ""),
    money(row.cash || 0),
    money(row.interest || 0),
    money(row.endingBalance || 0),
  ]);
  const capitalizationWarnings = capitalization.warnings || [];
  const usefulLifeReviews = usefulLife.reviews || (usefulLife.asset_id ? [usefulLife] : []);
  const depreciationReviews = depreciation.reviews || (depreciation.asset_id ? [depreciation] : []);
  const provenanceMissing = provenance.missing_evidence_fields || [];
  return `<section class="loan-context-grid assetline-context-grid">
    <article class="panel">
      <div class="panel-head"><div><h2>Capitalization Review</h2><p>Cost basis, threshold treatment, directly attributable costs, and reviewer conclusion.</p></div>${badge(capitalization.review_status || "Needs Review", /ready|approved/i.test(capitalization.review_status || "") ? "green" : "amber")}</div>
      <div class="comparison-stat-row">
        ${comparisonStat("Cost Basis", money(capitalization.cost_basis || terms.gross_cost || 0))}
        ${comparisonStat("Invoice Total", money(capitalization.invoice_total || 0))}
        ${comparisonStat("Decision", capitalization.recommendation || terms.capitalization_treatment || "Needs Review")}
      </div>
      ${capitalizationWarnings.length ? `<div class="activity-list">${capitalizationWarnings.map((warning) => `<div class="change-row"><span>${icon("warning")}</span><div><strong>Review Required</strong><p>${escapeHtml(warning)}</p></div></div>`).join("")}</div>` : `<div class="empty-inline">Capitalization support is ready for reviewer conclusion.</div>`}
      <div class="action-row"><button class="ghost small" data-action="loadAssetLineWorkflow" data-asset-workflow="capitalization-review">${icon("review")}Refresh Review</button></div>
    </article>
    <article class="panel">
      <div class="panel-head"><div><h2>Useful-Life Governance</h2><p>Category policy, useful life, method, convention, and GL mapping.</p></div>${badge(usefulLife.review_status || "Needs Review", /ready|approved/i.test(usefulLife.review_status || "") ? "green" : "amber")}</div>
      ${usefulLifeReviews.length ? table(["Asset", "Category", "Life", "Method"], usefulLifeReviews.map((review) => [
        escapeHtml(review.asset_id || asset.asset_id || ""),
        escapeHtml(review.asset_category || terms.asset_category || "Needs Review"),
        escapeHtml(`${review.recommended_useful_life_years || terms.useful_life_years || "Needs Review"} years`),
        escapeHtml(review.recommended_method || terms.depreciation_method || "straight-line"),
      ])) : `<div class="empty-inline">Run useful-life governance to capture the policy snapshot.</div>`}
      <div class="action-row"><button class="ghost small" data-action="loadAssetLineWorkflow" data-asset-workflow="useful-life-governance">${icon("settings")}Refresh Policy</button></div>
    </article>
    <article class="panel">
      <div class="panel-head"><div><h2>Depreciation Governance</h2><p>Monthly depreciation, accumulated depreciation, NBV, and schedule controls.</p></div>${badge(depreciation.review_status || (schedule.length ? "Ready for Review" : "Needs Review"), schedule.length ? "green" : "amber")}</div>
      ${depreciationRows.length ? table(["Period", "Depreciation", "Accumulated", "NBV"], depreciationRows) : `<div class="empty-inline">No depreciation rows are available for this asset package yet.</div>`}
      ${depreciationReviews.flatMap((review) => review.warnings || []).length ? `<div class="empty-inline">${escapeHtml(depreciationReviews.flatMap((review) => review.warnings || []).join(" "))}</div>` : ""}
      <div class="action-row"><button class="ghost small" data-action="loadAssetLineWorkflow" data-asset-workflow="depreciation-governance">${icon("calculator")}Refresh Depreciation</button></div>
    </article>
    <article class="panel">
      <div class="panel-head"><div><h2>Asset Register & JE Support</h2><p>Approved assets flow into the register and monthly depreciation support.</p></div>${badge(register.length ? `${register.length} asset${register.length === 1 ? "" : "s"}` : "Needs Review", register.length ? "green" : "amber")}</div>
      ${registerRows.length ? table(["Asset ID", "Description", "Category", "Gross Cost", "Status"], registerRows) : `<div class="empty-inline">No register rows have been persisted yet.</div>`}
      ${jeRows.length ? `<div class="nested-table-wrap">${table(["Period", "Debit", "Credit", "Amount"], jeRows)}</div>` : `<div class="empty-inline">JE support appears once depreciation rows are available.</div>`}
    </article>
    <article class="panel">
      <div class="panel-head"><div><h2>Disposal / CIP Review</h2><p>Lifecycle status, placed-in-service review, disposals, retirements, and held-for-sale support.</p></div>${badge(disposal.review_status || "Needs Review", /ready|approved/i.test(disposal.review_status || "") ? "green" : "amber")}</div>
      <div class="comparison-stat-row">
        ${comparisonStat("Current Status", disposal.current_status || asset.status || "needs review")}
        ${comparisonStat("Recommended", disposal.recommended_status || "Needs Review")}
        ${comparisonStat("Approval", disposal.approval_required === false ? "Not required" : "Required")}
      </div>
      ${(disposal.warnings || []).length ? `<div class="empty-inline">${escapeHtml(disposal.warnings.join(" "))}</div>` : `<div class="empty-inline">Lifecycle event is ready for approval review.</div>`}
      <div class="action-row"><button class="ghost small" data-action="loadAssetLineWorkflow" data-asset-workflow="disposal-cip">${icon("change")}Refresh Lifecycle</button></div>
    </article>
    <article class="panel">
      <div class="panel-head"><div><h2>Accounting Lifecycle</h2><p>Depreciation rollforward, monthly close, CIP transfer, disposal, retirement, impairment, and support package readiness.</p></div>${badge(lifecycle.review_status || "Needs Review", /ready|approved/i.test(lifecycle.review_status || "") ? "green" : "amber")}</div>
      <div class="comparison-stat-row">
        ${comparisonStat("Rollforward NBV", money(rollforward.net_book_value || terms.net_book_value || 0))}
        ${comparisonStat("Current Year Depreciation", money(rollforward.current_year_depreciation || 0))}
        ${comparisonStat("CIP Balance", money(rollforward.cip_balance || 0))}
      </div>
      <div class="accounting-workflow-tabs">
        ${collapsibleSectionMarkup("Depreciation Rollforward", "Beginning cost, additions, disposals, transfers, depreciation expense, ending cost, accumulated depreciation, and NBV.", rollforwardSummaryMarkup(rollforward, {
          grossCost: Number(terms.gross_cost || asset.gross_cost || 0),
          accumulatedDepreciation: Number(terms.accumulated_depreciation || 0),
          netBookValue: Number(terms.net_book_value || asset.net_book_value || 0),
          monthlyDepreciation: Number(schedule[0]?.cash || 0),
        }), { className: "asset-detail-disclosure", open: true })}
        ${collapsibleSectionMarkup("Month-End Close", "Close controls for depreciation, JE review, rollforward review, exceptions, and exports.", monthEndCloseMarkup(closePackage), { className: "asset-detail-disclosure" })}
        ${collapsibleSectionMarkup("JE Review", "Debit/credit lines, balanced status, GL mapping, and approval readiness.", journalEntryReviewMarkup(jeReview, packagePayload.journal_entry_support || []), { className: "asset-detail-disclosure" })}
        ${collapsibleSectionMarkup("Disposal Accounting", "Cost relieved, accumulated depreciation relieved, proceeds, gain/loss, and JE support.", disposalAccountingMarkup(disposalAccounting, { assetId: asset.asset_id, status: asset.status, grossCost: Number(asset.gross_cost || terms.gross_cost || 0), accumulatedDepreciation: Number(terms.accumulated_depreciation || 0), netBookValue: Number(asset.net_book_value || terms.net_book_value || 0) }), { className: "asset-detail-disclosure" })}
        ${collapsibleSectionMarkup("CIP Transfer", "CIP balance, placed-in-service date, transfer amount, depreciation start, and approval requirement.", cipTransferMarkup(cipTransfers, { assetId: asset.asset_id, status: asset.status, grossCost: Number(asset.gross_cost || terms.gross_cost || 0), inServiceDate: asset.in_service_date, assetCategory: asset.category }), { className: "asset-detail-disclosure" })}
        ${collapsibleSectionMarkup("ERP Export Prep", "Export readiness, missing GL mappings, property/entity mapping, and vendor/invoice support.", erpPrepMarkup(erpIntegration), { className: "asset-detail-disclosure" })}
      </div>
      <div class="action-row">
        <button class="ghost small" data-action="loadAssetLineWorkflow" data-asset-workflow="depreciation-rollforward">${icon("calculator")}Refresh Rollforward</button>
        <button class="ghost small" data-action="loadAssetLineWorkflow" data-asset-workflow="month-end-close">${icon("checklist")}Refresh Close</button>
        <button class="ghost small" data-action="loadAssetLineWorkflow" data-asset-workflow="je-review">${icon("journal")}Refresh JE</button>
        <button class="ghost small" data-action="loadAssetLineWorkflow" data-asset-workflow="erp-integration">${icon("export")}Refresh ERP</button>
        <button class="primary small" data-action="downloadSchedule">${icon("export")}Export Package</button>
      </div>
    </article>
    <article class="panel">
      <div class="panel-head"><div><h2>Audit / Provenance</h2><p>Field evidence, reviewer overrides, policy snapshot, approvals, and export history.</p></div>${badge(provenance.review_status || "Needs Review", /audit ready/i.test(provenance.review_status || "") ? "green" : "amber")}</div>
      ${evidenceRows.length ? table(["Field", "Value", "Source", "Confidence"], evidenceRows) : `<div class="empty-inline">No field-level provenance is attached yet.</div>`}
      ${provenanceMissing.length ? `<div class="empty-inline">Missing evidence: ${escapeHtml(provenanceMissing.slice(0, 6).map(fieldLabelFromKey).join(", "))}</div>` : ""}
      <div class="action-row"><button class="ghost small" data-action="loadAssetLineWorkflow" data-asset-workflow="audit-provenance">${icon("shield")}Refresh Provenance</button></div>
    </article>
  </section>`;
}

function loanContextSchedulePanels() {
  const dfcRows = state.lease.dfcSchedule || [];
  const covenantRows = state.lease.covenantRows || [];
  const covenantEvaluation = state.lease.covenantEvaluation || {};
  const covenantHistory = state.lease.covenantPeriodHistory || [];
  const covenantExceptions = covenantEvaluation.exceptions || [];
  const operational = state.lease.operationalPersistence || {};
  const overrides = operational.reviewer_overrides || [];
  const cashFlows = operational.asc470_cash_flows || [];
  const cashFlowDraft = asc470CashFlowDraftRows(cashFlows);
  const persistedPeriods = operational.covenant_periods || [];
  const tbBatches = operational.tb_import_batches || [];
  const packageWorkflows = operational.package_workflows || [];
  const asc470Summary = asc470TenPercentSummary(cashFlows, scheduleFor(state.lease));
  const overrideDraft = {
    field_label: "Discount Rate",
    original_value: `${state.lease.loanTerms?.interest_rate || ""}%`,
    override_value: "",
    explanation: "",
    ...(state.reviewerOverrideDraft || {}),
  };
  const covenantPeriodDraft = state.covenantPeriodDraft || state.lease.loanTerms?.covenant_inputs?.period || "Q1 2026";
  const packageDraft = {
    package_type: "Debt Memo",
    status: "In Review",
    lender_template: "Standard lender compliance package",
    ...(state.packageWorkflowDraft || {}),
  };
  const dfcPreview = dfcRows.slice(0, 6).map((row) => [
    escapeHtml(row.month || ""),
    money(row.amortization || 0),
    money(row.accumulated_amortization || 0),
    money(row.ending_nbv || 0),
    escapeHtml(row.je_support || ""),
  ]);
  const covenantPreview = covenantRows.map((row) => [
    escapeHtml(row.Covenant || row.type || ""),
    escapeHtml(row.Threshold || row.threshold || ""),
    escapeHtml(row.Actual || row.actual || ""),
    badge(row.Status || row.status || "Needs Support", /pass/i.test(row.Status || row.status || "") ? "green" : /fail/i.test(row.Status || row.status || "") ? "orange" : "amber"),
    escapeHtml(row.Frequency || row.frequency || ""),
  ]);
  const historyPreview = covenantHistory.slice(-4).map((row) => [
    escapeHtml(row.Period || row.period || ""),
    badge(row["Overall Status"] || row.overall_status || "Monitor", /pass/i.test(row["Overall Status"] || row.overall_status || "") ? "green" : /fail/i.test(row["Overall Status"] || row.overall_status || "") ? "orange" : "amber"),
    String(row.Passed ?? row.passed ?? 0),
    String(row.Failed ?? row.failed ?? 0),
    String(row.Exceptions ?? row.exceptions ?? 0),
  ]);
  const overridePreview = overrides.slice(0, 4).map((row) => [
    escapeHtml(row.workflow || ""),
    escapeHtml(row.field_label || row.field_key || ""),
    escapeHtml(row.override_value || ""),
    badge(row.status || "Open", /approved/i.test(row.status || "") ? "green" : "amber"),
  ]);
  const cashFlowPreview = cashFlowDraft.map((row, index) => `<div class="cash-flow-edit-row">
    <input data-asc470-cash-flow="${index}" data-asc470-field="period" value="${escapeAttr(row.period || index + 1)}" inputmode="numeric" aria-label="Cash flow period ${index + 1}" />
    <input data-asc470-cash-flow="${index}" data-asc470-field="date" value="${escapeAttr(row.date || "")}" placeholder="MM/DD/YYYY" aria-label="Cash flow date ${index + 1}" />
    <input data-asc470-cash-flow="${index}" data-asc470-field="amount" value="${escapeAttr(row.amount || "")}" inputmode="decimal" aria-label="Cash flow amount ${index + 1}" />
    <input data-asc470-cash-flow="${index}" data-asc470-field="reviewer_note" value="${escapeAttr(row.reviewer_note || "")}" placeholder="Assumption / source note" aria-label="Cash flow note ${index + 1}" />
  </div>`).join("");
  const periodPreview = persistedPeriods.slice(0, 4).map((row) => [
    escapeHtml(row.period_label || row.period || ""),
    badge(row.status || row.overall_status || "Open", /pass|locked/i.test(`${row.status || ""} ${row.locked ? "locked" : ""}`) ? "green" : "amber"),
    row.locked ? "Locked" : "Open",
    escapeHtml(row.locked_by || row.updated_at || row.created_at || ""),
  ]);
  const packagePreview = packageWorkflows.slice(0, 4).map((row) => {
    const payload = row.payload || {};
    return [
      escapeHtml(row.package_type || "Debt package"),
      badge(row.status || "Draft", /approved|ready|locked/i.test(row.status || "") ? "green" : "amber"),
      escapeHtml(`v${payload.version || 1}`),
      escapeHtml(payload.lender_template || "Standard lender compliance package"),
      row.locked ? `Immutable | ${escapeHtml(row.locked_by || "Approver")}` : "Open",
    ];
  });
  const tbPreview = tbBatches.slice(0, 3).map((row) => [
    escapeHtml(row.period_label || row.period || ""),
    escapeHtml(row.import_type || row.source || "Manual import"),
    badge(row.status || "Imported", /validated|imported/i.test(row.status || "") ? "green" : "amber"),
  ]);
  const persistencePreview = [
    ["Covenant periods", persistedPeriods.length, persistedPeriods.some((row) => row.locked) ? "Locked support exists" : "Open"],
    ["ASC 470 cash flows", cashFlows.length, cashFlows.length ? "Persisted" : "Needs amended support"],
    ["TB batches", tbBatches.length, tbBatches.length ? "Import retained" : "Manual inputs"],
    ["Package workflows", packageWorkflows.length, packageWorkflows.length ? "Tracked" : "Draft on export"],
  ].map((row) => [escapeHtml(row[0]), String(row[1]), escapeHtml(row[2])]);
  return `<section class="loan-context-grid">
    <article class="panel">
      <div class="panel-head"><div><h2>Deferred Financing Cost Amortization</h2><p>Monthly amortization and journal-entry support.</p></div>${badge(`${dfcRows.length} rows`, dfcRows.length ? "green" : "amber")}</div>
      ${dfcRows.length ? table(["Month", "Amortization", "Accumulated", "Ending NBV", "JE Support"], dfcPreview) : `<div class="empty-inline">No deferred financing cost input captured.</div>`}
    </article>
    <article class="panel">
      <div class="panel-head"><div><h2>Covenant Tracking</h2><p>Debt compliance items stay contextual until opened.</p></div>${badge(covenantEvaluation.overall_status || `${covenantRows.length} covenants`, /pass/i.test(covenantEvaluation.overall_status || "") ? "green" : covenantRows.length ? "amber" : "amber")}</div>
      ${covenantEvaluation.summary ? `<div class="compact-readiness-row">
        ${badge(`${covenantEvaluation.summary.passed || 0} pass`, "green")}
        ${badge(`${covenantEvaluation.summary.failed || 0} fail`, covenantEvaluation.summary.failed ? "orange" : "green")}
        ${badge(`${covenantEvaluation.summary.exceptions || 0} exceptions`, covenantEvaluation.summary.exceptions ? "amber" : "green")}
      </div>` : ""}
      ${covenantRows.length ? table(["Covenant", "Threshold", "Actual", "Status", "Frequency"], covenantPreview) : `<div class="empty-inline">No covenants captured yet.</div>`}
      ${covenantExceptions.length ? `<div class="empty-inline">Open covenant exceptions: ${escapeHtml(covenantExceptions.map((item) => item.Covenant || item.covenant || item.Issue || item.issue).slice(0, 3).join(", "))}</div>` : ""}
      ${historyPreview.length ? `<div class="nested-table-wrap">${table(["Period", "Status", "Pass", "Fail", "Exceptions"], historyPreview)}</div>` : ""}
    </article>
    <article class="panel">
      <div class="panel-head"><div><h2>Provenance & Overrides</h2><p>Durable review support for debt-accounting conclusions.</p></div>${badge(overrides.length ? `${overrides.length} overrides` : "No overrides", overrides.length ? "amber" : "green")}</div>
      ${table(["Object", "Persisted", "Status"], persistencePreview)}
      ${overridePreview.length ? `<div class="nested-table-wrap">${table(["Workflow", "Field", "Override", "Status"], overridePreview)}</div>` : `<div class="empty-inline">No reviewer overrides recorded for this loan.</div>`}
      <div class="compact-form-grid">
        <label class="field"><span>Override Field</span><input data-reviewer-override-field="field_label" value="${escapeAttr(overrideDraft.field_label)}" /></label>
        <label class="field"><span>Original Value</span><input data-reviewer-override-field="original_value" value="${escapeAttr(overrideDraft.original_value)}" /></label>
        <label class="field"><span>Override Value</span><input data-reviewer-override-field="override_value" value="${escapeAttr(overrideDraft.override_value)}" placeholder="Reviewer conclusion" /></label>
        <label class="field wide"><span>Explanation / Evidence Link</span><textarea data-reviewer-override-field="explanation" rows="2" placeholder="Why the reviewer changed the system value">${escapeHtml(overrideDraft.explanation)}</textarea></label>
      </div>
      <div class="action-row"><button class="primary small" data-action="saveReviewerOverride">${icon("check")}Save Override</button></div>
    </article>
    <article class="panel">
      <div class="panel-head"><div><h2>ASC 470 Cash-Flow Review</h2><p>Edit amended cash-flow inputs with reviewer assumptions before generating memo support.</p></div>${badge(cashFlows.length ? "Persisted" : "Draft inputs", cashFlows.length ? "green" : "amber")}</div>
      <div class="explainability-card">
        <strong>${escapeHtml(asc470Summary.status)}</strong>
        <span>${escapeHtml(asc470Summary.detail)}</span>
        <small>${escapeHtml(asc470Summary.method)}</small>
      </div>
      <div class="cash-flow-edit-grid">
        <div class="cash-flow-edit-head"><span>Period</span><span>Date</span><span>Cash Flow</span><span>Assumption / Evidence Note</span></div>
        ${cashFlowPreview}
      </div>
      <div class="action-row">
        <button class="ghost small" data-action="addAsc470CashFlowRow">${icon("plus")}Add Row</button>
        <button class="primary small" data-action="saveAsc470CashFlows">${icon("check")}Save Cash Flows</button>
        <button class="ghost small" data-action="downloadDebtMemo">${icon("export")}Debt Memo PDF</button>
      </div>
    </article>
    <article class="panel">
      <div class="panel-head"><div><h2>Covenant Period & Package Governance</h2><p>Period locks, TB batches, certificates, and lender packages stay tied to the loan record.</p></div>${badge(persistedPeriods.some((row) => row.locked) ? "Lock recorded" : "Open period", persistedPeriods.some((row) => row.locked) ? "green" : "amber")}</div>
      ${periodPreview.length ? table(["Period", "Status", "Governance", "Locked / Updated"], periodPreview) : `<div class="empty-inline">No persisted covenant periods yet.</div>`}
      ${tbPreview.length ? `<div class="nested-table-wrap">${table(["TB Period", "Import", "Status"], tbPreview)}</div>` : `<div class="empty-inline">No TB import batch has been persisted for this loan.</div>`}
      ${packagePreview.length ? `<div class="nested-table-wrap">${table(["Package", "Status", "Version", "Template", "Governance"], packagePreview)}</div>` : `<div class="empty-inline">No debt package workflow has been started.</div>`}
      <div class="empty-inline">Approved package locks create immutable support artifacts with lifecycle metadata and audit history.</div>
      <div class="compact-form-grid">
        <label class="field"><span>Covenant Period</span><input data-covenant-period-draft value="${escapeAttr(covenantPeriodDraft)}" /></label>
        <label class="field"><span>TB Import Source</span><input data-tb-import-source value="${escapeAttr(state.tbImportSource || "manual_tb_import.xlsx")}" /></label>
        <label class="field"><span>Package Type</span><select data-package-workflow-field="package_type">
          ${["Debt Memo", "Covenant Certificate", "Lender Reporting Package"].map((item) => `<option ${item === packageDraft.package_type ? "selected" : ""}>${item}</option>`).join("")}
        </select></label>
        <label class="field"><span>Lender Template</span><select data-package-workflow-field="lender_template">
          ${["Standard lender compliance package", "Agency lender covenant certificate", "Bank refinance diligence package"].map((item) => `<option ${item === packageDraft.lender_template ? "selected" : ""}>${item}</option>`).join("")}
        </select></label>
      </div>
      <div class="action-row">
        <button class="ghost small" data-action="persistCovenantPeriod">${icon("check")}Persist Period</button>
        <button class="ghost small" data-action="lockCovenantPeriod" ${persistedPeriods.find((row) => !row.locked)?.id ? "" : "disabled"}>${icon("lock")}Lock Period</button>
        <button class="ghost small" data-action="saveTbImport">${icon("upload")}Save TB Import</button>
        <button class="ghost small" data-action="savePackageWorkflow">${icon("checklist")}Save Package</button>
        <button class="ghost small" data-action="lockPackageWorkflow" ${packageWorkflows.find((row) => !row.locked)?.id ? "" : "disabled"}>${icon("lock")}Lock Package</button>
        <button class="ghost small" data-action="downloadCovenantCertificate">${icon("export")}Certificate PDF</button>
        <button class="ghost small" data-action="downloadLenderPackage">${icon("export")}Lender Package PDF</button>
      </div>
    </article>
  </section>`;
}

function asc470CashFlowDraftRows(cashFlows = []) {
  if (state.asc470CashFlowDraft?.length) return state.asc470CashFlowDraft;
  const amended = cashFlows
    .filter((row) => String(row.scenario || "").toLowerCase() === "amended")
    .slice(0, 6)
    .map((row) => ({
      period: row.period || "",
      date: row.cash_flow_date || row.date || "",
      amount: row.amount || "",
      reviewer_note: row.reviewer_note || "",
    }));
  return amended.length ? amended : [
    { period: 1, date: "", amount: "", reviewer_note: "" },
    { period: 2, date: "", amount: "", reviewer_note: "" },
    { period: 3, date: "", amount: "", reviewer_note: "" },
  ];
}

function asc470TenPercentSummary(cashFlows = [], schedule = []) {
  const amended = cashFlows.filter((row) => String(row.scenario || "").toLowerCase() === "amended");
  const discountRate = Number(state.lease.loanTerms?.interest_rate || 0) / 100 / 12;
  const presentValue = (rows, amountKey = "amount") => rows.reduce((sum, row, index) => {
    const amount = Number(row[amountKey] ?? row.cash ?? row.payment ?? 0) || 0;
    return sum + amount / Math.pow(1 + discountRate, Number(row.period || index + 1));
  }, 0);
  const originalPv = presentValue(schedule, "cash");
  const amendedPv = presentValue(amended, "amount");
  if (!amended.length || !originalPv) {
    return {
      status: "10% test awaiting amended cash flows",
      detail: "Enter amended cash-flow assumptions, then save to persist the ASC 470 comparison support.",
      method: "Method: compare present value of amended cash flows to remaining original cash flows using the loan rate as the discount-rate proxy.",
    };
  }
  const differencePercent = Math.abs(originalPv - amendedPv) / originalPv * 100;
  return {
    status: differencePercent >= 10 ? "Extinguishment indicator" : "Modification indicator",
    detail: `Present-value difference is ${differencePercent.toFixed(2)}% (${money(originalPv)} original PV vs ${money(amendedPv)} amended PV).`,
    method: "Method: ASC 470 10% test support, using reviewer-entered amended cash flows and remaining debt service as the original cash-flow baseline.",
  };
}

function scheduleCsvUrl() {
  if (state.lease.loanTerms?.product_domain === "assetline") {
    const rows = [["Period", "Depreciation", "Accumulated Depreciation", "Net Book Value", "Remaining Life Months"], ...scheduleFor(state.lease).map((row) => [row.month, row.cash, row.interest, row.endingBalance, row.remainingLifeMonths || ""])];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\n");
    return `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`;
  }
  if (state.lease.loanTerms?.product_domain === "loanline") {
    const rows = [["Month", "Payment", "Principal", "Interest", "Ending Balance"], ...scheduleFor(state.lease).map((row) => [row.month, row.cash, row.principal, row.interest, row.endingBalance])];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\n");
    return `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`;
  }
  const rows = [["Month", "Cash Rent", "GAAP Rent (Straight-Line)", "Deferred Rent Balance"], ...scheduleFor(state.lease).map((row) => [row.month, row.cash, row.gaap, row.deferred])];
  const csv = rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\n");
  return `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`;
}

function downloadFile(url, filename) {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function exportSafeName(value) {
  return String(value || "")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/gi, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80) || "Loan";
}

function leaseExportBase(label = "Package") {
  const product = state.lease.loanTerms?.product_domain === "assetline" ? "AssetLine" : "LoanLine";
  return `${product}_${exportSafeName(label)}_${exportSafeName(state.lease.tenant)}_${exportSafeName(state.lease.id)}`;
}

function downloadSchedule() {
  if (state.lease.loanTerms?.product_domain === "assetline") {
    const packageId = state.backendAssetPackageId || state.lease.loanTerms?.asset_package_id;
    if (packageId) {
      downloadFile(authenticatedDocumentUrl(`/assetline/packages/${packageId}/fixed-asset-register`), `${leaseExportBase("Fixed_Asset_Register")}.xlsx`);
    } else {
      downloadFile(scheduleCsvUrl(), `${leaseExportBase("Depreciation_Schedule")}.csv`);
    }
    return;
  }
  if (state.lease.loanTerms?.product_domain === "loanline") {
    if (state.backendLeaseId) {
      downloadFile(authenticatedDocumentUrl(`/loans/${state.backendLeaseId}/financial-statement-support`), `${leaseExportBase("FS_Support")}.xlsx`);
    } else {
      downloadFile(scheduleCsvUrl(), `${leaseExportBase("Debt_Amortization")}.csv`);
    }
    return;
  }
  if (state.backendLeaseId) {
    downloadFile(authenticatedDocumentUrl(`/leases/${state.backendLeaseId}/export/excel`), `${leaseExportBase("Debt_Package")}.xlsx`);
  } else {
    downloadFile(scheduleCsvUrl(), `${leaseExportBase("Debt_Amortization")}.csv`);
  }
}

async function loadAssetLineWorkflow(workflowSegment) {
  const selectedRegisterRow = selectedAssetRegisterRow();
  const packageId = state.backendAssetPackageId || state.lease.loanTerms?.asset_package_id || selectedRegisterRow?.packageId;
  if (!packageId) {
    setState({ apiStatus: "error", apiMessage: "Open a persisted asset package before refreshing workflow support." });
    return;
  }
  setState({ apiStatus: "loading", apiMessage: "Refreshing AssetLine workflow support..." });
  try {
    const payload = await apiFetch(`/assetline/packages/${packageId}/${workflowSegment}`);
    setState((current) => {
      const assetPackage = { ...(current.lease.assetPackage || {}) };
      const workflows = (assetPackage.workflows || []).filter((row) => row.workflow_type !== payload.workflow_type);
      assetPackage.workflows = [{ workflow_type: payload.workflow_type, status: payload.review_status || "Needs Review", payload }, ...workflows];
      const assetPackages = (current.assetPackages || []).map((item) => {
        if (String(item.id || "") !== String(packageId || "")) return item;
        const itemWorkflows = (item.workflows || []).filter((row) => row.workflow_type !== payload.workflow_type);
        return {
          ...item,
          workflows: [{ workflow_type: payload.workflow_type, status: payload.review_status || "Needs Review", payload }, ...itemWorkflows],
          [payload.workflow_type]: payload,
        };
      });
      return {
        ...current,
        apiStatus: "success",
        apiMessage: `${payload.title || "AssetLine workflow"} refreshed.`,
        assetPackages,
        lease: { ...current.lease, assetPackage },
      };
    });
  } catch (error) {
    setState({ apiStatus: "error", apiMessage: error.message });
  }
}

function downloadDebtMemo() {
  if (!state.backendLeaseId) {
    setState({ apiStatus: "error", apiMessage: "Open a persisted loan before exporting the debt memo." });
    return;
  }
  downloadFile(authenticatedDocumentUrl(`/loans/${state.backendLeaseId}/audit-ready-debt-memo/pdf`), `${leaseExportBase("Debt_Memo")}.pdf`);
}

function downloadCovenantCertificate() {
  if (!state.backendLeaseId) {
    setState({ apiStatus: "error", apiMessage: "Open a persisted loan before exporting the covenant certificate." });
    return;
  }
  downloadFile(authenticatedDocumentUrl(`/loans/${state.backendLeaseId}/covenant-certificate/pdf`), `${leaseExportBase("Covenant_Certificate")}.pdf`);
}

function downloadLenderPackage() {
  if (!state.backendLeaseId) {
    setState({ apiStatus: "error", apiMessage: "Open a persisted loan before exporting the lender package." });
    return;
  }
  downloadFile(authenticatedDocumentUrl(`/loans/${state.backendLeaseId}/lender-reporting-package/pdf`), `${leaseExportBase("Lender_Package")}.pdf`);
}

async function saveAsc470CashFlows() {
  if (!state.backendLeaseId) {
    setState({ apiStatus: "error", apiMessage: "Open a persisted loan before saving ASC 470 cash-flow inputs." });
    return;
  }
  const rows = asc470CashFlowDraftRows(state.lease.operationalPersistence?.asc470_cash_flows || [])
    .filter((row) => String(row.amount || "").trim())
    .map((row, index) => ({
      period: Number(row.period || index + 1),
      date: row.date || "",
      amount: numberFromText(row.amount),
      reviewer_note: row.reviewer_note || "",
      source: "Reviewer cash-flow input",
      evidence_key: row.evidence_key || "asc470_reviewer_input",
    }));
  if (!rows.length) {
    setState({ apiStatus: "error", apiMessage: "Enter at least one ASC 470 cash-flow amount before saving." });
    return;
  }
  setState({ apiStatus: "loading", apiMessage: "Saving ASC 470 cash-flow inputs..." });
  try {
    const payload = await apiFetch(`/loans/${state.backendLeaseId}/modifications/asc470/cash-flows`, {
      method: "POST",
      body: JSON.stringify({ scenario: "amended", rows, user: state.user }),
    });
    setState((current) => ({
      apiStatus: "success",
      apiMessage: "ASC 470 cash-flow inputs saved with calculation support.",
      asc470CashFlowDraft: [],
      lease: {
        ...current.lease,
        operationalPersistence: {
          ...(current.lease.operationalPersistence || {}),
          asc470_cash_flows: payload.cash_flows || [],
        },
      },
    }));
  } catch (error) {
    setState({ apiStatus: "error", apiMessage: error.message });
  }
}

async function saveReviewerOverride() {
  if (!state.backendLeaseId) {
    setState({ apiStatus: "error", apiMessage: "Open a persisted loan before saving reviewer overrides." });
    return;
  }
  const draft = state.reviewerOverrideDraft || {};
  if (!String(draft.override_value || "").trim() || !String(draft.explanation || "").trim()) {
    setState({ apiStatus: "error", apiMessage: "Reviewer override requires an override value and explanation." });
    return;
  }
  setState({ apiStatus: "loading", apiMessage: "Saving reviewer override..." });
  try {
    const payload = await apiFetch(`/loans/${state.backendLeaseId}/reviewer-overrides`, {
      method: "POST",
      body: JSON.stringify({
        workflow: "ASC 470",
        field_key: exportSafeName(draft.field_label || "override").toLowerCase(),
        field_label: draft.field_label || "Reviewer Override",
        original_value: draft.original_value || "",
        override_value: draft.override_value,
        explanation: draft.explanation,
        evidence_key: "reviewer_support",
        user: state.user,
      }),
    });
    setState((current) => ({
      apiStatus: "success",
      apiMessage: "Reviewer override saved with explanation support.",
      reviewerOverrideDraft: {},
      lease: {
        ...current.lease,
        operationalPersistence: {
          ...(current.lease.operationalPersistence || {}),
          reviewer_overrides: payload.overrides || [],
        },
      },
    }));
  } catch (error) {
    setState({ apiStatus: "error", apiMessage: error.message });
  }
}

async function persistCovenantPeriod() {
  if (!state.backendLeaseId) return setState({ apiStatus: "error", apiMessage: "Open a persisted loan before saving covenant periods." });
  const period = state.covenantPeriodDraft || state.lease.loanTerms?.covenant_inputs?.period || "Current Period";
  setState({ apiStatus: "loading", apiMessage: "Persisting covenant period..." });
  try {
    await apiFetch(`/loans/${state.backendLeaseId}/covenants/period-persistence`, {
      method: "POST",
      body: JSON.stringify({ period_label: period, user: state.user }),
    });
    const payload = await apiFetch(`/loans/${state.backendLeaseId}`);
    setState((current) => ({
      apiStatus: "success",
      apiMessage: "Covenant period persisted for approval support.",
      lease: leaseFromApi(payload, current.lease),
    }));
  } catch (error) {
    setState({ apiStatus: "error", apiMessage: error.message });
  }
}

async function lockCovenantPeriod() {
  const period = (state.lease.operationalPersistence?.covenant_periods || []).find((row) => !row.locked);
  if (!state.backendLeaseId || !period?.id) return setState({ apiStatus: "error", apiMessage: "No open covenant period is available to lock." });
  setState({ apiStatus: "loading", apiMessage: "Locking covenant period..." });
  try {
    await apiFetch(`/loans/${state.backendLeaseId}/covenants/period-lock`, {
      method: "POST",
      body: JSON.stringify({ period_id: period.id, user: state.lease.approver || "Mike Johnson" }),
    });
    const payload = await apiFetch(`/loans/${state.backendLeaseId}`);
    setState((current) => ({
      apiStatus: "success",
      apiMessage: "Covenant period approved and locked.",
      lease: leaseFromApi(payload, current.lease),
    }));
  } catch (error) {
    setState({ apiStatus: "error", apiMessage: error.message });
  }
}

async function saveTbImport() {
  if (!state.backendLeaseId) return setState({ apiStatus: "error", apiMessage: "Open a persisted loan before saving TB import batches." });
  setState({ apiStatus: "loading", apiMessage: "Saving TB import validation..." });
  try {
    await apiFetch(`/loans/${state.backendLeaseId}/tb-import-batches`, {
      method: "POST",
      body: JSON.stringify({
        period_label: state.covenantPeriodDraft || state.lease.loanTerms?.covenant_inputs?.period || "Current Period",
        source_filename: state.tbImportSource || "manual_tb_import.xlsx",
        mapping: state.lease.loanTerms?.tb_mapping || [],
        user: state.user,
      }),
    });
    const payload = await apiFetch(`/loans/${state.backendLeaseId}`);
    setState((current) => ({
      apiStatus: "success",
      apiMessage: "TB import batch validated and retained.",
      lease: leaseFromApi(payload, current.lease),
    }));
  } catch (error) {
    setState({ apiStatus: "error", apiMessage: error.message });
  }
}

async function savePackageWorkflow() {
  if (!state.backendLeaseId) return setState({ apiStatus: "error", apiMessage: "Open a persisted loan before saving package workflows." });
  const draft = { package_type: "Debt Memo", status: "In Review", lender_template: "Standard lender compliance package", ...(state.packageWorkflowDraft || {}) };
  setState({ apiStatus: "loading", apiMessage: "Saving debt package workflow..." });
  try {
    const payload = await apiFetch(`/loans/${state.backendLeaseId}/package-workflows`, {
      method: "POST",
      body: JSON.stringify({
        package_type: draft.package_type,
        status: draft.status,
        payload: { lender_template: draft.lender_template, reviewer: state.user, approver: state.lease.approver },
        user: state.user,
      }),
    });
    setState((current) => ({
      apiStatus: "success",
      apiMessage: "Debt package workflow saved.",
      lease: {
        ...current.lease,
        operationalPersistence: {
          ...(current.lease.operationalPersistence || {}),
          package_workflows: payload.package_workflows || [],
        },
      },
    }));
  } catch (error) {
    setState({ apiStatus: "error", apiMessage: error.message });
  }
}

async function lockPackageWorkflow() {
  const workflow = (state.lease.operationalPersistence?.package_workflows || []).find((row) => !row.locked);
  if (!state.backendLeaseId || !workflow?.id) return setState({ apiStatus: "error", apiMessage: "No open package workflow is available to lock." });
  setState({ apiStatus: "loading", apiMessage: "Locking debt package workflow..." });
  try {
    const payload = await apiFetch(`/loans/${state.backendLeaseId}/package-workflows/lock`, {
      method: "POST",
      body: JSON.stringify({ workflow_id: workflow.id, user: state.lease.approver || "Mike Johnson" }),
    });
    setState((current) => ({
      apiStatus: "success",
      apiMessage: "Debt package approved and locked.",
      lease: {
        ...current.lease,
        operationalPersistence: {
          ...(current.lease.operationalPersistence || {}),
          package_workflows: payload.package_workflows || [],
        },
      },
    }));
  } catch (error) {
    setState({ apiStatus: "error", apiMessage: error.message });
  }
}

function downloadFullLeasePackage() {
  const actions = [
    () => downloadSchedule(),
    () => downloadAuditCsv(),
  ];
  if (state.lease.versionComparison?.available) actions.push(() => downloadAmendmentWorkpaper());
  const sourceDoc = recordDocuments().find((doc) => /original loan|loan agreement|modification|refinance/i.test(doc.category || "") && doc.downloadable);
  if (sourceDoc?.localAction === "downloadPdf") actions.push(() => downloadPdf());
  if (sourceDoc?.download_url) actions.push(() => downloadBackendDocument(sourceDoc.download_url, sourceDoc.title));
  actions.forEach((action, index) => setTimeout(action, index * 350));
  setState({ apiStatus: "success", apiMessage: "Debt review package download started: workbook, audit log, source document, and modification workpaper when available." });
}

function downloadAmendmentWorkpaper() {
  if (state.backendLeaseId) {
    downloadFile(authenticatedDocumentUrl(`/leases/${state.backendLeaseId}/export/amendment-workpaper`), `${leaseExportBase(`Modification_Workpaper_v${versionLabel()}`)}.xlsx`);
  }
}

function downloadPdf() {
  if (state.upload.pdfUrl) downloadFile(state.upload.pdfUrl, state.upload.fileName || "loan-agreement.pdf");
}

function downloadAuditCsv() {
  const rows = [["Date / Time", "User", "Action", "Details"], ...state.audit.map((row) => Array.isArray(row) ? row : [row.timestamp, row.user, row.action, row.notes || ""])];
  const csv = rows.map((row) => row.map((cell) => `"${String(cell || "").replaceAll('"', '""')}"`).join(",")).join("\n");
  downloadFile(`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`, `${leaseExportBase("Audit_Log")}.csv`);
}

function downloadClosePackage() {
  const params = new URLSearchParams();
  const keys = {
    property: "property",
    status: "status",
    reviewer: "reviewer",
    approver: "approver",
    locked: "locked",
    expirationFrom: "expiration_from",
    expirationTo: "expiration_to",
  };
  Object.entries(keys).forEach(([stateKey, queryKey]) => {
    const value = state.reportFilters[stateKey];
    if (value) params.set(queryKey, value);
  });
  const query = params.toString();
  downloadFile(authenticatedDocumentUrl(`/reports/close-package${query ? `?${query}` : ""}`), "LoanLine_Debt_Reporting_Package.xlsx");
}

function downloadDemoScript() {
  const params = new URLSearchParams();
  if (state.sessionToken) params.set("token", state.sessionToken);
  downloadFile(`${API_BASE}/admin/demo/script-export${params.toString() ? `?${params}` : ""}`, "AssetLine_Customer_Demo_Script.xlsx");
}

function downloadDemoLeaveBehind() {
  const params = new URLSearchParams();
  if (state.sessionToken) params.set("token", state.sessionToken);
  downloadFile(`${API_BASE}/admin/demo/leave-behind${params.toString() ? `?${params}` : ""}`, "LoanLine_Customer_Demo_Leave_Behind.xlsx");
}

function downloadProductionReadiness() {
  const params = new URLSearchParams();
  if (state.sessionToken) params.set("token", state.sessionToken);
  downloadFile(`${API_BASE}/admin/production-readiness/export${params.toString() ? `?${params}` : ""}`, "LoanLine_Production_Readiness_Plan.xlsx");
}

function downloadUserGuide() {
  const params = new URLSearchParams();
  if (state.sessionToken) params.set("token", state.sessionToken);
  downloadFile(`${API_BASE}/admin/user-guide/export${params.toString() ? `?${params}` : ""}`, "LoanLine_User_Guide.xlsx");
}

function downloadPilotFindings() {
  const params = new URLSearchParams();
  if (state.sessionToken) params.set("token", state.sessionToken);
  const findings = pilotQaScenarios().map((scenario) => ({ key: scenario.key, ...(state.pilotQaFindings?.[scenario.key] || {}) }));
  params.set("findings_json", JSON.stringify(findings));
  downloadFile(`${API_BASE}/admin/pilot-qa/export?${params.toString()}`, "LoanLine_Pilot_QA_Findings.xlsx");
}

function updatePilotQaFinding(key, patch) {
  if (!key) return;
  setState((current) => {
    const findings = {
      ...defaultPilotQaFindings(),
      ...(current.pilotQaFindings || {}),
      [key]: {
        ...(current.pilotQaFindings?.[key] || defaultPilotQaFindings()[key] || {}),
        ...patch,
        updatedAt: nowAuditDisplay(),
      },
    };
    savePilotQaFindings(findings);
    return { ...current, pilotQaFindings: findings };
  });
}

function resetPilotQaFindings() {
  const findings = defaultPilotQaFindings();
  savePilotQaFindings(findings);
  setState({ pilotQaFindings: findings, apiStatus: "success", apiMessage: "Pilot QA findings reset." });
}

function updateOnboardingSetup(patch, persistMessage = "") {
  setState((current) => {
    const setup = { ...defaultOnboardingSetup(), ...(current.onboardingSetup || {}), ...patch };
    saveOnboardingSetup(setup);
    return {
      ...current,
      onboardingSetup: setup,
      camAllocationBasis: patch.camDefaultBasis || current.camAllocationBasis,
      camVacancyTreatment: patch.camVacancyTreatment || current.camVacancyTreatment,
      ...(persistMessage ? { apiStatus: "success", apiMessage: persistMessage } : {}),
    };
  });
}

function resetOnboardingSetup() {
  const setup = defaultOnboardingSetup();
  saveOnboardingSetup(setup);
  setState({ onboardingSetup: setup, apiStatus: "success", apiMessage: "Implementation setup reset." });
}

function focusAdminSetupTarget(target) {
  const selectors = {
    focusOnboardingCompany: "[data-onboarding-field='companyName']",
    focusAdminUser: "[data-admin-section='user-form']",
    focusAdminProperty: "[data-admin-section='property-form']",
    focusApprovalRules: "[data-admin-section='approval-rules']",
    focusPilotQa: ".pilot-qa-panel",
  };
  const selector = selectors[target];
  if (!selector) return;
  requestAnimationFrame(() => {
    const element = document.querySelector(selector);
    element?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (element?.matches("input, textarea, select")) element.focus();
    element?.querySelector?.("input, textarea, select, button")?.focus?.({ preventScroll: true });
  });
}

async function downloadCamAllocation() {
  const properties = propertyList().map((property) => property.property_name).filter(Boolean);
  const selectedProperty = properties.includes(state.camProperty)
    ? state.camProperty
    : state.selectedProperty && properties.includes(state.selectedProperty)
      ? state.selectedProperty
      : properties[0] || "";
  const model = camAllocationModel(selectedProperty);
  const params = new URLSearchParams();
  if (selectedProperty) params.set("property", selectedProperty);
  params.set("year", state.camYear);
  params.set("cam_pool", String(model.camPool));
  params.set("basis", state.camAllocationBasis);
  params.set("vacancy_treatment", state.camVacancyTreatment);
  params.set("categories_json", JSON.stringify(state.camCategories.map((item) => ({
    category: item.category,
    budget: numberFromText(item.budget),
    amount: numberFromText(item.amount),
    excluded: numberFromText(item.excluded),
    note: item.note || "",
  }))));
  params.set("treatments_json", JSON.stringify(Object.entries(state.camTreatmentDrafts).map(([key, treatment]) => ({ key, ...treatment }))));
  if (state.sessionToken) params.set("token", state.sessionToken);
  const safeProperty = selectedProperty.replace(/[^a-z0-9]+/gi, "_") || "Portfolio";
  try {
    const response = await fetch(`${API_BASE}/reports/covenant-compliance?${params.toString()}`);
    if (response.ok) {
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      downloadFile(url, `LoanLine_Covenant_Compliance_${safeProperty}_${state.camYear || "current"}.xlsx`);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }
  } catch {
    // Fall back to a browser-generated CSV when the local backend has not been restarted.
  }
  downloadFile(camCsvUrl(model), `LoanLine_Covenant_Compliance_${safeProperty}_${state.camYear || "current"}.csv`);
}

function camCsvUrl(model) {
  const summaryRows = [
    ["Covenant Compliance Summary"],
    ["Property", model.propertyName],
    ["Compliance Period", state.camYear],
    ["Property Basis", model.totalRsf],
    ["Mapped Debt Basis", model.leasedRsf],
    ["Unmapped Exposure Basis", model.vacantRsf],
    ["Occupancy", `${model.occupancy.toFixed(2)}%`],
    ["Testing Basis", model.allocationBasisLabel],
    ["Exposure Treatment", model.vacancyTreatmentLabel],
    ["Gross Covenant Inputs", model.grossCamPool],
    ["Adjustments", model.excludedCamPool],
    ["Testing Base", model.camPool],
    ["Debt Service", model.allocatedCam],
    ["Support Adjustments", model.capAdjustments],
    ["Unmapped Exposure", model.vacancyCam],
    [],
    ["Covenant Inputs"],
    ["Input", "Prior Period", "Current Period", "Adjustment", "Testing Base", "Variance", "Support Note"],
    ...model.categories.map((item) => [item.category, item.budget, item.grossAmount, item.excluded, item.amount, item.grossAmount - item.budget, item.note]),
    [],
  ];
  const allocationRows = [
    ["Loan", "Lender", "Borrower", "Balance Basis", "Treatment", "Debt Share", "Stabilized Share", "Unadjusted Debt Service", "Limit", "Debt Service", "Status"],
    ...model.rows.map((row) => [row.id, row.suite || "Not captured", row.tenant, row.rsf, row.treatment.label, `${row.camShare.toFixed(4)}%`, `${row.occupiedShare.toFixed(2)}%`, row.uncappedCam, row.capAmount || "", row.camAllocation, row.status]),
    [],
    ["Lender Support Detail"],
    ["Loan", "Borrower", "Input", "Testing Base", "Share", "Debt Service"],
    ...model.invoiceRows.map((row) => [row.leaseId, row.tenant, row.category, row.amount, `${row.camShare.toFixed(4)}%`, row.allocation]),
    [],
    ["Covenant Treatment Support"],
    ["Loan", "Borrower", "Treatment", "Confidence", "Source", "Reviewer Note"],
    ...model.rows.map((row) => [row.id, row.tenant, row.treatment.label, row.treatment.confidence, row.treatment.source, row.treatment.note || ""]),
    [],
    ["Covenant Exceptions"],
    ["Exception", "Details"],
    ...model.exceptions.map((item) => [item.label, item.detail]),
  ];
  const rows = [...summaryRows, ...allocationRows];
  const csv = rows.map((row) => row.map((cell) => `"${String(cell ?? "").replaceAll('"', '""')}"`).join(",")).join("\n");
  return `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`;
}

async function downloadBackendDocument(path, title) {
  if (!path) return;
  let url = authenticatedDocumentUrl(path);
  try {
    url = await loadSignedDocumentUrl(path, "download");
  } catch (error) {
    setState({ apiStatus: "error", apiMessage: error.message || "Could not create a secure download link." });
    return;
  }
  downloadFile(url, title || "lease_document");
}

function previewBackendDocument(documentId) {
  setState({ selectedDocumentId: documentId });
}

function authenticatedDocumentUrl(path) {
  const url = path.startsWith("http") ? new URL(path) : new URL(`${API_BASE}${path}`);
  if (state.sessionToken) url.searchParams.set("token", state.sessionToken);
  return url.toString();
}

function collectCertificationChecklist() {
  return preSubmitChecklist().map((item) => ({
    ...item,
    certified: Boolean(item.ok && !item.blocking),
    comment: item.comment || "",
    certified_by: item.ok && !item.blocking ? state.user : item.certified_by || "",
  }));
}

function checklistItemComplete(item) {
  if (item.blocking) return false;
  if (!item.required) return true;
  if (!item.certified) return false;
  return Boolean(item.ok || String(item.comment || "").trim());
}

function checklistComplete(items) {
  return Boolean(items.length) && items.every(checklistItemComplete);
}

function refreshCertificationSubmitState() {
  const button = document.querySelector("#confirm-submit-button");
  if (!button) return;
  button.disabled = !canSubmitForApproval() || !checklistComplete(collectCertificationChecklist());
}

async function saveReviewChecklist() {
  const checklist = collectCertificationChecklist();
  if (!state.backendLeaseId) {
    setState({ reviewChecklist: checklist, apiStatus: "success", apiMessage: "Review checklist saved locally." });
    return;
  }
  try {
    const payload = await apiFetch(`/leases/${state.backendLeaseId}/review-checklist`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ user: state.user, items: checklist }),
    });
    setState((current) => ({
      ...current,
      lease: leaseFromApi(payload, current.lease),
      leaseCollection: upsertLeaseSummary(current.leaseCollection, leaseSummaryFromApi(payload)),
      reviewChecklist: payload.review_checklist?.items || checklist,
      apiStatus: "success",
      apiMessage: payload.review_checklist?.complete ? "Checklist complete. Lease is ready for approval." : "Checklist saved with open items.",
    }));
  } catch (error) {
    setState({ apiStatus: "error", apiMessage: error.message });
  }
}

async function saveEvidenceReview(fieldKey, status = "Accepted", comment = "") {
  const evidence = currentEvidenceList()[state.selectedEvidenceIndex] || {};
  if (!fieldKey) return;
  if (status === "Needs Support" && !String(comment || "").trim()) {
    setState({ apiStatus: "error", apiMessage: "Enter a reason before marking evidence as needing support." });
    return;
  }
  updateFieldReview(fieldKey, { status: status === "Accepted" ? "Reviewed" : "Needs Support" }, false);
  if (!state.backendLeaseId) {
    setState({ apiStatus: "success", apiMessage: status === "Accepted" ? "Loan evidence accepted locally." : "Loan evidence marked for review locally." });
    return;
  }
  try {
    const payload = await apiFetch(`/leases/${state.backendLeaseId}/evidence-review`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        user: state.user,
        evidence_key: evidence.evidence_key || `${state.selectedEvidenceIndex}:${evidence.field || fieldKey}`,
        field_key: fieldKey,
        field_label: evidence.field || reviewFieldLabels[fieldKey] || fieldKey,
        status,
        comment: comment || evidenceReviewState(evidence).comment || "",
      }),
    });
    setState((current) => ({
      ...current,
      lease: leaseFromApi(payload, current.lease),
      leaseCollection: upsertLeaseSummary(current.leaseCollection, leaseSummaryFromApi(payload)),
      audit: (payload.audit_log || current.audit).map((row) => Array.isArray(row)
        ? row
        : [row.timestamp, row.user, row.action, row.notes || row.status || ""]),
      apiStatus: "success",
      activeEvidenceSupportKey: "",
      evidenceSupportComment: "",
      apiMessage: status === "Accepted" ? "Loan evidence accepted and saved to the audit trail." : "Support item saved and added to the audit trail.",
    }));
  } catch (error) {
    setState({ apiStatus: "error", apiMessage: error.message });
  }
}

async function replaceOriginalDocument(file) {
  if (!file || !state.backendLeaseId) return;
  const body = new FormData();
  body.append("file", file);
  try {
    setState({ apiStatus: "loading", apiMessage: "Replacing source document..." });
    const payload = await apiFetch(`/leases/${state.backendLeaseId}/documents/original/replace`, {
      method: "POST",
      body,
    });
    selectedLeaseFile = file;
    selectedLeaseBytes = file.type === "application/pdf" ? new Uint8Array(await file.arrayBuffer()) : null;
    loadedPdfDocument = null;
    lastRenderedPdfKey = "";
    setState((current) => ({
      ...current,
      lease: leaseFromApi(payload, current.lease),
      selectedDocumentId: "original",
      upload: {
        ...current.upload,
        fileName: file.name,
        hasFile: true,
        pdfUrl: file.type === "application/pdf" ? URL.createObjectURL(file) : current.upload.pdfUrl,
      },
      apiStatus: "success",
      apiMessage: "Source document replaced and audit log updated.",
    }));
  } catch (error) {
    setState({ apiStatus: "error", apiMessage: error.message });
  }
}

function formatBytes(value) {
  const bytes = Number(value || 0);
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / Math.pow(1024, index)).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function evidenceIndexForLeaseField(field, fallback = state.selectedEvidenceIndex) {
  const terms = currentEvidenceList();
  const loanMatches = {
    leaseCommencement: ["origination date", "origination"],
    rentCommencement: ["first payment", "payment frequency"],
    expiration: ["maturity date", "maturity"],
    rsf: ["original principal", "current balance", "principal"],
    type: ["interest rate type", "rate type", "loan agreement"],
    tenant: ["borrower"],
    property: ["property"],
    camTerms: ["covenant", "reserve"],
    rentEscalation: ["interest rate", "benchmark", "sofr", "spread", "cap", "floor"],
    freeRent: ["interest-only", "io period", "payment frequency"],
    suite: ["lender"],
  };
  const leaseMatches = {
    leaseCommencement: "lease commencement",
    rentCommencement: "rent commencement",
    expiration: "lease expiration",
    rsf: "square feet",
    type: "lease type",
    tenant: "tenant",
    property: "property",
    camTerms: "cam",
    rentEscalation: "rent escalation",
    freeRent: "free rent",
    baseRentSchedule: "base rent",
    suite: "suite",
  };
  const needles = isLoanRecord() ? loanMatches[field] : [leaseMatches[field]];
  if (!needles?.length || !needles[0]) return fallback;
  const index = terms.findIndex((item) => {
    const haystack = `${item.field || ""} ${item.field_key || ""} ${item.label || ""} ${item.source_clause || ""}`.toLowerCase();
    return needles.some((needle) => haystack.includes(String(needle).toLowerCase()));
  });
  return index >= 0 ? index : fallback;
}

function helpPopover(key) {
  const item = helpText[key];
  if (!item) return "";
  return `<div class="popover" role="dialog">
    <button class="popover-close" data-action="closeHelp">x</button>
    <h3>${item.label}</h3>
    <p><strong>Definition:</strong> ${item.definition}</p>
    <p><strong>How to determine:</strong> ${item.decide}</p>
    <p><strong>Common mistake:</strong> ${item.mistake}</p>
  </div>`;
}

function placeholderView() {
  const labels = {
    reviews: "Reviews",
    documents: "Documents",
    admin: "Admin",
  };
  return `${topbar(labels[state.view] || "AssetLine", "We could not find that page.")}
    <article class="panel empty-state">
      <h2>${labels[state.view] || "Page"} unavailable</h2>
      <p>Use the task queue or asset register to continue your work without losing context.</p>
      <button class="primary" data-view="tasks">${icon("checklist")}Open My Tasks</button>
    </article>`;
}

function guidanceView() {
  const topics = guideTopics();
  const active = topics.find((topic) => topic.key === state.guideTopic) || topics[0];
  return `${topbar("Help & Guide Center", "Short workflow references for reviewers, approvers, admins, depreciation, capitalization, and exports.")}
    <section class="guide-center">
      <article class="guide-hero">
        <div>
          <span class="eyebrow">Customer Reference</span>
          <h2>Use AssetLine by workflow, not by guesswork.</h2>
          <p>Each guide is intentionally short: what the workflow is for, the steps to complete it, and the controls to confirm before moving on.</p>
        </div>
        <div class="guide-hero-actions">
          <button class="ghost small" data-action="downloadUserGuide">${icon("export")}Export Guide</button>
        <button class="primary small" data-guide-topic="reviewer">${icon("checklist")}Reviewer Guide</button>
        <button class="ghost small" data-guide-topic="admin">${icon("settings")}Admin Setup</button>
        </div>
      </article>
      ${customerGuideRoadmapMarkup(topics)}
      <div class="guide-layout">
        <aside class="guide-nav">
          ${topics.map((topic) => `<button class="${topic.key === active.key ? "active" : ""}" data-guide-topic="${escapeAttr(topic.key)}">
            ${icon(topic.icon)}
            <span><strong>${escapeHtml(topic.label)}</strong><small>${escapeHtml(topic.summary)}</small></span>
          </button>`).join("")}
        </aside>
        <article class="guide-detail">
          <div class="guide-detail-head">
            <div>
              <span class="eyebrow">${escapeHtml(active.audience)}</span>
              <h2>${escapeHtml(active.label)}</h2>
              <p>${escapeHtml(active.description)}</p>
            </div>
            ${badge(active.badge, active.tone)}
          </div>
          <div class="guide-card-grid">
            ${guideSection("When To Use", active.when)}
            ${guideSection("What To Check", active.checks)}
          </div>
          <section class="guide-concepts">
            <div class="mini-head"><strong>What Is This?</strong><span>${guideConceptsFor(active.key).length}</span></div>
            <div class="guide-concept-list">
              ${guideConceptsFor(active.key).map((item) => `<details>
                <summary>${escapeHtml(item.term)}</summary>
                <p>${escapeHtml(item.definition)}</p>
              </details>`).join("")}
            </div>
          </section>
          <section class="guide-steps">
            <div class="mini-head"><strong>Workflow Steps</strong><span>${active.steps.length} steps</span></div>
            ${active.steps.map((step, index) => `<div class="guide-step">
              <span>${index + 1}</span>
              <div><strong>${escapeHtml(step.title)}</strong><p>${escapeHtml(step.detail)}</p></div>
            </div>`).join("")}
          </section>
          <section class="guide-actions">
            <div class="mini-head"><strong>Open In AssetLine</strong><span>Shortcuts</span></div>
            <div>
              ${active.actions.map((action) => `<button class="${action.primary ? "primary" : "ghost"} small" ${actionAttrs(action)}>${icon(action.icon || "review")}${escapeHtml(action.label)}</button>`).join("")}
            </div>
          </section>
          <section class="guide-note">
            <strong>User guide seed</strong>
            <p>${escapeHtml(active.userGuideNote)}</p>
          </section>
        </article>
      </div>
    </section>`;
}

function customerGuideRoadmapMarkup(topics) {
  const order = ["reviewer", "approver", "amendments", "cam", "admin", "exports"];
  const ordered = order.map((key) => topics.find((topic) => topic.key === key)).filter(Boolean);
  return `<section class="customer-guide-roadmap panel">
    <div class="panel-head"><div><h2>Customer Guide Roadmap</h2><p>A role-based reference structure that mirrors how fixed-asset accounting teams actually use AssetLine.</p></div><button class="ghost small" data-action="downloadUserGuide">${icon("export")}Export Guide</button></div>
    <div class="customer-guide-rail">
      ${ordered.map((topic, index) => `<button class="${topic.key === state.guideTopic ? "active" : ""}" data-guide-topic="${escapeAttr(topic.key)}">
        <span>${index + 1}</span>
        <strong>${escapeHtml(topic.label)}</strong>
        <small>${escapeHtml(topic.summary)}</small>
      </button>`).join("")}
    </div>
  </section>`;
}

function guideSection(title, items) {
  return `<section class="guide-info-card">
    <div class="mini-head"><strong>${escapeHtml(title)}</strong><span>${items.length}</span></div>
    <ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
  </section>`;
}

function guideConceptsFor(topicKey) {
  const shared = [
  { term: "Asset evidence", definition: "The clause, page, invoice row, document, or uploaded support that explains why an asset field was accepted." },
    { term: "Two-person control", definition: "The reviewer prepares and submits the asset package; a separate approver makes the approval decision." },
  ];
  const byTopic = {
    reviewer: [
      { term: "Reviewed", definition: "A reviewer confirmation that the field was inspected. Comments are only needed when judgment, weak evidence, or a correction needs context." },
      { term: "Warning", definition: "A prompt to inspect a possible issue. The warning should point to the field that needs attention instead of reappearing later as a surprise blocker." },
    ],
    approver: [
  { term: "Approval packet", definition: "The approver view that brings together reviewed asset fields, readiness, source evidence, depreciation impact, and decision controls." },
      { term: "Send back", definition: "A controlled request back to the reviewer with a specific reason, preserved in the audit trail." },
    ],
    amendments: [
      { term: "Changed asset treatment", definition: "A focused review of fields affected by a capitalization, useful-life, or lifecycle change." },
      { term: "Version", definition: "A locked asset package state preserving the reviewed capitalization, depreciation, and evidence record." },
    ],
    cam: [
      { term: "Depreciation input", definition: "A supported value such as cost basis, in-service date, useful life, method, convention, or accumulated depreciation." },
      { term: "JE support", definition: "The evidence package that ties depreciation calculations, GL accounts, exceptions, and reviewer conclusions to source documentation." },
    ],
    admin: [
      { term: "Demo baseline", definition: "The curated sample workspace used for customer walkthroughs, including clean scenarios, users, properties, approval rules, and exports." },
      { term: "Approval routing", definition: "The property-level setup that assigns reviewed asset packages to the appropriate independent approver." },
    ],
    exports: [
      { term: "Workpaper", definition: "A professionally formatted workbook that explains the accounting conclusion, support, and review/approval record." },
  { term: "Asset package", definition: "A portfolio-level export that summarizes readiness, open items, asset evidence coverage, depreciation support, and register records." },
    ],
  };
  return [...(byTopic[topicKey] || []), ...shared];
}

function guideTopicForCurrentView() {
  if (["upload", "workspace", "schedule", "reviews", "tasks"].includes(state.view)) return "reviewer";
  if (state.view === "approvals") return "approver";
  if (state.view === "change") return "amendments";
  if (state.view === "cam") return "cam";
  if (state.view === "admin") return "admin";
  if (["reports", "documents", "record", "audit"].includes(state.view)) return "exports";
  return currentUserRole() === "Approver" ? "approver" : currentUserRole() === "Admin" ? "admin" : "reviewer";
}

function actionAttrs(action) {
  if (action.view) return `data-view="${escapeAttr(action.view)}"`;
  if (action.scenario) return `data-demo-scenario="${escapeAttr(action.scenario)}"`;
  if (action.recordTab) return `data-record-tab="${escapeAttr(action.recordTab)}" data-view="record"`;
  return "";
}

function guideTopics() {
  return [
    {
      key: "reviewer",
      label: "Reviewer Workflow",
      summary: "Upload, evidence review, submit",
      audience: "Reviewer",
      badge: "Two-person control",
      tone: "green",
      icon: "review",
      description: "Use this guide when you are uploading a new invoice/support document or preparing a draft asset package for approval.",
      when: ["A new invoice or capital support document needs extraction.", "An asset package has weak evidence or validation warnings.", "The approver needs a clean package with reviewed fields and support."],
      checks: ["Required asset fields are marked Reviewed.", "Weak evidence is accepted or has a support comment.", "Depreciation support ties to invoice date, in-service date, and useful-life policy."],
      steps: [
        { title: "Start the asset package", detail: "Choose the property/entity, upload support, and run extraction or use the sample package for demo flow." },
        { title: "Review fields once", detail: "Use the Reviewed checkbox on each required field. Add comments only where judgment or weak support needs explanation." },
      { title: "Resolve support prompts", detail: "Use the asset evidence panel and checklist links to jump directly to fields that need support." },
        { title: "Submit to approver", detail: "When blockers are cleared, submit the package to the assigned approver for the second-person control." },
      ],
      actions: [{ label: "Open Upload", view: "upload", icon: "upload", primary: true }, { label: "Open Reviewer Scenario", scenario: "review_ready", icon: "checklist" }],
      userGuideNote: "This becomes the reviewer quick-start section of the customer guide, with screenshots of upload, field review, evidence support, and submit.",
    },
    {
      key: "approver",
      label: "Approver Workflow",
      summary: "Packet review, approve, send back",
      audience: "Approver",
      badge: "Approval packet",
      tone: "blue",
      icon: "shield",
      description: "Use this guide when a reviewed asset package is ready for an approval decision.",
      when: ["An asset package is Pending Approval.", "The reviewer has resolved checklist items.", "You need to approve or send the package back with a clear request."],
      checks: ["Approval readiness has no blockers.", "Asset evidence covers critical fields.", "Send-back reason is specific if approval is not ready."],
      steps: [
        { title: "Open the assigned packet", detail: "Start from My Tasks or Approvals and open the asset package assigned to you." },
      { title: "Review readiness first", detail: "Scan exceptions, role controls, asset evidence, and depreciation coverage before reading every detail." },
      { title: "Inspect support where needed", detail: "Use field links to jump back to asset evidence when a warning needs context." },
        { title: "Approve or send back", detail: "Approve clean packages, or send back with one actionable request for the reviewer." },
      ],
      actions: [{ label: "Open Approvals", view: "approvals", icon: "shield", primary: true }, { label: "Open Approval Scenario", scenario: "pending_approval", icon: "shield" }],
      userGuideNote: "This becomes the approver decision guide, focused on the approval packet and send-back standards.",
    },
    {
      key: "amendments",
      label: "Capitalization Changes",
      summary: "Analyze, compare, approve treatment",
      audience: "Reviewer / Approver",
      badge: "Version control",
      tone: "amber",
      icon: "change",
      description: "Use this guide when asset support may change capitalization treatment, useful life, cost basis, disposal status, or depreciation inputs.",
    when: ["A capitalization memo, invoice correction, disposal support, or CIP update has been received.", "Asset treatment needs review.", "The approver needs changed asset treatment and evidence in one packet."],
      checks: ["Changed treatment is easy to inspect.", "Reviewer decision is saved for each material change.", "Workpaper and approver packet tell the same story."],
      steps: [
        { title: "Upload or analyze support", detail: "Use the capitalization workflow to extract changed treatment and preview the asset impact." },
        { title: "Review changed treatment", detail: "Focus on cost basis, category, useful life, in-service date, and lifecycle impact." },
        { title: "Refresh governed support", detail: "Update workflow support only after the reviewer understands the change impact." },
        { title: "Approve the asset packet", detail: "Approver reviews the package and workpaper before locking the approved asset." },
      ],
      actions: [{ label: "Open Asset Changes", view: "change", icon: "change", primary: true }, { label: "Open Capitalization Scenario", scenario: "amendment_approval", icon: "change" }],
      userGuideNote: "This becomes the capitalization control chapter, including treatment review, reviewer dispositions, and approver packet.",
    },
    {
      key: "cam",
      label: "Depreciation Governance",
      summary: "Policy, schedule, JE support",
      audience: "Reviewer",
      badge: "Asset governance",
      tone: "green",
      icon: "calculator",
      description: "Use this guide when reviewing useful-life policy, depreciation schedules, JE support, and asset support exceptions.",
      when: ["A depreciation period is being prepared.", "Cost basis, in-service date, useful life, NBV, or accumulated depreciation needs support.", "A controller/auditor support package is needed."],
      checks: ["Asset scope and property/entity basis are complete.", "Depreciation inputs, adjustments, and support notes are separated.", "Schedule results and JE support tie to the asset package."],
      steps: [
        { title: "Confirm asset scope", detail: "Choose the property/entity and period, then confirm scoped asset records." },
        { title: "Review depreciation inputs", detail: "Inspect cost basis, in-service date, useful life, method, convention, and support notes." },
        { title: "Confirm depreciation support", detail: "Review depreciation expense, accumulated depreciation, NBV, exceptions, and JE support output." },
        { title: "Export depreciation package", detail: "Download the workbook when support is ready for review." },
      ],
      actions: [{ label: "Open Depreciation", view: "cam", icon: "calculator", primary: true }, { label: "Open Depreciation Scenario", scenario: "cam_reconciliation", icon: "calculator" }],
      userGuideNote: "This becomes the depreciation governance user guide section, with definitions for useful life, NBV, accumulated depreciation, JE mapping, and support evidence.",
    },
    {
      key: "admin",
      label: "Admin Setup",
      summary: "Wizard, users, properties, rules",
      audience: "Admin",
      badge: "Implementation",
      tone: "blue",
      icon: "settings",
      description: "Use this guide when setting up AssetLine for a customer pilot or production implementation.",
      when: ["A customer workspace needs first-run setup.", "Users, properties, or approval routing need changes.", "Pilot readiness or production readiness needs review."],
      checks: ["Implementation setup wizard is mostly complete.", "Reviewer and approver roles are separate.", "Properties/entities and approval rules are assigned."],
      steps: [
        { title: "Complete setup wizard", detail: "Fill in customer profile, depreciation defaults, export preferences, and implementation flags." },
        { title: "Configure users", detail: "Add active Reviewers, Approvers, and Admins with clear roles." },
        { title: "Configure properties", detail: "Add property names, total RSF, and market/address details." },
        { title: "Confirm approval rules", detail: "Route each property from reviewer to assigned approver and keep two-person controls enforced." },
      ],
      actions: [{ label: "Open Admin", view: "admin", icon: "settings", primary: true }, { label: "Open Pilot QA", view: "admin", icon: "checklist" }],
      userGuideNote: "This becomes the admin implementation guide, with setup wizard, user management, property setup, routing, and readiness checks.",
    },
    {
      key: "exports",
      label: "Exports",
      summary: "Workbooks, packages, evidence",
      audience: "All Roles",
      badge: "Audit support",
      tone: "amber",
      icon: "export",
      description: "Use this guide when deciding which package to download for capitalization review, depreciation support, audit, or customer leave-behind.",
      when: ["A debt package needs audit support.", "A modification workpaper needs to be shared.", "Covenant detail or pilot findings need to be exported."],
    checks: ["Workbook tabs match the workflow being exported.", "Loan evidence and audit log are included where needed.", "Exports use the same professional formatting standard."],
      steps: [
        { title: "Debt review package", detail: "Use for loan terms, evidence, review controls, amortization, version history, and audit log." },
        { title: "Modification workpaper", detail: "Use for changed loan terms, ASC 470 support, recommendation, reviewer disposition, and approval support." },
        { title: "Covenant workbook", detail: "Use for covenant inputs, testing results, exception detail, and lender support." },
        { title: "Readiness exports", detail: "Use production readiness and pilot QA exports during implementation and customer follow-up." },
      ],
    actions: [{ label: "Open Documents", view: "documents", icon: "folder", primary: true }, { label: "Open Reports", view: "reports", icon: "chart" }],
      userGuideNote: "This becomes the export reference appendix, explaining when to use each workbook and what each tab means.",
    },
  ];
}

function adminView() {
  if (currentUserRole() !== "Admin") {
    return `${topbar("Admin", "Restricted control setup")}
      <article class="panel empty-state"><strong>Admin access required.</strong><p>User, property, and approval rule setup can only be changed by an administrator.</p></article>`;
  }
  return `
    ${topbar("Admin", "Operational setup for users, properties, approval rules, and internal tools.", guideButton("admin"))}
    ${state.adminTab === "setup" ? adminStartHereMarkup() : ""}
    ${adminNavigationMarkup()}
    ${["users", "properties", "rules"].includes(state.adminTab) ? tableDensityControlMarkup() : ""}
    ${adminTabContentMarkup()}`;
}

function adminNavigationMarkup() {
  const tabs = [
    ["setup", "Setup Health", "settings"],
    ["users", "Users", "checklist"],
    ["properties", "Properties", "lease"],
    ["rules", "Approval Rules", "shield"],
    ["tools", "Demo Tools", "refresh"],
  ];
  return `<nav class="admin-subnav panel">${tabs.map(([key, label, glyph]) => `<button class="${state.adminTab === key ? "active" : ""}" data-admin-tab="${key}">${icon(glyph)}<span>${label}</span></button>`).join("")}</nav>`;
}

function adminTabContentMarkup() {
  const reviewers = usersByRole("Reviewer");
  const approvers = usersByRole("Approver");
  const usersMarkup = `<section class="admin-layout">
      <article class="panel" data-admin-section="users">
        <div class="panel-head"><div><h2>Users & Roles</h2><p>Active people who can review, approve, or administer fixed-asset workflow controls.</p></div>${badge(`${Object.keys(appUsers()).length} active`, "blue")}</div>
        ${table(["User", "Role", "Title", "Email", "Status"], adminUserRows())}
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Add / Update User</h2><p>Use the same full name to update an existing user.</p></div></div>
        <div class="admin-form-grid">
          <label class="field"><span>Full Name</span><input data-admin-draft="fullName" value="${escapeAttr(state.adminDraft.fullName)}" placeholder="Jane Reviewer" /></label>
          <label class="field"><span>Email</span><input data-admin-draft="email" value="${escapeAttr(state.adminDraft.email)}" placeholder="jane@example.com" /></label>
          <label class="field"><span>Role</span><select data-admin-draft="role">${["Reviewer", "Approver", "Admin"].map((role) => `<option ${state.adminDraft.role === role ? "selected" : ""}>${role}</option>`).join("")}</select></label>
          <label class="field"><span>Title</span><input data-admin-draft="title" value="${escapeAttr(state.adminDraft.title)}" placeholder="Property Accountant" /></label>
        </div>
        <label class="toggle-row"><input type="checkbox" data-admin-draft="active" ${state.adminDraft.active ? "checked" : ""} /> Active user</label>
        <button class="primary small" data-action="saveAdminUser">Save User</button>
      </article>
    </section>`;
  const propertiesMarkup = `<section class="admin-layout">
      <article class="panel" data-admin-section="properties">
        <div class="panel-head"><div><h2>Properties</h2><p>Property setup drives asset register reporting, depreciation support, and approval routing.</p></div>${badge(`${propertyList().length} properties`, "green")}</div>
        ${table(["Property", "Code", "Asset Basis", "Address"], propertyList().map((property) => [
          escapeHtml(property.property_name),
          escapeHtml(property.property_code || ""),
          Number(property.total_rsf || 0).toLocaleString("en-US"),
          escapeHtml(property.address || "Not set"),
        ]))}
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Add / Update Property</h2><p>Use the same property name to update asset basis or address.</p></div></div>
        <div class="admin-form-grid">
          <label class="field"><span>Property Name</span><input data-admin-draft="propertyName" value="${escapeAttr(state.adminDraft.propertyName)}" placeholder="Greenwood Plaza" /></label>
          <label class="field"><span>Asset Basis</span><input data-admin-draft="propertyRsf" value="${escapeAttr(state.adminDraft.propertyRsf)}" placeholder="125000" /></label>
          <label class="field wide"><span>Address / Market</span><input data-admin-draft="propertyAddress" value="${escapeAttr(state.adminDraft.propertyAddress)}" placeholder="100 Market Street" /></label>
        </div>
        <button class="primary small" data-action="saveAdminProperty">Save Property</button>
      </article>
    </section>`;
  const rulesMarkup = `<section class="admin-layout">
      <article class="panel wide-report" data-admin-section="approval-rules">
        <div class="panel-head"><div><h2>Approval Rules</h2><p>Uploader is the reviewer. Property rules route the reviewed package to the right approver.</p></div>${badge("Two-person flow", "green")}</div>
        <div class="approval-rule-list">
          ${approvalRuleRows(reviewers, approvers)}
        </div>
      </article>
      <article class="panel wide-report">
        <div class="panel-head"><div><h2>System Controls</h2><p>Current enforcement settings applied by the workflow.</p></div></div>
        <div class="control-setting-grid">
          ${controlSetting("Segregation of Duties", "Uploading reviewer cannot approve the same asset package.", true)}
          ${controlSetting("Assigned Approver Only", "Approval actions are restricted to the configured approver.", true)}
          ${controlSetting("Asset Evidence Review", "Reviewer checklist requires asset evidence review before submission.", true)}
          ${controlSetting("Warn, Don't Block", "Warnings remain visible but only hard date conflicts block approval.", true)}
        </div>
      </article>
    </section>`;
  const toolsMarkup = `<section class="admin-tools-layout">
      <article class="panel admin-tools-intro">
        <div>
          ${badge("Internal", "blue")}
          <h2>Demo Tools</h2>
          <p>Customer walkthrough, reset, pilot QA, and presenter utilities live here so production setup stays quiet.</p>
        </div>
        <button class="ghost small" data-action="toggleCustomerMode">${state.customerMode ? "Customer Mode On" : "Customer Mode Off"}</button>
      </article>
      ${collapsibleSectionMarkup("Demo Data Manager", "Reset, verify, and launch curated walkthrough data.", demoDataManagerMarkup(), { className: "admin-detail-disclosure demo-tools-disclosure", open: false })}
      ${collapsibleSectionMarkup("Pilot QA Console", "Pilot checks, findings, and readiness diagnostics.", pilotQaConsoleMarkup(), { className: "admin-detail-disclosure demo-tools-disclosure", open: false })}
    </section>`;
  const setupMarkup = `<section class="admin-layout">
      ${onboardingWizardMarkup()}
      ${systemReadinessMarkup()}
    </section>`;
  return {
    setup: setupMarkup,
    users: usersMarkup,
    properties: propertiesMarkup,
    rules: rulesMarkup,
    tools: toolsMarkup,
  }[state.adminTab] || setupMarkup;
}

function adminStartHereMarkup() {
  const readiness = state.demoReadiness || {};
  const setupSteps = onboardingSteps({ ...defaultOnboardingSetup(), ...(state.onboardingSetup || {}) });
  const setupDone = setupSteps.filter((step) => step.done).length;
  const usersReady = state.adminUsers.length || Object.keys(appUsers()).length;
  const rulesReady = state.approvalRules.length;
  const steps = [
    { label: "Setup", detail: `${setupDone}/${setupSteps.length} complete`, ok: setupDone >= setupSteps.length - 1, target: ".onboarding-panel" },
    { label: "Users & Properties", detail: `${usersReady} users, ${propertyList().length} properties`, ok: Boolean(usersReady && propertyList().length), target: "[data-admin-section='users']" },
    { label: "Approval Rules", detail: rulesReady ? `${rulesReady} rules configured` : "Assign approvers", ok: Boolean(rulesReady), target: "[data-admin-section='approval-rules']" },
    { label: "Demo Tools", detail: readiness.ready ? "Internal tools ready" : "Optional setup", ok: Boolean(readiness.ready), target: ".admin-tools-intro" },
  ];
  return workflowStepperMarkup("Setup Health", "Core setup stays separate from internal demo and pilot tooling.", steps, "admin-flow-strip setup-health-strip");
}

function onboardingWizardMarkup() {
  const setup = { ...defaultOnboardingSetup(), ...(state.onboardingSetup || {}) };
  const steps = onboardingSteps(setup);
  const completed = steps.filter((step) => step.done).length;
  const percent = Math.round((completed / steps.length) * 100);
  return `<article class="panel wide-report onboarding-panel">
    <div class="panel-head">
      <div><h2>Implementation Setup Wizard</h2><p>One calm path for turning a customer pilot into a configured workspace.</p></div>
      <div class="panel-actions">
        <button class="ghost small" data-action="resetOnboardingSetup">${icon("refresh")}Reset Setup</button>
        ${badge(`${completed}/${steps.length} complete`, completed === steps.length ? "green" : "blue")}
      </div>
    </div>
    <div class="onboarding-hero">
      <div>
        <span class="eyebrow">First-Run Setup</span>
        <strong>${percent}% ready</strong>
        <span>${completed === steps.length ? "Core setup is ready for a customer pilot." : "Complete the remaining setup areas before inviting a customer team."}</span>
      </div>
      <div class="onboarding-progress" aria-label="Implementation setup progress">
        <span style="width:${percent}%"></span>
      </div>
    </div>
    <div class="onboarding-step-grid">
      ${steps.map((step, index) => onboardingStepCard(step, index + 1)).join("")}
    </div>
    <div class="onboarding-config-grid">
      <section class="onboarding-config-card">
        <div class="mini-head"><strong>Company Profile</strong><span>Demo-local</span></div>
        <div class="admin-form-grid">
          <label class="field"><span>Company / Portfolio</span><input data-onboarding-field="companyName" value="${escapeAttr(setup.companyName)}" placeholder="Acme Real Estate" /></label>
          <label class="field"><span>Primary Contact</span><input data-onboarding-field="primaryContact" value="${escapeAttr(setup.primaryContact)}" placeholder="Jane Controller" /></label>
          <label class="field"><span>Accounting Owner</span><input data-onboarding-field="accountingOwner" value="${escapeAttr(setup.accountingOwner)}" placeholder="Property Accounting" /></label>
          <label class="field"><span>Target Go-Live</span><input data-onboarding-field="targetGoLive" value="${escapeAttr(setup.targetGoLive)}" placeholder="MM/DD/YYYY" /></label>
        </div>
      </section>
      <section class="onboarding-config-card">
        <div class="mini-head"><strong>Depreciation Defaults</strong><button class="ghost small" data-view="cam">${icon("calculator")}Open Depreciation</button></div>
        <div class="admin-form-grid">
          <label class="field"><span>Allocation Basis</span><select data-onboarding-field="camDefaultBasis">
            ${[
              ["property_rsf", "Property-level assets"],
              ["occupied_rsf", "Placed-in-service assets"],
            ].map(([value, label]) => `<option value="${value}" ${setup.camDefaultBasis === value ? "selected" : ""}>${label}</option>`).join("")}
          </select></label>
          <label class="field"><span>Vacancy Treatment</span><select data-onboarding-field="camVacancyTreatment">
            ${[
              ["landlord_absorbs", "Keep unallocated costs in review"],
              ["reallocate_to_tenants", "Allocate to active assets"],
              ["gross_up", "Normalize depreciation inputs"],
            ].map(([value, label]) => `<option value="${value}" ${setup.camVacancyTreatment === value ? "selected" : ""}>${label}</option>`).join("")}
          </select></label>
        </div>
      </section>
      <section class="onboarding-config-card">
        <div class="mini-head"><strong>Export Preferences</strong><button class="ghost small" data-action="downloadProductionReadiness">${icon("export")}Export Plan</button></div>
        <div class="onboarding-check-list">
          ${onboardingCheck("exportLeasePackage", "Fixed asset register workbook", setup.exportLeasePackage)}
          ${onboardingCheck("exportAmendmentWorkpaper", "Capitalization workpaper", setup.exportAmendmentWorkpaper)}
          ${onboardingCheck("exportCamWorkbook", "Depreciation package", setup.exportCamWorkbook)}
      ${onboardingCheck("exportEvidenceTraceability", "Asset evidence tabs", setup.exportEvidenceTraceability)}
          ${onboardingCheck("exportPilotFindings", "Pilot QA findings", setup.exportPilotFindings)}
        </div>
      </section>
      <section class="onboarding-config-card">
        <div class="mini-head"><strong>Reference Materials</strong><span>Future guide</span></div>
        <label class="toggle-row compact"><input type="checkbox" data-onboarding-field="userGuideNeeded" ${setup.userGuideNeeded ? "checked" : ""} /> Include customer user guide in implementation backlog</label>
        <p class="onboarding-muted">The wizard now captures the setup path. A future user guide can turn these same sections into customer-facing reference material.</p>
      </section>
    </div>
  </article>`;
}

function onboardingSteps(setup) {
  const users = Object.values(appUsers());
  const rules = state.approvalRules || [];
  const pilotFindings = { ...defaultPilotQaFindings(), ...(state.pilotQaFindings || {}) };
  return [
    {
      label: "Company profile",
      detail: setup.companyName && setup.primaryContact ? `${setup.companyName} | ${setup.primaryContact}` : "Add the customer name and primary implementation contact.",
      done: Boolean(setup.companyName && setup.primaryContact),
      action: "focusOnboardingCompany",
    },
    {
      label: "Users and roles",
      detail: `${users.filter((user) => user.role === "Reviewer").length} reviewers, ${users.filter((user) => user.role === "Approver").length} approvers, ${users.filter((user) => user.role === "Admin").length} admins active.`,
      done: users.some((user) => user.role === "Reviewer") && users.some((user) => user.role === "Approver") && users.some((user) => user.role === "Admin"),
      action: "focusAdminUser",
    },
    {
      label: "Properties and Asset Basis",
      detail: `${propertyList().length} properties configured for asset register and depreciation reporting.`,
      done: propertyList().length > 0 && propertyList().every((property) => Number(property.total_rsf || 0) > 0),
      action: "focusAdminProperty",
    },
    {
      label: "Approval routing",
      detail: rules.length ? `${rules.length} property approval rules configured.` : "Route reviewed asset packages to assigned approvers by property.",
      done: rules.length > 0,
      action: "focusApprovalRules",
    },
    {
      label: "Depreciation and exports",
      detail: `${camBasisLabel(setup.camDefaultBasis)} | ${vacancyTreatmentLabel(setup.camVacancyTreatment)} | ${exportPreferenceCount(setup)}/5 exports selected.`,
      done: Boolean(setup.camDefaultBasis && setup.camVacancyTreatment && exportPreferenceCount(setup) >= 3),
      view: "cam",
    },
    {
      label: "Pilot readiness",
      detail: `${Object.values(pilotFindings).filter((finding) => finding.status === "Passed").length}/${pilotQaScenarios().length} pilot scenarios passed.`,
      done: Object.values(pilotFindings).some((finding) => finding.status === "Passed") || Boolean(state.demoReadiness?.ready),
      action: "focusPilotQa",
    },
  ];
}

function onboardingStepCard(step, index) {
  const attrs = step.view ? `data-view="${escapeAttr(step.view)}"` : `data-action="${escapeAttr(step.action)}"`;
  return `<button class="onboarding-step-card ${step.done ? "done" : "open"}" ${attrs}>
    <span>${step.done ? icon("check") : index}</span>
    <strong>${escapeHtml(step.label)}</strong>
    <small>${escapeHtml(step.detail)}</small>
  </button>`;
}

function onboardingCheck(key, label, checked) {
  return `<label class="toggle-row compact"><input type="checkbox" data-onboarding-field="${escapeAttr(key)}" ${checked ? "checked" : ""} /> ${escapeHtml(label)}</label>`;
}

function exportPreferenceCount(setup) {
  return ["exportLeasePackage", "exportAmendmentWorkpaper", "exportCamWorkbook", "exportEvidenceTraceability", "exportPilotFindings"].filter((key) => setup[key]).length;
}

function camBasisLabel(value) {
  return value === "occupied_rsf" ? "Stabilized property debt" : "Property-level debt";
}

function vacancyTreatmentLabel(value) {
  if (value === "reallocate_to_tenants") return "Allocate to active loans";
  if (value === "gross_up") return "Normalize inputs";
  return "Owner retains exposure";
}

function pilotQaConsoleMarkup() {
  const scenarios = pilotQaScenarios();
  const findings = { ...defaultPilotQaFindings(), ...(state.pilotQaFindings || {}) };
  const counts = {
    passed: scenarios.filter((scenario) => findings[scenario.key]?.status === "Passed").length,
    followUp: scenarios.filter((scenario) => findings[scenario.key]?.status === "Needs Follow-up").length,
    failed: scenarios.filter((scenario) => findings[scenario.key]?.status === "Failed").length,
    blockers: scenarios.filter((scenario) => findings[scenario.key]?.severity === "Blocker").length,
    notRun: scenarios.filter((scenario) => !findings[scenario.key]?.status || findings[scenario.key]?.status === "Not Run").length,
  };
  const ready = counts.passed === scenarios.length && !counts.blockers;
  return `<article class="panel wide-report pilot-qa-panel">
    <div class="panel-head">
      <div><h2>Pilot QA Console</h2><p>Capture customer-pilot walkthrough results, issues, and follow-ups without turning QA into another spreadsheet.</p></div>
      <div class="panel-actions">
        <button class="ghost small" data-action="downloadPilotFindings">${icon("export")}Export Findings</button>
        <button class="ghost small" data-action="resetPilotFindings">${icon("refresh")}Reset</button>
        ${badge(ready ? "Pilot-ready" : "Pilot tracking", ready ? "green" : "blue")}
      </div>
    </div>
    <div class="pilot-qa-summary">
      ${pilotQaCount("Passed", counts.passed, "green")}
      ${pilotQaCount("Follow-up", counts.followUp, "amber")}
      ${pilotQaCount("Failed", counts.failed, "red")}
      ${pilotQaCount("Blockers", counts.blockers, "red")}
      ${pilotQaCount("Not Run", counts.notRun, "blue")}
    </div>
    <div class="pilot-qa-grid">
      ${scenarios.map((scenario) => pilotQaScenarioCard(scenario, findings[scenario.key] || {})).join("")}
    </div>
  </article>`;
}

function pilotQaCount(label, value, tone) {
  return `<span class="pilot-qa-count ${tone}"><small>${escapeHtml(label)}</small><strong>${Number(value || 0)}</strong></span>`;
}

function pilotQaScenarioCard(scenario, finding) {
  const status = finding.status || "Not Run";
  const severity = finding.severity || "Follow-up";
  const launchAttrs = scenario.launch?.scenario
    ? `data-demo-scenario="${escapeAttr(scenario.launch.scenario)}"`
    : `data-view="${escapeAttr(scenario.launch?.view || "dashboard")}"`;
  return `<section class="pilot-qa-card ${pilotQaTone(status, severity)}">
    <div class="pilot-qa-card-head">
      <div>
        <strong>${escapeHtml(scenario.label)}</strong>
        <span>${escapeHtml(scenario.role)} | ${escapeHtml(scenario.target)}</span>
      </div>
      <button class="ghost icon-only" title="Open scenario" ${launchAttrs}>${icon("report")}</button>
    </div>
    <ol class="pilot-qa-steps">${scenario.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>
    <div class="pilot-qa-controls">
      <label class="field"><span>Status</span><select data-pilot-status="${escapeAttr(scenario.key)}">${["Not Run", "Passed", "Needs Follow-up", "Failed"].map((option) => `<option ${status === option ? "selected" : ""}>${option}</option>`).join("")}</select></label>
      <label class="field"><span>Severity</span><select data-pilot-severity="${escapeAttr(scenario.key)}">${["Follow-up", "Polish", "Blocker"].map((option) => `<option ${severity === option ? "selected" : ""}>${option}</option>`).join("")}</select></label>
    </div>
    <label class="field pilot-qa-note"><span>Finding / Note</span><textarea data-pilot-note="${escapeAttr(scenario.key)}" placeholder="Capture what happened, who owns it, or why this passed.">${escapeHtml(finding.note || "")}</textarea></label>
    <div class="pilot-qa-success"><span>${icon(status === "Passed" ? "check" : "review")}</span><small>${escapeHtml(scenario.success)}</small></div>
    ${finding.updatedAt ? `<small class="pilot-qa-updated">Updated ${escapeHtml(finding.updatedAt)}</small>` : ""}
  </section>`;
}

function pilotQaTone(status, severity) {
  if (severity === "Blocker" || status === "Failed") return "red";
  if (status === "Passed") return "green";
  if (status === "Needs Follow-up") return "amber";
  return "blue";
}

function demoDataManagerMarkup() {
  const readiness = state.demoReadiness || demoReadinessFallback();
  const backend = readiness.backend || {};
  const smoke = readiness.smoke_test || {};
  const qaChecks = readiness.qa_checks || {};
  const scenarioReady = Number(readiness.scenario_count || 0);
  const scenarioExpected = Number(readiness.expected_scenario_count || 0) || demoScenarioKeys().length;
  const exportItems = readiness.exports || {};
  const blockers = readiness.blockers || [];
  const ready = Boolean(readiness.ready) && !blockers.length;
  const resetDetail = readiness.last_reset_at ? `Last reset: ${escapeHtml(readiness.last_reset_at)}` : "Reset before a live walkthrough.";
  return `<article class="panel wide-report customer-demo-manager readiness-panel">
    <div class="panel-head">
      <div><h2>AssetLine Demo Data Manager</h2><p>Reset, verify, and launch clean fixed-asset accounting walkthroughs from one place.</p></div>
      ${badge(ready ? "Asset demo-ready" : "Needs attention", ready ? "green" : "amber")}
    </div>
    <div class="demo-manager-hero">
      <div>
        <span class="eyebrow">Demo Workspace</span>
        <strong>${ready ? "Ready to demo" : "Review before demo"}</strong>
        <span>${ready ? "Core demo data, controls, and export targets are in place." : blockers[0] || "One or more readiness checks need attention."}</span>
      </div>
      <div class="demo-manager-actions">
        <button class="primary small" data-action="resetStartGuidedDemo">${icon("refresh")}Reset & Start</button>
        <button class="primary small" data-action="startGuidedDemo">${icon("review")}Start Customer Walkthrough</button>
        <button class="ghost small" data-action="downloadDemoLeaveBehind">${icon("export")}Export Leave-Behind</button>
        <button class="ghost small" data-action="downloadDemoScript">${icon("export")}Export Script</button>
      </div>
    </div>
    ${demoResetHealthMarkup(readiness)}
    ${demoControlCenterMarkup(readiness)}
    ${state.demoRecapOpen ? demoWalkthroughRecapMarkup(readiness) : ""}
    ${demoQaConsoleMarkup(readiness)}
    ${demoFlowQuickLoadMarkup()}
    ${demoRoleQuickLaunchMarkup()}
    ${demoPrimaryPathMarkup()}
    <div class="demo-manager-command-grid">
      <section class="demo-manager-command">
        <span>${icon("refresh")}</span>
        <div>
          <strong>Reset Demo Workspace</strong>
          <p>Rebuilds sample asset packages, documents, audit trails, reviewer checklists, depreciation support, and scenario states. Users, passwords, properties, and approval rules stay intact.</p>
          <small>${resetDetail}</small>
        </div>
        <button class="danger small" data-action="resetDemoData">Reset Workspace</button>
      </section>
      <section class="demo-manager-command">
        <span>${icon(state.customerMode ? "shield" : "review")}</span>
        <div>
          <strong>Customer Mode</strong>
          <p>${state.customerMode ? "Polished walkthrough mode is on. Setup helpers are still available here in Admin." : "Turn this on before a customer walkthrough to keep demo surfaces cleaner."}</p>
          <small>${state.customerMode ? "Current mode: Customer walkthrough" : "Current mode: Setup and rehearsal"}</small>
        </div>
        <button class="ghost small" data-action="toggleCustomerMode">${state.customerMode ? "Turn Off" : "Turn On"}</button>
      </section>
    </div>
    <div class="readiness-grid">
      ${readinessStatusCard("Backend", backend.ok ? "Healthy" : "Unavailable", backend.ok ? `${backend.database_backend || "database"} | ${backend.database_url || ""}` : "Backend health check unavailable.", backend.ok ? "green" : "amber")}
      ${readinessStatusCard("OpenAI", backend.openai_configured ? "Configured" : "Missing key", backend.openai_configured ? "Extraction and amendment analysis can use OpenAI." : "Demo fallback still works, but AI extraction is not configured.", backend.openai_configured ? "green" : "amber")}
      ${readinessStatusCard("Demo Data", `${scenarioReady}/${scenarioExpected} ready`, readiness.last_reset_at ? `Last reset: ${escapeHtml(readiness.last_reset_at)}` : "Reset demo data before a live walkthrough.", scenarioReady === scenarioExpected ? "green" : "amber")}
      ${readinessStatusCard("Smoke Test", smoke.label || "Not run", smoke.updated_at ? `${formatSmokeTimestamp(smoke.updated_at)}${smoke.duration_ms ? ` | ${(smoke.duration_ms / 1000).toFixed(1)}s` : ""}` : smoke.command || "node scripts/demo_smoke.mjs", smoke.status === "passed" ? "green" : smoke.status === "failed" ? "red" : "amber")}
    </div>
    ${qaReadinessMarkup(qaChecks)}
    <div class="readiness-split">
      <section>
        <div class="mini-head"><strong>Scenario Coverage</strong><span>${scenarioReady} ready</span></div>
        <div class="readiness-list">
          ${(readiness.scenarios || []).map((item) => readinessListItem(item.ready, item.key?.replaceAll("_", " ") || item.tenant, `${item.lease_number || "No lease"} ${item.status ? `| ${item.status}` : ""}`)).join("") || readinessListItem(false, "Demo scenarios", "Reset demo data to rebuild scenarios.")}
        </div>
      </section>
      <section>
        <div class="mini-head"><strong>Export Health</strong><span>${Object.values(exportItems).filter(Boolean).length}/${Object.keys(exportItems).length || 4} ready</span></div>
        <div class="readiness-list">
          ${readinessListItem(exportItems.lease_package, "Fixed asset register package", "Approval packet Excel export target")}
      ${readinessListItem(exportItems.amendment_workpaper, "Capitalization workpaper", "Treatment review and asset evidence export target")}
          ${readinessListItem(exportItems.cam_workbook, "Depreciation package", "Depreciation governance and JE support export target")}
          ${readinessListItem(exportItems.demo_script, "Demo script", "Presenter script export")}
          ${readinessListItem(true, "Demo leave-behind", "Customer summary, scenario artifacts, depreciation detail, asset readiness, and follow-up prompts")}
        </div>
      </section>
    </div>
    <div class="demo-manager-section">
      <div class="mini-head"><strong>Scenario Launcher</strong><span>${scenarioReady}/${scenarioExpected} ready</span></div>
      ${demoScenarioGroupsMarkup()}
    </div>
    ${demoWorkspaceDriftMarkup(readiness)}
    <div class="demo-manager-section">
      <div class="mini-head"><strong>Customer Demo Script</strong><span>Primary path</span></div>
      <div class="demo-script-list">${demoScriptRows()}</div>
    </div>
    <div class="readiness-command">
      <span>Smoke test command</span>
      <code>${escapeHtml(smoke.command || "node scripts/demo_smoke.mjs")}</code>
    </div>
  </article>`;
}

function demoResetHealthMarkup(readiness) {
  const integrity = readiness.reset_integrity || {};
  const summary = state.demoResetSummary;
  const checks = integrity.checks || [];
  return `<section class="demo-reset-health ${integrity.ready ? "green" : "amber"}">
    <div>
      <span>${icon(integrity.ready ? "check" : "warning")}</span>
      <div>
        <strong>${escapeHtml(integrity.ready ? "Demo Data Health: Ready" : "Demo Data Health: Reset Recommended")}</strong>
        <p>${escapeHtml(integrity.summary || "Run Reset Workspace before presenting so the walkthrough starts from known data.")}</p>
        ${summary ? `<small>Last reset rebuilt ${Number(summary.leases_rebuilt || 0)} asset package(s), ${Number(summary.scenarios_rebuilt || 0)} scenario(s), ${Number(summary.pending_approvals || 0)} approval packet(s), and ${Number(summary.amendment_versions || 0)} capitalization review version(s).</small>` : ""}
      </div>
    </div>
    <div class="demo-reset-checks">
      ${checks.map((item) => `<span class="${item.ok ? "ok" : "warn"}">${icon(item.ok ? "check" : "warning")}${escapeHtml(item.label)}</span>`).join("") || `<span class="warn">${icon("warning")}Health pending</span>`}
    </div>
  </section>`;
}

function demoControlCenterMarkup(readiness) {
  const presets = demoScenarioPresets();
  const activePreset = state.activeDemoPreset || recommendedDemoPreset(readiness);
  const hiddenCount = state.hiddenDemoLeaseIds?.length || 0;
  return `<section class="demo-control-center">
    <div class="mini-head"><strong>Demo Control Center</strong><span>${hiddenCount ? `${hiddenCount} hidden from demo` : "Clean baseline controls"}</span></div>
    <div class="demo-preset-grid">
      ${presets.map((preset) => `<button class="demo-preset-card ${preset.key === activePreset ? "active" : ""}" data-demo-preset="${escapeAttr(preset.key)}">
        <span>${icon(preset.iconName)}</span>
        <strong>${escapeHtml(preset.label)}</strong>
        <small>${escapeHtml(preset.detail)}</small>
      </button>`).join("")}
    </div>
    <div class="demo-cleanup-strip">
      <button class="ghost small" data-action="showAllDemoLeases">${icon("review")}Show Hidden Leases</button>
      <button class="ghost small" data-action="hideDemoDriftLeases">${icon("shield")}Hide Test Assets</button>
      <button class="danger small" data-action="resetDemoData">${icon("refresh")}Reset to Baseline</button>
    </div>
  </section>`;
}

function demoScenarioPresets() {
  return [
    { key: "executive", label: "Executive Walkthrough", detail: "Approval, capitalization, depreciation, and locked asset record.", iconName: "review", scenarios: demoPresetPath("executive") },
    { key: "controls", label: "Controls Deep Dive", detail: "Review exception, approval packet, send-back, audit record.", iconName: "shield", scenarios: demoPresetPath("controls") },
    { key: "accounting", label: "Asset Accounting", detail: "Depreciation governance, asset package, exports, locked support.", iconName: "report", scenarios: demoPresetPath("accounting") },
  ];
}

function recommendedDemoPreset(readiness = {}) {
  if ((readiness.blockers || []).length) return "controls";
  if (state.view === "cam" || state.reportFilters?.property) return "accounting";
  return "executive";
}

function demoWorkspaceDrift(readiness = state.demoReadiness || {}) {
  const scenarioLeaseIds = new Set((readiness.scenarios || state.demoScenarios || [])
    .map((scenario) => String(scenario.lease_number || scenario.lease_id || ""))
    .filter(Boolean));
  const scenarioTenants = new Set((readiness.scenarios || state.demoScenarios || [])
    .map((scenario) => String(scenario.tenant || "").toLowerCase())
    .filter(Boolean));
  return activeLeaseSummaries().filter((lease) => {
    const id = String(lease.id || lease.backendId || "");
    const tenant = String(lease.tenant || "").toLowerCase();
    return !scenarioLeaseIds.has(id) && !scenarioTenants.has(tenant);
  });
}

function demoWorkspaceDriftMarkup(readiness) {
  const drift = demoWorkspaceDrift(readiness);
  const hidden = new Set(state.hiddenDemoLeaseIds || []);
  const visibleDrift = drift.filter((lease) => !hidden.has(String(lease.backendId || lease.id || "")));
  return `<section class="demo-drift-panel">
    <div class="mini-head"><strong>Extra Test Assets</strong><span>${visibleDrift.length ? `${visibleDrift.length} visible test asset${visibleDrift.length === 1 ? "" : "s"}` : "No extra test assets"}</span></div>
    <p>${visibleDrift.length ? "These records are outside the curated customer scenarios. Hide them before a live walkthrough or reset the workspace." : "The visible portfolio matches the curated demo baseline."}</p>
    <div class="demo-drift-list">
      ${visibleDrift.slice(0, 6).map((lease) => `<div class="demo-drift-row">
        <div>
          <strong>${escapeHtml(lease.tenant || lease.id)}</strong>
          <span>${escapeHtml(`${lease.id || ""} | ${lease.property || "Unassigned"} | ${lease.status || "Draft"}`)}</span>
        </div>
        <button class="ghost small" data-hide-demo-lease="${escapeAttr(String(lease.backendId || lease.id || ""))}">Hide</button>
      </div>`).join("") || `<div class="demo-drift-empty">${icon("check")}Customer-facing asset list is clean.</div>`}
    </div>
  </section>`;
}

function demoFlowQuickLoadMarkup() {
  const flows = [
    { label: "Load Reviewer Flow", detail: "Draft with one fixable review exception.", scenario: "review_ready", iconName: "review", tone: "green" },
    { label: "Load Approver Flow", detail: "Controller-ready approval packet.", scenario: "pending_approval", iconName: "approval", tone: "orange" },
    { label: "Load Capitalization Flow", detail: "Asset treatment approver packet.", scenario: "amendment_approval", iconName: "change", tone: "amber" },
    { label: "Load Depreciation Flow", detail: "Depreciation governance and JE support.", scenario: "cam_reconciliation", iconName: "report", tone: "blue" },
  ];
  return `<section class="demo-flow-launcher">
    <div class="mini-head"><strong>Load a Clean Workflow</strong><span>Reset-safe scenario starts</span></div>
    <div class="demo-flow-grid">
      ${flows.map((flow) => `<button class="demo-flow-card ${escapeAttr(flow.tone)}" data-demo-scenario="${escapeAttr(flow.scenario)}">
        <span>${icon(flow.iconName)}</span>
        <strong>${escapeHtml(flow.label)}</strong>
        <small>${escapeHtml(flow.detail)}</small>
      </button>`).join("")}
    </div>
  </section>`;
}

function demoWalkthroughRecapMarkup(readiness) {
  const qa = readiness.qa_console || {};
  const scenes = presenterScenarioPath().map((key) => {
    const scenario = (state.demoScenarios.length ? state.demoScenarios : defaultDemoScenarios()).find((item) => item.key === key) || {};
    return {
      label: scenario.label || key.replaceAll("_", " "),
      detail: scenario.talk_track || scenario.story || "",
      key,
    };
  });
  return `<section class="demo-recap-panel">
    <div class="demo-recap-main">
      <span>${badge("Walkthrough Complete", "green")}</span>
      <h2>AssetLine customer story recap</h2>
      <p>Demo covered approval controls, capitalization review, depreciation governance, and the audit-ready asset record.</p>
      <div class="demo-recap-actions">
        <button class="primary small" data-action="resetStartGuidedDemo">${icon("refresh")}Reset & Replay</button>
        <button class="ghost small" data-action="downloadDemoLeaveBehind">${icon("export")}Export Leave-Behind</button>
        <button class="ghost small" data-action="closeDemoRecap">Close Recap</button>
      </div>
    </div>
    <div class="demo-recap-grid">
      ${scenes.map((scene, index) => `<button class="demo-recap-card" data-demo-scenario="${escapeAttr(scene.key)}">
        <span>${index + 1}</span>
        <strong>${escapeHtml(scene.label)}</strong>
        <small>${escapeHtml(scene.detail)}</small>
      </button>`).join("")}
    </div>
    <div class="demo-recap-proof">
      ${readinessStatusCard("QA Score", `${Number(qa.score || 0)}%`, `${Number(qa.passed || 0)}/${Number(qa.total || 0)} checks passed`, Number(qa.score || 0) >= 90 ? "green" : "amber")}
      ${readinessStatusCard("Core Scenes", `${scenes.length}/4`, "Approval, capitalization, depreciation, and locked record.", "green")}
      ${readinessStatusCard("Customer Artifacts", "Ready", "Leave-behind, script, workpapers, and record exports.", "green")}
    </div>
  </section>`;
}

function demoQaConsoleMarkup(readiness) {
  const consoleState = readiness.qa_console || demoQaConsoleFallback(readiness);
  const demoQa = state.demoQa || {};
  const tone = consoleState.status === "ready" ? "green" : consoleState.status === "blocked" ? "red" : "amber";
  const score = Number(consoleState.score || 0);
  const checks = consoleState.checks || [];
  const actions = consoleState.priority_actions || [];
  const focusScenarios = consoleState.focus_scenarios || [];
  const commands = consoleState.commands || Object.values(readiness.qa_checks || {}).map((item) => item.command).filter(Boolean);
  const compactReady = consoleState.status === "ready" && score >= 90;
  return `<section class="demo-qa-console ${tone}">
    <div class="demo-qa-score ${tone}">
      <span>QA Score</span>
      <strong>${score}%</strong>
      <small>${Number(consoleState.passed || 0)}/${Number(consoleState.total || checks.length || 0)} checks passed</small>
    </div>
    <div class="demo-qa-main">
      <div class="mini-head"><strong>Customer-Ready QA Console</strong>${badge(consoleState.headline || statusLabel(consoleState.status), tone)}</div>
      <p>${escapeHtml(consoleState.summary || "Review readiness signals before a customer walkthrough.")}</p>
      <div class="demo-qa-action-strip">
        <button class="ghost small" data-action="refreshDemoQaStatus">${icon("refresh")}Refresh QA Status</button>
        <button class="ghost small" data-action="resetDemoData">${icon("refresh")}Reset Workspace</button>
        <button class="ghost small" data-action="toggleCustomerMode">${state.customerMode ? "Customer Mode On" : "Turn On Customer Mode"}</button>
      </div>
    </div>
    <div class="demo-qa-priority">
      <div class="mini-head"><strong>Priority Actions</strong><span>${actions.length}</span></div>
      <div class="demo-qa-action-list">
        ${actions.map((item) => `<div class="demo-qa-action ${escapeAttr(item.severity || "medium")}">
          <span>${icon(item.severity === "low" ? "check" : item.severity === "high" ? "shield" : "warning")}</span>
          <div><strong>${escapeHtml(item.label || "")}</strong><small>${escapeHtml(item.detail || "")}</small></div>
        </div>`).join("")}
      </div>
    </div>
    ${compactReady ? `<div class="demo-qa-compact-proof">
      <span>${icon("check")}Backend, exports, scenarios, and walkthrough smoke checks passed.</span>
      <span>${icon("check")}${focusScenarios.filter((item) => item.ready).length}/${focusScenarios.length || 4} scenario spot checks ready.</span>
      <span>${icon("check")}Detailed QA commands are included in the export script.</span>
    </div>` : `<div class="demo-qa-checks">
      ${demoQaStatusMarkup(demoQa)}
      ${checks.slice(0, 7).map((item) => `<span class="${item.ok ? "ok" : "warn"}">${icon(item.ok ? "check" : "warning")}<strong>${escapeHtml(item.label || "")}</strong><small>${escapeHtml(item.detail || "")}</small></span>`).join("")}
    </div>
    <div class="demo-qa-focus">
      <div class="mini-head"><strong>Scenario Spot Checks</strong><span>${focusScenarios.filter((item) => item.ready).length}/${focusScenarios.length} ready</span></div>
      <div class="demo-qa-focus-grid">
        ${focusScenarios.map((scenario) => `<button class="demo-qa-scenario" data-demo-scenario="${escapeAttr(scenario.key || "")}">
          <strong>${escapeHtml((scenario.key || "").replaceAll("_", " "))}</strong>
          <small>${escapeHtml(`${scenario.lease_number || "No lease"}${scenario.status ? ` | ${scenario.status}` : ""}`)}</small>
        </button>`).join("")}
      </div>
    </div>
    <div class="readiness-command demo-qa-command">
      <span>Recommended QA commands</span>
      <code>${escapeHtml(commands.join("  |  ") || "python3 scripts/test_controls.py | node scripts/demo_smoke.mjs | node scripts/frontend_walkthrough_smoke.mjs")}</code>
    </div>`}
  </section>`;
}

function demoQaConsoleFallback(readiness) {
  const qaChecks = readiness.qa_checks || {};
  const checks = [
    { label: "Backend health", ok: Boolean(readiness.backend?.ok), detail: readiness.backend?.database_backend || "Backend readiness pending." },
    { label: "OpenAI configured", ok: Boolean(readiness.backend?.openai_configured), detail: readiness.backend?.openai_configured ? "Live extraction available." : "Demo fallback only." },
    { label: "Scenario data", ok: readiness.scenario_count === readiness.expected_scenario_count, detail: `${readiness.scenario_count || 0}/${readiness.expected_scenario_count || 0} scenarios ready.` },
    ...Object.values(qaChecks).map((item) => ({ label: item.name || "QA Check", ok: item.status === "passed", detail: item.updated_at || item.command || "" })),
  ];
  const passed = checks.filter((item) => item.ok).length;
  const score = checks.length ? Math.round((passed / checks.length) * 100) : 0;
  const actions = checks.filter((item) => !item.ok).map((item) => ({ label: item.label, detail: item.detail, severity: "medium" }));
  return {
    score,
    passed,
    total: checks.length,
    status: score >= 90 ? "ready" : score >= 70 ? "attention" : "blocked",
    headline: score >= 90 ? "Customer-ready" : "Review before customer demo",
    summary: score >= 90 ? "Core demo checks are ready." : "Run the priority actions below before presenting.",
    checks,
    priority_actions: actions.length ? actions : [{ label: "Walkthrough ready", detail: "Use the recommended customer path.", severity: "low" }],
    focus_scenarios: (readiness.scenarios || []).filter((item) => ["pending_approval", "amendment_approval", "cam_reconciliation", "approved_locked"].includes(item.key)),
  };
}

function demoQaStatusMarkup(demoQa = {}) {
  const status = demoQa.status || "not_run";
  const ok = status === "passed";
  const detail = demoQa.updated_at
    ? `${Number(demoQa.passed || 0)}/${Number(demoQa.total || 0)} checks passed | ${formatSmokeTimestamp(demoQa.updated_at)}`
    : demoQa.command || "python3 scripts/run_demo_qa.py --skip-browser";
  return `<span class="${ok ? "ok" : "warn"}">${icon(ok ? "check" : "warning")}<strong>One-click QA Runner</strong><small>${escapeHtml(demoQa.label || statusLabel(status))} | ${escapeHtml(detail)}</small></span>`;
}

function qaReadinessMarkup(checks) {
  const ordered = [
    checks.backend_controls || { name: "Backend Controls", status: "not_run", label: "Not run yet", command: "python3 scripts/test_controls.py" },
    checks.demo_smoke || { name: "API Demo Smoke", status: "not_run", label: "Not run yet", command: "node scripts/demo_smoke.mjs" },
    checks.frontend_walkthrough || { name: "Frontend Walkthrough", status: "not_run", label: "Not run yet", command: "node scripts/frontend_walkthrough_smoke.mjs" },
  ];
  const passed = ordered.filter((item) => item.status === "passed").length;
  return `<section class="qa-readiness-panel">
    <div class="mini-head"><strong>Walkthrough QA</strong><span>${passed}/${ordered.length} passed</span></div>
    <div class="qa-check-grid">
      ${ordered.map(qaCheckCard).join("")}
    </div>
  </section>`;
}

function qaCheckCard(item) {
  const status = item.status || "not_run";
  const tone = status === "passed" ? "green" : status === "failed" ? "red" : "amber";
  const detail = item.updated_at
    ? `${formatSmokeTimestamp(item.updated_at)}${item.duration_ms ? ` | ${(Number(item.duration_ms) / 1000).toFixed(1)}s` : ""}`
    : item.command || "";
  return `<div class="qa-check-card ${tone}">
    <div>
      ${badge(item.label || statusLabel(status), tone)}
      <strong>${escapeHtml(item.name || "QA Check")}</strong>
      <span>${escapeHtml(item.error || detail || "Run this check before a live walkthrough.")}</span>
    </div>
    <code>${escapeHtml(item.command || "")}</code>
  </div>`;
}

function paylineNav(active = "dashboard") {
  const visible = new Set(paylineRoleProfile().primaryViews);
  const items = [
    ["dashboard", "Dashboard", "payline"],
    ["intake", "Intake", "upload"],
    ["queue", "Invoice Queue", "checklist"],
    ["invoice", "Workspace", "lease"],
    ["approvals", "Approvals", "shield"],
    ["exceptions", "Exceptions", "warning"],
    ["vendors", "Vendors", "folder"],
    ["payments", "Payment Readiness", "export"],
    ["audit", "Audit Log", "journal"],
  ].filter(([key]) => visible.has(key) || active === key);
  return `<div class="payline-role-bar">
    <div><strong>${escapeHtml(paylineRoleProfile().label)}</strong><span>${escapeHtml(paylineRoleProfile().focus)}</span></div>
    <label class="field"><span>Pilot role</span><select data-payline-role>${paylineRoles.map((role) => `<option ${role === state.paylineRole ? "selected" : ""}>${escapeHtml(role)}</option>`).join("")}</select></label>
  </div>
  <nav class="payline-tabs" aria-label="PayLine navigation">
    ${items.map(([key, label, glyph]) => `<button class="${active === key ? "active" : ""}" data-view="${key === "dashboard" ? "payline" : `payline-${key}`}">${icon(glyph)}<span>${label}</span></button>`).join("")}
  </nav>`;
}

const paylineRoles = ["AP Clerk", "Property Accountant", "Controller", "Approver", "Read-only Reviewer"];

function paylineRoleProfile(role = state.paylineRole || "Property Accountant") {
  const profiles = {
    "AP Clerk": {
      label: "AP Clerk",
      focus: "Intake, queue triage, exception follow-up, and support collection.",
      primaryViews: ["dashboard", "intake", "queue", "invoice", "exceptions", "vendors", "audit"],
      canCode: true,
      canApprove: false,
      canMutate: true,
    },
    "Property Accountant": {
      label: "Property Accountant",
      focus: "Coding, property/entity review, matching, comments, and approval prep.",
      primaryViews: ["dashboard", "intake", "queue", "invoice", "exceptions", "vendors", "payments", "audit"],
      canCode: true,
      canApprove: false,
      canMutate: true,
    },
    Controller: {
      label: "Controller",
      focus: "Risk, aging, approval bottlenecks, payment readiness, and audit review.",
      primaryViews: ["dashboard", "queue", "invoice", "approvals", "exceptions", "payments", "audit"],
      canCode: true,
      canApprove: true,
      canMutate: true,
    },
    Approver: {
      label: "Approver",
      focus: "Fast invoice review, decision reason, support confidence, and approval actions.",
      primaryViews: ["dashboard", "invoice", "approvals", "audit"],
      canCode: false,
      canApprove: true,
      canMutate: true,
    },
    "Read-only Reviewer": {
      label: "Read-only Reviewer",
      focus: "Audit-friendly visibility without changing invoice workflow state.",
      primaryViews: ["dashboard", "queue", "invoice", "approvals", "exceptions", "payments", "audit"],
      canCode: false,
      canApprove: false,
      canMutate: false,
    },
  };
  return profiles[role] || profiles["Property Accountant"];
}

function paylineCanMutate() {
  return Boolean(paylineRoleProfile().canMutate);
}

function paylineCanCode() {
  return Boolean(paylineRoleProfile().canCode);
}

function paylineCanApprove() {
  return Boolean(paylineRoleProfile().canApprove);
}

function paylineRoleDisabledAttr(capability) {
  if (capability === "approve") return paylineCanApprove() ? "" : "disabled";
  if (capability === "code") return paylineCanCode() ? "" : "disabled";
  return paylineCanMutate() ? "" : "disabled";
}

function paylineRoleNotice(capability) {
  if (capability === "approve" && !paylineCanApprove()) return `<div class="payline-role-notice">Current role can review approval context but cannot approve, reject, or ask approval questions.</div>`;
  if (capability === "code" && !paylineCanCode()) return `<div class="payline-role-notice">Current role can inspect coding but cannot save coding changes.</div>`;
  if (!paylineCanMutate()) return `<div class="payline-role-notice">Read-only reviewer mode: workflow changes are disabled.</div>`;
  return "";
}

function paylineMetric(label, value, detail, tone = "blue") {
  return `<article class="metric ${tone}"><div>${icon("payline")}</div><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong><small>${escapeHtml(detail)}</small></article>`;
}

function paylineStatusTone(status) {
  if (/none|no po required/i.test(status)) return "blue";
  if (/ready|approved|matched/i.test(status)) return "green";
  if (/exception|missing|variance|hold|rejected/i.test(status)) return "orange";
  if (/approval|coding|review|question/i.test(status)) return "amber";
  return "blue";
}

function paylineInvoicesForState() {
  const overrides = state.paylineInvoiceOverrides || {};
  return [...paylineInvoices, ...(state.paylineScenarioInvoices || [])].map((invoice) => ({ ...invoice, ...(overrides[invoice.id] || {}) }));
}

function paylineInvoiceById(id) {
  return paylineInvoicesForState().find((invoice) => invoice.id === id) || paylineInvoicesForState()[0];
}

function paylineSelectedInvoice() {
  return paylineInvoiceById(state.selectedPaylineInvoiceId);
}

function paylineApprovalRoute(invoice) {
  if (invoice.amount >= 100000 || /owner approval/i.test(invoice.exception)) return "AP reviewer -> asset manager -> owner approval";
  if (/capex|construction/i.test(`${invoice.capex} ${invoice.gl}`)) return "AP reviewer -> project lead -> controller";
  if (/variance|allocation|duplicate|missing/i.test(`${invoice.exception} ${invoice.matchStatus} ${invoice.duplicateRisk}`)) return "AP reviewer -> controller";
  return "AP reviewer -> assigned property approver";
}

function paylineApprovalEvidencePrompt(invoice) {
  const signals = `${invoice.exception} ${invoice.matchStatus} ${invoice.gl} ${invoice.capex} ${invoice.amount}`;
  if (invoice.amount >= 100000 || /owner approval/i.test(signals)) return "Owner approval evidence required before payment readiness.";
  if (/capex|construction|retainage/i.test(signals)) return "Confirm project coding, support backup, and retainage treatment.";
  if (/duplicate|variance|missing/i.test(signals)) return "Resolve exception evidence or record conditional approval rationale.";
  return "Standard invoice support and coding review.";
}

function paylineApprovalDecisionNote(id, decision) {
  const note = String(state.paylineApprovalDecisionNotes?.[id] || "").trim();
  if (note) return note;
  if (decision === "reject") return "Rejected for AP follow-up before payment readiness.";
  if (decision === "question") return "Approver requested clarification before deciding.";
  return "Approved from PayLine approval workflow.";
}

function paylineMatchingDetails(invoice) {
  const match = String(invoice.matchStatus || "");
  const hasVariance = /variance|missing|required|review/i.test(`${match} ${invoice.exception}`);
  const threeWay = /3-way/i.test(match);
  const noPoRequired = /no po/i.test(match);
  return [
    { label: "PO match", status: noPoRequired ? "No PO required" : threeWay || /2-way|po|matched/i.test(match) ? "Matched" : "Needs review", detail: noPoRequired ? "Policy allows non-PO invoice." : `${invoice.projectCode || "Operating invoice"} support checked.` },
    { label: "Contract / agreement", status: /contract variance/i.test(match) ? "Variance" : /support attached|policy support|matched|no po/i.test(match) ? "Matched" : "Needs support", detail: invoice.exception === "Contract variance" ? "Amount exceeds agreement support." : "Agreement or vendor default reviewed." },
    { label: "Receipt / support", status: /missing|required/i.test(match) ? "Missing support" : /matched|attached|support/i.test(match) ? "Attached" : "Needs review", detail: hasVariance ? invoice.matchStatus : "Receipt/support is within MVP tolerance." },
    { label: threeWay ? "3-way status" : "2-way status", status: hasVariance ? "Exception" : "Matched", detail: hasVariance ? "Variance or missing support must be cleared before payment readiness." : "Invoice, coding, and support are aligned." },
  ];
}

function paylineVendorById(id) {
  return paylineVendors.find((vendor) => vendor.id === id) || paylineVendors[0];
}

function paylineVendorInvoiceStats(vendorName) {
  const invoices = paylineInvoicesForState().filter((invoice) => invoice.vendor === vendorName);
  return {
    count: invoices.length,
    total: invoices.reduce((sum, invoice) => sum + invoice.amount, 0),
    openExceptions: invoices.filter((invoice) => invoice.exception !== "None").length,
  };
}

function paylinePropertyProfile(name) {
  return paylineProperties.find((property) => property.name === name) || { type: propertyProfiles[name]?.type || "Portfolio", ownership: propertyProfiles[name]?.ownership || "", manager: propertyProfiles[name]?.manager || "" };
}

function paylineReadinessLabel(invoice) {
  if (invoice.paymentStatus === "Ready") return "Ready after approval controls";
  if (/hold|rejected/i.test(`${invoice.paymentStatus} ${invoice.status}`)) return "Held for AP follow-up";
  if (invoice.exception !== "None") return "Blocked by exception";
  if (/approval/i.test(invoice.status)) return "Waiting on approver";
  return "Coding and matching in progress";
}

function paylineDaysUntilDue(invoice) {
  const due = parseDate(invoice.dueDate);
  if (!due) return null;
  const now = new Date(2026, 4, 14);
  return Math.ceil((due - now) / 86400000);
}

function paylineDuePressure(invoice) {
  const days = paylineDaysUntilDue(invoice);
  if (days === null) return "Due date missing";
  if (days < 0) return `${Math.abs(days)} days overdue`;
  if (days === 0) return "Due today";
  if (days <= 5) return `${days} days until due`;
  return `Due in ${days} days`;
}

function paylineExceptionOwner(invoice) {
  if (/owner approval/i.test(invoice.exception)) return "Asset manager / ownership";
  if (/draw|lien|construction/i.test(`${invoice.exception} ${invoice.matchStatus}`)) return "Construction manager";
  if (/contract|allocation|duplicate|matter/i.test(`${invoice.exception} ${invoice.matchStatus}`)) return "Controller";
  if (/low confidence|missing/i.test(`${invoice.exception} ${invoice.matchStatus}`)) return "AP reviewer";
  return invoice.approver || "AP reviewer";
}

function paylineNextAction(invoice) {
  if (invoice.exception === "None" && invoice.paymentStatus === "Ready") return "Prepare export batch";
  if (/owner approval/i.test(invoice.exception)) return "Confirm owner approval evidence";
  if (/contract variance/i.test(invoice.exception)) return "Attach agreement support or approve variance";
  if (/allocation/i.test(invoice.exception)) return "Attach allocation schedule";
  if (/draw|lien|missing/i.test(`${invoice.exception} ${invoice.matchStatus}`)) return "Collect missing support";
  if (/duplicate/i.test(invoice.duplicateRisk)) return "Compare against prior invoice";
  if (/matter/i.test(invoice.exception)) return "Add matter code and recovery classification";
  if (/approval/i.test(invoice.status)) return "Await approver decision";
  return "Complete coding review";
}

function paylineReadinessBlocker(invoice) {
  if (invoice.paymentStatus === "Ready") return "No readiness blockers";
  if (invoice.exception !== "None") return invoice.exception;
  if (/missing|variance|required/i.test(invoice.matchStatus)) return invoice.matchStatus;
  if (/coding|matching/i.test(invoice.status)) return "Coding or matching incomplete";
  if (/approval/i.test(invoice.status)) return "Approval pending";
  return "AP review required";
}

function paylineCodingDraft(invoice) {
  return {
    property: invoice.property || "",
    entity: invoice.entity || "",
    gl: invoice.gl || "",
    servicePeriod: invoice.servicePeriod || "",
    projectCode: invoice.projectCode || "",
    capex: invoice.capex || "Opex",
    ...((state.paylineCodingDrafts || {})[invoice.id] || {}),
  };
}

function paylineCodingValidation(draft) {
  return ["property", "entity", "gl"].filter((key) => !String(draft[key] || "").trim());
}

function savePaylineCodingReview(id) {
  if (!paylineCanCode()) return;
  const invoice = paylineInvoiceById(id);
  const draft = paylineCodingDraft(invoice);
  const missing = paylineCodingValidation(draft);
  if (missing.length) {
    setState((current) => ({
      ...current,
      paylineCodingStatus: { ...(current.paylineCodingStatus || {}), [id]: `Missing ${missing.join(", ")}` },
    }));
    return;
  }
  const now = "May 14, 2026 7:45 PM";
  const actor = state.user || "PayLine User";
  setState((current) => ({
    ...current,
    paylineCodingStatus: { ...(current.paylineCodingStatus || {}), [id]: "Coding reviewed and saved" },
    paylineInvoiceOverrides: {
      ...(current.paylineInvoiceOverrides || {}),
      [id]: {
        ...((current.paylineInvoiceOverrides || {})[id] || {}),
        property: draft.property,
        entity: draft.entity,
        gl: draft.gl,
        servicePeriod: draft.servicePeriod,
        projectCode: draft.projectCode,
        capex: draft.capex,
        status: /coding/i.test(invoice.status) ? "Pending Approval" : invoice.status,
        audit: [[now, actor, "Coding review saved", `${draft.gl} | ${draft.property} | ${draft.entity} | ${draft.projectCode}`], ...invoice.audit],
        comments: invoice.comments,
      },
    },
  }));
  queueMicrotask(() => syncPaylineInvoiceToBackend(id, "coding_review"));
}

function paylineWorkflowStrip(invoice) {
  const steps = [
    ["Intake", invoice.confidence >= 85 ? "Complete" : "Review"],
    ["Coding", /coding/i.test(invoice.status) ? "In progress" : invoice.gl ? "Set" : "Missing"],
    ["Match", invoice.matchStatus],
    ["Approval", invoice.approvalStage],
    ["Readiness", paylineReadinessLabel(invoice)],
  ];
  return `<div class="payline-workflow-strip">
    ${steps.map(([label, value]) => `<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join("")}
  </div>`;
}

function fixtureToPaylineInvoice(fixture) {
  const index = (state.paylineScenarioInvoices || []).length + 1;
  const hasException = Array.isArray(fixture.expected_exception_flags) && fixture.expected_exception_flags.length > 0;
  const id = `PAY-T${String(index).padStart(3, "0")}`;
  const amount = Number(fixture.amount || 0);
  const match = String(fixture.expected_matching_result || "Review required");
  const approval = String(fixture.expected_approval_level || "AP reviewer");
  const exception = hasException
    ? fixture.expected_exception_flags.map((flag) => String(flag).replaceAll("_", " ")).join(", ")
    : /variance|missing|review/i.test(match)
      ? match
      : "None";
  const status = exception === "None" && /matched|no po/i.test(match) ? "Pending Approval" : "Exception";
  const projectCode = /construction|draw|roof|capex|asphalt/i.test(`${fixture.category} ${fixture.expected_coding}`) ? `${String(fixture.property || "PL").slice(0, 2).toUpperCase()}-CAPEX-26` : `${String(fixture.property || "PL").slice(0, 2).toUpperCase()}-OPS-26`;
  return {
    id,
    vendor: fixture.vendor,
    invoiceNumber: fixture.invoice_number,
    property: fixture.property,
    entity: fixture.entity,
    amount,
    invoiceDate: "05/14/2026",
    dueDate: fixture.due_date || "Due date missing",
    status,
    exception,
    gl: fixture.expected_coding || "AP review",
    servicePeriod: "Pilot fixture review",
    projectCode,
    capex: /capex|construction|roof|asphalt|ff&e/i.test(`${fixture.category} ${fixture.expected_coding}`) ? "Capex" : "Opex",
    approvalStage: approval,
    approver: /owner|asset/i.test(approval) ? "Mike Johnson" : /controller/i.test(approval) ? "Chris Lee" : "Sarah Smith",
    paymentStatus: status === "Pending Approval" ? "Not ready" : "Hold",
    matchStatus: match,
    confidence: paylineOcrFixtureScore(fixture)?.score || 82,
    duplicateRisk: /duplicate/i.test(exception) ? "High" : "Low",
    ai: {
      gl: fixture.expected_coding || "AP review",
      property: fixture.property,
      route: fixture.expected_workflow_path || "AP review",
      note: `Fixture import from ${fixture.category}; recommendation requires reviewer validation.`,
    },
    lineItems: [
      { description: `${fixture.category} invoice charge`, amount, gl: fixture.expected_coding || "AP review", variance: /variance|missing|review/i.test(match) ? "Needs support" : "Matched" },
    ],
    comments: [
      { user: "PayLine Pilot", text: `Fixture imported for operational pilot: ${fixture.category}.`, status: "Open" },
    ],
    audit: [
      ["May 14, 2026 7:35 PM", "PayLine Pilot", "Fixture invoice created", `${fixture.file_name} imported into PayLine workflow.`],
      ["May 14, 2026 7:35 PM", "PayLine AI", "OCR readiness scored", `${fixture.ocr_stress} scan scored ${paylineOcrFixtureScore(fixture)?.score || 82}%.`],
      ["May 14, 2026 7:36 PM", "PayLine Pilot", "Matching expectation loaded", `${match}; support files: ${(fixture.support_files || []).join(", ") || "none"}.`],
    ],
  };
}

function createPaylineFixtureInvoice() {
  if (!paylineCanMutate()) return;
  const fixture = selectedPaylineFixture();
  if (!fixture) return;
  const existing = (state.paylineScenarioInvoices || []).find((invoice) => invoice.invoiceNumber === fixture.invoice_number);
  const invoice = existing || fixtureToPaylineInvoice(fixture);
  setState((current) => ({
    ...current,
    paylineScenarioInvoices: existing ? current.paylineScenarioInvoices : [...(current.paylineScenarioInvoices || []), invoice],
    selectedPaylineInvoiceId: invoice.id,
    paylineFixtureStatus: `${invoice.id} created from ${fixture.invoice_number}`,
    view: "payline-invoice",
  }));
  queueMicrotask(() => syncPaylineInvoiceToBackend(invoice.id, existing ? "fixture_reopened" : "fixture_imported"));
}

function importPaylineScenario(index) {
  const nextIndex = Number(index) || 0;
  const fixture = state.paylineFixtureCatalog[nextIndex];
  if (!fixture) return;
  state.selectedPaylineFixtureIndex = nextIndex;
  createPaylineFixtureInvoice();
}

function updatePaylineScenarioReview(invoiceNumber, patch) {
  setState((current) => ({
    ...current,
    paylineScenarioReviews: {
      ...(current.paylineScenarioReviews || {}),
      [invoiceNumber]: { ...((current.paylineScenarioReviews || {})[invoiceNumber] || {}), ...patch },
    },
  }));
}

function updatePaylineInvoice(id, patch) {
  const current = paylineInvoiceById(id);
  setState((previous) => ({
    ...previous,
    selectedPaylineInvoiceId: id,
    paylineInvoiceOverrides: {
      ...(previous.paylineInvoiceOverrides || {}),
      [id]: {
        ...((previous.paylineInvoiceOverrides || {})[id] || {}),
        ...patch,
        audit: patch.audit || current.audit,
        comments: patch.comments || current.comments,
      },
    },
  }));
  queueMicrotask(() => syncPaylineInvoiceToBackend(id, "invoice_update"));
}

function recordPaylineApprovalDecision(id, decision, noteOverride = "") {
  if (!paylineCanApprove()) return;
  const invoice = paylineInvoiceById(id);
  const now = "May 14, 2026 6:55 PM";
  const actor = state.user || "PayLine User";
  const note = String(noteOverride || "").trim() || paylineApprovalDecisionNote(id, decision);
  if (decision === "approve") {
    updatePaylineInvoice(id, {
      status: "Ready for Payment",
      approvalStage: "Approved",
      paymentStatus: "Ready",
      exception: invoice.exception === "None" ? "None" : invoice.exception,
      audit: [[now, actor, "Approved", note], ...invoice.audit],
    });
    queueMicrotask(() => syncPaylineApprovalToBackend(id, decision, note));
    return;
  }
  if (decision === "reject") {
    updatePaylineInvoice(id, {
      status: "Rejected",
      approvalStage: "Rejected",
      paymentStatus: "Hold",
      exception: "Rejected",
      comments: [{ user: actor, text: note, status: "Open" }, ...invoice.comments],
      audit: [[now, actor, "Rejected", note], ...invoice.audit],
    });
    queueMicrotask(() => syncPaylineApprovalToBackend(id, decision, note));
    return;
  }
  updatePaylineInvoice(id, {
    status: "Question Asked",
    approvalStage: "Question pending",
    paymentStatus: "Hold",
    exception: invoice.exception === "None" ? "Approver question" : invoice.exception,
    comments: [{ user: actor, text: note, status: "Open" }, ...invoice.comments],
    audit: [[now, actor, "Question asked", note], ...invoice.audit],
  });
  queueMicrotask(() => syncPaylineApprovalToBackend(id, decision, note));
}

function addPaylineComment(id) {
  if (!paylineCanMutate()) return;
  const text = String(state.paylineCommentDraft || "").trim();
  if (!text) return;
  const invoice = paylineInvoiceById(id);
  const now = "May 14, 2026 7:05 PM";
  const actor = state.user || "PayLine User";
  setState((previous) => ({
    ...previous,
    selectedPaylineInvoiceId: id,
    paylineCommentDraft: "",
    paylineInvoiceOverrides: {
      ...(previous.paylineInvoiceOverrides || {}),
      [id]: {
        ...((previous.paylineInvoiceOverrides || {})[id] || {}),
        comments: [{ user: actor, text, status: /resolved/i.test(text) ? "Resolved" : "Open" }, ...invoice.comments],
        audit: [[now, actor, "Comment added", text], ...invoice.audit],
      },
    },
  }));
  queueMicrotask(() => {
    syncPaylineCommentToBackend(id, text, /resolved/i.test(text) ? "Resolved" : "Open");
    syncPaylineInvoiceToBackend(id, "comment_added");
  });
}

function recordPaylineSuiteHandoff(id, target) {
  if (!paylineCanMutate()) return;
  const invoice = paylineInvoiceById(id);
  const now = "May 14, 2026 7:15 PM";
  const actor = state.user || "PayLine User";
  const labels = {
    AssetLine: "AssetLine handoff queued for capex review.",
    LoanLine: "LoanLine handoff queued for construction draw support.",
    LeaseLine: "LeaseLine handoff queued for CAM or tenant recovery review.",
  };
  const notice = labels[target] || `${target} handoff queued.`;
  setState((previous) => ({
    ...previous,
    selectedPaylineInvoiceId: id,
    paylineIntegrationNotice: notice,
    paylineIntegrationNoticeInvoiceId: id,
    paylineInvoiceOverrides: {
      ...(previous.paylineInvoiceOverrides || {}),
      [id]: {
        ...((previous.paylineInvoiceOverrides || {})[id] || {}),
        audit: [[now, actor, `${target} handoff`, notice], ...invoice.audit],
      },
    },
  }));
}

function paylineInvoiceRows(invoices = paylineInvoicesForState()) {
  return invoices.map((invoice) => `<tr>
    <td><label class="payline-row-select"><input type="checkbox" data-payline-select="${escapeAttr(invoice.id)}" ${state.paylineSelectedInvoices.includes(invoice.id) ? "checked" : ""} /><button class="link-button" data-payline-open-invoice="${escapeAttr(invoice.id)}">${escapeHtml(invoice.id)}</button></label></td>
    <td><strong>${escapeHtml(invoice.vendor)}</strong><br><span>${escapeHtml(invoice.invoiceNumber)}</span></td>
    <td>${escapeHtml(invoice.property)}<br><span>${escapeHtml(invoice.entity)}</span></td>
    <td class="numeric-cell">${money(invoice.amount)}</td>
    <td>${escapeHtml(invoice.dueDate)}<br><span>${escapeHtml(paylineDuePressure(invoice))}</span></td>
    <td><span class="status-chip ${paylineStatusTone(invoice.status)}">${escapeHtml(invoice.status)}</span><br><span>${escapeHtml(paylineNextAction(invoice))}</span></td>
    <td><span class="status-chip ${paylineStatusTone(invoice.matchStatus)}">${escapeHtml(invoice.matchStatus)}</span></td>
    <td><span class="status-chip ${paylineStatusTone(invoice.exception)}">${escapeHtml(invoice.exception)}</span></td>
  </tr>`).join("");
}

function paylineFilteredInvoices() {
  const filters = state.paylineQueueFilters || {};
  const search = String(filters.search || "").trim().toLowerCase();
  const now = new Date(2026, 4, 14);
  return paylineInvoicesForState().filter((invoice) => {
    const haystack = [invoice.id, invoice.vendor, invoice.invoiceNumber, invoice.property, invoice.entity, invoice.status, invoice.exception, invoice.gl, invoice.matchStatus].join(" ").toLowerCase();
    if (search && !haystack.includes(search)) return false;
    if (filters.status && invoice.status !== filters.status) return false;
    if (filters.exception && invoice.exception !== filters.exception) return false;
    if (filters.property && invoice.property !== filters.property) return false;
    if (filters.vendor && invoice.vendor !== filters.vendor) return false;
    if (filters.due) {
      const due = parseDate(invoice.dueDate);
      if (filters.due === "overdue" && (!due || due >= now)) return false;
      if (filters.due === "week" && (!due || due < now || due > new Date(2026, 4, 21))) return false;
      if (filters.due === "month" && (!due || due < now || due > new Date(2026, 5, 13))) return false;
      if (filters.due === "missing" && due) return false;
    }
    return true;
  });
}

function paylineOptions(values, selected, emptyLabel) {
  return [`<option value="">${escapeHtml(emptyLabel)}</option>`, ...[...new Set(values.filter(Boolean))].sort().map((value) => `<option value="${escapeAttr(value)}" ${selected === value ? "selected" : ""}>${escapeHtml(value)}</option>`)].join("");
}

async function loadPaylineFixtureCatalog() {
  setState({ paylineFixtureStatus: "Loading fixture index..." });
  try {
    const response = await fetch("/test-data/invoices/payline_invoice_test_index.json", { cache: "no-store" });
    if (!response.ok) throw new Error(`Fixture index returned ${response.status}`);
    const payload = await response.json();
    setState({
      paylineFixtureCatalog: payload.invoices || [],
      selectedPaylineFixtureIndex: 0,
      paylineFixtureStatus: `${payload.count || payload.invoices?.length || 0} fixture invoices loaded`,
    });
  } catch (error) {
    setState({ paylineFixtureStatus: `Fixture index unavailable: ${error.message}` });
  }
}

function runPaylineExtractionPipeline(file) {
  if (!file) return null;
  const name = file.name || "uploaded-invoice";
  const fixture = state.paylineFixtureCatalog.find((item) => name.toLowerCase().includes(String(item.invoice_number || "").toLowerCase()) || name.toLowerCase().includes(String(item.file_name || "").toLowerCase()));
  const confidence = fixture ? (paylineOcrFixtureScore(fixture)?.score || 82) : /\.pdf$/i.test(name) ? 78 : 66;
  return {
    id: `EXT-${Date.now()}`,
    fileName: name,
    provider: "local-pilot-parser",
    status: confidence >= 80 ? "Review ready" : "Needs field review",
    confidence,
    createdAt: "May 14, 2026 7:55 PM",
    fields: {
      vendor: fixture?.vendor || "Review required",
      invoiceNumber: fixture?.invoice_number || "Review required",
      amount: fixture ? money(Number(fixture.amount || 0)) : "Review required",
      property: fixture?.property || "Review required",
      entity: fixture?.entity || "Review required",
      dueDate: fixture?.due_date || "Review required",
      gl: fixture?.expected_coding || "Review required",
    },
    audit: `Extraction run created with ${confidence}% confidence using provider abstraction.`,
  };
}

function paylineExtractionPipelinePanel() {
  const runs = state.paylineExtractionRuns || [];
  if (!runs.length) return `<div class="payline-empty-state"><strong>No extraction run yet.</strong><span>Select a PDF or image to create a structured extraction run for field review.</span></div>`;
  return `<div class="payline-stack">
    ${runs.slice(0, 3).map((run) => `<div class="payline-ocr-card">
      <div><span class="status-chip ${run.confidence >= 80 ? "green" : "amber"}">${escapeHtml(run.status)}</span><strong>${escapeHtml(run.fileName)}</strong><small>${escapeHtml(run.provider)} | ${run.confidence}% confidence | ${escapeHtml(run.createdAt)}</small></div>
      <div class="table-shell"><table><thead><tr><th>Field</th><th>Extracted value</th></tr></thead><tbody>
        ${Object.entries(run.fields || {}).map(([field, value]) => `<tr><td>${escapeHtml(field)}</td><td>${escapeHtml(String(value))}</td></tr>`).join("")}
      </tbody></table></div>
      <div class="payline-summary-row"><strong>Extraction audit</strong><span>${escapeHtml(run.audit)}</span></div>
    </div>`).join("")}
  </div>`;
}

function selectedPaylineFixture() {
  return state.paylineFixtureCatalog[state.selectedPaylineFixtureIndex] || null;
}

function paylineFixtureOptions() {
  return state.paylineFixtureCatalog.map((item, index) => `<option value="${index}" ${index === state.selectedPaylineFixtureIndex ? "selected" : ""}>${escapeHtml(`${item.invoice_number} | ${item.vendor} | ${item.category}`)}</option>`).join("");
}

function paylineFixtureDetail(fixture) {
  if (!fixture) return `<div class="payline-empty-state"><strong>No fixture selected.</strong><span>Load the synthetic invoice index to inspect expected workflow outcomes.</span></div>`;
  const flags = Array.isArray(fixture.expected_exception_flags) ? fixture.expected_exception_flags.join(", ") || "None" : String(fixture.expected_exception_flags || "None");
  const support = Array.isArray(fixture.support_files) ? fixture.support_files.join(", ") || "None" : String(fixture.support_files || "None");
  return `<div class="payline-fixture-detail">
    <div class="payline-summary-row"><strong>${escapeHtml(fixture.vendor)}</strong><span>${escapeHtml(fixture.invoice_number)} | ${escapeHtml(fixture.category)} | ${money(Number(fixture.amount || 0))}</span></div>
    <div class="payline-summary-row"><strong>Property / entity</strong><span>${escapeHtml(fixture.property)} | ${escapeHtml(fixture.entity)}</span></div>
    <div class="payline-summary-row"><strong>Expected coding</strong><span>${escapeHtml(fixture.expected_coding)} | ${escapeHtml(fixture.expected_workflow_path)}</span></div>
    <div class="payline-summary-row"><strong>Approval / matching</strong><span>${escapeHtml(fixture.expected_approval_level)} | ${escapeHtml(fixture.expected_matching_result)}</span></div>
    <div class="payline-summary-row"><strong>OCR stress / exceptions</strong><span>${escapeHtml(fixture.ocr_stress)} | ${escapeHtml(flags)}</span></div>
    <div class="payline-summary-row"><strong>Files</strong><span>${escapeHtml(fixture.file_name)} | ${escapeHtml(fixture.scan_file)} | Support: ${escapeHtml(support)}</span></div>
  </div>`;
}

function paylineOcrFixtureScore(fixture) {
  if (!fixture) return null;
  const stress = String(fixture.ocr_stress || "clean");
  const penalties = {
    clean: 0,
    skewed: 18,
    noisy: 24,
    low_contrast: 30,
    cropped: 34,
    blurry: 28,
    rotated: 22,
    dense: 26,
  };
  const exceptionPenalty = Array.isArray(fixture.expected_exception_flags) ? Math.min(16, fixture.expected_exception_flags.length * 4) : 0;
  const score = Math.max(45, 96 - (penalties[stress] || 12) - exceptionPenalty);
  return {
    score,
    status: score >= 85 ? "Extraction review ready" : score >= 70 ? "Reviewer validation required" : "OCR risk - manual review",
    tone: score >= 85 ? "green" : score >= 70 ? "amber" : "orange",
    warning: stress === "clean" ? "Clean digital invoice should parse reliably." : `${stress.replaceAll("_", " ")} scan may miss fields or tables.`,
  };
}

function paylineOcrScorecard(fixture) {
  if (!fixture) return "";
  const qa = paylineOcrFixtureScore(fixture);
  const fields = [
    ["Vendor", fixture.vendor, qa.score >= 80 ? 96 : 78],
    ["Invoice number", fixture.invoice_number, qa.score >= 75 ? 94 : 72],
    ["Amount", money(Number(fixture.amount || 0)), qa.score >= 70 ? 91 : 66],
    ["Property", fixture.property, qa.score >= 78 ? 90 : 68],
    ["Line items", `${fixture.category} detail`, qa.score >= 85 ? 88 : 61],
  ];
  return `<div class="payline-ocr-card">
    <div><span class="status-chip ${qa.tone}">${escapeHtml(qa.status)}</span><strong>${qa.score}% OCR readiness</strong><small>${escapeHtml(qa.warning)}</small></div>
    <div class="table-shell"><table><thead><tr><th>Field</th><th>Expected value</th><th>Mock confidence</th></tr></thead><tbody>
      ${fields.map(([label, value, confidence]) => `<tr><td>${escapeHtml(label)}</td><td>${escapeHtml(String(value))}</td><td><span class="status-chip ${paylineStatusTone(confidence >= 85 ? "ready" : "review")}">${confidence}%</span></td></tr>`).join("")}
    </tbody></table></div>
  </div>`;
}

function paylineFixtureMatchTone(result) {
  const value = String(result || "").toLowerCase();
  if (value.includes("matched") || value.includes("ok")) return "green";
  if (value.includes("variance") || value.includes("partial")) return "amber";
  if (value.includes("missing") || value.includes("blocked")) return "orange";
  return "blue";
}

function paylineFixtureSupportLinks(fixture) {
  const files = Array.isArray(fixture?.support_files) ? fixture.support_files : [];
  if (!files.length) return `<span class="muted">No support documents associated.</span>`;
  return files.map((file) => `<a class="ghost small" href="/test-data/invoices/${escapeAttr(file)}" target="_blank" rel="noreferrer">${icon("review")}${escapeHtml(file)}</a>`).join("");
}

function paylineFixtureMatchingCard(fixture) {
  if (!fixture) return "";
  const match = String(fixture.expected_matching_result || "Review required");
  const flags = Array.isArray(fixture.expected_exception_flags) ? fixture.expected_exception_flags : [];
  const supportCount = Array.isArray(fixture.support_files) ? fixture.support_files.length : 0;
  const hasVariance = /variance|partial|missing|blocked|review/i.test(match) || flags.some((flag) => /variance|missing|support|po|receipt|retainage|duplicate/i.test(flag));
  const decision = state.paylineFixtureMatchDecisions?.[fixture.invoice_number] || (hasVariance ? "Needs AP review" : "Support associated");
  const twoWay = /po|contract|agreement|work order/i.test(paylineFixtureSupportLinks(fixture)) ? match : supportCount ? "Support linked for reviewer validation" : "No PO or contract support";
  const threeWay = /receipt|draw|statement/i.test(paylineFixtureSupportLinks(fixture)) ? "Receipt/draw support available" : "3-way support not required or not present";
  const variance = hasVariance ? flags.join(", ") || match : "No variance expected";
  return `<div class="payline-matching-card">
    <div class="panel-head"><div><h3>Support Matching QA</h3><span>Fixture documents are linked for PO, contract, receipt, draw, and statement validation.</span></div><span class="status-chip ${paylineFixtureMatchTone(match)}">${escapeHtml(match)}</span></div>
    <div class="payline-support-links">${paylineFixtureSupportLinks(fixture)}</div>
    <div class="table-shell"><table><thead><tr><th>Check</th><th>Expected outcome</th><th>Reviewer action</th></tr></thead><tbody>
      <tr><td>2-way match</td><td>${escapeHtml(twoWay)}</td><td>${supportCount ? "Compare invoice to PO/contract/work order." : "Request missing support."}</td></tr>
      <tr><td>3-way match</td><td>${escapeHtml(threeWay)}</td><td>${/receipt|draw/i.test(threeWay) ? "Confirm receipt or draw backup before readiness." : "Confirm not required for this invoice."}</td></tr>
      <tr><td>Variance / exception</td><td>${escapeHtml(variance)}</td><td>${hasVariance ? "Resolve or escalate before payment readiness." : "No blocker expected."}</td></tr>
    </tbody></table></div>
    <div class="payline-summary-row"><strong>Resolution state</strong><span>${escapeHtml(decision)}</span></div>
    <div class="payline-suite-actions">
      <button class="ghost small" data-payline-fixture-match="resolve" data-payline-fixture-invoice="${escapeAttr(fixture.invoice_number)}">${icon("check")}Mark support reviewed</button>
      <button class="ghost small" data-payline-fixture-match="escalate" data-payline-fixture-invoice="${escapeAttr(fixture.invoice_number)}">${icon("warning")}Escalate variance</button>
    </div>
  </div>`;
}

function paylineScenarioReviewConsole() {
  if (!state.paylineFixtureCatalog.length) return "";
  const reviews = state.paylineScenarioReviews || {};
  const complete = state.paylineFixtureCatalog.filter((fixture) => reviews[fixture.invoice_number]?.status && reviews[fixture.invoice_number]?.status !== "Not Run").length;
  return `<article class="panel payline-stack">
    <div class="panel-head"><div><h2>Operational Scenario Review</h2><span>${complete}/${state.paylineFixtureCatalog.length} fixture scenarios reviewed across AP, accounting, matching, approval, readiness, and audit workflows.</span></div><span class="status-chip blue">Pilot coverage</span></div>
    <div class="table-shell"><table><thead><tr><th>Scenario</th><th>Expected path</th><th>Risk</th><th>Status</th><th>Note</th><th>Action</th></tr></thead><tbody>
      ${state.paylineFixtureCatalog.map((fixture, index) => {
        const review = reviews[fixture.invoice_number] || {};
        const flags = Array.isArray(fixture.expected_exception_flags) ? fixture.expected_exception_flags.join(", ") || "None" : "None";
        return `<tr>
          <td><strong>${escapeHtml(fixture.category)}</strong><br><span>${escapeHtml(fixture.vendor)} | ${escapeHtml(fixture.invoice_number)}</span></td>
          <td>${escapeHtml(fixture.expected_workflow_path)}<br><span>${escapeHtml(fixture.expected_approval_level)}</span></td>
          <td>${escapeHtml(fixture.ocr_stress)} | ${escapeHtml(flags)}</td>
          <td><select data-payline-scenario-status="${escapeAttr(fixture.invoice_number)}">${["Not Run", "Passed", "Needs Follow-up", "Blocked"].map((status) => `<option ${status === (review.status || "Not Run") ? "selected" : ""}>${status}</option>`).join("")}</select></td>
          <td><textarea data-payline-scenario-note="${escapeAttr(fixture.invoice_number)}" placeholder="Operational finding or reviewer note">${escapeHtml(review.note || "")}</textarea></td>
          <td><button class="ghost small" data-payline-scenario-import="${index}" ${paylineRoleDisabledAttr("mutate")}>${icon("plus")}Import</button></td>
        </tr>`;
      }).join("")}
    </tbody></table></div>
  </article>`;
}

function paylineDashboardRiskPanel(invoices) {
  const blockers = invoices
    .filter((invoice) => paylineReadinessBlocker(invoice) !== "No readiness blockers")
    .sort((a, b) => (paylineDaysUntilDue(a) ?? 999) - (paylineDaysUntilDue(b) ?? 999))
    .slice(0, 6);
  const exposure = blockers.reduce((sum, invoice) => sum + Number(invoice.amount || 0), 0);
  return `<article class="panel payline-stack">
    <div class="panel-head"><div><h2>Controller Risk Story</h2><span>${money(exposure)} blocked or aging; top items shown by due pressure.</span></div><span class="status-chip amber">Close risk</span></div>
    ${blockers.map((invoice) => `<div class="payline-summary-row"><strong><button class="link-button" data-payline-open-invoice="${escapeAttr(invoice.id)}">${escapeHtml(invoice.id)}</button> | ${escapeHtml(invoice.vendor)}</strong><span>${escapeHtml(paylineReadinessBlocker(invoice))} | ${escapeHtml(paylineNextAction(invoice))} | ${escapeHtml(paylineDuePressure(invoice))} | Owner: ${escapeHtml(paylineExceptionOwner(invoice))}</span></div>`).join("") || `<div class="payline-empty-state"><strong>No close-risk blockers.</strong><span>Ready invoices can be prepared for export review.</span></div>`}
  </article>`;
}

function paylineMobileApprovalCard(invoice) {
  return `<section class="payline-mobile-approval-card">
    <div>
      <span>Mobile approver review</span>
      <strong>${escapeHtml(invoice.vendor)} | ${money(invoice.amount)}</strong>
      <small>${escapeHtml(invoice.id)} | Due ${escapeHtml(invoice.dueDate)} | ${escapeHtml(paylineDuePressure(invoice))}</small>
    </div>
    <div class="payline-mobile-approval-facts">
      <span>${escapeHtml(paylineReadinessBlocker(invoice))}</span>
      <span>${escapeHtml(invoice.matchStatus)}</span>
      <span>${escapeHtml(paylineApprovalEvidencePrompt(invoice))}</span>
    </div>
    <label class="field"><span>Decision reason</span><textarea data-payline-approval-note="${escapeAttr(invoice.id)}" placeholder="Reason, condition, or question">${escapeHtml(state.paylineApprovalDecisionNotes?.[invoice.id] || "")}</textarea></label>
    <div>
      <button class="primary small" data-payline-decision="approve" data-payline-invoice="${escapeAttr(invoice.id)}" ${paylineRoleDisabledAttr("approve")}>${icon("check")}Approve</button>
      <button class="ghost small" data-payline-decision="question" data-payline-invoice="${escapeAttr(invoice.id)}" ${paylineRoleDisabledAttr("approve")}>${icon("review")}Ask</button>
      <button class="ghost small" data-payline-decision="reject" data-payline-invoice="${escapeAttr(invoice.id)}" ${paylineRoleDisabledAttr("approve")}>${icon("warning")}Reject</button>
    </div>
  </section>`;
}

function paylineDashboardView() {
  const invoices = paylineInvoicesForState();
  const total = invoices.reduce((sum, invoice) => sum + invoice.amount, 0);
  const exceptions = invoices.filter((invoice) => invoice.exception !== "None").length;
  const ready = invoices.filter((invoice) => invoice.paymentStatus === "Ready").length;
  const approvalAmount = invoices
    .filter((invoice) => /approval/i.test(invoice.status))
    .reduce((sum, invoice) => sum + invoice.amount, 0);
  const actions = `<button class="primary small" data-view="payline-intake">${icon("upload")}Intake Invoice</button><button class="ghost small" data-view="payline-queue">${icon("checklist")}Open Queue</button>`;
  return `${topbar("PayLine", "Procure-to-pay and invoice approvals for real estate AP teams.", actions)}
    ${paylineNav("dashboard")}
    <section class="payline-layout">
      <div class="metric-grid payline-metrics">
        ${paylineMetric("Open invoices", String(invoices.length), `${money(total)} in review`, "blue")}
        ${paylineMetric("Pending approval", money(approvalAmount), "Awaiting decision", "amber")}
        ${paylineMetric("Exceptions", String(exceptions), "Need AP follow-up", "orange")}
        ${paylineMetric("Ready for payment", String(ready), "Payment file prep only", "green")}
      </div>
      <section class="payline-dashboard-grid">
        ${paylineDashboardRiskPanel(invoices)}
        <article class="panel">
          <div class="panel-head"><div><h2>Invoice Queue Summary</h2><span>Status, exception, and readiness view.</span></div></div>
          <div class="table-shell"><table><thead><tr><th>Invoice</th><th>Vendor</th><th>Property / Entity</th><th>Amount</th><th>Due</th><th>Status</th><th>Match</th><th>Exception</th></tr></thead><tbody>${paylineInvoiceRows()}</tbody></table></div>
        </article>
        <article class="panel payline-stack">
          <div class="panel-head"><div><h2>Approval Bottlenecks</h2><span>Approver, stage, and due-date pressure.</span></div></div>
          ${invoices.map((invoice) => `<div class="payline-summary-row"><strong>${escapeHtml(invoice.approver)}</strong><span>${escapeHtml(invoice.id)} | ${escapeHtml(invoice.approvalStage)} | ${escapeHtml(invoice.dueDate)}</span></div>`).join("")}
        </article>
        <article class="panel payline-stack">
          <div class="panel-head"><div><h2>Property / Vendor Aging</h2><span>Exposure by operating location and vendor.</span></div></div>
          ${paylineProperties.map((property) => {
            const rows = invoices.filter((invoice) => invoice.property === property.name);
            const amount = rows.reduce((sum, invoice) => sum + invoice.amount, 0);
            return `<div class="payline-summary-row"><strong>${escapeHtml(property.name)}</strong><span>${escapeHtml(property.type)} | ${rows.length} invoices | ${money(amount)} | ${escapeHtml(property.entity)}</span></div>`;
          }).join("")}
        </article>
      </section>
    </section>`;
}

function paylineIntakeView() {
  const fixture = selectedPaylineFixture();
  const uploaded = state.paylineUploadedFixture;
  return `${topbar("PayLine Intake", "Capture invoices from upload, manual entry, or mocked email intake.")}
    ${paylineNav("intake")}
    <section class="payline-dashboard-grid">
      <article class="panel payline-upload">
        <div>${icon("upload")}</div>
        <h2>Upload invoice or support</h2>
        <p>Drag and drop area for invoice PDFs, images, and support. OCR results are represented with pilot sample data.</p>
        <label class="primary small payline-file-button">${icon("plus")}Select File<input id="payline-fixture-file" type="file" accept=".pdf,.png,.jpg,.jpeg" /></label>
        ${uploaded ? `<div class="payline-summary-row"><strong>${escapeHtml(uploaded.name)}</strong><span>${escapeHtml(uploaded.type || "document")} | ${(uploaded.size / 1024).toFixed(1)} KB | Local QA upload</span></div>` : ""}
      </article>
      <article class="panel payline-stack">
        <div class="panel-head"><div><h2>Invoice Test Lab</h2><span>Synthetic corpus for OCR, coding, matching, and approval QA.</span></div><button class="ghost small" data-action="loadPaylineFixtures">${icon("refresh")}Load index</button></div>
        <div class="payline-summary-row"><strong>Fixture index</strong><span>${escapeHtml(state.paylineFixtureStatus)}</span></div>
        <label class="field"><span>Fixture case</span><select data-payline-fixture-select ${state.paylineFixtureCatalog.length ? "" : "disabled"}>${paylineFixtureOptions()}</select></label>
        ${paylineFixtureDetail(fixture)}
        ${paylineOcrScorecard(fixture)}
        ${paylineFixtureMatchingCard(fixture)}
        ${fixture ? `<div class="payline-suite-actions"><button class="primary small" data-action="createPaylineFixtureInvoice" ${paylineRoleDisabledAttr("mutate")}>${icon("plus")}Create review case</button><a class="ghost small" href="/test-data/invoices/${escapeAttr(fixture.file_name)}" target="_blank" rel="noreferrer">${icon("export")}Open PDF</a><a class="ghost small" href="/test-data/invoices/${escapeAttr(fixture.scan_file)}" target="_blank" rel="noreferrer">${icon("review")}Open scan</a></div>` : ""}
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Manual Entry Fallback</h2><span>Use when extraction is unavailable.</span></div></div>
        <div class="payline-form-grid">
          <label class="field"><span>Vendor</span><input value="Brightline Electrical" /></label>
          <label class="field"><span>Invoice #</span><input value="BE-44218" /></label>
          <label class="field"><span>Amount</span><input value="$18,450.00" /></label>
          <label class="field"><span>Property / Entity</span><select><option>Greenwood Plaza</option></select></label>
        </div>
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Email Intake Queue</h2><span>Sample AP inbox with extraction status.</span></div></div>
        <div class="table-shell"><table><thead><tr><th>Sender</th><th>Attachment</th><th>Received</th><th>Extraction</th></tr></thead><tbody>
          <tr><td>ap@brightline.example</td><td>BE-44218.pdf</td><td>May 14</td><td><span class="status-chip amber">Low confidence</span></td></tr>
          <tr><td>billing@northstar.example</td><td>NS-88102.pdf</td><td>May 13</td><td><span class="status-chip green">Complete</span></td></tr>
        </tbody></table></div>
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Extracted Fields</h2><span>Confidence scores require user review.</span></div></div>
        <div class="payline-field-list">
          ${["Vendor: Brightline Electrical | 97%", "Invoice number: BE-44218 | 93%", "Property: Greenwood Plaza | 72%", "Service period: missing | 0%"].map((item) => `<div><strong>${escapeHtml(item.split("|")[0])}</strong><span>${escapeHtml(item.split("|")[1].trim())}</span></div>`).join("")}
        </div>
      </article>
      <article class="panel">
        <div class="panel-head"><div><h2>Extraction Pipeline</h2><span>Provider-agnostic OCR/AI run state for uploaded invoice review.</span></div><span class="status-chip blue">Pilot parser</span></div>
        ${paylineExtractionPipelinePanel()}
      </article>
      ${paylineScenarioReviewConsole()}
    </section>`;
}

function paylineQueueView() {
  const filters = state.paylineQueueFilters || {};
  const invoices = paylineFilteredInvoices();
  const renderedInvoices = invoices.slice(0, 50);
  const allInvoices = paylineInvoicesForState();
  const selectedCount = state.paylineSelectedInvoices.length;
  return `${topbar("PayLine Invoice Queue", "Search, filter, prioritize, and route invoices without leaving the AP queue.")}
    ${paylineNav("queue")}
    <section class="panel payline-queue">
      <div class="payline-filter-bar">
        <label class="field"><span>Search</span><input data-payline-filter="search" value="${escapeAttr(filters.search || "")}" placeholder="Vendor, invoice, property, status" /></label>
        <label class="field"><span>Status</span><select data-payline-filter="status">${paylineOptions(allInvoices.map((invoice) => invoice.status), filters.status, "All statuses")}</select></label>
        <label class="field"><span>Exception</span><select data-payline-filter="exception">${paylineOptions(allInvoices.map((invoice) => invoice.exception), filters.exception, "All exceptions")}</select></label>
        <label class="field"><span>Due date</span><select data-payline-filter="due">
          <option value="">All due dates</option>
          <option value="overdue" ${filters.due === "overdue" ? "selected" : ""}>Overdue</option>
          <option value="week" ${filters.due === "week" ? "selected" : ""}>Due this week</option>
          <option value="month" ${filters.due === "month" ? "selected" : ""}>Due next 30 days</option>
          <option value="missing" ${filters.due === "missing" ? "selected" : ""}>No due date</option>
        </select></label>
        <label class="field"><span>Property</span><select data-payline-filter="property">${paylineOptions(allInvoices.map((invoice) => invoice.property), filters.property, "All properties")}</select></label>
        <label class="field"><span>Vendor</span><select data-payline-filter="vendor">${paylineOptions(allInvoices.map((invoice) => invoice.vendor), filters.vendor, "All vendors")}</select></label>
        <button class="ghost small" data-action="clearPaylineFilters">${icon("refresh")}Clear</button>
      </div>
      <div class="payline-bulk-bar">
        <span>${invoices.length} visible invoice${invoices.length === 1 ? "" : "s"} | ${selectedCount} selected | rendering ${renderedInvoices.length} for smooth pilot review</span>
        <div>
          <button class="ghost small" ${selectedCount ? "" : "disabled"}>${icon("approval")}Assign</button>
          <button class="ghost small" ${selectedCount ? "" : "disabled"}>${icon("check")}Mark reviewed</button>
          <button class="ghost small" ${selectedCount ? "" : "disabled"}>${icon("export")}Prepare export</button>
        </div>
      </div>
      <div class="table-shell payline-table-shell"><table><thead><tr><th>Invoice</th><th>Vendor</th><th>Property / Entity</th><th>Amount</th><th>Due</th><th>Status</th><th>Match</th><th>Exception</th></tr></thead><tbody>${renderedInvoices.length ? paylineInvoiceRows(renderedInvoices) : `<tr><td colspan="8"><div class="payline-empty-state"><strong>No invoices match these filters.</strong><span>Clear filters or start a new intake item to keep the AP queue moving.</span><button class="ghost small" data-action="clearPaylineFilters">${icon("refresh")}Clear filters</button></div></td></tr>`}</tbody></table></div>
    </section>`;
}

function paylineInvoiceWorkspaceView() {
  const invoice = paylineSelectedInvoice();
  const property = paylinePropertyProfile(invoice.property);
  const codingDraft = paylineCodingDraft(invoice);
  const codingMissing = paylineCodingValidation(codingDraft);
  const codingStatus = state.paylineCodingStatus?.[invoice.id] || (codingMissing.length ? `Missing ${codingMissing.join(", ")}` : "Ready to save coding review");
  return `${topbar(`PayLine ${invoice.id}`, `${invoice.vendor} invoice workspace centered on coding, matching, approval, and audit.`, `<button class="primary small" data-payline-decision="approve" data-payline-invoice="${escapeAttr(invoice.id)}" ${paylineRoleDisabledAttr("approve")}>${icon("check")}Approve</button><button class="ghost small" data-payline-decision="question" data-payline-invoice="${escapeAttr(invoice.id)}" ${paylineRoleDisabledAttr("approve")}>${icon("review")}Ask Question</button>`)}
    ${paylineNav("invoice")}
    ${paylineWorkflowStrip(invoice)}
    <section class="payline-action-strip">
      <div><span>Next action</span><strong>${escapeHtml(paylineNextAction(invoice))}</strong></div>
      <div><span>Readiness blocker</span><strong>${escapeHtml(paylineReadinessBlocker(invoice))}</strong></div>
      <div><span>Due pressure</span><strong>${escapeHtml(paylineDuePressure(invoice))}</strong></div>
      <div><span>Owner</span><strong>${escapeHtml(paylineExceptionOwner(invoice))}</strong></div>
    </section>
    ${paylineMobileApprovalCard(invoice)}
    <section class="payline-workspace">
      <aside class="panel payline-preview">
        <div class="panel-head"><div><h2>Invoice Preview</h2><span>${escapeHtml(invoice.invoiceNumber)} | ${money(invoice.amount)}</span></div></div>
        <div class="payline-document">
          <strong>${escapeHtml(invoice.vendor)}</strong>
          <span>Invoice ${escapeHtml(invoice.invoiceNumber)}</span>
          <b>${money(invoice.amount)}</b>
          <small>Invoice image preview sample</small>
        </div>
        <div class="payline-field-list">
          <div><strong>Confidence</strong><span>${invoice.confidence}%</span></div>
          <div><strong>Duplicate risk</strong><span>${escapeHtml(invoice.duplicateRisk)}</span></div>
          <div><strong>Match</strong><span>${escapeHtml(invoice.matchStatus)}</span></div>
        </div>
      </aside>
      <main class="payline-center">
        <article class="panel">
          <div class="panel-head"><div><h2>Extracted Field Review</h2><span>Review low-confidence values before approval.</span></div><span class="status-chip amber">Requires review</span></div>
          <div class="payline-form-grid">
            <label class="field"><span>Vendor</span><input value="${escapeAttr(invoice.vendor)}" /></label>
            <label class="field"><span>Invoice Number</span><input value="${escapeAttr(invoice.invoiceNumber)}" /></label>
            <label class="field"><span>Invoice Date</span><input value="${escapeAttr(invoice.invoiceDate)}" /></label>
            <label class="field"><span>Due Date</span><input value="${escapeAttr(invoice.dueDate)}" /></label>
          </div>
        </article>
        <article class="panel">
          <div class="panel-head"><div><h2>Coding</h2><span>Real estate-specific coding and AI suggestions.</span></div><span class="status-chip ${codingMissing.length ? "amber" : "green"}">${escapeHtml(codingStatus)}</span></div>
          <div class="payline-form-grid">
            <label class="field"><span>Property</span><input data-payline-coding-field="property" data-payline-coding-invoice="${escapeAttr(invoice.id)}" value="${escapeAttr(codingDraft.property)}" /></label>
            <label class="field"><span>Legal Entity</span><input data-payline-coding-field="entity" data-payline-coding-invoice="${escapeAttr(invoice.id)}" value="${escapeAttr(codingDraft.entity)}" /></label>
            <label class="field"><span>Portfolio Type</span><input value="${escapeAttr(property.type)}" /></label>
            <label class="field"><span>Ownership</span><input value="${escapeAttr(property.ownership)}" /></label>
            <label class="field"><span>GL Account</span><input data-payline-coding-field="gl" data-payline-coding-invoice="${escapeAttr(invoice.id)}" value="${escapeAttr(codingDraft.gl)}" /></label>
            <label class="field"><span>Service Period</span><input data-payline-coding-field="servicePeriod" data-payline-coding-invoice="${escapeAttr(invoice.id)}" value="${escapeAttr(codingDraft.servicePeriod)}" /></label>
            <label class="field"><span>Project / Job</span><input data-payline-coding-field="projectCode" data-payline-coding-invoice="${escapeAttr(invoice.id)}" value="${escapeAttr(codingDraft.projectCode)}" /></label>
            <label class="field"><span>Capex / Opex</span><select data-payline-coding-field="capex" data-payline-coding-invoice="${escapeAttr(invoice.id)}"><option ${codingDraft.capex === "Opex" ? "selected" : ""}>Opex</option><option ${codingDraft.capex === "Capex" ? "selected" : ""}>Capex</option></select></label>
          </div>
          <div class="payline-suite-actions"><button class="primary small" data-action="savePaylineCoding" data-payline-invoice="${escapeAttr(invoice.id)}" ${paylineRoleDisabledAttr("code")}>${icon("check")}Save coding review</button><span class="muted">${escapeHtml(codingMissing.length ? "Required fields: property, legal entity, GL account." : "Saving writes an audit event for controller review.")}</span></div>
          ${paylineRoleNotice("code")}
          <div class="payline-ai-note"><strong>AI recommendation requires user review.</strong><span>${escapeHtml(invoice.ai.note)} Recommended GL: ${escapeHtml(invoice.ai.gl)}. Route: ${escapeHtml(invoice.ai.route)}.</span></div>
        </article>
        <article class="panel">
          <div class="panel-head"><div><h2>Approval Workflow</h2><span>Amount, property, entity, and exception routing.</span></div><span class="status-chip ${paylineStatusTone(invoice.approvalStage)}">${escapeHtml(invoice.approvalStage)}</span></div>
          <div class="payline-approval-actions">
            <div class="payline-summary-row"><strong>Recommended route</strong><span>${escapeHtml(paylineApprovalRoute(invoice))}</span></div>
            <div class="payline-summary-row"><strong>Assigned approver</strong><span>${escapeHtml(invoice.approver)} | ${money(invoice.amount)}</span></div>
            <div class="payline-summary-row"><strong>Decision context</strong><span>${escapeHtml(paylineReadinessLabel(invoice))}. Match: ${escapeHtml(invoice.matchStatus)}. Exception: ${escapeHtml(invoice.exception)}.</span></div>
            <div>
              <button class="primary small" data-payline-decision="approve" data-payline-invoice="${escapeAttr(invoice.id)}" ${paylineRoleDisabledAttr("approve")}>${icon("check")}Approve</button>
              <button class="ghost small" data-payline-decision="question" data-payline-invoice="${escapeAttr(invoice.id)}" ${paylineRoleDisabledAttr("approve")}>${icon("review")}Ask Question</button>
              <button class="ghost small" data-payline-decision="reject" data-payline-invoice="${escapeAttr(invoice.id)}" ${paylineRoleDisabledAttr("approve")}>${icon("warning")}Reject</button>
            </div>
            ${paylineRoleNotice("approve")}
          </div>
        </article>
        <article class="panel">
          <div class="panel-head"><div><h2>PO / Contract / Support Matching</h2><span>2-way, 3-way, variance, and missing support checks.</span></div><span class="status-chip ${paylineStatusTone(invoice.matchStatus)}">${escapeHtml(invoice.matchStatus)}</span></div>
          <div class="payline-match-grid">
            ${paylineMatchingDetails(invoice).map((item) => `<div class="payline-match-card"><span>${escapeHtml(item.label)}</span><strong>${escapeHtml(item.status)}</strong><small>${escapeHtml(item.detail)}</small></div>`).join("")}
          </div>
        </article>
        <article class="panel">
          <div class="panel-head"><div><h2>Suite Handoffs</h2><span>Records pilot handoff intent without live integrations.</span></div></div>
          <div class="payline-suite-actions">
            <button class="ghost small" data-payline-handoff="AssetLine" data-payline-invoice="${escapeAttr(invoice.id)}" ${paylineRoleDisabledAttr("mutate")}>${icon("export")}Send to AssetLine</button>
            <button class="ghost small" data-payline-handoff="LoanLine" data-payline-invoice="${escapeAttr(invoice.id)}" ${paylineRoleDisabledAttr("mutate")}>${icon("export")}Send to LoanLine</button>
            <button class="ghost small" data-payline-handoff="LeaseLine" data-payline-invoice="${escapeAttr(invoice.id)}" ${paylineRoleDisabledAttr("mutate")}>${icon("export")}Send to LeaseLine</button>
          </div>
          ${state.paylineIntegrationNotice && state.paylineIntegrationNoticeInvoiceId === invoice.id ? `<div class="payline-ai-note"><strong>Handoff recorded.</strong><span>${escapeHtml(state.paylineIntegrationNotice)}</span></div>` : ""}
        </article>
        <article class="panel">
          <div class="panel-head"><div><h2>Line Items</h2><span>Line-level coding and variance flags.</span></div></div>
          <div class="table-shell"><table><thead><tr><th>Description</th><th>GL</th><th>Amount</th><th>Variance</th></tr></thead><tbody>${invoice.lineItems.map((line) => `<tr><td>${escapeHtml(line.description)}</td><td>${escapeHtml(line.gl)}</td><td class="numeric-cell">${money(line.amount)}</td><td><span class="status-chip ${paylineStatusTone(line.variance)}">${escapeHtml(line.variance)}</span></td></tr>`).join("")}</tbody></table></div>
        </article>
      </main>
      <aside class="panel payline-activity">
        <div class="panel-head"><div><h2>Activity</h2><span>Approvals, comments, audit trail, readiness.</span></div><span class="status-chip ${invoice.comments.some((comment) => comment.status === "Open") ? "amber" : "green"}">${invoice.comments.filter((comment) => comment.status === "Open").length} open</span></div>
        <div class="payline-stack">
          <div class="payline-summary-row"><strong>Approval</strong><span>${escapeHtml(invoice.approvalStage)} | ${escapeHtml(invoice.approver)}</span></div>
          <div class="payline-summary-row"><strong>Payment</strong><span>${escapeHtml(invoice.paymentStatus)} | ${escapeHtml(paylineReadinessLabel(invoice))}</span></div>
          <div class="payline-comment-box">
            <label class="field"><span>Comment or @mention</span><textarea data-payline-comment-draft placeholder="Ask a question, tag @approver, or record AP follow-up">${escapeHtml(state.paylineCommentDraft || "")}</textarea></label>
            <button class="primary small" data-action="addPaylineComment" data-payline-invoice="${escapeAttr(invoice.id)}" ${paylineRoleDisabledAttr("mutate")}>${icon("plus")}Add Comment</button>
          </div>
          ${paylineRoleNotice("mutate")}
          ${invoice.comments.map((comment) => `<div class="payline-summary-row"><strong>${escapeHtml(comment.user)}</strong><span>${escapeHtml(comment.text)} (${escapeHtml(comment.status)})</span></div>`).join("")}
          ${invoice.audit.map(([time, user, action, detail]) => `<div class="payline-summary-row"><strong>${escapeHtml(action)}</strong><span>${escapeHtml(time)} | ${escapeHtml(user)} | ${escapeHtml(detail)}</span></div>`).join("")}
        </div>
      </aside>
    </section>`;
}

function paylineVendorsView() {
  const selected = paylineVendorById(state.selectedPaylineVendorId);
  const stats = paylineVendorInvoiceStats(selected.name);
  return `${topbar("PayLine Vendors", "Default coding, terms, compliance documents, and risk flags.")}
    ${paylineNav("vendors")}
    <section class="payline-dashboard-grid">
      <article class="panel">
        <div class="panel-head"><div><h2>Vendor List</h2><span>Terms, defaults, status, and risk flags.</span></div></div>
        <div class="table-shell"><table><thead><tr><th>Vendor</th><th>Status</th><th>Terms</th><th>Default Coding</th><th>Risk</th></tr></thead><tbody>
          ${paylineVendors.map((vendor) => `<tr><td><button class="link-button" data-payline-vendor="${escapeAttr(vendor.id)}">${escapeHtml(vendor.name)}</button><br><span>${escapeHtml(vendor.id)}</span></td><td><span class="status-chip ${vendor.status === "Active" ? "green" : "orange"}">${escapeHtml(vendor.status)}</span></td><td>${escapeHtml(vendor.terms)}</td><td>${escapeHtml(vendor.defaultProperty)} | ${escapeHtml(vendor.defaultGl)}</td><td>${escapeHtml(vendor.risk)}</td></tr>`).join("")}
        </tbody></table></div>
      </article>
      <aside class="panel payline-stack">
        <div class="panel-head"><div><h2>Vendor Profile</h2><span>${escapeHtml(selected.name)}</span></div><span class="status-chip ${selected.status === "Active" ? "green" : "orange"}">${escapeHtml(selected.status)}</span></div>
        <div class="payline-summary-row"><strong>Default coding</strong><span>${escapeHtml(selected.defaultProperty)} | ${escapeHtml(selected.defaultGl)}</span></div>
        <div class="payline-summary-row"><strong>Payment terms</strong><span>${escapeHtml(selected.terms)}</span></div>
        <div class="payline-summary-row"><strong>Compliance documents</strong><span>${escapeHtml(selected.compliance)}</span></div>
        <div class="payline-summary-row"><strong>Vendor risk</strong><span>${escapeHtml(selected.risk)}</span></div>
        <div class="payline-summary-row"><strong>Invoice exposure</strong><span>${stats.count} invoices | ${money(stats.total)} | ${stats.openExceptions} exception${stats.openExceptions === 1 ? "" : "s"}</span></div>
      </aside>
    </section>`;
}

function paylinePaymentsView() {
  const ready = paylineInvoicesForState().filter((invoice) => invoice.paymentStatus === "Ready");
  const held = paylineInvoicesForState().filter((invoice) => invoice.paymentStatus !== "Ready");
  return `${topbar("PayLine Payment Readiness", "Prepare approved invoices for AP export files. Live payment rails are out of MVP scope.")}
    ${paylineNav("payments")}
    <section class="payline-dashboard-grid">
      <article class="panel">
        <div class="panel-head"><div><h2>Ready-for-Payment Queue</h2><span>Approved invoices only.</span></div><span class="status-chip blue">Export prep</span></div>
        <div class="table-shell"><table><thead><tr><th>Invoice</th><th>Vendor</th><th>Amount</th><th>Due pressure</th><th>Export basis</th><th>Status</th></tr></thead><tbody>${ready.map((invoice) => `<tr><td><button class="link-button" data-payline-open-invoice="${escapeAttr(invoice.id)}">${escapeHtml(invoice.id)}</button></td><td>${escapeHtml(invoice.vendor)}</td><td class="numeric-cell">${money(invoice.amount)}</td><td>${escapeHtml(paylineDuePressure(invoice))}</td><td>${escapeHtml(paylineReadinessLabel(invoice))}</td><td><span class="status-chip green">${escapeHtml(invoice.paymentStatus)}</span></td></tr>`).join("")}</tbody></table></div>
      </article>
      <article class="panel payline-stack">
        <div class="panel-head"><div><h2>Batch Preparation</h2><span>No payment rails are implemented.</span></div></div>
        <div class="payline-summary-row"><strong>Next export batch</strong><span>ERP/payment file preparation for AP review.</span></div>
        <div class="payline-summary-row"><strong>Status tracking</strong><span>Unpaid, ready, exported, and paid states are mocked.</span></div>
      </article>
      <article class="panel payline-stack">
        <div class="panel-head"><div><h2>Held / Blocked</h2><span>Readiness blockers before export prep.</span></div></div>
        ${held.slice(0, 8).map((invoice) => `<div class="payline-summary-row"><strong><button class="link-button" data-payline-open-invoice="${escapeAttr(invoice.id)}">${escapeHtml(invoice.id)}</button> | ${escapeHtml(invoice.vendor)}</strong><span>${escapeHtml(paylineReadinessBlocker(invoice))} | ${escapeHtml(paylineNextAction(invoice))} | ${escapeHtml(paylineDuePressure(invoice))}</span></div>`).join("")}
      </article>
    </section>`;
}

function paylineApprovalsView() {
  const approvals = paylineInvoicesForState().filter((invoice) => /approval|approved|ready|question|rejected/i.test(`${invoice.status} ${invoice.approvalStage}`));
  return `${topbar("PayLine Approvals", "Approve, reject, or ask questions from a simplified invoice approval queue.")}
    ${paylineNav("approvals")}
    <section class="panel">
      <div class="panel-head"><div><h2>Approval Queue</h2><span>Amount, property, approval evidence, decision reason, and match status stay visible for each decision.</span></div></div>
      <div class="table-shell"><table><thead><tr><th>Invoice</th><th>Vendor</th><th>Property</th><th>Amount</th><th>Route</th><th>Stage</th><th>Decision</th></tr></thead><tbody>
        ${approvals.map((invoice) => `<tr><td><button class="link-button" data-payline-open-invoice="${escapeAttr(invoice.id)}">${escapeHtml(invoice.id)}</button></td><td>${escapeHtml(invoice.vendor)}</td><td>${escapeHtml(invoice.property)}</td><td class="numeric-cell">${money(invoice.amount)}</td><td>${escapeHtml(paylineApprovalRoute(invoice))}<br><small>${escapeHtml(paylineApprovalEvidencePrompt(invoice))}</small></td><td><span class="status-chip ${paylineStatusTone(invoice.status)}">${escapeHtml(invoice.approvalStage)}</span><br><span>${escapeHtml(invoice.status)} | ${escapeHtml(invoice.paymentStatus)}</span><br><small>${escapeHtml(invoice.comments?.[0]?.text || paylineApprovalEvidencePrompt(invoice))}</small></td><td class="payline-decision-cell"><small>Decision reason</small><textarea data-payline-approval-note="${escapeAttr(invoice.id)}" placeholder="Reason, condition, or question">${escapeHtml(state.paylineApprovalDecisionNotes?.[invoice.id] || "")}</textarea><div><button class="primary small" data-payline-decision="approve" data-payline-invoice="${escapeAttr(invoice.id)}" ${paylineRoleDisabledAttr("approve")}>${icon("check")}Approve</button><button class="ghost small" data-payline-decision="question" data-payline-invoice="${escapeAttr(invoice.id)}" ${paylineRoleDisabledAttr("approve")}>${icon("review")}Ask</button><button class="ghost small" data-payline-decision="reject" data-payline-invoice="${escapeAttr(invoice.id)}" ${paylineRoleDisabledAttr("approve")}>${icon("warning")}Reject</button></div>${paylineRoleNotice("approve")}</td></tr>`).join("")}
      </tbody></table></div>
    </section>`;
}

function paylineExceptionsView() {
  const exceptions = paylineInvoicesForState().filter((invoice) => invoice.exception !== "None" || /variance|missing|risk|hold/i.test(`${invoice.matchStatus} ${invoice.duplicateRisk} ${invoice.paymentStatus}`));
  return `${topbar("PayLine Exceptions", "Resolve missing fields, low confidence extraction, duplicate risk, match variance, and missing support.")}
    ${paylineNav("exceptions")}
    <section class="payline-dashboard-grid">
      <article class="panel">
        <div class="panel-head"><div><h2>Exception Worklist</h2><span>AP review items before approval or payment readiness.</span></div></div>
      <div class="table-shell"><table><thead><tr><th>Invoice</th><th>Vendor</th><th>Exception</th><th>Owner</th><th>Readiness blocker</th><th>Next action</th><th>Due pressure</th></tr></thead><tbody>
          ${exceptions.map((invoice) => `<tr><td><button class="link-button" data-payline-open-invoice="${escapeAttr(invoice.id)}">${escapeHtml(invoice.id)}</button></td><td>${escapeHtml(invoice.vendor)}</td><td><span class="status-chip ${paylineStatusTone(invoice.exception)}">${escapeHtml(invoice.exception)}</span></td><td>${escapeHtml(paylineExceptionOwner(invoice))}</td><td>${escapeHtml(paylineReadinessBlocker(invoice))}</td><td>${escapeHtml(paylineNextAction(invoice))}</td><td>${escapeHtml(paylineDuePressure(invoice))}</td></tr>`).join("")}
        </tbody></table></div>
      </article>
      <article class="panel payline-stack">
        <div class="panel-head"><div><h2>Exception Types</h2><span>Mocked controls for the MVP.</span></div></div>
        ${["Missing support", "Low confidence extraction", "PO or contract variance", "Duplicate invoice risk", "Owner approval required"].map((item) => `<div class="payline-summary-row"><strong>${escapeHtml(item)}</strong><span>Route to invoice workspace for review and audit logging.</span></div>`).join("")}
      </article>
    </section>`;
}

function paylineAuditView() {
  const events = paylineInvoicesForState().flatMap((invoice) => invoice.audit.map(([time, user, action, detail]) => ({ invoice: invoice.id, time, user, action, detail })));
  const filter = String(state.paylineAuditFilter || "").trim().toLowerCase();
  const visible = filter ? events.filter((event) => [event.invoice, event.time, event.user, event.action, event.detail].join(" ").toLowerCase().includes(filter)) : events;
  return `${topbar("PayLine Audit Log", "AP audit trail for extraction, coding, approvals, comments, matching, and payment readiness.")}
    ${paylineNav("audit")}
    <section class="panel">
      <div class="panel-head"><div><h2>Audit Events</h2><span>${visible.length} of ${events.length} events visible. Invoice-centered events are retained for review and export readiness.</span></div></div>
      <div class="payline-bulk-bar">
        <label class="field"><span>Audit filter</span><input data-payline-audit-filter value="${escapeAttr(state.paylineAuditFilter || "")}" placeholder="Invoice, action, user, detail" /></label>
        <span>${events.filter((event) => /approved|question|rejected/i.test(event.action)).length} approval events | ${events.filter((event) => /comment/i.test(event.action)).length} comments | ${events.filter((event) => /match|support/i.test(`${event.action} ${event.detail}`)).length} matching events</span>
      </div>
      <div class="table-shell"><table><thead><tr><th>Time</th><th>Invoice</th><th>User</th><th>Action</th><th>Details</th></tr></thead><tbody>
        ${visible.map((event) => `<tr><td>${escapeHtml(event.time)}</td><td><button class="link-button" data-payline-open-invoice="${escapeAttr(event.invoice)}">${escapeHtml(event.invoice)}</button></td><td>${escapeHtml(event.user)}</td><td>${escapeHtml(event.action)}</td><td>${escapeHtml(event.detail)}</td></tr>`).join("")}
      </tbody></table></div>
    </section>`;
}

function statusLabel(status) {
  return status === "passed" ? "Passed" : status === "failed" ? "Failed" : status === "not_run" ? "Not run" : "Unknown";
}

function systemReadinessMarkup() {
  const readiness = state.systemReadiness || systemReadinessFallback();
  const blockers = readiness.blockers || [];
  const warnings = readiness.warnings || [];
  const components = readiness.components || [];
  const envRows = readiness.required_env || [];
  const auditControls = readiness.audit_controls || [];
  const privacyNotes = readiness.privacy_notes || [];
  const plan = readiness.implementation_plan || [];
  return `<article class="panel wide-report production-readiness-panel">
    <div class="panel-head">
      <div><h2>Production Readiness Center</h2><p>Admin-only view of local demo status, production targets, data privacy notes, and go-live work.</p></div>
      <div class="panel-actions"><button class="ghost small" data-action="downloadProductionReadiness">${icon("export")}Export Plan</button>${badge(readiness.production_ready ? "Production-ready" : "Prep required", readiness.production_ready ? "green" : "amber")}</div>
    </div>
    <div class="production-readiness-hero ${readiness.production_ready ? "ready" : "prep"}">
      <div>
        <span class="eyebrow">Current Mode -> Target</span>
        <strong>${escapeHtml(readiness.mode || "Demo / Local")} -> ${escapeHtml(readiness.target_mode || "Production")}</strong>
        <span>${escapeHtml(readiness.summary || "Demo-ready; production prep required")}</span>
      </div>
      <div class="production-readiness-counts">
        ${readinessCount("Score", `${readiness.readiness_score || 0}%`, readiness.readiness_score >= 80 ? "green" : "amber")}
        ${readinessCount("Local-only", warnings.length, warnings.length ? "amber" : "green")}
        ${readinessCount("Blockers", blockers.length, blockers.length ? "red" : "green")}
      </div>
    </div>
    <div class="production-component-grid">
      ${components.map(systemComponentCard).join("")}
    </div>
    <div class="production-readiness-split">
      <section>
        <div class="mini-head"><strong>Environment Variables</strong><span>${envRows.filter((item) => item.present).length}/${envRows.length} present</span></div>
        <div class="readiness-list">
          ${envRows.map((item) => readinessListItem(item.present, item.name, item.purpose)).join("")}
        </div>
      </section>
      <section>
        <div class="mini-head"><strong>Before Production</strong><span>${(readiness.checklist || []).length} steps</span></div>
        <div class="readiness-list">
          ${(readiness.checklist || []).map((item) => readinessListItem(false, item, "Required before production go-live")).join("")}
        </div>
      </section>
    </div>
    <div class="production-readiness-split">
      <section>
        <div class="mini-head"><strong>Audit Controls</strong><span>${auditControls.length} controls</span></div>
        <div class="production-control-list">
          ${auditControls.map((item) => productionControlItem(item)).join("") || readinessListItem(false, "Audit controls", "Backend readiness has not loaded yet.")}
        </div>
      </section>
      <section>
        <div class="mini-head"><strong>Data Privacy Notes</strong><span>${privacyNotes.length} notes</span></div>
        <div class="readiness-list">
          ${privacyNotes.map((item) => readinessListItem(false, item, "Demo data governance note")).join("") || readinessListItem(false, "Privacy notes", "Backend readiness has not loaded yet.")}
        </div>
      </section>
    </div>
    <section class="production-plan-section">
      <div class="mini-head"><strong>Implementation Plan</strong><span>${plan.length} phases</span></div>
      <div class="production-plan-grid">
        ${plan.map((item) => `<div class="production-plan-card">
          ${badge(item.Status || item.status || "Required", /pilot/i.test(item.Status || item.status || "") ? "blue" : "amber")}
          <strong>${escapeHtml(item.Phase || item.phase || "")}</strong>
          <span>${escapeHtml(item.Owner || item.owner || "")}</span>
          <p>${escapeHtml(item.Action || item.action || "")}</p>
        </div>`).join("")}
      </div>
    </section>
  </article>`;
}

function systemComponentCard(item) {
  const tone = item.status === "ready" ? "green" : item.status === "missing" ? "red" : item.status === "demo" ? "blue" : "amber";
  const label = item.status === "ready" ? "Ready" : item.status === "missing" ? "Missing" : item.status === "demo" ? "Demo" : "Local only";
  return `<div class="production-component-card ${tone}">
    ${badge(label, tone)}
    <strong>${escapeHtml(item.label || "")}</strong>
    <dl>
      <dt>Current</dt><dd>${escapeHtml(item.current || "")}</dd>
      <dt>Target</dt><dd>${escapeHtml(item.target || "")}</dd>
    </dl>
    <p>${escapeHtml(item.detail || "")}</p>
  </div>`;
}

function productionControlItem(item) {
  const status = item.status || "";
  const tone = status === "Enabled" ? "green" : status === "Partial" ? "amber" : "blue";
  return `<div class="production-control-item ${tone}">
    ${badge(status || "Review", tone)}
    <strong>${escapeHtml(item.control || "")}</strong>
    <span>${escapeHtml(item.detail || "")}</span>
  </div>`;
}

function readinessCount(label, value, tone) {
  return `<div class="production-count ${tone}"><span>${escapeHtml(label)}</span><strong>${escapeHtml(String(value || 0))}</strong></div>`;
}

function systemReadinessFallback() {
  return {
    mode: "Demo / Local",
    production_ready: false,
    summary: "Backend system readiness has not loaded yet.",
    components: [],
    required_env: [],
    warnings: ["System readiness pending"],
    blockers: [],
    audit_controls: [],
    privacy_notes: [],
    implementation_plan: [],
    checklist: ["Refresh Admin config from the backend."],
  };
}

function demoReadinessCenterMarkup() {
  return demoDataManagerMarkup();
}

function readinessStatusCard(label, value, detail, tone) {
  return `<div class="readiness-card ${tone}">
    <span>${escapeHtml(label)}</span>
    <strong>${escapeHtml(value || "")}</strong>
    <p>${escapeHtml(detail || "")}</p>
  </div>`;
}

function readinessListItem(ok, label, detail) {
  return `<div class="readiness-list-item ${ok ? "ok" : "warn"}">
    <span>${ok ? icon("check") : icon("warning")}</span>
    <div><strong>${escapeHtml(label || "")}</strong><small>${escapeHtml(detail || "")}</small></div>
  </div>`;
}

function demoRoleQuickLaunchMarkup() {
  const roles = [
    { role: "Reviewer", email: "sarah.smith@example.com", title: "Reviewer workspace", detail: "Upload loans, resolve evidence, submit packages.", view: "tasks", glyph: "review", tone: "green" },
    { role: "Approver", email: "mike.johnson@example.com", title: "Approver queue", detail: "Approve or send back submitted packets.", view: "tasks", glyph: "approval", tone: "orange" },
    { role: "Admin", email: "alex.admin@example.com", title: "Demo launcher", detail: "Reset, launch scenarios, and export script.", view: "admin", glyph: "shield", tone: "blue" },
  ];
  return `<section class="demo-role-launcher">
    <div class="mini-head"><strong>Role Quick Launch</strong><span>One-click personas</span></div>
    <div class="demo-role-grid">
      ${roles.map((item) => `<button class="demo-role-card ${escapeAttr(item.tone)}" data-demo-role="${escapeAttr(item.email)}" data-demo-role-view="${escapeAttr(item.view)}">
        <span>${icon(item.glyph)}</span>
        <strong>${escapeHtml(item.role)}</strong>
        <small>${escapeHtml(item.title)}</small>
        <em>${escapeHtml(item.detail)}</em>
      </button>`).join("")}
    </div>
  </section>`;
}

function demoPrimaryPathMarkup() {
  const scenarios = state.demoScenarios.length ? state.demoScenarios : defaultDemoScenarios();
  const path = presenterScenarioPath();
  return `<section class="demo-primary-path">
    <div class="mini-head"><strong>Recommended Customer Path</strong><span>${path.length} scenes</span></div>
    <div class="demo-path-rail">
      ${path.map((key, index) => {
        const scenario = scenarios.find((item) => item.key === key) || defaultDemoScenarios().find((item) => item.key === key) || {};
        return `<button class="demo-path-step" data-demo-scenario="${escapeAttr(key)}">
          <span>${index + 1}</span>
          <strong>${escapeHtml(scenario.label || key.replaceAll("_", " "))}</strong>
          <small>${escapeHtml(scenario.talk_track || scenario.story || "")}</small>
        </button>`;
      }).join("")}
    </div>
  </section>`;
}

function demoReadinessFallback() {
  const scenarios = demoScenarioKeys().map((key) => ({ key, ready: false, tenant: key.replaceAll("_", " ") }));
  return {
    ready: false,
    backend: { ok: state.dataStatus !== "error", openai_configured: false, database_backend: "unknown", database_url: "" },
    scenario_count: state.demoScenarios.length,
    expected_scenario_count: scenarios.length,
    scenarios,
    exports: { lease_package: false, amendment_workpaper: false, cam_workbook: false, demo_script: true },
    smoke_test: { status: "not_run", label: "Not run yet", command: "node scripts/demo_smoke.mjs" },
    blockers: ["Backend readiness has not loaded yet."],
  };
}

function demoScenarioKeys() {
  return ["fresh_upload", "review_ready", "pending_approval", "sent_back", "approved_locked", "amendment_reviewer", "amendment_approval", "cam_reconciliation"];
}

function formatSmokeTimestamp(value) {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function propertyList() {
  if (state.properties.length) return state.properties;
  return Object.entries(propertyProfiles).map(([property_name, profile], index) => ({
    id: index + 1,
    property_name,
    property_code: property_name.split(" ").map((part) => part[0]).join("").slice(0, 3).toUpperCase(),
    total_rsf: profile.totalRsf,
    address: profile.market,
  }));
}

function adminUserRows() {
  const rows = state.adminUsers.length
    ? state.adminUsers
    : Object.entries(users).map(([full_name, profile], index) => ({ id: index + 1, full_name, ...profile, active: 1 }));
  return rows.map((user) => [
    escapeHtml(user.full_name),
    badge(user.role, user.role === "Approver" ? "orange" : user.role === "Admin" ? "blue" : "green"),
    escapeHtml(user.title || ""),
    escapeHtml(user.email || ""),
    badge(user.active === 0 || user.active === false ? "Inactive" : "Active", user.active === 0 || user.active === false ? "amber" : "green"),
  ]);
}

function approvalRuleRows(reviewers, approvers) {
  const rules = state.approvalRules.length
    ? state.approvalRules
    : propertyList().map((property) => ({ property_id: property.id, property_name: property.property_name, reviewer_name: reviewers[0] || "Sarah Smith", approver_name: approvers[0] || "Mike Johnson", enforce_segregation: 1, require_evidence_review: 1, active: 1 }));
  return rules.map((rule) => `<div class="approval-rule-row">
    <div>
      <strong>${escapeHtml(rule.property_name || propertyList().find((property) => Number(property.id) === Number(rule.property_id))?.property_name || "Portfolio")}</strong>
      <span>${rule.enforce_segregation ? "Segregation enforced" : "Segregation not enforced"} | ${rule.require_evidence_review ? "Evidence review required" : "Evidence review optional"}</span>
    </div>
    <div class="rule-static-assignee"><span>Reviewer</span><strong>Uploading reviewer</strong></div>
    <label class="field compact-filter"><span>Approver</span><select data-rule-property="${rule.property_id}" data-rule-field="approver_name">${approvers.map((name) => `<option ${name === rule.approver_name ? "selected" : ""}>${name}</option>`).join("")}</select></label>
    <label class="toggle-row compact"><input type="checkbox" data-rule-property="${rule.property_id}" data-rule-field="enforce_segregation" ${rule.enforce_segregation ? "checked" : ""} /> SoD</label>
    <label class="toggle-row compact"><input type="checkbox" data-rule-property="${rule.property_id}" data-rule-field="require_evidence_review" ${rule.require_evidence_review ? "checked" : ""} /> Evidence</label>
  </div>`).join("");
}

function controlSetting(label, detail, enabled) {
  return `<div class="control-setting"><strong>${label}</strong><p>${detail}</p>${badge(enabled ? "Enabled" : "Disabled", enabled ? "green" : "amber")}</div>`;
}

function demoScenarioCards() {
  const scenarios = state.demoScenarios.length ? state.demoScenarios : defaultDemoScenarios();
  return scenarios.map((scenario) => {
    const ready = Boolean(scenario.lease_id);
    return demoScenarioCard(scenario, ready);
  }).join("");
}

function demoScenarioGroupsMarkup() {
  const scenarios = state.demoScenarios.length ? state.demoScenarios : defaultDemoScenarios();
  const groups = [
    ["Core Lease Flow", ["fresh_upload", "review_ready", "pending_approval", "sent_back", "approved_locked"]],
    ["Amendments", ["amendment_reviewer", "amendment_approval"]],
    ["CAM & Close", ["cam_reconciliation"]],
  ];
  return `<div class="demo-scenario-groups">
    ${groups.map(([label, keys]) => {
      const items = keys.map((key) => scenarios.find((scenario) => scenario.key === key) || defaultDemoScenarios().find((scenario) => scenario.key === key)).filter(Boolean);
      return `<section class="demo-scenario-group">
        <div class="mini-head"><strong>${escapeHtml(label)}</strong><span>${items.length} scenario${items.length === 1 ? "" : "s"}</span></div>
        <div class="demo-scenario-grid">${items.map((scenario) => demoScenarioCard(scenario, Boolean(scenario.lease_id))).join("")}</div>
      </section>`;
    }).join("")}
  </div>`;
}

function demoScenarioCard(scenario, ready) {
  const role = scenario.role || (scenario.user_email?.includes("mike") ? "Approver" : "Reviewer");
  return `<article class="demo-scenario-card ${escapeAttr(role.toLowerCase())}">
    <div>
      <span class="scenario-role">${escapeHtml(role)}</span>
      <strong>${escapeHtml(scenario.label)}</strong>
      <span>${escapeHtml(scenario.description || scenario.role || "")}</span>
    </div>
    ${scenario.story ? `<p>${escapeHtml(scenario.story)}</p>` : ""}
    ${scenario.control ? `<small>${escapeHtml(scenario.control)}</small>` : ""}
    ${scenario.demo_steps?.length ? `<ol class="scenario-step-list">${scenario.demo_steps.slice(0, 3).map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>` : ""}
    <div class="demo-card-actions">
      ${badge(ready ? "Ready" : "Will reset on launch", ready ? "green" : "blue")}
      <button class="ghost small" data-demo-scenario="${escapeAttr(scenario.key)}">Launch</button>
    </div>
  </article>`;
}

function defaultDemoScenarios() {
  return [
  { key: "fresh_upload", label: "New asset intake story", description: "Maple Home Goods | Draft", story: "Sarah starts with an invoice and sees extraction, asset evidence, classification, and depreciation support arrive in one reviewer-owned workspace.", control: "The uploader is the reviewer; only an independent approver is selected for routing.", talk_track: "Open here when a buyer asks how quickly an invoice becomes an accounting-ready fixed asset package without adding a third handoff.", demo_steps: ["Start package", "Check readiness", "Review support"] },
    { key: "review_ready", label: "Reviewer cleanup with one exception", description: "Cedar Dental Studio | Draft", story: "Sarah sees a single asset support exception called out before submission and can jump straight to the field that needs attention.", control: "Warnings appear where the reviewer can fix them; only true blockers stop submission.", talk_track: "Use this to show that AssetLine prevents surprise approval blockers and avoids a duplicate certification loop.", demo_steps: ["Open exception", "Confirm support", "Submit clean package"] },
  { key: "pending_approval", label: "Controller approval packet", description: "Oak & Stone Market | Pending Approval", story: "Mike receives a controller-ready approval packet with reviewer work, asset evidence, depreciation impact, and decision controls in one view.", control: "Sarah reviewed; Mike approves; same person cannot do both.", talk_track: "Lead with this scenario. It shows the core promise: a clean approval decision without hunting through emails, spreadsheets, or PDFs.", demo_steps: ["Open readiness summary", "Review support", "Approve or send back"] },
    { key: "sent_back", label: "Sent-back reviewer response", description: "Blue Sky Cafe | Draft", story: "Sarah gets a focused send-back request and can fix the exact support issue before resubmitting.", control: "Send-back notes stay with the asset record.", talk_track: "Use this to replace the familiar email loop with a controlled reviewer response tied to the audit trail.", demo_steps: ["Read request", "Strengthen source", "Resubmit"] },
  { key: "approved_locked", label: "Approved locked record", description: "North Market Books | Approved & Locked", story: "The final asset record is locked with schedule, documents, asset evidence, workflow history, and audit log available for controller or auditor inspection.", control: "Approved packages lock; changes require governed workflow.", talk_track: "Use this to answer the inevitable audit question: what support did we rely on when this asset was approved?", demo_steps: ["Open record", "Inspect documents", "Review audit trail"] },
  { key: "amendment_reviewer", label: "Capitalization reviewer decision", description: "Sunrise Fitness | Change Request", story: "Sarah sees detected capitalization changes, asset evidence, and the recommended treatment before routing for approval.", control: "Reviewer accepts or overrides before approval routing.", talk_track: "Use this when customers ask how capitalization changes become controlled accounting decisions instead of side files.", demo_steps: ["Review change", "Check support", "Accept recommendation"] },
  { key: "amendment_approval", label: "Capitalization approval packet", description: "Harbor Physical Therapy | Pending Approval", story: "Mike reviews changed treatment, source evidence, reviewer decision, and depreciation impact.", control: "Capitalization approval is separate from preparer review.", talk_track: "Use this for customers who care about capitalization treatment, useful-life governance, and clean approvals.", demo_steps: ["Inspect changes", "Review decision", "Approve treatment"] },
  { key: "cam_reconciliation", label: "Depreciation governance and support", description: "BrightPath Tutoring | Approved & Locked", story: "Greenwood Plaza depreciation inputs, support, exceptions, and JE support are ready for review.", control: "Asset policy ties to useful life, depreciation method, NBV, accumulated depreciation, and JE support.", talk_track: "Use this for accounting teams that need audit-ready depreciation support without rebuilding spreadsheets.", demo_steps: ["Review depreciation", "Inspect support", "Preview JE detail"] },
  ];
}

function demoScriptRows() {
  const scenarios = state.demoScenarios.length ? state.demoScenarios : defaultDemoScenarios();
  const path = ["pending_approval", "amendment_approval", "cam_reconciliation", "approved_locked"];
  return path.map((key, index) => {
    const scenario = scenarios.find((item) => item.key === key) || defaultDemoScenarios().find((item) => item.key === key);
    if (!scenario) return "";
    const steps = scenario.demo_steps?.length ? scenario.demo_steps : ["Open scenario", "Review workflow", "Explain control"];
    return `<article class="demo-script-row">
      <span>${index + 1}</span>
      <div>
        <strong>${escapeHtml(scenario.label)}</strong>
        <p>${escapeHtml(scenario.talk_track || scenario.story || "")}</p>
        <small>${steps.map(escapeHtml).join(" -> ")}</small>
      </div>
      <div class="demo-script-actions">
        ${badge(scenario.lease_id ? "Ready" : "Will reset", scenario.lease_id ? "green" : "blue")}
        <button class="ghost small" data-demo-scenario="${escapeAttr(scenario.key)}">Launch</button>
      </div>
    </article>`;
  }).join("");
}

async function saveAdminUser() {
  const draft = state.adminDraft;
  try {
    const config = await apiFetch("/admin/users", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        full_name: draft.fullName,
        email: draft.email,
        role: draft.role,
        title: draft.title,
        active: draft.active,
      }),
    });
    applyAdminConfig(config, "User saved.");
  } catch (error) {
    setState({ apiStatus: "error", apiMessage: error.message });
  }
}

async function saveAdminProperty() {
  const draft = state.adminDraft;
  try {
    const config = await apiFetch("/admin/properties", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        property_name: draft.propertyName,
        total_rsf: Number(String(draft.propertyRsf).replace(/,/g, "")) || 0,
        address: draft.propertyAddress,
      }),
    });
    applyAdminConfig(config, "Property saved.");
  } catch (error) {
    setState({ apiStatus: "error", apiMessage: error.message });
  }
}

async function saveApprovalRule(propertyId, patch) {
  const existing = state.approvalRules.find((rule) => Number(rule.property_id) === Number(propertyId)) || {};
  const next = { ...existing, ...patch, property_id: Number(propertyId) };
  try {
    const config = await apiFetch("/admin/approval-rules", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        property_id: next.property_id,
        reviewer_name: next.reviewer_name,
        approver_name: next.approver_name,
        enforce_segregation: Boolean(next.enforce_segregation),
        require_evidence_review: Boolean(next.require_evidence_review),
        active: next.active !== 0 && next.active !== false,
      }),
    });
    applyAdminConfig(config, "Approval rule saved.");
  } catch (error) {
    setState({ apiStatus: "error", apiMessage: error.message });
  }
}

async function refreshDemoQaStatus() {
  if (currentUserRole() !== "Admin") {
    setState({ apiStatus: "error", apiMessage: "Only an admin can refresh QA status." });
    return;
  }
  try {
    setState({ apiStatus: "loading", apiMessage: "Refreshing QA status..." });
    const payload = await apiFetch("/admin/qa/status");
    setState((current) => ({
      ...current,
      demoReadiness: payload.demo_readiness || current.demoReadiness,
      demoQa: payload.demo_qa || current.demoQa,
      apiStatus: "success",
      apiMessage: "QA status refreshed from the latest runner output.",
    }));
  } catch (error) {
    setState({ apiStatus: "error", apiMessage: error.message });
  }
}

async function resetDemoData(launchKey = "") {
  if (currentUserRole() !== "Admin") {
    setState({ apiStatus: "error", apiMessage: "Only an admin can reset demo data." });
    return;
  }
  try {
    setState({ apiStatus: "loading", apiMessage: "Resetting demo data..." });
    const payload = await apiFetch("/admin/demo/reset", { method: "POST" });
    const leaseCollection = (payload.leases || []).map(leaseSummaryFromApi);
    setState((current) => ({
      ...current,
      ...demoResetUiPatch(),
      leaseCollection,
      demoScenarios: payload.scenarios || [],
      demoReadiness: payload.demo_readiness || current.demoReadiness,
      demoQa: payload.demo_qa || current.demoQa,
      demoResetSummary: payload.reset_summary || null,
      hiddenDemoLeaseIds: [],
      systemReadiness: payload.system_readiness || current.systemReadiness,
      adminUsers: payload.users || current.adminUsers,
      properties: payload.properties || current.properties,
      approvalRules: payload.approval_rules || current.approvalRules,
      activeDemoScenario: null,
      demoGuideDismissed: false,
      demoCompletion: null,
      demoRecapOpen: false,
      apiStatus: "success",
      apiMessage: resetMessage(payload.reset_summary),
    }));
    saveHiddenDemoLeases([]);
    if (launchKey) await launchDemoScenario(launchKey, payload.scenarios || [], leaseCollection);
  } catch (error) {
    setState({ apiStatus: "error", apiMessage: error.message });
  }
}

function demoResetUiPatch() {
  return {
    view: "admin",
    recordTab: "summary",
    selectedDocumentId: "",
    comparisonChangedOnly: true,
    comparisonNotes: {},
    comparisonReviewDrafts: {},
    camProperty: "Greenwood Plaza",
    camYear: "2026",
    camAllocationBasis: "property_rsf",
    camVacancyTreatment: "landlord_absorbs",
    camTreatmentDrafts: {},
    activeCamEvidenceKey: "",
    evidenceFilter: "all",
    activeEvidenceSupportKey: "",
    evidenceSupportComment: "",
    activeReviewCommentKey: "",
    activeComparisonCommentKey: "",
    commandPaletteOpen: false,
    commandQuery: "",
    notificationsOpen: false,
    approvalDecisionMode: "",
    showDemoActions: false,
    scheduleRows: "all",
    monthFilter: "",
    rentStepsExpanded: false,
    selectedEvidenceIndex: 0,
    selectedAmendmentEvidenceIndex: 0,
    activeDemoScenario: null,
    activeDemoPreset: "executive",
    demoGuideDismissed: false,
    demoCompletion: null,
    presenterMode: false,
    presenterHidden: false,
    demoRecapOpen: false,
    extractionManualMode: false,
    portfolioFilters: structuredClone(initialState.portfolioFilters),
    reportFilters: structuredClone(initialState.reportFilters),
    amendment: structuredClone(initialState.amendment),
  };
}

function resetMessage(summary = {}) {
  if (!summary?.leases_rebuilt) return "Demo data reset. Scenario launcher is ready.";
  return `Demo reset complete: ${summary.leases_rebuilt} leases, ${summary.scenarios_rebuilt} scenarios, ${summary.pending_approvals} approval packet(s), ${summary.amendment_versions} amendment version(s).`;
}

function hideDemoLease(leaseId) {
  if (!leaseId) return;
  const next = [...new Set([...(state.hiddenDemoLeaseIds || []), String(leaseId)])];
  saveHiddenDemoLeases(next);
  setState({ hiddenDemoLeaseIds: next, apiStatus: "success", apiMessage: "Lease hidden from customer demo views. Reset or Show Hidden Leases will restore it." });
}

function hideDemoDriftLeases() {
  const driftIds = demoWorkspaceDrift().map((lease) => String(lease.backendId || lease.id || "")).filter(Boolean);
  const next = [...new Set([...(state.hiddenDemoLeaseIds || []), ...driftIds])];
  saveHiddenDemoLeases(next);
  setState({ hiddenDemoLeaseIds: next, apiStatus: "success", apiMessage: driftIds.length ? `${driftIds.length} non-baseline test asset(s) hidden from demo views.` : "No non-baseline test assets found." });
}

function showAllDemoLeases() {
  saveHiddenDemoLeases([]);
  setState({ hiddenDemoLeaseIds: [], apiStatus: "success", apiMessage: "Hidden demo leases are visible again." });
}

async function launchDemoPreset(key) {
  const preset = demoScenarioPresets().find((item) => item.key === key) || demoScenarioPresets()[0];
  if (!preset) return;
  setState({ activeDemoPreset: preset.key, presenterMode: true, presenterHidden: false, demoRecapOpen: false, apiStatus: "success", apiMessage: `${preset.label} loaded. Starting with the first scenario.` });
  await launchDemoScenario(preset.scenarios[0]);
}

function toggleCustomerMode() {
  setState((current) => {
    const next = !current.customerMode;
    localStorage.setItem("leaseline_customer_mode", String(next));
    return {
      ...current,
      customerMode: next,
      apiStatus: "success",
      apiMessage: next ? "Customer Mode is on. Demo surfaces are cleaner for walkthroughs." : "Customer Mode is off. Setup and rehearsal controls are visible.",
    };
  });
}

function toggleGettingStarted() {
  setState((current) => {
    const next = !current.gettingStartedCollapsed;
    localStorage.setItem(GETTING_STARTED_COLLAPSED_KEY, String(next));
    return { ...current, gettingStartedCollapsed: next };
  });
}

function openCommandPalette() {
  setState({ commandPaletteOpen: true, commandQuery: "" });
  requestAnimationFrame(() => document.querySelector("[data-command-search]")?.focus());
}

function closeCommandPalette() {
  setState({ commandPaletteOpen: false, commandQuery: "" });
}

async function runCommandPaletteItem(key) {
  const item = commandPaletteItems(state.commandQuery.trim().toLowerCase()).find((command) => command.key === key);
  if (!item) return;
  const closePatch = { commandPaletteOpen: false, commandQuery: "" };
  if (item.leaseRoute) {
    setState(closePatch);
    await openLeaseRoute(item.leaseRoute, item.leaseId, Number(item.backendId) || null);
    if (item.recordTab) setState({ view: "record", recordTab: item.recordTab });
    return;
  }
  if (item.action) {
    setState(closePatch);
    setTimeout(() => {
      if (item.action === "downloadUserGuide") downloadUserGuide();
      if (item.action === "downloadPilotFindings") downloadPilotFindings();
      if (item.action === "downloadProductionReadiness") downloadProductionReadiness();
    }, 0);
    return;
  }
  if (item.guide) {
    setState({ ...closePatch, guidePanelOpen: true, guideTopic: item.guide });
    return;
  }
  setState({
    ...closePatch,
    view: item.view || "dashboard",
    ...(item.recordTab ? { recordTab: item.recordTab } : {}),
    ...(item.workspaceTab ? { workspaceTab: item.workspaceTab, evidenceDrawerOpen: false } : {}),
    ...(item.camStep ? { camStep: item.camStep, camDrawer: null } : {}),
    ...(item.reportStep ? { reportStep: item.reportStep, reportDrawer: null } : {}),
    ...(item.amendmentStep ? { amendmentStep: item.amendmentStep, amendmentDrawer: null } : {}),
    ...(item.approvalStep ? { approvalStep: item.approvalStep, approvalDrawer: null } : {}),
    ...(item.view === "admin" && item.target ? { apiStatus: "success", apiMessage: "Opened Admin. Scroll to the selected setup area." } : {}),
  });
  if (item.target) {
    requestAnimationFrame(() => document.querySelector(item.target)?.scrollIntoView({ behavior: "smooth", block: "center" }));
  }
}

async function launchDemoScenario(key, scenarioSource = state.demoScenarios, leaseSource = state.leaseCollection) {
  const scenario = scenarioSource.find((item) => item.key === key);
  if (!scenario?.lease_id && currentUserRole() === "Admin") {
    setState({ apiStatus: "loading", apiMessage: "Preparing demo scenario..." });
    await resetDemoData(key);
    return;
  }
  if (!scenario) {
    setState({ apiStatus: "error", apiMessage: "Reset demo data before launching this scenario." });
    return;
  }
  if (scenario.user_email && !currentUserMatchesScenario(scenario)) {
    await loginAsScenarioUser(scenario.user_email);
  }
  if (scenario.view === "cam") {
    setState({ view: "cam", camProperty: "Greenwood Plaza", activeDemoScenario: scenario, demoGuideDismissed: false, demoCompletion: null, presenterHidden: false, demoRecapOpen: false, apiStatus: "success", apiMessage: `Launched: ${scenario.label}` });
    return;
  }
  if (["pending_approval", "amendment_approval", "approved_locked", "review_ready"].includes(key)) {
    setState({ apiStatus: "loading", apiMessage: "Opening AssetLine fixed asset package..." });
    const payload = await apiFetch("/assetline/packages/sample", { method: "POST" });
    const route = scenario.view || (payload.locked ? "record" : "workspace");
    await openAssetPackageRoute(route, payload.package_number, payload.id);
    setState({ activeDemoScenario: scenario, demoGuideDismissed: false, demoCompletion: null, presenterHidden: false, demoRecapOpen: false, apiStatus: "success", apiMessage: `Launched: ${scenario.label}` });
    return;
  }
  await openLeaseRoute(scenario.view || "workspace", scenario.lease_number, scenario.lease_id);
  setState({ activeDemoScenario: scenario, demoGuideDismissed: false, demoCompletion: null, presenterHidden: false, demoRecapOpen: false, apiStatus: "success", apiMessage: `Launched: ${scenario.label}` });
}

async function startGuidedDemo() {
  setState({ presenterMode: true, presenterHidden: false, demoRecapOpen: false });
  await launchDemoScenario(presenterScenarioPath()[0]);
  setState({ presenterMode: true, presenterHidden: false });
}

async function resetAndStartGuidedDemo() {
  setState({ presenterMode: true, presenterHidden: false, demoRecapOpen: false });
  await resetDemoData(presenterScenarioPath()[0]);
  setState({ presenterMode: true, presenterHidden: false });
}

async function launchNextPresenterScenario() {
  const next = nextPresenterScenario();
  if (!next) {
    await finishGuidedDemo();
    return;
  }
  setState({ presenterMode: true, presenterHidden: false });
  await launchDemoScenario(next.key);
}

async function finishGuidedDemo() {
  try {
    setState({ apiStatus: "loading", apiMessage: "Preparing walkthrough recap..." });
    const payload = await apiFetch("/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "alex.admin@example.com", password: "LeaseLine2026!" }),
    });
    setState((current) => ({
      ...current,
      ...applyAuthenticatedUser(payload.user, payload.token),
      view: "admin",
      activeDemoScenario: null,
      demoGuideDismissed: false,
      demoCompletion: null,
      presenterMode: false,
      presenterHidden: false,
      demoRecapOpen: true,
      apiStatus: "success",
      apiMessage: "Walkthrough recap is ready.",
    }));
    await loadAppData();
  } catch (error) {
    setState({ apiStatus: "error", apiMessage: error.message });
  }
}

async function launchDemoRole(email, view = "tasks") {
  if (!email) return;
  try {
    setState({ apiStatus: "loading", apiMessage: "Opening demo persona..." });
    await loginAsScenarioUser(email);
    setState({
      view,
      activeDemoScenario: null,
      demoGuideDismissed: false,
      demoCompletion: null,
      presenterHidden: false,
      demoRecapOpen: false,
      apiStatus: "success",
      apiMessage: "Demo persona ready.",
    });
    await loadAppData();
  } catch (error) {
    setState({ apiStatus: "error", apiMessage: error.message });
  }
}

function currentUserMatchesScenario(scenario) {
  const user = state.adminUsers.find((item) => item.full_name === state.user);
  return user?.email === scenario.user_email;
}

async function loginAsScenarioUser(email) {
  const payload = await apiFetch("/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: "LeaseLine2026!" }),
  });
  setState((current) => ({ ...current, ...applyAuthenticatedUser(payload.user, payload.token), loginDraft: { ...current.loginDraft, password: "" } }));
}

async function returnToDemoLauncher() {
  try {
    setState({ apiStatus: "loading", apiMessage: "Returning to demo launcher..." });
    const payload = await apiFetch("/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "alex.admin@example.com", password: "LeaseLine2026!" }),
    });
    setState((current) => ({
      ...current,
      ...applyAuthenticatedUser(payload.user, payload.token),
      view: "admin",
      activeDemoScenario: null,
      demoGuideDismissed: false,
      demoCompletion: null,
      presenterHidden: false,
      demoRecapOpen: false,
      apiStatus: "success",
      apiMessage: "Back at the demo launcher.",
    }));
    await loadAppData();
  } catch (error) {
    setState({ apiStatus: "error", apiMessage: error.message });
  }
}

function runDemoGuideNext() {
  const guide = demoGuideConfig(state.activeDemoScenario?.key);
  if (!guide) return;
  if (guide.recordTab) {
    setState({ view: "record", recordTab: guide.recordTab });
    requestAnimationFrame(() => document.querySelector(".record-grid")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    return;
  }
  if (guide.target) {
    const target = document.querySelector(guide.target);
    if (target) target.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

function runDemoProgressStep(index) {
  const guide = demoGuideConfig(state.activeDemoScenario?.key);
  if (!guide) return;
  const step = demoProgressSteps(guide)[index];
  if (!step) return;
  if (step.action === "demoOpenAudit") {
    openDemoAuditLog();
    return;
  }
  if (step.action === "openVersionComparison") {
    setState({ view: "record", recordTab: "comparison" });
    return;
  }
  if (step.action === "openSchedule") {
    setState({ view: "schedule", scheduleRows: "all" });
    return;
  }
  if (step.view || step.recordTab) {
    setState({
      ...(step.view ? { view: step.view } : {}),
      ...(step.recordTab ? { recordTab: step.recordTab } : {}),
    });
  }
  if (step.target) {
    requestAnimationFrame(() => document.querySelector(step.target)?.scrollIntoView({ behavior: "smooth", block: "center" }));
  }
}

function openDemoAuditLog() {
  setState({
    view: "record",
    recordTab: "audit",
    apiStatus: "success",
    apiMessage: "Audit log opened for the completed demo action.",
    demoCompletion: state.activeDemoScenario ? {
      title: "Audit trail is open.",
      detail: "The demo story is complete; return to the launcher for another scenario.",
      action: "returnDemoLauncher",
      actionLabel: "Back to Launcher",
      hideBack: true,
    } : state.demoCompletion,
  });
}

function applyAdminConfig(config, message) {
  setState((current) => ({
    ...current,
    adminUsers: config.users || current.adminUsers,
    properties: config.properties || current.properties,
    approvalRules: config.approval_rules || current.approvalRules,
    demoScenarios: config.scenarios || current.demoScenarios,
    demoReadiness: config.demo_readiness || current.demoReadiness,
    demoQa: config.demo_qa || current.demoQa,
    systemReadiness: config.system_readiness || current.systemReadiness,
    leaseCollection: config.leases ? config.leases.map(leaseSummaryFromApi) : current.leaseCollection,
    adminDraft: { ...initialState.adminDraft },
    apiStatus: "success",
    apiMessage: message,
  }));
}

function route() {
  if (state.view === "reviews") return tasksView();
  if (state.view === "documents") {
    if (state.lease?.id) {
      state.recordTab = "documents";
      return recordView();
    }
    return leasesView();
  }
  return {
    dashboard: recordlineDashboardView,
    tasks: tasksView,
    leases: paylineQueueView,
    assets: paylineQueueView,
    property: propertyView,
    upload: paylineIntakeView,
    workspace: paylineInvoiceWorkspaceView,
    schedule: scheduleView,
    approvals: paylineApprovalsView,
    record: recordView,
    change: paylineExceptionsView,
    cam: paylinePaymentsView,
    audit: paylineAuditView,
    reports: reportsView,
    admin: adminView,
    guidance: guidanceView,
    recordline: recordlineDashboardView,
    "recordline-hierarchy": recordlineHierarchyView,
    "recordline-coa": recordlineCoaView,
    "recordline-tb": recordlineTrialBalanceView,
    "recordline-gl": recordlineGlView,
    "recordline-journals": recordlineJournalView,
    "recordline-reconciliations": recordlineReconciliationView,
    "recordline-operations": recordlineOperationsView,
    "recordline-production": recordlineProductionView,
    "recordline-governance": recordlineGovernanceView,
    "recordline-close": recordlineCloseView,
    "recordline-evidence": recordlineEvidenceView,
    "recordline-migration": recordlineMigrationView,
    "recordline-audit": recordlineAuditView,
    payline: paylineDashboardView,
    "payline-intake": paylineIntakeView,
    "payline-queue": paylineQueueView,
    "payline-invoice": paylineInvoiceWorkspaceView,
    "payline-approvals": paylineApprovalsView,
    "payline-exceptions": paylineExceptionsView,
    "payline-vendors": paylineVendorsView,
    "payline-payments": paylinePaymentsView,
    "payline-audit": paylineAuditView,
  }[state.view]?.() || placeholderView();
}

function render() {
  if (state.authStatus !== "authenticated") {
    app.innerHTML = paylineVisibleHtml(loginView());
    return;
  }
  app.innerHTML = paylineVisibleHtml(`
    <div class="shell ${state.customerMode ? "customer-mode" : ""} ${state.sidebarCollapsed ? "sidebar-collapsed" : ""}">
      ${sidebar()}
      <main class="content">${route()}</main>
      ${state.helpKey ? helpPopover(state.helpKey) : ""}
      ${state.certificationOpen ? certificationModal() : ""}
    </div>`);
}

function certificationModal() {
  const blockers = blockingLeaseErrors(state.lease);
  const checklist = preSubmitChecklist();
  const warningCount = checklist.filter((item) => !item.ok && !item.blocking).length;
  const canSubmit = canSubmitForApproval() && checklistComplete(checklist);
  return `<div class="modal-backdrop" role="presentation">
    <section class="cert-modal" role="dialog" aria-modal="true" aria-labelledby="cert-title">
      <div class="panel-head">
        <div><h2 id="cert-title">Reviewer Certification</h2><p>Confirm the control review before submitting to the approver.</p></div>
      </div>
      <div class="cert-summary">
        ${checklist.map((item) => `<div class="check-item ${item.ok ? "ok" : item.blocking ? "blocking" : "warn"}">
          <span>${icon(item.ok ? "review" : item.blocking ? "shield" : "change")}</span>
          <div>
            <strong>${item.label}</strong>
            <small>${item.detail}</small>
            <label class="cert-item-check"><input type="checkbox" data-checklist-certify="${escapeAttr(item.key)}" ${item.certified ? "checked" : ""} ${item.blocking ? "disabled" : ""} /> Reviewer certified</label>
            <textarea data-checklist-comment="${escapeAttr(item.key)}" placeholder="Reviewer comment${item.ok ? " (optional)" : " required for exception"}">${escapeHtml(item.comment || "")}</textarea>
          </div>
        </div>`).join("")}
      </div>
      ${warningCount ? `<p class="cert-note">${warningCount} checklist item${warningCount === 1 ? "" : "s"} need reviewer comments before submission.</p>` : ""}
      <div class="modal-actions">
        <button class="ghost" data-action="closeCertification">Cancel</button>
        <button class="ghost" data-action="saveReviewChecklist">Save Checklist</button>
        <button id="confirm-submit-button" class="primary" data-action="confirmSubmitApproval" ${canSubmit ? "" : "disabled title=\"Complete required checklist certifications and comments before submission\""}>Submit to Approver</button>
      </div>
    </section>
  </div>`;
}

function queuePdfRender() {
  requestAnimationFrame(() => {
    renderSelectedPdfPage().catch((error) => {
      const shell = document.querySelector(".pdf-canvas-shell");
      if (shell) shell.innerHTML = `<div class="pdf-placeholder">${icon("lease")}<strong>PDF preview could not render.</strong><span>${error.message}</span></div>`;
    });
    renderAmendmentPdfPage().catch((error) => {
      const shell = document.querySelector("#amendment-pdf-source-canvas")?.closest(".pdf-canvas-shell");
      if (shell) shell.innerHTML = `<div class="pdf-placeholder">${icon("lease")}<strong>Amendment PDF preview could not render.</strong><span>${error.message}</span></div>`;
    });
  });
}

async function renderSelectedPdfPage() {
  const canvas = document.querySelector("#pdf-source-canvas");
  if (!canvas || !selectedLeaseBytes) return;

  const evidence = currentEvidenceList()[state.selectedEvidenceIndex] || {};
  const pageNumber = Math.max(1, Number(evidence.source_page) || 1);
  const renderKey = `${state.upload.fileName}:${pageNumber}:${state.selectedEvidenceIndex}:${canvas.clientWidth}`;
  if (renderKey === lastRenderedPdfKey) return;
  lastRenderedPdfKey = renderKey;

  if (!loadedPdfDocument) {
    loadedPdfDocument = await pdfjsLib.getDocument({ data: selectedLeaseBytes.slice() }).promise;
  }
  const page = await loadedPdfDocument.getPage(Math.min(pageNumber, loadedPdfDocument.numPages));
  const containerWidth = canvas.closest(".pdf-canvas-shell")?.clientWidth || 520;
  const baseViewport = page.getViewport({ scale: 1 });
  const scale = Math.max(0.7, Math.min(1.8, (containerWidth - 28) / baseViewport.width));
  const viewport = page.getViewport({ scale });
  const context = canvas.getContext("2d");
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  canvas.style.width = `${Math.floor(viewport.width)}px`;
  canvas.style.height = `${Math.floor(viewport.height)}px`;
  await page.render({ canvasContext: context, viewport }).promise;
  await renderPdfHighlights(page, viewport, canvas, evidence);
}

async function renderPdfHighlights(page, viewport, canvas, evidence) {
  const layer = document.querySelector("#pdf-highlight-layer");
  if (!layer) return;
  layer.innerHTML = "";
  layer.style.width = canvas.style.width;
  layer.style.height = canvas.style.height;

  const textContent = await page.getTextContent();
  const matches = findHighlightMatches(textContent.items, evidence);
  if (!matches.length) {
    layer.innerHTML = `<div class="pdf-no-highlight">No exact text match found on this page</div>`;
    return;
  }

  const canvasRect = { width: canvas.width, height: canvas.height };
  matches.slice(0, 12).forEach((item) => {
    const rect = textItemRect(item, viewport, canvasRect);
    if (!rect) return;
    const mark = document.createElement("div");
    mark.className = "pdf-highlight-rect";
    mark.style.left = `${rect.left}px`;
    mark.style.top = `${rect.top}px`;
    mark.style.width = `${rect.width}px`;
    mark.style.height = `${rect.height}px`;
    layer.appendChild(mark);
  });
}

async function renderAmendmentPdfPage() {
  const canvas = document.querySelector("#amendment-pdf-source-canvas");
  if (!canvas || !selectedAmendmentBytes) return;

  const evidence = amendmentEvidenceList(state.amendment.analysis || {})[state.selectedAmendmentEvidenceIndex] || {};
  const pageNumber = Math.max(1, Number(evidence.source_page) || 1);
  const renderKey = `${state.amendment.fileName}:${pageNumber}:${state.selectedAmendmentEvidenceIndex}:${canvas.clientWidth}`;
  if (renderKey === lastRenderedAmendmentPdfKey) return;
  lastRenderedAmendmentPdfKey = renderKey;

  if (!loadedAmendmentPdfDocument) {
    loadedAmendmentPdfDocument = await pdfjsLib.getDocument({ data: selectedAmendmentBytes.slice() }).promise;
  }
  const page = await loadedAmendmentPdfDocument.getPage(Math.min(pageNumber, loadedAmendmentPdfDocument.numPages));
  const containerWidth = canvas.closest(".pdf-canvas-shell")?.clientWidth || 520;
  const baseViewport = page.getViewport({ scale: 1 });
  const scale = Math.max(0.7, Math.min(1.8, (containerWidth - 28) / baseViewport.width));
  const viewport = page.getViewport({ scale });
  const context = canvas.getContext("2d");
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  canvas.style.width = `${Math.floor(viewport.width)}px`;
  canvas.style.height = `${Math.floor(viewport.height)}px`;
  await page.render({ canvasContext: context, viewport }).promise;
  await renderPdfHighlightsToLayer(page, viewport, canvas, evidence, "#amendment-pdf-highlight-layer");
}

async function renderPdfHighlightsToLayer(page, viewport, canvas, evidence, layerSelector) {
  const layer = document.querySelector(layerSelector);
  if (!layer) return;
  layer.innerHTML = "";
  layer.style.width = canvas.style.width;
  layer.style.height = canvas.style.height;

  const textContent = await page.getTextContent();
  const matches = findHighlightMatches(textContent.items, evidence);
  if (!matches.length) {
    layer.innerHTML = `<div class="pdf-no-highlight">No exact text match found on this page</div>`;
    return;
  }

  const canvasRect = { width: canvas.width, height: canvas.height };
  matches.slice(0, 12).forEach((item) => {
    const rect = textItemRect(item, viewport, canvasRect);
    if (!rect) return;
    const mark = document.createElement("div");
    mark.className = "pdf-highlight-rect";
    mark.style.left = `${rect.left}px`;
    mark.style.top = `${rect.top}px`;
    mark.style.width = `${rect.width}px`;
    mark.style.height = `${rect.height}px`;
    layer.appendChild(mark);
  });
}

function findHighlightMatches(items, evidence) {
  const candidates = highlightCandidates(evidence);
  const normalizedItems = items
    .map((item) => ({ item, text: normalizeSearchText(item.str) }))
    .filter((row) => row.text.length >= 2);
  const direct = normalizedItems.filter((row) => candidates.some((candidate) => row.text.includes(candidate) || candidate.includes(row.text)));
  if (direct.length) return direct.map((row) => row.item);

  const clauseWords = normalizeSearchText(evidence.source_clause || "")
    .split(" ")
    .filter((word) => word.length >= 5);
  if (!clauseWords.length) return [];
  return normalizedItems
    .filter((row) => clauseWords.some((word) => row.text.includes(word)))
    .slice(0, 8)
    .map((row) => row.item);
}

function highlightCandidates(evidence) {
  const rawValues = [
    evidence.value,
    formatEvidenceValue(evidence),
    ...(String(evidence.value || "").match(/\d{1,2}[/-]\d{1,2}[/-]\d{4}/g) || []),
    ...(String(evidence.source_clause || "").match(/\$?\d[\d,]*(?:\.\d+)?/g) || []),
  ];
  return rawValues
    .flatMap((value) => {
      const text = normalizeSearchText(value);
      const moneyless = text.replace(/\$/g, "").replace(/,/g, "");
      return [text, moneyless];
    })
    .filter((value, index, values) => value.length >= 2 && values.indexOf(value) === index);
}

function normalizeSearchText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\u00a0/g, " ")
    .replace(/(\d{1,2})-(\d{1,2})-(\d{4})/g, "$1/$2/$3")
    .replace(/[^\w/$., ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function textItemRect(item, viewport, canvasRect) {
  if (!item.transform || !item.width) return null;
  const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
  const left = tx[4];
  const fontHeight = Math.hypot(tx[2], tx[3]) || item.height || 10;
  const top = tx[5] - fontHeight;
  const width = Math.max(18, item.width * viewport.scale);
  const height = Math.max(10, fontHeight * 1.15);
  if (left < -20 || top < -20 || left > canvasRect.width || top > canvasRect.height) return null;
  return { left, top, width, height };
}

document.addEventListener("click", async (event) => {
  if (event.target.matches("[data-command-backdrop]")) {
    closeCommandPalette();
    return;
  }

  if (event.target.matches("[data-guide-backdrop]")) {
    setState({ guidePanelOpen: false });
    return;
  }

  const notificationPopover = event.target.closest(".notification-popover");
  const notificationBell = event.target.closest("[data-action='toggleNotifications']");
  if (state.notificationsOpen && !notificationPopover && !notificationBell) {
    setState({ notificationsOpen: false });
  }

  const commandButton = event.target.closest("[data-command-key]");
  if (commandButton) {
    await runCommandPaletteItem(commandButton.dataset.commandKey || "");
    return;
  }

  const assetDetailButton = event.target.closest("[data-asset-register-detail]");
  if (assetDetailButton) {
    const selectedRow = assetRegisterRows().find((row) => row.rowId === (assetDetailButton.dataset.assetRegisterDetail || ""));
    setState({
      selectedAssetRegisterId: assetDetailButton.dataset.assetRegisterDetail || "",
      ...(selectedRow?.packageId ? { backendAssetPackageId: selectedRow.packageId } : {}),
    });
    return;
  }

  const propertyButton = event.target.closest("[data-property]");
  if (propertyButton && !event.target.closest("[data-portfolio-filter]")) {
    const property = propertyButton.dataset.property;
    if (property && propertyProfileMap()[property]) {
      const action = event.target.closest("[data-action]")?.dataset.action;
      if (action === "filterPortfolioProperty") {
        setState((current) => ({ ...current, view: "leases", portfolioFilters: { ...current.portfolioFilters, property } }));
      } else {
        setState({ view: "property", selectedProperty: property, helpKey: "" });
      }
      return;
    }
  }

  const queueButton = event.target.closest("[data-queue-view]");
  if (queueButton) {
    await openLeaseRoute(queueButton.dataset.queueView, queueButton.dataset.queueId, Number(queueButton.dataset.backendId) || null);
    return;
  }

  const guidedTaskButton = event.target.closest("[data-guided-task]");
  if (guidedTaskButton) {
    await openGuidedTask(guidedTaskButton);
    return;
  }

  const taskFilterButton = event.target.closest("[data-task-filter]");
  if (taskFilterButton) {
    setState({ taskQueueFilter: taskFilterButton.dataset.taskFilter || "all" });
    return;
  }

  const clearPaylineFilters = event.target.closest("[data-action='clearPaylineFilters']");
  if (clearPaylineFilters) {
    setState({
      paylineQueueFilters: { search: "", status: "", exception: "", due: "", property: "", vendor: "" },
      paylineSelectedInvoices: [],
    });
    return;
  }

  const paylineOpenInvoice = event.target.closest("[data-payline-open-invoice]");
  if (paylineOpenInvoice) {
    setState({ selectedPaylineInvoiceId: paylineOpenInvoice.dataset.paylineOpenInvoice, paylineCommentDraft: "", view: "payline-invoice" });
    return;
  }

  const paylineDecision = event.target.closest("[data-payline-decision]");
  if (paylineDecision) {
    const noteField = paylineDecision.closest("td")?.querySelector("[data-payline-approval-note]");
    const noteValue = noteField?.value || "";
    if (noteField) {
      state.paylineApprovalDecisionNotes = {
        ...(state.paylineApprovalDecisionNotes || {}),
        [paylineDecision.dataset.paylineInvoice]: noteValue,
      };
    }
    recordPaylineApprovalDecision(paylineDecision.dataset.paylineInvoice, paylineDecision.dataset.paylineDecision, noteValue);
    return;
  }

  const paylineVendorButton = event.target.closest("[data-payline-vendor]");
  if (paylineVendorButton) {
    setState({ selectedPaylineVendorId: paylineVendorButton.dataset.paylineVendor });
    return;
  }

  const paylineHandoffButton = event.target.closest("[data-payline-handoff]");
  if (paylineHandoffButton) {
    recordPaylineSuiteHandoff(paylineHandoffButton.dataset.paylineInvoice, paylineHandoffButton.dataset.paylineHandoff);
    return;
  }

  const addPaylineCommentButton = event.target.closest("[data-action='addPaylineComment']");
  if (addPaylineCommentButton) {
    addPaylineComment(addPaylineCommentButton.dataset.paylineInvoice);
    return;
  }

  const savePaylineCodingButton = event.target.closest("[data-action='savePaylineCoding']");
  if (savePaylineCodingButton) {
    savePaylineCodingReview(savePaylineCodingButton.dataset.paylineInvoice);
    return;
  }

  const loadPaylineFixturesButton = event.target.closest("[data-action='loadPaylineFixtures']");
  if (loadPaylineFixturesButton) {
    await loadPaylineFixtureCatalog();
    return;
  }

  const createPaylineFixtureButton = event.target.closest("[data-action='createPaylineFixtureInvoice']");
  if (createPaylineFixtureButton) {
    createPaylineFixtureInvoice();
    return;
  }

  const importPaylineScenarioButton = event.target.closest("[data-payline-scenario-import]");
  if (importPaylineScenarioButton) {
    importPaylineScenario(importPaylineScenarioButton.dataset.paylineScenarioImport);
    return;
  }

  const paylineFixtureMatchButton = event.target.closest("[data-payline-fixture-match]");
  if (paylineFixtureMatchButton) {
    const invoiceNumber = paylineFixtureMatchButton.dataset.paylineFixtureInvoice;
    const action = paylineFixtureMatchButton.dataset.paylineFixtureMatch;
    setState((current) => ({
      ...current,
      paylineFixtureMatchDecisions: {
        ...(current.paylineFixtureMatchDecisions || {}),
        [invoiceNumber]: action === "resolve" ? "Support reviewed for matching QA" : "Variance escalated to AP lead",
      },
    }));
    return;
  }

  const recordlineDrawerButton = event.target.closest("[data-recordline-drawer]");
  if (recordlineDrawerButton) {
    setState({ recordlineDrawer: { type: recordlineDrawerButton.dataset.recordlineDrawer || "", key: recordlineDrawerButton.dataset.recordlineKey || "" } });
    return;
  }

  const recordlineGovernanceAction = event.target.closest("[data-recordline-governance-action]");
  if (recordlineGovernanceAction) {
    await performRecordlineGovernanceAction(recordlineGovernanceAction.dataset.recordlineGovernanceAction || "", recordlineGovernanceAction.dataset.recordlineKey || "");
    return;
  }

  const viewButton = event.target.closest("[data-view]");
  if (viewButton) {
    const nextView = viewButton.dataset.view === "assets" ? "leases" : viewButton.dataset.view;
    setState({
      view: nextView,
      helpKey: "",
      notificationsOpen: false,
      ...(viewButton.dataset.camPropertyOpen ? { camProperty: viewButton.dataset.camPropertyOpen } : {}),
    });
  }

  const action = event.target.closest("[data-action]")?.dataset.action;
  if (action === "login") await loginUser();
  if (action === "logout") await logoutUser();
  if (action === "generate") {
    await extractUploadedLease();
  }
  if (action === "createSampleLease") {
    await createSampleLeasePackage();
  }
  if (action === "save") await saveDraft();
  if (action === "submit") setState({ view: "schedule" });
  if (action === "submitApproval") await workflowAction("submit", "approvals");
  if (action === "closeCertification") setState({ certificationOpen: false });
  if (action === "confirmSubmitApproval") await workflowAction("submit", "approvals");
  if (action === "approve") await workflowAction("approve", "record");
  if (action === "prepareSendBack") setState({ approvalDecisionMode: "sendBack" });
  if (action === "cancelSendBack") setState({ approvalDecisionMode: "" });
  if (action === "sendBack") await workflowAction("send-back", "workspace");
  if (action === "closeHelp") setState({ helpKey: "" });
  if (action === "openSchedule") setState({ view: "schedule", scheduleRows: "all" });
  if (action === "toggleRentSteps") setState((current) => ({ ...current, rentStepsExpanded: !current.rentStepsExpanded }));
  if (action === "resetPortfolioFilters") setState((current) => ({ ...current, portfolioFilters: structuredClone(initialState.portfolioFilters) }));
  if (action === "resetReportFilters") setState((current) => ({ ...current, reportFilters: structuredClone(initialState.reportFilters) }));
  if (action === "resetRecordlineFilters") setState({ recordlineFilters: { search: "", entity: "", property: "", status: "", source: "" }, recordlineDrawer: null });
  if (action === "closeRecordlineDrawer") setState({ recordlineDrawer: null });
  if (action === "refreshRecordlineGovernance") await loadRecordlineGovernanceState();
  if (action === "refreshRecordlineProduction") await loadRecordlineProductionState();
  if (action === "downloadSchedule") downloadSchedule();
  if (action === "loadAssetLineWorkflow") await loadAssetLineWorkflow(event.target.closest("[data-action]")?.dataset.assetWorkflow || "capitalization-review");
  if (action === "downloadDebtMemo") downloadDebtMemo();
  if (action === "downloadCovenantCertificate") downloadCovenantCertificate();
  if (action === "downloadLenderPackage") downloadLenderPackage();
  if (action === "addAsc470CashFlowRow") {
    setState((current) => ({
      asc470CashFlowDraft: [
        ...asc470CashFlowDraftRows(current.lease.operationalPersistence?.asc470_cash_flows || []),
        { period: asc470CashFlowDraftRows(current.lease.operationalPersistence?.asc470_cash_flows || []).length + 1, date: "", amount: "", reviewer_note: "" },
      ],
    }));
  }
  if (action === "saveAsc470CashFlows") await saveAsc470CashFlows();
  if (action === "saveReviewerOverride") await saveReviewerOverride();
  if (action === "persistCovenantPeriod") await persistCovenantPeriod();
  if (action === "lockCovenantPeriod") await lockCovenantPeriod();
  if (action === "saveTbImport") await saveTbImport();
  if (action === "savePackageWorkflow") await savePackageWorkflow();
  if (action === "lockPackageWorkflow") await lockPackageWorkflow();
  if (action === "downloadFullLeasePackage") downloadFullLeasePackage();
  if (action === "downloadAmendmentWorkpaper") downloadAmendmentWorkpaper();
  if (action === "downloadPdf") downloadPdf();
  if (action === "downloadAuditCsv") downloadAuditCsv();
  if (action === "downloadClosePackage") downloadClosePackage();
  if (action === "downloadDemoScript") downloadDemoScript();
  if (action === "downloadDemoLeaveBehind") downloadDemoLeaveBehind();
  if (action === "downloadProductionReadiness") downloadProductionReadiness();
  if (action === "downloadUserGuide") downloadUserGuide();
  if (action === "downloadPilotFindings") downloadPilotFindings();
  if (action === "resetPilotFindings") resetPilotQaFindings();
  if (action === "resetOnboardingSetup") resetOnboardingSetup();
  if (["focusOnboardingCompany", "focusAdminUser", "focusAdminProperty", "focusApprovalRules", "focusPilotQa"].includes(action)) focusAdminSetupTarget(action);
  if (action === "downloadCamAllocation") await downloadCamAllocation();
  if (action === "closeReportDrawer") setState({ reportDrawer: null });
  if (action === "closeAssetRegisterDrawer") setState({ selectedAssetRegisterId: "" });
  if (action === "replaceOriginalDocument") document.querySelector("#replace-original-document")?.click();
  if (action === "saveReviewChecklist") await saveReviewChecklist();
  if (action === "saveAdminUser") await saveAdminUser();
  if (action === "saveAdminProperty") await saveAdminProperty();
  if (action === "resetDemoData") await resetDemoData();
  if (action === "refreshDemoQaStatus") await refreshDemoQaStatus();
  if (action === "hideDemoDriftLeases") hideDemoDriftLeases();
  if (action === "showAllDemoLeases") showAllDemoLeases();
  if (action === "toggleCustomerMode") toggleCustomerMode();
  if (action === "toggleGettingStarted") toggleGettingStarted();
  if (action === "toggleSidebar") {
    const nextCollapsed = !state.sidebarCollapsed;
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(nextCollapsed));
    setState({ sidebarCollapsed: nextCollapsed });
  }
  if (action === "openGuidePanel") setState({ guidePanelOpen: true, guideTopic: guideTopicForCurrentView() });
  if (action === "closeGuidePanel") setState({ guidePanelOpen: false });
  if (action === "toggleNotifications") setState((current) => ({ ...current, notificationsOpen: !current.notificationsOpen }));
  if (action === "openCommandPalette") openCommandPalette();
  if (action === "closeCommandPalette") closeCommandPalette();
  if (action === "saveCurrentPortfolioView") saveCurrentView("portfolio");
  if (action === "saveCurrentReportView") saveCurrentView("reports");
  if (action === "toggleManualEntryMode") {
    setState((current) => ({
      ...current,
      extractionManualMode: !current.extractionManualMode,
      apiStatus: "success",
      apiMessage: !current.extractionManualMode ? "Manual entry mode is on. Edit missing fields and add support notes before submitting." : "Manual entry mode is off.",
    }));
  }
  if (action === "acceptEvidenceSource") {
    const key = event.target.closest("[data-evidence-review-key]")?.dataset.evidenceReviewKey;
    if (key) await saveEvidenceReview(key, "Accepted");
  }
  if (action === "prepareEvidenceSupport") {
    const key = event.target.closest("[data-evidence-review-key]")?.dataset.evidenceReviewKey;
    setState({ activeEvidenceSupportKey: key || "", evidenceSupportComment: "" });
  }
  if (action === "closeEvidenceDrawer") setState({ evidenceDrawerOpen: false, activeEvidenceSupportKey: "", evidenceSupportComment: "" });
  if (action === "closeApprovalDrawer") setState({ approvalDrawer: null });
  if (action === "openApprovalEvidenceWorkspace") {
    const key = event.target.closest("[data-approval-evidence-key]")?.dataset.approvalEvidenceKey || state.approvalDrawer?.key || "";
    const index = evidenceIndexForLeaseField(key);
    state.selectedEvidenceIndex = index;
    lastRenderedPdfKey = "";
    setState({ view: "workspace", selectedEvidenceIndex: index, approvalDrawer: null });
  }
  if (action === "closeCamDrawer") setState({ camDrawer: null });
  if (action === "cancelEvidenceSupport") setState({ activeEvidenceSupportKey: "", evidenceSupportComment: "" });
  if (action === "saveEvidenceSupport") {
    const key = event.target.closest("[data-evidence-review-key]")?.dataset.evidenceReviewKey;
    if (key) await saveEvidenceReview(key, "Needs Support", state.evidenceSupportComment);
  }
  if (action === "dismissDemoGuide") setState({ demoGuideDismissed: true });
  if (action === "demoGuideNext") runDemoGuideNext();
  if (action === "returnDemoLauncher") await returnToDemoLauncher();
  if (action === "demoOpenAudit") openDemoAuditLog();
  if (action === "startGuidedDemo") await startGuidedDemo();
  if (action === "resetStartGuidedDemo") await resetAndStartGuidedDemo();
  if (action === "finishGuidedDemo") await finishGuidedDemo();
  if (action === "closeDemoRecap") setState({ demoRecapOpen: false });
  if (action === "togglePresenterNotes") setState((current) => ({ ...current, presenterHidden: !current.presenterHidden }));
  if (action === "presenterNextScenario") await launchNextPresenterScenario();
  if (action === "toggleDemoActions") setState((current) => ({ ...current, showDemoActions: !current.showDemoActions }));
  if (action === "analyzeAmendment") await analyzeAmendment();
  if (action === "analyzeDemoAmendment") await analyzeAmendment(true);
  if (action === "createAmendmentVersion") await createAmendmentVersion();
  if (action === "cancelAmendmentPreview") cancelAmendmentPreview();
  if (action === "closeAmendmentDrawer") setState({ amendmentDrawer: null });
  if (action === "saveAmendmentFieldReview") await saveAmendmentFieldReview(event.target.closest("[data-field-review-key]")?.dataset.fieldReviewKey || "");
  if (action === "openVersionComparison") setState({ view: "record", recordTab: "comparison" });
  if (action === "acceptAmendment") await recordAmendmentDecision("Accepted recommendation", "");
  if (action === "overrideAmendment") {
    const reason = document.querySelector("[data-amendment-override]")?.value || "";
    if (!reason.trim()) {
      setState((current) => ({ ...current, amendment: { ...current.amendment, status: "error", message: "Enter an override reason before overriding the recommendation." } }));
    } else {
      await recordAmendmentDecision("Override", reason);
    }
  }

  const docDownload = event.target.closest("[data-doc-download]");
  if (docDownload) {
    downloadBackendDocument(docDownload.dataset.docDownload, docDownload.dataset.docTitle);
    return;
  }

  const docPreview = event.target.closest("[data-doc-preview]");
  if (docPreview) {
    openSignedPreview(docPreview.dataset.docPreview);
    return;
  }

  const help = event.target.closest("[data-help]");
  if (help) setState({ helpKey: help.dataset.help });

  const savedView = event.target.closest("[data-saved-view-kind]");
  if (savedView) {
    applySavedView(savedView.dataset.savedViewKind || "portfolio", savedView.dataset.savedViewKey || "");
    return;
  }

  const removeSavedViewButton = event.target.closest("[data-remove-saved-view-kind]");
  if (removeSavedViewButton) {
    removeSavedView(removeSavedViewButton.dataset.removeSavedViewKind || "portfolio", removeSavedViewButton.dataset.removeSavedViewKey || "");
    return;
  }

  const commentToggle = event.target.closest("[data-comment-toggle]");
  if (commentToggle) {
    setState((current) => ({ ...current, activeReviewCommentKey: current.activeReviewCommentKey === commentToggle.dataset.commentToggle ? "" : commentToggle.dataset.commentToggle }));
    return;
  }

  const commentClose = event.target.closest("[data-comment-close]");
  if (commentClose) {
    setState({ activeReviewCommentKey: "" });
    return;
  }

  const comparisonCommentToggle = event.target.closest("[data-comparison-comment-toggle]");
  if (comparisonCommentToggle) {
    setState((current) => ({ ...current, activeComparisonCommentKey: current.activeComparisonCommentKey === comparisonCommentToggle.dataset.comparisonCommentToggle ? "" : comparisonCommentToggle.dataset.comparisonCommentToggle }));
    return;
  }

  const comparisonCommentClose = event.target.closest("[data-comparison-comment-close]");
  if (comparisonCommentClose) {
    setState({ activeComparisonCommentKey: "" });
    return;
  }

  const amendmentDispositionButton = event.target.closest("[data-amendment-disposition]");
  if (amendmentDispositionButton) {
    await applyAmendmentFieldDisposition(amendmentDispositionButton.dataset.fieldReviewKey || "", amendmentDispositionButton.dataset.amendmentDisposition || "");
    return;
  }

  const commentClear = event.target.closest("[data-comment-clear]");
  if (commentClear) {
    updateFieldReview(commentClear.dataset.commentClear, { comment: "" }, false);
    setState({ activeReviewCommentKey: "" });
    return;
  }

  const attentionField = event.target.closest("[data-attention-field]");
  if (attentionField) {
    if (state.view === "workspace" && state.workspaceTab !== "terms") {
      const key = attentionField.dataset.attentionField;
      setState({ workspaceTab: "terms" });
      window.setTimeout(() => focusReviewField(key), 80);
    } else {
      focusReviewField(attentionField.dataset.attentionField);
    }
    return;
  }

  const guidanceTarget = event.target.closest("[data-guidance-target]");
  if (guidanceTarget) {
    focusGuidanceTarget(guidanceTarget.dataset.guidanceTarget);
    return;
  }

  const guideTopic = event.target.closest("[data-guide-topic]");
  if (guideTopic) {
    setState({ view: "guidance", guideTopic: guideTopic.dataset.guideTopic || "reviewer" });
    return;
  }

  const guideOpen = event.target.closest("[data-guide-open]");
  if (guideOpen) {
    setState({ guidePanelOpen: true, guideTopic: guideOpen.dataset.guideOpen || guideTopicForCurrentView() });
    return;
  }

  const camEvidenceToggle = event.target.closest("[data-cam-evidence-toggle]");
  if (camEvidenceToggle) {
    setState((current) => ({ ...current, activeCamEvidenceKey: current.activeCamEvidenceKey === camEvidenceToggle.dataset.camEvidenceToggle ? "" : camEvidenceToggle.dataset.camEvidenceToggle }));
    return;
  }

  const camStepButton = event.target.closest("[data-cam-step]");
  if (camStepButton) {
    setState({ camStep: camStepButton.dataset.camStep || "property", camDrawer: null });
    return;
  }

  const camDrawerButton = event.target.closest("[data-cam-drawer]");
  if (camDrawerButton) {
    setState({ camDrawer: { type: camDrawerButton.dataset.camDrawer || "", key: camDrawerButton.dataset.camDrawerKey || "" } });
    return;
  }

  const reportStepButton = event.target.closest("[data-report-step]");
  if (reportStepButton) {
    setState({ reportStep: reportStepButton.dataset.reportStep || "scope", reportDrawer: null });
    return;
  }

  const reportDrawerButton = event.target.closest("[data-report-drawer]");
  if (reportDrawerButton) {
    setState({ reportDrawer: { type: reportDrawerButton.dataset.reportDrawer || "", key: reportDrawerButton.dataset.reportDrawerKey || "" } });
    return;
  }

  const approvalStepButton = event.target.closest("[data-approval-step]");
  if (approvalStepButton) {
    setState({ approvalStep: approvalStepButton.dataset.approvalStep || "packet", approvalDrawer: null });
    return;
  }

  const amendmentStepButton = event.target.closest("[data-amendment-step]");
  if (amendmentStepButton) {
    setState({ amendmentStep: amendmentStepButton.dataset.amendmentStep || "analyze", amendmentDrawer: null });
    return;
  }

  const amendmentDrawerButton = event.target.closest("[data-amendment-drawer]");
  if (amendmentDrawerButton) {
    setState({ amendmentDrawer: { type: amendmentDrawerButton.dataset.amendmentDrawer || "", key: amendmentDrawerButton.dataset.amendmentDrawerKey || "" } });
    return;
  }

  const recordTab = event.target.closest("[data-record-tab]");
  if (recordTab) setState({ recordTab: recordTab.dataset.recordTab });

  const adminTab = event.target.closest("[data-admin-tab]");
  if (adminTab) {
    setState({ adminTab: adminTab.dataset.adminTab || "setup" });
    return;
  }

  const tableDensity = event.target.closest("[data-table-density]");
  if (tableDensity) {
    setState({ tableDensity: tableDensity.dataset.tableDensity || "comfortable" });
    return;
  }

  const evidenceCardButton = event.target.closest("[data-evidence-index]");
  if (evidenceCardButton) updateEvidenceSelectionOnly(Number(evidenceCardButton.dataset.evidenceIndex) || 0);

  const workspaceTab = event.target.closest("[data-workspace-tab]");
  if (workspaceTab) {
    setState({ workspaceTab: workspaceTab.dataset.workspaceTab || "terms", evidenceDrawerOpen: false });
    return;
  }

  const evidenceDrawerButton = event.target.closest("[data-open-evidence-drawer]");
  if (evidenceDrawerButton) {
    const index = Number(evidenceDrawerButton.dataset.evidenceIndex);
    const selectedIndex = Number.isFinite(index) ? index : evidenceIndexForLeaseField(evidenceDrawerButton.dataset.openEvidenceDrawer || "");
    state.selectedEvidenceIndex = selectedIndex;
    lastRenderedPdfKey = "";
    setState({ selectedEvidenceIndex: selectedIndex, evidenceDrawerOpen: true });
    return;
  }

  const qaAccept = event.target.closest("[data-qa-accept]");
  if (qaAccept) {
    state.selectedEvidenceIndex = Number(qaAccept.dataset.qaEvidenceIndex) || 0;
    lastRenderedPdfKey = "";
    await saveEvidenceReview(qaAccept.dataset.qaAccept || "", "Accepted");
    return;
  }

  const qaSupport = event.target.closest("[data-qa-support]");
  if (qaSupport) {
    const key = qaSupport.dataset.qaSupport || "";
    const index = Number(qaSupport.dataset.qaEvidenceIndex) || 0;
    state.selectedEvidenceIndex = index;
    lastRenderedPdfKey = "";
    setState({ selectedEvidenceIndex: index, activeEvidenceSupportKey: key, evidenceSupportComment: "" });
    return;
  }

  const evidenceFilterButton = event.target.closest("[data-evidence-filter]");
  if (evidenceFilterButton) setState({ evidenceFilter: evidenceFilterButton.dataset.evidenceFilter || "all" });

  const amendmentEvidenceCardButton = event.target.closest("[data-amendment-evidence-index]");
  if (amendmentEvidenceCardButton) {
    state.selectedAmendmentEvidenceIndex = Number(amendmentEvidenceCardButton.dataset.amendmentEvidenceIndex) || 0;
    lastRenderedAmendmentPdfKey = "";
    setState({ selectedAmendmentEvidenceIndex: state.selectedAmendmentEvidenceIndex });
  }

  const approverFieldButton = event.target.closest("[data-approver-field]");
  if (approverFieldButton) {
    const key = approverFieldButton.dataset.approverField;
    setState({ approvalDrawer: { type: "field", key } });
  }

  const sendbackTemplate = event.target.closest("[data-sendback-template]");
  if (sendbackTemplate) {
    setState({ approvalDecisionMode: "sendBack", sendBackReason: sendbackTemplate.dataset.sendbackTemplate || "" });
  }

  const demoScenario = event.target.closest("[data-demo-scenario]");
  if (demoScenario) {
    await launchDemoScenario(demoScenario.dataset.demoScenario || "");
  }

  const demoPreset = event.target.closest("[data-demo-preset]");
  if (demoPreset) {
    await launchDemoPreset(demoPreset.dataset.demoPreset || "executive");
  }

  const hideDemoLeaseButton = event.target.closest("[data-hide-demo-lease]");
  if (hideDemoLeaseButton) {
    hideDemoLease(hideDemoLeaseButton.dataset.hideDemoLease || "");
  }

  const demoRole = event.target.closest("[data-demo-role]");
  if (demoRole) {
    await launchDemoRole(demoRole.dataset.demoRole || "", demoRole.dataset.demoRoleView || "tasks");
  }

  const demoProgress = event.target.closest("[data-demo-progress]");
  if (demoProgress) {
    runDemoProgressStep(Number(demoProgress.dataset.demoProgress) || 0);
    return;
  }

  const demoLogin = event.target.closest("[data-demo-login]");
  if (demoLogin) {
    setState((current) => ({ ...current, ...applyLocalDemoLogin(demoLogin.dataset.demoLogin) }));
  }
});

document.addEventListener("change", async (event) => {
  const paylineFixtureInput = event.target.closest("#payline-fixture-file");
  if (paylineFixtureInput) {
    const file = paylineFixtureInput.files?.[0] || null;
    const localExtractionRun = runPaylineExtractionPipeline(file);
    setState({
      paylineUploadedFixture: file ? { name: file.name, size: file.size, type: file.type || "document" } : null,
      paylineExtractionRuns: localExtractionRun ? [localExtractionRun, ...(state.paylineExtractionRuns || [])] : state.paylineExtractionRuns,
      paylineFixtureStatus: file ? `Local file selected: ${file.name}` : state.paylineFixtureStatus,
    });
    if (file && paylineBackendSyncEnabled()) {
      setState({ apiStatus: "loading", apiMessage: "Uploading invoice and running extraction..." });
      try {
        const payload = await uploadPaylineInvoiceForExtraction(file);
        const invoice = payload?.invoice;
        const extractionRun = payload?.extraction
          ? {
              ...payload.extraction,
              invoiceId: invoice?.id,
              fileName: file.name,
              provider: payload.extraction.provider,
              status: payload.extraction.status,
              confidence: Math.round(Number(payload.extraction.confidence || 0) * 100),
              audit: `Extraction run persisted through PayLine API with ${payload.extraction.provider}; review remains required.`,
            }
          : null;
        if (invoice?.id) {
          setState((current) => ({
            ...current,
            apiStatus: "success",
            apiMessage: "Invoice extracted and saved for AP review.",
            paylineUploadedFixture: { name: file.name, size: file.size, type: file.type || "document" },
            paylineScenarioInvoices: paylineInvoices.some((item) => item.id === invoice.id) || (current.paylineScenarioInvoices || []).some((item) => item.id === invoice.id)
              ? current.paylineScenarioInvoices
              : [...(current.paylineScenarioInvoices || []), invoice],
            paylineInvoiceOverrides: { ...(current.paylineInvoiceOverrides || {}), [invoice.id]: invoice },
            paylineExtractionRuns: extractionRun ? [extractionRun, ...(current.paylineExtractionRuns || [])] : current.paylineExtractionRuns,
            selectedPaylineInvoiceId: invoice.id,
            paylineFixtureStatus: `${invoice.id} extracted from ${file.name}`,
          }));
          return;
        }
      } catch (error) {
        setState({ apiStatus: "error", apiMessage: `Backend extraction unavailable; using local review fallback. ${error.message}` });
      }
    }
    if (localExtractionRun) queueMicrotask(() => syncPaylineExtractionRunToBackend(localExtractionRun));
    return;
  }

  const fileInput = event.target.closest("#lease-file");
  if (fileInput) {
    selectedLeaseFile = fileInput.files?.[0] || null;
    const fileName = selectedLeaseFile?.name || "Uploaded lease.pdf";
    const pdfUrl = selectedLeaseFile ? URL.createObjectURL(selectedLeaseFile) : "";
    selectedLeaseBytes = selectedLeaseFile ? new Uint8Array(await selectedLeaseFile.arrayBuffer()) : null;
    loadedPdfDocument = null;
    lastRenderedPdfKey = "";
    setState((current) => ({ ...current, selectedEvidenceIndex: 0, upload: { ...current.upload, hasFile: true, fileName, pdfUrl } }));
  }

  const amendmentInput = event.target.closest("#amendment-file");
  if (amendmentInput) {
    selectedAmendmentFile = amendmentInput.files?.[0] || null;
    selectedAmendmentBytes = selectedAmendmentFile?.type === "application/pdf" ? new Uint8Array(await selectedAmendmentFile.arrayBuffer()) : null;
    loadedAmendmentPdfDocument = null;
    lastRenderedAmendmentPdfKey = "";
    setState((current) => ({
      ...current,
      selectedAmendmentEvidenceIndex: 0,
      amendment: {
        ...current.amendment,
        fileName: selectedAmendmentFile?.name || "",
        status: selectedAmendmentFile ? "ready" : "idle",
        message: selectedAmendmentFile ? "Amendment uploaded. Run analysis when ready." : "",
      },
    }));
  }

  const replacementInput = event.target.closest("#replace-original-document");
  if (replacementInput) {
    await replaceOriginalDocument(replacementInput.files?.[0] || null);
    replacementInput.value = "";
  }

  const uploadKey = event.target.dataset.upload;
  if (uploadKey) {
    const value = event.target.value.replace(/^Select .+$/, "");
    const rule = uploadKey === "property" ? approvalRuleForProperty(value) : null;
    setState((current) => ({
      ...current,
      upload: { ...current.upload, [uploadKey]: value },
      lease: uploadKey === "reviewer" ? { ...current.lease, reviewer: value || current.lease.reviewer }
        : uploadKey === "approver" ? { ...current.lease, approver: value || current.lease.approver }
          : uploadKey === "property" ? {
            ...current.lease,
            property: value || current.lease.property,
            propertyId: rule?.property_id || current.lease.propertyId,
            reviewer: current.user,
            approver: rule?.approver_name || current.lease.approver,
          }
            : current.lease,
    }));
  }

  const portfolioFilter = event.target.dataset.portfolioFilter;
  if (portfolioFilter) {
    setState((current) => ({
      ...current,
      portfolioFilters: { ...current.portfolioFilters, [portfolioFilter]: event.target.value },
    }));
  }

  const reportFilter = event.target.dataset.reportFilter;
  if (reportFilter) {
    setState((current) => ({
      ...current,
      reportFilters: { ...current.reportFilters, [reportFilter]: event.target.value },
    }));
  }

  const packageWorkflowField = event.target.dataset.packageWorkflowField;
  if (packageWorkflowField) {
    state.packageWorkflowDraft = { ...(state.packageWorkflowDraft || {}), [packageWorkflowField]: event.target.value };
  }

  if (event.target.matches("[data-cam-property]")) setState({ camProperty: event.target.value });
  if (event.target.matches("[data-cam-year]")) setState({ camYear: event.target.value });
  if (event.target.matches("[data-cam-allocation-basis]")) setState({ camAllocationBasis: event.target.value });
  if (event.target.matches("[data-cam-vacancy-treatment]")) setState({ camVacancyTreatment: event.target.value });
  const camCategoryIndex = event.target.dataset.camCategoryIndex;
  const camCategoryField = event.target.dataset.camCategoryField;
  if (camCategoryIndex !== undefined && camCategoryField) {
    setState((current) => ({
      ...current,
      camCategories: current.camCategories.map((item, index) => index === Number(camCategoryIndex) ? { ...item, [camCategoryField]: event.target.value } : item),
    }));
  }
  const camTreatmentKeyValue = event.target.dataset.camTreatmentKey;
  const camTreatmentField = event.target.dataset.camTreatmentField;
  if (camTreatmentKeyValue && camTreatmentField) {
    setState((current) => ({
      ...current,
      camTreatmentDrafts: {
        ...current.camTreatmentDrafts,
        [camTreatmentKeyValue]: {
          ...(current.camTreatmentDrafts[camTreatmentKeyValue] || {}),
          [camTreatmentField]: event.target.value,
        },
      },
    }));
  }

  const leaseKey = event.target.dataset.lease;
  if (leaseKey) {
    updateLeaseField(leaseKey, event.target.value);
  }

  const calendarKey = event.target.dataset.calendar;
  if (calendarKey) {
    updateLeaseField(calendarKey, fromIsoDate(event.target.value));
  }

  const rentIndex = event.target.dataset.rentStep;
  const rentField = event.target.dataset.rentField;
  if (rentIndex !== undefined && rentField) {
    updateRentStep(Number(rentIndex), rentField, event.target.value);
  }

  const reviewStatusKey = event.target.dataset.reviewStatus;
  if (reviewStatusKey) updateFieldReview(reviewStatusKey, { status: event.target.value }, true);

  const reviewReviewedKey = event.target.dataset.reviewReviewed;
  if (reviewReviewedKey) updateFieldReview(reviewReviewedKey, { status: event.target.checked ? "Reviewed" : "AI Extracted" }, true);

  const adminDraftKey = event.target.dataset.adminDraft;
  if (adminDraftKey) {
    const value = event.target.type === "checkbox" ? event.target.checked : event.target.value;
    setState((current) => ({ ...current, adminDraft: { ...current.adminDraft, [adminDraftKey]: value } }));
  }

  const pilotStatusKey = event.target.dataset.pilotStatus;
  if (pilotStatusKey) updatePilotQaFinding(pilotStatusKey, { status: event.target.value });

  const pilotSeverityKey = event.target.dataset.pilotSeverity;
  if (pilotSeverityKey) updatePilotQaFinding(pilotSeverityKey, { severity: event.target.value });

  const onboardingFieldKey = event.target.dataset.onboardingField;
  if (onboardingFieldKey) {
    const value = event.target.type === "checkbox" ? event.target.checked : event.target.value;
    updateOnboardingSetup({ [onboardingFieldKey]: value });
  }

  const paylineFilterKey = event.target.dataset.paylineFilter;
  if (paylineFilterKey) {
    setState((current) => ({
      ...current,
      paylineQueueFilters: { ...(current.paylineQueueFilters || {}), [paylineFilterKey]: event.target.value },
    }));
  }

  if (event.target.matches("[data-payline-fixture-select]")) {
    setState({ selectedPaylineFixtureIndex: Number(event.target.value) || 0 });
    return;
  }

  if (event.target.matches("[data-payline-role]")) {
    setState({ paylineRole: event.target.value });
    return;
  }

  const scenarioStatusId = event.target.dataset.paylineScenarioStatus;
  if (scenarioStatusId) {
    updatePaylineScenarioReview(scenarioStatusId, { status: event.target.value });
    return;
  }

  const codingField = event.target.dataset.paylineCodingField;
  const codingInvoice = event.target.dataset.paylineCodingInvoice;
  if (codingField && codingInvoice) {
    setState((current) => ({
      ...current,
      paylineCodingDrafts: {
        ...(current.paylineCodingDrafts || {}),
        [codingInvoice]: {
          ...((current.paylineCodingDrafts || {})[codingInvoice] || {}),
          [codingField]: event.target.value,
        },
      },
      paylineCodingStatus: { ...(current.paylineCodingStatus || {}), [codingInvoice]: "Unsaved coding changes" },
    }));
    return;
  }

  const paylineApprovalNoteId = event.target.dataset.paylineApprovalNote;
  if (paylineApprovalNoteId) {
    setState((current) => ({
      ...current,
      paylineApprovalDecisionNotes: {
        ...(current.paylineApprovalDecisionNotes || {}),
        [paylineApprovalNoteId]: event.target.value,
      },
    }));
    return;
  }

  const paylineSelectId = event.target.dataset.paylineSelect;
  if (paylineSelectId) {
    setState((current) => ({
      ...current,
      paylineSelectedInvoices: event.target.checked
        ? [...new Set([...(current.paylineSelectedInvoices || []), paylineSelectId])]
        : (current.paylineSelectedInvoices || []).filter((id) => id !== paylineSelectId),
    }));
  }

  const recordlineFilterKey = event.target.dataset.recordlineFilter;
  if (recordlineFilterKey) {
    setState((current) => ({
      ...current,
      recordlineFilters: { ...(current.recordlineFilters || {}), [recordlineFilterKey]: event.target.value },
      recordlineDrawer: null,
    }));
    return;
  }

  const ruleProperty = event.target.dataset.ruleProperty;
  const ruleField = event.target.dataset.ruleField;
  if (ruleProperty && ruleField) {
    const value = event.target.type === "checkbox" ? event.target.checked : event.target.value;
    await saveApprovalRule(ruleProperty, { [ruleField]: value });
  }

  if (event.target.matches(".role-select")) setState({ role: event.target.value });
  if (event.target.matches(".user-select")) {
    const user = event.target.value;
    setState({ user, role: syncRoleForUser(user), apiMessage: "" });
  }
  if (event.target.matches("[data-schedule-rows]")) setState({ scheduleRows: event.target.value });
  if (event.target.matches("[data-checklist-certify]")) refreshCertificationSubmitState();
  if (event.target.matches("[data-comparison-changed-only]")) setState({ comparisonChangedOnly: event.target.checked });
  const comparisonDispositionKey = event.target.dataset.comparisonDisposition;
  if (comparisonDispositionKey) {
    setState((current) => ({
      ...current,
      comparisonReviewDrafts: {
        ...current.comparisonReviewDrafts,
        [comparisonDispositionKey]: { ...(current.comparisonReviewDrafts[comparisonDispositionKey] || {}), disposition: event.target.value },
      },
    }));
  }
  const comparisonSourceVerifiedKey = event.target.dataset.comparisonSourceVerified;
  if (comparisonSourceVerifiedKey) {
    setState((current) => ({
      ...current,
      comparisonReviewDrafts: {
        ...current.comparisonReviewDrafts,
        [comparisonSourceVerifiedKey]: { ...(current.comparisonReviewDrafts[comparisonSourceVerifiedKey] || {}), sourceVerified: event.target.checked },
      },
    }));
  }

  const loginKey = event.target.dataset.login;
  if (loginKey) {
    setState((current) => ({ ...current, loginDraft: { ...current.loginDraft, [loginKey]: event.target.value } }));
  }
});

document.addEventListener("input", (event) => {
  if (event.target.matches("[data-command-search]")) {
    state.commandQuery = event.target.value;
    render();
    requestAnimationFrame(() => document.querySelector("[data-command-search]")?.focus());
    return;
  }

  const paylineFilterKey = event.target.dataset.paylineFilter;
  if (paylineFilterKey) {
    state.paylineQueueFilters = { ...(state.paylineQueueFilters || {}), [paylineFilterKey]: event.target.value };
    render();
    requestAnimationFrame(() => document.querySelector(`[data-payline-filter="${CSS.escape(paylineFilterKey)}"]`)?.focus());
    return;
  }

  const recordlineFilterKey = event.target.dataset.recordlineFilter;
  if (recordlineFilterKey) {
    state.recordlineFilters = { ...(state.recordlineFilters || {}), [recordlineFilterKey]: event.target.value };
    state.recordlineDrawer = null;
    render();
    requestAnimationFrame(() => document.querySelector(`[data-recordline-filter="${CSS.escape(recordlineFilterKey)}"]`)?.focus());
    return;
  }

  if (event.target.matches("[data-payline-comment-draft]")) {
    state.paylineCommentDraft = event.target.value;
    return;
  }

  if (event.target.matches("[data-payline-audit-filter]")) {
    state.paylineAuditFilter = event.target.value;
    render();
    requestAnimationFrame(() => document.querySelector("[data-payline-audit-filter]")?.focus());
    return;
  }

  const scenarioNoteId = event.target.dataset.paylineScenarioNote;
  if (scenarioNoteId) {
    state.paylineScenarioReviews = {
      ...(state.paylineScenarioReviews || {}),
      [scenarioNoteId]: { ...((state.paylineScenarioReviews || {})[scenarioNoteId] || {}), note: event.target.value },
    };
    savePaylinePilotState(state);
    return;
  }

  const codingField = event.target.dataset.paylineCodingField;
  const codingInvoice = event.target.dataset.paylineCodingInvoice;
  if (codingField && codingInvoice) {
    state.paylineCodingDrafts = {
      ...(state.paylineCodingDrafts || {}),
      [codingInvoice]: {
        ...((state.paylineCodingDrafts || {})[codingInvoice] || {}),
        [codingField]: event.target.value,
      },
    };
    state.paylineCodingStatus = { ...(state.paylineCodingStatus || {}), [codingInvoice]: "Unsaved coding changes" };
    savePaylinePilotState(state);
    return;
  }

  const paylineApprovalNoteId = event.target.dataset.paylineApprovalNote;
  if (paylineApprovalNoteId) {
    state.paylineApprovalDecisionNotes = {
      ...(state.paylineApprovalDecisionNotes || {}),
      [paylineApprovalNoteId]: event.target.value,
    };
    return;
  }

  if (event.target.matches("[data-checklist-comment]")) refreshCertificationSubmitState();

  const leaseKey = event.target.dataset.lease;
  if (leaseKey) updateLeaseFieldSilently(leaseKey, event.target.value);

  const rentIndex = event.target.dataset.rentStep;
  const rentField = event.target.dataset.rentField;
  if (rentIndex !== undefined && rentField) updateRentStepSilently(Number(rentIndex), rentField, event.target.value);

  const asc470Index = event.target.dataset.asc470CashFlow;
  const asc470Field = event.target.dataset.asc470Field;
  if (asc470Index !== undefined && asc470Field) {
    const rows = asc470CashFlowDraftRows(state.lease.operationalPersistence?.asc470_cash_flows || []).map((row) => ({ ...row }));
    rows[Number(asc470Index)] = { ...(rows[Number(asc470Index)] || {}), [asc470Field]: event.target.value };
    state.asc470CashFlowDraft = rows;
  }

  const overrideField = event.target.dataset.reviewerOverrideField;
  if (overrideField) {
    state.reviewerOverrideDraft = { ...(state.reviewerOverrideDraft || {}), [overrideField]: event.target.value };
  }

  if (event.target.matches("[data-covenant-period-draft]")) {
    state.covenantPeriodDraft = event.target.value;
  }

  if (event.target.matches("[data-tb-import-source]")) {
    state.tbImportSource = event.target.value;
  }

  const packageWorkflowField = event.target.dataset.packageWorkflowField;
  if (packageWorkflowField) {
    state.packageWorkflowDraft = { ...(state.packageWorkflowDraft || {}), [packageWorkflowField]: event.target.value };
  }

  const reviewCommentKey = event.target.dataset.reviewComment;
  if (reviewCommentKey) updateFieldReview(reviewCommentKey, { comment: event.target.value }, false);

  if (event.target.matches("[data-amendment-override]")) {
    state.amendment = { ...state.amendment, overrideReason: event.target.value };
  }

  if (event.target.matches("[data-evidence-support-comment]")) {
    state.evidenceSupportComment = event.target.value;
  }

  const comparisonNoteKey = event.target.dataset.comparisonNote;
  if (comparisonNoteKey) {
    state.comparisonReviewDrafts = {
      ...state.comparisonReviewDrafts,
      [comparisonNoteKey]: { ...(state.comparisonReviewDrafts[comparisonNoteKey] || {}), note: event.target.value },
    };
  }

  if (event.target.matches("[data-month-filter]")) setState({ monthFilter: event.target.value });

  const adminDraftKey = event.target.dataset.adminDraft;
  if (adminDraftKey) {
    state.adminDraft = { ...state.adminDraft, [adminDraftKey]: event.target.value };
  }

  const pilotNoteKey = event.target.dataset.pilotNote;
  if (pilotNoteKey) {
    const findings = {
      ...defaultPilotQaFindings(),
      ...(state.pilotQaFindings || {}),
      [pilotNoteKey]: {
        ...(state.pilotQaFindings?.[pilotNoteKey] || defaultPilotQaFindings()[pilotNoteKey] || {}),
        note: event.target.value,
        updatedAt: nowAuditDisplay(),
      },
    };
    state.pilotQaFindings = findings;
    savePilotQaFindings(findings);
  }

  const onboardingFieldKey = event.target.dataset.onboardingField;
  if (onboardingFieldKey) {
    const setup = { ...defaultOnboardingSetup(), ...(state.onboardingSetup || {}), [onboardingFieldKey]: event.target.value };
    state.onboardingSetup = setup;
    saveOnboardingSetup(setup);
  }

  const loginKey = event.target.dataset.login;
  if (loginKey) {
    state.loginDraft = { ...state.loginDraft, [loginKey]: event.target.value };
  }
});

document.addEventListener("focusin", (event) => {
  const leaseKey = event.target.dataset.lease;
  if (leaseKey) {
    captureEditBaseline(leaseKey, leaseFieldValue(leaseKey));
    updateEvidenceSelectionOnly(evidenceIndexForLeaseField(reviewKeyForLeaseField(leaseKey)));
  }

  const calendarKey = event.target.dataset.calendar;
  if (calendarKey) captureEditBaseline(calendarKey, state.lease[calendarKey]);

  const rentIndex = event.target.dataset.rentStep;
  const rentField = event.target.dataset.rentField;
  if (rentIndex !== undefined && rentField) {
    const step = state.lease.rentSteps[Number(rentIndex)] || {};
    captureEditBaseline(rentEditKey(Number(rentIndex), rentField), rentField === "rent" ? money(step.rent) : step[rentField]);
  }
});

document.addEventListener("keydown", async (event) => {
  const tagName = event.target?.tagName?.toLowerCase();
  const typing = ["input", "textarea", "select"].includes(tagName);
  if ((event.key === "/" && !typing) || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k")) {
    event.preventDefault();
    openCommandPalette();
  }
  if (event.key === "Escape" && state.commandPaletteOpen) {
    event.preventDefault();
    closeCommandPalette();
  }
  if (event.key === "Escape" && state.guidePanelOpen) {
    event.preventDefault();
    setState({ guidePanelOpen: false });
  }
  if (event.key === "Escape" && state.notificationsOpen) {
    event.preventDefault();
    setState({ notificationsOpen: false });
  }
  if (event.key === "Enter" && state.commandPaletteOpen && event.target?.matches?.("[data-command-search]")) {
    event.preventDefault();
    const query = state.commandQuery.trim().toLowerCase();
    const first = commandPaletteItems(query).find((item) => !query || commandSearchText(item).includes(query));
    if (first) await runCommandPaletteItem(first.key);
  }
});

function updateLeaseField(key, value) {
  if (!canEditLease()) return;
  const oldValue = editBaselines.has(key) ? editBaselines.get(key) : leaseFieldValue(key);
  const changed = normalizeAuditValue(oldValue) !== normalizeAuditValue(value);
  editBaselines.delete(key);
  const reviewKey = reviewKeyForLeaseField(key);
  const leaseLabel = reviewFieldLabels[reviewKey] || key;
  setState((current) => ({
    ...current,
    audit: changed ? auditWithFieldChange(current.audit, leaseLabel, oldValue, value) : current.audit,
    lease: leaseWithField(current.lease, key, value, {
      backendWarnings: [],
      fieldReviews: changed ? nextFieldReviews(current.lease.fieldReviews, reviewKey, { status: "User Edited" }) : current.lease.fieldReviews,
    }),
  }));
}

function updateLeaseFieldSilently(key, value) {
  if (!canEditLease()) return;
  state.lease = leaseWithField(state.lease, key, value, { backendWarnings: [] });
  updateValidationOnly();
}

function reviewKeyForLeaseField(key) {
  return String(key || "").startsWith("cam.") ? "camTerms" : key;
}

function leaseFieldValue(key) {
  if (String(key || "").startsWith("cam.")) {
    const camKey = key.split(".")[1];
    return normalizeCamTerms(state.lease.camTerms || {})[camKey] || "";
  }
  return state.lease[key];
}

function leaseWithField(lease, key, value, patch = {}) {
  if (String(key || "").startsWith("cam.")) {
    const camKey = key.split(".")[1];
    return {
      ...lease,
      ...patch,
      camTerms: {
        ...normalizeCamTerms(lease.camTerms || {}),
        [camKey]: value,
      },
    };
  }
  return { ...lease, ...patch, [key]: value };
}

function updateRentStep(index, field, value) {
  if (!canEditLease()) return;
  const key = rentEditKey(index, field);
  const oldValue = editBaselines.has(key) ? editBaselines.get(key) : rentDisplayValue(state.lease.rentSteps[index], field);
  const nextValue = field === "rent" ? money(Number(value.replace(/[$,]/g, "")) || 0) : value;
  const changed = normalizeAuditValue(oldValue) !== normalizeAuditValue(nextValue);
  editBaselines.delete(key);
  setState((current) => ({
    ...current,
    audit: changed ? auditWithFieldChange(current.audit, `Rent step ${index + 1} ${rentFieldLabel(field)}`, oldValue, nextValue) : current.audit,
    lease: {
      ...current.lease,
      backendWarnings: [],
      rentSteps: current.lease.rentSteps.map((step, stepIndex) => {
        if (stepIndex !== index) return step;
        if (field === "rent") return { ...step, rent: Number(value.replace(/[$,]/g, "")) || 0 };
        return { ...step, [field]: value };
      }),
    },
  }));
}

function updateRentStepSilently(index, field, value) {
  if (!canEditLease()) return;
  state.lease = {
    ...state.lease,
    backendWarnings: [],
    rentSteps: state.lease.rentSteps.map((step, stepIndex) => {
      if (stepIndex !== index) return step;
      if (field === "rent") return { ...step, rent: Number(value.replace(/[$,]/g, "")) || 0 };
      return { ...step, [field]: value };
    }),
  };
  updateValidationOnly();
}

function captureEditBaseline(key, value) {
  if (!editBaselines.has(key)) editBaselines.set(key, value ?? "");
}

function rentEditKey(index, field) {
  return `rent:${index}:${field}`;
}

function rentFieldLabel(field) {
  return { start: "start date", end: "end date", rent: "monthly rent" }[field] || field;
}

function rentDisplayValue(step = {}, field) {
  return field === "rent" ? money(step.rent) : step[field] || "";
}

function normalizeAuditValue(value) {
  return String(value ?? "").trim();
}

function updateFieldReview(key, patch, renderAfterUpdate) {
  if (!canEditLease()) return;
  const next = nextFieldReviews(state.lease.fieldReviews, key, patch);
  state.lease = { ...state.lease, fieldReviews: next };
  if (renderAfterUpdate) render();
}

function focusReviewField(key) {
  if (!key) return;
  const field = document.querySelector(`[data-term-key="${CSS.escape(key)}"]`);
  if (!field) return;
  field.scrollIntoView({ behavior: "smooth", block: "center" });
  field.classList.add("attention-pulse");
  window.setTimeout(() => field.classList.remove("attention-pulse"), 1400);
  const input = field.querySelector("[data-lease], [data-rent-step], input, select, textarea");
  input?.focus?.({ preventScroll: true });
}

function focusGuidanceTarget(selector) {
  if (!selector) return;
  const target = document.querySelector(selector);
  if (!target) return;
  target.scrollIntoView({ behavior: "smooth", block: "center" });
  target.classList.add("attention-pulse");
  window.setTimeout(() => target.classList.remove("attention-pulse"), 1400);
}

function nextFieldReviews(reviews, key, patch) {
  const normalized = normalizeFieldReviews(reviews);
  return { ...normalized, [key]: { ...normalized[key], ...patch } };
}

function auditWithFieldChange(audit, label, oldValue, newValue) {
  return [[nowAuditDisplay(), state.user, "Field Updated", `${label}: ${oldValue || "Blank"} changed to ${newValue || "Blank"}`], ...audit];
}

function nowAuditDisplay() {
  return new Date().toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function updateValidationOnly() {
  const blockers = blockingLeaseErrors(state.lease);
  const warnings = validateLease(state.lease);
  const banner = document.querySelector("#validation-banner");
  if (banner) banner.innerHTML = validationMarkup(warnings, blockers);
  const checklist = document.querySelector("#pre-submit-checklist");
  if (checklist) checklist.outerHTML = preSubmitChecklistMarkup(preSubmitChecklist());
  const submit = document.querySelector("#submit-approval-button");
  if (submit) submit.disabled = !canSubmitForApproval();
}

function updateEvidenceSelectionOnly(index) {
  state.selectedEvidenceIndex = index;
  lastRenderedPdfKey = "";
  document.querySelectorAll("[data-evidence-index]").forEach((card) => {
    card.classList.toggle("selected", Number(card.dataset.evidenceIndex) === index);
  });
  const selectedEvidence = currentEvidenceList()[index];
  const callout = document.querySelector(".highlight-callout");
  if (callout && selectedEvidence) {
    callout.outerHTML = evidenceDetailCallout(selectedEvidence, { canReview: canEditLease() });
  }
  queuePdfRender();
}

render();
initializeAuth();
