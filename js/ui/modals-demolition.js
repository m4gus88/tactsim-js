import {
  DEMO_MODES,
  DEMO_MATERIALS,
  DEMO_EXPLOSIVES,
  DEMO_TAMPING,
  DEMO_FIRING_SYSTEMS,
  DEMO_COLLAPSE_PATTERNS,
  DEMO_SCENARIO_PRESETS,
  normalizeDemolitionState,
  evaluateDemolitionScenario
} from '../demolition.js';

let demoSelectsPopulated = false;

function fillSelectFromMap(id, mapObj) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureDemoSelectsPopulated() {
  if (demoSelectsPopulated) return;
  if (!document.getElementById('dmo-preset')) return;
  fillSelectFromMap('dmo-preset', DEMO_SCENARIO_PRESETS);
  fillSelectFromMap('dmo-mode', DEMO_MODES);
  fillSelectFromMap('dmo-material', DEMO_MATERIALS);
  fillSelectFromMap('dmo-explosive', DEMO_EXPLOSIVES);
  fillSelectFromMap('dmo-tamping', DEMO_TAMPING);
  fillSelectFromMap('dmo-firing', DEMO_FIRING_SYSTEMS);
  fillSelectFromMap('dmo-pattern', DEMO_COLLAPSE_PATTERNS);
  demoSelectsPopulated = true;
}

export function readDemolitionModalInputs(prevState = null, { presetChanged = false } = {}) {
  const base = normalizeDemolitionState(prevState);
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

  const chosenPreset = valStr('dmo-preset', base.preset);
  if (presetChanged && chosenPreset !== 'custom' && DEMO_SCENARIO_PRESETS[chosenPreset]) {
    const p = DEMO_SCENARIO_PRESETS[chosenPreset];
    return normalizeDemolitionState(Object.assign({}, base, {
      preset: p.key,
      sceneName: p.sceneName,
      mode: p.mode,
      material: p.material,
      explosive: p.explosive,
      tamping: p.tamping,
      firingSystem: p.firingSystem,
      collapsePattern: p.collapsePattern,
      breachRadiusM: p.breachRadiusM,
      steelAreaCm2: p.steelAreaCm2,
      timberDiamM: p.timberDiamM,
      structureHeightM: p.structureHeightM,
      numPoints: p.numPoints,
      availableChargeKg: p.availableChargeKg,
      standoffM: p.standoffM,
      behindCover: p.behindCover,
      hasBlueprints: p.hasBlueprints,
      underFireOrRushed: p.underFireOrRushed,
      notes: p.notes || '',
      lastRollOutcome: null
    }));
  }

  const next = normalizeDemolitionState(Object.assign({}, base, {
    preset: chosenPreset,
    sceneName: valStr('dmo-scene-name', base.sceneName),
    mode: valStr('dmo-mode', base.mode),
    material: valStr('dmo-material', base.material),
    explosive: valStr('dmo-explosive', base.explosive),
    tamping: valStr('dmo-tamping', base.tamping),
    firingSystem: valStr('dmo-firing', base.firingSystem),
    collapsePattern: valStr('dmo-pattern', base.collapsePattern),
    engineerSkill: valNum('dmo-skill', base.engineerSkill),
    breachRadiusM: valNum('dmo-radius', base.breachRadiusM),
    steelAreaCm2: valNum('dmo-steel-area', base.steelAreaCm2),
    timberDiamM: valNum('dmo-timber-diam', base.timberDiamM),
    structureHeightM: valNum('dmo-height', base.structureHeightM),
    numPoints: valNum('dmo-points', base.numPoints),
    availableChargeKg: valNum('dmo-charge-kg', base.availableChargeKg),
    standoffM: valNum('dmo-standoff', base.standoffM),
    behindCover: valChk('dmo-cover', base.behindCover),
    hasBlueprints: valChk('dmo-blueprints', base.hasBlueprints),
    underFireOrRushed: valChk('dmo-rushed', base.underFireOrRushed)
  }));

  if (next.preset !== 'custom' && DEMO_SCENARIO_PRESETS[next.preset]) {
    const p = DEMO_SCENARIO_PRESETS[next.preset];
    if (
      next.mode !== p.mode ||
      next.material !== p.material ||
      next.explosive !== p.explosive ||
      next.tamping !== p.tamping
    ) {
      next.preset = 'custom';
    }
  }
  return next;
}

