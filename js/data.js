import { normalizeMedicalState } from './medical.js';
import { OUTFIT_STYLE_PRESETS, APPEARANCE_TRAIT_PRESETS } from './appearance.js';
import { normalizeGameSettings, syncGameSettings } from './settings.js';
import {
  getSpeciesSpec,
  normalizeSpeciesKey,
  normalizePostureForSpecies,
  HUMAN_STANCE_PRESETS,
  normalizeSpeciesDef,
  syncCustomSpeciesCatalog,
  getCustomSpeciesFallbackMap,
  normalizePhysiologyTraits
} from './species.js';
import {
  normalizeEnergyShield,
  normalizeCyberwareList,
  ENERGY_WEAPON_TYPES
} from './scifi.js';
import {
  normalizeCustomSilhouettesMap,
  syncCustomSilhouettesRegistry
} from './loader.js';
import {
  buildDefaultArmorArray,
  syncArmorCatalog,
  resolveDefaultArmorMassKg
} from './terminal.js';
import { normalizeInventoryList, computeCombatantInventorySummary } from './inventory.js';
import { normalizeMoveQueue } from './movement.js';
import { normalizeDecisionState } from './decision.js';
import { normalizeFiringSolution } from './marksmanship.js';
import {
  MUZZLE_DEVICE_PRESETS,
  WEAPON_OPTIC_PRESETS,
  STOCK_PRESETS,
  GRIP_PRESETS,
  UNDERBARREL_PRESETS
} from './attachments.js';
import { normalizeTerrainFeaturesList, TERRAIN_PRESETS } from './terrain.js';
import { createDefaultDetectionState, normalizeDetectionState } from './detection.js';
import { createDefaultLockpickingState, normalizeLockpickingState } from './lockpicking.js';
import { normalizeHotwiringState } from './hotwiring.js';
import { normalizeCommsState } from './comms.js';
import { normalizeHackingState } from './hacking.js';
import { normalizeSecurityBypassState } from './security-bypass.js';
import { normalizeSleightState } from './sleight.js';
import { normalizeSurveillanceState } from './surveillance.js';
import { normalizeClinicalState } from './clinical-medicine.js';
import { normalizeClimbingState } from './climbing.js';
import { normalizeSwimmingState } from './swimming.js';
import { normalizeDivingState } from './diving.js';
import { normalizeAirborneState } from './airborne.js';
import { normalizeAnimalHandlingState } from './animal-handling.js';
import { normalizeEodState } from './eod.js';
import { normalizeDemolitionState } from './demolition.js';
import { normalizeEvaState } from './eva.js';
import { normalizeBreachingState } from './breaching.js';
import { normalizeTrackingState } from './tracking.js';
import { normalizeForensicsState } from './forensics.js';
import { normalizeFirestartingState } from './firestarting.js';
import { normalizeHuntingState } from './hunting.js';
import { normalizeFishingState } from './fishing.js';
import { normalizeGatheringState } from './gathering.js';
import { normalizeWaterSourcingState } from './water-sourcing.js';
import { normalizeShelterState } from './shelter.js';
import { normalizeNavigationState } from './navigation.js';
import { normalizeCraftingState } from './crafting.js';
import { normalizeNegotiationState } from './negotiation.js';
import { normalizeDeceptionState } from './deception.js';
import { normalizeForgeryState } from './forgery.js';
import { normalizeCoercionState } from './coercion.js';
import { normalizeInterrogationState } from './interrogation.js';
import { normalizeSurvivalConfig } from './survival.js';
import { normalizeClinchesList } from './grappling.js';
import { normalizeMartialArtsList } from './martial-arts.js';
import { normalizeNonCombatSkills } from './character-gen.js';
import { normalizeEconomyState } from './economy.js';
import { normalizeObstacleObject } from './cover-damage.js';
import {
  normalizeVehicleState,
  normalizeVehicleArchetypeDef,
  syncCustomVehicleArchetypes,
  getCustomVehicleFallbackMap
} from './vehicles.js';
import { normalizeChaseObstacle, normalizeChaseTerrain } from './vehicle-map.js';
import { normalizeNotesList } from './notebook.js';
import {
  MAP_OBJECT_PRESETS,
  CHASE_OBJECT_PRESETS,
  TRAFFIC_DENSITY_PRESETS,
  TRAFFIC_FLOW_MODES,
  normalizeMapObject,
  normalizeChaseObject,
  normalizeTrafficVehicle
} from './map-objects.js';

export { normalizeInventoryList, computeCombatantInventorySummary, normalizeMoveQueue, normalizeDecisionState };

const STORAGE_KEY = 'ballistica_ttrpg_db_v1';

import { DEFAULT_DATABASE } from './data/defaults.js';

export { DEFAULT_DATABASE };

export function isProtectedDataEntry(targetKey, item) {
  if (!item) return false;
  if (targetKey === 'meleeWeapons') {
    return (
      item.id === 'mwpn_unarmed' ||
      item.category === 'unarmed' ||
      item.category === 'natural' ||
      item.era === 'natural' ||
      String(item.id || '').startsWith('mwpn_nat_')
    );
  }
  if (targetKey === 'shields') {
    return item.id === 'shd_none';
  }
  return false;
}

function syncDynamicRegistriesFromDb(dbObj) {
  syncCustomSpeciesCatalog(dbObj.customSpecies || []);
  syncCustomVehicleArchetypes(dbObj.customVehicleArchetypes || []);
  syncCustomSilhouettesRegistry(
    dbObj.customSilhouettes || {},
    getCustomSpeciesFallbackMap(),
    getCustomVehicleFallbackMap()
  );
}

