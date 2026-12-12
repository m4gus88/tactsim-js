/**
 * Environmental Hazards Physics, Chemistry, Electrocution, Radiation & Toxicology Engine (zero DOM).
 * Models:
 *   1. Chemical & Acid/Alkali Burns (coagulation vs liquefaction necrosis, HF hypocalcemia, WP pyrophoric)
 *   2. Electric Shock & Electrocution (Ohm's Law wet/dry impedance, IEC 60479-1 current zones, Joule heating + arc flash)
 *   3. Ionizing Radiation & Fallout (inverse-square dose rate, HVL cover shielding, ARS dose accumulation in Gy)
 *   4. Toxic Gas Plumes (Haber's Law C·t inhalation gated by PPE gas mask/SCBA, Riot/Choking/Asphyxiant/Nerve)
 *   5. Cryogenic / Contact Frostbite & Biohazard / Envenomation
 */

import { evaluateBurnTerminal, computeZoneBurnTbsa } from './burns.js';
import { addOrUpdateCondition } from './conditions.js';
import { getEffectiveObstacleParams, isObstacleBlockingAtT } from './cover-damage.js';
import { getGameSettings, scaleEventProb } from './settings.js';

function addHazardCondition(combatant, opts) {
  if (!combatant?.medical) return;
  combatant.medical.conditions = addOrUpdateCondition(combatant.medical.conditions || [], opts);
}

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function round1(v) {
  return Math.round((Number(v) || 0) * 10) / 10;
}

function round2(v) {
  return Math.round((Number(v) || 0) * 100) / 100;
}

function round3(v) {
  return Math.round((Number(v) || 0) * 1000) / 1000;
}

/**
 * Combatant Hazmat & Respiratory PPE Presets (`combatant.ppeGear`).
 */
export const PPE_PROTECTION_PRESETS = {
  none: {
    key: 'none',
    label: 'None (Standard Uniform)',
    shortLabel: 'No PPE',
    chemAtten: 1.0,
    gasPen: 1.0,
    eyeSeal: false,
    elecInsulOhm: 150,
    flashMult: 1.0,
    alphaBlock: 0.15,
    betaBlock: 0.25,
    frostAtten: 1.0
  },
  half_respirator: {
    key: 'half_respirator',
    label: 'N95 / Half-Face Respirator',
    shortLabel: 'Half-Resp',
    chemAtten: 0.94,
    gasPen: 0.55,
    particulatePen: 0.12,
    eyeSeal: false,
    elecInsulOhm: 300,
    flashMult: 0.92,
    alphaBlock: 0.88,
    betaBlock: 0.35,
    frostAtten: 0.95
  },
  gasmask: {
    key: 'gasmask',
    label: 'Full-Face CBRN Gas Mask (Filter)',
    shortLabel: 'Gas Mask',
    chemAtten: 0.85,
    gasPen: 0.012,
    particulatePen: 0.005,
    eyeSeal: true,
    elecInsulOhm: 450,
    flashMult: 0.78,
    alphaBlock: 0.99,
    betaBlock: 0.45,
    frostAtten: 0.90
  },
  hazmat_scba: {
    key: 'hazmat_scba',
    label: 'Level-A Hazmat Suit + SCBA',
    shortLabel: 'Hazmat+SCBA',
    chemAtten: 0.04,
    gasPen: 0.0,
    particulatePen: 0.0,
    eyeSeal: true,
    elecInsulOhm: 4500,
    flashMult: 0.48,
    alphaBlock: 1.0,
    betaBlock: 0.85,
    frostAtten: 0.35
  },
  arc_insulated: {
    key: 'arc_insulated',
    label: 'Dielectric Arc-Flash Suit & Boots',
    shortLabel: 'Arc/Dielectric',
    chemAtten: 0.55,
    gasPen: 1.0,
    particulatePen: 0.85,
    eyeSeal: false,
    vacuumSealed: false,
    elecInsulOhm: 18000,
    flashMult: 0.18,
    alphaBlock: 0.45,
    betaBlock: 0.65,
    frostAtten: 0.65
  },
  eva_suit: {
    key: 'eva_suit',
    label: 'Sealed EVA / Vacuum Vacc-Suit',
    shortLabel: 'EVA Suit',
    chemAtten: 0.02,
    gasPen: 0.0,
    particulatePen: 0.0,
    eyeSeal: true,
    vacuumSealed: true,
    elecInsulOhm: 6500,
    flashMult: 0.40,
    alphaBlock: 1.0,
    betaBlock: 0.92,
    frostAtten: 0.12
  }
};

export function getCombatantPpeSpec(combatant) {
  const key = combatant?.ppeGear;
  return PPE_PROTECTION_PRESETS[key] || PPE_PROTECTION_PRESETS.none;
}

/**
 * 1. Chemical & Acid / Alkali Burn Presets
 */
