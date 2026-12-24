import { Cloud, CloudOff, RefreshCw, TriangleAlert } from "lucide-react";
import { useApp } from "../context";

/** One summary of the cloud sync state, shared by the sidebar, top bar and Settings. */
export function useSyncStatus() {
  const { cloudStatus, syncIssues } = useApp();
  const issues = syncIssues?.length || 0;
  switch (cloudStatus) {
    case "connected":
      return { tone: "ok", icon: Cloud, label: "All changes synced" };
    case "pending":
      return { tone: "busy", icon: RefreshCw, label: "Syncing changes…", spin: true };
    case "connecting":
      return { tone: "busy", icon: RefreshCw, label: "Connecting…", spin: true };
    case "error":
      return {
        tone: "error",
        icon: TriangleAlert,
        label: issues ? `${issues} sync problem${issues === 1 ? "" : "s"}` : "Sync error",
        actionable: issues > 0,
      };
    default:
      return { tone: "offline", icon: CloudOff, label: "Offline · saved on device" };
  }
}
