import { parserOutputByInvoiceId } from "./data/payline-parser-output.js";
import { findAccountSignal, findDuplicateSignal, invoiceHistory } from "./data/payline-review-signals.js";
import { getVendorReadiness } from "./data/payline-vendor-readiness.js";

const withParserOutput = (invoice) => {
  const parserOutput = parserOutputByInvoiceId[invoice.id];
  if (!parserOutput) return invoice;
  const accountSignal = findAccountSignal(parserOutput.accountSuggestion || parserOutput.extracted?.expenseAccount?.value);
  const duplicateSignal = findDuplicateSignal(
    parserOutput.extracted?.invoiceNumber?.value,
    parserOutput.extracted?.vendor?.value,
    parserOutput.extracted?.amount?.value
  );
  return {
    ...invoice,
    extracted: parserOutput.extracted,
    duplicateWarning: parserOutput.duplicateWarning,
    accountSuggestion: parserOutput.accountSuggestion,
    accountSignal,
    duplicateSignal,
    submittedPackage: {
      ...parserOutput.submittedPackage,
      expenseAccount: accountSignal.display,
      recordLinePreview: duplicateSignal ? "Hold posting until duplicate decision is resolved." : accountSignal.recordLinePreview,
    },
  };
};

const invoices = [
  {
    id: "INV-1048",
    vendor: "BrightStone Electrical",
    property: "River North Apartments",
    amount: 18420,
    due: "05/24/2026",
    status: "Needs AP review",
    queue: "review",
    lifecycle: "needs-review",
    owner: "AP Reviewer",
    confidence: 84,
    issue: "Expense account needs confirmation",
    next: "Confirm and send for approval",
    evidence: "Invoice pages 1–2, PO #8821, receiving log",
    coding: "6200 - Repairs & Maintenance",
    priority: "High",
    extracted: {
      vendor: { label: "Vendor", value: "BrightStone Electrical", status: "Ready to confirm" },
      invoiceNumber: { label: "Invoice number", value: "INV-1048", status: "Ready to confirm" },
      invoiceDate: { label: "Invoice date", value: "05/14/2026", status: "Ready to confirm" },
      dueDate: { label: "Due date", value: "05/24/2026", status: "Ready to confirm" },
      amount: { label: "Amount", value: "$18,420", status: "Ready to confirm" },
      servicePeriod: { label: "Service period", value: "05/01/2026 - 05/10/2026", status: "Needs review" },
      property: { label: "Property", value: "River North Apartments", status: "Ready to confirm" },
      expenseAccount: { label: "Expense account", value: "6200 - Repairs & Maintenance", status: "Needs review" },
      vendorSupport: { label: "Vendor support", value: "W-9 not found", status: "Missing — enter manually" },
    },
    duplicateWarning: "No duplicate found for vendor, invoice number, amount, and date.",
    accountSuggestion: "6200 - Repairs & Maintenance",
  },
  {
    id: "INV-1051",
    vendor: "Northgate Plumbing",
    property: "Oak Harbor Retail",
    amount: 6725,
    due: "05/25/2026",
    status: "Needs AP review",
    queue: "review",
    lifecycle: "needs-review",
    owner: "AP Reviewer",
    confidence: 91,
    issue: "Possible duplicate invoice",
    next: "Resolve duplicate",
    evidence: "Invoice page 1, vendor history, prior payment match",
    coding: "6210 - Building Repairs",
    priority: "Medium",
    extracted: {
      vendor: { label: "Vendor", value: "Northgate Plumbing", status: "Ready to confirm" },
      invoiceNumber: { label: "Invoice number", value: "INV-1051", status: "Needs review" },
      invoiceDate: { label: "Invoice date", value: "05/15/2026", status: "Ready to confirm" },
      dueDate: { label: "Due date", value: "05/25/2026", status: "Ready to confirm" },
      amount: { label: "Amount", value: "$6,725", status: "Ready to confirm" },
      servicePeriod: { label: "Service period", value: "Missing", status: "Missing — enter manually" },
      property: { label: "Property", value: "Oak Harbor Retail", status: "Ready to confirm" },
      expenseAccount: { label: "Expense account", value: "6210 - Building Repairs", status: "Ready to confirm" },
      vendorSupport: { label: "Vendor support", value: "W-9 on file", status: "Ready to confirm" },
    },
    duplicateWarning: "Possible duplicate invoice: Northgate Plumbing INV-1051 matches a prior vendor/date/amount combination.",
    accountSuggestion: "6210 - Building Repairs",
  },
  {
    id: "INV-1055",
    vendor: "Evergreen Landscaping",
    property: "Cedar Point Multifamily",
    amount: 9300,
    due: "05/27/2026",
    status: "Awaiting Controller",
    queue: "approve",
    lifecycle: "awaiting-controller",
    owner: "Property Manager",
    confidence: 96,
    issue: "Ready for manager approval",
    next: "Approve invoice",
    evidence: "Invoice page 1, service contract, property approval policy",
    coding: "Landscaping contract",
    priority: "Low",
  },
  {
    id: "INV-1058",
    vendor: "Metro Elevator Services",
    property: "Union Square Office",
    amount: 21875,
    due: "05/29/2026",
    status: "Awaiting CFO",
    queue: "approve",
    lifecycle: "awaiting-cfo",
    owner: "Regional Controller",
    confidence: 88,
    issue: "Amount exceeds property manager approval limit",
    next: "Route approval",
    evidence: "Invoice, service agreement, approval matrix",
    coding: "Elevator maintenance",
    priority: "High",
  },
  {
    id: "INV-1060",
    vendor: "Summit Security",
    property: "Harbor Walk Mixed Use",
    amount: 12440,
    due: "05/30/2026",
    status: "Ready for payment review",
    queue: "pay",
    lifecycle: "ready-payment",
    owner: "Treasury",
    confidence: 98,
    issue: "Approved and matched",
    next: "Add to payment batch",
    evidence: "Approved invoice, contract, ACH instructions",
    coding: "Security services",
    priority: "Low",
  },
  {
    id: "INV-1062",
    vendor: "BluePeak Roofing",
    property: "Maple Crossing Industrial",
    amount: 48500,
    due: "06/02/2026",
    status: "Ready for payment review",
    queue: "pay",
    lifecycle: "ready-payment",
    owner: "Treasury",
    confidence: 94,
    issue: "Approved capital repair package",
    next: "Add to payment batch",
    evidence: "Invoice, approval memo, W-9, lien waiver",
    coding: "Capital repair project",
    priority: "Medium",
  },
].map(withParserOutput);

const app = document.querySelector("#app");

let state = {
  view: "home",
  selectedInvoiceId: invoices[0].id,
  drawerOpen: false,
  sidebarCollapsed: false,
  selectedIds: new Set(),
  peopleRoles: [
    { name: "Maria Chen", email: "maria.chen@highland.example", role: "AP Specialist", access: "All properties", authority: "Prepare and submit invoices", backup: "Jordan Lee", status: "Active" },
    { name: "Jordan Lee", email: "jordan.lee@highland.example", role: "AP Manager", access: "All properties", authority: "New vendor and AP exception review", backup: "Maria Chen", status: "Active" },
    { name: "Dana Patel", email: "dana.patel@highland.example", role: "Controller", access: "Operating portfolio", authority: "Approve invoices up to $99,999", backup: "Mark Rivera", status: "Active" },
    { name: "Mark Rivera", email: "mark.rivera@highland.example", role: "CFO", access: "All entities", authority: "Approve invoices $100,000 and over; CFO payment packages", backup: "Dana Patel", status: "Active" },
    { name: "Sam Nguyen", email: "sam.nguyen@highland.example", role: "Property Manager", access: "River North, Oak Harbor", authority: "Property-level support review", backup: "Dana Patel", status: "Active" },
    { name: "Avery Brooks", email: "avery.brooks@audit.example", role: "Read-only Auditor", access: "Approved packages only", authority: "View retained support; no edits or approvals", backup: "None", status: "Active" },
  ],
  approvalMatrix: {
    version: "Approval Matrix v1",
    status: "Active policy",
    source: "Manual thresholds",
    uploadedFile: "",
    extractedCount: 0,
    testInvoice: { amount: 18420, property: "River North Apartments", category: "Repairs & Maintenance" },
    rules: [
      { range: "$0 - $99,999", min: 0, max: 99999, approverRole: "Controller", approver: "Controller", reason: "Controller approval required for invoices up to $99,999" },
      { range: "$100,000+", min: 100000, max: Infinity, approverRole: "CFO", approver: "CFO", reason: "CFO approval required for invoices $100,000 and over" },
      { range: "New vendor", min: 0, max: Infinity, approverRole: "AP Manager", approver: "AP Manager", reason: "AP Manager reviews new-vendor support before controller/CFO approval" },
      { range: "Payment release review", min: 0, max: Infinity, approverRole: "Treasury Reviewer", approver: "Treasury Reviewer", reason: "Treasury Reviewer must be assigned before payment-release review is enabled" },
    ],
    history: [
      { version: "Approval Matrix v1", status: "Active", changedBy: "Jordan Lee", changedAt: "05/28/2026 4:18 PM", note: "Controller/CFO thresholds activated for invoice approvals" },
      { version: "Draft import", status: "Retained", changedBy: "Jordan Lee", changedAt: "05/28/2026 3:54 PM", note: "Uploaded matrix reviewed before use" },
    ],
  },
  cfoBatchDecision: "Batch awaiting CFO decision",
  cfoReadyPackageStatus: "Latest support package is ready for CFO decision",
  paymentExceptionStatus: "Exception review needed",
  cfoDecisionExportStatus: "CFO export package assembled for decision support",
  cfoDecisionHistory: [
    { decision: "Batch approved for payment processing", cfo: "Dana Patel", timestamp: "05/27/2026 11:22 AM", status: "Latest CFO decision" },
    { decision: "Changes requested by CFO", cfo: "Dana Patel", timestamp: "05/27/2026 10:58 AM", status: "Prior CFO decision" },
    { decision: "Batch held by CFO", cfo: "Dana Patel", timestamp: "05/27/2026 10:32 AM", status: "Prior CFO decision" },
  ],
  paymentPackageHistory: [
    { timestamp: "05/27/2026 11:05 AM", clerk: "Maria Chen", cfoStatus: "Batch awaiting CFO decision", batchAmount: 39265, status: "Latest package" },
    { timestamp: "05/27/2026 10:40 AM", clerk: "Maria Chen", cfoStatus: "Changes requested by CFO", batchAmount: 30965, status: "Prior package" },
  ],
  toast: "",
};

