// Pure helpers behind the dashboard: period ranges, totals and chart buckets.
// They take `now` as an argument so they stay deterministic and testable.
import { toEthiopianDate, toGregorianDate } from "../utils/ethiopianDate";
import { amharicName } from "../utils/productName";

const DAY_MS = 24 * 60 * 60 * 1000;

export const PERIODS = [
  { id: "today", label: "Today", compare: "yesterday" },
  { id: "week", label: "7 days", compare: "previous 7 days" },
  { id: "month", label: "This month", compare: "last month" },
  { id: "all", label: "All time", compare: null },
];

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const addDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

const monthStart = (date, calendarSystem) => {
  if (calendarSystem === "ethiopian") {
    const eth = toEthiopianDate(date);
    return toGregorianDate(eth.year, eth.month, 1);
  }
  return new Date(date.getFullYear(), date.getMonth(), 1);
};

// The first day of the month before the one that starts on `start`.
const previousMonthStart = (start, calendarSystem) => monthStart(addDays(start, -1), calendarSystem);

/**
 * Current and comparison windows for a dashboard period.
 * Each window is [start, end). The current window ends at midnight tonight; the
 * comparison window covers the same elapsed span (e.g. "this month so far" vs
 * "last month up to the same day and time").
 * Returns null for "all".
 */
export function getPeriodRange(period, now = new Date(), calendarSystem = "ethiopian") {
  // The current window runs to the end of today, not to `now`: callers refresh `now`
  // only every minute, and a sale recorded since then must still count.
  const end = addDays(startOfDay(now), 1);
  // The comparison window stops at the same elapsed point (time of day) as `now`.
  const elapsedToday = now.getTime() - startOfDay(now).getTime() + 1;
  if (period === "today") {
    const start = startOfDay(now);
    const prevStart = addDays(start, -1);
    return { start, end, prevStart, prevEnd: new Date(prevStart.getTime() + elapsedToday) };
  }
  if (period === "week") {
    const start = addDays(startOfDay(now), -6);
    const prevStart = addDays(start, -7);
    return { start, end, prevStart, prevEnd: new Date(addDays(startOfDay(now), -7).getTime() + elapsedToday) };
  }
  if (period === "month") {
    const start = monthStart(now, calendarSystem);
    const prevStart = previousMonthStart(start, calendarSystem);
    const elapsed = now.getTime() + 1 - start.getTime();
    return { start, end, prevStart, prevEnd: new Date(Math.min(start.getTime(), prevStart.getTime() + elapsed)) };
  }
  return null;
}

const inWindow = (value, start, end) => {
  const time = new Date(value).getTime();
  return Number.isFinite(time) && time >= start.getTime() && time < end.getTime();
};

export const filterByWindow = (items, start, end) => items.filter((item) => inWindow(item.date, start, end));

export const saleLiters = (sale) =>
  (sale.items || []).reduce((sum, item) => sum + (Number(item.liters) || 0), 0);

/** The shop's totals. Profit is simply everything sold minus everything spent. */
export function summarize(sales = [], expenses = []) {
  const revenue = sales.reduce((sum, s) => sum + (Number(s.total) || 0), 0);
  const spent = expenses.reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0);
  return {
    revenue,
    expenses: spent,
    profit: revenue - spent,
    liters: sales.reduce((sum, s) => sum + saleLiters(s), 0),
    count: sales.length,
  };
}