function normalizeDatabase(parsed) {
  const merged = Object.assign(structuredClone(DEFAULT_DATABASE), parsed);
  merged.customSpecies = Array.isArray(parsed?.customSpecies)
    ? parsed.customSpecies.map((s, idx) => normalizeSpeciesDef(s, idx))
    : [];
  merged.customVehicleArchetypes = Array.isArray(parsed?.customVehicleArchetypes)
    ? parsed.customVehicleArchetypes.map((v, idx) => normalizeVehicleArchetypeDef(v, idx))
    : [];
  merged.customSilhouettes = normalizeCustomSilhouettesMap(parsed?.customSilhouettes || {});
  syncDynamicRegistriesFromDb(merged);
  if (!merged.aimPoint || typeof merged.aimPoint !== 'object') {
    merged.aimPoint = structuredClone(DEFAULT_DATABASE.aimPoint);
  } else {
    merged.aimPoint = {
      preset: merged.aimPoint.preset || 'center_mass',
      xCm: Number.isFinite(merged.aimPoint.xCm) ? merged.aimPoint.xCm : 0,
      yCm: Number.isFinite(merged.aimPoint.yCm) ? merged.aimPoint.yCm : 0
    };
  }
  const aspectMap = {
    oblique: 'front-right',
    side: 'side-right'
  };
  const validAspects = new Set(['front', 'front-right', 'side-right', 'back-right', 'back', 'back-left', 'side-left', 'front-left']);
  const rawAspect = merged.targetAspect ? (aspectMap[merged.targetAspect] || merged.targetAspect) : DEFAULT_DATABASE.targetAspect;
  merged.targetAspect = validAspects.has(rawAspect) ? rawAspect : 'front';
  merged.combatants = (merged.combatants || []).map((c, idx) => {
    const defPos = DEFAULT_DATABASE.combatants[idx]?.pos || { xM: (idx - 1) * 4, yM: -4, facingDeg: 0 };
    const p = c.pos && typeof c.pos === 'object' ? c.pos : defPos;
    const species = normalizeSpeciesKey(c.species);
    const spSpec = getSpeciesSpec(species);
    const posture = normalizePostureForSpecies(species, c.posture || 'Standing');
    const stance = spSpec.isAnimal
      ? 'auto'
      : (HUMAN_STANCE_PRESETS[c.stance] ? c.stance : 'auto');
    const canShoot = spSpec.canShoot && c.canShoot !== false;
    return Object.assign({}, c, {
      species,
      profession: spSpec.isAnimal ? '' : String(c.profession || '').trim().slice(0, 80),
      nonCombatSkills: spSpec.isAnimal ? normalizeNonCombatSkills(null) : normalizeNonCombatSkills(c.nonCombatSkills),
      stance,
      canShoot,
      posture,
      heightCm: Number.isFinite(c.heightCm) && c.heightCm > 0 ? c.heightCm : spSpec.defaultHeightCm,
      massKg: Number.isFinite(c.massKg) && c.massKg > 0 ? c.massKg : spSpec.defaultMassKg,
      skill: Number.isFinite(c.skill) ? c.skill : spSpec.defaultSkill,
      marksmanship: Number.isFinite(c.marksmanship) ? Math.min(10, Math.max(1, c.marksmanship)) : (DEFAULT_DATABASE.combatants.find((dc) => dc.id === c.id)?.marksmanship ?? (spSpec.isAnimal ? (spSpec.defaultMarksmanship ?? 1) : (Number.isFinite(c.skill) ? c.skill : (spSpec.defaultMarksmanship ?? 5)))),
      archerySkill: Number.isFinite(c.archerySkill) ? c.archerySkill : (DEFAULT_DATABASE.combatants.find((dc) => dc.id === c.id)?.archerySkill ?? (spSpec.isAnimal ? (spSpec.defaultArcherySkill ?? 1) : (Number.isFinite(c.skill) ? c.skill : (spSpec.defaultArcherySkill ?? 5)))),
      meleeSkill: Number.isFinite(c.meleeSkill) ? c.meleeSkill : (Number.isFinite(c.skill) ? c.skill : spSpec.defaultMeleeSkill),
      martialArts: Array.isArray(c.martialArts)
        ? (spSpec.isAnimal ? [] : normalizeMartialArtsList(c.martialArts))
        : (spSpec.isAnimal ? [] : normalizeMartialArtsList(DEFAULT_DATABASE.combatants.find((dc) => dc.id === c.id)?.martialArts || [])),
      throwSkill: Number.isFinite(c.throwSkill) ? c.throwSkill : (DEFAULT_DATABASE.combatants.find((dc) => dc.id === c.id)?.throwSkill ?? (spSpec.isAnimal ? (spSpec.defaultThrowSkill ?? 1) : (Number.isFinite(c.skill) ? c.skill : (spSpec.defaultThrowSkill ?? 5)))),
      magicSkill: Number.isFinite(c.magicSkill) ? Math.min(10, Math.max(1, c.magicSkill)) : (DEFAULT_DATABASE.combatants.find((dc) => dc.id === c.id)?.magicSkill ?? 5),
      strength: Number.isFinite(c.strength) ? c.strength : spSpec.defaultStrength,
      agility: Number.isFinite(c.agility) ? c.agility : (DEFAULT_DATABASE.combatants.find((dc) => dc.id === c.id)?.agility ?? spSpec.defaultAgility ?? 5),
      endurance: Number.isFinite(c.endurance) ? Math.min(10, Math.max(1, c.endurance)) : (DEFAULT_DATABASE.combatants.find((dc) => dc.id === c.id)?.endurance ?? spSpec.defaultEndurance ?? 5),
      zeroRangeM: Number.isFinite(c.zeroRangeM) ? c.zeroRangeM : 50,
      weaponId: canShoot ? (c.weaponId || null) : null,
      ammoId: canShoot ? (c.ammoId || null) : null,
      ammoInMag: (() => {
        const wId = canShoot ? (c.weaponId || null) : null;
        if (!canShoot || !wId) return null;
        if (Number.isFinite(c.ammoInMag)) return Math.max(0, Math.round(c.ammoInMag));
        const wpn = (merged.weapons || []).find((w) => w.id === wId);
        if (wpn && Number.isFinite(wpn.magCapacity)) return Math.max(0, Math.round(wpn.magCapacity));
        const defChar = DEFAULT_DATABASE.combatants.find((dc) => dc.id === c.id);
        return defChar && Number.isFinite(defChar.ammoInMag) ? defChar.ammoInMag : 30;
      })(),
      meleeWeaponId: c.meleeWeaponId || spSpec.defaultMeleeWeaponId || 'mwpn_combat_knife',
      shieldId: spSpec.canUseShield ? (c.shieldId || 'shd_none') : 'shd_none',
      muzzleDevice: canShoot ? (MUZZLE_DEVICE_PRESETS[c.muzzleDevice] ? c.muzzleDevice : 'none') : 'none',
      weaponOptic: canShoot ? (WEAPON_OPTIC_PRESETS[c.weaponOptic] ? c.weaponOptic : 'standard') : 'standard',
      stockMod: canShoot ? (STOCK_PRESETS[c.stockMod] ? c.stockMod : 'standard') : 'standard',
      gripMod: canShoot ? (GRIP_PRESETS[c.gripMod] ? c.gripMod : 'standard') : 'standard',
      underbarrel: canShoot ? (UNDERBARREL_PRESETS[c.underbarrel] ? c.underbarrel : 'none') : 'none',
      glAmmoId: (() => {
        if (!canShoot) return null;
        if (c.glAmmoId && (merged.explosives || DEFAULT_DATABASE.explosives).some((e) => e.id === c.glAmmoId)) {
          return c.glAmmoId;
        }
        if (c.underbarrel === 'ubgl_gp25') return 'exp_vog25';
        if (c.underbarrel === 'ubgl_m203') return 'exp_40mm_he';
        const wpn = (merged.weapons || []).find((w) => w.id === c.weaponId);
        if (wpn && wpn.weaponCategory === 'launcher') {
          return wpn.launcherCaliber === 'vog25' ? 'exp_vog25' : 'exp_40mm_he';
        }
        return null;
      })(),
      glRoundsLeft: (() => {
        if (!canShoot) return 0;
        const ub = UNDERBARREL_PRESETS[c.underbarrel];
        if (ub && ub.glSpec) {
          return Number.isFinite(c.glRoundsLeft) ? Math.max(0, Math.round(c.glRoundsLeft)) : (ub.glSpec.magCapacity || 1);
        }
        return Number.isFinite(c.glRoundsLeft) ? Math.max(0, Math.round(c.glRoundsLeft)) : 0;
      })(),
      bipodDeployed: typeof c.bipodDeployed === 'boolean' ? c.bipodDeployed : null,
      choke: canShoot ? (c.choke || 'none') : 'none',
      bodyArmor: spSpec.isAnimal ? (c.bodyArmor || 'none') : (c.bodyArmor || 'none'),
      helmet: spSpec.isAnimal ? 'none' : (c.helmet || 'none'),
      visionOptic: spSpec.isAnimal ? 'none' : (c.visionOptic || 'none'),
      ppeGear: spSpec.isAnimal ? 'none' : (['none', 'half_respirator', 'gasmask', 'hazmat_scba', 'arc_insulated', 'eva_suit'].includes(c.ppeGear) ? c.ppeGear : 'none'),
      outfitStyle: spSpec.isAnimal ? 'work_field' : (OUTFIT_STYLE_PRESETS[c.outfitStyle] ? c.outfitStyle : 'work_field'),
      appearanceTrait: spSpec.isAnimal ? 'unremarkable' : (APPEARANCE_TRAIT_PRESETS[c.appearanceTrait] ? c.appearanceTrait : 'unremarkable'),
      isMook: Boolean(c.isMook),
      luckMax: Number.isFinite(Number(c.luckMax)) ? Math.min(10, Math.max(0, Math.round(Number(c.luckMax)))) : 0,
      luckPoints: (() => {
        const lm = Number.isFinite(Number(c.luckMax)) ? Math.min(10, Math.max(0, Math.round(Number(c.luckMax)))) : 0;
        if (Number.isFinite(Number(c.luckPoints))) return Math.min(Math.max(lm, 10), Math.max(0, Math.round(Number(c.luckPoints))));
        return lm;
      })(),
      mountId: typeof c.mountId === 'string' && c.mountId.trim() && c.mountId !== c.id ? c.mountId.trim() : null,
      traits: normalizePhysiologyTraits(c.traits, spSpec.traits),
      cyberware: normalizeCyberwareList(c.cyberware),
      energyShield: normalizeEnergyShield(c.energyShield, 'none'),
      inventory: normalizeInventoryList(c.inventory),
      actionQueue: Array.isArray(c.actionQueue) ? c.actionQueue : [],
      moveQueue: normalizeMoveQueue(c.moveQueue),
      decision: normalizeDecisionState(c.decision),
      firingSolution: canShoot ? normalizeFiringSolution(c.firingSolution) : null,
      medical: normalizeMedicalState(c.medical, Object.assign({}, c, { species: spSpec.key, traits: normalizePhysiologyTraits(c.traits, spSpec.traits) })),
      meleePrep: c.meleePrep && typeof c.meleePrep === 'object' && ['seme', 'tame', 'bind', 'step'].includes(c.meleePrep.type)
        ? {
            type: c.meleePrep.type,
            targetId: c.meleePrep.targetId || null,
            expiresAtClockSec: Number.isFinite(c.meleePrep.expiresAtClockSec) ? c.meleePrep.expiresAtClockSec : 999999
          }
        : null,
      aimState: c.aimState && typeof c.aimState === 'object' && Number.isFinite(Number(c.aimState.accumulatedSec)) && Number(c.aimState.accumulatedSec) > 0
        ? {
            accumulatedSec: Math.min(30, Math.max(0, Math.round(Number(c.aimState.accumulatedSec) * 1000) / 1000)),
            lastUpdatedClockSec: Number.isFinite(c.aimState.lastUpdatedClockSec) ? c.aimState.lastUpdatedClockSec : 0,
            targetId: c.aimState.targetId || null
          }
        : null,
      pos: {
        xM: Number.isFinite(p.xM) ? p.xM : defPos.xM,
        yM: Number.isFinite(p.yM) ? p.yM : defPos.yM,
        facingDeg: Number.isFinite(p.facingDeg) ? ((p.facingDeg % 360) + 360) % 360 : defPos.facingDeg
      }
    });
  });
  const defUi = DEFAULT_DATABASE.uiPanels;
  const ui = merged.uiPanels && typeof merged.uiPanels === 'object' ? merged.uiPanels : {};
  merged.uiPanels = {
    tracker: ui.tracker !== undefined ? Boolean(ui.tracker) : defUi.tracker,
    ballistics: ui.ballistics !== undefined ? Boolean(ui.ballistics) : defUi.ballistics,
    melee: ui.melee !== undefined ? Boolean(ui.melee) : Boolean(defUi.melee),
    vehicles: ui.vehicles !== undefined ? Boolean(ui.vehicles) : Boolean(defUi.vehicles),
    cardMode: ui.cardMode === 'all' ? 'all' : 'selected',
    cardDetailsOpen: ui.cardDetailsOpen !== undefined ? Boolean(ui.cardDetailsOpen) : defUi.cardDetailsOpen,
    workbenchAdvanced: ui.workbenchAdvanced !== undefined ? Boolean(ui.workbenchAdvanced) : defUi.workbenchAdvanced,
    meleeAdvanced: Boolean(ui.meleeAdvanced),
    timelineCollapsed: ui.timelineCollapsed !== undefined ? Boolean(ui.timelineCollapsed) : defUi.timelineCollapsed,
    timelineExpanded: ui.timelineExpanded !== undefined ? Boolean(ui.timelineExpanded) : Boolean(defUi.timelineExpanded),
    timelineCustomSized: ui.timelineCustomSized !== undefined ? Boolean(ui.timelineCustomSized) : Boolean(defUi.timelineCustomSized),
    timelineHeightPx: Number.isFinite(Number(ui.timelineHeightPx))
      ? Math.min(680, Math.max(90, Math.round(Number(ui.timelineHeightPx))))
      : (defUi.timelineHeightPx || 270),
    timelineActiveOnly: ui.timelineActiveOnly !== undefined ? Boolean(ui.timelineActiveOnly) : Boolean(defUi.timelineActiveOnly)
  };
  const defVm = DEFAULT_DATABASE.vehicleMap;
  const vm = merged.vehicleMap && typeof merged.vehicleMap === 'object' ? merged.vehicleMap : {};
  const rawVmObs = Array.isArray(vm.obstacles) ? vm.obstacles : structuredClone(defVm.obstacles || []);
  const rawVmTer = Array.isArray(vm.terrainZones) ? vm.terrainZones : structuredClone(defVm.terrainZones || []);
  const rawVmObj = Array.isArray(vm.objects) ? vm.objects : structuredClone(defVm.objects || []);
  const rawVmTrf = Array.isArray(vm.traffic) ? vm.traffic : [];
  const rawTrfCfg = vm.trafficConfig && typeof vm.trafficConfig === 'object' ? vm.trafficConfig : {};
  const rawRoad = vm.roadPreset === 'urban_grid' ? 'urban_city' : vm.roadPreset;
  const validRoads = ['highway_sweep', 'mountain_switchback', 'urban_city', 'small_town', 'desert_flats'];
  merged.vehicleMap = {
    roadPreset: validRoads.includes(rawRoad) ? rawRoad : defVm.roadPreset,
    mapSeed: String(vm.mapSeed || defVm.mapSeed || 'sector-01').trim() || 'sector-01',
    surfaceKey: vm.surfaceKey || defVm.surfaceKey,
    followRoad: vm.followRoad !== undefined ? Boolean(vm.followRoad) : defVm.followRoad,
    followSelected: vm.followSelected !== undefined ? Boolean(vm.followSelected) : defVm.followSelected,
    viewCenterX: Number.isFinite(vm.viewCenterX) ? vm.viewCenterX : defVm.viewCenterX,
    viewCenterY: Number.isFinite(vm.viewCenterY) ? vm.viewCenterY : defVm.viewCenterY,
    viewWidthM: Number.isFinite(vm.viewWidthM) ? Math.min(2400, Math.max(40, vm.viewWidthM)) : defVm.viewWidthM,
    selectedVehicleId: vm.selectedVehicleId || defVm.selectedVehicleId,
    targetVehicleId: vm.targetVehicleId || defVm.targetVehicleId,
    showXray: Boolean(vm.showXray),
    tool: ['select', 'place_vehicle', 'draw_obstacle', 'draw_terrain', 'place_object'].includes(vm.tool) ? vm.tool : 'select',
    selectedObstacleId: vm.selectedObstacleId || null,
    selectedTerrainId: vm.selectedTerrainId || null,
    selectedObjectId: vm.selectedObjectId || null,
    selectedTrafficId: vm.selectedTrafficId || null,
    drawObsPreset: vm.drawObsPreset || 'jersey_barrier',
    drawObjPreset: CHASE_OBJECT_PRESETS[vm.drawObjPreset] ? vm.drawObjPreset : 'vobj_tree_clump',
    drawTerSurface: vm.drawTerSurface || 'ice_snow',
    drawTerRadiusM: Number.isFinite(vm.drawTerRadiusM) ? Math.min(250, Math.max(3, vm.drawTerRadiusM)) : 18,
    trafficConfig: {
      density: TRAFFIC_DENSITY_PRESETS[rawTrfCfg.density] ? rawTrfCfg.density : 'off',
      flow: TRAFFIC_FLOW_MODES[rawTrfCfg.flow] ? rawTrfCfg.flow : 'two_way',
      speedKmh: Number.isFinite(Number(rawTrfCfg.speedKmh)) ? Math.min(150, Math.max(10, Number(rawTrfCfg.speedKmh))) : 75
    },
    traffic: rawVmTrf.map((t, idx) => normalizeTrafficVehicle(t, idx)),
    objects: rawVmObj.map((o, idx) => normalizeChaseObject(o, idx)),
    obstacles: rawVmObs.map((o, idx) => normalizeChaseObstacle(o, idx)),
    terrainZones: rawVmTer.map((t, idx) => normalizeChaseTerrain(t, idx))
  };
  const rawVehicles = Array.isArray(parsed?.vehicles) ? merged.vehicles : structuredClone(DEFAULT_DATABASE.vehicles);
  merged.vehicles = rawVehicles.map((v, idx) => normalizeVehicleState(v, idx));
  if (merged.vehicles.length > 0) {
    const vIds = new Set(merged.vehicles.map((v) => v.id));
    if (!vIds.has(merged.vehicleMap.selectedVehicleId)) merged.vehicleMap.selectedVehicleId = merged.vehicles[0].id;
    if (!vIds.has(merged.vehicleMap.targetVehicleId)) merged.vehicleMap.targetVehicleId = merged.vehicles[1]?.id || merged.vehicles[0].id;
  }
  if (merged.simMode === 'melee') {
    merged.simMode = 'full';
    merged.uiPanels.melee = true;
  }
  const defMap = DEFAULT_DATABASE.map;
  const mp = merged.map && typeof merged.map === 'object' ? merged.map : {};
  const rawObs = Array.isArray(mp.obstacles) ? mp.obstacles : defMap.obstacles;
  const normObstacles = rawObs.map((o, idx) => normalizeObstacleObject(o, idx));
  const defEnv = DEFAULT_DATABASE.environment;
  const rawEnv = merged.environment && typeof merged.environment === 'object' ? merged.environment : {};
  const validLights = ['daylight', 'twilight', 'starlight', 'pitch_dark'];
  merged.environment = {
    tempC: Number.isFinite(rawEnv.tempC) ? rawEnv.tempC : defEnv.tempC,
    pressureHpa: Number.isFinite(rawEnv.pressureHpa) ? Math.min(1200, Math.max(0, rawEnv.pressureHpa)) : defEnv.pressureHpa,
    humidityPct: Number.isFinite(rawEnv.humidityPct) ? rawEnv.humidityPct : defEnv.humidityPct,
    windSpeedMs: Number.isFinite(rawEnv.windSpeedMs) ? Math.max(0, rawEnv.windSpeedMs) : defEnv.windSpeedMs,
    windDirDeg: Number.isFinite(rawEnv.windDirDeg) ? rawEnv.windDirDeg : defEnv.windDirDeg,
    latitudeDeg: Number.isFinite(rawEnv.latitudeDeg) ? rawEnv.latitudeDeg : defEnv.latitudeDeg,
    visibilityM: Number.isFinite(rawEnv.visibilityM) ? Math.min(10000, Math.max(1, rawEnv.visibilityM)) : defEnv.visibilityM,
    ambientLight: validLights.includes(rawEnv.ambientLight) ? rawEnv.ambientLight : defEnv.ambientLight,
    gravityG: Number.isFinite(Number(rawEnv.gravityG)) ? Math.min(5.0, Math.max(0.05, Number(rawEnv.gravityG))) : (defEnv.gravityG ?? 1.0)
  };
  merged.environments = (Array.isArray(merged.environments) && merged.environments.length > 0
    ? merged.environments
    : structuredClone(DEFAULT_DATABASE.environments)
  ).map((en) => Object.assign({}, en, {
    pressureHpa: Number.isFinite(Number(en.pressureHpa)) ? Math.min(1200, Math.max(0, Number(en.pressureHpa))) : 1013,
    gravityG: Number.isFinite(Number(en.gravityG)) ? Math.min(5.0, Math.max(0.05, Number(en.gravityG))) : 1.0,
    visibilityM: Number.isFinite(en.visibilityM) ? Math.min(10000, Math.max(1, en.visibilityM)) : 5000,
    ambientLight: validLights.includes(en.ambientLight) ? en.ambientLight : 'daylight'
  }));

  const drawDef = mp.drawDefaults && typeof mp.drawDefaults === 'object' ? mp.drawDefaults : {};
  const objDrawDef = mp.objectDrawDefaults && typeof mp.objectDrawDefaults === 'object' ? mp.objectDrawDefaults : {};
  const smokeDrawDef = mp.smokeDrawDefaults && typeof mp.smokeDrawDefaults === 'object' ? mp.smokeDrawDefaults : {};
  const terrainDrawDef = mp.terrainDrawDefaults && typeof mp.terrainDrawDefaults === 'object' ? mp.terrainDrawDefaults : {};
  const rawSmoke = Array.isArray(mp.smokeClouds) ? mp.smokeClouds : [];
  const normSmoke = rawSmoke.map((sc, idx) => ({
    id: sc.id || ('smk_' + (idx + 1)),
    label: sc.label || 'Smoke Cloud',
    xM: Number.isFinite(sc.xM) ? sc.xM : 0,
    yM: Number.isFinite(sc.yM) ? sc.yM : 0,
    zM: Number.isFinite(sc.zM) ? sc.zM : 0,
    preset: ['light', 'tactical', 'dense'].includes(sc.preset) ? sc.preset : 'tactical',
    baseRadiusM: Number.isFinite(sc.baseRadiusM) ? Math.min(28, Math.max(1.5, sc.baseRadiusM)) : 5.5,
    peakDensity: Number.isFinite(sc.peakDensity) && sc.peakDensity > 0 ? sc.peakDensity : 0.72,
    durationSec: Number.isFinite(sc.durationSec) && sc.durationSec > 0 ? sc.durationSec : 0,
    ageSec: Number.isFinite(sc.ageSec) ? Math.max(0, sc.ageSec) : 0,
    fadeOutSec: Number.isFinite(sc.fadeOutSec) ? Math.max(2, sc.fadeOutSec) : 12,
    rampUpSec: Number.isFinite(sc.rampUpSec) ? Math.max(0.1, sc.rampUpSec) : 7.0,
    color: sc.color || '#cbd5e1',
    irBlocking: Boolean(sc.irBlocking),
    toxicAgent: ['none', 'riot_cs', 'choking_cl2', 'asphyx_co', 'nerve_sarin', 'nerve_vx'].includes(sc.toxicAgent) ? sc.toxicAgent : 'none',
    isGmManual: Boolean(sc.isGmManual),
    sourceExplosiveId: sc.sourceExplosiveId || null,
    dissipated: Boolean(sc.dissipated)
  }));
  merged.map = {
    viewCenterX: Number.isFinite(mp.viewCenterX) ? mp.viewCenterX : defMap.viewCenterX,
    viewCenterY: Number.isFinite(mp.viewCenterY) ? mp.viewCenterY : defMap.viewCenterY,
    viewWidthM: Number.isFinite(mp.viewWidthM) ? Math.min(300, Math.max(6, mp.viewWidthM)) : defMap.viewWidthM,
    syncGeometry: mp.syncGeometry !== undefined ? Boolean(mp.syncGeometry) : defMap.syncGeometry,
    selectedCombatantId: mp.selectedCombatantId !== undefined ? mp.selectedCombatantId : (merged.combatants.at(0)?.id || null),
    selectedObstacleId: mp.selectedObstacleId || null,
    selectedSmokeId: mp.selectedSmokeId || null,
    selectedTerrainId: mp.selectedTerrainId || null,
    selectedObjectId: mp.selectedObjectId || null,
    tool: ['wall', 'smoke', 'terrain', 'object', 'grenade_aim', 'move'].includes(mp.tool) ? mp.tool : 'select',
    movePace: ['walk', 'tactical', 'sprint'].includes(mp.movePace) ? mp.movePace : 'tactical',
    moveAutoFace: mp.moveAutoFace !== undefined ? Boolean(mp.moveAutoFace) : true,
    decisionContext: ['replan', 'continuation', 'surprise', 'none'].includes(mp.decisionContext) ? mp.decisionContext : 'replan',
    drawDefaults: {
      material: drawDef.material || defMap.drawDefaults.material,
      thicknessMm: Number.isFinite(drawDef.thicknessMm) ? drawDef.thicknessMm : defMap.drawDefaults.thicknessMm,
      heightTier: ['low', 'medium', 'high'].includes(drawDef.heightTier) ? drawDef.heightTier : defMap.drawDefaults.heightTier,
      obsKind: drawDef.obsKind === 'door' ? 'door' : 'wall',
      doorSwing: drawDef.doorSwing === 'outswing' ? 'outswing' : 'inswing'
    },
    objectDrawDefaults: {
      preset: MAP_OBJECT_PRESETS[objDrawDef.preset] ? objDrawDef.preset : 'tree_oak',
      rotationDeg: Number.isFinite(Number(objDrawDef.rotationDeg)) ? ((Number(objDrawDef.rotationDeg) % 360) + 360) % 360 : 0,
      scale: Number.isFinite(Number(objDrawDef.scale)) ? Math.min(3.0, Math.max(0.4, Number(objDrawDef.scale))) : 1.0
    },
    smokeDrawDefaults: {
      preset: ['light', 'tactical', 'dense'].includes(smokeDrawDef.preset) ? smokeDrawDef.preset : 'tactical',
      radiusM: Number.isFinite(smokeDrawDef.radiusM) ? Math.min(25, Math.max(1.5, smokeDrawDef.radiusM)) : 5.5,
      durationSec: Number.isFinite(smokeDrawDef.durationSec) ? Math.max(0, smokeDrawDef.durationSec) : 0,
      color: smokeDrawDef.color || '#cbd5e1',
      irBlocking: Boolean(smokeDrawDef.irBlocking),
      toxicAgent: ['none', 'riot_cs', 'choking_cl2', 'asphyx_co', 'nerve_sarin', 'nerve_vx'].includes(smokeDrawDef.toxicAgent) ? smokeDrawDef.toxicAgent : 'none'
    },
    terrainDrawDefaults: {
      type: TERRAIN_PRESETS[terrainDrawDef.type] ? terrainDrawDef.type : 'mud',
      radiusM: Number.isFinite(terrainDrawDef.radiusM) ? Math.min(15, Math.max(0.5, terrainDrawDef.radiusM)) : 2.5
    },
    activeExplosives: Array.isArray(mp.activeExplosives) ? mp.activeExplosives : [],
    activeBullets: Array.isArray(mp.activeBullets) ? mp.activeBullets : [],
    meleeClinches: normalizeClinchesList(mp.meleeClinches, merged.combatants),
    smokeClouds: normSmoke,
    terrainFeatures: normalizeTerrainFeaturesList(mp.terrainFeatures),
    objects: (Array.isArray(mp.objects) ? mp.objects : []).map((o, idx) => normalizeMapObject(o, idx)),
    obstacles: normObstacles
  };
  merged.weapons = (merged.weapons || []).map((w) => {
    const cat = ['firearm', 'bow', 'crossbow', 'launcher'].includes(w.weaponCategory) ? w.weaponCategory : 'firearm';
    const isArch = cat === 'bow' || cat === 'crossbow';
    const isLauncher = cat === 'launcher';
    const clean = Object.assign({}, w, {
      weaponCategory: cat,
      energyWeaponType: ENERGY_WEAPON_TYPES[w.energyWeaponType] ? w.energyWeaponType : 'none',
      isBlackPowder: Boolean(w.isBlackPowder),
      beamPowerKw: Number.isFinite(Number(w.beamPowerKw)) ? Math.max(1, Number(w.beamPowerKw)) : undefined,
      pulseDurationSec: Number.isFinite(Number(w.pulseDurationSec)) ? Math.max(0.01, Number(w.pulseDurationSec)) : undefined,
      empYieldKj: Number.isFinite(Number(w.empYieldKj)) ? Math.max(0, Number(w.empYieldKj)) : undefined,
      hands: (w.hands === 1 || w.hands === 2) ? w.hands : undefined,
      accuracyMoa: Number.isFinite(w.accuracyMoa) ? w.accuracyMoa : (isLauncher ? 9.5 : isArch ? 4.5 : 2.0),
      barrelLengthMm: Number.isFinite(w.barrelLengthMm) ? w.barrelLengthMm : (isLauncher ? 356 : isArch ? 800 : 508),
      massKg: Number.isFinite(w.massKg) ? w.massKg : (isLauncher ? 2.93 : isArch ? 1.8 : 3.8),
      cyclicRpm: Number.isFinite(w.cyclicRpm) ? w.cyclicRpm : (isLauncher ? 25 : isArch ? 20 : 600),
      magCapacity: Number.isFinite(w.magCapacity) && w.magCapacity >= 0 ? Math.round(w.magCapacity) : (isLauncher || isArch ? 1 : 30)
    });
    if (isLauncher) {
      clean.launcherCaliber = ['40x46', 'vog25', '40x53'].includes(w.launcherCaliber) ? w.launcherCaliber : '40x46';
    }
    if (isArch) {
      clean.bowProfile = ['longbow', 'recurve', 'compound', 'crossbow'].includes(w.bowProfile)
        ? w.bowProfile
        : (cat === 'crossbow' ? 'crossbow' : 'recurve');
      clean.drawWeightLbs = Number.isFinite(w.drawWeightLbs) && w.drawWeightLbs > 0 ? w.drawWeightLbs : (cat === 'crossbow' ? 185 : 70);
      clean.drawLengthIn = Number.isFinite(w.drawLengthIn) && w.drawLengthIn > 0 ? w.drawLengthIn : (cat === 'crossbow' ? 15.0 : 29.0);
      clean.braceHeightIn = Number.isFinite(w.braceHeightIn) && w.braceHeightIn > 0 ? w.braceHeightIn : (cat === 'crossbow' ? 4.5 : 6.5);
      clean.bowEfficiency = Number.isFinite(w.bowEfficiency) ? Math.min(0.94, Math.max(0.45, w.bowEfficiency)) : 0.78;
      clean.virtualMassGrains = Number.isFinite(w.virtualMassGrains) && w.virtualMassGrains >= 20 ? w.virtualMassGrains : (cat === 'crossbow' ? 380 : 220);
    }
    delete clean.muzzleDevice;
    delete clean.choke;
    return clean;
  });
  merged.ammo = (merged.ammo || []).map((a) =>
    Object.assign({}, a, {
      bulletType: a.bulletType || 'FMJ',
      energyWeaponType: ENERGY_WEAPON_TYPES[a.energyWeaponType] ? a.energyWeaponType : 'none',
      isBlackPowder: Boolean(a.isBlackPowder || String(a.propellantClass || '').startsWith('black_powder')),
      materialTag: typeof a.materialTag === 'string' && a.materialTag.trim() ? a.materialTag.trim().toLowerCase() : 'none',
      beamPowerKw: Number.isFinite(Number(a.beamPowerKw)) ? Math.max(1, Number(a.beamPowerKw)) : undefined,
      pulseDurationSec: Number.isFinite(Number(a.pulseDurationSec)) ? Math.max(0.01, Number(a.pulseDurationSec)) : undefined,
      empYieldKj: Number.isFinite(Number(a.empYieldKj)) ? Math.max(0, Number(a.empYieldKj)) : undefined,
      caseCapacityGrH2O: Number.isFinite(a.caseCapacityGrH2O) ? a.caseCapacityGrH2O : 54.0,
      propellantMassGrains: Number.isFinite(a.propellantMassGrains) ? a.propellantMassGrains : 44.0,
      propellantClass: a.propellantClass || 'medium_rifle',
      pelletCount: Number.isFinite(a.pelletCount) ? Math.max(1, Math.round(a.pelletCount)) : 1,
      boreDiameterMm: Number.isFinite(a.boreDiameterMm) ? Math.max(0, a.boreDiameterMm) : 0,
      wadMassGrains: Number.isFinite(a.wadMassGrains) ? Math.max(0, a.wadMassGrains) : 0,
      patternModifier: Number.isFinite(a.patternModifier) ? Math.max(0.1, a.patternModifier) : 1.0,
      tipAreaMm2: Number.isFinite(a.tipAreaMm2) ? Math.max(1.0, a.tipAreaMm2) : undefined,
      bladeWidthMm: Number.isFinite(a.bladeWidthMm) ? Math.max(2.0, a.bladeWidthMm) : undefined
    })
  );
  merged.explosives = (Array.isArray(parsed?.explosives)
    ? merged.explosives
    : structuredClone(DEFAULT_DATABASE.explosives)
  ).map((ex) => Object.assign({}, ex, {
    category: ex.category || 'frag',
    delivery: ex.delivery === 'launcher' ? 'launcher' : 'thrown',
    launcherCaliber: ex.delivery === 'launcher'
      ? (['40x46', 'vog25', '40x53'].includes(ex.launcherCaliber) ? ex.launcherCaliber : '40x46')
      : '40x46',
    muzzleVelMs: Number.isFinite(ex.muzzleVelMs) ? Math.max(20, ex.muzzleVelMs) : 76,
    projMassG: Number.isFinite(ex.projMassG) ? Math.max(40, ex.projMassG) : (Number.isFinite(ex.totalMassG) ? Math.max(40, ex.totalMassG * 0.78) : 180),
    armingDistM: Number.isFinite(ex.armingDistM) ? Math.max(0, ex.armingDistM) : 14,
    detonateOnImpact: ex.detonateOnImpact !== undefined ? Boolean(ex.detonateOnImpact) : ex.delivery === 'launcher',
    bounceAirburstHeightM: Number.isFinite(ex.bounceAirburstHeightM) ? Math.max(0, ex.bounceAirburstHeightM) : 0,
    shapedChargePenMm: Number.isFinite(ex.shapedChargePenMm) ? Math.max(0, ex.shapedChargePenMm) : 0,
    totalMassG: Number.isFinite(ex.totalMassG) ? ex.totalMassG : 400,
    fillerMassG: Number.isFinite(ex.fillerMassG) ? ex.fillerMassG : 180,
    tntEquiv: Number.isFinite(ex.tntEquiv) ? ex.tntEquiv : 1.0,
    caseMassG: Number.isFinite(ex.caseMassG) ? ex.caseMassG : 200,
    fragCount: Number.isFinite(ex.fragCount) ? Math.max(0, Math.round(ex.fragCount)) : 0,
    fragMeanGrains: Number.isFinite(ex.fragMeanGrains) ? Math.max(0, ex.fragMeanGrains) : 2.0,
    gurneyConstMs: Number.isFinite(ex.gurneyConstMs) ? ex.gurneyConstMs : 2500,
    fuseSec: Number.isFinite(ex.fuseSec) ? Math.max(0.1, ex.fuseSec) : 4.0,
    diameterMm: Number.isFinite(ex.diameterMm) ? Math.max(10, ex.diameterMm) : 60,
    restitution: Number.isFinite(ex.restitution) ? Math.min(0.8, Math.max(0.05, ex.restitution)) : 0.35,
    splashRadiusM: Number.isFinite(ex.splashRadiusM) ? Math.max(0.5, ex.splashRadiusM) : 2.8,
    burnDurationSec: Number.isFinite(ex.burnDurationSec) ? Math.max(1, ex.burnDurationSec) : 45,
    heatFluxKwM2: Number.isFinite(ex.heatFluxKwM2) ? Math.max(5, ex.heatFluxKwM2) : 75,
    smokeRadiusM: Number.isFinite(ex.smokeRadiusM) ? Math.max(1.5, ex.smokeRadiusM) : 5.5,
    smokeDurationSec: Number.isFinite(ex.smokeDurationSec) ? Math.max(5, ex.smokeDurationSec) : 60,
    smokeDensity: Number.isFinite(ex.smokeDensity) ? Math.max(0.1, ex.smokeDensity) : 0.82,
    smokeColor: ex.smokeColor || '#cbd5e1'
  }));
  merged.showAnatomy = Boolean(merged.showAnatomy);
  merged.simMode = ['direct', 'explosive', 'melee'].includes(merged.simMode) ? merged.simMode : 'full';
  merged.meleeWeapons = (Array.isArray(merged.meleeWeapons) && merged.meleeWeapons.length > 0
    ? merged.meleeWeapons
    : structuredClone(DEFAULT_DATABASE.meleeWeapons)
  ).map((mw) => Object.assign({}, mw, {
    era: mw.era || 'modern',
    category: mw.category || 'blade_short',
    materialTag: typeof mw.materialTag === 'string' && mw.materialTag.trim() ? mw.materialTag.trim().toLowerCase() : 'none',
    grip: ['1h', '2h', '1h_2h'].includes(mw.grip) ? mw.grip : '1h',
    massKg: Number.isFinite(mw.massKg) ? Math.max(0.05, mw.massKg) : 0.6,
    lengthM: Number.isFinite(mw.lengthM) ? Math.max(0.05, mw.lengthM) : 0.4,
    balancePct: Number.isFinite(mw.balancePct) ? Math.min(0.95, Math.max(0.1, mw.balancePct)) : 0.5,
    reachMinM: Number.isFinite(mw.reachMinM) ? Math.max(0.1, mw.reachMinM) : 0.2,
    reachMaxM: Number.isFinite(mw.reachMaxM) ? Math.max(0.4, mw.reachMaxM) : 1.2,
    parryRating: Number.isFinite(mw.parryRating) ? Math.max(0.1, mw.parryRating) : 0.6,
    swing: mw.swing && typeof mw.swing === 'object' ? Object.assign({}, mw.swing) : null,
    thrust: mw.thrust && typeof mw.thrust === 'object' ? Object.assign({}, mw.thrust) : null
  }));
  merged.shields = (Array.isArray(merged.shields) && merged.shields.length > 0
    ? merged.shields
    : structuredClone(DEFAULT_DATABASE.shields)
  ).map((sh) => Object.assign({}, sh, {
    era: sh.era || 'modern',
    widthCm: Number.isFinite(sh.widthCm) ? Math.max(0, sh.widthCm) : 0,
    heightCm: Number.isFinite(sh.heightCm) ? Math.max(0, sh.heightCm) : 0,
    massKg: Number.isFinite(sh.massKg) ? Math.max(0, sh.massKg) : 0,
    thicknessMm: Number.isFinite(sh.thicknessMm) ? Math.max(0, sh.thicknessMm) : 0,
    material: sh.material || 'none',
    parryBonus: Number.isFinite(sh.parryBonus) ? Math.max(0, sh.parryBonus) : 0,
    passiveCoverFrac: Number.isFinite(sh.passiveCoverFrac) ? Math.min(0.85, Math.max(0, sh.passiveCoverFrac)) : 0,
    cutDefeatJ: Number.isFinite(sh.cutDefeatJ) ? Math.max(0, sh.cutDefeatJ) : 0,
    pierceDefeatJ: Number.isFinite(sh.pierceDefeatJ) ? Math.max(0, sh.pierceDefeatJ) : 0,
    bluntDamping: Number.isFinite(sh.bluntDamping) ? Math.min(0.95, Math.max(0, sh.bluntDamping)) : 0
  }));
  const defMelee = DEFAULT_DATABASE.meleeStrike;
  const ms = merged.meleeStrike && typeof merged.meleeStrike === 'object' ? merged.meleeStrike : {};
  merged.meleeStrike = {
    attackMode: ['swing', 'thrust'].includes(ms.attackMode) ? ms.attackMode : defMelee.attackMode,
    swingClock: ms.swingClock || defMelee.swingClock,
    xCm: Number.isFinite(ms.xCm) ? ms.xCm : defMelee.xCm,
    yCm: Number.isFinite(ms.yCm) ? ms.yCm : defMelee.yCm,
    telegraph: Number.isFinite(ms.telegraph) ? Math.min(1, Math.max(0, ms.telegraph)) : defMelee.telegraph,
    feint: Boolean(ms.feint),
    prepType: ['seme', 'tame', 'bind', 'step'].includes(ms.prepType) ? ms.prepType : defMelee.prepType,
    defenseMode: ['parry', 'shield', 'dodge', 'none'].includes(ms.defenseMode) ? ms.defenseMode : defMelee.defenseMode,
    d100Atk: Number.isFinite(ms.d100Atk) ? ms.d100Atk : null,
    d100Def: Number.isFinite(ms.d100Def) ? ms.d100Def : null
  };
  const defExp = DEFAULT_DATABASE.explosiveShot;
  const es = merged.explosiveShot && typeof merged.explosiveShot === 'object' ? merged.explosiveShot : {};
  merged.explosiveShot = {
    subMode: ['throw', 'launch', 'place'].includes(es.subMode) ? es.subMode : 'throw',
    arcMode: es.arcMode === 'high' ? 'high' : 'direct',
    glShots: Number.isFinite(es.glShots) ? Math.min(6, Math.max(1, Math.round(es.glShots))) : 1,
    explosiveId: es.explosiveId || defExp.explosiveId,
    targetX: Number.isFinite(es.targetX) ? es.targetX : defExp.targetX,
    targetY: Number.isFinite(es.targetY) ? es.targetY : defExp.targetY,
    placeZ: Number.isFinite(es.placeZ) ? Math.max(0, es.placeZ) : defExp.placeZ,
    d100Roll: Number.isFinite(es.d100Roll) ? es.d100Roll : null,
    clockHour: es.clockHour || 'random'
  };
  const defDirect = DEFAULT_DATABASE.directShot;
  const ds = merged.directShot && typeof merged.directShot === 'object' ? merged.directShot : {};
  merged.directShot = {
    placed: Boolean(ds.placed),
    hitKind: ['ballistic', 'cut', 'pierce', 'blunt', 'burn'].includes(ds.hitKind) ? ds.hitKind : defDirect.hitKind,
    ammoId: ds.ammoId !== undefined ? ds.ammoId : defDirect.ammoId,
    bulletType: ds.bulletType || defDirect.bulletType,
    massGrains: Number.isFinite(ds.massGrains) ? ds.massGrains : defDirect.massGrains,
    diameterMm: Number.isFinite(ds.diameterMm) ? ds.diameterMm : defDirect.diameterMm,
    lengthMm: Number.isFinite(ds.lengthMm) ? ds.lengthMm : defDirect.lengthMm,
    impactVelocityMs: Number.isFinite(ds.impactVelocityMs) ? ds.impactVelocityMs : defDirect.impactVelocityMs,
    angleOfFallDeg: Number.isFinite(ds.angleOfFallDeg) ? ds.angleOfFallDeg : defDirect.angleOfFallDeg,
    meleePresetId: ds.meleePresetId || '',
    meleeEnergyJ: Number.isFinite(ds.meleeEnergyJ) ? Math.max(1, ds.meleeEnergyJ) : defDirect.meleeEnergyJ,
    meleeImpulseNs: Number.isFinite(ds.meleeImpulseNs) ? Math.max(0.5, ds.meleeImpulseNs) : defDirect.meleeImpulseNs,
    contactLenCm: Number.isFinite(ds.contactLenCm) ? Math.max(1, ds.contactLenCm) : defDirect.contactLenCm,
    bevelDeg: Number.isFinite(ds.bevelDeg) ? Math.max(10, ds.bevelDeg) : defDirect.bevelDeg,
    tipAreaMm2: Number.isFinite(ds.tipAreaMm2) ? Math.max(1, ds.tipAreaMm2) : defDirect.tipAreaMm2,
    taperDeg: Number.isFinite(ds.taperDeg) ? Math.max(8, ds.taperDeg) : defDirect.taperDeg,
    contactAreaCm2: Number.isFinite(ds.contactAreaCm2) ? Math.max(1, ds.contactAreaCm2) : defDirect.contactAreaCm2,
    swingClock: ds.swingClock || defDirect.swingClock,
    burnPresetId: ds.burnPresetId || '',
    burnHeatFluxKwM2: Number.isFinite(ds.burnHeatFluxKwM2) ? Math.max(1, ds.burnHeatFluxKwM2) : defDirect.burnHeatFluxKwM2,
    burnExposureSec: Number.isFinite(ds.burnExposureSec) ? Math.max(0.1, ds.burnExposureSec) : defDirect.burnExposureSec,
    burnCoverage: ['spot', 'region', 'aspect', 'whole_facing', 'custom'].includes(ds.burnCoverage) ? ds.burnCoverage : defDirect.burnCoverage,
    burnCustomTbsaPct: Number.isFinite(ds.burnCustomTbsaPct) ? Math.max(0.5, Math.min(95, ds.burnCustomTbsaPct)) : defDirect.burnCustomTbsaPct,
    xCm: Number.isFinite(ds.xCm) ? ds.xCm : defDirect.xCm,
    yCm: Number.isFinite(ds.yCm) ? ds.yCm : defDirect.yCm
  };
  const defOv = DEFAULT_DATABASE.terminalOverrides;
  const ov = merged.terminalOverrides && typeof merged.terminalOverrides === 'object' ? merged.terminalOverrides : {};
  merged.terminalOverrides = {
    coverMaterial: ov.coverMaterial || defOv.coverMaterial,
    coverThicknessMm: Number.isFinite(ov.coverThicknessMm) ? ov.coverThicknessMm : defOv.coverThicknessMm,
    bodyArmor: ov.bodyArmor || defOv.bodyArmor,
    helmet: ov.helmet || defOv.helmet
  };
  const rawOvMap = merged.terminalOverridesByCombatant && typeof merged.terminalOverridesByCombatant === 'object'
    ? merged.terminalOverridesByCombatant
    : {};
  const normOvMap = {};
  Object.entries(rawOvMap).forEach(([cid, cOv]) => {
    if (!cOv || typeof cOv !== 'object') return;
    normOvMap[cid] = {
      coverMaterial: cOv.coverMaterial || 'auto',
      coverThicknessMm: Number.isFinite(cOv.coverThicknessMm) ? cOv.coverThicknessMm : 0,
      bodyArmor: cOv.bodyArmor || 'character',
      helmet: cOv.helmet || 'character'
    };
  });
  if (merged.targetId && !normOvMap[merged.targetId]) {
    const tOv = merged.terminalOverrides;
    if (tOv.coverMaterial !== 'auto' || tOv.bodyArmor !== 'character' || tOv.helmet !== 'character') {
      normOvMap[merged.targetId] = Object.assign({}, tOv);
    }
  }
  merged.terminalOverridesByCombatant = normOvMap;
  merged.detectionCalc = normalizeDetectionState(merged.detectionCalc);
  merged.lockpickingCalc = normalizeLockpickingState(merged.lockpickingCalc);
  merged.hotwiringCalc = normalizeHotwiringState(merged.hotwiringCalc);
  merged.commsCalc = normalizeCommsState(merged.commsCalc);
  merged.hackingCalc = normalizeHackingState(merged.hackingCalc);
  merged.securityBypassCalc = normalizeSecurityBypassState(merged.securityBypassCalc);
  merged.sleightCalc = normalizeSleightState(merged.sleightCalc);
  merged.surveillanceCalc = normalizeSurveillanceState(merged.surveillanceCalc);
  merged.clinicalCalc = normalizeClinicalState(merged.clinicalCalc);
  merged.climbingCalc = normalizeClimbingState(merged.climbingCalc);
  merged.swimmingCalc = normalizeSwimmingState(merged.swimmingCalc);
  merged.divingCalc = normalizeDivingState(merged.divingCalc);
  merged.airborneCalc = normalizeAirborneState(merged.airborneCalc);
  merged.animalHandlingCalc = normalizeAnimalHandlingState(merged.animalHandlingCalc);
  merged.eodCalc = normalizeEodState(merged.eodCalc);
  merged.demolitionCalc = normalizeDemolitionState(merged.demolitionCalc);
  merged.evaCalc = normalizeEvaState(merged.evaCalc);
  merged.breachingCalc = normalizeBreachingState(merged.breachingCalc);
  merged.trackingCalc = normalizeTrackingState(merged.trackingCalc);
  merged.forensicsCalc = normalizeForensicsState(merged.forensicsCalc);
  merged.firestartingCalc = normalizeFirestartingState(merged.firestartingCalc);
  merged.huntingCalc = normalizeHuntingState(merged.huntingCalc);
  merged.fishingCalc = normalizeFishingState(merged.fishingCalc);
  merged.gatheringCalc = normalizeGatheringState(merged.gatheringCalc);
  merged.waterSourcingCalc = normalizeWaterSourcingState(merged.waterSourcingCalc);
  merged.shelterCalc = normalizeShelterState(merged.shelterCalc);
  merged.navigationCalc = normalizeNavigationState(merged.navigationCalc);
  merged.craftingCalc = normalizeCraftingState(merged.craftingCalc);
  merged.negotiationCalc = normalizeNegotiationState(merged.negotiationCalc);
  merged.deceptionCalc = normalizeDeceptionState(merged.deceptionCalc);
  merged.forgeryCalc = normalizeForgeryState(merged.forgeryCalc);
  merged.coercionCalc = normalizeCoercionState(merged.coercionCalc);
  merged.interrogationCalc = normalizeInterrogationState(merged.interrogationCalc);
  merged.survivalConfig = normalizeSurvivalConfig(merged.survivalConfig);
  const prevVersion = Number(parsed && parsed.schemaVersion) || 1;
  if (prevVersion < 27) {
    merged.uiPanels = structuredClone(defUi);
  }
  if (prevVersion < 30) {
    ['wpn_m79', 'wpn_mgl140'].forEach((id) => {
      const defW = DEFAULT_DATABASE.weapons.find((w) => w.id === id);
      if (defW && !merged.weapons.some((w) => w.id === id)) {
        merged.weapons.push(structuredClone(defW));
      }
    });
    ['exp_40mm_he', 'exp_40mm_hedp', 'exp_40mm_smoke', 'exp_40mm_airburst', 'exp_vog25'].forEach((id) => {
      const defEx = DEFAULT_DATABASE.explosives.find((ex) => ex.id === id);
      if (defEx && !merged.explosives.some((ex) => ex.id === id)) {
        merged.explosives.push(structuredClone(defEx));
      }
    });
  }
  if (prevVersion < 2) {
    const davis = merged.combatants.find((c) => c.id === 'char_davis');
    if (davis && davis.weaponId === 'wpn_m110' && davis.ammoId === 'ammo_m80') {
      davis.weaponId = 'wpn_benelli_m4';
      davis.ammoId = 'ammo_12ga_00buck';
    }
  }
  if (prevVersion < 3) {
    const sortWithCatalogOrder = (existingList, defaultList) => {
      const orderIndex = new Map(defaultList.map((item, idx) => [item.id, idx]));
      const byId = new Map(existingList.map((item) => [item.id, item]));
      const result = [];
      defaultList.forEach((defItem) => {
        const cur = byId.get(defItem.id);
        result.push(cur ? Object.assign({}, cur, { name: defItem.name }) : structuredClone(defItem));
      });
      existingList.forEach((item) => {
        if (!orderIndex.has(item.id)) result.push(item);
      });
      return result;
    };
    merged.weapons = sortWithCatalogOrder(merged.weapons, DEFAULT_DATABASE.weapons);
    merged.ammo = sortWithCatalogOrder(merged.ammo, DEFAULT_DATABASE.ammo);
  }
  if (prevVersion < 4) {
    const legacyWpnAttachments = {
      wpn_m4a1: { muzzleDevice: 'flash_hider', choke: 'none' },
      wpn_ak74m: { muzzleDevice: 'brake', choke: 'none' },
      wpn_akm: { muzzleDevice: 'brake', choke: 'none' },
      wpn_m110: { muzzleDevice: 'flash_hider', choke: 'none' },
      wpn_m2010: { muzzleDevice: 'brake', choke: 'none' },
      wpn_svd: { muzzleDevice: 'flash_hider', choke: 'none' },
      wpn_ar15_civ: { muzzleDevice: 'flash_hider', choke: 'none' },
      wpn_benelli_m4: { muzzleDevice: 'none', choke: 'improved_cylinder' },
      wpn_saiga12: { muzzleDevice: 'none', choke: 'cylinder' },
      wpn_rem870_field: { muzzleDevice: 'none', choke: 'modified' }
    };
    merged.combatants.forEach((c) => {
      const legacy = legacyWpnAttachments[c.weaponId];
      if (legacy) {
        if (c.muzzleDevice === 'none' && legacy.muzzleDevice !== 'none') c.muzzleDevice = legacy.muzzleDevice;
        if (c.choke === 'none' && legacy.choke !== 'none') c.choke = legacy.choke;
      }
    });
  }
  if (prevVersion < 6) {
    if (merged.terminalOverrides.coverMaterial === 'none') {
      merged.terminalOverrides.coverMaterial = 'auto';
    }
  }
  if (prevVersion < 11) {
    const defMolotov = DEFAULT_DATABASE.explosives.find((e) => e.id === 'exp_molotov');
    if (defMolotov && !merged.explosives.some((e) => e.id === 'exp_molotov')) {
      merged.explosives.push(structuredClone(defMolotov));
    }
  }
  if (prevVersion < 12) {
    ['exp_m18_smoke', 'exp_rdg2_smoke'].forEach((id) => {
      const defSmk = DEFAULT_DATABASE.explosives.find((e) => e.id === id);
      if (defSmk && !merged.explosives.some((e) => e.id === id)) {
        merged.explosives.push(structuredClone(defSmk));
      }
    });
    const envVisDefaults = { env_icao: 5000, env_arid: 2500, env_alpine: 800 };
    merged.environments.forEach((en) => {
      if (envVisDefaults[en.id] && en.visibilityM === 5000) {
        en.visibilityM = envVisDefaults[en.id];
      }
    });
    ['env_light_fog', 'env_dense_fog', 'env_night_dark'].forEach((id) => {
      const defEn = DEFAULT_DATABASE.environments.find((e) => e.id === id);
      if (defEn && !merged.environments.some((e) => e.id === id)) {
        merged.environments.push(structuredClone(defEn));
      }
    });
  }
  if (prevVersion < 13) {
    merged.environments.forEach((en) => {
      if (en.id === 'env_light_fog' || en.id === 'env_dense_fog') {
        en.ambientLight = 'twilight';
      } else if (en.id === 'env_night_dark') {
        const defNight = DEFAULT_DATABASE.environments.find((e) => e.id === 'env_night_dark');
        if (defNight) Object.assign(en, structuredClone(defNight));
      }
    });
    const defStar = DEFAULT_DATABASE.environments.find((e) => e.id === 'env_starlight');
    if (defStar && !merged.environments.some((e) => e.id === 'env_starlight')) {
      merged.environments.push(structuredClone(defStar));
    }
  }
  if (prevVersion < 14) {
    DEFAULT_DATABASE.meleeWeapons
      .filter((mw) => mw.era === 'natural')
      .forEach((natWpn) => {
        if (!merged.meleeWeapons.some((w) => w.id === natWpn.id)) {
          merged.meleeWeapons.push(structuredClone(natWpn));
        }
      });
  }
  if (prevVersion < 17) {
    merged.combatants.forEach((c) => {
      if (!Array.isArray(c.inventory) || c.inventory.length === 0) {
        const defChar = DEFAULT_DATABASE.combatants.find((dc) => dc.id === c.id);
        if (defChar && Array.isArray(defChar.inventory) && defChar.inventory.length > 0) {
          c.inventory = structuredClone(defChar.inventory);
        }
      }
    });
  }
  merged.armors = (Array.isArray(parsed?.armors)
    ? merged.armors
    : buildDefaultArmorArray()
  ).filter((a) => a && a.id && a.id !== 'none').map((a) => Object.assign({}, a, {
    label: a.label || a.name || a.id,
    name: a.name || a.label || a.id,
    slot: a.slot === 'helmet' ? 'helmet' : 'body',
    era: a.era || 'modern',
    massKg: Number.isFinite(a.massKg) ? Math.max(0, a.massKg) : resolveDefaultArmorMassKg(a.id, a.slot === 'helmet' ? 'helmet' : 'body'),
    thicknessMm: Number.isFinite(a.thicknessMm) ? Math.max(0, a.thicknessMm) : 5,
    rho: Number.isFinite(a.rho) ? Math.max(100, a.rho) : 1440,
    ryieldMpa: Number.isFinite(a.ryieldMpa) ? Math.max(10, a.ryieldMpa) : 500,
    spitzerCut: Number.isFinite(a.spitzerCut) ? Math.min(1, Math.max(0.05, a.spitzerCut)) : 0.85,
    apFactor: Number.isFinite(a.apFactor) ? Math.min(1.2, Math.max(0.1, a.apFactor)) : 0.5,
    bfdScale: Number.isFinite(a.bfdScale) ? Math.max(0, a.bfdScale) : 0.4,
    cutDefeatJ: Number.isFinite(a.cutDefeatJ) ? Math.max(0, a.cutDefeatJ) : 150,
    pierceDefeatJ: Number.isFinite(a.pierceDefeatJ) ? Math.max(0, a.pierceDefeatJ) : 100,
    pierceTipFactor: Number.isFinite(a.pierceTipFactor) ? Math.min(1, Math.max(0.1, a.pierceTipFactor)) : 0.85,
    bluntDamping: Number.isFinite(a.bluntDamping) ? Math.min(0.95, Math.max(0, a.bluntDamping)) : 0.35,
    flashAtten: Number.isFinite(a.flashAtten) ? Math.min(0.98, Math.max(0, a.flashAtten)) : 0.75,
    sustainedFactor: Number.isFinite(a.sustainedFactor) ? Math.min(1, Math.max(0.05, a.sustainedFactor)) : 0.35,
    meltRisk: Boolean(a.meltRisk),
    covers: Array.isArray(a.covers) && a.covers.length > 0 ? a.covers.slice() : (a.slot === 'helmet' ? ['Head'] : ['Thorax']),
    color: a.color || '#5b7083'
  }));
  syncArmorCatalog(merged.armors);
  merged.notes = normalizeNotesList(merged.notes);
  merged.gameSettings = normalizeGameSettings(merged.gameSettings);
  syncGameSettings(merged.gameSettings);
  merged.economyCalc = normalizeEconomyState(merged.economyCalc, merged.gameSettings);

  merged.schemaVersion = DEFAULT_DATABASE.schemaVersion;
  return merged;
}

