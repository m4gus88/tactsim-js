/**
 * Weapon attachment catalogs and unified physical setup resolution.
 * All attachments belong to combatants (separate from Night/Thermal visionOptic)
 * and leave 'standard' / 'none' baselines at 1.00× / +0.0 kg so unmodified firearms match factory specs.
 */

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

export const MUZZLE_DEVICE_PRESETS = {
  none: {
    key: 'none',
    label: 'Bare Muzzle (None)',
    shortLabel: '',
    massKg: 0.0,
    lengthAddMm: 0,
    freeboreBoostMm: 0,
    kGas: 1.55,
    climbMult: 1.0,
    swayMult: 1.0,
    adsTauMult: 1.0
  },
  flash_hider: {
    key: 'flash_hider',
    label: 'Flash Hider (Prong / Birdcage)',
    shortLabel: 'FH',
    massKg: 0.09,
    lengthAddMm: 45,
    freeboreBoostMm: 0,
    kGas: 1.45,
    climbMult: 0.94,
    swayMult: 1.01,
    adsTauMult: 1.01
  },
  brake: {
    key: 'brake',
    label: 'Muzzle Brake / Compensator',
    shortLabel: 'Brake',
    massKg: 0.13,
    lengthAddMm: 52,
    freeboreBoostMm: 0,
    kGas: 0.72,
    climbMult: 0.58,
    swayMult: 1.02,
    adsTauMult: 1.02
  },
  suppressor: {
    key: 'suppressor',
    label: 'Sound Suppressor (+Freebore Boost)',
    shortLabel: 'Supp',
    massKg: 0.48,
    lengthAddMm: 165,
    freeboreBoostMm: 14,
    kGas: 1.15,
    climbMult: 0.80,
    swayMult: 1.08,
    adsTauMult: 1.14
  }
};

export const WEAPON_OPTIC_PRESETS = {
  standard: {
    key: 'standard',
    label: 'Standard / Issue Sights',
    shortLabel: '',
    massKg: 0.0,
    sightHeightAddMm: 0,
    magnification: 1.0,
    tauMult: 1.0,
    handlingMult: 1.0,
    moveSigmaMult: 1.0,
    panMult: 1.0,
    visSigmaMult: 1.0,
    calcTimeMult: 1.0,
    rangeErrMult: 1.0
  },
  irons: {
    key: 'irons',
    label: 'Aperture / Post Iron Sights',
    shortLabel: 'Irons',
    massKg: 0.08,
    sightHeightAddMm: 0,
    magnification: 1.0,
    tauMult: 1.08,
    handlingMult: 1.08,
    moveSigmaMult: 1.04,
    panMult: 1.0,
    visSigmaMult: 1.05,
    calcTimeMult: 1.06,
    rangeErrMult: 1.10
  },
  red_dot: {
    key: 'red_dot',
    label: 'Red Dot / Reflex Sight (1×)',
    shortLabel: 'RDS',
    massKg: 0.22,
    sightHeightAddMm: 14,
    magnification: 1.0,
    tauMult: 0.68,
    handlingMult: 0.90,
    moveSigmaMult: 0.88,
    panMult: 0.85,
    visSigmaMult: 0.95,
    calcTimeMult: 1.0,
    rangeErrMult: 1.0
  },
  holo_mag: {
    key: 'holo_mag',
    label: 'Holographic + 3× Magnifier',
    shortLabel: 'Holo 3×',
    massKg: 0.52,
    sightHeightAddMm: 18,
    magnification: 3.0,
    tauMult: 0.84,
    handlingMult: 0.92,
    moveSigmaMult: 0.94,
    panMult: 0.94,
    visSigmaMult: 0.72,
    calcTimeMult: 0.92,
    rangeErrMult: 0.88
  },
  acog_4x: {
    key: 'acog_4x',
    label: '4×32 Prism Optic (BDC)',
    shortLabel: '4× Prism',
    massKg: 0.44,
    sightHeightAddMm: 20,
    magnification: 4.0,
    tauMult: 1.10,
    handlingMult: 0.94,
    moveSigmaMult: 1.05,
    panMult: 1.08,
    visSigmaMult: 0.64,
    calcTimeMult: 0.88,
    rangeErrMult: 0.82
  },
  lpvo_1_6x: {
    key: 'lpvo_1_6x',
    label: '1–6× LPVO Variable Scope',
    shortLabel: '1-6× LPVO',
    massKg: 0.62,
    sightHeightAddMm: 22,
    magnification: 6.0,
    tauMult: 0.88,
    handlingMult: 0.90,
    moveSigmaMult: 0.96,
    panMult: 0.96,
    visSigmaMult: 0.56,
    calcTimeMult: 0.84,
    rangeErrMult: 0.78
  },
  scope_mr: {
    key: 'scope_mr',
    label: '4–16× Precision FFP Scope',
    shortLabel: '4-16×',
    massKg: 0.82,
    sightHeightAddMm: 26,
    magnification: 16.0,
    tauMult: 1.24,
    handlingMult: 0.88,
    moveSigmaMult: 1.14,
    panMult: 1.16,
    visSigmaMult: 0.42,
    calcTimeMult: 0.76,
    rangeErrMult: 0.68
  },
  scope_elr: {
    key: 'scope_elr',
    label: '5–25× Long-Range Match Scope',
    shortLabel: '5-25×',
    massKg: 1.02,
    sightHeightAddMm: 30,
    magnification: 25.0,
    tauMult: 1.32,
    handlingMult: 0.86,
    moveSigmaMult: 1.20,
    panMult: 1.22,
    visSigmaMult: 0.35,
    calcTimeMult: 0.70,
    rangeErrMult: 0.60
  }
};

