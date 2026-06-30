const capitalItems = [
  {
    id: "CAP-501",
    name: "Q2 preferred return waterfall",
    fund: "Fund III",
    entity: "PL Fund III, LP",
    amount: 1820000,
    due: "07/15/2026",
    status: "Needs review",
    queue: "waterfall",
    owner: "Fund Controller",
    next: "Review catch-up provision before certification",
    support: "LPA section 5.2, investor class schedule, capital account rollforward, waterfall model",
  },
  {
    id: "CAP-514",
    name: "Development Fund II capital call",
    fund: "Development Fund II",
    entity: "PL Development II, LP",
    amount: 6500000,
    due: "07/20/2026",
    status: "Awaiting approval",
    queue: "approval",
    owner: "Managing Partner",
    next: "Approve capital call before investor notice release",
    support: "Use-of-funds schedule, commitment ledger, approval matrix, investor notices",
  },
  {
    id: "CAP-522",
    name: "Core Plus investor package",
    fund: "Core Plus Fund",
    entity: "PL Core Plus, LP",
    amount: 0,
    due: "07/25/2026",
    status: "Report ready",
    queue: "reports",
    owner: "Investor Relations",
    next: "Prepare investor statements and quarterly package",
    support: "Investor statement package, ownership ledger, distribution schedule, reporting checklist",
  },
  {
    id: "CAP-536",
    name: "Class B ownership transfer",
    fund: "Fund III",
    entity: "PL Fund III, LP",
    amount: 740000,
    due: "07/28/2026",
    status: "Agreement review",
    queue: "agreements",
    owner: "Legal Ops",
    next: "Confirm transfer restriction and consent workflow",
    support: "Transfer agreement, subscription docs, side letter, consent tracker",
  },
];

const agreementDocs = [
  { id: "AGR-301", name: "Fund III LPA", fund: "Fund III", fields: "Pref, catch-up, promote, transfers", status: "Needs review" },
  { id: "AGR-318", name: "Development Fund II side letter", fund: "Development Fund II", fields: "Notice timing, co-invest rights", status: "Ready to submit" },
  { id: "AGR-329", name: "Class B transfer package", fund: "Fund III", fields: "Consent, ownership class, restrictions", status: "Needs correction" },
];

const extractedTermsByDoc = {
  "AGR-301": [
    ["Fund vehicle", "PL Fund III, LP", "Confirmed"],
    ["Preferred return", "8.0% cumulative", "Confirmed"],
    ["Catch-up provision", "Applies after pref", "Needs review"],
    ["Promote split", "80 / 20 after hurdle", "Review"],
    ["Transfer restriction", "Consent required", "Needs correction"],
  ],
  "AGR-318": [
    ["Fund vehicle", "PL Development II, LP", "Confirmed"],
    ["Capital call notice", "10 business days", "Confirmed"],
    ["Use of funds", "Development draw and reserves", "Review"],
    ["Co-invest right", "Class C priority allocation", "Needs review"],
    ["Approval threshold", "Managing Partner", "Confirmed"],
  ],
  "AGR-329": [
    ["Transferor", "Sponsor Class B Member", "Confirmed"],
    ["Transferee", "Northstar Co-Invest", "Confirmed"],
    ["Ownership class", "Class B", "Confirmed"],
    ["Consent requirement", "GP written approval", "Needs correction"],
    ["Effective date", "07/28/2026", "Review"],
  ],
};

const ownershipRows = [
  ["Class A Institutional", "52.4%", "$128.0M", "8.0% pref", "Current"],
  ["Class B Sponsor", "18.6%", "$18.5M", "Promote eligible", "Needs review"],
  ["Class C Co-invest", "21.2%", "$41.0M", "Pro rata", "Current"],
  ["GP Interest", "7.8%", "$4.5M", "Catch-up", "Current"],
];
const waterfallRows = [
  ["1", "Return of capital", "$4,200,000", "$0", "$4,200,000", "Complete"],
  ["2", "Preferred return", "$1,820,000", "$0", "$1,820,000", "Needs review"],
  ["3", "GP catch-up", "$0", "$420,000", "$420,000", "Calculated"],
  ["4", "Residual split", "$3,860,000", "$965,000", "$4,825,000", "Calculated"],
];
const approvalRows = [
  ["CAP-514", "Capital call certification", "$6,500,000", "Managing Partner", "Awaiting approval"],
  ["CAP-501", "Waterfall exception", "$1,820,000", "Fund Controller", "Needs review"],
  ["CAP-536", "Ownership transfer consent", "$740,000", "Legal Ops", "Agreement review"],
];
const investorPackageSteps = [
  ["Ownership Review", "Current ownership, transfers, classes, commitments, and side-letter flags."],
  ["Capital Activity Readiness", "Contributions, capital calls, distributions, and redemptions stay staged for review."],
  ["Investor Reporting Package", "Statements, approvals, notices, and support stay in review until investor delivery is separately approved."],
];

