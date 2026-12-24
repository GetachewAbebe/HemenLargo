import React from "react";
import { BarChart3, Droplets, PackageOpen, WifiOff } from "lucide-react";

const FEATURES = [
  { icon: Droplets, title: "Sell by the liter", text: "Pick ላርጎ or በረኪና, type the liters, done." },
  { icon: PackageOpen, title: "Know your tanks", text: "Live stock levels with low-tank alerts." },
  { icon: BarChart3, title: "See your real profit", text: "Sales, stock and expenses in one dashboard." },
  { icon: WifiOff, title: "Works offline", text: "Keeps selling without internet and syncs later." },
];

export default function AuthBrandPanel() {
  return (
    <aside className="auth-brand-panel" aria-hidden="true">
      <div className="auth-brand-logo">
        <span>
          <svg viewBox="0 0 24 24" width="34" height="34" fill="none">
            <path d="M12 2.5c3.6 4.3 6.5 7.9 6.5 11.4A6.5 6.5 0 0 1 5.5 13.9C5.5 10.4 8.4 6.8 12 2.5Z" fill="#fff" />
            <path d="M9.2 14.6a2.9 2.9 0 0 0 2.9 2.7" stroke="#0d9488" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </span>
        Sukie POS
      </div>
      <h2>The register for liquid soap and bleach shops.</h2>
      <ul>
        {FEATURES.map(({ icon: Icon, title, text }) => (
          <li key={title}>
            <span>
              <Icon size={18} />
            </span>
            <div>
              <strong>{title}</strong>
              <p>{text}</p>
            </div>
          </li>
        ))}
      </ul>
    </aside>
  );
}
