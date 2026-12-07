import {
  GATHER_ACTIVITY_MODES,
  GATHER_BIOME_PRESETS,
  GATHER_SEASON_PRESETS,
  GATHER_CROP_PRESETS,
  GATHER_LIGHT_PRESETS,
  PRESERVE_METHOD_PRESETS,
  PRESERVE_STOCK_PRESETS,
  GATHER_SCENARIO_PRESETS,
  normalizeGatheringState,
  evaluateGatheringScenario
} from '../gathering.js';

let gatherSelectsPopulated = false;

function fillSelectFromMap(id, mapObj, extras = []) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  extras.forEach((ex) => el.add(new Option(ex.label, ex.value)));
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureGatheringSelectsPopulated() {
  if (gatherSelectsPopulated) return;
  if (!document.getElementById('gath-mode')) return;
  fillSelectFromMap('gath-mode', GATHER_ACTIVITY_MODES);
  fillSelectFromMap('gath-preset', GATHER_SCENARIO_PRESETS, [{ value: 'custom', label: 'Custom Forage / Preservation Site' }]);
  fillSelectFromMap('gath-biome', GATHER_BIOME_PRESETS);
  fillSelectFromMap('gath-season', GATHER_SEASON_PRESETS);
  fillSelectFromMap('gath-crop', GATHER_CROP_PRESETS);
  fillSelectFromMap('gath-light', GATHER_LIGHT_PRESETS);
  fillSelectFromMap('gath-preserve-method', PRESERVE_METHOD_PRESETS);
  fillSelectFromMap('gath-preserve-stock', PRESERVE_STOCK_PRESETS);
  gatherSelectsPopulated = true;
}

export function readGatheringModalInputs(prevState = null, { presetChanged = false } = {}) {
  const base = normalizeGatheringState(prevState);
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
    const pKey = valStr('gath-preset', 'custom');
    const p = GATHER_SCENARIO_PRESETS[pKey];
    if (p) {
      return normalizeGatheringState(Object.assign({}, base, {
        preset: p.key,
        sceneName: p.sceneName,
        notes: p.notes || '',
        mode: p.mode,
        biome: p.biome,
        season: p.season,
        crop: p.crop,
        light: p.light,
        forageHours: p.forageHours,
        hasFieldGuide: p.hasFieldGuide,
        hasDiggingTool: p.hasDiggingTool,
        willDetoxCook: p.willDetoxCook,
        airTempC: p.airTempC,
        humidityPct: p.humidityPct,
        windSpeedMs: p.windSpeedMs,
        preserveMethod: p.preserveMethod,
        preserveStock: p.preserveStock,
        rawBatchKg: p.rawBatchKg,
        fireTended: p.fireTended,
        flyMeshScreen: p.flyMeshScreen,
        lastRollOutcome: null
      }));
    }
  }

  return normalizeGatheringState(Object.assign({}, base, {
    preset: 'custom',
    mode: valStr('gath-mode', base.mode),
    sceneName: valStr('gath-name', base.sceneName),
    biome: valStr('gath-biome', base.biome),
    season: valStr('gath-season', base.season),
    crop: valStr('gath-crop', base.crop),
    light: valStr('gath-light', base.light),
    forageHours: valNum('gath-hours', base.forageHours),
    airTempC: valNum('gath-temp', base.airTempC),
    humidityPct: valNum('gath-hum', base.humidityPct),
    windSpeedMs: valNum('gath-wind', base.windSpeedMs),
    hasFieldGuide: valChk('gath-guide', base.hasFieldGuide),
    hasDiggingTool: valChk('gath-dig', base.hasDiggingTool),
    willDetoxCook: valChk('gath-detox', base.willDetoxCook),
    foragerSkill: valNum('gath-skill', base.foragerSkill),
    preserveMethod: valStr('gath-preserve-method', base.preserveMethod),
    preserveStock: valStr('gath-preserve-stock', base.preserveStock),
    rawBatchKg: valNum('gath-batch-kg', base.rawBatchKg),
    coldHandsImpaired: valChk('gath-cold-hands', base.coldHandsImpaired),
    fireTended: valChk('gath-fire-tended', base.fireTended),
    flyMeshScreen: valChk('gath-fly-mesh', base.flyMeshScreen)
  }));
}

