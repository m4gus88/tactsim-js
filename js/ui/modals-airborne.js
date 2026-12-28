import {
  AIR_MODES,
  AIR_CANOPY_PRESETS,
  AIR_WIND_REL,
  AIR_DZ_SIZES,
  AIR_SCENARIO_PRESETS,
  normalizeAirborneState,
  evaluateAirborneScenario
} from '../airborne.js';
import { LANDING_SURFACE_PRESETS } from '../climbing.js';

let airSelectsPopulated = false;

function fillSelectFromMap(id, mapObj) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureAirborneSelectsPopulated() {
  if (airSelectsPopulated) return;
  if (!document.getElementById('air-preset')) return;
  fillSelectFromMap('air-preset', AIR_SCENARIO_PRESETS);
  fillSelectFromMap('air-mode', AIR_MODES);
  fillSelectFromMap('air-canopy', AIR_CANOPY_PRESETS);
  fillSelectFromMap('air-dz-size', AIR_DZ_SIZES);
  fillSelectFromMap('air-surface', LANDING_SURFACE_PRESETS);
  fillSelectFromMap('air-wind-rel', AIR_WIND_REL);
  airSelectsPopulated = true;
}

export function readAirborneModalInputs(prevState = null, { presetChanged = false } = {}) {
  const base = normalizeAirborneState(prevState);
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

  const chosenPreset = valStr('air-preset', base.preset);
  if (presetChanged && chosenPreset !== 'custom' && AIR_SCENARIO_PRESETS[chosenPreset]) {
    const p = AIR_SCENARIO_PRESETS[chosenPreset];
    return normalizeAirborneState(Object.assign({}, base, {
      preset: p.key,
      sceneName: p.sceneName,
      mode: p.mode,
      canopy: p.canopy,
      exitAltM: p.exitAltM,
      openAltM: p.openAltM,
      surfaceWindMs: p.surfaceWindMs,
      windRel: p.windRel,
      groundTempC: p.groundTempC,
      dzSize: p.dzSize,
      landingSurface: p.landingSurface,
      hasOxygenMask: p.hasOxygenMask,
      nightJump: p.nightJump,
      turbulentGusts: p.turbulentGusts,
      notes: p.notes || '',
      lastRollOutcome: null
    }));
  }

  const next = normalizeAirborneState(Object.assign({}, base, {
    preset: chosenPreset,
    sceneName: valStr('air-scene-name', base.sceneName),
    mode: valStr('air-mode', base.mode),
    canopy: valStr('air-canopy', base.canopy),
    dzSize: valStr('air-dz-size', base.dzSize),
    landingSurface: valStr('air-surface', base.landingSurface),
    windRel: valStr('air-wind-rel', base.windRel),
    exitAltM: valNum('air-exit-alt', base.exitAltM),
    openAltM: valNum('air-open-alt', base.openAltM),
    jumperSkill: valNum('air-skill', base.jumperSkill),
    jumperAgility: valNum('air-agility', base.jumperAgility),
    bodyMassKg: valNum('air-body-mass', base.bodyMassKg),
    carriedKitKg: valNum('air-kit-mass', base.carriedKitKg),
    surfaceWindMs: valNum('air-wind', base.surfaceWindMs),
    groundTempC: valNum('air-ground-temp', base.groundTempC),
    hasOxygenMask: valChk('air-oxygen', base.hasOxygenMask),
    nightJump: valChk('air-night', base.nightJump),
    turbulentGusts: valChk('air-turbulence', base.turbulentGusts)
  }));

  if (next.preset !== 'custom' && AIR_SCENARIO_PRESETS[next.preset]) {
    const p = AIR_SCENARIO_PRESETS[next.preset];
    if (
      next.mode !== p.mode ||
      next.canopy !== p.canopy ||
      Math.abs(next.exitAltM - p.exitAltM) > 1 ||
      Math.abs(next.openAltM - p.openAltM) > 1
    ) {
      next.preset = 'custom';
    }
  }
  return next;
}

