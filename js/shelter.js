/**
 * Standalone Shelter Construction, Ground Conduction R-Value, Windchill &
 * Overnight Thermoregulation Solver (zero DOM, integrates with single-source `js/medical.js`).
 */

import {
  normalizeMedicalState,
  recomputeVitalsSnapshot,
  stepThermalBalanceSec
} from './medical.js';

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

export const SHELTER_TYPES = {
  open_bivy: {
    key: 'open_bivy',
    label: 'Open Bivouac / Sky-Exposed Ground Sheet',
    rWall: 0.0,
    windShield: 0.05,
    rainBlock: 0.0,
    sunShield: 0.0,
    radShield: 0.0,
    buildHours: 0.2,
    effortKcalHr: 120,
    needsTarp: false,
    coRiskScore: 0,
    interiorHeatBoostC: 0
  },
  tarp_leanto: {
    key: 'tarp_leanto',
    label: 'Tarp / Poncho Lean-To + Reflector Backwall',
    rWall: 0.35,
    windShield: 0.72,
    rainBlock: 0.92,
    sunShield: 0.94,
    radShield: 0.72,
    buildHours: 0.6,
    effortKcalHr: 210,
    needsTarp: true,
    coRiskScore: 1,
    interiorHeatBoostC: 2.5
  },
  debris_hut: {
    key: 'debris_hut',
    label: 'Stuffed Conifer Bough / Leaf Debris Hut (High R)',
    rWall: 3.10,
    windShield: 0.95,
    rainBlock: 0.94,
    sunShield: 0.98,
    radShield: 0.96,
    buildHours: 2.2,
    effortKcalHr: 380,
    needsTarp: false,
    coRiskScore: 3,
    interiorHeatBoostC: 11.0
  },
  brush_wickiup: {
    key: 'brush_wickiup',
    label: 'Woven Brush Wickiup / Pole A-Frame',
    rWall: 0.85,
    windShield: 0.65,
    rainBlock: 0.56,
    sunShield: 0.88,
    radShield: 0.78,
    buildHours: 1.6,
    effortKcalHr: 320,
    needsTarp: false,
    coRiskScore: 2,
    interiorHeatBoostC: 4.5
  },
  snow_cave: {
    key: 'snow_cave',
    label: 'Snow Cave / Quinzhee Dome (Thermal Snow Vault)',
    rWall: 2.85,
    windShield: 0.98,
    rainBlock: 0.98,
    sunShield: 1.0,
    radShield: 0.98,
    buildHours: 2.8,
    effortKcalHr: 460,
    needsTarp: false,
    isSnowVault: true,
    coRiskScore: 9,
    interiorHeatBoostC: 18.0
  },
  alpine_tent: {
    key: 'alpine_tent',
    label: 'Alpine Expedition Tent / Vehicle Cab',
    rWall: 1.05,
    windShield: 0.94,
    rainBlock: 0.99,
    sunShield: 0.95,
    radShield: 0.88,
    buildHours: 0.25,
    effortKcalHr: 155,
    needsTarp: false,
    isEnclosedTent: true,
    coRiskScore: 7,
    interiorHeatBoostC: 5.5
  }
};

export const GROUND_INSULATION_PRESETS = {
  bare_earth: {
    key: 'bare_earth',
    label: 'Bare Soil / Wet Mud / Packed Snow (R 0.25 — High Drain!)',
    rGround: 0.25,
    condWattsBase: 165
  },
  bough_mattress: {
    key: 'bough_mattress',
    label: '15 cm Spruce Boughs / Dry Leaf Mattress (R 2.4)',
    rGround: 2.4,
    condWattsBase: 28
  },
  foam_pad: {
    key: 'foam_pad',
    label: 'Closed-Cell EVA Foam Sleeping Pad (R 3.5)',
    rGround: 3.5,
    condWattsBase: 16
  },
  insulated_air: {
    key: 'insulated_air',
    label: 'Insulated Air Pad / Cot + Underquilt (R 4.8)',
    rGround: 4.8,
    condWattsBase: 9
  }
};

