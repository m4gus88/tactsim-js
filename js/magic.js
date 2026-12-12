/**
 * Realistic Fatigue / Blood / Sanity-Coupled Magic & Alchemy Engine (zero DOM).
 * Connects fantasy spells and alchemical brews directly to anaerobic/aerobic exertion,
 * voluntary bloodletting (ATLS volume loss), Sanity shock, burns, electrical shock,
 * and trauma stabilization in `js/medical.js`.
 */

import {
  computeEffectiveCapabilities,
  applyWoundSpecToCombatant,
  buildWoundSpecFromOutcome,
  recomputeVitalsSnapshot,
  normalizeMedicalState
} from './medical.js';
import { applyExertionToMedicalState, triggerAdrenalineOnState } from './fatigue.js';
import { evaluateBurnTerminal } from './burns.js';
import { evaluateElectricShock, buildElectricWoundSpec } from './hazards.js';
import { applySanityShock } from './stress.js';
import { normalizeEnergyShield } from './scifi.js';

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
  alchemy_consumable: {
    key: 'alchemy_consumable',
    label: 'Prepared Alchemical Flask / Draught',
    hint: 'Pre-brewed reagent dose — zero casting fatigue/blood/sanity cost',
    castBonusPct: 22,
    potencyMult: 1.0
  }
});

export const SPELL_CATALOG = Object.freeze({
  fireball: {
    key: 'fireball',
    name: 'Fireball / Ignition Detonation',
    school: 'Evocation',
    kind: 'attack_fire',
    baseDifficultyPct: 58,
    anaerobicCostPct: 36,
    aerobicCostPct: 14,
    bloodCostMl: 420,
    sanityCostPct: 14,
    heatFluxKwM2: 145,
    exposureSec: 3.2,
    radiusM: 4.5,
    damageTags: ['fire', 'radiant'],
    summary: 'Flash thermal deflagration engulfing target & nearby combatants (Stoll-Chianta burn + shock)'
  },
  arcane_bolt: {
    key: 'arcane_bolt',
    name: 'Arcane Force / Silver Lance',
    school: 'Evocation',
    kind: 'attack_kinetic',
    baseDifficultyPct: 74,
    anaerobicCostPct: 18,
    aerobicCostPct: 6,
    bloodCostMl: 220,
    sanityCostPct: 7,
    kineticEnergyJ: 1350,
    damageTags: ['radiant', 'silver'],
    summary: 'High-momentum kinetic bolt inflicting focused crush/blunt shock & knockdown'
  },
  lightning_arc: {
    key: 'lightning_arc',
    name: 'Lightning Bolt / Arc Discharge',
    school: 'Storm',
    kind: 'attack_electric',
    baseDifficultyPct: 62,
    anaerobicCostPct: 32,
    aerobicCostPct: 12,
    bloodCostMl: 360,
    sanityCostPct: 12,
    voltageV: 14500,
    exposureSec: 0.45,
    damageTags: ['emp', 'fire'],
    summary: 'High-voltage discharge bypassing non-insulated armor (IEC tetany, cardiac/VFib & arc flash)'
  },
  frost_lance: {
    key: 'frost_lance',
    name: 'Hoarfrost / Cryo Spear',
    school: 'Elemental',
    kind: 'attack_cold',
    baseDifficultyPct: 68,
    anaerobicCostPct: 24,
    aerobicCostPct: 9,
    bloodCostMl: 260,
    sanityCostPct: 9,
    coreDropC: 2.8,
    damageTags: ['salt'],
    summary: 'Rapid localized hypothermia chill, frostbite shock & movement impairment'
  },
  mend_wounds: {
    key: 'mend_wounds',
    name: 'Mend Flesh / Coagulation Hymn',
    school: 'Restoration',
    kind: 'heal',
    baseDifficultyPct: 70,
    anaerobicCostPct: 26,
    aerobicCostPct: 11,
    bloodCostMl: 300,
    sanityCostPct: 8,
    summary: 'Reduces bleeding rates by 65%, eases pain, restores partial shock tolerance & stabilizes critical countdowns'
  },
  purify_toxin: {
    key: 'purify_toxin',
    name: 'Purify Blood & Antitoxin',
    school: 'Restoration',
    kind: 'purify',
    baseDifficultyPct: 72,
    anaerobicCostPct: 20,
    aerobicCostPct: 8,
    bloodCostMl: 240,
    sanityCostPct: 6,
    summary: 'Clears wound sepsis, toxic chemical/nerve loads, and non-chronic environmental poisonings'
  },
  arcane_ward: {
    key: 'arcane_ward',
    name: 'Aegis / Arcane Ward Barrier',
    school: 'Abjuration',
    kind: 'ward',
    baseDifficultyPct: 76,
    anaerobicCostPct: 24,
    aerobicCostPct: 8,
    bloodCostMl: 260,
    sanityCostPct: 8,
    wardKj: 3.5,
    summary: 'Projects a shimmering personal forcefield barrier (3.5 kJ energy interception before armor)'
  },
  alchemist_fire: {
    key: 'alchemist_fire',
    name: "Alchemist's Fire Flask (Greek Fire)",
    school: 'Alchemy',
    kind: 'attack_fire',
    baseDifficultyPct: 80,
    anaerobicCostPct: 0,
    aerobicCostPct: 0,
    bloodCostMl: 0,
    sanityCostPct: 0,
    defaultCostMode: 'alchemy_consumable',
    heatFluxKwM2: 88,
    exposureSec: 5.5,
    radiusM: 2.2,
    damageTags: ['fire'],
    summary: 'Adhesive oil fire flask that coats armor & continues burning unless smothered'
  },
  healing_draught: {
    key: 'healing_draught',
    name: 'Apothecary Healing / Tannin Draught',
    school: 'Alchemy',
    kind: 'heal',
    baseDifficultyPct: 92,
    anaerobicCostPct: 0,
    aerobicCostPct: 0,
    bloodCostMl: 0,
    sanityCostPct: 0,
    defaultCostMode: 'alchemy_consumable',
    summary: 'Concentrated botanical coagulant & pain-relieving tonic (reduces active bleed & restores fluids)'
  }
});

