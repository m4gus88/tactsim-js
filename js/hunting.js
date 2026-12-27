/**
 * Standalone Hunting, Snaring, Trapping, Butchering Yield & Meat Spoilage Solver (zero DOM).
 * Outputs harvested edible mass (kg), total & per-portion nutrition (kcal + mL water), and preservation windows.
 */

import { SCENT_PROFILE_PRESETS } from './appearance.js';
export { SCENT_PROFILE_PRESETS };

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

export const HUNT_ACTIVITY_MODES = {
  stalk_hunt: { key: 'stalk_hunt', label: 'Active Stalk / Still-Hunting (Moving)', mod: 0, baseHours: 3.0 },
  blind_ambush: { key: 'blind_ambush', label: 'Elevated Stand / Camo Blind Ambush', mod: 0.6, baseHours: 4.0 },
  snare_trap: { key: 'snare_trap', label: 'Passive Snare / Deadfall Trapline Check', mod: 0.2, baseHours: 12.0 }
};

export const HUNT_QUARRY_PRESETS = {
  small_rabbit: {
    key: 'small_rabbit',
    label: 'Hare / Rabbit / Grouse (2.2 kg)',
    liveMassKg: 2.2,
    edibleFrac: 0.54,
    kcalPerKg: 1580,
    waterFrac: 0.72,
    scentSense: 1.0,
    hearSense: 1.15,
    minEnergyJ: 45,
    overkillJ: 550,
    dangerousOnWound: false,
    idealTrapFit: 1.0,
    sizeClass: 'small'
  },
  waterfowl_flock: {
    key: 'waterfowl_flock',
    label: 'Wild Duck / Goose / Turkey (4.2 kg)',
    liveMassKg: 4.2,
    edibleFrac: 0.56,
    kcalPerKg: 1920,
    waterFrac: 0.67,
    scentSense: 0.35,
    hearSense: 1.35,
    minEnergyJ: 55,
    overkillJ: 650,
    dangerousOnWound: false,
    idealTrapFit: 0.72,
    sizeClass: 'small'
  },
  medium_fox: {
    key: 'medium_fox',
    label: 'Beaver / Badger / Fox (11 kg)',
    liveMassKg: 11.0,
    edibleFrac: 0.48,
    kcalPerKg: 1840,
    waterFrac: 0.68,
    scentSense: 1.45,
    hearSense: 1.25,
    minEnergyJ: 180,
    overkillJ: 1400,
    dangerousOnWound: false,
    idealTrapFit: 0.88,
    sizeClass: 'medium'
  },
  large_deer: {
    key: 'large_deer',
    label: 'Whitetail / Roe Deer (68 kg)',
    liveMassKg: 68.0,
    edibleFrac: 0.50,
    kcalPerKg: 1560,
    waterFrac: 0.72,
    scentSense: 1.65,
    hearSense: 1.30,
    minEnergyJ: 950,
    overkillJ: 5200,
    dangerousOnWound: false,
    idealTrapFit: 0.25,
    sizeClass: 'large'
  },
  wild_boar: {
    key: 'wild_boar',
    label: 'Wild Boar (95 kg, Tough Hide & Aggressive)',
    liveMassKg: 95.0,
    edibleFrac: 0.52,
    kcalPerKg: 2150,
    waterFrac: 0.64,
    scentSense: 1.80,
    hearSense: 1.20,
    minEnergyJ: 1450,
    overkillJ: 6500,
    dangerousOnWound: true,
    idealTrapFit: 0.22,
    sizeClass: 'large'
  },
  black_bear: {
    key: 'black_bear',
    label: 'Black / Brown Bear (195 kg, Apex Hazard)',
    liveMassKg: 195.0,
    edibleFrac: 0.48,
    kcalPerKg: 2250,
    waterFrac: 0.62,
    scentSense: 2.15,
    hearSense: 1.25,
    minEnergyJ: 2450,
    overkillJ: 9500,
    dangerousOnWound: true,
    idealTrapFit: 0.10,
    sizeClass: 'heavy'
  }
};

