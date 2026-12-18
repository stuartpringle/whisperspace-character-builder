import { useState } from "react";
import { useDocumentTitle } from "../../ui/useDocumentTitle";
import { PageShell } from "../chrome/PageShell";
import { PageHeader } from "../../ui/PageHeader";
import { Section } from "../../ui/Section";
import { BESTIARY_PATH, ENCOUNTERS_PATH, HANDOUTS_PATH, MODULES_PATH, OWLBEAR_MANIFEST_URL } from "../paths";
import type { BuilderApp } from "../useBuilderApp";

// /owlbear: how to play with Whisperspace in Owlbear Rodeo: add the extension, bring a character
// in, and (for GMs) what the GM tools use from here.

export function OwlbearPage({ app }: { app: BuilderApp }) {
  const { navigate } = app;
  useDocumentTitle("Play in Owlbear");
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(OWLBEAR_MANIFEST_URL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  const link = (href: string, label: string) => (
    <a href={href} onClick={(e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); navigate(href); } }}>{label}</a>
  );

  return (
    <PageShell app={app}>
      <PageHeader title="Play in Owlbear Rodeo" subtitle="Character sheets, dice, combat and the GM tools, inside your Owlbear Rodeo room." />
      <Section title="1. Add the Whisperspace extension">
        <ol className="steps">
          <li>
            In Owlbear Rodeo, open your profile's <strong>Extensions</strong> page, choose <strong>Add Custom Extension</strong> and paste:
            <div className="inline copy-field">
              <code>{OWLBEAR_MANIFEST_URL}</code>
              <button type="button" className="ghost" onClick={() => void copy()}>{copied ? "Copied" : "Copy"}</button>
            </div>
          </li>
          <li>Also add <strong>Dice+</strong> from Owlbear's extension store: Whisperspace rolls every die through it.</li>
          <li>In your room, turn both on under the room's <strong>Extensions</strong> (the room's owner does this once).</li>
        </ol>
      </Section>
      <Section title="2. Bring in your character">
        <ol className="steps">
          <li>Open <strong>Whisperspace</strong> from Owlbear's toolbar.</li>
          <li>Select your token on the map and press <strong>Set Token as My Character</strong>.</li>
          <li>
            Under <strong>Bring in your character</strong>, press <strong>Sign in</strong>: a builder tab opens with a code. Press <strong>Connect</strong> there, then pick your character in Owlbear. Private characters work too.
          </li>
        </ol>
        <p className="muted">Changed something at the table? Settings → Sync with Whisperspace Builder → Update in Builder sends it back (your background, motivation and gear effects are kept).</p>
      </Section>
      <Section title="Running the game (GMs)">
        <p>The GM gets the GM tools in the same Whisperspace window, signed in the same way.</p>
        <ul>
          <li>{link(BESTIARY_PATH, "Bestiary")}: NPCs to place on the map, reveal to players and run in combat.</li>
          <li>{link(ENCOUNTERS_PATH, "Encounters")}: groups of NPCs to drop in at once.</li>
          <li>{link(HANDOUTS_PATH, "Handouts")}: text and pictures to show your players.</li>
          <li>{link(MODULES_PATH, "Modules")}: pick one in the GM window's Module tab and its sections, NPCs, encounters and handouts are a click away.</li>
        </ul>
      </Section>
    </PageShell>
  );
}
