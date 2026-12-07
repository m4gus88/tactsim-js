/**
 * Standalone Fishing, Aquatic Trapping, Refraction Spearing & Yield/Spoilage Solver (zero DOM).
 * Outputs harvested edible fillet weight (kg), net kcal/hour efficiency, 300g portion nutrition, and spoilage clock.
 */

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

export const FISH_ACTIVITY_MODES = {
  active_angling: { key: 'active_angling', label: 'Active Angling / Sight Spearing', mod: 0, baseHours: 2.0 },
  passive_traps: { key: 'passive_traps', label: 'Passive Nets, Weirs & Setlines', mod: 0.2, baseHours: 10.0 }
};

export const FISH_METHOD_PRESETS = {
  hook_line: { key: 'hook_line', label: 'Rod / Reel or Hand-Line Hook', mode: 'active_angling', modPct: 8, isSightSpear: false, isPassive: false, checksLineSnap: true, effortKcalHr: 120 },
  improvised_gorge: { key: 'improvised_gorge', label: 'Improvised Bone/Wood Gorge Hook', mode: 'active_angling', modPct: -10, isSightSpear: false, isPassive: false, checksLineSnap: true, effortKcalHr: 135 },
  hand_spear: { key: 'hand_spear', label: 'Fish Spear / Trident / Bowfishing', mode: 'active_angling', modPct: 2, isSightSpear: true, isPassive: false, checksLineSnap: false, effortKcalHr: 210 },
  funnel_trap: { key: 'funnel_trap', label: 'Funnel Basket / Crayfish Trap', mode: 'passive_traps', modPct: 14, isSightSpear: false, isPassive: true, maxFishSize: 'small', setupHours: 0.4, maxSafeCurrMs: 2.4, effortKcalHr: 150 },
  trotline: { key: 'trotline', label: 'Overnight Bankline / Multi-Hook Trotline', mode: 'passive_traps', modPct: 10, isSightSpear: false, isPassive: true, maxFishSize: 'heavy', setupHours: 0.6, maxSafeCurrMs: 2.2, effortKcalHr: 160 },
  gill_net: { key: 'gill_net', label: 'Mesh Gill Net / Seine Netting', mode: 'passive_traps', modPct: 20, isSightSpear: false, isPassive: true, maxFishSize: 'heavy', setupHours: 0.8, maxSafeCurrMs: 1.9, effortKcalHr: 220 },
  stone_weir: { key: 'stone_weir', label: 'Stacked Stone / Brush Funnel Weir (Zero Kit)', mode: 'passive_traps', modPct: 12, isSightSpear: false, isPassive: true, needsFlow: true, maxFishSize: 'large', setupHours: 2.5, maxSafeCurrMs: 2.6, effortKcalHr: 320 }
};

export const FISH_SPECIES_PRESETS = {
  crayfish_minnow: { key: 'crayfish_minnow', label: 'Crayfish / Panfish / Crabs (Cluster ~0.9 kg)', avgCatchKg: 0.90, catchCount: 1, edibleFrac: 0.48, kcalPerKg: 940, waterFrac: 0.81, fightForceKg: 0.4, sizeClass: 'small' },
  stream_trout: { key: 'stream_trout', label: 'Brook Trout / Perch / Grayling (0.7 kg)', avgCatchKg: 0.70, catchCount: 2, edibleFrac: 0.56, kcalPerKg: 1320, waterFrac: 0.75, fightForceKg: 1.6, sizeClass: 'small' },
  bass_catfish: { key: 'bass_catfish', label: 'River Bass / Channel Catfish / Carp (2.5 kg)', avgCatchKg: 2.50, catchCount: 1, edibleFrac: 0.54, kcalPerKg: 1480, waterFrac: 0.73, fightForceKg: 5.5, sizeClass: 'medium' },
  pike_salmon: { key: 'pike_salmon', label: 'Northern Pike / Migratory Salmon (5.8 kg)', avgCatchKg: 5.80, catchCount: 1, edibleFrac: 0.58, kcalPerKg: 1920, waterFrac: 0.68, fightForceKg: 11.5, sizeClass: 'large' },
  sturgeon_marine: { key: 'sturgeon_marine', label: 'Large Sturgeon / Reef Grouper (18.0 kg)', avgCatchKg: 18.0, catchCount: 1, edibleFrac: 0.52, kcalPerKg: 1720, waterFrac: 0.70, fightForceKg: 26.0, sizeClass: 'heavy' }
};