let uploadedInvoiceCounter = 1001;

const navItems = [
  ["home", "Home", "home"],
  ["intake", "Intake", "upload"],
  ["invoices", "Invoices", "invoice"],
  ["approvals", "Approvals", "check"],
  ["payments", "Payments", "payment"],
  ["reports", "Reports", "report"],
  ["admin", "Settings", "settings"],
];

function navIcon(name) {
  const icons = {
    home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.8V21h5v-6h4v6h5V9.8"/></svg>',
    upload: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M5 16v4h14v-4"/></svg>',
    invoice: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10l2 2v16l-3-2-3 2-3-2-3 2-3-2V6a3 3 0 0 1 3-3Z"/><path d="M8 9h8"/><path d="M8 13h8"/><path d="M8 17h5"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/><path d="M4 4h16v16H4z"/></svg>',
    payment: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h18v10H3z"/><path d="M3 10h18"/><path d="M7 15h4"/></svg>',
    report: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l3 3v15H6z"/><path d="M14 3v4h4"/><path d="M9 13h6"/><path d="M9 17h6"/><path d="M9 9h2"/></svg>',
    settings: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2 3.4-.2-.1a1.7 1.7 0 0 0-1.9.1 8 8 0 0 1-1.7.7 1.7 1.7 0 0 0-1.2 1.5V23H11v-.4a1.7 1.7 0 0 0-1.2-1.5 8 8 0 0 1-1.7-.7 1.7 1.7 0 0 0-1.9-.1l-.2.1-2-3.4.1-.1A1.7 1.7 0 0 0 4.4 15a8 8 0 0 1 0-2 1.7 1.7 0 0 0-.3-1.9L4 11l2-3.4.2.1a1.7 1.7 0 0 0 1.9-.1 8 8 0 0 1 1.7-.7A1.7 1.7 0 0 0 11 5.4V5h2v.4a1.7 1.7 0 0 0 1.2 1.5 8 8 0 0 1 1.7.7 1.7 1.7 0 0 0 1.9.1l.2-.1 2 3.4-.1.1a1.7 1.7 0 0 0-.3 1.9 8 8 0 0 1 0 2Z"/></svg>',
  };
  return icons[name] || icons.home;
}

const money = (value) => value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const selectedInvoice = () => invoices.find((invoice) => invoice.id === state.selectedInvoiceId) || invoices[0];
const byQueue = (queue) => invoices.filter((invoice) => invoice.queue === queue);
const escapeHtml = (value = "") => String(value).replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[char]));

const lifecycleSteps = [
  { key: "draft", label: "Draft / uploaded", owner: "AP", next: "Start extraction review", tone: "blue" },
  { key: "needs-review", label: "Needs AP review", owner: "AP", next: "Confirm fields and coding", tone: "warn" },
  { key: "submitted", label: "Submitted for approval", owner: "Approver", next: "Wait for route", tone: "blue" },
  { key: "awaiting-controller", label: "Awaiting Controller", owner: "Controller", next: "Controller decision", tone: "blue" },
  { key: "awaiting-cfo", label: "Awaiting CFO", owner: "CFO", next: "CFO decision", tone: "blue" },
  { key: "returned", label: "Returned to AP", owner: "AP", next: "Fix and resubmit", tone: "warn" },
  { key: "rejected", label: "Rejected", owner: "AP", next: "Retain support", tone: "red" },
  { key: "approved", label: "Approved", owner: "AP", next: "Move to payment review", tone: "green" },
  { key: "ready-payment", label: "Ready for payment review", owner: "AP / Treasury", next: "Prepare payment batch", tone: "green" },
  { key: "in-payment-batch", label: "In payment batch", owner: "CFO", next: "Review payment package", tone: "blue" },
];

function lifecycleMeta(invoice) {
  const inferred = invoice.lifecycle || (invoice.returnReason ? "returned" : invoice.queue === "review" ? "needs-review" : invoice.queue === "approve" ? "awaiting-controller" : invoice.queue === "pay" ? "ready-payment" : "draft");
  return lifecycleSteps.find((step) => step.key === inferred) || lifecycleSteps[0];
}

function lifecycleIndex(invoice) {
  const key = lifecycleMeta(invoice).key;
  return Math.max(0, lifecycleSteps.findIndex((step) => step.key === key));
}

function findUserByRole(role) {
  return state.peopleRoles.find((person) => person.role === role && person.status === "Active") || null;
}

function matrixRolesWithoutActiveUsers() {
  return [...new Set(state.approvalMatrix.rules.map((rule) => rule.approverRole || rule.approver))].filter((role) => !findUserByRole(role));
}

function activeUserByName(name) {
  return state.peopleRoles.find((person) => person.name === name && person.status === "Active") || null;
}

function evaluateApprovalRoute(invoice) {
  const rule = state.approvalMatrix.rules.find((item) => invoice.amount >= item.min && invoice.amount <= item.max) || state.approvalMatrix.rules[state.approvalMatrix.rules.length - 1];
  const role = rule.approverRole || rule.approver;
  const approverUser = findUserByRole(role);
  return {
    approver: approverUser ? approverUser.name : role,
    approverRole: role,
    approverEmail: approverUser?.email || "Not assigned",
    backupApprover: approverUser?.backup || "Not assigned",
    rule: rule.reason,
    version: state.approvalMatrix.version,
    status: state.approvalMatrix.status,
    source: state.approvalMatrix.source,
  };
}

function approvalRouteSummary(route) {
  if (!route) return "";
  return `${route.approver} (${route.approverRole || "Approver"}) · ${route.rule}`;
}

function setState(patch) {
  state = { ...state, ...patch };
  render();
}


const routeWorkflows = {
  home: {
    readinessAction: "Review first invoice",
    readinessHelp: "Open the first invoice and keep payment, export, and ERP actions separated.",
    primaryAction: "open-first-invoice",
  },
  intake: {
    readinessAction: "Upload invoices",
    readinessHelp: "Add invoice files for extraction review and approver source-document support.",
    primaryAction: "trigger-invoice-upload",
  },
  invoices: {
    readinessAction: "Confirm and send for approval",
    readinessHelp: "Confirm extracted fields before the package enters approval.",
    primaryAction: "confirm-extraction",
  },
  approvals: {
    readinessAction: "Approve invoice package",
    readinessHelp: "Approver decisions route the package to payment review; bank release remains a separate approval.",
    primaryAction: "approve-current-package",
  },
  payments: {
    readinessAction: "Prepare payment-review file for review",
    readinessHelp: "Prepare the payment file for final review before any bank step.",
    primaryAction: "prepare-payment-file",
  },
  reports: {
    readinessAction: "Prepare CFO export package",
    readinessHelp: "Prepare the retained decision package for CFO review.",
    primaryAction: "mock-export",
  },
  admin: {
    readinessAction: "Review settings controls",
    readinessHelp: "Open role and approval controls without changing live security, billing, ERP, or payment settings.",
    primaryAction: "open-settings-controls",
  },
};

function currentRouteWorkflow(options = {}) {
  return {
    ...(routeWorkflows[state.view] || routeWorkflows.home),
    ...options,
  };
}

function controlReadinessPanel(options = {}) {
  const workflow = currentRouteWorkflow(options);
  return `<section class="control-readiness-strip" aria-label="Current PayLine step"><span>Current step</span><strong>${workflow.readinessAction}</strong><small>${workflow.readinessHelp}</small></section>`;
}

function layout(content, options = {}) {
  const invoice = selectedInvoice();
  const workflow = currentRouteWorkflow(options);
  app.innerHTML = `
    <input id="invoice-upload-input" class="visually-hidden-file" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" />
    <input id="approval-matrix-upload-input" class="visually-hidden-file" type="file" accept=".csv,.xlsx,.xls,.pdf,.doc,.docx,text/csv,application/pdf" />
    <div class="pl-shell ${state.drawerOpen ? "drawer-open" : "drawer-closed"} ${state.sidebarCollapsed ? "sidebar-collapsed" : ""}">
      <aside class="pl-sidebar">
        <div class="pl-brand">
          <img class="pl-logo" src="./assets/brand/property-line-symbol.png" alt="PropertyLine" />
          <div class="brand-text">
            <strong>PayLine</strong>
            <span>PropertyLine</span>
          </div>
        </div>
        <nav class="pl-nav">
          ${navItems.map(([key, label, icon]) => `<button class="${state.view === key ? "active" : ""}" data-view="${key}"><span class="nav-icon">${navIcon(icon)}</span><span class="nav-label">${label}</span></button>`).join("")}
          <button class="sidebar-toggle" data-action="toggle-sidebar" aria-label="${state.sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}"><span class="nav-icon toggle-icon">${state.sidebarCollapsed ? "›" : "‹"}</span><span class="nav-label">${state.sidebarCollapsed ? "Expand" : "Collapse"}</span></button>
        </nav>
        <div class="pl-sidebar-card">
          <span>Today</span>
          <strong>${byQueue("review").length + byQueue("approve").length} need action</strong>
          <small>Review, approve, or route exceptions.</small>
        </div>
      </aside>

      <main class="pl-main">
        <header class="pl-topbar">
          <div>
            <p class="eyebrow">Accounts payable</p>
            <h1>${options.title || "Invoices that need attention"}</h1>
            <p>${options.subtitle || "Review exceptions, approve clean invoices, and prepare payment batches."}</p>
          </div>
          <div class="pl-top-actions">
            <button class="btn ghost" data-action="toggle-drawer">${state.drawerOpen ? "Hide details" : "Details"}</button>
            <button class="btn primary" data-action="${workflow.primaryAction}">${options.primary || invoice.next}</button>
          </div>
        </header>
        ${state.toast ? `<div class="toast">${escapeHtml(state.toast)}</div>` : ""}
        ${content}
      </main>

      ${state.drawerOpen ? evidenceDrawer(invoice) : ""}
    </div>
  `;
}

