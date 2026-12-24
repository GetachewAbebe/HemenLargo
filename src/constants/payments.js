// Saved sales and expenses keep "CBE Birr", so older records still match; it is shown as "CBE".
export const PAYMENT_METHODS = ["Cash", "Telebirr", "CBE Birr"];

export const paymentLabel = (method) => (method === "CBE Birr" ? "CBE" : method || "Cash");