export function renderAirborneAiState({ hasKey, model, statusMsg = '', statusKind = '', busy = false }) {
  const badge = document.getElementById('air-ai-key-status');
  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'gemini'})` : 'API Key Needed';
    badge.classList.toggle('is-ready', Boolean(hasKey));
  }
  const btnFill = document.getElementById('btn-air-ai-fill');
  if (btnFill) {
    btnFill.disabled = Boolean(busy);
    btnFill.textContent = busy ? 'Analyzing...' : 'Autofill Jump';
  }
  const statusEl = document.getElementById('air-ai-status');
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.toggle('is-ok', statusKind === 'ok');
    statusEl.classList.toggle('is-err', statusKind === 'err');
  }
}

export function renderAirborneModal(airState, medFeedback = '') {
  const modal = document.getElementById('airborne-modal');
  if (!modal) return null;
  ensureAirborneSelectsPopulated();
  const s = normalizeAirborneState(airState);

  const setField = (id, value) => {
    const el = document.getElementById(id);
    if (!el || document.activeElement === el) return;
    if (el.type === 'checkbox') el.checked = Boolean(value);
    else el.value = value === null || value === undefined ? '' : String(value);
  };

  setField('air-preset', s.preset);
  setField('air-scene-name', s.sceneName);
  setField('air-mode', s.mode);
  setField('air-canopy', s.canopy);
  setField('air-exit-alt', s.exitAltM);
  setField('air-open-alt', s.openAltM);
  setField('air-dz-size', s.dzSize);
  setField('air-surface', s.landingSurface);
  setField('air-skill', s.jumperSkill);
  setField('air-agility', s.jumperAgility);
  setField('air-body-mass', s.bodyMassKg);
  setField('air-kit-mass', s.carriedKitKg);
  setField('air-wind', s.surfaceWindMs);
  setField('air-wind-rel', s.windRel);
  setField('air-ground-temp', s.groundTempC);
  setField('air-oxygen', s.hasOxygenMask);
  setField('air-night', s.nightJump);
  setField('air-turbulence', s.turbulentGusts);

  const out = evaluateAirborneScenario(s);
  const modeSpec = AIR_MODES[s.mode];
  const toneColor = (tone) => (tone === 'ok' ? '#3fb950' : tone === 'warn' ? '#fde047' : '#ff6b6b');

  const badgeEl = document.getElementById('air-verdict-badge');
  if (badgeEl) {
    badgeEl.textContent = out.verdict;
    badgeEl.style.color = toneColor(out.verdictTone);
  }

  const sceneLabel = document.getElementById('air-scene-label');
  if (sceneLabel) sceneLabel.textContent = `${s.sceneName} (${modeSpec.shortLabel})`;
  const loadFlags = document.getElementById('air-load-flags');
  if (loadFlags) {
    loadFlags.textContent = `Wing Load ${out.wingLoadingKgM2} kg/m² (${out.totalMassKg} kg) • Exit ${out.exitTempC}°C`;
    loadFlags.style.color = out.hypoxicExit ? '#ff6b6b' : out.exitTempC <= -15 ? '#fde047' : '#9aa7b8';
  }
  const noteEl = document.getElementById('air-scene-note');
  if (noteEl) noteEl.textContent = s.notes || modeSpec.desc;

  // Card 1: Flight, Glide & Drift
  const glideEl = document.getElementById('air-out-glide');
  if (glideEl) {
    glideEl.textContent = out.backwardDrift
      ? 'BACKWARD DRIFT!'
      : `Glide ${out.maxGlideKm} km • CEP ±${out.cep95M} m`;
    glideEl.style.color = out.backwardDrift ? '#ff6b6b' : out.cep95M > 150 ? '#fde047' : '#3fb950';
  }
  const driftEl = document.getElementById('air-out-drift');
  if (driftEl) {
    driftEl.textContent = `Wind Drift ~${out.uncompensatedDriftM} m • Ground Speed ${out.groundSpeedMs} m/s`;
  }
  const flightEl = document.getElementById('air-out-flight');
  if (flightEl) {
    flightEl.textContent = `Freefall ${out.freefallSec}s (${out.freefallSinkMs} m/s) + Canopy ${out.canopySec}s (${out.canopySinkMs} m/s) = ${out.totalFlightMin} min`;
  }

  // Card 2: Shock, Reserve & Touchdown
  const shockEl = document.getElementById('air-out-shock');
  if (shockEl) {
    shockEl.textContent = `Shock ${out.openingShockG} G • Malf ${out.malfPct}%`;
    shockEl.style.color = (!out.canCutawayReserve || out.malfPct >= 6) ? '#ff6b6b' : out.malfPct >= 3.5 ? '#fde047' : '#3fb950';
  }
  const tdEl = document.getElementById('air-out-touchdown');
  if (tdEl) {
    tdEl.textContent = `Touchdown: Flared ${out.flaredVzMs} m/s (${out.cleanDropEqM} m eq.) • Hard ${out.unFlaredVzMs} m/s (${out.hardDropEqM} m eq.) • Reserve: ${out.canCutawayReserve ? 'Ready' : 'NONE!'}`;
  }
  const warnEl = document.getElementById('air-out-warnings');
  if (warnEl) {
    if (out.warnings.length > 0) {
      warnEl.textContent = out.warnings[0];
      warnEl.style.color = '#fde047';
    } else {
      warnEl.textContent = 'Oxygen, wing loading, wind vector, and reserve altitude margin all nominal.';
      warnEl.style.color = '';
    }
  }

  // Card 3: Resolve Jump
  const pctEl = document.getElementById('air-out-pct');
  if (pctEl) {
    pctEl.textContent = `${out.landingCheckPct}% Clean Land`;
    pctEl.style.color = out.landingCheckPct >= 68 ? '#3fb950' : out.landingCheckPct >= 42 ? '#fde047' : '#ff6b6b';
  }
  const dzPctEl = document.getElementById('air-out-dz-pct');
  if (dzPctEl) {
    dzPctEl.textContent = `On-DZ Accuracy: ${out.onTargetPct}% • ${out.factors.join(' • ')}`;
  }

  const rollResEl = document.getElementById('air-out-roll-result');
  if (rollResEl) {
    if (s.lastRollOutcome) {
      rollResEl.textContent = s.lastRollOutcome.summary;
      rollResEl.style.color = (s.lastRollOutcome.tier === 'catastrophic' || s.lastRollOutcome.tier === 'hard_landing')
        ? '#ff6b6b'
        : (s.lastRollOutcome.tier === 'reserve_save' || s.lastRollOutcome.tier === 'clean_off_dz')
          ? '#fde047'
          : '#3fb950';
    } else {
      rollResEl.textContent = 'Tests canopy malfunction/reserve cutaway, DZ miss distance (±m) & PLF impact trauma.';
      rollResEl.style.color = '';
    }
  }

  const fbEl = document.getElementById('air-med-feedback');
  if (fbEl) fbEl.textContent = medFeedback || '';

  return out;
}
