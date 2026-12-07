import { computeEffectiveCapabilities } from '../medical.js';
import {
  createDefaultWaterSourcingState,
  normalizeWaterSourcingState,
  applyWaterSourcingRoll
} from '../water-sourcing.js';
import {
  readWaterModalInputs,
  renderWaterModal,
  renderWaterAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForWaterSourcing
} from '../ai-fill.js';
import { db, persistAndRefresh } from './state.js';

let watAiBusy = false;
let watAiStatus = { msg: '', kind: '' };

function getActiveCombatant() {
  const selId = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
  return db.combatants.find((c) => c.id === selId) || db.combatants.at(0) || null;
}

function syncWatAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('wat-ai-key-input');
  const modIn = document.getElementById('wat-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderWaterAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: watAiStatus.msg,
    statusKind: watAiStatus.kind,
    busy: watAiBusy
  });
}

function renderWithScout() {
  const op = getActiveCombatant();
  renderWaterModal(db.waterSourcingCalc, op?.name || null);
}

export function openWaterSourcingModal() {
  db.waterSourcingCalc = normalizeWaterSourcingState(db.waterSourcingCalc);
  renderWithScout();
  syncWatAiUi();
  document.getElementById('water-sourcing-modal')?.classList.remove('hidden');
}

function closeWaterSourcingModal() {
  document.getElementById('water-sourcing-modal')?.classList.add('hidden');
}

export function bindWaterSourcingModalEvents() {
  document.getElementById('btn-open-water')?.addEventListener('click', () => {
    document.getElementById('survival-menu-dropdown')?.classList.add('hidden');
    openWaterSourcingModal();
  });

  document.getElementById('btn-close-water')?.addEventListener('click', closeWaterSourcingModal);
  document.getElementById('btn-done-water')?.addEventListener('click', closeWaterSourcingModal);

  const syncFromDom = (opts = {}) => {
    db.waterSourcingCalc = readWaterModalInputs(db.waterSourcingCalc, opts);
    renderWithScout();
    persistAndRefresh();
  };

  document.getElementById('wat-preset')?.addEventListener('change', () => syncFromDom({ presetChanged: true }));
  document.getElementById('wat-source')?.addEventListener('change', () => syncFromDom({ sourceChanged: true }));

  [
    'wat-name', 'wat-turbidity', 'wat-method', 'wat-litres', 'wat-dwell',
    'wat-water-temp', 'wat-air-temp', 'wat-pressure', 'wat-rain', 'wat-area',
    'wat-sun', 'wat-skill', 'wat-cold-hands', 'wat-fire-ready',
    'wat-prefilter', 'wat-freeze-crack'
  ].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', () => syncFromDom());
  });

  document.getElementById('btn-wat-pull-scout')?.addEventListener('click', () => {
    const op = getActiveCombatant();
    if (!op) return;
    const eff = computeEffectiveCapabilities(op);
    const coreTemp = op.medical?.coreTempC ?? 37.0;
    const coldHands = Number.isFinite(coreTemp) && coreTemp < 35.0;

    db.waterSourcingCalc = normalizeWaterSourcingState(Object.assign({}, db.waterSourcingCalc, {
      scoutSkill: Math.max(1, Math.min(10, Math.round(eff.effectiveSkill * 10) / 10)),
      coldHandsImpaired: coldHands
    }));
    renderWithScout();
    persistAndRefresh();
  });

  document.getElementById('btn-wat-pull-weather')?.addEventListener('click', () => {
    const env = db.environment || {};
    const amb = env.ambientLight || 'daylight';
    const sunlight = (amb === 'starlight' || amb === 'pitch_dark' || amb === 'twilight')
      ? 'night_shade'
      : 'full_sun';

    db.waterSourcingCalc = normalizeWaterSourcingState(Object.assign({}, db.waterSourcingCalc, {
      airTempC: Number.isFinite(env.tempC) ? env.tempC : 14,
      pressureHpa: Number.isFinite(env.pressureHpa) ? env.pressureHpa : 1013,
      sunlight
    }));
    renderWithScout();
    persistAndRefresh();
  });

  document.getElementById('btn-wat-roll')?.addEventListener('click', () => {
    db.waterSourcingCalc = readWaterModalInputs(db.waterSourcingCalc);
    const d100Raw = document.getElementById('wat-d100-input')?.value;
    const rollVal = d100Raw !== '' ? Number(d100Raw) : null;
    const { state: nextSt } = applyWaterSourcingRoll(db.waterSourcingCalc, rollVal);
    db.waterSourcingCalc = nextSt;
    renderWithScout();
    persistAndRefresh();
  });

  document.getElementById('btn-wat-reset-bag')?.addEventListener('click', () => {
    db.waterSourcingCalc = normalizeWaterSourcingState(Object.assign({}, db.waterSourcingCalc, {
      hoursSpent: 0,
      totalPotableMl: 0,
      lastRollOutcome: null
    }));
    renderWithScout();
    persistAndRefresh();
  });

  document.getElementById('btn-wat-reset-all')?.addEventListener('click', () => {
    db.waterSourcingCalc = createDefaultWaterSourcingState();
    watAiStatus = { msg: '', kind: '' };
    renderWithScout();
    syncWatAiUi();
    persistAndRefresh();
  });

  document.getElementById('btn-wat-ai-settings')?.addEventListener('click', () => {
    document.getElementById('wat-ai-settings')?.classList.toggle('hidden');
    syncWatAiUi();
  });

  document.getElementById('btn-wat-ai-save-cfg')?.addEventListener('click', () => {
    const keyVal = document.getElementById('wat-ai-key-input')?.value || '';
    const modVal = document.getElementById('wat-ai-model-input')?.value || 'gemini-2.5-flash';
    saveAiConfig({ apiKey: keyVal, model: modVal });
    watAiStatus = { msg: 'Saved Gemini API settings locally.', kind: 'ok' };
    syncWatAiUi();
  });

  document.getElementById('btn-wat-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    watAiStatus = { msg: 'Cleared Gemini API key.', kind: 'ok' };
    syncWatAiUi();
  });

  document.getElementById('btn-wat-ai-fill')?.addEventListener('click', async () => {
    if (watAiBusy) return;
    const query = document.getElementById('wat-ai-query')?.value?.trim() || '';
    if (!query) {
      watAiStatus = { msg: 'Enter a water source or purification scenario first.', kind: 'err' };
      syncWatAiUi();
      return;
    }
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('wat-ai-settings')?.classList.remove('hidden');
      watAiStatus = { msg: 'Paste a Gemini API key in API Settings first.', kind: 'err' };
      syncWatAiUi();
      return;
    }

    watAiBusy = true;
    watAiStatus = { msg: `Autofilling water source via ${cfg.model}…`, kind: 'busy' };
    syncWatAiUi();

    try {
      const { water, notes, model } = await queryGeminiForWaterSourcing({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const prev = readWaterModalInputs(db.waterSourcingCalc);
      db.waterSourcingCalc = normalizeWaterSourcingState(Object.assign({}, prev, water, {
        hoursSpent: 0,
        totalPotableMl: 0,
        lastRollOutcome: null
      }));
      renderWithScout();
      persistAndRefresh();
      watAiStatus = {
        msg: `Filled (${model}): ${db.waterSourcingCalc.sceneName}${notes ? ` — ${notes}` : ''}`,
        kind: 'ok'
      };
    } catch (err) {
      watAiStatus = { msg: `AI Autofill failed: ${err?.message || err}`, kind: 'err' };
    } finally {
      watAiBusy = false;
      syncWatAiUi();
    }
  });
}
