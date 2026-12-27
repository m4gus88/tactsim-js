import { saveDatabase } from '../data.js';
import { db, persistAndRefresh } from './state.js';
import { resolveMagicCast } from '../magic.js';
import {
  populateMagicModalSelects,
  syncMagicCasterSkillInput,
  renderMagicPreview,
  renderMagicCastOutcome
} from '../ui/modals-magic.js';

export function openMagicModal() {
  populateMagicModalSelects(db.combatants || []);
  const casterSel = document.getElementById('magic-caster-select');
  if (casterSel && db.shooterId && (db.combatants || []).some((c) => c.id === db.shooterId)) {
    casterSel.value = db.shooterId;
  }
  syncMagicCasterSkillInput(db.combatants || []);
  renderMagicPreview(db.combatants || []);
  renderMagicCastOutcome(null);
  document.getElementById('magic-modal')?.classList.remove('hidden');
}

export function bindMagicModalEvents() {
  document.getElementById('btn-open-magic')?.addEventListener('click', openMagicModal);
  document.getElementById('btn-close-magic')?.addEventListener('click', () => {
    document.getElementById('magic-modal')?.classList.add('hidden');
  });
  document.getElementById('btn-done-magic')?.addEventListener('click', () => {
    document.getElementById('magic-modal')?.classList.add('hidden');
  });
  document.getElementById('magic-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'magic-modal') e.target.classList.add('hidden');
  });

  document.getElementById('magic-caster-select')?.addEventListener('change', () => {
    syncMagicCasterSkillInput(db.combatants || []);
    renderMagicPreview(db.combatants || []);
  });

  document.getElementById('magic-caster-skill')?.addEventListener('input', (e) => {
    const casterId = document.getElementById('magic-caster-select')?.value;
    const caster = (db.combatants || []).find((c) => c.id === casterId) || null;
    const val = parseFloat(e.target.value);
    if (caster && Number.isFinite(val)) {
      caster.magicSkill = Math.min(10, Math.max(1, Math.round(val * 2) / 2));
      saveDatabase(db);
    }
    renderMagicPreview(db.combatants || []);
  });

  ['magic-difficulty', 'magic-spell-note', 'magic-cost-mode', 'magic-overcharge'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    const ev = id === 'magic-cost-mode' ? 'change' : 'input';
    el.addEventListener(ev, () => {
      renderMagicPreview(db.combatants || []);
    });
  });

  document.getElementById('btn-cast-magic')?.addEventListener('click', () => {
    const casterId = document.getElementById('magic-caster-select')?.value;
    const skillVal = parseFloat(document.getElementById('magic-caster-skill')?.value);
    const diffVal = parseFloat(document.getElementById('magic-difficulty')?.value);
    const spellLabel = document.getElementById('magic-spell-note')?.value || '';
    const costMode = document.getElementById('magic-cost-mode')?.value || 'fatigue';
    const scale = parseFloat(document.getElementById('magic-overcharge')?.value);
    const rollInput = document.getElementById('magic-d100-roll');
    const rawRoll = rollInput && rollInput.value !== '' ? parseInt(rollInput.value, 10) : null;

    const caster = (db.combatants || []).find((c) => c.id === casterId) || db.combatants?.[0] || null;
    if (caster && Number.isFinite(skillVal)) {
      caster.magicSkill = Math.min(10, Math.max(1, Math.round(skillVal * 2) / 2));
    }
    const outcome = resolveMagicCast({
      caster,
      casterSkill: Number.isFinite(skillVal) ? skillVal : null,
      difficulty: Number.isFinite(diffVal) ? diffVal : 5,
      costMode,
      overchargeScale: Number.isFinite(scale) ? scale : 1.0,
      spellLabel,
      rawRoll,
      clockSec: db.clock || 0
    });
    if (rollInput) rollInput.value = '';
    renderMagicPreview(db.combatants || []);
    renderMagicCastOutcome(outcome);
    persistAndRefresh();
  });
}
