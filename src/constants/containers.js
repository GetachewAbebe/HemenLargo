export const CONTAINER_PRESETS = [
  { label: "0.5 L", liters: 0.5, name: "500ml Bottle", code: "0.5L" },
  { label: "1.0 L", liters: 1.0, name: "1 Liter Bottle", code: "1.0L" },
  { label: "2.0 L", liters: 2.0, name: "2 Liter Jug", code: "2.0L" },
  { label: "5.0 L", liters: 5.0, name: "5L Gallon Can", code: "5.0L", popular: true },
  { label: "10.0 L", liters: 10.0, name: "10L Can", code: "10L" },
  { label: "20.0 L", liters: 20.0, name: "20L Jerrycan", code: "20L" },
];

// Discount when the customer brings their own bottle.
export const OWN_BOTTLE_DISCOUNT = 5;
