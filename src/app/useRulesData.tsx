import { useCallback, useEffect, useMemo, useState } from "react";
import { parseRulesTables, type BackgroundOption, type FeatOption, type MotivationOption } from "../model/rulesTables";
import { type SkillsData } from "../model/skills";
import { type ItemsData, type CyberwareData, type NarcoticsData, type HackingGearData, type WeaponsData, type ArmourData, type GearData, type SkillTooltips, type WeaponKeywordsData } from "../model/gearCatalog";
import type { Dispatch, SetStateAction } from "react";
import type { PlatformClient } from "@whisperspace/sdk/platform-client";

/** Rules data from the Rules API (cached in localStorage): skills, tooltips, gear catalogs, background/motivation/feat tables and intro texts. */
export function useRulesData(deps: {
  platformClient: PlatformClient;
  backgroundPick: string;
  setBackgroundPick: Dispatch<SetStateAction<string>>;
  setMotivationPick: Dispatch<SetStateAction<string>>;
  motivationPick: string;
}) {
  const { platformClient, backgroundPick, setBackgroundPick, setMotivationPick, motivationPick } = deps;
  const [rulesVersion, setRulesVersion] = useState<string>("");
  const [rulesFetchedAt, setRulesFetchedAt] = useState<string>("");
  const [skillsData, setSkillsData] = useState<SkillsData | null>(null);
  const [skillsStatus, setSkillsStatus] = useState<string>("idle");
  const [skillsError, setSkillsError] = useState<string>("");
  const [skillTooltips, setSkillTooltips] = useState<SkillTooltips | null>(null);
  const [weaponKeywordTooltips, setWeaponKeywordTooltips] = useState<Record<string, string>>({});
  const [backgroundOptions, setBackgroundOptions] = useState<BackgroundOption[]>([]);
  const [motivationOptions, setMotivationOptions] = useState<MotivationOption[]>([]);
  const [conceptIntro, setConceptIntro] = useState<string>("");
  const [creditsIntro, setCreditsIntro] = useState<string>("");
  const [archetypeIntro, setArchetypeIntro] = useState<string>("");
  /** Feats listed in the rules (partial while the rules are being written); custom feats stay possible. */
  const [featOptions, setFeatOptions] = useState<FeatOption[]>([]);
  const [rulesStatus, setRulesStatus] = useState<string>("idle");
  const [rulesError, setRulesError] = useState<string>("");
  const [rulesCacheNote, setRulesCacheNote] = useState<string>("");
  const [gearData, setGearData] = useState<GearData | null>(null);
  const [gearStatus, setGearStatus] = useState<string>("idle");
  const [gearError, setGearError] = useState<string>("");
  useEffect(() => {
    let active = true;
    const cachedMeta = localStorage.getItem("ws_rules_meta_json");
    if (cachedMeta) {
      try {
        const meta = JSON.parse(cachedMeta) as { version?: string };
        if (meta?.version) setRulesVersion(meta.version);
      } catch {
        // ignore cache errors
      }
    }

    platformClient
      .getRulesMeta()
      .then((meta) => {
        if (!active) return;
        setRulesVersion(meta.version ?? "");
        setRulesFetchedAt(new Date().toISOString());
        localStorage.setItem("ws_rules_meta_json", JSON.stringify(meta));
        localStorage.setItem("ws_rules_meta_fetched_at", new Date().toISOString());
      })
      .catch(() => {
        // offline: the footer shows the cached rules version
      });
    return () => {
      active = false;
    };
  }, [platformClient]);

  const extractRulesNarrative = (data: any) => {
    const paragraphs: string[] = [];
    const walk = (node: any) => {
      if (!node) return;
      if (Array.isArray(node)) {
        node.forEach(walk);
        return;
      }
      if (typeof node === "object") {
        if (typeof node.text === "string" && node.text.trim()) {
          paragraphs.push(node.text.trim());
        }
        if (node.type === "paragraph") {
          const text = Array.isArray(node.children)
            ? node.children
                .map((child: any) => (typeof child?.text === "string" ? child.text : ""))
                .join("")
                .trim()
            : "";
          if (text) paragraphs.push(text);
        }
        Object.values(node).forEach(walk);
      }
    };
    walk(data);
    const concept =
      paragraphs.find((p) => /modeling your character around a concept/i.test(p)) ??
      paragraphs.find((p) => /character concept/i.test(p)) ??
      "";
    const credits =
      paragraphs.find((p) => /1d12/i.test(p) && /50/.test(p) && /800/.test(p) && /credits/i.test(p)) ??
      "";
    const archetype =
      paragraphs.find((p) => /ripley from alien/i.test(p) && /archetype/i.test(p)) ??
      paragraphs.find((p) => /in whisperspace, an archetype is defined/i.test(p)) ??
      "";
    return { concept, credits, archetype };
  };

  useEffect(() => {
    let active = true;
    setRulesStatus("loading");
    setRulesError("");
    const cachedRules = localStorage.getItem("ws_rules_rules_json");
    let hasCachedRules = false;
    const cachedMetaAt = localStorage.getItem("ws_rules_meta_fetched_at");
    if (cachedMetaAt) setRulesFetchedAt(cachedMetaAt);
    if (cachedRules) {
      try {
        const data = JSON.parse(cachedRules);
        const { backgrounds: backgroundRows, motivations: motivationRows, feats: featRows } = parseRulesTables(data);
        const narrative = extractRulesNarrative(data);
        if (narrative.concept) setConceptIntro(narrative.concept);
        if (narrative.credits) setCreditsIntro(narrative.credits);
        if (narrative.archetype) setArchetypeIntro(narrative.archetype);
        if (backgroundRows.length) setBackgroundOptions(backgroundRows);
        if (motivationRows.length) setMotivationOptions(motivationRows);
        if (featRows.length) setFeatOptions(featRows);
        hasCachedRules = backgroundRows.length > 0 || motivationRows.length > 0;
        setRulesCacheNote("Using cached rules data.");
      } catch {
        // ignore cache errors
      }
    }

    platformClient
      .getRulesJson()
      .then((data) => {
        if (!active) return;
        localStorage.setItem("ws_rules_rules_json", JSON.stringify(data));
        const { backgrounds: backgroundRows, motivations: motivationRows, feats: featRows } = parseRulesTables(data);
        const narrative = extractRulesNarrative(data);
        setConceptIntro(narrative.concept);
        setCreditsIntro(narrative.credits);
        setArchetypeIntro(narrative.archetype);
        setBackgroundOptions(backgroundRows);
        setMotivationOptions(motivationRows);
        setFeatOptions(featRows);
        if (!backgroundPick && backgroundRows.length) {
          setBackgroundPick(backgroundRows[0].name);
        }
        if (!motivationPick && motivationRows.length) {
          setMotivationPick(motivationRows[0].name);
        }
        setRulesStatus("ready");
        setRulesCacheNote("");
      })
      .catch(() => {
        if (!active) return;
        setRulesError("Unable to load background/motivation tables from Rules API.");
        // (State read here would be this effect's first render, so use what the cache gave.)
        setRulesStatus(hasCachedRules ? "cached" : "error");
        if (hasCachedRules) {
          setRulesCacheNote("Can't connect to Rules API; using cached data.");
        }
      });
    return () => {
      active = false;
    };
  }, [platformClient]);

  useEffect(() => {
    let active = true;
    setSkillsStatus("loading");
    setSkillsError("");
    const cachedSkills = localStorage.getItem("ws_rules_skills_json");
    const cachedTooltips = localStorage.getItem("ws_rules_skill_tooltips_json");
    let hasCachedSkills = false;
    if (cachedSkills) {
      try {
        const data = JSON.parse(cachedSkills) as SkillsData;
        setSkillsData(data);
        setSkillsStatus("cached");
        setRulesCacheNote("Using cached rules data.");
        hasCachedSkills = true;
      } catch {
        // ignore cache errors
      }
    }
    if (cachedTooltips) {
      try {
        setSkillTooltips(JSON.parse(cachedTooltips) as SkillTooltips);
      } catch {
        // ignore cache errors
      }
    }

    const cachedWeaponKeywords = localStorage.getItem("ws_rules_weapon_keywords_json");
    if (cachedWeaponKeywords) {
      try {
        const parsed = JSON.parse(cachedWeaponKeywords) as WeaponKeywordsData;
        const map = (parsed.keywords ?? []).reduce<Record<string, string>>((acc: Record<string, string>, entry: { name?: string; description?: string }) => {
          const key = String(entry?.name ?? "").trim();
          if (key) acc[key] = String(entry?.description ?? "").trim();
          return acc;
        }, {});
        setWeaponKeywordTooltips(map);
      } catch {
        // ignore cache errors
      }
    }

    const run = async () => {
      try {
        const data = (await platformClient.getRulesAsset("skills.json")) as SkillsData;
        if (!active) return;
        localStorage.setItem("ws_rules_skills_json", JSON.stringify(data));
        setSkillsData(data);
        setSkillsStatus("ready");
        setRulesCacheNote("");
      } catch {
        if (!active) return;
        setSkillsError("Unable to load skills from the Rules API.");
        setSkillsStatus(hasCachedSkills ? "cached" : "error");
        if (hasCachedSkills) setRulesCacheNote("Can't connect to Rules API; using cached data.");
      }

      try {
        const tooltips = (await platformClient.getRulesAsset("skill_tooltips.json")) as SkillTooltips;
        if (!active) return;
        localStorage.setItem("ws_rules_skill_tooltips_json", JSON.stringify(tooltips));
        setSkillTooltips(tooltips);
      } catch {
        // keep skills usable even if tooltip file is unavailable
      }

      try {
        const payload = (await platformClient.getRulesAsset("weapon_keywords.json")) as WeaponKeywordsData;
        if (!active) return;
        localStorage.setItem("ws_rules_weapon_keywords_json", JSON.stringify(payload));
        const map = (payload.keywords ?? []).reduce<Record<string, string>>((acc: Record<string, string>, entry: { name?: string; description?: string }) => {
          const key = String(entry?.name ?? "").trim();
          if (key) acc[key] = String(entry?.description ?? "").trim();
          return acc;
        }, {});
        setWeaponKeywordTooltips(map);
      } catch {
        // keep weapons usable even if keyword tooltip file is unavailable
      }
    };

    void run();
    return () => {
      active = false;
    };
  }, [platformClient]);

  useEffect(() => {
    let active = true;
    setGearStatus("loading");
    setGearError("");
    const cachedGear = localStorage.getItem("ws_rules_gear_json");
    let hasCachedGear = false;
    if (cachedGear) {
      try {
        const data = JSON.parse(cachedGear) as GearData;
        setGearData(data);
        setGearStatus("cached");
        setRulesCacheNote("Using cached rules data.");
        hasCachedGear = true;
      } catch {
        // ignore cache errors
      }
    }

    const run = async () => {
      try {
        const items = (await platformClient.getRulesAsset("items.json")) as ItemsData;
        const cyberware = (await platformClient.getRulesAsset("cyberware.json")) as CyberwareData;
        const narcotics = (await platformClient.getRulesAsset("narcotics.json")) as NarcoticsData;
        const hacking = (await platformClient.getRulesAsset("hacking_gear.json")) as HackingGearData;
        const weapons = (await platformClient.getRulesAsset("weapons.json")) as WeaponsData;
        const armour = (await platformClient.getRulesAsset("armour.json")) as ArmourData;
        if (!active) return;
        const payload = { items, cyberware, narcotics, hacking, weapons, armour };
        localStorage.setItem("ws_rules_gear_json", JSON.stringify(payload));
        setGearData(payload);
        setGearStatus("ready");
        setRulesCacheNote("");
      } catch {
        if (!active) return;
        setGearError("Unable to load gear catalogs from the Rules API.");
        setGearStatus(hasCachedGear ? "cached" : "error");
        if (hasCachedGear) setRulesCacheNote("Can't connect to Rules API; using cached data.");
      }
    };

    void run();
    return () => {
      active = false;
    };
  }, [platformClient]);

  const skillLabelById = useMemo(() => {
    const map: Record<string, string> = {};
    (skillsData?.inherent ?? []).forEach((skill) => {
      map[skill.id] = skill.label;
    });
    if (skillsData?.learned) {
      Object.values(skillsData.learned).forEach((list) => {
        list.forEach((skill) => {
          map[skill.id] = skill.label;
        });
      });
    }
    return map;
  }, [skillsData]);

  const tooltipBySkillId = useMemo(() => {
    const map = new Map<string, string>();
    Object.entries(skillTooltips?.skillsById ?? {}).forEach(([id, tooltip]) => {
      map.set(id.toLowerCase(), tooltip);
    });
    Object.entries(skillTooltips?.skills ?? {}).forEach(([id, tooltip]) => {
      map.set(id.toLowerCase(), tooltip);
    });
    return map;
  }, [skillTooltips]);

  const tooltipByLowerLabel = useMemo(() => {
    const map = new Map<string, string>();
    Object.entries(skillTooltips?.skillsByLabel ?? {}).forEach(([label, tooltip]) => {
      map.set(label.toLowerCase(), tooltip);
    });
    Object.entries(skillTooltips?.skills ?? {}).forEach(([label, tooltip]) => {
      map.set(label.toLowerCase(), tooltip);
    });
    return map;
  }, [skillTooltips]);

  const resolveSkillTooltip = (skill: { id: string; label: string }) => {
    const byId = tooltipBySkillId.get(skill.id.toLowerCase());
    if (byId) return byId;
    const direct = tooltipByLowerLabel.get(skill.label.toLowerCase());
    if (direct) return direct;
    const fromId = skill.id
      .split("_")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
    return tooltipByLowerLabel.get(fromId.toLowerCase()) ?? "";
  };

  const resolveWeaponKeywordTooltip = useCallback(
    (keywordRaw: string) => {
      const keyword = String(keywordRaw ?? "").trim();
      if (!keyword) return "";
      const normalize = (value: string) => value.toLowerCase().replace(/\s+/g, " ").trim();
      const exactByName = Object.entries(weaponKeywordTooltips).find(
        ([name]) => normalize(name) === normalize(keyword)
      );
      if (exactByName?.[1]) return exactByName[1];

      const escapeRegex = (value: string) => value.replace(/[.*+?^()|[\]\\]/g, "\\$&");
      const entries = Object.entries(weaponKeywordTooltips);
      for (const [template, description] of entries) {
        if (!template.includes("X")) continue;
        const pattern = new RegExp(`^${escapeRegex(template).replace(/X/g, "(.+?)")}$`, "i");
        const match = keyword.match(pattern);
        if (!match) continue;
        const replacementValue = match[1]?.trim();
        return replacementValue ? description.replace(/X/g, replacementValue) : description;
      }
      return keyword;
    },
    [weaponKeywordTooltips]
  );

  return { archetypeIntro, backgroundOptions, conceptIntro, creditsIntro, featOptions, gearData, gearError, gearStatus, motivationOptions, resolveSkillTooltip, resolveWeaponKeywordTooltip, rulesCacheNote, rulesError, rulesFetchedAt, rulesStatus, rulesVersion, skillLabelById, skillsData, skillsError, skillsStatus };
}
