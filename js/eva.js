/**
 * Zero-G EVA, Orbital Maneuvering & Hull Breach Decompression Engine (zero DOM).
 * Gated by `enabledFeatures.scifiRules`.
 *
 * Models:
 * 1. Thruster Delta-V Budget & Rotational Spin-Arrest:
 *    - Transfer delta-v = 2 * (d / t) + v_rel
 *    - Spin-arrest delta-v = (I * omega) / (m_tot * r_thruster) where I = (1/12) * m_tot * L^2
 *    - Vestibular disorientation penalty above 15 RPM; G-LOC risk above 60 RPM.
 * 2. Spacesuit O2 Supply & CO2 Scrubber Endurance:
 *    - Scales metabolic O2 burn and CO2 scrubber depletion by exertion tier & suit architecture
 *      (Shirt-Sleeve Unsuited -> IVA Pressure Suit -> Modern EMU -> Sci-Fi MCP Biosuit -> Heavy Power EVA).
 * 3. Sonic Choked-Flow Compartment Decompression:
 *    - P(t) = P0 * exp(-t / tau), tau = V_cabin / (Cd * A_breach * c_star), c_star ≈ 235.6 m/s (air @ 20°C).
 *    - Computes exact time to 250 hPa Hypoxia threshold and 62.5 hPa Armstrong Ebullism Limit,
 *      plus aerodynamic breach suction force F = ΔP * A (N).
 * 4. Medical Integration:
 *    - Commits `vacuum_ebullism` (`js/conditions.js`), `hypoxiaPoisonLoad`, `pneumoSeverity`,
 *      exertion fatigue, thermal drift, or hull-collision blunt trauma directly to `combatant.medical`.
 */

import { getGameSettings, scaleSkillValue } from './settings.js';
import { addOrUpdateCondition } from './conditions.js';
import { applyExertionToMedicalState } from './fatigue.js';
import { computeCombatantInventorySummary } from './inventory.js';
import { getEffectiveNonCombatSkill } from './character-gen.js';
import {
  normalizeMedicalState,
  computeEffectiveCapabilities,
  applyWoundSpecToCombatant,
  recomputeVitalsSnapshot
} from './medical.js';

const C_STAR_AIR = 235.6; // Choked sonic discharge velocity constant for diatomic air (~20°C, m/s)
const CD_ORIFICE = 0.65;  // Sharp-edged hull puncture discharge coefficient
const ARMSTRONG_HPA = 62.5;
const HYPOXIA_HPA = 250.0;

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function round1(v) {
  return Math.round((Number(v) || 0) * 10) / 10;
}

function round2(v) {
  return Math.round((Number(v) || 0) * 100) / 100;
}

export const EVA_MODES = Object.freeze({
  hull_breach_repair: {
    key: 'hull_breach_repair',
    label: 'Compartment Hull Breach Patch & Decompression',
    shortLabel: 'Hull Breach',
    usesDecomp: true,
    usesThruster: false,
    desc: 'Seal an active hull puncture against exponential cabin depressurization P(t) = P₀·e^(-t/τ) and suction force before hitting the Armstrong limit.'
  },
  eva_maneuver: {
    key: 'eva_maneuver',
    label: 'Zero-G Thruster Transfer & Tumble Spin-Arrest',
    shortLabel: 'EVA Thrusters',
    usesDecomp: false,
    usesThruster: true,
    desc: 'Cross open vacuum between hulls, match relative drift velocity, or arrest an uncontrolled spin within your thruster Δv propellant budget.'
  },
  suit_breach_survival: {
    key: 'suit_breach_survival',
    label: 'EVA Suit Puncture, O₂ Leak & Airlock Sprint',
    shortLabel: 'Suit Breach',
    usesDecomp: true,
    usesThruster: true,
    desc: 'Patch a torn spacesuit seal or sprint to an airlock before choked-flow suit leakage exhausts emergency O₂ and drops below 62.5 hPa.'
  },
  external_docking_ops: {
    key: 'external_docking_ops',
    label: 'External Hull Repair, Airlock Override & Tethered EVA',
    shortLabel: 'Hull Work / EVA',
    usesDecomp: false,
    usesThruster: true,
    desc: 'Perform delicate mechanical or electrical work on a ship exterior while managing glove stiffness, reaction torque, solar glare, and scrubber endurance.'
  }
});