export const HAZARD_CHEMICAL_PRESETS = {
  sulfuric_acid: {
    key: 'sulfuric_acid',
    label: 'Sulfuric Acid (98% H2SO4)',
    mode: 'acid',
    kinetics: 'coagulation_sqrt',
    rateK: 0.62,
    concentrationDefault: 0.98,
    airwayVapor: 0.18,
    cardiacRisk: 0,
    reignites: false,
    note: 'Coagulation necrosis + exothermic dehydration'
  },
  hydrochloric_acid: {
    key: 'hydrochloric_acid',
    label: 'Hydrochloric Acid (37% HCl)',
    mode: 'acid',
    kinetics: 'coagulation_sqrt',
    rateK: 0.40,
    concentrationDefault: 0.37,
    airwayVapor: 0.35,
    cardiacRisk: 0,
    reignites: false,
    note: 'Fuming acid mist irritates lungs and eyes'
  },
  hydrofluoric_acid: {
    key: 'hydrofluoric_acid',
    label: 'Hydrofluoric Acid (HF Deep Tissue)',
    mode: 'acid',
    kinetics: 'linear',
    rateK: 0.72,
    concentrationDefault: 0.50,
    airwayVapor: 0.25,
    cardiacRisk: 0.85,
    reignites: false,
    note: 'Deep fluoride penetration causes hypocalcemia & cardiac arrest'
  },
  caustic_lye: {
    key: 'caustic_lye',
    label: 'Sodium Hydroxide / Lye (Alkali)',
    mode: 'alkali',
    kinetics: 'linear',
    rateK: 0.68,
    concentrationDefault: 0.70,
    airwayVapor: 0.12,
    cardiacRisk: 0,
    reignites: false,
    note: 'Liquefaction necrosis — deepens linearly until irrigated'
  },
  white_phosphorus: {
    key: 'white_phosphorus',
    label: 'White Phosphorus (WP Pyrophoric)',
    mode: 'acid_burn',
    kinetics: 'linear',
    rateK: 0.85,
    concentrationDefault: 1.0,
    airwayVapor: 0.45,
    cardiacRisk: 0.15,
    reignites: true,
    note: 'Reignites continuously in air + phosphoric acid necrosis'
  },
  mustard_agent: {
    key: 'mustard_agent',
    label: 'Sulfur Mustard (HD Vesicant)',
    mode: 'vesicant',
    kinetics: 'linear',
    rateK: 0.44,
    concentrationDefault: 0.85,
    airwayVapor: 0.60,
    cardiacRisk: 0,
    reignites: false,
    note: 'Deep blistering + severe bronchial mucosal sloughing'
  }
};

/**
 * 2. Electric Shock Presets
 */
export const HAZARD_ELECTRIC_PRESETS = {
  taser_50kv: { key: 'taser_50kv', label: 'CED / Stun Probe (50kV Pulsed, ~3 mA RMS)', voltageV: 110, pulseDuty: 0.12, isAc: true, durationDefaultSec: 5.0, internalHeatingMult: 0.02, arcRisk: false, overrideMa: 18 },
  mains_120: { key: 'mains_120', label: 'Residential Mains (120V AC)', voltageV: 120, isAc: true, durationDefaultSec: 2.0, internalHeatingMult: 0.15, arcRisk: false },
  mains_230: { key: 'mains_230', label: 'European / Utility Mains (230V AC)', voltageV: 230, isAc: true, durationDefaultSec: 2.0, internalHeatingMult: 0.25, arcRisk: false },
  industrial_480: { key: 'industrial_480', label: '3-Phase Industrial Rail / Panel (480V AC)', voltageV: 480, isAc: true, durationDefaultSec: 1.5, internalHeatingMult: 0.55, arcRisk: true },
  downed_line_4kv: { key: 'downed_line_4kv', label: 'Downed Distribution Line (4,160V AC)', voltageV: 4160, isAc: true, durationDefaultSec: 1.0, internalHeatingMult: 1.0, arcRisk: true },
  rail_hv_15kv: { key: 'rail_hv_15kv', label: 'Substation / Rail Catenary (15kV Arc)', voltageV: 15000, isAc: true, durationDefaultSec: 0.6, internalHeatingMult: 1.4, arcRisk: true }
};

/**
 * 3. Ionizing Radiation Presets
 */
export const HAZARD_RADIATION_PRESETS = {
  fallout_light: { key: 'fallout_light', label: 'Light Fallout Dust (0.25 Gy/hr)', doseRateGyHr: 0.25, alphaBetaDust: true },
  fallout_heavy: { key: 'fallout_heavy', label: 'Heavy Nuclear Fallout (1.5 Gy/hr)', doseRateGyHr: 1.5, alphaBetaDust: true },
  damaged_isotope: { key: 'damaged_isotope', label: 'Unshielded Co-60 / Cs-137 Source (6 Gy/hr @ 1m)', doseRateGyHr: 6.0, alphaBetaDust: false },
  reactor_breach: { key: 'reactor_breach', label: 'Core Breach / Criticality Flash (24 Gy/hr @ 1m)', doseRateGyHr: 24.0, alphaBetaDust: true }
};

/**
 * 4. Toxic Gas & Aerosol Agent Presets (compatible with `smokeClouds[]`)
 */
export const HAZARD_GAS_PRESETS = {
  none: { key: 'none', label: 'Non-Toxic Smoke Only', category: 'none', lc50MgMinM3: Infinity, ict50MgMinM3: Infinity, nominalMgM3: 0 },
  riot_cs: { key: 'riot_cs', label: 'CS Tear Gas (Riot Control)', category: 'riot', nominalMgM3: 180, ict50MgMinM3: 4, lc50MgMinM3: 25000, affectsEyes: true },
  choking_cl2: { key: 'choking_cl2', label: 'Chlorine Gas (Choking / Alveolar)', category: 'choking', nominalMgM3: 1200, ict50MgMinM3: 45, lc50MgMinM3: 19000, affectsEyes: true },
  asphyx_co: { key: 'asphyx_co', label: 'Carbon Monoxide / HCN Smoke', category: 'asphyxiant', nominalMgM3: 2800, ict50MgMinM3: 400, lc50MgMinM3: 32000, affectsEyes: false },
  nerve_sarin: { key: 'nerve_sarin', label: 'Sarin (GB Nerve Agent)', category: 'nerve', nominalMgM3: 120, ict50MgMinM3: 10, lc50MgMinM3: 70, affectsEyes: true },
  nerve_vx: { key: 'nerve_vx', label: 'VX Vapor / Aerosol (Persistent Nerve)', category: 'nerve', nominalMgM3: 85, ict50MgMinM3: 5, lc50MgMinM3: 30, affectsEyes: true }
};

/**
 * 5. Cryogenic & Biohazard Presets
 */
