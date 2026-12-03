const GRAINS_TO_KG = 0.00006479891;
const GR_H2O_TO_M3 = GRAINS_TO_KG / 1000.0;
const MM_TO_M = 0.001;
const IN_TO_M = 0.0254;
const PROPELLANT_DENSITY_KG_M3 = 1600.0;
const GAS_COVOLUME_M3_KG = 0.0010;
const GAS_GAMMA = 1.24;
const ATM_PRESSURE_PA = 101325.0;
const THERMAL_EFFICIENCY = 0.85;

export const PROPELLANT_CLASSES = {
  black_powder_coarse: {
    label: 'Black Powder FFg (Musket / Rifle)',
    impetusJkg: 280000.0,
    burnRate100Mpa: 720.0,
    pressureExp: 0.34,
    shotStartMpa: 4.0,
    lambda: 0.32,
    theta: 0.00
  },
  black_powder_fine: {
    label: 'Black Powder FFFg (Pistol / Lever BP)',
    impetusJkg: 290000.0,
    burnRate100Mpa: 1250.0,
    pressureExp: 0.35,
    shotStartMpa: 4.5,
    lambda: 0.32,
    theta: 0.00
  },
  shotgun_flake: {
    label: 'Shotgun Flake (12ga Low-P)',
    impetusJkg: 1020000.0,
    burnRate100Mpa: 2900.0,
    pressureExp: 0.65,
    shotStartMpa: 8.0,
    lambda: 0.30,
    theta: 0.00
  },
  fast_pistol: {
    label: 'Fast Pistol / SMG',
    impetusJkg: 1060000.0,
    burnRate100Mpa: 3400.0,
    pressureExp: 0.72,
    shotStartMpa: 16.0,
    lambda: 0.30,
    theta: 0.05
  },
  intermediate_rifle: {
    label: 'Intermediate Rifle (5.45 / 5.56)',
    impetusJkg: 1030000.0,
    burnRate100Mpa: 840.0,
    pressureExp: 0.70,
    shotStartMpa: 26.0,
    lambda: 0.30,
    theta: 0.15
  },
  medium_rifle: {
    label: 'Medium Rifle (7.62 NATO / .308)',
    impetusJkg: 1075000.0,
    burnRate100Mpa: 680.0,
    pressureExp: 0.70,
    shotStartMpa: 30.0,
    lambda: 0.30,
    theta: 0.25
  },
  slow_magnum: {
    label: 'Slow Magnum (.300 WM / .338 LM)',
    impetusJkg: 1090000.0,
    burnRate100Mpa: 510.0,
    pressureExp: 0.70,
    shotStartMpa: 34.0,
    lambda: 0.28,
    theta: 0.45
  }
};

export function getTotalPayloadGrains(ammo) {
  const pelletMass = ammo && Number.isFinite(ammo.massGrains) ? Math.max(0.1, ammo.massGrains) : 175;
  const pelletCount = ammo && Number.isFinite(ammo.pelletCount) ? Math.max(1, Math.round(ammo.pelletCount)) : 1;
  const wadMass = ammo && Number.isFinite(ammo.wadMassGrains) ? Math.max(0, ammo.wadMassGrains) : 0;
  return pelletMass * pelletCount + wadMass;
}

