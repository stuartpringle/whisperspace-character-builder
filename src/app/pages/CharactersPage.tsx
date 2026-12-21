import { useDocumentTitle } from "../../ui/useDocumentTitle";
import { PageShell } from "../chrome/PageShell";
import { PageHeader } from "../../ui/PageHeader";
import { Modal } from "../../ui/Modal";
import { deleteCharacter } from "../../platform/characterApi";
import { type CharacterSortKey, type CharacterSummaryEntry } from "../../app/constants";
import { activeArmour } from "../../model/armour";
import type { BuilderApp } from "../useBuilderApp";
import { PREGENS_PATH } from "../paths";
import { alertDialog, confirmDialog } from "../../ui/dialogs";
import { Menu, type MenuHeading, type MenuItem } from "../../ui/Menu";
import { useState } from "react";
import type { CharacterSheet } from "../../model/character";
import { downloadCharacter } from "../../storage/transfer";
import { MoveButtons } from "../../ui/MoveButtons";
import { useCsvFile } from "../../ui/csvImport";
import { rulesSkillColumns } from "../../storage/characterCsv";
import { exportCharactersCsv, importCharactersCsv } from "../../storage/characterCsvActions";

/** My Characters: cloud characters (table or groups) and characters saved on this device. */
export function CharactersPage({ app }: { app: BuilderApp }) {
  const {
    user,
    setAuthDialogOpen,
    setAuthPostLoginAction,
    characterLimit,
    characterSummaries,
    characterSheetsById,
    characterListLoading,
    characterListError,
    setCharacterListError,
    characterVisibilitySavingId,
    characterSearch,
    setCharacterSearch,
    characterGroupFilter,
    setCharacterGroupFilter,
    characterTagsById,
    characterGroupDraft,
    setCharacterGroupDraft,
    groupsManagerOpen,
    setGroupsManagerOpen,
    draggingGroupName,
    setDraggingGroupName,
    groupDragOverName,
    setGroupDragOverName,
    setDraggedCharacterId,
    characterListViewMode,
    setCharacterListViewMode,
    copiedCharacterId,
    setCopiedCharacterId,
    groupRemovalTarget,
    setGroupRemovalTarget,
    groupRemovalBusy,
    syncCharacterViewModeQuery,
    availableCharacterGroups,
    sortedFilteredCharacters,
    characterGroupMembers,
    localSaveList,
    deleteLocalSave,
    removeLocalSave,
    saveCharacterCopy,
    moveCharacterGroup,
    renameCharacterGroup,
    characterSortKey,
    characterSortDirection,
    refreshCharacterList,
    addCharacterGroup,
    reorderCharacterGroups,
    handleGroupDrop,
    handleUngroupedDrop,
    confirmRemoveGroup,
    beginEditorAction,
    toggleSort,
    sortHeaderLabel,
    toggleCharacterVisibility,
    setCharacterGroup,
    duplicateCharacter,
    duplicatingCharacterId,
  } = app;
  useDocumentTitle("My Characters");



  const CHARACTER_COLUMNS: Array<[string, CharacterSortKey, string?]> = [
    ["Name", "name"],
    ["Last saved", "updatedAt"],
    ["Pts", "skillPoints", "Skill points"],
    ["Phy", "phys", "Physique"],
    ["Ref", "ref", "Reflex"],
    ["Soc", "soc", "Social"],
    ["Men", "ment", "Mental"],
    ["Weapon", "weapon"],
    ["Armour", "armour"],
  ];
  const renderCharacterTableHead = () => (
    <div className="character-table-head">
      {CHARACTER_COLUMNS.map(([label, key, full]) => (
        <button
          key={key}
          type="button"
          className="sort-button"
          title={full ? `Sort by ${full.toLowerCase()}` : `Sort by ${label.toLowerCase()}`}
          aria-label={`Sort by ${(full ?? label).toLowerCase()}${characterSortKey === key ? `, sorted ${characterSortDirection === "asc" ? "ascending" : "descending"}` : ""}`}
          onClick={() => toggleSort(key)}
        >
          {sortHeaderLabel(label, key)}
        </button>
      ))}
      <span aria-hidden="true" />
    </div>
  );
  /** "Dec 5, 11:15 PM"; the year only when it isn't this year. */
  const savedAt = (iso?: string) => {
    if (!iso) return "-";
    const date = new Date(iso);
    const thisYear = date.getFullYear() === new Date().getFullYear();
    return date.toLocaleString(undefined, { month: "short", day: "numeric", ...(thisYear ? {} : { year: "numeric" }), hour: "numeric", minute: "2-digit" });
  };

  const renderCharacterRow = (entry: CharacterSummaryEntry) => {
    const full = characterSheetsById[entry.id];
    const rowTags = characterTagsById[entry.id] ?? [];
    const shareUrl = `${window.location.origin}/character/${entry.id}`;
    const rowVisibility = entry.visibility === "public" ? "public" : "private";
    const visibilitySaving = characterVisibilitySavingId === entry.id;
    return (
      <div
        className="character-row"
        key={entry.id}
        draggable
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("text/character-id", entry.id);
          setDraggedCharacterId(entry.id);
        }}
        onDragEnd={() => setDraggedCharacterId(null)}
      >
        <span className="character-name-cell">
          <a className="character-name-link" href={shareUrl} title="Open the character sheet">
            {entry.name || "Unnamed Character"}
          </a>
          {visibilitySaving ? <span className="tag-chip">Saving…</span> : rowVisibility === "public" ? <span className="tag-chip" title="Anyone with the link can view it">Public</span> : null}
          {rowTags[0] && effectiveListViewMode !== "grouped" ? <span className="tag-chip" title="Group">{rowTags[0]}</span> : null}
          {copiedCharacterId === entry.id ? <span className="muted character-copied" role="status">Link copied</span> : null}
        </span>
        <span className="character-row-stats">
          <span data-label="Saved" title={entry.updatedAt ? new Date(entry.updatedAt).toLocaleString() : undefined}>{savedAt(entry.updatedAt)}</span>
          <span className="num" data-label="Pts">{full?.skillPoints ?? 0}</span>
          <span className="num" data-label="Phy">{full?.attributes?.phys ?? 0}</span>
          <span className="num" data-label="Ref">{full?.attributes?.ref ?? 0}</span>
          <span className="num" data-label="Soc">{full?.attributes?.soc ?? 0}</span>
          <span className="num" data-label="Men">{full?.attributes?.ment ?? 0}</span>
          <span data-label="Weapon">{full?.weapons?.[0]?.name ?? "-"}</span>
          <span data-label="Armour">{(full ? activeArmour(full)?.name : undefined) ?? "-"}</span>
        </span>
        <span className="character-row-actions">
          <button
            type="button"
            className="ghost"
            onClick={() => beginEditorAction({ type: "edit", id: entry.id, name: entry.name || "Unnamed Character" })}
          >
            Edit
          </button>
          <Menu
            label="⋯"
            ariaLabel={`More for ${entry.name || "Unnamed Character"}`}
            buttonClassName="ghost icon-button"
            align="end"
            disabled={duplicatingCharacterId === entry.id}
            items={[
              { label: "Open sheet", href: shareUrl },
              {
                label: "Copy link",
                hint: rowVisibility === "public" ? "Anyone with the link can view it" : "Private: only you can open it",
                onSelect: async () => {
                  try {
                    await navigator.clipboard?.writeText(shareUrl);
                    setCopiedCharacterId(entry.id);
                    window.setTimeout(() => setCopiedCharacterId((current) => (current === entry.id ? null : current)), 1800);
                  } catch {
                    setCharacterListError("Failed to copy link");
                  }
                },
              },
              { label: "Duplicate", onSelect: () => void duplicateCharacter(entry.id) },
              { label: "Share as pregen…", hint: "A ready-to-play copy others can use", onSelect: () => void app.navigate(`${PREGENS_PATH}?share=${encodeURIComponent(entry.id)}`) },
              {
                label: rowVisibility === "public" ? "Make private" : "Make public",
                hint: rowVisibility === "public" ? "Only you can open it" : "Anyone with the link can view it",
                disabled: visibilitySaving,
                onSelect: () => void toggleCharacterVisibility({ id: entry.id, visibility: rowVisibility, name: entry.name || "Unnamed Character" }),
              },
              ...(availableCharacterGroups.length
                ? ([
                    { heading: "Group" },
                    ...["", ...availableCharacterGroups].map((group) => ({
                      label: `${(rowTags[0] ?? "") === group ? "✓ " : ""}${group || "Ungrouped"}`,
                      onSelect: () => setCharacterGroup(entry.id, group),
                    })),
                  ] as Array<MenuItem | MenuHeading>)
                : []),
              {
                label: "Delete",
                danger: true,
                onSelect: async () => {
                  const ok = await confirmDialog({
                    title: `Delete ${entry.name || "this character"}?`,
                    message: "This can't be undone.",
                    confirmLabel: "Delete",
                    danger: true,
                  });
                  if (!ok) return;
                  try {
                    await deleteCharacter(entry.id);
                    await refreshCharacterList();
                  } catch {
                    setCharacterListError("Failed to delete character");
                  }
                },
              },
            ]}
          />
        </span>
      </div>
    );
  };


  // A device save goes to the account as a private character; the device copy then goes.
  const [uploadingLocalId, setUploadingLocalId] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ group: string; draft: string; error?: string } | null>(null);
  const [csvBusy, setCsvBusy] = useState("");
  const csvFile = useCsvFile((file) => {
    if (!app.skillsData) return;
    void importCharactersCsv(file, {
      skills: rulesSkillColumns(app.skillsData),
      catalog: { gear: app.shopGearData ?? app.gearData, feats: app.pickableFeats },
      mine: new Set(characterSummaries.map((c) => c.id)),
      slotsFree: Math.max(0, characterLimit - characterSummaries.length),
      progress: setCsvBusy,
    }).then((changed) => {
      if (changed) void app.refreshCharacterList();
    });
  });
  const saveLocalToAccount = async (entry: CharacterSheet) => {
    setUploadingLocalId(entry.id);
    const result = await saveCharacterCopy(entry, entry.name || "Unnamed Character");
    setUploadingLocalId(null);
    if ("error" in result) return void alertDialog({ title: "Couldn't save it to your account", message: result.error });
    removeLocalSave(entry.id);
  };

  const localSavesCard = localSaveList.length ? (
    <section data-aos="fade-up" className="card cut-corner-padded">
      <h3>Saved on this device</h3>
      <p className="muted">
        Kept in this browser only. Open one and save it to your account to keep it safe and use it elsewhere.
      </p>
      <div className="stack">
        {localSaveList.map((entry) => (
          <div key={entry.id} className="inline wrap local-save-row">
            <strong>{entry.name || "Unnamed Character"}</strong>
            <span className="muted">{entry.updatedAt ? new Date(entry.updatedAt).toLocaleString() : ""}</span>
            <span className="spacer" />
            <button
              className="ghost"
              onClick={() => beginEditorAction({ type: "local", id: entry.id, name: entry.name || "Unnamed Character" })}
            >
              Open
            </button>
            {user ? (
              <button className="ghost" disabled={uploadingLocalId === entry.id} onClick={() => void saveLocalToAccount(entry)}>
                {uploadingLocalId === entry.id ? "Saving…" : "Save to my account"}
              </button>
            ) : null}
            <button className="ghost" onClick={() => downloadCharacter(entry)}>
              Export
            </button>
            <button className="ghost danger" onClick={() => deleteLocalSave(entry)}>
              Delete
            </button>
          </div>
        ))}
      </div>
    </section>
  ) : null;
  if (!user) {
    return (
      <PageShell app={app}>
        <PageHeader title="My Characters" subtitle="Saved on this device" />
        {localSavesCard ?? (
          <section data-aos="fade-up" className="card cut-corner-padded">
            <p className="muted">No characters saved on this device yet.</p>
          </section>
        )}
        <section data-aos="fade-up" className="card cut-corner-padded">
          <p className="muted">Log in to save characters to your account and open them anywhere.</p>
          <div className="inline wrap">
            <button
              className="primary"
              onClick={() => {
                setAuthPostLoginAction("none");
                setAuthDialogOpen(true);
              }}
            >
              Log in / Sign up
            </button>
          </div>
        </section>
      </PageShell>
    );
  }
  const hasCustomGroups = availableCharacterGroups.length > 0;
  const effectiveListViewMode = hasCustomGroups ? characterListViewMode : "all";
  const ungroupedCharacters = sortedFilteredCharacters.filter((entry) => (characterTagsById[entry.id] ?? []).length === 0);
  const visibleGroups =
    characterGroupFilter === "all"
      ? availableCharacterGroups
      : availableCharacterGroups.filter((group) => group === characterGroupFilter);
  const removeGroupCharacterCount = groupRemovalTarget
    ? characterSummaries.filter((entry) => (characterTagsById[entry.id] ?? []).includes(groupRemovalTarget)).length
    : 0;
  const groupCountsByName = availableCharacterGroups.reduce<Record<string, number>>((acc, group) => {
    acc[group] = characterSummaries.filter((entry) => (characterTagsById[entry.id] ?? []).includes(group)).length;
    return acc;
  }, {});
  return (
    <PageShell app={app}>
      <PageHeader
        title="My Characters"
        subtitle={
          characterSummaries.length >= characterLimit
            ? `All ${characterLimit} slots used: delete a character to make room for a new one.`
            : `${characterSummaries.length} of ${characterLimit} slots used`
        }
        actions={
          <>
          {csvBusy ? <span className="muted" aria-live="polite">{csvBusy}</span> : null}
          <Menu
            label="CSV ▾"
            ariaLabel="Export or import characters as a spreadsheet"
            buttonClassName="ghost"
            align="end"
            disabled={Boolean(csvBusy)}
            items={[
              {
                label: `Export the ${sortedFilteredCharacters.length} shown`,
                hint: "A spreadsheet: one row per character",
                disabled: !sortedFilteredCharacters.length || !app.skillsData,
                onSelect: () => {
                  setCsvBusy("Exporting…");
                  void exportCharactersCsv(sortedFilteredCharacters.map((c) => c.id), characterSheetsById, rulesSkillColumns(app.skillsData), "characters").finally(() => setCsvBusy(""));
                },
              },
              { label: "Import…", hint: "Add characters, or update yours, from a spreadsheet", disabled: !app.skillsData, onSelect: csvFile.open },
            ]}
          />
          {csvFile.input}
          <button
            className="primary"
            onClick={() => beginEditorAction({ type: "add" })}
            disabled={characterSummaries.length >= characterLimit}
            title={characterSummaries.length >= characterLimit ? `All ${characterLimit} slots are used` : undefined}
          >
            New character
          </button>
          </>
        }
      />
      <section data-aos="fade-up" className="card cut-corner-padded">
        <div className="character-list-toolbar">
          <input
            type="search"
            value={characterSearch}
            onChange={(e) => setCharacterSearch(e.target.value)}
            placeholder="Search by name or group"
            aria-label="Search by name or group"
          />
          {hasCustomGroups ? (
            <select
              value={characterGroupFilter}
              onChange={(e) => setCharacterGroupFilter(e.target.value)}
              aria-label="Filter by group"
            >
              <option value="all">All groups</option>
              {availableCharacterGroups.map((group) => (
                <option key={group} value={group}>
                  {group}
                </option>
              ))}
            </select>
          ) : null}
          {hasCustomGroups ? (
            <button
              type="button"
              className="ghost"
              aria-pressed={effectiveListViewMode === "grouped"}
              onClick={() =>
                setCharacterListViewMode((current) => {
                  const next = current === "grouped" ? "all" : "grouped";
                  syncCharacterViewModeQuery(next);
                  return next;
                })
              }
            >
              {effectiveListViewMode === "grouped" ? "Show as one list" : "Show by group"}
            </button>
          ) : null}
          <button type="button" className="ghost" onClick={() => setGroupsManagerOpen(true)}>
            Groups…
          </button>
        </div>
        {characterListError ? <p className="error">{characterListError}</p> : null}
        {characterListLoading ? <p className="muted">Loading characters…</p> : null}
        {effectiveListViewMode === "all" ? (
          <div className="character-table">
            {renderCharacterTableHead()}
            {sortedFilteredCharacters.length > 0 ? (
              sortedFilteredCharacters.map((entry) => renderCharacterRow(entry))
            ) : (
              <p className="muted">
                {characterListLoading
                  ? ""
                  : characterSummaries.length === 0
                    ? "No characters saved to your account yet."
                    : characterGroupFilter === "all" ? "No characters match the current search." : "No characters in this group match."}
              </p>
            )}
          </div>
        ) : (
          <div className="character-group-sections">
            {visibleGroups.map((group) => (
              <div
                key={group}
                className="character-group-section"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => handleGroupDrop(event, group)}
              >
              <div className="character-group-section-head">
                <h3>{group}</h3>
                <div className="character-group-section-actions">
                  <span>{characterGroupMembers[group]?.length ?? 0}</span>
                </div>
              </div>
                <div className="character-table">
                  {renderCharacterTableHead()}
                  {(characterGroupMembers[group]?.length ?? 0) > 0 ? (
                    (characterGroupMembers[group] ?? []).map((entry) => renderCharacterRow(entry))
                  ) : (
                    <p className="muted">No characters in this group yet.</p>
                  )}
                </div>
              </div>
            ))}
            <div
              className="character-group-section"
              onDragOver={(event) => event.preventDefault()}
              onDrop={handleUngroupedDrop}
            >
              <div className="character-group-section-head">
                <h3>Ungrouped</h3>
                <div className="character-group-section-actions">
                  <span>{ungroupedCharacters.length}</span>
                </div>
              </div>
              <div className="character-table">
                {renderCharacterTableHead()}
                {ungroupedCharacters.length > 0 ? (
                ungroupedCharacters.map((entry) => renderCharacterRow(entry))
              ) : (
                <p className="muted">No ungrouped characters.</p>
              )}
              </div>
            </div>
            <p className="muted character-groups-drop-help">Drag and drop a character row to change its group.</p>
            {characterGroupFilter !== "all" && visibleGroups.length === 0 ? (
              <p className="muted">This group does not exist yet.</p>
            ) : null}
          </div>
        )}
      </section>
      {localSavesCard}
    {groupsManagerOpen ? (
        <Modal title="Groups" onClose={() => setGroupsManagerOpen(false)}>
          <div className="character-group-modal-add">
            <input
              value={characterGroupDraft}
              onChange={(e) => setCharacterGroupDraft(e.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                addCharacterGroup();
              }}
              placeholder="New group (NPCs, Campaign Alpha)"
              aria-label="New group name"
            />
            <button className="ghost" onClick={addCharacterGroup}>
              Add Group
            </button>
          </div>
          {availableCharacterGroups.length > 0 ? (
            <div className="character-group-manager-list">
              {availableCharacterGroups.map((group, index) => (
                <div
                  key={group}
                  className={`character-group-manager-row ${groupDragOverName === group ? "drag-over" : ""}`}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/group-name", group);
                    setDraggingGroupName(group);
                  }}
                  onDragEnd={() => {
                    setDraggingGroupName(null);
                    setGroupDragOverName(null);
                  }}
                  onDragOver={(event) => {
                    event.preventDefault();
                    setGroupDragOverName(group);
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    const from = event.dataTransfer.getData("text/group-name") || draggingGroupName;
                    if (from) reorderCharacterGroups(from, group);
                    setDraggingGroupName(null);
                    setGroupDragOverName(null);
                  }}
                >
                  {renaming?.group === group ? (
                    <form
                      className="character-group-manager-main inline wrap"
                      onSubmit={async (event) => {
                        event.preventDefault();
                        const problem = await renameCharacterGroup(group, renaming.draft);
                        if (problem) setRenaming({ ...renaming, error: problem });
                        else setRenaming(null);
                      }}
                    >
                      <input autoFocus value={renaming.draft} maxLength={40} aria-label={`New name for ${group}`} onChange={(e) => setRenaming({ group, draft: e.target.value })} />
                      <button type="submit" className="primary">Rename</button>
                      <button type="button" className="ghost" onClick={() => setRenaming(null)}>Cancel</button>
                      {renaming.error ? <span className="error">{renaming.error}</span> : null}
                    </form>
                  ) : (
                    <div className="character-group-manager-main">
                      <strong>{group}</strong>
                      <span className="muted">{groupCountsByName[group] ?? 0} character(s)</span>
                    </div>
                  )}
                  <span className="inline">
                    <MoveButtons label={group} index={index} count={availableCharacterGroups.length} onMove={(to) => moveCharacterGroup(group, to > index ? 1 : -1)} />
                    {renaming?.group === group ? null : (
                      <button className="ghost" onClick={() => setRenaming({ group, draft: group })} aria-label={`Rename group ${group}`}>
                        Rename
                      </button>
                    )}
                    <button
                      className="ghost danger"
                      onClick={() => setGroupRemovalTarget(group)}
                      aria-label={`Remove group ${group}`}
                    >
                      Remove
                    </button>
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted">No groups yet.</p>
          )}
          <p className="muted">Drag rows, or use ↑ and ↓, to order the groups.</p>
        </Modal>
      ) : null}
    {groupRemovalTarget ? (
        <Modal title="Remove Group" onClose={() => setGroupRemovalTarget(null)} closeDisabled={groupRemovalBusy}>
          <p className="muted">
            Remove group <strong>{groupRemovalTarget}</strong>?
          </p>
          <p className="muted">
            {removeGroupCharacterCount > 0
              ? `${removeGroupCharacterCount} character(s) currently in this group will become ungrouped.`
              : "No characters are currently in this group."}
          </p>
          <div className="inline wrap">
            <button className="ghost" onClick={() => setGroupRemovalTarget(null)} disabled={groupRemovalBusy}>
              Cancel
            </button>
            <button className="ghost danger" onClick={() => void confirmRemoveGroup()} disabled={groupRemovalBusy}>
              {groupRemovalBusy ? "Removing..." : "Remove Group"}
            </button>
          </div>
        </Modal>
      ) : null}
    </PageShell>
  );
}
