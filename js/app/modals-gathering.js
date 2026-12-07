import { computeEffectiveCapabilities } from '../medical.js';
import {
  createDefaultGatheringState,
  normalizeGatheringState,
  applyGatheringRoll
} from '../gathering.js';
import {
  readGatheringModalInputs,
  renderGatheringModal,
  renderGatheringAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForGathering
} from '../ai-fill.js';
import { db, persistAndRefresh } from './state.js';

let gathAiBusy = false;
let gathAiStatus = { msg: '', kind: '' };

function getActiveCombatant() {
  const selId = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
  return db.combatants.find((c) => c.id === selId) || db.combatants.at(0) || null;
}

function syncGathAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('gath-ai-key-input');
  const modIn = document.getElementById('gath-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderGatheringAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: gathAiStatus.msg,
    statusKind: gathAiStatus.kind,
    busy: gathAiBusy
  });
}

function renderWithForager() {
  const op = getActiveCombatant();
  renderGatheringModal(db.gatheringCalc, op?.name || null);
}

export function openGatheringModal() {
  db.gatheringCalc = normalizeGatheringState(db.gatheringCalc);
  renderWithForager();
  syncGathAiUi();
  document.getElementById('gathering-modal')?.classList.remove('hidden');
}

function closeGatheringModal() {
  document.getElementById('gathering-modal')?.classList.add('hidden');
}

