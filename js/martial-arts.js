/**
 * Martial Arts Styles & Named Armed/Unarmed/Grappling Techniques (zero DOM).
 * Provides style catalogs, prerequisite/equipment gating, biomechanical technique modifiers,
 * bare-knuckle hand injury checks, and map pushback / armor-bypass specs.
 */

export const MARTIAL_ARTS_CATALOG = {
  boxing: {
    key: 'boxing',
    label: 'Boxing / Bare-Knuckle',
    era: 'Modern / Unarmed',
    summary: '-12% punch wind-up, +6% Dodge/Slip & Counter chance, conditioned knuckles.',
    windupPunchMult: 0.88,
    dodgeBonusPct: 6,
    selfInjuryMult: 0.72,
    grapplePowerMult: 1.0
  },
  muay_thai: {
    key: 'muay_thai',
    label: 'Muay Thai / Kickboxing',
    era: 'Modern / Unarmed',
    summary: 'Unlocks low/push/roundhouse kicks & elbows; +10% clinch strikes, shin conditioning.',
    clinchStrikeBonusPct: 10,
    clinchPowerBonusPct: 6,
    selfInjuryMult: 0.65,
    grapplePowerMult: 1.04
  },
  judo_wrestling: {
    key: 'judo_wrestling',
    label: 'Judo / Wrestling',
    era: 'Modern & Historical',
    summary: '+14% Grapple & Throw leverage, Ukemi breakfalls (-50% slam damage taken).',
    grapplePowerMult: 1.14,
    breakfallMult: 0.50,
    selfInjuryMult: 0.85
  },
  bjj: {
    key: 'bjj',
    label: 'BJJ / Submission Grappling',
    era: 'Modern / Ground',
    summary: 'Bottom Guard sweep bonus (+14%), +22% faster chokes & joint/leg locks on Clock.',
    groundSweepBonusPct: 14,
    subClockMult: 0.78,
    grapplePowerMult: 1.08
  },
  krav_combatives: {
    key: 'krav_combatives',
    label: 'Military Combatives / Krav Maga',
    era: 'Tactical / Dirty',
    summary: '+10% Clinch Disarm & Weapon Retention, close blade/dirty-pocket pressure.',
    disarmBonusPct: 10,
    selfInjuryMult: 0.80,
    grapplePowerMult: 1.06
  },
  hema_longsword: {
    key: 'hema_longsword',
    label: 'Knightly Armored / HEMA Longsword',
    era: 'Historical',
    summary: 'Master-cuts, Half-Sword armor-gap thrusts, and Mordhau pommel smashes.',
    bindBonusPct: 10,
    parryRecovMult: 0.85,
    grapplePowerMult: 1.05
  },
  fencing_rapier: {
    key: 'fencing_rapier',
    label: 'Fencing / Rapier Duelist',
    era: 'Historical',
    summary: '+0.25m base thrust reach, -15% thrust wind-up/recovery & Parry-Riposte speed.',
    thrustReachBonusM: 0.25,
    thrustWindupMult: 0.85,
    grapplePowerMult: 1.0
  },
  sword_shield: {
    key: 'sword_shield',
    label: 'Classical Sword & Shield / Wall',
    era: 'Historical & Riot',
    summary: '+10% Shield Block, wider shield flank arc protection, unlocks Shield Bash & Pin.',
    shieldBonusPct: 10,
    grapplePowerMult: 1.05
  },
  spear_polearm: {
    key: 'spear_polearm',
    label: 'Spear, Halberd & Bayonet',
    era: 'Historical & Tactical',
    summary: '+12% Measure/Intercept, halves Too-Close shaft penalty, unlocks Hook/Brace.',
    interceptBonusPct: 12,
    tooCloseMitigation: 0.50,
    grapplePowerMult: 1.0
  },
  kenjutsu: {
    key: 'kenjutsu',
    label: 'Kenjutsu / Flowing Cut',
    era: 'Historical',
    summary: '+10% Setup prep speed, +8% Exact Cut edge precision, Debana/Suriage opposition & Iaido draw.',
    exactCutBonusPct: 8,
    prepBonusPct: 8,
    oppositionBonusPct: 8,
    grapplePowerMult: 1.0
  },
  wushu_jian_dao: {
    key: 'wushu_jian_dao',
    label: 'Chinese Jian & Dao / Wushu',
    era: 'Historical & Traditional',
    summary: '+10% Sticking Bind (Nian/Zhan), +8% Exact Cut, +6% Footwork/Evade & flowing wraps.',
    bindBonusPct: 10,
    exactCutBonusPct: 8,
    dodgeBonusPct: 6,
    oppositionBonusPct: 6,
    grapplePowerMult: 1.02
  },
  kali_escrima: {
    key: 'kali_escrima',
    label: 'Filipino Kali / Escrima',
    era: 'Historical & Modern',
    summary: 'Rapid short-blade/stick limb-sniping (Defang the Snake), +8% Disarm, 0.85x recovery.',
    parryRecovMult: 0.85,
    disarmBonusPct: 8,
    bindBonusPct: 6,
    grapplePowerMult: 1.02
  }
};

/**
 * Universal Biomechanical Guard / Stance Catalog (zero DOM).
 * Maps cleanly across HEMA (Huten), Japanese Kenjutsu (Go-Gyo), Chinese Jian/Dao,
 * Rapier/Saber, Polearms, and Unarmed Striking/Wrestling via style-aware labels.
 */