export const EVA_SUIT_PRESETS = Object.freeze({
  unsuited_shirt_sleeve: {
    key: 'unsuited_shirt_sleeve',
    label: 'No Spacesuit / Shirt-Sleeve Crew (NO VACUUM SEAL!)',
    vacuumSealed: false,
    suitMassKg: 0,
    o2CapMin: 0,
    scrubberCapMin: 0,
    glovePenPct: 0,
    defaultDeltaVMs: 0,
    suitVolM3: 0.0
  },
  iva_pressure_suit: {
    key: 'iva_pressure_suit',
    label: 'IVA Launch / Emergency Pressure Suit (30 min O₂, Flexible)',
    vacuumSealed: true,
    suitMassKg: 14,
    o2CapMin: 30,
    scrubberCapMin: 45,
    glovePenPct: -4,
    defaultDeltaVMs: 0,
    suitVolM3: 0.06
  },
  modern_emu_eva: {
    key: 'modern_emu_eva',
    label: 'Hard-Torso EMU / SAFER EVA Suit (420 min O₂, Stiff Gloves)',
    vacuumSealed: true,
    suitMassKg: 58,
    o2CapMin: 420,
    scrubberCapMin: 360,
    glovePenPct: -12,
    defaultDeltaVMs: 12,
    suitVolM3: 0.09
  },
  scifi_mcp_biosuit: {
    key: 'scifi_mcp_biosuit',
    label: 'Sci-Fi Mechanical Counter-Pressure Biosuit (360 min O₂, High Dex)',
    vacuumSealed: true,
    suitMassKg: 18,
    o2CapMin: 360,
    scrubberCapMin: 360,
    glovePenPct: 6,
    defaultDeltaVMs: 25,
    suitVolM3: 0.03
  },
  heavy_power_eva: {
    key: 'heavy_power_eva',
    label: 'Heavy Armored / Powered Orbital Rig (720 min O₂, 45 m/s MMU)',
    vacuumSealed: true,
    suitMassKg: 115,
    o2CapMin: 720,
    scrubberCapMin: 600,
    glovePenPct: -6,
    defaultDeltaVMs: 45,
    suitVolM3: 0.14
  }
});

export const EVA_EXERTION_LEVELS = Object.freeze({
  rest_drift: {
    key: 'rest_drift',
    label: 'Calm Drift / Minimal Effort (0.6× O₂ Burn)',
    burnMult: 0.60,
    fatAdd: 4
  },
  moderate_work: {
    key: 'moderate_work',
    label: 'Steady EVA Tool Work / Traversing (1.0× O₂ Burn)',
    burnMult: 1.0,
    fatAdd: 12
  },
  heavy_wrenching: {
    key: 'heavy_wrenching',
    label: 'Heavy Structural Wrestling / Breach Bracing (1.8× O₂ Burn)',
    burnMult: 1.80,
    fatAdd: 24
  },
  panic_sprint: {
    key: 'panic_sprint',
    label: 'Panic / Max-Effort Airlock Sprint (2.6× O₂ Burn, High CO₂!)',
    burnMult: 2.60,
    fatAdd: 36
  }
});

export const EVA_REPAIR_TOOLS = Object.freeze({
  improvised_tape: {
    key: 'improvised_tape',
    label: 'Improvised Duct Tape / Cargo Plate (-16%)',
    modPct: -16,
    timeMult: 1.35
  },
  standard_eva_kit: {
    key: 'standard_eva_kit',
    label: 'Standard EVA Tether, Magnetic Patch & Sealant Kit (+4%)',
    modPct: 4,
    timeMult: 1.0
  },
  quick_foam_patch: {
    key: 'quick_foam_patch',
    label: 'Rapid-Cure Vacuum Foam & Toggle-Plate Kit (+14%, Fast Seal)',
    modPct: 14,
    timeMult: 0.65
  },
  plasma_weld_rig: {
    key: 'plasma_weld_rig',
    label: 'Industrial Vacuum Laser/Arc Welder & Mag-Clamps (+18%)',
    modPct: 18,
    timeMult: 0.85
  }
});

export const EVA_LIGHT_THERMAL = Object.freeze({
  nominal_lit: {
    key: 'nominal_lit',
    label: 'Nominal Orbital Worklight / Indirect Sun (+0%)',
    modPct: 0,
    tempDriftC: 0
  },
  harsh_solar_glare: {
    key: 'harsh_solar_glare',
    label: 'Harsh Direct Solar Glare (+120°C Hull, Visor Washout, -8%)',
    modPct: -8,
    tempDriftC: 0.6
  },
  orbital_eclipse_dark: {
    key: 'orbital_eclipse_dark',
    label: 'Deep Eclipse Shadow (-150°C Cryo Hull, Helmet Lamps Only, -12%)',
    modPct: -12,
    tempDriftC: -0.9
  },
  micrometeor_debris: {
    key: 'micrometeor_debris',
    label: 'Active Debris / Kessler Shrapnel Field (-18%, Suit Tear Hazard)',
    modPct: -18,
    tempDriftC: -0.4
  }
});

