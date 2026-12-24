import React, { useState } from "react";
import { Wallet } from "lucide-react";
import Modal from "../common/Modal";
import { PAYMENT_METHODS, paymentLabel } from "../../constants/payments";
import { createRecordId } from "../../utils/ids";
import { EXPENSE_CATEGORIES, normalizeExpenseCategory } from "./expenseCategories";
import { localDateKey } from "../../services/formatters";
import EthDatePicker from "../common/EthDatePicker";

const QUICK_LITERS = [10, 20, 50, 100, 200];

// One tap fills in what it was for.
const QUICK_TITLES = { Other: ["Water", "Salt"] };

const EMPTY = {
  title: "",
  category: "Chemical",
  litersBought: "",
  pricePerLiter: "",
  amount: "",
  paymentMethod: "Cash",
  notes: "",
};

const PLACEHOLDERS = {
  Chemical: "e.g. SLES 50 kg drum",
  Salary: "e.g. Mixing technician, Tahsas salary",
  Rent: "e.g. Shop rent for Tahsas",
  Other: "e.g. Water or salt",
};

// "50 L @ 70.00 ETB/L · rest" → "rest": the calculation is re-added from the fields on save.
const CALC_NOTE = /^\d+(?:\.\d+)?\s*(?:L|kg)\s*@\s*\d+(?:\.\d+)?\s*\S*\/L(?:\s*·\s*)?/i;

const formFromExpense = (expense) => ({
  title: expense.title || "",
  category: normalizeExpenseCategory(expense.category),
  litersBought: expense.litersBought ? String(expense.litersBought) : "",
  pricePerLiter: expense.pricePerLiter ? String(expense.pricePerLiter) : "",
  amount: String(expense.amount ?? ""),
  paymentMethod: expense.paymentMethod || "Cash",
  notes: (expense.notes || "").replace(CALC_NOTE, ""),
  date: localDateKey(expense.date),
});

const toNumber = (value) => {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : null;
};

// Kept outside the component: builds the saved record when the form is submitted.
function buildExpense(form, { amount, liters, rate, currency }, original) {
  const hasCalc = form.category === "Chemical" && liters > 0 && rate > 0;
  const calcNote = hasCalc ? `${liters} L @ ${rate.toFixed(2)} ${currency}/L` : "";
  const notes = form.notes.trim();
  let date = original?.date || new Date().toISOString();
  // A different day keeps the time of day: the original's when editing, now when recording.
  if (form.date && form.date !== localDateKey(date)) {
    const [year, month, day] = form.date.split("-").map(Number);
    const time = new Date(date);
    date = new Date(year, month - 1, day, time.getHours() || 12, time.getMinutes()).toISOString();
  }
  return {
    ...(original || {}),
    id: original?.id || createRecordId("exp"),
    date,
    title: form.title.trim(),
    category: form.category,
    amount,
    paymentMethod: form.paymentMethod,
    litersBought: hasCalc ? liters : null,
    pricePerLiter: hasCalc ? rate : null,
    unit: "L",
    notes: hasCalc && !notes.includes(calcNote) ? [calcNote, notes].filter(Boolean).join(" · ") : notes,
  };
}

