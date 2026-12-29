import {
  NON_COMBAT_SKILL_CATALOG,
  NON_COMBAT_SKILL_KEYS,
  CHARACTER_EXP_TIERS,
  CHARACTER_PROFESSIONS,
  getProfessionsForGenre,
  normalizeNonCombatSkills
} from '../character-gen.js';
import { getGameSettings } from '../settings.js';
import { BODY_ARMOR_PRESETS, HELMET_PRESETS } from '../terminal.js';
import { PPE_PROTECTION_PRESETS } from '../hazards.js';
import {
  WEAPON_OPTIC_PRESETS,
  STOCK_PRESETS,
  GRIP_PRESETS,
  UNDERBARREL_PRESETS
} from '../attachments.js';
import { VISION_OPTIC_PRESETS } from '../visibility.js';
import { OUTFIT_STYLE_PRESETS, APPEARANCE_TRAIT_PRESETS } from '../appearance.js';
import { MARTIAL_ARTS_CATALOG, normalizeMartialArtsList } from '../martial-arts.js';
import { computePhysicalProfile } from '../physique.js';
import { computeCombatantInventorySummary } from '../inventory.js';

let cgenStaticReady = false;

function fillSelect(id, options) {
  const el = document.getElementById(id);
  if (!el) return;
  const prev = el.value;
  el.replaceChildren();
  options.forEach(([label, value]) => el.add(new Option(label, value)));
  if ([...el.options].some((o) => o.value === prev)) el.value = prev;
}

function ensureStaticControls(db) {
  const expEl = document.getElementById('cgen-exp-tier');
  if (expEl && expEl.options.length === 0) {
    Object.values(CHARACTER_EXP_TIERS).forEach((t) => expEl.add(new Option(t.label, t.key)));
  }

  if (!cgenStaticReady && document.getElementById('cgen-nc-skills-grid')) {
    const ncGrid = document.getElementById('cgen-nc-skills-grid');
    const ncTpl = document.getElementById('tpl-cgen-nc-skill');
    if (ncGrid && ncTpl) {
      ncGrid.replaceChildren();
      NON_COMBAT_SKILL_KEYS.forEach((k) => {
        const spec = NON_COMBAT_SKILL_CATALOG[k];
        const frag = ncTpl.content.cloneNode(true);
        const lblWrap = frag.querySelector('label');
        const span = frag.querySelector('.cgen-nc-lbl');
        const inp = frag.querySelector('.cgen-nc-input');
        if (lblWrap) lblWrap.title = `${spec.label}: ${spec.hint}`;
        if (span) span.textContent = spec.shortLabel;
        if (inp) {
          inp.dataset.ncKey = k;
          inp.id = `cgen-nc-${k}`;
        }
        ncGrid.appendChild(frag);
      });
    }

    const maGrid = document.getElementById('cgen-martial-grid');
    const maTpl = document.getElementById('tpl-cgen-martial-opt');
    if (maGrid && maTpl) {
      maGrid.replaceChildren();
      Object.values(MARTIAL_ARTS_CATALOG).forEach((spec) => {
        const frag = maTpl.content.cloneNode(true);
        const optLbl = frag.querySelector('.dm-martial-opt');
        const chk = frag.querySelector('.cgen-ma-chk');
        const span = frag.querySelector('.dm-martial-lbl');
        if (chk) chk.value = spec.key;
        if (span) span.textContent = spec.label;
        if (optLbl) optLbl.title = `${spec.era}: ${spec.summary}`;
        maGrid.appendChild(frag);
      });
    }

    fillSelect('cgen-outfit', Object.values(OUTFIT_STYLE_PRESETS).map((o) => [o.label, o.key]));
    fillSelect('cgen-looks', Object.values(APPEARANCE_TRAIT_PRESETS).map((a) => [a.label, a.key]));
    fillSelect('cgen-vision', Object.entries(VISION_OPTIC_PRESETS).map(([k, v]) => [v.label || k, k]));
    fillSelect('cgen-ppe', Object.values(PPE_PROTECTION_PRESETS).map((p) => [p.label, p.key]));
    fillSelect('cgen-wpn-optic', Object.values(WEAPON_OPTIC_PRESETS).map((o) => [o.label, o.key]));
    fillSelect('cgen-stock', Object.values(STOCK_PRESETS).map((s) => [s.label, s.key]));
    fillSelect('cgen-grip', Object.values(GRIP_PRESETS).map((g) => [g.label, g.key]));
    fillSelect('cgen-underbarrel', Object.values(UNDERBARREL_PRESETS).map((u) => [u.label, u.key]));
    cgenStaticReady = true;
  }

  // Dynamic DB-backed catalogs (refreshed every open so newly created gear appears immediately)
  fillSelect('cgen-weapon', [['None (No Firearm)', ''], ...(db?.weapons || []).map((w) => [w.name, w.id])]);
  fillSelect('cgen-ammo', [['None (No Ammunition)', ''], ...(db?.ammo || []).map((a) => [a.name, a.id])]);
  fillSelect('cgen-melee-wpn', (db?.meleeWeapons || []).filter((m) => m.era !== 'natural').map((m) => [m.name, m.id]));
  fillSelect('cgen-shield', (db?.shields || []).map((s) => [s.name, s.id]));
  fillSelect('cgen-armor', Object.entries(BODY_ARMOR_PRESETS).map(([k, a]) => [a.label, k]));
  fillSelect('cgen-helmet', Object.entries(HELMET_PRESETS).map(([k, h]) => [h.label, k]));
}