export const STOCK_PRESETS = {
  standard: {
    key: 'standard',
    label: 'Standard / Issue Stock',
    shortLabel: '',
    massKg: 0.0,
    lengthAddMm: 0,
    swayMult: 1.0,
    handlingMult: 1.0,
    climbMult: 1.0,
    recoveryMult: 1.0,
    tauMult: 1.0,
    moveSigmaMult: 1.0
  },
  prs_precision: {
    key: 'prs_precision',
    label: 'Heavy Precision Stock + Cheek Riser',
    shortLabel: 'PRS Stock',
    massKg: 0.42,
    lengthAddMm: 30,
    swayMult: 0.84,
    handlingMult: 0.88,
    climbMult: 0.88,
    recoveryMult: 1.08,
    tauMult: 1.04,
    moveSigmaMult: 1.02
  },
  light_carbine: {
    key: 'light_carbine',
    label: 'Lightweight Collapsible Stock',
    shortLabel: 'Lt Stock',
    massKg: -0.12,
    lengthAddMm: -35,
    swayMult: 1.03,
    handlingMult: 1.0,
    climbMult: 1.05,
    recoveryMult: 0.98,
    tauMult: 0.94,
    moveSigmaMult: 0.96
  },
  folded_none: {
    key: 'folded_none',
    label: 'Folded / Wire / No Stock',
    shortLabel: 'No Stock',
    massKg: -0.45,
    lengthAddMm: -210,
    swayMult: 1.38,
    handlingMult: 1.24,
    climbMult: 1.52,
    recoveryMult: 0.78,
    tauMult: 0.88,
    moveSigmaMult: 1.18
  }
};