function statusChip(invoice) {
  const meta = lifecycleMeta(invoice);
  return `<span class="chip ${meta.tone}">${meta.label}</span>`;
}

function lifecycleProgress(invoice, compact = false) {
  const currentIndex = lifecycleIndex(invoice);
  const visibleSteps = lifecycleSteps.filter((step) => !["submitted", "approved"].includes(step.key) || ["submitted", "approved"].includes(lifecycleMeta(invoice).key));
  return `
    <section class="lifecycle-card ${compact ? "compact" : ""}">
      <div class="lifecycle-head">
        <div>
          <span class="eyebrow">Invoice lifecycle</span>
          <h3>${lifecycleMeta(invoice).label}</h3>
          <p>${invoice.vendor} · ${invoice.id}. Owner: ${invoice.owner}. Next: ${invoice.next || lifecycleMeta(invoice).next}.</p>
        </div>
        ${statusChip(invoice)}
      </div>
      <div class="lifecycle-rail" aria-label="Invoice lifecycle status">
        ${visibleSteps.map((step) => {
          const stepIndex = lifecycleSteps.findIndex((item) => item.key === step.key);
          const stateClass = stepIndex < currentIndex ? "done" : stepIndex === currentIndex ? "current" : "future";
          return `<div class="lifecycle-step ${stateClass}"><span></span><strong>${step.label}</strong><small>${step.owner}</small></div>`;
        }).join("")}
      </div>
    </section>
  `;
}

function lifecycleStatusList(items = invoices.slice(0, 6)) {
  return `
    <section class="lifecycle-list-card">
      <div class="lifecycle-head compact-head">
        <div>
          <span class="eyebrow">Where invoices are now</span>
          <h3>Lifecycle status</h3>
          <p>Each invoice shows who has it, what is blocking it, and the next action.</p>
        </div>
      </div>
      <div class="lifecycle-status-list">
        ${items.map((invoice) => `<button data-invoice="${invoice.id}"><span>${statusChip(invoice)}<strong>${invoice.vendor}</strong></span><small>${invoice.owner} · ${invoice.next}</small></button>`).join("")}
      </div>
    </section>
  `;
}

function invoiceRow(invoice) {
  const selected = state.selectedInvoiceId === invoice.id;
  const checked = state.selectedIds.has(invoice.id);
  return `
    <button class="invoice-row ${selected ? "selected" : ""}" data-invoice="${invoice.id}">
      <span class="select-cell"><input type="checkbox" data-select-invoice="${invoice.id}" ${checked ? "checked" : ""} aria-label="Select ${invoice.id}" /></span>
      <span class="invoice-cell">
        <strong>${invoice.vendor}</strong>
        <small>${invoice.id} · ${invoice.property}</small>
      </span>
      <span class="amount-cell">${money(invoice.amount)}</span>
      <span class="due-cell">${invoice.due}</span>
      <span class="status-cell">${statusChip(invoice)}</span>
    </button>
  `;
}

function fieldTone(status) {
  if (status === "Ready to confirm") return "green";
  if (status === "Missing — enter manually") return "red";
  return "warn";
}

function parsingFieldCard(field) {
  return `
    <article class="parsing-field ${fieldTone(field.status)}">
      <div>
        <span>${field.label}</span>
        <strong>${field.value}</strong>
      </div>
      <em>${field.status}</em>
    </article>
  `;
}

function reviewSignalPanel(invoice) {
  const account = invoice.accountSignal;
  const duplicate = invoice.duplicateSignal;
  const watchedDuplicate = duplicate || invoiceHistory.find((item) => item.invoiceNumber === "INV-1051");
  if (!account && !watchedDuplicate) return "";
  return `
    <div class="review-signal-grid">
      ${account ? `
        <article class="review-signal-card blue">
          <span>Account match</span>
          <strong>Account match: ${account.number} - ${account.name}</strong>
          <p>${account.searchTerms.join(", ")}</p>
          <small>${account.treatment}: ${account.recordLinePreview}</small>
        </article>
      ` : ""}
      ${watchedDuplicate ? `
        <article class="review-signal-card warn">
          <span>Possible duplicate invoice watch</span>
          <strong>Possible duplicate invoice: Prior invoice: ${watchedDuplicate.vendor} ${watchedDuplicate.invoiceNumber}</strong>
          <p>${watchedDuplicate.amount} · paid ${watchedDuplicate.paidDate}</p>
          <small>${duplicate ? "Resolve duplicate before approval" : "Resolve duplicate before approval when vendor, invoice number, date, and amount match."}</small>
        </article>
      ` : ""}
    </div>
  `;
}

function vendorReadinessPanel(invoice) {
  const vendor = getVendorReadiness(invoice.vendor);
  return `
    <section class="vendor-readiness-card">
      <div class="vendor-readiness-head">
        <div>
          <span class="eyebrow">Vendor support</span>
          <h3>${vendor.vendor}</h3>
          <p>${vendor.note}</p>
        </div>
        <button class="btn secondary" data-action="open-vendor-profile">Open vendor profile</button>
      </div>
      <div class="vendor-readiness-grid">
        <div><span>Tax</span><strong>${vendor.w9}</strong></div>
        <div><span>Insurance</span><strong>${vendor.insurance}</strong></div>
        <div><span>Payment method</span><strong>${vendor.ach}</strong></div>
        <div><span>Approval</span><strong>${vendor.approval}</strong></div>
      </div>
    </section>
  `;
}

function returnedInvoiceBanner(invoice) {
  if (!invoice.returnReason) return "";
  return `
    <section class="returned-invoice-card">
      <div>
        <span class="eyebrow">Returned by approver</span>
        <h3>${invoice.returnedBy || "Approver"} requested more information</h3>
        <p>${invoice.returnReason}</p>
      </div>
      <button class="btn primary" data-action="resubmit-returned-invoice" data-invoice="${invoice.id}">Resubmit package</button>
    </section>
  `;
}

function parserReviewPanel(invoice) {
  if (!invoice.extracted) return "";
  const fields = Object.values(invoice.extracted);
  const attentionFields = fields.filter((field) => field.status !== "Ready to confirm");
  const visibleFields = attentionFields.length ? attentionFields : fields.slice(0, 4);
  return `
    <section class="parser-handoff-card compact-review-card">
      <div class="handoff-head">
        <div>
          <span class="eyebrow">Selected invoice</span>
          <h2>${invoice.vendor}</h2>
          <p>${invoice.issue}. Confirm the fields below, then send the package for approval.</p>
        </div>
        <button class="btn primary" data-action="confirm-extraction">Confirm and send for approval</button>
      </div>
      <div class="parsing-field-grid compact">
        ${visibleFields.map(parsingFieldCard).join("")}
      </div>
      <details class="review-detail-drawer">
        <summary><span>Support checks</span><strong>Duplicate, account, and vendor support details</strong></summary>
        <div class="review-alerts">
          <div class="review-alert ${invoice.duplicateWarning?.startsWith("Possible") ? "warn" : "green"}">
            <span>Duplicate check</span>
            <strong>${invoice.duplicateWarning}</strong>
          </div>
          <div class="review-alert blue">
            <span>Account suggestion</span>
            <strong>${invoice.accountSignal?.display || invoice.accountSuggestion}</strong>
          </div>
        </div>
        ${reviewSignalPanel(invoice)}
      </details>
    </section>
  `;
}

function submittedPackageSummary(invoice) {
  if (!invoice.packageSubmitted || !invoice.submittedPackage) return "";
  const pkg = invoice.submittedPackage;
  return `
    <section class="submitted-package-card">
      <div>
        <span class="eyebrow">Submitted package</span>
        <h3>${pkg.vendor} ${pkg.invoiceNumber}</h3>
        <p>${pkg.property} · ${pkg.amount} · ${pkg.servicePeriod}</p>
      </div>
      <dl>
        <dt>Expense account</dt><dd>${pkg.expenseAccount}</dd>
        <dt>Support</dt><dd>${pkg.supportSummary}</dd>
        ${pkg.sourceDocument ? `<dt>Source document</dt><dd>${pkg.sourceDocument.filename}</dd>` : ""}
        ${pkg.approvalRoute ? `<dt>Approval route</dt><dd>${approvalRouteSummary(pkg.approvalRoute)}</dd><dt>Backup approver</dt><dd>${pkg.approvalRoute.backupApprover}</dd>` : ""}
        <dt>RecordLine preview</dt><dd>${pkg.recordLinePreview}</dd>
        <dt>Submitted</dt><dd>${pkg.submittedBy} · ${pkg.submittedAt}</dd>
      </dl>
    </section>
  `;
}

