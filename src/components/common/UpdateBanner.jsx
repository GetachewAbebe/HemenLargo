import React, { useEffect, useState } from "react";
import { RefreshCw, X } from "lucide-react";

export const UPDATE_READY_EVENT = "sukie_update_ready";

// Shown when a newly deployed version has been installed in the background. The page is
// never reloaded automatically, so a sale in progress is not lost.
export default function UpdateBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const show = () => setVisible(true);
    window.addEventListener(UPDATE_READY_EVENT, show);
    return () => window.removeEventListener(UPDATE_READY_EVENT, show);
  }, []);

  if (!visible) return null;

  return (
    <div className="update-banner" role="status">
      <span className="update-banner-icon">
        <RefreshCw size={16} />
      </span>
      <span className="update-banner-text">
        <strong>Update ready</strong>
        <span>Reload when you finish the current sale.</span>
      </span>
      <button type="button" className="ui-btn ui-btn--primary ui-btn--sm" onClick={() => window.location.reload()}>
        Reload
      </button>
      <button
        type="button"
        className="ui-btn ui-btn--ghost ui-btn--sm ui-btn--icon"
        aria-label="Dismiss"
        onClick={() => setVisible(false)}
      >
        <X size={16} />
      </button>
    </div>
  );
}
