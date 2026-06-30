export const vendorReadinessByName = {
  "BrightStone Electrical": {
    vendor: "BrightStone Electrical",
    w9: "W-9 ready",
    insurance: "Insurance current",
    ach: "ACH verified",
    approval: "Vendor approved",
    note: "Vendor approval is separate from invoice approval and payment release",
  },
  "Northgate Plumbing": {
    vendor: "Northgate Plumbing",
    w9: "W-9 ready",
    insurance: "Insurance expires 06/30/2026",
    ach: "ACH needs confirmation",
    approval: "Vendor review needed",
    note: "Vendor approval is separate from invoice approval and payment release",
  },
};

export function getVendorReadiness(vendorName) {
  return vendorReadinessByName[vendorName] || {
    vendor: vendorName,
    w9: "W-9 status not reviewed",
    insurance: "Insurance status not reviewed",
    ach: "ACH status not reviewed",
    approval: "Vendor review needed",
    note: "Vendor approval is separate from invoice approval and payment release",
  };
}