/**
 * Preview cast chance & exact physical cost before committing roll.
 */
export function computeSpellCastProfile({
  caster = null,
  spellKey = 'fireball',
  costMode = 'fatigue',
  overchargeScale = 1.0,
  rangeM = 15,
  targetPenaltyPct = 0
} = {}) {
  const spell = SPELL_CATALOG[spellKey] || SPELL_CATALOG.fireball;
  const effCostModeKey = spell.defaultCostMode === 'alchemy_consumable' ? 'alchemy_consumable' : (MAGIC_COST_MODES[costMode] ? costMode : 'fatigue');
  const mode = MAGIC_COST_MODES[effCostModeKey];
  const scale = clamp(Number(overchargeScale) || 1.0, 0.5, 2.0);
  const caps = caster ? computeEffectiveCapabilities(caster) : null;
  const castSkill = caps
    ? clamp((caps.effectiveMarksmanship * 0.55 + caps.effectiveSkill * 0.45), 1, 10)
    : 5;

  const distPen = spell.kind.startsWith('attack') ? clamp(Math.max(0, (Number(rangeM) || 0) - 12) * 0.45, 0, 28) : 0;
  const skillDeltaPct = (castSkill - 5) * 6.5;
  const chancePct = Math.round(clamp(
    spell.baseDifficultyPct + skillDeltaPct + mode.castBonusPct - (scale - 1.0) * 18 - distPen - (Number(targetPenaltyPct) || 0),
    5,
    98
  ));

  const potency = round1(scale * mode.potencyMult);
  return {
    spell,
    costMode: mode,
    potency,
    chancePct,
    castSkill: round1(castSkill),
    anaerobicCostPct: effCostModeKey === 'fatigue' ? Math.round(spell.anaerobicCostPct * scale) : 0,
    aerobicCostPct: effCostModeKey === 'fatigue' ? Math.round(spell.aerobicCostPct * scale) : 0,
    bloodCostMl: effCostModeKey === 'blood' ? Math.round(spell.bloodCostMl * scale) : 0,
    sanityCostPct: effCostModeKey === 'sanity' ? Math.round(spell.sanityCostPct * scale) : 0,
    summary: effCostModeKey === 'alchemy_consumable'
      ? `${chancePct}% Throw/Apply • Prepared Consumable`
      : effCostModeKey === 'blood'
        ? `${chancePct}% Cast • Costs ${Math.round(spell.bloodCostMl * scale)} mL Blood`
        : effCostModeKey === 'sanity'
          ? `${chancePct}% Cast • Costs -${Math.round(spell.sanityCostPct * scale)}% Sanity`
          : `${chancePct}% Cast • Costs ${Math.round(spell.anaerobicCostPct * scale)}% Anaerobic + ${Math.round(spell.aerobicCostPct * scale)}% Fatigue`
  };
}