export function refreshCharGenProfessionList(showAllEras = false, activeProfKey = 'infantry') {
  const settings = getGameSettings();
  const list = getProfessionsForGenre(settings?.genreProfile || 'modern_realistic', showAllEras);
  const profEl = document.getElementById('cgen-profession');
  if (!profEl) return;
  profEl.replaceChildren();
  list.forEach((p) => profEl.add(new Option(p.label, p.key)));
  if (CHARACTER_PROFESSIONS[activeProfKey] && !list.some((p) => p.key === activeProfKey)) {
    const cur = CHARACTER_PROFESSIONS[activeProfKey];
    profEl.add(new Option(cur.label, cur.key));
  }
  profEl.value = activeProfKey;
}

export function readCharGenModalInputs(prevDraft) {
  const base = structuredClone(prevDraft || {});
  const valStr = (id, fb = '') => {
    const el = document.getElementById(id);
    return el ? String(el.value ?? fb) : fb;
  };
  const valNum = (id, fb) => {
    const v = parseFloat(document.getElementById(id)?.value);
    return Number.isFinite(v) ? v : fb;
  };
  const valChk = (id, fb = false) => {
    const el = document.getElementById(id);
    return el ? Boolean(el.checked) : fb;
  };

  const nc = normalizeNonCombatSkills(base.nonCombatSkills);
  NON_COMBAT_SKILL_KEYS.forEach((k) => {
    const el = document.getElementById(`cgen-nc-${k}`);
    if (!el) return;
    const v = parseFloat(el.value);
    if (Number.isFinite(v)) nc[k] = Math.min(10, Math.max(1, Math.round(v * 2) / 2));
  });

  const maChecked = [...document.querySelectorAll('#cgen-martial-grid input.cgen-ma-chk:checked')].map((el) => el.value);

  return Object.assign(base, {
    name: valStr('cgen-name', base.name),
    professionKey: valStr('cgen-profession', base.professionKey || 'infantry'),
    profession: valStr('cgen-prof-label', base.profession),
    expTierKey: valStr('cgen-exp-tier', base.expTierKey || 'trained'),
    posture: valStr('cgen-posture', base.posture || 'Standing'),
    luckMax: Math.min(10, Math.max(0, Math.round(valNum('cgen-luck', base.luckMax || 0)))),
    isMook: valChk('cgen-is-mook', base.isMook),
    strength: Math.min(10, Math.max(1, Math.round(valNum('cgen-str', base.strength || 5) * 2) / 2)),
    agility: Math.min(10, Math.max(1, Math.round(valNum('cgen-agi', base.agility || 5) * 2) / 2)),
    endurance: Math.min(10, Math.max(1, Math.round(valNum('cgen-end', base.endurance || 5) * 2) / 2)),
    heightCm: Math.min(240, Math.max(120, Math.round(valNum('cgen-height', base.heightCm || 175)))),
    massKg: Math.min(220, Math.max(35, Math.round(valNum('cgen-mass', base.massKg || 78)))),
    outfitStyle: valStr('cgen-outfit', base.outfitStyle || 'work_field'),
    appearanceTrait: valStr('cgen-looks', base.appearanceTrait || 'unremarkable'),
    skill: Math.min(10, Math.max(1, Math.round(valNum('cgen-sk-shoot', base.skill || 5) * 2) / 2)),
    marksmanship: Math.min(10, Math.max(1, Math.round(valNum('cgen-sk-marks', base.marksmanship || 5) * 2) / 2)),
    archerySkill: Math.min(10, Math.max(1, Math.round(valNum('cgen-sk-archery', base.archerySkill || 2) * 2) / 2)),
    meleeSkill: Math.min(10, Math.max(1, Math.round(valNum('cgen-sk-melee', base.meleeSkill || 5) * 2) / 2)),
    throwSkill: Math.min(10, Math.max(1, Math.round(valNum('cgen-sk-throw', base.throwSkill || 5) * 2) / 2)),
    magicSkill: Math.min(10, Math.max(1, Math.round(valNum('cgen-sk-magic', base.magicSkill || 1) * 2) / 2)),
    nonCombatSkills: nc,
    martialArts: normalizeMartialArtsList(maChecked),
    weaponId: valStr('cgen-weapon', ''),
    ammoId: valStr('cgen-ammo', ''),
    zeroRangeM: valNum('cgen-zero', 50),
    meleeWeaponId: valStr('cgen-melee-wpn', 'mwpn_unarmed'),
    shieldId: valStr('cgen-shield', 'shd_none'),
    bodyArmor: valStr('cgen-armor', 'none'),
    helmet: valStr('cgen-helmet', 'none'),
    visionOptic: valStr('cgen-vision', 'none'),
    ppeGear: valStr('cgen-ppe', 'none'),
    weaponOptic: valStr('cgen-wpn-optic', 'standard'),
    muzzleDevice: valStr('cgen-muzzle', 'none'),
    stockMod: valStr('cgen-stock', 'standard'),
    gripMod: valStr('cgen-grip', 'standard'),
    underbarrel: valStr('cgen-underbarrel', 'none'),
    choke: valStr('cgen-choke', 'none')
  });
}