export const HAZARD_CRYO_PRESETS = {
  ln2_spill: { key: 'ln2_spill', label: 'Liquid Nitrogen (-196°C Cryo Spill)', tempC: -196, heatExtractKwM2: 42, note: 'Rapid flash freezing of extremities & cold shock' },
  lpg_jet: { key: 'lpg_jet', label: 'Pressurized Cryo Gas Jet (-80°C)', tempC: -80, heatExtractKwM2: 24, note: 'Severe conductive frostbite on exposed skin' },
  subzero_metal: { key: 'subzero_metal', label: 'Sub-Zero Immersion / Wet Freeze', tempC: -25, heatExtractKwM2: 14, note: 'Conductive freeze burn & core hypothermia' }
};

/**
 * Half-Value Layer thicknesses (mm) for gamma radiation attenuation through `db.map.obstacles`.
 */
const GAMMA_HVL_MM = {
  steel: 22,
  concrete: 62,
  brick: 78,
  masonry: 75,
  sandbag: 95,
  earth: 95,
  kevlar: 180,
  wood: 210,
  pine: 210,
  glass: 140
};

/**
 * Compute radiation transmission factor along a 2D ray between a source point `(sx, sy)` and target combatant `(tx, ty)`.
 */
export function computeRadiationCoverAttenuation(sourcePos, targetPos, obstacles = []) {
  if (!sourcePos || !targetPos || !Array.isArray(obstacles) || obstacles.length === 0) return 1.0;
  let atten = 1.0;
  const rdx = targetPos.xM - sourcePos.xM;
  const rdy = targetPos.yM - sourcePos.yM;
  if (Math.hypot(rdx, rdy) < 0.1) return 1.0;

  for (const obs of obstacles) {
    const eff = getEffectiveObstacleParams(obs);
    if (eff.effHeightTier === 'low') continue; // Low waist cover lets gamma scatter over standing/chest
    const wdx = obs.x2M - obs.x1M;
    const wdy = obs.y2M - obs.y1M;
    const denom = rdx * wdy - rdy * wdx;
    if (Math.abs(denom) < 1e-8) continue;
    const qpx = obs.x1M - sourcePos.xM;
    const qpy = obs.y1M - sourcePos.yM;
    const u = (qpx * wdy - qpy * wdx) / denom;
    const v = (qpx * rdy - qpy * rdx) / denom;
    if (u > 0.01 && u < 0.99 && v >= 0 && v <= 1 && isObstacleBlockingAtT(obs, v)) {
      const hvlMm = GAMMA_HVL_MM[eff.material] || 95;
      const halfLives = (eff.effThicknessMm || 100) / hvlMm;
      atten *= Math.pow(0.5, halfLives);
    }
  }
  return clamp(atten, 0.01, 1.0);
}

/**
 * Evaluate Chemical / Acid / Alkali Burn outcome over `durationSec` on a zone.
 */
export function evaluateChemicalExposure({
  agentKey = 'sulfuric_acid',
  concentration = null,
  durationSec = 6.0,
  coverageMode = 'region',
  zoneName = 'Legs',
  customTbsaPct = null,
  target = null,
  unwashed = true
} = {}) {
  const preset = HAZARD_CHEMICAL_PRESETS[agentKey] || HAZARD_CHEMICAL_PRESETS.sulfuric_acid;
  const conc = clamp(Number.isFinite(Number(concentration)) && Number(concentration) > 0 ? Number(concentration) : preset.concentrationDefault, 0.05, 1.0);
  const dur = Math.max(0.1, Number(durationSec) || 1.0);
  const ppe = getCombatantPpeSpec(target);

  // Armor blocks splashes partially unless pooling or unsealed; Hazmat+SCBA blocks 96%
  const armorSplashAtten = target?.bodyArmor && target.bodyArmor !== 'none' && !['Legs', 'Right Leg', 'Left Leg', 'Head / Cranium'].includes(zoneName)
    ? 0.52
    : 1.0;
  const gs = getGameSettings();
  const hazScale = gs?.hazardSeverityScale ?? 1.0;
  const effExposureFactor = clamp(conc * ppe.chemAtten * armorSplashAtten, 0.01, 1.0);
  const timeTerm = preset.kinetics === 'coagulation_sqrt' ? Math.sqrt(dur) * 1.45 : dur;
  const rawDose = preset.rateK * effExposureFactor * timeTerm * hazScale;

  let degreeNum = 1;
  let degreeLabel = '1° Superficial Erythema';
  if (rawDose >= 3.2) {
    degreeNum = 4;
    degreeLabel = '4° Deep Liquefaction / Eschar';
  } else if (rawDose >= 1.35) {
    degreeNum = 3;
    degreeLabel = '3° Full-Thickness Chemical';
  } else if (rawDose >= 0.42) {
    degreeNum = 2;
    degreeLabel = '2° Partial-Thickness Blister';
  }

  const tbsaPct = round1(computeZoneBurnTbsa(zoneName, coverageMode, customTbsaPct) * clamp(effExposureFactor * 1.25, 0.25, 1.0));
  const fluidLeakMlSec = tbsaPct >= 5 && degreeNum >= 2 ? round2((tbsaPct / 15) * 0.85 * (degreeNum - 1)) : 0;
  const inhalSev = clamp(preset.airwayVapor * conc * ppe.gasPen * clamp(dur / 10, 0.15, 1.0), 0, 0.85);
  const cardiacLoadAdd = preset.cardiacRisk > 0 ? round1(preset.cardiacRisk * conc * ppe.chemAtten * clamp(dur / 4, 0.2, 2.5) * 32) : 0;

  const painAdd = Math.round(clamp(10 + rawDose * 14 + tbsaPct * 0.9, 6, 65));
  const incapPct = Math.round(clamp((degreeNum - 1) * 18 + tbsaPct * 1.35 + inhalSev * 45 + cardiacLoadAdd * 0.6, 5, 96));

  const flags = [`Chemical (${preset.label})`, degreeLabel];
  if (preset.kinetics === 'linear') flags.push('Progressive Alkali / Deep Penetration');
  if (preset.reignites) flags.push('Pyrophoric (Reignites in Air)');
  if (cardiacLoadAdd >= 8) flags.push('Hypocalcemic Cardiac Toxicity Risk');
  if (inhalSev >= 0.12) flags.push('Corrosive Vapor Inhalation');
  if (unwashed) flags.push('Active Unwashed Agent (Decon Required)');

  return {
    hazardKind: 'chemical',
    agentKey: preset.key,
    agentLabel: preset.label,
    hitZone: zoneName,
    label: `${preset.label} (${zoneName})`,
    degreeNum,
    degreeLabel,
    doseMetric: round2(rawDose),
    tbsaPct,
    fluidLeakMlSec,
    inhalSev: round2(inhalSev),
    cardiacLoadAdd,
    painAdd,
    incapPct,
    unwashed: Boolean(unwashed && ppe.chemAtten > 0.15),
    flags,
    specNote: preset.note
  };
}

