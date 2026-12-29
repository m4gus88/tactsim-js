import {
  TRANSFER_CATEGORIES,
  resetDatabase,
  exportFilteredDatabaseToJson,
  parseJsonImportFile,
  mergeImportedDatabase,
  normalizeInventoryList,
  isProtectedDataEntry
} from '../data.js';
import { UNDERBARREL_PRESETS } from '../attachments.js';
import {
  syncArmorCatalog,
  coversModeToArray
} from '../terminal.js';
import {
  getSpeciesSpec,
  normalizePostureForSpecies,
  normalizeSpeciesDef,
  syncCustomSpeciesCatalog,
  getCustomSpeciesFallbackMap,
  normalizePhysiologyTraits
} from '../species.js';
import {
  normalizeCyberwareList,
  normalizeEnergyShield
} from '../scifi.js';
import {
  syncCustomSilhouettesRegistry
} from '../loader.js';
import {
  normalizeVehicleArchetypeDef,
  syncCustomVehicleArchetypes,
  getCustomVehicleFallbackMap,
  VEHICLE_ARCHETYPES
} from '../vehicles.js';
import { normalizeMedicalState } from '../medical.js';
import { normalizeDecisionState } from '../decision.js';
import { normalizeMoveQueue } from '../movement.js';
import { normalizeMartialArtsList } from '../martial-arts.js';
import { normalizeNonCombatSkills } from '../character-gen.js';
import {
  renderDataManager,
  applyDataManagerFormValues,
  renderDataManagerAiState,
  renderTransferCategoryList
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForTab
} from '../ai-fill.js';
import {
  appHooks,
  appState,
  clearSimState,
  db,
  getWeaponMagCapacity,
  persistAndRefresh,
  setDb
} from './state.js';

const DM_STRING_FIELDS = new Set([
  'id', 'name', 'profession', 'nonCombatSkills', 'species', 'stance', 'outfitStyle', 'appearanceTrait', 'weaponId', 'ammoId', 'glAmmoId', 'meleeWeaponId', 'shieldId',
  'posture', 'twistDirection', 'muzzleDevice', 'weaponOptic', 'stockMod', 'gripMod', 'underbarrel',
  'choke', 'dragModel', 'propellantClass', 'bulletType', 'bodyArmor', 'helmet', 'visionOptic', 'ppeGear',
  'ambientLight', 'category', 'delivery', 'launcherCaliber', 'detonateOnImpact', 'era', 'grip', 'material',
  'swingDamageType', 'thrustDamageType', 'slot', 'coversMode', 'meltRisk',
  'weaponCategory', 'bowProfile', 'martialArts',
  'shortLabel', 'isAnimal', 'silhouetteBase', 'canShoot', 'canParryWeapon', 'canUseShield',
  'defaultMeleeWeaponId', 'tokenEarShape', 'tokenColor', 'svgClass', 'dimsM', 'aeroStr', 'driveType',
  'restraintLevel', 'engLabel', 'engFuel', 'engTorqueStr', 'engPowerStr', 'engRpmStr', 'transType',
  'gearRatiosStr', 'transMiscStr', 'armorMmStr', 'hasEra', 'seatsSpec', 'mountsSpec',
  'mountId', 'energyShieldPreset', 'energyWeaponType', 'materialTag', 'cyberware', 'traitWeaknesses'
]);

function syncAllDynamicRegistries() {
  syncCustomSpeciesCatalog(db.customSpecies || []);
  syncCustomVehicleArchetypes(db.customVehicleArchetypes || []);
  syncCustomSilhouettesRegistry(
    db.customSilhouettes || {},
    getCustomSpeciesFallbackMap(),
    getCustomVehicleFallbackMap()
  );
  appHooks.refreshVehicleDropdowns?.();
  appHooks.refreshAnimalSpeciesDropdown?.();
}

function splitNumList(str, fbArr = []) {
  const nums = String(str || '')
    .split(/[,/@\s]+/)
    .map((s) => parseFloat(s.trim()))
    .filter(Number.isFinite);
  return fbArr.map((fb, i) => (Number.isFinite(nums[i]) ? nums[i] : fb));
}

