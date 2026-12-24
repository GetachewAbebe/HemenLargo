import React from "react";
import { Banknote, HandCoins, Landmark, Smartphone } from "lucide-react";
import { soundFX } from "../../utils/audio";
import { getDateDaysAhead, getTodayDateStr } from "../../services/formatters";

const PAYMENT_METHODS = [
  { id: "Cash", label: "Cash", icon: Banknote },
  { id: "Telebirr", label: "Telebirr", icon: Smartphone },
  { id: "CBE Birr", label: "CBE Birr", icon: Landmark },
  { id: "Credit", label: "Credit", icon: HandCoins },
];

const QUICK_CASH = [50, 100, 200, 500, 1000];

const money = (value) => value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function PaymentSection({
  method,
  onMethodChange,
  total,
  currency,
  cashReceived,
  onCashReceivedChange,
  dueDate,
  onDueDateChange,
}) {
  const received = parseFloat(cashReceived) || 0;
  const hasReceived = received > 0;
  const short = hasReceived && received < total;
  const change = hasReceived ? received - total : 0;
  // Quick amounts that would actually cover the total.
  const quickAmounts = QUICK_CASH.filter((amount) => amount >= total).slice(0, 4);

  return (
    <section className="rg-section">
      <h4 className="rg-section-title">Payment</h4>
      <div className="rg-pay-methods" role="radiogroup" aria-label="Payment method">
        {PAYMENT_METHODS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={method === id}
            className={`rg-pay-method rg-pay-method--${id.replace(/\s+/g, "").toLowerCase()}${method === id ? " is-selected" : ""}`}
            onClick={() => {
              soundFX.playPop();
              onMethodChange(id);
            }}
          >
            <Icon size={17} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {method === "Cash" && (
        <div className="rg-cash animate-fade">
          <label className="rg-field">
            <span className="rg-label">Cash received</span>
            <div className="rg-money-input">
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="0.5"
                placeholder={total > 0 ? String(Math.ceil(total / 50) * 50) : "0"}
                value={cashReceived}
                onChange={(e) => onCashReceivedChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.preventDefault();
                }}
              />
              <span>{currency}</span>
            </div>
          </label>
          <div className="rg-chips">
            <button
              type="button"
              className="rg-chip"
              disabled={total <= 0}
              onClick={() => {
                soundFX.playCoin();
                onCashReceivedChange(String(Number(total.toFixed(2))));
              }}
            >
              Exact
            </button>
            {quickAmounts.map((amount) => (
              <button
                key={amount}
                type="button"
                className="rg-chip"
                onClick={() => {
                  soundFX.playCoin();
                  onCashReceivedChange(String(amount));
                }}
              >
                {amount}
              </button>
            ))}
          </div>
          {hasReceived && (
            <div className={`rg-change${short ? " is-short" : ""}`}>
              <span>{short ? "Still owed" : "Change to give"}</span>
              <strong>
                {money(Math.abs(change))} {currency}
              </strong>
            </div>
          )}
        </div>
      )}

      {method === "Credit" && (
        <div className="rg-credit animate-fade">
          <p className="rg-hint">
            The full amount is added to this customer&apos;s credit balance. A customer name is required.
          </p>
          <label className="rg-field">
            <span className="rg-label">Due date</span>
            <input
              type="date"
              min={getTodayDateStr()}
              value={dueDate}
              onChange={(e) => onDueDateChange(e.target.value)}
            />
          </label>
          <div className="rg-chips">
            {[7, 14, 30].map((days) => (
              <button
                key={days}
                type="button"
                className={`rg-chip${dueDate === getDateDaysAhead(days) ? " is-selected" : ""}`}
                onClick={() => onDueDateChange(getDateDaysAhead(days))}
              >
                {days} days
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