export function renderDemolitionAiState({ hasKey, model, statusMsg = '', statusKind = '', busy = false }) {
  const badge = document.getElementById('dmo-ai-key-status');
  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'gemini'})` : 'API Key Needed';
    badge.classList.toggle('is-ready', Boolean(hasKey));
  }
  const btnFill = document.getElementById('btn-dmo-ai-fill');
  if (btnFill) {
    btnFill.disabled = Boolean(busy);
    btnFill.textContent = busy ? 'Analyzing...' : 'Autofill Structure';
  }
  const statusEl = document.getElementById('dmo-ai-status');
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.toggle('is-ok', statusKind === 'ok');
    statusEl.classList.toggle('is-err', statusKind === 'err');
  }
}

export function renderDemolitionModal(demoState, environment = null, feedbackMsg = '') {
  const modal = document.getElementById('demolition-modal');
  if (!modal) return null;
  ensureDemoSelectsPopulated();
  const s = normalizeDemolitionState(demoState);

  const setField = (id, value) => {
    const el = document.getElementById(id);
    if (!el || document.activeElement === el) return;
    if (el.type === 'checkbox') el.checked = Boolean(value);
    else el.value = value === null || value === undefined ? '' : String(value);
  };

  setField('dmo-preset', s.preset);
  setField('dmo-scene-name', s.sceneName);
  setField('dmo-mode', s.mode);
  setField('dmo-material', s.material);
  setField('dmo-explosive', s.explosive);
  setField('dmo-tamping', s.tamping);
  setField('dmo-firing', s.firingSystem);
  setField('dmo-pattern', s.collapsePattern);
  setField('dmo-skill', s.engineerSkill);
  setField('dmo-radius', s.breachRadiusM);
  setField('dmo-steel-area', s.steelAreaCm2);
  setField('dmo-timber-diam', s.timberDiamM);
  setField('dmo-height', s.structureHeightM);
  setField('dmo-points', s.numPoints);
  setField('dmo-charge-kg', s.availableChargeKg);
  setField('dmo-standoff', s.standoffM);
  setField('dmo-cover', s.behindCover);
  setField('dmo-blueprints', s.hasBlueprints);
  setField('dmo-rushed', s.underFireOrRushed);

  const isSteelCut = s.mode === 'steel_cutting' || (s.mode === 'timber_tower' && (s.material === 'structural_steel' || s.material === 'high_alloy_cable'));
  const isTimber = s.mode === 'timber_tower' && !isSteelCut;
  const isConcrete = !isSteelCut && !isTimber;
  document.getElementById('dmo-radius-row')?.classList.toggle('hidden', !isConcrete);
  document.getElementById('dmo-steel-row')?.classList.toggle('hidden', !isSteelCut);
  document.getElementById('dmo-timber-row')?.classList.toggle('hidden', !isTimber);

  const ev = evaluateDemolitionScenario(s, environment);
  const setText = (id, txt) => {
    const el = document.getElementById(id);
    if (el) el.textContent = txt;
  };

  const badge = document.getElementById('dmo-verdict-badge');
  if (badge) {
    badge.textContent = ev.verdict;
    badge.classList.remove('tone-ok', 'tone-warn', 'tone-danger');
    badge.classList.add(ev.verdictTone === 'danger' ? 'tone-danger' : ev.verdictTone === 'warn' ? 'tone-warn' : 'tone-ok');
  }

  setText('dmo-scene-label', s.sceneName || 'Structural Demolition');
  setText('dmo-formula-flag', ev.formulaLabel);
  setText('dmo-scene-note', s.notes || DEMO_MODES[s.mode].desc);

  setText('dmo-out-charge', `${s.availableChargeKg} kg / ${ev.requiredChargeKg} kg req.`);
  setText('dmo-out-charge-sub', `${Math.round(ev.chargeRatio * 100)}% Loadout • ${ev.actualTntTotalKg} kg TNT eq. (${ev.reqTntPerPointKg} kg TNT/pt)`);
  setText('dmo-out-rig-time', `Est. Rig / Drill Time: ~${ev.setupTimeMin} min • Misfire Risk: ${ev.misfireRiskPct}%`);

  setText('dmo-out-msd', `MSD ${ev.activeMsdM} m • Debris ~${ev.collapseRadiusM} m`);
  setText('dmo-out-blast-radii', `Blast Lethal ${ev.lethalBlastM} m / Concuss ${ev.concussionBlastM} m / Glass ${ev.glassShatterM} m • Standoff ${ev.standoffOverpressureKpa} kPa`);
  setText('dmo-out-warnings', ev.warnings.length > 0 ? ev.warnings.join(' ') : `Standoff safe (Open MSD ${ev.msdOpenM} m / Cover MSD ${ev.msdCoverM} m).`);

  setText('dmo-out-pct', ev.physicsBlocked ? 'BLOCKED (4%)' : `${ev.executionPct}%`);
  setText('dmo-out-factors', ev.factors.join(' • '));

  const last = s.lastRollOutcome;
  setText('dmo-out-roll-result', last ? last.summary : 'Resolves Clean Drop, Partial Collapse, Misfire/UXO, or Premature Blast.');
  setText('dmo-med-feedback', feedbackMsg || '');

  return ev;
}