export const FISH_WATERBODY_PRESETS = {
  mountain_stream: { key: 'mountain_stream', label: 'Cold Mountain Stream / Riffles', richnessMod: 4, defaultCurrMs: 1.1, isStill: false },
  temperate_river: { key: 'temperate_river', label: 'Slow Temperate River / Pools', richnessMod: 10, defaultCurrMs: 0.6, isStill: false },
  freshwater_lake: { key: 'freshwater_lake', label: 'Clear Freshwater Lake / Cove', richnessMod: 6, defaultCurrMs: 0.1, isStill: true },
  coastal_estuary: { key: 'coastal_estuary', label: 'Tidal Estuary / Kelp Coastline', richnessMod: 16, defaultCurrMs: 0.9, isStill: false },
  stagnant_pond: { key: 'stagnant_pond', label: 'Shallow Warm Swamp / Stagnant Pond', richnessMod: -6, defaultCurrMs: 0.05, isStill: true }
};

export const FISH_TURBIDITY_PRESETS = {
  clear_glass: { key: 'clear_glass', label: 'Crystal Clear Water (2.5m+ Vis)', spearMod: 14, hookMod: 0, trapMod: -2 },
  tea_stained: { key: 'tea_stained', label: 'Tea-Stained / Light Tannin (~1m Vis)', spearMod: -4, hookMod: 6, trapMod: 4 },
  murky_silt: { key: 'murky_silt', label: 'Murky Silt (< 0.4m Vis)', spearMod: -28, hookMod: 2, trapMod: 6 },
  flood_mud: { key: 'flood_mud', label: 'Flooding Brown Mud Wash (Zero Vis)', spearMod: -55, hookMod: -20, trapMod: -16 }
};

export const FISH_WINDOW_PRESETS = {
  dawn_dusk: { key: 'dawn_dusk', label: 'Dawn / Dusk Surface Rise (+12%)', modPct: 12 },
  morning_overcast: { key: 'morning_overcast', label: 'Overcast Day / Tidal Push (+5%)', modPct: 5 },
  midday_glare: { key: 'midday_glare', label: 'Bright Midday Sun / Still (-10%)', modPct: -10 },
  night_nocturnal: { key: 'night_nocturnal', label: 'Night Feeding (Strong Catfish/Net, Hard Spear)', modPct: 2 }
};

export const FISH_BAIT_PRESETS = {
  none_bare: { key: 'none_bare', label: 'No Bait / Unbaited Net or Stone Weir', modPct: 0 },
  worms_insects: { key: 'worms_insects', label: 'Dugrubs / Worms / Stream Flies (+10%)', modPct: 10 },
  cut_fish_offal: { key: 'cut_fish_offal', label: 'Cut Baitfish / Smelly Gut Chum (+16%)', modPct: 16 },
  shiny_spoon_lure: { key: 'shiny_spoon_lure', label: 'Spinner / Flash Spoon / Jig Lure (+12%)', modPct: 12 }
};

