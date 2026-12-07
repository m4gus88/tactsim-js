import {
  WATER_SOURCE_PRESETS,
  WATER_TURBIDITY_PRESETS,
  WATER_PURIFY_METHODS,
  WATER_SUNLIGHT_PRESETS,
  WATER_SCENARIO_PRESETS,
  normalizeWaterSourcingState,
  evaluateWaterSourcingScenario
} from '../water-sourcing.js';

let waterSelectsPopulated = false;

function fillSelectFromMap(id, mapObj, extras = []) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  extras.forEach((ex) => el.add(new Option(ex.label, ex.value)));
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureWaterSelectsPopulated() {
  if (waterSelectsPopulated) return;
  if (!document.getElementById('wat-source')) return;
  fillSelectFromMap('wat-preset', WATER_SCENARIO_PRESETS, [{ value: 'custom', label: 'Custom Water Source / Filter Setup' }]);
  fillSelectFromMap('wat-source', WATER_SOURCE_PRESETS);
  fillSelectFromMap('wat-turbidity', WATER_TURBIDITY_PRESETS);
  fillSelectFromMap('wat-method', WATER_PURIFY_METHODS);
  fillSelectFromMap('wat-sun', WATER_SUNLIGHT_PRESETS);
  waterSelectsPopulated = true;
}

export function readWaterModalInputs(prevState = null, { presetChanged = false, sourceChanged = false } = {}) {
  const base = normalizeWaterSourcingState(prevState);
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
    const pKey = valStr('wat-preset', 'custom');
    const p = WATER_SCENARIO_PRESETS[pKey];
    if (p) {
      return normalizeWaterSourcingState(Object.assign({}, base, {
        preset: p.key,
        sceneName: p.sceneName,
        notes: p.notes || '',
        source: p.source,
        turbidity: p.turbidity,
        method: p.method,
        sunlight: p.sunlight,
        targetLitres: p.targetLitres,
        waterTempC: p.waterTempC,
        airTempC: p.airTempC,
        pressureHpa: p.pressureHpa,
        rainMmHr: p.rainMmHr,
        catchmentAreaM2: p.catchmentAreaM2,
        dwellHours: p.dwellHours,
        fireReady: p.fireReady,
        preFilterCloth: p.preFilterCloth,
        freezeDamagedFilter: p.freezeDamagedFilter,
        lastRollOutcome: null
      }));
    }
  }

  const srcKey = valStr('wat-source', base.source);
  const srcSpec = WATER_SOURCE_PRESETS[srcKey];
  const turbVal = sourceChanged && srcSpec ? srcSpec.defaultTurbidity : valStr('wat-turbidity', base.turbidity);
  const wTempVal = sourceChanged && srcSpec ? srcSpec.defaultWaterTempC : valNum('wat-water-temp', base.waterTempC);

  return normalizeWaterSourcingState(Object.assign({}, base, {
    preset: 'custom',
    sceneName: valStr('wat-name', base.sceneName),
    source: srcKey,
    turbidity: turbVal,
    method: valStr('wat-method', base.method),
    sunlight: valStr('wat-sun', base.sunlight),
    targetLitres: valNum('wat-litres', base.targetLitres),
    dwellHours: valNum('wat-dwell', base.dwellHours),
    waterTempC: wTempVal,
    airTempC: valNum('wat-air-temp', base.airTempC),
    pressureHpa: valNum('wat-pressure', base.pressureHpa),
    rainMmHr: valNum('wat-rain', base.rainMmHr),
    catchmentAreaM2: valNum('wat-area', base.catchmentAreaM2),
    scoutSkill: valNum('wat-skill', base.scoutSkill),
    coldHandsImpaired: valChk('wat-cold-hands', base.coldHandsImpaired),
    fireReady: valChk('wat-fire-ready', base.fireReady),
    preFilterCloth: valChk('wat-prefilter', base.preFilterCloth),
    freezeDamagedFilter: valChk('wat-freeze-crack', base.freezeDamagedFilter)
  }));
}

