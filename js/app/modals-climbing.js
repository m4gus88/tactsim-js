import { saveDatabase } from '../data.js';
import { computeCombatantInventorySummary } from '../inventory.js';
import {
  computeEffectiveCapabilities,
  applyWoundSpecToCombatant,
  applyCombatantExertion
} from '../medical.js';
import {
  createDefaultClimbingState,
  normalizeClimbingState,
  applyClimbingRoll,
  evaluateClimbingScenario
} from '../climbing.js';
import {
  readClimbingModalInputs,
  renderClimbingModal,
  renderClimbingAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForClimbing
} from '../ai-fill.js';
import { db, drawMap, persistAndRefresh } from './state.js';

let climbAiBusy = false;
let climbAiStatus = { msg: '', kind: '' };

function getActiveOperator() {
  const selId = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
  return db.combatants.find((c) => c.id === selId) || db.combatants.at(0) || null;
}

function syncClimbAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('climb-ai-key-input');
  const modIn = document.getElementById('climb-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderClimbingAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: climbAiStatus.msg,
    statusKind: climbAiStatus.kind,
    busy: climbAiBusy
  });
}

function renderWithOperator() {
  const op = getActiveOperator();
  renderClimbingModal(db.climbingCalc, op?.name || null);
}

export function bindClimbingModalEvents() {
  const openModal = () => {
    db.climbingCalc = normalizeClimbingState(db.climbingCalc);
    document.getElementById('climb-apply-status')?.classList.add('hidden');
    renderWithOperator();
    syncClimbAiUi();
    document.getElementById('climbing-modal')?.classList.remove('hidden');
  };
  const closeModal = () => {
    document.getElementById('climbing-modal')?.classList.add('hidden');
  };
  const updateFromModal = (opts = {}) => {
    db.climbingCalc = readClimbingModalInputs(db.climbingCalc, opts);
    saveDatabase(db);
    renderWithOperator();
  };

  document.getElementById('btn-open-climbing')?.addEventListener('click', openModal);
  document.getElementById('btn-close-climbing')?.addEventListener('click', closeModal);
  document.getElementById('btn-done-climbing')?.addEventListener('click', closeModal);

  document.getElementById('btn-climb-reset-all')?.addEventListener('click', () => {
    db.climbingCalc = createDefaultClimbingState();
    climbAiStatus = { msg: '', kind: '' };
    document.getElementById('climb-apply-status')?.classList.add('hidden');
    saveDatabase(db);
    renderWithOperator();
    syncClimbAiUi();
  });

  document.getElementById('btn-climb-reset-attempt')?.addEventListener('click', () => {
    const cur = normalizeClimbingState(db.climbingCalc);
    db.climbingCalc = normalizeClimbingState(Object.assign({}, cur, {
      progressM: 0,
      elapsedSec: 0,
      attempts: 0,
      pumpAccumPct: 0,
      d100Roll: null,
      lastRollOutcome: null
    }));
    document.getElementById('climb-apply-status')?.classList.add('hidden');
    saveDatabase(db);
    renderWithOperator();
  });

  document.getElementById('btn-climb-roll')?.addEventListener('click', () => {
    const manualIn = document.getElementById('climb-d100-input');
    const rawVal = parseFloat(manualIn?.value);
    const explicitRoll = Number.isFinite(rawVal) && rawVal >= 1 && rawVal <= 100 ? Math.round(rawVal) : null;
    db.climbingCalc = readClimbingModalInputs(db.climbingCalc);
    const res = applyClimbingRoll(db.climbingCalc, explicitRoll);
    db.climbingCalc = res.nextState;
    if (manualIn) manualIn.value = '';
    const op = getActiveOperator();
    if (op && res.nextState.lastRollOutcome?.exertionCostPct > 0) {
      applyCombatantExertion(op, {
        kind: 'melee_strike',
        weaponMassKg: Math.max(0.8, (res.nextState.carriedKg || 10) * 0.12),
        grip: '2h',
        telegraph: 0.45
      }, db);
      persistAndRefresh();
    } else {
      saveDatabase(db);
    }
    document.getElementById('climb-apply-status')?.classList.add('hidden');
    renderWithOperator();
  });

  document.getElementById('btn-climb-apply-fall')?.addEventListener('click', () => {
    const op = getActiveOperator();
    if (!op) return;
    db.climbingCalc = readClimbingModalInputs(db.climbingCalc);
    const cur = db.climbingCalc;
    const ev = evaluateClimbingScenario(cur);
    const woundSpec = cur.lastRollOutcome?.pendingWoundSpec
      || (cur.mode === 'direct_fall' ? ev.fallPreview.woundSpec : ev.fallPreview.woundSpec);
    if (!woundSpec) return;

    const applied = applyWoundSpecToCombatant(op, woundSpec, null, Math.random, db.clock);
    const stEl = document.getElementById('climb-apply-status');
    if (stEl && applied) {
      stEl.classList.remove('hidden');
      const rr = applied.rollResult;
      stEl.textContent = rr
        ? `Applied to ${op.name}: d100=${rr.roll} → ${rr.label} (${woundSpec.hitZone})`
        : `Applied ${woundSpec.label} to ${op.name}.`;
    }
    persistAndRefresh();
    drawMap();
    renderWithOperator();
  });

  document.getElementById('btn-climb-pull-operator')?.addEventListener('click', () => {
    const op = getActiveOperator();
    const cur = normalizeClimbingState(db.climbingCalc);
    if (op) {
      const caps = computeEffectiveCapabilities(op, db);
      const inv = computeCombatantInventorySummary(op, db);
      const med = op.medical || {};
      cur.operatorSkill = Math.min(10, Math.max(1, Math.round((caps.effectiveAgility * 0.4 + caps.effectiveStrength * 0.3 + (caps.effectiveMeleeSkill || 5) * 0.3) * 2) / 2));
      cur.strength = caps.effectiveStrength;
      cur.agility = caps.effectiveAgility;
      cur.endurance = Number.isFinite(op.endurance) ? op.endurance : 5;
      cur.bodyMassKg = Number.isFinite(op.massKg) ? op.massKg : 78;
      cur.carriedKg = Math.round((inv.totalCarriedKg || 0) * 10) / 10;
      cur.oneArmImpaired = Boolean(med.armsDisabled || (caps.amputatedLimbs || []).some((l) => l.includes('arm')));
      cur.fatiguePct = Math.round(med.fatigue?.aerobicFatiguePct || 0);
    }
    if (Number.isFinite(db.environment?.windSpeedMs)) {
      cur.windSpeedMs = Math.round(db.environment.windSpeedMs * 10) / 10;
    }
    cur.lastRollOutcome = null;
    db.climbingCalc = normalizeClimbingState(cur);
    saveDatabase(db);
    renderWithOperator();
  });

  document.getElementById('btn-climb-ai-settings')?.addEventListener('click', () => {
    document.getElementById('climb-ai-settings')?.classList.toggle('hidden');
    syncClimbAiUi();
  });

  document.getElementById('btn-climb-ai-save-cfg')?.addEventListener('click', () => {
    const apiKey = document.getElementById('climb-ai-key-input')?.value || '';
    const model = document.getElementById('climb-ai-model-input')?.value || '';
    saveAiConfig({ apiKey, model });
    document.getElementById('climb-ai-settings')?.classList.add('hidden');
    climbAiStatus = { msg: apiKey.trim() ? 'Gemini API settings saved locally.' : 'Saved model (no API key set).', kind: 'ok' };
    syncClimbAiUi();
  });

  document.getElementById('btn-climb-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    const keyIn = document.getElementById('climb-ai-key-input');
    if (keyIn) keyIn.value = '';
    climbAiStatus = { msg: 'Stored Gemini API key cleared.', kind: 'ok' };
    syncClimbAiUi();
  });

  const runClimbAutofill = async () => {
    if (climbAiBusy) return;
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('climb-ai-settings')?.classList.remove('hidden');
      climbAiStatus = { msg: 'Add your Gemini API key in API Settings first.', kind: 'err' };
      syncClimbAiUi();
      return;
    }
    const query = (document.getElementById('climb-ai-query')?.value || '').trim();
    if (!query) {
      climbAiStatus = { msg: 'Enter a cliff, building wall, or drop height to autofill.', kind: 'err' };
      syncClimbAiUi();
      return;
    }

    climbAiBusy = true;
    climbAiStatus = { msg: `Querying ${cfg.model} for "${query}"...`, kind: '' };
    syncClimbAiUi();

    try {
      const res = await queryGeminiForClimbing({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const cur = readClimbingModalInputs(db.climbingCalc);
      db.climbingCalc = normalizeClimbingState(Object.assign({}, cur, res.climbing, {
        progressM: 0,
        elapsedSec: 0,
        attempts: 0,
        pumpAccumPct: 0,
        d100Roll: null,
        lastRollOutcome: null
      }));
      saveDatabase(db);
      climbAiStatus = {
        msg: `Autofilled ${res.climbing.routeName}: ${res.notes || 'Route specs populated.'}`,
        kind: 'ok'
      };
      renderWithOperator();
    } catch (err) {
      climbAiStatus = { msg: err.message || 'Gemini autofill failed.', kind: 'err' };
    } finally {
      climbAiBusy = false;
      syncClimbAiUi();
    }
  };

  document.getElementById('btn-climb-ai-fill')?.addEventListener('click', runClimbAutofill);
  document.getElementById('climb-ai-query')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runClimbAutofill();
    }
  });

  const ignoredIds = new Set(['climb-d100-input', 'climb-ai-query', 'climb-ai-key-input', 'climb-ai-model-input']);
  document.getElementById('climbing-modal')?.querySelectorAll('input, select').forEach((el) => {
    if (ignoredIds.has(el.id)) return;
    const ev = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(ev, () => updateFromModal({
      presetChanged: el.id === 'climb-preset',
      modeChanged: el.id === 'climb-mode'
    }));
  });
}
