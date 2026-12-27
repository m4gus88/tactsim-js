import {
  HUNT_ACTIVITY_MODES,
  HUNT_SCENARIO_PRESETS,
  HUNT_QUARRY_PRESETS,
  HUNT_BIOME_DENSITY_PRESETS,
  HUNT_WINDOW_PRESETS,
  HUNT_WIND_ANGLE_PRESETS,
  HUNT_GROUND_NOISE_PRESETS,
  HUNT_WEAPON_PRESETS,
  HUNT_TRAP_PRESETS,
  HUNT_BAIT_PRESETS,
  SCENT_PROFILE_PRESETS,
  normalizeHuntingState,
  evaluateHuntingScenario
} from '../hunting.js';

let huntSelectsPopulated = false;

function fillSelectFromMap(id, mapObj, extras = []) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  extras.forEach((ex) => el.add(new Option(ex.label, ex.value)));
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureHuntingSelectsPopulated() {
  if (huntSelectsPopulated) return;
  if (!document.getElementById('hunt-mode')) return;
  fillSelectFromMap('hunt-mode', HUNT_ACTIVITY_MODES);
  fillSelectFromMap('hunt-preset', HUNT_SCENARIO_PRESETS, [{ value: 'custom', label: 'Custom Hunt / Trapline' }]);
  fillSelectFromMap('hunt-quarry', HUNT_QUARRY_PRESETS);
  fillSelectFromMap('hunt-biome', HUNT_BIOME_DENSITY_PRESETS);
  fillSelectFromMap('hunt-window', HUNT_WINDOW_PRESETS);
  fillSelectFromMap('hunt-wind-angle', HUNT_WIND_ANGLE_PRESETS);
  fillSelectFromMap('hunt-noise', HUNT_GROUND_NOISE_PRESETS);
  fillSelectFromMap('hunt-weapon', HUNT_WEAPON_PRESETS, [{ value: 'custom', label: 'Pulled Combatant / Custom Weapon' }]);
  fillSelectFromMap('hunt-trap-type', HUNT_TRAP_PRESETS);
  fillSelectFromMap('hunt-bait', HUNT_BAIT_PRESETS);
  fillSelectFromMap('hunt-scent-profile', SCENT_PROFILE_PRESETS);
  huntSelectsPopulated = true;
}

export function readHuntingModalInputs(prevState = null, { presetChanged = false, weaponChanged = false } = {}) {
  const base = normalizeHuntingState(prevState);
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
    const pKey = valStr('hunt-preset', 'custom');
    const p = HUNT_SCENARIO_PRESETS[pKey];
    if (p) {
      return normalizeHuntingState(Object.assign({}, base, {
        preset: p.key,
        sceneName: p.sceneName,
        notes: p.notes || '',
        mode: p.mode,
        quarry: p.quarry,
        biome: p.biome,
        timeWindow: p.timeWindow,
        windAngle: p.windAngle,
        groundNoise: p.groundNoise,
        weaponPreset: p.weaponPreset,
        weaponEnergyJ: p.weaponEnergyJ,
        effRangeM: p.effRangeM,
        isBroadhead: p.isBroadhead,
        shotDistanceM: p.shotDistanceM,
        windSpeedMs: p.windSpeedMs,
        airTempC: p.airTempC,
        humidityPct: p.humidityPct,
        trapType: p.trapType,
        trapCount: p.trapCount,
        soakHours: p.soakHours,
        bait: p.bait,
        hasSharpKnife: p.hasSharpKnife,
        scentMasked: p.scentMasked,
        lastRollOutcome: null
      }));
    }
  }

  const wKey = valStr('hunt-weapon', 'custom');
  const wSpec = HUNT_WEAPON_PRESETS[wKey];
  const eVal = weaponChanged && wSpec ? wSpec.energyJ : valNum('hunt-energy', base.weaponEnergyJ);
  const rVal = weaponChanged && wSpec ? wSpec.effRangeM : valNum('hunt-eff-range', base.effRangeM);
  const bhVal = weaponChanged && wSpec ? wSpec.isBroadhead : valChk('hunt-broadhead', base.isBroadhead);

  return normalizeHuntingState(Object.assign({}, base, {
    preset: 'custom',
    mode: valStr('hunt-mode', base.mode),
    sceneName: valStr('hunt-name', base.sceneName),
    quarry: valStr('hunt-quarry', base.quarry),
    biome: valStr('hunt-biome', base.biome),
    timeWindow: valStr('hunt-window', base.timeWindow),
    windAngle: valStr('hunt-wind-angle', base.windAngle),
    groundNoise: valStr('hunt-noise', base.groundNoise),
    weaponPreset: wKey,
    weaponEnergyJ: eVal,
    effRangeM: rVal,
    isBroadhead: bhVal,
    shotDistanceM: valNum('hunt-dist', base.shotDistanceM),
    hunterSkill: valNum('hunt-hunter-skill', base.hunterSkill),
    shotSkill: valNum('hunt-shot-skill', base.shotSkill),
    trapType: valStr('hunt-trap-type', base.trapType),
    trapCount: valNum('hunt-trap-count', base.trapCount),
    soakHours: valNum('hunt-soak', base.soakHours),
    bait: valStr('hunt-bait', base.bait),
    airTempC: valNum('hunt-temp', base.airTempC),
    humidityPct: valNum('hunt-hum', base.humidityPct),
    windSpeedMs: valNum('hunt-wind', base.windSpeedMs),
    hasSharpKnife: valChk('hunt-knife', base.hasSharpKnife),
    scentMasked: valChk('hunt-scent-mask', base.scentMasked),
    scentProfile: valStr('hunt-scent-profile', base.scentProfile)
  }));
}

