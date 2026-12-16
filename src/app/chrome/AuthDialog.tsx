import { Modal } from "../../ui/Modal";
import { PASSWORD_MIN_LENGTH } from "../../platform/characterApi";
import type { BuilderApp } from "../useBuilderApp";

/** Log in / sign up / password reset dialog. */
export function AuthDialog({ app }: { app: BuilderApp }) {
  const {
    setAuthDialogOpen,
    setAuthPostLoginAction,
    authLoading,
    authEmail,
    resetToken,
    setAuthMode,
    showResetRequest,
    setAuthPassword,
    authFeedback,
    handleAuth,
    resetEmail,
    handlePasswordReset,
    authMode,
    handlePasswordRequest,
    setAuthEmail,
    setResetEmail,
    setResetPassword,
    apiBase,
    setShowResetRequest,
    authDialogOpen,
    authPassword,
    setAuthError,
    resetPassword,
    loginReturnTo,
  } = app;
  return authDialogOpen ? (
        <Modal title="Log In / Sign Up" onClose={() => {
              setAuthDialogOpen(false);
              setAuthPostLoginAction("none");
              // Came to log in for another Whisperspace site: closing goes back there.
              if (loginReturnTo) window.location.assign(loginReturnTo);
            }}>
          {resetToken ? (
            <div className="stack">
              <p className="muted">Reset your password.</p>
              <input
                type="password"
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                placeholder={`New password (${PASSWORD_MIN_LENGTH}+ characters)`}
                autoComplete="new-password"
              />
              <button className="primary" onClick={handlePasswordReset} disabled={authLoading}>
                Set New Password
              </button>
            </div>
          ) : (
            <div className="stack">
              <div className="inline">
                <button
                  className={authMode === "login" ? "primary" : "ghost"}
                  onClick={() => {
                    setAuthMode("login");
                    setAuthError("");
                  }}
                >
                  Log in
                </button>
                <button
                  className={authMode === "signup" ? "primary" : "ghost"}
                  onClick={() => {
                    setAuthMode("signup");
                    setAuthError("");
                  }}
                >
                  Sign up
                </button>
              </div>
              <input
                type="email"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="Email"
                autoComplete="email"
              />
              <input
                type="password"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void handleAuth();
                  }
                }}
                placeholder={authMode === "login" ? "Password" : `Password (${PASSWORD_MIN_LENGTH}+ characters)`}
                autoComplete={authMode === "login" ? "current-password" : "new-password"}
              />
              <button className="primary" onClick={handleAuth} disabled={authLoading}>
                {authMode === "login" ? "Log in" : "Create account"}
              </button>
              <button
                className="ghost"
                onClick={() =>
                  // Back to this page afterwards (the API only returns to builder addresses).
                  (window.location.href = `${apiBase}/auth/oauth/google?state=${encodeURIComponent(
                    window.location.href
                  )}`)
                }
              >
                Continue with Google
              </button>
              <button
                className="ghost"
                onClick={() => {
                  setShowResetRequest(!showResetRequest);
                  setAuthError("");
                }}
              >
                {showResetRequest ? "Hide password reset" : "Forgot password?"}
              </button>
              <div className={showResetRequest ? "stack reset-block" : "hidden"}>
                <label>Password reset email</label>
                <div className="inline wrap">
                  <input
                    aria-label="Password reset email"
                    type="email"
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                  />
                  <button className="ghost" onClick={handlePasswordRequest} disabled={authLoading}>
                    Send reset link
                  </button>
                </div>
              </div>
            </div>
          )}
          {authFeedback ? (
            <p className={authFeedback.tone === "success" ? "success" : "error"}>
              {authFeedback.text}
            </p>
          ) : null}
        </Modal>
    ) : null;
}
