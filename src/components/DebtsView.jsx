import React, { useMemo, useState } from "react";
import { Check, ChevronDown, Copy, HandCoins, Phone, Search, Trash2, UserPlus } from "lucide-react";
import { soundFX } from "../utils/audio";
import { useApp } from "../context";
import { useNow } from "../hooks/useNow";
import { formatShopDate, formatShopTime } from "../services/formatters";
import { debtBalance } from "../services/dashboardStats";
import ReceivePaymentModal from "./debts/ReceivePaymentModal";
import AddCreditModal from "./debts/AddCreditModal";

const EMPTY_ARR = [];
const DAY_MS = 24 * 60 * 60 * 1000;

const FILTERS = [
  ["open", "Open"],
  ["overdue", "Overdue"],
  ["settled", "Settled"],
  ["all", "All"],
];

const money = (value, digits = 2) =>
  (Number(value) || 0).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

function describeDue(daysLeft) {
  if (daysLeft === null) return { text: "No due date", tone: "" };
  if (daysLeft < 0) return { text: `${-daysLeft} ${daysLeft === -1 ? "day" : "days"} overdue`, tone: "is-overdue" };
  if (daysLeft === 0) return { text: "Due today", tone: "is-soon" };
  if (daysLeft === 1) return { text: "Due tomorrow", tone: "is-soon" };
  return { text: `Due in ${daysLeft} days`, tone: daysLeft <= 3 ? "is-soon" : "" };
}

