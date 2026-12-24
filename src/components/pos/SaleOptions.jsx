import React, { useState } from "react";
import { ChevronDown } from "lucide-react";
import { soundFX } from "../../utils/audio";
import { OWN_BOTTLE_DISCOUNT } from "../../constants/containers";

// Discount and receipt note: collapsed by default, but the summary line
// always says when something non-default is set, so nothing is applied unnoticed.
export default function SaleOptions({
  currency,
  subtotal,
  discount,
  onDiscountChange,
  ownBottle,
  onOwnBottleToggle,
  note,
  onNoteChange,
}) {
  const [open, setOpen] = useState(false);
  const summary = [];
  if (discount > 0) summary.push(`${discount} ${currency} off`);
  if (note) summary.push("Note");

  return (
    <section className={`rg-section rg-options${open ? " is-open" : ""}`}>
      <button
        type="button"
        className="rg-options-toggle"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="rg-section-title">Discount &amp; note</span>
        {summary.length > 0 && (
          <span className="ui-badge ui-badge--teal">
            {summary.join(" · ")}
          </span>
        )}
        <ChevronDown size={16} className="rg-options-chevron" aria-hidden="true" />
      </button>

      {open && (
        <div className="rg-options-body animate-fade">
          <div className="rg-field">
            <div className="rg-label-row">
              <span className="rg-label">Discount</span>
              <button
                type="button"
                className={`rg-chip${ownBottle ? " is-selected" : ""}`}
                onClick={() => {
                  soundFX.playPop();
                  onOwnBottleToggle();
                }}
                title={`Customer brought their own bottle: ${OWN_BOTTLE_DISCOUNT} ${currency} off`}
              >
                Own bottle −{OWN_BOTTLE_DISCOUNT}
              </button>
            </div>
            <div className="rg-money-input">
              <input
                type="number"
                inputMode="decimal"
                min="0"
                max={subtotal > 0 ? subtotal : undefined}
                step="5"
                placeholder="0"
                value={discount || ""}
                onChange={(e) => {
                  const value = Math.max(0, parseFloat(e.target.value) || 0);
                  onDiscountChange(subtotal > 0 ? Math.min(value, subtotal) : value);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.preventDefault();
                }}
              />
              <span>{currency}</span>
            </div>
          </div>

          <label className="rg-field">
            <span className="rg-label">Receipt note</span>
            <input
              type="text"
              placeholder="Optional"
              value={note}
              onChange={(e) => onNoteChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
            />
          </label>

        </div>
      )}
    </section>
  );
}
