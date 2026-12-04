import {
  FORENSIC_ACTIVITY_MODES,
  FORENSIC_SCENARIO_PRESETS,
  FORENSIC_WOUND_PRESETS,
  FORENSIC_GSR_PRESETS,
  FORENSIC_BRASS_PRESETS,
  FORENSIC_SPATTER_PRESETS,
  FORENSIC_CLOTHING_PRESETS,
  FORENSIC_KIT_PRESETS,
  FORENSIC_LIGHT_PRESETS,
  FORENSIC_CONTAM_PRESETS,
  normalizeForensicsState,
  evaluateForensicsScenario
} from '../forensics.js';

let forSelectsPopulated = false;

function fillSelectFromMap(id, mapObj, extras = []) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  extras.forEach((ex) => el.add(new Option(ex.label, ex.value)));
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureForensicsSelectsPopulated() {
  if (forSelectsPopulated) return;
  if (!document.getElementById('for-mode')) return;
  fillSelectFromMap('for-mode', FORENSIC_ACTIVITY_MODES);
  fillSelectFromMap('for-preset', FORENSIC_SCENARIO_PRESETS, [{ value: 'custom', label: 'Custom Crime Scene' }]);
  fillSelectFromMap('for-wound', FORENSIC_WOUND_PRESETS);
  fillSelectFromMap('for-gsr', FORENSIC_GSR_PRESETS);
  fillSelectFromMap('for-brass', FORENSIC_BRASS_PRESETS);
  fillSelectFromMap('for-spatter', FORENSIC_SPATTER_PRESETS);
  fillSelectFromMap('for-cloth', FORENSIC_CLOTHING_PRESETS);
  fillSelectFromMap('for-kit', FORENSIC_KIT_PRESETS);
  fillSelectFromMap('for-light', FORENSIC_LIGHT_PRESETS);
  fillSelectFromMap('for-contam', FORENSIC_CONTAM_PRESETS);
  forSelectsPopulated = true;
}

export function readForensicsModalInputs(prevState = null, { presetChanged = false } = {}) {
  const base = normalizeForensicsState(prevState);
  const valStr = (id, fb) => {
    const el = document.getElementById(id);
    return el && el.value !== '' ? el.value : fb;
  };
  const valNum = (id, fb) => {
    const v = parseFloat(document.getElementById(id)?.value);
    return Number.isFinite(v) ? v : fb;
  };

  if (presetChanged) {
    const pKey = valStr('for-preset', 'custom');
    const p = FORENSIC_SCENARIO_PRESETS[pKey];
    if (p) {
      return normalizeForensicsState(Object.assign({}, base, {
        preset: p.key,
        sceneName: p.sceneName,
        notes: p.notes || '',
        mode: p.mode,
        woundClass: p.woundClass,
        gsrStipple: p.gsrStipple,
        brassPattern: p.brassPattern,
        spatterType: p.spatterType,
        impactAngleDeg: p.impactAngleDeg,
        bulletCaliberMm: p.bulletCaliberMm,
        actualHoursDead: p.actualHoursDead,
        envTempC: p.envTempC,
        envWindMs: p.envWindMs,
        bodyClothing: p.bodyClothing,
        sceneContam: p.sceneContam,
        culpritDeceptionSkill: p.culpritDeceptionSkill,
        lastRollOutcome: null
      }));
    }
  }

  return normalizeForensicsState(Object.assign({}, base, {
    preset: 'custom',
    mode: valStr('for-mode', base.mode),
    sceneName: valStr('for-name', base.sceneName),
    woundClass: valStr('for-wound', base.woundClass),
    bulletCaliberMm: valNum('for-caliber', base.bulletCaliberMm),
    gsrStipple: valStr('for-gsr', base.gsrStipple),
    brassPattern: valStr('for-brass', base.brassPattern),
    spatterType: valStr('for-spatter', base.spatterType),
    impactAngleDeg: valNum('for-angle', base.impactAngleDeg),
    actualHoursDead: valNum('for-hours', base.actualHoursDead),
    envTempC: valNum('for-temp', base.envTempC),
    envWindMs: valNum('for-wind', base.envWindMs),
    bodyClothing: valStr('for-cloth', base.bodyClothing),
    investigatorSkill: valNum('for-skill', base.investigatorSkill),
    kitTier: valStr('for-kit', base.kitTier),
    lightCondition: valStr('for-light', base.lightCondition),
    availableMinutes: valNum('for-minutes', base.availableMinutes),
    sceneContam: valStr('for-contam', base.sceneContam),
    culpritDeceptionSkill: valNum('for-decep', base.culpritDeceptionSkill)
  }));
}

