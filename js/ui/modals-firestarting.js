import {
  FIRE_ACTIVITY_MODES,
  FIRE_SCENARIO_PRESETS,
  FIRE_IGNITION_METHODS,
  FIRE_STRUCTURE_MODES,
  FIRE_FUEL_PRESETS,
  FIRE_ACCELERANT_PRESETS,
  FIRE_WINDBREAK_PRESETS,
  FIRE_CANOPY_PRESETS,
  normalizeFirestartingState,
  evaluateFirestartingScenario
} from '../firestarting.js';

let fireSelectsPopulated = false;

function fillSelectFromMap(id, mapObj, extras = []) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  extras.forEach((ex) => el.add(new Option(ex.label, ex.value)));
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureFirestartingSelectsPopulated() {
  if (fireSelectsPopulated) return;
  if (!document.getElementById('fire-mode')) return;
  fillSelectFromMap('fire-mode', FIRE_ACTIVITY_MODES);
  fillSelectFromMap('fire-preset', FIRE_SCENARIO_PRESETS, [{ value: 'custom', label: 'Custom Campfire / Signal' }]);
  fillSelectFromMap('fire-method', FIRE_IGNITION_METHODS);
  fillSelectFromMap('fire-structure', FIRE_STRUCTURE_MODES);
  fillSelectFromMap('fire-fuel', FIRE_FUEL_PRESETS);
  fillSelectFromMap('fire-accelerant', FIRE_ACCELERANT_PRESETS);
  fillSelectFromMap('fire-windbreak', FIRE_WINDBREAK_PRESETS);
  fillSelectFromMap('fire-canopy', FIRE_CANOPY_PRESETS);
  fireSelectsPopulated = true;
}

export function readFirestartingModalInputs(prevState = null, { presetChanged = false, fuelChanged = false } = {}) {
  const base = normalizeFirestartingState(prevState);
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
    const pKey = valStr('fire-preset', 'custom');
    const p = FIRE_SCENARIO_PRESETS[pKey];
    if (p) {
      return normalizeFirestartingState(Object.assign({}, base, {
        preset: p.key,
        sceneName: p.sceneName,
        notes: p.notes || '',
        mode: p.mode,
        method: p.method,
        structure: p.structure,
        fuelPreset: p.fuelPreset,
        fuelMoisturePct: p.fuelMoisturePct,
        accelerant: p.accelerant,
        windbreak: p.windbreak,
        canopy: p.canopy,
        splitHeartwood: p.splitHeartwood,
        airTempC: p.airTempC,
        humidityPct: p.humidityPct,
        windSpeedMs: p.windSpeedMs,
        pressureHpa: p.pressureHpa,
        visibilityM: p.visibilityM,
        ambientLight: p.ambientLight,
        lastRollOutcome: null
      }));
    }
  }

  const fuelKey = valStr('fire-fuel', base.fuelPreset);
  const fuelSpec = FIRE_FUEL_PRESETS[fuelKey];
  const moistureVal = fuelChanged && fuelSpec ? fuelSpec.moisturePct : valNum('fire-moisture', base.fuelMoisturePct);

  return normalizeFirestartingState(Object.assign({}, base, {
    preset: 'custom',
    mode: valStr('fire-mode', base.mode),
    sceneName: valStr('fire-name', base.sceneName),
    method: valStr('fire-method', base.method),
    structure: valStr('fire-structure', base.structure),
    fuelPreset: fuelKey,
    fuelMoisturePct: moistureVal,
    accelerant: valStr('fire-accelerant', base.accelerant),
    windbreak: valStr('fire-windbreak', base.windbreak),
    canopy: valStr('fire-canopy', base.canopy),
    splitHeartwood: valChk('fire-split', base.splitHeartwood),
    airTempC: valNum('fire-temp', base.airTempC),
    humidityPct: valNum('fire-hum', base.humidityPct),
    windSpeedMs: valNum('fire-wind', base.windSpeedMs),
    pressureHpa: valNum('fire-press', base.pressureHpa),
    ambientLight: valStr('fire-light', base.ambientLight),
    visibilityM: valNum('fire-vis', base.visibilityM),
    builderSkill: valNum('fire-skill', base.builderSkill),
    builderEndurance: valNum('fire-endurance', base.builderEndurance),
    coldHandsImpaired: valChk('fire-cold-hands', base.coldHandsImpaired)
  }));
}

