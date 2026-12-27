/**
 * AI Scene & Encounter Setup Modal Controller (`partials/modals/ai-setup.html`).
 */

import { loadAiConfig, saveAiConfig } from '../ai-fill.js';
import { queryGeminiForEncounterSetup, applyAiEncounterSetup } from '../ai-setup.js';
import { getGameSettings, GENRE_PROFILES, MEDICAL_ERA_SPECS } from '../settings.js';
import { getSpeciesSpec } from '../species.js';
import { saveDatabase } from '../data.js';
import { refreshVehiclesView } from './vehicles-panel.js';
import { syncEnvStateToDom, syncTargetControls, refreshBallisticsView } from './workbench.js';
import {
  appHooks,
  clearSimState,
  db,
  drawMap,
  persistAndRefresh,
  syncDockVisibility,
  syncMapGeometryToSimulator
} from './state.js';

let stagedPlan = null;
let activeAbortCtrl = null;
const rememberedPcIds = new Set();

function renderSettingsContextBadge() {
  const badge = document.getElementById('ai-setup-settings-badge');
  if (!badge) return;
  const gs = getGameSettings();
  const genre = GENRE_PROFILES[gs.genreProfile] || GENRE_PROFILES.modern_realistic;
  const era = MEDICAL_ERA_SPECS[gs.medicalEra] || MEDICAL_ERA_SPECS.modern;
  const flags = [];
  if (gs.enabledFeatures?.fantasyRules) flags.push('Fantasy');
  if (gs.enabledFeatures?.scifiRules) flags.push('Sci-Fi');
  if (gs.enabledFeatures?.horrorRules) flags.push('Horror');
  if (gs.enabledFeatures?.vehicles) flags.push('Vehicles');
  badge.textContent = `${genre.label} • ${era.key.toUpperCase()}${flags.length ? ` • ${flags.join('/')}` : ''}`;
}

function renderPcChecklist() {
  const wrap = document.getElementById('ai-setup-pc-list');
  const tpl = document.getElementById('tpl-ai-setup-pc-chip');
  if (!wrap || !tpl) return;
  wrap.replaceChildren();
  const combatants = Array.isArray(db.combatants) ? db.combatants : [];
  if (combatants.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'muted-text';
    empty.style.fontSize = '0.76rem';
    empty.textContent = 'No existing combatants in roster — AI will populate the full encounter.';
    wrap.appendChild(empty);
    return;
  }
  combatants.forEach((c) => {
    const frag = tpl.content.cloneNode(true);
    const chip = frag.querySelector('.ai-setup-pc-chip');
    const cb = frag.querySelector('.ai-setup-pc-cb');
    const nameEl = frag.querySelector('.ai-setup-pc-name');
    const metaEl = frag.querySelector('.ai-setup-pc-meta');
    const sp = getSpeciesSpec(c);
    const wpn = (db.weapons || []).find((w) => w.id === c.weaponId);
    const mw = (db.meleeWeapons || []).find((m) => m.id === c.meleeWeaponId);
    const gearTag = wpn ? wpn.name : (mw ? mw.name : 'Unarmed');

    cb.value = c.id;
    cb.checked = rememberedPcIds.has(c.id);
    chip.classList.toggle('is-checked', cb.checked);
    nameEl.textContent = c.name || c.id;
    metaEl.textContent = `${sp.shortLabel || sp.label} • ${gearTag}`;
    cb.addEventListener('change', () => {
      if (cb.checked) rememberedPcIds.add(c.id);
      else rememberedPcIds.delete(c.id);
      chip.classList.toggle('is-checked', cb.checked);
    });
    wrap.appendChild(frag);
  });
}

function getSelectedPcIds() {
  const ids = [];
  document.querySelectorAll('#ai-setup-pc-list .ai-setup-pc-cb:checked').forEach((cb) => {
    if (cb.value) ids.push(cb.value);
  });
  return ids;
}

