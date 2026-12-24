import { describe, expect, it } from "vitest";
import { INITIAL_PRODUCTS } from "../data/initialData";
import { missingProductNames } from "../utils/productName";
import { correctProductStock, deleteRefill, editRefill } from "./inventoryService";

describe("correctProductStock", () => {
  const products = [{ id: "a", stockLiters: 379 }, { id: "b", stockLiters: 268 }];

  it("sets the measured liters and returns the change", () => {
    const result = correctProductStock(products, "a", 90);
    expect(result.change).toBe(-289);
    expect(result.products.map((p) => p.stockLiters)).toEqual([90, 268]);
    expect(correctProductStock(products, "a", 0).change).toBe(-379);
  });

  it("changes nothing for the same, negative or invalid amounts", () => {
    for (const liters of [379, -1, "abc"]) {
      expect(correctProductStock(products, "a", liters)).toEqual({ products, change: 0 });
    }
  });
});

describe("one of each product", () => {
  it("offers only what the shop does not have yet, whatever name it was saved with", () => {
    expect(missingProductNames([])).toEqual(["ላርጎ", "በረኪና"]);
    expect(missingProductNames([{ name: "Largo Liquid Soap" }])).toEqual(["በረኪና"]);
    expect(missingProductNames([{ name: "Barikina" }, { name: "ላርጎ" }])).toEqual([]);
  });

  it("starts a new shop with one of each and no invented stock or sales", () => {
    expect(missingProductNames(INITIAL_PRODUCTS)).toEqual([]);
    expect(INITIAL_PRODUCTS).toHaveLength(2);
    expect(INITIAL_PRODUCTS.every((p) => p.stockLiters === 0 && p.soldLiters === 0)).toBe(true);
  });
});

describe("refill history changes", () => {
  const products = [{ id: "a", stockLiters: 90 }, { id: "b", stockLiters: 45 }];
  const refills = [
    { id: "r1", productId: "a", liters: 200, date: "2026-12-01T08:00:00.000Z" },
    { id: "r2", productId: "gone", liters: 5, date: "2026-12-01T08:00:00.000Z" },
  ];

  it("moves the tank by the difference when a refill is corrected", () => {
    const result = editRefill(products, refills, "r1", { liters: 150, date: "2026-12-02T08:00:00.000Z" });
    expect(result.products.map((p) => p.stockLiters)).toEqual([40, 45]);
    expect(result.restocks[0]).toEqual({ id: "r1", productId: "a", liters: 150, date: "2026-12-02T08:00:00.000Z" });
    expect(editRefill(products, refills, "r1", { liters: 200.5 }).stockLiters).toBe(90.5);
  });

  it("refuses changes that would put the tank below zero", () => {
    expect(editRefill(products, refills, "r1", { liters: 109 }).error).toMatch(/enough liters/);
    expect(editRefill(products, refills, "r1", { liters: 110 }).stockLiters).toBe(0);
    expect(deleteRefill(products, refills, "r1").error).toMatch(/enough liters/);
  });

  it("takes a deleted refill's liters out of the tank", () => {
    const result = deleteRefill([{ id: "a", stockLiters: 250 }], refills, "r1");
    expect(result.stockLiters).toBe(50);
    expect(result.restocks.map((r) => r.id)).toEqual(["r2"]);
  });

  it("rejects empty liters, unknown refills and removed products", () => {
    for (const liters of [0, -1, NaN]) expect(editRefill(products, refills, "r1", { liters }).error).toBeTruthy();
    expect(deleteRefill(products, refills, "nope").error).toBeTruthy();
    expect(deleteRefill(products, refills, "r2").error).toBeTruthy();
  });
});
