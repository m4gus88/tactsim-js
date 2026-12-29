import {
  ANIMAL_MODES,
  ANIMAL_SPECIES_PROFILES,
  ANIMAL_TRAINING_TIERS,
  ANIMAL_STIMULI,
  ANIMAL_TACK_PRESETS,
  ANIMAL_TERRAIN_FOOTING,
  ANIMAL_SCENARIO_PRESETS,
  normalizeAnimalHandlingState,
  evaluateAnimalHandlingScenario
} from '../animal-handling.js';

let animalSelectsPopulated = false;

function fillSelectFromMap(id, mapObj) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureAnimalSelectsPopulated() {
  if (animalSelectsPopulated) return;
  if (!document.getElementById('anm-preset')) return;
  fillSelectFromMap('anm-preset', ANIMAL_SCENARIO_PRESETS);
  fillSelectFromMap('anm-mode', ANIMAL_MODES);
  fillSelectFromMap('anm-species', ANIMAL_SPECIES_PROFILES);
  fillSelectFromMap('anm-training', ANIMAL_TRAINING_TIERS);
  fillSelectFromMap('anm-stimulus', ANIMAL_STIMULI);
  fillSelectFromMap('anm-tack', ANIMAL_TACK_PRESETS);
  fillSelectFromMap('anm-footing', ANIMAL_TERRAIN_FOOTING);
  animalSelectsPopulated = true;
}

export function readAnimalHandlingModalInputs(prevState = null, { presetChanged = false, speciesChanged = false } = {}) {
  const base = normalizeAnimalHandlingState(prevState);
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

  const chosenPreset = valStr('anm-preset', base.preset);
  if (presetChanged && chosenPreset !== 'custom' && ANIMAL_SCENARIO_PRESETS[chosenPreset]) {
    const p = ANIMAL_SCENARIO_PRESETS[chosenPreset];
    return normalizeAnimalHandlingState(Object.assign({}, base, {
      preset: p.key,
      sceneName: p.sceneName,
      mode: p.mode,
      species: p.species,
      training: p.training,
      stimulus: p.stimulus,
      tack: p.tack,
      footing: p.footing,
      mountMassKg: ANIMAL_SPECIES_PROFILES[p.species].massKg,
      speedMs: p.speedMs,
      jumpHeightM: p.jumpHeightM,
      animalWounded: p.animalWounded,
      handlerBloodstained: p.handlerBloodstained,
      notes: p.notes || '',
      lastRollOutcome: null
    }));
  }

  const nextSpecies = valStr('anm-species', base.species);
  const mountMassKg = speciesChanged && ANIMAL_SPECIES_PROFILES[nextSpecies]
    ? ANIMAL_SPECIES_PROFILES[nextSpecies].massKg
    : valNum('anm-mount-mass', base.mountMassKg);

  const next = normalizeAnimalHandlingState(Object.assign({}, base, {
    preset: chosenPreset,
    sceneName: valStr('anm-scene-name', base.sceneName),
    mode: valStr('anm-mode', base.mode),
    species: nextSpecies,
    training: valStr('anm-training', base.training),
    stimulus: valStr('anm-stimulus', base.stimulus),
    tack: valStr('anm-tack', base.tack),
    footing: valStr('anm-footing', base.footing),
    handlerSkill: valNum('anm-skill', base.handlerSkill),
    handlerAgility: valNum('anm-agility', base.handlerAgility),
    riderBodyKg: valNum('anm-rider-mass', base.riderBodyKg),
    riderKitKg: valNum('anm-kit-mass', base.riderKitKg),
    mountMassKg,
    speedMs: valNum('anm-speed', base.speedMs),
    jumpHeightM: valNum('anm-jump-height', base.jumpHeightM),
    animalWounded: valChk('anm-wounded', base.animalWounded),
    handlerBloodstained: valChk('anm-bloodstained', base.handlerBloodstained)
  }));

  if (next.preset !== 'custom' && ANIMAL_SCENARIO_PRESETS[next.preset]) {
    const p = ANIMAL_SCENARIO_PRESETS[next.preset];
    if (
      next.mode !== p.mode ||
      next.species !== p.species ||
      next.training !== p.training ||
      next.stimulus !== p.stimulus
    ) {
      next.preset = 'custom';
    }
  }
  return next;
}

