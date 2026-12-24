import { supabase, isSupabaseConfigured, requireSession } from "./supabaseClient";

export { isSupabaseConfigured };

// supabase-js puts the HTTP status on the response, not the error. Attach it so the
// sync queue can tell a temporary outage (0 = network, 5xx, 429) from a rejection.
export const withStatus = (error, status) => {
  if (error && typeof error === "object" && error.status == null) {
    try {
      error.status = status === 0 ? 503 : status;
    } catch {
      // Frozen error object; classification falls back to the message.
    }
  }
  return error;
};

const requireClient = () => {
  if (!supabase) throw new Error("Supabase is not configured.");
  return supabase;
};

const PAGE_SIZE = 500;
// Pages downloaded at the same time once the row count is known. A shop with a year of
// sales has tens of pages; fetching them one by one made start-up slow on mobile data.
const PARALLEL_PAGES = 4;

const fetchAll = async (table, configureQuery = (query) => query) => {
  const client = requireClient();
  // A unique tie-breaker keeps offset pages stable when many rows share a timestamp.
  const page = async (from, withCount = false) => {
    const query = configureQuery(client.from(table).select("*", withCount ? { count: "exact" } : undefined)).order("id", {
      ascending: true,
    });
    const { data, error, status, count } = await query.range(from, from + PAGE_SIZE - 1);
    if (error) throw withStatus(error, status);
    return { data: data || [], count };
  };

  const first = await page(0, true);
  const rows = [...first.data];
  if (first.data.length < PAGE_SIZE) return rows;

  let next = PAGE_SIZE;
  if (typeof first.count === "number") {
    const starts = [];
    for (let from = PAGE_SIZE; from < first.count; from += PAGE_SIZE) starts.push(from);
    for (let i = 0; i < starts.length; i += PARALLEL_PAGES) {
      const results = await Promise.all(starts.slice(i, i + PARALLEL_PAGES).map((from) => page(from)));
      for (const result of results) rows.push(...result.data);
    }
    next = starts.length ? starts[starts.length - 1] + PAGE_SIZE : PAGE_SIZE;
    // Rows added while paging push the tail further; keep going until a short page.
    if (rows.length < next) return dedupeById(rows);
  }

  for (let from = next; ; from += PAGE_SIZE) {
    const { data } = await page(from);
    rows.push(...data);
    if (data.length < PAGE_SIZE) return dedupeById(rows);
  }
};

