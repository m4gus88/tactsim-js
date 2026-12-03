import {
  HOTWIRE_VEHICLE_PRESETS,
  HOTWIRE_IMMO_PRESETS,
  HOTWIRE_STEERING_PRESETS,
  HOTWIRE_SHROUD_PRESETS,
  HOTWIRE_WIRING_PRESETS,
  HOTWIRE_ALARM_PRESETS,
  HOTWIRE_METHOD_PRESETS,
  HOTWIRE_TOOL_PRESETS,
  HOTWIRE_TEMPO_PRESETS,
  HOTWIRE_LIGHT_PRESETS,
  HOTWIRE_STRESS_PRESETS,
  HOTWIRE_FOB_BARRIER_PRESETS,
  HOTWIRE_FOB_STATE_PRESETS,
  normalizeHotwiringState,
  evaluateHotwiringScenario
} from '../hotwiring.js';

let hwSelectsPopulated = false;

function fillSelectFromMap(id, mapObj) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureHotwireSelectsPopulated() {
  if (hwSelectsPopulated) return;
  if (!document.getElementById('hw-preset')) return;
  fillSelectFromMap('hw-preset', HOTWIRE_VEHICLE_PRESETS);
  fillSelectFromMap('hw-immobilizer', HOTWIRE_IMMO_PRESETS);
  fillSelectFromMap('hw-steering-lock', HOTWIRE_STEERING_PRESETS);
  fillSelectFromMap('hw-shroud', HOTWIRE_SHROUD_PRESETS);
  fillSelectFromMap('hw-wiring', HOTWIRE_WIRING_PRESETS);
  fillSelectFromMap('hw-alarm', HOTWIRE_ALARM_PRESETS);
  fillSelectFromMap('hw-method', HOTWIRE_METHOD_PRESETS);
  fillSelectFromMap('hw-tool', HOTWIRE_TOOL_PRESETS);
  fillSelectFromMap('hw-tempo', HOTWIRE_TEMPO_PRESETS);
  fillSelectFromMap('hw-lighting', HOTWIRE_LIGHT_PRESETS);
  fillSelectFromMap('hw-stress', HOTWIRE_STRESS_PRESETS);
  fillSelectFromMap('hw-fob-barrier', HOTWIRE_FOB_BARRIER_PRESETS);
  fillSelectFromMap('hw-fob-state', HOTWIRE_FOB_STATE_PRESETS);
  hwSelectsPopulated = true;
}

