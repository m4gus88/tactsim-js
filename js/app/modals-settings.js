import {
  DEFAULT_GAME_SETTINGS,
  GAME_SETTINGS_META,
  GAME_SETTING_PRESETS,
  MEDICAL_ERA_SPECS,
  FEATURE_TOGGLE_META,
  GENRE_PROFILES,
  normalizeGameSettings,
  syncGameSettings,
  areGameSettingsDefault,
  getMedicalEraSpec,
  scaleSkillValue,
  scaleSurvivalProb,
  scaleEventProb
} from '../settings.js';
import { exportFilteredDatabaseToJson, inspectImportPayload } from '../data.js';
import { db, appHooks, persistAndRefresh, syncDockVisibility } from './state.js';

const GROUP_CONTAINERS = {
  skills: 'set-group-skills',
  deadliness: 'set-group-deadliness',
  effects: 'set-group-effects',
  care: 'set-group-care'
};

function formatPreviewLine(s) {
  const effSk5 = scaleSkillValue(5, s);
  const mort30 = Math.round((1 - scaleSurvivalProb(0.70, s.woundDeadliness)) * 100);
  const kd40 = Math.round(scaleEventProb(0.40, s.knockdownScale) * 100);
  const incap50 = Math.round(scaleEventProb(0.50, s.woundEffectsScale) * 100);
  const bleed10 = (10 * s.bleedRateScale).toFixed(1);
  const era = getMedicalEraSpec(s);
  return (
    `Medical Era: ${era.label.split(' (')[0]} (Max Care ${era.hospitalCeilingPct}% / Sepsis ${Math.round(era.sepsisRiskMult * 100)}%) • ` +
    `Skill 5 → ${effSk5.toFixed(1)} • Disp ${s.aimDispersionScale.toFixed(2)}× • Pace ${s.actionPaceScale.toFixed(2)}× • ` +
    `30% Lethal → ${mort30}% • Bleed ${bleed10} mL/s • Shock ${incap50}% • KD ${kd40}%`
  );
}

function getActivePresetKey(settings) {
  const s = normalizeGameSettings(settings);
  for (const [key, preset] of Object.entries(GAME_SETTING_PRESETS)) {
    const match = GAME_SETTINGS_META.every(
      (m) => Math.abs((s[m.key] ?? 1) - preset.values[m.key]) < 0.005
    );
    if (match) return key;
  }
  return 'custom';
}

export function applyGenreUiVisibility(settings = db.gameSettings) {
  const s = normalizeGameSettings(settings);
  const feat = s.enabledFeatures || {};
  const showVehicles = feat.vehicles !== false;
  const showModernTech = feat.modernTechSolvers !== false;
  const showExplosives = feat.explosiveOrdnance !== false;
  const showFantasy = Boolean(feat.fantasyRules);
  const showScifi = Boolean(feat.scifiRules);

  document.getElementById('btn-toggle-vehicles')?.classList.toggle('hidden', !showVehicles);
  document.getElementById('btn-open-hotwiring')?.classList.toggle('hidden', !showVehicles);
  document.getElementById('btn-open-comms')?.classList.toggle('hidden', !showModernTech);
  document.getElementById('btn-open-hacking')?.classList.toggle('hidden', !(showModernTech || showScifi));
  document.getElementById('btn-open-security-bypass')?.classList.toggle('hidden', !(showModernTech || showScifi));
  document.getElementById('btn-open-airborne')?.classList.toggle('hidden', !(showModernTech || showScifi));
  document.getElementById('btn-open-eod')?.classList.toggle('hidden', !showExplosives);
  document.getElementById('btn-open-demolition')?.classList.toggle('hidden', !showExplosives);
  document.getElementById('btn-open-eva')?.classList.toggle('hidden', !showScifi);
  document.getElementById('btn-sim-mode-explosive')?.classList.toggle('hidden', !showExplosives);
  document.getElementById('btn-open-magic')?.classList.toggle('hidden', !showFantasy);
  document.querySelectorAll('[data-scifi-only="true"]').forEach((el) => {
    el.classList.toggle('hidden', !showScifi);
  });

  if (!showVehicles && db.uiPanels?.vehicles) {
    db.uiPanels.vehicles = false;
    syncDockVisibility();
  }
  if (!showExplosives && db.simMode === 'explosive') {
    db.simMode = 'full';
    appHooks.syncTargetControls?.();
  }

  document.body.dataset.genre = s.genreProfile || 'modern_realistic';
  document.body.dataset.medicalEra = s.medicalEra || 'modern';
  appHooks.populateEnvironmentDropdown?.();
  appHooks.refreshVehicleDropdowns?.();
  if (document.getElementById('medical-modal') && !document.getElementById('medical-modal').classList.contains('hidden')) {
    appHooks.refreshMedicalModalView?.();
  }
}

