import { saveDatabase } from '../data.js';
import { MELEE_PREP_PRESETS } from '../melee.js';
import { MELEE_TECHNIQUES, getStyleGuardLabel, getStyleGripLabel } from '../martial-arts.js';
import { evaluateMeleeVisibility } from '../visibility.js';
import { getCombatantMotionState, getCombatantTerrainProfile } from '../movement.js';
import {
  buildEffectiveCombatant,
  applyCombatantExertion,
  applyWoundSpecToCombatant,
  computeEffectiveCapabilities,
  getActionSpeedForItem,
  getActionRemainingSec
} from '../medical.js';
import {
  MELEE_LEAD_ACTIONS,
  MELEE_TARGET_REGIONS,
  MELEE_COMMITMENT_PRESETS,
  setCombatantGuard,
  resolveDynamicMeleeExchange
} from '../melee-exchange.js';
import {
  GRAPPLE_ACTIONS,
  findCombatantClinch,
  areCombatantsClinchedTogether,
  createClinchBetween,
  dissolveClinch,
  resolveGrappleAction
} from '../grappling.js';
import {
  renderMeleePanel,
  resolveMeleeWeaponsForCombatant,
  resolveAimCoordsOnEvaluator,
  evaluateMeleeHitToTraumaCard
} from '../ui/melee-panel.js';
import { getCachedSilhouetteEvaluator } from '../ui/target-svg.js';
import { resolveSilhouetteKey } from '../species.js';
import { computeShooterTargetGeometry } from '../map.js';
import {
  appHooks,
  appState,
  consumeStagedAndAdvance,
  db,
  drawMap,
  getCombatantOverrides,
  persistAndRefresh,
  syncDockVisibility,
  togglePanel
} from './state.js';

function ensureMeleePanelState() {
  if (!db.meleePanel || typeof db.meleePanel !== 'object') {
    db.meleePanel = {};
  }
  const mp = db.meleePanel;
  if (!mp.actorId || !db.combatants.some((c) => c.id === mp.actorId)) {
    mp.actorId = db.shooterId || db.combatants.at(0)?.id || null;
  }
  if (!mp.targetId || mp.targetId === mp.actorId || !db.combatants.some((c) => c.id === mp.targetId)) {
    mp.targetId = (db.targetId && db.targetId !== mp.actorId)
      ? db.targetId
      : (db.combatants.find((c) => c.id !== mp.actorId)?.id || null);
  }
  mp.leadAction = mp.leadAction || 'strike';
  mp.techniqueKey = mp.techniqueKey || 'standard';
  mp.attackMode = mp.attackMode || 'thrust';
  mp.swingClock = mp.swingClock || '1:30';
  mp.targetRegion = mp.targetRegion || 'torso';
  mp.commitment = mp.commitment || 'balanced';
  mp.prepType = mp.prepType || 'seme';
  mp.responseMode = mp.responseMode || 'parry';
  mp.defTechKey = mp.defTechKey || 'standard_def';
  mp.footworkIntent = mp.footworkIntent || 'hold';
  mp.grappleAction = mp.grappleAction || 'advance_pos';
  mp.viewMode = mp.viewMode || 'standing';
  return mp;
}

/**
 * Queue a target's reflexive melee defense AT THE FRONT of their actionQueue,
 * delaying any existing actions, moves, and active OODA decision time until resolved.
 */
export function queueTargetMeleeDefenseInFront({
  actor,
  target,
  orderActId = null,
  fallbackDurSec = 0.35,
  label = 'React: Weapon Parry'
} = {}) {
  if (!target) return null;
  let totalLeadSec = Math.max(0.05, Number(fallbackDurSec) || 0.35);
  if (actor) {
    const atkCaps = computeEffectiveCapabilities(actor, db);
    const atkDecRem = actor.decision
      ? Math.max(0, (actor.decision.duration || 0) - (actor.decision.elapsed || 0))
      : 0;
    let queueSec = 0;
    const atkQueue = Array.isArray(actor.actionQueue) ? actor.actionQueue : [];
    for (const item of atkQueue) {
      queueSec += getActionRemainingSec(atkCaps, item);
      if (orderActId && item.id === orderActId) break;
    }
    if (atkDecRem + queueSec > 0.01) {
      totalLeadSec = atkDecRem + queueSec;
    }
  }
  const defCaps = computeEffectiveCapabilities(target, db);
  const defSpd = Math.max(0.2, getActionSpeedForItem(defCaps, { domain: 'melee' }) || 1.0);
  const reactDur = Math.max(0.05, Math.round(totalLeadSec * defSpd * 1000) / 1000);
  target.actionQueue = Array.isArray(target.actionQueue) ? target.actionQueue : [];
  const reactItem = {
    id: 'act_mreact_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
    label,
    duration: reactDur,
    elapsed: 0.0,
    domain: 'melee',
    meleeReaction: true,
    meleeReactionForOrderId: orderActId || null
  };
  target.actionQueue.unshift(reactItem);
  return reactItem;
}

function clearTargetLinkedMeleeReaction(target, orderActId = null, fromClock = false) {
  if (!target || !Array.isArray(target.actionQueue) || target.actionQueue.length === 0) return;
  if (orderActId) {
    const idx = target.actionQueue.findIndex((a) => a.meleeReaction && a.meleeReactionForOrderId === orderActId);
    if (idx >= 0) {
      target.actionQueue.splice(idx, 1);
      return;
    }
  }
  if (!fromClock && target.actionQueue.at(0)?.meleeReaction) {
    target.actionQueue.shift();
  }
}

