import React, { useMemo } from "react";
import { monthlyOutcomes, productTotals, summarize } from "../services/dashboardStats";
import { categoryInfo, normalizeExpenseCategory } from "./expenses/expenseCategories";
import { amharicName } from "../utils/productName";

const money = (value, digits = 2) =>
  (Number(value) || 0).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const signed = (value) => `${value < 0 ? "−" : ""}${money(Math.abs(value))}`;

/**
 * Sales minus expenses: for the selected period, then month by month.
 *   sales, expenses: the period's records · allSales, allExpenses: everything, for the months
 */
export default function AnalyticsView({
  sales,
  expenses,
  allSales,
  allExpenses,
  products,
  periodLabel,
  currency,
  now,
  calendarSystem,
}) {
  const totals = useMemo(() => summarize(sales, expenses), [sales, expenses]);
  const months = useMemo(
    () => monthlyOutcomes(allSales, allExpenses, now, calendarSystem),
    [allSales, allExpenses, now, calendarSystem],
  );

  const expenseLines = useMemo(() => {
    const byCategory = new Map();
    expenses.forEach((e) => {
      const category = normalizeExpenseCategory(e.category);
      byCategory.set(category, (byCategory.get(category) || 0) + (parseFloat(e.amount) || 0));
    });
    return [...byCategory.entries()].sort((a, b) => b[1] - a[1]);
  }, [expenses]);

  const productLines = useMemo(
    () => products.map((product) => ({ product, sold: productTotals(sales, product) })),
    [products, sales],
  );

  return (
    <div className="fr-page animate-fade">
      <section className="ui-card db-card">
        <header className="db-card-head">
          <div>
            <h3>Sales and expenses</h3>
            <p>
              {periodLabel} · {totals.count} {totals.count === 1 ? "sale" : "sales"}
            </p>
          </div>
        </header>
        <dl className="fr-statement">
          {productLines.map(({ product, sold }) => (
            <div key={product.id}>
              <dt>
                {amharicName(product)} · {money(sold.liters, 1)} L
              </dt>
              <dd>{money(sold.revenue)}</dd>
            </div>
          ))}
          <div className="is-total">
            <dt>Total sales</dt>
            <dd className="is-plus">{money(totals.revenue)}</dd>
          </div>
          {expenseLines.map(([category, amount]) => (
            <div key={category}>
              <dt>{categoryInfo(category).label}</dt>
              <dd>−{money(amount)}</dd>
            </div>
          ))}
          <div className="is-total">
            <dt>Total expenses</dt>
            <dd className="is-minus">−{money(totals.expenses)}</dd>
          </div>
          <div className="is-grand">
            <dt>{totals.profit < 0 ? "Loss" : "Profit"}</dt>
            <dd className={totals.profit < 0 ? "is-minus" : "is-plus"}>
              {signed(totals.profit)} <small>{currency}</small>
            </dd>
          </div>
        </dl>
      </section>

      <section className="ui-card sh-table-card">
        <header className="db-card-head fr-table-head">
          <div>
            <h3>Month by month</h3>
            <p>Profit = total sales − all expenses</p>
          </div>
        </header>
        {months.length === 0 ? (
          <p className="db-empty">Nothing recorded yet.</p>
        ) : (
          <table className="sh-table fr-months">
            <thead>
              <tr>
                <th>Month</th>
                <th className="num">Sales</th>
                <th className="num">Expenses</th>
                <th className="num">Profit</th>
              </tr>
            </thead>
            <tbody>
              {months.map((month) => (
                <tr key={month.key} className="sh-row is-static">
                  <td>
                    <span className="sh-customer">{month.label}</span>
                    {month.isCurrent && <span className="sh-sub">So far</span>}
                  </td>
                  <td className="num">{money(month.revenue)}</td>
                  <td className="num">{money(month.expenses)}</td>
                  <td className={`num sh-total ${month.profit < 0 ? "profit-loss" : "sh-profit"}`}>{signed(month.profit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
