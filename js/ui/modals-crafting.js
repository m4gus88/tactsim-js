import {
  CRAFT_ACTIVITY_MODES,
  CRAFT_TOOL_TIERS,
  SALVAGE_SOURCE_PRESETS,
  COOK_RECIPE_PRESETS,
  REPAIR_TARGET_PRESETS,
  REPAIR_SEVERITY_PRESETS,
  CRAFT_BLUEPRINT_PRESETS,
  CRAFT_SCENARIO_PRESETS,
  normalizeCraftingState,
  evaluateCraftingScenario
} from '../crafting.js';

let craftSelectsPopulated = false;

function fillSelectFromMap(id, mapObj, extras = []) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  extras.forEach((ex) => el.add(new Option(ex.label, ex.value)));
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureCraftSelectsPopulated() {
  if (craftSelectsPopulated) return;
  if (!document.getElementById('crft-mode')) return;
  fillSelectFromMap('crft-mode', CRAFT_ACTIVITY_MODES);
  fillSelectFromMap('crft-preset', CRAFT_SCENARIO_PRESETS, [{ value: 'custom', label: 'Custom Salvage / Cooking / Repair / Craft' }]);
  fillSelectFromMap('crft-tool-tier', CRAFT_TOOL_TIERS);
  fillSelectFromMap('crft-salvage-source', SALVAGE_SOURCE_PRESETS);
  fillSelectFromMap('crft-cook-recipe', COOK_RECIPE_PRESETS);
  fillSelectFromMap('crft-repair-target', REPAIR_TARGET_PRESETS);
  fillSelectFromMap('crft-repair-severity', REPAIR_SEVERITY_PRESETS);
  fillSelectFromMap('crft-blueprint', CRAFT_BLUEPRINT_PRESETS);
  craftSelectsPopulated = true;
}

export function readCraftingModalInputs(prevState = null, { presetChanged = false } = {}) {
  const base = normalizeCraftingState(prevState);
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

  if (presetChanged) {
    const pKey = valStr('crft-preset', 'custom');
    const p = CRAFT_SCENARIO_PRESETS[pKey];
    if (p) {
      return normalizeCraftingState(Object.assign({}, base, {
        preset: p.key,
        sceneName: p.sceneName,
        notes: p.notes || '',
        mode: p.mode,
        toolTier: p.toolTier,
        salvageSource: p.salvageSource,
        cookRecipe: p.cookRecipe,
        repairTarget: p.repairTarget,
        repairSeverity: p.repairSeverity,
        craftBlueprint: p.craftBlueprint,
        workHours: p.workHours,
        batchKg: p.batchKg,
        isJuryRig: p.isJuryRig,
        fireReady: p.fireReady,
        porosityRisk: p.porosityRisk,
        greenWood: p.greenWood,
        airTempC: p.airTempC,
        humidityPct: p.humidityPct,
        lastRollOutcome: null
      }));
    }
  }

  return normalizeCraftingState(Object.assign({}, base, {
    preset: 'custom',
    mode: valStr('crft-mode', base.mode),
    sceneName: valStr('crft-name', base.sceneName),
    toolTier: valStr('crft-tool-tier', base.toolTier),
    salvageSource: valStr('crft-salvage-source', base.salvageSource),
    cookRecipe: valStr('crft-cook-recipe', base.cookRecipe),
    repairTarget: valStr('crft-repair-target', base.repairTarget),
    repairSeverity: valStr('crft-repair-severity', base.repairSeverity),
    craftBlueprint: valStr('crft-blueprint', base.craftBlueprint),
    workHours: valNum('crft-hours', base.workHours),
    batchKg: valNum('crft-batch', base.batchKg),
    airTempC: valNum('crft-temp', base.airTempC),
    humidityPct: valNum('crft-hum', base.humidityPct),
    fireReady: valChk('crft-fire-ready', base.fireReady),
    isJuryRig: valChk('crft-jury-rig', base.isJuryRig),
    porosityRisk: valChk('crft-porosity', base.porosityRisk),
    greenWood: valChk('crft-green-wood', base.greenWood),
    crafterSkill: valNum('crft-skill', base.crafterSkill),
    crafterStrength: valNum('crft-strength', base.crafterStrength),
    coldHandsImpaired: valChk('crft-cold-hands', base.coldHandsImpaired)
  }));
}

