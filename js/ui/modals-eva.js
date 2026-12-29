import {
  EVA_MODES,
  EVA_SUIT_PRESETS,
  EVA_EXERTION_LEVELS,
  EVA_REPAIR_TOOLS,
  EVA_LIGHT_THERMAL,
  EVA_SCENARIO_PRESETS,
  normalizeEvaState,
  evaluateEvaScenario
} from '../eva.js';

let evaSelectsPopulated = false;

function fillSelectFromMap(id, mapObj) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureEvaSelectsPopulated() {
  if (evaSelectsPopulated) return;
  if (!document.getElementById('eva-preset')) return;
  fillSelectFromMap('eva-preset', EVA_SCENARIO_PRESETS);
  fillSelectFromMap('eva-mode', EVA_MODES);
  fillSelectFromMap('eva-suit', EVA_SUIT_PRESETS);
  fillSelectFromMap('eva-exertion', EVA_EXERTION_LEVELS);
  fillSelectFromMap('eva-tools', EVA_REPAIR_TOOLS);
  fillSelectFromMap('eva-env', EVA_LIGHT_THERMAL);
  evaSelectsPopulated = true;
}

export function readEvaModalInputs(prevState = null, { presetChanged = false, suitChanged = false } = {}) {
  const base = normalizeEvaState(prevState);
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

  const chosenPreset = valStr('eva-preset', base.preset);
  if (presetChanged && chosenPreset !== 'custom' && EVA_SCENARIO_PRESETS[chosenPreset]) {
    const p = EVA_SCENARIO_PRESETS[chosenPreset];
    return normalizeEvaState(Object.assign({}, base, {
      preset: p.key,
      sceneName: p.sceneName,
      mode: p.mode,
      suit: p.suit,
      exertion: p.exertion,
      toolKit: p.toolKit,
      environmentKey: p.environmentKey,
      cabinVolumeM3: p.cabinVolumeM3,
      breachAreaCm2: p.breachAreaCm2,
      startPressureHpa: p.startPressureHpa,
      taskDurationSec: p.taskDurationSec,
      transferDistM: p.transferDistM,
      transferTimeSec: p.transferTimeSec,
      relDriftMs: p.relDriftMs,
      tumbleRpm: p.tumbleRpm,
      deltaVBudgetMs: p.deltaVBudgetMs,
      missionElapsedMin: p.missionElapsedMin,
      tethered: p.tethered,
      notes: p.notes || '',
      lastRollOutcome: null
    }));
  }

  const nextSuit = valStr('eva-suit', base.suit);
  const deltaVBudgetMs = suitChanged && EVA_SUIT_PRESETS[nextSuit]
    ? EVA_SUIT_PRESETS[nextSuit].defaultDeltaVMs
    : valNum('eva-dv-budget', base.deltaVBudgetMs);

  const next = normalizeEvaState(Object.assign({}, base, {
    preset: chosenPreset,
    sceneName: valStr('eva-scene-name', base.sceneName),
    mode: valStr('eva-mode', base.mode),
    suit: nextSuit,
    exertion: valStr('eva-exertion', base.exertion),
    toolKit: valStr('eva-tools', base.toolKit),
    environmentKey: valStr('eva-env', base.environmentKey),
    evaSkill: valNum('eva-skill', base.evaSkill),
    agility: valNum('eva-agility', base.agility),
    taskDurationSec: valNum('eva-task-sec', base.taskDurationSec),
    cabinVolumeM3: valNum('eva-cabin-vol', base.cabinVolumeM3),
    breachAreaCm2: valNum('eva-breach-area', base.breachAreaCm2),
    startPressureHpa: valNum('eva-start-press', base.startPressureHpa),
    transferDistM: valNum('eva-transfer-dist', base.transferDistM),
    transferTimeSec: valNum('eva-transfer-time', base.transferTimeSec),
    relDriftMs: valNum('eva-rel-drift', base.relDriftMs),
    tumbleRpm: valNum('eva-tumble-rpm', base.tumbleRpm),
    deltaVBudgetMs,
    missionElapsedMin: valNum('eva-elapsed-min', base.missionElapsedMin),
    tethered: valChk('eva-tethered', base.tethered)
  }));

  if (next.preset !== 'custom' && EVA_SCENARIO_PRESETS[next.preset]) {
    const p = EVA_SCENARIO_PRESETS[next.preset];
    if (next.mode !== p.mode || next.suit !== p.suit || next.exertion !== p.exertion) {
      next.preset = 'custom';
    }
  }
  return next;
}

