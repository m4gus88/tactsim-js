/**
 * Close-Quarters Clinch & Grappling Engine (zero DOM).
 * Supports 1v1 and 2v1/multi-fighter clinch groups, positional control ladder,
 * 2-on-1 weapon arm pinning, takedowns/slams, short-range clinch strikes, disarms,
 * anaerobic stamina drain, and Encounter-Clock-driven blood chokes & joint locks.
 */

import { getSpeciesSpec, getLostLimbStats } from './species.js';
import {
  normalizeMedicalState,
  applyCombatantExertion,
  applyWoundSpecToCombatant,
  triggerCombatantAdrenaline
} from './medical.js';
import {
  MELEE_GRIP_MODES,
  MELEE_GUARDS,
  getCombatantStyleModifiers,
  normalizeMartialArtsList
} from './martial-arts.js';

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

export const GRAPPLE_POSITIONS = {
  standing_tieup: {
    key: 'standing_tieup',
    label: 'Standing Tie-Up (Neutral)',
    tier: 0,
    grounded: false,
    ctrlBonusPct: 0,
    chokeAllowed: false,
    lockAllowed: false,
    strikeBonusPct: 0
  },
  standing_dom: {
    key: 'standing_dom',
    label: 'Dominant Clinch (Underhooks / Bodylock)',
    tier: 1,
    grounded: false,
    ctrlBonusPct: 12,
    chokeAllowed: false,
    lockAllowed: true,
    strikeBonusPct: 10
  },
  standing_back: {
    key: 'standing_back',
    label: 'Back Clinch (Rear Bodylock)',
    tier: 2,
    grounded: false,
    ctrlBonusPct: 20,
    chokeAllowed: true,
    lockAllowed: true,
    strikeBonusPct: 14
  },
  ground_guard: {
    key: 'ground_guard',
    label: 'Ground — Guard (Contested)',
    tier: 1,
    grounded: true,
    ctrlBonusPct: 4,
    chokeAllowed: false,
    lockAllowed: true,
    strikeBonusPct: 4
  },
  ground_side: {
    key: 'ground_side',
    label: 'Ground — Side Control',
    tier: 2,
    grounded: true,
    ctrlBonusPct: 18,
    chokeAllowed: true,
    lockAllowed: true,
    strikeBonusPct: 14
  },
  ground_mount: {
    key: 'ground_mount',
    label: 'Ground — Full Mount',
    tier: 3,
    grounded: true,
    ctrlBonusPct: 26,
    chokeAllowed: true,
    lockAllowed: true,
    strikeBonusPct: 24
  },
  ground_back: {
    key: 'ground_back',
    label: 'Ground — Back Control (Hooks In)',
    tier: 3,
    grounded: true,
    ctrlBonusPct: 28,
    chokeAllowed: true,
    lockAllowed: true,
    strikeBonusPct: 20
  }
};

export const GRAPPLE_WEAPON_STATES = {
  free: { key: 'free', label: 'Weapons Free' },
  contested: { key: 'contested', label: 'Weapon Arm Contested' },
  pinned: { key: 'pinned', label: 'Weapon Arm Pinned (2-on-1)' }
};

export const GRAPPLE_ACTIONS = {
  control_weapon: {
    key: 'control_weapon',
    label: 'Control / Pin Weapon Arm',
    durationSec: 1.0,
    exertion: 1.0,
    desc: 'Fight for 2-on-1 wrist control to neutralize held weapon (or free your pinned arm).'
  },
  advance_pos: {
    key: 'advance_pos',
    label: 'Advance Position / Sweep',
    durationSec: 1.4,
    exertion: 1.35,
    desc: 'Climb the positional ladder (or sweep/reverse if underneath).'
  },
  takedown: {
    key: 'takedown',
    label: 'Takedown / Throw',
    durationSec: 1.3,
    exertion: 1.55,
    desc: 'Dump target to the ground (Prone) with impact slam check.'
  },
  clinch_strike: {
    key: 'clinch_strike',
    label: 'Clinch Strike (Knee / Elbow / Short Blade)',
    durationSec: 0.7,
    exertion: 0.9,
    desc: 'Close-range strike or dagger thrust inside the clinch (long weapons blocked).'
  },
  thai_plum_knee: {
    key: 'thai_plum_knee',
    label: 'Thai Plum Collar Knees & Elbows [Muay Thai]',
    requiredStyles: ['muay_thai'],
    minSkill: 3,
    durationSec: 0.7,
    exertion: 1.05,
    desc: 'Snap collar-tie knees/elbows directly into sternum, ribs, and jaw inside clinch.'
  },
  double_leg: {
    key: 'double_leg',
    label: 'Explosive Double-Leg Takedown [Judo / Wrestling]',
    requiredStyles: ['judo_wrestling'],
    minSkill: 2,
    durationSec: 1.1,
    exertion: 1.45,
    desc: 'High-percentage wrestling shoot (+12%) dumping target to Side Control / Guard.'
  },
  hip_throw: {
    key: 'hip_throw',
    label: 'Judo Hip Throw (O-Goshi / Osoto) [Judo / Wrestling]',
    requiredStyles: ['judo_wrestling'],
    minSkill: 4,
    durationSec: 1.2,
    exertion: 1.65,
    desc: 'High-amplitude throw straight into Side Control with 1.65x Ground Slam impact.'
  },
  blood_choke: {
    key: 'blood_choke',
    label: 'Lock Blood Choke (Carotid)',
    durationSec: 1.5,
    exertion: 1.4,
    desc: 'Apply vascular neck restraint (ticks on Encounter Clock — unconscious in ~8s).'
  },
  guillotine: {
    key: 'guillotine',
    label: 'Guillotine Choke (Standing / Guard) [BJJ]',
    requiredStyles: ['bjj'],
    minSkill: 3,
    durationSec: 1.3,
    exertion: 1.45,
    desc: 'Aggressive front-headlock choke valid even from Standing Tie-Up or Ground Guard.'
  },
  joint_lock: {
    key: 'joint_lock',
    label: 'Apply Joint Lock (Arm / Shoulder)',
    durationSec: 1.5,
    exertion: 1.35,
    desc: 'Isolate & hyperextend limb (forces submission or disables arm on break).'
  },
  armbar_kimura: {
    key: 'armbar_kimura',
    label: 'High-Torque Armbar / Kimura [BJJ]',
    requiredStyles: ['bjj'],
    minSkill: 4,
    durationSec: 1.3,
    exertion: 1.40,
    desc: 'Rapid technical arm isolation (+10% Odds, faster 3.6s break on Encounter Clock).'
  },
  heel_hook: {
    key: 'heel_hook',
    label: 'Inside Heel Hook / Kneebar (Leg Break) [BJJ]',
    requiredStyles: ['bjj'],
    minSkill: 5,
    durationSec: 1.4,
    exertion: 1.40,
    desc: 'Violent lower-limb torsion attacking the knee — disables legs & locks Prone.'
  },
  disarm: {
    key: 'disarm',
    label: 'Strip / Disarm Weapon',
    durationSec: 1.2,
    exertion: 1.2,
    desc: 'Wrench weapon from target hand (major bonus if weapon arm is already pinned).'
  },
  hilt_pommel_strike: {
    key: 'hilt_pommel_strike',
    label: 'Hilt / Pommel / Butt Strike (Knaufschlag / Tsuka-ate)',
    durationSec: 0.65,
    exertion: 0.95,
    desc: 'Drive pommel, tsuka hilt, or weapon butt into face/visor inside clinch (works with long weapons).'
  },
  weapon_hook_throw: {
    key: 'weapon_hook_throw',
    label: 'Weapon-Lever Hook / Trip (Crossguard / Haft Throw)',
    durationSec: 1.2,
    exertion: 1.45,
    desc: 'Hook neck or leg with crossguard, haft, or half-sword shaft to dump target Prone (+14% in Choked/Half-Sword grip).'
  },
  weapon_lever_lock: {
    key: 'weapon_lever_lock',
    label: 'Weapon-Lever Arm Lock (Schwerthebel)',
    durationSec: 1.35,
    exertion: 1.30,
    desc: 'Trap opponent arm against your blade or shaft to lock shoulder/elbow even from Standing Tie-Up (+12% in Choked grip).'
  },
  backup_dagger_gap: {
    key: 'backup_dagger_gap',
    label: 'Armor-Gap Dagger / Tanto Finish (Rondel / Yoroi-doshi)',
    durationSec: 0.95,
    exertion: 1.0,
    desc: 'From Dominant Clinch or Ground Control, drive a backup dagger/tanto or half-sword point straight into visor, throat, or armpit armor gaps.'
  },
  break_free: {
    key: 'break_free',
    label: 'Break Free & Create Space',
    durationSec: 1.0,
    exertion: 1.25,
    desc: 'Shove off, clear grips, and step back ~1.1 m to standing range.'
  }
};

