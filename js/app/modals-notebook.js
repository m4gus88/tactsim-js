import { saveDatabase, exportFilteredDatabaseToJson } from '../data.js';
import { createBlankNote } from '../notebook.js';
import { formatClock, renderNotebookModal } from '../ui.js';
import { appHooks, appState, db } from './state.js';

function ensureNotesArray() {
  if (!Array.isArray(db.notes)) db.notes = [];
  return db.notes;
}

function getSelectedNote() {
  const notes = ensureNotesArray();
  return notes.find((n) => n.id === appState.nbSelectedId) || null;
}

export function refreshNotebookModal() {
  renderNotebookModal(db, appState, {
    onSelectNote(noteId) {
      appState.nbSelectedId = noteId;
      refreshNotebookModal();
    }
  });
}

export function openNotebookModal() {
  const notes = ensureNotesArray();
  if (!appState.nbSelectedId || !notes.some((n) => n.id === appState.nbSelectedId)) {
    appState.nbSelectedId = notes.at(0)?.id || null;
  }
  refreshNotebookModal();
  document.getElementById('notebook-modal')?.classList.remove('hidden');
}

export function bindNotebookModalEvents() {
  const modal = document.getElementById('notebook-modal');
  if (!modal) return;

  const markSavedStatus = (text) => {
    const statusEl = document.getElementById('nb-save-status');
    if (statusEl) statusEl.textContent = text;
  };

  const createAndFocusNewNote = () => {
    const notes = ensureNotesArray();
    const cat = appState.nbCategoryFilter && appState.nbCategoryFilter !== 'all'
      ? appState.nbCategoryFilter
      : 'session';
    const note = createBlankNote({ category: cat, clockSec: db.clock });
    notes.unshift(note);
    appState.nbSelectedId = note.id;
    appState.nbSearch = '';
    saveDatabase(db);
    refreshNotebookModal();
    markSavedStatus('Created new note');
    const titleIn = document.getElementById('nb-title');
    titleIn?.focus();
    titleIn?.select();
  };

  const commitEditorFields = () => {
    const note = getSelectedNote();
    if (!note) return;
    const titleVal = document.getElementById('nb-title')?.value ?? '';
    const catVal = document.getElementById('nb-category')?.value || 'session';
    const pinVal = Boolean(document.getElementById('nb-pin')?.checked);
    const bodyVal = document.getElementById('nb-body')?.value ?? '';
    note.name = titleVal.trim() ? titleVal : 'Untitled Note';
    note.category = catVal;
    note.pinned = pinVal;
    note.body = bodyVal;
    note.updatedAt = new Date().toISOString();
    saveDatabase(db);
    refreshNotebookModal();
    markSavedStatus('Auto-saved');
  };

  document.getElementById('btn-open-notebook')?.addEventListener('click', openNotebookModal);
  document.getElementById('btn-close-notebook')?.addEventListener('click', () => {
    modal.classList.add('hidden');
  });

  document.getElementById('btn-nb-new')?.addEventListener('click', createAndFocusNewNote);
  document.getElementById('btn-nb-new-empty')?.addEventListener('click', createAndFocusNewNote);

  document.getElementById('nb-search-input')?.addEventListener('input', (e) => {
    appState.nbSearch = e.target.value || '';
    refreshNotebookModal();
  });
  document.getElementById('nb-filter-category')?.addEventListener('change', (e) => {
    appState.nbCategoryFilter = e.target.value || 'all';
    refreshNotebookModal();
  });

  document.getElementById('nb-title')?.addEventListener('input', commitEditorFields);
  document.getElementById('nb-category')?.addEventListener('change', commitEditorFields);
  document.getElementById('nb-pin')?.addEventListener('change', commitEditorFields);
  document.getElementById('nb-body')?.addEventListener('input', commitEditorFields);

  document.getElementById('btn-nb-stamp-clock')?.addEventListener('click', () => {
    const area = document.getElementById('nb-body');
    const note = getSelectedNote();
    if (!area || !note) return;
    const stamp = `[${formatClock(db.clock || 0)}] `;
    const start = Number.isInteger(area.selectionStart) ? area.selectionStart : area.value.length;
    const end = Number.isInteger(area.selectionEnd) ? area.selectionEnd : start;
    area.value = area.value.slice(0, start) + stamp + area.value.slice(end);
    area.selectionStart = area.selectionEnd = start + stamp.length;
    area.focus();
    commitEditorFields();
  });

  document.getElementById('btn-nb-delete')?.addEventListener('click', () => {
    const note = getSelectedNote();
    if (!note) return;
    if (!confirm(`Delete note "${note.name}"?`)) return;
    db.notes = ensureNotesArray().filter((n) => n.id !== note.id);
    appState.nbSelectedId = db.notes.at(0)?.id || null;
    saveDatabase(db);
    refreshNotebookModal();
    markSavedStatus('Note deleted');
  });

  document.getElementById('btn-nb-export')?.addEventListener('click', () => {
    const notes = ensureNotesArray();
    if (notes.length === 0) return;
    exportFilteredDatabaseToJson(
      db,
      {
        includeAll: false,
        selectedIdsByCategory: { notes: new Set(notes.map((n) => n.id)) },
        includeScene: false
      },
      'tactsim-notes'
    );
    markSavedStatus('Exported notes JSON');
  });

  document.getElementById('btn-nb-import')?.addEventListener('click', () => {
    document.getElementById('file-import-input')?.click();
  });

  appHooks.openNotebookModal = openNotebookModal;
  appHooks.refreshNotebookModal = refreshNotebookModal;
}
