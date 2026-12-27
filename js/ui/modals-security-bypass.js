import {
  SEC_SENSOR_TYPES,
  SEC_SUPERVISION_TIERS,
  SEC_BACKUP_POWER,
  SEC_ALARM_MODES,
  SEC_BYPASS_METHODS,
  SEC_TOOL_TIERS,
  SEC_LIGHT_CONDITIONS,
  SEC_TARGET_PRESETS,
  normalizeSecurityBypassState,
  evaluateSecurityBypassScenario
} from '../security-bypass.js';

let secSelectsPopulated = false;

function fillSelectFromMap(id, mapObj) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureSecurityBypassSelectsPopulated() {
  if (secSelectsPopulated) return;
  if (!document.getElementById('sec-preset')) return;
  fillSelectFromMap('sec-preset', SEC_TARGET_PRESETS);
  fillSelectFromMap('sec-sensor-type', SEC_SENSOR_TYPES);
  fillSelectFromMap('sec-supervision', SEC_SUPERVISION_TIERS);
  fillSelectFromMap('sec-backup-power', SEC_BACKUP_POWER);
  fillSelectFromMap('sec-alarm-mode', SEC_ALARM_MODES);
  fillSelectFromMap('sec-light', SEC_LIGHT_CONDITIONS);
  fillSelectFromMap('sec-method', SEC_BYPASS_METHODS);
  fillSelectFromMap('sec-tool-tier', SEC_TOOL_TIERS);
  secSelectsPopulated = true;
}

export function readSecurityBypassModalInputs(prevState = null, { presetChanged = false } = {}) {
  const base = normalizeSecurityBypassState(prevState);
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

  const chosenPreset = valStr('sec-preset', base.targetPreset);
  if (presetChanged && chosenPreset !== 'custom' && SEC_TARGET_PRESETS[chosenPreset]) {
    const p = SEC_TARGET_PRESETS[chosenPreset];
    return normalizeSecurityBypassState(Object.assign({}, base, {
      targetPreset: p.key,
      targetName: p.targetName,
      sensorType: p.sensorType,
      supervision: p.supervision,
      backupPower: p.backupPower,
      alarmMode: p.alarmMode,
      ambientTempC: p.ambientTempC,
      subjectSurfaceTempC: p.subjectSurfaceTempC,
      rangeM: p.rangeM,
      crossingWidthM: p.crossingWidthM,
      crossingSpeedMs: p.crossingSpeedMs,
      sweepWindowSec: p.sweepWindowSec,
      weightThresholdKg: p.weightThresholdKg,
      lightCondition: p.lightCondition,
      hasThermalBaffle: p.hasThermalBaffle,
      method: p.recommendedMethod || base.method,
      mappedRecon: false,
      bypassProgressPct: 0,
      alarmTriggered: false,
      bypassed: false,
      elapsedSec: 0,
      attempts: 0,
      notes: p.notes || '',
      lastRollOutcome: null
    }));
  }

  const next = normalizeSecurityBypassState(Object.assign({}, base, {
    targetPreset: chosenPreset,
    targetName: valStr('sec-name', base.targetName),
    sensorType: valStr('sec-sensor-type', base.sensorType),
    supervision: valStr('sec-supervision', base.supervision),
    backupPower: valStr('sec-backup-power', base.backupPower),
    alarmMode: valStr('sec-alarm-mode', base.alarmMode),
    lightCondition: valStr('sec-light', base.lightCondition),
    method: valStr('sec-method', base.method),
    toolTier: valStr('sec-tool-tier', base.toolTier),
    operatorSkill: valNum('sec-skill', base.operatorSkill),
    operatorAgility: valNum('sec-agility', base.operatorAgility),
    operatorMassKg: valNum('sec-mass', base.operatorMassKg),
    weightThresholdKg: valNum('sec-weight-thresh', base.weightThresholdKg),
    ambientTempC: valNum('sec-amb-temp', base.ambientTempC),
    subjectSurfaceTempC: valNum('sec-subj-temp', base.subjectSurfaceTempC),
    rangeM: valNum('sec-range', base.rangeM),
    crossingWidthM: valNum('sec-width', base.crossingWidthM),
    crossingSpeedMs: valNum('sec-speed', base.crossingSpeedMs),
    sweepWindowSec: valNum('sec-sweep-window', base.sweepWindowSec),
    hasThermalBaffle: valChk('sec-thermal-baffle', base.hasThermalBaffle),
    underFire: valChk('sec-under-fire', base.underFire)
  }));

  if (next.targetPreset !== 'custom' && SEC_TARGET_PRESETS[next.targetPreset]) {
    const p = SEC_TARGET_PRESETS[next.targetPreset];
    if (
      next.sensorType !== p.sensorType ||
      next.supervision !== p.supervision ||
      next.backupPower !== p.backupPower ||
      next.alarmMode !== p.alarmMode
    ) {
      next.targetPreset = 'custom';
    }
  }
  return next;
}