export function normalizeClinchesList(rawList, combatants = []) {
  if (!Array.isArray(rawList)) return [];
  const validIds = new Set((combatants || []).map((c) => c.id));
  const out = [];
  rawList.forEach((cl) => {
    if (!cl || typeof cl !== 'object') return;
    const ctrl = validIds.has(cl.controllerId) ? cl.controllerId : null;
    const tgt = validIds.has(cl.targetId) ? cl.targetId : null;
    if (!ctrl || !tgt || ctrl === tgt) return;
    const assists = Array.isArray(cl.assistIds)
      ? [...new Set(cl.assistIds.filter((id) => validIds.has(id) && id !== ctrl && id !== tgt))]
      : [];
    const posKey = GRAPPLE_POSITIONS[cl.position] ? cl.position : 'standing_tieup';
    const wpnKey = GRAPPLE_WEAPON_STATES[cl.weaponControl] ? cl.weaponControl : 'free';
    const hold = cl.activeHold && typeof cl.activeHold === 'object' && cl.activeHold.kind
      ? {
          kind: cl.activeHold.kind === 'joint_lock' ? 'joint_lock' : 'blood_choke',
          holderId: validIds.has(cl.activeHold.holderId) ? cl.activeHold.holderId : ctrl,
          victimId: validIds.has(cl.activeHold.victimId) ? cl.activeHold.victimId : tgt,
          elapsedSec: Math.max(0, Number(cl.activeHold.elapsedSec) || 0),
          thresholdSec: Math.max(3, Number(cl.activeHold.thresholdSec) || 8.5),
          resolved: Boolean(cl.activeHold.resolved)
        }
      : null;
    out.push({
      id: String(cl.id || ('clinch_' + ctrl + '_' + tgt)),
      controllerId: ctrl,
      targetId: tgt,
      assistIds: assists,
      position: posKey,
      weaponControl: wpnKey,
      pinnedCombatantId: validIds.has(cl.pinnedCombatantId) ? cl.pinnedCombatantId : (wpnKey === 'pinned' ? tgt : null),
      activeHold: hold,
      createdAtSec: Number.isFinite(Number(cl.createdAtSec)) ? Number(cl.createdAtSec) : 0
    });
  });
  return out;
}

export function findCombatantClinch(clinches, charId) {
  if (!Array.isArray(clinches) || !charId) return null;
  return clinches.find((cl) =>
    cl.controllerId === charId ||
    cl.targetId === charId ||
    (Array.isArray(cl.assistIds) && cl.assistIds.includes(charId))
  ) || null;
}

export function areCombatantsClinchedTogether(clinches, idA, idB) {
  if (!idA || !idB || idA === idB) return null;
  const cl = findCombatantClinch(clinches, idA);
  if (!cl) return null;
  const inCl = cl.controllerId === idB || cl.targetId === idB || (cl.assistIds || []).includes(idB);
  return inCl ? cl : null;
}

export function createClinchBetween({ db, controllerId, targetId, position = 'standing_tieup' }) {
  if (!db?.map) return null;
  if (!Array.isArray(db.map.meleeClinches)) db.map.meleeClinches = [];
  const existing = areCombatantsClinchedTogether(db.map.meleeClinches, controllerId, targetId);
  if (existing) return existing;

  // If target is already clinched with someone else, join as a 2v1 assist!
  const targetClinch = findCombatantClinch(db.map.meleeClinches, targetId);
  if (targetClinch && !findCombatantClinch(db.map.meleeClinches, controllerId)) {
    if (!Array.isArray(targetClinch.assistIds)) targetClinch.assistIds = [];
    if (!targetClinch.assistIds.includes(controllerId)) {
      targetClinch.assistIds.push(controllerId);
    }
    return targetClinch;
  }

  const clinch = {
    id: 'clinch_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
    controllerId,
    targetId,
    assistIds: [],
    position: GRAPPLE_POSITIONS[position] ? position : 'standing_tieup',
    weaponControl: 'contested',
    pinnedCombatantId: null,
    activeHold: null,
    createdAtSec: db.clock || 0
  };
  db.map.meleeClinches.push(clinch);

  // Pull tokens cleanly into clinch spacing (~0.55 m)
  const cA = db.combatants.find((c) => c.id === controllerId);
  const cB = db.combatants.find((c) => c.id === targetId);
  if (cA?.pos && cB?.pos) {
    const dx = cB.pos.xM - cA.pos.xM;
    const dy = cB.pos.yM - cA.pos.yM;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.65) {
      const ux = dx / dist;
      const uy = dy / dist;
      cA.pos.xM = Math.round((cB.pos.xM - ux * 0.55) * 100) / 100;
      cA.pos.yM = Math.round((cB.pos.yM - uy * 0.55) * 100) / 100;
    }
    const azDeg = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
    cA.pos.facingDeg = Math.round(azDeg);
    cB.pos.facingDeg = Math.round((azDeg + 180) % 360);
  }
  syncClinchPostures(clinch, db.combatants);
  return clinch;
}

