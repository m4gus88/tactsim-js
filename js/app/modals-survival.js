import {
  SURVIVAL_CLOTHING_PRESETS,
  FOOD_DRINK_PRESETS,
  createDefaultSurvivalConfig,
  normalizeSurvivalConfig,
  stepCombatantSurvivalHours,
  applyNutritionIntakeToCombatant,
  applyRestHoursToCombatant,
  dryAndWarmCombatant,
  washAndGroomCombatant,
  resetCombatantSurvival
} from '../survival.js';
import {
  readSurvivalConfigInputs,
  renderSurvivalModal,
  renderSurvivalAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForNutrition
} from '../ai-fill.js';
import { db, drawMap, persistAndRefresh } from './state.js';

let survAiBusy = false;
let survAiStatus = { msg: '', kind: '' };

function getSelectedCombatant() {
  const selId = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
  return db.combatants.find((c) => c.id === selId) || db.combatants.at(0) || null;
}

function getTargetCombatants(applyToAll) {
  if (applyToAll) {
    return (db.combatants || []).filter((c) => c.medical?.consciousness !== 'dead');
  }
  const sel = getSelectedCombatant();
  return sel && sel.medical?.consciousness !== 'dead' ? [sel] : [];
}

function setActionStatus(msg) {
  const el = document.getElementById('surv-action-status');
  if (el) el.textContent = msg;
}

function syncSurvAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('surv-ai-key-input');
  const modIn = document.getElementById('surv-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderSurvivalAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: survAiStatus.msg,
    statusKind: survAiStatus.kind,
    busy: survAiBusy
  });
}

export function refreshSurvivalModalView() {
  const sel = getSelectedCombatant();
  renderSurvivalModal(db, sel?.id || null, (id) => {
    if (!db.map) db.map = {};
    db.map.selectedCombatantId = id;
    refreshSurvivalModalView();
    persistAndRefresh();
    drawMap();
  });
  syncSurvAiUi();
}

function syncFromDom() {
  db.survivalConfig = readSurvivalConfigInputs(db.survivalConfig);
  refreshSurvivalModalView();
  persistAndRefresh();
}

function runSurvivalTick(hours) {
  const cfg = readSurvivalConfigInputs(db.survivalConfig);
  cfg.campaignHours = Math.max(0, (cfg.campaignHours || 0) + hours);
  db.survivalConfig = cfg;

  const targets = getTargetCombatants(cfg.applyToAll);
  targets.forEach((c) => {
    stepCombatantSurvivalHours(c, {
      hours,
      activity: cfg.activity,
      shelter: cfg.shelter,
      environment: db.environment,
      healWoundsOnRest: cfg.healWoundsOnRest
    });
  });

  setActionStatus(`Advanced +${hours}h (${targets.length} combatant${targets.length === 1 ? '' : 's'}).`);
  refreshSurvivalModalView();
  persistAndRefresh();
  drawMap();
}

function runRestBlock(hours) {
  const cfg = readSurvivalConfigInputs(db.survivalConfig);
  cfg.campaignHours = Math.max(0, (cfg.campaignHours || 0) + hours);
  db.survivalConfig = cfg;

  const targets = getTargetCombatants(cfg.applyToAll);
  targets.forEach((c) => {
    applyRestHoursToCombatant(c, hours, {
      shelter: cfg.shelter,
      environment: db.environment,
      healWoundsOnRest: cfg.healWoundsOnRest
    });
  });

  setActionStatus(`Rested +${hours}h (${targets.length} combatant${targets.length === 1 ? '' : 's'}).`);
  refreshSurvivalModalView();
  persistAndRefresh();
  drawMap();
}

function runNutritionIntake({ itemName, kcal, waterMl, isWarmDrink }) {
  const cfg = readSurvivalConfigInputs(db.survivalConfig);
  db.survivalConfig = cfg;
  const targets = getTargetCombatants(cfg.applyToAll);
  targets.forEach((c) => {
    applyNutritionIntakeToCombatant(c, { kcal, waterMl, isWarmDrink });
  });
  setActionStatus(`Gave ${itemName || 'portion'} (${Math.round(kcal)} kcal, ${Math.round(waterMl)} mL) to ${targets.length} combatant${targets.length === 1 ? '' : 's'}.`);
  refreshSurvivalModalView();
  persistAndRefresh();
}

function closeSurvivalModal() {
  document.getElementById('survival-modal')?.classList.add('hidden');
}

