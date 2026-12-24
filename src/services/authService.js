import { SHOP_NAME } from "../constants/brand";
import { AUTH_STORAGE_KEY, isConnectionError, requireSession, supabase } from "./supabaseClient";

// A password-reset link signs the user in and fires PASSWORD_RECOVERY once, during
// client start-up. Listen at module load (before React mounts) so it isn't missed.
let passwordRecoveryPending =
  typeof window !== "undefined" && /type=recovery/.test(window.location.hash || "");
const recoveryListeners = new Set();
if (supabase) {
  supabase.auth.onAuthStateChange((event) => {
    if (event === "PASSWORD_RECOVERY") {
      passwordRecoveryPending = true;
      recoveryListeners.forEach((listener) => listener(true));
    }
  });
}

export const isPasswordRecoveryPending = () => passwordRecoveryPending;

export const subscribeToPasswordRecovery = (listener) => {
  recoveryListeners.add(listener);
  return () => recoveryListeners.delete(listener);
};

const authRedirectUrl = () => new URL(import.meta.env.BASE_URL, window.location.href).toString();

export const requestPasswordReset = async (email) => {
  if (!supabase) {
    return { success: false, error: "Cloud authentication is not configured. Set the Supabase environment variables." };
  }
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: authRedirectUrl(),
  });
  if (error) return { success: false, error: error.message };
  return { success: true };
};

export const completePasswordReset = async (newPassword) => {
  if (!supabase) throw new Error("Supabase is not configured.");
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
  passwordRecoveryPending = false;
  recoveryListeners.forEach((listener) => listener(false));
  if (typeof window !== "undefined" && window.location.hash) {
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }
};

const clearLegacyCredentials = () => {
  try {
    localStorage.removeItem("sukie_users_list_v1");
    localStorage.removeItem("sukie_active_session_v1");
  } catch (error) {
    console.error("Could not remove deprecated local authentication data:", error);
  }
};

export const getCachedShopId = (userId) => localStorage.getItem(`sukie_active_shop_v1:${userId}`);

export const cacheShopId = (userId, shopId) => {
  localStorage.setItem(`sukie_active_shop_v1:${userId}`, shopId);
};

const mapAuthUser = (user) => {
  if (!user) return null;
  const metadata = user.user_metadata || {};

  return {
    id: user.id,
    email: user.email || "",
    fullName: metadata.full_name || "",
    shopName: metadata.shop_name || "",
    phone: metadata.phone || "",
    role: "Owner",
  };
};

// How long to wait for the cloud before opening the shop saved on this device.
const SESSION_WAIT_MS = 4_000;
const SHOP_WAIT_MS = 8_000;

const withTimeout = (promise, ms) => {
  let timer;
  const timeout = new Promise((_resolve, reject) => {
    timer = setTimeout(
      () => reject(Object.assign(new Error("The cloud is taking too long to answer."), { name: "TimeoutError" })),
      ms
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

// The user of the sign-in saved on this device, even if its token has expired. supabase-js
// removes it on sign-out or when the server refuses to renew it.
const getSavedUser = () => {
  try {
    return mapAuthUser(JSON.parse(localStorage.getItem(AUTH_STORAGE_KEY))?.user);
  } catch {
    return null;
  }
};

/**
 * The signed-in user, or null. An expired sign-in can't be renewed without internet; if this
 * device already has that user's shop, they are returned with `offline: true` so the shop can
 * open from local data. Nothing reaches the cloud until the sign-in is renewed.
 */
export const getActiveSession = async () => {
  clearLegacyCredentials();
  if (!supabase) return null;
  const savedUser = getSavedUser();
  const canOpenOffline = Boolean(savedUser && getCachedShopId(savedUser.id));
  try {
    const check = supabase.auth.getSession();
    const { data, error } = await (canOpenOffline ? withTimeout(check, SESSION_WAIT_MS) : check);
    if (error) throw error;
    return mapAuthUser(data.session?.user);
  } catch (error) {
    if (canOpenOffline && isConnectionError(error)) return { ...savedUser, offline: true };
    throw error;
  }
};

export const subscribeToAuthChanges = (onChange) => {
  if (!supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    // Also sent when the saved sign-in couldn't be renewed for lack of internet, which is
    // not a sign-out. getActiveSession decides what to open at start-up.
    if (event === "INITIAL_SESSION" && !session) return;
    const user = mapAuthUser(session?.user);
    queueMicrotask(() => onChange(user));
  });
  return () => data.subscription.unsubscribe();
};

export const loginUser = async (email, password) => {
  if (!supabase) {
    return { success: false, error: "Cloud authentication is not configured. Set the Supabase environment variables." };
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });

  if (error) return { success: false, error: error.message };
  return { success: true, user: mapAuthUser(data.user) };
};

export const registerUser = async ({ email, password, fullName, shopName, phone }) => {
  if (!supabase) {
    return { success: false, error: "Cloud authentication is not configured. Set the Supabase environment variables." };
  }

  const { data, error } = await supabase.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: {
      emailRedirectTo: authRedirectUrl(),
      data: {
        full_name: fullName.trim(),
        shop_name: shopName.trim(),
        phone: phone.trim(),
      },
    },
  });

  if (error) return { success: false, error: error.message };
  return {
    success: true,
    confirmationRequired: !data.session,
    user: mapAuthUser(data.user),
  };
};

export const ensureUserShop = async (shopName) => {
  await requireSession();
  const { data, error, status } = await supabase.rpc("ensure_user_shop", {
    p_shop_name: shopName || SHOP_NAME,
  });
  if (error) throw Object.assign(new Error(error.message, { cause: error }), { status });
  return data;
};

/**
 * Finds the user's shop. When the cloud can't be reached, falls back to the shop this user
 * last opened on this device. Returns { shopId, offline }.
 */
export const openUserShop = async (user) => {
  const cachedShopId = getCachedShopId(user.id);
  if (cachedShopId && user.offline) return { shopId: cachedShopId, offline: true };
  try {
    const check = ensureUserShop(user.shopName);
    const shopId = await (cachedShopId ? withTimeout(check, SHOP_WAIT_MS) : check);
    cacheShopId(user.id, shopId);
    return { shopId, offline: false };
  } catch (error) {
    if (cachedShopId && isConnectionError(error)) return { shopId: cachedShopId, offline: true };
    throw error;
  }
};

export const logoutUser = async () => {
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
};

export const updateActiveUserProfile = async (updates) => {
  if (!supabase) throw new Error("Supabase is not configured.");
  const userMetadata = {};
  if (updates.fullName !== undefined) userMetadata.full_name = updates.fullName;
  if (updates.shopName !== undefined) userMetadata.shop_name = updates.shopName;
  if (updates.phone !== undefined) userMetadata.phone = updates.phone;

  const { data, error } = await supabase.auth.updateUser({ data: userMetadata });
  if (error) throw error;
  return mapAuthUser(data.user);
};
