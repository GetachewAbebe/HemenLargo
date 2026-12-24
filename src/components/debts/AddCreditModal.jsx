import React, { useState } from "react";
import { UserPlus } from "lucide-react";
import Modal from "../common/Modal";
import { createRecordId } from "../../utils/ids";
import { getDateDaysAhead } from "../../services/formatters";

const DUE_CHIPS = [7, 14, 30];

// Builds the saved record on submit (kept outside render on purpose).
function buildDebt({ name, phone, amount, dueDate, notes }) {
  return {
    id: createRecordId("debt"),
    customerName: name.trim(),
    customerPhone: phone.trim() || "N/A",
    saleId: `MANUAL-${Date.now().toString().slice(-4)}`,
    date: new Date().toISOString(),
    totalAmount: amount,
    paidAmount: 0,
    remainingBalance: amount,
    dueDate,
    status: "Unpaid",
    notes: notes.trim() || "Credit added by hand",
    payments: [],
  };
}

/** Adds credit that did not come from a register sale (e.g. an old notebook balance). */
export default function AddCreditModal({ currency, customers, onClose, onSave }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState(() => getDateDaysAhead(14));
  const [notes, setNotes] = useState("");

  const value = parseFloat(amount);
  const valid = name.trim() && Number.isFinite(value) && value > 0;

  const pickCustomer = (value) => {
    setName(value);
    const match = customers.find((c) => c.name === value);
    if (match?.phone && !phone) setPhone(match.phone);
  };

  const submit = (event) => {
    event.preventDefault();
    if (!valid) return;
    onSave(buildDebt({ name, phone, amount: value, dueDate, notes }));
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      icon={UserPlus}
      tone="var(--accent-amber)"
      title="Add credit"
      subtitle="For balances that didn't come from a sale on the register."
      maxWidth="480px"
    >
      <form onSubmit={submit} className="modal-form">
        <div className="form-group-row">
          <div className="form-group">
            <label className="form-label" htmlFor="credit-name">
              Customer name
            </label>
            <input
              id="credit-name"
              type="text"
              required
              autoFocus
              list="credit-customers"
              className="form-input"
              placeholder="e.g. Selam G."
              value={name}
              onChange={(e) => pickCustomer(e.target.value)}
            />
            <datalist id="credit-customers">
              {customers.map((c) => (
                <option key={c.name} value={c.name} />
              ))}
            </datalist>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="credit-phone">
              Phone <span className="form-label-hint">(optional)</span>
            </label>
            <input
              id="credit-phone"
              type="tel"
              className="form-input"
              placeholder="09…"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="credit-amount">
            Amount owed ({currency})
          </label>
          <input
            id="credit-amount"
            type="number"
            step="any"
            min="0.01"
            required
            className="form-input ex-amount-input"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="credit-due">
            Due date
          </label>
          <input
            id="credit-due"
            type="date"
            className="form-input"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
          <div className="chip-row">
            {DUE_CHIPS.map((days) => (
              <button
                key={days}
                type="button"
                className={`chip${dueDate === getDateDaysAhead(days) ? " is-selected" : ""}`}
                onClick={() => setDueDate(getDateDaysAhead(days))}
              >
                In {days} days
              </button>
            ))}
          </div>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="credit-notes">
            Note <span className="form-label-hint">(optional)</span>
          </label>
          <input
            id="credit-notes"
            type="text"
            className="form-input"
            placeholder="What was taken, where it was written down…"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <div className="modal-actions">
          <button type="button" className="btn-modal-cancel" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-modal-submit" disabled={!valid}>
            Add credit
          </button>
        </div>
      </form>
    </Modal>
  );
}
