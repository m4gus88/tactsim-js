/**
 * Physical Capability Profile Calculator (zero DOM).
 * Translates Strength, Agility, Endurance, body mass, species anatomy, carried kit,
 * active wounds/limbs, and fatigue state into concrete tabletop benchmarks:
 * lift/carry/drag kg, pace speeds, jump distance, reaction ms, sprint duration/distance,
 * aerobic sustain, recovery rate, and breath-hold resistance.
 */

import { getSpeciesSpec, getLostLimbStats, normalizePostureForSpecies } from './species.js';
import { computeEncumbranceProfile, computeCombatantInventorySummary } from './inventory.js';
import { computeCombatantMoveSpeedMs } from './movement.js';
import { stepFatigueAndAdrenaline, createDefaultFatigueState } from './fatigue.js';
import { computeEffectiveCapabilities, buildEffectiveCombatant } from './medical.js';
import { computeMaxThrowSpeedMs } from './explosives.js';
import { computeGrapplePower } from './grappling.js';

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

function round2(val) {
  return Math.round((Number(val) || 0) * 100) / 100;
}

function simulateSprintEnduranceSec({ combatant, medSnapshot, spSpec, encumbrance, terrainMoveMult = 1.0 }) {
  const f0 = medSnapshot?.fatigue || createDefaultFatigueState();
  if ((medSnapshot?.consciousness || 'conscious') !== 'conscious') return 0;
  if (f0.anaerobicReservePct < 10 || f0.aerobicFatiguePct >= 92) return 0;

  const medSim = {
    consciousness: 'conscious',
    fatigue: Object.assign({}, f0)
  };
  const spO2 = medSnapshot?.vitals?.spO2Pct ?? 98;
  const maxV = Math.max(1000, medSnapshot?.bloodVolumeMaxMl ?? 5200);
  const lossFrac = (medSnapshot?.bloodLossMl ?? 0) / maxV;

  let t = 0;
  const dt = 0.5;
  while (t < 180 && medSim.fatigue.anaerobicReservePct >= 10 && medSim.fatigue.aerobicFatiguePct < 92) {
    stepFatigueAndAdrenaline({
      combatant,
      med: medSim,
      dtSec: dt,
      spSpec,
      encumbrance,
      spO2Pct: spO2,
      lossFrac,
      activityCtx: { moving: true, movePace: 'sprint', terrainMoveMult }
    });
    t += dt;
  }
  return round1(t);
}

function simulateJogEnduranceMin({ combatant, medSnapshot, spSpec, encumbrance, terrainMoveMult = 1.0 }) {
  const f0 = medSnapshot?.fatigue || createDefaultFatigueState();
  if ((medSnapshot?.consciousness || 'conscious') !== 'conscious') return { minutes: 0, sustainable: false };
  if (f0.aerobicFatiguePct >= 55) return { minutes: 0, sustainable: false };

  const medSim = {
    consciousness: 'conscious',
    fatigue: Object.assign({}, f0)
  };
  const spO2 = medSnapshot?.vitals?.spO2Pct ?? 98;
  const maxV = Math.max(1000, medSnapshot?.bloodVolumeMaxMl ?? 5200);
  const lossFrac = (medSnapshot?.bloodLossMl ?? 0) / maxV;

  // Test up to 60 minutes in 5s steps (stepFatigueAndAdrenaline overload is linear for sustained load)
  let t = 0;
  const dt = 5.0;
  let depleted = false;
  while (t < 3600) {
    stepFatigueAndAdrenaline({
      combatant,
      med: medSim,
      dtSec: dt,
      spSpec,
      encumbrance,
      spO2Pct: spO2,
      lossFrac,
      activityCtx: { moving: true, movePace: 'tactical', terrainMoveMult }
    });
    t += dt;
    if (medSim.fatigue.aerobicFatiguePct >= 55 || medSim.fatigue.anaerobicReservePct < 10) {
      depleted = true;
      break;
    }
  }
  return {
    minutes: round1(t / 60),
    sustainable: !depleted
  };
}

