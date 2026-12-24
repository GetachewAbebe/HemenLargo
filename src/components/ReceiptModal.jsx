import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, MessageSquare, Printer, Send, Share2, X } from "lucide-react";
import { formatEthiopianDate } from "../utils/ethiopianDate";
import { formatShopTime } from "../services/formatters";
import PaymentQRCode from "./common/PaymentQRCode";

const money = (value) =>
  (Number(value) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Receipt dates follow the shop's calendar and the "receipt date style" setting.
function receiptDate(value, config) {
  if (!value) return "";
  if (config.calendarSystem === "gregorian") {
    return new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  }
  return formatEthiopianDate(value, config.calendarStyle || "amharic");
}

export default function ReceiptModal({ receipt, config = {}, onClose }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!receipt) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [receipt, onClose]);

  if (!receipt) return null;

  const currency = config.currency || "ETB";
  const shopName = config.shopName || "Sukie Liquid Soap";
  const isCredit = receipt.paymentMethod === "Credit";
  const items = receipt.items || [];
  const totalLiters = items.reduce((sum, item) => sum + (Number(item.liters) || 0), 0) || receipt.totalLiters || 0;
  const subtotal = receipt.subtotal ?? receipt.total;
  const dateText = receiptDate(receipt.date, config);
  const timeText = formatShopTime(receipt.date);
  const dueText = receipt.creditDueDate ? receiptDate(`${String(receipt.creditDueDate).slice(0, 10)}T00:00:00`, config) : "Within 7 days";
  const hasPhone = receipt.customerPhone && receipt.customerPhone !== "N/A";

  const receiptText = [
    `${shopName} · Receipt ${receipt.id}`,
    `${dateText} ${timeText}`,
    `Customer: ${receipt.customerName || "Walk-in customer"}`,
    ...items.map((i) => `- ${i.liters} L ${i.name}: ${money(i.totalPrice)} ${currency}`),
    receipt.discount > 0 ? `Discount: -${money(receipt.discount)} ${currency}` : null,
    `Total: ${money(receipt.total)} ${currency} (${receipt.paymentMethod})`,
    receipt.cashTendered != null ? `Cash: ${money(receipt.cashTendered)} · Change: ${money(receipt.changeDue)}` : null,
    isCredit ? `On credit, due ${dueText}` : null,
    config.receiptFooter || "Thank you!",
  ]
    .filter(Boolean)
    .join("\n");

  const copyText = () => {
    navigator.clipboard?.writeText(receiptText).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const canNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const nativeShare = async () => {
    try {
      await navigator.share({ title: `Receipt ${receipt.id}`, text: receiptText });
    } catch (error) {
      if (error?.name !== "AbortError") copyText();
    }
  };

  const phoneDigits = (receipt.customerPhone || "").replace(/[^\d+]/g, "");
  const smsTo = phoneDigits.replace(/\D/g, "").length >= 9 ? phoneDigits : "";
  const telegramUrl = `https://t.me/share/url?url=${encodeURIComponent(" ")}&text=${encodeURIComponent(receiptText)}`;
  const smsUrl = `sms:${smsTo}?body=${encodeURIComponent(receiptText)}`;

  const content = (
    <div className="receipt-modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="receipt-modal-dialog" role="dialog" aria-modal="true" aria-label={`Receipt ${receipt.id}`}>
        <div className="rc-paper-wrap">
          <div className="receipt-paper receipt-container">
            <header className="rc-head">
              <h2>{shopName}</h2>
              {config.tagline && <p>{config.tagline}</p>}
              {(config.address || config.phone) && (
                <p className="rc-contact">{[config.address, config.phone].filter(Boolean).join(" · ")}</p>
              )}
            </header>

            <dl className="rc-meta">
              <div>
                <dt>Receipt</dt>
                <dd>{receipt.id}</dd>
              </div>
              <div>
                <dt>Date</dt>
                <dd>
                  {dateText} · {timeText}
                </dd>
              </div>
              <div>
                <dt>Cashier</dt>
                <dd>{config.ownerName || "Staff"}</dd>
              </div>
              <div>
                <dt>Customer</dt>
                <dd>{receipt.customerName || "Walk-in customer"}</dd>
              </div>
              {hasPhone && (
                <div>
                  <dt>Phone</dt>
                  <dd>{receipt.customerPhone}</dd>
                </div>
              )}
            </dl>

            <table className="rc-items">
              <thead>
                <tr>
                  <th>Item</th>
                  <th className="num">Qty</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, index) => (
                  <tr key={`${item.productId}-${index}`}>
                    <td>
                      {item.name}
                      <span>
                        {money(item.pricePerLiter)} / L{item.scent ? ` · ${item.scent}` : ""}
                      </span>
                    </td>
                    <td className="num">{Number(item.liters).toFixed(1)} L</td>
                    <td className="num">{money(item.totalPrice)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <dl className="rc-totals">
              <div>
                <dt>Subtotal · {Number(totalLiters).toFixed(1)} L</dt>
                <dd>{money(subtotal)}</dd>
              </div>
              {receipt.discount > 0 && (
                <div>
                  <dt>Discount</dt>
                  <dd>−{money(receipt.discount)}</dd>
                </div>
              )}
              <div className="rc-grand">
                <dt>Total {currency}</dt>
                <dd>{money(receipt.total)}</dd>
              </div>
              <div>
                <dt>Paid with</dt>
                <dd>{receipt.paymentMethod}</dd>
              </div>
              {receipt.cashTendered != null && (
                <>
                  <div>
                    <dt>Cash received</dt>
                    <dd>{money(receipt.cashTendered)}</dd>
                  </div>
                  <div>
                    <dt>Change</dt>
                    <dd>{money(receipt.changeDue)}</dd>
                  </div>
                </>
              )}
            </dl>

            <div className={`rc-stamp${isCredit ? " is-credit" : ""}`}>{isCredit ? `On credit · due ${dueText}` : "Paid"}</div>

            <footer className="rc-foot">
              <p>{config.receiptFooter || "Thank you for shopping with us!"}</p>
              <PaymentQRCode
                receiptId={receipt.id}
                totalAmount={receipt.total}
                paymentMethod={receipt.paymentMethod || "Telebirr"}
                accountPhone={config.phone || "+251911000000"}
                shopName={shopName}
                currency={currency}
              />
            </footer>
          </div>
        </div>

        <aside className="receipt-modal-actions-bar">
          <div className="rc-side-head">
            <div>
              <span>Receipt</span>
              <strong>
                {money(receipt.total)} <small>{currency}</small>
              </strong>
            </div>
            <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </div>
          <span className={`ui-badge ${isCredit ? "ui-badge--amber" : "ui-badge--emerald"} rc-side-badge`}>
            {isCredit ? "On credit" : `Paid · ${receipt.paymentMethod}`}
          </span>

          <button type="button" className="ui-btn ui-btn--primary ui-btn--block" onClick={() => window.print()}>
            <Printer size={17} /> Print receipt
          </button>
          <span className="rc-side-label">Send to customer</span>
          {canNativeShare && (
            <button type="button" className="ui-btn ui-btn--secondary ui-btn--block" onClick={nativeShare}>
              <Share2 size={16} /> Share…
            </button>
          )}
          <a className="ui-btn ui-btn--secondary ui-btn--block" href={telegramUrl} target="_blank" rel="noopener noreferrer">
            <Send size={16} /> Telegram
          </a>
          <a className="ui-btn ui-btn--secondary ui-btn--block" href={smsUrl}>
            <MessageSquare size={16} /> SMS{smsTo ? ` to ${receipt.customerPhone}` : ""}
          </a>
          <button type="button" className="ui-btn ui-btn--secondary ui-btn--block" onClick={copyText}>
            {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? "Copied" : "Copy as text"}
          </button>
        </aside>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(content, document.body) : content;
}