export const SHELTER_CLOTHING_PRESETS = {
  light_base: { key: 'light_base', label: 'Light Shirt / Desert Shorts (0.45 clo)', clo: 0.45, vaporPerm: 0.95 },
  combat_bdu: { key: 'combat_bdu', label: 'Combat BDU / Field Jacket (0.90 clo)', clo: 0.90, vaporPerm: 0.78 },
  winter_bivy: { key: 'winter_bivy', label: 'Winter Parka + Wool / Sleeping Bag (2.20 clo)', clo: 2.20, vaporPerm: 0.54 },
  arctic_bag: { key: 'arctic_bag', label: 'Arctic Down Expedition System (3.40 clo)', clo: 3.40, vaporPerm: 0.40 }
};

export const SHELTER_SCENARIO_PRESETS = {
  arctic_snow_cave: {
    key: 'arctic_snow_cave',
    label: 'Arctic Gale Quinzhee Snow Cave (-22 °C, 14 m/s Wind)',
    sceneName: 'Timberline Quinzhee Snow Dome',
    notes: 'Snow dome cuts 14 m/s gale to zero and stabilizes air around -1 °C; keep ceiling vent clear!',
    shelterType: 'snow_cave',
    groundIns: 'bough_mattress',
    clothing: 'winter_bivy',
    airTempC: -22,
    humidityPct: 55,
    windSpeedMs: 14.0,
    rainMmHr: 0,
    clearNightSky: true,
    hasTarpKit: false,
    hasCuttingTool: true,
    fireWarmed: false,
    ventHoleOpen: true,
    initialCoreTempC: 36.2,
    initialWetnessPct: 18,
    applyHours: 2.0
  },
  autumn_debris_hut: {
    key: 'autumn_debris_hut',
    label: 'Rainy Forest Bough Debris Hut (3 °C, Pouring Rain)',
    sceneName: 'Stuffed Conifer Leaf Debris Hut',
    notes: 'High-R leaf dead-air cocoon keeps body warmth trapped cleanly without needing firewood.',
    shelterType: 'debris_hut',
    groundIns: 'bough_mattress',
    clothing: 'combat_bdu',
    airTempC: 3,
    humidityPct: 92,
    windSpeedMs: 5.5,
    rainMmHr: 6.0,
    clearNightSky: false,
    hasTarpKit: false,
    hasCuttingTool: true,
    fireWarmed: false,
    ventHoleOpen: true,
    initialCoreTempC: 35.6,
    initialWetnessPct: 65,
    applyHours: 2.0
  },
  tarp_reflector_camp: {
    key: 'tarp_reflector_camp',
    label: 'Tarp Lean-To + Reflector Fire (-2 °C, Drying Wet Gear)',
    sceneName: 'Ridgeline Lean-To & Fire Wall',
    notes: 'Open face traps radiant hearth warmth against log backwall and dries soaked BDUs rapidly.',
    shelterType: 'tarp_leanto',
    groundIns: 'foam_pad',
    clothing: 'combat_bdu',
    airTempC: -2,
    humidityPct: 72,
    windSpeedMs: 4.0,
    rainMmHr: 1.5,
    clearNightSky: false,
    hasTarpKit: true,
    hasCuttingTool: true,
    fireWarmed: true,
    ventHoleOpen: true,
    initialCoreTempC: 35.0,
    initialWetnessPct: 75,
    applyHours: 1.5
  },
  desert_sun_shade: {
    key: 'desert_sun_shade',
    label: 'Desert Noon Elevated Shade Tarp (43 °C Cooling Canopy)',
    sceneName: 'Arroyo Sun-Block Cooling Canopy',
    notes: 'Cuts fierce solar radiant load by ~94% while letting breezy convection cool hyperthermic personnel.',
    shelterType: 'tarp_leanto',
    groundIns: 'insulated_air',
    clothing: 'light_base',
    airTempC: 43,
    humidityPct: 16,
    windSpeedMs: 4.5,
    rainMmHr: 0,
    clearNightSky: false,
    hasTarpKit: true,
    hasCuttingTool: false,
    fireWarmed: false,
    ventHoleOpen: true,
    initialCoreTempC: 39.1,
    initialWetnessPct: 35,
    applyHours: 1.0
  },
  bare_frozen_trap: {
    key: 'bare_frozen_trap',
    label: 'Exposed Bivouac on Frozen Soil (-6 °C Conduction Trap)',
    sceneName: 'Unsheltered Gravel Bar Night',
    notes: 'Sleeping directly on cold earth drains ~165+ W downward; clear night sky accelerates hypothermia.',
    shelterType: 'open_bivy',
    groundIns: 'bare_earth',
    clothing: 'combat_bdu',
    airTempC: -6,
    humidityPct: 60,
    windSpeedMs: 6.5,
    rainMmHr: 0,
    clearNightSky: true,
    hasTarpKit: false,
    hasCuttingTool: false,
    fireWarmed: false,
    ventHoleOpen: true,
    initialCoreTempC: 36.6,
    initialWetnessPct: 40,
    applyHours: 2.0
  }
};