export function refreshMeleePanelView() {
  const mp = ensureMeleePanelState();
  renderMeleePanel({
    db,
    meleePanelState: mp,
    lastResult: appState.lastMeleePanelResult || null,
    onSetActor(id) {
      if (mp.targetId === id) mp.targetId = mp.actorId;
      mp.actorId = id;
      const cl = areCombatantsClinchedTogether(db.map?.meleeClinches, mp.actorId, mp.targetId);
      mp.viewMode = cl ? 'clinch' : 'standing';
      saveDatabase(db);
      refreshMeleePanelView();
    },
    onSetTarget(id) {
      if (mp.actorId === id) mp.actorId = mp.targetId;
      mp.targetId = id;
      const cl = areCombatantsClinchedTogether(db.map?.meleeClinches, mp.actorId, mp.targetId);
      mp.viewMode = cl ? 'clinch' : 'standing';
      saveDatabase(db);
      refreshMeleePanelView();
    },
    onApplyTrauma(card, customRoll, customKdRoll = null) {
      const vic = db.combatants.find((c) => c.id === card.victimId);
      if (!vic || !card.woundSpec) return;
      const applied = applyWoundSpecToCombatant(vic, card.woundSpec, customRoll, Math.random, db.clock, customKdRoll);
      if (applied) {
        vic.meleePrep = null;
        if (applied.rollResult) {
          const rr = applied.rollResult;
          const kdTag = rr.knockedDown
            ? ` • KNOCKED DOWN Prone (d100=${rr.kdRoll} <= ${rr.kdTargetPct}%)`
            : (rr.kdTargetPct > 0 ? ` • Footing Kept (${rr.kdRoll} > ${rr.kdTargetPct}%)` : '');
          card.appliedText = `d100=${rr.roll} (<= ${rr.effectiveIncapPct}%) → ${rr.label}${kdTag}`;
        } else {
          card.appliedText = 'Wound applied';
        }
      }
      persistAndRefresh();
      drawMap();
      refreshMeleePanelView();
    }
  });
}

function swapMeleeLeadTarget() {
  const mp = ensureMeleePanelState();
  if (!mp.actorId || !mp.targetId) return;
  const prev = mp.actorId;
  mp.actorId = mp.targetId;
  mp.targetId = prev;
  saveDatabase(db);
  refreshMeleePanelView();
}