/**
 * Convert chemical burn evaluation into a medical wound spec consumed by `applyWoundSpecToCombatant`.
 */
export function buildChemicalWoundSpec(chemRes) {
  if (!chemRes) return null;
  return {
    hitZone: chemRes.hitZone,
    label: chemRes.label,
    flags: chemRes.flags,
    bleedExtremityMlSec: 0,
    bleedPackableMlSec: 0,
    bleedInternalMlSec: chemRes.degreeNum >= 4 ? 0.6 : 0,
    burnFluidLossMlSec: chemRes.fluidLeakMlSec || 0,
    burnTbsaPct: chemRes.tbsaPct || 0,
    burnDegree: chemRes.degreeNum || 2,
    burnInhalationSev: chemRes.inhalSev || 0,
    pneumoAdd: chemRes.inhalSev >= 0.15 ? round2(chemRes.inhalSev * 0.45) : 0,
    cardiacAdd: chemRes.cardiacLoadAdd >= 10 ? round2(chemRes.cardiacLoadAdd * 0.012) : 0,
    concussionAdd: 0,
    painAdd: chemRes.painAdd || 18,
    paralyzed: false,
    legsDisabled: chemRes.hitZone.includes('Leg') && chemRes.degreeNum >= 3,
    armsDisabled: chemRes.hitZone.includes('Arm') && chemRes.degreeNum >= 3,
    lethalCns: false,
    incapCategory: chemRes.incapPct >= 55 ? 'shock' : 'stun',
    incapPct: chemRes.incapPct || 25,
    unconsciousPct: chemRes.degreeNum >= 4 || chemRes.cardiacLoadAdd >= 20 ? 35 : 5
  };
}

/**
 * 2. Evaluate Electric Shock / Electrocution via Ohm's Law & IEC 60479-1 thresholds.
 */