function queueCard(title, queue, copy) {
  const items = byQueue(queue);
  return `
    <section class="queue-card">
      <div class="queue-card-head">
        <div>
          <h3>${title}</h3>
          <p>${copy}</p>
        </div>
        <strong>${items.length}</strong>
      </div>
      <div class="mini-list">
        ${items.map((invoice) => `
          <button data-invoice="${invoice.id}">
            <span>${invoice.vendor}</span>
            <strong>${money(invoice.amount)}</strong>
          </button>
        `).join("")}
      </div>
    </section>
  `;
}

function recordLinePayableHandoffCard() {
  return `
    <section class="table-card">
      <div class="summary-bar">
        <div><span class="pl-muted">RecordLine handoff</span><strong>Payable fact preview</strong></div>
        <div><span class="pl-muted">Live actions</span><strong>Payment and ERP separated</strong></div>
        <button class="btn primary" data-view="approvals">Review approved package</button>
      </div>
      <div class="invoice-table">
        <div class="invoice-head"><span>Vendor</span><span>Property</span><span>Amount</span><span>Service period</span><span>Status</span></div>
        <div class="invoice-row"><span>BrightStone Electrical<br/><small>6200 - Repairs & Maintenance</small></span><span>River North Apartments</span><span>$18,420</span><span>05/01/2026 - 05/10/2026</span><span>${statusChip({ queue: "approve", status: "Approved package" })}</span></div>
      </div>
      <p class="exception-boundary">RecordLine can review the payable facts; payment release, bank transmission, and live ERP posting require separate approval.</p>
    </section>
  `;
}

function renderHome() {
  const invoice = selectedInvoice();
  const reviewTotal = byQueue("review").reduce((sum, item) => sum + item.amount, 0);
  const approvalTotal = byQueue("approve").reduce((sum, item) => sum + item.amount, 0);
  const paymentTotal = byQueue("pay").reduce((sum, item) => sum + item.amount, 0);
  const content = `
    <section class="home-hero-card">
      <div class="home-hero-copy">
        <span class="eyebrow">Next best action</span>
        <h2>Review ${invoice.vendor}</h2>
        <p>${invoice.issue}. Confirm the invoice facts, then send the package for approval.</p>
        <div class="home-hero-actions">
          <button class="btn primary" data-view="invoices">Open invoice</button>
          <button class="btn secondary" data-action="toggle-drawer">View support</button>
        </div>
      </div>
      <div class="home-hero-summary">
        <div><span>Amount</span><strong>${money(invoice.amount)}</strong></div>
        <div><span>Due</span><strong>${invoice.due}</strong></div>
        <div><span>Owner</span><strong>${invoice.owner}</strong></div>
      </div>
    </section>

    <section class="home-stat-grid" aria-label="PayLine summary">
      <article><span>Review</span><strong>${byQueue("review").length}</strong><small>${money(reviewTotal)} needs AP attention</small></article>
      <article><span>Approve</span><strong>${byQueue("approve").length}</strong><small>${money(approvalTotal)} ready for decision</small></article>
      <article><span>Pay</span><strong>${byQueue("pay").length}</strong><small>${money(paymentTotal)} approved for batch prep</small></article>
      <article><span>Open value</span><strong>${money(invoices.reduce((sum, item) => sum + item.amount, 0))}</strong><small>across active invoices</small></article>
    </section>

    <section class="home-work-grid">
      <article class="home-work-card priority">
        <div class="home-work-head"><span>Today</span><strong>Review exceptions</strong></div>
        <p>Start with the two invoices that need coding or match confirmation.</p>
        <div class="home-work-list">
          ${byQueue("review").map((item) => `<button data-invoice="${item.id}"><span>${item.vendor}</span><strong>${money(item.amount)}</strong></button>`).join("")}
        </div>
      </article>
      <article class="home-work-card">
        <div class="home-work-head"><span>Next</span><strong>Approval packages</strong></div>
        <p>${byQueue("approve").length} clean packages are waiting for the right approver.</p>
        <button class="btn secondary" data-view="approvals">Open approvals</button>
      </article>
      <article class="home-work-card">
        <div class="home-work-head"><span>Then</span><strong>Payment batch</strong></div>
        <p>${byQueue("pay").length} approved invoices are ready for payment-review file review.</p>
        <button class="btn secondary" data-view="payments">Open payments</button>
      </article>
    </section>

    ${lifecycleStatusList()}
  `;
  layout(content, { title: "PayLine workspace", subtitle: "A calm AP queue for invoice review, approvals, and payment prep.", primary: "Review first invoice" });
}

function renderInvoices(filter = "all") {
  const visible = filter === "all" ? invoices : byQueue(filter);
  const content = `
    <section class="toolbar-card">
      <div>
        <strong>${visible.length} invoices</strong>
        <span>Choose an invoice, then confirm only the fields that need attention.</span>
      </div>
      <div class="segmented">
        ${[["all", "All"], ["review", "Review"], ["approve", "Approve"], ["pay", "Pay"]].map(([key, label]) => `<button class="${filter === key ? "active" : ""}" data-filter="${key}">${label}</button>`).join("")}
      </div>
    </section>
    <section class="invoice-workspace">
      <div class="table-card invoice-queue-card">
        <div class="invoice-table">
          <div class="invoice-head"><span></span><span>Invoice</span><span>Amount</span><span>Due</span><span>Status</span></div>
          ${visible.map(invoiceRow).join("")}
        </div>
      </div>
      <div>
        ${returnedInvoiceBanner(selectedInvoice())}
        ${lifecycleProgress(selectedInvoice())}
        ${parserReviewPanel(selectedInvoice())}
        ${submittedPackageSummary(selectedInvoice())}
      </div>
    </section>
  `;
  layout(content, { title: "Invoice queue", subtitle: "Review the selected invoice and keep support detail one click away.", primary: selectedInvoice().next });
}

function renderIntake() {
  const content = `
    <section class="upload-card">
      <div class="upload-zone">
        <span>⬆</span>
        <h2>Upload invoices</h2>
        <p>Drop PDFs or images here. PayLine extracts vendor, amount, property, coding, and approval route.</p>
        <button class="btn primary" data-action="trigger-invoice-upload">Choose files</button>
      </div>
      <div class="checklist-card">
        <h3>After upload</h3>
        <ul>
          <li>Extraction runs automatically</li>
          <li>Only exceptions go to review</li>
          <li>Support details remain one click away</li>
        </ul>
      </div>
    </section>
  `;
  layout(content, { title: "Invoice intake", subtitle: "Upload invoices and review extraction results.", primary: "Upload invoices" });
}

function approvalDecisionCard(invoice) {
  const pkg = invoice.submittedPackage;
  const decision = invoice.approvalDecision || "awaiting approver";
  if (!pkg) {
    const route = evaluateApprovalRoute(invoice);
    return `
      <article class="approval-card">
        <div>${statusChip(invoice)}<h3>${invoice.vendor}</h3><p>${invoice.property}</p></div>
        <strong>${money(invoice.amount)}</strong>
        <small>${invoice.issue}</small>
        <dl class="approval-package-list">
          <dt>Approval route</dt><dd>${route.approver} · ${route.approverRole}</dd>
          <dt>Matrix rule applied</dt><dd>${route.rule}</dd>
          <dt>Backup approver</dt><dd>${route.backupApprover}</dd>
        </dl>
        <div class="button-row">
          <button class="btn primary" data-action="approve-package" data-invoice="${invoice.id}">Approve invoice package</button>
          <button class="btn secondary" data-action="open-support" data-invoice="${invoice.id}">View support</button>
        </div>
      </article>
    `;
  }
  return `
    <article class="approval-card decision-ready">
      <div class="approval-card-head">
        <div>${statusChip(invoice)}<h3>${pkg.vendor}</h3><p>${pkg.property}</p></div>
        <strong>${pkg.amount}</strong>
      </div>
      <div class="decision-state">
        <span>Decision-ready package</span>
        <strong>What am I approving?</strong>
        <small>${pkg.vendor} ${pkg.invoiceNumber}: amount, support, service period, coding, and RecordLine treatment. Payment release stays in payment batch review.</small>
      </div>
      <dl class="approval-package-list">
        <dt>Invoice</dt><dd>${pkg.invoiceNumber}</dd>
        <dt>Service period</dt><dd>${pkg.servicePeriod}</dd>
        <dt>Expense account</dt><dd>${pkg.expenseAccount}</dd>
        <dt>Support</dt><dd>${pkg.supportSummary}</dd>
        ${pkg.sourceDocument ? `<dt>Original invoice</dt><dd>${pkg.sourceDocument.filename}</dd>` : ""}
        ${pkg.approvalRoute ? `<dt>Approval route</dt><dd>${pkg.approvalRoute.approver} · ${pkg.approvalRoute.approverRole}</dd><dt>Matrix rule applied</dt><dd>${pkg.approvalRoute.rule}</dd><dt>Matrix version</dt><dd>${pkg.approvalRoute.version}</dd><dt>Backup approver</dt><dd>${pkg.approvalRoute.backupApprover}</dd>` : ""}
        <dt>Approver</dt><dd>${pkg.approver}</dd>
        <dt>RecordLine preview</dt><dd>${pkg.recordLinePreview}</dd>
      </dl>
      <div class="button-row">
        <button class="btn primary" data-action="approve-package" data-invoice="${invoice.id}">Approve invoice package</button>
        <button class="btn secondary" data-action="request-info" data-invoice="${invoice.id}">Request info</button>
        <button class="btn secondary" data-action="reject-package" data-invoice="${invoice.id}">Reject</button>
        <button class="btn secondary" data-action="open-support" data-invoice="${invoice.id}">View support</button>
      </div>
    </article>
  `;
}