export function renderForensicsModal(rawState, operatorName = null) {
  ensureForensicsSelectsPopulated();
  const ev = evaluateForensicsScenario(rawState);
  const st = ev.state;

  const setVal = (id, v) => {
    const el = document.getElementById(id);
    if (el && document.activeElement !== el) el.value = String(v ?? '');
  };
  const setText = (id, t) => {
    const el = document.getElementById(id);
    if (el) el.textContent = t;
  };

  setVal('for-mode', st.mode);
  setVal('for-preset', FORENSIC_SCENARIO_PRESETS[st.preset] ? st.preset : 'custom');
  setVal('for-name', st.sceneName);
  setVal('for-wound', st.woundClass);
  setVal('for-caliber', st.bulletCaliberMm);
  setVal('for-gsr', st.gsrStipple);
  setVal('for-brass', st.brassPattern);
  setVal('for-spatter', st.spatterType);
  setVal('for-angle', st.impactAngleDeg);
  setVal('for-hours', st.actualHoursDead);
  setVal('for-temp', st.envTempC);
  setVal('for-wind', st.envWindMs);
  setVal('for-cloth', st.bodyClothing);
  setVal('for-skill', st.investigatorSkill);
  setVal('for-kit', st.kitTier);
  setVal('for-light', st.lightCondition);
  setVal('for-minutes', st.availableMinutes);
  setVal('for-contam', st.sceneContam);
  setVal('for-decep', st.culpritDeceptionSkill);

  const badge = document.getElementById('for-verdict-badge');
  if (badge) {
    badge.textContent = ev.verdictLabel;
    badge.classList.remove('good', 'warn', 'bad');
    badge.classList.add(ev.findEvidencePct >= 70 ? 'good' : ev.findEvidencePct >= 45 ? 'warn' : 'bad');
  }

  setText('for-prog-label', `${st.sceneName} • Scene Integrity ${ev.sceneIntegrityPct}% • ${st.phasesCompleted} exams completed`);
  const fillEl = document.getElementById('for-prog-fill');
  if (fillEl) fillEl.style.width = `${ev.sceneIntegrityPct}%`;

  const opTxt = operatorName ? `Investigator: ${operatorName} • ` : '';
  setText('for-status-flags', `${opTxt}Eff. Skill ${ev.effSkill}`);
  setText('for-scene-note', st.notes || FORENSIC_WOUND_PRESETS[st.woundClass].label);

  setText('for-out-pct', `Evidence ${ev.findEvidencePct}% • Full Chain ${ev.reconstructPct}%`);
  setText('for-out-ballistic', `Signature: ${ev.ballisticSignature}`);
  setText('for-out-gsr-brass', `${ev.gsrSummary} • ${ev.brassCue}`);

  setText('for-out-pmi', ev.pmiWindowText);
  setText('for-out-spatter', `${ev.trajectoryHint}`);
  setText('for-out-rigor', `Rigor: ${ev.pmi.rigorStage} • Livor: ${ev.pmi.livorStage}`);

  setText('for-out-time', `Est. Exam Time: ~${ev.timeNeededMin} min (Avail ${st.availableMinutes} min)`);
  setText(
    'for-out-roll-result',
    st.lastRollOutcome?.summary || `Roll <= ${ev.findEvidencePct}% to recover physical clues; <= ${ev.reconstructPct}% for full shooter/PMI reconstruction.`
  );
}

export function renderForensicsAiState({ hasKey = false, model = 'gemini-2.5-flash', statusMsg = '', statusKind = '', busy = false } = {}) {
  const badge = document.getElementById('for-ai-key-status');
  const statusEl = document.getElementById('for-ai-status');
  const fillBtn = document.getElementById('btn-for-ai-fill');

  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'Gemini'})` : 'API Key Needed';
    badge.classList.toggle('ready', hasKey);
  }
  if (fillBtn) {
    fillBtn.disabled = busy;
    fillBtn.textContent = busy ? 'Analyzing…' : 'Autofill Scene';
  }
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.remove('ok', 'err', 'busy');
    if (statusKind) statusEl.classList.add(statusKind);
  }
}
