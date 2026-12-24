import { describe, expect, it } from "vitest";
import { MAX_MERGE_EVENTS, mergeRealtimeRows, sortNewestFirst } from "./realtimeMerge";

const SHOP = "shop-a";
const normalize = (row) => ({ id: row.id, total: row.total_amount, date: row.date });
const isRemoved = (row) => row.status === "Voided";
const opts = { shopId: SHOP, normalize, isRemoved };

describe("mergeRealtimeRows", () => {
  const current = [
    { id: "s2", total: 20, date: "2026-12-02" },
    { id: "s1", total: 10, date: "2026-12-01" },
  ];

  it("adds inserted rows at the top", () => {
    const merged = mergeRealtimeRows(current, [
      { eventType: "INSERT", new: { id: "s3", shop_id: SHOP, total_amount: 30, date: "2026-12-03" } },
    ], opts);
    expect(merged.map((r) => r.id)).toEqual(["s3", "s2", "s1"]);
  });

  it("replaces updated rows in place and does not duplicate an insert echo", () => {
    const merged = mergeRealtimeRows(current, [
      { eventType: "INSERT", new: { id: "s2", shop_id: SHOP, total_amount: 25, date: "2026-12-02" } },
    ], opts);
    expect(merged).toHaveLength(2);
    expect(merged[0]).toEqual({ id: "s2", total: 25, date: "2026-12-02" });
  });

  it("removes deleted and voided rows", () => {
    const merged = mergeRealtimeRows(current, [
      { eventType: "DELETE", old: { id: "s1", shop_id: SHOP } },
      { eventType: "UPDATE", new: { id: "s2", shop_id: SHOP, status: "Voided" } },
    ], opts);
    expect(merged).toEqual([]);
  });

  it("ignores events that belong to another shop", () => {
    const merged = mergeRealtimeRows(current, [
      { eventType: "DELETE", old: { id: "s1", shop_id: "shop-b" } },
      { eventType: "INSERT", new: { id: "x", shop_id: "shop-b", total_amount: 1 } },
    ], opts);
    expect(merged).toEqual(current);
  });

  it("asks for a full refetch when an event can't be applied", () => {
    expect(mergeRealtimeRows(current, [{ eventType: "DELETE", old: {} }], opts)).toBeNull();
    expect(mergeRealtimeRows(current, [{ eventType: "TRUNCATE" }], opts)).toBeNull();
    const many = Array.from({ length: MAX_MERGE_EVENTS + 1 }, (_, i) => ({
      eventType: "DELETE",
      old: { id: `s${i}`, shop_id: SHOP },
    }));
    expect(mergeRealtimeRows(current, many, opts)).toBeNull();
  });

  it("does not mutate the current list", () => {
    const copy = structuredClone(current);
    mergeRealtimeRows(current, [{ eventType: "DELETE", old: { id: "s1", shop_id: SHOP } }], opts);
    expect(current).toEqual(copy);
  });
});

describe("sortNewestFirst", () => {
  it("orders by date, newest first", () => {
    const rows = [{ id: "a", date: "2026-01-01" }, { id: "b", date: "2026-03-01" }, { id: "c", date: "2026-02-01" }];
    expect(sortNewestFirst(rows).map((r) => r.id)).toEqual(["b", "c", "a"]);
  });
});
