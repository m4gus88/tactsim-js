import { saveDatabase } from '../data.js';
import {
  createDefaultSurveillanceState,
  normalizeSurveillanceState,
  buildSurveillancePullFromScene,
  applySurveillanceDisguiseSwap,
  applySurveillanceLegRoll
} from '../surveillance.js';
import {
  readSurveillanceModalInputs,
  renderSurveillanceModal,
  renderSurveillanceAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForSurveillance
} from '../ai-fill.js';
import { db } from './state.js';

let sdrAiBusy = false;
let sdrAiStatus = { msg: '', kind: '' };

function syncSurveillanceAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('sdr-ai-key-input');
  const modIn = document.getElementById('sdr-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderSurveillanceAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: sdrAiStatus.msg,
    statusKind: sdrAiStatus.kind,
    busy: sdrAiBusy
  });
}

export function bindSurveillanceModalEvents() {
  const modal = document.getElementById('surveillance-modal');
  const openModal = () => {
    db.surveillanceCalc = normalizeSurveillanceState(db.surveillanceCalc);
    renderSurveillanceModal(db.surveillanceCalc);
    syncSurveillanceAiUi();
    modal?.classList.remove('hidden');
  };
  const closeModal = () => {
    modal?.classList.add('hidden');
  };
  const updateFromModal = (opts = {}) => {
    db.surveillanceCalc = readSurveillanceModalInputs(db.surveillanceCalc, opts);
    saveDatabase(db);
    renderSurveillanceModal(db.surveillanceCalc);
  };

  document.getElementById('btn-open-surveillance')?.addEventListener('click', openModal);
  document.getElementById('btn-close-sdr')?.addEventListener('click', closeModal);
  document.getElementById('btn-done-sdr')?.addEventListener('click', closeModal);
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  document.getElementById('btn-sdr-swap-disguise')?.addEventListener('click', () => {
    db.surveillanceCalc = readSurveillanceModalInputs(db.surveillanceCalc);
    db.surveillanceCalc = applySurveillanceDisguiseSwap(db.surveillanceCalc);
    saveDatabase(db);
    renderSurveillanceModal(db.surveillanceCalc);
  });

  document.getElementById('btn-sdr-reset-route')?.addEventListener('click', () => {
    const cur = readSurveillanceModalInputs(db.surveillanceCalc);
    db.surveillanceCalc = normalizeSurveillanceState(Object.assign({}, cur, {
      disguiseUsed: false,
      heatPct: 0,
      legCount: 0,
      elapsedMin: 0,
      distanceKm: 0,
      contactStatus: 'locked',
      lastRollOutcome: null
    }));
    saveDatabase(db);
    renderSurveillanceModal(db.surveillanceCalc);
  });

  document.getElementById('btn-sdr-reset-all')?.addEventListener('click', () => {
    db.surveillanceCalc = createDefaultSurveillanceState();
    sdrAiStatus = { msg: '', kind: '' };
    saveDatabase(db);
    renderSurveillanceModal(db.surveillanceCalc);
    syncSurveillanceAiUi();
  });

  document.getElementById('btn-sdr-pull-scene')?.addEventListener('click', () => {
    const cur = readSurveillanceModalInputs(db.surveillanceCalc);
    const actor = db.combatants.find((c) => c.id === (db.map?.selectedCombatantId || db.shooterId)) || db.combatants.at(0) || null;
    const target = db.combatants.find((c) => c.id === db.targetId && c.id !== actor?.id)
      || db.combatants.find((c) => c.id !== actor?.id)
      || null;
    db.surveillanceCalc = buildSurveillancePullFromScene(cur, actor, target, db);
    saveDatabase(db);
    renderSurveillanceModal(db.surveillanceCalc);
  });

  document.getElementById('btn-sdr-roll')?.addEventListener('click', () => {
    const manualIn = document.getElementById('sdr-d100-input');
    const rawStr = (manualIn?.value || '').trim();
    const parsedVal = rawStr === '' ? NaN : parseFloat(rawStr);
    const explicitRoll = Number.isFinite(parsedVal) && parsedVal >= 1 && parsedVal <= 100
      ? Math.round(parsedVal)
      : null;
    db.surveillanceCalc = readSurveillanceModalInputs(db.surveillanceCalc);
    const res = applySurveillanceLegRoll(db.surveillanceCalc, explicitRoll);
    db.surveillanceCalc = res.state;
    if (manualIn) manualIn.value = '';
    saveDatabase(db);
    renderSurveillanceModal(db.surveillanceCalc);
  });

  document.getElementById('btn-sdr-ai-settings')?.addEventListener('click', () => {
    document.getElementById('sdr-ai-settings')?.classList.toggle('hidden');
    syncSurveillanceAiUi();
  });

  document.getElementById('btn-sdr-ai-save-cfg')?.addEventListener('click', () => {
    const apiKey = document.getElementById('sdr-ai-key-input')?.value || '';
    const model = document.getElementById('sdr-ai-model-input')?.value || '';
    saveAiConfig({ apiKey, model });
    document.getElementById('sdr-ai-settings')?.classList.add('hidden');
    sdrAiStatus = { msg: apiKey.trim() ? 'Gemini API settings saved locally.' : 'Saved model (no API key set).', kind: 'ok' };
    syncSurveillanceAiUi();
  });

  document.getElementById('btn-sdr-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    const keyIn = document.getElementById('sdr-ai-key-input');
    if (keyIn) keyIn.value = '';
    sdrAiStatus = { msg: 'Stored Gemini API key cleared.', kind: 'ok' };
    syncSurveillanceAiUi();
  });

  const runSurveillanceAutofill = async () => {
    if (sdrAiBusy) return;
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('sdr-ai-settings')?.classList.remove('hidden');
      sdrAiStatus = { msg: 'Add your Gemini API key in API Settings first.', kind: 'err' };
      syncSurveillanceAiUi();
      return;
    }
    const query = (document.getElementById('sdr-ai-query')?.value || '').trim();
    if (!query) {
      sdrAiStatus = { msg: 'Describe an urban tailing or counter-surveillance SDR scenario to autofill.', kind: 'err' };
      syncSurveillanceAiUi();
      return;
    }

    sdrAiBusy = true;
    sdrAiStatus = { msg: `Querying ${cfg.model} for "${query}"...`, kind: '' };
    syncSurveillanceAiUi();

    try {
      const res = await queryGeminiForSurveillance({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const cur = readSurveillanceModalInputs(db.surveillanceCalc);
      db.surveillanceCalc = normalizeSurveillanceState(Object.assign({}, cur, res.surveillance, {
        preset: 'custom',
        disguiseUsed: false,
        heatPct: 0,
        legCount: 0,
        elapsedMin: 0,
        distanceKm: 0,
        contactStatus: 'locked',
        lastRollOutcome: null
      }));
      saveDatabase(db);
      sdrAiStatus = {
        msg: `Autofilled ${res.surveillance.sceneName}: ${res.notes || 'Surveillance / SDR route populated.'}`,
        kind: 'ok'
      };
      renderSurveillanceModal(db.surveillanceCalc);
    } catch (err) {
      sdrAiStatus = { msg: err.message || 'Gemini autofill failed.', kind: 'err' };
    } finally {
      sdrAiBusy = false;
      syncSurveillanceAiUi();
    }
  };

  document.getElementById('btn-sdr-ai-fill')?.addEventListener('click', runSurveillanceAutofill);
  document.getElementById('sdr-ai-query')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runSurveillanceAutofill();
    }
  });

  const ignoredIds = new Set(['sdr-d100-input', 'sdr-ai-query', 'sdr-ai-key-input', 'sdr-ai-model-input']);
  modal?.querySelectorAll('input, select').forEach((el) => {
    if (ignoredIds.has(el.id)) return;
    const ev = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(ev, () => updateFromModal({
      presetChanged: el.id === 'sdr-preset'
    }));
  });
}
