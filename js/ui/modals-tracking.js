import {
  TRACKING_ACTIVITY_MODES,
  TRACKING_SCENARIO_PRESETS,
  TRACKING_SUBSTRATE_PRESETS,
  TRACKING_QUARRY_PRESETS,
  TRACKING_GAIT_PRESETS,
  TRACKING_PRECIP_PRESETS,
  TRACKING_DISTURBANCE_PRESETS,
  TRACKING_PACE_PRESETS,
  TRACKING_COUNTER_PRESETS,
  TRACKING_LIGHT_PRESETS,
  normalizeTrackingState,
  evaluateTrackingScenario
} from '../tracking.js';

let trkSelectsPopulated = false;

function fillSelectFromMap(id, mapObj, extras = []) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  extras.forEach((ex) => el.add(new Option(ex.label, ex.value)));
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureTrackingSelectsPopulated() {
  if (trkSelectsPopulated) return;
  if (!document.getElementById('trk-mode')) return;
  fillSelectFromMap('trk-mode', TRACKING_ACTIVITY_MODES);
  fillSelectFromMap('trk-preset', TRACKING_SCENARIO_PRESETS, [{ value: 'custom', label: 'Custom Trail Scenario' }]);
  fillSelectFromMap('trk-substrate', TRACKING_SUBSTRATE_PRESETS);
  fillSelectFromMap('trk-quarry-preset', TRACKING_QUARRY_PRESETS, [{ value: 'custom', label: 'Custom Combatant / Print' }]);
  fillSelectFromMap('trk-gait', TRACKING_GAIT_PRESETS);
  fillSelectFromMap('trk-precip', TRACKING_PRECIP_PRESETS);
  fillSelectFromMap('trk-disturb', TRACKING_DISTURBANCE_PRESETS);
  fillSelectFromMap('trk-pace', TRACKING_PACE_PRESETS);
  fillSelectFromMap('trk-light', TRACKING_LIGHT_PRESETS);
  fillSelectFromMap('trk-counter', TRACKING_COUNTER_PRESETS);
  trkSelectsPopulated = true;
}

export function readTrackingModalInputs(prevState = null, { presetChanged = false, quarryChanged = false } = {}) {
  const base = normalizeTrackingState(prevState);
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
    const pKey = valStr('trk-preset', 'custom');
    const p = TRACKING_SCENARIO_PRESETS[pKey];
    if (p) {
      return normalizeTrackingState(Object.assign({}, base, {
        preset: p.key,
        trailName: p.trailName,
        notes: p.notes || '',
        mode: p.mode,
        substrate: p.substrate,
        quarryPreset: p.quarryPreset,
        totalMassKg: p.totalMassKg,
        contactAreaM2: p.contactAreaM2,
        gait: p.gait,
        groupCount: p.groupCount,
        bleedRateMlSec: p.bleedRateMlSec,
        elapsedHours: p.elapsedHours,
        windSpeedMs: p.windSpeedMs,
        precip: p.precip,
        disturbance: p.disturbance,
        airTempC: p.airTempC,
        humidityPct: p.humidityPct,
        lightCondition: p.lightCondition,
        counterTracking: p.counterTracking,
        quarryStealthSkill: p.quarryStealthSkill,
        lastRollOutcome: null
      }));
    }
  }

  if (quarryChanged) {
    const qKey = valStr('trk-quarry-preset', 'custom');
    const q = TRACKING_QUARRY_PRESETS[qKey];
    if (q) {
      return normalizeTrackingState(Object.assign({}, base, {
        preset: 'custom',
        quarryPreset: q.key,
        totalMassKg: q.massKg,
        contactAreaM2: q.areaM2
      }));
    }
  }

  const typedMass = valNum('trk-mass', base.totalMassKg);
  const typedArea = valNum('trk-area', base.contactAreaM2);
  const qPres = TRACKING_QUARRY_PRESETS[base.quarryPreset];
  const quarryPresetNext = (qPres && Math.abs(typedMass - qPres.massKg) < 0.5 && Math.abs(typedArea - qPres.areaM2) < 0.0002)
    ? base.quarryPreset
    : 'custom';

  return normalizeTrackingState(Object.assign({}, base, {
    preset: 'custom',
    mode: valStr('trk-mode', base.mode),
    trailName: valStr('trk-name', base.trailName),
    substrate: valStr('trk-substrate', base.substrate),
    quarryPreset: quarryPresetNext,
    totalMassKg: typedMass,
    contactAreaM2: typedArea,
    gait: valStr('trk-gait', base.gait),
    groupCount: valNum('trk-group', base.groupCount),
    bleedRateMlSec: valNum('trk-bleed', base.bleedRateMlSec),
    elapsedHours: valNum('trk-hours', base.elapsedHours),
    windSpeedMs: valNum('trk-wind', base.windSpeedMs),
    precip: valStr('trk-precip', base.precip),
    disturbance: valStr('trk-disturb', base.disturbance),
    airTempC: valNum('trk-temp', base.airTempC),
    humidityPct: valNum('trk-hum', base.humidityPct),
    trackerSkill: valNum('trk-skill', base.trackerSkill),
    searchPace: valStr('trk-pace', base.searchPace),
    lightCondition: valStr('trk-light', base.lightCondition),
    counterTracking: valStr('trk-counter', base.counterTracking),
    quarryStealthSkill: valNum('trk-quarry-stealth', base.quarryStealthSkill),
    woundedTracker: valChk('trk-wounded', base.woundedTracker)
  }));
}

