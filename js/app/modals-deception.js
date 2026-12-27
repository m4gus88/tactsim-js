import { computeEffectiveCapabilities } from '../medical.js';
import { deriveDeceptionPresentation, resolveCombatantAppearance } from '../appearance.js';
import {
  createDefaultDeceptionState,
  normalizeDeceptionState,
  applyDeceptionRound
} from '../deception.js';
import {
  readDeceptionModalInputs,
  renderDeceptionModal,
  renderDeceptionAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForDeception
} from '../ai-fill.js';
import { db, persistAndRefresh } from './state.js';

let decAiBusy = false;
let decAiStatus = { msg: '', kind: '' };

function getActiveCombatant() {
  const selId = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
  return db.combatants.find((c) => c.id === selId) || db.combatants.at(0) || null;
}

function syncDecAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('dec-ai-key-input');
  const modIn = document.getElementById('dec-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderDeceptionAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: decAiStatus.msg,
    statusKind: decAiStatus.kind,
    busy: decAiBusy
  });
}

function renderWithSubject() {
  const op = getActiveCombatant();
  renderDeceptionModal(db.deceptionCalc, op?.name || null);
}

export function openDeceptionModal() {
  db.deceptionCalc = normalizeDeceptionState(db.deceptionCalc);
  renderWithSubject();
  syncDecAiUi();
  document.getElementById('deception-modal')?.classList.remove('hidden');
}

function closeDeceptionModal() {
  document.getElementById('deception-modal')?.classList.add('hidden');
}

