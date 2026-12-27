/**
 * Campaign Survival, Metabolism, Hydration, Sleep Deprivation & Extreme Climate Solver (zero DOM).
 * Shares single-source `coreTempC` & `wetnessPct` on `combatant.medical` with Combat Encounter Clock
 * via `stepThermalBalanceSec()` in `js/medical.js`.
 */

import { getSpeciesSpec } from './species.js';
import { getGameSettings, getMedicalEraSpec } from './settings.js';
import {
  normalizeMedicalState,
  normalizeSurvivalState,
  recomputeVitalsSnapshot,
  stepThermalBalanceSec
} from './medical.js';
import { addOrUpdateCondition, computeConditionsAggregate, stepConditionsOverHours } from './conditions.js';
import { getHygieneTierFromValues } from './appearance.js';

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

export const SURVIVAL_ACTIVITY_PRESETS = {
  sleeping: { key: 'sleeping', label: 'Sleeping / Deep Rest (1.0×)', bmrMult: 0.95, actWatts: 0, sweatMult: 0.25, isSleep: true },
  camp_rest: { key: 'camp_rest', label: 'Light Camp / Watch Duty (1.4×)', bmrMult: 1.40, actWatts: 55, sweatMult: 0.65, isSleep: false },
  patrol_march: { key: 'patrol_march', label: 'Patrol / Foot March (2.4×)', bmrMult: 2.40, actWatts: 240, sweatMult: 1.45, isSleep: false },
  forced_march: { key: 'forced_march', label: 'Forced March / Heavy Hauling (3.5×)', bmrMult: 3.50, actWatts: 410, sweatMult: 2.35, isSleep: false }
};

export const SURVIVAL_SHELTER_PRESETS = {
  exposed: { key: 'exposed', label: 'Exposed Open Terrain (Full Sun / Wind)', windShield: 1.0, sunLoad: 1.0, sleepEff: 0.55, heatAddW: 0 },
  shade_brush: { key: 'shade_brush', label: 'Tree Shade / Natural Windbreak', windShield: 0.72, sunLoad: 0.25, sleepEff: 0.75, heatAddW: 0 },
  tent_bivouac: { key: 'tent_bivouac', label: 'Tent / Bivy Sack / Vehicle Cab', windShield: 0.16, sunLoad: 0.10, sleepEff: 0.88, heatAddW: 25 },
  heated_camp: { key: 'heated_camp', label: 'Heated Building / Campfire Shelter', windShield: 0.04, sunLoad: 0.0, sleepEff: 1.0, heatAddW: 320 }
};

export const SURVIVAL_CLOTHING_PRESETS = {
  light_tee: { key: 'light_tee', label: 'Light Shirt / Desert Shorts (0.45 clo)', clo: 0.45, vaporPerm: 0.95, frostProtect: 0.1 },
  combat_bdu: { key: 'combat_bdu', label: 'Combat BDU / Field Jacket (0.85 clo)', clo: 0.85, vaporPerm: 0.82, frostProtect: 0.35 },
  winter_parka: { key: 'winter_parka', label: 'Insulated Winter Parka & Gloves (1.95 clo)', clo: 1.95, vaporPerm: 0.52, frostProtect: 0.75 },
  arctic_parka: { key: 'arctic_parka', label: 'Arctic Expedition / Sleeping Bag (3.20 clo)', clo: 3.20, vaporPerm: 0.38, frostProtect: 0.94 },
  heavy_armor_kit: { key: 'heavy_armor_kit', label: 'Heavy Armor / Bomb Suit Heat-Trap (1.35 clo)', clo: 1.35, vaporPerm: 0.32, frostProtect: 0.40 }
};

