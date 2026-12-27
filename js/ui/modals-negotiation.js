import {
  NEG_DIRECTIONS,
  NEG_BATNA_TIERS,
  NEG_URGENCY_PRESETS,
  NEG_TRUST_PRESETS,
  NEG_TACTIC_PRESETS,
  NEG_PRESENTATION_PRESETS,
  NEG_SCENARIO_PRESETS,
  normalizeNegotiationState,
  evaluateNegotiationScenario
} from '../negotiation.js';

let negSelectsPopulated = false;

function fillSelectFromMap(id, mapObj, extras = []) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  extras.forEach((ex) => el.add(new Option(ex.label, ex.value)));
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureNegSelectsPopulated() {
  if (negSelectsPopulated) return;
  if (!document.getElementById('neg-preset')) return;
  fillSelectFromMap('neg-preset', NEG_SCENARIO_PRESETS, [{ value: 'custom', label: 'Custom Negotiation / Parley' }]);
  fillSelectFromMap('neg-direction', NEG_DIRECTIONS);
  fillSelectFromMap('neg-our-batna', NEG_BATNA_TIERS);
  fillSelectFromMap('neg-their-batna', NEG_BATNA_TIERS);
  fillSelectFromMap('neg-urgency', NEG_URGENCY_PRESETS);
  fillSelectFromMap('neg-trust', NEG_TRUST_PRESETS);
  fillSelectFromMap('neg-tactic', NEG_TACTIC_PRESETS);
  fillSelectFromMap('neg-presentation', NEG_PRESENTATION_PRESETS);
  negSelectsPopulated = true;
}

export function readNegotiationModalInputs(prevState = null, { presetChanged = false } = {}) {
  const base = normalizeNegotiationState(prevState);
  const valStr = (id, fb) => {
    const el = document.getElementById(id);
    return el && el.value !== '' ? el.value : fb;
  };
  const valNum = (id, fb) => {
    const v = parseFloat(document.getElementById(id)?.value);
    return Number.isFinite(v) ? v : fb;
  };
  const valChk = (id, fb) => {
    const el = document.getElementById(id);
    return el ? Boolean(el.checked) : fb;
  };

  if (presetChanged) {
    const pKey = valStr('neg-preset', 'custom');
    const p = NEG_SCENARIO_PRESETS[pKey];
    if (p) {
      return normalizeNegotiationState(Object.assign({}, base, {
        preset: p.key,
        sceneName: p.sceneName,
        notes: p.notes || '',
        stakeUnit: p.stakeUnit,
        direction: p.direction,
        ourOpening: p.ourOpening,
        ourWalkLimit: p.ourWalkLimit,
        theirOpening: p.theirOpening,
        theirWalkLimit: p.theirWalkLimit,
        sweetenerValue: p.sweetenerValue,
        ourBatna: p.ourBatna,
        theirBatna: p.theirBatna,
        urgency: p.urgency,
        trust: p.trust,
        tactic: p.tactic,
        ourCurrentOffer: p.ourOpening,
        theirCurrentOffer: p.theirOpening,
        patiencePct: 100,
        roundsCount: 0,
        status: 'active',
        agreedValue: null,
        lastRollOutcome: null
      }));
    }
  }

  return normalizeNegotiationState(Object.assign({}, base, {
    preset: 'custom',
    sceneName: valStr('neg-name', base.sceneName),
    direction: valStr('neg-direction', base.direction),
    stakeUnit: valStr('neg-unit', base.stakeUnit),
    sweetenerValue: valNum('neg-sweetener', base.sweetenerValue),
    ourOpening: valNum('neg-our-open', base.ourOpening),
    ourWalkLimit: valNum('neg-our-walk', base.ourWalkLimit),
    theirOpening: valNum('neg-their-open', base.theirOpening),
    theirWalkLimit: valNum('neg-their-walk', base.theirWalkLimit),
    ourBatna: valStr('neg-our-batna', base.ourBatna),
    theirBatna: valStr('neg-their-batna', base.theirBatna),
    urgency: valStr('neg-urgency', base.urgency),
    trust: valStr('neg-trust', base.trust),
    tactic: valStr('neg-tactic', base.tactic),
    negotiatorSkill: valNum('neg-skill', base.negotiatorSkill),
    presentation: valStr('neg-presentation', base.presentation),
    ourCurrentOffer: valNum('neg-our-curr', base.ourCurrentOffer),
    theirCurrentOffer: valNum('neg-their-curr', base.theirCurrentOffer),
    visiblyImpaired: valChk('neg-impaired', base.visiblyImpaired)
  }));
}