function parseDataManagerFormEntry(targetKey, id, formData, prev = null, cloneFrom = null) {
  const entry = Object.assign({}, cloneFrom ? structuredClone(cloneFrom) : {}, formData, { id });
  Object.keys(formData).forEach((k) => {
    if (!DM_STRING_FIELDS.has(k)) {
      entry[k] = parseFloat(formData[k]);
    }
  });

    if (targetKey === 'weapons') {
      entry.isBlackPowder = Boolean(formData.isBlackPowder);
      entry.energyWeaponType = formData.energyWeaponType || 'none';
      const parsedHands = parseInt(formData.hands, 10);
      if (parsedHands === 1 || parsedHands === 2) entry.hands = parsedHands;
      else delete entry.hands;
      const cat = ['firearm', 'bow', 'crossbow', 'launcher'].includes(entry.weaponCategory) ? entry.weaponCategory : 'firearm';
      entry.weaponCategory = cat;
      if (cat === 'bow' || cat === 'crossbow') {
        entry.barrelTwistInches = 0;
        entry.barrelLengthMm = Number.isFinite(entry.barrelLengthMm) ? entry.barrelLengthMm : 800;
        entry.drawWeightLbs = Number.isFinite(entry.drawWeightLbs) && entry.drawWeightLbs > 0 ? entry.drawWeightLbs : (cat === 'crossbow' ? 185 : 70);
        entry.drawLengthIn = Number.isFinite(entry.drawLengthIn) && entry.drawLengthIn > 0 ? entry.drawLengthIn : (cat === 'crossbow' ? 15 : 29);
        entry.braceHeightIn = Number.isFinite(entry.braceHeightIn) && entry.braceHeightIn > 0 ? entry.braceHeightIn : (cat === 'crossbow' ? 4.5 : 6.5);
        entry.bowEfficiency = Number.isFinite(entry.bowEfficiency) ? Math.min(0.94, Math.max(0.45, entry.bowEfficiency)) : 0.78;
        entry.virtualMassGrains = Number.isFinite(entry.virtualMassGrains) && entry.virtualMassGrains >= 20 ? entry.virtualMassGrains : (cat === 'crossbow' ? 360 : 220);
        delete entry.launcherCaliber;
      } else {
        delete entry.bowProfile;
        delete entry.drawWeightLbs;
        delete entry.drawLengthIn;
        delete entry.braceHeightIn;
        delete entry.bowEfficiency;
        delete entry.virtualMassGrains;
        if (cat === 'launcher') {
          entry.launcherCaliber = ['40x46', 'vog25', '40x53'].includes(entry.launcherCaliber) ? entry.launcherCaliber : '40x46';
        } else {
          delete entry.launcherCaliber;
        }
      }
    }
    if (targetKey === 'explosives') {
      entry.delivery = entry.delivery === 'launcher' ? 'launcher' : 'thrown';
      entry.detonateOnImpact = entry.detonateOnImpact === 'true' || entry.detonateOnImpact === true;
      entry.launcherCaliber = ['40x46', 'vog25', '40x53'].includes(entry.launcherCaliber) ? entry.launcherCaliber : '40x46';
    }
    if (targetKey === 'ammo') {
      if (entry.dragModel === 'ARROW' || ['Broadhead', 'Bodkin', 'FieldPoint'].includes(entry.bulletType)) {
        entry.propellantMassGrains = 0;
        entry.pelletCount = 1;
        entry.boreDiameterMm = 0;
        entry.wadMassGrains = 0;
        entry.tipAreaMm2 = Number.isFinite(entry.tipAreaMm2) ? Math.max(1, entry.tipAreaMm2) : (entry.bulletType === 'Bodkin' ? 2.4 : entry.bulletType === 'FieldPoint' ? 7.5 : 14.0);
        entry.bladeWidthMm = Number.isFinite(entry.bladeWidthMm) ? Math.max(2, entry.bladeWidthMm) : (entry.bulletType === 'Broadhead' ? 26.0 : 7.5);
      } else {
        delete entry.tipAreaMm2;
        delete entry.bladeWidthMm;
      }
    }

  if (targetKey === 'meleeWeapons') {
    const swType = entry.swingDamageType || 'none';
    const thType = entry.thrustDamageType || 'none';
    entry.swing = swType === 'none'
      ? null
      : {
          damageType: swType,
          edgeWidthMm: swType === 'blunt' ? 24 : 0.5,
          contactLenCm: Number.isFinite(entry.swingContactLenCm) ? entry.swingContactLenCm : 8.5,
          bevelDeg: swType === 'blunt' ? 140 : 25,
          effMassRatio: cloneFrom?.swing?.effMassRatio ?? 0.88,
          extraBodyKg: cloneFrom?.swing?.extraBodyKg ?? (entry.grip === '2h' ? 2.4 : 1.3)
        };
    entry.thrust = thType === 'none'
      ? null
      : {
          damageType: thType,
          tipAreaMm2: Number.isFinite(entry.thrustTipAreaMm2) ? entry.thrustTipAreaMm2 : (thType === 'blunt' ? 300 : 5.5),
          taperDeg: thType === 'blunt' ? 180 : 20,
          effMassRatio: cloneFrom?.thrust?.effMassRatio ?? 0.94,
          extraBodyKg: cloneFrom?.thrust?.extraBodyKg ?? (entry.grip === '2h' ? 4.2 : 2.8)
        };
    delete entry.swingDamageType;
    delete entry.swingContactLenCm;
    delete entry.thrustDamageType;
    delete entry.thrustTipAreaMm2;
    if (cloneFrom && isProtectedDataEntry('meleeWeapons', cloneFrom)) {
      entry.category = cloneFrom.category === 'natural' ? 'custom_natural' : 'blade_short';
      if (entry.era === 'natural') entry.era = 'modern';
    }
  }

  if (targetKey === 'armors') {
    entry.label = entry.name || id;
    entry.slot = entry.slot === 'helmet' ? 'helmet' : 'body';
    entry.covers = coversModeToArray(entry.coversMode, entry.slot);
    entry.meltRisk = entry.meltRisk === 'true' || entry.meltRisk === true;
    delete entry.coversMode;
  }

  if (targetKey === 'combatants') {
    const spSpec = getSpeciesSpec(entry.species);
    entry.species = spSpec.key;
    entry.profession = spSpec.isAnimal ? '' : String(formData.profession || '').trim().slice(0, 80);
    entry.nonCombatSkills = spSpec.isAnimal ? normalizeNonCombatSkills(null) : normalizeNonCombatSkills(formData.nonCombatSkills);
    entry.canShoot = spSpec.canShoot;
    entry.posture = normalizePostureForSpecies(spSpec.key, entry.posture);
    entry.isMook = Boolean(formData.isMook);
    entry.mountId = !spSpec.isAnimal && typeof formData.mountId === 'string' && formData.mountId.trim() && formData.mountId !== id
      ? formData.mountId.trim()
      : null;
    entry.traits = normalizePhysiologyTraits({
      bloodless: Boolean(formData.traitBloodless),
      painless: Boolean(formData.traitPainless),
      nonBreathing: Boolean(formData.traitNonBreathing),
      stunImmune: Boolean(formData.traitStunImmune),
      regenPerHour: Number(formData.traitRegenPerHour) || 0,
      weaknesses: Array.isArray(formData.traitWeaknesses) ? formData.traitWeaknesses : []
    }, spSpec.traits);
    entry.cyberware = spSpec.isAnimal ? [] : normalizeCyberwareList(formData.cyberware);
    const shPresetKey = formData.energyShieldPreset || (prev?.energyShield?.enabled ? prev.energyShield.presetKey : 'none');
    entry.energyShield = normalizeEnergyShield(
      prev?.energyShield && prev.energyShield.presetKey === shPresetKey
        ? prev.energyShield
        : null,
      shPresetKey
    );
    delete entry.traitBloodless;
    delete entry.traitPainless;
    delete entry.traitNonBreathing;
    delete entry.traitStunImmune;
    delete entry.traitRegenPerHour;
    delete entry.traitWeaknesses;
    delete entry.energyShieldPreset;
    const lMax = Number.isFinite(Number(entry.luckMax)) ? Math.min(10, Math.max(0, Math.round(Number(entry.luckMax)))) : 0;
    entry.luckMax = lMax;
    if (prev && Number.isFinite(Number(prev.luckPoints))) {
      entry.luckPoints = lMax > (prev.luckMax || 0)
        ? Math.min(lMax, Math.max(0, prev.luckPoints + (lMax - (prev.luckMax || 0))))
        : Math.min(lMax, Math.max(0, prev.luckPoints));
    } else {
      entry.luckPoints = lMax;
    }
    if (spSpec.isAnimal) {
      entry.stance = 'auto';
      entry.weaponId = null;
      entry.ammoId = null;
      entry.ammoInMag = null;
      entry.shieldId = 'shd_none';
      entry.helmet = 'none';
      entry.visionOptic = 'none';
      entry.martialArts = [];
    } else {
      entry.stance = entry.stance || 'auto';
      entry.martialArts = normalizeMartialArtsList(formData.martialArts);
      entry.weaponId = entry.weaponId || null;
      entry.ammoId = entry.ammoId || null;
      if (!entry.weaponId) {
        entry.ammoInMag = null;
      } else if (prev && prev.weaponId !== entry.weaponId && (!Number.isFinite(entry.ammoInMag) || entry.ammoInMag === prev.ammoInMag)) {
        entry.ammoInMag = getWeaponMagCapacity(entry.weaponId);
      } else if (Number.isFinite(entry.ammoInMag)) {
        entry.ammoInMag = Math.max(0, Math.round(entry.ammoInMag));
      } else {
        entry.ammoInMag = getWeaponMagCapacity(entry.weaponId);
      }
      const ubSpec = UNDERBARREL_PRESETS[entry.underbarrel]?.glSpec;
      if (ubSpec) {
        entry.glRoundsLeft = Number.isFinite(entry.glRoundsLeft) ? Math.min(ubSpec.magCapacity || 1, Math.max(0, Math.round(entry.glRoundsLeft))) : (ubSpec.magCapacity || 1);
        if (!entry.glAmmoId) entry.glAmmoId = ubSpec.caliber === 'vog25' ? 'exp_vog25' : 'exp_40mm_he';
      } else {
        entry.glRoundsLeft = 0;
        entry.glAmmoId = entry.glAmmoId || null;
      }
    }
    if (prev) {
      entry.actionQueue = prev.actionQueue;
      entry.moveQueue = normalizeMoveQueue(prev.moveQueue);
      entry.decision = normalizeDecisionState(prev.decision);
      entry.aimState = prev.weaponId === entry.weaponId ? (prev.aimState || null) : null;
      entry.inventory = normalizeInventoryList(prev.inventory);
      entry.pos = prev.pos || { xM: 0, yM: -4, facingDeg: 0 };
      entry.medical = normalizeMedicalState(prev.medical, entry);
    } else if (cloneFrom) {
      entry.actionQueue = [];
      entry.moveQueue = [];
      entry.decision = null;
      entry.meleePrep = null;
      entry.aimState = null;
      entry.inventory = normalizeInventoryList(cloneFrom.inventory || []);
      const basePos = cloneFrom.pos || { xM: 0, yM: -4, facingDeg: 0 };
      entry.pos = {
        xM: Math.round(((basePos.xM || 0) + 1.0) * 10) / 10,
        yM: basePos.yM || 0,
        facingDeg: basePos.facingDeg || 0
      };
      entry.medical = normalizeMedicalState(null, entry);
    } else {
      entry.actionQueue = [];
      entry.moveQueue = [];
      entry.decision = null;
      entry.inventory = [];
      entry.pos = { xM: 0, yM: -4, facingDeg: 0 };
      entry.medical = normalizeMedicalState(null, entry);
    }
  }

  if (targetKey === 'customSpecies') {
    const isAnimal = formData.isAnimal !== 'false';
    const rawPostures = Array.isArray(formData.spPostures) ? formData.spPostures : [];
    const baseSpec = prev || cloneFrom || { postures: isAnimal ? ['Standing', 'Prone'] : ['Standing', 'Crouched', 'Prone'] };
    const cleanId = prev ? prev.id : String(id || `sp_custom_${Date.now()}`).toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    const stG = Number.isFinite(entry.groundYStanding) ? entry.groundYStanding : (baseSpec.groundYByPosture?.Standing ?? -48);
    const prG = Number.isFinite(entry.groundYProne) ? entry.groundYProne : (baseSpec.groundYByPosture?.Prone ?? -14);
    const stH = Number.isFinite(entry.maxHStanding) ? entry.maxHStanding : (baseSpec.maxHeightByPosture?.Standing ?? 84);
    const prH = Number.isFinite(entry.maxHProne) ? entry.maxHeightByPosture?.Prone ?? 34 : 34;
    const stM = Number.isFinite(entry.midHStanding) ? entry.midHStanding : (baseSpec.midHeightByPosture?.Standing ?? Math.round(stH * 0.55));
    const stAim = Number.isFinite(entry.aimYStanding) ? entry.aimYStanding : (baseSpec.defaultAimYByPosture?.Standing ?? 0);
    const prAim = Number.isFinite(entry.aimYProne) ? entry.aimYProne : (baseSpec.defaultAimYByPosture?.Prone ?? -2);
    const stW = Number.isFinite(entry.boxWStanding) ? entry.boxWStanding : (baseSpec.boxWidthByPosture?.Standing ?? 125);
    return normalizeSpeciesDef({
      ...baseSpec,
      id: cleanId,
      key: cleanId,
      name: String(formData.name || 'Custom Target').trim(),
      shortLabel: String(formData.shortLabel || '').trim(),
      isAnimal,
      silhouetteBase: formData.silhouetteBase || (isAnimal ? 'canine' : 'human'),
      canShoot: formData.canShoot === 'true',
      canParryWeapon: formData.canParryWeapon === 'true',
      canUseShield: formData.canUseShield === 'true',
      refHeightCm: entry.refHeightCm,
      defaultHeightCm: entry.defaultHeightCm,
      defaultMassKg: entry.defaultMassKg,
      defaultStrength: entry.defaultStrength,
      defaultAgility: entry.defaultAgility,
      defaultEndurance: entry.defaultEndurance,
      defaultSkill: entry.defaultSkill,
      defaultMeleeSkill: entry.defaultMeleeSkill,
      defaultMarksmanship: entry.defaultMarksmanship,
      defaultArcherySkill: entry.defaultArcherySkill,
      defaultThrowSkill: entry.defaultThrowSkill,
      defaultMeleeWeaponId: formData.defaultMeleeWeaponId || 'mwpn_unarmed',
      moveSpeedsMs: {
        walk: entry.walkMs,
        tactical: entry.tacticalMs,
        sprint: entry.sprintMs
      },
      postures: rawPostures.length > 0 ? rawPostures : (isAnimal ? ['Standing', 'Prone'] : ['Standing', 'Crouched', 'Prone']),
      postureSpeedMult: {
        Standing: 1.0,
        Crouched: Number.isFinite(entry.multCrouched) ? entry.multCrouched : 0.58,
        Prone: Number.isFinite(entry.multProne) ? entry.multProne : 0.24
      },
      groundYByPosture: Object.assign({}, baseSpec.groundYByPosture, { Standing: stG, Prone: prG }),
      maxHeightByPosture: Object.assign({}, baseSpec.maxHeightByPosture, { Standing: stH, Prone: prH }),
      midHeightByPosture: Object.assign({}, baseSpec.midHeightByPosture, { Standing: stM }),
      defaultAimYByPosture: Object.assign({}, baseSpec.defaultAimYByPosture, { Standing: stAim, Prone: prAim }),
      boxWidthByPosture: Object.assign({}, baseSpec.boxWidthByPosture, { Standing: stW }),
      traits: normalizePhysiologyTraits({
        bloodless: Boolean(formData.traitBloodless),
        painless: Boolean(formData.traitPainless),
        nonBreathing: Boolean(formData.traitNonBreathing),
        stunImmune: Boolean(formData.traitStunImmune),
        regenPerHour: Number(formData.traitRegenPerHour) || 0,
        weaknesses: Array.isArray(formData.traitWeaknesses) ? formData.traitWeaknesses : []
      }),
      tokenSpec: {
        widthM: entry.tokenWidthM,
        lengthM: entry.tokenLengthM,
        headR: entry.tokenHeadR,
        headOffsetM: entry.tokenHeadOffsetM,
        earShape: formData.tokenEarShape || 'pointed',
        color: formData.tokenColor || null
      }
    });
  }

  if (targetKey === 'customVehicleArchetypes') {
    const cleanId = prev ? prev.id : String(id || `varch_${Date.now()}`).toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    const [lenM, widM, hM] = splitNumList(formData.dimsM, [4.75, 1.84, 1.44]);
    const [dragCd, fArea] = splitNumList(formData.aeroStr, [0.30, 2.28]);
    const [pkTorq, pkTorqRpm] = splitNumList(formData.engTorqueStr, [320, 2600]);
    const [pkPwr, pkPwrRpm] = splitNumList(formData.engPowerStr, [165, 5600]);
    const [idRpm, stRpm, rdRpm] = splitNumList(formData.engRpmStr, [750, 560, 6500]);
    const gearRatios = String(formData.gearRatiosStr || '')
      .split(',')
      .map((s) => parseFloat(s.trim()))
      .filter((n) => Number.isFinite(n) && n >= 0.4 && n <= 18.0);
    const [revR, finD, effT, shfT] = splitNumList(formData.transMiscStr, [3.45, 3.65, 0.88, 0.28]);
    const [fMm, sMm, rMm, tpMm] = splitNumList(formData.armorMmStr, [1.4, 1.1, 1.1, 0.9]);
    const seats = String(formData.seatsSpec || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const [roleRaw, lblRaw, expRaw] = line.split(':').map((x) => x.trim());
        return { role: roleRaw || 'passenger', label: lblRaw || roleRaw || 'Seat', exposed: expRaw === 'exposed', hatchCanOpen: false };
      });
    const defaultMounts = String(formData.mountsSpec || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const [slotRaw, wpnRaw, lblRaw] = line.split(':').map((x) => x.trim());
        return { slot: slotRaw || 'pintle', weaponId: wpnRaw || 'vw_m2hb_50', label: lblRaw || 'Weapon Mount', stabilizer: 'none', traverseRateDegS: 45, poweredTraverse: false, baseReloadSec: 6, roundsReady: 40 };
      });
    return normalizeVehicleArchetypeDef({
      id: cleanId,
      key: cleanId,
      name: String(formData.name || 'Custom Vehicle').trim(),
      category: formData.category === 'military' ? 'military' : 'civilian',
      silhouetteBase: formData.silhouetteBase || 'sedan',
      svgClass: String(formData.svgClass || '').trim() || cleanId,
      massKg: entry.massKg,
      lengthM: lenM,
      widthM: widM,
      heightM: hM,
      wheelbaseM: entry.wheelbaseM,
      trackWidthM: entry.trackWidthM,
      cgHeightM: entry.cgHeightM,
      wheelRadiusM: entry.wheelRadiusM,
      groundClearanceM: entry.groundClearanceM,
      dragCd,
      frontalAreaM2: fArea,
      crumpleStiffnessKNm: entry.crumpleStiffnessKNm,
      driveType: formData.driveType || 'fwd',
      isTracked: formData.driveType === 'tracked',
      wheelCount: entry.wheelCount,
      restraintLevel: formData.restraintLevel || 'airbag_belt',
      hasAbs: Boolean(formData.hasAbs),
      hasEsc: Boolean(formData.hasEsc),
      runFlatTires: Boolean(formData.runFlatTires),
      maxSteerDeg: entry.maxSteerDeg,
      maxBrakeDecelG: entry.maxBrakeDecelG,
      engine: {
        label: String(formData.engLabel || 'Engine').trim(),
        fuelType: formData.engFuel || 'gasoline',
        peakTorqueNm: pkTorq,
        peakTorqueRpm: pkTorqRpm,
        peakPowerKw: pkPwr,
        peakPowerRpm: pkPwrRpm,
        idleRpm: idRpm,
        stallRpm: stRpm,
        redlineRpm: rdRpm
      },
      transmission: {
        type: formData.transType || 'auto',
        gearRatios: gearRatios.length > 0 ? gearRatios : [3.75, 2.22, 1.48, 1.12, 0.88],
        reverseRatio: revR,
        finalDrive: finD,
        efficiency: effT,
        shiftTimeSec: shfT
      },
      armorSummary: { frontMm: fMm, sideMm: sMm, rearMm: rMm, roofMm: tpMm, hasEra: formData.hasEra === 'true' },
      seats: seats.length > 0 ? seats : undefined,
      defaultMounts
    });
  }

  return entry;
}

