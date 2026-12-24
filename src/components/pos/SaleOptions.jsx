import React, { useState } from "react";
import { ChevronDown } from "lucide-react";
import { soundFX } from "../../utils/audio";
import { formatShopDate, formatShopTime, localDateKey } from "../../services/formatters";
import { OWN_BOTTLE_DISCOUNT } from "../../constants/containers";

// Discount, receipt note and sale date: collapsed by default, but the summary line
// always says when something non-default is set, so nothing is applied unnoticed.
export default function SaleOptions({
  currency,
  calendarSystem,
  subtotal,
  discount,
  onDiscountChange,
  ownBottle,
  onOwnBottleToggle,
  note,
  onNoteChange,
  dateMode,
  onDateModeChange,
  customDate,
  onCustomDateChange,
  customTime,
  onCustomTimeChange,
  effectiveDate,
}) {
  const [open, setOpen] = useState(false);
  const summary = [];
  if (discount > 0) summary.push(`${discount} ${currency} off`);
  if (dateMode !== "today") summary.push(`Dated ${formatShopDate(effectiveDate, calendarSystem)}`);
  if (note) summary.push("Note");

  return (
    <section className={`rg-section rg-options${open ? " is-open" : ""}`}>
      <button
        type="button"
        className="rg-options-toggle"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="rg-section-title">Discount, note &amp; date</span>
        {summary.length > 0 && (
          <span className={`ui-badge ${dateMode !== "today" ? "ui-badge--amber" : "ui-badge--teal"}`}>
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

          <div className="rg-field">
            <span className="rg-label">Sale date</span>
            <div className="rg-segment" role="radiogroup" aria-label="Sale date">
              {[
                ["today", "Now"],
                ["yesterday", "Yesterday"],
                ["custom", "Pick date"],
              ].map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={dateMode === mode}
                  className={dateMode === mode ? "is-selected" : ""}
                  onClick={() => onDateModeChange(mode)}
                >
                  {label}
                </button>
              ))}
            </div>
            {dateMode === "custom" && (
              <div className="rg-date-inputs">
                <input
                  type="date"
                  max={localDateKey()}
                  value={customDate}
                  onChange={(e) => onCustomDateChange(e.target.value)}
                  aria-label="Sale date"
                />
                <input
                  type="time"
                  value={customTime}
                  onChange={(e) => onCustomTimeChange(e.target.value)}
                  aria-label="Sale time"
                />
              </div>
            )}
            {dateMode !== "today" && (
              <p className="rg-hint rg-hint--warn">
                This sale will be recorded on {formatShopDate(effectiveDate, calendarSystem)} at{" "}
                {formatShopTime(effectiveDate)}.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
