/**
 * Animal Handling, Horsemanship, Working K9 & Mounted Control Engine (zero DOM).
 * Universal across all eras & genres (Medieval warhorses, Wild West cavalry, Modern K9, Survival).
 *
 * Models:
 * 1. Startle Stimulus Thresholds:
 *    - Gunfire (155 dB), explosions (175 dB), fire/smoke/blood scent, predator proximity, or wounds
 *      pitted against animal training tier (`unbroken_wild` -> `cavalry_warhorse` / `elite_working_k9`).
 *    - Fresh bloodstain odor pulled from `js/appearance.js` spooks prey animals unless war-trained.
 * 2. Riding Biomechanics & Unhorsing Trauma:
 *    - Saddle/tack seat security (`bareback` -> `war_high_cantle`), rider+kit load ratio vs mount mass
 *      (warning > 22%), speed & terrain footing, and jump clearance height (`m`).
 *    - Thrown-rider impact height h_eq = h_saddle + (0.28 * v_speed²) / (2g) delegates directly to
 *      `evaluateFallImpact()` (`js/climbing.js`) and commits trauma + dismount (`mountId = null`, Prone)
 *      to `combatant.medical` (`js/medical.js`), matching `syncMountedRiders()`.
 * 3. Working K9 Command & Wild Animal De-Escalation:
 *    - Attack/bite/track/recall reliability under gunfire distraction, or calming startled/hostile animals.
 */

import { getGameSettings, scaleSkillValue } from './settings.js';
import { LANDING_SURFACE_PRESETS, evaluateFallImpact } from './climbing.js';
import { computeCombatantInventorySummary } from './inventory.js';
import { getCombatantActiveMount } from './movement.js';
import { getEffectiveNonCombatSkill } from './character-gen.js';
import { resolveCombatantAppearance } from './appearance.js';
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

export const ANIMAL_MODES = Object.freeze({
  mounted_control: {
    key: 'mounted_control',
    label: 'Mounted Control, Startle & Gunfire Steadiness',
    shortLabel: 'Mounted Control',
    isMounted: true,
    desc: 'Keep a mount steady under gunfire, explosions, fire, melee blood, or tight high-speed turns without spooking, bolting, or throwing the rider.'
  },
  mounted_jump_terrain: {
    key: 'mounted_jump_terrain',
    label: 'Mounted Obstacle Jump & Slick / Steep Terrain',
    shortLabel: 'Jump / Terrain',
    isMounted: true,
    desc: 'Clear hedges, walls, ditches, or negotiate mud/ice slopes at speed while balancing mount load ratio and footing.'
  },
  working_k9_command: {
    key: 'working_k9_command',
    label: 'Working K9 / Hound Command, Bite-Hold & Recall',
    shortLabel: 'Working K9',
    isMounted: false,
    desc: 'Direct a working dog to track, alert, engage, or execute an emergency recall off a target amidst noise or gunfire.'
  },
  calm_tame_encounter: {
    key: 'calm_tame_encounter',
    label: 'Calm, Soothe, Tame or Defuse Spooked / Wild Animal',
    shortLabel: 'Calm / Defuse',
    isMounted: false,
    desc: 'Quiet a panicked mount, defuse a guard dog, or back down a startled wild beast using body language, tone, and wind/scent discipline.'
  }
});

