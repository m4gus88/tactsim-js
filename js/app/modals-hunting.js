import { computeEffectiveCapabilities } from '../medical.js';
import { getEffectiveNonCombatSkill } from '../character-gen.js';
import { deriveScentProfile } from '../appearance.js';
import { simulateInternalBallistics } from '../internal-ballistics.js';
import {
  createDefaultHuntingState,
  normalizeHuntingState,
  applyHuntingRoll
} from '../hunting.js';
import {
  readHuntingModalInputs,
  renderHuntingModal,
  renderHuntingAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForHunting
} from '../ai-fill.js';
import { db, persistAndRefresh } from './state.js';

let huntAiBusy = false;
let huntAiStatus = { msg: '', kind: '' };

function getActiveCombatant() {
  const selId = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
  return db.combatants.find((c) => c.id === selId) || db.combatants.at(0) || null;
}

function syncHuntAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('hunt-ai-key-input');
  const modIn = document.getElementById('hunt-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderHuntingAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: huntAiStatus.msg,
    statusKind: huntAiStatus.kind,
    busy: huntAiBusy
  });
}

function renderWithHunter() {
  const op = getActiveCombatant();
  renderHuntingModal(db.huntingCalc, op?.name || null);
}

export function openHuntingModal() {
  db.huntingCalc = normalizeHuntingState(db.huntingCalc);
  renderWithHunter();
  syncHuntAiUi();
  document.getElementById('hunting-modal')?.classList.remove('hidden');
}

function closeHuntingModal() {
  document.getElementById('hunting-modal')?.classList.add('hidden');
}

