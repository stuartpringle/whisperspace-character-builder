import { Menu } from "../../ui/Menu";
import { CatalogBrowser } from "../../ui/CatalogBrowser";
import { GEAR_PATH } from "../paths";
import { useDragReorder } from "../../ui/useDragReorder";
import { GameplayEffectEditor } from "../../ui/GameplayEffectEditor";
import { type GearType } from "../../model/gearCatalog";
import type { BuilderApp } from "../useBuilderApp";
import { cyberwareLoad, isInstalledImplant } from "@whisperspace/sdk";
import { LoadError } from "../../ui/LoadError";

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
    customGearType,
    setCustomGearType,
    inventoryExpanded,
    setInventoryExpanded,
    weaponExpanded,
    setWeaponExpanded,
    armourExpanded,
    setArmourExpanded,
    skillLabelById,
    gameplayTargets,
    gameplayLabel,
    activeArmour,
    gearTotals,
    canAffordCost,
    unitCost,
    inventoryRowKey,
    weaponRowKey,
    updateInventoryItem,
    removeInventoryItem,
    setImplantInstalled,
    adjustInventoryQuantity,
    reorderInventory,
    addCatalogGear,
    addCustomGear,
    addCatalogWeapon,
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
    nudgeWeaponAmmo,
    isWeaponEquipped,
    toggleWeaponEquip,
    reloadWeaponAmmo,
    addCatalogArmour,
    resolveWeaponKeywordTooltip,
    inventoryRows,
    weaponRows,
    armourRows,
    catalogEntries,
  } = app;
  const weaponDrag = useDragReorder(reorderWeapons);
  const inventoryDrag = useDragReorder(reorderInventory);
  const load = cyberwareLoad(sheet);
  return (
    <div className="stack">
      {gearStatus === "loading" ? (
        <p className="muted">Loading gear catalogs from the Rules API…</p>
      ) : null}
      {gearStatus === "error" ? <LoadError message={gearError || "Couldn't load the gear."} onRetry={app.retryRulesData} /> : null}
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
          <p className="muted gear-homebrew-hint">
            The shop lists the rules' gear plus your homebrew. Make your own, or copy what others share, on the{" "}
            <a href={GEAR_PATH} target="_blank" rel="noreferrer">Gear page ↗</a>.
          </p>

          <div className="gear-arsenal">
            <div className="gear-section stack">
              <h3>Weapons</h3>
              <CatalogBrowser
                noun="weapons"
                entries={catalogEntries.weapons}
                mode={gearAcquisitionMode}
                credits={sheet.credits ?? 0}
                onAdd={addCatalogWeapon}
              />
              {weaponRows.length === 0 ? (
                <p className="muted">
                  No weapons yet.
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
                  {weaponRows.map(({ weapon, index: weaponIndex }) => {
                    const key = weaponRowKey(weapon, weaponIndex);
                    const expanded = Boolean(weaponExpanded[key]);
                    const ammoEditable = isWeaponAmmoEditable(weapon);
                    const ammoCap = getWeaponAmmoCap(weapon);
                    const equipped = isWeaponEquipped(weapon);
                    return (
                      <div
                        className={`gear-card ${expanded ? "expanded" : "collapsed"}${weaponDrag.cardClass(weaponIndex)}`}
                        key={key}
                        {...weaponDrag.cardProps(weaponIndex)}
                      >
                        <div
                          className="gear-row gear-row-interactive weapon-row"
                          {...weaponDrag.handleProps(weaponIndex)}
                          onClick={(event) => {
                            const target = event.target as HTMLElement;
                            if (target.closest("[data-no-expand='true']")) return;
                            setWeaponExpanded((prev) => ({ ...prev, [key]: !expanded }));
                          }}
                        >
                          <span className="gear-name">{weapon.name || "Unnamed"}</span>
                          <span data-label="Skill">{skillLabelById[weapon.skillId ?? ""] ?? weapon.skillId ?? "-"}</span>
                          <span data-label="DC">{weapon.useDC ?? 0}</span>
                          <span data-label="Dmg">{weapon.damage ?? 0}</span>
                          <span data-label="Range">{weapon.range ?? "-"}</span>
                          <span data-label="Type">{weapon.damageType || "-"}</span>
                          {ammoEditable ? (
                            <div className="inline row-controls" data-no-expand="true" data-label="Ammo">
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
                            <span data-label="Ammo">-</span>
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
                          <div className="inline row-controls gear-actions-cell" data-no-expand="true">
                            <button
                              className={`${equipped ? "primary" : "ghost"} weapon-action-btn`}
                              aria-pressed={equipped}
                              title={equipped ? "Equipped: click to unequip" : "Equip"}
                              onClick={() => toggleWeaponEquip(weaponIndex)}
                            >
                              {equipped ? "Equipped" : "Equip"}
                            </button>
                            <GearMenu
                              name={weapon.name || "Unnamed"}
                              expanded={expanded}
                              onToggleDetails={() => setWeaponExpanded((prev) => ({ ...prev, [key]: !expanded }))}
                              sellFor={gearAcquisitionMode === "buy" ? unitCost(weapon.cost) : null}
                              onRemove={() => removeWeapon(weaponIndex, { sell: gearAcquisitionMode === "buy" })}
                            />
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
              <CatalogBrowser
                noun="armour"
                entries={catalogEntries.armour}
                mode={gearAcquisitionMode}
                credits={sheet.credits ?? 0}
                onAdd={addCatalogArmour}
              />
              {armourRows.length === 0 ? (
                <p className="muted">
                  No armour yet.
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
                  {armourRows.map(({ armor, key }) => {
                    const expanded = Boolean(armourExpanded[key]);
                    const isEquipped = activeArmour?.id === armor.id;
                    return (
                      <div
                        key={key}
                        className={`gear-card ${expanded ? "expanded" : "collapsed"}${
                          isEquipped ? " equipped" : ""
                        }`}
                        onClick={() =>
                          setArmourExpanded((prev) => ({ ...prev, [key]: !expanded }))
                        }
                      >
                        <div className="gear-row armour-row gear-row-interactive">
                          <span className="gear-name">{armor.name || "Armour"}</span>
                          <span data-label="Protection">{armor.protection ?? 0}</span>
                          <span data-label="Bulk">{armor.bulk ?? 0}</span>
                          <span data-label="Cost">{armor.cost ?? 0}</span>
                          <div className="inline row-controls gear-actions-cell" data-no-expand="true" onClick={(event) => event.stopPropagation()}>
                            <button
                              className={`${isEquipped ? "primary" : "ghost"} armour-action-btn`}
                              onClick={(event) => {
                                event.stopPropagation();
                                setEquippedArmourById(armor.id);
                              }}
                            >
                              {isEquipped ? "Equipped" : "Equip"}
                            </button>
                            <GearMenu
                              name={armor.name || "Armour"}
                              expanded={expanded}
                              onToggleDetails={() => setArmourExpanded((prev) => ({ ...prev, [key]: !expanded }))}
                              sellFor={gearAcquisitionMode === "buy" ? unitCost(armor.cost) : null}
                              onRemove={() => removeArmourById(armor.id, { sell: gearAcquisitionMode === "buy" })}
                            />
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
              <CatalogBrowser
                noun="gear"
                entries={catalogEntries.gear[gearPickType]}
                mode={gearAcquisitionMode}
                credits={sheet.credits ?? 0}
                onAdd={(key) => addCatalogGear(gearPickType, key)}
                filters={
                  <select aria-label="Gear type" value={gearPickType} onChange={(e) => setGearPickType(e.target.value as GearType)}>
                    <option value="item">Items</option>
                    <option value="cyberware">Cyberware</option>
                    <option value="narcotics">Narcotics</option>
                    <option value="hacker_gear">Hacker Gear</option>
                  </select>
                }
              />
              <div className="gear-tools">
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
              {load.total > load.rank ? (
                <p className="error" role="status">
                  Cyberware Overload: a total cyberware value of {load.total} is above a Cybernetics rank of {load.rank}. The character rolls Cybernetics every round, for stress or worse.
                </p>
              ) : null}
              {inventoryRows.length === 0 ? (
                <p className="muted">
                  No items yet.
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
                  {inventoryRows.map(({ gear, index: inventoryIndex }) => {
                    const key = inventoryRowKey(gear, inventoryIndex);
                    const expanded = Boolean(inventoryExpanded[key]);
                    return (
                      <div
                        className={`gear-card ${expanded ? "expanded" : "collapsed"}${inventoryDrag.cardClass(inventoryIndex)}`}
                        key={key}
                        {...inventoryDrag.cardProps(inventoryIndex)}
                      >
                        <div
                          className="gear-row gear-row-interactive"
                          {...inventoryDrag.handleProps(inventoryIndex)}
                          onClick={(event) => {
                            const target = event.target as HTMLElement;
                            if (target.closest("[data-no-expand='true']")) return;
                            setInventoryExpanded((prev) => ({ ...prev, [key]: !expanded }));
                          }}
                        >
                          <span className="gear-name">
                            {gear.name || "Unnamed"}
                            {gear.type === "cyberware" ? (
                              <label className="inline muted" data-no-expand="true">
                                <input type="checkbox" checked={isInstalledImplant(gear)} onChange={(e) => setImplantInstalled(inventoryIndex, e.target.checked)} /> Installed
                              </label>
                            ) : null}
                          </span>
                          <span data-label="Type">{gear.type}</span>
                          <span data-label="Bulk">{gear.bulk ?? 0}</span>
                          <div className="inline row-controls" data-no-expand="true" data-label="Qty">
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
                          <span data-label="Uses">{"uses" in gear ? gear.uses ?? "-" : "-"}</span>
                          <span data-label="Cost">{gear.cost ?? 0}</span>
                          <div className="inline row-controls gear-actions-cell" data-no-expand="true">
                            <GearMenu
                              name={gear.name || "Unnamed"}
                              expanded={expanded}
                              onToggleDetails={() => setInventoryExpanded((prev) => ({ ...prev, [key]: !expanded }))}
                              sellFor={gearAcquisitionMode === "buy" ? unitCost(gear.cost) * Math.max(1, gear.quantity ?? 1) : null}
                              sellLabel={(gear.quantity ?? 1) > 1 ? "Sell all" : "Sell"}
                              onRemove={() => removeInventoryItem(inventoryIndex, { sell: gearAcquisitionMode === "buy" })}
                            />
                          </div>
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

/** An owned item's "⋯": show/hide its details, and sell it (buy mode) or remove it. */
function GearMenu({
  name,
  expanded,
  onToggleDetails,
  sellFor,
  sellLabel = "Sell",
  onRemove,
}: {
  name: string;
  expanded: boolean;
  onToggleDetails: () => void;
  /** Credits it sells for, or null when gear is acquired without buying (then it's "Remove"). */
  sellFor: number | null;
  sellLabel?: string;
  onRemove: () => void;
}) {
  return (
    <Menu
      label="⋯"
      ariaLabel={`More for ${name}`}
      buttonClassName="ghost icon-button"
      align="end"
      items={[
        { label: expanded ? "Hide details" : "Edit details", onSelect: onToggleDetails },
        sellFor !== null
          ? { label: `${sellLabel} for ${sellFor} credits`, hint: "The credits come back", danger: true, onSelect: onRemove }
          : { label: "Remove", danger: true, onSelect: onRemove },
      ]}
    />
  );
}
