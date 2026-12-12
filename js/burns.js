import {
  TISSUE_PROPERTIES,
  BODY_ARMOR_PRESETS,
  HELMET_PRESETS,
  buildTissueStack,
  hitZoneMatchesArmorCover,
  formatMedicalDuration,
  formatHealingRange
} from './terminal.js';
import { getGameSettings, applyMedicalEraSurvivalCap, scaleSurvivalProb, scaleEventProb } from './settings.js';
import { interceptEnergyShield, computeCombatantCyberwareBonuses } from './scifi.js';

export const BURN_PRESETS = {
  flash_fire: { label: 'Flash Fire / Deflagration (1.0s)', heatFluxKwM2: 110, exposureSec: 1.0, coverage: 'aspect' },
  open_flame: { label: 'Sustained Flame / Fuel (5.0s)', heatFluxKwM2: 65, exposureSec: 5.0, coverage: 'region' },
  molotov_splash: { label: 'Molotov Cocktail Splash (6.0s)', heatFluxKwM2: 75, exposureSec: 6.0, coverage: 'aspect' },
  boiling_scald: { label: 'Boiling Steam / Liquid Scald (3.0s)', heatFluxKwM2: 45, exposureSec: 3.0, coverage: 'region' },
  hot_metal: { label: 'Hot Barrel / Metal Contact (1.5s)', heatFluxKwM2: 140, exposureSec: 1.5, coverage: 'spot' },
  arc_flash: { label: 'Arc Flash / Thermite Flare (0.8s)', heatFluxKwM2: 260, exposureSec: 0.8, coverage: 'region' }
};

export const BURN_COVERAGE_PRESETS = {
  spot: { label: 'Spot Contact (~1.5–3% TBSA)' },
  region: { label: 'Partial Limb / Region (~4.5–9% TBSA)' },
  aspect: { label: 'Exposed Half-Zone (Front/Back Max)' },
  whole_facing: { label: 'Whole Facing Body (~42% TBSA)' },
  custom: { label: 'Custom TBSA %' }
};

export const ZONE_TBSA_LIMITS = {
  'Head / Cranium': { maxTbsa: 9.0, spotTbsa: 1.5, regionTbsa: 4.5, aspectTbsa: 4.5, airwayFactor: 0.72 },
  'Neck': { maxTbsa: 2.0, spotTbsa: 1.0, regionTbsa: 1.5, aspectTbsa: 2.0, airwayFactor: 0.90 },
  'Thorax (Center Mass)': { maxTbsa: 18.0, spotTbsa: 2.5, regionTbsa: 6.0, aspectTbsa: 9.0, chestRestrict: true },
  'Abdomen / Pelvis': { maxTbsa: 18.0, spotTbsa: 2.5, regionTbsa: 6.0, aspectTbsa: 9.0 },
  'Arms': { maxTbsa: 18.0, spotTbsa: 2.0, regionTbsa: 4.5, aspectTbsa: 9.0, limb: 'arm' },
  'Right Arm': { maxTbsa: 9.0, spotTbsa: 1.5, regionTbsa: 4.5, aspectTbsa: 4.5, limb: 'arm' },
  'Left Arm': { maxTbsa: 9.0, spotTbsa: 1.5, regionTbsa: 4.5, aspectTbsa: 4.5, limb: 'arm' },
  'Legs': { maxTbsa: 36.0, spotTbsa: 3.0, regionTbsa: 9.0, aspectTbsa: 18.0, limb: 'leg' },
  'Right Leg': { maxTbsa: 18.0, spotTbsa: 2.5, regionTbsa: 6.5, aspectTbsa: 9.0, limb: 'leg' },
  'Left Leg': { maxTbsa: 18.0, spotTbsa: 2.5, regionTbsa: 6.5, aspectTbsa: 9.0, limb: 'leg' },
  'Front-Right Leg': { maxTbsa: 9.0, spotTbsa: 1.5, regionTbsa: 4.5, aspectTbsa: 6.0, limb: 'leg' },
  'Front-Left Leg': { maxTbsa: 9.0, spotTbsa: 1.5, regionTbsa: 4.5, aspectTbsa: 6.0, limb: 'leg' },
  'Rear-Right Leg': { maxTbsa: 12.0, spotTbsa: 2.0, regionTbsa: 5.5, aspectTbsa: 7.5, limb: 'leg' },
  'Rear-Left Leg': { maxTbsa: 12.0, spotTbsa: 2.0, regionTbsa: 5.5, aspectTbsa: 7.5, limb: 'leg' }
};

