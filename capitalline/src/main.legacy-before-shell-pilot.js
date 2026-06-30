const BRAND_SYMBOL_SRC = "./assets/brand/property-line-symbol.png";
const SIDEBAR_COLLAPSED_KEY = "capitalline_sidebar_collapsed";
const API_BASE = "http://127.0.0.1:8000/api";

const money = (value) => new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
}).format(value);

const percent = (value) => `${Number(value).toFixed(value < 1 ? 2 : 1)}%`;

const app = document.querySelector("#app");

const state = {
  activeView: "dashboard",
  selectedInvestorId: "inv-aurora",
  selectedAgreementId: "agr-oa-2025",
  selectedActivityId: "act-dist-q1",
  selectedReportId: "rep-waterfall",
  drawer: null,
  sidebarCollapsed: localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true",
  waterfallStep: "Structure",
  conceptView: "command",
  apiStatus: "loading",
  apiMessage: "Loading repository-backed CapitalLine data.",
  toast: "",
  workflowKind: "Contribution",
};

const navItems = [
  ["dashboard", "Command Center", "command"],
  ["onboarding", "Onboarding", "onboarding"],
  ["ownership", "Ownership", "ownership"],
  ["agreements", "Agreements", "agreements"],
  ["activity", "Capital Activity", "activity"],
  ["waterfalls", "Waterfalls", "waterfalls"],
  ["investors", "Investors", "investors"],
  ["reports", "Reports & Packages", "reports"],
  ["approvals", "Approvals", "approvals"],
  ["audit", "Audit", "audit"],
  ["pilot", "Pilot Walkthrough", "pilot"],
  ["concepts", "UI Concepts", "concepts"],
  ["settings", "Settings", "settings"],
];

const navSections = [
  ["Operate", ["dashboard", "ownership", "agreements", "activity", "waterfalls"]],
  ["Review", ["investors", "reports", "approvals", "audit"]],
  ["Prepare", ["onboarding", "pilot", "concepts", "settings"]],
];

const conceptDirections = [
  {
    id: "command",
    name: "Capital Command Center",
    short: "Priority-first",
    promise: "Everything important is immediately visible.",
  },
  {
    id: "guided",
    name: "Guided Capital Workflow",
    short: "Step-by-step",
    promise: "The platform walks the user through difficult processes safely.",
  },
  {
    id: "workspace",
    name: "Workspace + Context Drawer",
    short: "Focused review",
    promise: "Powerful, but calm.",
  },
  {
    id: "table",
    name: "Institutional Table-First UI",
    short: "Advanced operator",
    promise: "High-end institutional operations software.",
  },
  {
    id: "executive",
    name: "Executive Oversight UI",
    short: "Leadership posture",
    promise: "I can trust the platform and understand operational risk instantly.",
  },
];

const workflowUsers = {
  preparer: "Maya Patel",
  reviewer: "Jordan Ellis",
  approver: "Nina Brooks",
};

const fallbackData = {
  metrics: [
    { label: "Total committed capital", value: 128500000, sub: "Across 7 active vehicles", tone: "blue" },
    { label: "Funded capital", value: 93200000, sub: "72.5% of commitments funded", tone: "green" },
    { label: "Unfunded commitments", value: 35300000, sub: "Next call planned for Jun 2026", tone: "amber" },
    { label: "Latest distribution", value: 4200000, sub: "Q1 2026 approved package", tone: "blue" },
  ],
  dashboard: {
    pendingCapitalCalls: 2,
    pendingRedemptions: 1,
    openApprovals: 8,
    ownershipExceptions: 4,
    waterfallReadiness: 86,
    reportingStatus: "Support package 74% assembled",
  },
  entities: [
    { id: "holdco", name: "Summit Property Holdings", type: "HoldCo", ownership: "100.0%", status: "Approved", capital: 128500000, children: ["fund"] },
    { id: "fund", name: "CapitalLine Real Estate Fund I LP", type: "Fund Entity", ownership: "100.0%", status: "Review", capital: 118000000, children: ["propco", "gp", "lp"] },
    { id: "propco", name: "Riverside Industrial PropCo LLC", type: "Property-level LLC", ownership: "92.0%", status: "Approved", capital: 76600000, children: [] },
    { id: "gp", name: "Summit GP Promote LLC", type: "GP Entity", ownership: "8.0%", status: "Pending approval", capital: 1400000, children: [] },
    { id: "lp", name: "LP Investor Pool", type: "LP Layer", ownership: "84.0%", status: "Approved", capital: 41600000, children: [] },
  ],
  classes: [
    { name: "Class A Preferred", commitment: 78000000, funded: 60400000, ownership: 61.5, pref: "8.0% simple", status: "Approved" },
    { name: "Class B Common", commitment: 35500000, funded: 24600000, ownership: 30.5, pref: "No pref", status: "Review" },
    { name: "GP Promote", commitment: 15000000, funded: 8200000, ownership: 8.0, pref: "Promote after ROC", status: "Pending approval" },
  ],
  investors: [
    { id: "inv-aurora", name: "Aurora State Retirement Trust", className: "Class A Preferred", commitment: 32000000, funded: 25400000, unfunded: 6600000, ownership: 24.9, balance: 27150000, status: "Active", reviewer: "Jordan Ellis" },
    { id: "inv-northlake", name: "Northlake Family Office", className: "Class A Preferred", commitment: 21000000, funded: 16800000, unfunded: 4200000, ownership: 16.3, balance: 17890000, status: "Active", reviewer: "Jordan Ellis" },
    { id: "inv-cascade", name: "Cascade Insurance Separate Account", className: "Class B Common", commitment: 18500000, funded: 12300000, unfunded: 6200000, ownership: 14.4, balance: 11940000, status: "Pending side letter review", reviewer: "Maya Patel" },
    { id: "inv-river", name: "Riverbend Opportunity Partners", className: "Class B Common", commitment: 17000000, funded: 12300000, unfunded: 4700000, ownership: 13.2, balance: 12120000, status: "Active", reviewer: "Maya Patel" },
    { id: "inv-gp", name: "Summit GP Promote LLC", className: "GP Promote", commitment: 15000000, funded: 8200000, unfunded: 6800000, ownership: 8.0, balance: 8410000, status: "Pending approval", reviewer: "Nina Brooks" },
  ],
  agreements: [
    {
      id: "agr-oa-2025",
      name: "CapitalLine Fund I Amended LP Agreement",
      type: "LP agreement",
      entity: "CapitalLine Real Estate Fund I LP",
      affected: "All classes",
      effectiveDate: "2025-01-01",
      executionDate: "2025-01-12",
      uploadedBy: "Maya Patel",
      reviewStatus: "Reviewed",
      approvalStatus: "Pending approval",
      confidence: 94,
      terms: ["8.0% preferred return", "Return of capital before promote", "80% LP / 20% GP promote after hurdle"],
      evidence: "Section 6.2(b), page 41",
      exceptions: ["Approver certification pending"],
      related: "Q1 2026 waterfall package",
    },
    {
      id: "agr-side-cascade",
      name: "Cascade Side Letter - Reporting and Transfer Rights",
      type: "Side letter",
      entity: "CapitalLine Real Estate Fund I LP",
      affected: "Cascade Insurance Separate Account",
      effectiveDate: "2025-03-15",
      executionDate: "2025-03-18",
      uploadedBy: "Jordan Ellis",
      reviewStatus: "Flagged",
      approvalStatus: "Needs reviewer override",
      confidence: 78,
      terms: ["Quarterly investor statement", "Consent required before transfer", "No economic override identified"],
      evidence: "Clause 3 and 5, pages 2-4",
      exceptions: ["Transfer restriction needs counsel confirmation"],
      related: "Ownership exception queue",
    },
    {
      id: "agr-redemption",
      name: "Northlake Partial Redemption Agreement",
      type: "Redemption agreement",
      entity: "CapitalLine Real Estate Fund I LP",
      affected: "Northlake Family Office",
      effectiveDate: "2026-04-30",
      executionDate: "2026-04-25",
      uploadedBy: "Maya Patel",
      reviewStatus: "AI extracted",
      approvalStatus: "Reviewer pending",
      confidence: 88,
      terms: ["$2.5M redemption amount", "Ownership reduced after funding", "Payment subject to lender consent"],
      evidence: "Sections 2.1 and 4.3, pages 3 and 8",
      exceptions: ["Debt covenant consent evidence missing"],
      related: "Redemption R-2026-04",
    },
  ],
  activities: [
    { id: "act-call-may", kind: "Contribution", name: "May 2026 capital call", amount: 7300000, status: "Prepared", funding: "Not funded", evidence: "Contribution notice draft", preparer: "Maya Patel", reviewer: "Jordan Ellis", approver: "Nina Brooks" },
    { id: "act-dist-q1", kind: "Distribution", name: "Q1 2026 operating cash distribution", amount: 4200000, status: "Approved", funding: "Scheduled", evidence: "Waterfall WF-2026-Q1", preparer: "Maya Patel", reviewer: "Jordan Ellis", approver: "Nina Brooks" },
    { id: "act-red-northlake", kind: "Redemption", name: "Northlake partial redemption", amount: 2500000, status: "Pending approval", funding: "Awaiting lender consent", evidence: "Executed redemption agreement", preparer: "Maya Patel", reviewer: "Jordan Ellis", approver: "Nina Brooks" },
    { id: "act-transfer-cascade", kind: "Transfer", name: "Cascade affiliate transfer review", amount: 0, status: "Exception", funding: "Not applicable", evidence: "Side letter review", preparer: "Maya Patel", reviewer: "Legal review needed", approver: "Nina Brooks" },
  ],
  waterfall: {
    entity: "Riverside Industrial PropCo LLC",
    distributableCash: 4200000,
    calculationDate: "2026-03-31",
    priorDistributions: 9100000,
    tiers: [
      { name: "Preferred return", rule: "Pay accrued 8.0% preferred return to Class A investors first.", amount: 1360000, lp: 1360000, gp: 0 },
      { name: "Return of capital", rule: "Return contributed capital to investors before promote participation.", amount: 1740000, lp: 1740000, gp: 0 },
      { name: "GP catch-up", rule: "Allocate catch-up dollars to the GP promote class until the target split is restored.", amount: 220000, lp: 0, gp: 220000 },
      { name: "Residual promote", rule: "After returning contributed capital to investors, remaining distributable cash is allocated 80% to LP investors and 20% to the GP promote class.", amount: 880000, lp: 704000, gp: 176000 },
    ],
  },
  reports: [
    { id: "rep-ownership", name: "Ownership Rollforward", status: "Ready", package: "Excel + PDF", updated: "May 18, 2026" },
    { id: "rep-capital", name: "Capital Account Rollforward", status: "Review", package: "Excel", updated: "May 17, 2026" },
    { id: "rep-waterfall", name: "Waterfall Allocation Report", status: "Approved", package: "Excel + support PDF", updated: "May 16, 2026" },
    { id: "rep-investor", name: "Investor Statement Package", status: "Draft", package: "PDF package", updated: "May 14, 2026" },
    { id: "rep-audit", name: "Financial Statement Support Package", status: "Assembling", package: "Zip package", updated: "May 18, 2026" },
  ],
  approvals: [
    { area: "Agreement terms", item: "CapitalLine Fund I Amended LP Agreement", owner: "Nina Brooks", status: "Approver pending", due: "May 21, 2026" },
    { area: "Redemption", item: "Northlake partial redemption", owner: "Jordan Ellis", status: "Reviewer pending", due: "May 22, 2026" },
    { area: "Waterfall", item: "Q1 2026 distribution waterfall", owner: "Nina Brooks", status: "Approved and locked", due: "Complete" },
    { area: "Reporting", item: "Capital account rollforward", owner: "Jordan Ellis", status: "Review notes open", due: "May 24, 2026" },
  ],
  exceptions: [
    { severity: "High", item: "Debt covenant consent missing for redemption payment", owner: "Maya Patel" },
    { severity: "High", item: "Cascade side letter transfer restriction requires counsel confirmation", owner: "Jordan Ellis" },
    { severity: "Medium", item: "GP promote class approval not locked for Q2 forecast", owner: "Nina Brooks" },
    { severity: "Medium", item: "Two investor statements missing reviewer sign-off", owner: "Maya Patel" },
  ],
  timeline: [
    ["May 18, 2026", "Report exported", "Waterfall allocation report exported with locked package hash CL-WF-Q1-2026."],
    ["May 17, 2026", "Waterfall reviewed", "Reviewer approved preferred return and return of capital support."],
    ["May 14, 2026", "Distribution calculated", "Q1 distributable cash allocated across four waterfall tiers."],
    ["May 10, 2026", "Agreement uploaded", "Northlake redemption agreement uploaded and AI extraction completed."],
    ["Apr 30, 2026", "Contribution prepared", "May capital call package prepared for Class A and Class B investors."],
  ],
};

let data = clone(fallbackData);
let backendPayload = { snapshot: null, waterfall: null, rollforwards: null, reports: null, ownership: null, agreementQueue: null, governance: null, waterfallComparison: null, ownershipSnapshots: null, permissions: null, artifacts: null, storage: null, imports: null, onboarding: null, pilot: null, deliveries: null };

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function totals() {
  return {
    commitment: data.investors.reduce((sum, investor) => sum + investor.commitment, 0),
    funded: data.investors.reduce((sum, investor) => sum + investor.funded, 0),
    unfunded: data.investors.reduce((sum, investor) => sum + investor.unfunded, 0),
    balance: data.investors.reduce((sum, investor) => sum + investor.balance, 0),
  };
}

function setState(next) {
  Object.assign(state, typeof next === "function" ? next(state) : next);
  render();
}

async function loadCapitalBackend() {
  try {
    const [snapshot, waterfall, rollforwards, reports, ownership, agreementQueue, governance, waterfallComparison, ownershipSnapshots, permissions, artifacts, storage, imports, onboarding, pilot, deliveries] = await Promise.all([
      apiGet("/capital/snapshot"),
      apiGet("/capital/waterfalls/wf-q1-2026/calculate"),
      apiGet("/capital/rollforwards"),
      apiGet("/capital/reports/foundation"),
      apiGet("/capital/ownership/visualization"),
      apiGet("/capital/agreements/review-queue"),
      apiGet("/capital/governance/operations-dashboard"),
      apiGet("/capital/waterfalls/wf-q1-2026/comparison"),
      apiGet("/capital/ownership/snapshots"),
      apiGet("/capital/governance/permissions"),
      apiGet("/capital/reports/artifacts"),
      apiGet("/capital/storage/readiness"),
      apiGet("/capital/imports/readiness"),
      apiGet("/capital/onboarding/readiness"),
      apiGet("/capital/pilot/walkthrough"),
      apiGet("/capital/investor-deliveries"),
    ]);
    backendPayload = { snapshot, waterfall, rollforwards, reports, ownership, agreementQueue, governance, waterfallComparison, ownershipSnapshots, permissions, artifacts, storage, imports, onboarding, pilot, deliveries };
    data = buildUiDataFromBackend(backendPayload);
    setState({ apiStatus: "ready", apiMessage: "Repository-backed data loaded.", selectedInvestorId: data.investors[0]?.id || state.selectedInvestorId });
  } catch (error) {
    data = enrichOperationalRealism(clone(fallbackData));
    setState({ apiStatus: "fallback", apiMessage: `Using offline demo data: ${error.message}` });
  }
}

