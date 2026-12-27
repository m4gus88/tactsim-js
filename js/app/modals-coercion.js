import { computeEffectiveCapabilities } from '../medical.js';
import { deriveCoercionPresence } from '../appearance.js';
import {
  createDefaultCoercionState,
  normalizeCoercionState,
  applyCoercionRoll
} from '../coercion.js';
import {
  readCoercionModalInputs,
  renderCoercionModal,
  renderCoercionAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForCoercion
} from '../ai-fill.js';
import { db, persistAndRefresh } from './state.js';

let crcAiBusy = false;
let crcAiStatus = { msg: '', kind: '' };

function getActiveCombatant() {
  const selId = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
  return db.combatants.find((c) => c.id === selId) || db.combatants.at(0) || null;
}

function getTargetCombatant() {
  return db.combatants.find((c) => c.id === db.targetId) || null;
}

function syncCrcAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('crc-ai-key-input');
  const modIn = document.getElementById('crc-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderCoercionAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: crcAiStatus.msg,
    statusKind: crcAiStatus.kind,
    busy: crcAiBusy
  });
}

function renderWithEnforcer() {
  const op = getActiveCombatant();
  renderCoercionModal(db.coercionCalc, op?.name || null);
}

export function openCoercionModal() {
  db.coercionCalc = normalizeCoercionState(db.coercionCalc);
  renderWithEnforcer();
  syncCrcAiUi();
  document.getElementById('coercion-modal')?.classList.remove('hidden');
}

function closeCoercionModal() {
  document.getElementById('coercion-modal')?.classList.add('hidden');
}

