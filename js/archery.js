const GRAINS_TO_KG = 0.00006479891;
const LBF_TO_N = 4.4482216152605;
const IN_TO_M = 0.0254;

/**
 * Mechanical bow & crossbow draw-curve presets (store factor k over power stroke).
 */
export const BOW_PROFILE_PRESETS = {
  longbow: {
    key: 'longbow',
    label: 'Self / Longbow',
    curveFullnessK: 0.47,
    defaultEfficiency: 0.74,
    defaultVirtualMassGrains: 260
  },
  recurve: {
    key: 'recurve',
    label: 'Composite / Recurve',
    curveFullnessK: 0.58,
    defaultEfficiency: 0.79,
    defaultVirtualMassGrains: 220
  },
  compound: {
    key: 'compound',
    label: 'Compound Bow (Cams)',
    curveFullnessK: 0.74,
    defaultEfficiency: 0.85,
    defaultVirtualMassGrains: 165
  },
  crossbow: {
    key: 'crossbow',
    label: 'Crossbow Prod',
    curveFullnessK: 0.62,
    defaultEfficiency: 0.76,
    defaultVirtualMassGrains: 420
  }
};

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

export function isArcheryWeapon(weapon) {
  return Boolean(weapon && (weapon.weaponCategory === 'bow' || weapon.weaponCategory === 'crossbow'));
}

export function getArcheryPayloadGrains(ammo) {
  const mass = ammo && Number.isFinite(ammo.massGrains) ? Math.max(10, ammo.massGrains) : 450;
  const count = ammo && Number.isFinite(ammo.pelletCount) ? Math.max(1, Math.round(ammo.pelletCount)) : 1;
  return mass * count;
}

/**
 * Compute launch velocity, stored limb strain energy, and strength draw limits
 * for a bow or crossbow (bypassing firearm internal ballistics).
 */
export function simulateBowLaunch({ shooter = null, weapon, ammo, tempC = 15.0 } = {}) {
  const isCrossbow = weapon?.weaponCategory === 'crossbow';
  const defaultProfKey = isCrossbow ? 'crossbow' : 'recurve';
  const profKey = weapon && BOW_PROFILE_PRESETS[weapon.bowProfile] ? weapon.bowProfile : defaultProfKey;
  const prof = BOW_PROFILE_PRESETS[profKey];

  const nominalDrawLbs = weapon && Number.isFinite(weapon.drawWeightLbs)
    ? Math.max(10, weapon.drawWeightLbs)
    : (isCrossbow ? 185 : 70);
  const drawLenIn = weapon && Number.isFinite(weapon.drawLengthIn)
    ? Math.max(6, weapon.drawLengthIn)
    : (isCrossbow ? 15.0 : 29.0);
  const braceIn = weapon && Number.isFinite(weapon.braceHeightIn)
    ? clamp(weapon.braceHeightIn, 1.5, drawLenIn - 2.0)
    : (isCrossbow ? 4.5 : 6.5);

  const powerStrokeIn = Math.max(2.0, drawLenIn - braceIn);
  const powerStrokeM = powerStrokeIn * IN_TO_M;

  const effStr = shooter && Number.isFinite(shooter.strength) ? clamp(shooter.strength, 1, 10) : 5;
  const bowFatigueMult = shooter?._medCaps?.fatigue?.bowDrawForceMult ?? 1.0;
  const maxComfortDrawLbs = (28 + effStr * 14) * bowFatigueMult;

  // Hand bows lose usable draw length/force and develop tremor when over-bowed or fatigued; crossbows lock mechanically
  let effDrawRatio = 1.0;
  let overbowedSwayMoa = !isCrossbow && bowFatigueMult < 0.96 ? (1.0 - bowFatigueMult) * 14.0 : 0;
  if (!isCrossbow && nominalDrawLbs > maxComfortDrawLbs) {
    const ratio = nominalDrawLbs / maxComfortDrawLbs;
    effDrawRatio = clamp(Math.sqrt(maxComfortDrawLbs / nominalDrawLbs), 0.52, 1.0);
    overbowedSwayMoa += clamp((ratio - 1.0) * 14.0, 0, 28.0);
  }

  const drawForceUsedLbs = nominalDrawLbs * effDrawRatio;
  const drawForceN = drawForceUsedLbs * LBF_TO_N;
  const effPowerStrokeM = isCrossbow ? powerStrokeM : powerStrokeM * Math.pow(effDrawRatio, 0.75);

  const bowEfficiency = weapon && Number.isFinite(weapon.bowEfficiency)
    ? clamp(weapon.bowEfficiency, 0.45, 0.94)
    : prof.defaultEfficiency;
  const curveK = prof.curveFullnessK;
  const virtGrains = weapon && Number.isFinite(weapon.virtualMassGrains)
    ? clamp(weapon.virtualMassGrains, 30, 2500)
    : prof.defaultVirtualMassGrains;

  const safeTempC = Number.isFinite(tempC) ? tempC : 15.0;
  const tempFactor = clamp(1.0 + 0.0012 * (15.0 - safeTempC), 0.94, 1.06);

  const storedEnergyJ = drawForceN * effPowerStrokeM * curveK * bowEfficiency * tempFactor;
  const projMassKg = getArcheryPayloadGrains(ammo) * GRAINS_TO_KG;
  const virtMassKg = virtGrains * GRAINS_TO_KG;

  const launchVelMs = Math.sqrt((2.0 * storedEnergyJ) / Math.max(1e-5, projMassKg + virtMassKg));
  const launchEnergyJ = 0.5 * projMassKg * launchVelMs * launchVelMs;
  const transferPct = storedEnergyJ > 0 ? clamp((launchEnergyJ / storedEnergyJ) * 100, 1, 99) : 0;

  return {
    isArchery: true,
    launchMode: isCrossbow ? 'crossbow' : 'bow',
    bowProfile: profKey,
    muzzleVelocityMs: launchVelMs,
    muzzleEnergyJ: launchEnergyJ,
    storedEnergyJ,
    transferEfficiencyPct: transferPct,
    drawWeightLbs: nominalDrawLbs,
    drawForceUsedLbs: Math.round(drawForceUsedLbs * 10) / 10,
    maxComfortDrawLbs,
    overbowedSwayMoa: Math.round(overbowedSwayMoa * 10) / 10,
    powerStrokeCm: Math.round(effPowerStrokeM * 1000) / 10,
    bowEfficiency,
    peakPressureMpa: 0,
    muzzlePressureMpa: 0,
    propellantBurnPct: transferPct,
    barrelTimeMs: Math.round(((2.0 * effPowerStrokeM) / Math.max(1, launchVelMs)) * 1000 * 10) / 10,
    propellantClass: null
  };
}
