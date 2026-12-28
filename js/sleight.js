/**
 * Pickpocketing, Sleight of Hand & Concealment / Frisk Engine (zero DOM).
 * Universal across all genres & eras (medieval purses to airport millimeter-wave scanners).
 * Models real visual/tactile psychophysics & search geometry:
 * 1. Pickpocketing, Planting & Palming:
 *    - Fitts's Law reach & extraction duration T = a + b * log2(2D / W)
 *    - Gaze-diversion / change-blindness window vs. extraction duration
 *    - Weber's Law tactile masking (deliberate shoulder-bump / crowd jostle & thick garment layers)
 *    - Crowd-blend presentation via `js/appearance.js` (bloodied/filthy draws defensive guarding)
 *    - Decoupled Action Success % vs. Target Notice % (Clean Lift, Clean Abort, Felt Tug, Caught!)
 * 2. Concealment vs. Pat-Down, Metal Detector & X-Ray Search:
 *    - Rigid-edge visual "printing" ratio (item volume/rigidity vs. garment drape bulk)
 *    - Hard physical sensor gates: eddy-current metal detectors catch ferrous/conductive mass
 *      regardless of coat thickness while non-metallic ceramic/polymer passes; X-ray/mmWave
 *      exposes density contrast & weapon outlines regardless of magnetism.
 */

import { getGameSettings, scaleSkillValue } from './settings.js';
import { computeEffectiveCapabilities } from './medical.js';
import { resolveCombatantAppearance } from './appearance.js';

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function round1(v) {
  return Math.round((Number(v) || 0) * 10) / 10;
}

export const SLEIGHT_MODES = Object.freeze({
  pickpocket: {
    key: 'pickpocket',
    label: 'Pickpocket / Lift Item from Target',
    shortLabel: 'Pickpocket',
    baseDiff: 4.8,
    desc: 'Extract an object from a target’s pocket, belt pouch, or holster without triggering tactile tug or gaze awareness.'
  },
  plant_item: {
    key: 'plant_item',
    label: 'Plant Item / Bug / Note on Target',
    shortLabel: 'Plant Item',
    baseDiff: 4.2,
    desc: 'Slip a tracker, forged paper, vial, or key into a target’s coat or bag using momentary gaze diversion.'
  },
  palm_switch: {
    key: 'palm_switch',
    label: 'Palm, Cup / Shell Switch or Card Sleight',
    shortLabel: 'Palm / Switch',
    baseDiff: 4.5,
    desc: 'Conceal a small object in hand, swap keys/dice/documents in plain sight, or slip a dose into a drink.'
  },
  conceal_search: {
    key: 'conceal_search',
    label: 'Conceal Item vs. Frisk / Metal Detector / X-Ray',
    shortLabel: 'Conceal / Search',
    baseDiff: 5.0,
    desc: 'Smuggle a hidden weapon, tool, or contraband past visual inspection, pat-down frisk, metal detector, or X-ray scanner.'
  }
});

export const SLEIGHT_ITEM_PROFILES = Object.freeze({
  tiny_coin_ring: {
    key: 'tiny_coin_ring',
    label: 'Tiny — Coin, Ring, Micro-SD, Vial, Ring Key (5 cm³)',
    volumeCm3: 5,
    massG: 12,
    rigidity: 0.25,
    fittsWidthCm: 4.5,
    tugForceAdd: -10,
    isMetallic: true,
    metalMassG: 10,
    xrayContrast: 0.35
  },
  nonmetal_tiny: {
    key: 'nonmetal_tiny',
    label: 'Tiny Non-Metallic — Paper Note, Plastic Key, Ceramic Razor (8 cm³)',
    volumeCm3: 8,
    massG: 8,
    rigidity: 0.20,
    fittsWidthCm: 4.2,
    tugForceAdd: -12,
    isMetallic: false,
    metalMassG: 0,
    xrayContrast: 0.22
  },
  small_wallet_keys: {
    key: 'small_wallet_keys',
    label: 'Small — Wallet, Coin Purse, Keycard, Lockpick Set (65 cm³)',
    volumeCm3: 65,
    massG: 110,
    rigidity: 0.55,
    fittsWidthCm: 3.4,
    tugForceAdd: 0,
    isMetallic: true,
    metalMassG: 45,
    xrayContrast: 0.58
  },
  slim_metal_blade: {
    key: 'slim_metal_blade',
    label: 'Medium Slim — Folding Knife / Dagger / Steel Tool (95 cm³)',
    volumeCm3: 95,
    massG: 165,
    rigidity: 0.85,
    fittsWidthCm: 2.8,
    tugForceAdd: 8,
    isMetallic: true,
    metalMassG: 135,
    xrayContrast: 0.86
  },
  ceramic_polymer_blade: {
    key: 'ceramic_polymer_blade',
    label: 'Medium Non-Metallic — Ceramic Knife / G10 Shiv / Glass Vial (90 cm³)',
    volumeCm3: 90,
    massG: 85,
    rigidity: 0.82,
    fittsWidthCm: 2.8,
    tugForceAdd: 6,
    isMetallic: false,
    metalMassG: 0,
    xrayContrast: 0.72
  },
  compact_pistol: {
    key: 'compact_pistol',
    label: 'Rigid Handgun — Compact Pistol / Revolver / Metal Flask (240 cm³)',
    volumeCm3: 240,
    massG: 680,
    rigidity: 1.0,
    fittsWidthCm: 2.0,
    tugForceAdd: 18,
    isMetallic: true,
    metalMassG: 490,
    xrayContrast: 0.98
  },
  bulky_ledger_smg: {
    key: 'bulky_ledger_smg',
    label: 'Bulky — Folder, Heavy Pouch, Sawed-Off / Subcompact SMG (680 cm³)',
    volumeCm3: 680,
    massG: 1450,
    rigidity: 1.0,
    fittsWidthCm: 1.4,
    tugForceAdd: 28,
    isMetallic: true,
    metalMassG: 950,
    xrayContrast: 1.0
  }
});