export const FOOD_DRINK_PRESETS = {
  water_500: { key: 'water_500', label: 'Bottled Water / Canteen Half (500 mL)', itemName: 'Clean Water (500 mL)', kcal: 0, waterMl: 500, isWarmDrink: false },
  canteen_1000: { key: 'canteen_1000', label: 'Full 1-Liter Canteen (1000 mL)', itemName: '1L Canteen Water', kcal: 0, waterMl: 1000, isWarmDrink: false },
  hot_tea_350: { key: 'hot_tea_350', label: 'Hot Tea / Bouillon Broth (350 mL, Warm)', itemName: 'Hot Tea / Broth (350 mL)', kcal: 45, waterMl: 350, isWarmDrink: true },
  electrolyte_500: { key: 'electrolyte_500', label: 'Electrolyte / Oral Rehydration (500 mL)', itemName: 'Electrolyte Solution (500 mL)', kcal: 90, waterMl: 550, isWarmDrink: false },
  trail_bar_400: { key: 'trail_bar_400', label: 'Energy Bar / Trail Mix 100 g (420 kcal)', itemName: 'Energy Bar / Nuts (100 g)', kcal: 420, waterMl: 20, isWarmDrink: false },
  mre_meal: { key: 'mre_meal', label: 'Military MRE Single Meal (1250 kcal + 180 mL)', itemName: 'US Military MRE Meal', kcal: 1250, waterMl: 180, isWarmDrink: false },
  hot_stew: { key: 'hot_stew', label: 'Hot Camp Stew & Bread (920 kcal + 420 mL)', itemName: 'Bowl of Beef Stew & Bread', kcal: 920, waterMl: 420, isWarmDrink: true },
  full_day_ration: { key: 'full_day_ration', label: 'Full Day Hot Field Rations (2500 kcal + 500 mL)', itemName: 'Full Day Field Rations', kcal: 2500, waterMl: 500, isWarmDrink: true }
};

export function createDefaultSurvivalConfig() {
  return {
    campaignHours: 8.0, // Day 1, 08:00 AM
    activity: 'camp_rest',
    shelter: 'exposed',
    applyToAll: false,
    healWoundsOnRest: true,
    customItemName: 'Military MRE Meal',
    customKcal: 1250,
    customWaterMl: 180,
    customWarmDrink: false
  };
}

export function normalizeSurvivalConfig(raw) {
  const def = createDefaultSurvivalConfig();
  if (!raw || typeof raw !== 'object') return def;
  return {
    campaignHours: Number.isFinite(Number(raw.campaignHours)) ? Math.max(0, Number(raw.campaignHours)) : def.campaignHours,
    activity: SURVIVAL_ACTIVITY_PRESETS[raw.activity] ? raw.activity : def.activity,
    shelter: SURVIVAL_SHELTER_PRESETS[raw.shelter] ? raw.shelter : def.shelter,
    applyToAll: Boolean(raw.applyToAll),
    healWoundsOnRest: raw.healWoundsOnRest !== false,
    customItemName: String(raw.customItemName || def.customItemName),
    customKcal: clamp(Number.isFinite(Number(raw.customKcal)) ? Number(raw.customKcal) : def.customKcal, 0, 8000),
    customWaterMl: clamp(Number.isFinite(Number(raw.customWaterMl)) ? Number(raw.customWaterMl) : def.customWaterMl, 0, 5000),
    customWarmDrink: Boolean(raw.customWarmDrink)
  };
}

export function formatCampaignClock(totalHours = 8) {
  const h = Math.max(0, Number(totalHours) || 0);
  const day = Math.floor(h / 24) + 1;
  const remH = h % 24;
  const hh = Math.floor(remH);
  const mm = Math.round((remH - hh) * 60);
  const hhStr = String(hh).padStart(2, '0');
  const mmStr = String(mm % 60).padStart(2, '0');
  return `Day ${day} • ${hhStr}:${mmStr}`;
}

