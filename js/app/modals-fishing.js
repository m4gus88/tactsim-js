import { computeEffectiveCapabilities } from '../medical.js';
import {
  createDefaultFishingState,
  normalizeFishingState,
  applyFishingRoll
} from '../fishing.js';
import {
  readFishingModalInputs,
  renderFishingModal,
  renderFishingAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForFishing
} from '../ai-fill.js';
import { db, persistAndRefresh } from './state.js';

let fishAiBusy = false;
let fishAiStatus = { msg: '', kind: '' };

function getActiveCombatant() {
  const selId = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
  return db.combatants.find((c) => c.id === selId) || db.combatants.at(0) || null;
}

function syncFishAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('fish-ai-key-input');
  const modIn = document.getElementById('fish-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderFishingAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: fishAiStatus.msg,
    statusKind: fishAiStatus.kind,
    busy: fishAiBusy
  });
}

function renderWithAngler() {
  const op = getActiveCombatant();
  renderFishingModal(db.fishingCalc, op?.name || null);
}

export function openFishingModal() {
  db.fishingCalc = normalizeFishingState(db.fishingCalc);
  renderWithAngler();
  syncFishAiUi();
  document.getElementById('fishing-modal')?.classList.remove('hidden');
}

function closeFishingModal() {
  document.getElementById('fishing-modal')?.classList.add('hidden');
}

