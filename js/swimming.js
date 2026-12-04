/**
 * Standalone Swimming, River Crossing & Cold-Water Survival Solver (zero DOM).
 * Models Archimedes buoyancy vs. armor/weapon apparent weight & wet drag,
 * river current vector crossing drift, ford hydrodynamic sweep-off risk,
 * cold-shock hyperventilation breath-hold collapse, SpO2 drowning window,
 * and heat-transfer hypothermia cooling integrated with Medical & Physique.
 */

const G = 9.80665;
const RHO_WATER = 1012; // blended freshwater/seawater reference kg/m3
const SPECIFIC_HEAT_BODY = 3470; // J / (kg * C)

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

function round2(val) {
  return Math.round((Number(val) || 0) * 100) / 100;
}

export const SWIM_ACTIVITY_MODES = {
  surface_swim: { key: 'surface_swim', label: 'Surface Swim / Channel Crossing' },
  river_ford: { key: 'river_ford', label: 'River Ford / Tethered Line Crossing' },
  submerged: { key: 'submerged', label: 'Submerged / Underwater Breath-Hold' },
  immersion: { key: 'immersion', label: 'Cold Immersion / Treading Water' }
};

export const SWIM_SCENARIO_PRESETS = {
  calm_lake: {
    key: 'calm_lake',
    label: 'Calm Temperate Lake Crossing (80 m)',
    mode: 'surface_swim',
    waterName: 'Calm Temperate Lake (80 m)',
    crossingWidthM: 80,
    waterDepthM: 4.5,
    waterTempC: 19,
    currentSpeedMs: 0.1,
    seaState: 'glass_calm',
    bedSubstrate: 'sand_firm',
    exposureSuit: 'wet_bdu_uniform',
    flotationGear: 'none',
    notes: 'Flat freshwater crossing with negligible current; carried armor & pack weight dominate sink risk.'
  },
  alpine_river: {
    key: 'alpine_river',
    label: 'Spring Snowmelt Alpine River (35 m)',
    mode: 'surface_swim',
    waterName: 'Snowmelt Alpine River (35 m)',
    crossingWidthM: 35,
    waterDepthM: 2.2,
    waterTempC: 5,
    currentSpeedMs: 2.2,
    seaState: 'whitewater_rapids',
    bedSubstrate: 'slick_boulders',
    exposureSuit: 'wet_bdu_uniform',
    flotationGear: 'none',
    notes: 'Severe cold shock (< 10 °C) plus rapid 2.2 m/s cross-current sweeps un-tethered swimmers far downstream.'
  },
  river_ford_rope: {
    key: 'river_ford_rope',
    label: 'Chest-Deep Tethered River Ford (24 m)',
    mode: 'river_ford',
    waterName: 'Mountain Ford on Rope Line (24 m)',
    crossingWidthM: 24,
    waterDepthM: 1.25,
    waterTempC: 8,
    currentSpeedMs: 1.7,
    seaState: 'light_chop',
    bedSubstrate: 'cobble_rock',
    exposureSuit: 'wet_bdu_uniform',
    flotationGear: 'tether_belay_line',
    notes: 'Waist-to-chest deep current pushes strongly against wet trousers; safety tether stops full downstream sweep.'
  },
  urban_canal: {
    key: 'urban_canal',
    label: 'Flooded Urban Canal / Cold Storm Drain (30 m)',
    mode: 'surface_swim',
    waterName: 'Flooded Industrial Canal (30 m)',
    crossingWidthM: 30,
    waterDepthM: 3.0,
    waterTempC: 7,
    currentSpeedMs: 1.4,
    seaState: 'light_chop',
    bedSubstrate: 'silt_mud',
    exposureSuit: 'wet_bdu_uniform',
    flotationGear: 'none',
    notes: 'Cold runoff water with vertical concrete walls; heavy kit threatens rapid submergence mid-channel.'
  },
  open_ocean_chop: {
    key: 'open_ocean_chop',
    label: 'Open Sea Chop & Swell Insertion (150 m)',
    mode: 'surface_swim',
    waterName: 'Open Coastal Channel (150 m)',
    crossingWidthM: 150,
    waterDepthM: 18.0,
    waterTempC: 11,
    currentSpeedMs: 0.9,
    seaState: 'rough_swell',
    bedSubstrate: 'sand_firm',
    exposureSuit: 'wetsuit_3mm',
    flotationGear: 'fins_only',
    notes: 'Long cold-water surf insertion in 3mm neoprene & swim fins; breaking swell triggers occasional gasp waves.'
  },
  underwater_infil: {
    key: 'underwater_infil',
    label: 'Submerged Culvert / Breath-Hold Transit (18 m)',
    mode: 'submerged',
    waterName: 'Flooded Culvert / Hull Escape (18 m)',
    crossingWidthM: 18,
    waterDepthM: 2.5,
    waterTempC: 12,
    currentSpeedMs: 0.4,
    seaState: 'glass_calm',
    bedSubstrate: 'silt_mud',
    exposureSuit: 'wet_bdu_uniform',
    flotationGear: 'none',
    notes: 'Requires completing transit inside usable cold-shock breath-hold window before acute hypoxia hits.'
  },
  ice_break_in: {
    key: 'ice_break_in',
    label: 'Frozen Pond / Ice Break-In Survival (0.5 °C)',
    mode: 'immersion',
    waterName: 'Ice Break-In Hole (0.5 °C)',
    crossingWidthM: 12,
    waterDepthM: 4.0,
    waterTempC: 0.5,
    currentSpeedMs: 0.05,
    seaState: 'glass_calm',
    bedSubstrate: 'silt_mud',
    exposureSuit: 'wet_bdu_uniform',
    flotationGear: 'none',
    notes: 'Near-freezing immersion causes violent 1–3 min cold shock, rapid hand numbness (~8 min), and fast core cooling.'
  },
  man_overboard: {
    key: 'man_overboard',
    label: 'North Atlantic Winter Man Overboard (4 °C)',
    mode: 'immersion',
    waterName: 'Winter North Atlantic Swell (4 °C)',
    crossingWidthM: 200,
    waterDepthM: 80.0,
    waterTempC: 4,
    currentSpeedMs: 1.1,
    seaState: 'rough_swell',
    bedSubstrate: 'sand_firm',
    exposureSuit: 'wetsuit_7mm',
    flotationGear: 'tactical_lpu_inflatable',
    notes: 'With PFD/LPU inflation, staying still (H.E.L.P. posture) drastically extends survival time vs. thrashing.'
  }
};