export function renderHuntingModal(rawState, operatorName = null) {
  ensureHuntingSelectsPopulated();
  const ev = evaluateHuntingScenario(rawState);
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

  setVal('hunt-mode', st.mode);
  setVal('hunt-preset', HUNT_SCENARIO_PRESETS[st.preset] ? st.preset : 'custom');
  setVal('hunt-name', st.sceneName);
  setVal('hunt-quarry', st.quarry);
  setVal('hunt-biome', st.biome);
  setVal('hunt-window', st.timeWindow);
  setVal('hunt-wind-angle', st.windAngle);
  setVal('hunt-noise', st.groundNoise);
  setVal('hunt-scent-profile', st.scentProfile);
  setVal('hunt-weapon', HUNT_WEAPON_PRESETS[st.weaponPreset] ? st.weaponPreset : 'custom');
  setVal('hunt-energy', st.weaponEnergyJ);
  setVal('hunt-eff-range', st.effRangeM);
  setVal('hunt-dist', st.shotDistanceM);
  setVal('hunt-hunter-skill', st.hunterSkill);
  setVal('hunt-shot-skill', st.shotSkill);
  setVal('hunt-trap-type', st.trapType);
  setVal('hunt-trap-count', st.trapCount);
  setVal('hunt-soak', st.soakHours);
  setVal('hunt-bait', st.bait);
  setVal('hunt-temp', st.airTempC);
  setVal('hunt-hum', st.humidityPct);
  setVal('hunt-wind', st.windSpeedMs);
  setChk('hunt-broadhead', st.isBroadhead);
  setChk('hunt-knife', st.hasSharpKnife);
  setChk('hunt-scent-mask', st.scentMasked);

  const badge = document.getElementById('hunt-verdict-badge');
  if (badge) {
    badge.textContent = ev.verdictLabel;
    badge.classList.remove('good', 'warn', 'bad');
    badge.classList.add(ev.overallSuccessPct >= 60 ? 'good' : ev.overallSuccessPct >= 30 ? 'warn' : 'bad');
  }

  setText('hunt-prog-label', `${st.sceneName} • Harvested: ${st.animalsHarvested} (${st.totalEdibleKg.toFixed(1)} kg / ${st.totalHarvestKcal} kcal) • ${st.hoursSpent.toFixed(1)}h`);
  const fillEl = document.getElementById('hunt-prog-fill');
  if (fillEl) fillEl.style.width = `${ev.overallSuccessPct}%`;

  const opTxt = operatorName ? `Hunter: ${operatorName} • ` : '';
  setText('hunt-status-flags', `${opTxt}${HUNT_QUARRY_PRESETS[st.quarry].label}`);
  setText('hunt-note', st.notes || HUNT_ACTIVITY_MODES[st.mode].label);

  setText(
    'hunt-out-pct',
    st.mode === 'snare_trap'
      ? `Trapline Catch: ${ev.overallSuccessPct}% (Trig ${ev.approachPct}% × Hold ${ev.killOrHoldPct}%)`
      : `Harvest ${ev.overallSuccessPct}% (Spot ${ev.approachPct}% × Shot ${ev.killOrHoldPct}%)`
  );
  setText(
    'hunt-out-scent',
    st.mode === 'snare_trap'
      ? `${st.trapCount}× ${HUNT_TRAP_PRESETS[st.trapType].label.split(' (')[0]} • ${st.soakHours}h soak (~${ev.expectedTrapCatches} expected catches on hit)`
      : `Downwind Scent Cone: ${ev.scentReachM} m (${ev.scentCompromised ? 'SPOOKING PREY!' : 'Clean Approach'}) @ ${st.shotDistanceM} m shot`
  );
  setText('hunt-out-compat', ev.trapReason || ev.energyWarning || 'Weapon / trap compatibility clean.');

  setText('hunt-out-yield', `Per Animal Yield: ${ev.perAnimalEdibleKg.toFixed(1)} kg edible meat (${ev.totalAnimalKcal} kcal total)`);
  setText('hunt-out-portion', `Cooked Portion Ref (300 g): ${ev.portion300gKcal} kcal • ${ev.portion300gWaterMl} mL water`);
  setText('hunt-out-spoil', `Raw Spoilage Window: ~${ev.rawSafeHours} hrs @ ${st.airTempC}°C • Smoked/Dried: ~${ev.smokedShelfDays} days`);

  setText('hunt-out-bag', `Session Total: ${st.totalEdibleKg.toFixed(1)} kg • ${st.totalHarvestKcal} kcal`);
  setText(
    'hunt-out-roll-result',
    st.lastRollOutcome?.summary || `Roll <= ${ev.overallSuccessPct}% to secure harvest & read out edible weight + nutrition.`
  );
}

export function renderHuntingAiState({ hasKey = false, model = 'gemini-2.5-flash', statusMsg = '', statusKind = '', busy = false } = {}) {
  const badge = document.getElementById('hunt-ai-key-status');
  const statusEl = document.getElementById('hunt-ai-status');
  const fillBtn = document.getElementById('btn-hunt-ai-fill');

  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'Gemini'})` : 'API Key Needed';
    badge.classList.toggle('ready', hasKey);
  }
  if (fillBtn) {
    fillBtn.disabled = busy;
    fillBtn.textContent = busy ? 'Analyzing…' : 'Autofill Hunt';
  }
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.remove('ok', 'err', 'busy');
    if (statusKind) statusEl.classList.add(statusKind);
  }
}
