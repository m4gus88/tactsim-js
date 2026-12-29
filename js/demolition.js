/**
 * Large-Scale Structural Demolition Engineering Engine (zero DOM).
 * Gated by `enabledFeatures.explosiveOrdnance` (distinct from single-door/wall Breaching).
 *
 * Models (grounded in US Army FM 5-250 / ATP 3-34.82 & Kinney–Graham Airblast):
 * 1. Reinforced Concrete / Masonry Breaching:
 *    W_TNT(kg) = (R_m * 3.28084)^3 * K_mat * C_tamp * 0.453592 * N_points
 * 2. Structural Steel Cutting (Girders, Bridge Trusses, I-Beams, Cables):
 *    W_TNT(kg) = K_steel * (A_cm2 * 0.1550) * 0.453592 * m_tamp * N_points
 *    (Linear Shaped Charges cut steel at ~0.38x mass via focused Munroe copper jet;
 *     low-VoD explosives like black powder/ANFO cannot cleanly shear solid steel.)
 * 3. Timber Trestles, Pilings & Guyed Towers:
 *    External: P_lb = D_in^2 / 40; Borehole internal: P_lb = D_in^2 / 250 (6.25x less charge).
 * 4. Multi-Story Building / Span Controlled Collapse & Sequenced Firing:
 *    Evaluates delay-cap sequencing (`implosion` ~0.50*H footprint vs `directional_topple` ~1.25*H),
 *    Kinney-Graham blast radii (140 kPa lethal, 35 kPa concussion, 7 kPa glass shatter),
 *    FM 5-250 Minimum Safe Distance (open missile hazard vs missileproof cover), and Medical/Map blast hooks.
 */

import { getGameSettings, scaleSkillValue } from './settings.js';
import { computeBlastOverpressureKpa } from './explosives.js';
import {
  normalizeMedicalState,
  computeEffectiveCapabilities,
  applyWoundSpecToCombatant,
  recomputeVitalsSnapshot
} from './medical.js';

const M_TO_FT = 3.28084;
const M_TO_IN = 39.3700787;
const CM2_TO_IN2 = 0.15500031;
const LB_TO_KG = 0.45359237;

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function round1(v) {
  return Math.round((Number(v) || 0) * 10) / 10;
}

function round2(v) {
  return Math.round((Number(v) || 0) * 100) / 100;
}

export const DEMO_MODES = Object.freeze({
  concrete_breaching: {
    key: 'concrete_breaching',
    label: 'Reinforced Concrete / Masonry Pier or Wall (C = R³·K·Ct)',
    shortLabel: 'Concrete / Masonry',
    desc: 'Sever bridge piers, concrete columns, bunkers, or dam spillways using FM 5-250 cubic breaching radius formulas.'
  },
  steel_cutting: {
    key: 'steel_cutting',
    label: 'Steel Beam, Bridge Girder, Truss or Cable Cutting (P = K·A)',
    shortLabel: 'Steel Cutting',
    desc: 'Cut I-beams, steel bridge spans, suspension cables, or rail girders using high-VoD bulk contact charges or copper linear shaped charges.'
  },
  timber_tower: {
    key: 'timber_tower',
    label: 'Timber Bridge Trestle, Pilings or Radio Mast Topple',
    shortLabel: 'Timber / Mast',
    desc: 'Fell timber bridge pilings, abatis roadblocks, or guyed steel communications towers in a controlled direction.'
  },
  building_collapse: {
    key: 'building_collapse',
    label: 'Multi-Story Building / Span Sequenced Collapse',
    shortLabel: 'Building Collapse',
    desc: 'Drop a multi-story structure or multi-pier bridge span using sequenced millisecond-delay charges across multiple load-bearing columns.'
  }
});

export const DEMO_MATERIALS = Object.freeze({
  masonry_brick: {
    key: 'masonry_brick',
    label: 'Brick / Stone Masonry / Weak Concrete (K = 0.30)',
    kConcrete: 0.30,
    kSteel: 0.25,
    missileMult: 0.90,
    drillMinPerM: 8
  },
  ordinary_concrete: {
    key: 'ordinary_concrete',
    label: 'Ordinary Unreinforced Concrete (K = 0.42)',
    kConcrete: 0.42,
    kSteel: 0.30,
    missileMult: 1.0,
    drillMinPerM: 12
  },
  reinforced_concrete: {
    key: 'reinforced_concrete',
    label: 'Reinforced Concrete — Bridge Pier / Column (K = 0.58)',
    kConcrete: 0.58,
    kSteel: 0.375,
    missileMult: 1.15,
    drillMinPerM: 18
  },
  bunker_heavy_rc: {
    key: 'bunker_heavy_rc',
    label: 'Heavy Rebar Bunker / Blast-Hardened Concrete (K = 0.80)',
    kConcrete: 0.80,
    kSteel: 0.45,
    missileMult: 1.25,
    drillMinPerM: 28
  },
  structural_steel: {
    key: 'structural_steel',
    label: 'Structural Carbon Steel — I-Beam / Girder (K = 0.375 lb/in²)',
    kConcrete: 0.65,
    kSteel: 0.375,
    missileMult: 1.35,
    drillMinPerM: 22
  },
  high_alloy_cable: {
    key: 'high_alloy_cable',
    label: 'High-Tensile Steel Cable / Armored Truss (K = 0.75 lb/in²)',
    kConcrete: 0.85,
    kSteel: 0.75,
    missileMult: 1.40,
    drillMinPerM: 30
  },
  hardwood_timber: {
    key: 'hardwood_timber',
    label: 'Heavy Timber Piling / Hardwood Bridge Trestle',
    kConcrete: 0.16,
    kSteel: 0.15,
    missileMult: 0.65,
    drillMinPerM: 5
  }
});