export function evaluateElectricShock({
  presetKey = null,
  voltageV = 230,
  durationSec = 1.5,
  isAc = true,
  wetnessPct = null,
  pathway = 'hand_foot',
  inWaterPool = false,
  target = null,
  stepVoltageFactor = 1.0
} = {}) {
  const preset = presetKey && HAZARD_ELECTRIC_PRESETS[presetKey] ? HAZARD_ELECTRIC_PRESETS[presetKey] : null;
  const baseV = preset ? preset.voltageV : Math.max(12, Number(voltageV) || 230);
  const gs = getGameSettings();
  const effV = baseV * clamp(stepVoltageFactor, 0.05, 1.0) * (gs?.hazardSeverityScale ?? 1.0);
  const dur = Math.max(0.05, Number(durationSec) || (preset?.durationDefaultSec ?? 1.5));
  const acFlag = preset ? Boolean(preset.isAc) : Boolean(isAc);

  const ppe = getCombatantPpeSpec(target);
  const wet = Number.isFinite(Number(wetnessPct))
    ? clamp(Number(wetnessPct), 0, 100)
    : clamp((inWaterPool ? 85 : (target?.medical?.wetnessPct || 0)), 0, 100);

  // Skin + internal body impedance (Ohm); breaks down above 600V!
  const pathBaseOhm = pathway === 'hand_hand' ? 1150 : (pathway === 'foot_foot' ? 1650 : 1250);
  const skinOhm = (1900 * (1 - 0.78 * (wet / 100))) * (effV >= 1000 ? 0.12 : effV >= 450 ? 0.42 : 1.0);
  const gearInsulOhm = ppe.elecInsulOhm * (effV >= 12000 ? 0.25 : 1.0) * (inWaterPool && ppe.key === 'none' ? 0.3 : 1.0);
  const totalZ = Math.max(260, pathBaseOhm * 0.45 + skinOhm + gearInsulOhm);

  const currentMa = preset?.overrideMa
    ? round1(preset.overrideMa * clamp(1200 / totalZ, 0.25, 1.6))
    : round1((effV / totalZ) * 1000);

  // DC requires ~3-4x higher current than 50/60Hz AC for ventricular fibrillation
  const acEquivMa = acFlag ? currentMa : currentMa * 0.30;
  const chargeEquiv = acEquivMa * Math.sqrt(Math.max(0.1, dur));

  let zoneClass = 'IEC Zone 1/2 (Startle / Tingling)';
  let letGoLocked = false;
  let respArrest = false;
  let vFibProbPct = 0;

  if (acEquivMa >= 12) {
    letGoLocked = true;
    zoneClass = 'IEC Zone 3 (Tetanic Lock — Cannot Release)';
  }
  if (acEquivMa >= 30 && dur >= 0.4) {
    respArrest = true;
    zoneClass = 'IEC Zone 3/4 (Diaphragmatic Respiratory Lock)';
  }
  if (chargeEquiv >= 65 && pathway !== 'foot_foot') {
    vFibProbPct = Math.round(clamp((chargeEquiv - 60) * 0.72, 8, 96));
    zoneClass = 'IEC Zone 4 (Ventricular Fibrillation Risk)';
  } else if (pathway === 'foot_foot' && acEquivMa >= 80) {
    vFibProbPct = Math.round(clamp((acEquivMa - 80) * 0.28, 4, 45));
  }

  // Deep Joule thermal heating E = I^2 * R_internal * t + Arc Flash at >= 480V
  const jouleKj = round2(((currentMa / 1000) ** 2) * 500 * dur * 0.001 * (preset?.internalHeatingMult ?? 1.0));
  const hasArcFlash = Boolean(preset?.arcRisk || effV >= 480);
  const rawArc = hasArcFlash
    ? evaluateBurnTerminal({
        heatFluxKwM2: clamp(45 + effV * 0.015, 50, 260) * ppe.flashMult,
        exposureSec: Math.min(1.2, dur),
        hitZone: 'Arms',
        coverageMode: effV >= 4000 ? 'aspect' : 'region',
        bodyArmorId: target?.bodyArmor || 'none',
        helmetId: target?.helmet || 'none',
        target
      })
    : null;
  const arcBurn = rawArc ? {
    degreeNum: rawArc.burnDegree || 2,
    degreeLabel: rawArc.trauma?.flags?.[0] || `${rawArc.burnDegree || 2}° Burn`,
    tbsaPct: rawArc.burnTbsaPct || 4.5,
    fluidLossMlSec: rawArc.burnFluidLossMlSec || 0
  } : null;

  const stunSec = round1(clamp(dur + (letGoLocked ? 4.5 : 1.5) + (jouleKj * 0.4), 1.5, 25));
  const painAdd = Math.round(clamp(12 + currentMa * 0.32 + jouleKj * 1.4, 8, 72));
  const incapPct = Math.round(clamp((letGoLocked ? 48 : 16) + (respArrest ? 26 : 0) + vFibProbPct * 0.45 + jouleKj * 0.8, 10, 99));

  const flags = [`Electric Shock (${Math.round(effV)}V ${acFlag ? 'AC' : 'DC'}, ${currentMa} mA)`, zoneClass];
  if (letGoLocked) flags.push('Tetanic Muscle Lockout');
  if (respArrest) flags.push('Respiratory Muscle Tetany');
  if (vFibProbPct >= 25) flags.push(`Ventricular Fibrillation Risk (${vFibProbPct}%)`);
  if (hasArcFlash && arcBurn) flags.push(`Arc Flash Burn (${arcBurn.degreeLabel}, ${arcBurn.tbsaPct}% TBSA)`);
  if (jouleKj >= 8) flags.push(`Internal Joule Heating (${jouleKj} kJ)`);

  return {
    hazardKind: 'electric',
    label: preset ? preset.label : `${Math.round(effV)}V Electric Shock (${currentMa} mA)`,
    voltageV: round1(effV),
    currentMa,
    acEquivMa: round1(acEquivMa),
    totalImpedanceOhm: Math.round(totalZ),
    wetnessUsedPct: Math.round(wet),
    zoneClass,
    letGoLocked,
    respArrest,
    vFibProbPct,
    jouleKj,
    arcBurn,
    stunSec,
    painAdd,
    incapPct,
    flags
  };
}

export function buildElectricWoundSpec(elecRes, rng = Math.random) {
  if (!elecRes) return null;
  const trigVFib = elecRes.vFibProbPct > 0 && rng() * 100 < elecRes.vFibProbPct;
  const internalBleed = elecRes.jouleKj >= 12 ? round2(clamp((elecRes.jouleKj - 10) * 0.08, 0.2, 4.5)) : 0;
  return {
    hitZone: elecRes.arcBurn ? 'Thorax & Extremities' : 'Neuromuscular Pathway',
    label: elecRes.label,
    flags: trigVFib ? [...elecRes.flags, 'CARDIAC ARREST (Ventricular Fibrillation)'] : elecRes.flags,
    bleedExtremityMlSec: 0,
    bleedPackableMlSec: 0,
    bleedInternalMlSec: internalBleed,
    burnFluidLossMlSec: elecRes.arcBurn?.fluidLossMlSec || 0,
    burnTbsaPct: elecRes.arcBurn?.tbsaPct || 0,
    burnDegree: elecRes.arcBurn?.degreeNum || 0,
    pneumoAdd: elecRes.respArrest ? 0.18 : 0,
    cardiacAdd: trigVFib ? 0.85 : (elecRes.vFibProbPct >= 20 ? 0.22 : 0),
    concussionAdd: Math.round(clamp(elecRes.acEquivMa * 0.25, 0, 35)),
    painAdd: elecRes.painAdd,
    paralyzed: elecRes.jouleKj >= 45,
    legsDisabled: false,
    armsDisabled: elecRes.letGoLocked && elecRes.jouleKj >= 6,
    lethalCns: false,
    incapCategory: trigVFib ? 'shock' : 'stun',
    incapPct: trigVFib ? 98 : elecRes.incapPct,
    unconsciousPct: trigVFib ? 95 : (elecRes.respArrest ? 55 : 15)
  };
}

/**
 * 3. Evaluate Ionizing Radiation Exposure (Gy) -> ARS Syndrome Progression
 */