export const ANIMAL_SPECIES_PROFILES = Object.freeze({
  riding_horse: {
    key: 'riding_horse',
    label: 'Riding Horse / Cavalry Gelding (~500 kg, 1.55 m Saddle)',
    massKg: 500,
    saddleHeightM: 1.55,
    startleMult: 1.0,
    isPrey: true,
    canMount: true,
    maxJumpM: 1.35
  },
  destrier_warhorse: {
    key: 'destrier_warhorse',
    label: 'Heavy Destrier / Draft Warhorse (~680 kg, 1.70 m Saddle)',
    massKg: 680,
    saddleHeightM: 1.70,
    startleMult: 0.78,
    isPrey: true,
    canMount: true,
    maxJumpM: 1.10
  },
  pack_mule_pony: {
    key: 'pack_mule_pony',
    label: 'Mountain Mule / Steppe Pony (~360 kg, Surefooted)',
    massKg: 360,
    saddleHeightM: 1.30,
    startleMult: 0.85,
    isPrey: true,
    canMount: true,
    maxJumpM: 1.05
  },
  working_k9: {
    key: 'working_k9',
    label: 'Working K9 / Malinois / Shepherd (~36 kg)',
    massKg: 36,
    saddleHeightM: 0,
    startleMult: 0.72,
    isPrey: false,
    canMount: false,
    maxJumpM: 0
  },
  guard_hound: {
    key: 'guard_hound',
    label: 'Mastiff / Guard Dog / Hunting Hound (~52 kg)',
    massKg: 52,
    saddleHeightM: 0,
    startleMult: 0.90,
    isPrey: false,
    canMount: false,
    maxJumpM: 0
  },
  wild_beast: {
    key: 'wild_beast',
    label: 'Wild Animal (Wolf, Boar, Bear, Stag — High Reactivity)',
    massKg: 140,
    saddleHeightM: 0,
    startleMult: 1.35,
    isPrey: false,
    canMount: false,
    maxJumpM: 0
  }
});

export const ANIMAL_TRAINING_TIERS = Object.freeze({
  unbroken_wild: {
    key: 'unbroken_wild',
    label: 'Wild / Unbroken / Untrained (-26%)',
    modPct: -26,
    noiseResist: 0.25,
    warConditioned: false
  },
  green_skittish: {
    key: 'green_skittish',
    label: 'Green / Skittish / Freshly Broken (-12%)',
    modPct: -12,
    noiseResist: 0.50,
    warConditioned: false
  },
  trail_domestic: {
    key: 'trail_domestic',
    label: 'Domestic / Trail-Broke / Standard Pet (+0%)',
    modPct: 0,
    noiseResist: 0.75,
    warConditioned: false
  },
  cavalry_warhorse: {
    key: 'cavalry_warhorse',
    label: 'Warhorse / Cavalry / Gun-Broke Mount (+18%)',
    modPct: 18,
    noiseResist: 1.15,
    warConditioned: true
  },
  elite_working_k9: {
    key: 'elite_working_k9',
    label: 'Elite Military / Police Working K9 (+24%)',
    modPct: 24,
    noiseResist: 1.25,
    warConditioned: true
  }
});

export const ANIMAL_STIMULI = Object.freeze({
  none_calm: {
    key: 'none_calm',
    label: 'Routine / Calm Environment (45 dB, +10%)',
    db: 45,
    startlePenPct: -10,
    preyExtraPen: 0
  },
  sudden_spook: {
    key: 'sudden_spook',
    label: 'Sudden Movement / Flapping Cloth / Rattlesnake (68 dB, -8%)',
    db: 68,
    startlePenPct: 8,
    preyExtraPen: 6
  },
  crowd_shouts: {
    key: 'crowd_shouts',
    label: 'Shouting Crowd / Clashing Steel / Melee Chaos (92 dB, -16%)',
    db: 92,
    startlePenPct: 16,
    preyExtraPen: 8
  },
  fire_smoke_blood: {
    key: 'fire_smoke_blood',
    label: 'Open Fire, Heavy Smoke & Fresh Blood Scent (-24% Prey)',
    db: 80,
    startlePenPct: 18,
    preyExtraPen: 14
  },
  predator_close: {
    key: 'predator_close',
    label: 'Close Apex Predator / Wolf / Bear Scent (-28% Prey)',
    db: 72,
    startlePenPct: 14,
    preyExtraPen: 18
  },
  gunfire_close: {
    key: 'gunfire_close',
    label: 'Close Gunfire / Rifle Volleys (155 dB Acoustic Shock!)',
    db: 155,
    startlePenPct: 32,
    preyExtraPen: 12
  },
  blast_explosion: {
    key: 'blast_explosion',
    label: 'Grenade / Artillery Blast & Flash (175 dB Shockwave!)',
    db: 175,
    startlePenPct: 48,
    preyExtraPen: 16
  }
});