function cleanupDeletedDataReferences(targetKey, deletedIds) {
  if (!deletedIds || deletedIds.size === 0) return;
  if (targetKey === 'weapons') {
    db.combatants.forEach((c) => {
      if (deletedIds.has(c.weaponId)) {
        c.weaponId = null;
        c.ammoInMag = null;
      }
    });
  } else if (targetKey === 'ammo') {
    db.combatants.forEach((c) => {
      if (deletedIds.has(c.ammoId)) c.ammoId = null;
    });
    if (db.directShot && deletedIds.has(db.directShot.ammoId)) {
      db.directShot.ammoId = null;
    }
  } else if (targetKey === 'meleeWeapons') {
    const unarmedExists = db.meleeWeapons.some((mw) => mw.id === 'mwpn_unarmed');
    const humanFallback = unarmedExists ? 'mwpn_unarmed' : (db.meleeWeapons.at(0)?.id || null);
    db.combatants.forEach((c) => {
      if (deletedIds.has(c.meleeWeaponId)) {
        const spSpec = getSpeciesSpec(c);
        c.meleeWeaponId = spSpec.isAnimal ? spSpec.defaultMeleeWeaponId : humanFallback;
      }
    });
    if (db.directShot && deletedIds.has(db.directShot.meleePresetId)) {
      db.directShot.meleePresetId = '';
    }
  } else if (targetKey === 'shields') {
    db.combatants.forEach((c) => {
      if (deletedIds.has(c.shieldId)) c.shieldId = 'shd_none';
    });
  } else if (targetKey === 'customSpecies') {
    db.combatants.forEach((c) => {
      if (deletedIds.has(c.species)) c.species = 'human';
    });
    if (db.customSilhouettes) {
      deletedIds.forEach((spId) => {
        Object.keys(db.customSilhouettes).forEach((pk) => {
          if (pk.startsWith(`${String(spId).toLowerCase()}/`)) delete db.customSilhouettes[pk];
        });
      });
    }
  } else if (targetKey === 'armors') {
    db.combatants.forEach((c) => {
      if (deletedIds.has(c.bodyArmor)) c.bodyArmor = 'none';
      if (deletedIds.has(c.helmet)) c.helmet = 'none';
    });
    Object.values(db.terminalOverridesByCombatant || {}).forEach((ov) => {
      if (deletedIds.has(ov.bodyArmor)) ov.bodyArmor = 'character';
      if (deletedIds.has(ov.helmet)) ov.helmet = 'character';
    });
    if (db.terminalOverrides) {
      if (deletedIds.has(db.terminalOverrides.bodyArmor)) db.terminalOverrides.bodyArmor = 'character';
      if (deletedIds.has(db.terminalOverrides.helmet)) db.terminalOverrides.helmet = 'character';
    }
    syncArmorCatalog(db.armors);
  } else if (targetKey === 'explosives') {
    if (db.explosiveShot && deletedIds.has(db.explosiveShot.explosiveId)) {
      db.explosiveShot.explosiveId = db.explosives.at(0)?.id || '';
    }
  } else if (targetKey === 'combatants') {
    if (!db.combatants.some((c) => c.id === db.shooterId)) db.shooterId = db.combatants.at(0)?.id || null;
    if (!db.combatants.some((c) => c.id === db.targetId)) db.targetId = db.combatants.at(0)?.id || null;
    if (db.map && !db.combatants.some((c) => c.id === db.map.selectedCombatantId)) {
      db.map.selectedCombatantId = db.combatants.at(0)?.id || null;
    }
  }
}

