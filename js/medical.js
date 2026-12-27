import { evaluateBurnTerminal } from './burns.js';
import {
  getSpeciesSpec,
  getSpeciesLimbKeys,
  getLimbLabel,
  getLostLimbStats,
  normalizePostureForSpecies,
  resolveCombatantPhysiologyTraits
} from './species.js';
import {
  computeCombatantInventorySummary,
  computeEncumbranceProfile,
  classifyActionDomain,
  computeDomainActionSpeed
} from './inventory.js';
import {
  FATIGUE_PRESETS,
  createDefaultFatigueState,
  normalizeFatigueState,
  applyFatiguePresetToState,
  setFatigueValuesOnState,
  triggerAdrenalineOnState,
  applyExertionToMedicalState,
  stepFatigueAndAdrenaline,
  computeFatigueCapabilities
} from './fatigue.js';
import {
  computeCombatantCyberwareBonuses,
  stepEnergyShield,
  interceptEnergyShield
} from './scifi.js';
import {
  CONDITION_CATALOG,
  CONDITION_SEVERITIES,
  formatConditionDuration,
  normalizeConditionsList,
  addOrUpdateCondition,
  removeConditionById,
  stepConditionsOverHours,
  computeConditionsAggregate
} from './conditions.js';
import {
  getGameSettings,
  getMedicalEraSpec,
  applyMedicalEraSurvivalCap,
  scaleSkillValue,
  scaleSurvivalProb,
  scaleEventProb
} from './settings.js';
import {
  getSuppressionTier,
  getInsanityTier,
  stepCombatantSuppression
} from './stress.js';

export { FATIGUE_PRESETS, CONDITION_CATALOG, CONDITION_SEVERITIES, formatConditionDuration };

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

export function formatMedDuration(seconds) {
  if (!Number.isFinite(seconds)) return 'Non-Critical';
  if (seconds <= 0) return 'EXPIRED (0 s)';
  if (seconds < 90) return Math.round(seconds) + ' s';
  if (seconds < 5400) return (seconds / 60).toFixed(1) + ' min';
  if (seconds < 172800) return (seconds / 3600).toFixed(1) + ' hr';
  return (seconds / 86400).toFixed(1) + ' days';
}

function subsampleWoundProfile(profile, maxPts = 42) {
  if (!Array.isArray(profile) || profile.length === 0) return [];
  if (profile.length <= maxPts) return profile.map((p) => ({
    depthCm: p.depthCm,
    permRadiusCm: Math.round(p.permRadiusCm * 100) / 100,
    tempRadiusCm: Math.round(p.tempRadiusCm * 100) / 100
  }));
  const out = [];
  const step = (profile.length - 1) / (maxPts - 1);
  for (let i = 0; i < maxPts; i++) {
    const p = profile[Math.round(i * step)];
    out.push({
      depthCm: p.depthCm,
      permRadiusCm: Math.round(p.permRadiusCm * 100) / 100,
      tempRadiusCm: Math.round(p.tempRadiusCm * 100) / 100
    });
  }
  return out;
}

export const TREATMENT_CATALOG = [
  {
    key: 'tourniquet',
    label: 'Tourniquet (Limbs)',
    durationSec: 10.0,
    minEra: 'medieval',
    effectSummary: 'Halts extremity & femoral arterial bleeding (~95%)'
  },
  {
    key: 'hemostaticPacking',
    label: 'Hemostatic Packing / Bandage',
    durationSec: 12.0,
    minEra: 'medieval',
    effectSummary: 'Reduces junctional/torso & soft-tissue hemorrhage (~60%)'
  },
  {
    key: 'chestSeal',
    label: 'Chest Seal / Decompression',
    durationSec: 15.0,
    minEra: 'modern',
    effectSummary: 'Relieves tension pneumothorax & restores lung ventilation (~65%)'
  },
  {
    key: 'oxygen',
    label: 'Airway / Supplemental O2',
    durationSec: 8.0,
    minEra: 'ww2_1920s',
    effectSummary: 'Boosts alveolar O2 saturation recovery'
  },
  {
    key: 'ivResuscitation',
    label: 'IV Fluid / Whole Blood / Plasma',
    durationSec: 20.0,
    minEra: 'ww2_1920s',
    effectSummary: 'Restores circulating blood volume (+14 mL/s)'
  },
  {
    key: 'thermalBlanket',
    label: 'Thermal Wrap / Active Rewarm',
    durationSec: 12.0,
    minEra: 'medieval',
    effectSummary: 'Insulates, accelerates drying & actively rewarms hypothermia'
  },
  {
    key: 'deconWash',
    label: 'Cleanse / Antiseptic Flush Wash',
    durationSec: 15.0,
    minEra: 'medieval',
    effectSummary: 'Flushes chemicals/fallout & suppresses wound infection risk'
  },
  {
    key: 'atropineOxime',
    label: 'Atropine / 2-PAM Auto-Injector',
    durationSec: 3.0,
    minEra: 'modern',
    effectSummary: 'Reverses cholinergic nerve agent crisis (Sarin / VX)'
  },
  {
    key: 'cprDefib',
    label: 'CPR / AED Defibrillation',
    durationSec: 20.0,
    minEra: 'modern',
    effectSummary: 'Clears electrocution ventricular fibrillation & restores cardiac output'
  },
  {
    key: 'naniteGel',
    label: 'Biogel / Nanite Sealant (Sci-Fi)',
    durationSec: 6.0,
    minEra: 'scifi',
    effectSummary: 'Rapidly seals internal/packable hemorrhage (~72%) & clears wound sepsis'
  },
  {
    key: 'stasisBag',
    label: 'Cryo / Stasis Stabilization (Sci-Fi)',
    durationSec: 12.0,
    minEra: 'scifi',
    effectSummary: 'Freezes critical countdowns & slows active hemorrhage (~85%)'
  }
];

export function computeMaxBloodVolumeMl(combatant) {
  const massKg = combatant && Number.isFinite(combatant.massKg) ? Math.max(4, combatant.massKg) : 78;
  return Math.round(70 * massKg);
}

export function createDefaultSurvivalState() {
  return {
    kcalReserve: 2000,
    kcalDeficitTotal: 0,
    dehydrationPct: 0,
    awakeHours: 6,
    sleepDebtHours: 0,
    frostbitePct: 0,
    clothing: 'combat_bdu',
    hygienePct: 90,
    bloodstained: false
  };
}

export function normalizeSurvivalState(rawSurv) {
  const def = createDefaultSurvivalState();
  if (!rawSurv || typeof rawSurv !== 'object') return def;
  return {
    kcalReserve: Number.isFinite(Number(rawSurv.kcalReserve)) ? clamp(Number(rawSurv.kcalReserve), 0, 2600) : def.kcalReserve,
    kcalDeficitTotal: Number.isFinite(Number(rawSurv.kcalDeficitTotal)) ? Math.max(0, Number(rawSurv.kcalDeficitTotal)) : 0,
    dehydrationPct: Number.isFinite(Number(rawSurv.dehydrationPct)) ? clamp(Number(rawSurv.dehydrationPct), 0, 15) : 0,
    awakeHours: Number.isFinite(Number(rawSurv.awakeHours)) ? clamp(Number(rawSurv.awakeHours), 0, 160) : def.awakeHours,
    sleepDebtHours: Number.isFinite(Number(rawSurv.sleepDebtHours)) ? clamp(Number(rawSurv.sleepDebtHours), 0, 96) : 0,
    frostbitePct: Number.isFinite(Number(rawSurv.frostbitePct)) ? clamp(Number(rawSurv.frostbitePct), 0, 100) : 0,
    clothing: typeof rawSurv.clothing === 'string' && rawSurv.clothing ? rawSurv.clothing : def.clothing,
    hygienePct: Number.isFinite(Number(rawSurv.hygienePct)) ? clamp(Math.round(Number(rawSurv.hygienePct)), 0, 100) : def.hygienePct,
    bloodstained: Boolean(rawSurv.bloodstained)
  };
}

export function createDefaultMedicalState(combatant = null) {
  const maxVol = computeMaxBloodVolumeMl(combatant);
  return {
    bloodVolumeMaxMl: maxVol,
    bloodLossMl: 0,
    painLoad: 0,
    concussionLoad: 0,
    pneumoSeverity: 0,
    cardiacDamage: 0,
    consciousness: 'conscious', // 'conscious' | 'stunned' | 'unconscious' | 'dead'
    stunRemainingSec: 0,
    paralyzed: false,
    legsDisabled: false,
    armsDisabled: false,
    amputatedLimbs: [],
    anoxiaSec: 0,
    coreTempC: 37.0,
    wetnessPct: 0,
    radiationDoseGy: 0,
    radContaminated: false,
    cardiacLoad: 0,
    nerveToxLoad: 0,
    hypoxiaPoisonLoad: 0,
    activeHazards: [],
    lastRollSummary: null,
    fatigue: createDefaultFatigueState(),
    survival: createDefaultSurvivalState(),
    suppressionPct: 0,
    sanityPct: 100,
    conditions: [],
    vitals: {
      hrBpm: 72,
      sbpMmHg: 120,
      dbpMmHg: 80,
      mapMmHg: 93,
      spO2Pct: 98,
      coreTempC: 37.0,
      bleedRateMlSec: 0,
      shockClass: 0,
      cerebralDO2Pct: 100
    },
    wounds: [],
    activeBurns: [],
    empDisruptedSec: 0,
    regenSuppressedSec: 0,
    _traits: resolveCombatantPhysiologyTraits(combatant),
    treatmentQuality: {},
    lastFieldCheckSummary: null,
    treatments: {
      tourniquet: false,
      hemostaticPacking: false,
      chestSeal: false,
      oxygen: false,
      ivResuscitation: false,
      thermalBlanket: false,
      deconWash: false,
      atropineOxime: false,
      cprDefib: false,
      naniteGel: false,
      stasisBag: false
    }
  };
}

export function normalizeMedicalState(rawMed, combatant = null) {
  const def = createDefaultMedicalState(combatant);
  if (!rawMed || typeof rawMed !== 'object') return def;

  const validStates = ['conscious', 'stunned', 'unconscious', 'dead'];
  const maxVol = def.bloodVolumeMaxMl;
  const rawTr = rawMed.treatments && typeof rawMed.treatments === 'object' ? rawMed.treatments : {};
  const rawBurns = Array.isArray(rawMed.activeBurns) ? rawMed.activeBurns : [];
  const normBurns = rawBurns
    .filter((b) => b && typeof b === 'object' && !b.stopped)
    .map((b) => ({
      id: b.id || 'burn_' + Math.random().toString(36).slice(2, 7),
      label: b.label || 'Active Fire',
      sourceId: b.sourceId || null,
      sourceKind: b.sourceKind || 'direct',
      hitZone: b.hitZone || 'Thorax (Center Mass)',
      aspect: b.aspect || 'front',
      coverageMode: b.coverageMode || 'region',
      customTbsaPct: Number.isFinite(b.customTbsaPct) ? b.customTbsaPct : null,
      heatFluxKwM2: Number.isFinite(b.heatFluxKwM2) ? Math.max(5, b.heatFluxKwM2) : 75,
      elapsedSec: Number.isFinite(b.elapsedSec) ? Math.max(0, b.elapsedSec) : 0,
      maxDurationSec: Number.isFinite(b.maxDurationSec) ? Math.max(0.1, b.maxDurationSec) : null,
      bodyArmorId: b.bodyArmorId || combatant?.bodyArmor || 'none',
      helmetId: b.helmetId || combatant?.helmet || 'none',
      airwayExposed: Boolean(b.airwayExposed),
      woundId: b.woundId || ('wnd_burn_' + Math.random().toString(36).slice(2, 7)),
      lastDegree: b.lastDegree || 0,
      netDoseKjM2: b.netDoseKjM2 || 0,
      burnTbsaPct: b.burnTbsaPct || 0,
      burnAreaCm2: b.burnAreaCm2 || 0,
      lastEffFluxKwM2: b.lastEffFluxKwM2 || b.heatFluxKwM2 || 75,
      resistRoll: Number.isFinite(b.resistRoll) ? clamp(Math.round(b.resistRoll), 1, 100) : 75,
      rolledAtDegree: b.rolledAtDegree || 0
    }));
  const validLimbs = new Set(getSpeciesLimbKeys(combatant));
  const rawAmps = Array.isArray(rawMed.amputatedLimbs) ? rawMed.amputatedLimbs : [];
  const amputatedLimbs = [...new Set(rawAmps.filter((k) => validLimbs.has(k)))];
  const spSpec = getSpeciesSpec(combatant);
  const derivedArms = !spSpec.isAnimal && amputatedLimbs.some((k) => k === 'left_arm' || k === 'right_arm');
  const derivedLegs = (!spSpec.isAnimal && amputatedLimbs.some((k) => k === 'left_leg' || k === 'right_leg')) ||
    (spSpec.isAnimal && amputatedLimbs.length >= 2);
  const med = {
    bloodVolumeMaxMl: maxVol,
    bloodLossMl: Number.isFinite(rawMed.bloodLossMl) ? clamp(rawMed.bloodLossMl, 0, maxVol) : 0,
    painLoad: Number.isFinite(rawMed.painLoad) ? clamp(rawMed.painLoad, 0, 100) : 0,
    concussionLoad: Number.isFinite(rawMed.concussionLoad) ? clamp(rawMed.concussionLoad, 0, 100) : 0,
    pneumoSeverity: Number.isFinite(rawMed.pneumoSeverity) ? clamp(rawMed.pneumoSeverity, 0, 1) : 0,
    cardiacDamage: Number.isFinite(rawMed.cardiacDamage) ? clamp(rawMed.cardiacDamage, 0, 1) : 0,
    consciousness: validStates.includes(rawMed.consciousness) ? rawMed.consciousness : 'conscious',
    stunRemainingSec: Number.isFinite(rawMed.stunRemainingSec) ? Math.max(0, rawMed.stunRemainingSec) : 0,
    paralyzed: Boolean(rawMed.paralyzed),
    legsDisabled: Boolean(rawMed.legsDisabled) || derivedLegs,
    armsDisabled: Boolean(rawMed.armsDisabled) || derivedArms,
    amputatedLimbs,
    anoxiaSec: Number.isFinite(rawMed.anoxiaSec) ? Math.max(0, rawMed.anoxiaSec) : 0,
    coreTempC: Number.isFinite(rawMed.coreTempC) ? clamp(rawMed.coreTempC, 22.0, 43.0) : 37.0,
    wetnessPct: Number.isFinite(rawMed.wetnessPct) ? clamp(rawMed.wetnessPct, 0, 100) : 0,
    radiationDoseGy: Number.isFinite(rawMed.radiationDoseGy) ? Math.max(0, rawMed.radiationDoseGy) : 0,
    radContaminated: Boolean(rawMed.radContaminated),
    cardiacLoad: Number.isFinite(rawMed.cardiacLoad) ? clamp(rawMed.cardiacLoad, 0, 1) : 0,
    nerveToxLoad: Number.isFinite(rawMed.nerveToxLoad) ? clamp(rawMed.nerveToxLoad, 0, 1) : 0,
    hypoxiaPoisonLoad: Number.isFinite(rawMed.hypoxiaPoisonLoad) ? clamp(rawMed.hypoxiaPoisonLoad, 0, 1) : 0,
    activeHazards: Array.isArray(rawMed.activeHazards) ? rawMed.activeHazards.filter((h) => h && typeof h === 'object') : [],
    lastRollSummary: rawMed.lastRollSummary || null,
    lastSurvivalRoll: rawMed.lastSurvivalRoll || null,
    fatigue: normalizeFatigueState(rawMed.fatigue),
    survival: normalizeSurvivalState(rawMed.survival),
    suppressionPct: Number.isFinite(Number(rawMed.suppressionPct)) ? clamp(Number(rawMed.suppressionPct), 0, 100) : 0,
    sanityPct: Number.isFinite(Number(rawMed.sanityPct)) ? clamp(Number(rawMed.sanityPct), 0, 100) : 100,
    conditions: normalizeConditionsList(rawMed.conditions),
    vitals: Object.assign({}, def.vitals, rawMed.vitals && typeof rawMed.vitals === 'object' ? rawMed.vitals : {}),
    wounds: Array.isArray(rawMed.wounds) ? rawMed.wounds : [],
    activeBurns: normBurns,
    empDisruptedSec: Number.isFinite(rawMed.empDisruptedSec) ? Math.max(0, rawMed.empDisruptedSec) : 0,
    regenSuppressedSec: Number.isFinite(rawMed.regenSuppressedSec) ? Math.max(0, rawMed.regenSuppressedSec) : 0,
    _traits: resolveCombatantPhysiologyTraits(combatant),
    treatmentQuality: rawMed.treatmentQuality && typeof rawMed.treatmentQuality === 'object' ? Object.assign({}, rawMed.treatmentQuality) : {},
    lastFieldCheckSummary: rawMed.lastFieldCheckSummary || null,
    treatments: {
      tourniquet: Boolean(rawTr.tourniquet),
      hemostaticPacking: Boolean(rawTr.hemostaticPacking),
      chestSeal: Boolean(rawTr.chestSeal),
      oxygen: Boolean(rawTr.oxygen),
      ivResuscitation: Boolean(rawTr.ivResuscitation),
      thermalBlanket: Boolean(rawTr.thermalBlanket),
      deconWash: Boolean(rawTr.deconWash),
      atropineOxime: Boolean(rawTr.atropineOxime),
      cprDefib: Boolean(rawTr.cprDefib),
      naniteGel: Boolean(rawTr.naniteGel),
      stasisBag: Boolean(rawTr.stasisBag)
    }
  };
  recomputeVitalsSnapshot(med);
  return med;
}

/**
 * Extract localized anatomical trauma, hemorrhage rate (mL/s), and unconsciousness vs
 * stun/structural incapacitation probabilities from a terminal hit or blast exposure.
 */
