/**
 * Preexisting Medical Conditions, Alcohol, Pharmacology & Chronic Afflictions Engine (zero DOM).
 * Provides structured condition definitions, dose/severity scaling, pharmacokinetic clock wear-off,
 * stimulant rebound crashes, and physiological modifiers consumed by `js/medical.js` & `js/survival.js`.
 */

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

function round4(val) {
  return Math.round((Number(val) || 0) * 10000) / 10000;
}

export function formatConditionDuration(hours, isChronic = false) {
  if (isChronic || hours === null || hours === undefined) return 'Chronic';
  const h = Math.max(0, Number(hours) || 0);
  if (h >= 0.2) return `${round1(h)}h`;
  const mins = h * 60;
  if (mins >= 1.0) return `${Math.round(mins)}m`;
  return `${Math.max(1, Math.round(h * 3600))}s`;
}

export const CONDITION_SEVERITIES = {
  mild: { key: 'mild', label: 'Mild', mult: 0.65 },
  moderate: { key: 'moderate', label: 'Moderate', mult: 1.0 },
  severe: { key: 'severe', label: 'Severe', mult: 1.50 }
};

export const CONDITION_CATALOG = {
  alcohol_intox: {
    key: 'alcohol_intox',
    label: 'Alcohol Intoxication (BAC %)',
    shortLabel: 'Drunk',
    category: 'alcohol',
    defaultChronic: false,
    defaultHours: 4.5,
    bacBySev: { mild: 0.06, moderate: 0.13, severe: 0.22 },
    skillPen: 1.3,
    marksmanshipPen: 2.1,
    meleePen: 0.9,
    throwPen: 1.5,
    strLossFrac: 0.04,
    agiLossFrac: 0.14,
    speedLossFrac: 0.10,
    swayAdd: 0.55,
    reactAddSec: 0.20,
    painMaskMult: 0.72,
    hrAdd: 10,
    spO2Drop: 2,
    coldVasodilPenalty: 0.35,
    extraDehydrationMlHr: 45,
    summaryTag: (sev) => `${({ mild: '0.06', moderate: '0.13', severe: '0.22' }[sev] || '0.13')}% BAC`
  },
  hangover: {
    key: 'hangover',
    label: 'Alcohol Hangover (Nausea / Photophobia)',
    shortLabel: 'Hangover',
    category: 'alcohol',
    defaultChronic: false,
    defaultHours: 6.0,
    skillPen: 0.8,
    marksmanshipPen: 1.2,
    meleePen: 0.7,
    throwPen: 0.9,
    strLossFrac: 0.08,
    agiLossFrac: 0.10,
    speedLossFrac: 0.10,
    swayAdd: 0.26,
    reactAddSec: 0.10,
    painAdd: 10,
    hrAdd: 8,
    extraDehydrationMlHr: 40
  },
  opioid_morphine: {
    key: 'opioid_morphine',
    label: 'Opioids / Morphine (Strong Analgesia + Sedation)',
    shortLabel: 'Opioid',
    category: 'drugs',
    defaultChronic: false,
    defaultHours: 4.0,
    skillPen: 1.4,
    marksmanshipPen: 1.8,
    meleePen: 1.3,
    throwPen: 1.6,
    strLossFrac: 0.08,
    agiLossFrac: 0.20,
    speedLossFrac: 0.22,
    swayAdd: 0.35,
    reactAddSec: 0.26,
    painMaskMult: 0.30,
    hrAdd: -10,
    bpAdd: -8,
    spO2Drop: 5
  },
  stimulant_amphet: {
    key: 'stimulant_amphet',
    label: 'Combat Stimulant / Amphetamine (Boost -> Crash!)',
    shortLabel: 'Stimmed',
    category: 'drugs',
    defaultChronic: false,
    defaultHours: 4.0,
    crashInto: 'stimulant_crash',
    crashHours: 2.5,
    skillPen: -0.3,
    marksmanshipPen: 0.1,
    meleePen: -0.5,
    throwPen: -0.2,
    strLossFrac: -0.06,
    agiLossFrac: -0.05,
    speedLossFrac: -0.10,
    swayAdd: 0.18,
    reactAddSec: -0.08,
    painMaskMult: 0.65,
    sleepMaskHours: 14,
    hrAdd: 28,
    bpAdd: 18,
    extraDehydrationMlHr: 55
  },
  stimulant_crash: {
    key: 'stimulant_crash',
    label: 'Stimulant Comedown / Crash',
    shortLabel: 'Stim Crash',
    category: 'drugs',
    defaultChronic: false,
    defaultHours: 2.5,
    skillPen: 1.6,
    marksmanshipPen: 2.0,
    meleePen: 1.4,
    throwPen: 1.5,
    strLossFrac: 0.18,
    agiLossFrac: 0.18,
    speedLossFrac: 0.20,
    swayAdd: 0.32,
    reactAddSec: 0.22,
    hrAdd: -8,
    painAdd: 8
  },
  sedative_benzo: {
    key: 'sedative_benzo',
    label: 'Sedatives / Benzodiazepines (Slowed Reflexes)',
    shortLabel: 'Sedated',
    category: 'drugs',
    defaultChronic: false,
    defaultHours: 5.0,
    skillPen: 1.2,
    marksmanshipPen: 1.5,
    meleePen: 1.2,
    throwPen: 1.4,
    strLossFrac: 0.06,
    agiLossFrac: 0.16,
    speedLossFrac: 0.16,
    swayAdd: 0.10,
    reactAddSec: 0.24,
    hrAdd: -8,
    bpAdd: -6,
    spO2Drop: 2
  },
  hallucinogen_cannabis: {
    key: 'hallucinogen_cannabis',
    label: 'Cannabis / Hallucinogen (Perceptual Distortion)',
    shortLabel: 'Altered',
    category: 'drugs',
    defaultChronic: false,
    defaultHours: 4.0,
    skillPen: 1.7,
    marksmanshipPen: 2.5,
    meleePen: 1.2,
    throwPen: 1.8,
    strLossFrac: 0.04,
    agiLossFrac: 0.14,
    speedLossFrac: 0.12,
    swayAdd: 0.48,
    reactAddSec: 0.28,
    hrAdd: 16
  },
  fever_infection: {
    key: 'fever_infection',
    label: 'Acute Fever / Influenza / Infection (+Core Temp)',
    shortLabel: 'Fever',
    category: 'illness',
    defaultChronic: false,
    defaultHours: 24.0,
    skillPen: 1.2,
    marksmanshipPen: 1.5,
    meleePen: 1.2,
    throwPen: 1.3,
    strLossFrac: 0.18,
    agiLossFrac: 0.16,
    speedLossFrac: 0.18,
    swayAdd: 0.28,
    reactAddSec: 0.12,
    painAdd: 12,
    hrAdd: 18,
    coreTempShiftC: 1.8,
    extraDehydrationMlHr: 75
  },
  wound_sepsis: {
    key: 'wound_sepsis',
    label: 'Wound Infection / Sepsis (Unclean Trauma)',
    shortLabel: 'Sepsis',
    category: 'illness',
    defaultChronic: true,
    defaultHours: 0,
    skillPen: 1.4,
    marksmanshipPen: 1.6,
    meleePen: 1.4,
    throwPen: 1.4,
    strLossFrac: 0.22,
    agiLossFrac: 0.20,
    speedLossFrac: 0.22,
    swayAdd: 0.34,
    reactAddSec: 0.16,
    painAdd: 16,
    hrAdd: 22,
    bpAdd: -12,
    coreTempShiftC: 2.0,
    extraDehydrationMlHr: 95
  },
  dysentery_gi: {
    key: 'dysentery_gi',
    label: 'GI Dysentery / Food Poisoning (Severe Fluid Drain)',
    shortLabel: 'Dysentery',
    category: 'illness',
    defaultChronic: false,
    defaultHours: 18.0,
    skillPen: 1.1,
    marksmanshipPen: 1.3,
    meleePen: 1.2,
    throwPen: 1.2,
    strLossFrac: 0.20,
    agiLossFrac: 0.18,
    speedLossFrac: 0.22,
    swayAdd: 0.20,
    reactAddSec: 0.12,
    painAdd: 18,
    hrAdd: 14,
    extraDehydrationMlHr: 145
  },
  asthma_copd: {
    key: 'asthma_copd',
    label: 'Asthma / COPD (Chronic Airway Hypoxia Under Load)',
    shortLabel: 'Asthma',
    category: 'chronic',
    defaultChronic: true,
    defaultHours: 0,
    skillPen: 0.3,
    marksmanshipPen: 0.4,
    meleePen: 0.5,
    throwPen: 0.3,
    strLossFrac: 0.06,
    agiLossFrac: 0.08,
    speedLossFrac: 0.12,
    swayAdd: 0.12,
    reactAddSec: 0.04,
    hrAdd: 6,
    spO2Drop: 4,
    exertionSpo2Drop: 6
  },
  chronic_pain_injury: {
    key: 'chronic_pain_injury',
    label: 'Chronic Bad Back / Old Unhealed Fracture',
    shortLabel: 'Old Injury',
    category: 'chronic',
    defaultChronic: true,
    defaultHours: 0,
    skillPen: 0.5,
    marksmanshipPen: 0.5,
    meleePen: 0.8,
    throwPen: 0.8,
    strLossFrac: 0.14,
    agiLossFrac: 0.14,
    speedLossFrac: 0.14,
    swayAdd: 0.14,
    reactAddSec: 0.05,
    painAdd: 16
  },
  migraine_vertigo: {
    key: 'migraine_vertigo',
    label: 'Migraine / Vestibular Vertigo (Visual Sway)',
    shortLabel: 'Vertigo',
    category: 'illness',
    defaultChronic: false,
    defaultHours: 8.0,
    skillPen: 1.1,
    marksmanshipPen: 1.8,
    meleePen: 1.0,
    throwPen: 1.4,
    strLossFrac: 0.04,
    agiLossFrac: 0.12,
    speedLossFrac: 0.10,
    swayAdd: 0.45,
    reactAddSec: 0.16,
    painAdd: 14
  },
  withdrawal_shakes: {
    key: 'withdrawal_shakes',
    label: 'Substance Withdrawal Tremors (Hand Shakes)',
    shortLabel: 'Withdrawal',
    category: 'chronic',
    defaultChronic: true,
    defaultHours: 0,
    skillPen: 1.3,
    marksmanshipPen: 2.0,
    meleePen: 1.0,
    throwPen: 1.6,
    strLossFrac: 0.08,
    agiLossFrac: 0.12,
    speedLossFrac: 0.08,
    swayAdd: 0.65,
    reactAddSec: 0.14,
    painAdd: 12,
    hrAdd: 16,
    bpAdd: 12
  },
  ars_prodromal: {
    key: 'ars_prodromal',
    label: 'ARS Prodromal Phase (0.7–2 Gy Nausea / Fatigue)',
    shortLabel: 'ARS Prodromal',
    category: 'environmental',
    defaultChronic: false,
    defaultHours: 24.0,
    skillPen: 0.9,
    marksmanshipPen: 1.1,
    meleePen: 0.8,
    throwPen: 0.9,
    strLossFrac: 0.12,
    agiLossFrac: 0.12,
    speedLossFrac: 0.14,
    swayAdd: 0.22,
    reactAddSec: 0.09,
    painAdd: 12,
    hrAdd: 10,
    extraDehydrationMlHr: 85
  },
  ars_hematopoietic: {
    key: 'ars_hematopoietic',
    label: 'ARS Hematopoietic Syndrome (2–6 Gy Marrow Failure)',
    shortLabel: 'ARS Marrow',
    category: 'environmental',
    defaultChronic: true,
    defaultHours: 0,
    skillPen: 1.8,
    marksmanshipPen: 2.0,
    meleePen: 1.8,
    throwPen: 1.6,
    strLossFrac: 0.28,
    agiLossFrac: 0.25,
    speedLossFrac: 0.28,
    swayAdd: 0.42,
    reactAddSec: 0.18,
    painAdd: 24,
    hrAdd: 22,
    bpAdd: -12,
    coreTempShiftC: 1.4,
    extraDehydrationMlHr: 120
  },
  ars_gi: {
    key: 'ars_gi',
    label: 'ARS Gastrointestinal Syndrome (6–10 Gy Critical)',
    shortLabel: 'ARS GI',
    category: 'environmental',
    defaultChronic: true,
    defaultHours: 0,
    skillPen: 3.0,
    marksmanshipPen: 3.2,
    meleePen: 2.8,
    throwPen: 2.6,
    strLossFrac: 0.42,
    agiLossFrac: 0.38,
    speedLossFrac: 0.45,
    swayAdd: 0.72,
    reactAddSec: 0.30,
    painAdd: 42,
    hrAdd: 34,
    bpAdd: -24,
    spO2Drop: 4,
    coreTempShiftC: 1.9,
    extraDehydrationMlHr: 260
  },
  ars_cns: {
    key: 'ars_cns',
    label: 'ARS Neurovascular / CNS Syndrome (> 10 Gy Lethal)',
    shortLabel: 'ARS CNS',
    category: 'environmental',
    defaultChronic: true,
    defaultHours: 0,
    skillPen: 4.5,
    marksmanshipPen: 4.8,
    meleePen: 4.0,
    throwPen: 4.0,
    strLossFrac: 0.55,
    agiLossFrac: 0.55,
    speedLossFrac: 0.58,
    swayAdd: 1.15,
    reactAddSec: 0.45,
    painAdd: 58,
    hrAdd: 40,
    bpAdd: -36,
    spO2Drop: 10
  },
  nerve_poisoning: {
    key: 'nerve_poisoning',
    label: 'Cholinergic Nerve Agent Crisis (Convulsions / Bronchorrhea)',
    shortLabel: 'Nerve Agent',
    category: 'environmental',
    defaultChronic: false,
    defaultHours: 4.0,
    skillPen: 3.2,
    marksmanshipPen: 3.8,
    meleePen: 2.6,
    throwPen: 3.0,
    strLossFrac: 0.32,
    agiLossFrac: 0.42,
    speedLossFrac: 0.40,
    swayAdd: 1.25,
    reactAddSec: 0.35,
    painAdd: 32,
    hrAdd: -18,
    spO2Drop: 18
  },
  co_cyanide_hypoxia: {
    key: 'co_cyanide_hypoxia',
    label: 'CO / Cyanide Cellular Hypoxia (Asphyxiation)',
    shortLabel: 'CO / HCN',
    category: 'environmental',
    defaultChronic: false,
    defaultHours: 2.0,
    skillPen: 2.2,
    marksmanshipPen: 2.6,
    meleePen: 1.9,
    throwPen: 2.2,
    strLossFrac: 0.22,
    agiLossFrac: 0.28,
    speedLossFrac: 0.28,
    swayAdd: 0.55,
    reactAddSec: 0.24,
    painAdd: 14,
    hrAdd: 26,
    spO2Drop: 22
  },
  chem_ocular_irritation: {
    key: 'chem_ocular_irritation',
    label: 'Tear Gas / Chemical Blepharospasm (Eye Irritation)',
    shortLabel: 'Tear Gas',
    category: 'environmental',
    defaultChronic: false,
    defaultHours: 0.45,
    skillPen: 2.4,
    marksmanshipPen: 3.4,
    meleePen: 1.8,
    throwPen: 2.0,
    strLossFrac: 0.04,
    agiLossFrac: 0.14,
    speedLossFrac: 0.16,
    swayAdd: 0.85,
    reactAddSec: 0.22,
    painAdd: 28,
    hrAdd: 14,
    spO2Drop: 3
  },
  frostbite_injury: {
    key: 'frostbite_injury',
    label: 'Localized Cryo / Frostbite Injury (Numbness / Stiff Joints)',
    shortLabel: 'Frostbite',
    category: 'environmental',
    defaultChronic: false,
    defaultHours: 6.0,
    skillPen: 1.4,
    marksmanshipPen: 1.8,
    meleePen: 1.3,
    throwPen: 1.6,
    strLossFrac: 0.16,
    agiLossFrac: 0.24,
    speedLossFrac: 0.26,
    swayAdd: 0.42,
    reactAddSec: 0.10,
    painAdd: 26
  },
  bio_contamination: {
    key: 'bio_contamination',
    label: 'Biohazard Exposure / Toxic Sepsis',
    shortLabel: 'Biohazard',
    category: 'environmental',
    defaultChronic: false,
    defaultHours: 12.0,
    skillPen: 1.3,
    marksmanshipPen: 1.5,
    meleePen: 1.3,
    throwPen: 1.3,
    strLossFrac: 0.20,
    agiLossFrac: 0.18,
    speedLossFrac: 0.20,
    swayAdd: 0.30,
    reactAddSec: 0.12,
    painAdd: 16,
    hrAdd: 20,
    coreTempShiftC: 1.7,
    extraDehydrationMlHr: 95
  },
  vacuum_ebullism: {
    key: 'vacuum_ebullism',
    label: 'Vacuum Decompression / Ebullism (Anatomical Hypoxia)',
    shortLabel: 'Decompression',
    category: 'environmental',
    defaultChronic: false,
    defaultHours: 0.5,
    skillPen: 3.5,
    marksmanshipPen: 4.2,
    meleePen: 3.0,
    throwPen: 3.2,
    strLossFrac: 0.35,
    agiLossFrac: 0.40,
    speedLossFrac: 0.45,
    swayAdd: 1.15,
    reactAddSec: 0.38,
    painAdd: 34,
    hrAdd: 36,
    bpAdd: -22,
    spO2Drop: 38,
    coreTempShiftC: -1.6
  },
  dcs_bends: {
    key: 'dcs_bends',
    label: 'Decompression Sickness ("The Bends" — Nitrogen Bubbles)',
    shortLabel: 'DCS Bends',
    category: 'environmental',
    defaultChronic: false,
    defaultHours: 24.0,
    skillPen: 1.8,
    marksmanshipPen: 2.2,
    meleePen: 1.8,
    throwPen: 1.8,
    strLossFrac: 0.22,
    agiLossFrac: 0.28,
    speedLossFrac: 0.30,
    swayAdd: 0.55,
    reactAddSec: 0.22,
    painAdd: 28,
    hrAdd: 22,
    bpAdd: -10,
    spO2Drop: 10
  },
  acute_panic: {
    key: 'acute_panic',
    label: 'Acute Panic / Horror Terror (Tremor & Dread)',
    shortLabel: 'Panic',
    category: 'psychological',
    defaultChronic: false,
    defaultHours: 0.25,
    skillPen: 1.8,
    marksmanshipPen: 2.2,
    meleePen: 1.4,
    throwPen: 1.6,
    strLossFrac: 0.05,
    agiLossFrac: 0.14,
    speedLossFrac: 0.08,
    swayAdd: 0.65,
    reactAddSec: 0.28,
    painAdd: 0,
    hrAdd: 34,
    bpAdd: 18
  },
  cosmic_catatonia: {
    key: 'cosmic_catatonia',
    label: 'Dissociative Catatonia / Eldritch Freeze',
    shortLabel: 'Catatonia',
    category: 'psychological',
    defaultChronic: false,
    defaultHours: 0.5,
    skillPen: 4.0,
    marksmanshipPen: 4.5,
    meleePen: 3.5,
    throwPen: 3.8,
    strLossFrac: 0.30,
    agiLossFrac: 0.45,
    speedLossFrac: 0.65,
    swayAdd: 0.90,
    reactAddSec: 0.65,
    painAdd: 0,
    hrAdd: -12,
    bpAdd: -10
  }
};

