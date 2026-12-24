import React, { useState } from "react";
import { Check, Download, RefreshCw, RotateCcw, Trash2, Upload, Volume2, VolumeX } from "lucide-react";
import { exportAllDataAsJSON } from "../utils/storage";
import { soundFX } from "../utils/audio";
import { formatEthiopianDate } from "../utils/ethiopianDate";
import { useApp } from "../context";
import { useSyncStatus } from "../hooks/useSyncStatus";
import { formatShopDate, formatShopTime, localDateKey } from "../services/formatters";
import { amharicName } from "../utils/productName";

const OPERATION_LABELS = {
  sale: "Sale",
  sale_update: "Sale edit",
  void_sale: "Delete sale",
  clear_sales: "Clear all sales",
  stock_update: "Stock update",
  product_upsert: "Product change",
  product_restock: "Restock",
  stock_correction: "Stock correction",
  product_delete: "Delete product",
  expense_upsert: "Expense",
  expense_update: "Expense edit",
  expense_delete: "Delete expense",
  debt_upsert: "New credit",
  debt_delete: "Delete credit",
  debt_payment: "Credit repayment",
  config_upsert: "Shop settings",
  initial_products: "Starter products",
};

const describeOperation = (op, currency) => {
  const p = op.payload || {};
  switch (op.type) {
    case "sale":
    case "sale_update":
      return `${p.id} · ${Number(p.total || 0).toFixed(2)} ${currency}`;
    case "void_sale":
      return p.saleId;
    case "product_upsert":
      return amharicName(p);
    case "product_restock":
      return `${p.liters} L → ${p.productId}`;
    case "stock_correction":
      return `${p.change > 0 ? "+" : ""}${p.change} L`;
    case "expense_upsert":
    case "expense_update":
      return `${p.title} · ${Number(p.amount || 0).toFixed(2)} ${currency}`;
    case "debt_upsert":
      return `${p.customerName} · ${Number(p.totalAmount || 0).toFixed(2)} ${currency}`;
    case "debt_payment":
      return `${Number(p.payment?.amount || 0).toFixed(2)} ${currency}`;
    default:
      return "";
  }
};

const CALENDAR_STYLES = [
  ["amharic", "Amharic"],
  ["full", "Amharic, long"],
  ["latin", "English"],
  ["geez", "Ge'ez numerals"],
];

function SectionHead({ title, children }) {
  return (
    <header className="set-head">
      <h3>{title}</h3>
      {children && <p>{children}</p>}
    </header>
  );
}

function SavedNote({ show, children = "Saved" }) {
  return show ? (
    <span className="set-saved" role="status">
      <Check size={15} /> {children}
    </span>
  ) : null;
}

function useFlash() {
  const [on, setOn] = useState(false);
  const flash = () => {
    setOn(true);
    setTimeout(() => setOn(false), 2500);
  };
  return [on, flash];
}

/* ---------- Shop details ---------- */

function ShopSection({ config, onSaveConfig }) {
  const [form, setForm] = useState({ ...config });
  const [saved, flash] = useFlash();
  const field = (key) => ({
    value: form[key] || "",
    onChange: (e) => setForm({ ...form, [key]: e.target.value }),
  });

  return (
    <form
      className="set-section"
      onSubmit={(e) => {
        e.preventDefault();
        soundFX.playPop();
        onSaveConfig(form);
        flash();
      }}
    >
      <SectionHead title="Shop details">Printed at the top and bottom of every receipt.</SectionHead>
      <div className="form-group-row">
        <div className="form-group">
          <label className="form-label" htmlFor="set-shop">
            Shop name
          </label>
          <input id="set-shop" type="text" required className="form-input" {...field("shopName")} />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="set-tagline">
            Tagline <span className="form-label-hint">(optional)</span>
          </label>
          <input id="set-tagline" type="text" className="form-input" {...field("tagline")} />
        </div>
      </div>
      <div className="form-group-row">
        <div className="form-group">
          <label className="form-label" htmlFor="set-owner">
            Owner name
          </label>
          <input id="set-owner" type="text" className="form-input" {...field("ownerName")} />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="set-phone">
            Shop phone
          </label>
          <input id="set-phone" type="tel" className="form-input" {...field("phone")} />
        </div>
      </div>
      <div className="form-group-row">
        <div className="form-group">
          <label className="form-label" htmlFor="set-address">
            Address
          </label>
          <input id="set-address" type="text" className="form-input" placeholder="e.g. Bole, Addis Ababa" {...field("address")} />
        </div>
        <div className="form-group set-narrow">
          <label className="form-label" htmlFor="set-currency">
            Currency
          </label>
          <input
            id="set-currency"
            type="text"
            className="form-input"
            value={form.currency || "ETB"}
            onChange={(e) => setForm({ ...form, currency: e.target.value })}
          />
        </div>
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="set-footer">
          Receipt footer
        </label>
        <input id="set-footer" type="text" className="form-input" placeholder="e.g. Thank you! Bring your bottle back." {...field("receiptFooter")} />
      </div>
      <footer className="set-actions">
        <SavedNote show={saved} />
        <button type="submit" className="ui-btn ui-btn--primary">
          Save shop details
        </button>
      </footer>
    </form>
  );
}