export function buildWoundSpecFromOutcome({
  hitZone = 'Thorax (Center Mass)',
  terminal = null,
  blast = null,
  label = 'Projectile Hit'
}) {
  const flags = [];
  let bleedExtremityMlSec = 0;
  let bleedPackableMlSec = 0;
  let bleedInternalMlSec = 0;
  let burnFluidLossMlSec = 0;
  let burnTbsaPct = 0;
  let pneumoAdd = 0;
  let cardiacAdd = 0;
  let concussionAdd = 0;
  let painAdd = 0;
  let paralyzed = false;
  let legsDisabled = false;
  let armsDisabled = false;
  let lethalCns = false;
  let incapCategory = 'shock';

  let ableAll = 1.0;
  let awakeProb = 1.0;
  let stayUpProb = 1.0;

  const hasHarmfulTerminal = Boolean(
    terminal &&
    terminal.hitZone &&
    terminal.hitZone !== 'Miss' &&
    terminal.stoppedBy !== 'cover' &&
    terminal.stoppedBy !== 'parry' &&
    !(terminal.stoppedBy === 'shield' && !terminal.prognosis) &&
    (terminal.stoppedBy === 'armor' || terminal.stoppedBy === 'shield' || (terminal.layerResults && terminal.layerResults.length > 0))
  );
  const hasBlast = Boolean(blast && blast.peakOverpressureKpa >= 35);
  if (!hasHarmfulTerminal && !hasBlast) return null;

  if (hasHarmfulTerminal) {
    (terminal.trauma?.flags || []).forEach((f) => {
      if (f !== 'Stopped by Cover') flags.push(f);
    });

    if (terminal.isBurn) {
      const pIncap = clamp((terminal.prognosis?.incapacitationPct || 0) / 100, 0, 0.99);
      ableAll *= 1 - pIncap;
      painAdd += terminal.burnPainAdd || 8;
      burnFluidLossMlSec += terminal.burnFluidLossMlSec || 0;
      burnTbsaPct += terminal.burnTbsaPct || 0;
      pneumoAdd += terminal.burnInhalationSev || 0;
      if (terminal.burnArmsDisabled) {
        armsDisabled = true;
        if (incapCategory === 'shock') incapCategory = 'arm_fracture';
      }
      if (terminal.burnLegsDisabled) {
        legsDisabled = true;
        if (incapCategory === 'shock') incapCategory = 'leg_fracture';
      }
      if ((terminal.burnInhalationSev || 0) >= 0.25 && incapCategory === 'shock') {
        incapCategory = 'blast';
      }
      awakeProb *= 1 - clamp((terminal.burnTbsaPct || 0) * 0.004 + (terminal.burnInhalationSev || 0) * 0.35, 0.01, 0.45);
    } else if (terminal.stoppedBy === 'armor') {
      const bfd = terminal.armorResult?.bfdMm || 0;
      const absJ = terminal.armorResult?.energyAbsorbedJ || 0;
      const isHead = hitZone.includes('Head');
      const pIncap = clamp((terminal.prognosis?.incapacitationPct || 0) / 100, 0, 0.99);
      ableAll *= 1 - pIncap;
      if (bfd >= 38) {
        painAdd += 38;
        concussionAdd += isHead ? 62 : 18;
        awakeProb *= isHead ? 0.45 : 0.85;
        incapCategory = isHead ? 'cns' : 'shock';
      } else if (bfd >= 22) {
        painAdd += 22;
        concussionAdd += isHead ? 34 : 8;
        awakeProb *= isHead ? 0.72 : 0.94;
      } else {
        painAdd += Math.round(clamp(4 + absJ * 0.004, 4, 18));
        concussionAdd += isHead ? 14 : 0;
        awakeProb *= isHead ? 0.88 : clamp(1 - absJ * 0.000018, 0.93, 0.99);
      }
    } else {
      const layers = terminal.layerResults || [];
      const sumE = (pred) => layers.filter(pred).reduce((a, l) => a + (l.energyDepositedJ || 0), 0);
      const hasL = (pred) => layers.some(pred);

      const eTotal = terminal.totalEnergyDepositedJ || 0;
      const crushTotal = terminal.totalCrushCm3 || 0;
      const pIncap = clamp((terminal.prognosis?.incapacitationPct || 0) / 100, 0, 0.99);
      ableAll *= 1 - pIncap;

      const energyPain = clamp(eTotal * 0.04 + crushTotal * 0.8, 4, 75);
      painAdd += Math.max(energyPain, Number(terminal.meleePainAdd) || 0);

      const isLowVelPen = Boolean(terminal.isArrow || (terminal.isMelee && terminal.damageType !== 'blunt'));
      const orgThresh = (def) => (isLowVelPen ? 3.5 : def);

      const brainE = sumE((l) => l.type === 'brain');
      const heartE = sumE((l) => l.type === 'heart');
      const liverE = sumE((l) => l.type === 'liver');
      const lungE = sumE((l) => l.type === 'lung');
      const viscE = sumE((l) => l.type === 'viscera');

      const sevArteries = layers.filter((l) => l.type === 'artery' && l.status.includes('Severed'));
      const spineFrac = layers.some((l) => l.label.includes('Spine') && (l.status.includes('Fractured') || l.status.includes('Cleft')));
      const legBoneFrac = layers.some((l) => ['Femur', 'Tibia', 'Pelvic Bone'].some((b) => l.label.includes(b)) && (l.status.includes('Fractured') || l.status.includes('Cleft'))) ||
        (hitZone.includes('Leg') && hasL((l) => l.type === 'bone' && (l.status.includes('Fractured') || l.status.includes('Cleft'))));
      const armBoneFrac = layers.some((l) => ['Humerus', 'Radius', 'Clavicle'].some((b) => l.label.includes(b)) && (l.status.includes('Fractured') || l.status.includes('Cleft'))) ||
        (hitZone.includes('Arm') && hasL((l) => l.type === 'bone' && (l.status.includes('Fractured') || l.status.includes('Cleft'))));

      if (brainE > orgThresh(10)) {
        const sev = clamp(brainE / (isLowVelPen ? 40 : 120), 0.4, 1.0);
        awakeProb *= 1 - (0.88 + 0.11 * sev);
        concussionAdd += 70 + 30 * sev;
        bleedInternalMlSec += 3.5;
        incapCategory = 'cns';
        if (brainE > (isLowVelPen ? 18 : 45) || hasL((l) => l.type === 'brain' && (l.status === 'Cavitation Rupture' || l.status === 'Severe Laceration'))) {
          lethalCns = true;
        }
      }
      if (spineFrac) {
        paralyzed = true;
        painAdd += 35;
        awakeProb *= 0.70;
        if (incapCategory === 'shock') incapCategory = 'spine';
      }
      if (heartE > orgThresh(15)) {
        const sev = clamp(heartE / (isLowVelPen ? 45 : 180), 0.35, 1.0);
        cardiacAdd = Math.max(cardiacAdd, 0.45 + 0.48 * sev);
        bleedInternalMlSec += 28 + 38 * sev;
        awakeProb *= 1 - (0.45 + 0.35 * sev);
        if (incapCategory === 'shock') incapCategory = 'cardiac';
      }
      if (sevArteries.length > 0) {
        const isCarotid = sevArteries.some((l) => l.label.includes('Carotid'));
        if (isCarotid) {
          bleedPackableMlSec += 22;
          awakeProb *= 0.34;
        } else {
          bleedExtremityMlSec += 15;
          awakeProb *= 0.72;
        }
      }
      if (liverE > orgThresh(20)) {
        const sev = clamp(liverE / (isLowVelPen ? 55 : 300), 0.35, 1.0);
        bleedInternalMlSec += 5.5 + 8.5 * sev;
        awakeProb *= 1 - (0.26 + 0.32 * sev);
      }
      if (lungE > orgThresh(15)) {
        const sev = clamp(lungE / (isLowVelPen ? 45 : 350), 0.3, 1.0);
        pneumoAdd += 0.28 + 0.45 * sev;
        bleedInternalMlSec += 2.0 + 3.0 * sev;
        awakeProb *= 1 - (0.18 + 0.28 * sev);
      }
      if (viscE > orgThresh(20)) {
        bleedInternalMlSec += 1.5 + clamp(viscE / (isLowVelPen ? 60 : 350), 0, 1) * 3.0;
        awakeProb *= 0.82;
      }
      if (legBoneFrac) {
        legsDisabled = true;
        painAdd += 32;
        bleedExtremityMlSec += 2.2;
        awakeProb *= 0.88;
        if (incapCategory === 'shock') incapCategory = 'leg_fracture';
      }
      if (armBoneFrac || (hitZone.includes('Arm') && eTotal >= 280)) {
        armsDisabled = true;
        painAdd += 25;
        awakeProb *= 0.92;
        if (incapCategory === 'shock') incapCategory = 'arm_fracture';
      }

      // General soft-tissue capillary/venous hemorrhage based on permanent crush cavity
      const softBleed = clamp(crushTotal * 0.045, 0.08, 2.2) + (terminal.meleeBleedBonusMlSec || 0);
      if (hitZone.includes('Arm') || hitZone.includes('Leg')) {
        bleedExtremityMlSec += softBleed;
      } else if (hitZone.includes('Neck') || hitZone.includes('Pelvis')) {
        bleedPackableMlSec += softBleed;
      } else {
        bleedPackableMlSec += softBleed * 0.6;
        bleedInternalMlSec += softBleed * 0.4;
      }

      if (terminal.meleeConcussionAdd > 0) {
        concussionAdd += terminal.meleeConcussionAdd;
        if (incapCategory === 'shock' && terminal.meleeConcussionAdd >= 35) incapCategory = 'cns';
      }
      if (terminal.meleeUnconProb > 0) {
        awakeProb *= 1 - clamp(terminal.meleeUnconProb, 0, 0.94);
      }

      // Soft-tissue systemic shock scales with deposited kinetic energy and crush cavitation volume
      awakeProb *= 1 - clamp(Math.pow(eTotal, 0.85) / 1450 + crushTotal / 140, 0.02, 0.52);
    }
    const termKdPct = Number(terminal.prognosis?.knockdownPct) || 0;
    if (termKdPct > 0) stayUpProb *= 1 - clamp(termKdPct / 100, 0, 0.99);
  }

  if (blast && blast.peakOverpressureKpa >= 35) {
    (blast.flags || []).forEach((f) => {
      if (!flags.includes(f)) flags.push(f);
    });
    const pBlast = clamp(blast.concussionIncapProb || 0, 0, 0.99);
    ableAll *= 1 - pBlast;
    if (blast.peakOverpressureKpa >= 45) {
      const blastKd = clamp(1 - Math.exp(-(blast.peakOverpressureKpa - 35) / 85), 0.10, 0.92);
      stayUpProb *= 1 - blastKd;
    }
    if (blast.peakOverpressureKpa >= 110) {
      const lungSev = clamp((blast.peakOverpressureKpa - 110) / 260, 0.2, 1.0);
      pneumoAdd += 0.35 + 0.50 * lungSev;
      concussionAdd += 55 + 35 * lungSev;
      painAdd += 30;
      bleedInternalMlSec += 1.8 * lungSev;
      awakeProb *= 1 - (0.42 + 0.45 * lungSev);
      if (incapCategory === 'shock') incapCategory = 'blast';
    } else if (blast.peakOverpressureKpa >= 45) {
      const concSev = clamp((blast.peakOverpressureKpa - 35) / 140, 0.1, 1.0);
      concussionAdd += 25 + 40 * concSev;
      painAdd += 16;
      awakeProb *= 1 - (0.14 + 0.30 * concSev);
      if (incapCategory === 'shock') incapCategory = 'blast';
    }
  }

  const gs = getGameSettings();
  const effScale = gs?.woundEffectsScale ?? 1.0;
  const deadScale = gs?.woundDeadliness ?? 1.0;
  const kdScale = gs?.knockdownScale ?? 1.0;

  const rawIncapPct = clamp((1 - ableAll) * 100, 0, 99);
  const incapPct = terminal?.prognosis
    ? Math.round(clamp(rawIncapPct, effScale <= 0 ? 0 : 1, 99))
    : Math.round(clamp(scaleEventProb(rawIncapPct / 100, effScale) * 100, effScale <= 0 ? 0 : 1, 99));
  const scaledUnconProb = scaleEventProb(clamp(1 - awakeProb, 0, 0.995), effScale);
  const unconsciousPct = Math.min(incapPct, Math.round(clamp(scaledUnconProb * 100, 0, 99)));
  const rawKdProb = clamp(1 - stayUpProb, 0, 0.995);
  const knockdownPct = terminal?.prognosis && !(blast && blast.peakOverpressureKpa >= 45)
    ? Math.round(clamp(rawKdProb * 100, 0, 99))
    : Math.round(clamp(scaleEventProb(rawKdProb, kdScale) * 100, 0, 99));
  const totalBleed = bleedExtremityMlSec + bleedPackableMlSec + bleedInternalMlSec;
  const baseStunSec = clamp(5 + painAdd * 0.22 + concussionAdd * 0.24, 5, 30);
  const stunDurationSec = effScale <= 0 ? 0 : Math.round(clamp(baseStunSec * clamp(effScale, 0.35, 2.0), 2, 45));
  const scaledPainAdd = Math.round(clamp(painAdd * effScale, 0, 100));
  const scaledConcAdd = Math.round(clamp(concussionAdd * effScale, 0, 100));

  const prog = terminal?.prognosis || null;
  const rawCritSec = Number.isFinite(prog?.criticalTimeSec)
    ? prog.criticalTimeSec
    : (Number.isFinite(blast?.criticalTimeSec) ? Math.max(1, Math.round(blast.criticalTimeSec / clamp(deadScale, 0.25, 2.5))) : null);
  const criticalTimeSec = rawCritSec;
  const criticalTimeLabel = (prog?.criticalTimeLabel && Math.abs(deadScale - 1.0) < 0.001)
    ? prog.criticalTimeLabel
    : (Number.isFinite(criticalTimeSec) ? formatMedDuration(criticalTimeSec) : 'Non-Critical');
  const stabilizationNote = prog?.stabilizationNote || blast?.stabilizationNote || 'Routine wound care';
  const healingLabel = prog?.healingLabel || (blast?.healingDaysMin ? blast.healingDaysMin + '–' + (blast.healingDaysMax || blast.healingDaysMin) + ' days' : '5–14 days');
  const toSurvPct = (m) => Math.max(1, Math.min(99, Math.round(scaleSurvivalProb(m, deadScale) * 100)));
  const survivalRates = prog?.survivalRates
    ? Object.assign({}, prog.survivalRates)
    : (blast?.survivalMultipliers
        ? {
            untreatedPct: toSurvPct(blast.survivalMultipliers[0]),
            firstAidPct: toSurvPct(blast.survivalMultipliers[1]),
            aidStationPct: toSurvPct(blast.survivalMultipliers[2]),
            hospitalPct: toSurvPct(blast.survivalMultipliers[3])
          }
        : { untreatedPct: 99, firstAidPct: 99, aidStationPct: 99, hospitalPct: 99 });

  const limbAmputations = [];
  if (terminal?.amputation && terminal.amputation.riskPct > 0) {
    limbAmputations.push(Object.assign({}, terminal.amputation));
  }
  if (blast && Array.isArray(blast.limbAmputations)) {
    blast.limbAmputations.forEach((ba) => {
      if (ba?.limbKey && ba.riskPct > 0) limbAmputations.push(Object.assign({}, ba));
    });
  }

  return {
    id: 'wnd_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    label,
    hitZone,
    hitLimb: terminal?.hitLimb || null,
    limbAmputations,
    flags: [...new Set(flags)],
    bleedExtremityMlSec,
    bleedPackableMlSec,
    bleedInternalMlSec,
    burnFluidLossMlSec,
    burnTbsaPct,
    totalBleedMlSec: Math.round((totalBleed + burnFluidLossMlSec) * 100) / 100,
    pneumoAdd,
    cardiacAdd,
    concussionAdd: scaledConcAdd,
    painAdd: scaledPainAdd,
    paralyzed,
    legsDisabled,
    armsDisabled,
    lethalCns,
    incapCategory,
    stunDurationSec,
    unconsciousPct,
    incapPct,
    knockdownPct,
    criticalTimeSec,
    criticalTimeLabel,
    stabilizationNote,
    healingLabel,
    survivalRates,
    bleedLabel: terminal?.trauma?.bleedRate || (blast?.peakOverpressureKpa >= 110 ? 'Severe Internal' : 'Minimal'),
    incapacitationTitle: terminal?.trauma?.incapacitation || (blast ? 'Blast Wave Exposure' : 'Trauma'),
    stoppedBy: terminal?.stoppedBy || null,
    shieldDrainKj: Number(terminal?.shieldDrainKj) || 0,
    empDisruptSec: Number(terminal?.empDisruptSec) || 0,
    damageTags: [...new Set([...(Array.isArray(terminal?.damageTags) ? terminal.damageTags : []), ...(terminal?.materialTag && terminal.materialTag !== 'none' ? [terminal.materialTag] : [])])],
    armorResult: terminal?.armorResult || null,
    coverResults: terminal?.coverResults || [],
    totalDepthCm: terminal?.totalDepthCm || 0,
    penetrationCm: terminal?.penetrationCm || 0,
    exited: Boolean(terminal?.exited),
    exitVelocityMs: terminal?.exitVelocityMs || 0,
    totalEnergyDepositedJ: terminal?.totalEnergyDepositedJ || 0,
    exitEnergyJ: terminal?.exitEnergyJ || 0,
    totalCrushCm3: terminal?.totalCrushCm3 || 0,
    maxTempCavityCm: terminal?.maxTempCavityCm || 0,
    blastKpa: blast?.peakOverpressureKpa || null,
    layers: Array.isArray(terminal?.layers) ? terminal.layers.map((l) => Object.assign({}, l)) : [],
    layerResults: Array.isArray(terminal?.layerResults) ? terminal.layerResults.map((l) => Object.assign({}, l)) : [],
    profile: subsampleWoundProfile(terminal?.profile)
  };
}

/** Combine multiple simultaneous wounds (e.g., burst / shotgun / explosive frag+blast) into one roll spec. */
export function buildCombinedWoundSpec({ victimSummary = null, terminal = null, hitZone = null, label = null }) {
  if (!victimSummary && !terminal) return null;
  if (victimSummary) {
    const hits = (victimSummary.hits || []).filter((h) => h.terminal && h.terminal.stoppedBy !== 'cover');
    const specs = hits.map((h) =>
      buildWoundSpecFromOutcome({
        hitZone: h.hitZone,
        terminal: h.terminal,
        blast: null,
        label: h.hitZone
      })
    );
    if (victimSummary.blast && victimSummary.blast.peakOverpressureKpa >= 35) {
      specs.push(
        buildWoundSpecFromOutcome({
          hitZone: 'Blast Overpressure',
          terminal: null,
          blast: victimSummary.blast,
          label: 'Blast Wave (' + Math.round(victimSummary.blast.peakOverpressureKpa) + ' kPa)'
        })
      );
    }
    if (victimSummary.burn && victimSummary.burn.burnDegree > 0) {
      const bSpec = buildWoundSpecFromOutcome({
        hitZone: victimSummary.burn.hitZone || 'Thorax (Center Mass)',
        terminal: victimSummary.burn,
        blast: null,
        label: 'Thermal Burn (' + victimSummary.burn.burnTbsaPct.toFixed(1) + '% TBSA)'
      });
      if (bSpec) specs.push(bSpec);
    }
    if (specs.length === 0) return null;

    let ableProb = 1.0;
    let awakeProb = 1.0;
    let stayUpProb = 1.0;
    let bleedExt = 0;
    let bleedPack = 0;
    let bleedInt = 0;
    let burnFluid = 0;
    let burnTbsa = 0;
    let pneumoAdd = 0;
    let cardiacAdd = 0;
    let concussionAdd = 0;
    let painAdd = 0;
    let paralyzed = false;
    let legsDisabled = false;
    let armsDisabled = false;
    let lethalCns = false;
    const flagsSet = new Set();
    let incapCategory = 'shock';
    const catPriority = { cns: 6, cardiac: 5, spine: 4, blast: 3, leg_fracture: 2, arm_fracture: 1, shock: 0 };

    const tagsSet = new Set();
    let shieldDrainKj = 0;
    let empDisruptSec = 0;
    specs.forEach((sp) => {
      ableProb *= 1 - sp.incapPct / 100;
      awakeProb *= 1 - sp.unconsciousPct / 100;
      stayUpProb *= 1 - (sp.knockdownPct || 0) / 100;
      bleedExt += sp.bleedExtremityMlSec;
      bleedPack += sp.bleedPackableMlSec;
      bleedInt += sp.bleedInternalMlSec;
      burnFluid += sp.burnFluidLossMlSec || 0;
      burnTbsa += sp.burnTbsaPct || 0;
      pneumoAdd += sp.pneumoAdd;
      cardiacAdd = Math.max(cardiacAdd, sp.cardiacAdd);
      concussionAdd += sp.concussionAdd;
      painAdd += sp.painAdd;
      shieldDrainKj += sp.shieldDrainKj || 0;
      empDisruptSec = Math.max(empDisruptSec, sp.empDisruptSec || 0);
      if (Array.isArray(sp.damageTags)) sp.damageTags.forEach((t) => tagsSet.add(t));
      if (sp.paralyzed) paralyzed = true;
      if (sp.legsDisabled) legsDisabled = true;
      if (sp.armsDisabled) armsDisabled = true;
      if (sp.lethalCns) lethalCns = true;
      if ((catPriority[sp.incapCategory] || 0) > (catPriority[incapCategory] || 0)) {
        incapCategory = sp.incapCategory;
      }
      sp.flags.forEach((f) => flagsSet.add(f));
    });

    const combinedIncap = victimSummary.combined?.incapacitationPct ?? Math.round(clamp((1 - ableProb) * 100, 1, 99));
    const combinedUncon = Math.min(combinedIncap, Math.round(clamp((1 - awakeProb) * 100, 0, 99)));
    const combinedKd = Math.min(99, Math.max(0, Math.round(Math.max(victimSummary.combined?.knockdownPct ?? 0, (1 - stayUpProb) * 100))));
    const zones = [...new Set(hits.map((h) => h.hitZone.split(' ')[0]))];
    const sumLabel = label || (hits.length > 0 ? hits.length + ' Hit(s): ' + zones.join(', ') : (victimSummary.burn ? 'Incendiary Burn (' + victimSummary.burn.burnTbsaPct.toFixed(1) + '% TBSA)' : 'Blast Concussion'));
    const repHit = hits.reduce(
      (best, h) => ((h.terminal?.totalEnergyDepositedJ || 0) > (best?.terminal?.totalEnergyDepositedJ || -1) ? h : best),
      hits[0] || null
    );
    const repTerm = repHit?.terminal || victimSummary.burn || null;
    const comb = victimSummary.combined || null;

    const ampMap = new Map();
    const mergeAmp = (a) => {
      if (!a?.limbKey || a.riskPct <= 0) return;
      const ex = ampMap.get(a.limbKey);
      if (!ex || a.riskPct > ex.riskPct) ampMap.set(a.limbKey, Object.assign({}, a));
    };
    specs.forEach((sp) => (sp.limbAmputations || []).forEach(mergeAmp));
    (victimSummary.combined?.amputations || []).forEach(mergeAmp);

    return {
      id: 'wnd_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      label: sumLabel,
      hitZone: zones.join(', ') || victimSummary.burn?.hitZone || 'Blast Overpressure',
      limbAmputations: [...ampMap.values()],
      flags: [...flagsSet],
      bleedExtremityMlSec: bleedExt,
      bleedPackableMlSec: bleedPack,
      bleedInternalMlSec: bleedInt,
      burnFluidLossMlSec: burnFluid,
      burnTbsaPct: Math.min(95, burnTbsa),
      totalBleedMlSec: Math.round((bleedExt + bleedPack + bleedInt + burnFluid) * 100) / 100,
      pneumoAdd: clamp(pneumoAdd, 0, 0.95),
      cardiacAdd,
      concussionAdd: clamp(concussionAdd, 0, 100),
      painAdd: clamp(painAdd, 0, 95),
      paralyzed,
      legsDisabled,
      armsDisabled,
      lethalCns,
      incapCategory,
      stunDurationSec: Math.round(clamp(5 + painAdd * 0.16 + concussionAdd * 0.22, 5, 28)),
      unconsciousPct: combinedUncon,
      incapPct: combinedIncap,
      knockdownPct: combinedKd,
      criticalTimeSec: Number.isFinite(comb?.criticalTimeSec) ? comb.criticalTimeSec : null,
      criticalTimeLabel: comb?.criticalTimeLabel || 'Non-Critical',
      stabilizationNote: comb?.stabilizationNote || 'Routine wound care',
      healingLabel: comb?.healingLabel || '5–14 days',
      survivalRates: comb?.survivalRates
        ? Object.assign({}, comb.survivalRates)
        : { untreatedPct: 99, firstAidPct: 99, aidStationPct: 99, hospitalPct: 99 },
      bleedLabel: comb?.bleedRate || repTerm?.trauma?.bleedRate || 'Minimal',
      incapacitationTitle: repTerm?.trauma?.incapacitation || (victimSummary.blast ? 'Combined Blast + Frag' : 'Multi-Hit Trauma'),
      stoppedBy: repTerm?.stoppedBy || null,
      shieldDrainKj,
      empDisruptSec,
      damageTags: [...tagsSet],
      armorResult: repTerm?.armorResult || null,
      coverResults: repTerm?.coverResults || [],
      totalDepthCm: repTerm?.totalDepthCm || 0,
      penetrationCm: repTerm?.penetrationCm || 0,
      exited: Boolean(repTerm?.exited),
      exitVelocityMs: repTerm?.exitVelocityMs || 0,
      totalEnergyDepositedJ: comb?.totalEnergyDepositedJ ?? (repTerm?.totalEnergyDepositedJ || 0),
      exitEnergyJ: repTerm?.exitEnergyJ || 0,
      totalCrushCm3: comb?.totalCrushCm3 ?? (repTerm?.totalCrushCm3 || 0),
      maxTempCavityCm: repTerm?.maxTempCavityCm || 0,
      blastKpa: victimSummary.blast?.peakOverpressureKpa || null,
      layers: Array.isArray(repTerm?.layers) ? repTerm.layers.map((l) => Object.assign({}, l)) : [],
      layerResults: Array.isArray(repTerm?.layerResults) ? repTerm.layerResults.map((l) => Object.assign({}, l)) : [],
      profile: subsampleWoundProfile(repTerm?.profile)
    };
  }

  return buildWoundSpecFromOutcome({
    hitZone: hitZone || terminal.hitZone,
    terminal,
    label: label || (hitZone || terminal.hitZone)
  });
}