export const ANIMAL_TACK_PRESETS = Object.freeze({
  bareback_none: {
    key: 'bareback_none',
    label: 'Bareback / Rope Halter / No Saddle (-18% Seat)',
    seatModPct: -18,
    unhorseAdd: 18
  },
  english_light: {
    key: 'english_light',
    label: 'Light Riding Saddle & Bridle (+0%)',
    seatModPct: 0,
    unhorseAdd: 0
  },
  western_cavalry: {
    key: 'western_cavalry',
    label: 'Deep Western / Cavalry Saddle & Stirrups (+12% Seat)',
    seatModPct: 12,
    unhorseAdd: -12
  },
  knight_war_saddle: {
    key: 'knight_war_saddle',
    label: 'High-Cantle Medieval War Saddle (+18% Seat Security)',
    seatModPct: 18,
    unhorseAdd: -18
  }
});

export const ANIMAL_TERRAIN_FOOTING = Object.freeze({
  firm_turf_dirt: { key: 'firm_turf_dirt', label: 'Firm Turf / Packed Dirt Trail (+0%)', modPct: 0, landSurf: 'soil_turf' },
  paved_cobble: { key: 'paved_cobble', label: 'Cobblestone / Asphalt (Slick Shoes, Hard Fall, -8%)', modPct: -8, landSurf: 'concrete_rock' },
  deep_mud_brush: { key: 'deep_mud_brush', label: 'Deep Mud / Bog / Tangled Brush (-14%)', modPct: -14, landSurf: 'mud_gravel' },
  steep_rocky: { key: 'steep_rocky', label: 'Steep Rocky Slope / Ravine (-18%)', modPct: -18, landSurf: 'concrete_rock' },
  ice_snow: { key: 'ice_snow', label: 'Ice / Frozen Snow Crust (-24% Slip Hazard!)', modPct: -24, landSurf: 'deep_snow_brush' }
});

export const ANIMAL_SCENARIO_PRESETS = Object.freeze({
  wild_west_gunfight: {
    key: 'wild_west_gunfight',
    label: 'Wild West — Control Trail Horse Under Close Gunfire',
    sceneName: 'Gunfight Saddle Control',
    mode: 'mounted_control',
    species: 'riding_horse',
    training: 'trail_domestic',
    stimulus: 'gunfire_close',
    tack: 'western_cavalry',
    footing: 'firm_turf_dirt',
    speedMs: 8.5,
    jumpHeightM: 0,
    animalWounded: false,
    handlerBloodstained: false,
    notes: '155 dB rifle shots near a non-warhorse trail mount risk an immediate shy, bolt, or bucking throw.'
  },
  medieval_warhorse_charge: {
    key: 'medieval_warhorse_charge',
    label: 'Medieval — Destrier Warhorse Charge Through Smoke & Steel',
    sceneName: 'Heavy Cavalry Charge',
    mode: 'mounted_control',
    species: 'destrier_warhorse',
    training: 'cavalry_warhorse',
    stimulus: 'fire_smoke_blood',
    tack: 'knight_war_saddle',
    footing: 'firm_turf_dirt',
    speedMs: 12.0,
    jumpHeightM: 0,
    animalWounded: false,
    handlerBloodstained: true,
    notes: 'War-conditioned destrier + high-cantle saddle holds steady through melee smoke and blood unless wounded.'
  },
  hedge_jump_pursuit: {
    key: 'hedge_jump_pursuit',
    label: 'Cross-Country Pursuit — Jump 1.15 m Stone Wall at Gallop',
    sceneName: 'Galloping Stone Wall Jump',
    mode: 'mounted_jump_terrain',
    species: 'riding_horse',
    training: 'trail_domestic',
    stimulus: 'none_calm',
    tack: 'english_light',
    footing: 'deep_mud_brush',
    speedMs: 11.0,
    jumpHeightM: 1.15,
    animalWounded: false,
    handlerBloodstained: false,
    notes: 'Heavy mud takeoff + 1.15 m wall tests horse clearance; clipping the wall triggers a high-speed rotational fall!'
  },
  k9_gunfire_recall: {
    key: 'k9_gunfire_recall',
    label: 'Tactical K9 — Emergency Bite Recall Under Gunfire',
    sceneName: 'K9 Combat Recall Command',
    mode: 'working_k9_command',
    species: 'working_k9',
    training: 'elite_working_k9',
    stimulus: 'gunfire_close',
    tack: 'english_light',
    footing: 'firm_turf_dirt',
    speedMs: 0,
    jumpHeightM: 0,
    animalWounded: false,
    handlerBloodstained: false,
    notes: 'Calling a high-drive Malinois off a live suspect while gunfire cracks nearby.'
  },
  calm_startled_bear: {
    key: 'calm_startled_bear',
    label: 'Wilderness — De-Escalate Startled Wild Predator / Guard Beast',
    sceneName: 'Wild Animal Stand-Off Calm',
    mode: 'calm_tame_encounter',
    species: 'wild_beast',
    training: 'unbroken_wild',
    stimulus: 'sudden_spook',
    tack: 'bareback_none',
    footing: 'firm_turf_dirt',
    speedMs: 0,
    jumpHeightM: 0,
    animalWounded: false,
    handlerBloodstained: false,
    notes: 'Slow posture, non-threatening gaze, and calm voice to prevent a defensive charge or mauling.'
  },
  custom: {
    key: 'custom',
    label: 'Custom Animal Handling / Riding Scenario',
    sceneName: 'Custom Animal Handling',
    mode: 'mounted_control',
    species: 'riding_horse',
    training: 'trail_domestic',
    stimulus: 'sudden_spook',
    tack: 'western_cavalry',
    footing: 'firm_turf_dirt',
    speedMs: 6.0,
    jumpHeightM: 0,
    animalWounded: false,
    handlerBloodstained: false,
    notes: 'Custom animal handling, horsemanship, or K9 scenario.'
  }
});