export const HUNT_BIOME_DENSITY_PRESETS = {
  abundant_game: { key: 'abundant_game', label: 'Unpressured Game-Rich Valley (1.45×)', mult: 1.45, bonusPct: 12 },
  temperate_woods: { key: 'temperate_woods', label: 'Healthy Temperate Woodland / Edge (1.0×)', mult: 1.0, bonusPct: 0 },
  hunted_sparse: { key: 'hunted_sparse', label: 'Overhunted / Sparse Scrub (0.60×)', mult: 0.60, bonusPct: -12 },
  arctic_barren: { key: 'arctic_barren', label: 'Harsh Winter / Arid Barren (0.35×)', mult: 0.35, bonusPct: -24 }
};

export const HUNT_WINDOW_PRESETS = {
  dawn_dusk: { key: 'dawn_dusk', label: 'Dawn / Dusk Crepuscular Peak (+14% Active)', mult: 1.35, modPct: 14 },
  morning_late: { key: 'morning_late', label: 'Early Morning / Overcast Forage', mult: 1.0, modPct: 4 },
  midday_bedded: { key: 'midday_bedded', label: 'Midday Sun (Prey Bedded Down • -14%)', mult: 0.58, modPct: -14 },
  night_nocturnal: { key: 'night_nocturnal', label: 'Night / Moonlight (High Trap Rate, Hard Shot)', mult: 1.18, modPct: -10 }
};

export const HUNT_WIND_ANGLE_PRESETS = {
  headwind: { key: 'headwind', label: 'Into Headwind (Scent Carried Behind Hunter)', leakFrac: 0.04, modPct: 10 },
  crosswind: { key: 'crosswind', label: 'Quartering Crosswind (Narrow Cone)', leakFrac: 0.25, modPct: 2 },
  calm_swirl: { key: 'calm_swirl', label: 'Calm / Shifting Thermal Swirl', leakFrac: 0.55, modPct: -8 },
  tailwind: { key: 'tailwind', label: 'Tailwind (Scent Blowing Directly Toward Prey)', leakFrac: 1.0, modPct: -26 }
};

export const HUNT_GROUND_NOISE_PRESETS = {
  damp_moss: { key: 'damp_moss', label: 'Rain-Softened Moss / Mud (Near Silent)', noisePen: 0 },
  grass_dirt: { key: 'grass_dirt', label: 'Soft Grass / Pine Needles (-4% Stalk)', noisePen: 4 },
  dry_leaves: { key: 'dry_leaves', label: 'Crisp Dry Autumn Leaves (-14% Stalk)', noisePen: 14 },
  crusted_snow: { key: 'crusted_snow', label: 'Squeaking / Crusted Frozen Snow (-20% Stalk)', noisePen: 20 }
};

export const HUNT_WEAPON_PRESETS = {
  deer_rifle_308: { key: 'deer_rifle_308', label: 'Centerfire Hunting Rifle (.308 / .30-06)', energyJ: 3200, maxRangeM: 280, effRangeM: 180, noiseAlertM: 1200, isBroadhead: false },
  varmint_223: { key: 'varmint_223', label: 'Intermediate Carbine (5.56 / .223)', energyJ: 1550, maxRangeM: 220, effRangeM: 140, noiseAlertM: 1050, isBroadhead: false },
  shotgun_birdshot: { key: 'shotgun_birdshot', label: '12ga Shotgun (Birdshot / Light Buck)', energyJ: 340, maxRangeM: 55, effRangeM: 38, noiseAlertM: 950, isBroadhead: false },
  rimfire_22lr: { key: 'rimfire_22lr', label: 'Small-Game Rimfire (.22 LR Quiet)', energyJ: 175, maxRangeM: 85, effRangeM: 55, noiseAlertM: 160, isBroadhead: false },
  bow_recurve: { key: 'bow_recurve', label: 'Broadhead Hunting Bow (Silent)', energyJ: 75, maxRangeM: 60, effRangeM: 32, noiseAlertM: 12, isBroadhead: true },
  crossbow_heavy: { key: 'crossbow_heavy', label: 'Heavy Hunting Crossbow (Broadhead)', energyJ: 145, maxRangeM: 75, effRangeM: 48, noiseAlertM: 22, isBroadhead: true },
  handgun_9mm: { key: 'handgun_9mm', label: '9mm Sidearm (Emergency Short Range)', energyJ: 480, maxRangeM: 45, effRangeM: 22, noiseAlertM: 850, isBroadhead: false },
  spear_throw: { key: 'spear_throw', label: 'Thrown / Thrust Hunting Spear', energyJ: 125, maxRangeM: 18, effRangeM: 10, noiseAlertM: 8, isBroadhead: true }
};

