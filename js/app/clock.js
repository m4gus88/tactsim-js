import { saveDatabase } from '../data.js';
import {
  evaluateIncendiaryOnCombatant,
  computeBlastOverpressureKpa
} from '../explosives.js';
import { applyBlastDamageToObstacles } from '../cover-damage.js';
import { applyBlastDamageToMapObjects, evaluateMapObjectsAtPoint, MAP_OBJECT_PRESETS } from '../map-objects.js';
import {
  computeMeleeProbabilities,
  resolveMeleeExchange,
  MELEE_PREP_PRESETS
} from '../melee.js';
import { normalizeCombatantMeleeState, setCombatantGuard } from '../melee-exchange.js';
import { stepActiveClinches } from '../grappling.js';
import { stepVehiclesOnClock } from './vehicles-panel.js';
import {
  evaluateMeleeVisibility,
  stepSmokeClouds
} from '../visibility.js';
import { stepCombatantEnvironmentalHazards } from '../hazards.js';
import { applyBlastSuppressionToCombatant } from '../stress.js';
import {
  buildWoundSpecFromOutcome,
  applyWoundSpecToCombatant,
  stepCombatantPhysiology,
  applyMedicalTreatment,
  triggerCombatantAdrenaline,
  applyCombatantExertion,
  computeEffectiveCapabilities,
  buildEffectiveCombatant,
  getActionSpeedForItem,
  startActiveBurnOnCombatant,
  stopActiveBurnOnCombatant,
  normalizeMedicalState,
  TREATMENT_CATALOG
} from '../medical.js';
import { resolveFieldTreatmentRoll } from '../clinical-medicine.js';
import {
  isActionPausedByMovement,
  getCombatantMoveRemainingSec,
  getCombatantTerrainProfile,
  getCombatantMotionState,
  stepCombatantMovement,
  syncMountedRiders
} from '../movement.js';
import { computeShooterTargetGeometry } from '../map.js';
import { isAimActionItem } from '../inventory.js';
import {
  appHooks,
  appState,
  clearSimState,
  db,
  drawMap,
  enqueueOrStageReadyOrder,
  persistAndRefresh,
  reloadCombatantGl,
  reloadCombatantMag,
  syncDockVisibility,
  syncMapGeometryToSimulator
} from './state.js';

export function getMeleeMatchup(attackerId = db.shooterId, defenderId = db.targetId) {
  const attacker = db.combatants.find((c) => c.id === attackerId) || db.combatants.at(0) || null;
  const defender = db.combatants.find((c) => c.id === defenderId) || null;
  const weapons = db.meleeWeapons || [];
  const shields = db.shields || [];
  const atkUnarmed = weapons.find((w) => w.id === 'mwpn_unarmed') || weapons.at(0) || null;
  const atkWeapon = weapons.find((w) => w.id === attacker?.meleeWeaponId) || atkUnarmed;
  const defWeapon = weapons.find((w) => w.id === defender?.meleeWeaponId) || atkUnarmed;
  const defShield = shields.find((s) => s.id === defender?.shieldId) || null;
  const distanceM = (db.map?.syncGeometry && attacker && defender && attacker.id !== defender.id)
    ? computeShooterTargetGeometry(attacker, defender).exactRangeM
    : null;
  let lineUx = 1;
  let lineUy = 0;
  if (attacker?.pos && defender?.pos) {
    const ldx = (defender.pos.xM || 0) - (attacker.pos.xM || 0);
    const ldy = (defender.pos.yM || 0) - (attacker.pos.yM || 0);
    const lLen = Math.hypot(ldx, ldy);
    if (lLen > 0.01) {
      lineUx = ldx / lLen;
      lineUy = ldy / lLen;
    }
  }
  const motion = {
    atkMotion: getCombatantMotionState(attacker, db),
    defMotion: defender && defender.id !== attacker?.id ? getCombatantMotionState(defender, db) : null,
    lineUx,
    lineUy
  };
  return {
    db,
    attacker,
    defender,
    atkWeapon,
    defWeapon,
    defShield,
    distanceM,
    motion,
    clockSec: db.clock,
    environment: db.environment,
    smokeClouds: db.map?.smokeClouds || [],
    obstacles: db.map?.obstacles || [],
    terrainFeatures: db.map?.terrainFeatures || [],
    terrain: {
      atkTerrain: getCombatantTerrainProfile(attacker, db),
      defTerrain: getCombatantTerrainProfile(defender, db)
    }
  };
}

