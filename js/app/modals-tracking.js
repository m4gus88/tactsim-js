import { computeCombatantInventorySummary } from '../inventory.js';
import { computeEffectiveCapabilities } from '../medical.js';
import { AMBIENT_LIGHT_PRESETS } from '../visibility.js';
import {
  createDefaultTrackingState,
  normalizeTrackingState,
  applyTrackingRoll
} from '../tracking.js';
import {
  readTrackingModalInputs,
  renderTrackingModal,
  renderTrackingAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForTracking
} from '../ai-fill.js';
import { db, persistAndRefresh } from './state.js';

let trkAiBusy = false;
let trkAiStatus = { msg: '', kind: '' };

function getActiveCombatant() {
  const selId = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
  return db.combatants.find((c) => c.id === selId) || db.combatants.at(0) || null;
}

function syncTrkAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('trk-ai-key-input');
  const modIn = document.getElementById('trk-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderTrackingAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: trkAiStatus.msg,
    statusKind: trkAiStatus.kind,
    busy: trkAiBusy
  });
}

function renderWithTracker() {
  const op = getActiveCombatant();
  renderTrackingModal(db.trackingCalc, op?.name || null);
}

export function openTrackingModal() {
  db.trackingCalc = normalizeTrackingState(db.trackingCalc);
  renderWithTracker();
  syncTrkAiUi();
  document.getElementById('tracking-modal')?.classList.remove('hidden');
}

function closeTrackingModal() {
  document.getElementById('tracking-modal')?.classList.add('hidden');
}

