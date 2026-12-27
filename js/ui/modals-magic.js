import { MAGIC_COST_MODES, computeSpellCastProfile } from '../magic.js';
import { getGameSettings } from '../settings.js';

export function populateMagicModalSelects(combatants = []) {
  const casterSel = document.getElementById('magic-caster-select');
  const modeSel = document.getElementById('magic-cost-mode');
  if (!casterSel || !modeSel) return;

  const prevCaster = casterSel.value;
  const prevMode = modeSel.value;

  const list = Array.isArray(combatants) ? combatants : [];
  casterSel.replaceChildren();
  list.forEach((c) => {
    const opt = document.createElement('option');
    opt.value = c.id;
    opt.textContent = c.name;
    casterSel.appendChild(opt);
  });
  if (prevCaster && list.some((c) => c.id === prevCaster)) casterSel.value = prevCaster;

  const gs = getGameSettings();
  const horrorEnabled = Boolean(gs?.enabledFeatures?.horrorRules);
  modeSel.replaceChildren();
  Object.values(MAGIC_COST_MODES).forEach((m) => {
    const opt = document.createElement('option');
    opt.value = m.key;
    opt.textContent = m.key === 'sanity' && !horrorEnabled ? `${m.label} (Horror Mode Off)` : m.label;
    modeSel.appendChild(opt);
  });
  if (prevMode && MAGIC_COST_MODES[prevMode]) modeSel.value = prevMode;
}

export function syncMagicCasterSkillInput(combatants = []) {
  const casterSel = document.getElementById('magic-caster-select');
  const skillEl = document.getElementById('magic-caster-skill');
  if (!casterSel || !skillEl) return;
  const caster = (combatants || []).find((c) => c.id === casterSel.value) || null;
  const base = Number.isFinite(caster?.magicSkill) ? caster.magicSkill : 5;
  skillEl.value = String(base);
}

export function renderMagicPreview(combatants = []) {
  const casterSel = document.getElementById('magic-caster-select');
  const skillEl = document.getElementById('magic-caster-skill');
  const diffEl = document.getElementById('magic-difficulty');
  const noteEl = document.getElementById('magic-spell-note');
  const modeSel = document.getElementById('magic-cost-mode');
  const overEl = document.getElementById('magic-overcharge');
  if (!casterSel || !modeSel) return;

  const caster = combatants.find((c) => c.id === casterSel.value) || null;
  const rawSkill = parseFloat(skillEl?.value);
  const rawDiff = parseFloat(diffEl?.value);
  const scale = Number(overEl?.value) || 1.0;

  const scaleSpan = document.getElementById('magic-overcharge-val');
  if (scaleSpan) scaleSpan.textContent = scale.toFixed(1) + '×';

  const prof = computeSpellCastProfile({
    caster,
    casterSkill: Number.isFinite(rawSkill) ? rawSkill : null,
    difficulty: Number.isFinite(rawDiff) ? rawDiff : 5,
    costMode: modeSel.value || 'fatigue',
    overchargeScale: scale,
    spellLabel: noteEl?.value || ''
  });

  const effSpan = document.getElementById('magic-skill-eff');
  if (effSpan) {
    effSpan.textContent = prof.medPenalty > 0.05
      ? `Eff: ${prof.effectiveSkill.toFixed(1)} (-${prof.medPenalty.toFixed(1)} med)`
      : `Eff: ${prof.effectiveSkill.toFixed(1)}`;
    effSpan.style.color = prof.medPenalty > 0.05 ? '#fde047' : '';
  }

  const tierSpan = document.getElementById('magic-difficulty-tier');
  if (tierSpan) tierSpan.textContent = prof.difficultyTier;

  const titleEl = document.getElementById('magic-preview-title');
  const detEl = document.getElementById('magic-preview-detail');
  if (titleEl) {
    const warn = !prof.canAct ? ' [Caster Incapacitated]' : '';
    titleEl.textContent = `${prof.chancePct}% Cast Chance (Eff Skill ${prof.effectiveSkill.toFixed(1)} vs Diff ${prof.difficulty.toFixed(1)} | Potency ${prof.potency}×)${warn}`;
  }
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
      ? `CAST SUCCEEDED — Roll ${outcome.roll} <= ${outcome.chancePct}%${outcome.criticalSuccess ? ' (CRITICAL!)' : ''}`
      : `CAST FAILED — Roll ${outcome.roll} > ${outcome.chancePct}%${outcome.criticalFail ? ' (BACKLASH!)' : ''}`;
    titleEl.style.color = outcome.success ? '#3fb950' : '#ff807c';
  }
  if (casterEl) casterEl.textContent = outcome.casterNote || '';
  if (effEl) effEl.textContent = outcome.effectSummary || '';
}
