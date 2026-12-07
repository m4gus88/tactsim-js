import { computeEffectiveCapabilities } from '../medical.js';
import {
  createDefaultShelterState,
  normalizeShelterState,
  evaluateShelterScenario,
  applyShelterBuildRoll,
  applyShelterToCombatants
} from '../shelter.js';
import {
  readShelterModalInputs,
  renderShelterModal,
  renderShelterAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForShelter
} from '../ai-fill.js';
import { db, persistAndRefresh } from './state.js';

let shltAiBusy = false;
let shltAiStatus = { msg: '', kind: '' };

function getActiveCombatant() {
  const selId = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
  return db.combatants.find((c) => c.id === selId) || db.combatants.at(0) || null;
}

function syncShltAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('shlt-ai-key-input');
  const modIn = document.getElementById('shlt-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderShelterAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: shltAiStatus.msg,
    statusKind: shltAiStatus.kind,
    busy: shltAiBusy
  });
}

function renderWithOccupant() {
  const op = getActiveCombatant();
  renderShelterModal(db.shelterCalc, op?.name || null);
}

export function openShelterModal() {
  db.shelterCalc = normalizeShelterState(db.shelterCalc);
  renderWithOccupant();
  syncShltAiUi();
  document.getElementById('shelter-modal')?.classList.remove('hidden');
}

function closeShelterModal() {
  document.getElementById('shelter-modal')?.classList.add('hidden');
}