/**
 * Standard TTRPG roll-under resolution: single d100 roll (`1..100`).
 * `roll <= unconsciousPct` -> Unconscious (or KIA on lethal CNS rupture).
 * `roll <= incapPct`       -> Specific impairment / stun matching injury mechanism.
 * `roll > incapPct`        -> Conscious (resisted acute incapacitation; vitals & limb effects still apply).
 */
export function resolveIncapacitationRoll(spec, rawRoll = null, rng = Math.random) {
  if (!spec) return null;
  const hasCustom = Number.isFinite(rawRoll) && rawRoll >= 1 && rawRoll <= 100;
  const roll = hasCustom ? Math.round(rawRoll) : (Math.floor(rng() * 100) + 1);
  const isAuto = !hasCustom;

  if (spec.lethalCns && roll <= Math.max(25, Math.round(spec.unconsciousPct * 0.5))) {
    return {
      roll,
      isAuto,
      outcome: 'dead',
      label: 'Lethal CNS Destruction (KIA)',
      stunSec: 0
    };
  }
  if (roll <= spec.unconsciousPct) {
    return {
      roll,
      isAuto,
      outcome: 'unconscious',
      label: 'Unconscious (Collapse)',
      stunSec: 0
    };
  }
  if (roll <= spec.incapPct) {
    if (spec.paralyzed || spec.incapCategory === 'spine') {
      return {
        roll,
        isAuto,
        outcome: 'impaired_spine',
        label: 'Paralyzed (Spinal Trauma — Conscious)',
        stunSec: 0
      };
    }
    if (spec.legsDisabled || spec.incapCategory === 'leg_fracture') {
      return {
        roll,
        isAuto,
        outcome: 'impaired_leg',
        label: 'Downed (Lower Limb Fracture — Forced Prone)',
        stunSec: 6
      };
    }
    if (spec.armsDisabled || spec.incapCategory === 'arm_fracture') {
      return {
        roll,
        isAuto,
        outcome: 'impaired_arm',
        label: 'Stunned & Arm Disabled (' + spec.stunDurationSec + 's Shock)',
        stunSec: spec.stunDurationSec
      };
    }
    return {
      roll,
      isAuto,
      outcome: 'stunned',
      label: 'Stunned / Incapacitated (' + spec.stunDurationSec + 's)',
      stunSec: spec.stunDurationSec
    };
  }
  return {
    roll,
    isAuto,
    outcome: 'conscious',
    label: 'Resisted Acute Collapse (Vitals / Wound Penalties Active)',
    stunSec: 0
  };
}

export function recomputeVitalsSnapshot(med) {
  const tr = med.treatments || {};
  const traits = med._traits || {};
  let rawExt = 0;
  let rawPack = 0;
  let rawInt = 0;
  let rawBurn = 0;
  let burnTbsaPct = 0;
  (med.wounds || []).forEach((w) => {
    rawExt += traits.bloodless ? 0 : (w.bleedExtremityMlSec || 0);
    rawPack += traits.bloodless ? 0 : (w.bleedPackableMlSec || 0);
    rawInt += traits.bloodless ? 0 : (w.bleedInternalMlSec || 0);
    rawBurn += traits.bloodless ? 0 : (w.burnFluidLossMlSec || 0);
    burnTbsaPct += w.burnTbsaPct || 0;
  });

  if (traits.bloodless) med.bloodLossMl = 0;
  if (traits.painless) med.painLoad = 0;

  const trQ = med.treatmentQuality || {};
  const qOf = (k) => (tr[k] ? clamp(Number.isFinite(trQ[k]) ? trQ[k] : 1.0, 0.35, 1.0) : 0);
  const extFactor = tr.tourniquet ? (1 - 0.95 * qOf('tourniquet')) : 1.0;
  const packFactor = tr.naniteGel ? (1 - 0.72 * qOf('naniteGel')) : (tr.hemostaticPacking ? (1 - 0.62 * qOf('hemostaticPacking')) : 1.0);
  const intFactor = tr.naniteGel ? (1 - 0.72 * qOf('naniteGel')) : 1.0;
  const stasisMult = tr.stasisBag ? (1 - 0.85 * qOf('stasisBag')) : 1.0;

  const bloodFrac = clamp(1 - med.bloodLossMl / Math.max(1000, med.bloodVolumeMaxMl), 0, 1);
  const lossFrac = 1 - bloodFrac;

  // ATLS Hemorrhagic Shock Class
  let shockClass = 0;
  if (lossFrac >= 0.40) shockClass = 4;
  else if (lossFrac >= 0.30) shockClass = 3;
  else if (lossFrac >= 0.15) shockClass = 2;
  else if (lossFrac > 0.03 || med.wounds.length > 0) shockClass = 1;

  // Baroreceptor + adrenaline HR/SBP/DBP curves modified by cardiac damage & hypoxia
  let hrBpm = 72;
  let sbpMmHg = 120;
  let dbpMmHg = 80;
  const stressBoost = clamp((med.painLoad * 0.35 + med.concussionLoad * 0.15) / 100, 0, 0.4);
  const fatState = normalizeFatigueState(med.fatigue);
  const coreTempC = Number.isFinite(med.coreTempC) ? clamp(med.coreTempC, 22.0, 43.0) : 37.0;
  med.coreTempC = coreTempC;
  // Hypothermia & hyperthermia cardiovascular coupling: shivering boosts HR down to ~34.8 C before progressive bradycardia
  let tempHrShift = 0;
  let tempBpMult = 1.0;
  if (coreTempC < 36.2) {
    if (coreTempC >= 34.5) {
      tempHrShift = ((36.2 - coreTempC) / 1.7) * 20;
      tempBpMult = 1.05;
    } else {
      tempHrShift = 18 - (34.5 - coreTempC) * 14.5;
      tempBpMult = clamp(1.0 - (34.5 - coreTempC) * 0.065, 0.45, 1.02);
    }
  } else if (coreTempC > 38.2) {
    tempHrShift = (coreTempC - 38.2) * 14;
    if (coreTempC > 39.8) tempBpMult = clamp(1.0 - (coreTempC - 39.8) * 0.12, 0.65, 1.0);
  }
  const surv = normalizeSurvivalState(med.survival);
  med.survival = surv;
  const condAgg = computeConditionsAggregate(med.conditions, { aerobicFatiguePct: fatState.aerobicFatiguePct });
  med.conditions = condAgg.conditions;
  const dehHrAdd = surv.dehydrationPct >= 2 ? (surv.dehydrationPct - 1.5) * 2.1 : 0;
  const dehBpMult = surv.dehydrationPct >= 4.5 ? clamp(1 - (surv.dehydrationPct - 4.5) * 0.048, 0.45, 1.0) : 1.0;
  const fatigueHrAdd = fatState.oxygenDebtPct * 0.58 + (100 - fatState.anaerobicReservePct) * 0.22 + fatState.aerobicFatiguePct * 0.20 + fatState.adrenalinePct * 0.50;
  const adrSbpAdd = lossFrac < 0.30 ? fatState.adrenalinePct * 0.22 : 0;
  const condHrAdd = condAgg.hrAdd || 0;
  const condBpAdd = condAgg.bpAdd || 0;

  if (med.consciousness === 'dead') {
    hrBpm = 0;
    sbpMmHg = 0;
    dbpMmHg = 0;
  } else {
    if (lossFrac < 0.15) {
      const f = lossFrac / 0.15;
      hrBpm = 74 + 26 * f + 32 * stressBoost + fatigueHrAdd + tempHrShift + dehHrAdd + condHrAdd;
      sbpMmHg = (120 + 16 * stressBoost + adrSbpAdd + condBpAdd - 6 * f) * tempBpMult * dehBpMult;
      dbpMmHg = (80 + 8 * stressBoost + adrSbpAdd * 0.35 + condBpAdd * 0.5 + 2 * f) * tempBpMult * dehBpMult;
    } else if (lossFrac < 0.30) {
      const f = (lossFrac - 0.15) / 0.15;
      hrBpm = 100 + 28 * f + 15 * stressBoost + fatigueHrAdd * 0.72 + tempHrShift * 0.85 + dehHrAdd * 0.8 + condHrAdd * 0.7;
      sbpMmHg = (116 - 18 * f + 6 * stressBoost + adrSbpAdd * 0.5 + condBpAdd * 0.5) * tempBpMult * dehBpMult;
      dbpMmHg = (82 - 6 * f + condBpAdd * 0.3) * tempBpMult * dehBpMult;
    } else if (lossFrac < 0.42) {
      const f = (lossFrac - 0.30) / 0.12;
      hrBpm = 128 + 24 * f + fatigueHrAdd * 0.35 + tempHrShift * 0.65 + dehHrAdd * 0.5 + condHrAdd * 0.4;
      sbpMmHg = (98 - 36 * f) * tempBpMult * dehBpMult;
      dbpMmHg = (76 - 30 * f) * tempBpMult * dehBpMult;
    } else {
      const f = clamp((lossFrac - 0.42) / 0.14, 0, 1);
      hrBpm = Math.max(20, 152 - 115 * f + tempHrShift * 0.4);
      sbpMmHg = Math.max(20, (62 - 42 * f) * tempBpMult * dehBpMult);
      dbpMmHg = Math.max(10, (46 - 36 * f) * tempBpMult * dehBpMult);
    }
    hrBpm = clamp(hrBpm, coreTempC < 30 ? 16 : 20, 196);

    // Cardiac tamponade / electrical fibrillation / myocardial rupture collapses cardiac output rapidly
    const effCardiac = Math.max(med.cardiacDamage || 0, med.cardiacLoad || 0);
    if (effCardiac > 0) {
      const cMult = 1 - clamp(effCardiac * 0.78, 0, 0.88);
      sbpMmHg *= cMult;
      dbpMmHg *= Math.max(0.28, cMult + 0.1);
      hrBpm = clamp(hrBpm + 25 * effCardiac, 30, 185);
    }
  }

  const mapMmHg = Math.round(dbpMmHg + (sbpMmHg - dbpMmHg) / 3);
  const effPneumo = med.pneumoSeverity * (tr.chestSeal ? (1 - 0.65 * qOf('chestSeal')) : 1.0);
  const o2Boost = tr.oxygen ? (0.08 * qOf('oxygen')) : 0;
  const hypoperfPenalty = mapMmHg < 70 ? (70 - mapMmHg) * 0.25 : 0;
  const hypoTempSpo2Pen = coreTempC < 33.5 ? (33.5 - coreTempC) * 1.4 : 0;
  const nerveRespPen = (med.nerveToxLoad || 0) * (tr.atropineOxime ? 0.15 : 1.0) * 26;
  const spO2Pct = med.consciousness === 'dead'
    ? 0
    : traits.nonBreathing
      ? 100
      : Math.round(clamp(98 - effPneumo * 34 + o2Boost * 100 - hypoperfPenalty - hypoTempSpo2Pen - nerveRespPen - (condAgg.spO2Drop || 0), 38, 100));

  const gs = getGameSettings();
  const bleedScale = Number.isFinite(gs?.bleedRateScale) ? gs.bleedRateScale : 1.0;
  // Cold coagulopathy worsens ongoing hemorrhage below 35.0 C (lethal triad)
  const coagMult = coreTempC < 35.0 ? 1 + clamp((35.0 - coreTempC) * 0.12, 0, 0.45) : 1.0;
  const bpFactor = clamp(mapMmHg / 75, 0, 1.15);
  const bleedRateMlSec = med.consciousness === 'dead'
    ? 0
    : Math.round((rawExt * extFactor + rawPack * packFactor + rawInt * intFactor + rawBurn) * stasisMult * coagMult * clamp(0.45 + 0.55 * bpFactor, 0.2, 1.25) * bleedScale * 100) / 100;

  const coldCerebralMult = coreTempC < 32.5 ? clamp(1 - (32.5 - coreTempC) * 0.14, 0.35, 1.0) : 1.0;
  const poisonDo2Mult = 1 - clamp((med.hypoxiaPoisonLoad || 0) * 0.58, 0, 0.72);
  const cerebralDO2Pct = med.consciousness === 'dead'
    ? 0
    : (traits.bloodless && traits.nonBreathing)
      ? 100
      : Math.round(clamp((mapMmHg / 93) * (spO2Pct / 98) * (0.35 + 0.65 * bloodFrac) * coldCerebralMult * poisonDo2Mult * 100, 0, 120));

  med.vitals = {
    hrBpm: Math.round(hrBpm),
    sbpMmHg: Math.round(sbpMmHg),
    dbpMmHg: Math.round(dbpMmHg),
    mapMmHg,
    spO2Pct,
    coreTempC: Math.round(coreTempC * 10) / 10,
    bleedRateMlSec,
    burnFluidLossMlSec: med.consciousness === 'dead' ? 0 : Math.round(rawBurn * 100) / 100,
    burnTbsaPct: Math.min(95, Math.round(burnTbsaPct * 10) / 10),
    shockClass,
    cerebralDO2Pct
  };
  return med.vitals;
}

