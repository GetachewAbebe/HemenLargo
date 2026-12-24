import React from "react";
import { Minus, Plus, ShoppingBasket, X } from "lucide-react";

export default function OrderItems({ cart, currency, onChangeLiters, onRemove }) {
  if (cart.length === 0) {
    return (
      <div className="rg-order-empty">
        <span className="rg-order-empty-icon" aria-hidden="true">
          <ShoppingBasket size={22} />
        </span>
        <strong>No items yet</strong>
        <p>Choose a product, type the liters and press Add to order.</p>
      </div>
    );
  }

  return (
    <ul className="rg-order-items">
      {cart.map((item) => (
        <li key={item.productId} className="rg-order-item animate-fade" style={{ "--tile-color": item.color || "#0d9488" }}>
          <span className="rg-order-dot" aria-hidden="true" />
          <div className="rg-order-item-main">
            <div className="rg-order-item-top">
              <strong>{item.name}</strong>
              <span className="rg-order-item-total">
                {item.totalPrice.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
            <div className="rg-order-item-bottom">
              <div className="rg-stepper" role="group" aria-label={`Quantity of ${item.name}`}>
                <button type="button" onClick={() => onChangeLiters(item.productId, -0.5)} title="Remove 0.5 L">
                  <Minus size={14} strokeWidth={2.4} aria-hidden="true" />
                </button>
                <span>{item.liters.toFixed(1)} L</span>
                <button type="button" onClick={() => onChangeLiters(item.productId, 0.5)} title="Add 0.5 L">
                  <Plus size={14} strokeWidth={2.4} aria-hidden="true" />
                </button>
              </div>
              <span className="rg-order-item-rate">
                {item.pricePerLiter} {currency}/L
              </span>
            </div>
          </div>
          <button
            type="button"
            className="rg-order-remove"
            onClick={() => onRemove(item.productId)}
            title={`Remove ${item.name}`}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}
