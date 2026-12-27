import { AMBIENT_LIGHT_PRESETS, VISION_OPTIC_PRESETS } from '../visibility.js';
import {
  DET_TARGET_PROFILE_PRESETS,
  DET_CAMO_PRESETS,
  DET_THERMAL_STATE_PRESETS,
  DET_PACE_PRESETS,
  DET_CONCEALMENT_PRESETS,
  DET_ALERT_PRESETS,
  DET_ARC_PRESETS,
  DET_OBSERVER_SPECIES_PRESETS,
  DET_EAR_PRESETS,
  DET_NOISE_SOURCE_PRESETS,
  DET_SURFACE_PRESETS,
  DET_NOISE_FLOOR_PRESETS,
  DET_WIND_REL_PRESETS,
  SCENT_PROFILE_PRESETS,
  normalizeDetectionState,
  evaluateDetectionScenario
} from '../detection.js';
import {
  LOCK_MECHANISM_PRESETS,
  LOCK_SECURITY_PRESETS,
  LOCK_TOLERANCE_PRESETS,
  LOCK_KEYWAY_PRESETS,
  LOCK_BITTING_PRESETS,
  LOCK_CONDITION_PRESETS,
  LOCK_SHIELD_PRESETS,
  LOCK_PRESET_PROFILES,
  LOCK_METHOD_PRESETS,
  LOCK_TOOL_PRESETS,
  LOCK_TEMPO_PRESETS,
  LOCK_ACCESS_PRESETS,
  LOCK_STRESS_PRESETS,
  normalizeLockpickingState,
  evaluateLockpickingScenario
} from '../lockpicking.js';

let detectionSelectsPopulated = false;

function fillSelectFromMap(id, mapObj, labelProp = 'label') {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec[labelProp] || spec.label || k, k));
  });
}

function ensureDetectionSelectsPopulated() {
  if (detectionSelectsPopulated) return;
  if (!document.getElementById('det-obs-species')) return;
  fillSelectFromMap('det-obs-species', DET_OBSERVER_SPECIES_PRESETS);
  fillSelectFromMap('det-obs-alert', DET_ALERT_PRESETS);
  fillSelectFromMap('det-obs-arc', DET_ARC_PRESETS);
  fillSelectFromMap('det-vision-optic', VISION_OPTIC_PRESETS);
  fillSelectFromMap('det-obs-ear', DET_EAR_PRESETS);
  fillSelectFromMap('det-target-profile', DET_TARGET_PROFILE_PRESETS);
  fillSelectFromMap('det-pace', DET_PACE_PRESETS);
  fillSelectFromMap('det-camo', DET_CAMO_PRESETS);
  fillSelectFromMap('det-thermal-state', DET_THERMAL_STATE_PRESETS);
  fillSelectFromMap('det-concealment', DET_CONCEALMENT_PRESETS);
  fillSelectFromMap('det-ambient-light', AMBIENT_LIGHT_PRESETS);
  fillSelectFromMap('det-noise-source', DET_NOISE_SOURCE_PRESETS);
  fillSelectFromMap('det-surface', DET_SURFACE_PRESETS);
  fillSelectFromMap('det-noise-floor', DET_NOISE_FLOOR_PRESETS);
  fillSelectFromMap('det-wind-rel', DET_WIND_REL_PRESETS);
  fillSelectFromMap('det-odor', SCENT_PROFILE_PRESETS);
  detectionSelectsPopulated = true;
}