export function renderNegotiationModal(rawState, operatorName = null) {
  ensureNegSelectsPopulated();
  const ev = evaluateNegotiationScenario(rawState);
  const st = ev.state;
  const u = st.stakeUnit || '$';

  const setVal = (id, v) => {
    const el = document.getElementById(id);
    if (el && document.activeElement !== el) el.value = String(v ?? '');
  };
  const setChk = (id, b) => {
    const el = document.getElementById(id);
    if (el) el.checked = Boolean(b);
  };
  const setText = (id, t) => {
    const el = document.getElementById(id);
    if (el) el.textContent = t;
  };

  setVal('neg-preset', NEG_SCENARIO_PRESETS[st.preset] ? st.preset : 'custom');
  setVal('neg-name', st.sceneName);
  setVal('neg-direction', st.direction);
  setVal('neg-unit', st.stakeUnit);
  setVal('neg-sweetener', st.sweetenerValue);
  setVal('neg-our-open', st.ourOpening);
  setVal('neg-our-walk', st.ourWalkLimit);
  setVal('neg-their-open', st.theirOpening);
  setVal('neg-their-walk', st.theirWalkLimit);
  setVal('neg-our-batna', st.ourBatna);
  setVal('neg-their-batna', st.theirBatna);
  setVal('neg-urgency', st.urgency);
  setVal('neg-trust', st.trust);
  setVal('neg-tactic', st.tactic);
  setVal('neg-skill', st.negotiatorSkill);
  setVal('neg-presentation', st.presentation);
  setVal('neg-our-curr', st.ourCurrentOffer);
  setVal('neg-their-curr', st.theirCurrentOffer);
  setChk('neg-impaired', st.visiblyImpaired);

  const badge = document.getElementById('neg-verdict-badge');
  if (badge) {
    badge.textContent = ev.verdictLabel;
    badge.classList.remove('good', 'warn', 'bad');
    const isBad = st.status === 'walked' || !ev.hasZopa || ev.walkAwayRiskPct >= 52 || st.patiencePct <= 30;
    const isGood = st.status === 'agreed' || (ev.hasZopa && ev.roundSuccessPct >= 72);
    badge.classList.add(isBad ? 'bad' : isGood ? 'good' : 'warn');
  }

  const statTag = st.status === 'agreed'
    ? `DEAL @ ${st.agreedValue} ${u}`
    : st.status === 'walked'
      ? 'WALKED AWAY'
      : `Patience: ${st.patiencePct}%`;
  setText('neg-prog-label', `${st.sceneName} • ${statTag} • Round ${st.roundsCount}`);
  const fillEl = document.getElementById('neg-prog-fill');
  if (fillEl) fillEl.style.width = `${st.patiencePct}%`;

  const opTxt = operatorName ? `Negotiator: ${operatorName} • ` : '';
  setText('neg-status-flags', `${opTxt}${NEG_TACTIC_PRESETS[st.tactic].label.split(' (')[0]}`);
  setText('neg-note', st.notes || NEG_DIRECTIONS[st.direction].label);

  setText(
    'neg-out-zopa',
    ev.hasZopa
      ? `Positive ZOPA: [${ev.zopaLow} .. ${ev.zopaHigh}] ${u} (${ev.zopaSpan} Surplus)`
      : `NEGATIVE ZOPA: -${Math.abs(ev.zopaSpan)} ${u} Impasse Gap`
  );
  setText(
    'neg-out-eq',
    ev.hasZopa
      ? `Equilibrium Prediction: ~${ev.estEquilibrium} ${u}${ev.activeSweetener > 0 ? ` (w/ ${ev.activeSweetener} Bundle)` : ''}`
      : `No ZOPA Overlap: Price haggling stalls unless sweetener bridges gap.`
  );
  setText('neg-out-strat', ev.strategicNote);

  const levSign = ev.netLeverageMod >= 0 ? '+' : '';
  setText('neg-out-pct', `Round Gain Odds: ${ev.roundSuccessPct}% (Net Leverage ${levSign}${ev.netLeverageMod}%)`);
  setText('neg-out-walk', `Walk-Away Snap Risk: ${ev.walkAwayRiskPct}% • Remaining Patience: ${st.patiencePct}%`);
  setText('neg-out-gap', `Live Spread: ${ev.liveGap} ${u} gap between tables`);

  if (st.status === 'agreed') {
    const surTxt = ev.surplusCapturedPct !== null ? ` (${ev.surplusCapturedPct}% ZOPA surplus)` : '';
    setText('neg-out-offers', `CLOSED @ ${st.agreedValue} ${u}${surTxt}`);
  } else if (st.status === 'walked') {
    setText('neg-out-offers', `COLLAPSED — Counterpart Left Table`);
  } else {
    setText('neg-out-offers', `Us: ${st.ourCurrentOffer} ${u} vs. Them: ${st.theirCurrentOffer} ${u}`);
  }

  const acceptBtn = document.getElementById('btn-neg-accept');
  if (acceptBtn) acceptBtn.disabled = st.status !== 'active';
  const rollBtn = document.getElementById('btn-neg-roll');
  if (rollBtn) rollBtn.disabled = st.status !== 'active';

  setText(
    'neg-out-roll-result',
    st.lastRollOutcome?.summary || `Roll <= ${ev.roundSuccessPct}% to win concession toward ${ev.effTheirLimit} ${u}, or Accept their live ask.`
  );
}

export function renderNegotiationAiState({ hasKey = false, model = 'gemini-2.5-flash', statusMsg = '', statusKind = '', busy = false } = {}) {
  const badge = document.getElementById('neg-ai-key-status');
  const statusEl = document.getElementById('neg-ai-status');
  const fillBtn = document.getElementById('btn-neg-ai-fill');

  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'Gemini'})` : 'API Key Needed';
    badge.classList.toggle('ready', hasKey);
  }
  if (fillBtn) {
    fillBtn.disabled = busy;
    fillBtn.textContent = busy ? 'Analyzing…' : 'Autofill Deal';
  }
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.remove('ok', 'err', 'busy');
    if (statusKind) statusEl.classList.add(statusKind);
  }
}