export function evaluateRadiationExposure({
  doseGy = null,
  doseRateGyHr = 2.0,
  exposureSec = 30.0,
  alphaBetaDust = false,
  coverAtten = 1.0,
  target = null
} = {}) {
  const ppe = getCombatantPpeSpec(target);
  const rawGy = Number.isFinite(Number(doseGy)) && Number(doseGy) >= 0
    ? Number(doseGy)
    : Math.max(0, Number(doseRateGyHr) || 0) * (Math.max(0, Number(exposureSec) || 0) / 3600);

  // Gamma penetrates armor; fallout dust skin/inhaled fraction gated by mask/suit
  const gs = getGameSettings();
  const armorGammaAtten = target?.bodyArmor === 'steel_iii' || target?.bodyArmor === 'ceramic_iv' ? 0.90 : 1.0;
  const effGy = round3(rawGy * clamp(coverAtten, 0.01, 1.0) * armorGammaAtten * (gs?.hazardSeverityScale ?? 1.0));

  let arsPhase = 'Subclinical Exposure';
  let syndromeKey = null;
  let sev = 'mild';
  if (effGy >= 10.0) {
    arsPhase = 'Cerebrovascular / CNS ARS (> 10 Gy — Lethal)';
    syndromeKey = 'ars_cns';
    sev = 'severe';
  } else if (effGy >= 6.0) {
    arsPhase = 'Gastrointestinal ARS (6–10 Gy — Critical)';
    syndromeKey = 'ars_gi';
    sev = 'severe';
  } else if (effGy >= 2.0) {
    arsPhase = 'Hematopoietic ARS (2–6 Gy — Severe Marrow Injury)';
    syndromeKey = 'ars_hematopoietic';
    sev = effGy >= 4.0 ? 'severe' : 'moderate';
  } else if (effGy >= 0.7) {
    arsPhase = 'Prodromal ARS (0.7–2 Gy — Nausea / Fatigue)';
    syndromeKey = 'ars_prodromal';
    sev = effGy >= 1.3 ? 'moderate' : 'mild';
  }

  const skinBetaBurn = alphaBetaDust && effGy >= 0.5 && ppe.betaBlock < 0.75;
  return {
    hazardKind: 'radiation',
    addedGy: effGy,
    arsPhase,
    syndromeKey,
    severity: sev,
    dustContaminated: Boolean(alphaBetaDust && ppe.alphaBlock < 0.95),
    skinBetaBurn
  };
}

export function applyRadiationDoseToCombatant(combatant, radRes, clockSec = 0) {
  if (!combatant?.medical || !radRes || radRes.addedGy <= 0) return null;
  const med = combatant.medical;
  const prevGy = Number(med.radiationDoseGy) || 0;
  const totalGy = round3(prevGy + radRes.addedGy);
  med.radiationDoseGy = totalGy;
  if (radRes.dustContaminated) {
    med.radContaminated = true;
  }

  // Re-evaluate ARS threshold on total cumulative Gy
  const evalTotal = evaluateRadiationExposure({ doseGy: totalGy, target: combatant });
  if (evalTotal.syndromeKey) {
    addHazardCondition(combatant, {
      type: evalTotal.syndromeKey,
      severity: evalTotal.severity,
      isChronic: evalTotal.syndromeKey !== 'ars_prodromal',
      hours: evalTotal.syndromeKey === 'ars_prodromal' ? 24 : null
    });
  }
  if (totalGy >= 18) {
    // Immediate neurovascular shock on massive prompt criticality (> 18 Gy)
    med.painLoad = clamp((med.painLoad || 0) + 45, 0, 100);
    med.concussionLoad = clamp((med.concussionLoad || 0) + 55, 0, 100);
  }
  return { prevGy, totalGy, arsPhase: evalTotal.arsPhase, syndromeKey: evalTotal.syndromeKey };
}

/**
 * 4. Step Ongoing Map Environmental Hazards & Active Unwashed Chemicals on Encounter Clock (`dtSec`).
 */
