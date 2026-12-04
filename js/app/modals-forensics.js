import { computeEffectiveCapabilities } from '../medical.js';
import {
  createDefaultForensicsState,
  normalizeForensicsState,
  applyForensicsRoll
} from '../forensics.js';
import {
  readForensicsModalInputs,
  renderForensicsModal,
  renderForensicsAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForForensics
} from '../ai-fill.js';
import { db, persistAndRefresh } from './state.js';

let forAiBusy = false;
let forAiStatus = { msg: '', kind: '' };

function getActiveCombatant() {
  const selId = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
  return db.combatants.find((c) => c.id === selId) || db.combatants.at(0) || null;
}

function syncForAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('for-ai-key-input');
  const modIn = document.getElementById('for-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderForensicsAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: forAiStatus.msg,
    statusKind: forAiStatus.kind,
    busy: forAiBusy
  });
}

function renderWithInvestigator() {
  const op = getActiveCombatant();
  renderForensicsModal(db.forensicsCalc, op?.name || null);
}

export function openForensicsModal() {
  db.forensicsCalc = normalizeForensicsState(db.forensicsCalc);
  renderWithInvestigator();
  syncForAiUi();
  document.getElementById('forensics-modal')?.classList.remove('hidden');
}

function closeForensicsModal() {
  document.getElementById('forensics-modal')?.classList.add('hidden');
}