export const MELEE_GUARDS = {
  neutral: {
    key: 'neutral',
    label: 'Neutral / Ready',
    aliases: {
      hema_longsword: 'Neutral Ready',
      kenjutsu: 'Shizentai (Neutral)',
      wushu_jian_dao: 'Neutral Ready',
      boxing: 'Orthodox / Balanced',
      muay_thai: 'Balanced Thai'
    },
    summary: 'Balanced posture with no directional bias or exposed line.',
    coveredLines: [],
    coveredRegions: [],
    coversThrust: false,
    highCutWindupMult: 1.0,
    highCutVelMult: 1.0,
    lowCutVelMult: 1.0,
    thrustWindupMult: 1.0,
    thrustHitModPct: 0,
    thrustExactModPct: 0,
    swingVelMult: 1.0,
    swingHitModPct: 0,
    reachAddM: 0,
    interceptBonusPct: 0,
    bindModPct: 0,
    oppositionModPct: 0,
    counterArrivalAddSec: 0,
    feintBonusPct: 0,
    surpriseReactAddSec: 0,
    clinchDefBonusPct: 0,
    grappleEntryModPct: 0,
    exposedLinePenPct: 0,
    coveredLineBonusPct: 0,
    weakLines: [],
    weakRegions: []
  },
  high_guard: {
    key: 'high_guard',
    label: 'High / Overhead Guard',
    aliases: {
      hema_longsword: 'Vom Tag (Roof Guard)',
      kenjutsu: 'Jodan-no-Kamae (High)',
      wushu_jian_dao: 'High Overhead Guard',
      boxing: 'High Shell / Peek-a-Boo',
      muay_thai: 'High Guard Shell',
      krav_combatives: 'High Cage Guard'
    },
    summary: 'Covers high head lines (+10% Parry/Block) and powers descending cuts (-12% wind-up, +8% vel); weaker vs low thrusts & leg/body attacks.',
    coveredLines: ['12:00', '1:30', '10:30'],
    coveredRegions: ['head', 'neck'],
    coversThrust: false,
    highCutWindupMult: 0.88,
    highCutVelMult: 1.08,
    lowCutVelMult: 0.94,
    thrustWindupMult: 1.08,
    thrustHitModPct: -4,
    thrustExactModPct: -4,
    swingVelMult: 1.04,
    swingHitModPct: 4,
    reachAddM: 0,
    interceptBonusPct: 0,
    bindModPct: 0,
    oppositionModPct: 4,
    counterArrivalAddSec: 0,
    feintBonusPct: 0,
    surpriseReactAddSec: 0,
    clinchDefBonusPct: 0,
    grappleEntryModPct: 0,
    exposedLinePenPct: 8,
    coveredLineBonusPct: 10,
    weakLines: ['4:30', '6:00', '7:30'],
    weakRegions: ['leg', 'pelvis']
  },
  mid_point: {
    key: 'mid_point',
    label: 'Mid / Centerline Point',
    aliases: {
      hema_longsword: 'Pflug (Plow)',
      kenjutsu: 'Chudan-no-Kamae (Mid)',
      wushu_jian_dao: 'Zhong Ping (Mid Point)',
      fencing_rapier: 'Tierce / Quarte Guard',
      spear_polearm: 'Centerline Ready',
      boxing: 'Long Guard / Jab Lead',
      muay_thai: 'Thai Long Guard'
    },
    summary: 'Dominates centerline thrusts (-10% wind-up, +5% hit, +8% exact) and mid lines (+9% Parry); vulnerable to heavy 12:00 overhead beats.',
    coveredLines: ['3:00', '9:00', '4:30', '7:30'],
    coveredRegions: ['torso', 'pelvis'],
    coversThrust: true,
    highCutWindupMult: 1.04,
    highCutVelMult: 0.96,
    lowCutVelMult: 1.0,
    thrustWindupMult: 0.90,
    thrustHitModPct: 5,
    thrustExactModPct: 8,
    swingVelMult: 0.98,
    swingHitModPct: 0,
    reachAddM: 0.04,
    interceptBonusPct: 6,
    bindModPct: 6,
    oppositionModPct: 6,
    counterArrivalAddSec: -0.02,
    feintBonusPct: 0,
    surpriseReactAddSec: 0,
    clinchDefBonusPct: 0,
    grappleEntryModPct: 0,
    exposedLinePenPct: 6,
    coveredLineBonusPct: 9,
    weakLines: ['12:00'],
    weakRegions: ['head']
  },
  hanging_guard: {
    key: 'hanging_guard',
    label: 'Hanging / High-Point',
    aliases: {
      hema_longsword: 'Ochs (Ox Guard)',
      kenjutsu: 'Hasso / Kasumi (Hanging)',
      wushu_jian_dao: 'Dao Wrap / Hanging',
      fencing_rapier: 'Prime / High Hanging',
      sword_shield: 'High Roof / Buckler Cover',
      boxing: 'Philly Shell / Shoulder Roll',
      muay_thai: 'Cross-Guard / Frame'
    },
    summary: 'Strong overhead cover (+12% Parry vs high cuts) & opposition counter-thrusts (+8% Opposition); lower swing speed & open low lines.',
    coveredLines: ['12:00', '1:30', '10:30'],
    coveredRegions: ['head', 'neck', 'arm', 'hand_wrist'],
    coversThrust: false,
    highCutWindupMult: 0.98,
    highCutVelMult: 0.94,
    lowCutVelMult: 0.90,
    thrustWindupMult: 0.92,
    thrustHitModPct: 4,
    thrustExactModPct: 6,
    swingVelMult: 0.92,
    swingHitModPct: 0,
    reachAddM: 0,
    interceptBonusPct: 0,
    bindModPct: 8,
    oppositionModPct: 10,
    counterArrivalAddSec: -0.04,
    feintBonusPct: 0,
    surpriseReactAddSec: 0,
    clinchDefBonusPct: 0,
    grappleEntryModPct: 0,
    exposedLinePenPct: 8,
    coveredLineBonusPct: 12,
    weakLines: ['4:30', '6:00', '7:30'],
    weakRegions: ['leg', 'pelvis']
  },
  low_guard: {
    key: 'low_guard',
    label: 'Low / Counter Bait',
    aliases: {
      hema_longsword: 'Alber (Fool\'s Guard)',
      kenjutsu: 'Gedan-no-Kamae (Low)',
      wushu_jian_dao: 'Low Crane / Trailing',
      fencing_rapier: 'Low Invitation',
      boxing: 'Low-Hand Sniper / Bait',
      muay_thai: 'Low Bait Stance'
    },
    summary: 'Invites head attacks (-8% passive high cover) to gain lightning counter-timing (-0.08s), +10% Bind/Beat & rising strikes.',
    coveredLines: ['4:30', '6:00', '7:30'],
    coveredRegions: ['leg', 'pelvis'],
    coversThrust: false,
    highCutWindupMult: 1.08,
    highCutVelMult: 0.95,
    lowCutVelMult: 1.07,
    thrustWindupMult: 0.96,
    thrustHitModPct: 2,
    thrustExactModPct: 4,
    swingVelMult: 1.02,
    swingHitModPct: 2,
    reachAddM: 0,
    interceptBonusPct: 4,
    bindModPct: 10,
    oppositionModPct: 10,
    counterArrivalAddSec: -0.08,
    feintBonusPct: 4,
    surpriseReactAddSec: 0.02,
    clinchDefBonusPct: 6,
    grappleEntryModPct: 6,
    exposedLinePenPct: 8,
    coveredLineBonusPct: 10,
    weakLines: ['12:00', '1:30', '10:30'],
    weakRegions: ['head', 'neck']
  },
  coiled_guard: {
    key: 'coiled_guard',
    label: 'Coiled / Concealed',
    aliases: {
      hema_longsword: 'Nebenhut (Side Guard)',
      kenjutsu: 'Waki-gamae (Side / Concealed)',
      wushu_jian_dao: 'Coiled Dragon / Hidden',
      judo_wrestling: 'Low Wrestling Shoot Stance',
      bjj: 'Low Shoot / Sprawl Stance',
      boxing: 'Bladed Counter Stance'
    },
    summary: 'Hides weapon/attack vector (+10% Feint/surprise, +10% velocity) and primes Wrestling sprawl/shoots (+12% Clinch Def/Entry); exposes lead leg.',
    coveredLines: [],
    coveredRegions: [],
    coversThrust: false,
    highCutWindupMult: 0.96,
    highCutVelMult: 1.08,
    lowCutVelMult: 1.08,
    thrustWindupMult: 0.94,
    thrustHitModPct: 4,
    thrustExactModPct: 2,
    swingVelMult: 1.10,
    swingHitModPct: 4,
    reachAddM: 0,
    interceptBonusPct: 0,
    bindModPct: -4,
    oppositionModPct: 4,
    counterArrivalAddSec: -0.04,
    feintBonusPct: 10,
    surpriseReactAddSec: 0.06,
    clinchDefBonusPct: 12,
    grappleEntryModPct: 12,
    exposedLinePenPct: 10,
    coveredLineBonusPct: 0,
    weakLines: ['4:30', '7:30'],
    weakRegions: ['leg']
  },
  extended_guard: {
    key: 'extended_guard',
    label: 'Extended Point / Threat',
    aliases: {
      hema_longsword: 'Langenort (Longpoint)',
      kenjutsu: 'Seigan (Extended Center)',
      fencing_rapier: 'Point-in-Line (Extended)',
      spear_polearm: 'Couched / Extended Point',
      muay_thai: 'Stiff-Arm Frame / Teep',
      boxing: 'Extended Probe Frame'
    },
    summary: '+0.15m threat reach & +12% Entry Intercept / Measure control; weaker close bind leverage (-8%) & vulnerable if pressed inside.',
    coveredLines: ['3:00', '9:00'],
    coveredRegions: ['torso'],
    coversThrust: true,
    highCutWindupMult: 1.10,
    highCutVelMult: 0.90,
    lowCutVelMult: 0.92,
    thrustWindupMult: 0.88,
    thrustHitModPct: 6,
    thrustExactModPct: 8,
    swingVelMult: 0.88,
    swingHitModPct: -4,
    reachAddM: 0.15,
    interceptBonusPct: 12,
    bindModPct: -8,
    oppositionModPct: 6,
    counterArrivalAddSec: -0.05,
    feintBonusPct: -4,
    surpriseReactAddSec: 0,
    clinchDefBonusPct: 4,
    grappleEntryModPct: -6,
    exposedLinePenPct: 8,
    coveredLineBonusPct: 8,
    weakLines: ['12:00', '1:30', '10:30'],
    weakRegions: ['arm', 'hand_wrist']
  }
};