export const GRIP_PRESETS = {
  standard: {
    key: 'standard',
    label: 'Standard Grip / Handguard',
    shortLabel: '',
    massKg: 0.0,
    swayMult: 1.0,
    handlingMult: 1.0,
    climbMult: 1.0,
    recoveryMult: 1.0,
    yawWalkMult: 1.0,
    tauMult: 1.0,
    moveSigmaMult: 1.0
  },
  vertical_foregrip: {
    key: 'vertical_foregrip',
    label: 'Vertical Foregrip (VFG)',
    shortLabel: 'VFG',
    massKg: 0.14,
    swayMult: 0.98,
    handlingMult: 0.96,
    climbMult: 0.87,
    recoveryMult: 1.12,
    yawWalkMult: 0.82,
    tauMult: 0.94,
    moveSigmaMult: 0.86
  },
  angled_foregrip: {
    key: 'angled_foregrip',
    label: 'Angled Foregrip / Handstop (AFG)',
    shortLabel: 'AFG',
    massKg: 0.10,
    swayMult: 0.98,
    handlingMult: 0.95,
    climbMult: 0.92,
    recoveryMult: 1.07,
    yawWalkMult: 0.88,
    tauMult: 0.88,
    moveSigmaMult: 0.90
  },
  ergo_pistol_grip: {
    key: 'ergo_pistol_grip',
    label: 'Match / Ergonomic Pistol Grip',
    shortLabel: 'Ergo Grip',
    massKg: 0.04,
    swayMult: 0.96,
    handlingMult: 0.84,
    climbMult: 0.97,
    recoveryMult: 1.03,
    yawWalkMult: 0.96,
    tauMult: 0.98,
    moveSigmaMult: 0.98
  },
  ergo_vfg_combo: {
    key: 'ergo_vfg_combo',
    label: 'Ergo Pistol Grip + Vertical Foregrip',
    shortLabel: 'Ergo+VFG',
    massKg: 0.18,
    swayMult: 0.95,
    handlingMult: 0.84,
    climbMult: 0.85,
    recoveryMult: 1.14,
    yawWalkMult: 0.80,
    tauMult: 0.93,
    moveSigmaMult: 0.84
  }
};

export const UNDERBARREL_PRESETS = {
  none: {
    key: 'none',
    label: 'None (Clean Underbarrel)',
    shortLabel: '',
    massKg: 0.0,
    isBipod: false,
    undeployedSwayMult: 1.0,
    undeployedTauMult: 1.0,
    deployedSwayMult: 1.0,
    deployedHandlingMult: 1.0,
    deployedClimbMult: 1.0,
    deployedRecoveryMult: 1.0,
    deployedFatigueMult: 1.0,
    deployedCalcTimeMult: 1.0,
    moveSigmaMult: 1.0,
    cqbVisBoost: false
  },
  bipod: {
    key: 'bipod',
    label: 'Tactical Bipod (Prone / Supported)',
    shortLabel: 'Bipod',
    massKg: 0.42,
    isBipod: true,
    undeployedSwayMult: 1.07,
    undeployedTauMult: 1.08,
    deployedSwayMult: 0.42,
    deployedHandlingMult: 0.85,
    deployedClimbMult: 0.56,
    deployedRecoveryMult: 1.48,
    deployedFatigueMult: 1.80,
    deployedCalcTimeMult: 0.90,
    moveSigmaMult: 1.06,
    cqbVisBoost: false
  },
  heavy_bipod: {
    key: 'heavy_bipod',
    label: 'Heavy Match Bipod (ELR Supported)',
    shortLabel: 'Hvy Bipod',
    massKg: 0.68,
    isBipod: true,
    undeployedSwayMult: 1.12,
    undeployedTauMult: 1.14,
    deployedSwayMult: 0.32,
    deployedHandlingMult: 0.80,
    deployedClimbMult: 0.48,
    deployedRecoveryMult: 1.65,
    deployedFatigueMult: 2.20,
    deployedCalcTimeMult: 0.86,
    moveSigmaMult: 1.10,
    cqbVisBoost: false
  },
  rail_laser: {
    key: 'rail_laser',
    label: 'Rail Aiming Laser / Illuminator',
    shortLabel: 'Laser',
    massKg: 0.18,
    isBipod: false,
    undeployedSwayMult: 1.01,
    undeployedTauMult: 0.78,
    deployedSwayMult: 1.01,
    deployedHandlingMult: 0.94,
    deployedClimbMult: 1.0,
    deployedRecoveryMult: 1.0,
    deployedFatigueMult: 1.0,
    deployedCalcTimeMult: 1.0,
    moveSigmaMult: 0.82,
    cqbVisBoost: true
  },
  ubgl_m203: {
    key: 'ubgl_m203',
    label: 'M203 / M320 40mm UBGL (Underbarrel)',
    shortLabel: 'M203 GL',
    massKg: 1.36,
    isBipod: false,
    undeployedSwayMult: 1.15,
    undeployedTauMult: 1.24,
    deployedSwayMult: 1.15,
    deployedHandlingMult: 1.14,
    deployedClimbMult: 0.90,
    deployedRecoveryMult: 0.95,
    deployedFatigueMult: 0.90,
    deployedCalcTimeMult: 1.0,
    moveSigmaMult: 1.12,
    cqbVisBoost: false,
    climbMult: 0.90,
    panMult: 1.16,
    glSpec: {
      key: 'ubgl_m203',
      name: 'M203 / M320 40mm UBGL',
      caliber: '40x46',
      barrelLengthMm: 305,
      sightHeightMm: 52,
      accuracyMoa: 12.0,
      massKg: 1.36,
      magCapacity: 1,
      cyclicRpm: 25
    }
  },
  ubgl_gp25: {
    key: 'ubgl_gp25',
    label: 'GP-25 Kostyor 40mm UBGL (Underbarrel)',
    shortLabel: 'GP-25 GL',
    massKg: 1.50,
    isBipod: false,
    undeployedSwayMult: 1.17,
    undeployedTauMult: 1.26,
    deployedSwayMult: 1.17,
    deployedHandlingMult: 1.16,
    deployedClimbMult: 0.89,
    deployedRecoveryMult: 0.94,
    deployedFatigueMult: 0.89,
    deployedCalcTimeMult: 1.0,
    moveSigmaMult: 1.14,
    cqbVisBoost: false,
    climbMult: 0.89,
    panMult: 1.17,
    glSpec: {
      key: 'ubgl_gp25',
      name: 'GP-25 Kostyor 40mm UBGL',
      caliber: 'vog25',
      barrelLengthMm: 205,
      sightHeightMm: 54,
      accuracyMoa: 14.0,
      massKg: 1.50,
      magCapacity: 1,
      cyclicRpm: 25
    }
  }
};

