import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const STORAGE_KEY = "sb-demo-auth-token";
const USER = { id: "user-1", email: "owner@example.com", user_metadata: { shop_name: "Demo" } };
const DAY = 24 * 60 * 60;

const base64 = (value) => btoa(JSON.stringify(value)).replace(/=+$/, "");
const savedSession = (expiresAt) =>
  JSON.stringify({
    access_token: `${base64({ alg: "HS256", typ: "JWT" })}.${base64({ sub: USER.id, exp: expiresAt })}.c2ln`,
    refresh_token: "refresh",
    expires_at: expiresAt,
    expires_in: 3600,
    token_type: "bearer",
    user: USER,
  });

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

// Runs the real supabase-js client against a fake network and fake browser storage.
const setup = async ({ expired = true, cachedShop = "shop-1", signedIn = true, fetch }) => {
  const now = Math.floor(Date.now() / 1000);
  const store = new Map();
  if (signedIn) store.set(STORAGE_KEY, savedSession(expired ? now - DAY : now + DAY));
  if (cachedShop) store.set(`sukie_active_shop_v1:${USER.id}`, cachedShop);
  vi.stubGlobal("localStorage", {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  });
  const fetchMock = vi.fn(fetch);
  vi.stubGlobal("fetch", fetchMock);
  vi.resetModules();
  const { supabase } = await import("./supabaseClient");
  // Node has no window.localStorage at client creation, so hand it the fake explicitly.
  supabase.auth.storage = globalThis.localStorage;
  const auth = await import("./authService");
  const service = await import("./supabaseService");
  return { auth, service, supabase, store, fetchMock };
};

const noInternet = async () => {
  throw new TypeError("Failed to fetch");
};

// Lets supabase-js finish its refresh retries without waiting for them in real time.
const settle = async (promise) => {
  const outcome = promise.then(
    (value) => ({ value }),
    (error) => ({ error })
  );
  await vi.advanceTimersByTimeAsync(60_000);
  return outcome;
};

describe("opening the shop without internet", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv("VITE_SUPABASE_URL", "https://demo.supabase.co");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "anon");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("opens the saved shop within seconds when the sign-in has expired", async () => {
    const { auth, store } = await setup({ fetch: noInternet });
    let user;
    void auth.getActiveSession().then((value) => (user = value));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(user).toMatchObject({ id: USER.id, shopName: "Demo", offline: true });
    expect(await auth.openUserShop(user)).toEqual({ shopId: "shop-1", offline: true });
    expect(store.has(STORAGE_KEY)).toBe(true);
  });

  it("does not open offline when this device never opened the shop", async () => {
    const { auth } = await setup({ cachedShop: null, fetch: noInternet });
    const { error } = await settle(auth.getActiveSession());
    expect(error.name).toBe("AuthRetryableFetchError");
  });

  it("asks for sign-in when nobody is signed in, or the server refuses to renew the sign-in", async () => {
    const signedOut = await setup({ signedIn: false, fetch: noInternet });
    expect((await settle(signedOut.auth.getActiveSession())).value).toBeNull();

    const revoked = await setup({
      fetch: async () => json({ code: "refresh_token_not_found", message: "Invalid Refresh Token" }, 400),
    });
    const { value } = await settle(revoked.auth.getActiveSession());
    expect(value?.offline).toBeUndefined();
    expect(revoked.store.has(STORAGE_KEY)).toBe(false);
  });

  it("falls back when Wi-Fi is on but the cloud fails, though not when it rejects the user", async () => {
    const user = { id: USER.id, shopName: "Demo" };
    const down = await setup({ expired: false, fetch: noInternet });
    expect((await settle(down.auth.openUserShop(user))).value).toEqual({ shopId: "shop-1", offline: true });

    const hanging = await setup({ expired: false, fetch: () => new Promise(() => {}) });
    expect((await settle(hanging.auth.openUserShop(user))).value).toEqual({ shopId: "shop-1", offline: true });

    const rejected = await setup({ expired: false, fetch: async () => json({ message: "No access" }, 403) });
    expect((await settle(rejected.auth.openUserShop(user))).error.message).toBe("No access");
  });

  it("uses and remembers the cloud's shop when online", async () => {
    const { auth, store } = await setup({ expired: false, cachedShop: null, fetch: async () => json("shop-2") });
    const { value } = await settle(auth.openUserShop({ id: USER.id, shopName: "Demo" }));
    expect(value).toEqual({ shopId: "shop-2", offline: false });
    expect(store.get(`sukie_active_shop_v1:${USER.id}`)).toBe("shop-2");
  });

  it("does not report a failed renewal as a sign-out", async () => {
    const { auth, supabase } = await setup({ fetch: noInternet });
    const raw = vi.fn();
    supabase.auth.onAuthStateChange(raw);
    const onChange = vi.fn();
    auth.subscribeToAuthChanges(onChange);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(raw).toHaveBeenCalledWith("INITIAL_SESSION", null);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps queued changes instead of sending them anonymously", async () => {
    const refused = async () => json({ code: "refresh_token_not_found", message: "Invalid Refresh Token" }, 400);
    for (const fetch of [noInternet, refused]) {
      const { service, fetchMock } = await setup({ fetch });
      const { isTransientSyncError } = await import("./syncQueue");
      const { error } = await settle(
        service.runCloudOperation({ type: "product_delete", payload: { productId: "p1" } })
      );
      expect(isTransientSyncError(error)).toBe(true);
      expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/rest/v1/"))).toBe(false);
    }
  });
});