/* ---------- Calendar ---------- */

function CalendarSection({ config, onSaveConfig }) {
  const [style, setStyle] = useState(
    CALENDAR_STYLES.some(([id]) => id === config.calendarStyle) ? config.calendarStyle : "amharic"
  );
  const [now] = useState(() => new Date());
  const [saved, flash] = useFlash();

  return (
    <form
      className="set-section"
      onSubmit={(e) => {
        e.preventDefault();
        soundFX.playPop();
        onSaveConfig({ ...config, calendarSystem: "ethiopian", calendarStyle: style });
        flash();
      }}
    >
      <SectionHead title="Calendar">
        Every date in the app uses the Ethiopian calendar. Choose how dates are written on receipts.
      </SectionHead>

      <div className="form-group">
        <span className="form-label">Receipt date style</span>
        <div className="chip-row">
          {CALENDAR_STYLES.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`chip${style === id ? " is-selected" : ""}`}
              aria-pressed={style === id}
              onClick={() => setStyle(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="set-preview">
        <span>Today looks like</span>
        <strong>{formatEthiopianDate(now, style)}</strong>
      </div>

      <footer className="set-actions">
        <SavedNote show={saved} />
        <button type="submit" className="ui-btn ui-btn--primary">
          Save calendar
        </button>
      </footer>
    </form>
  );
}

/* ---------- Backup ---------- */

function BackupSection({ config, shopId, onImportData }) {
  const { products, sales, expenses, debts } = useApp();

  const handleFileImport = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target.result);
        soundFX.playCheckoutChime();
        onImportData(parsed);
      } catch (err) {
        console.warn("Import failed:", err);
        soundFX.playWarning();
        alert("That file isn't a valid backup. Choose a .json file exported from this app.");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  return (
    <div className="set-section">
      <SectionHead title="Backup">
        Keep a copy of everything on this device. Your data is also stored in the cloud.
      </SectionHead>

      <div className="set-tiles">
        <div className="set-tile">
          <Download size={20} />
          <strong>Download a backup</strong>
          <span>
            {products.length} products, {sales.length} sales, {expenses.length} expenses and {debts.length} credit records as one
            .json file.
          </span>
          <button
            type="button"
            className="ui-btn ui-btn--secondary ui-btn--sm"
            onClick={() => exportAllDataAsJSON(shopId, { config, products, sales, expenses, debts })}
          >
            Download
          </button>
        </div>
        <div className="set-tile">
          <Upload size={20} />
          <strong>Restore a backup</strong>
          <span>Loads a backup onto this device only. Cloud records are not overwritten.</span>
          <label className="ui-btn ui-btn--secondary ui-btn--sm">
            Choose file
            <input type="file" accept=".json" hidden onChange={handleFileImport} />
          </label>
        </div>
      </div>
    </div>
  );
}

/* ---------- Sound ---------- */

function SoundSection() {
  const [muted, setMuted] = useState(() => soundFX.isMuted());
  const toggle = () => {
    const next = soundFX.toggleMute();
    setMuted(next);
    if (!next) soundFX.playPop();
  };
  const tests = [
    ["Tap", () => soundFX.playPop()],
    ["Add to order", () => soundFX.playBeep()],
    ["Cash", () => soundFX.playCoin()],
    ["Sale complete", () => soundFX.playCheckoutChime()],
    ["Warning", () => soundFX.playWarning()],
  ];

  return (
    <div className="set-section">
      <SectionHead title="Sound">Short sounds when you add items, finish a sale or get a warning.</SectionHead>
      <button type="button" className={`set-switch${muted ? "" : " is-on"}`} role="switch" aria-checked={!muted} onClick={toggle}>
        <span className="set-switch-track">
          <span className="set-switch-thumb" />
        </span>
        {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        <span>{muted ? "Sounds are off" : "Sounds are on"}</span>
      </button>
      <div className="form-group">
        <span className="form-label">Try a sound</span>
        <div className="chip-row">
          {tests.map(([label, play]) => (
            <button key={label} type="button" className="chip" onClick={play} disabled={muted}>
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------- Sync issues ---------- */

function SyncSection() {
  const { syncIssues, retrySyncIssue, discardSyncIssue, currency, pendingCount = 0, lastSyncedAt, syncNow } = useApp();
  const sync = useSyncStatus();
  const [syncing, setSyncing] = useState(false);
  const SyncIcon = sync.icon;

  const runSync = async () => {
    setSyncing(true);
    try {
      await syncNow?.();
    } finally {
      setSyncing(false);
    }
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(syncIssues, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `sukie-sync-issues-${localDateKey()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="set-section">
      <SectionHead title="Cloud sync">
        Every change is saved on this device first, then sent to the cloud so your other devices see it.
      </SectionHead>

      <div className={`sync-card is-${sync.tone}`}>
        <span className="sync-card-icon" aria-hidden="true">
          <SyncIcon size={22} className={sync.spin || syncing ? "spin" : undefined} />
        </span>
        <div className="sync-card-text">
          <strong>{sync.label}</strong>
          <span>
            {pendingCount > 0
              ? `${pendingCount} ${pendingCount === 1 ? "change" : "changes"} waiting to upload`
              : lastSyncedAt
                ? `Last synced ${formatShopDate(lastSyncedAt)} · ${formatShopTime(lastSyncedAt)}`
                : "Nothing waiting to upload"}
          </span>
        </div>
        <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={runSync} disabled={syncing}>
          <RefreshCw size={14} className={syncing ? "spin" : undefined} /> Sync now
        </button>
      </div>

      {syncIssues.length > 0 && (
        <>
          <h4 className="set-subhead">Sync problems</h4>
          <p className="set-subtext">
            The cloud rejected these changes, so other devices don't see them. Fix the cause (for example, refill the
            tank) and retry, or discard to accept the cloud's version.
          </p>
          <ul className="set-issues">
            {syncIssues.map((issue) => (
              <li key={issue.id}>
                <div>
                  <strong>{OPERATION_LABELS[issue.type] || issue.type}</strong>
                  <span>{describeOperation(issue, currency)}</span>
                  <span className="set-issue-error">{issue.error}</span>
                  <span className="set-issue-date">
                    {formatShopDate(issue.createdAt)} · {formatShopTime(issue.createdAt)}
                  </span>
                </div>
                <div className="set-issue-actions">
                  <button type="button" className="ui-btn ui-btn--primary ui-btn--sm" onClick={() => retrySyncIssue(issue.id)}>
                    Retry
                  </button>
                  <button
                    type="button"
                    className="ui-btn ui-btn--ghost ui-btn--sm set-danger-text"
                    onClick={() => {
                      if (window.confirm("Discard this change? This device will reload the cloud's data and the change will be lost.")) {
                        discardSyncIssue(issue.id);
                      }
                    }}
                  >
                    Discard
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm set-self-start" onClick={handleExport}>
            <Download size={14} /> Export as JSON
          </button>
        </>
      )}
    </div>
  );
}

/* ---------- Maintenance ---------- */

function MaintenanceSection({ onClearTransactionsOnly, onResetDefaults }) {
  return (
    <div className="set-section">
      <SectionHead title="Reset">These actions can't be undone. Download a backup first.</SectionHead>
      <div className="set-danger-row">
        <div>
          <strong>Clear all sales</strong>
          <span>Deletes every sale. Products, stock and expenses stay.</span>
        </div>
        <button
          type="button"
          className="ui-btn ui-btn--danger ui-btn--sm"
          onClick={() => {
            if (window.confirm("Delete all sales records? Products and stock are kept.")) onClearTransactionsOnly();
          }}
        >
          <Trash2 size={14} /> Clear sales
        </button>
      </div>
      <div className="set-danger-row">
        <div>
          <strong>Restore starter data</strong>
          <span>Replaces everything on this device with the demo products.</span>
        </div>
        <button
          type="button"
          className="ui-btn ui-btn--danger ui-btn--sm"
          onClick={() => {
            if (window.confirm("Replace all data on this device with the starter demo data?")) onResetDefaults();
          }}
        >
          <RotateCcw size={14} /> Restore
        </button>
      </div>
    </div>
  );
}

/** One settings section, chosen by `section`. Rendered inside the account dialog. */
export default function SettingsView({ section, config, shopId, onSaveConfig, onResetDefaults, onImportData, onClearTransactionsOnly }) {
  switch (section) {
    case "calendar":
      return <CalendarSection config={config} onSaveConfig={onSaveConfig} />;
    case "backup":
      return <BackupSection config={config} shopId={shopId} onImportData={onImportData} />;
    case "sound":
      return <SoundSection />;
    case "sync":
      return <SyncSection />;
    case "reset":
      return <MaintenanceSection onClearTransactionsOnly={onClearTransactionsOnly} onResetDefaults={onResetDefaults} />;
    default:
      return <ShopSection config={config} onSaveConfig={onSaveConfig} />;
  }
}
