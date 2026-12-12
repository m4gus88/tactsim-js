import {
  DEFAULT_GAME_SETTINGS,
  GAME_SETTINGS_META,
  GAME_SETTING_PRESETS,
  normalizeGameSettings,
  syncGameSettings,
  areGameSettingsDefault,
  scaleSkillValue,
  scaleSurvivalProb,
  scaleEventProb
} from '../settings.js';
import { exportFilteredDatabaseToJson } from '../data.js';
import { db, appHooks, persistAndRefresh } from './state.js';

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
  return (
    `Preview vs Baseline (1.00×): Skill 5 → ${effSk5.toFixed(1)} • ` +
    `Dispersion ${s.aimDispersionScale.toFixed(2)}× • Action Speed ${s.actionPaceScale.toFixed(2)}× • ` +
    `30% Lethal Wound → ${mort30}% Death Risk • 10 mL/s Bleed → ${bleed10} mL/s • ` +
    `50% Acute Shock → ${incap50}% • 40% Knockdown → ${kd40}%`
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

export function bindSettingsModalEvents() {
  const modal = document.getElementById('settings-modal');
  const topBtn = document.getElementById('btn-open-settings');
  const presetsWrap = document.getElementById('set-presets-btns');
  const previewBox = document.getElementById('set-preview-box');
  const modeBadge = document.getElementById('set-mode-badge');
  const tpl = document.getElementById('tpl-settings-slider-row');

  const rowRefs = new Map();
  const presetBtns = new Map();

  const applyNewSettings = (nextObj) => {
    db.gameSettings = normalizeGameSettings(nextObj);
    syncGameSettings(db.gameSettings);
    persistAndRefresh();
    refreshSettingsModal();
    appHooks.refreshBallisticsView?.();
    appHooks.refreshMeleePanelView?.();
    if (db.uiPanels?.vehicles) appHooks.refreshVehiclesView?.();
  };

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
        applyNewSettings(preset.values);
      });
      presetsWrap.appendChild(btn);
      presetBtns.set(key, btn);
    });
  }

  function refreshSettingsModal() {
    db.gameSettings = normalizeGameSettings(db.gameSettings);
    syncGameSettings(db.gameSettings);
    const s = db.gameSettings;
    const isDef = areGameSettingsDefault(s);
    const activePreset = getActivePresetKey(s);

    if (topBtn) {
      topBtn.classList.toggle('is-modified', !isDef);
      topBtn.textContent = isDef ? 'Settings' : 'Settings *';
    }
    if (modeBadge) {
      modeBadge.textContent = isDef
        ? 'Realistic Baseline (1.00×)'
        : (GAME_SETTING_PRESETS[activePreset]?.label || 'Custom Difficulty');
      modeBadge.classList.toggle('badge-warn', !isDef);
    }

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
