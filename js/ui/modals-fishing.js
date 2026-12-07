import {
  FISH_ACTIVITY_MODES,
  FISH_METHOD_PRESETS,
  FISH_SPECIES_PRESETS,
  FISH_WATERBODY_PRESETS,
  FISH_TURBIDITY_PRESETS,
  FISH_WINDOW_PRESETS,
  FISH_BAIT_PRESETS,
  FISH_SCENARIO_PRESETS,
  normalizeFishingState,
  evaluateFishingScenario
} from '../fishing.js';

let fishSelectsPopulated = false;

function fillSelectFromMap(id, mapObj, extras = []) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  extras.forEach((ex) => el.add(new Option(ex.label, ex.value)));
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureFishingSelectsPopulated() {
  if (fishSelectsPopulated) return;
  if (!document.getElementById('fish-mode')) return;
  fillSelectFromMap('fish-mode', FISH_ACTIVITY_MODES);
  fillSelectFromMap('fish-method', FISH_METHOD_PRESETS);
  fillSelectFromMap('fish-preset', FISH_SCENARIO_PRESETS, [{ value: 'custom', label: 'Custom Waterway / Setline' }]);
  fillSelectFromMap('fish-species', FISH_SPECIES_PRESETS);
  fillSelectFromMap('fish-waterbody', FISH_WATERBODY_PRESETS);
  fillSelectFromMap('fish-turbidity', FISH_TURBIDITY_PRESETS);
  fillSelectFromMap('fish-window', FISH_WINDOW_PRESETS);
  fillSelectFromMap('fish-bait', FISH_BAIT_PRESETS);
  fishSelectsPopulated = true;
}

export function readFishingModalInputs(prevState = null, { presetChanged = false, waterBodyChanged = false, methodChanged = false } = {}) {
  const base = normalizeFishingState(prevState);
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
    const pKey = valStr('fish-preset', 'custom');
    const p = FISH_SCENARIO_PRESETS[pKey];
    if (p) {
      return normalizeFishingState(Object.assign({}, base, {
        preset: p.key,
        sceneName: p.sceneName,
        notes: p.notes || '',
        mode: p.mode,
        method: p.method,
        species: p.species,
        waterBody: p.waterBody,
        turbidity: p.turbidity,
        timeWindow: p.timeWindow,
        bait: p.bait,
        waterTempC: p.waterTempC,
        airTempC: p.airTempC,
        pressureHpa: p.pressureHpa,
        currentSpeedMs: p.currentSpeedMs,
        lineRatingKg: p.lineRatingKg,
        gearCount: p.gearCount,
        soakHours: p.soakHours,
        keepLiveStringer: p.keepLiveStringer,
        lastRollOutcome: null
      }));
    }
  }

  const methKey = valStr('fish-method', base.method);
  const methSpec = FISH_METHOD_PRESETS[methKey];
  const wbKey = valStr('fish-waterbody', base.waterBody);
  const wbSpec = FISH_WATERBODY_PRESETS[wbKey];

  const modeVal = methodChanged && methSpec ? methSpec.mode : valStr('fish-mode', base.mode);
  const currVal = waterBodyChanged && wbSpec ? wbSpec.defaultCurrMs : valNum('fish-current', base.currentSpeedMs);

  return normalizeFishingState(Object.assign({}, base, {
    preset: 'custom',
    mode: modeVal,
    method: methKey,
    sceneName: valStr('fish-name', base.sceneName),
    species: valStr('fish-species', base.species),
    waterBody: wbKey,
    turbidity: valStr('fish-turbidity', base.turbidity),
    timeWindow: valStr('fish-window', base.timeWindow),
    bait: valStr('fish-bait', base.bait),
    pressureHpa: valNum('fish-pressure', base.pressureHpa),
    currentSpeedMs: currVal,
    lineRatingKg: valNum('fish-line', base.lineRatingKg),
    gearCount: valNum('fish-gear-count', base.gearCount),
    anglerSkill: valNum('fish-skill', base.anglerSkill),
    soakHours: valNum('fish-soak', base.soakHours),
    waterTempC: valNum('fish-water-temp', base.waterTempC),
    airTempC: valNum('fish-air-temp', base.airTempC),
    coldHandsImpaired: valChk('fish-cold-hands', base.coldHandsImpaired),
    keepLiveStringer: valChk('fish-stringer', base.keepLiveStringer)
  }));
}