export function bindFishingModalEvents() {
  document.getElementById('btn-open-fishing')?.addEventListener('click', () => {
    document.getElementById('survival-menu-dropdown')?.classList.add('hidden');
    openFishingModal();
  });

  document.getElementById('btn-close-fishing')?.addEventListener('click', closeFishingModal);
  document.getElementById('btn-done-fishing')?.addEventListener('click', closeFishingModal);

  const syncFromDom = (opts = {}) => {
    db.fishingCalc = readFishingModalInputs(db.fishingCalc, opts);
    renderWithAngler();
    persistAndRefresh();
  };

  document.getElementById('fish-preset')?.addEventListener('change', () => syncFromDom({ presetChanged: true }));
  document.getElementById('fish-waterbody')?.addEventListener('change', () => syncFromDom({ waterBodyChanged: true }));
  document.getElementById('fish-method')?.addEventListener('change', () => syncFromDom({ methodChanged: true }));

  [
    'fish-mode', 'fish-name', 'fish-species', 'fish-turbidity', 'fish-window',
    'fish-bait', 'fish-pressure', 'fish-current', 'fish-line', 'fish-gear-count',
    'fish-skill', 'fish-soak', 'fish-water-temp', 'fish-air-temp',
    'fish-cold-hands', 'fish-stringer'
  ].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', () => syncFromDom());
  });

  document.getElementById('btn-fish-pull-angler')?.addEventListener('click', () => {
    const op = getActiveCombatant();
    if (!op) return;
    const eff = computeEffectiveCapabilities(op);
    const coreTemp = op.medical?.coreTempC ?? 37.0;
    const coldHands = Number.isFinite(coreTemp) && coreTemp < 35.0;

    db.fishingCalc = normalizeFishingState(Object.assign({}, db.fishingCalc, {
      anglerSkill: Math.max(1, Math.min(10, Math.round(eff.effectiveSkill * 10) / 10)),
      coldHandsImpaired: coldHands
    }));
    renderWithAngler();
    persistAndRefresh();
  });

  document.getElementById('btn-fish-pull-weather')?.addEventListener('click', () => {
    const env = db.environment || {};
    const amb = env.ambientLight || 'daylight';
    const timeWindow = (amb === 'starlight' || amb === 'pitch_dark')
      ? 'night_nocturnal'
      : amb === 'twilight'
        ? 'dawn_dusk'
        : (db.fishingCalc?.timeWindow || 'morning_overcast');

    const airT = Number.isFinite(env.tempC) ? env.tempC : 12;
    const prevWater = Number.isFinite(db.fishingCalc?.waterTempC) ? db.fishingCalc.waterTempC : 11;
    // Approximate thermal equilibration between air temp and shallow water
    const waterT = Math.round(Math.max(0, Math.min(32, prevWater * 0.6 + airT * 0.4)) * 10) / 10;

    db.fishingCalc = normalizeFishingState(Object.assign({}, db.fishingCalc, {
      airTempC: airT,
      waterTempC: waterT,
      pressureHpa: Number.isFinite(env.pressureHpa) ? env.pressureHpa : 1013,
      timeWindow
    }));
    renderWithAngler();
    persistAndRefresh();
  });

  document.getElementById('btn-fish-roll')?.addEventListener('click', () => {
    db.fishingCalc = readFishingModalInputs(db.fishingCalc);
    const d100Raw = document.getElementById('fish-d100-input')?.value;
    const rollVal = d100Raw !== '' ? Number(d100Raw) : null;
    const { state: nextSt } = applyFishingRoll(db.fishingCalc, rollVal);
    db.fishingCalc = nextSt;
    renderWithAngler();
    persistAndRefresh();
  });

  document.getElementById('btn-fish-reset-bag')?.addEventListener('click', () => {
    db.fishingCalc = normalizeFishingState(Object.assign({}, db.fishingCalc, {
      hoursSpent: 0,
      catchesCount: 0,
      totalEdibleKg: 0,
      totalHarvestKcal: 0,
      lastRollOutcome: null
    }));
    renderWithAngler();
    persistAndRefresh();
  });

  document.getElementById('btn-fish-reset-all')?.addEventListener('click', () => {
    db.fishingCalc = createDefaultFishingState();
    fishAiStatus = { msg: '', kind: '' };
    renderWithAngler();
    syncFishAiUi();
    persistAndRefresh();
  });

  document.getElementById('btn-fish-ai-settings')?.addEventListener('click', () => {
    document.getElementById('fish-ai-settings')?.classList.toggle('hidden');
    syncFishAiUi();
  });

  document.getElementById('btn-fish-ai-save-cfg')?.addEventListener('click', () => {
    const keyVal = document.getElementById('fish-ai-key-input')?.value || '';
    const modVal = document.getElementById('fish-ai-model-input')?.value || 'gemini-2.5-flash';
    saveAiConfig({ apiKey: keyVal, model: modVal });
    fishAiStatus = { msg: 'Saved Gemini API settings locally.', kind: 'ok' };
    syncFishAiUi();
  });

  document.getElementById('btn-fish-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    fishAiStatus = { msg: 'Cleared Gemini API key.', kind: 'ok' };
    syncFishAiUi();
  });

  document.getElementById('btn-fish-ai-fill')?.addEventListener('click', async () => {
    if (fishAiBusy) return;
    const query = document.getElementById('fish-ai-query')?.value?.trim() || '';
    if (!query) {
      fishAiStatus = { msg: 'Enter a waterway, fish species or trapline description first.', kind: 'err' };
      syncFishAiUi();
      return;
    }
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('fish-ai-settings')?.classList.remove('hidden');
      fishAiStatus = { msg: 'Paste a Gemini API key in API Settings first.', kind: 'err' };
      syncFishAiUi();
      return;
    }

    fishAiBusy = true;
    fishAiStatus = { msg: `Autofilling waterway via ${cfg.model}…`, kind: 'busy' };
    syncFishAiUi();

    try {
      const { fish, notes, model } = await queryGeminiForFishing({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const prev = readFishingModalInputs(db.fishingCalc);
      db.fishingCalc = normalizeFishingState(Object.assign({}, prev, fish, {
        hoursSpent: 0,
        catchesCount: 0,
        totalEdibleKg: 0,
        totalHarvestKcal: 0,
        lastRollOutcome: null
      }));
      renderWithAngler();
      persistAndRefresh();
      fishAiStatus = {
        msg: `Filled (${model}): ${db.fishingCalc.sceneName}${notes ? ` — ${notes}` : ''}`,
        kind: 'ok'
      };
    } catch (err) {
      fishAiStatus = { msg: `AI Autofill failed: ${err?.message || err}`, kind: 'err' };
    } finally {
      fishAiBusy = false;
      syncFishAiUi();
    }
  });
}