/**
 * Orthogonal Persistent Weapon Grip Modes (zero DOM).
 * Works across HEMA (Half-Sword / Mordhau), Kenjutsu (Soete / Iai Sheathed),
 * Polearms (Choked Haft / Butt-End), and Daggers (Icepick / Concealed).
 */
export const MELEE_GRIP_MODES = {
  standard: {
    key: 'standard',
    label: 'Standard Grip',
    aliases: {},
    allowedCats: null,
    summary: 'Normal hilt/shaft grip for full reach and balanced mechanics.',
    reachMaxScale: 1.0,
    reachMinOverrideM: null,
    tooCloseMitigation: 0,
    parryModPct: 0,
    bindModPct: 0,
    grapplePowerMult: 1.0,
    thrustHitModPct: 0,
    thrustExactModPct: 0,
    thrustVelMult: 1.0,
    swingVelMult: 1.0,
    dispMult: 1.0,
    windupMult: 1.0,
    surpriseReactAddSec: 0,
    armorGapPierceMult: 1.0,
    bluntArmorCrushMult: 1.0,
    overrideSwingBlunt: false,
    disarmResistPct: 0,
    autoDrawOnAction: false
  },
  choked_grip: {
    key: 'choked_grip',
    label: 'Half-Sword / Choked Grip',
    aliases: {
      hema_longsword: 'Half-Sword Grip',
      kenjutsu: 'Soete (Braced Spine)',
      spear_polearm: 'Choked Haft (Mid-Shaft)'
    },
    allowedCats: ['blade_long', 'spear_polearm', 'axe_chopper', 'blunt_2h'],
    summary: 'Shortens reach (0.72x, 0.22m min), +14% Parry, +18% Bind, +12% Grapple leverage & armor-gap thrust precision; dampens wide swings.',
    reachMaxScale: 0.72,
    reachMinOverrideM: 0.22,
    tooCloseMitigation: 1.0,
    parryModPct: 14,
    bindModPct: 18,
    grapplePowerMult: 1.12,
    thrustHitModPct: 7,
    thrustExactModPct: 12,
    thrustVelMult: 1.04,
    swingVelMult: 0.72,
    dispMult: 0.78,
    windupMult: 0.90,
    surpriseReactAddSec: 0,
    armorGapPierceMult: 1.55,
    bluntArmorCrushMult: 1.0,
    overrideSwingBlunt: false,
    disarmResistPct: 14,
    autoDrawOnAction: false
  },
  reversed_grip: {
    key: 'reversed_grip',
    label: 'Mordhau / Reversed Grip',
    aliases: {
      hema_longsword: 'Mordhau (Reversed Hilt)',
      spear_polearm: 'Butt-End Reversed',
      blade_short: 'Icepick / Reverse Grip',
      kali_escrima: 'Pakal / Icepick Grip'
    },
    allowedCats: ['blade_long', 'spear_polearm', 'blade_short'],
    summary: 'Long weapons: blunt armor-crushing strikes (1.95x crush, -10% Parry). Short blades: icepick power thrust (+12% vel, +12% retention).',
    reachMaxScale: 0.78,
    reachMinOverrideM: 0.22,
    tooCloseMitigation: 0.85,
    parryModPct: -10,
    bindModPct: -6,
    grapplePowerMult: 1.04,
    thrustHitModPct: 4,
    thrustExactModPct: 4,
    thrustVelMult: 1.12,
    swingVelMult: 1.02,
    dispMult: 0.92,
    windupMult: 1.02,
    surpriseReactAddSec: 0,
    armorGapPierceMult: 1.0,
    bluntArmorCrushMult: 1.95,
    overrideSwingBlunt: true,
    disarmResistPct: 12,
    autoDrawOnAction: false
  },
  sheathed: {
    key: 'sheathed',
    label: 'Sheathed / Concealed Draw',
    aliases: {
      kenjutsu: 'Sheathed (Iai / Battō)',
      wushu_jian_dao: 'Sheathed Quick-Draw',
      krav_combatives: 'Concealed Draw'
    },
    allowedCats: ['blade_long', 'blade_short'],
    summary: 'First draw-strike gains +12% surprise Hit, 0.78x wind-up & +0.10s enemy reaction delay (auto-draws to Standard); -25% Parry until drawn.',
    reachMaxScale: 1.0,
    reachMinOverrideM: null,
    tooCloseMitigation: 0,
    parryModPct: -25,
    bindModPct: -20,
    grapplePowerMult: 1.0,
    thrustHitModPct: 12,
    thrustExactModPct: 8,
    thrustVelMult: 1.08,
    swingVelMult: 1.12,
    dispMult: 0.85,
    windupMult: 0.78,
    surpriseReactAddSec: 0.10,
    armorGapPierceMult: 1.0,
    bluntArmorCrushMult: 1.0,
    overrideSwingBlunt: false,
    disarmResistPct: 0,
    autoDrawOnAction: true
  }
};

export function getAvailableGripsForWeapon(weapon) {
  const cat = weapon?.category || 'unarmed';
  if (!weapon || weapon.id === 'mwpn_unarmed' || cat === 'unarmed' || weapon.era === 'natural') {
    return ['standard'];
  }
  return Object.keys(MELEE_GRIP_MODES).filter((k) => {
    const spec = MELEE_GRIP_MODES[k];
    return !Array.isArray(spec.allowedCats) || spec.allowedCats.includes(cat);
  });
}

export function getStyleGuardLabel(guardKey, combatant = null, weapon = null) {
  const spec = MELEE_GUARDS[guardKey] || MELEE_GUARDS.neutral;
  const styles = normalizeMartialArtsList(combatant?.martialArts);
  for (const st of styles) {
    if (spec.aliases?.[st]) return spec.aliases[st];
  }
  if (weapon?.category === 'spear_polearm' && spec.aliases?.spear_polearm) return spec.aliases.spear_polearm;
  if ((!weapon || weapon.id === 'mwpn_unarmed' || weapon.category === 'unarmed') && spec.aliases?.boxing) {
    return spec.aliases.boxing;
  }
  return spec.label;
}