export function renderFishingModal(rawState, operatorName = null) {
  ensureFishingSelectsPopulated();
  const ev = evaluateFishingScenario(rawState);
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

  setVal('fish-mode', st.mode);
  setVal('fish-method', st.method);
  setVal('fish-preset', FISH_SCENARIO_PRESETS[st.preset] ? st.preset : 'custom');
  setVal('fish-name', st.sceneName);
  setVal('fish-species', st.species);
  setVal('fish-waterbody', st.waterBody);
  setVal('fish-turbidity', st.turbidity);
  setVal('fish-window', st.timeWindow);
  setVal('fish-bait', st.bait);
  setVal('fish-pressure', st.pressureHpa);
  setVal('fish-current', st.currentSpeedMs);
  setVal('fish-line', st.lineRatingKg);
  setVal('fish-gear-count', st.gearCount);
  setVal('fish-skill', st.anglerSkill);
  setVal('fish-soak', st.soakHours);
  setVal('fish-water-temp', st.waterTempC);
  setVal('fish-air-temp', st.airTempC);
  setChk('fish-cold-hands', st.coldHandsImpaired);
  setChk('fish-stringer', st.keepLiveStringer);

  const badge = document.getElementById('fish-verdict-badge');
  if (badge) {
    badge.textContent = ev.verdictLabel;
    badge.classList.remove('good', 'warn', 'bad');
    badge.classList.add(
      ev.blockedReason || ev.floodWashoutPen >= 20 || ev.catchPct < 25 ? 'bad'
        : ev.catchPct >= 68 ? 'good'
          : 'warn'
    );
  }

  setText('fish-prog-label', `${st.sceneName} • Catch: ${st.catchesCount} (${st.totalEdibleKg.toFixed(1)} kg / ${st.totalHarvestKcal} kcal) • ${st.hoursSpent.toFixed(1)}h`);
  const fillEl = document.getElementById('fish-prog-fill');
  if (fillEl) fillEl.style.width = `${ev.catchPct}%`;

  const opTxt = operatorName ? `Angler: ${operatorName} • ` : '';
  setText('fish-status-flags', `${opTxt}${FISH_SPECIES_PRESETS[st.species].label.split(' (')[0]}`);
  setText('fish-note', st.notes || FISH_METHOD_PRESETS[st.method].label);

  const baroTag = ev.baroMod > 0 ? `+${ev.baroMod}% Pre-Storm Bite` : ev.baroMod < 0 ? `${ev.baroMod}% High Baro` : 'Neutral Baro';
  setText('fish-out-pct', `Catch Odds: ${ev.catchPct}% (${FISH_METHOD_PRESETS[st.method].label.split(' (')[0]})`);
  setText('fish-out-env', `${ev.waterTempNote} • ${baroTag} • Current ${st.currentSpeedMs} m/s`);

  const riskMsg = ev.blockedReason
    || (ev.floodWashoutPen > 0 ? `Flood Washout Penalty (-${ev.floodWashoutPen}% in ${st.currentSpeedMs} m/s flow)` : '')
    || ev.lineWarning
    || (st.coldHandsImpaired ? 'Cold-Stiff Hands active (< 35 °C Core Temp penalty).' : 'Site, current flow & tackle limits clean.');
  setText('fish-out-compat', riskMsg);

  setText('fish-out-yield', `Per Catch: ${ev.perCatchEdibleKg.toFixed(1)} kg fillet (${ev.totalCatchKcal} kcal) • Net ${ev.expectedNetKcalHr} kcal/h`);
  setText('fish-out-portion', `Cooked Portion Ref (300 g): ${ev.portion300gKcal} kcal • ${ev.portion300gWaterMl} mL water (${ev.activeLaborHours}h labor / -${ev.kcalBurned} kcal)`);
  setText('fish-out-spoil', `Raw Spoil: ~${ev.rawSafeHours} hrs (${st.keepLiveStringer && st.waterTempC <= 18 ? 'Live Stringer' : 'Out of Water'}) • Smoked: ~${ev.smokedShelfDays} days`);

  setText('fish-out-bag', `Session Total: ${st.totalEdibleKg.toFixed(1)} kg • ${st.totalHarvestKcal} kcal`);
  setText(
    'fish-out-roll-result',
    st.lastRollOutcome?.summary || `Roll <= ${ev.catchPct}% to land catch & read out fillet weight + nutrition.`
  );
}

export function renderFishingAiState({ hasKey = false, model = 'gemini-2.5-flash', statusMsg = '', statusKind = '', busy = false } = {}) {
  const badge = document.getElementById('fish-ai-key-status');
  const statusEl = document.getElementById('fish-ai-status');
  const fillBtn = document.getElementById('btn-fish-ai-fill');

  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'Gemini'})` : 'API Key Needed';
    badge.classList.toggle('ready', hasKey);
  }
  if (fillBtn) {
    fillBtn.disabled = busy;
    fillBtn.textContent = busy ? 'Analyzing…' : 'Autofill Waterway';
  }
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.remove('ok', 'err', 'busy');
    if (statusKind) statusEl.classList.add(statusKind);
  }
}