export const THERMAL_ARMOR_PROPS = {
  none: { flashAtten: 0.0, sustainedFactor: 1.0, meltRisk: false },
  gambeson: { flashAtten: 0.55, sustainedFactor: 0.52, meltRisk: false },
  stab_vest: { flashAtten: 0.74, sustainedFactor: 0.42, meltRisk: true },
  kevlar_iiia: { flashAtten: 0.80, sustainedFactor: 0.36, meltRisk: false },
  chainmail: { flashAtten: 0.45, sustainedFactor: 0.88, meltRisk: false },
  brigandine: { flashAtten: 0.82, sustainedFactor: 0.34, meltRisk: false },
  uhmwpe_iii: { flashAtten: 0.86, sustainedFactor: 0.28, meltRisk: true },
  steel_iii: { flashAtten: 0.94, sustainedFactor: 0.22, meltRisk: false },
  ceramic_iv: { flashAtten: 0.95, sustainedFactor: 0.20, meltRisk: false },
  plate_cuirass: { flashAtten: 0.94, sustainedFactor: 0.24, meltRisk: false },
  riot_helmet: { flashAtten: 0.72, sustainedFactor: 0.48, meltRisk: true },
  kevlar_ach: { flashAtten: 0.86, sustainedFactor: 0.30, meltRisk: false },
  uhmwpe_fast: { flashAtten: 0.84, sustainedFactor: 0.32, meltRisk: true },
  steel_ssh68: { flashAtten: 0.92, sustainedFactor: 0.26, meltRisk: false },
  titanium_altyn: { flashAtten: 0.95, sustainedFactor: 0.22, meltRisk: false },
  nasal_helm: { flashAtten: 0.82, sustainedFactor: 0.38, meltRisk: false },
  great_helm: { flashAtten: 0.94, sustainedFactor: 0.24, meltRisk: false }
};

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

export function getZoneTbsaSpec(hitZone) {
  if (!hitZone || hitZone === 'Miss') return null;
  if (ZONE_TBSA_LIMITS[hitZone]) return ZONE_TBSA_LIMITS[hitZone];
  const key = Object.keys(ZONE_TBSA_LIMITS).find((k) => hitZone.includes(k.split(' ')[0]));
  return key ? ZONE_TBSA_LIMITS[key] : { maxTbsa: 9.0, spotTbsa: 2.0, regionTbsa: 4.5, aspectTbsa: 9.0 };
}

export function computeZoneBurnTbsa(hitZone, coverageMode = 'region', customTbsaPct = null) {
  const spec = getZoneTbsaSpec(hitZone);
  if (!spec) return 0;
  if (coverageMode === 'custom' && Number.isFinite(customTbsaPct) && customTbsaPct > 0) {
    return Math.round(clamp(customTbsaPct, 0.5, 95) * 10) / 10;
  }
  if (coverageMode === 'spot') return spec.spotTbsa;
  if (coverageMode === 'whole_facing') return 42.0;
  if (coverageMode === 'aspect') return spec.aspectTbsa;
  return spec.regionTbsa;
}

export function computeBurnAreaStats(tbsaPct, target = null) {
  const pct = Math.max(0, Number(tbsaPct) || 0);
  const h = target && Number.isFinite(target.heightCm) ? Math.max(40, target.heightCm) : 175;
  const m = target && Number.isFinite(target.massKg) ? Math.max(4, target.massKg) : 78;
  // Mosteller BSA (m^2 -> cm^2), default 175cm/78kg ~ 19450 cm^2
  const bsaCm2 = Math.sqrt((h * m) / 3600) * 10000;
  const burnAreaCm2 = Math.round(bsaCm2 * (pct / 100));
  // Effective visual/projected patch radius scaled so ~42% TBSA covers facing torso/limbs cleanly
  const burnPatchRadiusCm = pct > 0
    ? Math.round(clamp(Math.sqrt(burnAreaCm2 / Math.PI) * 0.72, 2.5, 48) * 10) / 10
    : 0;
  return { burnAreaCm2, burnPatchRadiusCm };
}