export const SWIM_SEA_STATE_PRESETS = {
  glass_calm: { key: 'glass_calm', label: 'Calm / Flat Water', speedMult: 1.0, diffAdd: 0.0, gaspMult: 0.7, coolMult: 1.0 },
  light_chop: { key: 'light_chop', label: 'Light Chop / Eddies (0.3–0.6 m)', speedMult: 0.88, diffAdd: 1.1, gaspMult: 1.15, coolMult: 1.12 },
  rough_swell: { key: 'rough_swell', label: 'Rough Swell & Spray (1.2–2.0 m)', speedMult: 0.72, diffAdd: 2.3, gaspMult: 1.55, coolMult: 1.28 },
  whitewater_rapids: { key: 'whitewater_rapids', label: 'Class III–IV Rapids / Breaking Surf', speedMult: 0.56, diffAdd: 3.6, gaspMult: 2.1, coolMult: 1.42 }
};

export const SWIM_BED_PRESETS = {
  sand_firm: { key: 'sand_firm', label: 'Firm Sand / Gravel Bar (Good Grip)', mu: 0.68, diffAdd: -0.3 },
  cobble_rock: { key: 'cobble_rock', label: 'Uneven Cobbles / Stone', mu: 0.52, diffAdd: 0.8 },
  silt_mud: { key: 'silt_mud', label: 'Deep Silt / Sucking Mud', mu: 0.42, diffAdd: 1.4 },
  slick_boulders: { key: 'slick_boulders', label: 'Algae-Slick Boulders / Steep Dropoffs', mu: 0.28, diffAdd: 2.5 }
};

export const SWIM_EXPOSURE_PRESETS = {
  bare_swimwear: {
    key: 'bare_swimwear',
    label: 'Bare Skin / Swimwear (Zero Insulation)',
    rVal: 0.06,
    dragMult: 0.82,
    coldShockBuf: 1.0,
    wetOnExit: 85,
    flushSwimMult: 2.35
  },
  wet_bdu_uniform: {
    key: 'wet_bdu_uniform',
    label: 'Combat Uniform / Street Clothes (Soaked)',
    rVal: 0.14,
    dragMult: 1.42,
    coldShockBuf: 0.86,
    wetOnExit: 100,
    flushSwimMult: 2.10
  },
  wetsuit_3mm: {
    key: 'wetsuit_3mm',
    label: '3 mm Neoprene Wetsuit',
    rVal: 0.34,
    dragMult: 1.02,
    coldShockBuf: 0.52,
    wetOnExit: 55,
    flushSwimMult: 1.45
  },
  wetsuit_7mm: {
    key: 'wetsuit_7mm',
    label: '7 mm Cold-Water Dive Wetsuit + Hood',
    rVal: 0.62,
    dragMult: 1.08,
    coldShockBuf: 0.28,
    wetOnExit: 35,
    flushSwimMult: 1.28
  },
  drysuit_immersion: {
    key: 'drysuit_immersion',
    label: 'Sealed Immersion / Drysuit + Thermal Liner',
    rVal: 1.25,
    dragMult: 1.18,
    coldShockBuf: 0.12,
    wetOnExit: 5,
    flushSwimMult: 1.08
  }
};

export const SWIM_FLOTATION_PRESETS = {
  none: { key: 'none', label: 'No Flotation Aid', liftKg: 0, speedMult: 1.0, fordAnchorBonus: 0, autoFloat: false },
  fins_only: { key: 'fins_only', label: 'Dive / Recon Fins Only', liftKg: 0.2, speedMult: 1.42, fordAnchorBonus: -0.2, autoFloat: false },
  improvised_pack_float: { key: 'improvised_pack_float', label: 'Waterproofed Pack / Plastic Jerrycan Float', liftKg: 7.5, speedMult: 0.78, fordAnchorBonus: 0, autoFloat: false },
  lifejacket_pfd: { key: 'lifejacket_pfd', label: 'Foam PFD / Lifejacket (~95 N)', liftKg: 9.7, speedMult: 0.85, fordAnchorBonus: 0, autoFloat: true },
  tactical_lpu_inflatable: { key: 'tactical_lpu_inflatable', label: 'Tactical LPU Vest (Inflated, ~150 N)', liftKg: 15.3, speedMult: 0.88, fordAnchorBonus: 0, autoFloat: true },
  tether_belay_line: { key: 'tether_belay_line', label: 'Belayed Crossing Rope / Safety Tether', liftKg: 0.5, speedMult: 0.92, fordAnchorBonus: 3.4, autoFloat: false }
};

export const SWIM_KIT_DENSITY_PRESETS = {
  cloth_light: { key: 'cloth_light', label: 'Light Pouches / Buoyant Drybag (~18% Sinks)', sinkFrac: 0.18 },
  mixed_tactical: { key: 'mixed_tactical', label: 'Mixed Tactical Rig & Boots (~48% Sinks)', sinkFrac: 0.48 },
  heavy_armor_metals: { key: 'heavy_armor_metals', label: 'Steel/Ceramic Armor & Firearms (~76% Sinks)', sinkFrac: 0.76 }
};

export function createDefaultSwimmingState() {
  const p = SWIM_SCENARIO_PRESETS.alpine_river;
  return {
    preset: p.key,
    mode: p.mode,
    waterName: p.waterName,
    notes: p.notes,
    crossingWidthM: p.crossingWidthM,
    progressM: 0,
    downstreamDriftM: 0,
    elapsedSec: 0,
    attempts: 0,
    waterDepthM: p.waterDepthM,
    waterTempC: p.waterTempC,
    currentSpeedMs: p.currentSpeedMs,
    seaState: p.seaState,
    bedSubstrate: p.bedSubstrate,
    exposureSuit: p.exposureSuit,
    flotationGear: p.flotationGear,
    kitDensity: 'mixed_tactical',
    kitDitched: false,
    stayingStillHelp: false,
    holdBreathSec: 12,
    operatorSkill: 5,
    strength: 5,
    agility: 5,
    endurance: 5,
    bodyMassKg: 78,
    carriedKg: 10,
    startingCoreTempC: 37.0,
    currentCoreTempC: 37.0,
    anaerobicPct: 100,
    fatiguePct: 0,
    spO2Pct: 98,
    oneArmImpaired: false,
    injuredWounds: false,
    d100Roll: null,
    lastRollOutcome: null
  };
}