export function getStyleGripLabel(gripKey, combatant = null, weapon = null) {
  const spec = MELEE_GRIP_MODES[gripKey] || MELEE_GRIP_MODES.standard;
  if (weapon?.category === 'blade_short' && spec.aliases?.blade_short) return spec.aliases.blade_short;
  const styles = normalizeMartialArtsList(combatant?.martialArts);
  for (const st of styles) {
    if (spec.aliases?.[st]) return spec.aliases[st];
  }
  if (weapon?.category === 'spear_polearm' && spec.aliases?.spear_polearm) return spec.aliases.spear_polearm;
  return spec.label;
}

/**
 * Evaluate directional Line-vs-Guard geometric interaction between incoming strike
 * (attackMode, swingClock, targetRegion) and defender's active persistent Guard.
 */
export function evaluateLineVsGuard({
  guardKey = 'neutral',
  attackMode = 'thrust',
  swingClock = '1:30',
  targetRegion = 'torso'
} = {}) {
  const g = MELEE_GUARDS[guardKey] || MELEE_GUARDS.neutral;
  if (g.key === 'neutral') {
    return { matched: 'neutral', defModPct: 0, hitModPct: 0, label: '' };
  }
  const isThrust = attackMode === 'thrust';
  const coveredByLine = !isThrust && Array.isArray(g.coveredLines) && g.coveredLines.includes(swingClock);
  const coveredByThrust = isThrust && Boolean(g.coversThrust) && (targetRegion === 'torso' || targetRegion === 'neck' || targetRegion === 'pelvis');
  const coveredByRegion = Array.isArray(g.coveredRegions) && g.coveredRegions.includes(targetRegion);

  if (coveredByLine || coveredByThrust || coveredByRegion) {
    const bonus = g.coveredLineBonusPct || 9;
    return {
      matched: 'covered',
      defModPct: bonus,
      hitModPct: -3,
      label: `Covered Line (+${bonus}% Def)`
    };
  }

  const weakLine = !isThrust && Array.isArray(g.weakLines) && g.weakLines.includes(swingClock);
  const weakRegion = Array.isArray(g.weakRegions) && g.weakRegions.includes(targetRegion);
  if (weakLine || weakRegion) {
    const pen = g.exposedLinePenPct || 8;
    return {
      matched: 'open',
      defModPct: -pen,
      hitModPct: 4,
      label: `Open Line vs Guard (-${pen}% Def)`
    };
  }
  return { matched: 'neutral', defModPct: 0, hitModPct: 0, label: '' };
}

/**
 * Normalize a combatant's `martialArts` array against the catalog.
 */