export const DEMO_EXPLOSIVES = Object.freeze({
  c4_m112: {
    key: 'c4_m112',
    label: 'C-4 / PE-4 Plastic Explosive (RE 1.34, VoD 8,040 m/s)',
    re: 1.34,
    vodMs: 8040,
    steelShearOk: true,
    isLsc: false,
    skillMod: 4
  },
  semtex_petn: {
    key: 'semtex_petn',
    label: 'Semtex / PETN Det-Sheet (RE 1.30, VoD 7,400 m/s)',
    re: 1.30,
    vodMs: 7400,
    steelShearOk: true,
    isLsc: false,
    skillMod: 3
  },
  lsc_copper: {
    key: 'lsc_copper',
    label: 'Copper Linear Shaped Charge — LSC (2.6× Steel Cutting!)',
    re: 1.25,
    vodMs: 8100,
    steelShearOk: true,
    isLsc: true,
    skillMod: 6
  },
  tnt_block: {
    key: 'tnt_block',
    label: 'Cast TNT Demolition Blocks (RE 1.00, VoD 6,900 m/s)',
    re: 1.00,
    vodMs: 6900,
    steelShearOk: true,
    isLsc: false,
    skillMod: 0
  },
  dynamite_60: {
    key: 'dynamite_60',
    label: 'Commercial 60% Nitro Dynamite (RE 0.72, VoD 5,800 m/s)',
    re: 0.72,
    vodMs: 5800,
    steelShearOk: false,
    isLsc: false,
    skillMod: -6
  },
  anfo_bulk: {
    key: 'anfo_bulk',
    label: 'Bulk ANFO + Booster (RE 0.78, VoD 4,200 m/s — Poor on Steel)',
    re: 0.78,
    vodMs: 4200,
    steelShearOk: false,
    isLsc: false,
    skillMod: -8
  },
  black_powder: {
    key: 'black_powder',
    label: 'Confined Black Powder Kegs (RE 0.40 — Deflagrating Only!)',
    re: 0.40,
    vodMs: 450,
    steelShearOk: false,
    isLsc: false,
    skillMod: -16
  }
});

export const DEMO_TAMPING = Object.freeze({
  borehole_stemmed: {
    key: 'borehole_stemmed',
    label: 'Drilled Borehole — Stemmed Internal (Ct = 1.0, Most Efficient)',
    cTampConcrete: 1.0,
    steelMult: 0.85,
    timberInternal: true,
    setupMult: 2.6,
    missileMult: 0.72
  },
  water_gel_tamped: {
    key: 'water_gel_tamped',
    label: 'Water-Bag / Blast-Gel Tamped Surface (Ct = 1.5)',
    cTampConcrete: 1.5,
    steelMult: 0.95,
    timberInternal: false,
    setupMult: 1.35,
    missileMult: 0.88
  },
  sandbag_earth_tamped: {
    key: 'sandbag_earth_tamped',
    label: 'Sandbag / Earth-Tamped Surface Contact (Ct = 1.8)',
    cTampConcrete: 1.8,
    steelMult: 1.0,
    timberInternal: false,
    setupMult: 1.5,
    missileMult: 0.95
  },
  untamped_surface: {
    key: 'untamped_surface',
    label: 'Untamped Bare Contact Charge (Ct = 3.6, Fast Rig / Huge Blast!)',
    cTampConcrete: 3.6,
    steelMult: 1.15,
    timberInternal: false,
    setupMult: 0.65,
    missileMult: 1.25
  }
});

