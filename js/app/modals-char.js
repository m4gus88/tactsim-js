import {
  saveDatabase,
  normalizeInventoryList
} from '../data.js';
import { isArcheryWeapon } from '../archery.js';
import {
  resolveCombatantLauncherSetup,
  UNDERBARREL_PRESETS
} from '../attachments.js';
import { MELEE_PREP_PRESETS } from '../melee.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForAtmosphere
} from '../ai-fill.js';
import { getSpeciesSpec } from '../species.js';
import { applySanityShock } from '../stress.js';
import {
  CONDITION_CATALOG,
  normalizeMedicalState,
  buildCombinedWoundSpec,
  applyWoundSpecToCombatant,
  applyMedicalTreatment,
  resetCombatantMedical,
  clearCombatantConditions,
  addCombatantCondition,
  removeCombatantCondition,
  applyCombatantFatiguePreset,
  setCombatantFatigueValues,
  setCombatantThermalState,
  triggerCombatantAdrenaline,
  healSingleWound,
  resolveSurvivalRoll,
  computeEffectiveCapabilities,
  getActionSpeedForItem,
  buildEffectiveCombatant,
  stopActiveBurnOnCombatant,
  toggleLimbAmputation
} from '../medical.js';
import { resolveFieldTreatmentRoll } from '../clinical-medicine.js';
import { deriveScentProfile } from '../appearance.js';
import { classifyActionDomain, isAimActionItem } from '../inventory.js';
import {
  DECISION_CONTEXT_PRESETS,
  computeDecisionTimeSpec
} from '../decision.js';
import {
  MOVE_PACE_PRESETS,
  computeCombatantMoveSpeedMs
} from '../movement.js';
import {
  evaluateChemicalExposure,
  buildChemicalWoundSpec,
  evaluateElectricShock,
  buildElectricWoundSpec,
  evaluateRadiationExposure,
  applyRadiationDoseToCombatant,
  decontaminateCombatant,
  getCombatantPpeSpec,
  HAZARD_GAS_PRESETS,
  HAZARD_CRYO_PRESETS
} from '../hazards.js';
import {
  renderMedicalModal,
  renderInventoryModal,
  renderPhysiqueModal,
  renderDetectionModal,
  readDetectionModalInputs
} from '../ui.js';
import {
  createDefaultDetectionState,
  normalizeDetectionState
} from '../detection.js';
import { computeCalcSolutionDurationSec } from '../marksmanship.js';
import {
  appHooks,
  appState,
  clearSimState,
  db,
  drawMap,
  getWeaponMagCapacity,
  persistAndRefresh
} from './state.js';

export function getCombatantOrderSnapshot(char) {
  if (!char) return null;
  const actLen = Array.isArray(char.actionQueue) ? char.actionQueue.length : 0;
  const movLen = Array.isArray(char.moveQueue) ? char.moveQueue.length : 0;
  return {
    hadDecision: Boolean(char.decision),
    decStarted: Boolean(char.decision && (char.decision.elapsed || 0) > 0.001),
    wasActionIdle: actLen === 0,
    wasMoveIdle: movLen === 0,
    wasFullyIdle: actLen === 0 && movLen === 0
  };
}

export function getDefaultDecisionContext() {
  const key = db?.map?.decisionContext;
  return DECISION_CONTEXT_PRESETS[key] ? key : 'replan';
}

export function applyDecisionForQueuedOrder(char, prevSnap, contextKey = null) {
  if (!char) return;
  const ctx = DECISION_CONTEXT_PRESETS[contextKey] ? contextKey : getDefaultDecisionContext();
  if (ctx === 'none') return;
  if (prevSnap?.hadDecision && !prevSnap.decStarted) {
    char.decision = computeDecisionTimeSpec({
      combatant: char,
      actionQueue: char.actionQueue,
      moveQueue: char.moveQueue,
      context: ctx,
      environment: db.environment,
      db
    });
    return;
  }
  char.decision = computeDecisionTimeSpec({
    combatant: char,
    actionQueue: char.actionQueue,
    moveQueue: char.moveQueue,
    context: ctx,
    environment: db.environment,
    db
  });
}

export function reconcileDecisionAfterCancel(char) {
  if (!char) return;
  const plannedActs = Array.isArray(char.actionQueue) ? char.actionQueue.filter((a) => !a?.meleeReaction) : [];
  const actLen = plannedActs.length;
  const movLen = Array.isArray(char.moveQueue) ? char.moveQueue.length : 0;
  if (actLen === 0 && movLen === 0) {
    char.decision = null;
    return;
  }
  if (char.decision && (char.decision.elapsed || 0) < 0.001) {
    char.decision = computeDecisionTimeSpec({
      combatant: char,
      actionQueue: plannedActs,
      moveQueue: char.moveQueue,
      context: char.decision.context || getDefaultDecisionContext(),
      environment: db.environment,
      db
    });
  }
}

export function queueMoveWaypointForCombatant(charId, xM, yM, opts = {}) {
  const char = db.combatants.find((c) => c.id === charId);
  if (!char || !Number.isFinite(xM) || !Number.isFinite(yM)) return;
  if (!Array.isArray(char.moveQueue)) char.moveQueue = [];
  const prevSnap = opts.skipDecision ? null : getCombatantOrderSnapshot(char);
  const prevWp = [...char.moveQueue].reverse().find((m) => m && m.type === 'waypoint');
  const startX = prevWp ? prevWp.targetX : (char.pos?.xM || 0);
  const startY = prevWp ? prevWp.targetY : (char.pos?.yM || 0);
  const distM = Math.max(0.05, Math.hypot(xM - startX, yM - startY));
  const pace = MOVE_PACE_PRESETS[opts.pace] ? opts.pace : (db.map?.movePace || 'tactical');
  const autoFace = opts.autoFace !== undefined ? Boolean(opts.autoFace) : (db.map?.moveAutoFace !== false);
  char.moveQueue.push({
    id: 'mov_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
    type: 'waypoint',
    label: (MOVE_PACE_PRESETS[pace]?.shortLabel || 'Move') + ' → (' + xM.toFixed(1) + ', ' + yM.toFixed(1) + ')',
    pace,
    targetX: Math.round(xM * 10) / 10,
    targetY: Math.round(yM * 10) / 10,
    totalDistM: Math.round(distM * 100) / 100,
    coveredM: 0,
    autoFace
  });
  if (!opts.skipDecision) {
    applyDecisionForQueuedOrder(char, prevSnap, opts.decisionContext || null);
  }
  if (char.id === db.shooterId || char.id === db.targetId) {
    clearSimState();
  }
  persistAndRefresh();
  if (db.simMode === 'full' || db.simMode === 'melee') {
    appHooks.refreshBallisticsView();
  }
}

export function resolveCharActionDomain(char, item) {
  const dom = classifyActionDomain(item);
  if (dom === 'shooting' && char?.weaponId) {
    const eqWpn = db.weapons.find((w) => w.id === char.weaponId);
    if (isArcheryWeapon(eqWpn)) return 'archery';
  }
  return dom;
}

