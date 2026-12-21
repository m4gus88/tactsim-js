/**
 * Dynamic Melee Exchange Engine (zero DOM).
 * Models real-world distance/measure control, automatic 2D map footwork with wall
 * collision/cornering, multi-fighter flank/rear arcs, rapid defense overload,
 * allied swing crowding, initiative & counter-openings, entry intercepts,
 * stop-hits / simultaneous double hits, and crash-to-clinch transitions.
 */

import { intersectObstacleRay, computeShooterTargetGeometry } from './map/geometry.js';
import {
  MELEE_PREP_PRESETS,
  computeMeleeProbabilities,
  resolveMeleeExchange,
  computeMeleeRecoverySec
} from './melee.js';
import {
  findCombatantClinch,
  areCombatantsClinchedTogether,
  createClinchBetween,
  computeGrapplePower
} from './grappling.js';
import {
  MELEE_TECHNIQUES,
  MELEE_DEF_TECHNIQUES,
  MELEE_GUARDS,
  MELEE_GRIP_MODES,
  getAvailableGripsForWeapon,
  getStyleGuardLabel,
  getStyleGripLabel,
  evaluateLineVsGuard,
  resolveWeaponForTechnique,
  getCombatantStyleModifiers
} from './martial-arts.js';

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

export const MELEE_LEAD_ACTIONS = {
  strike: { key: 'strike', label: 'Strike (Swing / Thrust)', durationSec: 0.35, desc: 'Standard offensive attack at current measure.' },
  feint_strike: { key: 'feint_strike', label: 'Feint & Strike', durationSec: 0.55, desc: 'Deceptive draw (+0.22s wind-up) delaying opponent reaction.' },
  press_close: { key: 'press_close', label: 'Press & Close Distance', durationSec: 0.65, desc: 'Step forward ~0.75 m to force measure or close inside long reach.' },
  beat_bind: { key: 'beat_bind', label: 'Beat / Bind / Hand-Trap', durationSec: 0.70, desc: 'Tie up opponent weapon or framing hands to seize Vor & enter Bind / Hand-Trap.' },
  crash_clinch: { key: 'crash_clinch', label: 'Crash to Clinch / Grab', durationSec: 0.80, desc: 'Drive inside arm\'s length to initiate standing clinch & grappling.' },
  bind_wind: { key: 'bind_wind', label: 'Bind: Wind & Drive (Winden / Suriage / Trap-Rip)', durationSec: 0.45, requiresContact: true, desc: 'Press leverage through the Bind/Trap to land a direct thrust or rip strike.' },
  bind_disengage: { key: 'bind_disengage', label: 'Bind: Disengage / Level-Change (Durchwechseln)', durationSec: 0.45, requiresContact: true, desc: 'Punishes HARD pressure by slipping under/around the blade or shooting under high frames.' },
  bind_wrap: { key: 'bind_wrap', label: 'Bind: Wrap / Double Around (Duplieren / Dao Wrap)', durationSec: 0.50, requiresContact: true, desc: 'Wraps around a rigid high parry/guard to strike the exposed side.' },
  bind_slice: { key: 'bind_slice', label: 'Bind: Draw-Slice / Wrist Cut (Schnitt / Kote)', durationSec: 0.40, requiresContact: true, desc: 'Punishes SOFT withdrawal from contact by slicing hands, forearms, or centerline.' },
  bind_clinch: { key: 'bind_clinch', label: 'Bind: Crash to Clinch (Ringen / Kumi-uchi / Plum)', durationSec: 0.55, requiresContact: true, desc: 'High-leverage transition straight from Blade Bind or Hand-Trap into Clinch.' }
};

export const MELEE_RESPONSES = {
  parry: { key: 'parry', label: 'Weapon / Arm Parry (May Enter Bind)' },
  shield: { key: 'shield', label: 'Shield Block' },
  dodge: { key: 'dodge', label: 'Slip / Evade' },
  counter_strike: { key: 'counter_strike', label: 'Counter-Strike / Opposition (Indes / Suriage / Slip-Cross)' },
  stop_hit: { key: 'stop_hit', label: 'Stop-Hit / Trade (Double-Hit Risk!)' },
  crash_clinch: { key: 'crash_clinch', label: 'Crash Inside (Clinch)' },
  none: { key: 'none', label: 'No Defense / Caught' }
};

export const MELEE_FOOTWORK_INTENTS = {
  hold: { key: 'hold', label: 'Hold Ground' },
  give_ground: { key: 'give_ground', label: 'Give Ground (+Def, Step Back)' },
  step_in: { key: 'step_in', label: 'Step In / Circle (+Counter)' }
};

export const MELEE_COMMITMENT_PRESETS = {
  snap: { key: 'snap', label: 'Snap / Fast', telegraph: 0.10 },
  balanced: { key: 'balanced', label: 'Balanced', telegraph: 0.35 },
  heavy: { key: 'heavy', label: 'Heavy / Committed', telegraph: 0.75 }
};

export const MELEE_TARGET_REGIONS = {
  torso: { key: 'torso', label: 'Torso / Center', xCm: 0, yCm: 33 },
  head: { key: 'head', label: 'Head / Face', xCm: 0, yCm: 71 },
  neck: { key: 'neck', label: 'Neck / Throat', xCm: 0, yCm: 57 },
  arm: { key: 'arm', label: 'Weapon Arm', xCm: 20, yCm: 28 },
  hand_wrist: { key: 'hand_wrist', label: 'Weapon Hand / Wrist (Kote / Defang)', xCm: 22, yCm: 14 },
  armor_gap: { key: 'armor_gap', label: 'Armor Gap (Visor / Throat / Armpit)', xCm: 0, yCm: 57 },
  pelvis: { key: 'pelvis', label: 'Abdomen / Groin', xCm: 0, yCm: 4 },
  leg: { key: 'leg', label: 'Lead Leg / Thigh', xCm: 10, yCm: -24 }
};

export function normalizeCombatantMeleeState(char, clockSec = 0) {
  if (!char) return null;
  if (!char.meleeState || typeof char.meleeState !== 'object') {
    char.meleeState = {};
  }
  const ms = char.meleeState;
  if (!ms.guard || !MELEE_GUARDS[ms.guard]) ms.guard = 'neutral';
  if (!ms.gripMode || !MELEE_GRIP_MODES[ms.gripMode]) ms.gripMode = 'standard';
  const recent = Array.isArray(ms.recentDefenses)
    ? ms.recentDefenses.filter((t) => Number.isFinite(t) && (clockSec - t) >= -0.05 && (clockSec - t) <= 1.8)
    : [];
  ms.recentDefenses = recent;
  if (ms.counterOpening && (ms.counterOpening.expiresAtSec ?? 0) <= clockSec) {
    ms.counterOpening = null;
  }
  if (ms.initiative && (ms.initiative.expiresAtSec ?? 0) <= clockSec) {
    ms.initiative = null;
  }
  if (ms.contactState && ((ms.contactState.expiresAtSec ?? 0) <= clockSec || char.medical?.consciousness !== 'conscious')) {
    ms.contactState = null;
  }
  return ms;
}

export function setCombatantGuard(char, { guard = null, gripMode = null, weapon = null, clockSec = 0 } = {}) {
  const ms = normalizeCombatantMeleeState(char, clockSec);
  if (!ms) return null;
  if (guard && MELEE_GUARDS[guard]) ms.guard = guard;
  if (gripMode && MELEE_GRIP_MODES[gripMode]) {
    const avail = weapon ? getAvailableGripsForWeapon(weapon) : Object.keys(MELEE_GRIP_MODES);
    ms.gripMode = avail.includes(gripMode) ? gripMode : 'standard';
  }
  return ms;
}

export function establishMeleeContact({ charA, charB, mode = 'blade_bind', pressure = 'neutral', advantageId = null, clockSec = 0 } = {}) {
  if (!charA || !charB) return null;
  const msA = normalizeCombatantMeleeState(charA, clockSec);
  const msB = normalizeCombatantMeleeState(charB, clockSec);
  const exp = Math.round((clockSec + 4.5) * 100) / 100;
  const press = (pressure === 'hard' || pressure === 'soft') ? pressure : 'neutral';
  msA.contactState = { partnerId: charB.id, mode, pressure: press, advantageId, expiresAtSec: exp };
  msB.contactState = { partnerId: charA.id, mode, pressure: press, advantageId, expiresAtSec: exp };
  return msA.contactState;
}

export function clearMeleeContact(charA, charB = null) {
  if (charA?.meleeState?.contactState) {
    if (!charB || charA.meleeState.contactState.partnerId === charB.id) {
      charA.meleeState.contactState = null;
    }
  }
  if (charB?.meleeState?.contactState) {
    if (!charA || charB.meleeState.contactState.partnerId === charA.id) {
      charB.meleeState.contactState = null;
    }
  }
}

export function recordDefenseEvent(char, clockSec = 0) {
  const ms = normalizeCombatantMeleeState(char, clockSec);
  if (!ms) return;
  ms.recentDefenses.push(clockSec);
  if (ms.recentDefenses.length > 5) ms.recentDefenses = ms.recentDefenses.slice(-5);
}

export function grantCounterOpening(char, againstId, clockSec = 0, label = 'Counter-Opening') {
  const ms = normalizeCombatantMeleeState(char, clockSec);
  if (!ms) return;
  ms.counterOpening = {
    againstId: againstId || null,
    label,
    expiresAtSec: Math.round((clockSec + 2.5) * 100) / 100
  };
  ms.initiative = {
    againstId: againstId || null,
    expiresAtSec: Math.round((clockSec + 3.0) * 100) / 100
  };
}

export function grantInitiative(char, againstId, clockSec = 0) {
  const ms = normalizeCombatantMeleeState(char, clockSec);
  if (!ms) return;
  ms.initiative = {
    againstId: againstId || null,
    expiresAtSec: Math.round((clockSec + 3.0) * 100) / 100
  };
}

/**
 * Check if moving a combatant from (x, y) by vector (dx, dy) is blocked by any solid obstacle.
 */