export const SLEIGHT_POCKET_LOCATIONS = Object.freeze({
  open_table_tray: {
    key: 'open_table_tray',
    label: 'Open Hand / Table / Counter / Drink Glass (Palm / Switch)',
    depthCm: 12,
    apertureCm: 12,
    closureDiff: 0,
    tugPenaltyPct: -8
  },
  loose_outer_pocket: {
    key: 'loose_outer_pocket',
    label: 'Loose Coat Pocket / Open Belt Pouch / Tote Bag',
    depthCm: 18,
    apertureCm: 11,
    closureDiff: 0.3,
    tugPenaltyPct: 0
  },
  snug_trouser_pocket: {
    key: 'snug_trouser_pocket',
    label: 'Snug Trouser / Jeans Pocket (High Friction)',
    depthCm: 20,
    apertureCm: 6.5,
    closureDiff: 1.6,
    tugPenaltyPct: 16
  },
  zippered_buttoned: {
    key: 'zippered_buttoned',
    label: 'Zippered, Buttoned or Tie-String Pouch',
    depthCm: 24,
    apertureCm: 5.5,
    closureDiff: 2.2,
    tugPenaltyPct: 18
  },
  inside_breast_pocket: {
    key: 'inside_breast_pocket',
    label: 'Inside Jacket / Breast Pocket (Close to Chest)',
    depthCm: 26,
    apertureCm: 5.0,
    closureDiff: 2.4,
    tugPenaltyPct: 20
  },
  strapped_holster_watch: {
    key: 'strapped_holster_watch',
    label: 'Retention Holster / Wristwatch Clasp / Neck Chain',
    depthCm: 22,
    apertureCm: 4.0,
    closureDiff: 3.1,
    tugPenaltyPct: 26
  }
});

export const SLEIGHT_ATTENTION_TIERS = Object.freeze({
  distracted_crowd: {
    key: 'distracted_crowd',
    label: 'Busy Crowd / Distracted Attention (2.2s Blind Window)',
    windowSec: 2.2,
    modPct: 16,
    noticeModPct: -16
  },
  engaged_talk: {
    key: 'engaged_talk',
    label: 'Engaged in Conversation / Haggling (1.5s Window)',
    windowSec: 1.5,
    modPct: 8,
    noticeModPct: -8
  },
  casual_walk: {
    key: 'casual_walk',
    label: 'Unaware Casual Walker / Routine Guard (1.0s Window)',
    windowSec: 1.0,
    modPct: 0,
    noticeModPct: 0
  },
  alert_suspicious: {
    key: 'alert_suspicious',
    label: 'Alert / Suspicious / Guarding Valuables (0.55s Window)',
    windowSec: 0.55,
    modPct: -16,
    noticeModPct: 18
  },
  watching_hands: {
    key: 'watching_hands',
    label: 'Actively Watching Hands / High-Alert Security (0.25s Window)',
    windowSec: 0.25,
    modPct: -30,
    noticeModPct: 32
  }
});

export const SLEIGHT_GARMENT_LAYERS = Object.freeze({
  light_summer: {
    key: 'light_summer',
    label: 'Thin Shirt / Tunic / Bare Skin (High Tactile Sensitivity)',
    tactileMaskPct: -10,
    drapeAllowanceCm3: 45
  },
  everyday_casual: {
    key: 'everyday_casual',
    label: 'Everyday Casual / Denim / Tunic & Belt (Moderate Drape)',
    tactileMaskPct: 0,
    drapeAllowanceCm3: 135
  },
  jacket_cloak: {
    key: 'jacket_cloak',
    label: 'Tailored Jacket / Leather Coat / Cloak (Good Drape & Mask)',
    tactileMaskPct: 8,
    drapeAllowanceCm3: 320
  },
  heavy_overcoat_armor: {
    key: 'heavy_overcoat_armor',
    label: 'Heavy Winter Overcoat / Plate Vest / Cloak (Strong Mask & Bulk)',
    tactileMaskPct: 15,
    drapeAllowanceCm3: 560
  },
  deep_conceal_rig: {
    key: 'deep_conceal_rig',
    label: 'Deep Concealment Holster / False-Bottom Bag / Seam Stash',
    tactileMaskPct: 10,
    drapeAllowanceCm3: 420,
    isDeepConceal: true
  }
});

