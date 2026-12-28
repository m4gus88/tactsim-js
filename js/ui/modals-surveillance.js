import {
  SURV_MODES,
  SURV_PLATFORMS,
  SURV_CROWD_TIERS,
  SURV_TEAM_FORMATIONS,
  SURV_TARGET_POSTURES,
  SURV_LEG_MANEUVERS,
  SURV_APPEARANCE_PROFILES,
  SURV_SCENARIO_PRESETS,
  normalizeSurveillanceState,
  evaluateSurveillanceScenario
} from '../surveillance.js';

let sdrSelectsPopulated = false;

function fillSelectFromMap(id, mapObj) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureSurveillanceSelectsPopulated() {
  if (sdrSelectsPopulated) return;
  if (!document.getElementById('sdr-preset')) return;
  fillSelectFromMap('sdr-preset', SURV_SCENARIO_PRESETS);
  fillSelectFromMap('sdr-mode', SURV_MODES);
  fillSelectFromMap('sdr-platform', SURV_PLATFORMS);
  fillSelectFromMap('sdr-crowd', SURV_CROWD_TIERS);
  fillSelectFromMap('sdr-formation', SURV_TEAM_FORMATIONS);
  fillSelectFromMap('sdr-maneuver', SURV_LEG_MANEUVERS);
  fillSelectFromMap('sdr-posture', SURV_TARGET_POSTURES);
  fillSelectFromMap('sdr-appearance', SURV_APPEARANCE_PROFILES);
  sdrSelectsPopulated = true;
}

export function readSurveillanceModalInputs(prevState = null, { presetChanged = false } = {}) {
  const base = normalizeSurveillanceState(prevState);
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

  const chosenPreset = valStr('sdr-preset', base.preset);
  if (presetChanged && chosenPreset !== 'custom' && SURV_SCENARIO_PRESETS[chosenPreset]) {
    const p = SURV_SCENARIO_PRESETS[chosenPreset];
    return normalizeSurveillanceState(Object.assign({}, base, {
      preset: p.key,
      sceneName: p.sceneName,
      mode: p.mode,
      platform: p.platform,
      crowdTier: p.crowdTier,
      formation: p.formation,
      targetPosture: p.targetPosture,
      legManeuver: p.legManeuver,
      standoffM: p.standoffM,
      poorLightCover: p.poorLightCover,
      hasDisguiseSwap: p.hasDisguiseSwap,
      disguiseUsed: false,
      heatPct: 0,
      legCount: 0,
      elapsedMin: 0,
      distanceKm: 0,
      contactStatus: 'locked',
      notes: p.notes || '',
      lastRollOutcome: null
    }));
  }

  const next = normalizeSurveillanceState(Object.assign({}, base, {
    preset: chosenPreset,
    sceneName: valStr('sdr-scene-name', base.sceneName),
    mode: valStr('sdr-mode', base.mode),
    platform: valStr('sdr-platform', base.platform),
    crowdTier: valStr('sdr-crowd', base.crowdTier),
    formation: valStr('sdr-formation', base.formation),
    legManeuver: valStr('sdr-maneuver', base.legManeuver),
    targetPosture: valStr('sdr-posture', base.targetPosture),
    appearanceProfile: valStr('sdr-appearance', base.appearanceProfile),
    operatorSkill: valNum('sdr-op-skill', base.operatorSkill),
    opponentSkill: valNum('sdr-opp-skill', base.opponentSkill),
    standoffM: valNum('sdr-standoff', base.standoffM),
    poorLightCover: valChk('sdr-poor-light', base.poorLightCover)
  }));

  if (next.preset !== 'custom' && SURV_SCENARIO_PRESETS[next.preset]) {
    const p = SURV_SCENARIO_PRESETS[next.preset];
    if (
      next.mode !== p.mode ||
      next.platform !== p.platform ||
      next.crowdTier !== p.crowdTier ||
      next.formation !== p.formation
    ) {
      next.preset = 'custom';
    }
  }
  return next;
}

