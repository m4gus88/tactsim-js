import {
  SHELTER_TYPES,
  GROUND_INSULATION_PRESETS,
  SHELTER_CLOTHING_PRESETS,
  SHELTER_SCENARIO_PRESETS,
  normalizeShelterState,
  evaluateShelterScenario
} from '../shelter.js';

let shelterSelectsPopulated = false;

function fillSelectFromMap(id, mapObj, extras = []) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  extras.forEach((ex) => el.add(new Option(ex.label, ex.value)));
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureShelterSelectsPopulated() {
  if (shelterSelectsPopulated) return;
  if (!document.getElementById('shlt-type')) return;
  fillSelectFromMap('shlt-preset', SHELTER_SCENARIO_PRESETS, [{ value: 'custom', label: 'Custom Shelter & Microclimate' }]);
  fillSelectFromMap('shlt-type', SHELTER_TYPES);
  fillSelectFromMap('shlt-ground', GROUND_INSULATION_PRESETS);
  fillSelectFromMap('shlt-clothing', SHELTER_CLOTHING_PRESETS);
  shelterSelectsPopulated = true;
}

export function readShelterModalInputs(prevState = null, { presetChanged = false } = {}) {
  const base = normalizeShelterState(prevState);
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
    const pKey = valStr('shlt-preset', 'custom');
    const p = SHELTER_SCENARIO_PRESETS[pKey];
    if (p) {
      return normalizeShelterState(Object.assign({}, base, {
        preset: p.key,
        sceneName: p.sceneName,
        notes: p.notes || '',
        shelterType: p.shelterType,
        groundIns: p.groundIns,
        clothing: p.clothing,
        airTempC: p.airTempC,
        humidityPct: p.humidityPct,
        windSpeedMs: p.windSpeedMs,
        rainMmHr: p.rainMmHr,
        clearNightSky: p.clearNightSky,
        hasTarpKit: p.hasTarpKit,
        hasCuttingTool: p.hasCuttingTool,
        fireWarmed: p.fireWarmed,
        ventHoleOpen: p.ventHoleOpen,
        initialCoreTempC: p.initialCoreTempC,
        initialWetnessPct: p.initialWetnessPct,
        applyHours: p.applyHours,
        built: false,
        builtQualityMult: 1.0,
        lastRollOutcome: null
      }));
    }
  }

  return normalizeShelterState(Object.assign({}, base, {
    preset: 'custom',
    sceneName: valStr('shlt-name', base.sceneName),
    shelterType: valStr('shlt-type', base.shelterType),
    groundIns: valStr('shlt-ground', base.groundIns),
    clothing: valStr('shlt-clothing', base.clothing),
    airTempC: valNum('shlt-temp', base.airTempC),
    humidityPct: valNum('shlt-hum', base.humidityPct),
    windSpeedMs: valNum('shlt-wind', base.windSpeedMs),
    rainMmHr: valNum('shlt-rain', base.rainMmHr),
    initialCoreTempC: valNum('shlt-init-core', base.initialCoreTempC),
    initialWetnessPct: valNum('shlt-init-wet', base.initialWetnessPct),
    clearNightSky: valChk('shlt-clear-sky', base.clearNightSky),
    ventHoleOpen: valChk('shlt-vent-open', base.ventHoleOpen),
    builderSkill: valNum('shlt-skill', base.builderSkill),
    applyHours: valNum('shlt-hours', base.applyHours),
    coldHandsImpaired: valChk('shlt-cold-hands', base.coldHandsImpaired),
    hasTarpKit: valChk('shlt-has-tarp', base.hasTarpKit),
    hasCuttingTool: valChk('shlt-has-tool', base.hasCuttingTool),
    fireWarmed: valChk('shlt-fire-warmed', base.fireWarmed)
  }));
}