export function applyWoundSpecToCombatant(combatant, spec, rawRoll = null, rng = Math.random, clockSec = 0, rawKdRoll = null, applyOpts = null) {
  if (!combatant || !spec) return null;
  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  const med = combatant.medical;
  const traits = resolveCombatantPhysiologyTraits(combatant);
  const cwBonuses = computeCombatantCyberwareBonuses(combatant);
  if (spec.shieldDrainKj > 0 && combatant.energyShield?.enabled && combatant.energyShield.capacityKj > 0) {
    interceptEnergyShield({
      shield: combatant.energyShield,
      incomingKj: spec.shieldDrainKj,
      empYieldKj: spec.damageTags?.includes('emp') ? 2.5 : 0,
      damageKind: spec.damageTags?.includes('emp') ? 'emp' : 'kinetic',
      applyToState: true
    });
  }
  if ((spec.empDisruptSec || 0) > 0 && (cwBonuses.installed || []).length > 0) {
    med.empDisruptedSec = Math.max(med.empDisruptedSec || 0, spec.empDisruptSec);
  }
  const usedLuck = Boolean(applyOpts?.useLuck) && (Number(combatant.luckPoints) || 0) > 0;
  if (usedLuck) {
    combatant.luckPoints = Math.max(0, Math.round(combatant.luckPoints) - 1);
  }
  const incomingTags = new Set([
    ...(Array.isArray(spec.damageTags) ? spec.damageTags : []),
    ...(Array.isArray(applyOpts?.damageTags) ? applyOpts.damageTags : [])
  ]);
  if ((spec.burnTbsaPct || 0) > 0 || /burn|flame|fire|laser|plasma/i.test(String(spec.label || ''))) {
    incomingTags.add('fire');
  }
  if (/emp|ion/i.test(String(spec.label || ''))) {
    incomingTags.add('emp');
  }
  const matchedWeaknesses = (traits.weaknesses || []).filter((wk) => incomingTags.has(wk));
  const weakHit = matchedWeaknesses.length > 0;
  let effSpec = usedLuck
    ? Object.assign({}, spec, {
        incapPct: Math.max(1, Math.round((spec.incapPct || 0) * 0.5)),
        unconsciousPct: Math.max(0, Math.round((spec.unconsciousPct || 0) * 0.4)),
        knockdownPct: Math.max(0, Math.round((spec.knockdownPct || 0) * 0.5)),
        lethalCns: false,
        bleedExtremityMlSec: Math.round((spec.bleedExtremityMlSec || 0) * 0.55 * 100) / 100,
        bleedPackableMlSec: Math.round((spec.bleedPackableMlSec || 0) * 0.55 * 100) / 100,
        bleedInternalMlSec: Math.round((spec.bleedInternalMlSec || 0) * 0.50 * 100) / 100,
        painAdd: Math.round((spec.painAdd || 0) * 0.55),
        flags: [...(spec.flags || []), 'Luck / Grit Graze (-1 Luck)']
      })
    : Object.assign({}, spec, { flags: [...(spec.flags || [])] });

  if (weakHit) {
    effSpec.incapPct = Math.min(99, Math.round((effSpec.incapPct || 0) * 1.45 + 22));
    effSpec.unconsciousPct = Math.min(99, Math.round((effSpec.unconsciousPct || 0) * 1.4 + 18));
    effSpec.knockdownPct = Math.min(99, Math.round((effSpec.knockdownPct || 0) + 18));
    effSpec.bleedExtremityMlSec = Math.round((effSpec.bleedExtremityMlSec || 0) * 1.5 * 100) / 100;
    effSpec.bleedPackableMlSec = Math.round((effSpec.bleedPackableMlSec || 0) * 1.5 * 100) / 100;
    effSpec.bleedInternalMlSec = Math.round((effSpec.bleedInternalMlSec || 0) * 1.5 * 100) / 100;
    effSpec.painAdd = Math.min(95, Math.round((effSpec.painAdd || 0) * 1.35 + 10));
    effSpec.flags.push(`WEAKNESS VULNERABLE (${matchedWeaknesses.join(', ').toUpperCase()})`);
    if (traits.regenPerHour > 0) {
      med.regenSuppressedSec = Math.max(med.regenSuppressedSec || 0, 120);
      effSpec.flags.push('Regeneration Suppressed (120s)');
    }
  }
  if (traits.bloodless) {
    effSpec.bleedExtremityMlSec = 0;
    effSpec.bleedPackableMlSec = 0;
    effSpec.bleedInternalMlSec = 0;
    effSpec.burnFluidLossMlSec = 0;
    effSpec.totalBleedMlSec = 0;
    effSpec.criticalTimeSec = null;
    effSpec.flags.push('Bloodless Physiology');
  }
  if (traits.painless) {
    effSpec.painAdd = 0;
  }

  // Cumulative shock escalation: prior wounds, pain, concussion & blood loss reduce shock tolerance on repeated hits
  const isMeaningfulHit = (effSpec.incapPct || 0) >= 6 || (effSpec.painAdd || 0) >= 6 || (effSpec.concussionAdd || 0) >= 10 || (effSpec.knockdownPct || 0) >= 15;
  let cumulIncapAdd = 0;
  let cumulUnconAdd = 0;
  let cumulKdAdd = 0;
  if (isMeaningfulHit && (med.wounds.length > 0 || med.painLoad > 0 || med.concussionLoad > 0 || med.bloodLossMl > 0)) {
    const fCaps = computeFatigueCapabilities(med.fatigue);
    const prePainEff = (med.painLoad || 0) * (fCaps?.painMaskMult ?? 1.0);
    const preConc = med.concussionLoad || 0;
    const preLossFrac = clamp((med.bloodLossMl || 0) / Math.max(1000, med.bloodVolumeMaxMl || 5460), 0, 1);
    cumulIncapAdd = Math.round(clamp(
      prePainEff * 0.36 + preConc * 0.42 + preLossFrac * 70 + Math.min(20, med.wounds.length * 4),
      0,
      48
    ));
    cumulUnconAdd = Math.round(clamp(
      preConc * 0.45 + preLossFrac * 55 + Math.max(0, prePainEff - 30) * 0.25,
      0,
      42
    ));
    cumulKdAdd = Math.round(clamp(
      prePainEff * 0.22 + preConc * 0.28 + preLossFrac * 45 + Math.min(15, med.wounds.length * 3),
      0,
      30
    ));
  }
  const mookKoEligible = Boolean(combatant.isMook) && !usedLuck && ((effSpec.incapPct || 0) >= 12 || (effSpec.painAdd || 0) >= 10 || ((effSpec.bleedExtremityMlSec || 0) + (effSpec.bleedPackableMlSec || 0) + (effSpec.bleedInternalMlSec || 0)) >= 0.4);
  const mookBoost = mookKoEligible ? 45 : 0;
  const effectiveIncapPct = Math.round(clamp((effSpec.incapPct || 0) + cumulIncapAdd + mookBoost, 1, 99));
  const effectiveUnconPct = Math.min(effectiveIncapPct, Math.round(clamp((effSpec.unconsciousPct || 0) + cumulUnconAdd + (mookKoEligible ? 35 : 0), 0, 99)));
  const alreadyProne = (combatant.posture || 'Standing') === 'Prone';
  const effectiveKdPct = alreadyProne ? 0 : Math.round(clamp((effSpec.knockdownPct || 0) + cumulKdAdd + (mookKoEligible ? 25 : 0), 0, 99));
  const rollSpec = (cumulIncapAdd > 0 || cumulUnconAdd > 0 || mookKoEligible || usedLuck)
    ? Object.assign({}, effSpec, { incapPct: effectiveIncapPct, unconsciousPct: effectiveUnconPct })
    : effSpec;

  let res = resolveIncapacitationRoll(rollSpec, rawRoll, rng);
  if (traits.stunImmune && res && res.outcome === 'stunned') {
    res = Object.assign({}, res, {
      outcome: 'conscious',
      label: 'Stun Immune (Unflinching)',
      stunSec: 0
    });
  } else if (mookKoEligible && res && res.outcome === 'stunned') {
    res = Object.assign({}, res, {
      outcome: 'unconscious',
      label: 'Mook / Minion Knocked Out (Out of Fight)',
      stunSec: 0
    });
  } else if (usedLuck && res && (res.outcome === 'dead' || res.outcome === 'unconscious')) {
    res = Object.assign({}, res, {
      outcome: 'conscious',
      label: 'Flesh Wound — Saved by Luck/Grit (-1 ★)',
      stunSec: 0,
      savedByLuck: true
    });
  }
  const hasCustomKd = Number.isFinite(rawKdRoll) && rawKdRoll >= 1 && rawKdRoll <= 100;
  const kdRoll = hasCustomKd ? Math.round(rawKdRoll) : (Math.floor(rng() * 100) + 1);
  const forcedDrop = Boolean(res && ['unconscious', 'dead', 'impaired_spine', 'impaired_leg'].includes(res.outcome));
  const knockedDown = !alreadyProne && (forcedDrop || (effectiveKdPct > 0 && kdRoll <= effectiveKdPct));
  if (res) {
    res.baseIncapPct = spec.incapPct || 0;
    res.effectiveIncapPct = effectiveIncapPct;
    res.effectiveUnconPct = effectiveUnconPct;
    res.cumulIncapAdd = cumulIncapAdd;
    res.kdRoll = kdRoll;
    res.kdAuto = !hasCustomKd;
    res.kdTargetPct = effectiveKdPct;
    res.knockedDown = knockedDown;
    res.usedLuck = usedLuck;
    res.mookKo = Boolean(mookKoEligible && res.outcome !== 'conscious');
  }
  const amputationRolls = [];
  const candidates = Array.isArray(effSpec.limbAmputations) ? effSpec.limbAmputations : [];
  let extraStumpBleed = 0;
  let severedAny = false;
  const severedLimbKeys = [];

  candidates.forEach((cand) => {
    if (!cand?.limbKey || med.amputatedLimbs.includes(cand.limbKey)) return;
    const ampRoll = Math.floor(rng() * 100) + 1;
    const severed = ampRoll <= cand.riskPct;
    amputationRolls.push({
      limbKey: cand.limbKey,
      limbLabel: cand.limbLabel || getLimbLabel(cand.limbKey),
      roll: ampRoll,
      riskPct: cand.riskPct,
      severed,
      mechanism: cand.mechanism || 'ballistic'
    });
    if (severed) {
      med.amputatedLimbs.push(cand.limbKey);
      severedLimbKeys.push(cand.limbKey);
      severedAny = true;
      extraStumpBleed = Math.max(extraStumpBleed, cand.stumpBleedMlSec || 18);
    }
  });
  if (res) res.amputationRolls = amputationRolls;

  const woundFlags = [...new Set([...(effSpec.flags || [])])];
  if (knockedDown) {
    woundFlags.push('Knocked Down (Prone)');
  }
  if (res?.mookKo) {
    woundFlags.push('Mook Fast KO');
  }
  amputationRolls.forEach((ar) => {
    if (ar.severed) {
      woundFlags.push(`AMPUTATED: ${ar.limbLabel} (Roll ${ar.roll} <= ${ar.riskPct}%)`);
    }
  });

  const bleedCyberMult = cwBonuses.subdermalBleedMult * cwBonuses.bioBleedMult;
  const wExtBleed = Math.round((severedAny ? Math.max(effSpec.bleedExtremityMlSec || 0, extraStumpBleed) : (effSpec.bleedExtremityMlSec || 0)) * bleedCyberMult * 100) / 100;
  const wPackBleed = Math.round((effSpec.bleedPackableMlSec || 0) * bleedCyberMult * 100) / 100;
  const wTotalBleed = Math.round((wExtBleed + wPackBleed + (effSpec.bleedInternalMlSec || 0) + (effSpec.burnFluidLossMlSec || 0)) * 100) / 100;
  const wPainAdd = traits.painless ? 0 : Math.round(((effSpec.painAdd || 0) + (severedAny ? 26 : 0)) * cwBonuses.painMaskMult);
  let wCritSec = effSpec.criticalTimeSec;
  if (severedAny) {
    wCritSec = Number.isFinite(wCritSec) ? Math.min(wCritSec, 150) : 150;
  }
  if (!traits.bloodless && wTotalBleed >= 0.3) {
    med.survival = normalizeSurvivalState(med.survival);
    med.survival.bloodstained = true;
    med.survival.hygienePct = Math.max(0, Math.round((med.survival.hygienePct ?? 90) - clamp(12 + wTotalBleed * 4, 12, 36)));
  }

  med.wounds.push({
    id: effSpec.id,
    label: effSpec.label,
    hitZone: effSpec.hitZone,
    hitLimb: effSpec.hitLimb || null,
    severedLimbs: severedLimbKeys,
    amputationRolls,
    flags: woundFlags,
    appliedAtClockSec: clockSec,
    bleedExtremityMlSec: wExtBleed,
    bleedPackableMlSec: wPackBleed,
    bleedInternalMlSec: effSpec.bleedInternalMlSec,
    burnFluidLossMlSec: effSpec.burnFluidLossMlSec || 0,
    burnTbsaPct: effSpec.burnTbsaPct || 0,
    totalBleedMlSec: wTotalBleed,
    pneumoAdd: effSpec.pneumoAdd || 0,
    cardiacAdd: effSpec.cardiacAdd || 0,
    concussionAdd: effSpec.concussionAdd || 0,
    painAdd: wPainAdd,
    paralyzed: Boolean(effSpec.paralyzed),
    legsDisabled: Boolean(effSpec.legsDisabled),
    armsDisabled: Boolean(effSpec.armsDisabled),
    criticalTimeSec: wCritSec,
    criticalTimeLabel: Number.isFinite(wCritSec) ? formatMedDuration(wCritSec) : effSpec.criticalTimeLabel,
    criticalRemainingSec: Number.isFinite(wCritSec) ? wCritSec : null,
    extendedBy: {},
    stabilizationNote: severedAny ? 'Immediate tourniquet + surgical stump closure' : effSpec.stabilizationNote,
    healingLabel: severedAny ? '90–180 days (Permanent Limb Loss)' : effSpec.healingLabel,
    survivalRates: effSpec.survivalRates || { untreatedPct: 99, firstAidPct: 99, aidStationPct: 99, hospitalPct: 99 },
    bleedLabel: severedAny ? 'Severe (Arterial)' : (effSpec.bleedLabel || 'Minimal'),
    incapacitationTitle: severedAny ? 'Traumatic Amputation' : (effSpec.incapacitationTitle || 'Trauma'),
    stoppedBy: effSpec.stoppedBy || null,
    armorResult: effSpec.armorResult || null,
    coverResults: effSpec.coverResults || [],
    totalDepthCm: effSpec.totalDepthCm || 0,
    penetrationCm: effSpec.penetrationCm || 0,
    exited: Boolean(effSpec.exited),
    exitVelocityMs: effSpec.exitVelocityMs || 0,
    totalEnergyDepositedJ: effSpec.totalEnergyDepositedJ || 0,
    exitEnergyJ: effSpec.exitEnergyJ || 0,
    totalCrushCm3: effSpec.totalCrushCm3 || 0,
    maxTempCavityCm: effSpec.maxTempCavityCm || 0,
    blastKpa: effSpec.blastKpa || null,
    layers: Array.isArray(effSpec.layers) ? effSpec.layers : [],
    layerResults: Array.isArray(effSpec.layerResults) ? effSpec.layerResults : [],
    profile: Array.isArray(effSpec.profile) ? effSpec.profile : [],
    rollResult: res
  });
  const addedWound = med.wounds[med.wounds.length - 1];
  Object.entries(med.treatments || {}).forEach(([trKey, isOn]) => {
    if (isOn) applyTreatmentExtensionToWound(addedWound, trKey, true);
  });

  med.painLoad = traits.painless ? 0 : clamp(med.painLoad + wPainAdd, 0, 100);
  med.concussionLoad = traits.stunImmune ? clamp(med.concussionLoad + spec.concussionAdd * 0.25, 0, 100) : clamp(med.concussionLoad + spec.concussionAdd, 0, 100);
  med.pneumoSeverity = traits.nonBreathing ? 0 : clamp(med.pneumoSeverity + spec.pneumoAdd, 0, 0.95);
  med.cardiacDamage = traits.bloodless ? 0 : clamp(Math.max(med.cardiacDamage, spec.cardiacAdd), 0, 0.98);
  if (spec.paralyzed) med.paralyzed = true;
  if (spec.legsDisabled) med.legsDisabled = true;
  if (spec.armsDisabled) med.armsDisabled = true;

  const limbStats = getLostLimbStats(combatant);
  if (!limbStats.isAnimal) {
    if (limbStats.lostArms.length > 0) med.armsDisabled = true;
    if (limbStats.lostLegs.length > 0) med.legsDisabled = true;
  } else {
    if (limbStats.lostLegs.length >= 2) med.legsDisabled = true;
    else if (limbStats.lostLegs.length === 1 && combatant.posture === 'Reared') combatant.posture = 'Standing';
  }

  med.lastRollSummary = res;
  if (med.consciousness !== 'dead' && (wPainAdd > 0 || wTotalBleed > 0 || spec.concussionAdd > 0 || res.outcome !== 'conscious')) {
    triggerAdrenalineOnState(med, clamp((wPainAdd || 0) * 0.8 + 18, 16, 65), 96);
  }

  if (med.consciousness !== 'dead') {
    if (res.outcome === 'dead') {
      med.consciousness = 'dead';
      med.stunRemainingSec = 0;
      combatant.posture = 'Prone';
      combatant.actionQueue = [];
    } else if (res.outcome === 'unconscious') {
      med.consciousness = 'unconscious';
      med.stunRemainingSec = 0;
      combatant.posture = 'Prone';
      combatant.actionQueue = [];
    } else if (res.stunSec > 0 && med.consciousness !== 'unconscious') {
      med.consciousness = 'stunned';
      med.stunRemainingSec = Math.max(med.stunRemainingSec, res.stunSec);
    }
  }

  if (med.legsDisabled || med.paralyzed || knockedDown) {
    if (combatant.posture !== 'Prone') {
      combatant.posture = 'Prone';
      if (res) res.postureDropped = true;
    }
    if (knockedDown) {
      combatant.aimState = null;
      combatant.meleePrep = null;
    }
  }

  recomputeVitalsSnapshot(med);
  return { spec, rollResult: res };
}

function syncSingleActiveBurn(combatant, ab, clockSec = 0) {
  const med = combatant.medical;
  const term = evaluateBurnTerminal({
    hitZone: ab.hitZone || 'Thorax (Center Mass)',
    target: combatant,
    heatFluxKwM2: ab.heatFluxKwM2 || 75,
    exposureSec: Math.max(0.1, ab.elapsedSec || 0.1),
    coverageMode: ab.coverageMode || 'region',
    customTbsaPct: ab.customTbsaPct,
    bodyArmorId: ab.bodyArmorId || combatant.bodyArmor || 'none',
    helmetId: ab.helmetId || combatant.helmet || 'none',
    airwayExposed: Boolean(ab.airwayExposed)
  });
  if (!term) return;

  ab.lastDegree = term.burnDegree || 0;
  ab.netDoseKjM2 = term.netDoseKjM2 || 0;
  ab.burnTbsaPct = term.burnTbsaPct || term.exposedTbsaPct || 0;
  ab.burnAreaCm2 = term.burnAreaCm2 || 0;
  ab.lastEffFluxKwM2 = term.heatFluxKwM2 || ab.heatFluxKwM2;

  if (term.burnDegree <= 0) return;

  const spec = buildWoundSpecFromOutcome({
    hitZone: ab.hitZone || 'Thorax (Center Mass)',
    terminal: term,
    label: (ab.label || 'Active Fire') + ' (' + term.burnDegree + '°)'
  });
  if (!spec) return;

  let w = med.wounds.find((x) => x.id === ab.woundId);
  if (!w) {
    w = {
      id: ab.woundId,
      label: spec.label,
      hitZone: spec.hitZone,
      flags: spec.flags,
      appliedAtClockSec: clockSec,
      bleedExtremityMlSec: 0,
      bleedPackableMlSec: 0,
      bleedInternalMlSec: 0,
      burnFluidLossMlSec: spec.burnFluidLossMlSec || 0,
      burnTbsaPct: spec.burnTbsaPct || 0,
      totalBleedMlSec: spec.totalBleedMlSec || 0,
      pneumoAdd: spec.pneumoAdd || 0,
      cardiacAdd: 0,
      concussionAdd: 0,
      painAdd: spec.painAdd || 0,
      paralyzed: false,
      legsDisabled: Boolean(spec.legsDisabled),
      armsDisabled: Boolean(spec.armsDisabled),
      criticalTimeSec: spec.criticalTimeSec,
      criticalTimeLabel: spec.criticalTimeLabel,
      criticalRemainingSec: Number.isFinite(spec.criticalTimeSec) ? spec.criticalTimeSec : null,
      extendedBy: {},
      stabilizationNote: spec.stabilizationNote,
      healingLabel: spec.healingLabel,
      survivalRates: spec.survivalRates || { untreatedPct: 99, firstAidPct: 99, aidStationPct: 99, hospitalPct: 99 },
      bleedLabel: spec.bleedLabel || 'None',
      incapacitationTitle: spec.incapacitationTitle || 'Thermal Burn',
      stoppedBy: spec.stoppedBy || null,
      armorResult: spec.armorResult || null,
      coverResults: [],
      totalDepthCm: spec.totalDepthCm || 0,
      penetrationCm: spec.penetrationCm || 0,
      exited: false,
      exitVelocityMs: 0,
      totalEnergyDepositedJ: spec.totalEnergyDepositedJ || 0,
      exitEnergyJ: 0,
      totalCrushCm3: spec.totalCrushCm3 || 0,
      maxTempCavityCm: 0,
      blastKpa: null,
      layers: Array.isArray(spec.layers) ? spec.layers : [],
      layerResults: Array.isArray(spec.layerResults) ? spec.layerResults : [],
      profile: Array.isArray(spec.profile) ? spec.profile : [],
      rollResult: null
    };
    med.wounds.push(w);
    Object.entries(med.treatments || {}).forEach(([trKey, isOn]) => {
      if (isOn) applyTreatmentExtensionToWound(w, trKey, true);
    });
    med.painLoad = clamp(med.painLoad + spec.painAdd, 0, 100);
    med.pneumoSeverity = clamp(med.pneumoSeverity + spec.pneumoAdd, 0, 0.95);
  } else {
    const dPain = Math.max(0, (spec.painAdd || 0) - (w.painAdd || 0));
    const dPneumo = Math.max(0, (spec.pneumoAdd || 0) - (w.pneumoAdd || 0));
    med.painLoad = clamp(med.painLoad + dPain, 0, 100);
    med.pneumoSeverity = clamp(med.pneumoSeverity + dPneumo, 0, 0.95);

    if (w.criticalTimeSec === null && Number.isFinite(spec.criticalTimeSec)) {
      w.criticalTimeSec = spec.criticalTimeSec;
      w.criticalRemainingSec = spec.criticalTimeSec;
      Object.entries(med.treatments || {}).forEach(([trKey, isOn]) => {
        if (isOn) applyTreatmentExtensionToWound(w, trKey, true);
      });
    } else if (Number.isFinite(w.criticalTimeSec) && Number.isFinite(spec.criticalTimeSec)) {
      const ratio = spec.criticalTimeSec / Math.max(1, w.criticalTimeSec);
      w.criticalTimeSec = spec.criticalTimeSec;
      if (ratio < 1 && Number.isFinite(w.criticalRemainingSec)) {
        w.criticalRemainingSec = Math.max(1, Math.round(w.criticalRemainingSec * ratio));
      }
    }

    Object.assign(w, {
      label: spec.label,
      flags: spec.flags,
      burnFluidLossMlSec: spec.burnFluidLossMlSec || 0,
      burnTbsaPct: spec.burnTbsaPct || 0,
      totalBleedMlSec: spec.totalBleedMlSec || 0,
      pneumoAdd: spec.pneumoAdd || 0,
      painAdd: spec.painAdd || 0,
      legsDisabled: Boolean(spec.legsDisabled),
      armsDisabled: Boolean(spec.armsDisabled),
      criticalTimeLabel: spec.criticalTimeLabel,
      stabilizationNote: spec.stabilizationNote,
      healingLabel: spec.healingLabel,
      survivalRates: spec.survivalRates || w.survivalRates,
      bleedLabel: spec.bleedLabel || w.bleedLabel,
      incapacitationTitle: spec.incapacitationTitle || w.incapacitationTitle,
      armorResult: spec.armorResult || w.armorResult,
      totalDepthCm: spec.totalDepthCm || w.totalDepthCm,
      penetrationCm: spec.penetrationCm || 0,
      totalEnergyDepositedJ: spec.totalEnergyDepositedJ || 0,
      totalCrushCm3: spec.totalCrushCm3 || 0,
      layerResults: Array.isArray(spec.layerResults) ? spec.layerResults : [],
      profile: Array.isArray(spec.profile) ? spec.profile : []
    });
  }

  if (spec.legsDisabled) {
    med.legsDisabled = true;
    combatant.posture = 'Prone';
  }
  if (spec.armsDisabled) med.armsDisabled = true;

  if (med.consciousness !== 'dead' && term.burnDegree > (ab.rolledAtDegree || 0)) {
    const r = ab.resistRoll || 75;
    if (r <= spec.incapPct) {
      const res = resolveIncapacitationRoll(spec, r);
      w.rollResult = res;
      med.lastRollSummary = res;
      ab.rolledAtDegree = term.burnDegree;
      if (res.outcome === 'dead') {
        med.consciousness = 'dead';
        med.stunRemainingSec = 0;
        combatant.posture = 'Prone';
        combatant.actionQueue = [];
      } else if (res.outcome === 'unconscious') {
        med.consciousness = 'unconscious';
        med.stunRemainingSec = 0;
        combatant.posture = 'Prone';
        combatant.actionQueue = [];
      } else if (res.stunSec > 0 && med.consciousness !== 'unconscious') {
        med.consciousness = 'stunned';
        med.stunRemainingSec = Math.max(med.stunRemainingSec, res.stunSec);
      }
    }
  }
}

