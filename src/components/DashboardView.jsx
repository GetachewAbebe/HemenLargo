import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  BarChart3,
  ChevronDown,
  CreditCard,
  Droplets,
  FlaskConical,
  HandCoins,
  Landmark,
  LayoutDashboard,
  ReceiptText,
  Smartphone,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { amharicName } from "../utils/productName";
import { useApp } from "../context";
import { useNow } from "../hooks/useNow";
import { formatShopDate, formatShopTime, formatSignedAmount } from "../services/formatters";
import {
  PERIODS,
  buildSalesSeries,
  filterByWindow,
  getPeriodRange,
  paymentMix,
  percentChange,
  saleLiters,
  summarize,
} from "../services/dashboardStats";
import AnalyticsView from "./AnalyticsView";
import StatCard from "./common/StatCard";
import RevenueChart from "./dashboard/RevenueChart";
import CashDrawerCard from "./dashboard/CashDrawerCard";
import BatchProductionWidget from "./dashboard/BatchProductionWidget";

const EMPTY_ARR = [];
const TANK_CAPACITY_LITERS = 600;

const money = (value, digits = 2) =>
  (Number(value) || 0).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
// Each payment method keeps its own color and icon across the dashboard.
const METHOD_STYLE = {
  Cash: { color: "#059669", icon: Banknote },
  Telebirr: { color: "#2563eb", icon: Smartphone },
  "CBE Birr": { color: "#7c3aed", icon: Landmark },
  Credit: { color: "#d97706", icon: CreditCard },
};
const methodStyle = (method) => METHOD_STYLE[method] || { color: "#64748b", icon: Wallet };

const liters = (value) => (Number(value) || 0).toLocaleString("en-US", { maximumFractionDigits: 1 });

function Delta({ current, previous, compare, invert = false }) {
  const change = percentChange(current, previous);
  if (!compare) return <span className="stat-card-delta is-flat">All recorded sales</span>;
  if (change === null) return <span className="stat-card-delta is-flat">No data for {compare}</span>;
  const up = change >= 0;
  const good = invert ? !up : up;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`stat-card-delta ${Math.abs(change) < 0.5 ? "is-flat" : good ? "is-up" : "is-down"}`}>
      <Icon size={14} />
      {Math.abs(change).toLocaleString("en-US", { maximumFractionDigits: Math.abs(change) < 10 ? 1 : 0 })}%
      <span>vs {compare}</span>
    </span>
  );
}

