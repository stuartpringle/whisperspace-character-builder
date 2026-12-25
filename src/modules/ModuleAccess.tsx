// Locked modules (rules-api products.php): what those without one see of it, and for its owner, who may open it.
import { useCallback, useEffect, useState } from "react";
import { lockedContents, priceText, type CommunityNpcList, type EntitlementHow, type ModuleAccess as Access, type ModuleLength, type ModuleSection, type NpcList, type NpcResult, type PlatformClient } from "@whisperspace/sdk/platform-client";
import { readCsrfCookie } from "../platform/characterApi";
import { describeNpcError } from "../bestiary/client";
import { alertDialog, confirmDialog } from "../ui/dialogs";
import { LoadError } from "../ui/LoadError";
import { Section } from "../ui/Section";
import { SectionBlocksView } from "./SectionBlocks";
import { ModuleCodes } from "./ModuleCodes";
import { ModulePrice } from "../shop/ModulePrice";
import { AppLink } from "../ui/AppLink";
import { REDEEM_PATH, buyPath } from "../app/paths";
import type { BuilderApp } from "../app/useBuilderApp";

/** What anyone sees of a module they don't have, under its cover and blurb. */
export function LockedModuleView({ list, navigate }: { list: CommunityNpcList; navigate: BuilderApp["navigate"] }) {
  const sections = list.module?.sections ?? [];
  const sample = new Set(list.locked!.sample);
  const read = sections.filter((s) => sample.has(s.id) && s.blocks.length);
  return (
    <>
      <p className="notice">You don't have this module{list.product?.offered ? " yet: this is what's in it" : ", and it isn't offered to new people any more"}. <AppLink href={REDEEM_PATH} navigate={navigate}>Got a code for it?</AppLink></p>
      <Section title="What's in it">
        <p>{lockedContents(list.locked!) || "Its writing."}</p>
        {sections.length ? <ol>{sections.map((s) => <li key={s.id}>{s.title}</li>)}</ol> : null}
      </Section>
      {read.map((s) => (
        <Section key={s.id} title={s.title} description="A sample: its writing, without its NPCs, maps and handouts.">
          <SectionBlocksView section={s} sections={sections} paths={false} source={{ module: list.module!, setting: [] }} onOpenFile={() => undefined} member={() => null} />
        </Section>
      ))}
    </>
  );
}

/** The way to buy it, for whoever can and hasn't (admins too, who can open it regardless). */
export function BuyModuleLink({ list, navigate }: { list: CommunityNpcList; navigate: BuilderApp["navigate"] }) {
  const price = list.product?.price;
  if (!price || list.owned || list.product?.have) return null;
  return <p className="inline wrap"><AppLink className="button" href={buyPath(list.id)} navigate={navigate}>Buy it: {priceText(price.usd, "usd")} or {priceText(price.cad, "cad")}</AppLink></p>;
}

const HOW: Record<EntitlementHow, string> = { gift: "You let them in", had: "Had it before it was locked", bought: "Bought it", code: "Used a code" };

const HOLDERS_SHOWN = 30;

