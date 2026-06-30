export const chartOfAccounts = [
  {
    number: "6200",
    name: "Repairs & Maintenance",
    display: "6200 - Repairs & Maintenance",
    searchTerms: ["6200", "repairs", "maintenance"],
    treatment: "Expense payable",
    recordLinePreview: "Debit 6200 Repairs & Maintenance; credit Accounts Payable.",
  },
  {
    number: "6210",
    name: "Building Repairs",
    display: "6210 - Building Repairs",
    searchTerms: ["6210", "building", "repairs", "plumbing"],
    treatment: "Expense payable",
    recordLinePreview: "Debit 6210 Building Repairs; credit Accounts Payable.",
  },
  {
    number: "1410",
    name: "Prepaid Expense",
    display: "1410 - Prepaid Expense",
    searchTerms: ["1410", "prepaid", "future service"],
    treatment: "Prepaid expense",
    recordLinePreview: "Debit 1410 Prepaid Expense; credit Accounts Payable.",
  },
];

export const invoiceHistory = [
  {
    vendor: "Northgate Plumbing",
    invoiceNumber: "INV-1051",
    amount: "$6,725",
    invoiceDate: "05/15/2026",
    paidDate: "05/20/2026",
    property: "Oak Harbor Retail",
    status: "Paid",
  },
  {
    vendor: "BrightStone Electrical",
    invoiceNumber: "INV-1019",
    amount: "$12,880",
    invoiceDate: "04/18/2026",
    paidDate: "05/02/2026",
    property: "River North Apartments",
    status: "Paid",
  },
];

export function findAccountSignal(displayValue = "") {
  const normalized = displayValue.toLowerCase();
  return chartOfAccounts.find((account) =>
    normalized.includes(account.number) ||
    normalized.includes(account.name.toLowerCase()) ||
    account.searchTerms.some((term) => normalized.includes(term.toLowerCase()))
  ) || chartOfAccounts[0];
}

export function findDuplicateSignal(invoiceNumber = "", vendor = "", amount = "") {
  return invoiceHistory.find((item) =>
    item.invoiceNumber === invoiceNumber &&
    item.vendor === vendor &&
    (!amount || item.amount === amount)
  );
}
