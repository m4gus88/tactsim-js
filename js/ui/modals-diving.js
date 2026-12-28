import {
  DIVING_MODES,
  DIVING_GAS_MIXES,
  DIVING_TANK_PRESETS,
  DIVING_SUIT_PRESETS,
  DIVING_EXERTION_PRESETS,
  DIVING_SCENARIO_PRESETS,
  normalizeDivingState,
  evaluateDivingScenario
} from '../diving.js';

let divingSelectsPopulated = false;

function fillSelectFromMap(id, mapObj) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureDivingSelectsPopulated() {
  if (divingSelectsPopulated) return;
  if (!document.getElementById('div-preset')) return;
  fillSelectFromMap('div-preset', DIVING_SCENARIO_PRESETS);
  fillSelectFromMap('div-mode', DIVING_MODES);
  fillSelectFromMap('div-gas-mix', DIVING_GAS_MIXES);
  fillSelectFromMap('div-tank', DIVING_TANK_PRESETS);
  fillSelectFromMap('div-suit', DIVING_SUIT_PRESETS);
  fillSelectFromMap('div-exertion', DIVING_EXERTION_PRESETS);
  divingSelectsPopulated = true;
}

export function readDivingModalInputs(prevState = null, { presetChanged = false } = {}) {
  const base = normalizeDivingState(prevState);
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

  const chosenPreset = valStr('div-preset', base.preset);
  if (presetChanged && chosenPreset !== 'custom' && DIVING_SCENARIO_PRESETS[chosenPreset]) {
    const p = DIVING_SCENARIO_PRESETS[chosenPreset];
    return normalizeDivingState(Object.assign({}, base, {
      preset: p.key,
      sceneName: p.sceneName,
      mode: p.mode,
      gasMix: p.gasMix,
      tankPreset: p.tankPreset,
      suitPreset: p.suitPreset,
      exertion: p.exertion,
      depthM: p.depthM,
      bottomTimeMin: p.bottomTimeMin,
      ascentRateMMin: p.ascentRateMMin,
      decoDoneMin: p.decoDoneMin,
      waterTempC: p.waterTempC,
      isSaltwater: p.isSaltwater,
      surfacePressureHpa: p.surfacePressureHpa,
      breathHoldOnAscent: p.breathHoldOnAscent,
      hyperventilated: p.hyperventilated,
      notes: p.notes || '',
      lastRollOutcome: null
    }));
  }

  const next = normalizeDivingState(Object.assign({}, base, {
    preset: chosenPreset,
    sceneName: valStr('div-scene-name', base.sceneName),
    mode: valStr('div-mode', base.mode),
    gasMix: valStr('div-gas-mix', base.gasMix),
    tankPreset: valStr('div-tank', base.tankPreset),
    suitPreset: valStr('div-suit', base.suitPreset),
    exertion: valStr('div-exertion', base.exertion),
    diverSkill: valNum('div-skill', base.diverSkill),
    diverEndurance: valNum('div-endurance', base.diverEndurance),
    sacLMin: valNum('div-sac', base.sacLMin),
    depthM: valNum('div-depth', base.depthM),
    bottomTimeMin: valNum('div-bottom-min', base.bottomTimeMin),
    ascentRateMMin: valNum('div-ascent-rate', base.ascentRateMMin),
    decoDoneMin: valNum('div-deco-done', base.decoDoneMin),
    waterTempC: valNum('div-water-temp', base.waterTempC),
    surfacePressureHpa: valNum('div-surface-hpa', base.surfacePressureHpa),
    isSaltwater: valChk('div-saltwater', base.isSaltwater),
    breathHoldOnAscent: valChk('div-breathhold-ascent', base.breathHoldOnAscent),
    hyperventilated: valChk('div-hypervent', base.hyperventilated)
  }));

  if (next.preset !== 'custom' && DIVING_SCENARIO_PRESETS[next.preset]) {
    const p = DIVING_SCENARIO_PRESETS[next.preset];
    if (
      next.mode !== p.mode ||
      next.gasMix !== p.gasMix ||
      next.tankPreset !== p.tankPreset ||
      Math.abs(next.depthM - p.depthM) > 0.1
    ) {
      next.preset = 'custom';
    }
  }
  return next;
}

