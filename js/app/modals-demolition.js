import { saveDatabase } from '../data.js';
import {
  createDefaultDemolitionState,
  normalizeDemolitionState,
  buildDemolitionPullFromScene,
  evaluateDemolitionScenario,
  resolveDemolitionRoll,
  applyDemolitionOutcomeToCombatant
} from '../demolition.js';
import {
  readDemolitionModalInputs,
  renderDemolitionModal,
  renderDemolitionAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForDemolition
} from '../ai-fill.js';
import {
  db,
  appState,
  appHooks,
  drawMap,
  syncDockVisibility,
  persistAndRefresh
} from './state.js';

let dmoAiBusy = false;
let dmoAiStatus = { msg: '', kind: '' };
let dmoFeedback = '';

function getActiveEngineer() {
  const selId = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
  return db.combatants.find((c) => c.id === selId) || db.combatants.at(0) || null;
}

function syncDemoAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('dmo-ai-key-input');
  const modIn = document.getElementById('dmo-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderDemolitionAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: dmoAiStatus.msg,
    statusKind: dmoAiStatus.kind,
    busy: dmoAiBusy
  });
}

export function bindDemolitionModalEvents() {
  const modal = document.getElementById('demolition-modal');
  const openModal = () => {
    db.demolitionCalc = normalizeDemolitionState(db.demolitionCalc);
    dmoFeedback = '';
    renderDemolitionModal(db.demolitionCalc, db.environment, dmoFeedback);
    syncDemoAiUi();
    modal?.classList.remove('hidden');
  };
  const closeModal = () => {
    modal?.classList.add('hidden');
  };
  const updateFromModal = (opts = {}) => {
    db.demolitionCalc = readDemolitionModalInputs(db.demolitionCalc, opts);
    saveDatabase(db);
    renderDemolitionModal(db.demolitionCalc, db.environment, dmoFeedback);
  };

  document.getElementById('btn-open-demolition')?.addEventListener('click', openModal);
  document.getElementById('btn-close-dmo')?.addEventListener('click', closeModal);
  document.getElementById('btn-done-dmo')?.addEventListener('click', closeModal);
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  document.getElementById('btn-dmo-reset')?.addEventListener('click', () => {
    db.demolitionCalc = createDefaultDemolitionState();
    dmoAiStatus = { msg: '', kind: '' };
    dmoFeedback = '';
    saveDatabase(db);
    renderDemolitionModal(db.demolitionCalc, db.environment, dmoFeedback);
    syncDemoAiUi();
  });

  document.getElementById('btn-dmo-pull-scene')?.addEventListener('click', () => {
    const cur = readDemolitionModalInputs(db.demolitionCalc);
    const eng = getActiveEngineer();
    db.demolitionCalc = buildDemolitionPullFromScene(cur, eng, db);
    dmoFeedback = eng ? `Pulled ${eng.name} skill & ${db.environment?.pressureHpa ?? 1013} hPa environment.` : '';
    saveDatabase(db);
    renderDemolitionModal(db.demolitionCalc, db.environment, dmoFeedback);
  });

  document.getElementById('btn-dmo-match-req')?.addEventListener('click', () => {
    const cur = readDemolitionModalInputs(db.demolitionCalc);
    const ev = evaluateDemolitionScenario(cur, db.environment);
    db.demolitionCalc = normalizeDemolitionState(Object.assign({}, cur, {
      availableChargeKg: ev.requiredChargeKg,
      lastRollOutcome: null
    }));
    dmoFeedback = `Matched available charge to exact FM 5-250 requirement (${ev.requiredChargeKg} kg).`;
    saveDatabase(db);
    renderDemolitionModal(db.demolitionCalc, db.environment, dmoFeedback);
  });

  document.getElementById('btn-dmo-roll')?.addEventListener('click', () => {
    const manualIn = document.getElementById('dmo-d100-input');
    const rawStr = (manualIn?.value || '').trim();
    const parsedVal = rawStr === '' ? NaN : parseFloat(rawStr);
    const explicitRoll = Number.isFinite(parsedVal) && parsedVal >= 1 && parsedVal <= 100
      ? Math.round(parsedVal)
      : null;
    db.demolitionCalc = readDemolitionModalInputs(db.demolitionCalc);
    const res = resolveDemolitionRoll(db.demolitionCalc, explicitRoll, db.environment);
    db.demolitionCalc = res.state;
    if (manualIn) manualIn.value = '';
    saveDatabase(db);
    renderDemolitionModal(db.demolitionCalc, db.environment, dmoFeedback);
  });

  document.getElementById('btn-dmo-apply-med')?.addEventListener('click', () => {
    const eng = getActiveEngineer();
    if (!eng) {
      dmoFeedback = 'No active combatant selected.';
      renderDemolitionModal(db.demolitionCalc, db.environment, dmoFeedback);
      return;
    }
    db.demolitionCalc = readDemolitionModalInputs(db.demolitionCalc);
    const applied = applyDemolitionOutcomeToCombatant(eng, db.demolitionCalc, db.demolitionCalc.lastRollOutcome, db.environment);
    dmoFeedback = applied?.note || 'Applied demolition blast trauma.';
    persistAndRefresh();
    drawMap();
    renderDemolitionModal(db.demolitionCalc, db.environment, dmoFeedback);
  });

  document.getElementById('btn-dmo-detonate-map')?.addEventListener('click', () => {
    const eng = getActiveEngineer();
    db.demolitionCalc = readDemolitionModalInputs(db.demolitionCalc);
    const ev = evaluateDemolitionScenario(db.demolitionCalc, db.environment);
    const expSpec = ev.expSpec;

    if (!Array.isArray(db.explosives)) db.explosives = [];
    const existingIdx = db.explosives.findIndex((ex) => ex.id === expSpec.id);
    if (existingIdx >= 0) db.explosives[existingIdx] = expSpec;
    else db.explosives.push(expSpec);

    const baseX = eng?.pos?.xM ?? db.explosiveShot?.targetX ?? 0;
    const baseY = eng?.pos?.yM ?? db.explosiveShot?.targetY ?? 0;
    const facingRad = (((eng?.facingDeg ?? 90) * Math.PI) / 180);
    const placeDist = Math.min(80, Math.max(4, ev.state.standoffM));
    const detX = Math.round((baseX + Math.sin(facingRad) * placeDist) * 100) / 100;
    const detY = Math.round((baseY - Math.cos(facingRad) * placeDist) * 100) / 100;
    const detZ = 0.25;

    const newExpId = 'actexp_demo_' + Date.now();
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
    appState.inspectedVictimId = eng?.id || null;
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

  document.getElementById('btn-dmo-ai-settings')?.addEventListener('click', () => {
    document.getElementById('dmo-ai-settings')?.classList.toggle('hidden');
    syncDemoAiUi();
  });

  document.getElementById('btn-dmo-ai-save-cfg')?.addEventListener('click', () => {
    const apiKey = document.getElementById('dmo-ai-key-input')?.value || '';
    const model = document.getElementById('dmo-ai-model-input')?.value || '';
    saveAiConfig({ apiKey, model });
    document.getElementById('dmo-ai-settings')?.classList.add('hidden');
    dmoAiStatus = { msg: apiKey.trim() ? 'Gemini API settings saved locally.' : 'Saved model (no API key set).', kind: 'ok' };
    syncDemoAiUi();
  });

  document.getElementById('btn-dmo-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    const keyIn = document.getElementById('dmo-ai-key-input');
    if (keyIn) keyIn.value = '';
    dmoAiStatus = { msg: 'Stored Gemini API key cleared.', kind: 'ok' };
    syncDemoAiUi();
  });

  const runDemoAutofill = async () => {
    if (dmoAiBusy) return;
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('dmo-ai-settings')?.classList.remove('hidden');
      dmoAiStatus = { msg: 'Add your Gemini API key in API Settings first.', kind: 'err' };
      syncDemoAiUi();
      return;
    }
    const query = (document.getElementById('dmo-ai-query')?.value || '').trim();
    if (!query) {
      dmoAiStatus = { msg: 'Describe a bridge, tower, bunker, or building structure to autofill.', kind: 'err' };
      syncDemoAiUi();
      return;
    }

    dmoAiBusy = true;
    dmoAiStatus = { msg: `Querying ${cfg.model} for "${query}"...`, kind: '' };
    syncDemoAiUi();

    try {
      const res = await queryGeminiForDemolition({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const cur = readDemolitionModalInputs(db.demolitionCalc);
      db.demolitionCalc = normalizeDemolitionState(Object.assign({}, cur, res.demolition, {
        preset: 'custom',
        lastRollOutcome: null
      }));
      saveDatabase(db);
      dmoAiStatus = {
        msg: `Autofilled ${res.demolition.sceneName}: ${res.notes || 'Structural demolition plan populated.'}`,
        kind: 'ok'
      };
      renderDemolitionModal(db.demolitionCalc, db.environment, dmoFeedback);
    } catch (err) {
      dmoAiStatus = { msg: err.message || 'Gemini autofill failed.', kind: 'err' };
    } finally {
      dmoAiBusy = false;
      syncDemoAiUi();
    }
  };

  document.getElementById('btn-dmo-ai-fill')?.addEventListener('click', runDemoAutofill);
  document.getElementById('dmo-ai-query')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runDemoAutofill();
    }
  });

  document.getElementById('dmo-preset')?.addEventListener('change', () => updateFromModal({ presetChanged: true }));
  const liveIds = [
    'dmo-scene-name', 'dmo-mode', 'dmo-material', 'dmo-explosive', 'dmo-tamping', 'dmo-firing', 'dmo-pattern',
    'dmo-skill', 'dmo-radius', 'dmo-steel-area', 'dmo-timber-diam', 'dmo-height', 'dmo-points',
    'dmo-charge-kg', 'dmo-standoff', 'dmo-cover', 'dmo-blueprints', 'dmo-rushed'
  ];
  liveIds.forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    const evType = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(evType, () => updateFromModal());
  });
}