export function dissolveClinch(db, clinchId) {
  if (!db?.map || !Array.isArray(db.map.meleeClinches)) return;
  db.map.meleeClinches = db.map.meleeClinches.filter((c) => c.id !== clinchId);
}

export function syncClinchPostures(clinch, combatants = []) {
  if (!clinch) return;
  const posSpec = GRAPPLE_POSITIONS[clinch.position] || GRAPPLE_POSITIONS.standing_tieup;
  if (!posSpec.grounded) return;
  const ctrl = combatants.find((c) => c.id === clinch.controllerId);
  const tgt = combatants.find((c) => c.id === clinch.targetId);
  if (tgt) tgt.posture = 'Prone';
  if (ctrl && clinch.position !== 'ground_mount') {
    ctrl.posture = 'Prone';
  } else if (ctrl && clinch.position === 'ground_mount') {
    ctrl.posture = 'Crouched';
  }
}

/**
 * Compute biomechanical grappling score from Strength, Mass, Melee/Grappling Skill,
 * Agility, arm/leg disabilities, fatigue, and 2v1 assist leverage.
 */
export function computeGrapplePower(char, { isAssistedCount = 0 } = {}) {
  if (!char) return 10;
  const str = clamp(Number.isFinite(char.strength) ? char.strength : 5, 1, 10);
  const agi = clamp(Number.isFinite(char.agility) ? char.agility : 5, 1, 10);
  const skill = clamp(Number.isFinite(char.meleeSkill) ? char.meleeSkill : (char.skill ?? 5), 1, 10);
  const massKg = clamp(Number.isFinite(char.massKg) ? char.massKg : 78, 12, 450);
  const sp = getSpeciesSpec(char);
  const lost = getLostLimbStats(char);
  const med = char.medical || {};

  // Mass leverage scales roughly with sqrt(mass / 78) so heavier bodies matter without breaking skill
  const massFactor = Math.sqrt(massKg / 78);
  const styleMult = getCombatantStyleModifiers(char).grapplePowerMult || 1.0;
  const gripMult = (MELEE_GRIP_MODES[char?.meleeState?.gripMode || 'standard']?.grapplePowerMult) || 1.0;
  const guardMult = char?.meleeState?.guard === 'coiled_guard' ? 1.06 : 1.0;
  let score = (str * 4.4 + skill * 5.0 + agi * 1.6) * (0.72 + 0.28 * massFactor) * styleMult * gripMult * guardMult;

  if (med.consciousness && med.consciousness !== 'conscious') score *= 0.15;
  if (med.armsDisabled || (!sp.isAnimal && lost.lostArms.length >= 1)) score *= 0.58;
  if (!sp.isAnimal && lost.lostArms.length >= 2) score *= 0.35;
  if (med.legsDisabled || med.paralyzed || (!sp.isAnimal && lost.lostLegs.length >= 1)) score *= 0.72;

  const painPen = clamp((med.painLoad || 0) * 0.004, 0, 0.30);
  const aeroFat = clamp((med.fatigue?.aerobicFatiguePct || 0) * 0.0028, 0, 0.28);
  const anaLow = (med.fatigue?.anaerobicReservePct ?? 100) < 25 ? 0.16 : 0;
  score *= (1 - painPen - aeroFat - anaLow);

  // 2v1 / 3v1 helper adds realistic leverage (~+42% first helper, +20% second — crowding limits diminishing returns)
  if (isAssistedCount >= 1) score *= (1 + 0.42 + Math.min(2, isAssistedCount - 1) * 0.20);
  return Math.round(score * 10) / 10;
}