export const DEMO_FIRING_SYSTEMS = Object.freeze({
  dual_nonel_shocktube: {
    key: 'dual_nonel_shocktube',
    label: 'Dual-Primed NONEL Shock-Tube + Delay Caps (+10%, RF-Safe)',
    relModPct: 10,
    misfireAdd: -8,
    supportsSeq: true,
    rfHazard: false
  },
  det_cord_ring_main: {
    key: 'det_cord_ring_main',
    label: 'Det-Cord Ring Main (Simultaneous Multi-Point, +8%)',
    relModPct: 8,
    misfireAdd: -6,
    supportsSeq: false,
    rfHazard: false
  },
  electric_blasting_cap: {
    key: 'electric_blasting_cap',
    label: 'Electric Blasting Caps & Exploder Box (+4%, Stray RF/Static Risk)',
    relModPct: 4,
    misfireAdd: 2,
    supportsSeq: true,
    rfHazard: true
  },
  rf_remote_detonator: {
    key: 'rf_remote_detonator',
    label: 'Encrypted RF Remote Firing Device (+2%, Jamming Risk)',
    relModPct: 2,
    misfireAdd: 5,
    supportsSeq: true,
    rfHazard: true
  },
  time_fuse_crimped: {
    key: 'time_fuse_crimped',
    label: 'Crimped Safety Time Fuse & Igniter (-8%, Timing Jitter)',
    relModPct: -8,
    misfireAdd: 12,
    supportsSeq: false,
    rfHazard: false
  }
});

export const DEMO_COLLAPSE_PATTERNS = Object.freeze({
  implosion_sequenced: {
    key: 'implosion_sequenced',
    label: 'Inward Sequenced Implosion (Compact ~0.50×H Debris Footprint)',
    footprintMult: 0.50,
    diffAdd: 12,
    requiresSeq: true
  },
  directional_topple: {
    key: 'directional_topple',
    label: 'Directional Felling / Topple (Falls ~1.25×H Along Target Axis)',
    footprintMult: 1.25,
    diffAdd: 4,
    requiresSeq: false
  },
  simple_sever: {
    key: 'simple_sever',
    label: 'Direct Structural Sever / Drop (~0.90×H Uncontrolled Debris)',
    footprintMult: 0.90,
    diffAdd: 0,
    requiresSeq: false
  }
});

export const DEMO_SCENARIO_PRESETS = Object.freeze({
  concrete_bridge_pier: {
    key: 'concrete_bridge_pier',
    label: 'Highway Bridge — Drop Reinforced Concrete Pier (1.1 m Thick)',
    sceneName: 'Highway Bridge Concrete Pier',
    mode: 'concrete_breaching',
    material: 'reinforced_concrete',
    explosive: 'c4_m112',
    tamping: 'sandbag_earth_tamped',
    firingSystem: 'dual_nonel_shocktube',
    collapsePattern: 'simple_sever',
    breachRadiusM: 1.1,
    steelAreaCm2: 180,
    timberDiamM: 0.45,
    structureHeightM: 12,
    numPoints: 2,
    availableChargeKg: 48,
    standoffM: 320,
    behindCover: true,
    hasBlueprints: true,
    underFireOrRushed: false,
    notes: 'Two sandbag-tamped C-4 breaching charges across 1.1 m reinforced concrete bridge piers.'
  },
  steel_truss_bridge: {
    key: 'steel_truss_bridge',
    label: 'Railroad Steel Truss Bridge — Cut 4 Main I-Beam Chords (LSC)',
    sceneName: 'Rail Truss Girder Sever',
    mode: 'steel_cutting',
    material: 'structural_steel',
    explosive: 'lsc_copper',
    tamping: 'untamped_surface',
    firingSystem: 'det_cord_ring_main',
    collapsePattern: 'simple_sever',
    breachRadiusM: 0.6,
    steelAreaCm2: 260,
    timberDiamM: 0.4,
    structureHeightM: 16,
    numPoints: 4,
    availableChargeKg: 12,
    standoffM: 220,
    behindCover: true,
    hasBlueprints: true,
    underFireOrRushed: false,
    notes: 'Four copper Linear Shaped Charges tied into a simultaneous det-cord ring main sever the main load-bearing girders.'
  },
  building_implosion: {
    key: 'building_implosion',
    label: '6-Story Reinforced Concrete Building — Sequenced Implosion',
    sceneName: '6-Story Urban Implosion',
    mode: 'building_collapse',
    material: 'reinforced_concrete',
    explosive: 'dynamite_60',
    tamping: 'borehole_stemmed',
    firingSystem: 'dual_nonel_shocktube',
    collapsePattern: 'implosion_sequenced',
    breachRadiusM: 0.65,
    steelAreaCm2: 140,
    timberDiamM: 0.35,
    structureHeightM: 22,
    numPoints: 12,
    availableChargeKg: 60,
    standoffM: 180,
    behindCover: true,
    hasBlueprints: true,
    underFireOrRushed: false,
    notes: 'Drilled & stemmed borehole charges with millisecond NONEL delays pull the 22 m structure inward into its own footprint.'
  },
  radio_mast_topple: {
    key: 'radio_mast_topple',
    label: '60 m Steel Radio Tower / Timber Trestle — Directional Topple',
    sceneName: '60 m Comms Mast Topple',
    mode: 'timber_tower',
    material: 'structural_steel',
    explosive: 'c4_m112',
    tamping: 'untamped_surface',
    firingSystem: 'time_fuse_crimped',
    collapsePattern: 'directional_topple',
    breachRadiusM: 0.4,
    steelAreaCm2: 75,
    timberDiamM: 0.48,
    structureHeightM: 60,
    numPoints: 2,
    availableChargeKg: 4.5,
    standoffM: 160,
    behindCover: false,
    hasBlueprints: false,
    underFireOrRushed: true,
    notes: 'Cutting two windward anchor legs/guy-cables topples the 60 m mast ~75 m downwind; beware whipping guy wires!'
  },
  ww2_bunker_bust: {
    key: 'ww2_bunker_bust',
    label: 'WWII Fortified Concrete Bunker — Heavy TNT Satchel Demolition',
    sceneName: 'Fortified Concrete Bunker',
    mode: 'concrete_breaching',
    material: 'bunker_heavy_rc',
    explosive: 'tnt_block',
    tamping: 'untamped_surface',
    firingSystem: 'time_fuse_crimped',
    collapsePattern: 'simple_sever',
    breachRadiusM: 1.35,
    steelAreaCm2: 200,
    timberDiamM: 0.4,
    structureHeightM: 6,
    numPoints: 1,
    availableChargeKg: 120,
    standoffM: 150,
    behindCover: true,
    hasBlueprints: false,
    underFireOrRushed: true,
    notes: 'Untamped surface TNT against 1.35 m rebar bunker walls demands massive charge mass and heavy cover against flying concrete.'
  },
  custom: {
    key: 'custom',
    label: 'Custom Structural Demolition Plan',
    sceneName: 'Custom Demolition Job',
    mode: 'concrete_breaching',
    material: 'reinforced_concrete',
    explosive: 'c4_m112',
    tamping: 'sandbag_earth_tamped',
    firingSystem: 'dual_nonel_shocktube',
    collapsePattern: 'simple_sever',
    breachRadiusM: 0.85,
    steelAreaCm2: 160,
    timberDiamM: 0.45,
    structureHeightM: 10,
    numPoints: 2,
    availableChargeKg: 25,
    standoffM: 200,
    behindCover: true,
    hasBlueprints: false,
    underFireOrRushed: false,
    notes: 'Custom large-scale structural demolition scenario.'
  }
});