export function startActiveBurnOnCombatant(combatant, config = {}, clockSec = 0) {
  if (!combatant) return null;
  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  const med = combatant.medical;
  if (med.consciousness === 'dead') return null;

  if (config.sourceId) {
    const existing = med.activeBurns.find((b) => b.sourceId === config.sourceId);
    if (existing) {
      if (Number.isFinite(config.heatFluxKwM2)) existing.heatFluxKwM2 = config.heatFluxKwM2;
      if (config.maxDurationSec === null || Number.isFinite(config.maxDurationSec)) {
        existing.maxDurationSec = config.maxDurationSec;
      }
      return existing;
    }
  }

  const initElapsed = Number.isFinite(config.initialElapsedSec) ? Math.max(0, config.initialElapsedSec) : 0;
  const ab = {
    id: config.id || 'burn_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    label: config.label || 'Open Flame / Burning',
    sourceId: config.sourceId || null,
    sourceKind: config.sourceKind || 'direct',
    hitZone: config.hitZone || 'Thorax (Center Mass)',
    aspect: config.aspect || 'front',
    coverageMode: config.coverageMode || 'region',
    customTbsaPct: Number.isFinite(config.customTbsaPct) ? config.customTbsaPct : null,
    heatFluxKwM2: Number.isFinite(config.heatFluxKwM2) ? Math.max(5, config.heatFluxKwM2) : 75,
    elapsedSec: initElapsed,
    maxDurationSec: Number.isFinite(config.maxDurationSec) ? Math.max(0.1, config.maxDurationSec) : null,
    bodyArmorId: config.bodyArmorId || combatant.bodyArmor || 'none',
    helmetId: config.helmetId || combatant.helmet || 'none',
    airwayExposed: Boolean(config.airwayExposed),
    woundId: 'wnd_burn_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    lastDegree: 0,
    netDoseKjM2: 0,
    burnTbsaPct: 0,
    burnAreaCm2: 0,
    lastEffFluxKwM2: config.heatFluxKwM2 || 75,
    resistRoll: Number.isFinite(config.d100Roll) ? clamp(Math.round(config.d100Roll), 1, 100) : (Math.floor(Math.random() * 100) + 1),
    rolledAtDegree: 0
  };
  med.activeBurns.push(ab);
  syncSingleActiveBurn(combatant, ab, clockSec);
  recomputeVitalsSnapshot(med);
  return ab;
}

export function stopActiveBurnOnCombatant(combatant, burnIdOrSourceId = null) {
  if (!combatant) return 0;
  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  const med = combatant.medical;
  const before = med.activeBurns.length;
  if (before === 0) return 0;

  if (!burnIdOrSourceId) {
    med.activeBurns = [];
  } else {
    med.activeBurns = med.activeBurns.filter((b) => b.id !== burnIdOrSourceId && b.sourceId !== burnIdOrSourceId);
  }
  recomputeVitalsSnapshot(med);
  return before - med.activeBurns.length;
}

/**
 * Step continuous hemorrhage, active thermal burns, pneumothorax progression, IV resuscitation,
 * shock/hypoxia thresholds, and stun countdowns over `dtSec` (sub-stepped at <= 0.5 s for stability).
 */
export function stepCombatantPhysiology(combatant, dtSec, clockSec = 0, activityCtx = null) {
  if (!combatant || dtSec <= 0) return;
  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  const med = combatant.medical;
  if (med.consciousness === 'dead') return;
  const f = normalizeFatigueState(med.fatigue);
  const isAtBaselineFatigue =
    f.aerobicFatiguePct <= 0.01 &&
    f.anaerobicReservePct >= 99.99 &&
    f.oxygenDebtPct <= 0.01 &&
    f.adrenalinePct <= 0.01 &&
    f.adrenalineCrashPct <= 0.01;
  const hasFatigueWork = !isAtBaselineFatigue || Boolean(activityCtx?.moving) || Boolean(activityCtx?.currentAction);
  const hasTimedConditions = Array.isArray(med.conditions) && med.conditions.some((c) => !c.isChronic);
  const hasSuppression = (med.suppressionPct || 0) > 0;
  const traits = resolveCombatantPhysiologyTraits(combatant);
  const hasRegenWork = (traits.regenPerHour || 0) > 0 && (med.wounds.length > 0 || med.bloodLossMl > 0 || med.painLoad > 0 || med.concussionLoad > 0 || med.pneumoSeverity > 0);
  const hasCooldownTimers = (med.empDisruptedSec || 0) > 0 || (med.regenSuppressedSec || 0) > 0 || Boolean(combatant.energyShield?.enabled && combatant.energyShield.currentKj < combatant.energyShield.capacityKj);
  if (
    med.wounds.length === 0 &&
    med.activeBurns.length === 0 &&
    med.bloodLossMl <= 0 &&
    med.painLoad <= 0 &&
    med.concussionLoad <= 0 &&
    !med.treatments.ivResuscitation &&
    !hasFatigueWork &&
    !hasTimedConditions &&
    !hasSuppression &&
    !hasRegenWork &&
    !hasCooldownTimers
  ) {
    return;
  }
  if ((med.empDisruptedSec || 0) > 0) med.empDisruptedSec = Math.max(0, med.empDisruptedSec - dtSec);
  if ((med.regenSuppressedSec || 0) > 0) med.regenSuppressedSec = Math.max(0, med.regenSuppressedSec - dtSec);
  if (combatant.energyShield?.enabled) stepEnergyShield(combatant.energyShield, dtSec);
  if (hasSuppression) {
    stepCombatantSuppression(combatant, dtSec);
  }

  const spSpec = getSpeciesSpec(combatant);
  const carriedKg = Number.isFinite(activityCtx?.carriedKg)
    ? activityCtx.carriedKg
    : computeCombatantInventorySummary(combatant, activityCtx?.db || null).totalCarriedKg;
  const encumbrance = computeEncumbranceProfile({
    strength: clamp(Number.isFinite(combatant.strength) ? combatant.strength : (spSpec.defaultStrength ?? 5), 1, 10),
    massKg: combatant.massKg ?? spSpec.defaultMassKg,
    carriedKg,
    isAnimal: spSpec.isAnimal
  });

  let rem = dtSec;
  while (rem > 1e-5) {
    const h = Math.min(0.5, rem);
    rem -= h;

    const lossFracStep = med.bloodLossMl / Math.max(1000, med.bloodVolumeMaxMl);
    stepFatigueAndAdrenaline({
      combatant,
      med,
      dtSec: h,
      spSpec,
      encumbrance,
      spO2Pct: med.vitals?.spO2Pct ?? 98,
      lossFrac: lossFracStep,
      activityCtx
    });

    // Advance ongoing thermal burns over h seconds
    if (med.activeBurns.length > 0) {
      let anyFinished = false;
      med.activeBurns.forEach((ab) => {
        const cap = Number.isFinite(ab.maxDurationSec) ? ab.maxDurationSec : Infinity;
        const dt = Math.min(h, Math.max(0, cap - ab.elapsedSec));
        ab.elapsedSec = Math.round((ab.elapsedSec + dt) * 1000) / 1000;
        syncSingleActiveBurn(combatant, ab, clockSec);
        if (Number.isFinite(cap) && ab.elapsedSec >= cap - 1e-4) {
          ab.finished = true;
          anyFinished = true;
        }
      });
      if (anyFinished) {
        med.activeBurns = med.activeBurns.filter((ab) => !ab.finished);
      }
      if (med.consciousness === 'dead') {
        recomputeVitalsSnapshot(med);
        break;
      }
    }

    const gsStep = getGameSettings();
    const careScale = gsStep?.medicalCareScale ?? 1.0;
    const deadScale = gsStep?.woundDeadliness ?? 1.0;
    const v = recomputeVitalsSnapshot(med);
    const ivQ = med.treatments.ivResuscitation ? clamp(Number.isFinite(med.treatmentQuality?.ivResuscitation) ? med.treatmentQuality.ivResuscitation : 1.0, 0.35, 1.0) : 0;
    const ivRate = (med.treatments.ivResuscitation ? 14.0 * ivQ : 0.0) * careScale;
    const netLoss = (v.bleedRateMlSec - ivRate) * h;
    med.bloodLossMl = clamp(med.bloodLossMl + netLoss, 0, med.bloodVolumeMaxMl);

    // Mild self-limiting clot decay on minor non-arterial bleeds (< 1.5 mL/s)
    if (v.bleedRateMlSec > 0 && v.bleedRateMlSec < 1.5 * careScale) {
      med.wounds.forEach((w) => {
        w.bleedExtremityMlSec *= Math.exp(-0.004 * h * careScale);
        w.bleedPackableMlSec *= Math.exp(-0.004 * h * careScale);
      });
    }

    // Untreated tension pneumothorax worsens slowly over minutes
    if (med.pneumoSeverity > 0.15 && !med.treatments.chestSeal) {
      med.pneumoSeverity = clamp(med.pneumoSeverity + 0.0025 * h * deadScale, 0, 0.96);
    }
    // Critical window countdowns per wound (paused/slowed if relevant stabilization care is active)
    med.wounds.forEach((w) => {
      if (!Number.isFinite(w.criticalRemainingSec) || w.criticalRemainingSec <= 0) return;
      if (med.treatments.stasisBag) return;
      const isExtremityOnly = (w.bleedExtremityMlSec || 0) > 0 && (w.bleedPackableMlSec || 0) === 0 && (w.bleedInternalMlSec || 0) === 0;
      const isPneumoOnly = (w.pneumoAdd || 0) > 0 && (w.bleedInternalMlSec || 0) <= 3.5;
      if (isExtremityOnly && med.treatments.tourniquet) return;
      if (isPneumoOnly && med.treatments.chestSeal) return;
      let rate = 1.0;
      if (med.treatments.ivResuscitation) rate *= clamp(0.45 / careScale, 0.15, 0.85);
      if (med.treatments.hemostaticPacking && (w.bleedPackableMlSec || 0) > 0) rate *= clamp(0.45 / careScale, 0.15, 0.85);
      if (med.treatments.naniteGel) rate *= 0.28;
      w.criticalRemainingSec = Math.max(0, w.criticalRemainingSec - h * rate);
    });
    if (med.painLoad > 0 && med.activeBurns.length === 0) {
      med.painLoad = Math.max(0, med.painLoad - 0.12 * h * careScale);
    }
    if (med.concussionLoad > 0) {
      med.concussionLoad = Math.max(0, med.concussionLoad - 0.08 * h * careScale);
    }

    // Air drying + single-source thermoregulation shared with Campaign Survival
    const envTempC = Number.isFinite(activityCtx?.environment?.tempC) ? activityCtx.environment.tempC : 18;
    const envHumPct = Number.isFinite(activityCtx?.environment?.humidityPct) ? activityCtx.environment.humidityPct : 50;
    const envWindMs = Math.max(0, Number.isFinite(activityCtx?.environment?.windSpeedMs) ? activityCtx.environment.windSpeedMs : 3);
    const hasHeavyArmor = combatant?.bodyArmor && combatant.bodyArmor !== 'none';
    const actIntensity = activityCtx?.moving
      ? (activityCtx.movePace === 'sprint' ? 540 : activityCtx.movePace === 'tactical' ? 280 : 140)
      : (activityCtx?.currentAction ? 115 : 0);
    const combatClo = med.survival?.clothing === 'arctic_parka' ? 2.8 : med.survival?.clothing === 'winter_parka' ? 1.9 : (hasHeavyArmor ? 1.25 : 0.85);
    const combatVapor = hasHeavyArmor ? 0.42 : (med.survival?.clothing === 'arctic_parka' ? 0.45 : 0.85);
    stepThermalBalanceSec({
      med,
      dtSec: h,
      bodyMassKg: combatant?.massKg ?? spSpec.defaultMassKg ?? 78,
      envTempC,
      envHumidityPct: envHumPct,
      envWindMs,
      clothingClo: combatClo,
      vaporPerm: combatVapor,
      windShield: med.treatments.thermalBlanket ? 0.12 : 1.0,
      sunLoad: envTempC >= 26 ? 0.65 : 0.25,
      shelterHeatW: med.treatments.thermalBlanket ? 380 : 0,
      activityWatts: actIntensity,
      isCombatTick: true
    });

    if (med.consciousness === 'stunned') {
      med.stunRemainingSec = Math.max(0, med.stunRemainingSec - h);
      if (med.stunRemainingSec <= 0.001) {
        med.stunRemainingSec = 0;
        med.consciousness = 'conscious';
      }
    }

    const updated = recomputeVitalsSnapshot(med);
    const lossFrac = med.bloodLossMl / Math.max(1000, med.bloodVolumeMaxMl);
    const dehPct = med.survival?.dehydrationPct || 0;

    // Tissue regeneration (when not temporarily blocked by a weakness such as fire)
    if (traits.regenPerHour > 0 && (med.regenSuppressedSec || 0) <= 0 && med.consciousness !== 'dead') {
      const regenFrac = clamp((traits.regenPerHour / 100) * (h / 3600), 0, 0.25);
      const decayMult = Math.max(0, 1 - regenFrac * 3.0);
      med.bloodLossMl = Math.max(0, med.bloodLossMl - Math.max(0.2, med.bloodVolumeMaxMl * 0.2) * regenFrac);
      med.painLoad = Math.max(0, med.painLoad * decayMult);
      med.concussionLoad = Math.max(0, med.concussionLoad * decayMult);
      med.pneumoSeverity = Math.max(0, med.pneumoSeverity * decayMult);
      med.cardiacDamage = Math.max(0, med.cardiacDamage * (1 - regenFrac * 0.5));
      med.wounds.forEach((w) => {
        w.bleedExtremityMlSec = Math.max(0, (w.bleedExtremityMlSec || 0) * decayMult);
        w.bleedPackableMlSec = Math.max(0, (w.bleedPackableMlSec || 0) * decayMult);
        w.bleedInternalMlSec = Math.max(0, (w.bleedInternalMlSec || 0) * decayMult);
        w.burnFluidLossMlSec = Math.max(0, (w.burnFluidLossMlSec || 0) * decayMult);
        w.totalBleedMlSec = Math.round(((w.bleedExtremityMlSec || 0) + (w.bleedPackableMlSec || 0) + (w.bleedInternalMlSec || 0) + (w.burnFluidLossMlSec || 0)) * 100) / 100;
        if (Number.isFinite(w.criticalRemainingSec) && Number.isFinite(w.criticalTimeSec)) {
          w.criticalRemainingSec = Math.min(w.criticalTimeSec, w.criticalRemainingSec + w.criticalTimeSec * regenFrac * 2);
        }
      });
    }

    if (
      updated.cerebralDO2Pct < 52 ||
      (!traits.bloodless && updated.mapMmHg < 55) ||
      (!traits.nonBreathing && updated.spO2Pct < 75) ||
      (!traits.bloodless && !traits.nonBreathing && ((med.coreTempC || 37) < 30.5 || (med.coreTempC || 37) > 41.2)) ||
      (!traits.bloodless && dehPct >= 11.5)
    ) {
      if (med.consciousness !== 'unconscious') {
        med.consciousness = 'unconscious';
        med.stunRemainingSec = 0;
        combatant.posture = 'Prone';
        combatant.actionQueue = [];
      }
    }

    if (!traits.nonBreathing && (updated.cerebralDO2Pct < 35 || updated.mapMmHg < 35 || updated.spO2Pct < 55)) {
      med.anoxiaSec += h;
    } else {
      med.anoxiaSec = Math.max(0, med.anoxiaSec - h * 0.5);
    }

    const fatalLossThresh = clamp(0.52 / Math.pow(deadScale, 0.35), 0.34, 0.72);
    const fatalAnoxiaSec = clamp(180 / Math.pow(deadScale, 0.5), 60, 420);
    if (
      (!traits.bloodless && lossFrac >= fatalLossThresh) ||
      (!traits.bloodless && updated.mapMmHg <= 26) ||
      (!traits.nonBreathing && med.anoxiaSec >= fatalAnoxiaSec) ||
      (!traits.bloodless && dehPct >= 14.2) ||
      (!traits.bloodless && !traits.nonBreathing && (((med.coreTempC || 37) < 26.0 && !med.treatments.thermalBlanket) || (med.coreTempC || 37) >= 42.6))
    ) {
      med.consciousness = 'dead';
      med.stunRemainingSec = 0;
      combatant.posture = 'Prone';
      combatant.actionQueue = [];
      recomputeVitalsSnapshot(med);
      break;
    }
  }
  if (hasTimedConditions && med.consciousness !== 'dead') {
    const stepRes = stepConditionsOverHours(med.conditions, dtSec / 3600);
    med.conditions = stepRes.conditions;
    recomputeVitalsSnapshot(med);
  }
}

function computeTreatmentBonusSecForWound(w, treatmentKey) {
  if (!w || !Number.isFinite(w.criticalTimeSec)) return 0;
  const base = Math.max(15, w.criticalTimeSec);
  if (treatmentKey === 'tourniquet' && (w.bleedExtremityMlSec || 0) > 0) {
    return Math.round(Math.max(1500, base * 4.0));
  }
  if (treatmentKey === 'hemostaticPacking' && (w.bleedPackableMlSec || 0) > 0) {
    return Math.round(Math.max(480, base * 1.25));
  }
  if (treatmentKey === 'chestSeal' && (w.pneumoAdd || 0) > 0) {
    return Math.round(Math.max(900, base * 1.5));
  }
  if (treatmentKey === 'oxygen' && ((w.pneumoAdd || 0) > 0 || (w.concussionAdd || 0) > 15)) {
    return 180;
  }
  if (treatmentKey === 'ivResuscitation' && (w.totalBleedMlSec || 0) > 0.4) {
    return Math.round(Math.max(600, base * 1.25));
  }
  if (treatmentKey === 'naniteGel' && (w.totalBleedMlSec || 0) > 0.2) {
    return Math.round(Math.max(1200, base * 2.5));
  }
  if (treatmentKey === 'stasisBag') {
    return Math.round(Math.max(3600, base * 5.0));
  }
  return 0;
}

function applyTreatmentExtensionToWound(w, treatmentKey, active) {
  if (!w || !Number.isFinite(w.criticalRemainingSec)) return;
  if (!w.extendedBy || typeof w.extendedBy !== 'object') w.extendedBy = {};
  if (active) {
    if (w.extendedBy[treatmentKey]) return;
    const bonus = computeTreatmentBonusSecForWound(w, treatmentKey);
    if (bonus > 0) {
      w.extendedBy[treatmentKey] = bonus;
      w.criticalRemainingSec += bonus;
    }
  } else {
    const prevBonus = w.extendedBy[treatmentKey] || 0;
    if (prevBonus > 0) {
      w.criticalRemainingSec = Math.max(0, w.criticalRemainingSec - prevBonus);
      delete w.extendedBy[treatmentKey];
    }
  }
}

export function applyMedicalTreatment(combatant, treatmentKey, active = true, quality = 1.0) {
  if (!combatant || !treatmentKey) return;
  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  const med = combatant.medical;
  if (Object.prototype.hasOwnProperty.call(med.treatments, treatmentKey)) {
    const nextState = Boolean(active);
    med.treatments[treatmentKey] = nextState;
    if (!med.treatmentQuality || typeof med.treatmentQuality !== 'object') med.treatmentQuality = {};
    if (nextState) {
      med.treatmentQuality[treatmentKey] = clamp(Number.isFinite(Number(quality)) ? Number(quality) : 1.0, 0.35, 1.0);
    } else {
      delete med.treatmentQuality[treatmentKey];
    }
    if (nextState && treatmentKey === 'deconWash') {
      med.activeHazards = (med.activeHazards || []).filter((h) => h.kind !== 'chemical');
      med.radContaminated = false;
      med.wetnessPct = Math.max(med.wetnessPct || 0, 35);
      if (med.survival) {
        med.survival.bloodstained = false;
        med.survival.hygienePct = Math.max(med.survival.hygienePct ?? 90, 68);
      }
      med.conditions = removeConditionById(med.conditions, 'chem_ocular_irritation');
      (med.wounds || []).forEach((w) => { w.cleansed = true; w.infectionProgress = Math.max(0, (w.infectionProgress || 0) * 0.4); });
      const era = getMedicalEraSpec();
      if (era.rank >= 2) med.conditions = removeConditionById(med.conditions, 'wound_sepsis');
    } else if (nextState && treatmentKey === 'naniteGel') {
      med.conditions = removeConditionById(med.conditions, 'wound_sepsis');
      (med.wounds || []).forEach((w) => { w.cleansed = true; w.infectionProgress = 0; });
    } else if (nextState && treatmentKey === 'atropineOxime') {
      med.nerveToxLoad = Math.max(0, (med.nerveToxLoad || 0) * 0.15);
      med.pneumoSeverity = Math.max(0, (med.pneumoSeverity || 0) * 0.4);
      med.conditions = removeConditionById(med.conditions, 'nerve_poisoning');
    } else if (nextState && treatmentKey === 'cprDefib') {
      med.cardiacLoad = 0;
      med.anoxiaSec = Math.max(0, (med.anoxiaSec || 0) * 0.35);
      if (med.consciousness === 'unconscious' && (med.cardiacDamage || 0) < 0.55 && med.bloodLossMl < med.bloodVolumeMaxMl * 0.42) {
        med.consciousness = 'stunned';
        med.stunRemainingSec = 6.0;
      }
    }
    (med.wounds || []).forEach((w) => applyTreatmentExtensionToWound(w, treatmentKey, nextState));
    recomputeVitalsSnapshot(med);
  }
}

export function resetCombatantMedical(combatant) {
  if (!combatant) return;
  const keptConditions = normalizeConditionsList(combatant.medical?.conditions);
  const keptSanity = Number.isFinite(Number(combatant.medical?.sanityPct)) ? combatant.medical.sanityPct : 100;
  combatant.medical = createDefaultMedicalState(combatant);
  combatant.medical.conditions = keptConditions;
  combatant.medical.sanityPct = keptSanity;
  recomputeVitalsSnapshot(combatant.medical);
}

