import {
  SLEIGHT_MODES,
  SLEIGHT_ITEM_PROFILES,
  SLEIGHT_POCKET_LOCATIONS,
  SLEIGHT_ATTENTION_TIERS,
  SLEIGHT_GARMENT_LAYERS,
  SLEIGHT_SEARCH_TIERS,
  SLEIGHT_APPEARANCE_BLEND,
  SLEIGHT_SCENARIO_PRESETS,
  normalizeSleightState,
  evaluateSleightScenario
} from '../sleight.js';

let sleightSelectsPopulated = false;

function fillSelectFromMap(id, mapObj) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureSleightSelectsPopulated() {
  if (sleightSelectsPopulated) return;
  if (!document.getElementById('slg-preset')) return;
  fillSelectFromMap('slg-preset', SLEIGHT_SCENARIO_PRESETS);
  fillSelectFromMap('slg-mode', SLEIGHT_MODES);
  fillSelectFromMap('slg-item', SLEIGHT_ITEM_PROFILES);
  fillSelectFromMap('slg-pocket', SLEIGHT_POCKET_LOCATIONS);
  fillSelectFromMap('slg-attention', SLEIGHT_ATTENTION_TIERS);
  fillSelectFromMap('slg-garment', SLEIGHT_GARMENT_LAYERS);
  fillSelectFromMap('slg-search', SLEIGHT_SEARCH_TIERS);
  fillSelectFromMap('slg-appearance', SLEIGHT_APPEARANCE_BLEND);
  sleightSelectsPopulated = true;
}

export function readSleightModalInputs(prevState = null, { presetChanged = false } = {}) {
  const base = normalizeSleightState(prevState);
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

  const chosenPreset = valStr('slg-preset', base.preset);
  if (presetChanged && chosenPreset !== 'custom' && SLEIGHT_SCENARIO_PRESETS[chosenPreset]) {
    const p = SLEIGHT_SCENARIO_PRESETS[chosenPreset];
    return normalizeSleightState(Object.assign({}, base, {
      preset: p.key,
      sceneName: p.sceneName,
      mode: p.mode,
      itemProfile: p.itemProfile,
      pocketLoc: p.pocketLoc,
      attention: p.attention,
      garmentLayer: p.garmentLayer,
      searchTier: p.searchTier,
      hasBumpDistraction: p.hasBumpDistraction,
      hasAccomplice: p.hasAccomplice,
      poorLightCover: p.poorLightCover,
      decoyShielding: p.decoyShielding,
      notes: p.notes || '',
      lastRollOutcome: null
    }));
  }

  const next = normalizeSleightState(Object.assign({}, base, {
    preset: chosenPreset,
    sceneName: valStr('slg-scene-name', base.sceneName),
    mode: valStr('slg-mode', base.mode),
    itemProfile: valStr('slg-item', base.itemProfile),
    pocketLoc: valStr('slg-pocket', base.pocketLoc),
    attention: valStr('slg-attention', base.attention),
    garmentLayer: valStr('slg-garment', base.garmentLayer),
    searchTier: valStr('slg-search', base.searchTier),
    appearanceBlend: valStr('slg-appearance', base.appearanceBlend),
    actorSkill: valNum('slg-actor-skill', base.actorSkill),
    actorAgility: valNum('slg-actor-agi', base.actorAgility),
    targetPerception: valNum('slg-target-perc', base.targetPerception),
    hasBumpDistraction: valChk('slg-bump', base.hasBumpDistraction),
    hasAccomplice: valChk('slg-accomplice', base.hasAccomplice),
    poorLightCover: valChk('slg-poor-light', base.poorLightCover),
    decoyShielding: valChk('slg-decoy', base.decoyShielding),
    coldHandsOrImpaired: valChk('slg-impaired', base.coldHandsOrImpaired)
  }));

  if (next.preset !== 'custom' && SLEIGHT_SCENARIO_PRESETS[next.preset]) {
    const p = SLEIGHT_SCENARIO_PRESETS[next.preset];
    if (
      next.mode !== p.mode ||
      next.itemProfile !== p.itemProfile ||
      next.pocketLoc !== p.pocketLoc ||
      next.searchTier !== p.searchTier
    ) {
      next.preset = 'custom';
    }
  }
  return next;
}

