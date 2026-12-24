import { describe, expect, it } from "vitest";
import {
  buildSalesSeries,
  dailyLiters,
  filterByWindow,
  getPeriodRange,
  monthlyOutcomes,
  openDebtsByDue,
  paymentMix,
  percentChange,
  productTotals,
  summarize,
  tankDaysLeft,
} from "./dashboardStats";

const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).toISOString();
const sale = (date, total, extra = {}) => ({
  id: date,
  date,
  total,
  paymentMethod: "Cash",
  items: [{ liters: total / 100 }],
  ...extra,
});

describe("getPeriodRange", () => {
  const now = new Date(2026, 11, 24, 15, 30); // Dec 24, 2026 (Tahsas 15, 2019 E.C.)

  it("compares today with yesterday up to the same time", () => {
    const r = getPeriodRange("today", now);
    expect(r.start).toEqual(new Date(2026, 11, 24));
    expect(r.prevStart).toEqual(new Date(2026, 11, 23));
    expect(r.prevEnd.getHours()).toBe(15);
    expect(r.prevEnd.getMinutes()).toBe(30);
  });

  it("keeps counting records made after the last clock tick", () => {
    const r = getPeriodRange("today", now);
    const later = new Date(2026, 11, 24, 15, 31);
    expect(filterByWindow([{ date: later.toISOString() }], r.start, r.end)).toHaveLength(1);
    expect(r.end).toEqual(new Date(2026, 11, 25));
  });

  it("covers the last 7 days including today", () => {
    const r = getPeriodRange("week", now);
    expect(r.start).toEqual(new Date(2026, 11, 18));
    expect(r.prevStart).toEqual(new Date(2026, 11, 11));
  });

  it("starts the month on the calendar the shop uses", () => {
    expect(getPeriodRange("month", now, "gregorian").start).toEqual(new Date(2026, 11, 1));
    // Tahsas 1, 2019 E.C. is Dec 10, 2026.
    const eth = getPeriodRange("month", now, "ethiopian");
    expect(eth.start).toEqual(new Date(2026, 11, 10));
    expect(eth.prevStart).toEqual(new Date(2026, 10, 10));
  });

  it("returns null for all time", () => {
    expect(getPeriodRange("all", now)).toBeNull();
  });
});

describe("summaries", () => {
  it("profit is everything sold minus everything spent, chemicals included", () => {
    const s = summarize(
      [sale(at(2026, 12, 24), 400), sale(at(2026, 12, 24), 200)],
      [{ category: "Chemical", amount: 100 }, { category: "Rent", amount: "50" }],
    );
    expect(s).toEqual({ revenue: 600, expenses: 150, profit: 450, liters: 6, count: 2 });
    expect(summarize([], [{ amount: 50 }]).profit).toBe(-50);
  });

  it("works out each month's profit on the shop's calendar", () => {
    // Tahsas 1, 2019 E.C. is Dec 10, 2026.
    const sales = [sale(at(2026, 12, 24), 500), sale(at(2026, 12, 10), 300), sale(at(2026, 12, 9), 200)];
    const expenses = [{ date: at(2026, 12, 11), amount: 100 }, { date: at(2026, 11, 15), amount: 250 }];
    const months = monthlyOutcomes(sales, expenses, new Date(2026, 11, 24, 15));
    expect(months[0].label).toBe("Tahsas 2019");
    expect(months.map((m) => [m.revenue, m.expenses, m.profit, m.isCurrent])).toEqual([
      [800, 100, 700, true],
      [200, 250, -50, false],
    ]);
  });

  it("percentChange handles a zero base", () => {
    expect(percentChange(150, 100)).toBe(50);
    expect(percentChange(50, 0)).toBeNull();
  });

  it("filterByWindow is end-exclusive", () => {
    const items = [{ date: at(2026, 12, 24, 0) }, { date: at(2026, 12, 25, 0) }];
    expect(filterByWindow(items, new Date(2026, 11, 24), new Date(2026, 11, 25))).toHaveLength(1);
  });

  it("paymentMix groups by method with shares", () => {
    const mix = paymentMix([sale(at(2026, 12, 24), 300), sale(at(2026, 12, 24), 100, { paymentMethod: "Credit" })]);
    expect(mix.find((m) => m.method === "Cash").share).toBe(75);
    expect(mix.find((m) => m.method === "Credit").count).toBe(1);
  });
});