export function checkObstacleStep(xM, yM, dxM, dyM, obstacles = []) {
  const len = Math.hypot(dxM, dyM);
  if (len < 0.02) return { blocked: false, clampedX: xM, clampedY: yM, hitLabel: '' };
  if (!Array.isArray(obstacles) || obstacles.length === 0) {
    return {
      blocked: false,
      clampedX: Math.round((xM + dxM) * 100) / 100,
      clampedY: Math.round((yM + dyM) * 100) / 100,
      hitLabel: ''
    };
  }
  let nearest = null;
  for (const obs of obstacles) {
    const isect = intersectObstacleRay(xM, yM, dxM, dyM, len + 0.25, obs);
    if (isect && isect.u <= 1.0 && (!nearest || isect.distanceM < nearest.distanceM)) {
      nearest = isect;
    }
  }
  if (!nearest) {
    return {
      blocked: false,
      clampedX: Math.round((xM + dxM) * 100) / 100,
      clampedY: Math.round((yM + dyM) * 100) / 100,
      hitLabel: ''
    };
  }
  const safeDist = Math.max(0, nearest.distanceM - 0.28);
  const ux = dxM / len;
  const uy = dyM / len;
  return {
    blocked: safeDist < len * 0.45,
    clampedX: Math.round((xM + ux * safeDist) * 100) / 100,
    clampedY: Math.round((yM + uy * safeDist) * 100) / 100,
    hitLabel: nearest.label || 'Obstacle'
  };
}

export function applyMapStep(char, dxM, dyM, obstacles = []) {
  if (!char?.pos) return { movedM: 0, blocked: false, hitLabel: '' };
  const x0 = char.pos.xM || 0;
  const y0 = char.pos.yM || 0;
  const res = checkObstacleStep(x0, y0, dxM, dyM, obstacles);
  const movedM = Math.round(Math.hypot(res.clampedX - x0, res.clampedY - y0) * 100) / 100;
  char.pos.xM = res.clampedX;
  char.pos.yM = res.clampedY;
  return { movedM, blocked: res.blocked, hitLabel: res.hitLabel };
}

/**
 * Move defender laterally (circling offline) + slightly inward around the attacker,
 * trying the opposite lateral side if the first is blocked by a wall, and re-facing attacker.
 */
function applyCircleStep(defender, attacker, sit, { latM = 0.55, inM = 0.25 } = {}, obstacles = []) {
  if (!defender?.pos || !attacker?.pos) return { movedM: 0, blocked: false, hitLabel: '' };
  const curDist = Math.hypot(defender.pos.xM - attacker.pos.xM, defender.pos.yM - attacker.pos.yM);
  const safeInM = curDist > 0.72 ? Math.min(inM, curDist - 0.58) : 0;
  const dx1 = -sit.uy * latM - sit.ux * safeInM;
  const dy1 = sit.ux * latM - sit.uy * safeInM;
  const try1 = checkObstacleStep(defender.pos.xM, defender.pos.yM, dx1, dy1, obstacles);
  let chosen = try1;
  if (try1.blocked) {
    const dx2 = sit.uy * latM - sit.ux * safeInM;
    const dy2 = -sit.ux * latM - sit.uy * safeInM;
    const try2 = checkObstacleStep(defender.pos.xM, defender.pos.yM, dx2, dy2, obstacles);
    if (!try2.blocked) chosen = try2;
  }
  const movedM = Math.round(Math.hypot(chosen.clampedX - defender.pos.xM, chosen.clampedY - defender.pos.yM) * 100) / 100;
  defender.pos.xM = chosen.clampedX;
  defender.pos.yM = chosen.clampedY;
  // Re-face toward attacker after cutting the angle
  const az = ((Math.atan2(attacker.pos.xM - defender.pos.xM, attacker.pos.yM - defender.pos.yM) * 180) / Math.PI + 360) % 360;
  defender.pos.facingDeg = Math.round(az);
  return { movedM, blocked: chosen.blocked, hitLabel: chosen.hitLabel };
}

/**
 * Analyze the full multi-fighter 2D map situation between Acting Fighter and Target:
 * measure band, flank/rear arc, wall cornering, defense overload, allied crowding,
 * active clinch status, and initiative/counter-opening tempo.
 */