function simulateAnaerobicRecoverySec({ combatant, medSnapshot, spSpec, encumbrance }) {
  const medSim = {
    consciousness: medSnapshot?.consciousness === 'dead' ? 'dead' : 'conscious',
    fatigue: Object.assign({}, medSnapshot?.fatigue || createDefaultFatigueState(), {
      anaerobicReservePct: 10,
      oxygenDebtPct: 60
    })
  };
  if (medSim.consciousness === 'dead') return 0;

  const spO2 = medSnapshot?.vitals?.spO2Pct ?? 98;
  const maxV = Math.max(1000, medSnapshot?.bloodVolumeMaxMl ?? 5200);
  const lossFrac = (medSnapshot?.bloodLossMl ?? 0) / maxV;

  let t = 0;
  const dt = 0.5;
  while (t < 240 && medSim.fatigue.anaerobicReservePct < 90) {
    stepFatigueAndAdrenaline({
      combatant: Object.assign({}, combatant, { posture: 'Standing' }),
      med: medSim,
      dtSec: dt,
      spSpec,
      encumbrance,
      spO2Pct: spO2,
      lossFrac,
      activityCtx: { moving: false, movePace: 'none' }
    });
    t += dt;
  }
  return round1(t);
}

function estimateThrowRangeM(strength, heightCm, massKg, canThrow, gravityG = 1.0) {
  if (!canThrow) return 0;
  const vMax = computeMaxThrowSpeedMs(
    { strength, heightCm, posture: 'Standing' },
    { totalMassG: massKg * 1000 }
  );
  const effG = 9.80665 * clamp(Number.isFinite(Number(gravityG)) ? Number(gravityG) : 1.0, 0.05, 5.0);
  // 43 deg release ballistic range with ~13% air drag loss for compact thrown objects
  return round1((vMax * vMax * 0.997 / effG) * (gravityG < 0.5 ? 0.94 : 0.87));
}

