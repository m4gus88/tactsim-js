import { BODY_ARMOR_PRESETS, HELMET_PRESETS } from '../terminal.js';
import { getSpeciesSpec, getLostLimbStats, getCombatantScale, resolveSilhouetteKey } from '../species.js';
import {
  MARTIAL_ARTS_CATALOG,
  MELEE_TECHNIQUES,
  MELEE_DEF_TECHNIQUES,
  MELEE_GUARDS,
  MELEE_GRIP_MODES,
  getAvailableGripsForWeapon,
  getStyleGuardLabel,
  getStyleGripLabel,
  evaluateTechniqueAccess,
  resolveWeaponForTechnique,
  normalizeMartialArtsList
} from '../martial-arts.js';
import { buildEffectiveCombatant, buildWoundSpecFromOutcome, getActionSpeedForItem, getActionRemainingSec } from '../medical.js';
import { evaluateMeleeVisibility } from '../visibility.js';
import { getCombatantTerrainProfile, getCombatantMotionState } from '../movement.js';
import {
  MELEE_PREP_PRESETS,
  computeMeleeProbabilities,
  evaluateMeleeTerminal
} from '../melee.js';
import {
  MELEE_LEAD_ACTIONS,
  MELEE_RESPONSES,
  MELEE_FOOTWORK_INTENTS,
  MELEE_COMMITMENT_PRESETS,
  MELEE_TARGET_REGIONS,
  analyzeMeleeSituation,
  evaluateTacticalClashOdds
} from '../melee-exchange.js';
import {
  GRAPPLE_POSITIONS,
  GRAPPLE_WEAPON_STATES,
  GRAPPLE_ACTIONS,
  findCombatantClinch,
  areCombatantsClinchedTogether,
  evaluateGrappleAction
} from '../grappling.js';
import {
  getCachedSilhouetteEvaluator,
  evaluateCachedSilhouetteHit
} from './target-svg.js';

let meleeSelectsPopulated = false;

function fillSelectMap(id, mapObj) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureMeleePanelSelects() {
  if (meleeSelectsPopulated) return;
  if (!document.getElementById('ml-lead-action')) return;
  fillSelectMap('ml-lead-action', MELEE_LEAD_ACTIONS);
  fillSelectMap('ml-technique', MELEE_TECHNIQUES);
  fillSelectMap('ml-target-region', MELEE_TARGET_REGIONS);
  fillSelectMap('ml-commitment', MELEE_COMMITMENT_PRESETS);
  fillSelectMap('ml-response-mode', MELEE_RESPONSES);
  fillSelectMap('ml-def-technique', MELEE_DEF_TECHNIQUES);
  fillSelectMap('ml-footwork', MELEE_FOOTWORK_INTENTS);
  fillSelectMap('ml-grapple-action', GRAPPLE_ACTIONS);
  meleeSelectsPopulated = true;
}

export function resolveMeleeWeaponsForCombatant(db, char) {
  const list = db?.meleeWeapons || [];
  const unarmed = list.find((w) => w.id === 'mwpn_unarmed') || list.at(0) || null;
  const weapon = list.find((w) => w.id === char?.meleeWeaponId) || unarmed;
  const shield = (db?.shields || []).find((s) => s.id === char?.shieldId) || null;
  return { weapon, shield };
}

const REGION_ZONE_PREFS = {
  torso: ['Thorax (Center Mass)', 'Thorax / Shoulders', 'Upper Thorax / Shoulders'],
  head: ['Head / Cranium'],
  neck: ['Neck', 'Head / Cranium'],
  arm: ['Arms / Weapon', 'Thorax / Shoulders', 'Upper Thorax / Shoulders'],
  hand_wrist: ['Arms / Weapon', 'Thorax / Shoulders', 'Upper Thorax / Shoulders'],
  armor_gap: ['Neck', 'Head / Cranium', 'Thorax / Shoulders', 'Thorax (Center Mass)'],
  pelvis: ['Abdomen / Pelvis', 'Pelvis / Legs', 'Upper Thorax / Shoulders'],
  leg: ['Legs', 'Legs (Crouched)', 'Pelvis / Legs', 'Abdomen / Pelvis']
};

/**
 * Resolve posture- and species-accurate (xCm, yCm) aim coordinates on the target's actual SVG silhouette
 * so strikes against Standing, Crouched, Prone, or Animal targets always aim at the real body zone.
 */
export function resolveAimCoordsOnEvaluator(evaluator, combatant, regionKey = 'torso') {
  const sp = getSpeciesSpec(combatant);
  const posture = combatant?.posture || 'Standing';
  const scale = getCombatantScale(combatant);
  const fallbackY = Math.round(((sp.defaultAimYByPosture?.[posture] ?? 33) * scale) * 10) / 10;
  if (!evaluator || !Array.isArray(evaluator.zoneEntries) || evaluator.zoneEntries.length === 0) {
    return { xCm: 0, yCm: fallbackY };
  }
  const prefs = REGION_ZONE_PREFS[regionKey] || REGION_ZONE_PREFS.torso;
  const ampSet = combatant?.medical?.amputatedLimbs?.length ? new Set(combatant.medical.amputatedLimbs) : null;
  let chosen = null;
  for (const zName of prefs) {
    chosen = evaluator.zoneEntries.find((e) => e.zone === zName && !(e.limbKey && ampSet && ampSet.has(e.limbKey)));
    if (chosen) break;
  }
  if (!chosen) {
    chosen = evaluator.zoneEntries.find((e) => !(e.limbKey && ampSet && ampSet.has(e.limbKey))) || evaluator.zoneEntries[0];
  }
  if (chosen?.shape && typeof chosen.shape.getBBox === 'function') {
    try {
      const bb = chosen.shape.getBBox();
      if (bb && bb.width > 0.5 && bb.height > 0.5) {
        const cx = (bb.x + bb.width * 0.5) * scale;
        const cy = -(bb.y + bb.height * 0.5) * scale;
        return { xCm: Math.round(cx * 10) / 10, yCm: Math.round(cy * 10) / 10 };
      }
    } catch {
      // Fallback below
    }
  }
  return { xCm: 0, yCm: fallbackY };
}

/**
 * Evaluate exact SVG silhouette anatomy & terminal tissue trauma for a resolved melee strike
 * using the offscreen cached silhouette evaluator (works even when Ballistics panel is hidden).
 */