/**
 * Execute a spell cast or alchemy application, draining physical caster resources
 * and resolving direct trauma, thermal burns, electrocution, healing, or wards on target(s).
 */
export function resolveMagicCast({
  caster,
  target = null,
  spellKey = 'fireball',
  costMode = 'fatigue',
  overchargeScale = 1.0,
  rangeM = 15,
  rawRoll = null,
  clockSec = 0,
  rng = Math.random
} = {}) {
  const profile = computeSpellCastProfile({ caster, spellKey, costMode, overchargeScale, rangeM });
  const hasCustom = Number.isFinite(rawRoll) && rawRoll >= 1 && rawRoll <= 100;
  const roll = hasCustom ? Math.round(rawRoll) : (Math.floor(rng() * 100) + 1);
  const success = roll <= profile.chancePct;
  const criticalFail = !success && roll >= 96;

  // 1. Apply Caster Resource Cost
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
      const sanRes = applySanityShock(caster, { lossPct: profile.sanityCostPct, label: `Eldritch Cast: ${profile.spell.name}`, clockSec, rng });
      casterNote = `${caster.name}: -${profile.sanityCostPct}% Sanity (${sanRes?.sanityAfterPct ?? '?'}% left)`;
    }
    if (criticalFail) {
      caster.medical.concussionLoad = clamp(caster.medical.concussionLoad + 18, 0, 100);
      casterNote += ' [BACKLASH +18% Concussion!]';
    }
  }

  const recipient = target || caster;
  let effectSummary = 'Spell fizzled without effect.';
  let woundOutcome = null;

  if (success && recipient) {
    recipient.medical = normalizeMedicalState(recipient.medical, recipient);
    const sp = profile.spell;
    const pot = profile.potency;

    if (sp.kind === 'attack_fire') {
      const burnRes = evaluateBurnTerminal({
        hitZone: 'Thorax (Center Mass)',
        target: recipient,
        heatFluxKwM2: Math.round((sp.heatFluxKwM2 || 110) * pot),
        exposureSec: sp.exposureSec || 3.2,
        coverageMode: 'aspect',
        bodyArmorId: recipient.bodyArmor || 'none',
        helmetId: recipient.helmet || 'none',
        airwayExposed: true
      });
      if (burnRes) {
        const wSpec = buildWoundSpecFromOutcome({
          hitZone: 'Thorax (Center Mass)',
          terminal: burnRes,
          label: `${sp.name} (${Math.round(burnRes.burnTbsaPct)}% TBSA)`
        });
        woundOutcome = applyWoundSpecToCombatant(recipient, wSpec, null, rng, clockSec, null, { damageTags: sp.damageTags });
        const degLabel = burnRes.trauma?.incapacitation || `${burnRes.burnDegree || 2}° Thermal Burn`;
        effectSummary = `${recipient.name}: ${degLabel} (${burnRes.burnTbsaPct}% TBSA, ${burnRes.heatFluxKwM2} kW/m²)`;
      }
    } else if (sp.kind === 'attack_kinetic') {
      const eJ = Math.round((sp.kineticEnergyJ || 1200) * pot);
      const wSpec = {
        hitZone: 'Thorax (Center Mass)',
        label: sp.name,
        flags: [`${sp.name} (${eJ} J)`],
        bleedExtremityMlSec: 0.4,
        bleedPackableMlSec: 0,
        bleedInternalMlSec: round1(1.8 * pot),
        painAdd: Math.round(clamp(22 * pot, 10, 60)),
        concussionAdd: Math.round(clamp(16 * pot, 6, 45)),
        knockdownPct: Math.min(92, Math.round(48 * pot)),
        incapPct: Math.min(95, Math.round(42 * pot)),
        unconsciousPct: Math.min(75, Math.round(16 * pot)),
        criticalTimeSec: 420,
        criticalTimeLabel: '7m',
        damageTags: sp.damageTags
      };
      woundOutcome = applyWoundSpecToCombatant(recipient, wSpec, null, rng, clockSec, null, { damageTags: sp.damageTags });
      effectSummary = `${recipient.name}: ${eJ} J force bolt (${woundOutcome?.rollResult?.label || 'Hit'})`;
    } else if (sp.kind === 'attack_electric') {
      const eRes = evaluateElectricShock({
        voltageV: Math.round((sp.voltageV || 14000) * pot),
        durationSec: sp.exposureSec || 0.45,
        isAc: false,
        target: recipient
      });
      const wSpec = buildElectricWoundSpec(eRes, rng);
      woundOutcome = applyWoundSpecToCombatant(recipient, wSpec, null, rng, clockSec, null, { damageTags: sp.damageTags });
      effectSummary = `${recipient.name}: ${eRes.currentMa} mA Arc (${eRes.zoneClass})`;
    } else if (sp.kind === 'attack_cold') {
      const dropC = round1((sp.coreDropC || 2.8) * pot);
      recipient.medical.coreTempC = clamp((recipient.medical.coreTempC || 37) - dropC, 25, 42);
      recipient.medical.painLoad = clamp(recipient.medical.painLoad + Math.round(18 * pot), 0, 100);
      recomputeVitalsSnapshot(recipient.medical);
      effectSummary = `${recipient.name}: Core Temp dropped -${dropC}°C (now ${recipient.medical.coreTempC.toFixed(1)}°C)`;
    } else if (sp.kind === 'heal') {
      const m = recipient.medical;
      const factor = clamp(1 - 0.55 * pot, 0.15, 0.6);
      m.wounds.forEach((w) => {
        w.bleedExtremityMlSec = (w.bleedExtremityMlSec || 0) * factor;
        w.bleedPackableMlSec = (w.bleedPackableMlSec || 0) * factor;
        w.bleedInternalMlSec = (w.bleedInternalMlSec || 0) * factor;
        w.burnFluidLossMlSec = (w.burnFluidLossMlSec || 0) * factor;
        w.totalBleedMlSec = Math.round(((w.bleedExtremityMlSec || 0) + (w.bleedPackableMlSec || 0) + (w.bleedInternalMlSec || 0) + (w.burnFluidLossMlSec || 0)) * 100) / 100;
        if (Number.isFinite(w.criticalRemainingSec)) w.criticalRemainingSec += Math.round(600 * pot);
      });
      m.bloodLossMl = Math.max(0, m.bloodLossMl - Math.round(450 * pot));
      m.painLoad = Math.max(0, m.painLoad - Math.round(28 * pot));
      m.concussionLoad = Math.max(0, m.concussionLoad - Math.round(18 * pot));
      m.pneumoSeverity = Math.max(0, m.pneumoSeverity - 0.35 * pot);
      if (m.consciousness === 'stunned' || (m.consciousness === 'unconscious' && m.bloodLossMl < m.bloodVolumeMaxMl * 0.25)) {
        m.consciousness = 'conscious';
        m.stunRemainingSec = 0;
      }
      recomputeVitalsSnapshot(m);
      effectSummary = `${recipient.name}: Bleeding cut ${Math.round((1 - factor) * 100)}%, +${Math.round(450 * pot)}mL stabilized`;
    } else if (sp.kind === 'purify') {
      const m = recipient.medical;
      m.nerveToxLoad = 0;
      m.hypoxiaPoisonLoad = 0;
      m.cardiacLoad = Math.max(0, (m.cardiacLoad || 0) * 0.25);
      m.radContaminated = false;
      m.conditions = (m.conditions || []).filter((c) => c.isChronic && c.conditionKey !== 'wound_sepsis');
      recomputeVitalsSnapshot(m);
      effectSummary = `${recipient.name}: Sepsis, toxins & non-chronic poisons purged`;
    } else if (sp.kind === 'ward') {
      const capKj = round1((sp.wardKj || 3.5) * pot);
      recipient.energyShield = normalizeEnergyShield({
        presetKey: 'combat_rig',
        enabled: true,
        capacityKj: capKj,
        currentKj: capKj,
        regenKjSec: round1(0.25 * pot),
        regenDelaySec: 4.0
      });
      effectSummary = `${recipient.name}: Arcane Ward Active (${capKj} kJ barrier)`;
    }
  }

  return {
    success,
    criticalFail,
    roll,
    chancePct: profile.chancePct,
    profile,
    casterNote,
    effectSummary,
    woundOutcome
  };
}