export function createDefaultDemolitionState() {
  const p = DEMO_SCENARIO_PRESETS.concrete_bridge_pier;
  return {
    preset: p.key,
    sceneName: p.sceneName,
    mode: p.mode,
    material: p.material,
    explosive: p.explosive,
    tamping: p.tamping,
    firingSystem: p.firingSystem,
    collapsePattern: p.collapsePattern,
    engineerSkill: 6,
    breachRadiusM: p.breachRadiusM,
    steelAreaCm2: p.steelAreaCm2,
    timberDiamM: p.timberDiamM,
    structureHeightM: p.structureHeightM,
    numPoints: p.numPoints,
    availableChargeKg: p.availableChargeKg,
    standoffM: p.standoffM,
    behindCover: p.behindCover,
    hasBlueprints: p.hasBlueprints,
    underFireOrRushed: p.underFireOrRushed,
    notes: p.notes,
    lastRollOutcome: null
  };
}

export function normalizeDemolitionState(raw) {
  const def = createDefaultDemolitionState();
  if (!raw || typeof raw !== 'object') return def;
  const pick = (k, map, fb) => (map[k] ? k : fb);
  const num = (v, min, max, fb) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  return {
    preset: pick(raw.preset, DEMO_SCENARIO_PRESETS, def.preset),
    sceneName: String(raw.sceneName || def.sceneName).slice(0, 96),
    mode: pick(raw.mode, DEMO_MODES, def.mode),
    material: pick(raw.material, DEMO_MATERIALS, def.material),
    explosive: pick(raw.explosive, DEMO_EXPLOSIVES, def.explosive),
    tamping: pick(raw.tamping, DEMO_TAMPING, def.tamping),
    firingSystem: pick(raw.firingSystem, DEMO_FIRING_SYSTEMS, def.firingSystem),
    collapsePattern: pick(raw.collapsePattern, DEMO_COLLAPSE_PATTERNS, def.collapsePattern),
    engineerSkill: round1(num(raw.engineerSkill, 1, 10, def.engineerSkill)),
    breachRadiusM: round2(num(raw.breachRadiusM, 0.15, 4.0, def.breachRadiusM)),
    steelAreaCm2: round1(num(raw.steelAreaCm2, 5, 2500, def.steelAreaCm2)),
    timberDiamM: round2(num(raw.timberDiamM, 0.10, 2.0, def.timberDiamM)),
    structureHeightM: round1(num(raw.structureHeightM, 2, 250, def.structureHeightM)),
    numPoints: Math.round(num(raw.numPoints, 1, 48, def.numPoints)),
    availableChargeKg: round2(num(raw.availableChargeKg, 0.2, 5000, def.availableChargeKg)),
    standoffM: round1(num(raw.standoffM, 2, 1500, def.standoffM)),
    behindCover: Boolean(raw.behindCover),
    hasBlueprints: Boolean(raw.hasBlueprints),
    underFireOrRushed: Boolean(raw.underFireOrRushed),
    notes: String(raw.notes || '').slice(0, 320),
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

export function buildDemolitionPullFromScene(prevState, engineer, db) {
  const cur = normalizeDemolitionState(prevState);
  if (engineer) {
    const caps = computeEffectiveCapabilities(engineer, db);
    const rawSk = Number(caps.effectiveSkill || engineer.skill || 5);
    cur.engineerSkill = clamp(Math.round(rawSk * 2) / 2, 1, 10);
  }
  return normalizeDemolitionState(cur);
}

function findKinneyRadiusM(expSpec, targetKpa, environment) {
  if (computeBlastOverpressureKpa(expSpec, { zM: 0.2 }, 0.3, environment) < targetKpa) return 0;
  let lo = 0.2;
  let hi = 1800.0;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) * 0.5;
    if (computeBlastOverpressureKpa(expSpec, { zM: 0.2 }, mid, environment) >= targetKpa) lo = mid;
    else hi = mid;
  }
  return round1((lo + hi) * 0.5);
}

