import {
  DECEP_SCRUTINY_TIERS,
  DECEP_PRETEXT_VECTORS,
  DECEP_PLAUSIBILITY_PRESETS,
  DECEP_PROP_PRESETS,
  DECEP_VERIFY_PRESETS,
  DECEP_PRESENTATION_PRESETS,
  DECEP_SCENARIO_PRESETS,
  normalizeDeceptionState,
  evaluateDeceptionScenario
} from '../deception.js';

let decSelectsPopulated = false;

function fillSelectFromMap(id, mapObj, extras = []) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  extras.forEach((ex) => el.add(new Option(ex.label, ex.value)));
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureDecSelectsPopulated() {
  if (decSelectsPopulated) return;
  if (!document.getElementById('dec-preset')) return;
  fillSelectFromMap('dec-preset', DECEP_SCENARIO_PRESETS, [{ value: 'custom', label: 'Custom Bluff / Cover Story' }]);
  fillSelectFromMap('dec-scrutiny', DECEP_SCRUTINY_TIERS);
  fillSelectFromMap('dec-pretext', DECEP_PRETEXT_VECTORS);
  fillSelectFromMap('dec-plausibility', DECEP_PLAUSIBILITY_PRESETS);
  fillSelectFromMap('dec-prop', DECEP_PROP_PRESETS);
  fillSelectFromMap('dec-verify', DECEP_VERIFY_PRESETS);
  fillSelectFromMap('dec-presentation', DECEP_PRESENTATION_PRESETS);
  decSelectsPopulated = true;
}

export function readDeceptionModalInputs(prevState = null, { presetChanged = false } = {}) {
  const base = normalizeDeceptionState(prevState);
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
    const pKey = valStr('dec-preset', 'custom');
    const p = DECEP_SCENARIO_PRESETS[pKey];
    if (p) {
      return normalizeDeceptionState(Object.assign({}, base, {
        preset: p.key,
        sceneName: p.sceneName,
        notes: p.notes || '',
        scrutiny: p.scrutiny,
        pretext: p.pretext,
        plausibility: p.plausibility,
        propQuality: p.propQuality,
        verifyChannel: p.verifyChannel,
        hasPhysicalTell: p.hasPhysicalTell,
        poorLightCover: p.poorLightCover,
        roundCount: 0,
        cogLoadPct: 0,
        coverIntegrityPct: 100,
        status: 'active',
        lastRollOutcome: null
      }));
    }
  }

  return normalizeDeceptionState(Object.assign({}, base, {
    preset: 'custom',
    sceneName: valStr('dec-name', base.sceneName),
    scrutiny: valStr('dec-scrutiny', base.scrutiny),
    pretext: valStr('dec-pretext', base.pretext),
    plausibility: valStr('dec-plausibility', base.plausibility),
    propQuality: valStr('dec-prop', base.propQuality),
    verifyChannel: valStr('dec-verify', base.verifyChannel),
    hasPhysicalTell: valChk('dec-phys-tell', base.hasPhysicalTell),
    poorLightCover: valChk('dec-poor-light', base.poorLightCover),
    presentation: valStr('dec-presentation', base.presentation),
    deceiverSkill: valNum('dec-skill', base.deceiverSkill),
    visiblyImpaired: valChk('dec-impaired', base.visiblyImpaired),
    sleepDeprived: valChk('dec-sleep-dep', base.sleepDeprived)
  }));
}