export function evaluateGrappleAction({ clinch, actor, opponent, actionKey = 'advance_pos', db = null }) {
  const actSpec = GRAPPLE_ACTIONS[actionKey] || GRAPPLE_ACTIONS.advance_pos;
  const posSpec = GRAPPLE_POSITIONS[clinch?.position] || GRAPPLE_POSITIONS.standing_tieup;
  const isController = clinch?.controllerId === actor?.id;
  const isAssist = Array.isArray(clinch?.assistIds) && clinch.assistIds.includes(actor?.id);
  const actorHasControl = isController || isAssist;
  const assistCount = actorHasControl ? (clinch?.assistIds?.length || 0) : 0;
  const oppAssistCount = !actorHasControl ? (clinch?.assistIds?.length || 0) : 0;
  const actorStyles = getCombatantStyleModifiers(actor);
  const actorSkill = Number.isFinite(actor?.meleeSkill) ? actor.meleeSkill : (actor?.skill ?? 5);

  if (Array.isArray(actSpec.requiredStyles) && actSpec.requiredStyles.length > 0) {
    const owned = new Set(normalizeMartialArtsList(actor?.martialArts));
    if (!actSpec.requiredStyles.some((st) => owned.has(st))) {
      return { allowed: false, reason: `Requires Style: ${actSpec.label.split('[').pop().replace(']', '')}`, successPct: 0, action: actSpec };
    }
  }
  if ((actSpec.minSkill || 1) > actorSkill) {
    return { allowed: false, reason: `Requires Melee Skill ${actSpec.minSkill}+`, successPct: 0, action: actSpec };
  }

  // Action gating checks
  const actorWpn = (db?.meleeWeapons || []).find((w) => w.id === actor?.meleeWeaponId) || null;
  const actorHasWeapon = Boolean(actorWpn && actorWpn.id !== 'mwpn_unarmed' && actorWpn.category !== 'unarmed');
  const actorGrip = actor?.meleeState?.gripMode || 'standard';
  const isLongLeverageWpn = Boolean(actorHasWeapon && ['blade_long', 'spear_polearm', 'axe_chopper', 'blunt_2h'].includes(actorWpn.category));

  if ((actionKey === 'takedown' || actionKey === 'double_leg' || actionKey === 'hip_throw' || actionKey === 'weapon_hook_throw') && posSpec.grounded) {
    return { allowed: false, reason: 'Already on the ground — use Advance Position, Strike, or Submission.', successPct: 0, action: actSpec };
  }
  if (actionKey === 'hilt_pommel_strike') {
    if (!actorHasWeapon) return { allowed: false, reason: 'Requires an equipped weapon (sword hilt, polearm butt, etc.).', successPct: 0, action: actSpec };
    if (clinch?.weaponControl === 'pinned' && clinch.pinnedCombatantId === actor?.id) {
      return { allowed: false, reason: 'Weapon arm is PINNED (2-on-1) — free weapon arm first.', successPct: 0, action: actSpec };
    }
  }
  if (actionKey === 'weapon_hook_throw' || actionKey === 'weapon_lever_lock') {
    if (!isLongLeverageWpn) return { allowed: false, reason: 'Requires a Longsword, Katana, Polearm, or 2H Weapon for shaft/crossguard leverage.', successPct: 0, action: actSpec };
    if (clinch?.weaponControl === 'pinned' && clinch.pinnedCombatantId === actor?.id) {
      return { allowed: false, reason: 'Weapon arm is PINNED (2-on-1) — free weapon arm first.', successPct: 0, action: actSpec };
    }
  }
  if (actionKey === 'backup_dagger_gap') {
    const oppDown = opponent?.posture === 'Prone' || posSpec.grounded;
    if (!actorHasControl || (posSpec.tier < 1 && !oppDown)) {
      return { allowed: false, reason: 'Armor-Gap Dagger Finish requires Dominant Clinch, Ground Control, or a Prone target.', successPct: 0, action: actSpec };
    }
  }
  if (actionKey === 'blood_choke' && (!actorHasControl || !posSpec.chokeAllowed)) {
    return { allowed: false, reason: 'Blood Choke requires Back Clinch, Side Control, Mount, or Back Control.', successPct: 0, action: actSpec };
  }
  if (actionKey === 'guillotine' && posSpec.key === 'ground_back') {
    return { allowed: false, reason: 'Cannot lock front Guillotine from Back Control (use Blood Choke).', successPct: 0, action: actSpec };
  }
  if ((actionKey === 'joint_lock' || actionKey === 'armbar_kimura') && (!actorHasControl || !posSpec.lockAllowed)) {
    return { allowed: false, reason: 'Arm Joint Lock requires Dominant Clinch or Ground control.', successPct: 0, action: actSpec };
  }
  if (actionKey === 'heel_hook' && !posSpec.grounded) {
    return { allowed: false, reason: 'Heel Hook / Kneebar requires grounded fight (Guard, Side, Mount, or Back).', successPct: 0, action: actSpec };
  }
  if (actionKey === 'disarm' && (!opponent?.meleeWeaponId || opponent.meleeWeaponId === 'mwpn_unarmed')) {
    return { allowed: false, reason: 'Opponent is unarmed (no weapon to disarm).', successPct: 0, action: actSpec };
  }
  if (actionKey === 'clinch_strike' || actionKey === 'thai_plum_knee') {
    const wpn = (db?.meleeWeapons || []).find((w) => w.id === actor?.meleeWeaponId) || null;
    if (actionKey === 'clinch_strike' && clinch?.weaponControl === 'pinned' && clinch.pinnedCombatantId === actor?.id && wpn && wpn.id !== 'mwpn_unarmed') {
      return { allowed: false, reason: 'Weapon arm is PINNED (2-on-1) — free weapon arm or use knee/headbutt (unarmed).', successPct: 0, action: actSpec };
    }
    if (actionKey === 'clinch_strike' && wpn && wpn.id !== 'mwpn_unarmed' && (wpn.reachMinM || 0) > 0.65) {
      return { allowed: false, reason: `${wpn.name} is too long inside clinch — drop/switch to short blade or knee/elbow.`, successPct: 0, action: actSpec };
    }
  }

  const pActor = computeGrapplePower(actor, { isAssistedCount: assistCount });
  const pOpp = computeGrapplePower(opponent, { isAssistedCount: oppAssistCount });
  const ratioDiff = (pActor - pOpp) / Math.max(20, (pActor + pOpp) * 0.5);

  let posMod = actorHasControl ? posSpec.ctrlBonusPct : -posSpec.ctrlBonusPct;
  if (actionKey === 'advance_pos' && !actorHasControl && posSpec.grounded) {
    posMod += actorStyles.groundSweepBonusPct || 0;
  }
  if (actionKey === 'disarm') {
    const oppDisarmRes = MELEE_GRIP_MODES[opponent?.meleeState?.gripMode || 'standard']?.disarmResistPct || 0;
    posMod += ((clinch?.weaponControl === 'pinned' && clinch.pinnedCombatantId === opponent?.id) ? 24 : -10) + (actorStyles.disarmBonusPct || 0) - oppDisarmRes;
  } else if (actionKey === 'takedown' || actionKey === 'double_leg' || actionKey === 'hip_throw' || actionKey === 'weapon_hook_throw') {
    const hookGripBonus = actionKey === 'weapon_hook_throw' && actorGrip === 'choked_grip' ? 14 : (actionKey === 'weapon_hook_throw' ? 4 : 0);
    posMod += (actorHasControl ? 6 : -8) + (actionKey === 'double_leg' ? 12 : 0) + hookGripBonus;
  } else if (actionKey === 'weapon_lever_lock') {
    posMod += (actorGrip === 'choked_grip' ? 12 : 0) + (actorStyles.bindBonusPct || 0) * 0.5;
  } else if (actionKey === 'hilt_pommel_strike') {
    posMod += (actorHasControl ? posSpec.strikeBonusPct : -8) + (actorGrip === 'choked_grip' || actorGrip === 'reversed_grip' ? 10 : 4);
  } else if (actionKey === 'backup_dagger_gap') {
    posMod += (posSpec.grounded ? 14 : 6) + (actorGrip === 'choked_grip' ? 8 : 0);
  } else if (actionKey === 'blood_choke' || actionKey === 'joint_lock' || actionKey === 'guillotine') {
    posMod -= 6;
  } else if (actionKey === 'armbar_kimura' || actionKey === 'heel_hook') {
    posMod += 4;
  } else if (actionKey === 'break_free') {
    posMod += posSpec.grounded ? -10 : 8;
  } else if (actionKey === 'clinch_strike' || actionKey === 'thai_plum_knee') {
    posMod += (actorHasControl ? posSpec.strikeBonusPct : -12) + (actorStyles.clinchStrikeBonusPct || 0) + (actionKey === 'thai_plum_knee' ? 10 : 0);
  }

  const rawPct = 50 + ratioDiff * 48 + posMod;
  const successPct = Math.round(clamp(rawPct, 6, 94));
  const critPct = Math.max(4, Math.round(successPct * 0.35));

  return {
    allowed: true,
    reason: '',
    action: actSpec,
    successPct,
    critPct,
    actorPower: pActor,
    oppPower: pOpp,
    actorHasControl
  };
}

