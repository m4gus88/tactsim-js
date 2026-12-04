import { saveDatabase } from '../data.js';
import { computeEffectiveCapabilities } from '../medical.js';
import {
  createDefaultCommsState,
  normalizeCommsState,
  applyCommsRoll
} from '../comms.js';
import {
  readCommsModalInputs,
  renderCommsModal,
  renderCommsAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForComms
} from '../ai-fill.js';
import { db } from './state.js';

let commsAiBusy = false;
let commsAiStatus = { msg: '', kind: '' };

function syncCommsAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('comms-ai-key-input');
  const modIn = document.getElementById('comms-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderCommsAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: commsAiStatus.msg,
    statusKind: commsAiStatus.kind,
    busy: commsAiBusy
  });
}

export function bindCommsModalEvents() {
  const openModal = () => {
    db.commsCalc = normalizeCommsState(db.commsCalc);
    renderCommsModal(db.commsCalc);
    syncCommsAiUi();
    document.getElementById('comms-modal')?.classList.remove('hidden');
  };
  const closeModal = () => {
    document.getElementById('comms-modal')?.classList.add('hidden');
  };
  const updateFromModal = (opts = {}) => {
    db.commsCalc = readCommsModalInputs(db.commsCalc, opts);
    saveDatabase(db);
    renderCommsModal(db.commsCalc);
  };

  document.getElementById('btn-open-comms')?.addEventListener('click', openModal);
  document.getElementById('btn-close-comms')?.addEventListener('click', closeModal);
  document.getElementById('btn-done-comms')?.addEventListener('click', closeModal);

  document.getElementById('btn-comms-reset-all')?.addEventListener('click', () => {
    db.commsCalc = createDefaultCommsState();
    commsAiStatus = { msg: '', kind: '' };
    saveDatabase(db);
    renderCommsModal(db.commsCalc);
    syncCommsAiUi();
  });

  document.getElementById('btn-comms-roll')?.addEventListener('click', () => {
    const manualIn = document.getElementById('comms-d100-input');
    const rawVal = parseFloat(manualIn?.value);
    const explicitRoll = Number.isFinite(rawVal) && rawVal >= 1 && rawVal <= 100 ? Math.round(rawVal) : null;
    db.commsCalc = readCommsModalInputs(db.commsCalc);
    const res = applyCommsRoll(db.commsCalc, explicitRoll);
    db.commsCalc = res.nextState;
    if (manualIn) manualIn.value = '';
    saveDatabase(db);
    renderCommsModal(db.commsCalc);
  });

  document.getElementById('btn-comms-pull-scene')?.addEventListener('click', () => {
    const cur = normalizeCommsState(db.commsCalc);
    const shooter = db.combatants.find((c) => c.id === (db.map?.selectedCombatantId || db.shooterId)) || db.combatants.at(0) || null;
    const target = db.combatants.find((c) => c.id === db.targetId) || null;

    if (shooter) {
      const caps = computeEffectiveCapabilities(shooter, db);
      cur.operatorSkill = Math.min(10, Math.max(1, Math.round((caps.effectiveSkill || shooter.skill || 5) * 2) / 2));
    }
    if (shooter?.pos && target?.pos && shooter.id !== target.id) {
      const distM = Math.hypot((target.pos.xM || 0) - (shooter.pos.xM || 0), (target.pos.yM || 0) - (shooter.pos.yM || 0));
      if (distM >= 10) {
        cur.distanceKm = Math.max(0.01, Math.round((distM / 1000) * 100) / 100);
      }
    }
    const vis = Number(db.environment?.visibilityM);
    const humid = Number(db.environment?.humidityPct);
    const wind = Number(db.environment?.windSpeedMs);
    if (wind >= 14 || (vis > 0 && vis < 400)) {
      cur.weather = 'storm_snow';
    } else if (humid >= 85 || (vis > 0 && vis < 1500)) {
      cur.weather = 'heavy_rain';
    } else {
      cur.weather = 'clear';
    }
    cur.lastRollOutcome = null;
    db.commsCalc = normalizeCommsState(cur);
    saveDatabase(db);
    renderCommsModal(db.commsCalc);
  });

  document.getElementById('btn-comms-ai-settings')?.addEventListener('click', () => {
    document.getElementById('comms-ai-settings')?.classList.toggle('hidden');
    syncCommsAiUi();
  });

  document.getElementById('btn-comms-ai-save-cfg')?.addEventListener('click', () => {
    const apiKey = document.getElementById('comms-ai-key-input')?.value || '';
    const model = document.getElementById('comms-ai-model-input')?.value || '';
    saveAiConfig({ apiKey, model });
    document.getElementById('comms-ai-settings')?.classList.add('hidden');
    commsAiStatus = { msg: apiKey.trim() ? 'Gemini API settings saved locally.' : 'Saved model (no API key set).', kind: 'ok' };
    syncCommsAiUi();
  });

  document.getElementById('btn-comms-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    const keyIn = document.getElementById('comms-ai-key-input');
    if (keyIn) keyIn.value = '';
    commsAiStatus = { msg: 'Stored Gemini API key cleared.', kind: 'ok' };
    syncCommsAiUi();
  });

  const runCommsAutofill = async () => {
    if (commsAiBusy) return;
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('comms-ai-settings')?.classList.remove('hidden');
      commsAiStatus = { msg: 'Add your Gemini API key in API Settings first.', kind: 'err' };
      syncCommsAiUi();
      return;
    }
    const query = (document.getElementById('comms-ai-query')?.value || '').trim();
    if (!query) {
      commsAiStatus = { msg: 'Enter a radio or drone make and model to autofill.', kind: 'err' };
      syncCommsAiUi();
      return;
    }

    commsAiBusy = true;
    commsAiStatus = { msg: `Querying ${cfg.model} for "${query}"...`, kind: '' };
    syncCommsAiUi();

    try {
      const res = await queryGeminiForComms({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const cur = readCommsModalInputs(db.commsCalc);
      db.commsCalc = normalizeCommsState(Object.assign({}, cur, res.comms, {
        d100Roll: null,
        lastRollOutcome: null
      }));
      saveDatabase(db);
      commsAiStatus = {
        msg: `Autofilled ${res.comms.systemName}: ${res.notes || 'RF specs populated.'}`,
        kind: 'ok'
      };
      renderCommsModal(db.commsCalc);
    } catch (err) {
      commsAiStatus = { msg: err.message || 'Gemini autofill failed.', kind: 'err' };
    } finally {
      commsAiBusy = false;
      syncCommsAiUi();
    }
  };

  document.getElementById('btn-comms-ai-fill')?.addEventListener('click', runCommsAutofill);
  document.getElementById('comms-ai-query')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runCommsAutofill();
    }
  });

  const ignoredIds = new Set(['comms-d100-input', 'comms-ai-query', 'comms-ai-key-input', 'comms-ai-model-input']);
  document.getElementById('comms-modal')?.querySelectorAll('input, select').forEach((el) => {
    if (ignoredIds.has(el.id)) return;
    const ev = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(ev, () => updateFromModal({
      presetChanged: el.id === 'comms-preset',
      jammerChanged: el.id === 'comms-jammer'
    }));
  });
}