function renderApprovals() {
  const approvalItems = byQueue("approve").slice().sort((a, b) => Number(Boolean(b.submittedPackage && b.packageSubmitted)) - Number(Boolean(a.submittedPackage && a.packageSubmitted)));
  const controllerApprover = activeUserByName("Dana Patel") || findUserByRole("Controller");
  const controllerCount = approvalItems.filter((invoice) => (invoice.submittedPackage?.approvalRoute?.approverRole || evaluateApprovalRoute(invoice).approverRole) === "Controller").length;
  const content = `
    <section class="role-aware-approval-card">
      <div>
        <span class="eyebrow">Role-aware approval queue</span>
        <h2>${controllerApprover?.name || "Controller"} has ${controllerCount} invoices awaiting Controller approval</h2>
        <p>Each card shows why it routed to the approver, who backs them up, and whether AP needs to revise the package.</p>
      </div>
    </section>
    <section class="queue-grid two">
      ${approvalItems.map(approvalDecisionCard).join("")}
    </section>
  `;
  layout(content, { title: "Approvals", subtitle: "Approve, request info, reject, or return packages to AP with a clear reason.", primary: "Approve invoice package" });
}

function paymentBatchRow(invoice) {
  const pkg = invoice.submittedPackage;
  return `
    <article class="payment-review-row">
      <div>
        <span class="chip green">${invoice.status}</span>
        <h3>${pkg?.vendor || invoice.vendor}</h3>
        <p>${invoice.id} · ${invoice.property}</p>
      </div>
      <div><span>Amount</span><strong>${pkg?.amount || money(invoice.amount)}</strong></div>
      <div><span>Expense account</span><strong>${pkg?.expenseAccount || invoice.coding}</strong></div>
      <div><span>Support</span><strong>${pkg?.supportSummary || invoice.evidence}</strong></div>
    </article>
  `;
}

function cfoBatchDecisionCard(batchTotal, readyCount) {
  const latestPackage = state.paymentPackageHistory[0];
  return `
    <section class="cfo-batch-card">
      <div>
        <span class="eyebrow">CFO batch decision</span>
        <h3>${state.cfoBatchDecision}</h3>
        <p>Payment file is ready for CFO review before any bank step.</p>
      </div>
      <dl class="cfo-batch-summary">
        <dt>Batch amount</dt><dd>${money(batchTotal)}</dd>
        <dt>Invoices</dt><dd>${readyCount} approved invoice packages</dd>
        <dt>Latest package</dt><dd>${latestPackage.timestamp} · ${latestPackage.clerk}</dd>
        <dt>Release review</dt><dd>Payment release remains controlled by approval settings</dd>
      </dl>
      <div class="button-row">
        <button class="btn primary" data-action="cfo-approve-batch">Approve batch</button>
        <button class="btn secondary" data-action="cfo-request-changes">Request changes</button>
        <button class="btn secondary" data-action="cfo-hold-batch">Hold batch</button>
      </div>
    </section>
  `;
}

function cfoReadyPackageCard(batchTotal, readyCount) {
  const latestPackage = state.paymentPackageHistory[0];
  return `
    <section class="cfo-ready-package-card">
      <div>
        <span class="eyebrow">CFO-ready package</span>
        <h3>${state.cfoReadyPackageStatus}</h3>
        <p>The CFO sees one retained package with invoice support, AP exception state, and vendor support before deciding.</p>
      </div>
      <dl class="cfo-ready-package-list">
        <dt>Included invoices</dt><dd>${readyCount} approved invoice packages · ${money(batchTotal)}</dd>
        <dt>AP Clerk exception state</dt><dd>Missing ACH held outside batch</dd>
        <dt>Vendor support state</dt><dd>Vendor support retained for CFO review</dd>
        <dt>Retained support status</dt><dd>Support package retained · ${latestPackage.timestamp}</dd>
      </dl>
      <button class="btn primary" data-action="mark-ready-for-cfo">Mark ready for CFO</button>
    </section>
  `;
}

function paymentFileDetailCard(batchTotal, readyCount) {
  return `
    <section class="payment-file-detail-card">
      <div>
        <span class="eyebrow">Payment file detail</span>
        <h3>AP Clerk payment-file detail</h3>
        <p>Review the payment-file support before the CFO decision.</p>
      </div>
      <dl class="payment-file-detail-list">
        <dt>Invoice count</dt><dd>${readyCount} approved invoice packages</dd>
        <dt>Batch amount</dt><dd>${money(batchTotal)}</dd>
        <dt>Payment date</dt><dd>05/29/2026</dd>
        <dt>Funding account</dt><dd>Operating account ending 4821</dd>
        <dt>Vendor payment status</dt><dd>ACH verified for included vendors</dd>
        <dt>Payment file support summary</dt><dd>Invoices, approvals, vendor support, and payment-method support retained.</dd>
      </dl>
      <button class="btn secondary" data-action="review-payment-file-detail">Review payment-file detail</button>
    </section>
  `;
}

function paymentExceptionCard() {
  return `
    <details class="payment-exception-card compact">
      <summary>
        <span>1 issue needs review</span>
        <strong>${state.paymentExceptionStatus}</strong>
        <small>Open only if payment support needs attention.</small>
      </summary>
      <div class="payment-exception-list">
        <article><strong>Missing ACH</strong><span>Metro Elevator Services needs verified payment method.</span></article>
        <article><strong>Expired insurance</strong><span>BluePeak Roofing insurance support needs refresh.</span></article>
        <article><strong>Incomplete W-9</strong><span>BrightStone Electrical tax support needs completion.</span></article>
      </div>
      <div class="button-row">
        <button class="btn secondary" data-action="hold-payment-exception">Hold invoice</button>
        <button class="btn secondary" data-action="remove-payment-exception">Remove from batch</button>
      </div>
    </details>
  `;
}

function paymentSupportPackageCard(batchTotal, readyCount) {
  return `
    <section class="payment-support-package-card">
      <div>
        <span class="eyebrow">Payment batch support package</span>
        <h3>Decision support retained</h3>
        <p>One decision package keeps the AP Clerk exception reason, CFO decision, vendor support, and included invoice support together.</p>
      </div>
      <dl class="payment-support-package-list">
        <dt>AP Clerk exception reason</dt><dd>Missing ACH — held from batch</dd>
        <dt>CFO decision status</dt><dd>${state.cfoBatchDecision}</dd>
        <dt>Vendor support summary</dt><dd>W-9, insurance, ACH, and vendor approval support retained</dd>
        <dt>Included invoice support</dt><dd>${readyCount} approved invoice packages · ${money(batchTotal)}</dd>
        <dt>Release review</dt><dd>Support package retained for decision review; payment release and bank transmission require separate approval</dd>
      </dl>
      <div class="button-row vertical-actions">
        <button class="btn secondary" data-action="prepare-local-support-package">Prepare support package</button>
        <button class="btn secondary" data-action="export-support-package">Export support package</button>
      </div>
    </section>
  `;
}

function paymentPackageHistoryCard(compact = false) {
  return `
    <section class="payment-package-history-card ${compact ? "compact" : ""}">
      <div class="history-head">
        <div>
          <span class="eyebrow">Support package history</span>
          <h3>${compact ? "Payment support package history" : "Latest payment support packages"}</h3>
          <p>Prepared/exported package history shows decisions, support, and payment status.</p>
        </div>
        <button class="btn secondary" data-action="reopen-latest-support-package">Reopen latest support package</button>
      </div>
      <div class="package-history-list">
        ${state.paymentPackageHistory.map((pkg) => `
          <article class="package-history-row">
            <span class="chip blue">${pkg.status}</span>
            <dl>
              <dt>Package timestamp</dt><dd>${pkg.timestamp}</dd>
              <dt>AP Clerk</dt><dd>${pkg.clerk}</dd>
              <dt>CFO status</dt><dd>${pkg.cfoStatus}</dd>
              <dt>Batch amount</dt><dd>${money(pkg.batchAmount)}</dd>
            </dl>
          </article>
        `).join("")}
      </div>
    </section>
  `;
}

function cfoDecisionHistoryCard(compact = false) {
  return `
    <section class="cfo-decision-history-card ${compact ? "compact" : ""}">
      <div class="history-head">
        <div>
          <span class="eyebrow">CFO decision history</span>
          <h3>Latest CFO decision</h3>
          <p>Decision outcomes stay with the package history for review.</p>
        </div>
        ${compact ? "" : `<button class="btn secondary" data-action="record-cfo-decision">Record CFO decision</button>`}
      </div>
      <div class="package-history-list">
        ${state.cfoDecisionHistory.map((item) => `
          <article class="package-history-row">
            <span class="chip blue">${item.status}</span>
            <dl>
              <dt>CFO</dt><dd>${item.cfo}</dd>
              <dt>Decision timestamp</dt><dd>${item.timestamp}</dd>
              <dt>Decision status</dt><dd>${item.decision}</dd>
              <dt>Decision record</dt><dd>Decision history retained for review</dd>
            </dl>
          </article>
        `).join("")}
      </div>
    </section>
  `;
}

function cfoDecisionExportPreviewCard(compact = false) {
  return `
    <section class="cfo-decision-export-preview-card ${compact ? "compact" : ""}">
      <div>
        <span class="eyebrow">CFO decision package export</span>
        <h3>${state.cfoDecisionExportStatus}</h3>
        <p>Finance can review the decision package before any payment, bank, ERP, or customer action is approved.</p>
      </div>
      <dl class="cfo-decision-export-preview-list">
        <dt>Decision history included</dt><dd>Latest and prior CFO decisions retained</dd>
        <dt>Retained invoice support</dt><dd>Approved invoice packages and source support retained</dd>
        <dt>AP Clerk exception state</dt><dd>Missing ACH held outside export package</dd>
        <dt>Vendor support included</dt><dd>W-9, insurance, ACH, and vendor approval summarized</dd>
        <dt>Payment file detail</dt><dd>Payment date and funding account included for review</dd>
        <dt>Export boundary</dt><dd>Decision package only — payment release, bank file transmission, ERP writeback, and customer delivery require separate approval</dd>
      </dl>
      <button class="btn secondary" data-action="preview-cfo-export-package">Prepare CFO export package</button>
    </section>
  `;
}

