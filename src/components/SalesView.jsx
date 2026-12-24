import React, { useMemo, useState } from "react";
import { Download, Droplets, Pencil, ReceiptText, Search, Trash2, TrendingUp, Wallet } from "lucide-react";
import StatCard from "./common/StatCard";
import { soundFX } from "../utils/audio";
import { formatEthiopianDate, isSameEthiopianDay, isSameEthiopianMonth } from "../utils/ethiopianDate";
import { formatShopDate, formatShopTime, formatSignedAmount, localDateKey } from "../services/formatters";
import { useNow } from "../hooks/useNow";
import { amharicName, productSearchText } from "../utils/productName";

const PAGE_SIZE = 60;

const DATE_FILTERS = [
  ["all", "All time"],
  ["today", "Today"],
  ["week", "Last 7 days"],
  ["month", "This month"],
];

const PAYMENT_FILTERS = ["all", "Cash", "Telebirr", "CBE Birr"];

const PAYMENT_BADGE = {
  Cash: "ui-badge--emerald",
  Telebirr: "ui-badge--blue",
  "CBE Birr": "ui-badge--teal",
  Credit: "ui-badge--rose",
};

const money = (value) =>
  (Number(value) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const saleLiters = (sale) => sale.items?.reduce((sum, item) => sum + (Number(item.liters) || 0), 0) || 0;

const sameDay = (date, now, calendarSystem) =>
  calendarSystem === "gregorian" ? localDateKey(date) === localDateKey(now) : isSameEthiopianDay(date, now);

const sameMonth = (date, now, calendarSystem) => {
  if (calendarSystem !== "gregorian") return isSameEthiopianMonth(date, now);
  const d = new Date(date);
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
};

const csvCell = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;

export default function SalesView({
  sales,
  calendarSystem = "ethiopian",
  currency = "ETB",
  onSelectReceipt,
  onVoidSale,
  onEditSale,
}) {
  const [query, setQuery] = useState("");
  const [dateFilter, setDateFilter] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const now = useNow();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sales
      .filter((sale) => {
        if (q) {
          const haystack = [
            sale.id,
            sale.customerName,
            sale.customerPhone,
            ...(sale.items || []).map(productSearchText),
          ];
          if (!haystack.some((field) => field?.toLowerCase().includes(q))) return false;
        }
        if (paymentFilter !== "all" && sale.paymentMethod !== paymentFilter) return false;
        if (dateFilter === "today") return sameDay(sale.date, now, calendarSystem);
        if (dateFilter === "week") {
          const days = (now.getTime() - new Date(sale.date).getTime()) / 864e5;
          return days >= 0 && days <= 7;
        }
        if (dateFilter === "month") return sameMonth(sale.date, now, calendarSystem);
        return true;
      })
      .sort((a, b) => new Date(b.date) - new Date(a.date));
  }, [sales, query, dateFilter, paymentFilter, now, calendarSystem]);

  const totals = useMemo(() => {
    const revenue = filtered.reduce((sum, sale) => sum + (sale.total || 0), 0);
    const profit = filtered.reduce((sum, sale) => sum + (sale.profit || 0), 0);
    const liters = filtered.reduce((sum, sale) => sum + saleLiters(sale), 0);
    return { revenue, profit, liters, average: filtered.length ? revenue / filtered.length : 0 };
  }, [filtered]);

  // Group the visible rows by day. A day's count and total include its sales still behind "Show more".
  const groups = useMemo(() => {
    const result = [];
    for (const [index, sale] of filtered.entries()) {
      const key = localDateKey(sale.date);
      let group = result[result.length - 1];
      if (!group || group.key !== key) {
        if (index >= visibleCount) break;
        group = { key, date: sale.date, sales: [], count: 0, total: 0 };
        result.push(group);
      }
      if (index < visibleCount) group.sales.push(sale);
      group.count += 1;
      group.total += sale.total || 0;
    }
    return result;
  }, [filtered, visibleCount]);

  const filtersActive = query || dateFilter !== "all" || paymentFilter !== "all";
  const resetFilters = () => {
    setQuery("");
    setDateFilter("all");
    setPaymentFilter("all");
    setVisibleCount(PAGE_SIZE);
  };

  const exportCsv = () => {
    if (!filtered.length) return;
    soundFX.playPop();
    const header = ["Receipt", "Date", "Time", "Customer", "Phone", "Payment", "Items", "Liters", "Subtotal", "Discount", "Total", "Profit"];
    const rows = filtered.map((sale) =>
      [
        csvCell(sale.id),
        csvCell(formatEthiopianDate(sale.date, "latinShort")),
        csvCell(formatShopTime(sale.date)),
        csvCell(sale.customerName || "Walk-in Customer"),
        csvCell(sale.customerPhone === "N/A" ? "" : sale.customerPhone),
        csvCell(sale.paymentMethod),
        csvCell(sale.items?.map((item) => `${item.liters} L ${amharicName(item)}`).join(" + ")),
        saleLiters(sale).toFixed(2),
        (sale.subtotal ?? sale.total).toFixed(2),
        (sale.discount || 0).toFixed(2),
        sale.total.toFixed(2),
        (sale.profit || 0).toFixed(2),
      ].join(",")
    );
    const blob = new Blob(["\uFEFF" + [header.join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `sukie_sales_${localDateKey()}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const stats = [
    {
      hero: true,
      icon: Wallet,
      label: "Revenue",
      value: money(totals.revenue),
      unit: currency,
      sub: `${filtered.length} ${filtered.length === 1 ? "sale" : "sales"}`,
    },
    {
      icon: TrendingUp,
      tone: totals.profit < 0 ? "var(--accent-rose)" : "var(--accent-emerald)",
      label: "Gross profit",
      value: formatSignedAmount(totals.profit),
      unit: currency,
      sub: totals.revenue > 0 ? `${((totals.profit / totals.revenue) * 100).toFixed(1)}% margin` : "No sales",
    },
    {
      icon: Droplets,
      tone: "var(--accent-cyan)",
      label: "Liters sold",
      value: totals.liters.toFixed(1),
      unit: "L",
      sub: "Across all products",
    },
    {
      icon: ReceiptText,
      tone: "var(--accent-purple)",
      label: "Average sale",
      value: money(totals.average),
      unit: currency,
      sub: "Per receipt",
    },
  ];

  return (
    <div className="sh-history">
      <div className="stat-grid">
        {stats.map(({ label, ...stat }) => (
          <StatCard key={label} label={label} {...stat} />
        ))}
      </div>

      <div className="sh-toolbar">
        <div className="rg-search sh-search">
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            placeholder="Search receipt, customer, phone or product"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setVisibleCount(PAGE_SIZE);
            }}
            aria-label="Search sales"
          />
        </div>
        <div className="rg-segment" role="radiogroup" aria-label="Date range">
          {DATE_FILTERS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={dateFilter === id}
              className={dateFilter === id ? "is-selected" : ""}
              onClick={() => {
                setDateFilter(id);
                setVisibleCount(PAGE_SIZE);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <select
          className="sh-select"
          value={paymentFilter}
          onChange={(e) => {
            setPaymentFilter(e.target.value);
            setVisibleCount(PAGE_SIZE);
          }}
          aria-label="Payment method"
        >
          {PAYMENT_FILTERS.map((method) => (
            <option key={method} value={method}>
              {method === "all" ? "All payments" : method}
            </option>
          ))}
        </select>
        <button type="button" className="ui-btn ui-btn--secondary" onClick={exportCsv} disabled={!filtered.length}>
          <Download size={16} aria-hidden="true" />
          Export CSV
        </button>
      </div>

      <div className="sh-table-card ui-card">
        {filtered.length === 0 ? (
          <div className="sh-empty">
            <ReceiptText size={28} aria-hidden="true" />
            <strong>{sales.length === 0 ? "No sales yet" : "No sales match these filters"}</strong>
            <p>{sales.length === 0 ? "Completed sales will appear here." : "Try another date range or search."}</p>
            {filtersActive && (
              <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={resetFilters}>
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <table className="sh-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Customer</th>
                <th>Items</th>
                <th>Payment</th>
                <th className="num">Total</th>
                <th className="num">Profit</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            {groups.map((group) => (
              <tbody key={group.key}>
                <tr className="sh-day">
                  <th colSpan={4} scope="rowgroup">
                    {sameDay(group.date, now, calendarSystem) ? "Today · " : ""}
                    {formatShopDate(group.date, calendarSystem)}
                    <span className="sh-day-count">
                      {group.count} {group.count === 1 ? "sale" : "sales"}
                    </span>
                  </th>
                  <th className="num" colSpan={1}>
                    <span className="sh-day-total">{money(group.total)}</span>
                  </th>
                  <th colSpan={2} />
                </tr>
                {group.sales.map((sale) => {
                  const profit = sale.profit || 0;
                  const hasPhone = sale.customerPhone && sale.customerPhone !== "N/A";
                  return (
                    <tr key={sale.id} className="sh-row" onClick={() => onSelectReceipt(sale)}>
                      <td className="sh-time">
                        {formatShopTime(sale.date)}
                        <span className="sh-receipt-id" title={sale.id}>
                          {sale.id.slice(0, 17)}
                        </span>
                      </td>
                      <td>
                        <span className="sh-customer">{sale.customerName || "Walk-in Customer"}</span>
                        {hasPhone && <span className="sh-sub">{sale.customerPhone}</span>}
                      </td>
                      <td>
                        <span className="sh-items">
                          {sale.items?.map((item) => (
                            <span key={item.productId} className="sh-item">
                              <i style={{ background: item.color || "#0d9488" }} aria-hidden="true" />
                              {item.liters} L {amharicName(item)}
                            </span>
                          ))}
                        </span>
                      </td>
                      <td>
                        <span className={`ui-badge ${PAYMENT_BADGE[sale.paymentMethod] || ""}`}>{sale.paymentMethod}</span>
                      </td>
                      <td className="num sh-total">{money(sale.total)}</td>
                      <td className={`num ${profit < 0 ? "profit-loss" : "sh-profit"}`}>{formatSignedAmount(profit)}</td>
                      <td className="sh-actions" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="ui-btn ui-btn--ghost ui-btn--sm"
                          onClick={() => onSelectReceipt(sale)}
                          title="View or print receipt"
                        >
                          <ReceiptText size={15} aria-hidden="true" />
                          Receipt
                        </button>
                        {onEditSale && (
                          <button
                            type="button"
                            className="ui-btn ui-btn--ghost ui-btn--sm ui-btn--icon"
                            title={sale.paymentMethod === "Credit" ? "Credit sales can't be edited" : "Edit sale"}
                            disabled={sale.paymentMethod === "Credit"}
                            onClick={() => onEditSale(sale)}
                          >
                            <Pencil size={15} aria-hidden="true" />
                            <span className="sr-only">Edit sale {sale.id}</span>
                          </button>
                        )}
                        {onVoidSale && (
                          <button
                            type="button"
                            className="ui-btn ui-btn--ghost ui-btn--sm ui-btn--icon sh-void"
                            title="Delete sale and return the liters to the tanks"
                            onClick={() => {
                              if (window.confirm(`Delete sale ${sale.id}? The liters sold go back into the tanks.`)) {
                                soundFX.playTrash();
                                onVoidSale(sale);
                              }
                            }}
                          >
                            <Trash2 size={15} aria-hidden="true" />
                            <span className="sr-only">Delete sale {sale.id}</span>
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
        {filtered.length > visibleCount && (
          <div className="sh-more">
            <span>
              Showing {visibleCount} of {filtered.length} sales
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
      </div>
    </div>
  );
}