export function executeMeleeOrder(order = null) {
  const m = order || db.meleeStrike || {};
  const { attacker, defender, atkWeapon, defWeapon, defShield, distanceM, motion, terrainFeatures, terrain } = getMeleeMatchup(order?.attackerId, order?.defenderId);
  if (!attacker || !defender || !atkWeapon) return null;

  const effAtk = buildEffectiveCombatant(attacker, db);
  const effDef = buildEffectiveCombatant(defender, db);
  const atkCaps = effAtk?._medCaps;
  if (atkCaps && (!atkCaps.canAct || (atkWeapon.era !== 'natural' && (!atkCaps.canUseOneHanded || (!atkCaps.canUseTwoHanded && atkWeapon.grip === '2h'))))) {
    return null;
  }

  const rawAtkPrep = attacker.meleePrep || null;
  const prepAlive = rawAtkPrep && (rawAtkPrep.expiresAtClockSec ?? Infinity) > db.clock;
  const prepApplies = prepAlive && (!rawAtkPrep.targetId || rawAtkPrep.targetId === defender.id || rawAtkPrep.type === 'tame');
  const activeAtkPrep = prepApplies ? rawAtkPrep : null;

  const defFirstAct = defender.actionQueue?.at(0) || null;
  const defRecovery = defFirstAct?.meleeRecovery
    ? {
        active: true,
        kind: defFirstAct.meleeRecovery.kind || 'contact',
        remainingSec: Math.max(0, defFirstAct.duration - defFirstAct.elapsed)
      }
    : null;

  const visibility = evaluateMeleeVisibility({
    attacker,
    defender,
    distanceM: Number.isFinite(distanceM) ? distanceM : 1.0,
    environment: db.environment,
    smokeClouds: db.map?.smokeClouds || [],
    obstacles: db.map?.obstacles || [],
    terrainFeatures
  });

  const probs = computeMeleeProbabilities({
    attacker: effAtk,
    defender: effDef,
    atkWeapon,
    defWeapon,
    defShield,
    attackMode: m.attackMode || 'thrust',
    defenseMode: m.defenseMode || 'parry',
    telegraph: m.telegraph ?? 0.35,
    feint: Boolean(m.feint),
    distanceM,
    defCaps: effDef?._medCaps,
    atkPrep: activeAtkPrep,
    defRecovery,
    visibility,
    motion,
    terrain
  });
  if (!probs) return null;

  const exchange = resolveMeleeExchange({
    probs,
    aimXCm: Number(m.xCm) || 0,
    aimYCm: Number(m.yCm) || 33,
    swingClock: m.swingClock || '1:30',
    targetAspect: db.targetAspect || 'front',
    defShield,
    d100Atk: m.d100Atk,
    d100Def: m.d100Def
  });

  // Executing a strike consumes any pre-strike preparation on the attacker.
  attacker.meleePrep = null;

  // Apply anaerobic/aerobic exertion and combat adrenaline from melee exchange
  applyCombatantExertion(attacker, {
    kind: 'melee_strike',
    weaponMassKg: atkWeapon.massKg,
    grip: atkWeapon.grip,
    telegraph: m.telegraph ?? 0.35
  }, db);
  if (probs.defenseMode !== 'none' && probs.reachStatus !== 'out_of_reach' && effDef?._medCaps?.canAct) {
    applyCombatantExertion(defender, {
      kind: 'melee_defend',
      defenseMode: probs.defenseMode
    }, db);
  }

  // Forced weapon parry, deflection, or dodge breaks the defender's own preparation;
  // off-hand/shield defense keeps the defender's main-weapon preparation intact.
  if (
    defender.meleePrep &&
    ['parried', 'dodged', 'deflected_hit'].includes(exchange.outcome) &&
    probs.defenseMode !== 'shield'
  ) {
    defender.meleePrep = null;
  }

  // Automatically queue after-strike recovery on the attacker's timeline.
  const recSec = Number(exchange.recoverySec) || 0;
  if (recSec > 0) {
    if (attacker.actionQueue.at(0)?.meleeRecovery) {
      attacker.actionQueue.shift();
    }
    const kindLabel = exchange.recoveryKind === 'whiff'
      ? 'Whiff'
      : exchange.recoveryKind === 'parried'
        ? 'Rebound'
        : 'Guard';
    attacker.actionQueue.unshift({
      id: 'act_recov_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      label: `Recover Guard (${kindLabel})`,
      duration: recSec,
      elapsed: 0.0,
      meleeRecovery: { kind: exchange.recoveryKind || 'contact' }
    });
  }

  appState.lastMeleeOutcome = { exchange, probs, defenderId: defender.id, terminal: null };
  if (order) {
    if (!db.meleePanel) db.meleePanel = {};
    db.meleePanel.actorId = attacker.id;
    db.meleePanel.targetId = defender.id;
    db.uiPanels.melee = true;
    const panelRes = {
      summary: exchange.summary,
      moveNotes: [],
      recommendSwap: exchange.outcome === 'parried' || exchange.outcome === 'dodged' || exchange.outcome === 'attacker_miss',
      traumaCards: []
    };
    appState.lastMeleePanelResult = panelRes;
    const aspect = (attacker?.pos && defender?.pos && attacker.id !== defender.id)
      ? computeShooterTargetGeometry(attacker, defender).aspect
      : 'front';
    if (appHooks.populateQueuedMeleeTrauma) {
      appHooks.populateQueuedMeleeTrauma({
        attacker,
        defender,
        atkWeapon,
        probs,
        exchange,
        aspect,
        targetRegion: order.targetRegion || 'torso',
        panelResultRef: panelRes
      });
    }
  }
  return appState.lastMeleeOutcome;
}


export function applyExplosionAdrenalineStimuli(exp) {
  if (!exp || exp.category === 'smoke' || exp.adrApplied) return;
  exp.adrApplied = true;
  const detPos = exp.detonationPos || { xM: 0, yM: 0, zM: 0 };
  (db.combatants || []).forEach((c) => {
    if (!c?.pos || c.medical?.consciousness === 'dead') return;
    const dist = Math.hypot(c.pos.xM - detPos.xM, c.pos.yM - detPos.yM);
    if (dist <= 26) {
      const add = Math.round(46 * Math.max(0.18, 1 - dist / 26));
      triggerCombatantAdrenaline(c, add, 94);
      const kpa = computeBlastOverpressureKpa(
        (db.explosives || []).find((ex) => ex.id === exp.explosiveId),
        detPos,
        Math.max(0.5, dist),
        db.environment
      );
      applyBlastSuppressionToCombatant(c, dist, kpa);
    }
  });
}

export function igniteSmokeEffects(exp) {
  if (!exp || exp.smokeApplied) return;
  const explosive = (db.explosives || []).find((ex) => ex.id === exp.explosiveId);
  if (!explosive || explosive.category !== 'smoke') return;
  exp.smokeApplied = true;
  if (!Array.isArray(db.map.smokeClouds)) db.map.smokeClouds = [];
  const detPos = exp.detonationPos || { xM: 0, yM: 0, zM: 0 };
  db.map.smokeClouds.push({
    id: 'smk_' + exp.id,
    label: explosive.name.split(' ')[0] + ' Smoke',
    xM: detPos.xM,
    yM: detPos.yM,
    zM: detPos.zM || 0,
    preset: 'tactical',
    baseRadiusM: explosive.smokeRadiusM || exp.smokeRadiusM || 5.5,
    peakDensity: explosive.smokeDensity || 0.82,
    durationSec: explosive.smokeDurationSec || 60,
    ageSec: 0,
    fadeOutSec: 12,
    rampUpSec: 7.0,
    color: explosive.smokeColor || exp.smokeColor || '#cbd5e1',
    irBlocking: Boolean(explosive.irBlocking || exp.irBlocking),
    isGmManual: false,
    sourceExplosiveId: exp.id
  });
}

function getCombatantProtForPool(combatant) {
  const ov = db.terminalOverridesByCombatant ? db.terminalOverridesByCombatant[combatant.id] : null;
  return {
    bodyArmorId: ov?.bodyArmor && ov.bodyArmor !== 'equipped' ? ov.bodyArmor : (combatant.bodyArmor || 'none'),
    helmetId: ov?.helmet && ov.helmet !== 'equipped' ? ov.helmet : (combatant.helmet || 'none')
  };
}

