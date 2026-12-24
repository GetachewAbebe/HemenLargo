import { describe, expect, it } from "vitest";
import { INITIAL_PRODUCTS } from "../data/initialData";
import { missingProductNames } from "../utils/productName";
import { correctProductStock } from "./inventoryService";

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