export const SLEIGHT_SEARCH_TIERS = Object.freeze({
  visual_glance: {
    key: 'visual_glance',
    label: 'Visual Glance / Printing Check (No Physical Contact)',
    searchSec: 4,
    detectBasePct: 18,
    usesTouch: false,
    usesMetal: false,
    usesXray: false,
    stripsClothing: false
  },
  cursory_pat: {
    key: 'cursory_pat',
    label: 'Cursory Pat-Down (Outer Pockets & Waistband, ~12s)',
    searchSec: 12,
    detectBasePct: 48,
    usesTouch: true,
    usesMetal: false,
    usesXray: false,
    stripsClothing: false
  },
  thorough_frisk: {
    key: 'thorough_frisk',
    label: 'Thorough Tactical / Police Frisk (Full Body Sweep, ~45s)',
    searchSec: 45,
    detectBasePct: 76,
    usesTouch: true,
    usesMetal: false,
    usesXray: false,
    stripsClothing: false
  },
  metal_wand_arch: {
    key: 'metal_wand_arch',
    label: 'Metal Detector Archway / Handheld Eddy-Current Wand',
    searchSec: 10,
    detectBasePct: 26,
    usesTouch: false,
    usesMetal: true,
    metalThreshG: 18,
    usesXray: false,
    stripsClothing: false
  },
  xray_millimeter: {
    key: 'xray_millimeter',
    label: 'X-Ray Baggage / Millimeter-Wave Body Scanner',
    searchSec: 15,
    detectBasePct: 78,
    usesTouch: false,
    usesMetal: false,
    usesXray: true,
    stripsClothing: false
  },
  strip_cavity: {
    key: 'strip_cavity',
    label: 'Full Strip / Garment Seam & Lining Search',
    searchSec: 120,
    detectBasePct: 94,
    usesTouch: true,
    usesMetal: false,
    usesXray: false,
    stripsClothing: true
  }
});

export const SLEIGHT_APPEARANCE_BLEND = Object.freeze({
  blends_in: {
    key: 'blends_in',
    label: 'Blends In Cleanly / Unremarkable Crowd Fit (+6%)',
    modPct: 6,
    noticeAdd: -6
  },
  ordinary: {
    key: 'ordinary',
    label: 'Ordinary / Neutral Appearance (+0%)',
    modPct: 0,
    noticeAdd: 0
  },
  stands_out_scruffy: {
    key: 'stands_out_scruffy',
    label: 'Out-of-Place / Dusty / Unkempt (-8% / +8% Suspicion)',
    modPct: -8,
    noticeAdd: 8
  },
  filthy_bloodied: {
    key: 'filthy_bloodied',
    label: 'Visibly Filthy / Bloodstained / Alarming (-18% / +18% Guarding)',
    modPct: -18,
    noticeAdd: 18
  }
});

