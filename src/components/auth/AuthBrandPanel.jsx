import React from "react";
import { BarChart3, Droplets, PackageOpen, WifiOff } from "lucide-react";

const FEATURES = [
  { icon: Droplets, title: "Sell by the liter", text: "Pick Largo or Berekina, type the liters, done." },
  { icon: PackageOpen, title: "Know your tanks", text: "Live stock levels with low-tank alerts." },
  { icon: BarChart3, title: "See your real profit", text: "Sales, stock and expenses in one dashboard." },
  { icon: WifiOff, title: "Works offline", text: "Keeps selling without internet and syncs later." },
];

export default function AuthBrandPanel() {
  return (
    <aside className="auth-brand-panel" aria-hidden="true">
      <div className="auth-brand-logo">
        <span>
          <Droplets size={22} />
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
