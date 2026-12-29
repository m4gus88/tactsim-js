/**
 * SCUBA, Free-Diving & Underwater Operations Engine (zero DOM).
 * Universal across eras (free-diving / breath-hold in pre-modern settings, hard-hat
 * surface supply in 1800s–1920s, Open-Circuit SCUBA / Nitrox / Trimix / Combat CCR
 * in Modern & Sci-Fi).
 *
 * Physical Laws Modeled:
 * 1. Boyle's Law (P1*V1 = P2*V2):
 *    - Ambient ATA = (pressureHpa / 1013.25) + depthM / (10.0 salt | 10.3 fresh)
 *    - Depth-scaled gas consumption V_dot = SAC * ATA * exertion * cold * stress
 *    - Expanding trapped lung gas on rapid or breath-held SCUBA ascent -> Pulmonary Barotrauma / AGE
 * 2. Dalton's Law (ppGas = fGas * ATA):
 *    - Hypoxia (< 0.16 bar ppO2), CNS Oxygen Toxicity (> 1.40 / >= 1.60 bar ppO2, e.g. Pure O2 CCR > 6-9 m)
 *    - Equivalent Narcotic Depth (END, Martini's Law) — Nitrogen Narcosis onset > 30 m, severe > 45 m
 * 3. Henry's Law & Bühlmann-Inspired Decompression:
 *    - Equivalent Air Depth (EAD) -> No-Decompression Limit (NDL min)
 *    - Omitted decompression stops + excessive ascent rate (> 10 m/min) -> Decompression Sickness ("The Bends")
 * 4. Thermal Cooling & Direct Medical Integration:
 *    - Exposure suit insulation vs waterTempC over bottomTimeMin
 *    - Applies coreTempC, wetnessPct, dcs_bends condition, pneumothorax/AGE, and aspiration directly to combatant.medical
 */

import { getGameSettings, scaleSkillValue } from './settings.js';
import {
  normalizeMedicalState,
  computeEffectiveCapabilities,
  recomputeVitalsSnapshot
} from './medical.js';
import { addOrUpdateCondition } from './conditions.js';
import { applyExertionToMedicalState } from './fatigue.js';
import { getEffectiveNonCombatSkill } from './character-gen.js';

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function round1(v) {
  return Math.round((Number(v) || 0) * 10) / 10;
}

function round2(v) {
  return Math.round((Number(v) || 0) * 100) / 100;
}

export const DIVING_MODES = Object.freeze({
  scuba_open: {
    key: 'scuba_open',
    label: 'Open-Circuit SCUBA / Technical Dive',
    shortLabel: 'Open-Circuit SCUBA',
    isBreathHold: false,
    isCcr: false,
    isEmergency: false,
    desc: 'Standard open-circuit regulator exhausts bubbles (visible acoustic/surface signature); gas burn scales directly with ambient ATA.'
  },
  combat_ccr: {
    key: 'combat_ccr',
    label: 'Closed-Circuit Rebreather (CCR / Stealth Frogman)',
    shortLabel: 'Stealth CCR',
    isBreathHold: false,
    isCcr: true,
    isEmergency: false,
    desc: 'Zero-bubble stealth scrubber loops gas metabolically (~1.2–2.2 L/min O2 regardless of depth), but demands strict ppO2 ceiling discipline.'
  },
  free_dive: {
    key: 'free_dive',
    label: 'Breath-Hold Free-Dive / Apnea (All Eras)',
    shortLabel: 'Free-Dive / Apnea',
    isBreathHold: true,
    isCcr: false,
    isEmergency: false,
    desc: 'Unassisted breath-hold diving using physique lung reserve, Mammalian Dive Reflex, ear equalization, and shallow-water blackout avoidance.'
  },
  emergency_ascent: {
    key: 'emergency_ascent',
    label: 'Emergency Out-of-Air / Rapid Ascent & Barotrauma',
    shortLabel: 'Emergency Ascent',
    isBreathHold: false,
    isCcr: false,
    isEmergency: true,
    desc: 'Controlled Emergency Swimming Ascent (CESA) or panic bolt to surface — tests Boyle lung expansion barotrauma, AGE, and omitted-deco bends.'
  }
});

export const DIVING_GAS_MIXES = Object.freeze({
  air_21: {
    key: 'air_21',
    label: 'Compressed Air (21% O2 / 79% N2 — MOD 56 m @ 1.4)',
    fO2: 0.21,
    fN2: 0.79,
    fHe: 0.0
  },
  ean32_nitrox: {
    key: 'ean32_nitrox',
    label: 'Nitrox EAN32 (32% O2 / 68% N2 — Longer NDL, MOD 33 m)',
    fO2: 0.32,
    fN2: 0.68,
    fHe: 0.0
  },
  ean36_nitrox: {
    key: 'ean36_nitrox',
    label: 'Nitrox EAN36 (36% O2 / 64% N2 — Shallow Long NDL, MOD 28 m)',
    fO2: 0.36,
    fN2: 0.64,
    fHe: 0.0
  },
  trimix_21_35: {
    key: 'trimix_21_35',
    label: 'Trimix 21/35 (21% O2 / 35% He / 44% N2 — Low Narcosis)',
    fO2: 0.21,
    fN2: 0.44,
    fHe: 0.35
  },
  trimix_12_60: {
    key: 'trimix_12_60',
    label: 'Deep Trimix 12/60 (12% O2 / 60% He — Hypoxic < 4 m!)',
    fO2: 0.12,
    fN2: 0.28,
    fHe: 0.60
  },
  pure_o2_ccr: {
    key: 'pure_o2_ccr',
    label: 'Combat Pure O2 (100% O2 CCR — Zero N2, HARD 6–9 m Ceiling!)',
    fO2: 1.00,
    fN2: 0.0,
    fHe: 0.0
  }
});

