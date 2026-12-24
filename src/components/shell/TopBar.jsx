import React from "react";
import { CalendarDays, Plus } from "lucide-react";
import { useApp } from "../../context";
import { useNow } from "../../hooks/useNow";
import { formatEthiopianDate } from "../../utils/ethiopianDate";

const PAGES = {
  dashboard: { title: "Dashboard", subtitle: "How the shop is doing today" },
  sales: { title: "Sales", subtitle: "Ring up refills and review receipts" },
  pos: { title: "Sales", subtitle: "Ring up refills and review receipts" },
  inventory: { title: "Inventory", subtitle: "Tank levels, prices and restocks" },
  expenses: { title: "Expenses", subtitle: "What the shop spends" },
  debts: { title: "Customer credit", subtitle: "Open balances and repayments" },
};

const greeting = (hour) => (hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening");

const initialsOf = (name) =>
  (name || "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("") || "?";

export default function TopBar({ userName, onNewSale, onOpenAccount }) {
  const { activeTab, config, syncIssues = [] } = useApp();
  const now = useNow(15_000);
  const page = PAGES[activeTab] || PAGES.dashboard;
  const firstName = (userName || "").trim().split(" ")[0];
  const subtitle =
    activeTab === "dashboard" && firstName ? `${greeting(now.getHours())}, ${firstName}` : page.subtitle;

  const isEthiopian = config.calendarSystem !== "gregorian";
  const gregorian = now.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", year: "numeric" });
  const primaryDate = isEthiopian ? formatEthiopianDate(now, "latin") : gregorian;
  const time = now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const secondary = isEthiopian
    ? `${now.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })} · ${time}`
    : time;

  return (
    <header className="app-topbar no-print">
      <div className="topbar-titles">
        <h1 className="topbar-title">{page.title}</h1>
        <p className="topbar-subtitle">{subtitle}</p>
      </div>

      <div className="topbar-right">
        <div className="topbar-date" title={isEthiopian ? `${gregorian}, ${time}` : undefined}>
          <CalendarDays size={18} className="topbar-date-icon" aria-hidden="true" />
          <div className="topbar-date-text">
            <span className="topbar-date-primary">{primaryDate}</span>
            <span className="topbar-date-secondary">{secondary}</span>
          </div>
        </div>
        <button type="button" className="ui-btn ui-btn--primary topbar-new-sale" onClick={onNewSale}>
          <Plus size={18} strokeWidth={2.4} aria-hidden="true" />
          <span>New sale</span>
        </button>
        {/* Phones have no sidebar, so this is their way into the profile and settings. */}
        <button
          type="button"
          className="topbar-account"
          onClick={() => onOpenAccount?.(syncIssues.length ? "settings" : "profile")}
          aria-label={syncIssues.length ? "Account and settings, sync problems need attention" : "Account and settings"}
        >
          {initialsOf(userName)}
          {syncIssues.length > 0 && <span className="topbar-account-dot" aria-hidden="true" />}
        </button>
      </div>
    </header>
  );
}
