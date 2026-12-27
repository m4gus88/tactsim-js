import { saveDatabase } from '../data.js';
import {
  createDefaultClinicalState,
  normalizeClinicalState,
  buildClinicalSnapshotFromCombatant,
  resolveClinicalProcedureRoll,
  applyClinicalOutcomeToCombatant
} from '../clinical-medicine.js';
import {
  readClinicalModalInputs,
  renderClinicalModal,
  renderClinicalAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForClinical
} from '../ai-fill.js';
import { db, appHooks, persistAndRefresh, drawMap } from './state.js';

let clinicalAiBusy = false;
let clinicalAiStatus = { msg: '', kind: '' };

function syncClinicalAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('clin-ai-key-input');
  const modIn = document.getElementById('clin-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderClinicalAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: clinicalAiStatus.msg,
    statusKind: clinicalAiStatus.kind,
    busy: clinicalAiBusy
  });
}

export function openClinicalModalForCombatant(combatantId = null) {
  db.clinicalCalc = normalizeClinicalState(db.clinicalCalc);
  if (combatantId) {
    const c = db.combatants.find((x) => x.id === combatantId);
    if (c) {
      db.clinicalCalc = buildClinicalSnapshotFromCombatant(c, db.clinicalCalc);
      saveDatabase(db);
    }
  }
  renderClinicalModal(db.clinicalCalc, db.combatants);
  syncClinicalAiUi();
  document.getElementById('clinical-modal')?.classList.remove('hidden');
}

