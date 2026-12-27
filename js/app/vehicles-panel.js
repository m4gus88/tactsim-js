/**
 * Vehicles & High-Speed Chases Controller (`partials/vehicles.html`).
 * Shares `db.combatants`, `js/medical.js`, and the topbar Encounter Clock with Infantry mode.
 */

import {
  ROAD_PRESETS,
  CHASE_OBSTACLE_PRESETS,
  normalizeChaseObstacle,
  normalizeChaseTerrain,
  detectVehicleObstacleCollision,
  detectUpcomingObstacleEvasion,
  placePoseOnRoad,
  sampleRoadPoseAtY,
  resolveRoadGuidanceSteer,
  resolveVehicleRoadSurface,
  generateSeededOffroadProps,
  randomSeedTag
} from '../vehicle-map.js';
import {
  CHASE_OBJECT_PRESETS,
  normalizeChaseObject,
  detectVehicleChaseObjectCollision,
  populateTrafficPack,
  stepTrafficVehicles,
  detectVehicleTrafficCollision,
  detectUpcomingTrafficEvasion
} from '../map-objects.js';
import {
  VEHICLE_ARCHETYPES,
  DRIVER_DISTRACTION_PRESETS,
  getVehicleArchetype,
  getEffectiveVehicleSpec,
  normalizeVehicleState,
  setVehicleInstantSpeed,
  setVehicleInstantDrift,
  computeDriverEffectiveness,
  triggerDriverTemporaryDistraction,
  inspectVehicleDriveCheck,
  stepVehiclePhysics,
  attemptRestartEngine,
  resolveVehicleImpactPhysics
} from '../vehicles.js';
import {
  VEHICLE_WEAPONS,
  buildBallisticsAdapterForVehicleWeapon,
  buildVehicleArmorProjectileFromShot,
  convertSmallArmHitToVehicleProjectile
} from '../vehicle-weapons.js';
import { simulateBurstBallistics, computeBurstShotCount } from '../ballistics.js';
import { evaluateSightlineVisibility } from '../visibility.js';
import { getCombatantMotionState } from '../movement.js';
import { canCombatantShoot } from '../species.js';
import { queryVehicleSvgHit, resolveAndApplyVehicleHit, evaluateVehicleCrewReadiness } from '../vehicle-terminal.js';
import { applyWoundSpecToCombatant, computeEffectiveCapabilities, buildEffectiveCombatant, startActiveBurnOnCombatant } from '../medical.js';
import { renderVehiclesWorkspace, syncVehicleAmmoDropdown, populateVehicleEditorModal, refreshVehicleArchetypeSelects, readVehicleEditorDraftSpec, renderVehicleDynoPreview, setVehicleEditorTab } from '../ui/vehicles-panel.js';
import {
  ENGINE_CONFIGS,
  ENGINE_FUEL_SPECS,
  ASPIRATION_PRESETS,
  CAM_MODS,
  computeDisplacementFromBoreStroke,
  computeBoreStrokeFromDisplacement
} from '../vehicle-powertrain.js';
import { saveDatabase } from '../data.js';
import { loadAiConfig, saveAiConfig, queryGeminiForVehicleUnit, queryGeminiForVehicleMap } from '../ai-fill.js';
import { appHooks, appState, db, persistAndRefresh, syncDockVisibility } from './state.js';

import { clientToWorldM } from '../map/state.js';

let mapDrag = null;
const vehObsCooldowns = new Map();

function resetVehicleDamage(vehicle) {
  if (!vehicle) return null;
  const repaired = normalizeVehicleState({
    id: vehicle.id,
    name: vehicle.name,
    archetypeKey: vehicle.archetypeKey,
    customSpec: vehicle.customSpec ? structuredClone(vehicle.customSpec) : null,
    faction: vehicle.faction,
    driverSkill: vehicle.driverSkill,
    pos: vehicle.pos,
    vel: vehicle.vel,
    drivetrain: {
      gearMode: vehicle.drivetrain?.gearMode,
      gear: vehicle.drivetrain?.gear,
      rpm: vehicle.drivetrain?.rpm,
      engineStalled: false,
      restartRemainingSec: 0,
      shiftDelaySec: 0,
      nitrousArmed: false,
      nitrousRemainingSec: 12,
      lowRangeEngaged: Boolean(vehicle.drivetrain?.lowRangeEngaged)
    },
    control: vehicle.control,
    seats: vehicle.seats
  });
  const idx = db.vehicles.findIndex((x) => x.id === vehicle.id);
  if (idx >= 0) db.vehicles[idx] = repaired;
  return repaired;
}

function getActiveVehicle() {
  const vm = db.vehicleMap || {};
  return (db.vehicles || []).find((v) => v.id === vm.selectedVehicleId) || (db.vehicles || [])[0] || null;
}

function getTargetVehicle() {
  const vm = db.vehicleMap || {};
  const active = getActiveVehicle();
  return (db.vehicles || []).find((v) => v.id === vm.targetVehicleId)
    || (db.vehicles || []).find((v) => v.id !== active?.id)
    || active;
}

function buildCrashSpecForOccupant(occupantEffG, crushLabel) {
  const severity = Math.min(1.0, (occupantEffG - 5.5) / 32);
  return {
    hitZone: 'Crash Deceleration Trauma',
    label: `${crushLabel} (${occupantEffG.toFixed(1)} G)`,
    flags: occupantEffG >= 18 ? ['Severe Crash Shock', 'Blunt Internal / Concussion'] : ['Crash Impact / Whiplash'],
    bleedExtremityMlSec: 0,
    bleedPackableMlSec: occupantEffG >= 22 ? severity * 2.5 : 0,
    bleedInternalMlSec: occupantEffG >= 18 ? severity * 3.8 : 0,
    burnFluidLossMlSec: 0,
    burnTbsaPct: 0,
    pneumoAdd: occupantEffG >= 26 ? 0.25 : 0,
    cardiacAdd: 0,
    concussionAdd: Math.round(severity * 42),
    painAdd: Math.round(12 + severity * 45),
    paralyzed: false,
    legsDisabled: false,
    armsDisabled: false,
    lethalCns: false,
    incapCategory: occupantEffG >= 20 ? 'shock' : 'stun',
    incapPct: Math.round(Math.min(92, severity * 68)),
    unconsciousPct: Math.round(Math.min(75, Math.max(0, (occupantEffG - 16) * 2.2)))
  };
}

function queueCrashTraumaRolls(vehicle, occupantEffG, crushLabel) {
  if (!vehicle || occupantEffG < 6.0) return [];
  if (!Array.isArray(appState.pendingVehicleRolls)) appState.pendingVehicleRolls = [];
  const queued = [];
  const crashSpec = buildCrashSpecForOccupant(occupantEffG, crushLabel);
  (vehicle.seats || []).forEach((seat) => {
    if (!seat.combatantId) return;
    const crew = (db.combatants || []).find((c) => c.id === seat.combatantId);
    if (!crew) return;
    const entry = {
      id: 'vcrash_' + Date.now() + '_' + Math.floor(Math.random() * 10000),
      kind: 'crash_trauma',
      vehicleId: vehicle.id,
      vehicleName: vehicle.name,
      crewId: crew.id,
      crewName: crew.name,
      crushLabel,
      occupantEffG,
      targetPct: crashSpec.incapPct,
      crashSpec: Object.assign({}, crashSpec)
    };
    appState.pendingVehicleRolls.push(entry);
    queued.push({ name: crew.name, outcome: `Roll Needed (Incap ≤ ${crashSpec.incapPct}%)` });
  });
  return queued;
}

function buildVehicleStepContext(rawV) {
  const vm = db.vehicleMap || {};
  const roadKey = vm.roadPreset || 'highway_sweep';
  const baseSurface = vm.surfaceKey || 'dry_asphalt';
  const mapSeed = vm.mapSeed || 'sector-01';
  const drvSeat = (rawV.seats || []).find((s) => s.role === 'driver');
  const drvChar = drvSeat?.combatantId ? (db.combatants || []).find((c) => c.id === drvSeat.combatantId) : null;
  const drvCaps = drvChar ? computeEffectiveCapabilities(drvChar, db) : null;
  const skillPen = drvChar && drvCaps ? Math.max(0, (drvChar.skill || 6) - drvCaps.effectiveSkill) : 0;
  const drvConscious = drvChar ? ((drvChar.medical?.consciousness || 'conscious') === 'conscious' || drvChar.medical?.consciousness === 'stunned') : true;
  const drvEff = computeDriverEffectiveness(rawV, {
    driverSkill: rawV.driverSkill,
    skillPenalty: skillPen,
    driverConscious: drvConscious,
    hasDriver: true
  });

  const roadCheck = resolveVehicleRoadSurface(rawV, roadKey, baseSurface, vm.terrainZones || [], mapSeed);
  const canEvade = rawV.control?.mode !== 'ram' && rawV.control?.mode !== 'manual';
  const evasionObs = canEvade ? detectUpcomingObstacleEvasion(rawV, vm.obstacles || [], { lookAheadScale: drvEff.lookAheadScale }) : { evading: false, swerveSteer: null };
  const evasionTrf = canEvade && !evasionObs.evading
    ? detectUpcomingTrafficEvasion(rawV, vm.traffic || [], roadKey, mapSeed, { lookAheadScale: drvEff.lookAheadScale })
    : { evading: false, swerveSteer: null };
  const evasion = evasionObs.evading ? evasionObs : evasionTrf;
  const useGuidance = vm.followRoad !== false && (rawV.control?.mode !== 'manual');
  const roadSteerFn = (vehState, effCtx = drvEff) => {
    const lScale = effCtx?.lookAheadScale ?? 1.0;
    if (!effCtx?.waitingReaction && vehState.control?.mode !== 'ram' && vehState.control?.mode !== 'manual') {
      const subEv = detectUpcomingObstacleEvasion(vehState, vm.obstacles || [], { lookAheadScale: lScale });
      if (subEv.evading && subEv.swerveSteer !== null) return subEv.swerveSteer;
      const trfEv = detectUpcomingTrafficEvasion(vehState, vm.traffic || [], roadKey, mapSeed, { lookAheadScale: lScale });
      if (trfEv.evading && trfEv.swerveSteer !== null) return trfEv.swerveSteer;
    }
    return useGuidance ? resolveRoadGuidanceSteer(vehState, roadKey, mapSeed, { lookAheadScale: lScale }) : undefined;
  };

  return {
    drvChar,
    stepOpts: {
      surfaceKey: roadCheck.surfaceKey,
      allVehicles: db.vehicles,
      driverConscious: drvConscious,
      skillPenalty: skillPen,
      roadSteerFn,
      evadingObstacle: evasion.evading,
      trippedCurb: roadCheck.hitGuardrail && Math.abs(rawV.telemetry?.latAccelG || 0) > 0.45
    }
  };
}