export function stepCombatantEnvironmentalHazards({
  combatant,
  dtSec = 0,
  clockSec = 0,
  terrainFeatures = [],
  smokeClouds = [],
  obstacles = [],
  environment = null,
  rng = Math.random
}) {
  if (!combatant?.medical || dtSec <= 0 || combatant.medical.consciousness === 'dead') return [];
  const med = combatant.medical;
  if (!Array.isArray(med.activeHazards)) med.activeHazards = [];
  const events = [];
  const ppe = getCombatantPpeSpec(combatant);
  const pos = combatant.pos || { xM: 0, yM: 0 };

  // A) Step existing unwashed chemical/contamination hazards on body
  med.activeHazards.forEach((hz) => {
    if (hz.kind === 'chemical') {
      const chem = evaluateChemicalExposure({
        agentKey: hz.agentKey,
        concentration: hz.concentration || 0.9,
        durationSec: dtSec,
        coverageMode: hz.coverageMode || 'region',
        zoneName: hz.zoneName || 'Legs',
        target: combatant,
        unwashed: true
      });
      med.painLoad = clamp((med.painLoad || 0) + chem.painAdd * clamp(dtSec / 5, 0.05, 0.5), 0, 100);
      med.bloodLossMl = clamp((med.bloodLossMl || 0) + chem.fluidLeakMlSec * dtSec, 0, med.bloodVolumeMaxMl || 5500);
      if (chem.cardiacLoadAdd > 0) {
        med.cardiacLoad = clamp((med.cardiacLoad || 0) + chem.cardiacLoadAdd * 0.008 * dtSec, 0, 1.0);
      }
      if (chem.inhalSev > 0.05) {
        med.pneumoSeverity = clamp((med.pneumoSeverity || 0) + chem.inhalSev * 0.03 * dtSec, 0, 0.95);
      }
      hz.elapsedSec = round2((hz.elapsedSec || 0) + dtSec);
    }
  });

  // Rad fallout dust contamination slowly adds beta/skin dose until washed
  if (med.radContaminated) {
    applyRadiationDoseToCombatant(combatant, { addedGy: 0.08 * (dtSec / 3600), dustContaminated: false }, clockSec);
  }

  // B) Check Hazardous Ground Terrain Zones combatant is currently standing inside
  (terrainFeatures || []).forEach((tf) => {
    if (!tf || !Array.isArray(tf.pts)) return;
    const tType = tf.type;
    if (!['acid_pool', 'electrified_water', 'rad_hotspot', 'cryo_spill', 'bio_sludge'].includes(tType)) return;
    const r = Math.max(0.4, Number(tf.radiusM) || 2.5);
    const hit = tf.pts.some((p) => Math.hypot(pos.xM - p.xM, pos.yM - p.yM) <= r);
    if (!hit) return;

    const isProne = combatant.posture === 'Prone';
    if (tType === 'acid_pool') {
      const chemRes = evaluateChemicalExposure({
        agentKey: tf.hazardAgent || 'sulfuric_acid',
        concentration: tf.hazardIntensity || 0.85,
        durationSec: dtSec,
        coverageMode: isProne ? 'whole_facing' : 'region',
        zoneName: isProne ? 'Thorax (Center Mass)' : 'Legs',
        target: combatant,
        unwashed: true
      });
      med.painLoad = clamp((med.painLoad || 0) + chemRes.painAdd * clamp(dtSec / 4, 0.08, 0.6), 0, 100);
      med.bloodLossMl = clamp((med.bloodLossMl || 0) + chemRes.fluidLeakMlSec * dtSec, 0, med.bloodVolumeMaxMl || 5500);
      if (!med.activeHazards.some((h) => h.sourceId === tf.id)) {
        med.activeHazards.push({
          id: 'hz_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
          sourceId: tf.id,
          kind: 'chemical',
          agentKey: chemRes.agentKey,
          label: chemRes.agentLabel,
          zoneName: chemRes.hitZone,
          concentration: tf.hazardIntensity || 0.85,
          coverageMode: isProne ? 'whole_facing' : 'region',
          elapsedSec: dtSec
        });
      }
      events.push({ kind: 'acid_pool', label: chemRes.agentLabel });
    } else if (tType === 'electrified_water') {
      const nearestDist = tf.pts.reduce((mn, p) => Math.min(mn, Math.hypot(pos.xM - p.xM, pos.yM - p.yM)), Infinity);
      const stepFactor = clamp(1 - (nearestDist / (r * 1.15)) * 0.65, 0.25, 1.0);
      const elec = evaluateElectricShock({
        voltageV: tf.hazardVoltageV || 400,
        durationSec: dtSec,
        isAc: true,
        wetnessPct: 90,
        inWaterPool: true,
        stepVoltageFactor: stepFactor,
        target: combatant
      });
      med.wetnessPct = Math.max(med.wetnessPct || 0, 65);
      med.painLoad = clamp((med.painLoad || 0) + elec.painAdd * clamp(dtSec / 1.5, 0.25, 1.0), 0, 100);
      if (elec.letGoLocked && med.consciousness === 'conscious') {
        med.consciousness = 'stunned';
        med.stunRemainingSec = Math.max(med.stunRemainingSec || 0, Math.min(4.0, elec.stunSec));
      }
      if (elec.vFibProbPct > 0 && rng() * 100 < elec.vFibProbPct * clamp(dtSec / 1.5, 0.25, 1.0)) {
        med.cardiacLoad = clamp((med.cardiacLoad || 0) + 0.85, 0, 1.0);
        med.consciousness = 'unconscious';
        combatant.posture = 'Prone';
      }
      events.push({ kind: 'electrified_water', label: `${Math.round(elec.voltageV)}V Shock (${elec.currentMa} mA)` });
    } else if (tType === 'rad_hotspot') {
      const origin = tf.pts[0];
      const dist = Math.max(0.5, Math.hypot(pos.xM - origin.xM, pos.yM - origin.yM));
      const invSq = 1 / Math.max(0.25, dist * dist);
      const coverAtten = computeRadiationCoverAttenuation(origin, pos, obstacles);
      const rateGyHr = (tf.hazardDoseGyHr || 8.0) * invSq;
      const rad = evaluateRadiationExposure({
        doseRateGyHr: rateGyHr,
        exposureSec: dtSec,
        alphaBetaDust: true,
        coverAtten,
        target: combatant
      });
      applyRadiationDoseToCombatant(combatant, rad, clockSec);
      events.push({ kind: 'rad_hotspot', label: `${(med.radiationDoseGy || 0).toFixed(2)} Gy` });
    } else if (tType === 'cryo_spill') {
      const chillC = 0.22 * ppe.frostAtten * dtSec;
      med.coreTempC = clamp((med.coreTempC ?? 37.0) - chillC, 22.0, 43.0);
      med.painLoad = clamp((med.painLoad || 0) + 12 * ppe.frostAtten * clamp(dtSec, 0.1, 1.0), 0, 100);
      if (ppe.frostAtten > 0.5 && dtSec >= 0.8) {
        addHazardCondition(combatant, {
          type: 'frostbite_injury',
          severity: isProne ? 'severe' : 'moderate',
          isChronic: false,
          hours: 6.0
        });
      }
      events.push({ kind: 'cryo_spill', label: 'Cryo Freeze' });
    } else if (tType === 'bio_sludge') {
      if (ppe.chemAtten > 0.2) {
        addHazardCondition(combatant, {
          type: 'bio_contamination',
          severity: isProne ? 'moderate' : 'mild',
          isChronic: false,
          hours: 12.0
        });
      }
      events.push({ kind: 'bio_sludge', label: 'Biohazard Exposure' });
    }
  });

  // C) Check Toxic Gas Plumes carried by `smokeClouds[]`
  (smokeClouds || []).forEach((sc) => {
    if (!sc || sc.dissipated || !sc.toxicAgent || sc.toxicAgent === 'none') return;
    const gas = HAZARD_GAS_PRESETS[sc.toxicAgent];
    if (!gas || gas.category === 'none') return;
    const dist = Math.hypot(pos.xM - (sc.xM || 0), pos.yM - (sc.yM || 0));
    const effR = (sc.baseRadiusM || 5.5) * 1.35;
    if (dist > effR) return;

    const concFrac = clamp(1 - (dist / effR) * 0.65, 0.2, 1.0);
    const inhaledFrac = ppe.gasPen;
    const eyeExposed = gas.affectsEyes && !ppe.eyeSeal;
    const ctDose = gas.nominalMgM3 * concFrac * (dtSec / 60) * inhaledFrac;

    if (gas.category === 'riot') {
      if (eyeExposed || inhaledFrac > 0.05) {
        addHazardCondition(combatant, {
          type: 'chem_ocular_irritation',
          severity: concFrac > 0.6 ? 'severe' : 'moderate',
          isChronic: false,
          hours: 0.45
        });
        med.painLoad = clamp((med.painLoad || 0) + 18 * concFrac * clamp(dtSec, 0.1, 1.0), 0, 100);
      }
    } else if (gas.category === 'choking') {
      if (inhaledFrac > 0.01) {
        const sevAdd = (ctDose / Math.max(5, gas.ict50MgMinM3)) * 0.18;
        med.pneumoSeverity = clamp((med.pneumoSeverity || 0) + sevAdd, 0, 0.95);
        med.painLoad = clamp((med.painLoad || 0) + 12 * concFrac * inhaledFrac * clamp(dtSec, 0.1, 1.0), 0, 100);
      }
    } else if (gas.category === 'asphyxiant') {
      if (inhaledFrac > 0.01) {
        const toxAdd = (ctDose / Math.max(20, gas.ict50MgMinM3)) * 0.45;
        med.hypoxiaPoisonLoad = clamp((med.hypoxiaPoisonLoad || 0) + toxAdd, 0, 1.0);
        addHazardCondition(combatant, {
          type: 'co_cyanide_hypoxia',
          severity: med.hypoxiaPoisonLoad > 0.55 ? 'severe' : 'moderate',
          isChronic: false,
          hours: 2.0
        });
      }
    } else if (gas.category === 'nerve') {
      // VX penetrates skin too unless hazmat suit sealed!
      const skinPerc = gas.key === 'nerve_vx' ? ppe.chemAtten * 0.35 : 0;
      const effPen = clamp(Math.max(inhaledFrac, skinPerc), 0, 1);
      if (effPen > 0.005) {
        const nerveCt = gas.nominalMgM3 * concFrac * (dtSec / 60) * effPen;
        const nerveAdd = (nerveCt / Math.max(2, gas.ict50MgMinM3)) * 0.65;
        med.nerveToxLoad = clamp((med.nerveToxLoad || 0) + nerveAdd, 0, 1.0);
        med.pneumoSeverity = clamp((med.pneumoSeverity || 0) + nerveAdd * 0.45, 0, 0.95);
        addHazardCondition(combatant, {
          type: 'nerve_poisoning',
          severity: med.nerveToxLoad > 0.55 ? 'severe' : 'moderate',
          isChronic: false,
          hours: 4.0
        });
      }
    }
    events.push({ kind: 'toxic_gas', label: gas.label });
  });

  // D) Check Vacuum / Thin Atmosphere Hypoxia & Rapid Decompression (Armstrong limit < 65 hPa)
  const pHpa = Number.isFinite(Number(environment?.pressureHpa)) ? Math.max(0, Number(environment.pressureHpa)) : 1013.25;
  if (pHpa < 250 && med.consciousness !== 'dead') {
    const suitBreached = Boolean(ppe.vacuumSealed) && (med.wounds || []).some(
      (w) => !w.stoppedBy && /(Thorax|Chest|Abdomen|Head)/i.test(w.hitZone || '')
    );
    const hasSealedAir = Boolean(ppe.vacuumSealed) && !suitBreached;
    if (!hasSealedAir) {
      const vacSeverity = clamp((250 - pHpa) / 250, 0.15, 1.0);
      const isArmstrong = pHpa < 65; // Water boils at 37 C body temp below ~62.5 hPa -> rapid ebullism!
      const hypAdd = (isArmstrong ? 0.34 : 0.14) * vacSeverity * dtSec;
      med.hypoxiaPoisonLoad = clamp((med.hypoxiaPoisonLoad || 0) + hypAdd, 0, 1.0);
      if (isArmstrong) {
        med.pneumoSeverity = clamp((med.pneumoSeverity || 0) + 0.18 * vacSeverity * dtSec, 0, 0.95);
        med.painLoad = clamp((med.painLoad || 0) + 14 * vacSeverity * clamp(dtSec, 0.1, 1.0), 0, 100);
        med.coreTempC = clamp((med.coreTempC ?? 37.0) - 0.14 * dtSec, 22.0, 43.0);
      }
      addHazardCondition(combatant, {
        type: 'vacuum_ebullism',
        severity: isArmstrong ? 'severe' : 'moderate',
        isChronic: false,
        hours: 0.5
      });
      events.push({
        kind: 'vacuum_decompression',
        label: suitBreached
          ? `EVA Suit Breached (${Math.round(pHpa)} hPa)`
          : (isArmstrong ? `Vacuum Ebullism (${Math.round(pHpa)} hPa)` : `Severe Hypoxia (${Math.round(pHpa)} hPa)`)
      });
    }
  }

  return events;
}

/**
 * Flush / Decontaminate surface chemicals, riot agent residue, and radioactive fallout dust.
 */
export function decontaminateCombatant(combatant) {
  if (!combatant?.medical) return 0;
  const med = combatant.medical;
  const removed = (med.activeHazards || []).filter((h) => h.kind === 'chemical').length + (med.radContaminated ? 1 : 0);
  med.activeHazards = (med.activeHazards || []).filter((h) => h.kind !== 'chemical');
  med.radContaminated = false;
  med.wetnessPct = Math.max(med.wetnessPct || 0, 35);
  return removed;
}
