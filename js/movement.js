import { getSpeciesSpec, normalizePostureForSpecies } from './species.js';
import { computeEffectiveCapabilities, applyCombatantExertion } from './medical.js';
import { evaluateTerrainAtPoint } from './terrain.js';
import { evaluateMapObjectsAtPoint } from './map-objects.js';
import { isObstacleBlockingAtT, getEffectiveObstacleParams } from './cover-damage.js';

export const MOVE_PACE_PRESETS = {
  walk: { key: 'walk', label: 'Walk (Steady)', shortLabel: 'Walk' },
  tactical: { key: 'tactical', label: 'Tactical Jog', shortLabel: 'Tact' },
  sprint: { key: 'sprint', label: 'Sprint (Max Speed)', shortLabel: 'Sprint' }
};

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function segmentCrossesObstacle(x1, y1, x2, y2, obs) {
  const rdx = x2 - x1;
  const rdy = y2 - y1;
  const wdx = obs.x2M - obs.x1M;
  const wdy = obs.y2M - obs.y1M;
  const denom = rdx * wdy - rdy * wdx;
  if (Math.abs(denom) < 1e-8) return null;
  const qpx = obs.x1M - x1;
  const qpy = obs.y1M - y1;
  const u = (qpx * wdy - qpy * wdx) / denom;
  const v = (qpx * rdy - qpy * rdx) / denom;
  if (u >= 0 && u <= 1 && v >= 0 && v <= 1 && isObstacleBlockingAtT(obs, v)) {
    return u;
  }
  return null;
}

/**
 * Normalize a combatant's locomotion/posture queue entries.
 */
export function normalizeMoveQueue(rawQueue) {
  if (!Array.isArray(rawQueue)) return [];
  return rawQueue
    .filter((item) => item && typeof item === 'object')
    .map((item, idx) => {
      const type = ['waypoint', 'posture', 'turn'].includes(item.type) ? item.type : 'waypoint';
      const base = {
        id: item.id || ('mov_' + (idx + 1) + '_' + Math.random().toString(36).slice(2, 6)),
        type,
        label: String(item.label || (type === 'posture' ? 'Change Posture' : type === 'turn' ? 'Turn' : 'Move'))
      };
      if (type === 'waypoint') {
        const pace = MOVE_PACE_PRESETS[item.pace] ? item.pace : 'tactical';
        const tx = Number.isFinite(item.targetX) ? item.targetX : 0;
        const ty = Number.isFinite(item.targetY) ? item.targetY : 0;
        return Object.assign(base, {
          pace,
          targetX: tx,
          targetY: ty,
          totalDistM: Number.isFinite(item.totalDistM) && item.totalDistM >= 0 ? item.totalDistM : null,
          coveredM: Number.isFinite(item.coveredM) && item.coveredM >= 0 ? item.coveredM : 0,
          autoFace: item.autoFace !== false
        });
      }
      if (type === 'posture') {
        return Object.assign(base, {
          targetPosture: item.targetPosture || 'Crouched',
          duration: Number.isFinite(item.duration) && item.duration > 0 ? item.duration : 0.9,
          elapsed: Number.isFinite(item.elapsed) && item.elapsed >= 0 ? item.elapsed : 0
        });
      }
      return Object.assign(base, {
        targetFacingDeg: Number.isFinite(item.targetFacingDeg) ? ((item.targetFacingDeg % 360) + 360) % 360 : 0,
        duration: Number.isFinite(item.duration) && item.duration > 0 ? item.duration : 0.4,
        elapsed: Number.isFinite(item.elapsed) && item.elapsed >= 0 ? item.elapsed : 0
      });
    });
}

/**
 * Inspect the painted terrain surface directly beneath a combatant.
 */
export function getCombatantTerrainProfile(combatant, dbOrTerrain = null) {
  if (!combatant?.pos) return null;
  const terrainList = Array.isArray(dbOrTerrain)
    ? dbOrTerrain
    : (Array.isArray(dbOrTerrain?.map?.terrainFeatures) ? dbOrTerrain.map.terrainFeatures : null);
  if (!terrainList || terrainList.length === 0) return null;
  return evaluateTerrainAtPoint(terrainList, combatant.pos.xM, combatant.pos.yM);
}