export function renderCharGenModal(draft, db, { showAllEras = false, statusMsg = '' } = {}) {
  const modal = document.getElementById('char-gen-modal');
  if (!modal || !draft) return;
  ensureStaticControls(db);
  refreshCharGenProfessionList(showAllEras, draft.professionKey || 'infantry');

  const setField = (id, value) => {
    const el = document.getElementById(id);
    if (!el || document.activeElement === el) return;
    if (el.type === 'checkbox') el.checked = Boolean(value);
    else el.value = value === null || value === undefined ? '' : String(value);
  };

  setField('cgen-name', draft.name);
  setField('cgen-profession', draft.professionKey);
  setField('cgen-show-all-eras', showAllEras);
  setField('cgen-exp-tier', draft.expTierKey || 'trained');
  setField('cgen-prof-label', draft.profession);
  setField('cgen-posture', draft.posture || 'Standing');
  setField('cgen-luck', draft.luckMax || 0);
  setField('cgen-is-mook', draft.isMook);
  setField('cgen-str', draft.strength);
  setField('cgen-agi', draft.agility);
  setField('cgen-end', draft.endurance);
  setField('cgen-height', draft.heightCm);
  setField('cgen-mass', draft.massKg);
  setField('cgen-outfit', draft.outfitStyle);
  setField('cgen-looks', draft.appearanceTrait);
  setField('cgen-sk-shoot', draft.skill);
  setField('cgen-sk-marks', draft.marksmanship);
  setField('cgen-sk-archery', draft.archerySkill);
  setField('cgen-sk-melee', draft.meleeSkill);
  setField('cgen-sk-throw', draft.throwSkill);
  setField('cgen-sk-magic', draft.magicSkill);

  const showFantasy = Boolean(getGameSettings()?.enabledFeatures?.fantasyRules);
  document.getElementById('cgen-magic-tile')?.classList.toggle('hidden', !showFantasy);

  const nc = normalizeNonCombatSkills(draft.nonCombatSkills);
  NON_COMBAT_SKILL_KEYS.forEach((k) => {
    setField(`cgen-nc-${k}`, nc[k] ?? 3);
  });

  const maSet = new Set(normalizeMartialArtsList(draft.martialArts));
  document.querySelectorAll('#cgen-martial-grid input.cgen-ma-chk').forEach((chk) => {
    chk.checked = maSet.has(chk.value);
  });

  setField('cgen-weapon', draft.weaponId || '');
  setField('cgen-ammo', draft.ammoId || '');
  setField('cgen-zero', draft.zeroRangeM || 50);
  setField('cgen-melee-wpn', draft.meleeWeaponId || 'mwpn_unarmed');
  setField('cgen-shield', draft.shieldId || 'shd_none');
  setField('cgen-armor', draft.bodyArmor || 'none');
  setField('cgen-helmet', draft.helmet || 'none');
  setField('cgen-vision', draft.visionOptic || 'none');
  setField('cgen-ppe', draft.ppeGear || 'none');
  setField('cgen-wpn-optic', draft.weaponOptic || 'standard');
  setField('cgen-muzzle', draft.muzzleDevice || 'none');
  setField('cgen-stock', draft.stockMod || 'standard');
  setField('cgen-grip', draft.gripMod || 'standard');
  setField('cgen-underbarrel', draft.underbarrel || 'none');
  setField('cgen-choke', draft.choke || 'none');

  // Live Physique & Encumbrance readouts
  const prof = CHARACTER_PROFESSIONS[draft.professionKey] || CHARACTER_PROFESSIONS.civilian;
  const invSum = computeCombatantInventorySummary(draft, db);
  const phys = computePhysicalProfile({
    id: 'cgen_preview',
    name: draft.name,
    species: 'human',
    heightCm: draft.heightCm,
    massKg: draft.massKg,
    strength: draft.strength,
    agility: draft.agility,
    endurance: draft.endurance
  }, invSum?.totalCarriedKg || 0);

  const setText = (id, txt) => {
    const el = document.getElementById(id);
    if (el) el.textContent = txt;
  };
  setText('cgen-prof-badge', draft.profession || prof.label);
  setText('cgen-hero-summary', `${draft.name || 'Unnamed'} — ${draft.heightCm} cm / ${draft.massKg} kg • STR ${draft.strength} / AGI ${draft.agility} / END ${draft.endurance}`);
  setText('cgen-prof-desc', prof.desc);
  if (phys) {
    const b = phys.baseline;
    const carried = invSum?.totalCarriedKg || 0;
    const encTier = carried <= b.carryCapacityKg * 0.55 ? 'Light' : carried <= b.carryCapacityKg ? 'Medium' : carried <= b.heavyCarryKg ? 'Heavy' : 'Overloaded!';
    setText('cgen-encumbrance-readout', `Gear ${carried.toFixed(1)} kg (${encTier} • Cap ${b.carryCapacityKg}/${b.heavyCarryKg} kg)`);
    setText('cgen-phys-preview', `2H Lift: ${b.twoHandLiftKg} kg • Carry: ${b.carryCapacityKg} kg • Sprint: ${b.speeds.sprintMs.toFixed(1)} m/s • Broad Jump: ${b.broadJumpM.toFixed(2)} m`);
  }
  if (statusMsg) setText('cgen-status-feedback', statusMsg);
}