export function bindSettingsModalEvents() {
  const modal = document.getElementById('settings-modal');
  const topBtn = document.getElementById('btn-open-settings');
  const genreBtnsWrap = document.getElementById('set-genre-btns');
  const genreSummaryEl = document.getElementById('set-genre-summary');
  const medEraSel = document.getElementById('set-medical-era-select');
  const loadPackBtn = document.getElementById('btn-set-load-pack');
  const featuresGrid = document.getElementById('set-features-grid');
  const presetsWrap = document.getElementById('set-presets-btns');
  const previewBox = document.getElementById('set-preview-box');
  const modeBadge = document.getElementById('set-mode-badge');
  const tpl = document.getElementById('tpl-settings-slider-row');
  const featTpl = document.getElementById('tpl-settings-feature-chk');

  const rowRefs = new Map();
  const presetBtns = new Map();
  const genreBtns = new Map();
  const featureChks = new Map();

  const applyNewSettings = (nextObj) => {
    db.gameSettings = normalizeGameSettings(nextObj);
    syncGameSettings(db.gameSettings);
    applyGenreUiVisibility(db.gameSettings);
    persistAndRefresh();
    refreshSettingsModal();
    appHooks.refreshBallisticsView?.();
    appHooks.refreshMeleePanelView?.();
    if (db.uiPanels?.vehicles) appHooks.refreshVehiclesView?.();
  };

  if (genreBtnsWrap) {
    genreBtnsWrap.replaceChildren();
    Object.values(GENRE_PROFILES).forEach((prof) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-sm';
      btn.dataset.genreKey = prof.key;
      btn.textContent = prof.label;
      btn.title = prof.summary;
      btn.addEventListener('click', () => {
        applyNewSettings(Object.assign({}, db.gameSettings, {
          genreProfile: prof.key,
          medicalEra: prof.medicalEra,
          enabledFeatures: Object.assign({}, prof.enabledFeatures)
        }));
      });
      genreBtnsWrap.appendChild(btn);
      genreBtns.set(prof.key, btn);
    });
  }

  if (medEraSel) {
    medEraSel.replaceChildren();
    Object.values(MEDICAL_ERA_SPECS).forEach((era) => {
      medEraSel.add(new Option(era.label, era.key));
    });
    medEraSel.addEventListener('change', () => {
      applyNewSettings(Object.assign({}, db.gameSettings, {
        genreProfile: 'custom',
        medicalEra: medEraSel.value
      }));
    });
  }

  if (featuresGrid && featTpl) {
    featuresGrid.replaceChildren();
    FEATURE_TOGGLE_META.forEach((fm) => {
      const frag = featTpl.content.cloneNode(true);
      const chip = frag.querySelector('.set-feature-chip');
      const chk = frag.querySelector('.set-feature-check');
      const lbl = frag.querySelector('.set-feature-lbl');
      chk.dataset.featureKey = fm.key;
      lbl.textContent = fm.label;
      chip.title = fm.hint;
      chk.addEventListener('change', () => {
        const nextFeat = Object.assign({}, db.gameSettings.enabledFeatures, { [fm.key]: chk.checked });
        applyNewSettings(Object.assign({}, db.gameSettings, {
          genreProfile: 'custom',
          enabledFeatures: nextFeat
        }));
      });
      featuresGrid.appendChild(frag);
      featureChks.set(fm.key, chk);
    });
  }

  if (tpl) {
    Object.values(GROUP_CONTAINERS).forEach((cid) => {
      const box = document.getElementById(cid);
      if (box) box.replaceChildren();
    });

    GAME_SETTINGS_META.forEach((meta) => {
      const container = document.getElementById(GROUP_CONTAINERS[meta.group]);
      if (!container) return;

      const frag = tpl.content.cloneNode(true);
      const lbl = frag.querySelector('.set-row-label');
      const badge = frag.querySelector('.set-val-badge');
      const resetBtn = frag.querySelector('.set-row-reset');
      const slider = frag.querySelector('.set-slider');
      const hint = frag.querySelector('.set-row-hint');

      const inputId = 'set-slider-' + meta.key;
      lbl.textContent = meta.label;
      lbl.setAttribute('for', inputId);
      slider.id = inputId;
      slider.min = String(meta.min);
      slider.max = String(meta.max);
      slider.step = String(meta.step);
      slider.dataset.settingKey = meta.key;
      hint.textContent = meta.hint;

      slider.addEventListener('input', () => {
        const val = parseFloat(slider.value);
        if (!Number.isFinite(val)) return;
        const next = Object.assign({}, db.gameSettings, { [meta.key]: val });
        applyNewSettings(next);
      });

      resetBtn.addEventListener('click', () => {
        const next = Object.assign({}, db.gameSettings, { [meta.key]: DEFAULT_GAME_SETTINGS[meta.key] });
        applyNewSettings(next);
      });

      container.appendChild(frag);
      rowRefs.set(meta.key, { slider, badge, resetBtn, meta });
    });
  }

  if (presetsWrap) {
    presetsWrap.replaceChildren();
    Object.entries(GAME_SETTING_PRESETS).forEach(([key, preset]) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-sm';
      btn.dataset.presetKey = key;
      btn.textContent = preset.label;
      btn.title = preset.summary;
      btn.addEventListener('click', () => {
        applyNewSettings(Object.assign({}, db.gameSettings, preset.values));
      });
      presetsWrap.appendChild(btn);
      presetBtns.set(key, btn);
    });
  }

  function refreshSettingsModal() {
    db.gameSettings = normalizeGameSettings(db.gameSettings);
    syncGameSettings(db.gameSettings);
    applyGenreUiVisibility(db.gameSettings);
    const s = db.gameSettings;
    const isDef = areGameSettingsDefault(s);
    const activePreset = getActivePresetKey(s);
    const genreProf = GENRE_PROFILES[s.genreProfile] || null;

    if (topBtn) {
      topBtn.classList.toggle('is-modified', !isDef);
      const shortGenre = genreProf && genreProf.key !== 'modern_realistic' ? ` [${genreProf.key.replace('_', ' ')}]` : (s.genreProfile === 'custom' ? ' [custom]' : '');
      topBtn.textContent = isDef ? 'Settings' : `Settings${shortGenre || ' *'}`;
    }
    if (modeBadge) {
      const gLbl = genreProf ? genreProf.label.replace(' (Default)', '') : 'Custom Genre';
      const dLbl = activePreset === 'realistic' ? '1.00×' : (GAME_SETTING_PRESETS[activePreset]?.label || 'Custom Sliders');
      modeBadge.textContent = isDef ? 'Modern Realistic • 1.00×' : `${gLbl} • ${dLbl}`;
      modeBadge.classList.toggle('badge-warn', !isDef);
    }

    genreBtns.forEach((btn, key) => {
      btn.classList.toggle('active', key === s.genreProfile);
    });
    if (genreSummaryEl) {
      genreSummaryEl.textContent = genreProf ? genreProf.summary : 'Custom genre feature & medical era ruleset.';
    }
    if (medEraSel) medEraSel.value = s.medicalEra || 'modern';
    if (loadPackBtn) {
      const packLbl = genreProf?.recommendedPackLabel || 'Era Gear Pack';
      loadPackBtn.textContent = `Load ${packLbl}…`;
      loadPackBtn.dataset.packPath = genreProf?.recommendedPack || 'data/modern-default.json';
    }
    featureChks.forEach((chk, k) => {
      chk.checked = Boolean(s.enabledFeatures?.[k]);
    });

    presetBtns.forEach((btn, key) => {
      btn.classList.toggle('active', key === activePreset);
    });

    rowRefs.forEach(({ slider, badge, resetBtn, meta }) => {
      const val = Number(s[meta.key] ?? 1.0);
      slider.value = val.toFixed(2);
      badge.textContent = `${val.toFixed(2)}${meta.unit}`;
      const modified = Math.abs(val - 1.0) >= 0.005;
      badge.classList.toggle('is-modified', modified);
      resetBtn.disabled = !modified;
    });

    if (previewBox) {
      previewBox.textContent = formatPreviewLine(s);
    }
  }

  const closeSettings = () => modal?.classList.add('hidden');
  topBtn?.addEventListener('click', () => {
    refreshSettingsModal();
    modal?.classList.remove('hidden');
  });
  document.getElementById('btn-close-settings')?.addEventListener('click', closeSettings);
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) closeSettings();
  });

  document.getElementById('btn-set-reset')?.addEventListener('click', () => {
    applyNewSettings(DEFAULT_GAME_SETTINGS);
  });

  loadPackBtn?.addEventListener('click', async () => {
    const path = loadPackBtn.dataset.packPath || 'data/modern-default.json';
    try {
      const res = await fetch(path);
      if (!res.ok) throw new Error(`Failed to fetch ${path}`);
      const parsed = await res.json();
      const inspected = inspectImportPayload(parsed);
      closeSettings();
      appHooks.openImportModal?.(path, inspected);
    } catch (err) {
      alert('Failed to load era gear pack: ' + err.message);
    }
  });

  document.getElementById('btn-set-export')?.addEventListener('click', () => {
    exportFilteredDatabaseToJson(
      db,
      {
        includeAll: false,
        selectedIdsByCategory: {},
        includeScene: false,
        includeSettings: true
      },
      'tactsim-settings'
    );
  });

  document.getElementById('btn-set-import')?.addEventListener('click', () => {
    document.getElementById('file-import-input')?.click();
  });

  appHooks.refreshSettingsModal = refreshSettingsModal;
  refreshSettingsModal();
}