export const EVA_SCENARIO_PRESETS = Object.freeze({
  cabin_micrometeor_breach: {
    key: 'cabin_micrometeor_breach',
    label: 'Cabin Breach — Seal 45 cm² Micrometeoroid Hole (Shirt-Sleeve Crew!)',
    sceneName: 'Deck-2 Hull Puncture',
    mode: 'hull_breach_repair',
    suit: 'unsuited_shirt_sleeve',
    exertion: 'heavy_wrenching',
    toolKit: 'quick_foam_patch',
    environmentKey: 'nominal_lit',
    cabinVolumeM3: 48,
    breachAreaCm2: 45,
    startPressureHpa: 1013,
    taskDurationSec: 35,
    transferDistM: 0,
    transferTimeSec: 30,
    relDriftMs: 0,
    tumbleRpm: 0,
    deltaVBudgetMs: 0,
    missionElapsedMin: 5,
    tethered: true,
    notes: 'Unsuited crew racing exponential decompression P(t)=P₀e^(-t/τ) before cabin hits 250 hPa hypoxia and 62.5 hPa Armstrong limit.'
  },
  untethered_tumble_rescue: {
    key: 'untethered_tumble_rescue',
    label: 'Untethered Adrift — Arrest 24 RPM Tumble & 45 m Thruster Return',
    sceneName: 'Untethered MMU Spin Recovery',
    mode: 'eva_maneuver',
    suit: 'modern_emu_eva',
    exertion: 'panic_sprint',
    toolKit: 'standard_eva_kit',
    environmentKey: 'harsh_solar_glare',
    cabinVolumeM3: 40,
    breachAreaCm2: 0,
    startPressureHpa: 0,
    taskDurationSec: 40,
    transferDistM: 45,
    transferTimeSec: 30,
    relDriftMs: 1.8,
    tumbleRpm: 24,
    deltaVBudgetMs: 12,
    missionElapsedMin: 140,
    tethered: false,
    notes: 'Blast knocked astronaut off the hull at 1.8 m/s with a dizzying 24 RPM tumble — arrest spin and fly back before SAFER Δv runs dry.'
  },
  suit_tear_airlock_dash: {
    key: 'suit_tear_airlock_dash',
    label: 'Suit Breach — Patch 1.8 cm² Shrapnel Tear in Biosuit & Reach Airlock',
    sceneName: 'Spacesuit Shrapnel Leak',
    mode: 'suit_breach_survival',
    suit: 'scifi_mcp_biosuit',
    exertion: 'panic_sprint',
    toolKit: 'standard_eva_kit',
    environmentKey: 'micrometeor_debris',
    cabinVolumeM3: 0.45,
    breachAreaCm2: 1.8,
    startPressureHpa: 340,
    taskDurationSec: 18,
    transferDistM: 22,
    transferTimeSec: 18,
    relDriftMs: 0.4,
    tumbleRpm: 4,
    deltaVBudgetMs: 25,
    missionElapsedMin: 95,
    tethered: false,
    notes: 'Small 1.8 cm² pressure tear drains suit atmosphere rapidly — slap an adhesive seal over the breach or reach the airlock!'
  },
  eclipse_airlock_override: {
    key: 'eclipse_airlock_override',
    label: 'External Hull Ops — Eclipse Manual Airlock Override on Rotating Ship',
    sceneName: 'Eclipse Exterior Airlock Override',
    mode: 'external_docking_ops',
    suit: 'heavy_power_eva',
    exertion: 'moderate_work',
    toolKit: 'plasma_weld_rig',
    environmentKey: 'orbital_eclipse_dark',
    cabinVolumeM3: 60,
    breachAreaCm2: 0,
    startPressureHpa: 0,
    taskDurationSec: 120,
    transferDistM: 18,
    transferTimeSec: 25,
    relDriftMs: 0.6,
    tumbleRpm: 6,
    deltaVBudgetMs: 45,
    missionElapsedMin: 210,
    tethered: true,
    notes: 'Working in pitch-black -150°C orbital shadow with armored EVA gloves while matching a slowly rotating hull.'
  },
  custom: {
    key: 'custom',
    label: 'Custom Zero-G EVA / Hull Breach Scenario',
    sceneName: 'Custom Zero-G EVA',
    mode: 'hull_breach_repair',
    suit: 'modern_emu_eva',
    exertion: 'moderate_work',
    toolKit: 'standard_eva_kit',
    environmentKey: 'nominal_lit',
    cabinVolumeM3: 50,
    breachAreaCm2: 30,
    startPressureHpa: 1013,
    taskDurationSec: 30,
    transferDistM: 20,
    transferTimeSec: 25,
    relDriftMs: 0.5,
    tumbleRpm: 0,
    deltaVBudgetMs: 12,
    missionElapsedMin: 60,
    tethered: true,
    notes: 'Custom orbital EVA, thruster maneuver, or hull decompression scenario.'
  }
});

