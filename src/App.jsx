import React, { useState, useRef, useEffect, useCallback, lazy, Suspense } from "react";
import Sidebar from "./components/shell/Sidebar";
import TopBar from "./components/shell/TopBar";
import InventoryView from "./components/InventoryView";
import DashboardView from "./components/DashboardView";
import ReceiptModal from "./components/ReceiptModal";
import AuthScreen from "./components/auth/AuthScreen";
import SetNewPasswordScreen from "./components/auth/SetNewPasswordScreen";
import ProfileModal from "./components/profile/ProfileModal";
import Toast from "./components/common/Toast";
import UpdateBanner from "./components/common/UpdateBanner";
import ErrorBoundary from "./components/common/ErrorBoundary";
import { AppProvider, useApp } from "./context";
import {
  cacheShopId,
  ensureUserShop,
  getCachedShopId,
  getActiveSession,
  isPasswordRecoveryPending,
  logoutUser,
  subscribeToAuthChanges,
  subscribeToPasswordRecovery,
} from "./services/authService";
import SalesHubView from "./components/SalesHubView";
import "./App.css";

// After a deploy, a tab still running the previous build may request chunk files
// that no longer exist. Reload once to pick up the new build instead of crashing.
const CHUNK_RELOAD_KEY = "sukie_chunk_reload_at";
const lazyWithReload = (importer) =>
  lazy(() =>
    importer().catch((error) => {
      let lastReload = 0;
      try {
        lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY)) || 0;
      } catch {
        // sessionStorage unavailable; fall through to the error boundary.
      }
      if (Date.now() - lastReload > 30_000) {
        try {
          sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
        } catch {
          // Ignore; a single reload attempt is still safe.
        }
        window.location.reload();
        return new Promise(() => {});
      }
      throw error;
    })
  );

// Lazy-loaded secondary views for code-splitting and instant initial load
const ExpensesView = lazyWithReload(() => import("./components/ExpensesView"));

function ViewLoader() {
  return (
    <div className="view-loader" role="status">
      <span className="app-loading-spinner" aria-hidden="true" />
      <span className="sr-only">Loading…</span>
    </div>
  );
}

