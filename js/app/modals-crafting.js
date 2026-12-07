import { computeEffectiveCapabilities } from '../medical.js';
import {
  createDefaultCraftingState,
  normalizeCraftingState,
  applyCraftingRoll
} from '../crafting.js';
import {
  readCraftingModalInputs,
  renderCraftingModal,
  renderCraftingAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForCrafting
} from '../ai-fill.js';
import { db, persistAndRefresh } from './state.js';

let crftAiBusy = false;
let crftAiStatus = { msg: '', kind: '' };

function getActiveCombatant() {
  const selId = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
  return db.combatants.find((c) => c.id === selId) || db.combatants.at(0) || null;
}

function syncCrftAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('crft-ai-key-input');
  const modIn = document.getElementById('crft-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderCraftingAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: crftAiStatus.msg,
    statusKind: crftAiStatus.kind,
    busy: crftAiBusy
  });
}

function renderWithWorker() {
  const op = getActiveCombatant();
  renderCraftingModal(db.craftingCalc, op?.name || null);
}

export function openCraftingModal() {
  db.craftingCalc = normalizeCraftingState(db.craftingCalc);
  renderWithWorker();
  syncCrftAiUi();
  document.getElementById('crafting-modal')?.classList.remove('hidden');
}

function closeCraftingModal() {
  document.getElementById('crafting-modal')?.classList.add('hidden');
}

