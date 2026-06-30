const assets = [
  {
    id: "AST-301",
    propertyId: "PROP-RNA",
    name: "Rooftop HVAC replacement",
    property: "River North Apartments",
    vendor: "BrightStone Mechanical",
    cost: 184200,
    serviceDate: "07/01/2026",
    status: "Needs review",
    queue: "review",
    class: "Building improvement",
    life: "15 years",
    method: "Straight-line",
    monthlyDep: 1023,
    nbv: 178062,
    accumulatedDep: 6138,
    ytdDep: 6138,
    issue: "Placed-in-service date differs between invoice and completion certificate.",
    evidence: "Invoice #8841, completion certificate, capitalization policy",
  },
  {
    id: "AST-318",
    propertyId: "PROP-USO",
    name: "Elevator modernization",
    property: "Union Square Office",
    vendor: "MetroLift Services",
    cost: 426000,
    serviceDate: "Not placed in service",
    status: "CIP tracking",
    queue: "cip",
    class: "CIP",
    life: "Pending",
    method: "Not depreciating",
    monthlyDep: 0,
    nbv: 426000,
    accumulatedDep: 0,
    ytdDep: 0,
    issue: "Project remains in CIP until final inspection is attached.",
    evidence: "Project ledger, draw package, inspection checklist",
  },
  {
    id: "AST-329",
    propertyId: "PROP-OHR",
    name: "Clubhouse furniture package",
    property: "Oak Harbor Retail",
    vendor: "Northline Interiors",
    cost: 96500,
    serviceDate: "06/15/2026",
    status: "Workpaper ready",
    queue: "export",
    class: "Furniture & fixtures",
    life: "7 years",
    method: "Straight-line",
    monthlyDep: 1149,
    nbv: 94202,
    accumulatedDep: 2298,
    ytdDep: 2298,
    issue: "Approved asset addition is ready for fixed asset workpaper packaging.",
    evidence: "Invoice package, receiving confirmation, approval log",
  },
  {
    id: "AST-337",
    propertyId: "PROP-CPM",
    name: "Disposed leasing office laptops",
    property: "Cedar Point Multifamily",
    vendor: "Portfolio disposal",
    cost: 42800,
    serviceDate: "03/01/2022",
    status: "Disposal review",
    queue: "disposal",
    class: "Computer equipment",
    life: "3 years",
    method: "Straight-line",
    monthlyDep: 1189,
    nbv: 0,
    accumulatedDep: 42800,
    ytdDep: 42800,
    issue: "Confirm disposal proceeds and retirement approval before workpaper packaging.",
    evidence: "Asset register, IT retirement ticket, approval memo",
  },
];

const extractionFields = [
  ["Vendor", "BrightStone Mechanical", "Confirmed", "Invoice header"],
  ["Property", "River North Apartments", "Confirmed", "PO + invoice"],
  ["Asset description", "Rooftop HVAC replacement", "Confirmed", "Invoice line 1"],
  ["Capitalizable cost", "$184,200", "Confirmed", "Invoice total"],
  ["Placed-in-service date", "07/01/2026", "Needs review", "Completion certificate"],
  ["Asset class", "Building improvement", "Confirmed", "Cap policy"],
  ["Useful life", "15 years", "Confirmed", "Fixed asset policy"],
  ["Salvage value", "$0", "Confirmed", "Accounting policy"],
];

const depreciationRows = [
  ["AST-301", "Rooftop HVAC replacement", "$184,200", "15 years", "$1,023", "$6,138", "$178,062", "RecordLine review"],
  ["AST-329", "Clubhouse furniture package", "$96,500", "7 years", "$1,149", "$2,298", "$94,202", "Workpaper ready"],
  ["AST-318", "Elevator modernization", "$426,000", "CIP", "—", "—", "$426,000", "CIP hold"],
];

const fixedAssetColumns = ["Property ID", "Asset ID", "Asset Category", "Placed in Service Date", "Cost Basis", "Useful Life", "Accum. Dep.", "Net Book Value"];