export function syncActionModalFields() {
  const charId = document.getElementById('action-combatant-id')?.value;
  const char = db.combatants.find((c) => c.id === charId) || null;
  const track = document.getElementById('action-track-select')?.value || 'action';
  const actFields = document.getElementById('action-track-fields');
  const mvFields = document.getElementById('move-track-fields');
  actFields?.classList.toggle('hidden', track !== 'action');
  mvFields?.classList.toggle('hidden', track !== 'move');
  actFields?.querySelectorAll('input, select').forEach((el) => {
    el.disabled = track !== 'action';
  });
  mvFields?.querySelectorAll('input, select').forEach((el) => {
    el.disabled = track !== 'move';
  });

  const previewActions = Array.isArray(char?.actionQueue) ? [...char.actionQueue] : [];
  const previewMoves = Array.isArray(char?.moveQueue) ? [...char.moveQueue] : [];

  if (track === 'move') {
    const kind = document.getElementById('move-kind-select')?.value || 'waypoint';
    const wpFields = document.getElementById('move-waypoint-fields');
    const posFields = document.getElementById('move-posture-fields');
    const trnFields = document.getElementById('move-turn-fields');
    wpFields?.classList.toggle('hidden', kind !== 'waypoint');
    posFields?.classList.toggle('hidden', kind !== 'posture');
    trnFields?.classList.toggle('hidden', kind !== 'turn');
    wpFields?.querySelectorAll('input, select').forEach((el) => { el.disabled = kind !== 'waypoint'; });
    posFields?.querySelectorAll('input, select').forEach((el) => { el.disabled = kind !== 'posture'; });
    trnFields?.querySelectorAll('input, select').forEach((el) => { el.disabled = kind !== 'turn'; });

    const pace = document.getElementById('move-pace-select')?.value || 'tactical';
    if (kind === 'waypoint') {
      const tx = parseFloat(document.getElementById('move-target-x')?.value);
      const ty = parseFloat(document.getElementById('move-target-y')?.value);
      previewMoves.push({ type: 'waypoint', pace, label: 'Move' });
      const etaEl = document.getElementById('move-eta-preview');
      if (etaEl && char) {
        const prevWp = [...(char.moveQueue || [])].reverse().find((m) => m && m.type === 'waypoint');
        const sx = prevWp ? prevWp.targetX : (char.pos?.xM || 0);
        const sy = prevWp ? prevWp.targetY : (char.pos?.yM || 0);
        const dist = Number.isFinite(tx) && Number.isFinite(ty) ? Math.hypot(tx - sx, ty - sy) : 0;
        const spd = computeCombatantMoveSpeedMs(char, pace, db);
        etaEl.textContent = spd > 0.05
          ? `Speed: ${spd.toFixed(2)} m/s (${char.posture}) • Distance: ${dist.toFixed(1)} m • ETA: ${(dist / spd).toFixed(2)} s`
          : 'Combatant cannot translate (immobilized / unconscious)';
      }
    } else {
      previewMoves.push({ type: kind, label: kind === 'posture' ? 'Posture' : 'Turn' });
      const etaEl = document.getElementById('move-eta-preview');
      if (etaEl && char) {
        const caps = computeEffectiveCapabilities(char, db);
        const mvSpd = Math.max(0.2, caps.speedByDomain?.movement ?? caps.actionSpeedMult ?? 1.0);
        const durEl = document.getElementById(kind === 'posture' ? 'move-posture-duration' : 'move-turn-duration');
        const baseDur = Math.max(0.05, parseFloat(durEl?.value) || 0.5);
        const effDur = baseDur / mvSpd;
        etaEl.textContent = `Effective Clock Time: ${effDur.toFixed(2)} s (Base ${baseDur.toFixed(1)}s @ ${Math.round(mvSpd * 100)}% speed)`;
      }
    }
  } else {
    const lbl = document.getElementById('action-label')?.value.trim() || 'Action';
    const domVal = document.getElementById('action-domain')?.value || 'auto';
    const formEl = document.getElementById('action-form');
    const prepType = formEl?.dataset?.prepType && (lbl.toLowerCase().includes('melee prep') || lbl.toLowerCase().includes('melee setup')) ? formEl.dataset.prepType : null;
    const item = { label: lbl, duration: parseFloat(document.getElementById('action-duration')?.value) || 1.0 };
    if (prepType) item.meleePrepType = prepType;
    item.domain = (domVal && domVal !== 'auto') ? domVal : resolveCharActionDomain(char, item);
    previewActions.push(item);
  }

  const decEl = document.getElementById('decision-time-preview');
  if (decEl && char) {
    const ctxKey = document.getElementById('action-decision-context')?.value || getDefaultDecisionContext();
    let actPrefix = '';
    if (track === 'action') {
      const lastAct = previewActions[previewActions.length - 1];
      const caps = computeEffectiveCapabilities(char, db);
      const actSpd = getActionSpeedForItem(caps, lastAct);
      if (actSpd > 0) {
        actPrefix = `Action Time: ${(lastAct.duration / actSpd).toFixed(2)} s (${Math.round(actSpd * 100)}% spd) • `;
      } else {
        actPrefix = 'Action Time: Blocked (0% spd) • ';
      }
    }
    if (ctxKey === 'none') {
      decEl.textContent = `${actPrefix}OODA Decision: 0.00 s (Instant / GM Bypass)`;
    } else {
      const spec = computeDecisionTimeSpec({
        combatant: char,
        actionQueue: previewActions,
        moveQueue: previewMoves,
        context: ctxKey,
        environment: db.environment,
        db
      });
      decEl.textContent = spec
        ? `${actPrefix}OODA Decision: ${spec.duration.toFixed(2)} s (${spec.domainLabel} • Skill ${spec.skillUsed.toFixed(1)}${spec.isDualTrack ? ' • Dual-Track' : ''})`
        : `${actPrefix}OODA Decision: 0.00 s`;
    }
  }
}

export function openActionModal(charId, initialTrack = 'action') {
  const char = db.combatants.find((c) => c.id === charId);
  if (!char) return;
  document.getElementById('action-modal-title').textContent = 'Queue Action — ' + char.name;
  document.getElementById('action-combatant-id').value = charId;
  const trackSel = document.getElementById('action-track-select');
  if (trackSel) trackSel.value = initialTrack === 'move' ? 'move' : 'action';
  document.getElementById('action-preset').value = '';
  const lblIn = document.getElementById('action-label');
  if (lblIn) {
    lblIn.value = '';
    lblIn.setCustomValidity('');
  }
  const domSel = document.getElementById('action-domain');
  if (domSel) domSel.value = 'auto';
  document.getElementById('action-duration').value = '1.0';

  const prevWp = [...(char.moveQueue || [])].reverse().find((m) => m && m.type === 'waypoint');
  const refX = prevWp ? prevWp.targetX : (char.pos?.xM || 0);
  const refY = prevWp ? prevWp.targetY : (char.pos?.yM || 0);
  const txEl = document.getElementById('move-target-x');
  const tyEl = document.getElementById('move-target-y');
  const paceEl = document.getElementById('move-pace-select');
  const afEl = document.getElementById('move-auto-face-chk');
  const posSel = document.getElementById('move-posture-target');
  const facEl = document.getElementById('move-turn-facing');
  if (txEl) txEl.value = (refX + 3).toFixed(1);
  if (tyEl) tyEl.value = refY.toFixed(1);
  if (paceEl) paceEl.value = db.map?.movePace || 'tactical';
  if (afEl) afEl.checked = db.map?.moveAutoFace !== false;
  if (posSel) {
    const spSpec = getSpeciesSpec(char);
    const caps = computeEffectiveCapabilities(char, db);
    const usable = Array.isArray(caps.usablePostures) ? caps.usablePostures : spSpec.postures;
    [...posSel.options].forEach((opt) => {
      const ok = usable.includes(opt.value);
      opt.hidden = !ok;
      opt.disabled = !ok;
    });
    posSel.value = usable.find((p) => p !== char.posture) || usable[0] || char.posture;
  }
  if (facEl) facEl.value = Math.round(char.pos?.facingDeg || 0);
  const decCtxEl = document.getElementById('action-decision-context');
  if (decCtxEl) decCtxEl.value = getDefaultDecisionContext();

  syncActionModalFields();
  document.getElementById('action-modal').classList.remove('hidden');
}