export function bindMeleePanelEvents() {
  document.getElementById('btn-toggle-melee')?.addEventListener('click', () => {
    togglePanel('melee');
    if (db.uiPanels?.melee) refreshMeleePanelView();
  });
  document.getElementById('btn-hide-melee')?.addEventListener('click', () => togglePanel('melee'));
  document.getElementById('btn-melee-adv')?.addEventListener('click', () => {
    if (!db.uiPanels) db.uiPanels = {};
    db.uiPanels.meleeAdvanced = !Boolean(db.uiPanels.meleeAdvanced);
    saveDatabase(db);
    syncDockVisibility();
    refreshMeleePanelView();
  });
  document.getElementById('btn-ml-swap')?.addEventListener('click', swapMeleeLeadTarget);
  document.getElementById('btn-ml-swap-cta')?.addEventListener('click', swapMeleeLeadTarget);

  document.getElementById('btn-ml-view-standing')?.addEventListener('click', () => {
    ensureMeleePanelState().viewMode = 'standing';
    saveDatabase(db);
    refreshMeleePanelView();
  });
  document.getElementById('btn-ml-view-clinch')?.addEventListener('click', () => {
    ensureMeleePanelState().viewMode = 'clinch';
    saveDatabase(db);
    refreshMeleePanelView();
  });

  const bindField = (id, key, afterFn = null) => {
    const el = document.getElementById(id);
    if (!el) return;
    const ev = el.tagName === 'SELECT' ? 'change' : 'input';
    el.addEventListener(ev, () => {
      const mp = ensureMeleePanelState();
      mp[key] = el.value;
      if (afterFn) afterFn(mp);
      saveDatabase(db);
      refreshMeleePanelView();
    });
  };
  bindField('ml-actor-select', 'actorId', (mp) => {
    if (mp.actorId === mp.targetId) {
      mp.targetId = db.combatants.find((c) => c.id !== mp.actorId)?.id || null;
    }
  });
  bindField('ml-target-select', 'targetId', (mp) => {
    if (mp.targetId === mp.actorId) {
      mp.actorId = db.combatants.find((c) => c.id !== mp.targetId)?.id || null;
    }
  });
  bindField('ml-lead-action', 'leadAction');
  bindField('ml-technique', 'techniqueKey', (mp) => {
    const ts = MELEE_TECHNIQUES[mp.techniqueKey];
    if (ts?.attackModeLock) mp.attackMode = ts.attackModeLock;
    if (ts?.defaultClock) mp.swingClock = ts.defaultClock;
    if (ts?.defaultRegion) mp.targetRegion = ts.defaultRegion;
  });
  bindField('ml-attack-mode', 'attackMode');
  bindField('ml-swing-clock', 'swingClock');
  bindField('ml-target-region', 'targetRegion');
  bindField('ml-commitment', 'commitment');
  bindField('ml-prep-type', 'prepType');
  bindField('ml-response-mode', 'responseMode');
  bindField('ml-def-technique', 'defTechKey');
  bindField('ml-footwork', 'footworkIntent');
  bindField('ml-grapple-action', 'grappleAction');

  // Guard & Grip persistence (instant GM update + optional 0.35s Encounter Clock shift)
  const bindGuardGrip = (elId, isTarget, field) => {
    const el = document.getElementById(elId);
    if (!el) return;
    el.addEventListener('change', () => {
      const mp = ensureMeleePanelState();
      const char = db.combatants.find((c) => c.id === (isTarget ? mp.targetId : mp.actorId));
      if (!char) return;
      const { weapon } = resolveMeleeWeaponsForCombatant(db, char);
      setCombatantGuard(char, {
        guard: field === 'guard' ? el.value : null,
        gripMode: field === 'gripMode' ? el.value : null,
        weapon,
        clockSec: db.clock || 0
      });
      saveDatabase(db);
      refreshMeleePanelView();
    });
  };
  bindGuardGrip('ml-actor-guard', false, 'guard');
  bindGuardGrip('ml-actor-grip', false, 'gripMode');
  bindGuardGrip('ml-target-guard', true, 'guard');
  bindGuardGrip('ml-target-grip', true, 'gripMode');

  document.getElementById('btn-ml-queue-guard')?.addEventListener('click', () => {
    const mp = ensureMeleePanelState();
    const actor = db.combatants.find((c) => c.id === mp.actorId);
    if (!actor) return;
    const { weapon } = resolveMeleeWeaponsForCombatant(db, actor);
    const guardVal = document.getElementById('ml-actor-guard')?.value || actor.meleeState?.guard || 'neutral';
    const gripVal = document.getElementById('ml-actor-grip')?.value || actor.meleeState?.gripMode || 'standard';
    const gLbl = getStyleGuardLabel(guardVal, actor, weapon);
    const grLbl = gripVal !== 'standard' ? ` / ${getStyleGripLabel(gripVal, actor, weapon)}` : '';
    const prevSnap = appHooks.getCombatantOrderSnapshot(actor);
    actor.actionQueue.push({
      id: 'act_guard_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      label: `Shift Guard: ${gLbl}${grLbl}`,
      duration: 0.35,
      elapsed: 0.0,
      domain: 'melee',
      meleeGuardShift: { guard: guardVal, gripMode: gripVal }
    });
    appHooks.applyDecisionForQueuedOrder(actor, prevSnap);
    persistAndRefresh();
    refreshMeleePanelView();
  });

  // Queue Setup (Plain-English Prep) on Encounter Clock
  document.getElementById('btn-ml-queue-prep')?.addEventListener('click', () => {
    const mp = ensureMeleePanelState();
    const actor = db.combatants.find((c) => c.id === mp.actorId);
    const target = db.combatants.find((c) => c.id === mp.targetId);
    const preset = MELEE_PREP_PRESETS[mp.prepType || 'seme'];
    if (!actor || !preset) return;
    const prevSnap = appHooks.getCombatantOrderSnapshot(actor);
    actor.actionQueue.push({
      id: 'act_prep_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      label: 'Melee Setup: ' + preset.label,
      duration: preset.durationSec,
      elapsed: 0.0,
      domain: 'melee',
      meleePrepType: preset.key,
      meleePrepTargetId: preset.key === 'tame' ? null : (target?.id || null)
    });
    appHooks.applyDecisionForQueuedOrder(actor, prevSnap);
    persistAndRefresh();
    refreshMeleePanelView();
  });

  document.getElementById('btn-ml-clear-prep')?.addEventListener('click', () => {
    const mp = ensureMeleePanelState();
    const actor = db.combatants.find((c) => c.id === mp.actorId);
    if (!actor) return;
    actor.meleePrep = null;
    persistAndRefresh();
    refreshMeleePanelView();
  });

  // Shared executor for both instant "Resolve Exchange" and queued Encounter Clock melee orders!
  const executeStandingMeleeAction = async (order, { fromClock = false } = {}) => {
    const mp = ensureMeleePanelState();
    const actor = db.combatants.find((c) => c.id === (order?.attackerId || mp.actorId));
    const target = db.combatants.find((c) => c.id === (order?.defenderId || mp.targetId));
    if (!actor || !target) return null;

    const leadAction = order?.leadAction || mp.leadAction || 'strike';
    const techniqueKey = order?.techniqueKey || mp.techniqueKey || 'standard';
    const attackMode = order?.attackMode || mp.attackMode || 'thrust';
    const swingClock = order?.swingClock || mp.swingClock || '1:30';
    const commitment = order?.commitment || mp.commitment || 'balanced';
    const targetRegion = order?.targetRegion || mp.targetRegion || 'torso';
    const responseMode = order?.responseMode || order?.defenseMode || mp.responseMode || 'parry';
    const defTechKey = order?.defTechKey || mp.defTechKey || 'standard_def';
    const footworkIntent = order?.footworkIntent || mp.footworkIntent || 'hold';

    const { weapon: atkWeapon, shield: atkShield } = resolveMeleeWeaponsForCombatant(db, actor);
    const { weapon: defWeapon, shield: defShield } = resolveMeleeWeaponsForCombatant(db, target);
    const effAtk = buildEffectiveCombatant(actor, db);
    const effDef = buildEffectiveCombatant(target, db);
    const reg = MELEE_TARGET_REGIONS[targetRegion] || MELEE_TARGET_REGIONS.torso;
    let aimXCm = Number.isFinite(order?.xCm) ? order.xCm : reg.xCm;
    let aimYCm = Number.isFinite(order?.yCm) ? order.yCm : reg.yCm;
    try {
      const geo = (actor.pos && target.pos && actor.id !== target.id)
        ? computeShooterTargetGeometry(actor, target)
        : { aspect: 'front' };
      const sil = resolveSilhouetteKey({
        combatant: target,
        simMode: 'melee',
        meleeWeapons: db.meleeWeapons || [],
        shield: defShield
      });
      const evalSvg = await getCachedSilhouetteEvaluator(sil.pathPrefix, geo.aspect || 'front');
      const resolvedAim = resolveAimCoordsOnEvaluator(evalSvg, target, targetRegion);
      aimXCm = resolvedAim.xCm;
      aimYCm = resolvedAim.yCm;
    } catch {
      // Fall back to region coordinates
    }

    const vis = evaluateMeleeVisibility({
      attacker: actor,
      defender: target,
      distanceM: (actor.pos && target.pos) ? Math.hypot(target.pos.xM - actor.pos.xM, target.pos.yM - actor.pos.yM) : 1.0,
      environment: db.environment,
      smokeClouds: db.map?.smokeClouds || [],
      obstacles: db.map?.obstacles || [],
      terrainFeatures: db.map?.terrainFeatures || []
    });

    const res = resolveDynamicMeleeExchange({
      db,
      attacker: actor,
      defender: target,
      effAtk,
      effDef,
      atkWeapon,
      atkShield,
      defWeapon,
      defShield,
      leadAction,
      attackMode,
      swingClock,
      commitment,
      telegraphOverride: Number.isFinite(order?.telegraph) ? order.telegraph : null,
      targetRegion,
      aimXCm,
      aimYCm,
      responseMode,
      footworkIntent,
      techniqueKey,
      defTechKey,
      d100Atk: order?.d100Atk ?? null,
      d100Def: order?.d100Def ?? null,
      visibility: vis,
      motion: {
        atkMotion: getCombatantMotionState(actor, db),
        defMotion: getCombatantMotionState(target, db)
      },
      terrain: {
        atkTerrain: getCombatantTerrainProfile(actor, db),
        defTerrain: getCombatantTerrainProfile(target, db)
      }
    });

    const commitSpec = MELEE_COMMITMENT_PRESETS[commitment] || MELEE_COMMITMENT_PRESETS.balanced;
    applyCombatantExertion(actor, {
      kind: 'melee_strike',
      weaponMassKg: atkWeapon?.massKg || 0.5,
      grip: atkWeapon?.grip || '1h',
      telegraph: commitSpec.telegraph
    }, db);
    if (responseMode !== 'none') {
      applyCombatantExertion(target, { kind: 'melee_defend', defenseMode: responseMode === 'shield' ? 'shield' : 'parry' }, db);
    }

    if (res.primaryHit?.exchange?.recoverySec > 0) {
      const ex = res.primaryHit.exchange;
      if (actor.actionQueue.at(0)?.meleeRecovery) actor.actionQueue.shift();
      const kLbl = ex.recoveryKind === 'whiff' ? 'Whiff' : ex.recoveryKind === 'parried' ? 'Rebound' : 'Guard';
      actor.actionQueue.unshift({
        id: 'act_recov_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
        label: `Recover Guard (${kLbl})`,
        duration: ex.recoverySec,
        elapsed: 0.0,
        meleeRecovery: { kind: ex.recoveryKind || 'contact' }
      });
    }
    // Clear any synced reactive placeholder chip on the defender once the exchange resolves
    clearTargetLinkedMeleeReaction(target, order?.actId || null, fromClock);

    const traumaCards = [];
    if (res.primaryHit) {
      const c1 = await evaluateMeleeHitToTraumaCard({
        db,
        attacker: res.primaryHit.attacker,
        defender: res.primaryHit.defender,
        weapon: res.primaryHit.weapon,
        probs: res.primaryHit.probs,
        exchange: res.primaryHit.exchange,
        aspect: res.situation?.aspect || 'front',
        targetRegion,
        defTechKey
      });
      if (c1) traumaCards.push(c1);
    }
    if (res.counterHit) {
      const c2 = await evaluateMeleeHitToTraumaCard({
        db,
        attacker: res.counterHit.attacker,
        defender: res.counterHit.defender,
        weapon: res.counterHit.weapon,
        probs: res.counterHit.probs,
        exchange: res.counterHit.exchange,
        aspect: 'front',
        targetRegion: 'torso',
        defTechKey: 'standard_def'
      });
      if (c2) traumaCards.push(c2);
    }

    if (fromClock) {
      mp.actorId = actor.id;
      mp.targetId = target.id;
      db.uiPanels.melee = true;
    }
    if (res.enteredClinch) {
      mp.viewMode = 'clinch';
    }

    appState.lastMeleeExchangeMeta = (res.primaryHit || res.counterHit)
      ? {
          primaryHit: res.primaryHit ? {
            attackerId: res.primaryHit.attacker.id,
            defenderId: res.primaryHit.defender.id,
            weapon: res.primaryHit.weapon,
            probs: res.primaryHit.probs,
            exchange: res.primaryHit.exchange,
            aspect: res.situation?.aspect || 'front',
            targetRegion,
            defTechKey
          } : null,
          counterHit: res.counterHit ? {
            attackerId: res.counterHit.attacker.id,
            defenderId: res.counterHit.defender.id,
            weapon: res.counterHit.weapon,
            probs: res.counterHit.probs,
            exchange: res.counterHit.exchange,
            aspect: 'front',
            targetRegion: 'torso',
            defTechKey: 'standard_def'
          } : null
        }
      : null;

    appState.lastMeleePanelResult = {
      summary: res.summary,
      moveNotes: res.moveNotes || [],
      recommendSwap: Boolean(res.recommendSwap),
      traumaCards
    };
    persistAndRefresh();
    drawMap();
    refreshMeleePanelView();
    return res;
  };

  const recalculateLastMeleeTrauma = async () => {
    const meta = appState.lastMeleeExchangeMeta;
    const prev = appState.lastMeleePanelResult;
    if (!meta || !prev) return;
    const nextCards = [];
    for (const spec of [meta.primaryHit, meta.counterHit]) {
      if (!spec) continue;
      const atk = db.combatants.find((c) => c.id === spec.attackerId);
      const def = db.combatants.find((c) => c.id === spec.defenderId);
      if (!atk || !def) continue;
      const c = await evaluateMeleeHitToTraumaCard({
        db,
        attacker: atk,
        defender: def,
        weapon: spec.weapon,
        probs: spec.probs,
        exchange: spec.exchange,
        aspect: spec.aspect,
        targetRegion: spec.targetRegion,
        defTechKey: spec.defTechKey
      });
      if (c) nextCards.push(c);
    }
    if (appState.lastMeleePanelResult === prev) {
      prev.traumaCards = nextCards;
      refreshMeleePanelView();
    }
  };

  const bindMeleeOverride = (elId, prop, parseFn = (v) => v, onEditRecalc = true) => {
    const el = document.getElementById(elId);
    if (!el) return;
    const ev = el.tagName === 'SELECT' ? 'change' : 'input';
    el.addEventListener(ev, () => {
      const mp = ensureMeleePanelState();
      const targetId = mp.targetId;
      if (!targetId) return;
      const ov = getCombatantOverrides(targetId);
      ov[prop] = parseFn(el.value);
      if (targetId === db.targetId) {
        db.terminalOverrides = Object.assign({}, ov);
      }
      saveDatabase(db);
      if (onEditRecalc) recalculateLastMeleeTrauma();
    });
  };
  bindMeleeOverride('ml-override-body-armor', 'bodyArmor', (v) => v || 'character', true);
  bindMeleeOverride('ml-override-helmet', 'helmet', (v) => v || 'character', true);
  bindMeleeOverride('ml-override-shield', 'shieldId', (v) => v || 'character', true);
  bindMeleeOverride('ml-override-aspect', 'meleeAspect', (v) => v || 'auto', true);
  bindMeleeOverride('ml-override-x', 'customXCm', (v) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : null;
  }, true);
  bindMeleeOverride('ml-override-y', 'customYCm', (v) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : null;
  }, true);
  document.getElementById('btn-ml-rerun-terminal')?.addEventListener('click', () => {
    recalculateLastMeleeTrauma();
  });

  // Resolve Standing Exchange Now!
  document.getElementById('btn-ml-resolve')?.addEventListener('click', async () => {
    const atkIn = document.getElementById('ml-atk-d100');
    const defIn = document.getElementById('ml-def-d100');
    const rawA = parseFloat(atkIn?.value);
    const rawD = parseFloat(defIn?.value);
    const d100Atk = Number.isFinite(rawA) && rawA >= 1 && rawA <= 100 ? Math.round(rawA) : null;
    const d100Def = Number.isFinite(rawD) && rawD >= 1 && rawD <= 100 ? Math.round(rawD) : null;
    await executeStandingMeleeAction({ d100Atk, d100Def }, { fromClock: false });
    if (atkIn) atkIn.value = '';
    if (defIn) defIn.value = '';
    if (appState.stagedMeleeOrder?.kind === 'melee') consumeStagedAndAdvance('melee');
  });

  document.getElementById('btn-ml-staged-dismiss')?.addEventListener('click', () => consumeStagedAndAdvance('melee'));

  // Queue ANY Standing Melee Action (Strike, Feint, Press & Close, Beat/Bind, Crash to Clinch) on Encounter Clock
  document.getElementById('btn-ml-queue')?.addEventListener('click', () => {
    const mp = ensureMeleePanelState();
    const actor = db.combatants.find((c) => c.id === mp.actorId);
    const target = db.combatants.find((c) => c.id === mp.targetId);
    if (!actor || !target) return;
    const { weapon: atkWeapon } = resolveMeleeWeaponsForCombatant(db, actor);
    const actKey = mp.leadAction || 'strike';
    const actSpec = MELEE_LEAD_ACTIONS[actKey] || MELEE_LEAD_ACTIONS.strike;
    const reg = MELEE_TARGET_REGIONS[mp.targetRegion || 'torso'] || MELEE_TARGET_REGIONS.torso;
    const commitSpec = MELEE_COMMITMENT_PRESETS[mp.commitment || 'balanced'] || MELEE_COMMITMENT_PRESETS.balanced;
    const isStrike = actKey === 'strike' || actKey === 'feint_strike';
    const techWMult = isStrike ? (MELEE_TECHNIQUES[mp.techniqueKey || 'standard']?.windupMult || 1.0) : 1.0;
    const dur = isStrike
      ? Math.max(0.14, Math.round((0.22 + commitSpec.telegraph * 0.42 + (actKey === 'feint_strike' ? 0.22 : 0)) * techWMult * 100) / 100)
      : (actSpec.durationSec || 0.70);
    const techLbl = mp.techniqueKey && mp.techniqueKey !== 'standard'
      ? (MELEE_TECHNIQUES[mp.techniqueKey]?.shortLabel || mp.techniqueKey)
      : (mp.attackMode === 'swing' ? 'Swing' : 'Thrust');
    const actLabel = isStrike
      ? `Melee ${actKey === 'feint_strike' ? 'Feint ' : ''}${techLbl} (${atkWeapon?.name || 'Melee'})`
      : `Melee: ${actSpec.label}`;
    const prevSnap = appHooks.getCombatantOrderSnapshot(actor);
    const rawAtkD = parseFloat(document.getElementById('ml-atk-d100')?.value);
    const rawDefD = parseFloat(document.getElementById('ml-def-d100')?.value);
    const atkActId = 'act_melee_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
    actor.actionQueue.push({
      id: atkActId,
      label: actLabel,
      duration: dur,
      elapsed: 0.0,
      domain: 'melee',
      meleeOrder: {
        actId: atkActId,
        attackerId: actor.id,
        defenderId: target.id,
        leadAction: actKey,
        techniqueKey: mp.techniqueKey || 'standard',
        attackMode: mp.attackMode || 'thrust',
        swingClock: mp.swingClock || '1:30',
        commitment: mp.commitment || 'balanced',
        responseMode: mp.responseMode || 'parry',
        defTechKey: mp.defTechKey || 'standard_def',
        defenseMode: mp.responseMode || 'parry',
        footworkIntent: mp.footworkIntent || 'hold',
        telegraph: commitSpec.telegraph,
        feint: actKey === 'feint_strike',
        targetRegion: mp.targetRegion || 'torso',
        xCm: reg.xCm,
        yCm: reg.yCm,
        d100Atk: Number.isFinite(rawAtkD) && rawAtkD >= 1 && rawAtkD <= 100 ? Math.round(rawAtkD) : null,
        d100Def: Number.isFinite(rawDefD) && rawDefD >= 1 && rawDefD <= 100 ? Math.round(rawDefD) : null
      }
    });
    appHooks.applyDecisionForQueuedOrder(actor, prevSnap);

    // Queue chosen active defense IN FRONT on target's queue, delaying their OODA & queued actions/moves
    const respKey = mp.responseMode || 'parry';
    const fwKey = mp.footworkIntent || 'hold';
    const hasActiveResponse = respKey !== 'none' || fwKey !== 'hold';
    if (hasActiveResponse) {
      const respLbl = actKey === 'press_close'
        ? (fwKey === 'step_in' ? 'Step In / Circle' : fwKey === 'give_ground' ? 'Give Ground' : 'Hold Measure')
        : (respKey === 'counter_strike' ? 'Counter-Strike (Opposition)' : respKey === 'stop_hit' ? 'Stop-Hit / Trade' : respKey === 'crash_clinch' ? 'Crash Inside' : respKey === 'dodge' ? 'Slip / Evade' : respKey === 'shield' ? 'Shield Block' : 'Weapon Parry');
      queueTargetMeleeDefenseInFront({
        actor,
        target,
        orderActId: atkActId,
        fallbackDurSec: dur,
        label: `React: ${respLbl}`
      });
    }

    persistAndRefresh();
    refreshMeleePanelView();
  });

  // Clinch & Ground Actions
  document.getElementById('btn-ml-enter-clinch')?.addEventListener('click', () => {
    const mp = ensureMeleePanelState();
    if (!mp.actorId || !mp.targetId) return;
    createClinchBetween({ db, controllerId: mp.actorId, targetId: mp.targetId, position: 'standing_tieup' });
    mp.viewMode = 'clinch';
    appState.lastMeleePanelResult = {
      summary: 'Entered Standing Tie-Up Clinch (tokens pulled into close clinch spacing).',
      moveNotes: [],
      recommendSwap: false,
      traumaCards: []
    };
    persistAndRefresh();
    drawMap();
    refreshMeleePanelView();
  });

  document.getElementById('btn-ml-join-clinch')?.addEventListener('click', () => {
    const mp = ensureMeleePanelState();
    if (!mp.actorId || !mp.targetId) return;
    createClinchBetween({ db, controllerId: mp.actorId, targetId: mp.targetId });
    mp.viewMode = 'clinch';
    appState.lastMeleePanelResult = {
      summary: 'Joined active clinch as a 2v1 assistant for combined leverage!',
      moveNotes: [],
      recommendSwap: false,
      traumaCards: []
    };
    persistAndRefresh();
    drawMap();
    refreshMeleePanelView();
  });

  document.getElementById('btn-ml-dissolve-clinch')?.addEventListener('click', () => {
    const mp = ensureMeleePanelState();
    const cl = areCombatantsClinchedTogether(db.map?.meleeClinches, mp.actorId, mp.targetId);
    if (cl) dissolveClinch(db, cl.id);
    mp.viewMode = 'standing';
    persistAndRefresh();
    drawMap();
    refreshMeleePanelView();
  });

  document.getElementById('btn-ml-release-hold')?.addEventListener('click', () => {
    const mp = ensureMeleePanelState();
    const cl = areCombatantsClinchedTogether(db.map?.meleeClinches, mp.actorId, mp.targetId);
    if (cl) cl.activeHold = null;
    persistAndRefresh();
    refreshMeleePanelView();
  });

  const executeGrapple = (actionOverride = null, orderOverride = null) => {
    const mp = ensureMeleePanelState();
    const actorId = orderOverride?.actorId || mp.actorId;
    const targetId = orderOverride?.targetId || mp.targetId;
    const cl = areCombatantsClinchedTogether(db.map?.meleeClinches, actorId, targetId);
    const actor = db.combatants.find((c) => c.id === actorId);
    const target = db.combatants.find((c) => c.id === targetId);
    if (!cl || !actor || !target) return;
    const actKey = actionOverride || orderOverride?.actionKey || mp.grappleAction || 'advance_pos';
    mp.grappleAction = actKey;
    const d100In = document.getElementById('ml-grapple-d100');
    const raw = orderOverride ? orderOverride.d100Roll : parseFloat(d100In?.value);
    const roll = Number.isFinite(raw) && raw >= 1 && raw <= 100 ? Math.round(raw) : null;

    const gRes = resolveGrappleAction({
      db,
      clinch: cl,
      actor: buildEffectiveCombatant(actor, db),
      opponent: buildEffectiveCombatant(target, db),
      actionKey: actKey,
      d100Roll: roll
    });
    if (!orderOverride && d100In) d100In.value = '';
    clearTargetLinkedMeleeReaction(target, orderOverride?.actId || null, Boolean(orderOverride));
    if (orderOverride) {
      mp.actorId = actor.id;
      mp.targetId = target.id;
      db.uiPanels.melee = true;
    }
    mp.viewMode = gRes.dissolved ? 'standing' : 'clinch';

    const traumaCards = [];
    if (gRes.traumaSpec && gRes.traumaTargetId) {
      const vic = db.combatants.find((c) => c.id === gRes.traumaTargetId);
      traumaCards.push({
        id: 'ml_grapple_' + Date.now(),
        victimId: gRes.traumaTargetId,
        victimName: vic?.name || 'Target',
        attackerName: actor.name,
        weaponName: gRes.traumaSpec.label,
        hitZone: gRes.traumaSpec.hitZone,
        energyJ: 0,
        damageType: 'grapple',
        stoppedBy: null,
        incapPct: gRes.traumaSpec.incapPct,
        unconsciousPct: gRes.traumaSpec.unconsciousPct,
        knockdownPct: gRes.traumaSpec.knockdownPct || 0,
        bleedMlSec: (gRes.traumaSpec.bleedPackableMlSec || 0) + (gRes.traumaSpec.bleedInternalMlSec || 0),
        flags: gRes.traumaSpec.flags || [],
        woundSpec: gRes.traumaSpec,
        appliedText: ''
      });
    }

    appState.lastMeleeExchangeMeta = null;
    appState.lastMeleePanelResult = {
      summary: gRes.summary,
      moveNotes: [],
      recommendSwap: !gRes.success,
      traumaCards
    };
    persistAndRefresh();
    drawMap();
    refreshMeleePanelView();
  };

  document.getElementById('btn-ml-grapple-exec')?.addEventListener('click', () => {
    executeGrapple();
    if (appState.stagedMeleeOrder?.kind === 'grapple') consumeStagedAndAdvance('melee');
  });
  document.getElementById('btn-ml-grapple-queue')?.addEventListener('click', () => {
    const mp = ensureMeleePanelState();
    const actor = db.combatants.find((c) => c.id === mp.actorId);
    const target = db.combatants.find((c) => c.id === mp.targetId);
    const cl = areCombatantsClinchedTogether(db.map?.meleeClinches, mp.actorId, mp.targetId);
    if (!actor || !target || !cl) return;
    const actKey = mp.grappleAction || 'advance_pos';
    const actSpec = GRAPPLE_ACTIONS[actKey] || GRAPPLE_ACTIONS.advance_pos;
    const rawGD = parseFloat(document.getElementById('ml-grapple-d100')?.value);
    const prevSnap = appHooks.getCombatantOrderSnapshot(actor);
    const grappleActId = 'act_grapple_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
    const grpDur = actSpec.durationSec || 1.2;
    actor.actionQueue.push({
      id: grappleActId,
      label: 'Grapple: ' + actSpec.label,
      duration: grpDur,
      elapsed: 0.0,
      domain: 'melee',
      grappleOrder: {
        actId: grappleActId,
        actorId: actor.id,
        targetId: target.id,
        actionKey: actKey,
        d100Roll: Number.isFinite(rawGD) && rawGD >= 1 && rawGD <= 100 ? Math.round(rawGD) : null
      }
    });
    appHooks.applyDecisionForQueuedOrder(actor, prevSnap);
    queueTargetMeleeDefenseInFront({
      actor,
      target,
      orderActId: grappleActId,
      fallbackDurSec: grpDur,
      label: 'React: Resist Grapple'
    });
    persistAndRefresh();
    refreshMeleePanelView();
  });
  document.querySelectorAll('#ml-grapple-quick-bar [data-gact]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mp = ensureMeleePanelState();
      mp.grappleAction = btn.dataset.gact;
      const sel = document.getElementById('ml-grapple-action');
      if (sel) sel.value = btn.dataset.gact;
      saveDatabase(db);
      refreshMeleePanelView();
    });
  });

  const syncStagedMeleeBanner = () => {
    const staged = appState.stagedMeleeOrder || null;
    const banner = document.getElementById('ml-staged-banner');
    const txt = document.getElementById('ml-staged-text');
    if (!banner || !txt) return;
    banner.classList.toggle('hidden', !staged);
    if (!staged) return;
    const waitingCount = (appState.pendingReadyOrders || []).filter((o) => o.kind === 'melee' || o.kind === 'grapple').length;
    const waitTag = waitingCount > 0 ? ` (+${waitingCount} queued)` : '';
    const cta = staged.kind === 'grapple' ? 'Execute' : 'Resolve Exchange';
    txt.textContent = `Queued Ready: ${staged.actorName} (${staged.label}) → ${staged.targetName}. Enter player d100 roll(s) if needed, then click ${cta}.${waitTag}`;
  };

  const stageMeleeOrder = (order = null, labelOverride = null) => {
    const ord = order || {};
    const mp = ensureMeleePanelState();
    if (ord.attackerId && db.combatants.some((c) => c.id === ord.attackerId)) mp.actorId = ord.attackerId;
    if (ord.defenderId && db.combatants.some((c) => c.id === ord.defenderId)) mp.targetId = ord.defenderId;
    mp.viewMode = 'standing';
    if (ord.leadAction) mp.leadAction = ord.leadAction;
    if (ord.techniqueKey) mp.techniqueKey = ord.techniqueKey;
    if (ord.attackMode) mp.attackMode = ord.attackMode;
    if (ord.swingClock) mp.swingClock = ord.swingClock;
    if (ord.targetRegion) mp.targetRegion = ord.targetRegion;
    if (ord.commitment) mp.commitment = ord.commitment;
    if (ord.responseMode || ord.defenseMode) mp.responseMode = ord.responseMode || ord.defenseMode;
    if (ord.defTechKey) mp.defTechKey = ord.defTechKey;
    if (ord.footworkIntent) mp.footworkIntent = ord.footworkIntent;

    if (!db.uiPanels) db.uiPanels = {};
    if (!db.uiPanels.vehicles) {
      db.uiPanels.melee = true;
      db.uiPanels.vehicles = false;
    }
    syncDockVisibility();
    refreshMeleePanelView();

    const atkIn = document.getElementById('ml-atk-d100');
    const defIn = document.getElementById('ml-def-d100');
    if (atkIn) atkIn.value = (ord.d100Atk !== null && ord.d100Atk !== undefined) ? String(ord.d100Atk) : '';
    if (defIn) defIn.value = (ord.d100Def !== null && ord.d100Def !== undefined) ? String(ord.d100Def) : '';

    const actor = db.combatants.find((c) => c.id === mp.actorId);
    const target = db.combatants.find((c) => c.id === mp.targetId);
    appState.stagedMeleeOrder = {
      kind: 'melee',
      label: labelOverride || (MELEE_LEAD_ACTIONS[mp.leadAction]?.label || 'Melee Strike'),
      actorName: actor?.name || 'Lead',
      targetName: target?.name || 'Target',
      order: ord
    };
    saveDatabase(db);
    syncStagedMeleeBanner();
    document.getElementById('melee-panel')?.scrollIntoView({ block: 'nearest' });
  };

  const stageGrappleOrder = (order = null, labelOverride = null) => {
    const ord = order || {};
    const mp = ensureMeleePanelState();
    if (ord.actorId && db.combatants.some((c) => c.id === ord.actorId)) mp.actorId = ord.actorId;
    if (ord.targetId && db.combatants.some((c) => c.id === ord.targetId)) mp.targetId = ord.targetId;
    if (ord.actionKey) mp.grappleAction = ord.actionKey;
    mp.viewMode = 'clinch';

    if (!db.uiPanels) db.uiPanels = {};
    if (!db.uiPanels.vehicles) {
      db.uiPanels.melee = true;
      db.uiPanels.vehicles = false;
    }
    syncDockVisibility();
    refreshMeleePanelView();

    const gIn = document.getElementById('ml-grapple-d100');
    if (gIn) gIn.value = (ord.d100Roll !== null && ord.d100Roll !== undefined) ? String(ord.d100Roll) : '';

    const actor = db.combatants.find((c) => c.id === mp.actorId);
    const target = db.combatants.find((c) => c.id === mp.targetId);
    appState.stagedMeleeOrder = {
      kind: 'grapple',
      label: labelOverride || (GRAPPLE_ACTIONS[mp.grappleAction]?.label || 'Grapple'),
      actorName: actor?.name || 'Actor',
      targetName: target?.name || 'Target',
      order: ord
    };
    saveDatabase(db);
    syncStagedMeleeBanner();
    document.getElementById('melee-panel')?.scrollIntoView({ block: 'nearest' });
  };

  appHooks.refreshMeleePanelView = refreshMeleePanelView;
  appHooks.queueTargetMeleeDefenseInFront = queueTargetMeleeDefenseInFront;
  appHooks.syncStagedMeleeBanner = syncStagedMeleeBanner;
  appHooks.stageMeleeOrder = stageMeleeOrder;
  appHooks.stageGrappleOrder = stageGrappleOrder;
  appHooks.executeDynamicMeleeOrder = (order) => executeStandingMeleeAction(order, { fromClock: true });
  appHooks.executeQueuedGrappleOrder = (order) => executeGrapple(order?.actionKey, order);
  appHooks.populateQueuedMeleeTrauma = async ({ attacker, defender, atkWeapon, probs, exchange, aspect = 'front', targetRegion = 'torso', panelResultRef = null }) => {
    const card = await evaluateMeleeHitToTraumaCard({
      db,
      attacker,
      defender,
      weapon: atkWeapon,
      probs,
      exchange,
      aspect,
      targetRegion
    });
    if (card && panelResultRef && appState.lastMeleePanelResult === panelResultRef) {
      panelResultRef.traumaCards = [card];
      refreshMeleePanelView();
    }
  };
}
