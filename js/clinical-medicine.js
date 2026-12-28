/**
 * Clinical Medicine, Trauma Surgery & Skill-Gated Field First Aid Engine (zero DOM).
 * Models:
 * 1. Skill-gated Field First Aid checks (Tourniquet, Hemostatic Packing, Chest Seal, IV,
 *    Airway/O2, CPR/AED, Thermal Wrap, Decon, Nanite/Stasis) with kit tier, self-aid,
 *    under-fire stress, lighting, medic impairment, and partial-quality (55%) outcomes.
 * 2. Aid Station & Hospital / Operating Room Trauma Surgery:
 *    - 10 evidence-based procedures (Laparotomy/Thoracotomy, Projectile Extraction,
 *      Tube Thoracostomy, Vascular Repair, Fracture Fixation, Burn Debridement/Parkland,
 *      Blood Transfusion Resuscitation, Sepsis Debridement, Surgical Amputation, Craniotomy)
 *    - Trauma Lethal Triad (Hypothermia < 35 C + ATLS Class III/IV Shock + Coagulopathy)
 *    - Facility sterility, Anesthesia, Blood Transfusion, Antibiotics & Medical Era gates
 *    - Direct state application onto combatant.medical (`applyClinicalResultToCombatant`)
 */

import {
  getGameSettings,
  getMedicalEraSpec,
  scaleSkillValue
} from './settings.js';
import {
  normalizeMedicalState,
  recomputeVitalsSnapshot,
  toggleLimbAmputation
} from './medical.js';
import {
  addOrUpdateCondition,
  removeConditionById
} from './conditions.js';

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function round1(v) {
  return Math.round((Number(v) || 0) * 10) / 10;
}

// ============================================================================
// PART 1: SKILL-GATED FIELD FIRST AID CHECKS (TCCC / COMBAT MEDIC)
// ============================================================================

export const FIELD_KIT_TIERS = Object.freeze({
  improvised: {
    key: 'improvised',
    label: 'Improvised / Cloth / Bare Hands (-18%)',
    modPct: -18,
    durationMult: 1.45
  },
  basic_ifak: {
    key: 'basic_ifak',
    label: 'Standard IFAK / Field First-Aid Kit (+0%)',
    modPct: 0,
    durationMult: 1.0
  },
  cls_aid_bag: {
    key: 'cls_aid_bag',
    label: 'CLS / Combat Medic Aid Bag (+12%)',
    modPct: 12,
    durationMult: 0.85
  },
  advanced_trauma_pack: {
    key: 'advanced_trauma_pack',
    label: 'Paramedic / Trauma Resuscitation Pack (+20%)',
    modPct: 20,
    durationMult: 0.75
  }
});

export const FIELD_TREATMENT_DIFFICULTY = Object.freeze({
  tourniquet: {
    key: 'tourniquet',
    label: 'Tourniquet (Limbs)',
    difficulty: 2.5,
    selfAidPenPct: -12,
    invasive: false,
    partialNote: 'Loose windlass (~55% bleed arrest) — residual arterial seep remains; re-apply to tighten.'
  },
  hemostaticPacking: {
    key: 'hemostaticPacking',
    label: 'Hemostatic Packing / Bandage',
    difficulty: 3.5,
    selfAidPenPct: -18,
    invasive: true,
    partialNote: 'Shallow wound packing (~55% bleed control) — deep oozing persists under dressing.'
  },
  chestSeal: {
    key: 'chestSeal',
    label: 'Chest Seal / Needle Decompression',
    difficulty: 5.2,
    selfAidPenPct: -26,
    invasive: true,
    partialNote: 'Imperfect seal / partial venting (~55% relief) — monitor for recurrent tension pneumothorax.'
  },
  oxygen: {
    key: 'oxygen',
    label: 'Airway / Supplemental O2',
    difficulty: 3.2,
    selfAidPenPct: -20,
    invasive: false,
    partialNote: 'Suboptimal mask seal / airway positioning (~55% O2 boost).'
  },
  ivResuscitation: {
    key: 'ivResuscitation',
    label: 'IV Fluid / Whole Blood / Plasma',
    difficulty: 5.8,
    selfAidPenPct: -34,
    invasive: true,
    partialNote: 'Slow / positional IV cannula (~55% infusion flow rate).'
  },
  thermalBlanket: {
    key: 'thermalBlanket',
    label: 'Thermal Wrap / Active Rewarm',
    difficulty: 1.8,
    selfAidPenPct: -8,
    invasive: false,
    partialNote: 'Drafty wrap (~55% insulation/rewarming efficiency).'
  },
  deconWash: {
    key: 'deconWash',
    label: 'Cleanse / Antiseptic Flush Wash',
    difficulty: 2.4,
    selfAidPenPct: -10,
    invasive: false,
    partialNote: 'Incomplete flush (~55% decontamination/antisepsis).'
  },
  atropineOxime: {
    key: 'atropineOxime',
    label: 'Atropine / 2-PAM Auto-Injector',
    difficulty: 2.0,
    selfAidPenPct: -6,
    invasive: false,
    partialNote: 'Partial intramuscular delivery (~55% nerve-agent reversal).'
  },
  cprDefib: {
    key: 'cprDefib',
    label: 'CPR / AED Defibrillation',
    difficulty: 5.4,
    selfAidPenPct: -999,
    cannotSelfApply: true,
    invasive: false,
    partialNote: 'Weak compressions / delayed rhythm capture (~55% cardiac resuscitation).'
  },
  naniteGel: {
    key: 'naniteGel',
    label: 'Biogel / Nanite Sealant (Sci-Fi)',
    difficulty: 3.2,
    selfAidPenPct: -12,
    invasive: false,
    partialNote: 'Uneven nanite dispersion (~55% hemorrhage arrest).'
  },
  stasisBag: {
    key: 'stasisBag',
    label: 'Cryo / Stasis Stabilization (Sci-Fi)',
    difficulty: 4.4,
    selfAidPenPct: -40,
    invasive: false,
    partialNote: 'Partial stasis lock (~55% metabolic slowing).'
  }
});

/**
 * Evaluate a Field First Aid skill check for any treatment in TREATMENT_CATALOG.
 */
export function evaluateFieldTreatmentCheck({
  treatmentKey = 'tourniquet',
  providerSkill = 5,
  kitTier = 'basic_ifak',
  isSelfAid = false,
  underFire = false,
  poorLight = false,
  providerImpairmentPenPct = 0,
  patientShockClass = 0
} = {}) {
  const spec = FIELD_TREATMENT_DIFFICULTY[treatmentKey] || {
    key: treatmentKey,
    label: treatmentKey,
    difficulty: 3.5,
    selfAidPenPct: -16,
    invasive: false,
    partialNote: 'Suboptimal placement (~55% efficacy).'
  };
  const kit = FIELD_KIT_TIERS[kitTier] || FIELD_KIT_TIERS.basic_ifak;
  const effSkill = clamp(scaleSkillValue(Number(providerSkill) || 5), 1, 10);

  let blockedReason = '';
  if (isSelfAid && spec.cannotSelfApply) {
    blockedReason = `${spec.label} cannot be self-administered — requires another responder.`;
  }

  const factors = [`Medic ${effSkill.toFixed(1)}`, `Diff ${spec.difficulty.toFixed(1)}`];
  // Logistic-style base centered around ~74% when skill == difficulty + 1.5
  const delta = effSkill - spec.difficulty;
  let rawChance = 62 + delta * 8.5 + kit.modPct;
  if (kit.modPct !== 0) factors.push(`${kit.key} ${kit.modPct > 0 ? '+' : ''}${kit.modPct}%`);
  if (isSelfAid && !spec.cannotSelfApply) {
    rawChance += spec.selfAidPenPct;
    factors.push(`Self-Aid ${spec.selfAidPenPct}%`);
  }
  if (underFire) {
    rawChance -= 14;
    factors.push('Under Fire -14%');
  }
  if (poorLight) {
    rawChance -= 10;
    factors.push('Dark / Poor Light -10%');
  }
  const impPen = clamp(Number(providerImpairmentPenPct) || 0, 0, 45);
  if (impPen > 0) {
    rawChance -= impPen;
    factors.push(`Medic Impaired -${Math.round(impPen)}%`);
  }
  // Collapsed veins make IV sticks harder in Class III/IV shock
  if (treatmentKey === 'ivResuscitation' && patientShockClass >= 3) {
    const veinPen = patientShockClass >= 4 ? 18 : 10;
    rawChance -= veinPen;
    factors.push(`Collapsed Veins (Class ${patientShockClass}) -${veinPen}%`);
  }

  const chancePct = blockedReason ? 0 : Math.round(clamp(rawChance, 5, 97));
  const partialMax = blockedReason ? 0 : Math.min(98, chancePct + 18);

  return {
    treatmentKey: spec.key,
    label: spec.label,
    effSkill: round1(effSkill),
    difficulty: spec.difficulty,
    blockedReason,
    chancePct,
    partialMax,
    kitTier: kit.key,
    durationMult: kit.durationMult,
    invasive: Boolean(spec.invasive),
    partialNote: spec.partialNote,
    factors
  };
}

/**
 * Resolve one Field First Aid d100 skill check.
 * - roll <= chancePct: Full Success (quality = 1.0)
 * - chancePct < roll <= partialMax: Partial / Suboptimal Placement (quality = 0.55)
 * - roll > partialMax: Failed application (not applied; crit fail >= 96 adds minor bleed/pain if invasive)
 */
export function resolveFieldTreatmentRoll(params = {}, rawRoll = null, rng = Math.random) {
  const ev = evaluateFieldTreatmentCheck(params);
  if (ev.blockedReason) {
    return {
      blocked: true,
      outcome: 'blocked',
      applied: false,
      quality: 0,
      roll: null,
      isAuto: true,
      chancePct: 0,
      partialMax: 0,
      complication: null,
      summary: `Blocked: ${ev.blockedReason}`,
      evalRes: ev
    };
  }

  const hasCustom = rawRoll !== null && rawRoll !== '' && Number.isFinite(Number(rawRoll)) && Number(rawRoll) >= 1 && Number(rawRoll) <= 100;
  const roll = hasCustom ? Math.round(Number(rawRoll)) : (Math.floor((rng || Math.random)() * 100) + 1);
  const critSuccess = roll <= Math.max(4, Math.round(ev.chancePct * 0.15));

  if (roll <= ev.chancePct) {
    return {
      blocked: false,
      outcome: critSuccess ? 'crit_success' : 'success',
      applied: true,
      quality: 1.0,
      roll,
      isAuto: !hasCustom,
      chancePct: ev.chancePct,
      partialMax: ev.partialMax,
      complication: null,
      summary: `${critSuccess ? 'CRIT PASS' : 'PASSED'} (${hasCustom ? 'Roll' : 'Auto'} ${roll} ≤ ${ev.chancePct}%) — ${ev.label} applied cleanly (100% efficacy).`,
      evalRes: ev
    };
  }

  if (roll <= ev.partialMax) {
    return {
      blocked: false,
      outcome: 'partial',
      applied: true,
      quality: 0.55,
      roll,
      isAuto: !hasCustom,
      chancePct: ev.chancePct,
      partialMax: ev.partialMax,
      complication: null,
      summary: `PARTIAL (${hasCustom ? 'Roll' : 'Auto'} ${roll}, window ${ev.chancePct + 1}–${ev.partialMax}%) — ${ev.partialNote}`,
      evalRes: ev
    };
  }

  const critFail = roll >= 96;
  const complication = critFail && ev.invasive
    ? { extraBloodLossMl: 60, extraPain: 8, note: 'Fumbled invasive intervention (+60 mL bleed, +8 pain).' }
    : null;

  return {
    blocked: false,
    outcome: critFail ? 'crit_fail' : 'fail',
    applied: false,
    quality: 0,
    roll,
    isAuto: !hasCustom,
    chancePct: ev.chancePct,
    partialMax: ev.partialMax,
    complication,
    summary: `${critFail ? 'CRIT FAIL' : 'FAILED'} (${hasCustom ? 'Roll' : 'Auto'} ${roll} > ${ev.partialMax}%) — ${ev.label} failed to seat.${complication ? ' ' + complication.note : ''}`,
    evalRes: ev
  };
}

