/**
 * Standalone Fire-Starting, Ember Combustion & Smoke Signaling Solver (zero DOM).
 * Shares thermal warming/drying physics cleanly with `js/medical.js` (`stepThermalBalanceSec`).
 */

import { stepThermalBalanceSec, normalizeMedicalState, recomputeVitalsSnapshot } from './medical.js';

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

export const FIRE_ACTIVITY_MODES = {
  build_warmth: { key: 'build_warmth', label: 'Start Warmth & Boil Fire', mod: 0 },
  stealth_heat: { key: 'stealth_heat', label: 'Stealth Concealed Camp Fire', mod: -0.4 },
  smoke_signal: { key: 'smoke_signal', label: 'Signal Fire (Max Smoke / Plume)', mod: 0.2 },
  sustain_dry: { key: 'sustain_dry', label: 'Dry Wet Fuel & Re-Ignite Coals', mod: 0.3 }
};

export const FIRE_IGNITION_METHODS = {
  torch_lighter: {
    key: 'torch_lighter',
    label: 'Windproof Torch / Storm Matches (Fast)',
    sparkTempC: 1100,
    windRes: 0.85,
    baseCatchPct: 32,
    attemptMin: 1.0,
    exertionCost: 0.05,
    needsSun: false,
    wetFailPen: 4
  },
  ferro_rod: {
    key: 'ferro_rod',
    label: 'Ferrocerium Rod + Striker (3000 °C Sparks)',
    sparkTempC: 3000,
    windRes: 0.55,
    baseCatchPct: 22,
    attemptMin: 3.0,
    exertionCost: 0.15,
    needsSun: false,
    wetFailPen: 10
  },
  flint_steel: {
    key: 'flint_steel',
    label: 'Traditional Flint, Steel & Charcloth',
    sparkTempC: 850,
    windRes: 0.40,
    baseCatchPct: 12,
    attemptMin: 6.0,
    exertionCost: 0.22,
    needsSun: false,
    wetFailPen: 18
  },
  solar_lens: {
    key: 'solar_lens',
    label: 'Magnifying Lens / Solar Focus (Daylight Only)',
    sparkTempC: 700,
    windRes: 0.45,
    baseCatchPct: 18,
    attemptMin: 8.0,
    exertionCost: 0.05,
    needsSun: true,
    wetFailPen: 14
  },
  bow_drill: {
    key: 'bow_drill',
    label: 'Bow Drill Friction Set (Wooden Spindle)',
    sparkTempC: 420,
    windRes: 0.42,
    baseCatchPct: 6,
    attemptMin: 14.0,
    exertionCost: 0.85,
    needsSun: false,
    wetFailPen: 28
  },
  hand_drill: {
    key: 'hand_drill',
    label: 'Hand Drill Primitive Friction (Exhausting)',
    sparkTempC: 380,
    windRes: 0.36,
    baseCatchPct: -6,
    attemptMin: 18.0,
    exertionCost: 1.25,
    needsSun: false,
    wetFailPen: 34
  }
};

export const FIRE_STRUCTURE_MODES = {
  dakota_hole: {
    key: 'dakota_hole',
    label: 'Dakota Fire Hole (Subsurface Draft / Stealth)',
    windExposureMult: 0.24,
    draftStokeBonus: 1.22,
    heatOutputMult: 1.18,
    fuelBurnEfficiency: 1.25,
    lightLeakMult: 0.14,
    irMaskMult: 0.28,
    smokeVisMult: 0.38
  },
  standard_tepee: {
    key: 'standard_tepee',
    label: 'Standard Campfire / Tepee-Star Hearth',
    windExposureMult: 1.0,
    draftStokeBonus: 1.0,
    heatOutputMult: 1.0,
    fuelBurnEfficiency: 1.0,
    lightLeakMult: 1.0,
    irMaskMult: 1.0,
    smokeVisMult: 1.0
  },
  log_cabin_platform: {
    key: 'log_cabin_platform',
    label: 'Elevated Snow/Bog Log Platform Hearth',
    windExposureMult: 1.12,
    draftStokeBonus: 1.05,
    heatOutputMult: 1.06,
    fuelBurnEfficiency: 0.92,
    lightLeakMult: 1.18,
    irMaskMult: 1.12,
    smokeVisMult: 1.08
  },
  signal_pyre: {
    key: 'signal_pyre',
    label: 'Elevated Green-Bough / Tire Signal Fire',
    windExposureMult: 1.15,
    draftStokeBonus: 0.92,
    heatOutputMult: 0.88,
    fuelBurnEfficiency: 0.72,
    lightLeakMult: 1.55,
    irMaskMult: 1.45,
    smokeVisMult: 3.10
  }
};

