import { saveDatabase } from '../data.js';
import {
  createDefaultAirborneState,
  normalizeAirborneState,
  buildAirbornePullFromScene,
  resolveAirborneRoll,
  applyAirborneOutcomeToCombatant
} from '../airborne.js';
import {
  readAirborneModalInputs,
  renderAirborneModal,
  renderAirborneAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForAirborne
} from '../ai-fill.js';
import { db, persistAndRefresh } from './state.js';

let airAiBusy = false;
let airAiStatus = { msg: '', kind: '' };
let airMedFeedback = '';

function syncAirborneAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('air-ai-key-input');
  const modIn = document.getElementById('air-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderAirborneAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: airAiStatus.msg,
    statusKind: airAiStatus.kind,
    busy: airAiBusy
  });
}

export function bindAirborneModalEvents() {
  const modal = document.getElementById('airborne-modal');
  const openModal = () => {
    db.airborneCalc = normalizeAirborneState(db.airborneCalc);
    airMedFeedback = '';
    renderAirborneModal(db.airborneCalc, airMedFeedback);
    syncAirborneAiUi();
    modal?.classList.remove('hidden');
  };
  const closeModal = () => {
    modal?.classList.add('hidden');
  };
  const updateFromModal = (opts = {}) => {
    db.airborneCalc = readAirborneModalInputs(db.airborneCalc, opts);
    saveDatabase(db);
    renderAirborneModal(db.airborneCalc, airMedFeedback);
  };

  document.getElementById('btn-open-airborne')?.addEventListener('click', openModal);
  document.getElementById('btn-close-air')?.addEventListener('click', closeModal);
  document.getElementById('btn-done-air')?.addEventListener('click', closeModal);
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  document.getElementById('btn-air-reset')?.addEventListener('click', () => {
    db.airborneCalc = createDefaultAirborneState();
    airAiStatus = { msg: '', kind: '' };
    airMedFeedback = '';
    saveDatabase(db);
    renderAirborneModal(db.airborneCalc, airMedFeedback);
    syncAirborneAiUi();
  });

  document.getElementById('btn-air-pull-scene')?.addEventListener('click', () => {
    const cur = readAirborneModalInputs(db.airborneCalc);
    const jumper = db.combatants.find((c) => c.id === (db.map?.selectedCombatantId || db.shooterId)) || db.combatants.at(0) || null;
    db.airborneCalc = buildAirbornePullFromScene(cur, jumper, db);
    airMedFeedback = jumper ? `Pulled ${jumper.name} (${db.airborneCalc.bodyMassKg} + ${db.airborneCalc.carriedKitKg} kg) & live wind.` : '';
    saveDatabase(db);
    renderAirborneModal(db.airborneCalc, airMedFeedback);
  });

  document.getElementById('btn-air-roll')?.addEventListener('click', () => {
    const manualIn = document.getElementById('air-d100-input');
    const rawStr = (manualIn?.value || '').trim();
    const parsedVal = rawStr === '' ? NaN : parseFloat(rawStr);
    const explicitRoll = Number.isFinite(parsedVal) && parsedVal >= 1 && parsedVal <= 100
      ? Math.round(parsedVal)
      : null;
    db.airborneCalc = readAirborneModalInputs(db.airborneCalc);
    const res = resolveAirborneRoll(db.airborneCalc, explicitRoll);
    db.airborneCalc = res.state;
    if (manualIn) manualIn.value = '';
    saveDatabase(db);
    renderAirborneModal(db.airborneCalc, airMedFeedback);
  });

  document.getElementById('btn-air-apply-med')?.addEventListener('click', () => {
    const jumper = db.combatants.find((c) => c.id === (db.map?.selectedCombatantId || db.shooterId)) || db.combatants.at(0) || null;
    if (!jumper) {
      airMedFeedback = 'No active combatant selected.';
      renderAirborneModal(db.airborneCalc, airMedFeedback);
      return;
    }
    db.airborneCalc = readAirborneModalInputs(db.airborneCalc);
    const applied = applyAirborneOutcomeToCombatant(jumper, db.airborneCalc, db.airborneCalc.lastRollOutcome);
    airMedFeedback = applied?.note || 'Applied airborne exposure/trauma to medical sheet.';
    persistAndRefresh();
    renderAirborneModal(db.airborneCalc, airMedFeedback);
  });

  document.getElementById('btn-air-ai-settings')?.addEventListener('click', () => {
    document.getElementById('air-ai-settings')?.classList.toggle('hidden');
    syncAirborneAiUi();
  });

  document.getElementById('btn-air-ai-save-cfg')?.addEventListener('click', () => {
    const apiKey = document.getElementById('air-ai-key-input')?.value || '';
    const model = document.getElementById('air-ai-model-input')?.value || '';
    saveAiConfig({ apiKey, model });
    document.getElementById('air-ai-settings')?.classList.add('hidden');
    airAiStatus = { msg: apiKey.trim() ? 'Gemini API settings saved locally.' : 'Saved model (no API key set).', kind: 'ok' };
    syncAirborneAiUi();
  });

  document.getElementById('btn-air-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    const keyIn = document.getElementById('air-ai-key-input');
    if (keyIn) keyIn.value = '';
    airAiStatus = { msg: 'Stored Gemini API key cleared.', kind: 'ok' };
    syncAirborneAiUi();
  });

  const runAirborneAutofill = async () => {
    if (airAiBusy) return;
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('air-ai-settings')?.classList.remove('hidden');
      airAiStatus = { msg: 'Add your Gemini API key in API Settings first.', kind: 'err' };
      syncAirborneAiUi();
      return;
    }
    const query = (document.getElementById('air-ai-query')?.value || '').trim();
    if (!query) {
      airAiStatus = { msg: 'Describe a parachute drop, HALO/HAHO jump, BASE exit, or paraglider glide to autofill.', kind: 'err' };
      syncAirborneAiUi();
      return;
    }

    airAiBusy = true;
    airAiStatus = { msg: `Querying ${cfg.model} for "${query}"...`, kind: '' };
    syncAirborneAiUi();

    try {
      const res = await queryGeminiForAirborne({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const cur = readAirborneModalInputs(db.airborneCalc);
      db.airborneCalc = normalizeAirborneState(Object.assign({}, cur, res.airborne, {
        preset: 'custom',
        lastRollOutcome: null
      }));
      saveDatabase(db);
      airAiStatus = {
        msg: `Autofilled ${res.airborne.sceneName}: ${res.notes || 'Airborne profile populated.'}`,
        kind: 'ok'
      };
      renderAirborneModal(db.airborneCalc, airMedFeedback);
    } catch (err) {
      airAiStatus = { msg: err.message || 'Gemini autofill failed.', kind: 'err' };
    } finally {
      airAiBusy = false;
      syncAirborneAiUi();
    }
  };

  document.getElementById('btn-air-ai-fill')?.addEventListener('click', runAirborneAutofill);
  document.getElementById('air-ai-query')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runAirborneAutofill();
    }
  });

  const ignoredIds = new Set(['air-d100-input', 'air-ai-query', 'air-ai-key-input', 'air-ai-model-input']);
  modal?.querySelectorAll('input, select').forEach((el) => {
    if (ignoredIds.has(el.id)) return;
    const ev = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(ev, () => updateFromModal({
      presetChanged: el.id === 'air-preset'
    }));
  });
}