function applyVehiclePostStepEffects(nextV, prevPos, prevTraffic, deltaSeconds) {
  const vm = db.vehicleMap || {};
  let outV = nextV;

  // Check swept + endpoint Chase Map barrier/obstacle collisions
  const obsHit = detectVehicleObstacleCollision(outV, vm.obstacles || [], prevPos);
  if (obsHit && obsHit.obs && (outV.telemetry?.speedMs || 0) > 1.5) {
    const cdKey = `${outV.id}:${obsHit.obs.id}`;
    if ((vehObsCooldowns.get(cdKey) || -1) <= db.clock) {
      vehObsCooldowns.set(cdKey, db.clock + 0.9);
      const crash = resolveVehicleImpactPhysics({
        vehicleA: outV,
        vehicleB: null,
        barrierMassKg: obsHit.obs.massKg,
        barrierStiffnessKNm: obsHit.obs.stiffnessKNm,
        impactAngleDeg: obsHit.impactAngleDeg
      });
      outV = crash.vehicleA;
      const obs = obsHit.obs;
      const obsDmg = Math.min(100, Math.round((crash.crushEnergyKj * 100) / Math.max(25, obs.massKg * 0.08)));
      obs.integrityPct = Math.max(0, Math.round(obs.integrityPct - obsDmg));
      if (obs.integrityPct <= 5) obs.destroyed = true;
      const trauma = queueCrashTraumaRolls(outV, crash.occupantEffectiveG_A, `${obs.label} Crash`);
      const logEl = document.getElementById('veh-crash-log');
      if (logEl) {
        logEl.textContent = `${outV.name} hit ${obs.label} @ ${crash.closingSpeedKmh} km/h: ${crash.peakG_A}G (${crash.occupantEffectiveG_A}G crew) • Barrier ${obs.integrityPct}%` +
          (trauma.length ? ` • Crew: ${trauma.map((t) => `${t.name}: ${t.outcome}`).join(', ')}` : '');
      }
    }
  }

  // Check solid Chase Map Objects (trees, boulders, buildings, wrecks, barrels)
  const objHit = detectVehicleChaseObjectCollision(outV, vm.objects || [], prevPos);
  if (objHit && objHit.obj && (outV.telemetry?.speedMs || 0) > 1.5) {
    const cdKey = `${outV.id}:obj:${objHit.obj.id}`;
    if ((vehObsCooldowns.get(cdKey) || -1) <= db.clock) {
      vehObsCooldowns.set(cdKey, db.clock + 0.9);
      const crash = resolveVehicleImpactPhysics({
        vehicleA: outV,
        vehicleB: null,
        barrierMassKg: objHit.obj.massKg,
        barrierStiffnessKNm: objHit.obj.stiffnessKNm,
        impactAngleDeg: objHit.impactAngleDeg
      });
      outV = crash.vehicleA;
      const cObj = objHit.obj;
      const oDmg = Math.min(100, Math.round((crash.crushEnergyKj * 100) / Math.max(25, cObj.massKg * 0.08)));
      cObj.integrityPct = Math.max(0, Math.round(cObj.integrityPct - oDmg));
      if (cObj.integrityPct <= 5) cObj.destroyed = true;
      const trauma = queueCrashTraumaRolls(outV, crash.occupantEffectiveG_A, `${cObj.label} Impact`);
      const logEl = document.getElementById('veh-crash-log');
      if (logEl) {
        logEl.textContent = `${outV.name} struck ${cObj.label} @ ${crash.closingSpeedKmh} km/h: ${crash.peakG_A}G (${crash.occupantEffectiveG_A}G crew) • Obj ${cObj.integrityPct}%` +
          (trauma.length ? ` • Crew: ${trauma.map((t) => `${t.name}: ${t.outcome}`).join(', ')}` : '');
      }
    }
  }

  // Check collisions against ambient moving Traffic cars
  const trfHit = detectVehicleTrafficCollision(outV, vm.traffic || [], prevPos, prevTraffic);
  if (trfHit && trfHit.traffic && (outV.telemetry?.speedMs || 0) > 1.5) {
    const cdKey = `${outV.id}:trf:${trfHit.traffic.id}`;
    if ((vehObsCooldowns.get(cdKey) || -1) <= db.clock) {
      vehObsCooldowns.set(cdKey, db.clock + 1.0);
      const tCar = trfHit.traffic;
      const tPseudo = normalizeVehicleState({
        id: tCar.id,
        name: tCar.label,
        archetypeKey: tCar.archetypeKey,
        pos: { xM: tCar.xM, yM: tCar.yM, facingDeg: tCar.facingDeg },
        vel: { vxFwdMs: tCar.speedMs, vyRightMs: 0, yawRateDegS: 0 }
      });
      const crash = resolveVehicleImpactPhysics({
        vehicleA: outV,
        vehicleB: tPseudo,
        impactAngleDeg: trfHit.impactAngleDeg
      });
      outV = crash.vehicleA;
      const trfDmg = Math.min(100, Math.max(18, Math.round((crash.crushEnergyKj * 100) / Math.max(30, trfHit.arch.massKg * 0.06))));
      tCar.integrityPct = Math.max(0, Math.round(tCar.integrityPct - trfDmg));
      tCar.damaged = true;
      tCar.speedMs = Math.max(0, crash.vehicleB?.vel?.vxFwdMs || tCar.speedMs * 0.4);
      tCar.facingDeg = (tCar.facingDeg + (trfHit.impactAngleDeg < 25 ? 24 : 58)) % 360;
      const trauma = queueCrashTraumaRolls(outV, crash.occupantEffectiveG_A, `${tCar.label} Collision`);
      const logEl = document.getElementById('veh-crash-log');
      if (logEl) {
        logEl.textContent = `${outV.name} collided with ${tCar.label} @ ${crash.closingSpeedKmh} km/h: ${crash.peakG_A}G (${crash.occupantEffectiveG_A}G crew)` +
          (trauma.length ? ` • Crew: ${trauma.map((t) => `${t.name}: ${t.outcome}`).join(', ')}` : '');
      }
    }
  }

  // Advance turret reload timers & active cabin fire heat against mounted crew
  outV.mounts.forEach((m) => {
    if (m.reloadRemainingSec > 0) {
      const loaderSeat = outV.seats.find((s) => s.role === 'loader') || outV.seats.find((s) => s.role === 'gunner');
      const loaderChar = loaderSeat?.combatantId ? (db.combatants || []).find((c) => c.id === loaderSeat.combatantId) : null;
      const loadSpd = m.autoloader ? 1.0 : (loaderChar ? computeEffectiveCapabilities(loaderChar, db).actionSpeedMult : 1.0);
      m.reloadRemainingSec = Math.max(0, m.reloadRemainingSec - deltaSeconds * loadSpd);
    }
  });

  if (outV.modules?.onFire) {
    outV.seats.forEach((s) => {
      if (!s.combatantId) return;
      const cr = (db.combatants || []).find((c) => c.id === s.combatantId);
      if (cr && (cr.medical?.activeBurns || []).length === 0) {
        startActiveBurnOnCombatant(cr, {
          sourceId: `veh_fire_${outV.id}`,
          label: `${outV.name} Cabin Fire`,
          heatFluxKwM2: 32,
          coverageMode: 'region',
          zoneName: 'Thorax (Center Mass)'
        }, db.clock);
      }
    });
  }

  return outV;
}

/**
 * Resolve the next pending vehicle chase roll (Driving Control Check or Crash Trauma)
 * using either a GM-entered d100 or a random 1–100 roll.
 */
export function resolveNextPendingVehicleRoll({ customRoll = null, forceRandom = false, rng = Math.random } = {}) {
  if (!Array.isArray(appState.pendingVehicleRolls) || appState.pendingVehicleRolls.length === 0) return null;
  const item = appState.pendingVehicleRolls.shift();
  const hasCustom = !forceRandom && Number.isFinite(Number(customRoll)) && customRoll !== null && customRoll !== '' && Number(customRoll) >= 1 && Number(customRoll) <= 100;
  const roll = hasCustom ? Math.round(Number(customRoll)) : (Math.floor((rng || Math.random)() * 100) + 1);
  const rollSrc = hasCustom ? 'Manual' : 'Random';

  if (item.kind === 'drive_check') {
    const idx = (db.vehicles || []).findIndex((v) => v.id === item.vehicleId);
    if (idx < 0) return null;
    const rawV = db.vehicles[idx];
    const { stepOpts } = buildVehicleStepContext(rawV);
    const stepped = stepVehiclePhysics(rawV, Object.assign({}, stepOpts, { d100Roll: roll }), db.environment, item.deltaSeconds || 1.0);
    const finalV = applyVehiclePostStepEffects(stepped, rawV.pos, null, item.deltaSeconds || 1.0);
    db.vehicles[idx] = finalV;
    const chk = finalV.telemetry?.lastDriveCheck || {};
    appState.lastVehicleRollResult = {
      passed: Boolean(chk.passed),
      title: `${finalV.name} (${item.driverName}) — ${item.dangerReason}: ${chk.passed ? 'PASSED' : 'FAILED'} (${rollSrc} d100 = ${roll} ${chk.passed ? '≤' : '>'} ${chk.targetPct ?? item.targetPct}%)`,
      detail: chk.whyText || chk.reason || ''
    };
    return appState.lastVehicleRollResult;
  }

  if (item.kind === 'crash_trauma') {
    const crew = (db.combatants || []).find((c) => c.id === item.crewId);
    if (!crew) return null;
    const res = applyWoundSpecToCombatant(crew, item.crashSpec, roll, rng || Math.random, db.clock);
    const rr = res?.rollResult;
    const effPct = rr?.effectiveIncapPct ?? item.targetPct ?? 0;
    const stayedUp = rr ? !rr.incapacitated && roll > effPct : true;
    appState.lastVehicleRollResult = {
      passed: stayedUp,
      title: `${crew.name} (${item.vehicleName}) — ${item.crushLabel}: ${rr ? rr.label : 'Resolved'} (${rollSrc} d100 = ${roll} vs ≤ ${effPct}% Incap)`,
      detail: `${Number(item.occupantEffG || 0).toFixed(1)} G crew deceleration • Status: ${crew.medical?.consciousness || 'conscious'}`
    };
    return appState.lastVehicleRollResult;
  }

  return null;
}

/**
 * Step every vehicle + mounted crew effects forward on the shared Encounter Clock (`dtSec`).
 * Any vehicle requiring a driving control roll (or occupant needing a crash trauma roll)
 * is queued in `appState.pendingVehicleRolls` instead of auto-rolling silently.
 */
export function stepVehiclesOnClock(deltaSeconds) {
  if (!Array.isArray(db.vehicles) || db.vehicles.length === 0 || deltaSeconds <= 0) {
    return { queuedCount: 0, queuedLabels: [] };
  }
  const vm = db.vehicleMap || {};
  const roadKey = vm.roadPreset || 'highway_sweep';
  const mapSeed = vm.mapSeed || 'sector-01';
  if (!Array.isArray(appState.pendingVehicleRolls)) appState.pendingVehicleRolls = [];

  const d100El = document.getElementById('veh-drive-d100');
  const rawRollVal = d100El && d100El.value.trim() !== '' ? Number(d100El.value) : null;
  let consumedPreRoll = false;
  const activeId = vm.selectedVehicleId || db.vehicles[0]?.id;
  const activeFocusVeh = db.vehicles.find((v) => v.id === activeId) || db.vehicles[0];
  const focusXM = activeFocusVeh?.pos?.xM || 0;
  const focusYM = activeFocusVeh?.pos?.yM || 0;

  const prevTraffic = Array.isArray(vm.traffic) ? vm.traffic.map((t) => ({ id: t.id, xM: t.xM, yM: t.yM })) : null;
  if (Array.isArray(vm.traffic) && vm.traffic.length > 0) {
    vm.traffic = stepTrafficVehicles(vm.traffic, { roadKey, focusXM, focusYM, mapSeed, dtSec: deltaSeconds });
  }

  const beforeLen = appState.pendingVehicleRolls.length;
  db.vehicles = db.vehicles.map((rawV) => {
    // If this vehicle already has an unresolved drive check waiting, hold it until resolved
    if (appState.pendingVehicleRolls.some((r) => r.kind === 'drive_check' && r.vehicleId === rawV.id)) {
      return rawV;
    }

    const { drvChar, stepOpts } = buildVehicleStepContext(rawV);
    const preRoll = (rawV.id === activeId && Number.isFinite(rawRollVal) && rawRollVal >= 1 && rawRollVal <= 100) ? rawRollVal : null;
    const inspect = inspectVehicleDriveCheck(rawV, Object.assign({}, stepOpts, { d100Roll: preRoll }));

    if (inspect.triggered && inspect.pending) {
      const heldV = normalizeVehicleState(rawV);
      heldV.telemetry.lastDriveCheck = inspect;
      appState.pendingVehicleRolls.push({
        id: 'vroll_' + Date.now() + '_' + Math.floor(Math.random() * 10000),
        kind: 'drive_check',
        vehicleId: heldV.id,
        vehicleName: heldV.name,
        driverName: drvChar ? drvChar.name : 'Driver',
        dangerReason: inspect.dangerReason,
        targetPct: inspect.targetPct,
        factors: inspect.factors || [],
        deltaSeconds
      });
      return heldV;
    }

    if (preRoll !== null) consumedPreRoll = true;
    const stepped = stepVehiclePhysics(rawV, Object.assign({}, stepOpts, { d100Roll: preRoll }), db.environment, deltaSeconds);
    return applyVehiclePostStepEffects(stepped, rawV.pos, prevTraffic, deltaSeconds);
  });

  if (consumedPreRoll && d100El) d100El.value = '';
  const newlyQueued = appState.pendingVehicleRolls.slice(beforeLen);
  return {
    queuedCount: newlyQueued.length,
    queuedLabels: newlyQueued.map((q) => q.kind === 'crash_trauma' ? `${q.crewName} (${q.crushLabel})` : `${q.vehicleName}: ${q.dangerReason}`)
  };
}

export async function refreshVehiclesView() {
  await renderVehiclesWorkspace(db, appState, {
    onSelectVehicle(vehId, isTarget) {
      if (!db.vehicleMap) db.vehicleMap = {};
      if (isTarget) {
        db.vehicleMap.targetVehicleId = vehId;
        appState.vehLastShots = null;
      } else {
        db.vehicleMap.selectedVehicleId = vehId;
      }
      saveDatabase(db);
      refreshVehiclesView();
    },
    onRemoveVehicle(vehId) {
      db.vehicles = (db.vehicles || []).filter((v) => v.id !== vehId);
      if (Array.isArray(appState.pendingVehicleRolls)) {
        appState.pendingVehicleRolls = appState.pendingVehicleRolls.filter((r) => r.vehicleId !== vehId);
      }
      if (db.vehicleMap?.selectedVehicleId === vehId) {
        db.vehicleMap.selectedVehicleId = db.vehicles[0]?.id || null;
      }
      if (db.vehicleMap?.targetVehicleId === vehId) {
        db.vehicleMap.targetVehicleId = db.vehicles[1]?.id || db.vehicles[0]?.id || null;
      }
      saveDatabase(db);
      refreshVehiclesView();
    },
    onAssignSeat(vehId, seatId, combatantId) {
      const v = (db.vehicles || []).find((x) => x.id === vehId);
      if (!v) return;
      // Remove combatant from any other seat first so nobody is duplicated
      if (combatantId) {
        db.vehicles.forEach((ov) => ov.seats.forEach((os) => {
          if (os.combatantId === combatantId) os.combatantId = null;
        }));
      }
      const seat = v.seats.find((s) => s.id === seatId);
      if (seat) seat.combatantId = combatantId;
      saveDatabase(db);
      refreshVehiclesView();
    },
    onToggleHatch(vehId, seatId) {
      const v = (db.vehicles || []).find((x) => x.id === vehId);
      const seat = v?.seats.find((s) => s.id === seatId);
      if (!seat) return;
      seat.hatchOpen = !Boolean(seat.hatchOpen);
      seat.exposed = seat.hatchOpen;
      saveDatabase(db);
      refreshVehiclesView();
    },
    onOpenOccupantMed(charId) {
      appHooks.openMedicalModal?.(charId);
    }
  });
}