function syncDataManagerAiUi() {
  renderDataManagerAiState({
    activeTab: appState.dmActiveTab,
    apiConfig: loadAiConfig(),
    busy: appState.dmAiBusy,
    statusMsg: appState.dmAiStatus.msg,
    statusKind: appState.dmAiStatus.kind,
    stagedAmmo: appState.dmStagedAmmo,
    onToggleAmmoChecked(idx, checked) {
      if (appState.dmStagedAmmo[idx]) appState.dmStagedAmmo[idx]._checked = checked;
      syncDataManagerAiUi();
    }
  });
}

function commitStagedAiAmmo() {
  const chosen = appState.dmStagedAmmo.filter((a) => a && a._checked !== false);
  if (chosen.length === 0) return 0;
  const stamp = Date.now();
  chosen.forEach((raw, idx) => {
    const clean = Object.assign({}, raw, {
      id: `ammo_ai_${stamp}_${idx}_${Math.floor(Math.random() * 1000)}`
    });
    delete clean._checked;
    db.ammo.push(clean);
  });
  appState.dmStagedAmmo = [];
  return chosen.length;
}

export const dmNavStack = [];

function syncDmBackButton() {
  const btn = document.getElementById('btn-dm-nav-back');
  if (!btn) return;
  const top = dmNavStack.at(-1) || null;
  if (!top) {
    btn.classList.add('hidden');
    return;
  }
  btn.textContent = `← Back to ${top.label}`;
  btn.classList.remove('hidden');
}

