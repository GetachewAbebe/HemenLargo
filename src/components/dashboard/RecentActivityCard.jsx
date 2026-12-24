import React, { useMemo } from "react";
import { ArrowRight, ReceiptText, Wallet } from "lucide-react";
import { paymentLabel } from "../../constants/payments";
import { saleLiters } from "../../services/dashboardStats";

const LATEST_COUNT = 20;

const money = (value) =>
  (Number(value) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const liters = (value) => (Number(value) || 0).toLocaleString("en-US", { maximumFractionDigits: 1 });

/** The newest sales and expenses in one list. A sale opens its receipt. */
export default function RecentActivityCard({ sales, expenses, describeDate, onSelectReceipt, onOpenHistory }) {
  const activity = useMemo(() => {
    const items = [
      ...sales.map((s) => ({ kind: "sale", date: s.date, data: s })),
      ...expenses.map((e) => ({ kind: "expense", date: e.date, data: e })),
    ];
    return items.sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, LATEST_COUNT);
  }, [sales, expenses]);

  return (
    <section className="ui-card db-card">
      <header className="db-card-head">
        <div>
          <h3>Recent activity</h3>
          <p>Latest sales and expenses</p>
        </div>
        <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={onOpenHistory}>
          History <ArrowRight size={14} aria-hidden="true" />
        </button>
      </header>
      {activity.length === 0 ? (
        <p className="db-empty">Nothing recorded yet. Your first sale will show up here.</p>
      ) : (
        <ul className="db-activity">
          {activity.map(({ kind, data }) =>
            kind === "sale" ? (
              <li key={`s-${data.id}`}>
                <button type="button" className="db-activity-row" onClick={() => onSelectReceipt(data)}>
                  <span className="db-activity-icon is-sale">
                    <ReceiptText size={15} />
                  </span>
                  <span className="db-activity-main">
                    <span className="db-activity-title">{data.customerName || "Walk-in customer"}</span>
                    <span className="db-activity-sub">
                      {liters(saleLiters(data))} L · {paymentLabel(data.paymentMethod)} · {describeDate(data.date)}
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
  );
}
