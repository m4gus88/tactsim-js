import {
  CHARACTER_PROFESSIONS,
  getProfessionsForGenre,
  generateCharacterDraft,
  rerollCharacterDraftSection,
  buildCombatantFromDraft
} from '../character-gen.js';
import { getGameSettings } from '../settings.js';
import {
  readCharGenModalInputs,
  renderCharGenModal
} from '../ui.js';
import {
  db,
  appHooks,
  persistAndRefresh,
  drawMap
} from './state.js';

let currentDraft = null;
let showAllEras = false;
let cgenStatusMsg = '';

export function openCharacterGeneratorModal() {
  const modal = document.getElementById('char-gen-modal');
  if (!modal) return;
  const genre = getGameSettings()?.genreProfile || 'modern_realistic';
  const avail = getProfessionsForGenre(genre, showAllEras);
  const startProf = avail.find((p) => p.key !== 'civilian')?.key || avail[0]?.key || 'infantry';
  currentDraft = generateCharacterDraft({
    professionKey: startProf,
    expTierKey: 'trained',
    db
  });
  cgenStatusMsg = 'Rolled realistic Gaussian attributes & profession skills — edit any field before adding.';
  renderCharGenModal(currentDraft, db, { showAllEras, statusMsg: cgenStatusMsg });
  modal.classList.remove('hidden');
}