export const FISH_SCENARIO_PRESETS = {
  trout_stream: {
    key: 'trout_stream',
    label: 'Dawn Mountain Stream Trout (Hook & Line + Worms)',
    sceneName: 'Mountain Trout Riffles',
    notes: 'Cold, clear oxygenated stream pools; good feeding at dawn on earthworms/nymphs.',
    mode: 'active_angling',
    method: 'hook_line',
    species: 'stream_trout',
    waterBody: 'mountain_stream',
    turbidity: 'clear_glass',
    timeWindow: 'dawn_dusk',
    bait: 'worms_insects',
    waterTempC: 11,
    airTempC: 9,
    pressureHpa: 1002,
    currentSpeedMs: 1.0,
    lineRatingKg: 5.5,
    gearCount: 1,
    soakHours: 2.0,
    keepLiveStringer: true
  },
  catfish_trotline: {
    key: 'catfish_trotline',
    label: 'Overnight River Catfish Trotline (Cut Bait)',
    sceneName: 'Slow Bend Catfish Setline',
    notes: 'Multi-hook setline anchored in warm murky pools overnight with cut fish bait.',
    mode: 'passive_traps',
    method: 'trotline',
    species: 'bass_catfish',
    waterBody: 'temperate_river',
    turbidity: 'murky_silt',
    timeWindow: 'night_nocturnal',
    bait: 'cut_fish_offal',
    waterTempC: 19,
    airTempC: 22,
    pressureHpa: 1004,
    currentSpeedMs: 0.6,
    lineRatingKg: 14.0,
    gearCount: 10,
    soakHours: 12.0,
    keepLiveStringer: false
  },
  salmon_stone_weir: {
    key: 'salmon_stone_weir',
    label: 'Hand-Stacked Stone Funnel Weir for Migrating Salmon',
    sceneName: 'Shallow Gravel Weir Run',
    notes: 'Heavy 2.5h stone construction returns high calories when migratory fish run shallow.',
    mode: 'passive_traps',
    method: 'stone_weir',
    species: 'pike_salmon',
    waterBody: 'mountain_stream',
    turbidity: 'tea_stained',
    timeWindow: 'dawn_dusk',
    bait: 'none_bare',
    waterTempC: 10,
    airTempC: 11,
    pressureHpa: 998,
    currentSpeedMs: 1.3,
    lineRatingKg: 12.0,
    gearCount: 1,
    soakHours: 10.0,
    keepLiveStringer: true
  },
  crayfish_basket: {
    key: 'crayfish_basket',
    label: 'Funnel Traps for Crayfish / Panfish (Baited)',
    sceneName: 'Creek Pool Basket Traps',
    notes: 'Quick low-effort passive traps; modest individual yield unless setting 3+ traps.',
    mode: 'passive_traps',
    method: 'funnel_trap',
    species: 'crayfish_minnow',
    waterBody: 'temperate_river',
    turbidity: 'tea_stained',
    timeWindow: 'night_nocturnal',
    bait: 'cut_fish_offal',
    waterTempC: 16,
    airTempC: 18,
    pressureHpa: 1012,
    currentSpeedMs: 0.4,
    lineRatingKg: 4.0,
    gearCount: 4,
    soakHours: 12.0,
    keepLiveStringer: true
  },
  clear_shallows_spear: {
    key: 'clear_shallows_spear',
    label: 'Sight-Spearing Bass in Crystal Lake Shallows',
    sceneName: 'Sunlit Cove Shallows',
    notes: 'Requires crystal water and Snell-angle refraction compensation.',
    mode: 'active_angling',
    method: 'hand_spear',
    species: 'bass_catfish',
    waterBody: 'freshwater_lake',
    turbidity: 'clear_glass',
    timeWindow: 'morning_overcast',
    bait: 'none_bare',
    waterTempC: 18,
    airTempC: 21,
    pressureHpa: 1015,
    currentSpeedMs: 0.1,
    lineRatingKg: 8.0,
    gearCount: 1,
    soakHours: 2.0,
    keepLiveStringer: false
  }
};

export function createDefaultFishingState() {
  const p = FISH_SCENARIO_PRESETS.trout_stream;
  return {
    preset: p.key,
    sceneName: p.sceneName,
    notes: p.notes,
    mode: p.mode,
    method: p.method,
    species: p.species,
    waterBody: p.waterBody,
    turbidity: p.turbidity,
    timeWindow: p.timeWindow,
    bait: p.bait,
    waterTempC: p.waterTempC,
    airTempC: p.airTempC,
    pressureHpa: p.pressureHpa,
    currentSpeedMs: p.currentSpeedMs,
    lineRatingKg: p.lineRatingKg,
    gearCount: p.gearCount,
    soakHours: p.soakHours,
    keepLiveStringer: p.keepLiveStringer,
    anglerSkill: 6,
    coldHandsImpaired: false,
    hoursSpent: 0,
    catchesCount: 0,
    totalEdibleKg: 0,
    totalHarvestKcal: 0,
    lastRollOutcome: null
  };
}