export function loadDatabase() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const def = structuredClone(DEFAULT_DATABASE);
      syncDynamicRegistriesFromDb(def);
      syncArmorCatalog(def.armors);
      def.gameSettings = normalizeGameSettings(def.gameSettings);
      syncGameSettings(def.gameSettings);
      if (def.map && Array.isArray(def.map.obstacles)) {
        def.map.obstacles = def.map.obstacles.map((o, idx) => normalizeObstacleObject(o, idx));
      }
      if (Array.isArray(def.vehicles)) {
        def.vehicles = def.vehicles.map((v, idx) => normalizeVehicleState(v, idx));
      }
      return def;
    }
    const parsed = JSON.parse(raw);
    return normalizeDatabase(parsed);
  } catch (err) {
    console.warn('Failed to parse localStorage database, loading defaults:', err);
    const def = structuredClone(DEFAULT_DATABASE);
    syncDynamicRegistriesFromDb(def);
    syncArmorCatalog(def.armors);
    def.gameSettings = normalizeGameSettings(def.gameSettings);
    syncGameSettings(def.gameSettings);
    if (def.map && Array.isArray(def.map.obstacles)) {
      def.map.obstacles = def.map.obstacles.map((o, idx) => normalizeObstacleObject(o, idx));
    }
    return def;
  }
}

