import {
  BODY_ARMOR_PRESETS,
  HELMET_PRESETS,
  TISSUE_PROPERTIES,
  buildTissueStack,
  hitZoneMatchesArmorCover,
  evaluateLimbAmputation,
  inferLimbKeyFromHitZone,
  computeMedicalPrognosis,
  summarizeTrauma,
  formatMedicalDuration,
  formatHealingRange
} from './terminal.js';
import { getSpeciesSpec, getLostLimbStats } from './species.js';
import {
  MELEE_TECHNIQUES,
  MELEE_DEF_TECHNIQUES,
  MELEE_GUARDS,
  MELEE_GRIP_MODES,
  evaluateLineVsGuard,
  getCombatantStyleModifiers
} from './martial-arts.js';

const DEG_TO_RAD = Math.PI / 180;

export const SWING_DIRECTIONS = {
  '12:00': { label: '12:00 Overhead Chop', deg: 180, dx: 0, dy: -1 },
  '1:30': { label: '1:30 High Forehand (R->L)', deg: 225, dx: -0.707, dy: -0.707 },
  '3:00': { label: '3:00 Horizontal (R->L)', deg: 270, dx: -1, dy: 0 },
  '4:30': { label: '4:30 Low Rising (R->L)', deg: 315, dx: -0.707, dy: 0.707 },
  '6:00': { label: '6:00 Rising Uppercut', deg: 0, dx: 0, dy: 1 },
  '7:30': { label: '7:30 Low Rising (L->R)', deg: 45, dx: 0.707, dy: 0.707 },
  '9:00': { label: '9:00 Horizontal (L->R)', deg: 90, dx: 1, dy: 0 },
  '10:30': { label: '10:30 High Backhand (L->R)', deg: 135, dx: 0.707, dy: -0.707 }
};

export const MELEE_PREP_PRESETS = {
  seme: {
    key: 'seme',
    label: 'Draw Opening',
    shortLabel: 'Draw Opening (+15% Hit, Tight Aim)',
    durationSec: 1.4,
    ttlSec: 5.0,
    hitBonusPct: 15,
    exactBonusPct: 6,
    dispersionMult: 0.75,
    windupMult: 1.0,
    defReactAddSec: 0.06,
    parryPenPct: 0,
    shieldPenPct: 0,
    cleanMarginPenPct: 0,
    tooCloseMitigation: 0
  },
  tame: {
    key: 'tame',
    label: 'Coiled Stance',
    shortLabel: 'Coiled Stance (-28% Wind-up)',
    durationSec: 1.8,
    ttlSec: 5.0,
    hitBonusPct: 4,
    exactBonusPct: 4,
    dispersionMult: 0.92,
    windupMult: 0.72,
    defReactAddSec: 0.03,
    parryPenPct: 0,
    shieldPenPct: 0,
    cleanMarginPenPct: 6,
    tooCloseMitigation: 0
  },
  bind: {
    key: 'bind',
    label: 'Weapon Bind / Beat',
    shortLabel: 'Weapon Bind (-18% Parry / -12% Shield)',
    durationSec: 0.9,
    ttlSec: 4.0,
    hitBonusPct: 6,
    exactBonusPct: 0,
    dispersionMult: 1.0,
    windupMult: 0.95,
    defReactAddSec: 0.04,
    parryPenPct: 18,
    shieldPenPct: 12,
    cleanMarginPenPct: 8,
    tooCloseMitigation: 0
  },
  step: {
    key: 'step',
    label: 'Offline Angle Step',
    shortLabel: 'Angle Step (+12% Exact, -14% Shield)',
    durationSec: 1.1,
    ttlSec: 4.5,
    hitBonusPct: 5,
    exactBonusPct: 12,
    dispersionMult: 0.85,
    windupMult: 1.0,
    defReactAddSec: 0.03,
    parryPenPct: 6,
    shieldPenPct: 14,
    cleanMarginPenPct: 5,
    tooCloseMitigation: 0.5
  }
};

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

export function getMeleeModeProfile(meleeWeapon, attackMode = 'thrust') {
  if (!meleeWeapon) return null;
  if (attackMode === 'swing' && meleeWeapon.swing) {
    return Object.assign({ mode: 'swing' }, meleeWeapon.swing);
  }
  if (attackMode === 'thrust' && meleeWeapon.thrust) {
    return Object.assign({ mode: 'thrust' }, meleeWeapon.thrust);
  }
  if (meleeWeapon.thrust) return Object.assign({ mode: 'thrust' }, meleeWeapon.thrust);
  if (meleeWeapon.swing) return Object.assign({ mode: 'swing' }, meleeWeapon.swing);
  return null;
}

/**
 * Compute rotational / linear swing or thrust kinematics, kinetic energy,
 * telegraph wind-up duration, baseline recovery, and dispersion from Strength & Skill.
 */
