import { simulateInternalBallistics, getTotalPayloadGrains } from './internal-ballistics.js';
import { isArcheryWeapon, simulateBowLaunch } from './archery.js';
import { resolveEffectiveWeaponSetup } from './attachments.js';
import { getGameSettings, scaleSkillValue } from './settings.js';
import { evaluateDirectedEnergyPropagation } from './scifi.js';

const G1_TABLE = [
  [0.0, 0.2629], [0.5, 0.2558], [0.7, 0.2487], [0.8, 0.2497],
  [0.85, 0.2564], [0.9, 0.2810], [0.925, 0.3052], [0.95, 0.3383],
  [0.975, 0.3812], [1.0, 0.4310], [1.025, 0.4783], [1.05, 0.5112],
  [1.1, 0.5484], [1.2, 0.5855], [1.3, 0.6012], [1.4, 0.6036],
  [1.5, 0.5985], [1.6, 0.5891], [1.8, 0.5637], [2.0, 0.5356],
  [2.2, 0.5082], [2.5, 0.4728], [3.0, 0.4271], [4.0, 0.3698],
  [5.0, 0.3380]
];

const G7_TABLE = [
  [0.0, 0.1198], [0.5, 0.1197], [0.7, 0.1196], [0.8, 0.1194],
  [0.85, 0.1193], [0.9, 0.1202], [0.925, 0.1251], [0.95, 0.1381],
  [0.975, 0.1654], [1.0, 0.2144], [1.025, 0.2738], [1.05, 0.3146],
  [1.1, 0.3511], [1.2, 0.3712], [1.3, 0.3736], [1.4, 0.3688],
  [1.5, 0.3601], [1.6, 0.3497], [1.8, 0.3282], [2.0, 0.3075],
  [2.2, 0.2886], [2.5, 0.2641], [3.0, 0.2335], [4.0, 0.1965],
  [5.0, 0.1753]
];

const SPHERE_TABLE = [
  [0.0, 0.470], [0.5, 0.480], [0.7, 0.520], [0.85, 0.610],
  [0.95, 0.740], [1.0, 0.840], [1.1, 0.940], [1.2, 0.980],
  [1.4, 1.010], [1.6, 0.990], [2.0, 0.950], [3.0, 0.910],
  [4.0, 0.890], [5.0, 0.880]
];

// Effective Cd referenced to arrow/bolt shaft cross-section (skin friction + fletching drag)
const ARROW_TABLE = [
  [0.0, 2.10], [0.25, 2.15], [0.5, 2.25], [0.8, 2.40],
  [1.0, 2.85], [1.5, 3.10]
];

const ZERO_DRAG_TABLE = [
  [0.0, 0.0], [5.0, 0.0]
];

export const CHOKE_PRESETS = {
  none: { label: 'None / Open Bore', sigmaMoa: 34.0 },
  cylinder: { label: 'Cylinder (Open)', sigmaMoa: 34.0 },
  improved_cylinder: { label: 'Improved Cylinder', sigmaMoa: 26.0 },
  modified: { label: 'Modified', sigmaMoa: 20.0 },
  full: { label: 'Full Choke', sigmaMoa: 14.0 }
};

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const MOA_TO_RAD = Math.PI / (180 * 60);
const GRAVITY = 9.80665;
const EARTH_OMEGA = 7.2921159e-5;
const AIR_DENSITY_ICAO = 1.225;
const LB_IN2_TO_KG_M2 = 703.06958;

function interpolateTable(table, mach) {
  if (mach <= table.at(0).at(0)) return table.at(0).at(1);
  const last = table.at(-1);
  if (mach >= last.at(0)) return last.at(1);

  for (let i = 0; i < table.length - 1; i++) {
    const row0 = table.at(i);
    const row1 = table.at(i + 1);
    const m0 = row0.at(0);
    const cd0 = row0.at(1);
    const m1 = row1.at(0);
    const cd1 = row1.at(1);
    if (mach >= m0 && mach <= m1) {
      const t = (mach - m0) / (m1 - m0);
      return cd0 + t * (cd1 - cd0);
    }
  }
  return last.at(1);
}

export function computeAtmosphere(tempC, pressureHpa, humidityPct) {
  const tempK = tempC + 273.15;
  const pHpa = Math.max(0, Number.isFinite(Number(pressureHpa)) ? Number(pressureHpa) : 1013.25);
  const pressurePa = pHpa * 100;
  if (pressurePa <= 50) {
    // Hard Vacuum or near-vacuum upper atmosphere: zero air density & zero aerodynamic drag
    return {
      rho: 0,
      speedOfSound: 331.3 * Math.sqrt(Math.max(100, tempK) / 273.15)
    };
  }

  const satVaporPa = 610.78 * Math.exp((17.27 * tempC) / (tempC + 237.3));
  const vaporPa = Math.min(pressurePa, (humidityPct / 100) * satVaporPa);
  const dryPa = Math.max(0, pressurePa - vaporPa);

  const R_DRY = 287.058;
  const R_VAPOR = 461.495;
  const rho = dryPa / (R_DRY * tempK) + vaporPa / (R_VAPOR * tempK);
  const speedOfSound = 331.3 * Math.sqrt(tempK / 273.15) * (1 + 0.0016 * (vaporPa / pressurePa));

  return { rho, speedOfSound };
}

function computeSpinDriftMeters(ammo, weapon, muzzleVelMs, timeOfFlight) {
  if (isArcheryWeapon(weapon) || !weapon || !Number.isFinite(weapon.barrelTwistInches) || weapon.barrelTwistInches <= 0) {
    return 0;
  }
  if (ammo && (ammo.dragModel === 'SPHERE' || ammo.dragModel === 'ARROW')) {
    return 0;
  }
  const dInches = ammo.diameterMm / 25.4;
  const lCalibers = ammo.lengthMm / ammo.diameterMm;
  const twistCalibers = weapon.barrelTwistInches / dInches;

  const num = 30 * ammo.massGrains;
  const den = Math.pow(twistCalibers, 2) * Math.pow(dInches, 3) * lCalibers * (1 + Math.pow(lCalibers, 2));
  const velFactor = Math.pow((muzzleVelMs * 3.28084) / 2800, 1 / 3);
  const sg = Math.max(1.0, (num / den) * velFactor);

  const driftInches = 1.25 * (sg + 1.2) * Math.pow(timeOfFlight, 1.83);
  const sign = weapon.twistDirection === 'left' ? -1 : 1;
  return sign * driftInches * 0.0254;
}