function renderPlanPreview(plan) {
  const box = document.getElementById('ai-setup-preview-box');
  const applyBtn = document.getElementById('btn-ai-setup-apply');
  if (!box) return;
  if (!plan) {
    box.classList.add('hidden');
    if (applyBtn) applyBtn.disabled = true;
    return;
  }
  box.classList.remove('hidden');
  if (applyBtn) applyBtn.disabled = false;

  const titleEl = document.getElementById('ai-setup-prev-title');
  const modeEl = document.getElementById('ai-setup-prev-mode');
  const briefEl = document.getElementById('ai-setup-prev-briefing');
  const statsEl = document.getElementById('ai-setup-prev-stats');
  const npcsEl = document.getElementById('ai-setup-prev-npcs');
  const custEl = document.getElementById('ai-setup-prev-custom');

  if (titleEl) titleEl.textContent = plan.sceneTitle || 'AI Encounter Plan';
  if (modeEl) modeEl.textContent = plan.sceneMode === 'vehicle_chase' ? 'Vehicle Chase' : '2D Tactical Combat';
  if (briefEl) briefEl.textContent = plan.briefing || '';

  const env = plan.atmosphere || {};
  const tm = plan.tacticalMap || {};
  const pcCount = getSelectedPcIds().length;
  const statBits = [
    `Protected PCs: ${pcCount}`,
    `NPCs: ${(plan.npcs || []).length}`,
    `Env: ${env.tempC ?? 18}°C, ${env.ambientLight || 'daylight'}, Wind ${env.windSpeedMs ?? 0} m/s`,
    `Map: ${(tm.obstacles || []).length} cover, ${(tm.terrainFeatures || []).length} terrain, ${(tm.objects || []).length} props`
  ];
  if ((plan.vehicles || []).length > 0) {
    statBits.push(`Vehicles: ${plan.vehicles.length}`);
  }
  if (statsEl) statsEl.textContent = statBits.join('  •  ');

  if (npcsEl) {
    const npcList = (plan.npcs || []).map((n) => {
      const conds = Array.isArray(n.conditions) && n.conditions.length > 0
        ? ` [${n.conditions.map((c) => c.conditionKey).join(', ')}]`
        : '';
      const wpn = n.weaponRef || n.meleeWeaponRef || 'unarmed';
      return `${n.name} (${n.species}, ${wpn}, @ ${n.xM}m/${n.yM}m${conds})`;
    });
    npcsEl.textContent = npcList.length > 0
      ? 'Generated NPCs: ' + npcList.join('  |  ')
      : 'Generated NPCs: None';
  }

  if (custEl) {
    const customBits = [];
    if ((plan.customMonsters || []).length > 0) {
      const svgs = plan.customMonsters.filter((m) => m.svgFront || m.svgSide).length;
      customBits.push(`Custom Monsters (${plan.customMonsters.length}, ${svgs} SVG): ${plan.customMonsters.map((m) => m.name).join(', ')}`);
    }
    if ((plan.customVehicleArchetypes || []).length > 0) {
      const svgs = plan.customVehicleArchetypes.filter((v) => v.svgSide || v.svgFront).length;
      customBits.push(`Custom Vehicles (${plan.customVehicleArchetypes.length}, ${svgs} SVG): ${plan.customVehicleArchetypes.map((v) => v.name).join(', ')}`);
    }
    const gearNames = [
      ...(plan.customWeapons || []).map((x) => x.name),
      ...(plan.customMeleeWeapons || []).map((x) => x.name),
      ...(plan.customArmors || []).map((x) => x.name),
      ...(plan.customShields || []).map((x) => x.name)
    ];
    if (gearNames.length > 0) {
      customBits.push(`Custom Gear (${gearNames.length}): ${gearNames.join(', ')}`);
    }
    custEl.classList.toggle('hidden', customBits.length === 0);
    custEl.textContent = customBits.join('  •  ');
  }
}

export function openAiSetupModal() {
  renderSettingsContextBadge();
  renderPcChecklist();
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('ai-setup-api-key');
  const modIn = document.getElementById('ai-setup-model');
  if (keyIn) keyIn.value = cfg.apiKey || '';
  if (modIn) modIn.value = cfg.model || 'gemini-2.5-flash';
  document.getElementById('ai-setup-key-bar')?.classList.toggle('hidden', Boolean(cfg.apiKey));
  renderPlanPreview(stagedPlan);
  document.getElementById('ai-setup-modal')?.classList.remove('hidden');
  document.getElementById('ai-setup-prompt')?.focus();
}