describe("buildSalesSeries", () => {
  const now = new Date(2026, 11, 24, 15, 30);

  it("has one bucket per day for the last 7 days", () => {
    const series = buildSalesSeries([sale(at(2026, 12, 20), 100)], "week", now);
    expect(series).toHaveLength(7);
    expect(series.reduce((sum, b) => sum + b.count, 0)).toBe(1);
  });

  it("groups all time by month", () => {
    const series = buildSalesSeries([sale(at(2026, 12, 20), 100), sale(at(2026, 11, 20), 50)], "all", now, "gregorian");
    expect(series.at(-1).revenue).toBe(100);
    expect(series.at(-2).revenue).toBe(50);
  });
});

describe("dailyLiters", () => {
  const now = new Date(2026, 11, 24, 10);
  const line = (date, productId, name, liters) => ({ date, items: [{ productId, name, liters }] });

  it("adds up one product per day and ends today", () => {
    const days = dailyLiters(
      [
        line(at(2026, 12, 24, 9), "a", "Largo", 2),
        line(at(2026, 12, 24, 10), "old-id", "ፈሳሽ ሳሙና (Largo)", 1.5),
        line(at(2026, 12, 24, 10), "b", "Berekina", 9),
        line(at(2026, 12, 11), "a", "Largo", 4),
        line(at(2026, 12, 10), "a", "Largo", 7),
      ],
      { id: "a", name: "Largo" },
      now,
    );
    expect(days).toHaveLength(14);
    expect(days.at(-1).liters).toBe(3.5);
    expect(days[0].liters).toBe(4);
    expect(days.reduce((sum, d) => sum + d.liters, 0)).toBe(7.5);
  });
});

describe("tankDaysLeft", () => {
  const days = (...liters) => liters.map((value) => ({ liters: value }));

  it("uses the pace since the first sale", () => {
    expect(tankDaysLeft(90, days(0, 0, 6, 0, 3))).toBe(30);
  });

  it("is unknown without sales and zero for an empty tank", () => {
    expect(tankDaysLeft(90, days(0, 0))).toBeNull();
    expect(tankDaysLeft(0, days(0, 5))).toBe(0);
  });
});

describe("productTotals", () => {
  it("shares a sale's discount between its products", () => {
    const sales = [
      {
        total: 360,
        items: [
          { productId: "a", name: "Largo", liters: 3, totalPrice: 300 },
          { productId: "b", name: "Berekina", liters: 1, totalPrice: 100 },
        ],
      },
    ];
    expect(productTotals(sales, { id: "a", name: "Largo" })).toEqual({ liters: 3, revenue: 270 });
    expect(productTotals(sales, { id: "b", name: "Berekina" })).toEqual({ liters: 1, revenue: 90 });
  });
});

describe("openDebtsByDue", () => {
  it("sorts open debts by due date and flags overdue", () => {
    const now = new Date(2026, 11, 24, 10);
    const list = openDebtsByDue(
      [
        { id: "a", remainingBalance: 100, dueDate: "2026-12-30" },
        { id: "b", remainingBalance: 50, dueDate: "2026-12-20" },
        { id: "c", remainingBalance: 0, status: "Settled" },
        { id: "d", remainingBalance: 20 },
      ],
      now
    );
    expect(list.map((d) => d.id)).toEqual(["b", "a", "d"]);
    expect(list[0].daysLeft).toBe(-4);
    expect(list[2].daysLeft).toBeNull();
  });
});
