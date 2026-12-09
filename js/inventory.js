import { getSpeciesSpec } from './species.js';
import { BODY_ARMOR_PRESETS, HELMET_PRESETS, resolveDefaultArmorMassKg } from './terminal.js';
import { VISION_OPTIC_PRESETS } from './visibility.js';
import {
  MUZZLE_DEVICE_PRESETS,
  WEAPON_OPTIC_PRESETS,
  STOCK_PRESETS,
  GRIP_PRESETS,
  UNDERBARREL_PRESETS
} from './attachments.js';

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

export const ACTION_DOMAINS = ['shooting', 'marksmanship', 'archery', 'throwing', 'melee', 'movement', 'medical', 'general'];

/**
 * Normalize an array of carried inventory items ({ id, name, qty, weightKg }).
 */
export function normalizeInventoryList(rawList) {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .filter((item) => item && typeof item === 'object' && String(item.name || '').trim() !== '')
    .map((item, idx) => {
      const qtyRaw = Number.isFinite(item.qty) ? item.qty : parseFloat(item.qty);
      const qty = Number.isFinite(qtyRaw) && qtyRaw > 0 ? Math.round(qtyRaw * 100) / 100 : 1;
      const wtRaw = Number.isFinite(item.weightKg) ? item.weightKg : parseFloat(item.weightKg);
      const weightKg = Number.isFinite(wtRaw) && wtRaw >= 0 ? Math.round(wtRaw * 1000) / 1000 : 0;
      return {
        id: item.id || ('inv_' + (idx + 1) + '_' + Math.random().toString(36).slice(2, 6)),
        name: String(item.name).trim(),
        qty,
        weightKg
      };
    });
}

/**
 * Summarize a combatant's equipped gear slots, carried items, and total carried weight (kg).
 */