export function saveDatabase(db) {
  try {
    if (db?.gameSettings) syncGameSettings(db.gameSettings);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch (err) {
    console.error('Failed to save database to localStorage:', err);
  }
}

export function resetDatabase() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (err) {
    console.warn('Failed to clear localStorage database:', err);
  }
  const def = structuredClone(DEFAULT_DATABASE);
  syncDynamicRegistriesFromDb(def);
  syncArmorCatalog(def.armors);
  def.gameSettings = normalizeGameSettings(def.gameSettings);
  syncGameSettings(def.gameSettings);
  if (Array.isArray(def.vehicles)) {
    def.vehicles = def.vehicles.map((v, idx) => normalizeVehicleState(v, idx));
  }
  return def;
}

export const TRANSFER_CATEGORIES = [
  { key: 'combatants', label: 'Combatants & Animals', defaultLabel: 'No combatants' },
  { key: 'customSpecies', label: 'Custom Target Types / Animals', defaultLabel: 'No custom target types' },
  { key: 'weapons', label: 'Firearms', defaultLabel: 'No firearms' },
  { key: 'ammo', label: 'Ammunition', defaultLabel: 'No ammo' },
  { key: 'meleeWeapons', label: 'Melee & Natural Weapons', defaultLabel: 'No melee weapons' },
  { key: 'shields', label: 'Shields', defaultLabel: 'No shields' },
  { key: 'armors', label: 'Body Armor & Helmets', defaultLabel: 'No armors' },
  { key: 'explosives', label: 'Explosives, Molotov & Smoke', defaultLabel: 'No explosives' },
  { key: 'vehicles', label: 'Vehicles & Armor Units', defaultLabel: 'No vehicles' },
  { key: 'customVehicleArchetypes', label: 'Custom Vehicle Archetypes', defaultLabel: 'No custom vehicle types' },
  { key: 'environments', label: 'Environment Presets', defaultLabel: 'No environment presets' },
  { key: 'notes', label: 'GM Notebook Notes', defaultLabel: 'No notes' }
];