export function applyBlastCoverEffectsForExplosive(exp) {
  if (!exp || exp.coverDamageApplied) return [];
  const explosive = (db.explosives || []).find((ex) => ex.id === exp.explosiveId);
  if (!explosive || explosive.category === 'smoke' || explosive.category === 'incendiary') return [];
  exp.coverDamageApplied = true;
  const detPos = exp.detonationPos || { xM: 0, yM: 0, zM: 0.2 };
  const overpFn = (ex, pos, d) => computeBlastOverpressureKpa(ex, pos, d, db.environment);
  applyBlastDamageToMapObjects({
    objects: db.map?.objects || [],
    explosive,
    detonationPos: detPos,
    computeOverpressureFn: overpFn
  });
  return applyBlastDamageToObstacles({
    obstacles: db.map?.obstacles || [],
    explosive,
    detonationPos: detPos,
    computeOverpressureFn: overpFn
  });
}

export function igniteMolotovEffects(exp) {
  if (!exp || exp.ignitedApplied) return;
  const explosive = (db.explosives || []).find((ex) => ex.id === exp.explosiveId);
  if (!explosive || explosive.category !== 'incendiary') return;
  exp.ignitedApplied = true;
  exp.burnElapsedSec = exp.burnElapsedSec || 0;
  exp.burnDurationSec = exp.burnDurationSec || explosive.burnDurationSec || 45;
  exp.extinguished = false;

  const detPos = exp.detonationPos || { xM: 0, yM: 0, zM: 0 };
  const obstacles = db.map?.obstacles || [];
  db.combatants.forEach((c) => {
    const prot = getCombatantProtForPool(c);
    const out = evaluateIncendiaryOnCombatant({
      explosive,
      detonationPos: detPos,
      combatant: c,
      obstacles,
      bodyArmorId: prot.bodyArmorId,
      helmetId: prot.helmetId,
      exposureSecOverride: 0.5
    });
    if (!out) return;
    if (out.inSplashPool) {
      startActiveBurnOnCombatant(c, {
        label: 'Molotov Fuel Splash',
        sourceId: exp.id,
        sourceKind: 'molotov',
        hitZone: out.hitZone,
        aspect: out.aspect,
        coverageMode: 'custom',
        customTbsaPct: out.exposedTbsaPct || out.burnTbsaPct,
        heatFluxKwM2: out.rawFluxKwM2 || explosive.heatFluxKwM2 || 75,
        initialElapsedSec: 0.5,
        maxDurationSec: 18.0,
        bodyArmorId: prot.bodyArmorId,
        helmetId: prot.helmetId,
        airwayExposed: true
      }, db.clock);
    } else if (out.burnDegree > 0) {
      const flashOut = evaluateIncendiaryOnCombatant({
        explosive,
        detonationPos: detPos,
        combatant: c,
        obstacles,
        bodyArmorId: prot.bodyArmorId,
        helmetId: prot.helmetId,
        exposureSecOverride: 1.5
      });
      if (flashOut && flashOut.burnDegree > 0) {
        const spec = buildWoundSpecFromOutcome({
          hitZone: flashOut.hitZone,
          terminal: flashOut,
          label: 'Molotov Radiant Flash (' + flashOut.burnDegree + '°)'
        });
        applyWoundSpecToCombatant(c, spec, null, Math.random, db.clock);
      }
    }
  });
}

function stepIncendiaryPools(dtSec) {
  if (dtSec <= 0) return;
  const obstacles = db.map?.obstacles || [];
  (db.map?.activeExplosives || []).forEach((exp) => {
    if (exp.status !== 'detonated' || exp.extinguished) return;
    const explosive = (db.explosives || []).find((ex) => ex.id === exp.explosiveId);
    if (!explosive || explosive.category !== 'incendiary') return;

    const maxPoolSec = exp.burnDurationSec || explosive.burnDurationSec || 45;
    exp.burnElapsedSec = Math.min(maxPoolSec, Math.round(((exp.burnElapsedSec || 0) + dtSec) * 100) / 100);
    if (exp.burnElapsedSec >= maxPoolSec - 1e-4) {
      exp.extinguished = true;
      db.combatants.forEach((c) => {
        (c.medical?.activeBurns || []).forEach((ab) => {
          if (ab.sourceId === exp.id && ab.sourceKind === 'molotov_pool') {
            stopActiveBurnOnCombatant(c, ab.id);
          }
        });
      });
      return;
    }

    const detPos = exp.detonationPos || { xM: 0, yM: 0, zM: 0 };
    db.combatants.forEach((c) => {
      const prot = getCombatantProtForPool(c);
      const out = evaluateIncendiaryOnCombatant({
        explosive,
        detonationPos: detPos,
        combatant: c,
        obstacles,
        bodyArmorId: prot.bodyArmorId,
        helmetId: prot.helmetId,
        exposureSecOverride: 0.5
      });
      const existing = (c.medical?.activeBurns || []).find((ab) => ab.sourceId === exp.id);
      if (out?.inSplashPool) {
        if (existing) {
          existing.heatFluxKwM2 = out.rawFluxKwM2 || existing.heatFluxKwM2;
          if (existing.sourceKind === 'molotov_pool') existing.maxDurationSec = null;
        } else {
          startActiveBurnOnCombatant(c, {
            label: 'Molotov Fire Pool',
            sourceId: exp.id,
            sourceKind: 'molotov_pool',
            hitZone: out.hitZone,
            aspect: out.aspect,
            coverageMode: 'custom',
            customTbsaPct: out.exposedTbsaPct || out.burnTbsaPct,
            heatFluxKwM2: out.rawFluxKwM2 || explosive.heatFluxKwM2 || 75,
            initialElapsedSec: 0,
            maxDurationSec: null,
            bodyArmorId: prot.bodyArmorId,
            helmetId: prot.helmetId,
            airwayExposed: true
          }, db.clock);
        }
      } else if (existing && existing.sourceKind === 'molotov_pool') {
        stopActiveBurnOnCombatant(c, existing.id);
      }
    });
  });
}

