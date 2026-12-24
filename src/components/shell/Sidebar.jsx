import React, { useEffect } from "react";
import { History, LayoutDashboard, PackageOpen, ReceiptText, ShoppingCart } from "lucide-react";
import { soundFX } from "../../utils/audio";
import { SHOP_LINE, SHOP_NAME } from "../../constants/brand";
import { useApp } from "../../context";
import { useSyncStatus } from "../../hooks/useSyncStatus";

const NAV_ITEMS = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, key: "1" },
  { id: "sales", label: "Sales", icon: ShoppingCart, key: "2" },
  { id: "history", label: "Sales history", shortLabel: "History", icon: History, key: "3" },
  { id: "inventory", label: "Inventory", icon: PackageOpen, key: "4" },
  { id: "expenses", label: "Expenses", icon: ReceiptText, key: "5" },
];

const isTabActive = (itemId, activeTab) =>
  itemId === "sales" ? activeTab === "sales" || activeTab === "pos" : activeTab === itemId;

const isTypingTarget = (target) =>
  target.tagName === "INPUT" ||
  target.tagName === "TEXTAREA" ||
  target.tagName === "SELECT" ||
  target.isContentEditable;

export default function Sidebar({ currentUser, onOpenProfile, onOpenSettings, onNewSale }) {
  const { activeTab, setActiveTab, config, lowStockCount } = useApp();
  const sync = useSyncStatus();

  // Keyboard: 1–4 switch sections, S or Q starts a new sale.
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
      if (document.querySelector("[role='dialog'], .modal-backdrop")) return;
      if (["s", "S", "q", "Q"].includes(e.key)) {
        e.preventDefault();
        soundFX.playPop();
        onNewSale();
        return;
      }
      const item = NAV_ITEMS.find((nav) => nav.key === e.key);
      if (item && !isTabActive(item.id, activeTab)) {
        soundFX.playPop();
        setActiveTab(item.id);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeTab, setActiveTab, onNewSale]);

  const badges = {
    inventory: lowStockCount > 0 ? { text: lowStockCount, tone: "amber", title: `${lowStockCount} tank(s) low on stock` } : null,
  };

  const displayName = currentUser?.fullName || config.ownerName || "Shop user";
  const initials = displayName
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const go = (id) => {
    soundFX.playPop();
    setActiveTab(id);
  };

  return (
    <>
      <aside className="app-sidebar no-print" aria-label="Main">
        <button type="button" className="sidebar-brand" onClick={() => go("dashboard")} title="Go to dashboard">
          <span className="sidebar-logo" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
              <path d="M12 2.5c3.6 4.3 6.5 7.9 6.5 11.4A6.5 6.5 0 0 1 5.5 13.9C5.5 10.4 8.4 6.8 12 2.5Z" fill="#fff" />
              <path d="M9.2 14.6a2.9 2.9 0 0 0 2.9 2.7" stroke="#0d9488" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </span>
          <span className="sidebar-brand-text">
            <span className="sidebar-brand-name">{SHOP_NAME}</span>
            <span className="sidebar-brand-shop">{SHOP_LINE}</span>
          </span>
        </button>

        <nav className="sidebar-nav" aria-label="Sections">
          {NAV_ITEMS.map((item) => {
            const active = isTabActive(item.id, activeTab);
            const badge = badges[item.id];
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`sidebar-link${active ? " is-active" : ""}`}
                aria-current={active ? "page" : undefined}
                onClick={() => go(item.id)}
                title={`${item.label} (${item.key})`}
              >
                <span className="sidebar-icon" aria-hidden="true">
                  <Icon size={20} strokeWidth={active ? 2.3 : 1.9} />
                </span>
                <span className="sidebar-link-label">{item.label}</span>
                {badge && (
                  <span className={`sidebar-count sidebar-count--${badge.tone}`} title={badge.title}>
                    {badge.text}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          {/* One entry point: the profile window holds cloud sync, sound and every shop setting. */}
          <button
            type="button"
            className="sidebar-profile"
            onClick={sync.actionable ? onOpenSettings : onOpenProfile}
            title={`${displayName} · ${sync.label}`}
          >
            <span className="sidebar-avatar">
              {initials || "S"}
              <span className={`sidebar-avatar-dot is-${sync.tone}`} aria-hidden="true" />
            </span>
            <span className="sidebar-profile-text">
              <span className="sidebar-user-name">{displayName}</span>
              <span className={`sidebar-profile-status is-${sync.tone}`}>{sync.label}</span>
            </span>
          </button>
        </div>
      </aside>

      {/* Phones: the same sections as a bottom tab bar */}
      <nav className="app-mobile-nav no-print" aria-label="Sections">
        {NAV_ITEMS.map((item) => {
          const active = isTabActive(item.id, activeTab);
          const badge = badges[item.id];
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className={`mobile-nav-link${active ? " is-active" : ""}`}
              aria-current={active ? "page" : undefined}
              onClick={() => go(item.id)}
            >
              <span className="mobile-nav-icon">
                <Icon size={21} strokeWidth={active ? 2.2 : 1.9} aria-hidden="true" />
                {badge && <span className={`mobile-nav-dot sidebar-count--${badge.tone}`} />}
              </span>
              <span>{item.shortLabel || item.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