/**
 * Resolve standalone or underbarrel grenade launcher specs for a combatant.
 * Returns null if neither primary weaponCategory === 'launcher' nor an underbarrel GL is equipped.
 */
export function resolveCombatantLauncherSetup(combatant, weapons = []) {
  if (!combatant) return null;
  const primary = combatant.weaponId && Array.isArray(weapons)
    ? weapons.find((w) => w.id === combatant.weaponId)
    : null;

  if (primary && primary.weaponCategory === 'launcher') {
    const setup = resolveEffectiveWeaponSetup(primary, combatant, {});
    return {
      mode: 'standalone',
      isStandalone: true,
      isUnderbarrel: false,
      launcherName: primary.name || 'Grenade Launcher',
      caliber: primary.launcherCaliber || '40x46',
      barrelLengthMm: Number.isFinite(primary.barrelLengthMm) ? Math.max(100, primary.barrelLengthMm) : 356,
      sightHeightMm: setup.effectiveSightHeightMm,
      accuracyMoa: Number.isFinite(primary.accuracyMoa) ? Math.max(1.0, primary.accuracyMoa) : 9.5,
      effectiveMassKg: setup.effectiveMassKg,
      recoilMassKg: setup.effectiveMassKg,
      magCapacity: Number.isFinite(primary.magCapacity) && primary.magCapacity >= 1 ? Math.round(primary.magCapacity) : 1,
      cyclicRpm: Number.isFinite(primary.cyclicRpm) ? Math.max(10, primary.cyclicRpm) : 30,
      weapon: primary
    };
  }

  const ubPreset = combatant.underbarrel ? UNDERBARREL_PRESETS[combatant.underbarrel] : null;
  if (ubPreset && ubPreset.glSpec) {
    const spec = ubPreset.glSpec;
    const hostMassKg = primary && Number.isFinite(primary.massKg) ? Math.max(0.5, primary.massKg) : 3.2;
    const totalRigMassKg = Math.round((hostMassKg + spec.massKg) * 100) / 100;
    return {
      mode: 'underbarrel',
      isStandalone: false,
      isUnderbarrel: true,
      launcherName: spec.name,
      caliber: spec.caliber || '40x46',
      barrelLengthMm: spec.barrelLengthMm,
      sightHeightMm: spec.sightHeightMm,
      accuracyMoa: spec.accuracyMoa,
      effectiveMassKg: spec.massKg,
      recoilMassKg: totalRigMassKg,
      magCapacity: spec.magCapacity || 1,
      cyclicRpm: spec.cyclicRpm || 25,
      hostWeapon: primary || null,
      weapon: primary || null
    };
  }

  return null;
}

