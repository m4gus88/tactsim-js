import { computeEffectiveCapabilities } from '../medical.js';
import {
  SURVIVAL_ACTIVITY_PRESETS,
  SURVIVAL_SHELTER_PRESETS,
  SURVIVAL_CLOTHING_PRESETS,
  FOOD_DRINK_PRESETS,
  normalizeSurvivalConfig,
  formatCampaignClock,
  computeSurvivalStatusLabels
} from '../survival.js';

let survSelectsPopulated = false;

function fillSelectFromMap(id, mapObj, extras = []) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  extras.forEach((ex) => el.add(new Option(ex.label, ex.value)));
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureSurvivalSelectsPopulated() {
  if (survSelectsPopulated) return;
  if (!document.getElementById('surv-activity')) return;
  fillSelectFromMap('surv-activity', SURVIVAL_ACTIVITY_PRESETS);
  fillSelectFromMap('surv-shelter', SURVIVAL_SHELTER_PRESETS);
  fillSelectFromMap('surv-clothing', SURVIVAL_CLOTHING_PRESETS);
  fillSelectFromMap('surv-food-preset', FOOD_DRINK_PRESETS, [{ value: 'custom', label: 'Custom / AI Portion' }]);
  survSelectsPopulated = true;
}

function setToneClass(el, tone) {
  if (!el) return;
  el.classList.remove('surv-val-warn', 'surv-val-crit');
  if (tone === 'warn') el.classList.add('surv-val-warn');
  else if (tone === 'bad') el.classList.add('surv-val-crit');
}

export function readSurvivalConfigInputs(prevConfig = null) {
  const base = normalizeSurvivalConfig(prevConfig);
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
  return normalizeSurvivalConfig(Object.assign({}, base, {
    activity: valStr('surv-activity', base.activity),
    shelter: valStr('surv-shelter', base.shelter),
    applyToAll: valChk('surv-apply-all', base.applyToAll),
    healWoundsOnRest: valChk('surv-heal-wounds', base.healWoundsOnRest),
    customItemName: valStr('surv-food-name', base.customItemName),
    customKcal: valNum('surv-food-kcal', base.customKcal),
    customWaterMl: valNum('surv-food-water', base.customWaterMl),
    customWarmDrink: valChk('surv-food-warm', base.customWarmDrink)
  }));
}

