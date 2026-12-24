import React, { useState } from "react";
import { History, ShoppingCart } from "lucide-react";
import { soundFX } from "../utils/audio";
import { useApp } from "../context";
import POSView from "./POSView";
import SalesView from "./SalesView";
import EditSaleModal from "./sales/EditSaleModal";

export default function SalesHubView({
  initialSubView = "register",
  newSaleRequest = 0,
  sales: propSales,
  config: propConfig,
  currency: propCurrency,
  onSelectReceipt: propOnSelectReceipt,
  onVoidSale: propOnVoidSale,
}) {
  const context = useApp();
  const sales = propSales ?? context.sales ?? [];
  const products = context.products ?? [];
  const config = propConfig ?? context.config ?? {};
  const currency = propCurrency ?? config.currency ?? "ETB";
  const onSelectReceipt = propOnSelectReceipt ?? context.setActiveReceipt;
  const onVoidSale = propOnVoidSale ?? context.handleVoidSale;
  const canVoid = context.isOwner;

  const [editingSale, setEditingSale] = useState(null);
  const [subView, setSubView] = useState(initialSubView === "records" ? "records" : "register");

  // A "New sale" click elsewhere in the app brings the register forward.
  const [seenSaleRequest, setSeenSaleRequest] = useState(newSaleRequest);
  if (newSaleRequest !== seenSaleRequest) {
    setSeenSaleRequest(newSaleRequest);
    setSubView("register");
  }

  const switchTo = (view) => {
    if (view === subView) return;
    soundFX.playPop();
    setSubView(view);
  };

  return (
    <div className="sh-wrapper animate-fade">
      <div className="sh-switcher no-print" role="tablist" aria-label="Sales views">
        <button
          type="button"
          role="tab"
          aria-selected={subView === "register"}
          className={subView === "register" ? "is-selected" : ""}
          onClick={() => switchTo("register")}
        >
          <ShoppingCart size={16} aria-hidden="true" />
          New sale
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subView === "records"}
          className={subView === "records" ? "is-selected" : ""}
          onClick={() => switchTo("records")}
        >
          <History size={16} aria-hidden="true" />
          History
          {sales.length > 0 && <span className="sh-switcher-count">{sales.length}</span>}
        </button>
      </div>

      {/* Both views stay mounted so an order in progress survives a look at the history. */}
      <div hidden={subView !== "register"}>
        <POSView
          products={products}
          sales={sales}
          currency={currency}
          onCompleteSale={context.handleCompleteSale}
          isActive={subView === "register"}
        />
      </div>
      <div hidden={subView !== "records"}>
        <SalesView
          sales={sales}
          calendarSystem={config.calendarSystem}
          currency={currency}
          onSelectReceipt={onSelectReceipt}
          onVoidSale={canVoid ? onVoidSale : null}
          onEditSale={canVoid ? setEditingSale : null}
        />
      </div>

      {editingSale && (
        <EditSaleModal
          key={editingSale.id}
          sale={editingSale}
          products={products}
          currency={currency}
          onSave={context.handleUpdateSale}
          onClose={() => setEditingSale(null)}
        />
      )}
    </div>
  );
}
