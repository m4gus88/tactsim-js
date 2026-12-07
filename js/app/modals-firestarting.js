import { computeEffectiveCapabilities, applyCombatantExertion } from '../medical.js';
import {
  createDefaultFirestartingState,
  normalizeFirestartingState,
  evaluateFirestartingScenario,
  applyFirestartingRoll,
  applyFireWarmthToCombatants
} from '../firestarting.js';
import {
  readFirestartingModalInputs,
  renderFirestartingModal,
  renderFirestartingAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForFirestarting
} from '../ai-fill.js';
import { db, persistAndRefresh } from './state.js';

let fireAiBusy = false;
let fireAiStatus = { msg: '', kind: '' };

function getActiveCombatant() {
  const selId = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
  return db.combatants.find((c) => c.id === selId) || db.combatants.at(0) || null;
}

function syncFireAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('fire-ai-key-input');
  const modIn = document.getElementById('fire-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderFirestartingAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: fireAiStatus.msg,
    statusKind: fireAiStatus.kind,
    busy: fireAiBusy
  });
}

function renderWithBuilder() {
  const op = getActiveCombatant();
  renderFirestartingModal(db.firestartingCalc, op?.name || null);
}

export function openFirestartingModal() {
  db.firestartingCalc = normalizeFirestartingState(db.firestartingCalc);
  document.getElementById('fire-warm-status')?.classList.add('hidden');
  renderWithBuilder();
  syncFireAiUi();
  document.getElementById('firestarting-modal')?.classList.remove('hidden');
}

function closeFirestartingModal() {
  document.getElementById('firestarting-modal')?.classList.add('hidden');
}