export function normalizeFishingState(raw) {
  const def = createDefaultFishingState();
  if (!raw || typeof raw !== 'object') return def;
  const num = (v, fb, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  return {
    preset: (raw.preset === 'custom' || FISH_SCENARIO_PRESETS[raw.preset]) ? raw.preset : def.preset,
    sceneName: String(raw.sceneName || def.sceneName).slice(0, 120),
    notes: String(raw.notes || ''),
    mode: FISH_ACTIVITY_MODES[raw.mode] ? raw.mode : def.mode,
    method: FISH_METHOD_PRESETS[raw.method] ? raw.method : def.method,
    species: FISH_SPECIES_PRESETS[raw.species] ? raw.species : def.species,
    waterBody: FISH_WATERBODY_PRESETS[raw.waterBody] ? raw.waterBody : def.waterBody,
    turbidity: FISH_TURBIDITY_PRESETS[raw.turbidity] ? raw.turbidity : def.turbidity,
    timeWindow: FISH_WINDOW_PRESETS[raw.timeWindow] ? raw.timeWindow : def.timeWindow,
    bait: FISH_BAIT_PRESETS[raw.bait] ? raw.bait : def.bait,
    waterTempC: num(raw.waterTempC, def.waterTempC, 0, 34),
    airTempC: num(raw.airTempC, def.airTempC, -40, 50),
    pressureHpa: num(raw.pressureHpa, def.pressureHpa, 600, 1060),
    currentSpeedMs: num(raw.currentSpeedMs, def.currentSpeedMs, 0, 6),
    lineRatingKg: num(raw.lineRatingKg, def.lineRatingKg, 1, 80),
    gearCount: Math.round(num(raw.gearCount, def.gearCount, 1, 24)),
    soakHours: num(raw.soakHours, def.soakHours, 0.5, 48),
    keepLiveStringer: Boolean(raw.keepLiveStringer),
    anglerSkill: num(raw.anglerSkill, def.anglerSkill, 1, 10),
    coldHandsImpaired: Boolean(raw.coldHandsImpaired),
    hoursSpent: Math.max(0, round1(Number(raw.hoursSpent) || 0)),
    catchesCount: Math.max(0, Math.round(Number(raw.catchesCount) || 0)),
    totalEdibleKg: Math.max(0, round1(Number(raw.totalEdibleKg) || 0)),
    totalHarvestKcal: Math.max(0, Math.round(Number(raw.totalHarvestKcal) || 0)),
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

export function evaluateFishingScenario(rawState) {
  const st = normalizeFishingState(rawState);
  const methSpec = FISH_METHOD_PRESETS[st.method];
  const spSpec = FISH_SPECIES_PRESETS[st.species];
  const wbSpec = FISH_WATERBODY_PRESETS[st.waterBody];
  const turbSpec = FISH_TURBIDITY_PRESETS[st.turbidity];
  const winSpec = FISH_WINDOW_PRESETS[st.timeWindow];
  const baitSpec = FISH_BAIT_PRESETS[st.bait];

  // 1. Cold-Blooded Water Temp Activity Curve (optimal 10-21 C)
  let waterTempMod = 0;
  let waterTempNote = 'Ideal Fish Metabolism';
  if (st.waterTempC < 6) {
    waterTempMod = -Math.round((6 - st.waterTempC) * 4.8 + 8);
    waterTempNote = `Torpid Cold Water (${st.waterTempC} °C): Slow Sluggish Strikes`;
  } else if (st.waterTempC < 10) {
    waterTempMod = -Math.round((10 - st.waterTempC) * 2.5);
    waterTempNote = `Cool Water (${st.waterTempC} °C)`;
  } else if (st.waterTempC > 23) {
    waterTempMod = -Math.round((st.waterTempC - 23) * 3.8 + 4);
    waterTempNote = `Warm Low-O2 Water (${st.waterTempC} °C)`;
  }

  // 2. Barometric Feeding Trend (<1005 hPa boosts pre-storm feeding)
  const baroMod = st.pressureHpa <= 1004 ? 10 : st.pressureHpa >= 1026 ? -8 : 0;

  // 3. Turbidity + Time-of-Day Interaction
  const turbMod = methSpec.isSightSpear ? turbSpec.spearMod : methSpec.isPassive ? turbSpec.trapMod : turbSpec.hookMod;
  const nightSpearPen = (methSpec.isSightSpear && st.timeWindow === 'night_nocturnal') ? 16 : 0;
  const coldHandsPen = st.coldHandsImpaired ? (methSpec.isPassive ? 6 : 12) : 0;

  // 4. Compatibility, Flood Current & Line Snap Checks
  let blockedReason = '';
  if (methSpec.needsFlow && st.currentSpeedMs < 0.25) {
    blockedReason = 'Stone/Brush Weir needs flowing stream current (>= 0.25 m/s) to funnel fish.';
  } else if (methSpec.isPassive && methSpec.maxFishSize === 'small' && spSpec.sizeClass !== 'small') {
    blockedReason = `${methSpec.label} opening is too narrow for ${spSpec.label}.`;
  }

  let floodWashoutPen = 0;
  if (methSpec.isPassive && st.currentSpeedMs > (methSpec.maxSafeCurrMs || 2.5)) {
    floodWashoutPen = Math.round((st.currentSpeedMs - methSpec.maxSafeCurrMs) * 24 + 10);
  }

  let snapRiskPct = 0;
  let lineWarning = '';
  if (methSpec.checksLineSnap) {
    const loadRatio = spSpec.fightForceKg / Math.max(0.8, st.lineRatingKg);
    if (loadRatio > 1.05) {
      snapRiskPct = Math.round(clamp((loadRatio - 1.0) * 38 - (st.anglerSkill - 5) * 3.5, 5, 82));
      lineWarning = `Light Line Risk: ${snapRiskPct}% snap chance fighting ${spSpec.fightForceKg} kg pull on ${st.lineRatingKg} kg test!`;
    }
  }

  // 5. Strike / Catch Odds
  let gearCountBoost = 0;
  if (methSpec.isPassive && (st.method === 'trotline' || st.method === 'funnel_trap')) {
    gearCountBoost = Math.round(Math.log2(Math.max(1, st.gearCount)) * 7);
  }
  const soakMod = methSpec.isPassive
    ? Math.round(clamp((st.soakHours - 6) * 1.4, -10, 14))
    : Math.round(clamp((st.soakHours - 1.5) * 4.5, -8, 10));

  const baitMod = (methSpec.isSightSpear || st.method === 'stone_weir' || st.method === 'gill_net')
    ? Math.round(baitSpec.modPct * 0.25)
    : baitSpec.modPct;

  const rawSuccessPct = 36 + st.anglerSkill * 4.8 + methSpec.modPct + wbSpec.richnessMod + waterTempMod + baroMod + turbMod + winSpec.modPct + baitMod + gearCountBoost + soakMod - nightSpearPen - coldHandsPen - floodWashoutPen;
  const catchPct = blockedReason ? 0 : Math.round(clamp(rawSuccessPct, 3, 96));

  // 6. Edible Fillet Yield, Kcal/Hour Efficiency & Faster Fish Spoilage
  const expectedBatchScale = methSpec.isPassive && (st.method === 'gill_net' || st.method === 'stone_weir' || st.method === 'trotline')
    ? clamp(1 + (catchPct / 100) * 0.65, 1, 2)
    : spSpec.catchCount;
  const perCatchEdibleKg = round1(spSpec.avgCatchKg * spSpec.edibleFrac * expectedBatchScale * clamp(0.88 + st.anglerSkill * 0.02, 0.85, 1.08));
  const totalCatchKcal = Math.round(perCatchEdibleKg * spSpec.kcalPerKg);
  const portion300gKcal = Math.round(0.30 * spSpec.kcalPerKg);
  const portion300gWaterMl = Math.round(300 * spSpec.waterFrac * 0.80);

  const activeLaborHours = methSpec.isPassive ? (methSpec.setupHours || 0.6) : st.soakHours;
  const kcalBurned = Math.round(activeLaborHours * methSpec.effortKcalHr);
  const expectedNetKcalHr = Math.round(((totalCatchKcal * (catchPct / 100)) - kcalBurned) / Math.max(0.5, activeLaborHours));

  // Fish spoils ~2.1x faster than red meat unless stored alive on stringer in cool water
  const stringerMult = (st.keepLiveStringer && st.waterTempC <= 18) ? 3.5 : 1.0;
  const rawSafeHours = Math.round(clamp(82 * Math.exp(-0.135 * Math.max(-2, st.airTempC)) * stringerMult, 2, 168));
  const smokedShelfDays = st.airTempC <= 18 ? 18 : 10;

  let verdictLabel = 'Fair Bite';
  if (blockedReason) verdictLabel = 'Gear / Site Blocked';
  else if (floodWashoutPen >= 20) verdictLabel = 'Flood Washout Hazard';
  else if (catchPct < 25) verdictLabel = 'Slow Fishing';
  else if (catchPct >= 68) verdictLabel = 'Prime Bite / Run';

  return {
    state: st,
    waterTempMod,
    waterTempNote,
    baroMod,
    floodWashoutPen,
    snapRiskPct,
    lineWarning,
    blockedReason,
    catchPct,
    perCatchEdibleKg,
    totalCatchKcal,
    portion300gKcal,
    portion300gWaterMl,
    activeLaborHours: round1(activeLaborHours),
    kcalBurned,
    expectedNetKcalHr,
    rawSafeHours,
    smokedShelfDays,
    verdictLabel
  };
}

export function applyFishingRoll(prevState, rollInput = null, snapRollInput = null) {
  const st = normalizeFishingState(prevState);
  const ev = evaluateFishingScenario(st);
  if (ev.blockedReason) {
    const next = Object.assign({}, st, {
      lastRollOutcome: {
        roll: 0,
        catchPct: 0,
        success: false,
        lineSnapped: false,
        summary: ev.blockedReason
      }
    });
    return { state: normalizeFishingState(next), evalRes: ev };
  }

  const roll = Number.isFinite(Number(rollInput)) && Number(rollInput) >= 1 && Number(rollInput) <= 100
    ? Math.round(Number(rollInput))
    : Math.floor(Math.random() * 100) + 1;
  const snapRoll = Number.isFinite(Number(snapRollInput)) && Number(snapRollInput) >= 1 && Number(snapRollInput) <= 100
    ? Math.round(Number(snapRollInput))
    : Math.floor(Math.random() * 100) + 1;

  const methSpec = FISH_METHOD_PRESETS[st.method];
  const spSpec = FISH_SPECIES_PRESETS[st.species];
  const next = Object.assign({}, st, {
    hoursSpent: round1(st.hoursSpent + (methSpec.isPassive ? (methSpec.setupHours || 0.6) : st.soakHours))
  });

  let summary = '';
  let lineSnapped = false;
  let caught = false;

  if (roll <= ev.catchPct) {
    if (ev.snapRiskPct > 0 && snapRoll <= ev.snapRiskPct) {
      lineSnapped = true;
      summary = `Rolled ${roll} <= ${ev.catchPct}% Hookup — THEN SNAPPED LINE (Snap ${snapRoll} <= ${ev.snapRiskPct}%)! Heavy ${spSpec.label.split(' (')[0]} broke the ${st.lineRatingKg} kg test!`;
    } else {
      caught = true;
      next.catchesCount += 1;
      next.totalEdibleKg = round1(next.totalEdibleKg + ev.perCatchEdibleKg);
      next.totalHarvestKcal += ev.totalCatchKcal;
      summary = `Rolled ${roll} <= ${ev.catchPct}%: LANDED ${spSpec.label.split(' (')[0]} (+${ev.perCatchEdibleKg} kg fillet / +${ev.totalCatchKcal} kcal). 300g cooked = ${ev.portion300gKcal} kcal, ${ev.portion300gWaterMl} mL water.`;
    }
  } else {
    summary = methSpec.isPassive
      ? `Rolled ${roll} > ${ev.catchPct}%: Empty ${methSpec.label.split(' (')[0]} after ${st.soakHours}h soak${ev.floodWashoutPen > 0 ? ' (heavy current wash)' : ''}.`
      : `Rolled ${roll} > ${ev.catchPct}%: No landed catch (${ev.waterTempNote}).`;
  }

  next.lastRollOutcome = {
    roll,
    catchPct: ev.catchPct,
    success: caught,
    lineSnapped,
    summary
  };
  const norm = normalizeFishingState(next);
  return { state: norm, evalRes: evaluateFishingScenario(norm) };
}
