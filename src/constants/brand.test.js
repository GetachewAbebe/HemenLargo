import { describe, expect, it } from "vitest";
import { SHOP_NAME, currentShopName } from "./brand";

describe("currentShopName", () => {
  it("replaces old and empty names and keeps one the owner typed", () => {
    for (const old of ["SUKIE | ሱቄ Liquid Soap", "Sukie Liquid Soap", "", "  ", undefined]) {
      expect(currentShopName(old)).toBe(SHOP_NAME);
    }
    expect(currentShopName("Hemen Largo 2")).toBe("Hemen Largo 2");
  });
});
