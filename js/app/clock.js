import { saveDatabase } from '../data.js';
import {
  evaluateIncendiaryOnCombatant,
  computeBlastOverpressureKpa
} from '../explosives.js';
import { applyBlastDamageToObstacles } from '../cover-damage.js';
import {
  computeMeleeProbabilities,
  resolveMeleeExchange,
  MELEE_PREP_PRESETS
} from '../melee.js';
import { normalizeCombatantMeleeState } from '../melee-exchange.js';
import { stepActiveClinches } from '../grappling.js';
import { stepVehiclesOnClock } from './vehicles-panel.js';
import {
  evaluateMeleeVisibility,
  stepSmokeClouds
} from '../visibility.js';
import { stepCombatantEnvironmentalHazards } from '../hazards.js';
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
  stopActiveBurnOnCombatant
} from '../medical.js';
import {
  isActionPausedByMovement,
  getCombatantMoveRemainingSec,
  getCombatantTerrainProfile,
  getCombatantMotionState,
  stepCombatantMovement
} from '../movement.js';
import { computeShooterTargetGeometry } from '../map.js';
import {
  appHooks,
  appState,
  clearSimState,
  db,
  drawMap,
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
    if (dist <= 24) {
      const add = Math.round(46 * Math.max(0.18, 1 - dist / 26));
      triggerCombatantAdrenaline(c, add, 94);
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
  return applyBlastDamageToObstacles({
    obstacles: db.map?.obstacles || [],
    explosive,
    detonationPos: detPos,
    computeOverpressureFn: (ex, pos, d) => computeBlastOverpressureKpa(ex, pos, d, db.environment)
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

export function advanceClock(deltaSeconds) {
  if (deltaSeconds <= 0) return;
  db.clock = Math.round((db.clock + deltaSeconds) * 1000) / 1000;

  stepIncendiaryPools(deltaSeconds);
  const clinchStepped = stepActiveClinches(db, deltaSeconds);
  stepVehiclesOnClock(deltaSeconds);
  if (Array.isArray(db.map?.smokeClouds)) {
    db.map.smokeClouds = stepSmokeClouds(db.map.smokeClouds, deltaSeconds);
  }

  let meleeCompleted = false;
  let calcSolutionCompleted = false;
  let moveProgressed = false;
  db.combatants.forEach((char) => {
    const caps = computeEffectiveCapabilities(char, db);
    const mvBefore = getCombatantMotionState(char, db);
    const actBefore = char.actionQueue.at(0) || null;
    const terProfile = getCombatantTerrainProfile(char, db);
    const eqWeapon = char.weaponId ? ((db.weapons || []).find((w) => w.id === char.weaponId) || null) : null;
    let execDelta = deltaSeconds;
    if (char.decision) {
      if (!caps.canAct || caps.actionSpeedMult <= 0) {
        if (char.medical?.consciousness === 'dead') char.decision = null;
        execDelta = 0;
      } else {
        const decRem = Math.max(0, (char.decision.duration || 0) - (char.decision.elapsed || 0));
        if (execDelta >= decRem - 0.0001) {
          execDelta = Math.max(0, execDelta - decRem);
          char.decision = null;
        } else {
          char.decision.elapsed = Math.round(((char.decision.elapsed || 0) + execDelta) * 1000) / 1000;
          execDelta = 0;
        }
      }
    }

    const preMove = Array.isArray(char.moveQueue) ? (char.moveQueue.at(0) || null) : null;
    const sprintRem = preMove && preMove.type === 'waypoint' && preMove.pace === 'sprint'
      ? (getCombatantMoveRemainingSec(char, caps, preMove, db.map?.terrainFeatures || []) ?? execDelta)
      : 0;
    const sprintBlockedWindow = preMove && preMove.type === 'waypoint' && preMove.pace === 'sprint'
      ? Math.min(execDelta, sprintRem)
      : 0;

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
        const remActionSec = current.duration - current.elapsed;
        const remRealSec = remActionSec / speedMult;
        if (realTimeLeft >= remRealSec - 0.0001) {
          realTimeLeft -= remRealSec;
          char.actionQueue.shift();
          const lowLbl = String(current.label || '').trim().toLowerCase();
          if (current.treatmentKey) {
            const medTarget = db.combatants.find((t) => t.id === (current.medicalTargetId || char.id));
            if (medTarget) applyMedicalTreatment(medTarget, current.treatmentKey, true);
          } else if (current.extinguishTargetId) {
            const exTarget = db.combatants.find((t) => t.id === current.extinguishTargetId);
            if (exTarget) stopActiveBurnOnCombatant(exTarget);
          } else if (current.meleePrepType) {
            const preset = MELEE_PREP_PRESETS[current.meleePrepType];
            const ttl = preset?.ttlSec || 5.0;
            char.meleePrep = {
              type: current.meleePrepType,
              targetId: current.meleePrepType === 'tame' ? null : (current.meleePrepTargetId || null),
              expiresAtClockSec: Math.round((db.clock + ttl) * 1000) / 1000
            };
            meleeCompleted = true;
          } else if (current.meleeOrder) {
            if (appHooks.executeDynamicMeleeOrder) {
              appHooks.executeDynamicMeleeOrder(current.meleeOrder);
            } else {
              executeMeleeOrder(current.meleeOrder);
            }
            meleeCompleted = true;
          } else if (current.grappleOrder) {
            if (appHooks.executeQueuedGrappleOrder) {
              appHooks.executeQueuedGrappleOrder(current.grappleOrder);
            }
            meleeCompleted = true;
          } else if (current.calcSolution || lowLbl.includes('firing solution') || lowLbl.includes('calc hold')) {
            appHooks.computeAndStoreFiringSolution(char, current.calcSolution || {});
            calcSolutionCompleted = true;
            if (char.id === db.shooterId && db.uiPanels) {
              db.uiPanels.ballistics = true;
            }
          } else if (lowLbl.startsWith('reload')) {
            if (lowLbl.includes('gl') || lowLbl.includes('launcher') || lowLbl.includes('underbarrel')) {
              reloadCombatantGl(char);
            } else {
              reloadCombatantMag(char);
              if (eqWeapon?.weaponCategory === 'crossbow') {
                applyCombatantExertion(char, { kind: 'crossbow_span', drawWeightLbs: eqWeapon.drawWeightLbs }, db);
              }
            }
          } else if (lowLbl.includes('fire grenade launcher') || lowLbl.includes('launch grenade')) {
            applyCombatantExertion(char, { kind: 'gl_fire', impulseNs: 20 }, db);
          } else if (eqWeapon?.weaponCategory === 'crossbow' && lowLbl.includes('span')) {
            reloadCombatantMag(char);
            applyCombatantExertion(char, { kind: 'crossbow_span', drawWeightLbs: eqWeapon.drawWeightLbs }, db);
          } else if (eqWeapon?.weaponCategory === 'bow' && (lowLbl.includes('draw') || lowLbl.includes('loose'))) {
            applyCombatantExertion(char, { kind: 'bow_draw', drawWeightLbs: eqWeapon.drawWeightLbs }, db);
          } else if (lowLbl.includes('throw')) {
            applyCombatantExertion(char, { kind: 'throw', massG: 400 }, db);
          }
        } else {
          current.elapsed = Math.round((current.elapsed + realTimeLeft * speedMult) * 1000) / 1000;
          realTimeLeft = 0;
        }
      }
    }

    if (execDelta > 0.0001) {
      const mvRes = stepCombatantMovement(char, execDelta, db);
      if (mvRes.moved || mvRes.postureChanged) {
        moveProgressed = true;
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
    if (char.meleePrep) {
      if ((char.meleePrep.expiresAtClockSec ?? Infinity) <= db.clock || char.medical?.consciousness !== 'conscious') {
        char.meleePrep = null;
        meleeCompleted = true;
      }
    }
    normalizeCombatantMeleeState(char, db.clock);
  });

  let detonatedId = null;
  let dudImpactId = null;
  (db.map?.activeExplosives || []).forEach((exp) => {
    if (exp.status === 'detonated' || exp.status === 'dud') return;
    exp.elapsedSec = Math.round(((exp.elapsedSec || 0) + deltaSeconds) * 100) / 100;
    const triggerSec = (exp.launchDelaySec || 0) + (exp.fuseSec || 0);
    if (exp.elapsedSec >= triggerSec - 1e-4) {
      exp.elapsedSec = triggerSec;
      if (exp.willBeDud) {
        exp.status = 'dud';
        dudImpactId = exp.id;
      } else {
        exp.status = 'detonated';
        igniteMolotovEffects(exp);
        igniteSmokeEffects(exp);
        applyBlastCoverEffectsForExplosive(exp);
        applyExplosionAdrenalineStimuli(exp);
        detonatedId = exp.id;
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

  persistAndRefresh();
  if (appState.medModalCharId) appHooks.refreshMedicalModalView();
  if (appState.physModalCharId) appHooks.refreshPhysiqueModalView();
  if (db.uiPanels?.vehicles) appHooks.refreshVehiclesView?.();
  const anyBurning = db.combatants.some((c) => (c.medical?.activeBurns || []).length > 0 || (c.medical?.activeHazards || []).length > 0);
  const anyHazTerrain = (db.map?.terrainFeatures || []).some((t) => ['acid_pool', 'electrified_water', 'rad_hotspot', 'cryo_spill', 'bio_sludge'].includes(t.type));
  const anySmoke = (db.map?.smokeClouds || []).length > 0;
  if (detonatedId || dudImpactId || impactedBullet || meleeCompleted || calcSolutionCompleted || moveProgressed || db.simMode === 'explosive' || db.simMode === 'melee' || (db.map?.activeBullets || []).length > 0 || anyBurning || anyHazTerrain || anySmoke) {
    appHooks.refreshBallisticsView();
  } else {
    drawMap();
  }
}

export function advanceToNextEvent() {
  let minRemaining = Infinity;
  db.combatants.forEach((char) => {
    const caps = computeEffectiveCapabilities(char, db);
    if (char.decision) {
      if (caps.canAct && caps.actionSpeedMult > 0) {
        const decRem = (char.decision.duration || 0) - (char.decision.elapsed || 0);
        if (decRem > 0 && decRem < minRemaining) {
          minRemaining = decRem;
        }
      }
    } else {
      const firstMove = Array.isArray(char.moveQueue) ? (char.moveQueue.at(0) || null) : null;
      if (caps.canAct && char.actionQueue.length > 0) {
        const firstAct = char.actionQueue.at(0);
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
    advanceClock(Math.ceil(Math.max(0, minRemaining - 1e-6) * 1000) / 1000);
  }
}


export function bindClockEvents() {
  document.getElementById('btn-step-01').addEventListener('click', () => advanceClock(0.1));
  document.getElementById('btn-step-10').addEventListener('click', () => advanceClock(1.0));
  document.getElementById('btn-next-event').addEventListener('click', advanceToNextEvent);
  document.getElementById('btn-tl-step-01').addEventListener('click', () => advanceClock(0.1));
  document.getElementById('btn-tl-step-10').addEventListener('click', () => advanceClock(1.0));
  document.getElementById('btn-tl-next').addEventListener('click', advanceToNextEvent);

  document.getElementById('timeline-toggle-bar').addEventListener('click', () => {
    if (!db.uiPanels) db.uiPanels = {};
    db.uiPanels.timelineCollapsed = !Boolean(db.uiPanels.timelineCollapsed);
    saveDatabase(db);
    syncDockVisibility();
  });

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