function openDataManagerAt(tab, itemId = null, returnEntry = null) {
  if (returnEntry) dmNavStack.push(returnEntry);
  const validTab = tab || 'characters';
  const targetKey = validTab === 'characters' ? 'combatants' : validTab;
  appState.dmActiveTab = validTab;
  const col = db[targetKey] || [];
  appState.dmSelectedId = itemId && col.some((x) => x.id === itemId)
    ? itemId
    : (col.at(0)?.id || null);
  appState.dmStagedAmmo = [];
  appState.dmAiStatus = { msg: '', kind: '' };
  document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === appState.dmActiveTab));
  refreshDataManager();
  syncDmBackButton();
  document.getElementById('data-modal')?.classList.remove('hidden');
}

function refreshDataManager() {
  renderDataManager(
    Object.assign({}, db, { characters: db.combatants }),
    appState.dmActiveTab,
    appState.dmSelectedId,
    {
      onUploadSilhouette(packKey, aspect, parsedSvg, mirrorAspect = null) {
        if (!db.customSilhouettes || typeof db.customSilhouettes !== 'object') db.customSilhouettes = {};
        if (!db.customSilhouettes[packKey]) db.customSilhouettes[packKey] = {};
        db.customSilhouettes[packKey][aspect] = parsedSvg;
        if (mirrorAspect) {
          let mMarkup = `<g transform="scale(-1, 1)">${parsedSvg.markup}</g>`;
          if (packKey.startsWith('vehicles/')) {
            mMarkup = mMarkup
              .replace(/data-wheel-key="fl"/g, 'data-wheel-key="__tmp_fr__"')
              .replace(/data-wheel-key="fr"/g, 'data-wheel-key="fl"')
              .replace(/data-wheel-key="__tmp_fr__"/g, 'data-wheel-key="fr"')
              .replace(/data-wheel-key="rl"/g, 'data-wheel-key="__tmp_rr__"')
              .replace(/data-wheel-key="rr"/g, 'data-wheel-key="rl"')
              .replace(/data-wheel-key="__tmp_rr__"/g, 'data-wheel-key="rr"');
          }
          db.customSilhouettes[packKey][mirrorAspect] = { viewBox: parsedSvg.viewBox, markup: mMarkup };
        }
        syncAllDynamicRegistries();
        persistAndRefresh();
        refreshDataManager();
        appHooks.refreshBallisticsView();
        appHooks.refreshVehiclesView?.();
      },
      onClearSilhouette(packKey, aspect) {
        if (db.customSilhouettes?.[packKey]?.[aspect]) {
          delete db.customSilhouettes[packKey][aspect];
          if (Object.keys(db.customSilhouettes[packKey]).length === 0) {
            delete db.customSilhouettes[packKey];
          }
          syncAllDynamicRegistries();
          persistAndRefresh();
          refreshDataManager();
          appHooks.refreshBallisticsView();
          appHooks.refreshVehiclesView?.();
        }
      },
      onOpenStudio(opts) {
        appHooks.openSilhouetteStudio?.(opts);
      },
      onGenerateCharacter() {
        appHooks.openCharacterGenerator?.();
      },
      onEditConditions(charId) {
        document.getElementById('data-modal')?.classList.add('hidden');
        appHooks.openMedicalModal?.(charId);
      },
      onOpenCharSubModal(kind, charId) {
        if (!charId) return;
        document.getElementById('data-modal')?.classList.add('hidden');
        if (kind === 'medical') appHooks.openMedicalModal?.(charId);
        else if (kind === 'inventory') appHooks.openInventoryModal?.(charId);
        else if (kind === 'physique') appHooks.openPhysiqueModal?.(charId);
      },
      onJumpToEntry(targetTab, targetId) {
        const curKey = appState.dmActiveTab === 'characters' ? 'combatants' : appState.dmActiveTab;
        const curItem = (db[curKey] || []).find((x) => x.id === appState.dmSelectedId) || null;
        const curLabel = curItem ? (curItem.name || curItem.label || curItem.id) : (appState.dmActiveTab === 'characters' ? 'Characters' : appState.dmActiveTab);
        openDataManagerAt(targetTab, targetId, {
          kind: 'dm',
          tab: appState.dmActiveTab,
          id: appState.dmSelectedId,
          label: curLabel
        });
      },
      onSelectEntry(id) {
        appState.dmSelectedId = id;
        appState.dmStagedAmmo = [];
        appState.dmAiStatus = { msg: '', kind: '' };
        refreshDataManager();
      },
      onSaveEntry(tab, existingId, formData) {
        const targetKey = tab === 'characters' ? 'combatants' : tab;
        const id = existingId || (tab + '_' + Date.now());
        const prev = existingId ? db[targetKey].find((item) => item.id === existingId) : null;
        const entry = parseDataManagerFormEntry(targetKey, id, formData, prev, null);

        if (existingId) {
          const idx = db[targetKey].findIndex((item) => item.id === existingId);
          if (idx !== -1) db[targetKey][idx] = entry;
        } else {
          db[targetKey].push(entry);
        }
        if (targetKey === 'armors') syncArmorCatalog(db.armors);
        if (targetKey === 'customSpecies' || targetKey === 'customVehicleArchetypes') syncAllDynamicRegistries();

        const extraAmmoCount = commitStagedAiAmmo();
        appState.dmAiStatus = extraAmmoCount > 0
          ? { msg: `Saved "${entry.name || entry.label || id}" + ${extraAmmoCount} matching ammunition load${extraAmmoCount === 1 ? '' : 's'}.`, kind: 'ok' }
          : { msg: '', kind: '' };

        appState.dmSelectedId = entry.id;
        appState.lastSimResult = null;
        appHooks.syncTargetControls();
        persistAndRefresh();
        refreshDataManager();
        appHooks.refreshBallisticsView();
      },
      onCopyEntry(tab, sourceId, formData) {
        const targetKey = tab === 'characters' ? 'combatants' : tab;
        const src = (db[targetKey] || []).find((item) => item.id === sourceId);
        if (!src) return;
        appState.dmStagedAmmo = [];
        appState.dmAiStatus = { msg: '', kind: '' };
        const newId = tab + '_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
        const entry = parseDataManagerFormEntry(targetKey, newId, formData, null, src);
        const baseName = String(entry.name || src.name || src.label || 'Entry').trim();
        entry.name = baseName.endsWith(' (Copy)') ? baseName + ' 2' : baseName + ' (Copy)';
        if (targetKey === 'armors') entry.label = entry.name;

        const srcIdx = db[targetKey].findIndex((item) => item.id === sourceId);
        if (srcIdx !== -1) {
          db[targetKey].splice(srcIdx + 1, 0, entry);
        } else {
          db[targetKey].push(entry);
        }
        if (targetKey === 'armors') syncArmorCatalog(db.armors);
        if (targetKey === 'customSpecies' || targetKey === 'customVehicleArchetypes') syncAllDynamicRegistries();

        appState.dmSelectedId = entry.id;
        appState.lastSimResult = null;
        appHooks.syncTargetControls();
        persistAndRefresh();
        refreshDataManager();
        appHooks.refreshBallisticsView();
      },
      onDeleteEntry(tab, id) {
        const targetKey = tab === 'characters' ? 'combatants' : tab;
        const item = (db[targetKey] || []).find((x) => x.id === id);
        if (!item) return;
        if (isProtectedDataEntry(targetKey, item)) {
          alert('This protected core item cannot be deleted.');
          return;
        }
        if (targetKey === 'combatants' && db[targetKey].length <= 1) {
          alert('At least one entry must remain in this category.');
          return;
        }
        appState.dmStagedAmmo = [];
        appState.dmAiStatus = { msg: '', kind: '' };
        db[targetKey] = db[targetKey].filter((it) => it.id !== id);
        cleanupDeletedDataReferences(targetKey, new Set([id]));
        if (targetKey === 'customSpecies' || targetKey === 'customVehicleArchetypes') syncAllDynamicRegistries();
        appState.dmSelectedId = db[targetKey].at(0) ? db[targetKey].at(0).id : null;

        appState.lastSimResult = null;
        appHooks.syncTargetControls();
        persistAndRefresh();
        refreshDataManager();
        appHooks.refreshBallisticsView();
      },
      onDeleteAllCategory(tab) {
        const targetKey = tab === 'characters' ? 'combatants' : tab;
        const list = db[targetKey] || [];
        let toKeep = [];
        let toDelete = [];
        if (targetKey === 'combatants') {
          if (list.length <= 1) return;
          const keepItem = list.find((c) => c.id === db.shooterId) || list[0];
          toKeep = [keepItem];
          toDelete = list.filter((c) => c.id !== keepItem.id);
        } else {
          toKeep = list.filter((item) => isProtectedDataEntry(targetKey, item));
          toDelete = list.filter((item) => !isProtectedDataEntry(targetKey, item));
        }
        if (toDelete.length === 0) return;
        const keepNote = toKeep.length > 0
          ? `\n\n(${toKeep.length} protected core item${toKeep.length === 1 ? '' : 's'} will remain so animals / "Nothing" options stay intact.)`
          : '';
        if (!window.confirm(`Delete ${toDelete.length} item${toDelete.length === 1 ? '' : 's'} from this category? Any combatants using them will switch to None / Unarmed.${keepNote}`)) {
          return;
        }
        appState.dmStagedAmmo = [];
        appState.dmAiStatus = { msg: '', kind: '' };
        const deletedIds = new Set(toDelete.map((x) => x.id));
        db[targetKey] = toKeep;
        cleanupDeletedDataReferences(targetKey, deletedIds);
        if (targetKey === 'customSpecies' || targetKey === 'customVehicleArchetypes') syncAllDynamicRegistries();
        appState.dmSelectedId = db[targetKey].at(0) ? db[targetKey].at(0).id : null;

        appState.lastSimResult = null;
        appHooks.syncTargetControls();
        persistAndRefresh();
        refreshDataManager();
        appHooks.refreshBallisticsView();
      }
    }
  );
  syncDataManagerAiUi();
  syncDmBackButton();
}