export function refreshMedicalModalView() {
  if (!appState.medModalCharId) return;
  renderMedicalModal(db, appState.medModalCharId, {
    selectedWoundId: appState.selectedMedWoundId,
    onSelectWound(woundId) {
      appState.selectedMedWoundId = woundId;
      refreshMedicalModalView();
    },
    onHealWound(charId, woundId) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!char) return;
      healSingleWound(char, woundId);
      if (appState.selectedMedWoundId === woundId) {
        const rem = char.medical?.wounds || [];
        appState.selectedMedWoundId = rem.length > 0 ? rem[rem.length - 1].id : null;
      }
      persistAndRefresh();
      drawMap();
    },
    onToggleTreatment(charId, treatmentKey, active, checkCtx = null) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!char) return;
      if (active && checkCtx?.requireCheck) {
        const rollIn = document.getElementById('med-field-d100');
        const rawStr = (rollIn?.value || '').trim();
        const parsedVal = rawStr === '' ? NaN : parseFloat(rawStr);
        const explicitRoll = Number.isFinite(parsedVal) && parsedVal >= 1 && parsedVal <= 100 ? Math.round(parsedVal) : null;
        const res = resolveFieldTreatmentRoll({
          treatmentKey,
          providerSkill: checkCtx.providerSkill,
          kitTier: checkCtx.kitTier,
          isSelfAid: checkCtx.isSelfAid,
          underFire: checkCtx.underFire,
          poorLight: checkCtx.poorLight,
          providerImpairmentPenPct: checkCtx.providerImpairmentPenPct,
          patientShockClass: checkCtx.patientShockClass
        }, explicitRoll);
        if (rollIn) rollIn.value = '';
        char.medical = normalizeMedicalState(char.medical, char);
        char.medical.lastFieldCheckSummary = {
          outcome: res.outcome,
          summary: res.summary
        };
        if (res.applied) {
          applyMedicalTreatment(char, treatmentKey, true, res.quality);
        } else if (res.complication) {
          char.medical.bloodLossMl = Math.min(char.medical.bloodVolumeMaxMl, (char.medical.bloodLossMl || 0) + (res.complication.extraBloodLossMl || 0));
          char.medical.painLoad = Math.min(100, (char.medical.painLoad || 0) + (res.complication.extraPain || 0));
          char.medical = normalizeMedicalState(char.medical, char);
        }
      } else {
        applyMedicalTreatment(char, treatmentKey, active, 1.0);
        if (!active && char.medical) char.medical.lastFieldCheckSummary = null;
      }
      persistAndRefresh();
      refreshMedicalModalView();
      drawMap();
    },
    onQueueTreatment(providerId, targetId, tSpec, checkCtx = null) {
      const provider = db.combatants.find((c) => c.id === providerId);
      const tgt = db.combatants.find((c) => c.id === targetId);
      if (!provider || !tgt || !tSpec) return;
      const prevSnap = getCombatantOrderSnapshot(provider);
      const suffix = providerId !== targetId ? ' → ' + tgt.name : '';
      provider.actionQueue.push({
        id: 'act_med_' + Date.now(),
        label: tSpec.label + suffix,
        duration: tSpec.durationSec,
        elapsed: 0.0,
        domain: 'medical',
        treatmentKey: tSpec.key,
        medicalTargetId: targetId,
        fieldCheckConfig: checkCtx?.requireCheck
          ? {
              requireCheck: true,
              providerSkill: checkCtx.providerSkill,
              kitTier: checkCtx.kitTier,
              isSelfAid: checkCtx.isSelfAid,
              underFire: checkCtx.underFire,
              poorLight: checkCtx.poorLight,
              providerImpairmentPenPct: checkCtx.providerImpairmentPenPct
            }
          : null
      });
      applyDecisionForQueuedOrder(provider, prevSnap);
      persistAndRefresh();
    },
    onStopBurn(charId, burnId = null) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!char) return;
      stopActiveBurnOnCombatant(char, burnId);
      persistAndRefresh();
      refreshMedicalModalView();
      if (db.simMode === 'direct' || db.simMode === 'explosive') appHooks.refreshBallisticsView();
    },
    onQueueExtinguish(charId) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!char) return;
      const prevSnap = getCombatantOrderSnapshot(char);
      char.actionQueue.push({
        id: 'act_ext_' + Date.now(),
        label: 'Drop & Roll (Extinguish)',
        duration: 4.0,
        elapsed: 0.0,
        domain: 'medical',
        extinguishTargetId: charId
      });
      applyDecisionForQueuedOrder(char, prevSnap);
      persistAndRefresh();
      refreshMedicalModalView();
    },
    onToggleLimb(charId, limbKey, amputate) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!char) return;
      toggleLimbAmputation(char, limbKey, amputate);
      if (charId === db.shooterId || charId === db.targetId) clearSimState();
      persistAndRefresh();
      drawMap();
      refreshMedicalModalView();
      appHooks.refreshBallisticsView();
    },
    onRemoveCondition(charId, condId) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!char) return;
      removeCombatantCondition(char, condId);
      persistAndRefresh();
      refreshMedicalModalView();
      drawMap();
      appHooks.refreshBallisticsView();
    }
  });
}

export function openMedicalModal(charId) {
  const char = db.combatants.find((c) => c.id === charId);
  if (!char) return;
  appState.medModalCharId = charId;
  const wounds = char.medical?.wounds || [];
  appState.selectedMedWoundId = wounds.length > 0 ? wounds[wounds.length - 1].id : null;
  refreshMedicalModalView();
  document.getElementById('medical-modal')?.classList.remove('hidden');
}

export function refreshInventoryModalView() {
  if (!appState.invModalCharId) return;
  renderInventoryModal(db, appState.invModalCharId, {
    onChangeEquipped(charId, field, value) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!char) return;
      const allowedFields = new Set([
        'weaponId', 'meleeWeaponId', 'shieldId', 'bodyArmor', 'helmet', 'visionOptic',
        'weaponOptic', 'stockMod', 'gripMod', 'underbarrel', 'muzzleDevice'
      ]);
      if (!allowedFields.has(field)) return;
      const prevWeaponId = char.weaponId;
      char[field] = field === 'weaponId' && !value ? null : value;
      if (field === 'weaponId') {
        if (!char.weaponId) {
          char.ammoInMag = null;
        } else if (char.weaponId !== prevWeaponId) {
          char.ammoInMag = getWeaponMagCapacity(char.weaponId);
          const newW = (db.weapons || []).find((w) => w.id === char.weaponId);
          if (newW?.weaponCategory === 'launcher') {
            char.glAmmoId = newW.launcherCaliber === 'vog25' ? 'exp_vog25' : 'exp_40mm_he';
          }
        }
      }
      if (field === 'underbarrel') {
        const ub = UNDERBARREL_PRESETS[value];
        if (ub && ub.glSpec) {
          char.glRoundsLeft = ub.glSpec.magCapacity || 1;
          char.glAmmoId = ub.glSpec.caliber === 'vog25' ? 'exp_vog25' : 'exp_40mm_he';
        }
      }
      if (charId === db.shooterId || charId === db.targetId) {
        clearSimState();
      }
      appHooks.syncTargetControls();
      persistAndRefresh();
      appHooks.refreshBallisticsView();
    },
    onUpdateItem(charId, itemId, patch) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!char) return;
      char.inventory = normalizeInventoryList(char.inventory);
      const item = char.inventory.find((it) => it.id === itemId);
      if (!item) return;
      if (patch.name !== undefined) item.name = String(patch.name).trim() || item.name;
      if (Number.isFinite(patch.qty) && patch.qty > 0) item.qty = Math.round(patch.qty * 100) / 100;
      if (Number.isFinite(patch.weightKg) && patch.weightKg >= 0) item.weightKg = Math.round(patch.weightKg * 1000) / 1000;
      persistAndRefresh();
    },
    onRemoveItem(charId, itemId) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!char) return;
      char.inventory = normalizeInventoryList(char.inventory).filter((it) => it.id !== itemId);
      persistAndRefresh();
    },
    onEditEquipped(charId, targetTab, itemId) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!char || !targetTab || !itemId) return;
      appState.invModalCharId = null;
      document.getElementById('inventory-modal')?.classList.add('hidden');
      appHooks.openDataManagerAt?.(targetTab, itemId, {
        kind: 'inventory',
        combatantId: charId,
        label: 'Inventory — ' + char.name
      });
    }
  });
}

export function openInventoryModal(charId) {
  const char = db.combatants.find((c) => c.id === charId);
  if (!char) return;
  appState.invModalCharId = charId;
  refreshInventoryModalView();
  document.getElementById('inventory-modal')?.classList.remove('hidden');
}

export function refreshPhysiqueModalView() {
  if (!appState.physModalCharId) return;
  renderPhysiqueModal(db, appState.physModalCharId);
}

export function openPhysiqueModal(charId) {
  const char = db.combatants.find((c) => c.id === charId);
  if (!char) return;
  appState.physModalCharId = charId;
  refreshPhysiqueModalView();
  document.getElementById('physique-modal')?.classList.remove('hidden');
}


