import React, { useState, useMemo } from "react";
import { soundFX } from "../utils/audio";
import { useApp } from "../context";
import DispenserStation from "./pos/DispenserStation";
import CartItemList from "./pos/CartItemList";
import CustomerSection from "./pos/CustomerSection";
import CashTenderCard from "./pos/CashTenderCard";
import SaleDateSelector from "./pos/SaleDateSelector";
import { createRecordId } from "../utils/ids";
import { getProductSalePrice } from "../services/productPricing";
import { localDateKey, formatSignedAmount } from "../services/formatters";
import { calculateCartTotals } from "../services/saleService";

function generateReceiptId() {
  const d = new Date();
  const datePart = `${d.getFullYear().toString().slice(-2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  return createRecordId(`REC-${datePart}`);
}

export default function POSView(props) {
  const context = useApp();
  const products = props.products ?? context.products;
  const sales = props.sales ?? context.sales;
  const currency = props.currency ?? context.currency;
  const onCompleteSale = props.onCompleteSale ?? context.handleCompleteSale;
  const setActiveTab = context.setActiveTab;

  const [cart, setCart] = useState([]);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("Cash");
  const [cashTendered, setCashTendered] = useState("");
  const [discountAmount, setDiscountAmount] = useState(0);
  const [byocDiscountActive, setByocDiscountActive] = useState(false);
  const [customLiters, setCustomLiters] = useState({});
  const [saleNotes, setSaleNotes] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  // Sale Registration Date State
  const [saleDateMode, setSaleDateMode] = useState("today"); // 'today' | 'yesterday' | 'custom'
  const [customDateStr, setCustomDateStr] = useState(() => localDateKey());
  const [customTimeStr, setCustomTimeStr] = useState(() => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  });

  // Quick repeat customer suggestions from past sales
  const recentCustomers = useMemo(() => {
    const map = new Map();
    sales.forEach((item) => {
      if (item.customerName && item.customerName !== "Walk-in Customer" && !map.has(item.customerName)) {
        map.set(item.customerName, item.customerPhone && item.customerPhone !== "N/A" ? item.customerPhone : "");
      }
    });
    return Array.from(map.entries()).slice(0, 5);
  }, [sales]);

  // Add items to cart
  const addToCart = (product, litersToAdd) => {
    setErrorMessage("");
    const qty = parseFloat(litersToAdd);
    if (!qty || qty <= 0) return;

    if (qty > product.stockLiters) {
      soundFX.playWarning();
      setErrorMessage(
        `Cannot add ${qty}L of "${product.name}". Only ${product.stockLiters.toFixed(1)}L available in tank.`
      );
      return;
    }

    soundFX.playPop();

    setCart((prevCart) => {
      const existingIndex = prevCart.findIndex((item) => item.productId === product.id);
      if (existingIndex > -1) {
        const updated = [...prevCart];
        const newTotalLiters = updated[existingIndex].liters + qty;
        if (newTotalLiters > product.stockLiters) {
          soundFX.playWarning();
          setErrorMessage(
            `Total requested (${newTotalLiters}L) exceeds tank stock (${product.stockLiters}L).`
          );
          return prevCart;
        }
        const totalPrice = getProductSalePrice(product, newTotalLiters);
        updated[existingIndex] = {
          ...updated[existingIndex],
          liters: Number(newTotalLiters.toFixed(2)),
          totalPrice,
          pricePerLiter: Number((totalPrice / newTotalLiters).toFixed(2)),
          totalCost: Number((newTotalLiters * product.costPerLiter).toFixed(2)),
        };
        return updated;
      } else {
        const totalPrice = getProductSalePrice(product, qty);
        return [
          ...prevCart,
          {
            productId: product.id,
            name: product.name,
            localName: product.localName,
            pricePerLiter: Number((totalPrice / qty).toFixed(2)),
            costPerLiter: product.costPerLiter,
            liters: Number(qty.toFixed(2)),
            totalPrice,
            totalCost: Number((qty * product.costPerLiter).toFixed(2)),
            color: product.color,
            scent: product.scent,
          },
        ];
      }
    });
  };

  // Toggle BYOC (Bring Your Own Container) Discount (-5 ETB)
  const toggleByocDiscount = () => {
    soundFX.playPop();
    if (!byocDiscountActive) {
      setDiscountAmount((prev) => (Number(prev) || 0) + 5);
      setByocDiscountActive(true);
    } else {
      setDiscountAmount((prev) => Math.max(0, (Number(prev) || 0) - 5));
      setByocDiscountActive(false);
    }
  };

  // Adjust liters in cart
  const updateCartLiters = (productId, delta) => {
    setErrorMessage("");
    const product = products.find((p) => p.id === productId);
    if (!product) return;

    soundFX.playPop();

    setCart((prev) =>
      prev
        .map((item) => {
          if (item.productId === productId) {
            const newLiters = Number((item.liters + delta).toFixed(2));
            if (newLiters <= 0) return null;
            if (newLiters > product.stockLiters) {
              soundFX.playWarning();
              setErrorMessage(`Cannot exceed current stock of ${product.stockLiters}L.`);
              return item;
            }
            const totalPrice = getProductSalePrice(product, newLiters);
            return {
              ...item,
              liters: newLiters,
              totalPrice,
              pricePerLiter: Number((totalPrice / newLiters).toFixed(2)),
              totalCost: Number((newLiters * item.costPerLiter).toFixed(2)),
            };
          }
          return item;
        })
        .filter(Boolean)
    );
  };

  const removeFromCart = (productId) => {
    soundFX.playTrash();
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  };

  const clearCart = () => {
    soundFX.playTrash();
    setCart([]);
    setCustomerName("");
    setCustomerPhone("");
    setCashTendered("");
    setDiscountAmount(0);
    setByocDiscountActive(false);
    setSaleNotes("");
    setErrorMessage("");
  };

  // Calculations
  // The own-bottle discount is already folded into discountAmount by toggleByocDiscount.
  const {
    grossSubtotal: subtotal,
    finalTotal,
    estimatedProfit,
    totalLiters,
  } = calculateCartTotals(cart, discountAmount);
  const isLoss = estimatedProfit < 0;
  const tenderedVal = parseFloat(cashTendered) || 0;
  const changeDue = tenderedVal > 0 ? Math.max(0, Number((tenderedVal - finalTotal).toFixed(2))) : 0;

  // Compute the chosen ISO date/time for the sale record
  const getEffectiveSaleDate = React.useCallback(() => {
    const now = new Date();
    if (saleDateMode === "today") {
      return now.toISOString();
    }
    if (saleDateMode === "yesterday") {
      const y = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      return y.toISOString();
    }
    if (saleDateMode === "custom" && customDateStr) {
      const [year, month, day] = customDateStr.split("-").map(Number);
      let hours = now.getHours();
      let minutes = now.getMinutes();
      if (customTimeStr) {
        const [h, m] = customTimeStr.split(":").map(Number);
        if (!isNaN(h) && !isNaN(m)) {
          hours = h;
          minutes = m;
        }
      }
      const chosen = new Date(year, month - 1, day, hours, minutes);
      return chosen.toISOString();
    }
    return now.toISOString();
  }, [saleDateMode, customDateStr, customTimeStr]);

  // Complete Checkout
  const handleCheckout = (e) => {
    e.preventDefault();
    setErrorMessage("");

    if (cart.length === 0) {
      soundFX.playWarning();
      setErrorMessage("Please select at least one soap item to checkout.");
      return;
    }

    soundFX.playCheckoutChime();

    const saleRecord = {
      id: generateReceiptId(),
      date: getEffectiveSaleDate(),
      customerName: customerName.trim() || "Walk-in Customer",
      customerPhone: customerPhone.trim() || "N/A",
      paymentMethod,
      items: cart,
      subtotal,
      discount: Number(discountAmount) || 0,
      total: finalTotal,
      profit: estimatedProfit,
      totalLiters,
      cashTendered: paymentMethod === "Cash" && tenderedVal > 0 ? tenderedVal : null,
      changeDue: paymentMethod === "Cash" && tenderedVal > 0 ? changeDue : null,
      note: saleNotes || "Standard counter refill",
      status: "Completed",
    };

    onCompleteSale(saleRecord);
    clearCart();
  };

  return (
    <div className="pos-layout-v2 animate-fade">
      {/* Product selection and quantity entry */}
      <section className="pos-stations-col">
        <div className="register-products-heading">
          <div>
            <h2>Choose products</h2>
            <p>Select a container size or enter a custom quantity.</p>
          </div>
          <span>{products.length} {products.length === 1 ? "product" : "products"}</span>
        </div>

        {products.length > 0 ? (
          <div className="stations-grid">
            {products.map((prod) => (
              <DispenserStation
                key={prod.id}
                product={prod}
                currency={currency}
                customLiterVal={customLiters[prod.id] || ""}
                onCustomLiterChange={(val) => setCustomLiters({ ...customLiters, [prod.id]: val })}
                onAddToCart={addToCart}
              />
            ))}
          </div>
        ) : (
          <div className="register-products-empty">
            <span className="register-empty-mark" aria-hidden="true">+</span>
            <h3>No products in this shop yet</h3>
            <p>Add Largo, Barikina, or your other products to begin a sale. Product prices and available stock will appear here.</p>
            <button type="button" onClick={() => setActiveTab("inventory")}>
              Add products in Inventory
            </button>
          </div>
        )}
      </section>

      {/* Shared cart, customer details, and checkout */}
      <section className="pos-cart-col">
        <div className="cart-card-v2">
          {/* Cart Header */}
          <div className="cart-header-v2">
            <div>
              <h3 className="cart-title-v2">Current Sale</h3>
              <span className="cart-subtitle-v2">
                {cart.length} {cart.length === 1 ? "Soap item" : "Soap items"} • {totalLiters.toFixed(1)} Liters
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              {cart.length > 0 && (
                <button type="button" className="btn-clear-cart" onClick={clearCart} title="Clear cart">
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* Validation Alert */}
          {errorMessage && (
            <div className="pos-error-banner animate-pop">
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Cart Items List */}
          <div className="cart-items-scroll">
            <CartItemList
              cart={cart}
              currency={currency}
              onUpdateLiters={updateCartLiters}
              onRemoveItem={removeFromCart}
            />
          </div>

          {/* Customer & Checkout Form */}
          <form className="cart-checkout-form" onSubmit={handleCheckout}>
            <CustomerSection
              customerName={customerName}
              setCustomerName={setCustomerName}
              customerPhone={customerPhone}
              setCustomerPhone={setCustomerPhone}
              recentCustomers={recentCustomers}
            />

            {/* Sale Registration Date Selector */}
            <SaleDateSelector
              saleDateMode={saleDateMode}
              onSelectMode={setSaleDateMode}
              customDateStr={customDateStr}
              onCustomDateChange={setCustomDateStr}
              customTimeStr={customTimeStr}
              onCustomTimeChange={setCustomTimeStr}
              onResetToToday={() => {
                setSaleDateMode("today");
                setCustomDateStr(localDateKey());
              }}
            />

            {/* Payment Method Selector */}
            <div className="field-group">
              <label className="field-label">
                <span>Payment Channel</span>
              </label>
              <div className="payment-grid-v2">
                <button
                  type="button"
                  className={`payment-tab ${paymentMethod === "Cash" ? "tab-active tab-cash" : ""}`}
                  onClick={() => {
                    soundFX.playPop();
                    setPaymentMethod("Cash");
                  }}
                >
                  <span>Cash (ጥሬ)</span>
                </button>

                <button
                  type="button"
                  className={`payment-tab ${paymentMethod === "Telebirr" ? "tab-active tab-telebirr" : ""}`}
                  onClick={() => {
                    soundFX.playPop();
                    setPaymentMethod("Telebirr");
                  }}
                >
                  <span>Telebirr</span>
                </button>

                <button
                  type="button"
                  className={`payment-tab ${paymentMethod === "CBE Birr" ? "tab-active tab-cbe" : ""}`}
                  onClick={() => {
                    soundFX.playPop();
                    setPaymentMethod("CBE Birr");
                  }}
                >
                  <span>CBE Birr</span>
                </button>
              </div>
            </div>

            {/* Cash Tendered & Change Due Calculator */}
            {paymentMethod === "Cash" && (
              <CashTenderCard
                finalTotal={finalTotal}
                cashTendered={cashTendered}
                setCashTendered={setCashTendered}
                changeDue={changeDue}
                currency={currency}
              />
            )}

            {/* Discount & BYOC Quick Toggle */}
            <div className="form-double-col">
              <div className="field-group">
                <div className="discount-label-row">
                  <label className="field-label">
                    <span>Discount ({currency})</span>
                  </label>
                  <button
                    type="button"
                    className={`btn-byoc-toggle ${byocDiscountActive ? "byoc-active" : ""}`}
                    onClick={toggleByocDiscount}
                    title="Toggle 5 ETB Bring Your Own Bottle discount"
                  >
                    Own Bottle (-5)
                  </button>
                </div>
                <input
                  type="number"
                  min="0"
                  max={subtotal > 0 ? subtotal : undefined}
                  step="5"
                  className="field-input"
                  placeholder="0"
                  value={discountAmount || ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === "") {
                      setDiscountAmount(0);
                    } else {
                      const num = Math.max(0, parseFloat(val) || 0);
                      setDiscountAmount(subtotal > 0 ? Math.min(num, subtotal) : num);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.preventDefault();
                  }}
                />
              </div>

              <div className="field-group">
                <label className="field-label">
                  <span>Receipt Note</span>
                </label>
                <input
                  type="text"
                  className="field-input"
                  placeholder="Optional memo..."
                  value={saleNotes}
                  onChange={(e) => setSaleNotes(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.preventDefault();
                  }}
                />
              </div>
            </div>

            {/* Totals Summary Box */}
            <div className="cart-total-box-v2">
              <div className="total-row-v2">
                <span>Subtotal ({totalLiters.toFixed(1)} Liters)</span>
                <span>{subtotal.toFixed(2)} {currency}</span>
              </div>

              {Number(discountAmount) > 0 && (
                <div className="total-row-v2 text-emerald">
                  <span>Discount Given {byocDiscountActive && "(Own Bottle)"}</span>
                  <span>-{Number(discountAmount).toFixed(2)} {currency}</span>
                </div>
              )}

              <div className="total-grand-row-v2">
                <span className="grand-label">TOTAL PAYABLE</span>
                <span className="grand-number">
                  {finalTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  <span className="grand-cur"> {currency}</span>
                </span>
              </div>

              <div className={`margin-indicator-v2${isLoss ? " is-loss" : ""}`}>
                <span>{isLoss ? "Loss (below cost):" : "Gross Margin:"}</span>
                <strong className={isLoss ? "profit-loss" : "text-emerald"}>
                  {formatSignedAmount(estimatedProfit)} {currency}
                </strong>
              </div>
            </div>

            {/* Checkout Action Button */}
            <button
              type="submit"
              disabled={cart.length === 0}
              className={`btn-checkout-v2 ${cart.length > 0 ? "btn-checkout-active" : ""}`}
            >
              <span>
                Complete Sale & Print Receipt • {finalTotal.toFixed(2)} {currency}
              </span>
            </button>
          </form>
        </div>
      </section>

    </div>
  );
}