export function bindDataModalsEvents() {
  appHooks.openDataManagerAt = openDataManagerAt;
  appHooks.refreshDataManagerView = () => {
    const modal = document.getElementById('data-modal');
    if (modal && !modal.classList.contains('hidden')) refreshDataManager();
  };

  document.getElementById('btn-open-data').addEventListener('click', () => {
    dmNavStack.length = 0;
    openDataManagerAt('characters', db.combatants.at(0)?.id || null, null);
  });

  document.getElementById('btn-dm-nav-back')?.addEventListener('click', () => {
    const prev = dmNavStack.pop();
    if (!prev) {
      syncDmBackButton();
      return;
    }
    if (prev.kind === 'inventory') {
      document.getElementById('data-modal')?.classList.add('hidden');
      syncDmBackButton();
      appHooks.openInventoryModal?.(prev.combatantId);
    } else {
      openDataManagerAt(prev.tab, prev.id, null);
    }
  });

  document.getElementById('btn-close-data').addEventListener('click', () => {
    dmNavStack.length = 0;
    appState.dmStagedAmmo = [];
    appState.dmAiStatus = { msg: '', kind: '' };
    syncDmBackButton();
    document.getElementById('data-modal').classList.add('hidden');
  });

  document.getElementById('btn-dm-delete-all-data')?.addEventListener('click', () => {
    const allKeys = ['weapons', 'ammo', 'meleeWeapons', 'shields', 'armors', 'explosives', 'environments', 'customSpecies', 'customVehicleArchetypes', 'combatants'];
    const plan = [];
    let totalDelete = 0;
    let totalKeep = 0;
    allKeys.forEach((key) => {
      const list = Array.isArray(db[key]) ? db[key] : [];
      let toKeep = [];
      let toDelete = [];
      if (key === 'combatants') {
        if (list.length > 0) {
          const keepItem = list.find((c) => c.id === db.shooterId) || list[0];
          toKeep = [keepItem];
          toDelete = list.filter((c) => c.id !== keepItem.id);
        }
      } else {
        toKeep = list.filter((item) => isProtectedDataEntry(key, item));
        toDelete = list.filter((item) => !isProtectedDataEntry(key, item));
      }
      totalDelete += toDelete.length;
      totalKeep += toKeep.length;
      plan.push({ key, toKeep, toDelete });
    });

    if (totalDelete === 0) {
      alert('No non-protected entries remain to delete.');
      return;
    }

    const msg = `Delete ALL ${totalDelete} non-protected entries across every Data Manager category?\n\n` +
      `(${totalKeep} protected core entries — Unarmed, Animal natural weapons, No Shield, and 1 remaining combatant — will be kept so the workbench stays intact.)`;
    if (!window.confirm(msg)) return;

    appState.dmStagedAmmo = [];
    appState.dmAiStatus = { msg: '', kind: '' };

    plan.forEach(({ key, toKeep, toDelete }) => {
      if (toDelete.length === 0) return;
      const deletedIds = new Set(toDelete.map((x) => x.id));
      db[key] = toKeep;
      cleanupDeletedDataReferences(key, deletedIds);
    });

    if (db.map) {
      db.map.meleeClinches = [];
      db.map.activeExplosives = [];
      db.map.activeBullets = [];
    }
    db.customSilhouettes = {};
    syncAllDynamicRegistries();
    clearSimState();
    appState.lastMeleePanelResult = null;
    const activeTargetKey = appState.dmActiveTab === 'characters' ? 'combatants' : appState.dmActiveTab;
    appState.dmSelectedId = (db[activeTargetKey] || []).at(0)?.id || null;
    appHooks.syncTargetControls();
    persistAndRefresh();
    refreshDataManager();
    appHooks.refreshBallisticsView();
  });

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      appState.dmActiveTab = btn.dataset.tab;
      const targetKey = appState.dmActiveTab === 'characters' ? 'combatants' : appState.dmActiveTab;
      appState.dmSelectedId = db[targetKey].at(0) ? db[targetKey].at(0).id : null;
      appState.dmStagedAmmo = [];
      appState.dmAiStatus = { msg: '', kind: '' };
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
      refreshDataManager();
    });
  });

  const toggleAiSettingsDrawer = (forceOpen = null) => {
    const panel = document.getElementById('dm-ai-settings');
    if (!panel) return;
    const open = forceOpen !== null ? forceOpen : panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !open);
    if (open) {
      const cfg = loadAiConfig();
      const kEl = document.getElementById('dm-ai-key-input');
      const mEl = document.getElementById('dm-ai-model-input');
      if (kEl) kEl.value = cfg.apiKey || '';
      if (mEl) mEl.value = cfg.model || 'gemini-2.5-flash';
    }
  };
  document.getElementById('btn-dm-ai-settings')?.addEventListener('click', () => toggleAiSettingsDrawer());
  document.getElementById('dm-ai-key-status')?.addEventListener('click', () => toggleAiSettingsDrawer());

  document.getElementById('btn-dm-ai-save-cfg')?.addEventListener('click', () => {
    const apiKey = document.getElementById('dm-ai-key-input')?.value || '';
    const model = document.getElementById('dm-ai-model-input')?.value || '';
    saveAiConfig({ apiKey, model });
    toggleAiSettingsDrawer(false);
    appState.dmAiStatus = { msg: 'Gemini API settings saved locally in this browser.', kind: 'ok' };
    syncDataManagerAiUi();
  });

  document.getElementById('btn-dm-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    const kEl = document.getElementById('dm-ai-key-input');
    if (kEl) kEl.value = '';
    appState.dmAiStatus = { msg: 'Gemini API key cleared from this browser.', kind: '' };
    syncDataManagerAiUi();
  });

  document.getElementById('btn-dm-ai-add-ammo-now')?.addEventListener('click', () => {
    const count = commitStagedAiAmmo();
    if (count > 0) {
      appHooks.syncTargetControls();
      persistAndRefresh();
      refreshDataManager();
      appHooks.refreshBallisticsView();
      appState.dmAiStatus = { msg: `Added ${count} matching ammunition load${count === 1 ? '' : 's'} to Ammunition.`, kind: 'ok' };
      syncDataManagerAiUi();
    }
  });

  document.getElementById('dm-ai-query')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      document.getElementById('btn-dm-ai-fill')?.click();
    }
  });

  document.getElementById('btn-dm-ai-fill')?.addEventListener('click', async () => {
    if (appState.dmAiBusy) return;
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      toggleAiSettingsDrawer(true);
      document.getElementById('dm-ai-key-input')?.focus();
      appState.dmAiStatus = { msg: 'Enter your Gemini API key and click Save Settings first.', kind: 'err' };
      syncDataManagerAiUi();
      return;
    }
    const query = document.getElementById('dm-ai-query')?.value.trim() || '';
    if (!query) {
      appState.dmAiStatus = { msg: 'Enter an item description first.', kind: 'err' };
      syncDataManagerAiUi();
      return;
    }

    const includeAmmo = Boolean(document.getElementById('dm-ai-include-ammo')?.checked);
    const ammoCount = parseInt(document.getElementById('dm-ai-ammo-count')?.value, 10) || 3;

    // Always force "+ New Entry" mode so AI autofill never overwrites existing items
    appState.dmSelectedId = null;
    appState.dmStagedAmmo = [];
    appState.dmAiBusy = true;
    appState.dmAiStatus = { msg: 'Querying Gemini...', kind: '' };
    refreshDataManager();

    try {
      const res = await queryGeminiForTab({
        apiKey: cfg.apiKey,
        model: cfg.model,
        tab: appState.dmActiveTab,
        query,
        includeAmmo,
        ammoCount,
        db
      });
      const formEl = document.getElementById('modal-entry-form');
      applyDataManagerFormValues(formEl, appState.dmActiveTab, res.entry);
      appState.dmStagedAmmo = res.matchingAmmo || [];
      const ammoNote = appState.dmStagedAmmo.length > 0 ? ` (${appState.dmStagedAmmo.length} matching ammo loads staged)` : '';
      appState.dmAiStatus = {
        msg: (res.notes || 'Filled new entry form. Review fields and click Save Entry.') + ammoNote,
        kind: 'ok'
      };
    } catch (err) {
      appState.dmAiStatus = { msg: err?.message || 'Gemini request failed.', kind: 'err' };
    } finally {
      appState.dmAiBusy = false;
      syncDataManagerAiUi();
    }
  });


  const countSelectedItems = (selMap) =>
    Object.values(selMap).reduce((sum, s) => sum + (s instanceof Set ? s.size : 0), 0);

  const updateExportSummary = () => {
    const cnt = countSelectedItems(appState.exportSelectionIds);
    const incScene = Boolean(document.getElementById('export-include-scene')?.checked);
    const incSettings = Boolean(document.getElementById('export-include-settings')?.checked);
    const sumEl = document.getElementById('export-selection-summary');
    const okBtn = document.getElementById('btn-export-confirm');
    const extras = [];
    if (incScene) extras.push('Active Scene');
    if (incSettings) extras.push('Settings');
    if (sumEl) sumEl.textContent = cnt + ' items selected' + (extras.length ? ' + ' + extras.join(' + ') : '');
    if (okBtn) okBtn.disabled = cnt === 0 && !incScene && !incSettings;
  };

  const openExportModal = () => {
    appState.exportSelectionIds = {};
    TRANSFER_CATEGORIES.forEach(({ key }) => {
      appState.exportSelectionIds[key] = new Set((db[key] || []).map((item) => item.id));
    });
    const listEl = document.getElementById('export-category-list');
    appState.exportCatController = renderTransferCategoryList({
      listEl,
      categoriesMeta: TRANSFER_CATEGORIES,
      itemsByCategory: db,
      selectedIdsByCategory: appState.exportSelectionIds,
      onChange: updateExportSummary
    });
    const sceneChk = document.getElementById('export-include-scene');
    if (sceneChk) sceneChk.checked = true;
    const setChk = document.getElementById('export-include-settings');
    if (setChk) setChk.checked = true;
    updateExportSummary();
    document.getElementById('export-modal')?.classList.remove('hidden');
  };

  document.getElementById('btn-export-json')?.addEventListener('click', openExportModal);
  document.getElementById('btn-close-export')?.addEventListener('click', () => {
    document.getElementById('export-modal')?.classList.add('hidden');
  });
  document.getElementById('btn-cancel-export')?.addEventListener('click', () => {
    document.getElementById('export-modal')?.classList.add('hidden');
  });
  document.getElementById('export-include-scene')?.addEventListener('change', updateExportSummary);
  document.getElementById('export-include-settings')?.addEventListener('change', updateExportSummary);
  document.getElementById('btn-export-select-all')?.addEventListener('click', () => {
    appState.exportCatController?.setAll(true);
    const sc = document.getElementById('export-include-scene');
    if (sc) sc.checked = true;
    const st = document.getElementById('export-include-settings');
    if (st) st.checked = true;
    updateExportSummary();
  });
  document.getElementById('btn-export-select-none')?.addEventListener('click', () => {
    appState.exportCatController?.setAll(false);
    const sc = document.getElementById('export-include-scene');
    if (sc) sc.checked = false;
    const st = document.getElementById('export-include-settings');
    if (st) st.checked = false;
    updateExportSummary();
  });
  document.getElementById('btn-export-confirm')?.addEventListener('click', () => {
    const prefix = document.getElementById('export-filename-prefix')?.value || 'ballistica-ttrpg';
    const includeScene = Boolean(document.getElementById('export-include-scene')?.checked);
    const includeSettings = Boolean(document.getElementById('export-include-settings')?.checked);
    exportFilteredDatabaseToJson(
      db,
      { selectedIdsByCategory: appState.exportSelectionIds, includeScene, includeSettings },
      prefix
    );
    document.getElementById('export-modal')?.classList.add('hidden');
  });

  const updateImportSummary = () => {
    const cnt = countSelectedItems(appState.importSelectionIds);
    const incScene = Boolean(document.getElementById('import-include-scene')?.checked);
    const incSettings = Boolean(document.getElementById('import-include-settings')?.checked);
    const mode = document.querySelector('input[name="importMode"]:checked')?.value || 'merge';
    const mergeOpts = document.getElementById('import-merge-opts');
    if (mergeOpts) mergeOpts.classList.toggle('hidden', mode !== 'merge');
    const sumEl = document.getElementById('import-selection-summary');
    const okBtn = document.getElementById('btn-import-confirm');
    const extras = [];
    if (incScene) extras.push('Scene');
    if (incSettings) extras.push('Settings');
    if (sumEl) sumEl.textContent = (mode === 'replace' ? 'Replace DB: ' : 'Merge: ') + cnt + ' items' + (extras.length ? ' + ' + extras.join(' + ') : '');
    if (okBtn) okBtn.disabled = cnt === 0 && !incScene && !incSettings;
  };

  const openImportModal = (fileName, inspected) => {
    appState.pendingImportInspected = inspected;
    appState.importSelectionIds = {};
    const summaryParts = [];
    TRANSFER_CATEGORIES.forEach(({ key, label }) => {
      const list = inspected.categories[key] || [];
      if (list.length > 0) {
        appState.importSelectionIds[key] = new Set(list.map((it) => it.id));
        summaryParts.push(list.length + ' ' + label);
      }
    });
    if (inspected.hasScene) summaryParts.push('Active Scene');
    if (inspected.hasSettings) summaryParts.push('Game Settings');

    const fnEl = document.getElementById('import-file-name');
    const metaEl = document.getElementById('import-file-summary');
    if (fnEl) fnEl.textContent = fileName || 'Imported JSON';
    if (metaEl) metaEl.textContent = 'Schema v' + inspected.schemaVersion + ' • Contains: ' + (summaryParts.join(', ') || 'Empty');

    const mergeRadio = document.querySelector('input[name="importMode"][value="merge"]');
    if (mergeRadio) mergeRadio.checked = true;
    const polSel = document.getElementById('import-conflict-policy');
    if (polSel) polSel.value = 'overwrite';

    const sceneWrap = document.getElementById('import-scene-wrap');
    const sceneChk = document.getElementById('import-include-scene');
    if (sceneWrap) sceneWrap.classList.toggle('hidden', !inspected.hasScene);
    if (sceneChk) sceneChk.checked = Boolean(inspected.hasScene && countSelectedItems(appState.importSelectionIds) === 0);

    const setWrap = document.getElementById('import-settings-wrap');
    const setChk = document.getElementById('import-include-settings');
    if (setWrap) setWrap.classList.toggle('hidden', !inspected.hasSettings);
    if (setChk) setChk.checked = Boolean(inspected.hasSettings);

    appState.importCatController = renderTransferCategoryList({
      listEl: document.getElementById('import-category-list'),
      categoriesMeta: TRANSFER_CATEGORIES,
      itemsByCategory: inspected.categories,
      selectedIdsByCategory: appState.importSelectionIds,
      onChange: updateImportSummary
    });
    updateImportSummary();
    document.getElementById('import-modal')?.classList.remove('hidden');
  };
  appHooks.openImportModal = openImportModal;

  document.getElementById('btn-import-json')?.addEventListener('click', () => {
    document.getElementById('file-import-input').click();
  });
  document.getElementById('btn-import-choose-other')?.addEventListener('click', () => {
    document.getElementById('file-import-input').click();
  });
  document.getElementById('btn-close-import')?.addEventListener('click', () => {
    document.getElementById('import-modal')?.classList.add('hidden');
  });
  document.getElementById('btn-cancel-import')?.addEventListener('click', () => {
    document.getElementById('import-modal')?.classList.add('hidden');
  });
  document.querySelectorAll('input[name="importMode"]').forEach((r) => {
    r.addEventListener('change', () => {
      const mode = document.querySelector('input[name="importMode"]:checked')?.value || 'merge';
      const sceneChk = document.getElementById('import-include-scene');
      if (sceneChk && appState.pendingImportInspected?.hasScene) {
        sceneChk.checked = mode === 'replace';
      }
      updateImportSummary();
    });
  });
  document.getElementById('import-include-scene')?.addEventListener('change', updateImportSummary);
  document.getElementById('import-include-settings')?.addEventListener('change', updateImportSummary);
  document.getElementById('btn-import-select-all')?.addEventListener('click', () => {
    appState.importCatController?.setAll(true);
    const sc = document.getElementById('import-include-scene');
    if (sc && appState.pendingImportInspected?.hasScene) sc.checked = true;
    const st = document.getElementById('import-include-settings');
    if (st && appState.pendingImportInspected?.hasSettings) st.checked = true;
    updateImportSummary();
  });
  document.getElementById('btn-import-select-none')?.addEventListener('click', () => {
    appState.importCatController?.setAll(false);
    const sc = document.getElementById('import-include-scene');
    if (sc) sc.checked = false;
    const st = document.getElementById('import-include-settings');
    if (st) st.checked = false;
    updateImportSummary();
  });
  document.getElementById('btn-import-confirm')?.addEventListener('click', () => {
    if (!appState.pendingImportInspected) return;
    const mode = document.querySelector('input[name="importMode"]:checked')?.value || 'merge';
    const conflictPolicy = document.getElementById('import-conflict-policy')?.value || 'overwrite';
    const includeScene = Boolean(document.getElementById('import-include-scene')?.checked);
    const includeSettings = Boolean(document.getElementById('import-include-settings')?.checked);
    setDb(mergeImportedDatabase(db, appState.pendingImportInspected, {
      mode,
      conflictPolicy,
      includeScene,
      includeSettings,
      selectedIdsByCategory: appState.importSelectionIds
    }));
    appState.pendingImportInspected = null;
    clearSimState();
    appState.medModalCharId = null;
    appState.invModalCharId = null;
    document.getElementById('medical-modal')?.classList.add('hidden');
    document.getElementById('inventory-modal')?.classList.add('hidden');
    document.getElementById('import-modal')?.classList.add('hidden');
    appState.dmSelectedId = db.combatants.at(0) ? db.combatants.at(0).id : null;
    syncAllDynamicRegistries();
    appHooks.syncEnvStateToDom();
    appHooks.syncTargetControls();
    persistAndRefresh();
    appHooks.refreshNotebookModal?.();
    appHooks.refreshSettingsModal?.();
    appHooks.refreshBallisticsView();
  });

  document.getElementById('btn-reset-defaults').addEventListener('click', () => {
    if (!confirm('Reset all combatants, gear, encounter clock, and simulator inputs to default values?')) {
      return;
    }
    setDb(resetDatabase());
    clearSimState();
    appState.medModalCharId = null;
    appState.invModalCharId = null;
    document.getElementById('medical-modal')?.classList.add('hidden');
    document.getElementById('inventory-modal')?.classList.add('hidden');
    appState.dmSelectedId = db.combatants.at(0) ? db.combatants.at(0).id : null;
    appHooks.resetSimulatorInputs();
    syncAllDynamicRegistries();
    appHooks.syncEnvStateToDom();
    appHooks.syncTargetControls();
    persistAndRefresh();
    appHooks.refreshNotebookModal?.();
    appHooks.refreshSettingsModal?.();
    appHooks.refreshBallisticsView();
  });
  document.getElementById('file-import-input').addEventListener('change', async (e) => {
    const file = e.target.files.item(0);
    if (!file) return;
    try {
      const inspected = await parseJsonImportFile(file);
      openImportModal(file.name, inspected);
    } catch (err) {
      alert('Import failed: ' + err.message);
    }
    e.target.value = '';
  });
}

Object.assign(appHooks, {
  refreshDataManager
});
