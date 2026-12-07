import {
  NAV_GEAR_PRESETS,
  NAV_TERRAIN_PRESETS,
  NAV_VISIBILITY_PRESETS,
  NAV_OBJECTIVE_PRESETS,
  NAV_SCENARIO_PRESETS,
  normalizeNavigationState,
  evaluateNavigationScenario
} from '../navigation.js';

let navSelectsPopulated = false;

function fillSelectFromMap(id, mapObj, extras = []) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  extras.forEach((ex) => el.add(new Option(ex.label, ex.value)));
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureNavSelectsPopulated() {
  if (navSelectsPopulated) return;
  if (!document.getElementById('nav-gear')) return;
  fillSelectFromMap('nav-preset', NAV_SCENARIO_PRESETS, [{ value: 'custom', label: 'Custom Orienteering Leg' }]);
  fillSelectFromMap('nav-gear', NAV_GEAR_PRESETS);
  fillSelectFromMap('nav-terrain', NAV_TERRAIN_PRESETS);
  fillSelectFromMap('nav-visibility', NAV_VISIBILITY_PRESETS);
  fillSelectFromMap('nav-objective', NAV_OBJECTIVE_PRESETS);
  navSelectsPopulated = true;
}

export function readNavigationModalInputs(prevState = null, { presetChanged = false } = {}) {
  const base = normalizeNavigationState(prevState);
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
    const pKey = valStr('nav-preset', 'custom');
    const p = NAV_SCENARIO_PRESETS[pKey];
    if (p) {
      return normalizeNavigationState(Object.assign({}, base, {
        preset: p.key,
        sceneName: p.sceneName,
        notes: p.notes || '',
        gear: p.gear,
        terrain: p.terrain,
        visibility: p.visibility,
        objective: p.objective,
        legDistanceKm: p.legDistanceKm,
        elevationGainM: p.elevationGainM,
        targetBearingDeg: p.targetBearingDeg,
        declinationDeg: p.declinationDeg,
        declinationApplied: p.declinationApplied,
        ironAnomalyNear: p.ironAnomalyNear,
        celestialCheckUsed: p.celestialCheckUsed,
        aimingOff: p.aimingOff,
        gpsJammed: p.gpsJammed,
        airTempC: p.airTempC,
        lastRollOutcome: null
      }));
    }
  }

  return normalizeNavigationState(Object.assign({}, base, {
    preset: 'custom',
    sceneName: valStr('nav-name', base.sceneName),
    gear: valStr('nav-gear', base.gear),
    terrain: valStr('nav-terrain', base.terrain),
    visibility: valStr('nav-visibility', base.visibility),
    objective: valStr('nav-objective', base.objective),
    legDistanceKm: valNum('nav-dist', base.legDistanceKm),
    elevationGainM: valNum('nav-climb', base.elevationGainM),
    targetBearingDeg: valNum('nav-bearing', base.targetBearingDeg),
    declinationDeg: valNum('nav-decl', base.declinationDeg),
    airTempC: valNum('nav-temp', base.airTempC),
    declinationApplied: valChk('nav-decl-applied', base.declinationApplied),
    ironAnomalyNear: valChk('nav-iron', base.ironAnomalyNear),
    navigatorSkill: valNum('nav-skill', base.navigatorSkill),
    celestialCheckUsed: valChk('nav-celestial', base.celestialCheckUsed),
    aimingOff: valChk('nav-aim-off', base.aimingOff),
    gpsJammed: valChk('nav-gps-jam', base.gpsJammed),
    sleepDeprived: valChk('nav-sleep-dep', base.sleepDeprived),
    coldHandsImpaired: valChk('nav-cold-hands', base.coldHandsImpaired)
  }));
}