/**
 * Evaluate FM 5-250 required charge mass, charge ratio, rigging time, Kinney-Graham blast radii,
 * Minimum Safe Distance (MSD), structural debris collapse radius, and execution d100 odds.
 */
export function evaluateDemolitionScenario(rawState, environment = null) {
  const s = normalizeDemolitionState(rawState);
  const mode = DEMO_MODES[s.mode];
  const mat = DEMO_MATERIALS[s.material];
  const exp = DEMO_EXPLOSIVES[s.explosive];
  const tamp = DEMO_TAMPING[s.tamping];
  const fire = DEMO_FIRING_SYSTEMS[s.firingSystem];
  const pat = DEMO_COLLAPSE_PATTERNS[s.collapsePattern];
  const effSkill = clamp(scaleSkillValue(s.engineerSkill, getGameSettings()), 1, 10);

  const warnings = [];
  const factors = [`Eng Skill ${effSkill.toFixed(1)}`, `${s.numPoints} charge pt${s.numPoints > 1 ? 's' : ''}`];

  // 1. Required TNT-equivalent charge per placement point (kg) via FM 5-250 formulas
  let reqTntPerPointKg = 0;
  let formulaLabel = '';
  let physicsBlocked = false;

  if (s.mode === 'steel_cutting') {
    const areaIn2 = s.steelAreaCm2 * CM2_TO_IN2;
    const baseTntKg = mat.kSteel * areaIn2 * LB_TO_KG * tamp.steelMult;
    // Copper Linear Shaped Charge focuses a Munroe jet requiring ~0.38x bulk TNT equivalent
    const lscFactor = exp.isLsc ? 0.38 : 1.0;
    reqTntPerPointKg = Math.max(0.22, baseTntKg * lscFactor);
    formulaLabel = `Steel Cut P = K·A (${mat.kSteel} lb/in² × ${round1(areaIn2)} in²${exp.isLsc ? ' × 0.38 LSC' : ''})`;
    if (!exp.steelShearOk) {
      warnings.push(`${exp.label.split(' (')[0]} has low VoD (${exp.vodMs} m/s) — poor brisance for shearing structural steel (-26%)!`);
      if (exp.key === 'black_powder') {
        physicsBlocked = true;
        warnings.push('HARD BLOCK: Deflagrating Black Powder cannot shear solid steel beams!');
      }
    }
  } else if (s.mode === 'timber_tower') {
    if (s.material === 'structural_steel' || s.material === 'high_alloy_cable') {
      const areaIn2 = s.steelAreaCm2 * CM2_TO_IN2;
      const lscFactor = exp.isLsc ? 0.38 : 1.0;
      reqTntPerPointKg = Math.max(0.20, mat.kSteel * areaIn2 * LB_TO_KG * lscFactor);
      formulaLabel = `Steel Mast Leg Cut P = K·A (${round1(areaIn2)} in²)`;
      if (exp.key === 'black_powder') {
        physicsBlocked = true;
        warnings.push('HARD BLOCK: Black powder cannot cut steel tower legs or guy cables!');
      }
    } else {
      const dIn = s.timberDiamM * M_TO_IN;
      // FM 5-250 timber: external D_in^2 / 40 lb, internal borehole D_in^2 / 250 lb
      const lbPerPoint = tamp.timberInternal ? (dIn * dIn) / 250 : (dIn * dIn) / 40;
      reqTntPerPointKg = Math.max(0.10, lbPerPoint * LB_TO_KG);
      formulaLabel = tamp.timberInternal
        ? `Timber Borehole P = D_in²/250 (D=${s.timberDiamM} m / ${round1(dIn)} in)`
        : `Timber External P = D_in²/40 (D=${s.timberDiamM} m / ${round1(dIn)} in)`;
    }
  } else {
    // Concrete / Masonry Pier or Multi-Story Building Collapse: FM 5-250 C = R^3 * K * Ct
    const rFt = s.breachRadiusM * M_TO_FT;
    const rawTntPerPt = Math.pow(rFt, 3) * mat.kConcrete * tamp.cTampConcrete * LB_TO_KG;
    reqTntPerPointKg = Math.max(0.45, rawTntPerPt);
    formulaLabel = `Breaching C = R³·K·Ct (R=${s.breachRadiusM} m, K=${mat.kConcrete}, Ct=${tamp.cTampConcrete})`;
    if (exp.key === 'black_powder' && !tamp.timberInternal) {
      warnings.push('Untamped Black Powder vents harmlessly on open concrete — stem inside drilled boreholes!');
    }
  }

  const requiredTntTotalKg = round2(reqTntPerPointKg * s.numPoints);
  const requiredChargeKg = round2(requiredTntTotalKg / Math.max(0.35, exp.re));
  const actualTntTotalKg = round2(s.availableChargeKg * exp.re);
  const chargeRatio = round2(s.availableChargeKg / Math.max(0.05, requiredChargeKg));

  // 2. Setup / Rigging Time (minutes)
  const drillTimePerPt = tamp.timberInternal ? (mat.drillMinPerM * Math.max(0.3, s.breachRadiusM)) : 0;
  const baseRigMin = (6 * tamp.setupMult + drillTimePerPt) * Math.pow(s.numPoints, 0.85);
  const skillTimeScale = clamp(1.35 - 0.07 * effSkill, 0.65, 1.35);
  const setupTimeMin = Math.round(Math.max(4, baseRigMin * skillTimeScale * (s.hasBlueprints ? 0.78 : 1.0) * (s.underFireOrRushed ? 0.70 : 1.0)));

  // 3. Blast & Minimum Safe Distance (Kinney–Graham + FM 5-250 Missile MSD)
  const expSpec = {
    id: `exp_demo_${s.mode}`,
    name: `${s.sceneName} (${round1(s.availableChargeKg)} kg ${exp.key.toUpperCase()})`,
    category: 'frag',
    fillerMassG: Math.round(s.availableChargeKg * 1000),
    caseMassG: 0,
    fragCount: 0,
    tntEquiv: exp.re
  };
  const lethalBlastM = findKinneyRadiusM(expSpec, 140, environment);
  const concussionBlastM = findKinneyRadiusM(expSpec, 35, environment);
  const glassShatterM = findKinneyRadiusM(expSpec, 7, environment);
  const standoffOverpressureKpa = round1(computeBlastOverpressureKpa(expSpec, { zM: 0.2 }, s.standoffM, environment));

  const cbrtTnt = Math.cbrt(Math.max(0.25, actualTntTotalKg));
  const msdOpenM = Math.round(Math.max(30, 85 * cbrtTnt * mat.missileMult * tamp.missileMult));
  const msdCoverM = Math.round(Math.max(15, 22 * cbrtTnt * mat.missileMult));
  const activeMsdM = s.behindCover ? msdCoverM : msdOpenM;
  const insideDangerZone = s.standoffM < activeMsdM;

  // 4. Structural Debris Collapse Footprint (m)
  const collapseRadiusM = round1(Math.max(4, s.structureHeightM * pat.footprintMult + cbrtTnt * 1.8));

  // 5. Success / Execution Probability (d100)
  let chargeMod = 0;
  if (chargeRatio >= 1.25) chargeMod = 12;
  else if (chargeRatio >= 1.0) chargeMod = Math.round((chargeRatio - 1.0) * 48);
  else if (chargeRatio >= 0.70) chargeMod = -Math.round((1.0 - chargeRatio) * 85);
  else chargeMod = -Math.min(58, Math.round(26 + (0.70 - chargeRatio) * 75));

  let seqPen = 0;
  if (pat.requiresSeq && !fire.supportsSeq) {
    seqPen = 24;
    warnings.push(`${pat.label.split(' (')[0]} requires millisecond delay caps — ${fire.label.split(' (')[0]} cannot sequence delays (-24%)!`);
  }
  const lowVodPen = (s.mode === 'steel_cutting' && !exp.steelShearOk) ? 26 : 0;
  const bpMod = s.hasBlueprints ? 10 : -4;
  const rushPen = s.underFireOrRushed ? 18 : 0;
  const complexityPen = Math.round(Math.max(0, (s.numPoints - 4) * 1.1)) + pat.diffAdd;
  const bpUntampedPen = (exp.key === 'black_powder' && !tamp.timberInternal) ? 22 : 0;

  let executionPct = Math.round(clamp(
    58 + (effSkill - 5) * 7.2 + exp.skillMod + fire.relModPct + chargeMod + bpMod - seqPen - lowVodPen - rushPen - complexityPen - bpUntampedPen,
    4,
    97
  ));
  if (physicsBlocked) executionPct = 4;

  const misfireRiskPct = Math.round(clamp(12 + fire.misfireAdd + (s.underFireOrRushed ? 12 : 0) + (s.numPoints >= 8 ? 6 : 0) - (effSkill - 5) * 2.2, 2, 65));

  if (chargeRatio < 0.95) {
    warnings.push(`Under-charged (${round1(chargeRatio * 100)}% of required ${requiredChargeKg} kg) — high risk of partial damage / hanging collapse!`);
  }
  if (insideDangerZone) {
    warnings.push(`STANDOFF UNSAFE (${s.standoffM} m < ${activeMsdM} m MSD${s.behindCover ? ' behind cover' : ' in open'}) — flying concrete/steel debris & ${standoffOverpressureKpa} kPa blast!`);
  }
  if (s.standoffM < collapseRadiusM) {
    warnings.push(`Firing position (${s.standoffM} m) is INSIDE structural collapse debris footprint (${collapseRadiusM} m)!`);
  }
  if (fire.rfHazard && s.underFireOrRushed) {
    warnings.push('Electric/RF caps under tactical radios or rushed wiring elevate stray-current / premature risk!');
  }

  factors.push(`Charge ${round1(chargeRatio * 100)}% (${s.availableChargeKg}/${requiredChargeKg} kg)`);
  if (s.hasBlueprints) factors.push('Blueprints +10%');
  if (rushPen > 0) factors.push(`Rushed/Fire -${rushPen}%`);
  if (fire.relModPct !== 0) factors.push(`Firing ${fire.relModPct > 0 ? '+' : ''}${fire.relModPct}%`);

  let verdict = 'Clean Demolition Plan';
  let verdictTone = 'ok';
  if (physicsBlocked || executionPct < 35 || insideDangerZone) {
    verdict = physicsBlocked ? 'PHYSICS BLOCKED' : (insideDangerZone ? 'UNSAFE STANDOFF / MSD' : 'HIGH FAILURE RISK');
    verdictTone = 'danger';
  } else if (executionPct < 68 || chargeRatio < 0.98) {
    verdict = 'Marginal / Partial Risk';
    verdictTone = 'warn';
  }

  return {
    mode: s.mode,
    state: s,
    effSkill: round1(effSkill),
    formulaLabel,
    physicsBlocked,
    reqTntPerPointKg: round2(reqTntPerPointKg),
    requiredTntTotalKg,
    requiredChargeKg,
    actualTntTotalKg,
    chargeRatio,
    setupTimeMin,
    lethalBlastM,
    concussionBlastM,
    glassShatterM,
    standoffOverpressureKpa,
    msdOpenM,
    msdCoverM,
    activeMsdM,
    insideDangerZone,
    collapseRadiusM,
    executionPct,
    misfireRiskPct,
    expSpec,
    factors,
    warnings,
    verdict,
    verdictTone
  };
}

