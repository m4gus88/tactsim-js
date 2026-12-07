/**
 * Standalone Wilderness Gathering, Botanical Identification & Food Preservation Solver (zero DOM).
 * Evaluates seasonal/biome plant harvest kcal/h vs digging/shelling burn, lookalike toxicity & leaching gates,
 * plus drying, cold-smoking, salting & snow-cache shrinkage, salt/fire needs, mold loss & shelf-life.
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

export const GATHER_ACTIVITY_MODES = {
  forage_gather: { key: 'forage_gather', label: 'Wild Foraging, Digging & Botanical ID' },
  preserve_food: { key: 'preserve_food', label: 'Food Preservation (Dry / Smoke / Salt / Cache)' }
};

export const GATHER_BIOME_PRESETS = {
  deciduous_forest: {
    key: 'deciduous_forest',
    label: 'Temperate Deciduous Forest / Edge',
    richnessBySeason: { spring: 1.05, summer: 1.15, autumn: 1.30, winter: 0.42 },
    cropBonus: { greens_herbs: 8, berries_fruit: 6, tubers_roots: 4, mushrooms: 12, acorns_nuts: 16, bark_lichen: 0 }
  },
  riparian_marsh: {
    key: 'riparian_marsh',
    label: 'Riparian Creek Bank & Cattail Marsh',
    richnessBySeason: { spring: 1.25, summer: 1.20, autumn: 1.15, winter: 0.55 },
    cropBonus: { greens_herbs: 14, berries_fruit: 4, tubers_roots: 18, mushrooms: 4, acorns_nuts: -8, bark_lichen: -4 }
  },
  conifer_taiga: {
    key: 'conifer_taiga',
    label: 'Boreal Conifer Taiga / Mountain Pine',
    richnessBySeason: { spring: 0.72, summer: 1.08, autumn: 1.00, winter: 0.48 },
    cropBonus: { greens_herbs: -4, berries_fruit: 14, tubers_roots: -6, mushrooms: 14, acorns_nuts: -4, bark_lichen: 18 }
  },
  arid_scrub: {
    key: 'arid_scrub',
    label: 'Semi-Arid Scrubland / Canyon Arroyo',
    richnessBySeason: { spring: 0.80, summer: 0.55, autumn: 0.78, winter: 0.35 },
    cropBonus: { greens_herbs: -8, berries_fruit: -4, tubers_roots: 6, mushrooms: -26, acorns_nuts: 8, bark_lichen: -14 }
  },
  alpine_tundra: {
    key: 'alpine_tundra',
    label: 'Sub-Alpine Meadow & Lichen Tundra',
    richnessBySeason: { spring: 0.50, summer: 0.85, autumn: 0.65, winter: 0.22 },
    cropBonus: { greens_herbs: -10, berries_fruit: 10, tubers_roots: -10, mushrooms: -12, acorns_nuts: -28, bark_lichen: 16 }
  }
};

export const GATHER_SEASON_PRESETS = {
  spring: { key: 'spring', label: 'Spring Thaw (Shoots, Sap & High Lookalike Risk)', modPct: 6, idRiskAdd: 8, kcalDensityMult: 0.90 },
  summer: { key: 'summer', label: 'Summer Peak (Berries, High Hydration, Fast Rot)', modPct: 12, idRiskAdd: 3, kcalDensityMult: 1.00 },
  autumn: { key: 'autumn', label: 'Autumn Harvest (Mast Nuts, Mature Tubers, Fungi)', modPct: 16, idRiskAdd: 0, kcalDensityMult: 1.15 },
  winter: { key: 'winter', label: 'Winter Freeze (Frozen Ground, Emergency Bark/Lichen)', modPct: -26, idRiskAdd: -4, kcalDensityMult: 0.72 }
};

export const GATHER_CROP_PRESETS = {
  greens_herbs: {
    key: 'greens_herbs',
    label: 'Wild Greens, Shoots & Herbs (~220 kcal/kg, 88% H2O)',
    baseRateKgHr: 0.62,
    kcalPerKg: 220,
    waterFrac: 0.88,
    effortKcalHr: 195,
    lookalikeToxicPct: 28,
    toxinClass: 'Water Hemlock / Monkshood Lookalike (Severe Neurotoxin)',
    needsDigging: false,
    needsLeaching: false,
    needsBoil: false,
    prepHoursPerKg: 0.25,
    prepNote: 'Verify stem hair/smell cleanly; avoid hollow purple-spotted carrot umbels.'
  },
  berries_fruit: {
    key: 'berries_fruit',
    label: 'Wild Berries, Rosehips & Tree Fruit (~480 kcal/kg, 84% H2O)',
    baseRateKgHr: 0.85,
    kcalPerKg: 480,
    waterFrac: 0.84,
    effortKcalHr: 185,
    lookalikeToxicPct: 12,
    toxinClass: 'Belladonna / Baneberry Lookalike (Cardio/GI Toxin)',
    needsDigging: false,
    needsLeaching: false,
    needsBoil: false,
    prepHoursPerKg: 0.15,
    prepNote: 'Reject white/waxy clusters & odd almond odors unless positively keyed.'
  },
  tubers_roots: {
    key: 'tubers_roots',
    label: 'Cattail Rhizomes, Burdock & Starch Roots (~1,050 kcal/kg)',
    baseRateKgHr: 0.95,
    kcalPerKg: 1050,
    waterFrac: 0.72,
    effortKcalHr: 295,
    lookalikeToxicPct: 16,
    toxinClass: 'Water-Hemlock Chambered Root (Fatal Convulsant)',
    needsDigging: true,
    needsLeaching: false,
    needsBoil: true,
    prepHoursPerKg: 0.55,
    prepNote: 'Wash mud, check solid vs chambered pith; roast/boil starches thoroughly.'
  },
  mushrooms: {
    key: 'mushrooms',
    label: 'Wild Edible Mushrooms (~340 kcal/kg, High Amatoxin Risk)',
    baseRateKgHr: 0.55,
    kcalPerKg: 340,
    waterFrac: 0.89,
    effortKcalHr: 190,
    lookalikeToxicPct: 36,
    toxinClass: 'Destroying Angel / Galerina Amatoxin (Delayed Liver Failure)',
    needsDigging: false,
    needsLeaching: false,
    needsBoil: true,
    prepHoursPerKg: 0.35,
    prepNote: 'Never guess white-gilled volva mushrooms; slice & cook cleanly.'
  },
  acorns_nuts: {
    key: 'acorns_nuts',
    label: 'Shelled Acorns, Hazelnuts & Pine Mast (~3,850 kcal/kg)',
    baseRateKgHr: 0.58,
    kcalPerKg: 3850,
    waterFrac: 0.14,
    effortKcalHr: 240,
    lookalikeToxicPct: 2,
    toxinClass: 'Unleached Acorn Tannic Acid (Severe Gastritis)',
    needsDigging: false,
    needsLeaching: true,
    needsBoil: false,
    prepHoursPerKg: 1.10,
    prepNote: 'Shelling + cold/hot water tannin leaching (+2.0h) required for oaks.'
  },
  bark_lichen: {
    key: 'bark_lichen',
    label: 'Emergency Pine Inner Cambium Bark & Lichen (~900 kcal/kg)',
    baseRateKgHr: 0.70,
    kcalPerKg: 900,
    waterFrac: 0.42,
    effortKcalHr: 265,
    lookalikeToxicPct: 3,
    toxinClass: 'Unboiled Wolf-Lichen / Usnic Acid Nausea',
    needsDigging: false,
    needsLeaching: false,
    needsBoil: true,
    prepHoursPerKg: 0.80,
    prepNote: 'Strip outer bark cleanly to thin pale phloem; double-boil lichens.'
  }
};

export const GATHER_LIGHT_PRESETS = {
  daylight: { key: 'daylight', label: 'Full Daylight (Clear Botanical Detail)', yieldMod: 0, idPenalty: 0 },
  overcast: { key: 'overcast', label: 'Dim Canopy / Heavy Overcast (-4% Yield, -3% ID)', yieldMod: -4, idPenalty: 3 },
  twilight: { key: 'twilight', label: 'Dusk / Twilight / Poor Light (-18% Yield, -22% ID Risk!)', yieldMod: -18, idPenalty: 22 }
};

export const PRESERVE_METHOD_PRESETS = {
  sun_air_dry: {
    key: 'sun_air_dry',
    label: 'Sun / Wind Air-Drying Rack (Jerky / Slices)',
    heatBonus: 0,
    saltFrac: 0,
    requiresFire: false,
    maxSafeRhPct: 68,
    shelfMult: 1.0,
    retainsWetWeight: false,
    prepEffortKcalHr: 170
  },
  cold_smoke: {
    key: 'cold_smoke',
    label: 'Smoldering Hardwood Cold-Smoke Rack',
    heatBonus: 24,
    saltFrac: 0.02,
    requiresFire: true,
    maxSafeRhPct: 86,
    shelfMult: 1.45,
    retainsWetWeight: false,
    prepEffortKcalHr: 215
  },
  dry_salt_cure: {
    key: 'dry_salt_cure',
    label: 'Heavy Dry-Salt Pack Curing (~12% Salt Mass)',
    heatBonus: 12,
    saltFrac: 0.12,
    requiresFire: false,
    maxSafeRhPct: 88,
    shelfMult: 1.85,
    retainsWetWeight: false,
    prepEffortKcalHr: 185
  },
  wet_brine: {
    key: 'wet_brine',
    label: 'Pickling / Saturated Salt Brine Keg (~15% Salt)',
    heatBonus: 8,
    saltFrac: 0.15,
    requiresFire: false,
    maxSafeRhPct: 100,
    shelfMult: 1.30,
    retainsWetWeight: true,
    prepEffortKcalHr: 175
  },
  snow_stream_cache: {
    key: 'snow_stream_cache',
    label: 'Snowbank / <= 5 °C Cold Stream Cache',
    heatBonus: 0,
    saltFrac: 0,
    requiresFire: false,
    maxSafeTempC: 5.5,
    maxSafeRhPct: 100,
    shelfMult: 0.65,
    retainsWetWeight: true,
    prepEffortKcalHr: 230
  }
};

export const PRESERVE_STOCK_PRESETS = {
  lean_meat: {
    key: 'lean_meat',
    label: 'Lean Wild Meat / Venison / Rabbit (~1,450 kcal/kg)',
    kcalPerKgRaw: 1450,
    waterFracRaw: 0.72,
    fatFrac: 0.03,
    driesToFrac: 0.36,
    baseShelfDays: 42,
    rancidSens: 0.40
  },
  fatty_fish: {
    key: 'fatty_fish',
    label: 'Fatty Fish / Salmon / Boar Belly (~1,950 kcal/kg, Rancid-Prone)',
    kcalPerKgRaw: 1950,
    waterFracRaw: 0.66,
    fatFrac: 0.14,
    driesToFrac: 0.46,
    baseShelfDays: 18,
    rancidSens: 1.55
  },
  mushrooms_veg: {
    key: 'mushrooms_veg',
    label: 'Wild Mushrooms / Sliced Herbs (~340 kcal/kg, 88% Water)',
    kcalPerKgRaw: 340,
    waterFracRaw: 0.88,
    fatFrac: 0.01,
    driesToFrac: 0.16,
    baseShelfDays: 150,
    rancidSens: 0.15
  },
  berries_fruit: {
    key: 'berries_fruit',
    label: 'Berries / Sliced Fruit Leather (~480 kcal/kg)',
    kcalPerKgRaw: 480,
    waterFracRaw: 0.84,
    fatFrac: 0.01,
    driesToFrac: 0.24,
    baseShelfDays: 95,
    rancidSens: 0.25
  },
  roots_nuts: {
    key: 'roots_nuts',
    label: 'Leached Acorn Meal / Peeled Roots (~1,650 kcal/kg)',
    kcalPerKgRaw: 1650,
    waterFracRaw: 0.50,
    fatFrac: 0.20,
    driesToFrac: 0.55,
    baseShelfDays: 75,
    rancidSens: 0.85
  }
};

export const GATHER_SCENARIO_PRESETS = {
  autumn_acorns: {
    key: 'autumn_acorns',
    label: 'Autumn Oak Mast & Burdock Foraging (True Calorie Surplus)',
    sceneName: 'Oak Ridge Autumn Mast Patch',
    notes: 'Abundant acorn crop & late starch roots; remember +2.0h tannin leaching prep.',
    mode: 'forage_gather',
    biome: 'deciduous_forest',
    season: 'autumn',
    crop: 'acorns_nuts',
    light: 'daylight',
    forageHours: 3.0,
    hasFieldGuide: false,
    hasDiggingTool: true,
    willDetoxCook: true,
    airTempC: 11,
    humidityPct: 62,
    windSpeedMs: 2.5,
    preserveMethod: 'sun_air_dry',
    preserveStock: 'roots_nuts',
    rawBatchKg: 4.0,
    fireTended: true,
    flyMeshScreen: false
  },
  spring_greens_id: {
    key: 'spring_greens_id',
    label: 'Spring Marsh Greens & Hemlock Lookalike Check',
    sceneName: 'Floodplain Creek Shoots',
    notes: 'Low-calorie hydrating greens near water; water-hemlock carrot lookalikes require careful ID.',
    mode: 'forage_gather',
    biome: 'riparian_marsh',
    season: 'spring',
    crop: 'greens_herbs',
    light: 'daylight',
    forageHours: 2.0,
    hasFieldGuide: false,
    hasDiggingTool: false,
    willDetoxCook: true,
    airTempC: 12,
    humidityPct: 72,
    windSpeedMs: 2.0,
    preserveMethod: 'sun_air_dry',
    preserveStock: 'mushrooms_veg',
    rawBatchKg: 2.0,
    fireTended: false,
    flyMeshScreen: false
  },
  summer_berries: {
    key: 'summer_berries',
    label: 'Summer Taiga Berry Edge (Hydration & Vitamin C)',
    sceneName: 'Sunlit Conifer Clearing',
    notes: 'Sweet late-summer berries yield modest calories + crisp fluid hydration.',
    mode: 'forage_gather',
    biome: 'conifer_taiga',
    season: 'summer',
    crop: 'berries_fruit',
    light: 'daylight',
    forageHours: 2.5,
    hasFieldGuide: true,
    hasDiggingTool: false,
    willDetoxCook: false,
    airTempC: 21,
    humidityPct: 58,
    windSpeedMs: 3.0,
    preserveMethod: 'sun_air_dry',
    preserveStock: 'berries_fruit',
    rawBatchKg: 3.0,
    fireTended: false,
    flyMeshScreen: true
  },
  winter_emergency_bark: {
    key: 'winter_emergency_bark',
    label: 'Winter Freeze Emergency Pine Cambium & Lichen',
    sceneName: 'Snowbound Spruce Stand',
    notes: 'Frozen ground blocks digging; thin cambium strips & boiled rock lichen keep starvation at bay.',
    mode: 'forage_gather',
    biome: 'conifer_taiga',
    season: 'winter',
    crop: 'bark_lichen',
    light: 'overcast',
    forageHours: 2.5,
    hasFieldGuide: false,
    hasDiggingTool: true,
    willDetoxCook: true,
    airTempC: -8,
    humidityPct: 55,
    windSpeedMs: 4.0,
    preserveMethod: 'snow_stream_cache',
    preserveStock: 'lean_meat',
    rawBatchKg: 5.0,
    fireTended: false,
    flyMeshScreen: false
  },
  smoke_venison_rack: {
    key: 'smoke_venison_rack',
    label: 'Preserve: Cold-Smoke 5 kg Venison into Lightweight Jerky',
    sceneName: 'Hardwood Camp Smoke Rack',
    notes: 'Shrinks 5.0 kg wet meat down to ~1.8 kg durable trail jerky for pack encumbrance savings.',
    mode: 'preserve_food',
    biome: 'deciduous_forest',
    season: 'autumn',
    crop: 'acorns_nuts',
    light: 'daylight',
    forageHours: 3.0,
    hasFieldGuide: false,
    hasDiggingTool: false,
    willDetoxCook: true,
    airTempC: 10,
    humidityPct: 74,
    windSpeedMs: 2.5,
    preserveMethod: 'cold_smoke',
    preserveStock: 'lean_meat',
    rawBatchKg: 5.0,
    fireTended: true,
    flyMeshScreen: true
  },
  humid_salmon_salt: {
    key: 'humid_salmon_salt',
    label: 'Preserve: Dry-Salt Cure 4 kg Fatty Salmon in Damp Weather',
    sceneName: 'Damp Riverbank Curing Box',
    notes: 'High fat & humid air spoil air-dried fish quickly; heavy dry-salt prevents mold & rancidity.',
    mode: 'preserve_food',
    biome: 'riparian_marsh',
    season: 'summer',
    crop: 'tubers_roots',
    light: 'overcast',
    forageHours: 2.5,
    hasFieldGuide: false,
    hasDiggingTool: false,
    willDetoxCook: true,
    airTempC: 17,
    humidityPct: 82,
    windSpeedMs: 1.8,
    preserveMethod: 'dry_salt_cure',
    preserveStock: 'fatty_fish',
    rawBatchKg: 4.0,
    fireTended: false,
    flyMeshScreen: true
  }
};

export function createDefaultGatheringState() {
  const p = GATHER_SCENARIO_PRESETS.autumn_acorns;
  return {
    preset: p.key,
    sceneName: p.sceneName,
    notes: p.notes,
    mode: p.mode,
    biome: p.biome,
    season: p.season,
    crop: p.crop,
    light: p.light,
    forageHours: p.forageHours,
    hasFieldGuide: p.hasFieldGuide,
    hasDiggingTool: p.hasDiggingTool,
    willDetoxCook: p.willDetoxCook,
    airTempC: p.airTempC,
    humidityPct: p.humidityPct,
    windSpeedMs: p.windSpeedMs,
    preserveMethod: p.preserveMethod,
    preserveStock: p.preserveStock,
    rawBatchKg: p.rawBatchKg,
    fireTended: p.fireTended,
    flyMeshScreen: p.flyMeshScreen,
    foragerSkill: 6,
    coldHandsImpaired: false,
    hoursSpent: 0,
    totalPackKg: 0,
    totalHarvestKcal: 0,
    lastRollOutcome: null
  };
}

export function normalizeGatheringState(raw) {
  const def = createDefaultGatheringState();
  if (!raw || typeof raw !== 'object') return def;
  const num = (v, fb, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  return {
    preset: (raw.preset === 'custom' || GATHER_SCENARIO_PRESETS[raw.preset]) ? raw.preset : def.preset,
    sceneName: String(raw.sceneName || def.sceneName).slice(0, 120),
    notes: String(raw.notes || ''),
    mode: GATHER_ACTIVITY_MODES[raw.mode] ? raw.mode : def.mode,
    biome: GATHER_BIOME_PRESETS[raw.biome] ? raw.biome : def.biome,
    season: GATHER_SEASON_PRESETS[raw.season] ? raw.season : def.season,
    crop: GATHER_CROP_PRESETS[raw.crop] ? raw.crop : def.crop,
    light: GATHER_LIGHT_PRESETS[raw.light] ? raw.light : def.light,
    forageHours: num(raw.forageHours, def.forageHours, 0.5, 16),
    hasFieldGuide: Boolean(raw.hasFieldGuide),
    hasDiggingTool: Boolean(raw.hasDiggingTool),
    willDetoxCook: raw.willDetoxCook !== false,
    airTempC: num(raw.airTempC, def.airTempC, -45, 50),
    humidityPct: num(raw.humidityPct, def.humidityPct, 5, 100),
    windSpeedMs: num(raw.windSpeedMs, def.windSpeedMs, 0, 35),
    preserveMethod: PRESERVE_METHOD_PRESETS[raw.preserveMethod] ? raw.preserveMethod : def.preserveMethod,
    preserveStock: PRESERVE_STOCK_PRESETS[raw.preserveStock] ? raw.preserveStock : def.preserveStock,
    rawBatchKg: num(raw.rawBatchKg, def.rawBatchKg, 0.2, 50),
    fireTended: Boolean(raw.fireTended),
    flyMeshScreen: Boolean(raw.flyMeshScreen),
    foragerSkill: num(raw.foragerSkill, def.foragerSkill, 1, 10),
    coldHandsImpaired: Boolean(raw.coldHandsImpaired),
    hoursSpent: Math.max(0, round1(Number(raw.hoursSpent) || 0)),
    totalPackKg: Math.max(0, round1(Number(raw.totalPackKg) || 0)),
    totalHarvestKcal: Math.max(0, Math.round(Number(raw.totalHarvestKcal) || 0)),
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

export function evaluateGatheringScenario(rawState) {
  const st = normalizeGatheringState(rawState);
  const bSpec = GATHER_BIOME_PRESETS[st.biome];
  const sSpec = GATHER_SEASON_PRESETS[st.season];
  const cSpec = GATHER_CROP_PRESETS[st.crop];
  const lSpec = GATHER_LIGHT_PRESETS[st.light];
  const pmSpec = PRESERVE_METHOD_PRESETS[st.preserveMethod];
  const psSpec = PRESERVE_STOCK_PRESETS[st.preserveStock];

  // --- MODE A: FIELD FORAGING & BOTANICAL ID ---
  const frozenGround = (st.season === 'winter' || st.airTempC <= -2) && cSpec.needsDigging;
  const diggingPenPct = frozenGround ? (st.hasDiggingTool ? 28 : 65) : (cSpec.needsDigging && !st.hasDiggingTool ? 32 : 0);
  const coldHandsPen = st.coldHandsImpaired ? 10 : 0;

  const cropMod = bSpec.cropBonus[st.crop] ?? 0;
  const rawFindPct = 42 + st.foragerSkill * 4.8 + sSpec.modPct + cropMod + lSpec.yieldMod - diggingPenPct - coldHandsPen;
  const findPct = Math.round(clamp(rawFindPct, 4, 96));

  // Harvested Weight & Caloric Economics
  const richMult = bSpec.richnessBySeason[st.season] ?? 1.0;
  const skillYieldMult = clamp(0.65 + st.foragerSkill * 0.065, 0.65, 1.32);
  const frostToolMult = frozenGround ? (st.hasDiggingTool ? 0.55 : 0.15) : (cSpec.needsDigging && !st.hasDiggingTool ? 0.50 : 1.0);
  const lightYieldMult = st.light === 'twilight' ? 0.72 : st.light === 'overcast' ? 0.92 : 1.0;

  const expectedYieldKg = round2(Math.max(0.05, cSpec.baseRateKgHr * st.forageHours * richMult * skillYieldMult * frostToolMult * lightYieldMult));
  const rawHarvestKcal = Math.round(expectedYieldKg * cSpec.kcalPerKg * sSpec.kcalDensityMult);
  const harvestWaterMl = Math.round(expectedYieldKg * 1000 * cSpec.waterFrac * 0.82);

  const prepHours = round1(expectedYieldKg * cSpec.prepHoursPerKg + (cSpec.needsLeaching ? 1.5 : 0));
  const totalTimeHours = round1(st.forageHours + prepHours);
  const kcalBurned = Math.round(st.forageHours * cSpec.effortKcalHr + prepHours * 95);
  const expectedNetKcalHr = Math.round(((rawHarvestKcal * (findPct / 100)) - kcalBurned) / Math.max(0.5, totalTimeHours));

  // Botanical ID & Detox Risk
  const guideBonus = st.hasFieldGuide ? 26 : 0;
  const idCleanPct = Math.round(clamp(54 + st.foragerSkill * 5.2 - cSpec.lookalikeToxicPct * 0.85 - sSpec.idRiskAdd - lSpec.idPenalty + guideBonus - coldHandsPen * 0.6, 8, 99));
  const toxicRiskPct = 100 - idCleanPct;

  const prepWarning = (cSpec.needsLeaching && !st.willDetoxCook)
    ? `RAW ACORN TANNINS: Must leach with water (+1.5–2h) or eat-illness follows!`
    : (cSpec.needsBoil && !st.willDetoxCook)
      ? `RAW DIGESTIVE TOXIN: Boil/roast ${cSpec.label.split(' (')[0]} before eating.`
      : frozenGround
        ? `FROZEN SOIL: Frozen ground slows root digging${st.hasDiggingTool ? ' even with tool' : ' — no digging tool!'}.`
        : cSpec.prepNote;

  const forage300gKcal = Math.round(0.30 * cSpec.kcalPerKg * sSpec.kcalDensityMult);
  const forage300gWaterMl = Math.round(300 * cSpec.waterFrac * 0.82);
  const forageRawSafeHours = Math.round(clamp((cSpec.waterFrac > 0.7 ? 68 : 420) * Math.exp(-0.08 * Math.max(-2, st.airTempC)), 6, 720));

  // --- MODE B: FOOD PRESERVATION (DRY / SMOKE / SALT / CACHE) ---
  let preserveBlocked = '';
  if (pmSpec.requiresFire && !st.fireTended) {
    preserveBlocked = 'Cold-Smoke Rack requires an active smoldering fire (check Fire Tended / Built).';
  } else if (pmSpec.maxSafeTempC !== undefined && st.airTempC > pmSpec.maxSafeTempC) {
    preserveBlocked = `Snow / Stream Cache needs ambient <= ${pmSpec.maxSafeTempC} °C (currently ${st.airTempC} °C).`;
  }

  // Drying rate & Spoilage / Mold Loss Physics
  const evapDrive = clamp((st.airTempC + 10) * 0.9 + (100 - st.humidityPct) * 0.55 + st.windSpeedMs * 4.5 + pmSpec.heatBonus, 5, 110);
  const dryHoursReq = pmSpec.key === 'wet_brine' || pmSpec.key === 'snow_stream_cache'
    ? 2.0
    : round1(clamp((18 + psSpec.waterFracRaw * 24) / Math.max(0.35, evapDrive / 42), 6, 48));

  const humExcess = Math.max(0, st.humidityPct - pmSpec.maxSafeRhPct);
  const flyRiskPen = (!st.flyMeshScreen && st.airTempC >= 12 && pmSpec.key !== 'cold_smoke' && pmSpec.key !== 'wet_brine') ? 14 : 0;
  const warmRotPen = (st.airTempC > 24 && pmSpec.key === 'sun_air_dry' && st.humidityPct > 55) ? Math.round((st.airTempC - 24) * 1.8) : 0;
  const skillSavMod = (st.foragerSkill - 5) * 2.2;

  const rawSpoilLossPct = preserveBlocked
    ? 85
    : clamp(Math.round(4 + humExcess * 1.55 + flyRiskPen + warmRotPen - skillSavMod), 2, 75);
  const preserveSuccessPct = preserveBlocked ? 0 : Math.round(clamp(94 - rawSpoilLossPct * 0.95, 12, 98));

  const survivedFrac = (100 - rawSpoilLossPct) / 100;
  const finishedWeightKg = round2(st.rawBatchKg * (pmSpec.retainsWetWeight ? 1.04 : psSpec.driesToFrac) * survivedFrac);
  const savedWeightKg = round2(Math.max(0, st.rawBatchKg - finishedWeightKg));
  const preservedKcal = Math.round(st.rawBatchKg * psSpec.kcalPerKgRaw * survivedFrac);
  const saltNeededKg = round2(st.rawBatchKg * pmSpec.saltFrac);
  const finished300gKcal = Math.round(0.30 * (preservedKcal / Math.max(0.1, finishedWeightKg)));
  const finished300gWaterMl = pmSpec.retainsWetWeight ? Math.round(300 * psSpec.waterFracRaw * 0.72) : Math.round(300 * 0.14);

  // Fat rancidity + Ambient storage temp limit shelf-life
  const tempDecayMult = clamp(Math.exp(-0.045 * (st.airTempC - 12)), 0.35, 2.5);
  const fatPenalty = 1 / (1 + psSpec.fatFrac * psSpec.rancidSens * 3.2);
  const shelfLifeDays = preserveBlocked
    ? 1
    : Math.max(2, Math.round(psSpec.baseShelfDays * pmSpec.shelfMult * fatPenalty * tempDecayMult));

  // Verdict Badge
  const primaryPct = st.mode === 'preserve_food' ? preserveSuccessPct : findPct;
  let verdictLabel = 'Solid Yield';
  if (st.mode === 'preserve_food') {
    if (preserveBlocked) verdictLabel = 'Method Blocked';
    else if (rawSpoilLossPct >= 30) verdictLabel = 'High Mold / Fly Risk';
    else if (preserveSuccessPct >= 82) verdictLabel = 'Clean Cure / Dry';
    else verdictLabel = 'Workable Cure';
  } else {
    if (findPct < 25) verdictLabel = 'Lean / Scarce Patch';
    else if (expectedNetKcalHr < 0) verdictLabel = 'Calorie Deficit (Hydration/Herb)';
    else if (toxicRiskPct >= 28) verdictLabel = 'High Toxic Lookalike Risk';
    else if (findPct >= 68) verdictLabel = 'Rich Forage Patch';
  }

  return {
    state: st,
    findPct,
    expectedYieldKg,
    rawHarvestKcal,
    harvestWaterMl,
    prepHours,
    totalTimeHours,
    kcalBurned,
    expectedNetKcalHr,
    idCleanPct,
    toxicRiskPct,
    frozenGround,
    prepWarning,
    forage300gKcal,
    forage300gWaterMl,
    forageRawSafeHours,
    preserveBlocked,
    dryHoursReq,
    rawSpoilLossPct,
    preserveSuccessPct,
    finishedWeightKg,
    savedWeightKg,
    preservedKcal,
    saltNeededKg,
    finished300gKcal,
    finished300gWaterMl,
    shelfLifeDays,
    primaryPct,
    verdictLabel
  };
}

export function applyGatheringRoll(prevState, rollInput = null, idRollInput = null) {
  const st = normalizeGatheringState(prevState);
  const ev = evaluateGatheringScenario(st);
  const roll = Number.isFinite(Number(rollInput)) && Number(rollInput) >= 1 && Number(rollInput) <= 100
    ? Math.round(Number(rollInput))
    : Math.floor(Math.random() * 100) + 1;
  const idRoll = Number.isFinite(Number(idRollInput)) && Number(idRollInput) >= 1 && Number(idRollInput) <= 100
    ? Math.round(Number(idRollInput))
    : Math.floor(Math.random() * 100) + 1;

  if (st.mode === 'preserve_food') {
    if (ev.preserveBlocked) {
      const next = Object.assign({}, st, {
        lastRollOutcome: { roll: 0, success: false, toxicHit: false, summary: ev.preserveBlocked }
      });
      return { state: normalizeGatheringState(next), evalRes: ev };
    }
    const next = Object.assign({}, st, {
      hoursSpent: round1(st.hoursSpent + 1.5)
    });
    let summary = '';
    let success = false;
    if (roll <= ev.preserveSuccessPct) {
      success = true;
      next.totalPackKg = round1(next.totalPackKg + ev.finishedWeightKg);
      next.totalHarvestKcal += ev.preservedKcal;
      summary = `Rolled ${roll} <= ${ev.preserveSuccessPct}%: CURED ${ev.finishedWeightKg.toFixed(1)} kg packable rations (${ev.preservedKcal} kcal, saved ${ev.savedWeightKg.toFixed(1)} kg carry weight). Shelf life ~${ev.shelfLifeDays} days; 300g = ${ev.finished300gKcal} kcal.`;
    } else {
      const salvagedKg = round1(ev.finishedWeightKg * 0.55);
      const salvagedKcal = Math.round(ev.preservedKcal * 0.55);
      next.totalPackKg = round1(next.totalPackKg + salvagedKg);
      next.totalHarvestKcal += salvagedKcal;
      summary = `Rolled ${roll} > ${ev.preserveSuccessPct}%: Partial surface mold/fly loss (~45% trimmed). Salvaged ${salvagedKg.toFixed(1)} kg (${salvagedKcal} kcal).`;
    }
    next.lastRollOutcome = { roll, success, toxicHit: false, summary };
    const norm = normalizeGatheringState(next);
    return { state: norm, evalRes: evaluateGatheringScenario(norm) };
  }

  // FORAGE / GATHERING ROLL
  const cSpec = GATHER_CROP_PRESETS[st.crop];
  const next = Object.assign({}, st, {
    hoursSpent: round1(st.hoursSpent + ev.totalTimeHours)
  });

  let summary = '';
  let success = false;
  let toxicHit = false;

  if (roll <= ev.findPct) {
    success = true;
    const isIdClean = idRoll <= ev.idCleanPct;
    const rawDetoxWarning = (cSpec.needsLeaching || cSpec.needsBoil) && !st.willDetoxCook;
    if (!isIdClean) {
      toxicHit = true;
      summary = `Find ${roll} <= ${ev.findPct}% BUT ID Roll ${idRoll} > ${ev.idCleanPct}%: CONTAMINATED / MIS-ID! Mixed lookalike (${cSpec.toxinClass}) into ${ev.expectedYieldKg.toFixed(1)} kg batch — UNSAFE without expert purge!`;
    } else if (rawDetoxWarning) {
      toxicHit = true;
      next.totalPackKg = round1(next.totalPackKg + ev.expectedYieldKg);
      next.totalHarvestKcal += ev.rawHarvestKcal;
      summary = `Find ${roll} <= ${ev.findPct}% & ID Clean (${idRoll} <= ${ev.idCleanPct}%): Gathered ${ev.expectedYieldKg.toFixed(1)} kg (${ev.rawHarvestKcal} kcal), WARNING: Raw unprocessed batch will cause GI distress until leached/boiled!`;
    } else {
      next.totalPackKg = round1(next.totalPackKg + ev.expectedYieldKg);
      next.totalHarvestKcal += ev.rawHarvestKcal;
      summary = `Find ${roll} <= ${ev.findPct}% & ID ${idRoll} <= ${ev.idCleanPct}%: GATHERED ${ev.expectedYieldKg.toFixed(1)} kg (+${ev.rawHarvestKcal} kcal, +${ev.harvestWaterMl} mL plant water). 300g = ${ev.forage300gKcal} kcal, ${ev.forage300gWaterMl} mL.`;
    }
  } else {
    summary = `Rolled ${roll} > ${ev.findPct}%: Sparse/picked-over stand — failed to locate usable ${cSpec.label.split(' (')[0]} in ${st.forageHours}h.`;
  }

  next.lastRollOutcome = { roll, idRoll, success, toxicHit, summary };
  const norm = normalizeGatheringState(next);
  return { state: norm, evalRes: evaluateGatheringScenario(norm) };
}