export function readHotwiringModalInputs(prevState = null, { presetChanged = false } = {}) {
  const base = normalizeHotwiringState(prevState);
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

  const chosenPreset = valStr('hw-preset', base.vehiclePreset);
  if (presetChanged && chosenPreset !== 'custom' && HOTWIRE_VEHICLE_PRESETS[chosenPreset]) {
    const p = HOTWIRE_VEHICLE_PRESETS[chosenPreset];
    return normalizeHotwiringState(Object.assign({}, base, {
      vehiclePreset: p.key,
      vehicleName: p.vehicleName,
      immobilizer: p.immobilizer,
      steeringLock: p.steeringLock,
      shroudAccess: p.shroudAccess,
      wiringCondition: p.wiringCondition,
      alarmType: p.alarmType,
      hiddenKillSwitch: Boolean(p.hiddenKillSwitch),
      telematicsGps: Boolean(p.telematicsGps),
      notes: p.notes || '',
      progressPct: 0,
      attempts: 0,
      elapsedTotalSec: 0,
      steeringCleared: p.steeringLock === 'none',
      alarmTripped: false,
      alarmDisarmed: false,
      fuseBlown: false,
      lockoutSec: 0,
      started: false,
      driveable: false,
      noRestartWarn: false,
      d100Roll: null,
      lastRollOutcome: null
    }));
  }

  const rawRoll = parseFloat(document.getElementById('hw-d100-input')?.value);
  const nextSteeringLock = valStr('hw-steering-lock', base.steeringLock);
  const nextSteeringCleared = (base.steeringLock === 'none' && nextSteeringLock !== 'none')
    ? false
    : valChk('hw-steering-cleared-chk', base.steeringCleared);
  const next = normalizeHotwiringState(Object.assign({}, base, {
    vehiclePreset: chosenPreset,
    vehicleName: valStr('hw-vehicle-name', base.vehicleName),
    immobilizer: valStr('hw-immobilizer', base.immobilizer),
    steeringLock: nextSteeringLock,
    shroudAccess: valStr('hw-shroud', base.shroudAccess),
    wiringCondition: valStr('hw-wiring', base.wiringCondition),
    alarmType: valStr('hw-alarm', base.alarmType),
    hiddenKillSwitch: valChk('hw-kill-switch', base.hiddenKillSwitch),
    telematicsGps: valChk('hw-telematics', base.telematicsGps),
    method: valStr('hw-method', base.method),
    toolQuality: valStr('hw-tool', base.toolQuality),
    attemptWindowSec: valNum('hw-window', base.attemptWindowSec),
    fobDistanceM: valNum('hw-fob-dist', base.fobDistanceM),
    fobBarrier: valStr('hw-fob-barrier', base.fobBarrier),
    fobState: valStr('hw-fob-state', base.fobState),
    operatorSkill: valNum('hw-skill', base.operatorSkill),
    tempo: valStr('hw-tempo', base.tempo),
    lighting: valStr('hw-lighting', base.lighting),
    stress: valStr('hw-stress', base.stress),
    steeringCleared: nextSteeringCleared,
    alarmDisarmed: valChk('hw-alarm-disarmed-chk', base.alarmDisarmed),
    d100Roll: Number.isFinite(rawRoll) ? rawRoll : null
  }));

  if (next.vehiclePreset !== 'custom' && HOTWIRE_VEHICLE_PRESETS[next.vehiclePreset]) {
    const p = HOTWIRE_VEHICLE_PRESETS[next.vehiclePreset];
    if (
      next.immobilizer !== p.immobilizer ||
      next.steeringLock !== p.steeringLock ||
      next.shroudAccess !== p.shroudAccess ||
      next.wiringCondition !== p.wiringCondition ||
      next.alarmType !== p.alarmType ||
      next.hiddenKillSwitch !== Boolean(p.hiddenKillSwitch) ||
      next.telematicsGps !== Boolean(p.telematicsGps)
    ) {
      next.vehiclePreset = 'custom';
    }
  }
  return next;
}