function executiveReviewPathCard() {
  return `
    <section class="executive-review-path-card">
      <div>
        <span class="eyebrow">Executive review path</span>
        <h3>Ready for executive review</h3>
        <p>Use this path to review the batch, exceptions, CFO decision package, and reports.</p>
      </div>
      <ol>
        <li><strong>1. Review batch</strong><span>Confirm approved invoices and payment-file detail.</span></li>
        <li><strong>2. Clear exceptions</strong><span>Check AP holds and vendor support before CFO action.</span></li>
        <li><strong>3. Confirm CFO package</strong><span>Review decision history and export package.</span></li>
        <li><strong>4. Review reports</strong><span>Validate package history and export posture.</span></li>
      </ol>
    </section>
  `;
}

function paymentReadinessSummaryCard(batchTotal, readyCount) {
  return `
    <section class="payment-readiness-summary-card">
      <div>
        <span class="eyebrow">Payment support summary</span>
        <h3>${readyCount} approved invoices</h3>
        <p>${money(batchTotal)} prepared for payment-review file review only.</p>
      </div>
      <div>
        <span class="eyebrow">Exception status</span>
        <h3>1 vendor hold</h3>
        <p>Missing ACH stays out of the batch until cleared.</p>
      </div>
    </section>
  `;
}

function decisionPacketDetails(context = "payments") {
  const reportMode = context === "reports";
  return `
    <details class="decision-packet-details">
      <summary>
        <span>Decision packet</span>
        <strong>${reportMode ? "CFO package support" : "CFO review support"}</strong>
        <small>${reportMode ? "History, approvals, and export support are available when needed." : "Kept behind details so daily payment work stays clean."}</small>
      </summary>
      <div class="decision-packet-body">
        <article><span>Latest status</span><strong>${state.cfoBatchDecision}</strong></article>
        <article><span>Included support</span><strong>Approved invoices, vendor support, exception notes</strong></article>
        <article><span>History</span><strong>${state.paymentPackageHistory[0].timestamp} · ${state.paymentPackageHistory[0].clerk}</strong></article>
        <button class="btn secondary" data-action="preview-cfo-export-package">Prepare CFO package</button>
      </div>
    </details>
  `;
}

function paylineReferenceModelCard() {
  return `
    <section class="workflow-review-section">
      <div class="workflow-review-heading">
        <h3>Reusable PayLine reference model</h3>
        <p>Role queues now show the standard PropertyLine path: intake, human correction, approval package, payment review, and reports.</p>
      </div>
      <div class="payment-exception-list">
        <article><strong>AP Reviewer</strong><span>Confirms vendor, invoice number, amount, service period, property, and account coding before submission.</span></article>
        <article><strong>Approver</strong><span>Receives a submitted approval package and chooses approve, request info, or reject.</span></article>
        <article><strong>AP / Treasury</strong><span>Prepares payment-review support only; payment release and bank transmission stay blocked.</span></article>
      </div>
      <dl class="payment-support-package-list">
        <dt>Vendor support boundary</dt><dd>W-9, insurance, and payment-method support are visible separately from invoice approval.</dd>
        <dt>RecordLine handoff</dt><dd>Approved invoice facts can be reviewed as accounting support before any posting decision.</dd>
        <dt>Reference standard</dt><dd>Other Lines inherit the same pattern: confirm facts, submit package, decide, prepare report, block external release.</dd>
      </dl>
    </section>
  `;
}

function workflowSection(title, subtitle, body) {
  return `
    <section class="workflow-review-section">
      <div class="workflow-review-heading">
        <h3>${title}</h3>
        <p>${subtitle}</p>
      </div>
      ${body}
    </section>
  `;
}

function paymentControlBoundaryCard(readyCount) {
  return `
    <section class="payment-boundary-card">
      <div>
        <span class="eyebrow">Payment separation</span>
        <h3>Invoice approval is not payment release</h3>
        <p>Payment batch starts with approved invoice packages. AP prepares the file, CFO reviews the payment package, and bank transmission waits for separate approval.</p>
      </div>
      <div class="payment-boundary-grid">
        <article><span>Eligible invoices</span><strong>${readyCount}</strong><small>Approved packages only</small></article>
        <article><span>Release status</span><strong>Separate approval</strong><small>No cash moves from this review step</small></article>
        <article><span>Next control</span><strong>CFO review</strong><small>Approve, request changes, or hold</small></article>
      </div>
    </section>
  `;
}

function renderPayments() {
  const ready = byQueue("pay");
  const batchTotal = ready.reduce((sum, invoice) => sum + invoice.amount, 0);
  const content = `
    ${paymentControlBoundaryCard(ready.length)}
    <section class="payment-batch-card">
      <div class="payment-batch-head">
        <div>
          <span class="eyebrow">Payment review</span>
          <h2>Prepare payment-review file</h2>
          <p>Review approved invoices, confirm support, then prepare the payment-review file.</p>
        </div>
        <div class="payment-batch-total"><span>Batch total</span><strong>${money(batchTotal)}</strong><small>${ready.length} approved invoices</small></div>
      </div>
      <div class="payment-actions">
        <button class="btn secondary" data-action="review-batch-support">Review support</button>
        <button class="btn primary" data-action="prepare-payment-file">Prepare payment-review file</button>
      </div>
      <div class="payment-review-list compact">
        ${ready.map(paymentBatchRow).join("")}
      </div>
      ${paymentExceptionCard()}
      ${decisionPacketDetails("payments")}
    </section>
  `;
  layout(content, { title: "Payments", subtitle: "Approved invoices ready for payment-review file review.", primary: "Prepare payment-review file" });
}

function renderReports() {
  const reports = [
    ["Approval package export", "What was submitted, who approved it, support document, coding, and final status."],
    ["Invoice aging", "Open invoices grouped by due date, vendor, owner, and lifecycle status."],
    ["Payment batch support", "Approved invoices prepared for CFO payment review before any bank step."],
    ["Vendor exception report", "Vendors with missing W-9, insurance, payment-method, or approval support."],
    ["Approval matrix / routing report", "Active policy version, routing rule, assigned approver, and backup approver."],
  ];
  const content = `
    <section class="reports-review-hero">
      <div>
        <span class="eyebrow">Reports</span>
        <h2>Finance-ready AP exports</h2>
        <p>Choose the report you need. Decision support stays available below.</p>
      </div>
    </section>
    <section class="reports-grid">
      ${reports.map(([title, copy]) => `
        <article class="report-card">
          <h3>${title}</h3>
          <p>${copy}</p>
          <button class="btn secondary" data-action="mock-export">Prepare export</button>
        </article>
      `).join("")}
    </section>
    ${lifecycleStatusList(invoices)}
    ${decisionPacketDetails("reports")}
  `;
  layout(content, { title: "Reports", subtitle: "Finance exports without crowding daily AP work.", primary: "Prepare package" });
}

function peopleRolesCard() {
  const activeApprovers = state.peopleRoles.filter((person) => ["Controller", "CFO", "AP Manager", "Property Manager"].includes(person.role));
  const missingRoles = matrixRolesWithoutActiveUsers();
  return `
    <section class="admin-card people-roles-card">
      <div class="matrix-head">
        <div>
          <span class="eyebrow">People & Roles</span>
          <h2>Tell PayLine who can prepare, approve, and review</h2>
          <p>Company admins maintain users separately from the approval matrix. Roles control permissions; the matrix chooses the right role or named approver for each invoice.</p>
        </div>
        <span class="chip blue">${state.peopleRoles.length} users</span>
      </div>
      ${missingRoles.length ? `<div class="role-warning-card"><strong>Unassigned role warning</strong><span>${missingRoles.join(", ")} is referenced by the approval matrix but has no active user. Invoices cannot use that approval step until an admin assigns the role.</span></div>` : `<div class="role-ok-card"><strong>All invoice approval roles assigned</strong><span>Controller, CFO, and AP Manager have active users.</span></div>`}
      <div class="backup-explanation-card"><strong>Backup approver rule</strong><span>Backup approver is used if the assigned approver is inactive, unavailable, or manually delegated by an admin.</span></div>
      <div class="people-role-grid">
        ${state.peopleRoles.map((person) => `
          <article class="person-role-card">
            <div>
              <span class="chip ${person.status === "Active" ? "green" : "warn"}">${person.status}</span>
              <h3>${person.name}</h3>
              <p>${person.email}</p>
            </div>
            <dl>
              <dt>Role</dt><dd>${person.role}</dd>
              <dt>Access</dt><dd>${person.access}</dd>
              <dt>Authority</dt><dd>${person.authority}</dd>
              <dt>Backup</dt><dd>${person.backup}</dd>
            </dl>
            <div class="person-action-row">
              <button class="btn secondary" data-action="edit-payline-user" data-user="${person.name}">Edit role</button>
              <button class="btn secondary" data-action="deactivate-payline-user" data-user="${person.name}">Deactivate</button>
            </div>
          </article>
        `).join("")}
      </div>
      <div class="role-summary-strip">
        ${activeApprovers.map((person) => `<div><span>${person.role}</span><strong>${person.name}</strong><small>${person.authority}</small></div>`).join("")}
      </div>
      <button class="btn secondary" data-action="invite-payline-user">Invite user</button>
    </section>
  `;
}