export function renderCraftingModal(rawState, operatorName = null) {
  ensureCraftSelectsPopulated();
  const ev = evaluateCraftingScenario(rawState);
  const st = ev.state;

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
  const setVis = (id, visible) => {
    document.getElementById(id)?.classList.toggle('hidden', !visible);
  };

  setVal('crft-mode', st.mode);
  setVal('crft-preset', CRAFT_SCENARIO_PRESETS[st.preset] ? st.preset : 'custom');
  setVal('crft-name', st.sceneName);
  setVal('crft-tool-tier', st.toolTier);
  setVal('crft-salvage-source', st.salvageSource);
  setVal('crft-cook-recipe', st.cookRecipe);
  setVal('crft-repair-target', st.repairTarget);
  setVal('crft-repair-severity', st.repairSeverity);
  setVal('crft-blueprint', st.craftBlueprint);
  setVal('crft-hours', st.workHours);
  setVal('crft-batch', st.batchKg);
  setVal('crft-temp', st.airTempC);
  setVal('crft-hum', st.humidityPct);
  setChk('crft-fire-ready', st.fireReady);
  setChk('crft-jury-rig', st.isJuryRig);
  setChk('crft-porosity', st.porosityRisk);
  setChk('crft-green-wood', st.greenWood);
  setVal('crft-skill', st.crafterSkill);
  setVal('crft-strength', st.crafterStrength);
  setChk('crft-cold-hands', st.coldHandsImpaired);

  // Show only mode-relevant target & toggle rows cleanly
  setVis('row-crft-salvage', st.mode === 'salvage_butcher');
  setVis('row-crft-cook', st.mode === 'field_cooking');
  setVis('row-crft-porosity', st.mode === 'field_cooking');
  setVis('row-crft-repair-tgt', st.mode === 'gear_repair');
  setVis('row-crft-repair-sev', st.mode === 'gear_repair');
  setVis('row-crft-jury', st.mode === 'gear_repair');
  setVis('row-crft-blueprint', st.mode === 'craft_project');
  setVis('row-crft-greenwood', st.mode === 'craft_project');

  const badge = document.getElementById('crft-verdict-badge');
  if (badge) {
    badge.textContent = ev.verdictLabel;
    badge.classList.remove('good', 'warn', 'bad');
    const isBad = Boolean(ev.blockedReason || ev.rebreakOrHazardPct >= 28 || ev.successPct < 35);
    const isGood = !isBad && ev.successPct >= 82;
    badge.classList.add(isBad ? 'bad' : isGood ? 'good' : 'warn');
  }

  setText('crft-prog-label', `${st.sceneName} • Done: ${st.completedCount} (${st.totalOutputKg.toFixed(1)} kg / ${st.totalCookedKcal} kcal) • ${st.hoursSpent.toFixed(1)}h`);
  const fillEl = document.getElementById('crft-prog-fill');
  if (fillEl) fillEl.style.width = `${ev.successPct}%`;

  const opTxt = operatorName ? `Worker: ${operatorName} • ` : '';
  setText('crft-status-flags', `${opTxt}${CRAFT_ACTIVITY_MODES[st.mode].label}`);
  setText('crft-note', st.notes || CRAFT_ACTIVITY_MODES[st.mode].label);

  setText('crft-out-pct', `Task Odds: ${ev.successPct}% (${CRAFT_TOOL_TIERS[st.toolTier].label.split(' (')[0]})`);
  setText('crft-out-time', `Work Time: ${ev.estHours}h • Calorie Burn: -${ev.effortKcal} kcal`);
  setText('crft-out-hazard', ev.blockedReason || ev.hazardText);

  setText('crft-out-primary', ev.primaryReadout);
  setText('crft-out-secondary', ev.secondaryReadout);
  setText('crft-out-tools', `Environment: ${st.airTempC} °C, ${st.humidityPct}% RH • Fire/Coals: ${st.fireReady ? 'Active' : 'None'}`);

  setText('crft-out-log', `Session: ${st.totalOutputKg.toFixed(1)} kg • ${st.totalCookedKcal} kcal`);
  setText(
    'crft-out-roll-result',
    st.lastRollOutcome?.summary || `Roll <= ${ev.successPct}% to resolve ${CRAFT_ACTIVITY_MODES[st.mode].label} cleanly.`
  );
}

export function renderCraftingAiState({ hasKey = false, model = 'gemini-2.5-flash', statusMsg = '', statusKind = '', busy = false } = {}) {
  const badge = document.getElementById('crft-ai-key-status');
  const statusEl = document.getElementById('crft-ai-status');
  const fillBtn = document.getElementById('btn-crft-ai-fill');

  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'Gemini'})` : 'API Key Needed';
    badge.classList.toggle('ready', hasKey);
  }
  if (fillBtn) {
    fillBtn.disabled = busy;
    fillBtn.textContent = busy ? 'Analyzing…' : 'Autofill Task';
  }
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.remove('ok', 'err', 'busy');
    if (statusKind) statusEl.classList.add(statusKind);
  }
}
