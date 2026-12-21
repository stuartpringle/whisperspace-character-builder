import { useState } from "react";
import {
  MODULE_LENGTHS,
  MODULE_LENGTH_LABEL,
  MODULE_TEMPLATES,
  MODULE_TEMPLATE_IDS,
  MODULE_TOOL_LABEL,
  moduleFromTemplate,
  newModuleId,
  type ModuleLength,
  type ModuleTemplateId,
  type NpcList,
  type PlatformClient,
} from "@whisperspace/sdk/platform-client";
import { Modal } from "../ui/Modal";
import { readCsrfCookie } from "../platform/characterApi";
import { useGuardedClose } from "../ui/useGuardedClose";

// The New module wizard: pick a structure (sdk moduleTemplates.ts), then name it (a new list, or one
// of your lists without a module) and say how long it runs. It ends in the normal editor, with the
// structure's sections, hooks, clocks and tools filled in and prompts in place of the writing.

export function NewModuleDialog({ client, lists, onCreated, onClose }: {
  client: PlatformClient;
  /** Your lists that aren't modules yet: one can become the module instead of a new list. */
  lists: NpcList[];
  onCreated: (listId: string) => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<"structure" | "details">("structure");
  const [templateId, setTemplateId] = useState<ModuleTemplateId>("oneshot");
  const template = MODULE_TEMPLATES[templateId];
  const [name, setName] = useState("");
  const [listId, setListId] = useState("");
  const [length, setLength] = useState<ModuleLength | "">(template.length ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = useGuardedClose(name.trim() !== "", onClose);

  const pick = (id: ModuleTemplateId) => {
    setTemplateId(id);
    setLength(MODULE_TEMPLATES[id].length ?? "");
  };

  const create = async () => {
    setBusy(true);
    setError(null);
    let id = listId;
    if (!id) {
      const made = await client.createNpcList({ name: name.trim() }, readCsrfCookie());
      if (!made.ok) {
        setBusy(false);
        return setError("Couldn't create the module.");
      }
      id = made.data.list.id;
    }
    const module = { ...moduleFromTemplate(templateId, newModuleId), ...(length ? { length } : {}) };
    if (!length) delete module.length;
    const saved = await client.setListModule(id, module, readCsrfCookie());
    setBusy(false);
    if (!saved.ok) return setError(listId ? "Couldn't make that list a module." : "The module was created, but its structure couldn't be saved: find it under Your lists.");
    onCreated(id);
  };

  return (
    <Modal title="New module" onClose={() => void close()} closeDisabled={busy} cardClassName="new-module-card">
      {step === "structure" ? (
        <>
          <p className="muted">Start from a structure. You get its sections with prompts to replace, and can change anything after.</p>
          <div className="new-module-templates" role="radiogroup" aria-label="Structure">
            {MODULE_TEMPLATE_IDS.map((id) => {
              const t = MODULE_TEMPLATES[id];
              return (
                <button key={id} type="button" role="radio" aria-checked={id === templateId} className={`new-module-template${id === templateId ? " selected" : ""}`} onClick={() => pick(id)}>
                  <strong>{t.name}</strong>
                  <span>{t.summary}</span>
                </button>
              );
            })}
          </div>
          <div className="new-module-preview" aria-live="polite">
            {template.sections.length ? (
              <>
                <strong>Sections</strong>
                <ol>{template.sections.map((s) => <li key={s.key}>{s.title}</li>)}</ol>
              </>
            ) : <p className="muted">You start with an empty module.</p>}
            {template.tools.length ? <p className="muted">Tools on: {template.tools.map((t) => MODULE_TOOL_LABEL[t].name).join(", ")}.</p> : null}
            {template.clocks?.length ? <p className="muted">Clocks: {template.clocks.map((c) => `${c.name} (${c.size})`).join(", ")}.</p> : null}
          </div>
          <div className="inline">
            <button type="button" className="primary" onClick={() => setStep("details")}>Next</button>
            <button type="button" className="ghost" onClick={() => void close()}>Cancel</button>
          </div>
        </>
      ) : (
        <form
          className="homebrew-fields"
          onSubmit={(e) => {
            e.preventDefault();
            if (listId || name.trim()) void create();
          }}
        >
          {lists.length ? (
            <label className="wide">
              Make it from
              <select value={listId} onChange={(e) => setListId(e.target.value)}>
                <option value="">A new list</option>
                {lists.map((l) => <option key={l.id} value={l.id}>Your list “{l.name}” (keeps its content)</option>)}
              </select>
            </label>
          ) : null}
          {!listId ? (
            <label className="wide">
              Name
              <input value={name} maxLength={80} required data-autofocus placeholder="The Dock 9 Job" onChange={(e) => setName(e.target.value)} />
            </label>
          ) : null}
          <label>
            Length
            <select value={length} onChange={(e) => setLength(e.target.value as ModuleLength | "")}>
              <option value="">Not said</option>
              {MODULE_LENGTHS.map((l) => <option key={l} value={l}>{MODULE_LENGTH_LABEL[l]}</option>)}
            </select>
          </label>
          <p className="muted wide">Structure: {template.name}. It starts private; you choose when to share it.</p>
          {error ? <p className="error wide">{error}</p> : null}
          <div className="inline wide">
            <button type="submit" className="primary" disabled={busy || (!listId && !name.trim())}>{busy ? "Creating…" : "Create module"}</button>
            <button type="button" className="ghost" disabled={busy} onClick={() => setStep("structure")}>Back</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