export function bindCharGenModalEvents() {
  const modal = document.getElementById('char-gen-modal');
  const closeModal = () => modal?.classList.add('hidden');

  appHooks.openCharacterGenerator = openCharacterGeneratorModal;

  document.getElementById('btn-open-char-gen')?.addEventListener('click', openCharacterGeneratorModal);
  document.getElementById('btn-close-cgen')?.addEventListener('click', closeModal);
  document.getElementById('btn-cgen-cancel')?.addEventListener('click', closeModal);
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  const syncFromInputs = () => {
    currentDraft = readCharGenModalInputs(currentDraft);
    renderCharGenModal(currentDraft, db, { showAllEras, statusMsg: cgenStatusMsg });
  };

  document.getElementById('btn-cgen-roll-all')?.addEventListener('click', () => {
    const cur = readCharGenModalInputs(currentDraft);
    currentDraft = generateCharacterDraft({
      professionKey: cur.professionKey,
      expTierKey: cur.expTierKey,
      db
    });
    cgenStatusMsg = `Rolled a fresh ${currentDraft.profession}.`;
    renderCharGenModal(currentDraft, db, { showAllEras, statusMsg: cgenStatusMsg });
  });

  document.getElementById('btn-cgen-roll-name')?.addEventListener('click', () => {
    currentDraft = rerollCharacterDraftSection(readCharGenModalInputs(currentDraft), 'name', db);
    renderCharGenModal(currentDraft, db, { showAllEras, statusMsg: cgenStatusMsg });
  });

  document.getElementById('btn-cgen-roll-attrs')?.addEventListener('click', () => {
    currentDraft = rerollCharacterDraftSection(readCharGenModalInputs(currentDraft), 'attributes', db);
    cgenStatusMsg = 'Re-rolled bell-curve Strength, Agility, Endurance & correlated body build.';
    renderCharGenModal(currentDraft, db, { showAllEras, statusMsg: cgenStatusMsg });
  });

  document.getElementById('btn-cgen-roll-skills')?.addEventListener('click', () => {
    currentDraft = rerollCharacterDraftSection(readCharGenModalInputs(currentDraft), 'skills', db);
    cgenStatusMsg = 'Re-rolled Combat & Non-Combat skills for this profession.';
    renderCharGenModal(currentDraft, db, { showAllEras, statusMsg: cgenStatusMsg });
  });

  document.getElementById('btn-cgen-roll-looks')?.addEventListener('click', () => {
    currentDraft = rerollCharacterDraftSection(readCharGenModalInputs(currentDraft), 'appearance', db);
    renderCharGenModal(currentDraft, db, { showAllEras, statusMsg: cgenStatusMsg });
  });

  document.getElementById('btn-cgen-suggest-gear')?.addEventListener('click', () => {
    currentDraft = rerollCharacterDraftSection(readCharGenModalInputs(currentDraft), 'gear', db);
    cgenStatusMsg = 'Suggested profession-matched loadout from current database.';
    renderCharGenModal(currentDraft, db, { showAllEras, statusMsg: cgenStatusMsg });
  });

  document.getElementById('cgen-show-all-eras')?.addEventListener('change', (e) => {
    showAllEras = Boolean(e.target.checked);
    currentDraft = readCharGenModalInputs(currentDraft);
    renderCharGenModal(currentDraft, db, { showAllEras, statusMsg: cgenStatusMsg });
  });

  document.getElementById('cgen-profession')?.addEventListener('change', (e) => {
    const newProfKey = e.target.value;
    const cur = readCharGenModalInputs(currentDraft);
    const prof = CHARACTER_PROFESSIONS[newProfKey];
    cur.professionKey = newProfKey;
    cur.profession = prof ? prof.label : newProfKey;
    // Keep rolled body & name, regenerate profession skills, appearance outfit, and starter gear
    let next = rerollCharacterDraftSection(cur, 'skills', db);
    next = rerollCharacterDraftSection(next, 'gear', db);
    if (prof?.outfitStyle) next.outfitStyle = prof.outfitStyle;
    currentDraft = next;
    cgenStatusMsg = `Switched to ${currentDraft.profession} — generated matching skills & starter loadout.`;
    renderCharGenModal(currentDraft, db, { showAllEras, statusMsg: cgenStatusMsg });
  });

  document.getElementById('cgen-exp-tier')?.addEventListener('change', () => {
    const cur = readCharGenModalInputs(currentDraft);
    currentDraft = rerollCharacterDraftSection(cur, 'skills', db);
    cgenStatusMsg = 'Updated experience tier and re-rolled profession skills.';
    renderCharGenModal(currentDraft, db, { showAllEras, statusMsg: cgenStatusMsg });
  });

  const commitCharacterToDb = (keepOpenAndRollNext = false) => {
    currentDraft = readCharGenModalInputs(currentDraft);
    const newChar = buildCombatantFromDraft(currentDraft, db);
    if (!Array.isArray(db.combatants)) db.combatants = [];
    db.combatants.push(newChar);
    if (!db.map) db.map = {};
    db.map.selectedCombatantId = newChar.id;
    persistAndRefresh();
    drawMap();
    appHooks.refreshDataManagerView?.();

    if (keepOpenAndRollNext) {
      currentDraft = generateCharacterDraft({
        professionKey: currentDraft.professionKey,
        expTierKey: currentDraft.expTierKey,
        db
      });
      cgenStatusMsg = `Added "${newChar.name}" to database! Rolled next ${currentDraft.profession}.`;
      renderCharGenModal(currentDraft, db, { showAllEras, statusMsg: cgenStatusMsg });
    } else {
      closeModal();
    }
  };

  document.getElementById('btn-cgen-add-db')?.addEventListener('click', () => commitCharacterToDb(false));
  document.getElementById('btn-cgen-add-db-footer')?.addEventListener('click', () => commitCharacterToDb(false));
  document.getElementById('btn-cgen-add-next')?.addEventListener('click', () => commitCharacterToDb(true));

  modal?.addEventListener('input', (e) => {
    if (e.target.closest('input, select')) {
      if (e.target.id === 'cgen-profession' || e.target.id === 'cgen-exp-tier' || e.target.id === 'cgen-show-all-eras') return;
      syncFromInputs();
    }
  });
  modal?.addEventListener('change', (e) => {
    if (e.target.closest('input, select')) {
      if (e.target.id === 'cgen-profession' || e.target.id === 'cgen-exp-tier' || e.target.id === 'cgen-show-all-eras') return;
      syncFromInputs();
    }
  });
}