function AppContent() {
  const {
    activeTab,
    setActiveTab,
    config,
    sales,
    toast,
    activeReceipt,
    setActiveReceipt,
    handleVoidSale,
    handleSaveConfig,
    handleResetDefaults,
    handleClearTransactionsOnly,
    handleImportData,
    activateShop,
    deactivateShop,
    showToast,
    isOwner,
  } = useApp();

  const [currentUser, setCurrentUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState("");
  const [profileModalTab, setProfileModalTab] = useState(null); // null | "profile" | "settings" | "sync"
  const startNewSale = useCallback(() => setActiveTab("sales"), [setActiveTab]);
  // The register stays mounted once opened, so an order in progress survives a look at other pages.
  const isSalesTab = activeTab === "sales" || activeTab === "pos" || activeTab === "history";
  const [salesMounted, setSalesMounted] = useState(isSalesTab);
  if (isSalesTab && !salesMounted) setSalesMounted(true);
  const [passwordRecovery, setPasswordRecovery] = useState(isPasswordRecoveryPending);
  const activationTasks = useRef(new Map());

  useEffect(() => subscribeToPasswordRecovery(setPasswordRecovery), []);
  const activeAuthUserId = useRef(null);

  useEffect(() => {
    let isMounted = true;

    const acceptUser = (user) => {
      if (!user) {
        activeAuthUserId.current = null;
        setCurrentUser(null);
        setAuthError("");
        deactivateShop();
        setAuthLoading(false);
        return Promise.resolve();
      }

      if (activeAuthUserId.current === user.id) return Promise.resolve();
      const existingTask = activationTasks.current.get(user.id);
      if (existingTask) return existingTask;

      setAuthLoading(true);
      if (activeAuthUserId.current !== user.id) {
        setCurrentUser(null);
        deactivateShop();
      }

      const task = ensureUserShop(user.shopName)
        .then((shopId) => {
          if (!isMounted) return;
          cacheShopId(user.id, shopId);
          activateShop(shopId);
          activeAuthUserId.current = user.id;
          setCurrentUser({ ...user, shopId });
          setAuthError("");
          setAuthLoading(false);
        })
        .catch((error) => {
          if (!isMounted) return;
          console.error("Could not open the authenticated shop:", error);
          const cachedShopId = getCachedShopId(user.id);
          if (cachedShopId && typeof navigator !== "undefined" && !navigator.onLine) {
            activateShop(cachedShopId);
            activeAuthUserId.current = user.id;
            setCurrentUser({ ...user, shopId: cachedShopId });
            setAuthError("Offline mode. Changes are saved on this device and will sync when reconnected.");
            showToast("Offline mode: changes are saved on this device and will sync when reconnected.", "warning");
            setAuthLoading(false);
            return;
          }
          activeAuthUserId.current = null;
          setCurrentUser(null);
          deactivateShop();
          setAuthError(`Could not load this shop: ${error.message}. Check the Supabase schema setup.`);
          setAuthLoading(false);
        })
        .finally(() => activationTasks.current.delete(user.id));

      activationTasks.current.set(user.id, task);
      return task;
    };

    const unsubscribe = subscribeToAuthChanges((user) => {
      if (isMounted) void acceptUser(user);
    });

    getActiveSession()
      .then((user) => {
        if (isMounted) return acceptUser(user);
        return undefined;
      })
      .catch((error) => {
        if (!isMounted) return;
        console.error("Could not restore the Supabase session:", error);
        setAuthError(`Could not restore your sign-in: ${error.message}`);
        setAuthLoading(false);
      });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [activateShop, deactivateShop, showToast]);

  if (!config) {
    return (
      <div className="app-loading-screen" role="status">
        <span className="app-loading-spinner" aria-hidden="true" />
        <p>Loading your shop…</p>
      </div>
    );
  }

  if (authLoading) {
    return (
      <div className="app-loading-screen" role="status">
        <span className="app-loading-spinner" aria-hidden="true" />
        <p>Checking your sign-in…</p>
      </div>
    );
  }

  // 1. If not authenticated, require Login or Registration to access POS
  if (!currentUser) {
    return (
      <AuthScreen
        initialShopName={config.shopName}
        authError={authError}
        onAuthSuccess={() => setAuthLoading(true)}
      />
    );
  }

  // Opened from a password-reset email: choose a new password before using the POS.
  if (passwordRecovery) {
    return (
      <SetNewPasswordScreen
        onDone={() => showToast("Password updated. You're signed in.")}
      />
    );
  }

  return (
    <div className="app-root-container">
      {/* Toast Notification */}
      <Toast toast={toast} />
      <UpdateBanner />

      <Sidebar
        currentUser={currentUser}
        onOpenProfile={() => setProfileModalTab("profile")}
        onOpenSettings={() => setProfileModalTab("sync")}
        onNewSale={startNewSale}
      />

      <div className="app-body-layout">
        <TopBar
          userName={currentUser?.fullName || config.ownerName}
          onNewSale={startNewSale}
          onOpenAccount={setProfileModalTab}
        />
        <main className="app-main-viewport">
          <Suspense fallback={<ViewLoader />}>
            {activeTab === "dashboard" && <DashboardView />}
            {salesMounted && (
              <SalesHubView
                view={activeTab === "history" ? "records" : isSalesTab ? "register" : null}
                sales={sales}
                config={config}
                currency={config.currency}
                onSelectReceipt={(sale) => setActiveReceipt(sale)}
                onVoidSale={handleVoidSale}
              />
            )}
            {activeTab === "inventory" && <InventoryView />}
            {activeTab === "expenses" && <ExpensesView />}
          </Suspense>
        </main>
      </div>

      {/* Cashier Profile & Store Settings Modal */}
      {profileModalTab && (
        <ProfileModal
          initialTab={profileModalTab}
          currentUser={currentUser}
          config={config}
          onUpdateUser={(updated) => {
            setCurrentUser(updated);
            // The shop's owner name only follows the owner's profile, not a cashier's.
            if (isOwner) handleSaveConfig({ ...config, ownerName: updated.fullName });
          }}
          onLogout={async () => {
            try {
              await logoutUser();
              setProfileModalTab(null);
            } catch (error) {
              console.error("Could not sign out:", error);
              showToast(`Could not sign out: ${error.message}`, "warning");
            }
          }}
          onClose={() => setProfileModalTab(null)}
          onSaveConfig={handleSaveConfig}
          onResetDefaults={handleResetDefaults}
          onClearTransactionsOnly={handleClearTransactionsOnly}
          onImportData={handleImportData}
        />
      )}

      {/* Printable Receipt Modal */}
      {activeReceipt && (
        <ReceiptModal
          receipt={activeReceipt}
          config={config}
          onClose={() => setActiveReceipt(null)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppContent />
      </AppProvider>
    </ErrorBoundary>
  );
}
