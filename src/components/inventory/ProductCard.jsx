import React from "react";
import { AlertTriangle, Droplets, Pencil, Plus, Trash2 } from "lucide-react";
import DailyLiters from "./DailyLiters";
import { amharicName } from "../../utils/productName";

const TANK_CAPACITY_LITERS = 600;

const fmt = (value, digits = 2) =>
  (Number(value) || 0).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export default function ProductCard({ product, days, currency, onRefill, onEdit, onDelete }) {
  const stock = Number(product.stockLiters) || 0;
  const cost = Number(product.costPerLiter) || 0;
  const price = Number(product.pricePerLiter) || 0;
  const halfPrice = Number(product.pricePerHalfLiter ?? price / 2) || 0;
  const minAlert = Number(product.minStockAlert) || 40;
  const isEmpty = stock <= 0;
  const isLow = stock <= minAlert;
  const margin = price - cost;
  const marginPct = price > 0 ? (margin / price) * 100 : 0;
  const level = Math.min(100, (stock / Math.max(TANK_CAPACITY_LITERS, stock)) * 100);
  const alertAt = Math.min(100, (minAlert / Math.max(TANK_CAPACITY_LITERS, stock)) * 100);

  const soldToday = days.at(-1).liters;
  const soldRecently = days.reduce((sum, day) => sum + day.liters, 0);
  // Averaged from the first day with a sale, so a new product isn't shown as lasting for years.
  const sellingDays = days.length - days.findIndex((day) => day.liters > 0);
  const daysLeft = soldRecently > 0 ? Math.floor(stock / (soldRecently / sellingDays)) : null;

  let status = { label: "In stock", tone: "emerald" };
  if (isEmpty) status = { label: "Empty", tone: "rose" };
  else if (isLow) status = { label: "Low stock", tone: "amber" };

  return (
    <article className={`ui-card inv-card${isLow ? " is-low" : ""}`} style={{ "--tile-color": product.color || "#0d9488" }}>
      <header className="inv-card-head">
        <span className="inv-card-mark" aria-hidden="true">
          <Droplets size={18} />
        </span>
        <div className="inv-card-title">
          <h3>{amharicName(product) || "Product"}</h3>
          {product.scent && <span>{product.scent}</span>}
        </div>
        <span className={`ui-badge ui-badge--${status.tone}`}>
          {isLow && <AlertTriangle size={11} />}
          {status.label}
        </span>
      </header>

      <div className="inv-card-level">
        <div className="inv-card-stock">
          <strong>{fmt(stock, 1)}</strong>
          <span>liters in tank</span>
        </div>
        <div className="inv-tank" aria-label={`${fmt(stock, 1)} liters, alert at ${minAlert}`}>
          <span className="inv-tank-fill" style={{ width: `${level}%` }} />
          <span className="inv-tank-alert" style={{ left: `${alertAt}%` }} title={`Alert at ${minAlert} L`} />
        </div>
        <div className="inv-card-level-meta">
          <span>Alert at {minAlert} L</span>
          <span>{fmt(product.soldLiters, 1)} L sold in total</span>
        </div>
      </div>

      <dl className="inv-card-prices inv-card-pace">
        <div>
          <dt>Sold today</dt>
          <dd>
            {fmt(soldToday, 1)} <small>L</small>
          </dd>
        </div>
        <div>
          <dt>Last {days.length} days</dt>
          <dd>
            {fmt(soldRecently, 1)} <small>L</small>
          </dd>
        </div>
        <div>
          <dt>Tank lasts about</dt>
          <dd>
            {daysLeft === null ? "–" : daysLeft.toLocaleString("en-US")} <small>{daysLeft === 1 ? "day" : "days"}</small>
          </dd>
        </div>
      </dl>

      <DailyLiters name={amharicName(product)} days={days} />

      <dl className="inv-card-prices">
        <div>
          <dt>Price / 1 L</dt>
          <dd>
            {fmt(price)} <small>{currency}</small>
          </dd>
        </div>
        <div>
          <dt>Price / 0.5 L</dt>
          <dd>
            {fmt(halfPrice)} <small>{currency}</small>
          </dd>
        </div>
        <div>
          <dt>Cost / 1 L</dt>
          <dd>
            {fmt(cost)} <small>{currency}</small>
          </dd>
        </div>
        <div>
          <dt>Profit / 1 L</dt>
          <dd className={margin < 0 ? "is-loss" : "is-profit"}>
            {margin >= 0 ? "+" : ""}
            {fmt(margin)} <small>{marginPct.toFixed(0)}%</small>
          </dd>
        </div>
      </dl>

      <footer className="inv-card-actions">
        <button type="button" className="ui-btn ui-btn--primary ui-btn--sm" onClick={() => onRefill(product)}>
          <Plus size={15} /> Refill tank
        </button>
        <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={() => onEdit(product)}>
          <Pencil size={14} /> Edit
        </button>
        <button
          type="button"
          className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm inv-card-delete"
          aria-label={`Delete ${amharicName(product)}`}
          title="Delete product"
          onClick={() => onDelete(product)}
        >
          <Trash2 size={15} />
        </button>
      </footer>
    </article>
  );
}
