/**
 * GM Notebook pure data helpers (zero DOM).
 * Manages structured session/campaign notes stored in `db.notes` and exported/imported via JSON.
 */

export const NOTE_CATEGORIES = {
  session: { key: 'session', label: 'Session / Scene' },
  npc: { key: 'npc', label: 'NPCs / Factions' },
  location: { key: 'location', label: 'Locations / Recon' },
  intel: { key: 'intel', label: 'Clues / Intel' },
  loot: { key: 'loot', label: 'Gear / Loot' },
  rules: { key: 'rules', label: 'House Rules / Misc' }
};

/**
 * Normalize a single GM note record.
 */
export function normalizeNoteEntry(raw, idx = 0) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const id = typeof obj.id === 'string' && obj.id.trim()
    ? obj.id.trim()
    : `note_${Date.now()}_${idx + 1}`;
  const rawName = obj.name ?? obj.title ?? '';
  const name = typeof rawName === 'string' && rawName.trim() ? rawName.trim() : `Untitled Note ${idx + 1}`;
  const cat = NOTE_CATEGORIES[obj.category] ? obj.category : 'session';
  const body = typeof obj.body === 'string' ? obj.body : String(obj.content || obj.text || '');
  const updatedAt = typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
    ? obj.updatedAt.trim()
    : new Date().toISOString();
  const clockStampSec = Number.isFinite(obj.clockStampSec) ? Math.max(0, obj.clockStampSec) : null;
  return {
    id,
    name,
    category: cat,
    body,
    pinned: Boolean(obj.pinned),
    updatedAt,
    clockStampSec
  };
}

/**
 * Normalize an array of GM notes, deduplicating IDs.
 */
export function normalizeNotesList(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  list.forEach((item, idx) => {
    const norm = normalizeNoteEntry(item, idx);
    let uniqueId = norm.id;
    let suffix = 2;
    while (seen.has(uniqueId)) {
      uniqueId = `${norm.id}_${suffix++}`;
    }
    norm.id = uniqueId;
    seen.add(uniqueId);
    out.push(norm);
  });
  return out;
}

/**
 * Create a fresh blank note entry ready for editing.
 */
export function createBlankNote({ category = 'session', clockSec = null } = {}) {
  const cat = NOTE_CATEGORIES[category] ? category : 'session';
  const ts = new Date().toISOString();
  const rand = Math.floor(Math.random() * 10000);
  return {
    id: `note_${Date.now()}_${rand}`,
    name: 'New Note',
    category: cat,
    body: '',
    pinned: false,
    updatedAt: ts,
    clockStampSec: Number.isFinite(clockSec) ? Math.round(clockSec * 10) / 10 : null
  };
}

/**
 * Filter notes by search text & category, keeping pinned notes first and newest updates at top.
 */
export function sortAndFilterNotes(notes = [], { search = '', category = 'all' } = {}) {
  const q = String(search || '').trim().toLowerCase();
  const cat = category && category !== 'all' && NOTE_CATEGORIES[category] ? category : 'all';
  return (Array.isArray(notes) ? notes : [])
    .filter((n) => {
      if (!n) return false;
      if (cat !== 'all' && n.category !== cat) return false;
      if (!q) return true;
      const hay = `${n.name || ''}\n${n.body || ''}\n${NOTE_CATEGORIES[n.category]?.label || ''}`.toLowerCase();
      return hay.includes(q);
    })
    .slice()
    .sort((a, b) => {
      const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
      if (pinDiff !== 0) return pinDiff;
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    });
}
