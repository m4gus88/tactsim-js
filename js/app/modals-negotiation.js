import { computeEffectiveCapabilities } from '../medical.js';
import { getEffectiveNonCombatSkill } from '../character-gen.js';
import { deriveNegotiationPresentation } from '../appearance.js';
import {
  createDefaultNegotiationState,
  normalizeNegotiationState,
  applyNegotiationRound,
  acceptTheirCurrentOffer
} from '../negotiation.js';
import {
  readNegotiationModalInputs,
  renderNegotiationModal,
  renderNegotiationAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForNegotiation
} from '../ai-fill.js';
import { db, appHooks, persistAndRefresh } from './state.js';

let negAiBusy = false;
let negAiStatus = { msg: '', kind: '' };

function getActiveCombatant() {
  const selId = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
  return db.combatants.find((c) => c.id === selId) || db.combatants.at(0) || null;
}

function syncNegAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('neg-ai-key-input');
  const modIn = document.getElementById('neg-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderNegotiationAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: negAiStatus.msg,
    statusKind: negAiStatus.kind,
    busy: negAiBusy
  });
}

function renderWithNegotiator() {
  const op = getActiveCombatant();
  renderNegotiationModal(db.negotiationCalc, op?.name || null);
}

export function openNegotiationModal() {
  db.negotiationCalc = normalizeNegotiationState(db.negotiationCalc);
  renderWithNegotiator();
  syncNegAiUi();
  document.getElementById('negotiation-modal')?.classList.remove('hidden');
}

function closeNegotiationModal() {
  document.getElementById('negotiation-modal')?.classList.add('hidden');
}

