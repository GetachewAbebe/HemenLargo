import React, { useState } from "react";
import {
  AlertTriangle,
  CalendarDays,
  Check,
  Cloud,
  DatabaseBackup,
  LogOut,
  RotateCcw,
  Store,
  Tag,
  UserRound,
  Volume2,
} from "lucide-react";
import Modal from "../common/Modal";
import { soundFX } from "../../utils/audio";
import { updateActiveUserProfile } from "../../services/authService";
import SettingsView from "../SettingsView";
import PricesSection from "./PricesSection";
import { useApp } from "../../context";

function ProfileSection({ currentUser, config, onUpdateUser, onLogout }) {
  const [fullName, setFullName] = useState(currentUser?.fullName || config?.ownerName || "");
  const [phone, setPhone] = useState(currentUser?.phone || "");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  const save = async (e) => {
    e.preventDefault();
    soundFX.playPop();
    try {
      const updated = await updateActiveUserProfile({
        fullName: fullName.trim(),
        phone: phone.trim(),
        shopName: currentUser?.shopName || config?.shopName || "",
      });
      // App also copies the owner's name into the shop settings.
      onUpdateUser?.(updated);
      setError("");
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      console.error("Could not update the authenticated profile:", err);
      setError(`Could not save your profile: ${err.message}`);
    }
  };

  return (
    <div className="set-section">
      <form className="set-section" onSubmit={save}>
        <header className="set-head">
          <h3>Your profile</h3>
          <p>Your name appears on the receipts you print.</p>
        </header>
        {error && (
          <div className="set-alert" role="alert">
            <AlertTriangle size={16} /> {error}
          </div>
        )}
        <div className="form-group-row">
          <div className="form-group">
            <label className="form-label" htmlFor="profile-name">
              Full name
            </label>
            <input
              id="profile-name"
              type="text"
              required
              className="form-input"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="profile-phone">
              Phone
            </label>
            <input
              id="profile-phone"
              type="tel"
              className="form-input"
              placeholder="09…"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>
        </div>
        {currentUser?.email && (
          <div className="form-group">
            <span className="form-label">Sign-in email</span>
            <span className="set-readonly">{currentUser.email}</span>
          </div>
        )}
        <footer className="set-actions">
          {saved && (
            <span className="set-saved" role="status">
              <Check size={15} /> Saved
            </span>
          )}
          <button type="submit" className="ui-btn ui-btn--primary">
            Save profile
          </button>
        </footer>
      </form>

      <div className="set-danger-row">
        <div>
          <strong>Sign out</strong>
          <span>Lock this device. Unsynced changes stay saved on it.</span>
        </div>
        <button
          type="button"
          className="ui-btn ui-btn--secondary ui-btn--sm"
          onClick={() => {
            soundFX.playPop();
            onLogout();
          }}
        >
          <LogOut size={15} /> Sign out
        </button>
      </div>
    </div>
  );
}

/** Account dialog: the user's profile plus every shop setting, one section at a time. */
export default function ProfileModal({
  currentUser,
  config,
  onUpdateUser,
  onLogout,
  onClose,
  onSaveConfig,
  onResetDefaults,
  onImportData,
  onClearTransactionsOnly,
  initialTab = "profile",
}) {
  const { role, isOwner, syncIssues = [] } = useApp();
  const [section, setSection] = useState(() => {
    if (initialTab === "sync") return "sync";
    if (initialTab !== "settings") return "profile";
    return syncIssues.length ? "sync" : "shop";
  });

  const sections = [
    { id: "profile", label: "Profile", icon: UserRound },
    {
      id: "sync",
      label: "Cloud sync",
      icon: syncIssues.length ? AlertTriangle : Cloud,
      count: syncIssues.length || null,
    },
    { id: "shop", label: "Shop details", icon: Store },
    { id: "prices", label: "Prices", icon: Tag },
    { id: "calendar", label: "Calendar", icon: CalendarDays },
    { id: "backup", label: "Backup", icon: DatabaseBackup },
    { id: "sound", label: "Sound", icon: Volume2 },
    ...(isOwner ? [{ id: "reset", label: "Reset", icon: RotateCcw }] : []),
  ];

  const name = currentUser?.fullName || config?.ownerName || "Account";

  return (
    <Modal
      isOpen
      onClose={onClose}
      icon={UserRound}
      title={name}
      subtitle={`${role === "cashier" ? "Cashier" : "Owner"} · ${config?.shopName || "Shop"}`}
      maxWidth="860px"
      className="acct-modal"
    >
      <div className="acct-layout">
        <nav className="acct-nav" aria-label="Settings sections">
          {sections.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`acct-nav-item${section === s.id ? " is-active" : ""}${s.id === "sync" && s.count ? " is-warn" : ""}`}
              aria-current={section === s.id ? "page" : undefined}
              onClick={() => setSection(s.id)}
            >
              <s.icon size={17} />
              <span>{s.label}</span>
              {s.count ? <span className="acct-nav-count">{s.count}</span> : null}
            </button>
          ))}
          <p className="acct-version">
            Sukie v{__APP_VERSION__}
            <span>Built {__APP_BUILD_DATE__}</span>
          </p>
        </nav>

        <div className="acct-pane" key={section}>
          {section === "profile" ? (
            <ProfileSection
              currentUser={currentUser}
              config={config}
              onUpdateUser={onUpdateUser}
              onLogout={onLogout}
            />
          ) : section === "prices" ? (
            <PricesSection />
          ) : (
            <SettingsView
              section={section}
              config={config}
              shopId={currentUser?.shopId}
              onSaveConfig={onSaveConfig}
              onResetDefaults={onResetDefaults}
              onImportData={onImportData}
              onClearTransactionsOnly={onClearTransactionsOnly}
            />
          )}
        </div>
      </div>
    </Modal>
  );
}
