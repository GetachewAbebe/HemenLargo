const ETHIOPIC = /[\u1200-\u137F]/;

/**
 * Short Amharic display name for tight spaces (the sales form).
 * "ፈሳሽ ሳሙና (Largo)" -> "ፈሳሽ ሳሙና". Falls back to localName, then to the full name.
 */
export function amharicName(product) {
  const name = String(product?.name || "").trim();
  if (ETHIOPIC.test(name)) {
    const stripped = name.replace(/\s*\([^)]*\)\s*/g, " ").trim();
    if (ETHIOPIC.test(stripped)) return stripped;
  }
  const local = String(product?.localName || "").trim();
  if (ETHIOPIC.test(local)) return local;
  return name;
}
