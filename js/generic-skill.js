/**
 * Generic Skill Check & Opposed Contest Solver (zero DOM).
 * Resolves any ad-hoc RPG skill check from Skill Level (1–10) vs Difficulty Level (1–10)
 * (or Opposed Opponent Skill 1–10) using a smooth logistic probability curve, optional
 * combatant medical/fatigue impairment, pacing, tools, situational modifiers, and global
 * Realism & Difficulty Settings (`skillEffectiveness`).
 */

import { computeEffectiveCapabilities } from './medical.js';
import { scaleSkillValue } from './settings.js';

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function round1(v) {
  return Math.round((Number(v) || 0) * 10) / 10;
}

export const GENERIC_PACING_MODS = Object.freeze({
  rushed: { key: 'rushed', label: 'Rushed / Under Fire (-15%)', modPct: -15 },
  standard: { key: 'standard', label: 'Standard Pace (0%)', modPct: 0 },
  careful: { key: 'careful', label: 'Careful / Extra Time (+10%)', modPct: 10 },
  extended: { key: 'extended', label: 'Methodical / Extended (+18%)', modPct: 18 }
});

export const GENERIC_TOOL_MODS = Object.freeze({
  improvised: { key: 'improvised', label: 'Improvised / Missing Tools (-18%)', modPct: -18 },
  basic: { key: 'basic', label: 'Basic / Field Gear (-6%)', modPct: -6 },
  standard: { key: 'standard', label: 'Standard / Adequate (0%)', modPct: 0 },
  specialist: { key: 'specialist', label: 'Proper Specialist Gear (+10%)', modPct: 10 },
  ideal: { key: 'ideal', label: 'Ideal / Workshop Setup (+18%)', modPct: 18 }
});

export function getDifficultyTierLabel(difficulty = 5) {
  const d = clamp(Number(difficulty) || 5, 1, 10);
  if (d <= 2) return 'Trivial / Routine';
  if (d <= 4) return 'Easy / Straightforward';
  if (d <= 6) return 'Standard / Challenging';
  if (d <= 8) return 'Hard / Specialist';
  if (d < 9.5) return 'Master / Extreme';
  return 'Near-Impossible';
}

/**
 * Evaluate generic skill success chance, critical thresholds, and modifier breakdown.
 */
