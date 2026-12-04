import {
  CLIMB_ACTIVITY_MODES,
  CLIMB_SCENARIO_PRESETS,
  CLIMB_SURFACE_PRESETS,
  CLIMB_CONDITION_PRESETS,
  CLIMB_HOLD_PRESETS,
  CLIMB_FOOTWEAR_PRESETS,
  CLIMB_ROPE_PRESETS,
  CLIMB_BELAY_MODES,
  RAPPEL_DEVICE_PRESETS,
  RAPPEL_SPEED_PRESETS,
  HAUL_RATIO_PRESETS,
  ANCHOR_PRESETS,
  LANDING_SURFACE_PRESETS,
  normalizeClimbingState,
  evaluateClimbingScenario
} from '../climbing.js';

let climbSelectsPopulated = false;

function fillSelectFromMap(id, mapObj, extras = []) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  extras.forEach((ex) => el.add(new Option(ex.label, ex.value)));
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureClimbingSelectsPopulated() {
  if (climbSelectsPopulated) return;
  if (!document.getElementById('climb-mode')) return;
  fillSelectFromMap('climb-mode', CLIMB_ACTIVITY_MODES);
  fillSelectFromMap('climb-preset', CLIMB_SCENARIO_PRESETS, [{ value: 'custom', label: 'Custom Route / Drop' }]);
  fillSelectFromMap('climb-surface', CLIMB_SURFACE_PRESETS);
  fillSelectFromMap('climb-condition', CLIMB_CONDITION_PRESETS);
  fillSelectFromMap('climb-hold', CLIMB_HOLD_PRESETS);
  fillSelectFromMap('climb-footwear', CLIMB_FOOTWEAR_PRESETS);
  fillSelectFromMap('climb-rope', CLIMB_ROPE_PRESETS);
  fillSelectFromMap('climb-belay', CLIMB_BELAY_MODES);
  fillSelectFromMap('climb-device', RAPPEL_DEVICE_PRESETS);
  fillSelectFromMap('climb-rappel-speed', RAPPEL_SPEED_PRESETS);
  fillSelectFromMap('climb-haul-ratio', HAUL_RATIO_PRESETS);
  fillSelectFromMap('climb-anchor', ANCHOR_PRESETS);
  fillSelectFromMap('climb-landing', LANDING_SURFACE_PRESETS);
  climbSelectsPopulated = true;
}

export function readClimbingModalInputs(prevState = null, { presetChanged = false, modeChanged = false } = {}) {
  const base = normalizeClimbingState(prevState);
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

  const chosenPreset = valStr('climb-preset', base.preset);
  if (presetChanged && chosenPreset !== 'custom' && CLIMB_SCENARIO_PRESETS[chosenPreset]) {
    const p = CLIMB_SCENARIO_PRESETS[chosenPreset];
    return normalizeClimbingState(Object.assign({}, base, {
      preset: p.key,
      mode: p.mode || 'free_climb',
      routeName: p.routeName,
      notes: p.notes || '',
      heightM: p.heightM ?? base.heightM,
      fallDistanceM: p.fallDistanceM ?? p.heightM ?? base.fallDistanceM,
      angleDeg: p.angleDeg ?? base.angleDeg,
      surface: p.surface || base.surface,
      condition: p.condition || 'dry',
      holdQuality: p.holdQuality || 'moderate',
      footwear: p.footwear || base.footwear,
      ropeType: p.ropeType || base.ropeType,
      ropeLengthM: p.ropeLengthM ?? base.ropeLengthM,
      belayMethod: p.belayMethod || base.belayMethod,
      device: p.device || base.device,
      rappelSpeed: p.rappelSpeed || base.rappelSpeed,
      haulRatio: p.haulRatio || base.haulRatio,
      haulLoadKg: p.haulLoadKg ?? base.haulLoadKg,
      anchorType: p.anchorType || base.anchorType,
      landingSurface: p.landingSurface || base.landingSurface,
      progressM: 0,
      elapsedSec: 0,
      attempts: 0,
      pumpAccumPct: 0,
      lastRollOutcome: null
    }));
  }

  const nextMode = valStr('climb-mode', base.mode);
  const rawRoll = parseFloat(document.getElementById('climb-d100-input')?.value);
  return normalizeClimbingState(Object.assign({}, base, {
    preset: chosenPreset,
    mode: nextMode,
    routeName: valStr('climb-name', base.routeName),
    heightM: valNum('climb-height', base.heightM),
    fallDistanceM: valNum('climb-fall-dist', base.fallDistanceM),
    angleDeg: valNum('climb-angle', base.angleDeg),
    surface: valStr('climb-surface', base.surface),
    condition: valStr('climb-condition', base.condition),
    holdQuality: valStr('climb-hold', base.holdQuality),
    footwear: valStr('climb-footwear', base.footwear),
    ropeType: valStr('climb-rope', base.ropeType),
    ropeLengthM: valNum('climb-rope-len', base.ropeLengthM),
    belayMethod: valStr('climb-belay', base.belayMethod),
    device: valStr('climb-device', base.device),
    rappelSpeed: valStr('climb-rappel-speed', base.rappelSpeed),
    haulRatio: valStr('climb-haul-ratio', base.haulRatio),
    haulLoadKg: valNum('climb-haul-load', base.haulLoadKg),
    anchorType: valStr('climb-anchor', base.anchorType),
    backupAnchor: valChk('climb-backup-anchor', base.backupAnchor),
    landingSurface: valStr('climb-landing', base.landingSurface),
    breakfallAttempt: valChk('climb-breakfall', base.breakfallAttempt),
    operatorSkill: valNum('climb-skill', base.operatorSkill),
    strength: valNum('climb-str', base.strength),
    agility: valNum('climb-agi', base.agility),
    endurance: valNum('climb-end', base.endurance),
    bodyMassKg: valNum('climb-mass', base.bodyMassKg),
    carriedKg: valNum('climb-kit', base.carriedKg),
    fatiguePct: valNum('climb-fatigue', base.fatiguePct),
    windSpeedMs: valNum('climb-wind', base.windSpeedMs),
    glovesWorn: valChk('climb-gloves', base.glovesWorn),
    oneArmImpaired: valChk('climb-one-arm', base.oneArmImpaired),
    d100Roll: Number.isFinite(rawRoll) && rawRoll >= 1 && rawRoll <= 100 ? Math.round(rawRoll) : base.d100Roll,
    lastRollOutcome: modeChanged ? null : base.lastRollOutcome
  }));
}