function computeStateMetrics({
  combatant,
  str,
  agi,
  end,
  massKg,
  heightCm,
  spSpec,
  encumbrance,
  walkMs,
  jogMs,
  sprintMs,
  crawlMs,
  actionSpeedMult,
  reactDelayAddSec,
  armMult,
  legMult,
  breathMult,
  canAct,
  medSnapshot,
  terrainMoveMult = 1.0,
  grapplePower = 0,
  gravityG = 1.0
}) {
  const bodyScale = clamp(Math.pow(massKg / 78, spSpec.isAnimal ? 0.72 : 0.68), 0.35, 3.8);
  const limbPullFactor = canAct ? (spSpec.isAnimal ? legMult : armMult * (0.45 + 0.55 * legMult)) : 0;

  const gScale = clamp(Number.isFinite(Number(gravityG)) ? Number(gravityG) : 1.0, 0.05, 5.0);
  // Lift/Carry capacities represent mass lifted against local gravity (Earth-kg equivalent scaled by 1/g for weight balance)
  const liftGravMult = clamp(1 / gScale, 0.25, 4.0);
  // Two-hand deadlift / heavy lift (kg): str=5 @ 78kg -> ~128 kg; str=10 -> ~228 kg
  const rawTwoHandLiftKg = (0.45 + 0.22 * Math.pow(str, 1.05)) * (bodyScale * 78) * (spSpec.isAnimal ? 1.15 : 1.0) * liftGravMult;
  const twoHandLiftKg = round1(rawTwoHandLiftKg * limbPullFactor);

  // One-hand strict lift / overhead hold (kg): animals don't have hand lifts
  const oneHandArmOk = canAct && !spSpec.isAnimal && armMult > 0;
  const rawOneHandLiftKg = encumbrance.baseLoadKg * 1.95 * (armMult >= 0.99 ? 1.0 : 0.92) * liftGravMult;
  const oneHandLiftKg = oneHandArmOk ? round1(rawOneHandLiftKg * (0.65 + 0.35 * legMult)) : 0;

  const carryCapacityKg = round1(twoHandLiftKg * 0.68);
  const dragCapacityKg = round1(twoHandLiftKg * (spSpec.isAnimal ? 1.05 : 0.92));

  const encThresholds = {
    baseLoadKg: round1(encumbrance.baseLoadKg),
    minimalMaxKg: round1(encumbrance.baseLoadKg * 0.5),
    lightMaxKg: round1(encumbrance.baseLoadKg * 1.2),
    mediumMaxKg: round1(encumbrance.baseLoadKg * 2.5),
    heavyMaxKg: round1(encumbrance.baseLoadKg * 4.0)
  };

  // Standing broad jump & vertical leap
  const jumpHeightScale = clamp(heightCm / (spSpec.refHeightCm || 175), 0.7, 1.35);
  const agiJumpFactor = 0.62 + 0.088 * agi;
  const strJumpFactor = 0.80 + 0.04 * str;
  const encJumpMult = clamp(encumbrance.moveEncMult, 0.2, 1.0);
  const rawBroadM = (spSpec.isAnimal ? 2.4 : 1.92) * agiJumpFactor * strJumpFactor * encJumpMult * jumpHeightScale * clamp(1 / Math.pow(gScale, 0.78), 0.3, 4.5);
  const rawVertCm = (spSpec.isAnimal ? 62 : 39) * agiJumpFactor * strJumpFactor * encJumpMult * clamp(1 / gScale, 0.25, 5.5);
  const jumpPossible = canAct && legMult >= 0.85;
  const broadJumpM = jumpPossible ? round2(clamp(rawBroadM, 0.4, 24.0)) : 0;
  const verticalJumpCm = jumpPossible ? Math.round(clamp(rawVertCm, 8, 950)) : 0;

  // Choice visual-motor reaction time & posture transitions
  const baseReactionMs = Math.round(clamp(360 - 19 * agi + reactDelayAddSec * 1000, 145, 750));
  const moveDomainSpeed = clamp(actionSpeedMult, 0.18, 1.6);
  const dropProneSec = canAct ? round2(0.58 / clamp(0.65 + 0.35 * moveDomainSpeed, 0.3, 1.5)) : 0;
  const standUpSec = canAct && legMult > 0 ? round2(1.05 / (moveDomainSpeed * (0.4 + 0.6 * legMult))) : 0;

  const canThrow = canAct && !spSpec.isAnimal && armMult > 0;
  const throw400gM = estimateThrowRangeM(str, heightCm, 0.40, canThrow, gScale);
  const throw2kgM = estimateThrowRangeM(str, heightCm, 2.00, canThrow, gScale);

  const sprintDurationSec = sprintMs > 0
    ? simulateSprintEnduranceSec({ combatant, medSnapshot, spSpec, encumbrance, terrainMoveMult })
    : 0;
  const sprintDistanceM = round1(sprintDurationSec * sprintMs);
  const jogSpec = jogMs > 0
    ? simulateJogEnduranceMin({ combatant, medSnapshot, spSpec, encumbrance, terrainMoveMult })
    : { minutes: 0, sustainable: false };
  const recoverySec = simulateAnaerobicRecoverySec({ combatant, medSnapshot, spSpec, encumbrance });
  const breathHoldSec = canAct
    ? Math.round(clamp((26 + end * 6.8) * breathMult, 8, 160))
    : 0;

  return {
    str: round1(str),
    agi: round1(agi),
    end: round1(end),
    encumbrance,
    encThresholds,
    oneHandLiftKg,
    twoHandLiftKg,
    carryCapacityKg,
    dragCapacityKg,
    throw400gM,
    throw2kgM,
    grapplePower,
    speeds: {
      walkMs,
      walkKmh: round1(walkMs * 3.6),
      jogMs,
      jogKmh: round1(jogMs * 3.6),
      sprintMs,
      sprintKmh: round1(sprintMs * 3.6),
      crawlMs,
      crawlKmh: round1(crawlMs * 3.6)
    },
    broadJumpM,
    verticalJumpCm,
    reactionMs: baseReactionMs,
    dropProneSec,
    standUpSec,
    actionSpeedPct: Math.round(actionSpeedMult * 100),
    sprintDurationSec,
    sprintDistanceM,
    jogMinutes: jogSpec.minutes,
    jogSustainable: jogSpec.sustainable,
    anaerobicRecoverySec: recoverySec,
    breathHoldSec
  };
}

