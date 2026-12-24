import React from "react";
import { Droplets } from "lucide-react";
import Modal from "../common/Modal";
import { blendCostPerLiter } from "../../services/inventoryService";
import { amharicName } from "../../utils/productName";

const QUICK_LITERS = [50, 100, 200, 400];

const fmt = (value, digits = 2) =>
  (Number(value) || 0).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export default function RestockModal({
  isOpen,
  onClose,
  product,
  restockLiters,
  setRestockLiters,
  restockCost,
  setRestockCost,
  onSubmit,
  currency = "ETB",
}) {
  if (!product) return null;

  const stock = Number(product.stockLiters) || 0;
  const added = parseFloat(restockLiters) || 0;
  const batchCost = parseFloat(restockCost);
  const hasCost = restockCost !== "" && Number.isFinite(batchCost);
  const newCost = hasCost ? blendCostPerLiter(stock, product.costPerLiter, added, batchCost) : Number(product.costPerLiter) || 0;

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
            <span>Current cost / L</span>
            <strong>
              {fmt(product.costPerLiter)} {currency}
            </strong>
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

        <div className="form-group">
          <label className="form-label" htmlFor="restock-cost">
            Batch cost per liter ({currency})
          </label>
          <input
            id="restock-cost"
            type="number"
            step="0.01"
            min="0"
            required
            className="form-input"
            value={restockCost}
            onChange={(e) => setRestockCost(e.target.value)}
          />
          <span className="input-hint">
            Batch total: <strong>{fmt(added * (hasCost ? batchCost : 0))} {currency}</strong>
          </span>
        </div>

        {added > 0 && (
          <div className="modal-result">
            <span>
              New level <strong>{fmt(stock + added, 1)} L</strong>
            </span>
            <span>
              Average cost <strong>{fmt(newCost)}</strong> / L
            </span>
          </div>
        )}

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
