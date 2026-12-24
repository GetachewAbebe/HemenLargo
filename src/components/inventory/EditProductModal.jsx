import React from "react";
import { Pencil } from "lucide-react";
import Modal from "../common/Modal";
import { amharicName } from "../../utils/productName";

export default function EditProductModal({ isOpen, onClose, product, editForm, setEditForm, onSubmit }) {
  if (!editForm || !product) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      icon={Pencil}
      tone={product.color || "var(--primary)"}
      title={`Edit ${amharicName(product)}`}
      subtitle="Prices are in Settings → Prices."
      maxWidth="480px"
    >
      <form onSubmit={onSubmit} className="modal-form">
        <div className="form-group">
          <label className="form-label" htmlFor="edit-product-stock">
            Liters in tank now
          </label>
          <input
            id="edit-product-stock"
            type="number"
            step="any"
            min="0"
            required
            className="form-input"
            value={editForm.measuredLiters}
            onChange={(e) => setEditForm({ ...editForm, measuredLiters: e.target.value })}
          />
          <span className="input-hint">
            Change this only if the real amount is different. To fix a wrong refill, use Refill history.
          </span>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="edit-product-alert">
            Low-stock alert (L)
          </label>
          <input
            id="edit-product-alert"
            type="number"
            step="any"
            min="1"
            required
            className="form-input"
            value={editForm.minStockAlert}
            onChange={(e) => setEditForm({ ...editForm, minStockAlert: e.target.value })}
          />
          <span className="input-hint">You are warned when the tank has this much or less.</span>
        </div>

        <div className="modal-actions">
          <button type="button" className="btn-modal-cancel" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-modal-submit">
            Save changes
          </button>
        </div>
      </form>
    </Modal>
  );
}
