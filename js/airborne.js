/**
 * Parachuting, HALO/HAHO, Static-Line, BASE & Paragliding Aerodynamics Engine (zero DOM).
 * Gated by Modern / WW2 / Sci-Fi settings (`modernTechSolvers || scifiRules`).
 *
 * Physics & Aerodynamics Modeled:
 * 1. Wing Loading (kg/m²): totalMassKg / canopyAreaM2 scales sink rate, forward airspeed & opening shock G.
 * 2. Altitude Lapse Rate & Air Density: rho(z) = rho0 * exp(-z / 8500), T(z) = T0 - 6.5°C/km (hypoxia > 4000 m without O2!).
 * 3. Two-Phase Trajectory Integration (Freefall + Canopy):
 *    - Freefall time, terminal velocity at altitude, and high-altitude wind shear (1.6x surface wind).
 *    - Canopy glide reach (L/D), headwind/crosswind/tailwind drift, backward-drift stall warnings, and DZ CEP95 (±m).
 * 4. Malfunction, Reserve Cutaway Altitude Gate & Landing PLF Trauma:
 *    - Cutaway + reserve deployment requires >= 220 m AGL margin (zero margin on low BASE jumps).
 *    - Touchdown vertical + horizontal speed converts to equivalent drop height h_eq = (vz² + 0.18*vh²) / (2g),
 *      delegating directly to `evaluateFallImpact()` (`js/climbing.js`) and `applyWoundSpecToCombatant()` (`js/medical.js`).
 */

import { getGameSettings, scaleSkillValue } from './settings.js';
import { LANDING_SURFACE_PRESETS, evaluateFallImpact } from './climbing.js';
import { computeCombatantInventorySummary } from './inventory.js';
import { getEffectiveNonCombatSkill } from './character-gen.js';
import {
  normalizeMedicalState,
  computeEffectiveCapabilities,
  applyWoundSpecToCombatant,
  recomputeVitalsSnapshot
} from './medical.js';

const G = 9.80665;

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function round1(v) {
  return Math.round((Number(v) || 0) * 10) / 10;
}

function round2(v) {
  return Math.round((Number(v) || 0) * 100) / 100;
}

export const AIR_MODES = Object.freeze({
  static_line: {
    key: 'static_line',
    label: 'Military Static-Line Mass Drop (Low Altitude)',
    shortLabel: 'Static-Line',
    hasReserve: true,
    baseMalfPct: 2.2,
    desc: 'Automatic deployment on exit (250–450 m AGL). Minimal canopy steering; landing relies on a solid Parachute Landing Fall (PLF).'
  },
  halo_freefall: {
    key: 'halo_freefall',
    label: 'HALO — High-Altitude Low-Opening (Stealth Freefall)',
    shortLabel: 'HALO Freefall',
    hasReserve: true,
    baseMalfPct: 2.8,
    desc: 'Exit 4,500–9,500 m (requires O2 > 4,000 m), plunge at terminal speed to slash wind drift & radar signature, pull low at 600–1,200 m.'
  },
  haho_infil: {
    key: 'haho_infil',
    label: 'HAHO — High-Altitude High-Opening (Stand-Off Glide)',
    shortLabel: 'HAHO Glide',
    hasReserve: true,
    baseMalfPct: 2.4,
    desc: 'Deploy immediately near exit altitude and glide 15–45 km cross-border under a steerable ram-air canopy using wind aloft.'
  },
  base_low_jump: {
    key: 'base_low_jump',
    label: 'BASE / Roof / Cliff Low-Altitude Jump (No Reserve!)',
    shortLabel: 'BASE Jump',
    hasReserve: false,
    baseMalfPct: 5.5,
    desc: 'Single-canopy sub-terminal exit (80–300 m). Zero reserve cutaway altitude; off-heading opening risks immediate cliff/building strike.'
  },
  paraglider_wing: {
    key: 'paraglider_wing',
    label: 'Paraglider / Paramotor / Slope Launch',
    shortLabel: 'Paraglider',
    hasReserve: true,
    baseMalfPct: 3.2,
    desc: 'Foot-launched high-aspect wing (L/D ~8.5) riding ridges or gliding silently from mountains; vulnerable to lee-side turbulent rotor collapse.'
  }
});

