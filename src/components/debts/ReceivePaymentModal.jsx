import React, { useState } from "react";
import { HandCoins } from "lucide-react";
import Modal from "../common/Modal";

const METHODS = ["Cash", "Telebirr", "CBE Birr"];

const money = (value) =>
  (Number(value) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Records a repayment against one credit record. Mount it with a `key` per debt to reset the form. */
export default function ReceivePaymentModal({ debt, currency, onClose, onSave }) {
  const balance = Number(debt.remainingBalance) || 0;
  const [amount, setAmount] = useState(String(balance));
  const [method, setMethod] = useState("Cash");
  const [note, setNote] = useState("");

  const value = parseFloat(amount);
  const valid = Number.isFinite(value) && value > 0 && value <= balance + 0.001;
  const after = valid ? Math.max(0, balance - value) : balance;

  const submit = (event) => {
    event.preventDefault();
    if (!valid) return;
    onSave(debt.id, value, method, note.trim());
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      icon={HandCoins}
      tone="var(--accent-emerald)"
      title="Receive payment"
      subtitle={`From ${debt.customerName}`}
      maxWidth="460px"
    >
      <form onSubmit={submit} className="modal-form">
        <div className="modal-summary">
          <div>
            <span>Credit given</span>
            <strong>{money(debt.totalAmount)}</strong>
          </div>
          <div>
            <span>Paid so far</span>
            <strong>{money(debt.paidAmount)}</strong>
          </div>
          <div>
            <span>Still owed</span>
            <strong className="profit-loss">{money(balance)}</strong>
          </div>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="repay-amount">
            Amount received ({currency})
          </label>
          <input
            id="repay-amount"
            type="number"
            step="any"
            min="0.01"
            max={balance}
            required
            autoFocus
            className="form-input ex-amount-input"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          <div className="chip-row">
            <button
              type="button"
              className={`chip${value === balance ? " is-selected" : ""}`}
              onClick={() => setAmount(String(balance))}
            >
              Full balance
            </button>
            <button
              type="button"
              className={`chip${value === Math.round(balance / 2) ? " is-selected" : ""}`}
              onClick={() => setAmount(String(Math.round(balance / 2)))}
            >
              Half
            </button>
          </div>
          {Number.isFinite(value) && value > balance + 0.001 && (
            <span className="input-hint profit-loss">That is more than the {money(balance)} still owed.</span>
          )}
        </div>

        <div className="form-group" role="group" aria-label="Paid with">
          <span className="form-label">Paid with</span>
          <div className="chip-row">
            {METHODS.map((m) => (
              <button
                key={m}
                type="button"
                className={`chip${method === m ? " is-selected" : ""}`}
                aria-pressed={method === m}
                onClick={() => setMethod(m)}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="repay-note">
            Note <span className="form-label-hint">(optional)</span>
          </label>
          <input
            id="repay-note"
            type="text"
            className="form-input"
            placeholder="e.g. Paid by her son"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        {valid && (
          <div className={`modal-result${after > 0 ? " is-warn" : ""}`}>
            <span>{after > 0 ? "Still owed after this payment" : "This settles the account"}</span>
            <strong>{after > 0 ? `${money(after)} ${currency}` : "Paid in full"}</strong>
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="btn-modal-cancel" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-modal-submit" disabled={!valid}>
            Record {valid ? `${money(value)} ${currency}` : "payment"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
