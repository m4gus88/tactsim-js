import { NOTE_CATEGORIES, sortAndFilterNotes } from '../notebook.js';

function ensureNoteCategorySelects() {
  const filterSel = document.getElementById('nb-filter-category');
  const editSel = document.getElementById('nb-category');
  if (filterSel && filterSel.options.length <= 1) {
    Object.values(NOTE_CATEGORIES).forEach((cat) => {
      filterSel.add(new Option(cat.label, cat.key));
    });
  }
  if (editSel && editSel.options.length === 0) {
    Object.values(NOTE_CATEGORIES).forEach((cat) => {
      editSel.add(new Option(cat.label, cat.key));
    });
  }
}

function formatNoteMeta(note) {
  if (!note) return '';
  const body = String(note.body || '');
  const words = body.trim() ? body.trim().split(/\s+/).length : 0;
  const chars = body.length;
  const d = note.updatedAt ? new Date(note.updatedAt) : null;
  const timeTxt = d && !Number.isNaN(d.getTime())
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : '';
  return `${words} words • ${chars} chars${timeTxt ? ' • Updated ' + timeTxt : ''}`;
}

export function renderNotebookModal(db, state, { onSelectNote } = {}) {
  ensureNoteCategorySelects();

  const allNotes = Array.isArray(db?.notes) ? db.notes : [];
  const filtered = sortAndFilterNotes(allNotes, {
    search: state.nbSearch || '',
    category: state.nbCategoryFilter || 'all'
  });

  const badge = document.getElementById('nb-count-badge');
  if (badge) {
    badge.textContent = allNotes.length === 1 ? '1 note' : `${allNotes.length} notes`;
  }

  const filterSel = document.getElementById('nb-filter-category');
  if (filterSel && document.activeElement !== filterSel) {
    filterSel.value = state.nbCategoryFilter || 'all';
  }
  const searchIn = document.getElementById('nb-search-input');
  if (searchIn && document.activeElement !== searchIn) {
    searchIn.value = state.nbSearch || '';
  }

  // Keep selected note valid when switching filters/importing/deleting
  let selectedNote = filtered.find((n) => n.id === state.nbSelectedId) || null;
  if (!selectedNote && filtered.length > 0) {
    selectedNote = filtered[0];
    state.nbSelectedId = selectedNote.id;
  } else if (!selectedNote && allNotes.length === 0) {
    state.nbSelectedId = null;
  }

  const listEl = document.getElementById('nb-note-list');
  const rowTpl = document.getElementById('tpl-nb-note-row');
  if (listEl && rowTpl) {
    listEl.replaceChildren();
    filtered.forEach((note) => {
      const frag = rowTpl.content.cloneNode(true);
      const rowBtn = frag.querySelector('.nb-note-row');
      rowBtn.classList.toggle('active', Boolean(selectedNote && note.id === selectedNote.id));
      rowBtn.querySelector('.nb-note-pin')?.classList.toggle('hidden', !note.pinned);
      rowBtn.querySelector('.nb-note-title').textContent = note.name || 'Untitled Note';
      const catMeta = NOTE_CATEGORIES[note.category] || NOTE_CATEGORIES.session;
      rowBtn.querySelector('.nb-note-cat').textContent = catMeta.label.split(' / ')[0];
      const firstLine = String(note.body || '').trim().split(/\r?\n/)[0] || '(Empty note)';
      rowBtn.querySelector('.nb-note-preview').textContent = firstLine.slice(0, 60);
      rowBtn.addEventListener('click', () => onSelectNote?.(note.id));
      listEl.appendChild(frag);
    });
  }

  const exportBtn = document.getElementById('btn-nb-export');
  if (exportBtn) {
    exportBtn.disabled = allNotes.length === 0;
  }

  const emptyEl = document.getElementById('nb-empty-state');
  const emptyMsg = document.getElementById('nb-empty-msg');
  const formEl = document.getElementById('nb-editor-form');
  if (!selectedNote) {
    emptyEl?.classList.remove('hidden');
    formEl?.classList.add('hidden');
    if (emptyMsg) {
      emptyMsg.textContent = allNotes.length === 0
        ? 'Your GM Notebook is empty. Create a note to get started.'
        : 'No notes match the current search or category filter.';
    }
    return;
  }

  emptyEl?.classList.add('hidden');
  formEl?.classList.remove('hidden');

  const titleIn = document.getElementById('nb-title');
  const catSel = document.getElementById('nb-category');
  const pinChk = document.getElementById('nb-pin');
  const bodyArea = document.getElementById('nb-body');
  const metaEl = document.getElementById('nb-editor-meta');

  if (titleIn && document.activeElement !== titleIn) {
    titleIn.value = selectedNote.name || '';
  }
  if (catSel && document.activeElement !== catSel) {
    catSel.value = selectedNote.category || 'session';
  }
  if (pinChk) {
    pinChk.checked = Boolean(selectedNote.pinned);
  }
  if (bodyArea && document.activeElement !== bodyArea) {
    bodyArea.value = selectedNote.body || '';
  }
  if (metaEl) {
    metaEl.textContent = formatNoteMeta(selectedNote);
  }
}
