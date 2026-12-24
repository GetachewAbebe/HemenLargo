import React, { useMemo, useState } from "react";
import { Building2, Droplet, FlaskConical, Pencil, Plus, Search, Trash2, Users, Wallet } from "lucide-react";
import StatCard from "./common/StatCard";
import { paymentLabel } from "../constants/payments";
import { useApp } from "../context";
import { useNow } from "../hooks/useNow";
import { formatShopDate, formatShopTime } from "../services/formatters";
import {
  PERIODS,
  filterByWindow,
  getPeriodRange,
} from "../services/dashboardStats";
import ExpenseFormModal from "./expenses/ExpenseFormModal";
import {
  EXPENSE_CATEGORIES,
  categoryInfo,
  normalizeExpenseCategory,
} from "./expenses/expenseCategories";

const EMPTY_ARR = [];
// Older records can have a category that no longer exists; they count as Other.
const NAMED_IDS = new Set(EXPENSE_CATEGORIES.map((c) => c.id).filter((id) => id !== "Other"));
const groupIdOf = (expense) => {
  const id = normalizeExpenseCategory(expense.category);
  return NAMED_IDS.has(id) ? id : "Other";
};
const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`;

const money = (value, digits = 2) =>
  (Number(value) || 0).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

export default function ExpensesView() {
  const context = useApp();
  const expenses = context.expenses ?? EMPTY_ARR;
  const config = context.config ?? {};
  const currency = config.currency || "ETB";
  const calendarSystem = config.calendarSystem || "ethiopian";
  const { handleAddExpense, handleDeleteExpense, handleUpdateExpense, isOwner } = context;

  const now = useNow(60_000);
  const [period, setPeriod] = useState("month");
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);

  const range = useMemo(
    () => getPeriodRange(period, now, calendarSystem),
    [period, now, calendarSystem],
  );
  const periodExpenses = useMemo(
    () => (range ? filterByWindow(expenses, range.start, range.end) : expenses),
    [expenses, range],
  );

  const totals = useMemo(() => {
    const byCategory = Object.fromEntries(
      EXPENSE_CATEGORIES.map((c) => [
        c.id,
        { amount: 0, count: 0, liters: 0 },
      ]),
    );
    let total = 0;
    periodExpenses.forEach((e) => {
      const amount = parseFloat(e.amount) || 0;
      total += amount;
      const bucket =
        byCategory[normalizeExpenseCategory(e.category)] || byCategory.Other;
      bucket.amount += amount;
      bucket.count += 1;
      bucket.liters += parseFloat(e.litersBought) || 0;
    });
    return { total, byCategory };
  }, [periodExpenses]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return periodExpenses
      .filter((e) => category === "all" || groupIdOf(e) === category)
      .filter(
        (e) =>
          !q ||
          [e.title, e.notes, e.category].some(
            (v) => v && String(v).toLowerCase().includes(q),
          ),
      )
      .sort((a, b) => new Date(b.date) - new Date(a.date));
  }, [periodExpenses, category, query]);

  // The list in four parts, one per category. Empty parts are left out while searching or filtering.
  const groups = useMemo(() => {
    const showEmpty = category === "all" && !query.trim();
    return EXPENSE_CATEGORIES.map((c) => {
      const items = visible.filter((e) => groupIdOf(e) === c.id);
      return { ...c, items, total: items.reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0) };
    }).filter((group) => showEmpty || group.items.length > 0);
  }, [visible, category, query]);

  const periodLabel = PERIODS.find((p) => p.id === period)?.label.toLowerCase();
  const chemical = totals.byCategory.Chemical;

  const stats = [
    {
      hero: true,
      icon: Wallet,
      tone: "var(--accent-rose)",
      label: "Total spent",
      value: money(totals.total),
      unit: currency,
      sub: `${plural(periodExpenses.length, "expense")} · ${periodLabel}`,
    },
    {
      icon: FlaskConical,
      tone: "#0d9488",
      label: "Chemicals",
      value: money(chemical.amount),
      unit: currency,
      sub: chemical.liters > 0 ? `${chemical.liters.toLocaleString("en-US")} L bought` : plural(chemical.count, "purchase"),
    },
    {
      icon: Users,
      tone: "#2563eb",
      label: "Salaries",
      value: money(totals.byCategory.Salary.amount),
      unit: currency,
      sub: plural(totals.byCategory.Salary.count, "payment"),
    },
    {
      icon: Building2,
      tone: "#d97706",
      label: "Rent",
      value: money(totals.byCategory.Rent.amount),
      unit: currency,
      sub: plural(totals.byCategory.Rent.count, "payment"),
    },
    {
      icon: Droplet,
      tone: "#64748b",
      label: "Other",
      value: money(totals.byCategory.Other.amount),
      unit: currency,
      sub: "Water, salt and the rest",
    },
  ];

  return (
    <div className="pg-page animate-fade">
      <div className="stat-grid stat-grid--five">
        {stats.map(({ label, ...stat }) => (
          <StatCard key={label} label={label} {...stat} />
        ))}
      </div>

      <div className="sh-toolbar">
        <div className="rg-search sh-search">
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            placeholder="Search expenses or notes"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search expenses"
          />
        </div>
        <div className="rg-segment" role="radiogroup" aria-label="Period">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={period === p.id}
              className={period === p.id ? "is-selected" : ""}
              onClick={() => setPeriod(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
        <select
          className="sh-select"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Category"
        >
          <option value="all">All categories</option>
          {EXPENSE_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="ui-btn ui-btn--primary pg-toolbar-end"
          onClick={() => setIsFormOpen(true)}
        >
          <Plus size={17} /> Record expense
        </button>
      </div>

      <div className="ex-body">
        <div className="ui-card sh-table-card">
          {visible.length === 0 ? (
            <div className="pg-empty">
              <Wallet size={28} />
              <strong>
                {expenses.length === 0
                  ? "No expenses recorded yet"
                  : "No expenses match"}
              </strong>
              <span>
                {expenses.length === 0
                  ? "Record chemical purchases, salaries, rent, water and salt to see your real profit."
                  : "Try another period, category or search."}
              </span>
            </div>
          ) : (
            <table className="sh-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Expense</th>
                  <th>Paid with</th>
                  <th className="num">Amount</th>
                  {isOwner && <th aria-label="Actions" />}
                </tr>
              </thead>
              {groups.map((group) => (
                <tbody key={group.id} style={{ "--group-color": group.color }}>
                  <tr className="sh-day ex-group">
                    <th colSpan={3} scope="rowgroup">
                      {group.label}
                      <span className="sh-day-count">{plural(group.items.length, "expense")}</span>
                    </th>
                    <th className="num">
                      <span className="sh-day-total">{money(group.total)}</span>
                    </th>
                    {isOwner && <th />}
                  </tr>
                  {group.items.map((exp) => {
                    // An older record under Other keeps showing what it was filed as.
                    const oldCategory = group.id === "Other" ? categoryInfo(exp.category).label : "Other";
                    return (
                      <tr key={exp.id} className="sh-row is-static">
                        <td className="sh-time">
                          {formatShopDate(exp.date, calendarSystem)}
                          <span className="sh-sub">{formatShopTime(exp.date)}</span>
                        </td>
                        <td>
                          <span className="sh-customer">
                            {exp.title || "Expense"}
                          </span>
                          {oldCategory !== "Other" && <span className="sh-sub">{oldCategory}</span>}
                          {exp.notes && (
                            <span className="sh-sub ex-note">{exp.notes}</span>
                          )}
                        </td>
                        <td className="ex-method">{paymentLabel(exp.paymentMethod)}</td>
                        <td className="num ex-amount">{money(exp.amount)}</td>
                        {isOwner && (
                          <td className="sh-actions">
                            <button
                              type="button"
                              className="ui-btn ui-btn--ghost ui-btn--sm ui-btn--icon"
                              title="Edit expense"
                              aria-label={`Edit ${exp.title}`}
                              onClick={() => setEditingExpense(exp)}
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              className="ui-btn ui-btn--ghost ui-btn--sm ui-btn--icon sh-void"
                              title="Delete expense"
                              aria-label={`Delete ${exp.title}`}
                              onClick={() => {
                                if (
                                  window.confirm(`Delete expense "${exp.title}"?`)
                                )
                                  handleDeleteExpense(exp.id);
                              }}
                            >
                              <Trash2 size={15} />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>
          )}
        </div>

        {totals.total > 0 && (
          <section className="ui-card db-card ex-split" aria-label="Spending by category">
            <header className="db-card-head">
              <div>
                <h3>Where the money went</h3>
                <p>Share of spending, {periodLabel}</p>
              </div>
            </header>
            <ul className="db-mix">
              {EXPENSE_CATEGORIES.map((c) => {
                  const { amount, count } = totals.byCategory[c.id];
                  const share = (amount / totals.total) * 100;
                  return (
                    <li key={c.id} style={{ "--mix-color": c.color }}>
                      <div className="db-mix-main">
                        <div className="db-mix-line">
                          <span className="db-mix-name">{c.label}</span>
                          <span className="db-mix-amount">
                            {money(amount, 0)} <small>{currency}</small>
                          </span>
                        </div>
                        <div className="db-mix-bar" aria-hidden="true">
                          <span style={{ width: `${share}%` }} />
                        </div>
                        <div className="db-mix-meta">
                          {share.toFixed(0)}% · {plural(count, "expense")}
                        </div>
                      </div>
                    </li>
                  );
                })}
            </ul>
          </section>
        )}
      </div>

      <ExpenseFormModal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        onSave={handleAddExpense}
        currency={currency}
      />

      {editingExpense && (
        <ExpenseFormModal
          key={editingExpense.id}
          isOpen
          expense={editingExpense}
          onClose={() => setEditingExpense(null)}
          onSave={handleUpdateExpense}
          currency={currency}
        />
      )}
    </div>
  );
}