export function readDetectionModalInputs(prevState = null) {
  const base = normalizeDetectionState(prevState);
  const valStr = (id, fb) => {
    const el = document.getElementById(id);
    return el && el.value !== '' ? el.value : fb;
  };
  const valNum = (id, fb) => {
    const v = parseFloat(document.getElementById(id)?.value);
    return Number.isFinite(v) ? v : fb;
  };
  const rawD100 = parseFloat(document.getElementById('det-d100-input')?.value);
  return normalizeDetectionState({
    rangeM: valNum('det-range', base.rangeM),
    obsWindowSec: valNum('det-window', base.obsWindowSec),
    perceptionSkill: valNum('det-perc-skill', base.perceptionSkill),
    observerSpecies: valStr('det-obs-species', base.observerSpecies),
    observerAlert: valStr('det-obs-alert', base.observerAlert),
    observerArc: valStr('det-obs-arc', base.observerArc),
    visionOptic: valStr('det-vision-optic', base.visionOptic),
    dayMagnification: valNum('det-day-zoom', base.dayMagnification),
    observerEar: valStr('det-obs-ear', base.observerEar),
    ambientLight: valStr('det-ambient-light', base.ambientLight),
    visibilityM: valNum('det-visibility', base.visibilityM),
    windRel: valStr('det-wind-rel', base.windRel),
    tempC: valNum('det-temp', base.tempC),
    humidityPct: valNum('det-humidity', base.humidityPct),
    targetProfile: valStr('det-target-profile', base.targetProfile),
    customAreaM2: valNum('det-custom-area', base.customAreaM2),
    stealthSkill: valNum('det-stealth-skill', base.stealthSkill),
    pace: valStr('det-pace', base.pace),
    camo: valStr('det-camo', base.camo),
    thermalState: valStr('det-thermal-state', base.thermalState),
    subjectOdor: valStr('det-odor', base.subjectOdor),
    concealment: valStr('det-concealment', base.concealment),
    muzzleFlashSpike: Boolean(document.getElementById('det-flash-spike')?.checked),
    heavyGearRattle: Boolean(document.getElementById('det-heavy-gear')?.checked),
    noiseSource: valStr('det-noise-source', base.noiseSource),
    customNoiseDb: valNum('det-custom-noise', base.customNoiseDb),
    surface: valStr('det-surface', base.surface),
    noiseFloorPreset: valStr('det-noise-floor', base.noiseFloorPreset),
    customFloorDb: valNum('det-custom-floor', base.customFloorDb),
    d100Roll: Number.isFinite(rawD100) ? rawD100 : null
  });
}

