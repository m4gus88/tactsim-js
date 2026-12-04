import { saveDatabase } from '../data.js';
import { computeCombatantInventorySummary } from '../inventory.js';
import {
  computeEffectiveCapabilities,
  applyWaterExposureToCombatant
} from '../medical.js';
import {
  createDefaultSwimmingState,
  normalizeSwimmingState,
  ditchHeavyKitInWater,
  buildWaterExposureSpec,
  evaluateSwimmingScenario,
  applySwimmingRoll
} from '../swimming.js';
import {
  readSwimmingModalInputs,
  renderSwimmingModal,
  renderSwimmingAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForWater
} from '../ai-fill.js';
import { db, drawMap, persistAndRefresh } from './state.js';

let swimAiBusy = false;
let swimAiStatus = { msg: '', kind: '' };

function getActiveSwimmer() {
  const selId = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
  return db.combatants.find((c) => c.id === selId) || db.combatants.at(0) || null;
}

function syncSwimAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('swim-ai-key-input');
  const modIn = document.getElementById('swim-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderSwimmingAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: swimAiStatus.msg,
    statusKind: swimAiStatus.kind,
    busy: swimAiBusy
  });
}

function renderWithOperator() {
  const op = getActiveSwimmer();
  renderSwimmingModal(db.swimmingCalc, op?.name || null);
}

/**
 * Infer underwater kit density bucket from equipped armor, weapons, and carried load.
 */
function inferKitDensityFromCombatant(op, carriedKg) {
  if (!op || carriedKg <= 2.5) return 'cloth_light';
  const armorId = String(op.bodyArmor || 'none').toLowerCase();
  const hasHeavyArmor = armorId !== 'none' && !armorId.includes('kevlar_iiia') && !armorId.includes('gambeson');
  const hasRifle = Boolean(op.weaponId);
  if (hasHeavyArmor || (hasRifle && carriedKg >= 12)) return 'heavy_armor_metals';
  return 'mixed_tactical';
}