export function normalizeConditionEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const spec = CONDITION_CATALOG[raw.type];
  if (!spec) return null;
  const sev = CONDITION_SEVERITIES[raw.severity] ? raw.severity : 'moderate';
  const isChronic = raw.isChronic !== undefined ? Boolean(raw.isChronic) : Boolean(spec.defaultChronic);
  const rem = isChronic
    ? null
    : clamp(Number.isFinite(Number(raw.remainingHours)) ? Number(raw.remainingHours) : (spec.defaultHours || 4.0), 0.0001, 240);
  return {
    id: String(raw.id || ('cond_' + spec.key + '_' + Math.random().toString(36).slice(2, 6))),
    type: spec.key,
    severity: sev,
    isChronic,
    remainingHours: rem === null ? null : round4(rem)
  };
}

export function normalizeConditionsList(rawList) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  const seenTypes = new Set();
  rawList.forEach((item) => {
    const norm = normalizeConditionEntry(item);
    if (!norm || seenTypes.has(norm.type)) return;
    seenTypes.add(norm.type);
    out.push(norm);
  });
  return out;
}

export function addOrUpdateCondition(list, { type, severity = 'moderate', hours = null, isChronic = undefined } = {}) {
  const spec = CONDITION_CATALOG[type];
  if (!spec) return normalizeConditionsList(list);
  const current = normalizeConditionsList(list);
  const chronicFlag = isChronic !== undefined ? Boolean(isChronic) : Boolean(spec.defaultChronic);
  const nextEntry = normalizeConditionEntry({
    id: 'cond_' + spec.key,
    type: spec.key,
    severity,
    isChronic: chronicFlag,
    remainingHours: chronicFlag ? null : (Number.isFinite(Number(hours)) && Number(hours) > 0 ? Number(hours) : spec.defaultHours)
  });
  const filtered = current.filter((c) => c.type !== spec.key);
  filtered.push(nextEntry);
  return filtered;
}