export function renderWaterModal(rawState, operatorName = null) {
  ensureWaterSelectsPopulated();
  const ev = evaluateWaterSourcingScenario(rawState);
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

  setVal('wat-preset', WATER_SCENARIO_PRESETS[st.preset] ? st.preset : 'custom');
  setVal('wat-name', st.sceneName);
  setVal('wat-source', st.source);
  setVal('wat-turbidity', st.turbidity);
  setVal('wat-method', st.method);
  setVal('wat-litres', st.targetLitres);
  setVal('wat-dwell', st.dwellHours);
  setVal('wat-water-temp', st.waterTempC);
  setVal('wat-air-temp', st.airTempC);
  setVal('wat-pressure', st.pressureHpa);
  setVal('wat-rain', st.rainMmHr);
  setVal('wat-area', st.catchmentAreaM2);
  setVal('wat-sun', st.sunlight);
  setVal('wat-skill', st.scoutSkill);
  setChk('wat-cold-hands', st.coldHandsImpaired);
  setChk('wat-fire-ready', st.fireReady);
  setChk('wat-prefilter', st.preFilterCloth);
  setChk('wat-freeze-crack', st.freezeDamagedFilter);

  const badge = document.getElementById('wat-verdict-badge');
  if (badge) {
    badge.textContent = ev.verdictLabel;
    badge.classList.remove('good', 'warn', 'bad');
    badge.classList.add(
      ev.blockedReason || ev.overallSafePct < 45 || ev.netHydrationGainMl < 0 ? 'bad'
        : ev.overallSafePct >= 88 ? 'good'
          : 'warn'
    );
  }

  setText('wat-prog-label', `${st.sceneName} • Collected: ${st.totalPotableMl} mL potable • ${st.hoursSpent.toFixed(1)}h spent`);
  const fillEl = document.getElementById('wat-prog-fill');
  if (fillEl) fillEl.style.width = `${ev.overallSafePct}%`;

  const opTxt = operatorName ? `Scout: ${operatorName} • ` : '';
  setText('wat-status-flags', `${opTxt}${WATER_SOURCE_PRESETS[st.source].label.split(' (')[0]}`);
  setText('wat-note', st.notes || WATER_PURIFY_METHODS[st.method].label);

  setText('wat-out-pct', `Potable Safety: ${ev.overallSafePct}% (${WATER_PURIFY_METHODS[st.method].label.split(' (')[0]})`);
  setText('wat-out-breakdown', `Bacteria/Protozoa Clear: ${ev.bioPassPct}% • Viral Clear: ${ev.viralClearPct}% • Chem Clear: ${ev.chemSafePct}%`);
  setText('wat-out-compat', ev.warningNote);

  const netSign = ev.netHydrationGainMl >= 0 ? '+' : '';
  setText('wat-out-yield', `Batch Yield: ${ev.yieldMl} mL (Net ${netSign}${ev.netHydrationGainMl} mL after -${ev.sweatSpentMl} mL sweat)`);
  setText('wat-out-fuel', `Prep Time: ~${ev.prepMin} min • Fuel Wood: ${ev.fuelWoodKg.toFixed(2)} kg • Effort: -${ev.kcalBurned} kcal`);
  setText('wat-out-boil', `Altitude Boil Point: ${ev.boilTempC} °C @ ${st.pressureHpa} hPa (Hold >= ${ev.highAltitudeHoldMin} min rolling boil)`);

  setText('wat-out-bag', `Session Total: ${st.totalPotableMl} mL Potable Water`);
  setText(
    'wat-out-roll-result',
    st.lastRollOutcome?.summary || `Roll <= ${ev.overallSafePct}% for ${ev.yieldMl} mL clean potable water (enter manually into Metabolism & Climate).`
  );
}

export function renderWaterAiState({ hasKey = false, model = 'gemini-2.5-flash', statusMsg = '', statusKind = '', busy = false } = {}) {
  const badge = document.getElementById('wat-ai-key-status');
  const statusEl = document.getElementById('wat-ai-status');
  const fillBtn = document.getElementById('btn-wat-ai-fill');

  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'Gemini'})` : 'API Key Needed';
    badge.classList.toggle('ready', hasKey);
  }
  if (fillBtn) {
    fillBtn.disabled = busy;
    fillBtn.textContent = busy ? 'Analyzing…' : 'Autofill Source';
  }
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.remove('ok', 'err', 'busy');
    if (statusKind) statusEl.classList.add(statusKind);
  }
}