export function bindDeceptionModalEvents() {
  document.getElementById('btn-open-deception')?.addEventListener('click', () => {
    document.getElementById('social-menu-dropdown')?.classList.add('hidden');
    openDeceptionModal();
  });

  document.getElementById('btn-close-deception')?.addEventListener('click', closeDeceptionModal);
  document.getElementById('btn-done-deception')?.addEventListener('click', closeDeceptionModal);

  const syncFromDom = (opts = {}) => {
    db.deceptionCalc = readDeceptionModalInputs(db.deceptionCalc, opts);
    renderWithSubject();
    persistAndRefresh();
  };

  document.getElementById('dec-preset')?.addEventListener('change', () => syncFromDom({ presetChanged: true }));

  [
    'dec-name', 'dec-scrutiny', 'dec-pretext', 'dec-plausibility', 'dec-prop',
    'dec-verify', 'dec-phys-tell', 'dec-poor-light', 'dec-presentation', 'dec-skill',
    'dec-impaired', 'dec-sleep-dep'
  ].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', () => syncFromDom());
  });

  document.getElementById('btn-dec-pull-subject')?.addEventListener('click', () => {
    const op = getActiveCombatant();
    if (!op) return;
    const eff = computeEffectiveCapabilities(op);
    const shock = op.medical?.shockPct ?? 0;
    const bleed = op.medical?.bleedRateMlSec ?? 0;
    const awakeH = op.medical?.survival?.awakeHours ?? 0;
    const impaired = shock >= 20 || bleed > 0.1 || (op.medical?.painLevel ?? 0) >= 35;

    const ap = resolveCombatantAppearance(op);
    db.deceptionCalc = normalizeDeceptionState(Object.assign({}, db.deceptionCalc, {
      deceiverSkill: Math.max(1, Math.min(10, Math.round(eff.effectiveSkill * 10) / 10)),
      presentation: deriveDeceptionPresentation(op),
      visiblyImpaired: Boolean(impaired),
      sleepDeprived: Number.isFinite(awakeH) && awakeH >= 24,
      hasPhysicalTell: Boolean(db.deceptionCalc?.hasPhysicalTell || ap.bloodstained || ap.hygienePct < 30 || bleed > 0.1 || (op.medical?.wounds || []).length > 0)
    }));
    renderWithSubject();
    persistAndRefresh();
  });

  document.getElementById('btn-dec-pull-weather')?.addEventListener('click', () => {
    const env = db.environment || {};
    const amb = env.ambientLight || 'daylight';
    const visM = Number.isFinite(env.visibilityM) ? env.visibilityM : 10000;
    const poorLightCover = amb !== 'daylight' || visM <= 250;

    db.deceptionCalc = normalizeDeceptionState(Object.assign({}, db.deceptionCalc, {
      poorLightCover
    }));
    renderWithSubject();
    persistAndRefresh();
  });

  document.getElementById('btn-dec-roll')?.addEventListener('click', () => {
    db.deceptionCalc = readDeceptionModalInputs(db.deceptionCalc);
    const d100Raw = document.getElementById('dec-d100-input')?.value;
    const rollVal = d100Raw !== '' ? Number(d100Raw) : null;
    const { state: nextSt } = applyDeceptionRound(db.deceptionCalc, rollVal);
    db.deceptionCalc = nextSt;
    renderWithSubject();
    persistAndRefresh();
  });

  document.getElementById('btn-dec-reset-round')?.addEventListener('click', () => {
    const st = normalizeDeceptionState(db.deceptionCalc);
    db.deceptionCalc = normalizeDeceptionState(Object.assign({}, st, {
      roundCount: 0,
      cogLoadPct: 0,
      coverIntegrityPct: 100,
      status: 'active',
      lastRollOutcome: null
    }));
    renderWithSubject();
    persistAndRefresh();
  });

  document.getElementById('btn-dec-reset-all')?.addEventListener('click', () => {
    db.deceptionCalc = createDefaultDeceptionState();
    decAiStatus = { msg: '', kind: '' };
    renderWithSubject();
    syncDecAiUi();
    persistAndRefresh();
  });

  document.getElementById('btn-dec-ai-settings')?.addEventListener('click', () => {
    document.getElementById('dec-ai-settings')?.classList.toggle('hidden');
    syncDecAiUi();
  });

  document.getElementById('btn-dec-ai-save-cfg')?.addEventListener('click', () => {
    const keyVal = document.getElementById('dec-ai-key-input')?.value || '';
    const modVal = document.getElementById('dec-ai-model-input')?.value || 'gemini-2.5-flash';
    saveAiConfig({ apiKey: keyVal, model: modVal });
    decAiStatus = { msg: 'Saved Gemini API settings locally.', kind: 'ok' };
    syncDecAiUi();
  });

  document.getElementById('btn-dec-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    decAiStatus = { msg: 'Cleared Gemini API key.', kind: 'ok' };
    syncDecAiUi();
  });

  document.getElementById('btn-dec-ai-fill')?.addEventListener('click', async () => {
    if (decAiBusy) return;
    const query = document.getElementById('dec-ai-query')?.value?.trim() || '';
    if (!query) {
      decAiStatus = { msg: 'Enter a deception, pretext or checkpoint scenario first.', kind: 'err' };
      syncDecAiUi();
      return;
    }
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('dec-ai-settings')?.classList.remove('hidden');
      decAiStatus = { msg: 'Paste a Gemini API key in API Settings first.', kind: 'err' };
      syncDecAiUi();
      return;
    }

    decAiBusy = true;
    decAiStatus = { msg: `Autofilling pretext via ${cfg.model}…`, kind: 'busy' };
    syncDecAiUi();

    try {
      const { decep, notes, model } = await queryGeminiForDeception({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const prev = readDeceptionModalInputs(db.deceptionCalc);
      db.deceptionCalc = normalizeDeceptionState(Object.assign({}, prev, decep, {
        roundCount: 0,
        cogLoadPct: 0,
        coverIntegrityPct: 100,
        status: 'active',
        lastRollOutcome: null
      }));
      renderWithSubject();
      persistAndRefresh();
      decAiStatus = {
        msg: `Filled (${model}): ${db.deceptionCalc.sceneName}${notes ? ` — ${notes}` : ''}`,
        kind: 'ok'
      };
    } catch (err) {
      decAiStatus = { msg: `AI Autofill failed: ${err?.message || err}`, kind: 'err' };
    } finally {
      decAiBusy = false;
      syncDecAiUi();
    }
  });
}