export function renderHotwiringAiState({ hasKey, model, statusMsg = '', statusKind = '', busy = false }) {
  const badge = document.getElementById('hw-ai-key-status');
  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'gemini'})` : 'API Key Needed';
    badge.classList.toggle('is-ready', Boolean(hasKey));
  }
  const btnFill = document.getElementById('btn-hw-ai-fill');
  if (btnFill) {
    btnFill.disabled = Boolean(busy);
    btnFill.textContent = busy ? 'Analyzing...' : 'Autofill Vehicle';
  }
  const statusEl = document.getElementById('hw-ai-status');
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.toggle('is-ok', statusKind === 'ok');
    statusEl.classList.toggle('is-err', statusKind === 'err');
  }
}

export function renderHotwiringModal(hwState) {
  const modal = document.getElementById('hotwiring-modal');
  if (!modal) return null;
  ensureHotwireSelectsPopulated();
  const s = normalizeHotwiringState(hwState);

  const setField = (id, value) => {
    const el = document.getElementById(id);
    if (!el || document.activeElement === el) return;
    if (el.type === 'checkbox') el.checked = Boolean(value);
    else el.value = value === null || value === undefined ? '' : String(value);
  };

  setField('hw-preset', s.vehiclePreset);
  setField('hw-vehicle-name', s.vehicleName);
  setField('hw-immobilizer', s.immobilizer);
  setField('hw-steering-lock', s.steeringLock);
  setField('hw-shroud', s.shroudAccess);
  setField('hw-wiring', s.wiringCondition);
  setField('hw-alarm', s.alarmType);
  setField('hw-kill-switch', s.hiddenKillSwitch);
  setField('hw-telematics', s.telematicsGps);
  setField('hw-method', s.method);
  setField('hw-tool', s.toolQuality);
  setField('hw-window', s.attemptWindowSec);
  setField('hw-fob-dist', s.fobDistanceM);
  setField('hw-fob-barrier', s.fobBarrier);
  setField('hw-fob-state', s.fobState);
  setField('hw-skill', s.operatorSkill);
  setField('hw-tempo', s.tempo);
  setField('hw-lighting', s.lighting);
  setField('hw-stress', s.stress);
  setField('hw-steering-cleared-chk', s.steeringCleared);
  const steerChk = document.getElementById('hw-steering-cleared-chk');
  if (steerChk) steerChk.disabled = s.steeringLock === 'none';
  setField('hw-alarm-disarmed-chk', s.alarmDisarmed);
  const alarmChk = document.getElementById('hw-alarm-disarmed-chk');
  if (alarmChk) alarmChk.disabled = s.alarmType === 'none';
  setField('hw-d100-input', s.d100Roll ?? '');

  document.getElementById('hw-relay-fields')?.classList.toggle('hidden', s.method !== 'rf_relay');

  const out = evaluateHotwiringScenario(s);

  const progLbl = document.getElementById('hw-prog-label');
  if (progLbl) {
    progLbl.textContent = `${s.vehicleName} • Progress: ${s.progressPct}% • Attempt #${s.attempts} • Elapsed ${s.elapsedTotalSec.toFixed(1)}s`;
  }
  const progFlags = document.getElementById('hw-prog-flags');
  if (progFlags) {
    const fl = [];
    if (s.driveable) fl.push(s.noRestartWarn ? 'DRIVEABLE (No Restart!)' : 'ENGINE RUNNING — DRIVEABLE');
    else if (s.started && !s.steeringCleared) fl.push('ENGINE RUNNING (Steering Locked!)');
    if (s.fuseBlown) fl.push('FUSE BLOWN');
    if (s.lockoutSec > 0) fl.push(`IMMO LOCKOUT (${s.lockoutSec}s)`);
    if (s.alarmTripped) fl.push('ALARM BLARING!');
    else if (s.alarmDisarmed && s.alarmType !== 'none') fl.push('Alarm Disarmed');
    if (fl.length === 0) fl.push(s.progressPct > 0 ? 'Partial Bypass Active' : 'Fresh Vehicle');
    progFlags.textContent = fl.join(' • ');
    progFlags.style.color = s.driveable
      ? '#3fb950'
      : (s.fuseBlown || s.lockoutSec > 0 || s.alarmTripped)
        ? '#ff6b6b'
        : s.started
          ? '#fde047'
          : '';
  }

  const progFill = document.getElementById('hw-prog-fill');
  if (progFill) {
    progFill.style.width = s.progressPct + '%';
    progFill.style.backgroundColor = s.driveable
      ? '#3fb950'
      : (s.fuseBlown || s.lockoutSec > 0 || s.alarmTripped)
        ? '#d9534f'
        : '#d99b38';
  }

  const noteEl = document.getElementById('hw-vehicle-note');
  if (noteEl) {
    noteEl.textContent = s.notes || out.summaryNote || '—';
  }

  document.getElementById('btn-hw-fix-fuse')?.classList.toggle('hidden', !s.fuseBlown);
  document.getElementById('btn-hw-wait-lockout')?.classList.toggle('hidden', !(s.lockoutSec > 0));
  document.getElementById('btn-hw-cut-alarm')?.classList.toggle('hidden', !s.alarmTripped);

  const succEl = document.getElementById('hw-out-success-pct');
  if (succEl) {
    succEl.textContent = out.compatible
      ? `${out.successPct}% ${out.isSteeringOnly ? 'Unlock Wheel' : 'Bypass'} (${s.attemptWindowSec}s)`
      : '0% (Blocked)';
    succEl.style.color = !out.compatible ? '#ff6b6b' : out.successPct >= 65 ? '#3fb950' : out.successPct >= 30 ? '#fde047' : '#ff807c';
  }
  const timeEl = document.getElementById('hw-out-time');
  if (timeEl) {
    timeEl.textContent = out.compatible
      ? `Expected: ${out.expectedTimeSec}s • 90% Conf: ${out.p90TimeSec}s`
      : 'Resolve blocker or change method';
  }
  const sumEl = document.getElementById('hw-out-summary');
  if (sumEl) sumEl.textContent = out.summaryNote || out.incompatReason || '—';

  const noiseEl = document.getElementById('hw-out-noise-db');
  if (noiseEl) {
    noiseEl.textContent = `${out.noiseDb1m} dB @ 1 m`;
    noiseEl.style.color = out.noiseDb1m >= 80 ? '#ff6b6b' : out.noiseDb1m >= 50 ? '#fde047' : '#3fb950';
  }
  const risksEl = document.getElementById('hw-out-risks');
  if (risksEl) {
    risksEl.textContent = out.compatible
      ? `Alarm: ${out.alarmBandPct}% • Fault/Lockout: ${out.complicationPct}%`
      : '—';
  }
  const hintEl = document.getElementById('hw-out-noise-hint');
  if (hintEl) hintEl.textContent = out.audibleHint || '—';

  const bandsEl = document.getElementById('hw-out-bands');
  if (bandsEl) {
    if (!out.compatible) {
      bandsEl.textContent = 'Cannot Bypass';
    } else {
      const pEnd = out.successPct + out.progressBandPct;
      const cEnd = pEnd + out.complicationPct;
      bandsEl.textContent =
        `1–${out.successPct} ${out.isSteeringOnly ? 'Free' : 'Start'}` +
        (out.progressBandPct > 0 ? ` | –${pEnd} Prog` : '') +
        (out.complicationPct > 0 ? ` | –${cEnd} Fault` : '') +
        (out.alarmBandPct > 0 ? ` | >${cEnd} Alarm` : '');
    }
  }

  const rollBtn = document.getElementById('btn-hw-roll');
  if (rollBtn) rollBtn.disabled = !out.compatible || s.driveable;

  const compatEl = document.getElementById('hw-compat-note');
  if (compatEl) {
    compatEl.textContent = out.incompatReason || out.summaryNote || '';
    compatEl.style.color = !out.compatible ? '#ff807c' : '';
  }

  const badgeEl = document.getElementById('hw-verdict-badge');
  if (badgeEl) {
    badgeEl.textContent = s.driveable ? 'Vehicle Running!' : out.verdictTitle;
    badgeEl.style.color = s.driveable || out.verdictKind === 'high'
      ? '#3fb950'
      : out.verdictKind === 'marginal'
        ? '#fde047'
        : '#ff6b6b';
  }

  const rollResEl = document.getElementById('hw-out-roll-result');
  if (rollResEl) {
    if (s.lastRollOutcome) {
      const lr = s.lastRollOutcome;
      rollResEl.textContent = `d100=${lr.roll} (${lr.timeSpentSec}s) → ${lr.label} ${lr.detail}`;
      rollResEl.style.color = lr.kind === 'driveable'
        ? '#3fb950'
        : (lr.kind === 'progress' || lr.kind === 'started_locked')
          ? '#fde047'
          : '#ff6b6b';
    } else {
      rollResEl.textContent = 'Click Roll Attempt (or enter d100) to resolve bypass & track vehicle state.';
      rollResEl.style.color = '';
    }
  }

  return out;
}