export const HUNT_TRAP_PRESETS = {
  wire_snare: { key: 'wire_snare', label: 'Brass / Paracord Loop Snare (Small Game)', baseCatchPct: 19, maxSize: 'medium', setupMin: 15, chewEscapeRisk: 0.16 },
  figure4_deadfall: { key: 'figure4_deadfall', label: 'Figure-4 Stone/Log Deadfall (No Kit)', baseCatchPct: 14, maxSize: 'small', setupMin: 35, chewEscapeRisk: 0.04 },
  conibear_jaw: { key: 'conibear_jaw', label: 'Conibear / Steel Jaw Body-Grip Trap', baseCatchPct: 27, maxSize: 'medium', setupMin: 18, chewEscapeRisk: 0.03 },
  pitfall_stake: { key: 'pitfall_stake', label: 'Camouflaged Trail Pitfall (Large Game)', baseCatchPct: 16, maxSize: 'heavy', setupMin: 240, chewEscapeRisk: 0.06 }
};

export const HUNT_BAIT_PRESETS = {
  none_run_set: { key: 'none_run_set', label: 'Blind Game-Trail Sign Set (No Bait)', bonusPct: 0, scavRiskAdd: 0 },
  forage_scent: { key: 'forage_scent', label: 'Fruit / Salt / Grain / Gland Lure (+9%)', bonusPct: 9, scavRiskAdd: 0.06 },
  blood_carrion: { key: 'blood_carrion', label: 'Meat / Offal Gut Pile Bait (+13%, +Scav)', bonusPct: 13, scavRiskAdd: 0.18 }
};