export const DIVING_TANK_PRESETS = Object.freeze({
  pony_3l: { key: 'pony_3l', label: 'Bailout / Pony Bottle (3 L @ 200 bar = 600 L)', liters: 3.0, startBar: 200 },
  al80_single: { key: 'al80_single', label: 'Single AL80 / 11.1 L @ 207 bar (2,298 L)', liters: 11.1, startBar: 207 },
  steel_15l: { key: 'steel_15l', label: 'Heavy Steel 15 L @ 232 bar (3,480 L)', liters: 15.0, startBar: 232 },
  doubles_2x12: { key: 'doubles_2x12', label: 'Technical Twinset 2×12 L @ 232 bar (5,568 L)', liters: 24.0, startBar: 232 },
  ccr_rig_3h: { key: 'ccr_rig_3h', label: 'Military / Tech CCR Rig (3 L O2 + 180 min Scrubber)', liters: 3.0, startBar: 200, scrubberMin: 180 },
  surface_umbilical: { key: 'surface_umbilical', label: 'Surface-Supplied Umbilical / Hard-Hat (Unlimited Air)', liters: 500.0, startBar: 200, isUmbilical: true }
});

export const DIVING_SUIT_PRESETS = Object.freeze({
  bare_rashguard: { key: 'bare_rashguard', label: 'Swimwear / Bare Skin (Rapid Cooling)', rInsul: 0.07, keepsDry: false, coldShockMult: 1.0 },
  wetsuit_3mm: { key: 'wetsuit_3mm', label: '3 mm Tropical Wetsuit', rInsul: 0.16, keepsDry: false, coldShockMult: 0.65 },
  wetsuit_7mm: { key: 'wetsuit_7mm', label: '7 mm Cold-Water Semi-Dry Wetsuit', rInsul: 0.30, keepsDry: false, coldShockMult: 0.35 },
  drysuit_thermal: { key: 'drysuit_thermal', label: 'Sealed Drysuit + Thermal Undergarment', rInsul: 0.56, keepsDry: true, coldShockMult: 0.12 }
});

export const DIVING_EXERTION_PRESETS = Object.freeze({
  drift_calm: { key: 'drift_calm', label: 'Calm Drift / Hovering (0.85× SAC)', sacMult: 0.85, o2LMin: 0.9, fatAdd: 6 },
  steady_swim: { key: 'steady_swim', label: 'Steady Finning / Search (1.00× SAC)', sacMult: 1.00, o2LMin: 1.25, fatAdd: 12 },
  heavy_work: { key: 'heavy_work', label: 'Heavy Work / Current Fight / Towing (1.55× SAC)', sacMult: 1.55, o2LMin: 1.95, fatAdd: 24 },
  panic_sprint: { key: 'panic_sprint', label: 'Panic / Combat Struggle (2.35× SAC)', sacMult: 2.35, o2LMin: 2.75, fatAdd: 38 }
});

