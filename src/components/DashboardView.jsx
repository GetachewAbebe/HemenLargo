import React, { useMemo, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  ChevronDown,
  Droplets,
  FlaskConical,
  LayoutDashboard,
  ReceiptText,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { useApp } from "../context";
import { useNow } from "../hooks/useNow";
import { formatShopDate, formatShopTime, formatSignedAmount } from "../services/formatters";
import {
  PERIODS,
  buildSalesSeries,
  dailyLiters,
  filterByWindow,
  getPeriodRange,
  paymentMix,
  percentChange,
  productTotals,
  summarize,
  tankDaysLeft,
} from "../services/dashboardStats";
import AnalyticsView from "./AnalyticsView";
import StatCard from "./common/StatCard";
import PaymentMixCard from "./dashboard/PaymentMixCard";
import ProductsCard from "./dashboard/ProductsCard";
import RecentActivityCard from "./dashboard/RecentActivityCard";
import RevenueChart from "./dashboard/RevenueChart";
import CashDrawerCard from "./dashboard/CashDrawerCard";
import BatchProductionWidget from "./dashboard/BatchProductionWidget";

const EMPTY_ARR = [];
// Profit is a monthly result: Today and 7 days show the month so far.
const PROFIT = {
  month: { label: "Profit this month", compare: "last month" },
  all: { label: "Profit all time", compare: null },
};
// Ends the card titles, so it is always clear which days the numbers cover.
const CARD_PERIOD = { today: "today", week: "in 7 days", month: "this month", all: "all time" };
// The chart never goes below one bar per day, so "Today" shows the week it belongs to.
const CHART = {
  today: { series: "week", title: "Sales per day", text: "Last 7 days" },
  week: { series: "week", title: "Sales per day", text: "Last 7 days" },
  month: { series: "month", title: "Sales per day", text: "This month" },
  all: { series: "all", title: "Sales per month", text: "Up to the last 12 months" },
};

const money = (value, digits = 2) =>
  (Number(value) || 0).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

const liters = (value) => (Number(value) || 0).toLocaleString("en-US", { maximumFractionDigits: 1 });

const summarizePrevious = (sales, expenses, range) =>
  range
    ? summarize(filterByWindow(sales, range.prevStart, range.prevEnd), filterByWindow(expenses, range.prevStart, range.prevEnd))
    : null;

function Delta({ current, previous, compare, invert = false }) {
  const change = percentChange(current, previous);
  if (!compare) return <span className="stat-card-delta is-flat">All records</span>;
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
  const [period, setPeriod] = useState("month");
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
  const previous = useMemo(() => summarizePrevious(sales, expenses, range), [sales, expenses, range]);

  const profitPeriod = period === "all" ? "all" : "month";
  const profitInfo = PROFIT[profitPeriod];
  const outcome = useMemo(() => {
    const window = getPeriodRange(profitPeriod, now, calendarSystem);
    return {
      current: window
        ? summarize(filterByWindow(sales, window.start, window.end), filterByWindow(expenses, window.start, window.end))
        : summarize(sales, expenses),
      previous: summarizePrevious(sales, expenses, window),
    };
  }, [sales, expenses, profitPeriod, now, calendarSystem]);

  const chart = CHART[period];
  const series = useMemo(
    () => buildSalesSeries(sales, chart.series, now, calendarSystem),
    [sales, chart, now, calendarSystem]
  );
  const chartTotal = series.reduce((sum, bucket) => sum + bucket.revenue, 0);
  const mix = useMemo(() => paymentMix(periodSales), [periodSales]);

  const today = useMemo(() => getPeriodRange("today", now, calendarSystem), [now, calendarSystem]);
  const todaySales = useMemo(() => filterByWindow(sales, today.start, today.end), [sales, today]);
  const todayExpenses = useMemo(() => filterByWindow(expenses, today.start, today.end), [expenses, today]);

  const productRows = useMemo(
    () =>
      products.map((product) => ({
        product,
        sold: productTotals(periodSales, product),
        daysLeft: tankDaysLeft(product.stockLiters, dailyLiters(sales, product, now, 14, calendarSystem)),
      })),
    [products, periodSales, sales, now, calendarSystem]
  );
  const litersInTanks = products.reduce((sum, p) => sum + (Number(p.stockLiters) || 0), 0);

  const compare = periodInfo.compare;
  const periodLabel = periodInfo.label.toLowerCase();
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
          label={`Total sales ${CARD_PERIOD[period]}`}
          value={money(current.revenue)}
          unit={currency}
          sub={`${current.count} ${current.count === 1 ? "sale" : "sales"} · avg ${money(avgSale, 0)}`}
          footer={<Delta current={current.revenue} previous={prev.revenue} compare={compare} />}
        />
        <StatCard
          icon={ReceiptText}
          tone="var(--accent-rose)"
          label={`Expenses ${CARD_PERIOD[period]}`}
          value={money(current.expenses)}
          unit={currency}
          sub={`${periodExpenses.length} ${periodExpenses.length === 1 ? "expense" : "expenses"}`}
          footer={<Delta current={current.expenses} previous={prev.expenses} compare={compare} invert />}
        />
        <StatCard
          icon={Droplets}
          tone="var(--accent-cyan)"
          label={`Liters sold ${CARD_PERIOD[period]}`}
          value={liters(current.liters)}
          unit="L"
          sub={`${liters(litersInTanks)} L left in tanks`}
          footer={<Delta current={current.liters} previous={prev.liters} compare={compare} />}
        />
        <StatCard
          icon={TrendingUp}
          tone={outcome.current.profit < 0 ? "var(--accent-rose)" : "var(--accent-emerald)"}
          label={profitInfo.label}
          value={formatSignedAmount(outcome.current.profit)}
          unit={currency}
          sub={`${money(outcome.current.revenue, 0)} sold − ${money(outcome.current.expenses, 0)} spent`}
          footer={
            <Delta current={outcome.current.profit} previous={outcome.previous?.profit} compare={profitInfo.compare} />
          }
        />
      </div>

      {view === "report" ? (
        <AnalyticsView
          sales={periodSales}
          expenses={periodExpenses}
          allSales={sales}
          allExpenses={expenses}
          products={products}
          periodLabel={periodInfo.label}
          currency={currency}
          now={now}
          calendarSystem={calendarSystem}
        />
      ) : (
        <>
          <div className="db-row db-row--today">
            <ProductsCard
              rows={productRows}
              periodLabel={periodLabel}
              currency={currency}
              onOpenInventory={() => setActiveTab("inventory")}
            />
            <CashDrawerCard todaySales={todaySales} todayExpenses={todayExpenses} currency={currency} />
          </div>

          <div className="db-row db-row--trends">
            <section className="ui-card db-card">
              <header className="db-card-head">
                <div>
                  <h3>{chart.title}</h3>
                  <p>{chart.text}</p>
                </div>
                <div className="db-card-figure">
                  {money(chartTotal, 0)} <small>{currency}</small>
                </div>
              </header>
              <RevenueChart data={series} currency={currency} />
            </section>
            <PaymentMixCard
              mix={mix}
              periodLabel={periodLabel}
              currency={currency}
              onRecordSale={() => setActiveTab("sales")}
            />
            <RecentActivityCard
              sales={sales}
              expenses={expenses}
              describeDate={describeDate}
              onSelectReceipt={setActiveReceipt}
              onOpenHistory={() => setActiveTab("history")}
            />
          </div>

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
        </>
      )}
    </div>
  );
}
