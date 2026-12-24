// Applies Supabase realtime change events to an in-memory list instead of refetching the
// whole table. Sales grow without limit, so a full refetch on every sale made on another
// device would get slower every month.
//
// Returns the merged list, or null when the events can't be applied safely and the caller
// should fall back to a full refetch.

// Beyond this many events (for example "Clear sales"), one refetch is cheaper and safer.
export const MAX_MERGE_EVENTS = 100;

export const mergeRealtimeRows = (current, payloads, { shopId, normalize, isRemoved = () => false }) => {
  if (!Array.isArray(current) || !Array.isArray(payloads)) return null;
  if (payloads.length === 0) return current;
  if (payloads.length > MAX_MERGE_EVENTS) return null;

  const rows = [...current];
  const indexOf = (id) => rows.findIndex((row) => row?.id === id);
  // Rows from another shop are ignored. DELETE events are not filtered by row-level
  // security, but their old record always carries the primary key (shop_id, id).
  const isOtherShop = (record) => Boolean(shopId && record?.shop_id && record.shop_id !== shopId);

  for (const payload of payloads) {
    const type = payload?.eventType;
    if (type === "DELETE") {
      const old = payload.old;
      if (!old?.id) return null;
      if (isOtherShop(old)) continue;
      const index = indexOf(old.id);
      if (index !== -1) rows.splice(index, 1);
      continue;
    }

    if (type !== "INSERT" && type !== "UPDATE") return null;
    const record = payload.new;
    if (!record?.id) return null;
    if (isOtherShop(record)) continue;

    const index = indexOf(record.id);
    if (isRemoved(record)) {
      if (index !== -1) rows.splice(index, 1);
      continue;
    }

    const normalized = normalize(record);
    if (!normalized) return null;
    if (index === -1) rows.unshift(normalized);
    else rows[index] = normalized;
  }

  return rows;
};

const timeOf = (row) => {
  const time = new Date(row?.date).getTime();
  return Number.isNaN(time) ? 0 : time;
};

// Newest first, matching the order the cloud fetch returns. Stable for equal dates.
export const sortNewestFirst = (rows) => [...rows].sort((a, b) => timeOf(b) - timeOf(a));
