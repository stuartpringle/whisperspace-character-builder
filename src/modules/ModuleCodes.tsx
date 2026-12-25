// Codes that open a locked module (rules-api product-codes.php), for its owner: batches of single-use ones to hand
// out or export, and one shared code for everyone.
import { useState } from "react";
import { redeemPath, type ModuleAccess, type ModuleCodeBatch, type NpcList, type NpcResult, type PlatformClient } from "@whisperspace/sdk/platform-client";
import { readCsrfCookie } from "../platform/characterApi";
import { describeNpcError } from "../bestiary/client";
import { csvFilename, downloadText } from "../model/csv";
import { alertDialog, confirmDialog } from "../ui/dialogs";
import { copyLink } from "../ui/copyLink";
import { Modal } from "../ui/Modal";
import { useFlash } from "../ui/useFlash";
import { moduleCodesCsv } from "./moduleCodes";

const COUNT_MAX = 2000;
/** Few enough to read off the screen. */
const SHOW_MAX = 20;
const link = (code: string) => `${window.location.origin}${redeemPath(code)}`;
const codes = (n: number) => (n === 1 ? "1 code" : `${n.toLocaleString()} codes`);

export function ModuleCodes({ client, list, batches, onChanged }: { client: PlatformClient; list: NpcList; batches: ModuleCodeBatch[]; onChanged: (access: ModuleAccess) => void }) {
  const [busy, setBusy] = useState(false);
  const [making, setMaking] = useState(false);
  const [copied, flashCopied] = useFlash();
  const shared = batches.find((b) => b.kind === "shared" && b.cancelled < b.total);

  const ask = async <T,>(request: Promise<NpcResult<T>>, problem: string): Promise<T | null> => {
    setBusy(true);
    const r = await request;
    setBusy(false);
    if (r.ok) return r.data;
    void alertDialog({ title: problem, message: describeNpcError(r) });
    return null;
  };
  const makeShared = async () => {
    const ok = await confirmDialog({
      title: shared ? "Replace the shared code?" : "Make one code for everyone?",
      message: shared
        ? "You get a new code, and the old one stops working at once, wherever it's printed or posted. Everyone who used it keeps the module."
        : "Anyone who sees it gets the module, whether or not they paid for it: people pass codes on. It suits something printed in a PDF or read out at a convention. For buyers and backers, make single-use codes instead.",
      confirmLabel: shared ? "Replace it" : "Make it",
      danger: !!shared,
    });
    if (!ok) return;
    const made = await ask(client.makeModuleCodes(list.id, { kind: "shared" }, readCsrfCookie()), "Couldn't make the code");
    if (made) onChanged(made);
  };
  const cancel = async (b: ModuleCodeBatch) => {
    const left = b.total - b.used - b.cancelled;
    const ok = await confirmDialog(
      b.kind === "shared"
        ? { title: "Cancel the shared code?", message: "It stops working at once. Everyone who used it keeps the module.", confirmLabel: "Cancel the code", cancelLabel: "Keep it", danger: true }
        : { title: `Cancel ${codes(left)}?`, message: "Those not used yet stop working at once, including any you've already given to someone. Everyone who used theirs keeps the module.", confirmLabel: `Cancel ${codes(left)}`, cancelLabel: "Keep them", danger: true },
    );
    if (!ok) return;
    const access = await ask(client.cancelModuleCodes(list.id, b.id, readCsrfCookie()), "Couldn't cancel them");
    if (access) onChanged(access);
  };
  const download = async (b: ModuleCodeBatch) => {
    const got = await ask(client.getModuleCodes(list.id, b.id), "Couldn't get the codes");
    if (got) downloadText(csvFilename(`${list.name} ${b.label ?? "codes"}`), moduleCodesCsv(got.codes, window.location.origin));
  };

  return (
    <>
      <h3>Codes</h3>
      <p className="muted">Give someone a code and they add the module themselves. Its link opens the page with the code filled in.</p>
      {batches.length ? (
        <ul className="module-versions">
          {batches.map((b) => {
            const left = b.kind === "shared" ? 0 : b.total - b.used - b.cancelled;
            if (b.kind === "shared" && b !== shared && !b.used) return null; // replaced before anyone used it
            return (
              <li key={b.id}>
                <strong>{b.kind === "shared" ? (b === shared ? "One code for everyone" : "An earlier code for everyone") : b.label ?? codes(b.total)}</strong>{" "}
                <small className="muted">
                  {(b.kind === "shared"
                    ? [`used by ${b.used === 1 ? "1 person" : `${b.used} people`}`, b === shared ? "" : "doesn't work any more"]
                    : [b.key ? "made by its shop key" : "", `${b.used} of ${b.total.toLocaleString()} used`, b.cancelled ? `${b.cancelled.toLocaleString()} cancelled` : ""]
                  ).concat(new Date(b.createdAt).toLocaleDateString()).filter(Boolean).join(" · ")}
                </small>
                {b === shared ? (
                  <p className="inline wrap">
                    <code className="connection-key module-code">{b.code ?? "This server can't read it back. Replace it for a new one."}</code>
                    {b.code ? <button type="button" className="ghost small" onClick={() => void copyLink(link(b.code!), "Link with the code").then((ok) => ok && flashCopied())}>{copied ? "Copied" : "Copy link"}</button> : null}
                    <button type="button" className="ghost small" disabled={busy} onClick={() => void makeShared()}>Replace…</button>
                    <button type="button" className="ghost small danger" disabled={busy} onClick={() => void cancel(b)}>Cancel it…</button>
                  </p>
                ) : b.kind === "single" ? (
                  <>
                    <button type="button" className="ghost small" disabled={busy} onClick={() => void download(b)}>Download (CSV)</button>{" "}
                    {left ? <button type="button" className="ghost small danger" disabled={busy} onClick={() => void cancel(b)}>Cancel {b.used || b.cancelled ? "the rest" : "them"}…</button> : null}
                  </>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      <p className="inline wrap">
        <button type="button" disabled={busy} onClick={() => setMaking(true)}>Make single-use codes…</button>
        {shared ? null : <button type="button" className="ghost" disabled={busy} onClick={() => void makeShared()}>Make one code for everyone…</button>}
      </p>
      {making ? <MakeCodesDialog client={client} list={list} onChanged={onChanged} onClose={() => setMaking(false)} /> : null}
    </>
  );
}

/** How many and what for; then the new codes, to copy or download. */
function MakeCodesDialog({ client, list, onChanged, onClose }: { client: PlatformClient; list: NpcList; onChanged: (access: ModuleAccess) => void; onClose: () => void }) {
  const [count, setCount] = useState("10");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<string[] | null>(null);
  const [copied, flashCopied] = useFlash();
  const n = Number(count);
  const good = Number.isInteger(n) && n >= 1 && n <= COUNT_MAX;

  const make = async () => {
    setBusy(true);
    setError(null);
    const r = await client.makeModuleCodes(list.id, { kind: "single", count: n, ...(label.trim() ? { label: label.trim() } : {}) }, readCsrfCookie());
    setBusy(false);
    if (!r.ok) return setError(describeNpcError(r));
    setMade(r.data.made.codes);
    onChanged(r.data);
  };

  if (made) {
    const all = made.map((code) => ({ code, reference: null, status: "unused" as const, usedAt: null, usedBy: null }));
    return (
      <Modal title={`${codes(made.length)} made`} onClose={onClose}>
        <p>Each works once. You can download them again from the module's page at any time.</p>
        <ul className="module-code-list">{made.slice(0, SHOW_MAX).map((code) => <li key={code}><code>{code}</code></li>)}</ul>
        {made.length > SHOW_MAX ? <p className="muted">And {codes(made.length - SHOW_MAX)} more.</p> : null}
        <p className="inline wrap">
          <button type="button" className="primary" onClick={() => downloadText(csvFilename(`${list.name} ${label.trim() || "codes"}`), moduleCodesCsv(all, window.location.origin))}>Download (CSV)</button>
          <button type="button" className="ghost" onClick={() => void copyLink(made.map(link).join("\n"), "Links with the codes").then((ok) => ok && flashCopied())}>{copied ? "Copied" : made.length === 1 ? "Copy link" : "Copy links"}</button>
        </p>
      </Modal>
    );
  }
  return (
    <Modal title="Make single-use codes" onClose={onClose} closeDisabled={busy}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (good) void make(); }}>
        <div>
          <label htmlFor="codes-count">How many (up to {COUNT_MAX.toLocaleString()})</label>
          <input id="codes-count" type="number" min={1} max={COUNT_MAX} step={1} value={count} onChange={(e) => setCount(e.target.value)} />
        </div>
        <div>
          <label htmlFor="codes-label">What they're for (only you see this)</label>
          <input id="codes-label" value={label} maxLength={80} placeholder="Backers, a convention, a shop…" onChange={(e) => setLabel(e.target.value)} />
        </div>
        {error ? <p className="error">{error}</p> : null}
        <p><button type="submit" className="primary" disabled={busy || !good}>{busy ? "Making them…" : good ? `Make ${codes(n)}` : "Make them"}</button></p>
      </form>
    </Modal>
  );
}