export const DIVING_SCENARIO_PRESETS = Object.freeze({
  reef_open_water: {
    key: 'reef_open_water',
    label: 'Recreational / Recon Open-Water Dive (18 m Air, 35 min)',
    sceneName: 'Coastal Reef Recon (18 m)',
    mode: 'scuba_open',
    gasMix: 'air_21',
    tankPreset: 'al80_single',
    suitPreset: 'wetsuit_3mm',
    exertion: 'steady_swim',
    depthM: 18,
    bottomTimeMin: 35,
    ascentRateMMin: 9,
    decoDoneMin: 3,
    waterTempC: 21,
    isSaltwater: true,
    surfacePressureHpa: 1013,
    breathHoldOnAscent: false,
    hyperventilated: false,
    notes: 'Well inside 56 min Air NDL; 3-min safety stop at 5 m keeps tissue supersaturation minimal.'
  },
  deep_wreck_air: {
    key: 'deep_wreck_air',
    label: 'Deep Cold Wreck Penetration on Air (42 m, Narcosis & Deco!)',
    sceneName: 'Cold Baltic Wreck (42 m Air)',
    mode: 'scuba_open',
    gasMix: 'air_21',
    tankPreset: 'doubles_2x12',
    suitPreset: 'drysuit_thermal',
    exertion: 'heavy_work',
    depthM: 42,
    bottomTimeMin: 22,
    ascentRateMMin: 10,
    decoDoneMin: 12,
    waterTempC: 6,
    isSaltwater: true,
    surfacePressureHpa: 1013,
    breathHoldOnAscent: false,
    hyperventilated: false,
    notes: '42 m on compressed air exceeds 9 min NDL (mandatory deco stops!) and induces strong Nitrogen Narcosis.'
  },
  combat_frogman_o2: {
    key: 'combat_frogman_o2',
    label: 'Combat Frogman Pure-O2 CCR Harbor Raid (7 m Stealth)',
    sceneName: 'Harbor Limpet-Mine CCR Infiltration',
    mode: 'combat_ccr',
    gasMix: 'pure_o2_ccr',
    tankPreset: 'ccr_rig_3h',
    suitPreset: 'wetsuit_7mm',
    exertion: 'steady_swim',
    depthM: 7,
    bottomTimeMin: 45,
    ascentRateMMin: 6,
    decoDoneMin: 0,
    waterTempC: 13,
    isSaltwater: true,
    surfacePressureHpa: 1013,
    breathHoldOnAscent: false,
    hyperventilated: false,
    notes: 'Zero bubbles & zero N2 deco obligation, but pushing below 8–9 m spikes ppO2 past 1.8 bar — acute CNS O2 seizure risk!'
  },
  deep_trimix_tech: {
    key: 'deep_trimix_tech',
    label: 'Deep Technical Trimix 21/35 Submarine Recovery (58 m)',
    sceneName: 'Deep Trimix Recovery (58 m)',
    mode: 'scuba_open',
    gasMix: 'trimix_21_35',
    tankPreset: 'doubles_2x12',
    suitPreset: 'drysuit_thermal',
    exertion: 'heavy_work',
    depthM: 58,
    bottomTimeMin: 18,
    ascentRateMMin: 9,
    decoDoneMin: 25,
    waterTempC: 8,
    isSaltwater: true,
    surfacePressureHpa: 1013,
    breathHoldOnAscent: false,
    hyperventilated: false,
    notes: 'Helium fraction cuts narcotic END from 58 m down to ~28 m while keeping ppO2 near 1.43 bar.'
  },
  free_dive_salvage: {
    key: 'free_dive_salvage',
    label: 'Breath-Hold Free-Dive Hull Check / Pearl Dive (14 m)',
    sceneName: 'Unassisted Breath-Hold Dive (14 m)',
    mode: 'free_dive',
    gasMix: 'air_21',
    tankPreset: 'al80_single',
    suitPreset: 'bare_rashguard',
    exertion: 'steady_swim',
    depthM: 14,
    bottomTimeMin: 1.2,
    ascentRateMMin: 30,
    decoDoneMin: 0,
    waterTempC: 23,
    isSaltwater: true,
    surfacePressureHpa: 1013,
    breathHoldOnAscent: false,
    hyperventilated: false,
    notes: 'No decompression sickness on single breath-holds, but hyperventilation suppresses CO2 urge and risks Shallow-Water Blackout.'
  },
  emergency_blow_go: {
    key: 'emergency_blow_go',
    label: 'Emergency Out-of-Air Panic Ascent from 30 m (Barotrauma Risk!)',
    sceneName: 'Emergency Rapid Ascent (30 m)',
    mode: 'emergency_ascent',
    gasMix: 'air_21',
    tankPreset: 'al80_single',
    suitPreset: 'wetsuit_7mm',
    exertion: 'panic_sprint',
    depthM: 30,
    bottomTimeMin: 28,
    ascentRateMMin: 24,
    decoDoneMin: 0,
    waterTempC: 14,
    isSaltwater: true,
    surfacePressureHpa: 1013,
    breathHoldOnAscent: true,
    hyperventilated: false,
    notes: 'Rapid 24 m/min ascent + breath-holding expands lung volume 4× (Boyle’s Law) — severe risk of pulmonary barotrauma, AGE & bends!'
  },
  custom: {
    key: 'custom',
    label: 'Custom Dive / Underwater Operation',
    sceneName: 'Custom Dive Profile',
    mode: 'scuba_open',
    gasMix: 'air_21',
    tankPreset: 'al80_single',
    suitPreset: 'wetsuit_7mm',
    exertion: 'steady_swim',
    depthM: 20,
    bottomTimeMin: 25,
    ascentRateMMin: 9,
    decoDoneMin: 3,
    waterTempC: 16,
    isSaltwater: true,
    surfacePressureHpa: 1013,
    breathHoldOnAscent: false,
    hyperventilated: false,
    notes: 'Custom underwater dive profile.'
  }
});

/**
 * Compute Bühlmann-style No-Decompression Limit (NDL minutes) from Equivalent Air Depth (m).
 */
export function computeNdlMinutes(eadM) {
  if (eadM <= 6) return 999;
  // Standard Navy / Bühlmann recreational table interpolation anchor points:
  // 12m: 147, 15m: 92, 18m: 56, 21m: 40, 24m: 30, 27m: 25, 30m: 20, 36m: 14, 40m: 9, 45m: 6, 55m: 3
  const anchors = [
    [6, 400], [9, 250], [12, 147], [15, 92], [18, 56], [21, 40],
    [24, 30], [27, 25], [30, 20], [36, 14], [40, 9], [45, 6], [55, 3], [70, 1]
  ];
  if (eadM >= 70) return 1;
  for (let i = 0; i < anchors.length - 1; i++) {
    const [d0, t0] = anchors[i];
    const [d1, t1] = anchors[i + 1];
    if (eadM >= d0 && eadM <= d1) {
      const f = (eadM - d0) / (d1 - d0);
      return Math.max(1, Math.round(t0 + f * (t1 - t0)));
    }
  }
  return 10;
}

export function createDefaultDivingState() {
  const p = DIVING_SCENARIO_PRESETS.reef_open_water;
  return {
    preset: p.key,
    sceneName: p.sceneName,
    mode: p.mode,
    gasMix: p.gasMix,
    tankPreset: p.tankPreset,
    suitPreset: p.suitPreset,
    exertion: p.exertion,
    diverSkill: 5,
    diverEndurance: 5,
    diverMassKg: 78,
    diverCoreTempC: 37.0,
    sacLMin: 18,
    depthM: p.depthM,
    bottomTimeMin: p.bottomTimeMin,
    ascentRateMMin: p.ascentRateMMin,
    decoDoneMin: p.decoDoneMin,
    waterTempC: p.waterTempC,
    isSaltwater: p.isSaltwater,
    surfacePressureHpa: p.surfacePressureHpa,
    breathHoldOnAscent: p.breathHoldOnAscent,
    hyperventilated: p.hyperventilated,
    notes: p.notes,
    lastRollOutcome: null
  };
}