// ============================================================================
// PART 2: AID STATION & HOSPITAL / SURGERY CLINICAL SOLVER
// ============================================================================

export const CLINICAL_FACILITY_TIERS = Object.freeze({
  field_improvised: {
    key: 'field_improvised',
    label: 'Improvised Shelter / Table (Unsterile, -22%)',
    modPct: -22,
    sterility: 0.25,
    baseSepsisPct: 38,
    maxComplexity: 4,
    minEraRank: 0
  },
  aid_station: {
    key: 'aid_station',
    label: 'Battalion Aid Station / Field Clinic (+0%)',
    modPct: 0,
    sterility: 0.62,
    baseSepsisPct: 16,
    maxComplexity: 7,
    minEraRank: 0
  },
  combat_hospital: {
    key: 'combat_hospital',
    label: 'Role 3 Combat Hospital / ER Trauma Bay (+14%)',
    modPct: 14,
    sterility: 0.88,
    baseSepsisPct: 6,
    maxComplexity: 9,
    minEraRank: 1
  },
  level1_trauma_or: {
    key: 'level1_trauma_or',
    label: 'Level 1 Trauma Center / Modern Operating Room (+24%)',
    modPct: 24,
    sterility: 0.97,
    baseSepsisPct: 2,
    maxComplexity: 10,
    minEraRank: 2
  },
  scifi_medbay: {
    key: 'scifi_medbay',
    label: 'Sci-Fi Surgical Auto-Doc / Bio-Medbay (+34%)',
    modPct: 34,
    sterility: 0.995,
    baseSepsisPct: 0.5,
    maxComplexity: 10,
    minEraRank: 3
  }
});

export const CLINICAL_ANESTHESIA_TIERS = Object.freeze({
  none_restraint: {
    key: 'none_restraint',
    label: 'None / Restraint & Bite-Stick (-20% Major Surg)',
    majorModPct: -20,
    minorModPct: -6,
    mortalityAddPct: 8,
    blocksMajor: false
  },
  medieval_opiate: {
    key: 'medieval_opiate',
    label: 'Laudanum / Herbal / Spirits (-10% Major)',
    majorModPct: -10,
    minorModPct: 0,
    mortalityAddPct: 5,
    blocksMajor: false
  },
  local_block: {
    key: 'local_block',
    label: 'Local / Regional Nerve Block (+6% Minor, -14% Cavity)',
    majorModPct: -14,
    minorModPct: 6,
    mortalityAddPct: 2,
    blocksMajor: false
  },
  ketamine_tiva: {
    key: 'ketamine_tiva',
    label: 'Ketamine / Field IV Sedation (+6%, Shock-Safe)',
    majorModPct: 6,
    minorModPct: 8,
    mortalityAddPct: 1,
    blocksMajor: false
  },
  general_intubated: {
    key: 'general_intubated',
    label: 'General Intubated Anesthesia (+12% Major OR)',
    majorModPct: 12,
    minorModPct: 8,
    mortalityAddPct: 2,
    blocksMajor: false
  }
});

export const CLINICAL_BLOOD_SUPPORT = Object.freeze({
  none: {
    key: 'none',
    label: 'None / No IV Fluid Support',
    restoreMl: 0,
    shockModPct: -14,
    coagFix: 0
  },
  crystalloid_iv: {
    key: 'crystalloid_iv',
    label: 'IV Crystalloid / Lactated Ringer\'s (+500 mL)',
    restoreMl: 500,
    shockModPct: -2,
    coagFix: 0.2
  },
  whole_blood: {
    key: 'whole_blood',
    label: 'Type-Matched Whole Blood / Walking Bank (+1200 mL)',
    restoreMl: 1200,
    shockModPct: 10,
    coagFix: 0.75
  },
  massive_transfusion: {
    key: 'massive_transfusion',
    label: '1:1:1 Massive Transfusion Protocol (+2400 mL)',
    restoreMl: 2400,
    shockModPct: 18,
    coagFix: 1.0
  }
});

export const CLINICAL_ANTIBIOTICS = Object.freeze({
  none: {
    key: 'none',
    label: 'None / Pre-Antiseptic',
    sepsisMult: 1.45
  },
  antiseptic_wash: {
    key: 'antiseptic_wash',
    label: 'Boiled Steel / Antiseptic Irrigation (0.65× Sepsis)',
    sepsisMult: 0.65
  },
  broad_spectrum_iv: {
    key: 'broad_spectrum_iv',
    label: 'Broad-Spectrum IV Antibiotics (0.28× Sepsis)',
    sepsisMult: 0.28
  },
  scifi_nanite_scrub: {
    key: 'scifi_nanite_scrub',
    label: 'Sci-Fi Antimicrobial Nanite Flush (0.08× Sepsis)',
    sepsisMult: 0.08
  }
});

export const CLINICAL_TEAM_SIZES = Object.freeze({
  solo: { key: 'solo', label: 'Solo Clinician (-8%)', modPct: -8, durMult: 1.35 },
  assisted: { key: 'assisted', label: 'Clinician + 1 Medic / Nurse (+0%)', modPct: 0, durMult: 1.0 },
  trauma_team: { key: 'trauma_team', label: 'Full Surgical / Trauma Team (+10%)', modPct: 10, durMult: 0.78 }
});

export const CLINICAL_PROCEDURES = Object.freeze({
  damage_control_laparotomy: {
    key: 'damage_control_laparotomy',
    label: 'Internal Cavity Surgery (Laparotomy / Thoracotomy)',
    complexity: 8,
    isMajorSurgery: true,
    durationMin: 75,
    baseMortalityPct: 12,
    recoveryDays: '21–45 days',
    desc: 'Opens thoracic or abdominal cavity to clamp/ligate internal liver, visceral, or cardiac hemorrhage.'
  },
  projectile_extraction: {
    key: 'projectile_extraction',
    label: 'Retained Bullet / Shrapnel Extraction & Debridement',
    complexity: 5,
    isMajorSurgery: false,
    durationMin: 35,
    baseMortalityPct: 3,
    recoveryDays: '7–21 days',
    desc: 'Locates and extracts lodged projectiles/fragments, debrides devitalized tissue, and sharply lowers sepsis risk.'
  },
  chest_tube_thoracostomy: {
    key: 'chest_tube_thoracostomy',
    label: 'Tube Thoracostomy (Chest Tube & Lung Repair)',
    complexity: 5.5,
    isMajorSurgery: false,
    durationMin: 25,
    baseMortalityPct: 5,
    recoveryDays: '10–21 days',
    desc: 'Drains hemopneumothorax, re-expands collapsed lung, and definitively restores SpO2 ventilation.'
  },
  vascular_repair_ligation: {
    key: 'vascular_repair_ligation',
    label: 'Arterial Vascular Repair / Shunt (Limb Salvage)',
    complexity: 7,
    isMajorSurgery: true,
    durationMin: 55,
    baseMortalityPct: 6,
    recoveryDays: '14–35 days',
    desc: 'Repairs or shunts severed femoral/brachial/carotid vessels so tourniquets can be removed without losing the limb.'
  },
  fracture_fixation: {
    key: 'fracture_fixation',
    label: 'Fracture Reduction, Splinting & Internal Fixation',
    complexity: 5,
    isMajorSurgery: false,
    durationMin: 40,
    baseMortalityPct: 2,
    recoveryDays: '28–60 days',
    desc: 'Realigns and stabilizes broken long bones, halting bone-marrow bleed, easing pain, and accelerating functional recovery.'
  },
  burn_debridement_parkland: {
    key: 'burn_debridement_parkland',
    label: 'Burn Debridement, Escharotomy & Parkland Resuscitation',
    complexity: 6,
    isMajorSurgery: true,
    durationMin: 50,
    baseMortalityPct: 8,
    recoveryDays: '21–60 days',
    desc: 'Excises charred eschar, stops burn plasma leak, and infuses Parkland crystalloid/albumin volume.'
  },
  trauma_resuscitation_blood: {
    key: 'trauma_resuscitation_blood',
    label: 'Aid Station Shock Resuscitation & Active Rewarming',
    complexity: 3.5,
    isMajorSurgery: false,
    durationMin: 20,
    baseMortalityPct: 3,
    recoveryDays: '2–7 days',
    desc: 'Rapidly replaces lost blood volume, reverses hypothermia (< 35 °C) and coagulopathy, and stabilizes patients before OR.'
  },
  sepsis_abscess_debridement: {
    key: 'sepsis_abscess_debridement',
    label: 'Sepsis Control, Abscess Drainage & IV Antibiotics',
    complexity: 4.5,
    isMajorSurgery: false,
    durationMin: 35,
    baseMortalityPct: 6,
    recoveryDays: '7–21 days',
    desc: 'Excises infected necrotic tissue, flushes wound tracks, and clears systemic wound sepsis.'
  },
  emergency_amputation: {
    key: 'emergency_amputation',
    label: 'Life-Saving Surgical Amputation & Stump Closure',
    complexity: 6,
    isMajorSurgery: true,
    durationMin: 40,
    baseMortalityPct: 9,
    recoveryDays: '30–90 days',
    desc: 'Definitively halts unsalvageable crushed/gangrenous extremity hemorrhage when vascular salvage is impossible.'
  },
  neuro_craniotomy: {
    key: 'neuro_craniotomy',
    label: 'Cranial Decompression / Burr Hole (TBI / Hematoma)',
    complexity: 9,
    isMajorSurgery: true,
    durationMin: 90,
    baseMortalityPct: 20,
    recoveryDays: '30–120 days',
    desc: 'Relieves life-threatening intracranial pressure from severe head trauma, hematomas, or depressed skull fractures.'
  }
});

// ============================================================================
// PART 3: DISEASES, TOXICOLOGY & INTERNAL MEDICINE CATALOGS
// ============================================================================

export const CLINICAL_MODES = Object.freeze({
  trauma: { key: 'trauma', label: 'Trauma & Surgery (Aid Station / OR)' },
  disease: { key: 'disease', label: 'Disease, Poison & Internal Medicine' }
});

export const CLINICAL_DISEASE_SEVERITIES = Object.freeze({
  mild: { key: 'mild', label: 'Mild / Early Onset', diffModPct: 14, mortMult: 0.25, condSev: 'mild' },
  moderate: { key: 'moderate', label: 'Moderate / Established', diffModPct: 0, mortMult: 1.0, condSev: 'moderate' },
  severe: { key: 'severe', label: 'Severe / Decompensating', diffModPct: -14, mortMult: 2.1, condSev: 'severe' },
  critical: { key: 'critical', label: 'Critical / Multi-Organ Crisis', diffModPct: -28, mortMult: 3.4, condSev: 'severe' }
});

export const CLINICAL_DIAGNOSTIC_TIERS = Object.freeze({
  symptom_guess: { key: 'symptom_guess', label: 'Bedside Symptom Guess (-14%, Misdiagnosis Risk)', modPct: -14 },
  clinical_exam: { key: 'clinical_exam', label: 'Thorough Physical Exam & History (+0%)', modPct: 0 },
  lab_imaging: { key: 'lab_imaging', label: 'Blood Panel, Cultures, Pulse-Ox & Imaging (+14%)', modPct: 14 },
  molecular_scanner: { key: 'molecular_scanner', label: 'Rapid PCR / Sci-Fi Bio-Scanner (+24%)', modPct: 24 }
});

