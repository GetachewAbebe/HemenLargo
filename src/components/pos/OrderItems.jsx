import React from "react";
import { Minus, Plus, X } from "lucide-react";
import { amharicName } from "../../utils/productName";

export default function OrderItems({ cart, currency, onChangeLiters, onRemove }) {
  if (cart.length === 0) {
    return <p className="rg-order-empty">No items yet. Pick a product, type the liters and press Add.</p>;
  }

  return (
    <ul className="rg-order-items">
      {cart.map((item) => (
        <li key={item.productId} className="rg-order-item animate-fade" style={{ "--tile-color": item.color || "#0d9488" }}>
          <span className="rg-order-dot" aria-hidden="true" />
          <span className="rg-order-name">
            <strong title={amharicName(item)}>{amharicName(item)}</strong>
            <small>
              {item.pricePerLiter} {currency}/L
            </small>
          </span>
          <div className="rg-stepper" role="group" aria-label={`Quantity of ${amharicName(item)}`}>
            <button type="button" onClick={() => onChangeLiters(item.productId, -0.5)} title="Remove 0.5 L">
              <Minus size={14} strokeWidth={2.4} aria-hidden="true" />
            </button>
            <span>{item.liters.toFixed(1)} L</span>
            <button type="button" onClick={() => onChangeLiters(item.productId, 0.5)} title="Add 0.5 L">
              <Plus size={14} strokeWidth={2.4} aria-hidden="true" />
            </button>
          </div>
          <span className="rg-order-item-total">
            {item.totalPrice.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
          <button
            type="button"
            className="rg-order-remove"
            onClick={() => onRemove(item.productId)}
            title={`Remove ${amharicName(item)}`}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}