const SCENE_FIELDS = [
  'clock', 'shooterId', 'targetId', 'sightMode', 'targetAspect', 'showAnatomy',
  'simMode', 'environment', 'uiPanels', 'map', 'vehicleMap', 'meleeStrike', 'explosiveShot',
  'directShot', 'aimPoint', 'terminalOverrides', 'terminalOverridesByCombatant'
];

export function buildFilteredExportPayload(db, selection = {}) {
  const payload = {
    schemaVersion: db.schemaVersion || DEFAULT_DATABASE.schemaVersion,
    exportKind: 'tactsim_filtered',
    exportedAt: new Date().toISOString()
  };

  const selectedIdsMap = selection.selectedIdsByCategory || {};
  TRANSFER_CATEGORIES.forEach(({ key }) => {
    const idSet = selectedIdsMap[key];
    const items = Array.isArray(db[key]) ? db[key] : [];
    if (idSet instanceof Set) {
      if (idSet.size > 0) {
        payload[key] = structuredClone(items.filter((item) => idSet.has(item.id)));
      }
    } else if (Array.isArray(idSet)) {
      if (idSet.length > 0) {
        const s = new Set(idSet);
        payload[key] = structuredClone(items.filter((item) => s.has(item.id)));
      }
    } else if (selection.includeAll !== false) {
      payload[key] = structuredClone(items);
    }
  });

  if (selection.includeScene) {
    SCENE_FIELDS.forEach((field) => {
      if (db[field] !== undefined) {
        payload[field] = structuredClone(db[field]);
      }
    });
  }

  if (selection.includeSettings !== false && db.gameSettings) {
    payload.gameSettings = structuredClone(normalizeGameSettings(db.gameSettings));
  }

  // Carry custom SVG silhouette packs alongside custom target/vehicle archetypes or full exports
  if (db.customSilhouettes && typeof db.customSilhouettes === 'object') {
    const expSpeciesKeys = new Set((payload.customSpecies || []).map((s) => String(s.key || s.id || '').toLowerCase()));
    const expVehClasses = new Set((payload.customVehicleArchetypes || []).map((v) => `vehicles/${String(v.svgClass || '').toLowerCase()}`));
    const filteredSil = {};
    Object.entries(db.customSilhouettes).forEach(([packKey, val]) => {
      const spPrefix = packKey.split('/')[0];
      if (selection.includeAll !== false || selection.includeScene || expSpeciesKeys.has(spPrefix) || expVehClasses.has(packKey)) {
        filteredSil[packKey] = structuredClone(val);
      }
    });
    if (Object.keys(filteredSil).length > 0) {
      payload.customSilhouettes = filteredSil;
    }
  }

  return payload;
}