export function advanceClock(deltaSeconds, opts = {}) {
  if (deltaSeconds <= 0) return;
  const trigger = opts?.trigger || 'step';
  db.clock = Math.round((db.clock + deltaSeconds) * 1000) / 1000;

  stepIncendiaryPools(deltaSeconds);
  const clinchStepped = stepActiveClinches(db, deltaSeconds);
  const vehRollStep = stepVehiclesOnClock(deltaSeconds);
  if (Array.isArray(db.map?.smokeClouds)) {
    db.map.smokeClouds = stepSmokeClouds(db.map.smokeClouds, deltaSeconds);
  }

  let meleeCompleted = false;
  let calcSolutionCompleted = false;
  let moveProgressed = false;
  const readyAttackOrders = [];
  const stepEvents = [];
  const pushStepEvent = (ev) => {
    stepEvents.push(Object.assign({ clockSec: db.clock }, ev));
  };
  if (vehRollStep && vehRollStep.queuedCount > 0) {
    pushStepEvent({
      charId: null,
      charName: 'Vehicles',
      track: 'action',
      kind: 'vehicle_roll_needed',
      label: `Chase Roll Needed (${vehRollStep.queuedCount})`,
      detail: vehRollStep.queuedLabels.join(' • ')
    });
  }

  db.combatants.forEach((char) => {
    const caps = computeEffectiveCapabilities(char, db);
    const mvBefore = getCombatantMotionState(char, db);
    const actBefore = char.actionQueue.at(0) || null;
    const wasConsciousness = char.medical?.consciousness || 'conscious';
    const terProfile = getCombatantTerrainProfile(char, db);
    const eqWeapon = char.weaponId ? ((db.weapons || []).find((w) => w.id === char.weaponId) || null) : null;
    let execDelta = deltaSeconds;
    // Reflexive melee defenses sit in front of OODA decisions and queued actions/moves,
    // running first while delaying OODA and all subsequent items until the defense completes.
    if (!caps.canAct || caps.actionSpeedMult <= 0) {
      if (char.medical?.consciousness === 'dead') char.decision = null;
      execDelta = 0;
    } else {
      while (execDelta > 0.0001 && char.actionQueue.at(0)?.meleeReaction) {
        const reactAct = char.actionQueue.at(0);
        const spd = getActionSpeedForItem(caps, reactAct);
        if (spd <= 0) {
          execDelta = 0;
          break;
        }
        const prevEl = reactAct.elapsed || 0;
        const durAct = reactAct.duration || 0;
        const remActSec = Math.max(0, durAct - prevEl);
        const remRealSec = remActSec / spd;
        const nextEl = Math.round((prevEl + execDelta * spd) * 1000) / 1000;
        if (execDelta >= remRealSec - 0.001 || nextEl >= durAct - 0.0005) {
          const usedReal = Math.min(execDelta, remRealSec);
          execDelta = Math.max(0, execDelta - usedReal);
          char.actionQueue.shift();
          pushStepEvent({
            charId: char.id,
            charName: char.name,
            track: 'action',
            kind: 'action_complete',
            label: reactAct.label || 'React',
            detail: 'Defense completed'
          });
        } else {
          reactAct.elapsed = nextEl;
          execDelta = 0;
        }
      }
    }
    if (execDelta > 0.0001 && char.decision) {
      const decLabel = char.decision.label || 'OODA Decide';
      const decRem = Math.max(0, (char.decision.duration || 0) - (char.decision.elapsed || 0));
      if (execDelta >= decRem - 0.0001) {
        execDelta = Math.max(0, execDelta - decRem);
        char.decision = null;
        const nextAct = char.actionQueue.at(0);
        const nextMv = Array.isArray(char.moveQueue) ? char.moveQueue.at(0) : null;
        pushStepEvent({
          charId: char.id,
          charName: char.name,
          track: 'decision',
          kind: 'decision_complete',
          label: decLabel,
          detail: nextAct ? `Starting ${nextAct.label}` : (nextMv ? `Starting ${nextMv.label || 'Move'}` : 'OODA ready')
        });
      } else {
        char.decision.elapsed = Math.round(((char.decision.elapsed || 0) + execDelta) * 1000) / 1000;
        execDelta = 0;
      }
    }

    const preMove = Array.isArray(char.moveQueue) ? (char.moveQueue.at(0) || null) : null;
    const sprintRem = preMove && preMove.type === 'waypoint' && preMove.pace === 'sprint'
      ? (getCombatantMoveRemainingSec(char, caps, preMove, db.map?.terrainFeatures || []) ?? execDelta)
      : 0;
    const sprintBlockedWindow = preMove && preMove.type === 'waypoint' && preMove.pace === 'sprint'
      ? Math.min(execDelta, sprintRem)
      : 0;

    if (!caps.canAct || (mvBefore.active && mvBefore.pace === 'sprint')) {
      char.aimState = null;
    }

    if (execDelta > 0.0001 && caps.canAct && caps.actionSpeedMult > 0) {
      let realTimeLeft = execDelta;
      let sprintOffsetApplied = false;
      while (realTimeLeft > 0.0001 && char.actionQueue.length > 0) {
        const current = char.actionQueue.at(0);
        if (!sprintOffsetApplied && sprintBlockedWindow > 0 && isActionPausedByMovement(current, preMove)) {
          sprintOffsetApplied = true;
          realTimeLeft = Math.max(0, realTimeLeft - sprintBlockedWindow);
          if (realTimeLeft <= 0.0001) break;
        }
        const speedMult = getActionSpeedForItem(caps, current);
        if (speedMult <= 0) break;
        const prevElapsed = current.elapsed || 0;
        const remActionSec = current.duration - prevElapsed;
        const remRealSec = remActionSec / speedMult;
        const isAimAct = isAimActionItem(current);
        if (realTimeLeft >= remRealSec - 0.0001) {
          realTimeLeft -= remRealSec;
          char.actionQueue.shift();
          const lowLbl = String(current.label || '').trim().toLowerCase();
          let evDetail = 'Completed';
          if (isAimAct) {
            const deltaAim = Math.max(0, remActionSec);
            const prevAim = Number(char.aimState?.accumulatedSec) || 0;
            const totalAim = Math.round(Math.min(30, prevAim + deltaAim) * 1000) / 1000;
            char.aimState = {
              accumulatedSec: totalAim,
              lastUpdatedClockSec: db.clock,
              targetId: db.targetId || null
            };
            evDetail = `Total aimed: ${totalAim.toFixed(2)}s`;
          } else if (current.treatmentKey) {
            char.aimState = null;
            const medTarget = db.combatants.find((t) => t.id === (current.medicalTargetId || char.id));
            const trSpec = Array.isArray(TREATMENT_CATALOG) ? TREATMENT_CATALOG.find((t) => t.key === current.treatmentKey) : null;
            const trLbl = trSpec?.label || current.label;
            if (medTarget) {
              medTarget.medical = normalizeMedicalState(medTarget.medical, medTarget);
              if (current.fieldCheckConfig?.requireCheck) {
                const fc = current.fieldCheckConfig;
                const res = resolveFieldTreatmentRoll({
                  treatmentKey: current.treatmentKey,
                  providerSkill: fc.providerSkill,
                  kitTier: fc.kitTier,
                  isSelfAid: Boolean(fc.isSelfAid),
                  underFire: Boolean(fc.underFire),
                  poorLight: Boolean(fc.poorLight),
                  providerImpairmentPenPct: fc.providerImpairmentPenPct || 0,
                  patientShockClass: medTarget.medical?.vitals?.shockClass || 0
                });
                medTarget.medical.lastFieldCheckSummary = { outcome: res.outcome, summary: res.summary };
                if (res.applied) {
                  applyMedicalTreatment(medTarget, current.treatmentKey, true, res.quality);
                  evDetail = `${trLbl} → ${medTarget.name} (${res.outcome === 'partial' ? 'Partial 55%' : 'Pass 100%'}, Roll ${res.roll} ≤ ${res.outcome === 'partial' ? res.partialMax : res.chancePct}%)`;
                } else {
                  if (res.complication) {
                    medTarget.medical.bloodLossMl = Math.min(medTarget.medical.bloodVolumeMaxMl || 5460, (medTarget.medical.bloodLossMl || 0) + (res.complication.extraBloodLossMl || 0));
                    medTarget.medical.painLoad = Math.min(100, (medTarget.medical.painLoad || 0) + (res.complication.extraPain || 0));
                    medTarget.medical = normalizeMedicalState(medTarget.medical, medTarget);
                  }
                  evDetail = `${trLbl} → ${medTarget.name} FAILED (Roll ${res.roll} > ${res.partialMax}%)`;
                }
              } else {
                applyMedicalTreatment(medTarget, current.treatmentKey, true, 1.0);
                evDetail = `${trLbl} → ${medTarget.name}`;
              }
            } else {
              evDetail = trLbl;
            }
          } else if (current.extinguishTargetId) {
            char.aimState = null;
            const exTarget = db.combatants.find((t) => t.id === current.extinguishTargetId);
            if (exTarget) stopActiveBurnOnCombatant(exTarget);
            evDetail = exTarget ? `Extinguished burns on ${exTarget.name}` : 'Burns extinguished';
          } else if (current.meleeGuardShift) {
            char.aimState = null;
            const wpn = (db.meleeWeapons || []).find((w) => w.id === char.meleeWeaponId) || null;
            setCombatantGuard(char, {
              guard: current.meleeGuardShift.guard || null,
              gripMode: current.meleeGuardShift.gripMode || null,
              weapon: wpn,
              clockSec: db.clock
            });
            meleeCompleted = true;
            evDetail = `Shifted to ${current.label.replace(/^Shift Guard:\s*/i, '')}`;
          } else if (current.meleePrepType) {
            char.aimState = null;
            const preset = MELEE_PREP_PRESETS[current.meleePrepType];
            const ttl = preset?.ttlSec || 5.0;
            char.meleePrep = {
              type: current.meleePrepType,
              targetId: current.meleePrepType === 'tame' ? null : (current.meleePrepTargetId || null),
              expiresAtClockSec: Math.round((db.clock + ttl) * 1000) / 1000
            };
            meleeCompleted = true;
            evDetail = `Active for ${ttl.toFixed(1)}s`;
          } else if (current.meleeOrder) {
            char.aimState = null;
            readyAttackOrders.push({
              kind: 'melee',
              label: current.label || 'Melee Strike',
              order: current.meleeOrder
            });
            meleeCompleted = true;
            evDetail = 'Ready — enter roll & Resolve Exchange';
          } else if (current.grappleOrder) {
            char.aimState = null;
            readyAttackOrders.push({
              kind: 'grapple',
              label: current.label || 'Grapple',
              order: current.grappleOrder
            });
            meleeCompleted = true;
            evDetail = 'Ready — enter roll & Execute';
          } else if (current.shotOrder || lowLbl === 'fire shot' || lowLbl === 'draw & loose arrow' || lowLbl === 'fire crossbow') {
            const shotOrd = current.shotOrder || (appHooks.buildShotOrderSnapshot
              ? appHooks.buildShotOrderSnapshot(char, { targetId: char.id === db.targetId ? db.shooterId : db.targetId })
              : { shooterId: char.id, targetId: char.id === db.targetId ? db.shooterId : db.targetId });
            readyAttackOrders.push({
              kind: 'shot',
              label: current.label || 'Fire Shot',
              order: shotOrd
            });
            evDetail = 'Ready — enter roll & Simulate Shot';
          } else if (current.explosiveOrder || lowLbl.includes('fire grenade launcher') || lowLbl.includes('launch grenade') || lowLbl.includes('throw grenade')) {
            char.aimState = null;
            const isGl = current.explosiveOrder?.subMode === 'launch' || lowLbl.includes('launcher');
            const expOrd = current.explosiveOrder || (appHooks.buildExplosiveOrderSnapshot
              ? appHooks.buildExplosiveOrderSnapshot(char, isGl ? 'launch' : 'throw')
              : { shooterId: char.id, subMode: isGl ? 'launch' : 'throw' });
            readyAttackOrders.push({
              kind: 'explosive',
              label: current.label || (isGl ? 'Fire Grenade Launcher' : 'Throw Grenade'),
              order: expOrd
            });
            evDetail = isGl ? 'Ready — enter roll & Launch' : 'Ready — enter roll & Throw';
          } else if (current.calcSolution || lowLbl.includes('firing solution') || lowLbl.includes('calc hold')) {
            appHooks.computeAndStoreFiringSolution(char, current.calcSolution || {});
            calcSolutionCompleted = true;
            if (char.id === db.shooterId && db.uiPanels) {
              db.uiPanels.ballistics = true;
            }
            evDetail = 'Ballistic solution stored';
          } else if (lowLbl.startsWith('reload')) {
            char.aimState = null;
            if (lowLbl.includes('gl') || lowLbl.includes('launcher') || lowLbl.includes('underbarrel')) {
              reloadCombatantGl(char);
              evDetail = 'Launcher reloaded';
            } else {
              reloadCombatantMag(char);
              if (eqWeapon?.weaponCategory === 'crossbow') {
                applyCombatantExertion(char, { kind: 'crossbow_span', drawWeightLbs: eqWeapon.drawWeightLbs }, db);
              }
              evDetail = `Mag full (${char.ammoInMag ?? '?'} rds)`;
            }
          } else if (eqWeapon?.weaponCategory === 'crossbow' && lowLbl.includes('span')) {
            char.aimState = null;
            reloadCombatantMag(char);
            applyCombatantExertion(char, { kind: 'crossbow_span', drawWeightLbs: eqWeapon.drawWeightLbs }, db);
            evDetail = 'Crossbow spanned';
          } else if (eqWeapon?.weaponCategory === 'bow' && (lowLbl.includes('draw') || lowLbl.includes('loose'))) {
            applyCombatantExertion(char, { kind: 'bow_draw', drawWeightLbs: eqWeapon.drawWeightLbs }, db);
            evDetail = 'Bow draw/loose done';
          } else if (lowLbl.includes('throw')) {
            char.aimState = null;
            applyCombatantExertion(char, { kind: 'throw', massG: 400 }, db);
            evDetail = 'Released throw';
          }
          pushStepEvent({
            charId: char.id,
            charName: char.name,
            track: 'action',
            kind: 'action_complete',
            label: current.label || 'Action',
            detail: evDetail
          });
        } else {
          const nextElapsed = Math.round((prevElapsed + realTimeLeft * speedMult) * 1000) / 1000;
          current.elapsed = nextElapsed;
          if (isAimAct) {
            const deltaAim = Math.max(0, nextElapsed - prevElapsed);
            if (deltaAim > 0) {
              const prevAim = Number(char.aimState?.accumulatedSec) || 0;
              const totalAim = Math.round(Math.min(30, prevAim + deltaAim) * 1000) / 1000;
              char.aimState = {
                accumulatedSec: totalAim,
                lastUpdatedClockSec: db.clock,
                targetId: db.targetId || null
              };
            }
          }
          realTimeLeft = 0;
        }
      }
    }

    if (execDelta > 0.0001) {
      const mvRes = stepCombatantMovement(char, execDelta, db);
      if (mvRes.moved || mvRes.postureChanged) {
        moveProgressed = true;
      }
      if (Array.isArray(mvRes.completedMoves) && mvRes.completedMoves.length > 0) {
        mvRes.completedMoves.forEach((cm) => {
          pushStepEvent({
            charId: char.id,
            charName: char.name,
            track: 'move',
            kind: cm.type === 'waypoint_blocked' ? 'move_blocked' : (cm.type + '_complete'),
            label: cm.label,
            detail: cm.detail
          });
        });
      }
    }

    stepCombatantPhysiology(char, deltaSeconds, db.clock, {
      db,
      environment: db.environment,
      moving: mvBefore.active,
      movePace: mvBefore.pace,
      terrainMoveMult: terProfile?.moveMult ?? 1.0,
      currentAction: actBefore,
      equippedWeapon: eqWeapon
    });
    const hazEvents = stepCombatantEnvironmentalHazards({
      combatant: char,
      dtSec: deltaSeconds,
      clockSec: db.clock,
      terrainFeatures: db.map?.terrainFeatures || [],
      smokeClouds: db.map?.smokeClouds || [],
      obstacles: db.map?.obstacles || [],
      environment: db.environment
    });
    if (hazEvents.length > 0) {
      stepCombatantPhysiology(char, 0, db.clock, { db, environment: db.environment });
    }
    const objAtChar = char.pos ? evaluateMapObjectsAtPoint(db.map?.objects || [], char.pos.xM, char.pos.yM) : null;
    if (objAtChar?.activeCampfire) {
      const fire = objAtChar.activeCampfire;
      const firePreset = MAP_OBJECT_PRESETS[fire.preset];
      const hasFireBurn = (char.medical?.activeBurns || []).some((b) => b.sourceId === `mobj_fire_${fire.id}`);
      if (!hasFireBurn) {
        startActiveBurnOnCombatant(char, {
          label: `${fire.label || 'Campfire'} Burn`,
          sourceId: `mobj_fire_${fire.id}`,
          sourceKind: 'incendiary',
          heatFluxKwM2: firePreset?.heatFluxKwM2 || 46,
          coverageMode: 'spot',
          zoneName: 'Right Leg'
        }, db.clock);
      }
    }
    const nowConsciousness = char.medical?.consciousness || 'conscious';
    if (wasConsciousness === 'stunned' && nowConsciousness === 'conscious') {
      pushStepEvent({
        charId: char.id,
        charName: char.name,
        track: 'action',
        kind: 'stun_recovered',
        label: 'Stun Ended',
        detail: 'Alert & able to act'
      });
    } else if (wasConsciousness !== nowConsciousness && (nowConsciousness === 'unconscious' || nowConsciousness === 'dead')) {
      char.aimState = null;
      pushStepEvent({
        charId: char.id,
        charName: char.name,
        track: 'action',
        kind: 'medical_status',
        label: nowConsciousness === 'dead' ? 'KIA / Expired' : 'Collapsed',
        detail: nowConsciousness === 'dead' ? 'Fatal trauma / anoxia' : 'Unconscious'
      });
    }
    if (char.meleePrep) {
      if ((char.meleePrep.expiresAtClockSec ?? Infinity) <= db.clock || char.medical?.consciousness !== 'conscious') {
        const expType = char.meleePrep.type;
        char.meleePrep = null;
        meleeCompleted = true;
        pushStepEvent({
          charId: char.id,
          charName: char.name,
          track: 'action',
          kind: 'melee_prep_expired',
          label: `Prep Ended (${expType})`,
          detail: 'Melee setup window expired'
        });
      }
    }
    normalizeCombatantMeleeState(char, db.clock);
  });

  const mountedEvents = syncMountedRiders(db);
  mountedEvents.forEach((mev) => {
    moveProgressed = true;
    pushStepEvent(mev);
  });

  let detonatedId = null;
  let dudImpactId = null;
  (db.map?.activeExplosives || []).forEach((exp) => {
    if (exp.status === 'detonated' || exp.status === 'dud') return;
    exp.elapsedSec = Math.round(((exp.elapsedSec || 0) + deltaSeconds) * 100) / 100;
    const triggerSec = (exp.launchDelaySec || 0) + (exp.fuseSec || 0);
    if (exp.elapsedSec >= triggerSec - 1e-4) {
      exp.elapsedSec = triggerSec;
      const shortName = (exp.name || 'Grenade').split(' (')[0];
      const dPos = exp.detonationPos || exp.pos || { xM: 0, yM: 0 };
      if (exp.willBeDud) {
        exp.status = 'dud';
        dudImpactId = exp.id;
        pushStepEvent({
          charId: '__flight__',
          charName: 'Ordnance',
          track: 'projectile',
          kind: 'explosive_dud',
          label: `${shortName} [DUD]`,
          detail: `Failed to detonate (${(dPos.xM || 0).toFixed(1)}, ${(dPos.yM || 0).toFixed(1)})`
        });
      } else {
        exp.status = 'detonated';
        igniteMolotovEffects(exp);
        igniteSmokeEffects(exp);
        applyBlastCoverEffectsForExplosive(exp);
        applyExplosionAdrenalineStimuli(exp);
        detonatedId = exp.id;
        pushStepEvent({
          charId: '__flight__',
          charName: 'Ordnance',
          track: 'projectile',
          kind: 'explosive_detonated',
          label: `${shortName} [DETONATED]`,
          detail: `Detonated at (${(dPos.xM || 0).toFixed(1)}, ${(dPos.yM || 0).toFixed(1)})`
        });
      }
    } else if (exp.elapsedSec >= (exp.launchDelaySec || 0) + (exp.flightTimeToGroundSec || 0)) {
      exp.status = 'armed';
    }
  });

  if (detonatedId || dudImpactId) {
    appState.selectedDetonationId = detonatedId || dudImpactId;
    appState.inspectedVictimId = null;
    appState.selectedBurstShotIdx = 0;
    db.simMode = 'explosive';
    db.uiPanels.ballistics = true;
    appHooks.syncTargetControls();
  }

  let impactedBullet = null;
  const remainingBullets = [];
  (db.map?.activeBullets || []).forEach((b) => {
    if (b.status !== 'flying') return;
    b.elapsedSec = Math.round(((b.elapsedSec || 0) + deltaSeconds) * 1000) / 1000;
    if (b.elapsedSec >= (b.impactTimeSec || 0) - 1e-4) {
      b.elapsedSec = b.impactTimeSec || 0;
      b.status = 'impacted';
      impactedBullet = b;
      const shortName = (b.label || 'Bullet').split(' (')[0];
      pushStepEvent({
        charId: '__flight__',
        charName: 'Projectile',
        track: 'projectile',
        kind: 'bullet_impact',
        label: `${shortName} → ${b.targetName}`,
        detail: `Impacted ${b.targetName} (TOF ${(b.impactTimeSec || 0).toFixed(2)}s)`
      });
    } else {
      remainingBullets.push(b);
    }
  });
  db.map.activeBullets = remainingBullets;

  if (impactedBullet) {
    appState.lastSimResult = impactedBullet.simResult;
    appState.inspectedVictimId = null;
    appState.selectedBurstShotIdx = 0;
    db.simMode = 'full';
    db.uiPanels.ballistics = true;
    appHooks.syncTargetControls();
  }
  if (meleeCompleted || clinchStepped) {
    db.uiPanels.melee = true;
  }

  if (moveProgressed) {
    clearSimState();
    syncMapGeometryToSimulator();
  }

  if (stepEvents.length > 0) {
    appState.timelineEventStripDismissed = false;
    appState.lastStepEvents = {
      clockSec: db.clock,
      dtSec: Math.round(deltaSeconds * 1000) / 1000,
      trigger,
      empty: false,
      events: stepEvents
    };
    if (!Array.isArray(appState.recentEventLog)) appState.recentEventLog = [];
    stepEvents.forEach((ev) => appState.recentEventLog.push(ev));
    if (appState.recentEventLog.length > 30) {
      appState.recentEventLog = appState.recentEventLog.slice(-30);
    }
  } else {
    appState.lastStepEvents = null;
  }

  persistAndRefresh();
  if (readyAttackOrders.length > 0) {
    readyAttackOrders.forEach((entry) => enqueueOrStageReadyOrder(entry));
  }
  const hasWorkbenchReady = readyAttackOrders.some((o) => o.kind !== 'melee' && o.kind !== 'grapple');
  if (appState.medModalCharId) appHooks.refreshMedicalModalView();
  if (appState.physModalCharId) appHooks.refreshPhysiqueModalView();
  if (db.uiPanels?.vehicles) appHooks.refreshVehiclesView?.();
  const anyBurning = db.combatants.some((c) => (c.medical?.activeBurns || []).length > 0 || (c.medical?.activeHazards || []).length > 0);
  const anyHazTerrain = (db.map?.terrainFeatures || []).some((t) => ['acid_pool', 'electrified_water', 'rad_hotspot', 'cryo_spill', 'bio_sludge'].includes(t.type));
  const anySmoke = (db.map?.smokeClouds || []).length > 0;
  if (!hasWorkbenchReady && (detonatedId || dudImpactId || impactedBullet || meleeCompleted || calcSolutionCompleted || moveProgressed || db.simMode === 'explosive' || db.simMode === 'melee' || (db.map?.activeBullets || []).length > 0 || anyBurning || anyHazTerrain || anySmoke)) {
    appHooks.refreshBallisticsView();
  } else if (!hasWorkbenchReady) {
    drawMap();
  }
}

