import { computeEffectiveCapabilities } from '../medical.js';
import {
  createDefaultNavigationState,
  normalizeNavigationState,
  applyNavigationRoll
} from '../navigation.js';
import {
  readNavigationModalInputs,
  renderNavigationModal,
  renderNavigationAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForNavigation
} from '../ai-fill.js';
import { db, persistAndRefresh } from './state.js';

let navAiBusy = false;
let navAiStatus = { msg: '', kind: '' };

function getActiveCombatant() {
  const selId = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
  return db.combatants.find((c) => c.id === selId) || db.combatants.at(0) || null;
}

function syncNavAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('nav-ai-key-input');
  const modIn = document.getElementById('nav-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderNavigationAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: navAiStatus.msg,
    statusKind: navAiStatus.kind,
    busy: navAiBusy
  });
}

function renderWithNavigator() {
  const op = getActiveCombatant();
  renderNavigationModal(db.navigationCalc, op?.name || null);
}

export function openNavigationModal() {
  db.navigationCalc = normalizeNavigationState(db.navigationCalc);
  renderWithNavigator();
  syncNavAiUi();
  document.getElementById('navigation-modal')?.classList.remove('hidden');
}

function closeNavigationModal() {
  document.getElementById('navigation-modal')?.classList.add('hidden');
}

