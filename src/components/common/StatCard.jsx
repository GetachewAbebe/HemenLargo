import React from "react";

/**
 * Headline number card used at the top of every page.
 *   tone: CSS color for the icon and tint · hero: the page's main figure (filled card)
 */
export default function StatCard({ icon: Icon, tone = "var(--primary)", label, value, unit, sub, footer, hero = false }) {
  return (
    <div className={`ui-card stat-card${hero ? " stat-card--hero" : ""}`} style={{ "--kpi-color": tone }}>
      <div className="stat-card-top">
        {Icon && (
          <span className="stat-card-icon" aria-hidden="true">
            <Icon size={18} />
          </span>
        )}
        <span className="stat-card-label">{label}</span>
      </div>
      <div className="stat-card-value">
        {value} {unit && <small>{unit}</small>}
      </div>
      {sub && <div className="stat-card-sub">{sub}</div>}
      {footer}
    </div>
  );
}