export function advanceToNextEvent() {
  let minRemaining = Infinity;
  db.combatants.forEach((char) => {
    const caps = computeEffectiveCapabilities(char, db);
    const firstAct = char.actionQueue.at(0) || null;
    if (firstAct?.meleeReaction) {
      if (caps.canAct && caps.actionSpeedMult > 0) {
        const spd = getActionSpeedForItem(caps, firstAct);
        if (spd > 0) {
          const rem = (firstAct.duration - firstAct.elapsed) / spd;
          if (rem > 0 && rem < minRemaining) {
            minRemaining = rem;
          }
        }
      }
    } else if (char.decision) {
      if (caps.canAct && caps.actionSpeedMult > 0) {
        const decRem = (char.decision.duration || 0) - (char.decision.elapsed || 0);
        if (decRem > 0 && decRem < minRemaining) {
          minRemaining = decRem;
        }
      }
    } else {
      const firstMove = Array.isArray(char.moveQueue) ? (char.moveQueue.at(0) || null) : null;
      if (caps.canAct && char.actionQueue.length > 0) {
        if (!isActionPausedByMovement(firstAct, firstMove)) {
          const spd = getActionSpeedForItem(caps, firstAct);
          if (spd > 0) {
            const rem = (firstAct.duration - firstAct.elapsed) / spd;
            if (rem > 0 && rem < minRemaining) {
              minRemaining = rem;
            }
          }
        }
      }
      const moveRem = getCombatantMoveRemainingSec(char, caps, firstMove, db.map?.terrainFeatures || []);
      if (Number.isFinite(moveRem) && moveRem > 0 && moveRem < minRemaining) {
        minRemaining = moveRem;
      }
    }
    const med = char.medical;
    if (med && med.consciousness === 'stunned' && med.stunRemainingSec > 0 && med.stunRemainingSec < minRemaining) {
      minRemaining = med.stunRemainingSec;
    }
  });
  (db.map?.activeExplosives || []).forEach((exp) => {
    if (exp.status === 'detonated' || exp.status === 'dud') return;
    const rem = (exp.launchDelaySec || 0) + (exp.fuseSec || 0) - (exp.elapsedSec || 0);
    if (rem > 0 && rem < minRemaining) {
      minRemaining = rem;
    }
  });
  (db.map?.activeBullets || []).forEach((b) => {
    if (b.status !== 'flying') return;
    const rem = (b.impactTimeSec || 0) - (b.elapsedSec || 0);
    if (rem > 0 && rem < minRemaining) {
      minRemaining = rem;
    }
  });

  if (minRemaining !== Infinity) {
    advanceClock(Math.ceil(Math.max(0, minRemaining - 1e-6) * 1000) / 1000, { trigger: 'next_event' });
  } else {
    appState.timelineEventStripDismissed = false;
    appState.lastStepEvents = {
      clockSec: db.clock,
      dtSec: 0,
      trigger: 'next_event',
      empty: true,
      events: [{
        clockSec: db.clock,
        charId: null,
        charName: 'Timeline',
        track: 'system',
        kind: 'none',
        label: 'No Pending Events',
        detail: 'No active decisions, queued actions, moves, stun timers, or in-flight ordnance.'
      }]
    };
    persistAndRefresh();
  }
}


