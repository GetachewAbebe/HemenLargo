import React, { useState } from "react";
import { Plus } from "lucide-react";
import { CONTAINER_PRESETS } from "../../constants/containers";
import { getProductSalePrice } from "../../services/productPricing";

// Tank capacity used to draw the level bar.
const TANK_CAPACITY_LITERS = 600;

const formatMoney = (value) =>
  Number(value).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

export default function ProductTile({ product, currency, litersInOrder = 0, onAdd }) {
  const [customLiters, setCustomLiters] = useState("");
  const stock = Number(product.stockLiters) || 0;
  const available = Math.max(0, stock - litersInOrder);
  const isLow = stock <= (Number(product.minStockAlert) || 40);
  const isEmpty = available <= 0;
  const levelPercent = Math.min(100, (stock / Math.max(TANK_CAPACITY_LITERS, stock)) * 100);
  const color = product.color || "#0d9488";
  const customValue = parseFloat(customLiters);
  const customValid = Number.isFinite(customValue) && customValue > 0;

  const addCustom = () => {
    if (!customValid) return;
    if (onAdd(product, customValue)) setCustomLiters("");
  };

  const details = [product.category, product.scent].filter(Boolean).join(" · ");

  return (
    <article
      className={`rg-tile${litersInOrder > 0 ? " is-in-order" : ""}${isEmpty ? " is-empty" : ""}`}
      style={{ "--tile-color": color }}
    >
      <header className="rg-tile-head">
        <span className="rg-tile-mark" aria-hidden="true">
          {product.name?.trim().charAt(0).toUpperCase() || "P"}
        </span>
        <div className="rg-tile-title">
          <h3>{product.name}</h3>
          {details && <p>{details}</p>}
        </div>
        <div className="rg-tile-price">
          <strong>{formatMoney(product.pricePerLiter)}</strong>
          <span>{currency}/L</span>
        </div>
      </header>

      <div className="rg-tile-level">
        <div className="rg-tile-level-row">
          <span>
            <strong>{stock.toFixed(1)} L</strong> in tank
          </span>
          {litersInOrder > 0 ? (
            <span className="ui-badge ui-badge--teal">{litersInOrder.toFixed(1)} L in order</span>
          ) : isLow ? (
            <span className="ui-badge ui-badge--amber">Low stock</span>
          ) : null}
        </div>
        <div className="rg-tile-bar" role="presentation">
          <span style={{ width: `${levelPercent}%` }} />
        </div>
      </div>

      <div className="rg-sizes" role="group" aria-label={`Add ${product.name}`}>
        {CONTAINER_PRESETS.map((preset) => {
          const price = getProductSalePrice(product, preset.liters);
          const disabled = available < preset.liters;
          return (
            <button
              key={preset.liters}
              type="button"
              className="rg-size"
              disabled={disabled}
              onClick={() => onAdd(product, preset.liters)}
              title={disabled ? `Only ${available.toFixed(1)} L available` : `Add ${preset.name}`}
            >
              <span className="rg-size-liters">{preset.liters} L</span>
              <span className="rg-size-price">{formatMoney(price)}</span>
            </button>
          );
        })}
      </div>

      <div className="rg-custom">
        <div className="rg-custom-input">
          <input
            type="number"
            inputMode="decimal"
            step="0.1"
            min="0.1"
            placeholder="Other amount"
            aria-label={`Custom liters of ${product.name}`}
            value={customLiters}
            onChange={(e) => setCustomLiters(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addCustom();
              }
            }}
          />
          <span>L</span>
        </div>
        <button
          type="button"
          className="ui-btn ui-btn--secondary rg-custom-add"
          disabled={!customValid || isEmpty}
          onClick={addCustom}
        >
          <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
          {customValid ? `${formatMoney(getProductSalePrice(product, customValue))} ${currency}` : "Add"}
        </button>
      </div>
    </article>
  );
}
