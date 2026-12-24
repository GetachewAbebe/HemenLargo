import React from "react";
import { paymentLabel } from "../../constants/payments";
import { Banknote, CreditCard, Landmark, Smartphone, Wallet } from "lucide-react";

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

/** How customers paid in the period. `mix` comes from paymentMix(). */
export default function PaymentMixCard({ mix, periodLabel, currency, onRecordSale }) {
  const hasPayments = mix.some((m) => m.amount > 0);

  return (
    <section className="ui-card db-card">
      <header className="db-card-head">
        <div>
          <h3>Payments</h3>
          <p>How customers paid, {periodLabel}</p>
        </div>
      </header>
      {!hasPayments ? (
        <div className="db-empty-state">
          <span className="db-empty-icon" aria-hidden="true">
            <Banknote size={22} />
          </span>
          <strong>No payments {periodLabel}</strong>
          <span>Cash, Telebirr and CBE totals show up here after the first sale.</span>
          <button
            type="button"
            className="ui-btn ui-btn--primary ui-btn--sm"
            onClick={onRecordSale}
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
                title={`${paymentLabel(m.method)} ${m.share.toFixed(0)}%`}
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
                      <span className="db-mix-name">{paymentLabel(m.method)}</span>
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
  );
}