export function analyzeMeleeSituation({
  db,
  attacker,
  defender,
  atkWeapon,
  defWeapon,
  attackMode = 'thrust',
  swingClock = '1:30',
  targetRegion = 'torso',
  footworkIntent = 'hold',
  techniqueKey = 'standard',
  defTechKey = 'standard_def'
}) {
  const clockSec = db?.clock || 0;
  const obstacles = db?.map?.obstacles || [];
  const clinches = db?.map?.meleeClinches || [];
  const combatants = db?.combatants || [];

  const atkMs = normalizeCombatantMeleeState(attacker, clockSec);
  const defMs = normalizeCombatantMeleeState(defender, clockSec);
  const atkGuard = atkMs?.guard || 'neutral';
  const defGuard = defMs?.guard || 'neutral';
  const atkAvailGrips = getAvailableGripsForWeapon(atkWeapon);
  const defAvailGrips = getAvailableGripsForWeapon(defWeapon);
  const atkGrip = atkAvailGrips.includes(atkMs?.gripMode) ? atkMs.gripMode : 'standard';
  const defGrip = defAvailGrips.includes(defMs?.gripMode) ? defMs.gripMode : 'standard';
  if (atkMs && atkMs.gripMode !== atkGrip) atkMs.gripMode = atkGrip;
  if (defMs && defMs.gripMode !== defGrip) defMs.gripMode = defGrip;

  let distanceM = null;
  let ux = 1;
  let uy = 0;
  let aspect = 'front';
  let arcKind = 'frontal';
  let arcAngleDeg = 0;
  if (attacker?.pos && defender?.pos && attacker.id !== defender.id) {
    const geo = computeShooterTargetGeometry(attacker, defender);
    distanceM = geo.exactRangeM;
    aspect = geo.aspect || 'front';
    const dx = defender.pos.xM - attacker.pos.xM;
    const dy = defender.pos.yM - attacker.pos.yM;
    const d = Math.hypot(dx, dy) || 1;
    ux = dx / d;
    uy = dy / d;

    // Incoming azimuth from attacker to defender vs defender facingDeg (0=+Y North, 90=+X East)
    const fromAtkAz = ((Math.atan2(attacker.pos.xM - defender.pos.xM, attacker.pos.yM - defender.pos.yM) * 180) / Math.PI + 360) % 360;
    const defFacing = Number.isFinite(defender.pos.facingDeg) ? defender.pos.facingDeg : 0;
    const signed = (((defFacing - fromAtkAz) + 540) % 360) - 180;
    arcAngleDeg = Math.round(Math.abs(signed));
    const defTechSpec = MELEE_DEF_TECHNIQUES[defTechKey] || MELEE_DEF_TECHNIQUES.standard_def;
    const flankThreshold = defTechSpec.widerFlankCoverDeg || 55;
    if (arcAngleDeg > 125) arcKind = 'rear';
    else if (arcAngleDeg > flankThreshold) arcKind = 'flank';
    else arcKind = 'frontal';
  }

  // Measure band classification (includes Extended / Langenort reach bonus)
  const atkGuardSpec = MELEE_GUARDS[atkGuard] || MELEE_GUARDS.neutral;
  const defGuardSpec = MELEE_GUARDS[defGuard] || MELEE_GUARDS.neutral;
  const reachMin = atkWeapon?.reachMinM ?? 0.2;
  const reachMax = (atkWeapon?.reachMaxM ?? 1.0) + (atkGuardSpec.reachAddM || 0);
  const defReachMax = (defWeapon?.reachMaxM ?? 1.0) + (defGuardSpec.reachAddM || 0);
  let measureBand = 'sweet_spot';
  let measureLabel = 'Sweet Spot';
  if (Number.isFinite(distanceM)) {
    if (distanceM <= 0.72) {
      measureBand = 'clinch_range';
      measureLabel = 'Clinch Range';
    } else if (distanceM < reachMin) {
      measureBand = 'inside_reach';
      measureLabel = 'Inside Min Reach';
    } else if (distanceM <= reachMax + 0.05) {
      measureBand = distanceM >= reachMax - 0.35 ? 'long_edge' : 'sweet_spot';
      measureLabel = measureBand === 'long_edge' ? 'Edge of Reach' : 'Sweet Spot';
    } else {
      measureBand = 'out_of_reach';
      measureLabel = 'Out of Reach';
    }
  }

  // Wall-behind / Cornered check for Defender (0.75 m straight behind engagement line)
  let defenderCornered = false;
  let corneredLabel = '';
  if (defender?.pos && Number.isFinite(distanceM)) {
    const backCheck = checkObstacleStep(defender.pos.xM, defender.pos.yM, ux * 0.75, uy * 0.75, obstacles);
    defenderCornered = backCheck.blocked;
    corneredLabel = backCheck.hitLabel;
  }

  // Multi-fighter Defense Overload (how many defenses defender already made in last 1.6 s)
  const overloadCount = defMs ? defMs.recentDefenses.length : 0;

  // Allied Swing Crowding: another combatant (not defender) within 1.15 m of attacker's lateral swing zone
  let crowdedSwing = false;
  if (attacker?.pos && defender?.pos && combatants.length > 2) {
    for (const other of combatants) {
      if (!other?.pos || other.id === attacker.id || other.id === defender.id) continue;
      if (other.medical?.consciousness === 'dead') continue;
      const dOther = Math.hypot(other.pos.xM - attacker.pos.xM, other.pos.yM - attacker.pos.yM);
      if (dOther <= 1.25) {
        crowdedSwing = true;
        break;
      }
    }
  }

  // Clinch status checks (shared clinch vs third-party exposed clinch!)
  const sharedClinch = areCombatantsClinchedTogether(clinches, attacker?.id, defender?.id);
  const defClinch = findCombatantClinch(clinches, defender?.id);
  const targetClinchedByOther = Boolean(defClinch && !sharedClinch);

  // Mutual Blade Bind / Hand-Trap Contact State (clears if distance opens > 1.75 m)
  let contactState = null;
  if (atkMs?.contactState && atkMs.contactState.partnerId === defender?.id) {
    if (Number.isFinite(distanceM) && distanceM > 1.75) {
      clearMeleeContact(attacker, defender);
    } else {
      contactState = atkMs.contactState;
    }
  }

  // Initiative & Counter-Opening checks (Vor / Nach / Indes)
  const atkCounter = atkMs?.counterOpening && (!atkMs.counterOpening.againstId || atkMs.counterOpening.againstId === defender?.id)
    ? atkMs.counterOpening
    : null;
  const defCounter = defMs?.counterOpening && (!defMs.counterOpening.againstId || defMs.counterOpening.againstId === attacker?.id)
    ? defMs.counterOpening
    : null;
  const atkHasInit = Boolean(atkMs?.initiative && (!atkMs.initiative.againstId || atkMs.initiative.againstId === defender?.id));
  const defHasInit = Boolean(defMs?.initiative && (!defMs.initiative.againstId || defMs.initiative.againstId === attacker?.id));
  const tempoState = atkCounter ? 'counter' : (atkHasInit && !defHasInit) ? 'vor' : (defHasInit && !atkHasInit) ? 'nach' : 'neutral';

  // Entry intercept risk: attacker is outside own reach (or trying to close) inside defender's longer reach
  const entryInterceptRisk = Boolean(
    Number.isFinite(distanceM) &&
    (defReachMax > reachMax + 0.20 || (defGuard === 'extended_guard' && defReachMax >= reachMax)) &&
    distanceM > reachMax &&
    distanceM <= defReachMax + 0.65
  );

  // Compile additive modifiers for computeMeleeProbabilities()
  let atkHitModPct = 0;
  let atkExactModPct = 0;
  let atkWindupMult = 1.0;
  let defModPct = 0;
  let dodgeModPct = 0;
  let defReactAddSec = 0;
  let parryBlocked = false;
  let shieldBlocked = false;
  const tags = [];

  if (contactState) {
    const modeLbl = contactState.mode === 'blade_bind' ? 'Blade Bind (Fühlen)' : 'Hand-Trap Contact';
    const pressLbl = contactState.pressure === 'hard' ? 'HARD pressure' : contactState.pressure === 'soft' ? 'SOFT pressure' : 'Neutral pressure';
    const advLbl = contactState.advantageId === attacker?.id ? `${attacker?.name} leverage` : contactState.advantageId === defender?.id ? `${defender?.name} leverage` : 'even leverage';
    tags.push(`In ${modeLbl}: ${pressLbl} (${advLbl})`);
  }

  const lineVsGuard = evaluateLineVsGuard({ guardKey: defGuard, attackMode, swingClock, targetRegion });
  if (defGuard !== 'neutral' && lineVsGuard.label) {
    tags.push(`${getStyleGuardLabel(defGuard, defender, defWeapon)}: ${lineVsGuard.label}`);
  }
  if (atkGrip !== 'standard') {
    tags.push(`${attacker?.name} Grip: ${getStyleGripLabel(atkGrip, attacker, atkWeapon)}`);
  }
  if (defGrip !== 'standard') {
    tags.push(`${defender?.name} Grip: ${getStyleGripLabel(defGrip, defender, defWeapon)}`);
  }

  if (arcKind === 'rear') {
    defReactAddSec += 0.26;
    defModPct -= 38;
    parryBlocked = true;
    shieldBlocked = true;
    tags.push(`Rear Blind Arc (${arcAngleDeg}°): No Parry/Shield`);
  } else if (arcKind === 'flank') {
    defReactAddSec += 0.11;
    defModPct -= 20;
    tags.push(`Flank Arc (${arcAngleDeg}°): -20% Def, +0.11s React`);
  }

  if (overloadCount >= 1) {
    const ovPen = Math.min(36, overloadCount * 16);
    const ovReact = Math.min(0.24, overloadCount * 0.09);
    defModPct -= ovPen;
    defReactAddSec += ovReact;
    tags.push(`Defense Overload (${overloadCount}× recent): -${ovPen}% Def`);
  }

  if (targetClinchedByOther) {
    defModPct -= 42;
    defReactAddSec += 0.20;
    parryBlocked = true;
    tags.push('Target Grappling Another Fighter (-42% Def, No Parry)');
  }

  const defMedCond = defender?.medical?.consciousness || 'conscious';
  if (defMedCond === 'unconscious' || defMedCond === 'dead') {
    tags.push('Defender Unconscious / Helpless (+38% Hit, No Defense)');
  } else if (defender?.medical?.paralyzed) {
    tags.push('Defender Paralyzed (+34% Hit, No Defense)');
  } else if (defMedCond === 'stunned') {
    tags.push('Defender Stunned (+26% Hit, Guard Dropped)');
  }

  if (atkCounter) {
    atkWindupMult *= 0.78;
    atkHitModPct += 10;
    defModPct -= 10;
    tags.push('Attacker Counter-Opening (-22% Wind-up, +10% Hit)');
  } else if (tempoState === 'vor') {
    atkHitModPct += 7;
    defReactAddSec += 0.06;
    tags.push('Attacker Holds Vor / Lead (+7% Hit, +0.06s Def Pressure)');
  } else if (tempoState === 'nach') {
    atkHitModPct -= 5;
    atkWindupMult *= 1.12;
    tags.push('Attacker in Nach / Back-Foot (-5% Hit, +12% Hesitation vs Vor)');
  }

  if (crowdedSwing && attackMode === 'swing') {
    tags.push('Crowded Space (-14% Wide Swing — Thrust Preferred)');
  }

  const effFootwork = (footworkIntent === 'give_ground' && defenderCornered) ? 'hold' : footworkIntent;
  if (defenderCornered) {
    dodgeModPct -= 10;
    tags.push(`Wall Behind Defender (${corneredLabel}): Cannot Give Ground`);
  } else if (effFootwork === 'give_ground') {
    defModPct += 9;
    dodgeModPct += 8;
    defReactAddSec -= 0.05;
    tags.push('Defender Giving Ground (+9% Def, Step Back)');
  } else if (effFootwork === 'step_in') {
    atkExactModPct -= 4;
    defModPct -= 4;
    tags.push('Defender Stepping In / Circling');
  }

  return {
    distanceM,
    ux,
    uy,
    aspect,
    arcKind,
    arcAngleDeg,
    measureBand,
    measureLabel,
    defenderCornered,
    corneredLabel,
    overloadCount,
    crowdedSwing,
    sharedClinch,
    targetClinchedByOther,
    atkCounter,
    defCounter,
    atkHasInit,
    defHasInit,
    tempoState,
    atkGuard,
    defGuard,
    atkGrip,
    defGrip,
    contactState,
    lineVsGuard,
    entryInterceptRisk,
    effectiveFootwork: effFootwork,
    tags,
    exchangeContext: {
      atkHitModPct,
      atkExactModPct,
      atkWindupMult,
      crowdedSwingPenPct: crowdedSwing ? 14 : 0,
      defModPct,
      dodgeModPct,
      defReactAddSec,
      parryBlocked,
      shieldBlocked,
      sharedClinch: Boolean(sharedClinch),
      targetClinchedByOther
    }
  };
}

/**
 * Compute live contested d100 odds for non-strike tactical exchanges:
 * - press_close: Measure & Initiative contest (Reach + Agility/Speed + Melee Skill + Guard + Cornering)
 * - beat_bind: Weapon bind / hand-trap contest (Skill + Strength + Parry Rating + Guard/Grip)
 * - crash_clinch: Clinch entry contest (Grapple Power + Distance + Guard + Cornering)
 * - bind_*: Indes Bind / Hand-Trap follow-ups weighted by Hard vs Soft pressure & leverage
 */