export function bindGatheringModalEvents() {
  document.getElementById('btn-open-gathering')?.addEventListener('click', () => {
    document.getElementById('survival-menu-dropdown')?.classList.add('hidden');
    openGatheringModal();
  });

  document.getElementById('btn-close-gathering')?.addEventListener('click', closeGatheringModal);
  document.getElementById('btn-done-gathering')?.addEventListener('click', closeGatheringModal);

  const syncFromDom = (opts = {}) => {
    db.gatheringCalc = readGatheringModalInputs(db.gatheringCalc, opts);
    renderWithForager();
    persistAndRefresh();
  };

  document.getElementById('gath-preset')?.addEventListener('change', () => syncFromDom({ presetChanged: true }));

  [
    'gath-mode', 'gath-name', 'gath-biome', 'gath-season', 'gath-crop', 'gath-light',
    'gath-hours', 'gath-temp', 'gath-hum', 'gath-wind', 'gath-guide', 'gath-dig',
    'gath-detox', 'gath-skill', 'gath-preserve-method', 'gath-preserve-stock',
    'gath-batch-kg', 'gath-cold-hands', 'gath-fire-tended', 'gath-fly-mesh'
  ].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', () => syncFromDom());
  });

  document.getElementById('btn-gath-pull-forager')?.addEventListener('click', () => {
    const op = getActiveCombatant();
    if (!op) return;
    const eff = computeEffectiveCapabilities(op);
    const coreTemp = op.medical?.coreTempC ?? 37.0;
    const coldHands = Number.isFinite(coreTemp) && coreTemp < 35.0;
    const hasBladeOrTool = (db.meleeWeapons || []).some((m) => m.id === op.meleeWeaponId && m.id !== 'mwpn_unarmed')
      || (op.inventory || []).some((it) => /knife|blade|trowel|spade|shovel/i.test(it.name || ''));
    const hasGuide = (op.inventory || []).some((it) => /guide|book|manual|botan/i.test(it.name || ''));

    db.gatheringCalc = normalizeGatheringState(Object.assign({}, db.gatheringCalc, {
      foragerSkill: Math.max(1, Math.min(10, Math.round(eff.effectiveSkill * 10) / 10)),
      coldHandsImpaired: coldHands,
      hasDiggingTool: Boolean(db.gatheringCalc?.hasDiggingTool || hasBladeOrTool),
      hasFieldGuide: Boolean(db.gatheringCalc?.hasFieldGuide || hasGuide)
    }));
    renderWithForager();
    persistAndRefresh();
  });

  document.getElementById('btn-gath-pull-weather')?.addEventListener('click', () => {
    const env = db.environment || {};
    const amb = env.ambientLight || 'daylight';
    const light = (amb === 'twilight' || amb === 'starlight' || amb === 'pitch_dark')
      ? 'twilight'
      : 'daylight';

    db.gatheringCalc = normalizeGatheringState(Object.assign({}, db.gatheringCalc, {
      airTempC: Number.isFinite(env.tempC) ? env.tempC : 12,
      humidityPct: Number.isFinite(env.humidityPct) ? env.humidityPct : 65,
      windSpeedMs: Number.isFinite(env.windSpeedMs) ? env.windSpeedMs : 2.5,
      light
    }));
    renderWithForager();
    persistAndRefresh();
  });

  document.getElementById('btn-gath-roll')?.addEventListener('click', () => {
    db.gatheringCalc = readGatheringModalInputs(db.gatheringCalc);
    const d100Raw = document.getElementById('gath-d100-input')?.value;
    const rollVal = d100Raw !== '' ? Number(d100Raw) : null;
    const { state: nextSt } = applyGatheringRoll(db.gatheringCalc, rollVal);
    db.gatheringCalc = nextSt;
    renderWithForager();
    persistAndRefresh();
  });

  document.getElementById('btn-gath-reset-bag')?.addEventListener('click', () => {
    db.gatheringCalc = normalizeGatheringState(Object.assign({}, db.gatheringCalc, {
      hoursSpent: 0,
      totalPackKg: 0,
      totalHarvestKcal: 0,
      lastRollOutcome: null
    }));
    renderWithForager();
    persistAndRefresh();
  });

  document.getElementById('btn-gath-reset-all')?.addEventListener('click', () => {
    db.gatheringCalc = createDefaultGatheringState();
    gathAiStatus = { msg: '', kind: '' };
    renderWithForager();
    syncGathAiUi();
    persistAndRefresh();
  });

  document.getElementById('btn-gath-ai-settings')?.addEventListener('click', () => {
    document.getElementById('gath-ai-settings')?.classList.toggle('hidden');
    syncGathAiUi();
  });

  document.getElementById('btn-gath-ai-save-cfg')?.addEventListener('click', () => {
    const keyVal = document.getElementById('gath-ai-key-input')?.value || '';
    const modVal = document.getElementById('gath-ai-model-input')?.value || 'gemini-2.5-flash';
    saveAiConfig({ apiKey: keyVal, model: modVal });
    gathAiStatus = { msg: 'Saved Gemini API settings locally.', kind: 'ok' };
    syncGathAiUi();
  });

  document.getElementById('btn-gath-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    gathAiStatus = { msg: 'Cleared Gemini API key.', kind: 'ok' };
    syncGathAiUi();
  });

  document.getElementById('btn-gath-ai-fill')?.addEventListener('click', async () => {
    if (gathAiBusy) return;
    const query = document.getElementById('gath-ai-query')?.value?.trim() || '';
    if (!query) {
      gathAiStatus = { msg: 'Enter a biome, crop or preservation description first.', kind: 'err' };
      syncGathAiUi();
      return;
    }
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('gath-ai-settings')?.classList.remove('hidden');
      gathAiStatus = { msg: 'Paste a Gemini API key in API Settings first.', kind: 'err' };
      syncGathAiUi();
      return;
    }

    gathAiBusy = true;
    gathAiStatus = { msg: `Autofilling biome via ${cfg.model}…`, kind: 'busy' };
    syncGathAiUi();

    try {
      const { gather, notes, model } = await queryGeminiForGathering({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const prev = readGatheringModalInputs(db.gatheringCalc);
      db.gatheringCalc = normalizeGatheringState(Object.assign({}, prev, gather, {
        hoursSpent: 0,
        totalPackKg: 0,
        totalHarvestKcal: 0,
        lastRollOutcome: null
      }));
      renderWithForager();
      persistAndRefresh();
      gathAiStatus = {
        msg: `Filled (${model}): ${db.gatheringCalc.sceneName}${notes ? ` — ${notes}` : ''}`,
        kind: 'ok'
      };
    } catch (err) {
      gathAiStatus = { msg: `AI Autofill failed: ${err?.message || err}`, kind: 'err' };
    } finally {
      gathAiBusy = false;
      syncGathAiUi();
    }
  });
}
