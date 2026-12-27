import { saveDatabase } from '../data.js';
import { computeEffectiveCapabilities } from '../medical.js';
import {
  createDefaultHackingState,
  normalizeHackingState,
  applyHackingAttempt
} from '../hacking.js';
import {
  readHackingModalInputs,
  renderHackingModal,
  renderHackingAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForHacking
} from '../ai-fill.js';
import { db } from './state.js';

let hackingAiBusy = false;
let hackingAiStatus = { msg: '', kind: '' };

function syncHackingAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('hack-ai-key-input');
  const modIn = document.getElementById('hack-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderHackingAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: hackingAiStatus.msg,
    statusKind: hackingAiStatus.kind,
    busy: hackingAiBusy
  });
}

export function bindHackingModalEvents() {
  const modal = document.getElementById('hacking-modal');
  const openModal = () => {
    db.hackingCalc = normalizeHackingState(db.hackingCalc);
    renderHackingModal(db.hackingCalc);
    syncHackingAiUi();
    modal?.classList.remove('hidden');
  };
  const closeModal = () => {
    modal?.classList.add('hidden');
  };
  const updateFromModal = (opts = {}) => {
    db.hackingCalc = readHackingModalInputs(db.hackingCalc, opts);
    saveDatabase(db);
    renderHackingModal(db.hackingCalc);
  };

  document.getElementById('btn-open-hacking')?.addEventListener('click', openModal);
  document.getElementById('btn-close-hacking')?.addEventListener('click', closeModal);
  document.getElementById('btn-done-hacking')?.addEventListener('click', closeModal);
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  document.getElementById('btn-hack-reset-session')?.addEventListener('click', () => {
    const cur = readHackingModalInputs(db.hackingCalc);
    db.hackingCalc = normalizeHackingState(Object.assign({}, cur, {
      progressPct: 0,
      alertPct: 0,
      accessLevel: 'none',
      lockoutActive: false,
      elapsedMin: 0,
      attempts: 0,
      lastRollOutcome: null
    }));
    saveDatabase(db);
    renderHackingModal(db.hackingCalc);
  });

  document.getElementById('btn-hack-reset-all')?.addEventListener('click', () => {
    db.hackingCalc = createDefaultHackingState();
    hackingAiStatus = { msg: '', kind: '' };
    saveDatabase(db);
    renderHackingModal(db.hackingCalc);
    syncHackingAiUi();
  });

  document.getElementById('btn-hack-pull-op')?.addEventListener('click', () => {
    const cur = readHackingModalInputs(db.hackingCalc);
    const op = db.combatants.find((c) => c.id === (db.map?.selectedCombatantId || db.shooterId)) || db.combatants.at(0) || null;
    if (op) {
      const caps = computeEffectiveCapabilities(op, db);
      cur.operatorSkill = Math.min(10, Math.max(1, Math.round((caps.effectiveSkill || op.skill || 5) * 2) / 2));
      const stressActive = Boolean(
        (op.medical?.pain >= 3) ||
        (op.medical?.shockPct >= 15) ||
        (op.stress?.suppressionPct >= 25) ||
        (op.stress?.panicState && op.stress.panicState !== 'calm')
      );
      cur.underFire = stressActive;
    }
    db.hackingCalc = normalizeHackingState(cur);
    saveDatabase(db);
    renderHackingModal(db.hackingCalc);
  });

  document.getElementById('btn-hack-roll')?.addEventListener('click', () => {
    const manualIn = document.getElementById('hack-d100-input');
    const rawStr = (manualIn?.value || '').trim();
    const parsedVal = rawStr === '' ? NaN : parseFloat(rawStr);
    const explicitRoll = Number.isFinite(parsedVal) && parsedVal >= 1 && parsedVal <= 100
      ? Math.round(parsedVal)
      : null;
    db.hackingCalc = readHackingModalInputs(db.hackingCalc);
    const res = applyHackingAttempt(db.hackingCalc, explicitRoll);
    db.hackingCalc = res.state;
    if (manualIn) manualIn.value = '';
    saveDatabase(db);
    renderHackingModal(db.hackingCalc);
  });

  document.getElementById('btn-hack-ai-settings')?.addEventListener('click', () => {
    document.getElementById('hack-ai-settings')?.classList.toggle('hidden');
    syncHackingAiUi();
  });

  document.getElementById('btn-hack-ai-save-cfg')?.addEventListener('click', () => {
    const apiKey = document.getElementById('hack-ai-key-input')?.value || '';
    const model = document.getElementById('hack-ai-model-input')?.value || '';
    saveAiConfig({ apiKey, model });
    document.getElementById('hack-ai-settings')?.classList.add('hidden');
    hackingAiStatus = { msg: apiKey.trim() ? 'Gemini API settings saved locally.' : 'Saved model (no API key set).', kind: 'ok' };
    syncHackingAiUi();
  });

  document.getElementById('btn-hack-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    const keyIn = document.getElementById('hack-ai-key-input');
    if (keyIn) keyIn.value = '';
    hackingAiStatus = { msg: 'Stored Gemini API key cleared.', kind: 'ok' };
    syncHackingAiUi();
  });

  const runHackingAutofill = async () => {
    if (hackingAiBusy) return;
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('hack-ai-settings')?.classList.remove('hidden');
      hackingAiStatus = { msg: 'Add your Gemini API key in API Settings first.', kind: 'err' };
      syncHackingAiUi();
      return;
    }
    const query = (document.getElementById('hack-ai-query')?.value || '').trim();
    if (!query) {
      hackingAiStatus = { msg: 'Describe a target computer, lock controller, router, or network to autofill.', kind: 'err' };
      syncHackingAiUi();
      return;
    }

    hackingAiBusy = true;
    hackingAiStatus = { msg: `Querying ${cfg.model} for "${query}"...`, kind: '' };
    syncHackingAiUi();

    try {
      const res = await queryGeminiForHacking({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const cur = readHackingModalInputs(db.hackingCalc);
      db.hackingCalc = normalizeHackingState(Object.assign({}, cur, res.hacking, {
        progressPct: 0,
        alertPct: 0,
        accessLevel: 'none',
        lockoutActive: false,
        elapsedMin: 0,
        attempts: 0,
        lastRollOutcome: null
      }));
      saveDatabase(db);
      hackingAiStatus = {
        msg: `Autofilled ${res.hacking.targetName}: ${res.notes || 'Target cybersecurity profile populated.'}`,
        kind: 'ok'
      };
      renderHackingModal(db.hackingCalc);
    } catch (err) {
      hackingAiStatus = { msg: err.message || 'Gemini autofill failed.', kind: 'err' };
    } finally {
      hackingAiBusy = false;
      syncHackingAiUi();
    }
  };

  document.getElementById('btn-hack-ai-fill')?.addEventListener('click', runHackingAutofill);
  document.getElementById('hack-ai-query')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runHackingAutofill();
    }
  });

  const ignoredIds = new Set(['hack-d100-input', 'hack-ai-query', 'hack-ai-key-input', 'hack-ai-model-input']);
  modal?.querySelectorAll('input, select').forEach((el) => {
    if (ignoredIds.has(el.id)) return;
    const ev = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(ev, () => updateFromModal({
      presetChanged: el.id === 'hack-preset'
    }));
  });
}