export function exportFilteredDatabaseToJson(db, selection = {}, filenamePrefix = '') {
  const payload = buildFilteredExportPayload(db, selection);
  const cleanPrefix = (filenamePrefix || 'ballistica-ttrpg')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'ballistica-ttrpg';
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = cleanPrefix + '-' + new Date().toISOString().slice(0, 10) + '.json';
  a.click();
  URL.revokeObjectURL(url);
  return payload;
}

export function exportDatabaseToJson(db) {
  return exportFilteredDatabaseToJson(db, { includeAll: true, includeScene: true }, 'ballistica-ttrpg');
}

export function inspectImportPayload(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid JSON structure.');
  }
  const hasAnyCategory = TRANSFER_CATEGORIES.some(({ key }) => Array.isArray(parsed[key]) && parsed[key].length > 0);
  const hasScene = SCENE_FIELDS.some((k) => parsed[k] !== undefined && ['environment', 'map', 'clock', 'shooterId', 'targetId', 'terminalOverridesByCombatant'].includes(k));
  const hasSettings = Boolean(parsed.gameSettings && typeof parsed.gameSettings === 'object' && !Array.isArray(parsed.gameSettings));
  if (!hasAnyCategory && !hasScene && !hasSettings) {
    throw new Error('JSON contains no recognized TactSim categories, settings, or scene data.');
  }

  const normalized = normalizeDatabase(parsed);
  const categories = {};
  TRANSFER_CATEGORIES.forEach(({ key }) => {
    if (Array.isArray(parsed[key])) {
      const rawIds = new Set(parsed[key].map((it) => it && it.id).filter(Boolean));
      categories[key] = normalized[key].filter((item, idx) => rawIds.size > 0 ? rawIds.has(item.id) : idx < parsed[key].length);
    } else {
      categories[key] = [];
    }
  });

  return {
    raw: parsed,
    normalized,
    categories,
    hasScene,
    hasSettings,
    schemaVersion: Number(parsed.schemaVersion) || 1
  };
}

