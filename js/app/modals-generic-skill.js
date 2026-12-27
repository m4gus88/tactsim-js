/**
 * Generic Skill Check Modal Controller (`partials/modals/skills/generic-skill.html`).
 */

import {
  GENERIC_PACING_MODS,
  GENERIC_TOOL_MODS,
  evaluateGenericSkillCheck,
  resolveGenericSkillRoll
} from '../generic-skill.js';
import { db } from './state.js';

let selectsInitialized = false;

function ensureGenericSkillSelects() {
  if (selectsInitialized) return;
  const paceSel = document.getElementById('gsk-pacing');
  const toolSel = document.getElementById('gsk-tools');
  if (!paceSel || !toolSel) return;
  paceSel.replaceChildren();
  Object.values(GENERIC_PACING_MODS).forEach((m) => paceSel.add(new Option(m.label, m.key)));
  paceSel.value = 'standard';

  toolSel.replaceChildren();
  Object.values(GENERIC_TOOL_MODS).forEach((m) => toolSel.add(new Option(m.label, m.key)));
  toolSel.value = 'standard';
  selectsInitialized = true;
}

function populateCombatantSelect() {
  const sel = document.getElementById('gsk-combatant');
  if (!sel) return;
  const prev = sel.value;
  sel.replaceChildren(new Option('None (Use Raw Skill Input)', ''));
  (db.combatants || []).forEach((c) => {
    sel.add(new Option(c.name, c.id));
  });
  if (prev && (db.combatants || []).some((c) => c.id === prev)) {
    sel.value = prev;
  }
}

function readGenericSkillParams() {
  const combatantId = document.getElementById('gsk-combatant')?.value || '';
  const combatant = combatantId ? ((db.combatants || []).find((c) => c.id === combatantId) || null) : null;
  return {
    mode: document.getElementById('gsk-mode')?.value === 'opposed' ? 'opposed' : 'static',
    checkLabel: document.getElementById('gsk-label')?.value || '',
    skillLevel: parseFloat(document.getElementById('gsk-skill')?.value),
    difficultyLevel: parseFloat(document.getElementById('gsk-difficulty')?.value),
    opponentSkill: parseFloat(document.getElementById('gsk-opp-skill')?.value),
    combatant,
    pacing: document.getElementById('gsk-pacing')?.value || 'standard',
    tools: document.getElementById('gsk-tools')?.value || 'standard',
    customModPct: parseFloat(document.getElementById('gsk-custom-mod')?.value) || 0
  };
}

function renderGenericSkillPreview() {
  const params = readGenericSkillParams();
  const isOpposed = params.mode === 'opposed';
  document.getElementById('gsk-diff-row')?.classList.toggle('hidden', isOpposed);
  document.getElementById('gsk-opp-row')?.classList.toggle('hidden', !isOpposed);

  const res = evaluateGenericSkillCheck(params);
  const effEl = document.getElementById('gsk-skill-eff');
  if (effEl) {
    effEl.textContent = res.medPenalty > 0.05
      ? `Eff: ${res.effectiveSkill.toFixed(1)} (-${res.medPenalty.toFixed(1)} med)`
      : `Eff: ${res.effectiveSkill.toFixed(1)}`;
    effEl.style.color = res.medPenalty > 0.05 ? '#fde047' : '';
  }

  const tierEl = document.getElementById('gsk-diff-tier');
  if (tierEl) tierEl.textContent = res.difficultyTier;

  const titleEl = document.getElementById('gsk-preview-title');
  const detEl = document.getElementById('gsk-preview-detail');
  if (titleEl) {
    titleEl.textContent = `${res.chancePct}% Success Chance (Crit ≤ ${res.critSuccessMax} | Fumble ≥ ${res.critFailMin})`;
  }
  if (detEl) detEl.textContent = res.breakdown.join(' • ');
}

function renderGenericSkillOutcome(out) {
  const box = document.getElementById('gsk-result-box');
  if (!box) return;
  if (!out) {
    box.classList.add('hidden');
    return;
  }
  box.classList.remove('hidden');
  const titleEl = document.getElementById('gsk-result-title');
  const detEl = document.getElementById('gsk-result-detail');
  if (titleEl) {
    titleEl.textContent = `${out.degree.toUpperCase()} — Roll ${out.roll} ${out.success ? '≤' : '>'} ${out.evalRes.chancePct}% (Margin ${out.margin >= 0 ? '+' : ''}${out.margin})`;
    titleEl.style.color = out.success ? '#3fb950' : '#ff807c';
  }
  if (detEl) detEl.textContent = out.summary;
}

export function openGenericSkillModal() {
  ensureGenericSkillSelects();
  populateCombatantSelect();
  renderGenericSkillPreview();
  renderGenericSkillOutcome(null);
  document.getElementById('generic-skill-modal')?.classList.remove('hidden');
}

export function bindGenericSkillModalEvents() {
  document.getElementById('btn-open-generic-skill')?.addEventListener('click', openGenericSkillModal);
  const close = () => document.getElementById('generic-skill-modal')?.classList.add('hidden');
  document.getElementById('btn-close-generic-skill')?.addEventListener('click', close);
  document.getElementById('btn-done-generic-skill')?.addEventListener('click', close);
  document.getElementById('generic-skill-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'generic-skill-modal') close();
  });

  ['gsk-label', 'gsk-mode', 'gsk-combatant', 'gsk-skill', 'gsk-difficulty', 'gsk-opp-skill', 'gsk-pacing', 'gsk-tools', 'gsk-custom-mod']
    .forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      const ev = el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(ev, () => renderGenericSkillPreview());
    });

  const executeRoll = () => {
    const rollIn = document.getElementById('gsk-d100');
    const raw = rollIn && rollIn.value.trim() !== '' ? Number(rollIn.value) : null;
    const out = resolveGenericSkillRoll(readGenericSkillParams(), raw);
    if (rollIn) rollIn.value = '';
    renderGenericSkillPreview();
    renderGenericSkillOutcome(out);
  };

  document.getElementById('btn-gsk-roll')?.addEventListener('click', executeRoll);
  document.getElementById('gsk-d100')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      executeRoll();
    }
  });

  document.getElementById('btn-gsk-reset')?.addEventListener('click', () => {
    const setV = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    setV('gsk-label', '');
    setV('gsk-mode', 'static');
    setV('gsk-combatant', '');
    setV('gsk-skill', '5');
    setV('gsk-difficulty', '5');
    setV('gsk-opp-skill', '5');
    setV('gsk-pacing', 'standard');
    setV('gsk-tools', 'standard');
    setV('gsk-custom-mod', '0');
    setV('gsk-d100', '');
    renderGenericSkillPreview();
    renderGenericSkillOutcome(null);
  });
}