export function renderDivingAiState({ hasKey, model, statusMsg = '', statusKind = '', busy = false }) {
  const badge = document.getElementById('div-ai-key-status');
  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'gemini'})` : 'API Key Needed';
    badge.classList.toggle('is-ready', Boolean(hasKey));
  }
  const btnFill = document.getElementById('btn-div-ai-fill');
  if (btnFill) {
    btnFill.disabled = Boolean(busy);
    btnFill.textContent = busy ? 'Analyzing...' : 'Autofill Dive';
  }
  const statusEl = document.getElementById('div-ai-status');
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.toggle('is-ok', statusKind === 'ok');
    statusEl.classList.toggle('is-err', statusKind === 'err');
  }
}

export function renderDivingModal(divingState, medFeedback = '') {
  const modal = document.getElementById('diving-modal');
  if (!modal) return null;
  ensureDivingSelectsPopulated();
  const s = normalizeDivingState(divingState);

  const setField = (id, value) => {
    const el = document.getElementById(id);
    if (!el || document.activeElement === el) return;
    if (el.type === 'checkbox') el.checked = Boolean(value);
    else el.value = value === null || value === undefined ? '' : String(value);
  };

  setField('div-preset', s.preset);
  setField('div-scene-name', s.sceneName);
  setField('div-mode', s.mode);
  setField('div-gas-mix', s.gasMix);
  setField('div-tank', s.tankPreset);
  setField('div-suit', s.suitPreset);
  setField('div-exertion', s.exertion);
  setField('div-skill', s.diverSkill);
  setField('div-endurance', s.diverEndurance);
  setField('div-sac', s.sacLMin);
  setField('div-depth', s.depthM);
  setField('div-bottom-min', s.bottomTimeMin);
  setField('div-ascent-rate', s.ascentRateMMin);
  setField('div-deco-done', s.decoDoneMin);
  setField('div-water-temp', s.waterTempC);
  setField('div-surface-hpa', s.surfacePressureHpa);
  setField('div-saltwater', s.isSaltwater);
  setField('div-breathhold-ascent', s.breathHoldOnAscent);
  setField('div-hypervent', s.hyperventilated);

  const isFree = s.mode === 'free_dive';
  document.getElementById('div-gas-row')?.classList.toggle('hidden', isFree);
  document.getElementById('div-tank-row')?.classList.toggle('hidden', isFree);
  document.getElementById('div-ascent-row')?.classList.toggle('hidden', isFree);
  document.getElementById('div-deco-row')?.classList.toggle('hidden', isFree);
  document.getElementById('div-sac-row')?.classList.toggle('hidden', isFree || s.mode === 'combat_ccr');
  document.getElementById('div-breathhold-row')?.classList.toggle('hidden', isFree);
  document.getElementById('div-hypervent-row')?.classList.toggle('hidden', !isFree);

  const out = evaluateDivingScenario(s);
  const modeSpec = DIVING_MODES[s.mode];
  const toneColor = (tone) => (tone === 'ok' ? '#3fb950' : tone === 'warn' ? '#fde047' : '#ff6b6b');

  const badgeEl = document.getElementById('div-verdict-badge');
  if (badgeEl) {
    badgeEl.textContent = out.verdict;
    badgeEl.style.color = toneColor(out.verdictTone);
  }

  const sceneLabel = document.getElementById('div-scene-label');
  if (sceneLabel) sceneLabel.textContent = `${s.sceneName} (${modeSpec.shortLabel})`;
  const ataFlags = document.getElementById('div-ata-flags');
  if (ataFlags) {
    ataFlags.textContent = isFree
      ? `${out.ata} ATA (${s.depthM} m) • Breath Limit ${out.maxSafeBreathSec}s`
      : `${out.ata} ATA • ppO2 ${out.ppO2Bar} bar • END ${out.endM} m`;
    ataFlags.style.color = out.ppO2Bar >= 1.6 || out.ppO2Bar < 0.16 ? '#ff6b6b' : out.ppO2Bar > 1.4 ? '#fde047' : '#9aa7b8';
  }
  const noteEl = document.getElementById('div-scene-note');
  if (noteEl) noteEl.textContent = s.notes || modeSpec.desc;

  // Card 1: Gas Endurance & NDL
  const gasEl = document.getElementById('div-out-gas');
  if (gasEl) {
    if (isFree) {
      gasEl.textContent = `${out.plannedSec}s / ${out.maxSafeBreathSec}s Apnea`;
      gasEl.style.color = out.outOfAir ? '#ff6b6b' : out.plannedSec > out.maxSafeBreathSec * 0.8 ? '#fde047' : '#3fb950';
    } else {
      gasEl.textContent = out.outOfAir
        ? 'OUT OF AIR (0 bar!)'
        : `${out.maxBottomTimeMin} min Max • ${out.remainingBar} bar Left`;
      gasEl.style.color = out.outOfAir ? '#ff6b6b' : out.remainingBar < 50 ? '#fde047' : '#3fb950';
    }
  }
  const ndlEl = document.getElementById('div-out-ndl');
  if (ndlEl) {
    ndlEl.textContent = isFree
      ? `Depth ${s.depthM} m (${out.ata} ATA) • No DCS on Single Breath-Hold`
      : `Burn ${out.gasBurnLMin} L/min • NDL ${out.ndlMin >= 900 ? 'Unlimited' : out.ndlMin + ' min'} • Deco Req ${out.decoRequiredMin} min`;
  }
  const narcEl = document.getElementById('div-out-narcosis');
  if (narcEl) {
    narcEl.textContent = `Narcosis: ${out.narcosisTier}`;
    narcEl.style.color = out.narcosisPenSkill >= 2.4 ? '#ff6b6b' : out.narcosisPenSkill > 0 ? '#fde047' : '';
  }

  // Card 2: DCS, Barotrauma & CNS O2
  const hazEl = document.getElementById('div-out-hazards');
  if (hazEl) {
    hazEl.textContent = isFree
      ? `Blackout ${out.o2ToxRiskPct}% • Squeeze ${out.barotraumaRiskPct}%`
      : `DCS ${out.dcsRiskPct}% • Baro ${out.barotraumaRiskPct}% • O2 Tox ${out.o2ToxRiskPct}%`;
    const maxHaz = Math.max(out.dcsRiskPct, out.barotraumaRiskPct, out.o2ToxRiskPct);
    hazEl.style.color = maxHaz >= 35 ? '#ff6b6b' : maxHaz >= 12 ? '#fde047' : '#3fb950';
  }
  const thermEl = document.getElementById('div-out-thermal');
  if (thermEl) {
    thermEl.textContent = `Projected Core Temp: ${out.projectedCoreTempC.toFixed(1)}°C (Water ${s.waterTempC}°C)`;
    thermEl.style.color = out.projectedCoreTempC < 35.0 ? '#ff6b6b' : out.projectedCoreTempC < 36.0 ? '#fde047' : '';
  }
  const warnEl = document.getElementById('div-out-warnings');
  if (warnEl) {
    if (out.warnings.length > 0) {
      warnEl.textContent = out.warnings[0];
      warnEl.style.color = '#fde047';
    } else {
      warnEl.textContent = 'Gas partial pressures, NDL, ascent rate, and thermal balance within safe limits.';
      warnEl.style.color = '';
    }
  }

  // Card 3: Dive Execution Check
  const pctEl = document.getElementById('div-out-pct');
  if (pctEl) {
    pctEl.textContent = `${out.diveSuccessPct}% Clean Dive`;
    pctEl.style.color = out.diveSuccessPct >= 72 ? '#3fb950' : out.diveSuccessPct >= 45 ? '#fde047' : '#ff6b6b';
  }
  const facEl = document.getElementById('div-out-factors');
  if (facEl) facEl.textContent = out.factors.join(' • ');

  const rollResEl = document.getElementById('div-out-roll-result');
  if (rollResEl) {
    if (s.lastRollOutcome) {
      rollResEl.textContent = s.lastRollOutcome.summary;
      rollResEl.style.color = s.lastRollOutcome.tier === 'trauma'
        ? '#ff6b6b'
        : s.lastRollOutcome.tier === 'snag'
          ? '#fde047'
          : '#3fb950';
    } else {
      rollResEl.textContent = 'Resolves dive execution plus independent DCS, Barotrauma & CNS O2 hazard checks.';
      rollResEl.style.color = '';
    }
  }

  const fbEl = document.getElementById('div-med-feedback');
  if (fbEl) fbEl.textContent = medFeedback || '';

  return out;
}