export function parseJsonImportFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        resolve(inspectImportPayload(parsed));
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

export function mergeImportedDatabase(currentDb, inspected, options = {}) {
  const mode = options.mode === 'replace' ? 'replace' : 'merge';
  const conflictPolicy = ['overwrite', 'skip', 'copy'].includes(options.conflictPolicy)
    ? options.conflictPolicy
    : 'overwrite';
  const selectedIdsMap = options.selectedIdsByCategory || {};

  if (mode === 'replace') {
    const replacedSource = structuredClone(inspected.raw);
    TRANSFER_CATEGORIES.forEach(({ key }) => {
      const idSet = selectedIdsMap[key];
      if (Array.isArray(inspected.categories[key]) && inspected.categories[key].length > 0) {
        if (idSet instanceof Set || Array.isArray(idSet)) {
          const s = idSet instanceof Set ? idSet : new Set(idSet);
          replacedSource[key] = structuredClone(inspected.categories[key].filter((it) => s.has(it.id)));
        }
      }
    });
    if (options.includeScene === false) {
      SCENE_FIELDS.forEach((f) => delete replacedSource[f]);
    }
    if (options.includeSettings === false) {
      delete replacedSource.gameSettings;
    }
    return normalizeDatabase(replacedSource);
  }

  // Merge selected categories into currentDb
  const nextDb = structuredClone(currentDb);
  const idRemap = {};
  TRANSFER_CATEGORIES.forEach(({ key }) => {
    idRemap[key] = new Map();
    const available = inspected.categories[key] || [];
    if (available.length === 0) return;

    const rawSel = selectedIdsMap[key];
    const selSet = rawSel instanceof Set ? rawSel : Array.isArray(rawSel) ? new Set(rawSel) : null;
    const toImport = selSet ? available.filter((it) => selSet.has(it.id)) : available;
    if (toImport.length === 0) return;

    if (!Array.isArray(nextDb[key])) nextDb[key] = [];
    const existingList = nextDb[key];

    toImport.forEach((item) => {
      const copyItem = structuredClone(item);
      const existingIdx = existingList.findIndex((e) => e.id === copyItem.id);
      if (existingIdx === -1) {
        existingList.push(copyItem);
      } else if (conflictPolicy === 'overwrite') {
        existingList[existingIdx] = copyItem;
      } else if (conflictPolicy === 'copy') {
        let suffix = 2;
        let newId = copyItem.id + '_imp_' + suffix;
        while (existingList.some((e) => e.id === newId)) {
          suffix++;
          newId = copyItem.id + '_imp_' + suffix;
        }
        idRemap[key].set(copyItem.id, newId);
        copyItem.id = newId;
        if (copyItem.name) copyItem.name = copyItem.name + ' (Copy)';
        if (copyItem.label) copyItem.label = copyItem.label + ' (Copy)';
        existingList.push(copyItem);
      }
      // conflictPolicy === 'skip' -> keep existing entry untouched
    });
  });

  // Remap gear references on newly copied combatants if both gear & combatant were copied
  if (idRemap.combatants.size > 0) {
    idRemap.combatants.forEach((newCid) => {
      const c = nextDb.combatants.find((x) => x.id === newCid);
      if (!c) return;
      if (c.weaponId && idRemap.weapons.has(c.weaponId)) c.weaponId = idRemap.weapons.get(c.weaponId);
      if (c.ammoId && idRemap.ammo.has(c.ammoId)) c.ammoId = idRemap.ammo.get(c.ammoId);
      if (c.meleeWeaponId && idRemap.meleeWeapons.has(c.meleeWeaponId)) c.meleeWeaponId = idRemap.meleeWeapons.get(c.meleeWeaponId);
      if (c.shieldId && idRemap.shields.has(c.shieldId)) c.shieldId = idRemap.shields.get(c.shieldId);
      if (c.bodyArmor && idRemap.armors.has(c.bodyArmor)) c.bodyArmor = idRemap.armors.get(c.bodyArmor);
      if (c.helmet && idRemap.armors.has(c.helmet)) c.helmet = idRemap.armors.get(c.helmet);
    });
  }

  if (options.includeScene && inspected.hasScene) {
    const raw = inspected.raw;
    SCENE_FIELDS.forEach((field) => {
      if (raw[field] !== undefined) {
        nextDb[field] = structuredClone(raw[field]);
      }
    });
  }

  if (options.includeSettings && inspected.hasSettings) {
    nextDb.gameSettings = normalizeGameSettings(inspected.raw.gameSettings);
  }

  // Merge uploaded custom SVG silhouettes when importing custom species, custom vehicles, or scene
  const impSil = inspected.normalized?.customSilhouettes;
  if (impSil && typeof impSil === 'object' && Object.keys(impSil).length > 0) {
    if (!nextDb.customSilhouettes || typeof nextDb.customSilhouettes !== 'object') nextDb.customSilhouettes = {};
    Object.entries(impSil).forEach(([packKey, aspects]) => {
      if (!nextDb.customSilhouettes[packKey]) {
        nextDb.customSilhouettes[packKey] = structuredClone(aspects);
      } else {
        Object.entries(aspects).forEach(([asp, svgData]) => {
          if (conflictPolicy === 'overwrite' || !nextDb.customSilhouettes[packKey][asp]) {
            nextDb.customSilhouettes[packKey][asp] = structuredClone(svgData);
          }
        });
      }
    });
  }

  // Ensure shooterId/targetId always point to valid combatants
  const validCids = new Set((nextDb.combatants || []).map((c) => c.id));
  if (!validCids.has(nextDb.shooterId)) nextDb.shooterId = nextDb.combatants[0]?.id || null;
  if (!validCids.has(nextDb.targetId)) nextDb.targetId = nextDb.combatants[1]?.id || nextDb.combatants[0]?.id || null;

  return normalizeDatabase(nextDb);
}

export function importDatabaseFromFile(file) {
  return parseJsonImportFile(file).then((inspected) => inspected.normalized);
}