const assetPolicyCards = [
  ["Capitalization policy", "Building improvements over threshold are capitalized and tied to source support."],
  ["Depreciation policy", "Straight-line schedules show monthly expense, YTD depreciation, and NBV."],
  ["Disposal policy", "Retirements require proceeds, approval support, and gain/loss review before workpaper packaging."],
];

const disposalRows = [
  ["AST-337", "Disposed leasing office laptops", "$42,800", "$42,800", "$0", "$2,100", "Needs approval"],
  ["AST-298", "Retired access control panels", "$18,600", "$16,740", "$1,860", "$0", "Ready"],
];

const app = document.querySelector("#app");
let state = { view: "home", drawerOpen: false, sidebarCollapsed: false, selectedId: assets[0].id, filter: "all", toast: "" };

const nav = [
  ["home", "Fixed Assets", "home"],
  ["intake", "Intake", "upload"],
  ["assets", "Assets", "asset"],
  ["review", "Review", "review"],
  ["depreciation", "Depreciation", "schedule"],
  ["disposals", "Disposals", "document"],
  ["exports", "Workpapers", "export"],
];

const ICONS = {
  home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.8V21h5v-6h4v6h5V9.8"/></svg>',
  upload: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M5 16v4h14v-4"/></svg>',
  asset: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h16v11H4z"/><path d="M8 8V5h8v3"/><path d="M8 12h8"/><path d="M8 16h5"/></svg>',
  review: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4z"/><path d="M8 9h8"/><path d="M8 13h5"/><path d="m15 16 2 2 4-5"/></svg>',
  schedule: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v15H4z"/><path d="M8 3v4"/><path d="M16 3v4"/><path d="M4 10h16"/><path d="M8 14h2"/><path d="M14 14h2"/></svg>',
  document: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h10l2 2v16H6z"/><path d="M9 8h6"/><path d="M9 12h6"/><path d="M9 16h4"/></svg>',
  export: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l3 3v15H6z"/><path d="M14 3v4h4"/><path d="M12 12v6"/><path d="m9 15 3 3 3-3"/></svg>',
};

const money = (value) => Number(value || 0).toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const selected = () => assets.find((asset) => asset.id === state.selectedId) || assets[0];
const count = (queue) => assets.filter((asset) => asset.queue === queue).length;
const filteredAssets = () => state.filter === "all" ? assets : assets.filter((asset) => asset.queue === state.filter);
function setState(patch) { state = { ...state, ...patch }; render(); }
function chip(status) {
  const tone = status.includes("review") || status.includes("Needs") || status.includes("Disposal") ? "warn" : status.includes("ready") || status.includes("Ready") ? "green" : status.includes("CIP") ? "blue" : "purple";
  return `<span class="chip ${tone}">${status}</span>`;
}

function controlReadinessPanel() {
  const asset = selected();
  const nextAction = asset.nextAction || asset.issue || "Review fixed-asset package";
  return `<section class="control-readiness-strip" aria-label="Accounting review status"><div><span>Approval confirmation</span><strong>Controller/approver signoff required</strong><small>Reviewer, approver, MM/DD/YYYY date, and retained asset support stay with the package.</small></div><div><span>Review package status</span><strong>Accounting actions stay in review until separately approved</strong><small>Fixed asset package includes period, preparer, reviewer, status, depreciation support, and retained asset documents.</small></div><div><span>One obvious next action</span><strong>${nextAction}</strong><small>Continue after owner, asset support, and package status are clear.</small></div></section>`;
}