export function bindCharModalsEvents() {
  let atmAiBusy = false;
  let atmAiStatus = { msg: '', kind: '' };

  const syncAtmAiUi = () => {
    const cfg = loadAiConfig();
    const keyIn = document.getElementById('atm-ai-key-input');
    const modIn = document.getElementById('atm-ai-model-input');
    if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
    if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
    const badge = document.getElementById('atm-ai-key-status');
    if (badge) {
      badge.textContent = cfg.apiKey ? `Key Ready (${cfg.model})` : 'API Key Needed';
      badge.classList.toggle('is-ready', Boolean(cfg.apiKey));
    }
    const fillBtn = document.getElementById('btn-atm-ai-fill');
    if (fillBtn) {
      fillBtn.disabled = Boolean(atmAiBusy);
      fillBtn.textContent = atmAiBusy ? 'Querying...' : 'Autofill Weather';
    }
    const st = document.getElementById('atm-ai-status');
    if (st) {
      if (!atmAiStatus.msg) {
        st.classList.add('hidden');
        st.textContent = '';
      } else {
        st.classList.remove('hidden', 'is-ok', 'is-err');
        if (atmAiStatus.kind === 'ok') st.classList.add('is-ok');
        if (atmAiStatus.kind === 'err') st.classList.add('is-err');
        st.textContent = atmAiStatus.msg;
      }
    }
  };

  const openAtmosphereModal = () => {
    appHooks.syncEnvStateToDom();
    syncAtmAiUi();
    document.getElementById('atmosphere-modal')?.classList.remove('hidden');
  };
  const closeAtmosphereModal = () => {
    document.getElementById('atmosphere-modal')?.classList.add('hidden');
  };
  document.getElementById('btn-open-atmosphere')?.addEventListener('click', openAtmosphereModal);
  document.getElementById('btn-close-atmosphere')?.addEventListener('click', closeAtmosphereModal);
  document.getElementById('btn-done-atmosphere')?.addEventListener('click', closeAtmosphereModal);

  document.getElementById('btn-atm-ai-settings')?.addEventListener('click', () => {
    document.getElementById('atm-ai-settings')?.classList.toggle('hidden');
    syncAtmAiUi();
  });
  document.getElementById('btn-atm-ai-save-cfg')?.addEventListener('click', () => {
    const apiKey = document.getElementById('atm-ai-key-input')?.value || '';
    const model = document.getElementById('atm-ai-model-input')?.value || '';
    saveAiConfig({ apiKey, model });
    document.getElementById('atm-ai-settings')?.classList.add('hidden');
    atmAiStatus = { msg: apiKey.trim() ? 'Gemini API settings saved locally.' : 'Saved model (no API key set).', kind: 'ok' };
    syncAtmAiUi();
  });
  document.getElementById('btn-atm-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    const keyIn = document.getElementById('atm-ai-key-input');
    if (keyIn) keyIn.value = '';
    atmAiStatus = { msg: 'Stored Gemini API key cleared.', kind: 'ok' };
    syncAtmAiUi();
  });

  const runAtmAutofill = async () => {
    if (atmAiBusy) return;
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('atm-ai-settings')?.classList.remove('hidden');
      atmAiStatus = { msg: 'Add your Gemini API key in API Settings first.', kind: 'err' };
      syncAtmAiUi();
      return;
    }
    const query = (document.getElementById('atm-ai-query')?.value || '').trim();
    if (!query) {
      atmAiStatus = { msg: 'Enter a location, season, time of day, or weather condition first.', kind: 'err' };
      syncAtmAiUi();
      return;
    }
    atmAiBusy = true;
    atmAiStatus = { msg: `Querying ${cfg.model} for "${query}"...`, kind: '' };
    syncAtmAiUi();
    try {
      const res = await queryGeminiForAtmosphere({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      db.environment = Object.assign({}, db.environment || {}, res.environment);
      appHooks.syncEnvStateToDom();
      saveDatabase(db);
      appHooks.refreshBallisticsView();
      drawMap();
      atmAiStatus = { msg: res.notes || 'Atmospheric parameters updated.', kind: 'ok' };
    } catch (err) {
      atmAiStatus = { msg: err.message || 'Gemini autofill failed.', kind: 'err' };
    } finally {
      atmAiBusy = false;
      syncAtmAiUi();
    }
  };
  document.getElementById('btn-atm-ai-fill')?.addEventListener('click', runAtmAutofill);
  document.getElementById('atm-ai-query')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runAtmAutofill();
    }
  });

  const openDetectionModal = () => {
    db.detectionCalc = normalizeDetectionState(db.detectionCalc);
    renderDetectionModal(db.detectionCalc);
    document.getElementById('detection-modal')?.classList.remove('hidden');
  };
  const closeDetectionModal = () => {
    document.getElementById('detection-modal')?.classList.add('hidden');
  };
  const updateDetectionFromModal = () => {
    db.detectionCalc = readDetectionModalInputs(db.detectionCalc);
    saveDatabase(db);
    renderDetectionModal(db.detectionCalc);
  };
  document.getElementById('btn-open-detection')?.addEventListener('click', openDetectionModal);
  document.getElementById('btn-close-detection')?.addEventListener('click', closeDetectionModal);
  document.getElementById('btn-done-detection')?.addEventListener('click', closeDetectionModal);
  document.getElementById('btn-det-reset')?.addEventListener('click', () => {
    db.detectionCalc = createDefaultDetectionState();
    saveDatabase(db);
    renderDetectionModal(db.detectionCalc);
  });
  document.getElementById('btn-det-roll')?.addEventListener('click', () => {
    const roll = Math.floor(Math.random() * 100) + 1;
    const rollIn = document.getElementById('det-d100-input');
    if (rollIn) rollIn.value = String(roll);
    db.detectionCalc = readDetectionModalInputs(db.detectionCalc);
    db.detectionCalc.d100Roll = roll;
    saveDatabase(db);
    renderDetectionModal(db.detectionCalc);
  });
  document.getElementById('btn-det-pull-scene')?.addEventListener('click', () => {
    const obs = db.combatants.find((c) => c.id === db.shooterId) || db.combatants.at(0) || null;
    const subj = db.combatants.find((c) => c.id === db.targetId) || null;
    const { geometry, environment } = appHooks.getWorkbenchGeometryAndEnv();
    const cur = normalizeDetectionState(db.detectionCalc);
    if (environment) {
      cur.ambientLight = environment.ambientLight || cur.ambientLight;
      cur.visibilityM = Number.isFinite(environment.visibilityM) ? environment.visibilityM : cur.visibilityM;
      cur.tempC = Number.isFinite(environment.tempC) ? environment.tempC : cur.tempC;
      cur.humidityPct = Number.isFinite(environment.humidityPct) ? environment.humidityPct : cur.humidityPct;
    }
    if (Number.isFinite(geometry?.rangeM)) cur.rangeM = Math.max(0.5, Math.round(geometry.rangeM));
    if (obs) {
      cur.visionOptic = obs.visionOptic || 'none';
      cur.observerSpecies = ['canine', 'feline'].includes(obs.species) ? 'canine' : obs.species === 'deer' ? 'deer' : 'human';
      cur.perceptionSkill = Number.isFinite(obs.marksmanship) ? obs.marksmanship : 5;
    }
    if (subj) {
      if (subj.species === 'canine') cur.targetProfile = 'canine';
      else if (subj.species === 'bear') cur.targetProfile = 'bear';
      else if (subj.species === 'horse') cur.targetProfile = 'horse';
      else cur.targetProfile = subj.posture === 'Prone' ? 'prone' : subj.posture === 'Crouched' ? 'crouched' : 'standing';
      const mv = subj.moveQueue?.at(0);
      cur.pace = mv?.type === 'waypoint' ? (mv.pace === 'sprint' ? 'sprint' : mv.pace === 'tactical' ? 'tactical' : 'walk') : 'stationary';
      cur.heavyGearRattle = Boolean(subj.bodyArmor && subj.bodyArmor !== 'none' && subj.bodyArmor !== 'kevlar_iiia');
      cur.subjectOdor = deriveScentProfile(subj);
      const subjLauncher = resolveCombatantLauncherSetup(subj, db.weapons);
      if (subj.muzzleDevice === 'suppressor') {
        cur.noiseSource = 'suppressed_super';
      } else if (subjLauncher) {
        cur.noiseSource = 'gl_launch';
      } else if (cur.pace !== 'stationary') {
        cur.noiseSource = 'footsteps';
      } else {
        cur.noiseSource = 'none';
      }
    }
    db.detectionCalc = normalizeDetectionState(cur);
    saveDatabase(db);
    renderDetectionModal(db.detectionCalc);
  });
  document.getElementById('detection-modal')?.querySelectorAll('input, select').forEach((el) => {
    const ev = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(ev, updateDetectionFromModal);
  });

  document.getElementById('btn-close-action').addEventListener('click', () => {
    document.getElementById('action-modal').classList.add('hidden');
  });

  const switchCombatantModal = (fromField, fromModalId, openTargetFn) => {
    const cid = appState[fromField];
    appState[fromField] = null;
    document.getElementById(fromModalId)?.classList.add('hidden');
    if (cid) openTargetFn(cid);
  };

  document.getElementById('btn-close-medical')?.addEventListener('click', () => {
    appState.medModalCharId = null;
    document.getElementById('medical-modal')?.classList.add('hidden');
  });
  document.getElementById('btn-med-open-inv')?.addEventListener('click', () => switchCombatantModal('medModalCharId', 'medical-modal', openInventoryModal));
  document.getElementById('btn-med-open-physique')?.addEventListener('click', () => switchCombatantModal('medModalCharId', 'medical-modal', openPhysiqueModal));
  document.getElementById('btn-med-open-clinical')?.addEventListener('click', () => {
    const cid = appState.medModalCharId;
    appState.medModalCharId = null;
    document.getElementById('medical-modal')?.classList.add('hidden');
    appHooks.openClinicalModalForCombatant?.(cid);
  });
  ['med-provider-select', 'med-field-require-check', 'med-field-skill', 'med-field-kit', 'med-field-under-fire', 'med-field-poor-light'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    const ev = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(ev, () => refreshMedicalModalView());
  });

  document.getElementById('btn-close-inventory')?.addEventListener('click', () => {
    appState.invModalCharId = null;
    document.getElementById('inventory-modal')?.classList.add('hidden');
  });
  document.getElementById('btn-inv-open-sheet')?.addEventListener('click', () => {
    const cid = appState.invModalCharId;
    const char = db.combatants.find((c) => c.id === cid);
    if (!cid || !char) return;
    appState.invModalCharId = null;
    document.getElementById('inventory-modal')?.classList.add('hidden');
    appHooks.openDataManagerAt?.('characters', cid, {
      kind: 'inventory',
      combatantId: cid,
      label: 'Inventory — ' + char.name
    });
  });
  document.getElementById('btn-inv-open-physique')?.addEventListener('click', () => switchCombatantModal('invModalCharId', 'inventory-modal', openPhysiqueModal));
  document.getElementById('btn-inv-open-med')?.addEventListener('click', () => switchCombatantModal('invModalCharId', 'inventory-modal', openMedicalModal));

  document.getElementById('btn-close-physique')?.addEventListener('click', () => {
    appState.physModalCharId = null;
    document.getElementById('physique-modal')?.classList.add('hidden');
  });
  document.getElementById('btn-phys-open-inv')?.addEventListener('click', () => switchCombatantModal('physModalCharId', 'physique-modal', openInventoryModal));
  document.getElementById('btn-phys-open-med')?.addEventListener('click', () => switchCombatantModal('physModalCharId', 'physique-modal', openMedicalModal));

  document.getElementById('inv-add-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const char = db.combatants.find((c) => c.id === appState.invModalCharId);
    if (!char) return;
    const nameEl = document.getElementById('inv-item-name');
    const qtyEl = document.getElementById('inv-item-qty');
    const wtEl = document.getElementById('inv-item-weight');
    const name = nameEl?.value.trim();
    const qty = parseFloat(qtyEl?.value);
    const weightKg = parseFloat(wtEl?.value);
    if (!name || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(weightKg) || weightKg < 0) return;
    char.inventory = normalizeInventoryList(char.inventory);
    char.inventory.push({
      id: 'inv_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      name,
      qty: Math.round(qty * 100) / 100,
      weightKg: Math.round(weightKg * 1000) / 1000
    });
    if (nameEl) {
      nameEl.value = '';
      nameEl.focus();
    }
    if (qtyEl) qtyEl.value = '1';
    persistAndRefresh();
  });

  document.getElementById('btn-med-reset-heal')?.addEventListener('click', () => {
    const char = db.combatants.find((c) => c.id === appState.medModalCharId);
    if (!char) return;
    resetCombatantMedical(char);
    appState.selectedMedWoundId = null;
    persistAndRefresh();
    refreshMedicalModalView();
    drawMap();
    appHooks.refreshBallisticsView();
  });

  document.getElementById('btn-med-clear-conds')?.addEventListener('click', () => {
    const char = db.combatants.find((c) => c.id === appState.medModalCharId);
    if (!char) return;
    clearCombatantConditions(char);
    persistAndRefresh();
    refreshMedicalModalView();
    drawMap();
    appHooks.refreshBallisticsView();
  });

  document.getElementById('med-cond-type')?.addEventListener('change', (e) => {
    const spec = CONDITION_CATALOG[e.target.value];
    if (!spec) return;
    const chrEl = document.getElementById('med-cond-chronic');
    const hrsEl = document.getElementById('med-cond-hours');
    if (chrEl) chrEl.checked = Boolean(spec.defaultChronic);
    if (hrsEl) {
      hrsEl.disabled = Boolean(spec.defaultChronic);
      if (!spec.defaultChronic && spec.defaultHours > 0) hrsEl.value = String(spec.defaultHours);
    }
  });

  document.getElementById('med-cond-chronic')?.addEventListener('change', (e) => {
    const hrsEl = document.getElementById('med-cond-hours');
    if (hrsEl) hrsEl.disabled = Boolean(e.target.checked);
  });

  document.getElementById('med-haz-kind')?.addEventListener('change', () => {
    refreshMedicalModalView();
  });

  document.getElementById('btn-med-decon-now')?.addEventListener('click', () => {
    const char = db.combatants.find((c) => c.id === appState.medModalCharId);
    if (!char) return;
    const removed = decontaminateCombatant(char);
    applyMedicalTreatment(char, 'deconWash', true);
    const outEl = document.getElementById('med-haz-readout');
    if (outEl) {
      outEl.textContent = `Flushed & decontaminated ${char.name} (${removed} surface contaminant(s) removed).`;
      outEl.dataset.hasCustomMsg = '1';
    }
    persistAndRefresh();
    drawMap();
    appHooks.refreshBallisticsView();
  });

  document.getElementById('btn-med-apply-hazard')?.addEventListener('click', () => {
    const char = db.combatants.find((c) => c.id === appState.medModalCharId);
    if (!char) return;
    const kind = document.getElementById('med-haz-kind')?.value || 'chemical';
    const presetKey = document.getElementById('med-haz-preset')?.value;
    const zoneName = document.getElementById('med-haz-zone')?.value || 'Legs';
    const paramVal = Math.max(0.05, parseFloat(document.getElementById('med-haz-param')?.value) || 5.0);
    const d100Raw = parseFloat(document.getElementById('med-haz-d100')?.value);
    const customRoll = Number.isFinite(d100Raw) && d100Raw >= 1 && d100Raw <= 100 ? Math.round(d100Raw) : null;
    const outEl = document.getElementById('med-haz-readout');
    let msg = '';

    char.medical = normalizeMedicalState(char.medical, char);

    if (kind === 'chemical') {
      const chem = evaluateChemicalExposure({
        agentKey: presetKey || 'sulfuric_acid',
        durationSec: paramVal,
        coverageMode: 'region',
        zoneName,
        target: char,
        unwashed: true
      });
      const spec = buildChemicalWoundSpec(chem);
      const res = applyWoundSpecToCombatant(char, spec, customRoll, Math.random, db.clock);
      if (chem.unwashed) {
        if (!Array.isArray(char.medical.activeHazards)) char.medical.activeHazards = [];
        char.medical.activeHazards.push({
          id: 'hz_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
          sourceId: 'manual_gm',
          kind: 'chemical',
          agentKey: chem.agentKey,
          label: chem.agentLabel,
          zoneName,
          concentration: 1.0,
          coverageMode: 'region',
          elapsedSec: paramVal
        });
      }
      msg = `${chem.agentLabel} → ${chem.degreeLabel} (${chem.tbsaPct}% TBSA) • Incap Roll ${res?.rollResult?.roll ?? '?'}: ${res?.rollResult?.label ?? 'Applied'}`;
    } else if (kind === 'electric') {
      const elec = evaluateElectricShock({
        presetKey: presetKey || 'mains_230',
        durationSec: paramVal,
        target: char
      });
      const spec = buildElectricWoundSpec(elec);
      const res = applyWoundSpecToCombatant(char, spec, customRoll, Math.random, db.clock);
      if (spec.cardiacAdd >= 0.4) char.medical.cardiacLoad = Math.min(1, (char.medical.cardiacLoad || 0) + spec.cardiacAdd);
      if (char.medical.consciousness === 'conscious') {
        char.medical.consciousness = 'stunned';
        char.medical.stunRemainingSec = Math.max(char.medical.stunRemainingSec || 0, elec.stunSec);
      }
      msg = `${elec.label}: ${elec.currentMa} mA (${elec.zoneClass}) • VFib Risk ${elec.vFibProbPct}% • ${res?.rollResult?.label ?? 'Stunned'}`;
    } else if (kind === 'radiation') {
      const rad = evaluateRadiationExposure({
        doseGy: paramVal,
        alphaBetaDust: presetKey !== 'damaged_isotope',
        target: char
      });
      const applied = applyRadiationDoseToCombatant(char, rad, db.clock);
      msg = `+${rad.addedGy.toFixed(2)} Gy → Total ${(applied?.totalGy ?? char.medical.radiationDoseGy).toFixed(2)} Gy (${applied?.arsPhase || rad.arsPhase})`;
    } else if (kind === 'toxic_gas') {
      const gas = HAZARD_GAS_PRESETS[presetKey] || HAZARD_GAS_PRESETS.riot_cs;
      const ppe = getCombatantPpeSpec(char);
      const ct = gas.nominalMgM3 * (paramVal / 60) * ppe.gasPen;
      if (gas.category === 'riot') {
        if (!ppe.eyeSeal || ppe.gasPen > 0.05) {
          addCombatantCondition(char, { type: 'chem_ocular_irritation', severity: 'severe', isChronic: false, remainingHours: 0.45 }, db.clock);
        }
        msg = `${gas.label} (${paramVal}s): PPE ${ppe.shortLabel} (${!ppe.eyeSeal ? 'Eye irritation applied' : 'Eyes sealed'})`;
      } else if (gas.category === 'choking') {
        const addP = Math.min(0.8, (ct / Math.max(5, gas.ict50MgMinM3)) * 0.25);
        char.medical.pneumoSeverity = Math.min(0.95, (char.medical.pneumoSeverity || 0) + addP);
        msg = `${gas.label} (${paramVal}s): Airway/Alveolar edema +${Math.round(addP * 100)}%`;
      } else if (gas.category === 'asphyxiant') {
        const tox = Math.min(0.95, (ct / Math.max(20, gas.ict50MgMinM3)) * 0.55);
        char.medical.hypoxiaPoisonLoad = Math.min(1, (char.medical.hypoxiaPoisonLoad || 0) + tox);
        if (tox > 0.05) addCombatantCondition(char, { type: 'co_cyanide_hypoxia', severity: char.medical.hypoxiaPoisonLoad > 0.5 ? 'severe' : 'moderate', isChronic: false, remainingHours: 2.0 }, db.clock);
        msg = `${gas.label} (${paramVal}s): Cellular Hypoxia load ${Math.round(char.medical.hypoxiaPoisonLoad * 100)}%`;
      } else if (gas.category === 'nerve') {
        const effPen = Math.max(ppe.gasPen, gas.key === 'nerve_vx' ? ppe.chemAtten * 0.35 : 0);
        const nerveCt = gas.nominalMgM3 * (paramVal / 60) * effPen;
        const addN = Math.min(1.0, (nerveCt / Math.max(2, gas.ict50MgMinM3)) * 0.75);
        char.medical.nerveToxLoad = Math.min(1, (char.medical.nerveToxLoad || 0) + addN);
        char.medical.pneumoSeverity = Math.min(0.95, (char.medical.pneumoSeverity || 0) + addN * 0.45);
        if (char.medical.nerveToxLoad > 0.05) addCombatantCondition(char, { type: 'nerve_poisoning', severity: char.medical.nerveToxLoad > 0.5 ? 'severe' : 'moderate', isChronic: false, remainingHours: 4.0 }, db.clock);
        msg = `${gas.label} (${paramVal}s): Nerve burden ${Math.round(char.medical.nerveToxLoad * 100)}% (PPE ${ppe.shortLabel})`;
      }
    } else if (kind === 'cryo') {
      const cryo = HAZARD_CRYO_PRESETS[presetKey] || HAZARD_CRYO_PRESETS.ln2_spill;
      const ppe = getCombatantPpeSpec(char);
      const dropC = Math.min(6.0, 0.35 * paramVal * ppe.frostAtten);
      setCombatantThermalState(char, { coreTempC: Math.max(24, (char.medical.coreTempC ?? 37.0) - dropC) });
      if (ppe.frostAtten > 0.45) {
        addCombatantCondition(char, { type: 'frostbite_injury', severity: paramVal >= 8 ? 'severe' : 'moderate', isChronic: false, remainingHours: 6.0 }, db.clock);
      }
      msg = `${cryo.label} (${paramVal}s): Core -${dropC.toFixed(1)}°C (${zoneName} frostbite)`;
    }

    char.medical = normalizeMedicalState(char.medical, char);
    if (outEl) {
      outEl.textContent = msg;
      outEl.dataset.hasCustomMsg = '1';
    }
    persistAndRefresh();
    drawMap();
    appHooks.refreshBallisticsView();
  });

  document.getElementById('btn-med-add-cond')?.addEventListener('click', () => {
    const char = db.combatants.find((c) => c.id === appState.medModalCharId);
    if (!char) return;
    const type = document.getElementById('med-cond-type')?.value;
    const severity = document.getElementById('med-cond-sev')?.value || 'moderate';
    const isChronic = Boolean(document.getElementById('med-cond-chronic')?.checked);
    const hours = parseFloat(document.getElementById('med-cond-hours')?.value);
    addCombatantCondition(char, { type, severity, hours, isChronic });
    persistAndRefresh();
    refreshMedicalModalView();
    drawMap();
    appHooks.refreshBallisticsView();
  });

  const refreshAfterFatigueEdit = () => {
    persistAndRefresh();
    refreshMedicalModalView();
    drawMap();
    if (db.simMode === 'melee' || db.simMode === 'full') {
      appHooks.refreshBallisticsView();
    }
  };
  document.querySelectorAll('[data-fatigue-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const char = db.combatants.find((c) => c.id === appState.medModalCharId);
      if (!char) return;
      applyCombatantFatiguePreset(char, btn.dataset.fatiguePreset);
      refreshAfterFatigueEdit();
    });
  });
  document.getElementById('btn-med-adr-surge')?.addEventListener('click', () => {
    const char = db.combatants.find((c) => c.id === appState.medModalCharId);
    if (!char) return;
    triggerCombatantAdrenaline(char, 40, 100);
    refreshAfterFatigueEdit();
  });
  [
    ['med-fat-aero-input', 'aerobicFatiguePct'],
    ['med-fat-ana-input', 'anaerobicReservePct'],
    ['med-fat-adr-input', 'adrenalinePct']
  ].forEach(([elId, field]) => {
    document.getElementById(elId)?.addEventListener('input', (e) => {
      const char = db.combatants.find((c) => c.id === appState.medModalCharId);
      const val = parseFloat(e.target.value);
      if (!char || !Number.isFinite(val)) return;
      setCombatantFatigueValues(char, { [field]: Math.min(100, Math.max(0, val)), intensityTag: 'GM Override' });
      refreshAfterFatigueEdit();
    });
  });
  document.getElementById('med-supp-input')?.addEventListener('input', (e) => {
    const char = db.combatants.find((c) => c.id === appState.medModalCharId);
    const val = parseFloat(e.target.value);
    if (!char || !Number.isFinite(val)) return;
    char.medical = normalizeMedicalState(char.medical, char);
    char.medical.suppressionPct = Math.min(100, Math.max(0, Math.round(val)));
    refreshAfterFatigueEdit();
  });
  document.getElementById('btn-med-clear-suppression')?.addEventListener('click', () => {
    const char = db.combatants.find((c) => c.id === appState.medModalCharId);
    if (!char?.medical) return;
    char.medical.suppressionPct = 0;
    refreshAfterFatigueEdit();
  });

  const triggerSanityShockUi = (failLoss, passLoss, label) => {
    const char = db.combatants.find((c) => c.id === appState.medModalCharId);
    if (!char) return;
    const dEl = document.getElementById('med-san-d100');
    const raw = parseFloat(dEl?.value);
    const customRoll = Number.isFinite(raw) && raw >= 1 && raw <= 100 ? raw : null;
    const res = applySanityShock({
      combatant: char,
      shockLossOnFail: failLoss,
      shockLossOnPass: passLoss,
      d100Roll: customRoll,
      sourceLabel: label
    });
    if (dEl) dEl.value = '';
    const out = document.getElementById('med-san-readout');
    if (out && res) {
      const boutTxt = res.boutTriggered ? ` → BOUT: ${res.boutTriggered === 'cosmic_catatonia' ? 'Dissociative Catatonia' : 'Acute Panic'}!` : '';
      out.textContent = `${label}: d100=${res.roll} vs <=${res.checkTarget}% (${res.passed ? 'Resisted' : 'FAILED'}) • Sanity -${res.lossPct}% → ${res.sanityPct}%${boutTxt}`;
      out.style.color = res.boutTriggered ? '#fca5a5' : res.passed ? '#9be9a8' : '#fde047';
    }
    refreshAfterFatigueEdit();
  };
  document.getElementById('btn-med-san-mild')?.addEventListener('click', () => triggerSanityShockUi(5, 1, 'Mild Horror'));
  document.getElementById('btn-med-san-eldritch')?.addEventListener('click', () => triggerSanityShockUi(18, 4, 'Eldritch Shock'));
  document.getElementById('btn-med-san-recover')?.addEventListener('click', () => {
    const char = db.combatants.find((c) => c.id === appState.medModalCharId);
    if (!char) return;
    char.medical = normalizeMedicalState(char.medical, char);
    char.medical.sanityPct = Math.min(100, Math.round((char.medical.sanityPct ?? 100) + 10));
    char.medical.conditions = (char.medical.conditions || []).filter((c) => c.type !== 'acute_panic' && c.type !== 'cosmic_catatonia');
    const out = document.getElementById('med-san-readout');
    if (out) {
      out.textContent = `Calm & grounding restored Sanity to ${char.medical.sanityPct}% and cleared acute panic.`;
      out.style.color = '#9be9a8';
    }
    refreshAfterFatigueEdit();
  });

  document.getElementById('med-core-temp-input')?.addEventListener('input', (e) => {
    const char = db.combatants.find((c) => c.id === appState.medModalCharId);
    const val = parseFloat(e.target.value);
    if (!char || !Number.isFinite(val)) return;
    setCombatantThermalState(char, { coreTempC: val });
    refreshAfterFatigueEdit();
  });
  document.getElementById('med-wet-input')?.addEventListener('input', (e) => {
    const char = db.combatants.find((c) => c.id === appState.medModalCharId);
    const val = parseFloat(e.target.value);
    if (!char || !Number.isFinite(val)) return;
    setCombatantThermalState(char, { wetnessPct: val });
    refreshAfterFatigueEdit();
  });

  document.getElementById('btn-med-roll-survival')?.addEventListener('click', () => {
    const char = db.combatants.find((c) => c.id === appState.medModalCharId);
    if (!char) return;
    const tier = document.getElementById('med-survival-tier')?.value || 'currentPct';
    const d100El = document.getElementById('med-survival-d100');
    const raw = parseFloat(d100El?.value);
    const customRoll = Number.isFinite(raw) && raw >= 1 && raw <= 100 ? raw : null;
    resolveSurvivalRoll(char, tier, customRoll);
    if (d100El) d100El.value = '';
    persistAndRefresh();
    drawMap();
  });

  const applyVictimWoundWithOpts = (useLuck = false) => {
    const eng = appState.lastMapEngagement;
    const activeId = appState.inspectedVictimId || eng?.activeVictimId || db.targetId;
    const vSum = (eng?.victimSummaries || []).find((v) => v.combatantId === activeId) || null;
    const targetChar = db.combatants.find((c) => c.id === (vSum?.combatantId || activeId));
    if (!targetChar) return;
    const term = !vSum ? (eng?.primaryTerminalResults?.[appState.selectedBurstShotIdx] || eng?.primaryTerminalResults?.[0] || eng?.terminal || null) : null;
    const spec = buildCombinedWoundSpec({ victimSummary: vSum, terminal: term, hitZone: term?.hitZone });
    if (!spec) return;

    const rollEl = document.getElementById('term-incap-roll');
    const kdRollEl = document.getElementById('term-kd-roll');
    const rawVal = parseFloat(rollEl?.value);
    const rawKd = parseFloat(kdRollEl?.value);
    const customRoll = Number.isFinite(rawVal) && rawVal >= 1 && rawVal <= 100 ? rawVal : null;
    const customKdRoll = Number.isFinite(rawKd) && rawKd >= 1 && rawKd <= 100 ? rawKd : null;
    const applied = applyWoundSpecToCombatant(targetChar, spec, customRoll, Math.random, db.clock, customKdRoll, { useLuck });
    if (applied && (!spec.stoppedBy || (spec.incapPct || 0) >= 8 || (spec.totalBleedMlSec || 0) > 0)) {
      targetChar.meleePrep = null;
      targetChar.aimState = null;
    }
    if (rollEl && applied?.rollResult) rollEl.value = '';
    if (kdRollEl && applied?.rollResult) kdRollEl.value = '';

    const resEl = document.getElementById('term-apply-result');
    if (resEl && applied?.rollResult) {
      const rr = applied.rollResult;
      const cmp = rr.roll <= rr.effectiveIncapPct ? '<= ' + rr.effectiveIncapPct + '%' : '> ' + rr.effectiveIncapPct + '%';
      const kdTag = rr.knockedDown
        ? ' • KNOCKED DOWN Prone (d100=' + rr.kdRoll + ' <= ' + rr.kdTargetPct + '%)'
        : (rr.kdTargetPct > 0 ? ' • Kept Footing (KD ' + rr.kdRoll + ' > ' + rr.kdTargetPct + '%)' : '');
      const ampParts = (rr.amputationRolls || []).map((ar) =>
        ar.limbLabel + ' ' + (ar.severed ? 'AMPUTATED' : 'Intact') + ' (d100=' + ar.roll + ' vs <= ' + ar.riskPct + '%)'
      );
      const luckTag = rr.usedLuck ? ' [★ LUCK SPENT]' : '';
      resEl.textContent = 'Rolled d100=' + rr.roll + ' (' + cmp + ') → ' + rr.label + luckTag + kdTag + (ampParts.length > 0 ? ' • ' + ampParts.join('; ') : '');
    }
    persistAndRefresh();
    drawMap();
    appHooks.refreshBallisticsView();
  };

  document.getElementById('btn-apply-victim-wound')?.addEventListener('click', () => applyVictimWoundWithOpts(false));
  document.getElementById('btn-term-use-luck')?.addEventListener('click', () => applyVictimWoundWithOpts(true));

  document.getElementById('btn-apply-all-wounds')?.addEventListener('click', () => {
    const victims = appState.lastMapEngagement?.victimSummaries || [];
    let count = 0;
    victims.forEach((vSum) => {
      const char = db.combatants.find((c) => c.id === vSum.combatantId);
      if (!char) return;
      const spec = buildCombinedWoundSpec({ victimSummary: vSum });
      if (!spec) return;
      const applied = applyWoundSpecToCombatant(char, spec, null, Math.random, db.clock);
      if (applied && (!spec.stoppedBy || (spec.incapPct || 0) >= 8 || (spec.totalBleedMlSec || 0) > 0)) {
        char.meleePrep = null;
        char.aimState = null;
      }
      count++;
    });
    const resEl = document.getElementById('term-apply-result');
    if (resEl && count > 0) {
      resEl.textContent = 'Applied wounds & d100 rolls to ' + count + ' casualty(ies)';
    }
    persistAndRefresh();
    drawMap();
  });

  ['action-track-select', 'action-label', 'action-duration', 'action-domain', 'action-decision-context', 'move-kind-select', 'move-pace-select', 'move-target-x', 'move-target-y']
    .forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      const ev = el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(ev, () => syncActionModalFields());
    });

  document.getElementById('action-preset').addEventListener('change', (e) => {
    if (!e.target.value) return;
    const parts = e.target.value.split('|');
    const lblEl = document.getElementById('action-label');
    if (lblEl) {
      lblEl.value = parts.at(0);
      lblEl.setCustomValidity('');
    }
    document.getElementById('action-duration').value = parts.at(1);
    const formEl = document.getElementById('action-form');
    if (formEl) formEl.dataset.prepType = parts.at(2) || '';
    const domSel = document.getElementById('action-domain');
    const charId = document.getElementById('action-combatant-id').value;
    const char = db.combatants.find((c) => c.id === charId);
    if (parts.at(0).toLowerCase().startsWith('reload') && char) {
      const baseDur = parseFloat(parts.at(1));
      const caps = computeEffectiveCapabilities(char, db);
      if (Number.isFinite(baseDur) && caps.reloadTimeMult > 1.01) {
        document.getElementById('action-duration').value = (baseDur * caps.reloadTimeMult).toFixed(1);
      }
    }
    if (parts.at(0).toLowerCase().includes('firing solution') && char) {
      const target = db.combatants.find((c) => c.id === db.targetId) || null;
      const weapon = char.weaponId ? (db.weapons || []).find((w) => w.id === char.weaponId) : null;
      const { geometry, environment } = appHooks.getWorkbenchGeometryAndEnv();
      const effShooter = buildEffectiveCombatant(char, db);
      const calcDur = computeCalcSolutionDurationSec({ shooter: effShooter, weapon, geometry, environment });
      document.getElementById('action-duration').value = calcDur.toFixed(1);
    }
    if (domSel) {
      domSel.value = resolveCharActionDomain(char, { label: parts.at(0), meleePrepType: parts.at(2) || null });
    }
    syncActionModalFields();
  });

  document.getElementById('action-label')?.addEventListener('input', (e) => {
    e.currentTarget.setCustomValidity('');
  });

  document.getElementById('action-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const charId = document.getElementById('action-combatant-id').value;
    const track = document.getElementById('action-track-select')?.value || 'action';
    const ctxKey = document.getElementById('action-decision-context')?.value || getDefaultDecisionContext();
    const char = db.combatants.find((c) => c.id === charId);
    if (!char) return;

    if (track === 'move') {
      const kind = document.getElementById('move-kind-select')?.value || 'waypoint';
      if (!Array.isArray(char.moveQueue)) char.moveQueue = [];
      if (kind === 'waypoint') {
        const tx = parseFloat(document.getElementById('move-target-x')?.value);
        const ty = parseFloat(document.getElementById('move-target-y')?.value);
        const pace = document.getElementById('move-pace-select')?.value || 'tactical';
        const autoFace = Boolean(document.getElementById('move-auto-face-chk')?.checked);
        if (!Number.isFinite(tx) || !Number.isFinite(ty)) return;
        queueMoveWaypointForCombatant(charId, tx, ty, { pace, autoFace, decisionContext: ctxKey });
      } else if (kind === 'posture') {
        const prevSnap = getCombatantOrderSnapshot(char);
        const caps = computeEffectiveCapabilities(char, db);
        const usable = Array.isArray(caps.usablePostures) ? caps.usablePostures : ['Prone'];
        const rawPosture = document.getElementById('move-posture-target')?.value || 'Crouched';
        const targetPosture = usable.includes(rawPosture) ? rawPosture : (usable[0] || 'Prone');
        const dur = parseFloat(document.getElementById('move-posture-duration')?.value);
        char.moveQueue.push({
          id: 'mov_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
          type: 'posture',
          label: 'Posture → ' + targetPosture,
          targetPosture,
          duration: Number.isFinite(dur) && dur > 0 ? dur : 0.9,
          elapsed: 0
        });
        applyDecisionForQueuedOrder(char, prevSnap, ctxKey);
        persistAndRefresh();
      } else {
        const prevSnap = getCombatantOrderSnapshot(char);
        const deg = parseFloat(document.getElementById('move-turn-facing')?.value);
        const dur = parseFloat(document.getElementById('move-turn-duration')?.value);
        const normDeg = Number.isFinite(deg) ? ((Math.round(deg) % 360) + 360) % 360 : 0;
        char.moveQueue.push({
          id: 'mov_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
          type: 'turn',
          label: 'Turn → ' + normDeg + '°',
          targetFacingDeg: normDeg,
          duration: Number.isFinite(dur) && dur > 0 ? dur : 0.4,
          elapsed: 0
        });
        applyDecisionForQueuedOrder(char, prevSnap, ctxKey);
        persistAndRefresh();
      }
      document.getElementById('action-modal').classList.add('hidden');
      appHooks.refreshBallisticsView();
      return;
    }

    const labelEl = document.getElementById('action-label');
    const label = labelEl.value.trim();
    const duration = parseFloat(document.getElementById('action-duration').value);
    const domainVal = document.getElementById('action-domain')?.value || 'auto';
    const formEl = e.currentTarget;
    const prepType = formEl.dataset.prepType && MELEE_PREP_PRESETS[formEl.dataset.prepType] && (label.toLowerCase().includes('melee prep') || label.toLowerCase().includes('melee setup'))
      ? formEl.dataset.prepType
      : null;
    if (!label) {
      labelEl.setCustomValidity('Enter an action name or select a Preset above.');
      labelEl.reportValidity();
      labelEl.focus();
      return;
    }
    if (Number.isFinite(duration) && duration > 0) {
      const prevSnap = getCombatantOrderSnapshot(char);
      const item = {
        id: 'act_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
        label: label,
        duration: duration,
        elapsed: 0.0
      };
      if (domainVal && domainVal !== 'auto') {
        item.domain = domainVal;
      } else if (prepType) {
        item.domain = 'melee';
      } else {
        item.domain = resolveCharActionDomain(char, item);
      }
      if (prepType) {
        item.meleePrepType = prepType;
        item.meleePrepTargetId = prepType === 'tame' ? null : (char.id === db.targetId ? db.shooterId : db.targetId);
      } else if (isAimActionItem(item)) {
        item.isAimAction = true;
      } else {
        const lowLbl = label.toLowerCase();
        if ((lowLbl === 'fire shot' || lowLbl.includes('loose arrow') || lowLbl.includes('fire crossbow')) && appHooks.buildShotOrderSnapshot) {
          item.shotOrder = appHooks.buildShotOrderSnapshot(char, {
            targetId: char.id === db.targetId ? db.shooterId : db.targetId
          });
        } else if ((lowLbl.includes('throw grenade') || lowLbl.includes('fire grenade launcher')) && appHooks.buildExplosiveOrderSnapshot) {
          item.explosiveOrder = appHooks.buildExplosiveOrderSnapshot(char, lowLbl.includes('launcher') ? 'launch' : 'throw');
        }
      }
      char.actionQueue.push(item);
      applyDecisionForQueuedOrder(char, prevSnap, ctxKey);
      formEl.dataset.prepType = '';
      document.getElementById('action-modal').classList.add('hidden');
      persistAndRefresh();
      appHooks.refreshBallisticsView();
    }
  });


  appHooks.openAtmosphereModal = openAtmosphereModal;
}

Object.assign(appHooks, {
  getCombatantOrderSnapshot,
  getDefaultDecisionContext,
  applyDecisionForQueuedOrder,
  reconcileDecisionAfterCancel,
  queueMoveWaypointForCombatant,
  openActionModal,
  openMedicalModal,
  openInventoryModal,
  refreshMedicalModalView,
  refreshInventoryModalView,
  openPhysiqueModal,
  refreshPhysiqueModalView
});