function sampleStandardNormal(rng) {
  let u1 = 0;
  while (u1 <= 1e-12) u1 = rng();
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function sampleWeaponDispersionMoa(accuracyMoa, rng) {
  const maxRadius = Math.max(0, Number.isFinite(accuracyMoa) ? accuracyMoa : 2.0) * 0.5;
  if (maxRadius <= 0) return { xMoa: 0, yMoa: 0, radialMoa: 0, maxRadiusMoa: 0 };

  // Rejection-sampled 2D Gaussian bounded strictly within accuracyMoa/2 radius
  const sigma = maxRadius * 0.5;
  for (let i = 0; i < 16; i++) {
    const x = sampleStandardNormal(rng) * sigma;
    const y = sampleStandardNormal(rng) * sigma;
    const r = Math.hypot(x, y);
    if (r <= maxRadius) {
      return { xMoa: x, yMoa: y, radialMoa: r, maxRadiusMoa: maxRadius };
    }
  }
  const angle = rng() * 2 * Math.PI;
  const r = maxRadius * Math.sqrt(rng()) * 0.85;
  return {
    xMoa: r * Math.cos(angle),
    yMoa: r * Math.sin(angle),
    radialMoa: r,
    maxRadiusMoa: maxRadius
  };
}

function computeShooterDispersionParams(shooter, aimTimeSec, visibility = null, motion = null, weapon = null, shotOpts = null) {
  const gs = getGameSettings();
  const dispScale = Number.isFinite(gs?.aimDispersionScale) ? gs.aimDispersionScale : 1.0;
  const archeryMode = isArcheryWeapon(weapon);
  const rawSkill = shooter
    ? (archeryMode && Number.isFinite(shooter.archerySkill)
        ? shooter.archerySkill
        : (Number.isFinite(shooter.skill) ? shooter.skill : 5))
    : 5;
  const skill = shooter?._medCaps ? Math.min(10, Math.max(1, rawSkill)) : scaleSkillValue(rawSkill, gs);
  const s = (skill - 1) / 9;
  const rawAgi = shooter && Number.isFinite(shooter.agility) ? shooter.agility : 5;
  const agi = Math.min(10, Math.max(1, rawAgi));

  const posture = shooter && shooter.posture ? shooter.posture : 'Standing';
  const postureMult = posture === 'Prone' ? 1.0 : posture === 'Crouched' ? 1.8 : 3.0;

  const visContrast = visibility && Number.isFinite(visibility.contrast)
    ? Math.min(1, Math.max(0, visibility.contrast))
    : 1.0;
  const visImpair = 1 - visContrast;
  const visSwayMult = visibility && Number.isFinite(visibility.swayMult)
    ? visibility.swayMult
    : (1 + 0.65 * visImpair);

  const shooterMotion = motion?.shooterMotion || null;
  const shooterSpeedMs = shooterMotion && shooterMotion.active && Number.isFinite(shooterMotion.speedMs)
    ? Math.max(0, shooterMotion.speedMs)
    : 0;
  const isVehicleShooter = Boolean(shooterMotion?.isVehicle);
  const setup = !archeryMode && weapon
    ? resolveEffectiveWeaponSetup(weapon, shooter, {
        speedMs: isVehicleShooter ? 0 : shooterSpeedMs,
        bipodDeployed: shotOpts?.bipodDeployed,
        rangeM: shotOpts?.rangeM ?? motion?.rangeM
      })
    : null;

  // Heart rate & breathing wobble (1-sigma MOA), mitigated by skill and stable posture; moving caps aim settling
  const baseProneSway = 0.35 + 2.15 * Math.pow(1 - s, 1.5);
  const rawAimTime = Math.max(0, Number.isFinite(aimTimeSec) ? aimTimeSec : 1.2);
  const safeAimTime = shooterSpeedMs > 0.15
    ? (isVehicleShooter
        ? (shooterMotion.stabilizer === '2axis' ? rawAimTime : Math.min(rawAimTime, shooterSpeedMs > 10 ? 0.35 : 0.65))
        : Math.min(rawAimTime, shooterSpeedMs > 3.5 ? 0.25 : shooterSpeedMs > 1.8 ? 0.55 : 0.90))
    : rawAimTime;
  const baseThreshold = posture === 'Prone' ? 10.0 : posture === 'Crouched' ? 6.0 : 4.0;
  const fatigueThreshold = baseThreshold * (setup?.fatigueThresholdMult ?? 1.0);
  const fatigueRate = posture === 'Prone' ? 0.03 : 0.08;
  const fatigueMult =
    safeAimTime > fatigueThreshold
      ? Math.min(2.5, 1 + fatigueRate * (safeAimTime - fatigueThreshold))
      : 1.0;
  const medCaps = shooter && shooter._medCaps ? shooter._medCaps : null;
  const medSwayMult = medCaps && Number.isFinite(medCaps.extraSwayMult) ? medCaps.extraSwayMult : 1.0;
  const swaySigmaMoa = baseProneSway * postureMult * fatigueMult * medSwayMult * visSwayMult * (setup?.swayMult ?? 1.0) * dispScale;

  // Grip, trigger control, and recoil anticipation/overcompensation
  const handlingSigmaMoa =
    (0.15 + 3.0 * Math.pow(1 - s, 1.8)) *
    (medCaps && medSwayMult > 1 ? 1 + (medSwayMult - 1) * 0.55 : 1.0) *
    (setup?.handlingMult ?? 1.0) *
    dispScale;

  // Sight-picture acquisition settling curve over aim time
  const snapSigmaMoa = 6.0 + 24.0 * Math.pow(1 - s, 1.4);
  const tauSec = (0.25 + 0.55 * (1 - s)) * (setup?.tauMult ?? 1.0);
  const aimAcquireSigmaMoa = snapSigmaMoa * Math.exp(-safeAimTime / tauSec);

  // Optical / smoke obscuration pointing uncertainty (MOA)
  let visSigmaMoa = 0;
  if (visibility && Number.isFinite(visibility.visSigmaMoa)) {
    visSigmaMoa = Math.max(0, visibility.visSigmaMoa) * (setup?.visSigmaMult ?? 1.0);
  } else if (visImpair > 0.005) {
    const hazeSigma = 4.0 * Math.pow(visImpair, 1.6);
    const silSigma = visImpair > 0.55 ? 28.0 * Math.pow((visImpair - 0.55) / 0.45, 1.7) : 0;
    const blindSigma = visImpair > 0.90 ? 68.0 * Math.pow((visImpair - 0.90) / 0.10, 1.6) : 0;
    visSigmaMoa = Math.round((hazeSigma + silSigma + blindSigma) * (setup?.visSigmaMult ?? 1.0) * 100) / 100;
  }

  // Moving-shooter instability: on-foot stride/bob OR moving-vehicle suspension/cornering/drift vibration (MOA)
  let moveSigmaMoa = 0;
  if (isVehicleShooter) {
    const fcsPenaltyMoa = Math.max(0, Number(shooterMotion.opticsPenaltyMoa) || 0);
    if (shooterSpeedMs > 0.4 || shooterMotion.isDrifting || (Number(shooterMotion.latAccelG) || 0) > 0.12) {
      const surfRoughness = {
        dry_asphalt: 1.0,
        wet_asphalt: 1.15,
        ice_snow: 1.45,
        gravel: 1.85,
        dirt_mud: 2.30,
        offroad_rough: 2.85
      }[shooterMotion.surfaceKey] || 1.0;
      const latG = Math.max(0, Number(shooterMotion.latAccelG) || 0);
      const blownMult = 1 + (Number(shooterMotion.blownTires) || 0) * 0.45;
      const driftAdd = shooterMotion.isDrifting ? 18.0 : 0;
      const rawVehSway = (1.5 + 0.14 * shooterSpeedMs + latG * 16.0 + driftAdd) * surfRoughness * blownMult;
      const stabilizerMult = shooterMotion.stabilizer === '2axis' ? 0.14 : (shooterMotion.mounted ? 0.68 : 1.0);
      const shooterControl = (1.18 - 0.045 * skill) * (1.10 - 0.025 * agi);
      moveSigmaMoa = Math.round((rawVehSway * stabilizerMult * shooterControl + fcsPenaltyMoa) * dispScale * 100) / 100;
    } else if (fcsPenaltyMoa > 0) {
      moveSigmaMoa = Math.round(fcsPenaltyMoa * dispScale * 100) / 100;
    }
  } else if (shooterSpeedMs > 0.15) {
    const agiControl = 1.15 - 0.03 * agi;
    const skillMoveControl = 1.25 - 0.055 * skill;
    const postureMovePen = posture === 'Prone' ? 1.45 : posture === 'Crouched' ? 1.12 : 1.0;
    const paceBase = shooterSpeedMs <= 1.8
      ? 8.0 * (shooterSpeedMs / 1.45)
      : shooterSpeedMs <= 3.6
        ? 14.0 + (shooterSpeedMs - 1.8) * 11.0
        : 34.0 + (shooterSpeedMs - 3.6) * 20.0;
    moveSigmaMoa = Math.round(paceBase * agiControl * skillMoveControl * postureMovePen * (setup?.moveSigmaMult ?? 1.0) * dispScale * 100) / 100;
  }

  // Moving-target tracking & shooter lead uncertainty over bullet time-of-flight (MOA)
  // When firing from a moving vehicle, use target velocity RELATIVE to shooter velocity for angular pan rate!
  const targetMotion = motion?.targetMotion || null;
  const targetSpeedMs = targetMotion && targetMotion.active && Number.isFinite(targetMotion.speedMs)
    ? Math.max(0, targetMotion.speedMs)
    : 0;
  let targetCrossSpeedMs = 0;
  let targetLeadSigmaMoa = 0;
  const hasShooterVehVel = isVehicleShooter && shooterMotion.active && (Number.isFinite(shooterMotion.vx) || Number.isFinite(shooterMotion.vy));
  if (targetSpeedMs > 0.15 || hasShooterVehVel) {
    const azRad = (Number(motion?.azimuthDeg) || 0) * DEG_TO_RAD;
    const lox = Math.sin(azRad);
    const loy = Math.cos(azRad);
    const rx = loy;
    const ry = -lox;
    const tvx = targetSpeedMs > 0.15 ? (Number(targetMotion?.vx) || 0) : 0;
    const tvy = targetSpeedMs > 0.15 ? (Number(targetMotion?.vy) || 0) : 0;
    const svx = hasShooterVehVel ? (Number(shooterMotion.vx) || 0) : 0;
    const svy = hasShooterVehVel ? (Number(shooterMotion.vy) || 0) : 0;
    const rvx = tvx - svx;
    const rvy = tvy - svy;
    targetCrossSpeedMs = Math.round(Math.abs(rvx * rx + rvy * ry) * 100) / 100;
    const targetRadialSpeedMs = Math.abs(rvx * lox + rvy * loy);
    const shooterCrossSpeedMs = Math.abs(svx * rx + svy * ry);
    const rangeM = Math.max(2, Number(motion?.rangeM) || 25);
    const tofSec = Math.max(0.01, Number(motion?.nominalTofSec) || rangeM / 750);

    const omegaDegPerSec = (targetCrossSpeedMs / rangeM) * RAD_TO_DEG;
    const panMoa = omegaDegPerSec * 60 * 0.14 * (setup?.panMult ?? 1.0);
    // Muzzle inherits shooter cross-velocity laterally during TOF; add tracking + lateral deflection uncertainty
    const leadErrM = targetCrossSpeedMs * tofSec * 0.22 + targetRadialSpeedMs * tofSec * 0.06 + shooterCrossSpeedMs * tofSec * 0.28;
    const leadErrMoa = (leadErrM / rangeM) * 3437.74677;
    const skillLeadMult = 1.25 - 0.055 * skill;
    const agiLeadMult = 1.12 - 0.024 * agi;
    targetLeadSigmaMoa = Math.round(Math.hypot(panMoa, leadErrMoa) * skillLeadMult * agiLeadMult * dispScale * 100) / 100;
  }

  const totalSigmaMoa = Math.hypot(
    swaySigmaMoa,
    handlingSigmaMoa,
    aimAcquireSigmaMoa,
    visSigmaMoa,
    moveSigmaMoa,
    targetLeadSigmaMoa
  );

  return {
    skill,
    agility: agi,
    aimTimeSec: safeAimTime,
    swaySigmaMoa,
    handlingSigmaMoa,
    aimAcquireSigmaMoa,
    visSigmaMoa,
    moveSigmaMoa,
    targetLeadSigmaMoa,
    shooterSpeedMs: Math.round(shooterSpeedMs * 100) / 100,
    targetSpeedMs: Math.round(targetSpeedMs * 100) / 100,
    targetCrossSpeedMs,
    visContrastPct: Math.round(visContrast * 100),
    effectiveVisibilityM: visibility?.effectiveVisibilityM ?? null,
    visLabel: visibility?.label || null,
    opticShortLabel: visibility?.opticShortLabel || null,
    ambientLightLabel: visibility?.ambientLightLabel || null,
    irBlockedHit: Boolean(visibility?.irBlockedHit),
    totalSigmaMoa
  };
}

function angleRadToClockLabel(thetaRad) {
  const deg = (((thetaRad * 180) / Math.PI) % 360 + 360) % 360;
  const totalHalfHours = Math.round(deg / 15) % 24;
  const hour = Math.floor(totalHalfHours / 2) || 12;
  const mins = (totalHalfHours % 2) * 30;
  return hour + ':' + String(mins).padStart(2, '0');
}

function sampleShooterDispersionMoa(shooter, shot, rng, weapon = null) {
  const aimTimeSec = shot && Number.isFinite(shot.aimTimeSec) ? shot.aimTimeSec : 1.2;
  const params = computeShooterDispersionParams(shooter, aimTimeSec, shot?.visibility || null, shot?.motion || null, weapon, shot);
  const extraSigma = shot && Number.isFinite(shot.extraSigmaMoa) ? Math.max(0, shot.extraSigmaMoa) : 0;
  const bowSway = shot && Number.isFinite(shot.extraBowSwayMoa) ? Math.max(0, shot.extraBowSwayMoa) : 0;
  const effectiveSigmaMoa = Math.hypot(params.totalSigmaMoa, extraSigma, bowSway);

  const hasCustomRoll = shot && Number.isFinite(shot.d100Roll);
  const d100Roll = hasCustomRoll
    ? Math.min(100, Math.max(1, Math.round(shot.d100Roll)))
    : Math.floor(rng() * 100) + 1;

  // Low roll is better (1 = near center, 100 = outer edge of Rayleigh distribution)
  const percentile = (d100Roll - 0.5) / 100;
  const radialMoa = effectiveSigmaMoa * Math.sqrt(-2 * Math.log(1 - percentile));

  const hasClockHour = shot && Number.isFinite(shot.clockHour);
  const thetaRad = hasClockHour
    ? ((shot.clockHour % 12) * 30 * Math.PI) / 180
    : rng() * 2 * Math.PI;

  const xMoa = radialMoa * Math.sin(thetaRad);
  const yMoa = radialMoa * Math.cos(thetaRad);

  return Object.assign(params, {
    totalSigmaMoa: effectiveSigmaMoa,
    d100Roll,
    isAutoRoll: !hasCustomRoll,
    clockLabel: angleRadToClockLabel(thetaRad),
    isAutoClock: !hasClockHour,
    xMoa,
    yMoa,
    radialMoa
  });
}

function integrateTrajectory(opts) {
  let x = 0;
  let y = -opts.sightHeightM + (opts.startYOffsetM || 0);
  let z = opts.startZOffsetM || 0;

  const totalPitch = opts.boreAngleRad + opts.elevationRad + (opts.pitchDispersionRad || 0);
  const yawDisp = opts.yawDispersionRad || 0;
  const horizSpeed = opts.muzzleVel * Math.cos(totalPitch);
  let vx = horizSpeed * Math.cos(yawDisp);
  let vy = opts.muzzleVel * Math.sin(totalPitch);
  let vz = horizSpeed * Math.sin(yawDisp);

  const cosLat = Math.cos(opts.latitudeRad);
  const sinLat = Math.sin(opts.latitudeRad);
  const cosAz = Math.cos(opts.azimuthRad);
  const sinAz = Math.sin(opts.azimuthRad);

  const omegaX = opts.disableCoriolis ? 0 : EARTH_OMEGA * cosLat * cosAz;
  const omegaY = opts.disableCoriolis ? 0 : EARTH_OMEGA * sinLat;
  const omegaZ = opts.disableCoriolis ? 0 : -EARTH_OMEGA * cosLat * sinAz;

  const dt = 0.001;
  let t = 0;
  const maxTime = 15.0;
  const kDrag = opts.rho / (2 * opts.bcMetric);
  const effGravity = Number.isFinite(opts.gravityMs2) ? opts.gravityMs2 : GRAVITY;

  function derivatives(px, py, pz, vvx, vvy, vvz) {
    const vRelX = vvx - opts.windDownrange;
    const vRelY = vvy;
    const vRelZ = vvz - opts.windCross;
    const vRelMag = Math.hypot(vRelX, vRelY, vRelZ);

    const mach = vRelMag / opts.speedOfSound;
    const cd = interpolateTable(opts.dragTable, mach);
    const dragFactor = kDrag * cd * vRelMag;

    const corX = -2 * (omegaY * vvz - omegaZ * vvy);
    const corY = -2 * (omegaZ * vvx - omegaX * vvz);
    const corZ = -2 * (omegaX * vvy - omegaY * vvx);

    const ax = opts.sustainedThrust ? 0 : (-dragFactor * vRelX + corX);
    const ay = opts.sustainedThrust ? 0 : (-dragFactor * vRelY - effGravity + corY);
    const az = opts.sustainedThrust ? 0 : (-dragFactor * vRelZ + corZ);

    return { dx: vvx, dy: vvy, dz: vvz, dvx: ax, dvy: ay, dvz: az };
  }

  let prevState = { t: t, x: x, y: y, z: z, vx: vx, vy: vy, vz: vz };

  while (x < opts.targetRangeM && t < maxTime && vx > 1) {
    prevState = { t: t, x: x, y: y, z: z, vx: vx, vy: vy, vz: vz };

    const k1 = derivatives(x, y, z, vx, vy, vz);
    const k2 = derivatives(
      x + 0.5 * dt * k1.dx, y + 0.5 * dt * k1.dy, z + 0.5 * dt * k1.dz,
      vx + 0.5 * dt * k1.dvx, vy + 0.5 * dt * k1.dvy, vz + 0.5 * dt * k1.dvz
    );
    const k3 = derivatives(
      x + 0.5 * dt * k2.dx, y + 0.5 * dt * k2.dy, z + 0.5 * dt * k2.dz,
      vx + 0.5 * dt * k2.dvx, vy + 0.5 * dt * k2.dvy, vz + 0.5 * dt * k2.dvz
    );
    const k4 = derivatives(
      x + dt * k3.dx, y + dt * k3.dy, z + dt * k3.dz,
      vx + dt * k3.dvx, vy + dt * k3.dvy, vz + dt * k3.dvz
    );

    x += (dt / 6) * (k1.dx + 2 * k2.dx + 2 * k3.dx + k4.dx);
    y += (dt / 6) * (k1.dy + 2 * k2.dy + 2 * k3.dy + k4.dy);
    z += (dt / 6) * (k1.dz + 2 * k2.dz + 2 * k3.dz + k4.dz);
    vx += (dt / 6) * (k1.dvx + 2 * k2.dvx + 2 * k3.dvx + k4.dvx);
    vy += (dt / 6) * (k1.dvy + 2 * k2.dvy + 2 * k3.dvy + k4.dvy);
    vz += (dt / 6) * (k1.dvz + 2 * k2.dvz + 2 * k3.dvz + k4.dvz);
    t += dt;
  }

  const span = x - prevState.x;
  const alpha = span > 0 ? (opts.targetRangeM - prevState.x) / span : 0;

  return {
    t: prevState.t + alpha * (t - prevState.t),
    x: opts.targetRangeM,
    y: prevState.y + alpha * (y - prevState.y),
    z: prevState.z + alpha * (z - prevState.z),
    vx: prevState.vx + alpha * (vx - prevState.vx),
    vy: prevState.vy + alpha * (vy - prevState.vy),
    vz: prevState.vz + alpha * (vz - prevState.vz)
  };
}

function solveZeroAngle(params, zeroRangeM) {
  let low = -0.05;
  let high = 0.72;

  for (let i = 0; i < 28; i++) {
    const mid = 0.5 * (low + high);
    const res = integrateTrajectory(Object.assign({}, params, {
      boreAngleRad: mid,
      elevationRad: 0,
      windDownrange: 0,
      windCross: 0,
      targetRangeM: zeroRangeM
    }));
    if (res.y < 0) low = mid;
    else high = mid;
  }
  return 0.5 * (low + high);
}

function resolveExternalAerodynamics(ammo) {
  const massKg = Number.isFinite(ammo?.massKg) && ammo.massKg > 0
    ? ammo.massKg
    : (Number(ammo?.massGrains) || 175) * 0.00006479891;
  const dragModel = ammo?.dragModel || 'G1';
  if (ammo?.sustainedThrust) {
    return { massKg, bcMetric: 5000, dragTable: ZERO_DRAG_TABLE, sustainedThrust: true };
  }
  if (dragModel === 'SPHERE') {
    const rM = (Number(ammo?.diameterMm) || 8.38) * 0.0005;
    const areaM2 = Math.max(1e-8, Math.PI * rM * rM);
    return { massKg, bcMetric: massKg / areaM2, dragTable: SPHERE_TABLE, sustainedThrust: false };
  }
  if (dragModel === 'ARROW') {
    const rM = (Number(ammo?.diameterMm) || 8.5) * 0.0005;
    const areaM2 = Math.max(1e-8, Math.PI * rM * rM);
    const aeroScale = Number.isFinite(ammo?.ballisticCoefficient) && ammo.ballisticCoefficient > 0
      ? Math.min(2.5, Math.max(0.35, ammo.ballisticCoefficient))
      : 1.0;
    return { massKg, bcMetric: (massKg / areaM2) * aeroScale, dragTable: ARROW_TABLE, sustainedThrust: false };
  }
  const bcMetric = (Number(ammo?.ballisticCoefficient) || 0.35) * LB_IN2_TO_KG_M2;
  const dragTable = dragModel === 'G7' ? G7_TABLE : G1_TABLE;
  return { massKg, bcMetric, dragTable, sustainedThrust: false };
}

function prepareExternalShotContext({ shooter, weapon, ammo, geometry: rawGeom, environment: rawEnv }) {
  const geometry = Object.assign({ rangeM: 100, elevationDeg: 0, azimuthDeg: 0, latitudeDeg: 35 }, rawGeom || {});
  const environment = Object.assign(
    { tempC: 15, pressureHpa: 1013.25, humidityPct: 50, windSpeedMs: 0, windDirDeg: 0, gravityG: 1.0 },
    rawEnv || {}
  );
  const archeryMode = isArcheryWeapon(weapon);
  const fixedMv = Number(ammo?.fixedMuzzleVelMs) || 0;
  const setup = !archeryMode && weapon
    ? resolveEffectiveWeaponSetup(weapon, shooter, { rangeM: geometry?.rangeM })
    : null;
  const effWeapon = setup
    ? Object.assign({}, weapon, {
        freeboreBoostMm: setup.freeboreBoostMm,
        sightHeightMm: setup.effectiveSightHeightMm,
        massKg: setup.effectiveMassKg
      })
    : weapon;
  const buildFixedInternal = (tempC) => {
    const mv = ammo?.sustainedThrust
      ? fixedMv
      : fixedMv * (1 + 0.0004 * ((Number.isFinite(tempC) ? tempC : 15) - 15));
    const mKg = Number(ammo?.massKg) || ((Number(ammo?.massGrains) || 175) * 0.00006479891);
    return {
      muzzleVelocityMs: mv,
      muzzleEnergyJ: 0.5 * mKg * mv * mv,
      peakPressurePsi: 0,
      peakPressureMpa: 0,
      barrelTransitTimeMs: 0,
      burnEfficiencyPct: 100
    };
  };
  const actualInternal = fixedMv > 0
    ? buildFixedInternal(environment.tempC)
    : archeryMode
      ? simulateBowLaunch({ shooter, weapon, ammo, tempC: environment.tempC })
      : simulateInternalBallistics({ weapon: effWeapon, ammo, tempC: environment.tempC });
  const zeroInternal = fixedMv > 0
    ? buildFixedInternal(15.0)
    : Math.abs((environment.tempC ?? 15) - 15) < 0.05
      ? actualInternal
      : (archeryMode
          ? simulateBowLaunch({ shooter, weapon, ammo, tempC: 15.0 })
          : simulateInternalBallistics({ weapon: effWeapon, ammo, tempC: 15.0 }));

  const muzzleVel = actualInternal.muzzleVelocityMs;
  const zeroMuzzleVel = zeroInternal.muzzleVelocityMs;
  const { massKg, bcMetric, dragTable, sustainedThrust } = resolveExternalAerodynamics(ammo);
  const sightHeightM = ((setup ? setup.effectiveSightHeightMm : weapon.sightHeightMm) || 45) / 1000;

  const atm = computeAtmosphere(
    environment.tempC,
    environment.pressureHpa,
    environment.humidityPct
  );

  const relWindRad = (environment.windDirDeg - geometry.azimuthDeg) * DEG_TO_RAD;
  const windDownrange = -environment.windSpeedMs * Math.cos(relWindRad);
  const windCross = -environment.windSpeedMs * Math.sin(relWindRad);

  const elevationRad = geometry.elevationDeg * DEG_TO_RAD;
  const azimuthRad = geometry.azimuthDeg * DEG_TO_RAD;
  const latitudeRad = geometry.latitudeDeg * DEG_TO_RAD;
  const gravityG = Number.isFinite(Number(environment?.gravityG))
    ? Math.min(5.0, Math.max(0.05, Number(environment.gravityG)))
    : 1.0;

  const baseParams = {
    muzzleVel,
    sightHeightM,
    bcMetric,
    dragTable,
    sustainedThrust,
    disableCoriolis: Boolean(sustainedThrust),
    rho: atm.rho,
    speedOfSound: atm.speedOfSound,
    gravityMs2: GRAVITY * gravityG,
    latitudeRad,
    azimuthRad
  };

  const zeroAngleRad = solveZeroAngle(
    Object.assign({}, baseParams, { muzzleVel: zeroMuzzleVel, rho: AIR_DENSITY_ICAO, speedOfSound: 340.3, gravityMs2: GRAVITY }),
    (shooter && shooter.zeroRangeM) || 50
  );

  const noWindImpact = integrateTrajectory(Object.assign({}, baseParams, {
    boreAngleRad: zeroAngleRad,
    elevationRad,
    pitchDispersionRad: 0,
    yawDispersionRad: 0,
    windDownrange: 0,
    windCross: 0,
    targetRangeM: geometry.rangeM
  }));

  const nominalZeroedImpact = integrateTrajectory(Object.assign({}, baseParams, {
    boreAngleRad: zeroAngleRad,
    elevationRad,
    pitchDispersionRad: 0,
    yawDispersionRad: 0,
    windDownrange,
    windCross,
    targetRangeM: geometry.rangeM
  }));

  const windageDriftCm = (nominalZeroedImpact.z - noWindImpact.z) * 100;
  const losHeightM = geometry.rangeM * Math.tan(elevationRad);

  return {
    actualInternal,
    muzzleVel,
    massKg,
    atm,
    windDownrange,
    windCross,
    elevationRad,
    azimuthRad,
    latitudeRad,
    baseParams,
    zeroAngleRad,
    noWindImpact,
    nominalZeroedImpact,
    windageDriftCm,
    losHeightM
  };
}

function simulateExternalFromContext(ctx, { weapon, ammo, geometry, shot, rng = Math.random }) {
  const weaponDisp = shot && shot.sharedWeaponDisp ? shot.sharedWeaponDisp : sampleWeaponDispersionMoa(weapon.accuracyMoa, rng);
  const bowSwayShot = ctx.actualInternal?.overbowedSwayMoa > 0 && !(shot && shot.extraBowSwayMoa > 0)
    ? Object.assign({}, shot, { extraBowSwayMoa: ctx.actualInternal.overbowedSwayMoa })
    : shot;
  const shooterDisp = shot && shot.sharedShooterDisp ? shot.sharedShooterDisp : sampleShooterDispersionMoa(shot?.shooter, bowSwayShot, rng, weapon);

  const recoilYawMoa =
    shot && shot.recoilOffsetMoa && Number.isFinite(shot.recoilOffsetMoa.yawMoa)
      ? shot.recoilOffsetMoa.yawMoa
      : 0;
  const recoilPitchMoa =
    shot && shot.recoilOffsetMoa && Number.isFinite(shot.recoilOffsetMoa.pitchMoa)
      ? shot.recoilOffsetMoa.pitchMoa
      : 0;
  const patternYawMoa =
    shot && shot.patternOffsetMoa && Number.isFinite(shot.patternOffsetMoa.xMoa)
      ? shot.patternOffsetMoa.xMoa
      : 0;
  const patternPitchMoa =
    shot && shot.patternOffsetMoa && Number.isFinite(shot.patternOffsetMoa.yMoa)
      ? shot.patternOffsetMoa.yMoa
      : 0;
  const holdElevMoa =
    shot && shot.holdoverMoa && Number.isFinite(shot.holdoverMoa.elevMoa)
      ? shot.holdoverMoa.elevMoa
      : 0;
  const holdWindMoa =
    shot && shot.holdoverMoa && Number.isFinite(shot.holdoverMoa.windMoa)
      ? shot.holdoverMoa.windMoa
      : 0;

  const velMult = shot && Number.isFinite(shot.velMult) ? shot.velMult : 1.0;
  const pelletMuzzleVel = Math.max(10, ctx.muzzleVel * velMult);
  const startYOffsetM = shot && Number.isFinite(shot.startYOffsetM) ? shot.startYOffsetM : 0;
  const startZOffsetM = shot && Number.isFinite(shot.startZOffsetM) ? shot.startZOffsetM : 0;

  const totalDispXMoa = weaponDisp.xMoa + shooterDisp.xMoa;
  const totalDispYMoa = weaponDisp.yMoa + shooterDisp.yMoa;
  const totalDispRadialMoa = Math.hypot(totalDispXMoa, totalDispYMoa);
  const yawDispersionRad = (totalDispXMoa + recoilYawMoa + patternYawMoa + holdWindMoa) * MOA_TO_RAD;
  const pitchDispersionRad = (totalDispYMoa + recoilPitchMoa + patternPitchMoa + holdElevMoa) * MOA_TO_RAD;

  const zeroedImpact = integrateTrajectory(Object.assign({}, ctx.baseParams, {
    muzzleVel: pelletMuzzleVel,
    startYOffsetM,
    startZOffsetM,
    boreAngleRad: ctx.zeroAngleRad,
    elevationRad: ctx.elevationRad,
    pitchDispersionRad,
    yawDispersionRad,
    windDownrange: ctx.windDownrange,
    windCross: ctx.windCross,
    targetRangeM: geometry.rangeM
  }));

  const boreImpact = integrateTrajectory(Object.assign({}, ctx.baseParams, {
    muzzleVel: pelletMuzzleVel,
    startYOffsetM,
    startZOffsetM,
    boreAngleRad: 0,
    elevationRad: ctx.elevationRad,
    pitchDispersionRad,
    yawDispersionRad,
    windDownrange: ctx.windDownrange,
    windCross: ctx.windCross,
    targetRangeM: geometry.rangeM
  }));

  const airRhoScale = Math.min(1.5, Math.max(0, (ctx.atm?.rho ?? AIR_DENSITY_ICAO) / AIR_DENSITY_ICAO));
  const spinDriftM = computeSpinDriftMeters(ammo, weapon, pelletMuzzleVel, zeroedImpact.t) * airRhoScale;
  const coriolisHorizCm = ctx.noWindImpact.z * 100;
  const coriolisVertCm =
    -2 * EARTH_OMEGA * Math.cos(ctx.latitudeRad) * Math.sin(ctx.azimuthRad) * pelletMuzzleVel * zeroedImpact.t * 50;
  const spinDriftCm = spinDriftM * 100;

  const zeroedXCm = zeroedImpact.z * 100 + spinDriftCm;
  const zeroedYCm = (zeroedImpact.y - ctx.losHeightM) * 100;

  const boreXCm = boreImpact.z * 100 + spinDriftCm;
  const boreYCm = (boreImpact.y - ctx.losHeightM) * 100;

  const dispCmX = (zeroedImpact.z - ctx.nominalZeroedImpact.z) * 100;
  const dispCmY = (zeroedImpact.y - ctx.nominalZeroedImpact.y) * 100;

  const impactSpeed = Math.hypot(zeroedImpact.vx, zeroedImpact.vy, zeroedImpact.vz);
  const impactEnergyJ = 0.5 * ctx.massKg * impactSpeed * impactSpeed;
  const terminalMach = impactSpeed / ctx.atm.speedOfSound;
  const angleOfFallDeg = Math.atan2(zeroedImpact.vy, zeroedImpact.vx) * RAD_TO_DEG - geometry.elevationDeg;

  return {
    timeOfFlight: zeroedImpact.t,
    impactVelocity: impactSpeed,
    impactEnergyJ,
    terminalMach,
    angleOfFallDeg,
    verticalDropCm: boreYCm,
    windageDriftCm: ctx.windageDriftCm,
    coriolisHorizCm,
    coriolisVertCm,
    spinDriftCm,
    zeroedCoords: { xCm: zeroedXCm, yCm: zeroedYCm },
    boreCoords: { xCm: boreXCm, yCm: boreYCm },
    holdoverAppliedMoa: {
      elevMoa: Math.round(holdElevMoa * 100) / 100,
      windMoa: Math.round(holdWindMoa * 100) / 100
    },
    internal: Object.assign({}, ctx.actualInternal, { muzzleVelocityMs: pelletMuzzleVel }),
    patternOffsetMoa: { xMoa: patternYawMoa, yMoa: patternPitchMoa },
    dispersion: {
      weapon: weaponDisp,
      shooter: shooterDisp,
      totalMoa: {
        xMoa: totalDispXMoa,
        yMoa: totalDispYMoa,
        radialMoa: totalDispRadialMoa
      },
      linearCm: {
        xCm: dispCmX,
        yCm: dispCmY,
        radialCm: Math.hypot(dispCmX, dispCmY)
      }
    }
  };
}

export function solveExactBallisticHoldover({
  shooter,
  weapon,
  ammo,
  geometry,
  environment,
  sightMode = 'zeroed',
  includeSpinDrift = true,
  includeCoriolis = true
}) {
  const ctx = prepareExternalShotContext({ shooter, weapon, ammo, geometry, environment });
  const rangeM = Math.max(1, Number(geometry?.rangeM) || 100);
  const cmPerMoa = Math.max(0.01, rangeM * 100 * MOA_TO_RAD);
  const baseBore = sightMode === 'bore' ? 0 : ctx.zeroAngleRad;

  const evalOffset = (elevMoa, windMoa) => {
    const traj = integrateTrajectory(Object.assign({}, ctx.baseParams, {
      boreAngleRad: baseBore + elevMoa * MOA_TO_RAD,
      elevationRad: ctx.elevationRad,
      pitchDispersionRad: 0,
      yawDispersionRad: windMoa * MOA_TO_RAD,
      windDownrange: ctx.windDownrange,
      windCross: ctx.windCross,
      targetRangeM: rangeM,
      disableCoriolis: !includeCoriolis
    }));
    const spinCm = includeSpinDrift ? computeSpinDriftMeters(ammo, weapon, ctx.muzzleVel, traj.t) * 100 : 0;
    return {
      xCm: traj.z * 100 + spinCm,
      yCm: (traj.y - ctx.losHeightM) * 100,
      spinCm,
      t: traj.t
    };
  };

  const baseline = evalOffset(0, 0);
  let elevMoa = 0;
  let windMoa = 0;
  let cur = baseline;
  for (let iter = 0; iter < 3; iter++) {
    elevMoa -= cur.yCm / cmPerMoa;
    windMoa -= cur.xCm / cmPerMoa;
    cur = evalOffset(elevMoa, windMoa);
  }

  return {
    elevMoa,
    windMoa,
    uncompXCm: baseline.xCm,
    uncompYCm: baseline.yCm,
    windageDriftCm: ctx.windageDriftCm,
    spinDriftCm: baseline.spinCm,
    coriolisHorizCm: ctx.noWindImpact.z * 100,
    coriolisVertCm: -2 * EARTH_OMEGA * Math.cos(ctx.latitudeRad) * Math.sin(ctx.azimuthRad) * ctx.muzzleVel * baseline.t * 50,
    timeOfFlight: cur.t,
    muzzleVel: ctx.muzzleVel,
    rho: ctx.atm.rho
  };
}

export function simulateExternalBallistics({ shooter, weapon, ammo, geometry, environment, shot, rng = Math.random }) {
  const ctx = prepareExternalShotContext({ shooter, weapon, ammo, geometry, environment });
  return simulateExternalFromContext(ctx, {
    weapon,
    ammo,
    geometry,
    shot: Object.assign({}, shot, { shooter }),
    rng
  });
}

const MUZZLE_DEVICE_MODIFIERS = {
  none: { kGas: 1.55, climbMult: 1.0 },
  flash_hider: { kGas: 1.45, climbMult: 0.94 },
  brake: { kGas: 0.72, climbMult: 0.58 },
  suppressor: { kGas: 1.15, climbMult: 0.80 }
};

export function computeBurstShotCount(weapon, fireMode = 'single', customShotCount = 3, burstWindowSec = 0.5) {
  if (fireMode === 'single') return 1;
  if (fireMode === 'custom') {
    const n = Math.round(Number(customShotCount) || 1);
    return Math.min(30, Math.max(1, n));
  }
  const rpm = Math.min(2000, Math.max(30, Number(weapon && weapon.cyclicRpm) || 600));
  const dt = 60 / rpm;
  return Math.max(1, Math.floor((burstWindowSec - 1e-6) / dt) + 1);
}

/** Compute weapon recoil impulse, uncompensated angular climb per shot, and shooter recovery rate. */
export function computeRecoilDynamics({ shooter, weapon, ammo, muzzleVelMs, bipodDeployed = undefined, speedMs = 0 }) {
  if (isArcheryWeapon(weapon)) {
    const ejectaMassKg = getTotalPayloadGrains(ammo) * 0.00006479891;
    const gs = getGameSettings();
    const rawSkill = shooter && Number.isFinite(shooter.archerySkill) ? shooter.archerySkill : (shooter?.skill ?? 5);
    const skill = shooter?._medCaps ? Math.min(10, Math.max(1, rawSkill)) : scaleSkillValue(rawSkill, gs);
    const s = (skill - 1) / 9;
    return {
      impulseNs: ejectaMassKg * muzzleVelMs,
      rawPitchKickMoa: 0.25,
      recoveryRatePerSec: 4.5 + 4.0 * s,
      yawWalkMult: 1.0,
      skillFactor: s
    };
  }
  const setup = resolveEffectiveWeaponSetup(weapon, shooter, { bipodDeployed, speedMs });
  const ejectaMassKg = getTotalPayloadGrains(ammo) * 0.00006479891;
  const propMassKg = (Number.isFinite(ammo?.propellantMassGrains) ? ammo.propellantMassGrains : 40) * 0.00006479891;
  const impulseNs = (ejectaMassKg + setup.kGas * propMassKg) * muzzleVelMs;

  const weaponMassKg = setup.effectiveMassKg;
  const posture = shooter && shooter.posture ? shooter.posture : 'Standing';
  const stanceCoupling = posture === 'Prone' ? 2.1 : posture === 'Crouched' ? 1.45 : 1.0;
  const shooterMassScale = Math.min(1.25, Math.max(0.75, ((shooter && Number.isFinite(shooter.massKg) ? shooter.massKg : 78) / 78)));
  const gs = getGameSettings();
  const dispScale = Number.isFinite(gs?.aimDispersionScale) ? gs.aimDispersionScale : 1.0;
  const rawPitchKickMoa =
    setup.climbMult * (impulseNs / Math.sqrt(weaponMassKg)) * (18.0 / (stanceCoupling * shooterMassScale)) * dispScale;

  const rawSkill = shooter && Number.isFinite(shooter.skill) ? shooter.skill : 5;
  const skill = shooter?._medCaps ? Math.min(10, Math.max(1, rawSkill)) : scaleSkillValue(rawSkill, gs);
  const s = (skill - 1) / 9;
  const medRecMult = shooter && shooter._medCaps && Number.isFinite(shooter._medCaps.recoilRecoveryMult)
    ? shooter._medCaps.recoilRecoveryMult
    : 1.0;
  const recoveryRatePerSec =
    (1.6 + 6.8 * Math.pow(s, 1.1)) *
    (posture === 'Prone' ? 1.35 : posture === 'Crouched' ? 1.15 : 1.0) *
    medRecMult *
    setup.recoveryMult;

  return {
    impulseNs,
    rawPitchKickMoa,
    recoveryRatePerSec,
    yawWalkMult: setup.yawWalkMult,
    skillFactor: s
  };
}

/**
 * Simulate single-shot, 0.5s automatic burst, or N-round burst fire, including
 * multi-pellet shotgun loads where each pellet shares the trigger pull's weapon/shooter/recoil
 * center of impact and disperses into an independent Gaussian choke pattern.
 */
export function simulateBurstBallistics({
  shooter,
  weapon,
  ammo,
  geometry,
  environment,
  shot,
  visibility = null,
  motion = null,
  fireMode = 'single',
  shotCount = 1,
  burstWindowSec = 0.5,
  rng = Math.random
}) {
  const rpm = Math.min(2000, Math.max(30, Number(weapon && weapon.cyclicRpm) || 600));
  const dt = 60 / rpm;
  const totalShells = computeBurstShotCount(weapon, fireMode, shotCount, burstWindowSec);
  const energyMode = (ammo?.energyWeaponType && ammo.energyWeaponType !== 'none')
    ? ammo.energyWeaponType
    : ((weapon?.energyWeaponType && weapon.energyWeaponType !== 'none') ? weapon.energyWeaponType : 'none');

  if (energyMode !== 'none') {
    const energyProp = evaluateDirectedEnergyPropagation({
      weapon,
      ammo,
      rangeM: geometry.rangeM,
      shooter,
      environment,
      smokeClouds: visibility?.smokeClouds || []
    });
    const shots = [];
    let recoilPitchMoa = 0;
    let recoilYawMoa = 0;
    const kickPitch = energyMode === 'plasma' ? 1.8 : (energyMode === 'laser' ? 0.15 : 0.1);
    for (let i = 0; i < totalShells; i++) {
      if (i > 0) {
        recoilPitchMoa = (recoilPitchMoa + kickPitch) * Math.exp(-8 * dt);
        recoilYawMoa = (recoilYawMoa + (rng() - 0.5) * kickPitch * 0.4) * Math.exp(-8 * dt);
      }
      const wDisp = sampleWeaponDispersionMoa(weapon.accuracyMoa, rng);
      const sShot = i === 0
        ? Object.assign({}, shot, { visibility, motion })
        : { aimTimeSec: shot?.aimTimeSec ?? 1.2, d100Roll: null, clockHour: null, visibility, motion, recoilOffsetMoa: { pitchMoa: recoilPitchMoa, yawMoa: recoilYawMoa } };
      const sDisp = sampleShooterDispersionMoa(shooter, sShot, rng, weapon);
      const totX = wDisp.xMoa + sDisp.xMoa + recoilYawMoa;
      const totY = wDisp.yMoa + sDisp.yMoa + recoilPitchMoa;
      const scaleCm = (Math.max(1, geometry.rangeM) * 2.90888) / 100;
      const aimX = totX * scaleCm;
      const aimY = totY * scaleCm - (energyProp.dropM * 100);
      shots.push({
        shotIndex: i,
        shotNumber: i + 1,
        shellIndex: i,
        shellNumber: i + 1,
        pelletIndex: 0,
        pelletNumber: 1,
        shotTimeSec: Math.round(i * dt * 1000) / 1000,
        recoilOffsetMoa: { pitchMoa: recoilPitchMoa, yawMoa: recoilYawMoa },
        timeOfFlight: energyProp.flightTimeSec,
        impactVelocity: energyMode === 'plasma' ? 420 : 299792458,
        impactEnergyJ: Math.round((energyProp.pulseEnergyKj || 1) * 1000),
        verticalDropCm: Math.round(-energyProp.dropM * 1000) / 10,
        windageDriftCm: 0,
        coriolisHorizCm: 0,
        coriolisVertCm: 0,
        spinDriftCm: 0,
        terminalMach: energyMode === 'plasma' ? 1.23 : 880000,
        angleOfFallDeg: energyMode === 'plasma' ? 0.15 : 0,
        zeroedCoords: { xCm: aimX, yCm: totY * scaleCm },
        boreCoords: { xCm: aimX, yCm: aimY },
        dispersion: {
          weapon: wDisp,
          shooter: sDisp,
          totalMoa: { radialMoa: Math.hypot(totX, totY) },
          linearCm: { radialCm: Math.hypot(totX, totY) * scaleCm }
        },
        energyShot: energyProp,
        internal: { muzzleVelocityMs: energyMode === 'plasma' ? 420 : 299792458 }
      });
    }
    return {
      fireMode,
      rpm,
      shotIntervalSec: dt,
      burstDurationSec: Math.round((totalShells - 1) * dt * 1000) / 1000,
      shellCount: totalShells,
      pelletCount: 1,
      isMultiPellet: false,
      isEnergyWeapon: true,
      energyShot: energyProp,
      chokeKey: 'none',
      patternSigmaMoa: 0,
      shellPois: [],
      holdoverAppliedMoa: { elevMoa: 0, windMoa: 0 },
      visibility: visibility || shot?.visibility || null,
      recoilSummary: { peakPitchMoa: recoilPitchMoa, maxAbsYawMoa: Math.abs(recoilYawMoa), recoilMultiplier: 0.1 },
      shots
    };
  }

  const pelletCount = ammo && Number.isFinite(ammo.pelletCount) ? Math.max(1, Math.round(ammo.pelletCount)) : 1;
  const isMultiPellet = pelletCount > 1;

  const ctx = prepareExternalShotContext({ shooter, weapon, ammo, geometry, environment });
  const shotMotionCtx = motion
    ? Object.assign({}, motion, {
        rangeM: geometry.rangeM,
        azimuthDeg: geometry.azimuthDeg,
        nominalTofSec: ctx.nominalZeroedImpact.t
      })
    : null;
  const shooterSpd = motion?.shooterMotion?.active ? (Number(motion.shooterMotion.speedMs) || 0) : 0;
  const weaponSetup = !isArcheryWeapon(weapon)
    ? resolveEffectiveWeaponSetup(weapon, shooter, {
        speedMs: shooterSpd,
        bipodDeployed: shot?.bipodDeployed,
        rangeM: geometry?.rangeM
      })
    : null;
  const dynamics = computeRecoilDynamics({
    shooter,
    weapon,
    ammo,
    muzzleVelMs: ctx.muzzleVel,
    bipodDeployed: shot?.bipodDeployed,
    speedMs: shooterSpd
  });
  if (shooter?._medCaps?.cyberware?.recoilMult && shooter._medCaps.cyberware.recoilMult < 1.0) {
    dynamics.rawPitchKickMoa = Math.round(dynamics.rawPitchKickMoa * shooter._medCaps.cyberware.recoilMult * 100) / 100;
  }

  const rawChoke = (shooter && shooter.choke) || (weapon && weapon.choke);
  const chokeKey = rawChoke && CHOKE_PRESETS[rawChoke] ? rawChoke : 'cylinder';
  const baseChokeSigmaMoa = isMultiPellet ? CHOKE_PRESETS[chokeKey === 'none' ? 'cylinder' : chokeKey].sigmaMoa : 0;
  const patternMod = ammo && Number.isFinite(ammo.patternModifier) ? Math.max(0.1, ammo.patternModifier) : 1.0;
  const patternSigmaMoa = baseChokeSigmaMoa * patternMod;
  const boreRadiusM = ((ammo && ammo.boreDiameterMm > 0 ? ammo.boreDiameterMm : ammo?.diameterMm) || 18.5) * 0.0005;

  const shots = [];
  const shellPois = [];
  let recoilPitchMoa = 0;
  let recoilYawMoa = 0;
  let peakPitchMoa = 0;
  let maxAbsYawMoa = 0;

  for (let i = 0; i < totalShells; i++) {
    let extraSigmaMoa = 0;
    if (i > 0) {
      const pitchKick = dynamics.rawPitchKickMoa * (0.85 + 0.30 * rng());
      const yawWalkMult = dynamics.yawWalkMult ?? 1.0;
      const yawBias = 0.14 * (1.15 - 0.65 * dynamics.skillFactor) * yawWalkMult;
      const yawJitter = 0.28 * sampleStandardNormal(rng) * (1.15 - 0.55 * dynamics.skillFactor) * yawWalkMult;
      const yawKick = dynamics.rawPitchKickMoa * (yawBias + yawJitter);

      const pitchDecay = Math.exp(-dynamics.recoveryRatePerSec * dt);
      const yawDecay = Math.exp(-(dynamics.recoveryRatePerSec * 1.15) * dt);

      recoilPitchMoa = (recoilPitchMoa + pitchKick) * pitchDecay;
      recoilYawMoa = (recoilYawMoa + yawKick) * yawDecay;

      extraSigmaMoa = Math.min(
        18,
        dynamics.rawPitchKickMoa * (1 - pitchDecay) * 0.18 * (1.2 - 0.65 * dynamics.skillFactor)
      );
      peakPitchMoa = Math.max(peakPitchMoa, recoilPitchMoa);
      maxAbsYawMoa = Math.max(maxAbsYawMoa, Math.abs(recoilYawMoa));
    }

    const baseShotInput =
      i === 0
        ? Object.assign({}, shot, { recoilOffsetMoa: { pitchMoa: 0, yawMoa: 0 }, extraSigmaMoa: 0, visibility: visibility || shot?.visibility || null, motion: shotMotionCtx || shot?.motion || null })
        : {
            aimTimeSec: shot && Number.isFinite(shot.aimTimeSec) ? shot.aimTimeSec : 1.2,
            d100Roll: null,
            clockHour: null,
            recoilOffsetMoa: { pitchMoa: recoilPitchMoa, yawMoa: recoilYawMoa },
            extraSigmaMoa,
            visibility: visibility || shot?.visibility || null,
            motion: shotMotionCtx || shot?.motion || null,
            bipodDeployed: shot?.bipodDeployed
          };

    const sharedWeaponDisp = sampleWeaponDispersionMoa(weapon.accuracyMoa, rng);
    const shotWithBowSway = ctx.actualInternal?.overbowedSwayMoa > 0
      ? Object.assign({}, baseShotInput, { extraBowSwayMoa: ctx.actualInternal.overbowedSwayMoa })
      : baseShotInput;
    const sharedShooterDisp = sampleShooterDispersionMoa(shooter, shotWithBowSway, rng, weapon);
    const shellTimeSec = Math.round(i * dt * 1000) / 1000;

    const holdoverMoa = shot && shot.holdoverMoa
      ? {
          elevMoa: Number(shot.holdoverMoa.elevMoa) || 0,
          windMoa: Number(shot.holdoverMoa.windMoa) || 0
        }
      : { elevMoa: 0, windMoa: 0 };

    if (isMultiPellet) {
      const poiRes = simulateExternalFromContext(ctx, {
        weapon,
        ammo,
        geometry,
        shot: {
          sharedWeaponDisp,
          sharedShooterDisp,
          recoilOffsetMoa: baseShotInput.recoilOffsetMoa,
          patternOffsetMoa: { xMoa: 0, yMoa: 0 },
          holdoverMoa
        },
        rng
      });
      shellPois.push({
        shellIndex: i,
        zeroedCoords: poiRes.zeroedCoords,
        boreCoords: poiRes.boreCoords,
        patternSigmaCm: patternSigmaMoa * MOA_TO_RAD * geometry.rangeM * 100
      });
    }

    for (let p = 0; p < pelletCount; p++) {
      let patternXMoa = 0;
      let patternYMoa = 0;
      let velMult = 1.0;
      let startYOffsetM = 0;
      let startZOffsetM = 0;

      if (isMultiPellet) {
        patternXMoa = sampleStandardNormal(rng) * patternSigmaMoa;
        patternYMoa = sampleStandardNormal(rng) * patternSigmaMoa;
        velMult = Math.max(0.85, Math.min(1.12, 1.0 + 0.022 * sampleStandardNormal(rng)));
        const rFrac = Math.sqrt(rng()) * boreRadiusM * 0.85;
        const ang = rng() * 2 * Math.PI;
        startYOffsetM = rFrac * Math.sin(ang);
        startZOffsetM = rFrac * Math.cos(ang);
      }

      const res = simulateExternalFromContext(ctx, {
        weapon,
        ammo,
        geometry,
        shot: {
          sharedWeaponDisp,
          sharedShooterDisp,
          recoilOffsetMoa: baseShotInput.recoilOffsetMoa,
          patternOffsetMoa: { xMoa: patternXMoa, yMoa: patternYMoa },
          holdoverMoa,
          velMult,
          startYOffsetM,
          startZOffsetM
        },
        rng
      });

      const idx = shots.length;
      shots.push(
        Object.assign(res, {
          shotIndex: idx,
          shotNumber: idx + 1,
          shellIndex: i,
          shellNumber: i + 1,
          pelletIndex: p,
          pelletNumber: p + 1,
          shotTimeSec: shellTimeSec,
          recoilOffsetMoa: { pitchMoa: recoilPitchMoa, yawMoa: recoilYawMoa }
        })
      );
    }
  }

  return {
    fireMode,
    rpm,
    shotIntervalSec: dt,
    burstDurationSec: Math.round((totalShells - 1) * dt * 1000) / 1000,
    shellCount: totalShells,
    pelletCount,
    isMultiPellet,
    chokeKey,
    patternSigmaMoa,
    shellPois,
    weaponSetup,
    holdoverAppliedMoa: shot && shot.holdoverMoa
      ? {
          elevMoa: Math.round((Number(shot.holdoverMoa.elevMoa) || 0) * 100) / 100,
          windMoa: Math.round((Number(shot.holdoverMoa.windMoa) || 0) * 100) / 100
        }
      : { elevMoa: 0, windMoa: 0 },
    visibility: visibility || shot?.visibility || null,
    recoilSummary: Object.assign({}, dynamics, {
      peakPitchMoa,
      maxAbsYawMoa
    }),
    shots
  };
}