// Pass `expense` to edit it; mount with a `key` per expense so the form starts fresh.
export default function ExpenseFormModal({ isOpen, onClose, onSave, currency, expense = null }) {
  const isEdit = Boolean(expense);
  const [form, setForm] = useState(() => (expense ? formFromExpense(expense) : { ...EMPTY, date: localDateKey() }));
  const isChemical = form.category === "Chemical";
  const liters = toNumber(form.litersBought);
  const rate = toNumber(form.pricePerLiter);
  const amount = toNumber(form.amount);

  const set = (patch) => setForm((current) => ({ ...current, ...patch }));

  // Liters × price per liter fills in the total; typing a total back-fills the rate.
  const setLiters = (value) => {
    const l = toNumber(value);
    set({ litersBought: value, ...(l && rate !== null ? { amount: (l * rate).toFixed(2) } : {}) });
  };
  const setRate = (value) => {
    const r = toNumber(value);
    set({ pricePerLiter: value, ...(liters && r !== null ? { amount: (liters * r).toFixed(2) } : {}) });
  };
  // "Water" or "Salt" tapped under Other doesn't stay behind when another category is picked.
  const setCategory = (category) => {
    const isQuickTitle = QUICK_TITLES[form.category]?.includes(form.title);
    set({ category, ...(isQuickTitle && category !== form.category ? { title: "" } : {}) });
  };
  const setAmount = (value) => {
    const a = toNumber(value);
    set({ amount: value, ...(isChemical && liters && a !== null ? { pricePerLiter: (a / liters).toFixed(2) } : {}) });
  };

  const close = () => {
    setForm({ ...EMPTY, date: localDateKey() });
    onClose();
  };

  const submit = (event) => {
    event.preventDefault();
    if (!form.title.trim() || !(amount > 0)) return;
    const saved = onSave(buildExpense(form, { amount, liters, rate, currency }, expense));
    if (saved !== false) close();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={close}
      icon={Wallet}
      tone="var(--accent-rose)"
      title={isEdit ? "Edit expense" : "Record expense"}
      subtitle={isEdit ? "Correct the amount, category, date or note." : "Money that left the shop: chemicals, salaries, rent, water or salt."}
      maxWidth="540px"
    >
      <form onSubmit={submit} className="modal-form">
        <div className="form-group" role="group" aria-label="Category">
          <span className="form-label">Category</span>
          <div className="option-cards option-cards--two">
            {EXPENSE_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`option-card${form.category === cat.id ? " is-selected" : ""}`}
                aria-pressed={form.category === cat.id}
                onClick={() => setCategory(cat.id)}
              >
                <span className="option-card-mark" style={{ background: cat.color }} />
                <span className="option-card-text">
                  <strong>{cat.label}</strong>
                  <small>{cat.hint}</small>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="expense-title">
            What was it for?
          </label>
          <input
            id="expense-title"
            type="text"
            required
            autoFocus
            className="form-input"
            placeholder={PLACEHOLDERS[form.category]}
            value={form.title}
            onChange={(e) => set({ title: e.target.value })}
          />
          {QUICK_TITLES[form.category] && (
            <div className="chip-row">
              {QUICK_TITLES[form.category].map((title) => (
                <button
                  key={title}
                  type="button"
                  className={`chip${form.title === title ? " is-selected" : ""}`}
                  aria-pressed={form.title === title}
                  onClick={() => set({ title })}
                >
                  {title}
                </button>
              ))}
            </div>
          )}
        </div>

        {isChemical && (
          <div className="form-group-row">
            <div className="form-group">
              <label className="form-label" htmlFor="expense-liters">
                Liters bought <span className="form-label-hint">(optional)</span>
              </label>
              <input
                id="expense-liters"
                type="number"
                step="any"
                min="0"
                className="form-input"
                placeholder="e.g. 50"
                value={form.litersBought}
                onChange={(e) => setLiters(e.target.value)}
              />
              <div className="chip-row">
                {QUICK_LITERS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    className={`chip${liters === v ? " is-selected" : ""}`}
                    onClick={() => setLiters(String(v))}
                  >
                    {v} L
                  </button>
                ))}
              </div>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="expense-rate">
                Price per liter ({currency})
              </label>
              <input
                id="expense-rate"
                type="number"
                step="any"
                min="0"
                className="form-input"
                placeholder="e.g. 70"
                value={form.pricePerLiter}
                onChange={(e) => setRate(e.target.value)}
              />
            </div>
          </div>
        )}

        <div className="form-group">
          <label className="form-label" htmlFor="expense-amount">
            Total amount ({currency})
          </label>
          <input
            id="expense-amount"
            type="number"
            step="any"
            min="0.01"
            required
            className="form-input ex-amount-input"
            placeholder="0.00"
            value={form.amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          {isChemical && liters > 0 && rate > 0 && (
            <span className="input-hint">
              {liters} L × {rate.toFixed(2)} = <strong>{(liters * rate).toFixed(2)} {currency}</strong>
            </span>
          )}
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
                {paymentLabel(method)}
              </button>
            ))}
          </div>
          {form.paymentMethod === "Cash" && (
            <span className="input-hint">Cash expenses come out of that day's cash drawer.</span>
          )}
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="expense-date">
            Date
          </label>
          <EthDatePicker
            id="expense-date"
            label="Expense date"
            max={localDateKey()}
            value={form.date}
            onChange={(key) => set({ date: key })}
          />
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="expense-notes">
            Note <span className="form-label-hint">(optional)</span>
          </label>
          <textarea
            id="expense-notes"
            rows="2"
            className="form-input"
            placeholder="Supplier, receipt number, period covered…"
            value={form.notes}
            onChange={(e) => set({ notes: e.target.value })}
          />
        </div>

        <div className="modal-actions">
          <button type="button" className="btn-modal-cancel" onClick={close}>
            Cancel
          </button>
          <button type="submit" className="btn-modal-submit" disabled={!form.title.trim() || !(amount > 0)}>
            {isEdit ? "Save changes" : "Save expense"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