export const FIRE_FUEL_PRESETS = {
  dry_pine_deadwood: { key: 'dry_pine_deadwood', label: 'Dry Pine Needles, Bark & Seasoned Deadwood', moisturePct: 10, energyDensityKw: 9.5, burnHours: 3.2, smokeYield: 0.8 },
  hardwood_oak: { key: 'hardwood_oak', label: 'Split Seasoned Hardwood (Oak / Beech / Ash)', moisturePct: 14, energyDensityKw: 12.2, burnHours: 4.8, smokeYield: 0.55 },
  damp_forest: { key: 'damp_forest', label: 'Damp Morning Forest Litter & Downed Branches', moisturePct: 28, energyDensityKw: 8.2, burnHours: 2.8, smokeYield: 1.25 },
  soaked_woodland: { key: 'soaked_woodland', label: 'Rain-Soaked Woodland Timber (Needs Split)', moisturePct: 48, energyDensityKw: 6.4, burnHours: 2.2, smokeYield: 1.65 },
  sparse_desert: { key: 'sparse_desert', label: 'Dry Scrub, Driftwood & Sagebrush (Fast Burn)', moisturePct: 8, energyDensityKw: 7.4, burnHours: 1.1, smokeYield: 0.65 },
  green_signal_boughs: { key: 'green_signal_boughs', label: 'Green Conifer Boughs, Damp Moss & Leaves', moisturePct: 44, energyDensityKw: 5.8, burnHours: 1.9, smokeYield: 2.85 },
  rubber_oil_signal: { key: 'rubber_oil_signal', label: 'Oil-Soaked Rags & Scrap Rubber (Black Signal)', moisturePct: 12, energyDensityKw: 14.0, burnHours: 1.5, smokeYield: 3.60 }
};

export const FIRE_ACCELERANT_PRESETS = {
  none: { key: 'none', label: 'None (Natural Dry Tinder Only)', catchModPct: 0, moistureBypassFrac: 0, smokeBurst: 0 },
  dry_tinder_pouch: { key: 'dry_tinder_pouch', label: 'Pocket Dry Charcloth / Cedar Bark Pouch', catchModPct: 14, moistureBypassFrac: 0.35, smokeBurst: 0 },
  petroleum_cotton: { key: 'petroleum_cotton', label: 'Vaseline Cotton / Esbit Hexamine Tablet', catchModPct: 28, moistureBypassFrac: 0.62, smokeBurst: 0.05 },
  liquid_fuel: { key: 'liquid_fuel', label: 'Gasoline / Kerosene / Birch Tar Splash', catchModPct: 38, moistureBypassFrac: 0.80, smokeBurst: 0.45 }
};

export const FIRE_WINDBREAK_PRESETS = {
  exposed: { key: 'exposed', label: 'Exposed Ground (Full Wind)', windMult: 1.0 },
  natural_lee: { key: 'natural_lee', label: 'Natural Boulder / Log / Bank Shield', windMult: 0.46 },
  built_wall: { key: 'built_wall', label: 'Stacked Stone Reflector & Trench Wall', windMult: 0.22 }
};

export const FIRE_CANOPY_PRESETS = {
  open_sky: { key: 'open_sky', label: 'Open Tundra / Meadow / Ridge (Zero Cover)', irAtten: 1.0, smokeAtten: 1.0 },
  sparse_woods: { key: 'sparse_woods', label: 'Sparse Pine / Open Woodland', irAtten: 0.72, smokeAtten: 0.78 },
  dense_canopy: { key: 'dense_canopy', label: 'Dense Multi-Tier Forest Canopy (Diffuses Smoke)', irAtten: 0.28, smokeAtten: 0.42 }
};

