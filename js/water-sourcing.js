/**
 * Standalone Water Sourcing, Hydrology Catchment, Altitude Boiling, Microfilter/Chemical
 * Purification & Hydration-Balance Solver (zero DOM).
 */

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

function round2(val) {
  return Math.round((Number(val) || 0) * 100) / 100;
}

export const WATER_SOURCE_PRESETS = {
  clear_stream: {
    key: 'clear_stream',
    label: 'Clear Mountain Stream / Spring',
    collectRateLPerHr: 120,
    defaultWaterTempC: 8,
    defaultTurbidity: 'clear',
    bioLoad: 22,
    viralRisk: 2,
    chemRisk: 0,
    saltPpm: 120,
    digSweatMult: 0.35,
    latentMeltKjKg: 0,
    effortKcalHr: 115
  },
  turbid_river: {
    key: 'turbid_river',
    label: 'Slow Turbid River / Stagnant Pond',
    collectRateLPerHr: 80,
    defaultWaterTempC: 17,
    defaultTurbidity: 'muddy',
    bioLoad: 62,
    viralRisk: 20,
    chemRisk: 10,
    saltPpm: 280,
    digSweatMult: 0.55,
    latentMeltKjKg: 0,
    effortKcalHr: 135
  },
  flood_runoff: {
    key: 'flood_runoff',
    label: 'Urban Flood / Storm Ditch Runoff (Viruses & Chem Risk)',
    collectRateLPerHr: 95,
    defaultWaterTempC: 15,
    defaultTurbidity: 'muddy',
    bioLoad: 80,
    viralRisk: 48,
    chemRisk: 38,
    saltPpm: 450,
    digSweatMult: 0.65,
    latentMeltKjKg: 0,
    effortKcalHr: 155
  },
  rain_tarp: {
    key: 'rain_tarp',
    label: 'Rainwater Tarp / Poncho Catchment',
    collectRateLPerHr: 1.0,
    defaultWaterTempC: 12,
    defaultTurbidity: 'clear',
    bioLoad: 6,
    viralRisk: 0,
    chemRisk: 0,
    saltPpm: 15,
    isRainCatchment: true,
    digSweatMult: 0.25,
    latentMeltKjKg: 0,
    effortKcalHr: 95
  },
  snow_ice: {
    key: 'snow_ice',
    label: 'Packed Snowbank / Glacial Ice Melt (+Fusion Fuel)',
    collectRateLPerHr: 14,
    defaultWaterTempC: 0,
    defaultTurbidity: 'clear',
    bioLoad: 12,
    viralRisk: 0,
    chemRisk: 0,
    saltPpm: 20,
    isSnowIce: true,
    digSweatMult: 0.75,
    latentMeltKjKg: 334,
    effortKcalHr: 210
  },
  solar_still: {
    key: 'solar_still',
    label: 'Desert Solar Still / Leaf Transpiration Bag',
    collectRateLPerHr: 0.045,
    defaultWaterTempC: 24,
    defaultTurbidity: 'clear',
    bioLoad: 1,
    viralRisk: 0,
    chemRisk: 0,
    saltPpm: 0,
    isDistilledSource: true,
    digSweatMult: 2.9,
    latentMeltKjKg: 0,
    effortKcalHr: 280
  },
  seep_well: {
    key: 'seep_well',
    label: 'Dry Stream Bed Gypsy Well / Muddy Seep',
    collectRateLPerHr: 1.6,
    defaultWaterTempC: 14,
    defaultTurbidity: 'silty',
    bioLoad: 48,
    viralRisk: 14,
    chemRisk: 6,
    saltPpm: 420,
    digSweatMult: 2.1,
    latentMeltKjKg: 0,
    effortKcalHr: 245
  },
  brackish_sea: {
    key: 'brackish_sea',
    label: 'Brackish Estuary / Seawater (35,000 ppm Salt!)',
    collectRateLPerHr: 120,
    defaultWaterTempC: 14,
    defaultTurbidity: 'silty',
    bioLoad: 42,
    viralRisk: 16,
    chemRisk: 4,
    saltPpm: 35000,
    isSaline: true,
    digSweatMult: 0.45,
    latentMeltKjKg: 0,
    effortKcalHr: 130
  }
};