export const AIR_CANOPY_PRESETS = Object.freeze({
  round_t10_ww2: {
    key: 'round_t10_ww2',
    label: 'WW2 / T-10 Military Round Canopy (65 m², Unsteered)',
    areaM2: 65,
    refLoadKgM2: 1.85,
    baseSinkMs: 5.8,
    baseAirspeedMs: 1.5,
    flareSinkMult: 0.95,
    openShockG: 5.4,
    steerable: false,
    rigMassKg: 16
  },
  round_t11_modern: {
    key: 'round_t11_modern',
    label: 'Modern T-11 Cruciform Round Canopy (76 m², Low Sink)',
    areaM2: 76,
    refLoadKgM2: 1.75,
    baseSinkMs: 5.0,
    baseAirspeedMs: 1.5,
    flareSinkMult: 0.94,
    openShockG: 4.1,
    steerable: false,
    rigMassKg: 17
  },
  ramair_mil_mc4: {
    key: 'ramair_mil_mc4',
    label: 'Military Ram-Air Square MC-4 / RA-1 (34 m², L/D 3.2)',
    areaM2: 34,
    refLoadKgM2: 3.6,
    baseSinkMs: 3.8,
    baseAirspeedMs: 12.2,
    flareSinkMult: 0.34,
    openShockG: 3.8,
    steerable: true,
    rigMassKg: 15
  },
  ramair_sport_fast: {
    key: 'ramair_sport_fast',
    label: 'Sport / High-Speed Ram-Air Square (16 m², Fast Flare)',
    areaM2: 16,
    refLoadKgM2: 5.6,
    baseSinkMs: 5.2,
    baseAirspeedMs: 15.6,
    flareSinkMult: 0.30,
    openShockG: 4.5,
    steerable: true,
    rigMassKg: 9
  },
  paraglider_wing_26: {
    key: 'paraglider_wing_26',
    label: 'Cross-Country Paraglider Wing (26 m², L/D 8.5)',
    areaM2: 26,
    refLoadKgM2: 3.6,
    baseSinkMs: 1.15,
    baseAirspeedMs: 9.8,
    flareSinkMult: 0.38,
    openShockG: 1.8,
    steerable: true,
    rigMassKg: 11
  },
  wingsuit_ramair: {
    key: 'wingsuit_ramair',
    label: 'Wingsuit (Freefall L/D 2.6) + 20 m² Ram-Air Main',
    areaM2: 20,
    refLoadKgM2: 4.8,
    baseSinkMs: 4.5,
    baseAirspeedMs: 13.8,
    flareSinkMult: 0.32,
    openShockG: 4.4,
    steerable: true,
    hasWingsuit: true,
    rigMassKg: 12
  }
});

export const AIR_WIND_REL = Object.freeze({
  tailwind: { key: 'tailwind', label: 'Tailwind (Pushes Glide / Extends Range)', dirSign: +1, driftFactor: 0.4 },
  crosswind: { key: 'crosswind', label: 'Crosswind (Lateral Drift Off DZ Axis)', dirSign: 0, driftFactor: 1.0 },
  headwind: { key: 'headwind', label: 'Headwind (Cuts Ground Speed / Aids Soft Flare)', dirSign: -1, driftFactor: 0.35 }
});

export const AIR_DZ_SIZES = Object.freeze({
  open_field: { key: 'open_field', label: 'Open Field / Wide DZ (300 m+ Clear)', radiusM: 180, obstPenPct: 0 },
  clearing_tight: { key: 'clearing_tight', label: 'Tight Forest Clearing / Road (60 m)', radiusM: 35, obstPenPct: -12 },
  urban_rooftop: { key: 'urban_rooftop', label: 'Urban Rooftop / Courtyard (20 m — High Strike Risk)', radiusM: 12, obstPenPct: -24 },
  water_dz: { key: 'water_dz', label: 'Open Water / Maritime DZ (Heavy Kit Sinking Risk!)', radiusM: 250, obstPenPct: -8, isWater: true }
});