export function evaluateGenericSkillCheck({
  mode = 'static',
  skillLevel = 5,
  difficultyLevel = 5,
  opponentSkill = 5,
  combatant = null,
  pacing = 'standard',
  tools = 'standard',
  customModPct = 0,
  checkLabel = ''
} = {}) {
  const isOpposed = mode === 'opposed';
  const baseSkill = clamp(Number.isFinite(Number(skillLevel)) ? Number(skillLevel) : 5, 1, 10);
  const diff = clamp(Number.isFinite(Number(difficultyLevel)) ? Number(difficultyLevel) : 5, 1, 10);
  const oppSkill = clamp(Number.isFinite(Number(opponentSkill)) ? Number(opponentSkill) : 5, 1, 10);
  const paceSpec = GENERIC_PACING_MODS[pacing] || GENERIC_PACING_MODS.standard;
  const toolSpec = GENERIC_TOOL_MODS[tools] || GENERIC_TOOL_MODS.standard;
  const sitMod = clamp(Number.isFinite(Number(customModPct)) ? Math.round(Number(customModPct)) : 0, -60, 60);

  let medPenalty = 0;
  let canAct = true;
  if (combatant) {
    const caps = computeEffectiveCapabilities(combatant);
    canAct = Boolean(caps.canAct);
    medPenalty = Math.max(0, (caps.baseSkill ?? 5) - (caps.effectiveSkill ?? 5));
  }
  const effectiveSkill = round1(clamp(scaleSkillValue(clamp(baseSkill - medPenalty, 1, 10)), 1, 10));

  // Logistic curve:
  // - Static: 65% when effectiveSkill === difficulty, diminishing tails toward 98% / 2%
  // - Opposed: 50% when effectiveSkill === opponentSkill
  const delta = isOpposed ? (effectiveSkill - oppSkill) : (effectiveSkill - diff);
  const z = isOpposed ? (delta * 0.52) : (delta * 0.48 + 0.62);
  const logisticBasePct = 100 / (1 + Math.exp(-z));

  const totalFlatMod = paceSpec.modPct + toolSpec.modPct + sitMod;
  const rawPct = clamp(logisticBasePct + totalFlatMod, 2, 98);
  const chancePct = canAct ? Math.round(rawPct) : 2;

  const critSuccessMax = Math.max(2, Math.min(chancePct, Math.round(chancePct * 0.15)));
  const critFailMin = Math.min(99, Math.max(chancePct + 1, chancePct >= 75 ? 97 : 96));

  const breakdown = [
    isOpposed
      ? `Skill ${effectiveSkill.toFixed(1)} vs Opp ${oppSkill.toFixed(1)} → ${Math.round(logisticBasePct)}%`
      : `Skill ${effectiveSkill.toFixed(1)} vs Diff ${diff.toFixed(1)} → ${Math.round(logisticBasePct)}%`
  ];
  if (medPenalty > 0.05) breakdown.push(`Medical/Fatigue -${medPenalty.toFixed(1)} skill`);
  if (paceSpec.modPct !== 0) breakdown.push(`${paceSpec.label}`);
  if (toolSpec.modPct !== 0) breakdown.push(`${toolSpec.label}`);
  if (sitMod !== 0) breakdown.push(`Situational ${sitMod > 0 ? '+' : ''}${sitMod}%`);
  if (!canAct) breakdown.push('Subject Incapacitated');

  return {
    mode: isOpposed ? 'opposed' : 'static',
    checkLabel: String(checkLabel || '').trim(),
    baseSkill: round1(baseSkill),
    effectiveSkill,
    medPenalty: round1(medPenalty),
    canAct,
    difficultyLevel: round1(diff),
    difficultyTier: getDifficultyTierLabel(diff),
    opponentSkill: round1(oppSkill),
    pacing: paceSpec.key,
    tools: toolSpec.key,
    customModPct: sitMod,
    baseChancePct: Math.round(logisticBasePct),
    chancePct,
    critSuccessMax,
    critFailMin,
    breakdown
  };
}

/**
 * Resolve a tabletop d100 roll against `evaluateGenericSkillCheck()`.
 */
export function resolveGenericSkillRoll(params = {}, rawRoll = null, rng = Math.random) {
  const evalRes = evaluateGenericSkillCheck(params);
  const hasCustom = Number.isFinite(Number(rawRoll)) && rawRoll !== null && rawRoll !== '' && Number(rawRoll) >= 1 && Number(rawRoll) <= 100;
  const roll = hasCustom ? Math.round(Number(rawRoll)) : (Math.floor((rng || Math.random)() * 100) + 1);
  const success = roll <= evalRes.chancePct;
  const margin = evalRes.chancePct - roll;
  const criticalSuccess = success && roll <= evalRes.critSuccessMax;
  const criticalFail = !success && roll >= evalRes.critFailMin;

  let degree = success ? 'Success' : 'Failure';
  if (criticalSuccess) degree = 'Critical Success';
  else if (criticalFail) degree = 'Critical Failure';
  else if (success && margin >= 25) degree = 'Strong Success';
  else if (success && margin <= 5) degree = 'Narrow Success';
  else if (!success && Math.abs(margin) <= 5) degree = 'Near Miss';

  const prefix = evalRes.checkLabel ? `${evalRes.checkLabel}: ` : '';
  const summary = `${prefix}${degree} (${hasCustom ? 'Manual' : 'Random'} d100 = ${roll} ${success ? '≤' : '>'} ${evalRes.chancePct}%, Margin ${margin >= 0 ? '+' : ''}${margin})`;

  return {
    evalRes,
    roll,
    isAuto: !hasCustom,
    success,
    criticalSuccess,
    criticalFail,
    margin,
    degree,
    summary
  };
}