export const WATER_TURBIDITY_PRESETS = {
  clear: { key: 'clear', label: 'Crystal Clear (< 5 NTU)', clogMult: 1.0, chemPenalty: 0, uvPenalty: 0 },
  silty: { key: 'silty', label: 'Cloudy / Tannin / Fine Silt (15–40 NTU)', clogMult: 0.55, chemPenalty: 12, uvPenalty: 28 },
  muddy: { key: 'muddy', label: 'Muddy / Heavy Sediment (100+ NTU)', clogMult: 0.18, chemPenalty: 28, uvPenalty: 75 }
};

export const WATER_PURIFY_METHODS = {
  raw_untreated: {
    key: 'raw_untreated',
    label: 'Drink Raw / Untreated (Zero Fuel, Pathogen Risk)',
    needsFire: false,
    removesBioPct: 0,
    removesVirusPct: 0,
    removesSalt: false,
    basePrepMin: 2,
    throughputLMin: 10
  },
  rolling_boil: {
    key: 'rolling_boil',
    label: 'Rolling Boil (Altitude Boil Temp, Kills Bio & Viruses)',
    needsFire: true,
    removesBioPct: 99,
    removesVirusPct: 99,
    removesSalt: false,
    basePrepMin: 12,
    throughputLMin: 0.25
  },
  microfilter: {
    key: 'microfilter',
    label: '0.1 µm Hollow-Fiber Microfilter (Fast, Misses Viruses)',
    needsFire: false,
    removesBioPct: 97,
    removesVirusPct: 12,
    removesSalt: false,
    basePrepMin: 4,
    throughputLMin: 1.1
  },
  chlorine_tabs: {
    key: 'chlorine_tabs',
    label: 'Chlorine Dioxide / Halazone Tablets (Dwell Time Required)',
    needsFire: false,
    removesBioPct: 92,
    removesVirusPct: 96,
    removesSalt: false,
    basePrepMin: 35,
    throughputLMin: 0.5
  },
  sodis_uv: {
    key: 'sodis_uv',
    label: 'SODIS Clear PET Bottle Solar UV (Needs Clear Water & Sun)',
    needsFire: false,
    removesBioPct: 88,
    removesVirusPct: 90,
    removesSalt: false,
    basePrepMin: 360,
    throughputLMin: 0.4
  },
  condenser_still: {
    key: 'condenser_still',
    label: 'Boil-Condenser Distillation Still (Removes Pathogens & Salt!)',
    needsFire: true,
    removesBioPct: 99.5,
    removesVirusPct: 99.5,
    removesSalt: true,
    basePrepMin: 35,
    throughputLMin: 0.05
  }
};

export const WATER_SUNLIGHT_PRESETS = {
  full_sun: { key: 'full_sun', label: 'Direct Bright Sunlight (Strong UV / Solar Drive)', sunMult: 1.0 },
  overcast: { key: 'overcast', label: 'Cloudy / Heavy Overcast (Weak UV, Slow Still)', sunMult: 0.42 },
  night_shade: { key: 'night_shade', label: 'Night / Dense Canopy Shade (Zero UV)', sunMult: 0.0 }
};