export function bindShelterModalEvents() {
  document.getElementById('btn-open-shelter')?.addEventListener('click', () => {
    document.getElementById('survival-menu-dropdown')?.classList.add('hidden');
    openShelterModal();
  });

  document.getElementById('btn-close-shelter')?.addEventListener('click', closeShelterModal);
  document.getElementById('btn-done-shelter')?.addEventListener('click', closeShelterModal);

  const syncFromDom = (opts = {}) => {
    db.shelterCalc = readShelterModalInputs(db.shelterCalc, opts);
    renderWithOccupant();
    persistAndRefresh();
  };

  document.getElementById('shlt-preset')?.addEventListener('change', () => syncFromDom({ presetChanged: true }));

  [
    'shlt-name', 'shlt-type', 'shlt-ground', 'shlt-clothing', 'shlt-temp', 'shlt-hum',
    'shlt-wind', 'shlt-rain', 'shlt-init-core', 'shlt-init-wet', 'shlt-clear-sky',
    'shlt-vent-open', 'shlt-skill', 'shlt-hours', 'shlt-cold-hands', 'shlt-has-tarp',
    'shlt-has-tool', 'shlt-fire-warmed'
  ].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', () => syncFromDom());
  });

  document.getElementById('btn-shlt-pull-occupant')?.addEventListener('click', () => {
    const op = getActiveCombatant();
    if (!op) return;
    const eff = computeEffectiveCapabilities(op);
    const coreTemp = op.medical?.coreTempC ?? 37.0;
    const wetPct = op.medical?.wetnessPct ?? 0;
    const hasTarp = (op.inventory || []).some((it) => /tarp|poncho|bivy|tent|sheet/i.test(it.name || ''));
    const hasTool = (db.meleeWeapons || []).some((m) => m.id === op.meleeWeaponId && m.id !== 'mwpn_unarmed')
      || (op.inventory || []).some((it) => /axe|hatchet|machete|shovel|saw|knife/i.test(it.name || ''));

    db.shelterCalc = normalizeShelterState(Object.assign({}, db.shelterCalc, {
      builderSkill: Math.max(1, Math.min(10, Math.round(eff.effectiveSkill * 10) / 10)),
      coldHandsImpaired: Number.isFinite(coreTemp) && coreTemp < 35.0,
      initialCoreTempC: Number.isFinite(coreTemp) ? Math.round(coreTemp * 10) / 10 : 37.0,
      initialWetnessPct: Number.isFinite(wetPct) ? Math.round(wetPct) : 0,
      hasTarpKit: Boolean(db.shelterCalc?.hasTarpKit || hasTarp),
      hasCuttingTool: Boolean(db.shelterCalc?.hasCuttingTool || hasTool)
    }));
    renderWithOccupant();
    persistAndRefresh();
  });

  document.getElementById('btn-shlt-pull-weather')?.addEventListener('click', () => {
    const env = db.environment || {};
    const amb = env.ambientLight || 'daylight';
    const isNightClear = (amb === 'starlight' || amb === 'pitch_dark') && ((env.humidityPct ?? 50) < 80);

    db.shelterCalc = normalizeShelterState(Object.assign({}, db.shelterCalc, {
      airTempC: Number.isFinite(env.tempC) ? env.tempC : 10,
      humidityPct: Number.isFinite(env.humidityPct) ? env.humidityPct : 65,
      windSpeedMs: Number.isFinite(env.windSpeedMs) ? env.windSpeedMs : 3.0,
      clearNightSky: isNightClear
    }));
    renderWithOccupant();
    persistAndRefresh();
  });

  document.getElementById('btn-shlt-roll')?.addEventListener('click', () => {
    db.shelterCalc = readShelterModalInputs(db.shelterCalc);
    const d100Raw = document.getElementById('shlt-d100-input')?.value;
    const rollVal = d100Raw !== '' ? Number(d100Raw) : null;
    const { state: nextSt } = applyShelterBuildRoll(db.shelterCalc, rollVal);
    db.shelterCalc = nextSt;
    renderWithOccupant();
    persistAndRefresh();
  });

  const handleApplyShelter = (allAlive) => {
    db.shelterCalc = readShelterModalInputs(db.shelterCalc);
    const ev = evaluateShelterScenario(db.shelterCalc);
    const targets = allAlive
      ? (db.combatants || []).filter((c) => c.medical?.consciousness !== 'dead')
      : [getActiveCombatant()].filter((c) => c && c.medical?.consciousness !== 'dead');
    const hrs = db.shelterCalc.applyHours || 1.5;
    const count = applyShelterToCombatants({
      combatants: targets,
      evalRes: ev,
      hours: hrs
    });
    // Sync modal's starting readout to first affected combatant so changes reflect cleanly
    const sample = targets[0];
    if (sample?.medical) {
      db.shelterCalc.initialCoreTempC = Math.round(sample.medical.coreTempC * 10) / 10;
      db.shelterCalc.initialWetnessPct = Math.round(sample.medical.wetnessPct || 0);
    }
    const stEl = document.getElementById('shlt-apply-status');
    if (stEl) {
      const tempTxt = sample?.medical ? ` (Core ${sample.medical.coreTempC.toFixed(1)} °C, Wet ${Math.round(sample.medical.wetnessPct || 0)}%)` : '';
      stEl.textContent = `Applied ${hrs}h shelter microclimate (${ev.interiorTempC} °C) to ${count} combatant${count === 1 ? '' : 's'}${tempTxt}.`;
      stEl.classList.remove('hidden');
    }
    persistAndRefresh();
    renderWithOccupant();
  };

  document.getElementById('btn-shlt-apply-selected')?.addEventListener('click', () => handleApplyShelter(false));
  document.getElementById('btn-shlt-apply-all')?.addEventListener('click', () => handleApplyShelter(true));

  document.getElementById('btn-shlt-reset-build')?.addEventListener('click', () => {
    db.shelterCalc = normalizeShelterState(Object.assign({}, db.shelterCalc, {
      built: false,
      builtQualityMult: 1.0,
      lastRollOutcome: null
    }));
    document.getElementById('shlt-apply-status')?.classList.add('hidden');
    renderWithOccupant();
    persistAndRefresh();
  });

  document.getElementById('btn-shlt-reset-all')?.addEventListener('click', () => {
    db.shelterCalc = createDefaultShelterState();
    shltAiStatus = { msg: '', kind: '' };
    document.getElementById('shlt-apply-status')?.classList.add('hidden');
    renderWithOccupant();
    syncShltAiUi();
    persistAndRefresh();
  });

  document.getElementById('btn-shlt-ai-settings')?.addEventListener('click', () => {
    document.getElementById('shlt-ai-settings')?.classList.toggle('hidden');
    syncShltAiUi();
  });

  document.getElementById('btn-shlt-ai-save-cfg')?.addEventListener('click', () => {
    const keyVal = document.getElementById('shlt-ai-key-input')?.value || '';
    const modVal = document.getElementById('shlt-ai-model-input')?.value || 'gemini-2.5-flash';
    saveAiConfig({ apiKey: keyVal, model: modVal });
    shltAiStatus = { msg: 'Saved Gemini API settings locally.', kind: 'ok' };
    syncShltAiUi();
  });

  document.getElementById('btn-shlt-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    shltAiStatus = { msg: 'Cleared Gemini API key.', kind: 'ok' };
    syncShltAiUi();
  });

  document.getElementById('btn-shlt-ai-fill')?.addEventListener('click', async () => {
    if (shltAiBusy) return;
    const query = document.getElementById('shlt-ai-query')?.value?.trim() || '';
    if (!query) {
      shltAiStatus = { msg: 'Enter a shelter site or weather description first.', kind: 'err' };
      syncShltAiUi();
      return;
    }
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('shlt-ai-settings')?.classList.remove('hidden');
      shltAiStatus = { msg: 'Paste a Gemini API key in API Settings first.', kind: 'err' };
      syncShltAiUi();
      return;
    }

    shltAiBusy = true;
    shltAiStatus = { msg: `Autofilling shelter via ${cfg.model}…`, kind: 'busy' };
    syncShltAiUi();

    try {
      const { shelter, notes, model } = await queryGeminiForShelter({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const prev = readShelterModalInputs(db.shelterCalc);
      db.shelterCalc = normalizeShelterState(Object.assign({}, prev, shelter, {
        built: false,
        builtQualityMult: 1.0,
        lastRollOutcome: null
      }));
      renderWithOccupant();
      persistAndRefresh();
      shltAiStatus = {
        msg: `Filled (${model}): ${db.shelterCalc.sceneName}${notes ? ` — ${notes}` : ''}`,
        kind: 'ok'
      };
    } catch (err) {
      shltAiStatus = { msg: `AI Autofill failed: ${err?.message || err}`, kind: 'err' };
    } finally {
      shltAiBusy = false;
      syncShltAiUi();
    }
  });
}