/**
 * Evaluate non-penetrating Stoll-Chianta / Henriques thermal dose burn severity,
 * armor thermal shielding, Rule-of-Nines TBSA %, Parkland plasma loss,
 * inhalation injury, and Modified Baux prognosis across an SVG body zone.
 */
export function evaluateBurnTerminal({
  hitZone,
  zoneProfile = null,
  anatomyHits = [],
  target = null,
  heatFluxKwM2 = 75,
  exposureSec = 4.0,
  coverageMode = 'region',
  customTbsaPct = null,
  bodyArmorId = 'none',
  helmetId = 'none',
  airwayExposed = false
}) {
  if (!hitZone || hitZone === 'Miss') return null;
  const layers = zoneProfile
    ? buildTissueStack({ hitZone, zoneProfile, anatomyHits, angleOfFallDeg: 0, target })
    : [{ type: 'skin', label: 'Skin', thicknessCm: 0.25 }, { type: 'muscle', label: 'Skeletal Muscle', thicknessCm: 6.0 }];
  if (layers.length === 0) return null;

  const gs = getGameSettings();
  const qRaw = Math.max(1, (Number(heatFluxKwM2) || 60) * (gs?.hazardSeverityScale ?? 1.0));
  const tSec = Math.max(0.1, Number(exposureSec) || 1.0);
  const totalDepthCm = Math.round(layers.reduce((acc, l) => acc + l.thicknessCm, 0) * 10) / 10;
  const spec = getZoneTbsaSpec(hitZone);
  const tbsaPct = computeZoneBurnTbsa(hitZone, coverageMode, customTbsaPct);
  const { burnAreaCm2, burnPatchRadiusCm } = computeBurnAreaStats(tbsaPct, target);

  // Armor / Helmet thermal attenuation & heat soak
  let activeArmor = null;
  let thermalProp = THERMAL_ARMOR_PROPS.none;
  let armorKey = 'none';
  if (hitZone === 'Head / Cranium') {
    const hPreset = HELMET_PRESETS[helmetId];
    if (hPreset && hPreset.thicknessMm > 0) {
      activeArmor = hPreset;
      armorKey = helmetId;
      thermalProp = Number.isFinite(hPreset.flashAtten)
        ? { flashAtten: hPreset.flashAtten, sustainedFactor: hPreset.sustainedFactor ?? 0.35, meltRisk: Boolean(hPreset.meltRisk) }
        : (THERMAL_ARMOR_PROPS[helmetId] || THERMAL_ARMOR_PROPS.kevlar_ach);
    }
  } else {
    const bPreset = BODY_ARMOR_PRESETS[bodyArmorId];
    if (bPreset && bPreset.thicknessMm > 0 && hitZoneMatchesArmorCover(hitZone, bPreset.covers)) {
      activeArmor = bPreset;
      armorKey = bodyArmorId;
      thermalProp = Number.isFinite(bPreset.flashAtten)
        ? { flashAtten: bPreset.flashAtten, sustainedFactor: bPreset.sustainedFactor ?? 0.35, meltRisk: Boolean(bPreset.meltRisk) }
        : (THERMAL_ARMOR_PROPS[bodyArmorId] || THERMAL_ARMOR_PROPS.kevlar_iiia);
    }
  }

  let armorResult = null;
  let qEff = qRaw;
  let effectiveExposureSec = tSec;
  if (activeArmor) {
    const soakFrac = clamp((tSec - 2.0) / 12.0, 0, 1);
    const trans = (1 - thermalProp.flashAtten) * (1 - soakFrac) + thermalProp.sustainedFactor * soakFrac;
    qEff = qRaw * trans;
    // Synthetics can melt onto skin under sustained high flux
    const melted = thermalProp.meltRisk && qRaw * tSec >= 240;
    if (melted) effectiveExposureSec = tSec * 1.35;
    armorResult = {
      label: activeArmor.label,
      penetrated: false,
      note: melted
        ? `Thermal Soak + Synthetic Melt (${Math.round(trans * 100)}% flux passed)`
        : `Thermal Shield (${Math.round((1 - trans) * 100)}% flux blocked)`
    };
  }

  // Critical skin threshold (~4 kW/m^2 continuous pain threshold)
  const netDoseKjM2 = Math.max(0, (qEff - 4.0) * effectiveExposureSec);

  if (netDoseKjM2 < 12) {
    return {
      isBurn: true,
      burnDegree: 0,
      burnTbsaPct: 0,
      exposedTbsaPct: tbsaPct,
      coverageMode,
      burnAreaCm2,
      burnPatchRadiusCm,
      burnFluidLossMlSec: 0,
      burnInhalationSev: 0,
      burnPainAdd: 0,
      heatFluxKwM2: qEff,
      exposureSec: tSec,
      netDoseKjM2: Math.round(netDoseKjM2),
      hitZone,
      organs: [],
      stoppedBy: activeArmor ? 'armor' : null,
      armorResult: activeArmor ? Object.assign({}, armorResult, { bfdMm: 0 }) : null,
      totalDepthCm,
      penetrationCm: 0,
      exited: false,
      totalEnergyDepositedJ: Math.round(netDoseKjM2 * tbsaPct * 1.8),
      totalCrushCm3: 0,
      maxTempCavityCm: 0,
      layers,
      layerResults: [],
      profile: [],
      trauma: { flags: [activeArmor ? 'Thermal Shielded (Uninjured)' : 'Sub-Threshold Heat'], bleedRate: 'None', incapacitation: 'No Burn Injury' },
      prognosis: {
        incapacitationPct: 1,
        incapacitationDriver: 'Brief Heat Exposure',
        criticalTimeSec: null,
        criticalTimeLabel: 'Non-Critical',
        stabilizationNote: 'No burn trauma',
        healingDaysMin: 0,
        healingDaysMax: 1,
        healingLabel: '0 days',
        survivalRates: { untreatedPct: 99, firstAidPct: 99, aidStationPct: 99, hospitalPct: 99 },
        flags: []
      }
    };
  }

  let burnDegree = 1;
  let degreeLabel = '1st-Degree (Superficial)';
  let burnDepthCm = 0.08;
  if (netDoseKjM2 >= 260) {
    burnDegree = 4;
    degreeLabel = '4th-Degree (Deep Char)';
    burnDepthCm = Math.min(totalDepthCm * 0.45, 1.8 + (netDoseKjM2 - 260) * 0.004);
  } else if (netDoseKjM2 >= 115) {
    burnDegree = 3;
    degreeLabel = '3rd-Degree (Full-Thickness)';
    burnDepthCm = 0.32 + ((netDoseKjM2 - 115) / 145) * 0.45;
  } else if (netDoseKjM2 >= 38) {
    burnDegree = 2;
    degreeLabel = '2nd-Degree (Partial-Thickness)';
    burnDepthCm = 0.12 + ((netDoseKjM2 - 38) / 77) * 0.18;
  }

  // Build thermally damaged anatomical layers matching burn depth
  const layerResults = [];
  const profile = [{ depthCm: 0, permRadiusCm: clamp(Math.sqrt(tbsaPct) * 0.9, 0.8, 4.2), tempRadiusCm: 0 }];
  let sCm = 0;
  for (const layer of layers) {
    if (sCm >= burnDepthCm) break;
    const startDepthCm = Math.round(sCm * 10) / 10;
    const tInfo = TISSUE_PROPERTIES[layer.type] || TISSUE_PROPERTIES.muscle;
    const penCm = Math.min(layer.thicknessCm, burnDepthCm - sCm);
    const endDepthCm = Math.round((startDepthCm + penCm) * 10) / 10;
    sCm = endDepthCm;

    let status = '1st-Deg Erythema';
    if (layer.type === 'skin') {
      status = burnDegree === 1 ? '1st-Deg Erythema' : burnDegree === 2 ? '2nd-Deg Blister / Dermis' : '3rd-Deg Eschar / Char';
    } else if (layer.type === 'bone' || layer.type === 'rib_bone') {
      status = burnDegree >= 4 ? 'Thermal Calcination' : 'Intact (Surface Heat)';
    } else {
      status = burnDegree >= 4 ? 'Deep Thermal Necrosis' : 'Thermal Edema / Coagulation';
    }

    const thermalWorkJ = Math.round(netDoseKjM2 * (tbsaPct * 0.018) * (penCm / Math.max(0.1, burnDepthCm)) * 10) / 10;
    layerResults.push({
      type: layer.type,
      label: layer.label,
      color: tInfo.color,
      startDepthCm,
      endDepthCm,
      thicknessCm: layer.thicknessCm,
      energyDepositedJ: thermalWorkJ,
      crushVolCm3: Math.round(penCm * tbsaPct * 0.45 * 10) / 10,
      tempCavityPeakCm: 0,
      exitVelMs: 0,
      status
    });
  }
  profile.push({ depthCm: Math.round(burnDepthCm * 10) / 10, permRadiusCm: 0.3, tempRadiusCm: 0 });

  // Clinical Burn Severity: Parkland Capillary Leak, Airway Inhalation, Pain & Modified Baux Score
  const deepTbsaPct = burnDegree >= 2 ? tbsaPct : 0;
  const targetMassKg = target && Number.isFinite(target.massKg) ? target.massKg : 78;
  // ~4 mL * kg * deepTBSA% across 8 hr acute shift; clinically serious capillary leak >= 10% TBSA
  const burnFluidLossMlSec = deepTbsaPct >= 10
    ? Math.round(clamp((4 * targetMassKg * deepTbsaPct) / (2 * 8 * 3600) * (burnDegree >= 3 ? 1.35 : 1.0), 0.04, 1.4) * 100) / 100
    : 0;

  // Head/Neck burns >= 2nd deg (unless wearing full great helm) risk glottic airway edema
  const helmStopsAirway = hitZone === 'Head / Cranium' && (armorKey === 'great_helm' || armorKey === 'titanium_altyn');
  const hasAirwayRisk = burnDegree >= 2 && (Boolean(airwayExposed) || (spec.airwayFactor && !helmStopsAirway));
  const burnInhalationSev = hasAirwayRisk
    ? clamp((spec.airwayFactor || 0.55) * (burnDegree === 2 ? 0.35 : 0.65), 0.15, 0.78)
    : (burnDegree >= 3 && spec.chestRestrict ? 0.25 : 0);

  // Acute sensory pain peaks in 2nd-degree exposed nerve endings; 3rd-degree chars core yet edges hurt intensely
  const painScale = burnDegree === 1 ? 0.65 : burnDegree === 2 ? 1.45 : burnDegree === 3 ? 1.15 : 1.35;
  const rawBurnPain = clamp(tbsaPct * painScale * 1.4 + (burnDegree >= 2 ? 8 : 4), 4, 72);
  const burnPainAdd = Math.round(clamp(rawBurnPain * (gs?.woundEffectsScale ?? 1.0), 0, 85));

  const burnArmsDisabled = burnDegree >= 3 && spec.limb === 'arm' && tbsaPct >= 4.0;
  const burnLegsDisabled = burnDegree >= 3 && spec.limb === 'leg' && tbsaPct >= 8.0;

  // Modified Baux Score: Age(baseline 28) + Deep TBSA% + 17*(Inhalation Injury)
  const baux = 28 + deepTbsaPct + (hasAirwayRisk ? 17 : 0);
  // Untreated lacks IV resuscitation & sterile dressings -> steep mortality curve above ~25% TBSA
  const pHospSurv = clamp(1 / (1 + Math.exp((baux - 108) / 13.5)), 0.02, 0.99);
  const pAidSurv = clamp(1 / (1 + Math.exp((baux - 92) / 13.0)), 0.01, 0.99);
  const pFirstAidSurv = clamp(1 / (1 + Math.exp((baux - 72) / 12.0)), 0.01, 0.99);
  const pUntreatedSurv = clamp(1 / (1 + Math.exp((baux - 54) / 11.0)), 0.01, 0.99);

  const incapPct = Math.round(clamp(
    scaleEventProb(clamp((rawBurnPain * 0.65 + (hasAirwayRisk ? 28 : 0) + (deepTbsaPct * 1.1) + (burnArmsDisabled || burnLegsDisabled ? 25 : 0)) / 100, burnDegree >= 2 ? 0.08 : 0.03, 0.95), gs.woundEffectsScale) * 100,
    gs.woundEffectsScale <= 0 ? 0 : 1,
    95
  ));

  let critSec = null;
  let stabNote = 'Cool with clean water & cover cleanly';
  if (hasAirwayRisk) {
    critSec = Math.round(clamp(900 - burnInhalationSev * 700, 180, 900));
    stabNote = 'Airway / O2 urgent (glottic edema risk)';
  } else if (deepTbsaPct >= 15) {
    critSec = Math.round(clamp(28800 - deepTbsaPct * 340, 1800, 21600));
    stabNote = 'IV resuscitation (Parkland) + sterile burn dressings';
  } else if (burnDegree >= 3) {
    critSec = 43200;
    stabNote = 'Infection prophylaxis & surgical debridement';
  }

  if (Number.isFinite(critSec)) {
    critSec = Math.max(5, Math.round(critSec / Math.max(0.25, gs.woundDeadliness)));
  }

  const healMin = burnDegree === 1 ? 3 : burnDegree === 2 ? 12 : burnDegree === 3 ? 35 : 70;
  const healMax = burnDegree === 1 ? 7 : burnDegree === 2 ? 28 : burnDegree === 3 ? 75 : 140;

  const flags = [degreeLabel, `Burn ${tbsaPct.toFixed(1)}% TBSA`];
  if (hasAirwayRisk) flags.push('Thermal Inhalation Injury');
  if (deepTbsaPct >= 15) flags.push('Burn Shock (Capillary Leak)');
  if (burnArmsDisabled || burnLegsDisabled) flags.push('Severe Burn Contracture / Loss');

  const toPct = (v) => Math.max(1, Math.min(99, Math.round(v * 100)));

  return {
    isBurn: true,
    burnDegree,
    burnTbsaPct: tbsaPct,
    exposedTbsaPct: tbsaPct,
    coverageMode,
    burnAreaCm2,
    burnPatchRadiusCm,
    burnFluidLossMlSec,
    burnInhalationSev,
    burnPainAdd,
    burnArmsDisabled,
    burnLegsDisabled,
    heatFluxKwM2: Math.round(qEff * 10) / 10,
    exposureSec: tSec,
    netDoseKjM2: Math.round(netDoseKjM2),
    hitZone,
    organs: anatomyHits.map((h) => h.organ),
    stoppedBy: null,
    armorResult,
    totalDepthCm,
    penetrationCm: Math.round(sCm * 10) / 10,
    exited: false,
    exitVelocityMs: 0,
    exitEnergyJ: 0,
    totalEnergyDepositedJ: Math.round(netDoseKjM2 * tbsaPct * 0.18),
    totalCrushCm3: Math.round(layerResults.reduce((acc, l) => acc + l.crushVolCm3, 0) * 10) / 10,
    maxTempCavityCm: 0,
    layers,
    layerResults,
    profile,
    trauma: {
      flags,
      bleedRate: burnFluidLossMlSec > 0 ? `Plasma Leak (${burnFluidLossMlSec.toFixed(2)} mL/s)` : 'None',
      incapacitation: degreeLabel
    },
    prognosis: {
      incapacitationPct: incapPct,
      incapacitationDriver: hasAirwayRisk ? 'Airway Thermal Edema / Pain' : deepTbsaPct >= 15 ? 'Thermal Shock / Severe Pain' : 'Severe Cutaneous Thermal Pain',
      criticalTimeSec: critSec,
      criticalTimeLabel: Number.isFinite(critSec) ? formatMedicalDuration(critSec) : 'Non-Critical',
      stabilizationNote: stabNote,
      healingDaysMin: healMin,
      healingDaysMax: healMax,
      healingLabel: formatHealingRange(healMin, healMax),
      survivalRates: (() => {
        const sUn = scaleSurvivalProb(pUntreatedSurv, gs.woundDeadliness);
        const sFa = scaleSurvivalProb(pFirstAidSurv, gs.woundDeadliness);
        return {
          untreatedPct: toPct(sUn),
          firstAidPct: toPct(sFa),
          aidStationPct: toPct(applyMedicalEraSurvivalCap(sUn, scaleSurvivalProb(pAidSurv, gs.woundDeadliness), 'aid', gs)),
          hospitalPct: toPct(applyMedicalEraSurvivalCap(sUn, scaleSurvivalProb(pHospSurv, gs.woundDeadliness), 'hospital', gs))
        };
      })(),
      flags
    }
  };
}