function routingTestCard() {
  const testInvoice = {
    id: "TEST-ROUTE",
    vendor: "Sample Vendor",
    property: state.approvalMatrix.testInvoice.property,
    amount: state.approvalMatrix.testInvoice.amount,
    due: "05/31/2026",
    queue: "review",
    status: "Routing test",
  };
  const route = evaluateApprovalRoute(testInvoice);
  return `
    <section class="admin-card routing-test-card">
      <div class="matrix-head">
        <div>
          <span class="eyebrow">Test Routing</span>
          <h2>Test who receives an invoice before the policy is used</h2>
          <p>Admins can test amount, property, and category assumptions before relying on the active matrix.</p>
        </div>
        <span class="chip green">Review ready</span>
      </div>
      <div class="routing-test-grid">
        <article><span>Sample invoice</span><strong>${money(testInvoice.amount)}</strong><small>${testInvoice.property} · ${state.approvalMatrix.testInvoice.category}</small></article>
        <article><span>Assigned approver</span><strong>${route.approver}</strong><small>${route.approverRole} · backup ${route.backupApprover}</small></article>
        <article><span>Reason</span><strong>${route.version}</strong><small>${route.rule}</small></article>
      </div>
      <button class="btn secondary" data-action="run-routing-test">Run routing test</button>
    </section>
  `;
}

function matrixHistoryCard() {
  return `
    <section class="admin-card matrix-history-card">
      <div class="matrix-head">
        <div>
          <span class="eyebrow">Policy version history</span>
          <h2>Approval changes are retained</h2>
          <p>Admins can see the active matrix version and prior retained changes without crowding daily approval work.</p>
        </div>
        <span class="chip blue">${state.approvalMatrix.history.length} versions</span>
      </div>
      <div class="matrix-history-list">
        ${state.approvalMatrix.history.map((item) => `
          <article>
            <span class="chip ${item.status === "Active" ? "green" : "blue"}">${item.status}</span>
            <strong>${item.version}</strong>
            <small>${item.changedAt} · ${item.changedBy}</small>
            <p>${item.note}</p>
          </article>
        `).join("")}
      </div>
    </section>
  `;
}

function approvalMatrixCard() {
  const matrix = state.approvalMatrix;
  return `
    <section class="admin-card approval-matrix-card">
      <div class="matrix-head">
        <div>
          <span class="eyebrow">Approval Matrix</span>
          <h2>Route invoices by company policy</h2>
          <p>Upload an existing delegation-of-authority file or enter thresholds manually. PayLine applies the active policy when AP submits an invoice for approval.</p>
        </div>
        <span class="chip green">${matrix.status}</span>
      </div>
      <dl class="matrix-summary-list">
        <dt>Matrix version</dt><dd>${matrix.version}</dd>
        <dt>Source</dt><dd>${matrix.uploadedFile || matrix.source}</dd>
        <dt>Policy use</dt><dd>Future submissions route by policy and retain the applied rule in the approval package.</dd>
      </dl>
      <div class="matrix-action-grid">
        <article>
          <strong>Upload matrix</strong>
          <span>PDF, Excel, Word, or CSV policy files can be reviewed before use.</span>
          <button class="btn secondary" data-action="trigger-approval-matrix-upload">Upload matrix</button>
        </article>
        <article>
          <strong>Enter rules manually</strong>
          <span>Keep amount thresholds simple for this first PayLine version.</span>
          <button class="btn secondary" data-action="activate-approval-matrix">Activate matrix</button>
        </article>
      </div>
      ${matrix.extractedCount ? `<div class="matrix-extract-note">Uploaded ${matrix.uploadedFile}. Extracted ${matrix.extractedCount} approval rules for review.</div>` : ""}
      <div class="matrix-rule-list">
        ${matrix.rules.map((rule) => {
          const user = findUserByRole(rule.approverRole || rule.approver);
          return `
            <article>
              <span>${rule.range}</span>
              <strong>${user ? `${user.name} · ${user.role}` : rule.approver}</strong>
              <small>${rule.reason}</small>
            </article>
          `;
        }).join("")}
      </div>
    </section>
  `;
}

function renderAdmin() {
  const settings = [
    ["Accounting mappings", "Default expense accounts and property coding."],
    ["Vendor payment controls", "Tax, insurance, and payment-method requirements."],
    ["Identity setup", "SSO and ERP user sync can connect after the core controls are approved."],
  ];
  const content = `
    ${peopleRolesCard()}
    ${approvalMatrixCard()}
    ${matrixHistoryCard()}
    ${routingTestCard()}
    <section class="admin-card settings-card">
      <h2>PayLine settings</h2>
      <p>Manage the controls that support invoice review, approvals, and payment preparation.</p>
      <div class="settings-grid">
        ${settings.map(([title, copy]) => `<article><strong>${title}</strong><span>${copy}</span></article>`).join("")}
      </div>
    </section>
  `;
  layout(content, { title: "Settings", subtitle: "Approval, accounting, vendor, and access controls.", primary: "Open settings" });
}

function evidenceDrawer(invoice) {
  const sourceDocument = invoice.sourceDocument || invoice.submittedPackage?.sourceDocument;
  return `
    <aside class="evidence-drawer">
      <div class="drawer-head">
        <span>Support detail</span>
        <button data-action="toggle-drawer">×</button>
      </div>
      <h2>${invoice.vendor}</h2>
      <p>${invoice.id} · ${invoice.property}</p>
      <div class="evidence-score">
        <span>Support package</span>
        <strong>${invoice.queue === "review" ? "Needs review" : "Ready"}</strong>
      </div>
      <dl>
        <dt>Issue</dt><dd>${invoice.issue}</dd>
        <dt>Coding</dt><dd>${invoice.coding}</dd>
        <dt>Support</dt><dd>${invoice.evidence}</dd>
        <dt>Source document</dt><dd>${sourceDocument ? sourceDocument.filename : "No original invoice uploaded yet"}</dd>
        ${invoice.submittedPackage?.approvalRoute ? `<dt>Approval route</dt><dd>${approvalRouteSummary(invoice.submittedPackage.approvalRoute)}</dd>` : ""}
        <dt>Owner</dt><dd>${invoice.owner}</dd>
      </dl>
      <button class="btn secondary full" data-action="open-source-document">Open source document</button>
      <button class="btn primary full" data-action="primary-action">${invoice.next}</button>
    </aside>
  `;
}

function nowDisplay() {
  return new Date().toLocaleString("en-US", { month: "2-digit", day: "2-digit", year: "numeric", hour: "numeric", minute: "2-digit" });
}

function handleApprovalMatrixUpload(file) {
  state.approvalMatrix = {
    ...state.approvalMatrix,
    source: "Uploaded approval matrix",
    uploadedFile: file.name,
    extractedCount: state.approvalMatrix.rules.length,
    status: "Pending review",
  };
  setState({ toast: `Uploaded ${file.name}. Extracted ${state.approvalMatrix.rules.length} approval rules for review.` });
}

function createUploadedInvoice(file) {
  const template = invoices.find((invoice) => invoice.extracted && invoice.submittedPackage) || invoices[0];
  const sourceDocument = {
    documentId: `local-${Date.now()}`,
    filename: file.name,
    contentType: file.type || "application/pdf",
    size: file.size,
    objectUrl: URL.createObjectURL(file),
    uploadedAt: nowDisplay(),
  };
  const uploaded = {
    ...template,
    id: `UP-${uploadedInvoiceCounter++}`,
    status: "Draft / uploaded",
    queue: "review",
    lifecycle: "draft",
    owner: "AP Reviewer",
    issue: "Original invoice available",
    next: "Confirm and send for approval",
    sourceDocument,
    packageSubmitted: false,
    approvalDecision: undefined,
    approvalDecisionAt: undefined,
    submittedPackage: {
      ...template.submittedPackage,
      sourceDocument,
      submittedAt: "Pending reviewer submission",
    },
  };
  invoices.unshift(uploaded);
  setState({ view: "invoices", selectedInvoiceId: uploaded.id, drawerOpen: false, toast: `Uploaded ${file.name}. Original invoice available for approver support.` });
}

function confirmExtraction() {
  const invoice = selectedInvoice();
  if (!invoice.submittedPackage) return setState({ toast: "Select an extracted invoice before sending for approval." });
  const approvalRoute = evaluateApprovalRoute(invoice);
  invoice.submittedPackage.approvalRoute = approvalRoute;
  invoice.submittedPackage.approver = `${approvalRoute.approver} (${approvalRoute.approverRole})`;
  invoice.queue = "approve";
  invoice.lifecycle = invoice.amount >= 100000 ? "awaiting-cfo" : "awaiting-controller";
  invoice.status = lifecycleMeta(invoice).label;
  invoice.owner = approvalRoute.approver;
  invoice.issue = "Submitted package ready for approval";
  invoice.next = "Approve invoice package";
  invoice.coding = invoice.submittedPackage.expenseAccount;
  invoice.evidence = invoice.submittedPackage.supportSummary;
  invoice.packageSubmitted = true;
  if (invoice.sourceDocument) invoice.submittedPackage.sourceDocument = invoice.sourceDocument;
  invoice.approvalDecision = "awaiting approver";
  invoice.approvalDecisionAt = "Pending";
  return setState({ toast: "Reviewer-confirmed package sent for approval." });
}