export const CLINICAL_THERAPY_TIERS = Object.freeze({
  supportive_only: {
    key: 'supportive_only',
    label: 'Supportive Care (Rest, Oral Fluids, Compresses)',
    baseModPct: -4
  },
  herbal_historical: {
    key: 'herbal_historical',
    label: 'Historical Apothecary (Quinine, Willow Bark, Poultices)',
    baseModPct: 0
  },
  iv_fluids_o2: {
    key: 'iv_fluids_o2',
    label: 'IV Fluids, Electrolytes & Supplemental O2',
    baseModPct: 8
  },
  broad_antibiotics: {
    key: 'broad_antibiotics',
    label: 'Broad-Spectrum Antibiotics (Penicillin / Ceftriaxone)',
    baseModPct: 4
  },
  antiviral_antiparasitic: {
    key: 'antiviral_antiparasitic',
    label: 'Targeted Antivirals / Antimalarials / Antiparasitics',
    baseModPct: 4
  },
  antidote_antivenom: {
    key: 'antidote_antivenom',
    label: 'Specific Antidote / Naloxone / Antivenom / Epinephrine / Atropine',
    baseModPct: 6
  },
  hyperbaric_icu: {
    key: 'hyperbaric_icu',
    label: 'ICU Ventilation / Hyperbaric Chamber / G-CSF Marrow Support',
    baseModPct: 12
  },
  scifi_panacea: {
    key: 'scifi_panacea',
    label: 'Sci-Fi Nanite Bioscrub / Cellular Antitoxin',
    baseModPct: 28
  }
});

export const CLINICAL_DISEASE_PROFILES = Object.freeze({
  bacterial_sepsis: {
    key: 'bacterial_sepsis',
    label: 'Bacterial Infection / Pneumonia / Wound Sepsis',
    conditionKey: 'wound_sepsis',
    linkedConditions: ['wound_sepsis', 'bio_contamination'],
    pathogenClass: 'bacterial',
    complexity: 5.5,
    baseMortalityPct: 18,
    durationMin: 40,
    recoveryLabel: '3–10 days',
    contagion: 'Low–Moderate (Contact / Droplet if Pneumonia)',
    bestTherapies: ['broad_antibiotics', 'scifi_panacea'],
    goodTherapies: ['iv_fluids_o2', 'hyperbaric_icu'],
    ineffectiveTherapies: ['antiviral_antiparasitic', 'antidote_antivenom'],
    desc: 'Bacterial systemic infection or pneumonia. Broad-spectrum antibiotics + IV fluids dramatically reduce septic shock mortality.'
  },
  viral_febrile: {
    key: 'viral_febrile',
    label: 'Viral Influenza / Systemic Hemorrhagic Fever',
    conditionKey: 'fever_infection',
    linkedConditions: ['fever_infection'],
    pathogenClass: 'viral',
    complexity: 4.5,
    baseMortalityPct: 6,
    durationMin: 25,
    recoveryLabel: '4–14 days',
    contagion: 'HIGH — Airborne / Droplet Isolation Recommended',
    bestTherapies: ['antiviral_antiparasitic', 'iv_fluids_o2', 'scifi_panacea'],
    goodTherapies: ['supportive_only', 'hyperbaric_icu', 'herbal_historical'],
    ineffectiveTherapies: ['broad_antibiotics', 'antidote_antivenom'],
    ineffectiveWarn: 'Antibiotics have ZERO curative effect on viral infections — switch to supportive hydration, IV fluids, or antivirals.',
    desc: 'Viral systemic febrile illness. Antibiotics are ineffective; hydration, fever control, antivirals, and isolation govern outcome.'
  },
  gi_dysentery: {
    key: 'gi_dysentery',
    label: 'Dysentery / Cholera / Severe Food Poisoning',
    conditionKey: 'dysentery_gi',
    linkedConditions: ['dysentery_gi'],
    pathogenClass: 'gi_dehydration',
    complexity: 4.0,
    baseMortalityPct: 14,
    durationMin: 30,
    recoveryLabel: '2–6 days',
    contagion: 'HIGH — Fecal-Oral (Boil Water & Isolate Latrine)',
    bestTherapies: ['iv_fluids_o2', 'broad_antibiotics', 'scifi_panacea'],
    goodTherapies: ['supportive_only', 'herbal_historical'],
    ineffectiveTherapies: ['antidote_antivenom'],
    desc: 'Rapid diarrheal fluid & electrolyte collapse. Aggressive IV/oral rehydration is the primary lifesaver alongside antimicrobials.'
  },
  parasitic_malaria: {
    key: 'parasitic_malaria',
    label: 'Vector-Borne / Parasitic Fever (Malaria / Typhus)',
    conditionKey: 'fever_infection',
    linkedConditions: ['fever_infection'],
    pathogenClass: 'parasitic',
    complexity: 5.5,
    baseMortalityPct: 16,
    durationMin: 35,
    recoveryLabel: '5–14 days',
    contagion: 'Vector-Borne (Mosquito / Louse Netting Required)',
    bestTherapies: ['antiviral_antiparasitic', 'scifi_panacea'],
    goodTherapies: ['herbal_historical', 'iv_fluids_o2', 'broad_antibiotics'],
    ineffectiveTherapies: ['antidote_antivenom'],
    desc: 'Cyclic febrile chills, hemolysis, and cerebral risk. Requires antimalarials (quinine/artemisinin) or doxycycline.'
  },
  toxin_envenomation: {
    key: 'toxin_envenomation',
    label: 'Venomous Bite / Heavy Metal / Biological Toxin',
    conditionKey: 'bio_contamination',
    linkedConditions: ['bio_contamination'],
    pathogenClass: 'toxin',
    complexity: 6.5,
    baseMortalityPct: 22,
    durationMin: 30,
    recoveryLabel: '2–7 days',
    contagion: 'Non-Contagious',
    bestTherapies: ['antidote_antivenom', 'scifi_panacea'],
    goodTherapies: ['iv_fluids_o2', 'hyperbaric_icu'],
    ineffectiveTherapies: ['broad_antibiotics', 'antiviral_antiparasitic'],
    ineffectiveWarn: 'Antibiotics/antivirals do not neutralize venoms or chemical toxins — administer specific antivenom/chelator and airway/IV support.',
    desc: 'Hemotoxic or neurotoxic envenomation / ingestion. Time-critical antivenom or chelator prevents coagulopathy and respiratory arrest.'
  },
  opioid_overdose: {
    key: 'opioid_overdose',
    label: 'Opioid / Sedative Overdose (Respiratory Arrest)',
    conditionKey: 'opioid_morphine',
    linkedConditions: ['opioid_morphine', 'sedative_benzo'],
    pathogenClass: 'overdose',
    complexity: 4.5,
    baseMortalityPct: 24,
    durationMin: 15,
    recoveryLabel: '4–12 hours',
    contagion: 'Non-Contagious',
    bestTherapies: ['antidote_antivenom', 'scifi_panacea'],
    goodTherapies: ['iv_fluids_o2', 'hyperbaric_icu'],
    ineffectiveTherapies: ['broad_antibiotics', 'antiviral_antiparasitic', 'herbal_historical'],
    ineffectiveWarn: 'Overdose causes acute brainstem respiratory arrest — requires Naloxone/reversal antidote and assisted O2 ventilation.',
    desc: 'Central respiratory depression from opioids or heavy sedatives. Rapid Naloxone + bag-valve-mask O2 reverses coma in minutes.'
  },
  alcohol_withdrawal: {
    key: 'alcohol_withdrawal',
    label: 'Alcohol Poisoning / Severe Withdrawal (DTs)',
    conditionKey: 'withdrawal_shakes',
    linkedConditions: ['withdrawal_shakes', 'alcohol_intox', 'hangover', 'stimulant_crash'],
    pathogenClass: 'metabolic',
    complexity: 5.0,
    baseMortalityPct: 12,
    durationMin: 30,
    recoveryLabel: '1–5 days',
    contagion: 'Non-Contagious',
    bestTherapies: ['iv_fluids_o2', 'antidote_antivenom', 'scifi_panacea'],
    goodTherapies: ['hyperbaric_icu', 'supportive_only'],
    ineffectiveTherapies: ['broad_antibiotics', 'antiviral_antiparasitic'],
    desc: 'Severe ethanol toxicity or delirium tremens. Requires IV thiamine, fluids, airway protection, and controlled sedative taper.'
  },
  nerve_chem_poison: {
    key: 'nerve_chem_poison',
    label: 'Nerve Agent / Organophosphate Poisoning',
    conditionKey: 'nerve_poisoning',
    linkedConditions: ['nerve_poisoning', 'chem_ocular_irritation'],
    pathogenClass: 'chem_tox',
    complexity: 6.5,
    baseMortalityPct: 32,
    durationMin: 20,
    recoveryLabel: '1–4 days',
    contagion: 'Secondary Surface Contamination — Wear PPE!',
    bestTherapies: ['antidote_antivenom', 'scifi_panacea'],
    goodTherapies: ['hyperbaric_icu', 'iv_fluids_o2'],
    ineffectiveTherapies: ['broad_antibiotics', 'antiviral_antiparasitic', 'herbal_historical'],
    ineffectiveWarn: 'Cholinergic crisis rapidly drowns airways — requires Atropine + 2-PAM Oxime antidote and ICU ventilation.',
    desc: 'Acetylcholinesterase inhibition causing seizures and bronchorrhea. Atropine + Pralidoxime + airway suction reverse crisis.'
  },
  co_cyanide_poison: {
    key: 'co_cyanide_poison',
    label: 'CO / Cyanide / Smoke Inhalation Hypoxia',
    conditionKey: 'co_cyanide_hypoxia',
    linkedConditions: ['co_cyanide_hypoxia'],
    pathogenClass: 'gas_hypoxia',
    complexity: 6.0,
    baseMortalityPct: 26,
    durationMin: 25,
    recoveryLabel: '6–48 hours',
    contagion: 'Non-Contagious',
    bestTherapies: ['hyperbaric_icu', 'antidote_antivenom', 'scifi_panacea'],
    goodTherapies: ['iv_fluids_o2'],
    ineffectiveTherapies: ['broad_antibiotics', 'antiviral_antiparasitic', 'herbal_historical'],
    desc: 'Blocks hemoglobin or mitochondrial O2 transport. Requires 100% high-flow / hyperbaric O2 and hydroxocobalamin for cyanide.'
  },
  ars_radiation: {
    key: 'ars_radiation',
    label: 'Acute Radiation Syndrome (ARS / Marrow Failure)',
    conditionKey: 'ars_hematopoietic',
    linkedConditions: ['ars_prodromal', 'ars_hematopoietic', 'ars_gi', 'ars_cns'],
    pathogenClass: 'radiation',
    complexity: 8.0,
    baseMortalityPct: 38,
    durationMin: 60,
    recoveryLabel: '14–90 days',
    contagion: 'Fallout Dust Decontamination Only',
    bestTherapies: ['hyperbaric_icu', 'scifi_panacea'],
    goodTherapies: ['broad_antibiotics', 'iv_fluids_o2', 'antidote_antivenom'],
    ineffectiveTherapies: ['herbal_historical', 'antiviral_antiparasitic'],
    desc: 'Bone marrow & GI crypt stem-cell collapse from > 1 Gy ionizing exposure. Needs reverse isolation, G-CSF, blood support & antibiotics.'
  },
  respiratory_asthma: {
    key: 'respiratory_asthma',
    label: 'Status Asthmaticus / Anaphylactic Airway Crisis',
    conditionKey: 'asthma_copd',
    linkedConditions: ['asthma_copd'],
    pathogenClass: 'airway',
    complexity: 4.5,
    baseMortalityPct: 16,
    durationMin: 15,
    recoveryLabel: '2–24 hours',
    contagion: 'Non-Contagious',
    bestTherapies: ['antidote_antivenom', 'iv_fluids_o2', 'scifi_panacea'],
    goodTherapies: ['hyperbaric_icu'],
    ineffectiveTherapies: ['broad_antibiotics', 'antiviral_antiparasitic'],
    desc: 'Acute bronchospasm or anaphylactic airway swelling. Epinephrine / nebulized bronchodilators + O2 rapidly reopen airflow.'
  },
  decompression_sickness: {
    key: 'decompression_sickness',
    label: 'Decompression Sickness / Vacuum Ebullism',
    conditionKey: 'dcs_bends',
    linkedConditions: ['dcs_bends', 'vacuum_ebullism'],
    pathogenClass: 'barotrauma',
    complexity: 7.0,
    baseMortalityPct: 24,
    durationMin: 90,
    recoveryLabel: '1–5 days',
    contagion: 'Non-Contagious',
    bestTherapies: ['hyperbaric_icu', 'scifi_panacea'],
    goodTherapies: ['iv_fluids_o2'],
    ineffectiveTherapies: ['broad_antibiotics', 'antiviral_antiparasitic', 'herbal_historical', 'antidote_antivenom'],
    ineffectiveWarn: 'Intravascular nitrogen/vapor bubbles require 100% O2 and Hyperbaric Recompression therapy.',
    desc: 'Arterial gas embolism or tissue ebullism from rapid ascent or vacuum loss. Requires immediate 100% O2 and recompression chamber.'
  },
  frostbite_hypothermia: {
    key: 'frostbite_hypothermia',
    label: 'Severe Hypothermia / Frostbite / Heatstroke',
    conditionKey: 'frostbite_injury',
    linkedConditions: ['frostbite_injury'],
    pathogenClass: 'thermal',
    complexity: 4.5,
    baseMortalityPct: 15,
    durationMin: 45,
    recoveryLabel: '1–14 days',
    contagion: 'Non-Contagious',
    bestTherapies: ['iv_fluids_o2', 'hyperbaric_icu', 'scifi_panacea'],
    goodTherapies: ['supportive_only'],
    ineffectiveTherapies: ['broad_antibiotics', 'antiviral_antiparasitic'],
    desc: 'Core thermal collapse or frozen extremities. Controlled warmed IV fluids, 38–40 °C thaw bath (or evaporative cooling for heatstroke).'
  },
  dehydration_starvation: {
    key: 'dehydration_starvation',
    label: 'Severe Dehydration / Electrolyte & Refeeding Crisis',
    conditionKey: null,
    linkedConditions: [],
    pathogenClass: 'metabolic_fluid',
    complexity: 3.5,
    baseMortalityPct: 12,
    durationMin: 40,
    recoveryLabel: '1–4 days',
    contagion: 'Non-Contagious',
    bestTherapies: ['iv_fluids_o2', 'scifi_panacea'],
    goodTherapies: ['supportive_only', 'hyperbaric_icu'],
    ineffectiveTherapies: ['broad_antibiotics', 'antiviral_antiparasitic', 'antidote_antivenom'],
    desc: 'Critical hypovolemic dehydration or starvation electrolyte depletion. Controlled IV/ORS resuscitation prevents refeeding arrhythmias.'
  },
  neuro_migraine_chronic: {
    key: 'neuro_migraine_chronic',
    label: 'Severe Migraine / Vestibular Vertigo / Chronic Pain Flare',
    conditionKey: 'migraine_vertigo',
    linkedConditions: ['migraine_vertigo', 'chronic_pain_injury'],
    pathogenClass: 'neuro',
    complexity: 3.5,
    baseMortalityPct: 1,
    durationMin: 25,
    recoveryLabel: '2–12 hours',
    contagion: 'Non-Contagious',
    bestTherapies: ['antidote_antivenom', 'iv_fluids_o2', 'scifi_panacea'],
    goodTherapies: ['supportive_only', 'herbal_historical'],
    ineffectiveTherapies: ['broad_antibiotics', 'antiviral_antiparasitic'],
    desc: 'Debilitating neurovascular headache, vertigo, or chronic musculoskeletal flare. Analgesics, antiemetics, and dark rest restore function.'
  },
  psych_acute_crisis: {
    key: 'psych_acute_crisis',
    label: 'Acute Combat Panic / Dissociative Catatonia',
    conditionKey: 'acute_panic',
    linkedConditions: ['acute_panic', 'cosmic_catatonia'],
    pathogenClass: 'psych',
    complexity: 4.5,
    baseMortalityPct: 2,
    durationMin: 30,
    recoveryLabel: '2–24 hours',
    contagion: 'Non-Contagious (Morale Stress Risk)',
    bestTherapies: ['supportive_only', 'antidote_antivenom', 'scifi_panacea'],
    goodTherapies: ['herbal_historical', 'iv_fluids_o2'],
    ineffectiveTherapies: ['broad_antibiotics', 'antiviral_antiparasitic'],
    desc: 'Acute stress reaction, combat shock, or horror-induced catatonia. Safe shelter, psychological grounding, and calm anxiolytics restore agency.'
  }
});