export const WATER_SCENARIO_PRESETS = {
  alpine_stream_boil: {
    key: 'alpine_stream_boil',
    label: 'High-Altitude Mountain Stream Boil (2,800 m Elevation)',
    sceneName: 'Alpine Ridge Melt Creek',
    notes: 'Cold 5 °C snowmelt stream at ~720 hPa boils at ~90.3 °C; hold rolling boil 3 min for high elevation.',
    source: 'clear_stream',
    turbidity: 'clear',
    method: 'rolling_boil',
    sunlight: 'full_sun',
    targetLitres: 2.0,
    waterTempC: 5,
    airTempC: 6,
    pressureHpa: 720,
    rainMmHr: 0,
    catchmentAreaM2: 3.0,
    dwellHours: 4.0,
    fireReady: true,
    preFilterCloth: false,
    freezeDamagedFilter: false
  },
  rain_tarp_squall: {
    key: 'rain_tarp_squall',
    label: 'Rainstorm Poncho / Tarp Collector (3 m² @ 8 mm/h)',
    sceneName: 'Ridge Rainwater Catchment',
    notes: 'Clean airborne catchment at 1 mm/m² = 1 L/h minus splash losses; quick chemical wipe or drink near-clean.',
    source: 'rain_tarp',
    turbidity: 'clear',
    method: 'chlorine_tabs',
    sunlight: 'overcast',
    targetLitres: 3.0,
    waterTempC: 11,
    airTempC: 12,
    pressureHpa: 996,
    rainMmHr: 8.0,
    catchmentAreaM2: 3.0,
    dwellHours: 0.5,
    fireReady: false,
    preFilterCloth: true,
    freezeDamagedFilter: false
  },
  winter_snow_melt: {
    key: 'winter_snow_melt',
    label: 'Winter Snowbank Melt & Boil (High Fuel Cost)',
    sceneName: 'Snowbound Pines Camp',
    notes: 'Requires 334 kJ/kg latent fusion just to melt snow to 0 °C liquid before heating; pack solid pot & tinder.',
    source: 'snow_ice',
    turbidity: 'clear',
    method: 'rolling_boil',
    sunlight: 'overcast',
    targetLitres: 2.0,
    waterTempC: 0,
    airTempC: -9,
    pressureHpa: 990,
    rainMmHr: 0,
    catchmentAreaM2: 2.0,
    dwellHours: 1.0,
    fireReady: true,
    preFilterCloth: false,
    freezeDamagedFilter: false
  },
  desert_solar_still: {
    key: 'desert_solar_still',
    label: 'Desert Pit Solar Still (Heat Sweat Tradeoff)',
    sceneName: 'Arid Canyon Solar Pit',
    notes: 'Clean distilled condensation, but digging pit in 36 °C heat spends more sweat than a short run yields.',
    source: 'solar_still',
    turbidity: 'clear',
    method: 'raw_untreated',
    sunlight: 'full_sun',
    targetLitres: 1.0,
    waterTempC: 26,
    airTempC: 36,
    pressureHpa: 1009,
    rainMmHr: 0,
    catchmentAreaM2: 1.2,
    dwellHours: 10.0,
    fireReady: false,
    preFilterCloth: false,
    freezeDamagedFilter: false
  },
  flood_filter_hazard: {
    key: 'flood_filter_hazard',
    label: 'Urban Floodwater + 0.1 µm Microfilter (Virus & Silt Trap)',
    sceneName: 'Flooded Street Ditch',
    notes: 'Hollow-fiber filters remove bacteria/protozoa cleanly yet clog rapidly in silt and pass tiny enteric viruses!',
    source: 'flood_runoff',
    turbidity: 'muddy',
    method: 'microfilter',
    sunlight: 'overcast',
    targetLitres: 2.0,
    waterTempC: 16,
    airTempC: 18,
    pressureHpa: 1002,
    rainMmHr: 2.0,
    catchmentAreaM2: 2.0,
    dwellHours: 1.0,
    fireReady: false,
    preFilterCloth: false,
    freezeDamagedFilter: false
  },
  coastal_desalination: {
    key: 'coastal_desalination',
    label: 'Brackish / Seawater Condenser Still (Removes Salt)',
    sceneName: 'Rocky Tidal Shoreline',
    notes: 'Boiling or filtering seawater concentrates salt (~35,000 ppm). Only distillation still extracts fresh water.',
    source: 'brackish_sea',
    turbidity: 'silty',
    method: 'condenser_still',
    sunlight: 'full_sun',
    targetLitres: 1.5,
    waterTempC: 14,
    airTempC: 16,
    pressureHpa: 1014,
    rainMmHr: 0,
    catchmentAreaM2: 2.0,
    dwellHours: 1.5,
    fireReady: true,
    preFilterCloth: true,
    freezeDamagedFilter: false
  }
};

