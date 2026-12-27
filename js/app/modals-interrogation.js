import { computeEffectiveCapabilities } from '../medical.js';
import { resolveCombatantAppearance } from '../appearance.js';
import {
  createDefaultInterrogationState,
  normalizeInterrogationState,
  applyInterrogationRound
} from '../interrogation.js';
import {
  readInterrogationModalInputs,
  renderInterrogationModal,
  renderInterrogationAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForInterrogation
} from '../ai-fill.js';
import { db, persistAndRefresh } from './state.js';

let intAiBusy = false;
let intAiStatus = { msg: '', kind: '' };

function getActiveCombatant() {
  const selId = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
  return db.combatants.find((c) => c.id === selId) || db.combatants.at(0) || null;
}

function getTargetCombatant() {
  return db.combatants.find((c) => c.id === db.targetId) || null;
}

function syncIntAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('int-ai-key-input');
  const modIn = document.getElementById('int-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderInterrogationAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: intAiStatus.msg,
    statusKind: intAiStatus.kind,
    busy: intAiBusy
  });
}

function renderWithInterrogator() {
  const op = getActiveCombatant();
  renderInterrogationModal(db.interrogationCalc, op?.name || null);
}

export function openInterrogationModal() {
  db.interrogationCalc = normalizeInterrogationState(db.interrogationCalc);
  renderWithInterrogator();
  syncIntAiUi();
  document.getElementById('interrogation-modal')?.classList.remove('hidden');
}

function closeInterrogationModal() {
  document.getElementById('interrogation-modal')?.classList.add('hidden');
}

export function bindInterrogationModalEvents() {
  document.getElementById('btn-open-interrogation')?.addEventListener('click', () => {
    document.getElementById('social-menu-dropdown')?.classList.add('hidden');
    openInterrogationModal();
  });

  document.getElementById('btn-close-interrogation')?.addEventListener('click', closeInterrogationModal);
  document.getElementById('btn-done-interrogation')?.addEventListener('click', closeInterrogationModal);

  const syncFromDom = (opts = {}) => {
    db.interrogationCalc = readInterrogationModalInputs(db.interrogationCalc, opts);
    renderWithInterrogator();
    persistAndRefresh();
  };

  document.getElementById('int-preset')?.addEventListener('change', () => syncFromDom({ presetChanged: true }));

  [
    'int-name', 'int-approach', 'int-subject', 'int-evidence',
    'int-interp', 'int-wounded', 'int-soiled', 'int-urgent', 'int-skill'
  ].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', () => syncFromDom());
  });

  document.getElementById('btn-int-pull-session')?.addEventListener('click', () => {
    const op = getActiveCombatant();
    const tgt = getTargetCombatant();
    if (!op) return;
    const eff = computeEffectiveCapabilities(op);
    let subjectWounded = db.interrogationCalc?.subjectWounded ?? false;
    let subjectSoiledDeprived = db.interrogationCalc?.subjectSoiledDeprived ?? false;
    if (tgt && tgt.id !== op.id) {
      const shock = tgt.medical?.shockPct ?? 0;
      const pain = tgt.medical?.painLevel ?? 0;
      const bleed = tgt.medical?.bleedRateMlSec ?? 0;
      subjectWounded = shock >= 20 || pain >= 30 || bleed > 0.1 || (tgt.medical?.wounds || []).length > 0;
      const tgtAp = resolveCombatantAppearance(tgt);
      subjectSoiledDeprived = tgtAp.bloodstained || tgtAp.hygienePct < 45;
    }

    db.interrogationCalc = normalizeInterrogationState(Object.assign({}, db.interrogationCalc, {
      interrogatorSkill: Math.max(1, Math.min(10, Math.round(eff.effectiveSkill * 10) / 10)),
      subjectWounded,
      subjectSoiledDeprived
    }));
    renderWithInterrogator();
    persistAndRefresh();
  });

  document.getElementById('btn-int-roll')?.addEventListener('click', () => {
    db.interrogationCalc = readInterrogationModalInputs(db.interrogationCalc);
    const bRaw = document.getElementById('int-d100-input')?.value;
    const tRaw = document.getElementById('int-truth-input')?.value;
    const bRoll = bRaw !== '' ? Number(bRaw) : null;
    const tRoll = tRaw !== '' ? Number(tRaw) : null;
    const { state: nextSt } = applyInterrogationRound(db.interrogationCalc, bRoll, tRoll);
    db.interrogationCalc = nextSt;
    renderWithInterrogator();
    persistAndRefresh();
  });

  document.getElementById('btn-int-reset-session')?.addEventListener('click', () => {
    const st = normalizeInterrogationState(db.interrogationCalc);
    db.interrogationCalc = normalizeInterrogationState(Object.assign({}, st, {
      resistancePct: 100,
      sessionsCount: 0,
      hoursSpent: 0,
      status: 'active',
      lastRollOutcome: null
    }));
    renderWithInterrogator();
    persistAndRefresh();
  });

  document.getElementById('btn-int-reset-all')?.addEventListener('click', () => {
    db.interrogationCalc = createDefaultInterrogationState();
    intAiStatus = { msg: '', kind: '' };
    renderWithInterrogator();
    syncIntAiUi();
    persistAndRefresh();
  });

  document.getElementById('btn-int-ai-settings')?.addEventListener('click', () => {
    document.getElementById('int-ai-settings')?.classList.toggle('hidden');
    syncIntAiUi();
  });

  document.getElementById('btn-int-ai-save-cfg')?.addEventListener('click', () => {
    const keyVal = document.getElementById('int-ai-key-input')?.value || '';
    const modVal = document.getElementById('int-ai-model-input')?.value || 'gemini-2.5-flash';
    saveAiConfig({ apiKey: keyVal, model: modVal });
    intAiStatus = { msg: 'Saved Gemini API settings locally.', kind: 'ok' };
    syncIntAiUi();
  });

  document.getElementById('btn-int-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    intAiStatus = { msg: 'Cleared Gemini API key.', kind: 'ok' };
    syncIntAiUi();
  });

  document.getElementById('btn-int-ai-fill')?.addEventListener('click', async () => {
    if (intAiBusy) return;
    const query = document.getElementById('int-ai-query')?.value?.trim() || '';
    if (!query) {
      intAiStatus = { msg: 'Enter an interrogation or elicitation scenario first.', kind: 'err' };
      syncIntAiUi();
      return;
    }
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('int-ai-settings')?.classList.remove('hidden');
      intAiStatus = { msg: 'Paste a Gemini API key in API Settings first.', kind: 'err' };
      syncIntAiUi();
      return;
    }

    intAiBusy = true;
    intAiStatus = { msg: `Autofilling session via ${cfg.model}…`, kind: 'busy' };
    syncIntAiUi();

    try {
      const { interr, notes, model } = await queryGeminiForInterrogation({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const prev = readInterrogationModalInputs(db.interrogationCalc);
      db.interrogationCalc = normalizeInterrogationState(Object.assign({}, prev, interr, {
        resistancePct: 100,
        sessionsCount: 0,
        hoursSpent: 0,
        status: 'active',
        lastRollOutcome: null
      }));
      renderWithInterrogator();
      persistAndRefresh();
      intAiStatus = {
        msg: `Filled (${model}): ${db.interrogationCalc.sceneName}${notes ? ` — ${notes}` : ''}`,
        kind: 'ok'
      };
    } catch (err) {
      intAiStatus = { msg: `AI Autofill failed: ${err?.message || err}`, kind: 'err' };
    } finally {
      intAiBusy = false;
      syncIntAiUi();
    }
  });
}