export function bindCoercionModalEvents() {
  document.getElementById('btn-open-coercion')?.addEventListener('click', () => {
    document.getElementById('social-menu-dropdown')?.classList.add('hidden');
    openCoercionModal();
  });

  document.getElementById('btn-close-coercion')?.addEventListener('click', closeCoercionModal);
  document.getElementById('btn-done-coercion')?.addEventListener('click', closeCoercionModal);

  const syncFromDom = (opts = {}) => {
    db.coercionCalc = readCoercionModalInputs(db.coercionCalc, opts);
    renderWithEnforcer();
    persistAndRefresh();
  };

  document.getElementById('crc-preset')?.addEventListener('change', () => syncFromDom({ presetChanged: true }));

  [
    'crc-name', 'crc-posture', 'crc-morale', 'crc-cost', 'crc-escape',
    'crc-our-cnt', 'crc-their-cnt', 'crc-dist', 'crc-demo-shot',
    'crc-target-wound', 'crc-target-armed', 'crc-skill', 'crc-strength', 'crc-presence'
  ].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', () => syncFromDom());
  });

  document.getElementById('btn-crc-pull-combatants')?.addEventListener('click', () => {
    const op = getActiveCombatant();
    const tgt = getTargetCombatant();
    if (!op) return;
    const eff = computeEffectiveCapabilities(op);

    let posture = db.coercionCalc?.posture || 'aimed_firearm';
    if (op.weaponId && op.weaponId !== 'wpn_unarmed') {
      posture = 'aimed_firearm';
    } else if (op.meleeWeaponId && op.meleeWeaponId !== 'mwpn_unarmed') {
      posture = 'bladed_brandish';
    } else {
      posture = 'unarmed_imposing';
    }

    let distanceM = db.coercionCalc?.distanceM ?? 8;
    let targetWoundedShock = db.coercionCalc?.targetWoundedShock ?? false;
    let targetArmed = db.coercionCalc?.targetArmed ?? true;

    if (tgt && tgt.id !== op.id) {
      const dx = (tgt.x || 0) - (op.x || 0);
      const dy = (tgt.y || 0) - (op.y || 0);
      const dist = Math.hypot(dx, dy);
      if (Number.isFinite(dist) && dist > 0) distanceM = Math.max(0.5, Math.round(dist * 10) / 10);
      const shock = tgt.medical?.shockPct ?? 0;
      const bleed = tgt.medical?.bleedRateMlSec ?? 0;
      targetWoundedShock = shock >= 20 || bleed > 0.1 || (tgt.medical?.wounds || []).length > 0;
      targetArmed = Boolean((tgt.weaponId && tgt.weaponId !== 'wpn_unarmed') || (tgt.meleeWeaponId && tgt.meleeWeaponId !== 'mwpn_unarmed'));
    }

    db.coercionCalc = normalizeCoercionState(Object.assign({}, db.coercionCalc, {
      preset: 'custom',
      posture,
      distanceM,
      targetWoundedShock,
      targetArmed,
      enforcerSkill: Math.max(1, Math.min(10, Math.round(eff.effectiveSkill * 10) / 10)),
      enforcerStrength: Math.max(1, Math.min(10, Math.round((eff.effectiveStrength ?? op.strength ?? 5) * 10) / 10)),
      aggressorPresence: deriveCoercionPresence(op)
    }));
    renderWithEnforcer();
    persistAndRefresh();
  });

  document.getElementById('btn-crc-roll')?.addEventListener('click', () => {
    db.coercionCalc = readCoercionModalInputs(db.coercionCalc);
    const d100Raw = document.getElementById('crc-d100-input')?.value;
    const rollVal = d100Raw !== '' ? Number(d100Raw) : null;
    const { state: nextSt } = applyCoercionRoll(db.coercionCalc, rollVal);
    db.coercionCalc = nextSt;
    renderWithEnforcer();
    persistAndRefresh();
  });

  document.getElementById('btn-crc-reset-roll')?.addEventListener('click', () => {
    db.coercionCalc = normalizeCoercionState(Object.assign({}, db.coercionCalc, {
      lastRollOutcome: null
    }));
    renderWithEnforcer();
    persistAndRefresh();
  });

  document.getElementById('btn-crc-reset-all')?.addEventListener('click', () => {
    db.coercionCalc = createDefaultCoercionState();
    crcAiStatus = { msg: '', kind: '' };
    renderWithEnforcer();
    syncCrcAiUi();
    persistAndRefresh();
  });

  document.getElementById('btn-crc-ai-settings')?.addEventListener('click', () => {
    document.getElementById('crc-ai-settings')?.classList.toggle('hidden');
    syncCrcAiUi();
  });

  document.getElementById('btn-crc-ai-save-cfg')?.addEventListener('click', () => {
    const keyVal = document.getElementById('crc-ai-key-input')?.value || '';
    const modVal = document.getElementById('crc-ai-model-input')?.value || 'gemini-2.5-flash';
    saveAiConfig({ apiKey: keyVal, model: modVal });
    crcAiStatus = { msg: 'Saved Gemini API settings locally.', kind: 'ok' };
    syncCrcAiUi();
  });

  document.getElementById('btn-crc-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    crcAiStatus = { msg: 'Cleared Gemini API key.', kind: 'ok' };
    syncCrcAiUi();
  });

  document.getElementById('btn-crc-ai-fill')?.addEventListener('click', async () => {
    if (crcAiBusy) return;
    const query = document.getElementById('crc-ai-query')?.value?.trim() || '';
    if (!query) {
      crcAiStatus = { msg: 'Enter a standoff or intimidation scenario description first.', kind: 'err' };
      syncCrcAiUi();
      return;
    }
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('crc-ai-settings')?.classList.remove('hidden');
      crcAiStatus = { msg: 'Paste a Gemini API key in API Settings first.', kind: 'err' };
      syncCrcAiUi();
      return;
    }

    crcAiBusy = true;
    crcAiStatus = { msg: `Autofilling standoff via ${cfg.model}…`, kind: 'busy' };
    syncCrcAiUi();

    try {
      const { coercion, notes, model } = await queryGeminiForCoercion({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const prev = readCoercionModalInputs(db.coercionCalc);
      db.coercionCalc = normalizeCoercionState(Object.assign({}, prev, coercion, {
        lastRollOutcome: null
      }));
      renderWithEnforcer();
      persistAndRefresh();
      crcAiStatus = {
        msg: `Filled (${model}): ${db.coercionCalc.sceneName}${notes ? ` — ${notes}` : ''}`,
        kind: 'ok'
      };
    } catch (err) {
      crcAiStatus = { msg: `AI Autofill failed: ${err?.message || err}`, kind: 'err' };
    } finally {
      crcAiBusy = false;
      syncCrcAiUi();
    }
  });
}
