import { saveDatabase } from '../data.js';
import {
  normalizeMedicalState,
  computeEffectiveCapabilities
} from '../medical.js';
import {
  createDefaultHotwiringState,
  normalizeHotwiringState,
  applyHotwiringRoll
} from '../hotwiring.js';
import {
  readHotwiringModalInputs,
  renderHotwiringModal,
  renderHotwiringAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForVehicle
} from '../ai-fill.js';
import { db } from './state.js';

let hwAiBusy = false;
let hwAiStatus = { msg: '', kind: '' };

function syncHwAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('hw-ai-key-input');
  const modIn = document.getElementById('hw-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderHotwiringAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: hwAiStatus.msg,
    statusKind: hwAiStatus.kind,
    busy: hwAiBusy
  });
}

export function bindHotwiringModalEvents() {
  const openModal = () => {
    db.hotwiringCalc = normalizeHotwiringState(db.hotwiringCalc);
    renderHotwiringModal(db.hotwiringCalc);
    syncHwAiUi();
    document.getElementById('hotwiring-modal')?.classList.remove('hidden');
  };
  const closeModal = () => {
    document.getElementById('hotwiring-modal')?.classList.add('hidden');
  };
  const updateFromModal = (presetChanged = false) => {
    db.hotwiringCalc = readHotwiringModalInputs(db.hotwiringCalc, { presetChanged });
    saveDatabase(db);
    renderHotwiringModal(db.hotwiringCalc);
  };

  document.getElementById('btn-open-hotwiring')?.addEventListener('click', openModal);
  document.getElementById('btn-close-hotwiring')?.addEventListener('click', closeModal);
  document.getElementById('btn-done-hotwiring')?.addEventListener('click', closeModal);

  document.getElementById('btn-hw-reset-all')?.addEventListener('click', () => {
    db.hotwiringCalc = createDefaultHotwiringState();
    hwAiStatus = { msg: '', kind: '' };
    saveDatabase(db);
    renderHotwiringModal(db.hotwiringCalc);
    syncHwAiUi();
  });

  document.getElementById('btn-hw-reset-attempt')?.addEventListener('click', () => {
    const cur = normalizeHotwiringState(db.hotwiringCalc);
    db.hotwiringCalc = normalizeHotwiringState(Object.assign({}, cur, {
      progressPct: 0,
      attempts: 0,
      elapsedTotalSec: 0,
      steeringCleared: cur.steeringLock === 'none',
      alarmTripped: false,
      alarmDisarmed: false,
      fuseBlown: false,
      lockoutSec: 0,
      started: false,
      driveable: false,
      noRestartWarn: false,
      d100Roll: null,
      lastRollOutcome: null
    }));
    saveDatabase(db);
    renderHotwiringModal(db.hotwiringCalc);
  });

  document.getElementById('btn-hw-fix-fuse')?.addEventListener('click', () => {
    const cur = normalizeHotwiringState(db.hotwiringCalc);
    db.hotwiringCalc = normalizeHotwiringState(Object.assign({}, cur, {
      fuseBlown: false,
      elapsedTotalSec: Math.round((cur.elapsedTotalSec + 25) * 10) / 10,
      lastRollOutcome: null
    }));
    saveDatabase(db);
    renderHotwiringModal(db.hotwiringCalc);
  });

  document.getElementById('btn-hw-wait-lockout')?.addEventListener('click', () => {
    const cur = normalizeHotwiringState(db.hotwiringCalc);
    const waitSec = cur.lockoutSec || 0;
    db.hotwiringCalc = normalizeHotwiringState(Object.assign({}, cur, {
      lockoutSec: 0,
      elapsedTotalSec: Math.round((cur.elapsedTotalSec + waitSec) * 10) / 10,
      lastRollOutcome: null
    }));
    saveDatabase(db);
    renderHotwiringModal(db.hotwiringCalc);
  });

  document.getElementById('btn-hw-cut-alarm')?.addEventListener('click', () => {
    const cur = normalizeHotwiringState(db.hotwiringCalc);
    db.hotwiringCalc = normalizeHotwiringState(Object.assign({}, cur, {
      alarmTripped: false,
      alarmDisarmed: true,
      elapsedTotalSec: Math.round((cur.elapsedTotalSec + 12) * 10) / 10,
      lastRollOutcome: null
    }));
    saveDatabase(db);
    renderHotwiringModal(db.hotwiringCalc);
  });

  document.getElementById('btn-hw-roll')?.addEventListener('click', () => {
    const manualIn = document.getElementById('hw-d100-input');
    const rawVal = parseFloat(manualIn?.value);
    const explicitRoll = Number.isFinite(rawVal) && rawVal >= 1 && rawVal <= 100 ? Math.round(rawVal) : null;
    db.hotwiringCalc = readHotwiringModalInputs(db.hotwiringCalc);
    const res = applyHotwiringRoll(db.hotwiringCalc, explicitRoll);
    db.hotwiringCalc = res.nextState;
    if (manualIn) manualIn.value = '';
    saveDatabase(db);
    renderHotwiringModal(db.hotwiringCalc);
  });

  document.getElementById('btn-hw-pull-operator')?.addEventListener('click', () => {
    const cid = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
    const char = db.combatants.find((c) => c.id === cid) || null;
    const cur = normalizeHotwiringState(db.hotwiringCalc);
    if (char) {
      const caps = computeEffectiveCapabilities(char, db);
      const med = normalizeMedicalState(char.medical, char);
      cur.operatorSkill = Math.min(10, Math.max(1, Math.round((caps.effectiveSkill || char.skill || 5) * 2) / 2));
      if ((caps.lostArms?.length || 0) >= 1 || med.armsDisabled) {
        cur.stress = 'one_hand';
      } else if ((med.fatigue?.adrenalinePct || 0) >= 40 || med.painLoad >= 30) {
        cur.stress = 'adrenaline';
      } else {
        cur.stress = 'calm';
      }
    }
    const amb = db.environment?.ambientLight || 'daylight';
    cur.lighting = amb === 'daylight' ? 'daylight' : amb === 'pitch_dark' ? 'dark_footwell' : 'dome_penlight';
    db.hotwiringCalc = normalizeHotwiringState(cur);
    saveDatabase(db);
    renderHotwiringModal(db.hotwiringCalc);
  });

  document.getElementById('btn-hw-ai-settings')?.addEventListener('click', () => {
    const panel = document.getElementById('hw-ai-settings');
    if (panel) panel.classList.toggle('hidden');
    syncHwAiUi();
  });

  document.getElementById('btn-hw-ai-save-cfg')?.addEventListener('click', () => {
    const apiKey = document.getElementById('hw-ai-key-input')?.value || '';
    const model = document.getElementById('hw-ai-model-input')?.value || '';
    saveAiConfig({ apiKey, model });
    document.getElementById('hw-ai-settings')?.classList.add('hidden');
    hwAiStatus = { msg: apiKey.trim() ? 'Gemini API settings saved locally.' : 'Saved model (no API key set).', kind: 'ok' };
    syncHwAiUi();
  });

  document.getElementById('btn-hw-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    const keyIn = document.getElementById('hw-ai-key-input');
    if (keyIn) keyIn.value = '';
    hwAiStatus = { msg: 'Stored Gemini API key cleared.', kind: 'ok' };
    syncHwAiUi();
  });

  const runVehicleAutofill = async () => {
    if (hwAiBusy) return;
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('hw-ai-settings')?.classList.remove('hidden');
      hwAiStatus = { msg: 'Add your Gemini API key in API Settings first.', kind: 'err' };
      syncHwAiUi();
      return;
    }
    const query = (document.getElementById('hw-ai-query')?.value || '').trim();
    if (!query) {
      hwAiStatus = { msg: 'Enter a vehicle year, make, and model to autofill.', kind: 'err' };
      syncHwAiUi();
      return;
    }

    hwAiBusy = true;
    hwAiStatus = { msg: `Querying ${cfg.model} for "${query}"...`, kind: '' };
    syncHwAiUi();

    try {
      const res = await queryGeminiForVehicle({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const cur = readHotwiringModalInputs(db.hotwiringCalc);
      db.hotwiringCalc = normalizeHotwiringState(Object.assign({}, cur, res.vehicle, {
        progressPct: 0,
        attempts: 0,
        elapsedTotalSec: 0,
        steeringCleared: res.vehicle.steeringLock === 'none',
        alarmTripped: false,
        alarmDisarmed: false,
        fuseBlown: false,
        lockoutSec: 0,
        started: false,
        driveable: false,
        noRestartWarn: false,
        d100Roll: null,
        lastRollOutcome: null
      }));
      saveDatabase(db);
      hwAiStatus = {
        msg: `Autofilled ${res.vehicle.vehicleName}: ${res.notes || 'Security specs populated.'}`,
        kind: 'ok'
      };
      renderHotwiringModal(db.hotwiringCalc);
    } catch (err) {
      hwAiStatus = { msg: err.message || 'Gemini autofill failed.', kind: 'err' };
    } finally {
      hwAiBusy = false;
      syncHwAiUi();
    }
  };

  document.getElementById('btn-hw-ai-fill')?.addEventListener('click', runVehicleAutofill);
  document.getElementById('hw-ai-query')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runVehicleAutofill();
    }
  });

  const ignoredIds = new Set(['hw-d100-input', 'hw-ai-query', 'hw-ai-key-input', 'hw-ai-model-input']);
  document.getElementById('hotwiring-modal')?.querySelectorAll('input, select').forEach((el) => {
    if (ignoredIds.has(el.id)) return;
    const ev = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(ev, () => updateFromModal(el.id === 'hw-preset'));
  });
}
