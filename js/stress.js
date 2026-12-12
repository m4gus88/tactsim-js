/**
 * Combat Stress (Suppression / Pinning), Sanity / Cosmic Dread & Pulp Luck/Grit Engine (zero DOM).
 * Models:
 *   1. Near-miss Ballistic & Explosive Suppression accumulation, pinning state thresholds, and clock decay.
 *   2. Sanity / Composure checks, Acute Panic / Dissociative Catatonia episodes, and rest recovery.
 *   3. Pulp Luck / Grit token helpers (disp boost + incoming wound mitigation) & Mook fast-KO rules.
 */

import { addOrUpdateCondition } from './conditions.js';
import { getGameSettings } from './settings.js';

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function round1(v) {
  return Math.round((Number(v) || 0) * 10) / 10;
}

export const SUPPRESSION_TIERS = Object.freeze({
  none: {
    key: 'none',
    label: 'Composed',
    skillPen: 0,
    swayMult: 1.0,
    reactAddSec: 0,
    speedMult: 1.0,
    forceCover: false
  },
  suppressed: {
    key: 'suppressed',
    label: 'Suppressed',
    skillPen: 1.2,
    swayMult: 1.38,
    reactAddSec: 0.16,
    speedMult: 0.88,
    forceCover: false
  },
  pinned: {
    key: 'pinned',
    label: 'Pinned',
    skillPen: 2.8,
    swayMult: 2.05,
    reactAddSec: 0.42,
    speedMult: 0.58,
    forceCover: true
  },
  broken: {
    key: 'broken',
    label: 'Pinned / Shaken',
    skillPen: 4.2,
    swayMult: 2.75,
    reactAddSec: 0.72,
    speedMult: 0.35,
    forceCover: true
  }
});

export function getSuppressionTier(pct = 0) {
  const s = clamp(Number(pct) || 0, 0, 100);
  if (s >= 88) return SUPPRESSION_TIERS.broken;
  if (s >= 58) return SUPPRESSION_TIERS.pinned;
  if (s >= 24) return SUPPRESSION_TIERS.suppressed;
  return SUPPRESSION_TIERS.none;
}

export function getInsanityTier(sanityPct = 100, conditionList = []) {
  const san = clamp(Number(sanityPct) || 0, 0, 100);
  const hasCat = Array.isArray(conditionList) && conditionList.some((c) => c?.type === 'cosmic_catatonia');
  const hasPanic = Array.isArray(conditionList) && conditionList.some((c) => c?.type === 'acute_panic');
  if (hasCat || san <= 15) return { key: 'catatonic', label: 'Shattered / Catatonic' };
  if (hasPanic || san <= 35) return { key: 'acute_panic', label: 'Acute Panic / Bout' };
  if (san <= 60) return { key: 'shaken', label: 'Shaken / Haunted' };
  return { key: 'stable', label: 'Stable' };
}

/**
 * Evaluate near-miss / burst suppression added to a target from incoming firearm or bow projectiles.
 */
export function evaluateBallisticSuppression({
  target,
  shots = [],
  aimXCm = 0,
  aimYCm = 33,
  muzzleVelMs = 800,
  speedOfSoundMs = 340.3,
  rangeM = 25,
  inCover = false,
  ammoMassGrains = 62,
  pressureHpa = 1013
} = {}) {
  if (!target?.medical || target.medical.consciousness === 'dead' || !Array.isArray(shots) || shots.length === 0) {
    return null;
  }
  const skill = clamp(Number.isFinite(target.skill) ? target.skill : 5, 1, 10);
  const mookMult = target.isMook ? 1.45 : 1.0;
  const coverMult = inCover ? 0.64 : 1.0;
  const postureMult = target.posture === 'Prone' ? 0.72 : target.posture === 'Crouched' ? 0.85 : 1.0;
  const skillResist = 1.18 - skill * 0.055; // skill 1 -> 1.125, skill 10 -> 0.63

  // Vacuum suppresses aerodynamic crack (unless projectile directly hits/grazes cover)
  const hasCrack = (Number(pressureHpa) || 0) >= 20 && muzzleVelMs >= speedOfSoundMs;
  const crackFactor = hasCrack ? 1.25 : 0.72;
  const massFactor = clamp(Math.sqrt(Math.max(10, ammoMassGrains) / 62), 0.55, 2.2);

  let totalImpulse = 0;
  let closeCount = 0;
  shots.forEach((s) => {
    const dxM = ((Number(s.impactXCm) || 0) - aimXCm) * 0.01;
    const dyM = ((Number(s.impactYCm) || 0) - aimYCm) * 0.01;
    const missDistM = Math.hypot(dxM, dyM);
    if (s.hit) {
      totalImpulse += 18 * crackFactor * massFactor;
      closeCount++;
    } else if (missDistM <= 4.0) {
      const prox = clamp(1 - missDistM / 4.2, 0.12, 1.0);
      totalImpulse += 12.5 * prox * crackFactor * massFactor;
      if (missDistM <= 2.2) closeCount++;
    } else if (rangeM <= 30) {
      totalImpulse += 3.5;
    }
  });

  if (totalImpulse <= 0.1) return null;
  // Volume-of-fire burst multiplier
  const rofBonus = shots.length > 1 ? 1 + Math.min(0.85, (shots.length - 1) * 0.14) : 1.0;
  const addPct = round1(clamp(totalImpulse * rofBonus * coverMult * postureMult * skillResist * mookMult, 1, 68));

  const prevPct = clamp(Number(target.medical.suppressionPct) || 0, 0, 100);
  const nextPct = round1(clamp(prevPct + addPct, 0, 100));
  target.medical.suppressionPct = nextPct;
  const tier = getSuppressionTier(nextPct);
  return {
    addedPct: addPct,
    suppressionPct: nextPct,
    tierKey: tier.key,
    tierLabel: tier.label,
    closeRounds: closeCount
  };
}