export function buildDemolitionBlastWoundSpec(rawState, environment = null, isPremature = false) {
  const ev = evaluateDemolitionScenario(rawState, environment);
  const s = ev.state;
  const distM = isPremature ? 1.8 : Math.max(2, s.standoffM);
  const rawKpa = computeBlastOverpressureKpa(ev.expSpec, { zM: 0.2 }, distM, environment);
  const effKpa = round1(rawKpa * (!isPremature && s.behindCover ? 0.35 : 1.0));
  const hitByDebris = !isPremature && (s.standoffM < ev.collapseRadiusM || s.standoffM < ev.activeMsdM);

  const incapPct = Math.round(clamp(effKpa * 0.55 + (isPremature ? 55 : hitByDebris ? 38 : 12), 14, 99));
  const unconPct = Math.round(clamp(effKpa * 0.32 + (isPremature ? 35 : hitByDebris ? 18 : 4), 4, 96));

  return {
    label: isPremature
      ? `Premature Demolition Blast (${round1(s.availableChargeKg)} kg)`
      : `Demolition Blast / Debris (${distM} m, ${effKpa} kPa)`,
    hitZone: 'Whole Body / Thorax',
    summary: isPremature
      ? `Catastrophic Close-Range Demolition Blast (${effKpa} kPa)`
      : hitByDebris
        ? `Falling Structural Debris & Blast Shock (${effKpa} kPa @ ${distM} m)`
        : `Overpressure Concussion & Flying Shrapnel (${effKpa} kPa @ ${distM} m)`,
    incapPct,
    unconsciousPct: unconPct,
    bleedExtremityMlSec: isPremature ? 4.5 : (hitByDebris ? 2.2 : 0.6),
    bleedPackableMlSec: isPremature ? 3.0 : (hitByDebris ? 1.2 : 0),
    bleedInternalMlSec: effKpa >= 80 ? 3.5 : (effKpa >= 35 ? 1.2 : 0.2),
    painAdd: Math.round(clamp(20 + effKpa * 0.4 + (hitByDebris ? 18 : 0), 18, 85)),
    concussionAdd: Math.round(clamp(12 + effKpa * 0.5, 10, 75)),
    flags: [
      isPremature ? 'Premature Detonation' : 'Demolition Blast',
      ...(hitByDebris ? ['Structural Debris Impact'] : []),
      ...(effKpa >= 35 ? ['Blast Barotrauma'] : [])
    ]
  };
}