export const AIR_SCENARIO_PRESETS = Object.freeze({
  ww2_normandy_drop: {
    key: 'ww2_normandy_drop',
    label: 'WW2 Night Static-Line Paratrooper Drop (280 m, T-10)',
    sceneName: 'Night Static-Line Combat Drop',
    mode: 'static_line',
    canopy: 'round_t10_ww2',
    exitAltM: 280,
    openAltM: 250,
    surfaceWindMs: 7.5,
    windRel: 'crosswind',
    groundTempC: 12,
    dzSize: 'clearing_tight',
    landingSurface: 'soil_turf',
    hasOxygenMask: false,
    nightJump: true,
    turbulentGusts: false,
    notes: 'Low-altitude unsteered static-line drop with combat gear — high wind scatter and heavy PLF impact on uneven ground.'
  },
  sof_halo_night: {
    key: 'sof_halo_night',
    label: 'SOF Night HALO Infiltration (7,500 m Exit, 900 m Pull)',
    sceneName: 'Night HALO Stealth Insertion',
    mode: 'halo_freefall',
    canopy: 'ramair_mil_mc4',
    exitAltM: 7500,
    openAltM: 900,
    surfaceWindMs: 5.0,
    windRel: 'headwind',
    groundTempC: 18,
    dzSize: 'clearing_tight',
    landingSurface: 'soil_turf',
    hasOxygenMask: true,
    nightJump: true,
    turbulentGusts: false,
    notes: 'High-altitude -31 °C exit on supplemental O2; 115 s terminal freefall minimizes drift before low MC-4 opening.'
  },
  haho_cross_border: {
    key: 'haho_cross_border',
    label: 'HAHO Stand-Off Cross-Border Glide (6,500 m Open)',
    sceneName: 'HAHO 25 km Stand-Off Glide',
    mode: 'haho_infil',
    canopy: 'ramair_mil_mc4',
    exitAltM: 6800,
    openAltM: 6500,
    surfaceWindMs: 6.5,
    windRel: 'tailwind',
    groundTempC: 16,
    dzSize: 'open_field',
    landingSurface: 'soil_turf',
    hasOxygenMask: true,
    nightJump: true,
    turbulentGusts: false,
    notes: 'Immediate opening aloft rides tailwind across 25+ km silently over radar/borders — requires O2 & cold-weather gloves.'
  },
  base_urban_tower: {
    key: 'base_urban_tower',
    label: 'Urban Skyscraper BASE Escape (160 m — Zero Reserve!)',
    sceneName: 'Rooftop BASE Escape (160 m)',
    mode: 'base_low_jump',
    canopy: 'ramair_sport_fast',
    exitAltM: 160,
    openAltM: 135,
    surfaceWindMs: 6.0,
    windRel: 'crosswind',
    groundTempC: 18,
    dzSize: 'urban_rooftop',
    landingSurface: 'concrete_rock',
    hasOxygenMask: false,
    nightJump: true,
    turbulentGusts: true,
    notes: 'Sub-terminal 160 m jump leaves zero time for a reserve cutaway; gusty urban crosswinds risk off-heading wall strike.'
  },
  alpine_paraglider: {
    key: 'alpine_paraglider',
    label: 'Alpine Ridge Paraglider Insertion (1,200 m Drop)',
    sceneName: 'Alpine Paraglider Glide',
    mode: 'paraglider_wing',
    canopy: 'paraglider_wing_26',
    exitAltM: 1200,
    openAltM: 1200,
    surfaceWindMs: 5.5,
    windRel: 'tailwind',
    groundTempC: 10,
    dzSize: 'open_field',
    landingSurface: 'soil_turf',
    hasOxygenMask: false,
    nightJump: false,
    turbulentGusts: false,
    notes: '8.5:1 glide ratio covers >10 km silently from a mountain ridge; watch for mountain rotor turbulence.'
  },
  custom: {
    key: 'custom',
    label: 'Custom Airborne / Jump Profile',
    sceneName: 'Custom Airborne Insertion',
    mode: 'halo_freefall',
    canopy: 'ramair_mil_mc4',
    exitAltM: 3500,
    openAltM: 1000,
    surfaceWindMs: 5.0,
    windRel: 'headwind',
    groundTempC: 16,
    dzSize: 'open_field',
    landingSurface: 'soil_turf',
    hasOxygenMask: false,
    nightJump: false,
    turbulentGusts: false,
    notes: 'Custom parachute, HALO/HAHO, BASE, or paraglider jump.'
  }
});

