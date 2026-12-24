import React, { useMemo, useState } from "react";
import { Pencil, Plus, TriangleAlert, X } from "lucide-react";
import Modal from "../common/Modal";
import { applySaleEditToStock, buildSaleLine, calculateCartTotals } from "../../services/saleService";
import { formatSignedAmount, localDateKey } from "../../services/formatters";
import EthDatePicker from "../common/EthDatePicker";
import { amharicName } from "../../utils/productName";

const WALK_IN = "Walk-in Customer";
const PAYMENT_METHODS = ["Cash", "Telebirr", "CBE Birr"];

const money = (value) =>
  (Number(value) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const timeKey = (date) => {
  const d = new Date(date);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

let lineCounter = 0;
const newLineKey = () => `line-${(lineCounter += 1)}`;

const linesFrom = (sale) =>
  (sale.items || []).map((item) => ({
    key: newLineKey(),
    productId: item.productId,
    liters: String(item.liters ?? ""),
    original: item,
  }));

// An unchanged line keeps the price it was sold at; a changed one uses today's price.
const itemFor = (line, products) => {
  const liters = parseFloat(line.liters);
  if (!Number.isFinite(liters) || liters <= 0) return null;
  const original = line.original;
  if (original && original.productId === line.productId && Number(original.liters) === liters) return original;
  const product = products.find((p) => p.id === line.productId);
  return product ? buildSaleLine(product, liters) : null;
};

function buildUpdatedSale(sale, form, items, totals) {
  const dateChanged = form.date !== localDateKey(sale.date) || form.time !== timeKey(sale.date);
  let date = sale.date;
  if (dateChanged && form.date) {
    const [year, month, day] = form.date.split("-").map(Number);
    const [hours, minutes] = (form.time || "00:00").split(":").map(Number);
    date = new Date(year, month - 1, day, hours || 0, minutes || 0).toISOString();
  }
  return {
    ...sale,
    date,
    customerName: form.customerName.trim() || WALK_IN,
    customerPhone: form.customerPhone.trim() || "N/A",
    paymentMethod: form.paymentMethod,
    items,
    subtotal: totals.grossSubtotal,
    discount: Number(form.discount) || 0,
    total: totals.finalTotal,
    profit: totals.estimatedProfit,
    totalLiters: totals.totalLiters,
    // The original cash and change no longer match an edited total.
    cashTendered: null,
    changeDue: null,
    note: form.note,
  };
}

/** Owner-only: correct a recorded sale. Mount with a `key` per sale so the form starts fresh. */
export default function EditSaleModal({ sale, products, currency = "ETB", onSave, onClose }) {
  const [lines, setLines] = useState(() => linesFrom(sale));
  const [form, setForm] = useState(() => ({
    customerName: sale.customerName === WALK_IN ? "" : sale.customerName || "",
    customerPhone: sale.customerPhone === "N/A" ? "" : sale.customerPhone || "",
    paymentMethod: sale.paymentMethod || "Cash",
    date: localDateKey(sale.date),
    time: timeKey(sale.date),
    discount: String(sale.discount || ""),
    note: sale.note && sale.note !== "Standard counter refill" ? sale.note : "",
  }));
  const set = (patch) => setForm((current) => ({ ...current, ...patch }));

  const items = useMemo(() => lines.map((line) => itemFor(line, products)), [lines, products]);
  const validItems = items.filter(Boolean);
  const hasInvalidLine = items.some((item) => item === null);
  const totals = calculateCartTotals(validItems, form.discount);
  const stockCheck = applySaleEditToStock(products, sale.items, validItems);
  const repriced = items.some((item, i) => item && item !== lines[i].original);

  const error = hasInvalidLine
    ? "Every line needs a product and liters above 0."
    : validItems.length === 0
      ? "A sale needs at least one line."
      : stockCheck.error || "";

  const updateLine = (key, patch) =>
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));

  const productOptions = (line) => {
    const options = products.map((p) => ({ id: p.id, name: amharicName(p) }));
    if (!options.some((o) => o.id === line.productId) && line.original) {
      options.unshift({ id: line.productId, name: `${amharicName(line.original)} (removed)` });
    }
    return options;
  };

  const submit = (event) => {
    event.preventDefault();
    if (error) return;
    if (onSave(buildUpdatedSale(sale, form, validItems, totals))) onClose();
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      icon={Pencil}
      title={`Edit sale ${sale.id.slice(0, 17)}`}
      subtitle="Fix liters, customer, payment or date. Tank stock is corrected automatically."
      maxWidth="640px"
    >
      <form className="modal-form" onSubmit={submit}>
        <div className="form-group">
          <span className="form-label">Items</span>
          <ul className="es-lines">
            {lines.map((line, i) => {
              const item = items[i];
              return (
                <li key={line.key} className="es-line">
                  <select
                    className="form-input"
                    aria-label="Product"
                    value={line.productId}
                    onChange={(e) => updateLine(line.key, { productId: e.target.value })}
                  >
                    {productOptions(line).map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.name}
                      </option>
                    ))}
                  </select>
                  <span className="es-liters">
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0.1"
                      step="0.1"
                      className="form-input"
                      aria-label="Liters"
                      value={line.liters}
                      onChange={(e) => updateLine(line.key, { liters: e.target.value })}
                    />
                    <span>L</span>
                  </span>
                  <span className="es-line-total">{item ? money(item.totalPrice) : "—"}</span>
                  <button
                    type="button"
                    className="ui-btn ui-btn--ghost ui-btn--sm ui-btn--icon"
                    aria-label="Remove line"
                    disabled={lines.length === 1}
                    onClick={() => setLines((current) => current.filter((l) => l.key !== line.key))}
                  >
                    <X size={15} />
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="es-lines-foot">
            <button
              type="button"
              className="ui-btn ui-btn--secondary ui-btn--sm"
              disabled={products.length === 0}
              onClick={() =>
                setLines((current) => [
                  ...current,
                  { key: newLineKey(), productId: products[0]?.id || "", liters: "", original: null },
                ])
              }
            >
              <Plus size={15} /> Add line
            </button>
            {repriced && <span className="input-hint">Changed lines use today&apos;s prices.</span>}
          </div>
        </div>

        <div className="form-group-row">
          <div className="form-group">
            <label className="form-label" htmlFor="es-customer">
              Customer
            </label>
            <input
              id="es-customer"
              type="text"
              className="form-input"
              placeholder="Walk-in customer"
              value={form.customerName}
              onChange={(e) => set({ customerName: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="es-phone">
              Phone
            </label>
            <input
              id="es-phone"
              type="tel"
              className="form-input"
              placeholder="Optional"
              value={form.customerPhone}
              onChange={(e) => set({ customerPhone: e.target.value })}
            />
          </div>
        </div>

        <div className="form-group" role="group" aria-label="Paid with">
          <span className="form-label">Paid with</span>
          <div className="chip-row">
            {PAYMENT_METHODS.map((method) => (
              <button
                key={method}
                type="button"
                className={`chip${form.paymentMethod === method ? " is-selected" : ""}`}
                aria-pressed={form.paymentMethod === method}
                onClick={() => set({ paymentMethod: method })}
              >
                {method}
              </button>
            ))}
          </div>
        </div>

        <div className="form-group-row">
          <div className="form-group">
            <label className="form-label" htmlFor="es-date">
              Date
            </label>
            <EthDatePicker
              id="es-date"
              label="Sale date"
              max={localDateKey()}
              value={form.date}
              onChange={(key) => set({ date: key })}
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="es-time">
              Time
            </label>
            <input
              id="es-time"
              type="time"
              className="form-input"
              value={form.time}
              onChange={(e) => set({ time: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="es-discount">
              Discount ({currency})
            </label>
            <input
              id="es-discount"
              type="number"
              min="0"
              step="0.5"
              className="form-input"
              placeholder="0"
              value={form.discount}
              onChange={(e) => set({ discount: e.target.value })}
            />
          </div>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="es-note">
            Note <span className="form-label-hint">(optional)</span>
          </label>
          <input
            id="es-note"
            type="text"
            className="form-input"
            value={form.note}
            onChange={(e) => set({ note: e.target.value })}
          />
        </div>

        {error ? (
          <div className="modal-result is-bad" role="alert">
            <span>
              <TriangleAlert size={15} aria-hidden="true" /> {error}
            </span>
          </div>
        ) : (
          <div className={`modal-result${totals.estimatedProfit < 0 ? " is-bad" : ""}`} aria-live="polite">
            <span>
              New total{" "}
              <strong>
                {money(totals.finalTotal)} {currency}
              </strong>
              {Number(sale.total) !== totals.finalTotal && <> (was {money(sale.total)})</>}
            </span>
            <span>
              Profit <strong>{formatSignedAmount(totals.estimatedProfit)}</strong>
            </span>
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="btn-modal-cancel" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-modal-submit" disabled={Boolean(error)}>
            Save changes
          </button>
        </div>
      </form>
    </Modal>
  );
}