export function renderDetectionModal(detState) {
  const modal = document.getElementById('detection-modal');
  if (!modal) return null;
  ensureDetectionSelectsPopulated();
  const s = normalizeDetectionState(detState);

  const setField = (id, value) => {
    const el = document.getElementById(id);
    if (!el || document.activeElement === el) return;
    if (el.type === 'checkbox') el.checked = Boolean(value);
    else el.value = value === null || value === undefined ? '' : String(value);
  };

  setField('det-range', s.rangeM);
  setField('det-window', s.obsWindowSec);
  setField('det-perc-skill', s.perceptionSkill);
  setField('det-obs-species', s.observerSpecies);
  setField('det-obs-alert', s.observerAlert);
  setField('det-obs-arc', s.observerArc);
  setField('det-vision-optic', s.visionOptic);
  setField('det-day-zoom', s.dayMagnification);
  setField('det-obs-ear', s.observerEar);
  setField('det-target-profile', s.targetProfile);
  setField('det-custom-area', s.customAreaM2);
  setField('det-stealth-skill', s.stealthSkill);
  setField('det-pace', s.pace);
  setField('det-camo', s.camo);
  setField('det-thermal-state', s.thermalState);
  setField('det-concealment', s.concealment);
  setField('det-odor', s.subjectOdor);
  setField('det-ambient-light', s.ambientLight);
  setField('det-visibility', s.visibilityM);
  setField('det-flash-spike', s.muzzleFlashSpike);
  setField('det-noise-source', s.noiseSource);
  setField('det-custom-noise', s.customNoiseDb);
  setField('det-surface', s.surface);
  setField('det-noise-floor', s.noiseFloorPreset);
  setField('det-custom-floor', s.customFloorDb);
  setField('det-wind-rel', s.windRel);
  setField('det-temp', s.tempC);
  setField('det-humidity', s.humidityPct);
  setField('det-heavy-gear', s.heavyGearRattle);
  setField('det-d100-input', s.d100Roll ?? '');

  document.getElementById('det-custom-area-row')?.classList.toggle('hidden', s.targetProfile !== 'custom');
  document.getElementById('det-custom-noise-row')?.classList.toggle('hidden', s.noiseSource !== 'custom');
  document.getElementById('det-surface-row')?.classList.toggle('hidden', s.noiseSource !== 'footsteps');
  document.getElementById('det-custom-floor-row')?.classList.toggle('hidden', s.noiseFloorPreset !== 'custom');

  const out = evaluateDetectionScenario(s);
  const vis = out.visual;
  const aud = out.acoustic;

  const visPctEl = document.getElementById('det-out-vis-pct');
  if (visPctEl) {
    visPctEl.textContent = vis.spotPct + '% Spot (' + s.obsWindowSec + 's)';
    visPctEl.style.color = vis.spotPct >= 60 ? '#ff6b6b' : vis.spotPct >= 25 ? '#fde047' : '#3fb950';
  }
  const visMetaEl = document.getElementById('det-out-vis-meta');
  if (visMetaEl) {
    const tStr = Number.isFinite(vis.meanTimeSec) ? vis.meanTimeSec.toFixed(1) + 's' : 'Never';
    visMetaEl.textContent = 'Avg Time: ' + tStr + ' • Per-Sec: ' + vis.perSecPct + '% • Max: ~' + vis.maxRangeM + ' m';
  }
  const visDetEl = document.getElementById('det-out-vis-detail');
  if (visDetEl) {
    visDetEl.textContent = vis.reason
      ? vis.dominantChannel + ' — ' + vis.reason
      : vis.dominantChannel + ' • Contrast ' + vis.effContrastPct + '% • Size ' + vis.angularMrad + ' mrad';
  }

  const audPctEl = document.getElementById('det-out-aud-pct');
  if (audPctEl) {
    audPctEl.textContent = aud.hearPct + '% Hear';
    audPctEl.style.color = aud.hearPct >= 60 ? '#ff6b6b' : aud.hearPct >= 25 ? '#fde047' : '#3fb950';
  }
  const audMetaEl = document.getElementById('det-out-aud-meta');
  if (audMetaEl) {
    const snrStr = (aud.snrDb >= 0 ? '+' : '') + aud.snrDb + ' dB SNR';
    audMetaEl.textContent = aud.sourceDb1m <= 0
      ? 'Silent • Floor ' + aud.floorDb + ' dB'
      : 'Rx ' + aud.receivedDb + ' dB (' + snrStr + ') • Max: ~' + aud.maxRangeM + ' m';
  }
  const audDetEl = document.getElementById('det-out-aud-detail');
  if (audDetEl) {
    if (aud.sourceDb1m <= 0) {
      audDetEl.textContent = 'No discrete sound emission above background.';
    } else {
      const brgStr = aud.bearingErrDeg ? ' • Bearing ±' + aud.bearingErrDeg + '°' : ' • Too faint to localize';
      const machStr = aud.machAmbiguity ? ' • Mach Crack Ambiguity!' : '';
      audDetEl.textContent = aud.dominantSource + ' (' + aud.sourceDb1m + ' dB @ 1m)' + brgStr + machStr;
    }
  }

  const combPctEl = document.getElementById('det-out-comb-pct');
  if (combPctEl) {
    combPctEl.textContent = out.combinedPct + '% Any Cue';
    combPctEl.style.color = out.combinedPct >= 65 ? '#ff6b6b' : out.combinedPct >= 25 ? '#fde047' : '#3fb950';
  }
  const combTitleEl = document.getElementById('det-out-comb-title');
  if (combTitleEl) {
    const scentNote = out.olfactory && out.olfactory.scentPct > 0
      ? ` • Scent ${out.olfactory.scentPct}% (max ~${out.olfactory.maxRangeM} m)`
      : '';
    combTitleEl.textContent = out.verdictTitle + scentNote;
  }

  const badgeEl = document.getElementById('det-verdict-badge');
  if (badgeEl) {
    badgeEl.textContent = out.verdictTitle;
    badgeEl.style.color = out.verdictKind === 'detected' || out.verdictKind === 'spotted'
      ? '#ff6b6b'
      : out.verdictKind === 'heard' || out.verdictKind === 'scented' || out.verdictKind === 'marginal'
        ? '#fde047'
        : '#3fb950';
  }

  const rollOutEl = document.getElementById('det-out-roll-result');
  if (rollOutEl) {
    if (out.rollEvaluation) {
      rollOutEl.textContent = 'd100=' + out.rollEvaluation.roll + ' → ' + out.rollEvaluation.outcome;
      rollOutEl.style.color = out.rollEvaluation.hitVis ? '#ff6b6b' : (out.rollEvaluation.hitAud || out.rollEvaluation.hitOlf) ? '#fde047' : '#3fb950';
    } else {
      const scentPart = out.olfactory && out.olfactory.scentPct > 0 ? ' | Scent <= ' + out.olfactory.scentPct + '%' : '';
      rollOutEl.textContent = 'Spot <= ' + vis.spotPct + '% | Hear <= ' + aud.hearPct + '%' + scentPart + ' | Any <= ' + out.combinedPct + '%';
      rollOutEl.style.color = '';
    }
  }
  return out;
}

