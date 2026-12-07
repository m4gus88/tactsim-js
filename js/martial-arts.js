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
    summary: '+10% Setup prep speed, +8% Exact Cut edge precision & flowing recovery.',
    exactCutBonusPct: 8,
    prepBonusPct: 8,
    grapplePowerMult: 1.0
  }
};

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
    label: 'Master Strike (Zornhau Counter-Cut) [HEMA]',
    shortLabel: 'Zornhau Master Cut',
    requiredStyles: ['hema_longsword', 'kenjutsu'],
    minSkill: 5,
    kind: 'armed',
    allowedWeaponCats: ['blade_long'],
    attackModeLock: 'swing',
    windupMult: 0.90,
    recovMult: 0.88,
    hitModPct: 8,
    exactModPct: 6,
    dispMult: 0.85,
    parryPenPct: 12
  },
  hema_halfsword: {
    key: 'hema_halfsword',
    label: 'Half-Sword Armor-Gap Thrust [HEMA]',
    shortLabel: 'Half-Sword Thrust',
    requiredStyles: ['hema_longsword'],
    minSkill: 4,
    kind: 'armed',
    allowedWeaponCats: ['blade_long'],
    attackModeLock: 'thrust',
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
  // --- Historical: Kenjutsu ---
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
    label: 'Master Guard & Bind Counter [HEMA / Kenjutsu]',
    requiredStyles: ['hema_longsword', 'kenjutsu'],
    minSkill: 4,
    parryModPct: 12,
    grantCounterOnAnyBlock: true
  },
  def_riposte_stance: {
    key: 'def_riposte_stance',
    label: 'Coiled Parry-Riposte [Fencing]',
    requiredStyles: ['fencing_rapier'],
    minSkill: 3,
    parryModPct: 10,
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
 * Resolve effective striking weapon object when executing a Technique
 * (e.g., Kick / Jab / Shield Bash overrides virtual mass/reach/damageType without mutating DB catalog).
 */
export function resolveWeaponForTechnique({ baseWeapon, shield = null, techniqueKey = 'standard' }) {
  const tech = MELEE_TECHNIQUES[techniqueKey] || MELEE_TECHNIQUES.standard;
  if (!tech || tech.key === 'standard' || tech.kind === 'equipped') {
    return baseWeapon;
  }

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

  // Armed martial technique modifying base weapon cleanly
  const cloned = Object.assign({}, baseWeapon);
  if (Number.isFinite(tech.reachMaxAddM)) cloned.reachMaxM = Math.round(((baseWeapon.reachMaxM || 1.0) + tech.reachMaxAddM) * 100) / 100;
  if (Number.isFinite(tech.reachMaxScale)) cloned.reachMaxM = Math.round(((baseWeapon.reachMaxM || 1.0) * tech.reachMaxScale) * 100) / 100;
  if (Number.isFinite(tech.reachMinOverrideM)) cloned.reachMinM = Math.min(cloned.reachMaxM - 0.1, tech.reachMinOverrideM);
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
    disarmBonusPct: 0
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
  });
  return res;
}