export function clearCombatantConditions(combatant) {
  if (!combatant) return;
  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  combatant.medical.conditions = [];
  if (combatant.medical.coreTempC > 37.2 && combatant.medical.coreTempC < 40.5) {
    combatant.medical.coreTempC = 37.0;
  }
  recomputeVitalsSnapshot(combatant.medical);
}

export function addCombatantCondition(combatant, opts = {}) {
  if (!combatant) return null;
  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  combatant.medical.conditions = addOrUpdateCondition(combatant.medical.conditions, opts);
  const agg = computeConditionsAggregate(combatant.medical.conditions);
  if (agg.coreTempShiftC > 0) {
    combatant.medical.coreTempC = Math.round(Math.max(combatant.medical.coreTempC || 37.0, 37.0 + agg.coreTempShiftC) * 10) / 10;
  }
  recomputeVitalsSnapshot(combatant.medical);
  return combatant.medical.conditions;
}

export function removeCombatantCondition(combatant, condIdOrType) {
  if (!combatant) return null;
  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  combatant.medical.conditions = removeConditionById(combatant.medical.conditions, condIdOrType);
  const agg = computeConditionsAggregate(combatant.medical.conditions);
  if (agg.coreTempShiftC === 0 && combatant.medical.coreTempC > 37.2 && combatant.medical.coreTempC < 40.5) {
    combatant.medical.coreTempC = 37.0;
  }
  recomputeVitalsSnapshot(combatant.medical);
  return combatant.medical.conditions;
}

export function applyCombatantFatiguePreset(combatant, presetKey) {
  if (!combatant) return;
  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  applyFatiguePresetToState(combatant.medical, presetKey);
  recomputeVitalsSnapshot(combatant.medical);
}

export function setCombatantFatigueValues(combatant, patch = {}) {
  if (!combatant) return;
  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  setFatigueValuesOnState(combatant.medical, patch);
  recomputeVitalsSnapshot(combatant.medical);
}

/**
 * Directly set or update a combatant's core temperature (°C) and surface wetness (%).
 */
export function setCombatantThermalState(combatant, { coreTempC, wetnessPct } = {}) {
  if (!combatant) return null;
  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  const med = combatant.medical;
  if (Number.isFinite(coreTempC)) {
    med.coreTempC = Math.round(clamp(coreTempC, 22.0, 43.0) * 10) / 10;
  }
  if (Number.isFinite(wetnessPct)) {
    med.wetnessPct = Math.round(clamp(wetnessPct, 0, 100));
  }
  recomputeVitalsSnapshot(med);
  if (med.consciousness !== 'dead') {
    if ((med.coreTempC < 26.0 && !med.treatments.thermalBlanket) || med.coreTempC >= 42.6) {
      med.consciousness = 'dead';
      combatant.posture = 'Prone';
      combatant.actionQueue = [];
    } else if (med.coreTempC < 30.5 || med.coreTempC > 41.2) {
      med.consciousness = 'unconscious';
      combatant.posture = 'Prone';
      combatant.actionQueue = [];
    }
    recomputeVitalsSnapshot(med);
  }
  return med;
}

/**
 * Unified single-source thermodynamic coreTempC + wetnessPct step (shared by Combat Encounter Clock and Campaign Survival).
 */
export function stepThermalBalanceSec({
  med,
  dtSec = 1,
  bodyMassKg = 78,
  envTempC = 18,
  envHumidityPct = 50,
  envWindMs = 3,
  clothingClo = 0.85,
  vaporPerm = 0.85,
  windShield = 1.0,
  sunLoad = 0.4,
  shelterHeatW = 0,
  activityWatts = 0,
  isCombatTick = false
} = {}) {
  if (!med || dtSec <= 0) return med?.coreTempC ?? 37.0;
  const dt = Math.max(0, dtSec);
  const thermalMass = Math.max(15000, bodyMassKg * 3470);
  const bsa = clamp(0.024265 * Math.pow(Math.max(12, bodyMassKg), 0.5378) * Math.pow(176, 0.3964), 0.7, 3.0);

  // Air drying of soaked clothing
  if ((med.wetnessPct || 0) > 0) {
    const dryRate = (med.treatments?.thermalBlanket || shelterHeatW >= 150 ? 0.55 : 0.14) *
      (envTempC >= 20 ? 1.35 : 0.85) * (1 - clamp(envHumidityPct / 150, 0, 0.55));
    med.wetnessPct = Math.max(0, med.wetnessPct - dryRate * dt);
  }
  const wetFrac = clamp((med.wetnessPct || 0) / 100, 0, 1);
  const surv = med.survival || {};
  const dehPct = surv.dehydrationPct || 0;
  const starvedColdPen = (surv.kcalReserve ?? 2000) < 400 ? 0.82 : 1.0;

  const core = Number.isFinite(med.coreTempC) ? med.coreTempC : 37.0;
  const effWind = envWindMs * windShield;
  // Windchill lowers effective air skin-boundary temp; solar radiation adds radiant load
  const effAirTempC = envTempC + sunLoad * 6.5 - (envTempC < 15 ? Math.min(18, effWind * 0.75 * (15 - envTempC) * 0.04) : 0);

  // Wet clothing + wind degrades garment clo; add intrinsic vasoconstricted tissue shell resistance in cold (vasodilated in heat) + outer boundary air layer
  const effClo = Math.max(0.16, clothingClo * (1 - wetFrac * 0.68) * (1 / (1 + effWind * 0.045)));
  const rVasocon = effAirTempC < 24
    ? clamp(0.055 + (24 - effAirTempC) * 0.0022, 0.055, 0.145) * (1 - wetFrac * 0.28)
    : 0.028;
  const rAirBoundary = 1 / (8.5 + 11.5 * Math.sqrt(Math.max(0.1, effWind)));
  const rTotal = effClo * 0.155 + rVasocon + rAirBoundary;

  // Metabolic heat generation (Watts) + shivering + exertion
  const basalW = 86 * (bodyMassKg / 78) * starvedColdPen;
  const shiverW = (core >= 31.8 && core < 36.2) ? 245 * clamp((36.2 - core) / 2.2, 0.25, 1.0) * starvedColdPen : 0;
  const totalGenW = basalW + shiverW + activityWatts + shelterHeatW;

  // Sensible convection/radiation flux (>0 heats body, <0 cools body)
  const sensibleFluxW = ((effAirTempC - core) * bsa) / Math.max(0.08, rTotal);

  // Evaporative sweat cooling: hypothalamus suppresses sweat below ~36.85 C and loses cooling capacity as humidity, vapor barrier, or dehydration rise
  const humBlock = clamp(1 - (envHumidityPct / 100) * 0.65, 0.24, 1.0);
  const dehSweatCap = dehPct >= 4 ? clamp(1 - (dehPct - 4) * 0.085, 0.30, 1.0) : 1.0;
  const coreWarmGate = clamp((core - 36.85) / 0.35, 0, 1);
  const sweatDrive = coreWarmGate * clamp(
    Math.max(0, core - 37.0) * 1.1 + Math.max(0, effAirTempC - 26) * 0.030 + activityWatts / 540,
    0,
    2.2
  );
  const evapCoolW = 365 * sweatDrive * humBlock * vaporPerm * dehSweatCap * (med.treatments?.thermalBlanket ? 0.25 : 1.0);

  // Hypothalamic homeostasis setpoint buffer near 37.0 C prevents unrealistic bounce inside ordinary temperatures
  const netWatts = totalGenW + sensibleFluxW - evapCoolW;
  let dT = (netWatts * dt) / thermalMass;

  // Gentle homeostatic pull toward 37.0 C when stress isn't extreme; prevent overshoot across 37.0 C
  if (Math.abs(core - 37.0) > 0.01 && !isCombatTick && envTempC >= 12 && envTempC <= 29 && wetFrac < 0.2) {
    dT += (37.0 - core) * Math.min(1, dt / 1800);
  } else if (core < 37.0 && dT > 0) {
    dT = Math.min(dT, 37.0 - core);
  } else if (core >= 37.0 && dT < 0 && effAirTempC >= 20) {
    dT = Math.max(dT, 37.0 - core);
  }

  // Only allow normal clothed body in combat ticks to climb/drop beyond 37.0 when real thermal imbalance exists
  if (isCombatTick) {
    if (core <= 37.05 && dT > 0 && activityWatts < 300 && envTempC < 30) {
      dT = Math.min(dT, Math.max(0, 37.0 - core));
    }
    if (core >= 36.95 && dT < 0 && envTempC > 6 && wetFrac < 0.2) {
      dT = Math.max(dT, Math.min(0, 37.0 - core));
    }
  }

  med.coreTempC = clamp(core + dT, 22.0, 43.0);
  return med.coreTempC;
}

/**
 * Apply cold-water immersion / river-crossing / near-drowning exposure to a combatant's Medical state.
 */
export function applyWaterExposureToCombatant(combatant, exposureSpec = {}, clockSec = 0) {
  if (!combatant) return null;
  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  const med = combatant.medical;
  if (Number.isFinite(exposureSpec.nextCoreTempC)) {
    med.coreTempC = Math.round(clamp(Math.min(med.coreTempC ?? 37.0, exposureSpec.nextCoreTempC), 22.0, 42.0) * 10) / 10;
  }
  if (Number.isFinite(exposureSpec.wetnessPct)) {
    med.wetnessPct = Math.max(med.wetnessPct || 0, clamp(exposureSpec.wetnessPct, 0, 100));
  }
  if (Number.isFinite(exposureSpec.aerobicDrainPct) && exposureSpec.aerobicDrainPct > 0) {
    med.fatigue.aerobicFatiguePct = clamp((med.fatigue.aerobicFatiguePct || 0) + exposureSpec.aerobicDrainPct, 0, 100);
  }
  if (Number.isFinite(exposureSpec.anaerobicDrainPct) && exposureSpec.anaerobicDrainPct > 0) {
    med.fatigue.anaerobicReservePct = clamp((med.fatigue.anaerobicReservePct ?? 100) - exposureSpec.anaerobicDrainPct, 0, 100);
  }
  if (exposureSpec.coldShockAdrenaline) {
    med.fatigue.adrenalinePct = clamp((med.fatigue.adrenalinePct || 0) + exposureSpec.coldShockAdrenaline, 0, 100);
  }

  let appliedWound = null;
  if (exposureSpec.woundSpec) {
    appliedWound = applyWoundSpecToCombatant(combatant, exposureSpec.woundSpec, exposureSpec.roll ?? null, Math.random, clockSec);
  } else {
    recomputeVitalsSnapshot(med);
    if (med.consciousness !== 'dead') {
      if (med.coreTempC < 26.0) {
        med.consciousness = 'dead';
        combatant.posture = 'Prone';
        combatant.actionQueue = [];
      } else if (med.coreTempC < 30.5) {
        med.consciousness = 'unconscious';
        combatant.posture = 'Prone';
        combatant.actionQueue = [];
      }
      recomputeVitalsSnapshot(med);
    }
  }
  return { med, appliedWound, coreTempC: med.coreTempC, wetnessPct: med.wetnessPct };
}

export function triggerCombatantAdrenaline(combatant, addPct = 40, capPct = 100) {
  if (!combatant) return;
  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  if (combatant.medical.consciousness === 'dead') return;
  triggerAdrenalineOnState(combatant.medical, addPct, capPct);
  recomputeVitalsSnapshot(combatant.medical);
}

export function applyCombatantExertion(combatant, spec = {}, dbOrCarried = null) {
  if (!combatant) return;
  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  if (combatant.medical.consciousness === 'dead') return;
  const spSpec = getSpeciesSpec(combatant);
  const carriedKg = Number.isFinite(dbOrCarried)
    ? dbOrCarried
    : computeCombatantInventorySummary(combatant, dbOrCarried).totalCarriedKg;
  const encumbrance = computeEncumbranceProfile({
    strength: clamp(Number.isFinite(combatant.strength) ? combatant.strength : (spSpec.defaultStrength ?? 5), 1, 10),
    massKg: combatant.massKg ?? spSpec.defaultMassKg,
    carriedKg,
    isAnimal: spSpec.isAnimal
  });
  applyExertionToMedicalState(combatant, combatant.medical, spec, encumbrance);
  recomputeVitalsSnapshot(combatant.medical);
}

/**
 * Remove and heal a single wound, recalculating structural constraints, pain/pneumo/cardiac
 * load, and resetting to baseline healthy state if no wounds remain.
 */
export function healSingleWound(combatant, woundId) {
  if (!combatant || !woundId) return;
  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  const med = combatant.medical;
  const idx = med.wounds.findIndex((w) => w.id === woundId);
  if (idx === -1) return;

  const prevBleed = Math.max(0.01, med.wounds.reduce((a, w) => a + (w.totalBleedMlSec || 0), 0));
  const [removed] = med.wounds.splice(idx, 1);
  med.activeBurns = (med.activeBurns || []).filter((ab) => ab.woundId !== woundId);

  if (med.wounds.length === 0) {
    const keptAmps = (med.amputatedLimbs || []).slice();
    combatant.medical = createDefaultMedicalState(combatant);
    combatant.medical.amputatedLimbs = keptAmps;
    combatant.medical = normalizeMedicalState(combatant.medical, combatant);
    return;
  }

  const remBleed = med.wounds.reduce((a, w) => a + (w.totalBleedMlSec || 0), 0);
  if ((removed.totalBleedMlSec || 0) > 0) {
    med.bloodLossMl = Math.round(med.bloodLossMl * clamp(0.4 + 0.6 * (remBleed / prevBleed), 0.25, 1.0));
  }

  let pain = 0;
  let conc = 0;
  let pneumo = 0;
  let cardiac = 0;
  let para = false;
  let legs = false;
  let arms = false;
  let anyUnconRoll = false;
  med.wounds.forEach((w) => {
    pain += Number.isFinite(w.painAdd) ? w.painAdd : 10;
    conc += Number.isFinite(w.concussionAdd) ? w.concussionAdd : 0;
    pneumo += Number.isFinite(w.pneumoAdd) ? w.pneumoAdd : 0;
    cardiac = Math.max(cardiac, Number.isFinite(w.cardiacAdd) ? w.cardiacAdd : 0);
    if (w.paralyzed) para = true;
    if (w.legsDisabled) legs = true;
    if (w.armsDisabled) arms = true;
    if (w.rollResult?.outcome === 'unconscious') anyUnconRoll = true;
  });

  const ls = getLostLimbStats(combatant);
  med.painLoad = clamp(pain, 0, 100);
  med.concussionLoad = clamp(conc, 0, 100);
  med.pneumoSeverity = clamp(pneumo, 0, 0.95);
  med.cardiacDamage = clamp(cardiac, 0, 0.98);
  med.paralyzed = para;
  med.legsDisabled = legs || (!ls.isAnimal && ls.lostLegs.length > 0) || (ls.isAnimal && ls.lostLegs.length >= 2);
  med.armsDisabled = arms || (!ls.isAnimal && ls.lostArms.length > 0);
  med.lastSurvivalRoll = null;
  med.lastRollSummary = med.wounds[med.wounds.length - 1]?.rollResult || null;

  const updated = recomputeVitalsSnapshot(med);
  if (med.consciousness !== 'dead') {
    if (!anyUnconRoll && updated.cerebralDO2Pct >= 52 && updated.mapMmHg >= 55 && updated.spO2Pct >= 75) {
      if (med.consciousness === 'unconscious') med.consciousness = 'conscious';
    }
  }
}

/**
 * Manually amputate or restore an individual limb (GM override / scenario setup).
 */
export function toggleLimbAmputation(combatant, limbKey, amputate = true) {
  if (!combatant || !limbKey) return;
  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  const valid = new Set(getSpeciesLimbKeys(combatant));
  if (!valid.has(limbKey)) return;
  const med = combatant.medical;
  if (amputate) {
    if (!med.amputatedLimbs.includes(limbKey)) med.amputatedLimbs.push(limbKey);
  } else {
    med.amputatedLimbs = med.amputatedLimbs.filter((k) => k !== limbKey);
  }
  const ls = getLostLimbStats(combatant);
  let woundArms = false;
  let woundLegs = false;
  (med.wounds || []).forEach((w) => {
    if (w.armsDisabled) woundArms = true;
    if (w.legsDisabled) woundLegs = true;
  });
  med.armsDisabled = woundArms || (!ls.isAnimal && ls.lostArms.length > 0);
  med.legsDisabled = woundLegs || (!ls.isAnimal && ls.lostLegs.length > 0) || (ls.isAnimal && ls.lostLegs.length >= 2);
  if (med.legsDisabled || med.paralyzed) {
    combatant.posture = 'Prone';
  } else if (ls.isAnimal && ls.lostLegs.length >= 1 && combatant.posture === 'Reared') {
    combatant.posture = 'Standing';
  } else {
    combatant.posture = normalizePostureForSpecies(combatant, combatant.posture);
  }
  recomputeVitalsSnapshot(med);
}

/**
 * Aggregate critical window countdown & live 3-tier survival probabilities:
 * - `currentPct`: dynamic field survival driven by applied treatments + live shock/hypoxia state
 * - `aidStationPct`: organized Aid Station / Trauma survival odds
 * - `hospitalPct`: Surgical Hospital survival odds
 */
export function computeAggregateWoundPrognosis(med) {
  const wounds = Array.isArray(med?.wounds) ? med.wounds : [];
  if (wounds.length === 0) {
    return {
      criticalRemainingSec: null,
      criticalTimeLabel: 'Non-Critical',
      criticalRateNote: 'Uninjured',
      criticalExpired: false,
      stabilizationNote: 'Uninjured',
      survivalRates: { currentPct: 100, aidStationPct: 100, hospitalPct: 100 }
    };
  }
  if (med.consciousness === 'dead') {
    return {
      criticalRemainingSec: 0,
      criticalTimeLabel: 'Deceased (KIA)',
      criticalRateNote: 'Deceased',
      criticalExpired: true,
      stabilizationNote: 'Vital collapse / fatal trauma',
      survivalRates: { currentPct: 0, aidStationPct: 0, hospitalPct: 0 }
    };
  }

  let sUntreated = 1.0, sFirstAid = 1.0, sAid = 1.0, sHosp = 1.0;
  let minCrit = Infinity;
  let critStab = 'Routine wound care';
  let critWound = null;
  let anyExpired = false;

  let totExt = 0;
  let totPack = 0;
  let totInt = 0;
  let totBurn = 0;
  let totPneumo = 0;

  wounds.forEach((w) => {
    const sr = w.survivalRates || {};
    sUntreated *= clamp((sr.untreatedPct ?? 99) / 100, 0.01, 0.995);
    sFirstAid *= clamp((sr.firstAidPct ?? 99) / 100, 0.01, 0.995);
    sAid *= clamp((sr.aidStationPct ?? 99) / 100, 0.01, 0.998);
    sHosp *= clamp((sr.hospitalPct ?? 99) / 100, 0.01, 0.999);
    totExt += w.bleedExtremityMlSec || 0;
    totPack += w.bleedPackableMlSec || 0;
    totInt += w.bleedInternalMlSec || 0;
    totBurn += w.burnFluidLossMlSec || 0;
    totPneumo += w.pneumoAdd || 0;

    if (Number.isFinite(w.criticalRemainingSec)) {
      if (w.criticalRemainingSec <= 0) anyExpired = true;
      if (w.criticalRemainingSec < minCrit) {
        minCrit = w.criticalRemainingSec;
        critStab = w.stabilizationNote || critStab;
        critWound = w;
      }
    }
  });

  const tr = med.treatments || {};
  let totalWeight = 0;
  let satisfiedWeight = 0;
  if (totExt > 0.1) {
    const wt = totExt * 1.3;
    totalWeight += wt;
    if (tr.tourniquet) satisfiedWeight += wt;
  }
  if (totPack > 0.1) {
    const wt = totPack * 1.1;
    totalWeight += wt;
    if (tr.hemostaticPacking) satisfiedWeight += wt;
  }
  if (totPneumo > 0.05) {
    const wt = totPneumo * 22;
    totalWeight += wt;
    if (tr.chestSeal) satisfiedWeight += wt * 0.78;
    if (tr.oxygen) satisfiedWeight += wt * 0.22;
  }
  const lossFrac = (med.bloodLossMl || 0) / Math.max(1000, med.bloodVolumeMaxMl || 5460);
  if (lossFrac > 0.04 || totExt + totPack + totInt > 1.0 || totBurn >= 0.04) {
    const wt = 10;
    totalWeight += wt;
    if (tr.ivResuscitation) satisfiedWeight += wt * 0.82;
    if (tr.oxygen) satisfiedWeight += wt * 0.18;
  }

  const gsCare = getGameSettings();
  const eraSpec = getMedicalEraSpec(gsCare);
  const careMult = gsCare?.medicalCareScale ?? 1.0;
  const coverage = totalWeight > 0 ? clamp((satisfiedWeight / totalWeight) * careMult, 0, 1.2) : 0;
  let sCurrent = sUntreated + (sFirstAid - sUntreated) * Math.min(1, coverage * 1.15);
  if (tr.stasisBag || tr.naniteGel) {
    const bioBridge = clamp((tr.stasisBag ? 0.52 : 0) + (tr.naniteGel ? 0.38 : 0), 0, 0.82);
    sCurrent = Math.max(sCurrent, sCurrent + (sAid - sCurrent) * bioBridge);
  }
  if ((tr.ivResuscitation || tr.oxygen || careMult > 1.1) && coverage > 0.25) {
    const extraBridge = clamp(((tr.ivResuscitation ? 0.28 : 0) + (tr.oxygen ? 0.12 : 0)) * coverage, 0, 0.45);
    sCurrent = Math.max(sCurrent, sCurrent + (sAid - sCurrent) * extraBridge);
  }

  // Degrade live odds if severe blood loss, hypoxia, or expired critical window has already occurred
  const spO2 = med.vitals?.spO2Pct ?? 98;
  const hypovPen = lossFrac > 0.18 ? clamp(1 - (lossFrac - 0.18) * 1.35, 0.22, 1.0) : 1.0;
  const hypoxPen = spO2 < 88 ? clamp(1 - (88 - spO2) * 0.018, 0.32, 1.0) : 1.0;
  const expCurrentPen = anyExpired ? 0.78 : 1.0;
  const expAidPen = anyExpired ? 0.90 : 1.0;
  const expHospPen = anyExpired ? 0.95 : 1.0;

  sCurrent *= hypovPen * hypoxPen * expCurrentPen;
  const baseAid = sAid * clamp(0.65 + 0.35 * hypovPen, 0.5, 1.0) * expAidPen;
  const baseHosp = sHosp * clamp(0.78 + 0.22 * hypovPen, 0.65, 1.0) * expHospPen;
  const sAidAdj = applyMedicalEraSurvivalCap(sCurrent, baseAid, 'aid', gsCare);
  const sHospAdj = applyMedicalEraSurvivalCap(sCurrent, baseHosp, 'hospital', gsCare);

  let criticalRateNote = 'Active countdown before survival roll';
  const hasCrit = Number.isFinite(minCrit);
  if (hasCrit) {
    if (minCrit <= 0) {
      criticalRateNote = 'Critical window expired — Survival roll required!';
    } else if (critWound) {
      const isExtOnly = (critWound.bleedExtremityMlSec || 0) > 0 && (critWound.bleedPackableMlSec || 0) === 0 && (critWound.bleedInternalMlSec || 0) === 0;
      const isPnOnly = (critWound.pneumoAdd || 0) > 0 && (critWound.bleedInternalMlSec || 0) <= 3.5;
      const extCount = Object.keys(critWound.extendedBy || {}).length;
      if (tr.stasisBag || (isExtOnly && tr.tourniquet) || (isPnOnly && tr.chestSeal)) {
        criticalRateNote = 'Stabilized / Paused by field care (' + (tr.stasisBag ? 'Stasis Bag' : isExtOnly ? 'Tourniquet' : 'Chest Seal') + ')';
      } else if (extCount > 0) {
        criticalRateNote = 'Extended by field care (countdown slowed)';
      }
    }
  } else {
    criticalRateNote = 'No immediate critical deadline';
  }

  const toPct = (v) => Math.max(1, Math.min(99, Math.round(v * 100)));
  return {
    criticalRemainingSec: hasCrit ? minCrit : null,
    criticalTimeLabel: hasCrit ? formatMedDuration(minCrit) : 'Non-Critical',
    criticalRateNote,
    criticalExpired: anyExpired,
    stabilizationNote: critStab,
    eraSpec,
    survivalRates: {
      currentPct: toPct(sCurrent),
      aidStationPct: toPct(sAidAdj),
      hospitalPct: toPct(sHospAdj)
    }
  };
}