export function bindHuntingModalEvents() {
  document.getElementById('btn-open-hunting')?.addEventListener('click', () => {
    document.getElementById('survival-menu-dropdown')?.classList.add('hidden');
    openHuntingModal();
  });

  document.getElementById('btn-close-hunting')?.addEventListener('click', closeHuntingModal);
  document.getElementById('btn-done-hunting')?.addEventListener('click', closeHuntingModal);

  const syncFromDom = (opts = {}) => {
    db.huntingCalc = readHuntingModalInputs(db.huntingCalc, opts);
    renderWithHunter();
    persistAndRefresh();
  };

  document.getElementById('hunt-preset')?.addEventListener('change', () => syncFromDom({ presetChanged: true }));
  document.getElementById('hunt-weapon')?.addEventListener('change', () => syncFromDom({ weaponChanged: true }));

  [
    'hunt-mode', 'hunt-name', 'hunt-quarry', 'hunt-biome', 'hunt-window',
    'hunt-wind-angle', 'hunt-noise', 'hunt-energy', 'hunt-eff-range', 'hunt-dist',
    'hunt-hunter-skill', 'hunt-shot-skill', 'hunt-trap-type', 'hunt-trap-count',
    'hunt-soak', 'hunt-bait', 'hunt-temp', 'hunt-hum', 'hunt-wind', 'hunt-scent-profile',
    'hunt-broadhead', 'hunt-knife', 'hunt-scent-mask'
  ].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', () => syncFromDom());
  });

  document.getElementById('btn-hunt-pull-hunter')?.addEventListener('click', () => {
    const op = getActiveCombatant();
    if (!op) return;
    const eff = computeEffectiveCapabilities(op);
    const wpn = (db.weapons || []).find((w) => w.id === op.weaponId) || null;
    const ammo = (db.ammo || []).find((a) => a.id === op.ammoId) || null;
    const hasKnife = ['mwpn_combat_knife', 'mwpn_machete', 'mwpn_rondel'].includes(op.meleeWeaponId)
      || (op.inventory || []).some((it) => /knife|blade|skin|machete/i.test(it.name || ''));

    let weaponEnergyJ = db.huntingCalc?.weaponEnergyJ || 1500;
    let effRangeM = db.huntingCalc?.effRangeM || 150;
    let isBroadhead = false;
    let shotSkill = eff.effectiveSkill;
    let weaponPreset = 'custom';

    if (wpn) {
      const cat = wpn.weaponCategory || 'firearm';
      const isArch = cat === 'bow' || cat === 'crossbow';
      isBroadhead = isArch && (ammo?.bulletType === 'Broadhead' || !ammo?.bulletType);
      shotSkill = isArch ? (op.archerySkill || eff.effectiveSkill) : eff.effectiveSkill;
      if (wpn && ammo) {
        try {
          const ib = simulateInternalBallistics({
            weapon: wpn,
            ammo,
            tempC: db.environment?.tempC ?? 15
          });
          if (ib && Number.isFinite(ib.muzzleEnergyJ)) {
            const perPelletScale = (ammo.pelletCount || 1) > 1 ? 0.16 : 0.72; // realistic energy remaining at hunting range
            weaponEnergyJ = Math.round(ib.muzzleEnergyJ * perPelletScale);
          }
        } catch {
          weaponEnergyJ = isArch ? 85 : 1400;
        }
      } else {
        weaponEnergyJ = isArch ? 85 : 1400;
      }
      effRangeM = isArch ? (cat === 'crossbow' ? 48 : 34) : (ammo?.pelletCount > 1 ? 40 : 180);
    }

    db.huntingCalc = normalizeHuntingState(Object.assign({}, db.huntingCalc, {
      preset: 'custom',
      weaponPreset,
      weaponEnergyJ,
      effRangeM,
      isBroadhead,
      hunterSkill: getEffectiveNonCombatSkill(op, 'survival', db, 5),
      shotSkill: Math.max(1, Math.min(10, Math.round(shotSkill * 10) / 10)),
      scentProfile: deriveScentProfile(op),
      hasSharpKnife: Boolean(hasKnife || db.huntingCalc?.hasSharpKnife)
    }));
    renderWithHunter();
    persistAndRefresh();
  });

  document.getElementById('btn-hunt-pull-weather')?.addEventListener('click', () => {
    const env = db.environment || {};
    const amb = env.ambientLight || 'daylight';
    const timeWindow = (amb === 'starlight' || amb === 'pitch_dark')
      ? 'night_nocturnal'
      : amb === 'twilight'
        ? 'dawn_dusk'
        : (db.huntingCalc?.timeWindow || 'morning_late');

    db.huntingCalc = normalizeHuntingState(Object.assign({}, db.huntingCalc, {
      airTempC: Number.isFinite(env.tempC) ? env.tempC : 12,
      humidityPct: Number.isFinite(env.humidityPct) ? env.humidityPct : 65,
      windSpeedMs: Number.isFinite(env.windSpeedMs) ? env.windSpeedMs : 3.0,
      timeWindow
    }));
    renderWithHunter();
    persistAndRefresh();
  });

  document.getElementById('btn-hunt-roll')?.addEventListener('click', () => {
    db.huntingCalc = readHuntingModalInputs(db.huntingCalc);
    const d100Raw = document.getElementById('hunt-d100-input')?.value;
    const rollVal = d100Raw !== '' ? Number(d100Raw) : null;
    const { state: nextSt } = applyHuntingRoll(db.huntingCalc, rollVal);
    db.huntingCalc = nextSt;
    renderWithHunter();
    persistAndRefresh();
  });

  document.getElementById('btn-hunt-reset-bag')?.addEventListener('click', () => {
    db.huntingCalc = normalizeHuntingState(Object.assign({}, db.huntingCalc, {
      hoursSpent: 0,
      animalsHarvested: 0,
      totalEdibleKg: 0,
      totalHarvestKcal: 0,
      lastRollOutcome: null
    }));
    renderWithHunter();
    persistAndRefresh();
  });

  document.getElementById('btn-hunt-reset-all')?.addEventListener('click', () => {
    db.huntingCalc = createDefaultHuntingState();
    huntAiStatus = { msg: '', kind: '' };
    renderWithHunter();
    syncHuntAiUi();
    persistAndRefresh();
  });

  document.getElementById('btn-hunt-ai-settings')?.addEventListener('click', () => {
    document.getElementById('hunt-ai-settings')?.classList.toggle('hidden');
    syncHuntAiUi();
  });

  document.getElementById('btn-hunt-ai-save-cfg')?.addEventListener('click', () => {
    const keyVal = document.getElementById('hunt-ai-key-input')?.value || '';
    const modVal = document.getElementById('hunt-ai-model-input')?.value || 'gemini-2.5-flash';
    saveAiConfig({ apiKey: keyVal, model: modVal });
    huntAiStatus = { msg: 'Saved Gemini API settings locally.', kind: 'ok' };
    syncHuntAiUi();
  });

  document.getElementById('btn-hunt-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    huntAiStatus = { msg: 'Cleared Gemini API key.', kind: 'ok' };
    syncHuntAiUi();
  });

  document.getElementById('btn-hunt-ai-fill')?.addEventListener('click', async () => {
    if (huntAiBusy) return;
    const query = document.getElementById('hunt-ai-query')?.value?.trim() || '';
    if (!query) {
      huntAiStatus = { msg: 'Enter a hunting ground or quarry description first.', kind: 'err' };
      syncHuntAiUi();
      return;
    }
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('hunt-ai-settings')?.classList.remove('hidden');
      huntAiStatus = { msg: 'Paste a Gemini API key in API Settings first.', kind: 'err' };
      syncHuntAiUi();
      return;
    }

    huntAiBusy = true;
    huntAiStatus = { msg: `Autofilling hunt via ${cfg.model}…`, kind: 'busy' };
    syncHuntAiUi();

    try {
      const { hunt, notes, model } = await queryGeminiForHunting({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query
      });
      const prev = readHuntingModalInputs(db.huntingCalc);
      db.huntingCalc = normalizeHuntingState(Object.assign({}, prev, hunt, {
        hoursSpent: 0,
        animalsHarvested: 0,
        totalEdibleKg: 0,
        totalHarvestKcal: 0,
        lastRollOutcome: null
      }));
      renderWithHunter();
      persistAndRefresh();
      huntAiStatus = {
        msg: `Filled (${model}): ${db.huntingCalc.sceneName}${notes ? ` — ${notes}` : ''}`,
        kind: 'ok'
      };
    } catch (err) {
      huntAiStatus = { msg: `AI Autofill failed: ${err?.message || err}`, kind: 'err' };
    } finally {
      huntAiBusy = false;
      syncHuntAiUi();
    }
  });
}
