import React, { useEffect, useState } from "react";
import {
  ChevronsUpDown,
  Cloud,
  CloudOff,
  HandCoins,
  LayoutDashboard,
  PackageOpen,
  Plus,
  ReceiptText,
  RefreshCw,
  Settings,
  ShoppingCart,
  TriangleAlert,
  Volume2,
  VolumeX,
} from "lucide-react";
import { soundFX } from "../../utils/audio";
import { useApp } from "../../context";

const NAV_ITEMS = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, key: "1" },
  { id: "sales", label: "Sales", icon: ShoppingCart, key: "2" },
  { id: "inventory", label: "Inventory", icon: PackageOpen, key: "3" },
  { id: "expenses", label: "Expenses", icon: ReceiptText, key: "4" },
  { id: "debts", label: "Customer credit", shortLabel: "Credit", icon: HandCoins, key: "5" },
];

const isTabActive = (itemId, activeTab) =>
  itemId === "sales" ? activeTab === "sales" || activeTab === "pos" : activeTab === itemId;

const isTypingTarget = (target) =>
  target.tagName === "INPUT" ||
  target.tagName === "TEXTAREA" ||
  target.tagName === "SELECT" ||
  target.isContentEditable;

function useSyncStatus() {
  const { cloudStatus, syncIssues } = useApp();
  const issues = syncIssues?.length || 0;
  switch (cloudStatus) {
    case "connected":
      return { tone: "ok", icon: Cloud, label: "All changes synced" };
    case "pending":
      return { tone: "busy", icon: RefreshCw, label: "Syncing changes…", spin: true };
    case "connecting":
      return { tone: "busy", icon: RefreshCw, label: "Connecting…", spin: true };
    case "error":
      return {
        tone: "error",
        icon: TriangleAlert,
        label: issues ? `${issues} sync issue${issues === 1 ? "" : "s"}` : "Sync error",
        actionable: issues > 0,
      };
    default:
      return { tone: "offline", icon: CloudOff, label: "Offline · saved on device" };
  }
}

export default function Sidebar({ currentUser, onOpenProfile, onOpenSettings, onNewSale }) {
  const { activeTab, setActiveTab, config, lowStockCount, unpaidDebtsCount, role } = useApp();
  const [isMuted, setIsMuted] = useState(() => soundFX.isMuted());
  const sync = useSyncStatus();

  useEffect(() => soundFX.subscribe((muted) => setIsMuted(muted)), []);

  // Keyboard: 1–5 switch sections, S or Q starts a new sale.
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
      if (document.querySelector("[role='dialog'], .modal-backdrop, .receipt-modal-backdrop")) return;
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
    debts: unpaidDebtsCount > 0 ? { text: unpaidDebtsCount, tone: "rose", title: `${unpaidDebtsCount} open credit account(s)` } : null,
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

  const SyncIcon = sync.icon;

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
            <span className="sidebar-brand-name">Sukie</span>
            <span className="sidebar-brand-shop">{config.shopName || "Liquid soap shop"}</span>
          </span>
        </button>

        <button
          type="button"
          className="ui-btn ui-btn--primary ui-btn--block sidebar-new-sale"
          onClick={() => {
            soundFX.playPop();
            onNewSale();
          }}
          title="Start a new sale (S)"
        >
          <Plus size={18} strokeWidth={2.4} aria-hidden="true" />
          <span>New sale</span>
          <span className="sidebar-new-sale-kbd" aria-hidden="true">S</span>
        </button>

        <nav className="sidebar-nav" aria-label="Sections">
          <span className="sidebar-section-label">Menu</span>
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
                <Icon size={19} strokeWidth={active ? 2.2 : 1.9} aria-hidden="true" />
                <span className="sidebar-link-label">{item.label}</span>
                {badge ? (
                  <span className={`sidebar-count sidebar-count--${badge.tone}`} title={badge.title}>
                    {badge.text}
                  </span>
                ) : (
                  <span className="sidebar-link-kbd" aria-hidden="true">{item.key}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <button
            type="button"
            className={`sidebar-sync sidebar-sync--${sync.tone}`}
            onClick={sync.actionable ? onOpenSettings : undefined}
            disabled={!sync.actionable}
            aria-live="polite"
            title={sync.actionable ? "Review sync issues in Settings" : sync.label}
          >
            <SyncIcon size={15} strokeWidth={2.2} className={sync.spin ? "spin" : undefined} aria-hidden="true" />
            <span>{sync.label}</span>
          </button>

          <div className="sidebar-utility-row">
            <button type="button" className="sidebar-utility" onClick={onOpenSettings} title="Shop settings">
              <Settings size={17} aria-hidden="true" />
              <span>Settings</span>
            </button>
            <button
              type="button"
              className="sidebar-utility sidebar-utility--icon"
              onClick={() => {
                const muted = soundFX.toggleMute();
                setIsMuted(muted);
                if (!muted) soundFX.playPop();
              }}
              title={isMuted ? "Sounds off (click to turn on)" : "Sounds on (click to mute)"}
              aria-pressed={!isMuted}
            >
              {isMuted ? <VolumeX size={17} aria-hidden="true" /> : <Volume2 size={17} aria-hidden="true" />}
              <span className="sr-only">{isMuted ? "Turn sounds on" : "Mute sounds"}</span>
            </button>
          </div>

          <button type="button" className="sidebar-user" onClick={onOpenProfile} title="Your profile">
            <span className="sidebar-avatar" aria-hidden="true">{initials || "S"}</span>
            <span className="sidebar-user-text">
              <span className="sidebar-user-name">{displayName}</span>
              <span className="sidebar-user-role">{role === "cashier" ? "Cashier" : "Owner"}</span>
            </span>
            <ChevronsUpDown size={16} className="sidebar-user-chevron" aria-hidden="true" />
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