export const SLEIGHT_SCENARIO_PRESETS = Object.freeze({
  market_belt_purse: {
    key: 'market_belt_purse',
    label: 'Crowded Market — Lift Coin Purse with Shoulder Bump',
    sceneName: 'Market Square Purse Lift',
    mode: 'pickpocket',
    itemProfile: 'small_wallet_keys',
    pocketLoc: 'loose_outer_pocket',
    attention: 'distracted_crowd',
    garmentLayer: 'jacket_cloak',
    searchTier: 'cursory_pat',
    hasBumpDistraction: true,
    hasAccomplice: false,
    poorLightCover: false,
    decoyShielding: false,
    notes: 'Classic shoulder-bump sensory gating in a dense market crowd — brief 2.2s gaze diversion masks the light tug.'
  },
  diplomat_bug_plant: {
    key: 'diplomat_bug_plant',
    label: 'Gala Reception — Plant Micro-Tracker in Overcoat Pocket',
    sceneName: 'Embassy Gala Tracker Plant',
    mode: 'plant_item',
    itemProfile: 'tiny_coin_ring',
    pocketLoc: 'loose_outer_pocket',
    attention: 'engaged_talk',
    garmentLayer: 'heavy_overcoat_armor',
    searchTier: 'visual_glance',
    hasBumpDistraction: true,
    hasAccomplice: true,
    poorLightCover: false,
    decoyShielding: false,
    notes: 'Accomplice holds diplomat’s gaze while operator brushes past heavy wool coat to drop a 5 cm³ tracker.'
  },
  tavern_cup_dose: {
    key: 'tavern_cup_dose',
    label: 'Bar / Tavern — Palm & Switch Key or Slip Vial into Drink',
    sceneName: 'Tavern Table Sleight Switch',
    mode: 'palm_switch',
    itemProfile: 'tiny_coin_ring',
    pocketLoc: 'open_table_tray',
    attention: 'engaged_talk',
    garmentLayer: 'everyday_casual',
    searchTier: 'visual_glance',
    hasBumpDistraction: false,
    hasAccomplice: false,
    poorLightCover: true,
    decoyShielding: false,
    notes: 'Low candlelight and active conversation create a clean misdirection window for palming a ring key or vial.'
  },
  club_bouncer_pistol: {
    key: 'club_bouncer_pistol',
    label: 'Nightclub Entrance — Smuggle Compact Pistol Past Cursory Frisk',
    sceneName: 'VIP Door Bouncer Pat-Down',
    mode: 'conceal_search',
    itemProfile: 'compact_pistol',
    pocketLoc: 'inside_breast_pocket',
    attention: 'casual_walk',
    garmentLayer: 'heavy_overcoat_armor',
    searchTier: 'cursory_pat',
    hasBumpDistraction: false,
    hasAccomplice: false,
    poorLightCover: true,
    decoyShielding: false,
    notes: 'Heavy overcoat eliminates visual printing, but rigid L-shaped steel risks detection if the bouncer checks inner chest.'
  },
  ceramic_blade_wand: {
    key: 'ceramic_blade_wand',
    label: 'Courthouse / Club — Ceramic Knife Past Handheld Metal Wand',
    sceneName: 'Eddy-Current Metal Wand Check',
    mode: 'conceal_search',
    itemProfile: 'ceramic_polymer_blade',
    pocketLoc: 'loose_outer_pocket',
    attention: 'alert_suspicious',
    garmentLayer: 'jacket_cloak',
    searchTier: 'metal_wand_arch',
    hasBumpDistraction: false,
    hasAccomplice: false,
    poorLightCover: false,
    decoyShielding: false,
    notes: 'Non-metallic ceramic blade produces zero eddy-current alarm on metal detectors — only visual printing can betray it.'
  },
  airport_xray_smuggle: {
    key: 'airport_xray_smuggle',
    label: 'Terminal Checkpoint — False-Bottom Tool Past X-Ray Scanner',
    sceneName: 'Airport X-Ray Density Screening',
    mode: 'conceal_search',
    itemProfile: 'slim_metal_blade',
    pocketLoc: 'zippered_buttoned',
    attention: 'alert_suspicious',
    garmentLayer: 'deep_conceal_rig',
    searchTier: 'xray_millimeter',
    hasBumpDistraction: false,
    hasAccomplice: false,
    poorLightCover: false,
    decoyShielding: true,
    notes: 'X-ray ignores fabric bulk and highlights metallic contrast; overlapping dense decoy electronics helps obscure silhouette.'
  },
  custom: {
    key: 'custom',
    label: 'Custom Sleight / Concealment Scenario',
    sceneName: 'Custom Sleight Scenario',
    mode: 'pickpocket',
    itemProfile: 'small_wallet_keys',
    pocketLoc: 'loose_outer_pocket',
    attention: 'casual_walk',
    garmentLayer: 'everyday_casual',
    searchTier: 'cursory_pat',
    hasBumpDistraction: false,
    hasAccomplice: false,
    poorLightCover: false,
    decoyShielding: false,
    notes: 'Custom pickpocketing, sleight of hand, or frisk concealment setup.'
  }
});

export function deriveSleightAppearanceBlend(combatant) {
  const ap = resolveCombatantAppearance(combatant);
  if (ap.bloodstained || ap.hygienePct < 25) return 'filthy_bloodied';
  if (ap.hygienePct < 55 || ap.outfitStyle === 'rags_tattered' || ap.appearanceTrait === 'scarred_imposing' || ap.appearanceTrait === 'unkempt_gaunt') {
    return 'stands_out_scruffy';
  }
  if (ap.appearanceTrait === 'unremarkable' && ap.hygienePct >= 65) return 'blends_in';
  return 'ordinary';
}

export function createDefaultSleightState() {
  const p = SLEIGHT_SCENARIO_PRESETS.market_belt_purse;
  return {
    preset: p.key,
    sceneName: p.sceneName,
    mode: p.mode,
    itemProfile: p.itemProfile,
    pocketLoc: p.pocketLoc,
    attention: p.attention,
    garmentLayer: p.garmentLayer,
    searchTier: p.searchTier,
    appearanceBlend: 'ordinary',
    actorSkill: 5,
    actorAgility: 5,
    targetPerception: 5,
    hasBumpDistraction: p.hasBumpDistraction,
    hasAccomplice: p.hasAccomplice,
    poorLightCover: p.poorLightCover,
    decoyShielding: p.decoyShielding,
    coldHandsOrImpaired: false,
    notes: p.notes,
    lastRollOutcome: null
  };
}