export function renderShelterModal(rawState, operatorName = null) {
  ensureShelterSelectsPopulated();
  const ev = evaluateShelterScenario(rawState);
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

  setVal('shlt-preset', SHELTER_SCENARIO_PRESETS[st.preset] ? st.preset : 'custom');
  setVal('shlt-name', st.sceneName);
  setVal('shlt-type', st.shelterType);
  setVal('shlt-ground', st.groundIns);
  setVal('shlt-clothing', st.clothing);
  setVal('shlt-temp', st.airTempC);
  setVal('shlt-hum', st.humidityPct);
  setVal('shlt-wind', st.windSpeedMs);
  setVal('shlt-rain', st.rainMmHr);
  setVal('shlt-init-core', st.initialCoreTempC);
  setVal('shlt-init-wet', st.initialWetnessPct);
  setChk('shlt-clear-sky', st.clearNightSky);
  setChk('shlt-vent-open', st.ventHoleOpen);
  setVal('shlt-skill', st.builderSkill);
  setVal('shlt-hours', st.applyHours);
  setChk('shlt-cold-hands', st.coldHandsImpaired);
  setChk('shlt-has-tarp', st.hasTarpKit);
  setChk('shlt-has-tool', st.hasCuttingTool);
  setChk('shlt-fire-warmed', st.fireWarmed);

  const badge = document.getElementById('shlt-verdict-badge');
  if (badge) {
    badge.textContent = ev.verdictLabel;
    badge.classList.remove('good', 'warn', 'bad');
    const isBad = Boolean(ev.blockedReason || ev.coHazard || ev.projected8hCoreC < 34.5 || ev.projected8hCoreC >= 38.8);
    const isGood = !isBad && ev.projected8hCoreC >= 36.2 && ev.projected8hCoreC <= 37.6;
    badge.classList.add(isBad ? 'bad' : isGood ? 'good' : 'warn');
  }

  const builtTag = st.built ? `PITCHED (${Math.round(st.builtQualityMult * 100)}%)` : `Build Odds: ${ev.buildPct}%`;
  setText('shlt-prog-label', `${st.sceneName} • ${builtTag} • R-Value: ${ev.totalRValue}`);
  const fillEl = document.getElementById('shlt-prog-fill');
  if (fillEl) fillEl.style.width = `${ev.buildPct}%`;

  const opTxt = operatorName ? `Occupant: ${operatorName} • ` : '';
  setText('shlt-status-flags', `${opTxt}${SHELTER_TYPES[st.shelterType].label.split(' (')[0]}`);
  setText('shlt-note', st.notes || SHELTER_TYPES[st.shelterType].label);

  setText('shlt-out-temp', `Inside: ${ev.interiorTempC} °C (Outside ${st.airTempC} °C) • Wind: ${ev.effWindInMs} m/s`);
  setText('shlt-out-chill', `Windchill: Ext ${ev.exteriorWindchillC} °C -> Inside ${ev.interiorWindchillC} °C • CO: ${ev.coHazard ? 'LETHAL!' : 'Safe'}`);
  setText('shlt-out-alert', ev.thermalAlert);

  setText('shlt-out-8h', `8h Rest Core: ${ev.projected8hCoreC} °C (Wet ${ev.projected8hWetPct}%)`);
  setText('shlt-out-frost', `Frostbite Risk: ${ev.frostbiteRisk}`);
  setText('shlt-out-labor', `Build Time: ${SHELTER_TYPES[st.shelterType].buildHours}h • Build Effort: -${ev.buildKcalBurned} kcal`);

  setText('shlt-out-rval', `Total R: ${ev.totalRValue} • Ground Drain: -${ev.groundLossW} W • Rain Shield: ${ev.effRainBlock}%`);
  setText(
    'shlt-out-roll-result',
    st.lastRollOutcome?.summary || `Roll <= ${ev.buildPct}% for solid build, or click Apply (${st.applyHours}h) to warm/cool & dry/wet Combatants.`
  );
}

export function renderShelterAiState({ hasKey = false, model = 'gemini-2.5-flash', statusMsg = '', statusKind = '', busy = false } = {}) {
  const badge = document.getElementById('shlt-ai-key-status');
  const statusEl = document.getElementById('shlt-ai-status');
  const fillBtn = document.getElementById('btn-shlt-ai-fill');

  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'Gemini'})` : 'API Key Needed';
    badge.classList.toggle('ready', hasKey);
  }
  if (fillBtn) {
    fillBtn.disabled = busy;
    fillBtn.textContent = busy ? 'Analyzing…' : 'Autofill Shelter';
  }
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.remove('ok', 'err', 'busy');
    if (statusKind) statusEl.classList.add(statusKind);
  }
}