/**
 * Resolve combined effective weapon geometry, mass, freebore boost, and dispersion/recoil multipliers
 * from a base weapon + combatant-owned attachments.
 */
export function resolveEffectiveWeaponSetup(weapon, combatant, opts = {}) {
  const isArchery = weapon && (weapon.weaponCategory === 'bow' || weapon.weaponCategory === 'crossbow');
  const isLauncher = Boolean(weapon && weapon.weaponCategory === 'launcher');
  const muzzleKey = !isArchery && !isLauncher && combatant?.muzzleDevice && MUZZLE_DEVICE_PRESETS[combatant.muzzleDevice]
    ? combatant.muzzleDevice
    : (!isArchery && !isLauncher && weapon?.muzzleDevice && MUZZLE_DEVICE_PRESETS[weapon.muzzleDevice] ? weapon.muzzleDevice : 'none');
  const opticKey = !isArchery && combatant?.weaponOptic && WEAPON_OPTIC_PRESETS[combatant.weaponOptic]
    ? combatant.weaponOptic
    : 'standard';
  const stockKey = !isArchery && combatant?.stockMod && STOCK_PRESETS[combatant.stockMod]
    ? combatant.stockMod
    : 'standard';
  const gripKey = !isArchery && combatant?.gripMod && GRIP_PRESETS[combatant.gripMod]
    ? combatant.gripMod
    : 'standard';
  const ubKey = !isArchery && !isLauncher && combatant?.underbarrel && UNDERBARREL_PRESETS[combatant.underbarrel]
    ? combatant.underbarrel
    : 'none';

  const muzzle = MUZZLE_DEVICE_PRESETS[muzzleKey];
  const optic = WEAPON_OPTIC_PRESETS[opticKey];
  const stock = STOCK_PRESETS[stockKey];
  const grip = GRIP_PRESETS[gripKey];
  const underbarrel = UNDERBARREL_PRESETS[ubKey];

  const baseMassKg = Number.isFinite(weapon?.massKg) ? Math.max(0.2, weapon.massKg) : 3.8;
  const baseBarrelMm = Number.isFinite(weapon?.barrelLengthMm) ? Math.max(40, weapon.barrelLengthMm) : 508;
  const baseSightHeightMm = Number.isFinite(weapon?.sightHeightMm) ? weapon.sightHeightMm : 48;

  const extraMassKg =
    muzzle.massKg +
    optic.massKg +
    stock.massKg +
    grip.massKg +
    underbarrel.massKg;
  const effectiveMassKg = Math.round(clamp(baseMassKg + extraMassKg, 0.4, 50) * 100) / 100;
  const freeboreBoostMm = isArchery ? 0 : (muzzle.freeboreBoostMm || 0);
  const effectiveBarrelLengthMm = baseBarrelMm + freeboreBoostMm;
  const effectiveSightHeightMm = baseSightHeightMm + (isArchery ? 0 : (optic.sightHeightAddMm || 0));
  const lengthAddMm = (muzzle.lengthAddMm || 0) + (stock.lengthAddMm || 0);

  const posture = combatant?.posture || 'Standing';
  const speedMs = Number.isFinite(opts.speedMs) ? Math.max(0, opts.speedMs) : 0;
  const isMoving = speedMs > 0.15;
  const hasBipod = Boolean(underbarrel.isBipod);
  const explicitBipod = opts.bipodDeployed !== undefined ? opts.bipodDeployed : combatant?.bipodDeployed;
  const isBipodDeployed = hasBipod && !isMoving && (
    explicitBipod === true || (explicitBipod !== false && posture === 'Prone')
  );

  // Close-range penalty when forced into high magnification (< 25m)
  const rangeM = Number.isFinite(opts.rangeM) ? Math.max(1, opts.rangeM) : 50;
  const mag = optic.magnification || 1.0;
  const cqbScopeTauMult = mag >= 3.5 && rangeM < 25 ? (1 + (mag - 2.5) * 0.022) : 1.0;

  const ubSway = hasBipod
    ? (isBipodDeployed ? underbarrel.deployedSwayMult : underbarrel.undeployedSwayMult)
    : underbarrel.undeployedSwayMult;
  const ubTau = hasBipod
    ? (isBipodDeployed ? 0.92 : underbarrel.undeployedTauMult)
    : underbarrel.undeployedTauMult;
  const ubHandling = isBipodDeployed ? underbarrel.deployedHandlingMult : (underbarrel.glSpec ? 1.12 : 1.0);
  const ubClimb = isBipodDeployed ? underbarrel.deployedClimbMult : (underbarrel.climbMult ?? 1.0);
  const ubRecovery = isBipodDeployed ? underbarrel.deployedRecoveryMult : 1.0;
  const ubFatigue = isBipodDeployed ? underbarrel.deployedFatigueMult : (underbarrel.deployedFatigueMult ?? 1.0);
  const ubCalc = isBipodDeployed ? underbarrel.deployedCalcTimeMult : 1.0;

  const swayMult = Math.round(clamp(muzzle.swayMult * stock.swayMult * grip.swayMult * ubSway, 0.20, 2.2) * 1000) / 1000;
  const handlingMult = Math.round(clamp(optic.handlingMult * stock.handlingMult * grip.handlingMult * ubHandling, 0.50, 1.8) * 1000) / 1000;
  const tauMult = Math.round(clamp(muzzle.adsTauMult * optic.tauMult * cqbScopeTauMult * stock.tauMult * grip.tauMult * ubTau, 0.45, 2.2) * 1000) / 1000;
  const climbMult = Math.round(clamp(muzzle.climbMult * stock.climbMult * grip.climbMult * ubClimb, 0.20, 2.0) * 1000) / 1000;
  const recoveryMult = Math.round(clamp(stock.recoveryMult * grip.recoveryMult * ubRecovery, 0.50, 2.2) * 1000) / 1000;
  const yawWalkMult = Math.round(clamp(grip.yawWalkMult, 0.60, 1.4) * 1000) / 1000;
  const moveSigmaMult = Math.round(clamp(optic.moveSigmaMult * stock.moveSigmaMult * grip.moveSigmaMult * underbarrel.moveSigmaMult, 0.55, 1.8) * 1000) / 1000;
  const panMult = Math.round(clamp(optic.panMult * (underbarrel.panMult ?? 1.0) * (mag >= 4 && rangeM < 30 ? 1.15 : 1.0), 0.70, 1.8) * 1000) / 1000;
  const visSigmaMult = Math.round(clamp(optic.visSigmaMult, 0.25, 1.5) * 1000) / 1000;
  const calcTimeMult = Math.round(clamp(optic.calcTimeMult * ubCalc, 0.55, 1.4) * 1000) / 1000;
  const rangeErrMult = Math.round(clamp(optic.rangeErrMult, 0.50, 1.4) * 1000) / 1000;

  const shortTags = [optic.shortLabel, stock.shortLabel, grip.shortLabel, underbarrel.shortLabel, muzzle.shortLabel]
    .filter(Boolean);

  return {
    muzzle,
    optic,
    stock,
    grip,
    underbarrel,
    effectiveMassKg,
    extraMassKg: Math.round(extraMassKg * 100) / 100,
    baseMassKg,
    baseBarrelLengthMm: baseBarrelMm,
    freeboreBoostMm,
    effectiveBarrelLengthMm,
    effectiveSightHeightMm,
    lengthAddMm,
    isBipodEquipped: hasBipod,
    isBipodDeployed,
    kGas: muzzle.kGas,
    swayMult,
    handlingMult,
    tauMult,
    climbMult,
    recoveryMult,
    yawWalkMult,
    moveSigmaMult,
    panMult,
    visSigmaMult,
    calcTimeMult,
    rangeErrMult,
    fatigueThresholdMult: ubFatigue,
    shortTags
  };
}