function layout(html, opts = {}) {
  app.innerHTML = `<div class="pl-shell ${state.drawerOpen ? "drawer-open" : "drawer-closed"} ${state.sidebarCollapsed ? "sidebar-collapsed" : ""}">
    <aside class="pl-sidebar">
      <div class="pl-brand"><img class="pl-logo" src="./assets/brand/property-line-symbol.png" alt="PropertyLine"/><div class="brand-text"><strong>AssetLine</strong><span>PropertyLine</span></div></div>
      <nav class="pl-nav">${nav.map(([key, label, icon]) => `<button class="${state.view === key ? "active" : ""}" data-view="${key}"><span class="nav-icon">${ICONS[icon]}</span><span class="nav-label">${label}</span></button>`).join("")}<button class="sidebar-toggle" data-action="toggle-sidebar"><span class="nav-icon toggle-icon">${state.sidebarCollapsed ? "›" : "‹"}</span><span class="nav-label">${state.sidebarCollapsed ? "Expand" : "Collapse"}</span></button></nav>
      <div class="pl-sidebar-card"><span>Today</span><strong>${count("review") + count("cip") + count("disposal")} need action</strong><small>Classify, depreciate, dispose, package.</small></div>
    </aside>
    <main class="pl-main">
      <header class="pl-topbar"><div><p class="eyebrow">Fixed assets</p><h1>${opts.title || "Assets that need attention"}</h1><p>${opts.subtitle || "Review additions, depreciation, disposals, and workpaper support."}</p></div><div class="pl-top-actions"><button class="btn ghost" data-action="toggle-drawer">${state.drawerOpen ? "Hide details" : "Details"}</button><button class="btn primary" data-action="primary">${opts.primary || "Open review"}</button></div></header>
      ${state.toast ? `<div class="toast">${state.toast}</div>` : ""}${controlReadinessPanel()}${html}
    </main>
    ${state.drawerOpen ? drawer(selected()) : ""}
  </div>`;
}

function drawer(asset) {
  return `<aside class="pl-evidence-drawer"><div class="pl-drawer-head"><span>Support detail</span><button data-action="toggle-drawer">×</button></div><h2>${asset.name}</h2><p class="pl-muted">${asset.id} · ${asset.property}</p><div class="evidence-score"><span>Support package</span><strong>${asset.queue === "review" ? "Needs review" : "Ready"}</strong></div><dl><dt>Issue</dt><dd>${asset.issue}</dd><dt>Support</dt><dd>${asset.evidence}</dd><dt>Vendor</dt><dd>${asset.vendor}</dd><dt>Current class</dt><dd>${asset.class}</dd></dl><button class="btn secondary full" data-action="mock">Open source package</button><button class="btn primary full" data-action="primary">Continue review</button></aside>`;
}

function fixedAssetCells(a) {
  return [a.propertyId, a.id, a.class, a.serviceDate, money(a.cost), a.life, money(a.accumulatedDep), money(a.nbv)];
}

function fixedAssetSchedule(list = assets) {
  return `<div class="schedule-table fixed-asset-schedule"><div>${fixedAssetColumns.map((column) => `<strong>${column}</strong>`).join("")}</div>${list.map((a) => `<button class="asset-row fixed-asset-row" data-record="${a.id}" aria-label="Open depreciation detail for ${a.id}">${fixedAssetCells(a).map((cell) => `<span>${cell}</span>`).join("")}<small>Open depreciation detail</small></button>`).join("")}</div>`;
}

function assetRows(list = assets) {
  return list.map((a) => `<button class="asset-row" data-record="${a.id}"><span class="asset-main"><strong>${a.name}</strong><small>${a.id} · ${a.propertyId} · ${a.property}</small></span><span>${a.class}</span><span>${money(a.cost)}</span><span>${a.serviceDate}</span><span>${chip(a.status)}</span></button>`).join("");
}