/**
 * Apply blast shock suppression on combatants near a detonation.
 */
export function applyBlastSuppressionToCombatant(combatant, distM, overpressureKpa = 0) {
  if (!combatant?.medical || combatant.medical.consciousness === 'dead') return null;
  if (distM > 28 && overpressureKpa < 2) return null;
  const skill = clamp(Number.isFinite(combatant.skill) ? combatant.skill : 5, 1, 10);
  const mookMult = combatant.isMook ? 1.4 : 1.0;
  const skillResist = 1.15 - skill * 0.05;
  const proxTerm = distM <= 24 ? (1 - distM / 25) * 42 : 0;
  const kpaTerm = clamp(overpressureKpa * 0.65, 0, 52);
  const addPct = round1(clamp(Math.max(proxTerm, kpaTerm) * skillResist * mookMult, 2, 75));
  const prev = clamp(Number(combatant.medical.suppressionPct) || 0, 0, 100);
  const next = round1(clamp(prev + addPct, 0, 100));
  combatant.medical.suppressionPct = next;
  return {
    addedPct: addPct,
    suppressionPct: next,
    tier: getSuppressionTier(next)
  };
}

/**
 * Advance suppression recovery on combat tick.
 */
export function stepCombatantSuppression(combatant, dtSec) {
  if (!combatant?.medical || dtSec <= 0) return;
  const cur = clamp(Number(combatant.medical.suppressionPct) || 0, 0, 100);
  if (cur <= 0) return;
  const postureFactor = combatant.posture === 'Prone' ? 1.35 : combatant.posture === 'Crouched' ? 1.15 : 0.85;
  const skillFactor = 0.8 + clamp(Number.isFinite(combatant.skill) ? combatant.skill : 5, 1, 10) * 0.06;
  const decayPerSec = 4.2 * postureFactor * skillFactor;
  const next = Math.max(0, round1(cur - decayPerSec * dtSec));
  combatant.medical.suppressionPct = next <= 0.4 ? 0 : next;
}

/**
 * Evaluate a Sanity / Cosmic Dread shock check on a combatant.
 */
export function applySanityShock({
  combatant,
  shockLossOnFail = 14,
  shockLossOnPass = 3,
  difficultyMod = 0,
  d100Roll = null,
  rng = Math.random,
  sourceLabel = 'Eldritch Horror'
} = {}) {
  if (!combatant?.medical || combatant.medical.consciousness === 'dead') return null;
  const med = combatant.medical;
  const curSan = clamp(Number.isFinite(med.sanityPct) ? med.sanityPct : 100, 0, 100);
  const skill = clamp(Number.isFinite(combatant.skill) ? combatant.skill : 5, 1, 10);
  const gs = getGameSettings();
  const hazScale = gs?.hazardSeverityScale ?? 1.0;

  // Target check %: current Sanity plus seasoned composure bonus minus difficultyMod
  const checkTarget = Math.round(clamp(curSan + (skill - 5) * 2.5 - difficultyMod, 5, 96));
  const hasCustom = Number.isFinite(d100Roll) && d100Roll >= 1 && d100Roll <= 100;
  const roll = hasCustom ? Math.round(d100Roll) : (Math.floor(rng() * 100) + 1);
  const passed = roll <= checkTarget;

  const rawLoss = passed ? shockLossOnPass : shockLossOnFail;
  const actualLoss = Math.max(0, Math.round(rawLoss * hazScale));
  const nextSan = clamp(curSan - actualLoss, 0, 100);
  med.sanityPct = nextSan;

  // Trigger Acute Panic or Catatonia on heavy shock (>= 14 loss) or sanity falling below 35%
  let boutTriggered = null;
  if (!passed && (actualLoss >= 14 || nextSan <= 35)) {
    const isCatatonic = nextSan <= 15 || (roll >= 92 && actualLoss >= 18);
    boutTriggered = isCatatonic ? 'cosmic_catatonia' : 'acute_panic';
    med.conditions = addOrUpdateCondition(med.conditions || [], {
      type: boutTriggered,
      severity: actualLoss >= 20 ? 'severe' : 'moderate',
      isChronic: false,
      hours: isCatatonic ? 0.5 : 0.25
    });
    if (!isCatatonic && med.fatigue) {
      med.fatigue.adrenalinePct = clamp((med.fatigue.adrenalinePct || 0) + 45, 0, 100);
    }
  }

  return {
    passed,
    roll,
    isAuto: !hasCustom,
    checkTarget,
    lossPct: actualLoss,
    prevSanityPct: curSan,
    sanityPct: nextSan,
    boutTriggered,
    sourceLabel,
    tier: getInsanityTier(nextSan, med.conditions)
  };
}

/**
 * Spend 1 Luck / Grit token from a combatant if available.
 */
export function spendCombatantLuck(combatant) {
  if (!combatant) return false;
  const cur = Math.max(0, Math.round(Number(combatant.luckPoints) || 0));
  if (cur <= 0) return false;
  combatant.luckPoints = cur - 1;
  return true;
}
