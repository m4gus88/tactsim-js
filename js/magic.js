/**
 * Freeform Fatigue / Blood / Sanity-Coupled Magic & Channeling Engine (zero DOM).
 * Resolves spellcasting checks from editable Caster Skill (1–10), Spell Difficulty (1–10),
 * Overcharge Scale (0.5×–2.0×), and physical Fuel Channel (Stamina Fatigue, Blood Sacrifice,
 * Sanity/Eldritch, or Prepared Reagent/Scroll), applying resource drain directly to the
 * caster's medical/physiology state while leaving spell effects to GM tools or custom projectiles.
 */

import {
  computeEffectiveCapabilities,
  recomputeVitalsSnapshot,
  normalizeMedicalState
} from './medical.js';
import { applyExertionToMedicalState, triggerAdrenalineOnState } from './fatigue.js';
import { applySanityShock } from './stress.js';

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function round1(v) {
  return Math.round((Number(v) || 0) * 10) / 10;
}

export const MAGIC_COST_MODES = Object.freeze({
  fatigue: {
    key: 'fatigue',
    label: 'Stamina / Anaerobic Exertion (Standard)',
    hint: 'Drains Anaerobic Reserve & accumulates Aerobic Fatigue',
    castBonusPct: 0,
    potencyMult: 1.0
  },
  blood: {
    key: 'blood',
    label: 'Blood Sacrifice (Hemorrhagic Overcharge)',
    hint: 'Draws arterial/venous blood directly from caster (+18% Cast, 1.35× Potency)',
    castBonusPct: 18,
    potencyMult: 1.35
  },
  sanity: {
    key: 'sanity',
    label: 'Sanity / Eldritch Channeling',
    hint: 'Strains psyche & risks Phobia/Panic (-Sanity %, +12% Cast, 1.25× Potency)',
    castBonusPct: 12,
    potencyMult: 1.25
  },
  reagent: {
    key: 'reagent',
    label: 'Prepared Reagent / Scroll / Focus (No Drain)',
    hint: 'Pre-charged focus or consumable reagent (+15% Cast, zero physical caster drain)',
    castBonusPct: 15,
    potencyMult: 1.0
  }
});

export function getSpellDifficultyTierLabel(difficulty = 5) {
  const d = clamp(Number(difficulty) || 5, 1, 10);
  if (d <= 2) return 'Cantrip / Trivial';
  if (d <= 4) return 'Minor / Routine';
  if (d <= 6) return 'Standard / Tactical';
  if (d <= 8) return 'Hard / Complex';
  if (d < 9.5) return 'Master / High Ritual';
  return 'Extreme / Cataclysmic';
}

/**
 * Preview cast chance, effective skill (accounting for medical/fatigue focus impairment),
 * overcharge potency multiplier, and exact physical caster cost before committing a roll.
 */
export function computeSpellCastProfile({
  caster = null,
  casterSkill = null,
  difficulty = 5,
  costMode = 'fatigue',
  overchargeScale = 1.0,
  spellLabel = ''
} = {}) {
  const mode = MAGIC_COST_MODES[costMode] || MAGIC_COST_MODES.fatigue;
  const baseSkill = clamp(
    Number.isFinite(Number(casterSkill)) && casterSkill !== null && casterSkill !== ''
      ? Number(casterSkill)
      : (Number.isFinite(caster?.magicSkill) ? caster.magicSkill : 5),
    1,
    10
  );
  const diff = clamp(Number.isFinite(Number(difficulty)) ? Number(difficulty) : 5, 1, 10);
  const scale = clamp(Number(overchargeScale) || 1.0, 0.5, 2.0);

  // Derive mental focus penalty (pain, concussion, hypoxia, fatigue, sleep, sanity) from caster medical state
  const caps = caster ? computeEffectiveCapabilities(caster) : null;
  const medPenalty = caps
    ? Math.max(0, (caps.baseMarksmanship ?? 5) - (caps.effectiveMarksmanship ?? 5))
    : 0;
  const effectiveSkill = round1(clamp(baseSkill - medPenalty, 1, 10));

  // Base 68% when effectiveSkill === difficulty at 1.0x scale; ±9% per skill/difficulty point, -18% per +1.0x overcharge
  const skillDeltaPct = (effectiveSkill - diff) * 9.0;
  const chancePct = Math.round(clamp(
    68 + skillDeltaPct + mode.castBonusPct - (scale - 1.0) * 18,
    5,
    98
  ));

  // Physical resource cost scales smoothly with spell difficulty (0.48x at Diff 1, 1.00x at Diff 5, 1.65x at Diff 10) * overcharge
  const diffFactor = 0.35 + 0.13 * diff;
  const anaerobicCostPct = mode.key === 'fatigue' ? Math.round(24 * diffFactor * scale) : 0;
  const aerobicCostPct = mode.key === 'fatigue' ? Math.round(9 * diffFactor * scale) : 0;
  const bloodCostMl = mode.key === 'blood' ? Math.round(280 * diffFactor * scale) : 0;
  const sanityCostPct = mode.key === 'sanity' ? Math.round(9 * diffFactor * scale) : 0;

  const potency = round1(scale * mode.potencyMult);
  const difficultyTier = getSpellDifficultyTierLabel(diff);
  const cleanLabel = String(spellLabel || '').trim();

  const summary = mode.key === 'reagent'
    ? `${chancePct}% Cast • Prepared Reagent / Scroll (Zero Physical Drain) • Potency ${potency}×`
    : mode.key === 'blood'
      ? `${chancePct}% Cast • Costs ${bloodCostMl} mL Blood (+12% Pain) • Potency ${potency}×`
      : mode.key === 'sanity'
        ? `${chancePct}% Cast • Costs -${sanityCostPct}% Sanity • Potency ${potency}×`
        : `${chancePct}% Cast • Costs ${anaerobicCostPct}% Anaerobic + ${aerobicCostPct}% Aerobic Fatigue • Potency ${potency}×`;

  return {
    spellLabel: cleanLabel,
    difficulty: round1(diff),
    difficultyTier,
    costMode: mode,
    overchargeScale: round1(scale),
    potency,
    chancePct,
    baseSkill: round1(baseSkill),
    effectiveSkill,
    medPenalty: round1(medPenalty),
    canAct: caps ? Boolean(caps.canAct) : true,
    anaerobicCostPct,
    aerobicCostPct,
    bloodCostMl,
    sanityCostPct,
    summary
  };
}