let lockSelectsPopulated = false;

function ensureLockSelectsPopulated() {
  if (lockSelectsPopulated) return;
  if (!document.getElementById('lock-preset')) return;
  fillSelectFromMap('lock-preset', LOCK_PRESET_PROFILES);
  fillSelectFromMap('lock-mechanism', LOCK_MECHANISM_PRESETS);
  fillSelectFromMap('lock-security-pins', LOCK_SECURITY_PRESETS);
  fillSelectFromMap('lock-tolerance', LOCK_TOLERANCE_PRESETS);
  fillSelectFromMap('lock-keyway', LOCK_KEYWAY_PRESETS);
  fillSelectFromMap('lock-bitting', LOCK_BITTING_PRESETS);
  fillSelectFromMap('lock-condition', LOCK_CONDITION_PRESETS);
  fillSelectFromMap('lock-shielding', LOCK_SHIELD_PRESETS);
  fillSelectFromMap('lock-method', LOCK_METHOD_PRESETS);
  fillSelectFromMap('lock-tool', LOCK_TOOL_PRESETS);
  fillSelectFromMap('lock-tempo', LOCK_TEMPO_PRESETS);
  fillSelectFromMap('lock-access', LOCK_ACCESS_PRESETS);
  fillSelectFromMap('lock-stress', LOCK_STRESS_PRESETS);
  lockSelectsPopulated = true;
}

export function readLockpickingModalInputs(prevState = null, { presetChanged = false } = {}) {
  const base = normalizeLockpickingState(prevState);
  const valStr = (id, fb) => {
    const el = document.getElementById(id);
    return el && el.value !== '' ? el.value : fb;
  };
  const valNum = (id, fb) => {
    const v = parseFloat(document.getElementById(id)?.value);
    return Number.isFinite(v) ? v : fb;
  };
  const rawRoll = parseFloat(document.getElementById('lock-d100-input')?.value);
  const chosenPreset = valStr('lock-preset', base.lockPreset);

  if (presetChanged && chosenPreset !== 'custom' && LOCK_PRESET_PROFILES[chosenPreset]) {
    const p = LOCK_PRESET_PROFILES[chosenPreset];
    return normalizeLockpickingState(Object.assign({}, base, {
      lockPreset: p.key,
      lockName: p.label,
      mechanism: p.mechanism,
      pinCount: p.pinCount,
      securityPins: p.securityPins,
      tolerance: p.tolerance,
      keyway: p.keyway,
      bitting: p.bitting,
      condition: p.condition,
      shielding: p.shielding,
      notes: '',
      progressPct: 0,
      attempts: 0,
      elapsedTotalSec: 0,
      falseSetActive: false,
      jammed: false,
      opened: false,
      lastRollOutcome: null
    }));
  }

  const next = normalizeLockpickingState(Object.assign({}, base, {
    lockPreset: chosenPreset,
    lockName: valStr('lock-name', base.lockName),
    mechanism: valStr('lock-mechanism', base.mechanism),
    pinCount: valNum('lock-pin-count', base.pinCount),
    securityPins: valStr('lock-security-pins', base.securityPins),
    tolerance: valStr('lock-tolerance', base.tolerance),
    keyway: valStr('lock-keyway', base.keyway),
    bitting: valStr('lock-bitting', base.bitting),
    condition: valStr('lock-condition', base.condition),
    shielding: valStr('lock-shielding', base.shielding),
    method: valStr('lock-method', base.method),
    toolQuality: valStr('lock-tool', base.toolQuality),
    operatorSkill: valNum('lock-skill', base.operatorSkill),
    tempo: valStr('lock-tempo', base.tempo),
    access: valStr('lock-access', base.access),
    stress: valStr('lock-stress', base.stress),
    attemptWindowSec: valNum('lock-window', base.attemptWindowSec),
    d100Roll: Number.isFinite(rawRoll) ? rawRoll : null
  }));

  if (next.lockPreset !== 'custom' && LOCK_PRESET_PROFILES[next.lockPreset]) {
    const p = LOCK_PRESET_PROFILES[next.lockPreset];
    if (
      next.mechanism !== p.mechanism ||
      next.pinCount !== p.pinCount ||
      next.securityPins !== p.securityPins ||
      next.tolerance !== p.tolerance ||
      next.keyway !== p.keyway ||
      next.bitting !== p.bitting ||
      next.condition !== p.condition ||
      next.shielding !== p.shielding
    ) {
      next.lockPreset = 'custom';
    }
  }
  return next;
}

