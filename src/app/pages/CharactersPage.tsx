import { useDocumentTitle } from "../../ui/useDocumentTitle";
import { AppHeader } from "../chrome/AppHeader";
import { AppFooter } from "../chrome/AppFooter";
import { UnsavedPrompt } from "../chrome/UnsavedPrompt";
import { AuthDialog } from "../chrome/AuthDialog";
import { Modal } from "../../ui/Modal";
import { deleteCharacter } from "../../platform/characterApi";
import { type CharacterSortKey, type CharacterSummaryEntry } from "../../app/constants";
import { activeArmour } from "../../model/armour";
import type { BuilderApp } from "../useBuilderApp";
import { confirmDialog } from "../../ui/dialogs";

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
    sortedSearchedCharacters,
    sortedFilteredCharacters,
    characterGroupMembers,
    localSaveList,
    deleteLocalSave,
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



  const CHARACTER_COLUMNS: Array<[string, CharacterSortKey]> = [
    ["Name", "name"],
    ["Last Saved", "updatedAt"],
    ["Skill Points", "skillPoints"],
    ["Phys", "phys"],
    ["Ref", "ref"],
    ["Soc", "soc"],
    ["Ment", "ment"],
    ["Weapon", "weapon"],
    ["Armour", "armour"],
  ];
  const renderCharacterTableHead = () => (
    <div className="character-table-head">
      {CHARACTER_COLUMNS.map(([label, key]) => (
        <button key={key} className="ghost" onClick={() => toggleSort(key)}>
          {sortHeaderLabel(label, key)}
        </button>
      ))}
      <span>Actions</span>
    </div>
  );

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
        <a className="character-name-link" href={shareUrl}>
          {entry.name || "Unnamed Character"}
        </a>
        <span data-label="Last saved">{entry.updatedAt ? new Date(entry.updatedAt).toLocaleString() : "-"}</span>
        <span className="num" data-label="Skill points">{full?.skillPoints ?? 0}</span>
        <span className="num" data-label="Phys">{full?.attributes?.phys ?? 0}</span>
        <span className="num" data-label="Ref">{full?.attributes?.ref ?? 0}</span>
        <span className="num" data-label="Soc">{full?.attributes?.soc ?? 0}</span>
        <span className="num" data-label="Ment">{full?.attributes?.ment ?? 0}</span>
        <span data-label="Weapon">{full?.weapons?.[0]?.name ?? "-"}</span>
        <span data-label="Armour">{(full ? activeArmour(full)?.name : undefined) ?? "-"}</span>
        <div className="inline character-row-actions">
          <div className="character-row-groups">
            {availableCharacterGroups.length > 0 ? (
              <select
                aria-label={`Group for ${entry.name || "Unnamed Character"}`}
                value={rowTags[0] ?? ""}
                onChange={(e) => setCharacterGroup(entry.id, e.target.value)}
              >
                <option value="">Ungrouped</option>
                {availableCharacterGroups.map((group) => (
                  <option key={group} value={group}>
                    {group}
                  </option>
                ))}
              </select>
            ) : null}
          </div>
          <div className="switch-wrap visibility-toggle" aria-label="Character visibility">
            <label className="switch">
              <input
                type="checkbox"
                checked={rowVisibility === "public"}
                onChange={() =>
                  void toggleCharacterVisibility({
                    id: entry.id,
                    visibility: rowVisibility,
                    name: entry.name || "Unnamed Character",
                  })
                }
                disabled={visibilitySaving}
              />
              <span className="slider round" />
            </label>
            <span className="mode-active visibility-state">
              {visibilitySaving ? "Saving..." : rowVisibility === "public" ? "Public" : "Private"}
            </span>
          </div>
          <span className="copy-link-wrap">
            <button
              className="ghost"
              onClick={async () => {
                try {
                  await navigator.clipboard?.writeText(shareUrl);
                  setCopiedCharacterId(entry.id);
                  window.setTimeout(() => setCopiedCharacterId((current) => (current === entry.id ? null : current)), 1400);
                } catch {
                  setCharacterListError("Failed to copy link");
                }
              }}
            >
              {"Copy\u00A0Link"}
            </button>
            {copiedCharacterId === entry.id ? <span className="copy-link-tooltip">Copied</span> : null}
          </span>
          <button
            className="ghost"
            onClick={() =>
              beginEditorAction({
                type: "edit",
                id: entry.id,
                name: entry.name || "Unnamed Character",
              })
            }
          >
            Edit
          </button>
          <button
            className="ghost"
            disabled={duplicatingCharacterId === entry.id}
            onClick={() => void duplicateCharacter(entry.id)}
          >
            {duplicatingCharacterId === entry.id ? "Copying…" : "Duplicate"}
          </button>
          <button
            className="ghost danger"
            onClick={async () => {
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
            }}
          >
            Delete
          </button>
        </div>
      </div>
    );
  };


  const localSavesCard = localSaveList.length ? (
    <section className="card cut-corner-padded">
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
      <div className="app">
        {<AppHeader app={app} title={"My Characters"} subtitle={"Saved on this device"} />}
        {localSavesCard ?? (
          <section className="card cut-corner-padded">
            <p className="muted">No characters saved on this device yet.</p>
          </section>
        )}
        <section className="card cut-corner-padded">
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
        {<AppFooter app={app} />}
        {<UnsavedPrompt app={app} />}
        {<AuthDialog app={app} />}
      </div>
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
    <div className="app">
      {<AppHeader app={app} title={"My Characters"} subtitle={`${characterSummaries.length} / ${characterLimit} slots used`} />}
      <section className="card cut-corner-padded">
        <div className="character-list-toolbar">
          <button
            className="primary"
            onClick={() => beginEditorAction({ type: "add" })}
            disabled={!user}
          >
            New Character
          </button>
          <input
            value={characterSearch}
            onChange={(e) => setCharacterSearch(e.target.value)}
            placeholder="Search by name or group"
          />
          {hasCustomGroups ? (
            <select
              value={characterGroupFilter}
              onChange={(e) => setCharacterGroupFilter(e.target.value)}
              aria-label="Filter by group"
            >
              <option value="all">All Groups</option>
              {availableCharacterGroups.map((group) => (
                <option key={group} value={group}>
                  {group}
                </option>
              ))}
            </select>
          ) : (
            <div />
          )}
          <button className="ghost" onClick={() => setGroupsManagerOpen(true)}>
            Groups
          </button>
        </div>
      </section>
      <section className="card cut-corner-padded">
        {characterListError ? <p className="error">{characterListError}</p> : null}
        {characterListLoading ? <p className="muted">Loading characters...</p> : null}
        {effectiveListViewMode === "all" ? (
          <div className="character-table">
            {renderCharacterTableHead()}
            {sortedSearchedCharacters.length > 0 ? (
              sortedSearchedCharacters.map((entry) => renderCharacterRow(entry))
            ) : (
              <p className="muted">
                {characterListLoading
                  ? ""
                  : characterSummaries.length === 0
                    ? "No characters saved to your account yet."
                    : "No characters match the current search."}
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
        {hasCustomGroups ? (
          <div className="character-view-toggle-wrap">
            <button
              className="ghost"
              onClick={() =>
                setCharacterListViewMode((current) => {
                  const next = current === "grouped" ? "all" : "grouped";
                  syncCharacterViewModeQuery(next);
                  return next;
                })
              }
            >
              {effectiveListViewMode === "grouped" ? "View All" : "View Grouped"}
            </button>
          </div>
        ) : null}
      </section>
      {localSavesCard}
      {<AppFooter app={app} />}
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
              placeholder="New group (npc, campaign-alpha)"
              aria-label="New group name"
            />
            <button className="ghost" onClick={addCharacterGroup}>
              Add Group
            </button>
          </div>
          {availableCharacterGroups.length > 0 ? (
            <div className="character-group-manager-list">
              {availableCharacterGroups.map((group) => (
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
                  <div className="character-group-manager-main">
                    <strong>{group}</strong>
                    <span className="muted">{groupCountsByName[group] ?? 0} character(s)</span>
                  </div>
                  <button
                    className="ghost danger"
                    onClick={() => setGroupRemovalTarget(group)}
                    aria-label={`Remove group ${group}`}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted">No groups yet.</p>
          )}
          <p className="muted">Drag rows to reorder group display.</p>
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
    {<UnsavedPrompt app={app} />}
    </div>
  );
}
