const ETHIOPIC = /[\u1200-\u137F]/;

export const LARGO = "ላርጎ";
export const BEREKINA = "በረኪና";

const LARGO_PATTERN = /largo|ላርጎ|ፈሳሽ ሳሙና/i;
const BEREKINA_PATTERN = /bere?kina|bari?kina|በረኪና/i;

const knownName = (text) => {
  if (BEREKINA_PATTERN.test(text)) return BEREKINA;
  if (LARGO_PATTERN.test(text)) return LARGO;
  return null;
};

/**
 * The one name a product (or a line of a sale) is shown by: "ላርጎ" or "በረኪና", however it
 * was saved ("ፈሳሽ ሳሙና (Largo)", "Largo", "Barikina"…). Any other product shows its Amharic
 * name if it has one, otherwise the name it was given.
 */
export function amharicName(product) {
  const name = String(product?.name || "").trim();
  const local = String(product?.localName || "").trim();
  const known = knownName(name) || knownName(local);
  if (known) return known;
  if (ETHIOPIC.test(name)) {
    const stripped = name.replace(/\s*\([^)]*\)\s*/g, " ").trim();
    if (ETHIOPIC.test(stripped)) return stripped;
  }
  if (ETHIOPIC.test(local)) return local;
  return name;
}

/** The products the shop doesn't have yet. It sells one of each. */
export const missingProductNames = (products = []) => {
  const names = products.map(amharicName);
  return [LARGO, BEREKINA].filter((name) => !names.includes(name));
};

/** Same rule for categories: "Liquid Soap (ላርጎ)" -> "ላርጎ". */
export function amharicCategory(category) {
  const text = String(category || "").trim();
  return knownName(text) || text.replace(/\s*\([^)]*\)$/, "");
}

/** Text to search in, so typing "largo" or "berekina" still finds the Amharic names. */
export function productSearchText(product) {
  const shown = amharicName(product);
  const latin = shown === LARGO ? "largo" : shown === BEREKINA ? "berekina barikina" : "";
  return [shown, product?.name, product?.localName, latin].filter(Boolean).join(" ").toLowerCase();
}
