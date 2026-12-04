import {
  SWIM_ACTIVITY_MODES,
  SWIM_SCENARIO_PRESETS,
  SWIM_SEA_STATE_PRESETS,
  SWIM_BED_PRESETS,
  SWIM_EXPOSURE_PRESETS,
  SWIM_FLOTATION_PRESETS,
  SWIM_KIT_DENSITY_PRESETS,
  normalizeSwimmingState,
  evaluateSwimmingScenario
} from '../swimming.js';

let swimSelectsPopulated = false;

function fillSelectFromMap(id, mapObj, extras = []) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  extras.forEach((ex) => el.add(new Option(ex.label, ex.value)));
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureSwimmingSelectsPopulated() {
  if (swimSelectsPopulated) return;
  if (!document.getElementById('swim-mode')) return;
  fillSelectFromMap('swim-mode', SWIM_ACTIVITY_MODES);
  fillSelectFromMap('swim-preset', SWIM_SCENARIO_PRESETS, [{ value: 'custom', label: 'Custom Waterway / Immersion' }]);
  fillSelectFromMap('swim-sea-state', SWIM_SEA_STATE_PRESETS);
  fillSelectFromMap('swim-bed', SWIM_BED_PRESETS);
  fillSelectFromMap('swim-suit', SWIM_EXPOSURE_PRESETS);
  fillSelectFromMap('swim-flotation', SWIM_FLOTATION_PRESETS);
  fillSelectFromMap('swim-kit-density', SWIM_KIT_DENSITY_PRESETS);
  swimSelectsPopulated = true;
}

export function readSwimmingModalInputs(prevState = null, { presetChanged = false, modeChanged = false } = {}) {
  const base = normalizeSwimmingState(prevState);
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
    const presetKey = valStr('swim-preset', 'custom');
    const p = SWIM_SCENARIO_PRESETS[presetKey];
    if (p) {
      return normalizeSwimmingState(Object.assign({}, base, {
        preset: p.key,
        mode: p.mode,
        waterName: p.waterName,
        notes: p.notes || '',
        crossingWidthM: p.crossingWidthM,
        waterDepthM: p.waterDepthM,
        waterTempC: p.waterTempC,
        currentSpeedMs: p.currentSpeedMs,
        seaState: p.seaState,
        bedSubstrate: p.bedSubstrate,
        exposureSuit: p.exposureSuit,
        flotationGear: p.flotationGear,
        kitDitched: false,
        stayingStillHelp: p.mode === 'immersion',
        progressM: 0,
        downstreamDriftM: 0,
        elapsedSec: 0,
        attempts: 0,
        d100Roll: null,
        lastRollOutcome: null
      }));
    }
  }

  const nextMode = valStr('swim-mode', base.mode);
  const nextRaw = Object.assign({}, base, {
    mode: nextMode,
    preset: presetChanged ? valStr('swim-preset', base.preset) : (modeChanged ? 'custom' : base.preset),
    waterName: valStr('swim-name', base.waterName),
    crossingWidthM: valNum('swim-width', base.crossingWidthM),
    waterDepthM: valNum('swim-depth', base.waterDepthM),
    waterTempC: valNum('swim-temp', base.waterTempC),
    currentSpeedMs: valNum('swim-current', base.currentSpeedMs),
    seaState: valStr('swim-sea-state', base.seaState),
    bedSubstrate: valStr('swim-bed', base.bedSubstrate),
    exposureSuit: valStr('swim-suit', base.exposureSuit),
    flotationGear: valStr('swim-flotation', base.flotationGear),
    kitDensity: valStr('swim-kit-density', base.kitDensity),
    stayingStillHelp: valChk('swim-help-posture', base.stayingStillHelp),
    operatorSkill: valNum('swim-skill', base.operatorSkill),
    strength: valNum('swim-str', base.strength),
    agility: valNum('swim-agi', base.agility),
    endurance: valNum('swim-end', base.endurance),
    bodyMassKg: valNum('swim-mass', base.bodyMassKg),
    carriedKg: valNum('swim-kit', base.carriedKg),
    currentCoreTempC: valNum('swim-core-temp', base.currentCoreTempC),
    anaerobicPct: valNum('swim-anaerobic', base.anaerobicPct),
    fatiguePct: valNum('swim-fatigue', base.fatiguePct),
    oneArmImpaired: valChk('swim-one-arm', base.oneArmImpaired),
    injuredWounds: valChk('swim-wounded', base.injuredWounds)
  });

  if (modeChanged) {
    nextRaw.progressM = 0;
    nextRaw.downstreamDriftM = 0;
    nextRaw.elapsedSec = 0;
    nextRaw.attempts = 0;
    nextRaw.lastRollOutcome = null;
    if (nextMode === 'immersion') nextRaw.stayingStillHelp = true;
  }

  return normalizeSwimmingState(nextRaw);
}