export function renderSleightAiState({ hasKey, model, statusMsg = '', statusKind = '', busy = false }) {
  const badge = document.getElementById('slg-ai-key-status');
  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'gemini'})` : 'API Key Needed';
    badge.classList.toggle('is-ready', Boolean(hasKey));
  }
  const btnFill = document.getElementById('btn-slg-ai-fill');
  if (btnFill) {
    btnFill.disabled = Boolean(busy);
    btnFill.textContent = busy ? 'Analyzing...' : 'Autofill Scene';
  }
  const statusEl = document.getElementById('slg-ai-status');
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.toggle('is-ok', statusKind === 'ok');
    statusEl.classList.toggle('is-err', statusKind === 'err');
  }
}

export function renderSleightModal(sleightState) {
  const modal = document.getElementById('sleight-modal');
  if (!modal) return null;
  ensureSleightSelectsPopulated();
  const s = normalizeSleightState(sleightState);

  const setField = (id, value) => {
    const el = document.getElementById(id);
    if (!el || document.activeElement === el) return;
    if (el.type === 'checkbox') el.checked = Boolean(value);
    else el.value = value === null || value === undefined ? '' : String(value);
  };

  setField('slg-preset', s.preset);
  setField('slg-scene-name', s.sceneName);
  setField('slg-mode', s.mode);
  setField('slg-item', s.itemProfile);
  setField('slg-pocket', s.pocketLoc);
  setField('slg-attention', s.attention);
  setField('slg-garment', s.garmentLayer);
  setField('slg-search', s.searchTier);
  setField('slg-appearance', s.appearanceBlend);
  setField('slg-actor-skill', s.actorSkill);
  setField('slg-actor-agi', s.actorAgility);
  setField('slg-target-perc', s.targetPerception);
  setField('slg-bump', s.hasBumpDistraction);
  setField('slg-accomplice', s.hasAccomplice);
  setField('slg-poor-light', s.poorLightCover);
  setField('slg-decoy', s.decoyShielding);
  setField('slg-impaired', s.coldHandsOrImpaired);

  const isSearch = s.mode === 'conceal_search';
  document.getElementById('slg-pocket-row')?.classList.toggle('hidden', isSearch);
  document.getElementById('slg-attention-row')?.classList.toggle('hidden', isSearch);
  document.getElementById('slg-bump-row')?.classList.toggle('hidden', isSearch || s.mode === 'palm_switch');
  document.getElementById('slg-search-row')?.classList.toggle('hidden', !isSearch);
  document.getElementById('slg-decoy-row')?.classList.toggle('hidden', !isSearch);

  const out = evaluateSleightScenario(s);
  const modeSpec = SLEIGHT_MODES[s.mode];
  const toneColor = (tone) => (tone === 'ok' ? '#3fb950' : tone === 'warn' ? '#fde047' : '#ff6b6b');

  const badgeEl = document.getElementById('slg-verdict-badge');
  if (badgeEl) {
    badgeEl.textContent = out.verdict;
    badgeEl.style.color = toneColor(out.verdictTone);
  }

  const sceneLabel = document.getElementById('slg-scene-label');
  if (sceneLabel) {
    sceneLabel.textContent = s.sceneName;
  }
  const modeFlag = document.getElementById('slg-mode-flag');
  if (modeFlag) {
    modeFlag.textContent = modeSpec.shortLabel;
  }
  const noteEl = document.getElementById('slg-scene-note');
  if (noteEl) {
    noteEl.textContent = s.notes || modeSpec.desc;
  }

  const title1 = document.getElementById('slg-out-title-1');
  if (title1) title1.textContent = isSearch ? 'Concealment Pass Odds' : `${modeSpec.shortLabel} Success Odds`;
  const title2 = document.getElementById('slg-out-title-2');
  if (title2) title2.textContent = isSearch ? 'Contraband Discovery Risk' : 'Target Notice / Tug Risk';

  const actPctEl = document.getElementById('slg-out-action-pct');
  if (actPctEl) {
    actPctEl.textContent = `${out.actionPct}% ${isSearch ? 'Undetected' : 'Success'}`;
    actPctEl.style.color = out.actionPct >= 66 ? '#3fb950' : out.actionPct >= 40 ? '#fde047' : '#ff6b6b';
  }
  const timingEl = document.getElementById('slg-out-timing');
  if (timingEl) {
    timingEl.textContent = isSearch
      ? `Search Time: ~${out.fittsSec}s • Print Ratio: ${out.printingRatio}×`
      : `Fitts Reach/Extract: ${out.fittsSec}s • Window Margin: ${out.windowMarginSec >= 0 ? '+' : ''}${out.windowMarginSec}s`;
  }
  const factorsEl = document.getElementById('slg-out-factors');
  if (factorsEl) {
    factorsEl.textContent = out.factors.join(' • ');
  }

  const notPctEl = document.getElementById('slg-out-notice-pct');
  if (notPctEl) {
    notPctEl.textContent = `${out.noticePct}% ${isSearch ? 'Found' : 'Notice Risk'}`;
    notPctEl.style.color = out.noticePct >= 60 ? '#ff6b6b' : out.noticePct >= 35 ? '#fde047' : '#3fb950';
  }
  const physEl = document.getElementById('slg-out-physics');
  if (physEl) {
    physEl.textContent = out.physicsSummary;
  }
  const warnEl = document.getElementById('slg-out-warnings');
  if (warnEl) {
    if (out.warnings.length > 0) {
      warnEl.textContent = out.warnings[0];
      warnEl.style.color = '#fde047';
    } else {
      warnEl.textContent = isSearch
        ? 'No hard sensor/printing violation flagged.'
        : 'Gaze window & garment masking aligned cleanly.';
      warnEl.style.color = '';
    }
  }

  const verdictEl = document.getElementById('slg-out-verdict');
  if (verdictEl) {
    if (s.lastRollOutcome) {
      const t = s.lastRollOutcome.tier;
      verdictEl.textContent = t === 'crit_clean'
        ? 'GHOST / SEAMLESS'
        : t === 'clean_success' || t === 'concealed'
          ? 'CLEAN PASS'
          : t === 'success_noticed'
            ? 'GOT IT — FELT TUG!'
            : t === 'clean_abort'
              ? 'CLEAN ABORT'
              : t === 'found'
                ? 'CONTRABAND FOUND'
                : 'CAUGHT RED-HANDED!';
      verdictEl.style.color = (t === 'caught' || t === 'found')
        ? '#ff6b6b'
        : (t === 'success_noticed' || t === 'clean_abort')
          ? '#fde047'
          : '#3fb950';
    } else {
      verdictEl.textContent = 'READY';
      verdictEl.style.color = '#9aa7b8';
    }
  }
  const subRollEl = document.getElementById('slg-out-sub-roll');
  if (subRollEl) {
    subRollEl.textContent = isSearch
      ? `Roll <= ${out.actionPct}% to clear screening undetected`
      : `Roll <= ${out.actionPct}% to succeed • Independent Notice check (~${out.noticePct}%)`;
  }

  const rollResEl = document.getElementById('slg-out-roll-result');
  if (rollResEl) {
    if (s.lastRollOutcome) {
      rollResEl.textContent = s.lastRollOutcome.summary;
      rollResEl.style.color = (s.lastRollOutcome.tier === 'caught' || s.lastRollOutcome.tier === 'found')
        ? '#ff6b6b'
        : (s.lastRollOutcome.tier === 'success_noticed' || s.lastRollOutcome.tier === 'clean_abort')
          ? '#fde047'
          : '#3fb950';
    } else {
      rollResEl.textContent = 'Pickpocket/Plant checks split cleanly into Clean Success, Clean Abort, Felt Tug, or Caught Red-Handed.';
      rollResEl.style.color = '';
    }
  }

  return out;
}
