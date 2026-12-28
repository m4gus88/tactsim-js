import {
  FORG_MODES,
  FORG_DISGUISE_TIERS,
  FORG_FAMILIARITY_TIERS,
  FORG_VIEW_LIGHTS,
  FORG_DOC_TYPES,
  FORG_WORKSHOP_TIERS,
  FORG_INSPECTION_TIERS,
  FORG_SCENARIO_PRESETS,
  normalizeForgeryState,
  evaluateForgeryScenario
} from '../forgery.js';

let forgSelectsPopulated = false;

function fillSelectFromMap(id, mapObj) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureForgerySelectsPopulated() {
  if (forgSelectsPopulated) return;
  if (!document.getElementById('frg-preset')) return;
  fillSelectFromMap('frg-preset', FORG_SCENARIO_PRESETS);
  fillSelectFromMap('frg-mode', FORG_MODES);
  fillSelectFromMap('frg-disguise-tier', FORG_DISGUISE_TIERS);
  fillSelectFromMap('frg-doc-type', FORG_DOC_TYPES);
  fillSelectFromMap('frg-workshop', FORG_WORKSHOP_TIERS);
  fillSelectFromMap('frg-inspection', FORG_INSPECTION_TIERS);
  fillSelectFromMap('frg-familiarity', FORG_FAMILIARITY_TIERS);
  fillSelectFromMap('frg-view-light', FORG_VIEW_LIGHTS);
  forgSelectsPopulated = true;
}

export function readForgeryModalInputs(prevState = null, { presetChanged = false } = {}) {
  const base = normalizeForgeryState(prevState);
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

  const chosenPreset = valStr('frg-preset', base.preset);
  if (presetChanged && chosenPreset !== 'custom' && FORG_SCENARIO_PRESETS[chosenPreset]) {
    const p = FORG_SCENARIO_PRESETS[chosenPreset];
    return normalizeForgeryState(Object.assign({}, base, {
      preset: p.key,
      sceneName: p.sceneName,
      mode: p.mode,
      disguiseTier: p.disguiseTier,
      familiarity: p.familiarity,
      viewLight: p.viewLight,
      viewDistM: p.viewDistM,
      dialogueMin: p.dialogueMin,
      docType: p.docType,
      workshopTier: p.workshopTier,
      inspectionTier: p.inspectionTier,
      hasReferenceSample: p.hasReferenceSample,
      attireMismatch: p.attireMismatch,
      craftedQualityPct: 65,
      craftedLabel: 'Untested Baseline (65%)',
      notes: p.notes || '',
      lastRollOutcome: null
    }));
  }

  const qualVal = valNum('frg-quality-val', base.craftedQualityPct);
  const next = normalizeForgeryState(Object.assign({}, base, {
    preset: chosenPreset,
    sceneName: valStr('frg-scene-name', base.sceneName),
    mode: valStr('frg-mode', base.mode),
    disguiseTier: valStr('frg-disguise-tier', base.disguiseTier),
    docType: valStr('frg-doc-type', base.docType),
    workshopTier: valStr('frg-workshop', base.workshopTier),
    inspectionTier: valStr('frg-inspection', base.inspectionTier),
    familiarity: valStr('frg-familiarity', base.familiarity),
    viewLight: valStr('frg-view-light', base.viewLight),
    actorSkill: valNum('frg-actor-skill', base.actorSkill),
    inspectorSkill: valNum('frg-insp-skill', base.inspectorSkill),
    viewDistM: valNum('frg-view-dist', base.viewDistM),
    dialogueMin: valNum('frg-dialogue-min', base.dialogueMin),
    hasReferenceSample: valChk('frg-ref-sample', base.hasReferenceSample),
    attireMismatch: valChk('frg-attire-mismatch', base.attireMismatch),
    craftedQualityPct: qualVal,
    craftedLabel: Math.round(qualVal) !== base.craftedQualityPct ? `Manual Quality (${Math.round(qualVal)}%)` : base.craftedLabel
  }));

  if (next.preset !== 'custom' && FORG_SCENARIO_PRESETS[next.preset]) {
    const p = FORG_SCENARIO_PRESETS[next.preset];
    if (
      next.mode !== p.mode ||
      next.docType !== p.docType ||
      next.disguiseTier !== p.disguiseTier ||
      next.inspectionTier !== p.inspectionTier
    ) {
      next.preset = 'custom';
    }
  }
  return next;
}