export function renderFirestartingModal(rawState, operatorName = null) {
  ensureFirestartingSelectsPopulated();
  const ev = evaluateFirestartingScenario(rawState);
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

  setVal('fire-mode', st.mode);
  setVal('fire-preset', FIRE_SCENARIO_PRESETS[st.preset] ? st.preset : 'custom');
  setVal('fire-name', st.sceneName);
  setVal('fire-method', st.method);
  setVal('fire-structure', st.structure);
  setVal('fire-fuel', st.fuelPreset);
  setVal('fire-moisture', st.fuelMoisturePct);
  setVal('fire-accelerant', st.accelerant);
  setVal('fire-windbreak', st.windbreak);
  setVal('fire-canopy', st.canopy);
  setVal('fire-temp', st.airTempC);
  setVal('fire-hum', st.humidityPct);
  setVal('fire-wind', st.windSpeedMs);
  setVal('fire-press', st.pressureHpa);
  setVal('fire-light', st.ambientLight);
  setVal('fire-vis', st.visibilityM);
  setVal('fire-skill', st.builderSkill);
  setVal('fire-endurance', st.builderEndurance);
  setChk('fire-split', st.splitHeartwood);
  setChk('fire-cold-hands', st.coldHandsImpaired);

  const badge = document.getElementById('fire-verdict-badge');
  if (badge) {
    badge.textContent = st.lit ? 'FIRE LIT & BURNING' : ev.verdictLabel;
    badge.classList.remove('good', 'warn', 'bad');
    badge.classList.add(st.lit || ev.ignitePct >= 70 ? 'good' : ev.ignitePct >= 40 ? 'warn' : 'bad');
  }

  setText('fire-prog-label', `${st.sceneName} • ${st.lit ? 'BURNING STEADY' : `Ember ${st.emberProgressPct}%`} • ${st.attemptsMade} tries (${st.elapsedMin.toFixed(1)} min)`);
  const fillEl = document.getElementById('fire-prog-fill');
  if (fillEl) {
    fillEl.style.width = `${st.emberProgressPct}%`;
    fillEl.style.backgroundColor = st.lit ? '#2ecc71' : '#f59e0b';
  }

  const opTxt = operatorName ? `Builder: ${operatorName} • ` : '';
  setText('fire-status-flags', `${opTxt}Eff. Moisture ${ev.effMoisturePct}%`);
  setText('fire-note', st.notes || FIRE_STRUCTURE_MODES[st.structure].label);

  setText('fire-out-pct', ev.solarBlocked ? '0% (Solar Blocked)' : `Catch ${ev.ignitePct}% (1-Shot Flame ${ev.oneShotFlamePct}%)`);
  setText('fire-out-heat', `Output: ${ev.heatKw} kW • Warmth ${ev.warmthRadiusM} m • Burn ${ev.burnDurationHr} h/load`);
  setText('fire-out-boil', `Water Boil Pt: ${ev.boilTempC} °C @ ${st.pressureHpa} hPa • 1L Boil ~${ev.boil1LMin} min`);

  setText('fire-out-smoke', `Day Smoke Spot: ${ev.smokeSpotKm} km (${ev.plumeHeightM} m plume, ${ev.plumeTiltDeg}° tilt)`);
  setText('fire-out-glow-ir', `Flame Glow: ${ev.flameGlowUnaidedM} m Eye / ${ev.flameGlowNvgM} m NVG • IR: ${ev.irDetectKm} km`);
  setText('fire-out-scent', `Downwind Smoke Scent Reach: ~${ev.scentDownwindM} m`);

  setText('fire-out-wind', ev.windNote);
  setText(
    'fire-out-roll-result',
    st.lastRollOutcome?.summary || `Roll <= ${ev.ignitePct}% to catch spark/ember; once burning, Warm Target / Party transfers hearth heat to Medical & Survival.`
  );

  const warmSelBtn = document.getElementById('btn-fire-warm-selected');
  const warmAllBtn = document.getElementById('btn-fire-warm-all');
  if (warmSelBtn) warmSelBtn.disabled = !st.lit;
  if (warmAllBtn) warmAllBtn.disabled = !st.lit;
}

export function renderFirestartingAiState({ hasKey = false, model = 'gemini-2.5-flash', statusMsg = '', statusKind = '', busy = false } = {}) {
  const badge = document.getElementById('fire-ai-key-status');
  const statusEl = document.getElementById('fire-ai-status');
  const fillBtn = document.getElementById('btn-fire-ai-fill');

  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'Gemini'})` : 'API Key Needed';
    badge.classList.toggle('ready', hasKey);
  }
  if (fillBtn) {
    fillBtn.disabled = busy;
    fillBtn.textContent = busy ? 'Analyzing…' : 'Autofill Site';
  }
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.remove('ok', 'err', 'busy');
    if (statusKind) statusEl.classList.add(statusKind);
  }
}
