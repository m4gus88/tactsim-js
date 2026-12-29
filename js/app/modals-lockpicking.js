import { saveDatabase } from '../data.js';
import {
  normalizeMedicalState,
  computeEffectiveCapabilities
} from '../medical.js';
import { getEffectiveNonCombatSkill } from '../character-gen.js';
import {
  createDefaultLockpickingState,
  normalizeLockpickingState,
  applyLockpickingRoll
} from '../lockpicking.js';
import {
  readLockpickingModalInputs,
  renderLockpickingModal,
  renderLockpickingAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForLock
} from '../ai-fill.js';
import { db } from './state.js';

let lockAiBusy = false;
let lockAiStatus = { msg: '', kind: '' };

function syncLockAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('lock-ai-key-input');
  const modIn = document.getElementById('lock-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderLockpickingAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: lockAiStatus.msg,
    statusKind: lockAiStatus.kind,
    busy: lockAiBusy
  });
}

export function bindLockpickingModalEvents() {
  const openModal = () => {
    db.lockpickingCalc = normalizeLockpickingState(db.lockpickingCalc);
    renderLockpickingModal(db.lockpickingCalc);
    syncLockAiUi();
    document.getElementById('lockpicking-modal')?.classList.remove('hidden');
  };
  const closeModal = () => {
    document.getElementById('lockpicking-modal')?.classList.add('hidden');
  };
  const updateFromModal = (presetChanged = false) => {
    db.lockpickingCalc = readLockpickingModalInputs(db.lockpickingCalc, { presetChanged });
    saveDatabase(db);
    renderLockpickingModal(db.lockpickingCalc);
  };

  document.getElementById('btn-open-lockpicking')?.addEventListener('click', openModal);
  document.getElementById('btn-close-lockpicking')?.addEventListener('click', closeModal);
  document.getElementById('btn-done-lockpicking')?.addEventListener('click', closeModal);

  document.getElementById('btn-lock-reset-all')?.addEventListener('click', () => {
    db.lockpickingCalc = createDefaultLockpickingState();
    lockAiStatus = { msg: '', kind: '' };
    saveDatabase(db);
    renderLockpickingModal(db.lockpickingCalc);
    syncLockAiUi();
  });

  document.getElementById('btn-lock-reset-attempt')?.addEventListener('click', () => {
    db.lockpickingCalc = Object.assign(normalizeLockpickingState(db.lockpickingCalc), {
      progressPct: 0,
      attempts: 0,
      elapsedTotalSec: 0,
      falseSetActive: false,
      jammed: false,
      opened: false,
      d100Roll: null,
      lastRollOutcome: null
    });
    saveDatabase(db);
    renderLockpickingModal(db.lockpickingCalc);
  });

  document.getElementById('btn-lock-clear-jam')?.addEventListener('click', () => {
    db.lockpickingCalc = Object.assign(normalizeLockpickingState(db.lockpickingCalc), {
      jammed: false,
      lastRollOutcome: null
    });
    saveDatabase(db);
    renderLockpickingModal(db.lockpickingCalc);
  });

  document.getElementById('btn-lock-roll')?.addEventListener('click', () => {
    const manualIn = document.getElementById('lock-d100-input');
    const rawVal = parseFloat(manualIn?.value);
    const explicitRoll = Number.isFinite(rawVal) && rawVal >= 1 && rawVal <= 100 ? Math.round(rawVal) : null;
    db.lockpickingCalc = readLockpickingModalInputs(db.lockpickingCalc);
    const res = applyLockpickingRoll(db.lockpickingCalc, explicitRoll);
    db.lockpickingCalc = res.nextState;
    if (manualIn) manualIn.value = '';
    saveDatabase(db);
    renderLockpickingModal(db.lockpickingCalc);
  });

  document.getElementById('btn-lock-pull-operator')?.addEventListener('click', () => {
    const cid = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
    const char = db.combatants.find((c) => c.id === cid) || null;
    const cur = normalizeLockpickingState(db.lockpickingCalc);
    if (char) {
      const caps = computeEffectiveCapabilities(char, db);
      const med = normalizeMedicalState(char.medical, char);
      cur.operatorSkill = getEffectiveNonCombatSkill(char, 'mechanics', db, 5);
      if ((caps.lostArms?.length || 0) >= 1 || med.armsDisabled) {
        cur.stress = 'one_hand';
      } else if ((med.fatigue?.adrenalinePct || 0) >= 40 || med.painLoad >= 30) {
        cur.stress = 'adrenaline';
      } else {
        cur.stress = 'calm';
      }
    }
    const amb = db.environment?.ambientLight || 'daylight';
    cur.access = amb === 'pitch_dark' ? 'blind_dark' : 'comfortable';
    db.lockpickingCalc = normalizeLockpickingState(cur);
    saveDatabase(db);
    renderLockpickingModal(db.lockpickingCalc);
  });

  document.getElementById('btn-lock-ai-settings')?.addEventListener('click', () => {
    const panel = document.getElementById('lock-ai-settings');
    if (panel) panel.classList.toggle('hidden');
    syncLockAiUi();
  });

  document.getElementById('btn-lock-ai-save-cfg')?.addEventListener('click', () => {
    const apiKey = document.getElementById('lock-ai-key-input')?.value || '';
    const model = document.getElementById('lock-ai-model-input')?.value || '';
    saveAiConfig({ apiKey, model });
    document.getElementById('lock-ai-settings')?.classList.add('hidden');
    lockAiStatus = { msg: apiKey.trim() ? 'Gemini API settings saved locally.' : 'Saved model (no API key set).', kind: 'ok' };
    syncLockAiUi();
  });

  document.getElementById('btn-lock-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    const keyIn = document.getElementById('lock-ai-key-input');
    if (keyIn) keyIn.value = '';
    lockAiStatus = { msg: 'Stored Gemini API key cleared.', kind: 'ok' };
    syncLockAiUi();
  });

  const runLockAutofill = async () => {
    if (lockAiBusy) return;
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('lock-ai-settings')?.classList.remove('hidden');
      lockAiStatus = { msg: 'Add your Gemini API key in API Settings first.', kind: 'err' };
      syncLockAiUi();
      return;
    }
    const query = (document.getElementById('lock-ai-query')?.value || '').trim();
    if (!query) {
      lockAiStatus = { msg: 'Enter a lock make, model, or description to autofill.', kind: 'err' };
      syncLockAiUi();
      return;
    }

    lockAiBusy = true;
    lockAiStatus = { msg: `Querying ${cfg.model} for "${query}"...`, kind: '' };
    syncLockAiUi();

    try {
      const res = await queryGeminiForLock({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const cur = readLockpickingModalInputs(db.lockpickingCalc);
      db.lockpickingCalc = normalizeLockpickingState(Object.assign({}, cur, res.lock, {
        progressPct: 0,
        attempts: 0,
        elapsedTotalSec: 0,
        falseSetActive: false,
        jammed: false,
        opened: false,
        d100Roll: null,
        lastRollOutcome: null
      }));
      saveDatabase(db);
      lockAiStatus = {
        msg: `Autofilled ${res.lock.lockName}: ${res.notes || 'Lock specs populated.'}`,
        kind: 'ok'
      };
      renderLockpickingModal(db.lockpickingCalc);
    } catch (err) {
      lockAiStatus = { msg: err.message || 'Gemini autofill failed.', kind: 'err' };
    } finally {
      lockAiBusy = false;
      syncLockAiUi();
    }
  };

  document.getElementById('btn-lock-ai-fill')?.addEventListener('click', runLockAutofill);
  document.getElementById('lock-ai-query')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runLockAutofill();
    }
  });

  const ignoredIds = new Set(['lock-d100-input', 'lock-ai-query', 'lock-ai-key-input', 'lock-ai-model-input']);
  document.getElementById('lockpicking-modal')?.querySelectorAll('input, select').forEach((el) => {
    if (ignoredIds.has(el.id)) return;
    const ev = el.tagName === 'SELECT' ? 'change' : 'input';
    el.addEventListener(ev, () => updateFromModal(el.id === 'lock-preset'));
  });
}