function decidePackage(invoiceId, decision) {
  const invoice = invoices.find((item) => item.id === invoiceId) || selectedInvoice();
  state.selectedInvoiceId = invoice.id;
  if (decision === "approve") {
    invoice.approvalDecision = "approved";
    invoice.approvalDecisionAt = "05/27/2026 10:15 AM";
    invoice.status = "Ready for payment review";
    invoice.lifecycle = "ready-payment";
    invoice.queue = "pay";
    invoice.owner = "AP Clerk";
    invoice.issue = "Approved package ready for payment batch review";
    invoice.next = "Add to payment batch review";
    return setState({ toast: "Ready for payment review. Payment release stays in payment batch review." });
  }
  if (decision === "request-info") {
    invoice.approvalDecision = "information requested";
    invoice.approvalDecisionAt = "05/27/2026 10:12 AM";
    invoice.status = "Returned to AP";
    invoice.lifecycle = "returned";
    invoice.queue = "review";
    invoice.owner = "AP Specialist";
    invoice.issue = "Approver requested AP Reviewer follow-up";
    invoice.next = "Resubmit package";
    invoice.returnedBy = invoice.submittedPackage?.approvalRoute?.approver || "Approver";
    invoice.returnReason = "Please confirm service period support and vendor backup before approval.";
    return setState({ view: "invoices", selectedInvoiceId: invoice.id, toast: "Information requested from AP Reviewer. Invoice returned to AP review queue." });
  }
  invoice.approvalDecision = "rejected";
  invoice.approvalDecisionAt = "05/27/2026 10:14 AM";
  invoice.status = "Rejected";
  invoice.lifecycle = "rejected";
  invoice.issue = "Approver rejected the submitted package";
  invoice.next = "Retain support";
  return setState({ toast: "Invoice package rejected and retained with support." });
}

function render() {
  if (state.view === "intake") return renderIntake();
  if (state.view === "invoices") return renderInvoices("all");
  if (state.view === "approvals") return renderApprovals();
  if (state.view === "payments") return renderPayments();
  if (state.view === "reports") return renderReports();
  if (state.view === "admin") return renderAdmin();
  return renderHome();
}

app.addEventListener("click", (event) => {
  const checkbox = event.target.closest("[data-select-invoice]");
  if (checkbox) {
    event.stopPropagation();
    const selectedIds = new Set(state.selectedIds);
    selectedIds[checkbox.dataset.selectInvoice] = checkbox.checked;
    checkbox.checked ? selectedIds.add(checkbox.dataset.selectInvoice) : selectedIds.delete(checkbox.dataset.selectInvoice);
    setState({ selectedIds });
    return;
  }

  const actionTarget = event.target.closest("[data-action]");
  if (actionTarget) {
    const action = actionTarget.dataset.action;
    if (action === "toggle-drawer") return setState({ drawerOpen: !state.drawerOpen });
    if (action === "toggle-sidebar") return setState({ sidebarCollapsed: !state.sidebarCollapsed });
    if (action === "trigger-invoice-upload") {
      document.querySelector("#invoice-upload-input")?.click();
      return;
    }
    if (action === "trigger-approval-matrix-upload") {
      document.querySelector("#approval-matrix-upload-input")?.click();
      return;
    }
    if (action === "activate-approval-matrix") {
      state.approvalMatrix = { ...state.approvalMatrix, status: "Active policy" };
      return setState({ toast: "Approval matrix activated. Future submissions route by policy." });
    }
    if (action === "invite-payline-user") return setState({ toast: "Invite user opened. Admin adds name, email, role, entity access, approval authority, and backup approver." });
    if (action === "edit-payline-user") return setState({ toast: `Edit user opened for ${actionTarget.dataset.user}: role, access, authority, and backup approver can be updated.` });
    if (action === "deactivate-payline-user") {
      state.peopleRoles = state.peopleRoles.map((person) => person.name === actionTarget.dataset.user ? { ...person, status: "Inactive" } : person);
      return setState({ toast: `${actionTarget.dataset.user} deactivated. Routing warnings update before future submissions.` });
    }
    if (action === "resubmit-returned-invoice") {
      const invoice = invoices.find((item) => item.id === actionTarget.dataset.invoice) || selectedInvoice();
      state.selectedInvoiceId = invoice.id;
      invoice.returnReason = "";
      invoice.returnedBy = "";
      return confirmExtraction();
    }
    if (action === "run-routing-test") {
      const route = evaluateApprovalRoute({ amount: state.approvalMatrix.testInvoice.amount, property: state.approvalMatrix.testInvoice.property });
      return setState({ toast: `Routing test: ${money(state.approvalMatrix.testInvoice.amount)} routes to ${route.approver} (${route.approverRole}) because ${route.rule}` });
    }
    if (action === "open-first-invoice" || action === "primary" || action === "primary-action") return setState({ view: "invoices", selectedInvoiceId: selectedInvoice().id, drawerOpen: true, toast: "Opened the first invoice for review." });
    if (action === "approve-current-package") return decidePackage(byQueue("approve")[0]?.id || state.selectedInvoiceId, "approve");
    if (action === "bulk-approve") return setState({ toast: `${state.selectedIds.size || 0} invoices queued for approval decision.` });
    if (action === "bulk-payment") return setState({ toast: `${state.selectedIds.size || 0} invoices marked for payment review.` });
    if (action === "approve-package") return decidePackage(actionTarget.dataset.invoice || state.selectedInvoiceId, "approve");
    if (action === "request-info") return decidePackage(actionTarget.dataset.invoice || state.selectedInvoiceId, "request-info");
    if (action === "reject-package") return decidePackage(actionTarget.dataset.invoice || state.selectedInvoiceId, "reject");
    if (action === "open-support") return setState({ selectedInvoiceId: actionTarget.dataset.invoice || state.selectedInvoiceId, drawerOpen: true });
    if (action === "open-vendor-profile") return setState({ toast: "Vendor status opened. Approval workflow stays separate from invoice approval." });
    if (action === "review-batch-support") return setState({ toast: "Batch support opened for AP Clerk review." });
    if (action === "reopen-latest-support-package") return setState({ toast: "Latest package reopened. Support only — no payment released." });
    if (action === "mark-ready-for-cfo") return setState({ cfoReadyPackageStatus: "Package marked ready for CFO review", cfoBatchDecision: "Package ready for CFO decision", toast: "Package marked ready for CFO review. Payment release remains controlled by approval settings." });
    if (action === "record-cfo-decision") return setState({ cfoBatchDecision: "Batch approved for payment processing", toast: "CFO decision recorded in package history." });
    if (action === "prepare-local-support-package") return setState({ toast: "Payment-batch support package prepared for review." });
    if (action === "export-support-package") return setState({ toast: "Support package exported with decisions and vendor support." });
    if (action === "preview-cfo-export-package") return setState({ cfoDecisionExportStatus: "CFO decision export package prepared", toast: "CFO decision export package prepared with retained support and approval history." });
    if (action === "review-payment-file-detail") return setState({ toast: "Payment-file detail opened for AP Clerk review." });
    if (action === "hold-payment-exception") return setState({ paymentExceptionStatus: "Invoice held from payment batch", toast: "Invoice held from payment batch for AP Clerk exception review." });
    if (action === "remove-payment-exception") return setState({ paymentExceptionStatus: "Invoice removed from payment batch", toast: "Invoice removed from payment batch. Vendor workflow remains separate from invoice approval." });
    if (action === "prepare-payment-file") {
      invoices.filter((invoice) => invoice.queue === "pay").forEach((invoice) => {
        invoice.lifecycle = "in-payment-batch";
        invoice.status = "In payment batch";
        invoice.owner = "CFO";
        invoice.next = "CFO payment package review";
      });
      return setState({ toast: "Payment batch prepared for CFO review." });
    }
    if (action === "open-settings-controls") return setState({ toast: "Settings opened for role and approval review." });
    if (action === "cfo-approve-batch") return setState({ cfoBatchDecision: "Batch approved for payment processing", toast: "CFO approved the batch for payment processing." });
    if (action === "cfo-request-changes") return setState({ cfoBatchDecision: "Changes requested by CFO", toast: "CFO requested changes. Batch returned to AP Clerk; release remains in approval review." });
    if (action === "cfo-hold-batch") return setState({ cfoBatchDecision: "Batch held by CFO", toast: "CFO placed the batch on hold." });
    if (action === "build-batch") return setState({ toast: "Payment review batch prepared." });
    if (action === "mock-upload") return setState({ toast: "Upload flow opened — extracted fields stay hidden until review is needed." });
    if (action === "confirm-extraction") return confirmExtraction();
    if (action === "mock-export") return setState({ toast: "Decision package prepared for CFO review." });
    if (action === "open-source-document" || action === "mock-evidence") {
      const invoice = selectedInvoice();
      const sourceDocument = invoice.sourceDocument || invoice.submittedPackage?.sourceDocument;
      if (!sourceDocument?.objectUrl && !sourceDocument?.downloadUrl) return setState({ toast: "No original invoice has been uploaded for this package yet." });
      window.open(sourceDocument.downloadUrl || sourceDocument.objectUrl, "_blank", "noopener");
      return setState({ toast: `Opened original invoice: ${sourceDocument.filename}` });
    }
    return setState({ toast: `${selectedInvoice().next} started.` });
  }

  const invoiceTarget = event.target.closest("[data-invoice]");
  if (invoiceTarget) {
    setState({ selectedInvoiceId: invoiceTarget.dataset.invoice, drawerOpen: false });
    return;
  }

  const viewTarget = event.target.closest("[data-view]");
  if (viewTarget) {
    setState({ view: viewTarget.dataset.view, toast: "" });
    return;
  }

  const filterTarget = event.target.closest("[data-filter]");
  if (filterTarget) {
    renderInvoices(filterTarget.dataset.filter);
    return;
  }

});

app.addEventListener("change", (event) => {
  const matrixInput = event.target.closest("#approval-matrix-upload-input");
  if (matrixInput) {
    const matrixFile = matrixInput.files?.[0];
    if (matrixFile) handleApprovalMatrixUpload(matrixFile);
    return;
  }
  const input = event.target.closest("#invoice-upload-input");
  if (!input) return;
  const file = input.files?.[0];
  if (!file) return;
  createUploadedInvoice(file);
});

render();