export const HUNT_SCENARIO_PRESETS = {
  dawn_deer_stalk: {
    key: 'dawn_deer_stalk',
    label: 'Dawn Whitetail Stalk (.308 Rifle in Temperate Woods)',
    sceneName: 'Dawn Oak Ridge Deer Stalk',
    notes: 'Moving slowly into crosswind along a fresh mast ridge at dawn with high-power rifle reach.',
    mode: 'stalk_hunt',
    quarry: 'large_deer',
    biome: 'temperate_woods',
    timeWindow: 'dawn_dusk',
    windAngle: 'headwind',
    groundNoise: 'grass_dirt',
    weaponPreset: 'deer_rifle_308',
    weaponEnergyJ: 3200,
    effRangeM: 180,
    isBroadhead: false,
    shotDistanceM: 95,
    windSpeedMs: 3.0,
    airTempC: 9,
    humidityPct: 68,
    trapType: 'wire_snare',
    trapCount: 6,
    soakHours: 14,
    bait: 'none_run_set',
    hasSharpKnife: true,
    scentMasked: false
  },
  rabbit_snareline: {
    key: 'rabbit_snareline',
    label: 'Overnight Rabbit Wire Snareline (8 Trail Snares)',
    sceneName: 'Brushy Creek Rabbit Snareline',
    notes: 'Setting 8 brass wire snares across worn hare runs at dusk; checked after a 14-hour soak.',
    mode: 'snare_trap',
    quarry: 'small_rabbit',
    biome: 'abundant_game',
    timeWindow: 'night_nocturnal',
    windAngle: 'crosswind',
    groundNoise: 'grass_dirt',
    weaponPreset: 'rimfire_22lr',
    weaponEnergyJ: 175,
    effRangeM: 55,
    isBroadhead: false,
    shotDistanceM: 25,
    windSpeedMs: 2.0,
    airTempC: 7,
    humidityPct: 72,
    trapType: 'wire_snare',
    trapCount: 8,
    soakHours: 14,
    bait: 'forage_scent',
    hasSharpKnife: true,
    scentMasked: true
  },
  bow_stand_boar: {
    key: 'bow_stand_boar',
    label: 'Tree-Stand Bow Ambush on Wild Boar (25 m Broadhead)',
    sceneName: 'Wallow Oak Bow Stand',
    notes: 'Zero walk noise from elevated stand, but boar heavy bone demands close quartering broadhead shot.',
    mode: 'blind_ambush',
    quarry: 'wild_boar',
    biome: 'temperate_woods',
    timeWindow: 'dawn_dusk',
    windAngle: 'crosswind',
    groundNoise: 'dry_leaves',
    weaponPreset: 'bow_recurve',
    weaponEnergyJ: 75,
    effRangeM: 32,
    isBroadhead: true,
    shotDistanceM: 24,
    windSpeedMs: 3.5,
    airTempC: 16,
    humidityPct: 60,
    trapType: 'pitfall_stake',
    trapCount: 1,
    soakHours: 24,
    bait: 'forage_scent',
    hasSharpKnife: true,
    scentMasked: true
  },
  winter_sparse_hare: {
    key: 'winter_sparse_hare',
    label: 'Winter Snow Crust Small-Game Hunt (.22 LR)',
    sceneName: 'Frozen Spruce Draw',
    notes: 'Squeaking crusted snow betrays heavy footsteps early; cold preserves harvested meat for days.',
    mode: 'stalk_hunt',
    quarry: 'small_rabbit',
    biome: 'arctic_barren',
    timeWindow: 'morning_late',
    windAngle: 'headwind',
    groundNoise: 'crusted_snow',
    weaponPreset: 'rimfire_22lr',
    weaponEnergyJ: 175,
    effRangeM: 55,
    isBroadhead: false,
    shotDistanceM: 42,
    windSpeedMs: 4.5,
    airTempC: -6,
    humidityPct: 55,
    trapType: 'figure4_deadfall',
    trapCount: 4,
    soakHours: 16,
    bait: 'none_run_set',
    hasSharpKnife: true,
    scentMasked: false
  }
};

export function createDefaultHuntingState() {
  const p = HUNT_SCENARIO_PRESETS.dawn_deer_stalk;
  return {
    preset: p.key,
    sceneName: p.sceneName,
    notes: p.notes,
    mode: p.mode,
    quarry: p.quarry,
    biome: p.biome,
    timeWindow: p.timeWindow,
    windAngle: p.windAngle,
    groundNoise: p.groundNoise,
    weaponPreset: p.weaponPreset,
    weaponEnergyJ: p.weaponEnergyJ,
    effRangeM: p.effRangeM,
    isBroadhead: p.isBroadhead,
    shotDistanceM: p.shotDistanceM,
    windSpeedMs: p.windSpeedMs,
    airTempC: p.airTempC,
    humidityPct: p.humidityPct,
    trapType: p.trapType,
    trapCount: p.trapCount,
    soakHours: p.soakHours,
    bait: p.bait,
    hasSharpKnife: p.hasSharpKnife,
    scentMasked: p.scentMasked,
    scentProfile: p.scentMasked ? 'scent_masked' : 'clean_neutral',
    hunterSkill: 6,
    shotSkill: 6,
    hoursSpent: 0,
    animalsHarvested: 0,
    totalEdibleKg: 0,
    totalHarvestKcal: 0,
    lastRollOutcome: null
  };
}