export function renderSurvivalModal(db, selectedCombatantId, onSelectCombatant) {
  ensureSurvivalSelectsPopulated();
  if (!db) return;
  const cfg = normalizeSurvivalConfig(db.survivalConfig);
  const env = db.environment || {};

  const setVal = (id, v) => {
    const el = document.getElementById(id);
    if (el && document.activeElement !== el) el.value = String(v ?? '');
  };
  const setChk = (id, b) => {
    const el = document.getElementById(id);
    if (el) el.checked = Boolean(b);
  };
  const setText = (id, t) => {
    const el = document.getElementById(id);
    if (el) el.textContent = t;
  };

  setText('surv-clock-badge', formatCampaignClock(cfg.campaignHours));
  const tempC = Number.isFinite(env.tempC) ? env.tempC : 18;
  const humPct = Number.isFinite(env.humidityPct) ? env.humidityPct : 50;
  const windMs = Number.isFinite(env.windSpeedMs) ? env.windSpeedMs : 3;
  setText('surv-env-badge', `${tempC.toFixed(0)} °C • ${humPct.toFixed(0)}% RH • ${windMs.toFixed(1)} m/s`);

  setVal('surv-activity', cfg.activity);
  setVal('surv-shelter', cfg.shelter);
  setChk('surv-apply-all', cfg.applyToAll);
  setChk('surv-heal-wounds', cfg.healWoundsOnRest);

  setVal('surv-food-name', cfg.customItemName);
  setVal('surv-food-kcal', cfg.customKcal);
  setVal('surv-food-water', cfg.customWaterMl);
  setChk('surv-food-warm', cfg.customWarmDrink);

  const combatants = Array.isArray(db.combatants) ? db.combatants : [];
  const aliveCount = combatants.filter((c) => c.medical?.consciousness !== 'dead').length;
  const selected = combatants.find((c) => c.id === selectedCombatantId) || combatants[0] || null;

  setText(
    'surv-target-hint',
    cfg.applyToAll
      ? `Target: All Alive (${aliveCount})`
      : (selected ? `Target: ${selected.name}` : 'No Combatants')
  );

  const tbody = document.getElementById('surv-roster-body');
  const tpl = document.getElementById('tpl-surv-row');
  if (tbody && tpl) {
    tbody.textContent = '';
    combatants.forEach((c) => {
      const frag = tpl.content.cloneNode(true);
      const tr = frag.querySelector('tr');
      const st = computeSurvivalStatusLabels(c);
      const clothSpec = SURVIVAL_CLOTHING_PRESETS[st.clothing] || SURVIVAL_CLOTHING_PRESETS.combat_bdu;
      const eff = computeEffectiveCapabilities(c);
      const isDead = c.medical?.consciousness === 'dead';
      const isUncon = c.medical?.consciousness === 'unconscious';

      if (selected && c.id === selected.id) tr.classList.add('selected');
      tr.dataset.combatantId = c.id;
      tr.addEventListener('click', () => {
        if (typeof onSelectCombatant === 'function') onSelectCombatant(c.id);
      });

      const nameEl = tr.querySelector('.surv-name');
      const subEl = tr.querySelector('.surv-sub');
      const clothTd = tr.querySelector('.surv-td-cloth');
      const kcalTd = tr.querySelector('.surv-td-kcal');
      const hydrTd = tr.querySelector('.surv-td-hydr');
      const sleepTd = tr.querySelector('.surv-td-sleep');
      const tempTd = tr.querySelector('.surv-td-temp');
      const statusTd = tr.querySelector('.surv-td-status');

      nameEl.textContent = c.name || c.id;
      subEl.textContent = isDead ? 'DEAD / KIA' : (isUncon ? 'UNCONSCIOUS' : `${Math.round(c.massKg || 78)} kg • Skill ${Math.round(eff.effectiveSkill)}/${c.skill}`);
      clothTd.textContent = `${clothSpec.clo.toFixed(2)} clo • ${st.hygieneLabel} (${st.hygienePct}%)`;
      setToneClass(clothTd, st.hygieneTone);
      kcalTd.textContent = `${st.kcalReserve} kcal (${st.hungerLabel})`;
      hydrTd.textContent = `${st.dehydrationPct.toFixed(1)}% (${st.thirstLabel})`;
      sleepTd.textContent = `${st.awakeHours.toFixed(1)}h / Debt ${st.sleepDebtHours.toFixed(1)}h (${st.sleepLabel})`;
      tempTd.textContent = `${st.coreTempC.toFixed(1)} °C • Wet ${st.wetnessPct}% • FB ${st.frostbitePct}%`;

      setToneClass(kcalTd, st.hungerTone);
      setToneClass(hydrTd, st.thirstTone);
      setToneClass(sleepTd, st.sleepTone);
      setToneClass(tempTd, st.thermalTone);

      const drivers = Array.isArray(eff.drivers) && eff.drivers.length > 0
        ? eff.drivers.slice(0, 3).map((d) => d?.label || String(d)).join(', ')
        : st.thermalLabel;
      statusTd.textContent = isDead ? 'Deceased' : (isUncon ? `Unconscious (${drivers})` : drivers);
      if (isDead || isUncon) statusTd.classList.add('surv-val-crit');

      tbody.appendChild(frag);
    });
  }

  if (selected) {
    const st = computeSurvivalStatusLabels(selected);
    const eff = computeEffectiveCapabilities(selected);
    setVal('surv-clothing', st.clothing);
    setText('surv-selected-title', cfg.applyToAll ? `Rest, Shelter Care & Clothing (Applying to All Alive)` : `Rest, Shelter Care & Clothing — ${selected.name}`);
    setText(
      'surv-selected-summary',
      `${selected.name}: ${st.hungerLabel} (${st.kcalReserve} kcal) • ${st.thirstLabel} (${st.dehydrationPct.toFixed(1)}% deh) • Hygiene: ${st.hygieneLabel} (${st.hygienePct}%${st.bloodstained ? ', Bloodstained' : ''}) • Awake ${st.awakeHours.toFixed(1)}h (Debt ${st.sleepDebtHours.toFixed(1)}h) • Core ${st.coreTempC.toFixed(1)} °C, Wet ${st.wetnessPct}%, Frostbite ${st.frostbitePct}% • Eff. Skill ${Math.round(eff.effectiveSkill)}/${selected.skill}, Eff. Str ${eff.effectiveStrength.toFixed(1)}/${selected.strength}`
    );
  } else {
    setText('surv-selected-summary', 'No combatant selected.');
  }
}

export function renderSurvivalAiState({ hasKey = false, model = 'gemini-2.5-flash', statusMsg = '', statusKind = '', busy = false } = {}) {
  const badge = document.getElementById('surv-ai-key-status');
  const statusEl = document.getElementById('surv-ai-status');
  const fillBtn = document.getElementById('btn-surv-ai-fill');

  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'Gemini'})` : 'API Key Needed';
    badge.classList.toggle('ready', hasKey);
  }
  if (fillBtn) {
    fillBtn.disabled = busy;
    fillBtn.textContent = busy ? 'Looking up…' : 'Lookup Portion';
  }
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.remove('ok', 'err', 'busy');
    if (statusKind) statusEl.classList.add(statusKind);
  }
}