function nextAdvancingPosition(curKey, isController) {
  if (!isController) {
    // Reversal / sweep ladder for the defending grappler
    const revMap = {
      ground_back: 'ground_side',
      ground_mount: 'ground_guard',
      ground_side: 'ground_guard',
      ground_guard: 'standing_tieup',
      standing_back: 'standing_tieup',
      standing_dom: 'standing_tieup',
      standing_tieup: 'standing_dom'
    };
    return revMap[curKey] || 'standing_tieup';
  }
  const advMap = {
    standing_tieup: 'standing_dom',
    standing_dom: 'standing_back',
    standing_back: 'ground_back',
    ground_guard: 'ground_side',
    ground_side: 'ground_mount',
    ground_mount: 'ground_back',
    ground_back: 'ground_back'
  };
  return advMap[curKey] || 'standing_dom';
}

export function resolveGrappleAction({
  db,
  clinch,
  actor,
  opponent,
  actionKey = 'advance_pos',
  d100Roll = null,
  rng = Math.random
}) {
  const evalRes = evaluateGrappleAction({ clinch, actor, opponent, actionKey, db });
  if (!evalRes.allowed) {
    return { allowed: false, summary: evalRes.reason, evalRes, clinch };
  }

  const rollAuto = !(Number.isFinite(d100Roll) && d100Roll >= 1 && d100Roll <= 100);
  const roll = rollAuto ? (Math.floor(rng() * 100) + 1) : Math.round(d100Roll);
  const success = roll <= evalRes.successPct;
  const decisive = roll <= evalRes.critPct;

  // Grappling drains anaerobic reserve rapidly for both fighters!
  const exertScale = evalRes.action.exertion || 1.0;
  applyCombatantExertion(actor, { kind: 'melee_strike', weaponMassKg: 1.4 * exertScale, grip: '2h', telegraph: 0.65 }, db);
  applyCombatantExertion(opponent, { kind: 'melee_defend', defenseMode: 'dodge' }, db);
  triggerCombatantAdrenaline(actor, 10, 88);
  triggerCombatantAdrenaline(opponent, 12, 90);

  let summary = '';
  let traumaTargetId = null;
  let traumaSpec = null;
  let dissolved = false;

  if (actionKey === 'control_weapon') {
    if (success) {
      if (clinch.weaponControl === 'pinned' && clinch.pinnedCombatantId === actor.id) {
        clinch.weaponControl = 'contested';
        clinch.pinnedCombatantId = null;
        summary = `${actor.name} wrenched weapon arm FREE to Contested (d100 ${roll} <= ${evalRes.successPct}%).`;
      } else {
        clinch.weaponControl = 'pinned';
        clinch.pinnedCombatantId = opponent.id;
        summary = `${actor.name} locked 2-on-1 WEAPON PIN on ${opponent.name}'s arm (d100 ${roll} <= ${evalRes.successPct}%) — weapon neutralized!`;
      }
    } else {
      clinch.weaponControl = 'contested';
      summary = `Hand-fighting stalemate — ${opponent.name} kept weapon arm from being pinned (d100 ${roll} > ${evalRes.successPct}%).`;
    }
  } else if (actionKey === 'advance_pos') {
    if (success) {
      const nextPos = nextAdvancingPosition(clinch.position, evalRes.actorHasControl);
      clinch.position = nextPos;
      if (!evalRes.actorHasControl && (nextPos === 'standing_tieup' || nextPos === 'standing_dom' || decisive)) {
        // Reversal flips controller!
        const prevCtrl = clinch.controllerId;
        clinch.controllerId = actor.id;
        clinch.targetId = prevCtrl;
        clinch.activeHold = null;
      }
      syncClinchPostures(clinch, db.combatants);
      summary = `${actor.name} ${evalRes.actorHasControl ? 'advanced' : 'swept/reversed'} to ${GRAPPLE_POSITIONS[clinch.position].label} (d100 ${roll} <= ${evalRes.successPct}%).`;
    } else {
      summary = `${opponent.name} blocked the transition — remains ${GRAPPLE_POSITIONS[clinch.position].label} (d100 ${roll} > ${evalRes.successPct}%).`;
    }
  } else if (actionKey === 'takedown' || actionKey === 'double_leg' || actionKey === 'hip_throw' || actionKey === 'weapon_hook_throw') {
    if (success) {
      clinch.controllerId = actor.id;
      clinch.targetId = opponent.id;
      clinch.position = ((actionKey === 'hip_throw' || actionKey === 'weapon_hook_throw') && decisive) ? 'ground_mount'
        : (actionKey === 'hip_throw' || actionKey === 'weapon_hook_throw') ? 'ground_side'
        : decisive ? 'ground_mount' : (clinch.position === 'standing_back' ? 'ground_back' : 'ground_side');
      clinch.activeHold = null;
      syncClinchPostures(clinch, db.combatants);
      const oppUkemi = getCombatantStyleModifiers(opponent).breakfallMult ?? 1.0;
      const throwMult = actionKey === 'hip_throw' ? 1.65 : actionKey === 'weapon_hook_throw' ? 1.25 : 1.0;
      const slamEnergyJ = Math.round((actor.massKg || 80) * 0.45 * (decisive ? 2.6 : 1.7) * throwMult * oppUkemi);
      const concAdd = Math.round((decisive ? 24 : 12) * throwMult * oppUkemi);
      const painAdd = Math.round((decisive ? 22 : 12) * throwMult * oppUkemi);
      traumaTargetId = opponent.id;
      traumaSpec = {
        label: actionKey === 'hip_throw' ? 'Judo Hip Throw Slam (Ground Impact)' : actionKey === 'weapon_hook_throw' ? 'Weapon-Lever Hook / Crossguard Trip Slam' : (decisive ? 'Heavy Takedown Slam (Ground Impact)' : 'Takedown Dump (Ground Impact)'),
        hitZone: 'Thorax / Back (Ground Slam)',
        incapPct: Math.round((decisive ? 34 : 14) * throwMult * oppUkemi),
        unconsciousPct: Math.round((decisive ? 14 : 4) * throwMult * oppUkemi),
        incapCategory: decisive ? 'cns' : 'shock',
        bleedExtremityMlSec: 0,
        bleedPackableMlSec: 0,
        bleedInternalMlSec: 0,
        pneumoAdd: 0,
        cardiacAdd: 0,
        concussionAdd: concAdd,
        painAdd,
        paralyzed: false,
        legsDisabled: false,
        armsDisabled: false,
        lethalCns: false,
        flags: ['Ground Slam (~' + slamEnergyJ + ' J)', 'Knocked Prone', ...(oppUkemi < 1 ? ['Ukemi Breakfall (-50%)'] : [])]
      };
      summary = `${actor.name} ${actionKey === 'hip_throw' ? 'HIP-THREW' : actionKey === 'weapon_hook_throw' ? 'HOOK-TRIPPED' : actionKey === 'double_leg' ? 'DOUBLE-LEG DROPPED' : 'SLAMMED'} ${opponent.name} into ${GRAPPLE_POSITIONS[clinch.position].label} (d100 ${roll} <= ${evalRes.successPct}%) — target Prone!`;
    } else {
      summary = `${opponent.name} sprawled and stuffed the takedown (d100 ${roll} > ${evalRes.successPct}%).`;
    }
  } else if (actionKey === 'hilt_pommel_strike') {
    if (success) {
      const wpn = (db?.meleeWeapons || []).find((w) => w.id === actor?.meleeWeaponId) || null;
      const str = clamp(Number.isFinite(actor.strength) ? actor.strength : 5, 1, 10);
      const wMass = clamp(wpn?.massKg || 1.2, 0.4, 3.5);
      const energyJ = Math.round((68 + wMass * 22) * (0.65 + 0.08 * str) * (decisive ? 1.35 : 1.0));
      traumaTargetId = opponent.id;
      traumaSpec = {
        label: `Hilt / Pommel Strike (${wpn?.name || 'Weapon'})`,
        hitZone: 'Head / Face (Pommel / Tsuka-ate)',
        incapPct: decisive ? 56 : 28,
        unconsciousPct: decisive ? 34 : 14,
        knockdownPct: decisive ? 52 : 26,
        incapCategory: 'cns',
        bleedExtremityMlSec: 0,
        bleedPackableMlSec: 0.4,
        bleedInternalMlSec: 0,
        pneumoAdd: 0,
        cardiacAdd: 0,
        concussionAdd: decisive ? 44 : 22,
        painAdd: decisive ? 36 : 20,
        paralyzed: false,
        legsDisabled: false,
        armsDisabled: false,
        lethalCns: false,
        flags: [`Pommel / Hilt Impact (~${energyJ} J)`, 'Visor / Face Shock']
      };
      summary = `${actor.name} drove a ${decisive ? 'CRUSHING ' : ''}POMMEL / HILT STRIKE into ${opponent.name}'s face/visor (d100 ${roll} <= ${evalRes.successPct}%)!`;
    } else {
      summary = `${opponent.name} framed off ${actor.name}'s hilt/pommel strike (d100 ${roll} > ${evalRes.successPct}%).`;
    }
  } else if (actionKey === 'weapon_lever_lock') {
    if (success) {
      const subMult = getCombatantStyleModifiers(actor).subClockMult || 1.0;
      if (decisive) {
        if (opponent.meleeWeaponId && opponent.meleeWeaponId !== 'mwpn_unarmed') {
          opponent.meleeWeaponId = 'mwpn_unarmed';
        }
        clinch.weaponControl = 'free';
        clinch.pinnedCombatantId = null;
        traumaTargetId = opponent.id;
        traumaSpec = {
          label: 'Weapon-Lever Arm Lock (Schwerthebel Wrench)',
          hitZone: 'Arms / Shoulder Joint',
          incapPct: 64,
          unconsciousPct: 6,
          incapCategory: 'arm_fracture',
          bleedExtremityMlSec: 0,
          bleedPackableMlSec: 0,
          bleedInternalMlSec: 0,
          pneumoAdd: 0,
          cardiacAdd: 0,
          concussionAdd: 0,
          painAdd: 46,
          paralyzed: false,
          legsDisabled: false,
          armsDisabled: true,
          lethalCns: false,
          flags: ['Schwerthebel Arm Wrench — Disarmed & Arm Disabled']
        };
        summary = `${actor.name} WRENCHED A WEAPON-LEVER LOCK (Schwerthebel) on ${opponent.name} (d100 ${roll} <= ${evalRes.critPct}% Crit) — disarmed & arm disabled!`;
      } else {
        const thresh = Math.round(4.2 * subMult * 10) / 10;
        clinch.weaponControl = 'pinned';
        clinch.pinnedCombatantId = opponent.id;
        clinch.activeHold = {
          kind: 'joint_lock',
          subLabel: 'Weapon-Lever Arm Lock (Schwerthebel)',
          holderId: actor.id,
          victimId: opponent.id,
          elapsedSec: 1.0,
          thresholdSec: thresh,
          resolved: false
        };
        summary = `${actor.name} trapped ${opponent.name}'s arm in a WEAPON-LEVER LOCK (d100 ${roll} <= ${evalRes.successPct}%) — weapon pinned & break in ~${Math.max(0.5, thresh - 1.0).toFixed(1)}s!`;
      }
    } else {
      summary = `${opponent.name} slipped clear of the blade/shaft lever (d100 ${roll} > ${evalRes.successPct}%).`;
    }
  } else if (actionKey === 'backup_dagger_gap') {
    if (success) {
      const str = clamp(Number.isFinite(actor.strength) ? actor.strength : 5, 1, 10);
      const energyJ = Math.round(64 * (0.70 + 0.08 * str) * (decisive ? 1.35 : 1.0));
      traumaTargetId = opponent.id;
      traumaSpec = {
        label: 'Armor-Gap Dagger / Tanto Thrust (Rondel / Yoroi-doshi)',
        hitZone: decisive ? 'Neck / Visor Slit (Armor Gap)' : 'Axilla / Groin Gusset (Armor Gap)',
        incapPct: decisive ? 86 : 62,
        unconsciousPct: decisive ? 42 : 18,
        incapCategory: decisive ? 'cns' : 'shock',
        bleedExtremityMlSec: 0,
        bleedPackableMlSec: decisive ? 8.5 : 5.0,
        bleedInternalMlSec: decisive ? 11.0 : 6.2,
        pneumoAdd: decisive ? 12 : 4,
        cardiacAdd: 0,
        concussionAdd: 0,
        painAdd: decisive ? 56 : 38,
        paralyzed: false,
        legsDisabled: false,
        armsDisabled: false,
        lethalCns: false,
        flags: [`Armor Gap Bypass (~${energyJ} J)`, 'Deep Arterial / Visor Penetration']
      };
      summary = `${actor.name} drove a ${decisive ? 'LETHAL ' : ''}DAGGER / TANTO INTO AN ARMOR GAP on ${opponent.name} (d100 ${roll} <= ${evalRes.successPct}%) — bypassed rigid plate!`;
    } else {
      summary = `${opponent.name} deflected the dagger away from armor gaps (d100 ${roll} > ${evalRes.successPct}%).`;
    }
  } else if (actionKey === 'blood_choke' || actionKey === 'guillotine') {
    if (success) {
      const subMult = getCombatantStyleModifiers(actor).subClockMult || 1.0;
      const baseThresh = actionKey === 'guillotine' ? (decisive ? 5.5 : 7.0) : (decisive ? 7.0 : 9.0);
      const thresh = Math.round(baseThresh * subMult * 10) / 10;
      clinch.activeHold = {
        kind: 'blood_choke',
        subLabel: actionKey === 'guillotine' ? 'Guillotine Choke' : 'Blood Choke',
        holderId: actor.id,
        victimId: opponent.id,
        elapsedSec: 1.5,
        thresholdSec: thresh,
        resolved: false
      };
      summary = `${actor.name} sunk a ${actionKey === 'guillotine' ? 'GUILLOTINE CHOKE' : 'DEEP BLOOD CHOKE'} on ${opponent.name} (d100 ${roll} <= ${evalRes.successPct}%) — advance Clock ~${Math.max(0.5, thresh - 1.5).toFixed(1)}s to unconsciousness!`;
    } else {
      summary = `${opponent.name} tucked chin and hand-fought off the choke (d100 ${roll} > ${evalRes.successPct}%).`;
    }
  } else if (actionKey === 'joint_lock' || actionKey === 'armbar_kimura' || actionKey === 'heel_hook') {
    const isLeg = actionKey === 'heel_hook';
    if (success) {
      const subMult = getCombatantStyleModifiers(actor).subClockMult || 1.0;
      if (decisive) {
        clinch.activeHold = null;
        traumaTargetId = opponent.id;
        traumaSpec = {
          label: isLeg ? 'Heel Hook Knee Tear / Ligament Rupture' : 'Joint Lock Hyperextension / Arm Break',
          hitZone: isLeg ? 'Knee / Leg Joint' : 'Arms / Shoulder Joint',
          incapPct: isLeg ? 76 : 68,
          unconsciousPct: 8,
          incapCategory: isLeg ? 'leg_fracture' : 'arm_fracture',
          bleedExtremityMlSec: 0,
          bleedPackableMlSec: 0,
          bleedInternalMlSec: 0,
          pneumoAdd: 0,
          cardiacAdd: 0,
          concussionAdd: 0,
          painAdd: isLeg ? 58 : 48,
          paralyzed: false,
          legsDisabled: isLeg,
          armsDisabled: !isLeg,
          lethalCns: false,
          flags: [isLeg ? 'Knee Torn — Leg Disabled' : 'Joint Dislocated — Arm Disabled']
        };
        summary = `${actor.name} SNAPPED ${isLeg ? 'HEEL HOOK' : 'JOINT LOCK'} on ${opponent.name} (d100 ${roll} <= ${evalRes.critPct}% Crit) — ${isLeg ? 'leg disabled!' : 'arm disabled!'}`;
      } else {
        const baseThresh = actionKey === 'armbar_kimura' ? 3.8 : 4.5;
        const thresh = Math.round(baseThresh * subMult * 10) / 10;
        clinch.activeHold = {
          kind: isLeg ? 'leg_lock' : 'joint_lock',
          subLabel: isLeg ? 'Heel Hook / Kneebar' : (actionKey === 'armbar_kimura' ? 'Armbar / Kimura' : 'Joint Lock'),
          holderId: actor.id,
          victimId: opponent.id,
          elapsedSec: 1.0,
          thresholdSec: thresh,
          resolved: false
        };
        summary = `${actor.name} isolated ${opponent.name} in a ${clinch.activeHold.subLabel.toUpperCase()} (d100 ${roll} <= ${evalRes.successPct}%) — advance Clock ~${Math.max(0.5, thresh - 1.0).toFixed(1)}s to break!`;
      }
    } else {
      summary = `${opponent.name} stacked weight and pulled ${isLeg ? 'leg' : 'arm'} clear of the lock (d100 ${roll} > ${evalRes.successPct}%).`;
    }
  } else if (actionKey === 'disarm') {
    if (success) {
      const oldWpn = (db?.meleeWeapons || []).find((w) => w.id === opponent.meleeWeaponId)?.name || 'Weapon';
      opponent.meleeWeaponId = 'mwpn_unarmed';
      clinch.weaponControl = 'free';
      clinch.pinnedCombatantId = null;
      summary = `${actor.name} DISARMED ${opponent.name} — stripped ${oldWpn} loose (d100 ${roll} <= ${evalRes.successPct}%)!`;
    } else {
      summary = `${opponent.name} retained grip on their weapon (d100 ${roll} > ${evalRes.successPct}%).`;
    }
  } else if (actionKey === 'break_free') {
    if (success) {
      dissolveClinch(db, clinch.id);
      dissolved = true;
      // Shove separation ~1.15 m
      if (actor.pos && opponent.pos) {
        const dx = actor.pos.xM - opponent.pos.xM;
        const dy = actor.pos.yM - opponent.pos.yM;
        const d = Math.hypot(dx, dy) || 0.5;
        const ux = dx / d;
        const uy = dy / d;
        actor.pos.xM = Math.round((opponent.pos.xM + ux * 1.25) * 100) / 100;
        actor.pos.yM = Math.round((opponent.pos.yM + uy * 1.25) * 100) / 100;
      }
      if (actor.posture === 'Prone') actor.posture = 'Crouched';
      summary = `${actor.name} BROKE FREE and created ~1.25 m space (d100 ${roll} <= ${evalRes.successPct}%) — back to Standing Exchange!`;
    } else {
      summary = `${opponent.name} kept hooks/grips tight — ${actor.name} could not escape (d100 ${roll} > ${evalRes.successPct}%).`;
    }
  } else if (actionKey === 'clinch_strike' || actionKey === 'thai_plum_knee') {
    if (success) {
      const isThai = actionKey === 'thai_plum_knee';
      const wpn = isThai ? null : ((db?.meleeWeapons || []).find((w) => w.id === actor?.meleeWeaponId) || null);
      const isBlade = Boolean(!isThai && wpn && wpn.id !== 'mwpn_unarmed' && (wpn.thrust?.damageType === 'pierce' || wpn.swing?.damageType === 'cut'));
      const str = clamp(Number.isFinite(actor.strength) ? actor.strength : 5, 1, 10);
      const energyJ = Math.round((isThai ? 98 : isBlade ? 55 : 75) * (0.65 + 0.08 * str) * (decisive ? 1.35 : 1.0));
      traumaTargetId = opponent.id;
      traumaSpec = {
        label: isThai ? 'Thai Plum Collar Knee / Point Elbow' : (isBlade ? `Clinch ${wpn.name} Stab` : 'Clinch Knee / Elbow Strike'),
        hitZone: isBlade ? 'Abdomen / Thorax (Clinch Stab)' : 'Head / Ribs (Clinch Blow)',
        incapPct: isBlade ? (decisive ? 58 : 34) : isThai ? (decisive ? 56 : 30) : (decisive ? 44 : 20),
        unconsciousPct: isBlade ? (decisive ? 16 : 6) : isThai ? (decisive ? 34 : 14) : (decisive ? 24 : 8),
        incapCategory: isBlade ? 'shock' : 'cns',
        bleedExtremityMlSec: 0,
        bleedPackableMlSec: isBlade ? (decisive ? 4.5 : 2.2) : (isThai ? 0.6 : 0),
        bleedInternalMlSec: isBlade ? (decisive ? 6.0 : 2.5) : 0,
        pneumoAdd: 0,
        cardiacAdd: 0,
        concussionAdd: isBlade ? 0 : (isThai ? (decisive ? 42 : 20) : (decisive ? 32 : 14)),
        painAdd: isBlade ? (decisive ? 38 : 24) : (isThai ? (decisive ? 38 : 22) : (decisive ? 30 : 16)),
        paralyzed: false,
        legsDisabled: false,
        armsDisabled: false,
        lethalCns: false,
        flags: [isBlade ? `Short-Range Blade (~${energyJ} J)` : isThai ? `Muay Thai Plum (~${energyJ} J)` : `Clinch Knee/Elbow (~${energyJ} J)`]
      };
      summary = `${actor.name} landed ${isThai ? 'DEVASTATING THAI PLUM KNEE/ELBOW' : isBlade ? wpn.name + ' clinch stab' : 'heavy knee/elbow'} on ${opponent.name} (d100 ${roll} <= ${evalRes.successPct}%)!`;
    } else {
      summary = `${opponent.name} smothered ${actor.name}'s clinch strike (d100 ${roll} > ${evalRes.successPct}%).`;
    }
  }

  return {
    allowed: true,
    roll,
    rollAuto,
    success,
    decisive,
    summary,
    traumaTargetId,
    traumaSpec,
    dissolved,
    evalRes,
    clinch: dissolved ? null : clinch
  };
}