export function bindSwimmingModalEvents() {
  const openModal = () => {
    db.swimmingCalc = normalizeSwimmingState(db.swimmingCalc);
    document.getElementById('swim-apply-status')?.classList.add('hidden');
    renderWithOperator();
    syncSwimAiUi();
    document.getElementById('swimming-modal')?.classList.remove('hidden');
  };
  const closeModal = () => {
    document.getElementById('swimming-modal')?.classList.add('hidden');
  };
  const updateFromModal = (opts = {}) => {
    db.swimmingCalc = readSwimmingModalInputs(db.swimmingCalc, opts);
    saveDatabase(db);
    renderWithOperator();
  };

  document.getElementById('btn-open-swimming')?.addEventListener('click', openModal);
  document.getElementById('btn-close-swimming')?.addEventListener('click', closeModal);
  document.getElementById('btn-done-swimming')?.addEventListener('click', closeModal);

  document.getElementById('btn-swim-reset-all')?.addEventListener('click', () => {
    db.swimmingCalc = createDefaultSwimmingState();
    swimAiStatus = { msg: '', kind: '' };
    document.getElementById('swim-apply-status')?.classList.add('hidden');
    saveDatabase(db);
    renderWithOperator();
    syncSwimAiUi();
  });

  document.getElementById('btn-swim-reset-attempt')?.addEventListener('click', () => {
    const cur = normalizeSwimmingState(db.swimmingCalc);
    db.swimmingCalc = normalizeSwimmingState(Object.assign({}, cur, {
      progressM: 0,
      downstreamDriftM: 0,
      elapsedSec: 0,
      attempts: 0,
      currentCoreTempC: cur.startingCoreTempC || 37.0,
      anaerobicPct: 100,
      spO2Pct: 98,
      kitDitched: false,
      d100Roll: null,
      lastRollOutcome: null
    }));
    document.getElementById('swim-apply-status')?.classList.add('hidden');
    saveDatabase(db);
    renderWithOperator();
  });

  document.getElementById('btn-swim-ditch-kit')?.addEventListener('click', () => {
    db.swimmingCalc = readSwimmingModalInputs(db.swimmingCalc);
    db.swimmingCalc = ditchHeavyKitInWater(db.swimmingCalc);
    saveDatabase(db);
    renderWithOperator();
  });

  document.getElementById('btn-swim-roll')?.addEventListener('click', () => {
    const manualIn = document.getElementById('swim-d100-input');
    const rawVal = parseFloat(manualIn?.value);
    const explicitRoll = Number.isFinite(rawVal) && rawVal >= 1 && rawVal <= 100 ? Math.round(rawVal) : null;
    db.swimmingCalc = readSwimmingModalInputs(db.swimmingCalc);
    const res = applySwimmingRoll(db.swimmingCalc, explicitRoll);
    db.swimmingCalc = res.nextState;
    if (manualIn) manualIn.value = '';
    document.getElementById('swim-apply-status')?.classList.add('hidden');
    saveDatabase(db);
    renderWithOperator();
  });

  document.getElementById('btn-swim-apply-med')?.addEventListener('click', () => {
    const op = getActiveSwimmer();
    if (!op) return;
    db.swimmingCalc = readSwimmingModalInputs(db.swimmingCalc);
    const ev = evaluateSwimmingScenario(db.swimmingCalc);
    const spec = buildWaterExposureSpec(db.swimmingCalc, ev);
    const res = applyWaterExposureToCombatant(op, spec, db.clock);

    const stEl = document.getElementById('swim-apply-status');
    if (stEl && res) {
      stEl.classList.remove('hidden');
      const parts = [`Applied to ${op.name}: Core ${res.coreTempC.toFixed(1)} °C`, `${res.wetnessPct}% Wet`];
      if (res.appliedWound?.rollResult) {
        parts.push(`${spec.woundSpec.label} (d100=${res.appliedWound.rollResult.roll} → ${res.appliedWound.rollResult.label})`);
      }
      stEl.textContent = parts.join(' • ');
    }
    persistAndRefresh();
    drawMap();
    renderWithOperator();
  });

  document.getElementById('btn-swim-pull-operator')?.addEventListener('click', () => {
    const op = getActiveSwimmer();
    const cur = normalizeSwimmingState(db.swimmingCalc);
    if (op) {
      const caps = computeEffectiveCapabilities(op, db);
      const inv = computeCombatantInventorySummary(op, db);
      const med = op.medical || {};
      const fat = med.fatigue || {};
      const carriedKg = Math.round((inv.totalCarriedKg || 0) * 10) / 10;
      const bodyMass = Number.isFinite(op.massKg) ? op.massKg : 78;
      const estSkill = Math.min(10, Math.max(1, Math.round((caps.effectiveAgility * 0.45 + caps.baseEndurance * 0.35 + caps.effectiveStrength * 0.2) * 2) / 2));

      cur.operatorSkill = estSkill;
      cur.strength = caps.effectiveStrength;
      cur.agility = caps.effectiveAgility;
      cur.endurance = caps.baseEndurance ?? (Number.isFinite(op.endurance) ? op.endurance : 5);
      cur.bodyMassKg = bodyMass;
      cur.carriedKg = carriedKg;
      cur.kitDensity = inferKitDensityFromCombatant(op, carriedKg);
      cur.kitDitched = false;
      cur.startingCoreTempC = Number.isFinite(med.coreTempC) ? med.coreTempC : 37.0;
      cur.currentCoreTempC = cur.startingCoreTempC;
      cur.anaerobicPct = Math.round(fat.anaerobicReservePct ?? 100);
      cur.fatiguePct = Math.round(fat.aerobicFatiguePct || 0);
      cur.spO2Pct = Math.round(med.vitals?.spO2Pct ?? 98);
      cur.oneArmImpaired = Boolean(med.armsDisabled || (caps.amputatedLimbs || []).some((l) => l.includes('arm')));
      cur.injuredWounds = (med.wounds || []).filter((w) => !w.healed).length > 0;
    }
    cur.lastRollOutcome = null;
    db.swimmingCalc = normalizeSwimmingState(cur);
    saveDatabase(db);
    renderWithOperator();
  });

  document.getElementById('btn-swim-ai-settings')?.addEventListener('click', () => {
    document.getElementById('swim-ai-settings')?.classList.toggle('hidden');
    syncSwimAiUi();
  });

  document.getElementById('btn-swim-ai-save-cfg')?.addEventListener('click', () => {
    const apiKey = document.getElementById('swim-ai-key-input')?.value || '';
    const model = document.getElementById('swim-ai-model-input')?.value || '';
    saveAiConfig({ apiKey, model });
    document.getElementById('swim-ai-settings')?.classList.add('hidden');
    swimAiStatus = { msg: apiKey.trim() ? 'Gemini API settings saved locally.' : 'Saved model (no API key set).', kind: 'ok' };
    syncSwimAiUi();
  });

  document.getElementById('btn-swim-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    const keyIn = document.getElementById('swim-ai-key-input');
    if (keyIn) keyIn.value = '';
    swimAiStatus = { msg: 'Stored Gemini API key cleared.', kind: 'ok' };
    syncSwimAiUi();
  });

  const runSwimAutofill = async () => {
    if (swimAiBusy) return;
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('swim-ai-settings')?.classList.remove('hidden');
      swimAiStatus = { msg: 'Add your Gemini API key in API Settings first.', kind: 'err' };
      syncSwimAiUi();
      return;
    }
    const query = (document.getElementById('swim-ai-query')?.value || '').trim();
    if (!query) {
      swimAiStatus = { msg: 'Enter a river, canal, lake, or ocean condition to autofill.', kind: 'err' };
      syncSwimAiUi();
      return;
    }

    swimAiBusy = true;
    swimAiStatus = { msg: `Querying ${cfg.model} for "${query}"...`, kind: '' };
    syncSwimAiUi();

    try {
      const res = await queryGeminiForWater({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const cur = readSwimmingModalInputs(db.swimmingCalc);
      db.swimmingCalc = normalizeSwimmingState(Object.assign({}, cur, res.swimming, {
        progressM: 0,
        downstreamDriftM: 0,
        elapsedSec: 0,
        attempts: 0,
        d100Roll: null,
        lastRollOutcome: null
      }));
      saveDatabase(db);
      swimAiStatus = {
        msg: `Autofilled ${res.swimming.waterName}: ${res.notes || 'Waterway conditions populated.'}`,
        kind: 'ok'
      };
      renderWithOperator();
    } catch (err) {
      swimAiStatus = { msg: err.message || 'Gemini autofill failed.', kind: 'err' };
    } finally {
      swimAiBusy = false;
      syncSwimAiUi();
    }
  };

  document.getElementById('btn-swim-ai-fill')?.addEventListener('click', runSwimAutofill);
  document.getElementById('swim-ai-query')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runSwimAutofill();
    }
  });

  const ignoredIds = new Set(['swim-d100-input', 'swim-ai-query', 'swim-ai-key-input', 'swim-ai-model-input']);
  document.getElementById('swimming-modal')?.querySelectorAll('input, select').forEach((el) => {
    if (ignoredIds.has(el.id)) return;
    const ev = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(ev, () => updateFromModal({
      presetChanged: el.id === 'swim-preset',
      modeChanged: el.id === 'swim-mode'
    }));
  });
}
