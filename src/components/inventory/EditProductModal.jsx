import React, { useMemo } from "react";
import { Pencil } from "lucide-react";
import Modal from "../common/Modal";

const COLOR_SWATCHES = [
  { hex: "#0d9488", name: "Emerald Largo" },
  { hex: "#0284c7", name: "Ocean Cyan" },
  { hex: "#eab308", name: "Citrus Lemon" },
  { hex: "#e11d48", name: "Berry Rose" },
  { hex: "#8b5cf6", name: "Lavender Mist" },
  { hex: "#d97706", name: "Amber Gold" },
  { hex: "#10b981", name: "Fresh Mint" },
  { hex: "#64748b", name: "Crisp Pure" },
];

export default function EditProductModal({
  isOpen,
  onClose,
  editForm,
  setEditForm,
  onSubmit,
  currency = "ETB",
}) {
  const { profit, marginPct, isProfitable, isThin } = useMemo(() => {
    if (!editForm) return { profit: 0, marginPct: "0.0", isProfitable: true, isThin: false };
    const price = parseFloat(editForm.pricePerLiter) || 0;
    const cost = parseFloat(editForm.costPerLiter) || 0;
    const p = price - cost;
    const m = price > 0 ? (p / price) * 100 : 0;
    return {
      profit: p,
      marginPct: m.toFixed(1),
      isProfitable: p > 0,
      isThin: p > 0 && m < 25,
    };
  }, [editForm]);

  if (!editForm) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      icon={Pencil}
      tone={editForm.color || "var(--primary)"}
      title={`Edit ${editForm.name}`}
      subtitle="Prices, alert level and how it looks on the register."
      maxWidth="580px"
    >
      <form onSubmit={onSubmit} className="modal-form">
        <div className="form-group">
          <label className="form-label">Name</label>
          <input
            type="text"
            required
            className="form-input"
            value={editForm.name}
            onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
          />
        </div>

        <div className="form-group-row">
          <div className="form-group">
            <label className="form-label">Local name</label>
            <input
              type="text"
              className="form-input"
              value={editForm.localName || ""}
              onChange={(e) => setEditForm({ ...editForm, localName: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label className="form-label">Category</label>
            <input
              type="text"
              className="form-input"
              value={editForm.category || ""}
              onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
            />
          </div>
        </div>

        <div className="form-group-row">
          <div className="form-group">
            <label className="form-label">Price / 1 L ({currency})</label>
            <input
              type="number"
              step="0.5"
              min="0"
              required
              className="form-input"
              value={editForm.pricePerLiter}
              onChange={(e) =>
                setEditForm({ ...editForm, pricePerLiter: Math.max(0, parseFloat(e.target.value) || 0) })
              }
            />
          </div>
          <div className="form-group">
            <label className="form-label">Price / 0.5 L ({currency})</label>
            <input
              type="number"
              step="0.5"
              min="0"
              required
              className="form-input"
              value={editForm.pricePerHalfLiter ?? editForm.pricePerLiter / 2}
              onChange={(e) =>
                setEditForm({
                  ...editForm,
                  pricePerHalfLiter: Math.max(0, parseFloat(e.target.value) || 0),
                })
              }
            />
          </div>
          <div className="form-group">
            <label className="form-label">Cost / 1 L ({currency})</label>
            <input
              type="number"
              step="0.5"
              min="0"
              required
              className="form-input"
              value={editForm.costPerLiter}
              onChange={(e) =>
                setEditForm({ ...editForm, costPerLiter: Math.max(0, parseFloat(e.target.value) || 0) })
              }
            />
          </div>
        </div>

        <div className={`modal-result${!isProfitable ? " is-bad" : isThin ? " is-warn" : ""}`} aria-live="polite">
          <span>
            Profit per liter{" "}
            <strong>
              {profit >= 0 ? "+" : ""}
              {profit.toFixed(2)} {currency}
            </strong>
          </span>
          <span>
            Margin <strong>{marginPct}%</strong>
            {!isProfitable ? " · selling at a loss" : isThin ? " · thin" : ""}
          </span>
        </div>

        <div className="form-group-row">
          <div className="form-group">
            <label className="form-label">Low-stock alert (L)</label>
            <input
              type="number"
              step="5"
              min="0"
              className="form-input"
              value={editForm.minStockAlert || 40}
              onChange={(e) =>
                setEditForm({ ...editForm, minStockAlert: Math.max(0, parseFloat(e.target.value) || 0) })
              }
            />
          </div>
          <div className="form-group">
            <label className="form-label">Scent</label>
            <input
              type="text"
              className="form-input"
              value={editForm.scent || ""}
              onChange={(e) => setEditForm({ ...editForm, scent: e.target.value })}
            />
          </div>
        </div>

        {/* Theme Color Swatches */}
        <div className="form-group">
          <label className="form-label">Color</label>
          <div className="swatch-row">
            {COLOR_SWATCHES.map((swatch) => (
              <button
                key={swatch.hex}
                type="button"
                title={swatch.name}
                className={`swatch${editForm.color === swatch.hex ? " is-selected" : ""}`}
                aria-label={swatch.name}
                style={{ backgroundColor: swatch.hex }}
                onClick={() => setEditForm({ ...editForm, color: swatch.hex })}
              />
            ))}
            <input
              type="color"
              className="swatch-custom"
              aria-label="Custom color"
              value={editForm.color || "#0d9488"}
              onChange={(e) => setEditForm({ ...editForm, color: e.target.value })}
            />
          </div>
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