/** Its owner's side: lock it, pick the sample, let people in. */
export function ModuleAccess({ client, list, sections, length, navigate }: { client: PlatformClient; list: NpcList; sections: ModuleSection[]; length?: ModuleLength; navigate: BuilderApp["navigate"] }) {
  const [access, setAccess] = useState<Access | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [who, setWho] = useState("");
  const [find, setFind] = useState("");
  const [sample, setSample] = useState<string[]>([]);
  const show = (a: Access) => {
    setAccess(a);
    setSample(a.product?.sample ?? []);
  };
  const load = useCallback(async () => {
    setFailed(false);
    const r = await client.getModuleAccess(list.id);
    if (r.ok) show(r.data);
    else setFailed(true);
  }, [client, list.id]);
  useEffect(() => void load(), [load]);
  const run = async (ask: Promise<NpcResult<Access>>, problem: string): Promise<boolean> => {
    setBusy(true);
    const r = await ask;
    setBusy(false);
    if (r.ok) show(r.data);
    else void alertDialog({ title: problem, message: describeNpcError(r) });
    return r.ok;
  };

  if (failed) return <Section title="Who can open it"><LoadError message="Couldn't load who can open it." onRetry={() => void load()} /></Section>;
  if (!access) return <Section title="Who can open it"><p className="muted">Loading…</p></Section>;
  const { product, holders } = access;
  const lock = async () => {
    if (!(await confirmDialog({ title: `Lock ${list.name}?`, message: "Only people you let in can open it. Everyone else sees its cover, blurb, section titles and how much is in it. Whoever follows it or runs it now keeps it.", confirmLabel: "Lock it" }))) return;
    await run(client.lockModule(list.id, {}, readCsrfCookie()), "Couldn't lock it");
  };
  if (!product) {
    return (
      <Section title="Who can open it" description={list.visibility === "public" ? "Everyone: it's shared, and free." : "Only you: it's private."}>
        <button type="button" className="ghost" disabled={busy} onClick={() => void lock()}>Lock it to people you let in…</button>
      </Section>
    );
  }
  const open = async () => {
    if (!(await confirmDialog({ title: `Open ${list.name} to everyone?`, message: "Anyone can read and use all of it, free. You can lock it again, but whoever follows it by then keeps it.", confirmLabel: "Open to everyone" }))) return;
    await run(client.unlockModule(list.id, readCsrfCookie()), "Couldn't open it");
  };
  const give = async () => {
    const to = who.trim();
    if (!to) return;
    if (await run(client.giveModule(list.id, to.includes("@") ? { email: to } : { displayName: to }, readCsrfCookie()), "Couldn't let them in")) setWho("");
  };
  const takeBack = async (h: Access["holders"][number]) => {
    const name = h.name ?? (h.code ? `whoever used ${h.code}` : "this person");
    if (!(await confirmDialog({ title: `Take it back from ${name}?`, message: `${h.how === "bought" ? "This doesn't give them their money back: to do that, refund the payment in Stripe instead, which takes the module back by itself. " : ""}They can't open it any more, nor can the campaigns they run. Copies they made of its NPCs and gear stay theirs.`, confirmLabel: "Take it back", danger: true }))) return;
    await run(client.takeModuleBack(list.id, h.userId, readCsrfCookie()), "Couldn't take it back");
  };
  const sought = find.trim().toLowerCase();
  const shown = sought ? holders.filter((h) => [h.name, h.code, h.reference].some((v) => v?.toLowerCase().includes(sought))) : holders;
  const sampleChanged = JSON.stringify([...sample].sort()) !== JSON.stringify([...product.sample].sort());
  return (
    <Section
      title="Who can open it"
      description="Only people you let in, and their tables. Everyone else sees its cover, blurb, section titles and how much is in it."
      actions={<button type="button" className="ghost" disabled={busy} onClick={() => void open()}>Open to everyone…</button>}
    >
      {access.public.length ? (
        <p className="notice">Public of themselves, so anyone can still find them: {access.public.map((p) => p.name).join(", ")}. Set them to "Modules only" to keep them for people who have the module.</p>
      ) : null}
      {list.visibility === "public" ? <ModulePrice access={access} listId={list.id} length={length} busy={busy} navigate={navigate} onSave={(price) => run(client.lockModule(list.id, { price }, readCsrfCookie()), "Couldn't save the price")} /> : null}
      <h3>Let someone in</h3>
      {list.visibility === "public" ? (
        <form className="inline wrap" onSubmit={(e) => { e.preventDefault(); void give(); }}>
          <input value={who} placeholder="Display name or email" aria-label="Display name or email" onChange={(e) => setWho(e.target.value)} />
          <button type="submit" disabled={busy || !who.trim()}>Let them in</button>
        </form>
      ) : <p className="muted">Share the module first (top of the page): nobody else can open a private one.</p>}
      {list.visibility === "public" ? <ModuleCodes client={client} list={list} batches={access.codes} onChanged={show} /> : null}
      <h3>Who has it</h3>
      {holders.length > HOLDERS_SHOWN ? (
        <p className="inline wrap">
          <input type="search" value={find} placeholder="Name, code or order" aria-label="Find someone who has it" onChange={(e) => setFind(e.target.value)} />
          <span className="muted">{shown.length > HOLDERS_SHOWN ? `The latest ${HOLDERS_SHOWN} of ${shown.length.toLocaleString()}` : `${shown.length} of ${holders.length.toLocaleString()}`}</span>
        </p>
      ) : null}
      {holders.length ? (
        <ul className="module-versions">
          {shown.slice(0, HOLDERS_SHOWN).map((h) => (
            <li key={h.userId}>
              <strong>{h.name ?? "Someone without a display name"}</strong> <small className="muted">{[h.code ? `Used ${h.code}` : HOW[h.how] ?? h.how, h.reference ? `order ${h.reference}` : "", new Date(h.since).toLocaleDateString()].filter(Boolean).join(" · ")}</small>{" "}
              <button type="button" className="ghost small danger" disabled={busy} onClick={() => void takeBack(h)}>Take back…</button>
            </li>
          ))}
        </ul>
      ) : <p className="muted">Nobody else has it yet.</p>}
      {sections.length ? (
        <>
          <h3>Sample</h3>
          <p className="muted">Sections anyone may read: their writing only, not their NPCs, maps, handouts or clues.</p>
          <div className="module-tools">
            {sections.map((s) => (
              <label key={s.id} className="module-tool">
                <input type="checkbox" checked={sample.includes(s.id)} onChange={(e) => setSample((now) => (e.target.checked ? [...now, s.id] : now.filter((id) => id !== s.id)))} />
                <span>{s.title}</span>
              </label>
            ))}
          </div>
          {sampleChanged ? <p className="inline wrap"><button type="button" disabled={busy} onClick={() => void run(client.lockModule(list.id, { sample }, readCsrfCookie()), "Couldn't save the sample")}>Save the sample</button><button type="button" className="ghost" onClick={() => setSample(product.sample)}>Discard</button></p> : null}
        </>
      ) : null}
      <h3>Community pages</h3>
      <p className="inline wrap">
        <span>{product.offered ? "Listed under Find modules." : "Not listed. People who have it keep it, with its updates."}</span>
        <button type="button" className="ghost" disabled={busy} onClick={() => void run(client.lockModule(list.id, { offered: !product.offered }, readCsrfCookie()), "Couldn't change that")}>{product.offered ? "Stop listing it" : "List it"}</button>
      </p>
    </Section>
  );
}
