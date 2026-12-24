import React, { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import AuthBrandPanel from "./AuthBrandPanel";
import { soundFX } from "../../utils/audio";
import { loginUser, registerUser, requestPasswordReset } from "../../services/authService";
import { exportLegacyLocalDataAsJSON } from "../../utils/storage";
import { SHOP_NAME } from "../../constants/brand";

export default function AuthScreen({ onAuthSuccess, initialShopName = SHOP_NAME, authError = "" }) {
  const [mode, setMode] = useState("login");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [backupMessage, setBackupMessage] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [shopName, setShopName] = useState(initialShopName);
  const [phone, setPhone] = useState("");

  const handleTabSwitch = (newMode) => {
    soundFX.playPop();
    setErrorMessage("");
    setSuccessMessage("");
    setMode(newMode);
  };

  const handleLegacyBackup = () => {
    try {
      const exported = exportLegacyLocalDataAsJSON();
      setBackupMessage(
        exported
          ? "Legacy local data backup downloaded. Keep it in a safe place."
          : "No pre-migration local shop data was found on this device."
      );
    } catch (error) {
      console.error("Could not export legacy local data:", error);
      setBackupMessage(`Backup failed: ${error.message}`);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");
    setIsSubmitting(true);

    try {
      if (mode === "forgot") {
        const reset = await requestPasswordReset(email);
        if (!reset.success) {
          soundFX.playWarning();
          setErrorMessage(reset.error);
          return;
        }
        setSuccessMessage("If an account exists for this email, a password reset link is on its way. Open it on this device.");
        return;
      }

      const result =
        mode === "login"
          ? await loginUser(email, password)
          : await registerUser({ email, password, fullName, shopName, phone });

      if (!result.success) {
        soundFX.playWarning();
        setErrorMessage(result.error);
        return;
      }

      if (result.confirmationRequired) {
        setSuccessMessage("Check your email to confirm your account, then sign in.");
        return;
      }

      soundFX.playSuccess();
      onAuthSuccess(result.user);
    } catch (error) {
      soundFX.playWarning();
      setErrorMessage(error.message || "Authentication failed. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="auth-viewport-wrapper">
      <AuthBrandPanel />

      <div className="auth-card-container animate-fade">
        <div className="auth-brand-block">
          <h1 className="auth-brand-title">
            {mode === "login" ? "Welcome back" : mode === "forgot" ? "Reset your password" : "Create your shop"}
          </h1>
          <p className="auth-brand-subtitle">
            {mode === "login"
              ? "Sign in to open the register."
              : mode === "forgot"
                ? "We'll email you a link to choose a new one."
                : "One account for the owner. Add cashiers later."}
          </p>
        </div>

        {mode !== "forgot" && (
        <div className="auth-mode-dock">
          <button
            type="button"
            className={`auth-dock-btn ${mode === "login" ? "dock-active" : ""}`}
            onClick={() => handleTabSwitch("login")}
          >
            Sign in
          </button>
          <button
            type="button"
            className={`auth-dock-btn ${mode === "register" ? "dock-active" : ""}`}
            onClick={() => handleTabSwitch("register")}
          >
            Create account
          </button>
        </div>
        )}

        {(errorMessage || authError) && (
          <div className="auth-alert-box alert-error animate-fade" role="alert">
            <span>{errorMessage || authError}</span>
          </div>
        )}
        {successMessage && (
          <div className="auth-alert-box alert-success animate-fade" role="status">
            <span>{successMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="auth-form-body animate-fade">
          {mode === "register" && (
            <>
              <div className="auth-field-group">
                <label className="auth-field-label" htmlFor="auth-full-name">Your name</label>
                <input
                  id="auth-full-name"
                  type="text"
                  className="auth-text-input"
                  autoComplete="name"
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  required
                />
              </div>
              <div className="auth-field-group">
                <label className="auth-field-label" htmlFor="auth-shop-name">Shop name</label>
                <input
                  id="auth-shop-name"
                  type="text"
                  className="auth-text-input"
                  autoComplete="organization"
                  value={shopName}
                  onChange={(event) => setShopName(event.target.value)}
                  required
                />
              </div>
              <div className="auth-field-group">
                <label className="auth-field-label" htmlFor="auth-phone">Phone</label>
                <input
                  id="auth-phone"
                  type="tel"
                  className="auth-text-input"
                  autoComplete="tel"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                />
              </div>
            </>
          )}

          <div className="auth-field-group">
            <label className="auth-field-label" htmlFor="auth-email">Email</label>
            <input
              id="auth-email"
              type="email"
              className="auth-text-input"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </div>

          {mode !== "forgot" && (
          <div className="auth-field-group">
            <label className="auth-field-label" htmlFor="auth-password">Password</label>
            <div className="auth-input-wrapper">
              <input
                id="auth-password"
                type={showPassword ? "text" : "password"}
                className="auth-text-input"
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={mode === "register" ? 8 : undefined}
                required
              />
              <button
                type="button"
                className="auth-btn-pwd-toggle"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
            {mode === "register" && <small>Use at least 8 characters.</small>}
            {mode === "login" && (
              <button type="button" className="auth-link-btn" onClick={() => handleTabSwitch("forgot")}>
                Forgot password?
              </button>
            )}
          </div>
          )}

          {mode === "forgot" && (
            <small className="auth-help-text">
              Enter your account email and we'll send a link to choose a new password.
            </small>
          )}

          <button type="submit" className="auth-submit-btn" disabled={isSubmitting}>
            <span>
              {isSubmitting
                ? "Please wait…"
                : mode === "login"
                  ? "Sign in"
                  : mode === "forgot"
                    ? "Send reset link"
                    : "Create account"}
            </span>
          </button>

          {mode === "forgot" && (
            <button type="button" className="auth-link-btn" onClick={() => handleTabSwitch("login")}>
              ← Back to sign in
            </button>
          )}
        </form>

        {backupMessage && <div className="auth-alert-box alert-success" role="status">{backupMessage}</div>}
        <button type="button" className="auth-demo-pill" onClick={handleLegacyBackup}>
          Download data saved on this device before the cloud update
        </button>

        <div className="auth-footer-note">
          <span>Your sign-in and shop data are stored securely in the cloud.</span>
        </div>
      </div>
    </div>
  );
}

