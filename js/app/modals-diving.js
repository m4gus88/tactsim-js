import { saveDatabase } from '../data.js';
import {
  createDefaultDivingState,
  normalizeDivingState,
  buildDivingPullFromScene,
  resolveDivingRoll,
  applyDivingOutcomeToCombatant
} from '../diving.js';
import {
  readDivingModalInputs,
  renderDivingModal,
  renderDivingAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForDiving
} from '../ai-fill.js';
import { db, persistAndRefresh } from './state.js';

let divingAiBusy = false;
let divingAiStatus = { msg: '', kind: '' };
let divingMedFeedback = '';

function syncDivingAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('div-ai-key-input');
  const modIn = document.getElementById('div-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderDivingAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: divingAiStatus.msg,
    statusKind: divingAiStatus.kind,
    busy: divingAiBusy
  });
}

export function bindDivingModalEvents() {
  const modal = document.getElementById('diving-modal');
  const openModal = () => {
    db.divingCalc = normalizeDivingState(db.divingCalc);
    divingMedFeedback = '';
    renderDivingModal(db.divingCalc, divingMedFeedback);
    syncDivingAiUi();
    modal?.classList.remove('hidden');
  };
  const closeModal = () => {
    modal?.classList.add('hidden');
  };
  const updateFromModal = (opts = {}) => {
    db.divingCalc = readDivingModalInputs(db.divingCalc, opts);
    saveDatabase(db);
    renderDivingModal(db.divingCalc, divingMedFeedback);
  };

  document.getElementById('btn-open-diving')?.addEventListener('click', openModal);
  document.getElementById('btn-close-div')?.addEventListener('click', closeModal);
  document.getElementById('btn-done-div')?.addEventListener('click', closeModal);
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  document.getElementById('btn-div-reset')?.addEventListener('click', () => {
    db.divingCalc = createDefaultDivingState();
    divingAiStatus = { msg: '', kind: '' };
    divingMedFeedback = '';
    saveDatabase(db);
    renderDivingModal(db.divingCalc, divingMedFeedback);
    syncDivingAiUi();
  });

  document.getElementById('btn-div-pull-scene')?.addEventListener('click', () => {
    const cur = readDivingModalInputs(db.divingCalc);
    const diver = db.combatants.find((c) => c.id === (db.map?.selectedCombatantId || db.shooterId)) || db.combatants.at(0) || null;
    db.divingCalc = buildDivingPullFromScene(cur, diver, db);
    divingMedFeedback = diver ? `Pulled ${diver.name} & live Atmosphere pressure.` : '';
    saveDatabase(db);
    renderDivingModal(db.divingCalc, divingMedFeedback);
  });

  document.getElementById('btn-div-roll')?.addEventListener('click', () => {
    const manualIn = document.getElementById('div-d100-input');
    const rawStr = (manualIn?.value || '').trim();
    const parsedVal = rawStr === '' ? NaN : parseFloat(rawStr);
    const explicitRoll = Number.isFinite(parsedVal) && parsedVal >= 1 && parsedVal <= 100
      ? Math.round(parsedVal)
      : null;
    db.divingCalc = readDivingModalInputs(db.divingCalc);
    const res = resolveDivingRoll(db.divingCalc, explicitRoll);
    db.divingCalc = res.state;
    if (manualIn) manualIn.value = '';
    saveDatabase(db);
    renderDivingModal(db.divingCalc, divingMedFeedback);
  });

  document.getElementById('btn-div-apply-med')?.addEventListener('click', () => {
    const diver = db.combatants.find((c) => c.id === (db.map?.selectedCombatantId || db.shooterId)) || db.combatants.at(0) || null;
    if (!diver) {
      divingMedFeedback = 'No active combatant selected.';
      renderDivingModal(db.divingCalc, divingMedFeedback);
      return;
    }
    db.divingCalc = readDivingModalInputs(db.divingCalc);
    const applied = applyDivingOutcomeToCombatant(diver, db.divingCalc, db.divingCalc.lastRollOutcome);
    divingMedFeedback = applied?.note || 'Applied dive exposure to medical sheet.';
    persistAndRefresh();
    renderDivingModal(db.divingCalc, divingMedFeedback);
  });

  document.getElementById('btn-div-ai-settings')?.addEventListener('click', () => {
    document.getElementById('div-ai-settings')?.classList.toggle('hidden');
    syncDivingAiUi();
  });

  document.getElementById('btn-div-ai-save-cfg')?.addEventListener('click', () => {
    const apiKey = document.getElementById('div-ai-key-input')?.value || '';
    const model = document.getElementById('div-ai-model-input')?.value || '';
    saveAiConfig({ apiKey, model });
    document.getElementById('div-ai-settings')?.classList.add('hidden');
    divingAiStatus = { msg: apiKey.trim() ? 'Gemini API settings saved locally.' : 'Saved model (no API key set).', kind: 'ok' };
    syncDivingAiUi();
  });

  document.getElementById('btn-div-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    const keyIn = document.getElementById('div-ai-key-input');
    if (keyIn) keyIn.value = '';
    divingAiStatus = { msg: 'Stored Gemini API key cleared.', kind: 'ok' };
    syncDivingAiUi();
  });

  const runDivingAutofill = async () => {
    if (divingAiBusy) return;
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('div-ai-settings')?.classList.remove('hidden');
      divingAiStatus = { msg: 'Add your Gemini API key in API Settings first.', kind: 'err' };
      syncDivingAiUi();
      return;
    }
    const query = (document.getElementById('div-ai-query')?.value || '').trim();
    if (!query) {
      divingAiStatus = { msg: 'Describe a dive operation, wreck depth, rebreather raid, or free-dive to autofill.', kind: 'err' };
      syncDivingAiUi();
      return;
    }

    divingAiBusy = true;
    divingAiStatus = { msg: `Querying ${cfg.model} for "${query}"...`, kind: '' };
    syncDivingAiUi();

    try {
      const res = await queryGeminiForDiving({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const cur = readDivingModalInputs(db.divingCalc);
      db.divingCalc = normalizeDivingState(Object.assign({}, cur, res.diving, {
        preset: 'custom',
        lastRollOutcome: null
      }));
      saveDatabase(db);
      divingAiStatus = {
        msg: `Autofilled ${res.diving.sceneName}: ${res.notes || 'Dive profile populated.'}`,
        kind: 'ok'
      };
      renderDivingModal(db.divingCalc, divingMedFeedback);
    } catch (err) {
      divingAiStatus = { msg: err.message || 'Gemini autofill failed.', kind: 'err' };
    } finally {
      divingAiBusy = false;
      syncDivingAiUi();
    }
  };

  document.getElementById('btn-div-ai-fill')?.addEventListener('click', runDivingAutofill);
  document.getElementById('div-ai-query')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runDivingAutofill();
    }
  });

  const ignoredIds = new Set(['div-d100-input', 'div-ai-query', 'div-ai-key-input', 'div-ai-model-input']);
  modal?.querySelectorAll('input, select').forEach((el) => {
    if (ignoredIds.has(el.id)) return;
    const ev = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(ev, () => updateFromModal({
      presetChanged: el.id === 'div-preset'
    }));
  });
}