export function bindForensicsModalEvents() {
  document.getElementById('btn-open-forensics')?.addEventListener('click', () => {
    document.getElementById('skills-menu-dropdown')?.classList.add('hidden');
    openForensicsModal();
  });

  document.getElementById('btn-close-forensics')?.addEventListener('click', closeForensicsModal);
  document.getElementById('btn-done-forensics')?.addEventListener('click', closeForensicsModal);

  const syncFromDom = (opts = {}) => {
    db.forensicsCalc = readForensicsModalInputs(db.forensicsCalc, opts);
    renderWithInvestigator();
    persistAndRefresh();
  };

  document.getElementById('for-preset')?.addEventListener('change', () => syncFromDom({ presetChanged: true }));

  [
    'for-mode', 'for-name', 'for-wound', 'for-caliber', 'for-gsr', 'for-brass',
    'for-spatter', 'for-angle', 'for-hours', 'for-temp', 'for-wind', 'for-cloth',
    'for-skill', 'for-kit', 'for-light', 'for-minutes', 'for-contam', 'for-decep'
  ].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', () => syncFromDom());
  });

  document.getElementById('btn-for-pull-inv')?.addEventListener('click', () => {
    const op = getActiveCombatant();
    if (!op) return;
    const eff = computeEffectiveCapabilities(op);
    db.forensicsCalc = normalizeForensicsState(Object.assign({}, db.forensicsCalc, {
      investigatorSkill: Math.max(1, Math.min(10, Math.round(eff.effectiveSkill * 10) / 10))
    }));
    renderWithInvestigator();
    persistAndRefresh();
  });

  document.getElementById('btn-for-pull-victim')?.addEventListener('click', () => {
    const victim = getActiveCombatant();
    if (!victim) return;
    const wounds = victim.medical?.wounds || [];
    const primary = wounds.at(-1) || null;
    let woundClass = 'small_caliber_fmj';
    let spatterType = 'passive_drip';
    if (primary) {
      const lbl = String(primary.label || primary.hitZone || '').toLowerCase();
      if ((primary.blastKpa || 0) >= 35 || lbl.includes('blast') || lbl.includes('frag')) {
        woundClass = 'blast_frag';
        spatterType = 'high_vel_gunshot';
      } else if (lbl.includes('cut') || lbl.includes('stab') || lbl.includes('slash')) {
        woundClass = 'edged_blade';
        spatterType = (primary.totalBleedMlSec || 0) >= 2.0 ? 'arterial_spurt' : 'medium_blunt_swing';
      } else if (lbl.includes('blunt') || lbl.includes('club') || lbl.includes('crush')) {
        woundClass = 'heavy_blunt';
        spatterType = 'medium_blunt_swing';
      } else if ((primary.maxTempCavityCm || 0) >= 5.0 || (primary.totalEnergyDepositedJ || 0) >= 1200) {
        woundClass = 'rifle_hv_cavitation';
        spatterType = 'high_vel_gunshot';
      } else {
        woundClass = 'small_caliber_fmj';
        spatterType = (primary.totalBleedMlSec || 0) >= 2.0 ? 'arterial_spurt' : 'high_vel_gunshot';
      }
    }
    const clothKey = victim.medical?.survival?.clothing;
    const bodyClothing = (clothKey === 'winter_parka' || clothKey === 'arctic_parka' || clothKey === 'heavy_armor_kit')
      ? 'heavy_jacket'
      : 'light_shirt';

    db.forensicsCalc = normalizeForensicsState(Object.assign({}, db.forensicsCalc, {
      preset: 'custom',
      sceneName: `Body / Wound Exam (${victim.name})`,
      woundClass,
      spatterType,
      bodyClothing
    }));
    renderWithInvestigator();
    persistAndRefresh();
  });

  document.getElementById('btn-for-pull-weapon')?.addEventListener('click', () => {
    const op = getActiveCombatant();
    if (!op) return;
    const wpn = (db.weapons || []).find((w) => w.id === op.weaponId);
    const ammo = (db.ammo || []).find((a) => a.id === op.ammoId);
    const cat = String(wpn?.weaponCategory || '').toLowerCase();
    const calMm = ammo?.caliberMm || wpn?.caliberMm || 9.0;
    let woundClass = 'small_caliber_fmj';
    let brassPattern = 'tight_extractor';
    if (cat === 'shotgun' || ammo?.pelletCount > 1) {
      woundClass = 'shotgun_wad_pellets';
    } else if ((ammo?.muzzleVelocityMs || 400) >= 640 || cat === 'rifle' || cat === 'carbine' || cat === 'dmr') {
      woundClass = 'rifle_hv_cavitation';
    }
    if (String(wpn?.actionType || wpn?.name || '').toLowerCase().includes('revolver') || cat === 'revolver') {
      brassPattern = 'none_absent';
    } else if ((wpn?.cyclicRpm || 0) >= 550) {
      brassPattern = 'scattered_auto';
    }

    db.forensicsCalc = normalizeForensicsState(Object.assign({}, db.forensicsCalc, {
      preset: 'custom',
      mode: 'ballistic_scene',
      woundClass,
      bulletCaliberMm: Math.round(calMm * 100) / 100,
      brassPattern
    }));
    renderWithInvestigator();
    persistAndRefresh();
  });

  document.getElementById('btn-for-pull-weather')?.addEventListener('click', () => {
    const env = db.environment || {};
    db.forensicsCalc = normalizeForensicsState(Object.assign({}, db.forensicsCalc, {
      envTempC: Number.isFinite(env.tempC) ? env.tempC : 20,
      envWindMs: Number.isFinite(env.windSpeedMs) ? env.windSpeedMs : 1.0
    }));
    renderWithInvestigator();
    persistAndRefresh();
  });

  document.getElementById('btn-for-roll')?.addEventListener('click', () => {
    db.forensicsCalc = readForensicsModalInputs(db.forensicsCalc);
    const d100Raw = document.getElementById('for-d100-input')?.value;
    const rollVal = d100Raw !== '' ? Number(d100Raw) : null;
    db.forensicsCalc = applyForensicsRoll(db.forensicsCalc, rollVal);
    renderWithInvestigator();
    persistAndRefresh();
  });

  document.getElementById('btn-for-reset-attempt')?.addEventListener('click', () => {
    db.forensicsCalc = normalizeForensicsState(Object.assign({}, db.forensicsCalc, {
      phasesCompleted: 0,
      lastRollOutcome: null
    }));
    renderWithInvestigator();
    persistAndRefresh();
  });

  document.getElementById('btn-for-reset-all')?.addEventListener('click', () => {
    db.forensicsCalc = createDefaultForensicsState();
    forAiStatus = { msg: '', kind: '' };
    renderWithInvestigator();
    syncForAiUi();
    persistAndRefresh();
  });

  document.getElementById('btn-for-ai-settings')?.addEventListener('click', () => {
    document.getElementById('for-ai-settings')?.classList.toggle('hidden');
    syncForAiUi();
  });

  document.getElementById('btn-for-ai-save-cfg')?.addEventListener('click', () => {
    const keyVal = document.getElementById('for-ai-key-input')?.value || '';
    const modVal = document.getElementById('for-ai-model-input')?.value || 'gemini-2.5-flash';
    saveAiConfig({ apiKey: keyVal, model: modVal });
    forAiStatus = { msg: 'Saved Gemini API settings locally.', kind: 'ok' };
    syncForAiUi();
  });

  document.getElementById('btn-for-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    forAiStatus = { msg: 'Cleared Gemini API key.', kind: 'ok' };
    syncForAiUi();
  });

  document.getElementById('btn-for-ai-fill')?.addEventListener('click', async () => {
    if (forAiBusy) return;
    const query = document.getElementById('for-ai-query')?.value?.trim() || '';
    if (!query) {
      forAiStatus = { msg: 'Enter a crime-scene description first.', kind: 'err' };
      syncForAiUi();
      return;
    }
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('for-ai-settings')?.classList.remove('hidden');
      forAiStatus = { msg: 'Paste a Gemini API key in API Settings first.', kind: 'err' };
      syncForAiUi();
      return;
    }

    forAiBusy = true;
    forAiStatus = { msg: `Autofilling crime scene via ${cfg.model}…`, kind: 'busy' };
    syncForAiUi();

    try {
      const { forensics, notes, model } = await queryGeminiForForensics({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const prev = readForensicsModalInputs(db.forensicsCalc);
      db.forensicsCalc = normalizeForensicsState(Object.assign({}, prev, forensics, {
        phasesCompleted: 0,
        lastRollOutcome: null
      }));
      renderWithInvestigator();
      persistAndRefresh();
      forAiStatus = {
        msg: `Filled (${model}): ${db.forensicsCalc.sceneName}${notes ? ` — ${notes}` : ''}`,
        kind: 'ok'
      };
    } catch (err) {
      forAiStatus = { msg: `AI Autofill failed: ${err?.message || err}`, kind: 'err' };
    } finally {
      forAiBusy = false;
      syncForAiUi();
    }
  });
}