export function renderTrackingModal(rawState, operatorName = null) {
  ensureTrackingSelectsPopulated();
  const ev = evaluateTrackingScenario(rawState);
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

  setVal('trk-mode', st.mode);
  setVal('trk-preset', TRACKING_SCENARIO_PRESETS[st.preset] ? st.preset : 'custom');
  setVal('trk-name', st.trailName);
  setVal('trk-substrate', st.substrate);
  setVal('trk-quarry-preset', TRACKING_QUARRY_PRESETS[st.quarryPreset] ? st.quarryPreset : 'custom');
  setVal('trk-mass', st.totalMassKg);
  setVal('trk-area', st.contactAreaM2);
  setVal('trk-gait', st.gait);
  setVal('trk-group', st.groupCount);
  setVal('trk-bleed', st.bleedRateMlSec);
  setVal('trk-hours', st.elapsedHours);
  setVal('trk-wind', st.windSpeedMs);
  setVal('trk-precip', st.precip);
  setVal('trk-disturb', st.disturbance);
  setVal('trk-temp', st.airTempC);
  setVal('trk-hum', st.humidityPct);
  setVal('trk-skill', st.trackerSkill);
  setVal('trk-pace', st.searchPace);
  setVal('trk-light', st.lightCondition);
  setVal('trk-counter', st.counterTracking);
  setVal('trk-quarry-stealth', st.quarryStealthSkill);
  setChk('trk-wounded', st.woundedTracker);

  const badge = document.getElementById('trk-verdict-badge');
  if (badge) {
    badge.textContent = ev.verdictLabel;
    badge.classList.remove('good', 'warn', 'bad');
    badge.classList.add(ev.followPct >= 70 ? 'good' : ev.followPct >= 40 ? 'warn' : 'bad');
  }

  setText('trk-prog-label', `${st.trailName} • Sign ${ev.combinedSignPct}% Remaining • ${st.segmentsFollowed} segs (${st.distanceTrackedM} m tracked)`);
  const fillEl = document.getElementById('trk-prog-fill');
  if (fillEl) fillEl.style.width = `${ev.combinedSignPct}%`;

  const opTxt = operatorName ? `Tracker: ${operatorName} • ` : '';
  setText('trk-status-flags', `${opTxt}Eff. Skill ${ev.effSkill} • Speed ${ev.estSpeedKmh} km/h`);
  setText('trk-trail-note', st.notes || `${TRACKING_SUBSTRATE_PRESETS[st.substrate].label} — ${ev.groundPressureKpa} kPa bearing load.`);

  setText('trk-out-pct', `Hold ${ev.followPct}% • Full Read ${ev.forensicDetailPct}%`);
  setText('trk-out-pressure', `Ground Pressure: ${ev.groundPressureKpa} kPa vs ${ev.yieldKpa} kPa yield (${ev.depthMm > 0 ? `${ev.depthMm} mm depth` : 'Transfer Only'})`);
  setText('trk-out-decay', `Print Intact ${ev.remainingPrintPct}% • Blood Contrast ${ev.effectiveBloodPct}%${ev.counterPenalty > 0 ? ` • Counter Pen -${ev.counterPenalty}` : ''}`);

  setText('trk-out-age', `Age Window: ${ev.ageWindowText}`);
  setText('trk-out-bleed', `${ev.bloodLabel}${ev.clottingStage !== '—' ? ` • ${ev.clottingStage}` : ''}`);
  setText('trk-out-prognosis', ev.quarryPrognosis);

  setText('trk-out-inferred', `${ev.inferredMassTier} • Stride ~${ev.estStrideCm} cm`);
  setText(
    'trk-out-roll-result',
    st.lastRollOutcome?.summary || `Roll <= ${ev.followPct}% to advance next trail segment; <= ${ev.forensicDetailPct}% for count, gear & condition.`
  );
}

export function renderTrackingAiState({ hasKey = false, model = 'gemini-2.5-flash', statusMsg = '', statusKind = '', busy = false } = {}) {
  const badge = document.getElementById('trk-ai-key-status');
  const statusEl = document.getElementById('trk-ai-status');
  const fillBtn = document.getElementById('btn-trk-ai-fill');

  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'Gemini'})` : 'API Key Needed';
    badge.classList.toggle('ready', hasKey);
  }
  if (fillBtn) {
    fillBtn.disabled = busy;
    fillBtn.textContent = busy ? 'Analyzing…' : 'Autofill Trail';
  }
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.remove('ok', 'err', 'busy');
    if (statusKind) statusEl.classList.add(statusKind);
  }
}