/**
 * Execute a freeform spellcasting check, draining physical caster resources
 * (Anaerobic/Aerobic Fatigue, Blood Loss, or Sanity) and returning cast success,
 * margin, potency multiplier, and backlash status for the GM to resolve effects.
 */
export function resolveMagicCast({
  caster = null,
  casterSkill = null,
  difficulty = 5,
  costMode = 'fatigue',
  overchargeScale = 1.0,
  spellLabel = '',
  rawRoll = null,
  clockSec = 0,
  rng = Math.random
} = {}) {
  const profile = computeSpellCastProfile({
    caster,
    casterSkill,
    difficulty,
    costMode,
    overchargeScale,
    spellLabel
  });
  const hasCustom = Number.isFinite(rawRoll) && rawRoll >= 1 && rawRoll <= 100;
  const roll = hasCustom ? Math.round(rawRoll) : (Math.floor(rng() * 100) + 1);
  const success = roll <= profile.chancePct;
  const margin = profile.chancePct - roll;
  const criticalSuccess = success && roll <= Math.max(5, Math.round(profile.chancePct * 0.2));
  const criticalFail = !success && roll >= 96;

  // Apply physical caster drain
  let casterNote = 'No caster resource drained';
  if (caster) {
    caster.medical = normalizeMedicalState(caster.medical, caster);
    if (profile.costMode.key === 'fatigue') {
      const f = caster.medical.fatigue;
      f.anaerobicReservePct = clamp(f.anaerobicReservePct - profile.anaerobicCostPct, 0, 100);
      f.aerobicFatiguePct = clamp(f.aerobicFatiguePct + profile.aerobicCostPct, 0, 100);
      f.oxygenDebtPct = clamp(f.oxygenDebtPct + Math.round(profile.anaerobicCostPct * 0.45), 0, 100);
      triggerAdrenalineOnState(caster.medical, 14, 70);
      applyExertionToMedicalState(caster.medical, { kind: 'melee_swing', intensity: 1.2 }, 0);
      recomputeVitalsSnapshot(caster.medical);
      casterNote = `${caster.name}: -${profile.anaerobicCostPct}% Anaerobic, +${profile.aerobicCostPct}% Fatigue`;
    } else if (profile.costMode.key === 'blood') {
      caster.medical.bloodLossMl = clamp(caster.medical.bloodLossMl + profile.bloodCostMl, 0, caster.medical.bloodVolumeMaxMl);
      caster.medical.painLoad = clamp(caster.medical.painLoad + 12, 0, 100);
      recomputeVitalsSnapshot(caster.medical);
      casterNote = `${caster.name}: -${profile.bloodCostMl} mL Blood Sacrificed`;
    } else if (profile.costMode.key === 'sanity') {
      const tag = profile.spellLabel ? `Eldritch Cast: ${profile.spellLabel}` : `Eldritch Cast (Diff ${profile.difficulty})`;
      const sanRes = applySanityShock(caster, { lossPct: profile.sanityCostPct, label: tag, clockSec, rng });
      casterNote = `${caster.name}: -${profile.sanityCostPct}% Sanity (${sanRes?.sanityAfterPct ?? '?'}% left)`;
    } else {
      casterNote = `${caster.name}: Prepared Reagent / Scroll consumed (0 physical drain)`;
    }
    if (criticalFail) {
      caster.medical.concussionLoad = clamp(caster.medical.concussionLoad + 18, 0, 100);
      recomputeVitalsSnapshot(caster.medical);
      casterNote += ' [BACKLASH +18% Concussion!]';
    }
  }

  const labelPrefix = profile.spellLabel ? `${profile.spellLabel}: ` : '';
  const effectSummary = success
    ? `${labelPrefix}Cast resolved at ${profile.potency}× Potency (Margin +${margin}%${criticalSuccess ? ' — CRITICAL CAST!' : ''}). Apply effects via GM tools or launch custom projectile / grenade.`
    : `${labelPrefix}Spell fizzled (Margin ${margin}%${criticalFail ? ' — ARCANE BACKLASH!' : ''}).`;

  return {
    success,
    criticalSuccess,
    criticalFail,
    roll,
    margin,
    chancePct: profile.chancePct,
    potency: profile.potency,
    profile,
    casterNote,
    effectSummary
  };
}
