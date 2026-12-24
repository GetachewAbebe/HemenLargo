import { describe, expect, it } from "vitest";
import { INITIAL_PRODUCTS, INITIAL_SALES } from "../data/initialData";
import { buildSaleLine } from "../services/saleService";
import { amharicCategory, amharicName, productSearchText } from "./productName";

describe("amharicName", () => {
  it.each([
    ["ፈሳሽ ሳሙና (Largo)", "ላርጎ"],
    ["ላርጎ • Multi-purpose Liquid Soap", "ላርጎ"],
    ["Largo", "ላርጎ"],
    ["LARGO liquid soap", "ላርጎ"],
    ["በረኪና (Barikina)", "በረኪና"],
    ["Berekina", "በረኪና"],
    ["Barikina", "በረኪና"],
  ])("shows %s as %s", (name, shown) => {
    expect(amharicName({ name })).toBe(shown);
  });

  it("uses the local name when the name is something else", () => {
    expect(amharicName({ name: "Bleach", localName: "በረኪና ማጽጃ" })).toBe("በረኪና");
    expect(amharicName({ name: "Softener", localName: "ማለስለሻ" })).toBe("ማለስለሻ");
  });

  it("keeps the name of any other product", () => {
    expect(amharicName({ name: "Bleach (Strong)" })).toBe("Bleach (Strong)");
    expect(amharicName({})).toBe("");
  });

  it("is what starter data and new sale lines are saved with", () => {
    expect(INITIAL_PRODUCTS.map((p) => p.name)).toEqual(["ላርጎ", "በረኪና"]);
    const lines = INITIAL_SALES.flatMap((s) => s.items.map((i) => i.name));
    expect(new Set(lines)).toEqual(new Set(["ላርጎ", "በረኪና"]));
    expect(buildSaleLine({ id: "p", name: "Largo", pricePerLiter: 60, costPerLiter: 35 }, 1).name).toBe("ላርጎ");
  });
});

it("shows categories by the same names", () => {
  expect(amharicCategory("Liquid Soap (ላርጎ)")).toBe("ላርጎ");
  expect(amharicCategory("Bleach & Sanitizer (በረኪና)")).toBe("በረኪና");
  expect(amharicCategory("Softener")).toBe("Softener");
});

it("still finds products when typing in English", () => {
  expect(productSearchText({ name: "ላርጎ" })).toContain("largo");
  expect(productSearchText({ name: "በረኪና" })).toContain("berekina");
});