export function bindNegotiationModalEvents() {
  appHooks.openNegotiationWithPrice = ({ dealName = 'Equipment Purchase', askingPrice = 100, unitLabel = '$' } = {}) => {
    const ask = Math.max(1, Number(askingPrice) || 100);
    const roundClean = (v) => (ask >= 100 ? Math.round(v) : Math.round(v * 100) / 100);
    const prev = normalizeNegotiationState(db.negotiationCalc);
    db.negotiationCalc = normalizeNegotiationState(Object.assign({}, prev, {
      preset: 'custom',
      dealName: String(dealName).slice(0, 80),
      direction: 'lower_better',
      unitLabel: String(unitLabel || '$').slice(0, 24),
      theirOpening: roundClean(ask),
      theirCurrentOffer: roundClean(ask),
      theirWalkLimit: roundClean(ask * 0.78),
      ourOpening: roundClean(ask * 0.70),
      ourCurrentOffer: roundClean(ask * 0.70),
      ourWalkLimit: roundClean(ask * 1.05),
      patiencePct: 100,
      roundsCount: 0,
      status: 'active',
      agreedValue: null,
      lastRollOutcome: null
    }));
    persistAndRefresh();
    openNegotiationModal();
  };

  document.getElementById('btn-open-negotiation')?.addEventListener('click', () => {
    document.getElementById('social-menu-dropdown')?.classList.add('hidden');
    openNegotiationModal();
  });

  document.getElementById('btn-close-negotiation')?.addEventListener('click', closeNegotiationModal);
  document.getElementById('btn-done-negotiation')?.addEventListener('click', closeNegotiationModal);

  const syncFromDom = (opts = {}) => {
    db.negotiationCalc = readNegotiationModalInputs(db.negotiationCalc, opts);
    renderWithNegotiator();
    persistAndRefresh();
  };

  document.getElementById('neg-preset')?.addEventListener('change', () => syncFromDom({ presetChanged: true }));

  [
    'neg-name', 'neg-direction', 'neg-unit', 'neg-sweetener', 'neg-our-open',
    'neg-our-walk', 'neg-their-open', 'neg-their-walk', 'neg-our-batna',
    'neg-their-batna', 'neg-urgency', 'neg-trust', 'neg-tactic', 'neg-skill', 'neg-presentation',
    'neg-our-curr', 'neg-their-curr', 'neg-impaired'
  ].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', () => syncFromDom());
  });

  document.getElementById('btn-neg-pull-negotiator')?.addEventListener('click', () => {
    const op = getActiveCombatant();
    if (!op) return;
    const eff = computeEffectiveCapabilities(op);
    const shock = op.medical?.shockPct ?? 0;
    const pain = op.medical?.painLevel ?? 0;
    const awakeH = op.medical?.survival?.awakeHours ?? 0;
    const impaired = shock >= 25 || pain >= 35 || awakeH >= 24 || (op.medical?.bloodLossMl ?? 0) >= 600;

    db.negotiationCalc = normalizeNegotiationState(Object.assign({}, db.negotiationCalc, {
      negotiatorSkill: getEffectiveNonCombatSkill(op, 'persuasion', db, 5),
      presentation: deriveNegotiationPresentation(op),
      visiblyImpaired: Boolean(impaired)
    }));
    renderWithNegotiator();
    persistAndRefresh();
  });

  document.getElementById('btn-neg-roll')?.addEventListener('click', () => {
    db.negotiationCalc = readNegotiationModalInputs(db.negotiationCalc);
    const d100Raw = document.getElementById('neg-d100-input')?.value;
    const rollVal = d100Raw !== '' ? Number(d100Raw) : null;
    const { state: nextSt } = applyNegotiationRound(db.negotiationCalc, rollVal);
    db.negotiationCalc = nextSt;
    renderWithNegotiator();
    persistAndRefresh();
  });

  document.getElementById('btn-neg-accept')?.addEventListener('click', () => {
    db.negotiationCalc = readNegotiationModalInputs(db.negotiationCalc);
    const { state: nextSt } = acceptTheirCurrentOffer(db.negotiationCalc);
    db.negotiationCalc = nextSt;
    renderWithNegotiator();
    persistAndRefresh();
  });

  document.getElementById('btn-neg-reset-round')?.addEventListener('click', () => {
    const st = normalizeNegotiationState(db.negotiationCalc);
    db.negotiationCalc = normalizeNegotiationState(Object.assign({}, st, {
      ourCurrentOffer: st.ourOpening,
      theirCurrentOffer: st.theirOpening,
      patiencePct: 100,
      roundsCount: 0,
      status: 'active',
      agreedValue: null,
      lastRollOutcome: null
    }));
    renderWithNegotiator();
    persistAndRefresh();
  });

  document.getElementById('btn-neg-reset-all')?.addEventListener('click', () => {
    db.negotiationCalc = createDefaultNegotiationState();
    negAiStatus = { msg: '', kind: '' };
    renderWithNegotiator();
    syncNegAiUi();
    persistAndRefresh();
  });

  document.getElementById('btn-neg-ai-settings')?.addEventListener('click', () => {
    document.getElementById('neg-ai-settings')?.classList.toggle('hidden');
    syncNegAiUi();
  });

  document.getElementById('btn-neg-ai-save-cfg')?.addEventListener('click', () => {
    const keyVal = document.getElementById('neg-ai-key-input')?.value || '';
    const modVal = document.getElementById('neg-ai-model-input')?.value || 'gemini-2.5-flash';
    saveAiConfig({ apiKey: keyVal, model: modVal });
    negAiStatus = { msg: 'Saved Gemini API settings locally.', kind: 'ok' };
    syncNegAiUi();
  });

  document.getElementById('btn-neg-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    negAiStatus = { msg: 'Cleared Gemini API key.', kind: 'ok' };
    syncNegAiUi();
  });

  document.getElementById('btn-neg-ai-fill')?.addEventListener('click', async () => {
    if (negAiBusy) return;
    const query = document.getElementById('neg-ai-query')?.value?.trim() || '';
    if (!query) {
      negAiStatus = { msg: 'Enter a negotiation or trade scenario description first.', kind: 'err' };
      syncNegAiUi();
      return;
    }
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('neg-ai-settings')?.classList.remove('hidden');
      negAiStatus = { msg: 'Paste a Gemini API key in API Settings first.', kind: 'err' };
      syncNegAiUi();
      return;
    }

    negAiBusy = true;
    negAiStatus = { msg: `Autofilling deal via ${cfg.model}…`, kind: 'busy' };
    syncNegAiUi();

    try {
      const { neg, notes, model } = await queryGeminiForNegotiation({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const prev = readNegotiationModalInputs(db.negotiationCalc);
      db.negotiationCalc = normalizeNegotiationState(Object.assign({}, prev, neg, {
        patiencePct: 100,
        roundsCount: 0,
        status: 'active',
        agreedValue: null,
        lastRollOutcome: null
      }));
      renderWithNegotiator();
      persistAndRefresh();
      negAiStatus = {
        msg: `Filled (${model}): ${db.negotiationCalc.sceneName}${notes ? ` — ${notes}` : ''}`,
        kind: 'ok'
      };
    } catch (err) {
      negAiStatus = { msg: `AI Autofill failed: ${err?.message || err}`, kind: 'err' };
    } finally {
      negAiBusy = false;
      syncNegAiUi();
    }
  });
}
