import React, { useMemo, useState } from "react";
import { AlertTriangle, Check, Lock } from "lucide-react";
import { useApp } from "../../context";

const BEREKINA_HINTS = ["berekina", "barikina", "bleach", "በረኪና"];
const LARGO_HINTS = ["largo", "ላርጎ", "soap", "ሳሙና"];

const productText = (p) => `${p.name || ""} ${p.localName || ""} ${p.category || ""}`.toLowerCase();

const priceGroupOf = (product) => {
  const text = productText(product);
  if (BEREKINA_HINTS.some((hint) => text.includes(hint))) return "berekina";
  if (LARGO_HINTS.some((hint) => text.includes(hint))) return "largo";
  return "other";
};

const GROUPS = [
  { id: "largo", title: "Largo", subtitle: "Liquid soap · ላርጎ" },
  { id: "berekina", title: "Berekina", subtitle: "Bleach & sanitizer · በረኪና" },
  { id: "other", title: "Other products", subtitle: "" },
];

const toInput = (value) => (value == null || Number.isNaN(Number(value)) ? "" : String(value));

const draftFor = (products) =>
  Object.fromEntries(
    products.map((p) => [
      p.id,
      {
        liter: toInput(p.pricePerLiter),
        half: toInput(p.pricePerHalfLiter ?? (Number(p.pricePerLiter) || 0) / 2),
      },
    ])
  );

const parsePrice = (text) => {
  const value = Number.parseFloat(text);
  return Number.isFinite(value) ? Number(value.toFixed(2)) : null;
};

/**
 * Selling prices for every tank in one place. Prices still belong to each product, so the
 * register, receipts and Inventory all read the same numbers.
 */
export default function PricesSection() {
  const { products = [], isOwner, currency, handleUpdateProduct, showToast } = useApp();
  const [draft, setDraft] = useState(() => draftFor(products));
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  const groups = useMemo(
    () =>
      GROUPS.map((group) => ({
        ...group,
        items: products.filter((p) => priceGroupOf(p) === group.id),
      })).filter((group) => group.items.length > 0),
    [products]
  );

  // Products added after the dialog opened start from their saved prices.
  const rowFor = (product) => draft[product.id] || draftFor([product])[product.id];

  const changed = products.filter((p) => {
    const row = draft[p.id];
    if (!row) return false;
    return (
      parsePrice(row.liter) !== Number(p.pricePerLiter) ||
      parsePrice(row.half) !== Number(p.pricePerHalfLiter ?? Number(p.pricePerLiter) / 2)
    );
  });

  const update = (id, field) => (e) => {
    setSaved(false);
    setError("");
    setDraft((current) => ({ ...current, [id]: { ...current[id], [field]: e.target.value } }));
  };

  const save = (e) => {
    e.preventDefault();
    for (const product of changed) {
      const row = draft[product.id];
      if (!(parsePrice(row.liter) > 0) || !(parsePrice(row.half) > 0)) {
        setError(`Enter both prices for ${product.name} (more than 0).`);
        return;
      }
    }
    let count = 0;
    for (const product of changed) {
      const row = draft[product.id];
      const ok = handleUpdateProduct(
        { ...product, pricePerLiter: parsePrice(row.liter), pricePerHalfLiter: parsePrice(row.half) },
        { silent: true }
      );
      if (ok) count += 1;
    }
    if (count > 0) {
      showToast(count === 1 ? "Price updated." : `${count} prices updated.`);
      setSaved(true);
    }
  };

  if (products.length === 0) {
    return (
      <div className="set-section">
        <header className="set-head">
          <h3>Prices</h3>
          <p>Add a product in Inventory first, then set its prices here.</p>
        </header>
      </div>
    );
  }

  return (
    <form className="set-section" onSubmit={save}>
      <header className="set-head">
        <h3>Selling prices</h3>
        <p>What customers pay per liter and per half liter. The register uses these prices for every sale.</p>
      </header>

      {!isOwner && (
        <div className="set-alert set-alert--info">
          <Lock size={16} /> Only the shop owner can change prices.
        </div>
      )}
      {error && (
        <div className="set-alert" role="alert">
          <AlertTriangle size={16} /> {error}
        </div>
      )}

      {groups.map((group) => (
        <section key={group.id} className="price-group" aria-label={group.title}>
          <header className="price-group-head">
            <strong>{group.title}</strong>
            {group.subtitle && <span>{group.subtitle}</span>}
          </header>

          {group.items.map((product) => {
            const row = rowFor(product);
            const liter = parsePrice(row.liter) ?? 0;
            const cost = Number(product.costPerLiter) || 0;
            const profit = liter - cost;
            const margin = liter > 0 ? (profit / liter) * 100 : 0;
            const tone = liter <= cost ? "is-bad" : margin < 25 ? "is-warn" : "is-ok";
            return (
              <div key={product.id} className="price-row">
                <div className="price-product">
                  <span className="price-dot" style={{ background: product.color || "var(--primary)" }} />
                  <div>
                    <strong>{product.localName ? `${product.name} · ${product.localName}` : product.name}</strong>
                    <span>{(Number(product.stockLiters) || 0).toFixed(0)} L in tank · cost {cost.toFixed(2)}/L</span>
                  </div>
                </div>

                <label className="price-field">
                  <span>1 L</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    className="form-input"
                    value={row.liter}
                    disabled={!isOwner}
                    onChange={update(product.id, "liter")}
                    aria-label={`${product.name} price per liter`}
                  />
                </label>
                <label className="price-field">
                  <span>0.5 L</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    className="form-input"
                    value={row.half}
                    disabled={!isOwner}
                    onChange={update(product.id, "half")}
                    aria-label={`${product.name} price per half liter`}
                  />
                </label>

                <span className={`price-profit ${tone}`}>
                  {profit >= 0 ? "+" : ""}
                  {profit.toFixed(2)} {currency}/L
                  <small>{liter > 0 ? `${margin.toFixed(0)}% margin` : "No price"}</small>
                </span>
              </div>
            );
          })}
        </section>
      ))}

      {isOwner && (
        <footer className="set-actions">
          {saved && changed.length === 0 && (
            <span className="set-saved" role="status">
              <Check size={15} /> Saved
            </span>
          )}
          {changed.length > 0 && (
            <button type="button" className="ui-btn ui-btn--ghost" onClick={() => setDraft(draftFor(products))}>
              Undo changes
            </button>
          )}
          <button type="submit" className="ui-btn ui-btn--primary" disabled={changed.length === 0}>
            Save prices
          </button>
        </footer>
      )}
    </form>
  );
}