export const FIRE_SCENARIO_PRESETS = {
  pine_camp: {
    key: 'pine_camp',
    label: 'Temperate Pine Campfire (Ferro Rod, Light Breeze)',
    sceneName: 'Pine Ridge Campfire',
    notes: 'Resinous bark and dry deadwood catch reliably with a ferro rod inside a stone lee.',
    mode: 'build_warmth',
    method: 'ferro_rod',
    structure: 'standard_tepee',
    fuelPreset: 'dry_pine_deadwood',
    fuelMoisturePct: 10,
    accelerant: 'dry_tinder_pouch',
    windbreak: 'natural_lee',
    canopy: 'sparse_woods',
    splitHeartwood: false,
    airTempC: 11,
    humidityPct: 58,
    windSpeedMs: 3.2,
    pressureHpa: 990,
    visibilityM: 6000,
    ambientLight: 'twilight'
  },
  rain_storm_survival: {
    key: 'rain_storm_survival',
    label: 'Rain-Soaked Woodland Hypothermia Emergency',
    sceneName: 'Soaked Ridge Shelter Fire',
    notes: 'Heavy rain wets outer bark; splitting heartwood down to dry inner shavings + hexamine tab is vital.',
    mode: 'sustain_dry',
    method: 'torch_lighter',
    structure: 'log_cabin_platform',
    fuelPreset: 'soaked_woodland',
    fuelMoisturePct: 48,
    accelerant: 'petroleum_cotton',
    windbreak: 'built_wall',
    canopy: 'dense_canopy',
    splitHeartwood: true,
    airTempC: 4,
    humidityPct: 92,
    windSpeedMs: 7.5,
    pressureHpa: 985,
    visibilityM: 1200,
    ambientLight: 'twilight'
  },
  dakota_recon: {
    key: 'dakota_recon',
    label: 'Stealth Dakota Fire Hole Behind Enemy Lines',
    sceneName: 'Concealed Dakota Pit',
    notes: 'Subsurface air tunnel burns dry split hardwood cleanly with near-zero flame light and muted IR.',
    mode: 'stealth_heat',
    method: 'ferro_rod',
    structure: 'dakota_hole',
    fuelPreset: 'hardwood_oak',
    fuelMoisturePct: 14,
    accelerant: 'dry_tinder_pouch',
    windbreak: 'built_wall',
    canopy: 'dense_canopy',
    splitHeartwood: true,
    airTempC: 2,
    humidityPct: 62,
    windSpeedMs: 4.5,
    pressureHpa: 1012,
    visibilityM: 4000,
    ambientLight: 'starlight'
  },
  rescue_signal: {
    key: 'rescue_signal',
    label: 'High-Contrast Rescue Smoke Column (Green Boughs)',
    sceneName: 'Hilltop Rescue Signal Pyre',
    notes: 'Smothered conifer boughs produce thick pale smoke visible kilometers away in calm air.',
    mode: 'smoke_signal',
    method: 'torch_lighter',
    structure: 'signal_pyre',
    fuelPreset: 'green_signal_boughs',
    fuelMoisturePct: 42,
    accelerant: 'liquid_fuel',
    windbreak: 'natural_lee',
    canopy: 'open_sky',
    splitHeartwood: false,
    airTempC: 15,
    humidityPct: 50,
    windSpeedMs: 2.2,
    pressureHpa: 940,
    visibilityM: 9000,
    ambientLight: 'daylight'
  },
  primitive_friction: {
    key: 'primitive_friction',
    label: 'Emergency Bow-Drill Friction Fire (Zero Gear)',
    sceneName: 'Primitive Bow-Drill Hearth',
    notes: 'Requires high skill, calm dry tinder, and physical stamina to coax a smoldering ember into flame.',
    mode: 'build_warmth',
    method: 'bow_drill',
    structure: 'standard_tepee',
    fuelPreset: 'dry_pine_deadwood',
    fuelMoisturePct: 11,
    accelerant: 'none',
    windbreak: 'built_wall',
    canopy: 'sparse_woods',
    splitHeartwood: false,
    airTempC: 16,
    humidityPct: 42,
    windSpeedMs: 1.5,
    pressureHpa: 1013,
    visibilityM: 7000,
    ambientLight: 'daylight'
  }
};

