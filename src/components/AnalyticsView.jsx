import React, { useMemo } from "react";
import { useApp } from "../context";
import { summarize } from "../services/dashboardStats";
import { isStockPurchase, normalizeExpenseCategory } from "./expenses/expenseCategories";
import { amharicName } from "../utils/productName";

const EMPTY_ARR = [];

const money = (value, digits = 2) =>
  (Number(value) || 0).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Profit & loss for the sales and expenses passed in (the dashboard's selected period). */
export default function AnalyticsView(props) {
  const context = useApp();
  const sales = props.sales ?? context.sales ?? EMPTY_ARR;
  const expenses = props.expenses ?? context.expenses ?? EMPTY_ARR;
  const products = props.products ?? context.products ?? EMPTY_ARR;
  const currency = props.currency ?? context.currency ?? "ETB";

  const report = useMemo(() => {
    const { revenue, profit: gross, operatingExpenses: spent, stockPurchases, net } = summarize(sales, expenses);
    const discounts = sales.reduce((sum, s) => sum + (Number(s.discount) || 0), 0);
    const cogs = revenue - gross;

    const byCategory = new Map();
    expenses.filter((e) => !isStockPurchase(e)).forEach((e) => {
      const cat = normalizeExpenseCategory(e.category);
      byCategory.set(cat, (byCategory.get(cat) || 0) + (parseFloat(e.amount) || 0));
    });
    const expenseLines = [...byCategory.entries()].sort((a, b) => b[1] - a[1]);

    const productMap = new Map();
    sales.forEach((s) =>
      (s.items || []).forEach((item) => {
        const key = amharicName(item);
        const row = productMap.get(key) || { name: key, color: item.color || "#0d9488", liters: 0, revenue: 0, cost: 0 };
        const liters = Number(item.liters) || 0;
        row.liters += liters;
        row.revenue += Number(item.totalPrice) || 0;
        row.cost += Number(item.totalCost ?? liters * (Number(item.costPerLiter) || 0)) || 0;
        productMap.set(key, row);
      })
    );
    const productRows = [...productMap.values()].sort((a, b) => b.revenue - a.revenue);
    const liters = productRows.reduce((sum, p) => sum + p.liters, 0);

    return {
      revenue,
      gross,
      cogs,
      discounts,
      expenseLines,
      spent,
      stockPurchases,
      net,
      productRows,
      liters,
      count: sales.length,
      stockCost: products.reduce((sum, p) => sum + (Number(p.stockLiters) || 0) * (Number(p.costPerLiter) || 0), 0),
      stockRetail: products.reduce((sum, p) => sum + (Number(p.stockLiters) || 0) * (Number(p.pricePerLiter) || 0), 0),
    };
  }, [sales, expenses, products]);

  const pct = (value) => (report.revenue > 0 ? (value / report.revenue) * 100 : 0);
  // Bar widths share one scale; the legend shows each part as a share of revenue,
  // so a loss shows as expenses above 100% minus cost and a negative net share.
  const split = [
    { label: "Cost of soap sold", value: Math.max(0, report.cogs), color: "#94a3b8" },
    { label: "Expenses", value: report.spent, color: "var(--accent-rose)" },
    { label: report.net < 0 ? "Loss" : "Net profit", value: report.net, bar: Math.max(0, report.net), color: report.net < 0 ? "var(--accent-amber)" : "var(--accent-emerald)" },
  ];
  const barTotal = Math.max(report.revenue, Math.max(0, report.cogs) + report.spent) || 1;
  const maxProductRevenue = report.productRows[0]?.revenue || 1;

  return (
    <div className="fr-page animate-fade">
      <div className="fr-row">
        <section className="ui-card db-card">
          <header className="db-card-head">
            <div>
              <h3>Profit &amp; loss</h3>
              <p>
                {report.count} {report.count === 1 ? "sale" : "sales"} · {money(report.liters, 1)} L sold
              </p>
            </div>
          </header>

          {report.revenue > 0 && (
            <div className="fr-split">
              <div className="fr-split-bar" role="img" aria-label="Where each birr of revenue went">
                {split.map((part) => {
                  const width = ((part.bar ?? part.value) / barTotal) * 100;
                  return width > 0 ? (
                    <span key={part.label} style={{ width: `${width}%`, background: part.color }} title={part.label} />
                  ) : null;
                })}
              </div>
              <div className="ex-split-legend">
                {split.map((part) => (
                  <span key={part.label}>
                    <i style={{ background: part.color }} aria-hidden="true" />
                    {part.label} <strong>{Math.abs(pct(part.value)).toFixed(0)}%</strong>
                  </span>
                ))}
              </div>
            </div>
          )}

          <dl className="fr-statement">
            <div>
              <dt>Sales revenue</dt>
              <dd>{money(report.revenue)}</dd>
            </div>
            {report.discounts > 0 && (
              <div className="is-sub">
                <dt>after {money(report.discounts)} in discounts</dt>
                <dd />
              </div>
            )}
            <div>
              <dt>Cost of soap sold</dt>
              <dd className="is-minus">−{money(report.cogs)}</dd>
            </div>
            <div className="is-total">
              <dt>Gross profit</dt>
              <dd className={report.gross < 0 ? "is-minus" : "is-plus"}>{money(report.gross)}</dd>
            </div>
            {report.expenseLines.length === 0 ? (
              <div>
                <dt>Expenses</dt>
                <dd>0.00</dd>
              </div>
            ) : (
              report.expenseLines.map(([cat, value]) => (
                <div key={cat}>
                  <dt>{cat}</dt>
                  <dd className="is-minus">−{money(value)}</dd>
                </div>
              ))
            )}
            {report.stockPurchases > 0 && (
              <div className="is-sub">
                <dt>{money(report.stockPurchases)} of chemicals bought is already in the cost of soap</dt>
                <dd />
              </div>
            )}
            <div className="is-grand">
              <dt>Net profit</dt>
              <dd className={report.net < 0 ? "is-minus" : "is-plus"}>
                {money(report.net)} <small>{currency}</small>
              </dd>
            </div>
          </dl>
        </section>

        <section className="ui-card db-card">
          <header className="db-card-head">
            <div>
              <h3>Key numbers</h3>
              <p>For this period, plus your stock today</p>
            </div>
          </header>
          <dl className="fr-facts">
            <div>
              <dt>Gross margin</dt>
              <dd>{pct(report.gross).toFixed(1)}%</dd>
            </div>
            <div>
              <dt>Net margin</dt>
              <dd className={report.net < 0 ? "is-minus" : ""}>{pct(report.net).toFixed(1)}%</dd>
            </div>
            <div>
              <dt>Average sale</dt>
              <dd>{money(report.count ? report.revenue / report.count : 0)}</dd>
            </div>
            <div>
              <dt>Average price / L</dt>
              <dd>{money(report.liters ? report.revenue / report.liters : 0)}</dd>
            </div>
            <div>
              <dt>Stock at cost</dt>
              <dd>{money(report.stockCost, 0)}</dd>
            </div>
            <div>
              <dt>Stock at retail</dt>
              <dd>{money(report.stockRetail, 0)}</dd>
            </div>
          </dl>
          <p className="fr-note">Amounts in {currency}.</p>
        </section>
      </div>

      <section className="ui-card sh-table-card">
        <header className="db-card-head fr-table-head">
          <div>
            <h3>Products</h3>
            <p>Best sellers first</p>
          </div>
        </header>
        {report.productRows.length === 0 ? (
          <p className="db-empty">No sales in this period.</p>
        ) : (
          <table className="sh-table">
            <thead>
              <tr>
                <th>Product</th>
                <th className="num">Liters</th>
                <th className="num">Revenue</th>
                <th className="fr-share-col" aria-label="Share of revenue" />
                <th className="num">Profit</th>
                <th className="num">Margin</th>
              </tr>
            </thead>
            <tbody>
              {report.productRows.map((p) => {
                const profit = p.revenue - p.cost;
                return (
                  <tr key={p.name} className="sh-row is-static">
                    <td>
                      <span className="sh-item">
                        <i style={{ background: p.color }} aria-hidden="true" />
                        <span className="sh-customer">{p.name}</span>
                      </span>
                    </td>
                    <td className="num">{money(p.liters, 1)}</td>
                    <td className="num sh-total">{money(p.revenue)}</td>
                    <td className="fr-share-col">
                      <span className="fr-share">
                        <span style={{ width: `${(p.revenue / maxProductRevenue) * 100}%`, background: p.color }} />
                      </span>
                    </td>
                    <td className={`num ${profit < 0 ? "profit-loss" : "sh-profit"}`}>{money(profit)}</td>
                    <td className="num">{p.revenue > 0 ? ((profit / p.revenue) * 100).toFixed(0) : 0}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
