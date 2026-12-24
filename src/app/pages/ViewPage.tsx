import { useDocumentTitle } from "../../ui/useDocumentTitle";
import { CheckRoller } from "../CheckRoller";
import { PageShell } from "../chrome/PageShell";
import { PageHeader } from "../../ui/PageHeader";
import { Modal } from "../../ui/Modal";
import { useEffect, useState } from "react";
import type { CharacterSheet } from "../../model/character";
import { downloadCharacter } from "../../storage/transfer";
import { activeArmour } from "../../model/armour";
import { deleteCharacter, fetchCharacter, saveCharacter } from "../../platform/characterApi";
import { deriveCharacterStats } from "../../platform/derive";
import { alertDialog, confirmDialog } from "../../ui/dialogs";
import { Menu } from "../../ui/Menu";
import { PREGENS_PATH } from "../paths";
import type { BuilderApp } from "../useBuilderApp";
import { CharacterSummaryCards } from "../CharacterSummary";
import { copyLink } from "../../ui/copyLink";
import { useFlash } from "../../ui/useFlash";

/** The public/owner view of one saved character (/character/:id). */
export function ViewPage({ app }: { app: BuilderApp }) {
  const {
    skillsData,
    derivedStats,
    viewSheet,
    viewError,
    viewExportOpen,
    setViewExportOpen,
    openPrintPreview,
    skillLabelById,
    viewId,
    viewOwnedByUser,
    beginEditorAction,
    downloadCharacterPdf,
    platformClient,
    viewVisibility,
    setViewVisibility,
    saveCharacterCopy,
    user,
    setAuthDialogOpen,
    navigate,
  } = app;
  const viewName = viewSheet ? viewSheet.name || "Unnamed Character" : viewError ? "Character not found" : "Loading…";
  useDocumentTitle(viewSheet || viewError ? viewName : "Character");
  const viewFocus = viewSheet?.learningFocus
    ? `${viewSheet.learningFocus.charAt(0).toUpperCase()}${viewSheet.learningFocus.slice(1)} Focus`
    : null;
  const viewUpdated = viewSheet?.updatedAt ? `Updated ${new Date(viewSheet.updatedAt).toLocaleString()}` : null;
  const viewSubtitle = viewSheet ? [viewFocus, viewUpdated, viewSheet.motivation?.trim() || null].filter(Boolean).join(" • ") : undefined;
  const viewEquippedArmour = viewSheet ? activeArmour(viewSheet) : undefined;

  // This character's speed and capacity (the rules API works them out from the sheet).
  const [stats, setStats] = useState<{ speed: number; capacity: number } | null>(null);
  useEffect(() => {
    setStats(null);
    if (!viewSheet || !skillsData) return;
    let active = true;
    void deriveCharacterStats(platformClient, viewSheet, skillsData)
      .then((derived) => active && setStats({ speed: derived.speed, capacity: derived.capacity }))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [platformClient, viewSheet, skillsData]);

  const [busy, setBusy] = useState(false);
  const [copied, flashCopied] = useFlash();
  const link = viewId ? `${window.location.origin}/character/${viewId}` : "";
  const copyCharacterLink = async () => {
    if (await copyLink(link, "Link to this character")) flashCopied();
  };
  const copyToMine = async (source: CharacterSheet, name: string) => {
    if (!user) return setAuthDialogOpen(true);
    setBusy(true);
    const result = await saveCharacterCopy(source, name);
    setBusy(false);
    if ("error" in result) return void alertDialog({ title: "Couldn't copy it", message: result.error });
    void navigate(`/character/${result.id}`);
  };
  const toggleVisibility = async () => {
    if (!viewId) return;
    const next = viewVisibility === "public" ? "private" : "public";
    setBusy(true);
    try {
      const result = await saveCharacter(await fetchCharacter(viewId), { visibility: next, useOptimisticLock: false });
      if (!result.ok) throw new Error(result.error);
      setViewVisibility(next);
    } catch {
      await alertDialog({ title: "Couldn't change who can see it", message: "Try again in a moment." });
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!viewId || !viewSheet) return;
    if (!(await confirmDialog({ title: `Delete ${viewSheet.name || "this character"}?`, message: "This can't be undone.", confirmLabel: "Delete", danger: true }))) return;
    try {
      await deleteCharacter(viewId);
      void navigate("/characters");
    } catch {
      await alertDialog({ title: "Couldn't delete it", message: "Try again in a moment." });
    }
  };
  const equippedProtection =
    (viewEquippedArmour?.durability?.current ?? 0) <= 0
      ? 0
      : Number(viewEquippedArmour?.protection ?? 0) || 0;

  return (
    <PageShell app={app}>
      <PageHeader
        title={viewName}
        subtitle={viewSubtitle}
        actions={
          viewSheet ? (
            <>
              {copied ? <span className="muted" role="status">Link copied</span> : null}
              <button className="ghost" onClick={() => setViewExportOpen(true)}>Export…</button>
              {viewOwnedByUser && viewId ? (
                <>
                  <Menu
                    label="⋯"
                    ariaLabel={`More for ${viewName}`}
                    buttonClassName="ghost icon-button"
                    align="end"
                    disabled={busy}
                    items={[
                      { label: "Copy link", hint: viewVisibility === "public" ? "Anyone with the link can view it" : "Private: only you can open it", onSelect: () => void copyCharacterLink() },
                      { label: "Duplicate", onSelect: () => void copyToMine(viewSheet, `${viewSheet.name || "Unnamed Character"} (copy)`) },
                      { label: "Share as pregen…", hint: "A ready-to-play copy others can use", onSelect: () => void navigate(`${PREGENS_PATH}?share=${encodeURIComponent(viewId)}`) },
                      {
                        label: viewVisibility === "public" ? "Make private" : "Make public",
                        hint: viewVisibility === "public" ? "Only you can open it" : "Anyone with the link can view it",
                        onSelect: () => void toggleVisibility(),
                      },
                      { label: "Delete", danger: true, onSelect: () => void remove() },
                    ]}
                  />
                  <button
                    className="primary"
                    onClick={() => beginEditorAction({ type: "edit", id: viewId, name: viewSheet.name || "Unnamed Character" })}
                  >
                    Edit
                  </button>
                </>
              ) : (
                <>
                  <button className="ghost" onClick={() => void copyCharacterLink()}>Copy link</button>
                  <button className="primary" disabled={busy} title="A private copy in your account, to play or change" onClick={() => void copyToMine(viewSheet, viewSheet.name || "Unnamed Character")}>
                    Copy to my characters
                  </button>
                </>
              )}
            </>
          ) : null
        }
      />
      <section data-aos="fade-up" className="card cut-corner-padded">
        {viewSheet ? (
          <div className="stack review-layout">
            <div className="review-metrics">
              <div className="review-pill">
                <span>Credits</span>
                <strong>{viewSheet.credits ?? 0}</strong>
              </div>
              <div className="review-pill">
                <span>Cool Under Fire</span>
                <strong>{viewSheet.stress?.cuf ?? 0}</strong>
              </div>
              <div className="review-pill">
                <span>Speed</span>
                <strong>{stats ? stats.speed : "…"}</strong>
              </div>
              <div className="review-pill">
                <span>Capacity</span>
                <strong>{stats ? stats.capacity : "…"}</strong>
              </div>
              <div className="review-pill">
                <span>Weapons</span>
                <strong>{(viewSheet.weapons ?? []).length}</strong>
              </div>
              <div className="review-pill">
                <span>Protection</span>
                <strong>{equippedProtection}</strong>
              </div>
              <div className="review-pill">
                <span>Items</span>
                <strong>{(viewSheet.inventory ?? []).length}</strong>
              </div>
            </div>

            <CharacterSummaryCards sheet={viewSheet} skillLabelById={skillLabelById} />

            {viewSheet.background ? (
              <section className="review-card">
                <h3>Background</h3>
                <p className="muted pre-wrap">{viewSheet.background}</p>
              </section>
            ) : null}

            {viewSheet.notes ? (
              <section className="review-card">
                <h3>Notes</h3>
                <p className="muted pre-wrap">{viewSheet.notes}</p>
              </section>
            ) : null}
          </div>
        ) : viewError ? (
          <p className="error">{viewError}</p>
        ) : (
          <p className="muted">Loading character…</p>
        )}
      </section>
      {viewSheet ? <CheckRoller key={viewId} sheet={viewSheet} /> : null}
      {viewExportOpen && viewSheet ? (
        <Modal title="Export Character" onClose={() => setViewExportOpen(false)}>
          <div className="stack">
            <button
              className="ghost"
              onClick={() => {
                downloadCharacter(viewSheet);
                setViewExportOpen(false);
              }}
            >
              Export Whisperspace Character JSON
            </button>
            <button
              className="ghost"
              disabled={!skillsData}
              onClick={async () => {
                if (!skillsData) return;
                await openPrintPreview(viewSheet, stats?.speed ?? derivedStats.speed);
                setViewExportOpen(false);
              }}
            >
              Preview Print PDF
            </button>
            <button
              className="ghost"
              disabled={!skillsData}
              onClick={async () => {
                if (!skillsData) return;
                await downloadCharacterPdf(viewSheet);
                setViewExportOpen(false);
              }}
            >
              Export Print PDF
            </button>
          </div>
        </Modal>
      ) : null}
    </PageShell>
  );
}