export function bindFirestartingModalEvents() {
  document.getElementById('btn-open-firestarting')?.addEventListener('click', () => {
    document.getElementById('survival-menu-dropdown')?.classList.add('hidden');
    openFirestartingModal();
  });

  document.getElementById('btn-close-firestarting')?.addEventListener('click', closeFirestartingModal);
  document.getElementById('btn-done-firestarting')?.addEventListener('click', closeFirestartingModal);

  const syncFromDom = (opts = {}) => {
    db.firestartingCalc = readFirestartingModalInputs(db.firestartingCalc, opts);
    renderWithBuilder();
    persistAndRefresh();
  };

  document.getElementById('fire-preset')?.addEventListener('change', () => syncFromDom({ presetChanged: true }));
  document.getElementById('fire-fuel')?.addEventListener('change', () => syncFromDom({ fuelChanged: true }));

  [
    'fire-mode', 'fire-name', 'fire-method', 'fire-structure', 'fire-moisture',
    'fire-accelerant', 'fire-windbreak', 'fire-canopy', 'fire-temp', 'fire-hum',
    'fire-wind', 'fire-press', 'fire-light', 'fire-vis', 'fire-skill',
    'fire-endurance', 'fire-split', 'fire-cold-hands'
  ].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', () => syncFromDom());
  });

  document.getElementById('btn-fire-pull-builder')?.addEventListener('click', () => {
    const op = getActiveCombatant();
    if (!op) return;
    const eff = computeEffectiveCapabilities(op);
    const coreC = op.medical?.coreTempC ?? 37.0;
    const hasKnifeOrAxe = (db.meleeWeapons || []).some((m) => m.id === op.meleeWeaponId && m.id !== 'mwpn_unarmed')
      || (op.inventory || []).some((it) => /knife|axe|hatchet|lighter|matches/i.test(it.name || ''));

    db.firestartingCalc = normalizeFirestartingState(Object.assign({}, db.firestartingCalc, {
      builderSkill: Math.max(1, Math.min(10, Math.round(eff.effectiveSkill * 10) / 10)),
      builderEndurance: Math.max(1, Math.min(10, Math.round((op.endurance || 5) * 10) / 10)),
      coldHandsImpaired: coreC < 35.0,
      splitHeartwood: db.firestartingCalc?.splitHeartwood || hasKnifeOrAxe
    }));
    renderWithBuilder();
    persistAndRefresh();
  });

  document.getElementById('btn-fire-pull-weather')?.addEventListener('click', () => {
    const env = db.environment || {};
    db.firestartingCalc = normalizeFirestartingState(Object.assign({}, db.firestartingCalc, {
      airTempC: Number.isFinite(env.tempC) ? env.tempC : 12,
      humidityPct: Number.isFinite(env.humidityPct) ? env.humidityPct : 58,
      windSpeedMs: Number.isFinite(env.windSpeedMs) ? env.windSpeedMs : 3.0,
      pressureHpa: Number.isFinite(env.pressureHpa) ? env.pressureHpa : 1013,
      visibilityM: Number.isFinite(env.visibilityM) ? env.visibilityM : 5000,
      ambientLight: ['daylight', 'twilight', 'starlight', 'pitch_dark'].includes(env.ambientLight) ? env.ambientLight : 'daylight'
    }));
    renderWithBuilder();
    persistAndRefresh();
  });

  document.getElementById('btn-fire-roll')?.addEventListener('click', () => {
    db.firestartingCalc = readFirestartingModalInputs(db.firestartingCalc);
    const d100Raw = document.getElementById('fire-d100-input')?.value;
    const rollVal = d100Raw !== '' ? Number(d100Raw) : null;
    const { state: nextSt, exertionApplied } = applyFirestartingRoll(db.firestartingCalc, rollVal);
    db.firestartingCalc = nextSt;

    const op = getActiveCombatant();
    if (op && exertionApplied >= 0.4) {
      applyCombatantExertion(op, { kind: 'melee_strike', weaponMassKg: exertionApplied * 2.2, grip: '2h', telegraph: 0.7 }, db);
    }
    renderWithBuilder();
    persistAndRefresh();
  });

  const handleWarmCombatants = (allAlive) => {
    const st = normalizeFirestartingState(db.firestartingCalc);
    if (!st.lit) return;
    const ev = evaluateFirestartingScenario(st);
    const targets = allAlive
      ? (db.combatants || []).filter((c) => c.medical?.consciousness !== 'dead')
      : [getActiveCombatant()].filter((c) => c && c.medical?.consciousness !== 'dead');
    const count = applyFireWarmthToCombatants({
      combatants: targets,
      environment: db.environment,
      evalRes: ev,
      minutes: 30
    });
    const stEl = document.getElementById('fire-warm-status');
    if (stEl) {
      const sample = targets[0];
      const tempTxt = sample?.medical ? ` (Core ${sample.medical.coreTempC.toFixed(1)} °C, Wet ${Math.round(sample.medical.wetnessPct || 0)}%)` : '';
      stEl.textContent = `Warmed & dried ${count} combatant${count === 1 ? '' : 's'} by ${ev.heatKw} kW hearth for 30 min${tempTxt}.`;
      stEl.classList.remove('hidden');
    }
    persistAndRefresh();
    renderWithBuilder();
  };

  document.getElementById('btn-fire-warm-selected')?.addEventListener('click', () => handleWarmCombatants(false));
  document.getElementById('btn-fire-warm-all')?.addEventListener('click', () => handleWarmCombatants(true));

  document.getElementById('btn-fire-reset-attempt')?.addEventListener('click', () => {
    db.firestartingCalc = normalizeFirestartingState(Object.assign({}, db.firestartingCalc, {
      attemptsMade: 0,
      elapsedMin: 0,
      emberProgressPct: 0,
      lit: false,
      lastRollOutcome: null
    }));
    document.getElementById('fire-warm-status')?.classList.add('hidden');
    renderWithBuilder();
    persistAndRefresh();
  });

  document.getElementById('btn-fire-reset-all')?.addEventListener('click', () => {
    db.firestartingCalc = createDefaultFirestartingState();
    fireAiStatus = { msg: '', kind: '' };
    document.getElementById('fire-warm-status')?.classList.add('hidden');
    renderWithBuilder();
    syncFireAiUi();
    persistAndRefresh();
  });

  document.getElementById('btn-fire-ai-settings')?.addEventListener('click', () => {
    document.getElementById('fire-ai-settings')?.classList.toggle('hidden');
    syncFireAiUi();
  });

  document.getElementById('btn-fire-ai-save-cfg')?.addEventListener('click', () => {
    const keyVal = document.getElementById('fire-ai-key-input')?.value || '';
    const modVal = document.getElementById('fire-ai-model-input')?.value || 'gemini-2.5-flash';
    saveAiConfig({ apiKey: keyVal, model: modVal });
    fireAiStatus = { msg: 'Saved Gemini API settings locally.', kind: 'ok' };
    syncFireAiUi();
  });

  document.getElementById('btn-fire-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    fireAiStatus = { msg: 'Cleared Gemini API key.', kind: 'ok' };
    syncFireAiUi();
  });

  document.getElementById('btn-fire-ai-fill')?.addEventListener('click', async () => {
    if (fireAiBusy) return;
    const query = document.getElementById('fire-ai-query')?.value?.trim() || '';
    if (!query) {
      fireAiStatus = { msg: 'Enter a site or weather description first.', kind: 'err' };
      syncFireAiUi();
      return;
    }
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('fire-ai-settings')?.classList.remove('hidden');
      fireAiStatus = { msg: 'Paste a Gemini API key in API Settings first.', kind: 'err' };
      syncFireAiUi();
      return;
    }

    fireAiBusy = true;
    fireAiStatus = { msg: `Autofilling campsite via ${cfg.model}…`, kind: 'busy' };
    syncFireAiUi();

    try {
      const { fire, notes, model } = await queryGeminiForFirestarting({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const prev = readFirestartingModalInputs(db.firestartingCalc);
      db.firestartingCalc = normalizeFirestartingState(Object.assign({}, prev, fire, {
        attemptsMade: 0,
        elapsedMin: 0,
        emberProgressPct: 0,
        lit: false,
        lastRollOutcome: null
      }));
      renderWithBuilder();
      persistAndRefresh();
      fireAiStatus = {
        msg: `Filled (${model}): ${db.firestartingCalc.sceneName}${notes ? ` — ${notes}` : ''}`,
        kind: 'ok'
      };
    } catch (err) {
      fireAiStatus = { msg: `AI Autofill failed: ${err?.message || err}`, kind: 'err' };
    } finally {
      fireAiBusy = false;
      syncFireAiUi();
    }
  });
}