export function computeMeleeKinematics({
  attacker,
  meleeWeapon,
  attackMode = 'thrust',
  swingClock = '1:30',
  telegraph = 0.35,
  feint = false,
  prepType = null,
  techniqueKey = 'standard',
  guardKey = null,
  gripMode = null,
  motion = null,
  terrain = null
}) {
  const modeProfile = getMeleeModeProfile(meleeWeapon, attackMode);
  if (!modeProfile || !meleeWeapon) return null;
  const techSpec = MELEE_TECHNIQUES[techniqueKey] || MELEE_TECHNIQUES.standard;
  const styleMods = getCombatantStyleModifiers(attacker);
  const effGuardKey = guardKey || attacker?.meleeState?.guard || 'neutral';
  const effGripKey = gripMode || attacker?.meleeState?.gripMode || 'standard';
  const guardSpec = MELEE_GUARDS[effGuardKey] || MELEE_GUARDS.neutral;
  const gripSpec = MELEE_GRIP_MODES[effGripKey] || MELEE_GRIP_MODES.standard;
  const isHighClock = swingClock === '12:00' || swingClock === '1:30' || swingClock === '10:30';
  const isLowClock = swingClock === '4:30' || swingClock === '6:00' || swingClock === '7:30';
  const isShortBlade = meleeWeapon?.category === 'blade_short';

  const str = clamp(Number.isFinite(attacker?.strength) ? attacker.strength : 5, 1, 10);
  const agi = clamp(Number.isFinite(attacker?.agility) ? attacker.agility : 5, 1, 10);
  const mSkill = clamp(Number.isFinite(attacker?.meleeSkill) ? attacker.meleeSkill : (attacker?.skill ?? 5), 1, 10);
  const moveEncMult = attacker?._medCaps?.encumbrance && Number.isFinite(attacker._medCaps.encumbrance.moveEncMult)
    ? attacker._medCaps.encumbrance.moveEncMult
    : 1.0;
  const tel = clamp(Number.isFinite(telegraph) ? telegraph : 0.35, 0, 1);
  const canFeint = Boolean(feint) && mSkill >= 3;
  const prepSpec = prepType ? (MELEE_PREP_PRESETS[prepType] || null) : null;
  const isTwoHand = meleeWeapon.grip === '2h';
  const twoHandMult = isTwoHand ? 1.24 : 1.0;

  // Human peak arm+torso impulse scaling around Str 5 = 1.0
  const strScale = 0.62 + 0.082 * str;
  const techScale = 0.90 + 0.018 * mSkill;
  const agiVelMult = 0.94 + 0.012 * agi;

  let velocityMs = 8.0;
  let effectiveMassKg = 1.8;
  let inertiaKgM2 = 0.25;

  if (modeProfile.mode === 'swing') {
    const L = Math.max(0.15, meleeWeapon.lengthM || 0.5);
    const rCoM = 0.32 + L * (meleeWeapon.balancePct || 0.5);
    const iWpn = (meleeWeapon.massKg || 0.5) * (rCoM * rCoM + (L * L) / 12);
    const iArm = 0.14;
    inertiaKgM2 = iArm + iWpn;

    const torquePower = 115 * strScale * twoHandMult * techScale;
    const tipLever = 0.58 + L * 0.85;
    const baseOmega = Math.sqrt(torquePower / Math.max(0.12, inertiaKgM2)) * (0.72 + 0.63 * tel);
    velocityMs = clamp(baseOmega * Math.min(1.85, tipLever) * 0.68, 5.2, 26.5);

    const extraBody = (modeProfile.extraBodyKg ?? 1.2) * (0.78 + 0.62 * tel);
    effectiveMassKg = (meleeWeapon.massKg || 0.3) * (modeProfile.effMassRatio ?? 0.85) + extraBody;
  } else {
    const mMove = 1.9 + (meleeWeapon.massKg || 0.3) * 0.5 + (modeProfile.extraBodyKg ?? 2.4) * (0.76 + 0.64 * tel);
    inertiaKgM2 = 0.14 + (meleeWeapon.massKg || 0.3) * Math.pow(0.35 + (meleeWeapon.lengthM || 0.4) * 0.4, 2);
    const thrustTwoHand = isTwoHand ? 1.48 : 1.0;
    const driveWork = 92 * strScale * thrustTwoHand * techScale * (0.68 + 0.64 * tel);
    velocityMs = clamp(Math.sqrt((2 * driveWork) / Math.max(1.2, mMove)) * 0.90, 3.6, 13.5);
    effectiveMassKg = (meleeWeapon.massKg || 0.25) * (modeProfile.effMassRatio ?? 0.92) + (modeProfile.extraBodyKg ?? 2.4) * (0.72 + 0.58 * tel);
  }

  const atkMotion = motion?.atkMotion || null;
  let closingSpeedMs = 0;
  if (atkMotion?.active && atkMotion.speedMs > 0.1) {
    if (Number.isFinite(motion?.lineUx) && Number.isFinite(motion?.lineUy)) {
      closingSpeedMs = Math.max(0, (atkMotion.vx || 0) * motion.lineUx + (atkMotion.vy || 0) * motion.lineUy);
    } else {
      closingSpeedMs = atkMotion.speedMs * 0.7;
    }
  }
  const isMountedCharge = Boolean(atkMotion?.isMounted && closingSpeedMs > 0.2);
  const chargeBoostMs = closingSpeedMs > 0.2
    ? (isMountedCharge ? Math.round(0.45 * Math.min(14.0, closingSpeedMs) * 100) / 100 : Math.round(0.35 * Math.min(6.0, closingSpeedMs) * 100) / 100)
    : 0;
  if (isMountedCharge) {
    effectiveMassKg += modeProfile.mode === 'thrust' ? 10.5 : 4.5;
  }

  const postureMult = attacker?.posture === 'Prone' ? 0.62 : attacker?.posture === 'Crouched' ? 0.90 : 1.0;
  const atkTer = terrain?.atkTerrain || null;
  const isAtkAnimal = getSpeciesSpec(attacker).isAnimal;
  const terAnimalScale = isAtkAnimal ? 0.65 : 1.0;
  const rawTerPow = atkTer && Number.isFinite(atkTer.meleePowerMult) ? atkTer.meleePowerMult : 1.0;
  const terPowMult = Math.round((1 - (1 - rawTerPow) * terAnimalScale) * 1000) / 1000;
  const rawTerWind = atkTer && Number.isFinite(atkTer.meleeWindupMult) ? atkTer.meleeWindupMult : 1.0;
  const terWindMult = 1 + (rawTerWind - 1) * terAnimalScale;

  const atkFatigue = attacker?._medCaps?.fatigue || null;
  const fatPowMult = atkFatigue && Number.isFinite(atkFatigue.meleePowerMult) ? atkFatigue.meleePowerMult : 1.0;
  const fatRecovMult = atkFatigue && Number.isFinite(atkFatigue.meleeRecovMult) ? atkFatigue.meleeRecovMult : 1.0;

  const guardVelMult = modeProfile.mode === 'swing'
    ? (isHighClock ? (guardSpec.highCutVelMult || 1.0) : isLowClock ? (guardSpec.lowCutVelMult || 1.0) : (guardSpec.swingVelMult || 1.0))
    : 1.0;
  const gripVelMult = (effGripKey !== 'standard' && techSpec.key !== 'hema_halfsword' && techSpec.key !== 'hema_mordhau')
    ? (modeProfile.mode === 'thrust' ? (gripSpec.thrustVelMult || 1.0) : (isShortBlade ? 1.0 : (gripSpec.swingVelMult || 1.0)))
    : 1.0;
  velocityMs = Math.round((velocityMs * agiVelMult * postureMult * Math.sqrt(Math.max(0.4, terPowMult * fatPowMult)) * (techSpec?.velMult || 1.0) * guardVelMult * gripVelMult + chargeBoostMs) * 100) / 100;
  effectiveMassKg = Math.round(effectiveMassKg * 100) / 100;

  const kineticEnergyJ = Math.round(0.5 * effectiveMassKg * velocityMs * velocityMs * 10) / 10;
  const impulseNs = Math.round(effectiveMassKg * velocityMs * 10) / 10;

  // Wind-up exposure window (telegraph adds both power and reaction time; Tame prep coils launch faster)
  const inertiaDelay = clamp(Math.sqrt(inertiaKgM2) * 0.20, 0.05, 0.32);
  const speedSkillMult = 1.12 - 0.024 * mSkill;
  const windupAgiMult = 1.07 - 0.014 * agi;
  const windupEncMult = 1 / clamp(0.60 + 0.40 * moveEncMult, 0.55, 1.0);
  const feintAddSec = canFeint ? 0.22 : 0.0;
  const techWindMult = techSpec?.windupMult || 1.0;
  const guardWindMult = modeProfile.mode === 'thrust'
    ? (guardSpec.thrustWindupMult || 1.0)
    : (isHighClock ? (guardSpec.highCutWindupMult || 1.0) : 1.0);
  const gripWindMult = (effGripKey !== 'standard' && techSpec.key !== 'hema_halfsword' && techSpec.key !== 'hema_mordhau')
    ? (gripSpec.windupMult || 1.0)
    : 1.0;
  const styleWindMult = (techSpec?.kind === 'unarmed_punch' ? styleMods.windupPunchMult : 1.0) * (modeProfile.mode === 'thrust' ? styleMods.thrustWindupMult : 1.0);
  const prepWindEff = prepSpec ? (1 - (1 - prepSpec.windupMult) * (1 + (styleMods.prepBonusPct || 0) / 100)) : 1.0;
  const baseWindup = (0.12 + inertiaDelay + 0.42 * tel) * speedSkillMult * windupAgiMult * windupEncMult * terWindMult * (1 + (fatRecovMult - 1) * 0.45) * prepWindEff * techWindMult * guardWindMult * gripWindMult * styleWindMult;
  const windupSec = Math.round(clamp(baseWindup + feintAddSec, 0.14, 1.45) * 100) / 100;

  // Baseline guard-recovery time after contact (scaled further by miss/parry overshoot)
  const recovSkillMult = 1.14 - 0.025 * mSkill;
  const recovStrMult = 1.08 - 0.015 * str;
  const recovAgiMult = 1.06 - 0.012 * agi;
  const recovEncMult = 1 / clamp(0.65 + 0.35 * moveEncMult, 0.60, 1.0);
  const recovModeMult = modeProfile.mode === 'thrust' ? 0.86 : 1.0;
  const baseRecoverySec = Math.round(
    clamp((0.18 + inertiaDelay * 1.45 + 0.34 * tel) * recovSkillMult * recovStrMult * recovAgiMult * recovEncMult * recovModeMult * terWindMult * fatRecovMult * (techSpec?.recovMult || 1.0), 0.20, 1.95) * 100
  ) / 100;

  // Aim dispersion radius (1 sigma in cm on target plane)
  const baseSigmaCm = clamp(10.5 - 0.85 * mSkill, 1.8, 10.0);
  const dispPrepMult = prepSpec ? prepSpec.dispersionMult : 1.0;
  const gripDispMult = (effGripKey !== 'standard' && techSpec.key !== 'hema_halfsword') ? (gripSpec.dispMult || 1.0) : 1.0;
  const moveDispMult = atkMotion?.active && atkMotion.speedMs > 0.15 ? (1 + 0.07 * Math.min(8, atkMotion.speedMs)) : 1.0;
  const terDispMult = 1 + Math.max(0, 1 - terPowMult) * 1.1;
  const dispersionCm = Math.round(baseSigmaCm * dispPrepMult * (techSpec?.dispMult || 1.0) * gripDispMult * moveDispMult * terDispMult * (1 + 0.48 * tel + (attacker?.posture === 'Prone' ? 0.35 : 0)) * 10) / 10;

  return {
    attackMode: modeProfile.mode,
    damageType: modeProfile.damageType,
    modeProfile,
    telegraph: tel,
    feintActive: canFeint,
    prepType: prepSpec ? prepSpec.key : null,
    techniqueKey: techSpec?.key || 'standard',
    guardKey: effGuardKey,
    gripMode: effGripKey,
    terrainPowerMult: terPowMult,
    velocityMs,
    effectiveMassKg,
    kineticEnergyJ,
    impulseNs,
    windupSec,
    baseRecoverySec,
    dispersionCm
  };
}

/**
 * Compute post-strike guard recovery duration and biomechanical exposure class
 * from weapon inertia, strike commitment, and whether target/armor arrested the blow.
 */
export function computeMeleeRecoverySec({ attacker = null, kinematics, outcome = 'clean_hit' }) {
  const base = Number.isFinite(kinematics?.baseRecoverySec) ? kinematics.baseRecoverySec : 0.45;
  const isSwing = kinematics?.attackMode === 'swing';
  const styleMods = attacker ? getCombatantStyleModifiers(attacker) : null;
  let mult = 1.0;
  let kind = 'contact';
  if (outcome === 'attacker_miss' || outcome === 'out_of_reach') {
    mult = isSwing ? 1.62 : 1.35;
    kind = 'whiff';
  } else if (outcome === 'parried' || outcome === 'shield_blocked') {
    mult = 1.22 * (styleMods?.parryRecovMult || 1.0);
    kind = 'parried';
  } else if (outcome === 'dodged') {
    mult = isSwing ? 1.48 : 1.28;
    kind = 'whiff';
  }
  const recoverySec = Math.round(clamp(base * mult, 0.20, 1.75) * 100) / 100;
  return { recoverySec, recoveryKind: kind };
}

/**
 * Compute Attacker Hit %, Exact Precision %, Defender Defense %, Clean Defense %,
 * Feint / Preparation / Recovery penalties, and Distance Reach validation.
 */
