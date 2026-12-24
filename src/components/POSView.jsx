import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Search, Trash2, TriangleAlert, UserRound } from "lucide-react";
import { soundFX } from "../utils/audio";
import { useApp } from "../context";
import ProductTile from "./pos/ProductTile";
import OrderItems from "./pos/OrderItems";
import PaymentSection from "./pos/PaymentSection";
import SaleOptions from "./pos/SaleOptions";
import { createRecordId } from "../utils/ids";
import { getProductSalePrice } from "../services/productPricing";
import { formatSignedAmount, getDateDaysAhead, localDateKey } from "../services/formatters";
import { calculateCartTotals } from "../services/saleService";
import { OWN_BOTTLE_DISCOUNT } from "../constants/containers";
import { useNow } from "../hooks/useNow";

const WALK_IN = "Walk-in Customer";

function generateReceiptId() {
  const d = new Date();
  const datePart = `${d.getFullYear().toString().slice(-2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  return createRecordId(`REC-${datePart}`);
}

const currentTimeStr = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

const money = (value) => value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Builds a cart line for `liters` of `product`, priced with its 1 L / 0.5 L prices.
const cartLine = (product, liters) => {
  const totalPrice = getProductSalePrice(product, liters);
  return {
    productId: product.id,
    name: product.name,
    localName: product.localName,
    pricePerLiter: Number((totalPrice / liters).toFixed(2)),
    costPerLiter: product.costPerLiter,
    liters: Number(liters.toFixed(2)),
    totalPrice,
    totalCost: Number((liters * product.costPerLiter).toFixed(2)),
    color: product.color,
    scent: product.scent,
  };
};

export default function POSView(props) {
  const context = useApp();
  const products = props.products ?? context.products;
  const sales = props.sales ?? context.sales;
  const currency = props.currency ?? context.currency;
  const onCompleteSale = props.onCompleteSale ?? context.handleCompleteSale;
  const isActive = props.isActive ?? true;
  const { setActiveTab, config } = context;

  const [productQuery, setProductQuery] = useState("");
  const [cart, setCart] = useState([]);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("Cash");
  const [cashReceived, setCashReceived] = useState("");
  const [creditDueDate, setCreditDueDate] = useState(() => getDateDaysAhead(7));
  const [discount, setDiscount] = useState(0);
  const [ownBottle, setOwnBottle] = useState(false);
  const [note, setNote] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [dateMode, setDateMode] = useState("today"); // 'today' | 'yesterday' | 'custom'
  const [customDate, setCustomDate] = useState(() => localDateKey());
  const [customTime, setCustomTime] = useState(currentTimeStr);

  const recentCustomers = useMemo(() => {
    const map = new Map();
    for (const sale of sales) {
      if (sale.customerName && sale.customerName !== WALK_IN && !map.has(sale.customerName)) {
        map.set(sale.customerName, sale.customerPhone && sale.customerPhone !== "N/A" ? sale.customerPhone : "");
      }
      if (map.size >= 6) break;
    }
    return Array.from(map.entries());
  }, [sales]);

  const visibleProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) =>
      [p.name, p.localName, p.category, p.scent].some((field) => field?.toLowerCase().includes(q))
    );
  }, [products, productQuery]);

  const litersInOrder = useMemo(
    () => Object.fromEntries(cart.map((item) => [item.productId, item.liters])),
    [cart]
  );

  // Returns true when the liters were added.
  const addToCart = (product, liters) => {
    setErrorMessage("");
    const qty = parseFloat(liters);
    if (!qty || qty <= 0) return false;
    const newTotal = (litersInOrder[product.id] || 0) + qty;
    if (newTotal > product.stockLiters) {
      soundFX.playWarning();
      setErrorMessage(`Only ${product.stockLiters.toFixed(1)} L of ${product.name} left in the tank.`);
      return false;
    }
    soundFX.playPop();
    setCart((prev) =>
      prev.some((item) => item.productId === product.id)
        ? prev.map((item) => (item.productId === product.id ? cartLine(product, newTotal) : item))
        : [...prev, cartLine(product, qty)]
    );
    return true;
  };

  const changeLiters = (productId, delta) => {
    setErrorMessage("");
    const product = products.find((p) => p.id === productId);
    const item = cart.find((line) => line.productId === productId);
    if (!product || !item) return;
    const newLiters = Number((item.liters + delta).toFixed(2));
    if (newLiters > product.stockLiters) {
      soundFX.playWarning();
      setErrorMessage(`Only ${product.stockLiters.toFixed(1)} L of ${product.name} left in the tank.`);
      return;
    }
    soundFX.playPop();
    setCart((prev) =>
      newLiters <= 0
        ? prev.filter((line) => line.productId !== productId)
        : prev.map((line) => (line.productId === productId ? cartLine(product, newLiters) : line))
    );
  };

  const removeFromCart = (productId) => {
    soundFX.playTrash();
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  };

  const resetSale = useCallback(() => {
    setCart([]);
    setCustomerName("");
    setCustomerPhone("");
    setPaymentMethod("Cash");
    setCashReceived("");
    setCreditDueDate(getDateDaysAhead(7));
    setDiscount(0);
    setOwnBottle(false);
    setNote("");
    setErrorMessage("");
    setDateMode("today");
    setCustomDate(localDateKey());
    setCustomTime(currentTimeStr());
  }, []);

  const toggleOwnBottle = () => {
    setDiscount((prev) => Math.max(0, (Number(prev) || 0) + (ownBottle ? -OWN_BOTTLE_DISCOUNT : OWN_BOTTLE_DISCOUNT)));
    setOwnBottle((value) => !value);
  };

  const { grossSubtotal: subtotal, finalTotal, estimatedProfit, totalLiters } = calculateCartTotals(cart, discount);
  const isLoss = estimatedProfit < 0;
  const received = parseFloat(cashReceived) || 0;
  const changeDue = received > 0 ? Math.max(0, Number((received - finalTotal).toFixed(2))) : 0;

  // Shown in the date preview; "Now" sales take the exact time at checkout.
  const now = useNow(30_000);
  const effectiveDate = useMemo(() => {
    if (dateMode === "yesterday") return new Date(now.getTime() - 24 * 60 * 60 * 1000);
    if (dateMode === "custom" && customDate) {
      const [year, month, day] = customDate.split("-").map(Number);
      const [h, m] = (customTime || "").split(":").map(Number);
      return new Date(
        year,
        month - 1,
        day,
        Number.isFinite(h) ? h : now.getHours(),
        Number.isFinite(m) ? m : now.getMinutes()
      );
    }
    return now;
  }, [dateMode, customDate, customTime, now]);

  const trimmedName = customerName.trim();
  const isCredit = paymentMethod === "Credit";
  const creditNeedsName = isCredit && (!trimmedName || trimmedName === WALK_IN);
  const canCheckout = cart.length > 0 && !creditNeedsName && (!isCredit || Boolean(creditDueDate));

  const handleCheckout = () => {
    setErrorMessage("");
    if (cart.length === 0) {
      soundFX.playWarning();
      setErrorMessage("Add at least one item to the order.");
      return;
    }
    if (creditNeedsName) {
      soundFX.playWarning();
      setErrorMessage("Enter the customer's name to sell on credit.");
      return;
    }

    soundFX.playCheckoutChime();
    onCompleteSale({
      id: generateReceiptId(),
      date: (dateMode === "today" ? new Date() : effectiveDate).toISOString(),
      customerName: trimmedName || WALK_IN,
      customerPhone: customerPhone.trim() || "N/A",
      paymentMethod,
      items: cart,
      subtotal,
      discount: Number(discount) || 0,
      total: finalTotal,
      profit: estimatedProfit,
      totalLiters,
      cashTendered: paymentMethod === "Cash" && received > 0 ? received : null,
      changeDue: paymentMethod === "Cash" && received > 0 ? changeDue : null,
      note: note || (isCredit ? "Sale on credit" : "Standard counter refill"),
      status: isCredit ? "Credit" : "Completed",
      creditDueDate: isCredit ? creditDueDate : null,
    });
    resetSale();
  };

  // Ctrl/⌘ + Enter completes the sale while the register is on screen.
  const checkoutRef = useRef(handleCheckout);
  useLayoutEffect(() => {
    checkoutRef.current = handleCheckout;
  });
  useEffect(() => {
    if (!isActive) return undefined;
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.key !== "Enter") return;
      if (document.querySelector("[role='dialog'], .modal-backdrop, .receipt-modal-backdrop")) return;
      e.preventDefault();
      checkoutRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isActive]);

  return (
    <div className="rg-layout animate-fade">
      {/* Products */}
      <section className="rg-products" aria-label="Products">
        <div className="rg-toolbar">
          <div className="rg-search">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search products"
              value={productQuery}
              onChange={(e) => setProductQuery(e.target.value)}
              aria-label="Search products"
            />
          </div>
          <span className="rg-toolbar-count">
            {visibleProducts.length} of {products.length} products
          </span>
        </div>

        {products.length === 0 ? (
          <div className="rg-empty ui-card">
            <h3>No products yet</h3>
            <p>Add your soaps with their prices and tank stock, and they will appear here ready to sell.</p>
            <button type="button" className="ui-btn ui-btn--primary" onClick={() => setActiveTab("inventory")}>
              Add products in Inventory
            </button>
          </div>
        ) : visibleProducts.length === 0 ? (
          <div className="rg-empty ui-card">
            <h3>No products match “{productQuery}”</h3>
            <button type="button" className="ui-btn ui-btn--secondary" onClick={() => setProductQuery("")}>
              Clear search
            </button>
          </div>
        ) : (
          <div className="rg-grid">
            {visibleProducts.map((product) => (
              <ProductTile
                key={product.id}
                product={product}
                currency={currency}
                litersInOrder={litersInOrder[product.id] || 0}
                onAdd={addToCart}
              />
            ))}
          </div>
        )}
      </section>

      {/* Order */}
      <aside className="rg-order ui-card" aria-label="Current order">
        <div className="rg-order-head">
          <div>
            <h3>Current order</h3>
            <p>
              {cart.length} {cart.length === 1 ? "item" : "items"} · {totalLiters.toFixed(1)} L
            </p>
          </div>
          {cart.length > 0 && (
            <button
              type="button"
              className="ui-btn ui-btn--ghost ui-btn--sm"
              onClick={() => {
                soundFX.playTrash();
                resetSale();
              }}
            >
              <Trash2 size={15} aria-hidden="true" />
              Clear
            </button>
          )}
        </div>

        <div className="rg-order-scroll">
          {errorMessage && (
            <div className="rg-alert animate-pop" role="alert">
              <TriangleAlert size={16} aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          <OrderItems cart={cart} currency={currency} onChangeLiters={changeLiters} onRemove={removeFromCart} />

          <section className="rg-section">
            <h4 className="rg-section-title">
              Customer{isCredit && <span className="rg-required"> · required for credit</span>}
            </h4>
            <div className="rg-customer-fields">
              <label className={`rg-input-icon${creditNeedsName ? " is-invalid" : ""}`}>
                <UserRound size={16} aria-hidden="true" />
                <input
                  type="text"
                  list="rg-customers"
                  placeholder="Walk-in customer"
                  value={customerName === WALK_IN ? "" : customerName}
                  aria-label="Customer name"
                  onChange={(e) => {
                    const value = e.target.value;
                    setCustomerName(value);
                    const match = recentCustomers.find(([name]) => name.toLowerCase() === value.toLowerCase());
                    if (match?.[1] && !customerPhone) setCustomerPhone(match[1]);
                  }}
                />
              </label>
              <input
                type="tel"
                placeholder="Phone (optional)"
                value={customerPhone}
                aria-label="Customer phone"
                onChange={(e) => setCustomerPhone(e.target.value)}
              />
              <datalist id="rg-customers">
                {recentCustomers.map(([name]) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>
            {recentCustomers.length > 0 && (
              <div className="rg-chips">
                {recentCustomers.map(([name, phone]) => (
                  <button
                    key={name}
                    type="button"
                    className={`rg-chip${customerName === name ? " is-selected" : ""}`}
                    onClick={() => {
                      soundFX.playPop();
                      setCustomerName(name);
                      setCustomerPhone(phone || "");
                    }}
                    title={phone || name}
                  >
                    {name}
                  </button>
                ))}
              </div>
            )}
          </section>

          <PaymentSection
            method={paymentMethod}
            onMethodChange={setPaymentMethod}
            total={finalTotal}
            currency={currency}
            cashReceived={cashReceived}
            onCashReceivedChange={setCashReceived}
            dueDate={creditDueDate}
            onDueDateChange={setCreditDueDate}
          />

          <SaleOptions
            currency={currency}
            calendarSystem={config.calendarSystem}
            subtotal={subtotal}
            discount={Number(discount) || 0}
            onDiscountChange={setDiscount}
            ownBottle={ownBottle}
            onOwnBottleToggle={toggleOwnBottle}
            note={note}
            onNoteChange={setNote}
            dateMode={dateMode}
            onDateModeChange={setDateMode}
            customDate={customDate}
            onCustomDateChange={setCustomDate}
            customTime={customTime}
            onCustomTimeChange={setCustomTime}
            effectiveDate={effectiveDate}
          />
        </div>

        <div className="rg-checkout">
          <dl className="rg-totals">
            <div>
              <dt>Subtotal</dt>
              <dd>{money(subtotal)}</dd>
            </div>
            {Number(discount) > 0 && (
              <div className="rg-totals-discount">
                <dt>Discount{ownBottle ? " (own bottle)" : ""}</dt>
                <dd>−{money(Number(discount))}</dd>
              </div>
            )}
            <div className={isLoss ? "rg-totals-loss" : "rg-totals-margin"}>
              <dt>{isLoss ? "Loss (below cost)" : "Profit"}</dt>
              <dd>{formatSignedAmount(estimatedProfit)}</dd>
            </div>
          </dl>
          <div className="rg-grand">
            <span>Total</span>
            <strong>
              {money(finalTotal)} <small>{currency}</small>
            </strong>
          </div>
          <button
            type="button"
            className="ui-btn ui-btn--primary ui-btn--lg ui-btn--block rg-complete"
            disabled={!canCheckout}
            onClick={handleCheckout}
            title="Complete sale (Ctrl + Enter)"
          >
            {isCredit ? "Record credit sale" : "Complete sale"}
            <span className="rg-complete-kbd" aria-hidden="true">Ctrl ↵</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