export function createDefaultShelterState() {
  const p = SHELTER_SCENARIO_PRESETS.tarp_reflector_camp;
  return {
    preset: p.key,
    sceneName: p.sceneName,
    notes: p.notes,
    shelterType: p.shelterType,
    groundIns: p.groundIns,
    clothing: p.clothing,
    airTempC: p.airTempC,
    humidityPct: p.humidityPct,
    windSpeedMs: p.windSpeedMs,
    rainMmHr: p.rainMmHr,
    clearNightSky: p.clearNightSky,
    hasTarpKit: p.hasTarpKit,
    hasCuttingTool: p.hasCuttingTool,
    fireWarmed: p.fireWarmed,
    ventHoleOpen: p.ventHoleOpen,
    initialCoreTempC: p.initialCoreTempC,
    initialWetnessPct: p.initialWetnessPct,
    applyHours: p.applyHours,
    builderSkill: 6,
    coldHandsImpaired: false,
    builtQualityMult: 1.0,
    built: false,
    lastRollOutcome: null
  };
}

export function normalizeShelterState(raw) {
  const def = createDefaultShelterState();
  if (!raw || typeof raw !== 'object') return def;
  const num = (v, fb, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  return {
    preset: (raw.preset === 'custom' || SHELTER_SCENARIO_PRESETS[raw.preset]) ? raw.preset : def.preset,
    sceneName: String(raw.sceneName || def.sceneName).slice(0, 120),
    notes: String(raw.notes || ''),
    shelterType: SHELTER_TYPES[raw.shelterType] ? raw.shelterType : def.shelterType,
    groundIns: GROUND_INSULATION_PRESETS[raw.groundIns] ? raw.groundIns : def.groundIns,
    clothing: SHELTER_CLOTHING_PRESETS[raw.clothing] ? raw.clothing : def.clothing,
    airTempC: num(raw.airTempC, def.airTempC, -55, 55),
    humidityPct: num(raw.humidityPct, def.humidityPct, 5, 100),
    windSpeedMs: num(raw.windSpeedMs, def.windSpeedMs, 0, 45),
    rainMmHr: num(raw.rainMmHr, def.rainMmHr, 0, 80),
    clearNightSky: Boolean(raw.clearNightSky),
    hasTarpKit: Boolean(raw.hasTarpKit),
    hasCuttingTool: Boolean(raw.hasCuttingTool),
    fireWarmed: Boolean(raw.fireWarmed),
    ventHoleOpen: raw.ventHoleOpen !== false,
    initialCoreTempC: num(raw.initialCoreTempC, def.initialCoreTempC, 25, 42),
    initialWetnessPct: num(raw.initialWetnessPct, def.initialWetnessPct, 0, 100),
    applyHours: num(raw.applyHours, def.applyHours, 0.5, 12),
    builderSkill: num(raw.builderSkill, def.builderSkill, 1, 10),
    coldHandsImpaired: Boolean(raw.coldHandsImpaired),
    builtQualityMult: num(raw.builtQualityMult, 1.0, 0.55, 1.15),
    built: Boolean(raw.built),
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

/** NOAA/Environment Canada windchill formula valid <= 10 C and wind >= 1.3 m/s. */
function computeWindchillC(tempC, windMs) {
  const vKmh = windMs * 3.6;
  if (tempC > 10 || vKmh < 4.8) return round1(tempC);
  const vPow = Math.pow(vKmh, 0.16);
  return round1(13.12 + 0.6215 * tempC - 11.37 * vPow + 0.3965 * tempC * vPow);
}

export function evaluateShelterScenario(rawState) {
  const st = normalizeShelterState(rawState);
  const sh = SHELTER_TYPES[st.shelterType];
  const gr = GROUND_INSULATION_PRESETS[st.groundIns];
  const cl = SHELTER_CLOTHING_PRESETS[st.clothing];

  // 1. Structural Prereqs, Snow Melt Collapse & Fire CO Risk
  let blockedReason = '';
  if (sh.needsTarp && !st.hasTarpKit) {
    blockedReason = `${sh.label} requires a waterproof tarp, poncho, or vehicle cover.`;
  } else if (sh.isSnowVault && st.airTempC > 2.5) {
    blockedReason = `Warm ambient (${st.airTempC} °C > 2.5 °C): Snow Cave/Quinzhee too slushy — HIGH ROOF COLLAPSE HAZARD!`;
  }

  const coHazard = Boolean(st.fireWarmed && sh.coRiskScore >= 6 && (!st.ventHoleOpen || sh.isSnowVault));
  const sweatWarning = (sh.effortKcalHr >= 360 && cl.clo >= 1.8 && st.airTempC <= 5)
    ? `SWEAT HAZARD: Heavy ${sh.buildHours}h construction in ${cl.clo} clo winter layers soaks inner gear before nightfall!`
    : '';

  // 2. Build Success Odds (d100)
  const toolBonus = (st.shelterType === 'debris_hut' || st.shelterType === 'brush_wickiup' || st.shelterType === 'snow_cave')
    ? (st.hasCuttingTool ? 12 : -18)
    : 0;
  const stormPen = st.windSpeedMs > 12 ? Math.round((st.windSpeedMs - 12) * 1.6) : 0;
  const coldHandsPen = st.coldHandsImpaired ? 12 : 0;
  const buildPct = blockedReason ? 0 : Math.round(clamp(46 + st.builderSkill * 5.2 + toolBonus - stormPen - coldHandsPen, 10, 97));
  const buildKcalBurned = Math.round(sh.buildHours * sh.effortKcalHr);

  // 3. Exterior vs Interior Microclimate & Effective R-Value
  const qScale = st.built ? st.builtQualityMult : 1.0;
  const effWindShield = clamp(sh.windShield * qScale, 0, 0.99);
  const effRainBlock = clamp(sh.rainBlock * qScale, 0, 0.99);
  const effWindInMs = round1(st.windSpeedMs * (1 - effWindShield));
  const radDropC = st.clearNightSky ? 3.5 * (1 - sh.radShield) : 0;

  let interiorTempC = st.airTempC + sh.interiorHeatBoostC * qScale - radDropC;
  if (sh.isSnowVault) {
    // Snow wall buffers extreme arctic cold toward ~ -2 C..+1 C thermal cave ceiling
    interiorTempC = st.airTempC < 0 ? clamp(Math.max(st.airTempC + 18 * qScale, -4.5), -18, 1.5) : 1.5;
  } else if (st.airTempC >= 28) {
    // Shade canopy stops +6.5 C solar heat gain rather than trapping heat unless unvented tent!
    interiorTempC = sh.isEnclosedTent ? st.airTempC + 4.5 : st.airTempC - (sh.sunShield * 3.2);
  }
  if (st.fireWarmed && !sh.isSnowVault) {
    interiorTempC += (sh.key === 'tarp_leanto' ? 9.5 : 7.0);
  }
  interiorTempC = round1(interiorTempC);

  const exteriorWindchillC = computeWindchillC(st.airTempC - radDropC, st.windSpeedMs);
  const interiorWindchillC = computeWindchillC(interiorTempC, effWindInMs);

  // Ground Conduction Heat Sink (W) & Total R-Value
  const tempDiffGround = Math.max(0, 35.0 - Math.min(20, st.airTempC));
  const groundLossW = Math.round((gr.condWattsBase * (tempDiffGround / 35)) * (st.initialWetnessPct > 50 ? 1.25 : 1.0));
  const totalRValue = round1(gr.rGround * 0.55 + sh.rWall * qScale + cl.clo * 0.45);

  // 4. Simulate 8-Hour Overnight Projection using single-source `stepThermalBalanceSec()`
  const simMed = normalizeMedicalState({
    coreTempC: st.initialCoreTempC,
    wetnessPct: st.initialWetnessPct
  });
  const shelterHeatW = st.fireWarmed ? 280 : (sh.key === 'debris_hut' ? 55 : 0);
  const sunLoadSim = st.airTempC >= 28 ? (1 - sh.sunShield) * 1.0 : 0.0;
  const rainRateInPctHr = (st.rainMmHr > 0.1 && effRainBlock < 0.88) ? st.rainMmHr * (1 - effRainBlock) * 11 : 0;

  for (let h = 0; h < 8; h++) {
    // Simulate 1-hour slices (12x300s) + net ground sink adjustment / rain soak
    for (let s = 0; s < 12; s++) {
      stepThermalBalanceSec({
        med: simMed,
        dtSec: 300,
        bodyMassKg: 78,
        envTempC: interiorTempC,
        envHumidityPct: st.humidityPct,
        envWindMs: effWindInMs,
        clothingClo: cl.clo,
        vaporPerm: cl.vaporPerm,
        windShield: 1.0, // already attenuated in effWindInMs
        sunLoad: sunLoadSim,
        shelterHeatW: Math.max(0, shelterHeatW - Math.max(0, groundLossW - 35) * 0.55),
        activityWatts: 12,
        isCombatTick: false
      });
    }
    if (rainRateInPctHr > 0) {
      simMed.wetnessPct = clamp((simMed.wetnessPct || 0) + rainRateInPctHr, 0, 100);
    }
  }

  const projected8hCoreC = round1(simMed.coreTempC);
  const projected8hWetPct = Math.round(simMed.wetnessPct || 0);

  let frostbiteRisk = 'None';
  if (interiorWindchillC <= -28) frostbiteRisk = 'Severe (< 15 min Exposed Flesh)';
  else if (interiorWindchillC <= -15) frostbiteRisk = 'Moderate (~30 min Exposed Risk)';
  else if (interiorWindchillC <= -3) frostbiteRisk = 'Mild (Chill / Extremity Numbness)';

  let thermalAlert = 'Thermal equilibrium safe inside shelter envelope.';
  if (blockedReason) thermalAlert = blockedReason;
  else if (coHazard) thermalAlert = 'CARBON MONOXIDE HAZARD: Enclosed snow dome or sealed tent with active fire & insufficient vent!';
  else if (rainRateInPctHr >= 8) thermalAlert = `LEAKY ROOF SOAK: Heavy rain wetting occupant (+${Math.round(rainRateInPctHr)}%/hr) — hypothermia peril!`;
  else if (groundLossW >= 120) thermalAlert = `GROUND HEAT SINK (-${groundLossW} W): Uninsulated cold earth/snow saps heat rapidly — add boughs or pad!`;
  else if (sweatWarning) thermalAlert = sweatWarning;
  else if (projected8hCoreC >= 38.5) thermalAlert = `HEAT STRESS (${projected8hCoreC} °C @ 8h): Shade air still excessive — increase breeze/hydration!`;
  else if (projected8hCoreC < 35.0) thermalAlert = `OVERNIGHT HYPOTHERMIA RISK: Core drops to ${projected8hCoreC} °C in 8h — needs fire or heavier pad/clo.`;

  let verdictLabel = 'Stable Shelter';
  if (blockedReason) verdictLabel = 'Shelter Blocked';
  else if (coHazard) verdictLabel = 'Lethal CO Risk';
  else if (projected8hCoreC < 34.5 || rainRateInPctHr >= 12) verdictLabel = 'Hypothermia Peril';
  else if (projected8hCoreC >= 38.8) verdictLabel = 'Heat Stroke Risk';
  else if (projected8hCoreC >= 36.2 && projected8hCoreC <= 37.6) verdictLabel = 'Thermally Protected';

  return {
    state: st,
    blockedReason,
    coHazard,
    sweatWarning,
    buildPct,
    buildKcalBurned,
    effWindInMs,
    effRainBlock: Math.round(effRainBlock * 100),
    interiorTempC,
    exteriorWindchillC,
    interiorWindchillC,
    groundLossW,
    totalRValue,
    projected8hCoreC,
    projected8hWetPct,
    frostbiteRisk,
    thermalAlert,
    verdictLabel
  };
}

export function applyShelterBuildRoll(prevState, rollInput = null) {
  const st = normalizeShelterState(prevState);
  const ev = evaluateShelterScenario(st);
  if (ev.blockedReason) {
    const next = Object.assign({}, st, {
      built: false,
      lastRollOutcome: { roll: 0, success: false, summary: ev.blockedReason }
    });
    return { state: normalizeShelterState(next), evalRes: ev };
  }

  const roll = Number.isFinite(Number(rollInput)) && Number(rollInput) >= 1 && Number(rollInput) <= 100
    ? Math.round(Number(rollInput))
    : Math.floor(Math.random() * 100) + 1;

  let next = Object.assign({}, st);
  let summary = '';
  let success = false;
  if (roll <= ev.buildPct) {
    success = true;
    const isCrit = roll <= Math.max(8, Math.round(ev.buildPct * 0.2));
    next.built = true;
    next.builtQualityMult = isCrit ? 1.12 : 1.0;
    summary = `Rolled ${roll} <= ${ev.buildPct}%: SHELTER BUILT${isCrit ? ' (EXPERT INSULATION!)' : ''} — Interior ~${evaluateShelterScenario(next).interiorTempC} °C, 8h Rest Core ~${evaluateShelterScenario(next).projected8hCoreC} °C.`;
  } else {
    next.built = true;
    next.builtQualityMult = 0.72;
    summary = `Rolled ${roll} > ${ev.buildPct}%: Drafty / Sloppy Pitch (72% barrier efficiency — drafts & leaks degrade warmth/rain shield).`;
  }

  next.lastRollOutcome = { roll, success, summary };
  const norm = normalizeShelterState(next);
  return { state: norm, evalRes: evaluateShelterScenario(norm) };
}

/**
 * Apply configured Shelter microclimate over `hours` onto single or party combatants:
 * Warms/dries cold combatants near reflector fires/bough huts, cools hyperthermic heat-stroke combatants under sun-block shade,
 * or soaks combatants exposed under leaky open-sky rain, updating single-source `coreTempC`, `wetnessPct`, and `frostbitePct`.
 */
export function applyShelterToCombatants({ combatants = [], evalRes = null, hours = 1.0 }) {
  const hrs = clamp(Number(hours) || 1.0, 0.25, 12);
  const ev = evalRes || evaluateShelterScenario(createDefaultShelterState());
  const st = ev.state;
  const sh = SHELTER_TYPES[st.shelterType];
  const cl = SHELTER_CLOTHING_PRESETS[st.clothing];
  const shelterHeatW = st.fireWarmed ? 280 : (sh.key === 'debris_hut' ? 55 : 0);
  const sunLoadSim = st.airTempC >= 28 ? (1 - sh.sunShield) * 1.0 : 0.0;
  const effRainFrac = clamp(sh.rainBlock * (st.built ? st.builtQualityMult : 1.0), 0, 0.99);
  const rainRatePctHr = (st.rainMmHr > 0.1 && effRainFrac < 0.88) ? st.rainMmHr * (1 - effRainFrac) * 11 : 0;

  let updated = 0;
  const steps = Math.max(1, Math.round(hrs * 12)); // 300s steps
  combatants.forEach((c) => {
    if (!c || c.medical?.consciousness === 'dead') return;
    c.medical = normalizeMedicalState(c.medical, c);
    const med = c.medical;

    for (let i = 0; i < steps; i++) {
      stepThermalBalanceSec({
        med,
        dtSec: 300,
        bodyMassKg: Math.max(12, Number(c.massKg) || 78),
        envTempC: ev.interiorTempC,
        envHumidityPct: st.humidityPct,
        envWindMs: ev.effWindInMs,
        clothingClo: cl.clo,
        vaporPerm: cl.vaporPerm,
        windShield: 1.0,
        sunLoad: sunLoadSim,
        shelterHeatW: Math.max(0, shelterHeatW - Math.max(0, ev.groundLossW - 35) * 0.55),
        activityWatts: 14,
        isCombatTick: false
      });
      if (rainRatePctHr > 0) {
        med.wetnessPct = clamp((med.wetnessPct || 0) + rainRatePctHr / 12, 0, 100);
      }
    }

    if (med.survival && (med.survival.frostbitePct || 0) > 0 && ev.interiorTempC >= 4) {
      med.survival.frostbitePct = Math.max(0, round1(med.survival.frostbitePct - hrs * 14));
    } else if (med.survival && ev.interiorWindchillC <= -18) {
      med.survival.frostbitePct = Math.min(100, round1((med.survival.frostbitePct || 0) + hrs * 12));
    }

    if (med.consciousness === 'unconscious' && med.coreTempC >= 32.5 && med.coreTempC <= 40.0 && (med.bloodLossMl || 0) < 500 && (med.concussionLoad || 0) < 40) {
      med.consciousness = 'conscious';
    }
    recomputeVitalsSnapshot(med);
    updated += 1;
  });
  return updated;
}