export function createDefaultWaterSourcingState() {
  const p = WATER_SCENARIO_PRESETS.alpine_stream_boil;
  return {
    preset: p.key,
    sceneName: p.sceneName,
    notes: p.notes,
    source: p.source,
    turbidity: p.turbidity,
    method: p.method,
    sunlight: p.sunlight,
    targetLitres: p.targetLitres,
    waterTempC: p.waterTempC,
    airTempC: p.airTempC,
    pressureHpa: p.pressureHpa,
    rainMmHr: p.rainMmHr,
    catchmentAreaM2: p.catchmentAreaM2,
    dwellHours: p.dwellHours,
    fireReady: p.fireReady,
    preFilterCloth: p.preFilterCloth,
    freezeDamagedFilter: p.freezeDamagedFilter,
    scoutSkill: 6,
    coldHandsImpaired: false,
    hoursSpent: 0,
    totalPotableMl: 0,
    lastRollOutcome: null
  };
}

export function normalizeWaterSourcingState(raw) {
  const def = createDefaultWaterSourcingState();
  if (!raw || typeof raw !== 'object') return def;
  const num = (v, fb, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  return {
    preset: (raw.preset === 'custom' || WATER_SCENARIO_PRESETS[raw.preset]) ? raw.preset : def.preset,
    sceneName: String(raw.sceneName || def.sceneName).slice(0, 120),
    notes: String(raw.notes || ''),
    source: WATER_SOURCE_PRESETS[raw.source] ? raw.source : def.source,
    turbidity: WATER_TURBIDITY_PRESETS[raw.turbidity] ? raw.turbidity : def.turbidity,
    method: WATER_PURIFY_METHODS[raw.method] ? raw.method : def.method,
    sunlight: WATER_SUNLIGHT_PRESETS[raw.sunlight] ? raw.sunlight : def.sunlight,
    targetLitres: num(raw.targetLitres, def.targetLitres, 0.2, 20),
    waterTempC: num(raw.waterTempC, def.waterTempC, 0, 40),
    airTempC: num(raw.airTempC, def.airTempC, -45, 55),
    pressureHpa: num(raw.pressureHpa, def.pressureHpa, 480, 1080),
    rainMmHr: num(raw.rainMmHr, def.rainMmHr, 0, 80),
    catchmentAreaM2: num(raw.catchmentAreaM2, def.catchmentAreaM2, 0.2, 30),
    dwellHours: num(raw.dwellHours, def.dwellHours, 0.2, 48),
    fireReady: Boolean(raw.fireReady),
    preFilterCloth: Boolean(raw.preFilterCloth),
    freezeDamagedFilter: Boolean(raw.freezeDamagedFilter),
    scoutSkill: num(raw.scoutSkill, def.scoutSkill, 1, 10),
    coldHandsImpaired: Boolean(raw.coldHandsImpaired),
    hoursSpent: Math.max(0, round1(Number(raw.hoursSpent) || 0)),
    totalPotableMl: Math.max(0, Math.round(Number(raw.totalPotableMl) || 0)),
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

export function evaluateWaterSourcingScenario(rawState) {
  const st = normalizeWaterSourcingState(rawState);
  const src = WATER_SOURCE_PRESETS[st.source];
  const turb = WATER_TURBIDITY_PRESETS[st.turbidity];
  const meth = WATER_PURIFY_METHODS[st.method];
  const sun = WATER_SUNLIGHT_PRESETS[st.sunlight];

  // 1. Altitude Boiling Point from barometric pressure
  const boilTempC = round1(100 + 28.5 * Math.log(clamp(st.pressureHpa, 450, 1080) / 1013.25));
  const highAltitudeHoldMin = boilTempC < 95 ? 3 : 1;

  // 2. Collection / Catchment Yield & Sweat Balance
  let availableYieldL = st.targetLitres;
  let collectHours = 0.25;
  let blockedReason = '';

  if (src.isRainCatchment) {
    if (st.rainMmHr <= 0.1) {
      availableYieldL = 0;
      blockedReason = 'No active rainfall (Rain mm/h <= 0.1) for tarp catchment.';
    } else {
      const rateLHr = st.rainMmHr * st.catchmentAreaM2 * 0.88;
      collectHours = clamp(st.targetLitres / Math.max(0.1, rateLHr), 0.1, st.dwellHours);
      availableYieldL = round2(Math.min(st.targetLitres, rateLHr * st.dwellHours));
    }
  } else if (src.key === 'solar_still') {
    const tempDrive = clamp((st.airTempC + 5) / 28, 0.2, 1.5);
    const rateLHr = src.collectRateLPerHr * Math.max(0.15, sun.sunMult) * tempDrive * clamp(st.catchmentAreaM2 / 1.2, 0.5, 2.5);
    if (sun.sunMult === 0 && st.airTempC < 12) {
      availableYieldL = 0;
      blockedReason = 'Solar still requires sunlight/soil warmth (> 12 °C) to evaporate condensation.';
    } else {
      collectHours = st.dwellHours;
      availableYieldL = round2(Math.min(st.targetLitres, rateLHr * st.dwellHours));
    }
  } else if (src.key === 'seep_well') {
    collectHours = round1(clamp(st.targetLitres / src.collectRateLPerHr, 0.3, Math.max(0.5, st.dwellHours)));
    availableYieldL = round2(Math.min(st.targetLitres, src.collectRateLPerHr * collectHours));
  } else {
    collectHours = round1(clamp((st.targetLitres * 60) / Math.max(2, src.collectRateLPerHr), 0.05, 1.2));
  }

  // Purification Blockers
  if (!blockedReason && meth.needsFire && !st.fireReady) {
    blockedReason = `${meth.label.split(' (')[0]} requires a lit stove or campfire (check Fire / Stove Active).`;
  } else if (!blockedReason && meth.key === 'sodis_uv') {
    if (sun.sunMult === 0) blockedReason = 'SODIS Solar UV cannot sterilize in darkness or dense jungle shade.';
    else if (st.turbidity === 'muddy' && !st.preFilterCloth) blockedReason = 'SODIS Solar UV fails in opaque muddy water — pre-filter with cloth/settling first.';
  } else if (!blockedReason && src.isSaline && !meth.removesSalt) {
    blockedReason = 'SALINITY BLOCK (35,000 ppm): Boiling, microfilters & chlorine DO NOT remove salt! Only Condenser Distillation removes salt.';
  }

  // 3. Fuel & Prep Time Physics (Sensible Heat + Latent Fusion for Snow/Ice)
  const batchL = Math.max(0, availableYieldL);
  const activeWorkHours = src.key === 'solar_still' ? 0.85 : src.key === 'seep_well' ? 0.65 : collectHours;
  const sweatHeatMult = clamp(1 + Math.max(0, st.airTempC - 20) * 0.06, 0.6, 2.4);
  const sweatSpentMl = Math.round(activeWorkHours * 380 * src.digSweatMult * sweatHeatMult);
  const kcalBurned = Math.round(activeWorkHours * src.effortKcalHr);

  let fuelWoodKg = 0;
  let prepMin = meth.basePrepMin;
  if (meth.needsFire && batchL > 0) {
    const deltaT = Math.max(5, boilTempC - st.waterTempC);
    const latentMult = src.isSnowIce ? 1.85 : 1.0;
    const distillMult = meth.key === 'condenser_still' ? 3.2 : 1.0;
    // Open camp boil (~12% thermal transfer efficiency of ~16,000 kJ/kg dry wood)
    const thermalKj = batchL * (src.latentMeltKjKg + 4.184 * deltaT) * distillMult;
    fuelWoodKg = round2(Math.max(0.25, (thermalKj / 1920) * latentMult));
    prepMin = Math.round(meth.basePrepMin + batchL / Math.max(0.03, meth.throughputLMin) + (src.isSnowIce ? 14 : 0) + (boilTempC < 95 ? highAltitudeHoldMin : 0));
  } else if (batchL > 0) {
    const effectiveFlow = meth.key === 'microfilter'
      ? meth.throughputLMin * (st.preFilterCloth ? Math.min(1, turb.clogMult + 0.42) : turb.clogMult)
      : meth.throughputLMin;
    const uvSlowMult = (meth.key === 'sodis_uv' && sun.sunMult < 1) ? 2.2 : 1.0;
    prepMin = Math.round((meth.basePrepMin * uvSlowMult) + (batchL / Math.max(0.04, effectiveFlow)));
  }

  // 4. Residual Biological, Viral, Chemical & Freeze-Crack Hazards
  const preSettledMult = st.preFilterCloth ? 0.42 : 1.0;
  const coldHandsPen = st.coldHandsImpaired ? 8 : 0;

  let bioPassPct = 100 - src.bioLoad;
  if (meth.key !== 'raw_untreated') {
    const effectiveBioKill = meth.key === 'microfilter' && st.freezeDamagedFilter
      ? 22 // Cracked hollow fibers leak bacteria & Giardia!
      : meth.key === 'chlorine_tabs'
        ? clamp(meth.removesBioPct - (st.waterTempC < 8 ? 16 : 0) - Math.round(turb.chemPenalty * preSettledMult), 35, 97)
        : meth.key === 'sodis_uv'
          ? clamp(meth.removesBioPct - Math.round(turb.uvPenalty * preSettledMult) - (sun.sunMult < 1 ? 22 : 0), 15, 94)
          : meth.removesBioPct;
    const skillFloor = clamp(0.85 + st.scoutSkill * 0.02, 0.85, 1.04);
    bioPassPct = clamp(100 - src.bioLoad * (1 - (effectiveBioKill / 100) * skillFloor), 5, 99.8);
  }

  // Separate Viral Load check (0.1 micron filter misses 20–100nm viruses!)
  let viralClearPct = 100 - src.viralRisk;
  if (meth.key !== 'raw_untreated') {
    viralClearPct = clamp(100 - src.viralRisk * (1 - meth.removesVirusPct / 100), 20, 99.8);
  }

  // Dissolved Chemical / Runoff Risk (Boiling/Microfilter cannot remove urban chemicals!)
  const chemReduction = meth.key === 'condenser_still' ? 0.90 : st.preFilterCloth ? 0.20 : 0.0;
  const chemSafePct = clamp(100 - src.chemRisk * (1 - chemReduction), 25, 100);

  // Filter clog chance
  const clogRiskPct = (meth.key === 'microfilter' && st.turbidity !== 'clear' && !st.preFilterCloth)
    ? (st.turbidity === 'muddy' ? 58 : 22)
    : 0;

  const overallSafePct = blockedReason ? 0 : Math.round(clamp((bioPassPct * viralClearPct * chemSafePct) / 10000 - coldHandsPen * 0.5, 4, 99));
  const yieldMl = Math.round(batchL * 1000);
  const netHydrationGainMl = yieldMl - sweatSpentMl;

  let warningNote = 'Clean collection & purification compatibility.';
  if (blockedReason) warningNote = blockedReason;
  else if (meth.key === 'microfilter' && st.freezeDamagedFilter) warningNote = 'FREEZE-CRACKED FILTER: Ice expanded hollow fibers — bacteria/Giardia passing through!';
  else if (meth.key === 'microfilter' && src.viralRisk >= 20) warningNote = `VIRAL RISK: 0.1 µm microfilter lets tiny viruses pass (~${Math.round(100 - viralClearPct)}% viral risk) — boil or treat with ClO2!`;
  else if (clogRiskPct >= 20) warningNote = `FILTER CLOG RISK (${clogRiskPct}%): High silt turbidity clogs filter quickly — pre-settle via cloth!`;
  else if (src.chemRisk >= 20 && !meth.removesSalt) warningNote = 'CHEMICAL RUNOFF RISK: Urban fuel/pesticide runoff survives boiling & microfilters.';
  else if (meth.key === 'chlorine_tabs' && st.waterTempC < 8) warningNote = 'COLD CRYPTOSPORIDIUM DELAY: Water < 8 °C slows chlorine dioxide — allow 60–120 min dwell.';
  else if (netHydrationGainMl < 0 && yieldMl > 0) warningNote = `NET DEHYDRATION TRAP: Digging/hauling sweats ~${sweatSpentMl} mL vs ${yieldMl} mL gained (${netHydrationGainMl} mL net)!`;
  else if (src.isSnowIce && meth.key === 'raw_untreated') warningNote = 'HYPOTHERMIA WARNING: Eating unmelted snow chills coreTempC and burns body calories!';

  let verdictLabel = 'Drinkable Batch';
  if (blockedReason) verdictLabel = 'Method / Source Blocked';
  else if (overallSafePct < 45) verdictLabel = 'High Pathogen / Toxin Hazard';
  else if (netHydrationGainMl < 0) verdictLabel = 'Negative Net Hydration';
  else if (clogRiskPct >= 45) verdictLabel = 'Heavy Filter Clog Risk';
  else if (overallSafePct >= 88) verdictLabel = 'Potable Clean Water';

  return {
    state: st,
    boilTempC,
    highAltitudeHoldMin,
    yieldMl,
    sweatSpentMl,
    netHydrationGainMl,
    kcalBurned,
    fuelWoodKg,
    prepMin,
    overallSafePct,
    bioPassPct: round1(bioPassPct),
    viralClearPct: round1(viralClearPct),
    chemSafePct: round1(chemSafePct),
    clogRiskPct,
    blockedReason,
    warningNote,
    verdictLabel
  };
}

export function applyWaterSourcingRoll(prevState, rollInput = null) {
  const st = normalizeWaterSourcingState(prevState);
  const ev = evaluateWaterSourcingScenario(st);

  if (ev.blockedReason || ev.yieldMl <= 0) {
    const next = Object.assign({}, st, {
      lastRollOutcome: {
        roll: 0,
        success: false,
        summary: ev.blockedReason || 'Zero liquid water collected under current weather/site constraints.'
      }
    });
    return { state: normalizeWaterSourcingState(next), evalRes: ev };
  }

  const roll = Number.isFinite(Number(rollInput)) && Number(rollInput) >= 1 && Number(rollInput) <= 100
    ? Math.round(Number(rollInput))
    : Math.floor(Math.random() * 100) + 1;

  const next = Object.assign({}, st, {
    hoursSpent: round1(st.hoursSpent + ev.prepMin / 60)
  });

  let summary = '';
  let success = false;
  if (roll <= ev.overallSafePct) {
    success = true;
    next.totalPotableMl += ev.yieldMl;
    summary = `Rolled ${roll} <= ${ev.overallSafePct}%: SAFE POTABLE (+${ev.yieldMl} mL water ready for Metabolism & Climate; net ${ev.netHydrationGainMl >= 0 ? '+' : ''}${ev.netHydrationGainMl} mL after ${ev.sweatSpentMl} mL sweat).`;
  } else {
    summary = ev.clogRiskPct >= 40
      ? `Rolled ${roll} > ${ev.overallSafePct}%: Filter fouled mid-batch OR breakthrough pathogen risk (${ev.warningNote}).`
      : `Rolled ${roll} > ${ev.overallSafePct}%: UNSAFE / CONTAMINATED BATCH (${ev.warningNote}) — drinking triggers severe GI fluid loss risk!`;
  }

  next.lastRollOutcome = { roll, success, summary };
  const norm = normalizeWaterSourcingState(next);
  return { state: norm, evalRes: evaluateWaterSourcingScenario(norm) };
}