export function renderLockpickingAiState({ hasKey, model, statusMsg = '', statusKind = '', busy = false }) {
  const badge = document.getElementById('lock-ai-key-status');
  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'gemini'})` : 'API Key Needed';
    badge.classList.toggle('is-ready', Boolean(hasKey));
  }
  const btnFill = document.getElementById('btn-lock-ai-fill');
  if (btnFill) {
    btnFill.disabled = Boolean(busy);
    btnFill.textContent = busy ? 'Analyzing...' : 'Autofill Lock';
  }
  const statusEl = document.getElementById('lock-ai-status');
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.toggle('is-ok', statusKind === 'ok');
    statusEl.classList.toggle('is-err', statusKind === 'err');
  }
}

export function renderLockpickingModal(lockState) {
  const modal = document.getElementById('lockpicking-modal');
  if (!modal) return null;
  ensureLockSelectsPopulated();
  const s = normalizeLockpickingState(lockState);
  const mechSpec = LOCK_MECHANISM_PRESETS[s.mechanism] || LOCK_MECHANISM_PRESETS.pin_tumbler;

  const setField = (id, value) => {
    const el = document.getElementById(id);
    if (!el || document.activeElement === el) return;
    el.value = value === null || value === undefined ? '' : String(value);
  };

  setField('lock-preset', s.lockPreset);
  setField('lock-name', s.lockName);
  setField('lock-mechanism', s.mechanism);
  const pinInput = document.getElementById('lock-pin-count');
  if (pinInput) pinInput.max = String(mechSpec.maxPins || 8);
  setField('lock-pin-count', s.pinCount);
  const pinLbl = document.getElementById('lock-pin-count-lbl');
  if (pinLbl) {
    pinLbl.textContent = mechSpec.key === 'safe_dial'
      ? 'Wheel Pack Count (Wheels)'
      : mechSpec.key === 'disc_detainer'
        ? 'Rotating Discs'
        : mechSpec.key === 'lever_tumbler'
          ? 'Brass Levers'
          : mechSpec.key === 'warded'
            ? 'Wards / Bridges'
            : 'Pins / Stacks';
  }
  setField('lock-security-pins', s.securityPins);
  setField('lock-tolerance', s.tolerance);
  setField('lock-keyway', s.keyway);
  setField('lock-bitting', s.bitting);
  setField('lock-condition', s.condition);
  setField('lock-shielding', s.shielding);
  setField('lock-method', s.method);
  setField('lock-tool', s.toolQuality);
  setField('lock-window', s.attemptWindowSec);
  setField('lock-skill', s.operatorSkill);
  setField('lock-tempo', s.tempo);
  setField('lock-access', s.access);
  setField('lock-stress', s.stress);
  setField('lock-d100-input', s.d100Roll ?? '');

  const out = evaluateLockpickingScenario(s);

  const progLbl = document.getElementById('lock-prog-label');
  if (progLbl) {
    progLbl.textContent =
      `${s.lockName} • Progress: ${s.progressPct}% • Attempt #${s.attempts} • Elapsed ${s.elapsedTotalSec.toFixed(1)}s`;
  }
  const specNoteEl = document.getElementById('lock-spec-note');
  if (specNoteEl) {
    specNoteEl.textContent = s.notes || out.summaryNote || '—';
  }
  const progFlags = document.getElementById('lock-prog-flags');
  if (progFlags) {
    const fl = [];
    if (s.opened) fl.push('OPENED');
    if (s.jammed) fl.push('JAMMED (Broken Tip)');
    if (s.falseSetActive) fl.push('False Set Active (+Bonus)');
    if (fl.length === 0) fl.push(s.progressPct > 0 ? 'Pins Partially Set' : 'Fresh Lock');
    progFlags.textContent = fl.join(' • ');
    progFlags.style.color = s.opened ? '#3fb950' : s.jammed ? '#ff6b6b' : s.falseSetActive ? '#fde047' : '';
  }
  const progFill = document.getElementById('lock-prog-fill');
  if (progFill) {
    progFill.style.width = s.progressPct + '%';
    progFill.style.backgroundColor = s.opened ? '#3fb950' : s.jammed ? '#d9534f' : '#d99b38';
  }
  document.getElementById('btn-lock-clear-jam')?.classList.toggle('hidden', !s.jammed);

  const openEl = document.getElementById('lock-out-open-pct');
  if (openEl) {
    openEl.textContent = out.compatible
      ? `${out.openPct}% Open (${s.attemptWindowSec}s)`
      : '0% (Blocked)';
    openEl.style.color = !out.compatible ? '#ff6b6b' : out.openPct >= 65 ? '#3fb950' : out.openPct >= 30 ? '#fde047' : '#ff807c';
  }
  const timeEl = document.getElementById('lock-out-time');
  if (timeEl) {
    timeEl.textContent = out.compatible
      ? `Expected: ${out.expectedTimeSec}s • 90% Conf: ${out.p90TimeSec}s`
      : 'Incompatible or Jammed';
  }
  const sumEl = document.getElementById('lock-out-summary');
  if (sumEl) sumEl.textContent = out.summaryNote || out.incompatReason || '—';

  const noiseEl = document.getElementById('lock-out-noise-db');
  if (noiseEl) {
    noiseEl.textContent = `${out.noiseDb1m} dB @ 1 m`;
    noiseEl.style.color = out.noiseDb1m >= 75 ? '#ff6b6b' : out.noiseDb1m >= 50 ? '#fde047' : '#3fb950';
  }
  const risksEl = document.getElementById('lock-out-risks');
  if (risksEl) {
    risksEl.textContent = out.compatible
      ? `Snap/Jam: ${out.snapPct}% • Slip/Overset: ${out.slipPct}%`
      : '—';
  }
  const hintEl = document.getElementById('lock-out-noise-hint');
  if (hintEl) hintEl.textContent = out.audibleHint || '—';

  const bandsEl = document.getElementById('lock-out-bands');
  if (bandsEl) {
    if (!out.compatible) {
      bandsEl.textContent = 'Cannot Pick';
    } else {
      const fEnd = out.openPct + out.falseSetPct;
      const sEnd = fEnd + out.slipPct;
      bandsEl.textContent =
        `1–${out.openPct} Open | ${out.openPct + 1}–${fEnd} Prog` +
        (out.slipPct > 0 ? ` | –${sEnd} Slip` : '') +
        (out.snapPct > 0 ? ` | >${sEnd} Snap` : '');
    }
  }

  const rollBtn = document.getElementById('btn-lock-roll');
  if (rollBtn) rollBtn.disabled = !out.compatible || s.opened;

  const compatEl = document.getElementById('lock-compat-note');
  if (compatEl) {
    compatEl.textContent = out.incompatReason || out.summaryNote || '';
    compatEl.style.color = !out.compatible ? '#ff807c' : '';
  }

  const badgeEl = document.getElementById('lock-verdict-badge');
  if (badgeEl) {
    badgeEl.textContent = s.opened ? 'Lock Opened!' : out.verdictTitle;
    badgeEl.style.color = s.opened || out.verdictKind === 'high'
      ? '#3fb950'
      : out.verdictKind === 'marginal'
        ? '#fde047'
        : '#ff6b6b';
  }

  const rollResEl = document.getElementById('lock-out-roll-result');
  if (rollResEl) {
    if (s.lastRollOutcome) {
      const lr = s.lastRollOutcome;
      rollResEl.textContent = `d100=${lr.roll} (${lr.timeSpentSec}s) → ${lr.label} ${lr.detail}`;
      rollResEl.style.color = lr.kind === 'opened' ? '#3fb950' : lr.kind === 'progress' ? '#fde047' : '#ff6b6b';
    } else {
      rollResEl.textContent = 'Click Roll Attempt (or enter d100) to resolve attempt & track progress.';
      rollResEl.style.color = '';
    }
  }
  return out;
}