/**
 * Resolve Demolition Execution (d100): Clean Collapse, Partial Damage, Misfire/Dud, or Premature Detonation.
 */
export function resolveDemolitionRoll(rawState, rawRoll = null, environment = null, rng = Math.random) {
  const ev = evaluateDemolitionScenario(rawState, environment);
  const next = Object.assign({}, ev.state);
  const hasCustom = rawRoll !== null && rawRoll !== '' && Number.isFinite(Number(rawRoll)) && Number(rawRoll) >= 1 && Number(rawRoll) <= 100;
  const roll = hasCustom ? Math.round(Number(rawRoll)) : (Math.floor((rng || Math.random)() * 100) + 1);
  const r2 = Math.floor((rng || Math.random)() * 100) + 1;

  const success = roll <= ev.executionPct && !ev.physicsBlocked;
  const crit = success && roll <= Math.max(4, Math.round(ev.executionPct * 0.16));

  let tier = 'clean_drop';
  let detail = '';
  let woundSpec = null;

  if (success) {
    tier = crit ? 'textbook_drop' : 'clean_drop';
    detail = crit
      ? `TEXTBOOK STRUCTURAL DROP! Structure severed cleanly inside ${ev.collapseRadiusM} m footprint with minimal stray ejecta.`
      : `TARGET DEMOLISHED! Load-bearing members severed (${round1(ev.chargeRatio * 100)}% charge); debris collapsed across ~${ev.collapseRadiusM} m radius.`;
    if (ev.insideDangerZone || next.standoffM < ev.collapseRadiusM) {
      woundSpec = buildDemolitionBlastWoundSpec(next, environment, false);
      detail += ` WARNING: Firing team at ${next.standoffM} m caught inside danger zone (${ev.standoffOverpressureKpa} kPa / flying debris) — click Apply → Medical!`;
    }
  } else {
    const premature = roll >= 97 || (DEMO_FIRING_SYSTEMS[next.firingSystem].rfHazard && next.underFireOrRushed && roll >= 95);
    if (premature) {
      tier = 'premature_blast';
      woundSpec = buildDemolitionBlastWoundSpec(next, environment, true);
      detail = `PREMATURE / STRAY-CURRENT DETONATION WHILE RIGGING! ${woundSpec.summary}. Click Apply → Medical or Detonate on Map!`;
    } else if (r2 <= ev.misfireRiskPct && !ev.physicsBlocked) {
      tier = 'misfire_dud';
      detail = next.firingSystem === 'time_fuse_crimped'
        ? `MISFIRE / PARTIAL CIRCUIT FAILURE! Firing line broke or failed to initiate — enforce 30-min wait before approaching live UXO!`
        : `MISFIRE / PARTIAL DETONATION! Only part of the charge array fired — structure unstable with live unexploded charges remaining!`;
    } else {
      tier = 'partial_damage';
      detail = ev.physicsBlocked
        ? `CHARGE INEFFECTIVE — explosive cannot shear this structural material; minor surface scarring only.`
        : `PARTIAL DAMAGE / HANGING COLLAPSE! Structure cracked and leaning dangerously (insufficient shear / mistimed sequence) — requires secondary shot.`;
    }
  }

  const outcome = {
    tier,
    success,
    roll,
    isAuto: !hasCustom,
    chancePct: ev.executionPct,
    woundSpec,
    summary: `${tier === 'textbook_drop' ? 'TEXTBOOK DROP' : tier === 'clean_drop' ? 'TARGET DEMOLISHED' : tier === 'premature_blast' ? 'PREMATURE BLAST!' : tier === 'misfire_dud' ? 'MISFIRE / UXO' : 'PARTIAL DAMAGE'} (${hasCustom ? 'Roll' : 'Auto'} ${roll} ${success ? '≤' : '>'} ${ev.executionPct}%) — ${detail}`
  };
  next.lastRollOutcome = outcome;
  return { state: normalizeDemolitionState(next), evalRes: ev, outcome };
}

export function applyDemolitionOutcomeToCombatant(combatant, rawState, outcome = null, environment = null) {
  if (!combatant) return null;
  const ev = evaluateDemolitionScenario(rawState, environment);
  const res = outcome || ev.state.lastRollOutcome;
  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  if (combatant.medical.consciousness === 'dead') {
    return { applied: false, note: `${combatant.name} is deceased.` };
  }
  const wSpec = res?.woundSpec || buildDemolitionBlastWoundSpec(ev.state, environment, res?.tier === 'premature_blast');
  applyWoundSpecToCombatant(combatant, wSpec, null);
  recomputeVitalsSnapshot(combatant.medical);
  return {
    applied: true,
    note: `${combatant.name}: ${wSpec.summary}`
  };
}
