import React, { useMemo, useState } from "react";
import { Droplets, Pencil, Trash2 } from "lucide-react";
import { formatShopDate, formatShopTime } from "../../services/formatters";
import { soundFX } from "../../utils/audio";
import { toEthiopianDate } from "../../utils/ethiopianDate";
import { amharicName } from "../../utils/productName";

const PAGE_SIZE = 30;

const fmt = (value) => (Number(value) || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });

/**
 * Every tank refill, newest first, grouped by Ethiopian month.
 *   refills: null while the database has no refill history yet · onEdit / onDelete: owner only
 */
export default function RefillHistory({ refills, products, isConnected, onEdit, onDelete }) {
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const sorted = useMemo(() => [...(refills || [])].sort((a, b) => new Date(b.date) - new Date(a.date)), [refills]);

  // Month totals count the whole month, also beyond "Show more".
  const months = useMemo(() => {
    const groups = new Map();
    sorted.forEach((refill, index) => {
      const eth = toEthiopianDate(refill.date);
      const key = `${eth.year}-${eth.month}`;
      if (!groups.has(key)) groups.set(key, { key, label: `${eth.monthNameEn} ${eth.year}`, liters: 0, count: 0, rows: [] });
      const group = groups.get(key);
      group.liters += refill.liters;
      group.count += 1;
      if (index < visibleCount) group.rows.push(refill);
    });
    return [...groups.values()].filter((group) => group.rows.length > 0);
  }, [sorted, visibleCount]);

  const productOf = (refill) => products.find((p) => p.id === refill.productId);

  const confirmDelete = (refill, name) => {
    const ok = window.confirm(`Delete this refill of ${fmt(refill.liters)} L ${name}? The liters are taken back out of the tank.`);
    if (!ok) return;
    soundFX.playTrash();
    onDelete(refill.id);
  };

  let emptyText = "Press “Refill tank” when you add a new batch. It will be listed here.";
  if (refills === null) {
    emptyText = isConnected
      ? "One step is left: run the file refill_history.sql in Supabase, then reload this page."
      : "The refill history loads when this device is connected to the cloud.";
  }

  return (
    <section className="ui-card sh-table-card rf-card" aria-label="Refill history">
      <header className="rf-head">
        <h3>Refill history</h3>
        <p>Every batch added to the tanks</p>
      </header>
      {sorted.length === 0 ? (
        <div className="sh-empty">
          <Droplets size={26} aria-hidden="true" />
          <strong>{refills === null ? "Refill history isn't ready yet" : "No refills yet"}</strong>
          <p>{emptyText}</p>
        </div>
      ) : (
        <table className="sh-table rf-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Product</th>
              <th className="num">Liters</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          {months.map((month) => (
            <tbody key={month.key}>
              <tr className="sh-day">
                <th colSpan={2} scope="rowgroup">
                  {month.label}
                  <span className="sh-day-count">
                    {month.count} {month.count === 1 ? "refill" : "refills"}
                  </span>
                </th>
                <th className="num">
                  <span className="sh-day-total">{fmt(month.liters)} L</span>
                </th>
                <th />
              </tr>
              {month.rows.map((refill) => {
                const product = productOf(refill);
                const name = amharicName(product || { name: refill.productName }) || "Product";
                return (
                  <tr key={refill.id} className="sh-row">
                    <td className="sh-time">
                      {formatShopDate(refill.date)}
                      <span className="sh-sub">{formatShopTime(refill.date)}</span>
                    </td>
                    <td>
                      <span className="sh-item">
                        <i style={{ background: product?.color || "#94a3b8" }} aria-hidden="true" />
                        {name}
                      </span>
                      {!product && <span className="sh-sub">Old product record</span>}
                    </td>
                    <td className="num sh-total">{fmt(refill.liters)} L</td>
                    <td className="sh-actions">
                      {product && onEdit && (
                        <button
                          type="button"
                          className="ui-btn ui-btn--ghost ui-btn--sm ui-btn--icon"
                          title="Edit refill"
                          onClick={() => onEdit(refill)}
                        >
                          <Pencil size={15} aria-hidden="true" />
                          <span className="sr-only">
                            Edit refill of {fmt(refill.liters)} L {name}
                          </span>
                        </button>
                      )}
                      {product && onDelete && (
                        <button
                          type="button"
                          className="ui-btn ui-btn--ghost ui-btn--sm ui-btn--icon sh-void"
                          title="Delete refill and take its liters out of the tank"
                          onClick={() => confirmDelete(refill, name)}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                          <span className="sr-only">
                            Delete refill of {fmt(refill.liters)} L {name}
                          </span>
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      )}
      {sorted.length > visibleCount && (
        <div className="sh-more">
          <span>
            Showing {visibleCount} of {sorted.length} refills
          </span>
          <button
            type="button"
            className="ui-btn ui-btn--secondary ui-btn--sm"
            onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
          >
            Show more
          </button>
        </div>
      )}
    </section>
  );
}
