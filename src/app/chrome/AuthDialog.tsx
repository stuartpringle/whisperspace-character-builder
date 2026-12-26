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
            <form
              className="stack"
              onSubmit={(event) => {
                event.preventDefault();
                void handlePasswordReset();
              }}
            >
              <label htmlFor="auth-new-password">New password ({PASSWORD_MIN_LENGTH}+ characters)</label>
              <input
                id="auth-new-password"
                type="password"
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                autoComplete="new-password"
                required
              />
              <button type="submit" className="primary" disabled={authLoading}>
                Set new password
              </button>
            </form>
          ) : (
            <div className="stack">
              <div className="inline" role="group" aria-label="Log in or sign up">
                <button
                  type="button"
                  className={authMode === "login" ? "primary" : "ghost"}
                  aria-pressed={authMode === "login"}
                  onClick={() => {
                    setAuthMode("login");
                    setAuthError("");
                  }}
                >
                  Log in
                </button>
                <button
                  type="button"
                  className={authMode === "signup" ? "primary" : "ghost"}
                  aria-pressed={authMode === "signup"}
                  onClick={() => {
                    setAuthMode("signup");
                    setAuthError("");
                  }}
                >
                  Sign up
                </button>
              </div>
              {/* A form, so Enter submits from either field and password managers recognise it. */}
              <form
                className="stack"
                onSubmit={(event) => {
                  event.preventDefault();
                  void handleAuth();
                }}
              >
                <label htmlFor="auth-email">Email</label>
                <input
                  id="auth-email"
                  type="email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
                <label htmlFor="auth-password">{authMode === "login" ? "Password" : `Password (${PASSWORD_MIN_LENGTH}+ characters)`}</label>
                <input
                  id="auth-password"
                  type="password"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  autoComplete={authMode === "login" ? "current-password" : "new-password"}
                  required
                />
                {authMode === "signup" ? (
                  <p className="muted small">
                    Before you share anything, read the{" "}
                    <a href="https://whisperspace.com/community-guidelines" target="_blank" rel="noopener">community guidelines</a>. How Whisperspace uses AI:{" "}
                    <a href="https://whisperspace.com/ai-policy" target="_blank" rel="noopener">AI use policy</a>.
                  </p>
                ) : null}
                <button type="submit" className="primary" disabled={authLoading}>
                  {authMode === "login" ? "Log in" : "Create account"}
                </button>
              </form>
              <button
                type="button"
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
              {/* Google makes an account for someone new from either tab, so it's always said. */}
              <p className="muted small">
                By signing up you agree to our <a href="https://whisperspace.com/terms" target="_blank" rel="noopener">terms</a> and{" "}
                <a href="https://whisperspace.com/privacy" target="_blank" rel="noopener">privacy policy</a>, and that you're 16 or over.
              </p>
              <button
                type="button"
                className="ghost"
                aria-expanded={showResetRequest}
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