export function removeConditionById(list, condIdOrType) {
  return normalizeConditionsList(list).filter((c) => c.id !== condIdOrType && c.type !== condIdOrType);
}

/**
 * Advance condition pharmacokinetics over `dtHours` (Campaign Survival or Combat Encounter Clock).
 * Chronic conditions stay indefinitely; expired stimulants trigger `stimulant_crash`.
 */
export function stepConditionsOverHours(list, dtHours) {
  const current = normalizeConditionsList(list);
  const h = Math.max(0, Number(dtHours) || 0);
  if (h <= 0 || current.length === 0) return { conditions: current, crashedFromStim: false };

  let next = [];
  let addCrash = null;

  current.forEach((c) => {
    if (c.isChronic || c.remainingHours === null) {
      next.push(c);
      return;
    }
    const rem = c.remainingHours - h;
    if (rem > 0.0002) {
      next.push(Object.assign({}, c, { remainingHours: round4(rem) }));
    } else {
      const spec = CONDITION_CATALOG[c.type];
      if (spec?.crashInto && CONDITION_CATALOG[spec.crashInto]) {
        addCrash = normalizeConditionEntry({
          id: 'cond_' + spec.crashInto,
          type: spec.crashInto,
          severity: c.severity,
          isChronic: false,
          remainingHours: spec.crashHours || 2.5
        });
      }
    }
  });

  if (addCrash && !next.some((x) => x.type === addCrash.type)) {
    next.push(addCrash);
  }
  return { conditions: normalizeConditionsList(next), crashedFromStim: Boolean(addCrash) };
}