export function getCombatantActiveMount(combatant, db = null) {
  if (!combatant?.mountId || !Array.isArray(db?.combatants)) return null;
  const m = db.combatants.find((c) => c.id === combatant.mountId);
  if (!m || m.id === combatant.id) return null;
  if (m.medical?.consciousness && m.medical.consciousness !== 'conscious') return null;
  if (m.medical?.legsDisabled || m.medical?.paralyzed || m.posture === 'Prone') return null;
  return m;
}

/**
 * Synchronize mounted riders to their active mount position/facing and handle unhorsing if rider or mount falls.
 */
export function syncMountedRiders(db) {
  const events = [];
  if (!Array.isArray(db?.combatants)) return events;
  db.combatants.forEach((rider) => {
    if (!rider.mountId) return;
    const mount = db.combatants.find((c) => c.id === rider.mountId);
    if (!mount || mount.id === rider.id) {
      rider.mountId = null;
      return;
    }
    const mountDown = (mount.medical?.consciousness && mount.medical.consciousness !== 'conscious') ||
      mount.medical?.legsDisabled || mount.medical?.paralyzed || mount.posture === 'Prone';
    const riderDown = (rider.medical?.consciousness && rider.medical.consciousness !== 'conscious') ||
      rider.medical?.legsDisabled || rider.medical?.paralyzed || rider.posture === 'Prone';

    if (mountDown || riderDown) {
      rider.mountId = null;
      if (rider.medical?.consciousness !== 'dead') {
        rider.posture = 'Prone';
        rider.aimState = null;
      }
      events.push({
        charId: rider.id,
        charName: rider.name,
        track: 'move',
        kind: 'unhorsed',
        label: `Unhorsed from ${mount.name}`,
        detail: mountDown ? `${mount.name} went down — dropped Prone` : `${rider.name} fell from saddle`
      });
      return;
    }

    if (mount.pos && rider.pos) {
      rider.pos.xM = mount.pos.xM;
      rider.pos.yM = mount.pos.yM;
      rider.pos.facingDeg = mount.pos.facingDeg;
    }
  });
  return events;
}

/**
 * Compute live translational speed (m/s) for a combatant given species, posture,
 * pace, agility, strength-vs-encumbrance, medical mobility capabilities, and terrain.
 */
export function computeCombatantMoveSpeedMs(combatant, pace = 'tactical', capsOrDb = null, terrainFeatures = null, mapObjects = null) {
  if (!combatant) return 0;
  const activeMount = capsOrDb?.combatants ? getCombatantActiveMount(combatant, capsOrDb) : null;
  if (activeMount) {
    return computeCombatantMoveSpeedMs(activeMount, pace, null, terrainFeatures || capsOrDb?.map?.terrainFeatures, mapObjects || capsOrDb?.map?.objects);
  }
  const caps = capsOrDb && capsOrDb.speedByDomain
    ? capsOrDb
    : computeEffectiveCapabilities(combatant, capsOrDb);
  if (!caps.canAct || !caps.canMove) return 0;

  const spSpec = getSpeciesSpec(combatant);
  const posture = normalizePostureForSpecies(spSpec.key, combatant.posture);
  const paceMap = spSpec.moveSpeedsMs || { walk: 1.45, tactical: 2.85, sprint: 5.80 };
  const effectivePace = pace === 'sprint' && caps.sprintThrottled ? 'tactical' : pace;
  const basePaceMs = paceMap[effectivePace] ?? paceMap.tactical ?? 2.85;
  const postureMult = spSpec.postureSpeedMult?.[posture] ?? 1.0;
  const moveDomainMult = caps.speedByDomain?.movement ?? caps.actionSpeedMult ?? 1.0;
  const moveLimbMult = Number.isFinite(caps.moveLimbSpeedMult) ? caps.moveLimbSpeedMult : 1.0;
  const fatigueMoveMult = caps.fatigue?.moveSpeedMult ?? 1.0;
  const ter = getCombatantTerrainProfile(combatant, terrainFeatures || capsOrDb);
  const objList = Array.isArray(mapObjects) ? mapObjects : (Array.isArray(capsOrDb?.map?.objects) ? capsOrDb.map.objects : null);
  const objProf = objList && combatant.pos ? evaluateMapObjectsAtPoint(objList, combatant.pos.xM, combatant.pos.yM) : null;
  const terrainMult = (ter && Number.isFinite(ter.moveMult) ? ter.moveMult : 1.0) * (objProf?.moveMult ?? 1.0);

  return Math.round(clamp(basePaceMs * postureMult * moveDomainMult * moveLimbMult * fatigueMoveMult * terrainMult, 0, 22) * 100) / 100;
}

