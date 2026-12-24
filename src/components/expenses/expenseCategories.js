// The three expense categories the shop records. Older records may use the
// longer legacy names, which `normalizeExpenseCategory` maps back.
export const EXPENSE_CATEGORIES = [
  { id: "Chemical", label: "Chemical", hint: "Raw materials", color: "#0d9488", badge: "teal" },
  { id: "Salary", label: "Salary", hint: "Staff wages", color: "#2563eb", badge: "blue" },
  { id: "Rent", label: "Rent", hint: "Shop lease", color: "#d97706", badge: "amber" },
];

const LEGACY = {
  "Raw Materials & Chemicals": "Chemical",
  "Labor & Wages": "Salary",
  "Shop Rent": "Rent",
};

export const normalizeExpenseCategory = (category) => LEGACY[category] || category || "Other";

// Chemicals become soap in the tanks, so their cost already reaches profit as the cost of
// each liter sold. Subtracting the purchase as well would count it twice.
export const isStockPurchase = (expense) => normalizeExpenseCategory(expense?.category) === "Chemical";

export const categoryInfo = (category) => {
  const id = normalizeExpenseCategory(category);
  return EXPENSE_CATEGORIES.find((c) => c.id === id) || { id, label: id, color: "#64748b", badge: "" };
};