export function normalizeDivingState(raw) {
  const def = createDefaultDivingState();
  if (!raw || typeof raw !== 'object') return def;
  const pick = (k, map, fb) => (map[k] ? k : fb);
  const num = (v, min, max, fb) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  return {
    preset: pick(raw.preset, DIVING_SCENARIO_PRESETS, def.preset),
    sceneName: String(raw.sceneName || def.sceneName).slice(0, 96),
    mode: pick(raw.mode, DIVING_MODES, def.mode),
    gasMix: pick(raw.gasMix, DIVING_GAS_MIXES, def.gasMix),
    tankPreset: pick(raw.tankPreset, DIVING_TANK_PRESETS, def.tankPreset),
    suitPreset: pick(raw.suitPreset, DIVING_SUIT_PRESETS, def.suitPreset),
    exertion: pick(raw.exertion, DIVING_EXERTION_PRESETS, def.exertion),
    diverSkill: round1(num(raw.diverSkill, 1, 10, def.diverSkill)),
    diverEndurance: round1(num(raw.diverEndurance, 1, 10, def.diverEndurance)),
    diverMassKg: round1(num(raw.diverMassKg, 35, 180, def.diverMassKg)),
    diverCoreTempC: round1(num(raw.diverCoreTempC, 28, 40, def.diverCoreTempC)),
    sacLMin: round1(num(raw.sacLMin, 8, 45, def.sacLMin)),
    depthM: round1(num(raw.depthM, 1, 180, def.depthM)),
    bottomTimeMin: round1(num(raw.bottomTimeMin, 0.2, 360, def.bottomTimeMin)),
    ascentRateMMin: round1(num(raw.ascentRateMMin, 2, 45, def.ascentRateMMin)),
    decoDoneMin: round1(num(raw.decoDoneMin, 0, 180, def.decoDoneMin)),
    waterTempC: round1(num(raw.waterTempC, -2, 35, def.waterTempC)),
    isSaltwater: raw.isSaltwater !== false,
    surfacePressureHpa: Math.round(num(raw.surfacePressureHpa, 500, 1100, def.surfacePressureHpa)),
    breathHoldOnAscent: Boolean(raw.breathHoldOnAscent),
    hyperventilated: Boolean(raw.hyperventilated),
    notes: String(raw.notes || '').slice(0, 320),
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

/**
 * Pull Diver Skill, Endurance, Mass, Core Temp & Surface Barometric Pressure from active combatant & Atmosphere.
 */
export function buildDivingPullFromScene(prevState, combatant, db) {
  const cur = normalizeDivingState(prevState);
  if (combatant) {
    const caps = computeEffectiveCapabilities(combatant, db);
    cur.diverSkill = getEffectiveNonCombatSkill(combatant, 'athletics', db, 5);
    cur.diverEndurance = clamp(Math.round((combatant.endurance || 5) * 2) / 2, 1, 10);
    cur.diverMassKg = round1(Number(combatant.massKg) || 78);
    cur.diverCoreTempC = round1(Number.isFinite(combatant.medical?.coreTempC) ? combatant.medical.coreTempC : 37.0);
    // Skilled/fit divers breathe calmer (lower SAC L/min)
    cur.sacLMin = round1(clamp(23 - cur.diverSkill * 0.7 - cur.diverEndurance * 0.4, 11, 28));
  }
  const env = db?.environment;
  if (env) {
    if (Number.isFinite(Number(env.pressureHpa)) && Number(env.pressureHpa) >= 500) {
      cur.surfacePressureHpa = Math.round(Number(env.pressureHpa));
    }
    if (Number.isFinite(Number(env.tempC))) {
      cur.waterTempC = round1(clamp(Number(env.tempC) - 3, 1, 30));
    }
  }
  return normalizeDivingState(cur);
}

/**
 * Evaluate Boyle/Dalton/Henry diving physics, gas supply, narcosis, CNS O2 toxicity,
 * decompression sickness risk, pulmonary barotrauma risk, and thermal cooling.
 */
export function evaluateDivingScenario(rawState) {
  const s = normalizeDivingState(rawState);
  const mode = DIVING_MODES[s.mode];
  const gas = DIVING_GAS_MIXES[s.gasMix];
  const tank = DIVING_TANK_PRESETS[s.tankPreset];
  const suit = DIVING_SUIT_PRESETS[s.suitPreset];
  const ex = DIVING_EXERTION_PRESETS[s.exertion];
  const effSkill = clamp(scaleSkillValue(s.diverSkill, getGameSettings()), 1, 10);

  const warnings = [];
  const factors = [`Skill ${effSkill.toFixed(1)}`, `End ${s.diverEndurance}`];

  // 1. Boyle's Law Ambient Pressure (ATA)
  const surfaceAta = s.surfacePressureHpa / 1013.25;
  const metersPerAtm = s.isSaltwater ? 10.0 : 10.3;
  const ata = round2(surfaceAta + s.depthM / metersPerAtm);
  const pressureRatio = round2(ata / Math.max(0.5, surfaceAta));

  // 2. Thermal Cooling over dive duration
  const bsa = clamp(0.024265 * Math.pow(s.diverMassKg, 0.5378) * Math.pow(176, 0.3964), 0.9, 2.8);
  const thermalMass = Math.max(120000, s.diverMassKg * 3470);
  const deltaTWater = Math.max(0, s.diverCoreTempC - s.waterTempC);
  const netLossW = Math.max(0, (deltaTWater * bsa) / Math.max(0.06, suit.rInsul) - (95 + ex.fatAdd * 3.5));
  const diveSec = s.bottomTimeMin * 60 + (s.depthM / Math.max(2, s.ascentRateMMin)) * 60 + s.decoDoneMin * 60;
  const projectedCoreTempC = round1(clamp(s.diverCoreTempC - (netLossW * diveSec) / thermalMass, 26.0, 38.5));
  if (projectedCoreTempC < 35.0) {
    warnings.push(`Hypothermia risk: water (${s.waterTempC}°C) cools core to ~${projectedCoreTempC}°C — upgrade to 7 mm wetsuit or drysuit!`);
  }

  // 3. Free-Dive (Breath-Hold / Apnea) branch
  if (mode.isBreathHold) {
    const baseBreathSec = 28 + s.diverEndurance * 7.5 + effSkill * 4.0; // ~85s average trained, ~140s elite
    const coldCut = s.waterTempC < 15 ? clamp((15 - s.waterTempC) * 0.035 * suit.coldShockMult, 0, 0.52) : 0;
    const exDiv = ex.sacMult;
    const maxSafeBreathSec = Math.round(clamp((baseBreathSec * (1 - coldCut)) / exDiv, 12, 240));
    const plannedSec = Math.round(s.bottomTimeMin * 60);
    const breathMarginSec = maxSafeBreathSec - plannedSec;

    // Ear/sinus squeeze & shallow-water blackout risk
    const swbRiskPct = s.hyperventilated
      ? Math.round(clamp(22 + Math.max(0, (plannedSec / maxSafeBreathSec - 0.55) * 90) + Math.max(0, (s.depthM - 10) * 1.4), 12, 95))
      : Math.round(clamp(Math.max(0, (plannedSec / maxSafeBreathSec - 0.85) * 95), 0, 92));

    if (s.hyperventilated) {
      warnings.push('HYPERVENTILATION TRAP: Blowing off CO2 delays breath urge — high risk of Shallow-Water Blackout during final 5 m ascent!');
    }
    if (breathMarginSec < 0) {
      warnings.push(`Planned apnea (${plannedSec}s) exceeds breath-hold capacity (${maxSafeBreathSec}s) — drowning/blackout imminent!`);
    }
    if (s.depthM > 25 && effSkill < 6) {
      warnings.push('Deep free-dive (>25 m) risks ear/sinus barotrauma squeeze without advanced Frenzel/mouthfill equalization.');
    }

    const squeezePen = Math.max(0, (s.depthM - (10 + effSkill * 2.5)) * 2.4);
    const marginMod = breathMarginSec >= 15 ? 16 : breathMarginSec >= 0 ? Math.round(breathMarginSec * 0.9) : Math.max(-55, Math.round(breathMarginSec * 1.4));
    const rawSuccess = 58 + (effSkill - 4.5) * 6.5 + (s.diverEndurance - 5) * 3.0 + marginMod - squeezePen - (s.hyperventilated ? 18 : 0);
    const diveSuccessPct = Math.round(clamp(rawSuccess, 3, 97));

    let verdict = 'Safe Breath-Hold Dive';
    let verdictTone = 'ok';
    if (diveSuccessPct < 42 || swbRiskPct >= 45 || breathMarginSec < 0) {
      verdict = 'BLACKOUT / DROWN HAZARD';
      verdictTone = 'danger';
    } else if (diveSuccessPct < 70 || swbRiskPct >= 20) {
      verdict = 'Pushing Apnea Limits';
      verdictTone = 'warn';
    }

    return {
      mode: mode.key,
      state: s,
      effSkill: round1(effSkill),
      ata,
      ppO2Bar: round2(0.21 * ata),
      endM: 0,
      eadM: 0,
      ndlMin: 999,
      decoRequiredMin: 0,
      gasBurnLMin: 0,
      maxBottomTimeMin: round1(maxSafeBreathSec / 60),
      remainingBar: 0,
      outOfAir: breathMarginSec < 0,
      narcosisTier: 'None (Breath-Hold)',
      narcosisPenSkill: 0,
      o2ToxRiskPct: swbRiskPct,
      dcsRiskPct: 0,
      barotraumaRiskPct: Math.round(clamp(squeezePen * 1.1, 0, 85)),
      projectedCoreTempC,
      diveSuccessPct,
      maxSafeBreathSec,
      plannedSec,
      factors,
      warnings,
      verdict,
      verdictTone
    };
  }

  // 4. Dalton's Law: Partial Pressures, CNS O2 Toxicity & Nitrogen Narcosis
  const ppO2Bar = round2(gas.fO2 * ata);
  const ppN2Bar = round2(gas.fN2 * ata);
  const eadM = round1(Math.max(0, ((gas.fN2 / 0.79) * ata - 1) * 10));
  const endM = eadM; // Helium has negligible narcotic potency

  let narcosisTier = 'Clear-Headed';
  let narcosisPenSkill = 0;
  if (endM >= 52) {
    narcosisTier = 'Severe Narcosis (Hallucinations / Fixation)';
    narcosisPenSkill = 4.0;
    warnings.push(`Severe Nitrogen Narcosis (END ${endM} m) — switch to Helium Trimix or ascend immediately!`);
  } else if (endM >= 38) {
    narcosisTier = 'Strong Narcosis (Impaired Judgment)';
    narcosisPenSkill = 2.4;
    warnings.push(`Marked Nitrogen Narcosis (END ${endM} m, -2.4 effective skill).`);
  } else if (endM >= 29) {
    narcosisTier = 'Mild Martini Euphoria (-1.0 Skill)';
    narcosisPenSkill = 1.0;
  }

  // Oxygen Toxicity & Hypoxia
  let o2ToxRiskPct = 0;
  if (ppO2Bar < 0.16) {
    o2ToxRiskPct = 88;
    warnings.push(`HYPOXIC GAS MIX (ppO2 ${ppO2Bar} bar < 0.16): Unusable near surface — instant blackout hazard!`);
  } else if (ppO2Bar >= 1.60) {
    const excess = ppO2Bar - 1.55;
    o2ToxRiskPct = Math.round(clamp(16 + excess * 68 + s.bottomTimeMin * (0.8 + excess * 1.6), 15, 96));
    warnings.push(`ACUTE CNS O2 TOXICITY (ppO2 ${ppO2Bar} bar >= 1.60): High risk of underwater oxygen convulsion & drowning!`);
  } else if (ppO2Bar > 1.40) {
    o2ToxRiskPct = Math.round(clamp((ppO2Bar - 1.40) * 60 + s.bottomTimeMin * 0.25, 4, 38));
    warnings.push(`Elevated ppO2 (${ppO2Bar} bar > 1.40 working limit) — limit bottom time and heavy exertion.`);
  }

  // 5. Boyle's Law Gas Supply & Endurance
  const coldSacMult = s.waterTempC < 12 ? 1.18 : 1.0;
  const totalGasL = tank.liters * tank.startBar;
  let gasBurnLMin = 0;
  let maxBottomTimeMin = 999;
  let remainingBar = tank.startBar;
  let outOfAir = false;

  if (tank.isUmbilical) {
    gasBurnLMin = round1(s.sacLMin * ata * ex.sacMult * coldSacMult);
    maxBottomTimeMin = 999;
    remainingBar = 200;
  } else if (mode.isCcr) {
    // CCR consumes metabolic O2 independent of depth; bounded by scrubber duration & O2 cylinder
    gasBurnLMin = round1(ex.o2LMin * coldSacMult);
    const o2EnduranceMin = (totalGasL * 0.80) / Math.max(0.5, gasBurnLMin);
    const scrubberCap = tank.scrubberMin || 180;
    maxBottomTimeMin = Math.round(Math.min(o2EnduranceMin, scrubberCap));
    const usedL = gasBurnLMin * (s.bottomTimeMin + s.decoDoneMin);
    remainingBar = Math.max(0, Math.round((totalGasL - usedL) / Math.max(1, tank.liters)));
    outOfAir = remainingBar <= 0 || (s.bottomTimeMin + s.decoDoneMin) > scrubberCap;
    if ((s.bottomTimeMin + s.decoDoneMin) > scrubberCap) {
      warnings.push(`CCR CO2 Scrubber exhausted (> ${scrubberCap} min) — hypercapnia / CO2 blackout hazard!`);
    }
  } else {
    gasBurnLMin = round1(s.sacLMin * ata * ex.sacMult * coldSacMult);
    // Reserve 50 bar (or ~25%) for ascent & safety
    const usableGasL = Math.max(0, tank.liters * Math.max(0, tank.startBar - 50));
    maxBottomTimeMin = Math.max(1, Math.round(usableGasL / Math.max(1, gasBurnLMin)));
    const ascentAvgAta = (ata + surfaceAta) * 0.5;
    const ascentMin = s.depthM / Math.max(2, s.ascentRateMMin);
    const totalUsedL = gasBurnLMin * s.bottomTimeMin + (s.sacLMin * ascentAvgAta * ex.sacMult) * ascentMin + (s.sacLMin * 1.5 * ex.sacMult) * s.decoDoneMin;
    remainingBar = Math.max(0, Math.round((totalGasL - totalUsedL) / Math.max(1, tank.liters)));
    outOfAir = remainingBar <= 0;
    if (outOfAir) {
      warnings.push(`OUT OF AIR! Cylinder depleted (${Math.round(totalUsedL)} L needed vs ${Math.round(totalGasL)} L total) — switch to Emergency Ascent or buddy breathing!`);
    } else if (remainingBar < 50) {
      warnings.push(`Low reserve gas (${remainingBar} bar < 50 bar reserve) — turn dive immediately.`);
    }
  }

  // 6. Henry's Law NDL & Decompression Sickness ("The Bends")
  const ndlMin = gas.fN2 <= 0.01 ? 999 : computeNdlMinutes(eadM);
  const ndlOverrunMin = Math.max(0, s.bottomTimeMin - ndlMin);
  // Required deco stop minutes scale with overrun and EAD
  const decoRequiredMin = ndlOverrunMin <= 0
    ? (s.depthM >= 15 ? 3 : 0) // 3-min standard safety stop
    : Math.round(3 + ndlOverrunMin * (0.65 + Math.max(0, eadM - 15) * 0.045));
  const omittedDecoMin = Math.max(0, decoRequiredMin - s.decoDoneMin);
  const excessAscentMMin = Math.max(0, s.ascentRateMMin - 10);
  const altitudeMult = surfaceAta < 0.92 ? (1.0 + (0.95 - surfaceAta) * 2.2) : 1.0;

  let rawDcs = 0;
  if (gas.fN2 > 0.01) {
    if (ndlOverrunMin > 0 && omittedDecoMin > 0) {
      rawDcs += 12 + omittedDecoMin * 3.8 + (eadM > 30 ? (eadM - 30) * 0.7 : 0);
    } else if (omittedDecoMin > 0 && s.depthM >= 15) {
      rawDcs += 3; // skipping optional 3-min safety stop
    }
    if (excessAscentMMin > 0) {
      rawDcs += excessAscentMMin * 2.6 * (s.depthM / 18);
    }
    rawDcs *= altitudeMult * (projectedCoreTempC < 35.5 ? 1.25 : 1.0);
  }
  const dcsRiskPct = Math.round(clamp(rawDcs, 0, 96));
  if (omittedDecoMin > 3 && ndlOverrunMin > 0) {
    warnings.push(`OMITTED DECOMPRESSION (${s.decoDoneMin}/${decoRequiredMin} min stops completed): ${dcsRiskPct}% risk of Decompression Sickness ("The Bends")!`);
  }
  if (excessAscentMMin >= 4) {
    warnings.push(`Rapid ascent (${s.ascentRateMMin} m/min > 10 m/min safe limit) increases nitrogen bubble formation.`);
  }

  // 7. Boyle's Law Pulmonary Barotrauma & Arterial Gas Embolism (AGE)
  let rawBaro = 0;
  if (s.breathHoldOnAscent) {
    // Even 3–4 m breath-held ascent on compressed gas can rupture alveoli!
    rawBaro = clamp(24 + (pressureRatio - 1) * 48 + Math.max(0, s.ascentRateMMin - 10) * 1.4, 24, 96);
    warnings.push(`BOYLE BAROTRAUMA DANGER: Breath-holding during SCUBA ascent expands trapped lung gas ${pressureRatio}× — acute pneumothorax & AGE hazard!`);
  } else if (s.ascentRateMMin >= 18 || mode.isEmergency) {
    rawBaro = clamp((s.ascentRateMMin - 14) * 3.2 - (effSkill - 5) * 3.5, 4, 68);
  }
  const barotraumaRiskPct = Math.round(clamp(rawBaro, 0, 96));

  // 8. Overall Dive Control / Execution Check %
  const adjSkill = clamp(effSkill - narcosisPenSkill, 1, 10);
  const hazardPen = Math.round(o2ToxRiskPct * 0.45 + dcsRiskPct * 0.35 + barotraumaRiskPct * 0.45 + (outOfAir ? 30 : 0) + (projectedCoreTempC < 35 ? 12 : 0));
  const rawSuccess = 86 + (adjSkill - 5) * 5.2 + (s.diverEndurance - 5) * 1.8 - Math.max(0, (s.depthM - 18) * 0.45) - (ex.key === 'panic_sprint' ? 16 : ex.key === 'heavy_work' ? 6 : 0) - hazardPen;
  const diveSuccessPct = Math.round(clamp(rawSuccess, 3, 98));

  if (narcosisPenSkill > 0) factors.push(`Narcosis -${narcosisPenSkill.toFixed(1)} sk`);
  if (o2ToxRiskPct >= 15) factors.push(`CNS O2 Risk ${o2ToxRiskPct}%`);
  if (dcsRiskPct >= 12) factors.push(`DCS Bends ${dcsRiskPct}%`);
  if (barotraumaRiskPct >= 12) factors.push(`Barotrauma ${barotraumaRiskPct}%`);

  let verdict = 'Safe Dive Profile';
  let verdictTone = 'ok';
  if (outOfAir || o2ToxRiskPct >= 40 || dcsRiskPct >= 40 || barotraumaRiskPct >= 35 || diveSuccessPct < 45) {
    verdict = outOfAir ? 'OUT OF AIR EMERGENCY' : barotraumaRiskPct >= 35 ? 'BAROTRAUMA / AGE HAZARD' : o2ToxRiskPct >= 40 ? 'CNS O2 TOXICITY HAZARD' : 'CRITICAL DIVE HAZARD';
    verdictTone = 'danger';
  } else if (o2ToxRiskPct >= 12 || dcsRiskPct >= 15 || barotraumaRiskPct >= 12 || narcosisPenSkill >= 2 || diveSuccessPct < 72) {
    verdict = 'Elevated Dive Risk';
    verdictTone = 'warn';
  }

  return {
    mode: mode.key,
    state: s,
    effSkill: round1(effSkill),
    ata,
    pressureRatio,
    ppO2Bar,
    ppN2Bar,
    eadM,
    endM,
    ndlMin,
    decoRequiredMin,
    omittedDecoMin,
    gasBurnLMin,
    maxBottomTimeMin,
    remainingBar,
    outOfAir,
    narcosisTier,
    narcosisPenSkill,
    o2ToxRiskPct,
    dcsRiskPct,
    barotraumaRiskPct,
    projectedCoreTempC,
    diveSuccessPct,
    factors,
    warnings,
    verdict,
    verdictTone
  };
}

/**
 * Roll Dive Execution & Physiological Hazard Check (d100).
 */
export function resolveDivingRoll(rawState, rawRoll = null, rng = Math.random) {
  const ev = evaluateDivingScenario(rawState);
  const next = Object.assign({}, ev.state);
  const hasCustom = rawRoll !== null && rawRoll !== '' && Number.isFinite(Number(rawRoll)) && Number(rawRoll) >= 1 && Number(rawRoll) <= 100;
  const roll = hasCustom ? Math.round(Number(rawRoll)) : (Math.floor((rng || Math.random)() * 100) + 1);
  const r2 = () => Math.floor((rng || Math.random)() * 100) + 1;

  const success = roll <= ev.diveSuccessPct;
  const critClean = roll <= Math.max(4, Math.round(ev.diveSuccessPct * 0.16));

  // Independent physiological hazard evaluations (even skilled divers get bent if deco stops are skipped!)
  const dcsTriggered = !critClean && ev.dcsRiskPct > 0 && r2() <= (success ? Math.round(ev.dcsRiskPct * 0.75) : Math.min(98, ev.dcsRiskPct + 15));
  const baroTriggered = !critClean && ev.barotraumaRiskPct > 0 && r2() <= (success ? Math.round(ev.barotraumaRiskPct * 0.75) : Math.min(98, ev.barotraumaRiskPct + 18));
  const o2Triggered = !critClean && ev.o2ToxRiskPct > 0 && r2() <= (success ? Math.round(ev.o2ToxRiskPct * 0.70) : Math.min(98, ev.o2ToxRiskPct + 16));

  const complications = [];
  if (baroTriggered) complications.push(ev.mode === 'free_dive' ? 'Ear/Sinus Barotrauma Squeeze' : 'Pulmonary Barotrauma / AGE (Pneumothorax!)');
  if (dcsTriggered) complications.push('Decompression Sickness ("The Bends")');
  if (o2Triggered) complications.push(ev.mode === 'free_dive' ? 'Shallow-Water Blackout / Aspiration!' : (ev.ppO2Bar < 0.16 ? 'Hypoxic Blackout!' : 'CNS Oxygen Seizure / Aspiration!'));

  let tier = 'clean';
  let detail = '';
  if (complications.length > 0) {
    tier = 'trauma';
    detail = `PHYSIOLOGICAL INCIDENT: ${complications.join(' + ')}! Core ~${ev.projectedCoreTempC}°C. Click Apply → Medical to commit trauma.`;
  } else if (success) {
    tier = critClean ? 'crit_clean' : 'clean';
    detail = ev.mode === 'free_dive'
      ? `Clean free-dive to ${next.depthM} m (${ev.plannedSec}s apnea) and safe surface recovery! Core ~${ev.projectedCoreTempC}°C.`
      : `Controlled dive to ${next.depthM} m (${ev.ata} ATA, ${ev.remainingBar} bar left) and clean ascent. Core ~${ev.projectedCoreTempC}°C.`;
  } else {
    tier = 'snag';
    detail = `Dive snag / disorientation / heavy exertion (${ev.narcosisPenSkill >= 2 ? 'narcosis confusion, ' : ''}extra gas burned, core ~${ev.projectedCoreTempC}°C), but surfaced without acute barotrauma.`;
  }

  const outcome = {
    tier,
    success: success && complications.length === 0,
    dcsTriggered,
    baroTriggered,
    o2Triggered,
    complications,
    roll,
    isAuto: !hasCustom,
    chancePct: ev.diveSuccessPct,
    projectedCoreTempC: ev.projectedCoreTempC,
    summary: `${tier === 'trauma' ? 'DIVE TRAUMA' : tier === 'crit_clean' ? 'TEXTBOOK DIVE' : tier === 'clean' ? 'SAFE DIVE' : 'DIVE SNAG'} (${hasCustom ? 'Roll' : 'Auto'} ${roll} ${success ? '≤' : '>'} ${ev.diveSuccessPct}%) — ${detail}`
  };
  next.lastRollOutcome = outcome;

  return { state: normalizeDivingState(next), evalRes: ev, outcome };
}

/**
 * Commit dive thermal exposure, fatigue, Decompression Sickness, Pulmonary Barotrauma / AGE,
 * or CNS O2/Blackout aspiration directly onto a combatant's live Medical state.
 */
export function applyDivingOutcomeToCombatant(combatant, rawState, outcome = null) {
  if (!combatant) return null;
  const ev = evaluateDivingScenario(rawState);
  const res = outcome || ev.state.lastRollOutcome;
  const suit = DIVING_SUIT_PRESETS[ev.state.suitPreset];
  const ex = DIVING_EXERTION_PRESETS[ev.state.exertion];

  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  const med = combatant.medical;
  if (med.consciousness === 'dead') {
    return { applied: false, note: `${combatant.name} is deceased.` };
  }

  const notes = [];
  // Thermal & wetness update
  med.coreTempC = round1(Math.min(med.coreTempC, ev.projectedCoreTempC));
  if (!suit.keepsDry) {
    med.wetnessPct = Math.max(med.wetnessPct || 0, 95);
  }
  notes.push(`Core ${med.coreTempC.toFixed(1)}°C${suit.keepsDry ? ' (Drysuit)' : ' (Soaked)'}`);

  // Exertion fatigue
  applyExertionToMedicalState(med, {
    aerobicAdd: ex.fatAdd,
    anaerobicDrain: Math.round(ex.fatAdd * 0.7),
    endurance: combatant.endurance || 5
  });

  if (res) {
    if (res.dcsTriggered) {
      const sev = ev.dcsRiskPct >= 55 ? 'severe' : ev.dcsRiskPct >= 25 ? 'moderate' : 'mild';
      med.conditions = addOrUpdateCondition(med.conditions, {
        type: 'dcs_bends',
        severity: sev,
        isChronic: false,
        hours: sev === 'severe' ? 48 : 24
      });
      med.painLoad = clamp((med.painLoad || 0) + (sev === 'severe' ? 32 : 18), 0, 100);
      notes.push(`DCS Bends (${sev})`);
    }
    if (res.baroTriggered) {
      if (ev.mode === 'free_dive') {
        med.painLoad = clamp((med.painLoad || 0) + 18, 0, 100);
        med.concussionLoad = clamp((med.concussionLoad || 0) + 14, 0, 100);
        notes.push('Sinus/Ear Barotrauma');
      } else {
        // Pulmonary Barotrauma + Arterial Gas Embolism (AGE)
        med.pneumoSeverity = Math.min(0.95, round2((med.pneumoSeverity || 0) + 0.42));
        med.concussionLoad = clamp((med.concussionLoad || 0) + 38, 0, 100);
        med.painLoad = clamp((med.painLoad || 0) + 36, 0, 100);
        med.wounds = Array.isArray(med.wounds) ? med.wounds : [];
        med.wounds.push({
          id: `w_baro_${Date.now()}`,
          label: 'Pulmonary Barotrauma / AGE',
          hitZone: 'Thorax',
          totalBleedMlSec: 1.4,
          bleedInternalMlSec: 1.4,
          bleedExtremityMlSec: 0,
          bleedPackableMlSec: 0,
          burnFluidLossMlSec: 0,
          pneumoAdd: 0.42,
          painAdd: 36,
          criticalRemainingSec: 900,
          flags: ['Pneumothorax', 'Arterial Gas Embolism'],
          healingLabel: '14–30 days (Hyperbaric / Chest Tube)'
        });
        notes.push('Pulmonary Barotrauma + AGE (+42% Pneumo)');
      }
    }
    if (res.o2Triggered) {
      med.pneumoSeverity = Math.min(0.95, round2((med.pneumoSeverity || 0) + 0.30));
      med.concussionLoad = clamp((med.concussionLoad || 0) + 45, 0, 100);
      med.consciousness = 'unconscious';
      combatant.posture = 'Prone';
      combatant.actionQueue = [];
      notes.push(ev.mode === 'free_dive' ? 'Shallow-Water Blackout (Unconscious + Aspiration)' : 'CNS O2 Convulsion / Blackout (Unconscious + Aspiration)');
    }
  }

  recomputeVitalsSnapshot(med);
  return {
    applied: true,
    note: `${combatant.name}: ${notes.join(' • ')}`
  };
}
