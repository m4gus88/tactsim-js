import {
  COMMS_SYSTEM_PRESETS,
  COMMS_BAND_PRESETS,
  COMMS_ANTENNA_PRESETS,
  COMMS_MODULATION_PRESETS,
  COMMS_TERRAIN_PRESETS,
  COMMS_WEATHER_PRESETS,
  COMMS_JAMMER_PRESETS,
  COMMS_JAMMER_SHIELD_PRESETS,
  COMMS_SIGINT_PRESETS,
  normalizeCommsState,
  evaluateCommsScenario
} from '../comms.js';

let commsSelectsPopulated = false;

function fillSelectFromMap(id, mapObj) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureCommsSelectsPopulated() {
  if (commsSelectsPopulated) return;
  if (!document.getElementById('comms-preset')) return;
  fillSelectFromMap('comms-preset', COMMS_SYSTEM_PRESETS);
  fillSelectFromMap('comms-band', COMMS_BAND_PRESETS);
  fillSelectFromMap('comms-antenna', COMMS_ANTENNA_PRESETS);
  fillSelectFromMap('comms-modulation', COMMS_MODULATION_PRESETS);
  fillSelectFromMap('comms-terrain', COMMS_TERRAIN_PRESETS);
  fillSelectFromMap('comms-weather', COMMS_WEATHER_PRESETS);
  fillSelectFromMap('comms-jammer', COMMS_JAMMER_PRESETS);
  fillSelectFromMap('comms-jammer-shield', COMMS_JAMMER_SHIELD_PRESETS);
  fillSelectFromMap('comms-sigint', COMMS_SIGINT_PRESETS);
  commsSelectsPopulated = true;
}

export function readCommsModalInputs(prevState = null, { presetChanged = false, jammerChanged = false } = {}) {
  const base = normalizeCommsState(prevState);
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

  const chosenPreset = valStr('comms-preset', base.systemPreset);
  if (presetChanged && chosenPreset !== 'custom' && COMMS_SYSTEM_PRESETS[chosenPreset]) {
    const p = COMMS_SYSTEM_PRESETS[chosenPreset];
    return normalizeCommsState(Object.assign({}, base, {
      systemPreset: p.key,
      systemName: p.systemName,
      band: p.band,
      txPowerW: p.txPowerW,
      antenna: p.antenna,
      modulation: p.modulation,
      isDrone: Boolean(p.isDrone),
      droneHasGpsRth: p.key !== 'drone_fpv_combat',
      txHeightM: p.txHeightM,
      rxHeightM: p.rxHeightM,
      notes: p.notes || '',
      lastRollOutcome: null
    }));
  }

  const chosenJammer = valStr('comms-jammer', base.jammerPreset);
  const jamSpec = COMMS_JAMMER_PRESETS[chosenJammer] || COMMS_JAMMER_PRESETS.none;
  const jammerPowerW = jammerChanged ? jamSpec.powerW : valNum('comms-jammer-w', base.jammerPowerW);
  const jammerJamsGps = jammerChanged ? Boolean(jamSpec.jamsGpsDefault) : valChk('comms-jammer-gps', base.jammerJamsGps);

  const chosenMod = valStr('comms-modulation', base.modulation);
  const isDroneChk = valChk('comms-is-drone', base.isDrone);
  const isDrone = chosenMod === 'drone_ctrl_vid' ? true : isDroneChk;
  const rawRoll = parseFloat(document.getElementById('comms-d100-input')?.value);

  const next = normalizeCommsState(Object.assign({}, base, {
    systemPreset: chosenPreset,
    systemName: valStr('comms-name', base.systemName),
    band: valStr('comms-band', base.band),
    txPowerW: valNum('comms-power-w', base.txPowerW),
    antenna: valStr('comms-antenna', base.antenna),
    modulation: chosenMod,
    isDrone,
    droneHasGpsRth: valChk('comms-drone-rth', base.droneHasGpsRth),
    distanceKm: valNum('comms-dist-km', base.distanceKm),
    txHeightM: valNum('comms-tx-height', base.txHeightM),
    rxHeightM: valNum('comms-rx-height', base.rxHeightM),
    terrain: valStr('comms-terrain', base.terrain),
    weather: valStr('comms-weather', base.weather),
    operatorSkill: valNum('comms-skill', base.operatorSkill),
    jammerPreset: chosenJammer,
    jammerPowerW,
    jammerDistKm: valNum('comms-jammer-dist', base.jammerDistKm),
    jammerShield: valStr('comms-jammer-shield', base.jammerShield),
    jammerJamsGps,
    sigintPreset: valStr('comms-sigint', base.sigintPreset),
    sigintDistKm: valNum('comms-sigint-dist', base.sigintDistKm),
    txDurationSec: valNum('comms-tx-dur', base.txDurationSec),
    d100Roll: Number.isFinite(rawRoll) ? rawRoll : null
  }));

  if (next.systemPreset !== 'custom' && COMMS_SYSTEM_PRESETS[next.systemPreset]) {
    const p = COMMS_SYSTEM_PRESETS[next.systemPreset];
    if (
      next.band !== p.band ||
      Math.abs(next.txPowerW - p.txPowerW) > 0.01 ||
      next.antenna !== p.antenna ||
      next.modulation !== p.modulation ||
      next.isDrone !== Boolean(p.isDrone)
    ) {
      next.systemPreset = 'custom';
    }
  }
  return next;
}