export function renderDeceptionModal(rawState, operatorName = null) {
  ensureDecSelectsPopulated();
  const ev = evaluateDeceptionScenario(rawState);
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

  setVal('dec-preset', DECEP_SCENARIO_PRESETS[st.preset] ? st.preset : 'custom');
  setVal('dec-name', st.sceneName);
  setVal('dec-scrutiny', st.scrutiny);
  setVal('dec-pretext', st.pretext);
  setVal('dec-plausibility', st.plausibility);
  setVal('dec-prop', st.propQuality);
  setVal('dec-verify', st.verifyChannel);
  setChk('dec-phys-tell', st.hasPhysicalTell);
  setChk('dec-poor-light', st.poorLightCover);
  setVal('dec-presentation', st.presentation);
  setVal('dec-skill', st.deceiverSkill);
  setChk('dec-impaired', st.visiblyImpaired);
  setChk('dec-sleep-dep', st.sleepDeprived);

  const badge = document.getElementById('dec-verdict-badge');
  if (badge) {
    badge.textContent = ev.verdictLabel;
    badge.classList.remove('good', 'warn', 'bad');
    const isBad = st.status === 'blown' || ev.forgedCaughtFlag || ev.passPct < 28;
    const isGood = st.status === 'sold' || (!ev.forgedCaughtFlag && ev.passPct >= 70);
    badge.classList.add(isBad ? 'bad' : isGood ? 'good' : 'warn');
  }

  const statTag = st.status === 'sold'
    ? 'SOLD / ACCEPTED'
    : st.status === 'blown'
      ? 'BLOWN COVER'
      : `Cover Integrity: ${st.coverIntegrityPct}%`;
  setText('dec-prog-label', `${st.sceneName} • ${statTag} • Probes: ${st.roundCount}`);
  const fillEl = document.getElementById('dec-prog-fill');
  if (fillEl) fillEl.style.width = `${st.coverIntegrityPct}%`;

  const opTxt = operatorName ? `Subject: ${operatorName} • ` : '';
  setText('dec-status-flags', `${opTxt}${DECEP_SCRUTINY_TIERS[st.scrutiny].label.split(' (')[0]}`);
  setText('dec-note', st.notes || DECEP_PRETEXT_VECTORS[st.pretext].label);

  setText('dec-out-pct', `Pass / Hold Odds: ${ev.passPct}% (${DECEP_PRETEXT_VECTORS[st.pretext].label.split(' (')[0]})`);
  setText('dec-out-flags', `Prop Check: ${ev.forgedCaughtFlag ? 'FORGED ID EXPOSED BY DB!' : DECEP_PROP_PRESETS[st.propQuality].label.split(' (')[0]}`);
  setText('dec-out-hazard', ev.hazardWarning);

  setText('dec-out-cog', `Cognitive Load: ${st.cogLoadPct}% (+${ev.nextProbeLoad}% next probe, -${ev.cogPenalty}% Memory Penalty)`);
  setText('dec-out-tell', `Visual Tells: ${st.hasPhysicalTell ? `-${ev.effTellPen}% (${st.poorLightCover ? 'Partially Masked by Darkness' : 'Exposed in Light'})` : 'Clean Appearance'}`);
  setText('dec-out-prop', `Verify Channel: ${DECEP_VERIFY_PRESETS[st.verifyChannel].label.split(' (')[0]}`);

  if (st.status === 'sold') {
    setText('dec-out-state', `COVER SOLD — Waved Through Cleanly`);
  } else if (st.status === 'blown') {
    setText('dec-out-state', `BLOWN COVER — Scrutiny Triggered Alarm`);
  } else {
    setText('dec-out-state', `Cover ${st.coverIntegrityPct}% • Cog Load ${st.cogLoadPct}%`);
  }

  const rollBtn = document.getElementById('btn-dec-roll');
  if (rollBtn) rollBtn.disabled = st.status !== 'active';

  setText(
    'dec-out-roll-result',
    st.lastRollOutcome?.summary || `Roll <= ${ev.passPct}% to sell cover story or deflect follow-up questioning.`
  );
}

export function renderDeceptionAiState({ hasKey = false, model = 'gemini-2.5-flash', statusMsg = '', statusKind = '', busy = false } = {}) {
  const badge = document.getElementById('dec-ai-key-status');
  const statusEl = document.getElementById('dec-ai-status');
  const fillBtn = document.getElementById('btn-dec-ai-fill');

  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'Gemini'})` : 'API Key Needed';
    badge.classList.toggle('ready', hasKey);
  }
  if (fillBtn) {
    fillBtn.disabled = busy;
    fillBtn.textContent = busy ? 'Analyzing…' : 'Autofill Pretext';
  }
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.remove('ok', 'err', 'busy');
    if (statusKind) statusEl.classList.add(statusKind);
  }
}