export function bindVehiclesPanelEvents() {
  document.getElementById('btn-toggle-vehicles')?.addEventListener('click', () => {
    if (!db.uiPanels) db.uiPanels = {};
    db.uiPanels.vehicles = !Boolean(db.uiPanels.vehicles);
    saveDatabase(db);
    syncDockVisibility();
    if (db.uiPanels.vehicles) refreshVehiclesView();
  });

  // Dock tabs (Drive / Crew / Combat)
  document.querySelectorAll('.veh-dock-tabs .veh-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.vehTab;
      document.querySelectorAll('.veh-dock-tabs .veh-tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
      document.getElementById('veh-pane-drive')?.classList.toggle('hidden', tab !== 'drive');
      document.getElementById('veh-pane-crew')?.classList.toggle('hidden', tab !== 'crew');
      document.getElementById('veh-pane-combat')?.classList.toggle('hidden', tab !== 'combat');
      if (tab === 'combat') refreshVehiclesView();
    });
  });

  // Helper: regenerate only `generated: true` off-road props while preserving manual GM objects (`!o.generated`).
  const regenerateProceduralChaseProps = () => {
    const roadKey = db.vehicleMap.roadPreset || 'highway_sweep';
    const seed = (db.vehicleMap.mapSeed || 'sector-01').trim() || 'sector-01';
    const activeVeh = getActiveVehicle();
    const centerXM = activeVeh?.pos?.xM ?? db.vehicleMap.viewCenterX ?? 0;
    const centerYM = activeVeh?.pos?.yM ?? db.vehicleMap.viewCenterY ?? 20;
    const manualObjs = (db.vehicleMap.objects || []).filter((o) => !o.generated);
    const rawProps = generateSeededOffroadProps({
      roadKey,
      seed,
      centerXM,
      centerYM,
      roadPreset: ROAD_PRESETS[roadKey] || ROAD_PRESETS.highway_sweep,
      sampleRoadPoseAtYFn: sampleRoadPoseAtY
    });
    const normProps = rawProps.map((p, i) => normalizeChaseObject(p, manualObjs.length + i));
    db.vehicleMap.objects = [...manualObjs, ...normProps];
    const selId = db.vehicleMap.selectedObjectId;
    if (selId && !db.vehicleMap.objects.some((o) => o.id === selId)) {
      db.vehicleMap.selectedObjectId = null;
    }
  };

  const refreshTrafficForCurrentRoad = () => {
    if (db.vehicleMap.trafficConfig?.density && db.vehicleMap.trafficConfig.density !== 'off') {
      const cfg = db.vehicleMap.trafficConfig;
      const activeVeh = getActiveVehicle();
      const focusX = activeVeh?.pos?.xM || 0;
      const focusY = activeVeh?.pos?.yM || 0;
      db.vehicleMap.traffic = populateTrafficPack({
        roadKey: db.vehicleMap.roadPreset || 'highway_sweep',
        densityKey: cfg.density,
        flowMode: cfg.flow || 'two_way',
        cruiseKmh: cfg.speedKmh ?? 75,
        centerXM: focusX,
        centerYM: focusY,
        mapSeed: db.vehicleMap.mapSeed || 'sector-01'
      });
    }
  };

  // Road, Seed, Props, Surface, Follow, Zoom & Chase Step
  document.getElementById('veh-road-select')?.addEventListener('change', (e) => {
    db.vehicleMap.roadPreset = e.target.value;
    regenerateProceduralChaseProps();
    refreshTrafficForCurrentRoad();
    saveDatabase(db);
    refreshVehiclesView();
  });
  const applyNewMapSeed = (rawVal) => {
    const clean = String(rawVal || '').trim() || 'sector-01';
    db.vehicleMap.mapSeed = clean;
    const seedInput = document.getElementById('veh-map-seed');
    if (seedInput) seedInput.value = clean;
    regenerateProceduralChaseProps();
    refreshTrafficForCurrentRoad();
    saveDatabase(db);
    refreshVehiclesView();
  };
  document.getElementById('veh-map-seed')?.addEventListener('change', (e) => {
    applyNewMapSeed(e.target.value);
  });
  document.getElementById('btn-veh-seed-rand')?.addEventListener('click', () => {
    applyNewMapSeed(randomSeedTag());
  });
  document.getElementById('btn-veh-gen-props')?.addEventListener('click', () => {
    regenerateProceduralChaseProps();
    saveDatabase(db);
    refreshVehiclesView();
  });
  document.getElementById('veh-surface-select')?.addEventListener('change', (e) => {
    db.vehicleMap.surfaceKey = e.target.value;
    saveDatabase(db);
    refreshVehiclesView();
  });
  document.getElementById('veh-follow-road')?.addEventListener('change', (e) => {
    db.vehicleMap.followRoad = e.target.checked;
    saveDatabase(db);
  });
  document.getElementById('veh-cam-follow')?.addEventListener('change', (e) => {
    db.vehicleMap.followSelected = e.target.checked;
    saveDatabase(db);
    refreshVehiclesView();
  });
  document.getElementById('veh-zoom-in')?.addEventListener('click', () => {
    db.vehicleMap.viewWidthM = Math.max(40, Math.round((db.vehicleMap.viewWidthM || 240) * 0.72));
    saveDatabase(db);
    refreshVehiclesView();
  });
  document.getElementById('veh-zoom-out')?.addEventListener('click', () => {
    db.vehicleMap.viewWidthM = Math.min(2400, Math.round((db.vehicleMap.viewWidthM || 240) * 1.38));
    saveDatabase(db);
    refreshVehiclesView();
  });
  document.getElementById('btn-veh-step-2s')?.addEventListener('click', () => {
    appHooks.advanceClock?.(2.0);
  });

  // Pending Vehicle Chase Roll Notice Controls (manual d100 or Random)
  const commitPendingRoll = (forceRandom = false) => {
    const inp = document.getElementById('veh-pending-d100');
    const raw = inp && inp.value.trim() !== '' ? Number(inp.value) : null;
    const res = resolveNextPendingVehicleRoll({ customRoll: raw, forceRandom });
    if (inp) inp.value = '';
    if (res) {
      persistAndRefresh();
      refreshVehiclesView();
    }
  };
  document.getElementById('btn-veh-roll-resolve')?.addEventListener('click', () => commitPendingRoll(false));
  document.getElementById('btn-veh-roll-random')?.addEventListener('click', () => commitPendingRoll(true));
  document.getElementById('veh-pending-d100')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitPendingRoll(false);
    }
  });
  document.getElementById('btn-veh-roll-all')?.addEventListener('click', () => {
    while (Array.isArray(appState.pendingVehicleRolls) && appState.pendingVehicleRolls.length > 0) {
      resolveNextPendingVehicleRoll({ forceRandom: true });
    }
    const inp = document.getElementById('veh-pending-d100');
    if (inp) inp.value = '';
    persistAndRefresh();
    refreshVehiclesView();
  });
  document.getElementById('btn-veh-roll-res-dismiss')?.addEventListener('click', () => {
    appState.lastVehicleRollResult = null;
    refreshVehiclesView();
  });

  // Chase Map Tool Switch & Obstacle / Terrain / Object / Traffic Edit Controls
  const setTool = (tool) => {
    db.vehicleMap.tool = tool;
    if (tool !== 'select') {
      db.vehicleMap.selectedObstacleId = null;
      db.vehicleMap.selectedTerrainId = null;
      db.vehicleMap.selectedObjectId = null;
      db.vehicleMap.selectedTrafficId = null;
    }
    saveDatabase(db);
    refreshVehiclesView();
  };
  document.getElementById('btn-veh-tool-select')?.addEventListener('click', () => setTool('select'));
  document.getElementById('btn-veh-tool-place')?.addEventListener('click', () => setTool('place_vehicle'));
  document.getElementById('btn-veh-tool-obs')?.addEventListener('click', () => setTool('draw_obstacle'));
  document.getElementById('btn-veh-tool-ter')?.addEventListener('click', () => setTool('draw_terrain'));
  document.getElementById('btn-veh-tool-obj')?.addEventListener('click', () => setTool('place_object'));

  const repopulateTraffic = () => {
    const cfg = db.vehicleMap.trafficConfig || { density: 'off', flow: 'two_way', speedKmh: 75 };
    const activeVeh = getActiveVehicle();
    const focusX = activeVeh?.pos?.xM || 0;
    const focusY = activeVeh?.pos?.yM || 0;
    db.vehicleMap.traffic = populateTrafficPack({
      roadKey: db.vehicleMap.roadPreset || 'highway_sweep',
      densityKey: cfg.density || 'off',
      flowMode: cfg.flow || 'two_way',
      cruiseKmh: cfg.speedKmh ?? 75,
      centerXM: focusX,
      centerYM: focusY,
      mapSeed: db.vehicleMap.mapSeed || 'sector-01'
    });
    db.vehicleMap.selectedTrafficId = null;
    saveDatabase(db);
    refreshVehiclesView();
  };
  document.getElementById('veh-traffic-density')?.addEventListener('change', (e) => {
    if (!db.vehicleMap.trafficConfig) db.vehicleMap.trafficConfig = { density: 'off', flow: 'two_way', speedKmh: 75 };
    db.vehicleMap.trafficConfig.density = e.target.value;
    repopulateTraffic();
  });
  document.getElementById('veh-traffic-flow')?.addEventListener('change', (e) => {
    if (!db.vehicleMap.trafficConfig) db.vehicleMap.trafficConfig = { density: 'off', flow: 'two_way', speedKmh: 75 };
    db.vehicleMap.trafficConfig.flow = e.target.value;
    if (db.vehicleMap.trafficConfig.density !== 'off') repopulateTraffic();
    else { saveDatabase(db); refreshVehiclesView(); }
  });
  document.getElementById('veh-traffic-speed')?.addEventListener('change', (e) => {
    if (!db.vehicleMap.trafficConfig) db.vehicleMap.trafficConfig = { density: 'off', flow: 'two_way', speedKmh: 75 };
    db.vehicleMap.trafficConfig.speedKmh = Math.min(150, Math.max(10, Number(e.target.value) || 75));
    if (db.vehicleMap.trafficConfig.density !== 'off') repopulateTraffic();
    else { saveDatabase(db); refreshVehiclesView(); }
  });
  document.getElementById('btn-veh-traffic-populate')?.addEventListener('click', () => {
    if (!db.vehicleMap.trafficConfig) db.vehicleMap.trafficConfig = { density: 'moderate', flow: 'two_way', speedKmh: 75 };
    if (db.vehicleMap.trafficConfig.density === 'off') db.vehicleMap.trafficConfig.density = 'moderate';
    repopulateTraffic();
  });
  document.getElementById('btn-veh-traffic-clear')?.addEventListener('click', () => {
    if (db.vehicleMap.trafficConfig) db.vehicleMap.trafficConfig.density = 'off';
    db.vehicleMap.traffic = [];
    db.vehicleMap.selectedTrafficId = null;
    saveDatabase(db);
    refreshVehiclesView();
  });

  const getSelObs = () => (db.vehicleMap?.obstacles || []).find((o) => o.id === db.vehicleMap.selectedObstacleId) || null;
  const getSelTer = () => (db.vehicleMap?.terrainZones || []).find((t) => t.id === db.vehicleMap.selectedTerrainId) || null;
  const getSelObj = () => (db.vehicleMap?.objects || []).find((o) => o.id === db.vehicleMap.selectedObjectId) || null;
  const getSelTrf = () => (db.vehicleMap?.traffic || []).find((t) => t.id === db.vehicleMap.selectedTrafficId) || null;

  document.getElementById('veh-obs-preset')?.addEventListener('change', (e) => {
    const p = CHASE_OBSTACLE_PRESETS[e.target.value];
    if (!p) return;
    const obs = getSelObs();
    if (obs) {
      obs.preset = p.key;
      obs.label = p.label;
      obs.massKg = p.massKg;
      obs.stiffnessKNm = p.stiffnessKNm;
      obs.thicknessMm = p.thicknessMm;
      obs.heightM = p.heightM;
    } else {
      db.vehicleMap.drawObsPreset = p.key;
    }
    saveDatabase(db);
    refreshVehiclesView();
  });
  const bindObsNum = (id, fn) => {
    document.getElementById(id)?.addEventListener('change', (e) => {
      const obs = getSelObs();
      if (!obs) return;
      fn(obs, e);
      saveDatabase(db);
      refreshVehiclesView();
    });
  };
  bindObsNum('veh-obs-label', (o, e) => { o.label = e.target.value.trim() || 'Barrier'; });
  bindObsNum('veh-obs-mass', (o, e) => { o.massKg = Math.max(40, Number(e.target.value) || 500); });
  bindObsNum('veh-obs-stiff', (o, e) => { o.stiffnessKNm = Math.max(80, Number(e.target.value) || 500); });
  bindObsNum('veh-obs-int', (o, e) => {
    o.integrityPct = Math.min(100, Math.max(0, Number(e.target.value) || 0));
    o.destroyed = o.integrityPct <= 5;
  });
  document.getElementById('btn-veh-obs-repair')?.addEventListener('click', () => {
    const obs = getSelObs();
    if (!obs) return;
    obs.integrityPct = 100;
    obs.destroyed = false;
    saveDatabase(db);
    refreshVehiclesView();
  });
  document.getElementById('btn-veh-obs-delete')?.addEventListener('click', () => {
    if (!db.vehicleMap.selectedObstacleId) return;
    db.vehicleMap.obstacles = (db.vehicleMap.obstacles || []).filter((o) => o.id !== db.vehicleMap.selectedObstacleId);
    db.vehicleMap.selectedObstacleId = null;
    saveDatabase(db);
    refreshVehiclesView();
  });

  document.getElementById('veh-ter-surface')?.addEventListener('change', (e) => {
    const ter = getSelTer();
    const sKey = e.target.value;
    if (ter) {
      ter.surfaceKey = sKey;
      ter.label = SURFACE_TYPES[sKey]?.label || sKey;
    } else {
      db.vehicleMap.drawTerSurface = sKey;
    }
    saveDatabase(db);
    refreshVehiclesView();
  });
  document.getElementById('veh-ter-label')?.addEventListener('change', (e) => {
    const ter = getSelTer();
    if (!ter) return;
    ter.label = e.target.value.trim() || 'Terrain';
    saveDatabase(db);
    refreshVehiclesView();
  });
  document.getElementById('veh-ter-radius')?.addEventListener('change', (e) => {
    const r = Math.min(250, Math.max(3, Number(e.target.value) || 18));
    const ter = getSelTer();
    if (ter) ter.radiusM = r;
    else db.vehicleMap.drawTerRadiusM = r;
    saveDatabase(db);
    refreshVehiclesView();
  });
  document.getElementById('btn-veh-ter-delete')?.addEventListener('click', () => {
    if (!db.vehicleMap.selectedTerrainId) return;
    db.vehicleMap.terrainZones = (db.vehicleMap.terrainZones || []).filter((t) => t.id !== db.vehicleMap.selectedTerrainId);
    db.vehicleMap.selectedTerrainId = null;
    saveDatabase(db);
    refreshVehiclesView();
  });

  document.getElementById('veh-obj-preset')?.addEventListener('change', (e) => {
    const p = CHASE_OBJECT_PRESETS[e.target.value];
    if (!p) return;
    const obj = getSelObj();
    if (obj) {
      const idx = db.vehicleMap.objects.findIndex((o) => o.id === obj.id);
      if (idx >= 0) {
        db.vehicleMap.objects[idx] = normalizeChaseObject({ id: obj.id, preset: p.key, xM: obj.xM, yM: obj.yM, rotationDeg: obj.rotationDeg, scale: obj.scale }, idx);
      }
    } else {
      db.vehicleMap.drawObjPreset = p.key;
    }
    saveDatabase(db);
    refreshVehiclesView();
  });
  const bindChaseObj = (id, fn) => {
    document.getElementById(id)?.addEventListener('change', (e) => {
      const obj = getSelObj();
      if (!obj) return;
      fn(obj, e);
      saveDatabase(db);
      refreshVehiclesView();
    });
  };
  bindChaseObj('veh-obj-label', (o, e) => { o.label = e.target.value.trim() || 'Object'; });
  bindChaseObj('veh-obj-rot', (o, e) => { o.rotationDeg = ((Number(e.target.value) || 0) % 360 + 360) % 360; });
  bindChaseObj('veh-obj-scale', (o, e) => {
    const sc = Math.min(4.0, Math.max(0.4, Number(e.target.value) || 1.0));
    const p = CHASE_OBJECT_PRESETS[o.preset] || CHASE_OBJECT_PRESETS.vobj_tree_clump;
    o.scale = sc;
    o.radiusM = Math.round((p.radiusM || 1.5) * sc * 100) / 100;
    o.solidRadiusM = p.nonBlocking ? 0 : Math.round((p.solidRadiusM || 1.2) * sc * 100) / 100;
    o.widthM = Math.round((p.widthM || 4.0) * sc * 100) / 100;
    o.depthM = Math.round((p.depthM || 4.0) * sc * 100) / 100;
  });
  bindChaseObj('veh-obj-int', (o, e) => {
    o.integrityPct = Math.min(100, Math.max(0, Number(e.target.value) || 0));
    o.destroyed = o.integrityPct <= 5;
  });
  document.getElementById('btn-veh-obj-repair')?.addEventListener('click', () => {
    const obj = getSelObj();
    if (!obj) return;
    obj.integrityPct = 100;
    obj.destroyed = false;
    saveDatabase(db);
    refreshVehiclesView();
  });
  document.getElementById('btn-veh-obj-delete')?.addEventListener('click', () => {
    if (!db.vehicleMap.selectedObjectId) return;
    db.vehicleMap.objects = (db.vehicleMap.objects || []).filter((o) => o.id !== db.vehicleMap.selectedObjectId);
    db.vehicleMap.selectedObjectId = null;
    saveDatabase(db);
    refreshVehiclesView();
  });

  document.getElementById('veh-trf-label')?.addEventListener('change', (e) => {
    const t = getSelTrf();
    if (!t) return;
    t.label = e.target.value.trim() || 'Traffic';
    saveDatabase(db);
    refreshVehiclesView();
  });
  document.getElementById('veh-trf-speed')?.addEventListener('change', (e) => {
    const t = getSelTrf();
    if (!t) return;
    t.cruiseKmh = Math.min(160, Math.max(0, Number(e.target.value) || 0));
    t.speedMs = t.cruiseKmh / 3.6;
    saveDatabase(db);
    refreshVehiclesView();
  });
  document.getElementById('btn-veh-trf-delete')?.addEventListener('click', () => {
    if (!db.vehicleMap.selectedTrafficId) return;
    db.vehicleMap.traffic = (db.vehicleMap.traffic || []).filter((t) => t.id !== db.vehicleMap.selectedTrafficId);
    db.vehicleMap.selectedTrafficId = null;
    saveDatabase(db);
    refreshVehiclesView();
  });
  document.getElementById('btn-veh-trf-promote')?.addEventListener('click', () => {
    const t = getSelTrf();
    if (!t) return;
    let promoted = normalizeVehicleState({
      id: `veh_${Date.now().toString(36).slice(-4)}`,
      name: t.label || 'Captured Traffic',
      archetypeKey: t.archetypeKey || 'civ_sedan',
      faction: 'neutral',
      driverSkill: 5,
      pos: { xM: t.xM, yM: t.yM, facingDeg: t.facingDeg },
      vel: { vxFwdMs: t.speedMs, vyRightMs: 0, yawRateDegS: 0 },
      control: { mode: 'cruise', targetSpeedKmh: Math.round(t.cruiseKmh || 75) }
    }, (db.vehicles || []).length);
    promoted = setVehicleInstantSpeed(promoted, Math.round((t.speedMs || 0) * 3.6));
    promoted.hullIntegrityPct = t.integrityPct;
    db.vehicles.push(promoted);
    db.vehicleMap.traffic = (db.vehicleMap.traffic || []).filter((x) => x.id !== t.id);
    db.vehicleMap.selectedTrafficId = null;
    db.vehicleMap.selectedVehicleId = promoted.id;
    saveDatabase(db);
    refreshVehiclesView();
  });

  // Chase Map Zoom Wheel, Pan, Free Vehicle Move, Rotation & Obstacle/Terrain Drawing
  const mapSvg = document.getElementById('vehicle-map-svg');
  if (mapSvg) {
    mapSvg.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.18 : 0.84;
      db.vehicleMap.viewWidthM = Math.max(40, Math.min(2400, Math.round((db.vehicleMap.viewWidthM || 240) * factor)));
      saveDatabase(db);
      refreshVehiclesView();
    }, { passive: false });
    mapSvg.addEventListener('pointerdown', (e) => {
      const worldPt = clientToWorldM(mapSvg, e.clientX, e.clientY);
      const tool = db.vehicleMap?.tool || 'select';
      if (tool === 'place_vehicle' && worldPt) {
        e.stopPropagation();
        const activeVeh = getActiveVehicle();
        if (activeVeh) {
          activeVeh.pos.xM = Math.round(worldPt.xM * 10) / 10;
          activeVeh.pos.yM = Math.round(worldPt.yM * 10) / 10;
          appState.vehPlacePreview = { xM: activeVeh.pos.xM, yM: activeVeh.pos.yM, facingDeg: activeVeh.pos.facingDeg || 0 };
          mapDrag = { mode: 'place_veh', vehId: activeVeh.id, xM: activeVeh.pos.xM, yM: activeVeh.pos.yM, startX: e.clientX, startY: e.clientY, moved: false };
          refreshVehiclesView();
        }
        return;
      }
      if (tool === 'draw_obstacle' && worldPt) {
        e.stopPropagation();
        mapDrag = { mode: 'draw_obs', startX: e.clientX, startY: e.clientY, x1M: worldPt.xM, y1M: worldPt.yM, moved: false };
        appState.vehObsPreview = { x1M: worldPt.xM, y1M: worldPt.yM, x2M: worldPt.xM, y2M: worldPt.yM };
        return;
      }
      if (tool === 'draw_terrain' && worldPt) {
        e.stopPropagation();
        const sKey = db.vehicleMap.drawTerSurface || 'ice_snow';
        const r = db.vehicleMap.drawTerRadiusM || 18;
        const newTer = normalizeChaseTerrain({
          id: `vter_${Date.now().toString(36).slice(-4)}`,
          label: SURFACE_TYPES[sKey]?.label || 'Terrain Patch',
          surfaceKey: sKey,
          xM: Math.round(worldPt.xM * 10) / 10,
          yM: Math.round(worldPt.yM * 10) / 10,
          radiusM: r
        }, (db.vehicleMap.terrainZones || []).length);
        if (!Array.isArray(db.vehicleMap.terrainZones)) db.vehicleMap.terrainZones = [];
        db.vehicleMap.terrainZones.push(newTer);
        db.vehicleMap.selectedObstacleId = null;
        db.vehicleMap.selectedObjectId = null;
        db.vehicleMap.selectedTrafficId = null;
        db.vehicleMap.selectedTerrainId = newTer.id;
        db.vehicleMap.tool = 'select';
        saveDatabase(db);
        refreshVehiclesView();
        return;
      }
      if (tool === 'place_object' && worldPt) {
        e.stopPropagation();
        const pKey = db.vehicleMap.drawObjPreset || 'vobj_tree_clump';
        const newObj = normalizeChaseObject({
          id: `vcobj_${Date.now().toString(36).slice(-4)}`,
          preset: pKey,
          xM: Math.round(worldPt.xM * 10) / 10,
          yM: Math.round(worldPt.yM * 10) / 10,
          rotationDeg: 0,
          scale: 1.0
        }, (db.vehicleMap.objects || []).length);
        if (!Array.isArray(db.vehicleMap.objects)) db.vehicleMap.objects = [];
        db.vehicleMap.objects.push(newObj);
        db.vehicleMap.selectedObstacleId = null;
        db.vehicleMap.selectedTerrainId = null;
        db.vehicleMap.selectedTrafficId = null;
        db.vehicleMap.selectedObjectId = newObj.id;
        db.vehicleMap.tool = 'select';
        saveDatabase(db);
        refreshVehiclesView();
        return;
      }

      const objRotEl = e.target.closest?.('[data-veh-obj-rotate-id]');
      if (objRotEl) {
        e.stopPropagation();
        const objId = objRotEl.getAttribute('data-veh-obj-rotate-id');
        mapDrag = { mode: 'rotate_obj', objId, startX: e.clientX, startY: e.clientY, moved: false };
        return;
      }
      const objEl = e.target.closest?.('[data-veh-obj-id]');
      if (objEl && worldPt) {
        e.stopPropagation();
        const objId = objEl.getAttribute('data-veh-obj-id');
        const obj = (db.vehicleMap.objects || []).find((o) => o.id === objId);
        db.vehicleMap.selectedObjectId = objId;
        db.vehicleMap.selectedObstacleId = null;
        db.vehicleMap.selectedTerrainId = null;
        db.vehicleMap.selectedTrafficId = null;
        if (obj) {
          mapDrag = {
            mode: 'move_obj',
            objId,
            startX: e.clientX,
            startY: e.clientY,
            moved: false,
            offsetX: (obj.xM || 0) - worldPt.xM,
            offsetY: (obj.yM || 0) - worldPt.yM
          };
        }
        return;
      }
      const trfEl = e.target.closest?.('[data-veh-trf-id]');
      if (trfEl) {
        e.stopPropagation();
        db.vehicleMap.selectedTrafficId = trfEl.getAttribute('data-veh-trf-id');
        db.vehicleMap.selectedObstacleId = null;
        db.vehicleMap.selectedTerrainId = null;
        db.vehicleMap.selectedObjectId = null;
        saveDatabase(db);
        refreshVehiclesView();
        return;
      }

      const rotEl = e.target.closest?.('[data-veh-rotate-id]');
      if (rotEl) {
        e.stopPropagation();
        const vehId = rotEl.getAttribute('data-veh-rotate-id');
        mapDrag = { mode: 'rotate', vehId, startX: e.clientX, startY: e.clientY, moved: false };
        return;
      }
      const vehEl = e.target.closest?.('[data-vehicle-id]');
      if (vehEl) {
        e.stopPropagation();
        const vehId = vehEl.getAttribute('data-vehicle-id');
        const v = (db.vehicles || []).find((x) => x.id === vehId);
        if (v && worldPt) {
          db.vehicleMap.selectedObstacleId = null;
          db.vehicleMap.selectedTerrainId = null;
          mapDrag = {
            mode: e.shiftKey ? 'shift_select' : 'move',
            vehId,
            shiftKey: e.shiftKey,
            startX: e.clientX,
            startY: e.clientY,
            moved: false,
            offsetX: v.pos.xM - worldPt.xM,
            offsetY: v.pos.yM - worldPt.yM
          };
        }
        return;
      }
      const obsEl = e.target.closest?.('[data-veh-obs-id]');
      if (obsEl) {
        e.stopPropagation();
        db.vehicleMap.selectedObstacleId = obsEl.getAttribute('data-veh-obs-id');
        db.vehicleMap.selectedTerrainId = null;
        saveDatabase(db);
        refreshVehiclesView();
        return;
      }
      const terEl = e.target.closest?.('[data-veh-ter-id]');
      if (terEl && worldPt) {
        e.stopPropagation();
        const terId = terEl.getAttribute('data-veh-ter-id');
        const ter = (db.vehicleMap.terrainZones || []).find((t) => t.id === terId);
        db.vehicleMap.selectedTerrainId = terId;
        db.vehicleMap.selectedObstacleId = null;
        if (ter) {
          mapDrag = {
            mode: 'move_ter',
            terId,
            startX: e.clientX,
            startY: e.clientY,
            moved: false,
            offsetX: ter.xM - worldPt.xM,
            offsetY: ter.yM - worldPt.yM
          };
        }
        return;
      }
      db.vehicleMap.selectedObstacleId = null;
      db.vehicleMap.selectedTerrainId = null;
      db.vehicleMap.selectedObjectId = null;
      db.vehicleMap.selectedTrafficId = null;
      mapDrag = {
        mode: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        moved: false,
        cx0: db.vehicleMap.viewCenterX || 0,
        cy0: db.vehicleMap.viewCenterY || 0
      };
      db.vehicleMap.followSelected = false;
    });
    window.addEventListener('pointermove', (e) => {
      if (!mapDrag) return;
      if (Math.hypot(e.clientX - mapDrag.startX, e.clientY - mapDrag.startY) > 4) {
        mapDrag.moved = true;
      }
      if (mapDrag.mode === 'pan') {
        const rect = mapSvg.getBoundingClientRect();
        const mPerPx = (db.vehicleMap.viewWidthM || 240) / Math.max(100, rect.width);
        db.vehicleMap.viewCenterX = mapDrag.cx0 - (e.clientX - mapDrag.startX) * mPerPx;
        db.vehicleMap.viewCenterY = mapDrag.cy0 + (e.clientY - mapDrag.startY) * mPerPx;
        refreshVehiclesView();
        return;
      }
      const worldPt = clientToWorldM(mapSvg, e.clientX, e.clientY);
      if (!worldPt) return;
      if (mapDrag.mode === 'place_veh') {
        const vPlace = (db.vehicles || []).find((x) => x.id === mapDrag.vehId);
        if (vPlace) {
          const dx = worldPt.xM - mapDrag.xM;
          const dy = worldPt.yM - mapDrag.yM;
          if (Math.hypot(dx, dy) > 0.6) {
            vPlace.pos.facingDeg = Math.round((((Math.atan2(dx, dy) * 180) / Math.PI) + 360) % 360);
          }
          appState.vehPlacePreview = { xM: vPlace.pos.xM, yM: vPlace.pos.yM, facingDeg: vPlace.pos.facingDeg };
          refreshVehiclesView();
        }
        return;
      }
      if (mapDrag.mode === 'draw_obs') {
        appState.vehObsPreview = { x1M: mapDrag.x1M, y1M: mapDrag.y1M, x2M: worldPt.xM, y2M: worldPt.yM };
        refreshVehiclesView();
        return;
      }
      if (mapDrag.mode === 'move_ter' && mapDrag.moved) {
        const ter = (db.vehicleMap.terrainZones || []).find((t) => t.id === mapDrag.terId);
        if (ter) {
          ter.xM = Math.round((worldPt.xM + mapDrag.offsetX) * 10) / 10;
          ter.yM = Math.round((worldPt.yM + mapDrag.offsetY) * 10) / 10;
          refreshVehiclesView();
        }
        return;
      }
      if (mapDrag.mode === 'move_obj' && mapDrag.moved) {
        const obj = (db.vehicleMap.objects || []).find((o) => o.id === mapDrag.objId);
        if (obj) {
          obj.xM = Math.round((worldPt.xM + mapDrag.offsetX) * 10) / 10;
          obj.yM = Math.round((worldPt.yM + mapDrag.offsetY) * 10) / 10;
          refreshVehiclesView();
        }
        return;
      }
      if (mapDrag.mode === 'rotate_obj') {
        const obj = (db.vehicleMap.objects || []).find((o) => o.id === mapDrag.objId);
        if (obj) {
          const dx = worldPt.xM - (obj.xM || 0);
          const dy = worldPt.yM - (obj.yM || 0);
          if (Math.hypot(dx, dy) > 0.2) {
            obj.rotationDeg = Math.round((((Math.atan2(dx, dy) * 180) / Math.PI) + 360) % 360);
            refreshVehiclesView();
          }
        }
        return;
      }
      const v = (db.vehicles || []).find((x) => x.id === mapDrag.vehId);
      if (!v || !mapDrag.moved) return;
      if (mapDrag.mode === 'move') {
        appState.isDraggingVehicle = true;
        v.pos.xM = Math.round((worldPt.xM + mapDrag.offsetX) * 10) / 10;
        v.pos.yM = Math.round((worldPt.yM + mapDrag.offsetY) * 10) / 10;
        refreshVehiclesView();
      } else if (mapDrag.mode === 'rotate' || (mapDrag.mode === 'shift_select' && mapDrag.moved)) {
        const dx = worldPt.xM - v.pos.xM;
        const dy = worldPt.yM - v.pos.yM;
        if (Math.hypot(dx, dy) > 0.2) {
          v.pos.facingDeg = Math.round((((Math.atan2(dx, dy) * 180) / Math.PI) + 360) % 360);
          refreshVehiclesView();
        }
      }
    });
    window.addEventListener('pointerup', () => {
      if (!mapDrag) return;
      const d = mapDrag;
      mapDrag = null;
      appState.isDraggingVehicle = false;
      appState.vehPlacePreview = null;
      if (d.mode === 'place_veh') {
        db.vehicleMap.tool = 'select';
      } else if (d.mode === 'draw_obs') {
        const prev = appState.vehObsPreview;
        appState.vehObsPreview = null;
        if (prev && Math.hypot(prev.x2M - prev.x1M, prev.y2M - prev.y1M) >= 1.5) {
          const pKey = db.vehicleMap.drawObsPreset || 'jersey_barrier';
          const newObs = normalizeChaseObstacle({
            id: `vobs_${Date.now().toString(36).slice(-4)}`,
            preset: pKey,
            x1M: Math.round(prev.x1M * 10) / 10,
            y1M: Math.round(prev.y1M * 10) / 10,
            x2M: Math.round(prev.x2M * 10) / 10,
            y2M: Math.round(prev.y2M * 10) / 10
          }, (db.vehicleMap.obstacles || []).length);
          if (!Array.isArray(db.vehicleMap.obstacles)) db.vehicleMap.obstacles = [];
          db.vehicleMap.obstacles.push(newObs);
          db.vehicleMap.selectedObstacleId = newObs.id;
          db.vehicleMap.selectedTerrainId = null;
          db.vehicleMap.tool = 'select';
        }
      } else if (!d.moved && (d.mode === 'move' || d.mode === 'shift_select') && d.vehId) {
        if (d.shiftKey) db.vehicleMap.targetVehicleId = d.vehId;
        else db.vehicleMap.selectedVehicleId = d.vehId;
      }
      saveDatabase(db);
      refreshVehiclesView();
    });
  }

  // Spawn New Vehicle directly onto current road
  document.getElementById('btn-veh-spawn')?.addEventListener('click', () => {
    const archKey = document.getElementById('veh-spawn-arch')?.value || 'civ_sedan';
    const faction = document.getElementById('veh-spawn-faction')?.value || 'neutral';
    const active = getActiveVehicle();
    const spawnY = active ? active.pos.yM - 25 : (db.vehicles.length * -20);
    const lane = (db.vehicles.length % 2 === 0) ? 2.2 : -2.2;
    const roadPose = placePoseOnRoad(db.vehicleMap?.roadPreset || 'highway_sweep', spawnY, lane, db.vehicleMap?.mapSeed || 'sector-01');
    const v = normalizeVehicleState({
      id: `veh_${archKey}_${Date.now().toString(36).slice(-4)}`,
      archetypeKey: archKey,
      faction,
      pos: roadPose
    }, db.vehicles.length);
    db.vehicles.push(v);
    db.vehicleMap.selectedVehicleId = v.id;
    saveDatabase(db);
    refreshVehiclesView();
  });

  // Drive Controls
  const bindCtrl = (id, fn) => {
    document.getElementById(id)?.addEventListener('change', (e) => {
      const v = getActiveVehicle();
      if (!v) return;
      fn(v, e);
      saveDatabase(db);
      refreshVehiclesView();
    });
  };
  bindCtrl('veh-ctrl-mode', (v, e) => { v.control.mode = e.target.value; });
  bindCtrl('veh-ctrl-target-veh', (v, e) => { v.control.targetVehicleId = e.target.value || null; });
  bindCtrl('veh-ctrl-speed', (v, e) => { v.control.targetSpeedKmh = Number(e.target.value) || 0; });
  bindCtrl('veh-ctrl-gearmode', (v, e) => { v.drivetrain.gearMode = e.target.value; });
  bindCtrl('veh-ctrl-gear', (v, e) => {
    const prevG = v.drivetrain.gear;
    const nextG = parseInt(e.target.value, 10);
    v.drivetrain.gear = Number.isFinite(nextG) ? nextG : 1;
    const arch = getEffectiveVehicleSpec(v);
    if (v.drivetrain.gear !== prevG && (arch.transmission.type === 'manual' || v.drivetrain.gearMode === 'manual')) {
      const eff = computeDriverEffectiveness(v);
      v.drivetrain.shiftDelaySec = Math.max(v.drivetrain.shiftDelaySec || 0, (arch.transmission.shiftTimeSec || 0.48) * eff.manualShiftDelayMult);
      triggerDriverTemporaryDistraction(v, 'gear_shift', Math.max(0.75, (arch.transmission.shiftTimeSec || 0.48) * 1.85 * eff.manualShiftDelayMult));
    }
  });
  bindCtrl('veh-ctrl-handbrake', (v, e) => { v.control.handbrake = e.target.checked; });
  bindCtrl('veh-pos-x', (v, e) => { v.pos.xM = Number(e.target.value) || 0; });
  bindCtrl('veh-pos-y', (v, e) => { v.pos.yM = Number(e.target.value) || 0; });
  bindCtrl('veh-pos-heading', (v, e) => { v.pos.facingDeg = (((Number(e.target.value) || 0) % 360) + 360) % 360; });
  document.getElementById('veh-pos-speed')?.addEventListener('change', (e) => {
    const v = getActiveVehicle();
    if (!v) return;
    const updated = setVehicleInstantSpeed(v, Number(e.target.value) || 0, { preserveDrift: true });
    const idx = db.vehicles.findIndex((x) => x.id === v.id);
    if (idx >= 0 && updated) db.vehicles[idx] = updated;
    saveDatabase(db);
    refreshVehiclesView();
  });
  document.getElementById('veh-pos-drift')?.addEventListener('change', (e) => {
    const v = getActiveVehicle();
    if (!v) return;
    const updated = setVehicleInstantDrift(v, Number(e.target.value) || 0);
    const idx = db.vehicles.findIndex((x) => x.id === v.id);
    if (idx >= 0 && updated) db.vehicles[idx] = updated;
    saveDatabase(db);
    refreshVehiclesView();
  });
  document.getElementById('btn-veh-snap-road')?.addEventListener('click', () => {
    const v = getActiveVehicle();
    if (!v) return;
    const lane = (String(v.id || '').length % 2 === 0) ? 2.2 : -2.2;
    v.pos = placePoseOnRoad(db.vehicleMap?.roadPreset || 'highway_sweep', v.pos?.yM || 0, lane, db.vehicleMap?.mapSeed || 'sector-01');
    saveDatabase(db);
    refreshVehiclesView();
  });

  const skillBox = document.getElementById('veh-ctrl-driver-skill');
  if (skillBox) {
    const syncSkill = () => {
      const v = getActiveVehicle();
      if (!v) return;
      v.driverSkill = Math.min(10, Math.max(1, Math.round(Number(skillBox.value) || 6)));
      saveDatabase(db);
    };
    skillBox.addEventListener('input', syncSkill);
    skillBox.addEventListener('change', () => {
      syncSkill();
      refreshVehiclesView();
    });
  }

  const bindRange = (id, lblId, prop) => {
    document.getElementById(id)?.addEventListener('input', (e) => {
      const v = getActiveVehicle();
      if (!v) return;
      const pct = Number(e.target.value) || 0;
      v.control[prop] = pct / 100;
      document.getElementById(lblId).textContent = `${pct}%`;
      saveDatabase(db);
    });
  };
  bindRange('veh-ctrl-throttle', 'veh-lbl-throttle', 'throttle');
  bindRange('veh-ctrl-brake', 'veh-lbl-brake', 'brake');
  bindRange('veh-ctrl-steer', 'veh-lbl-steer', 'steerRatio');

  // Driver Attention & Distraction Allocation sliders & controls
  const ensureAtt = (v) => {
    if (!v.driverAttention || typeof v.driverAttention !== 'object') {
      v.driverAttention = normalizeVehicleState(v).driverAttention;
    }
    return v.driverAttention;
  };
  const bindAttSlider = (id, lblId, prop) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', (e) => {
      const v = getActiveVehicle();
      if (!v) return;
      const val = Math.min(100, Math.max(0, Math.round(Number(e.target.value) || 0)));
      ensureAtt(v)[prop] = val;
      const lbl = document.getElementById(lblId);
      if (lbl) lbl.textContent = `${val}%`;
      saveDatabase(db);
      refreshVehiclesView();
    });
  };
  bindAttSlider('veh-drv-watch', 'veh-lbl-drv-watch', 'watchPct');
  bindAttSlider('veh-drv-steer', 'veh-lbl-drv-steer', 'steerPct');
  bindAttSlider('veh-drv-pedal', 'veh-lbl-drv-pedal', 'pedalPct');

  document.getElementById('veh-drv-distraction')?.addEventListener('change', (e) => {
    const v = getActiveVehicle();
    if (!v) return;
    const att = ensureAtt(v);
    const k = e.target.value;
    att.distractionKey = DRIVER_DISTRACTION_PRESETS[k] ? k : 'none';
    if (att.distractionKey !== 'custom') {
      att.distractionPct = DRIVER_DISTRACTION_PRESETS[att.distractionKey].loadPct;
    }
    saveDatabase(db);
    refreshVehiclesView();
  });
  document.getElementById('veh-drv-dist-pct')?.addEventListener('input', (e) => {
    const v = getActiveVehicle();
    if (!v) return;
    const att = ensureAtt(v);
    att.distractionKey = 'custom';
    att.distractionPct = Math.min(95, Math.max(0, Math.round(Number(e.target.value) || 0)));
    saveDatabase(db);
    refreshVehiclesView();
  });
  document.getElementById('veh-drv-auto-distract')?.addEventListener('change', (e) => {
    const v = getActiveVehicle();
    if (!v) return;
    ensureAtt(v).autoDistract = e.target.checked;
    saveDatabase(db);
    refreshVehiclesView();
  });
  document.getElementById('btn-veh-drv-focus-reset')?.addEventListener('click', () => {
    const v = getActiveVehicle();
    if (!v) return;
    const att = ensureAtt(v);
    att.watchPct = 100;
    att.steerPct = 100;
    att.pedalPct = 100;
    att.distractionKey = 'none';
    att.distractionPct = 0;
    att.tempDistractionKey = null;
    att.tempDistractionPct = 0;
    att.tempRemainingSec = 0;
    att.hazardReactionTimerSec = 0;
    att.activeHazardTag = '';
    saveDatabase(db);
    refreshVehiclesView();
  });

  document.getElementById('btn-veh-restart')?.addEventListener('click', () => {
    const v = getActiveVehicle();
    if (!v) return;
    const res = attemptRestartEngine(v, v.driverSkill);
    const idx = db.vehicles.findIndex((x) => x.id === v.id);
    if (idx >= 0) db.vehicles[idx] = res.vehicle;
    saveDatabase(db);
    refreshVehiclesView();
  });

  document.getElementById('btn-veh-n2o')?.addEventListener('click', () => {
    const v = getActiveVehicle();
    if (!v) return;
    if (!v.drivetrain) v.drivetrain = {};
    v.drivetrain.nitrousArmed = !Boolean(v.drivetrain.nitrousArmed);
    if (v.drivetrain.nitrousArmed && (v.drivetrain.nitrousRemainingSec ?? 12) <= 0) {
      v.drivetrain.nitrousRemainingSec = 12; // Refill fresh bottle when armed after empty
    }
    saveDatabase(db);
    refreshVehiclesView();
  });

  document.getElementById('btn-veh-lowrange')?.addEventListener('click', () => {
    const v = getActiveVehicle();
    if (!v) return;
    if (!v.drivetrain) v.drivetrain = {};
    v.drivetrain.lowRangeEngaged = !Boolean(v.drivetrain.lowRangeEngaged);
    saveDatabase(db);
    refreshVehiclesView();
  });

  // Crashes & Ram/PIT
  document.getElementById('btn-veh-crash-barrier')?.addEventListener('click', () => {
    const v = getActiveVehicle();
    if (!v) return;
    const res = resolveVehicleImpactPhysics({ vehicleA: v, vehicleB: null, impactAngleDeg: 0 });
    const idx = db.vehicles.findIndex((x) => x.id === v.id);
    if (idx >= 0) db.vehicles[idx] = res.vehicleA;
    const trauma = queueCrashTraumaRolls(res.vehicleA, res.occupantEffectiveG_A, 'Barrier Crash');
    document.getElementById('veh-crash-log').textContent =
      `Crash @ ${res.closingSpeedKmh} km/h: ${res.peakG_A}G peak (${res.occupantEffectiveG_A}G crew) • Crush ${res.crushEnergyKj} kJ` +
      (trauma.length ? ` • Crew: ${trauma.map((t) => `${t.name}: ${t.outcome}`).join(', ')}` : '');
    persistAndRefresh();
    refreshVehiclesView();
  });

  document.getElementById('btn-veh-ram-target')?.addEventListener('click', () => {
    const v = getActiveVehicle();
    const tgt = getTargetVehicle();
    if (!v || !tgt || v.id === tgt.id) return;
    const isPit = v.control.mode === 'pit';
    const res = resolveVehicleImpactPhysics({ vehicleA: v, vehicleB: tgt, impactAngleDeg: isPit ? 22 : 5, isPitManeuver: isPit });
    const iA = db.vehicles.findIndex((x) => x.id === v.id);
    const iB = db.vehicles.findIndex((x) => x.id === tgt.id);
    if (iA >= 0) db.vehicles[iA] = res.vehicleA;
    if (iB >= 0) db.vehicles[iB] = res.vehicleB;
    queueCrashTraumaRolls(res.vehicleA, res.occupantEffectiveG_A, isPit ? 'PIT Impact' : 'Vehicle Ram');
    queueCrashTraumaRolls(res.vehicleB, res.occupantEffectiveG_B, isPit ? 'PIT Spinout' : 'Rammed');
    document.getElementById('veh-crash-log').textContent =
      `${isPit ? 'PIT' : 'Ram'} Δv ${res.closingSpeedKmh} km/h: Attacker ${res.peakG_A}G / Target ${res.peakG_B}G (Yaw ${res.vehicleB.vel.yawRateDegS}°/s)`;
    persistAndRefresh();
    refreshVehiclesView();
  });

  // Crew Bail Out & Full Repair
  document.getElementById('btn-veh-bailout')?.addEventListener('click', () => {
    const v = getActiveVehicle();
    if (!v) return;
    let count = 0;
    v.seats.forEach((s, i) => {
      if (!s.combatantId) return;
      const crew = (db.combatants || []).find((c) => c.id === s.combatantId);
      if (crew) {
        crew.pos = { xM: (i % 2 === 0 ? -3 : 3) + i, yM: -2 + i, facingDeg: 0 };
        count++;
      }
      s.combatantId = null;
    });
    saveDatabase(db);
    persistAndRefresh();
    refreshVehiclesView();
    if (count > 0) document.getElementById('veh-crash-log').textContent = `Bailed out ${count} crew member(s) to Tactical Map.`;
  });

  const handleRepairActive = () => {
    const v = getActiveVehicle();
    if (!v) return;
    resetVehicleDamage(v);
    saveDatabase(db);
    refreshVehiclesView();
  };
  document.getElementById('btn-veh-repair-all')?.addEventListener('click', handleRepairActive);
  document.getElementById('btn-veh-reset-damage')?.addEventListener('click', handleRepairActive);
  document.getElementById('btn-veh-reset-target-dmg')?.addEventListener('click', () => {
    const tgt = getTargetVehicle();
    if (!tgt) return;
    resetVehicleDamage(tgt);
    appState.vehLastShots = null;
    const outEl = document.getElementById('veh-hit-readout');
    if (outEl) outEl.textContent = `${tgt.name} damage & fires reset to 100%.`;
    saveDatabase(db);
    refreshVehiclesView();
  });

  // Target Silhouette Aiming, X-Ray & Unified Ballistics Combat Resolution
  document.getElementById('veh-aspect-select')?.addEventListener('change', () => {
    appState.vehLastShots = null;
    refreshVehiclesView();
  });
  document.getElementById('btn-veh-xray')?.addEventListener('click', () => {
    db.vehicleMap.showXray = !Boolean(db.vehicleMap.showXray);
    saveDatabase(db);
    refreshVehiclesView();
  });
  document.getElementById('veh-wpn-select')?.addEventListener('change', (e) => {
    syncVehicleAmmoDropdown(e.target.value);
  });
  document.getElementById('veh-shooter-source')?.addEventListener('change', () => refreshVehiclesView());
  document.getElementById('veh-char-shooter-select')?.addEventListener('change', () => {
    const cid = document.getElementById('veh-char-shooter-select')?.value;
    const ch = (db.combatants || []).find((c) => c.id === cid);
    const vAimEl = document.getElementById('veh-aim-time');
    if (vAimEl && ch?.aimState?.accumulatedSec > 0) {
      vAimEl.value = String(Math.round(ch.aimState.accumulatedSec * 100) / 100);
    }
    refreshVehiclesView();
  });
  document.getElementById('veh-fire-mode')?.addEventListener('change', () => refreshVehiclesView());
  document.getElementById('veh-sync-range')?.addEventListener('change', () => refreshVehiclesView());
  const disableRangeSync = () => {
    const chk = document.getElementById('veh-sync-range');
    if (chk && chk.checked) chk.checked = false;
  };
  document.getElementById('veh-hit-range')?.addEventListener('input', disableRangeSync);
  document.getElementById('veh-hit-range')?.addEventListener('change', disableRangeSync);

  document.getElementById('veh-target-svg')?.addEventListener('click', (e) => {
    const svg = e.currentTarget;
    const ctm = svg.getScreenCTM();
    if (!ctm) return;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    appState.vehAimPoint = { x: Math.round(pt.x * 10) / 10, y: Math.round(pt.y * 10) / 10 };
    refreshVehiclesView();
  });

  document.getElementById('btn-veh-fire-hit')?.addEventListener('click', () => {
    const tgt = getTargetVehicle();
    const attacker = getActiveVehicle();
    const svg = document.getElementById('veh-target-svg');
    const outEl = document.getElementById('veh-hit-readout');
    if (!tgt || !svg) return;

    const srcMode = document.getElementById('veh-shooter-source')?.value || 'vehicle_mount';
    const sightMode = document.getElementById('veh-sight-mode')?.value || 'zeroed';
    const rangeM = Math.max(5, Number(document.getElementById('veh-hit-range')?.value) || 250);
    const extraObliq = Math.max(0, Number(document.getElementById('veh-hit-obliq')?.value) || 0);
    const rawAimTime = parseFloat(document.getElementById('veh-aim-time')?.value);
    const aimTimeSec = Number.isFinite(rawAimTime) ? Math.max(0, rawAimTime) : 1.2;
    const fireMode = document.getElementById('veh-fire-mode')?.value || 'single';
    const customShots = Math.min(30, Math.max(1, parseInt(document.getElementById('veh-burst-shots')?.value, 10) || 3));
    const rawD100 = parseFloat(document.getElementById('veh-hit-d100')?.value);
    const d100Roll = Number.isFinite(rawD100) ? rawD100 : null;
    const clockVal = document.getElementById('veh-hit-clock')?.value || 'random';
    const parsedClock = parseInt(clockVal, 10);
    const clockHour = clockVal !== 'random' && Number.isFinite(parsedClock) ? parsedClock : null;

    const env = Object.assign({
      tempC: 18,
      pressureHpa: 1013,
      humidityPct: 55,
      windSpeedMs: 4.2,
      windDirDeg: 270,
      latitudeDeg: 32,
      visibilityM: 5000,
      ambientLight: 'daylight'
    }, db.environment || {});

    const crewReadiness = evaluateVehicleCrewReadiness(attacker, db);
    const activeMount = (attacker?.mounts || [])[0] || null;

    let weapon = null;
    let ammo = null;
    let sourceAmmo = null;
    let effShooter = null;
    let shooterMotion = null;
    let shooterOriginPos = attacker?.pos || null;
    let platformDesc = '';

    if (srcMode === 'combatant') {
      const charId = document.getElementById('veh-char-shooter-select')?.value;
      const shooter = (db.combatants || []).find((c) => c.id === charId) || db.combatants?.[0];
      if (!shooter || !canCombatantShoot(shooter)) {
        if (outEl) outEl.textContent = 'Select a human combatant equipped with a firearm.';
        return;
      }
      weapon = shooter.weaponId ? (db.weapons || []).find((w) => w.id === shooter.weaponId) : null;
      ammo = shooter.ammoId ? (db.ammo || []).find((a) => a.id === shooter.ammoId) : null;
      if (!weapon || !ammo) {
        if (outEl) outEl.textContent = `${shooter.name} has no equipped firearm or ammunition.`;
        return;
      }
      effShooter = buildEffectiveCombatant(shooter, db);
      if (shooter.aimState) shooter.aimState = null;
      const carrier = (db.vehicles || []).find((vx) => (vx.seats || []).some((s) => s.combatantId === shooter.id)) || null;
      if (carrier) {
        const driverSeat = (carrier.seats || []).find((s) => s.combatantId === shooter.id && s.role === 'driver');
        if (driverSeat) {
          triggerDriverTemporaryDistraction(carrier, 'shooting_driver', 3.0);
        }
        shooterOriginPos = carrier.pos;
        const cRoad = resolveVehicleRoadSurface(carrier, db.vehicleMap?.roadPreset, db.vehicleMap?.surfaceKey, db.vehicleMap?.terrainZones, db.vehicleMap?.mapSeed || 'sector-01');
        const cRad = (carrier.pos?.facingDeg || 0) * Math.PI / 180;
        shooterMotion = {
          active: (carrier.telemetry?.speedMs || 0) > 0.4 || Boolean(carrier.telemetry?.isDrifting) || Math.abs(carrier.telemetry?.latAccelG || 0) > 0.12,
          isVehicle: true,
          speedMs: carrier.telemetry?.speedMs || 0,
          vx: (carrier.vel?.vxFwdMs || 0) * Math.sin(cRad) + (carrier.vel?.vyRightMs || 0) * Math.cos(cRad),
          vy: (carrier.vel?.vxFwdMs || 0) * Math.cos(cRad) - (carrier.vel?.vyRightMs || 0) * Math.sin(cRad),
          latAccelG: Math.abs(carrier.telemetry?.latAccelG || 0),
          isDrifting: Boolean(carrier.telemetry?.isDrifting),
          surfaceKey: cRoad?.surfaceKey || db.vehicleMap?.surfaceKey || 'dry_asphalt',
          blownTires: (carrier.modules?.wheels || []).filter((w) => w.blown).length,
          stabilizer: 'none',
          mounted: false,
          opticsPenaltyMoa: 0
        };
        platformDesc = `${shooter.name} (${weapon.name} from ${carrier.name} @ ${Math.round(carrier.telemetry?.speedKmh || 0)} km/h)`;
      } else {
        shooterOriginPos = shooter.pos || shooterOriginPos;
        shooterMotion = getCombatantMotionState(shooter, db);
        platformDesc = `${shooter.name} on foot (${weapon.name})`;
      }
    } else {
      const wpnKey = document.getElementById('veh-wpn-select')?.value || 'vw_m2hb_50';
      const ammoKey = document.getElementById('veh-ammo-select')?.value || null;
      const adapted = buildBallisticsAdapterForVehicleWeapon(wpnKey, ammoKey);
      weapon = adapted.weapon;
      ammo = adapted.ammo;
      sourceAmmo = adapted.sourceAmmo;

      if (activeMount && attacker && attacker.id !== tgt.id && activeMount.reloadRemainingSec <= 0.05) {
        activeMount.reloadRemainingSec = crewReadiness?.effectiveReloadSec || activeMount.baseReloadSec || 6.0;
      }
      const gunnerChar = crewReadiness?.gunner?.char || crewReadiness?.commander?.char || null;
      effShooter = gunnerChar
        ? Object.assign(buildEffectiveCombatant(gunnerChar, db), { zeroRangeM: rangeM, posture: 'Crouched' })
        : { id: 'veh_gunner', name: 'Vehicle Gunner', skill: attacker?.driverSkill || 6, agility: 6, posture: 'Crouched', zeroRangeM: rangeM };

      const hasAtkVeh = Boolean(attacker && attacker.id !== tgt.id);
      if (hasAtkVeh) {
        if (!crewReadiness?.gunner?.char && crewReadiness?.driver?.char && !crewReadiness?.commander?.char) {
          triggerDriverTemporaryDistraction(attacker, 'shooting_driver', 3.0);
        }
        const atkRoad = resolveVehicleRoadSurface(attacker, db.vehicleMap?.roadPreset, db.vehicleMap?.surfaceKey, db.vehicleMap?.terrainZones, db.vehicleMap?.mapSeed || 'sector-01');
        const aRad = (attacker.pos?.facingDeg || 0) * Math.PI / 180;
        shooterMotion = {
          active: (attacker.telemetry?.speedMs || 0) > 0.4 || Boolean(attacker.telemetry?.isDrifting) || Math.abs(attacker.telemetry?.latAccelG || 0) > 0.12,
          isVehicle: true,
          speedMs: attacker.telemetry?.speedMs || 0,
          vx: (attacker.vel?.vxFwdMs || 0) * Math.sin(aRad) + (attacker.vel?.vyRightMs || 0) * Math.cos(aRad),
          vy: (attacker.vel?.vxFwdMs || 0) * Math.cos(aRad) - (attacker.vel?.vyRightMs || 0) * Math.sin(aRad),
          latAccelG: Math.abs(attacker.telemetry?.latAccelG || 0),
          isDrifting: Boolean(attacker.telemetry?.isDrifting),
          surfaceKey: atkRoad?.surfaceKey || db.vehicleMap?.surfaceKey || 'dry_asphalt',
          blownTires: (attacker.modules?.wheels || []).filter((w) => w.blown).length,
          stabilizer: activeMount?.stabilizer || 'none',
          mounted: true,
          opticsPenaltyMoa: Math.max(0, (1 - ((attacker.modules?.optics_fcs ?? 100) / 100)) * 6.0)
        };
        platformDesc = `${attacker.name} (${weapon.name} @ ${Math.round(attacker.telemetry?.speedKmh || 0)} km/h)`;
      } else {
        shooterMotion = { active: false, isVehicle: true, speedMs: 0, vx: 0, vy: 0, stabilizer: '2axis', mounted: true, opticsPenaltyMoa: 0 };
        platformDesc = `Test Mount (${weapon.name})`;
      }
    }

    const tRad = (tgt.pos?.facingDeg || 0) * Math.PI / 180;
    const targetMotion = {
      active: (tgt.telemetry?.speedMs || 0) > 0.4,
      speedMs: tgt.telemetry?.speedMs || 0,
      vx: (tgt.vel?.vxFwdMs || 0) * Math.sin(tRad) + (tgt.vel?.vyRightMs || 0) * Math.cos(tRad),
      vy: (tgt.vel?.vxFwdMs || 0) * Math.cos(tRad) - (tgt.vel?.vyRightMs || 0) * Math.sin(tRad)
    };

    let azimuthDeg = 0;
    if (shooterOriginPos && tgt.pos && (shooterOriginPos.xM !== tgt.pos.xM || shooterOriginPos.yM !== tgt.pos.yM)) {
      azimuthDeg = ((Math.atan2(tgt.pos.xM - shooterOriginPos.xM, tgt.pos.yM - shooterOriginPos.yM) * 180) / Math.PI + 360) % 360;
    }

    const geometry = { rangeM, elevationDeg: 0, azimuthDeg, latitudeDeg: env.latitudeDeg ?? 32 };
    const visibility = evaluateSightlineVisibility({ rangeM, environment: env });
    const shotCount = fireMode === 'custom'
      ? customShots
      : computeBurstShotCount(weapon, fireMode, 1, fireMode === 'auto' ? 1.0 : 0.5);

    const simResult = simulateBurstBallistics({
      shooter: effShooter,
      weapon,
      ammo,
      geometry,
      environment: env,
      shot: { aimTimeSec, d100Roll, clockHour },
      visibility,
      motion: { shooterMotion, targetMotion },
      fireMode,
      shotCount,
      burstWindowSec: fireMode === 'auto' ? 1.0 : 0.5
    });

    const aim = appState.vehAimPoint || { x: 0, y: -55 };
    const shots = Array.isArray(simResult?.shots) ? simResult.shots : [];
    const landedShots = [];
    const modDamageSet = new Map();
    const crewSet = new Map();
    let hitCount = 0;
    let penCount = 0;
    let anyFire = false;
    let anyCookoff = false;

    shots.forEach((sh, i) => {
      const coords = sightMode === 'zeroed' ? sh.zeroedCoords : sh.boreCoords;
      const svgX = Math.round((aim.x + (coords?.xCm || 0)) * 10) / 10;
      const svgY = Math.round((aim.y - (coords?.yCm || 0)) * 10) / 10;
      const svgHit = queryVehicleSvgHit(svg, svgX, svgY);

      if (!svgHit.hit) {
        landedShots.push({ idx: i + 1, svgX, svgY, hit: false, outcome: 'miss', vel: sh.impactVelocity });
        return;
      }

      hitCount++;
      const proj = srcMode === 'combatant'
        ? convertSmallArmHitToVehicleProjectile(ammo, sh.impactVelocity, ammo.bulletType)
        : buildVehicleArmorProjectileFromShot(sourceAmmo, sh.impactVelocity);
      const res = resolveAndApplyVehicleHit({
        vehicle: tgt,
        svgHit,
        projectile: proj,
        extraObliquityDeg: extraObliq,
        combatants: db.combatants || [],
        clockSec: db.clock
      });
      if (res.armorEval.outcome === 'perforated') penCount++;
      if (res.fireStarted) anyFire = true;
      if (res.ammoCookoff) anyCookoff = true;
      (res.moduleDamages || []).forEach((md) => modDamageSet.set(md.label, `${md.label} → ${md.remainingPct}%`));
      (res.crewResults || []).forEach((cr) => crewSet.set(cr.combatantId, `${cr.combatantName} (${cr.role}): ${cr.outcome}`));
      landedShots.push({
        idx: i + 1,
        svgX,
        svgY,
        hit: true,
        outcome: res.armorEval.outcome,
        zone: res.armorZone.name,
        mat: res.armorZone.material,
        thick: res.armorZone.thicknessMm,
        obliq: res.combinedObliquityDeg,
        penMm: res.armorEval.penAtRangeMm,
        armorMm: res.armorEval.armorRhaeMm,
        vel: sh.impactVelocity
      });
    });

    appState.vehLastShots = landedShots;

    if (outEl) {
      const first = shots[0];
      const disp = first?.dispersion?.shooter || {};
      const totMoa = first?.dispersion?.totalMoa?.radialMoa || 0;
      const firstHit = landedShots.find((x) => x.hit) || landedShots[0];
      const modTxt = modDamageSet.size ? Array.from(modDamageSet.values()).join(', ') : 'No internals damaged';
      const crewTxt = crewSet.size ? Array.from(crewSet.values()).join('; ') : 'No crew struck';
      const summaryLine = hitCount === 0
        ? `MISS (${shots.length} rd${shots.length > 1 ? 's' : ''} off-silhouette • Last: ${(firstHit?.svgX ?? 0).toFixed(0)}/${(firstHit?.svgY ?? 0).toFixed(0)} cm)`
        : `${hitCount}/${shots.length} HIT (${penCount} PERFORATED) • ${firstHit.zone} (${firstHit.thick}mm ${firstHit.mat}, ${firstHit.obliq}° eff) → ${firstHit.outcome.toUpperCase()} (${firstHit.penMm} vs ${firstHit.armorMm}mm RHAe)`;

      outEl.textContent =
        `${platformDesc} → ${tgt.name} @ ${rangeM}m\n` +
        `Ballistics: ${Math.round(first?.impactVelocity || 0)} m/s • TOF ${(first?.timeOfFlight || 0).toFixed(2)}s • Wind ${(first?.windageDriftCm || 0).toFixed(1)}cm • Roll d100=${disp.d100Roll ?? '?'} @ ${disp.clockLabel || 'Auto'}\n` +
        `Dispersion 1σ: ${disp.totalSigmaMoa?.toFixed(1) ?? '0.0'} MOA (Veh Motion +${(disp.moveSigmaMoa || 0).toFixed(1)}, Lead +${(disp.targetLeadSigmaMoa || 0).toFixed(1)}, Shot Δ ${totMoa.toFixed(1)} MOA)\n` +
        `${summaryLine}\nModules: ${modTxt}\nCrew: ${crewTxt}` +
        (anyFire ? '\n🔥 VEHICLE FIRE IGNITED!' : '') +
        (anyCookoff ? '\n💥 CATASTROPHIC AMMO COOK-OFF!' : '');
    }

    persistAndRefresh();
    refreshVehiclesView();
  });

  // Edit Custom Vehicle Modal (Engine & Dyno, Bolt-Ons, Blueprint, Drivetrain, Tires & Chassis)
  const closeVed = () => document.getElementById('vehicle-editor-modal')?.classList.add('hidden');
  document.getElementById('btn-veh-edit')?.addEventListener('click', () => {
    const v = getActiveVehicle();
    if (!v) return;
    populateVehicleEditorModal(v);
    document.getElementById('vehicle-editor-modal')?.classList.remove('hidden');
  });
  document.getElementById('btn-close-ved')?.addEventListener('click', closeVed);
  document.getElementById('btn-ved-cancel')?.addEventListener('click', closeVed);

  document.querySelectorAll('.ved-tabs .ved-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      setVehicleEditorTab(btn.dataset.vedTab || 'engine');
    });
  });

  const enablePhysAndDyno = () => {
    const chk = document.getElementById('ved-pt-enabled');
    if (chk && !chk.checked) chk.checked = true;
    renderVehicleDynoPreview(db.environment);
  };

  // Displacement <-> Bore/Stroke bidirectional coupling + aspiration/cam/fuel presets
  const syncBoreStrokeFromDisp = () => {
    const cfg = document.getElementById('ved-pt-config')?.value || 'i4';
    const disp = Number(document.getElementById('ved-pt-disp')?.value) || 2.0;
    const geom = computeBoreStrokeFromDisplacement(disp, cfg);
    const bEl = document.getElementById('ved-pt-bore');
    const sEl = document.getElementById('ved-pt-stroke');
    if (bEl && geom.boreMm > 0) bEl.value = geom.boreMm;
    if (sEl && geom.strokeMm > 0) sEl.value = geom.strokeMm;
    enablePhysAndDyno();
  };
  document.getElementById('ved-pt-config')?.addEventListener('change', syncBoreStrokeFromDisp);
  document.getElementById('ved-pt-disp')?.addEventListener('input', syncBoreStrokeFromDisp);

  const syncDispFromBoreStroke = () => {
    const cfg = ENGINE_CONFIGS[document.getElementById('ved-pt-config')?.value] || ENGINE_CONFIGS.i4;
    const bore = Number(document.getElementById('ved-pt-bore')?.value) || 86;
    const stroke = Number(document.getElementById('ved-pt-stroke')?.value) || 86;
    const dEl = document.getElementById('ved-pt-disp');
    if (dEl && cfg.cylinders > 0) {
      dEl.value = computeDisplacementFromBoreStroke(bore, stroke, cfg.cylinders);
    }
    enablePhysAndDyno();
  };
  document.getElementById('ved-pt-bore')?.addEventListener('input', syncDispFromBoreStroke);
  document.getElementById('ved-pt-stroke')?.addEventListener('input', syncDispFromBoreStroke);

  document.getElementById('ved-pt-asp')?.addEventListener('change', (e) => {
    const asp = ASPIRATION_PRESETS[e.target.value];
    if (asp) {
      const bEl = document.getElementById('ved-pt-boost');
      const arEl = document.getElementById('ved-pt-ar');
      const spEl = document.getElementById('ved-pt-spool');
      if (bEl) bEl.value = asp.targetPsi;
      if (arEl) arEl.value = asp.turboAr;
      if (spEl) spEl.value = asp.spoolRpm;
    }
    enablePhysAndDyno();
  });

  document.getElementById('ved-pt-fuel')?.addEventListener('change', (e) => {
    const f = ENGINE_FUEL_SPECS[e.target.value];
    if (f) {
      const octEl = document.getElementById('ved-pt-octane');
      const afrEl = document.getElementById('ved-pt-afr');
      const crEl = document.getElementById('ved-pt-cr');
      if (octEl) octEl.value = f.defaultOctane;
      if (afrEl) afrEl.value = f.stoichAfr;
      if (crEl && e.target.value === 'diesel' && Number(crEl.value) < 14) crEl.value = 17.5;
      else if (crEl && e.target.value !== 'diesel' && Number(crEl.value) > 14) crEl.value = 10.5;
    }
    enablePhysAndDyno();
  });

  document.getElementById('ved-pt-cam')?.addEventListener('change', (e) => {
    const cam = CAM_MODS[e.target.value];
    const cdEl = document.getElementById('ved-pt-camdur');
    if (cam && cdEl) cdEl.value = cam.durationDeg;
    enablePhysAndDyno();
  });

  [
    'ved-pt-cr', 'ved-pt-intake', 'ved-pt-exhaust', 'ved-pt-intercooler', 'ved-pt-internals',
    'ved-pt-ecu', 'ved-pt-cooling', 'ved-pt-flywheel', 'ved-pt-n2o', 'ved-pt-valves',
    'ved-pt-vvt', 'ved-pt-camdur', 'ved-pt-boost', 'ved-pt-ar', 'ved-pt-spool',
    'ved-pt-octane', 'ved-pt-afr', 'ved-pt-spark'
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener(el.tagName === 'INPUT' && el.type === 'number' ? 'input' : 'change', enablePhysAndDyno);
  });

  [
    'ved-pt-enabled', 'ved-pt-clutch', 'ved-pt-diff', 'ved-pt-lowrange', 'ved-pt-tires',
    'ved-pt-brakes', 'ved-pt-susp', 'ved-pt-weight', 'ved-pt-rollcage', 'ved-pt-bullbar',
    'ved-pt-cabinarmor', 'ved-drive-type', 'ved-trans-type', 'ved-trans-final',
    'ved-trans-ratios', 'ved-trans-rev', 'ved-mass', 'ved-drag', 'ved-wheel-r',
    'ved-brake-g', 'ved-len', 'ved-wid', 'ved-cg', 'ved-steer', 'ved-abs', 'ved-esc',
    'ved-runflat', 'ved-era', 'ved-eng-label', 'ved-eng-fuel', 'ved-eng-torque',
    'ved-eng-trpm', 'ved-eng-power', 'ved-eng-prpm', 'ved-eng-idle', 'ved-eng-stall',
    'ved-eng-redline'
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('change', () => renderVehicleDynoPreview(db.environment));
    if (el.tagName === 'INPUT' && el.type === 'number') {
      el.addEventListener('input', () => renderVehicleDynoPreview(db.environment));
    }
  });

  document.getElementById('ved-svg-class')?.addEventListener('change', (e) => {
    const badge = document.getElementById('ved-sil-badge');
    const txt = e.target.options[e.target.selectedIndex]?.textContent;
    if (badge && txt) badge.textContent = txt;
  });

  document.getElementById('btn-ved-load-arch')?.addEventListener('click', () => {
    const v = getActiveVehicle();
    const archKey = document.getElementById('ved-arch')?.value;
    const base = getVehicleArchetype(archKey);
    if (v && base) populateVehicleEditorModal(v, base);
  });

  document.getElementById('btn-ved-reset-preset')?.addEventListener('click', () => {
    const v = getActiveVehicle();
    if (!v) return;
    v.customSpec = null;
    const base = getVehicleArchetype(v.archetypeKey);
    populateVehicleEditorModal(v, base);
    const idx = db.vehicles.findIndex((x) => x.id === v.id);
    if (idx >= 0) db.vehicles[idx] = normalizeVehicleState(v);
    saveDatabase(db);
    refreshVehiclesView();
  });

  document.getElementById('btn-ved-save')?.addEventListener('click', () => {
    const v = getActiveVehicle();
    if (!v) return;
    v.name = (document.getElementById('ved-name')?.value || v.name).trim() || v.name;
    v.faction = document.getElementById('ved-faction')?.value || v.faction;
    v.archetypeKey = document.getElementById('ved-arch')?.value || v.archetypeKey;
    v.customSpec = readVehicleEditorDraftSpec();
    const idx = db.vehicles.findIndex((x) => x.id === v.id);
    if (idx >= 0) {
      const next = normalizeVehicleState(v);
      const spec = getEffectiveVehicleSpec(next);
      next.drivetrain.rpm = Math.max(next.drivetrain.engineStalled ? 0 : spec.engine.idleRpm, Math.min(spec.engine.redlineRpm, next.drivetrain.rpm));
      db.vehicles[idx] = next;
    }
    saveDatabase(db);
    closeVed();
    refreshVehiclesView();
  });

  // Gemini AI Vehicle Spawn
  document.getElementById('btn-veh-ai-spawn')?.addEventListener('click', async () => {
    const query = (document.getElementById('veh-ai-query')?.value || '').trim();
    const statusEl = document.getElementById('veh-ai-status');
    const cfg = loadAiConfig();
    if (!query || !cfg.apiKey) {
      if (statusEl) statusEl.textContent = !cfg.apiKey ? 'Configure Gemini API key in Data Manager first.' : 'Enter a vehicle description.';
      return;
    }
    if (statusEl) statusEl.textContent = 'Querying Gemini...';
    try {
      const { unit, notes } = await queryGeminiForVehicleUnit({ apiKey: cfg.apiKey, model: cfg.model, query });
      const active = getActiveVehicle();
      const spawnY = active ? active.pos.yM - 25 : 0;
      const lane = (db.vehicles.length % 2 === 0) ? 2.2 : -2.2;
      const roadPose = placePoseOnRoad(db.vehicleMap?.roadPreset || 'highway_sweep', spawnY, lane, db.vehicleMap?.mapSeed || 'sector-01');
      const v = normalizeVehicleState({
        id: `veh_ai_${Date.now().toString(36).slice(-4)}`,
        name: unit.name,
        archetypeKey: unit.archetypeKey,
        faction: unit.faction,
        driverSkill: unit.driverSkill,
        pos: roadPose
      }, db.vehicles.length);
      if (unit.weaponId && unit.weaponId !== 'none' && VEHICLE_WEAPONS[unit.weaponId]) {
        const w = VEHICLE_WEAPONS[unit.weaponId];
        v.mounts.unshift({
          id: `mnt_ai_${Date.now().toString(36).slice(-3)}`,
          slot: 'ai_mount',
          label: w.label,
          weaponId: w.key,
          ammoKey: w.defaultAmmo,
          stabilizer: '2axis',
          traverseRateDegS: 45,
          poweredTraverse: true,
          autoloader: w.rpm > 60,
          baseReloadSec: w.rpm > 60 ? 0.3 : 7.0,
          reloadRemainingSec: 0,
          gunAzimuthDeg: 0,
          targetAzimuthDeg: 0,
          roundsReady: 30
        });
      }
      db.vehicles.push(v);
      db.vehicleMap.selectedVehicleId = v.id;
      saveDatabase(db);
      if (statusEl) statusEl.textContent = `Spawned ${v.name}${notes ? ' — ' + notes : ''}`;
      refreshVehiclesView();
    } catch (err) {
      if (statusEl) statusEl.textContent = `AI error: ${err.message}`;
    }
  });

  // Gemini AI Vehicle Chase Map Scene Generator
  const syncVehMapAiBar = () => {
    const cfg = loadAiConfig();
    const open = Boolean(appState.vehAiOpen);
    document.getElementById('btn-veh-tool-ai')?.classList.toggle('active', open);
    document.getElementById('veh-map-ai-bar')?.classList.toggle('hidden', !open);
    const keyBtn = document.getElementById('btn-veh-map-ai-key-toggle');
    if (keyBtn) keyBtn.textContent = cfg.apiKey ? 'Key ✓' : 'Set Key';
    const showKeyWrap = Boolean(appState.vehAiKeyEdit || (open && !cfg.apiKey));
    document.getElementById('veh-map-ai-key-wrap')?.classList.toggle('hidden', !showKeyWrap);
  };
  syncVehMapAiBar();
  document.getElementById('btn-veh-tool-ai')?.addEventListener('click', () => {
    appState.vehAiOpen = !appState.vehAiOpen;
    syncVehMapAiBar();
    if (appState.vehAiOpen) document.getElementById('veh-map-ai-query')?.focus();
  });
  document.getElementById('btn-veh-map-ai-key-toggle')?.addEventListener('click', () => {
    appState.vehAiKeyEdit = !appState.vehAiKeyEdit;
    const inp = document.getElementById('veh-map-ai-key-input');
    if (inp && appState.vehAiKeyEdit) inp.value = loadAiConfig().apiKey || '';
    syncVehMapAiBar();
  });
  document.getElementById('btn-veh-map-ai-key-save')?.addEventListener('click', () => {
    const raw = (document.getElementById('veh-map-ai-key-input')?.value || '').trim();
    saveAiConfig({ apiKey: raw });
    appState.vehAiKeyEdit = false;
    syncVehMapAiBar();
    const statusEl = document.getElementById('veh-map-ai-status');
    if (statusEl) statusEl.textContent = raw ? 'API key saved.' : 'API key cleared.';
  });
  const runVehMapAiGenerate = async () => {
    const queryEl = document.getElementById('veh-map-ai-query');
    const statusEl = document.getElementById('veh-map-ai-status');
    const genBtn = document.getElementById('btn-veh-map-ai-generate');
    const query = (queryEl?.value || '').trim();
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      appState.vehAiKeyEdit = true;
      syncVehMapAiBar();
      if (statusEl) statusEl.textContent = 'Enter & Save a Gemini API key first (shared with Data Manager).';
      return;
    }
    if (!query) {
      if (statusEl) statusEl.textContent = 'Describe a chase scene first.';
      return;
    }
    if (genBtn) genBtn.disabled = true;
    if (statusEl) statusEl.textContent = 'Generating chase map via Gemini...';
    try {
      const vm = db.vehicleMap || {};
      const active = getActiveVehicle();
      const centerYM = active?.pos?.yM ?? vm.viewCenterY ?? 0;
      const prevRoad = vm.roadPreset || 'highway_sweep';
      const res = await queryGeminiForVehicleMap({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query,
        centerYM,
        roadKey: prevRoad
      });
      const replace = document.getElementById('veh-map-ai-replace')?.checked !== false;
      const applyRoad = document.getElementById('veh-map-ai-apply-road')?.checked !== false;
      if (applyRoad) {
        db.vehicleMap.roadPreset = res.roadPreset;
        db.vehicleMap.surfaceKey = res.surfaceKey;
        db.vehicleMap.trafficConfig = res.trafficConfig;
        db.vehicleMap.traffic = res.traffic;
        if (replace && res.roadPreset !== prevRoad && db.vehicleMap.followRoad !== false) {
          (db.vehicles || []).forEach((v) => {
            const curSeed = db.vehicleMap.mapSeed || 'sector-01';
            const oldCenter = placePoseOnRoad(prevRoad, v.pos.yM, 0, curSeed);
            const relLat = Math.max(-5.5, Math.min(5.5, (v.pos.xM - oldCenter.xM)));
            const newPose = placePoseOnRoad(res.roadPreset, v.pos.yM, relLat, curSeed);
            const speed = Math.hypot(v.vel?.vxMs || 0, v.vel?.vyMs || 0);
            v.pos.xM = newPose.xM;
            v.pos.yM = newPose.yM;
            v.pos.facingDeg = newPose.facingDeg;
            setVehicleInstantSpeed(v, speed);
          });
        }
      }
      if (replace) {
        db.vehicleMap.obstacles = res.obstacles;
        db.vehicleMap.terrainZones = res.terrainZones;
        db.vehicleMap.objects = res.objects;
        db.vehicleMap.selectedObstacleId = null;
        db.vehicleMap.selectedTerrainId = null;
        db.vehicleMap.selectedObjectId = null;
        db.vehicleMap.selectedTrafficId = null;
      } else {
        db.vehicleMap.obstacles = [...(db.vehicleMap.obstacles || []), ...res.obstacles];
        db.vehicleMap.terrainZones = [...(db.vehicleMap.terrainZones || []), ...res.terrainZones];
        db.vehicleMap.objects = [...(db.vehicleMap.objects || []), ...res.objects];
      }
      saveDatabase(db);
      refreshVehiclesView();
      if (statusEl) {
        const trfCount = applyRoad ? res.traffic.length : (db.vehicleMap.traffic || []).length;
        statusEl.textContent = `${res.sceneName}: ${res.obstacles.length} barriers, ${res.terrainZones.length} patches, ${res.objects.length} objects, ${trfCount} traffic.`;
      }
    } catch (err) {
      if (statusEl) statusEl.textContent = `AI error: ${err.message}`;
    } finally {
      if (genBtn) genBtn.disabled = false;
    }
  };
  document.getElementById('btn-veh-map-ai-generate')?.addEventListener('click', runVehMapAiGenerate);
  document.getElementById('veh-map-ai-query')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runVehMapAiGenerate();
    }
  });
}

Object.assign(appHooks, { refreshVehiclesView, refreshVehicleDropdowns: refreshVehicleArchetypeSelects });