export function computeMeleeProbabilities({
  attacker,
  defender,
  atkWeapon,
  defWeapon = null,
  defShield = null,
  attackMode = 'thrust',
  swingClock = '1:30',
  targetRegion = 'torso',
  defenseMode = 'parry',
  telegraph = 0.35,
  feint = false,
  distanceM = null,
  defCaps = null,
  atkPrep = null,
  defRecovery = null,
  techniqueKey = 'standard',
  defTechKey = 'standard_def',
  atkGuard = null,
  defGuard = null,
  atkGrip = null,
  defGrip = null,
  visibility = null,
  motion = null,
  terrain = null,
  exchangeContext = null
}) {
  const prepSpec = atkPrep && atkPrep.type ? (MELEE_PREP_PRESETS[atkPrep.type] || null) : null;
  const techSpec = MELEE_TECHNIQUES[techniqueKey] || MELEE_TECHNIQUES.standard;
  const defTechSpec = MELEE_DEF_TECHNIQUES[defTechKey] || MELEE_DEF_TECHNIQUES.standard_def;
  const atkStyleMods = getCombatantStyleModifiers(attacker);
  const defStyleMods = getCombatantStyleModifiers(defender);
  const effAtkGuard = atkGuard || attacker?.meleeState?.guard || 'neutral';
  const effDefGuard = defGuard || defender?.meleeState?.guard || 'neutral';
  const effAtkGrip = atkGrip || attacker?.meleeState?.gripMode || 'standard';
  const effDefGrip = defGrip || defender?.meleeState?.gripMode || 'standard';
  const atkGuardSpec = MELEE_GUARDS[effAtkGuard] || MELEE_GUARDS.neutral;
  const atkGripSpec = MELEE_GRIP_MODES[effAtkGrip] || MELEE_GRIP_MODES.standard;
  const defGripSpec = MELEE_GRIP_MODES[effDefGrip] || MELEE_GRIP_MODES.standard;

  const kin = computeMeleeKinematics({
    attacker,
    meleeWeapon: atkWeapon,
    attackMode,
    swingClock,
    telegraph,
    feint,
    prepType: prepSpec ? prepSpec.key : null,
    techniqueKey: techSpec.key,
    guardKey: effAtkGuard,
    gripMode: effAtkGrip,
    motion,
    terrain
  });
  if (!kin) return null;

  const atkContrast = visibility && Number.isFinite(visibility.atkContrast)
    ? clamp(visibility.atkContrast, 0, 1)
    : visibility && Number.isFinite(visibility.contrast)
      ? clamp(visibility.contrast, 0, 1)
      : 1.0;
  const defContrast = visibility && Number.isFinite(visibility.defContrast)
    ? clamp(visibility.defContrast, 0, 1)
    : atkContrast;
  const visImpair = clamp(1 - atkContrast, 0, 1);
  const defVisImpair = clamp(1 - defContrast, 0, 1);
  const defOpticFovMod = Number.isFinite(visibility?.defOpticDefModPct) ? visibility.defOpticDefModPct : 0;
  if (visImpair > 0.01) {
    kin.dispersionCm = Math.round(kin.dispersionCm * (1 + visImpair * 1.4) * 10) / 10;
  }

  const atkSkill = clamp(Number.isFinite(attacker?.meleeSkill) ? attacker.meleeSkill : (attacker?.skill ?? 5), 1, 10);
  const defSkill = clamp(Number.isFinite(defender?.meleeSkill) ? defender.meleeSkill : (defender?.skill ?? 5), 1, 10);
  const defStr = clamp(Number.isFinite(defender?.strength) ? defender.strength : 5, 1, 10);
  const defAgi = clamp(Number.isFinite(defender?.agility) ? defender.agility : 5, 1, 10);

  let reachStatus = 'in_reach';
  let reachModPct = 0;
  const effReachMaxM = atkWeapon
    ? (atkWeapon.reachMaxM || 1.0) + (kin.attackMode === 'thrust' ? atkStyleMods.thrustReachBonusM : 0) + (atkGuardSpec.reachAddM || 0)
    : 1.0;
  const effTooCloseMit = Math.max(
    prepSpec ? prepSpec.tooCloseMitigation : 0,
    techSpec.tooCloseMitigation || 0,
    atkGripSpec.tooCloseMitigation || 0,
    atkStyleMods.tooCloseMitigation || 0
  );
  if (Number.isFinite(distanceM) && atkWeapon) {
    if (distanceM > effReachMaxM + 0.05) {
      reachStatus = 'out_of_reach';
      reachModPct = -999;
    } else if (distanceM < atkWeapon.reachMinM) {
      reachStatus = 'too_close';
      reachModPct = -22 * (1 - effTooCloseMit);
    } else {
      reachModPct = kin.attackMode === 'thrust' ? 3 : 0;
    }
  }

  let postureAtkMod = 0;
  if (attacker?.posture === 'Prone') postureAtkMod -= 26;
  else if (attacker?.posture === 'Crouched') postureAtkMod -= 4;

  const prepHitBonus = prepSpec ? prepSpec.hitBonusPct : 0;
  const prepExactBonus = prepSpec ? prepSpec.exactBonusPct : 0;
  const visHitPenPct = Math.round(visImpair * 44);
  const visExactPenPct = Math.round(visImpair * 28);
  const defMotion = motion?.defMotion || null;
  const defMoveSpd = defMotion?.active ? Math.max(0, defMotion.speedMs || 0) : 0;
  const defMoveAtkPen = defMoveSpd > 0.2 ? Math.round(clamp(defMoveSpd * 1.6, 0, 9)) : 0;
  const defMoveDodgeBonus = defMoveSpd > 0.2 ? Math.round(clamp(defMoveSpd * 3.0, 0, 14)) : 0;

  const atkTer = terrain?.atkTerrain || null;
  const defTer = terrain?.defTerrain || null;
  const atkAnimalMult = getSpeciesSpec(attacker).isAnimal ? 0.65 : 1.0;
  const atkTerHitMod = atkTer ? Math.round((atkTer.meleeHitModPct || 0) * atkAnimalMult) : 0;
  const atkFatHitMod = attacker?._medCaps?.fatigue?.meleeHitModPct || 0;

  // --- Defender Medical & Defense State (evaluated before hit odds so helpless/stunned/undefended targets are far easier to hit) ---
  const med = defender?.medical;
  const defCond = med?.consciousness || 'conscious';
  const canAct = defCaps ? defCaps.canAct : (!med || defCond === 'conscious');
  const isDefUnconscious = defCond === 'unconscious' || defCond === 'dead';
  const isDefParalyzed = Boolean(med?.paralyzed);
  const isDefStunned = !isDefUnconscious && !isDefParalyzed && (defCond === 'stunned' || !canAct);
  const defLimbs = getLostLimbStats(defender);
  const defSpec = getSpeciesSpec(defender);
  const armsDisabled = Boolean(med?.armsDisabled || (!defSpec.isAnimal && defLimbs.lostArms.length > 0));
  const twoArmsLost = !defSpec.isAnimal && defLimbs.lostArms.length >= 2;
  const legsDisabled = Boolean(med?.legsDisabled || med?.paralyzed || (!defSpec.isAnimal && defLimbs.lostLegs.length > 0) || (defSpec.isAnimal && defLimbs.lostLegs.length >= 2));
  const animalOneLegLost = defSpec.isAnimal && defLimbs.lostLegs.length === 1;
  const concLoad = med?.concussionLoad || 0;
  const painLoad = med?.painLoad || 0;

  let activeDefMode = defenseMode || 'parry';
  const hasTwoHandsDef = defSpec.isAnimal || defLimbs.lostArms.length === 0;
  const canShieldDef = defCaps ? (defCaps.canUseOffhandShield ?? true) : (hasTwoHandsDef || !defWeapon || defWeapon.id === 'mwpn_unarmed');
  const hasShield = Boolean(defSpec.canUseShield && canShieldDef && defShield && defShield.id !== 'shd_none' && defWeapon?.grip !== '2h');
  if (activeDefMode === 'shield' && !hasShield) activeDefMode = (defSpec.canParryWeapon && !twoArmsLost) ? 'parry' : 'dodge';
  if (activeDefMode === 'parry' && (!defSpec.canParryWeapon || twoArmsLost)) activeDefMode = 'dodge';

  // Dynamic exchange context: Initiative / Counter-Opening, Flank/Rear, Crowding, Overload, Footwork, Clinch exposure
  const ctx = exchangeContext || {};
  const initWindMult = Number.isFinite(ctx.atkWindupMult) ? clamp(ctx.atkWindupMult, 0.55, 1.35) : 1.0;
  if (initWindMult !== 1.0) {
    kin.windupSec = Math.round(clamp(kin.windupSec * initWindMult, 0.12, 1.45) * 100) / 100;
  }
  const ctxAtkHitMod = Number.isFinite(ctx.atkHitModPct) ? ctx.atkHitModPct : 0;
  const ctxExactMod = Number.isFinite(ctx.atkExactModPct) ? ctx.atkExactModPct : 0;
  const crowdedPen = kin.attackMode === 'swing' && Number.isFinite(ctx.crowdedSwingPenPct) ? ctx.crowdedSwingPenPct : 0;
  const techHitMod = techSpec.hitModPct || 0;
  const techExactMod = (techSpec.exactModPct || 0) + (kin.damageType === 'cut' ? (atkStyleMods.exactCutBonusPct || 0) : 0);

  // Guard, Grip & Line-vs-Guard geometric modifiers
  const guardAtkHitMod = (kin.attackMode === 'thrust' ? (atkGuardSpec.thrustHitModPct || 0) : (atkGuardSpec.swingHitModPct || 0))
    + (kin.feintActive ? (atkGuardSpec.feintBonusPct || 0) : 0);
  const guardAtkExactMod = kin.attackMode === 'thrust' ? (atkGuardSpec.thrustExactModPct || 0) : 0;
  const gripAtkHitMod = (effAtkGrip !== 'standard' && techSpec.key !== 'hema_halfsword')
    ? (kin.attackMode === 'thrust' || effAtkGrip === 'sheathed' ? (atkGripSpec.thrustHitModPct || 0) : 0)
    : 0;
  const gripAtkExactMod = (effAtkGrip !== 'standard' && techSpec.key !== 'hema_halfsword')
    ? (kin.attackMode === 'thrust' || effAtkGrip === 'sheathed' ? (atkGripSpec.thrustExactModPct || 0) : 0)
    : 0;
  const lvg = evaluateLineVsGuard({
    guardKey: effDefGuard,
    attackMode: kin.attackMode,
    swingClock,
    targetRegion
  });
  const techBreaksDefGuard = Array.isArray(techSpec.breaksGuards) && techSpec.breaksGuards.includes(effDefGuard);
  const lvgDefMod = techBreaksDefGuard ? Math.min(0, lvg.defModPct) - 8 : lvg.defModPct;
  const lvgHitMod = techBreaksDefGuard ? Math.max(0, lvg.hitModPct) + 5 : lvg.hitModPct;

  // Sub-target precision: Armor Gap (Visor/Throat/Armpit) & Weapon Hand/Wrist sniping
  let regionHitMod = 0;
  let regionExactMod = 0;
  const targetPinnedOrDown = isDefUnconscious || isDefParalyzed || isDefStunned || defender?.posture === 'Prone' || Boolean(ctx.targetClinchedByOther || ctx.sharedClinch);
  if (targetRegion === 'armor_gap') {
    if (targetPinnedOrDown) {
      regionHitMod = 14;
      regionExactMod = 10;
    } else {
      regionHitMod = -16;
    }
  } else if (targetRegion === 'hand_wrist') {
    regionHitMod = techSpec.disarmRiskBonus ? -2 : -8;
    regionExactMod = techSpec.disarmRiskBonus ? 8 : 0;
  }

  // Target Vulnerability Bonuses (hitting a stunned, unconscious, paralyzed, or undefended opponent)
  let targetVulnHitMod = 0;
  let targetVulnExactMod = 0;
  let targetVulnLabel = null;
  let telegraphHitPen = kin.telegraph * 12;
  let hitMaxCap = 97;

  if (isDefUnconscious) {
    targetVulnHitMod = 38;
    targetVulnExactMod = 30;
    targetVulnLabel = 'Unconscious / Helpless (+38% Hit)';
    telegraphHitPen = 0;
    hitMaxCap = 99;
  } else if (isDefParalyzed) {
    targetVulnHitMod = 34;
    targetVulnExactMod = 25;
    targetVulnLabel = 'Paralyzed (+34% Hit)';
    telegraphHitPen = 0;
    hitMaxCap = 99;
  } else if (isDefStunned) {
    targetVulnHitMod = 26;
    targetVulnExactMod = 18;
    targetVulnLabel = 'Stunned / Guard Dropped (+26% Hit)';
    telegraphHitPen = 0;
    hitMaxCap = 98;
  } else {
    if (activeDefMode === 'none') {
      targetVulnHitMod += 15;
      targetVulnExactMod += 10;
      targetVulnLabel = 'Undefended (+15% Hit)';
      telegraphHitPen *= 0.4;
      hitMaxCap = 98;
    }
    if ((defender?.posture === 'Prone' || legsDisabled) && attacker?.posture !== 'Prone') {
      targetVulnHitMod += 10;
      targetVulnExactMod += 6;
      if (!targetVulnLabel) targetVulnLabel = 'Downed / Prone Target (+10% Hit)';
    }
    if (armsDisabled) {
      targetVulnHitMod += 8;
      if (!targetVulnLabel) targetVulnLabel = 'Arms Disabled (+8% Hit)';
    }
  }

  const rawHitPct = 42 + atkSkill * 5.4 - telegraphHitPen + reachModPct + postureAtkMod + (kin.feintActive ? 4 : 0) + prepHitBonus + techHitMod + guardAtkHitMod + gripAtkHitMod + lvgHitMod + regionHitMod + ctxAtkHitMod + targetVulnHitMod - crowdedPen - visHitPenPct - defMoveAtkPen + atkTerHitMod + atkFatHitMod;
  const hitChancePct = reachStatus === 'out_of_reach' ? 0 : Math.round(clamp(rawHitPct, 5, hitMaxCap));
  const exactRatio = clamp(0.48 + atkSkill * 0.035 - (telegraphHitPen > 0 ? kin.telegraph * 0.10 : 0) + (prepExactBonus + techExactMod + guardAtkExactMod + gripAtkExactMod + regionExactMod + ctxExactMod + targetVulnExactMod) * 0.008 - visExactPenPct * 0.006 - defMoveAtkPen * 0.008 + atkTerHitMod * 0.005, 0.22, 0.90);
  const exactPct = hitChancePct <= 0 ? 0 : Math.max(3, Math.round(clamp(hitChancePct * exactRatio, 3, hitChancePct)));

  let feintPenaltySec = 0;
  if (kin.feintActive) {
    feintPenaltySec = clamp(0.08 + 0.03 * (atkSkill - defSkill), 0.04, 0.28);
  }
  const prepReactAdd = prepSpec ? prepSpec.defReactAddSec : 0;
  const surpriseReactAdd = (atkGuardSpec.surpriseReactAddSec || 0) + (atkGripSpec.surpriseReactAddSec || 0);
  const recKind = defRecovery && defRecovery.active ? (defRecovery.kind || 'contact') : null;
  const recReactAdd = recKind === 'whiff' ? 0.14 : recKind === 'parried' ? 0.08 : recKind === 'contact' ? 0.05 : 0;
  const visReactAdd = Math.round(defVisImpair * 0.28 * 100) / 100;
  const defAnimalMult = defSpec.isAnimal ? 0.65 : 1.0;
  const terReactAdd = defTer ? Math.round((defTer.meleeReactAddSec || 0) * defAnimalMult * 100) / 100 : 0;
  const defTerBaseMod = defTer ? Math.round((defTer.meleeDefModPct || 0) * defAnimalMult) : 0;
  const defTerDodgePen = defTer ? Math.round((defTer.meleeDodgePenAdd || 0) * defAnimalMult) : 0;
  const defFatModPct = defCaps?.fatigue?.meleeDefModPct || 0;

  const reactPhysAdd = defCaps && Number.isFinite(defCaps.reactDelayAddSec)
    ? defCaps.reactDelayAddSec
    : ((concLoad / 100) * 0.16 + (painLoad / 100) * 0.08);
  const reactAgiShift = (5 - defAgi) * 0.012;
  const ctxReactAdd = Number.isFinite(ctx.defReactAddSec) ? ctx.defReactAddSec : 0;
  const reactDelaySec = clamp(
    0.40 - 0.018 * defSkill + reactAgiShift + reactPhysAdd + feintPenaltySec + prepReactAdd + surpriseReactAdd + recReactAdd + visReactAdd + terReactAdd + ctxReactAdd,
    0.16,
    1.15
  );
  const reactMarginSec = kin.windupSec - reactDelaySec;

  const ctxDefModAll = Number.isFinite(ctx.defModPct) ? ctx.defModPct : 0;
  const ctxDodgeMod = Number.isFinite(ctx.dodgeModPct) ? ctx.dodgeModPct : 0;
  const ctxParryBlocked = Boolean(ctx.parryBlocked);
  const ctxShieldBlocked = Boolean(ctx.shieldBlocked);
  if (activeDefMode === 'shield' && ctxShieldBlocked) activeDefMode = ctxParryBlocked ? 'dodge' : 'parry';
  if (activeDefMode === 'parry' && ctxParryBlocked) activeDefMode = 'dodge';

  let defenseChancePct = 0;
  let cleanDefPct = 0;
  let recoveryPenPct = 0;
  let visDefPenPct = 0;
  if (canAct && activeDefMode !== 'none' && reachStatus !== 'out_of_reach') {
    // Logistic reaction curve centered around margin = -0.05s
    const reactFactor = 1 / (1 + Math.exp(-8.5 * (reactMarginSec + 0.05)));
    const skillDiff = defSkill - atkSkill;
    const skillLeverage = clamp((atkSkill - defSkill) * 1.5, -5, 6);

    if (activeDefMode === 'dodge') {
      const encumbrancePen = defCaps?.encumbrance && Number.isFinite(defCaps.encumbrance.dodgeEncPenPct)
        ? defCaps.encumbrance.dodgeEncPenPct
        : clamp(((BODY_ARMOR_PRESETS[defender?.bodyArmor]?.massKg || 0) + (HELMET_PRESETS[defender?.helmet]?.massKg || 0) + (defShield?.massKg || 0)) * 0.8, 0, 26);
      const mobilityPen = legsDisabled ? 45 : animalOneLegLost ? 26 : (defender?.posture === 'Prone' ? 38 : defender?.posture === 'Crouched' ? 10 : 0);
      recoveryPenPct = recKind === 'whiff' ? 32 : recKind === 'parried' ? 20 : recKind === 'contact' ? 18 : 0;
      visDefPenPct = Math.round(defVisImpair * 36) - defOpticFovMod;
      const styleDodge = defStyleMods.dodgeBonusPct || 0;
      const techDodgePen = techSpec.dodgePenPct || 0;
      const dtDodgeMod = (defTechSpec.defModPct || 0) + (defTechSpec.dodgeModPct || 0);
      const baseDodge = 18 + defSkill * 4.2 + (defAgi - 5) * 3.8 + (defStr - 5) * 1.0 + skillDiff * 2.8 + (reactFactor - 0.5) * 44 + defMoveDodgeBonus + defTerBaseMod + defFatModPct + ctxDefModAll + ctxDodgeMod + Math.round(lvgDefMod * 0.4) + styleDodge + dtDodgeMod - techDodgePen - defTerDodgePen - encumbrancePen - mobilityPen - recoveryPenPct - visDefPenPct;
      defenseChancePct = Math.round(clamp(baseDodge, 4, 92));
      const cleanMult = (recKind === 'whiff' ? 0.52 : 0.62) - (prepSpec ? prepSpec.cleanMarginPenPct * 0.005 : 0) - defVisImpair * 0.14;
      cleanDefPct = Math.round(defenseChancePct * clamp(cleanMult, 0.32, 0.72));
    } else if (activeDefMode === 'shield' && hasShield) {
      const shieldBonus = (defShield.parryBonus || 0.28) * 100 + (defStyleMods.shieldBonusPct || 0);
      const armPen = armsDisabled ? 35 : 0;
      const pronePen = defender?.posture === 'Prone' ? 22 : 0;
      const prepShPen = ((prepSpec && prepSpec.shieldPenPct > 0 ? Math.max(4, prepSpec.shieldPenPct + skillLeverage * 0.5) : 0) + (techSpec.shieldPenPct || 0));
      const dtShMod = (defTechSpec.defModPct || 0) + (defTechSpec.shieldModPct || 0);
      recoveryPenPct = recKind === 'whiff' ? 15 : recKind === 'parried' ? 8 : recKind === 'contact' ? 6 : 0;
      visDefPenPct = Math.round(defVisImpair * 24) - Math.round(defOpticFovMod * 0.5);
      const baseBlock = 26 + defSkill * 4.4 + shieldBonus + skillDiff * 2.5 + (reactFactor - 0.5) * 40 + defTerBaseMod + defFatModPct + ctxDefModAll + Math.round(lvgDefMod * 0.6) + dtShMod - armPen - pronePen - prepShPen - recoveryPenPct - visDefPenPct;
      defenseChancePct = Math.round(clamp(baseBlock, 6, 95));
      const cleanMult = (recKind === 'whiff' ? 0.60 : 0.72) - (prepSpec ? prepSpec.cleanMarginPenPct * 0.005 : 0) - defVisImpair * 0.10;
      cleanDefPct = Math.round(defenseChancePct * clamp(cleanMult, 0.38, 0.76));
    } else {
      const pRating = defWeapon ? (defWeapon.parryRating ?? 0.5) : 0.28;
      const armPen = armsDisabled ? 40 : 0;
      const pronePen = defender?.posture === 'Prone' ? 25 : 0;
      const reachDiffPen = atkWeapon && defWeapon ? clamp((atkWeapon.reachMaxM - defWeapon.reachMaxM) * 8, -10, 14) : 6;
      const prepParPen = ((prepSpec && prepSpec.parryPenPct > 0 ? Math.max(6, prepSpec.parryPenPct + skillLeverage) : 0) + (techSpec.parryPenPct || 0));
      const dtParMod = (defTechSpec.defModPct || 0) + (defTechSpec.parryModPct || 0);
      const gripParMod = defGripSpec.parryModPct || 0;
      const extInsidePen = (effDefGuard === 'extended_guard' && Number.isFinite(distanceM) && defWeapon && distanceM < (defWeapon.reachMinM || 0.35) + 0.15) ? 8 : 0;
      recoveryPenPct = recKind === 'whiff' ? 34 : recKind === 'parried' ? 20 : recKind === 'contact' ? 14 : 0;
      visDefPenPct = Math.round(defVisImpair * 42) - defOpticFovMod;
      const baseParry = 14 + defSkill * 4.8 + pRating * 26 + skillDiff * 3.2 + (reactFactor - 0.5) * 42 + defTerBaseMod + defFatModPct + ctxDefModAll + lvgDefMod + gripParMod + dtParMod - reachDiffPen - extInsidePen - armPen - pronePen - prepParPen - recoveryPenPct - visDefPenPct;
      defenseChancePct = Math.round(clamp(baseParry, 4, 90));
      const cleanMult = (recKind === 'whiff' ? 0.48 : 0.60) - (prepSpec ? prepSpec.cleanMarginPenPct * 0.006 : 0) - defVisImpair * 0.15;
      cleanDefPct = Math.round(defenseChancePct * clamp(cleanMult, 0.30, 0.68));
    }
  }

  const anyVisEffect = visImpair > 0.01 || defVisImpair > 0.01 || defOpticFovMod !== 0;
  const effectiveDefTerMod = activeDefMode === 'dodge' ? defTerBaseMod - defTerDodgePen : defTerBaseMod;
  const atkFat = attacker?._medCaps?.fatigue || null;
  const defFat = defCaps?.fatigue || null;
  const anyFatigue =
    (atkFat && (atkFat.fatigue.aerobicFatiguePct >= 20 || atkFat.fatigue.anaerobicReservePct < 35 || atkFat.fatigue.adrenalinePct >= 25 || atkFat.fatigue.adrenalineCrashPct >= 12)) ||
    (defFat && (defFat.fatigue.aerobicFatiguePct >= 20 || defFat.fatigue.anaerobicReservePct < 35 || defFat.fatigue.adrenalinePct >= 25 || defFat.fatigue.adrenalineCrashPct >= 12));

  return {
    kinematics: kin,
    atkSkill,
    defSkill,
    reachStatus,
    hitChancePct,
    exactPct,
    targetVulnHitMod,
    targetVulnLabel,
    defenseMode: activeDefMode,
    hasShield,
    atkPrep: prepSpec ? { type: prepSpec.key, label: prepSpec.label, shortLabel: prepSpec.shortLabel } : null,
    defRecovery: recKind ? { active: true, kind: recKind, defensePenPct: recoveryPenPct, reactAddSec: recReactAdd } : null,
    fatigue: anyFatigue ? {
      atkTag: atkFat?.fatigue?.intensityTag || 'Rested',
      atkHitModPct: atkFat?.meleeHitModPct || 0,
      atkPowerMult: atkFat?.meleePowerMult ?? 1.0,
      atkRecovMult: atkFat?.meleeRecovMult ?? 1.0,
      defTag: defFat?.fatigue?.intensityTag || 'Rested',
      defModPct: defFat?.meleeDefModPct || 0
    } : null,
    terrain: (atkTer || defTer) ? {
      atkLabel: atkTer?.shortLabel || atkTer?.label || null,
      atkFooting: atkTer?.footingLabel || null,
      atkHitModPct: atkTerHitMod,
      atkPowerMult: kin.terrainPowerMult,
      defLabel: defTer?.shortLabel || defTer?.label || null,
      defFooting: defTer?.footingLabel || null,
      defModPct: effectiveDefTerMod,
      defReactAddSec: terReactAdd
    } : null,
    visibility: anyVisEffect ? {
      contrastPct: Math.round(atkContrast * 100),
      defContrastPct: Math.round(defContrast * 100),
      atkOpticShort: visibility?.atkOpticShort || null,
      defOpticShort: visibility?.defOpticShort || null,
      hitPenPct: visHitPenPct,
      exactPenPct: visExactPenPct,
      defPenPct: visDefPenPct,
      reactAddSec: visReactAdd,
      inSmoke: Boolean(visibility?.inSmoke),
      inFoliage: Boolean(visibility?.inFoliage),
      label: visibility?.label || 'Reduced Visibility'
    } : null,
    reactDelaySec: Math.round(reactDelaySec * 100) / 100,
    reactMarginSec: Math.round(reactMarginSec * 100) / 100,
    feintPenaltySec: Math.round(feintPenaltySec * 100) / 100,
    defenseChancePct,
    cleanDefPct,
    atkGuard: effAtkGuard,
    defGuard: effDefGuard,
    atkGrip: effAtkGrip,
    defGrip: effDefGrip,
    targetRegion,
    lineVsGuard: {
      matched: techBreaksDefGuard ? 'guard_broken' : lvg.matched,
      defModPct: lvgDefMod,
      hitModPct: lvgHitMod,
      label: techBreaksDefGuard ? `Guard Broken (${techSpec.shortLabel})` : lvg.label
    }
  };
}