export function computeSurvivalStatusLabels(combatant) {
  const med = normalizeMedicalState(combatant?.medical, combatant);
  const s = normalizeSurvivalState(med.survival);
  const coreC = med.coreTempC ?? 37.0;

  let hungerLabel = 'Fed';
  let hungerTone = 'good';
  if (s.kcalReserve < 200) { hungerLabel = 'Starving'; hungerTone = 'bad'; }
  else if (s.kcalReserve < 700) { hungerLabel = 'Famished'; hungerTone = 'warn'; }
  else if (s.kcalReserve < 1300) { hungerLabel = 'Hungry'; hungerTone = 'warn'; }

  let thirstLabel = 'Hydrated';
  let thirstTone = 'good';
  if (s.dehydrationPct >= 9.0) { thirstLabel = 'Critical Deh.'; thirstTone = 'bad'; }
  else if (s.dehydrationPct >= 4.5) { thirstLabel = 'Dehydrated'; thirstTone = 'warn'; }
  else if (s.dehydrationPct >= 1.5) { thirstLabel = 'Thirsty'; thirstTone = 'warn'; }

  let sleepLabel = 'Rested';
  let sleepTone = 'good';
  if (s.awakeHours >= 36 || s.sleepDebtHours >= 18) { sleepLabel = 'Exhausted'; sleepTone = 'bad'; }
  else if (s.awakeHours >= 20 || s.sleepDebtHours >= 7) { sleepLabel = 'Tired'; sleepTone = 'warn'; }

  let thermalLabel = 'Normothermic';
  let thermalTone = 'good';
  if (coreC < 32.0 || coreC >= 40.0 || s.frostbitePct >= 50) {
    thermalLabel = coreC >= 40.0 ? 'Heatstroke!' : s.frostbitePct >= 50 ? 'Severe Frostbite!' : 'Severe Hypo!';
    thermalTone = 'bad';
  } else if (coreC < 36.2 || coreC > 38.4 || s.frostbitePct >= 12) {
    thermalLabel = coreC > 38.4 ? 'Heat Exhaustion' : s.frostbitePct >= 12 ? 'Frostbite Risk' : 'Hypothermia';
    thermalTone = 'warn';
  }

  const hygSpec = getHygieneTierFromValues(s.hygienePct, s.bloodstained);

  return {
    kcalReserve: Math.round(s.kcalReserve),
    dehydrationPct: round1(s.dehydrationPct),
    awakeHours: round1(s.awakeHours),
    sleepDebtHours: round1(s.sleepDebtHours),
    frostbitePct: Math.round(s.frostbitePct),
    coreTempC: round1(coreC),
    wetnessPct: Math.round(med.wetnessPct || 0),
    clothing: s.clothing,
    hygienePct: Math.round(s.hygienePct ?? 90),
    bloodstained: Boolean(s.bloodstained),
    hygieneLabel: hygSpec.label,
    hygieneTone: hygSpec.tone,
    hungerLabel, hungerTone,
    thirstLabel, thirstTone,
    sleepLabel, sleepTone,
    thermalLabel, thermalTone
  };
}

/**
 * Step a single combatant forward `hours` in Campaign Survival mode.
 */