function home() {
  layout(`<section class="focus-strip"><div><span>Fixed Assets</span><strong>Review fixed-asset schedule</strong><p>${selected().issue}</p></div><button class="btn primary" data-view="review">Open asset coding review</button></section>
  <section class="metric-grid"><div><span>Additions needing review</span><strong>${count("review")}</strong><small>classification/date</small></div><div><span>CIP items</span><strong>${count("cip")}</strong><small>not depreciating</small></div><div><span>Disposals</span><strong>${count("disposal")}</strong><small>retirement review</small></div><div><span>Posting readiness</span><strong>Controller approval required</strong><small>Review-only package</small></div></section>
  <section class="asset-workflow"><article><h3>Fixed asset subledger</h3><p>Property, asset ID, category, cost basis, useful life, accumulated depreciation, and NBV stay in the first view.</p></article><article><h3>Invoice-to-asset coding</h3><p>Upload capital invoices and completion support, then approve accounting fields without raw extraction clutter.</p></article><article><h3>Depreciation workpaper</h3><p>Open any asset for straight-line depreciation detail and branded Excel workpaper support.</p></article></section>
  <section class="table-card"><div class="summary-bar"><div><span class="pl-muted">Fixed asset schedule</span><strong>Property subledger view</strong></div><div><span class="pl-muted">RecordLine context only</span><strong>Depreciation journal support for review</strong></div><button class="btn primary" data-view="depreciation">Review depreciation support</button></div>${fixedAssetSchedule()}</section>`, { title: "Fixed Assets", subtitle: "AssetLine is the property fixed-asset subledger for additions, useful-life policy, depreciation, and accounting workpaper support.", primary: "Open asset coding review" });
}

function intake() {
  layout(`<section class="upload-card"><div class="upload-zone"><span>⬆</span><h2>Upload asset support</h2><p>Drop invoices, completion certificates, purchase orders, or disposal approvals. AssetLine turns them into Suggested asset fields, human correction before approval, useful-life policy, and review exceptions.</p><button class="btn primary" data-action="mock">Submit asset package for review</button></div><div class="checklist-card"><h3>Customer review package</h3><ul><li>Vendor, property ID, asset ID, and description</li><li>Capitalizable cost and placed-in-service date</li><li>Suggested asset fields</li><li>Human correction before approval</li><li>Asset category, useful life, depreciation method, and final coding status</li></ul></div></section>`, { title: "Upload asset support", subtitle: "A clean upload path from source support to extracted asset fields, human correction, and submitted asset package review.", primary: "Submit asset package for review" });
}

function assetsView() {
  const list = filteredAssets();
  layout(`<section class="toolbar-card"><div><strong>${list.length} fixed asset records</strong><span>Filter by Asset ID, Property ID, Asset Category, status, and placed-in-service date range using the customer queue controls.</span></div><div class="segmented"><button class="${state.filter === "all" ? "active" : ""}" data-filter="all">All</button><button class="${state.filter === "review" ? "active" : ""}" data-filter="review">Additions</button><button class="${state.filter === "cip" ? "active" : ""}" data-filter="cip">CIP</button><button class="${state.filter === "disposal" ? "active" : ""}" data-filter="disposal">Disposals</button><button class="${state.filter === "export" ? "active" : ""}" data-filter="export">Workpaper ready</button></div></section><section class="table-card"><div class="summary-bar"><div><span class="pl-muted">Click any asset</span><strong>Open depreciation detail</strong></div><button class="btn primary" data-view="depreciation">Review selected workpaper</button></div><div class="asset-table"><div class="asset-head"><span>Asset</span><span>Asset Category</span><span>Cost Basis</span><span>Service Date</span><span>Status</span></div>${assetRows(list)}</div></section>`, { title: "Fixed asset register", subtitle: "Customer-facing fixed asset queue with support available only when a record is opened.", primary: "Review selected workpaper" });
}