/**
 * Standard TTRPG survival check (d100 <= selected care-tier survival %).
 */
export function resolveSurvivalRoll(combatant, careTier = 'currentPct', rawRoll = null, rng = Math.random) {
  if (!combatant) return null;
  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  const med = combatant.medical;
  const agg = computeAggregateWoundPrognosis(med);
  const targetPct = agg.survivalRates[careTier] ?? agg.survivalRates.currentPct;

  const hasCustom = Number.isFinite(rawRoll) && rawRoll >= 1 && rawRoll <= 100;
  const roll = hasCustom ? Math.round(rawRoll) : (Math.floor(rng() * 100) + 1);
  const survived = med.consciousness !== 'dead' && roll <= targetPct;

  if (!survived) {
    med.consciousness = 'dead';
    med.stunRemainingSec = 0;
    combatant.posture = 'Prone';
    combatant.actionQueue = [];
    combatant.moveQueue = [];
    combatant.decision = null;
    recomputeVitalsSnapshot(med);
  }
  const tierLabels = {
    currentPct: 'Current State (Field Care)',
    aidStationPct: 'Aid Station',
    hospitalPct: 'Hospital / Surgery'
  };
  const result = {
    roll,
    careTier,
    careLabel: tierLabels[careTier] || 'Current State',
    targetPct,
    survived,
    label: survived
      ? 'Survived (' + (tierLabels[careTier] || careTier) + ': ' + roll + ' <= ' + targetPct + '%)'
      : 'Succumbed (' + (tierLabels[careTier] || careTier) + ': ' + roll + ' > ' + targetPct + '%)'
  };
  med.lastSurvivalRoll = result;
  return result;
}

/**
 * Resolve the effective action speed multiplier for a specific queued action.
 */
export function getActionSpeedForItem(caps, action = null) {
  if (!caps || !caps.canAct) return 0;
  const domain = classifyActionDomain(action);
  return caps.speedByDomain?.[domain] ?? caps.actionSpeedMult ?? 1.0;
}

/**
 * Compute remaining real-clock seconds for an action item divided by effective action speed.
 */
export function getActionRemainingSec(caps, action = null) {
  if (!action) return 0;
  const baseRem = Math.max(0, (action.duration || 0) - (action.elapsed || 0));
  const spd = getActionSpeedForItem(caps, action);
  return spd > 0 ? baseRem / spd : baseRem;
}

/**
 * Compute live combat capability modifiers for a conscious combatant based on vitals, wounds, agility & encumbrance.
 */
