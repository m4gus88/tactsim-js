import {
  COERCION_POSTURES,
  COERCION_MORALE_TIERS,
  COERCION_COMPLIANCE_COSTS,
  COERCION_ESCAPE_ROUTES,
  COERCION_PRESENCE_PRESETS,
  COERCION_SCENARIO_PRESETS,
  normalizeCoercionState,
  evaluateCoercionScenario
} from '../coercion.js';

let crcSelectsPopulated = false;

function fillSelectFromMap(id, mapObj, extras = []) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  extras.forEach((ex) => el.add(new Option(ex.label, ex.value)));
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureCoercionSelectsPopulated() {
  if (crcSelectsPopulated) return;
  if (!document.getElementById('crc-preset')) return;
  fillSelectFromMap('crc-preset', COERCION_SCENARIO_PRESETS, [{ value: 'custom', label: 'Custom Standoff / Surrender' }]);
  fillSelectFromMap('crc-posture', COERCION_POSTURES);
  fillSelectFromMap('crc-morale', COERCION_MORALE_TIERS);
  fillSelectFromMap('crc-cost', COERCION_COMPLIANCE_COSTS);
  fillSelectFromMap('crc-escape', COERCION_ESCAPE_ROUTES);
  fillSelectFromMap('crc-presence', COERCION_PRESENCE_PRESETS);
  crcSelectsPopulated = true;
}

export function readCoercionModalInputs(prevState = null, { presetChanged = false } = {}) {
  const base = normalizeCoercionState(prevState);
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
    const pKey = valStr('crc-preset', 'custom');
    const p = COERCION_SCENARIO_PRESETS[pKey];
    if (p) {
      return normalizeCoercionState(Object.assign({}, base, {
        preset: p.key,
        sceneName: p.sceneName,
        notes: p.notes || '',
        posture: p.posture,
        morale: p.morale,
        complianceCost: p.complianceCost,
        escapeRoute: p.escapeRoute,
        ourCount: p.ourCount,
        theirCount: p.theirCount,
        distanceM: p.distanceM,
        demonstratedShot: p.demonstratedShot,
        targetWoundedShock: p.targetWoundedShock,
        targetArmed: p.targetArmed,
        lastRollOutcome: null
      }));
    }
  }

  return normalizeCoercionState(Object.assign({}, base, {
    preset: 'custom',
    sceneName: valStr('crc-name', base.sceneName),
    posture: valStr('crc-posture', base.posture),
    morale: valStr('crc-morale', base.morale),
    complianceCost: valStr('crc-cost', base.complianceCost),
    escapeRoute: valStr('crc-escape', base.escapeRoute),
    ourCount: valNum('crc-our-cnt', base.ourCount),
    theirCount: valNum('crc-their-cnt', base.theirCount),
    distanceM: valNum('crc-dist', base.distanceM),
    demonstratedShot: valChk('crc-demo-shot', base.demonstratedShot),
    targetWoundedShock: valChk('crc-target-wound', base.targetWoundedShock),
    targetArmed: valChk('crc-target-armed', base.targetArmed),
    enforcerSkill: valNum('crc-skill', base.enforcerSkill),
    enforcerStrength: valNum('crc-strength', base.enforcerStrength),
    aggressorPresence: valStr('crc-presence', base.aggressorPresence)
  }));
}

export function renderCoercionModal(rawState, operatorName = null) {
  ensureCoercionSelectsPopulated();
  const ev = evaluateCoercionScenario(rawState);
  const st = ev.state;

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

  setVal('crc-preset', COERCION_SCENARIO_PRESETS[st.preset] ? st.preset : 'custom');
  setVal('crc-name', st.sceneName);
  setVal('crc-posture', st.posture);
  setVal('crc-morale', st.morale);
  setVal('crc-cost', st.complianceCost);
  setVal('crc-escape', st.escapeRoute);
  setVal('crc-our-cnt', st.ourCount);
  setVal('crc-their-cnt', st.theirCount);
  setVal('crc-dist', st.distanceM);
  setChk('crc-demo-shot', st.demonstratedShot);
  setChk('crc-target-wound', st.targetWoundedShock);
  setChk('crc-target-armed', st.targetArmed);
  setVal('crc-skill', st.enforcerSkill);
  setVal('crc-strength', st.enforcerStrength);
  setVal('crc-presence', st.aggressorPresence);

  const badge = document.getElementById('crc-verdict-badge');
  if (badge) {
    badge.textContent = ev.verdictLabel;
    badge.classList.remove('good', 'warn', 'bad');
    badge.classList.add(ev.fightBackPct >= 48 ? 'bad' : ev.complyPct >= 72 ? 'good' : 'warn');
  }

  setText('crc-prog-label', `${st.sceneName} • Threat Credibility: ${ev.threatCredibilityPct}%`);
  const fillEl = document.getElementById('crc-prog-fill');
  if (fillEl) fillEl.style.width = `${ev.complyPct}%`;

  const opTxt = operatorName ? `Enforcer: ${operatorName} • ` : '';
  setText('crc-status-flags', `${opTxt}${st.ourCount}v${st.theirCount} @ ${st.distanceM}m`);
  setText('crc-note', st.notes || COERCION_POSTURES[st.posture].label);

  setText('crc-out-pct', `Comply / Surrender: ${ev.complyPct}%`);
  setText('crc-out-cred', `Perceived Threat Credibility: ${ev.threatCredibilityPct}% • Cost: ${COERCION_COMPLIANCE_COSTS[st.complianceCost].label.split(' (')[0]}`);
  setText('crc-out-warn', ev.warningNote);

  setText('crc-out-fight', `Shootout / Counter-Attack Backfire: ${ev.fightBackPct}%`);
  setText('crc-out-flight', `Panic Flight / Bolt Rate: ${ev.flightPct}% (${COERCION_ESCAPE_ROUTES[st.escapeRoute].label.split(' (')[0]})`);
  const ratioSign = ev.ratioMod >= 0 ? '+' : '';
  setText('crc-out-ratio', `Force Ratio Mod (${st.ourCount}:${st.theirCount}): ${ratioSign}${ev.ratioMod}%`);

  setText('crc-out-bands', `1–${ev.complyPct}: Yield • ${ev.complyPct + 1}–${ev.complyPct + ev.flightPct}: Flee • ${ev.complyPct + ev.flightPct + 1}–100: Shootout`);
  setText(
    'crc-out-roll-result',
    st.lastRollOutcome?.summary || `Roll <= ${ev.complyPct}% for immediate surrender without shots fired.`
  );
}

export function renderCoercionAiState({ hasKey = false, model = 'gemini-2.5-flash', statusMsg = '', statusKind = '', busy = false } = {}) {
  const badge = document.getElementById('crc-ai-key-status');
  const statusEl = document.getElementById('crc-ai-status');
  const fillBtn = document.getElementById('btn-crc-ai-fill');

  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'Gemini'})` : 'API Key Needed';
    badge.classList.toggle('ready', hasKey);
  }
  if (fillBtn) {
    fillBtn.disabled = busy;
    fillBtn.textContent = busy ? 'Analyzing…' : 'Autofill Standoff';
  }
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.remove('ok', 'err', 'busy');
    if (statusKind) statusEl.classList.add(statusKind);
  }
}
