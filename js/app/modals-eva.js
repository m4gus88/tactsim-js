import { saveDatabase } from '../data.js';
import {
  createDefaultEvaState,
  normalizeEvaState,
  buildEvaPullFromScene,
  resolveEvaRoll,
  applyEvaOutcomeToCombatant
} from '../eva.js';
import {
  readEvaModalInputs,
  renderEvaModal,
  renderEvaAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForEva
} from '../ai-fill.js';
import { db, persistAndRefresh } from './state.js';

let evaAiBusy = false;
let evaAiStatus = { msg: '', kind: '' };
let evaFeedback = '';

function getActiveAstronaut() {
  const selId = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
  return db.combatants.find((c) => c.id === selId) || db.combatants.at(0) || null;
}

function syncEvaAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('eva-ai-key-input');
  const modIn = document.getElementById('eva-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderEvaAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: evaAiStatus.msg,
    statusKind: evaAiStatus.kind,
    busy: evaAiBusy
  });
}

export function bindEvaModalEvents() {
  const modal = document.getElementById('eva-modal');
  const openModal = () => {
    db.evaCalc = normalizeEvaState(db.evaCalc);
    evaFeedback = '';
    renderEvaModal(db.evaCalc, evaFeedback);
    syncEvaAiUi();
    modal?.classList.remove('hidden');
  };
  const closeModal = () => {
    modal?.classList.add('hidden');
  };
  const updateFromModal = (opts = {}) => {
    db.evaCalc = readEvaModalInputs(db.evaCalc, opts);
    saveDatabase(db);
    renderEvaModal(db.evaCalc, evaFeedback);
  };

  document.getElementById('btn-open-eva')?.addEventListener('click', openModal);
  document.getElementById('btn-close-eva')?.addEventListener('click', closeModal);
  document.getElementById('btn-done-eva')?.addEventListener('click', closeModal);
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  document.getElementById('btn-eva-reset')?.addEventListener('click', () => {
    db.evaCalc = createDefaultEvaState();
    evaAiStatus = { msg: '', kind: '' };
    evaFeedback = '';
    saveDatabase(db);
    renderEvaModal(db.evaCalc, evaFeedback);
    syncEvaAiUi();
  });

  document.getElementById('btn-eva-pull-scene')?.addEventListener('click', () => {
    const cur = readEvaModalInputs(db.evaCalc);
    const astro = getActiveAstronaut();
    db.evaCalc = buildEvaPullFromScene(cur, astro, db);
    evaFeedback = astro ? `Pulled ${astro.name} stats & environment.` : '';
    saveDatabase(db);
    renderEvaModal(db.evaCalc, evaFeedback);
  });

  document.getElementById('btn-eva-roll')?.addEventListener('click', () => {
    const manualIn = document.getElementById('eva-d100-input');
    const rawStr = (manualIn?.value || '').trim();
    const parsedVal = rawStr === '' ? NaN : parseFloat(rawStr);
    const explicitRoll = Number.isFinite(parsedVal) && parsedVal >= 1 && parsedVal <= 100
      ? Math.round(parsedVal)
      : null;
    db.evaCalc = readEvaModalInputs(db.evaCalc);
    const res = resolveEvaRoll(db.evaCalc, explicitRoll);
    db.evaCalc = res.state;
    if (manualIn) manualIn.value = '';
    saveDatabase(db);
    renderEvaModal(db.evaCalc, evaFeedback);
  });

  document.getElementById('btn-eva-apply-med')?.addEventListener('click', () => {
    const astro = getActiveAstronaut();
    if (!astro) {
      evaFeedback = 'No active combatant selected.';
      renderEvaModal(db.evaCalc, evaFeedback);
      return;
    }
    db.evaCalc = readEvaModalInputs(db.evaCalc);
    const applied = applyEvaOutcomeToCombatant(astro, db.evaCalc, db.evaCalc.lastRollOutcome);
    evaFeedback = applied?.note || 'Applied EVA physiological outcome.';
    persistAndRefresh();
    renderEvaModal(db.evaCalc, evaFeedback);
  });

  document.getElementById('btn-eva-ai-settings')?.addEventListener('click', () => {
    document.getElementById('eva-ai-settings')?.classList.toggle('hidden');
    syncEvaAiUi();
  });

  document.getElementById('btn-eva-ai-save-cfg')?.addEventListener('click', () => {
    const apiKey = document.getElementById('eva-ai-key-input')?.value || '';
    const model = document.getElementById('eva-ai-model-input')?.value || '';
    saveAiConfig({ apiKey, model });
    document.getElementById('eva-ai-settings')?.classList.add('hidden');
    evaAiStatus = { msg: apiKey.trim() ? 'Gemini API settings saved locally.' : 'Saved model (no API key set).', kind: 'ok' };
    syncEvaAiUi();
  });

  document.getElementById('btn-eva-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    const keyIn = document.getElementById('eva-ai-key-input');
    if (keyIn) keyIn.value = '';
    evaAiStatus = { msg: 'Stored Gemini API key cleared.', kind: 'ok' };
    syncEvaAiUi();
  });

  const runEvaAutofill = async () => {
    if (evaAiBusy) return;
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('eva-ai-settings')?.classList.remove('hidden');
      evaAiStatus = { msg: 'Add your Gemini API key in API Settings first.', kind: 'err' };
      syncEvaAiUi();
      return;
    }
    const query = (document.getElementById('eva-ai-query')?.value || '').trim();
    if (!query) {
      evaAiStatus = { msg: 'Describe an orbital EVA, tumble recovery, or hull breach scenario to autofill.', kind: 'err' };
      syncEvaAiUi();
      return;
    }

    evaAiBusy = true;
    evaAiStatus = { msg: `Querying ${cfg.model} for "${query}"...`, kind: '' };
    syncEvaAiUi();

    try {
      const res = await queryGeminiForEva({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const cur = readEvaModalInputs(db.evaCalc);
      db.evaCalc = normalizeEvaState(Object.assign({}, cur, res.eva, {
        preset: 'custom',
        lastRollOutcome: null
      }));
      saveDatabase(db);
      evaAiStatus = {
        msg: `Autofilled ${res.eva.sceneName}: ${res.notes || 'Zero-G EVA scenario populated.'}`,
        kind: 'ok'
      };
      renderEvaModal(db.evaCalc, evaFeedback);
    } catch (err) {
      evaAiStatus = { msg: err.message || 'Gemini autofill failed.', kind: 'err' };
    } finally {
      evaAiBusy = false;
      syncEvaAiUi();
    }
  };

  document.getElementById('btn-eva-ai-fill')?.addEventListener('click', runEvaAutofill);
  document.getElementById('eva-ai-query')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runEvaAutofill();
    }
  });

  document.getElementById('eva-preset')?.addEventListener('change', () => updateFromModal({ presetChanged: true }));
  document.getElementById('eva-suit')?.addEventListener('change', () => updateFromModal({ suitChanged: true }));
  const liveIds = [
    'eva-scene-name', 'eva-mode', 'eva-exertion', 'eva-tools', 'eva-env',
    'eva-skill', 'eva-agility', 'eva-task-sec', 'eva-cabin-vol', 'eva-breach-area',
    'eva-start-press', 'eva-transfer-dist', 'eva-transfer-time', 'eva-rel-drift',
    'eva-tumble-rpm', 'eva-dv-budget', 'eva-elapsed-min', 'eva-tethered'
  ];
  liveIds.forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    const evType = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(evType, () => updateFromModal());
  });
}