export function renderSecurityBypassAiState({ hasKey, model, statusMsg = '', statusKind = '', busy = false }) {
  const badge = document.getElementById('sec-ai-key-status');
  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'gemini'})` : 'API Key Needed';
    badge.classList.toggle('is-ready', Boolean(hasKey));
  }
  const btnFill = document.getElementById('btn-sec-ai-fill');
  if (btnFill) {
    btnFill.disabled = Boolean(busy);
    btnFill.textContent = busy ? 'Analyzing...' : 'Autofill Sensor';
  }
  const statusEl = document.getElementById('sec-ai-status');
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.toggle('is-ok', statusKind === 'ok');
    statusEl.classList.toggle('is-err', statusKind === 'err');
  }
}

export function renderSecurityBypassModal(secState) {
  const modal = document.getElementById('security-bypass-modal');
  if (!modal) return null;
  ensureSecurityBypassSelectsPopulated();
  const s = normalizeSecurityBypassState(secState);

  const setField = (id, value) => {
    const el = document.getElementById(id);
    if (!el || document.activeElement === el) return;
    if (el.type === 'checkbox') el.checked = Boolean(value);
    else el.value = value === null || value === undefined ? '' : String(value);
  };

  setField('sec-preset', s.targetPreset);
  setField('sec-name', s.targetName);
  setField('sec-sensor-type', s.sensorType);
  setField('sec-supervision', s.supervision);
  setField('sec-backup-power', s.backupPower);
  setField('sec-alarm-mode', s.alarmMode);
  setField('sec-light', s.lightCondition);
  setField('sec-method', s.method);
  setField('sec-tool-tier', s.toolTier);
  setField('sec-skill', s.operatorSkill);
  setField('sec-agility', s.operatorAgility);
  setField('sec-mass', s.operatorMassKg);
  setField('sec-weight-thresh', s.weightThresholdKg);
  setField('sec-amb-temp', s.ambientTempC);
  setField('sec-subj-temp', s.subjectSurfaceTempC);
  setField('sec-range', s.rangeM);
  setField('sec-width', s.crossingWidthM);
  setField('sec-speed', s.crossingSpeedMs);
  setField('sec-sweep-window', s.sweepWindowSec);
  setField('sec-thermal-baffle', s.hasThermalBaffle);
  setField('sec-under-fire', s.underFire);

  // Contextual visibility of sensor-specific rows
  const isThermal = s.sensorType === 'pir_motion' || s.sensorType === 'dual_tech_mw' || s.sensorType === 'cctv_thermal';
  const isCamera = s.sensorType === 'cctv_optical' || s.sensorType === 'cctv_thermal';
  const isPressure = s.sensorType === 'pressure_seismic';
  document.getElementById('sec-temp-row')?.classList.toggle('hidden', !isThermal);
  document.getElementById('sec-subj-temp-row')?.classList.toggle('hidden', !isThermal);
  document.getElementById('sec-sweep-row')?.classList.toggle('hidden', !isCamera);
  document.getElementById('sec-mass-row')?.classList.toggle('hidden', !isPressure);
  document.getElementById('sec-weight-thresh-row')?.classList.toggle('hidden', !isPressure);

  const out = evaluateSecurityBypassScenario(s);
  const toneColor = (tone) => (tone === 'ok' ? '#3fb950' : tone === 'warn' ? '#fde047' : '#ff6b6b');

  const badgeEl = document.getElementById('sec-verdict-badge');
  if (badgeEl) {
    badgeEl.textContent = out.verdict;
    badgeEl.style.color = toneColor(out.verdictTone);
  }

  const progLabel = document.getElementById('sec-prog-label');
  if (progLabel) {
    progLabel.textContent = `${s.targetName} • Progress ${s.bypassProgressPct}% • Elapsed ${s.elapsedSec}s (${s.attempts} step${s.attempts === 1 ? '' : 's'})${s.mappedRecon ? ' • [Mapped +14%]' : ''}`;
  }

  const alarmSpec = SEC_ALARM_MODES[s.alarmMode];
  const flagsEl = document.getElementById('sec-status-flags');
  if (flagsEl) {
    if (s.alarmTriggered) {
      flagsEl.textContent = `ALARM TRIPPED (${alarmSpec.shortLabel})`;
      flagsEl.style.color = '#ff6b6b';
    } else if (s.bypassed) {
      flagsEl.textContent = 'BYPASSED • PASSAGE CLEAR';
      flagsEl.style.color = '#3fb950';
    } else {
      flagsEl.textContent = s.mappedRecon ? 'ARMED • RECON MAPPED' : 'ARMED • COVERT';
      flagsEl.style.color = s.mappedRecon ? '#fde047' : '#9aa7b8';
    }
  }

  const progFill = document.getElementById('sec-prog-fill');
  if (progFill) {
    progFill.style.width = `${Math.min(100, Math.max(0, s.bypassProgressPct))}%`;
    progFill.style.backgroundColor = s.alarmTriggered ? '#d9534f' : s.bypassed ? '#3fb950' : '#4e8cff';
  }

  const noteEl = document.getElementById('sec-device-note');
  if (noteEl) {
    const sensSpec = SEC_SENSOR_TYPES[s.sensorType];
    noteEl.textContent = s.notes || sensSpec?.desc || '—';
  }

  // Card 1: Bypass Odds & Hard Gates
  const pctEl = document.getElementById('sec-out-pct');
  if (pctEl) {
    pctEl.textContent = out.blockedReason ? 'BLOCKED (0%)' : `${out.chancePct}% Bypass`;
    pctEl.style.color = out.blockedReason ? '#ff6b6b' : out.chancePct >= 65 ? '#3fb950' : out.chancePct >= 42 ? '#fde047' : '#ff6b6b';
  }
  const stepEl = document.getElementById('sec-out-step');
  if (stepEl) {
    stepEl.textContent = `Step: ${out.stepSec}s • Progress Gain: +${out.progressGainPct}%`;
  }
  const factorsEl = document.getElementById('sec-out-factors');
  if (factorsEl) {
    factorsEl.textContent = out.blockedReason || out.factors.join(' • ');
    factorsEl.style.color = out.blockedReason ? '#ff6b6b' : '';
  }

  // Card 2: Sensor Physics & Trip Risk
  const tripEl = document.getElementById('sec-out-trip');
  if (tripEl) {
    tripEl.textContent = out.blockedReason ? 'Gate Blocked' : `${out.netTripRiskPct}% Net Alarm Risk`;
    tripEl.style.color = out.blockedReason ? '#ff6b6b' : out.netTripRiskPct >= 30 ? '#ff6b6b' : out.netTripRiskPct >= 14 ? '#fde047' : '#3fb950';
  }
  const physEl = document.getElementById('sec-out-physics');
  if (physEl) {
    physEl.textContent = out.physicsLabel;
  }
  const warnEl = document.getElementById('sec-out-warnings');
  if (warnEl) {
    if (out.warnings.length > 0) {
      warnEl.textContent = out.warnings[0];
      warnEl.style.color = '#fde047';
    } else {
      warnEl.textContent = `If step fails: ${out.failAlarmRiskPct}% chance to trip ${alarmSpec.shortLabel}.`;
      warnEl.style.color = '';
    }
  }

  // Card 3: Execute Bypass Step
  const stateEl = document.getElementById('sec-out-state');
  if (stateEl) {
    stateEl.textContent = s.alarmTriggered ? 'ALARM TRIPPED' : s.bypassed ? 'BYPASSED' : 'ARMED';
    stateEl.style.color = s.alarmTriggered ? '#ff6b6b' : s.bypassed ? '#3fb950' : '#fde047';
  }
  const gateEl = document.getElementById('sec-out-gate');
  if (gateEl) {
    gateEl.textContent = out.blockedReason
      ? 'Adjust method or tooling to satisfy hardware gate'
      : s.bypassed
        ? 'Sensor bypassed cleanly — team may cross'
        : s.alarmTriggered
          ? `${alarmSpec.label} active — Reset Session for a new zone`
          : `Roll <= ${out.chancePct}% to advance/bypass (${alarmSpec.shortLabel})`;
  }

  const rollBtn = document.getElementById('btn-sec-roll');
  if (rollBtn) {
    rollBtn.disabled = Boolean(out.blockedReason);
  }

  const rollResEl = document.getElementById('sec-out-roll-result');
  if (rollResEl) {
    if (s.lastRollOutcome) {
      rollResEl.textContent = s.lastRollOutcome.summary;
      rollResEl.style.color = s.lastRollOutcome.alarmTripped || s.lastRollOutcome.blocked || !s.lastRollOutcome.success ? '#ff6b6b' : '#3fb950';
    } else {
      rollResEl.textContent = 'Tip: Run Scan & Map Recon first for +14% bonus and near-zero alarm risk.';
      rollResEl.style.color = '';
    }
  }

  return out;
}