export function renderClimbingModal(rawState, operatorName = null) {
  ensureClimbingSelectsPopulated();
  const ev = evaluateClimbingScenario(rawState);
  const s = ev.state;

  const setVal = (id, v) => {
    const el = document.getElementById(id);
    if (el && document.activeElement !== el) el.value = String(v);
  };
  const setChk = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.checked = Boolean(v);
  };

  setVal('climb-mode', s.mode);
  setVal('climb-preset', s.preset);
  setVal('climb-name', s.routeName);
  setVal('climb-height', s.heightM);
  setVal('climb-fall-dist', s.fallDistanceM);
  setVal('climb-angle', s.angleDeg);
  setVal('climb-surface', s.surface);
  setVal('climb-condition', s.condition);
  setVal('climb-hold', s.holdQuality);
  setVal('climb-footwear', s.footwear);
  setVal('climb-rope', s.ropeType);
  setVal('climb-rope-len', s.ropeLengthM);
  setVal('climb-belay', s.belayMethod);
  setVal('climb-device', s.device);
  setVal('climb-rappel-speed', s.rappelSpeed);
  setVal('climb-haul-ratio', s.haulRatio);
  setVal('climb-haul-load', s.haulLoadKg);
  setVal('climb-anchor', s.anchorType);
  setChk('climb-backup-anchor', s.backupAnchor);
  setVal('climb-landing', s.landingSurface);
  setChk('climb-breakfall', s.breakfallAttempt);
  setVal('climb-skill', s.operatorSkill);
  setVal('climb-str', s.strength);
  setVal('climb-agi', s.agility);
  setVal('climb-end', s.endurance);
  setVal('climb-mass', s.bodyMassKg);
  setVal('climb-kit', s.carriedKg);
  setVal('climb-fatigue', s.fatiguePct);
  setVal('climb-wind', s.windSpeedMs);
  setChk('climb-gloves', s.glovesWorn);
  setChk('climb-one-arm', s.oneArmImpaired);

  const isFree = s.mode === 'free_climb';
  const isRappel = s.mode === 'rappel';
  const isHaul = s.mode === 'fixed_haul';
  const isDirectFall = s.mode === 'direct_fall';

  document.getElementById('climb-height-wrap')?.classList.toggle('hidden', isDirectFall);
  document.getElementById('climb-angle-wrap')?.classList.toggle('hidden', isDirectFall);
  document.getElementById('climb-surface-wrap')?.classList.toggle('hidden', isDirectFall);
  document.getElementById('climb-condition-wrap')?.classList.toggle('hidden', isDirectFall);
  document.getElementById('climb-hold-wrap')?.classList.toggle('hidden', !isFree);
  document.getElementById('climb-footwear-wrap')?.classList.toggle('hidden', !isFree);

  document.getElementById('climb-rope-wrap')?.classList.toggle('hidden', isDirectFall);
  document.getElementById('climb-rope-len-wrap')?.classList.toggle('hidden', isDirectFall);
  document.getElementById('climb-belay-wrap')?.classList.toggle('hidden', !isFree);
  document.getElementById('climb-device-wrap')?.classList.toggle('hidden', !isRappel);
  document.getElementById('climb-rappel-speed-wrap')?.classList.toggle('hidden', !isRappel);
  document.getElementById('climb-haul-ratio-wrap')?.classList.toggle('hidden', !isHaul);
  document.getElementById('climb-haul-load-wrap')?.classList.toggle('hidden', !isHaul || ev.haul.isAscent);
  document.getElementById('climb-anchor-wrap')?.classList.toggle('hidden', isDirectFall);
  document.getElementById('climb-backup-wrap')?.classList.toggle('hidden', isDirectFall);
  document.getElementById('climb-fall-dist-wrap')?.classList.toggle('hidden', !isDirectFall);

  // Header & Progress Strip
  const vBadge = document.getElementById('climb-verdict-badge');
  if (vBadge) {
    vBadge.textContent = ev.verdictBadge;
    vBadge.style.borderColor = (isDirectFall || ev.compatBlocked || ev.ropeSnapsOnFall || ev.anchorFailsOnFall || ev.successPct < 45)
      ? 'rgba(217,83,79,0.65)'
      : 'rgba(63,185,80,0.55)';
    vBadge.style.color = (isDirectFall || ev.compatBlocked || ev.ropeSnapsOnFall || ev.anchorFailsOnFall || ev.successPct < 45)
      ? '#ff807c'
      : '#9be9a8';
  }

  const progLabel = document.getElementById('climb-prog-label');
  const flagsEl = document.getElementById('climb-status-flags');
  const progFill = document.getElementById('climb-prog-fill');
  const noteEl = document.getElementById('climb-route-note');
  if (progLabel) {
    progLabel.textContent = isDirectFall
      ? `Direct Fall Scenario: ${s.fallDistanceM.toFixed(1)} m Drop → ${ev.fallPreview.landingSurface.label}`
      : `${s.routeName} • Progress ${s.progressM.toFixed(1)} / ${s.heightM.toFixed(1)} m • Attempt #${s.attempts} • Elapsed ${s.elapsedSec.toFixed(1)}s • Pump ${s.pumpAccumPct}%`;
  }
  if (flagsEl) {
    const fl = [];
    if (isDirectFall) fl.push(`Breakfall ${ev.fallPreview.breakfallChancePct}%`);
    else {
      if (ev.ropeShortfall) fl.push('ROPE TOO SHORT!');
      if (ev.ropeBurnRisk) fl.push(`Heat ${Math.round(ev.fastRopeHeatC)}°C (Burn!)`);
      if (ev.ropeSnapsOnFall) fl.push('ROPE SNAP RISK');
      if (ev.anchorFailsOnFall) fl.push('ANCHOR PULLOUT RISK');
      if (fl.length === 0) fl.push(`Surface μ=${ev.effMu.toFixed(2)}`);
    }
    flagsEl.textContent = fl.join(' • ');
  }
  if (progFill) {
    const pctFill = isDirectFall
      ? Math.min(100, ev.fallPreview.woundSpec.incapPct)
      : Math.min(100, (s.progressM / Math.max(1, s.heightM)) * 100);
    progFill.style.width = pctFill.toFixed(1) + '%';
    progFill.style.backgroundColor = isDirectFall ? '#d9534f' : '#3fb950';
  }
  if (noteEl) {
    noteEl.textContent = s.notes || 'Adjust route angle, holds, rigging, and operator kit to test odds or fall trauma.';
  }

  // Output Cards
  const c1Title = document.getElementById('climb-card1-title');
  const pctEl = document.getElementById('climb-out-pct');
  const timeEl = document.getElementById('climb-out-time');
  const loadEl = document.getElementById('climb-out-load');
  if (c1Title) {
    c1Title.textContent = isDirectFall ? 'Direct Drop Energy & Breakfall' : `${ev.stepLabel} Odds & Pace`;
  }
  if (pctEl) {
    pctEl.textContent = isDirectFall
      ? `${ev.fallPreview.kineticEnergyJ} J (${ev.fallPreview.decelG} G)`
      : (ev.compatBlocked ? '0% (Blocked)' : `${ev.successPct}% (${ev.stepLabel})`);
  }
  if (timeEl) {
    timeEl.textContent = isDirectFall
      ? `Impact Speed: ${ev.fallPreview.vImpactMs} m/s • Freefall ${ev.expectedStepSec.toFixed(2)}s • PLF Breakfall: ${ev.fallPreview.breakfallChancePct}%`
      : `Step Time: ~${ev.expectedStepSec.toFixed(1)}s • Hanging Mass: ${ev.totalMassKg} kg (${ev.staticLoadKn} kN)`;
  }
  if (loadEl) {
    if (isDirectFall) {
      loadEl.textContent = `Mass: ${s.bodyMassKg} kg + ${s.carriedKg} kg Kit • Surface: ${ev.fallPreview.landingSurface.label}`;
    } else if (isRappel) {
      loadEl.textContent = `Brake Hand Force: ${ev.handBrakeKg} kg • Palm Temp: ~${Math.round(ev.fastRopeHeatC)}°C (${s.glovesWorn ? 'Gloved' : 'Bare Hands!'})`;
    } else if (isHaul) {
      loadEl.textContent = `${ev.haul.label}: Need ${ev.requiredPullKg} kg Pull vs Lift Cap ${ev.liftCapKg} kg`;
    } else {
      loadEl.textContent = `Grip/Lift Margin: ${ev.totalMassKg} kg load (${ev.loadToStrRatio.toFixed(2)}× carry) • Cap ${ev.liftCapKg} kg`;
    }
  }

  const forceEl = document.getElementById('climb-out-force');
  const fallEl = document.getElementById('climb-out-fall');
  const compatEl = document.getElementById('climb-out-compat');
  if (forceEl) {
    if (isDirectFall) {
      forceEl.textContent = `${ev.fallPreview.woundSpec.hitZone}`;
    } else if (ev.rope.key === 'none') {
      forceEl.textContent = 'Unroped (0 kN Arrest)';
    } else {
      forceEl.textContent = `Peak ${ev.shockForceKn} kN vs ${ev.anchorRatingKn} kN Anchor`;
    }
  }
  if (fallEl) {
    const fw = ev.fallPreview.woundSpec;
    fallEl.textContent = `Impact ${ev.fallPreview.dropHeightM} m → ${fw.incapPct}% Incap (${fw.unconsciousPct}% Uncon)${fw.fracture ? ' • Fracture' : ''}`;
  }
  if (compatEl) {
    compatEl.textContent = ev.compatReason
      ? ev.compatReason
      : (isDirectFall
          ? `Worst-case unmitigated flags: ${ev.fallPreview.woundSpec.flags.join(', ') || 'Blunt Contusion'}`
          : `Rope: ${ev.rope.strengthKn > 0 ? `${ev.rope.strengthKn} kN` : 'None'} • Fall Factor ${ev.fallFactor} • Anchor ${ev.anchor.label}`);
  }

  // Resolution Card
  const bandsEl = document.getElementById('climb-out-bands');
  const rollBtn = document.getElementById('btn-climb-roll');
  const applyBtn = document.getElementById('btn-climb-apply-fall');
  const rollResEl = document.getElementById('climb-out-roll-result');
  if (bandsEl) {
    bandsEl.textContent = isDirectFall
      ? `Breakfall PLF <= ${ev.fallPreview.breakfallChancePct}%`
      : `Pass <= ${ev.successPct}% • Slip <= ${Math.min(97, Math.round(ev.successPct + (100 - ev.successPct) * 0.45))}%`;
  }
  if (rollBtn) {
    rollBtn.textContent = isDirectFall ? 'Roll Direct Fall' : `Roll (${ev.stepLabel})`;
  }

  const activeWound = s.lastRollOutcome?.pendingWoundSpec || (isDirectFall ? ev.fallPreview.woundSpec : null);
  if (applyBtn) {
    const canApply = Boolean(activeWound);
    applyBtn.disabled = !canApply;
    applyBtn.textContent = operatorName
      ? `Apply Trauma → ${operatorName}`
      : 'Apply Trauma → Medical';
  }
  if (rollResEl) {
    rollResEl.textContent = s.lastRollOutcome?.text
      || (isDirectFall
          ? 'Click Roll Direct Fall for breakfall check, or click Apply Trauma directly to injure the active combatant.'
          : 'Click Roll Check to advance pitch/rappel/haul on d100.');
  }
}

export function renderClimbingAiState({
  hasKey = false,
  model = 'gemini-2.5-flash',
  statusMsg = '',
  statusKind = '',
  busy = false
} = {}) {
  const keyBadge = document.getElementById('climb-ai-key-status');
  const fillBtn = document.getElementById('btn-climb-ai-fill');
  const statusEl = document.getElementById('climb-ai-status');
  if (keyBadge) {
    keyBadge.textContent = hasKey ? `Key Set (${model})` : 'API Key Needed';
    keyBadge.classList.toggle('is-ok', hasKey);
  }
  if (fillBtn) {
    fillBtn.disabled = busy;
    fillBtn.textContent = busy ? 'Querying...' : 'Autofill Route';
  }
  if (statusEl) {
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.textContent = statusMsg || '';
    statusEl.classList.remove('is-ok', 'is-err');
    if (statusKind === 'ok') statusEl.classList.add('is-ok');
    if (statusKind === 'err') statusEl.classList.add('is-err');
  }
}