export function normalizeSleightState(raw) {
  const def = createDefaultSleightState();
  if (!raw || typeof raw !== 'object') return def;
  const pick = (k, map, fb) => (map[k] ? k : fb);
  const num = (v, min, max, fb) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  return {
    preset: pick(raw.preset, SLEIGHT_SCENARIO_PRESETS, def.preset),
    sceneName: String(raw.sceneName || def.sceneName).slice(0, 96),
    mode: pick(raw.mode, SLEIGHT_MODES, def.mode),
    itemProfile: pick(raw.itemProfile, SLEIGHT_ITEM_PROFILES, def.itemProfile),
    pocketLoc: pick(raw.pocketLoc, SLEIGHT_POCKET_LOCATIONS, def.pocketLoc),
    attention: pick(raw.attention, SLEIGHT_ATTENTION_TIERS, def.attention),
    garmentLayer: pick(raw.garmentLayer, SLEIGHT_GARMENT_LAYERS, def.garmentLayer),
    searchTier: pick(raw.searchTier, SLEIGHT_SEARCH_TIERS, def.searchTier),
    appearanceBlend: pick(raw.appearanceBlend, SLEIGHT_APPEARANCE_BLEND, def.appearanceBlend),
    actorSkill: round1(num(raw.actorSkill, 1, 10, def.actorSkill)),
    actorAgility: round1(num(raw.actorAgility, 1, 10, def.actorAgility)),
    targetPerception: round1(num(raw.targetPerception, 1, 10, def.targetPerception)),
    hasBumpDistraction: Boolean(raw.hasBumpDistraction),
    hasAccomplice: Boolean(raw.hasAccomplice),
    poorLightCover: Boolean(raw.poorLightCover),
    decoyShielding: Boolean(raw.decoyShielding),
    coldHandsOrImpaired: Boolean(raw.coldHandsOrImpaired),
    notes: String(raw.notes || '').slice(0, 320),
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

/**
 * Pull actor Skill, Agility, Appearance Crowd-Blend, hand/cold impairment, Target Perception, and Scene Light.
 */
export function buildSleightPullFromScene(prevState, actor, target, db) {
  const cur = normalizeSleightState(prevState);
  if (actor) {
    const caps = computeEffectiveCapabilities(actor, db);
    cur.actorSkill = clamp(Math.round((caps.effectiveSkill || actor.skill || 5) * 2) / 2, 1, 10);
    cur.actorAgility = clamp(Math.round((caps.effectiveAgility || actor.agility || 5) * 2) / 2, 1, 10);
    cur.appearanceBlend = deriveSleightAppearanceBlend(actor);
    const coreC = Number.isFinite(actor.medical?.coreTempC) ? actor.medical.coreTempC : 37.0;
    const armImpaired = Boolean(caps.armDisabled || !caps.canUseTwoHanded || coreC < 35.5 || (actor.medical?.painLoad || 0) >= 40);
    cur.coldHandsOrImpaired = armImpaired;
  }
  if (target) {
    const tCaps = computeEffectiveCapabilities(target, db);
    cur.targetPerception = clamp(Math.round((tCaps.effectiveSkill || target.skill || 5) * 2) / 2, 1, 10);
  }
  const light = db?.environment?.ambientLight;
  if (light) {
    cur.poorLightCover = light === 'twilight' || light === 'starlight' || light === 'pitch_dark';
  }
  return normalizeSleightState(cur);
}

/**
 * Evaluate Pickpocketing / Sleight of Hand OR Concealment vs. Search physics & probabilities.
 */
export function evaluateSleightScenario(rawState) {
  const s = normalizeSleightState(rawState);
  const modeSpec = SLEIGHT_MODES[s.mode];
  const item = SLEIGHT_ITEM_PROFILES[s.itemProfile];
  const pocket = SLEIGHT_POCKET_LOCATIONS[s.pocketLoc];
  const attn = SLEIGHT_ATTENTION_TIERS[s.attention];
  const garment = SLEIGHT_GARMENT_LAYERS[s.garmentLayer];
  const search = SLEIGHT_SEARCH_TIERS[s.searchTier];
  const blend = SLEIGHT_APPEARANCE_BLEND[s.appearanceBlend];

  const effSkill = clamp(scaleSkillValue(s.operatorSkill ?? s.actorSkill, getGameSettings()), 1, 10);
  const effAgi = clamp(s.actorAgility, 1, 10);
  const effTargetPerc = clamp(s.targetPerception, 1, 10);
  const factors = [`Skill ${effSkill.toFixed(1)}`, `Agi ${effAgi.toFixed(1)}`, `Target Perc ${effTargetPerc.toFixed(1)}`];
  const warnings = [];

  if (s.mode === 'conceal_search') {
    // --- CONCEALMENT VS. FRISK / METAL DETECTOR / X-RAY ---
    const printingRatio = round1((item.volumeCm3 * (0.45 + 0.55 * item.rigidity)) / Math.max(20, garment.drapeAllowanceCm3));
    const deepConcealBonus = garment.isDeepConceal ? 18 : 0;
    const decoyBonus = (s.decoyShielding && search.usesXray) ? 18 : (s.decoyShielding && !search.usesMetal ? 6 : 0);
    const lightBonus = (s.poorLightCover && !search.usesMetal && !search.usesXray) ? 12 : 0;

    let detectPct = search.detectBasePct + (effTargetPerc - effSkill) * 5.2 - (effAgi - 5) * 1.5 - blend.modPct;
    let physicsSummary = `Print Ratio ${printingRatio}× • ${item.volumeCm3} cm³ vs ${garment.drapeAllowanceCm3} cm³ drape`;
    let sensorGateAlert = '';

    if (search.usesMetal) {
      if (item.isMetallic && item.metalMassG >= search.metalThreshG) {
        // Eddy-current metal detector physics: fabric bulk cannot shield magnetic eddy currents!
        const metalExcess = Math.min(25, Math.round(Math.log2(item.metalMassG / search.metalThreshG + 1) * 10));
        detectPct = clamp(82 + metalExcess + (effTargetPerc - 5) * 2 - (s.decoyShielding ? 12 : 0), 70, 99);
        sensorGateAlert = `EDDY-CURRENT METAL ALERT: ${item.metalMassG} g conductive metal triggers detector regardless of coat thickness!`;
        warnings.push(sensorGateAlert);
        physicsSummary = `Metal Mass ${item.metalMassG} g >= ${search.metalThreshG} g Threshold (Fabric Offers Zero Shielding)`;
      } else if (item.isMetallic && item.metalMassG < search.metalThreshG) {
        detectPct = clamp(24 + (effTargetPerc - effSkill) * 4 - deepConcealBonus, 4, 58);
        physicsSummary = `Tiny Metal Mass (${item.metalMassG} g < ${search.metalThreshG} g) — Often Dismissed as Belt/Zipper`;
      } else {
        // Non-metallic ceramic / polymer passes metal detector cleanly!
        const printPen = printingRatio > 0.7 ? Math.round((printingRatio - 0.65) * 28) : 0;
        detectPct = clamp(8 + printPen + (effTargetPerc - effSkill) * 3 - lightBonus - deepConcealBonus, 2, 65);
        physicsSummary = `Non-Metallic (0 g Ferrous) — Immune to Eddy-Current Detector • Visual Print ${printingRatio}×`;
      }
    } else if (search.usesXray) {
      const contrastPen = Math.round(item.xrayContrast * 24);
      detectPct = clamp(
        search.detectBasePct - 14 + contrastPen + (effTargetPerc - effSkill) * 4.5 - decoyBonus - (garment.isDeepConceal ? 10 : 0),
        8,
        98
      );
      physicsSummary = `X-Ray / mmWave Contrast ${Math.round(item.xrayContrast * 100)}%${s.decoyShielding ? ' • Decoy Clutter Mask (-18%)' : ''}`;
      if (item.xrayContrast >= 0.85 && !s.decoyShielding) {
        warnings.push('Unmistakable weapon/metal silhouette on X-ray — disguise inside dense electronics clutter or avoid screening.');
      }
    } else if (search.stripsClothing) {
      const stripDetect = garment.isDeepConceal ? (82 + (effTargetPerc - effSkill) * 4) : 97;
      detectPct = clamp(stripDetect, 45, 99);
      physicsSummary = garment.isDeepConceal
        ? 'Full Strip Search vs. False-Bottom / Deep Concealment Seam'
        : 'Full Strip Search — Garment Drape Completely Eliminated';
      if (!garment.isDeepConceal) {
        warnings.push('Strip search removes all clothing drape — only deep/false-bottom concealment has a slim chance.');
      }
    } else if (search.usesTouch) {
      // Pat-down / Frisk: rigidity + volume vs. thoroughness & deep conceal
      const rigidPen = Math.round(item.rigidity * 22 + Math.min(26, printingRatio * 14));
      detectPct = clamp(
        search.detectBasePct - 18 + rigidPen + (effTargetPerc - effSkill) * 5.0 - deepConcealBonus - lightBonus - (s.hasAccomplice ? 8 : 0),
        4,
        97
      );
      physicsSummary = `Frisk Tactile Rigidity ${Math.round(item.rigidity * 100)}% • Print ${printingRatio}× • ${search.searchSec}s Sweep`;
      if (printingRatio > 1.2) {
        warnings.push(`Rigid item (${item.volumeCm3} cm³) bulges noticeably under ${garment.label.split(' (')[0]} (${printingRatio}× drape).`);
      }
    } else {
      // Visual Glance / Printing Check
      const printAdd = printingRatio <= 0.45 ? -16 : printingRatio <= 0.85 ? 2 : Math.min(62, Math.round((printingRatio - 0.7) * 44));
      detectPct = clamp(
        search.detectBasePct + printAdd + (effTargetPerc - effSkill) * 4.5 - lightBonus - deepConcealBonus - blend.modPct,
        2,
        96
      );
      physicsSummary = `Visual Printing Ratio ${printingRatio}×${s.poorLightCover ? ' • Low-Light Mask (-12%)' : ''}`;
      if (printingRatio >= 1.15) {
        warnings.push(`Obvious outline printing (${printingRatio}× drape) — switch to a heavier jacket/overcoat or smaller item.`);
      }
    }

    const passConcealPct = Math.round(clamp(100 - detectPct, 1, 98));
    const roundedDetectPct = 100 - passConcealPct;

    if (deepConcealBonus > 0) factors.push('Deep Conceal +18%');
    if (decoyBonus > 0) factors.push(`Decoy Mask +${decoyBonus}%`);
    if (blend.modPct !== 0) factors.push(`Crowd Fit ${blend.modPct > 0 ? '+' : ''}${blend.modPct}%`);

    let verdict = 'Clean Concealment';
    let verdictTone = 'ok';
    if (passConcealPct < 35) {
      verdict = 'Likely Discovered';
      verdictTone = 'danger';
    } else if (passConcealPct < 65) {
      verdict = 'Risky Screening';
      verdictTone = 'warn';
    }

    return {
      mode: 'conceal_search',
      state: s,
      effSkill: round1(effSkill),
      actionPct: passConcealPct,
      noticePct: roundedDetectPct,
      fittsSec: search.searchSec,
      windowMarginSec: null,
      printingRatio,
      physicsSummary,
      factors,
      warnings,
      verdict,
      verdictTone
    };
  }

  // --- PICKPOCKETING / PLANTING / PALM-SWITCH ---
  // Fitts's Law Reach & Extraction Time: T = a + b * log2(2*D / W_eff)
  const reachDistCm = s.mode === 'palm_switch' ? 14 : (14 + pocket.depthCm);
  const effApertureCm = Math.max(1.2, Math.min(pocket.apertureCm, item.fittsWidthCm * 2.1));
  const idBits = Math.log2((2 * reachDistCm) / effApertureCm);
  const speedScale = clamp(1.18 - (effSkill * 0.04 + effAgi * 0.03), 0.55, 1.25) * (s.coldHandsOrImpaired ? 1.35 : 1.0);
  const fittsSec = round1(clamp((0.28 + 0.24 * Math.max(0.5, idBits) + pocket.closureDiff * 0.22) * speedScale, 0.3, 4.5));
  const windowMarginSec = round1(attn.windowSec - fittsSec);

  const timingMod = windowMarginSec >= 0.4
    ? 12
    : windowMarginSec >= 0
      ? 3
      : Math.max(-32, Math.round(windowMarginSec * 16));

  const bumpMod = (s.hasBumpDistraction && s.mode !== 'palm_switch') ? 14 : 0; // Weber's Law tactile masking!
  const accompliceMod = s.hasAccomplice ? 12 : 0;
  const lightMod = s.poorLightCover ? 8 : 0;
  const impairPen = s.coldHandsOrImpaired ? -20 : 0;
  const agiMod = Math.round((effAgi - 5) * 2.8);
  const oppMod = Math.round((effSkill - effTargetPerc) * 5.8);
  const modeShift = s.mode === 'plant_item' ? 6 : s.mode === 'palm_switch' ? 3 : 0;
  const bulkPen = Math.max(0, Math.round(item.tugForceAdd * 0.75));
  const closurePen = Math.round(pocket.closureDiff * 6.5);

  const rawAction = 52 + oppMod + agiMod + modeShift + attn.modPct + timingMod + bumpMod + accompliceMod + lightMod + blend.modPct + impairPen - closurePen - bulkPen;
  const actionPct = Math.round(clamp(rawAction, 4, 96));

  // Separate Tactile & Visual Notice Probability (can still be felt if garment is thin & no bump cover!)
  const rawNotice = 34 + (effTargetPerc - effSkill) * 4.5 + attn.noticeModPct + pocket.tugPenaltyPct + item.tugForceAdd
    - garment.tactileMaskPct - (bumpMod > 0 ? 14 : 0) - (accompliceMod > 0 ? 10 : 0) - lightMod + blend.noticeAdd
    + (windowMarginSec < 0 ? Math.min(26, Math.round(-windowMarginSec * 14)) : -6)
    + (s.coldHandsOrImpaired ? 14 : 0);
  const noticePct = Math.round(clamp(rawNotice, 3, 96));

  if (timingMod !== 0) factors.push(`Fitts Timing ${timingMod > 0 ? '+' : ''}${timingMod}%`);
  if (bumpMod > 0) factors.push('Bump Mask +14%');
  if (accompliceMod > 0) factors.push('Accomplice +12%');
  if (blend.modPct !== 0) factors.push(`Crowd Fit ${blend.modPct > 0 ? '+' : ''}${blend.modPct}%`);
  if (impairPen < 0) factors.push('Hand/Cold Impairment -20%');

  if (windowMarginSec < -0.25) {
    warnings.push(`Extraction (${fittsSec}s) exceeds gaze-diversion window (${attn.windowSec}s) — create a distraction or use an accomplice!`);
  }
  if (item.tugForceAdd >= 18 && !s.hasBumpDistraction && s.mode !== 'palm_switch') {
    warnings.push(`Heavy/rigid item (${item.massG} g) creates strong pocket tug — add a Bump/Jostle distraction to mask tactile sensation.`);
  }
  if (s.appearanceBlend === 'filthy_bloodied') {
    warnings.push('Filthy/bloodstained appearance makes targets instinctively guard their pockets (+18% suspicion).');
  }

  const physicsSummary = `Fitts ${fittsSec}s vs ${attn.windowSec}s Gaze Window (${windowMarginSec >= 0 ? '+' : ''}${windowMarginSec}s) • Garment Mask ${garment.tactileMaskPct >= 0 ? '+' : ''}${garment.tactileMaskPct}%`;

  let verdict = 'Clean Sleight Window';
  let verdictTone = 'ok';
  if (actionPct < 40 || noticePct >= 62) {
    verdict = 'High Risk — Caught Hazard';
    verdictTone = 'danger';
  } else if (actionPct < 66 || noticePct >= 38) {
    verdict = 'Tight Window — Watch Tug';
    verdictTone = 'warn';
  }

  return {
    mode: s.mode,
    state: s,
    effSkill: round1(effSkill),
    actionPct,
    noticePct,
    fittsSec,
    windowMarginSec,
    printingRatio: null,
    physicsSummary,
    factors,
    warnings,
    verdict,
    verdictTone
  };
}

/**
 * Resolve one Pickpocketing / Sleight OR Concealment vs. Search check (d100).
 * For Pickpocket/Plant/Palm: rolls Action d100 (or manual) and independent Notice d100 so
 * outcomes cleanly split into Clean Lift, Clean Abort, Lifted-but-Felt-Tug, or Caught Red-Handed!
 */
export function applySleightRoll(rawState, rawRoll = null, rng = Math.random) {
  const ev = evaluateSleightScenario(rawState);
  const next = Object.assign({}, ev.state);
  const hasCustom = rawRoll !== null && rawRoll !== '' && Number.isFinite(Number(rawRoll)) && Number(rawRoll) >= 1 && Number(rawRoll) <= 100;
  const roll = hasCustom ? Math.round(Number(rawRoll)) : (Math.floor((rng || Math.random)() * 100) + 1);

  if (ev.mode === 'conceal_search') {
    const passed = roll <= ev.actionPct;
    const crit = roll <= Math.max(4, Math.round(ev.actionPct * 0.16));
    const outcome = {
      mode: 'conceal_search',
      success: passed,
      noticed: !passed,
      roll,
      isAuto: !hasCustom,
      actionPct: ev.actionPct,
      noticePct: ev.noticePct,
      tier: crit ? 'crit_clean' : passed ? 'concealed' : 'found',
      summary: passed
        ? `${crit ? 'SEAMLESS PASS' : 'CONCEALED'} (${hasCustom ? 'Roll' : 'Auto'} ${roll} ≤ ${ev.actionPct}%) — Cleared ${SLEIGHT_SEARCH_TIERS[next.searchTier].label.split(' (')[0]} undetected!`
        : `CONTRABAND FOUND (${hasCustom ? 'Roll' : 'Auto'} ${roll} > ${ev.actionPct}%) — Searcher detected ${SLEIGHT_ITEM_PROFILES[next.itemProfile].label.split(' (')[0]}!`
    };
    next.lastRollOutcome = outcome;
    return { state: normalizeSleightState(next), evalRes: ev, outcome };
  }

  const actionOk = roll <= ev.actionPct;
  const critClean = roll <= Math.max(4, Math.round(ev.actionPct * 0.16));
  const noticeRoll = Math.floor((rng || Math.random)() * 100) + 1;
  // On clean crit, target never notices; on failed action, notice risk rises +15%
  const effNoticePct = critClean ? 0 : (actionOk ? Math.max(2, ev.noticePct - 10) : Math.min(98, ev.noticePct + 15));
  const targetNoticed = !critClean && (noticeRoll <= effNoticePct || roll >= 96);

  const verb = next.mode === 'plant_item' ? 'Planted' : next.mode === 'palm_switch' ? 'Palmed / Switched' : 'Lifted';
  let tier = 'clean_abort';
  let summary = '';
  if (actionOk && !targetNoticed) {
    tier = critClean ? 'crit_clean' : 'clean_success';
    summary = `${critClean ? 'GHOST LIFT' : 'CLEAN SUCCESS'} (${hasCustom ? 'Roll' : 'Auto'} ${roll} ≤ ${ev.actionPct}%, Notice ${noticeRoll} > ${effNoticePct}%) — ${verb} cleanly in ${ev.fittsSec}s; target suspects nothing!`;
  } else if (actionOk && targetNoticed) {
    tier = 'success_noticed';
    summary = `${verb.toUpperCase()} — TARGET FELT TUG! (${hasCustom ? 'Roll' : 'Auto'} ${roll} ≤ ${ev.actionPct}%, Notice ${noticeRoll} ≤ ${effNoticePct}%) — You got it, but the mark immediately checks their pocket / spots your hand!`;
  } else if (!actionOk && !targetNoticed) {
    tier = 'clean_abort';
    summary = `CLEAN ABORT (${hasCustom ? 'Roll' : 'Auto'} ${roll} > ${ev.actionPct}%, Notice ${noticeRoll} > ${effNoticePct}%) — Snagged / missed opening and pulled hand back before the target noticed.`;
  } else {
    tier = 'caught';
    summary = `CAUGHT RED-HANDED! (${hasCustom ? 'Roll' : 'Auto'} ${roll} > ${ev.actionPct}%, Notice ${noticeRoll} ≤ ${effNoticePct}%) — Mark grabs your wrist or raises an immediate alarm!`;
  }

  const outcome = {
    mode: ev.mode,
    success: actionOk,
    noticed: targetNoticed,
    roll,
    noticeRoll,
    isAuto: !hasCustom,
    actionPct: ev.actionPct,
    noticePct: effNoticePct,
    tier,
    summary
  };
  next.lastRollOutcome = outcome;
  return { state: normalizeSleightState(next), evalRes: ev, outcome };
}
