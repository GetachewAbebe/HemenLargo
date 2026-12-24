import React from "react";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { formatSignedAmount } from "../../services/formatters";
import { amharicName } from "../../utils/productName";

const TANK_CAPACITY_LITERS = 600;

const money = (value) => (Number(value) || 0).toLocaleString("en-US", { maximumFractionDigits: 0 });
const liters = (value) => (Number(value) || 0).toLocaleString("en-US", { maximumFractionDigits: 1 });

function ProductPanel({ row, currency }) {
  const { product, sold, daysLeft } = row;
  const name = amharicName(product);
  const stock = Number(product.stockLiters) || 0;
  const isLow = stock <= (Number(product.minStockAlert) || 40);
  const level = Math.min(100, (stock / Math.max(TANK_CAPACITY_LITERS, stock)) * 100);

  return (
    <li
      className={`db-product${isLow ? " is-low" : ""}`}
      style={{ "--tank-color": product.color || "#0d9488", "--tank-level": `${Math.max(level, 3)}%` }}
    >
      <div className="db-tank-vessel" role="img" aria-label={`${name} tank: ${level.toFixed(0)}% full`}>
        <span className="db-tank-liquid" />
        <span className="db-tank-pct">{level.toFixed(0)}%</span>
      </div>
      <div className="db-product-main">
        <div className="db-product-head">
          <h4>{name}</h4>
          {isLow && (
            <span className="ui-badge ui-badge--amber">
              <AlertTriangle size={11} aria-hidden="true" /> {stock <= 0 ? "Empty" : "Refill soon"}
            </span>
          )}
        </div>
        <div className="db-product-stock">
          <strong>{liters(stock)}</strong> L in tank
          {daysLeft !== null && stock > 0 && (
            <span>
              {" "}
              · about {daysLeft.toLocaleString("en-US")} {daysLeft === 1 ? "day" : "days"} left
            </span>
          )}
        </div>
        <dl className="db-product-facts">
          <div>
            <dt>Sold</dt>
            <dd>
              {liters(sold.liters)} <small>L</small>
            </dd>
          </div>
          <div>
            <dt>Revenue</dt>
            <dd>
              {money(sold.revenue)} <small>{currency}</small>
            </dd>
          </div>
          <div>
            <dt>Profit</dt>
            <dd className={sold.profit < 0 ? "is-loss" : "is-profit"}>{formatSignedAmount(sold.profit, 0)}</dd>
          </div>
        </dl>
      </div>
    </li>
  );
}

/** ላርጎ and በረኪና side by side: what is in the tank and what each one earned in the period. */
export default function ProductsCard({ rows, periodLabel, currency, onOpenInventory }) {
  return (
    <section className="ui-card db-card">
      <header className="db-card-head">
        <div>
          <h3>Products</h3>
          <p>In the tank now · sold {periodLabel}</p>
        </div>
        <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={onOpenInventory}>
          Inventory <ArrowRight size={14} aria-hidden="true" />
        </button>
      </header>
      {rows.length === 0 ? (
        <p className="db-empty">No products yet. Add one in Inventory.</p>
      ) : (
        <ul className="db-products">
          {rows.map((row) => (
            <ProductPanel key={row.product.id} row={row} currency={currency} />
          ))}
        </ul>
      )}
    </section>
  );
}