export function createDefaultClinicalState() {
  return {
    mode: 'trauma', // 'trauma' | 'disease'
    patientId: '',
    patientName: 'Manual Trauma Case',
    procedure: 'damage_control_laparotomy',
    facilityTier: 'aid_station',
    anesthesia: 'ketamine_tiva',
    bloodSupport: 'whole_blood',
    antibiotics: 'broad_spectrum_iv',
    teamSize: 'assisted',
    clinicianSkill: 6,
    patientShockClass: 2,
    patientCoreTempC: 36.2,
    internalBleedMlSec: 4.5,
    externalBleedMlSec: 1.5,
    pneumoSeverity: 0,
    burnTbsaPct: 0,
    hasRetainedProjectile: true,
    hasWoundSepsis: false,
    hasCardiacDamage: false,
    patientHygienePct: 90,
    patientBloodstained: false,
    amputationLimbKey: 'left_leg',
    // Disease / Internal Medicine fields
    diseaseKey: 'bacterial_sepsis',
    diseaseSeverity: 'moderate',
    diagnosticTier: 'clinical_exam',
    therapyTier: 'broad_antibiotics',
    onsetDelayHours: 8,
    patientEndurance: 5,
    patientDehydrationPct: 2.0,
    patientRadiationGy: 0,
    notes: 'Select a patient via Pull Patient or switch between Trauma & Surgery and Disease / Internal Medicine.',
    lastRollOutcome: null
  };
}