export function normalizeMartialArtsList(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  raw.forEach((k) => {
    const clean = String(k || '').trim();
    if (MARTIAL_ARTS_CATALOG[clean] && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  });
  return out;
}

/**
 * Standing attack techniques.
 * `requiredStyles: []` = universal (available to anyone holding compatible weapon/limbs).
 */
export const MELEE_TECHNIQUES = {
  standard: {
    key: 'standard',
    label: 'Standard Strike (Equipped Weapon / Fist)',
    shortLabel: 'Standard Strike',
    requiredStyles: [],
    minSkill: 1,
    kind: 'equipped',
    allowedWeaponCats: null,
    attackModeLock: null,
    windupMult: 1.0,
    recovMult: 1.0,
    hitModPct: 0,
    exactModPct: 0,
    dispMult: 1.0
  },
  // --- Boxing ---
  box_jab: {
    key: 'box_jab',
    label: 'Jab (Fast Lead Probe) [Boxing]',
    shortLabel: 'Jab',
    requiredStyles: ['boxing', 'muay_thai'],
    minSkill: 2,
    kind: 'unarmed_punch',
    attackModeLock: 'thrust',
    windupMult: 0.66,
    recovMult: 0.62,
    hitModPct: 9,
    exactModPct: 8,
    dispMult: 0.78,
    virtualWeapon: {
      massKg: 0.1,
      lengthM: 0.05,
      reachMinM: 0.20,
      reachMaxM: 0.92,
      thrust: { damageType: 'blunt', tipAreaMm2: 1700, taperDeg: 180, effMassRatio: 1.0, extraBodyKg: 2.3 }
    },
    koMult: 0.85,
    handInjuryMult: 0.55
  },
  box_cross_hook: {
    key: 'box_cross_hook',
    label: 'Power Cross / Corkscrew Hook [Boxing]',
    shortLabel: 'Cross / Hook',
    requiredStyles: ['boxing'],
    minSkill: 3,
    kind: 'unarmed_punch',
    attackModeLock: 'swing',
    windupMult: 0.96,
    recovMult: 1.08,
    hitModPct: 5,
    exactModPct: 6,
    dispMult: 0.92,
    virtualWeapon: {
      massKg: 0.12,
      lengthM: 0.06,
      reachMinM: 0.25,
      reachMaxM: 0.88,
      swing: { damageType: 'blunt', edgeWidthMm: 45, contactLenCm: 7.0, bevelDeg: 180, effMassRatio: 1.0, extraBodyKg: 4.9 }
    },
    koMult: 1.24,
    handInjuryMult: 1.15
  },
  box_uppercut: {
    key: 'box_uppercut',
    label: 'Pocket Uppercut (Inside) [Boxing]',
    shortLabel: 'Uppercut',
    requiredStyles: ['boxing'],
    minSkill: 4,
    kind: 'unarmed_punch',
    attackModeLock: 'swing',
    defaultClock: '6:00',
    defaultRegion: 'head',
    windupMult: 0.88,
    recovMult: 0.98,
    hitModPct: 4,
    exactModPct: 8,
    dispMult: 0.88,
    tooCloseMitigation: 1.0,
    virtualWeapon: {
      massKg: 0.12,
      lengthM: 0.05,
      reachMinM: 0.15,
      reachMaxM: 0.72,
      swing: { damageType: 'blunt', edgeWidthMm: 42, contactLenCm: 6.5, bevelDeg: 180, effMassRatio: 1.0, extraBodyKg: 4.5 }
    },
    koMult: 1.28,
    handInjuryMult: 1.05
  },
  // --- Muay Thai ---
  mt_teep: {
    key: 'mt_teep',
    label: 'Front Push Kick / Teep (+Pushback) [Muay Thai]',
    shortLabel: 'Push Kick (Teep)',
    requiredStyles: ['muay_thai', 'krav_combatives'],
    minSkill: 2,
    kind: 'unarmed_kick',
    attackModeLock: 'thrust',
    windupMult: 0.86,
    recovMult: 0.94,
    hitModPct: 6,
    exactModPct: 0,
    dispMult: 0.95,
    pushbackM: 0.75,
    interceptBonusPct: 12,
    virtualWeapon: {
      massKg: 0.2,
      lengthM: 0.08,
      reachMinM: 0.45,
      reachMaxM: 1.15,
      thrust: { damageType: 'blunt', tipAreaMm2: 4200, taperDeg: 180, effMassRatio: 1.0, extraBodyKg: 7.2 }
    },
    handInjuryMult: 0
  },
  mt_low_kick: {
    key: 'mt_low_kick',
    label: 'Low Calf / Thigh Kick (Leg Shock) [Muay Thai]',
    shortLabel: 'Low Leg Kick',
    requiredStyles: ['muay_thai'],
    minSkill: 3,
    kind: 'unarmed_kick',
    attackModeLock: 'swing',
    defaultRegion: 'leg',
    windupMult: 0.90,
    recovMult: 1.02,
    hitModPct: 7,
    exactModPct: 6,
    dispMult: 0.90,
    parryPenPct: 10,
    virtualWeapon: {
      massKg: 0.2,
      lengthM: 0.10,
      reachMinM: 0.40,
      reachMaxM: 1.08,
      swing: { damageType: 'blunt', edgeWidthMm: 60, contactLenCm: 11.0, bevelDeg: 180, effMassRatio: 1.0, extraBodyKg: 8.6 }
    },
    handInjuryMult: 0
  },
  mt_roundhouse: {
    key: 'mt_roundhouse',
    label: 'Full Power Roundhouse Kick [Muay Thai]',
    shortLabel: 'Roundhouse Kick',
    requiredStyles: ['muay_thai'],
    minSkill: 5,
    kind: 'unarmed_kick',
    attackModeLock: 'swing',
    windupMult: 1.18,
    recovMult: 1.32,
    hitModPct: 2,
    exactModPct: 4,
    dispMult: 1.05,
    virtualWeapon: {
      massKg: 0.25,
      lengthM: 0.12,
      reachMinM: 0.48,
      reachMaxM: 1.12,
      swing: { damageType: 'blunt', edgeWidthMm: 62, contactLenCm: 12.0, bevelDeg: 180, effMassRatio: 1.0, extraBodyKg: 10.8 }
    },
    koMult: 1.25,
    handInjuryMult: 0
  },
  mt_elbow_knee: {
    key: 'mt_elbow_knee',
    label: 'Tight Point Elbow / Knee (Pocket) [Muay Thai]',
    shortLabel: 'Elbow / Knee',
    requiredStyles: ['muay_thai', 'krav_combatives'],
    minSkill: 3,
    kind: 'unarmed_elbow_knee',
    attackModeLock: 'swing',
    windupMult: 0.78,
    recovMult: 0.85,
    hitModPct: 8,
    exactModPct: 8,
    dispMult: 0.84,
    tooCloseMitigation: 1.0,
    virtualWeapon: {
      massKg: 0.15,
      lengthM: 0.04,
      reachMinM: 0.15,
      reachMaxM: 0.65,
      swing: { damageType: 'blunt', edgeWidthMm: 18, contactLenCm: 5.5, bevelDeg: 155, effMassRatio: 1.0, extraBodyKg: 5.4 }
    },
    koMult: 1.18,
    handInjuryMult: 0
  },
  // --- Krav Maga / Judo ---
  km_palm_throat: {
    key: 'km_palm_throat',
    label: 'Palm Heel / Throat Drive (Safe Hand) [Combatives]',
    shortLabel: 'Palm / Throat Strike',
    requiredStyles: ['krav_combatives'],
    minSkill: 2,
    kind: 'unarmed_punch',
    attackModeLock: 'thrust',
    defaultRegion: 'neck',
    windupMult: 0.82,
    recovMult: 0.84,
    hitModPct: 6,
    exactModPct: 4,
    dispMult: 0.90,
    virtualWeapon: {
      massKg: 0.1,
      lengthM: 0.05,
      reachMinM: 0.18,
      reachMaxM: 0.85,
      thrust: { damageType: 'blunt', tipAreaMm2: 2100, taperDeg: 180, effMassRatio: 1.0, extraBodyKg: 4.1 }
    },
    koMult: 1.15,
    handInjuryMult: 0
  },
  km_knife_trap: {
    key: 'km_knife_trap',
    label: 'Trap & Rapid Sewing-Machine Thrusts [Combatives]',
    shortLabel: 'Blade Trap Burst',
    requiredStyles: ['krav_combatives'],
    minSkill: 4,
    kind: 'armed',
    allowedWeaponCats: ['blade_short'],
    attackModeLock: 'thrust',
    windupMult: 0.76,
    recovMult: 0.82,
    hitModPct: 10,
    exactModPct: 6,
    dispMult: 0.85,
    parryPenPct: 10,
    tooCloseMitigation: 0.9
  },
  jw_snap_down: {
    key: 'jw_snap_down',
    label: 'Collar Snap-Down / Balance Break [Judo / Wrestling]',
    shortLabel: 'Snap-Down',
    requiredStyles: ['judo_wrestling'],
    minSkill: 3,
    kind: 'unarmed_punch',
    attackModeLock: 'swing',
    windupMult: 0.85,
    recovMult: 0.88,
    hitModPct: 8,
    exactModPct: 0,
    forceCrouch: true,
    virtualWeapon: {
      massKg: 0.1,
      lengthM: 0.04,
      reachMinM: 0.20,
      reachMaxM: 0.86,
      swing: { damageType: 'blunt', edgeWidthMm: 70, contactLenCm: 10.0, bevelDeg: 180, effMassRatio: 1.0, extraBodyKg: 3.0 }
    },
    handInjuryMult: 0
  },
  // --- Historical: Knightly / HEMA Longsword ---
  hema_zornhau: {
    key: 'hema_zornhau',
    label: 'Master Strike (Zornhau Counter-Cut) [HEMA / Kenjutsu]',
    shortLabel: 'Zornhau Master Cut',
    requiredStyles: ['hema_longsword', 'kenjutsu'],
    minSkill: 5,
    kind: 'armed',
    allowedWeaponCats: ['blade_long'],
    attackModeLock: 'swing',
    defaultClock: '1:30',
    windupMult: 0.90,
    recovMult: 0.88,
    hitModPct: 8,
    exactModPct: 6,
    dispMult: 0.85,
    parryPenPct: 12,
    breaksGuards: ['high_guard', 'mid_point'],
    oppositionBonusPct: 12
  },
  hema_zwerchhau: {
    key: 'hema_zwerchhau',
    label: 'Zwerchhau (Thwart Cut vs High Guard) [HEMA]',
    shortLabel: 'Zwerchhau',
    requiredStyles: ['hema_longsword'],
    minSkill: 4,
    kind: 'armed',
    allowedWeaponCats: ['blade_long'],
    attackModeLock: 'swing',
    defaultClock: '9:00',
    defaultRegion: 'head',
    windupMult: 0.86,
    recovMult: 0.88,
    hitModPct: 7,
    exactModPct: 8,
    dispMult: 0.84,
    parryPenPct: 14,
    breaksGuards: ['high_guard'],
    oppositionBonusPct: 10
  },
  hema_krumphau: {
    key: 'hema_krumphau',
    label: 'Krumphau (Crooked Cut to Hands/Ochs) [HEMA]',
    shortLabel: 'Krumphau',
    requiredStyles: ['hema_longsword'],
    minSkill: 4,
    kind: 'armed',
    allowedWeaponCats: ['blade_long'],
    attackModeLock: 'swing',
    defaultClock: '10:30',
    defaultRegion: 'hand_wrist',
    windupMult: 0.88,
    recovMult: 0.90,
    hitModPct: 9,
    exactModPct: 10,
    dispMult: 0.82,
    parryPenPct: 15,
    breaksGuards: ['hanging_guard', 'extended_guard'],
    disarmRiskBonus: true
  },
  hema_halfsword: {
    key: 'hema_halfsword',
    label: 'Half-Sword / Soete Armor-Gap Thrust [HEMA / Kenjutsu]',
    shortLabel: 'Half-Sword Thrust',
    requiredStyles: ['hema_longsword', 'kenjutsu'],
    minSkill: 4,
    kind: 'armed',
    allowedWeaponCats: ['blade_long'],
    attackModeLock: 'thrust',
    defaultRegion: 'armor_gap',
    windupMult: 0.88,
    recovMult: 0.85,
    hitModPct: 7,
    exactModPct: 14,
    dispMult: 0.72,
    reachMaxScale: 0.72,
    reachMinOverrideM: 0.22,
    tooCloseMitigation: 1.0,
    armorGapPierceMult: 1.75
  },
  hema_mordhau: {
    key: 'hema_mordhau',
    label: 'Mordhau / Pommel Helmet-Smasher (Blunt) [HEMA]',
    shortLabel: 'Mordhau / Pommel',
    requiredStyles: ['hema_longsword'],
    minSkill: 5,
    kind: 'armed',
    allowedWeaponCats: ['blade_long'],
    attackModeLock: 'swing',
    defaultRegion: 'head',
    windupMult: 1.06,
    recovMult: 1.08,
    hitModPct: 4,
    exactModPct: 6,
    dispMult: 0.90,
    reachMaxScale: 0.78,
    reachMinOverrideM: 0.25,
    overrideDamageType: 'blunt',
    bluntArmorCrushMult: 1.95
  },
  // --- Historical: Fencing / Rapier ---
  fen_lunge: {
    key: 'fen_lunge',
    label: 'Deep Fencing Lunge (+0.35m Reach) [Fencing]',
    shortLabel: 'Deep Lunge',
    requiredStyles: ['fencing_rapier'],
    minSkill: 3,
    kind: 'armed',
    allowedWeaponCats: ['blade_long', 'blade_short'],
    attackModeLock: 'thrust',
    windupMult: 0.84,
    recovMult: 1.18,
    hitModPct: 6,
    exactModPct: 10,
    dispMult: 0.82,
    reachMaxAddM: 0.35,
    velMult: 1.14
  },
  fen_disengage: {
    key: 'fen_disengage',
    label: 'Cavazione Disengage Thrust (-Parry) [Fencing]',
    shortLabel: 'Disengage Thrust',
    requiredStyles: ['fencing_rapier'],
    minSkill: 5,
    kind: 'armed',
    allowedWeaponCats: ['blade_long'],
    attackModeLock: 'thrust',
    windupMult: 0.94,
    recovMult: 0.92,
    hitModPct: 4,
    exactModPct: 8,
    dispMult: 0.84,
    parryPenPct: 20,
    shieldPenPct: 12
  },
  // --- Historical: Sword & Shield ---
  shd_bash: {
    key: 'shd_bash',
    label: 'Shield Rim Bash & Stagger (+Pushback) [Sword & Shield]',
    shortLabel: 'Shield Bash',
    requiredStyles: ['sword_shield'],
    minSkill: 2,
    kind: 'shield_bash',
    requiresShield: true,
    attackModeLock: 'thrust',
    windupMult: 0.88,
    recovMult: 0.94,
    hitModPct: 9,
    exactModPct: 0,
    dispMult: 1.05,
    pushbackM: 0.65,
    tooCloseMitigation: 1.0,
    handInjuryMult: 0
  },
  shd_bind_strike: {
    key: 'shd_bind_strike',
    label: 'Shield-Pin & Under-Rim Strike [Sword & Shield]',
    shortLabel: 'Shield Pin Strike',
    requiredStyles: ['sword_shield'],
    minSkill: 4,
    kind: 'armed',
    requiresShield: true,
    allowedWeaponCats: ['blade_short', 'blade_long', 'axe_chopper', 'blunt_1h', 'spear_polearm'],
    attackModeLock: null,
    windupMult: 0.95,
    recovMult: 0.92,
    hitModPct: 6,
    exactModPct: 6,
    parryPenPct: 18,
    dodgePenPct: 12
  },
  // --- Historical: Spear & Polearm ---
  spr_brace_stop: {
    key: 'spr_brace_stop',
    label: 'Set / Driven Pike Stop-Thrust (+Reach & Intercept) [Spear]',
    shortLabel: 'Set Stop-Thrust',
    requiredStyles: ['spear_polearm'],
    minSkill: 3,
    kind: 'armed',
    allowedWeaponCats: ['spear_polearm'],
    attackModeLock: 'thrust',
    windupMult: 0.84,
    recovMult: 0.92,
    hitModPct: 8,
    exactModPct: 10,
    reachMaxAddM: 0.25,
    velMult: 1.12
  },
  spr_hook_pull: {
    key: 'spr_hook_pull',
    label: 'Halberd Hook / Shield Pull & Trip [Spear / Polearm]',
    shortLabel: 'Hook & Trip',
    requiredStyles: ['spear_polearm'],
    minSkill: 4,
    kind: 'armed',
    allowedWeaponCats: ['spear_polearm'],
    attackModeLock: 'swing',
    defaultRegion: 'leg',
    windupMult: 1.04,
    recovMult: 1.05,
    hitModPct: 5,
    exactModPct: 4,
    shieldPenPct: 22,
    dodgePenPct: 10
  },
  spr_butt_stroke: {
    key: 'spr_butt_stroke',
    label: 'Choked-Up Haft / Butt-Cap Smash (Inside) [Spear / Bayonet]',
    shortLabel: 'Haft Butt-Stroke',
    requiredStyles: ['spear_polearm'],
    minSkill: 2,
    kind: 'armed',
    allowedWeaponCats: ['spear_polearm'],
    attackModeLock: 'swing',
    windupMult: 0.80,
    recovMult: 0.88,
    hitModPct: 10,
    exactModPct: 4,
    reachMinOverrideM: 0.22,
    reachMaxScale: 0.55,
    tooCloseMitigation: 1.0,
    overrideDamageType: 'blunt'
  },
  // --- Historical: Kenjutsu, Wushu & Kali ---
  ken_iaijutsu: {
    key: 'ken_iaijutsu',
    label: 'Flash Cut / Nukitsuke Draw [Kenjutsu]',
    shortLabel: 'Iaijutsu Flash Cut',
    requiredStyles: ['kenjutsu'],
    minSkill: 5,
    kind: 'armed',
    allowedWeaponCats: ['blade_long', 'blade_short'],
    attackModeLock: 'swing',
    windupMult: 0.70,
    recovMult: 0.86,
    hitModPct: 10,
    exactModPct: 12,
    dispMult: 0.75
  },
  ken_kesa: {
    key: 'ken_kesa',
    label: 'Flowing Kesa-Giri Cleave [Kenjutsu]',
    shortLabel: 'Kesa-Giri Cleave',
    requiredStyles: ['kenjutsu'],
    minSkill: 3,
    kind: 'armed',
    allowedWeaponCats: ['blade_long'],
    attackModeLock: 'swing',
    defaultClock: '1:30',
    windupMult: 0.94,
    recovMult: 0.86,
    hitModPct: 6,
    exactModPct: 10,
    dispMult: 0.84,
    velMult: 1.12
  },
  ken_tsuki: {
    key: 'ken_tsuki',
    label: 'Tsuki (Throat / Armor-Gap Thrust) [Kenjutsu]',
    shortLabel: 'Tsuki Thrust',
    requiredStyles: ['kenjutsu'],
    minSkill: 3,
    kind: 'armed',
    allowedWeaponCats: ['blade_long', 'spear_polearm'],
    attackModeLock: 'thrust',
    defaultRegion: 'neck',
    windupMult: 0.86,
    recovMult: 0.88,
    hitModPct: 6,
    exactModPct: 12,
    dispMult: 0.78,
    armorGapPierceMult: 1.55
  },
  ken_kote: {
    key: 'ken_kote',
    label: 'Kote / Wrist-Snipe Cut (Disarm Risk) [Kenjutsu / Wushu / Kali]',
    shortLabel: 'Kote Wrist Cut',
    requiredStyles: ['kenjutsu', 'wushu_jian_dao', 'kali_escrima'],
    minSkill: 3,
    kind: 'armed',
    allowedWeaponCats: ['blade_long', 'blade_short', 'blunt_1h'],
    attackModeLock: 'swing',
    defaultClock: '1:30',
    defaultRegion: 'hand_wrist',
    windupMult: 0.82,
    recovMult: 0.84,
    hitModPct: 10,
    exactModPct: 10,
    dispMult: 0.80,
    parryPenPct: 10,
    disarmRiskBonus: true
  },
  wushu_nian_cut: {
    key: 'wushu_nian_cut',
    label: 'Nian-Zhan Sticking Wrap & Slice [Chinese Jian / Dao]',
    shortLabel: 'Nian-Zhan Wrap',
    requiredStyles: ['wushu_jian_dao'],
    minSkill: 3,
    kind: 'armed',
    allowedWeaponCats: ['blade_long', 'blade_short'],
    attackModeLock: 'swing',
    defaultClock: '3:00',
    windupMult: 0.88,
    recovMult: 0.85,
    hitModPct: 7,
    exactModPct: 10,
    dispMult: 0.82,
    parryPenPct: 18,
    breaksGuards: ['mid_point', 'extended_guard']
  },
  kali_defang: {
    key: 'kali_defang',
    label: 'Defang the Snake (Limb-Sniping Check) [Kali / Escrima]',
    shortLabel: 'Defang Limb Check',
    requiredStyles: ['kali_escrima', 'krav_combatives'],
    minSkill: 2,
    kind: 'armed',
    allowedWeaponCats: ['blade_short', 'blunt_1h'],
    attackModeLock: 'swing',
    defaultRegion: 'hand_wrist',
    windupMult: 0.80,
    recovMult: 0.82,
    hitModPct: 10,
    exactModPct: 12,
    dispMult: 0.80,
    parryPenPct: 12,
    tooCloseMitigation: 1.0,
    disarmRiskBonus: true
  }
};

export const MELEE_DEF_TECHNIQUES = {
  standard_def: {
    key: 'standard_def',
    label: 'Standard Defense',
    requiredStyles: [],
    minSkill: 1,
    defModPct: 0,
    parryModPct: 0,
    shieldModPct: 0,
    dodgeModPct: 0,
    clinchDefModPct: 0,
    energyAbsorbMult: 1.0,
    slamMult: 1.0
  },
  def_bob_weave: {
    key: 'def_bob_weave',
    label: 'Bob & Weave Slip Counter [Boxing / Muay Thai]',
    requiredStyles: ['boxing', 'muay_thai'],
    minSkill: 3,
    defModPct: 0,
    dodgeModPct: 10,
    autoStepOffline: true,
    grantCounterOnClean: true
  },
  def_shin_frame: {
    key: 'def_shin_frame',
    label: 'Shin Check / Forearm Frame [Muay Thai / Krav]',
    requiredStyles: ['muay_thai', 'krav_combatives'],
    minSkill: 3,
    parryModPct: 12,
    energyAbsorbMult: 0.65
  },
  def_ukemi_sprawl: {
    key: 'def_ukemi_sprawl',
    label: 'Sprawl & Ukemi Breakfall [Judo / BJJ]',
    requiredStyles: ['judo_wrestling', 'bjj'],
    minSkill: 2,
    clinchDefModPct: 16,
    slamMult: 0.50
  },
  def_hema_masterguard: {
    key: 'def_hema_masterguard',
    label: 'Master Guard & Bind Counter [HEMA / Kenjutsu / Wushu]',
    requiredStyles: ['hema_longsword', 'kenjutsu', 'wushu_jian_dao'],
    minSkill: 4,
    parryModPct: 12,
    oppositionModPct: 12,
    grantCounterOnAnyBlock: true
  },
  def_riposte_stance: {
    key: 'def_riposte_stance',
    label: 'Coiled Parry-Riposte [Fencing / Kali]',
    requiredStyles: ['fencing_rapier', 'kali_escrima'],
    minSkill: 3,
    parryModPct: 10,
    oppositionModPct: 10,
    grantCounterOnClean: true
  },
  def_shield_wall: {
    key: 'def_shield_wall',
    label: 'Locked Shield Shell [Sword & Shield]',
    requiredStyles: ['sword_shield'],
    minSkill: 2,
    requiresShield: true,
    shieldModPct: 14,
    widerFlankCoverDeg: 95
  },
  def_counter_opp: {
    key: 'def_counter_opp',
    label: 'Single-Tempo Opposition (Indes / Suriage / Slip-Cross) [Universal 4+]',
    requiredStyles: [],
    minSkill: 4,
    parryModPct: 4,
    dodgeModPct: 4,
    oppositionModPct: 14,
    grantCounterOnClean: true
  }
};

/**
 * Evaluate whether `combatant` meets Style, Melee Skill, Shield, Weapon, and Limb requirements for a Technique.
 */
export function evaluateTechniqueAccess({ combatant, techSpec, atkWeapon = null, shield = null, lostLimbs = null }) {
  if (!techSpec) return { unlocked: false, reason: 'Unknown technique' };
  const styles = new Set(normalizeMartialArtsList(combatant?.martialArts));
  const skill = Number.isFinite(combatant?.meleeSkill) ? combatant.meleeSkill : (combatant?.skill ?? 5);

  if (Array.isArray(techSpec.requiredStyles) && techSpec.requiredStyles.length > 0) {
    const hasOne = techSpec.requiredStyles.some((st) => styles.has(st));
    if (!hasOne) {
      const names = techSpec.requiredStyles.map((k) => MARTIAL_ARTS_CATALOG[k]?.label || k).join(' / ');
      return { unlocked: false, reason: `Requires Style: ${names}` };
    }
  }

  if (skill < (techSpec.minSkill || 1)) {
    return { unlocked: false, reason: `Requires Melee Skill ${techSpec.minSkill}+` };
  }

  if (techSpec.requiresShield) {
    const hasShd = Boolean(shield && shield.id !== 'shd_none');
    if (!hasShd) return { unlocked: false, reason: 'Requires Equipped Shield' };
  }

  if (Array.isArray(techSpec.allowedWeaponCats) && techSpec.allowedWeaponCats.length > 0) {
    const cat = atkWeapon?.category || 'unarmed';
    if (!techSpec.allowedWeaponCats.includes(cat)) {
      return { unlocked: false, reason: `Incompatible Weapon (${atkWeapon?.name || 'Unarmed'})` };
    }
  }

  if (lostLimbs) {
    if (techSpec.kind === 'unarmed_kick' && ((lostLimbs.lostLegs?.length || 0) >= 1)) {
      return { unlocked: false, reason: 'Cannot kick with lost leg' };
    }
    if ((techSpec.kind === 'unarmed_punch') && (lostLimbs.lostArms?.length || 0) >= 2) {
      return { unlocked: false, reason: 'Both arms disabled / lost' };
    }
  }

  return { unlocked: true, reason: '' };
}

/**
 * Resolve effective striking weapon object when executing a Technique and/or persistent Grip Mode
 * (e.g., Half-Sword / Choked Haft, Mordhau / Reversed, Kick / Jab / Shield Bash).
 */
export function resolveWeaponForTechnique({ baseWeapon, shield = null, techniqueKey = 'standard', gripMode = 'standard' }) {
  const tech = MELEE_TECHNIQUES[techniqueKey] || MELEE_TECHNIQUES.standard;
  const grip = MELEE_GRIP_MODES[gripMode] || MELEE_GRIP_MODES.standard;

  if (tech.kind === 'shield_bash' && shield && shield.id !== 'shd_none') {
    const shMass = Math.max(1.2, shield.massKg || 3.2);
    return {
      id: 'virt_shield_bash',
      name: `${shield.name} (Bash)`,
      category: 'shield',
      grip: '1h',
      massKg: shMass,
      lengthM: 0.45,
      balancePct: 0.5,
      reachMinM: 0.18,
      reachMaxM: 0.92,
      parryRating: 0.55,
      thrust: {
        damageType: 'blunt',
        tipAreaMm2: 5200,
        taperDeg: 180,
        effMassRatio: 0.95,
        extraBodyKg: 5.5 + shMass * 0.5
      }
    };
  }

  if (tech.virtualWeapon) {
    const vw = tech.virtualWeapon;
    return Object.assign({}, vw, {
      id: `virt_${tech.key}`,
      name: tech.shortLabel || tech.label,
      category: 'unarmed',
      grip: '1h',
      balancePct: 0.5,
      parryRating: 0.28
    });
  }

  if (!baseWeapon) return baseWeapon;
  const availGrips = getAvailableGripsForWeapon(baseWeapon);
  const activeGrip = availGrips.includes(grip.key) ? grip : MELEE_GRIP_MODES.standard;
  const needsClone = (tech && tech.key !== 'standard' && tech.kind !== 'equipped') || activeGrip.key !== 'standard';
  if (!needsClone) return baseWeapon;

  const cloned = Object.assign({}, baseWeapon);
  // Apply persistent Grip Mode first (if applicable to this weapon)
  if (activeGrip.key !== 'standard') {
    if (activeGrip.reachMaxScale && activeGrip.reachMaxScale !== 1.0) {
      cloned.reachMaxM = Math.round(((cloned.reachMaxM || 1.0) * activeGrip.reachMaxScale) * 100) / 100;
    }
    if (Number.isFinite(activeGrip.reachMinOverrideM)) {
      cloned.reachMinM = Math.min(Math.max(0.12, (cloned.reachMaxM || 0.6) - 0.1), activeGrip.reachMinOverrideM);
    }
    const isShortBlade = cloned.category === 'blade_short';
    if (activeGrip.overrideSwingBlunt && !isShortBlade) {
      cloned.swing = {
        damageType: 'blunt',
        edgeWidthMm: 34,
        contactLenCm: 7.5,
        bevelDeg: 170,
        effMassRatio: baseWeapon.swing?.effMassRatio || 0.85,
        extraBodyKg: (baseWeapon.swing?.extraBodyKg || 2.0) + 1.5
      };
    }
  }

  // Apply armed Technique modifiers cleanly (avoiding double-shrinking reach if already in choked/reversed grip)
  if (Number.isFinite(tech.reachMaxAddM)) {
    cloned.reachMaxM = Math.round(((cloned.reachMaxM || 1.0) + tech.reachMaxAddM) * 100) / 100;
  }
  if (Number.isFinite(tech.reachMaxScale) && activeGrip.key === 'standard') {
    cloned.reachMaxM = Math.round(((cloned.reachMaxM || 1.0) * tech.reachMaxScale) * 100) / 100;
  }
  if (Number.isFinite(tech.reachMinOverrideM)) {
    cloned.reachMinM = Math.min(Math.max(0.12, (cloned.reachMaxM || 0.6) - 0.1), tech.reachMinOverrideM);
  }
  if (tech.overrideDamageType === 'blunt') {
    cloned.swing = {
      damageType: 'blunt',
      edgeWidthMm: 34,
      contactLenCm: 7.5,
      bevelDeg: 170,
      effMassRatio: baseWeapon.swing?.effMassRatio || 0.85,
      extraBodyKg: (baseWeapon.swing?.extraBodyKg || 2.0) + 1.5
    };
  }
  return cloned;
}

/**
 * Compute aggregate style bonuses for a combatant.
 */
export function getCombatantStyleModifiers(combatant) {
  const keys = normalizeMartialArtsList(combatant?.martialArts);
  const res = {
    keys,
    windupPunchMult: 1.0,
    thrustWindupMult: 1.0,
    thrustReachBonusM: 0,
    dodgeBonusPct: 0,
    shieldBonusPct: 0,
    bindBonusPct: 0,
    interceptBonusPct: 0,
    exactCutBonusPct: 0,
    prepBonusPct: 0,
    tooCloseMitigation: 0,
    parryRecovMult: 1.0,
    selfInjuryMult: 1.0,
    grapplePowerMult: 1.0,
    clinchStrikeBonusPct: 0,
    clinchPowerBonusPct: 0,
    groundSweepBonusPct: 0,
    subClockMult: 1.0,
    breakfallMult: 1.0,
    disarmBonusPct: 0,
    oppositionBonusPct: 0
  };
  keys.forEach((k) => {
    const sp = MARTIAL_ARTS_CATALOG[k];
    if (!sp) return;
    if (sp.windupPunchMult) res.windupPunchMult *= sp.windupPunchMult;
    if (sp.thrustWindupMult) res.thrustWindupMult *= sp.thrustWindupMult;
    if (sp.thrustReachBonusM) res.thrustReachBonusM = Math.max(res.thrustReachBonusM, sp.thrustReachBonusM);
    if (sp.dodgeBonusPct) res.dodgeBonusPct += sp.dodgeBonusPct;
    if (sp.shieldBonusPct) res.shieldBonusPct += sp.shieldBonusPct;
    if (sp.bindBonusPct) res.bindBonusPct += sp.bindBonusPct;
    if (sp.interceptBonusPct) res.interceptBonusPct += sp.interceptBonusPct;
    if (sp.exactCutBonusPct) res.exactCutBonusPct += sp.exactCutBonusPct;
    if (sp.prepBonusPct) res.prepBonusPct += sp.prepBonusPct;
    if (sp.tooCloseMitigation) res.tooCloseMitigation = Math.max(res.tooCloseMitigation, sp.tooCloseMitigation);
    if (sp.parryRecovMult) res.parryRecovMult = Math.min(res.parryRecovMult, sp.parryRecovMult);
    if (sp.selfInjuryMult) res.selfInjuryMult = Math.min(res.selfInjuryMult, sp.selfInjuryMult);
    if (sp.grapplePowerMult) res.grapplePowerMult = Math.max(res.grapplePowerMult, sp.grapplePowerMult);
    if (sp.clinchStrikeBonusPct) res.clinchStrikeBonusPct += sp.clinchStrikeBonusPct;
    if (sp.clinchPowerBonusPct) res.clinchPowerBonusPct += sp.clinchPowerBonusPct;
    if (sp.groundSweepBonusPct) res.groundSweepBonusPct += sp.groundSweepBonusPct;
    if (sp.subClockMult) res.subClockMult = Math.min(res.subClockMult, sp.subClockMult);
    if (sp.breakfallMult) res.breakfallMult = Math.min(res.breakfallMult, sp.breakfallMult);
    if (sp.disarmBonusPct) res.disarmBonusPct += sp.disarmBonusPct;
    if (sp.oppositionBonusPct) res.oppositionBonusPct += sp.oppositionBonusPct;
  });
  return res;
}