export function evaluateTacticalClashOdds({
  sit,
  effAtk,
  effDef,
  atkWeapon,
  defWeapon,
  leadAction = 'press_close',
  responseMode = 'parry',
  defTechKey = 'standard_def'
}) {
  const atkStyles = getCombatantStyleModifiers(effAtk);
  const defTechSpec = MELEE_DEF_TECHNIQUES[defTechKey] || MELEE_DEF_TECHNIQUES.standard_def;
  const atkG = MELEE_GUARDS[sit?.atkGuard || 'neutral'] || MELEE_GUARDS.neutral;
  const defG = MELEE_GUARDS[sit?.defGuard || 'neutral'] || MELEE_GUARDS.neutral;
  const atkGrip = MELEE_GRIP_MODES[sit?.atkGrip || 'standard'] || MELEE_GRIP_MODES.standard;
  const defGrip = MELEE_GRIP_MODES[sit?.defGrip || 'standard'] || MELEE_GRIP_MODES.standard;

  if (leadAction && leadAction.startsWith('bind_')) {
    const cs = sit?.contactState;
    const isBlade = cs ? cs.mode === 'blade_bind' : Boolean(atkWeapon && atkWeapon.id !== 'mwpn_unarmed');
    const atkScore = (effAtk?.meleeSkill ?? 5) * 5.5 + (effAtk?.strength ?? 5) * 3.5 + (atkG.bindModPct || 0) * 0.6 + (atkGrip.bindModPct || 0) * 0.6 + (atkStyles.bindBonusPct || 0);
    const defScore = (effDef?.meleeSkill ?? 5) * 5.5 + (effDef?.strength ?? 5) * 3.5 + (defG.bindModPct || 0) * 0.6 + (defGrip.bindModPct || 0) * 0.6;
    const press = cs?.pressure || 'neutral';
    const hasLev = Boolean(cs && cs.advantageId === effAtk?.id);
    let matchupBonus = 0;
    let hint = '';
    if (leadAction === 'bind_wind') {
      matchupBonus = (hasLev ? 14 : 0) + (press === 'soft' ? 6 : 0);
      hint = hasLev ? '+14% Leverage' : 'Contest Leverage';
    } else if (leadAction === 'bind_disengage') {
      matchupBonus = press === 'hard' ? 18 : press === 'soft' ? -6 : 4;
      hint = press === 'hard' ? '+18% Beats Hard Pressure' : 'Slip Under';
    } else if (leadAction === 'bind_wrap') {
      matchupBonus = (sit?.defGuard === 'high_guard' || sit?.defGuard === 'hanging_guard') ? 16 : 6;
      hint = (sit?.defGuard === 'high_guard' || sit?.defGuard === 'hanging_guard') ? '+16% Wraps High Cover' : 'Double Around';
    } else if (leadAction === 'bind_slice') {
      matchupBonus = press === 'soft' ? 18 : press === 'hard' ? -6 : 6;
      hint = press === 'soft' ? '+18% Punishes Soft Bind' : 'Wrist / Arm Slice';
    } else if (leadAction === 'bind_clinch') {
      const pAtk = computeGrapplePower(effAtk);
      const pDef = computeGrapplePower(effDef);
      const pct = Math.round(clamp(62 + (pAtk - pDef) * 0.8 + (atkG.grappleEntryModPct || 0) - (defG.clinchDefBonusPct || 0) + (hasLev ? 10 : 0), 18, 94));
      return {
        pct,
        label: `${isBlade ? 'Bind → Ringen Clinch' : 'Hand-Trap → Plum Clinch'}: ${pct}% Entry`,
        contested: responseMode !== 'none'
      };
    }
    const pct = Math.round(clamp(50 + (atkScore - defScore) * 0.75 + matchupBonus + (sit?.atkCounter ? 8 : 0), 14, 94));
    const actShort = MELEE_LEAD_ACTIONS[leadAction]?.label || leadAction;
    return {
      pct,
      label: `${actShort}: ${pct}% Win (${hint})`,
      contested: responseMode !== 'none'
    };
  }

  if (leadAction === 'beat_bind') {
    const atkScore = (effAtk?.meleeSkill ?? 5) * 6 + (effAtk?.strength ?? 5) * 4 + (atkWeapon?.parryRating ?? 0.5) * 18 + (atkG.bindModPct || 0) + (atkGrip.bindModPct || 0);
    const defScore = (effDef?.meleeSkill ?? 5) * 6 + (effDef?.strength ?? 5) * 4 + (defWeapon?.parryRating ?? 0.5) * 18 + (defG.bindModPct || 0) + (defGrip.bindModPct || 0);
    const pct = Math.round(clamp(52 + (atkScore - defScore) * 0.9 + (sit?.atkHasInit ? 8 : 0) + (sit?.atkCounter ? 10 : 0) + (atkStyles.bindBonusPct || 0), 12, 94));
    const isUnarmed = !atkWeapon || atkWeapon.id === 'mwpn_unarmed';
    return {
      pct,
      label: `${isUnarmed ? 'Hand-Trap Contest' : 'Weapon Bind Contest'}: ${pct}% Win (Skill + Str + Guard/Grip Leverage)`,
      contested: responseMode !== 'none'
    };
  }

  if (leadAction === 'crash_clinch') {
    const pAtk = computeGrapplePower(effAtk);
    const pDef = computeGrapplePower(effDef);
    const distPen = Number.isFinite(sit?.distanceM) && sit.distanceM > 1.6 ? Math.round((sit.distanceM - 1.6) * 18) : 0;
    const clinchDefPen = (defTechSpec.clinchDefModPct || 0) + (defG.clinchDefBonusPct || 0);
    const pct = Math.round(clamp(54 + (pAtk - pDef) * 0.85 + (atkG.grappleEntryModPct || 0) - distPen - clinchDefPen + (sit?.defenderCornered ? 15 : 0) + (sit?.atkHasInit ? 8 : 0), 8, 92));
    return {
      pct,
      label: `Crash to Clinch: ${pct}% Entry (Power ${pAtk} vs ${pDef}${distPen > 0 ? ', -' + distPen + '% Dist' : ''})`,
      contested: responseMode !== 'none'
    };
  }

  // press_close: Contested Measure & Initiative roll
  const atkReach = (atkWeapon?.reachMaxM ?? 0.9) + (atkG.reachAddM || 0);
  const defReach = (defWeapon?.reachMaxM ?? 0.9) + (defG.reachAddM || 0);
  const atkAgi = effAtk?.agility ?? 5;
  const defAgi = effDef?.agility ?? 5;
  const atkSkill = effAtk?.meleeSkill ?? effAtk?.skill ?? 5;
  const defSkill = effDef?.meleeSkill ?? effDef?.skill ?? 5;
  const atkMoveMult = effAtk?._medCaps?.encumbrance?.moveEncMult ?? 1.0;
  const defMoveMult = effDef?._medCaps?.encumbrance?.moveEncMult ?? 1.0;

  const reachTerm = (atkReach - defReach) * 14;
  const agiTerm = (atkAgi - defAgi) * 4.2 + (atkMoveMult - defMoveMult) * 18;
  const skillTerm = (atkSkill - defSkill) * 3.8;
  const stylePress = Math.round(((atkStyles.interceptBonusPct || 0) + (atkG.interceptBonusPct || 0) - (defG.interceptBonusPct || 0)) * 0.5);
  const initTerm = sit?.atkCounter ? 12 : (sit?.atkHasInit ? 6 : (sit?.defHasInit ? -6 : 0));
  const fwTerm = sit?.defenderCornered ? 14 : (sit?.effectiveFootwork === 'give_ground' ? -8 : 0);
  const pct = responseMode === 'none'
    ? 95
    : Math.round(clamp(50 + reachTerm + agiTerm + skillTerm + stylePress + initTerm + fwTerm, 10, 92));

  const clashMode = sit?.effectiveFootwork === 'step_in'
    ? 'Mutual Press (Initiative Clash)'
    : sit?.effectiveFootwork === 'give_ground'
      ? 'Press vs Give Ground'
      : 'Press Measure & Initiative (Vor)';
  return {
    pct,
    label: `${clashMode}: ${pct}% Lead Seizes Vor (Reach + Agi + Skill + Guard${sit?.entryInterceptRisk ? ' • Entry Intercept Risk!' : ''})`,
    contested: responseMode !== 'none'
  };
}

/**
 * Resolve a complete fluid melee exchange including footwork shifts on the 2D map,
 * initiative/counter-opening transitions, Beat/Bind, Press/Close Entry Intercepts,
 * Stop-Hit / Simultaneous Double Hits, and Crash-to-Clinch entries.
 */
