import { saveDatabase } from '../data.js';
import {
  createDefaultAnimalHandlingState,
  normalizeAnimalHandlingState,
  buildAnimalPullFromScene,
  resolveAnimalHandlingRoll,
  applyAnimalOutcomeToCombatant
} from '../animal-handling.js';
import {
  readAnimalHandlingModalInputs,
  renderAnimalHandlingModal,
  renderAnimalHandlingAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForAnimalHandling
} from '../ai-fill.js';
import { db, persistAndRefresh } from './state.js';

let anmAiBusy = false;
let anmAiStatus = { msg: '', kind: '' };
let anmMedFeedback = '';

function syncAnimalAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('anm-ai-key-input');
  const modIn = document.getElementById('anm-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderAnimalHandlingAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: anmAiStatus.msg,
    statusKind: anmAiStatus.kind,
    busy: anmAiBusy
  });
}

export function bindAnimalHandlingModalEvents() {
  const modal = document.getElementById('animal-handling-modal');
  const openModal = () => {
    db.animalHandlingCalc = normalizeAnimalHandlingState(db.animalHandlingCalc);
    anmMedFeedback = '';
    renderAnimalHandlingModal(db.animalHandlingCalc, anmMedFeedback);
    syncAnimalAiUi();
    modal?.classList.remove('hidden');
  };
  const closeModal = () => {
    modal?.classList.add('hidden');
  };
  const updateFromModal = (opts = {}) => {
    db.animalHandlingCalc = readAnimalHandlingModalInputs(db.animalHandlingCalc, opts);
    saveDatabase(db);
    renderAnimalHandlingModal(db.animalHandlingCalc, anmMedFeedback);
  };

  document.getElementById('btn-open-animal-handling')?.addEventListener('click', openModal);
  document.getElementById('btn-close-anm')?.addEventListener('click', closeModal);
  document.getElementById('btn-done-anm')?.addEventListener('click', closeModal);
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  document.getElementById('btn-anm-reset')?.addEventListener('click', () => {
    db.animalHandlingCalc = createDefaultAnimalHandlingState();
    anmAiStatus = { msg: '', kind: '' };
    anmMedFeedback = '';
    saveDatabase(db);
    renderAnimalHandlingModal(db.animalHandlingCalc, anmMedFeedback);
    syncAnimalAiUi();
  });

  document.getElementById('btn-anm-pull-scene')?.addEventListener('click', () => {
    const cur = readAnimalHandlingModalInputs(db.animalHandlingCalc);
    const handler = db.combatants.find((c) => c.id === (db.map?.selectedCombatantId || db.shooterId)) || db.combatants.at(0) || null;
    db.animalHandlingCalc = buildAnimalPullFromScene(cur, handler, db);
    anmMedFeedback = handler ? `Pulled ${handler.name}${handler.mountId ? ' + active mount' : ''}.` : '';
    saveDatabase(db);
    renderAnimalHandlingModal(db.animalHandlingCalc, anmMedFeedback);
  });

  document.getElementById('btn-anm-roll')?.addEventListener('click', () => {
    const manualIn = document.getElementById('anm-d100-input');
    const rawStr = (manualIn?.value || '').trim();
    const parsedVal = rawStr === '' ? NaN : parseFloat(rawStr);
    const explicitRoll = Number.isFinite(parsedVal) && parsedVal >= 1 && parsedVal <= 100
      ? Math.round(parsedVal)
      : null;
    db.animalHandlingCalc = readAnimalHandlingModalInputs(db.animalHandlingCalc);
    const res = resolveAnimalHandlingRoll(db.animalHandlingCalc, explicitRoll);
    db.animalHandlingCalc = res.state;
    if (manualIn) manualIn.value = '';
    saveDatabase(db);
    renderAnimalHandlingModal(db.animalHandlingCalc, anmMedFeedback);
  });

  document.getElementById('btn-anm-apply-med')?.addEventListener('click', () => {
    const handler = db.combatants.find((c) => c.id === (db.map?.selectedCombatantId || db.shooterId)) || db.combatants.at(0) || null;
    if (!handler) {
      anmMedFeedback = 'No active combatant selected.';
      renderAnimalHandlingModal(db.animalHandlingCalc, anmMedFeedback);
      return;
    }
    db.animalHandlingCalc = readAnimalHandlingModalInputs(db.animalHandlingCalc);
    const applied = applyAnimalOutcomeToCombatant(handler, db.animalHandlingCalc, db.animalHandlingCalc.lastRollOutcome);
    anmMedFeedback = applied?.note || 'Applied animal handling outcome.';
    persistAndRefresh();
    renderAnimalHandlingModal(db.animalHandlingCalc, anmMedFeedback);
  });

  document.getElementById('btn-anm-ai-settings')?.addEventListener('click', () => {
    document.getElementById('anm-ai-settings')?.classList.toggle('hidden');
    syncAnimalAiUi();
  });

  document.getElementById('btn-anm-ai-save-cfg')?.addEventListener('click', () => {
    const apiKey = document.getElementById('anm-ai-key-input')?.value || '';
    const model = document.getElementById('anm-ai-model-input')?.value || '';
    saveAiConfig({ apiKey, model });
    document.getElementById('anm-ai-settings')?.classList.add('hidden');
    anmAiStatus = { msg: apiKey.trim() ? 'Gemini API settings saved locally.' : 'Saved model (no API key set).', kind: 'ok' };
    syncAnimalAiUi();
  });

  document.getElementById('btn-anm-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    const keyIn = document.getElementById('anm-ai-key-input');
    if (keyIn) keyIn.value = '';
    anmAiStatus = { msg: 'Stored Gemini API key cleared.', kind: 'ok' };
    syncAnimalAiUi();
  });

  const runAnimalAutofill = async () => {
    if (anmAiBusy) return;
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('anm-ai-settings')?.classList.remove('hidden');
      anmAiStatus = { msg: 'Add your Gemini API key in API Settings first.', kind: 'err' };
      syncAnimalAiUi();
      return;
    }
    const query = (document.getElementById('anm-ai-query')?.value || '').trim();
    if (!query) {
      anmAiStatus = { msg: 'Describe a riding, K9 command, or wild animal handling encounter to autofill.', kind: 'err' };
      syncAnimalAiUi();
      return;
    }

    anmAiBusy = true;
    anmAiStatus = { msg: `Querying ${cfg.model} for "${query}"...`, kind: '' };
    syncAnimalAiUi();

    try {
      const res = await queryGeminiForAnimalHandling({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const cur = readAnimalHandlingModalInputs(db.animalHandlingCalc);
      db.animalHandlingCalc = normalizeAnimalHandlingState(Object.assign({}, cur, res.animalHandling, {
        preset: 'custom',
        lastRollOutcome: null
      }));
      saveDatabase(db);
      anmAiStatus = {
        msg: `Autofilled ${res.animalHandling.sceneName}: ${res.notes || 'Animal handling scenario populated.'}`,
        kind: 'ok'
      };
      renderAnimalHandlingModal(db.animalHandlingCalc, anmMedFeedback);
    } catch (err) {
      anmAiStatus = { msg: err.message || 'Gemini autofill failed.', kind: 'err' };
    } finally {
      anmAiBusy = false;
      syncAnimalAiUi();
    }
  };

  document.getElementById('btn-anm-ai-fill')?.addEventListener('click', runAnimalAutofill);
  document.getElementById('anm-ai-query')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runAnimalAutofill();
    }
  });

  const ignoredIds = new Set(['anm-d100-input', 'anm-ai-query', 'anm-ai-key-input', 'anm-ai-model-input']);
  modal?.querySelectorAll('input, select').forEach((el) => {
    if (ignoredIds.has(el.id)) return;
    const ev = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(ev, () => updateFromModal({
      presetChanged: el.id === 'anm-preset',
      speciesChanged: el.id === 'anm-species'
    }));
  });
}
