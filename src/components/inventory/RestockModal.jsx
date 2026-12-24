import React from "react";
import { Droplets } from "lucide-react";
import Modal from "../common/Modal";
import { amharicName } from "../../utils/productName";

const QUICK_LITERS = [50, 100, 200, 400];

const fmt = (value, digits) =>
  (Number(value) || 0).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export default function RestockModal({
  isOpen,
  onClose,
  product,
  restockLiters,
  setRestockLiters,
  onSubmit,
}) {
  if (!product) return null;

  const stock = Number(product.stockLiters) || 0;
  const added = parseFloat(restockLiters) || 0;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      icon={Droplets}
      tone={product.color || "var(--primary)"}
      title={`Refill ${amharicName(product)}`}
      subtitle="Add a freshly mixed or purchased batch to the tank."
      maxWidth="480px"
    >
      <form onSubmit={onSubmit} className="modal-form">
        <div className="modal-summary">
          <div>
            <span>In tank now</span>
            <strong>{fmt(stock, 1)} L</strong>
          </div>
          <div>
            <span>After refill</span>
            <strong>{fmt(stock + added, 1)} L</strong>
          </div>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="restock-liters">
            Liters to add
          </label>
          <input
            id="restock-liters"
            type="number"
            step="0.5"
            min="0.5"
            required
            autoFocus
            placeholder="e.g. 200"
            className="form-input"
            value={restockLiters}
            onChange={(e) => setRestockLiters(e.target.value)}
          />
          <div className="chip-row">
            {QUICK_LITERS.map((liters) => (
              <button
                key={liters}
                type="button"
                className={`chip${added === liters ? " is-selected" : ""}`}
                onClick={() => setRestockLiters(String(liters))}
              >
                {liters} L
              </button>
            ))}
          </div>
        </div>

        <p className="input-hint">Record what you paid for this batch in Expenses.</p>

        <div className="modal-actions">
          <button type="button" className="btn-modal-cancel" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-modal-submit" disabled={added <= 0}>
            Add {added > 0 ? `${fmt(added, 1)} L` : "to tank"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
