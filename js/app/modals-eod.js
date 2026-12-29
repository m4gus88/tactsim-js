import { saveDatabase } from '../data.js';
import {
  computeEffectiveCapabilities,
  applyWoundSpecToCombatant
} from '../medical.js';
import { getEffectiveNonCombatSkill } from '../character-gen.js';
import {
  createDefaultEodState,
  normalizeEodState,
  buildEodMisfireWoundSpec,
  evaluateEodScenario,
  applyEodRoll
} from '../eod.js';
import {
  readEodModalInputs,
  renderEodModal,
  renderEodAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForEod
} from '../ai-fill.js';
import {
  db,
  appState,
  appHooks,
  drawMap,
  syncDockVisibility,
  persistAndRefresh
} from './state.js';

let eodAiBusy = false;
let eodAiStatus = { msg: '', kind: '' };

function getActiveEodTech() {
  const selId = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
  return db.combatants.find((c) => c.id === selId) || db.combatants.at(0) || null;
}

function syncEodAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('eod-ai-key-input');
  const modIn = document.getElementById('eod-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderEodAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: eodAiStatus.msg,
    statusKind: eodAiStatus.kind,
    busy: eodAiBusy
  });
}

function renderWithOperator() {
  const op = getActiveEodTech();
  renderEodModal(db.eodCalc, op?.name || null, db.environment);
}