function review() {
  const asset = selected();
  layout(`<section class="asset-review-grid"><article class="document-preview"><div class="doc-toolbar"><span>Source package</span><strong>${asset.id}.pdf</strong></div><div class="doc-page"><p class="clause-label">Invoice line</p><p>Rooftop HVAC replacement, labor and equipment package — River North Apartments.</p><p class="clause-label">Completion certificate</p><p>Work substantially completed and ready for intended use on 07/01/2026.</p><p class="clause-label">Capitalization policy</p><p>Building improvements over threshold are capitalized and depreciated over assigned useful life.</p></div></article><article class="review-panel"><div class="panel-head"><div><h2>Asset coding review</h2><p>Exceptions are emphasized; confirmed fields stay quiet.</p></div><button class="btn primary" data-action="primary">Mark coding package ready</button></div><div class="field-list">${extractionFields.map(([label, value, status, source]) => `<button class="field-row ${status.includes("Needs") ? "attention" : ""}" data-action="show-detail"><span><strong>${label}</strong><small>${source}</small></span><span>${value}</span><em>${status}</em></button>`).join("")}</div></article><article class="detail-panel depreciation-card"><h2>Final coding and depreciation package</h2><div class="schedule-summary"><div><span>Cost basis</span><strong>${money(asset.cost)}</strong></div><div><span>Useful life</span><strong>${asset.life}</strong></div><div><span>Monthly depreciation</span><strong>${money(asset.monthlyDep)}</strong></div><div><span>Accum. depreciation</span><strong>${money(asset.accumulatedDep)}</strong></div><div><span>Net book value</span><strong>${money(asset.nbv)}</strong></div><div><span>RecordLine context only</span><strong>Journal support for review</strong></div></div><button class="btn secondary" data-view="depreciation">Open depreciation workpaper</button></article></section>`, { title: "Asset coding review", subtitle: "Review extracted asset facts beside source support and depreciation impact.", primary: "Mark coding package ready" });
}

function depreciation() {
  const asset = selected();
  layout(`<section class="table-card"><div class="summary-bar"><div><span class="pl-muted">Selected asset</span><strong>${asset.id}</strong></div><div><span class="pl-muted">RecordLine context only</span><strong>Depreciation JE support for review</strong></div><button class="btn primary" data-action="primary">Mark workpaper ready for controller review</button></div><div class="schedule-table asset-schedule"><div><strong>Asset</strong><strong>Description</strong><strong>Cost</strong><strong>Life</strong><strong>Monthly dep.</strong><strong>YTD dep.</strong><strong>NBV</strong><strong>Accounting support</strong></div>${depreciationRows.map((row) => `<button class="asset-row" data-record="${row[0]}">${row.map((cell) => `<span>${cell}</span>`).join("")}</button>`).join("")}</div></section><section class="detail-panel depreciation-card"><h2>Depreciation detail workpaper</h2><div class="schedule-summary"><div><span>Property ID</span><strong>${asset.propertyId}</strong></div><div><span>Asset category</span><strong>${asset.class}</strong></div><div><span>Placed in service</span><strong>${asset.serviceDate}</strong></div><div><span>Cost basis</span><strong>${money(asset.cost)}</strong></div><div><span>Useful life policy</span><strong>${asset.life}</strong></div><div><span>Accum. depreciation</span><strong>${money(asset.accumulatedDep)}</strong></div><div><span>Net book value</span><strong>${money(asset.nbv)}</strong></div><div><span>Convention</span><strong>Half-month convention</strong></div><div><span>Posting readiness</span><strong>Controller approval required</strong></div></div><p class="pl-muted">This branded AssetLine workpaper supports straight-line depreciation, life policy, placed-in-service date, YTD depreciation, NBV, and RecordLine context only journal-support review. Accounting actions stay in review until separately approved.</p></section><section class="reports-grid">${assetPolicyCards.map(([title, body]) => `<article class="report-card"><h3>${title}</h3><p>${body}</p><button class="btn secondary" data-action="mock">Review policy</button></article>`).join("")}</section>`, { title: "Depreciation workpaper", subtitle: "Asset-level straight-line depreciation support with RecordLine context-only journal-support review.", primary: "Mark workpaper ready for controller review" });
}

function disposals() {
  layout(`<section class="table-card"><div class="summary-bar"><div><span class="pl-muted">Pending disposals</span><strong>${disposalRows.length}</strong></div><div><span class="pl-muted">Potential gain</span><strong>${money(2100)}</strong></div><button class="btn primary" data-action="primary">Review disposal</button></div><div class="schedule-table disposal-table"><div><strong>Asset</strong><strong>Description</strong><strong>Cost</strong><strong>Accum. dep.</strong><strong>NBV</strong><strong>Proceeds</strong><strong>Status</strong></div>${disposalRows.map((row) => `<div>${row.map((cell, index) => `<span>${index === 6 ? chip(cell) : cell}</span>`).join("")}</div>`).join("")}</div></section>`, { title: "Disposal review", subtitle: "Retirement, proceeds, and gain/loss support in one clean view.", primary: "Review disposal" });
}

