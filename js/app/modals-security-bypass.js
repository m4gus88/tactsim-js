import { saveDatabase } from '../data.js';
import {
  createDefaultSecurityBypassState,
  normalizeSecurityBypassState,
  buildSecurityBypassPullFromScene,
  applySecurityBypassRoll
} from '../security-bypass.js';
import {
  readSecurityBypassModalInputs,
  renderSecurityBypassModal,
  renderSecurityBypassAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForSecurityBypass
} from '../ai-fill.js';
import { db } from './state.js';

let secAiBusy = false;
let secAiStatus = { msg: '', kind: '' };

function syncSecurityBypassAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('sec-ai-key-input');
  const modIn = document.getElementById('sec-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderSecurityBypassAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: secAiStatus.msg,
    statusKind: secAiStatus.kind,
    busy: secAiBusy
  });
}

export function bindSecurityBypassModalEvents() {
  const modal = document.getElementById('security-bypass-modal');
  const openModal = () => {
    db.securityBypassCalc = normalizeSecurityBypassState(db.securityBypassCalc);
    renderSecurityBypassModal(db.securityBypassCalc);
    syncSecurityBypassAiUi();
    modal?.classList.remove('hidden');
  };
  const closeModal = () => {
    modal?.classList.add('hidden');
  };
  const updateFromModal = (opts = {}) => {
    db.securityBypassCalc = readSecurityBypassModalInputs(db.securityBypassCalc, opts);
    saveDatabase(db);
    renderSecurityBypassModal(db.securityBypassCalc);
  };

  document.getElementById('btn-open-security-bypass')?.addEventListener('click', openModal);
  document.getElementById('btn-close-sec')?.addEventListener('click', closeModal);
  document.getElementById('btn-done-sec')?.addEventListener('click', closeModal);
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  document.getElementById('btn-sec-reset-session')?.addEventListener('click', () => {
    const cur = readSecurityBypassModalInputs(db.securityBypassCalc);
    db.securityBypassCalc = normalizeSecurityBypassState(Object.assign({}, cur, {
      mappedRecon: false,
      bypassProgressPct: 0,
      alarmTriggered: false,
      bypassed: false,
      elapsedSec: 0,
      attempts: 0,
      lastRollOutcome: null
    }));
    saveDatabase(db);
    renderSecurityBypassModal(db.securityBypassCalc);
  });

  document.getElementById('btn-sec-reset-all')?.addEventListener('click', () => {
    db.securityBypassCalc = createDefaultSecurityBypassState();
    secAiStatus = { msg: '', kind: '' };
    saveDatabase(db);
    renderSecurityBypassModal(db.securityBypassCalc);
    syncSecurityBypassAiUi();
  });

  document.getElementById('btn-sec-pull-scene')?.addEventListener('click', () => {
    const cur = readSecurityBypassModalInputs(db.securityBypassCalc);
    const op = db.combatants.find((c) => c.id === (db.map?.selectedCombatantId || db.shooterId)) || db.combatants.at(0) || null;
    db.securityBypassCalc = buildSecurityBypassPullFromScene(cur, op, db);
    saveDatabase(db);
    renderSecurityBypassModal(db.securityBypassCalc);
  });

  document.getElementById('btn-sec-roll')?.addEventListener('click', () => {
    const manualIn = document.getElementById('sec-d100-input');
    const rawStr = (manualIn?.value || '').trim();
    const parsedVal = rawStr === '' ? NaN : parseFloat(rawStr);
    const explicitRoll = Number.isFinite(parsedVal) && parsedVal >= 1 && parsedVal <= 100
      ? Math.round(parsedVal)
      : null;
    db.securityBypassCalc = readSecurityBypassModalInputs(db.securityBypassCalc);
    const res = applySecurityBypassRoll(db.securityBypassCalc, explicitRoll);
    db.securityBypassCalc = res.state;
    if (manualIn) manualIn.value = '';
    saveDatabase(db);
    renderSecurityBypassModal(db.securityBypassCalc);
  });

  document.getElementById('btn-sec-ai-settings')?.addEventListener('click', () => {
    document.getElementById('sec-ai-settings')?.classList.toggle('hidden');
    syncSecurityBypassAiUi();
  });

  document.getElementById('btn-sec-ai-save-cfg')?.addEventListener('click', () => {
    const apiKey = document.getElementById('sec-ai-key-input')?.value || '';
    const model = document.getElementById('sec-ai-model-input')?.value || '';
    saveAiConfig({ apiKey, model });
    document.getElementById('sec-ai-settings')?.classList.add('hidden');
    secAiStatus = { msg: apiKey.trim() ? 'Gemini API settings saved locally.' : 'Saved model (no API key set).', kind: 'ok' };
    syncSecurityBypassAiUi();
  });

  document.getElementById('btn-sec-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    const keyIn = document.getElementById('sec-ai-key-input');
    if (keyIn) keyIn.value = '';
    secAiStatus = { msg: 'Stored Gemini API key cleared.', kind: 'ok' };
    syncSecurityBypassAiUi();
  });

  const runSecAutofill = async () => {
    if (secAiBusy) return;
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('sec-ai-settings')?.classList.remove('hidden');
      secAiStatus = { msg: 'Add your Gemini API key in API Settings first.', kind: 'err' };
      syncSecurityBypassAiUi();
      return;
    }
    const query = (document.getElementById('sec-ai-query')?.value || '').trim();
    if (!query) {
      secAiStatus = { msg: 'Describe a motion sensor, CCTV camera, alarm loop, laser grid, or floor sensor to autofill.', kind: 'err' };
      syncSecurityBypassAiUi();
      return;
    }

    secAiBusy = true;
    secAiStatus = { msg: `Querying ${cfg.model} for "${query}"...`, kind: '' };
    syncSecurityBypassAiUi();

    try {
      const res = await queryGeminiForSecurityBypass({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const cur = readSecurityBypassModalInputs(db.securityBypassCalc);
      db.securityBypassCalc = normalizeSecurityBypassState(Object.assign({}, cur, res.securityBypass, {
        targetPreset: 'custom',
        mappedRecon: false,
        bypassProgressPct: 0,
        alarmTriggered: false,
        bypassed: false,
        elapsedSec: 0,
        attempts: 0,
        lastRollOutcome: null
      }));
      saveDatabase(db);
      secAiStatus = {
        msg: `Autofilled ${res.securityBypass.targetName}: ${res.notes || 'Security sensor profile populated.'}`,
        kind: 'ok'
      };
      renderSecurityBypassModal(db.securityBypassCalc);
    } catch (err) {
      secAiStatus = { msg: err.message || 'Gemini autofill failed.', kind: 'err' };
    } finally {
      secAiBusy = false;
      syncSecurityBypassAiUi();
    }
  };

  document.getElementById('btn-sec-ai-fill')?.addEventListener('click', runSecAutofill);
  document.getElementById('sec-ai-query')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runSecAutofill();
    }
  });

  const ignoredIds = new Set(['sec-d100-input', 'sec-ai-query', 'sec-ai-key-input', 'sec-ai-model-input']);
  modal?.querySelectorAll('input, select').forEach((el) => {
    if (ignoredIds.has(el.id)) return;
    const ev = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(ev, () => updateFromModal({
      presetChanged: el.id === 'sec-preset'
    }));
  });
}