export function bindCraftingModalEvents() {
  document.getElementById('btn-open-crafting')?.addEventListener('click', () => {
    document.getElementById('survival-menu-dropdown')?.classList.add('hidden');
    openCraftingModal();
  });

  document.getElementById('btn-close-crafting')?.addEventListener('click', closeCraftingModal);
  document.getElementById('btn-done-crafting')?.addEventListener('click', closeCraftingModal);

  const syncFromDom = (opts = {}) => {
    db.craftingCalc = readCraftingModalInputs(db.craftingCalc, opts);
    renderWithWorker();
    persistAndRefresh();
  };

  document.getElementById('crft-preset')?.addEventListener('change', () => syncFromDom({ presetChanged: true }));

  [
    'crft-mode', 'crft-name', 'crft-tool-tier', 'crft-salvage-source', 'crft-cook-recipe',
    'crft-repair-target', 'crft-repair-severity', 'crft-blueprint', 'crft-hours',
    'crft-batch', 'crft-temp', 'crft-hum', 'crft-fire-ready', 'crft-jury-rig',
    'crft-porosity', 'crft-green-wood', 'crft-skill', 'crft-strength', 'crft-cold-hands'
  ].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', () => syncFromDom());
  });

  document.getElementById('btn-crft-pull-worker')?.addEventListener('click', () => {
    const op = getActiveCombatant();
    if (!op) return;
    const eff = computeEffectiveCapabilities(op);
    const coreTemp = op.medical?.coreTempC ?? 37.0;
    const invTxt = (op.inventory || []).map((it) => it.name || '').join(' ');
    let toolTier = db.craftingCalc?.toolTier || 'bare_improvised';
    if (/bench|press|forge|welder/i.test(invTxt)) toolTier = 'workshop_bench';
    else if (/kit|awl|plier|wrench|tool|repair/i.test(invTxt)) toolTier = 'field_kit';
    else if (/knife|machete|axe|blade/i.test(invTxt) || (op.meleeWeaponId && op.meleeWeaponId !== 'mwpn_unarmed')) toolTier = 'knife_multitool';

    db.craftingCalc = normalizeCraftingState(Object.assign({}, db.craftingCalc, {
      crafterSkill: Math.max(1, Math.min(10, Math.round(eff.effectiveSkill * 10) / 10)),
      crafterStrength: Math.max(1, Math.min(10, Math.round((eff.effectiveStrength ?? op.strength ?? 5) * 10) / 10)),
      coldHandsImpaired: Number.isFinite(coreTemp) && coreTemp < 35.0,
      toolTier
    }));
    renderWithWorker();
    persistAndRefresh();
  });

  document.getElementById('btn-crft-pull-weather')?.addEventListener('click', () => {
    const env = db.environment || {};
    db.craftingCalc = normalizeCraftingState(Object.assign({}, db.craftingCalc, {
      airTempC: Number.isFinite(env.tempC) ? env.tempC : 14,
      humidityPct: Number.isFinite(env.humidityPct) ? env.humidityPct : 60
    }));
    renderWithWorker();
    persistAndRefresh();
  });

  document.getElementById('btn-crft-roll')?.addEventListener('click', () => {
    db.craftingCalc = readCraftingModalInputs(db.craftingCalc);
    const d100Raw = document.getElementById('crft-d100-input')?.value;
    const rollVal = d100Raw !== '' ? Number(d100Raw) : null;
    const { state: nextSt } = applyCraftingRoll(db.craftingCalc, rollVal);
    db.craftingCalc = nextSt;
    renderWithWorker();
    persistAndRefresh();
  });

  document.getElementById('btn-crft-reset-log')?.addEventListener('click', () => {
    db.craftingCalc = normalizeCraftingState(Object.assign({}, db.craftingCalc, {
      hoursSpent: 0,
      completedCount: 0,
      totalOutputKg: 0,
      totalCookedKcal: 0,
      lastRollOutcome: null
    }));
    renderWithWorker();
    persistAndRefresh();
  });

  document.getElementById('btn-crft-reset-all')?.addEventListener('click', () => {
    db.craftingCalc = createDefaultCraftingState();
    crftAiStatus = { msg: '', kind: '' };
    renderWithWorker();
    syncCrftAiUi();
    persistAndRefresh();
  });

  document.getElementById('btn-crft-ai-settings')?.addEventListener('click', () => {
    document.getElementById('crft-ai-settings')?.classList.toggle('hidden');
    syncCrftAiUi();
  });

  document.getElementById('btn-crft-ai-save-cfg')?.addEventListener('click', () => {
    const keyVal = document.getElementById('crft-ai-key-input')?.value || '';
    const modVal = document.getElementById('crft-ai-model-input')?.value || 'gemini-2.5-flash';
    saveAiConfig({ apiKey: keyVal, model: modVal });
    crftAiStatus = { msg: 'Saved Gemini API settings locally.', kind: 'ok' };
    syncCrftAiUi();
  });

  document.getElementById('btn-crft-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    crftAiStatus = { msg: 'Cleared Gemini API key.', kind: 'ok' };
    syncCrftAiUi();
  });

  document.getElementById('btn-crft-ai-fill')?.addEventListener('click', async () => {
    if (crftAiBusy) return;
    const query = document.getElementById('crft-ai-query')?.value?.trim() || '';
    if (!query) {
      crftAiStatus = { msg: 'Enter a salvage, butchery, cooking, repair, or craft description first.', kind: 'err' };
      syncCrftAiUi();
      return;
    }
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('crft-ai-settings')?.classList.remove('hidden');
      crftAiStatus = { msg: 'Paste a Gemini API key in API Settings first.', kind: 'err' };
      syncCrftAiUi();
      return;
    }

    crftAiBusy = true;
    crftAiStatus = { msg: `Autofilling workbench via ${cfg.model}…`, kind: 'busy' };
    syncCrftAiUi();

    try {
      const { craft, notes, model } = await queryGeminiForCrafting({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const prev = readCraftingModalInputs(db.craftingCalc);
      db.craftingCalc = normalizeCraftingState(Object.assign({}, prev, craft, {
        hoursSpent: 0,
        completedCount: 0,
        totalOutputKg: 0,
        totalCookedKcal: 0,
        lastRollOutcome: null
      }));
      renderWithWorker();
      persistAndRefresh();
      crftAiStatus = {
        msg: `Filled (${model}): ${db.craftingCalc.sceneName}${notes ? ` — ${notes}` : ''}`,
        kind: 'ok'
      };
    } catch (err) {
      crftAiStatus = { msg: `AI Autofill failed: ${err?.message || err}`, kind: 'err' };
    } finally {
      crftAiBusy = false;
      syncCrftAiUi();
    }
  });
}