export async function evaluateMeleeHitToTraumaCard({
  db,
  attacker,
  defender,
  weapon,
  probs,
  exchange,
  aspect = 'front',
  targetRegion = 'torso',
  defTechKey = 'standard_def',
  overrides = null
}) {
  if (!defender || !weapon || !probs || !exchange) return null;
  if (exchange.outcome !== 'clean_hit' && exchange.outcome !== 'deflected_hit' && exchange.outcome !== 'shield_blocked') {
    return null;
  }
  const ov = overrides || db?.terminalOverridesByCombatant?.[defender.id] || {};
  const { shield: equippedShield } = resolveMeleeWeaponsForCombatant(db, defender);
  const defShield = (ov.shieldId && ov.shieldId !== 'character')
    ? ((db?.shields || []).find((s) => s.id === ov.shieldId) || null)
    : equippedShield;
  const effAspect = (ov.meleeAspect && ov.meleeAspect !== 'auto') ? ov.meleeAspect : (aspect || 'front');
  const sil = resolveSilhouetteKey({
    combatant: defender,
    simMode: 'melee',
    meleeWeapons: db?.meleeWeapons || [],
    shield: defShield
  });
  const useXCm = Number.isFinite(ov.customXCm) ? ov.customXCm : exchange.impactXCm;
  const useYCm = Number.isFinite(ov.customYCm) ? ov.customYCm : exchange.impactYCm;
  let evaluator = null;
  let hit = { hitZone: 'Miss', hitLimb: null, zoneProfile: null, anatomyHits: [], impactXCm: useXCm, impactYCm: useYCm };
  try {
    evaluator = await getCachedSilhouetteEvaluator(sil.pathPrefix, effAspect);
    hit = evaluateCachedSilhouetteHit(evaluator, defender, useXCm, useYCm);
  } catch (err) {
    console.warn('Melee silhouette lookup fell back to zone profile:', err);
  }

  // If a confirmed Direct/Clean hit landed outside a tight posture silhouette (e.g. Prone/Crouched/Animal),
  // re-sample at the combatant's actual posture-scaled target region center so confirmed hits always resolve real tissue trauma.
  if (hit.hitZone === 'Miss' && exchange.outcome === 'clean_hit' && !Number.isFinite(ov.customXCm)) {
    const center = resolveAimCoordsOnEvaluator(evaluator, defender, targetRegion);
    const retry = evaluator ? evaluateCachedSilhouetteHit(evaluator, defender, center.xCm, center.yCm) : null;
    if (retry && retry.hitZone !== 'Miss') {
      hit = retry;
    } else if (evaluator?.zoneEntries?.length > 0) {
      const z0 = evaluator.zoneEntries[0];
      hit = {
        hitZone: z0.zone,
        hitLimb: z0.limbKey || null,
        zoneProfile: z0.zoneProfile,
        anatomyHits: [],
        impactXCm: center.xCm,
        impactYCm: center.yCm
      };
    } else {
      const fallbackZoneName = (REGION_ZONE_PREFS[targetRegion] && REGION_ZONE_PREFS[targetRegion][0]) || 'Thorax (Center Mass)';
      hit = {
        hitZone: fallbackZoneName,
        hitLimb: null,
        zoneProfile: { depthCm: 24.0, skinCm: 0.25, fillTissue: 'muscle' },
        anatomyHits: [],
        impactXCm: center.xCm,
        impactYCm: center.yCm
      };
    }
  }

  const effBodyArmorId = (ov.bodyArmor && ov.bodyArmor !== 'character') ? ov.bodyArmor : (defender.bodyArmor || 'none');
  const effHelmetId = (ov.helmet && ov.helmet !== 'character') ? ov.helmet : (defender.helmet || 'none');
  const terminal = evaluateMeleeTerminal({
    hitZone: hit.hitZone,
    hitLimb: hit.hitLimb || null,
    zoneProfile: hit.zoneProfile,
    anatomyHits: hit.anatomyHits || [],
    attacker,
    target: defender,
    atkWeapon: weapon,
    kinematics: probs.kinematics,
    exchange,
    bodyArmorId: effBodyArmorId,
    helmetId: effHelmetId,
    defShield,
    techniqueKey: probs.kinematics?.techniqueKey || 'standard',
    defTechKey,
    targetRegion,
    gripMode: probs.atkGrip || probs.kinematics?.gripMode || 'standard'
  });

  const organs = [...new Set((hit.anatomyHits || []).map((a) => a.organ))];
  const zoneTitle = hit.hitZone + (organs.length > 0 ? ` (${organs.join(', ')})` : '');
  const woundSpec = buildWoundSpecFromOutcome({
    hitZone: hit.hitZone,
    terminal,
    label: `${attacker?.name || 'Attacker'} ${weapon.name} (${probs.kinematics.damageType})`
  });

  return {
    id: 'ml_hit_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
    victimId: defender.id,
    victimName: defender.name,
    attackerName: attacker?.name || 'Attacker',
    weaponName: weapon.name,
    hitZone: zoneTitle,
    energyJ: Math.round((probs.kinematics.kineticEnergyJ || 0) * (exchange.energyMultiplier ?? 1)),
    penetrationCm: Number.isFinite(terminal?.penetrationCm) ? Math.round(terminal.penetrationCm * 10) / 10 : 0,
    totalDepthCm: terminal?.totalDepthCm || 0,
    damageType: probs.kinematics.damageType,
    stoppedBy: terminal?.stoppedBy || null,
    bfdMm: terminal?.armorResult?.bfdMm || 0,
    armorResult: terminal?.armorResult || null,
    shieldResult: terminal?.shieldResult || null,
    layerResults: Array.isArray(terminal?.layerResults) ? terminal.layerResults : [],
    prognosis: terminal?.prognosis || null,
    impactXCm: hit.impactXCm ?? useXCm,
    impactYCm: hit.impactYCm ?? useYCm,
    aspect: effAspect,
    incapPct: woundSpec?.incapPct ?? terminal?.prognosis?.incapacitationPct ?? 0,
    unconsciousPct: woundSpec?.unconsciousPct ?? 0,
    knockdownPct: woundSpec?.knockdownPct ?? terminal?.prognosis?.knockdownPct ?? 0,
    bleedMlSec: woundSpec?.totalBleedMlSec ?? 0,
    flags: woundSpec?.flags || terminal?.trauma?.flags || [],
    woundSpec,
    appliedText: ''
  };
}

export function populateMeleeOverrideOptions(db, targetCombatant, overrides = null) {
  const lblEl = document.getElementById('ml-override-target-label');
  const armorSel = document.getElementById('ml-override-body-armor');
  const helmSel = document.getElementById('ml-override-helmet');
  const shdSel = document.getElementById('ml-override-shield');
  const aspSel = document.getElementById('ml-override-aspect');
  const xEl = document.getElementById('ml-override-x');
  const yEl = document.getElementById('ml-override-y');
  if (!armorSel || !helmSel || !shdSel) return;

  if (lblEl) {
    lblEl.textContent = targetCombatant
      ? `Armor & Hit Overrides for: ${targetCombatant.name}`
      : 'Armor & Target Overrides';
  }
  const eqBody = targetCombatant && BODY_ARMOR_PRESETS[targetCombatant.bodyArmor]
    ? BODY_ARMOR_PRESETS[targetCombatant.bodyArmor].label
    : 'None';
  const eqHelm = targetCombatant && HELMET_PRESETS[targetCombatant.helmet]
    ? HELMET_PRESETS[targetCombatant.helmet].label
    : 'None';
  const eqShd = targetCombatant
    ? ((db?.shields || []).find((s) => s.id === targetCombatant.shieldId)?.name || 'None')
    : 'None';

  armorSel.replaceChildren(new Option(`Equipped (${eqBody})`, 'character'));
  Object.entries(BODY_ARMOR_PRESETS).forEach(([k, a]) => armorSel.add(new Option(a.label, k)));

  helmSel.replaceChildren(new Option(`Equipped (${eqHelm})`, 'character'));
  Object.entries(HELMET_PRESETS).forEach(([k, h]) => helmSel.add(new Option(h.label, k)));

  shdSel.replaceChildren(new Option(`Equipped (${eqShd})`, 'character'));
  (db?.shields || []).forEach((s) => shdSel.add(new Option(s.name, s.id)));

  const ov = overrides || {};
  if (document.activeElement !== armorSel) armorSel.value = ov.bodyArmor || 'character';
  if (document.activeElement !== helmSel) helmSel.value = ov.helmet || 'character';
  if (document.activeElement !== shdSel) shdSel.value = ov.shieldId || 'character';
  if (aspSel && document.activeElement !== aspSel) aspSel.value = ov.meleeAspect || 'auto';
  if (xEl && document.activeElement !== xEl) {
    xEl.value = Number.isFinite(ov.customXCm) ? String(ov.customXCm) : '';
  }
  if (yEl && document.activeElement !== yEl) {
    yEl.value = Number.isFinite(ov.customYCm) ? String(ov.customYCm) : '';
  }
}

