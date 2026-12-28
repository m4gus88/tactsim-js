import { saveDatabase } from '../data.js';
import {
  createDefaultSleightState,
  normalizeSleightState,
  buildSleightPullFromScene,
  applySleightRoll
} from '../sleight.js';
import {
  readSleightModalInputs,
  renderSleightModal,
  renderSleightAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForSleight
} from '../ai-fill.js';
import { db } from './state.js';

let sleightAiBusy = false;
let sleightAiStatus = { msg: '', kind: '' };

function syncSleightAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('slg-ai-key-input');
  const modIn = document.getElementById('slg-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderSleightAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: sleightAiStatus.msg,
    statusKind: sleightAiStatus.kind,
    busy: sleightAiBusy
  });
}

export function bindSleightModalEvents() {
  const modal = document.getElementById('sleight-modal');
  const openModal = () => {
    db.sleightCalc = normalizeSleightState(db.sleightCalc);
    renderSleightModal(db.sleightCalc);
    syncSleightAiUi();
    modal?.classList.remove('hidden');
  };
  const closeModal = () => {
    modal?.classList.add('hidden');
  };
  const updateFromModal = (opts = {}) => {
    db.sleightCalc = readSleightModalInputs(db.sleightCalc, opts);
    saveDatabase(db);
    renderSleightModal(db.sleightCalc);
  };

  document.getElementById('btn-open-sleight')?.addEventListener('click', openModal);
  document.getElementById('btn-close-slg')?.addEventListener('click', closeModal);
  document.getElementById('btn-done-slg')?.addEventListener('click', closeModal);
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  document.getElementById('btn-slg-reset')?.addEventListener('click', () => {
    db.sleightCalc = createDefaultSleightState();
    sleightAiStatus = { msg: '', kind: '' };
    saveDatabase(db);
    renderSleightModal(db.sleightCalc);
    syncSleightAiUi();
  });

  document.getElementById('btn-slg-pull-scene')?.addEventListener('click', () => {
    const cur = readSleightModalInputs(db.sleightCalc);
    const actor = db.combatants.find((c) => c.id === (db.map?.selectedCombatantId || db.shooterId)) || db.combatants.at(0) || null;
    const target = db.combatants.find((c) => c.id === db.targetId && c.id !== actor?.id)
      || db.combatants.find((c) => c.id !== actor?.id)
      || null;
    db.sleightCalc = buildSleightPullFromScene(cur, actor, target, db);
    saveDatabase(db);
    renderSleightModal(db.sleightCalc);
  });

  document.getElementById('btn-slg-roll')?.addEventListener('click', () => {
    const manualIn = document.getElementById('slg-d100-input');
    const rawStr = (manualIn?.value || '').trim();
    const parsedVal = rawStr === '' ? NaN : parseFloat(rawStr);
    const explicitRoll = Number.isFinite(parsedVal) && parsedVal >= 1 && parsedVal <= 100
      ? Math.round(parsedVal)
      : null;
    db.sleightCalc = readSleightModalInputs(db.sleightCalc);
    const res = applySleightRoll(db.sleightCalc, explicitRoll);
    db.sleightCalc = res.state;
    if (manualIn) manualIn.value = '';
    saveDatabase(db);
    renderSleightModal(db.sleightCalc);
  });

  document.getElementById('btn-slg-ai-settings')?.addEventListener('click', () => {
    document.getElementById('slg-ai-settings')?.classList.toggle('hidden');
    syncSleightAiUi();
  });

  document.getElementById('btn-slg-ai-save-cfg')?.addEventListener('click', () => {
    const apiKey = document.getElementById('slg-ai-key-input')?.value || '';
    const model = document.getElementById('slg-ai-model-input')?.value || '';
    saveAiConfig({ apiKey, model });
    document.getElementById('slg-ai-settings')?.classList.add('hidden');
    sleightAiStatus = { msg: apiKey.trim() ? 'Gemini API settings saved locally.' : 'Saved model (no API key set).', kind: 'ok' };
    syncSleightAiUi();
  });

  document.getElementById('btn-slg-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    const keyIn = document.getElementById('slg-ai-key-input');
    if (keyIn) keyIn.value = '';
    sleightAiStatus = { msg: 'Stored Gemini API key cleared.', kind: 'ok' };
    syncSleightAiUi();
  });

  const runSleightAutofill = async () => {
    if (sleightAiBusy) return;
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('slg-ai-settings')?.classList.remove('hidden');
      sleightAiStatus = { msg: 'Add your Gemini API key in API Settings first.', kind: 'err' };
      syncSleightAiUi();
      return;
    }
    const query = (document.getElementById('slg-ai-query')?.value || '').trim();
    if (!query) {
      sleightAiStatus = { msg: 'Describe a pickpocketing, planting, palming, or frisk smuggling scenario to autofill.', kind: 'err' };
      syncSleightAiUi();
      return;
    }

    sleightAiBusy = true;
    sleightAiStatus = { msg: `Querying ${cfg.model} for "${query}"...`, kind: '' };
    syncSleightAiUi();

    try {
      const res = await queryGeminiForSleight({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const cur = readSleightModalInputs(db.sleightCalc);
      db.sleightCalc = normalizeSleightState(Object.assign({}, cur, res.sleight, {
        preset: 'custom',
        lastRollOutcome: null
      }));
      saveDatabase(db);
      sleightAiStatus = {
        msg: `Autofilled ${res.sleight.sceneName}: ${res.notes || 'Sleight / concealment parameters populated.'}`,
        kind: 'ok'
      };
      renderSleightModal(db.sleightCalc);
    } catch (err) {
      sleightAiStatus = { msg: err.message || 'Gemini autofill failed.', kind: 'err' };
    } finally {
      sleightAiBusy = false;
      syncSleightAiUi();
    }
  };

  document.getElementById('btn-slg-ai-fill')?.addEventListener('click', runSleightAutofill);
  document.getElementById('slg-ai-query')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runSleightAutofill();
    }
  });

  const ignoredIds = new Set(['slg-d100-input', 'slg-ai-query', 'slg-ai-key-input', 'slg-ai-model-input']);
  modal?.querySelectorAll('input, select').forEach((el) => {
    if (ignoredIds.has(el.id)) return;
    const ev = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(ev, () => updateFromModal({
      presetChanged: el.id === 'slg-preset'
    }));
  });
}
