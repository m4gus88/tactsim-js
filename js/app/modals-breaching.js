import { saveDatabase } from '../data.js';
import { computeCombatantInventorySummary } from '../inventory.js';
import {
  computeEffectiveCapabilities,
  applyWoundSpecToCombatant,
  applyCombatantExertion
} from '../medical.js';
import {
  applyBreachActionToObstacle,
  repairObstacleToIntact
} from '../cover-damage.js';
import {
  createDefaultBreachingState,
  normalizeBreachingState,
  buildBreachChargeExplosiveSpec,
  buildBreachTraumaSpec,
  applyBreachingRoll
} from '../breaching.js';
import {
  readBreachingModalInputs,
  renderBreachingModal,
  renderBreachingAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForBreaching
} from '../ai-fill.js';
import {
  db,
  appState,
  appHooks,
  drawMap,
  syncDockVisibility,
  persistAndRefresh
} from './state.js';

let brAiBusy = false;
let brAiStatus = { msg: '', kind: '' };

function getActiveBreacher() {
  const selId = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
  return db.combatants.find((c) => c.id === selId) || db.combatants.at(0) || null;
}

function getLinkedObstacle(obsId) {
  if (!obsId) return null;
  return (db.map?.obstacles || []).find((o) => o.id === obsId) || null;
}

function importObstacleIntoBreachState(curState, obs) {
  if (!obs) return curState;
  const next = Object.assign({}, curState);
  next.preset = 'custom';
  next.linkedObstacleId = obs.id;
  next.targetName = obs.label || 'Map Obstacle';
  next.obsKind = obs.obsKind === 'door' ? 'door' : 'wall';
  next.doorSwing = obs.obsKind === 'door' ? (obs.doorSwing === 'outswing' ? 'outswing' : 'inswing') : 'none_wall';
  next.material = obs.material || 'concrete';
  next.thicknessMm = obs.thicknessMm || 100;
  next.lockState = obs.obsKind === 'door' ? (obs.lockState || 'deadbolt') : 'none';
  next.integrityPct = Number.isFinite(obs.integrityPct) ? obs.integrityPct : 100;
  if (next.obsKind === 'wall') {
    next.mode = 'structural_wall';
    next.method = ['concrete', 'brick', 'rha_steel'].includes(next.material) ? 'det_cord_strip' : 'sledge_wall_hole';
  } else {
    next.mode = 'mechanical';
    next.method = next.doorSwing === 'outswing' ? 'halligan_pry' : 'battering_ram';
  }
  next.lastRollOutcome = null;
  return normalizeBreachingState(next);
}

function syncBreachAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('br-ai-key-input');
  const modIn = document.getElementById('br-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderBreachingAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: brAiStatus.msg,
    statusKind: brAiStatus.kind,
    busy: brAiBusy
  });
}

function renderWithContext() {
  const op = getActiveBreacher();
  renderBreachingModal(db.breachingCalc, op?.name || null, db.map?.obstacles || [], db.environment);
}

export function openBreachingWithObstacle(obsId = null) {
  db.breachingCalc = normalizeBreachingState(db.breachingCalc);
  if (obsId) {
    const obs = getLinkedObstacle(obsId);
    if (obs) db.breachingCalc = importObstacleIntoBreachState(db.breachingCalc, obs);
  }
  document.getElementById('br-apply-status')?.classList.add('hidden');
  renderWithContext();
  syncBreachAiUi();
  document.getElementById('breaching-modal')?.classList.remove('hidden');
}

appHooks.openBreachingWithObstacle = openBreachingWithObstacle;