export default function DashboardView() {
  const context = useApp();
  const products = context.products ?? EMPTY_ARR;
  const sales = context.sales ?? EMPTY_ARR;
  const expenses = context.expenses ?? EMPTY_ARR;
  const config = context.config ?? {};
  const { setActiveTab, setActiveReceipt, handleRestockLiters, handleAddExpense } = context;
  const currency = config.currency || "ETB";
  const calendarSystem = config.calendarSystem || "ethiopian";

  const now = useNow(60_000);
  const [period, setPeriod] = useState("today");
  const [view, setView] = useState("overview");
  const [showPlanner, setShowPlanner] = useState(false);

  const periodInfo = PERIODS.find((p) => p.id === period);
  const range = useMemo(() => getPeriodRange(period, now, calendarSystem), [period, now, calendarSystem]);

  const periodSales = useMemo(
    () => (range ? filterByWindow(sales, range.start, range.end) : sales),
    [sales, range]
  );
  const periodExpenses = useMemo(
    () => (range ? filterByWindow(expenses, range.start, range.end) : expenses),
    [expenses, range]
  );
  const current = useMemo(() => summarize(periodSales, periodExpenses), [periodSales, periodExpenses]);
  const previous = useMemo(
    () =>
      range
        ? summarize(filterByWindow(sales, range.prevStart, range.prevEnd), filterByWindow(expenses, range.prevStart, range.prevEnd))
        : null,
    [sales, expenses, range]
  );

  const series = useMemo(() => buildSalesSeries(sales, period, now, calendarSystem), [sales, period, now, calendarSystem]);
  const mix = useMemo(() => paymentMix(periodSales), [periodSales]);
  const hasPayments = mix.some((m) => m.amount > 0);

  const today = useMemo(() => getPeriodRange("today", now, calendarSystem), [now, calendarSystem]);
  const todaySales = useMemo(() => filterByWindow(sales, today.start, today.end), [sales, today]);
  const todayExpenses = useMemo(() => filterByWindow(expenses, today.start, today.end), [expenses, today]);

  const soldByProduct = useMemo(() => {
    const map = new Map();
    periodSales.forEach((s) =>
      (s.items || []).forEach((item) => {
        const key = item.productId || item.name;
        map.set(key, (map.get(key) || 0) + (Number(item.liters) || 0));
      })
    );
    return map;
  }, [periodSales]);

  const tanks = useMemo(
    () =>
      products
        .map((p) => {
          const stock = Number(p.stockLiters) || 0;
          return {
            ...p,
            stock,
            isLow: stock <= (Number(p.minStockAlert) || 40),
            level: Math.min(100, (stock / Math.max(TANK_CAPACITY_LITERS, stock)) * 100),
            sold: soldByProduct.get(p.id) || soldByProduct.get(p.name) || 0,
          };
        })
        .sort((a, b) => Number(b.isLow) - Number(a.isLow) || a.stock - b.stock),
    [products, soldByProduct]
  );

  const activity = useMemo(() => {
    const items = [
      ...sales.map((s) => ({ kind: "sale", date: s.date, data: s })),
      ...expenses.map((e) => ({ kind: "expense", date: e.date, data: e })),
    ];
    return items.sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 20);
  }, [sales, expenses]);


  const compare = periodInfo.compare;
  const prev = previous || {};
  const avgSale = current.count > 0 ? current.revenue / current.count : 0;

  const describeDate = (value) => {
    const date = new Date(value);
    const sameDay = date >= today.start && date < today.end;
    return sameDay ? formatShopTime(value) : `${formatShopDate(value, calendarSystem)} · ${formatShopTime(value)}`;
  };

  return (
    <div className="db-page animate-fade">
      <div className="db-controls">
        <div className="rg-segment db-period" role="radiogroup" aria-label="Period">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={period === p.id}
              className={period === p.id ? "is-selected" : ""}
              onClick={() => setPeriod(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="sh-switcher db-view-switch" role="tablist" aria-label="Dashboard view">
          <button
            type="button"
            role="tab"
            aria-selected={view === "overview"}
            className={view === "overview" ? "is-selected" : ""}
            onClick={() => setView("overview")}
          >
            <LayoutDashboard size={15} /> Overview
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === "report"}
            className={view === "report" ? "is-selected" : ""}
            onClick={() => setView("report")}
          >
            <BarChart3 size={15} /> Financial report
          </button>
        </div>
      </div>

      <div className="stat-grid">
        <StatCard
          hero
          icon={Wallet}
          tone="var(--primary)"
          label="Revenue"
          value={money(current.revenue)}
          unit={currency}
          sub={`${current.count} ${current.count === 1 ? "sale" : "sales"} · avg ${money(avgSale, 0)}`}
          footer={<Delta current={current.revenue} previous={prev.revenue} compare={compare} />}
        />
        <StatCard
          icon={TrendingUp}
          tone="var(--accent-emerald)"
          label="Gross profit"
          value={formatSignedAmount(current.profit)}
          unit={currency}
          sub={`${current.margin.toFixed(1)}% margin`}
          footer={<Delta current={current.profit} previous={prev.profit} compare={compare} />}
        />
        <StatCard
          icon={Droplets}
          tone="var(--accent-cyan)"
          label="Liters sold"
          value={liters(current.liters)}
          unit="L"
          sub={`${tanks.reduce((sum, t) => sum + t.stock, 0).toLocaleString("en-US", { maximumFractionDigits: 0 })} L left in tanks`}
          footer={<Delta current={current.liters} previous={prev.liters} compare={compare} />}
        />
        <StatCard
          icon={HandCoins}
          tone={current.net < 0 ? "var(--accent-rose)" : "var(--accent-purple)"}
          label="Net after expenses"
          value={formatSignedAmount(current.net)}
          unit={currency}
          sub={`${money(current.operatingExpenses)} ${currency} spent, not counting chemicals`}
          footer={<Delta current={current.net} previous={prev.net} compare={compare} />}
        />
      </div>

      {view === "report" ? (
        <AnalyticsView sales={periodSales} expenses={periodExpenses} products={products} currency={currency} />
      ) : (
        <>
          <div className="db-row db-row--chart">
            <section className="ui-card db-card">
              <header className="db-card-head">
                <div>
                  <h3>Sales</h3>
                  <p>
                    {period === "today" && "Revenue by hour, today"}
                    {period === "week" && "Revenue per day, last 7 days"}
                    {period === "month" && "Revenue per day, this month"}
                    {period === "all" && "Revenue per month"}
                  </p>
                </div>
                <div className="db-card-figure">
                  {money(current.revenue, 0)} <small>{currency}</small>
                </div>
              </header>
              <RevenueChart data={series} currency={currency} />
            </section>

            <section className="ui-card db-card">
              <header className="db-card-head">
                <div>
                  <h3>Payment mix</h3>
                  <p>How customers paid</p>
                </div>
              </header>
              {!hasPayments ? (
                <div className="db-empty-state">
                  <span className="db-empty-icon" aria-hidden="true">
                    <Banknote size={22} />
                  </span>
                  <strong>No payments {periodInfo.label.toLowerCase()}</strong>
                  <span>Cash, Telebirr and CBE Birr totals show up here after the first sale.</span>
                  <button
                    type="button"
                    className="ui-btn ui-btn--primary ui-btn--sm"
                    onClick={() => setActiveTab("sales")}
                  >
                    Record a sale
                  </button>
                </div>
              ) : (
                <>
                  <div className="db-mix-stack" aria-hidden="true">
                    {mix.map((m) => (
                      <span
                        key={m.method}
                        style={{ width: `${m.share}%`, background: methodStyle(m.method).color }}
                        title={`${m.method} ${m.share.toFixed(0)}%`}
                      />
                    ))}
                  </div>
                  <ul className="db-mix">
                    {mix.map((m) => {
                      const { color, icon: MethodIcon } = methodStyle(m.method);
                      return (
                        <li key={m.method} style={{ "--mix-color": color }}>
                          <span className="db-mix-icon" aria-hidden="true">
                            <MethodIcon size={17} />
                          </span>
                          <div className="db-mix-main">
                            <div className="db-mix-line">
                              <span className="db-mix-name">{m.method}</span>
                              <span className="db-mix-amount">
                                {money(m.amount, 0)} <small>{currency}</small>
                              </span>
                            </div>
                            <div className="db-mix-bar" aria-hidden="true">
                              <span style={{ width: `${m.share}%` }} />
                            </div>
                            <div className="db-mix-meta">
                              {m.share.toFixed(0)}% · {m.count} {m.count === 1 ? "sale" : "sales"}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </section>
          </div>

          <div className="db-row db-row--three">
            <section className="ui-card db-card">
              <header className="db-card-head">
                <div>
                  <h3>Tank levels</h3>
                  <p>Lowest first · sold {periodInfo.label.toLowerCase()}</p>
                </div>
                <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => setActiveTab("inventory")}>
                  Inventory <ArrowRight size={14} />
                </button>
              </header>
              {tanks.length === 0 ? (
                <p className="db-empty">No products yet. Add one in Inventory.</p>
              ) : (
                <ul className="db-tanks">
                  {tanks.map((t) => (
                    <li
                      key={t.id}
                      className={`db-tank${t.isLow ? " is-low" : ""}`}
                      style={{ "--tank-color": t.color || "#0d9488", "--tank-level": `${Math.max(t.level, 3)}%` }}
                    >
                      <div
                        className="db-tank-vessel"
                        role="img"
                        aria-label={`${amharicName(t)}: ${liters(t.stock)} liters, ${t.level.toFixed(0)}% full`}
                      >
                        <span className="db-tank-liquid" />
                        <span className="db-tank-pct">{t.level.toFixed(0)}%</span>
                      </div>
                      <div className="db-tank-info">
                        <span className="db-tank-name" title={amharicName(t)}>
                          {amharicName(t)}
                        </span>
                        <span className="db-tank-stock">
                          {liters(t.stock)} <small>L</small>
                        </span>
                        {t.isLow ? (
                          <span className="ui-badge ui-badge--amber">
                            <AlertTriangle size={11} /> Low
                          </span>
                        ) : (
                          <span className="db-tank-meta">{t.sold > 0 ? `${liters(t.sold)} L sold` : "No sales"}</span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="ui-card db-card">
              <header className="db-card-head">
                <div>
                  <h3>Recent activity</h3>
                  <p>Latest sales and expenses</p>
                </div>
                <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => setActiveTab("history")}>
                  History <ArrowRight size={14} />
                </button>
              </header>
              {activity.length === 0 ? (
                <p className="db-empty">Nothing recorded yet. Your first sale will show up here.</p>
              ) : (
                <ul className="db-activity">
                  {activity.map(({ kind, data }) =>
                    kind === "sale" ? (
                      <li key={`s-${data.id}`}>
                        <button type="button" className="db-activity-row" onClick={() => setActiveReceipt?.(data)}>
                          <span className="db-activity-icon is-sale">
                            <ReceiptText size={15} />
                          </span>
                          <span className="db-activity-main">
                            <span className="db-activity-title">{data.customerName || "Walk-in customer"}</span>
                            <span className="db-activity-sub">
                              {liters(saleLiters(data))} L · {data.paymentMethod || "Cash"} · {describeDate(data.date)}
                            </span>
                          </span>
                          <span className="db-activity-amount is-in">+{money(data.total)}</span>
                        </button>
                      </li>
                    ) : (
                      <li key={`e-${data.id}`}>
                        <div className="db-activity-row">
                          <span className="db-activity-icon is-expense">
                            <Wallet size={15} />
                          </span>
                          <span className="db-activity-main">
                            <span className="db-activity-title">{data.title || data.description || "Expense"}</span>
                            <span className="db-activity-sub">
                              {data.category || "Expense"} · {describeDate(data.date)}
                            </span>
                          </span>
                          <span className="db-activity-amount is-out">−{money(data.amount)}</span>
                        </div>
                      </li>
                    )
                  )}
                </ul>
              )}
            </section>

            <CashDrawerCard todaySales={todaySales} todayExpenses={todayExpenses} currency={currency} />
          </div>

          <div className="db-row db-row--tools">

            <section className={`ui-card db-card db-planner${showPlanner ? " is-open" : ""}`}>
              <button
                type="button"
                className="db-planner-toggle"
                aria-expanded={showPlanner}
                onClick={() => setShowPlanner((open) => !open)}
              >
                <span className="stat-card-icon" style={{ "--kpi-color": "var(--accent-purple)" }}>
                  <FlaskConical size={18} />
                </span>
                <span className="db-planner-text">
                  <strong>Production planner</strong>
                  <span>Mix a new batch, refill a tank and log the chemical cost</span>
                </span>
                <ChevronDown size={18} className="db-planner-chevron" />
              </button>
              {showPlanner && (
                <div className="db-planner-body">
                  <BatchProductionWidget
                    products={products}
                    currency={currency}
                    onRestockLiters={handleRestockLiters}
                    onAddExpense={handleAddExpense}
                  />
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