/**
 * Compute baseline (healthy, rested, unloaded Standing) vs. live effective
 * physical capabilities for any human or animal combatant.
 */
export function computePhysicalProfile(combatant, dbOrCarried = null) {
  if (!combatant) return null;
  const spSpec = getSpeciesSpec(combatant);
  const massKg = Number.isFinite(combatant.massKg) && combatant.massKg > 0 ? combatant.massKg : (spSpec.defaultMassKg || 78);
  const heightCm = Number.isFinite(combatant.heightCm) && combatant.heightCm > 0 ? combatant.heightCm : (spSpec.refHeightCm || 175);

  const baseStr = clamp(Number.isFinite(combatant.strength) ? combatant.strength : (spSpec.defaultStrength ?? 5), 1, 10);
  const baseAgi = clamp(Number.isFinite(combatant.agility) ? combatant.agility : (spSpec.defaultAgility ?? 5), 1, 10);
  const baseEnd = clamp(Number.isFinite(combatant.endurance) ? combatant.endurance : (spSpec.defaultEndurance ?? 5), 1, 10);

  // 1. Clean Rested & Unloaded Baseline Standing Combatant
  const baselineChar = Object.assign({}, combatant, {
    posture: normalizePostureForSpecies(spSpec.key, 'Standing'),
    strength: baseStr,
    agility: baseAgi,
    endurance: baseEnd,
    massKg,
    heightCm,
    medical: null
  });
  const baseEnc = computeEncumbranceProfile({
    strength: baseStr,
    massKg,
    carriedKg: 0,
    isAnimal: spSpec.isAnimal
  });
  const baseCaps = computeEffectiveCapabilities(baselineChar, 0);
  const baseCrawlChar = Object.assign({}, baselineChar, { posture: 'Prone' });
  const baseCrawlCaps = computeEffectiveCapabilities(baseCrawlChar, 0);

  const gravityG = clamp(Number.isFinite(Number(dbOrCarried?.environment?.gravityG)) ? Number(dbOrCarried.environment.gravityG) : 1.0, 0.05, 5.0);
  const baseline = computeStateMetrics({
    combatant: baselineChar,
    str: baseStr,
    agi: baseAgi,
    end: baseEnd,
    massKg,
    heightCm,
    spSpec,
    encumbrance: baseEnc,
    walkMs: computeCombatantMoveSpeedMs(baselineChar, 'walk', baseCaps),
    jogMs: computeCombatantMoveSpeedMs(baselineChar, 'tactical', baseCaps),
    sprintMs: computeCombatantMoveSpeedMs(baselineChar, 'sprint', baseCaps),
    crawlMs: computeCombatantMoveSpeedMs(baseCrawlChar, 'walk', baseCrawlCaps),
    actionSpeedMult: baseCaps.speedByDomain?.movement ?? 1.0,
    reactDelayAddSec: baseCaps.reactDelayAddSec || 0,
    armMult: 1.0,
    legMult: 1.0,
    breathMult: 1.0,
    canAct: true,
    medSnapshot: null,
    terrainMoveMult: 1.0,
    grapplePower: computeGrapplePower(baselineChar),
    gravityG
  });

  // 2. Live Effective State (Carried Kit + Wounds + Limbs + Fatigue + Active Terrain)
  const carriedKg = Number.isFinite(dbOrCarried)
    ? dbOrCarried
    : computeCombatantInventorySummary(combatant, dbOrCarried).totalCarriedKg;
  const liveCaps = computeEffectiveCapabilities(combatant, dbOrCarried);
  const liveEff = buildEffectiveCombatant(combatant, dbOrCarried);
  const med = combatant.medical || {};
  const lost = getLostLimbStats(combatant);

  let armMult = 1.0;
  if (!spSpec.isAnimal) {
    if (med.armsDisabled && lost.lostArms.length === 0) armMult = 0.25;
    if (lost.lostArms.length === 1) armMult = 0.48;
    if (lost.lostArms.length >= 2) armMult = 0.0;
  }
  const legMult = (!liveCaps.canMove || (!spSpec.isAnimal && lost.lostLegs.length >= 2) || (spSpec.isAnimal && lost.lostLegs.length >= 2))
    ? 0.0
    : (!spSpec.isAnimal && (lost.lostLegs.length === 1 || med.legsDisabled))
      ? 0.35
      : (spSpec.isAnimal && lost.lostLegs.length === 1)
        ? 0.55
        : 1.0;

  const spO2 = med.vitals?.spO2Pct ?? 98;
  const maxV = Math.max(1000, med.bloodVolumeMaxMl ?? 5200);
  const lossFrac = clamp((med.bloodLossMl ?? 0) / maxV, 0, 1);
  const fatAero = med.fatigue?.aerobicFatiguePct ?? 0;
  const breathMult = clamp((spO2 / 98) * (1 - lossFrac * 0.9) * (1 - fatAero * 0.0045), 0.22, 1.05);

  const standEvalChar = Object.assign({}, combatant, {
    posture: liveCaps.usablePostures?.includes('Standing') ? 'Standing' : normalizePostureForSpecies(spSpec.key, combatant.posture)
  });
  const crawlEvalChar = Object.assign({}, combatant, { posture: 'Prone' });
  const terList = Array.isArray(dbOrCarried?.map?.terrainFeatures) ? dbOrCarried.map.terrainFeatures : null;
  const walkMs = computeCombatantMoveSpeedMs(standEvalChar, 'walk', liveCaps, terList);
  const jogMs = computeCombatantMoveSpeedMs(standEvalChar, 'tactical', liveCaps, terList);
  const sprintMs = liveCaps.sprintThrottled
    ? 0
    : computeCombatantMoveSpeedMs(standEvalChar, 'sprint', liveCaps, terList);
  const crawlMs = computeCombatantMoveSpeedMs(crawlEvalChar, 'walk', liveCaps, terList);

  const effective = computeStateMetrics({
    combatant: liveEff,
    str: liveCaps.effectiveStrength,
    agi: liveCaps.effectiveAgility,
    end: clamp(baseEnd * (1 - lossFrac * 0.55) * (spO2 / 98), 1, 10),
    massKg,
    heightCm,
    spSpec,
    encumbrance: liveCaps.encumbrance,
    walkMs,
    jogMs,
    sprintMs,
    crawlMs,
    actionSpeedMult: liveCaps.speedByDomain?.movement ?? liveCaps.actionSpeedMult ?? 1.0,
    reactDelayAddSec: liveCaps.reactDelayAddSec || 0,
    armMult,
    legMult,
    breathMult,
    canAct: liveCaps.canAct,
    medSnapshot: med,
    terrainMoveMult: 1.0,
    grapplePower: computeGrapplePower(liveEff),
    gravityG
  });

  return {
    combatantId: combatant.id,
    name: combatant.name,
    speciesLabel: spSpec.label,
    isAnimal: spSpec.isAnimal,
    bodyMassKg: round1(massKg),
    heightCm: Math.round(heightCm),
    carriedKg: round2(carriedKg),
    statusLabel: liveCaps.canAct
      ? (liveCaps.fatigue?.intensityTag || 'Ready')
      : (med.consciousness === 'dead' ? 'Deceased (KIA)' : 'Incapacitated'),
    sprintThrottled: Boolean(liveCaps.sprintThrottled),
    isImpaired: Boolean(liveCaps.isImpaired || carriedKg > effective.encThresholds.minimalMaxKg || (liveCaps.drivers || []).length > 0),
    drivers: liveCaps.drivers || [],
    baseline,
    effective
  };
}