export function bindBreachingModalEvents() {
  const closeModal = () => {
    document.getElementById('breaching-modal')?.classList.add('hidden');
  };
  const updateFromModal = (opts = {}) => {
    const prevObsId = db.breachingCalc?.linkedObstacleId || null;
    db.breachingCalc = readBreachingModalInputs(db.breachingCalc, opts);
    if (opts.obsChanged && db.breachingCalc.linkedObstacleId && db.breachingCalc.linkedObstacleId !== prevObsId) {
      const obs = getLinkedObstacle(db.breachingCalc.linkedObstacleId);
      if (obs) db.breachingCalc = importObstacleIntoBreachState(db.breachingCalc, obs);
    }
    saveDatabase(db);
    renderWithContext();
  };

  document.getElementById('btn-open-breaching')?.addEventListener('click', () => openBreachingWithObstacle(db.map?.selectedObstacleId || null));
  document.getElementById('btn-close-breaching')?.addEventListener('click', closeModal);
  document.getElementById('btn-done-breaching')?.addEventListener('click', closeModal);

  document.getElementById('btn-br-reset-all')?.addEventListener('click', () => {
    db.breachingCalc = createDefaultBreachingState();
    brAiStatus = { msg: '', kind: '' };
    document.getElementById('br-apply-status')?.classList.add('hidden');
    saveDatabase(db);
    renderWithContext();
    syncBreachAiUi();
  });

  document.getElementById('btn-br-reset-attempt')?.addEventListener('click', () => {
    const cur = normalizeBreachingState(db.breachingCalc);
    cur.integrityPct = 100;
    cur.elapsedSec = 0;
    cur.attempts = 0;
    cur.d100Roll = null;
    cur.lastRollOutcome = null;
    const obs = getLinkedObstacle(cur.linkedObstacleId);
    if (obs) repairObstacleToIntact(obs);
    db.breachingCalc = normalizeBreachingState(cur);
    document.getElementById('br-apply-status')?.classList.add('hidden');
    persistAndRefresh();
    drawMap();
    renderWithContext();
  });

  document.getElementById('btn-br-roll')?.addEventListener('click', () => {
    const manualIn = document.getElementById('br-d100-input');
    const rawVal = parseFloat(manualIn?.value);
    const explicitRoll = Number.isFinite(rawVal) && rawVal >= 1 && rawVal <= 100 ? Math.round(rawVal) : null;
    db.breachingCalc = readBreachingModalInputs(db.breachingCalc);
    const res = applyBreachingRoll(db.breachingCalc, explicitRoll, db.environment);
    db.breachingCalc = res.nextState;
    if (manualIn) manualIn.value = '';

    // Exertion cost on mechanical rams/sledge
    const op = getActiveBreacher();
    if (op && ['mechanical', 'structural_wall'].includes(res.evaluation.meth.mode)) {
      applyCombatantExertion(op, { kind: 'melee_strike', weaponMassKg: 4.5, grip: '2h', telegraph: 0.45 }, db);
    }

    // Propagate structural wear / breach live onto linked Tactical Map obstacle
    const obs = getLinkedObstacle(db.breachingCalc.linkedObstacleId);
    if (obs) {
      if (db.breachingCalc.integrityPct <= 0) {
        applyBreachActionToObstacle(obs, { holeCenterT: 0.5, holeWidthM: 1.15 });
      } else {
        obs.integrityPct = db.breachingCalc.integrityPct;
      }
      persistAndRefresh();
      drawMap();
      appHooks.refreshBallisticsView?.();
    } else {
      saveDatabase(db);
    }
    renderWithContext();
  });

  document.getElementById('btn-br-apply-map')?.addEventListener('click', () => {
    db.breachingCalc = readBreachingModalInputs(db.breachingCalc);
    const obs = getLinkedObstacle(db.breachingCalc.linkedObstacleId);
    if (!obs) return;
    applyBreachActionToObstacle(obs, { holeCenterT: 0.5, holeWidthM: 1.15 });
    db.breachingCalc.integrityPct = obs.integrityPct;
    const stEl = document.getElementById('br-apply-status');
    if (stEl) {
      stEl.classList.remove('hidden');
      stEl.textContent = obs.obsKind === 'door'
        ? `Door "${obs.label}" swung OPEN on Tactical Map.`
        : `Breach opening created through "${obs.label}" on Tactical Map.`;
    }
    persistAndRefresh();
    drawMap();
    appHooks.refreshBallisticsView?.();
    renderWithContext();
  });

  document.getElementById('btn-br-detonate-map')?.addEventListener('click', () => {
    db.breachingCalc = readBreachingModalInputs(db.breachingCalc);
    const expSpec = buildBreachChargeExplosiveSpec(db.breachingCalc);
    if (!Array.isArray(db.explosives)) db.explosives = [];
    const idx = db.explosives.findIndex((ex) => ex.id === expSpec.id);
    if (idx >= 0) db.explosives[idx] = expSpec;
    else db.explosives.push(expSpec);

    const obs = getLinkedObstacle(db.breachingCalc.linkedObstacleId);
    const op = getActiveBreacher();
    const detX = obs ? Math.round(((obs.x1M + obs.x2M) * 0.5) * 100) / 100 : (op?.pos?.xM ?? 0) + 1.0;
    const detY = obs ? Math.round(((obs.y1M + obs.y2M) * 0.5) * 100) / 100 : (op?.pos?.yM ?? 0);
    const detZ = 1.0;

    const newExpId = 'actexp_br_' + Date.now();
    const placedExp = {
      id: newExpId,
      subMode: 'place',
      explosiveId: expSpec.id,
      category: 'frag',
      name: expSpec.name,
      thrownAtClock: db.clock,
      elapsedSec: 0,
      fuseSec: 0,
      flightTimeToGroundSec: 0,
      status: 'detonated',
      points: [{ xM: detX, yM: detY, zM: detZ, t: 0, airborne: true }],
      bounces: [],
      detonationPos: { xM: detX, yM: detY, zM: detZ }
    };

    if (!Array.isArray(db.map?.activeExplosives)) db.map.activeExplosives = [];
    db.map.activeExplosives.push(placedExp);
    appHooks.applyBlastCoverEffectsForExplosive?.(placedExp);
    appHooks.applyExplosionAdrenalineStimuli?.(placedExp);
    if (obs) db.breachingCalc.integrityPct = obs.integrityPct;

    appState.selectedDetonationId = newExpId;
    appState.inspectedVictimId = op?.id || null;
    appState.selectedBurstShotIdx = 0;
    db.simMode = 'explosive';
    if (!db.uiPanels) db.uiPanels = {};
    db.uiPanels.ballistics = true;

    closeModal();
    syncDockVisibility();
    appHooks.syncTargetControls?.();
    persistAndRefresh();
    drawMap();
    appHooks.refreshBallisticsView?.();
  });

  document.getElementById('btn-br-apply-med')?.addEventListener('click', () => {
    const op = getActiveBreacher();
    if (!op) return;
    db.breachingCalc = readBreachingModalInputs(db.breachingCalc);
    const spec = buildBreachTraumaSpec(db.breachingCalc, db.environment);
    const applied = applyWoundSpecToCombatant(op, spec, null, Math.random, db.clock);
    const stEl = document.getElementById('br-apply-status');
    if (stEl && applied) {
      stEl.classList.remove('hidden');
      const rr = applied.rollResult;
      stEl.textContent = rr
        ? `Applied to ${op.name}: d100=${rr.roll} → ${rr.label}`
        : `Applied ${spec.label} to ${op.name}.`;
    }
    persistAndRefresh();
    drawMap();
    renderWithContext();
  });

  document.getElementById('btn-br-pull-obstacle')?.addEventListener('click', () => {
    const cur = normalizeBreachingState(db.breachingCalc);
    const obs = getLinkedObstacle(cur.linkedObstacleId)
      || getLinkedObstacle(db.map?.selectedObstacleId)
      || (db.map?.obstacles || [])[0]
      || null;
    if (!obs) return;
    db.breachingCalc = importObstacleIntoBreachState(cur, obs);
    saveDatabase(db);
    renderWithContext();
  });

  document.getElementById('btn-br-pull-operator')?.addEventListener('click', () => {
    const op = getActiveBreacher();
    const cur = normalizeBreachingState(db.breachingCalc);
    if (op) {
      const caps = computeEffectiveCapabilities(op, db);
      const inv = computeCombatantInventorySummary(op, db);
      const med = op.medical || {};
      cur.operatorSkill = Math.min(10, Math.max(1, Math.round((caps.effectiveSkill * 0.4 + caps.effectiveStrength * 0.35 + caps.effectiveAgility * 0.25) * 2) / 2));
      cur.strength = caps.effectiveStrength;
      cur.agility = caps.effectiveAgility;
      cur.carriedKg = Math.round((inv.totalCarriedKg || 0) * 10) / 10;
      cur.fatiguePct = Math.round(med.fatigue?.aerobicFatiguePct || 0);
      cur.oneArmImpaired = Boolean(med.armsDisabled || (caps.amputatedLimbs || []).some((l) => l.includes('arm')));
    }
    cur.lastRollOutcome = null;
    db.breachingCalc = normalizeBreachingState(cur);
    saveDatabase(db);
    renderWithContext();
  });

  document.getElementById('btn-br-ai-settings')?.addEventListener('click', () => {
    document.getElementById('br-ai-settings')?.classList.toggle('hidden');
    syncBreachAiUi();
  });
  document.getElementById('btn-br-ai-save-cfg')?.addEventListener('click', () => {
    const apiKey = document.getElementById('br-ai-key-input')?.value || '';
    const model = document.getElementById('br-ai-model-input')?.value || '';
    saveAiConfig({ apiKey, model });
    document.getElementById('br-ai-settings')?.classList.add('hidden');
    brAiStatus = { msg: apiKey.trim() ? 'Gemini API settings saved locally.' : 'Saved model (no API key set).', kind: 'ok' };
    syncBreachAiUi();
  });
  document.getElementById('btn-br-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    const keyIn = document.getElementById('br-ai-key-input');
    if (keyIn) keyIn.value = '';
    brAiStatus = { msg: 'Stored Gemini API key cleared.', kind: 'ok' };
    syncBreachAiUi();
  });

  const runBreachAutofill = async () => {
    if (brAiBusy) return;
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('br-ai-settings')?.classList.remove('hidden');
      brAiStatus = { msg: 'Add your Gemini API key in API Settings first.', kind: 'err' };
      syncBreachAiUi();
      return;
    }
    const query = (document.getElementById('br-ai-query')?.value || '').trim();
    if (!query) {
      brAiStatus = { msg: 'Enter a door, gate, or wall description to autofill.', kind: 'err' };
      syncBreachAiUi();
      return;
    }
    brAiBusy = true;
    brAiStatus = { msg: `Querying ${cfg.model} for "${query}"...`, kind: '' };
    syncBreachAiUi();
    try {
      const res = await queryGeminiForBreaching({ apiKey: cfg.apiKey, model: cfg.model, query });
      const cur = readBreachingModalInputs(db.breachingCalc);
      db.breachingCalc = normalizeBreachingState(Object.assign({}, cur, res.breaching, {
        linkedObstacleId: null,
        integrityPct: 100,
        elapsedSec: 0,
        attempts: 0,
        d100Roll: null,
        lastRollOutcome: null
      }));
      saveDatabase(db);
      brAiStatus = { msg: `Autofilled ${res.breaching.targetName}: ${res.notes || 'Barrier specs populated.'}`, kind: 'ok' };
      renderWithContext();
    } catch (err) {
      brAiStatus = { msg: err.message || 'Gemini autofill failed.', kind: 'err' };
    } finally {
      brAiBusy = false;
      syncBreachAiUi();
    }
  };
  document.getElementById('btn-br-ai-fill')?.addEventListener('click', runBreachAutofill);
  document.getElementById('br-ai-query')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runBreachAutofill();
    }
  });

  const ignoredIds = new Set(['br-d100-input', 'br-ai-query', 'br-ai-key-input', 'br-ai-model-input']);
  document.getElementById('breaching-modal')?.querySelectorAll('input, select').forEach((el) => {
    if (ignoredIds.has(el.id)) return;
    const ev = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(ev, () => updateFromModal({
      presetChanged: el.id === 'br-preset',
      modeChanged: el.id === 'br-mode',
      obsChanged: el.id === 'br-map-obs'
    }));
  });
}
