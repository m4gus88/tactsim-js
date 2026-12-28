import { saveDatabase } from '../data.js';
import {
  createDefaultForgeryState,
  normalizeForgeryState,
  buildForgeryPullFromScene,
  rollForgeryCraftPrep,
  rollForgeryInspection
} from '../forgery.js';
import {
  readForgeryModalInputs,
  renderForgeryModal,
  renderForgeryAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForForgery
} from '../ai-fill.js';
import { db } from './state.js';

let frgAiBusy = false;
let frgAiStatus = { msg: '', kind: '' };

function syncForgeryAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('frg-ai-key-input');
  const modIn = document.getElementById('frg-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderForgeryAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: frgAiStatus.msg,
    statusKind: frgAiStatus.kind,
    busy: frgAiBusy
  });
}

function consumeManualRoll() {
  const manualIn = document.getElementById('frg-d100-input');
  const rawStr = (manualIn?.value || '').trim();
  const parsedVal = rawStr === '' ? NaN : parseFloat(rawStr);
  const explicitRoll = Number.isFinite(parsedVal) && parsedVal >= 1 && parsedVal <= 100
    ? Math.round(parsedVal)
    : null;
  if (manualIn) manualIn.value = '';
  return explicitRoll;
}

export function bindForgeryModalEvents() {
  const modal = document.getElementById('forgery-modal');
  const openModal = () => {
    db.forgeryCalc = normalizeForgeryState(db.forgeryCalc);
    renderForgeryModal(db.forgeryCalc);
    syncForgeryAiUi();
    modal?.classList.remove('hidden');
  };
  const closeModal = () => {
    modal?.classList.add('hidden');
  };
  const updateFromModal = (opts = {}) => {
    db.forgeryCalc = readForgeryModalInputs(db.forgeryCalc, opts);
    saveDatabase(db);
    renderForgeryModal(db.forgeryCalc);
  };

  document.getElementById('btn-open-forgery')?.addEventListener('click', openModal);
  document.getElementById('btn-close-frg')?.addEventListener('click', closeModal);
  document.getElementById('btn-done-frg')?.addEventListener('click', closeModal);
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  document.getElementById('btn-frg-reset')?.addEventListener('click', () => {
    db.forgeryCalc = createDefaultForgeryState();
    frgAiStatus = { msg: '', kind: '' };
    saveDatabase(db);
    renderForgeryModal(db.forgeryCalc);
    syncForgeryAiUi();
  });

  document.getElementById('btn-frg-pull-scene')?.addEventListener('click', () => {
    const cur = readForgeryModalInputs(db.forgeryCalc);
    const actor = db.combatants.find((c) => c.id === (db.map?.selectedCombatantId || db.shooterId)) || db.combatants.at(0) || null;
    const insp = db.combatants.find((c) => c.id === db.targetId && c.id !== actor?.id)
      || db.combatants.find((c) => c.id !== actor?.id)
      || null;
    db.forgeryCalc = buildForgeryPullFromScene(cur, actor, insp, db);
    saveDatabase(db);
    renderForgeryModal(db.forgeryCalc);
  });

  document.getElementById('btn-frg-roll-craft')?.addEventListener('click', () => {
    const explicitRoll = consumeManualRoll();
    db.forgeryCalc = readForgeryModalInputs(db.forgeryCalc);
    const res = rollForgeryCraftPrep(db.forgeryCalc, explicitRoll);
    db.forgeryCalc = res.state;
    saveDatabase(db);
    renderForgeryModal(db.forgeryCalc);
  });

  document.getElementById('btn-frg-roll-inspect')?.addEventListener('click', () => {
    const explicitRoll = consumeManualRoll();
    db.forgeryCalc = readForgeryModalInputs(db.forgeryCalc);
    const res = rollForgeryInspection(db.forgeryCalc, explicitRoll);
    db.forgeryCalc = res.state;
    saveDatabase(db);
    renderForgeryModal(db.forgeryCalc);
  });

  document.getElementById('btn-frg-ai-settings')?.addEventListener('click', () => {
    document.getElementById('frg-ai-settings')?.classList.toggle('hidden');
    syncForgeryAiUi();
  });

  document.getElementById('btn-frg-ai-save-cfg')?.addEventListener('click', () => {
    const apiKey = document.getElementById('frg-ai-key-input')?.value || '';
    const model = document.getElementById('frg-ai-model-input')?.value || '';
    saveAiConfig({ apiKey, model });
    document.getElementById('frg-ai-settings')?.classList.add('hidden');
    frgAiStatus = { msg: apiKey.trim() ? 'Gemini API settings saved locally.' : 'Saved model (no API key set).', kind: 'ok' };
    syncForgeryAiUi();
  });

  document.getElementById('btn-frg-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    const keyIn = document.getElementById('frg-ai-key-input');
    if (keyIn) keyIn.value = '';
    frgAiStatus = { msg: 'Stored Gemini API key cleared.', kind: 'ok' };
    syncForgeryAiUi();
  });

  const runForgeryAutofill = async () => {
    if (frgAiBusy) return;
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('frg-ai-settings')?.classList.remove('hidden');
      frgAiStatus = { msg: 'Add your Gemini API key in API Settings first.', kind: 'err' };
      syncForgeryAiUi();
      return;
    }
    const query = (document.getElementById('frg-ai-query')?.value || '').trim();
    if (!query) {
      frgAiStatus = { msg: 'Describe a disguise, impersonation, counterfeit seal, banknote, or forged passport to autofill.', kind: 'err' };
      syncForgeryAiUi();
      return;
    }

    frgAiBusy = true;
    frgAiStatus = { msg: `Querying ${cfg.model} for "${query}"...`, kind: '' };
    syncForgeryAiUi();

    try {
      const res = await queryGeminiForForgery({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const cur = readForgeryModalInputs(db.forgeryCalc);
      db.forgeryCalc = normalizeForgeryState(Object.assign({}, cur, res.forgery, {
        preset: 'custom',
        craftedQualityPct: 65,
        craftedLabel: 'Untested Baseline (65%)',
        lastRollOutcome: null
      }));
      saveDatabase(db);
      frgAiStatus = {
        msg: `Autofilled ${res.forgery.sceneName}: ${res.notes || 'Disguise / forgery scenario populated.'}`,
        kind: 'ok'
      };
      renderForgeryModal(db.forgeryCalc);
    } catch (err) {
      frgAiStatus = { msg: err.message || 'Gemini autofill failed.', kind: 'err' };
    } finally {
      frgAiBusy = false;
      syncForgeryAiUi();
    }
  };

  document.getElementById('btn-frg-ai-fill')?.addEventListener('click', runForgeryAutofill);
  document.getElementById('frg-ai-query')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runForgeryAutofill();
    }
  });

  const ignoredIds = new Set(['frg-d100-input', 'frg-ai-query', 'frg-ai-key-input', 'frg-ai-model-input']);
  modal?.querySelectorAll('input, select').forEach((el) => {
    if (ignoredIds.has(el.id)) return;
    const ev = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(ev, () => updateFromModal({
      presetChanged: el.id === 'frg-preset'
    }));
  });
}
