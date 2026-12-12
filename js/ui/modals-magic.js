import { SPELL_CATALOG, MAGIC_COST_MODES, computeSpellCastProfile } from '../magic.js';
import { getGameSettings } from '../settings.js';

export function populateMagicModalSelects(combatants = []) {
  const casterSel = document.getElementById('magic-caster-select');
  const targetSel = document.getElementById('magic-target-select');
  const spellSel = document.getElementById('magic-spell-select');
  const modeSel = document.getElementById('magic-cost-mode');
  if (!casterSel || !targetSel || !spellSel || !modeSel) return;

  const prevCaster = casterSel.value;
  const prevTarget = targetSel.value;
  const prevSpell = spellSel.value;
  const prevMode = modeSel.value;

  const list = Array.isArray(combatants) ? combatants : [];
  casterSel.replaceChildren();
  targetSel.replaceChildren();
  list.forEach((c) => {
    const o1 = document.createElement('option');
    o1.value = c.id;
    o1.textContent = c.name;
    casterSel.appendChild(o1);
    const o2 = document.createElement('option');
    o2.value = c.id;
    o2.textContent = c.name;
    targetSel.appendChild(o2);
  });
  if (prevCaster && list.some((c) => c.id === prevCaster)) casterSel.value = prevCaster;
  if (prevTarget && list.some((c) => c.id === prevTarget)) targetSel.value = prevTarget;

  if (spellSel.options.length === 0) {
    Object.values(SPELL_CATALOG).forEach((sp) => {
      const opt = document.createElement('option');
      opt.value = sp.key;
      opt.textContent = `[${sp.school}] ${sp.name}`;
      spellSel.appendChild(opt);
    });
  }
  if (prevSpell && SPELL_CATALOG[prevSpell]) spellSel.value = prevSpell;

  const gs = getGameSettings();
  const horrorEnabled = Boolean(gs?.enabledFeatures?.horrorRules);
  modeSel.replaceChildren();
  Object.values(MAGIC_COST_MODES).forEach((m) => {
    if (m.key === 'alchemy_consumable') return;
    const opt = document.createElement('option');
    opt.value = m.key;
    opt.textContent = m.key === 'sanity' && !horrorEnabled ? `${m.label} (Horror Mode Off)` : m.label;
    modeSel.appendChild(opt);
  });
  if (prevMode && MAGIC_COST_MODES[prevMode]) modeSel.value = prevMode;
}

export function renderMagicPreview(combatants = []) {
  const casterSel = document.getElementById('magic-caster-select');
  const spellSel = document.getElementById('magic-spell-select');
  const modeSel = document.getElementById('magic-cost-mode');
  const overEl = document.getElementById('magic-overcharge');
  const rangeEl = document.getElementById('magic-range-m');
  if (!casterSel || !spellSel || !modeSel) return;

  const caster = combatants.find((c) => c.id === casterSel.value) || null;
  const spellKey = spellSel.value || 'fireball';
  const spell = SPELL_CATALOG[spellKey] || SPELL_CATALOG.fireball;
  const isAlchemy = spell.defaultCostMode === 'alchemy_consumable';
  document.getElementById('magic-cost-mode-row')?.classList.toggle('hidden', isAlchemy);

  const scale = Number(overEl?.value) || 1.0;
  const scaleSpan = document.getElementById('magic-overcharge-val');
  if (scaleSpan) scaleSpan.textContent = scale.toFixed(1) + '×';

  const summaryEl = document.getElementById('magic-spell-summary');
  if (summaryEl) summaryEl.textContent = spell.summary || '';

  const prof = computeSpellCastProfile({
    caster,
    spellKey,
    costMode: modeSel.value || 'fatigue',
    overchargeScale: scale,
    rangeM: Number(rangeEl?.value) || 15
  });

  const titleEl = document.getElementById('magic-preview-title');
  const detEl = document.getElementById('magic-preview-detail');
  if (titleEl) titleEl.textContent = `${prof.chancePct}% Success Chance (Skill ${prof.castSkill.toFixed(1)} | Potency ${prof.potency}×)`;
  if (detEl) detEl.textContent = prof.summary;
}

export function renderMagicCastOutcome(outcome) {
  const box = document.getElementById('magic-result-box');
  if (!box) return;
  if (!outcome) {
    box.classList.add('hidden');
    return;
  }
  box.classList.remove('hidden');
  const titleEl = document.getElementById('magic-result-title');
  const casterEl = document.getElementById('magic-result-caster');
  const effEl = document.getElementById('magic-result-effect');
  if (titleEl) {
    titleEl.textContent = outcome.success
      ? `CAST SUCCEEDED — Roll ${outcome.roll} <= ${outcome.chancePct}%`
      : `CAST FAILED — Roll ${outcome.roll} > ${outcome.chancePct}%${outcome.criticalFail ? ' (BACKLASH!)' : ''}`;
    titleEl.style.color = outcome.success ? '#3fb950' : '#ff807c';
  }
  if (casterEl) casterEl.textContent = outcome.casterNote || '';
  if (effEl) effEl.textContent = outcome.effectSummary || '';
}
