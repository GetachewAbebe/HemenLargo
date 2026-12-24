import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Plus, Trash2, TriangleAlert, UserRound } from "lucide-react";
import { soundFX } from "../utils/audio";
import { useApp } from "../context";
import OrderItems from "./pos/OrderItems";
import PaymentSection from "./pos/PaymentSection";
import SaleOptions from "./pos/SaleOptions";
import { createRecordId } from "../utils/ids";
import { getProductSalePrice } from "../services/productPricing";
import { formatSignedAmount, localDateKey } from "../services/formatters";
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

  const [selectedId, setSelectedId] = useState(null);
  const [litersInput, setLitersInput] = useState("");
  const litersRef = useRef(null);
  const [cart, setCart] = useState([]);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("Cash");
  const [cashReceived, setCashReceived] = useState("");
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

  const litersInOrder = useMemo(
    () => Object.fromEntries(cart.map((item) => [item.productId, item.liters])),
    [cart]
  );

  // The product being added; falls back to the first one with stock left.
  const selectedProduct = useMemo(() => {
    const chosen = products.find((p) => p.id === selectedId);
    if (chosen) return chosen;
    return products.find((p) => (Number(p.stockLiters) || 0) - (litersInOrder[p.id] || 0) > 0) || products[0] || null;
  }, [products, selectedId, litersInOrder]);

  const typedLiters = parseFloat(litersInput);
  const typedValid = Number.isFinite(typedLiters) && typedLiters > 0;
  const typedPrice = selectedProduct && typedValid ? getProductSalePrice(selectedProduct, typedLiters) : 0;

  const pickProduct = (id) => {
    soundFX.playPop();
    setSelectedId(id);
    setErrorMessage("");
    litersRef.current?.focus();
  };

  const addTypedLiters = () => {
    if (!selectedProduct || !typedValid) return;
    if (addToCart(selectedProduct, typedLiters)) {
      setLitersInput("");
      litersRef.current?.focus();
    }
  };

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
  const canCheckout = cart.length > 0;

  const handleCheckout = () => {
    setErrorMessage("");
    if (cart.length === 0) {
      soundFX.playWarning();
      setErrorMessage("Add at least one item to the order.");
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
      note: note || "Standard counter refill",
      status: "Completed",
      creditDueDate: null,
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

  const availableOf = (product) => Math.max(0, (Number(product.stockLiters) || 0) - (litersInOrder[product.id] || 0));

  if (products.length === 0) {
    return (
      <div className="rg-empty ui-card animate-fade">
        <h3>No products yet</h3>
        <p>Add Largo and Berekina with their tank stock in Inventory, then set prices in Settings → Prices.</p>
        <button type="button" className="ui-btn ui-btn--primary" onClick={() => setActiveTab("inventory")}>
          Go to Inventory
        </button>
      </div>
    );
  }

  return (
    <div className="rg-register animate-fade">
      <section className="rg-form ui-card" aria-label="Sale registration">
        <header className="rg-order-head">
          <div>
            <h3>Sale registration</h3>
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
        </header>

        <div className="rg-form-body">
          {errorMessage && (
            <div className="rg-alert animate-pop" role="alert">
              <TriangleAlert size={16} aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          <section className="rg-section">
            <h4 className="rg-section-title">Product</h4>
            <div className="rg-picks" role="radiogroup" aria-label="Product">
              {products.map((product) => {
                const available = availableOf(product);
                const selected = selectedProduct?.id === product.id;
                const isLow = (Number(product.stockLiters) || 0) <= (Number(product.minStockAlert) || 40);
                return (
                  <button
                    key={product.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={`rg-pick${selected ? " is-selected" : ""}`}
                    style={{ "--tile-color": product.color || "#0d9488" }}
                    disabled={available <= 0}
                    onClick={() => pickProduct(product.id)}
                  >
                    <span className="rg-pick-dot" aria-hidden="true" />
                    <span className="rg-pick-main">
                      <strong>{product.name}</strong>
                      <span className={isLow ? "is-low" : undefined}>
                        {available <= 0 ? "Tank empty" : `${available.toFixed(1)} L left`}
                      </span>
                    </span>
                    <span className="rg-pick-price">
                      {Number(product.pricePerLiter) || 0}
                      <small>{currency}/L</small>
                    </span>
                  </button>
                );
              })}
            </div>

            <form
              className="rg-add-row"
              onSubmit={(e) => {
                e.preventDefault();
                addTypedLiters();
              }}
            >
              <label className="rg-liters">
                <span className="rg-label">Liters</span>
                <span className="rg-liters-input">
                  <input
                    ref={litersRef}
                    type="number"
                    inputMode="decimal"
                    min="0.1"
                    step="0.1"
                    placeholder="0"
                    value={litersInput}
                    onChange={(e) => {
                      setErrorMessage("");
                      setLitersInput(e.target.value);
                    }}
                    aria-label={selectedProduct ? `Liters of ${selectedProduct.name}` : "Liters"}
                  />
                  <span>L</span>
                </span>
              </label>
              <div className="rg-add-price" aria-live="polite">
                <span className="rg-label">Price</span>
                <strong>
                  {money(typedPrice)} <small>{currency}</small>
                </strong>
              </div>
              <button type="submit" className="ui-btn ui-btn--primary rg-add-btn" disabled={!typedValid || !selectedProduct}>
                <Plus size={17} strokeWidth={2.4} aria-hidden="true" />
                Add to order
              </button>
            </form>
          </section>

          <section className="rg-section">
            <h4 className="rg-section-title">Order</h4>
            <OrderItems cart={cart} currency={currency} onChangeLiters={changeLiters} onRemove={removeFromCart} />
          </section>

          <section className="rg-section">
            <h4 className="rg-section-title">Customer</h4>
            <div className="rg-customer-fields">
              <label className="rg-input-icon">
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
            Complete sale
            <span className="rg-complete-kbd" aria-hidden="true">Ctrl ↵</span>
          </button>
        </div>
      </section>
    </div>
  );
}