export function openSurvivalModal() {
  db.survivalConfig = normalizeSurvivalConfig(db.survivalConfig);
  refreshSurvivalModalView();
  document.getElementById('survival-modal')?.classList.remove('hidden');
}

export function bindSurvivalModalEvents() {
  document.getElementById('btn-open-survival')?.addEventListener('click', () => {
    document.getElementById('survival-menu-dropdown')?.classList.add('hidden');
    openSurvivalModal();
  });

  document.getElementById('btn-close-survival')?.addEventListener('click', closeSurvivalModal);
  document.getElementById('btn-done-survival')?.addEventListener('click', closeSurvivalModal);

  document.getElementById('btn-surv-open-atm')?.addEventListener('click', () => {
    document.getElementById('btn-open-atmosphere')?.click();
  });

  ['btn-close-atmosphere', 'btn-done-atmosphere'].forEach((id) => {
    document.getElementById(id)?.addEventListener('click', () => {
      const survModal = document.getElementById('survival-modal');
      if (survModal && !survModal.classList.contains('hidden')) {
        setTimeout(() => refreshSurvivalModalView(), 0);
      }
    });
  });

  ['surv-activity', 'surv-shelter', 'surv-apply-all', 'surv-heal-wounds', 'surv-food-name', 'surv-food-kcal', 'surv-food-water', 'surv-food-warm'].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', syncFromDom);
  });

  document.getElementById('surv-clothing')?.addEventListener('change', (ev) => {
    const key = ev.target.value;
    if (!SURVIVAL_CLOTHING_PRESETS[key]) return;
    const cfg = readSurvivalConfigInputs(db.survivalConfig);
    db.survivalConfig = cfg;
    const targets = getTargetCombatants(cfg.applyToAll);
    targets.forEach((c) => {
      if (c.medical?.survival) c.medical.survival.clothing = key;
    });
    setActionStatus(`Equipped ${SURVIVAL_CLOTHING_PRESETS[key].label} (${targets.length}).`);
    refreshSurvivalModalView();
    persistAndRefresh();
  });

  document.getElementById('surv-food-preset')?.addEventListener('change', (ev) => {
    const p = FOOD_DRINK_PRESETS[ev.target.value];
    if (!p) return;
    db.survivalConfig = Object.assign(normalizeSurvivalConfig(db.survivalConfig), {
      customItemName: p.itemName,
      customKcal: p.kcal,
      customWaterMl: p.waterMl,
      customWarmDrink: p.isWarmDrink
    });
    refreshSurvivalModalView();
    persistAndRefresh();
  });

  document.getElementById('btn-surv-tick-1h')?.addEventListener('click', () => runSurvivalTick(1));
  document.getElementById('btn-surv-tick-4h')?.addEventListener('click', () => runSurvivalTick(4));
  document.getElementById('btn-surv-tick-8h')?.addEventListener('click', () => runSurvivalTick(8));
  document.getElementById('btn-surv-tick-24h')?.addEventListener('click', () => runSurvivalTick(24));

  document.getElementById('btn-surv-sleep-2h')?.addEventListener('click', () => runRestBlock(2));
  document.getElementById('btn-surv-sleep-4h')?.addEventListener('click', () => runRestBlock(4));
  document.getElementById('btn-surv-sleep-8h')?.addEventListener('click', () => runRestBlock(8));

  document.getElementById('btn-surv-dry-warm')?.addEventListener('click', () => {
    const cfg = readSurvivalConfigInputs(db.survivalConfig);
    const targets = getTargetCombatants(cfg.applyToAll);
    targets.forEach((c) => dryAndWarmCombatant(c));
    setActionStatus(`Dried & warmed ${targets.length} combatant${targets.length === 1 ? '' : 's'}.`);
    refreshSurvivalModalView();
    persistAndRefresh();
  });

  document.getElementById('btn-surv-wash-groom')?.addEventListener('click', () => {
    const cfg = readSurvivalConfigInputs(db.survivalConfig);
    const targets = getTargetCombatants(cfg.applyToAll);
    targets.forEach((c) => washAndGroomCombatant(c, { changeClothes: true }));
    setActionStatus(`Washed & changed clothes for ${targets.length} combatant${targets.length === 1 ? '' : 's'} (Hygiene 100%).`);
    refreshSurvivalModalView();
    persistAndRefresh();
  });

  document.getElementById('btn-surv-water-500')?.addEventListener('click', () => runNutritionIntake({ itemName: 'Water (500 mL)', kcal: 0, waterMl: 500, isWarmDrink: false }));
  document.getElementById('btn-surv-water-1000')?.addEventListener('click', () => runNutritionIntake({ itemName: '1L Canteen', kcal: 0, waterMl: 1000, isWarmDrink: false }));
  document.getElementById('btn-surv-food-400')?.addEventListener('click', () => runNutritionIntake({ itemName: 'Energy Bar', kcal: 420, waterMl: 20, isWarmDrink: false }));
  document.getElementById('btn-surv-food-1250')?.addEventListener('click', () => runNutritionIntake({ itemName: 'Military MRE', kcal: 1250, waterMl: 180, isWarmDrink: false }));

  document.getElementById('btn-surv-give-custom')?.addEventListener('click', () => {
    const cfg = readSurvivalConfigInputs(db.survivalConfig);
    runNutritionIntake({
      itemName: cfg.customItemName,
      kcal: cfg.customKcal,
      waterMl: cfg.customWaterMl,
      isWarmDrink: cfg.customWarmDrink
    });
  });

  document.getElementById('btn-surv-reset-selected')?.addEventListener('click', () => {
    const sel = getSelectedCombatant();
    if (!sel) return;
    resetCombatantSurvival(sel);
    setActionStatus(`Reset survival state for ${sel.name}.`);
    refreshSurvivalModalView();
    persistAndRefresh();
  });

  document.getElementById('btn-surv-reset-all')?.addEventListener('click', () => {
    (db.combatants || []).forEach((c) => resetCombatantSurvival(c));
    db.survivalConfig = createDefaultSurvivalConfig();
    survAiStatus = { msg: '', kind: '' };
    setActionStatus('Reset all combatants and campaign clock.');
    refreshSurvivalModalView();
    persistAndRefresh();
  });

  document.getElementById('btn-surv-ai-settings')?.addEventListener('click', () => {
    document.getElementById('surv-ai-settings')?.classList.toggle('hidden');
    syncSurvAiUi();
  });

  document.getElementById('btn-surv-ai-save-cfg')?.addEventListener('click', () => {
    const keyVal = document.getElementById('surv-ai-key-input')?.value || '';
    const modVal = document.getElementById('surv-ai-model-input')?.value || 'gemini-2.5-flash';
    saveAiConfig({ apiKey: keyVal, model: modVal });
    survAiStatus = { msg: 'Saved Gemini API settings locally.', kind: 'ok' };
    syncSurvAiUi();
  });

  document.getElementById('btn-surv-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    survAiStatus = { msg: 'Cleared Gemini API key.', kind: 'ok' };
    syncSurvAiUi();
  });

  document.getElementById('btn-surv-ai-fill')?.addEventListener('click', async () => {
    if (survAiBusy) return;
    const query = document.getElementById('surv-ai-query')?.value?.trim() || '';
    if (!query) {
      survAiStatus = { msg: 'Enter a food or drink portion description first.', kind: 'err' };
      syncSurvAiUi();
      return;
    }
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('surv-ai-settings')?.classList.remove('hidden');
      survAiStatus = { msg: 'Paste a Gemini API key in API Settings first.', kind: 'err' };
      syncSurvAiUi();
      return;
    }

    survAiBusy = true;
    survAiStatus = { msg: `Looking up nutrition via ${cfg.model}…`, kind: 'busy' };
    syncSurvAiUi();

    try {
      const { nutrition, notes, model } = await queryGeminiForNutrition({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const prevCfg = readSurvivalConfigInputs(db.survivalConfig);
      db.survivalConfig = Object.assign({}, prevCfg, {
        customItemName: nutrition.itemName,
        customKcal: nutrition.kcal,
        customWaterMl: nutrition.waterMl,
        customWarmDrink: nutrition.isWarmDrink
      });
      const presetSel = document.getElementById('surv-food-preset');
      if (presetSel) presetSel.value = 'custom';

      refreshSurvivalModalView();
      persistAndRefresh();
      survAiStatus = {
        msg: `Filled (${model}): ${nutrition.itemName} — ${nutrition.kcal} kcal, ${nutrition.waterMl} mL${notes ? ` (${notes})` : ''}`,
        kind: 'ok'
      };
    } catch (err) {
      survAiStatus = { msg: `AI Lookup failed: ${err?.message || err}`, kind: 'err' };
    } finally {
      survAiBusy = false;
      syncSurvAiUi();
    }
  });
}