export function renderMeleePanel({
  db,
  meleePanelState,
  lastResult = null,
  onSetActor = null,
  onSetTarget = null,
  onApplyTrauma = null
}) {
  const panel = document.getElementById('melee-panel');
  if (!panel || !db) return null;
  ensureMeleePanelSelects();

  const s = meleePanelState || {};
  const combatants = db.combatants || [];
  const actor = combatants.find((c) => c.id === s.actorId) || combatants.at(0) || null;
  let target = combatants.find((c) => c.id === s.targetId && c.id !== actor?.id)
    || combatants.find((c) => c.id !== actor?.id)
    || null;
  if (actor) s.actorId = actor.id;
  if (target) s.targetId = target.id;

  // Populate actor & target dropdowns
  const fillCombatantSelect = (id, selectedId) => {
    const sel = document.getElementById(id);
    if (!sel) return;
    sel.replaceChildren();
    combatants.forEach((c) => {
      const deadTag = c.medical?.consciousness === 'dead' ? ' [KIA]' : c.medical?.consciousness === 'unconscious' ? ' [Uncon]' : '';
      sel.add(new Option(c.name + deadTag, c.id));
    });
    if (selectedId) sel.value = selectedId;
  };
  fillCombatantSelect('ml-actor-select', actor?.id);
  fillCombatantSelect('ml-target-select', target?.id);
  populateMeleeOverrideOptions(db, target, target?.id ? db.terminalOverridesByCombatant?.[target.id] : null);

  // Render multi-fighter engagement chips (sorted by proximity to Lead Fighter!)
  const chipsWrap = document.getElementById('ml-roster-chips');
  const chipTpl = document.getElementById('tpl-melee-fighter-chip');
  const clinches = db.map?.meleeClinches || [];
  if (chipsWrap && chipTpl) {
    chipsWrap.replaceChildren();
    const sorted = [...combatants].sort((a, b) => {
      if (a.id === actor?.id) return -1;
      if (b.id === actor?.id) return 1;
      if (a.id === target?.id) return -1;
      if (b.id === target?.id) return 1;
      const da = actor?.pos && a.pos ? Math.hypot(a.pos.xM - actor.pos.xM, a.pos.yM - actor.pos.yM) : 999;
      const dbd = actor?.pos && b.pos ? Math.hypot(b.pos.xM - actor.pos.xM, b.pos.yM - actor.pos.yM) : 999;
      return da - dbd;
    });
    sorted.forEach((c) => {
      const frag = chipTpl.content.cloneNode(true);
      const chip = frag.querySelector('.ml-fighter-chip');
      const isAct = c.id === actor?.id;
      const isTgt = c.id === target?.id;
      const cl = findCombatantClinch(clinches, c.id);
      chip.classList.toggle('is-actor', isAct);
      chip.classList.toggle('is-target', isTgt);
      chip.classList.toggle('is-clinched', Boolean(cl));

      const distM = (actor?.pos && c.pos && !isAct)
        ? Math.hypot(c.pos.xM - actor.pos.xM, c.pos.yM - actor.pos.yM)
        : null;
      frag.querySelector('.ml-chip-name').textContent = c.name;
      frag.querySelector('.ml-chip-dist').textContent = isAct ? 'LEAD' : (distM !== null ? distM.toFixed(1) + 'm' : '—');

      const { weapon } = resolveMeleeWeaponsForCombatant(db, c);
      const tags = [weapon ? weapon.name.split(' (')[0] : 'Unarmed'];
      const cGuard = c.meleeState?.guard || 'neutral';
      const cGrip = c.meleeState?.gripMode || 'standard';
      if (cGuard !== 'neutral') tags.push(getStyleGuardLabel(cGuard, c, weapon).split(' (')[0]);
      if (cGrip !== 'standard') tags.push(getStyleGripLabel(cGrip, c, weapon).split(' (')[0]);
      if (cl) tags.push('CLINCH');
      if (c.meleeState?.contactState && (c.meleeState.contactState.expiresAtSec ?? 0) > (db.clock || 0)) {
        tags.push(c.meleeState.contactState.mode === 'blade_bind' ? 'BIND' : 'TRAP');
      }
      if (c.meleeState?.counterOpening && (c.meleeState.counterOpening.expiresAtSec ?? 0) > (db.clock || 0)) {
        tags.push('COUNTER!');
      }
      const rec = c.actionQueue?.at(0)?.meleeRecovery;
      if (rec) {
        const rem = Math.max(0, (c.actionQueue[0].duration || 0) - (c.actionQueue[0].elapsed || 0));
        tags.push(`Recov ${rem.toFixed(1)}s`);
      }
      if (c.posture === 'Prone') tags.push('Prone');
      frag.querySelector('.ml-chip-meta').textContent = tags.join(' • ');

      const btnA = frag.querySelector('.btn-ml-set-actor');
      const btnT = frag.querySelector('.btn-ml-set-target');
      btnA.classList.toggle('active', isAct);
      btnT.classList.toggle('active', isTgt);
      btnA.addEventListener('click', () => onSetActor && onSetActor(c.id));
      btnT.addEventListener('click', () => onSetTarget && onSetTarget(c.id));
      chipsWrap.appendChild(frag);
    });
  }

  const { weapon: atkWeapon, shield: atkShield } = resolveMeleeWeaponsForCombatant(db, actor);
  const { weapon: defWeapon, shield: defShield } = resolveMeleeWeaponsForCombatant(db, target);
  const effAtk = buildEffectiveCombatant(actor, db);
  const effDef = buildEffectiveCombatant(target, db);

  // Sync Attacker Style badges & style/weapon-gated Attack Techniques
  const atkStyles = normalizeMartialArtsList(actor?.martialArts);
  const atkStyleNoteEl = document.getElementById('ml-actor-style-note');
  if (atkStyleNoteEl) {
    atkStyleNoteEl.textContent = atkStyles.length > 0
      ? 'Styles: ' + atkStyles.map((k) => MARTIAL_ARTS_CATALOG[k]?.label || k).join(' · ')
      : 'Styles: None (Universal Fundamentals Only)';
  }
  const techSel = document.getElementById('ml-technique');
  const actorLost = actor ? getLostLimbStats(actor) : null;
  if (techSel) {
    [...techSel.options].forEach((opt) => {
      const spec = MELEE_TECHNIQUES[opt.value];
      if (!spec) return;
      const acc = evaluateTechniqueAccess({ combatant: effAtk || actor, techSpec: spec, atkWeapon, shield: atkShield, lostLimbs: actorLost });
      opt.disabled = !acc.unlocked;
      opt.textContent = acc.unlocked ? spec.label : `${spec.shortLabel || spec.label} [Locked: ${acc.reason}]`;
    });
    const curSpec = MELEE_TECHNIQUES[s.techniqueKey || 'standard'];
    const curAcc = curSpec ? evaluateTechniqueAccess({ combatant: effAtk || actor, techSpec: curSpec, atkWeapon, shield: atkShield, lostLimbs: actorLost }) : { unlocked: false };
    if (!curAcc.unlocked) s.techniqueKey = 'standard';
  }

  // Sync Defender Style badges & Defense Techniques
  const defStyles = normalizeMartialArtsList(target?.martialArts);
  const defStyleNoteEl = document.getElementById('ml-target-style-note');
  if (defStyleNoteEl) {
    defStyleNoteEl.textContent = defStyles.length > 0
      ? 'Styles: ' + defStyles.map((k) => MARTIAL_ARTS_CATALOG[k]?.label || k).join(' · ')
      : 'Styles: None (Universal Defense)';
  }
  const defTechSel = document.getElementById('ml-def-technique');
  const targetLost = target ? getLostLimbStats(target) : null;
  if (defTechSel) {
    [...defTechSel.options].forEach((opt) => {
      const spec = MELEE_DEF_TECHNIQUES[opt.value];
      if (!spec) return;
      const acc = evaluateTechniqueAccess({ combatant: effDef || target, techSpec: spec, atkWeapon: defWeapon, shield: defShield, lostLimbs: targetLost });
      opt.disabled = !acc.unlocked;
      opt.textContent = acc.unlocked ? spec.label : `${spec.label.split('[')[0].trim()} [Locked: ${acc.reason}]`;
    });
    const curDefSpec = MELEE_DEF_TECHNIQUES[s.defTechKey || 'standard_def'];
    const curDefAcc = curDefSpec ? evaluateTechniqueAccess({ combatant: effDef || target, techSpec: curDefSpec, atkWeapon: defWeapon, shield: defShield, lostLimbs: targetLost }) : { unlocked: false };
    if (!curDefAcc.unlocked) s.defTechKey = 'standard_def';
  }

  const selTechSpec = MELEE_TECHNIQUES[s.techniqueKey || 'standard'] || MELEE_TECHNIQUES.standard;
  const actorGuardKey = actor?.meleeState?.guard || 'neutral';
  const targetGuardKey = target?.meleeState?.guard || 'neutral';
  const actorAvailGrips = getAvailableGripsForWeapon(atkWeapon);
  const targetAvailGrips = getAvailableGripsForWeapon(defWeapon);
  const actorGripKey = actorAvailGrips.includes(actor?.meleeState?.gripMode) ? actor.meleeState.gripMode : 'standard';
  const targetGripKey = targetAvailGrips.includes(target?.meleeState?.gripMode) ? target.meleeState.gripMode : 'standard';

  // Sync style-aware Guard & Grip dropdowns for both fighters
  const populateGuardSelect = (elId, char, wpn, activeKey) => {
    const el = document.getElementById(elId);
    if (!el) return;
    el.replaceChildren();
    Object.keys(MELEE_GUARDS).forEach((k) => {
      el.add(new Option(getStyleGuardLabel(k, char, wpn), k));
    });
    if (document.activeElement !== el) el.value = activeKey || 'neutral';
  };
  const populateGripSelect = (elId, wrapId, char, wpn, availKeys, activeKey) => {
    const el = document.getElementById(elId);
    const wrap = document.getElementById(wrapId);
    if (wrap) wrap.classList.toggle('hidden', availKeys.length <= 1);
    if (!el) return;
    el.replaceChildren();
    availKeys.forEach((k) => {
      el.add(new Option(getStyleGripLabel(k, char, wpn), k));
    });
    if (document.activeElement !== el) el.value = activeKey || 'standard';
  };
  populateGuardSelect('ml-actor-guard', actor, atkWeapon, actorGuardKey);
  populateGripSelect('ml-actor-grip', 'ml-actor-grip-wrap', actor, atkWeapon, actorAvailGrips, actorGripKey);
  populateGuardSelect('ml-target-guard', target, defWeapon, targetGuardKey);
  populateGripSelect('ml-target-grip', 'ml-target-grip-wrap', target, defWeapon, targetAvailGrips, targetGripKey);

  const effAtkWeapon = resolveWeaponForTechnique({ baseWeapon: atkWeapon, shield: atkShield, techniqueKey: selTechSpec.key, gripMode: actorGripKey });
  const effDefWeapon = resolveWeaponForTechnique({ baseWeapon: defWeapon, shield: defShield, techniqueKey: 'standard', gripMode: targetGripKey });

  // Sync attack mode availability cleanly against technique lock or weapon capability
  const atkModeEl = document.getElementById('ml-attack-mode');
  if (atkModeEl && effAtkWeapon) {
    const canSw = Boolean(effAtkWeapon.swing) && (!selTechSpec.attackModeLock || selTechSpec.attackModeLock === 'swing');
    const canTh = Boolean(effAtkWeapon.thrust) && (!selTechSpec.attackModeLock || selTechSpec.attackModeLock === 'thrust');
    [...atkModeEl.options].forEach((o) => {
      if (o.value === 'swing') o.disabled = !canSw;
      if (o.value === 'thrust') o.disabled = !canTh;
    });
    if (selTechSpec.attackModeLock) s.attackMode = selTechSpec.attackModeLock;
    else if (s.attackMode === 'swing' && !canSw && canTh) s.attackMode = 'thrust';
    else if (s.attackMode === 'thrust' && !canTh && canSw) s.attackMode = 'swing';
  }

  const setVal = (id, v) => {
    const el = document.getElementById(id);
    if (el && document.activeElement !== el && v !== undefined && v !== null) el.value = String(v);
  };
  setVal('ml-lead-action', s.leadAction || 'strike');
  setVal('ml-technique', s.techniqueKey || 'standard');
  setVal('ml-attack-mode', s.attackMode || 'thrust');
  setVal('ml-swing-clock', s.swingClock || '1:30');
  setVal('ml-target-region', s.targetRegion || 'torso');
  setVal('ml-commitment', s.commitment || 'balanced');
  setVal('ml-prep-type', s.prepType || 'seme');
  setVal('ml-response-mode', s.responseMode || 'parry');
  setVal('ml-def-technique', s.defTechKey || 'standard_def');
  setVal('ml-footwork', s.footworkIntent || 'hold');
  setVal('ml-grapple-action', s.grappleAction || 'advance_pos');

  const swClockEl = document.getElementById('ml-swing-clock');
  if (swClockEl) swClockEl.disabled = (s.attackMode || 'thrust') !== 'swing';

  const isStrikeAction = (s.leadAction || 'strike') === 'strike' || s.leadAction === 'feint_strike';
  document.getElementById('ml-strike-fields')?.classList.toggle('hidden', !isStrikeAction);

  // Live tactical situation analysis (2D map arc, distance, walls, overload, crowding, clinch, guard/grip & bind!)
  const sit = analyzeMeleeSituation({
    db,
    attacker: actor,
    defender: target,
    atkWeapon: effAtkWeapon,
    defWeapon: effDefWeapon,
    attackMode: s.attackMode || 'thrust',
    swingClock: s.swingClock || '1:30',
    targetRegion: s.targetRegion || 'torso',
    footworkIntent: s.footworkIntent || 'hold',
    techniqueKey: s.techniqueKey || 'standard',
    defTechKey: s.defTechKey || 'standard_def'
  });

  // Enable/disable Bind/Hand-Trap actions cleanly based on live contactState
  const leadActEl = document.getElementById('ml-lead-action');
  if (leadActEl) {
    const hasContact = Boolean(sit.contactState);
    [...leadActEl.options].forEach((opt) => {
      const sp = MELEE_LEAD_ACTIONS[opt.value];
      if (!sp || !sp.requiresContact) return;
      opt.disabled = !hasContact;
      opt.textContent = hasContact ? sp.label : `${sp.label} [Requires Bind / Hand-Trap]`;
    });
    if (!hasContact && MELEE_LEAD_ACTIONS[s.leadAction]?.requiresContact) {
      s.leadAction = 'strike';
      leadActEl.value = 'strike';
    }
  }

  // Disable Give Ground option if defender is backed against a wall
  const fwEl = document.getElementById('ml-footwork');
  if (fwEl) {
    const ggOpt = [...fwEl.options].find((o) => o.value === 'give_ground');
    if (ggOpt) {
      ggOpt.disabled = sit.defenderCornered;
      ggOpt.textContent = sit.defenderCornered
        ? `Give Ground (Blocked: ${sit.corneredLabel || 'Wall'})`
        : MELEE_FOOTWORK_INTENTS.give_ground.label;
    }
  }

  // Disable unavailable shield / parry responses cleanly
  const respEl = document.getElementById('ml-response-mode');
  if (respEl && target) {
    const defSpec = getSpeciesSpec(target);
    const defCaps = effDef?._medCaps;
    const hasShield = Boolean(defSpec.canUseShield && defShield && defShield.id !== 'shd_none' && defWeapon?.grip !== '2h' && (!defCaps || defCaps.canUseTwoHanded));
    const canParry = Boolean(defSpec.canParryWeapon && (!defCaps || defCaps.canUseOneHanded) && !sit.exchangeContext.parryBlocked);
    [...respEl.options].forEach((o) => {
      if (o.value === 'shield') o.disabled = !hasShield || sit.exchangeContext.shieldBlocked;
      if (o.value === 'parry') o.disabled = !canParry;
    });
    if (s.responseMode === 'shield' && (!hasShield || sit.exchangeContext.shieldBlocked)) {
      s.responseMode = canParry ? 'parry' : 'dodge';
      respEl.value = s.responseMode;
    }
    if (s.responseMode === 'parry' && !canParry) {
      s.responseMode = 'dodge';
      respEl.value = s.responseMode;
    }
  }

  // Situation badges
  const measEl = document.getElementById('ml-measure-badge');
  if (measEl) {
    const dStr = Number.isFinite(sit.distanceM) ? `${sit.distanceM.toFixed(1)}m` : '—';
    measEl.textContent = `${sit.measureLabel} (${dStr})`;
    measEl.style.color = sit.measureBand === 'out_of_reach'
      ? '#ff807c'
      : (sit.measureBand === 'clinch_range' || sit.measureBand === 'inside_reach')
        ? '#fde047'
        : '#3fb950';
  }
  const arcEl = document.getElementById('ml-arc-badge');
  if (arcEl) {
    arcEl.textContent = sit.arcKind === 'rear'
      ? `Rear Blind (${sit.arcAngleDeg}°)`
      : sit.arcKind === 'flank'
        ? `Flank (${sit.arcAngleDeg}°)`
        : `Frontal (${sit.arcAngleDeg}°)`;
    arcEl.style.color = sit.arcKind === 'rear' ? '#ff6b6b' : sit.arcKind === 'flank' ? '#fde047' : '';
  }
  const initEl = document.getElementById('ml-init-badge');
  if (initEl) {
    initEl.title = 'Vor (Lead): +7% Hit, +0.06s Def pressure. Nach (Back-Foot): -5% Hit, +12% hesitation unless using Counter-Strike/Opposition. Counter-Opening: -22% wind-up, +10% Hit, -10% enemy Def.';
    if (sit.atkCounter) {
      initEl.textContent = `${actor?.name}: Counter-Opening (Indes)!`;
      initEl.style.color = '#3fb950';
    } else if (sit.defCounter) {
      initEl.textContent = `${target?.name}: Counter-Opening (Indes)!`;
      initEl.style.color = '#fde047';
    } else if (sit.tempoState === 'vor') {
      initEl.textContent = `${actor?.name}: Vor / Lead`;
      initEl.style.color = '#3fb950';
    } else if (sit.tempoState === 'nach') {
      initEl.textContent = `${actor?.name}: Nach (${target?.name} holds Vor)`;
      initEl.style.color = '#fde047';
    } else {
      initEl.textContent = 'Neutral Tempo (Anyone May Act)';
      initEl.style.color = '';
    }
  }

  const contactEl = document.getElementById('ml-contact-badge');
  if (contactEl) {
    const cs = sit.contactState;
    contactEl.classList.toggle('hidden', !cs);
    if (cs) {
      const mTxt = cs.mode === 'blade_bind' ? 'Blade Bind' : 'Hand-Trap';
      const pTxt = String(cs.pressure || 'neutral').toUpperCase();
      contactEl.textContent = `${mTxt} (${pTxt} Pressure)`;
    }
  }

  const tagsEl = document.getElementById('ml-situation-tags');
  if (tagsEl) {
    const tList = [...sit.tags];
    if (sit.entryInterceptRisk) tList.push(`Entry Intercept Risk (${target?.name} has longer reach!)`);
    if (actor?.meleePrep && (actor.meleePrep.expiresAtClockSec ?? 0) > (db.clock || 0)) {
      const pSpec = MELEE_PREP_PRESETS[actor.meleePrep.type];
      if (pSpec) tList.push(`Active Setup: ${pSpec.shortLabel}`);
    }
    tagsEl.textContent = tList.length > 0 ? tList.join('  •  ') : 'Clean frontal measure — no flanking, wall, or overload modifiers.';
  }

  // Card titles & weapon tags
  const aTitle = document.getElementById('ml-actor-card-title');
  if (aTitle) aTitle.textContent = actor ? actor.name : 'Lead Fighter';
  const aWpn = document.getElementById('ml-actor-weapon-tag');
  if (aWpn) aWpn.textContent = effAtkWeapon ? `${effAtkWeapon.name} (${effAtkWeapon.reachMinM.toFixed(1)}–${(effAtkWeapon.reachMaxM + (MELEE_GUARDS[actorGuardKey]?.reachAddM || 0)).toFixed(1)}m)` : 'Unarmed';
  const tTitle = document.getElementById('ml-target-card-title');
  if (tTitle) tTitle.textContent = target ? target.name : 'Opponent';
  const tWpn = document.getElementById('ml-target-weapon-tag');
  if (tWpn) {
    const shTxt = defShield && defShield.id !== 'shd_none' && effDefWeapon?.grip !== '2h' ? ' + ' + defShield.name : '';
    tWpn.textContent = (effDefWeapon ? effDefWeapon.name : 'Unarmed') + shTxt;
  }

  const prepAlive = Boolean(actor?.meleePrep && (actor.meleePrep.expiresAtClockSec ?? 0) > (db.clock || 0));
  document.getElementById('btn-ml-clear-prep')?.classList.toggle('hidden', !prepAlive);
  const selPrep = MELEE_PREP_PRESETS[s.prepType || 'seme'] || MELEE_PREP_PRESETS.seme;
  const prepBtn = document.getElementById('btn-ml-queue-prep');
  if (prepBtn) prepBtn.textContent = `Queue Setup (${selPrep.durationSec.toFixed(1)}s)`;

  // Standing vs Clinch view switching
  const sharedClinch = areCombatantsClinchedTogether(clinches, actor?.id, target?.id);
  const targetOtherClinch = !sharedClinch ? findCombatantClinch(clinches, target?.id) : null;
  const viewMode = s.viewMode || (sharedClinch ? 'clinch' : 'standing');
  document.getElementById('btn-ml-view-standing')?.classList.toggle('active', viewMode !== 'clinch');
  document.getElementById('btn-ml-view-clinch')?.classList.toggle('active', viewMode === 'clinch');
  document.getElementById('ml-standing-view')?.classList.toggle('hidden', viewMode === 'clinch');
  document.getElementById('ml-clinch-view')?.classList.toggle('hidden', viewMode !== 'clinch');

  // Standing odds preview
  const commitSpec = MELEE_COMMITMENT_PRESETS[s.commitment || 'balanced'] || MELEE_COMMITMENT_PRESETS.balanced;
  const visInfo = evaluateMeleeVisibility({
    attacker: actor,
    defender: target,
    distanceM: Number.isFinite(sit.distanceM) ? sit.distanceM : 1.0,
    environment: db.environment,
    smokeClouds: db.map?.smokeClouds || [],
    obstacles: db.map?.obstacles || [],
    terrainFeatures: db.map?.terrainFeatures || []
  });
  const defFirstAct = target?.actionQueue?.at(0) || null;
  const defRecovery = defFirstAct?.meleeRecovery
    ? { active: true, kind: defFirstAct.meleeRecovery.kind || 'contact', remainingSec: Math.max(0, defFirstAct.duration - defFirstAct.elapsed) }
    : null;
  const effPreviewDefMode = (s.responseMode === 'stop_hit' || s.responseMode === 'crash_clinch')
    ? 'none'
    : (s.responseMode === 'counter_strike'
        ? ((!effDefWeapon || effDefWeapon.id === 'mwpn_unarmed') ? 'dodge' : 'parry')
        : (s.responseMode || 'parry'));
  const probs = (actor && target && effAtkWeapon)
    ? computeMeleeProbabilities({
        attacker: effAtk,
        defender: effDef,
        atkWeapon: effAtkWeapon,
        defWeapon: effDefWeapon,
        defShield,
        attackMode: s.attackMode || 'thrust',
        swingClock: s.swingClock || '1:30',
        targetRegion: s.targetRegion || 'torso',
        defenseMode: effPreviewDefMode,
        telegraph: commitSpec.telegraph,
        feint: s.leadAction === 'feint_strike',
        distanceM: sit.distanceM,
        defCaps: effDef?._medCaps,
        atkPrep: prepAlive ? actor.meleePrep : null,
        defRecovery,
        techniqueKey: s.techniqueKey || 'standard',
        defTechKey: s.defTechKey || 'standard_def',
        atkGuard: actorGuardKey,
        defGuard: targetGuardKey,
        atkGrip: actorGripKey,
        defGrip: targetGripKey,
        visibility: visInfo,
        motion: {
          atkMotion: getCombatantMotionState(actor, db),
          defMotion: getCombatantMotionState(target, db),
          lineUx: sit.ux,
          lineUy: sit.uy
        },
        terrain: {
          atkTerrain: getCombatantTerrainProfile(actor, db),
          defTerrain: getCombatantTerrainProfile(target, db)
        },
        exchangeContext: sit.exchangeContext
      })
    : null;

  const prevEl = document.getElementById('ml-preview-bar');
  const qBtn = document.getElementById('btn-ml-queue');
  if (prevEl) {
    if (!actor || !target) {
      prevEl.textContent = 'Select two combatants to resolve melee exchange.';
    } else if (!isStrikeAction) {
      const clash = evaluateTacticalClashOdds({
        sit,
        effAtk,
        effDef,
        atkWeapon: effAtkWeapon,
        defWeapon: effDefWeapon,
        leadAction: s.leadAction || 'press_close',
        responseMode: s.responseMode || 'parry',
        defTechKey: s.defTechKey || 'standard_def'
      });
      prevEl.textContent = clash.label;
    } else if (probs) {
      const k = probs.kinematics;
      const respLbl = MELEE_RESPONSES[s.responseMode]?.label || 'Parry';
      const lvgTag = probs.lineVsGuard?.label ? ` • ${probs.lineVsGuard.label}` : '';
      if (s.responseMode === 'counter_strike') {
        const defG = MELEE_GUARDS[targetGuardKey] || MELEE_GUARDS.neutral;
        const dtSpec = MELEE_DEF_TECHNIQUES[s.defTechKey || 'standard_def'] || MELEE_DEF_TECHNIQUES.standard_def;
        const oppPct = Math.min(90, Math.max(8, Math.round((probs.defenseChancePct || 25) + (defG.oppositionModPct || 0) + (dtSpec.oppositionModPct || 0) - 6)));
        const cleanOpp = Math.min(oppPct - 4, Math.max(5, Math.round(oppPct * 0.56)));
        prevEl.textContent = `Hit ${probs.hitChancePct}% • Opposition ${oppPct}% (Clean Counter ${cleanOpp}% / Bind ${oppPct - cleanOpp}%) • Wind-up ${k.windupSec.toFixed(2)}s • ${Math.round(k.kineticEnergyJ)} J${lvgTag}`;
      } else {
        prevEl.textContent = (s.responseMode === 'stop_hit' || s.responseMode === 'crash_clinch')
          ? `Hit ${probs.hitChancePct}% • ${respLbl} • Wind-up ${k.windupSec.toFixed(2)}s • ${Math.round(k.kineticEnergyJ)} J${lvgTag}`
          : `Hit ${probs.hitChancePct}% (Exact ${probs.exactPct}%) • ${respLbl} ${probs.defenseChancePct}% (Clean ${probs.cleanDefPct}%) • Wind-up ${k.windupSec.toFixed(2)}s • ${Math.round(k.kineticEnergyJ)} J${lvgTag}`;
      }
    }
  }
  if (qBtn) {
    const actKey = s.leadAction || 'strike';
    const actSpec = MELEE_LEAD_ACTIONS[actKey] || MELEE_LEAD_ACTIONS.strike;
    const dur = isStrikeAction && probs
      ? probs.kinematics.windupSec
      : (actSpec.durationSec || 0.7);
    const shortAct = actKey === 'strike'
      ? 'Strike'
      : actKey === 'feint_strike'
        ? 'Feint'
        : actKey === 'press_close'
          ? 'Press'
          : actKey === 'beat_bind'
            ? 'Bind'
            : actKey.startsWith('bind_')
              ? 'Bind Move'
              : 'Clinch';
    qBtn.textContent = `Queue ${shortAct} (${dur.toFixed(2)}s)`;
    qBtn.disabled = !actor || !target;
  }

  const respHintEl = document.getElementById('ml-resp-hint');
  if (respHintEl) {
    const defBusy = target?.actionQueue?.find((a) => !a.meleeReaction) || null;
    if (target?.decision || defBusy) {
      const bits = [];
      if (target.decision) bits.push('OODA');
      if (defBusy) {
        const rem = getActionRemainingSec(effDef?._medCaps, defBusy);
        bits.push(`${defBusy.label} (${rem.toFixed(1)}s left)`);
      }
      respHintEl.textContent = `${target.name} has queued ${bits.join(' + ')} — an active defense queues in front and delays them until resolved (pick No Defense to ignore).`;
      respHintEl.style.color = '#fde047';
    } else {
      respHintEl.textContent = 'Queueing an active defense puts React IN FRONT on the target’s timeline, delaying any OODA decision & actions/moves (removable via ×). Step In / Circle moves on exchange resolution.';
      respHintEl.style.color = '';
    }
  }

  // Highlight Swap / Counter-Opening CTA when defender has an active Counter-Opening or swap recommended
  const swapCta = document.getElementById('btn-ml-swap-cta');
  if (swapCta) {
    const showSwap = Boolean(sit.defCounter || lastResult?.recommendSwap);
    swapCta.classList.toggle('hidden', !showSwap);
    swapCta.classList.toggle('btn-ml-counter-ready', showSwap);
    if (showSwap && target) {
      swapCta.textContent = `⇄ ${target.name} Counter-Attack!`;
    }
  }

  // Clinch & Ground Sub-View Rendering
  document.getElementById('ml-clinch-empty')?.classList.toggle('hidden', Boolean(sharedClinch));
  document.getElementById('ml-clinch-active')?.classList.toggle('hidden', !sharedClinch);
  if (!sharedClinch) {
    const emptyMsg = document.getElementById('ml-clinch-empty-msg');
    const joinBtn = document.getElementById('btn-ml-join-clinch');
    if (targetOtherClinch && target) {
      if (emptyMsg) emptyMsg.textContent = `${target.name} is currently clinched with another fighter! ${actor?.name} can strike them from outside (Standing Exchange) or join the clinch (2v1).`;
      if (joinBtn) joinBtn.classList.remove('hidden');
    } else {
      if (emptyMsg) emptyMsg.textContent = 'Selected fighters are not in a clinch. Crash to Clinch in Standing Exchange or start a clinch directly below.';
      if (joinBtn) joinBtn.classList.add('hidden');
    }
  } else {
    const posSpec = GRAPPLE_POSITIONS[sharedClinch.position] || GRAPPLE_POSITIONS.standing_tieup;
    const ctrlChar = combatants.find((c) => c.id === sharedClinch.controllerId);
    const tgtChar = combatants.find((c) => c.id === sharedClinch.targetId);
    const assists = (sharedClinch.assistIds || []).map((id) => combatants.find((c) => c.id === id)?.name).filter(Boolean);
    const posLbl = document.getElementById('ml-clinch-pos-label');
    if (posLbl) posLbl.textContent = posSpec.label;
    const rolesEl = document.getElementById('ml-clinch-roles');
    if (rolesEl) {
      rolesEl.textContent = `Control: ${ctrlChar?.name || '—'}${assists.length ? ' + ' + assists.join(', ') + ' (2v1)' : ''}  vs  ${tgtChar?.name || '—'}`;
    }
    const wpnBadge = document.getElementById('ml-clinch-weapon-badge');
    if (wpnBadge) {
      const wSpec = GRAPPLE_WEAPON_STATES[sharedClinch.weaponControl] || GRAPPLE_WEAPON_STATES.free;
      const pinName = sharedClinch.pinnedCombatantId ? combatants.find((c) => c.id === sharedClinch.pinnedCombatantId)?.name : null;
      wpnBadge.textContent = pinName && sharedClinch.weaponControl === 'pinned' ? `${pinName}'s Arm Pinned (2-on-1)` : wSpec.label;
      wpnBadge.style.color = sharedClinch.weaponControl === 'pinned' ? '#fde047' : '';
    }

    const hold = sharedClinch.activeHold;
    const holdStrip = document.getElementById('ml-hold-strip');
    if (holdStrip) {
      holdStrip.classList.toggle('hidden', !hold);
      if (hold) {
        const vic = combatants.find((c) => c.id === hold.victimId);
        const pct = Math.min(100, Math.round((hold.elapsedSec / Math.max(1, hold.thresholdSec)) * 100));
        const hLbl = document.getElementById('ml-hold-label');
        if (hLbl) {
          hLbl.textContent = hold.resolved
            ? `${hold.kind === 'blood_choke' ? 'BLOOD CHOKE COMPLETED' : 'JOINT BROKEN'} — ${vic?.name || 'Victim'}!`
            : `${hold.kind === 'blood_choke' ? 'Blood Choke' : 'Joint Lock'} on ${vic?.name || 'Victim'}: ${hold.elapsedSec.toFixed(1)}s / ${hold.thresholdSec.toFixed(1)}s (Advance Clock)`;
        }
        const hFill = document.getElementById('ml-hold-fill');
        if (hFill) {
          hFill.style.width = pct + '%';
          hFill.style.backgroundColor = hold.resolved ? '#d9534f' : '#f97316';
        }
      }
    }

    const gEval = evaluateGrappleAction({
      clinch: sharedClinch,
      actor: effAtk,
      opponent: effDef,
      actionKey: s.grappleAction || 'advance_pos',
      db
    });
    const gSelEl = document.getElementById('ml-grapple-action');
    const actorStyleSet = new Set(normalizeMartialArtsList((effAtk || actor)?.martialArts));
    const actorMSkill = Number.isFinite((effAtk || actor)?.meleeSkill) ? (effAtk || actor).meleeSkill : ((effAtk || actor)?.skill ?? 5);
    const checkGUnlock = (key) => {
      const spec = GRAPPLE_ACTIONS[key];
      if (!spec) return true;
      if (Array.isArray(spec.requiredStyles) && spec.requiredStyles.length > 0 && !spec.requiredStyles.some((st) => actorStyleSet.has(st))) return false;
      if ((spec.minSkill || 1) > actorMSkill) return false;
      return true;
    };
    if (gSelEl) {
      [...gSelEl.options].forEach((opt) => {
        const sp = GRAPPLE_ACTIONS[opt.value];
        if (!sp) return;
        const ok = checkGUnlock(opt.value);
        opt.disabled = !ok;
        opt.textContent = ok ? sp.label : `${sp.label} [Locked]`;
      });
    }
    document.querySelectorAll('#ml-grapple-quick-bar [data-gact]').forEach((btn) => {
      const ok = checkGUnlock(btn.dataset.gact);
      btn.disabled = !ok;
    });
    const gPrev = document.getElementById('ml-grapple-preview');
    const gBtn = document.getElementById('btn-ml-grapple-exec');
    const gQBtn = document.getElementById('btn-ml-grapple-queue');
    if (gPrev) {
      gPrev.textContent = gEval.allowed
        ? `${actor?.name}: ${gEval.action.label} — ${gEval.successPct}% Success (Decisive <= ${gEval.critPct}%) • Power ${gEval.actorPower} vs ${gEval.oppPower}`
        : gEval.reason;
      gPrev.style.color = gEval.allowed ? '' : '#ff807c';
    }
    if (gBtn) gBtn.disabled = !gEval.allowed;
    if (gQBtn) {
      const gDur = gEval.action?.durationSec || 1.0;
      const gSpd = getActionSpeedForItem(effAtk?._medCaps, { domain: 'melee', duration: gDur });
      const effGDur = gSpd > 0 ? gDur / gSpd : gDur;
      gQBtn.disabled = !gEval.allowed;
      gQBtn.textContent = `Queue (${effGDur.toFixed(1)}s)`;
    }
  }

  // Render Exchange Narrative & Inline Trauma Cards (supports Single & Double Hits!)
  const outBox = document.getElementById('ml-outcome-box');
  if (outBox) {
    outBox.classList.toggle('hidden', !lastResult);
    if (lastResult) {
      const banner = document.getElementById('ml-outcome-banner');
      if (banner) {
        banner.textContent = lastResult.summary || '';
        banner.classList.remove('is-defended', 'is-deflect', 'is-hit');
        const hasCards = Array.isArray(lastResult.traumaCards) && lastResult.traumaCards.length > 0;
        banner.classList.add(hasCards ? 'is-hit' : (lastResult.recommendSwap ? 'is-deflect' : 'is-defended'));
      }
      const mvEl = document.getElementById('ml-outcome-moves');
      if (mvEl) {
        const mvTxt = Array.isArray(lastResult.moveNotes) && lastResult.moveNotes.length > 0
          ? 'Map Footwork: ' + lastResult.moveNotes.join('  •  ')
          : '';
        mvEl.textContent = mvTxt;
        mvEl.classList.toggle('hidden', !mvTxt);
      }
      const cardsWrap = document.getElementById('ml-trauma-cards');
      const cardTpl = document.getElementById('tpl-melee-trauma-card');
      const rowTpl = document.getElementById('tpl-ml-layer-row');
      if (cardsWrap && cardTpl) {
        cardsWrap.replaceChildren();
        (lastResult.traumaCards || []).forEach((tc) => {
          const frag = cardTpl.content.cloneNode(true);
          frag.querySelector('.ml-trauma-victim').textContent = tc.victimName + ' struck by ' + tc.attackerName;
          frag.querySelector('.ml-trauma-zone').textContent = tc.hitZone;
          const kdTag = (tc.knockdownPct || 0) > 0 ? ` • KD ${tc.knockdownPct}%` : '';
          frag.querySelector('.ml-trauma-incap').textContent = tc.stoppedBy && !(tc.incapPct > 0)
            ? `Stopped (${tc.stoppedBy})${kdTag}`
            : `Incap ${tc.incapPct}%${tc.unconsciousPct > 0 ? ' • Uncon ' + tc.unconsciousPct + '%' : ''}${kdTag}`;
          const metaParts = [];
          if (tc.energyJ) metaParts.push(`${tc.energyJ} J (${String(tc.damageType || 'trauma').toUpperCase()})`);
          if (tc.penetrationCm > 0) metaParts.push(`Depth ${tc.penetrationCm.toFixed(1)} cm`);
          if (tc.stoppedBy === 'armor' && tc.bfdMm > 0) metaParts.push(`Armor BFD ${Math.round(tc.bfdMm)} mm`);
          if (tc.bleedMlSec > 0) metaParts.push(`Bleed ${tc.bleedMlSec.toFixed(1)} mL/s`);
          if (tc.flags?.length) metaParts.push(tc.flags.slice(0, 3).join(', '));
          frag.querySelector('.ml-trauma-meta').textContent = metaParts.join(' • ') || 'Superficial contact';

          const advBox = frag.querySelector('.ml-trauma-adv-box');
          if (advBox) {
            const hasAdvInfo = Boolean(tc.armorResult || tc.shieldResult || tc.prognosis || (tc.layerResults && tc.layerResults.length > 0));
            advBox.classList.toggle('hidden', !hasAdvInfo);
            const barEl = advBox.querySelector('.ml-trauma-adv-barrier');
            if (barEl) {
              const barParts = [];
              if (tc.shieldResult) {
                barParts.push(`Shield (${tc.shieldResult.label}): ${tc.shieldResult.penetrated ? 'BREACHED' : 'BLOCKED'} (${Math.round(tc.shieldResult.energyAbsorbedJ || 0)} J)`);
              }
              if (tc.armorResult) {
                const a = tc.armorResult;
                barParts.push(`Armor (${a.label}): ${a.note || (a.penetrated ? 'PENETRATED (' + Math.round(a.energyAbsorbedJ || 0) + ' J absorbed)' : 'STOPPED (BFD ' + (a.bfdMm || 0) + ' mm)')}`);
              }
              if (Number.isFinite(tc.impactXCm) && Number.isFinite(tc.impactYCm)) {
                barParts.push(`Impact (${Number(tc.impactXCm).toFixed(1)}, ${Number(tc.impactYCm).toFixed(1)} cm • ${tc.aspect || 'front'})`);
              }
              barEl.textContent = barParts.join('  •  ');
              barEl.classList.toggle('hidden', barParts.length === 0);
            }
            const progEl = advBox.querySelector('.ml-trauma-adv-prog');
            if (progEl) {
              const p = tc.prognosis;
              if (p) {
                const sr = p.survivalRates || {};
                progEl.textContent = `Crit: ${p.criticalTimeLabel || 'Non-Critical'} • Heal: ${p.healingLabel || '—'} • Surv 0/FA/Aid/Hosp: ${sr.untreatedPct ?? 99}/${sr.firstAidPct ?? 99}/${sr.aidStationPct ?? 99}/${sr.hospitalPct ?? 99}%`;
              } else {
                progEl.textContent = '';
              }
            }
            const tbl = advBox.querySelector('.ml-trauma-layer-table');
            const tbody = advBox.querySelector('.ml-trauma-layer-rows');
            if (tbl && tbody && rowTpl) {
              tbody.replaceChildren();
              const layers = Array.isArray(tc.layerResults) ? tc.layerResults : [];
              tbl.classList.toggle('hidden', layers.length === 0);
              layers.forEach((l) => {
                const rf = rowTpl.content.cloneNode(true);
                rf.querySelector('.ml-tl-tissue').textContent = l.label;
                rf.querySelector('.ml-tl-depth').textContent = `${(l.startDepthCm || 0).toFixed(1)}–${(l.endDepthCm || 0).toFixed(1)} cm`;
                rf.querySelector('.ml-tl-energy').textContent = `${Math.round(l.energyDepositedJ || 0)} J`;
                rf.querySelector('.ml-tl-status').textContent = l.status;
                tbody.appendChild(rf);
              });
            }
          }

          const statusEl = frag.querySelector('.ml-trauma-status');
          const d100In = frag.querySelector('.ml-trauma-d100');
          const kdIn = frag.querySelector('.ml-trauma-kd-d100');
          const applyBtn = frag.querySelector('.btn-ml-apply-wound');
          if (tc.appliedText) {
            statusEl.textContent = tc.appliedText;
            applyBtn.disabled = true;
            applyBtn.textContent = 'Applied';
          } else if (!tc.woundSpec) {
            statusEl.textContent = 'No penetrating/harmful trauma to apply';
            applyBtn.disabled = true;
          } else {
            statusEl.textContent = `Roll <= ${tc.incapPct}% Incap${(tc.knockdownPct || 0) > 0 ? ' • KD <= ' + tc.knockdownPct + '%' : ''}`;
            applyBtn.addEventListener('click', () => {
              const raw = parseFloat(d100In.value);
              const roll = Number.isFinite(raw) && raw >= 1 && raw <= 100 ? Math.round(raw) : null;
              const rawKd = parseFloat(kdIn?.value);
              const kdRoll = Number.isFinite(rawKd) && rawKd >= 1 && rawKd <= 100 ? Math.round(rawKd) : null;
              if (onApplyTrauma) onApplyTrauma(tc, roll, kdRoll);
            });
          }
          cardsWrap.appendChild(frag);
        });
      }
    }
  }

  return { sit, probs, sharedClinch };
}
