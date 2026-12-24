import React, { useState } from "react";
import { useApp } from "../context";
import POSView from "./POSView";
import SalesView from "./SalesView";
import EditSaleModal from "./sales/EditSaleModal";

// view: "register" (Sales), "records" (Sales history) or null (another page is open).
export default function SalesHubView({
  view = "register",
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

  return (
    <div className="sh-wrapper animate-fade" hidden={!view}>
      {/* Both views stay mounted so an order in progress survives a look at the history. */}
      <div className="sh-view" hidden={view !== "register"}>
        <POSView
          products={products}
          sales={sales}
          currency={currency}
          onCompleteSale={context.handleCompleteSale}
          isActive={view === "register"}
        />
      </div>
      <div className="sh-view" hidden={view !== "records"}>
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