async function apiGet(path) {
  const response = await fetch(`${API_BASE}${path}`);
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  return response.json();
}

async function apiPost(path, payload) {
  const response = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  return response.json();
}

async function apiPatch(path, payload) {
  const response = await fetch(`${API_BASE}${path}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  return response.json();
}

async function apiUpload(path, formData) {
  const response = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    body: formData,
  });
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  return response.json();
}

function buildUiDataFromBackend(payload) {
  const base = clone(fallbackData);
  const snapshot = payload.snapshot || {};
  const rollforwards = payload.rollforwards || {};
  const reportPayload = payload.reports || {};
  const waterfall = payload.waterfall || {};
  const relationships = payload.ownership?.relationships || [];
  const governance = payload.governance || {};
  const waterfallComparison = payload.waterfallComparison || {};
  const ownershipSnapshots = payload.ownershipSnapshots?.snapshots || [];
  const permissionPayload = payload.permissions || {};
  const artifacts = payload.artifacts?.artifacts || [];
  const storage = payload.storage || {};
  const imports = payload.imports || {};
  const onboarding = payload.onboarding || {};
  const pilot = payload.pilot || {};
  const deliveries = payload.deliveries || {};
  const entities = snapshot.entities || [];
  const classes = snapshot.ownership_classes || [];
  const commitments = snapshot.commitments || [];
  const interests = snapshot.ownership_interests || [];
  const investors = snapshot.investors || [];
  const agreements = snapshot.agreements || [];
  const terms = snapshot.extracted_terms || [];
  const approvals = snapshot.approvals || [];
  const activities = snapshot.activities || [];
  const reportingPackages = snapshot.reporting_packages || [];
  const documents = snapshot.agreement_document_objects || [];
  const importItems = snapshot.import_batch_items || [];

  const funded = sum(commitments, "funded_amount");
  const committed = sum(commitments, "commitment_amount");
  const unfunded = sum(commitments, "unfunded_amount");
  const latestDistribution = activities.filter((item) => item.activity_type === "Distribution").reduce((max, item) => Math.max(max, Number(item.amount || 0)), 0);
  base.metrics = [
    { label: "Total committed capital", value: committed, sub: `${investors.length} investors across ${entities.length} entities`, tone: "blue" },
    { label: "Funded capital", value: funded, sub: `${committed ? ((funded / committed) * 100).toFixed(1) : "0.0"}% of commitments funded`, tone: "green" },
    { label: "Unfunded commitments", value: unfunded, sub: "Pulled from capital commitments", tone: "amber" },
    { label: "Latest distribution", value: latestDistribution, sub: "Repository-backed distribution activity", tone: "blue" },
  ];
  base.dashboard = {
    pendingCapitalCalls: activities.filter((item) => item.activity_type === "Contribution" && item.status !== "Approved").length,
    pendingRedemptions: activities.filter((item) => item.activity_type === "Redemption" && item.status !== "Approved").length,
    openApprovals: approvals.filter((item) => !["Approved", "Locked"].includes(item.state)).length,
    ownershipExceptions: terms.filter((item) => ["Flagged", "Review Required"].includes(item.lifecycle_status)).length,
    waterfallReadiness: waterfall.validation_warnings?.length ? 78 : 92,
    reportingStatus: `${reportPayload.investor_statements?.length || 0} investor statements generated`,
  };
  base.entities = entities.map((entity) => ({
    id: entity.id,
    name: entity.entity_name,
    type: entity.entity_type,
    ownership: `${relationshipOwnership(relationships, entity.id).toFixed(1)}%`,
    status: entity.status,
    capital: committed,
    children: entities.filter((child) => child.parent_entity_id === entity.id).map((child) => child.id),
  }));
  base.classes = classes.map((item) => {
    const classCommitments = commitments.filter((commitment) => commitment.class_id === item.id);
    return {
      id: item.id,
      name: item.class_name,
      commitment: sum(classCommitments, "commitment_amount"),
      funded: sum(classCommitments, "funded_amount"),
      ownership: sum(interests.filter((interest) => interest.class_id === item.id), "ownership_percent"),
      pref: Number(item.preferred_return_rate || 0) ? `${item.preferred_return_rate}% ${item.return_compounding}` : "No pref",
      status: item.status,
    };
  });
  base.investors = investors.map((investor) => {
    const commitment = commitments.find((item) => item.investor_id === investor.id) || {};
    const interest = interests.find((item) => item.investor_id === investor.id) || {};
    const ownershipClass = classes.find((item) => item.id === commitment.class_id) || {};
    return {
      id: investor.id,
      name: investor.investor_name,
      className: ownershipClass.class_name || "Unassigned",
      commitment: Number(commitment.commitment_amount || 0),
      funded: Number(commitment.funded_amount || 0),
      unfunded: Number(commitment.unfunded_amount || 0),
      ownership: Number(interest.ownership_percent || 0),
      balance: Number(commitment.funded_amount || 0),
      status: investor.status,
      reviewer: "Jordan Ellis",
    };
  });
  base.agreements = agreements.map((agreement) => {
    const agreementTerms = terms.filter((term) => term.agreement_id === agreement.id);
    const approval = approvals.find((item) => item.id === agreement.approval_id) || {};
    return {
      id: agreement.id,
      name: agreement.agreement_name,
      type: agreement.agreement_type,
      entity: entities.find((entity) => entity.id === agreement.entity_id)?.entity_name || "Unassigned",
      affected: investorName(investors, agreement.investor_id) || "All classes",
      effectiveDate: agreement.effective_date,
      executionDate: agreement.execution_date,
      uploadedBy: approval.preparer || "Maya Patel",
      reviewStatus: agreement.status,
      approvalStatus: approval.state || agreement.status,
      confidence: Math.round(average(agreementTerms.map((term) => Number(term.confidence || 0)))),
      terms: agreementTerms.map((term) => ({
        id: term.id,
        key: term.term_key,
        value: term.approved_value || term.reviewer_override_value || term.term_value || term.term_key,
        status: term.lifecycle_status,
        confidence: Number(term.confidence || 0),
        evidence: `Section ${term.source_section}, page ${term.source_page}`,
      })),
      evidence: agreementTerms[0] ? `Section ${agreementTerms[0].source_section}, page ${agreementTerms[0].source_page}` : "Evidence pending",
      exceptions: agreementTerms.filter((term) => term.lifecycle_status === "Flagged").map((term) => term.reviewer_override_reason || "Reviewer flag open"),
      related: agreement.approval_id || "Agreement library",
      versionNo: agreement.version_no,
      supersedes: agreement.supersedes_agreement_id,
      supersededBy: agreement.superseded_by_agreement_id,
      documentCount: documents.filter((document) => document.agreement_id === agreement.id).length,
      documents: documents.filter((document) => document.agreement_id === agreement.id),
    };
  });
  base.activities = activities.map((item) => ({
    id: item.id,
    kind: item.activity_type,
    name: item.notes || item.id,
    amount: Number(item.amount || 0),
    status: item.status,
    funding: item.status === "Approved" ? "Scheduled" : "Pending",
    evidence: item.evidence_reference || "Evidence pending",
    preparer: "Maya Patel",
    reviewer: item.reviewer_comment || "Jordan Ellis",
    approver: item.approver_comment || "Nina Brooks",
  }));
  base.waterfall = {
    entity: entities.find((entity) => entity.id === waterfall.entity_id)?.entity_name || base.waterfall.entity,
    distributableCash: Number(waterfall.distributable_cash || 0),
    calculationDate: waterfall.calculation_date || base.waterfall.calculationDate,
    priorDistributions: 0,
    assumptionsHash: waterfall.assumptions_hash,
    validationWarnings: waterfall.validation_warnings || [],
    tiers: (waterfall.tiers || []).map((tier) => ({
      name: tier.tier_name,
      rule: tier.explanation,
      amount: Number(tier.allocated_cash || 0),
      lp: sum(tier.allocations?.filter((allocation) => allocation.class_name !== "GP Promote") || [], "amount"),
      gp: sum(tier.allocations?.filter((allocation) => allocation.class_name === "GP Promote") || [], "amount"),
    })),
  };
  base.reports = [
    { id: "rep-ownership", name: "Ownership Rollforward", status: "Ready", package: "API payload", updated: "Live" },
    { id: "rep-capital", name: "Capital Account Rollforward", status: "Ready", package: `${reportPayload.capital_account_rollforward?.length || 0} investor rows`, updated: "Live" },
    { id: "rep-waterfall", name: "Waterfall Allocation Report", status: "Ready", package: `${waterfall.tiers?.length || 0} tiers`, updated: "Live" },
    { id: "rep-investor", name: "Investor Statement Package", status: "Ready", package: `${reportPayload.investor_statements?.length || 0} statements`, updated: "Live" },
    { id: "rep-audit", name: "Financial Statement Support Package", status: "Assembling", package: "Audit support payload", updated: "Live" },
    ...reportingPackages.map((pkg) => ({
      id: pkg.id,
      name: pkg.package_name,
      status: pkg.status,
      package: pkg.package_type,
      updated: pkg.locked_at || pkg.period_end || "Generated",
      exportable: true,
    })),
  ];
  base.approvals = approvals.map((approval) => ({
    id: approval.id,
    area: approval.subject_type,
    item: approval.subject_id,
    owner: approval.approver || approval.reviewer || "Unassigned",
    status: approval.state,
    due: approval.locked_at || approval.approved_at || "Open",
  }));
  base.timeline = (snapshot.audit_events || []).map((event) => [event.event_time, event.event_type, event.message]);
  base.relationships = relationships;
  base.governance = governance;
  base.waterfallComparison = waterfallComparison;
  base.ownershipSnapshots = ownershipSnapshots;
  base.permissionMatrix = permissionPayload;
  base.packageArtifacts = artifacts;
  base.storageReadiness = storage;
  base.importReadiness = imports;
  base.importItems = importItems;
  base.onboardingReadiness = onboarding;
  base.pilotWalkthrough = pilot;
  base.investorDeliveries = deliveries;
  base.exceptions = [
    ...terms.filter((term) => term.lifecycle_status === "Flagged").map((term) => ({ severity: "High", item: term.reviewer_override_reason || `${term.term_key} requires review`, owner: "Jordan Ellis" })),
    ...waterfall.validation_warnings.map((warning) => ({ severity: "Medium", item: warning, owner: "Nina Brooks" })),
  ];
  return enrichOperationalRealism(base);
}

function enrichOperationalRealism(base) {
  const evidenceDocs = [
    {
      id: "doc-lpa-executed",
      agreement_id: "agr-lpa",
      filename: "CapitalLine_Fund_I_Amended_LPA_executed.pdf",
      object_type: "Original executed agreement",
      sha256_hash: "sha256:c8f1d7a4b39e-lpa",
      uploaded_at: "2026-05-08T14:12:00Z",
      lineage_note: "Retained original with approved evidence snapshot.",
    },
    {
      id: "doc-cascade-sideletter",
      agreement_id: "agr-side-cascade",
      filename: "Cascade_Side_Letter_executed.pdf",
      object_type: "Side letter evidence",
      sha256_hash: "sha256:7a91cc0e42bf-side",
      uploaded_at: "2026-05-11T16:45:00Z",
      lineage_note: "Linked to transfer restriction review.",
    },
    {
      id: "doc-redemption-northlake",
      agreement_id: "agr-red-northlake",
      filename: "Northlake_Partial_Redemption_Agreement.pdf",
      object_type: "Redemption source evidence",
      sha256_hash: "sha256:dc02a6e77f18-redemption",
      uploaded_at: "2026-05-10T11:25:00Z",
      lineage_note: "Evidence retained for ownership impact and payment approval.",
    },
  ];
  const agreementAliases = {
    "agr-oa-2025": "doc-lpa-executed",
    "agr-lpa": "doc-lpa-executed",
    "agr-side-cascade": "doc-cascade-sideletter",
    "agr-redemption": "doc-redemption-northlake",
    "agr-red-northlake": "doc-redemption-northlake",
  };
  base.agreements = base.agreements.map((agreement) => {
    const existing = agreement.documents || [];
    const seeded = evidenceDocs.filter((document) => document.agreement_id === agreement.id || document.id === agreementAliases[agreement.id]);
    const documents = existing.length ? existing : seeded;
    return {
      ...agreement,
      documentCount: documents.length,
      documents,
      evidence: agreement.evidence === "Evidence pending" && documents[0] ? "Retained executed agreement and approved evidence snapshot" : agreement.evidence,
    };
  });
  if (!base.packageArtifacts?.length) {
    base.packageArtifacts = [
      {
        id: "artifact-wf-q1-binder",
        filename: "Q1_2026_Waterfall_Support_Binder.pdf",
        artifact_type: "pdf",
        sha256_hash: "sha256:0b71f4a96ef2-wf",
        package_name: "Q1 2026 Waterfall Support Package",
        generated_at: "2026-05-18T19:40:00Z",
        status: "Certified",
      },
      {
        id: "artifact-investor-aurora-q1",
        filename: "Aurora_State_Retirement_Trust_Q1_2026_Investor_Statement.pdf",
        artifact_type: "pdf",
        sha256_hash: "sha256:a49210c44bd3-aurora",
        package_name: "Investor Statement Package",
        generated_at: "2026-05-18T20:05:00Z",
        status: "Delivered",
      },
      {
        id: "artifact-controller-q2",
        filename: "CapitalLine_Q2_2026_Controller_Package.xlsx",
        artifact_type: "xlsx",
        sha256_hash: "sha256:6e88b5d11c09-controller",
        package_name: "Q2 2026 Controller Support Workbook",
        generated_at: "2026-05-19T09:10:00Z",
        status: "Reviewer ready",
      },
    ];
  }
  if (!base.investorDeliveries?.deliveries?.length) {
    base.investorDeliveries = {
      deliveries: [
        {
          id: "delivery-aurora-q1",
          recipient_name: "Aurora State Retirement Trust",
          delivery_status: "Acknowledged",
          package_name: "Q1 2026 Investor Statement",
          sent_at: "2026-05-18T20:18:00Z",
          acknowledged_at: "2026-05-19T08:42:00Z",
          secure_retrieval: { download_url: "retained:signed-url", expires_at: "2026-06-18T20:18:00Z" },
        },
        {
          id: "delivery-cascade-q1",
          recipient_name: "Cascade Insurance Separate Account",
          delivery_status: "Delivered",
          package_name: "Q1 2026 Investor Statement",
          sent_at: "2026-05-18T20:33:00Z",
          acknowledged_at: null,
          secure_retrieval: { download_url: "retained:signed-url", expires_at: "2026-06-18T20:33:00Z" },
        },
      ],
      pending_acknowledgments: 1,
    };
  }
  base.approvalGroups = {
    myQueue: [
      { title: "Northlake redemption support", owner: "Jordan Ellis", action: "Confirm lender consent evidence before approval.", severity: "High" },
      { title: "Cascade side-letter override review", owner: "Jordan Ellis", action: "Acknowledge transfer restriction and document reviewer conclusion.", severity: "High" },
      { title: "Q2 controller workbook review", owner: "Jordan Ellis", action: "Clear two rollforward comments before certification.", severity: "Medium" },
    ],
    criticalBlockers: [
      { title: "Debt covenant consent missing", impact: "Blocks redemption payment certification.", action: "Attach lender consent or defer redemption funding.", severity: "Blocking" },
      { title: "Side-letter transfer restriction unresolved", impact: "Blocks Cascade ownership transfer release.", action: "Record legal conclusion and reviewer acknowledgment.", severity: "Blocking" },
    ],
    awaitingReview: [
      { title: "Capital account rollforward", owner: "Jordan Ellis", due: "May 24, 2026" },
      { title: "Northlake ownership impact", owner: "Jordan Ellis", due: "May 22, 2026" },
    ],
    awaitingCertification: [
      { title: "Q1 Waterfall Support Binder", owner: "Nina Brooks", due: "Ready after final evidence acknowledgment" },
      { title: "Aurora investor statement package", owner: "Nina Brooks", due: "Pending statement delivery certification" },
    ],
    recentlyCompleted: [
      { title: "Q1 waterfall reviewer sign-off", owner: "Jordan Ellis", completed: "May 17, 2026" },
      { title: "Aurora statement delivery acknowledgment", owner: "Investor relations", completed: "May 19, 2026" },
      { title: "LPA amendment evidence snapshot retained", owner: "Maya Patel", completed: "May 18, 2026" },
    ],
  };
  base.warningTiers = [
    { tier: "Critical blocker", severity: "High", message: "Northlake redemption cannot be certified until lender consent evidence is retained.", action: "Attach consent evidence", status: "Open" },
    { tier: "Critical blocker", severity: "High", message: "Cascade transfer restriction requires reviewer conclusion before release.", action: "Resolve legal review", status: "Open" },
    { tier: "Stale review", severity: "Medium", message: "Investor statement package regenerated after reviewer comments; certification should be refreshed.", action: "Re-open certification review", status: "Stale" },
    { tier: "Resolved history", severity: "Low", message: "Q1 preferred return evidence mismatch resolved with page 41 source mapping.", action: "No action", status: "Resolved" },
  ];
  base.reportPreviews = [
    { title: "Waterfall binder preview", sections: "Cover, assumptions, tier sequencing, LP/GP allocation, evidence index, certification", status: "Certified draft" },
    { title: "Investor statement preview", sections: "Investor identity, ownership summary, capital account, preferred return, distribution history", status: "Delivery ready" },
    { title: "Controller workbook preview", sections: "Navigation, rollforwards, registers, exception summary, certification tab", status: "Reviewer ready" },
  ];
  base.ownershipChangeHistory = [
    ["May 18, 2026", "LPA amendment retained", "Approved economics now feed waterfall assumptions and ownership class review."],
    ["May 14, 2026", "Northlake redemption modeled", "Projected ownership decreases 1.9% after payment approval."],
    ["Apr 30, 2026", "Class A funding update", "May capital call increases funded commitments without changing ownership percentages."],
  ];
  base.certificationMoments = [
    "Certification locks source agreements, approved economics, assumptions, allocation outputs, reviewer notes, and export lineage.",
    "After certification, package mutation is blocked and changes require a new versioned package.",
    "Investor delivery uses the certified artifact and preserves retrieval, expiration, and acknowledgment history.",
  ];
  return base;
}

function sum(rows, key) {
  return rows.reduce((total, row) => total + Number(row?.[key] || 0), 0);
}

function average(values) {
  const clean = values.filter((value) => Number.isFinite(value));
  return clean.length ? clean.reduce((total, value) => total + value, 0) / clean.length : 0;
}

function investorName(investors, investorId) {
  return investors.find((investor) => investor.id === investorId)?.investor_name || "";
}

function relationshipOwnership(relationships, entityId) {
  const matches = relationships.filter((item) => item.entity_id === entityId);
  return matches.length ? sum(matches, "ownership_percent") : 100;
}

function statusClass(status) {
  const text = String(status).toLowerCase();
  if (text.includes("approved") || text.includes("ready") || text.includes("active")) return "success";
  if (text.includes("pending") || text.includes("review") || text.includes("assembling") || text.includes("prepared")) return "warning";
  if (text.includes("exception") || text.includes("missing") || text.includes("flagged")) return "danger";
  return "neutral";
}

function chip(label, className = statusClass(label)) {
  return `<span class="status-chip ${className}">${label}</span>`;
}

function button(label, action, variant = "secondary", attrs = "") {
  return `<button class="btn ${variant}" data-action="${action}" ${attrs}>${label}</button>`;
}

function pageIntro(kicker, title, copy, actions = "", facts = []) {
  return `
    <section class="page-intro">
      <div>
        <span class="eyebrow">${kicker}</span>
        <h2>${title}</h2>
        <p>${copy}</p>
      </div>
      ${actions ? `<div class="page-intro-actions">${actions}</div>` : ""}
      ${facts.length ? `
        <div class="page-intro-facts">
          ${facts.map(([label, value, tone = "neutral"]) => `
            <div class="${tone}"><span>${label}</span><strong>${value}</strong></div>
          `).join("")}
        </div>
      ` : ""}
    </section>
  `;
}

function reviewMoment(title, copy, actions = "") {
  return `
    <div class="review-moment">
      <div>
        <strong>${title}</strong>
        <span>${copy}</span>
      </div>
      ${actions ? `<div class="button-row">${actions}</div>` : ""}
    </div>
  `;
}

function navIconSvg(key) {
  const icons = {
    dashboard: `<path d="M3 12l9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M9 20v-6h6v6"/>`,
    ownership: `<path d="M12 3v5"/><path d="M6 13v7"/><path d="M18 13v7"/><path d="M4 8h16v5H4z"/>`,
    agreements: `<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v6h6"/><path d="M10 13h7"/><path d="M10 17h5"/>`,
    activity: `<path d="M4 16l5-5 4 4 7-8"/><path d="M4 21h16"/>`,
    waterfalls: `<path d="M5 5h14"/><path d="M7 10h10"/><path d="M9 15h6"/><path d="M11 20h2"/>`,
    investors: `<path d="M16 11a4 4 0 1 0-8 0"/><path d="M5 21a7 7 0 0 1 14 0"/><path d="M18 8h3"/><path d="M19.5 6.5v3"/>`,
    reports: `<path d="M5 3h14v18H5z"/><path d="M8 8h8"/><path d="M8 12h8"/><path d="M8 16h5"/>`,
    approvals: `<path d="M4 12l5 5L20 6"/><path d="M4 4h12"/><path d="M4 8h8"/>`,
    audit: `<path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z"/><path d="M9 12l2 2 4-4"/>`,
    onboarding: `<path d="M4 5h16"/><path d="M4 12h16"/><path d="M4 19h16"/><path d="M7 5v14"/>`,
    pilot: `<path d="M5 19V5l14 7z"/><path d="M5 19h14"/>`,
    concepts: `<path d="M12 3v3"/><path d="M12 18v3"/><path d="M4.2 7.5l2.6 1.5"/><path d="M17.2 15l2.6 1.5"/><path d="M4.2 16.5l2.6-1.5"/><path d="M17.2 9l2.6-1.5"/><circle cx="12" cy="12" r="4"/>`,
    settings: `<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1l2-1.5-2-3.5-2.4 1a7 7 0 0 0-1.8-1L12.4 3h-4l-.4 2.9a7 7 0 0 0-1.8 1l-2.4-1-2 3.5 2 1.5a7 7 0 0 0 0 2l-2 1.5 2 3.5 2.4-1a7 7 0 0 0 1.8 1l.4 2.9h4l.4-2.9a7 7 0 0 0 1.8-1l2.4 1 2-3.5-2-1.5c.1-.3.1-.7.1-1z"/>`,
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[key] || icons.dashboard}</svg>`;
}

function layout(content) {
  return `
    <div class="shell ${state.sidebarCollapsed ? "sidebar-collapsed" : ""}">
      <aside class="sidebar">
        <div class="sidebar-head">
          <button class="brand" data-action="goDashboard" aria-label="CapitalLine home">
            <img class="brand-symbol brand-symbol-sidebar" src="${BRAND_SYMBOL_SRC}" alt="" />
            <strong>CapitalLine</strong>
            <span>Equity operations</span>
          </button>
          <button class="icon-btn nav-collapse" data-action="toggleSidebar" aria-label="Toggle navigation">=</button>
        </div>
        <nav class="sidebar-nav">
          ${navSections.map(([section, keys]) => `
            <div class="nav-section">
              <span class="nav-section-label">${section}</span>
              ${keys.map((key) => {
                const item = navItems.find(([itemKey]) => itemKey === key);
                if (!item) return "";
                const [, label] = item;
                return `
                  <button data-view="${key}" class="${state.activeView === key ? "active" : ""}" title="${label}">
                    <span class="nav-icon">${navIconSvg(key)}</span><span>${label}</span>
                  </button>
                `;
              }).join("")}
            </div>
          `).join("")}
        </nav>
        <div class="sidebar-footer">
          <span>Release posture</span>
          <strong>${data.dashboard.waterfallReadiness}% ready</strong>
          <small>${data.dashboard.openApprovals} approvals open</small>
        </div>
      </aside>
      <main class="main">
        <header class="topbar">
          <div>
            <span class="eyebrow">Real estate equity operations</span>
            <h1>${pageTitle()}</h1>
          </div>
          <div class="topbar-actions">
            ${button("Export package", "exportPackage", "secondary")}
            ${button("Open approvals", "openApprovals", "primary")}
          </div>
        </header>
        <div class="api-status ${state.apiStatus}">
          <strong>${state.apiStatus === "ready" ? "Live API" : state.apiStatus === "fallback" ? "Fallback data" : "Loading"}</strong>
          <span>${state.apiMessage}</span>
        </div>
        ${content}
      </main>
      ${state.drawer ? renderDrawer() : ""}
      ${state.toast ? `<div class="toast">${state.toast}</div>` : ""}
    </div>
  `;
}

function pageTitle() {
  return navItems.find(([key]) => key === state.activeView)?.[1] || "Dashboard";
}

function renderDashboard() {
  const readiness = data.dashboard.waterfallReadiness;
  const latestDistribution = data.dashboard.latestDistribution || data.metrics.find((metric) => metric.label === "Latest distribution")?.value || 0;
  const commandMetrics = [
    { label: "Distribution readiness", value: `${readiness}%`, sub: "Waterfall support package", tone: "positive" },
    { label: "Open approvals", value: data.dashboard.openApprovals, sub: "Reviewer and approver queue", tone: "warning" },
    { label: "Ownership exceptions", value: data.dashboard.ownershipExceptions, sub: "Impacting Q2 close", tone: "danger" },
    { label: "Latest distribution", value: money(latestDistribution), sub: "Investor delivery pending", tone: "neutral" },
  ];
  const packageSteps = [
    ["Agreement evidence", "Retained", "success"],
    ["Approved economics", "Reviewer ready", "warning"],
    ["Waterfall package", "Certification pending", "warning"],
    ["Investor statements", "Preview ready", "success"],
  ];
  const allocationRows = (data.waterfall?.allocations || []).slice(0, 4).map((row) => [
    investorName(data.investors, row.investor_id),
    row.class_name,
    money(row.amount),
    `${row.ownership_percent.toFixed(1)}%`,
    chip(row.status),
  ]);

  return layout(`
    <section class="command-hero production-command">
      <div class="command-hero-copy">
        <span class="eyebrow">Q2 2026 operating close</span>
        <h2>Capital operations are close-ready, with four controlled items before certification.</h2>
        <p>Agreement evidence, ownership impact, waterfall economics, approvals, and investor reporting are connected in one release posture.</p>
        <div class="command-actions">
          ${button("Review blockers", "openApprovals", "primary")}
          ${button("Preview package", "exportPackage", "secondary")}
        </div>
      </div>
      <div class="command-readiness-card">
        <span>Overall release posture</span>
        <strong>${readiness}%</strong>
        <div class="progress"><span style="width:${readiness}%"></span></div>
        <small>${data.dashboard.reportingStatus}</small>
      </div>
    </section>

    <section class="command-metric-grid">
      ${commandMetrics.map((metric) => `
        <article class="command-metric-card ${metric.tone}">
          <span>${metric.label}</span>
          <strong>${metric.value}</strong>
          <small>${metric.sub}</small>
        </article>
      `).join("")}
    </section>

    <section class="command-grid">
      <article class="command-panel priority-panel">
        <div class="panel-heading">
          <span class="eyebrow">Priority order</span>
          <h3>What needs attention</h3>
        </div>
        ${(data.warningTiers || data.exceptions).slice(0, 4).map((item, index) => `
          <button class="command-priority-row" data-action="openException" data-item="${item.message || item.item}">
            <span class="priority-index">${index + 1}</span>
            <span>
              <strong>${item.message || item.item}</strong>
              <small>${item.action || item.owner}</small>
            </span>
            ${chip(item.status || item.severity, item.severity === "High" || item.status === "Open" ? "danger" : item.status === "Resolved" ? "success" : "warning")}
          </button>
        `).join("")}
      </article>

      <article class="command-panel">
        <div class="panel-heading">
          <span class="eyebrow">Package path</span>
          <h3>Certification readiness</h3>
        </div>
        <div class="package-path">
          ${packageSteps.map(([label, status, tone]) => `
            <div class="package-step ${tone}">
              <span>${label}</span>
              <strong>${status}</strong>
            </div>
          `).join("")}
        </div>
        <div class="certification-note">
          <strong>Certification impact</strong>
          <p>Once approved, the waterfall package and investor statements are locked with retained evidence, approval lineage, and export metadata.</p>
        </div>
      </article>
    </section>

    <section class="command-grid wide-left">
      <article class="command-panel">
        <div class="panel-heading">
          <span class="eyebrow">Investor allocation preview</span>
          <h3>Q2 distribution support</h3>
        </div>
        ${table(["Investor", "Class", "Allocation", "Ownership", "State"], allocationRows)}
      </article>

      <article class="command-panel">
        <div class="panel-heading">
          <span class="eyebrow">Reviewer queue</span>
          <h3>Next actions</h3>
        </div>
        ${data.approvals.map((item) => `
          <button class="command-review-row" data-action="openApproval" data-item="${item.item}">
            <span>
              <strong>${item.area}</strong>
              <small>${item.item}</small>
            </span>
            <span>
              ${chip(item.status)}
              <small>${item.owner} - ${item.due}</small>
            </span>
          </button>
        `).join("")}
      </article>
    </section>
  `);
}

function renderOnboarding() {
  const latestBatch = (data.importReadiness?.batches || [])[0];
  const firstImportException = (data.importItems || []).find((item) => ["Exception", "Duplicate"].includes(item.validation_status));
  return layout(`
    ${pageIntro(
      "Guided setup",
      "Onboarding is organized around readiness, import trust, and first certified package delivery.",
      "Operators can see what is complete, what is blocked, and what must be validated before the pilot dataset becomes operational.",
      button("Stage sample import", "stageSampleImport", "primary"),
      [
        ["Readiness", `${data.onboardingReadiness?.score || 0}%`, "positive"],
        ["Open exceptions", data.importReadiness?.open_exceptions || 0, data.importReadiness?.open_exceptions ? "danger" : "positive"],
        ["Latest batch", latestBatch ? latestBatch.status : "None", "neutral"],
      ]
    )}
    ${panel("Onboarding Command Center", `
      <div class="review-console onboarding-review-console">
        <div class="readiness-card inline-readiness">
          <span>${data.onboardingReadiness?.completion_status || "Setup in progress"}</span>
          <strong>${data.onboardingReadiness?.score || 0}%</strong>
          <div class="progress"><span style="width:${data.onboardingReadiness?.score || 0}%"></span></div>
        </div>
        <p class="muted">Guide the operator from organization setup through entity structure, investor roster, agreement evidence, historical imports, and certified package delivery.</p>
      </div>
    `)}
    <section class="two-column">
      ${panel("Setup Progression", `
        <div class="support-list">
          ${(data.onboardingReadiness?.wizard || []).map((step) => `
            <div>${chip(step.status)} <strong>${step.step}. ${step.title}</strong><br><small>${step.guidance}</small></div>
          `).join("")}
        </div>
      `)}
      ${panel("Migration Readiness", `
        <div class="support-list">
          <div>Open exceptions: ${data.importReadiness?.open_exceptions || 0}</div>
          <div>Open duplicates: ${data.importReadiness?.open_duplicates || 0}</div>
          <div>Ready rows: ${data.importReadiness?.reconciliation_summary?.ready_rows || 0}</div>
          <div>Latest batch: ${latestBatch ? `${latestBatch.source_name} (${latestBatch.status})` : "None staged"}</div>
          <div>Recommendation: ${latestBatch ? "Resolve exceptions, approve the import, then commit with certification." : "Stage historical investor, ownership, agreement, and package imports before pilot closeout."}</div>
        </div>
        <div class="button-row">
          ${button("Stage sample import", "stageSampleImport", "primary")}
          ${firstImportException ? button("Resolve first import exception", "resolveImportItem", "", `data-id="${firstImportException.id}"`) : ""}
          ${latestBatch ? button("Approve import", "approveImport", "", `data-id="${latestBatch.id}"`) : ""}
          ${latestBatch ? button("Commit import", "commitImport", "", `data-id="${latestBatch.id}"`) : ""}
          ${latestBatch?.status === "Committed" ? button("Rollback import", "rollbackImport", "danger", `data-id="${latestBatch.id}"`) : ""}
        </div>
      `)}
    </section>
    ${panel("Validation Checks", `
      <div class="exception-list">
        ${(data.onboardingReadiness?.next_actions || []).map((item) => `
          <div class="exception-row"><strong>${item.label}</strong><span>${item.detail}</span>${chip(item.status)}</div>
        `).join("") || `<div class="empty-state">Onboarding checks are clear for the current pilot dataset.</div>`}
      </div>
    `)}
  `);
}

function renderOwnership() {
  const rollforward = [
    ["Beginning ownership", "100.0%", "Approved"],
    ["May capital call impact", "+0.0%", "Prepared"],
    ["Northlake redemption impact", "-1.9%", "Pending approval"],
    ["Ending ownership", "98.1%", "Review"],
  ];
  return layout(`
    ${pageIntro(
      "Ownership command center",
      "Entity structure, investor economics, and historical ownership changes are visible in one review path.",
      "The workspace emphasizes GP/LP layering, class economics, retained snapshots, and ownership exceptions before the next certified package.",
      button("Retain current snapshot", "createOwnershipSnapshot", "primary"),
      [
        ["Entities", data.entities.length, "neutral"],
        ["Investors", data.investors.length, "neutral"],
        ["Ownership exceptions", data.dashboard.ownershipExceptions, data.dashboard.ownershipExceptions ? "warning" : "positive"],
      ]
    )}
    <section class="workspace-grid">
      ${panel("Entity Hierarchy", `<div class="entity-tree">${data.entities.map(renderEntity).join("")}</div>`)}
      ${panel("Ownership Classes", data.classes.map((item) => `
        <button class="list-row" data-action="openClass" data-item="${item.name}">
          ${chip(item.status)}
          <span>${item.name}</span>
          <small>${percent(item.ownership)} ownership - ${money(item.funded)} funded - ${item.pref}</small>
        </button>
      `).join(""))}
    </section>
    ${panel("Investor Roster", investorTable())}
    ${panel("Investor Relationship Map", `
      <div class="relationship-map">
        ${(data.relationships || []).map((rel) => `
          <button data-action="openInvestor" data-id="${rel.investor_id}">
            <strong>${rel.investor_name}</strong>
            <span>${rel.class_name}</span>
            <small>${percent(rel.ownership_percent)} of ${data.entities.find((entity) => entity.id === rel.entity_id)?.name || rel.entity_id}</small>
          </button>
        `).join("") || "<p>Relationship map pending repository data.</p>"}
      </div>
    `)}
    ${panel("GP / LP Economic Layering", `
      <div class="workflow-band">
        ${[
          ["LP preferred capital", "Class A", "8.0% preferred return before promote"],
          ["LP common capital", "Class B", "Participates after preferred economics"],
          ["GP promote", "Promote", "Catch-up and residual promote after return of capital"],
        ].map(([label, layer, detail]) => `
          <article><span>${layer}</span><strong>${label}</strong><small>${detail}</small></article>
        `).join("")}
      </div>
    `)}
    ${panel("Historical Ownership Snapshots", `
      <div class="review-console">
        <div>
          <strong>${(data.ownershipSnapshots || []).length} retained snapshots</strong>
          <span>Snapshots preserve ownership, economic classes, investor relationships, and activity overlays for audit comparison.</span>
        </div>
        ${button("Retain current snapshot", "createOwnershipSnapshot", "primary")}
      </div>
      <div class="support-list">
        ${(data.ownershipSnapshots || []).slice(0, 3).map((snapshot) => `
          <div><strong>${snapshot.snapshot_date}</strong><br><small>${snapshot.source_hash}</small></div>
        `).join("") || "<div>No historical snapshots retained yet.</div>"}
      </div>
    `)}
    ${panel("Ownership Change History", `
      <div class="support-list">
        ${(data.ownershipChangeHistory || []).map(([date, event, detail]) => `
          <div><strong>${date} - ${event}</strong><br><small>${detail}</small></div>
        `).join("")}
      </div>
    `)}
    <section class="two-column">
      ${panel("Ownership Rollforward", table(["Step", "Ownership", "Status"], rollforward))}
      ${panel("Investor Timeline", data.timeline.map(([date, event, detail]) => `
        <div class="timeline-row"><strong>${date}</strong><span>${event}</span><small>${detail}</small></div>
      `).join(""))}
    </section>
  `);
}

function renderEntity(entity) {
  return `
    <button class="entity-node" data-action="openEntity" data-item="${entity.name}">
      <strong>${entity.name}</strong>
      <span>${entity.type} - ${entity.ownership} - ${money(entity.capital)}</span>
      ${chip(entity.status)}
    </button>
  `;
}

function investorTable() {
  return `
    <div class="table-wrap">
      <table>
        <thead><tr><th>Investor</th><th>Class</th><th>Commitment</th><th>Funded</th><th>Unfunded</th><th>Ownership</th><th>Status</th></tr></thead>
        <tbody>
          ${data.investors.map((investor) => `
            <tr data-action="openInvestor" data-id="${investor.id}">
              <td>${investor.name}</td>
              <td>${investor.className}</td>
              <td>${money(investor.commitment)}</td>
              <td>${money(investor.funded)}</td>
              <td>${money(investor.unfunded)}</td>
              <td>${percent(investor.ownership)}</td>
              <td>${chip(investor.status)}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderAgreements() {
  return layout(`
    ${pageIntro(
      "Agreement evidence",
      "Executed agreements are treated as operational source evidence, not a document archive.",
      "Review extracted economics, retained documents, amendment chains, source confidence, and approval readiness before calculations rely on new terms.",
      button("Open approval queue", "openApprovals", "primary"),
      [
        ["Agreements", data.agreements.length, "neutral"],
        ["Retained documents", data.agreements.flatMap((agreement) => agreement.documents || []).length, "positive"],
        ["Pending approvals", data.agreements.filter((agreement) => String(agreement.approvalStatus).toLowerCase().includes("pending")).length, "warning"],
      ]
    )}
    <section class="guided-steps">
      ${["Intake", "Extract", "Evidence", "Review", "Approve", "Retain"].map((step, index) => `
        <div class="${index < 4 ? "complete" : ""}"><strong>${index + 1}</strong><span>${step}</span></div>
      `).join("")}
    </section>
    ${panel("Agreement Upload and Evidence Intake", `
      <div class="upload-zone">
        <div>
          <strong>Retain executed agreement evidence</strong>
          <span>Upload original agreements, approved evidence snapshots, amendments, side letters, or package-retained copies with hash retention.</span>
        </div>
        <label class="file-drop">
          <input type="file" data-action="uploadAgreementDocument" data-agreement-id="agr-lpa" />
          <strong>Drop or choose file</strong>
          <small>Default target: CapitalLine Fund I Amended LP Agreement</small>
        </label>
      </div>
    `)}
    <section class="card-grid">
      ${data.agreements.map((agreement) => `
        <article class="operation-card">
          <div class="card-top">
            <span>${agreement.type}</span>
            ${chip(agreement.approvalStatus)}
          </div>
          <h3>${agreement.name}</h3>
          <p>${agreement.entity} - ${agreement.affected}</p>
          <div class="evidence-line"><strong>${agreement.confidence}%</strong><span>${agreement.evidence} - ${agreement.documentCount ? `${agreement.documentCount} retained files` : "Evidence file pending retention"}</span></div>
          ${agreement.supersededBy ? `<p>${chip("Superseded", "warning")} Current economics should use ${agreement.supersededBy}.</p>` : ""}
          ${button("Review evidence", "openAgreement", "secondary", `data-id="${agreement.id}"`)}
        </article>
      `).join("")}
    </section>
    ${panel("Retained Evidence Activity", `
      <div class="support-list">
        ${data.agreements.flatMap((agreement) => agreement.documents || []).slice(0, 5).map((document) => `
          <div><strong>${document.filename}</strong><br><small>${document.object_type} - ${document.sha256_hash}</small><br><small>${document.lineage_note || "Evidence retained with agreement lineage."}</small></div>
        `).join("")}
      </div>
    `)}
  `);
}

function renderActivity() {
  return layout(`
    ${pageIntro(
      "Capital activity",
      "Contributions, distributions, and redemptions move through evidence-backed preparation, review, approval, and export support.",
      "The ledger should feel like an accounting workflow surface rather than a transaction dump.",
      button(`Prepare ${state.workflowKind.toLowerCase()}`, "prepareCapitalActivity", "primary"),
      [
        ["Activities", data.activities.length, "neutral"],
        ["Open approvals", data.dashboard.openApprovals, "warning"],
        ["Pending redemptions", data.dashboard.pendingRedemptions, data.dashboard.pendingRedemptions ? "danger" : "positive"],
      ]
    )}
    ${renderWorkflowConsole()}
    <section class="workflow-band">
      ${["Contributions", "Distributions", "Redemptions"].map((kind) => `
        <article>
          <span>${kind}</span>
          <strong>${data.activities.filter((item) => item.kind === kind.slice(0, -1)).length || 1}</strong>
          <small>Evidence, approval, audit log, and export support retained</small>
        </article>
      `).join("")}
    </section>
    ${panel("Capital Activity Ledger", `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Activity</th><th>Type</th><th>Amount</th><th>Status</th><th>Funding</th><th>Evidence</th></tr></thead>
          <tbody>
            ${data.activities.map((item) => `
              <tr data-action="openActivity" data-id="${item.id}">
                <td>${item.name}</td><td>${item.kind}</td><td>${item.amount ? money(item.amount) : "-"}</td>
                <td>${chip(item.status)}</td><td>${item.funding}</td><td>${item.evidence}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    `)}
    <section class="two-column">
      ${panel("Investor Capital Rollforward", table(["Investor", "Beginning", "Activity", "Ending"], data.investors.slice(0, 4).map((i) => [i.name, money(i.balance - 500000), money(500000), money(i.balance)])))}
      ${panel("Entity Capital Rollforward", table(["Entity", "Committed", "Funded", "Unfunded"], data.classes.map((c) => [c.name, money(c.commitment), money(c.funded), money(c.commitment - c.funded)])))}
    </section>
  `);
}

function renderWorkflowConsole() {
  return panel("Operational Workflow Console", `
    <div class="workflow-console">
      <div>
        <span class="eyebrow">Guided preparation</span>
        <h3>${state.workflowKind} workflow</h3>
        <p>Creates a repository-backed record with preparer/reviewer/approver roles, evidence reference, certification text, and audit event.</p>
      </div>
      <div class="segmented">
        ${["Contribution", "Distribution", "Redemption"].map((kind) => `
          <button class="${state.workflowKind === kind ? "active" : ""}" data-action="selectWorkflowKind" data-kind="${kind}">${kind}</button>
        `).join("")}
      </div>
      <div class="control-grid">
        <label>Activity date<input data-field="activityDate" value="2026-06-30" /></label>
        <label>Amount<input data-field="activityAmount" value="${state.workflowKind === "Redemption" ? "2500000" : state.workflowKind === "Distribution" ? "4200000" : "1250000"}" /></label>
        <label>Evidence<input data-field="activityEvidence" value="${state.workflowKind} support package" /></label>
        <label>Certification<input data-field="activityCertification" value="I certify retained support is complete for review." /></label>
      </div>
      <div class="workflow-actions">
        ${button(`Prepare ${state.workflowKind.toLowerCase()}`, "prepareCapitalActivity", "primary")}
        ${button("Lock Q2 period", "lockQ2Period", "secondary")}
      </div>
    </div>
  `);
}

function renderWaterfalls() {
  const steps = ["Structure", "Terms", "Assumptions", "Allocation", "Review", "Package"];
  const wf = data.waterfall;
  return layout(`
    ${pageIntro(
      "Waterfall review",
      "Every allocation should be explainable, reproducible, and tied back to approved agreement economics.",
      "Review tier sequencing, assumptions, side-letter impact, prior package variance, reviewer comments, and certification state before locking.",
      `${button("Review certification", "openWaterfallCertification", "secondary")}${button("Lock package", "lockWaterfallPackage", "primary")}`,
      [
        ["Distributable cash", money(wf.distributableCash), "neutral"],
        ["Waterfall readiness", `${data.dashboard.waterfallReadiness}%`, "positive"],
        ["Warnings", wf.validationWarnings?.length || 0, wf.validationWarnings?.length ? "warning" : "positive"],
      ]
    )}
    <section class="guided-steps">
      ${steps.map((step) => `
        <button class="${state.waterfallStep === step ? "active" : ""}" data-action="setWaterfallStep" data-step="${step}">
          <strong>${steps.indexOf(step) + 1}</strong><span>${step}</span>
        </button>
      `).join("")}
    </section>
    <section class="waterfall-layout">
      ${panel(`${state.waterfallStep} Workspace`, renderWaterfallStep())}
      ${panel("Distribution Sequencing", `
        <div class="waterfall-stack">
          ${wf.tiers.map((tier) => `
            <button data-action="openTier" data-item="${tier.name}">
              <strong>${tier.name}</strong>
              <span>${money(tier.amount)}</span>
              <small>${tier.rule}</small>
            </button>
          `).join("")}
        </div>
      `)}
    </section>
    ${panel("Review Controls", `
      ${reviewMoment(
        "Certification review",
        `Locking makes this waterfall package immutable and preserves source agreements, approved economics, assumptions, allocations, reviewer notes, export lineage, and ${wf.assumptionsHash ? `hash ${String(wf.assumptionsHash).slice(0, 18)}...` : "pending reproducibility hash"}.`,
        `${button("Review certification", "openWaterfallCertification", "secondary")}${button("Lock waterfall package", "lockWaterfallPackage", "primary")}`
      )}
      ${wf.validationWarnings?.length ? `<div class="guidance-strip">${wf.validationWarnings.join("; ")}</div>` : `<div class="guidance-strip">No allocation warnings from deterministic engine.</div>`}
    `)}
    ${panel("Allocation Flow", `
      <div class="allocation-flow">
        ${wf.tiers.map((tier, index) => `
          <div>
            <span>${index + 1}</span>
            <strong>${tier.name}</strong>
            <small>${money(tier.amount)} allocated</small>
          </div>
        `).join("")}
      </div>
    `)}
    ${panel("Current vs Prior Waterfall", `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Investor</th><th>Prior</th><th>Current</th><th>Variance</th><th>Explanation</th></tr></thead>
          <tbody>
            ${(data.waterfallComparison?.allocation_variance || []).map((row) => `
              <tr>
                <td>${row.investor_id}</td>
                <td>${money(row.prior_amount)}</td>
                <td>${money(row.current_amount)}</td>
                <td>${money(row.variance)}</td>
                <td>${row.explanation}</td>
              </tr>
            `).join("") || `<tr><td colspan="5">Prior package snapshot will appear after the first waterfall package is locked.</td></tr>`}
          </tbody>
        </table>
      </div>
    `)}
    ${panel("Investor Allocation Output", table(["Tier", "LP allocation", "GP allocation", "Total"], wf.tiers.map((tier) => [tier.name, money(tier.lp), money(tier.gp), money(tier.amount)])))}
  `);
}

function renderWaterfallStep() {
  const wf = data.waterfall;
  const content = {
    Structure: [`Entity: ${wf.entity}`, "Classes: Class A Preferred, Class B Common, GP Promote", "Investor groups: LP investors and GP promote class"],
    Terms: ["8.0% simple preferred return", "Return of capital before promote", "80% LP / 20% GP residual promote split", "Cascade side letter has no economic override identified"],
    Assumptions: [`Distributable cash: ${money(wf.distributableCash)}`, `Calculation date: ${wf.calculationDate}`, `Prior distributions: ${money(wf.priorDistributions)}`, "Historical contributions loaded from capital activity ledger"],
    Allocation: wf.tiers.map((tier) => `${tier.name}: ${money(tier.amount)}`),
    Review: ["No unbalanced allocations", "One agreement approval pending", "Reviewer note: preferred return evidence mapped to page 41", "Approver certification ready"],
    Package: ["Waterfall report", "Investor allocations", "Calculation support detail", "Retained approved package"],
  };
  return `<div class="support-list">${content[state.waterfallStep].map((item) => `<div>${item}</div>`).join("")}</div>`;
}

function renderInvestors() {
  const selected = data.investors.find((investor) => investor.id === state.selectedInvestorId) || data.investors[0];
  return layout(`
    ${pageIntro(
      "Investor workspace",
      "Investor balances, class rights, delivery status, and reviewer ownership stay together.",
      "The goal is quick investigation without losing the accounting context behind commitments, funded capital, ownership, and latest allocations.",
      button("Open delivery workflow", "openInvestorDelivery", "primary", `data-id="${selected?.id || ""}"`),
      [
        ["Selected investor", selected?.className || "None", "neutral"],
        ["Capital balance", selected ? money(selected.balance) : "-", "positive"],
        ["Ownership", selected ? percent(selected.ownership) : "-", "neutral"],
      ]
    )}
    <section class="workspace-grid">
      ${panel("Investor Directory", data.investors.map((investor) => `
        <button class="list-row ${selected.id === investor.id ? "selected" : ""}" data-action="selectInvestor" data-id="${investor.id}">
          ${chip(investor.status)}
          <span>${investor.name}</span>
          <small>${investor.className} - ${percent(investor.ownership)} ownership</small>
        </button>
      `).join(""))}
      ${panel(selected.name, `
        <div class="summary-grid">
          <div><span>Capital balance</span><strong>${money(selected.balance)}</strong></div>
          <div><span>Commitment</span><strong>${money(selected.commitment)}</strong></div>
          <div><span>Funded</span><strong>${money(selected.funded)}</strong></div>
          <div><span>Unfunded</span><strong>${money(selected.unfunded)}</strong></div>
        </div>
        <div class="support-list">
          <div>Ownership class: ${selected.className}</div>
          <div>Reviewer: ${selected.reviewer}</div>
          <div>Latest distribution allocated from approved Q1 waterfall.</div>
        </div>
      `)}
    </section>
  `);
}

function renderReports() {
  return layout(`
    ${pageIntro(
      "Reporting packages",
      "Reports are reviewed as institutional deliverables before export, certification, or investor delivery.",
      "Preview the work product, evidence index, reproducibility metadata, certification language, and retained artifacts in one path.",
      button("Generate package", "generateReportingPackage", "primary"),
      [
        ["Reports", data.reports.length, "neutral"],
        ["Rendered artifacts", (data.packageArtifacts || []).length, "positive"],
        ["Package status", data.dashboard.reportingStatus, "warning"],
      ]
    )}
    ${panel("Package Generation", `
      <div class="review-console">
        <div>
          <strong>Financial statement support package</strong>
          <span>Generates package metadata, reproducibility hash, certification language, and XLSX-ready report payload.</span>
        </div>
        ${button("Generate package", "generateReportingPackage", "primary")}
      </div>
    `)}
    <section class="guided-steps">
      ${["Scope", "Readiness", "Exceptions", "Support", "Package"].map((step, index) => `
        <div class="${index < 3 ? "complete" : ""}"><strong>${index + 1}</strong><span>${step}</span></div>
      `).join("")}
    </section>
    <section class="card-grid">
      ${data.reports.map((report) => `
        <article class="operation-card">
          <div class="card-top"><span>${report.package}</span>${chip(report.status)}</div>
          <h3>${report.name}</h3>
          <p>Last updated ${report.updated}</p>
          ${button("Open support", "openReport", "secondary", `data-id="${report.id}"`)}
          ${report.exportable ? button("Export XLSX", "exportReportXlsx", "primary", `data-id="${report.id}"`) : ""}
          ${report.exportable ? button("Export PDF", "exportReportPdf", "secondary", `data-id="${report.id}"`) : ""}
        </article>
      `).join("")}
    </section>
    ${panel("Package Preview Review", `
      ${reviewMoment(
        "Pre-export review",
        "Review package presentation, evidence index, certification language, metadata, and investor-facing readability before export or delivery.",
        button("Generate package", "generateReportingPackage", "primary")
      )}
      <div class="workflow-band">
        ${(data.reportPreviews || []).map((preview) => `
          <article><span>${preview.status}</span><strong>${preview.title}</strong><small>${preview.sections}</small></article>
        `).join("")}
      </div>
    `)}
    ${panel("Immutable Rendered Artifacts", `
      <div class="support-list">
        ${(data.packageArtifacts || []).slice(0, 6).map((artifact) => `
          <div><strong>${artifact.filename}</strong><br><small>${artifact.artifact_type.toUpperCase()} - ${artifact.sha256_hash}</small></div>
        `).join("") || "<div>Rendered XLSX/PDF artifacts will appear after package export.</div>"}
      </div>
    `)}
  `);
}

function renderApprovals() {
  return layout(`
    ${pageIntro(
      "Governance command center",
      "Reviewers and approvers should immediately understand what blocks release, what needs review, and what can be certified.",
      "Queues are grouped by operational consequence so controllers can act without hunting through status tables.",
      button("Open critical blockers", "openApprovals", "primary"),
      [
        ["My queue", data.approvalGroups?.myQueue?.length || 0, "warning"],
        ["Critical blockers", data.approvalGroups?.criticalBlockers?.length || 0, data.approvalGroups?.criticalBlockers?.length ? "danger" : "positive"],
        ["Awaiting certification", data.approvalGroups?.awaitingCertification?.length || 0, "warning"],
      ]
    )}
    <section class="workflow-band">
      ${[
        ["My Queue", data.approvalGroups?.myQueue?.length || data.governance?.reviewer_queue?.length || 0],
        ["Critical Blockers", data.approvalGroups?.criticalBlockers?.length || data.governance?.unresolved_exceptions?.length || 0],
        ["Awaiting Review", data.approvalGroups?.awaitingReview?.length || data.governance?.reviewer_queue?.length || 0],
        ["Awaiting Certification", data.approvalGroups?.awaitingCertification?.length || data.governance?.pending_certifications?.length || 0],
        ["Recently Completed", data.approvalGroups?.recentlyCompleted?.length || 0],
        ["Escalations", data.governance?.escalations?.length || 0],
      ].map(([label, value]) => `
        <article><span>${label}</span><strong>${value}</strong><small>${label === "Critical Blockers" ? "Blocks release until resolved" : "Repository-backed governance queue"}</small></article>
      `).join("")}
    </section>
    <section class="two-column">
      ${panel("My Queue", `
        <div class="support-list">
          ${(data.approvalGroups?.myQueue || []).map((item) => `
            <div>${chip(item.severity, item.severity === "High" ? "danger" : "warning")} <strong>${item.title}</strong><br><small>${item.owner}: ${item.action}</small></div>
          `).join("")}
        </div>
      `)}
      ${panel("Critical Blockers", `
        <div class="support-list">
          ${(data.approvalGroups?.criticalBlockers || []).map((item) => `
            <div>${chip(item.severity, "danger")} <strong>${item.title}</strong><br><small>${item.impact}</small><br><small>Next action: ${item.action}</small></div>
          `).join("")}
        </div>
      `)}
    </section>
    <section class="two-column">
      ${panel("Awaiting Review", `
        <div class="support-list">
          ${(data.approvalGroups?.awaitingReview || []).map((item) => `<div><strong>${item.title}</strong><br><small>${item.owner} - ${item.due}</small></div>`).join("")}
        </div>
      `)}
      ${panel("Awaiting Certification", `
        <div class="support-list">
          ${(data.approvalGroups?.awaitingCertification || []).map((item) => `<div><strong>${item.title}</strong><br><small>${item.owner} - ${item.due}</small></div>`).join("")}
        </div>
      `)}
    </section>
    ${panel("Recently Completed", `
      <div class="support-list">
        ${(data.approvalGroups?.recentlyCompleted || []).map((item) => `<div>${chip("Complete", "success")} <strong>${item.title}</strong><br><small>${item.owner} - ${item.completed}</small></div>`).join("")}
      </div>
    `)}
    ${panel("Reviewer Workload", `
      <div class="relationship-map">
        ${(data.governance?.reviewer_workload || []).map((row) => `
          <button data-action="openApproval" data-item="${row.assignee}">
            <strong>${row.assignee}</strong>
            <span>${row.open_tasks} open tasks</span>
            <small>${row.roles.join(", ")} - ${row.escalated_tasks} escalated</small>
          </button>
        `).join("") || "<p>No workflow assignments loaded.</p>"}
      </div>
    `)}
    ${panel("Approval Dependency Chains", `
      <div class="support-list">
        ${(data.governance?.approval_dependency_chains || []).map((row) => `
          <div><strong>${row.subject_type}: ${row.subject_id}</strong><br><small>Depends on ${row.dependency_subject_id}; ${row.assigned_role} owner ${row.delegated_to || row.assigned_to}; due ${row.due_date || "unassigned"}.</small><br>
            ${button("Accept", "actionAssignment", "secondary", `data-id="${row.id}" data-assignment-action="accept"`)}
            ${button("Acknowledge evidence", "actionAssignment", "secondary", `data-id="${row.id}" data-assignment-action="acknowledge_evidence"`)}
            ${row.escalation_level !== "None" ? button("Resolve escalation", "actionAssignment", "primary", `data-id="${row.id}" data-assignment-action="resolve_escalation"`) : ""}
          </div>
        `).join("") || "<div>No active dependency chains.</div>"}
      </div>
    `)}
    ${panel("Preparer / Reviewer / Approver Controls", `
      <div class="approval-lanes">
        ${(data.permissionMatrix?.users || Object.entries(workflowUsers).map(([role, name]) => ({ role, full_name: name }))).map((user) => `
          <div><span>${user.role}</span><strong>${user.full_name}</strong><small>Permission boundaries active for exports, evidence, approvals, and package access</small></div>
        `).join("")}
      </div>
    `)}
    ${panel("Approval Queue", data.approvals.map((item) => `
      <div class="list-row approval-row">
        ${chip(item.status)}
        <span>${item.area}: ${item.item}</span>
        <small>${item.owner} - ${item.due}</small>
        <div class="row-actions">
          ${button("Review", "openApproval", "secondary", `data-item="${item.item}"`)}
          ${item.id && !["Approved", "Locked"].includes(item.status) ? button("Mark reviewed", "transitionApproval", "primary", `data-id="${item.id}"`) : ""}
        </div>
      </div>
    `).join(""))}
    ${panel("Operational Governance Exceptions", `
      <div class="support-list">
        ${(data.governance?.unresolved_exceptions || []).map((item) => `
          <div>${chip(item.severity, item.severity === "High" ? "danger" : "warning")} ${item.message}</div>
        `).join("") || "<div>No unresolved governance exceptions.</div>"}
      </div>
    `)}
  `);
}

function renderAudit() {
  return layout(`
    ${pageIntro(
      "Audit and retained evidence",
      "Meaningful actions, certifications, package locks, and ownership support are retained for review.",
      "The audit trail should make historical decisions understandable without reconstructing them from separate exports.",
      "",
      [
        ["Audit events", data.timeline.length, "neutral"],
        ["Locked packages", 1, "positive"],
        ["Draft packages", 1, "warning"],
      ]
    )}
    ${panel("Audit Trail", data.timeline.map(([date, event, detail]) => `
      <div class="audit-row">
        <strong>${date}</strong>
        <span>${event}</span>
        <small>${detail}</small>
      </div>
    `).join(""))}
    ${panel("Locked Packages", table(["Package", "Status", "Reproducibility"], [
      ["WF-2026-Q1", "Approved and locked", "Source data, evidence, approvals, and assumptions retained"],
      ["Ownership Rollforward - Apr 2026", "Ready", "Hash and export metadata retained"],
      ["Investor Statement Package", "Draft", "Awaiting reviewer sign-off"],
    ], "audit-package-table"))}
  `);
}

function renderPilotWalkthrough() {
  const prompts = data.pilotWalkthrough?.demo_mode?.operator_prompts || [];
  const deliveries = data.investorDeliveries?.deliveries || [];
  const latestDelivery = deliveries[0];
  return layout(`
    ${pageIntro(
      "Pilot operating story",
      "Agreement amendment, economics review, ownership impact, waterfall recalculation, certification, and investor delivery are shown as one credible operating sequence.",
      "The walkthrough should feel like a real close process, not a scripted product tour.",
      button("Run demo mode", "runPilotWalkthrough", "primary"),
      [
        ["Steps", data.pilotWalkthrough?.steps?.length || 0, "neutral"],
        ["Deliveries", deliveries.length, "positive"],
        ["Warnings", (data.warningTiers || []).filter((warning) => warning.status === "Open").length, "danger"],
      ]
    )}
    ${panel(data.pilotWalkthrough?.title || "CapitalLine Pilot Walkthrough", `
      <div class="review-console pilot-review-console">
        <strong>${data.pilotWalkthrough?.promise || "Agreement amendment to certified investor package."}</strong>
        <span>${data.pilotWalkthrough?.operator_story || "Show the full governed operating narrative."}</span>
        <div class="guidance-strip">${data.pilotWalkthrough?.demo_mode?.scenario || "Pilot mode is ready."}</div>
      </div>
    `)}
    <section class="two-column">
      ${panel("Guided Progression", `
        <div class="support-list">
          ${(data.pilotWalkthrough?.steps || []).map((step) => `
            <div><strong>${step.step}. ${step.stage}</strong><br><small>${step.action}</small><br><small>Evidence: ${step.proof}</small></div>
          `).join("")}
        </div>
      `)}
      ${panel("Live Operating Sequence", `
        <div class="support-list">
          ${[
            ["Complete", "Agreement amendment retained", "Executed LPA evidence snapshot is linked to approved economics."],
            ["Current", "Economics review", "Reviewer acknowledges side-letter and redemption impacts before certification."],
            ["Pending", "Waterfall recalculation", "Deterministic allocation package is ready for approver lock."],
            ["Pending", "Investor delivery", "Statement package awaits certification and delivery confirmation."],
          ].map(([status, title, detail]) => `<div>${chip(status, status === "Complete" ? "success" : status === "Current" ? "warning" : "neutral")} <strong>${title}</strong><br><small>${detail}</small></div>`).join("")}
        </div>
      `)}
    </section>
    <section class="two-column">
      ${panel("Operator Commentary", `
        <div class="support-list">
          ${prompts.map((prompt, index) => `<div>${chip(`Step ${index + 1}`)} ${prompt}</div>`).join("")}
        </div>
        <div class="button-row">
          ${button("Stage sample import", "stageSampleImport", "primary")}
          ${button("Run demo mode", "runPilotWalkthrough")}
        </div>
      `)}
    </section>
    <section class="two-column">
      ${panel("Warning Demonstration", `
        <div class="support-list">
          ${(data.warningTiers || []).map((warning) => `<div>${chip(warning.status, warning.status === "Open" ? "danger" : warning.status === "Resolved" ? "success" : "warning")} <strong>${warning.tier}</strong><br><small>${warning.message}</small><br><small>Action: ${warning.action}</small></div>`).join("")}
        </div>
      `)}
      ${panel("Investor Delivery Confirmation", `
        <div class="support-list">
          <div>Deliveries: ${deliveries.length}</div>
          <div>Pending acknowledgments: ${data.investorDeliveries?.pending_acknowledgments || 0}</div>
          <div>Latest delivery: ${latestDelivery ? `${latestDelivery.recipient_name} (${latestDelivery.delivery_status})` : "No investor delivery yet"}</div>
          <div>Secure retrieval: ${latestDelivery?.secure_retrieval?.download_url ? "Signed link retained with expiration metadata" : "Generate and deliver an investor package artifact"}</div>
        </div>
        ${latestDelivery && latestDelivery.delivery_status !== "Acknowledged" ? button("Acknowledge delivery", "acknowledgeDelivery", "primary", `data-id="${latestDelivery.id}"`) : ""}
      `)}
    </section>
    ${panel("Amendment Impact Visibility", `
      <div class="support-list">
        ${(data.ownershipChangeHistory || []).map(([date, event, detail]) => `<div><strong>${date} - ${event}</strong><br><small>${detail}</small></div>`).join("")}
      </div>
    `)}
  `);
}

function renderSettings() {
  const latestBatch = (data.importReadiness?.batches || [])[0];
  const latestArtifact = (data.packageArtifacts || [])[0];
  return layout(`
    ${pageIntro(
      "Administration",
      "Administration is separated from operational walkthroughs so setup, governance, storage, deployment, and pilot readiness stay understandable.",
      "This surface should help a pilot operator confirm the environment is controlled, configured, and ready for governed package work.",
      "",
      [
        ["API", state.apiStatus === "ready" ? "Live" : state.apiStatus, state.apiStatus === "ready" ? "positive" : "warning"],
        ["Storage", data.storageReadiness?.provider || "local", "neutral"],
        ["Readiness", `${data.onboardingReadiness?.score || 0}%`, "positive"],
      ]
    )}
    ${panel("Administration", `
      <div class="workflow-band">
        ${[
          ["Role administration", "Preparer, reviewer, approver, audit-only visibility"],
          ["Approval routing", "Dependency chains, escalation owners, delegated reviews"],
          ["Period controls", "Locked periods and certified package immutability"],
        ].map(([title, detail]) => `<article><span>Configured</span><strong>${title}</strong><small>${detail}</small></article>`).join("")}
      </div>
    `)}
    ${panel("Onboarding Status", `
      <div class="readiness-card inline-readiness">
        <span>Setup readiness</span>
        <strong>${data.onboardingReadiness?.score || 0}%</strong>
        <div class="progress"><span style="width:${data.onboardingReadiness?.score || 0}%"></span></div>
      </div>
      <div class="support-list">
        ${(data.onboardingReadiness?.wizard || []).map((step) => `
          <div>${chip(step.status)} <strong>${step.step}. ${step.title}</strong><br><small>${step.guidance}</small></div>
        `).join("")}
      </div>
    `)}
    <section class="two-column">
      ${panel("Environment & Deployment", `
        <div class="support-list">
          <div>Deployment mode: Hosted rehearsal configuration</div>
          <div>API health: ${state.apiStatus === "ready" ? "Live API connected" : "Using offline fallback data"}</div>
          <div>Bootstrap order: database, storage, seed tenant, package retention, smoke validation</div>
          <div>Latest artifact: ${latestArtifact?.filename || "No artifact generated"}</div>
        </div>
      `)}
      ${panel("Storage", `
        <div class="support-list">
          <div>Provider: ${data.storageReadiness?.provider || "local"}</div>
          <div>Retention: ${data.storageReadiness?.retention_policy || "financial_records_7_years"}</div>
          <div>Signed URLs: ${data.storageReadiness?.signed_url_support ? "Ready" : "Pending"}</div>
          <div>Agreement objects: ${data.storageReadiness?.agreement_object_count || 0}; package artifacts: ${data.storageReadiness?.package_artifact_count || 0}</div>
        </div>
      `)}
    </section>
    <section class="two-column">
      ${panel("Governance", `
        <div class="support-list">
          ${(data.certificationMoments || []).map((moment) => `<div>${chip("Control")} ${moment}</div>`).join("")}
        </div>
      `)}
      ${panel("Pilot Readiness", `
        <div class="support-list">
          <div>Open blockers: ${(data.warningTiers || []).filter((warning) => warning.status === "Open").length}</div>
          <div>Rendered artifacts: ${(data.packageArtifacts || []).length}</div>
          <div>Investor deliveries: ${(data.investorDeliveries?.deliveries || []).length}</div>
          <div>Pending acknowledgments: ${data.investorDeliveries?.pending_acknowledgments || 0}</div>
        </div>
      `)}
    </section>
    <section class="two-column">
      ${panel("Import Readiness", `
        <div class="support-list">
          <div>Open exceptions: ${data.importReadiness?.open_exceptions || 0}</div>
          <div>Open duplicates: ${data.importReadiness?.open_duplicates || 0}</div>
          <div>Batches staged: ${(data.importReadiness?.batches || []).length}</div>
          <div>Latest batch: ${latestBatch ? `${latestBatch.source_name} (${latestBatch.status})` : "None staged"}</div>
        </div>
        <div class="button-row">
          ${latestBatch ? button("Approve import", "approveImport", "primary", `data-id="${latestBatch.id}"`) : ""}
          ${latestBatch ? button("Commit import", "commitImport", "", `data-id="${latestBatch.id}"`) : ""}
          ${latestBatch?.status === "Committed" ? button("Rollback import", "rollbackImport", "danger", `data-id="${latestBatch.id}"`) : ""}
        </div>
      `)}
      ${panel("Investor Delivery", `
        <div class="support-list">
          <div>Package artifacts available: ${(data.packageArtifacts || []).length}</div>
          <div>Delivery history: ${(data.investorDeliveries?.deliveries || []).length}</div>
          <div>Pending acknowledgments: ${data.investorDeliveries?.pending_acknowledgments || 0}</div>
          <div>Next artifact: ${latestArtifact?.filename || "Generate a reporting artifact first"}</div>
        </div>
        ${latestArtifact ? button("Deliver investor package", "deliverInvestorPackage", "primary", `data-id="${latestArtifact.id}"`) : ""}
      `)}
    </section>
  `);
}

function renderConcepts() {
  const activeConcept = conceptDirections.find((concept) => concept.id === state.conceptView) || conceptDirections[0];
  const renderers = {
    command: renderCapitalCommandConcept,
    guided: renderGuidedWorkflowConcept,
    workspace: renderWorkspaceDrawerConcept,
    table: renderTableFirstConcept,
    executive: renderExecutiveOversightConcept,
  };
  return layout(`
    <section class="concept-hero">
      <div>
        <span class="eyebrow">Design exploration</span>
        <h2>Five ways CapitalLine could present institutional capital operations.</h2>
        <p>These prototype canvases are isolated from the production workflow. They use the same operational data, but intentionally test different mental models for waterfalls, approvals, evidence, exceptions, and reporting packages.</p>
      </div>
      <div class="concept-hero-note">
        <strong>${activeConcept.name}</strong>
        <span>${activeConcept.promise}</span>
      </div>
    </section>
    <nav class="concept-switcher" aria-label="CapitalLine UI concepts">
      ${conceptDirections.map((concept) => `
        <button class="${state.conceptView === concept.id ? "active" : ""}" data-action="selectConcept" data-concept="${concept.id}">
          <strong>${concept.name}</strong>
          <span>${concept.short}</span>
        </button>
      `).join("")}
    </nav>
    ${(renderers[state.conceptView] || renderCapitalCommandConcept)()}
  `);
}

function conceptFrame(kicker, title, summary, body, notes = []) {
  return `
    <section class="concept-canvas">
      <div class="concept-canvas-head">
        <div>
          <span class="eyebrow">${kicker}</span>
          <h2>${title}</h2>
          <p>${summary}</p>
        </div>
        <div class="concept-mini-stack">${notes.map((note) => `<span>${note}</span>`).join("")}</div>
      </div>
      ${body}
    </section>
  `;
}

function renderConceptMetric(label, value, note, tone = "blue") {
  return `
    <article class="concept-metric ${tone}">
      <span>${label}</span>
      <strong>${value}</strong>
      <small>${note}</small>
    </article>
  `;
}

function renderCapitalCommandConcept() {
  const blockers = data.exceptions.slice(0, 4);
  return conceptFrame(
    "Concept 1",
    "Capital Command Center",
    "A dashboard-first operating room that keeps readiness, exceptions, approvals, waterfall certification, and export posture visible without forcing the user to hunt across modules.",
    `
      <div class="command-layout">
        <section class="command-priority">
          <div class="command-score">
            <span>Capital close readiness</span>
            <strong>82%</strong>
            <div class="concept-progress"><i style="width:82%"></i></div>
            <small>Two blockers, three review items, one certification gate.</small>
          </div>
          <div class="command-next-actions">
            <h3>Priority actions</h3>
            ${[
              ["Resolve debt consent evidence", "Blocks Northlake redemption distribution."],
              ["Certify Q1 waterfall package", "Investor statement delivery waits on locked package."],
              ["Review Cascade side letter", "Transfer restriction affects ownership snapshot."],
            ].map(([title, note]) => `
              <button data-action="openException" data-item="${title}">
                <strong>${title}</strong>
                <span>${note}</span>
              </button>
            `).join("")}
          </div>
        </section>
        <section class="concept-metric-grid">
          ${renderConceptMetric("Distribution readiness", "74%", "Waterfall support assembled", "green")}
          ${renderConceptMetric("Open approvals", data.dashboard.openApprovals, "Reviewer and approver queue", "amber")}
          ${renderConceptMetric("Investor allocation issues", 2, "Side letter and redemption impacts", "red")}
          ${renderConceptMetric("Export readiness", "3 / 5", "Packages ready for certification", "blue")}
        </section>
        <section class="command-grid">
          <article class="concept-panel">
            <div class="concept-panel-head"><h3>Waterfall Structures</h3>${chip("Certification pending", "warning")}</div>
            ${data.waterfall.tiers.map((tier, index) => `
              <div class="waterfall-line">
                <b>${index + 1}</b>
                <div><strong>${tier.name}</strong><span>${tier.rule}</span></div>
                <em>${money(tier.amount)}</em>
              </div>
            `).join("")}
          </article>
          <article class="concept-panel">
            <div class="concept-panel-head"><h3>Unresolved Exceptions</h3>${chip(`${blockers.length} items`, "danger")}</div>
            ${blockers.map((item) => `
              <button class="exception-row" data-action="openException" data-item="${item.item}">
                <span class="severity ${item.severity.toLowerCase()}">${item.severity}</span>
                <strong>${item.item}</strong>
                <small>${item.owner}</small>
              </button>
            `).join("")}
          </article>
          <article class="concept-panel">
            <div class="concept-panel-head"><h3>Investor Allocations</h3>${chip("Reviewable", "success")}</div>
            <table class="concept-table relaxed">
              <thead><tr><th>Investor</th><th>Class</th><th>Ownership</th><th>Q1 Allocation</th></tr></thead>
              <tbody>
                ${data.investors.slice(0, 5).map((investor) => `
                  <tr data-action="openInvestor" data-id="${investor.id}">
                    <td>${investor.name}</td><td>${investor.className}</td><td>${percent(investor.ownership)}</td><td>${money(Math.round(data.waterfall.distributableCash * investor.ownership / 100))}</td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </article>
          <article class="concept-panel">
            <div class="concept-panel-head"><h3>Package Readiness</h3>${chip("Export review", "warning")}</div>
            ${data.reports.slice(0, 4).map((report) => `
              <button class="package-row" data-action="openReport" data-id="${report.id}">
                <strong>${report.name}</strong><span>${report.package}</span>${chip(report.status)}
              </button>
            `).join("")}
          </article>
        </section>
      </div>
    `,
    ["Best for daily operators", "Lowest navigation burden", "Strong readiness posture"]
  );
}

function renderGuidedWorkflowConcept() {
  const steps = [
    ["Structure", "Complete"],
    ["Review", "Current"],
    ["Certify", "Blocked"],
    ["Distribute", "Pending"],
  ];
  return conceptFrame(
    "Concept 2",
    "Guided Capital Workflow",
    "A step-based operating model that turns complex capital processes into a controlled sequence with visible gates, supporting evidence, and plain-English explanations.",
    `
      <div class="guided-layout">
        <aside class="guided-rail">
          ${steps.map(([name, status], index) => `
            <button class="${status === "Current" ? "active" : ""}">
              <span>${index + 1}</span><strong>${name}</strong><small>${status}</small>
            </button>
          `).join("")}
        </aside>
        <section class="guided-stage">
          <div class="guided-stage-head">
            <div>
              <span class="eyebrow">Review step</span>
              <h3>Clear exceptions before waterfall certification.</h3>
              <p>CapitalLine shows only the evidence, approvals, and allocation issues needed to move this distribution package forward.</p>
            </div>
            ${button("Lock package", "lockWaterfallPackage", "primary")}
          </div>
          <div class="guided-check-grid">
            ${[
              ["Agreement economics", "Approved economics retained for preferred return and promote.", "Ready"],
              ["Investor allocation table", "Two investor statements need reviewer signoff.", "Review"],
              ["Capital call readiness", "May capital call prepared with notice support.", "Ready"],
              ["Distribution readiness", "Debt consent evidence missing before release.", "Blocked"],
              ["Audit support", "Evidence index and source hash available.", "Ready"],
              ["Export package", "Certification PDF and workbook available after approval.", "Pending"],
            ].map(([title, detail, status]) => `
              <article>${chip(status)}<strong>${title}</strong><span>${detail}</span></article>
            `).join("")}
          </div>
          <div class="guided-split">
            <article class="concept-panel">
              <h3>Plain-English Waterfall Logic</h3>
              ${data.waterfall.tiers.map((tier) => `<div class="narrative-row"><strong>${tier.name}</strong><span>${tier.rule}</span></div>`).join("")}
            </article>
            <article class="concept-panel">
              <h3>Evidence Needed To Continue</h3>
              ${data.agreements.slice(0, 3).map((agreement) => `
                <button class="evidence-row" data-action="openAgreement" data-id="${agreement.id}">
                  <strong>${agreement.name}</strong><span>${agreement.evidence}</span>${chip(agreement.approvalStatus)}
                </button>
              `).join("")}
            </article>
          </div>
        </section>
      </div>
    `,
    ["Best for onboarding", "Strongest safety model", "Reduces process anxiety"]
  );
}

function renderWorkspaceDrawerConcept() {
  const selected = data.activities.find((item) => item.id === "act-red-northlake") || data.activities[0];
  return conceptFrame(
    "Concept 3",
    "Workspace + Context Drawer",
    "A focused workspace where the main surface stays calm and evidence, approvals, calculations, comments, and audit support open contextually without pushing the operator into modal stacks.",
    `
      <div class="workspace-concept">
        <section class="workspace-main">
          <div class="workspace-toolbar">
            <div><span class="eyebrow">Capital activity review</span><h3>Distribution and redemption queue</h3></div>
            <div>${chip("Evidence-first", "success")}${chip("No modal workflow", "neutral")}</div>
          </div>
          <div class="workspace-review-list">
            ${data.activities.map((activity) => `
              <button class="${activity.id === selected.id ? "active" : ""}" data-action="openActivity" data-id="${activity.id}">
                <span>${activity.kind}</span><strong>${activity.name}</strong><em>${activity.amount ? money(activity.amount) : "No cash"}</em>${chip(activity.status)}
              </button>
            `).join("")}
          </div>
          <article class="concept-panel">
            <div class="concept-panel-head"><h3>Investor Allocation Review</h3>${chip("Drawer updates by row", "blue")}</div>
            <table class="concept-table relaxed">
              <thead><tr><th>Investor</th><th>Capital Balance</th><th>Ownership</th><th>Reviewer</th><th>Status</th></tr></thead>
              <tbody>
                ${data.investors.map((investor) => `
                  <tr data-action="openInvestor" data-id="${investor.id}">
                    <td>${investor.name}</td><td>${money(investor.balance)}</td><td>${percent(investor.ownership)}</td><td>${investor.reviewer}</td><td>${chip(investor.status)}</td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </article>
        </section>
        <aside class="concept-context-panel">
          <span class="eyebrow">Context drawer</span>
          <h3>${selected.name}</h3>
          <p>${selected.evidence}. The reviewer can inspect retained agreement, waterfall support, approval history, and audit events without leaving the queue.</p>
          <div class="context-tabs"><span>Evidence</span><span>Waterfall</span><span>Approvals</span><span>Audit</span></div>
          <div class="context-stack">
            <div><strong>Supporting agreement</strong><span>Northlake Partial Redemption Agreement, sections 2.1 and 4.3.</span></div>
            <div><strong>Governance status</strong><span>Reviewer pending; debt covenant consent missing before release.</span></div>
            <div><strong>Export impact</strong><span>Investor statement package waits for approval and immutable package lock.</span></div>
            <div><strong>Comment thread</strong><span>Jordan: confirm lender consent before approval. Nina: hold certification until evidence is retained.</span></div>
          </div>
        </aside>
      </div>
    `,
    ["Best for reviewers", "Fast evidence investigation", "High focus, low clutter"]
  );
}

function renderTableFirstConcept() {
  const rows = data.investors.map((investor) => ({
    ...investor,
    allocation: Math.round(data.waterfall.distributableCash * investor.ownership / 100),
    exception: investor.status.includes("Pending") ? "Side letter" : investor.id === "inv-gp" ? "Promote approval" : "None",
  }));
  return conceptFrame(
    "Concept 4",
    "Institutional Table-First UI",
    "A refined, keyboard-friendly operations grid for advanced users who need density, speed, pinned metrics, inline readiness, and immediate transparency into investor-level waterfall outputs.",
    `
      <div class="table-first-shell">
        <div class="table-command-bar">
          <div><strong>Q1 2026 Distribution Workpaper</strong><span>Fund I / Riverside Industrial / WF-2026-Q1</span></div>
          <div class="compact-filters"><button>All classes</button><button>Exceptions</button><button>Awaiting signoff</button><button>Export view</button></div>
        </div>
        <section class="table-pinned-metrics">
          ${renderConceptMetric("Distributable cash", money(data.waterfall.distributableCash), "Current waterfall run", "blue")}
          ${renderConceptMetric("LP allocation", money(data.waterfall.tiers.reduce((sum, tier) => sum + tier.lp, 0)), "Across preferred and common", "green")}
          ${renderConceptMetric("GP promote", money(data.waterfall.tiers.reduce((sum, tier) => sum + tier.gp, 0)), "Catch-up and residual promote", "amber")}
          ${renderConceptMetric("Exceptions", data.exceptions.length, "Inline rows flagged", "red")}
        </section>
        <div class="institutional-grid-wrap">
          <table class="institutional-grid">
            <thead><tr><th>Investor</th><th>Class</th><th>Commitment</th><th>Funded</th><th>Unfunded</th><th>Ownership</th><th>Allocation</th><th>Exception</th><th>Cert.</th></tr></thead>
            <tbody>
              ${rows.map((row) => `
                <tr data-action="openInvestor" data-id="${row.id}">
                  <td><strong>${row.name}</strong><small>${row.id}</small></td><td>${row.className}</td><td>${money(row.commitment)}</td><td>${money(row.funded)}</td><td>${money(row.unfunded)}</td><td>${percent(row.ownership)}</td><td><strong>${money(row.allocation)}</strong></td><td>${row.exception === "None" ? chip("Clear", "success") : chip(row.exception, "warning")}</td><td>${chip(row.status)}</td>
                </tr>
                <tr class="grid-detail"><td colspan="9">Waterfall support: preferred return, return of capital, GP catch-up, residual promote. Evidence: executed LPA, side-letter index, approval history, calculation hash.</td></tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `,
    ["Best for power users", "Highest operational density", "Needs careful training"]
  );
}

function renderExecutiveOversightConcept() {
  return conceptFrame(
    "Concept 5",
    "Executive Oversight UI",
    "A leadership-oriented view that abstracts operational complexity into trust, readiness, risk, certification posture, signoff bottlenecks, and package delivery confidence.",
    `
      <div class="executive-layout">
        <section class="executive-brief">
          <div><span class="eyebrow">CFO close briefing</span><h3>Q1 distribution package is credible but not yet releasable.</h3><p>Waterfall calculations are complete and reporting packages are structurally ready. Release is gated by debt consent evidence, two investor statement reviews, and final certification.</p></div>
          <div class="executive-verdict"><span>Release posture</span><strong>Hold</strong><small>Operationally close, governance gate remains.</small></div>
        </section>
        <section class="executive-grid">
          <article class="executive-risk-card high"><span>Critical risk</span><strong>Debt consent evidence</strong><p>Blocks Northlake redemption payment and investor package release.</p></article>
          <article class="executive-risk-card medium"><span>Certification posture</span><strong>1 package awaiting signoff</strong><p>Waterfall binder can lock after reviewer acknowledgment.</p></article>
          <article class="executive-risk-card low"><span>Reporting confidence</span><strong>Exports structurally ready</strong><p>Workbook, certification, evidence index, and PDF package pass validation.</p></article>
        </section>
        <section class="executive-two-col">
          <article class="concept-panel">
            <h3>Signoff Bottlenecks</h3>
            ${data.approvals.slice(0, 4).map((approval) => `
              <button class="approval-route" data-action="openApproval" data-item="${approval.item}">
                <strong>${approval.area}: ${approval.item}</strong><span>${approval.owner} / ${approval.due}</span>${chip(approval.status)}
              </button>
            `).join("")}
          </article>
          <article class="concept-panel">
            <h3>Executive Package Trail</h3>
            ${[
              ["Waterfall support package", "Ready for certification review"],
              ["Investor statement package", "Two statements awaiting reviewer signoff"],
              ["Audit support binder", "Evidence index and source hash retained"],
              ["Distribution release memo", "Blocked pending debt consent"],
            ].map(([title, note]) => `<div class="executive-package-row"><strong>${title}</strong><span>${note}</span></div>`).join("")}
          </article>
        </section>
      </div>
    `,
    ["Best for CFO/controller review", "Strongest trust signal", "Detail intentionally deferred"]
  );
}

function panel(title, body) {
  return `<section class="panel"><div class="panel-head"><h2>${title}</h2></div>${body}</section>`;
}

function table(headers, rows, className = "") {
  return `
    <div class="table-wrap">
      <table class="${className}">
        <thead><tr>${headers.map((header) => `<th>${header}</th>`).join("")}</tr></thead>
        <tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join("")}</tr>`).join("")}</tbody>
      </table>
    </div>
  `;
}

function renderDrawer() {
  const drawer = state.drawer;
  return `
    <aside class="context-drawer">
      <div class="drawer-head">
        <div><span class="eyebrow">${drawer.kind}</span><h2>${drawer.title}</h2></div>
        <button class="icon-btn" data-action="closeDrawer" aria-label="Close drawer">x</button>
      </div>
      <div class="drawer-body">${drawer.body}</div>
    </aside>
  `;
}

function agreementDrawer(id) {
  const agreement = data.agreements.find((item) => item.id === id);
  const terms = (agreement.terms || []).map((term, index) => typeof term === "string" ? {
    id: "",
    key: `Term ${index + 1}`,
    value: term,
    status: agreement.reviewStatus,
    confidence: agreement.confidence,
    evidence: agreement.evidence,
  } : term);
  return {
    kind: "Agreement evidence",
    title: agreement.name,
    body: `
      <div class="summary-grid">
        <div><span>Type</span><strong>${agreement.type}</strong></div>
        <div><span>Confidence</span><strong>${agreement.confidence}%</strong></div>
        <div><span>Review</span><strong>${agreement.reviewStatus}</strong></div>
        <div><span>Approval</span><strong>${agreement.approvalStatus}</strong></div>
      </div>
      <h3>Extracted Terms</h3>
      <div class="support-list">${terms.map((term) => `
        <div class="term-review-row">
          <span>${term.key}: ${term.value}</span>
          ${chip(`${term.status} - ${term.confidence}%`)}
          <small>${term.evidence}</small>
          <div class="row-actions">
            ${term.id && term.status !== "Approved" ? button("Mark reviewed", "reviewTerm", "secondary", `data-id="${term.id}"`) : ""}
            ${term.id && term.status !== "Approved" ? button("Approve term", "approveTerm", "primary", `data-id="${term.id}"`) : ""}
          </div>
        </div>
      `).join("")}</div>
      <h3>Source Evidence</h3>
      <p>${agreement.evidence}</p>
      <div class="upload-zone compact">
        <label class="file-drop">
          <input type="file" data-action="uploadAgreementDocument" data-agreement-id="${agreement.id}" />
          <strong>Retain source file</strong>
          <small>Stores binary evidence with hash and agreement lineage.</small>
        </label>
      </div>
      <div class="support-list">
        ${(agreement.documents || []).map((document) => `
          <div><strong>${document.filename}</strong><br><small>${document.object_type} - ${document.sha256_hash}</small><br>${button("Download retained file", "downloadAgreementDocument", "secondary", `data-id="${document.id}"`)}</div>
        `).join("") || "<div>No retained binary documents yet.</div>"}
      </div>
      <div class="workflow-actions">
        ${button("Compare versions", "compareAgreement", "secondary", `data-id="${agreement.id}"`)}
        ${button("Download evidence", "downloadAgreement", "secondary", `data-id="${agreement.id}"`)}
      </div>
      <h3>Versioning</h3>
      <div class="support-list">
        <div>Version ${agreement.versionNo || 1}</div>
        <div>Supersedes: ${agreement.supersedes || "None"}</div>
        <div>Superseded by: ${agreement.supersededBy || "None"}</div>
      </div>
      <h3>Exceptions</h3>
      <div class="support-list">${agreement.exceptions.map((item) => `<div>${item}</div>`).join("")}</div>
    `,
  };
}

function genericDrawer(kind, title, detail) {
  return {
    kind,
    title,
    body: `
      <div class="support-list">
        <div>${detail}</div>
        <div>Prepared by ${workflowUsers.preparer}</div>
        <div>Reviewed by ${workflowUsers.reviewer}</div>
        <div>Approver: ${workflowUsers.approver}</div>
      </div>
      <h3>Audit Support</h3>
      <p>Evidence, reviewer notes, approval state, and export metadata are retained with this mock package.</p>
    `,
  };
}

function waterfallCertificationDrawer() {
  return {
    kind: "Waterfall certification",
    title: "Q1 2026 Waterfall Support Binder",
    body: `
      <div class="summary-grid">
        <div><span>Status</span><strong>Ready for lock</strong></div>
        <div><span>Evidence</span><strong>${data.agreements.reduce((sum, agreement) => sum + (agreement.documentCount || 0), 0)} retained files</strong></div>
        <div><span>Artifacts</span><strong>${(data.packageArtifacts || []).length}</strong></div>
        <div><span>Open blockers</span><strong>${(data.warningTiers || []).filter((warning) => warning.status === "Open").length}</strong></div>
      </div>
      <h3>Certification Summary</h3>
      <div class="support-list">
        ${(data.certificationMoments || []).map((item) => `<div>${item}</div>`).join("")}
      </div>
      <h3>Lineage</h3>
      <div class="support-list">
        <div>Source agreements: LPA amendment, Cascade side letter, Northlake redemption agreement.</div>
        <div>Approved economics: preferred return, return of capital, GP catch-up, residual promote split.</div>
        <div>Export lineage: waterfall binder, investor statement, controller workbook.</div>
      </div>
      <div class="workflow-actions">
        ${button("Lock waterfall package", "lockWaterfallPackage", "primary")}
      </div>
    `,
  };
}

function reportPreviewDrawer(report) {
  return {
    kind: "Reporting preview",
    title: report.name,
    body: `
      <div class="summary-grid">
        <div><span>Status</span><strong>${report.status}</strong></div>
        <div><span>Package</span><strong>${report.package}</strong></div>
        <div><span>Updated</span><strong>${report.updated}</strong></div>
        <div><span>Artifacts</span><strong>${(data.packageArtifacts || []).length}</strong></div>
      </div>
      <h3>Preview Sections</h3>
      <div class="support-list">
        ${(data.reportPreviews || []).map((preview) => `<div><strong>${preview.title}</strong><br><small>${preview.sections}</small></div>`).join("")}
      </div>
      <h3>Release Review</h3>
      <div class="support-list">
        <div>Certification language is reviewed before export or investor delivery.</div>
        <div>Evidence index and reproducibility disclosure are visible in the package preview.</div>
        <div>Rendered artifacts remain immutable after certification.</div>
      </div>
    `,
  };
}

function render() {
  const views = {
    dashboard: renderDashboard,
    onboarding: renderOnboarding,
    ownership: renderOwnership,
    agreements: renderAgreements,
    activity: renderActivity,
    waterfalls: renderWaterfalls,
    investors: renderInvestors,
    reports: renderReports,
    approvals: renderApprovals,
    audit: renderAudit,
    pilot: renderPilotWalkthrough,
    concepts: renderConcepts,
    settings: renderSettings,
  };
  app.innerHTML = (views[state.activeView] || renderDashboard)();
}

function flash(message) {
  state.toast = message;
  render();
  setTimeout(() => {
    state.toast = "";
    render();
  }, 2200);
}

app.addEventListener("click", (event) => {
  const navButton = event.target.closest("[data-view]");
  if (navButton) {
    setState({ activeView: navButton.dataset.view, drawer: null });
    requestAnimationFrame(() => window.scrollTo(0, 0));
    return;
  }

  const row = event.target.closest("tr[data-action]");
  const target = event.target.closest("[data-action]") || row;
  if (!target) return;

  const action = target.dataset.action;
  if (action === "toggleSidebar") {
    state.sidebarCollapsed = !state.sidebarCollapsed;
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(state.sidebarCollapsed));
    render();
  }
  if (action === "goDashboard") setState({ activeView: "dashboard", drawer: null });
  if (action === "openApprovals") setState({ activeView: "approvals", drawer: null });
  if (action === "selectConcept") setState({ conceptView: target.dataset.concept, drawer: null });
  if (action === "exportPackage") flash("CapitalLine export package queued.");
  if (action === "closeDrawer") setState({ drawer: null });
  if (action === "openAgreement") setState({ drawer: agreementDrawer(target.dataset.id) });
  if (action === "openInvestor") {
    const investor = data.investors.find((item) => item.id === target.dataset.id);
    setState({ selectedInvestorId: investor.id, drawer: genericDrawer("Investor evidence", investor.name, `${investor.className} capital balance is ${money(investor.balance)} with ${percent(investor.ownership)} ownership.`) });
  }
  if (action === "openInvestorDelivery") setState({ drawer: genericDrawer("Investor delivery workflow", target.dataset.id || "Selected investor", "Review certified statement package, delivery permissions, signed retrieval link, expiration, and acknowledgment history before release.") });
  if (action === "selectInvestor") setState({ selectedInvestorId: target.dataset.id });
  if (action === "openActivity") {
    const item = data.activities.find((activity) => activity.id === target.dataset.id);
    setState({ drawer: genericDrawer("Capital activity", item.name, `${item.kind} workflow status is ${item.status}. Amount: ${item.amount ? money(item.amount) : "No cash amount"}.`) });
  }
  if (action === "openReport") {
    const item = data.reports.find((report) => report.id === target.dataset.id);
    setState({ drawer: reportPreviewDrawer(item) });
  }
  if (action === "openApproval") setState({ drawer: genericDrawer("Approval control", target.dataset.item, "Preparer, reviewer, approver, notes, certification, and lock status are tracked.") });
  if (action === "openWaterfallCertification") setState({ drawer: waterfallCertificationDrawer() });
  if (action === "transitionApproval") {
    apiPost(`/capital/approvals/${target.dataset.id}/transition`, {
      next_state: "Reviewed",
      actor: "Jordan Ellis",
      comment: "Reviewed from CapitalLine operations workspace.",
    })
      .then(() => {
        flash("Approval state persisted.");
        return loadCapitalBackend();
      })
      .catch((error) => flash(`Approval update failed: ${error.message}`));
  }
  if (action === "selectWorkflowKind") setState({ workflowKind: target.dataset.kind });
  if (action === "prepareCapitalActivity") {
    const activityDate = document.querySelector("[data-field='activityDate']")?.value || "2026-06-30";
    const amount = Number(document.querySelector("[data-field='activityAmount']")?.value || 0);
    const evidence = document.querySelector("[data-field='activityEvidence']")?.value || `${state.workflowKind} support`;
    const certification = document.querySelector("[data-field='activityCertification']")?.value || "Support retained.";
    const route = state.workflowKind === "Distribution" ? "/capital/distributions" : state.workflowKind === "Redemption" ? "/capital/redemptions" : "/capital/contributions";
    apiPost(route, {
      entity_id: "ent-fund",
      investor_id: state.workflowKind === "Distribution" ? null : state.selectedInvestorId,
      class_id: state.workflowKind === "Distribution" ? null : "cls-a",
      activity_date: activityDate,
      amount,
      agreement_id: state.workflowKind === "Redemption" ? "agr-red-northlake" : "agr-lpa",
      evidence_reference: evidence,
      notes: `${state.workflowKind} prepared from operations workspace.`,
      preparer: workflowUsers.preparer,
      reviewer: workflowUsers.reviewer,
      approver: workflowUsers.approver,
      certification_text: certification,
    })
      .then(() => {
        flash(`${state.workflowKind} prepared and persisted.`);
        return loadCapitalBackend();
      })
      .catch((error) => flash(`${state.workflowKind} preparation failed: ${error.message}`));
  }
  if (action === "reviewTerm") {
    apiPatch(`/capital/agreements/terms/${target.dataset.id}/review`, {
      reviewer: workflowUsers.reviewer,
      lifecycle_status: "Reviewed",
      comment: "Reviewed from agreement evidence drawer.",
    })
      .then(() => {
        flash("Extracted term reviewed.");
        return loadCapitalBackend();
      })
      .catch((error) => flash(`Term review failed: ${error.message}`));
  }
  if (action === "approveTerm") {
    apiPost(`/capital/agreements/terms/${target.dataset.id}/approve`, {
      approver: workflowUsers.approver,
      certification_text: "Approved as operational economics source of truth.",
    })
      .then(() => {
        flash("Extracted economics approved.");
        return loadCapitalBackend();
      })
      .catch((error) => flash(`Term approval failed: ${error.message}`));
  }
  if (action === "lockWaterfallPackage") {
    apiPost("/capital/waterfalls/wf-q1-2026/lock", {
      actor: workflowUsers.approver,
      reviewer_notes: "Waterfall review completed from operations workspace.",
      certification_text: "I certify the waterfall package is complete and reproducible.",
    })
      .then(() => {
        flash("Waterfall package locked.");
        return loadCapitalBackend();
      })
      .catch((error) => flash(`Waterfall lock blocked: ${error.message}`));
  }
  if (action === "generateReportingPackage") {
    apiPost("/capital/reports/generate", {
      package_type: "Financial Statement Support Package",
      package_name: "CapitalLine Q2 2026 Controller Package",
      period_start: "2026-04-01",
      period_end: "2026-06-30",
      actor: workflowUsers.preparer,
      certification_text: "Prepared from retained agreements, approved economics, capital activity, approvals, and audit events.",
    })
      .then(() => {
        flash("Reporting package generated.");
        return loadCapitalBackend();
      })
      .catch((error) => flash(`Report generation blocked: ${error.message}`));
  }
  if (action === "exportReportXlsx") {
    window.open(`${API_BASE}/capital/reports/${target.dataset.id}/export/xlsx?actor=${encodeURIComponent(workflowUsers.approver)}`, "_blank", "noopener");
  }
  if (action === "exportReportPdf") {
    window.open(`${API_BASE}/capital/reports/${target.dataset.id}/export/pdf?actor=${encodeURIComponent(workflowUsers.approver)}`, "_blank", "noopener");
  }
  if (action === "downloadAgreement") {
    window.open(`${API_BASE}/capital/agreements/${target.dataset.id}/download`, "_blank", "noopener");
  }
  if (action === "downloadAgreementDocument") {
    window.open(`${API_BASE}/capital/agreements/documents/${target.dataset.id}?actor=${encodeURIComponent(workflowUsers.approver)}`, "_blank", "noopener");
  }
  if (action === "compareAgreement") {
    apiGet(`/capital/agreements/${target.dataset.id}/comparison`)
      .then((comparison) => {
        const deltas = comparison.term_deltas || [];
        setState({
          drawer: genericDrawer(
            "Agreement comparison",
            comparison.agreement.agreement_name,
            `${deltas.length} economics deltas identified. ${comparison.impact_summary.join(" ")}`
          ),
        });
      })
      .catch((error) => flash(`Agreement comparison failed: ${error.message}`));
  }
  if (action === "actionAssignment") {
    apiPost(`/capital/workflow-assignments/${target.dataset.id}/actions`, {
      action: target.dataset.assignmentAction || "accept",
      actor: workflowUsers.reviewer,
      comment: "Actioned from CapitalLine governance workspace.",
    })
      .then(() => {
        flash("Workflow assignment updated.");
        return loadCapitalBackend();
      })
      .catch((error) => flash(`Assignment update failed: ${error.message}`));
  }
  if (action === "stageSampleImport") {
    apiPost("/capital/imports/stage", {
      import_type: "investor_roster",
      source_name: "Pilot investor onboarding workbook",
      prepared_by: workflowUsers.preparer,
      rows: [
        { investor_name: "Blue Harbor Endowment", investor_type: "Endowment" },
        { investor_name: "Horizon Teachers Retirement System", investor_type: "Institutional LP" },
        { investor_type: "Missing name example" },
      ],
    })
      .then(() => {
        flash("Pilot import staged with validation results.");
        return loadCapitalBackend();
      })
      .catch((error) => flash(`Import staging failed: ${error.message}`));
  }
  if (action === "approveImport") {
    apiPost(`/capital/imports/${target.dataset.id}/approve`, {
      actor: workflowUsers.approver,
      certification_text: "I certify import exceptions and duplicates were reviewed before commit.",
    })
      .then(() => {
        flash("Import approved for controlled commit.");
        return loadCapitalBackend();
      })
      .catch((error) => flash(`Import approval failed: ${error.message}`));
  }
  if (action === "resolveImportItem") {
    apiPost(`/capital/imports/items/${target.dataset.id}/resolve`, {
      actor: workflowUsers.reviewer,
      resolution_note: "Resolved from onboarding import review queue.",
    })
      .then(() => {
        flash("Import exception resolved for staged review.");
        return loadCapitalBackend();
      })
      .catch((error) => flash(`Import exception resolution failed: ${error.message}`));
  }
  if (action === "commitImport") {
    apiPost(`/capital/imports/${target.dataset.id}/commit`, {
      actor: workflowUsers.approver,
      certification_text: "I certify this import was reconciled and committed to CapitalLine onboarding records.",
    })
      .then(() => {
        flash("Import committed with retained audit trail.");
        return loadCapitalBackend();
      })
      .catch((error) => flash(`Import commit failed: ${error.message}`));
  }
  if (action === "rollbackImport") {
    apiPost(`/capital/imports/${target.dataset.id}/rollback`, {
      actor: workflowUsers.approver,
      reason: "Pilot migration rollback demonstration.",
    })
      .then(() => {
        flash("Import rolled back with audit trail retained.");
        return loadCapitalBackend();
      })
      .catch((error) => flash(`Import rollback failed: ${error.message}`));
  }
  if (action === "deliverInvestorPackage") {
    apiPost("/capital/investor-deliveries", {
      artifact_id: target.dataset.id,
      investor_id: data.investors[0]?.id || "",
      recipient_name: data.investors[0]?.name || "Investor recipient",
      recipient_email: "investor.delivery@example.com",
      delivered_by: workflowUsers.approver,
    })
      .then(() => {
        flash("Investor package delivery link created and logged.");
        return loadCapitalBackend();
      })
      .catch((error) => flash(`Investor delivery failed: ${error.message}`));
  }
  if (action === "acknowledgeDelivery") {
    apiPost(`/capital/investor-deliveries/${target.dataset.id}/acknowledge`, {
      actor: data.investorDeliveries?.deliveries?.find((delivery) => delivery.id === target.dataset.id)?.recipient_name || "Investor recipient",
    })
      .then(() => {
        flash("Investor delivery acknowledgment recorded.");
        return loadCapitalBackend();
      })
      .catch((error) => flash(`Delivery acknowledgment failed: ${error.message}`));
  }
  if (action === "runPilotWalkthrough") {
    const prompts = data.pilotWalkthrough?.demo_mode?.operator_prompts || [];
    setState({
      drawer: genericDrawer(
        "Pilot walkthrough mode",
        data.pilotWalkthrough?.demo_mode?.scenario || "CapitalLine guided pilot",
        prompts.map((prompt, index) => `${index + 1}. ${prompt}`).join(" ")
      ),
    });
  }
  if (action === "lockQ2Period") {
    apiPost("/capital/governance/period-locks", {
      lock_type: "all",
      period_start: "2026-04-01",
      period_end: "2026-06-30",
      actor: workflowUsers.approver,
      certification_text: "I certify Q2 2026 is locked for certified reporting.",
    })
      .then(() => {
        flash("Q2 period locked.");
        return loadCapitalBackend();
      })
      .catch((error) => flash(`Period lock failed: ${error.message}`));
  }
  if (action === "createOwnershipSnapshot") {
    apiPost("/capital/ownership/snapshots", {
      snapshot_date: "2026-06-30",
      actor: workflowUsers.preparer,
    })
      .then(() => {
        flash("Ownership snapshot retained.");
        return loadCapitalBackend();
      })
      .catch((error) => flash(`Snapshot failed: ${error.message}`));
  }
  if (action === "openException") setState({ drawer: genericDrawer("Exception detail", target.dataset.item, "This item blocks readiness until evidence or approval is completed.") });
  if (action === "openEntity" || action === "openClass" || action === "openTier") setState({ drawer: genericDrawer("Evidence detail", target.dataset.item, "Source terms, calculation support, and review history are available.") });
  if (action === "setWaterfallStep") setState({ waterfallStep: target.dataset.step });
});

app.addEventListener("change", (event) => {
  const input = event.target.closest("input[data-action='uploadAgreementDocument']");
  if (!input || !input.files?.length) return;
  const form = new FormData();
  form.append("file", input.files[0]);
  form.append("object_type", "original");
  form.append("uploaded_by", workflowUsers.preparer);
  form.append("immutable", "true");
  apiUpload(`/capital/agreements/${input.dataset.agreementId}/documents`, form)
    .then(() => {
      flash("Agreement evidence retained with hash.");
      input.value = "";
      return loadCapitalBackend();
    })
    .catch((error) => flash(`Upload failed: ${error.message}`));
});

render();
loadCapitalBackend();