export function resolveDynamicMeleeExchange({
  db,
  attacker,
  defender,
  effAtk,
  effDef,
  atkWeapon,
  atkShield = null,
  defWeapon,
  defShield,
  leadAction = 'strike',
  attackMode = 'thrust',
  swingClock = '1:30',
  commitment = 'balanced',
  telegraphOverride = null,
  targetRegion = 'torso',
  aimXCm = 0,
  aimYCm = 33,
  responseMode = 'parry',
  footworkIntent = 'hold',
  techniqueKey = 'standard',
  defTechKey = 'standard_def',
  d100Atk = null,
  d100Def = null,
  visibility = null,
  motion = null,
  terrain = null,
  rng = Math.random
}) {
  const clockSec = db?.clock || 0;
  const obstacles = db?.map?.obstacles || [];
  const techSpec = MELEE_TECHNIQUES[techniqueKey] || MELEE_TECHNIQUES.standard;
  const defTechSpec = MELEE_DEF_TECHNIQUES[defTechKey] || MELEE_DEF_TECHNIQUES.standard_def;
  const atkMsPre = normalizeCombatantMeleeState(attacker, clockSec);
  const defMsPre = normalizeCombatantMeleeState(defender, clockSec);
  const atkGripMode = atkMsPre?.gripMode || 'standard';
  const defGripMode = defMsPre?.gripMode || 'standard';
  const effAtkWeapon = resolveWeaponForTechnique({ baseWeapon: atkWeapon, shield: atkShield, techniqueKey: techSpec.key, gripMode: atkGripMode });
  const effDefWeapon = resolveWeaponForTechnique({ baseWeapon: defWeapon, shield: defShield, techniqueKey: 'standard', gripMode: defGripMode });
  const effAtkMode = techSpec.attackModeLock || attackMode;
  const commitSpec = MELEE_COMMITMENT_PRESETS[commitment] || MELEE_COMMITMENT_PRESETS.balanced;
  const telegraph = Number.isFinite(telegraphOverride) ? clamp(telegraphOverride, 0, 1) : commitSpec.telegraph;
  const feint = leadAction === 'feint_strike';

  const sit = analyzeMeleeSituation({
    db,
    attacker,
    defender,
    atkWeapon: effAtkWeapon,
    defWeapon: effDefWeapon,
    attackMode: effAtkMode,
    swingClock,
    targetRegion: targetRegion || techSpec.defaultRegion || 'torso',
    footworkIntent,
    techniqueKey: techSpec.key,
    defTechKey: defTechSpec.key
  });

  // Auto-face engaged fighters unless defender was struck from blind rear
  if (attacker?.pos && defender?.pos && Number.isFinite(sit.distanceM)) {
    const atkAz = ((Math.atan2(defender.pos.xM - attacker.pos.xM, defender.pos.yM - attacker.pos.yM) * 180) / Math.PI + 360) % 360;
    attacker.pos.facingDeg = Math.round(atkAz);
    if (sit.arcKind !== 'rear' && responseMode !== 'none') {
      defender.pos.facingDeg = Math.round((atkAz + 180) % 360);
    }
  }

  const moveNotes = [];
  let recommendSwap = false;
  let enteredClinch = null;

  // --- 1. PRESS & CLOSE DISTANCE (Contested Measure & Initiative Roll) ---
  if (leadAction === 'press_close') {
    const clash = evaluateTacticalClashOdds({ sit, effAtk, effDef, atkWeapon: effAtkWeapon, defWeapon, leadAction, responseMode, defTechKey: defTechSpec.key });
    const roll = Number.isFinite(d100Atk) ? Math.round(d100Atk) : (Math.floor(rng() * 100) + 1);
    const leadWon = responseMode === 'none' || roll <= clash.pct;

    const targetGap = Math.max(0.55, (atkWeapon?.reachMinM || 0.3) + 0.15);
    const stepM = Math.min(0.85, Math.max(0.45, (sit.distanceM || 1.5) - targetGap));

    if (leadWon) {
      const atkStep = applyMapStep(attacker, sit.ux * stepM, sit.uy * stepM, obstacles);
      if (atkStep.movedM > 0.05) moveNotes.push(`${attacker.name} closed ${atkStep.movedM.toFixed(2)}m`);
      if (sit.effectiveFootwork === 'give_ground') {
        const defStep = applyMapStep(defender, sit.ux * 0.45, sit.uy * 0.45, obstacles);
        moveNotes.push(defStep.blocked
          ? `${defender.name} backed into ${defStep.hitLabel} (cornered!)`
          : `${defender.name} forced back ${defStep.movedM.toFixed(2)}m`);
      } else if (sit.effectiveFootwork === 'step_in') {
        const defStep = applyCircleStep(defender, attacker, sit, { latM: 0.45, inM: 0.35 }, obstacles);
        if (defStep.movedM > 0.05) moveNotes.push(`${defender.name} circled/stepped in ${defStep.movedM.toFixed(2)}m`);
      }
    } else {
      // Opponent won the Measure / Initiative contest!
      if (sit.effectiveFootwork === 'step_in') {
        const defStep = applyCircleStep(defender, attacker, sit, { latM: 0.55, inM: Math.min(0.65, stepM) }, obstacles);
        const atkStep = applyMapStep(attacker, sit.ux * 0.35, sit.uy * 0.35, obstacles);
        if (defStep.movedM > 0.05) moveNotes.push(`${defender.name} cut angle & beat ${attacker.name} (${defStep.movedM.toFixed(2)}m)`);
        if (atkStep.movedM > 0.05) moveNotes.push(`${attacker.name} advanced ${atkStep.movedM.toFixed(2)}m`);
      } else if (sit.effectiveFootwork === 'give_ground') {
        const atkStep = applyMapStep(attacker, sit.ux * 0.45, sit.uy * 0.45, obstacles);
        const defStep = applyMapStep(defender, sit.ux * 0.70, sit.uy * 0.70, obstacles);
        if (atkStep.movedM > 0.05) moveNotes.push(`${attacker.name} pressed ${atkStep.movedM.toFixed(2)}m`);
        moveNotes.push(defStep.blocked
          ? `${defender.name} hit ${defStep.hitLabel} (cornered!)`
          : `${defender.name} kept distance cleanly (${defStep.movedM.toFixed(2)}m back)`);
      } else {
        const atkStep = applyMapStep(attacker, sit.ux * 0.35, sit.uy * 0.35, obstacles);
        if (atkStep.movedM > 0.05) moveNotes.push(`${attacker.name} checked after ${atkStep.movedM.toFixed(2)}m`);
      }
    }

    // Entry Intercept check if defender has longer reach or chooses Stop-Hit!
    if ((sit.entryInterceptRisk || responseMode === 'stop_hit') && responseMode !== 'none' && defWeapon) {
      const interceptProbs = computeMeleeProbabilities({
        attacker: effDef,
        defender: effAtk,
        atkWeapon: defWeapon,
        defWeapon: atkWeapon,
        defShield: null,
        attackMode: defWeapon.thrust ? 'thrust' : 'swing',
        defenseMode: 'dodge',
        telegraph: 0.25,
        feint: false,
        distanceM: Math.min(defWeapon.reachMaxM, sit.distanceM ?? defWeapon.reachMaxM),
        defCaps: effAtk?._medCaps,
        visibility,
        motion,
        terrain
      });
      const intEx = resolveMeleeExchange({
        probs: interceptProbs,
        aimXCm: 0,
        aimYCm: 33,
        swingClock: '1:30',
        targetAspect: 'front',
        defShield: null,
        d100Atk: d100Def,
        d100Def: d100Atk,
        rng
      });
      const hitCloser = intEx.outcome === 'clean_hit' || intEx.outcome === 'deflected_hit';
      if (hitCloser) {
        grantInitiative(defender, attacker.id, clockSec);
        recommendSwap = true;
      } else if (leadWon) {
        grantInitiative(attacker, defender.id, clockSec);
      } else {
        grantInitiative(defender, attacker.id, clockSec);
        recommendSwap = true;
      }
      return {
        kind: hitCloser ? 'entry_intercept_hit' : (leadWon ? 'press_closed' : 'press_checked'),
        situation: sit,
        summary: hitCloser
          ? `ENTRY INTERCEPT! ${defender.name} caught ${attacker.name} closing in! ${intEx.summary}`
          : leadWon
            ? `MEASURE WON (d100 ${roll} <= ${clash.pct}%) — ${attacker.name} closed past ${defender.name}'s check & seized Initiative!`
            : `MEASURE CHECKED (d100 ${roll} > ${clash.pct}%) — ${defender.name} controlled the distance & seized Initiative!`,
        moveNotes,
        recommendSwap,
        enteredClinch: null,
        primaryHit: null,
        counterHit: hitCloser ? { attacker: defender, defender: attacker, weapon: defWeapon, probs: interceptProbs, exchange: intEx } : null
      };
    }

    if (leadWon) {
      grantInitiative(attacker, defender.id, clockSec);
      return {
        kind: 'press_closed',
        situation: sit,
        summary: `MEASURE WON (d100 ${roll} <= ${clash.pct}%) — ${attacker.name} took space & seized Initiative!`,
        moveNotes,
        recommendSwap: false,
        enteredClinch: null,
        primaryHit: null,
        counterHit: null
      };
    }
    grantInitiative(defender, attacker.id, clockSec);
    return {
      kind: 'press_checked',
      situation: sit,
      summary: `MEASURE LOST (d100 ${roll} > ${clash.pct}%) — ${defender.name} beat ${attacker.name} to the line & seized Initiative!`,
      moveNotes,
      recommendSwap: true,
      enteredClinch: null,
      primaryHit: null,
      counterHit: null
    };
  }

  // --- 2. BEAT / BIND WEAPON / HAND-TRAP ---
  if (leadAction === 'beat_bind') {
    const clash = evaluateTacticalClashOdds({ sit, effAtk, effDef, atkWeapon: effAtkWeapon, defWeapon: effDefWeapon, leadAction, responseMode, defTechKey: defTechSpec.key });
    const bindPct = clash.pct;
    const roll = Number.isFinite(d100Atk) ? Math.round(d100Atk) : (Math.floor(rng() * 100) + 1);
    const won = responseMode === 'none' || roll <= bindPct;
    const isBladeContact = Boolean(effAtkWeapon && effAtkWeapon.id !== 'mwpn_unarmed' && effDefWeapon && effDefWeapon.id !== 'mwpn_unarmed');

    if (won) {
      attacker.meleePrep = {
        type: 'bind',
        targetId: defender.id,
        expiresAtClockSec: Math.round((clockSec + MELEE_PREP_PRESETS.bind.ttlSec) * 100) / 100
      };
      const defStrDiff = (effDef?.strength ?? 5) - (effAtk?.strength ?? 5);
      const pressure = defStrDiff >= 2 ? 'hard' : defStrDiff <= -2 ? 'soft' : (rng() < 0.5 ? 'hard' : 'soft');
      establishMeleeContact({
        charA: attacker,
        charB: defender,
        mode: isBladeContact ? 'blade_bind' : 'hand_trap',
        pressure,
        advantageId: attacker.id,
        clockSec
      });
      grantInitiative(attacker, defender.id, clockSec);
      const step = applyMapStep(attacker, sit.ux * 0.4, sit.uy * 0.4, obstacles);
      if (step.movedM > 0.05) moveNotes.push(`Stepped in ${step.movedM.toFixed(2)}m`);
      return {
        kind: 'beat_won',
        situation: sit,
        summary: `${isBladeContact ? 'BLADE BIND' : 'HAND-TRAP'} WON (d100 ${roll} <= ${bindPct}%) — ${attacker.name} controls contact (${pressure.toUpperCase()} pressure, -18% Parry) & holds Vor! Bind follow-ups unlocked.`,
        moveNotes,
        recommendSwap: false,
        enteredClinch: null,
        primaryHit: null,
        counterHit: null
      };
    }
    clearMeleeContact(attacker, defender);
    if (sit.effectiveFootwork === 'step_in') {
      const cStep = applyCircleStep(defender, attacker, sit, { latM: 0.55, inM: 0.25 }, obstacles);
      if (cStep.movedM > 0.05) moveNotes.push(`${defender.name} circled offline ${cStep.movedM.toFixed(2)}m`);
    }
    grantCounterOpening(defender, attacker.id, clockSec, 'Counter-Opening (Disengaged Bind)');
    recommendSwap = true;
    return {
      kind: 'beat_failed',
      situation: sit,
      summary: `BIND DISENGAGED (d100 ${roll} > ${bindPct}%) — ${defender.name} slipped the beat and gained a Counter-Opening!`,
      moveNotes,
      recommendSwap: true,
      enteredClinch: null,
      primaryHit: null,
      counterHit: null
    };
  }

  // --- 2B. INDES BIND / HAND-TRAP FOLLOW-UPS (Winden, Durchwechseln, Duplieren, Schnitt, Crash to Clinch) ---
  if (leadAction && leadAction.startsWith('bind_')) {
    const clash = evaluateTacticalClashOdds({ sit, effAtk, effDef, atkWeapon: effAtkWeapon, defWeapon: effDefWeapon, leadAction, responseMode, defTechKey: defTechSpec.key });
    const roll = Number.isFinite(d100Atk) ? Math.round(d100Atk) : (Math.floor(rng() * 100) + 1);
    const won = responseMode === 'none' || roll <= clash.pct;
    clearMeleeContact(attacker, defender);

    if (leadAction === 'bind_clinch') {
      if (won) {
        enteredClinch = createClinchBetween({ db, controllerId: attacker.id, targetId: defender.id, position: roll <= Math.round(clash.pct * 0.4) ? 'standing_dom' : 'standing_tieup' });
        return {
          kind: 'clinch_entered',
          situation: sit,
          summary: `BIND → CLINCH ENTRY (d100 ${roll} <= ${clash.pct}%) — ${attacker.name} crashed straight from contact into Clinch!`,
          moveNotes: ['Transitioned directly from Bind/Hand-Trap into clinch spacing'],
          recommendSwap: false,
          enteredClinch,
          primaryHit: null,
          counterHit: null
        };
      }
      grantCounterOpening(defender, attacker.id, clockSec, 'Counter-Opening (Stuffed Bind Clinch)');
      return {
        kind: 'clinch_stuffed',
        situation: sit,
        summary: `BIND CLINCH STUFFED (d100 ${roll} > ${clash.pct}%) — ${defender.name} cleared contact & gained Counter-Opening!`,
        moveNotes,
        recommendSwap: true,
        enteredClinch: null,
        primaryHit: null,
        counterHit: null
      };
    }

    if (!won) {
      grantCounterOpening(defender, attacker.id, clockSec, 'Counter-Opening (Countered in Bind)');
      return {
        kind: 'bind_countered',
        situation: sit,
        summary: `BIND FOLLOW-UP READ & DEFEATED (d100 ${roll} > ${clash.pct}%) — ${defender.name} felt the motion (Fühlen) and seized Counter-Opening!`,
        moveNotes,
        recommendSwap: true,
        enteredClinch: null,
        primaryHit: null,
        counterHit: null
      };
    }

    // Won the Indes Bind follow-up -> immediate clean strike from contact!
    const bindMode = (leadAction === 'bind_wind' || leadAction === 'bind_disengage') && effAtkWeapon?.thrust ? 'thrust' : (effAtkWeapon?.swing ? 'swing' : 'thrust');
    const bindRegion = leadAction === 'bind_slice' ? 'hand_wrist' : (leadAction === 'bind_wrap' ? 'head' : 'torso');
    const bindProbs = computeMeleeProbabilities({
      attacker: effAtk,
      defender: effDef,
      atkWeapon: effAtkWeapon,
      defWeapon: effDefWeapon,
      defShield,
      attackMode: bindMode,
      swingClock,
      targetRegion: bindRegion,
      defenseMode: 'none',
      telegraph: 0.12,
      feint: false,
      distanceM: Math.min(effAtkWeapon?.reachMaxM || 1.0, sit.distanceM ?? 0.9),
      defCaps: effDef?._medCaps,
      techniqueKey: techSpec.key,
      defTechKey: defTechSpec.key,
      atkGuard: sit.atkGuard,
      defGuard: sit.defGuard,
      atkGrip: sit.atkGrip,
      defGrip: sit.defGrip,
      visibility,
      motion,
      terrain,
      exchangeContext: Object.assign({}, sit.exchangeContext, { atkHitModPct: (sit.exchangeContext.atkHitModPct || 0) + 18 })
    });
    const bindEx = resolveMeleeExchange({
      probs: bindProbs,
      aimXCm: bindRegion === 'hand_wrist' ? 22 : aimXCm,
      aimYCm: bindRegion === 'hand_wrist' ? 14 : (bindRegion === 'head' ? 71 : aimYCm),
      swingClock,
      targetAspect: sit.aspect,
      defShield,
      d100Atk: Math.min(roll, bindProbs.hitChancePct),
      d100Def: null,
      rng
    });
    if (atkMsPre && atkGripMode === 'sheathed') atkMsPre.gripMode = 'standard';
    grantInitiative(attacker, defender.id, clockSec);
    return {
      kind: 'strike_hit',
      situation: sit,
      summary: `INDES BIND EXECUTION! ${MELEE_LEAD_ACTIONS[leadAction]?.label} won (d100 ${roll} <= ${clash.pct}%) — ${bindEx.summary}`,
      moveNotes,
      recommendSwap: false,
      enteredClinch: null,
      primaryHit: { attacker, defender, weapon: effAtkWeapon, probs: bindProbs, exchange: bindEx },
      counterHit: null
    };
  }

  // --- 3. CRASH TO CLINCH (Attacker Initiated) ---
  if (leadAction === 'crash_clinch') {
    const clash = evaluateTacticalClashOdds({ sit, effAtk, effDef, atkWeapon: effAtkWeapon, defWeapon, leadAction, responseMode, defTechKey: defTechSpec.key });
    const clinchPct = clash.pct;
    const roll = Number.isFinite(d100Atk) ? Math.round(d100Atk) : (Math.floor(rng() * 100) + 1);
    const gotClinch = roll <= clinchPct;

    if (gotClinch) {
      enteredClinch = createClinchBetween({
        db,
        controllerId: attacker.id,
        targetId: defender.id,
        position: roll <= Math.round(clinchPct * 0.35) ? 'standing_dom' : 'standing_tieup'
      });
      return {
        kind: 'clinch_entered',
        situation: sit,
        summary: `CRASHED INTO CLINCH (d100 ${roll} <= ${clinchPct}%) — ${attacker.name} tied up ${defender.name}! Switched to Clinch & Ground view.`,
        moveNotes: ['Pulled into clinch spacing (~0.55m)'],
        recommendSwap: false,
        enteredClinch,
        primaryHit: null,
        counterHit: null
      };
    }

    if (sit.effectiveFootwork === 'give_ground') {
      const defStep = applyMapStep(defender, sit.ux * 0.7, sit.uy * 0.7, obstacles);
      if (defStep.movedM > 0.05) moveNotes.push(`${defender.name} sprawled back ${defStep.movedM.toFixed(2)}m`);
    }
    grantCounterOpening(defender, attacker.id, clockSec, 'Counter-Opening (Stuffed Clinch)');
    return {
      kind: 'clinch_stuffed',
      situation: sit,
      summary: `CLINCH STUFFED (d100 ${roll} > ${clinchPct}%) — ${defender.name} framed off ${attacker.name} and earned a Counter-Opening!`,
      moveNotes,
      recommendSwap: true,
      enteredClinch: null,
      primaryHit: null,
      counterHit: null
    };
  }

  // --- 4. STRIKE / FEINT-STRIKE (vs Parry / Shield / Dodge / Stop-Hit / Crash Inside / None) ---
  const rawAtkPrep = attacker.meleePrep || null;
  const prepAlive = rawAtkPrep && (rawAtkPrep.expiresAtClockSec ?? Infinity) > clockSec;
  const activeAtkPrep = prepAlive && (!rawAtkPrep.targetId || rawAtkPrep.targetId === defender.id || rawAtkPrep.type === 'tame')
    ? rawAtkPrep
    : null;
  const defFirstAct = defender.actionQueue?.at(0) || null;
  const defRecovery = defFirstAct?.meleeRecovery
    ? { active: true, kind: defFirstAct.meleeRecovery.kind || 'contact', remainingSec: Math.max(0, defFirstAct.duration - defFirstAct.elapsed) }
    : null;

  // For Stop-Hit or Defender Crash-Inside, defender sacrifices active parry/dodge!
  // For Counter-Strike / Opposition (Indes / Suriage / Slip-Counter), compute base opposition defense first!
  const effectiveDefMode = (responseMode === 'stop_hit' || responseMode === 'crash_clinch')
    ? 'none'
    : (responseMode === 'counter_strike'
        ? ((!effDefWeapon || effDefWeapon.id === 'mwpn_unarmed') ? 'dodge' : 'parry')
        : responseMode);

  const probs = computeMeleeProbabilities({
    attacker: effAtk,
    defender: effDef,
    atkWeapon: effAtkWeapon,
    defWeapon: effDefWeapon,
    defShield,
    attackMode: effAtkMode,
    swingClock,
    targetRegion: targetRegion || techSpec.defaultRegion || 'torso',
    defenseMode: effectiveDefMode,
    telegraph,
    feint,
    distanceM: sit.distanceM,
    defCaps: effDef?._medCaps,
    atkPrep: activeAtkPrep,
    defRecovery,
    techniqueKey: techSpec.key,
    defTechKey: defTechSpec.key,
    atkGuard: sit.atkGuard,
    defGuard: sit.defGuard,
    atkGrip: sit.atkGrip,
    defGrip: sit.defGrip,
    visibility,
    motion,
    terrain,
    exchangeContext: sit.exchangeContext
  });

  // Consume attacker's prep & counter-opening upon striking, and auto-draw if sheathed
  attacker.meleePrep = null;
  if (attacker.meleeState) {
    attacker.meleeState.counterOpening = null;
    if (attacker.meleeState.gripMode === 'sheathed') attacker.meleeState.gripMode = 'standard';
  }
  clearMeleeContact(attacker, defender);

  // Record defense load for multi-fighter overload tracking
  if (responseMode !== 'none' && probs.reachStatus !== 'out_of_reach') {
    recordDefenseEvent(defender, clockSec);
    if (defender.meleeState?.gripMode === 'sheathed' && (responseMode === 'parry' || responseMode === 'counter_strike')) {
      defender.meleeState.gripMode = 'standard';
    }
  }

  // --- 4A-0. SINGLE-TEMPO COUNTER-STRIKE / OPPOSITION (HEMA Meisterhau / Kenjutsu Suriage / Boxing Slip-Cross) ---
  if (responseMode === 'counter_strike' && probs.reachStatus !== 'out_of_reach' && effDefWeapon) {
    const defG = MELEE_GUARDS[sit.defGuard || 'neutral'] || MELEE_GUARDS.neutral;
    const defStyles = getCombatantStyleModifiers(effDef);
    const oppBonus = (defG.oppositionModPct || 0) + (defTechSpec.oppositionModPct || 0) + (defStyles.oppositionBonusPct || 0) - 6;
    const oppPct = Math.round(clamp((probs.defenseChancePct || 25) + oppBonus, 8, 90));
    const cleanOppPct = Math.round(clamp(oppPct * 0.56, 5, oppPct - 4));
    const defCounterProbs = computeMeleeProbabilities({
      attacker: effDef,
      defender: effAtk,
      atkWeapon: effDefWeapon,
      defWeapon: effAtkWeapon,
      defShield: null,
      attackMode: effDefWeapon.thrust ? 'thrust' : 'swing',
      swingClock: '1:30',
      targetRegion: 'torso',
      defenseMode: 'none',
      telegraph: 0.15,
      feint: false,
      distanceM: sit.distanceM,
      defCaps: effAtk?._medCaps,
      atkGuard: sit.defGuard,
      defGuard: sit.atkGuard,
      atkGrip: sit.defGrip,
      defGrip: sit.atkGrip,
      visibility,
      motion,
      terrain,
      exchangeContext: {
        atkHitModPct: (sit.defCounter ? 10 : 4) + Math.round((defG.oppositionModPct || 0) * 0.5),
        atkWindupMult: sit.defCounter ? 0.78 : 0.90
      }
    });

    const rollAtk = Number.isFinite(d100Atk) ? Math.round(d100Atk) : (Math.floor(rng() * 100) + 1);
    const rollDef = Number.isFinite(d100Def) ? Math.round(d100Def) : (Math.floor(rng() * 100) + 1);
    const atkWouldHit = rollAtk <= probs.hitChancePct;

    if (!atkWouldHit) {
      // Attacker whiffed -> defender's counter-strike rolls freely!
      const defEx = resolveMeleeExchange({ probs: defCounterProbs, aimXCm: 0, aimYCm: 33, swingClock: '1:30', targetAspect: 'front', defShield: null, d100Atk: rollDef, d100Def: null, rng });
      const defHit = defEx.outcome === 'clean_hit' || defEx.outcome === 'deflected_hit';
      grantInitiative(defender, attacker.id, clockSec);
      return {
        kind: defHit ? 'stop_hit_interrupt' : 'exchange_missed',
        situation: sit,
        summary: defHit
          ? `OPPOSITION COUNTER LANDED! ${attacker.name} missed (d100 ${rollAtk}) and ${defender.name} struck cleanly in one tempo!`
          : `MUTUAL MISS — ${attacker.name} missed and ${defender.name}'s opposition counter fell wide.`,
        moveNotes,
        recommendSwap: true,
        enteredClinch: null,
        primaryHit: null,
        counterHit: defHit ? { attacker: defender, defender: attacker, weapon: effDefWeapon, probs: defCounterProbs, exchange: defEx } : null
      };
    }

    if (rollDef <= cleanOppPct) {
      // Clean Single-Tempo Opposition (Indes / Meisterhau / Suriage / Slip-Cross)!
      const defEx = resolveMeleeExchange({ probs: defCounterProbs, aimXCm: 0, aimYCm: 33, swingClock: '1:30', targetAspect: 'front', defShield: null, d100Atk: Math.min(rollDef, defCounterProbs.hitChancePct), d100Def: null, rng });
      if (sit.effectiveFootwork === 'step_in' || defTechSpec.autoStepOffline) {
        const st = applyCircleStep(defender, attacker, sit, { latM: 0.55, inM: 0.25 }, obstacles);
        if (st.movedM > 0.05) moveNotes.push(`${defender.name} cut offline ${st.movedM.toFixed(2)}m in opposition`);
      }
      grantInitiative(defender, attacker.id, clockSec);
      return {
        kind: 'opposition_counter',
        situation: sit,
        summary: `SINGLE-TEMPO OPPOSITION (INDES)! ${defender.name} deflected/slipped (d100 ${rollDef} <= ${cleanOppPct}%) and landed a clean counter-strike in one motion!`,
        moveNotes,
        recommendSwap: true,
        enteredClinch: null,
        primaryHit: null,
        counterHit: { attacker: defender, defender: attacker, weapon: effDefWeapon, probs: defCounterProbs, exchange: defEx }
      };
    }

    if (rollDef <= oppPct) {
      // Partial Opposition -> Locks into Mutual Blade Bind / Hand-Trap!
      const isBladeContact = Boolean(effAtkWeapon && effAtkWeapon.id !== 'mwpn_unarmed' && effDefWeapon && effDefWeapon.id !== 'mwpn_unarmed');
      const press = telegraph >= 0.65 || (effAtk?.strength ?? 5) > (effDef?.strength ?? 5) + 1 ? 'hard' : 'soft';
      establishMeleeContact({
        charA: attacker,
        charB: defender,
        mode: isBladeContact ? 'blade_bind' : 'hand_trap',
        pressure: press,
        advantageId: defender.id,
        clockSec
      });
      grantInitiative(defender, attacker.id, clockSec);
      return {
        kind: 'opposition_bind',
        situation: sit,
        summary: `OPPOSITION LOCKED INTO ${isBladeContact ? 'BLADE BIND' : 'HAND-TRAP'} (d100 ${rollDef} <= ${oppPct}%) — Both strikes arrested! ${press.toUpperCase()} pressure; Bind follow-ups unlocked.`,
        moveNotes,
        recommendSwap: true,
        enteredClinch: null,
        primaryHit: null,
        counterHit: null
      };
    }

    // Failed Opposition -> Primary strike lands! Check if fast counter still causes a Double-Hit!
    const atkEx = resolveMeleeExchange({ probs, aimXCm, aimYCm, swingClock, targetAspect: sit.aspect, defShield, d100Atk: rollAtk, d100Def: 100, rng });
    const defArrival = defCounterProbs.kinematics.windupSec + probs.reactDelaySec * 0.50 + (defG.counterArrivalAddSec || 0);
    const atkArrival = probs.kinematics.windupSec;
    if (defArrival <= atkArrival + 0.10 && rollDef <= Math.min(92, defCounterProbs.hitChancePct)) {
      const defEx = resolveMeleeExchange({ probs: defCounterProbs, aimXCm: 0, aimYCm: 33, swingClock: '1:30', targetAspect: 'front', defShield: null, d100Atk: rollDef, d100Def: null, rng });
      return {
        kind: 'double_hit',
        situation: sit,
        summary: `OPPOSITION BROKE INTO DOUBLE HIT (Def ${rollDef} > ${oppPct}%) — Both ${attacker.name} and ${defender.name} struck home!`,
        moveNotes,
        recommendSwap: true,
        enteredClinch: null,
        primaryHit: { attacker, defender, weapon: effAtkWeapon, probs, exchange: atkEx },
        counterHit: { attacker: defender, defender: attacker, weapon: effDefWeapon, probs: defCounterProbs, exchange: defEx }
      };
    }
    grantInitiative(attacker, defender.id, clockSec);
    return {
      kind: 'strike_hit',
      situation: sit,
      summary: `OPPOSITION FAILED (Def ${rollDef} > ${oppPct}%) — ${atkEx.summary}`,
      moveNotes,
      recommendSwap: false,
      enteredClinch: null,
      primaryHit: { attacker, defender, weapon: effAtkWeapon, probs, exchange: atkEx },
      counterHit: null
    };
  }

  // --- 4A. DEFENDER STOP-HIT / COUNTER (Simultaneous Timing & Double-Hit!) ---
  if (responseMode === 'stop_hit' && probs.reachStatus !== 'out_of_reach' && defWeapon) {
    const defCounterProbs = computeMeleeProbabilities({
      attacker: effDef,
      defender: effAtk,
      atkWeapon: defWeapon,
      defWeapon: atkWeapon,
      defShield: null,
      attackMode: defWeapon.thrust ? 'thrust' : 'swing',
      defenseMode: 'none',
      telegraph: 0.15,
      feint: false,
      distanceM: sit.distanceM,
      defCaps: effAtk?._medCaps,
      visibility,
      motion,
      terrain,
      exchangeContext: {
        atkHitModPct: sit.defCounter ? 10 : -6,
        atkWindupMult: sit.defCounter ? 0.80 : 1.0
      }
    });

    const defGStop = MELEE_GUARDS[sit.defGuard || 'neutral'] || MELEE_GUARDS.neutral;
    const atkArrival = probs.kinematics.windupSec;
    const defArrival = defCounterProbs.kinematics.windupSec + probs.reactDelaySec * 0.55 + (defGStop.counterArrivalAddSec || 0);
    const atkEx = resolveMeleeExchange({
      probs,
      aimXCm,
      aimYCm,
      swingClock,
      targetAspect: sit.aspect,
      defShield,
      d100Atk,
      d100Def: null,
      rng
    });
    const defEx = resolveMeleeExchange({
      probs: defCounterProbs,
      aimXCm: 0,
      aimYCm: 33,
      swingClock: '1:30',
      targetAspect: 'front',
      defShield: null,
      d100Atk: d100Def,
      d100Def: null,
      rng
    });

    const atkLanded = atkEx.outcome === 'clean_hit' || atkEx.outcome === 'deflected_hit';
    const defLanded = defEx.outcome === 'clean_hit' || defEx.outcome === 'deflected_hit';
    const defBeatCleanly = defLanded && (defArrival <= atkArrival - 0.12);

    if (defBeatCleanly) {
      grantInitiative(defender, attacker.id, clockSec);
      recommendSwap = true;
      return {
        kind: 'stop_hit_interrupt',
        situation: sit,
        summary: `STOP-HIT INTERRUPT! ${defender.name} beat ${attacker.name}'s slow wind-up (${defArrival.toFixed(2)}s vs ${atkArrival.toFixed(2)}s) and interrupted the attack!`,
        moveNotes,
        recommendSwap: true,
        enteredClinch: null,
        primaryHit: null,
        counterHit: { attacker: defender, defender: attacker, weapon: defWeapon, probs: defCounterProbs, exchange: defEx }
      };
    }

    if (atkLanded && defLanded) {
      return {
        kind: 'double_hit',
        situation: sit,
        summary: `DOUBLE HIT! Both ${attacker.name} and ${defender.name} struck home simultaneously!`,
        moveNotes,
        recommendSwap: true,
        enteredClinch: null,
        primaryHit: { attacker, defender, weapon: atkWeapon, probs, exchange: atkEx },
        counterHit: { attacker: defender, defender: attacker, weapon: defWeapon, probs: defCounterProbs, exchange: defEx }
      };
    }

    if (atkLanded) {
      grantInitiative(attacker, defender.id, clockSec);
      return {
        kind: 'strike_hit',
        situation: sit,
        summary: `STOP-HIT FAILED — ${attacker.name}'s strike landed first! ${atkEx.summary}`,
        moveNotes,
        recommendSwap: false,
        enteredClinch: null,
        primaryHit: { attacker, defender, weapon: effAtkWeapon, probs, exchange: atkEx },
        counterHit: null
      };
    }
    if (defLanded) {
      grantInitiative(defender, attacker.id, clockSec);
      return {
        kind: 'stop_hit_interrupt',
        situation: sit,
        summary: `COUNTER-STRIKE LANDED! ${attacker.name} missed while ${defender.name}'s counter connected!`,
        moveNotes,
        recommendSwap: true,
        enteredClinch: null,
        primaryHit: null,
        counterHit: { attacker: defender, defender: attacker, weapon: defWeapon, probs: defCounterProbs, exchange: defEx }
      };
    }
    return {
      kind: 'exchange_missed',
      situation: sit,
      summary: `MUTUAL MISS — both ${attacker.name}'s strike and ${defender.name}'s stop-hit fell wide.`,
      moveNotes,
      recommendSwap: true,
      enteredClinch: null,
      primaryHit: { attacker, defender, weapon: atkWeapon, probs, exchange: atkEx },
      counterHit: null
    };
  }

  // --- 4B. DEFENDER CRASH INSIDE (Into Clinch Against a Swing!) ---
  if (responseMode === 'crash_clinch' && probs.reachStatus !== 'out_of_reach') {
    const pDef = computeGrapplePower(effDef);
    const pAtk = computeGrapplePower(effAtk);
    const crashBonus = attackMode === 'swing' ? 14 : -4; // Easier to step inside a wide swing than a straight thrust!
    const crashPct = Math.round(clamp(46 + (pDef - pAtk) * 0.75 + crashBonus + telegraph * 24, 10, 88));
    const rollDef = Number.isFinite(d100Def) ? Math.round(d100Def) : (Math.floor(rng() * 100) + 1);
    if (rollDef <= crashPct) {
      enteredClinch = createClinchBetween({ db, controllerId: defender.id, targetId: attacker.id, position: 'standing_tieup' });
      return {
        kind: 'clinch_entered',
        situation: sit,
        summary: `CRASHED INSIDE! ${defender.name} jammed ${attacker.name}'s ${attackMode} (d100 ${rollDef} <= ${crashPct}%) and forced a Clinch!`,
        moveNotes: [`${defender.name} stepped inside swing arc into clinch`],
        recommendSwap: true,
        enteredClinch,
        primaryHit: null,
        counterHit: null
      };
    }
    // Failed crash -> attacker gets clean swing at closer range!
    const atkEx = resolveMeleeExchange({
      probs,
      aimXCm,
      aimYCm,
      swingClock,
      targetAspect: sit.aspect,
      defShield,
      d100Atk,
      d100Def: null,
      rng
    });
    const hit = atkEx.outcome === 'clean_hit' || atkEx.outcome === 'deflected_hit';
    if (hit) grantInitiative(attacker, defender.id, clockSec);
    return {
      kind: hit ? 'strike_hit' : 'exchange_missed',
      situation: sit,
      summary: `CRASH INSIDE FAILED (d100 ${rollDef} > ${crashPct}%) — ${atkEx.summary}`,
      moveNotes,
      recommendSwap: !hit,
      enteredClinch: null,
      primaryHit: { attacker, defender, weapon: atkWeapon, probs, exchange: atkEx },
      counterHit: null
    };
  }

  // --- 4C. STANDARD EXCHANGE (Parry / Shield / Dodge / None) ---
  const exchange = resolveMeleeExchange({
    probs,
    aimXCm,
    aimYCm,
    swingClock,
    targetAspect: sit.aspect,
    defShield,
    d100Atk,
    d100Def,
    rng
  });

  // Dynamic 2D Map Footwork based on outcome, styles & techniques!
  if (attacker?.pos && defender?.pos) {
    if (exchange.outcome === 'dodged') {
      if (sit.effectiveFootwork === 'step_in' || defTechSpec.autoStepOffline) {
        const st = applyCircleStep(defender, attacker, sit, { latM: 0.65, inM: 0.35 }, obstacles);
        if (st.movedM > 0.05) moveNotes.push(`${defender.name} slipped & circled ${st.movedM.toFixed(2)}m`);
      } else {
        const dx = sit.effectiveFootwork === 'give_ground' ? sit.ux * 0.72 : -sit.uy * 0.55;
        const dy = sit.effectiveFootwork === 'give_ground' ? sit.uy * 0.72 : sit.ux * 0.55;
        const st = applyMapStep(defender, dx, dy, obstacles);
        if (st.movedM > 0.05) moveNotes.push(`${defender.name} slipped ${st.movedM.toFixed(2)}m`);
      }
      grantCounterOpening(defender, attacker.id, clockSec, defTechSpec.key !== 'standard_def' ? `Counter-Opening (${defTechSpec.label.split('[')[0].trim()})` : 'Counter-Opening (Clean Slip)');
      recommendSwap = true;
    } else if (exchange.outcome === 'parried' || exchange.outcome === 'shield_blocked') {
      if (sit.effectiveFootwork === 'give_ground') {
        const st = applyMapStep(defender, sit.ux * 0.45, sit.uy * 0.45, obstacles);
        if (st.movedM > 0.05) moveNotes.push(`${defender.name} yielded ${st.movedM.toFixed(2)}m`);
      } else if (sit.effectiveFootwork === 'step_in') {
        const st = applyCircleStep(defender, attacker, sit, { latM: 0.55, inM: 0.35 }, obstacles);
        if (st.movedM > 0.05) moveNotes.push(`${defender.name} stepped in & circled ${st.movedM.toFixed(2)}m`);
      }
      if (exchange.outcome === 'parried' && sit.effectiveFootwork !== 'give_ground' && (!Number.isFinite(sit.distanceM) || sit.distanceM <= 1.65)) {
        const isBladeContact = Boolean(effAtkWeapon && effAtkWeapon.id !== 'mwpn_unarmed' && effDefWeapon && effDefWeapon.id !== 'mwpn_unarmed');
        const press = telegraph >= 0.65 || (effAtk?.strength ?? 5) > (effDef?.strength ?? 5) + 1 ? 'hard' : 'soft';
        establishMeleeContact({
          charA: attacker,
          charB: defender,
          mode: isBladeContact ? 'blade_bind' : 'hand_trap',
          pressure: press,
          advantageId: defender.id,
          clockSec
        });
        moveNotes.push(`Entered ${isBladeContact ? 'Blade Bind' : 'Hand-Trap'} (${press} pressure)`);
      }
      grantCounterOpening(defender, attacker.id, clockSec, exchange.outcome === 'parried' ? 'Counter-Opening (Clean Parry)' : 'Counter-Opening (Shield Block)');
      recommendSwap = true;
    } else if (exchange.outcome === 'attacker_miss' || exchange.outcome === 'out_of_reach') {
      if (sit.effectiveFootwork === 'step_in') {
        const st = applyCircleStep(defender, attacker, sit, { latM: 0.55, inM: 0.35 }, obstacles);
        if (st.movedM > 0.05) moveNotes.push(`${defender.name} stepped in/circled ${st.movedM.toFixed(2)}m`);
      } else if (sit.effectiveFootwork === 'give_ground') {
        const st = applyMapStep(defender, sit.ux * 0.55, sit.uy * 0.55, obstacles);
        if (st.movedM > 0.05) moveNotes.push(`${defender.name} backed off ${st.movedM.toFixed(2)}m`);
      }
      if (exchange.outcome === 'attacker_miss') {
        grantCounterOpening(defender, attacker.id, clockSec, 'Counter-Opening (Whiff)');
        recommendSwap = true;
      }
    } else if (exchange.outcome === 'clean_hit' || exchange.outcome === 'deflected_hit') {
      grantInitiative(attacker, defender.id, clockSec);
      const isHeavyBlunt = probs.kinematics.damageType === 'blunt' && probs.kinematics.impulseNs >= 24;
      const techPush = Number.isFinite(techSpec.pushbackM) ? techSpec.pushbackM : 0;
      if (techSpec.forceCrouch && defender.posture === 'Standing') {
        defender.posture = 'Crouched';
        defender.meleePrep = null;
        moveNotes.push(`${defender.name} snapped down to Crouched posture!`);
      }
      if (techSpec.key === 'spr_hook_pull' && exchange.outcome === 'clean_hit' && defender.posture !== 'Prone') {
        defender.posture = 'Crouched';
        moveNotes.push(`${defender.name} hooked off-balance (Crouched)!`);
      }
      if (techPush > 0 || isHeavyBlunt || sit.effectiveFootwork === 'give_ground') {
        const pushM = techPush > 0 ? techPush : (isHeavyBlunt ? 0.55 : 0.40);
        const st = applyMapStep(defender, sit.ux * pushM, sit.uy * pushM, obstacles);
        if (st.movedM > 0.05) moveNotes.push(`${defender.name} driven back ${st.movedM.toFixed(2)}m${techPush > 0 ? ` (${techSpec.shortLabel})` : ''}`);
      } else if (sit.effectiveFootwork === 'step_in') {
        const st = applyCircleStep(defender, attacker, sit, { latM: 0.40, inM: 0.20 }, obstacles);
        if (st.movedM > 0.05) moveNotes.push(`${defender.name} stepped offline ${st.movedM.toFixed(2)}m`);
      }
      if (exchange.outcome === 'deflected_hit' && defTechSpec.grantCounterOnAnyBlock) {
        grantCounterOpening(defender, attacker.id, clockSec, `Counter-Opening (${defTechSpec.label.split('[')[0].trim()})`);
        recommendSwap = true;
      }
    }
  }

  // Queue automatic post-strike recovery on attacker timeline
  const rec = computeMeleeRecoverySec({ attacker: effAtk, kinematics: probs.kinematics, outcome: exchange.outcome });
  exchange.recoverySec = rec.recoverySec;
  exchange.recoveryKind = rec.recoveryKind;

  return {
    kind: (exchange.outcome === 'clean_hit' || exchange.outcome === 'deflected_hit') ? 'strike_hit' : 'exchange_defended',
    situation: sit,
    summary: exchange.summary + (recommendSwap ? ` → ${defender.name} gains Counter-Opening!` : ''),
    moveNotes,
    recommendSwap,
    enteredClinch: null,
    primaryHit: { attacker, defender, weapon: effAtkWeapon, probs, exchange },
    counterHit: null
  };
}