export function renderNavigationModal(rawState, operatorName = null) {
  ensureNavSelectsPopulated();
  const ev = evaluateNavigationScenario(rawState);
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

  setVal('nav-preset', NAV_SCENARIO_PRESETS[st.preset] ? st.preset : 'custom');
  setVal('nav-name', st.sceneName);
  setVal('nav-gear', st.gear);
  setVal('nav-terrain', st.terrain);
  setVal('nav-visibility', st.visibility);
  setVal('nav-objective', st.objective);
  setVal('nav-dist', st.legDistanceKm);
  setVal('nav-climb', st.elevationGainM);
  setVal('nav-bearing', st.targetBearingDeg);
  setVal('nav-decl', st.declinationDeg);
  setVal('nav-temp', st.airTempC);
  setChk('nav-decl-applied', st.declinationApplied);
  setChk('nav-iron', st.ironAnomalyNear);
  setVal('nav-skill', st.navigatorSkill);
  setChk('nav-celestial', st.celestialCheckUsed);
  setChk('nav-aim-off', st.aimingOff);
  setChk('nav-gps-jam', st.gpsJammed);
  setChk('nav-sleep-dep', st.sleepDeprived);
  setChk('nav-cold-hands', st.coldHandsImpaired);

  const badge = document.getElementById('nav-verdict-badge');
  if (badge) {
    badge.textContent = ev.verdictLabel;
    badge.classList.remove('good', 'warn', 'bad');
    badge.classList.add(
      ev.navSuccessPct < 30 || ev.sysBiasM >= 1200 ? 'bad'
        : ev.navSuccessPct >= 82 ? 'good'
          : 'warn'
    );
  }

  setText('nav-prog-label', `${st.sceneName} • Marched: ${st.totalKmMarched.toFixed(1)} km (${st.legsCompleted} legs) • ${st.hoursSpent.toFixed(1)}h`);
  const fillEl = document.getElementById('nav-prog-fill');
  if (fillEl) fillEl.style.width = `${ev.navSuccessPct}%`;

  const opTxt = operatorName ? `Navigator: ${operatorName} • ` : '';
  setText('nav-status-flags', `${opTxt}${NAV_GEAR_PRESETS[st.gear].label.split(' (')[0]}`);
  setText('nav-note', st.notes || NAV_TERRAIN_PRESETS[st.terrain].label);

  setText('nav-out-pct', `Leg Hit Odds: ${ev.navSuccessPct}% (Course ${ev.courseMadeGoodDeg}° vs ${st.targetBearingDeg}° Map)`);
  setText('nav-out-drift', `Lateral Miss: ~${ev.expectedLateralMissM} m (Bias ${ev.biasDeg}° = ${ev.sysBiasM} m • Scatter ±${ev.randomDeg}°)`);
  setText('nav-out-hazard', ev.hazardNote);

  setText('nav-out-time', `Leg Time: ${ev.estHours}h @ ${ev.effSpeedKmh} km/h (+${ev.naismithClimbHours}h Naismith Climb, -${ev.marchKcalBurned} kcal)`);
  setText('nav-out-cep', `95% Error Circle (CEP95): ±${ev.cep95M} m • Range Overshoot: ±${ev.distOvershootM} m`);
  setText('nav-out-gps', `GNSS Status: ${ev.gpsStatus}`);

  setText('nav-out-log', `Route Log: ${st.totalKmMarched.toFixed(1)} km • ${st.hoursSpent.toFixed(1)}h`);
  setText(
    'nav-out-roll-result',
    st.lastRollOutcome?.summary || `Roll <= ${ev.navSuccessPct}% to hit ${NAV_OBJECTIVE_PRESETS[st.objective].label.split(' (')[0]} cleanly.`
  );
}

export function renderNavigationAiState({ hasKey = false, model = 'gemini-2.5-flash', statusMsg = '', statusKind = '', busy = false } = {}) {
  const badge = document.getElementById('nav-ai-key-status');
  const statusEl = document.getElementById('nav-ai-status');
  const fillBtn = document.getElementById('btn-nav-ai-fill');

  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'Gemini'})` : 'API Key Needed';
    badge.classList.toggle('ready', hasKey);
  }
  if (fillBtn) {
    fillBtn.disabled = busy;
    fillBtn.textContent = busy ? 'Analyzing…' : 'Autofill Route';
  }
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.remove('ok', 'err', 'busy');
    if (statusKind) statusEl.classList.add(statusKind);
  }
}