export function createDefaultAirborneState() {
  const p = AIR_SCENARIO_PRESETS.sof_halo_night;
  return {
    preset: p.key,
    sceneName: p.sceneName,
    mode: p.mode,
    canopy: p.canopy,
    exitAltM: p.exitAltM,
    openAltM: p.openAltM,
    surfaceWindMs: p.surfaceWindMs,
    windRel: p.windRel,
    groundTempC: p.groundTempC,
    dzSize: p.dzSize,
    landingSurface: p.landingSurface,
    jumperSkill: 6,
    jumperAgility: 5,
    jumperStrength: 5,
    bodyMassKg: 78,
    carriedKitKg: 18,
    hasOxygenMask: p.hasOxygenMask,
    nightJump: p.nightJump,
    turbulentGusts: p.turbulentGusts,
    notes: p.notes,
    lastRollOutcome: null
  };
}

export function normalizeAirborneState(raw) {
  const def = createDefaultAirborneState();
  if (!raw || typeof raw !== 'object') return def;
  const pick = (k, map, fb) => (map[k] ? k : fb);
  const num = (v, min, max, fb) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  const exitAltM = Math.round(num(raw.exitAltM, 40, 12000, def.exitAltM));
  const openAltM = Math.round(clamp(num(raw.openAltM, 30, exitAltM, def.openAltM), 30, exitAltM));
  return {
    preset: pick(raw.preset, AIR_SCENARIO_PRESETS, def.preset),
    sceneName: String(raw.sceneName || def.sceneName).slice(0, 96),
    mode: pick(raw.mode, AIR_MODES, def.mode),
    canopy: pick(raw.canopy, AIR_CANOPY_PRESETS, def.canopy),
    exitAltM,
    openAltM,
    surfaceWindMs: round1(num(raw.surfaceWindMs, 0, 35, def.surfaceWindMs)),
    windRel: pick(raw.windRel, AIR_WIND_REL, def.windRel),
    groundTempC: round1(num(raw.groundTempC, -40, 50, def.groundTempC)),
    dzSize: pick(raw.dzSize, AIR_DZ_SIZES, def.dzSize),
    landingSurface: pick(raw.landingSurface, LANDING_SURFACE_PRESETS, def.landingSurface),
    jumperSkill: round1(num(raw.jumperSkill, 1, 10, def.jumperSkill)),
    jumperAgility: round1(num(raw.jumperAgility, 1, 10, def.jumperAgility)),
    jumperStrength: round1(num(raw.jumperStrength, 1, 10, def.jumperStrength)),
    bodyMassKg: round1(num(raw.bodyMassKg, 35, 180, def.bodyMassKg)),
    carriedKitKg: round1(num(raw.carriedKitKg, 0, 90, def.carriedKitKg)),
    hasOxygenMask: Boolean(raw.hasOxygenMask),
    nightJump: Boolean(raw.nightJump),
    turbulentGusts: Boolean(raw.turbulentGusts),
    notes: String(raw.notes || '').slice(0, 320),
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

/**
 * Pull Jumper Skill, Agility, Strength, Body & Carried Kit Mass, and live Atmosphere Wind/Temp/Light.
 */
export function buildAirbornePullFromScene(prevState, combatant, db) {
  const cur = normalizeAirborneState(prevState);
  if (combatant) {
    const caps = computeEffectiveCapabilities(combatant, db);
    const inv = computeCombatantInventorySummary(combatant, db);
    cur.jumperSkill = getEffectiveNonCombatSkill(combatant, 'athletics', db, 5);
    cur.jumperAgility = clamp(Math.round((caps.effectiveAgility || combatant.agility || 5) * 2) / 2, 1, 10);
    cur.jumperStrength = clamp(Math.round((caps.effectiveStrength || combatant.strength || 5) * 2) / 2, 1, 10);
    cur.bodyMassKg = round1(Number(combatant.massKg) || 78);
    cur.carriedKitKg = round1(Number(inv?.totalCarriedKg) || 0);
  }
  const env = db?.environment;
  if (env) {
    if (Number.isFinite(Number(env.windSpeedMs))) cur.surfaceWindMs = round1(Number(env.windSpeedMs));
    if (Number.isFinite(Number(env.tempC))) cur.groundTempC = round1(Number(env.tempC));
    if (env.ambientLight) cur.nightJump = env.ambientLight === 'starlight' || env.ambientLight === 'pitch_dark';
  }
  return normalizeAirborneState(cur);
}

/**
 * Evaluate full parachute / HALO / HAHO / BASE / paraglider aerodynamics, wind drift,
 * wing loading, malfunction & reserve cutaway margin, and landing impact kinematics.
 */
export function evaluateAirborneScenario(rawState) {
  const s = normalizeAirborneState(rawState);
  const mode = AIR_MODES[s.mode];
  const canopy = AIR_CANOPY_PRESETS[s.canopy];
  const windSpec = AIR_WIND_REL[s.windRel];
  const dz = AIR_DZ_SIZES[s.dzSize];
  const effSkill = clamp(scaleSkillValue(s.jumperSkill, getGameSettings()), 1, 10);

  const warnings = [];
  const factors = [`Skill ${effSkill.toFixed(1)}`, canopy.steerable ? 'Steerable' : 'Unsteered'];

  // 1. Wing Loading (kg/m²) & Aerodynamic Speed Scaling
  const totalMassKg = round1(s.bodyMassKg + s.carriedKitKg + canopy.rigMassKg);
  const wingLoadingKgM2 = round2(totalMassKg / Math.max(8, canopy.areaM2));
  const loadRatio = Math.sqrt(wingLoadingKgM2 / Math.max(0.5, canopy.refLoadKgM2));

  // 2. Altitude Lapse Rate & Hypoxia Check (6.5 °C per 1000 m)
  const exitTempC = round1(s.groundTempC - (s.exitAltM / 1000) * 6.5);
  const needsOxygen = s.exitAltM > 4000;
  const hypoxicExit = needsOxygen && !s.hasOxygenMask;
  if (hypoxicExit) {
    warnings.push(`HIGH-ALTITUDE HYPOXIA (${s.exitAltM} m without O2!): Time of Useful Consciousness rapidly drops — equip bailout O2 mask!`);
  }
  if (exitTempC <= -15) {
    warnings.push(`Sub-zero exit air (${exitTempC}°C @ ${s.exitAltM} m) — cold-numb hands risk botched ripcord/toggle pulls without winter gloves.`);
  }

  // 3. Freefall Phase (Exit Alt -> Open Alt)
  const freefallAltM = s.mode === 'paraglider_wing' ? 0 : Math.max(0, s.exitAltM - s.openAltM);
  const avgFreefallAltM = s.openAltM + freefallAltM * 0.5;
  const relAirDensityFF = Math.exp(-avgFreefallAltM / 8500);
  const freefallBaseSink = canopy.hasWingsuit ? 20.5 : 54.0;
  const freefallSinkMs = round1(freefallBaseSink / Math.sqrt(Math.max(0.25, relAirDensityFF)));
  const freefallSec = freefallAltM > 0 ? Math.round(freefallAltM / Math.max(10, freefallSinkMs)) : 0;
  const wingsuitHorizM = canopy.hasWingsuit ? Math.round(freefallAltM * 2.6) : 0;

  // 4. Canopy Phase (Open Alt -> Ground)
  const canopySinkMs = round1(canopy.baseSinkMs * loadRatio);
  const canopyAirspeedMs = round1(canopy.baseAirspeedMs * loadRatio);
  const canopySec = Math.round(s.openAltM / Math.max(0.8, canopySinkMs));
  const totalFlightMin = round1((freefallSec + canopySec) / 60);

  // Multi-layer wind integration (aloft wind averages ~1.55x surface wind at altitude)
  const windAloftMs = s.surfaceWindMs * (1 + Math.min(0.85, (s.openAltM / 4500) * 0.65));
  const freefallDriftM = Math.round(freefallSec * (s.surfaceWindMs * 1.45) * 0.75);

  // Canopy forward groundspeed & max glide reach
  const groundSpeedMs = round1(canopyAirspeedMs + windSpec.dirSign * windAloftMs);
  const backwardDrift = groundSpeedMs < 0;
  if (backwardDrift && canopy.steerable) {
    warnings.push(`BACKWARD DRIFT: Headwind aloft (${round1(windAloftMs)} m/s) exceeds canopy forward speed (${canopyAirspeedMs} m/s)!`);
  }
  const maxGlideKm = round1(Math.max(0, (wingsuitHorizM + Math.max(0, groundSpeedMs) * canopySec) / 1000));
  const uncompensatedDriftM = Math.round(freefallDriftM + (canopy.steerable ? windAloftMs * canopySec * 0.16 * windSpec.driftFactor : windAloftMs * canopySec * 0.92));

  // 5. Opening Shock G & Malfunction / Reserve Cutaway Gate
  const openingShockG = round1(canopy.openShockG * clamp(loadRatio, 0.75, 1.55) * (s.mode === 'base_low_jump' ? 0.75 : 1.0));
  const reserveMarginM = s.openAltM - 220;
  const canCutawayReserve = mode.hasReserve && reserveMarginM >= 0;
  if (!canCutawayReserve && s.mode !== 'paraglider_wing') {
    warnings.push(mode.hasReserve
      ? `LOW OPENING (${s.openAltM} m AGL): Insufficient altitude (< 220 m) for main cutaway & reserve inflation!`
      : 'SINGLE-CANOPY BASE RIG: Zero reserve parachute — main malfunction is unrecoverable!');
  }

  const malfPct = round1(clamp(
    mode.baseMalfPct + (s.turbulentGusts ? 2.8 : 0) + (wingLoadingKgM2 > 5.8 ? 1.8 : 0) + (hypoxicExit ? 4.5 : 0) - (effSkill - 5) * 0.35,
    0.8,
    24
  ));

  // 6. Drop Zone Accuracy CEP95 (±m)
  const baseCepM = canopy.steerable ? (42 - effSkill * 3.4) : (165 - effSkill * 10);
  const cep95M = Math.round(clamp(
    (baseCepM + uncompensatedDriftM * (canopy.steerable ? 0.08 : 0.28)) * (s.nightJump ? 1.35 : 1.0) * (s.turbulentGusts ? 1.45 : 1.0),
    6,
    1800
  ));
  const onTargetPct = Math.round(clamp(
    78 + (effSkill - 5) * 5.5 + dz.obstPenPct - (s.nightJump ? 10 : 0) - (s.turbulentGusts ? 14 : 0) - (hypoxicExit ? 22 : 0) - (cep95M > dz.radiusM ? Math.min(40, Math.round(((cep95M - dz.radiusM) / Math.max(15, dz.radiusM)) * 18)) : 0),
    6,
    97
  ));

  // 7. Touchdown Impact Kinematics -> Equivalent Drop Height -> climbing.js `evaluateFallImpact`
  const flaredVzMs = round1(canopySinkMs * canopy.flareSinkMult);
  const unFlaredVzMs = canopySinkMs;
  const touchdownVhMs = round1(Math.abs(canopy.steerable ? Math.max(0, canopyAirspeedMs * 0.35 + windSpec.dirSign * s.surfaceWindMs) : s.surfaceWindMs));
  const cleanDropEqM = round2((flaredVzMs * flaredVzMs + 0.14 * touchdownVhMs * touchdownVhMs) / (2 * G));
  const hardDropEqM = round2((unFlaredVzMs * unFlaredVzMs + 0.22 * touchdownVhMs * touchdownVhMs) / (2 * G));

  const landingCheckPct = Math.round(clamp(
    68 + (effSkill - 5) * 5.8 + (s.jumperAgility - 5) * 2.8 + dz.obstPenPct
      - Math.max(0, (s.surfaceWindMs - 7) * 3.5)
      - Math.max(0, (s.carriedKitKg - 15) * 0.55)
      - (s.nightJump ? 10 : 0)
      - (s.turbulentGusts ? 12 : 0)
      - (hypoxicExit ? 24 : 0),
    5,
    97
  ));

  if (s.surfaceWindMs >= 10) {
    warnings.push(`High surface wind (${s.surfaceWindMs} m/s) risks hard downwind landing & canopy dragging across ground.`);
  }
  if (dz.isWater && s.carriedKitKg >= 12) {
    warnings.push(`Water DZ with ${s.carriedKitKg} kg combat kit — unbuckle harness immediately on splashdown or sink!`);
  }

  let verdict = 'Clean Jump Profile';
  let verdictTone = 'ok';
  if (hypoxicExit || backwardDrift || landingCheckPct < 42 || (!canCutawayReserve && malfPct >= 6)) {
    verdict = hypoxicExit ? 'HYPOXIC EXIT HAZARD' : 'High-Risk Airborne Drop';
    verdictTone = 'danger';
  } else if (landingCheckPct < 68 || onTargetPct < 55 || s.surfaceWindMs >= 9) {
    verdict = 'Demanding Drop / Drift';
    verdictTone = 'warn';
  }

  return {
    mode: mode.key,
    state: s,
    effSkill: round1(effSkill),
    totalMassKg,
    wingLoadingKgM2,
    exitTempC,
    hypoxicExit,
    freefallSec,
    freefallSinkMs,
    canopySec,
    canopySinkMs,
    canopyAirspeedMs,
    groundSpeedMs,
    backwardDrift,
    totalFlightMin,
    maxGlideKm,
    uncompensatedDriftM,
    cep95M,
    openingShockG,
    canCutawayReserve,
    malfPct,
    onTargetPct,
    landingCheckPct,
    flaredVzMs,
    unFlaredVzMs,
    touchdownVhMs,
    cleanDropEqM,
    hardDropEqM,
    factors,
    warnings,
    verdict,
    verdictTone
  };
}

/**
 * Resolve one Airborne Jump (d100): tests canopy malfunction (+ reserve cutaway if altitude permits),
 * DZ accuracy miss distance, and landing flare / PLF impact trauma via `evaluateFallImpact()`.
 */
export function resolveAirborneRoll(rawState, rawRoll = null, rng = Math.random) {
  const ev = evaluateAirborneScenario(rawState);
  const next = Object.assign({}, ev.state);
  const hasCustom = rawRoll !== null && rawRoll !== '' && Number.isFinite(Number(rawRoll)) && Number(rawRoll) >= 1 && Number(rawRoll) <= 100;
  const roll = hasCustom ? Math.round(Number(rawRoll)) : (Math.floor((rng || Math.random)() * 100) + 1);
  const rRand = () => (rng || Math.random)();

  // 1. Malfunction check (triggered on crit-high roll or independent rare failure)
  const malfRoll = rRand() * 100;
  const malfunction = roll >= 98 || malfRoll <= ev.malfPct;
  let reserveSaved = false;
  let catastrophicImpact = false;
  let fallDropM = ev.cleanDropEqM;

  if (malfunction) {
    if (ev.canCutawayReserve) {
      const reservePct = Math.round(clamp(74 + (ev.effSkill - 5) * 4.5 - (ev.hypoxicExit ? 25 : 0), 25, 96));
      const resRoll = Math.floor(rRand() * 100) + 1;
      reserveSaved = resRoll <= reservePct;
      fallDropM = reserveSaved ? Math.max(1.8, ev.hardDropEqM * 1.15) : 35.0; // partial reserve vs streamer
      catastrophicImpact = !reserveSaved;
    } else {
      catastrophicImpact = true;
      fallDropM = Math.min(180, Math.max(25, next.openAltM * 0.85));
    }
  } else {
    const landingOk = roll <= ev.landingCheckPct;
    fallDropM = landingOk ? ev.cleanDropEqM : Math.max(1.6, ev.hardDropEqM * (roll >= 90 ? 1.55 : 1.15));
  }

  // 2. DZ miss distance (m)
  const dzHit = !malfunction && roll <= ev.onTargetPct;
  const missDistM = dzHit
    ? Math.round(ev.cep95M * 0.25 * rRand())
    : Math.round(ev.cep95M * (0.65 + rRand() * 0.95));

  // 3. Landing Impact / Trauma evaluation via climbing.js physics!
  const needsTrauma = catastrophicImpact || malfunction || roll > ev.landingCheckPct || fallDropM >= 1.4;
  let impactRes = null;
  if (needsTrauma) {
    impactRes = evaluateFallImpact({
      dropHeightM: fallDropM,
      bodyMassKg: next.bodyMassKg,
      carriedKg: next.carriedKitKg,
      agility: next.jumperAgility,
      strength: next.jumperStrength,
      landingSurface: next.landingSurface,
      breakfallAttempt: !catastrophicImpact,
      breakfallSucceeded: !catastrophicImpact && roll <= ev.landingCheckPct
    });
  }

  let tier = 'clean';
  let detail = '';
  if (catastrophicImpact) {
    tier = 'catastrophic';
    detail = `CANOPY MALFUNCTION — NO RESERVE RECOVERY! Impact ~${impactRes?.vImpactMs || 35} m/s (${impactRes?.decelG || 60} G) — ${impactRes?.woundSpec?.summary || 'Catastrophic impact'}!`;
  } else if (malfunction && reserveSaved) {
    tier = 'reserve_save';
    detail = `MAIN MALFUNCTION → CUTAWAY & RESERVE SAVED! Hard reserve touchdown (${ev.unFlaredVzMs} m/s, ~${missDistM} m off DZ) — ${impactRes?.woundSpec?.summary || 'Rough PLF'}.`;
  } else if (roll <= ev.landingCheckPct) {
    tier = dzHit ? 'clean_on_dz' : 'clean_off_dz';
    detail = dzHit
      ? `Clean touchdown on DZ (~${missDistM} m from center) at ${ev.flaredVzMs} m/s vertical after ${ev.totalFlightMin} min flight!`
      : `Safe landing, but wind drifted you ~${missDistM} m off the target Drop Zone.`;
  } else {
    tier = 'hard_landing';
    detail = `HARD LANDING / BOTCHED PLF (~${missDistM} m off DZ, eq. ${fallDropM} m drop → ${impactRes?.decelG || 12} G) — ${impactRes?.woundSpec?.summary || 'Sprain / Blunt Trauma'}.`;
  }

  const outcome = {
    tier,
    success: tier === 'clean_on_dz' || tier === 'clean_off_dz',
    malfunction,
    reserveSaved,
    catastrophicImpact,
    dzHit,
    missDistM,
    fallDropM,
    impactRes,
    roll,
    isAuto: !hasCustom,
    chancePct: ev.landingCheckPct,
    summary: `${tier === 'catastrophic' ? 'CATASTROPHIC MALF' : tier === 'reserve_save' ? 'RESERVE SAVE' : tier === 'clean_on_dz' ? 'ON TARGET' : tier === 'clean_off_dz' ? 'DRIFTED OFF DZ' : 'HARD LANDING'} (${hasCustom ? 'Roll' : 'Auto'} ${roll} ${roll <= ev.landingCheckPct ? '≤' : '>'} ${ev.landingCheckPct}%) — ${detail}`
  };
  next.lastRollOutcome = outcome;

  return { state: normalizeAirborneState(next), evalRes: ev, outcome };
}

/**
 * Commit airborne high-altitude cold exposure or hard-landing/malfunction trauma directly onto combatant.medical.
 */
export function applyAirborneOutcomeToCombatant(combatant, rawState, outcome = null) {
  if (!combatant) return null;
  const ev = evaluateAirborneScenario(rawState);
  const res = outcome || ev.state.lastRollOutcome;

  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  const med = combatant.medical;
  if (med.consciousness === 'dead') {
    return { applied: false, note: `${combatant.name} is deceased.` };
  }

  const notes = [];
  if (ev.exitTempC <= -10 && ev.totalFlightMin >= 3) {
    const chillDrop = round1(clamp(((-ev.exitTempC) * ev.totalFlightMin) / 480, 0.2, 2.2));
    med.coreTempC = round1(Math.max(32.5, med.coreTempC - chillDrop));
    notes.push(`Altitude Chill → ${med.coreTempC.toFixed(1)}°C`);
  }
  if (ev.hypoxicExit) {
    med.concussionLoad = clamp((med.concussionLoad || 0) + 18, 0, 100);
    notes.push('High-Altitude Hypoxia (+18 Concussion/Daze)');
  }

  if (res?.impactRes?.woundSpec && (res.tier === 'hard_landing' || res.tier === 'reserve_save' || res.tier === 'catastrophic')) {
    const wSpec = Object.assign({}, res.impactRes.woundSpec, {
      label: `Airborne Touchdown (${res.tier === 'catastrophic' ? 'Malfunction' : 'Hard PLF'} — ${res.fallDropM} m eq.)`
    });
    applyWoundSpecToCombatant(combatant, wSpec, null);
    notes.push(wSpec.summary);
  } else if (notes.length === 0) {
    notes.push('Clean touchdown — zero injury');
  }

  recomputeVitalsSnapshot(med);
  return {
    applied: true,
    note: `${combatant.name}: ${notes.join(' • ')}`
  };
}