export function computeCombatantInventorySummary(combatant, db = null) {
  const equippedItems = [];
  const equippedSlots = [];
  if (!combatant) {
    return { equippedItems, equippedSlots, equippedMassKg: 0, carriedItems: [], carriedMassKg: 0, totalCarriedKg: 0 };
  }
  const spSpec = getSpeciesSpec(combatant);

  if (spSpec.canShoot) {
    const wpn = combatant.weaponId && Array.isArray(db?.weapons)
      ? db.weapons.find((w) => w.id === combatant.weaponId)
      : null;
    const m = wpn && Number.isFinite(wpn.massKg) ? Math.max(0, wpn.massKg) : 0;
    equippedSlots.push({
      field: 'weaponId',
      slot: 'Firearm',
      itemId: wpn ? wpn.id : '',
      itemName: wpn ? wpn.name : 'None (No Firearm)',
      massKg: m
    });
    if (wpn) equippedItems.push({ slot: 'Firearm', itemName: wpn.name, massKg: m });
  }

  const mw = combatant.meleeWeaponId && Array.isArray(db?.meleeWeapons)
    ? db.meleeWeapons.find((m) => m.id === combatant.meleeWeaponId)
    : null;
  const mwIsNatural = !mw || mw.category === 'natural' || mw.era === 'natural' || mw.id === 'mwpn_unarmed';
  const mwMass = !mwIsNatural && Number.isFinite(mw.massKg) ? Math.max(0, mw.massKg) : 0;
  equippedSlots.push({
    field: 'meleeWeaponId',
    slot: spSpec.isAnimal ? 'Natural' : 'Melee',
    itemId: mw ? mw.id : '',
    itemName: mw ? mw.name : 'None',
    massKg: mwMass
  });
  if (mw && !mwIsNatural) {
    equippedItems.push({ slot: 'Melee', itemName: mw.name, massKg: mwMass });
  }

  if (spSpec.canUseShield) {
    const shd = combatant.shieldId && combatant.shieldId !== 'shd_none' && Array.isArray(db?.shields)
      ? db.shields.find((s) => s.id === combatant.shieldId)
      : null;
    const m = shd && Number.isFinite(shd.massKg) ? Math.max(0, shd.massKg) : 0;
    equippedSlots.push({
      field: 'shieldId',
      slot: 'Shield',
      itemId: shd ? shd.id : 'shd_none',
      itemName: shd ? shd.name : 'None (No Shield)',
      massKg: m
    });
    if (shd && m > 0) equippedItems.push({ slot: 'Shield', itemName: shd.name, massKg: m });
  }

  const bodyArmId = combatant.bodyArmor || 'none';
  const arm = bodyArmId !== 'none'
    ? ((Array.isArray(db?.armors) ? db.armors.find((a) => a.id === bodyArmId) : null) || BODY_ARMOR_PRESETS[bodyArmId])
    : null;
  const armMass = arm
    ? (Number.isFinite(arm.massKg) ? Math.max(0, arm.massKg) : resolveDefaultArmorMassKg(bodyArmId, 'body'))
    : 0;
  equippedSlots.push({
    field: 'bodyArmor',
    slot: spSpec.isAnimal ? 'Armor / Hide' : 'Body Armor',
    itemId: arm ? bodyArmId : 'none',
    itemName: arm ? (arm.label || arm.name || bodyArmId) : 'None (Unarmored)',
    massKg: armMass
  });
  if (arm) equippedItems.push({ slot: 'Body Armor', itemName: arm.label || arm.name || bodyArmId, massKg: armMass });

  if (!spSpec.isAnimal) {
    const helmId = combatant.helmet || 'none';
    const helm = helmId !== 'none'
      ? ((Array.isArray(db?.armors) ? db.armors.find((a) => a.id === helmId) : null) || HELMET_PRESETS[helmId])
      : null;
    const helmMass = helm
      ? (Number.isFinite(helm.massKg) ? Math.max(0, helm.massKg) : resolveDefaultArmorMassKg(helmId, 'helmet'))
      : 0;
    equippedSlots.push({
      field: 'helmet',
      slot: 'Helmet',
      itemId: helm ? helmId : 'none',
      itemName: helm ? (helm.label || helm.name || helmId) : 'None (No Helmet)',
      massKg: helmMass
    });
    if (helm) equippedItems.push({ slot: 'Helmet', itemName: helm.label || helm.name || helmId, massKg: helmMass });

    const optId = combatant.visionOptic || 'none';
    const opt = optId !== 'none' ? VISION_OPTIC_PRESETS[optId] : null;
    const optMass = opt && Number.isFinite(opt.massKg) ? Math.max(0, opt.massKg) : 0;
    equippedSlots.push({
      field: 'visionOptic',
      slot: 'Optic',
      itemId: opt ? optId : 'none',
      itemName: opt ? (opt.label || opt.shortLabel || optId) : 'Unaided Eye',
      massKg: optMass
    });
    if (opt) equippedItems.push({ slot: 'Vision Optic', itemName: opt.label || opt.shortLabel || optId, massKg: optMass });

    if (spSpec.canShoot) {
      const addAttachmentSlot = (field, slotLabel, catalog, curKey, fallbackKey) => {
        const key = curKey && catalog[curKey] ? curKey : fallbackKey;
        const spec = catalog[key];
        const m = spec && Number.isFinite(spec.massKg) ? spec.massKg : 0;
        equippedSlots.push({
          field,
          slot: slotLabel,
          itemId: key,
          itemName: spec ? spec.label : fallbackKey,
          massKg: m
        });
        if (spec && Math.abs(m) > 0.001) {
          equippedItems.push({ slot: slotLabel, itemName: spec.label, massKg: m });
        }
      };
      addAttachmentSlot('weaponOptic', 'Day Sight / Scope', WEAPON_OPTIC_PRESETS, combatant.weaponOptic, 'standard');
      addAttachmentSlot('stockMod', 'Stock', STOCK_PRESETS, combatant.stockMod, 'standard');
      addAttachmentSlot('gripMod', 'Grip / Foregrip', GRIP_PRESETS, combatant.gripMod, 'standard');
      addAttachmentSlot('underbarrel', 'Underbarrel', UNDERBARREL_PRESETS, combatant.underbarrel, 'none');
      addAttachmentSlot('muzzleDevice', 'Muzzle Device', MUZZLE_DEVICE_PRESETS, combatant.muzzleDevice, 'none');
    }
  }

  const equippedMassKg = Math.round(equippedItems.reduce((sum, it) => sum + (it.massKg || 0), 0) * 100) / 100;
  const carriedItems = normalizeInventoryList(combatant.inventory).map((it) => ({
    id: it.id,
    name: it.name,
    qty: it.qty,
    unitWeightKg: it.weightKg,
    totalWeightKg: Math.round(it.qty * it.weightKg * 100) / 100
  }));
  const carriedMassKg = Math.round(carriedItems.reduce((sum, it) => sum + it.totalWeightKg, 0) * 100) / 100;
  const totalCarriedKg = Math.round((equippedMassKg + carriedMassKg) * 100) / 100;
  return { equippedItems, equippedSlots, equippedMassKg, carriedItems, carriedMassKg, totalCarriedKg };
}

