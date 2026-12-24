import React, { useState } from "react";
import { Banknote, Check, Pencil, Smartphone, X } from "lucide-react";
import { soundFX } from "../../utils/audio";

const FLOAT_KEY = "sukie_cash_drawer_float";

const readFloat = () => {
  try {
    const saved = parseFloat(localStorage.getItem(FLOAT_KEY));
    return Number.isFinite(saved) ? saved : 500;
  } catch {
    return 500;
  }
};

const money = (value) => value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const sumBy = (items, predicate, field) =>
  items.filter(predicate).reduce((sum, item) => sum + (parseFloat(item[field]) || 0), 0);

/** Today's expected cash in the drawer: opening float + cash sales − cash expenses. */
export default function CashDrawerCard({ todaySales, todayExpenses, currency }) {
  const [openingFloat, setOpeningFloat] = useState(readFloat);
  const [draft, setDraft] = useState(null);

  const cashSales = sumBy(todaySales, (s) => s.paymentMethod === "Cash" || !s.paymentMethod, "total");
  const telebirr = sumBy(todaySales, (s) => s.paymentMethod === "Telebirr", "total");
  const cbe = sumBy(todaySales, (s) => s.paymentMethod === "CBE Birr", "total");
  const cashOut = sumBy(todayExpenses, (e) => !e.paymentMethod || e.paymentMethod === "Cash", "amount");
  const expected = openingFloat + cashSales - cashOut;

  const saveFloat = (event) => {
    event.preventDefault();
    const value = Math.max(0, parseFloat(draft) || 0);
    setOpeningFloat(value);
    try {
      localStorage.setItem(FLOAT_KEY, String(value));
    } catch {
      // Storage can be unavailable (private mode); the value still applies for this session.
    }
    setDraft(null);
    soundFX.playPop();
  };

  return (
    <section className="ui-card db-card db-drawer">
      <header className="db-card-head">
        <div>
          <h3>Cash drawer</h3>
          <p>What should be in the till right now</p>
        </div>
        <span className="ui-badge ui-badge--teal">Today</span>
      </header>

      <div className="db-drawer-body">
        <div className="db-drawer-hero">
          <span>Expected cash</span>
          <strong className={expected < 0 ? "is-loss" : ""}>
            {money(expected)} <small>{currency}</small>
          </strong>
        </div>

        <dl className="db-drawer-lines">
          <div>
            <dt>Opening float</dt>
            <dd>
              {draft === null ? (
                <>
                  {money(openingFloat)}
                  <button
                    type="button"
                    className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm"
                    onClick={() => setDraft(String(openingFloat))}
                    aria-label="Edit opening float"
                    title="Edit opening float"
                  >
                    <Pencil size={13} />
                  </button>
                </>
              ) : (
                <form className="db-drawer-edit" onSubmit={saveFloat}>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    aria-label="Opening float"
                    autoFocus
                  />
                  <button type="submit" className="ui-btn ui-btn--primary ui-btn--icon ui-btn--sm" aria-label="Save float">
                    <Check size={14} />
                  </button>
                  <button
                    type="button"
                    className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm"
                    onClick={() => setDraft(null)}
                    aria-label="Cancel"
                  >
                    <X size={14} />
                  </button>
                </form>
              )}
            </dd>
          </div>
          <div>
            <dt>+ Cash sales</dt>
            <dd className="is-profit">{money(cashSales)}</dd>
          </div>
          <div>
            <dt>− Cash expenses</dt>
            <dd className="is-loss">{money(cashOut)}</dd>
          </div>
        </dl>

        <div className="db-drawer-digital">
          <div>
            <Smartphone size={15} />
            <span>Telebirr</span>
            <strong>{money(telebirr)}</strong>
          </div>
          <div>
            <Banknote size={15} />
            <span>CBE Birr</span>
            <strong>{money(cbe)}</strong>
          </div>
        </div>
      </div>
    </section>
  );
}