export function renderGatheringModal(rawState, operatorName = null) {
  ensureGatheringSelectsPopulated();
  const ev = evaluateGatheringScenario(rawState);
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

  setVal('gath-mode', st.mode);
  setVal('gath-preset', GATHER_SCENARIO_PRESETS[st.preset] ? st.preset : 'custom');
  setVal('gath-name', st.sceneName);
  setVal('gath-biome', st.biome);
  setVal('gath-season', st.season);
  setVal('gath-crop', st.crop);
  setVal('gath-light', st.light);
  setVal('gath-hours', st.forageHours);
  setVal('gath-temp', st.airTempC);
  setVal('gath-hum', st.humidityPct);
  setVal('gath-wind', st.windSpeedMs);
  setChk('gath-guide', st.hasFieldGuide);
  setChk('gath-dig', st.hasDiggingTool);
  setChk('gath-detox', st.willDetoxCook);
  setVal('gath-skill', st.foragerSkill);
  setVal('gath-preserve-method', st.preserveMethod);
  setVal('gath-preserve-stock', st.preserveStock);
  setVal('gath-batch-kg', st.rawBatchKg);
  setChk('gath-cold-hands', st.coldHandsImpaired);
  setChk('gath-fire-tended', st.fireTended);
  setChk('gath-fly-mesh', st.flyMeshScreen);

  const isPreserve = st.mode === 'preserve_food';
  const badge = document.getElementById('gath-verdict-badge');
  if (badge) {
    badge.textContent = ev.verdictLabel;
    badge.classList.remove('good', 'warn', 'bad');
    const isBad = isPreserve
      ? (Boolean(ev.preserveBlocked) || ev.rawSpoilLossPct >= 30)
      : (ev.findPct < 25 || ev.toxicRiskPct >= 28);
    const isGood = isPreserve ? (!ev.preserveBlocked && ev.preserveSuccessPct >= 82) : (ev.findPct >= 68 && ev.expectedNetKcalHr >= 0);
    badge.classList.add(isBad ? 'bad' : isGood ? 'good' : 'warn');
  }

  setText('gath-prog-label', `${st.sceneName} • Pack: ${st.totalPackKg.toFixed(1)} kg / ${st.totalHarvestKcal} kcal • ${st.hoursSpent.toFixed(1)}h`);
  const fillEl = document.getElementById('gath-prog-fill');
  if (fillEl) fillEl.style.width = `${ev.primaryPct}%`;

  const opTxt = operatorName ? `Forager: ${operatorName} • ` : '';
  const focusLabel = isPreserve
    ? PRESERVE_STOCK_PRESETS[st.preserveStock].label.split(' (')[0]
    : GATHER_CROP_PRESETS[st.crop].label.split(' (')[0];
  setText('gath-status-flags', `${opTxt}${focusLabel}`);
  setText('gath-note', st.notes || GATHER_ACTIVITY_MODES[st.mode].label);

  if (isPreserve) {
    setText('gath-card1-title', 'Preservation Cure Odds, Mold Loss & Blockers');
    setText('gath-card2-title', 'Dried Pack Weight, Salt & Shelf-Life');
    setText('gath-out-pct', `Clean Cure: ${ev.preserveSuccessPct}% (${PRESERVE_METHOD_PRESETS[st.preserveMethod].label.split(' (')[0]})`);
    setText('gath-out-risk', `Mold / Fly Spoilage Loss: ~${ev.rawSpoilLossPct}% • Drying Time: ~${ev.dryHoursReq}h @ ${st.airTempC}°C, ${st.humidityPct}% RH`);
    setText('gath-out-compat', ev.preserveBlocked || (ev.saltNeededKg > 0 ? `Requires ~${ev.saltNeededKg.toFixed(2)} kg curing salt.` : 'Airflow & temperature compatible with curing method.'));

    setText('gath-out-yield', `Finished Pack: ${ev.finishedWeightKg.toFixed(2)} kg (-${ev.savedWeightKg.toFixed(2)} kg shed) • ${ev.preservedKcal} kcal`);
    setText('gath-out-portion', `Cooked/Dry Portion Ref (300 g): ${ev.finished300gKcal} kcal • ${ev.finished300gWaterMl} mL water`);
    setText('gath-out-spoil', `Stored Shelf-Life: ~${ev.shelfLifeDays} days @ ${st.airTempC}°C (Fat rancidity + ambient scaled)`);
  } else {
    setText('gath-card1-title', 'Forage Odds, ID Cleanliness & Toxicity');
    setText('gath-card2-title', 'Plant Weight, Calories & Raw Spoilage');
    setText('gath-out-pct', `Patch Yield Odds: ${ev.findPct}% (${GATHER_SEASON_PRESETS[st.season].key.toUpperCase()} ${GATHER_BIOME_PRESETS[st.biome].label.split(' ')[0]})`);
    setText('gath-out-risk', `Botanical ID Clean: ${ev.idCleanPct}% (${ev.toxicRiskPct}% Lookalike Hazard: ${GATHER_CROP_PRESETS[st.crop].toxinClass.split(' (')[0]})`);
    setText('gath-out-compat', ev.prepWarning);

    setText('gath-out-yield', `Yield: ${ev.expectedYieldKg.toFixed(2)} kg (${ev.rawHarvestKcal} kcal, +${ev.harvestWaterMl} mL H2O) • Net ${ev.expectedNetKcalHr} kcal/h`);
    setText('gath-out-portion', `300 g Reference: ${ev.forage300gKcal} kcal • ${ev.forage300gWaterMl} mL water (${ev.totalTimeHours}h search+prep / -${ev.kcalBurned} kcal)`);
    setText('gath-out-spoil', `Raw Spoil Window: ~${ev.forageRawSafeHours} hrs @ ${st.airTempC}°C (Switch mode to Preserve to dry/smoke/salt)`);
  }

  setText('gath-out-bag', `Session Pack: ${st.totalPackKg.toFixed(1)} kg • ${st.totalHarvestKcal} kcal`);
  setText(
    'gath-out-roll-result',
    st.lastRollOutcome?.summary || `Roll <= ${ev.primaryPct}% to execute ${isPreserve ? 'batch curing' : 'forage & botanical ID check'}.`
  );
}

export function renderGatheringAiState({ hasKey = false, model = 'gemini-2.5-flash', statusMsg = '', statusKind = '', busy = false } = {}) {
  const badge = document.getElementById('gath-ai-key-status');
  const statusEl = document.getElementById('gath-ai-status');
  const fillBtn = document.getElementById('btn-gath-ai-fill');

  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'Gemini'})` : 'API Key Needed';
    badge.classList.toggle('ready', hasKey);
  }
  if (fillBtn) {
    fillBtn.disabled = busy;
    fillBtn.textContent = busy ? 'Analyzing…' : 'Autofill Biome';
  }
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.remove('ok', 'err', 'busy');
    if (statusKind) statusEl.classList.add(statusKind);
  }
}