/**
 * Evaluate continuous encumbrance ratio and mobility/action speed multipliers
 * from effective strength, body mass, species quadruped scaling, and carried load (kg).
 */
export function computeEncumbranceProfile({ strength = 5, massKg = 78, carriedKg = 0, isAnimal = false } = {}) {
  const effStr = clamp(Number.isFinite(strength) ? strength : 5, 1, 10);
  const bodyKg = Number.isFinite(massKg) && massKg > 0 ? massKg : 78;
  const massExp = isAnimal ? 0.55 : 0.25;
  const massScale = clamp(Math.pow(bodyKg / 78, massExp), 0.5, 3.2);
  const baseLoadKg = Math.round(1.6 * Math.pow(effStr, 1.15) * massScale * 100) / 100;
  const safeCarriedKg = Math.max(0, Number.isFinite(carriedKg) ? carriedKg : 0);
  const loadRatio = baseLoadKg > 0 ? Math.round((safeCarriedKg / baseLoadKg) * 100) / 100 : 0;

  let moveEncMult = 1.0;
  let band = 'Minimal';
  let badgeClass = 'is-minimal';
  if (loadRatio <= 0.5) {
    moveEncMult = 1.0;
    band = 'Minimal';
    badgeClass = 'is-minimal';
  } else if (loadRatio <= 1.2) {
    moveEncMult = 1.0 - ((loadRatio - 0.5) / 0.7) * 0.06;
    band = 'Light';
    badgeClass = 'is-light';
  } else if (loadRatio <= 2.5) {
    moveEncMult = 0.94 - ((loadRatio - 1.2) / 1.3) * 0.16;
    band = 'Medium';
    badgeClass = 'is-medium';
  } else if (loadRatio <= 4.0) {
    moveEncMult = 0.78 - ((loadRatio - 2.5) / 1.5) * 0.20;
    band = 'Heavy';
    badgeClass = 'is-heavy';
  } else {
    moveEncMult = Math.max(0.24, 0.58 - (loadRatio - 4.0) * 0.11);
    band = 'Overloaded';
    badgeClass = 'is-overloaded';
  }

  moveEncMult = Math.round(moveEncMult * 1000) / 1000;
  const actionEncMult = Math.round((0.45 + 0.55 * moveEncMult) * 1000) / 1000;
  const dodgeEncPenPct = Math.round(clamp((loadRatio - 0.5) * 8.0, 0, 28));

  return {
    baseLoadKg,
    carriedKg: Math.round(safeCarriedKg * 100) / 100,
    loadRatio,
    band,
    badgeClass,
    moveEncMult,
    actionEncMult,
    dodgeEncPenPct
  };
}

/**
 * Determine which skill/speed domain applies to a queued action.
 */