export function bindAiSetupModalEvents() {
  document.getElementById('btn-open-ai-setup')?.addEventListener('click', openAiSetupModal);
  const closeModal = () => document.getElementById('ai-setup-modal')?.classList.add('hidden');
  document.getElementById('btn-close-ai-setup')?.addEventListener('click', closeModal);
  document.getElementById('btn-done-ai-setup')?.addEventListener('click', closeModal);
  document.getElementById('ai-setup-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'ai-setup-modal') closeModal();
  });

  document.getElementById('btn-ai-setup-key-toggle')?.addEventListener('click', () => {
    document.getElementById('ai-setup-key-bar')?.classList.toggle('hidden');
  });

  document.getElementById('btn-ai-setup-key-save')?.addEventListener('click', () => {
    const apiKey = (document.getElementById('ai-setup-api-key')?.value || '').trim();
    const model = (document.getElementById('ai-setup-model')?.value || '').trim();
    saveAiConfig({ apiKey, model });
    document.getElementById('ai-setup-key-bar')?.classList.add('hidden');
    const st = document.getElementById('ai-setup-status');
    if (st) st.textContent = apiKey ? 'Gemini API key & model saved (shared with Data Manager).' : 'API key cleared.';
  });

  document.getElementById('btn-ai-setup-pc-all')?.addEventListener('click', () => {
    (db.combatants || []).forEach((c) => rememberedPcIds.add(c.id));
    renderPcChecklist();
  });

  document.getElementById('btn-ai-setup-pc-none')?.addEventListener('click', () => {
    rememberedPcIds.clear();
    renderPcChecklist();
  });

  document.getElementById('btn-ai-setup-cancel')?.addEventListener('click', () => {
    if (activeAbortCtrl) {
      activeAbortCtrl.abort();
      activeAbortCtrl = null;
    }
  });

  document.getElementById('btn-ai-setup-generate')?.addEventListener('click', async () => {
    const promptEl = document.getElementById('ai-setup-prompt');
    const statusEl = document.getElementById('ai-setup-status');
    const genBtn = document.getElementById('btn-ai-setup-generate');
    const cancelBtn = document.getElementById('btn-ai-setup-cancel');
    const applyBtn = document.getElementById('btn-ai-setup-apply');
    const prompt = (promptEl?.value || '').trim();
    const cfg = loadAiConfig();

    if (!cfg.apiKey) {
      document.getElementById('ai-setup-key-bar')?.classList.remove('hidden');
      if (statusEl) statusEl.textContent = 'Enter & Save a Gemini API key first (shared with Data Manager).';
      return;
    }
    if (!prompt) {
      if (statusEl) statusEl.textContent = 'Describe the scene or encounter first.';
      return;
    }

    const playerCharacterIds = getSelectedPcIds();
    const allowPositionPcs = document.getElementById('ai-setup-position-pcs')?.checked !== false;
    const allowCustomEntities = document.getElementById('ai-setup-allow-custom')?.checked !== false;

    if (activeAbortCtrl) activeAbortCtrl.abort();
    activeAbortCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const startMs = Date.now();
    const updateTick = () => {
      const sec = Math.floor((Date.now() - startMs) / 1000);
      if (statusEl) {
        statusEl.textContent = `Generating encounter via ${cfg.model || 'gemini-2.5-flash'} (${sec}s)...`;
        statusEl.style.color = '#38bdf8';
      }
    };
    updateTick();
    const tickTimer = setInterval(updateTick, 1000);

    if (genBtn) genBtn.disabled = true;
    if (applyBtn) applyBtn.disabled = true;
    if (cancelBtn) cancelBtn.classList.remove('hidden');

    try {
      const plan = await queryGeminiForEncounterSetup({
        apiKey: cfg.apiKey,
        model: cfg.model,
        prompt,
        db,
        playerCharacterIds,
        options: { allowPositionPcs, allowCustomEntities },
        signal: activeAbortCtrl ? activeAbortCtrl.signal : null,
        timeoutMs: 75000
      });
      stagedPlan = plan;
      renderPlanPreview(plan);
      const sec = ((Date.now() - startMs) / 1000).toFixed(1);
      if (statusEl) {
        statusEl.textContent = `Scene plan ready in ${sec}s! Review the preview below and click "Apply Scene to Workspace" to commit.`;
        statusEl.style.color = '#3fb950';
      }
    } catch (err) {
      stagedPlan = null;
      renderPlanPreview(null);
      if (statusEl) {
        statusEl.textContent = `AI Setup error: ${err.message}`;
        statusEl.style.color = '#ff807c';
      }
    } finally {
      clearInterval(tickTimer);
      activeAbortCtrl = null;
      if (genBtn) genBtn.disabled = false;
      if (cancelBtn) cancelBtn.classList.add('hidden');
    }
  });

  document.getElementById('btn-ai-setup-apply')?.addEventListener('click', () => {
    if (!stagedPlan) return;
    const playerCharacterIds = getSelectedPcIds();
    const res = applyAiEncounterSetup(db, stagedPlan, {
      playerCharacterIds,
      replaceNpcs: document.getElementById('ai-setup-replace-npcs')?.checked !== false,
      allowPositionPcs: document.getElementById('ai-setup-position-pcs')?.checked !== false,
      applyAtmosphere: document.getElementById('ai-setup-apply-env')?.checked !== false,
      replaceMap: document.getElementById('ai-setup-replace-map')?.checked !== false,
      resetClock: document.getElementById('ai-setup-reset-clock')?.checked !== false,
      addBriefingNote: document.getElementById('ai-setup-reset-clock')?.checked !== false
    });

    clearSimState();
    syncMapGeometryToSimulator();
    saveDatabase(db);
    syncDockVisibility();
    syncEnvStateToDom();
    syncTargetControls();
    persistAndRefresh();
    drawMap();
    appHooks.refreshMeleePanelView?.();
    refreshBallisticsView();
    if (db.uiPanels?.vehicles) refreshVehiclesView();

    const statusEl = document.getElementById('ai-setup-status');
    if (statusEl) {
      statusEl.textContent = `Applied "${res.sceneTitle}": ${res.pcsProtected} PC(s) protected, ${res.npcsAdded} NPC(s) created, ${res.customGearCount} custom gear, ${res.customMonstersCount} monster(s), ${res.customVehiclesCount} vehicle archetype(s) (${res.customSvgCount} custom SVG packs).`;
      statusEl.style.color = '#3fb950';
    }
    stagedPlan = null;
    renderPlanPreview(null);
    renderPcChecklist();
    closeModal();
  });
}
