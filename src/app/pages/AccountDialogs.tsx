import { useState, type ReactNode } from "react";
import type { NpcResult } from "@whisperspace/sdk/platform-client";
import { PASSWORD_MIN_LENGTH, readCsrfCookie } from "../../platform/characterApi";
import { Modal } from "../../ui/Modal";
import { alertDialog } from "../../ui/dialogs";
import { downloadAccountCharacters } from "../../storage/transfer";
import { useGuardedClose } from "../../ui/useGuardedClose";
import type { BuilderApp } from "../useBuilderApp";

type Which = "password" | "email" | "delete";

/** What went wrong with an account change, in words. */
function accountError(result: NpcResult<unknown>): string {
  if (result.ok) return "";
  if (result.message) return result.message;
  switch (result.error) {
    case "wrong_password":
      return "That isn't your current password.";
    case "password_too_short":
      return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
    case "password_too_long":
      return "That password is too long.";
    case "invalid_email":
      return "That doesn't look like an email address.";
    case "email_failure":
      return "Couldn't send the email just now. Try again later.";
    case "rate_limited":
      return "Too many tries. Wait a while and try again.";
    case "network":
      return "Couldn't reach Whisperspace. Check your connection and try again.";
    default:
      return "Something went wrong. Try again in a moment.";
  }
}

/** Settings → Account: the Change… buttons for email and password, and Delete account, with their dialogs. */
export function useAccountDialogs(app: BuilderApp) {
  const [open, setOpen] = useState<Which | null>(null);
  const close = () => setOpen(null);
  const dialog: ReactNode =
    open === "password" ? <PasswordDialog app={app} onClose={close} /> :
    open === "email" ? <EmailDialog app={app} onClose={close} /> :
    open === "delete" ? <DeleteDialog app={app} onClose={close} /> : null;
  return { openDialog: setOpen, dialog };
}

/** A form dialog: fields, an error line, Cancel and a submit button; asks before closing with typed text. */
function AccountForm(props: {
  title: string;
  dirty: boolean;
  busy: boolean;
  error: string;
  submitLabel: string;
  danger?: boolean;
  onSubmit: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const close = useGuardedClose(props.dirty, props.onClose);
  return (
    <Modal title={props.title} onClose={() => void close()} cardClassName="dialog-card" titleAs="h3" closeDisabled={props.busy}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          props.onSubmit();
        }}
      >
        {props.children}
        {props.error ? <p className="error" role="alert">{props.error}</p> : null}
        <div className="inline wrap dialog-actions">
          <button type="button" className="ghost" disabled={props.busy} onClick={() => void close()}>Cancel</button>
          <button type="submit" className={props.danger ? "ghost danger" : "primary"} disabled={props.busy}>{props.submitLabel}</button>
        </div>
      </form>
    </Modal>
  );
}

function PasswordDialog({ app, onClose }: { app: BuilderApp; onClose: () => void }) {
  const hasPassword = app.user?.hasPassword !== false;
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    if (next !== again) return setError("The new passwords don't match.");
    setBusy(true);
    setError("");
    const result = await app.platformClient.changePassword({ ...(hasPassword ? { currentPassword: current } : {}), newPassword: next }, readCsrfCookie());
    setBusy(false);
    if (!result.ok) return setError(accountError(result));
    onClose();
    await app.refreshSession();
    await alertDialog({ title: hasPassword ? "Password changed" : "Password set", message: "Other browsers and devices were logged out. We emailed you a note about it." });
  };
  return (
    <AccountForm
      title={hasPassword ? "Change your password" : "Set a password"}
      dirty={!!(current || next || again)}
      busy={busy}
      error={error}
      submitLabel={hasPassword ? "Change password" : "Set password"}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      {hasPassword ? null : <p className="muted">You log in with Google. A password lets you log in with your email too.</p>}
      {hasPassword ? (
        <div>
          <label htmlFor="account-current-password">Current password</label>
          <input id="account-current-password" type="password" autoComplete="current-password" required data-autofocus value={current} onChange={(e) => setCurrent(e.target.value)} />
        </div>
      ) : null}
      <div>
        <label htmlFor="account-new-password">New password ({PASSWORD_MIN_LENGTH}+ characters)</label>
        <input id="account-new-password" type="password" autoComplete="new-password" required minLength={PASSWORD_MIN_LENGTH} data-autofocus={!hasPassword || undefined} value={next} onChange={(e) => setNext(e.target.value)} />
      </div>
      <div>
        <label htmlFor="account-new-password-again">New password again</label>
        <input id="account-new-password-again" type="password" autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} />
      </div>
    </AccountForm>
  );
}