export function bindTrackingModalEvents() {
  document.getElementById('btn-open-tracking')?.addEventListener('click', () => {
    document.getElementById('survival-menu-dropdown')?.classList.add('hidden');
    openTrackingModal();
  });

  document.getElementById('btn-close-tracking')?.addEventListener('click', closeTrackingModal);
  document.getElementById('btn-done-tracking')?.addEventListener('click', closeTrackingModal);

  const syncFromDom = (opts = {}) => {
    db.trackingCalc = readTrackingModalInputs(db.trackingCalc, opts);
    renderWithTracker();
    persistAndRefresh();
  };

  document.getElementById('trk-preset')?.addEventListener('change', () => syncFromDom({ presetChanged: true }));
  document.getElementById('trk-quarry-preset')?.addEventListener('change', () => syncFromDom({ quarryChanged: true }));

  [
    'trk-mode', 'trk-name', 'trk-substrate', 'trk-mass', 'trk-area', 'trk-gait',
    'trk-group', 'trk-bleed', 'trk-hours', 'trk-wind', 'trk-precip', 'trk-disturb',
    'trk-temp', 'trk-hum', 'trk-skill', 'trk-pace', 'trk-light', 'trk-counter',
    'trk-quarry-stealth', 'trk-wounded'
  ].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', () => syncFromDom());
  });

  document.getElementById('btn-trk-pull-tracker')?.addEventListener('click', () => {
    const op = getActiveCombatant();
    if (!op) return;
    const eff = computeEffectiveCapabilities(op);
    const hasWound = (op.medical?.wounds?.length || 0) > 0 || (op.medical?.painLoad || 0) >= 15;
    db.trackingCalc = normalizeTrackingState(Object.assign({}, db.trackingCalc, {
      trackerSkill: Math.max(1, Math.min(10, Math.round(eff.effectiveSkill * 10) / 10)),
      woundedTracker: Boolean(hasWound)
    }));
    renderWithTracker();
    persistAndRefresh();
  });

  document.getElementById('btn-trk-pull-quarry')?.addEventListener('click', () => {
    const op = getActiveCombatant();
    if (!op) return;
    const inv = computeCombatantInventorySummary(op, db);
    const totalMass = Math.round(((Number(op.massKg) || 78) + (inv?.totalCarriedKg || 0)) * 10) / 10;
    const bleed = Math.round((op.medical?.vitals?.bleedRateMlSec || 0) * 100) / 100;
    const sp = op.speciesKey || 'human';
    let qPreset = 'custom';
    let areaM2 = 0.025;
    if (sp === 'canine') { qPreset = 'canine_wolf'; areaM2 = 0.0045; }
    else if (sp === 'bear') { qPreset = 'bear_adult'; areaM2 = 0.022; }
    else if (sp === 'deer') { qPreset = 'deer_stag'; areaM2 = 0.0028; }
    const gait = op.posture === 'Prone' ? 'crawl_drag'
      : (op.medical?.legsDisabled ? 'limp' : 'walk');

    db.trackingCalc = normalizeTrackingState(Object.assign({}, db.trackingCalc, {
      preset: 'custom',
      quarryPreset: qPreset,
      totalMassKg: totalMass,
      contactAreaM2: areaM2,
      bleedRateMlSec: bleed,
      gait,
      groupCount: 1
    }));
    renderWithTracker();
    persistAndRefresh();
  });

  document.getElementById('btn-trk-pull-weather')?.addEventListener('click', () => {
    const env = db.environment || {};
    const amb = env.ambientLight || 'daylight';
    let lightCond = 'daylight';
    if (amb === 'twilight') lightCond = 'twilight';
    else if (amb === 'starlight') lightCond = 'starlight_flashlight';
    else if (amb === 'pitch_dark') lightCond = 'pitch_dark_unaided';
    else if (!AMBIENT_LIGHT_PRESETS[amb]) lightCond = 'daylight';

    db.trackingCalc = normalizeTrackingState(Object.assign({}, db.trackingCalc, {
      windSpeedMs: Number.isFinite(env.windSpeedMs) ? env.windSpeedMs : 3.0,
      airTempC: Number.isFinite(env.tempC) ? env.tempC : 18,
      humidityPct: Number.isFinite(env.humidityPct) ? env.humidityPct : 55,
      lightCondition: lightCond
    }));
    renderWithTracker();
    persistAndRefresh();
  });

  document.getElementById('btn-trk-roll')?.addEventListener('click', () => {
    db.trackingCalc = readTrackingModalInputs(db.trackingCalc);
    const d100Raw = document.getElementById('trk-d100-input')?.value;
    const rollVal = d100Raw !== '' ? Number(d100Raw) : null;
    db.trackingCalc = applyTrackingRoll(db.trackingCalc, rollVal);
    renderWithTracker();
    persistAndRefresh();
  });

  document.getElementById('btn-trk-reset-attempt')?.addEventListener('click', () => {
    db.trackingCalc = normalizeTrackingState(Object.assign({}, db.trackingCalc, {
      segmentsFollowed: 0,
      distanceTrackedM: 0,
      lastRollOutcome: null
    }));
    renderWithTracker();
    persistAndRefresh();
  });

  document.getElementById('btn-trk-reset-all')?.addEventListener('click', () => {
    db.trackingCalc = createDefaultTrackingState();
    trkAiStatus = { msg: '', kind: '' };
    renderWithTracker();
    syncTrkAiUi();
    persistAndRefresh();
  });

  document.getElementById('btn-trk-ai-settings')?.addEventListener('click', () => {
    document.getElementById('trk-ai-settings')?.classList.toggle('hidden');
    syncTrkAiUi();
  });

  document.getElementById('btn-trk-ai-save-cfg')?.addEventListener('click', () => {
    const keyVal = document.getElementById('trk-ai-key-input')?.value || '';
    const modVal = document.getElementById('trk-ai-model-input')?.value || 'gemini-2.5-flash';
    saveAiConfig({ apiKey: keyVal, model: modVal });
    trkAiStatus = { msg: 'Saved Gemini API settings locally.', kind: 'ok' };
    syncTrkAiUi();
  });

  document.getElementById('btn-trk-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    trkAiStatus = { msg: 'Cleared Gemini API key.', kind: 'ok' };
    syncTrkAiUi();
  });

  document.getElementById('btn-trk-ai-fill')?.addEventListener('click', async () => {
    if (trkAiBusy) return;
    const query = document.getElementById('trk-ai-query')?.value?.trim() || '';
    if (!query) {
      trkAiStatus = { msg: 'Enter a trail description first.', kind: 'err' };
      syncTrkAiUi();
      return;
    }
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('trk-ai-settings')?.classList.remove('hidden');
      trkAiStatus = { msg: 'Paste a Gemini API key in API Settings first.', kind: 'err' };
      syncTrkAiUi();
      return;
    }

    trkAiBusy = true;
    trkAiStatus = { msg: `Autofilling trail via ${cfg.model}…`, kind: 'busy' };
    syncTrkAiUi();

    try {
      const { tracking, notes, model } = await queryGeminiForTracking({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const prev = readTrackingModalInputs(db.trackingCalc);
      db.trackingCalc = normalizeTrackingState(Object.assign({}, prev, tracking, {
        segmentsFollowed: 0,
        distanceTrackedM: 0,
        lastRollOutcome: null
      }));
      renderWithTracker();
      persistAndRefresh();
      trkAiStatus = {
        msg: `Filled (${model}): ${db.trackingCalc.trailName}${notes ? ` — ${notes}` : ''}`,
        kind: 'ok'
      };
    } catch (err) {
      trkAiStatus = { msg: `AI Autofill failed: ${err?.message || err}`, kind: 'err' };
    } finally {
      trkAiBusy = false;
      syncTrkAiUi();
    }
  });
}