/**
 * Determine if the primary combat action queue is paused by current sprint movement.
 */
export function isActionPausedByMovement(action, moveItem) {
  if (!action || !moveItem) return false;
  if (moveItem.type !== 'waypoint' || moveItem.pace !== 'sprint') return false;
  if (action.treatmentKey || action.extinguishTargetId) return true;
  const lbl = String(action.label || '').toLowerCase();
  if (/^aim\b/.test(lbl)) return true;
  return false;
}

/**
 * Determine if movement is paused while executing stationary medical/extinguish care.
 */
export function isMovementPausedByAction(moveItem, action) {
  if (!moveItem || !action) return false;
  if (action.meleeReaction) return true;
  if (moveItem.type !== 'waypoint') return false;
  return Boolean(action.treatmentKey || action.extinguishTargetId);
}

/**
 * Estimate live remaining wall-clock time (s) for the front item in `moveQueue`.
 */
export function getCombatantMoveRemainingSec(combatant, caps, moveItem = null, terrainFeatures = null) {
  const item = moveItem || combatant?.moveQueue?.at(0) || null;
  if (!item || !caps || !caps.canAct) return null;
  const firstAct = combatant?.actionQueue?.at(0) || null;
  if (isMovementPausedByAction(item, firstAct)) return null;

  if (item.type === 'waypoint') {
    if (!caps.canMove) return null;
    const speedMs = computeCombatantMoveSpeedMs(combatant, item.pace, caps, terrainFeatures);
    if (speedMs <= 0.01) return null;
    const pos = combatant.pos || { xM: 0, yM: 0 };
    const remDist = Math.hypot((item.targetX ?? pos.xM) - pos.xM, (item.targetY ?? pos.yM) - pos.yM);
    return remDist / speedMs;
  }

  const domSpd = Math.max(0.2, caps.speedByDomain?.movement ?? caps.actionSpeedMult ?? 1.0);
  return Math.max(0, (item.duration || 0.5) - (item.elapsed || 0)) / domSpd;
}

/**
 * Resolve active world-space motion vector & pace for firearms dispersion, lead uncertainty, and melee.
 */
export function getCombatantMotionState(combatant, db = null) {
  const activeMount = db?.combatants ? getCombatantActiveMount(combatant, db) : null;
  if (activeMount) {
    const mState = getCombatantMotionState(activeMount, db);
    return Object.assign({}, mState, { isMounted: true, mountName: activeMount.name });
  }
  const caps = computeEffectiveCapabilities(combatant, db);
  const posture = combatant?.posture || 'Standing';
  const moveItem = combatant?.moveQueue?.at(0) || null;
  const firstAct = combatant?.actionQueue?.at(0) || null;

  if (
    !combatant ||
    !moveItem ||
    moveItem.type !== 'waypoint' ||
    !caps.canMove ||
    (combatant.decision && (combatant.decision.elapsed || 0) < (combatant.decision.duration || 0)) ||
    isMovementPausedByAction(moveItem, firstAct)
  ) {
    return {
      active: false,
      pace: 'none',
      speedMs: 0,
      vx: 0,
      vy: 0,
      posture,
      agility: caps.effectiveAgility
    };
  }

  const pos = combatant.pos || { xM: 0, yM: 0 };
  const dx = (moveItem.targetX ?? pos.xM) - pos.xM;
  const dy = (moveItem.targetY ?? pos.yM) - pos.yM;
  const dist = Math.hypot(dx, dy);
  const speedMs = computeCombatantMoveSpeedMs(combatant, moveItem.pace, caps, db?.map?.terrainFeatures);
  if (dist < 0.01 || speedMs <= 0.01) {
    return {
      active: false,
      pace: 'none',
      speedMs: 0,
      vx: 0,
      vy: 0,
      posture,
      agility: caps.effectiveAgility
    };
  }

  const effectivePace = (moveItem.pace || 'tactical') === 'sprint' && caps.sprintThrottled
    ? 'tactical'
    : (moveItem.pace || 'tactical');
  return {
    active: true,
    pace: effectivePace,
    sprintThrottled: Boolean(moveItem.pace === 'sprint' && caps.sprintThrottled),
    speedMs,
    vx: (dx / dist) * speedMs,
    vy: (dy / dist) * speedMs,
    targetX: moveItem.targetX,
    targetY: moveItem.targetY,
    posture,
    agility: caps.effectiveAgility
  };
}