export function createDefaultEvaState() {
  const p = EVA_SCENARIO_PRESETS.cabin_micrometeor_breach;
  return {
    preset: p.key,
    sceneName: p.sceneName,
    mode: p.mode,
    suit: p.suit,
    exertion: p.exertion,
    toolKit: p.toolKit,
    environmentKey: p.environmentKey,
    evaSkill: 6,
    agility: 5,
    bodyMassKg: 78,
    kitMassKg: 10,
    cabinVolumeM3: p.cabinVolumeM3,
    breachAreaCm2: p.breachAreaCm2,
    startPressureHpa: p.startPressureHpa,
    taskDurationSec: p.taskDurationSec,
    transferDistM: p.transferDistM,
    transferTimeSec: p.transferTimeSec,
    relDriftMs: p.relDriftMs,
    tumbleRpm: p.tumbleRpm,
    deltaVBudgetMs: p.deltaVBudgetMs,
    missionElapsedMin: p.missionElapsedMin,
    tethered: p.tethered,
    notes: p.notes,
    lastRollOutcome: null
  };
}

export function normalizeEvaState(raw) {
  const def = createDefaultEvaState();
  if (!raw || typeof raw !== 'object') return def;
  const pick = (k, map, fb) => (map[k] ? k : fb);
  const num = (v, min, max, fb) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  return {
    preset: pick(raw.preset, EVA_SCENARIO_PRESETS, def.preset),
    sceneName: String(raw.sceneName || def.sceneName).slice(0, 96),
    mode: pick(raw.mode, EVA_MODES, def.mode),
    suit: pick(raw.suit, EVA_SUIT_PRESETS, def.suit),
    exertion: pick(raw.exertion, EVA_EXERTION_LEVELS, def.exertion),
    toolKit: pick(raw.toolKit, EVA_REPAIR_TOOLS, def.toolKit),
    environmentKey: pick(raw.environmentKey, EVA_LIGHT_THERMAL, def.environmentKey),
    evaSkill: round1(num(raw.evaSkill, 1, 10, def.evaSkill)),
    agility: round1(num(raw.agility, 1, 10, def.agility)),
    bodyMassKg: round1(num(raw.bodyMassKg, 35, 180, def.bodyMassKg)),
    kitMassKg: round1(num(raw.kitMassKg, 0, 120, def.kitMassKg)),
    cabinVolumeM3: round2(num(raw.cabinVolumeM3, 0.05, 5000, def.cabinVolumeM3)),
    breachAreaCm2: round2(num(raw.breachAreaCm2, 0, 20000, def.breachAreaCm2)),
    startPressureHpa: round1(num(raw.startPressureHpa, 0, 1500, def.startPressureHpa)),
    taskDurationSec: round1(num(raw.taskDurationSec, 2, 3600, def.taskDurationSec)),
    transferDistM: round1(num(raw.transferDistM, 0, 2000, def.transferDistM)),
    transferTimeSec: round1(num(raw.transferTimeSec, 2, 1800, def.transferTimeSec)),
    relDriftMs: round2(num(raw.relDriftMs, 0, 40, def.relDriftMs)),
    tumbleRpm: round1(num(raw.tumbleRpm, 0, 120, def.tumbleRpm)),
    deltaVBudgetMs: round1(num(raw.deltaVBudgetMs, 0, 200, def.deltaVBudgetMs)),
    missionElapsedMin: round1(num(raw.missionElapsedMin, 0, 1440, def.missionElapsedMin)),
    tethered: Boolean(raw.tethered),
    notes: String(raw.notes || '').slice(0, 320),
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

export function buildEvaPullFromScene(prevState, astronaut, db) {
  const cur = normalizeEvaState(prevState);
  if (astronaut) {
    const caps = computeEffectiveCapabilities(astronaut, db);
    const inv = computeCombatantInventorySummary(astronaut, db);
    cur.evaSkill = getEffectiveNonCombatSkill(astronaut, 'piloting', db, 5);
    cur.agility = clamp(Math.round((caps.effectiveAgility || astronaut.agility || 5) * 2) / 2, 1, 10);
    cur.bodyMassKg = round1(Number(astronaut.massKg) || 78);
    cur.kitMassKg = round1(Number(inv?.totalCarriedKg) || 0);
    if (astronaut.ppe === 'eva_suit') {
      if (cur.suit === 'unsuited_shirt_sleeve') cur.suit = 'modern_emu_eva';
    }
  }
  const envP = Number(db?.environment?.pressureHpa);
  if (Number.isFinite(envP) && envP > 10 && cur.mode === 'hull_breach_repair') {
    cur.startPressureHpa = round1(envP);
  }
  return normalizeEvaState(cur);
}

/**
 * Evaluate Zero-G Thruster Δv, Spin Arrest, Suit O2/CO2 Endurance, Exponential Decompression P(t),
 * Armstrong Limit margin, and d100 execution probability.
 */
export function evaluateEvaScenario(rawState) {
  const s = normalizeEvaState(rawState);
  const mode = EVA_MODES[s.mode];
  const suit = EVA_SUIT_PRESETS[s.suit];
  const ex = EVA_EXERTION_LEVELS[s.exertion];
  const tool = EVA_REPAIR_TOOLS[s.toolKit];
  const env = EVA_LIGHT_THERMAL[s.environmentKey];
  const effSkill = clamp(scaleSkillValue(s.evaSkill, getGameSettings()), 1, 10);

  const warnings = [];
  const factors = [`EVA Skill ${effSkill.toFixed(1)}`, suit.key.replace(/_/g, ' ')];

  const totalMassKg = round1(s.bodyMassKg + s.kitMassKg + suit.suitMassKg);
  const effTaskSec = round1(s.taskDurationSec * tool.timeMult);

  // 1. Thruster Delta-V & Rotational Inertia Spin-Arrest
  const omegaRadSec = (s.tumbleRpm * 2 * Math.PI) / 60;
  const bodyLenM = 1.80;
  const momentInertia = (1 / 12) * totalMassKg * bodyLenM * bodyLenM;
  const thrusterArmM = 0.35;
  const spinDeltaVMs = s.tumbleRpm > 0 ? round2((momentInertia * omegaRadSec) / Math.max(10, totalMassKg * thrusterArmM)) : 0;
  const transferDeltaVMs = (mode.usesThruster && s.transferDistM > 0)
    ? round2(2 * (s.transferDistM / Math.max(2, s.transferTimeSec)) + s.relDriftMs)
    : round2(s.relDriftMs);
  const requiredDeltaVMs = mode.usesThruster ? round2(transferDeltaVMs + spinDeltaVMs) : 0;
  const remainingDeltaVMs = round2(s.deltaVBudgetMs - requiredDeltaVMs);
  const outOfPropellant = mode.usesThruster && !s.tethered && requiredDeltaVMs > s.deltaVBudgetMs + 0.05;

  // 2. Spacesuit O2 Supply & CO2 Scrubber Endurance
  const effO2MaxMin = suit.o2CapMin > 0 ? Math.round(suit.o2CapMin / ex.burnMult) : 0;
  const effScrubMaxMin = suit.scrubberCapMin > 0 ? Math.round(suit.scrubberCapMin / (0.4 + 0.6 * ex.burnMult)) : 0;
  const projectedElapsedMin = round1(s.missionElapsedMin + effTaskSec / 60);
  const remainingO2Min = suit.vacuumSealed ? Math.max(0, round1(effO2MaxMin - projectedElapsedMin)) : 0;
  const remainingScrubMin = suit.vacuumSealed ? Math.max(0, round1(effScrubMaxMin - projectedElapsedMin)) : 0;
  const o2Depleted = suit.vacuumSealed && remainingO2Min <= 0;
  const co2Toxicity = suit.vacuumSealed && remainingScrubMin <= 0;

  // 3. Sonic Choked-Flow Exponential Decompression: P(t) = P0 * exp(-t / tau)
  const breachAreaM2 = s.breachAreaCm2 * 1e-4;
  let tauSec = Infinity;
  let timeToHypoxiaSec = Infinity;
  let timeToArmstrongSec = Infinity;
  let endPressureHpa = s.startPressureHpa;
  let suctionForceN = 0;

  if (mode.usesDecomp && breachAreaM2 > 0 && s.startPressureHpa > 0) {
    const volM3 = s.mode === 'suit_breach_survival'
      ? Math.max(0.05, s.cabinVolumeM3)
      : Math.max(1.0, s.cabinVolumeM3);
    tauSec = round1(volM3 / (CD_ORIFICE * breachAreaM2 * C_STAR_AIR));
    endPressureHpa = round1(s.startPressureHpa * Math.exp(-effTaskSec / Math.max(0.1, tauSec)));
    timeToHypoxiaSec = s.startPressureHpa > HYPOXIA_HPA ? round1(tauSec * Math.log(s.startPressureHpa / HYPOXIA_HPA)) : 0;
    timeToArmstrongSec = s.startPressureHpa > ARMSTRONG_HPA ? round1(tauSec * Math.log(s.startPressureHpa / ARMSTRONG_HPA)) : 0;
    suctionForceN = Math.round((s.startPressureHpa * 100) * breachAreaM2);
  }

  // Determine active vacuum/ebullism exposure risk
  const exposedToVacuum = (!suit.vacuumSealed && (mode.usesThruster || (mode.usesDecomp && endPressureHpa < HYPOXIA_HPA)))
    || (s.mode === 'suit_breach_survival' && endPressureHpa < HYPOXIA_HPA)
    || o2Depleted;
  const armstrongHit = (!suit.vacuumSealed && (mode.usesThruster || (mode.usesDecomp && endPressureHpa < ARMSTRONG_HPA)))
    || (s.mode === 'suit_breach_survival' && endPressureHpa < ARMSTRONG_HPA);

  // 4. Execution Probability (d100)
  let deltaVPen = 0;
  if (outOfPropellant) {
    deltaVPen = 42;
    warnings.push(`INSUFFICIENT THRUSTER Δv (${requiredDeltaVMs} m/s needed > ${s.deltaVBudgetMs} m/s budget) — UNTETHERED DRIFT HAZARD!`);
  } else if (mode.usesThruster && !s.tethered && remainingDeltaVMs < 2.0 && requiredDeltaVMs > 0) {
    deltaVPen = 12;
    warnings.push(`Razor-thin propellant margin (${remainingDeltaVMs} m/s Δv left after burn).`);
  }

  let tumblePen = 0;
  if (s.tumbleRpm >= 60) {
    tumblePen = 38;
    warnings.push(`EXTREME TUMBLE (${s.tumbleRpm} RPM) — redout / G-LOC blackout imminent!`);
  } else if (s.tumbleRpm >= 15) {
    tumblePen = Math.round((s.tumbleRpm - 10) * 0.65);
    warnings.push(`High rotational tumble (${s.tumbleRpm} RPM) degrades vestibular orientation (-${tumblePen}%).`);
  }

  let decompPen = 0;
  if (armstrongHit) {
    decompPen = 30;
    warnings.push(`ARMSTRONG LIMIT BREACHED (< 62.5 hPa, end ${endPressureHpa} hPa in ${effTaskSec} s) — acute vacuum ebullism & hypoxia!`);
  } else if (exposedToVacuum) {
    decompPen = 18;
    warnings.push(`Severe cabin/suit hypoxia (${endPressureHpa} hPa < 250 hPa TUC limit) — consciousness fading!`);
  }
  if (suctionForceN >= 450) {
    decompPen += 10;
    warnings.push(`Heavy breach suction (${suctionForceN} N ≈ ${Math.round(suctionForceN / 9.81)} kgf) — pinning & debris pull hazard!`);
  }
  if (o2Depleted) {
    decompPen += 32;
    warnings.push('SPACESUIT O₂ EXHAUSTED — immediate asphyxiation unless reconnected!');
  }
  if (co2Toxicity) {
    decompPen += 18;
    warnings.push('CO₂ SCRUBBER SATURATED — hypercapnia confusion, headaches & blackout risk!');
  }
  if (!suit.vacuumSealed && mode.usesThruster) {
    warnings.push('HARD HAZARD: Attempting exterior vacuum EVA without a sealed spacesuit!');
  }

  const tetherMod = s.tethered ? 10 : (mode.usesThruster ? -10 : 0);
  const agiMod = Math.round((s.agility - 5) * 2.4);
  const rawSuccess = 58 + (effSkill - 5) * 7.0 + agiMod + suit.glovePenPct + tool.modPct + env.modPct + tetherMod - deltaVPen - tumblePen - decompPen;
  const successPct = Math.round(clamp(rawSuccess, 4, 97));

  if (suit.glovePenPct !== 0) factors.push(`Gloves ${suit.glovePenPct > 0 ? '+' : ''}${suit.glovePenPct}%`);
  if (tetherMod !== 0) factors.push(s.tethered ? 'Tethered +10%' : 'Untethered -10%');
  if (tool.modPct !== 0) factors.push(`Tools ${tool.modPct > 0 ? '+' : ''}${tool.modPct}%`);
  if (deltaVPen > 0) factors.push(`Δv -${deltaVPen}%`);
  if (decompPen > 0) factors.push(`Decomp/Air -${decompPen}%`);

  let verdict = 'Nominal EVA Plan';
  let verdictTone = 'ok';
  if (armstrongHit || o2Depleted || outOfPropellant || successPct < 38) {
    verdict = armstrongHit ? 'ARMSTRONG EBULLISM!' : (o2Depleted ? 'O₂ EXHAUSTED!' : (outOfPropellant ? 'Δv EXHAUSTED / ADRIFT' : 'CRITICAL EVA HAZARD'));
    verdictTone = 'danger';
  } else if (exposedToVacuum || co2Toxicity || successPct < 68) {
    verdict = 'Hazardous / Tight Margin';
    verdictTone = 'warn';
  }

  return {
    mode: s.mode,
    state: s,
    effSkill: round1(effSkill),
    totalMassKg,
    effTaskSec,
    spinDeltaVMs,
    transferDeltaVMs,
    requiredDeltaVMs,
    remainingDeltaVMs,
    outOfPropellant,
    effO2MaxMin,
    effScrubMaxMin,
    remainingO2Min,
    remainingScrubMin,
    o2Depleted,
    co2Toxicity,
    tauSec: Number.isFinite(tauSec) ? tauSec : null,
    timeToHypoxiaSec: Number.isFinite(timeToHypoxiaSec) ? timeToHypoxiaSec : null,
    timeToArmstrongSec: Number.isFinite(timeToArmstrongSec) ? timeToArmstrongSec : null,
    endPressureHpa,
    suctionForceN,
    exposedToVacuum,
    armstrongHit,
    successPct,
    factors,
    warnings,
    verdict,
    verdictTone
  };
}

/**
 * Resolve Zero-G EVA or Hull Breach Check (d100).
 */
export function resolveEvaRoll(rawState, rawRoll = null, rng = Math.random) {
  const ev = evaluateEvaScenario(rawState);
  const next = Object.assign({}, ev.state);
  const hasCustom = rawRoll !== null && rawRoll !== '' && Number.isFinite(Number(rawRoll)) && Number(rawRoll) >= 1 && Number(rawRoll) <= 100;
  const roll = hasCustom ? Math.round(Number(rawRoll)) : (Math.floor((rng || Math.random)() * 100) + 1);

  const success = roll <= ev.successPct;
  const crit = success && roll <= Math.max(4, Math.round(ev.successPct * 0.16));
  const critFail = !success && (roll >= 94 || ev.armstrongHit || ev.o2Depleted);

  let tier = 'clean_ops';
  let vacuumExposure = ev.armstrongHit || ev.o2Depleted;
  let hullImpact = false;
  let detail = '';

  if (success) {
    tier = crit ? 'textbook_eva' : 'clean_ops';
    if (next.mode === 'hull_breach_repair') {
      detail = `HULL BREACH SEALED in ${ev.effTaskSec} s! Cabin stabilized at ${ev.endPressureHpa} hPa before catastrophic decompression.`;
    } else if (next.mode === 'suit_breach_survival') {
      detail = `SUIT TEAR PATCHED / AIRLOCK REACHED! Suit held at ${ev.endPressureHpa} hPa with ${ev.remainingO2Min} min O₂ left.`;
    } else if (next.mode === 'eva_maneuver') {
      detail = `TUMBLE ARRESTED & TRANSFER COMPLETE! Used ${ev.requiredDeltaVMs} m/s Δv (${Math.max(0, ev.remainingDeltaVMs)} m/s reserve left).`;
    } else {
      detail = `EXTERNAL HULL TASK COMPLETE! Maintained tether control & reaction torque (${ev.remainingO2Min} min O₂ / ${ev.remainingScrubMin} min scrubber remaining).`;
    }
    if (vacuumExposure) {
      detail += ' WARNING: Still suffered Armstrong / O₂ exposure during task — click Apply → Medical!';
    }
  } else if (critFail) {
    tier = 'critical_eva_emergency';
    vacuumExposure = ev.exposedToVacuum || ev.armstrongHit || ev.o2Depleted || next.mode === 'hull_breach_repair' || next.mode === 'suit_breach_survival';
    hullImpact = next.mode === 'eva_maneuver' || next.mode === 'external_docking_ops';
    if (vacuumExposure) {
      detail = `DECOMPRESSION / VACUUM EBULLISM EMERGENCY! Patch failed or suit breached — rapid hypoxia & ebullism (< 62.5 hPa). Click Apply → Medical!`;
    } else {
      detail = `HARD HULL COLLISION / UNTETHERED SPIN-OUT! Impacted structure or blew Δv reserve — blunt trauma & uncontrolled tumble! Click Apply → Medical!`;
    }
  } else {
    tier = 'partial_snag';
    if (next.mode === 'hull_breach_repair' || next.mode === 'suit_breach_survival') {
      vacuumExposure = ev.exposedToVacuum;
      detail = `PARTIAL SEAL — leak slowed but still hissing (cabin/suit dropped to ${ev.endPressureHpa} hPa); requires follow-up patch attempt!`;
    } else {
      detail = `OVERSHOOT / TOOL SLIP — burned extra propellant (+2.5 m/s Δv) or caught on tether; retry required.`;
    }
  }

  const outcome = {
    tier,
    success,
    vacuumExposure,
    hullImpact,
    roll,
    isAuto: !hasCustom,
    chancePct: ev.successPct,
    summary: `${tier === 'textbook_eva' ? 'TEXTBOOK EVA' : tier === 'clean_ops' ? 'EVA SUCCESS' : tier === 'critical_eva_emergency' ? 'EVA EMERGENCY!' : 'PARTIAL / SNAG'} (${hasCustom ? 'Roll' : 'Auto'} ${roll} ${success ? '≤' : '>'} ${ev.successPct}%) — ${detail}`
  };
  next.lastRollOutcome = outcome;
  return { state: normalizeEvaState(next), evalRes: ev, outcome };
}

/**
 * Commit Zero-G EVA exertion, thermal soak, CO2 hypercapnia, Vacuum Ebullism (`vacuum_ebullism`),
 * or hard hull-impact blunt trauma straight onto `combatant.medical`.
 */
export function applyEvaOutcomeToCombatant(combatant, rawState, outcome = null) {
  if (!combatant) return null;
  const ev = evaluateEvaScenario(rawState);
  const res = outcome || ev.state.lastRollOutcome;
  const ex = EVA_EXERTION_LEVELS[ev.state.exertion];
  const env = EVA_LIGHT_THERMAL[ev.state.environmentKey];

  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  const med = combatant.medical;
  if (med.consciousness === 'dead') {
    return { applied: false, note: `${combatant.name} is deceased.` };
  }

  const notes = [];
  applyExertionToMedicalState(med, {
    aerobicAdd: ex.fatAdd,
    anaerobicDrain: Math.round(ex.fatAdd * 0.65),
    endurance: combatant.endurance || 5
  });
  notes.push(`Exertion +${ex.fatAdd}%`);

  if (env.tempDriftC !== 0) {
    med.coreTempC = round1(clamp((med.coreTempC ?? 37.0) + env.tempDriftC, 24.0, 42.5));
    notes.push(`Core ${med.coreTempC.toFixed(1)}°C`);
  }

  if (ev.co2Toxicity) {
    med.hypoxiaPoisonLoad = clamp((med.hypoxiaPoisonLoad || 0) + 0.28, 0, 1.0);
    med.concussionLoad = clamp((med.concussionLoad || 0) + 18, 0, 100);
    notes.push('CO₂ Hypercapnia (+28% Hypoxia Load)');
  }

  const applyVac = Boolean(res?.vacuumExposure) || ev.armstrongHit || ev.o2Depleted;
  if (applyVac) {
    const isSevere = ev.armstrongHit || ev.o2Depleted || res?.tier === 'critical_eva_emergency';
    med.hypoxiaPoisonLoad = clamp((med.hypoxiaPoisonLoad || 0) + (isSevere ? 0.55 : 0.30), 0, 1.0);
    med.pneumoSeverity = clamp((med.pneumoSeverity || 0) + (isSevere ? 0.35 : 0.14), 0, 0.95);
    med.painLoad = clamp((med.painLoad || 0) + (isSevere ? 32 : 16), 0, 100);
    med.conditions = addOrUpdateCondition(med.conditions, {
      type: 'vacuum_ebullism',
      severity: isSevere ? 'severe' : 'moderate',
      isChronic: false,
      hours: 1.0
    });
    if (isSevere && (ev.o2Depleted || ev.armstrongHit)) {
      med.consciousness = 'unconscious';
      combatant.actionQueue = [];
    }
    notes.push(`Vacuum Ebullism (${isSevere ? 'severe' : 'moderate'})`);
  }

  if (res?.hullImpact) {
    const impactSpeed = Math.max(2.5, ev.state.relDriftMs + (ev.state.tumbleRpm * 0.08));
    const wSpec = {
      label: `Zero-G Hull Impact (${round1(impactSpeed)} m/s)`,
      hitZone: 'Thorax / Helmet',
      summary: `Zero-G Structural Collision (${round1(impactSpeed)} m/s)`,
      incapPct: Math.round(clamp(16 + impactSpeed * 5.5, 18, 78)),
      unconsciousPct: Math.round(clamp(6 + impactSpeed * 3.0, 5, 55)),
      bleedExtremityMlSec: 0,
      bleedPackableMlSec: 0,
      bleedInternalMlSec: impactSpeed >= 5 ? 0.8 : 0,
      painAdd: Math.round(clamp(16 + impactSpeed * 4, 16, 55)),
      concussionAdd: Math.round(clamp(14 + impactSpeed * 5, 14, 65)),
      flags: ['Zero-G Blunt Impact']
    };
    applyWoundSpecToCombatant(combatant, wSpec, null);
    notes.push(wSpec.summary);
  }

  recomputeVitalsSnapshot(med);
  return {
    applied: true,
    note: `${combatant.name}: ${notes.join(' • ')}`
  };
}