export function renderForgeryAiState({ hasKey, model, statusMsg = '', statusKind = '', busy = false }) {
  const badge = document.getElementById('frg-ai-key-status');
  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'gemini'})` : 'API Key Needed';
    badge.classList.toggle('is-ready', Boolean(hasKey));
  }
  const btnFill = document.getElementById('btn-frg-ai-fill');
  if (btnFill) {
    btnFill.disabled = Boolean(busy);
    btnFill.textContent = busy ? 'Analyzing...' : 'Autofill Scene';
  }
  const statusEl = document.getElementById('frg-ai-status');
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.toggle('is-ok', statusKind === 'ok');
    statusEl.classList.toggle('is-err', statusKind === 'err');
  }
}

export function renderForgeryModal(forgState) {
  const modal = document.getElementById('forgery-modal');
  if (!modal) return null;
  ensureForgerySelectsPopulated();
  const s = normalizeForgeryState(forgState);

  const setField = (id, value) => {
    const el = document.getElementById(id);
    if (!el || document.activeElement === el) return;
    if (el.type === 'checkbox') el.checked = Boolean(value);
    else el.value = value === null || value === undefined ? '' : String(value);
  };

  setField('frg-preset', s.preset);
  setField('frg-scene-name', s.sceneName);
  setField('frg-mode', s.mode);
  setField('frg-disguise-tier', s.disguiseTier);
  setField('frg-doc-type', s.docType);
  setField('frg-workshop', s.workshopTier);
  setField('frg-inspection', s.inspectionTier);
  setField('frg-quality-val', s.craftedQualityPct);
  setField('frg-actor-skill', s.actorSkill);
  setField('frg-insp-skill', s.inspectorSkill);
  setField('frg-familiarity', s.familiarity);
  setField('frg-view-light', s.viewLight);
  setField('frg-view-dist', s.viewDistM);
  setField('frg-dialogue-min', s.dialogueMin);
  setField('frg-ref-sample', s.hasReferenceSample);
  setField('frg-attire-mismatch', s.attireMismatch);

  const isDisguise = s.mode === 'disguise';
  document.getElementById('frg-disguise-tier-row')?.classList.toggle('hidden', !isDisguise);
  document.getElementById('frg-fam-row')?.classList.toggle('hidden', !isDisguise);
  document.getElementById('frg-light-row')?.classList.toggle('hidden', !isDisguise);
  document.getElementById('frg-dist-row')?.classList.toggle('hidden', !isDisguise);
  document.getElementById('frg-dialogue-row')?.classList.toggle('hidden', !isDisguise);
  document.getElementById('frg-mismatch-row')?.classList.toggle('hidden', !isDisguise);
  document.getElementById('frg-doc-type-row')?.classList.toggle('hidden', isDisguise);
  document.getElementById('frg-inspection-row')?.classList.toggle('hidden', isDisguise);

  const out = evaluateForgeryScenario(s);
  const toneColor = (tone) => (tone === 'ok' ? '#3fb950' : tone === 'warn' ? '#fde047' : '#ff6b6b');

  const badgeEl = document.getElementById('frg-verdict-badge');
  if (badgeEl) {
    badgeEl.textContent = out.verdict;
    badgeEl.style.color = toneColor(out.verdictTone);
  }

  const sceneLabel = document.getElementById('frg-scene-label');
  if (sceneLabel) sceneLabel.textContent = `${s.sceneName} (${FORG_MODES[s.mode].shortLabel})`;
  const qualFlag = document.getElementById('frg-quality-flag');
  if (qualFlag) {
    qualFlag.textContent = `Quality: ${s.craftedLabel}`;
    qualFlag.style.color = s.craftedQualityPct >= 75 ? '#3fb950' : s.craftedQualityPct >= 50 ? '#fde047' : '#ff6b6b';
  }
  const qualFill = document.getElementById('frg-quality-fill');
  if (qualFill) {
    qualFill.style.width = `${Math.min(100, Math.max(0, s.craftedQualityPct))}%`;
    qualFill.style.backgroundColor = s.craftedQualityPct >= 75 ? '#3fb950' : s.craftedQualityPct >= 50 ? '#d99b38' : '#d9534f';
  }
  const noteEl = document.getElementById('frg-scene-note');
  if (noteEl) noteEl.textContent = s.notes || FORG_MODES[s.mode].desc;

  // Card 1: Craft / Prep
  const craftEl = document.getElementById('frg-out-craft-pct');
  if (craftEl) {
    craftEl.textContent = `${out.craftPct}% Prep / Craft`;
    craftEl.style.color = out.craftPct >= 66 ? '#3fb950' : out.craftPct >= 40 ? '#fde047' : '#ff6b6b';
  }
  const prepEl = document.getElementById('frg-out-prep-time');
  if (prepEl) {
    prepEl.textContent = `Prep Time: ~${out.prepTimeMin >= 120 ? (out.prepTimeMin / 60).toFixed(1) + ' h' : out.prepTimeMin + ' min'} • Quality ${s.craftedQualityPct}%`;
  }
  const facEl = document.getElementById('frg-out-factors');
  if (facEl) facEl.textContent = out.factors.join(' • ');

  // Card 2: Pass Inspection
  const passEl = document.getElementById('frg-out-pass-pct');
  if (passEl) {
    passEl.textContent = `${out.passInspectionPct}% Pass Check`;
    passEl.style.color = out.passInspectionPct >= 66 ? '#3fb950' : out.passInspectionPct >= 38 ? '#fde047' : '#ff6b6b';
  }
  const physEl = document.getElementById('frg-out-physics');
  if (physEl) physEl.textContent = out.physicsLabel;
  const warnEl = document.getElementById('frg-out-warnings');
  if (warnEl) {
    if (out.warnings.length > 0) {
      warnEl.textContent = out.warnings[0];
      warnEl.style.color = '#fde047';
    } else {
      warnEl.textContent = isDisguise
        ? 'Distance, lighting, and vocal exposure are well within disguise tolerance.'
        : 'Substrate, security features, and checkpoint check aligned cleanly.';
      warnEl.style.color = '';
    }
  }

  // Card 3: Status & Roll Result
  const statusEl = document.getElementById('frg-out-status');
  if (statusEl) {
    if (s.lastRollOutcome) {
      if (s.lastRollOutcome.action === 'craft') {
        statusEl.textContent = s.craftedLabel.toUpperCase();
        statusEl.style.color = s.craftedQualityPct >= 75 ? '#3fb950' : s.craftedQualityPct >= 50 ? '#fde047' : '#ff6b6b';
      } else {
        const t = s.lastRollOutcome.tier;
        statusEl.textContent = t === 'passed' ? 'PASSED CHECK' : t === 'probing' ? 'PROBING FOLLOW-UP' : 'EXPOSED!';
        statusEl.style.color = t === 'passed' ? '#3fb950' : t === 'probing' ? '#fde047' : '#ff6b6b';
      }
    } else {
      statusEl.textContent = 'READY';
      statusEl.style.color = '#9aa7b8';
    }
  }

  const rollResEl = document.getElementById('frg-out-roll-result');
  if (rollResEl) {
    if (s.lastRollOutcome) {
      rollResEl.textContent = s.lastRollOutcome.summary;
      rollResEl.style.color = s.lastRollOutcome.success ? '#3fb950' : (s.lastRollOutcome.tier === 'probing' ? '#fde047' : '#ff6b6b');
    } else {
      rollResEl.textContent = 'Roll Prep to craft a Masterwork or Flawed result, then Test Check against guards, UV loupes, or RFID scanners.';
      rollResEl.style.color = '';
    }
  }

  return out;
}