/**
 * Resolve Attacker d100 + Defender d100 rolls, compute radial/angular aim error,
 * parry redirections or dodges, and passive shield coverage on unblocked hits.
 */
export function resolveMeleeExchange({
  probs,
  aimXCm = 0,
  aimYCm = 33,
  swingClock = '1:30',
  targetAspect = 'front',
  defShield = null,
  d100Atk = null,
  d100Def = null,
  rng = Math.random
}) {
  if (!probs) return null;
  const kin = probs.kinematics;
  const swingDir = SWING_DIRECTIONS[swingClock] || SWING_DIRECTIONS['1:30'];

  const atkAuto = !(Number.isFinite(d100Atk) && d100Atk >= 1 && d100Atk <= 100);
  const rollAtk = atkAuto ? (Math.floor(rng() * 100) + 1) : Math.round(d100Atk);

  const defAuto = !(Number.isFinite(d100Def) && d100Def >= 1 && d100Def <= 100);
  const rollDef = defAuto ? (Math.floor(rng() * 100) + 1) : Math.round(d100Def);

  if (probs.reachStatus === 'out_of_reach' || rollAtk > probs.hitChancePct) {
    const out = probs.reachStatus === 'out_of_reach' ? 'out_of_reach' : 'attacker_miss';
    const rec = computeMeleeRecoverySec({ kinematics: kin, outcome: out });
    return {
      outcome: out,
      summary: out === 'out_of_reach'
        ? 'Target Out of Melee Reach — Swing Fell Short'
        : `Attacker Missed (d100 ${rollAtk} > ${probs.hitChancePct}%)`,
      rollAtk,
      atkAuto,
      rollDef: null,
      defAuto,
      impactXCm: aimXCm,
      impactYCm: aimYCm,
      swingDir,
      energyMultiplier: 0,
      isGlancing: false,
      shieldIntercepted: false,
      recoverySec: rec.recoverySec,
      recoveryKind: rec.recoveryKind
    };
  }

  // Compute aim offset within hit window
  let impactXCm = aimXCm;
  let impactYCm = aimYCm;
  let isMarginalHit = false;
  if (rollAtk > probs.exactPct && probs.hitChancePct > probs.exactPct) {
    isMarginalHit = true;
    const t = clamp((rollAtk - probs.exactPct) / (probs.hitChancePct - probs.exactPct), 0, 1);
    const driftCm = (0.35 + 1.15 * t) * kin.dispersionCm;
    const randSign = (rng() < 0.5 ? -1 : 1);
    if (kin.attackMode === 'swing') {
      // Swing drifts perpendicular to travel (high/low along body) or pulls short horizontally
      const px = -swingDir.dy * randSign;
      const py = swingDir.dx * randSign;
      impactXCm += px * driftCm * 0.75 + swingDir.dx * driftCm * 0.25;
      impactYCm += py * driftCm * 0.75 + swingDir.dy * driftCm * 0.25;
    } else {
      const ang = rng() * Math.PI * 2;
      impactXCm += Math.cos(ang) * driftCm;
      impactYCm += Math.sin(ang) * driftCm;
    }
  } else {
    const jitter = kin.dispersionCm * 0.18;
    const ang = rng() * Math.PI * 2;
    impactXCm += Math.cos(ang) * jitter;
    impactYCm += Math.sin(ang) * jitter;
  }

  // Defense Roll Evaluation
  let outcome = 'clean_hit';
  let energyMultiplier = isMarginalHit ? 0.85 : 1.0;
  let isGlancing = isMarginalHit;
  let shieldIntercepted = false;
  let summary = '';

  if (probs.defenseChancePct > 0 && rollDef <= probs.cleanDefPct) {
    if (probs.defenseMode === 'dodge') {
      outcome = 'dodged';
      energyMultiplier = 0;
      summary = `Defender Dodged Cleanly (Atk ${rollAtk} <= ${probs.hitChancePct}% | Def ${rollDef} <= ${probs.cleanDefPct}%)`;
    } else if (probs.defenseMode === 'shield') {
      outcome = 'shield_blocked';
      shieldIntercepted = true;
      energyMultiplier = 1.0;
      summary = `Shield Blocked Cleanly (Atk ${rollAtk} | Def ${rollDef} <= ${probs.cleanDefPct}%)`;
    } else {
      outcome = 'parried';
      energyMultiplier = 0;
      summary = `Parried Cleanly (Atk ${rollAtk} | Def ${rollDef} <= ${probs.cleanDefPct}%)`;
    }
  } else if (probs.defenseChancePct > 0 && rollDef <= probs.defenseChancePct) {
    // Glancing / Redirected Defense!
    outcome = 'deflected_hit';
    isGlancing = true;
    energyMultiplier = probs.defenseMode === 'shield' ? 0.45 : 0.60;
    const pushSide = impactXCm >= 0 ? 1 : -1;
    if (probs.defenseMode === 'dodge') {
      // Defender steps sideways/back -> target center shifts laterally away from midline
      impactXCm += (rng() < 0.5 ? -1 : 1) * (12 + rng() * 10);
      impactYCm -= 4 + rng() * 6;
      summary = `Partial Dodge — Glancing/Displaced Hit (Def ${rollDef} <= ${probs.defenseChancePct}%)`;
    } else {
      // Parry/shield shoves blow outward toward arms/shoulders/flank
      impactXCm += pushSide * (14 + rng() * 8);
      impactYCm += (rng() - 0.5) * 14;
      summary = `Partial ${probs.defenseMode === 'shield' ? 'Shield Deflect' : 'Parry'} — Redirected Blow (Def ${rollDef} <= ${probs.defenseChancePct}%)`;
    }
  } else {
    // Defense failed -> check passive held shield frontal/left-flank coverage
    const frontal = targetAspect === 'front' || targetAspect === 'front-left' || targetAspect === 'side-left';
    if (probs.hasShield && defShield && frontal && impactYCm >= -45 && impactYCm <= 45) {
      const shFrac = defShield.passiveCoverFrac || 0;
      // Shield passively guards center-left chest/abdomen/left arm proportional to size
      const halfW = (defShield.widthCm || 40) * 0.38;
      if (Math.abs(impactXCm + 6) <= halfW && rng() < shFrac * 1.15) {
        shieldIntercepted = true;
        outcome = 'shield_blocked';
        summary = `Struck Held Shield Passively (Def ${rollDef} > ${probs.defenseChancePct}%)`;
      }
    }
    if (outcome === 'clean_hit') {
      const defMsg = probs.defenseChancePct > 0 ? `Def ${rollDef} > ${probs.defenseChancePct}%` : 'Undefended';
      summary = `${isMarginalHit ? 'Marginal' : 'Direct'} Melee Hit (Atk ${rollAtk} <= ${probs.hitChancePct}% | ${defMsg})`;
    }
  }

  const rec = computeMeleeRecoverySec({ kinematics: kin, outcome });
  return {
    outcome,
    summary,
    rollAtk,
    atkAuto,
    rollDef: probs.defenseChancePct > 0 ? rollDef : null,
    defAuto,
    impactXCm: Math.round(impactXCm * 10) / 10,
    impactYCm: Math.round(impactYCm * 10) / 10,
    swingDir,
    energyMultiplier,
    isGlancing,
    shieldIntercepted,
    recoverySec: rec.recoverySec,
    recoveryKind: rec.recoveryKind
  };
}

