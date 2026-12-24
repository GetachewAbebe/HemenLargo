import React, { useMemo } from "react";
import { ArrowRight, ReceiptText } from "lucide-react";
import { filterByWindow, getPeriodRange, paymentMix, summarize } from "../../services/dashboardStats";
import { formatShopDate, formatShopTime } from "../../services/formatters";
import { paymentLabel } from "../../constants/payments";
import { amharicName } from "../../utils/productName";

const LATEST_COUNT = 20;

const money = (value) =>
  (Number(value) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const liters = (value) => (Number(value) || 0).toLocaleString("en-US", { maximumFractionDigits: 1 });

/** Below the sale form: today's totals and the latest receipts. */
export default function SalesOverview({ sales, products, currency, calendarSystem, now, onSelectReceipt, onOpenHistory }) {
  const { today, totals, byProduct, payments } = useMemo(() => {
    const range = getPeriodRange("today", now, calendarSystem);
    const todaySales = filterByWindow(sales, range.start, range.end);
    const items = todaySales.flatMap((sale) => sale.items || []);
    return {
      today: range,
      totals: summarize(todaySales),
      byProduct: products.map((product) => {
        const name = amharicName(product);
        const sold = items.filter((item) => item.productId === product.id || amharicName(item) === name);
        return {
          id: product.id,
          name,
          color: product.color || "#0d9488",
          liters: sold.reduce((sum, item) => sum + (Number(item.liters) || 0), 0),
        };
      }),
      payments: paymentMix(todaySales),
    };
  }, [sales, products, calendarSystem, now]);

  const latest = useMemo(
    () => [...sales].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, LATEST_COUNT),
    [sales],
  );

  const when = (value) => {
    const date = new Date(value);
    const isToday = date >= today.start && date < today.end;
    return isToday ? formatShopTime(value) : `${formatShopDate(value, calendarSystem)} · ${formatShopTime(value)}`;
  };

  return (
    <div className="rg-overview">
      <section className="ui-card db-card" aria-label="Today's sales">
        <header className="db-card-head">
          <div>
            <h3>Today</h3>
            <p>
              {totals.count} {totals.count === 1 ? "sale" : "sales"} · {liters(totals.liters)} L
            </p>
          </div>
          <div className="db-card-figure">
            {money(totals.revenue)} <small>{currency}</small>
          </div>
        </header>
        <ul className="rg-today-products">
          {byProduct.map((product) => (
            <li key={product.id} style={{ "--tile-color": product.color }}>
              <span>
                <i aria-hidden="true" />
                {product.name}
              </span>
              <strong>
                {liters(product.liters)} <small>L sold</small>
              </strong>
            </li>
          ))}
        </ul>
        <dl className="rg-today-payments">
          {payments.map((payment) => (
            <div key={payment.method}>
              <dt>{paymentLabel(payment.method)}</dt>
              <dd>{money(payment.amount)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="ui-card db-card" aria-label="Latest sales">
        <header className="db-card-head">
          <div>
            <h3>Latest sales</h3>
            <p>Tap a sale to open its receipt</p>
          </div>
          <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={onOpenHistory}>
            Sales history <ArrowRight size={14} aria-hidden="true" />
          </button>
        </header>
        {latest.length === 0 ? (
          <p className="db-empty">No sales yet. Completed sales show up here.</p>
        ) : (
          <ul className="db-activity rg-latest">
            {latest.map((sale) => (
              <li key={sale.id}>
                <button type="button" className="db-activity-row" onClick={() => onSelectReceipt(sale)}>
                  <span className="db-activity-icon is-sale" aria-hidden="true">
                    <ReceiptText size={15} />
                  </span>
                  <span className="db-activity-main">
                    <span className="db-activity-title">
                      {(sale.items || []).map((item) => `${liters(item.liters)} L ${amharicName(item)}`).join(" + ")}
                    </span>
                    <span className="db-activity-sub">
                      {sale.customerName || "Walk-in Customer"} · {paymentLabel(sale.paymentMethod)} · {when(sale.date)}
                    </span>
                  </span>
                  <span className="db-activity-amount is-in">{money(sale.total)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