/**
 * Advance a combatant's `moveQueue` concurrently on the Encounter Clock.
 * Stops cleanly at high-height walls (`heightTier === 'high'`).
 */
export function stepCombatantMovement(combatant, deltaSeconds, db = null) {
  if (!combatant || deltaSeconds <= 0) return { moved: false, postureChanged: false, completedMoves: [] };
  if (!Array.isArray(combatant.moveQueue) || combatant.moveQueue.length === 0) {
    return { moved: false, postureChanged: false, completedMoves: [] };
  }
  const caps = computeEffectiveCapabilities(combatant, db);
  if (!caps.canAct) return { moved: false, postureChanged: false, completedMoves: [] };

  const obstacles = Array.isArray(db?.map?.obstacles) ? db.map.obstacles : [];
  const terrainFeatures = Array.isArray(db?.map?.terrainFeatures) ? db.map.terrainFeatures : [];
  const mapObjects = Array.isArray(db?.map?.objects) ? db.map.objects : [];
  let moved = false;
  let postureChanged = false;
  const completedMoves = [];
  let timeLeft = deltaSeconds;

  while (timeLeft > 0.0001 && combatant.moveQueue.length > 0) {
    const item = combatant.moveQueue.at(0);
    const firstAct = combatant.actionQueue?.at(0) || null;
    if (isMovementPausedByAction(item, firstAct)) break;

    if (item.type === 'waypoint') {
      if (!caps.canMove) break;
      const activeMount = getCombatantActiveMount(combatant, db);
      const speedMs = activeMount
        ? computeCombatantMoveSpeedMs(activeMount, item.pace, null, terrainFeatures, mapObjects)
        : computeCombatantMoveSpeedMs(combatant, item.pace, caps, terrainFeatures, mapObjects);
      if (speedMs <= 0.01) break;

      if (!combatant.pos) combatant.pos = { xM: 0, yM: 0, facingDeg: 0 };
      const mover = activeMount || combatant;
      if (!mover.pos) mover.pos = Object.assign({}, combatant.pos);
      const dx = item.targetX - mover.pos.xM;
      const dy = item.targetY - mover.pos.yM;
      const remDist = Math.hypot(dx, dy);
      if (!Number.isFinite(item.totalDistM) || item.totalDistM <= 0) {
        item.totalDistM = Math.max(0.01, remDist);
      }

      if (remDist <= 0.025) {
        mover.pos.xM = Math.round(item.targetX * 100) / 100;
        mover.pos.yM = Math.round(item.targetY * 100) / 100;
        combatant.pos.xM = mover.pos.xM;
        combatant.pos.yM = mover.pos.yM;
        combatant.moveQueue.shift();
        completedMoves.push({
          type: 'waypoint',
          label: item.label || `Move → (${combatant.pos.xM.toFixed(1)}, ${combatant.pos.yM.toFixed(1)})`,
          detail: (activeMount ? `Mounted (${activeMount.name}) → ` : 'Arrived ') + `(${combatant.pos.xM.toFixed(1)}, ${combatant.pos.yM.toFixed(1)})`
        });
        moved = true;
        continue;
      }

      // Sub-step through terrain zones so speed shifts smoothly when entering/exiting mud, brush, or roads
      const chunkTime = (terrainFeatures.length > 0 || mapObjects.length > 0) ? Math.min(timeLeft, 0.20) : timeLeft;
      const maxStep = speedMs * chunkTime;
      const stepDist = Math.min(remDist, maxStep);
      const ux = dx / remDist;
      const uy = dy / remDist;
      let nx = mover.pos.xM + ux * stepDist;
      let ny = mover.pos.yM + uy * stepDist;

      // High walls block translational movement unless breached open / passed through a breach gap
      let earliestU = null;
      obstacles.forEach((obs) => {
        if (getEffectiveObstacleParams(obs).effHeightTier !== 'high') return;
        const u = segmentCrossesObstacle(mover.pos.xM, mover.pos.yM, nx, ny, obs);
        if (u !== null && (earliestU === null || u < earliestU)) {
          earliestU = u;
        }
      });

      if (earliestU !== null) {
        const safeU = Math.max(0, earliestU - 0.05);
        mover.pos.xM = Math.round((mover.pos.xM + (nx - mover.pos.xM) * safeU) * 100) / 100;
        mover.pos.yM = Math.round((mover.pos.yM + (ny - mover.pos.yM) * safeU) * 100) / 100;
        if (item.autoFace !== false) {
          mover.pos.facingDeg = Math.round(((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360);
        }
        combatant.pos.xM = mover.pos.xM;
        combatant.pos.yM = mover.pos.yM;
        combatant.pos.facingDeg = mover.pos.facingDeg;
        combatant.moveQueue.shift();
        completedMoves.push({
          type: 'waypoint_blocked',
          label: item.label || 'Move',
          detail: `Halted at high cover (${combatant.pos.xM.toFixed(1)}, ${combatant.pos.yM.toFixed(1)})`
        });
        moved = true;
        break;
      }

      mover.pos.xM = Math.round(nx * 1000) / 1000;
      mover.pos.yM = Math.round(ny * 1000) / 1000;
      item.coveredM = Math.round(((item.coveredM || 0) + stepDist) * 100) / 100;
      if (item.autoFace !== false) {
        mover.pos.facingDeg = Math.round(((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360);
      }
      combatant.pos.xM = mover.pos.xM;
      combatant.pos.yM = mover.pos.yM;
      combatant.pos.facingDeg = mover.pos.facingDeg;
      moved = true;

      const timeUsed = stepDist / speedMs;
      if (stepDist >= remDist - 0.005) {
        mover.pos.xM = Math.round(item.targetX * 100) / 100;
        mover.pos.yM = Math.round(item.targetY * 100) / 100;
        combatant.pos.xM = mover.pos.xM;
        combatant.pos.yM = mover.pos.yM;
        combatant.moveQueue.shift();
        completedMoves.push({
          type: 'waypoint',
          label: item.label || `Move → (${combatant.pos.xM.toFixed(1)}, ${combatant.pos.yM.toFixed(1)})`,
          detail: (activeMount ? `Mounted (${activeMount.name}) → ` : 'Arrived ') + `(${combatant.pos.xM.toFixed(1)}, ${combatant.pos.yM.toFixed(1)})`
        });
        timeLeft = Math.max(0, timeLeft - timeUsed);
      } else {
        timeLeft = Math.max(0, timeLeft - timeUsed);
      }
    } else if (item.type === 'posture') {
      const domSpd = Math.max(0.25, caps.speedByDomain?.movement ?? 1.0);
      const remReal = Math.max(0, item.duration - item.elapsed) / domSpd;
      if (timeLeft >= remReal - 0.0001) {
        timeLeft -= remReal;
        combatant.moveQueue.shift();
        const prevPosture = combatant.posture || 'Standing';
        const normP = normalizePostureForSpecies(combatant.species, item.targetPosture);
        combatant.posture = caps.maxPosture === 'Prone' ? 'Prone' : normP;
        postureChanged = true;
        applyCombatantExertion(combatant, {
          kind: 'posture_change',
          fromPosture: prevPosture,
          toPosture: combatant.posture
        }, db);
        completedMoves.push({
          type: 'posture',
          label: item.label || `Posture → ${combatant.posture}`,
          detail: `${prevPosture} → ${combatant.posture}`
        });
      } else {
        item.elapsed = Math.round((item.elapsed + timeLeft * domSpd) * 1000) / 1000;
        timeLeft = 0;
      }
    } else if (item.type === 'turn') {
      const domSpd = Math.max(0.25, caps.speedByDomain?.movement ?? 1.0);
      const remReal = Math.max(0, item.duration - item.elapsed) / domSpd;
      if (timeLeft >= remReal - 0.0001) {
        timeLeft -= remReal;
        combatant.moveQueue.shift();
        if (!combatant.pos) combatant.pos = { xM: 0, yM: 0, facingDeg: 0 };
        combatant.pos.facingDeg = Math.round(((item.targetFacingDeg % 360) + 360) % 360);
        completedMoves.push({
          type: 'turn',
          label: item.label || `Turn → ${combatant.pos.facingDeg}°`,
          detail: `Facing ${combatant.pos.facingDeg}°`
        });
        moved = true;
      } else {
        item.elapsed = Math.round((item.elapsed + timeLeft * domSpd) * 1000) / 1000;
        timeLeft = 0;
      }
    } else {
      combatant.moveQueue.shift();
    }
  }

  return { moved, postureChanged, completedMoves };
}