/**
 * Evaluate non-ballistic armor/shield defeat and Cut / Pierce / Blunt terminal tissue trauma
 * on the resolved SVG silhouette hit stack.
 */
export function evaluateMeleeTerminal({
  hitZone,
  hitLimb = null,
  zoneProfile = null,
  anatomyHits = [],
  attacker = null,
  target = null,
  atkWeapon,
  kinematics,
  exchange,
  bodyArmorId = 'none',
  helmetId = 'none',
  defShield = null,
  techniqueKey = null,
  defTechKey = 'standard_def',
  targetRegion = null,
  gripMode = null
}) {
  if (!kinematics || !exchange) return null;

  if (exchange.outcome === 'attacker_miss' || exchange.outcome === 'out_of_reach' || exchange.outcome === 'dodged' || exchange.outcome === 'parried') {
    return {
      isMelee: true,
      damageType: kinematics.damageType,
      hitZone: 'Miss',
      organs: [],
      stoppedBy: exchange.outcome === 'parried' ? 'parry' : null,
      shieldResult: null,
      armorResult: null,
      totalDepthCm: 0,
      penetrationCm: 0,
      exited: false,
      exitVelocityMs: 0,
      exitEnergyJ: 0,
      totalEnergyDepositedJ: 0,
      totalCrushCm3: 0,
      maxTempCavityCm: 0,
      layers: [],
      layerResults: [],
      profile: [],
      trauma: {
        flags: [exchange.outcome === 'parried' ? 'Parried' : exchange.outcome === 'dodged' ? 'Dodged' : 'Missed'],
        bleedRate: 'None',
        incapacitation: exchange.summary
      },
      prognosis: null
    };
  }

  const techSpec = MELEE_TECHNIQUES[techniqueKey || kinematics.techniqueKey] || MELEE_TECHNIQUES.standard;
  const defTechSpec = MELEE_DEF_TECHNIQUES[defTechKey] || MELEE_DEF_TECHNIQUES.standard_def;
  const absMult = Number.isFinite(defTechSpec?.energyAbsorbMult) ? defTechSpec.energyAbsorbMult : 1.0;
  const effEnergyJ = kinematics.kineticEnergyJ * exchange.energyMultiplier * absMult;
  const effImpulseNs = kinematics.impulseNs * Math.sqrt(Math.max(0.05, exchange.energyMultiplier * absMult));

  // If hit hit an empty region outside the target SVG after redirection/dodge -> Miss!
  if (!hitZone || hitZone === 'Miss' || !zoneProfile) {
    if (exchange.shieldIntercepted && defShield) {
      return {
        isMelee: true,
        damageType: kinematics.damageType,
        hitZone: 'Shield',
        organs: [],
        stoppedBy: 'shield',
        shieldResult: { label: defShield.name, absorbedJ: Math.round(effEnergyJ) },
        armorResult: null,
        totalDepthCm: 0,
        penetrationCm: 0,
        exited: false,
        totalEnergyDepositedJ: 0,
        totalCrushCm3: 0,
        maxTempCavityCm: 0,
        layers: [],
        layerResults: [],
        profile: [],
        trauma: { flags: ['Blocked by Shield'], bleedRate: 'None', incapacitation: 'Blocked by Shield' },
        prognosis: null
      };
    }
    return {
      isMelee: true,
      damageType: kinematics.damageType,
      hitZone: 'Miss',
      organs: [],
      stoppedBy: null,
      shieldResult: null,
      armorResult: null,
      totalDepthCm: 0,
      penetrationCm: 0,
      exited: false,
      totalEnergyDepositedJ: 0,
      totalCrushCm3: 0,
      maxTempCavityCm: 0,
      layers: [],
      layerResults: [],
      profile: [],
      trauma: { flags: ['Glanced Off / Missed'], bleedRate: 'None', incapacitation: exchange.summary },
      prognosis: null
    };
  }

  const layers = buildTissueStack({ hitZone, zoneProfile, anatomyHits, angleOfFallDeg: 0, target });
  if (layers.length === 0) return null;
  const totalDepthCm = Math.round(layers.reduce((acc, l) => acc + l.thicknessCm, 0) * 10) / 10;

  // Step 1: Held Shield Block Resolution
  let remainingEnergyJ = effEnergyJ;
  let remainingImpulseNs = effImpulseNs;
  let forceBluntOnly = false;
  let shieldResult = null;
  if (exchange.shieldIntercepted && defShield) {
    const thresholdJ = kinematics.damageType === 'pierce'
      ? (defShield.pierceDefeatJ || 400)
      : kinematics.damageType === 'cut'
        ? (defShield.cutDefeatJ || 600)
        : 9999;
    const bluntThrough = remainingImpulseNs * (1 - (defShield.bluntDamping || 0.6));
    if (remainingEnergyJ <= thresholdJ) {
      shieldResult = {
        label: defShield.name,
        penetrated: false,
        energyAbsorbedJ: Math.round(remainingEnergyJ)
      };
      return {
        isMelee: true,
        damageType: 'blunt',
        hitZone,
        organs: [],
        stoppedBy: 'shield',
        shieldResult,
        armorResult: null,
        totalDepthCm,
        penetrationCm: 0,
        exited: false,
        totalEnergyDepositedJ: 0,
        totalCrushCm3: 0,
        maxTempCavityCm: 0,
        layers,
        layerResults: [],
        profile: [],
        trauma: {
          flags: ['Blocked by Shield'],
          bleedRate: 'None',
          incapacitation: bluntThrough >= 22 ? 'Shield Impact Shock' : 'Blocked by Shield'
        },
        prognosis: bluntThrough >= 22 ? {
          incapacitationPct: clamp(Math.round(bluntThrough * 0.7), 5, 35),
          incapacitationDriver: 'Heavy Shield Shock Transfer',
          knockdownPct: clamp(Math.round(bluntThrough * 0.85), 8, 55),
          knockdownDriver: 'Shield Push / Stagger',
          criticalTimeSec: null,
          criticalTimeLabel: 'Non-Critical',
          stabilizationNote: 'Brace arm fatigue / mild contusion',
          healingDaysMin: 1,
          healingDaysMax: 5,
          healingLabel: '1–5 days',
          survivalRates: { untreatedPct: 99, firstAidPct: 99, aidStationPct: 99, hospitalPct: 99 },
          flags: ['Blocked by Shield']
        } : null
      };
    }
    remainingEnergyJ -= thresholdJ * 0.75;
    shieldResult = { label: defShield.name, penetrated: true, energyAbsorbedJ: Math.round(thresholdJ * 0.75) };
  }

  // Step 2: Non-Ballistic Armor Evaluation
  let armorResult = null;
  let activeArmor = null;
  if (hitZone === 'Head / Cranium') {
    const hPreset = HELMET_PRESETS[helmetId];
    if (hPreset && hPreset.thicknessMm > 0) activeArmor = hPreset;
  } else {
    const bPreset = BODY_ARMOR_PRESETS[bodyArmorId];
    if (bPreset && bPreset.thicknessMm > 0 && hitZoneMatchesArmorCover(hitZone, bPreset.covers)) {
      activeArmor = bPreset;
    }
  }

  const modeProf = kinematics.modeProfile;
  const dmgType = kinematics.damageType;
  const effGripKey = gripMode || kinematics.gripMode || 'standard';
  const effGripSpec = MELEE_GRIP_MODES[effGripKey] || MELEE_GRIP_MODES.standard;
  const isShortBlade = atkWeapon?.category === 'blade_short';
  const isArmorGapTargeted = targetRegion === 'armor_gap' && dmgType === 'pierce';
  if (activeArmor) {
    if (dmgType === 'blunt') {
      const gripCrush = (!isShortBlade && effGripSpec.bluntArmorCrushMult > 1) ? effGripSpec.bluntArmorCrushMult : 1.0;
      const crushMult = Math.max(techSpec?.bluntArmorCrushMult || 1.0, gripCrush);
      const effDamp = clamp((activeArmor.bluntDamping ?? 0.25) / crushMult, 0.08, 0.92);
      const dampedE = remainingEnergyJ * (1 - effDamp) * (crushMult > 1 ? 1.15 : 1.0);
      const dampedImp = remainingImpulseNs * (1 - effDamp) * (crushMult > 1 ? 1.15 : 1.0);
      armorResult = {
        label: activeArmor.label,
        penetrated: false,
        energyAbsorbedJ: Math.round(Math.max(0, remainingEnergyJ - dampedE)),
        note: `Blunt damped ${Math.round(effDamp * 100)}%${crushMult > 1 ? ' (Armor Crush)' : ''}`
      };
      remainingEnergyJ = Math.max(4, dampedE);
      remainingImpulseNs = Math.max(2, dampedImp);
    } else if (dmgType === 'cut') {
      const cutThreshold = activeArmor.cutDefeatJ ?? 100;
      if (remainingEnergyJ <= cutThreshold) {
        const bleedJ = remainingEnergyJ * (1 - (activeArmor.bluntDamping ?? 0.25)) * 0.75;
        armorResult = {
          label: activeArmor.label,
          penetrated: false,
          energyAbsorbedJ: Math.round(remainingEnergyJ),
          bfdMm: Math.round(clamp(Math.sqrt(bleedJ) * (activeArmor.bfdScale ?? 0.4), 1, 42))
        };
        if (armorResult.bfdMm < 14) {
          return {
            isMelee: true,
            damageType: 'blunt',
            hitZone,
            organs: [],
            stoppedBy: 'armor',
            shieldResult,
            armorResult,
            totalDepthCm,
            penetrationCm: 0,
            exited: false,
            totalEnergyDepositedJ: 0,
            totalCrushCm3: 0,
            maxTempCavityCm: 0,
            layers,
            layerResults: [],
            profile: [],
            trauma: { flags: ['Stopped by Armor'], bleedRate: 'None', incapacitation: 'Armor Defeat (Cut Stopped)' },
            prognosis: {
              incapacitationPct: 3,
              incapacitationDriver: 'Minor Armor Bruise',
              criticalTimeSec: null,
              criticalTimeLabel: 'Non-Critical',
              stabilizationNote: 'Superficial bruising under armor',
              healingDaysMin: 1,
              healingDaysMax: 3,
              healingLabel: '1–3 days',
              survivalRates: { untreatedPct: 99, firstAidPct: 99, aidStationPct: 99, hospitalPct: 99 },
              flags: ['Stopped by Armor']
            }
          };
        }
        // Significant blunt shock transfers beneath defeated cut
        forceBluntOnly = true;
        remainingEnergyJ = bleedJ;
        remainingImpulseNs *= (1 - (activeArmor.bluntDamping ?? 0.25)) * 0.85;
      } else {
        remainingEnergyJ -= cutThreshold * 0.65;
        armorResult = { label: activeArmor.label, penetrated: true, energyAbsorbedJ: Math.round(cutThreshold * 0.65) };
      }
    } else if (dmgType === 'pierce') {
      // Narrow sharp tips concentrate stress and bypass soft weaves like Kevlar; Half-Sword/Soete or explicit Armor-Gap thrust bypasses rigid plate shell via visor/throat/armpit!
      const tipMm2 = Math.max(2.0, modeProf.tipAreaMm2 || 6.0);
      const tipFactor = clamp((tipMm2 / 7.5), 0.35, 1.45) * (activeArmor.pierceTipFactor ?? 1.0);
      const baseGapMult = Math.max(techSpec?.armorGapPierceMult || 1.0, effGripSpec?.armorGapPierceMult || 1.0);
      const effectiveGapMult = isArmorGapTargeted ? Math.max(baseGapMult, 2.6) : baseGapMult;
      const gapScale = 1 / Math.max(1.0, effectiveGapMult);
      const pierceThreshold = (activeArmor.pierceDefeatJ ?? 50) * tipFactor * gapScale;
      if (remainingEnergyJ <= pierceThreshold) {
        const bleedJ = remainingEnergyJ * (1 - (activeArmor.bluntDamping ?? 0.25)) * 0.65;
        armorResult = {
          label: activeArmor.label,
          penetrated: false,
          energyAbsorbedJ: Math.round(remainingEnergyJ),
          bfdMm: Math.round(clamp(Math.sqrt(bleedJ) * (activeArmor.bfdScale ?? 0.4), 1, 38))
        };
        if (armorResult.bfdMm < 15) {
          return {
            isMelee: true,
            damageType: 'blunt',
            hitZone,
            organs: [],
            stoppedBy: 'armor',
            shieldResult,
            armorResult,
            totalDepthCm,
            penetrationCm: 0,
            exited: false,
            totalEnergyDepositedJ: 0,
            totalCrushCm3: 0,
            maxTempCavityCm: 0,
            layers,
            layerResults: [],
            profile: [],
            trauma: { flags: ['Stopped by Armor'], bleedRate: 'None', incapacitation: 'Armor Defeat (Thrust Stopped)' },
            prognosis: {
              incapacitationPct: 3,
              incapacitationDriver: 'Minor Armor Contusion',
              criticalTimeSec: null,
              criticalTimeLabel: 'Non-Critical',
              stabilizationNote: 'Superficial bruising under armor',
              healingDaysMin: 1,
              healingDaysMax: 3,
              healingLabel: '1–3 days',
              survivalRates: { untreatedPct: 99, firstAidPct: 99, aidStationPct: 99, hospitalPct: 99 },
              flags: ['Stopped by Armor']
            }
          };
        }
        forceBluntOnly = true;
        remainingEnergyJ = bleedJ;
        remainingImpulseNs *= (1 - (activeArmor.bluntDamping ?? 0.25)) * 0.85;
      } else {
        remainingEnergyJ -= pierceThreshold * 0.55;
        armorResult = { label: activeArmor.label, penetrated: true, energyAbsorbedJ: Math.round(pierceThreshold * 0.55) };
      }
    }
  }

  // Step 3: Layer-by-layer Mechanical Tissue Solver (Cut / Pierce / Blunt)
  const resolvedType = forceBluntOnly ? 'blunt' : dmgType;
  const layerResults = [];
  const profile = [];
  let sCm = 0;
  let meleeBleedBonusMlSec = 0;
  let meleeConcussionAdd = 0;
  let meleeUnconProb = 0;
  let meleePainAdd = 0;
  let meleeIncapProb = 0;

  if (resolvedType === 'blunt') {
    // Non-penetrating mechanical stress wave + bone bending fracture + brain acceleration
    const areaCm2 = clamp((modeProf.tipAreaMm2 ? modeProf.tipAreaMm2 / 100 : (modeProf.edgeWidthMm || 20) * (modeProf.contactLenCm || 6) / 10), 2.5, 45);
    const stressFactor = remainingEnergyJ / Math.sqrt(areaCm2);
    const penetrationLimitCm = Math.min(totalDepthCm, clamp(1.2 + remainingImpulseNs * 0.14, 1.0, 12.0));
    let eLeft = remainingEnergyJ;
    const isHead = hitZone.includes('Head');
    const isThorax = hitZone.includes('Thorax');
    const isAbdomen = hitZone.includes('Abdomen');
    const isNeck = hitZone.includes('Neck');
    let skullFractured = false;

    layers.forEach((layer) => {
      const startDepthCm = Math.round(sCm * 10) / 10;
      const tInfo = TISSUE_PROPERTIES[layer.type] || TISSUE_PROPERTIES.muscle;
      const isBone = layer.type === 'bone' || layer.type === 'rib_bone';
      const fracPct = clamp((penetrationLimitCm - startDepthCm) / Math.max(0.5, layer.thicknessCm), 0.15, 1.0);
      const fracE = eLeft * (isBone ? 0.52 : 0.26) * fracPct;
      eLeft = Math.max(0, eLeft - fracE * 0.45);
      const endDepthCm = Math.round((startDepthCm + layer.thicknessCm * 0.45) * 10) / 10;
      sCm = Math.min(totalDepthCm, startDepthCm + layer.thicknessCm);

      let status = 'Bruised / Contused';
      let effDepJ = Math.round(fracE * 10) / 10;
      if (isBone) {
        const boneThresh = layer.type === 'rib_bone' ? 20 : (layer.label.includes('Skull') ? 34 : 28);
        const boneStress = stressFactor + remainingImpulseNs * 0.42;
        if (boneStress >= boneThresh * 1.05) {
          status = 'Fractured / Shattered';
          effDepJ = Math.max(effDepJ, layer.type === 'rib_bone' ? 32 : 62);
          if (layer.label.includes('Skull')) skullFractured = true;
        } else if (boneStress >= boneThresh * 0.60) {
          status = 'Chipped / Cracked';
          effDepJ = Math.max(effDepJ, 15);
        } else {
          status = 'Intact (Contused)';
        }
      } else if (layer.type === 'brain') {
        const koBoost = techSpec?.koMult || 1.0;
        const gSeverity = clamp(((remainingImpulseNs * 2.2 + stressFactor * 0.42) * koBoost) / 115, 0.08, 1.0);
        meleeConcussionAdd = Math.max(meleeConcussionAdd, Math.round(18 + 68 * gSeverity));
        meleeUnconProb = Math.max(meleeUnconProb, clamp(0.10 + 0.76 * gSeverity, 0.05, 0.92));
        // Only deposit penetrating-level brain energy if the skull actually fractured; otherwise closed-skull concussion drives KO/stun
        effDepJ = skullFractured ? Math.max(effDepJ, 24) : Math.min(effDepJ, 7.5);
        status = skullFractured ? 'Depressed Skull Contusion' : gSeverity >= 0.62 ? 'Severe Concussion / KO' : gSeverity >= 0.30 ? 'Moderate Concussion' : 'Mild Concussive Shock';
      } else if (isThorax && (layer.type === 'lung' || layer.type === 'heart')) {
        const vc = (remainingImpulseNs / 18) * (remainingEnergyJ / 180);
        if (vc >= 0.85) {
          status = 'Blunt Contusion';
          effDepJ = Math.max(effDepJ, 22);
        }
      } else if (layer.type === 'skin' && stressFactor >= 42) {
        status = 'Split / Lacerated';
        meleeBleedBonusMlSec += 0.30;
      }

      layerResults.push({
        type: layer.type,
        label: layer.label,
        color: tInfo.color,
        startDepthCm,
        endDepthCm,
        thicknessCm: layer.thicknessCm,
        energyDepositedJ: effDepJ,
        crushVolCm3: layer.type === 'skin' ? 0.5 : 1.2,
        tempCavityPeakCm: 0,
        exitVelMs: 0,
        status
      });
    });

    if (isHead && meleeConcussionAdd === 0) {
      const koBoost = techSpec?.koMult || 1.0;
      const gSeverity = clamp(((remainingImpulseNs * 2.1 + remainingEnergyJ * 0.25) * koBoost) / 115, 0.06, 0.88);
      meleeConcussionAdd = Math.round(14 + 58 * gSeverity);
      meleeUnconProb = clamp(0.08 + 0.66 * gSeverity, 0.04, 0.86);
    }

    // Realistic mechanical blunt pain & visceral/body-blow shock (solar plexus, liver, ribs, heavy limb impact)
    meleePainAdd = Math.round(clamp(7 + stressFactor * 0.62 + remainingImpulseNs * 0.34, 7, 52));
    const bodyShockMult = isNeck ? 1.35 : (isAbdomen || isThorax) ? 1.15 : 0.72;
    meleeIncapProb = clamp(((stressFactor * 0.55 + remainingImpulseNs * 0.72) * bodyShockMult) / 100, 0.08, 0.64);
    if (isAbdomen && stressFactor >= 24) {
      meleeBleedBonusMlSec += clamp((stressFactor - 20) * 0.03, 0.2, 1.4);
    }

    profile.push(
      { depthCm: 0, permRadiusCm: 0.9, tempRadiusCm: 0 },
      { depthCm: Math.round(penetrationLimitCm * 10) / 10, permRadiusCm: 0.4, tempRadiusCm: 0 }
    );
  } else {
    // CUT or PIERCE penetrating blade mechanics
    const isCut = resolvedType === 'cut';
    const sharpnessMult = isCut
      ? clamp(24 / Math.max(14, modeProf.bevelDeg || 24), 0.70, 1.45)
      : clamp(22 / Math.max(10, modeProf.taperDeg || 20), 0.75, 1.55);
    const contactLenCm = isCut ? Math.max(4.0, modeProf.contactLenCm || 8.0) : 1.8;
    const tipAreaMm2 = isCut ? Math.max(3.5, (modeProf.edgeWidthMm || 0.5) * contactLenCm * 3.0) : Math.max(2.0, modeProf.tipAreaMm2 || 6.0);

    let eAvail = remainingEnergyJ * sharpnessMult;
    const channelRadCm = clamp(Math.sqrt(tipAreaMm2 / Math.PI) * 0.14, 0.25, 1.6);

    for (const layer of layers) {
      if (eAvail <= 0.8) break;
      const startDepthCm = Math.round(sCm * 10) / 10;
      const tInfo = TISSUE_PROPERTIES[layer.type] || TISSUE_PROPERTIES.muscle;
      const isBone = layer.type === 'bone' || layer.type === 'rib_bone';

      // Energy resistance per cm of depth along blade edge/point
      let resistJPerCm = 3.2;
      if (layer.type === 'skin') resistJPerCm = isCut ? (12.0 + contactLenCm * 1.1) : (9.5 + tipAreaMm2 * 1.3);
      else if (layer.type === 'muscle' || layer.type === 'viscera') resistJPerCm = isCut ? (4.8 + contactLenCm * 0.45) : (2.6 + tipAreaMm2 * 0.35);
      else if (layer.type === 'lung') resistJPerCm = 2.0 + contactLenCm * 0.2;
      else if (layer.type === 'heart' || layer.type === 'liver' || layer.type === 'brain' || layer.type === 'artery') resistJPerCm = isCut ? 4.2 : 2.3;
      else if (layer.type === 'rib_bone') resistJPerCm = isCut ? 18.0 : 12.0;
      else if (layer.type === 'bone') resistJPerCm = isCut ? 52.0 : 38.0;

      const depthWedge = isCut ? (1 + sCm * 0.16) : 1.0;
      const fullCostJ = resistJPerCm * depthWedge * layer.thicknessCm;
      const penFrac = clamp(eAvail / Math.max(0.5, fullCostJ), 0, 1);
      const penCm = Math.round(layer.thicknessCm * penFrac * 10) / 10;
      const depJ = Math.round(Math.min(eAvail, fullCostJ) * 10) / 10;
      eAvail = Math.max(0, eAvail - depJ);
      sCm = Math.round((startDepthCm + penCm) * 10) / 10;

      const crushVolCm3 = Math.round(penCm * (isCut ? contactLenCm * 0.38 : Math.PI * channelRadCm * channelRadCm) * 10) / 10;

      let status = 'Lacerated';
      if (isBone) {
        const boneBreakThresh = layer.type === 'rib_bone' ? 18 : 42;
        if (depJ >= boneBreakThresh || penFrac >= 0.85) status = 'Fractured / Cleft';
        else if (depJ >= 9) status = 'Scored / Chipped';
        else status = 'Blocked by Bone';
      } else if (layer.type === 'artery') {
        status = penCm >= layer.thicknessCm * 0.35 ? 'Severed (Massive Bleed)' : 'Nicked / Grazed';
      } else if (layer.type === 'brain' || layer.type === 'heart' || layer.type === 'liver') {
        status = penFrac >= 0.5 ? 'Severe Laceration' : 'Penetrated';
      } else if (isCut && layer.type === 'muscle' && penCm >= 1.5) {
        status = 'Deep Slash Laceration';
        meleeBleedBonusMlSec += clamp(contactLenCm * 0.16 * penFrac, 0.25, 2.2);
      } else if (!isCut && layer.type === 'muscle' && penCm >= 1.2) {
        status = 'Deep Stab Channel';
        meleeBleedBonusMlSec += clamp(penCm * 0.18, 0.30, 1.8);
      } else if (isCut && layer.type === 'skin') {
        status = `Gash (${contactLenCm.toFixed(1)} cm)`;
        meleeBleedBonusMlSec += 0.45;
      } else if (!isCut && layer.type === 'skin') {
        status = 'Puncture Entry';
        meleeBleedBonusMlSec += 0.25;
      }

      layerResults.push({
        type: layer.type,
        label: layer.label,
        color: tInfo.color,
        startDepthCm,
        endDepthCm: sCm,
        thicknessCm: layer.thicknessCm,
        energyDepositedJ: depJ,
        crushVolCm3,
        tempCavityPeakCm: 0,
        exitVelMs: 0,
        status
      });

      if (profile.length === 0) {
        profile.push({ depthCm: 0, permRadiusCm: isCut ? clamp(contactLenCm * 0.25, 0.6, 2.5) : channelRadCm, tempRadiusCm: 0 });
      }
      profile.push({
        depthCm: sCm,
        permRadiusCm: Math.max(0.15, (isCut ? clamp(contactLenCm * 0.22 * (1 - sCm / (totalDepthCm + 6)), 0.3, 2.2) : channelRadCm * (1 - 0.3 * (sCm / Math.max(1, totalDepthCm))))),
        tempRadiusCm: 0
      });

      if (isBone && !status.includes('Fractured')) {
        // Hard cortical bone halts edge/point penetration cleanly!
        break;
      }
    }

    // Realistic blade laceration/stab pain & soft-tissue traumatic shock (blades slice cleanly at low J!)
    meleePainAdd = Math.round(clamp(12 + sCm * (isCut ? 2.2 : 2.5) + (isCut ? contactLenCm * 0.95 : 2.5), 12, 58));
    meleeIncapProb = clamp(sCm * (isCut ? 0.036 : 0.034) + (isCut ? contactLenCm * 0.014 : 0.07), 0.12, 0.64);
  }

  const totalEnergyDepositedJ = Math.round(layerResults.reduce((acc, l) => acc + l.energyDepositedJ, 0) * 10) / 10;
  const totalCrushCm3 = Math.round(layerResults.reduce((acc, l) => acc + l.crushVolCm3, 0) * 10) / 10;
  const penetrationCm = resolvedType === 'blunt' ? 0 : Math.min(totalDepthCm, Math.round(sCm * 10) / 10);
  const exited = resolvedType !== 'blunt' && penetrationCm >= totalDepthCm - 0.15;

  const trauma = summarizeTrauma(layerResults, totalEnergyDepositedJ, totalCrushCm3, hitZone, exited, true);
  if (resolvedType === 'blunt') {
    trauma.flags = Array.from(new Set(trauma.flags.filter((f) => f !== 'Bullet Retained / Lodged')));
    if (meleeConcussionAdd >= 35 && !trauma.flags.includes('Blunt Concussion')) {
      trauma.flags.push('Blunt Concussion');
    }
    if (armorResult) trauma.flags.push('Through Armor (Blunt Transfer)');
    if (trauma.incapacitation === 'Light / Pain' && meleeConcussionAdd >= 45) {
      trauma.incapacitation = 'Concussive Stunning / KO Risk';
    }
  } else {
    if (resolvedType === 'cut' && meleeBleedBonusMlSec >= 0.8 && !trauma.flags.includes('Deep Laceration')) {
      trauma.flags.push('Deep Laceration');
      if (trauma.bleedRate === 'Minimal' || trauma.bleedRate === 'Low-Moderate') trauma.bleedRate = 'Moderate-Heavy';
    }
    if (armorResult?.penetrated) trauma.flags.push('Penetrated Armor');
  }

  const resolvedHitLimb = hitLimb || inferLimbKeyFromHitZone(hitZone);
  const amputation = resolvedType === 'cut'
    ? evaluateLimbAmputation({
        hitZone,
        hitLimb: resolvedHitLimb,
        zoneProfile,
        layerResults,
        totalEnergyDepositedJ,
        totalCrushCm3,
        maxTempCavityCm: 0,
        target,
        isMelee: true,
        damageType: resolvedType
      })
    : null;
  if (amputation && amputation.riskPct >= 15) {
    trauma.flags.push(`Traumatic Amputation Risk (${amputation.riskPct}%)`);
    if (amputation.riskPct >= 50) {
      trauma.bleedRate = 'Severe (Arterial)';
      trauma.incapacitation = 'Traumatic Limb Severing';
    }
  }

  const prognosis = computeMedicalPrognosis({
    layerResults,
    totalEnergyDepositedJ,
    totalCrushCm3,
    maxTempCavityCm: 0,
    trauma,
    target,
    isMelee: true,
    damageType: resolvedType,
    amputation,
    hitZone,
    momentumNs: effImpulseNs,
    impactVelocityMs: kinematics.impactSpeedMs || 0
  });
  if ((prognosis?.knockdownPct || 0) >= 35 && !trauma.flags.some((f) => f.includes('Knockdown'))) {
    trauma.flags.push(`Knockdown Risk (${prognosis.knockdownPct}%)`);
  }
  if (isArmorGapTargeted && armorResult?.penetrated) {
    trauma.flags.push('Armor Gap Bypassed (Visor / Throat / Gusset)');
  }
  if ((targetRegion === 'hand_wrist' || techSpec?.disarmRiskBonus) && effEnergyJ >= 22 && (!armorResult || armorResult.penetrated || resolvedType === 'blunt')) {
    trauma.flags.push('Weapon Hand / Grip Disrupted (Disarm Risk)');
  }

  if (prognosis) {
    if (meleeIncapProb > 0) {
      const baseP = clamp((prognosis.incapacitationPct || 0) / 100, 0, 0.99);
      const combinedP = 1 - (1 - baseP) * (1 - meleeIncapProb * 0.85);
      const nextIncap = Math.round(clamp(Math.max(prognosis.incapacitationPct, combinedP * 100), 1, 99));
      if (nextIncap > prognosis.incapacitationPct + 6 && prognosis.incapacitationDriver === 'Soft-Tissue Trauma') {
        prognosis.incapacitationDriver = resolvedType === 'blunt'
          ? 'Blunt Force Shock / Impact Pain'
          : (resolvedType === 'cut' ? 'Deep Laceration / Hemorrhagic Pain' : 'Deep Penetrating Stab Trauma');
      }
      prognosis.incapacitationPct = nextIncap;
    }
    if (meleeUnconProb > 0) {
      prognosis.incapacitationPct = Math.max(prognosis.incapacitationPct, Math.round(clamp(meleeUnconProb * 125, 8, 96)));
      if (meleeConcussionAdd >= 25) prognosis.incapacitationDriver = 'Cranial Impulse / Concussion';
    }
  }
  const atkStyles = getCombatantStyleModifiers(attacker);
  const punchSelfMult = (techSpec?.handInjuryMult ?? (atkWeapon?.category === 'unarmed' ? 1.0 : 0)) * (atkStyles.selfInjuryMult || 1.0);
  const hardHitJ = effEnergyJ * punchSelfMult;
  if (punchSelfMult > 0 && (hitZone === 'Head / Cranium' || activeArmor) && hardHitJ >= 85) {
    trauma.flags.push(`Bare-Knuckle Hand Strain / Fracture Risk (${Math.round(hardHitJ)} J vs ${activeArmor ? 'Armor' : 'Skull'})`);
  }

  return {
    isMelee: true,
    damageType: resolvedType,
    attackMode: kinematics.attackMode,
    materialTag: atkWeapon?.materialTag || null,
    hitZone,
    hitLimb: resolvedHitLimb,
    zoneProfile,
    target,
    amputation,
    organs: anatomyHits.map((h) => h.organ),
    stoppedBy: null,
    shieldResult,
    armorResult,
    totalDepthCm,
    penetrationCm,
    exited,
    exitVelocityMs: 0,
    exitEnergyJ: 0,
    totalEnergyDepositedJ,
    totalCrushCm3,
    maxTempCavityCm: 0,
    layers,
    layerResults,
    profile,
    trauma,
    prognosis,
    meleeConcussionAdd,
    meleeUnconProb,
    meleeBleedBonusMlSec,
    meleePainAdd
  };
}

export { formatMedicalDuration, formatHealingRange };