export function bindEodModalEvents() {
  const openModal = () => {
    db.eodCalc = normalizeEodState(db.eodCalc);
    document.getElementById('eod-apply-status')?.classList.add('hidden');
    renderWithOperator();
    syncEodAiUi();
    document.getElementById('eod-modal')?.classList.remove('hidden');
  };
  const closeModal = () => {
    document.getElementById('eod-modal')?.classList.add('hidden');
  };
  const updateFromModal = (opts = {}) => {
    db.eodCalc = readEodModalInputs(db.eodCalc, opts);
    saveDatabase(db);
    renderWithOperator();
  };

  document.getElementById('btn-open-eod')?.addEventListener('click', openModal);
  document.getElementById('btn-close-eod')?.addEventListener('click', closeModal);
  document.getElementById('btn-done-eod')?.addEventListener('click', closeModal);

  document.getElementById('btn-eod-reset-all')?.addEventListener('click', () => {
    db.eodCalc = createDefaultEodState();
    eodAiStatus = { msg: '', kind: '' };
    document.getElementById('eod-apply-status')?.classList.add('hidden');
    saveDatabase(db);
    renderWithOperator();
    syncEodAiUi();
  });

  document.getElementById('btn-eod-reset-attempt')?.addEventListener('click', () => {
    const cur = normalizeEodState(db.eodCalc);
    db.eodCalc = normalizeEodState(Object.assign({}, cur, {
      diagnosticPct: 0,
      antiHandlingSpotted: false,
      elapsedSec: 0,
      attempts: 0,
      d100Roll: null,
      lastRollOutcome: null
    }));
    document.getElementById('eod-apply-status')?.classList.add('hidden');
    saveDatabase(db);
    renderWithOperator();
  });

  document.getElementById('btn-eod-roll')?.addEventListener('click', () => {
    const manualIn = document.getElementById('eod-d100-input');
    const rawVal = parseFloat(manualIn?.value);
    const explicitRoll = Number.isFinite(rawVal) && rawVal >= 1 && rawVal <= 100 ? Math.round(rawVal) : null;
    db.eodCalc = readEodModalInputs(db.eodCalc);
    const res = applyEodRoll(db.eodCalc, explicitRoll, db.environment);
    db.eodCalc = res.nextState;
    if (manualIn) manualIn.value = '';
    document.getElementById('eod-apply-status')?.classList.add('hidden');
    saveDatabase(db);
    renderWithOperator();
  });

  document.getElementById('btn-eod-apply-med')?.addEventListener('click', () => {
    const op = getActiveEodTech();
    if (!op) return;
    db.eodCalc = readEodModalInputs(db.eodCalc);
    const woundSpec = db.eodCalc.lastRollOutcome?.misfireWoundSpec || buildEodMisfireWoundSpec(db.eodCalc, db.environment);
    const applied = applyWoundSpecToCombatant(op, woundSpec, null, Math.random, db.clock);

    const stEl = document.getElementById('eod-apply-status');
    if (stEl && applied) {
      stEl.classList.remove('hidden');
      const rr = applied.rollResult;
      stEl.textContent = rr
        ? `Applied misfire to ${op.name}: d100=${rr.roll} → ${rr.label}`
        : `Applied ${woundSpec.label} to ${op.name}.`;
    }
    persistAndRefresh();
    drawMap();
    renderWithOperator();
  });

  document.getElementById('btn-eod-detonate-map')?.addEventListener('click', () => {
    const op = getActiveEodTech();
    db.eodCalc = readEodModalInputs(db.eodCalc);
    const ev = evaluateEodScenario(db.eodCalc, db.environment);
    const expSpec = ev.expSpec;

    if (!Array.isArray(db.explosives)) db.explosives = [];
    const existingIdx = db.explosives.findIndex((ex) => ex.id === expSpec.id);
    if (existingIdx >= 0) db.explosives[existingIdx] = expSpec;
    else db.explosives.push(expSpec);

    const baseX = op?.pos?.xM ?? db.explosiveShot?.targetX ?? 0;
    const baseY = op?.pos?.yM ?? db.explosiveShot?.targetY ?? 0;
    const facingRad = (((op?.facingDeg ?? 90) * Math.PI) / 180);
    const detX = Math.round((baseX + Math.sin(facingRad) * ev.effStandoff) * 100) / 100;
    const detY = Math.round((baseY - Math.cos(facingRad) * ev.effStandoff) * 100) / 100;
    const detZ = 0.35;

    const newExpId = 'actexp_eod_' + Date.now();
    const placedExp = {
      id: newExpId,
      subMode: 'place',
      explosiveId: expSpec.id,
      category: 'frag',
      name: expSpec.name,
      thrownAtClock: db.clock,
      elapsedSec: 0,
      fuseSec: 0,
      flightTimeToGroundSec: 0,
      status: 'detonated',
      points: [{ xM: detX, yM: detY, zM: detZ, t: 0, airborne: false }],
      bounces: [],
      detonationPos: { xM: detX, yM: detY, zM: detZ }
    };

    if (!Array.isArray(db.map?.activeExplosives)) db.map.activeExplosives = [];
    db.map.activeExplosives.push(placedExp);
    appHooks.applyBlastCoverEffectsForExplosive?.(placedExp);
    appHooks.applyExplosionAdrenalineStimuli?.(placedExp);

    appState.selectedDetonationId = newExpId;
    appState.inspectedVictimId = op?.id || null;
    appState.selectedBurstShotIdx = 0;
    db.simMode = 'explosive';
    if (!db.uiPanels) db.uiPanels = {};
    db.uiPanels.ballistics = true;

    closeModal();
    syncDockVisibility();
    appHooks.syncTargetControls?.();
    persistAndRefresh();
    drawMap();
    appHooks.refreshBallisticsView?.();
  });

  document.getElementById('btn-eod-pull-operator')?.addEventListener('click', () => {
    const op = getActiveEodTech();
    const cur = normalizeEodState(db.eodCalc);
    if (op) {
      const caps = computeEffectiveCapabilities(op, db);
      const med = op.medical || {};
      cur.operatorSkill = getEffectiveNonCombatSkill(op, 'explosives', db, 5);
      cur.agility = caps.effectiveAgility;
      cur.hrBpm = Math.round(med.vitals?.hrBpm ?? 78);
      cur.coreTempC = Number.isFinite(med.coreTempC) ? med.coreTempC : 37.0;
      cur.fatiguePct = Math.round(med.fatigue?.aerobicFatiguePct || 0);
      cur.oneArmImpaired = Boolean(med.armsDisabled || (caps.amputatedLimbs || []).some((l) => l.includes('arm')));
    }
    const light = db.environment?.ambientLight || 'daylight';
    cur.dimLightPenalty = light === 'starlight' || light === 'pitch_dark';
    cur.lastRollOutcome = null;
    db.eodCalc = normalizeEodState(cur);
    saveDatabase(db);
    renderWithOperator();
  });

  document.getElementById('btn-eod-ai-settings')?.addEventListener('click', () => {
    document.getElementById('eod-ai-settings')?.classList.toggle('hidden');
    syncEodAiUi();
  });

  document.getElementById('btn-eod-ai-save-cfg')?.addEventListener('click', () => {
    const apiKey = document.getElementById('eod-ai-key-input')?.value || '';
    const model = document.getElementById('eod-ai-model-input')?.value || '';
    saveAiConfig({ apiKey, model });
    document.getElementById('eod-ai-settings')?.classList.add('hidden');
    eodAiStatus = { msg: apiKey.trim() ? 'Gemini API settings saved locally.' : 'Saved model (no API key set).', kind: 'ok' };
    syncEodAiUi();
  });

  document.getElementById('btn-eod-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    const keyIn = document.getElementById('eod-ai-key-input');
    if (keyIn) keyIn.value = '';
    eodAiStatus = { msg: 'Stored Gemini API key cleared.', kind: 'ok' };
    syncEodAiUi();
  });

  const runEodAutofill = async () => {
    if (eodAiBusy) return;
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('eod-ai-settings')?.classList.remove('hidden');
      eodAiStatus = { msg: 'Add your Gemini API key in API Settings first.', kind: 'err' };
      syncEodAiUi();
      return;
    }
    const query = (document.getElementById('eod-ai-query')?.value || '').trim();
    if (!query) {
      eodAiStatus = { msg: 'Enter an ordnance, mine, or tactical archetype to autofill.', kind: 'err' };
      syncEodAiUi();
      return;
    }

    eodAiBusy = true;
    eodAiStatus = { msg: `Querying ${cfg.model} for "${query}"...`, kind: '' };
    syncEodAiUi();

    try {
      const res = await queryGeminiForEod({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const cur = readEodModalInputs(db.eodCalc);
      db.eodCalc = normalizeEodState(Object.assign({}, cur, res.eod, {
        diagnosticPct: 0,
        antiHandlingSpotted: false,
        elapsedSec: 0,
        attempts: 0,
        d100Roll: null,
        lastRollOutcome: null
      }));
      saveDatabase(db);
      eodAiStatus = {
        msg: `Autofilled ${res.eod.deviceName}: ${res.notes || 'Ordnance specs populated.'}`,
        kind: 'ok'
      };
      renderWithOperator();
    } catch (err) {
      eodAiStatus = { msg: err.message || 'Gemini autofill failed.', kind: 'err' };
    } finally {
      eodAiBusy = false;
      syncEodAiUi();
    }
  };

  document.getElementById('btn-eod-ai-fill')?.addEventListener('click', runEodAutofill);
  document.getElementById('eod-ai-query')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runEodAutofill();
    }
  });

  const ignoredIds = new Set(['eod-d100-input', 'eod-ai-query', 'eod-ai-key-input', 'eod-ai-model-input']);
  document.getElementById('eod-modal')?.querySelectorAll('input, select').forEach((el) => {
    if (ignoredIds.has(el.id)) return;
    const ev = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(ev, () => updateFromModal({
      presetChanged: el.id === 'eod-preset',
      modeChanged: el.id === 'eod-mode'
    }));
  });
}
