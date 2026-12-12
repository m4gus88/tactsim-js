import { db, persistAndRefresh } from './state.js';
import { SPELL_CATALOG, resolveMagicCast } from '../magic.js';
import { populateMagicModalSelects, renderMagicPreview, renderMagicCastOutcome } from '../ui/modals-magic.js';

export function openMagicModal() {
  populateMagicModalSelects(db.combatants || []);
  const casterSel = document.getElementById('magic-caster-select');
  const targetSel = document.getElementById('magic-target-select');
  if (casterSel && db.shooterId) casterSel.value = db.shooterId;
  if (targetSel && db.targetId) targetSel.value = db.targetId;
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

  ['magic-caster-select', 'magic-target-select', 'magic-spell-select', 'magic-cost-mode', 'magic-overcharge', 'magic-range-m']
    .forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener(id === 'magic-overcharge' || id === 'magic-range-m' ? 'input' : 'change', () => {
        renderMagicPreview(db.combatants || []);
      });
    });

  document.getElementById('btn-cast-magic')?.addEventListener('click', () => {
    const casterId = document.getElementById('magic-caster-select')?.value;
    const targetId = document.getElementById('magic-target-select')?.value;
    const spellKey = document.getElementById('magic-spell-select')?.value || 'fireball';
    const costMode = document.getElementById('magic-cost-mode')?.value || 'fatigue';
    const scale = parseFloat(document.getElementById('magic-overcharge')?.value);
    const rangeM = parseFloat(document.getElementById('magic-range-m')?.value);
    const rollInput = document.getElementById('magic-d100-roll');
    const rawRoll = rollInput && rollInput.value !== '' ? parseInt(rollInput.value, 10) : null;

    const caster = db.combatants.find((c) => c.id === casterId) || db.combatants[0] || null;
    const target = db.combatants.find((c) => c.id === targetId) || caster;
    const outcome = resolveMagicCast({
      caster,
      target,
      spellKey: SPELL_CATALOG[spellKey] ? spellKey : 'fireball',
      costMode,
      overchargeScale: Number.isFinite(scale) ? scale : 1.0,
      rangeM: Number.isFinite(rangeM) ? rangeM : 15,
      rawRoll,
      clockSec: db.clock || 0
    });
    if (rollInput) rollInput.value = '';
    renderMagicPreview(db.combatants || []);
    renderMagicCastOutcome(outcome);
    persistAndRefresh();
  });
}