export function bindClockEvents() {
  document.getElementById('btn-step-01').addEventListener('click', () => advanceClock(0.1, { trigger: 'step' }));
  document.getElementById('btn-step-10').addEventListener('click', () => advanceClock(1.0, { trigger: 'step' }));
  document.getElementById('btn-next-event').addEventListener('click', advanceToNextEvent);
  document.getElementById('btn-tl-step-01').addEventListener('click', () => advanceClock(0.1, { trigger: 'step' }));
  document.getElementById('btn-tl-step-10').addEventListener('click', () => advanceClock(1.0, { trigger: 'step' }));
  document.getElementById('btn-tl-next').addEventListener('click', advanceToNextEvent);

  document.getElementById('btn-tl-expand')?.addEventListener('click', () => {
    if (!db.uiPanels) db.uiPanels = {};
    if (db.uiPanels.timelineCollapsed) db.uiPanels.timelineCollapsed = false;
    const nextExp = !Boolean(db.uiPanels.timelineExpanded);
    db.uiPanels.timelineExpanded = nextExp;
    db.uiPanels.timelineCustomSized = nextExp;
    db.uiPanels.timelineHeightPx = nextExp
      ? Math.max(420, Math.min(540, Math.round((window.innerHeight || 900) * 0.56)))
      : 270;
    saveDatabase(db);
    syncDockVisibility();
  });

  document.getElementById('btn-tl-filter-active')?.addEventListener('click', () => {
    if (!db.uiPanels) db.uiPanels = {};
    if (db.uiPanels.timelineCollapsed) db.uiPanels.timelineCollapsed = false;
    db.uiPanels.timelineActiveOnly = !Boolean(db.uiPanels.timelineActiveOnly);
    persistAndRefresh();
  });

  document.getElementById('timeline-toggle-bar').addEventListener('click', () => {
    if (!db.uiPanels) db.uiPanels = {};
    db.uiPanels.timelineCollapsed = !Boolean(db.uiPanels.timelineCollapsed);
    saveDatabase(db);
    syncDockVisibility();
  });

  const resizeHandle = document.getElementById('timeline-resize-handle');
  if (resizeHandle) {
    let dragging = false;
    let startY = 0;
    let startH = 270;
    const onDragMove = (clientY) => {
      const maxH = Math.max(260, Math.round((window.innerHeight || 900) * 0.72));
      const nextH = Math.max(90, Math.min(maxH, Math.round(startH + (startY - clientY))));
      db.uiPanels.timelineHeightPx = nextH;
      db.uiPanels.timelineCustomSized = true;
      db.uiPanels.timelineExpanded = nextH >= 360;
      document.getElementById('timeline-drawer')?.classList.add('is-sized');
      document.documentElement.style.setProperty('--timeline-body-h', nextH + 'px');
      const expBtn = document.getElementById('btn-tl-expand');
      if (expBtn) {
        expBtn.classList.toggle('active', db.uiPanels.timelineExpanded);
        expBtn.textContent = db.uiPanels.timelineExpanded ? 'Compact ⤡' : 'Expand ⤢';
      }
    };
    resizeHandle.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      if (!db.uiPanels) db.uiPanels = {};
      if (db.uiPanels.timelineCollapsed) {
        db.uiPanels.timelineCollapsed = false;
        syncDockVisibility();
      }
      dragging = true;
      startY = e.clientY;
      const bodyEl = document.getElementById('timeline-swimlanes');
      const measuredH = bodyEl ? Math.round(bodyEl.getBoundingClientRect().height) : 0;
      const curVar = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--timeline-body-h'), 10);
      startH = measuredH > 40 ? measuredH : (Number.isFinite(curVar) ? curVar : (db.uiPanels.timelineHeightPx || 270));
      db.uiPanels.timelineHeightPx = startH;
      db.uiPanels.timelineCustomSized = true;
      document.getElementById('timeline-drawer')?.classList.add('is-sized');
      document.documentElement.style.setProperty('--timeline-body-h', startH + 'px');
      try { resizeHandle.setPointerCapture(e.pointerId); } catch (_) { /* noop */ }
      document.body.classList.add('is-resizing-timeline');
    });
    window.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      onDragMove(e.clientY);
    });
    const finishDrag = () => {
      if (!dragging) return;
      dragging = false;
      document.body.classList.remove('is-resizing-timeline');
      saveDatabase(db);
    };
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
  }
}

Object.assign(appHooks, {
  advanceClock,
  getMeleeMatchup,
  executeMeleeOrder,
  applyExplosionAdrenalineStimuli,
  igniteSmokeEffects,
  igniteMolotovEffects,
  applyBlastCoverEffectsForExplosive,
  getCombatantProtForPool
});