const reportCards = [
  ["Investor statement package", "Statements, ownership percentages, capital accounts, and distribution detail."],
  ["Waterfall support", "Hurdles, pref, catch-up, promote, residual split, and model tie-out."],
  ["Capital call notice", "Commitment ledger, allocation, use of funds, and certification support."],
  ["Ownership ledger export", "Current ownership, transfers, classes, commitments, and side-letter flags."],
  ["Audit support package", "Agreement support, approvals, capital activity, rollforwards, and reporting package."],
];
const settings = ["Investor classes", "Approval rules", "Waterfall formulas", "GL mappings", "Report templates", "Permissions"];
const app = document.querySelector("#app");
let state = { view: "dashboard", drawerOpen: false, sidebarCollapsed: false, selectedId: capitalItems[0].id, selectedDoc: agreementDocs[0].id, toast: "" };
const nav = [["dashboard", "Capital Dashboard", "home"], ["upload", "Upload Agreements", "upload"], ["ownership", "Ownership Ledger", "capital"], ["waterfalls", "Waterfalls", "schedule"], ["approvals", "Approvals", "check"], ["reports", "Investor Reports", "report"], ["settings", "Settings", "settings"]];
const ICONS = {
  home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.8V21h5v-6h4v6h5V9.8"/></svg>',
  upload: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M5 20h14"/></svg>',
  capital: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 20h18"/><path d="M6 16V9"/><path d="M12 16V5"/><path d="M18 16v-3"/><path d="m4 11 8-6 8 8"/></svg>',
  schedule: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v15H4z"/><path d="M8 3v4"/><path d="M16 3v4"/><path d="M4 10h16"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/><path d="M4 4h16v16H4z"/></svg>',
  report: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l3 3v15H6z"/><path d="M14 3v4h4"/><path d="M9 13h6"/><path d="M9 17h6"/></svg>',
  settings: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15.5A3.5 3.5 0 1 0 12 8a3.5 3.5 0 0 0 0 7.5Z"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.04.04-2 3.46-.05-.02a1.7 1.7 0 0 0-1.94.34 1.7 1.7 0 0 0-.5 1.85V22H8.7v-.06a1.7 1.7 0 0 0-.5-1.85 1.7 1.7 0 0 0-1.94-.34l-.05.02-2-3.46.04-.04A1.7 1.7 0 0 0 4.6 15 1.7 1.7 0 0 0 3 13.85h-.06v-4h.06A1.7 1.7 0 0 0 4.6 8a1.7 1.7 0 0 0-.34-1.88l-.04-.04 2-3.46.05.02A1.7 1.7 0 0 0 8.2 2.3 1.7 1.7 0 0 0 8.7.45V.4h6.6v.06a1.7 1.7 0 0 0 .5 1.85 1.7 1.7 0 0 0 1.94.34l.05-.02 2 3.46-.04.04A1.7 1.7 0 0 0 19.4 8 1.7 1.7 0 0 0 21 9.15h.06v4H21A1.7 1.7 0 0 0 19.4 15Z"/></svg>',
};
const money = (value) => Number(value || 0).toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const selected = () => capitalItems.find((d) => d.id === state.selectedId) || capitalItems[0];
function selectedDoc() { return agreementDocs.find((d) => d.id === state.selectedDoc) || agreementDocs[0]; }
function selectedTerms() { return extractedTermsByDoc[selectedDoc().id] || extractedTermsByDoc[agreementDocs[0].id]; }
function setState(patch) { state = { ...state, ...patch }; render(); }
function chip(status) { const tone = /Needs|review|Agreement|correction/i.test(status) ? "warn" : /ready|Current|Complete|Calculated|Confirmed/i.test(status) ? "green" : /approval|Awaiting|Submit/i.test(status) ? "purple" : "blue"; return `<span class="chip ${tone}">${status}</span>`; }