export function createDefaultFirestartingState() {
  const p = FIRE_SCENARIO_PRESETS.pine_camp;
  return {
    preset: p.key,
    sceneName: p.sceneName,
    notes: p.notes,
    mode: p.mode,
    method: p.method,
    structure: p.structure,
    fuelPreset: p.fuelPreset,
    fuelMoisturePct: p.fuelMoisturePct,
    accelerant: p.accelerant,
    windbreak: p.windbreak,
    canopy: p.canopy,
    splitHeartwood: p.splitHeartwood,
    airTempC: p.airTempC,
    humidityPct: p.humidityPct,
    windSpeedMs: p.windSpeedMs,
    pressureHpa: p.pressureHpa,
    visibilityM: p.visibilityM,
    ambientLight: p.ambientLight,
    builderSkill: 6,
    builderEndurance: 6,
    coldHandsImpaired: false,
    attemptsMade: 0,
    elapsedMin: 0,
    emberProgressPct: 0,
    lit: false,
    lastRollOutcome: null
  };
}

export function normalizeFirestartingState(raw) {
  const def = createDefaultFirestartingState();
  if (!raw || typeof raw !== 'object') return def;
  const num = (v, fb, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  return {
    preset: (raw.preset === 'custom' || FIRE_SCENARIO_PRESETS[raw.preset]) ? raw.preset : def.preset,
    sceneName: String(raw.sceneName || def.sceneName).slice(0, 120),
    notes: String(raw.notes || ''),
    mode: FIRE_ACTIVITY_MODES[raw.mode] ? raw.mode : def.mode,
    method: FIRE_IGNITION_METHODS[raw.method] ? raw.method : def.method,
    structure: FIRE_STRUCTURE_MODES[raw.structure] ? raw.structure : def.structure,
    fuelPreset: FIRE_FUEL_PRESETS[raw.fuelPreset] ? raw.fuelPreset : def.fuelPreset,
    fuelMoisturePct: num(raw.fuelMoisturePct, def.fuelMoisturePct, 3, 75),
    accelerant: FIRE_ACCELERANT_PRESETS[raw.accelerant] ? raw.accelerant : def.accelerant,
    windbreak: FIRE_WINDBREAK_PRESETS[raw.windbreak] ? raw.windbreak : def.windbreak,
    canopy: FIRE_CANOPY_PRESETS[raw.canopy] ? raw.canopy : def.canopy,
    splitHeartwood: Boolean(raw.splitHeartwood),
    airTempC: num(raw.airTempC, def.airTempC, -50, 55),
    humidityPct: num(raw.humidityPct, def.humidityPct, 0, 100),
    windSpeedMs: num(raw.windSpeedMs, def.windSpeedMs, 0, 45),
    pressureHpa: num(raw.pressureHpa, def.pressureHpa, 480, 1080),
    visibilityM: num(raw.visibilityM, def.visibilityM, 5, 10000),
    ambientLight: ['daylight', 'twilight', 'starlight', 'pitch_dark'].includes(raw.ambientLight) ? raw.ambientLight : def.ambientLight,
    builderSkill: num(raw.builderSkill, def.builderSkill, 1, 10),
    builderEndurance: num(raw.builderEndurance, def.builderEndurance, 1, 10),
    coldHandsImpaired: Boolean(raw.coldHandsImpaired),
    attemptsMade: Math.max(0, Math.round(Number(raw.attemptsMade) || 0)),
    elapsedMin: Math.max(0, round1(Number(raw.elapsedMin) || 0)),
    emberProgressPct: clamp(Math.round(Number(raw.emberProgressPct) || 0), 0, 100),
    lit: Boolean(raw.lit),
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

export function evaluateFirestartingScenario(rawState) {
  const st = normalizeFirestartingState(rawState);
  const modeSpec = FIRE_ACTIVITY_MODES[st.mode];
  const methSpec = FIRE_IGNITION_METHODS[st.method];
  const structSpec = FIRE_STRUCTURE_MODES[st.structure];
  const fuelSpec = FIRE_FUEL_PRESETS[st.fuelPreset];
  const accSpec = FIRE_ACCELERANT_PRESETS[st.accelerant];
  const wbSpec = FIRE_WINDBREAK_PRESETS[st.windbreak];
  const canSpec = FIRE_CANOPY_PRESETS[st.canopy];

  // 1. Effective Fuel Moisture after Splitting Heartwood & Accelerant bypass
  const splitMult = st.splitHeartwood ? 0.64 : 1.0;
  const effMoisturePct = round1(clamp(st.fuelMoisturePct * splitMult * (1 - accSpec.moistureBypassFrac * 0.55), 3, 72));
  const splitExtraMin = st.splitHeartwood ? 6.0 : 0.0;

  // 2. Effective Wind at Firebed (Stoking Sweet Spot 1.0-3.5 m/s vs Convective Blowout)
  const effWindMs = round1(st.windSpeedMs * wbSpec.windMult * structSpec.windExposureMult);
  let windModPct = 0;
  let windNote = 'Calm Air';
  if (effWindMs >= 0.8 && effWindMs <= 3.6) {
    windModPct = Math.round(6 * structSpec.draftStokeBonus);
    windNote = `Stoking Breeze (${effWindMs} m/s at firebed)`;
  } else if (effWindMs > 3.6) {
    const excess = effWindMs - 3.6;
    windModPct = -Math.round(clamp(excess * 7.5 * (1 - methSpec.windRes * 0.55), 2, 46));
    windNote = excess > 4 ? `High Gust Blowout Risk (${effWindMs} m/s)` : `Gusty (${effWindMs} m/s)`;
  }

  // 3. Solar / Lighting / Cold-Hand / Moisture Penalties
  const solarBlocked = methSpec.needsSun && (st.ambientLight !== 'daylight' || st.visibilityM < 800);
  const humPenPct = st.humidityPct > 72 ? Math.round((st.humidityPct - 72) * 0.45) : 0;
  const coldHandPen = st.coldHandsImpaired ? (methSpec.exertionCost > 0.5 ? 18 : 10) : 0;
  const endBonus = methSpec.exertionCost > 0.5 ? Math.round((st.builderEndurance - 5) * 3.5) : 0;
  const moisturePen = Math.max(0, effMoisturePct - 12) * (1.25 - accSpec.moistureBypassFrac * 0.55);

  const rawIgnitePct = 26 + st.builderSkill * 5.8 + (modeSpec.mod * 4) + methSpec.baseCatchPct + accSpec.catchModPct + windModPct + endBonus - moisturePen - humPenPct - coldHandPen;
  const ignitePct = solarBlocked ? 0 : Math.round(clamp(rawIgnitePct, 2, 97));
  const oneShotFlamePct = solarBlocked ? 0 : Math.round(clamp(ignitePct * (effMoisturePct <= 18 ? 0.65 : 0.35), 1, ignitePct));

  // 4. Thermal Output, Burning Duration & Altitude Boiling Time
  const moistHeatMult = clamp(1.12 - (effMoisturePct / 100) * 0.9, 0.35, 1.15);
  const heatKw = round1(fuelSpec.energyDensityKw * structSpec.heatOutputMult * moistHeatMult * (0.85 + Math.min(0.4, effWindMs * 0.08)));
  const warmthRadiusM = round1(clamp(1.2 + Math.sqrt(Math.max(0.5, heatKw)) * 0.85 * (st.structure === 'dakota_hole' ? 0.65 : 1.0), 1.0, 5.5));
  const burnDurationHr = round1(fuelSpec.burnHours * structSpec.fuelBurnEfficiency * (1 / (1 + Math.max(0, effWindMs - 2) * 0.09)));

  const boilTempC = round1(clamp(100 + 28.5 * Math.log(st.pressureHpa / 1013.25), 76, 102));
  const waterStartC = clamp(st.airTempC, 1, 28);
  const boilEnergyKj = 4.184 * (boilTempC - waterStartC);
  const vesselCaptureEff = clamp(0.11 * (st.structure === 'dakota_hole' ? 1.55 : 1.0) / (1 + effWindMs * 0.14), 0.03, 0.24);
  const boil1LMin = round1(clamp((boilEnergyKj / Math.max(0.2, heatKw * vesselCaptureEff)) / 60 + 2.5, 4, 48));

  // 5. Smoke Signaling, Flame Glow, IR & Downwind Scent Signatures
  const moistSmokeBoost = 1 + clamp((effMoisturePct - 12) * 0.032, 0, 1.85);
  const rawSmokePower = fuelSpec.smokeYield * structSpec.smokeVisMult * moistSmokeBoost * (1 + accSpec.smokeBurst);
  const windDilution = 1 / (1 + st.windSpeedMs * 0.14);
  const plumeHeightM = Math.round(clamp(16 * Math.sqrt(rawSmokePower) * canSpec.smokeAtten * windDilution, 4, 95));
  const plumeTiltDeg = Math.round(clamp(st.windSpeedMs * 6.5, 0, 78));

  const daylightSmokeScale = st.ambientLight === 'daylight' ? 1.0 : st.ambientLight === 'twilight' ? 0.42 : 0.08;
  const visCapKm = st.visibilityM / 1000;
  const smokeSpotKm = round1(clamp(Math.min(visCapKm * 1.4, 2.4 * rawSmokePower * canSpec.smokeAtten * windDilution * daylightSmokeScale), 0.05, 18.0));

  const nightLightMult = st.ambientLight === 'pitch_dark' ? 1.25 : st.ambientLight === 'starlight' ? 1.0 : st.ambientLight === 'twilight' ? 0.35 : 0.05;
  const canopyLightMask = st.canopy === 'dense_canopy' ? 0.38 : st.canopy === 'sparse_woods' ? 0.72 : 1.0;
  const flameGlowUnaidedM = Math.round(clamp(420 * Math.sqrt(Math.max(0.2, heatKw / 8)) * structSpec.lightLeakMult * nightLightMult * canopyLightMask * (st.visibilityM / 5000), 5, 2200));
  const flameGlowNvgM = Math.round(clamp(flameGlowUnaidedM * (st.ambientLight === 'daylight' ? 0.3 : 2.35), 10, 4500));

  const irDetectKm = round1(clamp(Math.min(visCapKm * 1.5, 1.85 * Math.sqrt(Math.max(0.4, heatKw / 6)) * structSpec.irMaskMult * canSpec.irAtten * (st.airTempC < 10 ? 1.25 : 0.85)), 0.15, 12.0));
  const scentDownwindM = Math.round(clamp((280 + rawSmokePower * 165) * clamp(st.windSpeedMs / 2.5, 0.35, 2.2) / (1 + Math.max(0, st.windSpeedMs - 9) * 0.12), 80, 1800));

  let verdictLabel = 'Solid Ignition';
  if (ignitePct === 0) verdictLabel = 'Solar Blocked';
  else if (ignitePct < 30) verdictLabel = 'Very Difficult';
  else if (ignitePct < 55) verdictLabel = 'Challenging Fire';
  else if (ignitePct >= 80) verdictLabel = 'Fast Reliable Light';

  return {
    state: st,
    effMoisturePct,
    effWindMs,
    windNote,
    solarBlocked,
    splitExtraMin,
    ignitePct,
    oneShotFlamePct,
    heatKw,
    warmthRadiusM,
    burnDurationHr,
    boilTempC,
    boil1LMin,
    plumeHeightM,
    plumeTiltDeg,
    smokeSpotKm,
    flameGlowUnaidedM,
    flameGlowNvgM,
    irDetectKm,
    scentDownwindM,
    rawSmokePower: round1(rawSmokePower),
    verdictLabel
  };
}

export function applyFirestartingRoll(prevState, rollInput = null) {
  const st = normalizeFirestartingState(prevState);
  const ev = evaluateFirestartingScenario(st);
  const methSpec = FIRE_IGNITION_METHODS[st.method];

  if (ev.solarBlocked) {
    const next = Object.assign({}, st, {
      lastRollOutcome: {
        roll: 0,
        ignitePct: 0,
        lit: st.lit,
        summary: 'Solar Lens blocked — requires clear Daylight sun (blocked by night/twilight or dense fog).'
      }
    });
    return { state: normalizeFirestartingState(next), evalRes: evaluateFirestartingScenario(next), exertionApplied: 0 };
  }

  const roll = Number.isFinite(Number(rollInput)) && Number(rollInput) >= 1 && Number(rollInput) <= 100
    ? Math.round(Number(rollInput))
    : Math.floor(Math.random() * 100) + 1;

  const firstTryBonusMin = st.attemptsMade === 0 ? ev.splitExtraMin : 0;
  const next = Object.assign({}, st, {
    attemptsMade: st.attemptsMade + 1,
    elapsedMin: round1(st.elapsedMin + methSpec.attemptMin + firstTryBonusMin)
  });

  const cleanFlame = roll <= ev.oneShotFlamePct || (st.emberProgressPct >= 45 && roll <= ev.ignitePct);
  const caughtEmber = roll <= ev.ignitePct;

  let summary = '';
  if (cleanFlame) {
    next.emberProgressPct = 100;
    next.lit = true;
    summary = `Rolled ${roll} <= ${ev.ignitePct}%: FIRE LIT! (${ev.heatKw} kW hearth burning cleanly; Ready to boil at ${ev.boilTempC}°C or warm/dry party).`;
  } else if (caughtEmber) {
    next.emberProgressPct = Math.min(95, st.emberProgressPct + 55);
    summary = `Rolled ${roll} <= ${ev.ignitePct}%: Caught smoldering EMBER (${next.emberProgressPct}%) — blow gently and roll once more to coax sustained flame.`;
  } else {
    next.emberProgressPct = Math.max(0, st.emberProgressPct - 10);
    summary = `Rolled ${roll} > ${ev.ignitePct}%: Spark/tinder failed to hold (${methSpec.attemptMin.toFixed(0)} min spent; check moisture or windbreak).`;
  }

  next.lastRollOutcome = {
    roll,
    ignitePct: ev.ignitePct,
    lit: next.lit,
    summary
  };
  const norm = normalizeFirestartingState(next);
  return { state: norm, evalRes: evaluateFirestartingScenario(norm), exertionApplied: methSpec.exertionCost };
}

/**
 * Transfer real radiant camp-fire warmth & air drying onto selected or party combatants
 * via single-source `stepThermalBalanceSec` (`coreTempC`, `wetnessPct`, `frostbitePct`).
 */
export function applyFireWarmthToCombatants({ combatants = [], environment = null, evalRes = null, minutes = 30 }) {
  const sec = Math.max(60, Math.round((Number(minutes) || 30) * 60));
  const heatKw = evalRes?.heatKw || 9.0;
  const shelterHeatW = Math.round(clamp(190 + heatKw * 24, 220, 520));
  const envTempC = Number.isFinite(environment?.tempC) ? environment.tempC : (evalRes?.state?.airTempC ?? 12);
  const envHumidityPct = Number.isFinite(environment?.humidityPct) ? environment.humidityPct : (evalRes?.state?.humidityPct ?? 55);
  const envWindMs = Math.max(0, (Number.isFinite(environment?.windSpeedMs) ? environment.windSpeedMs : (evalRes?.state?.windSpeedMs ?? 2)) * 0.25);

  let updated = 0;
  combatants.forEach((c) => {
    if (!c || c.medical?.consciousness === 'dead') return;
    c.medical = normalizeMedicalState(c.medical, c);
    const med = c.medical;
    // Sub-step in <= 300s slices so drying + coreTempC curves integrate smoothly
    let rem = sec;
    while (rem > 0) {
      const dt = Math.min(300, rem);
      rem -= dt;
      stepThermalBalanceSec({
        med,
        dtSec: dt,
        bodyMassKg: Math.max(12, Number(c.massKg) || 78),
        envTempC: Math.max(envTempC, 16),
        envHumidityPct,
        envWindMs,
        clothingClo: 0.95,
        vaporPerm: 0.85,
        windShield: 0.2,
        sunLoad: 0.1,
        shelterHeatW,
        activityWatts: 30,
        isCombatTick: false
      });
    }
    if (med.survival && (med.survival.frostbitePct || 0) > 0) {
      med.survival.frostbitePct = Math.max(0, round1(med.survival.frostbitePct - (minutes / 60) * 18));
    }
    if (med.consciousness === 'unconscious' && med.coreTempC >= 32.0 && (med.bloodLossMl || 0) < 500 && (med.concussionLoad || 0) < 40) {
      med.consciousness = 'conscious';
    }
    recomputeVitalsSnapshot(med);
    updated += 1;
  });
  return updated;
}