/**
 * Compute aggregate physiological & capability modifiers from active conditions.
 */
export function computeConditionsAggregate(list, { aerobicFatiguePct = 0, environmentSmoke = false } = {}) {
  const conditions = normalizeConditionsList(list);
  let skillPen = 0;
  let marksmanshipPen = 0;
  let meleePen = 0;
  let throwPen = 0;
  let strMult = 1.0;
  let agiMult = 1.0;
  let actionSpeedMult = 1.0;
  let swayAdd = 0;
  let reactDelayAddSec = 0;
  let painMaskMult = 1.0;
  let painAdd = 0;
  let sleepMaskHours = 0;
  let hrAdd = 0;
  let bpAdd = 0;
  let spO2Drop = 0;
  let coreTempShiftC = 0;
  let coldVasodilPenalty = 0;
  let extraDehydrationMlHr = 0;
  const drivers = [];
  const badges = [];

  conditions.forEach((c) => {
    const spec = CONDITION_CATALOG[c.type];
    const sevSpec = CONDITION_SEVERITIES[c.severity] || CONDITION_SEVERITIES.moderate;
    if (!spec) return;
    const m = sevSpec.mult;

    const sP = (spec.skillPen || 0) * m;
    const mkP = (spec.marksmanshipPen || 0) * m;
    const mlP = (spec.meleePen || 0) * m;
    const thP = (spec.throwPen || 0) * m;
    skillPen += sP;
    marksmanshipPen += mkP;
    meleePen += mlP;
    throwPen += thP;

    strMult *= (1 - (spec.strLossFrac || 0) * m);
    agiMult *= (1 - (spec.agiLossFrac || 0) * m);
    actionSpeedMult *= (1 - (spec.speedLossFrac || 0) * m);
    swayAdd += (spec.swayAdd || 0) * m;
    reactDelayAddSec += (spec.reactAddSec || 0) * m;

    if (spec.painMaskMult && spec.painMaskMult < 1.0) {
      // Scale analgesia smoothly by severity around moderate
      const maskEff = clamp(1 - (1 - spec.painMaskMult) * Math.min(1.25, m), 0.18, 1.0);
      painMaskMult *= maskEff;
    }
    painAdd += (spec.painAdd || 0) * m;
    sleepMaskHours += (spec.sleepMaskHours || 0) * m;
    hrAdd += (spec.hrAdd || 0) * m;
    bpAdd += (spec.bpAdd || 0) * m;
    let dSpo2 = (spec.spO2Drop || 0) * m;
    if (spec.exertionSpo2Drop && (aerobicFatiguePct >= 45 || environmentSmoke)) {
      dSpo2 += spec.exertionSpo2Drop * m;
    }
    spO2Drop += dSpo2;
    coreTempShiftC = Math.max(coreTempShiftC, (spec.coreTempShiftC || 0) * (c.severity === 'severe' ? 1.45 : c.severity === 'mild' ? 0.65 : 1.0));
    coldVasodilPenalty += (spec.coldVasodilPenalty || 0) * m;
    extraDehydrationMlHr += (spec.extraDehydrationMlHr || 0) * m;

    const parts = [];
    if (Math.abs(mkP) >= 0.15) parts.push(`${mkP > 0 ? '-' : '+'}${Math.abs(mkP).toFixed(1)} Marks`);
    else if (Math.abs(sP) >= 0.15) parts.push(`${sP > 0 ? '-' : '+'}${Math.abs(sP).toFixed(1)} Skill`);
    if (swayAdd >= 0.08 && (spec.swayAdd || 0) > 0) parts.push(`+${((spec.swayAdd || 0) * m).toFixed(2)}x Sway`);
    if (Math.abs(spec.reactAddSec || 0) >= 0.04) parts.push(`${spec.reactAddSec > 0 ? '+' : ''}${((spec.reactAddSec || 0) * m).toFixed(2)}s React`);
    if (dSpo2 >= 2) parts.push(`-${Math.round(dSpo2)}% SpO2`);
    if (spec.painMaskMult && spec.painMaskMult < 0.9) parts.push('Pain Masked');
    if (spec.coreTempShiftC) parts.push(`+${((spec.coreTempShiftC || 0) * (c.severity === 'severe' ? 1.45 : c.severity === 'mild' ? 0.65 : 1.0)).toFixed(1)} °C Fever`);

    const durTxt = formatConditionDuration(c.remainingHours, c.isChronic);
    const subTag = spec.summaryTag ? `${spec.summaryTag(c.severity)} • ` : `${sevSpec.label} • `;
    drivers.push({
      label: spec.label.split(' (')[0],
      valueText: `${subTag}${durTxt}`,
      detail: parts.join(', ') || sevSpec.label
    });
    badges.push({
      id: c.id,
      type: c.type,
      text: `${spec.shortLabel} (${sevSpec.label.slice(0, 3)} • ${durTxt})`
    });
  });

  return {
    conditions,
    skillPen: round1(skillPen),
    marksmanshipPen: round1(marksmanshipPen),
    meleePen: round1(meleePen),
    throwPen: round1(throwPen),
    strMult: clamp(strMult, 0.45, 1.12),
    agiMult: clamp(agiMult, 0.40, 1.10),
    actionSpeedMult: clamp(actionSpeedMult, 0.40, 1.15),
    swayAdd: Math.max(0, Math.round(swayAdd * 100) / 100),
    reactDelayAddSec: Math.round(reactDelayAddSec * 100) / 100,
    painMaskMult: clamp(painMaskMult, 0.18, 1.0),
    painAdd: Math.round(painAdd),
    sleepMaskHours: round1(sleepMaskHours),
    hrAdd: Math.round(hrAdd),
    bpAdd: Math.round(bpAdd),
    spO2Drop: Math.round(spO2Drop),
    coreTempShiftC: round1(coreTempShiftC),
    coldVasodilPenalty,
    extraDehydrationMlHr: Math.round(extraDehydrationMlHr),
    drivers,
    badges
  };
}