function controlReadinessPanel() {
  const item = selected();
  const nextAction = item.next || item.issue || item.nextAction || "Open next action";
  return `<section class="control-readiness-strip" aria-label="Capital review status"><div><span>Approval confirmation</span><strong>Controller/approver signoff required</strong><small>Reviewer, approver, MM/DD/YYYY date, and source support stay with the approval package.</small></div><div><span>Review package status</span><strong>Investor delivery stays separately approved</strong><small>Package includes period, preparer, reviewer, approval status, source support, and retained investor documents.</small></div><div><span>Accounting review status</span><strong>Bank movement stays separately approved</strong><small>${nextAction}</small></div></section>`;
}

function layout(html, opts = {}) {
  app.innerHTML = `<div class="pl-shell ${state.drawerOpen ? "drawer-open" : "drawer-closed"} ${state.sidebarCollapsed ? "sidebar-collapsed" : ""}"><aside class="pl-sidebar"><div class="pl-brand"><img class="pl-logo" src="./assets/brand/property-line-symbol.png" alt="PropertyLine"/><div class="brand-text"><strong>CapitalLine</strong><span>Equity operations</span></div></div><nav class="pl-nav">${nav.map(([key, label, icon]) => `<button class="${state.view === key ? "active" : ""}" data-view="${key}"><span class="nav-icon">${ICONS[icon]}</span><span class="nav-label">${label}</span></button>`).join("")}<button class="sidebar-toggle" data-action="toggle-sidebar"><span class="nav-icon toggle-icon">${state.sidebarCollapsed ? "›" : "‹"}</span><span class="nav-label">${state.sidebarCollapsed ? "Expand" : "Collapse"}</span></button></nav><div class="pl-sidebar-card"><span>Today</span><strong>${capitalItems.filter((d) => /Needs|Awaiting|Agreement/.test(d.status)).length} decisions</strong><small>Agreements, ownership, waterfalls, approvals, and investor reports.</small></div></aside><main class="pl-main"><header class="pl-topbar"><div><p class="eyebrow">Equity operations workspace</p><h1>${opts.title}</h1><p>${opts.subtitle}</p></div><div class="pl-top-actions"><button class="btn ghost" data-action="toggle-drawer">Details</button><button class="btn primary" data-action="primary">${opts.primary || "Continue"}</button></div></header>${state.toast ? `<div class="toast">${state.toast}</div>` : ""}${controlReadinessPanel()}${html}</main>${state.drawerOpen ? drawer(selected()) : ""}</div>`;
}
function drawer(item) { return `<aside class="pl-evidence-drawer"><div class="pl-drawer-head"><span>Support detail</span><button data-action="toggle-drawer">×</button></div><h2>${item.name}</h2><p class="pl-muted">${item.id} · ${item.fund} · ${item.entity}</p><dl><dt>Decision</dt><dd>${item.next}</dd><dt>Support</dt><dd>${item.support}</dd><dt>Owner</dt><dd>${item.owner}</dd><dt>Amount</dt><dd>${item.amount ? money(item.amount) : "—"}</dd></dl><button class="btn primary full" data-action="primary">Return to capital task</button></aside>`; }
function dashboard() { const item = selected(); layout(`<section class="capital-hero"><div><span class="eyebrow">Equity Agreements</span><h2>${item.name}</h2><p>${item.next}</p><div class="risk-pills"><span>${item.fund}</span><span>${item.owner}</span><span>${item.status}</span></div></div><div class="hero-score"><span>Total commitments</span><strong>$192.0M</strong><small>4 ownership classes</small></div></section><section class="metric-grid"><div><span>Capital calls</span><strong>$6.5M</strong><small>awaiting approval</small></div><div><span>Waterfall Review</span><strong>$1.82M</strong><small>preferred return item</small></div><div><span>Transfers</span><strong>1</strong><small>consent needed</small></div><div><span>Reports</span><strong>3</strong><small>ready or in review</small></div></section><section class="workflow-cards"><article><h3>Agreement Upload</h3><p>LPAs, side letters, subscription docs, and transfers are extracted into fund facts.</p></article><article><h3>Calculate waterfalls</h3><p>Preferred return, catch-up, promote, and distributions stay explainable.</p></article><article><h3>Investor / Audit Support Package</h3><p>Approvals, notices, statements, and exports stay in review until external delivery is separately approved.</p></article></section><section class="table-card"><div class="summary-bar"><div><span class="pl-muted">RecordLine context only</span><strong>Equity reporting input</strong></div><div><span class="pl-muted">Investor class</span><strong>Class A limited partners</strong></div><button class="btn primary" data-view="waterfalls">Review waterfall support</button></div>${simpleTable([["Commitment/funded", "$122.4M committed / $91.2M funded", "Current"], ["Waterfall approval", "Preferred return review", "Needs review"], ["Report context", "Investor statement support", "Review-only package"]], ["Input", "Package support", "Status"], "commitment-table")}</section>`, { title: "Capital Dashboard", subtitle: "A controlled workspace for equity ownership, capital calls, waterfalls, approvals, and investor reporting.", primary: "Open next action" }); }
function upload() { const doc = selectedDoc(); layout(`<section class="upload-card"><div class="upload-zone"><div><span>⇧</span><h2>Agreement Upload</h2><p>Add LP agreements, side letters, subscription documents, amendments, transfers, and capital call support. CapitalLine extracts fund, class, commitment, economics, preferred return, waterfall clauses, transfer restrictions, consent items, and reporting obligations for human review before ownership and waterfalls update.</p><button class="btn primary" data-action="review-terms">Review extracted terms</button></div></div><aside class="checklist-card"><h3>After upload</h3><ul><li>Confirm fund, class, commitment, economics, and restrictions</li><li>Correct terms that need fund-controller review</li><li>Submit clean agreement terms for approval</li><li>Retain approved source support in the fund file</li></ul></aside></section><section class="review-workflow" aria-label="Agreement review workflow"><article class="review-step"><span>1</span><div><strong>Extract / Confirm Ownership Terms</strong><small>Confirm fund, class, commitment, economics, preferred return, waterfall clauses, transfer restrictions, consent items, and reporting obligations.</small></div></article><article class="review-step"><span>2</span><div><strong>Human correction before approval</strong><small>Resolve side-letter, consent, and restriction exceptions before ledger impact.</small></div></article><article class="review-step"><span>3</span><div><strong>Submit review-only package</strong><small>Send clean terms to the ownership, waterfall, and investor-report approval queue.</small></div></article></section><section class="table-card"><div class="summary-bar"><div><span>Agreement documents</span><strong>${doc.name}</strong></div>${chip(doc.status)}</div><div class="doc-table header"><span>Document</span><span>Fund</span><span>Extracted fields</span><span>Status</span></div>${agreementDocs.map((d) => `<button class="doc-row ${state.selectedDoc === d.id ? "active" : ""}" data-doc="${d.id}"><span><strong>${d.name}</strong><small>${d.id}</small></span><span>${d.fund}</span><span>${d.fields}</span><span>${chip(d.status)}</span></button>`).join("")}</section><section class="review-panel standalone"><div class="panel-head"><div><h2>Extracted agreement terms</h2><p>Controller review package for ${doc.name}.</p></div>${chip(doc.status)}</div><div class="detail-grid">${selectedTerms().map(([label, value, status]) => `<span>${label}</span><strong>${value}</strong><button class="term-action" data-action="correct-term">${status === "Confirmed" ? "Confirmed" : "Correct"}</button>`).join("")}</div><div class="review-actions"><button class="btn secondary" data-action="correct-term">Correct selected term</button><button class="btn primary" data-action="submit-record">Submit agreement terms</button></div></section>`, { title: "Upload Agreements", subtitle: "Upload, extract, review, correct, and submit agreement terms before ownership and waterfall updates.", primary: "Submit agreement terms" }); }
function ownership() { layout(`<section class="table-card"><div class="summary-bar"><div><span class="pl-muted">Ownership Review</span><strong>$192.0M commitments</strong></div><div><span class="pl-muted">Ownership classes</span><strong>4</strong></div>${chip("Transfer review")}</div>${simpleTable(ownershipRows, ["Class", "Ownership", "Commitment", "Economics", "Status"], "ownership-table")}</section><section class="reports-grid">${investorPackageSteps.map(([title, body]) => `<article class="report-card"><h3>${title}</h3><p>${body}</p><button class="btn secondary" data-action="primary">Review step</button></article>`).join("")}</section><section class="table-card"><div class="summary-bar"><div><span class="pl-muted">Commitment controls</span><strong>$192.0M committed</strong></div>${chip("Approval required")}</div>${simpleTable([["Class A", "$118.0M", "$92.4M funded", "Statement ready"], ["Class B", "$46.0M", "$39.1M funded", "Transfer review"], ["Sponsor promote", "$28.0M", "Waterfall dependent", "Approval queue"]], ["Investor class", "Commitment", "Funded status", "Next step"], "commitment-table")}</section>`, { title: "Ownership Ledger", subtitle: "Ownership Review and Capital Activity Readiness across commitments, transfers, contributions, distributions, and class-level exceptions.", primary: "Review transfer" }); }
function waterfalls() { layout(`<section class="focus-strip"><div><span>Waterfall task</span><strong>Review Q2 preferred return and catch-up.</strong><p>Readable schedule for pref, catch-up, promote, residual split, and investor distributions.</p></div>${chip("Human review required")}</section><section class="table-card">${simpleTable(waterfallRows, ["Step", "Tier", "LP allocation", "GP allocation", "Total", "Status"], "waterfall-table")}</section><section class="calculation-cards"><article><span>Preferred return</span><strong>$1.82M</strong><small>8.0% cumulative pref</small></article><article><span>GP catch-up</span><strong>$420K</strong><small>triggered after pref</small></article><article><span>Investor distribution</span><strong>$9.88M</strong><small>before sponsor promote holdback</small></article></section>`, { title: "Waterfalls", subtitle: "Preferred return, catch-up, promote, and distribution calculations in a reviewable schedule.", primary: "Review waterfall support" }); }
function approvals() { layout(`<section class="table-card"><div class="summary-bar"><div><span class="pl-muted">Approval queue</span><strong>${approvalRows.length}</strong></div><div><span class="pl-muted">Ready for notice</span><strong>1</strong></div>${chip("Approval required")}</div>${simpleTable(approvalRows, ["ID", "Package", "Amount", "Approver", "Status"], "approval-table")}</section>`, { title: "Approvals", subtitle: "Capital calls, waterfall exceptions, transfers, and investor notices in one approval queue.", primary: "Stage approval package" }); }
function reports() { layout(`<section class="reports-grid">${reportCards.map(([title, body]) => `<button class="report-card" data-action="primary"><h3>${title}</h3><p>${body}</p>${chip("Review package")}</button>`).join("")}</section><section class="workpaper-card"><div class="workpaper-header"><img class="workpaper-logo" src="./assets/brand/property-line-symbol.png" alt="PropertyLine logo"/><div><span>PropertyLine</span><strong>CapitalLine</strong><p>Investor Reporting Package</p><small>Prepared: 05/27/2026</small></div><button class="btn primary" data-action="primary">Prepare review package</button></div><p class="pl-muted">Investor notices and reports follow approval controls; investor delivery stays separately approved.</p></section>`, { title: "Investor Reports", subtitle: "Investor statements, waterfall support, capital call notices, ownership exports, and audit packages.", primary: "Prepare review package" }); }
function settingsPage() { layout(`<section class="settings-grid">${settings.map((item) => `<article class="pl-card"><h3>${item}</h3><p class="pl-muted">CapitalLine review setup for investor classes, approvals, waterfall formulas, GL mappings, report templates, and permissions.</p></article>`).join("")}</section>`, { title: "Settings", subtitle: "CapitalLine setup, approvals, formulas, mappings, templates, and permissions.", primary: "Review approval rules" }); }
function simpleTable(rows, columns, cls) { return `<div class="${cls}"><div>${columns.map((c) => `<strong>${c}</strong>`).join("")}</div>${rows.map((row) => `<div>${row.map((cell, i) => `<span>${i === row.length - 1 ? chip(cell) : cell}</span>`).join("")}</div>`).join("")}</div>`; }
function render() { ({ dashboard, upload, ownership, waterfalls, approvals, reports, settings: settingsPage }[state.view] || dashboard)(); }
app.addEventListener("click", (event) => { const record = event.target.closest("[data-record]"); if (record) return setState({ selectedId: record.dataset.record, drawerOpen: false, toast: "Capital item opened." }); const doc = event.target.closest("[data-doc]"); if (doc) return setState({ selectedDoc: doc.dataset.doc, toast: "Agreement document selected." }); const view = event.target.closest("[data-view]"); if (view) return setState({ view: view.dataset.view, toast: "" }); const action = event.target.closest("[data-action]"); if (!action) return; const value = action.dataset.action; if (value === "toggle-drawer") return setState({ drawerOpen: !state.drawerOpen }); if (value === "toggle-sidebar") return setState({ sidebarCollapsed: !state.sidebarCollapsed }); if (value === "review-terms") return setState({ toast: `Reviewing extracted terms for ${selectedDoc().name}.` }); if (value === "correct-term") return setState({ toast: "Selected agreement term opened for correction." }); if (value === "submit-record") return setState({ toast: "Agreement terms submitted for approval." }); if (state.view === "dashboard") return setState({ view: "waterfalls", toast: "Opened the next CapitalLine waterfall task." }); if (state.view === "reports") return setState({ toast: "CapitalLine review package staged — no investor delivery or approval was executed." }); return setState({ toast: "CapitalLine review package staged — no investor delivery or approval was executed." }); });
render();