export function renderEvaAiState({ hasKey, model, statusMsg = '', statusKind = '', busy = false }) {
  const badge = document.getElementById('eva-ai-key-status');
  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'gemini'})` : 'API Key Needed';
    badge.classList.toggle('is-ready', Boolean(hasKey));
  }
  const btnFill = document.getElementById('btn-eva-ai-fill');
  if (btnFill) {
    btnFill.disabled = Boolean(busy);
    btnFill.textContent = busy ? 'Analyzing...' : 'Autofill EVA';
  }
  const statusEl = document.getElementById('eva-ai-status');
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.toggle('is-ok', statusKind === 'ok');
    statusEl.classList.toggle('is-err', statusKind === 'err');
  }
}

export function renderEvaModal(evaState, feedbackMsg = '') {
  const modal = document.getElementById('eva-modal');
  if (!modal) return null;
  ensureEvaSelectsPopulated();
  const s = normalizeEvaState(evaState);

  const setField = (id, value) => {
    const el = document.getElementById(id);
    if (!el || document.activeElement === el) return;
    if (el.type === 'checkbox') el.checked = Boolean(value);
    else el.value = value === null || value === undefined ? '' : String(value);
  };

  setField('eva-preset', s.preset);
  setField('eva-scene-name', s.sceneName);
  setField('eva-mode', s.mode);
  setField('eva-suit', s.suit);
  setField('eva-exertion', s.exertion);
  setField('eva-tools', s.toolKit);
  setField('eva-env', s.environmentKey);
  setField('eva-skill', s.evaSkill);
  setField('eva-agility', s.agility);
  setField('eva-task-sec', s.taskDurationSec);
  setField('eva-cabin-vol', s.cabinVolumeM3);
  setField('eva-breach-area', s.breachAreaCm2);
  setField('eva-start-press', s.startPressureHpa);
  setField('eva-transfer-dist', s.transferDistM);
  setField('eva-transfer-time', s.transferTimeSec);
  setField('eva-rel-drift', s.relDriftMs);
  setField('eva-tumble-rpm', s.tumbleRpm);
  setField('eva-dv-budget', s.deltaVBudgetMs);
  setField('eva-elapsed-min', s.missionElapsedMin);
  setField('eva-tethered', s.tethered);

  const mode = EVA_MODES[s.mode];
  const suit = EVA_SUIT_PRESETS[s.suit];
  ['eva-vol-row', 'eva-breach-row', 'eva-press-row'].forEach((id) => {
    document.getElementById(id)?.classList.toggle('hidden', !mode.usesDecomp);
  });
  ['eva-dist-row', 'eva-time-row', 'eva-drift-row', 'eva-tumble-row', 'eva-dv-row'].forEach((id) => {
    document.getElementById(id)?.classList.toggle('hidden', !mode.usesThruster);
  });

  const ev = evaluateEvaScenario(s);
  const setText = (id, txt) => {
    const el = document.getElementById(id);
    if (el) el.textContent = txt;
  };

  const badge = document.getElementById('eva-verdict-badge');
  if (badge) {
    badge.textContent = ev.verdict;
    badge.classList.remove('tone-ok', 'tone-warn', 'tone-danger');
    badge.classList.add(ev.verdictTone === 'danger' ? 'tone-danger' : ev.verdictTone === 'warn' ? 'tone-warn' : 'tone-ok');
  }

  setText('eva-scene-label', s.sceneName || 'Zero-G EVA');
  setText('eva-mode-flag', mode.shortLabel);
  setText('eva-scene-note', s.notes || mode.desc);

  if (mode.usesDecomp && ev.tauSec !== null) {
    setText('eva-out-decomp', `End ${ev.endPressureHpa} hPa (τ=${ev.tauSec} s)`);
    setText('eva-out-suction', `250 hPa Hypoxia: ${ev.timeToHypoxiaSec} s • 62.5 hPa Armstrong: ${ev.timeToArmstrongSec} s • Suction ${ev.suctionForceN} N`);
  } else {
    setText('eva-out-decomp', suit.vacuumSealed ? `Suit Sealed (${ev.remainingO2Min} min O₂)` : 'UNSUITED (No Seal!)');
    setText('eva-out-suction', `Work Time: ${ev.effTaskSec} s • Total EVA Mass: ${ev.totalMassKg} kg`);
  }

  setText('eva-out-life', suit.vacuumSealed
    ? `O₂ Left: ${ev.remainingO2Min}/${ev.effO2MaxMin} min • CO₂ Scrubber: ${ev.remainingScrubMin}/${ev.effScrubMaxMin} min`
    : 'No Suit O₂ / Scrubber — dependent on cabin pressure!');

  if (mode.usesThruster) {
    setText('eva-out-dv', `${ev.requiredDeltaVMs} / ${s.deltaVBudgetMs} m/s Δv`);
    setText('eva-out-dv-sub', `Transfer ${ev.transferDeltaVMs} + Spin Arrest ${ev.spinDeltaVMs} m/s • Reserve ${ev.remainingDeltaVMs} m/s`);
  } else {
    setText('eva-out-dv', `No Thruster Burn (Interior / Breached)`);
    setText('eva-out-dv-sub', `Effective Work Window: ${ev.effTaskSec} s`);
  }
  setText('eva-out-warnings', ev.warnings.length > 0 ? ev.warnings.join(' ') : 'No critical decompression, Δv, or scrubber warnings.');

  setText('eva-out-pct', `${ev.successPct}%`);
  setText('eva-out-factors', ev.factors.join(' • '));

  const last = s.lastRollOutcome;
  setText('eva-out-roll-result', last ? last.summary : 'Resolves Seal/Transfer Success, Partial Leak/Overshoot, or Vacuum Ebullism / Hull Impact.');
  setText('eva-med-feedback', feedbackMsg || '');

  return ev;
}