/**
 * Step active blood chokes, joint locks, and anaerobic drain on the Encounter Clock.
 */
export function stepActiveClinches(db, dtSec) {
  if (!db?.map || !Array.isArray(db.map.meleeClinches) || dtSec <= 0) return false;
  let changed = false;
  const keep = [];

  for (const cl of db.map.meleeClinches) {
    const ctrl = db.combatants.find((c) => c.id === cl.controllerId);
    const tgt = db.combatants.find((c) => c.id === cl.targetId);
    if (!ctrl || !tgt) continue;
    const ctrlAlive = ctrl.medical?.consciousness === 'conscious';
    const tgtDead = tgt.medical?.consciousness === 'dead';
    if (!ctrlAlive || tgtDead) {
      changed = true;
      continue;
    }

    // Break clinch automatically if fighters were dragged apart > 1.8 m on the map
    if (ctrl.pos && tgt.pos && Math.hypot(ctrl.pos.xM - tgt.pos.xM, ctrl.pos.yM - tgt.pos.yM) > 1.8) {
      changed = true;
      continue;
    }

    // Continuous isometric anaerobic fatigue drain while locked in a clinch
    const hold = cl.activeHold;
    if (hold && !hold.resolved) {
      hold.elapsedSec = Math.round((hold.elapsedSec + dtSec) * 100) / 100;
      changed = true;
      const victim = db.combatants.find((c) => c.id === hold.victimId);
      if (victim && hold.elapsedSec >= hold.thresholdSec) {
        hold.resolved = true;
        const med = normalizeMedicalState(victim.medical, victim);
        victim.medical = med;
        if (hold.kind === 'blood_choke') {
          med.consciousness = 'unconscious';
          med.statusLabel = 'Unconscious (Blood Choke)';
          med.concussionLoad = clamp((med.concussionLoad || 0) + 35, 0, 100);
          med.wounds.push({
            id: 'wnd_choke_' + Date.now(),
            label: 'Carotid Blood Choke — Cerebral Hypoxia',
            hitZone: 'Neck',
            appliedAtSec: db.clock || 0,
            bleedExtremityMlSec: 0,
            bleedPackableMlSec: 0,
            bleedInternalMlSec: 0,
            pneumoAdd: 0,
            cardiacAdd: 0,
            concussionAdd: 35,
            painAdd: 12,
            flags: ['Carotid Occlusion — Strangled Unconscious']
          });
        } else if (hold.kind === 'joint_lock' || hold.kind === 'leg_lock') {
          const isLeg = hold.kind === 'leg_lock';
          applyWoundSpecToCombatant(victim, {
            label: isLeg ? 'Heel Hook Knee Tear / Ligament Rupture' : 'Joint Lock Break (Arm / Shoulder)',
            hitZone: isLeg ? 'Legs / Knee' : 'Arms',
            incapPct: isLeg ? 80 : 75,
            unconsciousPct: 6,
            incapCategory: isLeg ? 'leg_fracture' : 'arm_fracture',
            bleedExtremityMlSec: 0,
            bleedPackableMlSec: 0,
            bleedInternalMlSec: 0,
            pneumoAdd: 0,
            cardiacAdd: 0,
            concussionAdd: 0,
            painAdd: isLeg ? 58 : 52,
            paralyzed: false,
            legsDisabled: isLeg,
            armsDisabled: !isLeg,
            lethalCns: false,
            flags: [isLeg ? 'Knee Broken Under Heel Hook' : 'Joint Broken Under Lock', isLeg ? 'Leg Disabled' : 'Arm Disabled']
          }, 1, Math.random, db.clock || 0);
        }
      }
    }
    keep.push(cl);
  }

  db.map.meleeClinches = keep;
  return changed;
}