/**
 * Evaluate Directed-Energy terminal outcome (Laser, Plasma, EMP/Ion) including personal Energy Shields,
 * mirrored/ablative armor thermal resistance, EMP shorting of cyberware/constructs, and thermal burn trauma.
 */
export function evaluateDirectedEnergyTerminal({
  energyShot,
  hitZone,
  zoneProfile = null,
  anatomyHits = [],
  target = null,
  bodyArmorId = 'none',
  helmetId = 'none',
  coverResults = []
} = {}) {
  if (!energyShot || !hitZone || hitZone === 'Miss') return null;
  const mode = energyShot.mode || 'laser';
  const shieldResult = (target?.energyShield?.enabled && target.energyShield.capacityKj > 0 && target.energyShield.currentKj > 0 && !(target.energyShield.overloadedSec > 0))
    ? interceptEnergyShield({
        shield: target.energyShield,
        incomingKj: energyShot.pulseEnergyKj || 1.2,
        empYieldKj: energyShot.empYieldKj || 0,
        damageKind: mode,
        applyToState: false
      })
    : null;

  if (shieldResult?.intercepted && shieldResult.blocked && mode !== 'emp') {
    const layers = zoneProfile ? buildTissueStack({ hitZone, zoneProfile, anatomyHits, angleOfFallDeg: 0, target }) : [{ type: 'skin', label: 'Skin', thicknessCm: 0.25 }];
    const totalDepthCm = Math.round(layers.reduce((acc, l) => acc + l.thicknessCm, 0) * 10) / 10;
    return {
      isEnergyShot: true,
      energyMode: mode,
      hitZone,
      target,
      organs: anatomyHits.map((h) => h.organ),
      stoppedBy: 'Energy Shield',
      shieldResult,
      shieldDrainKj: shieldResult.absorbedKj,
      damageTags: mode === 'emp' ? ['emp'] : ['fire'],
      coverResults,
      armorResult: { label: shieldResult.note || 'Energy Shield', penetrated: false, note: shieldResult.note },
      totalDepthCm,
      penetrationCm: 0,
      exited: false,
      exitVelocityMs: 0,
      exitEnergyJ: 0,
      totalEnergyDepositedJ: 0,
      totalCrushCm3: 0,
      maxTempCavityCm: 0,
      layers,
      layerResults: layers.map((l) => ({ type: l.type, label: l.label, thicknessCm: l.thicknessCm, penetrationCm: 0, energyDepositedJ: 0, crushVolCm3: 0, tempCavityPeakCm: 0, status: 'Shielded' })),
      profile: [{ depthCm: 0, permRadiusCm: 0, tempRadiusCm: 0 }],
      trauma: { severity: 'None', bleedRate: 'None', incapacitation: 'Deflected by Energy Shield', flags: [shieldResult.note || 'Blocked by Shield'] },
      prognosis: {
        incapacitationPct: 1,
        incapPct: 1,
        unconsciousPct: 0,
        knockdownPct: mode === 'plasma' ? 6 : 1,
        criticalTimeSec: null,
        criticalTimeLabel: 'Non-Critical',
        healingLabel: '0 days (Uninjured)',
        stabilizationNote: 'Shield capacitor absorbed directed energy',
        survivalRates: { untreatedPct: 100, firstAidPct: 100, aidStationPct: 100, hospitalPct: 100 },
        flags: [shieldResult.note || 'Blocked by Shield']
      }
    };
  }

  const leak = shieldResult?.intercepted ? shieldResult.leakedFraction : 1.0;

  if (mode === 'emp') {
    const layers = zoneProfile ? buildTissueStack({ hitZone, zoneProfile, anatomyHits, angleOfFallDeg: 0, target }) : [{ type: 'skin', label: 'Skin', thicknessCm: 0.25 }];
    const totalDepthCm = Math.round(layers.reduce((acc, l) => acc + l.thicknessCm, 0) * 10) / 10;
    const cw = computeCombatantCyberwareBonuses(target);
    const hasPoweredCyber = (cw.installed || []).length > 0;
    const empStunSec = Math.round(clamp(12 + (energyShot.empYieldKj || 4) * 3.0 * leak, 8, 60));
    const incapPct = hasPoweredCyber ? Math.min(85, Math.round(28 + (energyShot.empYieldKj || 4) * 5 * leak)) : 8;
    const flags = [`EMP / Ion Pulse (${(energyShot.empYieldKj * leak).toFixed(1)} kJ)`];
    if (shieldResult?.overloaded) flags.push('Energy Shield OVERLOADED');
    if (hasPoweredCyber) flags.push(`Cyberware Shorted (${empStunSec}s)`);
    return {
      isEnergyShot: true,
      isEmpShot: true,
      energyMode: 'emp',
      hitZone,
      target,
      organs: anatomyHits.map((h) => h.organ),
      stoppedBy: null,
      shieldResult,
      shieldDrainKj: shieldResult?.absorbedKj || 0,
      empDisruptSec: empStunSec,
      damageTags: ['emp'],
      coverResults,
      armorResult: null,
      totalDepthCm,
      penetrationCm: Math.round(totalDepthCm * 10) / 10,
      exited: true,
      exitVelocityMs: 0,
      exitEnergyJ: 0,
      totalEnergyDepositedJ: Math.round((energyShot.empYieldKj || 4) * leak * 180),
      totalCrushCm3: 0,
      maxTempCavityCm: 0,
      layers,
      layerResults: layers.map((l) => ({ type: l.type, label: l.label, thicknessCm: l.thicknessCm, penetrationCm: l.thicknessCm, energyDepositedJ: 120, crushVolCm3: 0, tempCavityPeakCm: 0, status: hasPoweredCyber ? 'EMP Induced Current' : 'Minimally Conductive' })),
      profile: [{ depthCm: 0, permRadiusCm: 0.2, tempRadiusCm: 0 }],
      trauma: { severity: hasPoweredCyber ? 'Severe Electronic Shock' : 'Mild Tingling / Arc', bleedRate: 'None', incapacitation: hasPoweredCyber ? 'Cyberware / Implant Disruption' : 'Minimal Human Nerve Impact', flags },
      prognosis: {
        incapacitationPct: incapPct,
        incapPct,
        unconsciousPct: hasPoweredCyber ? Math.round(incapPct * 0.4) : 2,
        knockdownPct: hasPoweredCyber ? 32 : 4,
        criticalTimeSec: null,
        criticalTimeLabel: 'Non-Critical',
        healingLabel: empStunSec + 's circuit recovery',
        stabilizationNote: hasPoweredCyber ? 'Reboot cybernetic bus / wait EMP dissipation' : 'Negligible organic effect unless EMP-vulnerable',
        survivalRates: { untreatedPct: 99, firstAidPct: 99, aidStationPct: 99, hospitalPct: 99 },
        flags
      }
    };
  }

  // Laser or Plasma -> evaluate intense localized thermal spot burn + plasma kinetic splash
  const burn = evaluateBurnTerminal({
    hitZone,
    zoneProfile,
    anatomyHits,
    target,
    heatFluxKwM2: Math.max(12, (energyShot.heatFluxKwM2 || 220) * leak),
    exposureSec: energyShot.pulseSec || 0.35,
    coverageMode: 'spot',
    customTbsaPct: mode === 'plasma' ? 4.5 : 2.0,
    bodyArmorId,
    helmetId,
    airwayExposed: hitZone === 'Head / Cranium' || hitZone === 'Neck'
  });
  if (!burn) return null;
  burn.isEnergyShot = true;
  burn.energyMode = mode;
  burn.shieldResult = shieldResult;
  burn.shieldDrainKj = shieldResult?.absorbedKj || 0;
  burn.damageTags = ['fire'];
  burn.coverResults = coverResults;
  if (mode === 'plasma') {
    burn.trauma.flags = [...(burn.trauma?.flags || []), `Plasma Magneto-Splash (${Math.round(energyShot.pulseEnergyKj * leak * 10) / 10} kJ)`];
    if (burn.prognosis) {
      burn.prognosis.knockdownPct = Math.min(95, (burn.prognosis.knockdownPct || 15) + 28);
    }
  } else {
    burn.trauma.flags = [...(burn.trauma?.flags || []), `Laser Irradiance (${energyShot.transmissionPct}% atm/smoke trans)`];
  }
  if (shieldResult?.note) burn.trauma.flags.unshift(shieldResult.note);
  return burn;
}