export function normalizeClinicalState(raw) {
  const def = createDefaultClinicalState();
  if (!raw || typeof raw !== 'object') return def;
  const pick = (k, map, fb) => (map[k] ? k : fb);
  const num = (v, min, max, fb) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  return {
    mode: raw.mode === 'disease' ? 'disease' : 'trauma',
    patientId: String(raw.patientId || ''),
    patientName: String(raw.patientName || def.patientName).slice(0, 72),
    procedure: pick(raw.procedure, CLINICAL_PROCEDURES, def.procedure),
    facilityTier: pick(raw.facilityTier, CLINICAL_FACILITY_TIERS, def.facilityTier),
    anesthesia: pick(raw.anesthesia, CLINICAL_ANESTHESIA_TIERS, def.anesthesia),
    bloodSupport: pick(raw.bloodSupport, CLINICAL_BLOOD_SUPPORT, def.bloodSupport),
    antibiotics: pick(raw.antibiotics, CLINICAL_ANTIBIOTICS, def.antibiotics),
    teamSize: pick(raw.teamSize, CLINICAL_TEAM_SIZES, def.teamSize),
    clinicianSkill: round1(num(raw.clinicianSkill, 1, 10, 6)),
    patientShockClass: Math.round(num(raw.patientShockClass, 0, 4, 2)),
    patientCoreTempC: round1(num(raw.patientCoreTempC, 24, 42.5, 36.2)),
    internalBleedMlSec: round1(num(raw.internalBleedMlSec, 0, 60, 0)),
    externalBleedMlSec: round1(num(raw.externalBleedMlSec, 0, 60, 0)),
    pneumoSeverity: Math.round(num(raw.pneumoSeverity, 0, 1, 0) * 100) / 100,
    burnTbsaPct: round1(num(raw.burnTbsaPct, 0, 95, 0)),
    hasRetainedProjectile: Boolean(raw.hasRetainedProjectile),
    hasWoundSepsis: Boolean(raw.hasWoundSepsis),
    hasCardiacDamage: Boolean(raw.hasCardiacDamage),
    patientHygienePct: Math.round(num(raw.patientHygienePct, 0, 100, 90)),
    patientBloodstained: Boolean(raw.patientBloodstained),
    amputationLimbKey: String(raw.amputationLimbKey || 'left_leg'),
    diseaseKey: pick(raw.diseaseKey, CLINICAL_DISEASE_PROFILES, def.diseaseKey),
    diseaseSeverity: pick(raw.diseaseSeverity, CLINICAL_DISEASE_SEVERITIES, def.diseaseSeverity),
    diagnosticTier: pick(raw.diagnosticTier, CLINICAL_DIAGNOSTIC_TIERS, def.diagnosticTier),
    therapyTier: pick(raw.therapyTier, CLINICAL_THERAPY_TIERS, def.therapyTier),
    onsetDelayHours: round1(num(raw.onsetDelayHours, 0, 720, 8)),
    patientEndurance: round1(num(raw.patientEndurance, 1, 10, 5)),
    patientDehydrationPct: round1(num(raw.patientDehydrationPct, 0, 15, 0)),
    patientRadiationGy: Math.round(num(raw.patientRadiationGy, 0, 30, 0) * 100) / 100,
    notes: String(raw.notes || '').slice(0, 320),
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

function detectDiseaseProfileFromMedical(med) {
  const conds = Array.isArray(med?.conditions) ? med.conditions : [];
  const radGy = Number(med?.radiationDoseGy) || 0;
  const dehPct = Number(med?.survival?.dehydrationPct) || 0;
  const coreC = Number.isFinite(med?.coreTempC) ? med.coreTempC : 37.0;

  // Priority order for life-threatening medical conditions
  const priorityMap = [
    ['nerve_poisoning', 'nerve_chem_poison'],
    ['co_cyanide_hypoxia', 'co_cyanide_poison'],
    ['vacuum_ebullism', 'decompression_sickness'],
    ['dcs_bends', 'decompression_sickness'],
    ['ars_cns', 'ars_radiation'],
    ['ars_gi', 'ars_radiation'],
    ['ars_hematopoietic', 'ars_radiation'],
    ['ars_prodromal', 'ars_radiation'],
    ['wound_sepsis', 'bacterial_sepsis'],
    ['bio_contamination', 'toxin_envenomation'],
    ['opioid_morphine', 'opioid_overdose'],
    ['dysentery_gi', 'gi_dysentery'],
    ['fever_infection', 'viral_febrile'],
    ['asthma_copd', 'respiratory_asthma'],
    ['withdrawal_shakes', 'alcohol_withdrawal'],
    ['alcohol_intox', 'alcohol_withdrawal'],
    ['sedative_benzo', 'opioid_overdose'],
    ['frostbite_injury', 'frostbite_hypothermia'],
    ['cosmic_catatonia', 'psych_acute_crisis'],
    ['acute_panic', 'psych_acute_crisis'],
    ['migraine_vertigo', 'neuro_migraine_chronic'],
    ['chronic_pain_injury', 'neuro_migraine_chronic'],
    ['chem_ocular_irritation', 'nerve_chem_poison'],
    ['hangover', 'alcohol_withdrawal'],
    ['stimulant_crash', 'alcohol_withdrawal']
  ];

  for (const [cKey, dKey] of priorityMap) {
    const found = conds.find((c) => c.type === cKey);
    if (found) {
      let sev = found.severity === 'severe' ? 'severe' : found.severity === 'mild' ? 'mild' : 'moderate';
      if (cKey === 'ars_cns' || cKey === 'ars_gi' || (found.severity === 'severe' && (med.consciousness === 'unconscious' || coreC >= 40 || coreC <= 33))) {
        sev = 'critical';
      }
      return { diseaseKey: dKey, severity: sev, matchedCond: found };
    }
  }
  if (radGy >= 0.7) {
    return { diseaseKey: 'ars_radiation', severity: radGy >= 6 ? 'critical' : radGy >= 2 ? 'severe' : 'moderate', matchedCond: null };
  }
  if (coreC < 35.0 || coreC >= 39.6) {
    return { diseaseKey: 'frostbite_hypothermia', severity: (coreC < 32.0 || coreC >= 41.0) ? 'critical' : 'severe', matchedCond: null };
  }
  if (dehPct >= 5.0) {
    return { diseaseKey: 'dehydration_starvation', severity: dehPct >= 10 ? 'critical' : dehPct >= 7.5 ? 'severe' : 'moderate', matchedCond: null };
  }
  return null;
}

/**
 * Extract a clinical state snapshot from a live combatant and auto-pick Trauma vs Disease mode & intervention.
 */
export function buildClinicalSnapshotFromCombatant(combatant, prevState = null) {
  const base = normalizeClinicalState(prevState);
  if (!combatant) return base;
  const med = normalizeMedicalState(combatant.medical, combatant);
  const v = med.vitals || {};

  let extBleed = 0;
  let intBleed = 0;
  let burnTbsa = 0;
  let hasRetained = false;
  let hasFrac = false;
  (med.wounds || []).forEach((w) => {
    extBleed += (w.bleedExtremityMlSec || 0) + (w.bleedPackableMlSec || 0);
    intBleed += (w.bleedInternalMlSec || 0);
    burnTbsa += (w.burnTbsaPct || 0);
    if ((w.flags || []).some((f) => /retained|lodged/i.test(String(f)))) hasRetained = true;
    if (w.legsDisabled || w.armsDisabled || (w.flags || []).some((f) => /fracture/i.test(String(f)))) hasFrac = true;
  });
  const hasSepsis = (med.conditions || []).some((c) => c.type === 'wound_sepsis');
  const hasCardiac = (med.cardiacDamage || 0) >= 0.25;
  const pneumo = Number(med.pneumoSeverity) || 0;
  const shockClass = Number(v.shockClass) || 0;
  const coreC = Number.isFinite(med.coreTempC) ? med.coreTempC : 37.0;
  const dehPct = Number(med.survival?.dehydrationPct) || 0;
  const hygienePct = Number.isFinite(Number(med.survival?.hygienePct)) ? Math.round(Number(med.survival.hygienePct)) : 90;
  const bloodstained = Boolean(med.survival?.bloodstained);
  const radGy = Number(med.radiationDoseGy) || 0;
  const endurance = Number.isFinite(combatant.endurance) ? combatant.endurance : 5;

  const hasMajorTrauma = (med.wounds || []).length > 0 && (intBleed >= 1.0 || extBleed >= 1.0 || pneumo >= 0.15 || burnTbsa >= 8 || hasRetained || hasFrac || hasCardiac);
  const detectedDisease = detectDiseaseProfileFromMedical(med);

  // Switch to Disease mode automatically if the patient has an illness/condition and no acute bleeding/trauma (or if already in disease mode and a condition exists)
  const chosenMode = detectedDisease && (!hasMajorTrauma || base.mode === 'disease') ? 'disease' : 'trauma';

  // Auto-recommend the highest-priority trauma intervention
  let recProc = base.procedure;
  if (shockClass >= 3 && intBleed < 1.5 && extBleed < 1.5) recProc = 'trauma_resuscitation_blood';
  else if (intBleed >= 2.0 || hasCardiac) recProc = 'damage_control_laparotomy';
  else if (pneumo >= 0.22) recProc = 'chest_tube_thoracostomy';
  else if (extBleed >= 2.0) recProc = 'vascular_repair_ligation';
  else if ((med.concussionLoad || 0) >= 55) recProc = 'neuro_craniotomy';
  else if (burnTbsa >= 12) recProc = 'burn_debridement_parkland';
  else if (hasSepsis) recProc = 'sepsis_abscess_debridement';
  else if (hasRetained) recProc = 'projectile_extraction';
  else if (hasFrac) recProc = 'fracture_fixation';
  else if (coreC < 35.0 || shockClass >= 2) recProc = 'trauma_resuscitation_blood';

  const recDiseaseKey = detectedDisease?.diseaseKey || base.diseaseKey;
  const recDiseaseSev = detectedDisease?.severity || base.diseaseSeverity;
  const recDiseaseSpec = CLINICAL_DISEASE_PROFILES[recDiseaseKey];
  const recTherapy = recDiseaseSpec?.bestTherapies?.[0] || base.therapyTier;

  const summaryBits = [];
  if (chosenMode === 'disease' && recDiseaseSpec) {
    summaryBits.push(`${recDiseaseSpec.label} (${recDiseaseSev})`);
    summaryBits.push(`Core ${coreC.toFixed(1)}°C`);
    if (dehPct >= 2) summaryBits.push(`Dehydr ${dehPct.toFixed(1)}%`);
    if (radGy >= 0.5) summaryBits.push(`Rad ${radGy.toFixed(1)} Gy`);
  } else {
    summaryBits.push(`Shock Class ${shockClass}`);
    summaryBits.push(`Core ${coreC.toFixed(1)}°C`);
    summaryBits.push(`Bleed Int ${intBleed.toFixed(1)} / Ext ${extBleed.toFixed(1)} mL/s`);
    if (pneumo >= 0.1) summaryBits.push(`Pneumo ${Math.round(pneumo * 100)}%`);
    if (burnTbsa >= 1) summaryBits.push(`Burn ${burnTbsa.toFixed(0)}% TBSA`);
    if (hasRetained) summaryBits.push('Retained Projectile');
    if (hasSepsis) summaryBits.push('Active Sepsis');
  }

  return normalizeClinicalState(Object.assign({}, base, {
    mode: chosenMode,
    patientId: combatant.id,
    patientName: combatant.name,
    procedure: recProc,
    patientShockClass: shockClass,
    patientCoreTempC: coreC,
    internalBleedMlSec: round1(intBleed),
    externalBleedMlSec: round1(extBleed),
    pneumoSeverity: Math.round(pneumo * 100) / 100,
    burnTbsaPct: round1(Math.min(95, burnTbsa)),
    hasRetainedProjectile: hasRetained,
    hasWoundSepsis: hasSepsis,
    hasCardiacDamage: hasCardiac,
    patientHygienePct: hygienePct,
    patientBloodstained: bloodstained,
    diseaseKey: recDiseaseKey,
    diseaseSeverity: recDiseaseSev,
    therapyTier: detectedDisease ? recTherapy : base.therapyTier,
    patientEndurance: endurance,
    patientDehydrationPct: round1(dehPct),
    patientRadiationGy: Math.round(radGy * 100) / 100,
    notes: `${combatant.name}: ${summaryBits.join(' • ')}`,
    lastRollOutcome: null
  }));
}

function evaluateDiseaseScenario(st) {
  const dis = CLINICAL_DISEASE_PROFILES[st.diseaseKey] || CLINICAL_DISEASE_PROFILES.bacterial_sepsis;
  const sev = CLINICAL_DISEASE_SEVERITIES[st.diseaseSeverity] || CLINICAL_DISEASE_SEVERITIES.moderate;
  const fac = CLINICAL_FACILITY_TIERS[st.facilityTier] || CLINICAL_FACILITY_TIERS.aid_station;
  const diag = CLINICAL_DIAGNOSTIC_TIERS[st.diagnosticTier] || CLINICAL_DIAGNOSTIC_TIERS.clinical_exam;
  const ther = CLINICAL_THERAPY_TIERS[st.therapyTier] || CLINICAL_THERAPY_TIERS.supportive_only;
  const team = CLINICAL_TEAM_SIZES[st.teamSize] || CLINICAL_TEAM_SIZES.assisted;
  const era = getMedicalEraSpec(getGameSettings());

  const effSkill = clamp(scaleSkillValue(st.clinicianSkill), 1, 10);
  const warnings = [];
  const factors = [`Clinician ${effSkill.toFixed(1)}`, `Complex ${dis.complexity}`];

  // Pharmacological / Therapeutic Match evaluation
  let therapyMatchMod = ther.baseModPct;
  let therapyMatchLabel = 'Supportive / Partial Match';
  if (dis.bestTherapies.includes(ther.key)) {
    therapyMatchMod = ther.key === 'scifi_panacea' ? 32 : 24;
    therapyMatchLabel = 'First-Line Targeted Match (+24%)';
    factors.push(`Targeted Therapy +${therapyMatchMod}%`);
  } else if (dis.goodTherapies.includes(ther.key)) {
    therapyMatchMod = 8;
    therapyMatchLabel = 'Helpful Supportive Adjunct (+8%)';
    factors.push('Supportive Adjunct +8%');
  } else if (dis.ineffectiveTherapies.includes(ther.key)) {
    therapyMatchMod = -18;
    therapyMatchLabel = 'MISMATCHED THERAPY (-18%)';
    factors.push('Mismatched Therapy -18%');
    warnings.push(dis.ineffectiveWarn || `${ther.label.split(' (')[0]} does not directly cure ${dis.label}.`);
  }

  let rawChance = 54 + (effSkill - dis.complexity) * 7.2 + sev.diffModPct + Math.round(fac.modPct * 0.65) + diag.modPct + therapyMatchMod + Math.round(team.modPct * 0.6);
  if (sev.diffModPct !== 0) factors.push(`${sev.key} ${sev.diffModPct > 0 ? '+' : ''}${sev.diffModPct}%`);
  if (diag.modPct !== 0) factors.push(`Diag ${diag.modPct > 0 ? '+' : ''}${diag.modPct}%`);

  // Patient immune / physiological reserve (Endurance, Fever/Hypothermia, Dehydration, Radiation, Treatment Delay)
  const endMod = Math.round((st.patientEndurance - 5) * 2.5);
  if (endMod !== 0) {
    rawChance += endMod;
    factors.push(`Endurance ${endMod > 0 ? '+' : ''}${endMod}%`);
  }
  if (st.patientDehydrationPct >= 5) {
    const dehPen = Math.round((st.patientDehydrationPct - 4) * 3.2);
    rawChance -= dehPen;
    factors.push(`Dehydration (${st.patientDehydrationPct}%) -${dehPen}%`);
    if (ther.key !== 'iv_fluids_o2' && ther.key !== 'hyperbaric_icu' && ther.key !== 'scifi_panacea') {
      warnings.push('Severe dehydration — administer IV/oral electrolytes alongside primary treatment.');
    }
  }
  if (st.patientCoreTempC >= 40.2 || st.patientCoreTempC < 34.0) {
    rawChance -= 12;
    factors.push(`Extreme Core Temp (${st.patientCoreTempC}°C) -12%`);
    warnings.push(st.patientCoreTempC >= 40.2 ? 'Hyperpyrexia (> 40.2 °C) risks febrile seizures & organ failure!' : 'Hypothermia (< 34 °C) impairs immune & metabolic recovery.');
  }
  // Delayed presentation penalty (especially acute toxins, overdoses, nerve agents, bacterial sepsis)
  const isTimeCritical = ['toxin', 'overdose', 'chem_tox', 'gas_hypoxia', 'airway', 'barotrauma'].includes(dis.pathogenClass);
  const delayThreshHr = isTimeCritical ? 1.5 : 24;
  if (st.onsetDelayHours > delayThreshHr) {
    const delayPen = Math.min(24, Math.round(Math.log2(st.onsetDelayHours / delayThreshHr + 1) * (isTimeCritical ? 9 : 6)));
    rawChance -= delayPen;
    factors.push(`Delayed Care (${st.onsetDelayHours}h) -${delayPen}%`);
  }
  if (dis.key === 'ars_radiation' && st.patientRadiationGy >= 6) {
    rawChance -= 22;
    factors.push(`High Dose (${st.patientRadiationGy} Gy) -22%`);
    warnings.push('> 6 Gy GI/CNS Acute Radiation Syndrome carries severe mortality outside ICU / Sci-Fi Medbay.');
  }

  // Era ceiling
  const eraMod = era.rank === 0 ? -12 : era.rank === 1 ? -4 : era.rank === 3 ? 10 : 0;
  if (eraMod !== 0) {
    rawChance += eraMod;
    factors.push(`Medical Era ${eraMod > 0 ? '+' : ''}${eraMod}%`);
  }

  const chancePct = Math.round(clamp(rawChance, 4, 97));
  const partialMax = Math.min(98, chancePct + 18);

  // Untreated vs Treated Mortality Risk %
  const untreatedMort = Math.round(clamp(dis.baseMortalityPct * sev.mortMult + (st.patientDehydrationPct >= 8 ? 14 : 0) + (dis.key === 'ars_radiation' && st.patientRadiationGy >= 6 ? 35 : 0), 1, 96));
  const therapyProtection = dis.bestTherapies.includes(ther.key) ? 0.35 : dis.goodTherapies.includes(ther.key) ? 0.62 : dis.ineffectiveTherapies.includes(ther.key) ? 1.05 : 0.80;
  let treatedMort = untreatedMort * therapyProtection * (era.rank === 0 ? 1.3 : era.rank === 3 ? 0.35 : 1.0) - Math.max(0, (effSkill - 5) * 1.5);
  if (diag.key === 'symptom_guess') treatedMort += 5;
  const mortalityPct = Math.round(clamp(treatedMort, 1, 94));

  const durationMin = Math.max(5, Math.round(dis.durationMin * team.durMult));

  let verdict = 'Manageable Medical Case';
  let verdictTone = 'warn';
  if (chancePct >= 75 && mortalityPct <= 10) {
    verdict = 'Favorable Recovery Odds';
    verdictTone = 'ok';
  } else if (chancePct < 42 || mortalityPct >= 30 || dis.ineffectiveTherapies.includes(ther.key)) {
    verdict = dis.ineffectiveTherapies.includes(ther.key) ? 'THERAPY MISMATCH' : 'Critical Medical Crisis';
    verdictTone = 'danger';
  }

  return {
    mode: 'disease',
    state: st,
    effSkill: round1(effSkill),
    chancePct,
    partialMax,
    mortalityPct,
    untreatedMortalityPct: untreatedMort,
    postOpSepsisPct: null,
    contagionNote: dis.contagion,
    therapyMatchLabel,
    durationMin,
    recoveryDays: dis.recoveryLabel,
    lethalTriadActive: false,
    eraLabel: era.label,
    warnings,
    factors,
    verdict,
    verdictTone
  };
}

/**
 * Evaluate Aid Station / Hospital Surgery OR Disease / Internal Medicine odds,
 * Lethal Triad / mortality risk, and clinical warnings.
 */
export function evaluateClinicalScenario(rawState) {
  const st = normalizeClinicalState(rawState);
  if (st.mode === 'disease') return evaluateDiseaseScenario(st);
  const proc = CLINICAL_PROCEDURES[st.procedure];
  const fac = CLINICAL_FACILITY_TIERS[st.facilityTier];
  const anes = CLINICAL_ANESTHESIA_TIERS[st.anesthesia];
  const blood = CLINICAL_BLOOD_SUPPORT[st.bloodSupport];
  const abx = CLINICAL_ANTIBIOTICS[st.antibiotics];
  const team = CLINICAL_TEAM_SIZES[st.teamSize];
  const era = getMedicalEraSpec(getGameSettings());

  const effSkill = clamp(scaleSkillValue(st.clinicianSkill), 1, 10);
  const warnings = [];
  const factors = [`Clinician ${effSkill.toFixed(1)}`, `Complex ${proc.complexity}`];

  // Lethal Triad assessment: Hypothermia (< 35 C) + Severe Shock (Class III/IV) + Active Hemorrhage
  const isHypothermic = st.patientCoreTempC < 35.0;
  const isSevereHypo = st.patientCoreTempC < 32.5;
  const totalBleed = st.internalBleedMlSec + st.externalBleedMlSec;
  const lethalTriadActive = isHypothermic && st.patientShockClass >= 3 && totalBleed >= 1.5;

  let rawChance = 54 + (effSkill - proc.complexity) * 7.5 + fac.modPct + team.modPct;
  if (fac.modPct !== 0) factors.push(`${fac.key} ${fac.modPct > 0 ? '+' : ''}${fac.modPct}%`);
  if (team.modPct !== 0) factors.push(`Team ${team.modPct > 0 ? '+' : ''}${team.modPct}%`);

  // Facility complexity mismatch
  if (proc.complexity > fac.maxComplexity) {
    const gapPen = Math.round((proc.complexity - fac.maxComplexity) * 8);
    rawChance -= gapPen;
    factors.push(`Under-Equipped Facility -${gapPen}%`);
    warnings.push(`${proc.label} exceeds ${fac.label.split(' (')[0]} capability — high complication risk.`);
  }

  // Anesthesia effect
  const anesMod = proc.isMajorSurgery ? anes.majorModPct : anes.minorModPct;
  rawChance += anesMod;
  if (anesMod !== 0) factors.push(`Anesthesia ${anesMod > 0 ? '+' : ''}${anesMod}%`);
  if (proc.isMajorSurgery && (anes.key === 'none_restraint' || anes.key === 'local_block')) {
    warnings.push('Major cavity/vascular surgery without general or IV sedation risks acute neurogenic shock.');
  }

  // Shock & Blood Support
  if (st.patientShockClass >= 3) {
    const shockBasePen = st.patientShockClass >= 4 ? -22 : -12;
    const adjShock = shockBasePen + blood.shockModPct;
    rawChance += adjShock;
    factors.push(`Shock Class ${st.patientShockClass} + Blood (${adjShock >= 0 ? '+' : ''}${adjShock}%)`);
    if (blood.key === 'none') {
      warnings.push('Class III/IV shock with zero IV blood support — resuscitate immediately or mortality spikes!');
    }
  } else if (st.patientShockClass === 2 && blood.restoreMl >= 1000) {
    rawChance += 6;
    factors.push('Blood Reserve +6%');
  }

  // Lethal Triad / Hypothermia coagulopathy penalty
  if (isHypothermic) {
    const hypoPen = isSevereHypo ? 18 : 9;
    rawChance -= hypoPen;
    factors.push(`Hypothermia (${st.patientCoreTempC}°C) -${hypoPen}%`);
  }
  if (lethalTriadActive) {
    rawChance -= 10;
    factors.push('LETHAL TRIAD -10%');
    warnings.push('LETHAL TRIAD ACTIVE (Hypothermia + Shock + Coagulopathy) — prioritize rewarming & whole blood!');
  }

  if (st.hasCardiacDamage && (proc.key === 'damage_control_laparotomy' || proc.key === 'neuro_craniotomy')) {
    rawChance -= 14;
    factors.push('Myocardial Trauma -14%');
  }
  if (st.hasWoundSepsis && proc.key !== 'sepsis_abscess_debridement') {
    rawChance -= 8;
    factors.push('Active Sepsis -8%');
  }

  // Era capability ceiling / modifier
  const eraMod = era.rank === 0 ? -12 : era.rank === 1 ? -4 : era.rank === 3 ? 10 : 0;
  if (eraMod !== 0) {
    rawChance += eraMod;
    factors.push(`Medical Era ${eraMod > 0 ? '+' : ''}${eraMod}%`);
  }

  const chancePct = Math.round(clamp(rawChance, 4, 97));
  const partialMax = Math.min(98, chancePct + 16);

  // Peri-operative mortality risk %
  let rawMort = proc.baseMortalityPct + anes.mortalityAddPct;
  rawMort += st.patientShockClass >= 4 ? 26 : st.patientShockClass === 3 ? 13 : st.patientShockClass === 2 ? 4 : 0;
  if (blood.coagFix > 0 && st.patientShockClass >= 3) rawMort -= Math.round(12 * blood.coagFix);
  if (isHypothermic) rawMort += isSevereHypo ? 14 : 6;
  if (st.hasCardiacDamage) rawMort += 18;
  if (proc.complexity > fac.maxComplexity) rawMort += (proc.complexity - fac.maxComplexity) * 5;
  rawMort -= Math.max(0, (effSkill - 5) * 2.2);
  if (era.rank === 0) rawMort *= 1.35;
  else if (era.rank === 3) rawMort *= 0.45;
  const mortalityPct = Math.round(clamp(rawMort, 1, 92));

  // Post-operative infection / sepsis risk %
  let rawSepsis = fac.baseSepsisPct * abx.sepsisMult * (era.sepsisRiskMult || 1.0);
  if (st.hasRetainedProjectile && proc.key !== 'projectile_extraction') rawSepsis += 16 * abx.sepsisMult;
  if (st.burnTbsaPct >= 15) rawSepsis += st.burnTbsaPct * 0.45 * abx.sepsisMult;
  if (st.hasWoundSepsis && proc.key !== 'sepsis_abscess_debridement') rawSepsis += 30;
  if (st.patientHygienePct < 40 || st.patientBloodstained) {
    const dirtyAdd = (st.facilityTier === 'field_improvised' || st.facilityTier === 'aid_station') ? 10 : 5;
    rawSepsis += dirtyAdd * Math.max(0.45, abx.sepsisMult);
    factors.push(`Filthy/Soiled Field Prep +${Math.round(dirtyAdd * Math.max(0.45, abx.sepsisMult))}% Sepsis`);
    if (st.facilityTier === 'field_improvised' || st.facilityTier === 'aid_station') {
      warnings.push('Unwashed / bloodstained patient skin elevates post-op surgical site sepsis risk — irrigate & scrub field.');
    }
  }
  if (proc.isMajorSurgery) rawSepsis *= 1.35;
  const postOpSepsisPct = Math.round(clamp(rawSepsis, 1, 95));

  const durationMin = Math.max(5, Math.round(proc.durationMin * team.durMult));

  let verdict = 'Moderate Surgical Risk';
  let verdictTone = 'warn';
  if (chancePct >= 75 && mortalityPct <= 12) {
    verdict = 'Favorable Clinical Outcome';
    verdictTone = 'ok';
  } else if (chancePct < 40 || mortalityPct >= 35 || lethalTriadActive) {
    verdict = lethalTriadActive ? 'CRITICAL — LETHAL TRIAD' : 'High-Risk Intervention';
    verdictTone = 'danger';
  }

  return {
    mode: 'trauma',
    state: st,
    effSkill: round1(effSkill),
    chancePct,
    partialMax,
    mortalityPct,
    postOpSepsisPct,
    durationMin,
    recoveryDays: proc.recoveryDays,
    lethalTriadActive,
    eraLabel: era.label,
    warnings,
    factors,
    verdict,
    verdictTone
  };
}

/**
 * Roll a Clinical / Surgical OR Disease / Internal Medicine treatment (d100) and generate structured outcome effects.
 */
export function resolveClinicalProcedureRoll(rawState, rawRoll = null, rng = Math.random) {
  const ev = evaluateClinicalScenario(rawState);
  const next = Object.assign({}, ev.state);
  const hasCustom = rawRoll !== null && rawRoll !== '' && Number.isFinite(Number(rawRoll)) && Number(rawRoll) >= 1 && Number(rawRoll) <= 100;
  const roll = hasCustom ? Math.round(Number(rawRoll)) : (Math.floor((rng || Math.random)() * 100) + 1);

  const critSuccess = roll <= Math.max(4, Math.round(ev.chancePct * 0.16));
  const success = roll <= ev.chancePct;
  const partial = !success && roll <= ev.partialMax;
  const critFail = !success && !partial && roll >= Math.max(92, 100 - Math.round(ev.mortalityPct * 0.35));

  if (next.mode === 'disease') {
    const dis = CLINICAL_DISEASE_PROFILES[next.diseaseKey] || CLINICAL_DISEASE_PROFILES.bacterial_sepsis;
    let tier = 'fail';
    let detail = '';
    if (critSuccess) {
      tier = 'crit_success';
      detail = `Rapid clinical turnaround for ${dis.label} (${ev.durationMin} min). Condition cleared/neutralized and vitals normalized.`;
    } else if (success) {
      tier = 'success';
      detail = `Effective treatment for ${dis.label} (${ev.durationMin} min). Acute crisis halted, symptoms downgraded/cleared (${ev.recoveryDays}).`;
    } else if (partial) {
      tier = 'partial';
      detail = `Partial stabilization (${ev.durationMin} min) — symptoms eased by 1 severity step and duration halved, but continued care needed.`;
    } else if (critFail) {
      tier = 'crit_fail';
      detail = `ACUTE DECOMPENSATION / ADVERSE REACTION — ${dis.label} worsened to severe/critical stage!${ev.mortalityPct >= 35 ? ' Immediate survival check advised.' : ''}`;
    } else {
      tier = 'fail';
      detail = `Treatment failed to arrest ${dis.label} — condition persists; verify diagnosis or upgrade therapy/facility.`;
    }

    const outcome = {
      mode: 'disease',
      tier,
      success: success || critSuccess,
      partial,
      critFail,
      roll,
      isAuto: !hasCustom,
      chancePct: ev.chancePct,
      partialMax: ev.partialMax,
      mortalityPct: ev.mortalityPct,
      postOpSepsisPct: null,
      triggeredSepsis: false,
      durationMin: ev.durationMin,
      diseaseKey: next.diseaseKey,
      summary: `${tier === 'crit_success' ? 'CRIT CURE' : tier === 'success' ? 'TREATED' : tier === 'partial' ? 'STABILIZED' : tier === 'crit_fail' ? 'CRISIS' : 'FAILED'} (${hasCustom ? 'Roll' : 'Auto'} ${roll} ${success ? '≤' : '>'} ${ev.chancePct}%) — ${detail}`
    };
    next.lastRollOutcome = outcome;
    return { state: normalizeClinicalState(next), evalRes: ev, outcome };
  }

  const proc = CLINICAL_PROCEDURES[next.procedure];
  const blood = CLINICAL_BLOOD_SUPPORT[next.bloodSupport];

  // Secondary infection check on non-crit-success invasive procedures
  const sepRoll = Math.floor((rng || Math.random)() * 100) + 1;
  const triggeredSepsis = !critSuccess && sepRoll <= (success ? ev.postOpSepsisPct : Math.min(95, ev.postOpSepsisPct + 18));

  let tier = 'fail';
  let detail = '';
  if (critSuccess) {
    tier = 'crit_success';
    detail = `Textbook ${proc.label} (${ev.durationMin} min). Complete anatomical repair, zero surgical bleed, clean recovery (${ev.recoveryDays}).`;
  } else if (success) {
    tier = 'success';
    detail = `${proc.label} succeeded (${ev.durationMin} min). Primary threat resolved${blood.restoreMl > 0 ? `, +${blood.restoreMl} mL volume restored` : ''}.${triggeredSepsis ? ' Watch for post-op infection.' : ''}`;
  } else if (partial) {
    tier = 'partial';
    detail = `Partial stabilization (${ev.durationMin} min) — bleeding/damage reduced ~55% and critical window extended, but follow-up OR revision needed.${triggeredSepsis ? ' Post-op wound infection risk flagged.' : ''}`;
  } else if (critFail) {
    tier = 'crit_fail';
    detail = `SEVERE INTRA-OPERATIVE COMPLICATION — hemorrhage surge (+450 mL) and acute hemodynamic collapse!${ev.mortalityPct >= 40 ? ' Emergency survival check required!' : ''}`;
  } else {
    tier = 'fail';
    detail = `Procedure failed to control primary lesion (+220 mL intra-op blood loss). Re-stabilize and retry.${triggeredSepsis ? ' Contamination introduced post-op sepsis.' : ''}`;
  }

  const outcome = {
    tier,
    success: success || critSuccess,
    partial,
    critFail,
    roll,
    isAuto: !hasCustom,
    chancePct: ev.chancePct,
    partialMax: ev.partialMax,
    mortalityPct: ev.mortalityPct,
    postOpSepsisPct: ev.postOpSepsisPct,
    triggeredSepsis,
    durationMin: ev.durationMin,
    procedure: next.procedure,
    bloodRestoredMl: (success || partial) ? blood.restoreMl : Math.round(blood.restoreMl * 0.4),
    summary: `${tier === 'crit_success' ? 'CRIT SUCCESS' : tier === 'success' ? 'SUCCESS' : tier === 'partial' ? 'PARTIAL' : tier === 'crit_fail' ? 'CRIT COMPLICATION' : 'FAILED'} (${hasCustom ? 'Roll' : 'Auto'} ${roll} ${success ? '≤' : '>'} ${ev.chancePct}%) — ${detail}`
  };
  next.lastRollOutcome = outcome;

  return { state: normalizeClinicalState(next), evalRes: ev, outcome };
}

/**
 * Commit a resolved Clinical / Surgical outcome directly onto a combatant's live Medical state.
 */
export function applyClinicalOutcomeToCombatant(combatant, clinicalState, outcome = null) {
  if (!combatant) return null;
  const st = normalizeClinicalState(clinicalState);
  const res = outcome || st.lastRollOutcome;
  if (!res) return null;

  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  const med = combatant.medical;
  if (med.consciousness === 'dead') {
    return { applied: false, note: `${combatant.name} is already deceased.` };
  }

  // Handle Disease / Toxicology / Internal Medicine application
  if (st.mode === 'disease' || res.mode === 'disease') {
    const dis = CLINICAL_DISEASE_PROFILES[st.diseaseKey] || CLINICAL_DISEASE_PROFILES.bacterial_sepsis;
    const notes = [];
    const targetCondTypes = [...new Set([dis.conditionKey, ...(dis.linkedConditions || [])].filter(Boolean))];
    const stepDown = (sev) => (sev === 'severe' ? 'moderate' : 'mild');
    const stepUp = (sev) => (sev === 'mild' ? 'moderate' : 'severe');

    if (res.tier === 'crit_success' || res.tier === 'success') {
      const fullClear = res.tier === 'crit_success' || st.diseaseSeverity === 'mild' || st.diseaseSeverity === 'moderate' || ['overdose', 'chem_tox', 'gas_hypoxia', 'airway', 'neuro', 'psych', 'barotrauma'].includes(dis.pathogenClass);
      targetCondTypes.forEach((ck) => {
        const existing = (med.conditions || []).find((c) => c.type === ck);
        if (!existing) return;
        if (fullClear && !existing.isChronic) {
          med.conditions = removeConditionById(med.conditions, ck);
        } else if (fullClear && (ck === 'wound_sepsis' || ck.startsWith('ars_'))) {
          med.conditions = removeConditionById(med.conditions, ck);
        } else {
          // Severe/chronic condition downgraded to mild with shorter recovery window
          med.conditions = addOrUpdateCondition(med.conditions, {
            type: ck,
            severity: 'mild',
            isChronic: existing.isChronic,
            hours: existing.isChronic ? null : Math.max(1, (existing.remainingHours || 12) * 0.35)
          });
        }
      });
      notes.push(fullClear ? `${dis.label} cleared` : `${dis.label} downgraded to Mild`);

      // Direct physiological relief per disease class
      if (dis.key === 'nerve_chem_poison') {
        med.nerveToxLoad = 0;
        med.pneumoSeverity = Math.max(0, med.pneumoSeverity * 0.25);
        notes.push('Nerve toxin reversed');
      } else if (dis.key === 'co_cyanide_poison') {
        med.hypoxiaPoisonLoad = 0;
        notes.push('Cellular O2 transport restored');
      } else if (dis.key === 'gi_dysentery' || dis.key === 'dehydration_starvation') {
        if (med.survival) {
          med.survival.dehydrationPct = Math.max(0, round1((med.survival.dehydrationPct || 0) - (res.tier === 'crit_success' ? 6 : 4)));
          if (dis.key === 'dehydration_starvation') med.survival.kcalReserve = Math.min(2000, Math.max(med.survival.kcalReserve || 0, 1200));
        }
        notes.push('Hydration & electrolytes restored');
      } else if (dis.key === 'frostbite_hypothermia') {
        med.coreTempC = 37.0;
        med.wetnessPct = 0;
        if (med.survival) med.survival.frostbitePct = Math.max(0, (med.survival.frostbitePct || 0) - 40);
        notes.push('Core temp normalized (37.0°C)');
      } else if (dis.key === 'psych_acute_crisis') {
        med.suppressionPct = Math.max(0, (med.suppressionPct || 0) - 45);
        med.sanityPct = Math.min(100, (med.sanityPct ?? 100) + 12);
        notes.push('Composure & sanity stabilized');
      } else if (dis.key === 'bacterial_sepsis' || dis.key === 'viral_febrile' || dis.key === 'parasitic_malaria') {
        if (med.coreTempC > 37.6) med.coreTempC = 37.2;
        if (med.survival) med.survival.dehydrationPct = Math.max(0, round1((med.survival.dehydrationPct || 0) - 2.0));
        notes.push('Fever controlled');
      }
      med.painLoad = Math.max(0, Math.round(med.painLoad * 0.65));
    } else if (res.partial) {
      targetCondTypes.forEach((ck) => {
        const existing = (med.conditions || []).find((c) => c.type === ck);
        if (!existing) return;
        med.conditions = addOrUpdateCondition(med.conditions, {
          type: ck,
          severity: stepDown(existing.severity),
          isChronic: existing.isChronic,
          hours: existing.isChronic ? null : Math.max(1, (existing.remainingHours || 12) * 0.55)
        });
      });
      if (med.survival && (med.survival.dehydrationPct || 0) > 1) {
        med.survival.dehydrationPct = Math.max(0, round1(med.survival.dehydrationPct - 2.0));
      }
      if (med.coreTempC < 35.5) med.coreTempC = round1(Math.min(36.4, med.coreTempC + 1.2));
      if (med.coreTempC > 38.8) med.coreTempC = round1(Math.max(37.8, med.coreTempC - 1.0));
      notes.push(`${dis.label} partially stabilized (severity eased)`);
    } else {
      // Failed / Crit Crisis: escalate severity or add condition if not yet tracked
      const primaryKey = dis.conditionKey;
      if (primaryKey) {
        const existing = (med.conditions || []).find((c) => c.type === primaryKey);
        const nextSev = res.critFail ? 'severe' : (existing ? stepUp(existing.severity) : CLINICAL_DISEASE_SEVERITIES[st.diseaseSeverity]?.condSev || 'moderate');
        med.conditions = addOrUpdateCondition(med.conditions, {
          type: primaryKey,
          severity: nextSev,
          isChronic: existing ? existing.isChronic : undefined
        });
      }
      if (med.survival && ['gi_dehydration', 'metabolic_fluid', 'bacterial', 'viral', 'radiation'].includes(dis.pathogenClass)) {
        med.survival.dehydrationPct = clamp(round1((med.survival.dehydrationPct || 0) + (res.critFail ? 2.5 : 1.0)), 0, 15);
      }
      if (res.critFail) {
        med.painLoad = clamp(med.painLoad + 14, 0, 100);
        notes.push(`Acute crisis — ${dis.label} escalated to Severe`);
      } else {
        notes.push(`Treatment unsuccessful — ${dis.label} persists`);
      }
    }

    const vDis = recomputeVitalsSnapshot(med);
    if (res.critFail && (vDis.spO2Pct <= 55 || vDis.mapMmHg <= 32 || (med.survival?.dehydrationPct || 0) >= 14)) {
      med.consciousness = 'unconscious';
      combatant.posture = 'Prone';
      combatant.actionQueue = [];
      notes.push('Patient lost consciousness');
    } else if (med.consciousness === 'unconscious' && res.success && vDis.cerebralDO2Pct >= 58 && vDis.mapMmHg >= 62 && vDis.spO2Pct >= 80) {
      med.consciousness = 'conscious';
      notes.push('Patient regained consciousness');
    }

    return {
      applied: true,
      note: `${combatant.name}: ${notes.join(' • ') || 'Medical care applied.'}`
    };
  }

  const proc = st.procedure;
  const effMult = res.tier === 'crit_success' ? 1.0 : res.tier === 'success' ? 0.92 : res.tier === 'partial' ? 0.55 : 0;
  const appliedNotes = [];

  // Blood / Volume restoration (applied in full on success/partial; on failure, intra-op hemorrhage is applied first so massive bleed is not masked by floor clamping)
  if (effMult > 0 && res.bloodRestoredMl > 0) {
    med.bloodLossMl = Math.max(0, Math.round(med.bloodLossMl - res.bloodRestoredMl));
    appliedNotes.push(`+${res.bloodRestoredMl} mL volume`);
  }

  // Active rewarming & sterile surgical prep in clinical facilities
  if (st.facilityTier !== 'field_improvised' && effMult > 0) {
    if (med.coreTempC < 36.6) {
      const targetC = res.success ? 36.8 : 36.0;
      med.coreTempC = round1(Math.max(med.coreTempC, targetC));
      med.wetnessPct = 0;
      appliedNotes.push(`Rewarmed → ${med.coreTempC.toFixed(1)}°C`);
    }
    if (res.success && med.survival) {
      med.survival.bloodstained = false;
      med.survival.hygienePct = Math.max(Number(med.survival.hygienePct) || 0, 75);
    }
  }

  if (effMult > 0) {
    if (proc === 'damage_control_laparotomy') {
      (med.wounds || []).forEach((w) => {
        w.bleedInternalMlSec = round1((w.bleedInternalMlSec || 0) * (1 - effMult));
        if (res.success && (w.cardiacAdd || 0) > 0) w.cardiacAdd = round1(w.cardiacAdd * 0.25);
        w.totalBleedMlSec = round1((w.bleedExtremityMlSec || 0) + (w.bleedPackableMlSec || 0) + (w.bleedInternalMlSec || 0) + (w.burnFluidLossMlSec || 0));
        if (Number.isFinite(w.criticalRemainingSec)) {
          w.criticalRemainingSec = res.success ? null : w.criticalRemainingSec + 3600;
        }
        if (res.success) w.stabilizationNote = 'Surgically repaired (Laparotomy/Thoracotomy)';
      });
      med.cardiacDamage = Math.max(0, med.cardiacDamage * (1 - effMult * 0.75));
      appliedNotes.push(res.success ? 'Internal hemorrhage ligated' : 'Internal bleed partially packed');
    } else if (proc === 'projectile_extraction') {
      (med.wounds || []).forEach((w) => {
        if (Array.isArray(w.flags)) {
          w.flags = w.flags.filter((f) => !/retained|lodged/i.test(String(f)));
          if (res.success && !w.flags.includes('Surgically Debrided')) w.flags.push('Surgically Debrided');
        }
        w.bleedPackableMlSec = round1((w.bleedPackableMlSec || 0) * (1 - effMult * 0.85));
        w.totalBleedMlSec = round1((w.bleedExtremityMlSec || 0) + (w.bleedPackableMlSec || 0) + (w.bleedInternalMlSec || 0) + (w.burnFluidLossMlSec || 0));
        w.cleansed = true;
        w.infectionProgress = 0;
      });
      appliedNotes.push('Retained projectile(s) extracted & debrided');
    } else if (proc === 'chest_tube_thoracostomy') {
      med.pneumoSeverity = Math.max(0, Math.round(med.pneumoSeverity * (1 - effMult) * 100) / 100);
      (med.wounds || []).forEach((w) => {
        if ((w.pneumoAdd || 0) > 0) {
          w.pneumoAdd = Math.max(0, w.pneumoAdd * (1 - effMult));
          w.bleedInternalMlSec = round1((w.bleedInternalMlSec || 0) * (1 - effMult * 0.7));
          w.totalBleedMlSec = round1((w.bleedExtremityMlSec || 0) + (w.bleedPackableMlSec || 0) + (w.bleedInternalMlSec || 0) + (w.burnFluidLossMlSec || 0));
          if (res.success && Number.isFinite(w.criticalRemainingSec)) w.criticalRemainingSec = null;
        }
      });
      med.treatments.chestSeal = true;
      med.treatmentQuality = Object.assign({}, med.treatmentQuality, { chestSeal: 1.0 });
      appliedNotes.push(res.success ? 'Lung re-expanded (Chest Tube)' : 'Pneumothorax partially vented');
    } else if (proc === 'vascular_repair_ligation') {
      (med.wounds || []).forEach((w) => {
        w.bleedExtremityMlSec = round1((w.bleedExtremityMlSec || 0) * (1 - effMult));
        w.bleedPackableMlSec = round1((w.bleedPackableMlSec || 0) * (1 - effMult));
        w.totalBleedMlSec = round1((w.bleedExtremityMlSec || 0) + (w.bleedPackableMlSec || 0) + (w.bleedInternalMlSec || 0) + (w.burnFluidLossMlSec || 0));
        if (res.success && Number.isFinite(w.criticalRemainingSec) && (w.bleedInternalMlSec || 0) < 1) {
          w.criticalRemainingSec = null;
        }
      });
      if (res.success) med.treatments.tourniquet = false;
      appliedNotes.push('Arterial vessels repaired/ligated');
    } else if (proc === 'fracture_fixation') {
      (med.wounds || []).forEach((w) => {
        w.bleedExtremityMlSec = round1((w.bleedExtremityMlSec || 0) * (1 - effMult * 0.8));
        w.totalBleedMlSec = round1((w.bleedExtremityMlSec || 0) + (w.bleedPackableMlSec || 0) + (w.bleedInternalMlSec || 0) + (w.burnFluidLossMlSec || 0));
        if (res.success) w.healingLabel = '21–42 days (Surgically Fixed)';
      });
      med.painLoad = Math.max(0, Math.round(med.painLoad * (1 - effMult * 0.45)));
      appliedNotes.push('Fractures reduced & stabilized');
    } else if (proc === 'burn_debridement_parkland') {
      med.activeBurns = [];
      (med.wounds || []).forEach((w) => {
        w.burnFluidLossMlSec = round1((w.burnFluidLossMlSec || 0) * (1 - effMult));
        w.totalBleedMlSec = round1((w.bleedExtremityMlSec || 0) + (w.bleedPackableMlSec || 0) + (w.bleedInternalMlSec || 0) + (w.burnFluidLossMlSec || 0));
        w.cleansed = true;
      });
      med.painLoad = Math.max(0, Math.round(med.painLoad * (1 - effMult * 0.35)));
      appliedNotes.push('Burns debrided & Parkland fluids infused');
    } else if (proc === 'trauma_resuscitation_blood') {
      med.coreTempC = round1(Math.max(med.coreTempC, 36.8));
      med.wetnessPct = 0;
      med.painLoad = Math.max(0, Math.round(med.painLoad * 0.75));
      (med.wounds || []).forEach((w) => {
        if (Number.isFinite(w.criticalRemainingSec)) w.criticalRemainingSec += Math.round(1800 * effMult);
      });
      appliedNotes.push('Shock resuscitated & core normothermic');
    } else if (proc === 'sepsis_abscess_debridement') {
      if (res.success) {
        med.conditions = removeConditionById(med.conditions, 'wound_sepsis');
      }
      (med.wounds || []).forEach((w) => {
        w.cleansed = true;
        w.infectionProgress = res.success ? 0 : Math.max(0, (w.infectionProgress || 0) * 0.45);
      });
      appliedNotes.push(res.success ? 'Wound sepsis cleared' : 'Infection load reduced');
    } else if (proc === 'emergency_amputation') {
      if (res.success) {
        toggleLimbAmputation(combatant, st.amputationLimbKey || 'left_leg', true);
        (med.wounds || []).forEach((w) => {
          w.bleedExtremityMlSec = 0;
          w.totalBleedMlSec = round1((w.bleedPackableMlSec || 0) + (w.bleedInternalMlSec || 0) + (w.burnFluidLossMlSec || 0));
          if (Number.isFinite(w.criticalRemainingSec) && (w.bleedInternalMlSec || 0) < 1) w.criticalRemainingSec = null;
        });
        med.treatments.tourniquet = false;
        appliedNotes.push(`Surgical amputation (${st.amputationLimbKey}) & hemostasis`);
      }
    } else if (proc === 'neuro_craniotomy') {
      med.concussionLoad = Math.max(0, Math.round(med.concussionLoad * (1 - effMult * 0.75)));
      (med.wounds || []).forEach((w) => {
        if (String(w.hitZone || '').includes('Head')) {
          w.bleedInternalMlSec = round1((w.bleedInternalMlSec || 0) * (1 - effMult));
          w.totalBleedMlSec = round1((w.bleedExtremityMlSec || 0) + (w.bleedPackableMlSec || 0) + (w.bleedInternalMlSec || 0) + (w.burnFluidLossMlSec || 0));
          if (res.success && Number.isFinite(w.criticalRemainingSec)) w.criticalRemainingSec = null;
        }
      });
      appliedNotes.push('Intracranial pressure decompressed');
    }

    if (res.success && st.anesthesia !== 'none_restraint') {
      med.painLoad = Math.max(0, Math.round(med.painLoad * 0.65));
    }
  } else {
    // Intra-operative failure / complication
    const extraBleed = res.critFail ? 450 : 220;
    const partialInfusion = Math.round((res.bloodRestoredMl || 0) * 0.5);
    const netLossAdd = Math.max(res.critFail ? 200 : 100, extraBleed - partialInfusion);
    med.bloodLossMl = clamp(med.bloodLossMl + netLossAdd, 0, med.bloodVolumeMaxMl);
    med.painLoad = clamp(med.painLoad + (res.critFail ? 18 : 10), 0, 100);
    appliedNotes.push(`Intra-op hemorrhage +${netLossAdd} mL net`);
  }

  if (res.triggeredSepsis && proc !== 'sepsis_abscess_debridement') {
    med.conditions = addOrUpdateCondition(med.conditions, {
      type: 'wound_sepsis',
      severity: res.critFail ? 'severe' : 'mild',
      isChronic: false,
      remainingHours: 72
    });
    appliedNotes.push('Post-op wound sepsis flagged');
  }

  const v = recomputeVitalsSnapshot(med);
  // Check fatal hemorrhage / cardiac collapse on critical complication
  if (med.bloodLossMl >= med.bloodVolumeMaxMl * 0.52 || (res.critFail && v.mapMmHg <= 28)) {
    med.consciousness = 'dead';
    combatant.posture = 'Prone';
    combatant.actionQueue = [];
    appliedNotes.push('Patient succumbed during procedure (KIA)');
  } else if (med.consciousness === 'unconscious' && res.success && v.cerebralDO2Pct >= 58 && v.mapMmHg >= 62 && v.spO2Pct >= 82 && med.coreTempC >= 33.5) {
    med.consciousness = 'conscious';
    appliedNotes.push('Vitals stabilized — patient regained consciousness');
  }

  return {
    applied: true,
    note: `${combatant.name}: ${appliedNotes.join(' • ') || 'Clinical update applied.'}`
  };
}