export function stepCombatantSurvivalHours(combatant, {
  hours = 1,
  activity = 'camp_rest',
  shelter = 'exposed',
  environment = null,
  healWoundsOnRest = true
} = {}) {
  if (!combatant || hours <= 0) return null;
  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  const med = combatant.medical;
  if (med.consciousness === 'dead') return med;

  const spSpec = getSpeciesSpec(combatant);
  const surv = normalizeSurvivalState(med.survival);
  med.survival = surv;

  const actSpec = SURVIVAL_ACTIVITY_PRESETS[activity] || SURVIVAL_ACTIVITY_PRESETS.camp_rest;
  const shltSpec = SURVIVAL_SHELTER_PRESETS[shelter] || SURVIVAL_SHELTER_PRESETS.exposed;
  const clothSpec = SURVIVAL_CLOTHING_PRESETS[surv.clothing] || SURVIVAL_CLOTHING_PRESETS.combat_bdu;

  const envTempC = Number.isFinite(environment?.tempC) ? environment.tempC : 18;
  const envHumPct = Number.isFinite(environment?.humidityPct) ? environment.humidityPct : 50;
  const envWindMs = Math.max(0, Number.isFinite(environment?.windSpeedMs) ? environment.windSpeedMs : 3);
  const massKg = Math.max(10, Number(combatant.massKg) || spSpec.defaultMassKg || 78);

  // Sub-step in <= 0.25 hr chunks (900 s) so core temperature and sweat equilibrium stay smooth
  let remHr = Math.max(0, Number(hours) || 0);
  while (remHr > 1e-4) {
    const dtH = Math.min(0.25, remHr);
    const dtSec = dtH * 3600;
    remHr -= dtH;

    // 0. Step temporary conditions (alcohol BAC clearance, stimulant duration -> crash, acute illness)
    const preStepConds = stepConditionsOverHours(med.conditions, dtH);
    med.conditions = preStepConds.conditions;
    const condAgg = computeConditionsAggregate(med.conditions, { aerobicFatiguePct: med.fatigue?.aerobicFatiguePct || 0 });

    // 1. Single-source Thermoregulation (updates med.coreTempC & med.wetnessPct)
    stepThermalBalanceSec({
      med,
      dtSec,
      bodyMassKg: massKg,
      envTempC: envTempC - (envTempC < 12 ? condAgg.coldVasodilPenalty * 5.0 : 0),
      envHumidityPct: envHumPct,
      envWindMs,
      clothingClo: clothSpec.clo,
      vaporPerm: clothSpec.vaporPerm,
      windShield: shltSpec.windShield,
      sunLoad: shltSpec.sunLoad,
      shelterHeatW: shltSpec.heatAddW + (med.treatments?.thermalBlanket ? 260 : 0) + (condAgg.coreTempShiftC > 0 ? 75 : 0),
      activityWatts: actSpec.actWatts,
      isCombatTick: false
    });
    if (condAgg.coreTempShiftC > 0 && med.coreTempC < 37.0 + condAgg.coreTempShiftC) {
      med.coreTempC = Math.min(37.0 + condAgg.coreTempShiftC, med.coreTempC + 0.65 * dtH);
    }

    // 2. Peripheral Frostbite in freezing windchill (or gentle rewarm when sheltered/warm)
    const effWindCold = envTempC - Math.min(18, envWindMs * shltSpec.windShield * 0.85 * Math.max(0, 12 - envTempC) * 0.05);
    const coldExpose = effWindCold < -2 && shltSpec.heatAddW < 150;
    if (coldExpose) {
      const wetBoost = 1 + ((med.wetnessPct || 0) / 100) * 1.4;
      const vuln = clamp(1.1 - clothSpec.frostProtect, 0.08, 1.0);
      const fbRateHr = clamp((-effWindCold - 2) * 0.85 * wetBoost * vuln, 0, 28);
      surv.frostbitePct = clamp(surv.frostbitePct + fbRateHr * dtH, 0, 100);
    } else if (envTempC >= 8 || shltSpec.heatAddW >= 150) {
      surv.frostbitePct = Math.max(0, surv.frostbitePct - 3.5 * dtH);
    }

    // 3. Calories & Catabolism (~1950 kcal/day basal + realistic activity overhead)
    const bmrHr = (1950 * (massKg / 78)) / 24;
    const coldShiverKcal = (med.coreTempC < 36.2 || effWindCold < 4) ? 22 * dtH : 0;
    const effBmrMult = 1 + (actSpec.bmrMult - 1) * 0.65;
    const burnedKcal = bmrHr * effBmrMult * dtH + coldShiverKcal;
    if (surv.kcalReserve >= burnedKcal) {
      surv.kcalReserve -= burnedKcal;
    } else {
      const shortKcal = burnedKcal - surv.kcalReserve;
      surv.kcalReserve = 0;
      surv.kcalDeficitTotal += shortKcal;
      // Catabolism gradually wastes lean/fat mass (~7700 kcal/kg)
      if (!spSpec.isAnimal && massKg > 42) {
        combatant.massKg = Math.max(42, Math.round((massKg - shortKcal / 7700) * 100) / 100);
      }
    }

    // 4. Water Balance & Sweat Rate (% body mass loss, capped at physiological max ~1.65 L/hr)
    const totalWaterMassMl = Math.max(8000, massKg * 1000);
    const baseLossMlHr = 48 * (massKg / 78);
    const heatExcessC = Math.max(0, (envTempC + shltSpec.sunLoad * 6) - 21);
    const rawSweatMlHr = (heatExcessC * 12.5 + actSpec.actWatts * 0.58) * Math.sqrt(Math.max(0.1, actSpec.sweatMult)) * (1 + (1 - clothSpec.vaporPerm) * 0.45);
    const sweatMlHr = actSpec.isSleep
      ? clamp(heatExcessC * 6.5, 0, 220)
      : Math.min(1650 * (massKg / 78), rawSweatMlHr);
    const stepFluidMl = (baseLossMlHr + sweatMlHr + (condAgg.extraDehydrationMlHr || 0)) * dtH;
    surv.dehydrationPct = clamp(surv.dehydrationPct + (stepFluidMl / totalWaterMassMl) * 100, 0, 15);

    // 5. Sleep & Circadian Debt
    if (actSpec.isSleep) {
      const effSleep = dtH * shltSpec.sleepEff * (med.coreTempC < 35.0 || surv.dehydrationPct >= 6 ? 0.65 : 1.0);
      surv.awakeHours = Math.max(0, surv.awakeHours - effSleep * 2.2);
      surv.sleepDebtHours = Math.max(0, surv.sleepDebtHours - effSleep * 0.9);
    } else {
      surv.awakeHours = clamp(surv.awakeHours + dtH, 0, 160);
      // Need ~7.5h sleep / 24h => ~0.45h sleep debt accrued per waking hour over 16.5h/day pattern
      if (surv.awakeHours > 16) {
        surv.sleepDebtHours = clamp(surv.sleepDebtHours + dtH * 0.65, 0, 96);
      }
    }

    // 6. Hygiene / Clothing Soiling Decay (sweat, march grit, armor heat)
    const baseDirtPerHr = actSpec.isSleep ? 0.35 : actSpec.key === 'camp_rest' ? 0.75 : actSpec.key === 'patrol_march' ? 2.1 : 3.8;
    const heatSweatMult = (environment?.tempC ?? 18) >= 27 ? 1.45 : 1.0;
    const armorSweatMult = surv.clothing === 'heavy_armor_kit' ? 1.35 : 1.0;
    surv.hygienePct = clamp((surv.hygienePct ?? 90) - baseDirtPerHr * heatSweatMult * armorSweatMult * dtH, 0, 100);

    // 7. Extended Rest Fatigue Clear & Wound Healing
    if (med.fatigue) {
      med.fatigue.adrenalinePct = Math.max(0, (med.fatigue.adrenalinePct || 0) - 25 * dtH);
      med.fatigue.oxygenDebtPct = 0;
      med.fatigue.anaerobicReservePct = actSpec.isSleep || actSpec.key === 'camp_rest' ? 100 : med.fatigue.anaerobicReservePct;
      if (actSpec.isSleep) {
        med.fatigue.aerobicFatiguePct = Math.max(0, (med.fatigue.aerobicFatiguePct || 0) - 22 * dtH);
      } else if (actSpec.key === 'camp_rest') {
        med.fatigue.aerobicFatiguePct = Math.max(0, (med.fatigue.aerobicFatiguePct || 0) - 8 * dtH);
      } else if (actSpec.key === 'forced_march') {
        med.fatigue.aerobicFatiguePct = clamp((med.fatigue.aerobicFatiguePct || 0) + 12 * dtH, 0, 100);
      }
    }

    if (healWoundsOnRest && (actSpec.isSleep || actSpec.key === 'camp_rest')) {
      const healMult = actSpec.isSleep ? 1.0 : 0.45;
      med.painLoad = Math.max(0, med.painLoad - 2.4 * healMult * dtH);
      med.concussionLoad = Math.max(0, med.concussionLoad - 1.5 * healMult * dtH);
      if (surv.dehydrationPct < 5 && surv.kcalReserve >= 600 && med.bloodLossMl > 0) {
        const netBleed = med.vitals?.bleedRateMlSec || 0;
        if (netBleed < 0.05) {
          med.bloodLossMl = Math.max(0, med.bloodLossMl - 38 * healMult * dtH);
        }
      }
    }
  }

  // After multi-day / >= 8h rest, advance wound recovery days and clear minor stabilized injuries
  if (healWoundsOnRest && hours >= 8 && (actSpec.isSleep || hours >= 24) && Array.isArray(med.wounds) && med.wounds.length > 0) {
    const healDays = (hours / 24) * (surv.kcalReserve >= 700 && surv.dehydrationPct < 5 ? 1.0 : 0.45);
    med.wounds.forEach((w) => {
      if (!Number.isFinite(w.healProgressDays)) w.healProgressDays = 0;
      if ((w.totalBleedMlSec || 0) <= 0.1 || med.treatments?.tourniquet || med.treatments?.hemostaticPacking) {
        w.healProgressDays = round1(w.healProgressDays + healDays);
        if (w.healProgressDays >= 10 && !w.fracture && !w.paralyzed && !w.lethalCns) {
          w.healed = true;
        }
      }
    });
    med.wounds = med.wounds.filter((w) => !w.healed);
    if (med.wounds.length === 0) {
      med.legsDisabled = false;
      med.armsDisabled = false;
      med.pneumoSeverity = 0;
    }
  }

  // Delayed Wound Infection / Sepsis progression across multi-hour campaign ticks
  const gs = getGameSettings();
  const eraSpec = getMedicalEraSpec(gs);
  if (gs.enabledFeatures?.woundInfection !== false && Array.isArray(med.wounds) && med.wounds.length > 0 && !med.treatments?.naniteGel) {
    let peakProg = 0;
    const cleanMult = med.treatments?.deconWash ? 0.40 : (med.treatments?.hemostaticPacking ? 0.72 : 1.0);
    const hazMult = gs.hazardSeverityScale ?? 1.0;
    const dampMult = (med.wetnessPct || 0) >= 40 ? 1.25 : 1.0;
    const hygieneSepsisMult = getHygieneTierFromValues(surv.hygienePct, surv.bloodstained).sepsisMult;

    med.wounds.forEach((w) => {
      if (w.healed) return;
      const lbl = String(w.label || '').toLowerCase();
      const zone = String(w.hitZone || '').toLowerCase();
      const flagsStr = Array.isArray(w.flags) ? w.flags.join(' ').toLowerCase() : '';
      let contam = 0.65;
      if (flagsStr.includes('viscer') || flagsStr.includes('gi') || zone.includes('abdom')) contam = 2.6;
      else if ((w.burnTbsaPct || 0) >= 10 || lbl.includes('burn')) contam = 1.85;
      else if (flagsStr.includes('retained') || flagsStr.includes('broadhead') || flagsStr.includes('amputat') || lbl.includes('frag')) contam = 1.5;
      else if ((w.totalEnergyDepositedJ || 0) < 40 && (w.totalBleedMlSec || 0) < 0.25) contam = 0.35;
      if (w.cleansed) contam *= 0.45;

      const addProg = hours * 3.8 * contam * cleanMult * dampMult * hygieneSepsisMult * eraSpec.sepsisRiskMult * hazMult;
      w.infectionProgress = round1(clamp((w.infectionProgress || 0) + addProg, 0, 260));
      if (w.infectionProgress > peakProg) peakProg = w.infectionProgress;
    });

    if (peakProg >= 100) {
      const sev = peakProg >= 195 ? 'severe' : (peakProg >= 140 ? 'moderate' : 'mild');
      med.conditions = addOrUpdateCondition(med.conditions || [], {
        type: 'wound_sepsis',
        severity: sev,
        isChronic: true
      });
    }
  }

  // Safe sleep / sheltered rest restores Sanity / Composure gradually
  if (actSpec.isSleep && shSpec.comfort >= 0.7 && surv.kcalReserve >= 600 && surv.dehydrationPct < 5) {
    const curSan = Number.isFinite(Number(med.sanityPct)) ? med.sanityPct : 100;
    if (curSan < 100) {
      med.sanityPct = round1(clamp(curSan + hours * 1.5, 0, 100));
    }
  }

  // Collapse / lethal survival gates
  recomputeVitalsSnapshot(med);
  if (med.coreTempC < 26.0 || med.coreTempC >= 42.6 || surv.dehydrationPct >= 14.2) {
    med.consciousness = 'dead';
    combatant.posture = 'Prone';
    combatant.actionQueue = [];
  } else if (med.coreTempC < 30.5 || med.coreTempC > 41.2 || surv.dehydrationPct >= 11.5 || surv.awakeHours >= 78) {
    med.consciousness = 'unconscious';
    combatant.posture = 'Prone';
    combatant.actionQueue = [];
  }
  recomputeVitalsSnapshot(med);
  return med;
}