export function renderSurveillanceAiState({ hasKey, model, statusMsg = '', statusKind = '', busy = false }) {
  const badge = document.getElementById('sdr-ai-key-status');
  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'gemini'})` : 'API Key Needed';
    badge.classList.toggle('is-ready', Boolean(hasKey));
  }
  const btnFill = document.getElementById('btn-sdr-ai-fill');
  if (btnFill) {
    btnFill.disabled = Boolean(busy);
    btnFill.textContent = busy ? 'Analyzing...' : 'Autofill Route';
  }
  const statusEl = document.getElementById('sdr-ai-status');
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.toggle('is-ok', statusKind === 'ok');
    statusEl.classList.toggle('is-err', statusKind === 'err');
  }
}

export function renderSurveillanceModal(survState) {
  const modal = document.getElementById('surveillance-modal');
  if (!modal) return null;
  ensureSurveillanceSelectsPopulated();
  const s = normalizeSurveillanceState(survState);

  const setField = (id, value) => {
    const el = document.getElementById(id);
    if (!el || document.activeElement === el) return;
    if (el.type === 'checkbox') el.checked = Boolean(value);
    else el.value = value === null || value === undefined ? '' : String(value);
  };

  setField('sdr-preset', s.preset);
  setField('sdr-scene-name', s.sceneName);
  setField('sdr-mode', s.mode);
  setField('sdr-platform', s.platform);
  setField('sdr-crowd', s.crowdTier);
  setField('sdr-formation', s.formation);
  setField('sdr-maneuver', s.legManeuver);
  setField('sdr-posture', s.targetPosture);
  setField('sdr-appearance', s.appearanceProfile);
  setField('sdr-op-skill', s.operatorSkill);
  setField('sdr-opp-skill', s.opponentSkill);
  setField('sdr-standoff', s.standoffM);
  setField('sdr-poor-light', s.poorLightCover);

  const swapBtn = document.getElementById('btn-sdr-swap-disguise');
  if (swapBtn) {
    swapBtn.disabled = Boolean(s.disguiseUsed);
    swapBtn.textContent = s.disguiseUsed ? 'Coat Swapped' : 'Swap Coat/Hat (-18%)';
  }

  const out = evaluateSurveillanceScenario(s);
  const isSdr = s.mode === 'run_sdr';
  const toneColor = (tone) => (tone === 'ok' ? '#3fb950' : tone === 'warn' ? '#fde047' : '#ff6b6b');

  const badgeEl = document.getElementById('sdr-verdict-badge');
  if (badgeEl) {
    badgeEl.textContent = out.verdict;
    badgeEl.style.color = toneColor(out.verdictTone);
  }

  const routeLabel = document.getElementById('sdr-route-label');
  if (routeLabel) {
    routeLabel.textContent = `${s.sceneName} • Leg ${s.legCount} • ${s.distanceKm} km • ${s.elapsedMin} min`;
  }
  const statusMap = {
    locked: 'CONTACT LOCKED',
    slipping: 'SLIPPING (-14% Contact)',
    lost: 'LOST QUARRY',
    burned: 'COVER BURNED!',
    spotted_tail: 'TAIL SPOTTED',
    shook_tail: 'TAIL SHAKEN'
  };
  const contactFlags = document.getElementById('sdr-contact-flags');
  if (contactFlags) {
    contactFlags.textContent = statusMap[s.contactStatus] || 'LOCKED';
    contactFlags.style.color = (s.contactStatus === 'burned' || s.contactStatus === 'lost')
      ? '#ff6b6b'
      : s.contactStatus === 'slipping'
        ? '#fde047'
        : '#3fb950';
  }

  const heatLabel = document.getElementById('sdr-heat-label');
  if (heatLabel) heatLabel.textContent = `Bayesian Familiarity Heat: ${s.heatPct}%`;
  const heatFlags = document.getElementById('sdr-heat-flags');
  if (heatFlags) {
    heatFlags.textContent = s.heatPct >= 75 ? 'CRITICAL — RECOGNIZED' : s.heatPct >= 45 ? 'WARM — SUSPICIOUS' : s.heatPct >= 20 ? 'MILD FAMILIARITY' : 'COLD / UNNOTICED';
    heatFlags.style.color = s.heatPct >= 65 ? '#ff6b6b' : s.heatPct >= 30 ? '#fde047' : '#3fb950';
  }
  const heatFill = document.getElementById('sdr-heat-fill');
  if (heatFill) {
    heatFill.style.width = `${Math.min(100, Math.max(0, s.heatPct))}%`;
    heatFill.style.backgroundColor = s.heatPct >= 65 ? '#d9534f' : s.heatPct >= 30 ? '#d99b38' : '#3fb950';
  }

  const noteEl = document.getElementById('sdr-route-note');
  if (noteEl) noteEl.textContent = s.notes || SURV_MODES[s.mode].desc;

  // Cards
  const t1 = document.getElementById('sdr-out-title-1');
  if (t1) t1.textContent = isSdr ? 'Spot Hostile Tail Odds' : 'Maintain Contact Odds';
  const t2 = document.getElementById('sdr-out-title-2');
  if (t2) t2.textContent = isSdr ? 'Shake / Lose Tail Odds' : 'Burn / Suspicion Risk';

  const p1 = document.getElementById('sdr-out-primary-pct');
  if (p1) {
    p1.textContent = `${out.primaryPct}% ${isSdr ? 'Spot Tail' : 'Hold Contact'}`;
    p1.style.color = out.primaryPct >= 68 ? '#3fb950' : out.primaryPct >= 42 ? '#fde047' : '#ff6b6b';
  }
  const standEl = document.getElementById('sdr-out-standoff');
  if (standEl) standEl.textContent = out.standoffLabel;
  const facEl = document.getElementById('sdr-out-factors');
  if (facEl) facEl.textContent = out.factors.join(' • ');

  const p2 = document.getElementById('sdr-out-secondary-pct');
  if (p2) {
    p2.textContent = `${out.secondaryPct}% ${isSdr ? 'Shake Tail' : 'Burn Risk'}`;
    if (isSdr) {
      p2.style.color = out.secondaryPct >= 65 ? '#3fb950' : out.secondaryPct >= 40 ? '#fde047' : '#ff6b6b';
    } else {
      p2.style.color = out.secondaryPct >= 50 ? '#ff6b6b' : out.secondaryPct >= 25 ? '#fde047' : '#3fb950';
    }
  }
  const heatDeltaEl = document.getElementById('sdr-out-heat-delta');
  if (heatDeltaEl) heatDeltaEl.textContent = `Leg: +${out.legKm} km • ${out.legMin} min • +${out.legHeatGain}% Heat`;
  const warnEl = document.getElementById('sdr-out-warnings');
  if (warnEl) {
    if (out.warnings.length > 0) {
      warnEl.textContent = out.warnings[0];
      warnEl.style.color = '#fde047';
    } else {
      warnEl.textContent = isSdr
        ? 'Use U-turns, cafés, or transit choke points to expose or lose persistent tails.'
        : 'Stand-off distance & crowd cover balanced cleanly for this leg.';
      warnEl.style.color = '';
    }
  }

  const statEl = document.getElementById('sdr-out-status');
  if (statEl) {
    statEl.textContent = statusMap[s.contactStatus] || 'LOCKED';
    statEl.style.color = (s.contactStatus === 'burned' || s.contactStatus === 'lost')
      ? '#ff6b6b'
      : s.contactStatus === 'slipping'
        ? '#fde047'
        : '#3fb950';
  }
  const rollResEl = document.getElementById('sdr-out-roll-result');
  if (rollResEl) {
    if (s.lastRollOutcome) {
      rollResEl.textContent = s.lastRollOutcome.summary;
      rollResEl.style.color = (s.lastRollOutcome.tier === 'burned' || s.lastRollOutcome.tier === 'lost')
        ? '#ff6b6b'
        : (s.lastRollOutcome.tier === 'slipping' || s.lastRollOutcome.tier === 'tail_holds')
          ? '#fde047'
          : '#3fb950';
    } else {
      rollResEl.textContent = 'Each leg tests visual contact & independent Bayesian burn/SDR detection.';
      rollResEl.style.color = '';
    }
  }

  return out;
}