export function createDefaultAnimalHandlingState() {
  const p = ANIMAL_SCENARIO_PRESETS.wild_west_gunfight;
  return {
    preset: p.key,
    sceneName: p.sceneName,
    mode: p.mode,
    species: p.species,
    training: p.training,
    stimulus: p.stimulus,
    tack: p.tack,
    footing: p.footing,
    handlerSkill: 5,
    handlerAgility: 5,
    handlerStrength: 5,
    riderBodyKg: 78,
    riderKitKg: 14,
    mountMassKg: ANIMAL_SPECIES_PROFILES[p.species].massKg,
    speedMs: p.speedMs,
    jumpHeightM: p.jumpHeightM,
    animalWounded: p.animalWounded,
    handlerBloodstained: p.handlerBloodstained,
    notes: p.notes,
    lastRollOutcome: null
  };
}

export function normalizeAnimalHandlingState(raw) {
  const def = createDefaultAnimalHandlingState();
  if (!raw || typeof raw !== 'object') return def;
  const pick = (k, map, fb) => (map[k] ? k : fb);
  const num = (v, min, max, fb) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  const species = pick(raw.species, ANIMAL_SPECIES_PROFILES, def.species);
  return {
    preset: pick(raw.preset, ANIMAL_SCENARIO_PRESETS, def.preset),
    sceneName: String(raw.sceneName || def.sceneName).slice(0, 96),
    mode: pick(raw.mode, ANIMAL_MODES, def.mode),
    species,
    training: pick(raw.training, ANIMAL_TRAINING_TIERS, def.training),
    stimulus: pick(raw.stimulus, ANIMAL_STIMULI, def.stimulus),
    tack: pick(raw.tack, ANIMAL_TACK_PRESETS, def.tack),
    footing: pick(raw.footing, ANIMAL_TERRAIN_FOOTING, def.footing),
    handlerSkill: round1(num(raw.handlerSkill, 1, 10, def.handlerSkill)),
    handlerAgility: round1(num(raw.handlerAgility, 1, 10, def.handlerAgility)),
    handlerStrength: round1(num(raw.handlerStrength, 1, 10, def.handlerStrength)),
    riderBodyKg: round1(num(raw.riderBodyKg, 30, 180, def.riderBodyKg)),
    riderKitKg: round1(num(raw.riderKitKg, 0, 100, def.riderKitKg)),
    mountMassKg: round1(num(raw.mountMassKg, 15, 1200, ANIMAL_SPECIES_PROFILES[species].massKg)),
    speedMs: round1(num(raw.speedMs, 0, 20, def.speedMs)),
    jumpHeightM: round2(num(raw.jumpHeightM, 0, 2.5, def.jumpHeightM)),
    animalWounded: Boolean(raw.animalWounded),
    handlerBloodstained: Boolean(raw.handlerBloodstained),
    notes: String(raw.notes || '').slice(0, 320),
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

/**
 * Pull Handler Skill, Agility, Strength, Body+Kit weight, Bloodstain state & linked Active Mount from combatant.
 */
export function buildAnimalPullFromScene(prevState, handler, db) {
  const cur = normalizeAnimalHandlingState(prevState);
  if (handler) {
    const caps = computeEffectiveCapabilities(handler, db);
    const inv = computeCombatantInventorySummary(handler, db);
    const ap = resolveCombatantAppearance(handler);
    cur.handlerSkill = getEffectiveNonCombatSkill(handler, 'animals', db, 5);
    cur.handlerAgility = clamp(Math.round((caps.effectiveAgility || handler.agility || 5) * 2) / 2, 1, 10);
    cur.handlerStrength = clamp(Math.round((caps.effectiveStrength || handler.strength || 5) * 2) / 2, 1, 10);
    cur.riderBodyKg = round1(Number(handler.massKg) || 78);
    cur.riderKitKg = round1(Number(inv?.totalCarriedKg) || 0);
    cur.handlerBloodstained = Boolean(ap.bloodstained);

    const mount = getCombatantActiveMount(handler, db);
    if (mount) {
      cur.mountMassKg = round1(Number(mount.massKg) || 500);
      cur.animalWounded = Boolean((mount.medical?.wounds || []).length > 0 || (mount.medical?.painLoad || 0) >= 18);
      if (mount.species === 'horse') {
        cur.species = cur.mountMassKg >= 600 ? 'destrier_warhorse' : 'riding_horse';
      }
    }
  }
  return normalizeAnimalHandlingState(cur);
}

/**
 * Evaluate Animal Control %, Unhorsing / Bolt / Attack Risk %, Load Ratio, and Throw Impact Kinematics.
 */
export function evaluateAnimalHandlingScenario(rawState) {
  const s = normalizeAnimalHandlingState(rawState);
  const mode = ANIMAL_MODES[s.mode];
  const sp = ANIMAL_SPECIES_PROFILES[s.species];
  const tr = ANIMAL_TRAINING_TIERS[s.training];
  const stim = ANIMAL_STIMULI[s.stimulus];
  const tack = ANIMAL_TACK_PRESETS[s.tack];
  const foot = ANIMAL_TERRAIN_FOOTING[s.footing];
  const effSkill = clamp(scaleSkillValue(s.handlerSkill, getGameSettings()), 1, 10);

  const warnings = [];
  const factors = [`Skill ${effSkill.toFixed(1)}`, tr.key.replace(/_/g, ' ')];

  // Effective startle shock scaled by species reactivity & training noise resistance
  const preyAdd = sp.isPrey && !tr.warConditioned ? stim.preyExtraPen : Math.round(stim.preyExtraPen * 0.25);
  const bloodPen = (s.handlerBloodstained && sp.isPrey && !tr.warConditioned) ? 12 : (s.handlerBloodstained && !sp.isPrey && !tr.warConditioned ? 8 : 0);
  const woundPen = s.animalWounded ? 22 : 0;
  const rawStartlePen = Math.round(((stim.startlePenPct + preyAdd) * sp.startleMult) / Math.max(0.4, tr.noiseResist));

  // Mounted load ratio & lateral speed balance
  const totalRiderKg = round1(s.riderBodyKg + s.riderKitKg);
  const loadPct = round1((totalRiderKg / Math.max(20, s.mountMassKg)) * 100);
  const overloadPen = mode.isMounted && loadPct > 20 ? Math.min(30, Math.round((loadPct - 20) * 1.8)) : 0;
  const speedPen = mode.isMounted && s.speedMs > 6 ? Math.round((s.speedMs - 6) * 1.6) : 0;
  const seatMod = mode.isMounted ? tack.seatModPct + Math.round((s.handlerAgility - 5) * 2.5) : 0;
  const footingMod = mode.isMounted ? foot.modPct : 0;

  // Obstacle jump clearance physics (mounted_jump_terrain)
  let jumpPen = 0;
  if (s.mode === 'mounted_jump_terrain' && s.jumpHeightM > 0) {
    const ratio = s.jumpHeightM / Math.max(0.4, sp.maxJumpM || 1.2);
    if (ratio > 1.15) {
      jumpPen = 42;
      warnings.push(`Obstacle (${s.jumpHeightM} m) exceeds horse clearance limit (~${sp.maxJumpM} m) — high refusal or rotational fall hazard!`);
    } else if (ratio > 0.85) {
      jumpPen = Math.round((ratio - 0.75) * 55);
    }
    if (s.speedMs < 5.0 && s.jumpHeightM >= 0.8) {
      jumpPen += 14;
      warnings.push('Too little approach speed (< 5 m/s) for a clean leap — horse likely to refuse!');
    }
  }

  const rawControl = 60 + (effSkill - 5) * 6.8 + tr.modPct + seatMod + footingMod - rawStartlePen - bloodPen - woundPen - overloadPen - speedPen - jumpPen;
  const controlPct = Math.round(clamp(rawControl, 4, 97));

  // Unhorsing / Throw / Attack severity when failing
  const unhorseEquivDropM = mode.isMounted
    ? round2(Math.max(1.1, (sp.saddleHeightM || 1.5) + (0.28 * s.speedMs * s.speedMs) / (2 * G) + (s.jumpHeightM > 0 ? s.jumpHeightM * 0.45 : 0)))
    : 0;
  const throwRiskOnFailPct = mode.isMounted
    ? Math.round(clamp(32 + tack.unhorseAdd + Math.round(s.speedMs * 2.4) + (s.animalWounded ? 16 : 0) + (s.jumpHeightM > 0.8 ? 20 : 0) - (s.handlerAgility - 5) * 3, 8, 95))
    : Math.round(clamp(24 + (s.species === 'wild_beast' ? 28 : 0) + (s.animalWounded ? 20 : 0) - (effSkill - 5) * 3, 5, 90));

  if (mode.isMounted && loadPct > 22) {
    warnings.push(`Heavy Rider + Kit (${totalRiderKg} kg = ${loadPct}% of ${s.mountMassKg} kg mount; >22% fatigues horse & hurts agility).`);
  }
  if (bloodPen > 0) {
    warnings.push(sp.isPrey
      ? 'Handler smells strongly of fresh blood — spooks non-warhorse prey mounts (-12%).'
      : 'Fresh blood scent agitates untrained predators/guard dogs (-8%).');
  }
  if (s.animalWounded) {
    warnings.push('Animal is wounded/in pain (-22% control) — expect bolting, rearing, or defensive biting!');
  }

  if (rawStartlePen > 0) factors.push(`Startle -${rawStartlePen}%`);
  if (seatMod !== 0) factors.push(`Seat/Agi ${seatMod > 0 ? '+' : ''}${seatMod}%`);
  if (overloadPen > 0) factors.push(`Overload -${overloadPen}%`);
  if (jumpPen > 0) factors.push(`Jump -${jumpPen}%`);

  let verdict = 'Firm Animal Control';
  let verdictTone = 'ok';
  if (controlPct < 40) { verdict = mode.isMounted ? 'HIGH BOLT / THROW RISK' : 'LIKELY REFUSAL / ATTACK'; verdictTone = 'danger'; }
  else if (controlPct < 68) { verdict = 'Restless / Skittish'; verdictTone = 'warn'; }

  return {
    mode: s.mode,
    state: s,
    effSkill: round1(effSkill),
    controlPct,
    throwRiskOnFailPct,
    totalRiderKg,
    loadPct,
    unhorseEquivDropM,
    landingSurfaceKey: foot.landSurf,
    physicsLabel: mode.isMounted
      ? `Load ${loadPct}% (${totalRiderKg}/${s.mountMassKg} kg) • ${s.speedMs} m/s • Throw Eq. ${unhorseEquivDropM} m`
      : `Stimulus ${stim.db} dB • Training ${tr.key.replace(/_/g, ' ')} • ${sp.massKg} kg`,
    factors,
    warnings,
    verdict,
    verdictTone
  };
}

/**
 * Resolve one Animal Handling / Riding check (d100), computing Spook / Bolt / Unhorse Fall Trauma or Animal Bite/Kick.
 */
export function resolveAnimalHandlingRoll(rawState, rawRoll = null, rng = Math.random) {
  const ev = evaluateAnimalHandlingScenario(rawState);
  const next = Object.assign({}, ev.state);
  const mode = ANIMAL_MODES[next.mode];
  const hasCustom = rawRoll !== null && rawRoll !== '' && Number.isFinite(Number(rawRoll)) && Number(rawRoll) >= 1 && Number(rawRoll) <= 100;
  const roll = hasCustom ? Math.round(Number(rawRoll)) : (Math.floor((rng || Math.random)() * 100) + 1);
  const r2 = Math.floor((rng || Math.random)() * 100) + 1;

  const success = roll <= ev.controlPct;
  const crit = roll <= Math.max(4, Math.round(ev.controlPct * 0.16));

  let tier = 'held';
  let unhorsed = false;
  let impactRes = null;
  let detail = '';

  if (success) {
    tier = crit ? 'masterful' : 'held';
    if (next.mode === 'mounted_jump_terrain') {
      detail = crit
        ? `Effortless leap over ${next.jumpHeightM} m obstacle at ${next.speedMs} m/s — maintained stride and balance!`
        : `Cleared the ${next.jumpHeightM} m obstacle / terrain cleanly without breaking seat.`;
    } else if (next.mode === 'working_k9_command') {
      detail = `K9 obeyed immediately despite ${ANIMAL_STIMULI[next.stimulus].db} dB distractions.`;
    } else if (next.mode === 'calm_tame_encounter') {
      detail = `Animal lowered its ears / relaxed posture — calmed cleanly without fleeing or striking.`;
    } else {
      detail = `Mount held firm under ${ANIMAL_STIMULI[next.stimulus].label.split(' (')[0]} — rider retains full control & aim.`;
    }
  } else {
    const severeFail = r2 <= ev.throwRiskOnFailPct || roll >= 95;
    if (mode.isMounted) {
      if (severeFail) {
        tier = 'unhorsed';
        unhorsed = true;
        impactRes = evaluateFallImpact({
          dropHeightM: ev.unhorseEquivDropM,
          bodyMassKg: next.riderBodyKg,
          carriedKg: next.riderKitKg,
          agility: next.handlerAgility,
          strength: next.handlerStrength,
          landingSurface: ev.landingSurfaceKey,
          breakfallAttempt: true,
          breakfallSucceeded: r2 > ev.throwRiskOnFailPct * 0.5 && roll < 96
        });
        detail = `UNHORSED / THROWN FROM SADDLE! (Eq. ${ev.unhorseEquivDropM} m fall @ ${next.speedMs} m/s → ${impactRes.decelG} G) — ${impactRes.woundSpec.summary}. Click Apply → Medical to dismount & apply trauma.`;
      } else {
        tier = 'spook_bolt';
        detail = `MOUNT SPOOKED / BOLTED! Rider kept their seat, but mount shied/bolted 10–25 m off-line (aim/actions disrupted this beat).`;
      }
    } else if (next.mode === 'working_k9_command') {
      tier = severeFail ? 'fixated' : 'delayed';
      detail = severeFail
        ? `K9 IGNORED COMMAND — fixated on target / spooked by noise; requires physical handler intervention!`
        : `K9 hesitated under noise — delayed 2–4 s before obeying.`;
    } else {
      tier = severeFail ? 'attacked' : 'fled';
      detail = severeFail
        ? `DEFENSIVE LASH / KICK / BITE! Animal lunged or kicked at handler (click Apply → Medical for blunt/bite trauma).`
        : `Animal bolted away — encounter defused without injury, but animal fled.`;
    }
  }

  const outcome = {
    tier,
    success,
    unhorsed,
    impactRes,
    roll,
    isAuto: !hasCustom,
    chancePct: ev.controlPct,
    summary: `${tier === 'masterful' ? 'MASTERFUL' : tier === 'held' ? 'CONTROL HELD' : tier === 'unhorsed' ? 'UNHORSED!' : tier === 'spook_bolt' ? 'SPOOK / BOLT' : tier === 'attacked' ? 'ANIMAL STRIKE!' : 'FAILED'} (${hasCustom ? 'Roll' : 'Auto'} ${roll} ${success ? '≤' : '>'} ${ev.controlPct}%) — ${detail}`
  };
  next.lastRollOutcome = outcome;
  return { state: normalizeAnimalHandlingState(next), evalRes: ev, outcome };
}

/**
 * Commit Unhorsing (clears `mountId`, sets Prone, applies fall impact trauma) or Animal Kick/Bite onto combatant.medical.
 */
export function applyAnimalOutcomeToCombatant(combatant, rawState, outcome = null) {
  if (!combatant) return null;
  const ev = evaluateAnimalHandlingScenario(rawState);
  const res = outcome || ev.state.lastRollOutcome;
  if (!res) return { applied: false, note: 'Resolve a check first before applying trauma.' };

  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  const med = combatant.medical;
  if (med.consciousness === 'dead') {
    return { applied: false, note: `${combatant.name} is deceased.` };
  }

  const notes = [];
  if (res.unhorsed) {
    if (combatant.mountId) {
      combatant.mountId = null;
      notes.push('Dismounted (mountId cleared)');
    }
    combatant.posture = 'Prone';
    combatant.aimState = null;
    if (res.impactRes?.woundSpec) {
      const wSpec = Object.assign({}, res.impactRes.woundSpec, {
        label: `Thrown from Mount (${ev.unhorseEquivDropM} m eq. @ ${ev.state.speedMs} m/s)`
      });
      applyWoundSpecToCombatant(combatant, wSpec, null);
      notes.push(wSpec.summary);
    }
  } else if (res.tier === 'attacked') {
    const sp = ANIMAL_SPECIES_PROFILES[ev.state.species];
    const isKick = sp.isPrey;
    const wSpec = {
      label: isKick ? `${sp.label.split(' (')[0]} Kick` : `${sp.label.split(' (')[0]} Bite / Maul`,
      hitZone: isKick ? 'Thorax / Abdomen' : 'Forearm / Leg',
      summary: isKick ? 'Heavy Equine Hoof Kick (Blunt Trauma)' : 'Defensive Animal Bite Laceration',
      incapPct: isKick ? 34 : 22,
      unconsciousPct: isKick ? 12 : 4,
      bleedExtremityMlSec: isKick ? 0 : 1.6,
      bleedPackableMlSec: 0,
      bleedInternalMlSec: isKick ? 1.2 : 0,
      painAdd: isKick ? 32 : 24,
      concussionAdd: isKick ? 12 : 0,
      flags: [isKick ? 'Blunt Hoof Impact' : 'Animal Bite Puncture']
    };
    applyWoundSpecToCombatant(combatant, wSpec, null);
    notes.push(wSpec.summary);
  } else {
    notes.push('No physical injury to apply');
  }

  recomputeVitalsSnapshot(med);
  return {
    applied: true,
    note: `${combatant.name}: ${notes.join(' • ')}`
  };
}