/** Percentage change, or null when there is no meaningful base. */
export function percentChange(current, previous) {
  if (!Number.isFinite(previous) || previous === 0) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

const dayLabel = (date, calendarSystem) => {
  if (calendarSystem === "ethiopian") {
    const eth = toEthiopianDate(date);
    return `${eth.monthNameEn.slice(0, 3)} ${eth.day}`;
  }
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
};

const weekdayLabel = (date) => date.toLocaleDateString("en-US", { weekday: "short" });

const monthKey = (date, calendarSystem) => {
  if (calendarSystem === "ethiopian") {
    const eth = toEthiopianDate(date);
    return { key: `${eth.year}-${eth.month}`, label: `${eth.monthNameEn.slice(0, 3)} ${String(eth.year).slice(-2)}` };
  }
  return {
    key: `${date.getFullYear()}-${date.getMonth() + 1}`,
    label: date.toLocaleDateString("en-US", { month: "short", year: "2-digit" }),
  };
};

/**
 * Revenue buckets for the chart:
 * 7 days → days, month → days so far, all → months (last 12).
 */
export function buildSalesSeries(sales, period, now = new Date(), calendarSystem = "ethiopian") {
  const addSale = (bucket, sale) => {
    bucket.revenue += Number(sale.total) || 0;
    bucket.count += 1;
  };
  const blank = (key, label, detail) => ({ key, label, detail, revenue: 0, count: 0 });

  if (period === "week" || period === "month") {
    const start = period === "week" ? addDays(startOfDay(now), -6) : monthStart(now, calendarSystem);
    const buckets = [];
    const index = new Map();
    for (let d = start; d <= now; d = addDays(d, 1)) {
      const key = startOfDay(d).getTime();
      index.set(key, buckets.length);
      const label = period === "week" ? weekdayLabel(d) : dayLabel(d, calendarSystem);
      buckets.push(blank(String(key), label, `${weekdayLabel(d)}, ${dayLabel(d, calendarSystem)}`));
    }
    sales.forEach((s) => {
      const i = index.get(startOfDay(new Date(s.date)).getTime());
      if (i !== undefined) addSale(buckets[i], s);
    });
    return buckets;
  }

  // All time: one bucket per month, oldest first, capped at the latest 12.
  const buckets = [];
  let cursor = monthStart(now, calendarSystem);
  for (let i = 0; i < 12; i += 1) {
    const { key, label } = monthKey(cursor, calendarSystem);
    buckets.unshift(blank(key, label, label));
    cursor = previousMonthStart(cursor, calendarSystem);
  }
  const byKey = new Map(buckets.map((b) => [b.key, b]));
  sales.forEach((s) => {
    const bucket = byKey.get(monthKey(new Date(s.date), calendarSystem).key);
    if (bucket) addSale(bucket, s);
  });
  // Drop leading empty months so a young shop doesn't see a mostly blank chart.
  const firstUsed = buckets.findIndex((b) => b.count > 0);
  return firstUsed > 0 ? buckets.slice(Math.min(firstUsed, buckets.length - 3)) : buckets;
}

/** Liters of one product sold on each of the last `count` days, oldest first, ending today. */
export function dailyLiters(sales = [], product, now = new Date(), count = 14, calendarSystem = "ethiopian") {
  const first = addDays(startOfDay(now), 1 - count);
  const days = Array.from({ length: count }, (_, i) => {
    const date = addDays(first, i);
    return {
      key: date.getTime(),
      label: weekdayLabel(date),
      detail: `${weekdayLabel(date)}, ${dayLabel(date, calendarSystem)}`,
      liters: 0,
    };
  });
  const byKey = new Map(days.map((day) => [day.key, day]));
  const name = amharicName(product);
  sales.forEach((sale) => {
    const day = byKey.get(startOfDay(new Date(sale.date)).getTime());
    if (!day) return;
    (sale.items || []).forEach((item) => {
      if (item.productId === product.id || amharicName(item) === name) day.liters += Number(item.liters) || 0;
    });
  });
  return days;
}

const monthName = (date, calendarSystem) => {
  if (calendarSystem === "ethiopian") {
    const eth = toEthiopianDate(date);
    return `${eth.monthNameEn} ${eth.year}`;
  }
  return date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
};

/** Sales, expenses and profit of each month with any records, newest first, for the last 12 months. */
export function monthlyOutcomes(sales = [], expenses = [], now = new Date(), calendarSystem = "ethiopian") {
  const months = [];
  let start = monthStart(now, calendarSystem);
  let end = addDays(startOfDay(now), 1);
  for (let i = 0; i < 12; i += 1) {
    const totals = summarize(filterByWindow(sales, start, end), filterByWindow(expenses, start, end));
    if (totals.count > 0 || totals.expenses > 0) {
      const { key } = monthKey(start, calendarSystem);
      months.push({ key, label: monthName(start, calendarSystem), ...totals, isCurrent: i === 0 });
    }
    end = start;
    start = previousMonthStart(start, calendarSystem);
  }
  return months;
}

/** Days until the tank is empty, at the pace of `days` (from dailyLiters). Null without recent sales. */
export function tankDaysLeft(stock, days) {
  // Averaged from the first day with a sale, so a new product isn't shown as lasting for years.
  const firstSale = days.findIndex((day) => day.liters > 0);
  if (firstSale < 0) return null;
  const sold = days.reduce((sum, day) => sum + day.liters, 0);
  return Math.floor((Number(stock) || 0) / (sold / (days.length - firstSale)));
}

/** Liters and revenue of one product. A sale's discount is shared over its lines by price. */
export function productTotals(sales = [], product) {
  const name = amharicName(product);
  const totals = { liters: 0, revenue: 0 };
  sales.forEach((sale) => {
    const items = sale.items || [];
    const listTotal = items.reduce((sum, item) => sum + (Number(item.totalPrice) || 0), 0);
    const paidShare = listTotal > 0 ? (Number(sale.total) || 0) / listTotal : 1;
    items.forEach((item) => {
      if (item.productId !== product.id && amharicName(item) !== name) return;
      totals.liters += Number(item.liters) || 0;
      totals.revenue += (Number(item.totalPrice) || 0) * paidShare;
    });
  });
  return totals;
}

export function paymentMix(sales = []) {
  const methods = ["Cash", "Telebirr", "CBE Birr", "Credit"];
  const totals = Object.fromEntries(methods.map((m) => [m, { method: m, amount: 0, count: 0 }]));
  sales.forEach((s) => {
    const method = totals[s.paymentMethod] ? s.paymentMethod : "Cash";
    totals[method].amount += Number(s.total) || 0;
    totals[method].count += 1;
  });
  const grand = methods.reduce((sum, m) => sum + totals[m].amount, 0);
  // Credit is no longer offered; it only appears for older credit sales in the period.
  return methods
    .filter((m) => m !== "Credit" || totals.Credit.count > 0)
    .map((m) => ({ ...totals[m], share: grand > 0 ? (totals[m].amount / grand) * 100 : 0 }));
}

export const debtBalance = (debt) =>
  Math.max(0, Number(debt.remainingBalance ?? (Number(debt.totalAmount) || 0) - (Number(debt.paidAmount) || 0)) || 0);

/** Open debts, soonest due first (no due date last), with an overdue flag. */
export function openDebtsByDue(debts = [], now = new Date()) {
  const today = startOfDay(now).getTime();
  return debts
    .filter((d) => d.status !== "Settled" && debtBalance(d) > 0)
    .map((d) => {
      const due = d.dueDate ? new Date(`${String(d.dueDate).slice(0, 10)}T00:00:00`) : null;
      const dueTime = due && Number.isFinite(due.getTime()) ? due.getTime() : null;
      return {
        ...d,
        balance: debtBalance(d),
        dueTime,
        daysLeft: dueTime === null ? null : Math.round((dueTime - today) / DAY_MS),
      };
    })
    .sort((a, b) => (a.dueTime ?? Infinity) - (b.dueTime ?? Infinity));
}