export function stepSurvivalHours(db, hours, opts = {}) {
  if (!db) return;
  if (!db.survivalConfig) db.survivalConfig = createDefaultSurvivalConfig();
  db.survivalConfig.campaignHours = Math.max(0, (db.survivalConfig.campaignHours || 0) + hours);
  const list = Array.isArray(db.combatants) ? db.combatants : [];
  list.forEach((c) => {
    stepCombatantSurvivalHours(c, {
      hours,
      activity: opts.activity || db.survivalConfig.activity,
      shelter: opts.shelter || db.survivalConfig.shelter,
      environment: db.environment,
      healWoundsOnRest: opts.healWoundsOnRest !== undefined ? opts.healWoundsOnRest : db.survivalConfig.healWoundsOnRest
    });
  });
}

export function applyNutritionIntakeToCombatant(combatant, { kcal = 0, waterMl = 0, isWarmDrink = false } = {}) {
  if (!combatant) return null;
  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  const med = combatant.medical;
  if (med.consciousness === 'dead') return med;

  const surv = normalizeSurvivalState(med.survival);
  med.survival = surv;
  const spSpec = getSpeciesSpec(combatant);
  const massKg = Math.max(10, Number(combatant.massKg) || spSpec.defaultMassKg || 78);

  if (Number.isFinite(kcal) && kcal > 0) {
    surv.kcalReserve = clamp(surv.kcalReserve + kcal, 0, 2600);
    surv.kcalDeficitTotal = Math.max(0, surv.kcalDeficitTotal - kcal * 0.5);
  }
  if (Number.isFinite(waterMl) && waterMl > 0) {
    const totalWaterMassMl = Math.max(8000, massKg * 1000);
    const rehydratePct = (waterMl / totalWaterMassMl) * 100;
    surv.dehydrationPct = Math.max(0, round1(surv.dehydrationPct - rehydratePct));
  }
  if (isWarmDrink && (med.coreTempC || 37) < 37.0) {
    med.coreTempC = Math.min(37.0, (med.coreTempC || 37) + 0.25);
  } else if (!isWarmDrink && (waterMl || 0) >= 350 && (med.coreTempC || 37) > 37.4) {
    med.coreTempC = Math.max(37.0, (med.coreTempC || 37) - 0.15);
  }

  recomputeVitalsSnapshot(med);
  return med;
}