export function normalizeSwimmingState(raw) {
  const def = createDefaultSwimmingState();
  if (!raw || typeof raw !== 'object') return def;
  return {
    preset: raw.preset === 'custom' || SWIM_SCENARIO_PRESETS[raw.preset] ? raw.preset : def.preset,
    mode: SWIM_ACTIVITY_MODES[raw.mode] ? raw.mode : def.mode,
    waterName: String(raw.waterName || def.waterName).trim() || def.waterName,
    notes: String(raw.notes || ''),
    crossingWidthM: clamp(Number.isFinite(Number(raw.crossingWidthM)) ? Number(raw.crossingWidthM) : def.crossingWidthM, 2, 5000),
    progressM: clamp(Number.isFinite(Number(raw.progressM)) ? Number(raw.progressM) : 0, 0, 5000),
    downstreamDriftM: Math.max(0, Number.isFinite(Number(raw.downstreamDriftM)) ? Number(raw.downstreamDriftM) : 0),
    elapsedSec: Math.max(0, Number.isFinite(Number(raw.elapsedSec)) ? Number(raw.elapsedSec) : 0),
    attempts: Math.max(0, Math.round(Number(raw.attempts) || 0)),
    waterDepthM: clamp(Number.isFinite(Number(raw.waterDepthM)) ? Number(raw.waterDepthM) : def.waterDepthM, 0.3, 200),
    waterTempC: clamp(Number.isFinite(Number(raw.waterTempC)) ? Number(raw.waterTempC) : def.waterTempC, -2, 38),
    currentSpeedMs: clamp(Number.isFinite(Number(raw.currentSpeedMs)) ? Number(raw.currentSpeedMs) : def.currentSpeedMs, 0, 6),
    seaState: SWIM_SEA_STATE_PRESETS[raw.seaState] ? raw.seaState : def.seaState,
    bedSubstrate: SWIM_BED_PRESETS[raw.bedSubstrate] ? raw.bedSubstrate : def.bedSubstrate,
    exposureSuit: SWIM_EXPOSURE_PRESETS[raw.exposureSuit] ? raw.exposureSuit : def.exposureSuit,
    flotationGear: SWIM_FLOTATION_PRESETS[raw.flotationGear] ? raw.flotationGear : def.flotationGear,
    kitDensity: SWIM_KIT_DENSITY_PRESETS[raw.kitDensity] ? raw.kitDensity : def.kitDensity,
    kitDitched: Boolean(raw.kitDitched),
    stayingStillHelp: Boolean(raw.stayingStillHelp),
    holdBreathSec: clamp(Number.isFinite(Number(raw.holdBreathSec)) ? Number(raw.holdBreathSec) : 12, 2, 180),
    operatorSkill: clamp(Number.isFinite(Number(raw.operatorSkill)) ? Number(raw.operatorSkill) : 5, 1, 10),
    strength: clamp(Number.isFinite(Number(raw.strength)) ? Number(raw.strength) : 5, 1, 10),
    agility: clamp(Number.isFinite(Number(raw.agility)) ? Number(raw.agility) : 5, 1, 10),
    endurance: clamp(Number.isFinite(Number(raw.endurance)) ? Number(raw.endurance) : 5, 1, 10),
    bodyMassKg: clamp(Number.isFinite(Number(raw.bodyMassKg)) ? Number(raw.bodyMassKg) : 78, 12, 400),
    carriedKg: clamp(Number.isFinite(Number(raw.carriedKg)) ? Number(raw.carriedKg) : 10, 0, 150),
    startingCoreTempC: clamp(Number.isFinite(Number(raw.startingCoreTempC)) ? Number(raw.startingCoreTempC) : 37.0, 25, 42),
    currentCoreTempC: clamp(Number.isFinite(Number(raw.currentCoreTempC)) ? Number(raw.currentCoreTempC) : 37.0, 23, 42),
    anaerobicPct: clamp(Number.isFinite(Number(raw.anaerobicPct)) ? Number(raw.anaerobicPct) : 100, 0, 100),
    fatiguePct: clamp(Number.isFinite(Number(raw.fatiguePct)) ? Number(raw.fatiguePct) : 0, 0, 100),
    spO2Pct: clamp(Number.isFinite(Number(raw.spO2Pct)) ? Number(raw.spO2Pct) : 98, 45, 100),
    oneArmImpaired: Boolean(raw.oneArmImpaired),
    injuredWounds: Boolean(raw.injuredWounds),
    d100Roll: Number.isFinite(Number(raw.d100Roll)) && Number(raw.d100Roll) >= 1 && Number(raw.d100Roll) <= 100
      ? Math.round(Number(raw.d100Roll))
      : null,
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

/**
 * Compute core temperature change over durationSec seconds of water immersion.
 * Uses conductive/convective resistance R = exposure.rVal / flushMult over body surface area.
 */
export function stepCoreTempInWater({
  coreTempC = 37.0,
  waterTempC = 10,
  bodyMassKg = 78,
  exposureSuit = 'wet_bdu_uniform',
  seaState = 'light_chop',
  moving = true,
  stayingStillHelp = false,
  durationSec = 30
} = {}) {
  const suit = SWIM_EXPOSURE_PRESETS[exposureSuit] || SWIM_EXPOSURE_PRESETS.wet_bdu_uniform;
  const sea = SWIM_SEA_STATE_PRESETS[seaState] || SWIM_SEA_STATE_PRESETS.light_chop;
  const bodySurfaceAreaM2 = clamp(0.024265 * Math.pow(Math.max(12, bodyMassKg), 0.5378) * Math.pow(176, 0.3964), 0.7, 3.0);
  const thermalMassJPerC = Math.max(12000, bodyMassKg * SPECIFIC_HEAT_BODY);

  let temp = clamp(coreTempC, 22, 42);
  let rem = Math.max(0, Number(durationSec) || 0);
  const hBase = 5;
  while (rem > 1e-4) {
    const dt = Math.min(hBase, rem);
    rem -= dt;
    const dT = Math.max(0, temp - waterTempC);
    const flushMult = moving
      ? suit.flushSwimMult
      : (stayingStillHelp ? 0.76 : 1.0);
    const effR = Math.max(0.03, suit.rVal / (flushMult * sea.coolMult));
    const heatLossW = (dT * bodySurfaceAreaM2 * 4.8) / effR;

    // Metabolic heat production: rest + shivering (peaks near 34.5 C) + active stroke work
    const shiverFrac = temp < 36.4 && temp >= 31.0 ? clamp((36.4 - temp) / 2.2, 0, 1) * (temp < 33.5 ? 0.55 : 1.0) : 0;
    const workWatts = moving ? 440 : (stayingStillHelp ? 95 : 175);
    const heatGenW = 90 + shiverFrac * 260 + workWatts * 0.72;

    const netWatts = heatGenW - heatLossW;
    temp = clamp(temp + (netWatts * dt) / thermalMassJPerC, 22, 42);
  }
  return Math.round(temp * 100) / 100;
}

/**
 * Estimate remaining survival / incapacitation time horizons in current water conditions.
 */
function projectThermalHorizons(state, moving) {
  let simTemp = state.currentCoreTempC;
  let minToModerate = simTemp <= 35.0 ? 0 : null;
  let minToUncon = simTemp <= 32.0 ? 0 : null;
  let minToLethal = simTemp <= 28.0 ? 0 : null;
  const stepSec = 30;
  for (let m = 0.5; m <= 360; m += 0.5) {
    simTemp = stepCoreTempInWater({
      coreTempC: simTemp,
      waterTempC: state.waterTempC,
      bodyMassKg: state.bodyMassKg,
      exposureSuit: state.exposureSuit,
      seaState: state.seaState,
      moving,
      stayingStillHelp: state.stayingStillHelp,
      durationSec: stepSec
    });
    if (minToModerate === null && simTemp <= 35.0) minToModerate = round1(m);
    if (minToUncon === null && simTemp <= 32.0) minToUncon = round1(m);
    if (minToLethal === null && simTemp <= 28.0) {
      minToLethal = round1(m);
      break;
    }
  }
  const handsNumbBase = state.waterTempC <= 14
    ? clamp((state.waterTempC + 4) * 0.9 * ((SWIM_EXPOSURE_PRESETS[state.exposureSuit]?.rVal || 0.14) / 0.14), 3, 180)
    : null;
  return {
    handsNumbMin: handsNumbBase !== null ? round1(handsNumbBase) : null,
    minToModerate,
    minToUncon,
    minToLethal
  };
}

/**
 * Build a Medical near-drowning / pulmonary aspiration trauma spec when lung aspiration occurs.
 */
export function buildAspirationWoundSpec({
  waterName = 'Cold Water',
  severity = 'moderate', // 'mild' | 'moderate' | 'severe'
  waterTempC = 10
} = {}) {
  const sevMap = {
    mild: { pneumo: 0.18, incap: 18, uncon: 4, pain: 16, crit: 360, heal: '1–3 days', desc: 'Minor Water Aspiration' },
    moderate: { pneumo: 0.38, incap: 46, uncon: 18, pain: 28, crit: 240, heal: '4–10 days', desc: 'Near-Drowning Aspiration' },
    severe: { pneumo: 0.62, incap: 82, uncon: 58, pain: 42, crit: 120, heal: '2–4 weeks', desc: 'Acute Immersion / Near-Drowning' }
  };
  const cfg = sevMap[severity] || sevMap.moderate;
  return {
    label: `${cfg.desc} (${waterName}, ${waterTempC.toFixed(1)} °C)`,
    hitZone: 'Thorax (Airway / Lungs)',
    bleedExtremityMlSec: 0,
    bleedPackableMlSec: 0,
    bleedInternalMlSec: 0,
    totalBleedMlSec: 0,
    pneumoAdd: cfg.pneumo,
    cardiacAdd: 0,
    paralyzed: false,
    legsDisabled: false,
    armsDisabled: false,
    lethalCns: false,
    incapPct: cfg.incap,
    unconsciousPct: cfg.uncon,
    concussionAdd: severity === 'severe' ? 22 : (severity === 'moderate' ? 8 : 0),
    painAdd: cfg.pain,
    fracture: false,
    incapCategory: 'respiratory',
    criticalTimeSec: cfg.crit,
    criticalTimeLabel: `${Math.round(cfg.crit / 60)} min`,
    stabilizationNote: 'Supplemental O2 & airway suction/rescue breathing',
    healingLabel: cfg.heal,
    survivalRates: {
      untreatedPct: severity === 'severe' ? 42 : 84,
      firstAidPct: severity === 'severe' ? 68 : 94,
      aidStationPct: 97,
      hospitalPct: 99
    },
    flags: ['Pulmonary Aspiration', waterTempC < 12 ? 'Cold Immersion Shock' : 'Hypoxic Airway']
  };
}

/**
 * Evaluate full fluid buoyancy, vector river crossing kinematics, ford stability, cold shock, and hypothermia.
 */
export function evaluateSwimmingScenario(rawState) {
  const s = normalizeSwimmingState(rawState);
  const sea = SWIM_SEA_STATE_PRESETS[s.seaState] || SWIM_SEA_STATE_PRESETS.light_chop;
  const bed = SWIM_BED_PRESETS[s.bedSubstrate] || SWIM_BED_PRESETS.sand_firm;
  const suit = SWIM_EXPOSURE_PRESETS[s.exposureSuit] || SWIM_EXPOSURE_PRESETS.wet_bdu_uniform;
  const floatAid = SWIM_FLOTATION_PRESETS[s.flotationGear] || SWIM_FLOTATION_PRESETS.none;
  const kitDens = SWIM_KIT_DENSITY_PRESETS[s.kitDensity] || SWIM_KIT_DENSITY_PRESETS.mixed_tactical;

  // 1. Archimedes Buoyancy Balance
  // Average lung-inflated adult buoyancy is +1.7 kgf; high muscle / deflated lungs pulls down slightly.
  const baseBodyLiftKg = clamp(1.7 * (s.bodyMassKg / 78), 0.6, 3.5);
  const effectiveCarriedKg = s.kitDitched ? Math.min(1.5, s.carriedKg) : s.carriedKg;
  const submergedKitKg = effectiveCarriedKg * kitDens.sinkFrac;
  const netBuoyancyKg = round1(baseBodyLiftKg + floatAid.liftKg - submergedKitKg);
  const netBuoyancyN = round1(netBuoyancyKg * G);

  // Max sustained upward water tread / kick thrust (~7-18 kgf depending on Strength, Endurance, fins, wounds, arm loss)
  const armFactor = s.oneArmImpaired ? 0.62 : 1.0;
  const woundFactor = s.injuredWounds ? 0.72 : 1.0;
  const coldMuscleFactor = s.currentCoreTempC < 35.0
    ? clamp(1 - (35.0 - s.currentCoreTempC) * 0.14, 0.35, 1.0)
    : 1.0;
  const treadReserveKg = round1(
    (5.5 + s.strength * 0.75 + s.operatorSkill * 0.45) *
    (floatAid.key === 'fins_only' ? 1.35 : 1.0) *
    armFactor * woundFactor * coldMuscleFactor *
    (1 - (s.fatiguePct / 100) * 0.32)
  );
  const sinkingHard = netBuoyancyKg < -treadReserveKg;
  const negativeBuoyancy = netBuoyancyKg < 0;

  // 2. Cold Shock & Breath-Hold Hypoxia
  const coldShockActive = s.waterTempC < 15.0 && s.elapsedSec < 180;
  const coldShockSeverity = s.waterTempC < 15.0
    ? clamp((15.0 - s.waterTempC) / 14.0, 0, 1) * suit.coldShockBuf
    : 0;
  const baseBreathHoldSec = 25 + 6 * s.endurance; // aligns with js/physique.js
  const coldShockMult = coldShockActive
    ? clamp(1 - coldShockSeverity * 0.74, 0.22, 1.0)
    : (s.waterTempC < 12.0 ? clamp(1 - coldShockSeverity * 0.35, 0.55, 1.0) : 1.0);
  const exertBreathMult = s.mode === 'submerged' ? 0.58 : (s.stayingStillHelp ? 0.92 : 0.72);
  const effectiveBreathHoldSec = round1(
    clamp(
      baseBreathHoldSec * coldShockMult * exertBreathMult *
      clamp(s.anaerobicPct / 100, 0.20, 1.0) *
      clamp(s.spO2Pct / 98, 0.45, 1.0),
      4,
      140
    )
  );

  // 3. Swimming Speed vs. River Current Vector & Ford Balance
  const rawSwimSpeed =
    (0.55 + s.operatorSkill * 0.08 + s.endurance * 0.035 + s.strength * 0.02) *
    floatAid.speedMult *
    (1 / Math.sqrt(suit.dragMult)) *
    sea.speedMult *
    armFactor *
    woundFactor *
    coldMuscleFactor *
    clamp(1 - (effectiveCarriedKg / Math.max(30, s.bodyMassKg)) * 0.55, 0.32, 1.0) *
    clamp(1 - (s.fatiguePct / 100) * 0.28, 0.45, 1.0);
  const swimSpeedMs = round2(clamp(rawSwimSpeed, 0.15, 2.2));

  // Ford hydrodynamic leg drag vs riverbed friction
  const fordWaterSubFrac = clamp(s.waterDepthM / 1.75, 0.15, 0.85);
  const appWeightInWaterN = Math.max(60, (s.bodyMassKg + effectiveCarriedKg * kitDens.sinkFrac) * G * (1 - fordWaterSubFrac * 0.58));
  const hydroForceN = round1(0.5 * RHO_WATER * (0.26 * fordWaterSubFrac) * 1.15 * Math.pow(s.currentSpeedMs, 2));
  const holdForceN = round1(appWeightInWaterN * bed.mu + floatAid.fordAnchorBonus * 210);
  const fordStabilityRatio = round2(holdForceN / Math.max(15, hydroForceN));

  // Crossing progression vs current vector
  const effSkill = s.operatorSkill * 0.48 + s.endurance * 0.28 + s.agility * 0.14 + s.strength * 0.10;
  let stepLabel = 'Swim +15 m';
  let stepSpanM = 15;
  let expectedStepSec = 20;
  let expectedDriftPerStepM = 0;
  let ferryAngleDeg = 0;
  let sweepRiskPct = 0;
  let compatBlocked = false;
  let compatReason = '';
  let successPct = 70;

  const coldShockPen = coldShockActive ? coldShockSeverity * 2.8 : 0;
  const sinkPen = sinkingHard
    ? 6.5
    : negativeBuoyancy
      ? clamp(Math.abs(netBuoyancyKg) / Math.max(2, treadReserveKg) * 3.2, 0.4, 3.8)
      : -0.6;
  const hypoPen = s.currentCoreTempC < 35.5 ? (35.5 - s.currentCoreTempC) * 1.3 : 0;
  const kitDragPen = (effectiveCarriedKg / Math.max(30, s.bodyMassKg * 0.45)) * 1.8;
  const fatiguePen = (s.fatiguePct / 100) * 2.2 + ((100 - s.anaerobicPct) / 100) * 1.4;
  const armWoundPen = (s.oneArmImpaired ? 2.4 : 0) + (s.injuredWounds ? 1.8 : 0);

  if (s.mode === 'surface_swim') {
    const remM = Math.max(2, s.crossingWidthM - s.progressM);
    stepSpanM = round1(Math.min(20, Math.max(4, remM)));
    stepLabel = remM <= stepSpanM ? 'Reach Far Bank' : `Swim +${stepSpanM} m`;

    const crossNetMs = s.currentSpeedMs <= swimSpeedMs * 0.85
      ? Math.max(0.22, Math.sqrt(Math.max(0.05, swimSpeedMs * swimSpeedMs - s.currentSpeedMs * s.currentSpeedMs)))
      : swimSpeedMs * 0.88;
    ferryAngleDeg = s.currentSpeedMs > 0.05
      ? Math.round((Math.atan2(Math.min(s.currentSpeedMs, swimSpeedMs * 0.96), crossNetMs) * 180) / Math.PI)
      : 0;
    expectedStepSec = round1(stepSpanM / crossNetMs);
    const excessCurrMs = Math.max(0, s.currentSpeedMs - swimSpeedMs * 0.55);
    expectedDriftPerStepM = round1(excessCurrMs * expectedStepSec);
    sweepRiskPct = Math.round(clamp(excessCurrMs * 24 + (sea.diffAdd * 8), 0, 95));

    const diffScore =
      3.8 +
      sea.diffAdd +
      Math.max(0, s.currentSpeedMs - 0.6) * 1.35 +
      kitDragPen +
      sinkPen +
      coldShockPen +
      hypoPen +
      fatiguePen +
      armWoundPen;
    successPct = sinkingHard ? Math.round(clamp(16 + (effSkill - 5) * 3, 2, 28)) : Math.round(clamp(68 + (effSkill - diffScore) * 8.5, 4, 98));
  } else if (s.mode === 'river_ford') {
    const remM = Math.max(2, s.crossingWidthM - s.progressM);
    stepSpanM = round1(Math.min(12, Math.max(3, remM)));
    stepLabel = remM <= stepSpanM ? 'Exit Far Bank' : `Ford +${stepSpanM} m`;

    if (s.waterDepthM > 1.55) {
      compatReason = `Depth ${s.waterDepthM.toFixed(2)} m is over head height — swimmer loses bottom footing and must swim.`;
    }
    const fordPaceMs = clamp((0.55 + s.strength * 0.05) * (s.waterDepthM > 1.1 ? 0.55 : 0.78) * coldMuscleFactor * clamp(1 - effectiveCarriedKg / 85, 0.45, 1), 0.18, 1.1);
    expectedStepSec = round1(stepSpanM / fordPaceMs);
    expectedDriftPerStepM = s.flotationGear === 'tether_belay_line' ? round1(s.currentSpeedMs * 0.35) : round1(Math.max(0, hydroForceN - holdForceN) * 0.04);
    sweepRiskPct = fordStabilityRatio >= 1.5 ? 5 : Math.round(clamp((1.5 - fordStabilityRatio) * 65, 8, 96));

    const diffScore =
      3.5 +
      bed.diffAdd +
      (sea.diffAdd * 0.55) +
      Math.max(0, 1.6 - fordStabilityRatio) * 3.8 +
      (s.waterDepthM > 1.45 ? 2.4 : 0) +
      (floatAid.key === 'tether_belay_line' ? -1.4 : 0) +
      coldShockPen * 0.75 +
      hypoPen +
      armWoundPen * 0.6;
    successPct = Math.round(clamp(70 + (effSkill - diffScore) * 8.5, 5, 98));
  } else if (s.mode === 'submerged') {
    const remM = Math.max(2, s.crossingWidthM - s.progressM);
    stepSpanM = round1(remM);
    const uwSpeed = clamp(swimSpeedMs * 0.85, 0.25, 1.8);
    const neededSec = round1(remM / uwSpeed);
    expectedStepSec = neededSec;
    stepLabel = `Transit ${remM} m Submerged`;
    expectedDriftPerStepM = round1(s.currentSpeedMs * Math.min(neededSec, effectiveBreathHoldSec) * 0.5);

    const timeRatio = neededSec / Math.max(3, effectiveBreathHoldSec);
    if (timeRatio > 1.45) {
      compatBlocked = false;
      compatReason = `Transit needs ~${neededSec}s vs usable Cold-Shock Breath-Hold (${effectiveBreathHoldSec}s) — severe drowning risk!`;
    } else if (coldShockActive) {
      compatReason = `Cold Shock (< 15 °C) slashes breath-hold to ~${effectiveBreathHoldSec}s — sudden gasp reflex hazard!`;
    }

    const diffScore =
      4.0 +
      (timeRatio - 0.65) * 6.2 +
      (s.currentSpeedMs * 1.1) +
      sinkPen * 0.4 +
      coldShockPen * 1.2 +
      armWoundPen;
    successPct = Math.round(clamp(68 + (effSkill - diffScore) * 8.5, 3, 98));
  } else {
    // 'immersion' — stationary H.E.L.P. or treading survival in 5-min survival chunks
    const stepMin = 5;
    expectedStepSec = stepMin * 60;
    stepSpanM = 0;
    stepLabel = `Survive +${stepMin} min`;
    expectedDriftPerStepM = round1(s.currentSpeedMs * expectedStepSec * 0.55);

    if (s.waterTempC < 10 && !floatAid.autoFloat && negativeBuoyancy) {
      compatReason = 'No PFD/flotation with negative kit buoyancy — treading water exhausts anaerobic reserve fast! Ditch Heavy Kit.';
    } else if (s.waterTempC < 6 && s.exposureSuit === 'wet_bdu_uniform' && !s.stayingStillHelp) {
      compatReason = 'Thrashing/swimming in near-freezing water more than doubles heat loss vs. stationary H.E.L.P. posture.';
    }

    const diffScore =
      3.4 +
      sea.diffAdd * 0.9 +
      (floatAid.autoFloat ? -1.8 : Math.max(0, sinkPen + 0.8)) +
      (coldShockActive ? coldShockSeverity * 2.6 : 0) +
      Math.max(0, 35.5 - s.currentCoreTempC) * 1.8 +
      fatiguePen * 0.8 +
      armWoundPen * 0.7;
    successPct = sinkingHard ? Math.round(clamp(14 + effSkill * 1.5, 2, 24)) : Math.round(clamp(72 + (effSkill - diffScore) * 8.0, 4, 98));
  }

  // 4. Thermal Projection Over Next Step
  const isMoving = s.mode !== 'immersion' || !s.stayingStillHelp;
  const projectedTempAfterStep = stepCoreTempInWater({
    coreTempC: s.currentCoreTempC,
    waterTempC: s.waterTempC,
    bodyMassKg: s.bodyMassKg,
    exposureSuit: s.exposureSuit,
    seaState: s.seaState,
    moving: isMoving,
    stayingStillHelp: s.stayingStillHelp,
    durationSec: expectedStepSec
  });
  const coolingRateCPerMin = round2(((projectedTempAfterStep - s.currentCoreTempC) / Math.max(1, expectedStepSec)) * 60);
  const horizons = projectThermalHorizons(s, isMoving);

  // Verdict badge
  let verdict = 'Controlled Crossing';
  let verdictTone = 'good';
  if (s.currentCoreTempC <= 32.0 || sinkingHard) {
    verdict = sinkingHard ? 'Sinking / Ditch Kit!' : 'Severe Hypothermia!';
    verdictTone = 'bad';
  } else if (successPct < 35 || coldShockActive || negativeBuoyancy) {
    verdict = negativeBuoyancy ? 'Negative Buoyancy' : coldShockActive ? 'Cold Shock Risk' : 'High Drown Hazard';
    verdictTone = 'warn';
  } else if (successPct >= 78 && netBuoyancyKg >= 0) {
    verdict = 'Strong Margin';
    verdictTone = 'good';
  } else {
    verdict = 'Contested Crossing';
    verdictTone = 'warn';
  }

  const aspirationSeverity = s.mode === 'submerged' || sinkingHard ? 'severe' : 'moderate';
  const aspirationPreview = buildAspirationWoundSpec({
    waterName: s.waterName,
    severity: aspirationSeverity,
    waterTempC: s.waterTempC
  });

  const critFailAt = Math.min(99, Math.max(successPct + 20, 88));

  return {
    state: s,
    sea,
    bed,
    suit,
    floatAid,
    kitDens,
    effectiveCarriedKg: round1(effectiveCarriedKg),
    submergedKitKg: round1(submergedKitKg),
    netBuoyancyKg,
    netBuoyancyN,
    treadReserveKg,
    negativeBuoyancy,
    sinkingHard,
    swimSpeedMs,
    ferryAngleDeg,
    fordStabilityRatio,
    hydroForceN,
    holdForceN,
    sweepRiskPct,
    coldShockActive,
    coldShockSeverity: round2(coldShockSeverity),
    baseBreathHoldSec: round1(baseBreathHoldSec),
    effectiveBreathHoldSec,
    projectedTempAfterStep,
    coolingRateCPerMin,
    horizons,
    stepLabel,
    stepSpanM,
    expectedStepSec,
    expectedDriftPerStepM,
    successPct,
    critFailAt,
    compatBlocked,
    compatReason,
    verdict,
    verdictTone,
    aspirationPreview
  };
}

/**
 * Strip heavy armor/weapons/pack mid-crossing to restore positive buoyancy.
 */
export function ditchHeavyKitInWater(rawState) {
  const s = normalizeSwimmingState(rawState);
  s.kitDitched = true;
  s.carriedKg = Math.min(1.5, s.carriedKg);
  s.kitDensity = 'cloth_light';
  s.lastRollOutcome = {
    roll: null,
    outcome: 'kit_ditched',
    summary: 'Heavy armor, weapons & pack jettisoned (Carried → 1.5 kg). Buoyancy restored!'
  };
  return normalizeSwimmingState(s);
}

/**
 * Build Medical water-exposure payload for applyWaterExposureToCombatant().
 */
export function buildWaterExposureSpec(rawState, ev = null, { includeAspiration = false } = {}) {
  const s = normalizeSwimmingState(rawState);
  const evalObj = ev || evaluateSwimmingScenario(s);
  const aspirate = Boolean(includeAspiration || s.lastRollOutcome?.aspirated);
  const severeAsp = s.lastRollOutcome?.outcome === 'submerged_fail' || evalObj.sinkingHard || evalObj.projectedTempAfterStep <= 32.0;

  return {
    nextCoreTempC: s.currentCoreTempC,
    wetnessPct: evalObj.suit.wetOnExit,
    aerobicDrainPct: Math.min(75, Math.round(s.fatiguePct * 0.45 + evalObj.expectedStepSec * 0.08)),
    anaerobicDrainPct: Math.max(0, Math.round(100 - s.anaerobicPct)),
    coldShockAdrenaline: evalObj.coldShockActive ? Math.round(28 * evalObj.coldShockSeverity + 10) : 0,
    woundSpec: aspirate
      ? buildAspirationWoundSpec({
        waterName: s.waterName,
        severity: severeAsp ? 'severe' : 'moderate',
        waterTempC: s.waterTempC
      })
      : null
  };
}

/**
 * Resolve one d100 swimming / fording / submerged / immersion survival roll & advance live state.
 */
export function applySwimmingRoll(rawState, explicitRoll = null, rng = Math.random) {
  const prev = normalizeSwimmingState(rawState);
  const ev = evaluateSwimmingScenario(prev);

  const hasCustom = Number.isFinite(explicitRoll) && explicitRoll >= 1 && explicitRoll <= 100;
  const roll = hasCustom ? Math.round(explicitRoll) : (Math.floor(rng() * 100) + 1);

  const next = Object.assign({}, prev);
  next.attempts = prev.attempts + 1;
  next.d100Roll = roll;

  const isMoving = prev.mode !== 'immersion' || !prev.stayingStillHelp;
  const stepSec = Math.max(2, ev.expectedStepSec);
  const newCoreC = stepCoreTempInWater({
    coreTempC: prev.currentCoreTempC,
    waterTempC: prev.waterTempC,
    bodyMassKg: prev.bodyMassKg,
    exposureSuit: prev.exposureSuit,
    seaState: prev.seaState,
    moving: isMoving,
    stayingStillHelp: prev.stayingStillHelp,
    durationSec: stepSec
  });
  next.currentCoreTempC = newCoreC;
  next.elapsedSec = round1(prev.elapsedSec + stepSec);

  // Fatigue & anaerobic reserve cost
  const anaCost = prev.mode === 'submerged'
    ? clamp((stepSec / Math.max(4, ev.effectiveBreathHoldSec)) * 68, 12, 90)
    : ev.negativeBuoyancy
      ? clamp(16 + Math.abs(ev.netBuoyancyKg) * 2.2, 12, 65)
      : prev.stayingStillHelp ? 4 : 11;
  next.anaerobicPct = Math.round(clamp(prev.anaerobicPct - anaCost + (prev.stayingStillHelp && !ev.negativeBuoyancy ? 8 : 0), 0, 100));
  next.fatiguePct = Math.round(clamp(prev.fatiguePct + (prev.stayingStillHelp ? 3 : 8 + Math.max(0, -ev.netBuoyancyKg) * 1.1), 0, 100));

  let outcome = 'advance';
  let summary = '';
  let aspirated = false;

  if (prev.mode === 'immersion') {
    next.downstreamDriftM = round1(prev.downstreamDriftM + ev.expectedDriftPerStepM);
    if (roll <= ev.successPct && !ev.sinkingHard) {
      outcome = 'survived_interval';
      summary = `d100=${roll} (<= ${ev.successPct}%) → Held airway & buoyancy (+${Math.round(stepSec / 60)} min). Core temp ${newCoreC.toFixed(1)} °C.`;
    } else if (roll > ev.critFailAt || ev.sinkingHard) {
      outcome = 'submerged_fail';
      aspirated = true;
      next.spO2Pct = Math.max(58, prev.spO2Pct - 18);
      summary = `d100=${roll} (> ${ev.critFailAt}% CRIT) → Wave/Buoyancy Submersion! Aspirated cold water (SpO2 ~${next.spO2Pct}%, Core ${newCoreC.toFixed(1)} °C). Apply Exposure!`;
    } else {
      outcome = 'swallowed_water';
      aspirated = ev.coldShockActive || Math.random() < 0.45;
      next.spO2Pct = Math.max(76, prev.spO2Pct - 8);
      summary = `d100=${roll} (> ${ev.successPct}%) → Exhausting struggle; swallowed spray (Core ${newCoreC.toFixed(1)} °C, Anaerobic ${next.anaerobicPct}%).`;
    }
  } else if (prev.mode === 'submerged') {
    const breathExceeded = stepSec > ev.effectiveBreathHoldSec;
    if (roll <= ev.successPct && !breathExceeded) {
      next.progressM = prev.crossingWidthM;
      next.downstreamDriftM = round1(prev.downstreamDriftM + ev.expectedDriftPerStepM);
      outcome = 'crossed';
      summary = `d100=${roll} (<= ${ev.successPct}%) → Surfaced cleanly across ${prev.crossingWidthM} m (${stepSec}s vs ${ev.effectiveBreathHoldSec}s breath-hold)!`;
    } else {
      const ratioDone = clamp((ev.effectiveBreathHoldSec / Math.max(4, stepSec)) * (roll <= ev.successPct ? 0.92 : 0.65), 0.25, 0.95);
      next.progressM = round1(Math.min(prev.crossingWidthM, prev.progressM + (prev.crossingWidthM - prev.progressM) * ratioDone));
      next.spO2Pct = Math.max(54, prev.spO2Pct - (breathExceeded ? 24 : 14));
      aspirated = true;
      outcome = 'submerged_fail';
      summary = `d100=${roll} → Breath-Hold Hypoxia / Aspiration at ${next.progressM} / ${prev.crossingWidthM} m! (SpO2 ~${next.spO2Pct}%). Apply Exposure → Medical!`;
    }
  } else {
    // surface_swim or river_ford
    if (roll <= Math.max(5, Math.round(ev.successPct * 0.45))) {
      const bonusSpan = round1(ev.stepSpanM * 1.25);
      next.progressM = round1(Math.min(prev.crossingWidthM, prev.progressM + bonusSpan));
      next.downstreamDriftM = round1(prev.downstreamDriftM + ev.expectedDriftPerStepM * 0.75);
      outcome = next.progressM >= prev.crossingWidthM ? 'crossed' : 'advance';
      summary = next.progressM >= prev.crossingWidthM
        ? `d100=${roll} → Clean stroke / crossing completed (${prev.crossingWidthM} m, Drift ${next.downstreamDriftM} m, Core ${newCoreC.toFixed(1)} °C)!`
        : `d100=${roll} → Strong advance to ${next.progressM} / ${prev.crossingWidthM} m (Drift ${next.downstreamDriftM} m, Core ${newCoreC.toFixed(1)} °C).`;
    } else if (roll <= ev.successPct) {
      next.progressM = round1(Math.min(prev.crossingWidthM, prev.progressM + ev.stepSpanM));
      next.downstreamDriftM = round1(prev.downstreamDriftM + ev.expectedDriftPerStepM);
      outcome = next.progressM >= prev.crossingWidthM ? 'crossed' : 'advance';
      summary = next.progressM >= prev.crossingWidthM
        ? `d100=${roll} (<= ${ev.successPct}%) → Reached far bank (${prev.crossingWidthM} m, Drift ${next.downstreamDriftM} m, Core ${newCoreC.toFixed(1)} °C).`
        : `d100=${roll} (<= ${ev.successPct}%) → Made +${ev.stepSpanM} m to ${next.progressM} / ${prev.crossingWidthM} m (Drift ${next.downstreamDriftM} m).`;
    } else if (roll > ev.critFailAt || ev.sinkingHard) {
      aspirated = true;
      next.downstreamDriftM = round1(prev.downstreamDriftM + ev.expectedDriftPerStepM * 1.8 + prev.currentSpeedMs * 10);
      next.spO2Pct = Math.max(62, prev.spO2Pct - 16);
      outcome = 'submerged_fail';
      summary = `d100=${roll} (> ${ev.critFailAt}% CRIT) → ${prev.mode === 'river_ford' ? 'Swept off feet & dunked!' : 'Submerged / Aspirated water!'} Drift ${next.downstreamDriftM} m, SpO2 ~${next.spO2Pct}% — Apply Exposure!`;
    } else {
      const halfSpan = round1(ev.stepSpanM * 0.35);
      next.progressM = round1(Math.min(prev.crossingWidthM, prev.progressM + halfSpan));
      next.downstreamDriftM = round1(prev.downstreamDriftM + ev.expectedDriftPerStepM * 1.45);
      next.spO2Pct = Math.max(82, prev.spO2Pct - 5);
      outcome = 'swept_drift';
      summary = `d100=${roll} (> ${ev.successPct}%) → Swept downstream (+${round1(ev.expectedDriftPerStepM * 1.45)} m drift, Core ${newCoreC.toFixed(1)} °C).`;
    }
  }

  next.lastRollOutcome = {
    roll,
    outcome,
    aspirated,
    stepSec,
    nextCoreTempC: newCoreC,
    summary
  };

  return {
    nextState: normalizeSwimmingState(next),
    evaluation: evaluateSwimmingScenario(next)
  };
}