export function renderSwimmingModal(rawState, operatorName = null) {
  ensureSwimmingSelectsPopulated();
  const ev = evaluateSwimmingScenario(rawState);
  const s = ev.state;

  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el && document.activeElement !== el) el.value = val;
  };
  const setChk = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.checked = Boolean(val);
  };

  setVal('swim-mode', s.mode);
  setVal('swim-preset', s.preset);
  setVal('swim-name', s.waterName);
  setVal('swim-width', s.crossingWidthM);
  setVal('swim-depth', s.waterDepthM);
  setVal('swim-temp', s.waterTempC);
  setVal('swim-current', s.currentSpeedMs);
  setVal('swim-sea-state', s.seaState);
  setVal('swim-bed', s.bedSubstrate);
  setVal('swim-suit', s.exposureSuit);
  setVal('swim-flotation', s.flotationGear);
  setVal('swim-kit-density', s.kitDensity);
  setChk('swim-help-posture', s.stayingStillHelp);
  setVal('swim-skill', s.operatorSkill);
  setVal('swim-str', s.strength);
  setVal('swim-agi', s.agility);
  setVal('swim-end', s.endurance);
  setVal('swim-mass', s.bodyMassKg);
  setVal('swim-kit', s.carriedKg);
  setVal('swim-core-temp', s.currentCoreTempC.toFixed(1));
  setVal('swim-anaerobic', s.anaerobicPct);
  setVal('swim-fatigue', s.fatiguePct);
  setChk('swim-one-arm', s.oneArmImpaired);
  setChk('swim-wounded', s.injuredWounds);

  // Mode-conditional visibility
  const toggleHidden = (id, hide) => document.getElementById(id)?.classList.toggle('hidden', Boolean(hide));
  toggleHidden('swim-width-wrap', s.mode === 'immersion');
  toggleHidden('swim-bed-wrap', s.mode !== 'river_ford');
  toggleHidden('swim-help-wrap', s.mode !== 'immersion');

  // Badge
  const badge = document.getElementById('swim-verdict-badge');
  if (badge) {
    badge.textContent = ev.verdict;
    badge.className = 'badge ' + (
      ev.verdictTone === 'good'
        ? 'det-badge-good'
        : ev.verdictTone === 'bad'
          ? 'det-badge-bad'
          : 'det-badge-warn'
    );
  }

  // Progress & Flags strip
  const pctDone = s.mode === 'immersion'
    ? Math.min(100, Math.round((s.elapsedSec / 600) * 100))
    : Math.min(100, Math.round((s.progressM / Math.max(1, s.crossingWidthM)) * 100));
  const progLabel = document.getElementById('swim-prog-label');
  if (progLabel) {
    const coreText = `Core ${s.currentCoreTempC.toFixed(1)} °C`;
    const durText = s.elapsedSec >= 120 ? `${(s.elapsedSec / 60).toFixed(1)} min` : `${s.elapsedSec.toFixed(0)}s`;
    progLabel.textContent = s.mode === 'immersion'
      ? `${s.waterName} • Time ${durText} • Drift ${s.downstreamDriftM.toFixed(0)} m • ${coreText} • SpO2 ${s.spO2Pct}%`
      : `${s.waterName} • Across ${s.progressM.toFixed(1)} / ${s.crossingWidthM.toFixed(0)} m (${pctDone}%) • Drift ${s.downstreamDriftM.toFixed(0)} m • ${durText} • ${coreText}`;
  }
  const progFill = document.getElementById('swim-prog-fill');
  if (progFill) {
    progFill.style.width = `${pctDone}%`;
    progFill.style.background = s.currentCoreTempC <= 33.0
      ? 'linear-gradient(90deg, #dc2626, #f87171)'
      : ev.negativeBuoyancy
        ? 'linear-gradient(90deg, #b45309, #f59e0b)'
        : 'linear-gradient(90deg, #0284c7, #38bdf8)';
  }

  const flags = [];
  if (ev.coldShockActive) flags.push('Cold Shock (<3m Gasp)');
  if (ev.sinkingHard) flags.push('SINKING HARD!');
  else if (ev.negativeBuoyancy) flags.push('Negative Buoyancy');
  if (s.kitDitched) flags.push('Kit Ditched');
  if (s.currentCoreTempC < 35.0) flags.push(s.currentCoreTempC < 32.0 ? 'SEVERE HYPO' : 'MODERATE HYPO');
  else if (s.currentCoreTempC < 36.2) flags.push('Mild Shivering');
  const flagsEl = document.getElementById('swim-status-flags');
  if (flagsEl) {
    flagsEl.textContent = flags.length > 0 ? flags.join(' • ') : 'Nominal Immersion';
    flagsEl.style.color = ev.sinkingHard || s.currentCoreTempC < 32.0
      ? '#ff6b6b'
      : flags.length > 0 ? '#fde047' : '#9be9a8';
  }

  const noteEl = document.getElementById('swim-water-note');
  if (noteEl) {
    noteEl.textContent = ev.compatReason || s.notes || (operatorName ? `Active Operator: ${operatorName}` : '—');
  }

  // Output Cards
  document.getElementById('swim-out-pct').textContent = `${ev.successPct}% (${ev.stepLabel})`;
  document.getElementById('swim-out-speed').textContent = s.mode === 'river_ford'
    ? `Ford Hold Ratio: ${ev.fordStabilityRatio.toFixed(2)}× (Hydro ${ev.hydroForceN} N vs Grip ${ev.holdForceN} N)`
    : `Swim Speed: ${ev.swimSpeedMs.toFixed(2)} m/s • Step ${ev.expectedStepSec.toFixed(0)}s • Ferry ${ev.ferryAngleDeg}°`;
  document.getElementById('swim-out-drift').textContent =
    `Est. Drift/Step: +${ev.expectedDriftPerStepM.toFixed(1)} m • Breath-Hold: ${ev.effectiveBreathHoldSec}s (Base ${ev.baseBreathHoldSec}s)`;

  const buoyEl = document.getElementById('swim-out-buoyancy');
  if (buoyEl) {
    const sign = ev.netBuoyancyKg >= 0 ? '+' : '';
    buoyEl.textContent = `${sign}${ev.netBuoyancyKg.toFixed(1)} kgf (${sign}${ev.netBuoyancyN} N)`;
    buoyEl.style.color = ev.sinkingHard ? '#ff6b6b' : ev.negativeBuoyancy ? '#fde047' : '#9be9a8';
  }
  const h = ev.horizons;
  const hypHoriz = h.minToUncon !== null ? `Uncon ${h.minToUncon}m / Fatal ${h.minToLethal ?? '>360'}m` : 'Thermally Stable';
  const handsStr = h.handsNumbMin !== null ? ` • Hands Numb ~${h.handsNumbMin}m` : '';
  document.getElementById('swim-out-thermal').textContent =
    `Next Core: ${ev.projectedTempAfterStep.toFixed(1)} °C (${ev.coolingRateCPerMin} °C/min) • ${hypHoriz}${handsStr}`;
  document.getElementById('swim-out-compat').textContent =
    `Kit Submerged: ${ev.submergedKitKg} kg / ${ev.effectiveCarriedKg} kg • Tread Cap: ${ev.treadReserveKg} kgf • Exit Wetness: ${ev.suit.wetOnExit}%`;

  const bandsEl = document.getElementById('swim-out-bands');
  if (bandsEl) {
    bandsEl.textContent = `Pass <= ${ev.successPct}% | Drift/Struggle ${ev.successPct + 1}–${ev.critFailAt}% | Submerge > ${ev.critFailAt}%`;
  }

  const ditchBtn = document.getElementById('btn-swim-ditch-kit');
  if (ditchBtn) {
    ditchBtn.disabled = s.carriedKg <= 1.5;
  }

  const rollEl = document.getElementById('swim-out-roll-result');
  if (rollEl) {
    rollEl.textContent = s.lastRollOutcome?.summary
      || (operatorName
        ? `Ready for ${operatorName}. Roll <= ${ev.successPct}% to cross cleanly or survive interval.`
        : `Roll <= ${ev.successPct}% to cross cleanly or survive interval.`);
  }
}

export function renderSwimmingAiState({ hasKey, model, statusMsg = '', statusKind = '', busy = false }) {
  const badge = document.getElementById('swim-ai-key-status');
  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model})` : 'API Key Needed';
    badge.classList.toggle('is-ready', Boolean(hasKey));
  }
  const fillBtn = document.getElementById('btn-swim-ai-fill');
  if (fillBtn) {
    fillBtn.disabled = Boolean(busy);
    fillBtn.textContent = busy ? 'Querying...' : 'Autofill Water';
  }
  const st = document.getElementById('swim-ai-status');
  if (st) {
    if (!statusMsg) {
      st.classList.add('hidden');
      st.textContent = '';
    } else {
      st.classList.remove('hidden', 'is-ok', 'is-err');
      if (statusKind === 'ok') st.classList.add('is-ok');
      if (statusKind === 'err') st.classList.add('is-err');
      st.textContent = statusMsg;
    }
  }
}