// Offset paging can return a row twice if rows are inserted mid-download.
const dedupeById = (rows) => {
  const seen = new Set();
  return rows.filter((row) => {
    if (row?.id == null) return true;
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
};

export const normalizeProductFromSupabase = (p) => {
  if (!p) return null;
  const productName = p.name || p.product_name || p.local_name || "Liquid Soap";
  const isLargo = p.id === "prod-largo" || productName.includes("Largo") || productName.includes("ላርጎ");
  const isBerekina = p.id === "prod-berekina" || productName.includes("Berekina") || productName.includes("በረኪና");

  return {
    id: p.id,
    name: productName,
    localName:
      p.local_name ||
      p.localName ||
      (isLargo ? "ላርጎ ፈሳሽ ሳሙና" : isBerekina ? "በረኪና ማጽጃ" : productName),
    category: p.category || (isBerekina ? "በረኪና" : "ላርጎ"),
    scent: p.scent || p.fragrance_or_color || "",
    color: p.color || (isBerekina ? "#06b6d4" : "#0d9488"),
    iconEmoji: p.icon_emoji || "",
    pricePerLiter: Number(p.price_per_liter ?? p.selling_price) || (isLargo ? 110 : 75),
    pricePerHalfLiter:
      p.price_per_half_liter == null
        ? null
        : Number(p.price_per_half_liter),
    costPerLiter: Number(p.cost_per_liter ?? p.cost_price) || (isLargo ? 65 : 45),
    stockLiters: Number(p.stock_liters ?? p.current_stock) || 0,
    minStockAlert: Number(p.min_stock_alert) || 20,
    soldLiters: Number(p.sold_liters) || 0,
    description: p.description || "",
  };
};

export const normalizeSaleFromSupabase = (s) => {
  if (!s) return null;
  const items = Array.isArray(s.items)
    ? s.items.map((i) => ({
        productId: i.productId || "prod-unknown",
        name: i.productName || i.name || "Liquid Soap",
        pricePerLiter: Number(i.unitPrice ?? i.pricePerLiter) || 0,
        liters: Number(i.quantity ?? i.liters) || 0,
        totalPrice: Number(i.subtotal ?? i.totalPrice) || 0,
        totalCost: Number(i.totalCost) || 0,
        color: i.color || "#0d9488",
        scent: i.scent || "",
      }))
    : [];
  const totalAmount = Number(s.total_amount ?? s.total) || 0;

  return {
    id: s.id,
    invoiceNumber: s.invoice_number || s.id,
    date: s.date || s.created_at || new Date().toISOString(),
    customerName: s.customer_name || "Walk-in Customer",
    customerPhone: s.customer_phone || "N/A",
    paymentMethod: s.payment_method || "Cash",
    items,
    subtotal: Number(s.subtotal) || totalAmount,
    discount: Number(s.discount) || 0,
    total: totalAmount,
    profit: Number(s.profit) || 0,
    totalLiters: items.reduce((total, item) => total + item.liters, 0) || Number(s.total_liters) || 0,
    cashTendered: s.cash_tendered == null ? null : Number(s.cash_tendered),
    changeDue: s.change_due == null ? null : Number(s.change_due),
    note: s.notes || s.note || "",
    status: s.status || s.payment_status || "Completed",
    creditDueDate: s.credit_due_date || null,
  };
};

export const normalizeExpenseFromSupabase = (e) => {
  if (!e) return null;
  const notes = e.notes || e.note || "";
  let litersBought = Number(e.liters_bought ?? e.litersBought) || null;
  let pricePerLiter = Number(e.price_per_liter ?? e.pricePerLiter) || null;
  let unit = e.unit || "L";

  if (!litersBought && notes) {
    const match = notes.match(/(\d+(?:\.\d+)?)\s*(L|kg)\s*@\s*(\d+(?:\.\d+)?)/i);
    if (match) {
      litersBought = parseFloat(match[1]);
      unit = match[2];
      pricePerLiter = parseFloat(match[3]);
    }
  }

  return {
    id: e.id,
    title: e.title || "Shop Expense",
    category: e.category || "Supplies",
    amount: Number(e.amount) || 0,
    paymentMethod: e.payment_method || "Cash",
    date: e.date || e.created_at || new Date().toISOString(),
    litersBought,
    pricePerLiter,
    unit,
    notes,
  };
};

export const normalizeDebtFromSupabase = (debt, payments = []) => {
  if (!debt) return null;
  const totalAmount = Number(debt.total_amount) || 0;
  const paidAmount = Number(debt.paid_amount) || 0;
  const remainingBalance = Number(debt.remaining_balance ?? (totalAmount - paidAmount)) || 0;

  return {
    id: debt.id,
    customerName: debt.customer_name || "Customer",
    customerPhone: debt.customer_phone || "N/A",
    saleId: debt.sale_id || "",
    date: debt.date || debt.created_at || new Date().toISOString(),
    totalAmount,
    paidAmount,
    remainingBalance,
    dueDate: debt.due_date || "",
    status: debt.status || (remainingBalance <= 0 ? "Settled" : paidAmount > 0 ? "Partially Paid" : "Unpaid"),
    notes: debt.notes || "",
    payments,
  };
};

export const fetchSupabaseProducts = async () =>
  (await fetchAll("products"))
    .map(normalizeProductFromSupabase)
    .filter(Boolean);

export const fetchSupabaseSales = async () =>
  (await fetchAll("sales", (query) => query.neq("status", "Voided").order("created_at", { ascending: false })))
    .map(normalizeSaleFromSupabase)
    .filter(Boolean);

export const fetchSupabaseExpenses = async () =>
  (await fetchAll("expenses", (query) => query.order("created_at", { ascending: false })))
    .map(normalizeExpenseFromSupabase)
    .filter(Boolean);

export const normalizeRestockFromSupabase = (row) => ({
  id: row.id,
  productId: row.product_id,
  productName: row.product_name || "",
  liters: Number(row.liters) || 0,
  date: row.date,
});

// True until supabase/patches/refill_history.sql has been run on the project.
const isMissingInDatabase = (error) => ["PGRST202", "PGRST205", "42P01", "42883"].includes(error?.code);

// null when the database doesn't have the refill history yet; everything else keeps working.
export const fetchSupabaseRestocks = async () => {
  try {
    const rows = await fetchAll("restocks", (query) => query.order("date", { ascending: false }));
    return rows.map(normalizeRestockFromSupabase);
  } catch (error) {
    if (isMissingInDatabase(error)) return null;
    throw error;
  }
};

export const fetchSupabaseDebts = async () => {
  const [debts, payments] = await Promise.all([
    fetchAll("debts", (query) => query.order("created_at", { ascending: false })),
    fetchAll("debt_payments", (query) => query.order("date", { ascending: false })),
  ]);
  const paymentsByDebt = new Map();
  for (const payment of payments) {
    const list = paymentsByDebt.get(payment.debt_id) || [];
    list.push({
      id: payment.id,
      date: payment.date,
      amount: Number(payment.amount),
      paymentMethod: payment.payment_method,
      note: payment.note,
    });
    paymentsByDebt.set(payment.debt_id, list);
  }
  return debts.map((debt) => normalizeDebtFromSupabase(debt, paymentsByDebt.get(debt.id) || [])).filter(Boolean);
};

export const fetchSupabaseConfig = async () => {
  const client = requireClient();
  const { data, error, status } = await client.from("shop_config").select("*").order("updated_at", { ascending: false }).limit(1);
  if (error) throw withStatus(error, status);
  const row = data?.[0];
  if (!row) return null;
  return {
    shopName: row.shop_name || row.store_name,
    tagline: row.tagline,
    ownerName: row.owner_name,
    phone: row.phone,
    address: row.address || row.location,
    currency: row.currency,
    calendarSystem: row.calendar_system,
    calendarStyle: row.calendar_style,
    receiptFooter: row.receipt_footer,
    taxRate: Number(row.tax_rate ?? row.vat_percent) || 0,
  };
};

const toSalePayload = (sale) => {
  const totalAmount = Number(sale.total ?? sale.total_amount) || 0;
  return {
    id: sale.id,
    invoice_number: sale.id?.replace("REC-", "INV-") || sale.id,
    date: sale.date,
    customer_name: sale.customerName,
    customer_phone: sale.customerPhone,
    payment_method: sale.paymentMethod,
    items: sale.items || [],
    subtotal: sale.subtotal,
    discount: sale.discount,
    total: totalAmount,
    total_liters: sale.totalLiters,
    total_cost: sale.items?.reduce((total, item) => total + (Number(item.totalCost) || 0), 0) || 0,
    profit: sale.profit,
    cash_tendered: sale.cashTendered,
    change_due: sale.changeDue,
    note: sale.note,
    credit_due_date: sale.creditDueDate,
    debt_id: sale.paymentMethod === "Credit" ? `debt-${sale.id.replace("REC-", "")}` : null,
    status: sale.status,
  };
};

export const recordSaleInSupabase = async (sale) => {
  const { error, status } = await requireClient().rpc("record_sale", { p_sale: toSalePayload(sale) });
  if (error) throw withStatus(error, status);
};

// Owner-only. The server moves stock by the net change per product.
export const updateSaleInSupabase = async (sale) => {
  const { error, status } = await requireClient().rpc("update_sale", { p_sale: toSalePayload(sale) });
  if (error) throw withStatus(error, status);
};

export const voidSaleInSupabase = async (saleId) => {
  const { error, status } = await requireClient().rpc("void_sale", { p_sale_id: saleId });
  if (error) throw withStatus(error, status);
};

export const clearShopSalesInSupabase = async () => {
  const { error, status } = await requireClient().rpc("clear_shop_sales");
  if (error) throw withStatus(error, status);
};

const toProductRow = (product) => ({
  id: product.id,
  name: product.name,
  local_name: product.localName || "",
  category: product.category,
  scent: product.scent,
  color: product.color,
  icon_emoji: product.iconEmoji || "",
  price_per_liter: product.pricePerLiter,
  price_per_half_liter: product.pricePerHalfLiter ?? null,
  cost_per_liter: product.costPerLiter,
  stock_liters: product.stockLiters,
  min_stock_alert: product.minStockAlert,
  sold_liters: product.soldLiters || 0,
  description: product.description || "",
});

// Existing products keep their server-side stock; stock_liters is only used when
// the product is first created. Stock changes go through sales and restock_product.
export const upsertProductInSupabase = async (product) => {
  const { error, status } = await requireClient().rpc("upsert_product", { p_product: toProductRow(product) });
  if (error) throw withStatus(error, status);
};

export const restockProductInSupabase = async ({ restockId, productId, liters, costPerLiter, date }) => {
  const client = requireClient();
  const params = {
    p_restock_id: restockId,
    p_product_id: productId,
    p_liters: Number(liters),
    p_cost_per_liter: costPerLiter == null ? null : Number(costPerLiter),
  };
  let { error, status } = await client.rpc("restock_product", date ? { ...params, p_date: date } : params);
  // Databases without the refill history patch don't know p_date.
  if (date && isMissingInDatabase(error)) ({ error, status } = await client.rpc("restock_product", params));
  if (error) throw withStatus(error, status);
};

export const updateRestockInSupabase = async ({ restockId, liters, date }) => {
  const { error, status } = await requireClient().rpc("update_restock", {
    p_restock_id: restockId,
    p_liters: Number(liters),
    p_date: date,
  });
  if (error) throw withStatus(error, status);
};

export const deleteRestockInSupabase = async ({ restockId }) => {
  const { error, status } = await requireClient().rpc("delete_restock", { p_restock_id: restockId });
  if (error) throw withStatus(error, status);
};

export const correctStockInSupabase = async ({ correctionId, productId, change }) => {
  const { error, status } = await requireClient().rpc("correct_product_stock", {
    p_correction_id: correctionId,
    p_product_id: productId,
    p_change: Number(change),
  });
  if (error) throw withStatus(error, status);
};

export const updateProductStockInSupabase = async (productId, newStockLiters) => {
  const { data, error, status } = await requireClient()
    .from("products")
    .update({ stock_liters: Number(newStockLiters) })
    .eq("id", productId)
    .select("id")
    .maybeSingle();
  if (error) throw withStatus(error, status);
  if (!data) throw new Error(`Product ${productId} was not found in the cloud shop.`);
};

export const deleteProductFromSupabase = async (productId) => {
  const { error, status } = await requireClient().from("products").delete().eq("id", productId);
  if (error) throw withStatus(error, status);
};

const toExpensePayload = (expense) => ({
  id: expense.id,
  title: expense.title,
  category: expense.category || "Supplies",
  amount: Number(expense.amount) || 0,
  payment_method: expense.paymentMethod || "Cash",
  date: expense.date || new Date().toISOString(),
  note: expense.notes || "",
  notes: expense.notes || "",
});

export const recordExpenseInSupabase = async (expense) => {
  const payload = toExpensePayload(expense);
  // Insert-only: expenses are never edited, and cashiers may add but not change them.
  const { error, status } = await requireClient().from("expenses").upsert(payload, { onConflict: "shop_id,id", ignoreDuplicates: true });
  if (error) throw withStatus(error, status);
};

// Owner-only (row-level security). The row's id and shop never change.
export const updateExpenseInSupabase = async (expense) => {
  const { id, ...changes } = toExpensePayload(expense);
  const { error, status } = await requireClient().from("expenses").update(changes).eq("id", id);
  if (error) throw withStatus(error, status);
};

export const deleteExpenseFromSupabase = async (expenseId) => {
  const { error, status } = await requireClient().from("expenses").delete().eq("id", expenseId);
  if (error) throw withStatus(error, status);
};

// Balances are computed on the server; repayments go through record_debt_payment.
export const recordDebtInSupabase = async (debt) => {
  const { error, status } = await requireClient().rpc("create_manual_debt", {
    p_debt: {
      id: debt.id,
      customer_name: debt.customerName,
      customer_phone: debt.customerPhone || "N/A",
      sale_id: debt.saleId || null,
      date: debt.date || new Date().toISOString(),
      total_amount: Number(debt.totalAmount) || 0,
      due_date: debt.dueDate || null,
      notes: debt.notes || "",
    },
  });
  if (error) throw withStatus(error, status);
};

export const fetchShopRole = async () => {
  const client = requireClient();
  const { data: sessionData } = await client.auth.getSession();
  const userId = sessionData?.session?.user?.id;
  if (!userId) return null;
  const { data, error, status } = await client.from("shop_members").select("role").eq("user_id", userId).maybeSingle();
  if (error) throw withStatus(error, status);
  return data?.role || null;
};

export const deleteDebtFromSupabase = async (debtId) => {
  const { error, status } = await requireClient().from("debts").delete().eq("id", debtId);
  if (error) throw withStatus(error, status);
};

export const recordDebtPaymentInSupabase = async (debtId, payment) => {
  const { error, status } = await requireClient().rpc("record_debt_payment", {
    p_payment: {
      id: payment.id,
      debt_id: debtId,
      amount: payment.amount,
      payment_method: payment.paymentMethod,
      note: payment.note,
      date: payment.date,
    },
  });
  if (error) throw withStatus(error, status);
};

export const addInitialProductsInSupabase = async (products) => {
  if (!products.length) return;
  const { error, status } = await requireClient().from("products").upsert(
    products.map(toProductRow),
    { onConflict: "shop_id,id", ignoreDuplicates: true }
  );
  if (error) throw withStatus(error, status);
};

export const updateShopConfigInSupabase = async (config, shopId) => {
  const payload = {
    id: shopId,
    shop_id: shopId,
    shop_name: config.shopName,
    store_name: config.shopName,
    tagline: config.tagline,
    owner_name: config.ownerName,
    phone: config.phone,
    address: config.address,
    location: config.address,
    currency: config.currency,
    calendar_system: config.calendarSystem,
    calendar_style: config.calendarStyle,
    receipt_footer: config.receiptFooter,
    tax_rate: config.taxRate || 0,
    vat_percent: config.taxRate || 0,
    updated_at: new Date().toISOString(),
  };
  const { error, status } = await requireClient().from("shop_config").upsert(payload);
  if (error) throw withStatus(error, status);
};

export const runCloudOperation = async (operation) => {
  await requireSession();
  switch (operation.type) {
    case "sale":
      return recordSaleInSupabase(operation.payload);
    case "sale_update":
      return updateSaleInSupabase(operation.payload);
    case "void_sale":
      return voidSaleInSupabase(operation.payload.saleId);
    case "clear_sales":
      return clearShopSalesInSupabase();
    case "stock_update":
      return updateProductStockInSupabase(operation.payload.productId, operation.payload.stockLiters);
    case "product_upsert":
      return upsertProductInSupabase(operation.payload);
    case "product_restock":
      return restockProductInSupabase(operation.payload);
    case "restock_update":
      return updateRestockInSupabase(operation.payload);
    case "restock_delete":
      return deleteRestockInSupabase(operation.payload);
    case "stock_correction":
      return correctStockInSupabase(operation.payload);
    case "product_delete":
      return deleteProductFromSupabase(operation.payload.productId);
    case "expense_upsert":
      return recordExpenseInSupabase(operation.payload);
    case "expense_update":
      return updateExpenseInSupabase(operation.payload);
    case "expense_delete":
      return deleteExpenseFromSupabase(operation.payload.expenseId);
    case "debt_upsert":
      return recordDebtInSupabase(operation.payload);
    case "debt_delete":
      return deleteDebtFromSupabase(operation.payload.debtId);
    case "debt_payment":
      return recordDebtPaymentInSupabase(operation.payload.debtId, operation.payload.payment);
    case "config_upsert":
      return updateShopConfigInSupabase(operation.payload.config, operation.payload.shopId);
    case "initial_products":
      return addInitialProductsInSupabase(operation.payload.products);
    default:
      throw new Error(`Unknown pending cloud operation: ${operation.type}`);
  }
};

// Coalesces bursts of change events (one sale touches sales, products and debts) into one
// call per table. The handler receives every event payload from the burst.
const batchEvents = (fn, waitMs) => {
  let timer = null;
  let payloads = [];
  const batched = (payload) => {
    payloads.push(payload);
    clearTimeout(timer);
    timer = setTimeout(() => {
      const burst = payloads;
      timer = null;
      payloads = [];
      fn(burst);
    }, waitMs);
  };
  batched.cancel = () => {
    clearTimeout(timer);
    payloads = [];
  };
  return batched;
};

export const subscribeToRealtimeChanges = (...handlers) => {
  if (!supabase) return () => {};
  const [onProductsChange, onSalesChange, onExpensesChange, onDebtsChange, onConfigChange] = handlers.map((handler) =>
    batchEvents(handler, 600)
  );
  const channel = supabase
    .channel("supabase-realtime-changes")
    .on("postgres_changes", { event: "*", schema: "public", table: "products" }, onProductsChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "sales" }, onSalesChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "expenses" }, onExpensesChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "debts" }, onDebtsChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "debt_payments" }, onDebtsChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "shop_config" }, onConfigChange)
    .subscribe();

  return () => {
    [onProductsChange, onSalesChange, onExpensesChange, onDebtsChange, onConfigChange].forEach((handler) => handler.cancel());
    supabase.removeChannel(channel);
  };
};
