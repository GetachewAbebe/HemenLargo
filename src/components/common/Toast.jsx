import React from "react";
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";

const ICONS = { success: CheckCircle2, warning: AlertTriangle, info: Info };

export default function Toast({ toast }) {
  if (!toast) return null;
  const type = ICONS[toast.type] ? toast.type : "success";
  const Icon = ICONS[type];

  return (
    <div className={`toast toast--${type}`} role={type === "warning" ? "alert" : "status"} key={toast.id ?? toast.message}>
      <span className="toast-icon">
        <Icon size={18} />
      </span>
      <span className="toast-text">{toast.message}</span>
    </div>
  );
}