export function renderAnimalHandlingAiState({ hasKey, model, statusMsg = '', statusKind = '', busy = false }) {
  const badge = document.getElementById('anm-ai-key-status');
  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'gemini'})` : 'API Key Needed';
    badge.classList.toggle('is-ready', Boolean(hasKey));
  }
  const btnFill = document.getElementById('btn-anm-ai-fill');
  if (btnFill) {
    btnFill.disabled = Boolean(busy);
    btnFill.textContent = busy ? 'Analyzing...' : 'Autofill Scene';
  }
  const statusEl = document.getElementById('anm-ai-status');
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.toggle('is-ok', statusKind === 'ok');
    statusEl.classList.toggle('is-err', statusKind === 'err');
  }
}

export function renderAnimalHandlingModal(animalState, medFeedback = '') {
  const modal = document.getElementById('animal-handling-modal');
  if (!modal) return null;
  ensureAnimalSelectsPopulated();
  const s = normalizeAnimalHandlingState(animalState);

  const setField = (id, value) => {
    const el = document.getElementById(id);
    if (!el || document.activeElement === el) return;
    if (el.type === 'checkbox') el.checked = Boolean(value);
    else el.value = value === null || value === undefined ? '' : String(value);
  };

  setField('anm-preset', s.preset);
  setField('anm-scene-name', s.sceneName);
  setField('anm-mode', s.mode);
  setField('anm-species', s.species);
  setField('anm-training', s.training);
  setField('anm-stimulus', s.stimulus);
  setField('anm-tack', s.tack);
  setField('anm-footing', s.footing);
  setField('anm-skill', s.handlerSkill);
  setField('anm-agility', s.handlerAgility);
  setField('anm-rider-mass', s.riderBodyKg);
  setField('anm-kit-mass', s.riderKitKg);
  setField('anm-mount-mass', s.mountMassKg);
  setField('anm-speed', s.speedMs);
  setField('anm-jump-height', s.jumpHeightM);
  setField('anm-wounded', s.animalWounded);
  setField('anm-bloodstained', s.handlerBloodstained);

  const modeSpec = ANIMAL_MODES[s.mode];
  const isMounted = modeSpec.isMounted;
  document.getElementById('anm-tack-row')?.classList.toggle('hidden', !isMounted);
  document.getElementById('anm-footing-row')?.classList.toggle('hidden', !isMounted);
  document.getElementById('anm-rider-mass-row')?.classList.toggle('hidden', !isMounted);
  document.getElementById('anm-kit-mass-row')?.classList.toggle('hidden', !isMounted);
  document.getElementById('anm-mount-mass-row')?.classList.toggle('hidden', !isMounted);
  document.getElementById('anm-speed-row')?.classList.toggle('hidden', !isMounted);
  document.getElementById('anm-jump-row')?.classList.toggle('hidden', s.mode !== 'mounted_jump_terrain');

  const out = evaluateAnimalHandlingScenario(s);
  const toneColor = (tone) => (tone === 'ok' ? '#3fb950' : tone === 'warn' ? '#fde047' : '#ff6b6b');

  const badgeEl = document.getElementById('anm-verdict-badge');
  if (badgeEl) {
    badgeEl.textContent = out.verdict;
    badgeEl.style.color = toneColor(out.verdictTone);
  }

  const sceneLabel = document.getElementById('anm-scene-label');
  if (sceneLabel) sceneLabel.textContent = s.sceneName;
  const modeFlag = document.getElementById('anm-mode-flag');
  if (modeFlag) modeFlag.textContent = modeSpec.shortLabel;
  const noteEl = document.getElementById('anm-scene-note');
  if (noteEl) noteEl.textContent = s.notes || modeSpec.desc;

  // Card 1: Control Odds
  const pctEl = document.getElementById('anm-out-pct');
  if (pctEl) {
    pctEl.textContent = `${out.controlPct}% Control`;
    pctEl.style.color = out.controlPct >= 68 ? '#3fb950' : out.controlPct >= 40 ? '#fde047' : '#ff6b6b';
  }
  const physEl = document.getElementById('anm-out-physics');
  if (physEl) physEl.textContent = out.physicsLabel;
  const facEl = document.getElementById('anm-out-factors');
  if (facEl) facEl.textContent = out.factors.join(' • ');

  // Card 2: Unhorsing / Lash Risk
  const failRiskEl = document.getElementById('anm-out-fail-risk');
  if (failRiskEl) {
    failRiskEl.textContent = isMounted
      ? `${out.throwRiskOnFailPct}% Throw on Fail`
      : `${out.throwRiskOnFailPct}% Strike / Fixate on Fail`;
    failRiskEl.style.color = out.throwRiskOnFailPct >= 55 ? '#ff6b6b' : out.throwRiskOnFailPct >= 30 ? '#fde047' : '#3fb950';
  }
  const fallEqEl = document.getElementById('anm-out-fall-eq');
  if (fallEqEl) {
    fallEqEl.textContent = isMounted
      ? `Throw Impact Eq.: ${out.unhorseEquivDropM} m onto ${out.landingSurfaceKey.replace(/_/g, ' ')}`
      : `If check passes: animal obeys or calms cleanly`;
  }
  const warnEl = document.getElementById('anm-out-warnings');
  if (warnEl) {
    if (out.warnings.length > 0) {
      warnEl.textContent = out.warnings[0];
      warnEl.style.color = '#fde047';
    } else {
      warnEl.textContent = 'Training, tack, load ratio, and footing within safe handling envelope.';
      warnEl.style.color = '';
    }
  }

  // Card 3: Status & Roll Result
  const statusEl = document.getElementById('anm-out-status');
  if (statusEl) {
    if (s.lastRollOutcome) {
      const t = s.lastRollOutcome.tier;
      statusEl.textContent = t === 'masterful'
        ? 'MASTERFUL'
        : t === 'held'
          ? 'CONTROL HELD'
          : t === 'unhorsed'
            ? 'UNHORSED!'
            : t === 'spook_bolt'
              ? 'SPOOK / BOLT'
              : t === 'attacked'
                ? 'ANIMAL STRIKE!'
                : t.toUpperCase();
      statusEl.style.color = (t === 'unhorsed' || t === 'attacked' || t === 'fixated')
        ? '#ff6b6b'
        : (t === 'spook_bolt' || t === 'delayed' || t === 'fled')
          ? '#fde047'
          : '#3fb950';
    } else {
      statusEl.textContent = 'READY';
      statusEl.style.color = '#9aa7b8';
    }
  }

  const rollResEl = document.getElementById('anm-out-roll-result');
  if (rollResEl) {
    if (s.lastRollOutcome) {
      rollResEl.textContent = s.lastRollOutcome.summary;
      rollResEl.style.color = s.lastRollOutcome.success
        ? '#3fb950'
        : (s.lastRollOutcome.unhorsed || s.lastRollOutcome.tier === 'attacked')
          ? '#ff6b6b'
          : '#fde047';
    } else {
      rollResEl.textContent = 'If thrown from saddle, Apply → Medical dismounts the rider and commits fall trauma.';
      rollResEl.style.color = '';
    }
  }

  const fbEl = document.getElementById('anm-med-feedback');
  if (fbEl) fbEl.textContent = medFeedback || '';

  return out;
}