export function renderCommsAiState({ hasKey, model, statusMsg = '', statusKind = '', busy = false }) {
  const badge = document.getElementById('comms-ai-key-status');
  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'gemini'})` : 'API Key Needed';
    badge.classList.toggle('is-ready', Boolean(hasKey));
  }
  const btnFill = document.getElementById('btn-comms-ai-fill');
  if (btnFill) {
    btnFill.disabled = Boolean(busy);
    btnFill.textContent = busy ? 'Analyzing...' : 'Autofill System';
  }
  const statusEl = document.getElementById('comms-ai-status');
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.toggle('is-ok', statusKind === 'ok');
    statusEl.classList.toggle('is-err', statusKind === 'err');
  }
}

export function renderCommsModal(commsState) {
  const modal = document.getElementById('comms-modal');
  if (!modal) return null;
  ensureCommsSelectsPopulated();
  const s = normalizeCommsState(commsState);

  const setField = (id, value) => {
    const el = document.getElementById(id);
    if (!el || document.activeElement === el) return;
    if (el.type === 'checkbox') el.checked = Boolean(value);
    else el.value = value === null || value === undefined ? '' : String(value);
  };

  setField('comms-preset', s.systemPreset);
  setField('comms-name', s.systemName);
  setField('comms-band', s.band);
  setField('comms-power-w', s.txPowerW);
  setField('comms-antenna', s.antenna);
  setField('comms-modulation', s.modulation);
  setField('comms-is-drone', s.isDrone);
  setField('comms-drone-rth', s.droneHasGpsRth);
  setField('comms-dist-km', s.distanceKm);
  setField('comms-tx-height', s.txHeightM);
  setField('comms-rx-height', s.rxHeightM);
  setField('comms-terrain', s.terrain);
  setField('comms-weather', s.weather);
  setField('comms-skill', s.operatorSkill);
  setField('comms-jammer', s.jammerPreset);
  setField('comms-jammer-w', s.jammerPowerW);
  setField('comms-jammer-dist', s.jammerDistKm);
  setField('comms-jammer-shield', s.jammerShield);
  setField('comms-jammer-gps', s.jammerJamsGps);
  setField('comms-sigint', s.sigintPreset);
  setField('comms-sigint-dist', s.sigintDistKm);
  setField('comms-tx-dur', s.txDurationSec);
  setField('comms-d100-input', s.d100Roll ?? '');

  document.getElementById('comms-drone-fields')?.classList.toggle('hidden', !s.isDrone);
  document.getElementById('comms-jammer-fields')?.classList.toggle('hidden', s.jammerPreset === 'none');
  document.getElementById('comms-sigint-fields')?.classList.toggle('hidden', s.sigintPreset === 'none');

  const rxLabel = document.getElementById('comms-rx-height-label');
  if (rxLabel) rxLabel.textContent = s.isDrone ? 'Drone Flight Altitude (m)' : 'RX Antenna Height (m)';

  const out = evaluateCommsScenario(s);

  const sumLbl = document.getElementById('comms-summary-label');
  if (sumLbl) {
    sumLbl.textContent = `${s.systemName} • ${out.freqMHz} MHz • ${s.txPowerW} W (${out.txDbm} dBm) • RX ${out.rxSignalDbm} dBm`;
  }

  const flagsEl = document.getElementById('comms-status-flags');
  if (flagsEl) {
    if (out.isDrone && out.droneFailsafe) {
      flagsEl.textContent = out.droneFailsafe.label;
      flagsEl.style.color = out.droneFailsafe.kind === 'high'
        ? '#3fb950'
        : out.droneFailsafe.kind === 'marginal'
          ? '#fde047'
          : '#ff6b6b';
    } else {
      const mSign = out.effectiveMarginDb >= 0 ? '+' : '';
      flagsEl.textContent = `Effective Margin: ${mSign}${out.effectiveMarginDb} dB • Path Loss ${out.pathLossDb} dB`;
      flagsEl.style.color = out.linkVerdictKind === 'high'
        ? '#3fb950'
        : out.linkVerdictKind === 'marginal'
          ? '#fde047'
          : '#ff6b6b';
    }
  }

  const barEl = document.getElementById('comms-margin-fill');
  if (barEl) {
    const pct = Math.min(100, Math.max(4, Math.round(((out.effectiveMarginDb + 20) / 50) * 100)));
    barEl.style.width = `${pct}%`;
    barEl.style.backgroundColor = out.linkVerdictKind === 'high'
      ? '#3fb950'
      : out.linkVerdictKind === 'marginal'
        ? '#d99b38'
        : '#d9534f';
  }

  const noteEl = document.getElementById('comms-system-note');
  if (noteEl) noteEl.textContent = s.notes || out.limitSummary || '—';

  const badgeEl = document.getElementById('comms-verdict-badge');
  if (badgeEl) {
    badgeEl.textContent = out.isDrone && out.droneFailsafe
      ? (out.droneFailsafe.code === 'full_ok' ? 'Drone Link OK' : out.droneFailsafe.code === 'rth' ? 'RTH Failsafe' : out.droneFailsafe.code === 'blind_c2' ? 'Video Lost' : 'C2 Denied')
      : out.linkVerdictTitle;
    badgeEl.style.color = out.linkVerdictKind === 'high'
      ? '#3fb950'
      : out.linkVerdictKind === 'marginal'
        ? '#fde047'
        : '#ff6b6b';
  }

  // Card 1: RF Link Quality & Range
  const linkEl = document.getElementById('comms-out-link');
  if (linkEl) {
    const sign = out.effectiveMarginDb >= 0 ? '+' : '';
    linkEl.textContent = `${out.linkSuccessPct}% Copy (${sign}${out.effectiveMarginDb} dB)`;
    linkEl.style.color = out.linkVerdictKind === 'high'
      ? '#3fb950'
      : out.linkVerdictKind === 'marginal'
        ? '#fde047'
        : '#ff6b6b';
  }
  const rangeEl = document.getElementById('comms-out-range');
  if (rangeEl) {
    const horLabel = out.bandLabel.startsWith('HF')
      ? 'Skywave / NVIS'
      : `Horizon: ${out.radioHorizonKm} km${out.beyondHorizon ? ' (NLOS!)' : ''}`;
    rangeEl.textContent = `Max Clean: ${out.maxUnjammedRangeKm} km • ${horLabel}`;
  }
  const linkDetEl = document.getElementById('comms-out-link-detail');
  if (linkDetEl) {
    if (out.isDrone) {
      const vSign = out.droneVideoMarginDb >= 0 ? '+' : '';
      linkDetEl.textContent = `Video: ${out.droneVideoOk ? 'OK' : 'LOST'} (${vSign}${out.droneVideoMarginDb} dB) • GPS: ${out.droneGpsOk ? 'Locked' : 'DENIED'} • ${out.limitSummary}`;
    } else {
      linkDetEl.textContent = out.limitSummary;
    }
  }

  // Card 2: EW Jamming & Burn-Through
  const jamEl = document.getElementById('comms-out-jam');
  if (jamEl) {
    jamEl.textContent = out.jammerActive ? out.jamStatus : 'No Jammer Active';
    jamEl.style.color = !out.jammerActive
      ? ''
      : out.jamVerdictKind === 'high'
        ? '#3fb950'
        : out.jamVerdictKind === 'marginal'
          ? '#fde047'
          : '#ff6b6b';
  }
  const jamSubEl = document.getElementById('comms-out-jam-sub');
  if (jamSubEl) {
    if (!out.jammerActive) {
      jamSubEl.textContent = `Thermal Margin: ${out.thermalMarginDb >= 0 ? '+' : ''}${out.thermalMarginDb} dB`;
    } else {
      const jsSign = out.jsRatioDb >= 0 ? '+' : '';
      jamSubEl.textContent = `J/S: ${jsSign}${out.jsRatioDb} dB (Resist ${out.jamResistThresholdDb} dB) • Burn-Through: ${out.burnThroughKm} km`;
    }
  }
  const jamDetEl = document.getElementById('comms-out-jam-detail');
  if (jamDetEl) {
    if (!out.jammerActive) {
      jamDetEl.textContent = 'Select an enemy jammer below to compute J/S ratio, FHSS processing gain, and burn-through distance.';
    } else {
      jamDetEl.textContent = out.jamMarginDb < 0
        ? `Jammer overpowers RX (${out.jamRxDbm} dBm). Move within ${out.burnThroughKm} km, switch to FHSS/directional antenna, or use terrain shielding.`
        : `Signal punches through jamming (${out.jamMarginDb >= 0 ? '+' : ''}${out.jamMarginDb} dB jam margin).${s.jammerJamsGps && out.isDrone ? (out.droneGpsOk ? ' GPS holding.' : ' GPS/GNSS DENIED!') : ''}`;
    }
  }

  // Card 3: SIGINT / DF & Roll Result
  const sigEl = document.getElementById('comms-out-sigint');
  if (sigEl) {
    if (!out.sigintActive) {
      sigEl.textContent = 'No SIGINT Threat';
      sigEl.style.color = '';
    } else {
      sigEl.textContent = `DF Lock ${out.dfLockPct}% (±${out.dfCepM} m)`;
      sigEl.style.color = out.sigintVerdictKind === 'high'
        ? '#3fb950'
        : out.sigintVerdictKind === 'marginal'
          ? '#fde047'
          : '#ff6b6b';
    }
  }
  const sigSubEl = document.getElementById('comms-out-sigint-sub');
  if (sigSubEl) {
    sigSubEl.textContent = out.sigintActive
      ? `Intercept: ${out.interceptPct}% • Enemy SNR: ${out.sigintSnrDb >= 0 ? '+' : ''}${out.sigintSnrDb} dB`
      : `Roll <= ${out.linkSuccessPct}% for clean link`;
  }

  const rollResEl = document.getElementById('comms-out-roll-result');
  if (rollResEl) {
    if (s.lastRollOutcome) {
      const lr = s.lastRollOutcome;
      rollResEl.textContent = `d100=${lr.linkRoll} → ${lr.linkLabel}. ${lr.linkDetail}` +
        (out.sigintActive ? ` | SIGINT: ${lr.sigintTag}` : '');
      rollResEl.style.color = lr.linkKind === 'success' && !lr.sigintTriggered
        ? '#3fb950'
        : lr.linkKind === 'fail' || (lr.sigintTriggered && lr.sigintTag.startsWith('DF FIX'))
          ? '#ff6b6b'
          : '#fde047';
    } else {
      rollResEl.textContent = out.sigintActive
        ? out.sigintContentNote
        : 'Click Roll Check (or enter d100) to resolve link reception & SIGINT exposure.';
      rollResEl.style.color = '';
    }
  }

  return out;
}