function exportsView() {
  layout(`<section class="reports-grid"><article class="report-card"><h3>Fixed asset register workpaper</h3><p>Fixed asset review package prepared for controller review with Property ID, asset ID, categories, useful lives, accumulated depreciation, and NBV support.</p><button class="btn secondary" data-action="mock">Prepare workpaper</button></article><article class="report-card"><h3>Depreciation JE support</h3><p>Monthly depreciation summary with asset-level support for RecordLine controller review.</p><button class="btn secondary" data-action="mock">Prepare JE support</button></article><article class="report-card"><h3>Branded Excel workpaper</h3><p>PropertyLine / AssetLine Excel package with register, depreciation detail, CIP rollforward, and support index.</p><button class="btn secondary" data-action="mock">Prepare Excel workpaper</button></article><article class="report-card"><h3>Disposal package</h3><p>Retirement approval, proceeds, NBV, and gain/loss support.</p><button class="btn secondary" data-action="mock">Prepare package</button></article></section>`, { title: "AssetLine workpapers", subtitle: "Professional PropertyLine workpaper packages for accounting review; posting and external delivery stays separately approved.", primary: "Prepare workpaper" });
}

function admin() {
  layout(`<section class="pl-card"><h2>Settings controls are separated</h2><p class="pl-muted">Scenario setup, review checks, reset data, implementation settings, and mapping utilities stay outside the daily customer workflow.</p></section>`, { title: "Settings controls", subtitle: "Controller setup controls for authorized review teams.", primary: "Open settings" });
}

function render() {
  if (state.view === "home") return home();
  if (state.view === "intake") return intake();
  if (state.view === "assets") return assetsView();
  if (state.view === "review") return review();
  if (state.view === "depreciation") return depreciation();
  if (state.view === "disposals") return disposals();
  if (state.view === "exports") return exportsView();
  return home();
}

app.addEventListener("click", (event) => {
  const record = event.target.closest("[data-record]");
  if (record) return setState({ selectedId: record.dataset.record, view: "depreciation", drawerOpen: false, toast: "Depreciation detail opened." });
  const view = event.target.closest("[data-view]");
  if (view) return setState({ view: view.dataset.view, toast: "" });
  const filter = event.target.closest("[data-filter]");
  if (filter) return setState({ filter: filter.dataset.filter, toast: `Filtered fixed asset register: ${filter.textContent.trim()}.` });
  const action = event.target.closest("[data-action]");
  if (!action) return;
  const value = action.dataset.action;
  if (value === "toggle-drawer") return setState({ drawerOpen: !state.drawerOpen });
  if (value === "toggle-sidebar") return setState({ sidebarCollapsed: !state.sidebarCollapsed });
  if (value === "show-detail") return setState({ drawerOpen: true });
  if (value === "primary") {
    const routeToToast = {
      home: "Opened the asset coding review.",
      intake: "Asset package submitted for controller review.",
      review: "Coding package marked ready for controller review.",
      depreciation: "Workpaper marked ready for controller review.",
      disposals: "Disposal support opened for review.",
      exports: "Workpaper package prepared for controller review — no external delivery.",
    };
    return setState({ view: state.view === "home" ? "review" : state.view, drawerOpen: false, toast: routeToToast[state.view] || "AssetLine review package updated." });
  }
  if (value === "mock") {
    const routeToToast = {
      intake: "Asset package submitted for controller review.",
      exports: "Workpaper package prepared for controller review — no external delivery.",
    };
    return setState({ toast: routeToToast[state.view] || "AssetLine review package updated." });
  }
  return setState({ toast: "AssetLine review package updated." });
});

render();
