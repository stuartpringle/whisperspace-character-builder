import { GameplayEffectEditor } from "../../ui/GameplayEffectEditor";
import { type GearType } from "../../model/gearCatalog";
import type { BuilderApp } from "../useBuilderApp";

/** Equipment: weapons, armour and items, bought from the catalog or added by hand. */
export function EquipmentStep({ app }: { app: BuilderApp }) {
  const {
    sheet,
    setCreditsModalOpen,
    gearData,
    gearStatus,
    gearError,
    gearPickType,
    setGearPickType,
    gearAcquisitionMode,
    setGearAcquisitionMode,
    gearActionError,
    setGearActionError,
    gearPickName,
    setGearPickName,
    gearSearch,
    setGearSearch,
    customGearType,
    setCustomGearType,
    weaponPickId,
    setWeaponPickId,
    weaponSearch,
    setWeaponSearch,
    armourPickId,
    setArmourPickId,
    armourSearch,
    setArmourSearch,
    draggingInventoryIndex,
    setDraggingInventoryIndex,
    draggingWeaponIndex,
    setDraggingWeaponIndex,
    inventoryDragOverIndex,
    setInventoryDragOverIndex,
    weaponDragOverIndex,
    setWeaponDragOverIndex,
    inventoryExpanded,
    setInventoryExpanded,
    weaponExpanded,
    setWeaponExpanded,
    armourExpanded,
    setArmourExpanded,
    weaponDragReorderAt,
    inventoryDragReorderAt,
    skillLabelById,
    gameplayTargets,
    gameplayLabel,
    armourCollection,
    activeArmour,
    gearTotals,
    canAffordCost,
    unitCost,
    inventoryRowKey,
    weaponRowKey,
    updateInventoryItem,
    removeInventoryItem,
    adjustInventoryQuantity,
    reorderInventory,
    buildGearOptions,
    buildWeaponOptions,
    buildArmourOptions,
    selectedWeaponEntry,
    selectedArmourEntry,
    selectedGearEntry,
    openCatalogPreview,
    purchasePreview,
    addSelectedGear,
    addCustomGear,
    addSelectedWeapon,
    getWeaponAmmoCap,
    isWeaponAmmoEditable,
    updateWeapon,
    removeWeapon,
    setInventoryGameplayEffects,
    setWeaponGameplayEffects,
    setEquippedArmourById,
    updateArmourById,
    removeArmourById,
    setArmourGameplayEffectsById,
    reorderWeapons,
    isInteractiveDragTarget,
    nudgeWeaponAmmo,
    isWeaponEquipped,
    toggleWeaponEquip,
    reloadWeaponAmmo,
    equipArmour,
    resolveWeaponKeywordTooltip,
    filteredInventoryRows,
    filteredWeaponRows,
    filteredArmourRows,
  } = app;
  return (
    <div className="stack">
      {gearStatus === "loading" ? (
        <p className="muted">Loading gear catalogs from the Rules API...</p>
      ) : null}
      {gearStatus === "error" ? <p className="error">{gearError}</p> : null}
      {gearStatus === "ready" && gearData ? (
        <>
          <div className="gear-summary gear-economy">
            <span>Total Bulk: {gearTotals.bulk}</span>
            <div className="inline wrap">
              <span>Credits: {sheet.credits ?? 0}</span>
              <button className="ghost" onClick={() => setCreditsModalOpen(true)}>
                Add/Remove
              </button>
            </div>
            <div className="gear-mode-toggle switch-wrap" aria-label="Gear mode">
              <span className={gearAcquisitionMode === "acquire" ? "mode-active" : "muted"}>Acquire</span>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={gearAcquisitionMode === "buy"}
                  onChange={(e) => {
                    setGearAcquisitionMode(e.target.checked ? "buy" : "acquire");
                    setGearActionError("");
                  }}
                />
                <span className="slider round" />
              </label>
              <span className={gearAcquisitionMode === "buy" ? "mode-active" : "muted"}>Buy</span>
            </div>
          </div>
          {gearActionError ? <p className="error">{gearActionError}</p> : null}

          <div className="gear-arsenal">
            <div className="gear-section stack">
              <h3>Weapons</h3>
              <div className="gear-picker">
                <div>
                  <label>Search Weapons</label>
                  <input aria-label="Search Weapons"
                    value={weaponSearch}
                    onChange={(e) => {
                      const next = e.target.value;
                      setWeaponSearch(next);
                      const options = buildWeaponOptions(next);
                      if (!options.find((opt) => opt.key === weaponPickId)) {
                        setWeaponPickId(options[0]?.key ?? "");
                      }
                    }}
                    placeholder="Search weapons"
                  />
                </div>
                <div>
                  <label>Weapon Catalog</label>
                  <select aria-label="Weapon Catalog" value={weaponPickId} onChange={(e) => setWeaponPickId(e.target.value)}>
                    {buildWeaponOptions(weaponSearch).map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="gear-actions">
                  <label aria-hidden="true">&nbsp;</label>
                  <div className="inline wrap catalog-actions">
                    <button
                      className="ghost"
                      onClick={() => openCatalogPreview("weapon")}
                      disabled={!selectedWeaponEntry}
                    >
                      Preview
                    </button>
                    <button
                      className="ghost"
                      onClick={addSelectedWeapon}
                      disabled={
                        gearAcquisitionMode === "buy" &&
                        !purchasePreview(selectedWeaponEntry?.cost).affordable
                      }
                    >
                      {gearAcquisitionMode === "buy"
                        ? "Buy Weapon"
                        : "Add Weapon"}
                    </button>
                  </div>
                </div>
              </div>
              {filteredWeaponRows.length === 0 ? (
                <p className="muted">
                  {(sheet.weapons ?? []).length === 0
                    ? "No weapons equipped."
                    : "No weapons match your search."}
                </p>
              ) : (
                <div className="gear-list">
                  <div className="gear-row gear-row-header weapon-row">
                    <span>Name</span>
                    <span>Skill</span>
                    <span>Use DC</span>
                    <span>Damage</span>
                    <span>Range</span>
                    <span>Dmg Type</span>
                    <span>Ammo</span>
                    <span>Keywords</span>
                    <span>Actions</span>
                  </div>
                  {filteredWeaponRows.map(({ weapon, index: weaponIndex }) => {
                    const key = weaponRowKey(weapon, weaponIndex);
                    const expanded = Boolean(weaponExpanded[key]);
                    const ammoEditable = isWeaponAmmoEditable(weapon);
                    const ammoCap = getWeaponAmmoCap(weapon);
                    const equipped = isWeaponEquipped(weapon);
                    return (
                      <div
                        className={`gear-card cut-corner-padded ${expanded ? "expanded" : "collapsed"}${
                          draggingWeaponIndex === weaponIndex ? " dragging" : ""
                        }${weaponDragOverIndex === weaponIndex ? " drag-over" : ""}`}
                        key={key}
                        onDragOver={(event) => {
                          event.preventDefault();
                          event.dataTransfer.dropEffect = "move";
                          // getData() is empty during dragover in browsers, so track the dragged row in state.
                          const from = draggingWeaponIndex;
                          if (from === null) return;
                          const now = Date.now();
                          if (
                            from !== weaponIndex &&
                            weaponDragOverIndex !== weaponIndex &&
                            now - weaponDragReorderAt.current > 80
                          ) {
                            reorderWeapons(from, weaponIndex);
                            setDraggingWeaponIndex(weaponIndex);
                            weaponDragReorderAt.current = now;
                          }
                          setWeaponDragOverIndex(weaponIndex);
                        }}
                        onDragLeave={() => setWeaponDragOverIndex(null)}
                        onDrop={(event) => {
                          event.preventDefault();
                          setDraggingWeaponIndex(null);
                          setWeaponDragOverIndex(null);
                        }}
                      >
                        <div
                          className="gear-row gear-row-interactive weapon-row"
                          draggable
                          onDragStart={(event) => {
                            if (isInteractiveDragTarget(event.target)) {
                              event.preventDefault();
                              return;
                            }
                            event.dataTransfer.effectAllowed = "move";
                            event.dataTransfer.setData("text/plain", String(weaponIndex));
                            setDraggingWeaponIndex(weaponIndex);
                          }}
                          onDragEnd={() => {
                            setDraggingWeaponIndex(null);
                            setWeaponDragOverIndex(null);
                          }}
                          onClick={(event) => {
                            const target = event.target as HTMLElement;
                            if (target.closest("[data-no-expand='true']")) return;
                            setWeaponExpanded((prev) => ({ ...prev, [key]: !expanded }));
                          }}
                        >
                          <span>{weapon.name || "Unnamed"}</span>
                          <span>{skillLabelById[weapon.skillId ?? ""] ?? weapon.skillId ?? "-"}</span>
                          <span>{weapon.useDC ?? 0}</span>
                          <span>{weapon.damage ?? 0}</span>
                          <span>{weapon.range ?? "-"}</span>
                          <span>{weapon.damageType || "-"}</span>
                          {ammoEditable ? (
                            <div className="inline row-controls" data-no-expand="true">
                              <button className="ghost" onClick={() => nudgeWeaponAmmo(weaponIndex, -1)}>
                                -
                              </button>
                              <span>{weapon.ammo ?? 0}</span>
                              <button
                                className="ghost icon-only"
                                onClick={() => reloadWeaponAmmo(weaponIndex)}
                                title="Reload"
                                aria-label="Reload"
                              >
                                <svg viewBox="0 0 24 24" aria-hidden="true">
                                  <path
                                    d="M20 12a8 8 0 1 1-2.4-5.7"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                  />
                                  <path d="M20 4v5h-5" fill="none" stroke="currentColor" strokeWidth="2" />
                                </svg>
                              </button>
                            </div>
                          ) : (
                            <span>-</span>
                          )}
                          <div className="weapon-keywords-inline" data-no-expand="true">
                            {(weapon.keywords ?? []).length ? (weapon.keywords ?? []).map((keyword) => (
                              <button
                                type="button"
                                key={keyword}
                                className="keyword-chip"
                                title={resolveWeaponKeywordTooltip(keyword)}
                                aria-label={`${keyword}: ${resolveWeaponKeywordTooltip(keyword)}`}
                              >
                                {keyword}
                              </button>
                            )) : (
                              <span>-</span>
                            )}
                          </div>
                          <div className="inline row-controls" data-no-expand="true">
                            <button
                              className={`${equipped ? "primary" : "ghost"} weapon-action-btn`}
                              onClick={() => toggleWeaponEquip(weaponIndex)}
                            >
                              {equipped ? "Unequip" : "Equip"}
                            </button>
                            <button
                              className="ghost danger weapon-action-btn"
                              title={
                                gearAcquisitionMode === "buy"
                                  ? `Sell (${unitCost(weapon.cost)} credits)`
                                  : "Remove"
                              }
                              onClick={() =>
                                removeWeapon(weaponIndex, { sell: gearAcquisitionMode === "buy" })
                              }
                            >
                              {gearAcquisitionMode === "buy"
                                ? `Sell (${unitCost(weapon.cost)} credits)`
                                : "Remove"}
                            </button>
                          </div>
                        </div>
                        {expanded ? (
                          <div className="gear-expand">
                            <div className="grid three">
                              <div>
                                <label>Name</label>
                                <input aria-label="Name"
                                  value={weapon.name ?? ""}
                                  onChange={(e) => updateWeapon(weaponIndex, { name: e.target.value })}
                                />
                              </div>
                              <div>
                                <label>Skill</label>
                                <select aria-label="Skill"
                                  value={weapon.skillId ?? ""}
                                  onChange={(e) => updateWeapon(weaponIndex, { skillId: e.target.value })}
                                >
                                  <option value="">Unspecified</option>
                                  {Object.entries(skillLabelById)
                                    .sort((a, b) => a[1].localeCompare(b[1]))
                                    .map(([id, label]) => (
                                      <option key={id} value={id}>
                                        {label}
                                      </option>
                                    ))}
                                </select>
                              </div>
                              <div>
                                <label>Use DC</label>
                                <input aria-label="Use DC"
                                  type="number"
                                  min={0}
                                  value={weapon.useDC ?? 0}
                                  onChange={(e) =>
                                    updateWeapon(weaponIndex, { useDC: Number(e.target.value) || 0 })
                                  }
                                />
                              </div>
                              <div>
                                <label>Damage</label>
                                <input aria-label="Damage"
                                  type="number"
                                  min={0}
                                  value={weapon.damage ?? 0}
                                  onChange={(e) =>
                                    updateWeapon(weaponIndex, { damage: Number(e.target.value) || 0 })
                                  }
                                />
                              </div>
                              <div>
                                <label>Range</label>
                                <input aria-label="Range"
                                  value={weapon.range ?? ""}
                                  onChange={(e) => updateWeapon(weaponIndex, { range: e.target.value })}
                                />
                              </div>
                              <div>
                                <label>Damage Type</label>
                                <input aria-label="Damage Type"
                                  value={weapon.damageType ?? ""}
                                  onChange={(e) => updateWeapon(weaponIndex, { damageType: e.target.value })}
                                  placeholder="Ballistic / Blade / Energy / Explosive"
                                />
                              </div>
                              <div>
                                <label>Ammo</label>
                                {ammoEditable ? (
                                  <input
                                    aria-label="Ammo"
                                    type="number"
                                    min={0}
                                    max={typeof ammoCap === "number" ? ammoCap : undefined}
                                    value={weapon.ammo ?? 0}
                                    onChange={(e) =>
                                      updateWeapon(weaponIndex, { ammo: Number(e.target.value) || 0 })
                                    }
                                  />
                                ) : (
                                  <input type="text" value="-" readOnly />
                                )}
                              </div>
                              <div>
                                <label>Bulk</label>
                                <input aria-label="Bulk"
                                  type="number"
                                  min={0}
                                  value={weapon.bulk ?? 0}
                                  onChange={(e) =>
                                    updateWeapon(weaponIndex, { bulk: Number(e.target.value) || 0 })
                                  }
                                />
                              </div>
                              <div>
                                <label>Cost</label>
                                <input aria-label="Cost"
                                  type="number"
                                  min={0}
                                  value={weapon.cost ?? 0}
                                  onChange={(e) =>
                                    updateWeapon(weaponIndex, { cost: Number(e.target.value) || 0 })
                                  }
                                />
                              </div>
                              <div>
                                <label>Req</label>
                                <input aria-label="Req"
                                  value={weapon.req ?? ""}
                                  onChange={(e) => updateWeapon(weaponIndex, { req: e.target.value })}
                                />
                              </div>
                            </div>
                            <GameplayEffectEditor
                              effects={weapon.gameplayEffects}
                              onChange={(next) => setWeaponGameplayEffects(weaponIndex, next)}
                              targets={gameplayTargets}
                              labelFor={gameplayLabel}
                            />
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="gear-section stack">
              <h3>Armour</h3>
              <div className="gear-picker">
                <div>
                  <label>Search Armour</label>
                  <input aria-label="Search Armour"
                    value={armourSearch}
                    onChange={(e) => {
                      const next = e.target.value;
                      setArmourSearch(next);
                      const options = buildArmourOptions(next);
                      if (!options.find((opt) => opt.key === armourPickId)) {
                        setArmourPickId(options[0]?.key ?? "");
                      }
                    }}
                    placeholder="Search armour"
                  />
                </div>
                <div>
                  <label>Armour Catalog</label>
                  <select aria-label="Armour Catalog" value={armourPickId} onChange={(e) => setArmourPickId(e.target.value)}>
                    {buildArmourOptions(armourSearch).map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="gear-actions">
                  <label aria-hidden="true">&nbsp;</label>
                  <div className="inline wrap catalog-actions">
                    <button
                      className="ghost"
                      onClick={() => openCatalogPreview("armour")}
                      disabled={!selectedArmourEntry}
                    >
                      Preview
                    </button>
                    <button
                      className="ghost"
                      onClick={equipArmour}
                      disabled={
                        gearAcquisitionMode === "buy" &&
                        !purchasePreview(selectedArmourEntry?.cost).affordable
                      }
                    >
                      {gearAcquisitionMode === "buy"
                        ? "Buy Armour"
                        : "Add Armour"}
                    </button>
                  </div>
                </div>
              </div>
              {filteredArmourRows.length === 0 ? (
                <p className="muted">
                  {(armourCollection ?? []).length === 0
                    ? "No armour equipped."
                    : "No armour matches your search."}
                </p>
              ) : (
                <div className="gear-list">
                  <div className="gear-row gear-row-header armour-row">
                    <span>Name</span>
                    <span>Protection</span>
                    <span>Bulk</span>
                    <span>Cost</span>
                    <span>Actions</span>
                  </div>
                  {filteredArmourRows.map(({ armor, key }) => {
                    const expanded = Boolean(armourExpanded[key]);
                    const isEquipped =
                      sheet.equippedArmourId === armor.id ||
                      (!sheet.equippedArmourId && activeArmour?.id === armor.id);
                    return (
                      <div
                        key={key}
                        className={`gear-card cut-corner-padded ${expanded ? "expanded" : "collapsed"}${
                          isEquipped ? " equipped" : ""
                        }`}
                        onClick={() =>
                          setArmourExpanded((prev) => ({ ...prev, [key]: !expanded }))
                        }
                      >
                        <div className="gear-row armour-row gear-row-interactive">
                          <span>{armor.name || "Armour"}</span>
                          <span>{armor.protection ?? 0}</span>
                          <span>{armor.bulk ?? 0}</span>
                          <span>{armor.cost ?? 0}</span>
                          <div className="row-controls" data-no-expand="true">
                            <button
                              className={`${isEquipped ? "primary" : "ghost"} armour-action-btn`}
                              onClick={(event) => {
                                event.stopPropagation();
                                setEquippedArmourById(armor.id);
                              }}
                            >
                              {isEquipped ? "Equipped" : "Equip"}
                            </button>
                            <button
                              className="ghost danger armour-action-btn"
                              title={
                                gearAcquisitionMode === "buy"
                                  ? `Sell (${unitCost(armor.cost)} credits)`
                                  : "Remove"
                              }
                              onClick={(event) => {
                                event.stopPropagation();
                                removeArmourById(armor.id, { sell: gearAcquisitionMode === "buy" });
                              }}
                            >
                              {gearAcquisitionMode === "buy"
                                ? `Sell (${unitCost(armor.cost)} credits)`
                                : "Remove"}
                            </button>
                          </div>
                        </div>
                        {expanded ? (
                          <div className="gear-expand" onClick={(event) => event.stopPropagation()}>
                            <div className="grid three">
                              <div>
                                <label>Name</label>
                                <input aria-label="Name"
                                  value={armor.name ?? ""}
                                  onChange={(e) => updateArmourById(armor.id, { name: e.target.value })}
                                />
                              </div>
                              <div>
                                <label>Protection</label>
                                <input aria-label="Protection"
                                  type="number"
                                  min={0}
                                  value={armor.protection ?? 0}
                                  onChange={(e) =>
                                    updateArmourById(armor.id, {
                                      protection: Number(e.target.value) || 0,
                                    })
                                  }
                                />
                              </div>
                              <div>
                                <label>Bulk</label>
                                <input aria-label="Bulk"
                                  type="number"
                                  min={0}
                                  value={armor.bulk ?? 0}
                                  onChange={(e) =>
                                    updateArmourById(armor.id, { bulk: Number(e.target.value) || 0 })
                                  }
                                />
                              </div>
                              <div>
                                <label>Durability</label>
                                <input aria-label="Durability"
                                  type="number"
                                  min={0}
                                  value={armor.durability?.current ?? 0}
                                  onChange={(e) =>
                                    updateArmourById(armor.id, {
                                      durability: {
                                        current: Number(e.target.value) || 0,
                                        max: armor.durability?.max ?? 0,
                                      },
                                    })
                                  }
                                />
                              </div>
                              <div>
                                <label>Durability (max)</label>
                                <input aria-label="Durability (max)"
                                  type="number"
                                  min={0}
                                  value={armor.durability?.max ?? 0}
                                  onChange={(e) =>
                                    updateArmourById(armor.id, {
                                      durability: {
                                        current: armor.durability?.current ?? 0,
                                        max: Number(e.target.value) || 0,
                                      },
                                    })
                                  }
                                />
                              </div>
                              <div>
                                <label>Cost</label>
                                <input aria-label="Cost"
                                  type="number"
                                  min={0}
                                  value={armor.cost ?? 0}
                                  onChange={(e) =>
                                    updateArmourById(armor.id, { cost: Number(e.target.value) || 0 })
                                  }
                                />
                              </div>
                              <div>
                                <label>Req</label>
                                <input aria-label="Req"
                                  value={armor.req ?? ""}
                                  onChange={(e) => updateArmourById(armor.id, { req: e.target.value })}
                                />
                              </div>
                              <div className="span-2">
                                <label>Special</label>
                                <textarea aria-label="Special"
                                  value={armor.special ?? ""}
                                  onChange={(e) =>
                                    updateArmourById(armor.id, { special: e.target.value })
                                  }
                                />
                              </div>
                            </div>
                            <GameplayEffectEditor
                              effects={armor.gameplayEffects}
                              onChange={(next) => setArmourGameplayEffectsById(armor.id, next)}
                              targets={gameplayTargets}
                              labelFor={gameplayLabel}
                            />
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="gear-section stack">
              <h3>Items</h3>
              <div className="gear-picker">
                <div>
                  <label>Gear Type</label>
                  <select aria-label="Gear Type"
                    value={gearPickType}
                    onChange={(e) => {
                      const nextType = e.target.value as GearType;
                      setGearPickType(nextType);
                      const options = buildGearOptions(nextType, gearSearch);
                      setGearPickName(options[0]?.key ?? "");
                    }}
                  >
                    <option value="item">Item</option>
                    <option value="cyberware">Cyberware</option>
                    <option value="narcotics">Narcotics</option>
                    <option value="hacker_gear">Hacker Gear</option>
                  </select>
                </div>
                <div>
                  <label>Catalog</label>
                  <select aria-label="Catalog" value={gearPickName} onChange={(e) => setGearPickName(e.target.value)}>
                    {buildGearOptions(gearPickType, gearSearch).map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="gear-actions">
                  <label aria-hidden="true">&nbsp;</label>
                  <div className="inline wrap catalog-actions">
                    <button
                      className="ghost"
                      onClick={() => openCatalogPreview("gear")}
                      disabled={!selectedGearEntry}
                    >
                      Preview
                    </button>
                    <button
                      className="ghost"
                      onClick={addSelectedGear}
                      disabled={
                        gearAcquisitionMode === "buy" &&
                        !purchasePreview(selectedGearEntry?.cost).affordable
                      }
                    >
                      {gearAcquisitionMode === "buy"
                        ? "Buy Gear"
                        : "Add Gear"}
                    </button>
                  </div>
                </div>
              </div>
              <div className="gear-tools">
                <div>
                  <label>Search Catalog</label>
                  <input aria-label="Search Catalog"
                    value={gearSearch}
                    onChange={(e) => {
                      const next = e.target.value;
                      setGearSearch(next);
                      const options = buildGearOptions(gearPickType, next);
                      if (!options.find((opt) => opt.key === gearPickName)) {
                        setGearPickName(options[0]?.key ?? "");
                      }
                    }}
                    placeholder="Search gear"
                  />
                </div>
                <div>
                  <label>Custom Gear Type</label>
                  <select aria-label="Custom Gear Type"
                    value={customGearType}
                    onChange={(e) => setCustomGearType(e.target.value as GearType)}
                  >
                    <option value="item">Item</option>
                    <option value="cyberware">Cyberware</option>
                    <option value="narcotics">Narcotics</option>
                    <option value="hacker_gear">Hacker Gear</option>
                  </select>
                </div>
                <div className="gear-actions">
                  <label aria-hidden="true">&nbsp;</label>
                  <button className="ghost" onClick={addCustomGear}>
                    Add Custom
                  </button>
                </div>
              </div>
              {filteredInventoryRows.length === 0 ? (
                <p className="muted">
                  {(sheet.inventory ?? []).length === 0
                    ? "No inventory items yet."
                    : "No inventory items match your search."}
                </p>
              ) : (
                <div className="gear-list">
                  <div className="gear-row gear-row-header">
                    <span>Name</span>
                    <span>Type</span>
                    <span>Bulk</span>
                    <span>Quantity</span>
                    <span>Uses</span>
                    <span>Cost</span>
                    <span>Actions</span>
                  </div>
                  {filteredInventoryRows.map(({ gear, index: inventoryIndex }) => {
                    const key = inventoryRowKey(gear, inventoryIndex);
                    const expanded = Boolean(inventoryExpanded[key]);
                    return (
                      <div
                        className={`gear-card cut-corner-padded ${expanded ? "expanded" : "collapsed"}${
                          draggingInventoryIndex === inventoryIndex ? " dragging" : ""
                        }${inventoryDragOverIndex === inventoryIndex ? " drag-over" : ""}`}
                        key={key}
                        onDragOver={(event) => {
                          event.preventDefault();
                          event.dataTransfer.dropEffect = "move";
                          // getData() is empty during dragover in browsers, so track the dragged row in state.
                          const from = draggingInventoryIndex;
                          if (from === null) return;
                          const now = Date.now();
                          if (
                            from !== inventoryIndex &&
                            inventoryDragOverIndex !== inventoryIndex &&
                            now - inventoryDragReorderAt.current > 80
                          ) {
                            reorderInventory(from, inventoryIndex);
                            setDraggingInventoryIndex(inventoryIndex);
                            inventoryDragReorderAt.current = now;
                          }
                          setInventoryDragOverIndex(inventoryIndex);
                        }}
                        onDragLeave={() => setInventoryDragOverIndex(null)}
                        onDrop={(event) => {
                          event.preventDefault();
                          setDraggingInventoryIndex(null);
                          setInventoryDragOverIndex(null);
                        }}
                      >
                        <div
                          className="gear-row gear-row-interactive"
                          draggable
                          onDragStart={(event) => {
                            if (isInteractiveDragTarget(event.target)) {
                              event.preventDefault();
                              return;
                            }
                            event.dataTransfer.effectAllowed = "move";
                            event.dataTransfer.setData("text/plain", String(inventoryIndex));
                            setDraggingInventoryIndex(inventoryIndex);
                          }}
                          onDragEnd={() => {
                            setDraggingInventoryIndex(null);
                            setInventoryDragOverIndex(null);
                          }}
                          onClick={(event) => {
                            const target = event.target as HTMLElement;
                            if (target.closest("[data-no-expand='true']")) return;
                            setInventoryExpanded((prev) => ({ ...prev, [key]: !expanded }));
                          }}
                        >
                          <span>{gear.name || "Unnamed"}</span>
                          <span>{gear.type}</span>
                          <span>{gear.bulk ?? 0}</span>
                          <div className="inline row-controls" data-no-expand="true">
                            <button
                              className="ghost"
                              title={
                                gearAcquisitionMode === "buy"
                                  ? `Sell (${unitCost(gear.cost)} credits)`
                                  : "Decrease quantity"
                              }
                              onClick={() => adjustInventoryQuantity(inventoryIndex, -1)}
                            >
                              -
                            </button>
                            <span>{gear.quantity ?? 1}</span>
                            <button
                              className="ghost"
                              title={
                                gearAcquisitionMode === "buy"
                                  ? `Buy (${unitCost(gear.cost)} credits)`
                                  : "Increase quantity"
                              }
                              disabled={
                                gearAcquisitionMode === "buy" && !canAffordCost(unitCost(gear.cost))
                              }
                              onClick={() => adjustInventoryQuantity(inventoryIndex, 1)}
                            >
                              +
                            </button>
                          </div>
                          <span>{"uses" in gear ? gear.uses ?? "-" : "-"}</span>
                          <span>{gear.cost ?? 0}</span>
                          <button
                            data-no-expand="true"
                            className="ghost danger"
                            title={
                              gearAcquisitionMode === "buy"
                                ? `Sell (${unitCost(gear.cost) * Math.max(1, gear.quantity ?? 1)} credits)`
                                : "Remove"
                            }
                            onClick={() =>
                              removeInventoryItem(inventoryIndex, { sell: gearAcquisitionMode === "buy" })
                            }
                          >
                            {gearAcquisitionMode === "buy"
                              ? `Sell (${unitCost(gear.cost) * Math.max(1, gear.quantity ?? 1)} credits)`
                              : "Remove"}
                          </button>
                        </div>
                        {expanded ? (
                          <div className="gear-expand">
                            <div className="grid three">
                              <div>
                                <label>Name</label>
                                <input aria-label="Name"
                                  value={gear.name ?? ""}
                                  onChange={(e) =>
                                    updateInventoryItem(inventoryIndex, { name: e.target.value })
                                  }
                                />
                              </div>
                              <div>
                                <label>Quantity</label>
                                <input aria-label="Quantity"
                                  type="number"
                                  min={0}
                                  value={gear.quantity ?? 1}
                                  onChange={(e) =>
                                    updateInventoryItem(inventoryIndex, {
                                      quantity: Math.max(0, Number(e.target.value) || 0),
                                    })
                                  }
                                />
                              </div>
                              <div>
                                <label>Bulk</label>
                                <input aria-label="Bulk"
                                  type="number"
                                  min={0}
                                  value={gear.bulk ?? 0}
                                  onChange={(e) =>
                                    updateInventoryItem(inventoryIndex, { bulk: Number(e.target.value) || 0 })
                                  }
                                />
                              </div>
                              <div>
                                <label>Cost</label>
                                <input aria-label="Cost"
                                  type="number"
                                  min={0}
                                  value={gear.cost ?? 0}
                                  onChange={(e) =>
                                    updateInventoryItem(inventoryIndex, { cost: Number(e.target.value) || 0 })
                                  }
                                />
                              </div>
                              {gear.type === "item" ? (
                                <>
                                  <div>
                                    <label>Uses</label>
                                    <input aria-label="Uses"
                                      value={gear.uses ?? ""}
                                      onChange={(e) =>
                                        updateInventoryItem(inventoryIndex, { uses: e.target.value })
                                      }
                                    />
                                  </div>
                                  <div className="span-2">
                                    <label>Effect</label>
                                    <textarea aria-label="Effect"
                                      value={gear.effect ?? ""}
                                      onChange={(e) =>
                                        updateInventoryItem(inventoryIndex, { effect: e.target.value })
                                      }
                                    />
                                  </div>
                                </>
                              ) : null}
                              {gear.type === "cyberware" ? (
                                <>
                                  <div>
                                    <label>Tier</label>
                                    <input aria-label="Tier"
                                      type="number"
                                      min={0}
                                      value={gear.tier ?? 0}
                                      onChange={(e) =>
                                        updateInventoryItem(inventoryIndex, {
                                          tier: Number(e.target.value) || 0,
                                        })
                                      }
                                    />
                                  </div>
                                  <div>
                                    <label>Install Difficulty</label>
                                    <input aria-label="Install Difficulty"
                                      type="number"
                                      min={0}
                                      value={gear.installationDifficulty ?? 0}
                                      onChange={(e) =>
                                        updateInventoryItem(inventoryIndex, {
                                          installationDifficulty: Number(e.target.value) || 0,
                                        })
                                      }
                                    />
                                  </div>
                                  <div>
                                    <label>Requirements</label>
                                    <input aria-label="Requirements"
                                      value={gear.requirements ?? ""}
                                      onChange={(e) =>
                                        updateInventoryItem(inventoryIndex, {
                                          requirements: e.target.value,
                                        })
                                      }
                                    />
                                  </div>
                                  <div>
                                    <label>Physical Impact</label>
                                    <input aria-label="Physical Impact"
                                      value={gear.physicalImpact ?? ""}
                                      onChange={(e) =>
                                        updateInventoryItem(inventoryIndex, {
                                          physicalImpact: e.target.value,
                                        })
                                      }
                                    />
                                  </div>
                                  <div className="span-2">
                                    <label>Effect</label>
                                    <textarea aria-label="Effect"
                                      value={gear.effect ?? ""}
                                      onChange={(e) =>
                                        updateInventoryItem(inventoryIndex, { effect: e.target.value })
                                      }
                                    />
                                  </div>
                                </>
                              ) : null}
                              {gear.type === "narcotics" ? (
                                <>
                                  <div>
                                    <label>Uses</label>
                                    <input aria-label="Uses"
                                      type="number"
                                      min={0}
                                      value={gear.uses ?? 0}
                                      onChange={(e) =>
                                        updateInventoryItem(inventoryIndex, {
                                          uses: Number(e.target.value) || 0,
                                        })
                                      }
                                    />
                                  </div>
                                  <div>
                                    <label>Addiction Score</label>
                                    <input aria-label="Addiction Score"
                                      type="number"
                                      min={0}
                                      value={gear.addictionScore ?? 0}
                                      onChange={(e) =>
                                        updateInventoryItem(inventoryIndex, {
                                          addictionScore: Number(e.target.value) || 0,
                                        })
                                      }
                                    />
                                  </div>
                                  <div>
                                    <label>Legality</label>
                                    <input aria-label="Legality"
                                      value={gear.legality ?? ""}
                                      onChange={(e) =>
                                        updateInventoryItem(inventoryIndex, { legality: e.target.value })
                                      }
                                    />
                                  </div>
                                  <div className="span-2">
                                    <label>Effect</label>
                                    <textarea aria-label="Effect"
                                      value={gear.effect ?? ""}
                                      onChange={(e) =>
                                        updateInventoryItem(inventoryIndex, { effect: e.target.value })
                                      }
                                    />
                                  </div>
                                </>
                              ) : null}
                              {gear.type === "hacker_gear" ? (
                                <>
                                  <div>
                                    <label>System Tier Access</label>
                                    <input aria-label="System Tier Access"
                                      type="number"
                                      min={0}
                                      value={gear.systemTierAccess ?? 0}
                                      onChange={(e) =>
                                        updateInventoryItem(inventoryIndex, {
                                          systemTierAccess: Number(e.target.value) || 0,
                                        })
                                      }
                                    />
                                  </div>
                                  <div>
                                    <label>Max Software Tier</label>
                                    <input aria-label="Max Software Tier"
                                      type="number"
                                      min={0}
                                      value={gear.maxSoftwareTier ?? 0}
                                      onChange={(e) =>
                                        updateInventoryItem(inventoryIndex, {
                                          maxSoftwareTier: Number(e.target.value) || 0,
                                        })
                                      }
                                    />
                                  </div>
                                  <div>
                                    <label>Tier</label>
                                    <input aria-label="Tier"
                                      type="number"
                                      min={0}
                                      value={gear.tier ?? 0}
                                      onChange={(e) =>
                                        updateInventoryItem(inventoryIndex, {
                                          tier: Number(e.target.value) || 0,
                                        })
                                      }
                                    />
                                  </div>
                                  <div className="span-2">
                                    <label>Notes</label>
                                    <textarea aria-label="Notes"
                                      value={gear.notes ?? ""}
                                      onChange={(e) =>
                                        updateInventoryItem(inventoryIndex, { notes: e.target.value })
                                      }
                                    />
                                  </div>
                                </>
                              ) : null}
                            </div>
                            <GameplayEffectEditor
                              effects={gear.gameplayEffects}
                              onChange={(next) => setInventoryGameplayEffects(inventoryIndex, next)}
                              targets={gameplayTargets}
                              labelFor={gameplayLabel}
                            />
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