function EmailDialog({ app, onClose }: { app: BuilderApp; onClose: () => void }) {
  const hasPassword = app.user?.hasPassword !== false;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    setBusy(true);
    setError("");
    const result = await app.platformClient.changeEmail({ newEmail: email.trim(), ...(hasPassword ? { password } : {}) }, readCsrfCookie());
    setBusy(false);
    if (!result.ok) return setError(accountError(result));
    onClose();
    await alertDialog({
      title: "Check your inbox",
      message: `We sent a link to ${result.data.pendingEmail}. Your account moves to that address when you open it (within a day). Until then, keep logging in with ${app.user?.email}.`,
    });
  };
  return (
    <AccountForm title="Change your email" dirty={!!(email || password)} busy={busy} error={error} submitLabel="Send the link" onSubmit={() => void submit()} onClose={onClose}>
      <p className="muted">Now: {app.user?.email}. We&apos;ll email the new address a link to confirm it, and tell this one.</p>
      <div>
        <label htmlFor="account-new-email">New email</label>
        <input id="account-new-email" type="email" autoComplete="email" required data-autofocus value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      {hasPassword ? (
        <div>
          <label htmlFor="account-email-password">Your password</label>
          <input id="account-email-password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
      ) : null}
    </AccountForm>
  );
}

function DeleteDialog({ app, onClose }: { app: BuilderApp; onClose: () => void }) {
  const hasPassword = app.user?.hasPassword !== false;
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [download, setDownload] = useState<{ busy: boolean; text: string; failed?: boolean }>({ busy: false, text: "" });
  const downloadCharacters = async () => {
    setDownload({ busy: true, text: "" });
    try {
      const { saved, failed, missingPictures } = await downloadAccountCharacters();
      const what = `${saved} character${saved === 1 ? "" : "s"}`;
      setDownload({
        busy: false,
        failed: failed > 0 || missingPictures > 0,
        text: saved === 0 && failed === 0 ? "You have no characters saved to your account." : `Downloaded ${what} as a .zip, with their pictures; each character file imports on its own.${failed ? ` ${failed} couldn't be read and aren't in it.` : ""}${missingPictures ? ` ${missingPictures} picture${missingPictures === 1 ? "" : "s"} couldn't be fetched.` : ""}`,
      });
    } catch {
      setDownload({ busy: false, failed: true, text: "Couldn't download your characters. Check your connection and try again." });
    }
  };
  const submit = async () => {
    setBusy(true);
    setError("");
    const result = await app.platformClient.deleteAccount(hasPassword ? { password: confirm } : { confirmEmail: confirm }, readCsrfCookie());
    setBusy(false);
    if (!result.ok) return setError(accountError(result));
    onClose();
    await app.refreshSession();
    app.navigate("/");
    await alertDialog({ title: "Account deleted", message: "Your account and everything you made with it are gone. Characters saved on this device stay here." });
  };
  return (
    <AccountForm title="Delete your account?" dirty={!!confirm} busy={busy} error={error} submitLabel="Delete my account" danger onSubmit={() => void submit()} onClose={onClose}>
      <p>
        This deletes your account and everything you made with it: characters saved to it, NPCs, homebrew, lists, modules and their files, and
        campaigns you run (one with a co-GM goes to your longest-standing co-GM instead). You leave campaigns others run. It can&apos;t be undone.
      </p>
      <p className="muted">Copies other people made of things you shared are theirs and stay. Export anything you want to keep first.</p>
      <div className="inline wrap">
        <button type="button" className="ghost" disabled={download.busy} onClick={() => void downloadCharacters()}>
          {download.busy ? "Downloading…" : "Download my characters (.zip)"}
        </button>
        {download.text ? <span className={download.failed ? "npc-error" : "muted"} role="status">{download.text}</span> : null}
      </div>
      <div>
        <label htmlFor="account-delete-confirm">{hasPassword ? "Your password" : `Type your email (${app.user?.email}) to confirm`}</label>
        <input
          id="account-delete-confirm"
          type={hasPassword ? "password" : "email"}
          autoComplete={hasPassword ? "current-password" : "off"}
          required
          data-autofocus
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
      </div>
    </AccountForm>
  );
}
