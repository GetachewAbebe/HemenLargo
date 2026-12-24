import { describe, expect, it } from "vitest";
import { formatShopDate, formatShopTime, formatSignedAmount, localDateKey } from "./formatters";
import { blendCostPerLiter, restockProductStock } from "./inventoryService";

describe("localDateKey", () => {
  it("uses the device's local calendar day, not UTC", () => {
    // 01:30 local time on 11 Sep 2026; in UTC+3 this is still 10 Sep in UTC.
    const lateNight = new Date(2026, 8, 11, 1, 30);
    expect(localDateKey(lateNight)).toBe("2026-09-11");
  });

  it("accepts ISO strings and rejects invalid dates", () => {
    expect(localDateKey(new Date(2026, 0, 5, 12).toISOString())).toBe("2026-01-05");
    expect(localDateKey("not a date")).toBe("");
  });
});

describe("weighted-average restock cost", () => {
  it("blends the cost of liters already in the tank with the new batch", () => {
    // 50 L @ 60 + 10 L @ 90 = 60 L @ 65
    expect(blendCostPerLiter(50, 60, 10, 90)).toBe(65);
  });

  it("uses the batch cost for an empty tank and keeps the old cost when none is given", () => {
    expect(blendCostPerLiter(0, 60, 20, 80)).toBe(80);
    expect(blendCostPerLiter(-3, 60, 20, 80)).toBe(80);
    expect(blendCostPerLiter(50, 60, 10, null)).toBe(60);
  });

  it("applies the blended cost when restocking a product", () => {
    const [product] = restockProductStock([{ id: "p1", stockLiters: 50, costPerLiter: 60 }], "p1", "10", "90");
    expect(product).toMatchObject({ stockLiters: 60, costPerLiter: 65 });
    const [unchanged] = restockProductStock([{ id: "p1", stockLiters: 50, costPerLiter: 60 }], "p1", "10", "");
    expect(unchanged.costPerLiter).toBe(60);
  });
});

describe("formatSignedAmount", () => {
  it("prefixes gains with + and losses with -", () => {
    expect(formatSignedAmount(12.5)).toBe("+12.50");
    expect(formatSignedAmount(-30)).toBe("-30.00");
    expect(formatSignedAmount(-0.004)).toBe("+0.00");
    expect(formatSignedAmount(undefined)).toBe("+0.00");
    expect(formatSignedAmount(-149.6, 0)).toBe("-150");
    expect(formatSignedAmount(11739)).toBe("+11,739.00");
  });
});

describe("formatShopDate", () => {
  const noon = new Date(2026, 11, 24, 12, 5);
  it("writes Ethiopian dates in English by default", () => {
    expect(formatShopDate(noon)).toBe("15 Tahsas 2019");
  });
  it("uses Gregorian dates when the shop chose that calendar", () => {
    expect(formatShopDate(noon, "gregorian")).toBe("Dec 24, 2026");
  });
  it("returns an empty string for invalid dates", () => {
    expect(formatShopDate("not a date")).toBe("");
    expect(formatShopTime("not a date")).toBe("");
  });
  it("formats times as 12-hour clock", () => {
    expect(formatShopTime(noon)).toBe("12:05 PM");
  });
});