export function computeEffectiveCapabilities(combatant, dbOrCarried = null) {
  const med = normalizeMedicalState(combatant?.medical, combatant);
  const v = med.vitals;
  const gs = getGameSettings();
  const effScale = gs?.woundEffectsScale ?? 1.0;
  const hazScale = gs?.hazardSeverityScale ?? 1.0;
  const paceScale = gs?.actionPaceScale ?? 1.0;

  const spSpec = getSpeciesSpec(combatant);
  const rawSkill = clamp(Number.isFinite(combatant?.skill) ? combatant.skill : (spSpec.defaultSkill ?? 5), 1, 10);
  const baseSkill = scaleSkillValue(rawSkill, gs);
  const rawMarksmanship = clamp(
    Number.isFinite(combatant?.marksmanship)
      ? combatant.marksmanship
      : (spSpec.isAnimal ? (spSpec.defaultMarksmanship ?? 1) : rawSkill),
    1,
    10
  );
  const baseMarksmanship = scaleSkillValue(rawMarksmanship, gs);
  const rawArcherySkill = clamp(
    Number.isFinite(combatant?.archerySkill)
      ? combatant.archerySkill
      : (spSpec.isAnimal ? (spSpec.defaultArcherySkill ?? 1) : rawSkill),
    1,
    10
  );
  const baseArcherySkill = scaleSkillValue(rawArcherySkill, gs);
  const rawThrowSkill = clamp(
    Number.isFinite(combatant?.throwSkill)
      ? combatant.throwSkill
      : (spSpec.isAnimal ? (spSpec.defaultThrowSkill ?? 1) : rawSkill),
    1,
    10
  );
  const baseThrowSkill = scaleSkillValue(rawThrowSkill, gs);
  const rawMeleeSkill = clamp(Number.isFinite(combatant?.meleeSkill) ? combatant.meleeSkill : rawSkill, 1, 10);
  const baseMeleeSkill = scaleSkillValue(rawMeleeSkill, gs);
  const baseStrength = clamp(Number.isFinite(combatant?.strength) ? combatant.strength : (spSpec.defaultStrength ?? 5), 1, 10);
  const baseAgility = clamp(Number.isFinite(combatant?.agility) ? combatant.agility : (spSpec.defaultAgility ?? 5), 1, 10);

  const limbStats = getLostLimbStats(combatant);
  const lostArmCount = limbStats.lostArms.length;
  const lostLegCount = limbStats.lostLegs.length;
  const lostForelegCount = limbStats.lostForelegs.length;
  const dominantArmLost = limbStats.lostArms.includes('right_arm');
  const hasWoundBrokenArm = (med.wounds || []).some((w) => w.armsDisabled && (!Array.isArray(w.severedLimbs) || w.severedLimbs.length === 0));
  const hasWoundBrokenLeg = (med.wounds || []).some((w) => w.legsDisabled && (!Array.isArray(w.severedLimbs) || w.severedLimbs.length === 0));
  const effectiveBrokenArm = hasWoundBrokenArm || (med.armsDisabled && lostArmCount === 0);
  const effectiveBrokenLeg = hasWoundBrokenLeg || (med.legsDisabled && lostLegCount === 0);

  const isDead = med.consciousness === 'dead';
  const isUnconscious = med.consciousness === 'unconscious';
  const isStunned = med.consciousness === 'stunned';
  const canAct = !isDead && !isUnconscious && !isStunned;

  let canMove = false;
  let maxPosture = 'Standing';
  let moveLimbSpeedMult = 1.0;
  let canSprintLimb = true;
  let usablePostures = (spSpec.postures || ['Standing', 'Crouched', 'Prone']).slice();

  if (isDead || isUnconscious || med.paralyzed) {
    maxPosture = 'Prone';
    canMove = false;
    canSprintLimb = false;
    moveLimbSpeedMult = 0;
    usablePostures = ['Prone'];
  } else if (spSpec.isAnimal) {
    if (lostLegCount >= 2 || effectiveBrokenLeg) {
      maxPosture = 'Prone';
      canMove = false;
      canSprintLimb = false;
      moveLimbSpeedMult = 0;
      usablePostures = ['Prone'];
    } else if (lostLegCount === 1) {
      maxPosture = 'Standing';
      canMove = canAct;
      canSprintLimb = false;
      moveLimbSpeedMult = 0.48;
      usablePostures = usablePostures.filter((p) => p !== 'Reared');
    } else {
      canMove = canAct;
    }
  } else {
    if (lostLegCount >= 2 || effectiveBrokenLeg) {
      maxPosture = 'Prone';
      canMove = false;
      canSprintLimb = false;
      moveLimbSpeedMult = 0;
      usablePostures = ['Prone'];
    } else if (lostLegCount === 1) {
      maxPosture = 'Prone';
      canMove = canAct; // crawl only while Prone
      canSprintLimb = false;
      moveLimbSpeedMult = 0.55;
      usablePostures = ['Prone'];
    } else {
      canMove = canAct;
    }
  }

  const canUseTwoHanded = spSpec.isAnimal ? false : (lostArmCount === 0 && !effectiveBrokenArm);
  const canUseOffhandShield = spSpec.isAnimal ? false : (lostArmCount === 0 && !effectiveBrokenArm);
  const canUseOneHanded = spSpec.isAnimal ? (lostLegCount < 2) : (lostArmCount < 2);
  const reloadTimeMult = spSpec.isAnimal ? 1.0 : (lostArmCount >= 2 ? 99 : lostArmCount === 1 ? 1.6 : (effectiveBrokenArm ? 1.5 : 1.0));

  const fCaps = computeFatigueCapabilities(combatant, med, spSpec);
  const condAgg = computeConditionsAggregate(med.conditions, {
    aerobicFatiguePct: fCaps.fatigue?.aerobicFatiguePct ?? 0,
    environmentSmoke: Boolean(dbOrCarried?.smokePlumes?.length || dbOrCarried?.environment?.smokeActive)
  });
  const cw = computeCombatantCyberwareBonuses(combatant);
  const effPainMask = clamp(fCaps.painMaskMult * condAgg.painMaskMult * cw.painMaskMult, 0.10, 1.0);
  const effPainLoad = clamp((med.painLoad || 0) * effScale + condAgg.painAdd * hazScale, 0, 100);
  const painPen = (effPainLoad / 100) * 1.9 * effPainMask;
  const concPen = ((med.concussionLoad * effScale) / 100) * 2.4;
  const hrPen = v.hrBpm > 115 ? ((v.hrBpm - 115) / 45) * 1.2 * effScale : 0;
  const hypoxiaPen = v.spO2Pct < 93 ? ((93 - v.spO2Pct) / 18) * 2.2 * effScale : 0;
  const hypoMapPen = v.mapMmHg < 78 ? ((78 - v.mapMmHg) / 25) * 2.0 * effScale : 0;
  const coreTempC = med.coreTempC ?? v.coreTempC ?? 37.0;
  let thermalSkillPen = 0;
  let thermalStrMult = 1.0;
  let thermalAgiMult = 1.0;
  let thermalSpeedMult = 1.0;
  let thermalSwayAdd = 0;
  let thermalReactAdd = 0;
  let thermalLabel = null;
  let thermalDetail = '';
  if (coreTempC < 36.2) {
    if (coreTempC >= 35.0) {
      const f = (36.2 - coreTempC) / 1.2;
      thermalSkillPen = 0.4 + f * 0.9;
      thermalStrMult = 1 - f * 0.08;
      thermalAgiMult = 1 - f * 0.12;
      thermalSpeedMult = 1 - f * 0.10;
      thermalSwayAdd = 0.12 + f * 0.25;
      thermalReactAdd = f * 0.08;
      thermalLabel = 'Mild Hypothermia (Shivering)';
    } else if (coreTempC >= 32.0) {
      const f = (35.0 - coreTempC) / 3.0;
      thermalSkillPen = 1.3 + f * 2.4;
      thermalStrMult = 0.92 - f * 0.24;
      thermalAgiMult = 0.88 - f * 0.30;
      thermalSpeedMult = 0.90 - f * 0.28;
      thermalSwayAdd = 0.37 + f * 0.45;
      thermalReactAdd = 0.08 + f * 0.25;
      thermalLabel = 'Moderate Hypothermia';
    } else {
      const f = clamp((32.0 - coreTempC) / 4.0, 0, 1);
      thermalSkillPen = 3.7 + f * 2.2;
      thermalStrMult = 0.68 - f * 0.25;
      thermalAgiMult = 0.58 - f * 0.25;
      thermalSpeedMult = 0.62 - f * 0.26;
      thermalSwayAdd = 0.82 + f * 0.4;
      thermalReactAdd = 0.33 + f * 0.35;
      thermalLabel = 'Severe Hypothermia';
    }
    const thParts = [`-${thermalSkillPen.toFixed(1)} Skill`, `+${thermalSwayAdd.toFixed(2)}x Sway`];
    if (thermalStrMult < 0.96) thParts.push(`-${Math.round((1 - thermalStrMult) * 100)}% Str`);
    if (thermalAgiMult < 0.96) thParts.push(`-${Math.round((1 - thermalAgiMult) * 100)}% Agi`);
    if (thermalSpeedMult < 0.96) thParts.push(`-${Math.round((1 - thermalSpeedMult) * 100)}% Spd`);
    thermalDetail = thParts.join(', ');
  } else if (coreTempC > 38.4) {
    const f = clamp((coreTempC - 38.4) / 3.0, 0, 1);
    thermalSkillPen = 0.5 + f * 2.8;
    thermalStrMult = 1 - f * 0.28;
    thermalAgiMult = 1 - f * 0.30;
    thermalSpeedMult = 1 - f * 0.30;
    thermalSwayAdd = 0.1 + f * 0.45;
    thermalReactAdd = 0.05 + f * 0.25;
    thermalLabel = coreTempC >= 40.0 ? 'Heatstroke' : 'Heat Exhaustion';
    thermalDetail = `-${thermalSkillPen.toFixed(1)} Skill, -${Math.round((1 - thermalSpeedMult) * 100)}% Spd/Str`;
  }
  const armSkillPen = lostArmCount >= 2
    ? 5.5
    : lostArmCount === 1
      ? (dominantArmLost ? 2.0 : 0.8) + (effectiveBrokenArm ? 1.6 : 0)
      : (effectiveBrokenArm ? 2.4 : 0);

  // Campaign Survival penalties (Hunger, Dehydration, Sleep Debt, Frostbite)
  const surv = normalizeSurvivalState(med.survival);
  const dehPct = surv.dehydrationPct || 0;
  const awakeExcess = Math.max(0, (surv.awakeHours || 0) - 18 - (condAgg.sleepMaskHours || 0)) + Math.max(0, (surv.sleepDebtHours || 0) - 6) * 0.55;
  const frostPct = surv.frostbitePct || 0;
  const hungryFrac = surv.kcalReserve < 900 ? clamp((900 - surv.kcalReserve) / 900, 0, 1) : 0;

  const dehSkillPen = dehPct >= 2.0 ? (dehPct - 1.5) * 0.34 : 0;
  const sleepSkillPen = awakeExcess > 0 ? clamp(awakeExcess * 0.11, 0, 3.8) : 0;
  const frostSkillPen = frostPct >= 8 ? (frostPct / 100) * 2.8 : 0;
  const survSkillPen = dehSkillPen + sleepSkillPen * 0.8 + frostSkillPen;
  const survMkPen = dehSkillPen + sleepSkillPen * 1.25 + frostSkillPen * 0.4;
  const survStrMult = (1 - hungryFrac * 0.22) * (dehPct >= 3 ? clamp(1 - (dehPct - 2.5) * 0.035, 0.55, 1) : 1.0);
  const survAgiMult = (frostPct >= 10 ? clamp(1 - (frostPct / 100) * 0.28, 0.65, 1) : 1.0) * (sleepSkillPen > 0.5 ? clamp(1 - sleepSkillPen * 0.06, 0.72, 1) : 1.0);
  const survSpeedMult = clamp(1 - (dehPct >= 3 ? (dehPct - 2.5) * 0.035 : 0) - sleepSkillPen * 0.05 - (frostPct / 100) * 0.18, 0.45, 1.0);
  const survSwayAdd = sleepSkillPen * 0.12 + (frostPct / 100) * 0.35;
  const survReactAdd = awakeExcess > 0 ? clamp(awakeExcess * 0.012, 0, 0.45) : 0;

  const suppTier = getSuppressionTier(med.suppressionPct || 0);
  const suppSkillPen = suppTier.skillPen * hazScale;
  const sanTier = getInsanityTier(med.sanityPct ?? 100, med.conditions);
  const sanSkillPen = sanTier.key === 'shaken' ? 0.6 : 0;

  const totalSkillPen = painPen + concPen + hrPen + hypoxiaPen + hypoMapPen + thermalSkillPen * hazScale + armSkillPen + survSkillPen * hazScale + condAgg.skillPen * hazScale + suppSkillPen + sanSkillPen;
  const effectiveSkill = Math.round(clamp(baseSkill - totalSkillPen, 1, 10) * 10) / 10;
  // Mental calculation (Marksmanship) degrades slightly steeper with concussion/hypoxia/fatigue/sleep focus loss
  const totalMkPen = painPen * 0.90 + concPen * 1.15 + hrPen * 0.85 + hypoxiaPen * 1.15 + hypoMapPen + thermalSkillPen * 0.9 * hazScale + survMkPen * hazScale + condAgg.marksmanshipPen * hazScale + suppSkillPen * 1.15 + sanSkillPen * 1.2;
  const effectiveMarksmanship = Math.round(clamp(baseMarksmanship + cw.marksmanshipAdd - totalMkPen, 1, 10) * 10) / 10;
  const effectiveArcherySkill = Math.round(clamp(baseArcherySkill - totalSkillPen - (lostArmCount > 0 ? 4.0 : 0), 1, 10) * 10) / 10;
  const legThrowPen = (lostLegCount >= 1 || effectiveBrokenLeg) ? 0.6 : 0;
  const armThrowExtraPen = lostArmCount >= 2 ? 3.5 : (dominantArmLost ? 0.6 : 0);
  const totalThrowPen = totalSkillPen + (condAgg.throwPen - condAgg.skillPen) * hazScale + legThrowPen + armThrowExtraPen;
  const effectiveThrowSkill = Math.round(clamp(baseThrowSkill - totalThrowPen, 1, 10) * 10) / 10;
  const legMeleePen = spSpec.isAnimal
    ? (lostLegCount >= 2 ? 4.5 : lostLegCount === 1 ? (lostForelegCount > 0 ? 2.2 : 1.2) : (effectiveBrokenLeg ? 2.0 : 0))
    : (lostLegCount >= 2 ? 2.5 : (lostLegCount === 1 || effectiveBrokenLeg ? 1.5 : 0));
  const armMeleeExtra = lostArmCount >= 2 ? 1.5 : (lostArmCount === 1 ? 0.3 : (effectiveBrokenArm ? 0.5 : 0));
  const totalMeleePen = totalSkillPen + (condAgg.meleePen - condAgg.skillPen) * hazScale + legMeleePen + armMeleeExtra;
  const effectiveMeleeSkill = Math.round(clamp(baseMeleeSkill + cw.meleeSkillAdd - totalMeleePen, 1, 10) * 10) / 10;

  const armStrFactor = lostArmCount >= 2 ? 0.35 : lostArmCount === 1 ? (effectiveBrokenArm ? 0.45 : 0.65) : (effectiveBrokenArm ? 0.55 : 1.0);
  const animalLegStrFactor = spSpec.isAnimal ? (lostLegCount >= 2 ? 0.45 : lostLegCount === 1 ? 0.70 : 1.0) : 1.0;
  const lossFrac = med.bloodLossMl / Math.max(1000, med.bloodVolumeMaxMl);
  const effConcFrac = (med.concussionLoad * effScale) / 100;
  const effLossPen = lossFrac * effScale;
  const strMult = clamp(
    (1 - effLossPen * 0.95) *
      (1 - (effPainLoad / 100) * 0.25 * effPainMask) *
      (v.spO2Pct < 92 ? (1 - 0.18 * clamp(effScale, 0, 1.5)) : 1.0) *
      armStrFactor *
      animalLegStrFactor *
      (1 - (1 - thermalStrMult) * hazScale) *
      (1 - (1 - survStrMult) * hazScale) *
      fCaps.strMult *
      condAgg.strMult,
    0.2,
    1.04
  );
  const effectiveStrength = Math.round(clamp((baseStrength + cw.strengthAdd) * strMult, 1, 12) * 10) / 10;

  const legAgiFactor = med.paralyzed
    ? 0.15
    : spSpec.isAnimal
      ? (lostLegCount >= 2 || effectiveBrokenLeg ? 0.25 : lostLegCount === 1 ? 0.60 : 1.0)
      : (lostLegCount >= 2 ? 0.25 : (lostLegCount === 1 || effectiveBrokenLeg ? 0.45 : 1.0));
  const agiMult = clamp(
    (1 - effLossPen * 0.70) *
      (1 - (effPainLoad / 100) * 0.25 * effPainMask) *
      (1 - effConcFrac * 0.30) *
      (v.spO2Pct < 92 ? (1 - 0.15 * clamp(effScale, 0, 1.5)) : 1.0) *
      legAgiFactor *
      (1 - (1 - thermalAgiMult) * hazScale) *
      (1 - (1 - survAgiMult) * hazScale) *
      fCaps.agiMult *
      condAgg.agiMult,
    0.15,
    1.0
  );
  const effectiveAgility = Math.round(clamp((baseAgility + cw.agilityAdd) * agiMult, 1, 12) * 10) / 10;

  let carriedKg = 0;
  if (Number.isFinite(dbOrCarried)) {
    carriedKg = dbOrCarried;
  } else if (dbOrCarried && Number.isFinite(dbOrCarried.totalCarriedKg)) {
    carriedKg = dbOrCarried.totalCarriedKg;
  } else if (combatant) {
    carriedKg = computeCombatantInventorySummary(combatant, dbOrCarried).totalCarriedKg;
  }
  const encumbrance = computeEncumbranceProfile({
    strength: effectiveStrength,
    massKg: combatant?.massKg ?? spSpec.defaultMassKg,
    carriedKg,
    isAnimal: spSpec.isAnimal
  });

  const armSwayAdd = lostArmCount >= 2 ? 1.50 : lostArmCount === 1 ? (dominantArmLost ? 0.65 : 0.45) : (effectiveBrokenArm ? 0.8 : 0);
  const extraSwayMult = Math.round(
    clamp(
      (1 + (effPainLoad / 100) * 0.65 * effPainMask + effConcFrac * 0.6 + (v.hrBpm > 115 ? ((v.hrBpm - 115) / 80) * effScale : 0) + armSwayAdd + thermalSwayAdd * hazScale + survSwayAdd * hazScale + fCaps.swayMultAdd + condAgg.swayAdd * hazScale) * suppTier.swayMult,
      1.0,
      4.5
    ) * 100
  ) / 100;

  const armRecPen = lostArmCount >= 2 ? 0.55 : lostArmCount === 1 ? 0.25 : (effectiveBrokenArm ? 0.35 : 0);
  const recoilRecoveryMult = Math.round(
    clamp((1 - totalSkillPen * 0.09 - armRecPen) * fCaps.recoilMult, 0.28, 1.0) * 100
  ) / 100;

  const legSpeedPen = (lostLegCount >= 1 || effectiveBrokenLeg) ? 0.25 : 0;
  const medActionSpeedMult = !canAct
    ? 0
    : Math.round(clamp((1 - effLossPen * 0.6 - (effPainLoad / 100) * 0.25 * effPainMask - effConcFrac * 0.3 - legSpeedPen) * (1 - (1 - thermalSpeedMult) * hazScale) * (1 - (1 - survSpeedMult) * hazScale) * fCaps.actionSpeedMult * condAgg.actionSpeedMult * suppTier.speedMult, 0.22, 1.0) * 100) / 100;

  const speedCtx = {
    agility: effectiveAgility,
    shootSkill: effectiveSkill,
    marksmanshipSkill: effectiveMarksmanship,
    archerySkill: effectiveArcherySkill,
    throwSkill: effectiveThrowSkill,
    meleeSkill: effectiveMeleeSkill,
    encumbrance,
    medSpeedMult: medActionSpeedMult,
    canAct
  };
  const scaleDom = (d) => Math.abs(paceScale - 1.0) < 0.001 && cw.actionPaceMult === 1.0
    ? computeDomainActionSpeed(speedCtx, d)
    : Math.round(clamp(computeDomainActionSpeed(speedCtx, d) * paceScale * cw.actionPaceMult, 0.15, 2.8) * 100) / 100;
  const speedByDomain = {
    shooting: scaleDom('shooting'),
    marksmanship: scaleDom('marksmanship'),
    archery: scaleDom('archery'),
    throwing: scaleDom('throwing'),
    melee: scaleDom('melee'),
    movement: scaleDom('movement'),
    medical: scaleDom('medical'),
    general: scaleDom('general')
  };
  const actionSpeedMult = speedByDomain.general;

  const reactDelayAddSec = Math.round(Math.max(-0.22, (effConcFrac * 0.16 + (effPainLoad / 100) * 0.08 * effPainMask + thermalReactAdd * hazScale + survReactAdd * hazScale + fCaps.reactDelayAddSec + condAgg.reactDelayAddSec * hazScale + suppTier.reactAddSec * hazScale - (1 - cw.oodaTimeMult) * 0.45)) * 100) / 100;

  // Build exact human-readable physiological impairment drivers & net deltas
  const drivers = [];
  if (cw.empDisrupted && (cw.installed || []).length > 0) {
    drivers.push({
      label: 'EMP Cyberware Short',
      valueText: `${cw.empDisruptedSec}s`,
      detail: 'Powered cybernetic implants temporarily offline'
    });
  }
  if ((med.suppressionPct || 0) >= 24) {
    drivers.push({
      label: suppTier.label,
      valueText: `${Math.round(med.suppressionPct)}%`,
      detail: `-${suppSkillPen.toFixed(1)} Skill, ${suppTier.swayMult.toFixed(2)}× Sway, +${suppTier.reactAddSec.toFixed(2)}s React`
    });
  }
  if (sanTier.key !== 'stable') {
    drivers.push({
      label: `Sanity (${sanTier.label})`,
      valueText: `${Math.round(med.sanityPct ?? 100)}%`,
      detail: sanSkillPen > 0 ? `-${sanSkillPen.toFixed(1)} Skill (Haunted)` : 'Active Psychological Bout / Dread'
    });
  }
  if (condAgg.drivers.length > 0) {
    condAgg.drivers.forEach((d) => drivers.push(d));
  }
  if (med.painLoad >= 1) {
    const pParts = [];
    if (painPen >= 0.05) pParts.push('-' + painPen.toFixed(1) + ' Shoot/Melee');
    if (med.painLoad >= 4) pParts.push('-' + Math.round((med.painLoad / 100) * 25) + '% Str/Agi/Spd');
    if (med.painLoad >= 5) pParts.push('+' + ((med.painLoad / 100) * 0.65).toFixed(2) + 'x Sway');
    const rPain = (med.painLoad / 100) * 0.08;
    if (rPain >= 0.01) pParts.push('+' + rPain.toFixed(2) + 's React');
    drivers.push({ label: 'Pain Load', valueText: Math.round(med.painLoad) + '%', detail: pParts.join(', ') || 'Mild discomfort' });
  }
  if (med.concussionLoad >= 1) {
    const cParts = [];
    if (concPen >= 0.05) cParts.push('-' + concPen.toFixed(1) + ' Shoot/Melee');
    if (med.concussionLoad >= 4) cParts.push('+' + ((med.concussionLoad / 100) * 0.6).toFixed(2) + 'x Sway, -' + Math.round((med.concussionLoad / 100) * 30) + '% Agi/Spd');
    const rConc = (med.concussionLoad / 100) * 0.16;
    if (rConc >= 0.01) cParts.push('+' + rConc.toFixed(2) + 's React');
    drivers.push({ label: 'Concussion', valueText: Math.round(med.concussionLoad) + '%', detail: cParts.join(', ') || 'Mild dizziness' });
  }
  if (lossFrac >= 0.02) {
    const bParts = [
      '-' + Math.round(lossFrac * 95) + '% Str',
      '-' + Math.round(lossFrac * 70) + '% Agi',
      '-' + Math.round(lossFrac * 60) + '% Spd'
    ];
    drivers.push({ label: 'Fluid / Blood Loss', valueText: '-' + Math.round(lossFrac * 100) + '%', detail: bParts.join(', ') });
  }
  if ((med.activeBurns || []).length > 0) {
    const abTop = med.activeBurns.reduce((best, b) => ((b.burnTbsaPct || 0) > (best?.burnTbsaPct || 0) ? b : best), med.activeBurns[0]);
    drivers.push({
      label: 'Active Fire / Burn',
      valueText: `${abTop.elapsedSec.toFixed(1)}s • ${abTop.lastDegree || 0}°`,
      detail: `${abTop.label} (${(abTop.burnTbsaPct || 0).toFixed(1)}% TBSA @ ${Math.round(abTop.lastEffFluxKwM2 || abTop.heatFluxKwM2)} kW/m²)`
    });
  }
  if ((v.burnFluidLossMlSec || 0) >= 0.03) {
    drivers.push({
      label: 'Burn Capillary Leak',
      valueText: `${v.burnTbsaPct || 0}% TBSA`,
      detail: `${v.burnFluidLossMlSec.toFixed(2)} mL/s plasma shift (Parkland IV needed)`
    });
  }
  if (hrPen >= 0.05) {
    const hrSway = (v.hrBpm - 115) / 80;
    drivers.push({
      label: 'Tachycardia',
      valueText: v.hrBpm + ' bpm',
      detail: '-' + hrPen.toFixed(1) + ' Shoot/Melee, +' + hrSway.toFixed(2) + 'x Sway'
    });
  }
  if (hypoxiaPen >= 0.05 || v.spO2Pct < 92) {
    const hParts = [];
    if (hypoxiaPen >= 0.05) hParts.push('-' + hypoxiaPen.toFixed(1) + ' Shoot/Melee');
    if (v.spO2Pct < 92) hParts.push('-18% Str, -15% Agi');
    drivers.push({ label: 'Hypoxia (SpO2)', valueText: v.spO2Pct + '%', detail: hParts.join(', ') });
  }
  if (hypoMapPen >= 0.05) {
    drivers.push({ label: 'Low BP (MAP)', valueText: v.mapMmHg + ' mmHg', detail: '-' + hypoMapPen.toFixed(1) + ' Shoot/Melee' });
  }
  if (thermalLabel) {
    drivers.push({
      label: thermalLabel,
      valueText: `${coreTempC.toFixed(1)} °C` + ((med.wetnessPct || 0) >= 10 ? ` • ${Math.round(med.wetnessPct)}% Wet` : ''),
      detail: thermalDetail
    });
  } else if ((med.wetnessPct || 0) >= 25) {
    drivers.push({
      label: 'Soaked Clothing',
      valueText: `${Math.round(med.wetnessPct)}% Wet`,
      detail: 'Chills rapidly in cold air or wind'
    });
  }
  if (dehPct >= 2.0) {
    const dehHrEst = (dehPct - 1.5) * 2.1;
    drivers.push({
      label: dehPct >= 8 ? 'Severe Dehydration' : dehPct >= 4.5 ? 'Moderate Dehydration' : 'Thirsty / Mild Deh.',
      valueText: `-${dehPct.toFixed(1)}% Mass`,
      detail: `-${dehSkillPen.toFixed(1)} Skill, +${Math.round(dehHrEst)} HR`
    });
  }
  if (hungryFrac >= 0.15) {
    drivers.push({
      label: hungryFrac >= 0.7 ? 'Starvation / Catabolic' : 'Caloric Deficit',
      valueText: `${Math.round(surv.kcalReserve)} kcal`,
      detail: `-${Math.round(hungryFrac * 22)}% Str, faster cold loss`
    });
  }
  if (awakeExcess >= 2) {
    drivers.push({
      label: awakeExcess >= 22 ? 'Severe Sleep Deprivation' : 'Fatigued / Sleep Debt',
      valueText: `${Math.round(surv.awakeHours)}h Awake`,
      detail: `-${(sleepSkillPen * 1.25).toFixed(1)} Marks, +${survReactAdd.toFixed(2)}s React, +${(sleepSkillPen * 0.12).toFixed(2)}x Sway`
    });
  }
  if (frostPct >= 8) {
    drivers.push({
      label: frostPct >= 50 ? 'Severe Frostbite' : 'Frostbite / Numb Hands',
      valueText: `${Math.round(frostPct)}%`,
      detail: `-${frostSkillPen.toFixed(1)} Skill, -${Math.round((frostPct / 100) * 28)}% Agi/Hands`
    });
  }
  if (limbStats.amputated.length > 0) {
    const names = limbStats.amputated.map((k) => getLimbLabel(k)).join(', ');
    const ampNotes = [];
    if (!spSpec.isAnimal) {
      if (lostArmCount >= 2) ampNotes.push('No Hands (Weapons/Shields/Throws Blocked)');
      else if (lostArmCount === 1) ampNotes.push(`2H/Shield Blocked, 1H Only (${dominantArmLost ? 'Off-Hand' : 'Support Lost'})`);
      if (lostLegCount >= 2) ampNotes.push('Immobile Prone');
      else if (lostLegCount === 1) ampNotes.push('Forced Prone (Crawl Only)');
    } else {
      if (lostLegCount >= 2) ampNotes.push('Collapsed Prone (Immobile)');
      else if (lostLegCount === 1) ampNotes.push('3-Legged Limp (No Sprint/Rear, 48% Speed)');
    }
    drivers.push({
      label: `Amputated (${limbStats.amputated.length})`,
      valueText: names,
      detail: ampNotes.join(' • ')
    });
  }
  if (effectiveBrokenArm) {
    drivers.push({
      label: 'Arm Trauma',
      valueText: 'Disabled',
      detail: '-2.4 Shoot, -2.9 Melee, -45% Str, +0.80x Sway, -35% Recoil Rec.'
    });
  }
  if (med.paralyzed || effectiveBrokenLeg) {
    drivers.push({
      label: med.paralyzed ? 'Spinal Paralysis' : 'Lower Limb Fracture',
      valueText: 'Forced Prone',
      detail: effectiveBrokenLeg ? '-1.5 Melee, -55% Agi, -25% Spd, Dodge & Posture Locked' : 'Mobility & Posture Locked Prone'
    });
  }
  if (encumbrance.loadRatio > 1.2) {
    drivers.push({
      label: 'Encumbrance (' + encumbrance.band + ')',
      valueText: `${encumbrance.carriedKg.toFixed(1)} kg (${encumbrance.loadRatio.toFixed(2)}× BL)`,
      detail: `Move ${Math.round(encumbrance.moveEncMult * 100)}%, Actions ${Math.round(encumbrance.actionEncMult * 100)}%, -${encumbrance.dodgeEncPenPct}% Dodge`
    });
  }
  if (fCaps.drivers.length > 0) {
    drivers.push(...fCaps.drivers);
  }

  const dShoot = Math.round((effectiveSkill - baseSkill) * 10) / 10;
  const dMk = Math.round((effectiveMarksmanship - baseMarksmanship) * 10) / 10;
  const dArchery = Math.round((effectiveArcherySkill - baseArcherySkill) * 10) / 10;
  const dThrow = Math.round((effectiveThrowSkill - baseThrowSkill) * 10) / 10;
  const dMelee = Math.round((effectiveMeleeSkill - baseMeleeSkill) * 10) / 10;
  const dStr = Math.round((effectiveStrength - baseStrength) * 10) / 10;
  const dAgi = Math.round((effectiveAgility - baseAgility) * 10) / 10;
  const deltaParts = [];
  if (dShoot < 0) deltaParts.push(dShoot.toFixed(1) + ' Shoot');
  if (dMk < 0) deltaParts.push(dMk.toFixed(1) + ' Marks');
  if (dArchery < 0) deltaParts.push(dArchery.toFixed(1) + ' Archery');
  if (dThrow < 0) deltaParts.push(dThrow.toFixed(1) + ' Throw');
  if (dMelee < 0) deltaParts.push(dMelee.toFixed(1) + ' Melee');
  if (dStr < 0) deltaParts.push(dStr.toFixed(1) + ' Str');
  if (dAgi < 0) deltaParts.push(dAgi.toFixed(1) + ' Agi');
  if (extraSwayMult > 1.02) deltaParts.push(extraSwayMult.toFixed(2) + 'x Sway');
  if (recoilRecoveryMult < 0.98) deltaParts.push(Math.round(recoilRecoveryMult * 100) + '% Recoil');
  if (canAct && actionSpeedMult < 0.98) deltaParts.push(Math.round(actionSpeedMult * 100) + '% Spd');
  if (reactDelayAddSec >= 0.01) deltaParts.push('+' + reactDelayAddSec.toFixed(2) + 's React');
  const driverNames = drivers.map((d) => d.label);
  const deltaSummary = !canAct
    ? (isDead ? 'Dead (KIA) — 0% Capabilities' : isUnconscious ? 'Unconscious — Dropped Prone, 0% Capabilities' : 'Stunned (' + (med.stunRemainingSec || 0).toFixed(1) + 's) — Incapacitated')
    : (deltaParts.length > 0
        ? 'Modifiers: ' + deltaParts.join(', ') + (driverNames.length > 0 ? ' (' + driverNames.join(' + ') + ')' : '')
        : 'No active capability penalties');

  const baseEndurance = clamp(Number.isFinite(combatant?.endurance) ? combatant.endurance : (spSpec.defaultEndurance ?? 5), 1, 10);
  return {
    consciousness: med.consciousness,
    canAct,
    canMove,
    canSprint: canAct && canSprintLimb && !med.paralyzed && !med.legsDisabled && fCaps.canSprint,
    sprintThrottled: fCaps.sprintThrottled,
    maxPosture,
    usablePostures,
    moveLimbSpeedMult,
    amputatedLimbs: limbStats.amputated,
    lostArms: limbStats.lostArms,
    lostLegs: limbStats.lostLegs,
    dominantArmLost,
    canUseTwoHanded,
    canUseOffhandShield,
    canUseOneHanded,
    reloadTimeMult,
    baseEndurance,
    baseSkill,
    effectiveSkill,
    baseMarksmanship,
    effectiveMarksmanship,
    baseArcherySkill,
    effectiveArcherySkill,
    baseThrowSkill,
    effectiveThrowSkill,
    baseMeleeSkill,
    effectiveMeleeSkill,
    baseStrength,
    effectiveStrength,
    baseAgility,
    effectiveAgility,
    extraSwayMult,
    recoilRecoveryMult,
    medActionSpeedMult,
    actionSpeedMult,
    speedByDomain,
    encumbrance,
    fatigue: fCaps,
    conditions: condAgg,
    cyberware: cw,
    reactDelayAddSec,
    drivers,
    deltaSummary,
    suppressionPct: med.suppressionPct || 0,
    suppressionTier: suppTier,
    sanityPct: med.sanityPct ?? 100,
    insanityTier: sanTier,
    isBurning: (med.activeBurns || []).length > 0,
    isEncumbered: encumbrance.loadRatio > 1.2,
    isImpaired:
      totalSkillPen >= 0.4 ||
      strMult < 0.95 ||
      agiMult < 0.92 ||
      med.paralyzed ||
      med.legsDisabled ||
      med.armsDisabled ||
      limbStats.amputated.length > 0 ||
      med.wounds.length > 0 ||
      (med.activeBurns || []).length > 0 ||
      condAgg.conditions.length > 0 ||
      fCaps.isGassed ||
      fCaps.fatigue.aerobicFatiguePct >= 45 ||
      fCaps.fatigue.adrenalineCrashPct >= 18
  };
}

export function buildEffectiveCombatant(combatant, dbOrCarried = null) {
  if (!combatant) return combatant;
  const caps = computeEffectiveCapabilities(combatant, dbOrCarried);
  return Object.assign({}, combatant, {
    skill: caps.effectiveSkill,
    marksmanship: caps.effectiveMarksmanship,
    archerySkill: caps.effectiveArcherySkill,
    throwSkill: caps.effectiveThrowSkill,
    meleeSkill: caps.effectiveMeleeSkill,
    strength: caps.effectiveStrength,
    agility: caps.effectiveAgility,
    _medCaps: caps
  });
}
