import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
  supabaseAnonKey &&
  supabaseUrl.startsWith("http") &&
  !supabaseUrl.includes("your-project")
);

// A request that hangs on a poor connection would hold up the sync outbox. Give up after
// REQUEST_TIMEOUT_MS so the change stays queued and is retried later.
const REQUEST_TIMEOUT_MS = 20_000;

export const fetchWithTimeout = (input, init = {}) => {
  if (typeof AbortSignal === "undefined" || typeof AbortSignal.timeout !== "function") {
    return fetch(input, init);
  }
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const signal =
    init.signal && typeof AbortSignal.any === "function"
      ? AbortSignal.any([init.signal, timeout])
      : init.signal || timeout;
  return fetch(input, { ...init, signal });
};

// Same name supabase-js picks by default, spelled out so the saved sign-in can be read
// when it can't be refreshed (see getActiveSession).
export const AUTH_STORAGE_KEY = isSupabaseConfigured
  ? `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`
  : null;

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: { storageKey: AUTH_STORAGE_KEY },
      global: { fetch: fetchWithTimeout },
    })
  : null;

// The server could not be reached or is down, as opposed to it rejecting the request.
export const isConnectionError = (error) => {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  if (error instanceof TypeError) return true;
  if (["AuthRetryableFetchError", "TimeoutError", "AbortError"].includes(error?.name)) return true;
  if (error?.status == null) return false;
  const status = Number(error.status);
  return status === 0 || status === 408 || status === 429 || status >= 500;
};

// Without a valid session supabase-js sends requests as an anonymous visitor. Row-level
// security then returns empty lists and lets deletes "succeed" without deleting anything,
// so cloud reads and writes must stop here instead. Both errors are retried later.
export const requireSession = async (client = supabase) => {
  if (!client) throw new Error("Supabase is not configured.");
  const { data, error } = await client.auth.getSession();
  if (error) {
    throw Object.assign(new Error(error.message, { cause: error }), {
      name: error.name,
      // 401, not the server's 400: a refused sign-in must not mark queued changes as rejected.
      status: isConnectionError(error) ? 503 : 401,
    });
  }
  if (!data.session) throw Object.assign(new Error("Sign in again to sync with the cloud."), { status: 401 });
  return data.session;
};