export function classifyActionDomain(action) {
  if (!action) return 'general';
  if (action.domain && ACTION_DOMAINS.includes(action.domain)) return action.domain;
  if (action.meleeOrder || action.meleePrepType || action.meleeRecovery) return 'melee';
  if (action.calcSolution) return 'marksmanship';
  if (action.treatmentKey || action.extinguishTargetId) return 'medical';
  if (action.moveOrder || action.moveTarget) return 'movement';

  const lbl = String(action.label || '').toLowerCase();
  if (/\b(move|sprint|walk|run|jog|crawl|dash|posture|prone|crouch|stand|turn)\b/.test(lbl)) return 'movement';
  if (/\b(melee|slash|cut|thrust|stab|swing|parry|feint|bind|seme|tame|guard|strike|recover)\b/.test(lbl)) return 'melee';
  if (/\b(dope|solution|rangefind|range find|windage|compensat|marksmanship|calculate|calc hold)\b/.test(lbl)) return 'marksmanship';
  if (/\b(archery|bow|crossbow|arrow|bolt|nock|loose|span)\b/.test(lbl)) return 'archery';
  if (/\b(throw|grenade|molotov|smoke|flashbang|toss|lob)\b/.test(lbl)) return 'throwing';
  if (/\b(aim|fire|shot|shoot|reload|burst|chamber|launch|launcher|gl|40mm)\b/.test(lbl)) return 'shooting';
  if (/\b(tourniquet|pack|seal|oxygen|iv|treat|heal|extinguish|drop & roll)\b/.test(lbl)) return 'medical';
  return 'general';
}

/**
 * Determine whether a queued action builds / holds firearm/archery aim time.
 */
export function isAimActionItem(action) {
  if (!action) return false;
  if (action.isAimAction) return true;
  if (action.meleeOrder || action.meleePrepType || action.meleeRecovery || action.calcSolution || action.treatmentKey || action.extinguishTargetId) {
    return false;
  }
  const lbl = String(action.label || '').toLowerCase();
  return /\b(aim|aiming|sight|track target|hold aim)\b/.test(lbl);
}

/**
 * Compute continuous action execution speed multiplier from agility, domain-relevant
 * skill (shooting, archery, throwing, or melee), strength-vs-load encumbrance, and physiological impairment.
 */
export function computeDomainActionSpeed({
  agility = 5,
  shootSkill = 5,
  marksmanshipSkill = 5,
  archerySkill = 5,
  throwSkill = 5,
  meleeSkill = 5,
  encumbrance = null,
  medSpeedMult = 1.0,
  canAct = true
} = {}, domain = 'general') {
  if (!canAct || medSpeedMult <= 0) return 0;
  const agi = clamp(Number.isFinite(agility) ? agility : 5, 1, 10);
  const agiFactor = 0.80 + 0.04 * agi;

  let skillFactor = 1.0;
  if (domain === 'shooting') {
    const sk = clamp(Number.isFinite(shootSkill) ? shootSkill : 5, 1, 10);
    skillFactor = 0.85 + 0.03 * sk;
  } else if (domain === 'marksmanship') {
    const mks = clamp(Number.isFinite(marksmanshipSkill) ? marksmanshipSkill : 5, 1, 10);
    skillFactor = 0.80 + 0.045 * mks;
  } else if (domain === 'archery') {
    const ak = clamp(Number.isFinite(archerySkill) ? archerySkill : 5, 1, 10);
    skillFactor = 0.85 + 0.03 * ak;
  } else if (domain === 'throwing') {
    const tk = clamp(Number.isFinite(throwSkill) ? throwSkill : 5, 1, 10);
    skillFactor = 0.85 + 0.03 * tk;
  } else if (domain === 'melee') {
    const mk = clamp(Number.isFinite(meleeSkill) ? meleeSkill : 5, 1, 10);
    skillFactor = 0.85 + 0.03 * mk;
  }

  const moveEnc = encumbrance && Number.isFinite(encumbrance.moveEncMult) ? encumbrance.moveEncMult : 1.0;
  const actEnc = encumbrance && Number.isFinite(encumbrance.actionEncMult) ? encumbrance.actionEncMult : 1.0;
  const encFactor = (domain === 'movement' || domain === 'melee') ? moveEnc : actEnc;

  return Math.round(clamp(agiFactor * skillFactor * encFactor * medSpeedMult, 0.18, 1.60) * 100) / 100;
}
