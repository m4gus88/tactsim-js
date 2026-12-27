import {
  INTERR_APPROACH_PRESETS,
  INTERR_SUBJECT_PROFILES,
  INTERR_EVIDENCE_TIERS,
  INTERR_SCENARIO_PRESETS,
  normalizeInterrogationState,
  evaluateInterrogationScenario
} from '../interrogation.js';

let intSelectsPopulated = false;

function fillSelectFromMap(id, mapObj, extras = []) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  extras.forEach((ex) => el.add(new Option(ex.label, ex.value)));
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureInterrSelectsPopulated() {
  if (intSelectsPopulated) return;
  if (!document.getElementById('int-preset')) return;
  fillSelectFromMap('int-preset', INTERR_SCENARIO_PRESETS, [{ value: 'custom', label: 'Custom Interrogation Session' }]);
  fillSelectFromMap('int-approach', INTERR_APPROACH_PRESETS);
  fillSelectFromMap('int-subject', INTERR_SUBJECT_PROFILES);
  fillSelectFromMap('int-evidence', INTERR_EVIDENCE_TIERS);
  intSelectsPopulated = true;
}

export function readInterrogationModalInputs(prevState = null, { presetChanged = false } = {}) {
  const base = normalizeInterrogationState(prevState);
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
    const pKey = valStr('int-preset', 'custom');
    const p = INTERR_SCENARIO_PRESETS[pKey];
    if (p) {
      return normalizeInterrogationState(Object.assign({}, base, {
        preset: p.key,
        sceneName: p.sceneName,
        notes: p.notes || '',
        approach: p.approach,
        subject: p.subject,
        evidence: p.evidence,
        interpreterBarrier: p.interpreterBarrier,
        subjectWounded: p.subjectWounded,
        timeUrgent: p.timeUrgent,
        resistancePct: 100,
        sessionsCount: 0,
        hoursSpent: 0,
        status: 'active',
        lastRollOutcome: null
      }));
    }
  }

  return normalizeInterrogationState(Object.assign({}, base, {
    preset: 'custom',
    sceneName: valStr('int-name', base.sceneName),
    approach: valStr('int-approach', base.approach),
    subject: valStr('int-subject', base.subject),
    evidence: valStr('int-evidence', base.evidence),
    interpreterBarrier: valChk('int-interp', base.interpreterBarrier),
    subjectWounded: valChk('int-wounded', base.subjectWounded),
    subjectSoiledDeprived: valChk('int-soiled', base.subjectSoiledDeprived),
    timeUrgent: valChk('int-urgent', base.timeUrgent),
    interrogatorSkill: valNum('int-skill', base.interrogatorSkill)
  }));
}

export function renderInterrogationModal(rawState, operatorName = null) {
  ensureInterrSelectsPopulated();
  const ev = evaluateInterrogationScenario(rawState);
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

  setVal('int-preset', INTERR_SCENARIO_PRESETS[st.preset] ? st.preset : 'custom');
  setVal('int-name', st.sceneName);
  setVal('int-approach', st.approach);
  setVal('int-subject', st.subject);
  setVal('int-evidence', st.evidence);
  setChk('int-interp', st.interpreterBarrier);
  setChk('int-wounded', st.subjectWounded);
  setChk('int-soiled', st.subjectSoiledDeprived);
  setChk('int-urgent', st.timeUrgent);
  setVal('int-skill', st.interrogatorSkill);

  const badge = document.getElementById('int-verdict-badge');
  if (badge) {
    badge.textContent = ev.verdictLabel;
    badge.classList.remove('good', 'warn', 'bad');
    const isBad = st.status === 'false_confession' || ev.falseConfessionRiskPct >= 55 || ev.breakTalkPct < 28;
    const isGood = st.status === 'verified_intel' || (ev.netActionablePct >= 62 && ev.falseConfessionRiskPct < 40);
    badge.classList.add(isBad ? 'bad' : isGood ? 'good' : 'warn');
  }

  const statTag = st.status === 'verified_intel'
    ? 'VERIFIED INTEL SECURED'
    : st.status === 'false_confession'
      ? 'FALSE CONFESSION TRAP!'
      : `Resistance: ${st.resistancePct}%`;
  setText('int-prog-label', `${st.sceneName} • ${statTag} • ${st.hoursSpent.toFixed(1)}h (${st.sessionsCount} rounds)`);
  const fillEl = document.getElementById('int-prog-fill');
  if (fillEl) fillEl.style.width = `${st.resistancePct}%`;

  const opTxt = operatorName ? `Interrogator: ${operatorName} • ` : '';
  setText('int-status-flags', `${opTxt}${INTERR_SUBJECT_PROFILES[st.subject].label.split(' (')[0]}`);
  setText('int-note', st.notes || INTERR_APPROACH_PRESETS[st.approach].label);

  setText('int-out-break', `Talk / Break Odds: ${ev.breakTalkPct}%`);
  setText('int-out-truth', `Intel Truthfulness (If Broken): ${ev.trueIntelPct}% Verified True`);
  setText('int-out-warn', ev.warningNote);

  setText('int-out-false', `False Confession / Lies Risk: ${ev.falseConfessionRiskPct}%`);
  setText('int-out-net', `Combined True Actionable Intel Odds: ${ev.netActionablePct}%`);
  setText('int-out-pace', `Session Time: ~${INTERR_APPROACH_PRESETS[st.approach].hoursPerSession}h • Evidence: ${INTERR_EVIDENCE_TIERS[st.evidence].label.split(' (')[0]}`);

  if (st.status === 'verified_intel') {
    setText('int-out-state', `EXTRACTED: True Actionable Intelligence`);
  } else if (st.status === 'false_confession') {
    setText('int-out-state', `DISTORTED: Bogus False Confession Spilled!`);
  } else {
    setText('int-out-state', `Resistance: ${st.resistancePct}% Remaining`);
  }

  const rollBtn = document.getElementById('btn-int-roll');
  if (rollBtn) rollBtn.disabled = st.status !== 'active';

  setText(
    'int-out-roll-result',
    st.lastRollOutcome?.summary || `Roll Break <= ${ev.breakTalkPct}% & Truth <= ${ev.trueIntelPct}% for genuine verified intel.`
  );
}

export function renderInterrogationAiState({ hasKey = false, model = 'gemini-2.5-flash', statusMsg = '', statusKind = '', busy = false } = {}) {
  const badge = document.getElementById('int-ai-key-status');
  const statusEl = document.getElementById('int-ai-status');
  const fillBtn = document.getElementById('btn-int-ai-fill');

  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'Gemini'})` : 'API Key Needed';
    badge.classList.toggle('ready', hasKey);
  }
  if (fillBtn) {
    fillBtn.disabled = busy;
    fillBtn.textContent = busy ? 'Analyzing…' : 'Autofill Session';
  }
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.remove('ok', 'err', 'busy');
    if (statusKind) statusEl.classList.add(statusKind);
  }
}
