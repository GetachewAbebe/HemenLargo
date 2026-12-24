import React from "react";
import { SHOP_LINE, SHOP_NAME } from "../../constants/brand";

export default function AuthBrandPanel() {
  return (
    <aside className="auth-brand-panel" aria-label={SHOP_NAME}>
      <span className="auth-brand-logo" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none">
          <path d="M12 2.5c3.6 4.3 6.5 7.9 6.5 11.4A6.5 6.5 0 0 1 5.5 13.9C5.5 10.4 8.4 6.8 12 2.5Z" fill="#fff" />
          <path d="M9.2 14.6a2.9 2.9 0 0 0 2.9 2.7" stroke="#0d9488" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </span>
      <div className="auth-brand-names" lang="am">
        <strong>{SHOP_NAME}</strong>
        <span>{SHOP_LINE}</span>
      </div>
    </aside>
  );
}