export function normalizeHuntingState(raw) {
  const def = createDefaultHuntingState();
  if (!raw || typeof raw !== 'object') return def;
  const num = (v, fb, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  return {
    preset: (raw.preset === 'custom' || HUNT_SCENARIO_PRESETS[raw.preset]) ? raw.preset : def.preset,
    sceneName: String(raw.sceneName || def.sceneName).slice(0, 120),
    notes: String(raw.notes || ''),
    mode: HUNT_ACTIVITY_MODES[raw.mode] ? raw.mode : def.mode,
    quarry: HUNT_QUARRY_PRESETS[raw.quarry] ? raw.quarry : def.quarry,
    biome: HUNT_BIOME_DENSITY_PRESETS[raw.biome] ? raw.biome : def.biome,
    timeWindow: HUNT_WINDOW_PRESETS[raw.timeWindow] ? raw.timeWindow : def.timeWindow,
    windAngle: HUNT_WIND_ANGLE_PRESETS[raw.windAngle] ? raw.windAngle : def.windAngle,
    groundNoise: HUNT_GROUND_NOISE_PRESETS[raw.groundNoise] ? raw.groundNoise : def.groundNoise,
    weaponPreset: (raw.weaponPreset === 'custom' || HUNT_WEAPON_PRESETS[raw.weaponPreset]) ? raw.weaponPreset : def.weaponPreset,
    weaponEnergyJ: num(raw.weaponEnergyJ, def.weaponEnergyJ, 15, 20000),
    effRangeM: num(raw.effRangeM, def.effRangeM, 4, 1000),
    isBroadhead: Boolean(raw.isBroadhead),
    shotDistanceM: num(raw.shotDistanceM, def.shotDistanceM, 3, 600),
    windSpeedMs: num(raw.windSpeedMs, def.windSpeedMs, 0, 35),
    airTempC: num(raw.airTempC, def.airTempC, -45, 50),
    humidityPct: num(raw.humidityPct, def.humidityPct, 0, 100),
    trapType: HUNT_TRAP_PRESETS[raw.trapType] ? raw.trapType : def.trapType,
    trapCount: Math.round(num(raw.trapCount, def.trapCount, 1, 24)),
    soakHours: num(raw.soakHours, def.soakHours, 2, 72),
    bait: HUNT_BAIT_PRESETS[raw.bait] ? raw.bait : def.bait,
    hasSharpKnife: raw.hasSharpKnife !== false,
    scentMasked: Boolean(raw.scentMasked) || raw.scentProfile === 'scent_masked',
    scentProfile: SCENT_PROFILE_PRESETS[raw.scentProfile]
      ? raw.scentProfile
      : (raw.scentMasked ? 'scent_masked' : 'clean_neutral'),
    hunterSkill: num(raw.hunterSkill, def.hunterSkill, 1, 10),
    shotSkill: num(raw.shotSkill, def.shotSkill, 1, 10),
    hoursSpent: Math.max(0, round1(Number(raw.hoursSpent) || 0)),
    animalsHarvested: Math.max(0, Math.round(Number(raw.animalsHarvested) || 0)),
    totalEdibleKg: Math.max(0, round1(Number(raw.totalEdibleKg) || 0)),
    totalHarvestKcal: Math.max(0, Math.round(Number(raw.totalHarvestKcal) || 0)),
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

export function evaluateHuntingScenario(rawState) {
  const st = normalizeHuntingState(rawState);
  const modeSpec = HUNT_ACTIVITY_MODES[st.mode];
  const qSpec = HUNT_QUARRY_PRESETS[st.quarry];
  const bioSpec = HUNT_BIOME_DENSITY_PRESETS[st.biome];
  const winSpec = HUNT_WINDOW_PRESETS[st.timeWindow];
  const windSpec = HUNT_WIND_ANGLE_PRESETS[st.windAngle];
  const noiseSpec = HUNT_GROUND_NOISE_PRESETS[st.groundNoise];
  const trapSpec = HUNT_TRAP_PRESETS[st.trapType];
  const baitSpec = HUNT_BAIT_PRESETS[st.bait];

  // 1. Scent Cone & Spooking (Downwind m)
  const scentSpec = SCENT_PROFILE_PRESETS[st.scentProfile] || SCENT_PROFILE_PRESETS.clean_neutral;
  const scentMaskMult = st.scentMasked ? Math.min(0.55, scentSpec.scentMult) : scentSpec.scentMult;
  const standHeightMult = st.mode === 'blind_ambush' ? 0.52 : 1.0;
  const windCarryFactor = clamp(0.65 + st.windSpeedMs * 0.14, 0.5, 2.3);
  const scentReachM = Math.round(110 * qSpec.scentSense * windCarryFactor * windSpec.leakFrac * scentMaskMult * standHeightMult);
  const scentCompromised = st.mode !== 'snare_trap' && scentReachM > st.shotDistanceM;
  const scentSpookPen = scentCompromised ? Math.round(clamp((scentReachM - st.shotDistanceM) * 0.25, 6, 38)) : 0;

  // 2. Stalk Approach vs Trapline Math
  let approachPct = 50;
  let killOrHoldPct = 50;
  let overallSuccessPct = 50;
  let trapSizeBlocked = false;
  let trapReason = '';
  let energyWarning = '';
  let meatLossFrac = 0;

  if (st.mode === 'snare_trap') {
    const sizeRank = { small: 1, medium: 2, large: 3, heavy: 4 };
    const qRank = sizeRank[qSpec.sizeClass] || 1;
    const tRank = sizeRank[trapSpec.maxSize] || 1;
    trapSizeBlocked = qRank > tRank + 1 || (st.trapType === 'figure4_deadfall' && qRank > 1);
    const sizePenalty = trapSizeBlocked ? 999 : (qRank > tRank ? 28 : 0);
    if (trapSizeBlocked) {
      trapReason = `${trapSpec.label} cannot hold ${qSpec.label} — use Pitfall or larger trap.`;
    }

    const perTrapCycleProb = clamp(
      (trapSpec.baseCatchPct + (st.hunterSkill - 4) * 2.6 + baitSpec.bonusPct + bioSpec.bonusPct * 0.45 - sizePenalty) / 100 *
      bioSpec.mult * clamp(st.soakHours / 14, 0.25, 1.55) * (st.timeWindow === 'night_nocturnal' ? 1.2 : 1.0),
      0.01,
      0.68
    );
    const lineCatchProb = 1 - Math.pow(1 - perTrapCycleProb, st.trapCount);
    const scavLossFrac = clamp((st.soakHours > 16 ? (st.soakHours - 16) * 0.015 : 0) + baitSpec.scavRiskAdd + (st.scentMasked ? 0 : 0.04), 0, 0.48);

    approachPct = Math.round(clamp(lineCatchProb * 100, 2, 96));
    killOrHoldPct = Math.round(clamp((1 - trapSpec.chewEscapeRisk - scavLossFrac * 0.5) * 100, 15, 96));
    overallSuccessPct = trapSizeBlocked ? 0 : Math.round(clamp((approachPct * killOrHoldPct) / 100, 2, 95));
  } else {
    // Active Hunting (Stalk or Stand Ambush)
    const effectiveNoisePen = st.mode === 'blind_ambush' ? 0 : Math.round(noiseSpec.noisePen * qSpec.hearSense * (1 - (st.hunterSkill - 5) * 0.04));
    const standPatienceBonus = st.mode === 'blind_ambush' ? 14 : 0;
    const rawSpot = 44 + st.hunterSkill * 4.5 + modeSpec.mod * 5 + bioSpec.bonusPct + winSpec.modPct + windSpec.modPct + standPatienceBonus - effectiveNoisePen - scentSpookPen;
    approachPct = Math.round(clamp(rawSpot, 5, 96));

    // Shot lethality: Broadhead Archery relies on sharp cutting momentum rather than shock KE (~12x kinetic eq for vital hemorrhage!)
    const effTerminalJ = st.isBroadhead ? st.weaponEnergyJ * 15 : st.weaponEnergyJ;
    const distRatio = st.shotDistanceM / Math.max(5, st.effRangeM);
    const rangePen = distRatio > 1.0 ? clamp((distRatio - 1.0) * 42, 4, 60) : (distRatio - 0.5) * 10;
    const underPowerRatio = effTerminalJ / Math.max(10, qSpec.minEnergyJ);

    let energyKillMod = 0;
    if (underPowerRatio < 0.7) {
      energyKillMod = -Math.round((1 - underPowerRatio) * 52);
      energyWarning = `Severely Underpowered (${Math.round(st.weaponEnergyJ)} J) — high risk of non-fatal wound!`;
    } else if (underPowerRatio < 1.15) {
      energyKillMod = -8;
      energyWarning = 'Marginal Stopping Energy — needs precise vital shot placement.';
    } else {
      energyKillMod = Math.round(clamp((underPowerRatio - 1.15) * 5, 0, 14));
    }

    if (!st.isBroadhead && st.weaponEnergyJ > qSpec.overkillJ) {
      meatLossFrac = clamp(((st.weaponEnergyJ - qSpec.overkillJ) / qSpec.overkillJ) * 0.35 + 0.14, 0.12, 0.65);
      energyWarning = `Overkill Calibre: ruins ~${Math.round(meatLossFrac * 100)}% of small-game edible meat!`;
    }

    const nightShotPen = st.timeWindow === 'night_nocturnal' ? 16 : 0;
    const rawShot = 48 + st.shotSkill * 4.8 + energyKillMod - rangePen - nightShotPen;
    killOrHoldPct = Math.round(clamp(rawShot, 4, 97));
    overallSuccessPct = Math.round(clamp((approachPct * killOrHoldPct) / 100, 2, 94));
  }

  // 3. Butchering Yield & Portion Nutrition Readout (to manually enter in Survival!)
  const knifeMult = st.hasSharpKnife ? 1.0 : 0.72;
  const skillButcherMult = clamp(0.84 + (st.hunterSkill - 3) * 0.028, 0.80, 1.08);
  const perAnimalEdibleKg = round1(clamp(qSpec.liveMassKg * qSpec.edibleFrac * knifeMult * skillButcherMult * (1 - meatLossFrac), 0.25, 130));
  const totalAnimalKcal = Math.round(perAnimalEdibleKg * qSpec.kcalPerKg);
  const portion300gKcal = Math.round(0.30 * qSpec.kcalPerKg);
  const portion300gWaterMl = Math.round(300 * qSpec.waterFrac * 0.82); // ~18% moisture cooked off

  // Expected multi-catch yield on trapline (Poisson expectation when > 1 trap)
  const expectedTrapCatches = st.mode === 'snare_trap' && !trapSizeBlocked
    ? Math.max(1, Math.round((overallSuccessPct / 100) * Math.max(1, st.trapCount * 0.32)))
    : 1;

  // 4. Raw Spoilage vs Smoking Preservation
  const rawSafeHours = Math.round(clamp(165 * Math.exp(-0.118 * Math.max(-4, st.airTempC)) * (1 - clamp((st.humidityPct - 50) / 150, -0.15, 0.32)), 3, 240));
  const smokedShelfDays = st.airTempC <= 18 ? 28 : 16;

  let verdictLabel = 'Fair Odds';
  if (trapSizeBlocked) verdictLabel = 'Trap Too Small';
  else if (overallSuccessPct < 22) verdictLabel = 'Low Yield Odds';
  else if (overallSuccessPct < 45) verdictLabel = 'Challenging Hunt';
  else if (overallSuccessPct >= 65) verdictLabel = 'Prime Harvest Window';

  return {
    state: st,
    scentReachM,
    scentCompromised,
    approachPct,
    killOrHoldPct,
    overallSuccessPct,
    trapSizeBlocked,
    trapReason,
    energyWarning,
    meatLossFrac,
    perAnimalEdibleKg,
    totalAnimalKcal,
    portion300gKcal,
    portion300gWaterMl,
    expectedTrapCatches,
    rawSafeHours,
    smokedShelfDays,
    verdictLabel
  };
}

export function applyHuntingRoll(prevState, rollInput = null) {
  const st = normalizeHuntingState(prevState);
  const ev = evaluateHuntingScenario(st);
  if (ev.trapSizeBlocked) {
    const next = Object.assign({}, st, {
      lastRollOutcome: {
        roll: 0,
        overallSuccessPct: 0,
        success: false,
        harvestedCount: 0,
        summary: ev.trapReason
      }
    });
    return { state: normalizeHuntingState(next), evalRes: ev };
  }

  const roll = Number.isFinite(Number(rollInput)) && Number(rollInput) >= 1 && Number(rollInput) <= 100
    ? Math.round(Number(rollInput))
    : Math.floor(Math.random() * 100) + 1;

  const hoursDelta = st.mode === 'snare_trap' ? round1(Math.max(0.5, st.trapCount * 0.25)) : (HUNT_ACTIVITY_MODES[st.mode]?.baseHours || 3.0);
  const next = Object.assign({}, st, {
    hoursSpent: round1(st.hoursSpent + hoursDelta)
  });

  const qSpec = HUNT_QUARRY_PRESETS[st.quarry];
  let summary = '';
  let harvestedCount = 0;

  if (roll <= ev.overallSuccessPct) {
    harvestedCount = st.mode === 'snare_trap' ? ev.expectedTrapCatches : 1;
    const gainKg = round1(ev.perAnimalEdibleKg * harvestedCount);
    const gainKcal = Math.round(ev.totalAnimalKcal * harvestedCount);
    next.animalsHarvested += harvestedCount;
    next.totalEdibleKg = round1(next.totalEdibleKg + gainKg);
    next.totalHarvestKcal += gainKcal;
    summary = `Rolled ${roll} <= ${ev.overallSuccessPct}%: HARVESTED ${harvestedCount}× ${qSpec.label.split(' (')[0]} (+${gainKg} kg / +${gainKcal} kcal). Enter ~${ev.portion300gKcal} kcal & ${ev.portion300gWaterMl} mL per 300g cooked portion in Survival!`;
  } else if (roll <= ev.approachPct) {
    if (st.mode === 'snare_trap') {
      summary = `Rolled ${roll} (Near Catch <= ${ev.approachPct}%): Trap sprung but prey pulled loose or scavenged overnight.`;
    } else if (qSpec.dangerousOnWound && roll <= ev.approachPct + 5) {
      summary = `Rolled ${roll} (Spot OK <= ${ev.approachPct}%, Bad Shot): Wounded ${qSpec.label.split(' (')[0]} bolts or CHARGES! Resolve close encounter if pursuing.`;
    } else {
      summary = `Rolled ${roll} (Spotted <= ${ev.approachPct}%, Missed Shot > ${ev.overallSuccessPct}%): Clean shot missed / deflected — game bolted ${st.shotDistanceM < 50 ? 'into cover' : 'downrange'}.`;
    }
  } else {
    summary = st.mode === 'snare_trap'
      ? `Rolled ${roll} > ${ev.approachPct}%: Empty trapline after ${st.soakHours}h soak — try moving traps onto fresher runs or baited sets.`
      : `Rolled ${roll} > ${ev.approachPct}%: Game spooked before shot range (${ev.scentCompromised ? 'detected downwind scent cone' : 'heard approach / low density'}).`;
  }

  next.lastRollOutcome = {
    roll,
    overallSuccessPct: ev.overallSuccessPct,
    success: harvestedCount > 0,
    harvestedCount,
    summary
  };
  const norm = normalizeHuntingState(next);
  return { state: norm, evalRes: evaluateHuntingScenario(norm) };
}