export function applyRestHoursToCombatant(combatant, hours = 8, { shelter = 'tent_bivouac', environment = null, healWoundsOnRest = true } = {}) {
  return stepCombatantSurvivalHours(combatant, {
    hours,
    activity: 'sleeping',
    shelter,
    environment,
    healWoundsOnRest
  });
}

export function dryAndWarmCombatant(combatant) {
  if (!combatant) return null;
  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  const med = combatant.medical;
  med.wetnessPct = 0;
  if (med.coreTempC < 36.8) {
    med.coreTempC = Math.min(37.0, med.coreTempC + 1.2);
  }
  if (med.survival) {
    med.survival.frostbitePct = Math.max(0, (med.survival.frostbitePct || 0) - 25);
  }
  recomputeVitalsSnapshot(med);
  return med;
}

export function washAndGroomCombatant(combatant, { changeClothes = true } = {}) {
  if (!combatant) return null;
  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  const med = combatant.medical;
  const surv = normalizeSurvivalState(med.survival);
  med.survival = surv;
  surv.hygienePct = changeClothes ? 100 : Math.min(100, Math.round((surv.hygienePct ?? 50) + 55));
  surv.bloodstained = false;
  if (changeClothes) {
    med.wetnessPct = 0;
  }
  recomputeVitalsSnapshot(med);
  return med;
}

export function resetCombatantSurvival(combatant) {
  if (!combatant) return null;
  combatant.medical = normalizeMedicalState(combatant.medical, combatant);
  const med = combatant.medical;
  med.survival = normalizeSurvivalState({ clothing: med.survival?.clothing || 'combat_bdu' });
  med.coreTempC = 37.0;
  med.wetnessPct = 0;
  if (med.consciousness === 'unconscious' && (med.bloodLossMl || 0) < 500 && (med.concussionLoad || 0) < 40) {
    med.consciousness = 'conscious';
  }
  recomputeVitalsSnapshot(med);
  return med;
}