export default function DebtsView() {
  const context = useApp();
  const debts = context.debts ?? EMPTY_ARR;
  const config = context.config ?? {};
  const currency = config.currency || "ETB";
  const calendarSystem = config.calendarSystem || "ethiopian";
  const { handleRecordDebtRepayment, handleCreateDebt, handleDeleteDebt, isOwner } = context;

  const now = useNow(60_000);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("open");
  const [expandedId, setExpandedId] = useState(null);
  const [payingDebt, setPayingDebt] = useState(null);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [copiedId, setCopiedId] = useState(null);

  const records = useMemo(() => {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    return debts.map((d) => {
      const balance = debtBalance(d);
      const settled = d.status === "Settled" || balance <= 0;
      const due = d.dueDate ? new Date(`${String(d.dueDate).slice(0, 10)}T00:00:00`).getTime() : NaN;
      const daysLeft = settled || !Number.isFinite(due) ? null : Math.round((due - today) / DAY_MS);
      return { ...d, balance, settled, daysLeft, overdue: daysLeft !== null && daysLeft < 0 };
    });
  }, [debts, now]);

  const stats = useMemo(() => {
    const open = records.filter((d) => !d.settled);
    const overdue = open.filter((d) => d.overdue);
    return {
      outstanding: open.reduce((sum, d) => sum + d.balance, 0),
      openCount: open.length,
      customers: new Set(open.map((d) => (d.customerName || "").trim().toLowerCase())).size,
      overdueAmount: overdue.reduce((sum, d) => sum + d.balance, 0),
      overdueCount: overdue.length,
      collected: records.reduce((sum, d) => sum + (Number(d.paidAmount) || 0), 0),
      settledCount: records.length - open.length,
    };
  }, [records]);

  const counts = {
    open: stats.openCount,
    overdue: stats.overdueCount,
    settled: stats.settledCount,
    all: records.length,
  };

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records
      .filter((d) => {
        if (filter === "open" && d.settled) return false;
        if (filter === "overdue" && !d.overdue) return false;
        if (filter === "settled" && !d.settled) return false;
        if (!q) return true;
        return [d.customerName, d.customerPhone, d.notes, d.saleId].some((v) => v && String(v).toLowerCase().includes(q));
      })
      .sort((a, b) => {
        if (a.settled !== b.settled) return a.settled ? 1 : -1;
        if (!a.settled) return (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity);
        return new Date(b.date) - new Date(a.date);
      });
  }, [records, filter, query]);

  const customers = useMemo(() => {
    const map = new Map();
    debts.forEach((d) => {
      if (d.customerName && !map.has(d.customerName)) {
        map.set(d.customerName, { name: d.customerName, phone: d.customerPhone !== "N/A" ? d.customerPhone : "" });
      }
    });
    return [...map.values()];
  }, [debts]);

  const copyReminder = (debt) => {
    soundFX.playPop();
    const shop = config.shopName || "Sukie Liquid Soap";
    const phone = config.phone || "";
    // Customers read Amharic, so the reminder text stays in Amharic.
    const msg = `ሰላም ${debt.customerName}፣ ከ${shop} የወሰዱት ያልተከፈለ ቀሪ ሂሳብ ${debt.balance.toLocaleString()} ${currency} አለብዎት። እባክዎ በቴሌብር ወይም በባንክ በ${phone} ይክፈሉ። እናመሰግናለን!`;
    navigator.clipboard?.writeText(msg).then(() => {
      setCopiedId(debt.id);
      setTimeout(() => setCopiedId(null), 2500);
    });
  };

  const summary = [
    {
      label: "Outstanding",
      value: money(stats.outstanding),
      unit: currency,
      sub: `${stats.customers} ${stats.customers === 1 ? "customer" : "customers"} · ${stats.openCount} open`,
      tone: stats.outstanding > 0 ? "loss" : undefined,
    },
    {
      label: "Overdue",
      value: money(stats.overdueAmount),
      unit: currency,
      sub: stats.overdueCount ? `${stats.overdueCount} past their due date` : "Nothing overdue",
      tone: stats.overdueCount ? "loss" : undefined,
    },
    { label: "Collected so far", value: money(stats.collected), unit: currency, sub: "All repayments received", tone: "profit" },
    { label: "Settled", value: stats.settledCount, unit: "accounts", sub: "Paid in full" },
  ];

  return (
    <div className="pg-page animate-fade">
      <div className="sh-stats">
        {summary.map((stat) => (
          <div key={stat.label} className="sh-stat ui-card">
            <span className="sh-stat-label">{stat.label}</span>
            <strong className={`sh-stat-value${stat.tone ? ` is-${stat.tone}` : ""}`}>
              {stat.value} <small>{stat.unit}</small>
            </strong>
            <span className="sh-stat-sub">{stat.sub}</span>
          </div>
        ))}
      </div>

      <div className="sh-toolbar">
        <div className="rg-search sh-search">
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            placeholder="Search name, phone or receipt"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search credit"
          />
        </div>
        <div className="rg-segment" role="radiogroup" aria-label="Status">
          {FILTERS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={filter === id}
              className={filter === id ? "is-selected" : ""}
              onClick={() => setFilter(id)}
            >
              {label} <span className="cr-count">{counts[id]}</span>
            </button>
          ))}
        </div>
        <button type="button" className="ui-btn ui-btn--primary pg-toolbar-end" onClick={() => setIsAddOpen(true)}>
          <UserPlus size={17} /> Add credit
        </button>
      </div>

      <div className="ui-card cr-list">
        {visible.length === 0 ? (
          <div className="pg-empty">
            <HandCoins size={28} />
            <strong>
              {records.length === 0 ? "No customer credit yet" : filter === "open" && !query ? "Everyone has paid" : "Nothing matches"}
            </strong>
            <span>
              {records.length === 0
                ? "Credit sales from the register show up here automatically."
                : filter === "open" && !query
                  ? "There are no open balances right now."
                  : "Try another filter or search."}
            </span>
          </div>
        ) : (
          visible.map((debt) => {
            const due = describeDue(debt.daysLeft);
            const paidPct = Math.min(100, ((Number(debt.paidAmount) || 0) / (Number(debt.totalAmount) || 1)) * 100);
            const expanded = expandedId === debt.id;
            const hasPhone = debt.customerPhone && debt.customerPhone !== "N/A";
            const payments = debt.payments || [];
            return (
              <div key={debt.id} className={`cr-row${debt.settled ? " is-settled" : ""}${debt.overdue ? " is-overdue" : ""}`}>
                <div className="cr-main">
                  <span className="cr-avatar" aria-hidden="true">
                    {debt.settled ? <Check size={16} /> : (debt.customerName || "?").trim().charAt(0).toUpperCase()}
                  </span>

                  <div className="cr-who">
                    <span className="cr-name">{debt.customerName || "Customer"}</span>
                    <span className="cr-sub">
                      {hasPhone && (
                        <a href={`tel:${debt.customerPhone}`} className="cr-phone">
                          <Phone size={12} /> {debt.customerPhone}
                        </a>
                      )}
                      <span>Taken {formatShopDate(debt.date, calendarSystem)}</span>
                    </span>
                  </div>

                  <div className="cr-due">
                    {debt.settled ? (
                      <span className="ui-badge ui-badge--emerald">Settled</span>
                    ) : (
                      <span className={`cr-due-text ${due.tone}`}>{due.text}</span>
                    )}
                    {!debt.settled && debt.dueDate && (
                      <span className="cr-sub">{formatShopDate(`${debt.dueDate}T00:00:00`, calendarSystem)}</span>
                    )}
                  </div>

                  <div className="cr-progress">
                    <div className="cr-bar" aria-hidden="true">
                      <span style={{ width: `${paidPct}%` }} />
                    </div>
                    <span className="cr-sub">
                      Paid {money(debt.paidAmount, 0)} of {money(debt.totalAmount, 0)}
                    </span>
                  </div>

                  <div className="cr-balance">
                    <strong>{money(debt.balance)}</strong>
                    <span className="cr-sub">{debt.settled ? "Nothing owed" : `${currency} owed`}</span>
                  </div>

                  <div className="cr-actions">
                    {!debt.settled && (
                      <button
                        type="button"
                        className="ui-btn ui-btn--primary ui-btn--sm"
                        onClick={() => {
                          soundFX.playPop();
                          setPayingDebt(debt);
                        }}
                      >
                        <HandCoins size={15} /> Receive
                      </button>
                    )}
                    {!debt.settled && (
                      <button
                        type="button"
                        className="ui-btn ui-btn--ghost ui-btn--sm ui-btn--icon"
                        onClick={() => copyReminder(debt)}
                        title="Copy an SMS reminder (Amharic) to send to the customer"
                        aria-label="Copy reminder message"
                      >
                        {copiedId === debt.id ? <Check size={15} /> : <Copy size={15} />}
                      </button>
                    )}
                    <button
                      type="button"
                      className={`ui-btn ui-btn--ghost ui-btn--sm ui-btn--icon cr-expand${expanded ? " is-open" : ""}`}
                      onClick={() => setExpandedId(expanded ? null : debt.id)}
                      aria-expanded={expanded}
                      title="Payments and details"
                      aria-label="Show payments and details"
                    >
                      <ChevronDown size={16} />
                    </button>
                  </div>
                </div>

                {expanded && (
                  <div className="cr-details">
                    <div className="cr-details-col">
                      <h4>Payments</h4>
                      {payments.length === 0 ? (
                        <p className="cr-sub">No payments yet.</p>
                      ) : (
                        <ul className="cr-payments">
                          {payments.map((p, i) => (
                            <li key={p.id || i}>
                              <strong>+{money(p.amount)}</strong>
                              <span>{p.paymentMethod || "Cash"}</span>
                              <span className="cr-sub">
                                {formatShopDate(p.date, calendarSystem)} · {formatShopTime(p.date)}
                              </span>
                              {p.note && <em>{p.note}</em>}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div className="cr-details-col">
                      <h4>Details</h4>
                      <dl className="cr-facts">
                        <div>
                          <dt>Receipt</dt>
                          <dd>{debt.saleId || "—"}</dd>
                        </div>
                        <div>
                          <dt>Note</dt>
                          <dd>{debt.notes || "—"}</dd>
                        </div>
                      </dl>
                      {isOwner && (
                        <button
                          type="button"
                          className="ui-btn ui-btn--ghost ui-btn--sm cr-delete"
                          onClick={() => {
                            if (window.confirm(`Delete the credit record for "${debt.customerName}"?`)) {
                              handleDeleteDebt(debt.id);
                            }
                          }}
                        >
                          <Trash2 size={14} /> Delete record
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {payingDebt && (
        <ReceivePaymentModal
          key={payingDebt.id}
          debt={payingDebt}
          currency={currency}
          onClose={() => setPayingDebt(null)}
          onSave={(id, amount, method, note) => {
            soundFX.playCheckoutChime();
            handleRecordDebtRepayment(id, amount, method, note);
            setPayingDebt(null);
          }}
        />
      )}

      {isAddOpen && (
        <AddCreditModal
          currency={currency}
          customers={customers}
          onClose={() => setIsAddOpen(false)}
          onSave={(record) => {
            soundFX.playSuccess();
            handleCreateDebt(record);
            setIsAddOpen(false);
          }}
        />
      )}
    </div>
  );
}
