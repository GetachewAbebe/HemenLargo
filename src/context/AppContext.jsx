import React, { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { AppContext } from "./appContextInstance";
import {
  loadStoredData,
  saveToStorage,
  resetToDefaults,
  sanitizeImportPayload,
  rememberActiveShop,
} from "../utils/storage";
import {
  INITIAL_SHOP_CONFIG,
  INITIAL_PRODUCTS,
  INITIAL_SALES,
  INITIAL_EXPENSES,
  INITIAL_DEBTS,
} from "../data/initialData";
import {
  deductStockForSale,
  restoreStockForVoidedSale,
  applyDebtRepayment,
  applySaleEditToStock,
} from "../services/saleService";
import { correctProductStock, deleteRefill, editRefill, restockProductStock } from "../services/inventoryService";
import {
  fetchSupabaseProducts,
  fetchSupabaseSales,
  fetchSupabaseExpenses,
  fetchSupabaseDebts,
  fetchSupabaseConfig,
  fetchSupabaseRestocks,
  normalizeSaleFromSupabase,
  normalizeExpenseFromSupabase,
  fetchShopRole,
  addInitialProductsInSupabase,
  runCloudOperation,
  subscribeToRealtimeChanges,
} from "../services/supabaseService";
import { requireSession } from "../services/supabaseClient";
import {
  enqueueCloudOperation,
  flushCloudOperations,
  getPendingCloudOperationCount,
  getFailedCloudOperations,
  discardFailedCloudOperation,
  requeueFailedCloudOperation,
} from "../services/syncQueue";
import { currentShopName } from "../constants/brand";
import { createRecordId } from "../utils/ids";
import { mergeRealtimeRows, sortNewestFirst } from "../services/realtimeMerge";
import { amharicName, missingProductNames } from "../utils/productName";

const STATE_KEYS = {
  config: "SHOP_CONFIG",
  products: "PRODUCTS",
  sales: "SALES",
  expenses: "EXPENSES",
  debts: "DEBTS",
  restocks: "RESTOCKS",
};

const ROLE_CACHE_PREFIX = "sukie_shop_role_v1";

const readCachedRole = (shopId) => {
  try {
    return localStorage.getItem(`${ROLE_CACHE_PREFIX}:${shopId}`);
  } catch {
    return null;
  }
};

const cacheRole = (shopId, role) => {
  try {
    localStorage.setItem(`${ROLE_CACHE_PREFIX}:${shopId}`, role);
  } catch {
    // Role is re-fetched from the server on every load; caching is best-effort.
  }
};

const isOnline = () => typeof navigator === "undefined" || navigator.onLine !== false;

export function AppProvider({ children }) {
  const [activeTab, setActiveTab] = useState("dashboard");

  // Keep the unauthenticated shell free of another shop's local cache.
  const [config, setConfig] = useState(INITIAL_SHOP_CONFIG);
  const [products, setProducts] = useState(INITIAL_PRODUCTS);
  const [sales, setSales] = useState(INITIAL_SALES);
  const [expenses, setExpenses] = useState(INITIAL_EXPENSES);
  const [debts, setDebts] = useState(INITIAL_DEBTS);
  const [restocks, setRestocks] = useState(null); // null until the refill history is available
  const [cloudStatus, setCloudStatus] = useState("connecting"); // connected | connecting | pending | error | local
  const [activeShopId, setActiveShopId] = useState(null);
  const [role, setRole] = useState(null); // 'owner' | 'cashier' | null (unknown)
  const [syncIssues, setSyncIssues] = useState([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);

  // Modal & Toast States
  const [toast, setToast] = useState(null);

  // Latest data, readable synchronously by handlers. Updated immediately on every
  // local change so two quick actions never compute from the same stale snapshot.
  const latest = useRef({ config, products, sales, expenses, debts, restocks, activeShopId });
  useEffect(() => {
    latest.current = { config, products, sales, expenses, debts, restocks, activeShopId };
  });

  const setters = useMemo(
    () => ({
      config: setConfig,
      products: setProducts,
      sales: setSales,
      expenses: setExpenses,
      debts: setDebts,
      restocks: setRestocks,
    }),
    [],
  );

  // Updates state, the handler-visible snapshot, and the shop's local cache together.
  const commit = useCallback(
    (updates, { persist = true } = {}) => {
      const shopId = latest.current.activeShopId;
      for (const [name, value] of Object.entries(updates)) {
        latest.current = { ...latest.current, [name]: value };
        setters[name](value);
        if (persist && shopId) saveToStorage(STATE_KEYS[name], value, shopId);
      }
    },
    [setters],
  );

  const toastTimer = useRef(null);
  const showToast = useCallback((message, type = "success") => {
    clearTimeout(toastTimer.current);
    setToast({ message, type });
    toastTimer.current = setTimeout(() => setToast(null), 3500);
  }, []);

  // Owner-only actions are also enforced by the database; this gives cashiers
  // immediate feedback instead of a local change that the cloud later rejects.
  // While the role is still unknown (first offline load) the server is the guard.
  const isOwner = role !== "cashier";
  const requireOwner = useCallback(
    (action) => {
      if (role === "cashier") {
        showToast(`Only the shop owner can ${action}.`, "warning");
        return false;
      }
      return true;
    },
    [role, showToast],
  );

  const refreshSyncState = useCallback((shopId = latest.current.activeShopId) => {
    if (!shopId) return;
    const failed = getFailedCloudOperations(shopId);
    const pending = getPendingCloudOperationCount(shopId);
    setSyncIssues(failed);
    setPendingCount(pending);
    if (failed.length) setCloudStatus("error");
    else if (pending) setCloudStatus("pending");
    else if (isOnline()) {
      setCloudStatus("connected");
      setLastSyncedAt(Date.now());
    } else setCloudStatus("local");
  }, []);

  const activateShop = useCallback((shopId) => {
    if (!shopId) throw new Error("Cannot activate a shop without an ID.");
    const stored = loadStoredData(shopId);
    rememberActiveShop(shopId);
    latest.current = { ...stored, debts: stored.debts || [], activeShopId: shopId };
    setConfig(stored.config);
    setProducts(stored.products);
    setSales(stored.sales);
    setExpenses(stored.expenses);
    setDebts(stored.debts || []);
    setRestocks(stored.restocks);
    setActiveShopId(shopId);
    setRole(readCachedRole(shopId));
    setSyncIssues(getFailedCloudOperations(shopId));
    setCloudStatus("connecting");
  }, []);

  const deactivateShop = useCallback(() => {
    latest.current = {
      config: INITIAL_SHOP_CONFIG,
      products: INITIAL_PRODUCTS,
      sales: INITIAL_SALES,
      expenses: INITIAL_EXPENSES,
      debts: INITIAL_DEBTS,
      restocks: null,
      activeShopId: null,
    };
    setActiveShopId(null);
    setConfig(INITIAL_SHOP_CONFIG);
    setProducts(INITIAL_PRODUCTS);
    setSales(INITIAL_SALES);
    setExpenses(INITIAL_EXPENSES);
    setDebts(INITIAL_DEBTS || []);
    setRestocks(null);
    setRole(null);
    setSyncIssues([]);
    setCloudStatus("local");
  }, []);

  const reloadCloudData = useRef(null);
  const flushInFlight = useRef(null);
  const flushPending = useCallback(
    async (shopId) => {
      if (flushInFlight.current) return flushInFlight.current;
      const run = (async () => {
        try {
          const { failed } = await flushCloudOperations(shopId, runCloudOperation);
          if (failed) {
            showToast(
              failed === 1
                ? "1 change was rejected by the cloud. Open your profile → Cloud sync to see why."
                : `${failed} changes were rejected by the cloud. Open your profile → Cloud sync to see why.`,
              "warning",
            );
          }
        } finally {
          flushInFlight.current = null;
          refreshSyncState(shopId);
        }
      })();
      flushInFlight.current = run;
      return run;
    },
    [refreshSyncState, showToast],
  );

  // Sends pending changes, then reloads the shop from the cloud.
  const reloadFromCloud = useCallback(() => reloadCloudData.current?.(), []);

  // "Sync now" in Settings: send anything still waiting in the outbox.
  const syncNow = useCallback(() => {
    const shopId = latest.current.activeShopId;
    return shopId ? flushPending(shopId) : Promise.resolve();
  }, [flushPending]);

  // Every change is written to the device's outbox *before* any network call, then the
  // outbox is sent in order. A hung request, closed tab, or restart can never lose a
  // change, and changes always reach the cloud in the order they were made. All cloud
  // operations are idempotent, so a change that is re-sent after a crash is harmless.
  const submitCloudOperation = useCallback(
    // doneMessage: what was just done, kept in the message shown when the cloud is unreachable.
    async (type, payload, doneMessage = "Saved on this device.") => {
      const shopId = latest.current.activeShopId;
      if (!shopId) return false;
      const operation = { type, payload };

      try {
        enqueueCloudOperation(shopId, operation);
      } catch (queueError) {
        // Browser storage is full: the change can't be kept for later, so try to send it now.
        console.error("Could not save the pending cloud operation:", queueError);
        try {
          await runCloudOperation(operation);
          return true;
        } catch (error) {
          showToast(`${queueError.message} The cloud could not be reached either: ${error.message}`, "warning");
          return false;
        }
      }

      refreshSyncState(shopId);
      if (!isOnline()) {
        showToast(
          `${doneMessage} ${getPendingCloudOperationCount(shopId)} change(s) will sync when reconnected.`,
          "warning",
        );
        return true;
      }

      try {
        await flushPending(shopId);
      } catch (error) {
        console.warn(`Cloud operation "${type}" will be retried:`, error);
        showToast(
          `${doneMessage} ${getPendingCloudOperationCount(shopId)} change(s) will sync when reconnected.`,
          "warning",
        );
      }
      return true;
    },
    [flushPending, refreshSyncState, showToast],
  );

  // Listen to browser storage quota warnings
  useEffect(() => {
    const handleStorageWarning = (e) => {
      const isQuota = e.detail?.isQuotaExceeded;
      showToast(
        isQuota
          ? "Warning: Browser local storage is full. Please export an emergency backup JSON!"
          : "Notice: Unable to write to local storage cache.",
        "warning",
      );
    };

    window.addEventListener("sukie_storage_quota_warning", handleStorageWarning);
    return () => window.removeEventListener("sukie_storage_quota_warning", handleStorageWarning);
  }, [showToast]);

  // Load the active shop from the cloud and retry pending offline writes.
  useEffect(() => {
    if (!activeShopId) return undefined;
    let isMounted = true;

    async function loadCloudData() {
      try {
        try {
          await flushPending(activeShopId);
        } catch (error) {
          // Temporary failure: keep showing local data until the queue drains.
          console.warn("Pending cloud changes could not be synced:", error);
          if (isMounted) {
            refreshSyncState(activeShopId);
            if (isOnline()) showToast(`Pending cloud changes will retry: ${error.message}`, "warning");
          }
          return;
        }

        // Never replace this shop's data with the empty lists an anonymous request returns.
        await requireSession();
        const [cloudProds, cloudSales, cloudExpenses, cloudDebts, cloudConfig, cloudRole, cloudRestocks] = await Promise.all([
          fetchSupabaseProducts(),
          fetchSupabaseSales(),
          fetchSupabaseExpenses(),
          fetchSupabaseDebts(),
          fetchSupabaseConfig(),
          fetchShopRole(),
          fetchSupabaseRestocks(),
        ]);

        if (!isMounted) return;

        if (cloudRole) {
          setRole(cloudRole);
          cacheRole(activeShopId, cloudRole);
        }

        const hasCachedProducts = localStorage.getItem(`sukie_products_v2:${activeShopId}`) !== null;
        if (cloudProds.length === 0 && !hasCachedProducts && cloudRole === "owner") {
          await addInitialProductsInSupabase(INITIAL_PRODUCTS);
          cloudProds.push(...INITIAL_PRODUCTS);
        }

        // Changes made while this load was in flight are still queued; don't overwrite them.
        if (getPendingCloudOperationCount(activeShopId) > 0) {
          refreshSyncState(activeShopId);
          return;
        }

        commit({
          products: cloudProds,
          sales: cloudSales,
          expenses: cloudExpenses,
          debts: cloudDebts,
          restocks: cloudRestocks,
        });
        if (cloudConfig) commit({ config: { ...INITIAL_SHOP_CONFIG, ...latest.current.config, ...cloudConfig } });
        refreshSyncState(activeShopId);
      } catch (err) {
        console.error("Failed loading the active shop from Supabase:", err);
        if (isMounted) {
          refreshSyncState(activeShopId);
          if (isOnline()) {
            setCloudStatus("error");
            showToast(`Cloud data could not be refreshed: ${err.message}`, "warning");
          }
        }
      }
    }

    reloadCloudData.current = loadCloudData;
    loadCloudData();

    const refresh = async (fetchData, name) => {
      // Local changes that haven't reached the cloud yet would be hidden by a refetch.
      if (getPendingCloudOperationCount(activeShopId) > 0) return;
      try {
        const data = await fetchData();
        if (!isMounted || getPendingCloudOperationCount(activeShopId) > 0) return;
        if (name === "config") {
          if (data) commit({ config: { ...latest.current.config, ...data } });
        } else {
          commit({ [name]: data });
        }
      } catch (error) {
        console.error(`Realtime refresh of ${name} failed:`, error);
        if (isMounted && isOnline()) {
          setCloudStatus("error");
          showToast(`Could not refresh ${name} from cloud: ${error.message}`, "warning");
        }
      }
    };

    // Sales and expenses arrive as row events and are merged in place; refetching the
    // whole history on every sale from another device gets slower as the shop grows.
    const mergeOrRefresh = (name, fetchData, options) => (payloads) => {
      if (getPendingCloudOperationCount(activeShopId) > 0) return;
      const merged = mergeRealtimeRows(latest.current[name], payloads, { shopId: activeShopId, ...options });
      if (merged === null) {
        void refresh(fetchData, name);
        return;
      }
      if (merged !== latest.current[name]) commit({ [name]: options.sort ? options.sort(merged) : merged });
    };

    const unsubscribe = subscribeToRealtimeChanges(
      () => {
        void refresh(fetchSupabaseProducts, "products");
        // Every refill, edited refill or deleted refill also touches its product.
        void refresh(fetchSupabaseRestocks, "restocks");
      },
      mergeOrRefresh("sales", fetchSupabaseSales, {
        normalize: normalizeSaleFromSupabase,
        isRemoved: (row) => row.status === "Voided",
        sort: sortNewestFirst,
      }),
      mergeOrRefresh("expenses", fetchSupabaseExpenses, { normalize: normalizeExpenseFromSupabase }),
      () => refresh(fetchSupabaseDebts, "debts"),
      () => refresh(fetchSupabaseConfig, "config"),
    );

    const handleOnline = () => {
      void loadCloudData();
    };
    const handleOffline = () => refreshSyncState(activeShopId);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      isMounted = false;
      reloadCloudData.current = null;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      unsubscribe();
    };
  }, [activeShopId, commit, flushPending, refreshSyncState, showToast]);

  // ---- Sync issue management ----

  const retrySyncIssue = useCallback(
    async (operationId) => {
      const shopId = latest.current.activeShopId;
      if (!shopId) return;
      requeueFailedCloudOperation(shopId, operationId);
      refreshSyncState(shopId);
      try {
        await flushPending(shopId);
        if (!getFailedCloudOperations(shopId).some((op) => op.id === operationId)) {
          showToast("Change synced to the cloud.");
        }
      } catch (error) {
        showToast(`Still offline. The change will retry automatically: ${error.message}`, "warning");
      }
    },
    [flushPending, refreshSyncState, showToast],
  );

  const discardSyncIssue = useCallback(
    (operationId) => {
      const shopId = latest.current.activeShopId;
      if (!shopId) return;
      discardFailedCloudOperation(shopId, operationId);
      refreshSyncState(shopId);
      showToast("Change discarded. Cloud data will be reloaded.", "info");
      void reloadCloudData.current?.();
    },
    [refreshSyncState, showToast],
  );

  // ---- Domain handlers ----

  const handleCompleteSale = useCallback(
    (newSale) => {
      const { products, sales, debts, config } = latest.current;
      const updates = {
        products: deductStockForSale(products, newSale.items),
        sales: [newSale, ...sales],
      };

      // If sale is on credit, automatically generate a debt record
      if (newSale.paymentMethod === "Credit" || newSale.status === "Credit") {
        const newDebt = {
          id: `debt-${newSale.id.replace("REC-", "")}`,
          customerName: newSale.customerName,
          customerPhone: newSale.customerPhone,
          saleId: newSale.id,
          date: newSale.date,
          totalAmount: newSale.total,
          paidAmount: 0,
          remainingBalance: newSale.total,
          dueDate: newSale.creditDueDate || "",
          status: "Unpaid",
          notes: newSale.note || "Sale on credit",
          payments: [],
        };
        updates.debts = [newDebt, ...debts];
      }

      commit(updates);

      const change = newSale.changeDue > 0 ? ` · Change: ${newSale.changeDue.toFixed(2)} ${config.currency}` : "";
      const message = `Sale recorded. Total: ${newSale.total.toFixed(2)} ${config.currency}${change}`;
      showToast(message);
      void submitCloudOperation("sale", newSale, `${message}.`);
    },
    [commit, submitCloudOperation, showToast],
  );

  const handleVoidSale = useCallback(
    (saleToVoid) => {
      if (!requireOwner("void sales")) return;
      const { products, sales, debts } = latest.current;
      const linkedDebt = debts.find((debt) => debt.saleId === saleToVoid.id);
      if (linkedDebt?.paidAmount > 0) {
        showToast("This credit sale has repayments and cannot be voided.", "warning");
        return;
      }

      commit({
        products: restoreStockForVoidedSale(products, saleToVoid.items),
        sales: sales.filter((s) => s.id !== saleToVoid.id),
        debts: debts.filter((debt) => debt.saleId !== saleToVoid.id),
      });
      void submitCloudOperation("void_sale", { saleId: saleToVoid.id });

      showToast(`Sale ${saleToVoid.id} deleted. Stock returned to tanks!`, "info");
    },
    [commit, requireOwner, submitCloudOperation, showToast],
  );

  const handleRestockLiters = useCallback(
    (productId, litersToAdd, batchCost) => {
      if (!requireOwner("restock products")) return;
      const liters = parseFloat(litersToAdd) || 0;
      if (liters <= 0) return;
      const costPerLiter = batchCost ? parseFloat(batchCost) : null;

      const refill = { id: createRecordId("restock"), productId, liters, date: new Date().toISOString() };
      const { products, restocks } = latest.current;
      commit({ products: restockProductStock(products, productId, liters, batchCost) });
      if (restocks) commit({ restocks: [refill, ...restocks] });
      // Sent as a delta so restocks and sales from other devices are never overwritten.
      void submitCloudOperation("product_restock", {
        restockId: refill.id,
        date: refill.date,
        productId,
        liters,
        costPerLiter: Number.isFinite(costPerLiter) ? costPerLiter : null,
      });

      showToast(`Added ${liters}L to tank stock!`);
    },
    [commit, requireOwner, submitCloudOperation, showToast],
  );

  const handleUpdateRefill = useCallback(
    (restockId, changes) => {
      if (!requireOwner("edit refills")) return false;
      const { products, restocks } = latest.current;
      const result = editRefill(products, restocks || [], restockId, changes);
      if (result.error) {
        showToast(result.error, "warning");
        return false;
      }
      commit({ products: result.products, restocks: result.restocks });
      const { liters, date } = result.restocks.find((r) => r.id === restockId);
      const message = `Refill corrected. The tank now has ${result.stockLiters} L.`;
      showToast(message);
      void submitCloudOperation("restock_update", { restockId, liters, date }, message);
      return true;
    },
    [commit, requireOwner, submitCloudOperation, showToast],
  );

  const handleDeleteRefill = useCallback(
    (restockId) => {
      if (!requireOwner("delete refills")) return;
      const { products, restocks } = latest.current;
      const result = deleteRefill(products, restocks || [], restockId);
      if (result.error) {
        showToast(result.error, "warning");
        return;
      }
      commit({ products: result.products, restocks: result.restocks });
      const message = `Refill deleted. The tank now has ${result.stockLiters} L.`;
      showToast(message);
      void submitCloudOperation("restock_delete", { restockId }, message);
    },
    [commit, requireOwner, submitCloudOperation, showToast],
  );

  const handleCorrectStock = useCallback(
    (productId, measuredLiters) => {
      if (!requireOwner("correct stock")) return;
      const { products, change } = correctProductStock(latest.current.products, productId, measuredLiters);
      if (change === 0) return;
      commit({ products });
      void submitCloudOperation("stock_correction", {
        correctionId: createRecordId("stock"),
        productId,
        change,
      });
      showToast(`Tank corrected to ${Number(measuredLiters)} L.`);
    },
    [commit, requireOwner, submitCloudOperation, showToast],
  );

  const handleAddProduct = useCallback(
    (newProd) => {
      if (!requireOwner("add products")) return;
      if (!missingProductNames(latest.current.products).includes(amharicName(newProd))) {
        showToast(`You already have ${amharicName(newProd)}. Refill or edit it instead.`, "warning");
        return;
      }
      const productWithId = newProd.id ? newProd : { ...newProd, id: createRecordId("soap") };
      commit({ products: [productWithId, ...latest.current.products] });
      void submitCloudOperation("product_upsert", productWithId);
      showToast(`Added new product: "${amharicName(productWithId)}"`);
    },
    [commit, requireOwner, submitCloudOperation, showToast],
  );

  const handleUpdateProduct = useCallback(
    (updatedProd, { silent = false } = {}) => {
      if (!requireOwner("edit products")) return false;
      commit({ products: latest.current.products.map((p) => (p.id === updatedProd.id ? updatedProd : p)) });
      void submitCloudOperation("product_upsert", updatedProd);
      if (!silent) showToast(`Updated product details for "${amharicName(updatedProd)}"`);
      return true;
    },
    [commit, requireOwner, submitCloudOperation, showToast],
  );

  // Owner-only. Returns true when the edit was applied.
  const handleUpdateSale = useCallback(
    (updatedSale) => {
      if (!requireOwner("edit sales")) return false;
      const { products, sales } = latest.current;
      const original = sales.find((s) => s.id === updatedSale.id);
      if (!original) {
        showToast("This sale no longer exists.", "warning");
        return false;
      }
      if (original.paymentMethod === "Credit" || updatedSale.paymentMethod === "Credit") {
        showToast("Credit sales can't be edited.", "warning");
        return false;
      }
      const result = applySaleEditToStock(products, original.items, updatedSale.items);
      if (result.error) {
        showToast(result.error, "warning");
        return false;
      }
      commit({
        products: result.products,
        sales: sales.map((s) => (s.id === updatedSale.id ? updatedSale : s)),
      });
      void submitCloudOperation("sale_update", updatedSale);
      showToast(`Sale ${updatedSale.id} updated.`);
      return true;
    },
    [commit, requireOwner, submitCloudOperation, showToast],
  );

  const handleAddExpense = useCallback(
    (expenseRecord) => {
      commit({ expenses: [expenseRecord, ...latest.current.expenses] });
      void submitCloudOperation("expense_upsert", expenseRecord);
      showToast(`Expense of ${expenseRecord.amount.toFixed(2)} ${latest.current.config.currency} recorded!`);
    },
    [commit, submitCloudOperation, showToast],
  );

  const handleUpdateExpense = useCallback(
    (expense) => {
      if (!requireOwner("edit expenses")) return false;
      commit({ expenses: latest.current.expenses.map((e) => (e.id === expense.id ? expense : e)) });
      void submitCloudOperation("expense_update", expense);
      showToast("Expense updated.");
      return true;
    },
    [commit, requireOwner, submitCloudOperation, showToast],
  );

  const handleDeleteExpense = useCallback(
    (expenseId) => {
      if (!requireOwner("delete expenses")) return;
      commit({ expenses: latest.current.expenses.filter((e) => e.id !== expenseId) });
      void submitCloudOperation("expense_delete", { expenseId });
      showToast("Expense record deleted.");
    },
    [commit, requireOwner, submitCloudOperation, showToast],
  );

  const handleRecordDebtRepayment = useCallback(
    (debtId, paymentAmount, paymentMethod = "Cash", paymentNote = "") => {
      const amount = parseFloat(paymentAmount) || 0;
      if (amount <= 0) return;
      const { debts, config } = latest.current;

      const debt = debts.find((item) => item.id === debtId);
      if (!debt) return;
      if (amount > debt.remainingBalance) {
        showToast(
          `Payment cannot exceed the remaining balance of ${debt.remainingBalance.toFixed(2)} ${config.currency}.`,
          "warning",
        );
        return;
      }

      const updatedDebt = applyDebtRepayment(debt, amount, paymentMethod, paymentNote);
      const payment = updatedDebt.payments[0];
      commit({ debts: debts.map((d) => (d.id === debtId ? updatedDebt : d)) });
      if (payment && updatedDebt !== debt) void submitCloudOperation("debt_payment", { debtId, payment });

      showToast(`Repayment of ${amount.toFixed(2)} ${config.currency} recorded!`);
    },
    [commit, submitCloudOperation, showToast],
  );

  const handleCreateDebt = useCallback(
    (newDebt) => {
      // New debts always start unpaid; repayments are recorded separately.
      const debt = {
        ...newDebt,
        paidAmount: 0,
        remainingBalance: Number(newDebt.totalAmount) || 0,
        status: "Unpaid",
        payments: [],
      };
      commit({ debts: [debt, ...latest.current.debts] });
      void submitCloudOperation("debt_upsert", debt);
      showToast(`Debt record created for "${debt.customerName}"`);
    },
    [commit, submitCloudOperation, showToast],
  );

  const handleDeleteDebt = useCallback(
    (debtId) => {
      if (!requireOwner("delete debt records")) return;
      commit({ debts: latest.current.debts.filter((d) => d.id !== debtId) });
      void submitCloudOperation("debt_delete", { debtId });
      showToast("Debt record removed.");
    },
    [commit, requireOwner, submitCloudOperation, showToast],
  );

  const handleSaveConfig = useCallback(
    (newConfig) => {
      if (!requireOwner("change shop settings")) return;
      commit({ config: newConfig });
      void submitCloudOperation("config_upsert", { config: newConfig, shopId: latest.current.activeShopId });
      showToast("Shop settings updated!");
    },
    [commit, requireOwner, submitCloudOperation, showToast],
  );

  const handleResetDefaults = useCallback(() => {
    if (!requireOwner("reset shop data")) return;
    const fresh = resetToDefaults(latest.current.activeShopId);
    commit(
      {
        config: fresh.config,
        products: fresh.products,
        sales: fresh.sales,
        expenses: fresh.expenses,
        debts: fresh.debts || [],
      },
      { persist: false },
    );
    if (latest.current.restocks) commit({ restocks: [] });
    showToast("Starter data restored on this device only. Cloud records were not changed.", "warning");
  }, [commit, requireOwner, showToast]);

  const handleClearTransactionsOnly = useCallback(() => {
    if (!requireOwner("clear sales records")) return;
    commit({ sales: [] });
    void submitCloudOperation("clear_sales", {});
    showToast("Sales transactions cleared on this device and queued for cloud sync.");
  }, [commit, requireOwner, submitCloudOperation, showToast]);

  const handleImportData = useCallback(
    (rawImportedData) => {
      if (!requireOwner("import backups")) return;
      const sanitized = sanitizeImportPayload(rawImportedData);
      if (!sanitized) {
        showToast("Invalid backup file format.", "warning");
        return;
      }

      const updates = {};
      if (sanitized.config) updates.config = sanitized.config;
      if (sanitized.products && sanitized.products.length > 0) updates.products = sanitized.products;
      if (sanitized.sales) updates.sales = sanitized.sales;
      if (sanitized.expenses) updates.expenses = sanitized.expenses;
      if (sanitized.debts) updates.debts = sanitized.debts;
      commit(updates);
      showToast("Backup imported to this device. Cloud data was not changed; verify it before syncing.", "warning");
    },
    [commit, requireOwner, showToast],
  );

  const lowStockCount = useMemo(
    () => products.filter((p) => p.stockLiters <= (p.minStockAlert || 40)).length,
    [products],
  );

  const unpaidDebtsCount = useMemo(
    () =>
      debts.filter((d) => d.status !== "Settled" && (d.remainingBalance > 0 || d.totalAmount > (d.paidAmount || 0)))
        .length,
    [debts],
  );

  const currency = config?.currency || "ETB";

  // Every date in the app is shown in the Ethiopian calendar.
  const shopConfig = useMemo(
    () => ({
      ...config,
      shopName: currentShopName(config?.shopName),
      calendarSystem: "ethiopian",
      calendarStyle: !config?.calendarStyle || config.calendarStyle === "dual" ? "amharic" : config.calendarStyle,
    }),
    [config],
  );

  const contextValue = useMemo(
    () => ({
      // State
      activeTab,
      setActiveTab,
      config: shopConfig,
      products,
      sales,
      expenses,
      debts,
      restocks,
      toast,
      showToast,
      currency,
      lowStockCount,
      unpaidDebtsCount,
      cloudStatus,
      pendingCount,
      lastSyncedAt,
      syncNow,
      reloadFromCloud,
      activeShopId,
      activateShop,
      deactivateShop,
      role,
      isOwner,
      syncIssues,
      retrySyncIssue,
      discardSyncIssue,

      // Handlers
      handleCompleteSale,
      handleVoidSale,
      handleUpdateSale,
      handleRestockLiters,
      handleUpdateRefill,
      handleDeleteRefill,
      handleCorrectStock,
      handleAddProduct,
      handleUpdateProduct,
      handleAddExpense,
      handleDeleteExpense,
      handleUpdateExpense,
      handleRecordDebtRepayment,
      handleCreateDebt,
      handleDeleteDebt,
      handleSaveConfig,
      handleResetDefaults,
      handleClearTransactionsOnly,
      handleImportData,
    }),
    [
      activeTab,
      shopConfig,
      products,
      sales,
      expenses,
      debts,
      restocks,
      toast,
      showToast,
      currency,
      lowStockCount,
      unpaidDebtsCount,
      cloudStatus,
      pendingCount,
      lastSyncedAt,
      syncNow,
      reloadFromCloud,
      activeShopId,
      activateShop,
      deactivateShop,
      role,
      isOwner,
      syncIssues,
      retrySyncIssue,
      discardSyncIssue,
      handleCompleteSale,
      handleVoidSale,
      handleUpdateSale,
      handleRestockLiters,
      handleUpdateRefill,
      handleDeleteRefill,
      handleCorrectStock,
      handleAddProduct,
      handleUpdateProduct,
      handleAddExpense,
      handleDeleteExpense,
      handleUpdateExpense,
      handleRecordDebtRepayment,
      handleCreateDebt,
      handleDeleteDebt,
      handleSaveConfig,
      handleResetDefaults,
      handleClearTransactionsOnly,
      handleImportData,
    ],
  );

  return <AppContext.Provider value={contextValue}>{children}</AppContext.Provider>;
}