export function bindClinicalModalEvents() {
  const modal = document.getElementById('clinical-modal');
  const openModal = () => openClinicalModalForCombatant(null);
  const closeModal = () => {
    modal?.classList.add('hidden');
  };
  const updateFromModal = () => {
    db.clinicalCalc = readClinicalModalInputs(db.clinicalCalc);
    saveDatabase(db);
    renderClinicalModal(db.clinicalCalc, db.combatants);
  };

  document.getElementById('btn-open-clinical')?.addEventListener('click', openModal);
  document.getElementById('btn-close-clinical')?.addEventListener('click', closeModal);
  document.getElementById('btn-done-clinical')?.addEventListener('click', closeModal);
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  const setClinicalMode = (nextMode) => {
    const cur = readClinicalModalInputs(db.clinicalCalc);
    db.clinicalCalc = normalizeClinicalState(Object.assign({}, cur, {
      mode: nextMode === 'disease' ? 'disease' : 'trauma',
      lastRollOutcome: null
    }));
    saveDatabase(db);
    renderClinicalModal(db.clinicalCalc, db.combatants);
  };
  document.getElementById('btn-clin-mode-trauma')?.addEventListener('click', () => setClinicalMode('trauma'));
  document.getElementById('btn-clin-mode-disease')?.addEventListener('click', () => setClinicalMode('disease'));

  document.getElementById('btn-clin-pull-patient')?.addEventListener('click', () => {
    const selId = document.getElementById('clin-patient-select')?.value || db.map?.selectedCombatantId || db.targetId;
    const patient = db.combatants.find((c) => c.id === selId) || db.combatants.find((c) => (c.medical?.wounds?.length || 0) > 0) || db.combatants.at(0) || null;
    if (!patient) return;
    db.clinicalCalc = buildClinicalSnapshotFromCombatant(patient, readClinicalModalInputs(db.clinicalCalc));
    saveDatabase(db);
    renderClinicalModal(db.clinicalCalc, db.combatants);
  });

  document.getElementById('btn-clin-reset-all')?.addEventListener('click', () => {
    db.clinicalCalc = createDefaultClinicalState();
    clinicalAiStatus = { msg: '', kind: '' };
    saveDatabase(db);
    renderClinicalModal(db.clinicalCalc, db.combatants);
    syncClinicalAiUi();
  });

  document.getElementById('btn-clin-roll')?.addEventListener('click', () => {
    const manualIn = document.getElementById('clin-d100-input');
    const rawStr = (manualIn?.value || '').trim();
    const parsedVal = rawStr === '' ? NaN : parseFloat(rawStr);
    const explicitRoll = Number.isFinite(parsedVal) && parsedVal >= 1 && parsedVal <= 100
      ? Math.round(parsedVal)
      : null;
    db.clinicalCalc = readClinicalModalInputs(db.clinicalCalc);
    const res = resolveClinicalProcedureRoll(db.clinicalCalc, explicitRoll);
    db.clinicalCalc = res.state;
    if (manualIn) manualIn.value = '';
    saveDatabase(db);
    renderClinicalModal(db.clinicalCalc, db.combatants);
  });

  document.getElementById('btn-clin-apply-patient')?.addEventListener('click', () => {
    const cur = normalizeClinicalState(db.clinicalCalc);
    if (!cur.patientId || !cur.lastRollOutcome) return;
    const patient = db.combatants.find((c) => c.id === cur.patientId);
    if (!patient) return;
    const applied = applyClinicalOutcomeToCombatant(patient, cur, cur.lastRollOutcome);
    if (applied) {
      db.clinicalCalc = buildClinicalSnapshotFromCombatant(patient, cur);
      db.clinicalCalc.notes = applied.note;
      persistAndRefresh();
      drawMap();
      renderClinicalModal(db.clinicalCalc, db.combatants);
      const rollOutEl = document.getElementById('clin-out-roll-result');
      if (rollOutEl) {
        rollOutEl.textContent = `Applied to ${applied.note}`;
        rollOutEl.style.color = '#3fb950';
      }
      appHooks.refreshMedicalModalView?.();
      appHooks.refreshBallisticsView?.();
    }
  });

  document.getElementById('btn-clin-ai-settings')?.addEventListener('click', () => {
    document.getElementById('clin-ai-settings')?.classList.toggle('hidden');
    syncClinicalAiUi();
  });

  document.getElementById('btn-clin-ai-save-cfg')?.addEventListener('click', () => {
    const apiKey = document.getElementById('clin-ai-key-input')?.value || '';
    const model = document.getElementById('clin-ai-model-input')?.value || '';
    saveAiConfig({ apiKey, model });
    document.getElementById('clin-ai-settings')?.classList.add('hidden');
    clinicalAiStatus = { msg: apiKey.trim() ? 'Gemini API settings saved locally.' : 'Saved model (no API key set).', kind: 'ok' };
    syncClinicalAiUi();
  });

  document.getElementById('btn-clin-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    const keyIn = document.getElementById('clin-ai-key-input');
    if (keyIn) keyIn.value = '';
    clinicalAiStatus = { msg: 'Stored Gemini API key cleared.', kind: 'ok' };
    syncClinicalAiUi();
  });

  const runClinicalAutofill = async () => {
    if (clinicalAiBusy) return;
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('clin-ai-settings')?.classList.remove('hidden');
      clinicalAiStatus = { msg: 'Add your Gemini API key in API Settings first.', kind: 'err' };
      syncClinicalAiUi();
      return;
    }
    const query = (document.getElementById('clin-ai-query')?.value || '').trim();
    if (!query) {
      clinicalAiStatus = { msg: 'Describe a trauma injury, surgical facility, or medical emergency to autofill.', kind: 'err' };
      syncClinicalAiUi();
      return;
    }

    clinicalAiBusy = true;
    clinicalAiStatus = { msg: `Querying ${cfg.model} for "${query}"...`, kind: '' };
    syncClinicalAiUi();

    try {
      const res = await queryGeminiForClinical({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const cur = readClinicalModalInputs(db.clinicalCalc);
      db.clinicalCalc = normalizeClinicalState(Object.assign({}, cur, res.clinical, {
        lastRollOutcome: null
      }));
      saveDatabase(db);
      clinicalAiStatus = {
        msg: `Autofilled ${res.clinical.patientName}: ${res.notes || 'Clinical trauma parameters populated.'}`,
        kind: 'ok'
      };
      renderClinicalModal(db.clinicalCalc, db.combatants);
    } catch (err) {
      clinicalAiStatus = { msg: err.message || 'Gemini autofill failed.', kind: 'err' };
    } finally {
      clinicalAiBusy = false;
      syncClinicalAiUi();
    }
  };

  document.getElementById('btn-clin-ai-fill')?.addEventListener('click', runClinicalAutofill);
  document.getElementById('clin-ai-query')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runClinicalAutofill();
    }
  });

  const ignoredIds = new Set(['clin-d100-input', 'clin-ai-query', 'clin-ai-key-input', 'clin-ai-model-input']);
  modal?.querySelectorAll('input, select').forEach((el) => {
    if (ignoredIds.has(el.id)) return;
    const ev = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(ev, updateFromModal);
  });

  appHooks.openClinicalModalForCombatant = openClinicalModalForCombatant;
}