export function simulateInternalBallistics({ weapon, ammo, tempC = 15.0 }) {
  const propKey = ammo && PROPELLANT_CLASSES[ammo.propellantClass] ? ammo.propellantClass : 'medium_rifle';
  const prop = PROPELLANT_CLASSES[propKey];

  const barrelLengthMm = weapon && Number.isFinite(weapon.barrelLengthMm) ? Math.max(40, weapon.barrelLengthMm) : 508;
  const freeboreBoostMm = weapon && Number.isFinite(weapon.freeboreBoostMm) ? Math.max(0, weapon.freeboreBoostMm) : 0;
  const rawTwist = weapon && Number.isFinite(weapon.barrelTwistInches) ? weapon.barrelTwistInches : 11.25;
  const twistInches = rawTwist > 0 ? Math.max(1, rawTwist) : 0;

  const totalMassGrains = getTotalPayloadGrains(ammo);
  const projectileDiamMm = ammo && Number.isFinite(ammo.diameterMm) ? Math.max(0.5, ammo.diameterMm) : 7.82;
  const boreDiamMm = ammo && Number.isFinite(ammo.boreDiameterMm) && ammo.boreDiameterMm > 0
    ? ammo.boreDiameterMm
    : projectileDiamMm;
  const lengthMm = ammo && Number.isFinite(ammo.lengthMm) ? Math.max(0.5, ammo.lengthMm) : 31.5;
  const caseCapGrH2O = ammo && Number.isFinite(ammo.caseCapacityGrH2O) ? Math.max(1, ammo.caseCapacityGrH2O) : 54.0;
  const chargeGrains = ammo && Number.isFinite(ammo.propellantMassGrains) ? Math.max(0, ammo.propellantMassGrains) : 44.0;

  if (chargeGrains <= 0) {
    return {
      muzzleVelocityMs: 0,
      peakPressureMpa: 0,
      muzzlePressureMpa: 0,
      propellantBurnPct: 0,
      barrelTimeMs: 0,
      muzzleEnergyJ: 0,
      propellantClass: propKey
    };
  }

  const mb = totalMassGrains * GRAINS_TO_KG;
  const mp = chargeGrains * GRAINS_TO_KG;
  const diameterM = boreDiamMm * MM_TO_M;
  const radiusM = diameterM * 0.5;
  const boreAreaM2 = Math.PI * radiusM * radiusM;

  let rotMassEq = 0;
  if (twistInches > 0) {
    const twistM = twistInches * IN_TO_M;
    const axialInertia = 0.42 * mb * radiusM * radiusM;
    rotMassEq = axialInertia * Math.pow((2 * Math.PI) / twistM, 2);
  }
  const mEff = mb + rotMassEq;

  const vCase = caseCapGrH2O * GR_H2O_TO_M3;
  const vSeated = 0.35 * boreAreaM2 * (lengthMm * MM_TO_M);
  const v0 = Math.max((mp / PROPELLANT_DENSITY_KG_M3) * 1.05, vCase - vSeated);

  const cylCaseLenMm = Math.max(45.0, (vCase / boreAreaM2) * 1000.0 * 1.15);
  const estCaseLenMm = Math.min(barrelLengthMm * 0.4, 15.0 + 0.68 * caseCapGrH2O, cylCaseLenMm);
  const travelM = Math.max(0.03, (barrelLengthMm + freeboreBoostMm - estCaseLenMm) * MM_TO_M);

  const safeTempC = Number.isFinite(tempC) ? tempC : 15.0;
  const tempFactor = Math.max(0.8, Math.min(1.25, 1.0 + 0.0012 * (safeTempC - 15.0)));
  const kBurn = prop.burnRate100Mpa * tempFactor;
  const fEff = prop.impetusJkg * THERMAL_EFFICIENCY;
  const pStartPa = prop.shotStartMpa * 1.0e6;

  function computePressures(x, v, z) {
    const zc = Math.max(0.0, Math.min(1.0, z));
    const vol = v0 - (mp * (1.0 - zc)) / PROPELLANT_DENSITY_KG_M3 + boreAreaM2 * x;
    const freeSpace = Math.max(1e-9, vol - GAS_COVOLUME_M3_KG * mp * zc);
    const kineticTotal = 0.5 * (mEff + mp / 3.0) * v * v;
    const primerEnergy = 4.0e6 * Math.max(1e-7, vol - mp / PROPELLANT_DENSITY_KG_M3) * Math.max(0.0, 1.0 - zc * 8.0);
    const gasEnergy = Math.max(0.0, fEff * mp * zc + primerEnergy - (GAS_GAMMA - 1.0) * kineticTotal);

    const pMean = gasEnergy / freeSpace;
    const pBase = pMean / (1.0 + mp / (3.0 * mEff));
    const pBreech = pBase * (1.0 + mp / (2.0 * mEff));
    return { pMean, pBase, pBreech };
  }

  function derivatives(x, v, z, unlocked) {
    const zc = Math.max(0.0, Math.min(1.0, z));
    const { pMean, pBase } = computePressures(x, v, zc);

    let dz = 0.0;
    if (zc < 1.0) {
      const phi = Math.pow(1.0 - zc, prop.lambda) * (1.0 + prop.theta * zc);
      dz = kBurn * Math.max(0.0, phi) * Math.pow(Math.max(0.0, pMean) / 1.0e8, prop.pressureExp);
    }

    if (!unlocked && pBase < pStartPa) {
      return { dx: 0.0, dv: 0.0, dz };
    }

    const netForce = boreAreaM2 * (pBase * 0.96 - ATM_PRESSURE_PA);
    const dv = v === 0.0 ? Math.max(0.0, netForce / mEff) : netForce / mEff;
    return { dx: v, dv, dz };
  }

  let x = 0.0;
  let v = 0.0;
  let z = 0.015;
  let t = 0.0;
  const dt = 2.0e-6;
  const maxTime = 0.025;
  let peakBreechPa = 0.0;
  let unlocked = false;
  let prev = { t, x, v, z };

  while (x < travelM && t < maxTime) {
    prev = { t, x, v, z };
    const { pBase, pBreech } = computePressures(x, v, z);
    if (pBreech > peakBreechPa) peakBreechPa = pBreech;
    if (pBase >= pStartPa) unlocked = true;

    const k1 = derivatives(x, v, z, unlocked);
    const k2 = derivatives(
      x + 0.5 * dt * k1.dx,
      v + 0.5 * dt * k1.dv,
      Math.min(1.0, z + 0.5 * dt * k1.dz),
      unlocked
    );
    const k3 = derivatives(
      x + 0.5 * dt * k2.dx,
      v + 0.5 * dt * k2.dv,
      Math.min(1.0, z + 0.5 * dt * k2.dz),
      unlocked
    );
    const k4 = derivatives(
      x + dt * k3.dx,
      v + dt * k3.dv,
      Math.min(1.0, z + dt * k3.dz),
      unlocked
    );

    x += (dt / 6.0) * (k1.dx + 2.0 * k2.dx + 2.0 * k3.dx + k4.dx);
    v += (dt / 6.0) * (k1.dv + 2.0 * k2.dv + 2.0 * k3.dv + k4.dv);
    z = Math.min(1.0, z + (dt / 6.0) * (k1.dz + 2.0 * k2.dz + 2.0 * k3.dz + k4.dz));
    t += dt;
  }

  const span = x - prev.x;
  const alpha = span > 0 ? Math.max(0.0, Math.min(1.0, (travelM - prev.x) / span)) : 0.0;
  const muzzleVelocityMs = Math.max(0, prev.v + alpha * (v - prev.v));
  const zExit = prev.z + alpha * (z - prev.z);
  const exitTimeS = prev.t + alpha * dt;
  const { pBreech: muzzlePressurePa } = computePressures(travelM, muzzleVelocityMs, zExit);

  return {
    muzzleVelocityMs,
    peakPressureMpa: peakBreechPa / 1.0e6,
    muzzlePressureMpa: Math.max(0, muzzlePressurePa / 1.0e6),
    propellantBurnPct: zExit * 100.0,
    barrelTimeMs: exitTimeS * 1000.0,
    muzzleEnergyJ: 0.5 * mb * muzzleVelocityMs * muzzleVelocityMs,
    propellantClass: propKey
  };
}