export function bindNavigationModalEvents() {
  document.getElementById('btn-open-navigation')?.addEventListener('click', () => {
    document.getElementById('survival-menu-dropdown')?.classList.add('hidden');
    openNavigationModal();
  });

  document.getElementById('btn-close-navigation')?.addEventListener('click', closeNavigationModal);
  document.getElementById('btn-done-navigation')?.addEventListener('click', closeNavigationModal);

  const syncFromDom = (opts = {}) => {
    db.navigationCalc = readNavigationModalInputs(db.navigationCalc, opts);
    renderWithNavigator();
    persistAndRefresh();
  };

  document.getElementById('nav-preset')?.addEventListener('change', () => syncFromDom({ presetChanged: true }));

  [
    'nav-name', 'nav-gear', 'nav-terrain', 'nav-visibility', 'nav-objective',
    'nav-dist', 'nav-climb', 'nav-bearing', 'nav-decl', 'nav-temp',
    'nav-decl-applied', 'nav-iron', 'nav-skill', 'nav-celestial',
    'nav-aim-off', 'nav-gps-jam', 'nav-sleep-dep', 'nav-cold-hands'
  ].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', () => syncFromDom());
  });

  document.getElementById('btn-nav-pull-navigator')?.addEventListener('click', () => {
    const op = getActiveCombatant();
    if (!op) return;
    const eff = computeEffectiveCapabilities(op);
    const coreTemp = op.medical?.coreTempC ?? 37.0;
    const awakeH = op.medical?.survival?.awakeHours ?? 0;

    db.navigationCalc = normalizeNavigationState(Object.assign({}, db.navigationCalc, {
      navigatorSkill: Math.max(1, Math.min(10, Math.round(eff.effectiveSkill * 10) / 10)),
      coldHandsImpaired: Number.isFinite(coreTemp) && coreTemp < 35.0,
      sleepDeprived: Number.isFinite(awakeH) && awakeH >= 20
    }));
    renderWithNavigator();
    persistAndRefresh();
  });

  document.getElementById('btn-nav-pull-weather')?.addEventListener('click', () => {
    const env = db.environment || {};
    const amb = env.ambientLight || 'daylight';
    const visM = Number.isFinite(env.visibilityM) ? env.visibilityM : 10000;
    let visibility = db.navigationCalc?.visibility || 'daylight_clear';
    if (visM <= 120) {
      visibility = 'fog_whiteout';
    } else if (amb === 'starlight') {
      visibility = (env.humidityPct ?? 50) > 80 ? 'moonless_storm' : 'clear_night';
    } else if (amb === 'pitch_dark') {
      visibility = 'moonless_storm';
    } else if (amb === 'twilight' || (env.humidityPct ?? 50) > 85) {
      visibility = 'overcast_canopy';
    } else {
      visibility = 'daylight_clear';
    }

    db.navigationCalc = normalizeNavigationState(Object.assign({}, db.navigationCalc, {
      airTempC: Number.isFinite(env.tempC) ? env.tempC : 12,
      visibility
    }));
    renderWithNavigator();
    persistAndRefresh();
  });

  document.getElementById('btn-nav-roll')?.addEventListener('click', () => {
    db.navigationCalc = readNavigationModalInputs(db.navigationCalc);
    const d100Raw = document.getElementById('nav-d100-input')?.value;
    const rollVal = d100Raw !== '' ? Number(d100Raw) : null;
    const { state: nextSt } = applyNavigationRoll(db.navigationCalc, rollVal);
    db.navigationCalc = nextSt;
    renderWithNavigator();
    persistAndRefresh();
  });

  document.getElementById('btn-nav-reset-log')?.addEventListener('click', () => {
    db.navigationCalc = normalizeNavigationState(Object.assign({}, db.navigationCalc, {
      totalKmMarched: 0,
      hoursSpent: 0,
      legsCompleted: 0,
      lastRollOutcome: null
    }));
    renderWithNavigator();
    persistAndRefresh();
  });

  document.getElementById('btn-nav-reset-all')?.addEventListener('click', () => {
    db.navigationCalc = createDefaultNavigationState();
    navAiStatus = { msg: '', kind: '' };
    renderWithNavigator();
    syncNavAiUi();
    persistAndRefresh();
  });

  document.getElementById('btn-nav-ai-settings')?.addEventListener('click', () => {
    document.getElementById('nav-ai-settings')?.classList.toggle('hidden');
    syncNavAiUi();
  });

  document.getElementById('btn-nav-ai-save-cfg')?.addEventListener('click', () => {
    const keyVal = document.getElementById('nav-ai-key-input')?.value || '';
    const modVal = document.getElementById('nav-ai-model-input')?.value || 'gemini-2.5-flash';
    saveAiConfig({ apiKey: keyVal, model: modVal });
    navAiStatus = { msg: 'Saved Gemini API settings locally.', kind: 'ok' };
    syncNavAiUi();
  });

  document.getElementById('btn-nav-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    navAiStatus = { msg: 'Cleared Gemini API key.', kind: 'ok' };
    syncNavAiUi();
  });

  document.getElementById('btn-nav-ai-fill')?.addEventListener('click', async () => {
    if (navAiBusy) return;
    const query = document.getElementById('nav-ai-query')?.value?.trim() || '';
    if (!query) {
      navAiStatus = { msg: 'Enter a route leg, terrain or visibility description first.', kind: 'err' };
      syncNavAiUi();
      return;
    }
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('nav-ai-settings')?.classList.remove('hidden');
      navAiStatus = { msg: 'Paste a Gemini API key in API Settings first.', kind: 'err' };
      syncNavAiUi();
      return;
    }

    navAiBusy = true;
    navAiStatus = { msg: `Autofilling route via ${cfg.model}…`, kind: 'busy' };
    syncNavAiUi();

    try {
      const { nav, notes, model } = await queryGeminiForNavigation({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const prev = readNavigationModalInputs(db.navigationCalc);
      db.navigationCalc = normalizeNavigationState(Object.assign({}, prev, nav, {
        totalKmMarched: 0,
        hoursSpent: 0,
        legsCompleted: 0,
        lastRollOutcome: null
      }));
      renderWithNavigator();
      persistAndRefresh();
      navAiStatus = {
        msg: `Filled (${model}): ${db.navigationCalc.sceneName}${notes ? ` — ${notes}` : ''}`,
        kind: 'ok'
      };
    } catch (err) {
      navAiStatus = { msg: `AI Autofill failed: ${err?.message || err}`, kind: 'err' };
    } finally {
      navAiBusy = false;
      syncNavAiUi();
    }
  });
}
