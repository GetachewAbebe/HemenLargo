import React from "react";
import { Check, PackagePlus } from "lucide-react";
import Modal from "../common/Modal";
import { BEREKINA, LARGO } from "../../utils/productName";

const PRODUCT_TYPES = [
  {
    id: LARGO,
    color: "#0d9488",
  },
  {
    id: BEREKINA,
    color: "#0284c7",
  },
];

export default function AddProductModal({
  isOpen,
  onClose,
  newProduct,
  availableNames,
  setNewProduct,
  onSubmit,
  currency = "ETB",
}) {
  const selectedType = PRODUCT_TYPES.find((type) => type.id === newProduct.category) || PRODUCT_TYPES[0];
  const updateField = (field) => (event) => {
    setNewProduct((current) => ({ ...current, [field]: event.target.value }));
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      icon={PackagePlus}
      title="Add product"
      subtitle="Choose the product type, then enter its prices and opening stock."
      maxWidth="560px"
    >
      <form onSubmit={onSubmit} className="modal-form">
        <div className="form-group" role="group" aria-label="Product type">
          <span className="form-label">Product type</span>
          <div className="option-cards">
            {PRODUCT_TYPES.filter((type) => availableNames.includes(type.id)).map((type) => {
              const isSelected = selectedType.id === type.id;
              return (
                <button
                  key={type.id}
                  type="button"
                  className={`option-card${isSelected ? " is-selected" : ""}`}
                  aria-pressed={isSelected}
                  onClick={() => setNewProduct((current) => ({ ...current, category: type.id }))}
                >
                  <span className="option-card-mark" style={{ backgroundColor: type.color }} />
                  <span className="option-card-text">
                    <strong>{type.id}</strong>
                  </span>
                  {isSelected && <Check size={16} className="option-card-check" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>

        <div className="form-group-row">
          <div className="form-group">
            <label className="form-label" htmlFor="add-product-price-1l">
              Selling price · 1 L ({currency})
            </label>
            <input
              id="add-product-price-1l"
              type="number"
              min="0"
              step="0.01"
              required
              className="form-input"
              placeholder="Enter price"
              value={newProduct.pricePerLiter}
              onChange={updateField("pricePerLiter")}
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="add-product-price-half">
              Selling price · 0.5 L ({currency})
            </label>
            <input
              id="add-product-price-half"
              type="number"
              min="0"
              step="0.01"
              required
              className="form-input"
              placeholder="Enter price"
              value={newProduct.pricePerHalfLiter}
              onChange={updateField("pricePerHalfLiter")}
            />
          </div>
        </div>

        <div className="form-group-row">
          <div className="form-group">
            <label className="form-label" htmlFor="add-product-opening-stock">
              Liters in tank now
            </label>
            <input
              id="add-product-opening-stock"
              type="number"
              min="0"
              step="0.1"
              required
              className="form-input"
              placeholder="Enter liters in tank"
              value={newProduct.stockLiters}
              onChange={updateField("stockLiters")}
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="add-product-low-stock">
              Low-stock alert (L)
            </label>
            <input
              id="add-product-low-stock"
              type="number"
              min="0"
              step="0.1"
              required
              className="form-input"
              value={newProduct.minStockAlert}
              onChange={updateField("minStockAlert")}
            />
          </div>
        </div>

        <div className="modal-actions">
          <button type="button" className="btn-modal-cancel" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-modal-submit">
            Add {selectedType.id}
          </button>
        </div>
      </form>
    </Modal>
  );
}
