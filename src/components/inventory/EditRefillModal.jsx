import React, { useState } from "react";
import { Pencil, TriangleAlert } from "lucide-react";
import Modal from "../common/Modal";
import EthDatePicker from "../common/EthDatePicker";
import { editRefill } from "../../services/inventoryService";
import { localDateKey } from "../../services/formatters";
import { amharicName } from "../../utils/productName";

const fmt = (value) => (Number(value) || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });

// The chosen day with the refill's own time of day.
const withDay = (date, dayKey) => {
  if (dayKey === localDateKey(date)) return date;
  const [year, month, day] = dayKey.split("-").map(Number);
  const moved = new Date(date);
  moved.setFullYear(year, month - 1, day);
  return moved.toISOString();
};

/** Owner-only: correct a refill's liters or date. Mount with a `key` per refill. */
export default function EditRefillModal({ refill, product, onSave, onClose }) {
  const [liters, setLiters] = useState(String(refill.liters));
  const [day, setDay] = useState(() => localDateKey(refill.date));

  const changes = { liters: parseFloat(liters), date: withDay(refill.date, day) };
  const result = editRefill([product], [refill], refill.id, changes);

  const submit = (event) => {
    event.preventDefault();
    if (result.error) return;
    if (onSave(refill.id, changes)) onClose();
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      icon={Pencil}
      tone={product.color || "var(--primary)"}
      title={`Edit refill of ${amharicName(product)}`}
      subtitle="The tank is corrected automatically."
      maxWidth="480px"
    >
      <form onSubmit={submit} className="modal-form">
        <div className="modal-summary">
          <div>
            <span>In tank now</span>
            <strong>{fmt(product.stockLiters)} L</strong>
          </div>
          <div>
            <span>After this change</span>
            <strong>{result.error ? "–" : `${fmt(result.stockLiters)} L`}</strong>
          </div>
        </div>

        <div className="form-group-row">
          <div className="form-group">
            <label className="form-label" htmlFor="refill-liters">
              Liters added
            </label>
            <input
              id="refill-liters"
              type="number"
              step="any"
              min="0"
              required
              autoFocus
              className="form-input"
              value={liters}
              onChange={(e) => setLiters(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="refill-date">
              Date
            </label>
            <EthDatePicker id="refill-date" label="Refill date" max={localDateKey()} value={day} onChange={setDay} />
          </div>
        </div>

        {result.error && (
          <div className="modal-result is-bad" role="alert">
            <span>
              <TriangleAlert size={15} aria-hidden="true" /> {result.error}
            </span>
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="btn-modal-cancel" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-modal-submit" disabled={Boolean(result.error)}>
            Save changes
          </button>
        </div>
      </form>
    </Modal>
  );
}
