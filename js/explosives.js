import { COVER_HEIGHT_TIERS, BODY_ARMOR_PRESETS, hitZoneMatchesArmorCover } from './terminal.js';
import { isObstacleBlockingAtT, getEffectiveObstacleParams } from './cover-damage.js';
import { evaluateBurnTerminal } from './burns.js';
import { getCombatantPostureBoundsFromSpecies, getSpeciesSpec, getSpeciesLimbs, getLimbLabel, isArmLimbKey } from './species.js';
import { resolveCombatantLauncherSetup } from './attachments.js';

const GRAVITY = 9.80665;
const AIR_DENSITY_SEA = 1.225;
const DEG_TO_RAD = Math.PI / 180;

function clockToAngleRad(clockHour) {
  if (!Number.isFinite(clockHour) || clockHour < 1 || clockHour > 12) return null;
  const deg = (clockHour % 12) * 30;
  return deg * DEG_TO_RAD;
}

export function getThrowerReleaseHeightM(thrower) {
  const hM = (thrower && Number.isFinite(thrower.heightCm) ? thrower.heightCm : 175) * 0.01;
  const posture = thrower?.posture || 'Standing';
  if (posture === 'Prone') return 0.30;
  if (posture === 'Crouched') return Math.round(hM * 0.58 * 100) / 100;
  return Math.round(hM * 0.88 * 100) / 100;
}

export function computeMaxThrowSpeedMs(thrower, explosive) {
  const strength = Math.min(10, Math.max(1, Number.isFinite(thrower?.strength) ? thrower.strength : 5));
  const posture = thrower?.posture || 'Standing';
  const postureMult = posture === 'Prone' ? 0.62 : posture === 'Crouched' ? 0.85 : 1.0;
  const massKg = Math.max(0.12, ((explosive?.totalMassG || 400) * 0.001));
  const strengthScale = 0.68 + 0.064 * strength;
  const massScale = Math.pow(0.40 / massKg, 0.30);
  return 20.8 * strengthScale * postureMult * massScale;
}

export function computeThrowAirDensity(environment = null) {
  if (!environment) return AIR_DENSITY_SEA;
  const tempK = (Number.isFinite(environment.tempC) ? environment.tempC : 15) + 273.15;
  const pressurePa = Math.max(0, Number.isFinite(environment.pressureHpa) ? environment.pressureHpa : 1013.25) * 100;
  if (pressurePa <= 50) return 0;
  return Math.max(0.0, Math.min(1.8, pressurePa / (287.058 * Math.max(180, tempK))));
}

function resolveEnvGravityMs2(environment = null) {
  const gScale = Number.isFinite(Number(environment?.gravityG))
    ? Math.min(5.0, Math.max(0.05, Number(environment.gravityG)))
    : 1.0;
  return GRAVITY * gScale;
}

function stepThrowFlight({
  x0,
  y0,
  z0,
  vx0,
  vy0,
  vz0,
  maxTimeSec,
  obstacles = [],
  restitution = 0.35,
  dragK = 0.0022,
  gravityMs2 = GRAVITY,
  breakOnFirstImpact = false
}) {
  const dt = 0.01;
  let x = x0;
  let y = y0;
  let z = z0;
  let vx = vx0;
  let vy = vy0;
  let vz = vz0;
  let t = 0;

  const points = [{ xM: x, yM: y, zM: z, t: 0, airborne: true }];
  const bounces = [];
  let onGround = false;
  let firstBounceTimeSec = null;

  const recordStep = Math.round(0.05 / dt);
  const steps = Math.max(1, Math.round(maxTimeSec / dt));

  for (let i = 1; i <= steps; i++) {
    const prevX = x;
    const prevY = y;
    t = i * dt;

    if (!onGround) {
      const speed = Math.hypot(vx, vy, vz);
      const ax = -dragK * speed * vx;
      const ay = -dragK * speed * vy;
      const az = -gravityMs2 - dragK * speed * vz;
      vx += ax * dt;
      vy += ay * dt;
      vz += az * dt;
    } else {
      const hSpeed = Math.hypot(vx, vy);
      if (hSpeed > 0.08) {
        const drop = Math.min(hSpeed, 8.5 * dt);
        const scale = (hSpeed - drop) / hSpeed;
        vx *= scale;
        vy *= scale;
      } else {
        vx = 0;
        vy = 0;
      }
      vz = 0;
      z = 0;
    }

    let nextX = x + vx * dt;
    let nextY = y + vy * dt;
    let nextZ = onGround ? 0 : z + vz * dt;

    // Wall / cover segment collision if below cover height
    const segDx = nextX - prevX;
    const segDy = nextY - prevY;
    if (Math.hypot(segDx, segDy) > 1e-6) {
      let bestU = Infinity;
      let hitObs = null;
      let wallNx = 0;
      let wallNy = 0;
      let hitX = nextX;
      let hitY = nextY;

      for (const obs of obstacles) {
        const effObs = getEffectiveObstacleParams(obs);
        const avgZ = (z + nextZ) * 0.5;
        if (avgZ > effObs.effHeightM) continue;

        const wdx = obs.x2M - obs.x1M;
        const wdy = obs.y2M - obs.y1M;
        const wLen = Math.hypot(wdx, wdy);
        if (wLen < 0.05) continue;

        const denom = segDx * wdy - segDy * wdx;
        if (Math.abs(denom) < 1e-9) continue;

        const qpx = obs.x1M - prevX;
        const qpy = obs.y1M - prevY;
        const u = (qpx * wdy - qpy * wdx) / denom;
        const v = (qpx * segDy - qpy * segDx) / denom;
        if (u >= 0 && u <= 1 && v >= 0 && v <= 1 && u < bestU && isObstacleBlockingAtT(obs, v)) {
          bestU = u;
          hitObs = obs;
          hitX = prevX + u * segDx;
          hitY = prevY + u * segDy;
          let nx = -wdy / wLen;
          let ny = wdx / wLen;
          if (segDx * nx + segDy * ny > 0) {
            nx = -nx;
            ny = -ny;
          }
          wallNx = nx;
          wallNy = ny;
        }
      }

      if (hitObs) {
        if (breakOnFirstImpact) {
          x = hitX;
          y = hitY;
          z = Math.max(0, nextZ);
          firstBounceTimeSec = t;
          bounces.push({ kind: 'wall', label: hitObs.label || 'Cover', xM: hitX, yM: hitY, zM: z, t });
          points.push({ xM: hitX, yM: hitY, zM: z, t, airborne: false });
          break;
        }
        const vn = vx * wallNx + vy * wallNy;
        if (vn < 0) {
          const bounceRest = Math.max(0.15, Math.min(0.75, restitution));
          vx = (vx - (1 + bounceRest) * vn * wallNx) * 0.82;
          vy = (vy - (1 + bounceRest) * vn * wallNy) * 0.82;
          vz *= 0.85;
          nextX = hitX + wallNx * 0.05;
          nextY = hitY + wallNy * 0.05;
          bounces.push({ kind: 'wall', label: hitObs.label || 'Cover', xM: hitX, yM: hitY, zM: Math.max(0, nextZ), t });
          points.push({ xM: hitX, yM: hitY, zM: Math.max(0, nextZ), t, airborne: !onGround });
        }
      }
    }

    // Ground bounce / rest
    if (!onGround && nextZ <= 0) {
      nextZ = 0;
      if (firstBounceTimeSec === null) firstBounceTimeSec = t;
      if (breakOnFirstImpact) {
        x = nextX;
        y = nextY;
        z = 0;
        bounces.push({ kind: 'ground', xM: nextX, yM: nextY, zM: 0, t });
        points.push({ xM: nextX, yM: nextY, zM: 0, t, airborne: false });
        break;
      }
      if (Math.abs(vz) > 0.75) {
        vz = Math.abs(vz) * Math.max(0.15, Math.min(0.65, restitution));
        vx *= 0.48;
        vy *= 0.48;
        bounces.push({ kind: 'ground', xM: nextX, yM: nextY, zM: 0, t });
        points.push({ xM: nextX, yM: nextY, zM: 0, t, airborne: true });
      } else {
        onGround = true;
        vz = 0;
        bounces.push({ kind: 'rest', xM: nextX, yM: nextY, zM: 0, t });
        points.push({ xM: nextX, yM: nextY, zM: 0, t, airborne: false });
      }
    }

    x = nextX;
    y = nextY;
    z = nextZ;

    if (i % recordStep === 0 || i === steps) {
      points.push({ xM: x, yM: y, zM: z, t, airborne: !onGround });
    }
  }

  return {
    points,
    bounces,
    finalPos: { xM: x, yM: y, zM: z },
    finalVel: { vx, vy, vz },
    firstBounceTimeSec: firstBounceTimeSec ?? maxTimeSec,
    airburst: z > 0.05
  };
}

/**
 * Simulate throwing a grenade from `thrower.pos` to a 2D map target point `{xM, yM}`
 * using combatant Strength, Skill dispersion (d100Roll + clock), air drag, and 3D bounces.
 */
export function simulateGrenadeThrow({
  thrower,
  explosive,
  targetPos,
  obstacles = [],
  shot = {},
  environment = null,
  rng = Math.random
}) {
  const sx = thrower?.pos?.xM ?? 0;
  const sy = thrower?.pos?.yM ?? 0;
  const z0 = getThrowerReleaseHeightM(thrower);
  const tx = Number.isFinite(targetPos?.xM) ? targetPos.xM : sx + 15;
  const ty = Number.isFinite(targetPos?.yM) ? targetPos.yM : sy;

  const dx = tx - sx;
  const dy = ty - sy;
  const distM = Math.max(0.3, Math.hypot(dx, dy));
  const ux = dx / distM;
  const uy = dy / distM;
  const rx = uy;
  const ry = -ux;

  const vMax = computeMaxThrowSpeedMs(thrower, explosive);
  const effG = resolveEnvGravityMs2(environment);
  const rho = computeThrowAirDensity(environment);
  const massKg = Math.max(0.12, (explosive?.totalMassG || 400) * 0.001);
  const diamM = Math.max(0.03, (explosive?.diameterMm || 64) * 0.001);
  const area = Math.PI * Math.pow(diamM * 0.5, 2);
  const dragK = (0.5 * rho * 0.48 * area) / massKg;

  // Approximate max throw range under active gravity and atmospheric drag
  const maxLobRangeM = Math.round(((vMax * vMax) / effG + z0 * 0.8) * (rho < 0.05 ? 0.98 : 0.88) * 10) / 10;

  // Account for modest forward roll/skip on ground impact so dead-center throws stop near the target point
  const aimFlightDist = Math.max(0.4, distM - Math.min(1.6, distM * 0.14));
  const theta = 42 * DEG_TO_RAD;
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const denom = 2 * cosT * cosT * (aimFlightDist * Math.tan(theta) + z0);
  const reqSpeedIdeal = denom > 0.01 ? Math.sqrt((effG * aimFlightDist * aimFlightDist) / denom) : vMax;
  const reqSpeedDrag = reqSpeedIdeal * (1 + 0.5 * dragK * aimFlightDist);
  const launchSpeedNominal = Math.min(vMax, Math.max(1.5, reqSpeedDrag));
  const outOfRange = reqSpeedDrag > vMax;

  // Player d100 roll + clock dispersion (uses Throw Skill, falling back to base skill if omitted)
  const rawSkill = thrower && Number.isFinite(thrower.throwSkill)
    ? thrower.throwSkill
    : (thrower && Number.isFinite(thrower.skill) ? thrower.skill : 5);
  const skill = Math.min(10, Math.max(1, rawSkill));
  const sFactor = (skill - 1) / 9;
  const reachFrac = Math.min(1.5, distM / Math.max(5, maxLobRangeM));
  const baseScatterDeg = (6.5 - 4.7 * Math.pow(sFactor, 0.85)) * (0.45 + 0.75 * reachFrac);
  const rangeScatterFrac = (0.14 - 0.10 * Math.pow(sFactor, 0.85)) * (0.45 + 0.65 * reachFrac);

  const hasCustomRoll = Number.isFinite(shot?.d100Roll);
  const d100Roll = hasCustomRoll ? Math.min(100, Math.max(1, Math.round(shot.d100Roll))) : (Math.floor(rng() * 100) + 1);
  const q = Math.min(0.995, Math.max(0.005, (d100Roll - 0.5) / 100));
  const radialZ = Math.sqrt(-2 * Math.log(1 - q));

  const parsedClock = clockToAngleRad(shot?.clockHour);
  const clockAngleRad = parsedClock !== null ? parsedClock : rng() * 2 * Math.PI;
  // Clock 12:00 (0 rad) = long/overshoot, 6:00 (PI) = short, 3:00 (PI/2) = right
  const latFactor = Math.sin(clockAngleRad) * radialZ;
  const longFactor = Math.cos(clockAngleRad) * radialZ;

  const yawErrRad = latFactor * baseScatterDeg * DEG_TO_RAD;
  const speedMult = Math.max(0.45, Math.min(1.35, 1 + longFactor * rangeScatterFrac));
  const actualSpeed = launchSpeedNominal * speedMult;

  const dirX = ux * Math.cos(yawErrRad) + rx * Math.sin(yawErrRad);
  const dirY = uy * Math.cos(yawErrRad) + ry * Math.sin(yawErrRad);

  const vx0 = dirX * actualSpeed * cosT;
  const vy0 = dirY * actualSpeed * cosT;
  const vz0 = actualSpeed * sinT;

  const isIncendiary = explosive?.category === 'incendiary';
  const fuseSec = isIncendiary ? 10.0 : Math.max(0.5, Number.isFinite(explosive?.fuseSec) ? explosive.fuseSec : 4.5);
  const restitution = Number.isFinite(explosive?.restitution) ? explosive.restitution : 0.35;

  const flight = stepThrowFlight({
    x0: sx,
    y0: sy,
    z0,
    vx0,
    vy0,
    vz0,
    maxTimeSec: fuseSec,
    obstacles,
    restitution,
    dragK,
    gravityMs2: effG,
    breakOnFirstImpact: isIncendiary
  });

  const resolvedFuseSec = isIncendiary
    ? Math.max(0.1, Math.round((flight.firstBounceTimeSec || 0.5) * 100) / 100)
    : fuseSec;

  return {
    origin: { xM: sx, yM: sy, zM: z0 },
    aimTarget: { xM: tx, yM: ty },
    intendedRangeM: Math.round(distM * 10) / 10,
    maxThrowRangeM: maxLobRangeM,
    outOfRange,
    launchSpeedMs: Math.round(actualSpeed * 10) / 10,
    maxThrowSpeedMs: Math.round(vMax * 10) / 10,
    d100Roll,
    isAutoRoll: !hasCustomRoll,
    impactDetonate: isIncendiary,
    fuseSec: resolvedFuseSec,
    flightTimeToGroundSec: Math.round(flight.firstBounceTimeSec * 100) / 100,
    points: flight.points,
    bounces: flight.bounces,
    detonationPos: flight.finalPos,
    detonationVel: flight.finalVel,
    airburst: flight.airburst
  };
}

export function computeLauncherMuzzleSpeedMs(launcher, explosive) {
  const baseV = Number.isFinite(explosive?.muzzleVelMs) && explosive.muzzleVelMs > 10
    ? explosive.muzzleVelMs
    : 76.0;
  const bLen = Number.isFinite(launcher?.barrelLengthMm) ? Math.max(120, launcher.barrelLengthMm) : 305;
  const barrelScale = Math.min(1.08, Math.max(0.94, Math.pow(bLen / 305, 0.08)));
  return Math.round(baseV * barrelScale * 10) / 10;
}

export function computeLauncherDragK(explosive, environment = null) {
  const rho = computeThrowAirDensity(environment);
  const projMassKg = Math.max(0.05, (explosive?.projMassG || explosive?.totalMassG || 185) * 0.001);
  const diamM = Math.max(0.025, (explosive?.diameterMm || 40) * 0.001);
  const area = Math.PI * Math.pow(diamM * 0.5, 2);
  // 40mm spin-stabilized ogive grenade aerodynamic drag coefficient (~0.36)
  return (0.5 * rho * 0.36 * area) / projMassKg;
}

function integrateNominalLauncherRange(originZ, speedMs, angleRad, dragK, windAlongMs, targetDistM, gravityMs2 = GRAVITY) {
  const dt = 0.015;
  let r = 0;
  let z = originZ;
  let vr = speedMs * Math.cos(angleRad);
  let vz = speedMs * Math.sin(angleRad);
  let zAtTarget = -999;
  let landedR = 0;
  let crossedTarget = false;

  for (let i = 0; i < 1600; i++) {
    const prevR = r;
    const prevZ = z;
    const vRelR = vr - windAlongMs;
    const spd = Math.hypot(vRelR, vz);
    vr -= dragK * spd * vRelR * dt;
    vz += (-gravityMs2 - dragK * spd * vz) * dt;
    r += vr * dt;
    z += vz * dt;

    if (!crossedTarget && r >= targetDistM) {
      crossedTarget = true;
      const frac = Math.max(0, Math.min(1, (targetDistM - prevR) / Math.max(1e-6, r - prevR)));
      zAtTarget = prevZ + frac * (z - prevZ);
    }
    if (z <= 0) {
      const frac = Math.max(0, Math.min(1, prevZ / Math.max(1e-6, prevZ - z)));
      landedR = prevR + frac * (r - prevR);
      break;
    }
  }
  return { zAtTarget, landedR, crossedTarget };
}

export function computeLauncherMaxRangeM({ originZ = 1.5, speedMs = 76, dragK = 0.0015, windAlongMs = 0, environment = null } = {}) {
  const effG = resolveEnvGravityMs2(environment);
  let bestR = 0;
  for (let deg = 28; deg <= 52; deg += 2) {
    const res = integrateNominalLauncherRange(originZ, speedMs, deg * DEG_TO_RAD, dragK, windAlongMs, 10000, effG);
    if (res.landedR > bestR) bestR = res.landedR;
  }
  return Math.round(bestR * 10) / 10;
}

export function solveLauncherElevationAngle({
  originZ = 1.5,
  targetDistM = 60,
  targetZ = 0,
  speedMs = 76,
  dragK = 0.0015,
  windAlongMs = 0,
  arcMode = 'direct',
  environment = null
} = {}) {
  const effG = resolveEnvGravityMs2(environment);
  const maxRangeM = computeLauncherMaxRangeM({ originZ, speedMs, dragK, windAlongMs, environment });
  if (targetDistM > maxRangeM) {
    return { angleRad: 43 * DEG_TO_RAD, outOfRange: true, maxRangeM };
  }

  if (arcMode === 'high') {
    let lo = 46 * DEG_TO_RAD;
    let hi = 84 * DEG_TO_RAD;
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) * 0.5;
      const sim = integrateNominalLauncherRange(originZ, speedMs, mid, dragK, windAlongMs, targetDistM, effG);
      // Higher angle decreases horizontal reach
      if (sim.crossedTarget && sim.zAtTarget > targetZ) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    return { angleRad: (lo + hi) * 0.5, outOfRange: false, maxRangeM };
  }

  let lo = -12 * DEG_TO_RAD;
  let hi = 43.5 * DEG_TO_RAD;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) * 0.5;
    const sim = integrateNominalLauncherRange(originZ, speedMs, mid, dragK, windAlongMs, targetDistM, effG);
    if (sim.crossedTarget && sim.zAtTarget >= targetZ) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return { angleRad: (lo + hi) * 0.5, outOfRange: false, maxRangeM };
}

export function computeLauncherRecoilDynamics({ shooter, launcher, explosive, muzzleVelMs }) {
  const projKg = Math.max(0.05, (explosive?.projMassG || explosive?.totalMassG || 185) * 0.001);
  // 40mm low-velocity high-low chamber uses ~1.2-2.0 g propellant + projectile impulse
  const propKg = explosive?.launcherCaliber === '40x53' ? 0.018 : 0.0022;
  const impulseNs = (projKg + 1.45 * propKg) * muzzleVelMs;
  const effMassKg = Math.max(1.2, Number(launcher?.recoilMassKg) || Number(launcher?.effectiveMassKg) || 3.0);
  const posture = shooter?.posture || 'Standing';
  const stanceCoupling = posture === 'Prone' ? 2.1 : posture === 'Crouched' ? 1.45 : 1.0;
  const shooterMassScale = Math.min(1.25, Math.max(0.75, (Number.isFinite(shooter?.massKg) ? shooter.massKg : 78) / 78));
  const rawPitchKickMoa = (impulseNs / Math.sqrt(effMassKg)) * (15.5 / (stanceCoupling * shooterMassScale));
  const rawSkill = shooter && Number.isFinite(shooter.skill) ? shooter.skill : 5;
  const s = (Math.min(10, Math.max(1, rawSkill)) - 1) / 9;
  const recoveryRatePerSec = (1.5 + 5.8 * Math.pow(s, 1.1)) * (posture === 'Prone' ? 1.35 : posture === 'Crouched' ? 1.15 : 1.0);
  return { impulseNs, rawPitchKickMoa, recoveryRatePerSec, skillFactor: s };
}

function closestPointOnSeg2D(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-10) return { u: 0, x: ax, y: ay, dist: Math.hypot(px - ax, py - ay) };
  const u = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  const x = ax + u * dx;
  const y = ay + u * dy;
  return { u, x, y, dist: Math.hypot(px - x, py - y) };
}

function stepGrenadeLaunchFlight({
  x0,
  y0,
  z0,
  vx0,
  vy0,
  vz0,
  windVec = { wx: 0, wy: 0 },
  maxTimeSec = 14.0,
  armingDistM = 14.0,
  detonateOnImpact = true,
  bounceAirburstHeightM = 0,
  shooterId = null,
  obstacles = [],
  combatants = [],
  restitution = 0.28,
  dragK = 0.0015,
  gravityMs2 = GRAVITY
}) {
  const dt = 0.01;
  let x = x0;
  let y = y0;
  let z = z0;
  let vx = vx0;
  let vy = vy0;
  let vz = vz0;
  let t = 0;
  let traveledDistM = 0;
  let armingLockedDud = false;
  let airburstBounced = false;
  let onGround = false;

  const points = [{ xM: x, yM: y, zM: z, t: 0, airborne: true }];
  const bounces = [];
  let firstBounceTimeSec = null;
  let isDud = false;
  let dudHit = null;
  let directStrike = null;
  let resolvedEndTimeSec = maxTimeSec;

  const recordStep = Math.round(0.05 / dt);
  const steps = Math.max(1, Math.round(maxTimeSec / dt));

  for (let i = 1; i <= steps; i++) {
    const prevX = x;
    const prevY = y;
    const prevZ = z;
    const prevVz = vz;
    t = i * dt;

    if (!onGround) {
      const vRelX = vx - windVec.wx;
      const vRelY = vy - windVec.wy;
      const vRelSpd = Math.hypot(vRelX, vRelY, vz);
      const ax = -dragK * vRelSpd * vRelX;
      const ay = -dragK * vRelSpd * vRelY;
      const az = -gravityMs2 - dragK * vRelSpd * vz;
      vx += ax * dt;
      vy += ay * dt;
      vz += az * dt;
    } else {
      const hSpd = Math.hypot(vx, vy);
      if (hSpd > 0.08) {
        const drop = Math.min(hSpd, 9.0 * dt);
        const s = (hSpd - drop) / hSpd;
        vx *= s;
        vy *= s;
      } else {
        vx = 0;
        vy = 0;
        resolvedEndTimeSec = t;
        points.push({ xM: x, yM: y, zM: z, t, airborne: false });
        break;
      }
      vz = 0;
      z = 0;
    }

    let nextX = x + vx * dt;
    let nextY = y + vy * dt;
    let nextZ = onGround ? 0 : z + vz * dt;
    traveledDistM += Math.hypot(nextX - prevX, nextY - prevY, nextZ - prevZ);

    // Jumping airburst apex check after first armed bounce
    if (airburstBounced && prevVz > 0 && vz <= 0 && nextZ >= 0.4) {
      x = nextX;
      y = nextY;
      z = nextZ;
      resolvedEndTimeSec = t;
      points.push({ xM: x, yM: y, zM: z, t, airborne: true });
      break;
    }

    // 1. Check 3D combatant hit along flight segment before cover unless wall is closer
    const segDx = nextX - prevX;
    const segDy = nextY - prevY;
    const segHoriz = Math.hypot(segDx, segDy);

    let bestWall = null;
    if (segHoriz > 1e-6) {
      let bestU = Infinity;
      for (const obs of obstacles) {
        const effObs = getEffectiveObstacleParams(obs);
        const avgZ = (prevZ + nextZ) * 0.5;
        if (avgZ > effObs.effHeightM) continue;
        const wdx = obs.x2M - obs.x1M;
        const wdy = obs.y2M - obs.y1M;
        const wLen = Math.hypot(wdx, wdy);
        if (wLen < 0.05) continue;
        const denom = segDx * wdy - segDy * wdx;
        if (Math.abs(denom) < 1e-9) continue;
        const qpx = obs.x1M - prevX;
        const qpy = obs.y1M - prevY;
        const u = (qpx * wdy - qpy * wdx) / denom;
        const v = (qpx * segDy - qpy * segDx) / denom;
        if (u >= 0 && u <= 1 && v >= 0 && v <= 1 && u < bestU && isObstacleBlockingAtT(obs, v)) {
          bestU = u;
          let nx = -wdy / wLen;
          let ny = wdx / wLen;
          if (segDx * nx + segDy * ny > 0) {
            nx = -nx;
            ny = -ny;
          }
          bestWall = {
            u,
            obs,
            hitX: prevX + u * segDx,
            hitY: prevY + u * segDy,
            hitZ: Math.max(0, prevZ + u * (nextZ - prevZ)),
            nx,
            ny
          };
        }
      }
    }

    let bestComb = null;
    if (!onGround && Array.isArray(combatants) && combatants.length > 0) {
      let bestCU = Infinity;
      for (const c of combatants) {
        if (!c?.pos || c.medical?.consciousness === 'dead') continue;
        if (c.id === shooterId && traveledDistM < 0.9) continue;
        const bounds = getCombatantPostureBoundsFromSpecies(c);
        const bodyR = Math.max(0.18, (bounds.boxWidthCm * 0.01) * 0.42);
        const cp = closestPointOnSeg2D(c.pos.xM, c.pos.yM, prevX, prevY, nextX, nextY);
        if (cp.dist <= bodyR && cp.u < bestCU) {
          const rayZ = prevZ + cp.u * (nextZ - prevZ);
          if (rayZ >= bounds.minHeightM && rayZ <= bounds.maxHeightM) {
            bestCU = cp.u;
            bestComb = { combatant: c, bounds, u: cp.u, hitX: cp.x, hitY: cp.y, hitZ: rayZ };
          }
        }
      }
    }

    if (bestComb && (!bestWall || bestComb.u <= bestWall.u)) {
      const impactVelMs = Math.hypot(vx, vy, vz);
      const isArmed = !armingLockedDud && traveledDistM >= armingDistM;
      const fracH = Math.max(0, Math.min(1, (bestComb.hitZ - bestComb.bounds.minHeightM) / Math.max(0.25, bestComb.bounds.maxHeightM - bestComb.bounds.minHeightM)));
      const localYCm = bestComb.hitZ * 100 + bestComb.bounds.groundYCm;
      if (!isArmed) {
        isDud = true;
        armingLockedDud = true;
        dudHit = {
          combatantId: bestComb.combatant.id,
          combatantName: bestComb.combatant.name,
          impactVelMs: Math.round(impactVelMs * 10) / 10,
          hitZ: Math.round(bestComb.hitZ * 100) / 100,
          localYCm: Math.round(localYCm * 10) / 10,
          hitZoneHint: fracH > 0.80 ? 'Head / Cranium' : fracH > 0.35 ? 'Thorax (Center Mass)' : 'Legs',
          distanceM: Math.round(traveledDistM * 10) / 10,
          xM: bestComb.hitX,
          yM: bestComb.hitY
        };
        firstBounceTimeSec = firstBounceTimeSec ?? t;
        x = bestComb.hitX;
        y = bestComb.hitY;
        z = bestComb.hitZ;
        resolvedEndTimeSec = t;
        bounces.push({ kind: 'dud_body', label: bestComb.combatant.name, xM: x, yM: y, zM: z, t });
        points.push({ xM: x, yM: y, zM: z, t, airborne: true });
        break;
      }
      if (detonateOnImpact || bounceAirburstHeightM > 0) {
        directStrike = {
          combatantId: bestComb.combatant.id,
          combatantName: bestComb.combatant.name,
          impactVelMs: Math.round(impactVelMs * 10) / 10,
          hitZ: Math.round(bestComb.hitZ * 100) / 100,
          localYCm: Math.round(localYCm * 10) / 10
        };
        x = bestComb.hitX;
        y = bestComb.hitY;
        z = bestComb.hitZ;
        firstBounceTimeSec = firstBounceTimeSec ?? t;
        resolvedEndTimeSec = t;
        bounces.push({ kind: 'body_hit', label: bestComb.combatant.name, xM: x, yM: y, zM: z, t });
        points.push({ xM: x, yM: y, zM: z, t, airborne: true });
        break;
      }
    }

    if (bestWall) {
      const isArmed = !armingLockedDud && traveledDistM >= armingDistM;
      if (isArmed && detonateOnImpact) {
        x = bestWall.hitX;
        y = bestWall.hitY;
        z = bestWall.hitZ;
        firstBounceTimeSec = firstBounceTimeSec ?? t;
        resolvedEndTimeSec = t;
        bounces.push({ kind: 'wall', label: bestWall.obs.label || 'Cover', xM: x, yM: y, zM: z, t });
        points.push({ xM: x, yM: y, zM: z, t, airborne: true });
        break;
      }
      if (!isArmed) {
        isDud = true;
        armingLockedDud = true;
      }
      const vn = vx * bestWall.nx + vy * bestWall.ny;
      if (vn < 0) {
        const bounceRest = Math.max(0.15, Math.min(0.65, restitution));
        vx = (vx - (1 + bounceRest) * vn * bestWall.nx) * 0.72;
        vy = (vy - (1 + bounceRest) * vn * bestWall.ny) * 0.72;
        vz *= 0.75;
        nextX = bestWall.hitX + bestWall.nx * 0.06;
        nextY = bestWall.hitY + bestWall.ny * 0.06;
        bounces.push({ kind: 'wall', label: bestWall.obs.label || 'Cover', xM: bestWall.hitX, yM: bestWall.hitY, zM: bestWall.hitZ, t });
        points.push({ xM: bestWall.hitX, yM: bestWall.hitY, zM: bestWall.hitZ, t, airborne: !onGround });
      }
    }

    // Ground impact
    if (!onGround && nextZ <= 0) {
      nextZ = 0;
      firstBounceTimeSec = firstBounceTimeSec ?? t;
      const isArmed = !armingLockedDud && traveledDistM >= armingDistM;

      if (isArmed && !airburstBounced && bounceAirburstHeightM > 0) {
        airburstBounced = true;
        vx *= 0.35;
        vy *= 0.35;
        vz = Math.sqrt(2 * gravityMs2 * Math.max(0.5, bounceAirburstHeightM));
        bounces.push({ kind: 'ground', xM: nextX, yM: nextY, zM: 0, t });
        points.push({ xM: nextX, yM: nextY, zM: 0, t, airborne: true });
      } else if (isArmed && detonateOnImpact) {
        x = nextX;
        y = nextY;
        z = 0;
        resolvedEndTimeSec = t;
        bounces.push({ kind: 'ground', xM: x, yM: y, zM: 0, t });
        points.push({ xM: x, yM: y, zM: 0, t, airborne: false });
        break;
      } else {
        if (!isArmed) {
          isDud = true;
          armingLockedDud = true;
        }
        if (Math.abs(vz) > 0.8) {
          vz = Math.abs(vz) * Math.max(0.15, Math.min(0.60, restitution));
          vx *= 0.45;
          vy *= 0.45;
          bounces.push({ kind: 'ground', xM: nextX, yM: nextY, zM: 0, t });
          points.push({ xM: nextX, yM: nextY, zM: 0, t, airborne: true });
        } else {
          onGround = true;
          vz = 0;
          bounces.push({ kind: 'rest', xM: nextX, yM: nextY, zM: 0, t });
          points.push({ xM: nextX, yM: nextY, zM: 0, t, airborne: false });
        }
      }
    }

    x = nextX;
    y = nextY;
    z = nextZ;

    if (i % recordStep === 0 || i === steps) {
      points.push({ xM: x, yM: y, zM: z, t, airborne: !onGround });
    }
  }

  return {
    points,
    bounces,
    finalPos: { xM: x, yM: y, zM: z },
    finalVel: { vx, vy, vz },
    firstBounceTimeSec: firstBounceTimeSec ?? resolvedEndTimeSec,
    resolvedEndTimeSec,
    airburst: z > 0.05,
    isDud,
    dudHit,
    directStrike,
    traveledDistM: Math.round(traveledDistM * 10) / 10
  };
}

/**
 * Simulate launching one or more grenades from a standalone or underbarrel grenade launcher
 * using Shooting + Marksmanship dispersion, firearm recoil climb, quadratic drag + wind drift,
 * arming-distance safety (dud kinetic hits < armingDistM), and direct/high-angle trajectories.
 */
export function simulateGrenadeLaunch({
  shooter,
  weapons = [],
  launcherSetup = null,
  explosive,
  targetPos,
  targetZ = 0,
  obstacles = [],
  combatants = [],
  arcMode = 'direct',
  shot = {},
  environment = null,
  shotCount = 1,
  rng = Math.random
}) {
  const launcher = launcherSetup || resolveCombatantLauncherSetup(shooter, weapons);
  const sx = shooter?.pos?.xM ?? 0;
  const sy = shooter?.pos?.yM ?? 0;
  const z0 = getThrowerReleaseHeightM(shooter);
  const tx = Number.isFinite(targetPos?.xM) ? targetPos.xM : sx + 40;
  const ty = Number.isFinite(targetPos?.yM) ? targetPos.yM : sy;

  const dx = tx - sx;
  const dy = ty - sy;
  const distM = Math.max(0.5, Math.hypot(dx, dy));
  const ux = dx / distM;
  const uy = dy / distM;
  const rx = uy;
  const ry = -ux;

  const muzzleVelMs = computeLauncherMuzzleSpeedMs(launcher, explosive);
  const dragK = computeLauncherDragK(explosive, environment);
  const windSpd = Number.isFinite(environment?.windSpeedMs) ? environment.windSpeedMs : 0;
  const windDirRad = ((Number.isFinite(environment?.windDirDeg) ? environment.windDirDeg : 0) + 180) * DEG_TO_RAD;
  const windVec = {
    wx: windSpd * Math.sin(windDirRad),
    wy: windSpd * Math.cos(windDirRad)
  };
  // Solve launch elevation against still air; crosswind and headwind/tailwind physically drift the 40mm flight
  const nominalSol = solveLauncherElevationAngle({
    originZ: z0,
    targetDistM: distM,
    targetZ: Number.isFinite(targetZ) ? Math.max(0, targetZ) : 0,
    speedMs: muzzleVelMs,
    dragK,
    windAlongMs: 0,
    arcMode,
    environment
  });

  // Shooter dispersion in MOA (shooting skill + marksmanship long-range hold + launcher MOA)
  const rawShoot = shooter && Number.isFinite(shooter.skill) ? shooter.skill : 5;
  const shootSkill = Math.min(10, Math.max(1, rawShoot));
  const sFactor = (shootSkill - 1) / 9;
  const postureMult = shooter?.posture === 'Prone' ? 0.58 : shooter?.posture === 'Crouched' ? 0.78 : 1.0;
  const wpnMoa = Number.isFinite(launcher?.accuracyMoa) ? launcher.accuracyMoa : 10.0;
  const shooterSigmaMoa = (11.5 - 7.8 * Math.pow(sFactor, 0.85)) * postureMult;
  const combSigmaMoa = Math.hypot(wpnMoa * 0.45, shooterSigmaMoa);

  const armingDistM = Number.isFinite(explosive?.armingDistM) ? Math.max(0, explosive.armingDistM) : 14;
  const detonateOnImpact = explosive?.detonateOnImpact !== undefined ? Boolean(explosive.detonateOnImpact) : true;
  const bounceAirburstHeightM = Number.isFinite(explosive?.bounceAirburstHeightM) ? Math.max(0, explosive.bounceAirburstHeightM) : 0;
  const restitution = Number.isFinite(explosive?.restitution) ? explosive.restitution : 0.28;
  const maxTimeSec = Math.max(4.0, Number.isFinite(explosive?.fuseSec) ? explosive.fuseSec : 14.0);
  const rpm = Math.max(10, Math.min(300, Number(launcher?.cyclicRpm) || 30));
  const dtShot = 60 / rpm;
  const dyn = computeLauncherRecoilDynamics({ shooter, launcher, explosive, muzzleVelMs });

  const count = Math.max(1, Math.min(6, Math.round(shotCount || 1)));
  const rounds = [];
  let recoilPitchMoa = 0;
  let recoilYawMoa = 0;

  for (let i = 0; i < count; i++) {
    if (i > 0) {
      const pitchKick = dyn.rawPitchKickMoa * (0.85 + 0.30 * rng());
      const yawKick = dyn.rawPitchKickMoa * ((0.12 - 0.06 * dyn.skillFactor) + (rng() - 0.5) * 0.28);
      const decay = Math.exp(-dyn.recoveryRatePerSec * dtShot);
      recoilPitchMoa = (recoilPitchMoa + pitchKick) * decay;
      recoilYawMoa = (recoilYawMoa + yawKick) * decay;
    }

    const useCustomRoll = i === 0 && Number.isFinite(shot?.d100Roll);
    const d100Roll = useCustomRoll ? Math.min(100, Math.max(1, Math.round(shot.d100Roll))) : (Math.floor(rng() * 100) + 1);
    const q = Math.min(0.995, Math.max(0.005, (d100Roll - 0.5) / 100));
    const radialZ = Math.sqrt(-2 * Math.log(1 - q));
    const parsedClock = i === 0 ? clockToAngleRad(shot?.clockHour) : null;
    const clockRad = parsedClock !== null ? parsedClock : rng() * 2 * Math.PI;

    const pitchMoa = Math.cos(clockRad) * radialZ * combSigmaMoa + recoilPitchMoa;
    const yawMoa = Math.sin(clockRad) * radialZ * combSigmaMoa + recoilYawMoa;

    const launchElRad = nominalSol.angleRad + (pitchMoa / 60) * DEG_TO_RAD;
    const yawErrRad = (yawMoa / 60) * DEG_TO_RAD;

    const dirX = ux * Math.cos(yawErrRad) + rx * Math.sin(yawErrRad);
    const dirY = uy * Math.cos(yawErrRad) + ry * Math.sin(yawErrRad);
    const cosEl = Math.cos(launchElRad);
    const sinEl = Math.sin(launchElRad);

    const flight = stepGrenadeLaunchFlight({
      x0: sx,
      y0: sy,
      z0,
      vx0: dirX * muzzleVelMs * cosEl,
      vy0: dirY * muzzleVelMs * cosEl,
      vz0: muzzleVelMs * sinEl,
      windVec,
      maxTimeSec,
      armingDistM,
      detonateOnImpact,
      bounceAirburstHeightM,
      shooterId: shooter?.id || null,
      obstacles,
      combatants,
      restitution,
      dragK,
      gravityMs2: resolveEnvGravityMs2(environment)
    });

    rounds.push({
      shotIndex: i,
      launchDelaySec: Math.round(i * dtShot * 100) / 100,
      origin: { xM: sx, yM: sy, zM: z0 },
      aimTarget: { xM: tx, yM: ty },
      intendedRangeM: Math.round(distM * 10) / 10,
      maxRangeM: nominalSol.maxRangeM,
      outOfRange: nominalSol.outOfRange,
      armingDistM,
      arcMode,
      elevationDeg: Math.round((launchElRad / DEG_TO_RAD) * 10) / 10,
      launchSpeedMs: muzzleVelMs,
      recoilOffsetMoa: {
        pitchMoa: Math.round(recoilPitchMoa * 10) / 10,
        yawMoa: Math.round(recoilYawMoa * 10) / 10
      },
      impulseNs: Math.round(dyn.impulseNs * 10) / 10,
      d100Roll,
      isAutoRoll: !useCustomRoll,
      fuseSec: Math.max(0.05, Math.round(flight.resolvedEndTimeSec * 100) / 100),
      flightTimeToGroundSec: Math.round(flight.firstBounceTimeSec * 100) / 100,
      points: flight.points,
      bounces: flight.bounces,
      detonationPos: flight.finalPos,
      detonationVel: flight.finalVel,
      airburst: flight.airburst,
      isDud: flight.isDud,
      dudHit: flight.dudHit,
      directStrike: flight.directStrike,
      traveledDistM: flight.traveledDistM
    });
  }

  return Object.assign({}, rounds[0], {
    rounds,
    launcherName: launcher?.launcherName || 'Grenade Launcher',
    impulseNs: Math.round(dyn.impulseNs * 10) / 10
  });
}

export function createSeededRng(seedStr) {
  let h = 2166136261 >>> 0;
  const s = String(seedStr || 'exp');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return function nextRand() {
    h += 0x6D2B79F5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function computeGurneyVelocityMs(explosive) {
  const fillerKg = Math.max(0.005, (explosive?.fillerMassG || 180) * 0.001);
  const caseKg = Math.max(0, (explosive?.caseMassG || 0) * 0.001);
  const fragCount = explosive?.fragCount || 0;
  if (fragCount <= 0 || caseKg <= 0.005) return 0;
  const gurneyMs = explosive?.gurneyConstMs || 2500;
  const mRatio = caseKg / fillerKg;
  // Spherical Gurney equation with empirical casing breakup coupling factor (~0.76)
  return gurneyMs * Math.pow(mRatio + 0.6, -0.5) * 0.76;
}

/**
 * Kinney & Graham chemical airblast peak incident overpressure (kPa) at 3D distance `distM`.
 */
export function computeBlastOverpressureKpa(explosive, detonationPos, distM, environment = null) {
  if (explosive?.category === 'incendiary' || (Number.isFinite(explosive?.tntEquiv) && explosive.tntEquiv <= 0.01)) {
    return 0;
  }
  const fillerKg = Math.max(0.005, (explosive?.fillerMassG || 180) * 0.001);
  const rawTntKg = fillerKg * (explosive?.tntEquiv || 1.0);
  // Surface burst reflection amplification (~1.7x effective yield when bursting near ground)
  const gz = Math.max(0, Number(detonationPos?.zM) || 0);
  const surfaceFactor = gz <= 0.35 ? 1.7 : 1.0;
  const effYieldKg = rawTntKg * surfaceFactor;

  const r = Math.max(0.15, distM);
  const z = r / Math.cbrt(effYieldKg);
  const pAtmKpa = Number.isFinite(environment?.pressureHpa) ? Math.max(0, environment.pressureHpa) * 0.1 : 101.325;
  if (pAtmKpa <= 0.15) return 0; // Hard vacuum cannot sustain a shockwave in air

  const pRatio =
    (808 * (1 + Math.pow(z / 4.5, 2))) /
    (Math.sqrt(1 + Math.pow(z / 0.048, 2)) *
      Math.sqrt(1 + Math.pow(z / 0.32, 2)) *
      Math.sqrt(1 + Math.pow(z / 1.35, 2)));
  return pAtmKpa * pRatio;
}

export function computeDetonationBlastRadii(explosive, detonationPos, environment = null) {
  if (explosive?.category === 'incendiary' || (Number.isFinite(explosive?.tntEquiv) && explosive.tntEquiv <= 0.01)) {
    const splashR = Math.max(0.5, Number(explosive?.splashRadiusM) || 2.8);
    return {
      isIncendiary: true,
      gurneyVelMs: 0,
      tntEqKg: 0,
      splashRadiusM: splashR,
      thermalFlashRadiusM: Math.round(splashR * 2.1 * 10) / 10,
      burnDurationSec: explosive?.burnDurationSec || 45,
      lethalBlastRadiusM: splashR,
      concussionRadiusM: Math.round(splashR * 2.1 * 10) / 10
    };
  }
  const findRadiusForKpa = (targetKpa) => {
    let lo = 0.2;
    let hi = 40.0;
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) * 0.5;
      if (computeBlastOverpressureKpa(explosive, detonationPos, mid, environment) >= targetKpa) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    return Math.round(((lo + hi) * 0.5) * 10) / 10;
  };
  return {
    gurneyVelMs: Math.round(computeGurneyVelocityMs(explosive)),
    tntEqKg: Math.round(((explosive?.fillerMassG || 180) * 0.001) * (explosive?.tntEquiv || 1.0) * 1000) / 1000,
    lethalBlastRadiusM: findRadiusForKpa(140),
    concussionRadiusM: findRadiusForKpa(35)
  };
}

export function getCombatantPostureBoundsM(combatant) {
  return getCombatantPostureBoundsFromSpecies(combatant);
}

/**
 * Evaluate Blast Overpressure + Cover Shielding + Concussion/Barotrauma outcome on a combatant.
 */
export function evaluateBlastOnCombatant({ explosive, detonationPos, combatant, obstacles = [], environment = null }) {
  const gx = Number(detonationPos?.xM) || 0;
  const gy = Number(detonationPos?.yM) || 0;
  const gz = Math.max(0, Number(detonationPos?.zM) || 0);
  const cx = combatant?.pos?.xM ?? 0;
  const cy = combatant?.pos?.yM ?? 0;
  const bounds = getCombatantPostureBoundsM(combatant);

  const dx = cx - gx;
  const dy = cy - gy;
  const dz = bounds.midHeightM - gz;
  const distM = Math.max(0.2, Math.hypot(dx, dy, dz));
  const rawOverpressureKpa = computeBlastOverpressureKpa(explosive, detonationPos, distM, environment);

  // Check if tall/medium obstacles lie directly between detonation & combatant center for blast diffraction attenuation
  let blastShieldFactor = 1.0;
  let shieldedByLabel = null;
  for (const obs of obstacles) {
    const wdx = obs.x2M - obs.x1M;
    const wdy = obs.y2M - obs.y1M;
    const denom = dx * wdy - dy * wdx;
    if (Math.abs(denom) < 1e-8) continue;
    const qpx = obs.x1M - gx;
    const qpy = obs.y1M - gy;
    const u = (qpx * wdy - qpy * wdx) / denom;
    const v = (qpx * dy - qpy * dx) / denom;
    if (u > 0.01 && u < 0.99 && v >= 0 && v <= 1 && isObstacleBlockingAtT(obs, v)) {
      const rayZ = gz + u * (bounds.midHeightM - gz);
      const effObs = getEffectiveObstacleParams(obs);
      if (rayZ <= effObs.effHeightM + 0.1) {
        const factor = effObs.effHeightTier === 'high' ? 0.30 : effObs.effHeightTier === 'medium' ? 0.52 : 0.72;
        if (factor < blastShieldFactor) {
          blastShieldFactor = factor;
          shieldedByLabel = obs.label || obs.material;
        }
      }
    }
  }

  const peakOverpressureKpa = rawOverpressureKpa * blastShieldFactor;
  if (explosive?.category === 'incendiary' || rawOverpressureKpa <= 0) {
    return {
      distanceM: distM,
      rawOverpressureKpa: 0,
      peakOverpressureKpa: 0,
      blastShieldFactor,
      shieldedByLabel,
      concussionIncapProb: 0,
      survivalMultipliers: [1, 1, 1, 1],
      criticalTimeSec: null,
      stabilizationNote: '',
      healingDaysMin: null,
      healingDaysMax: null,
      bleedOrderIdx: 0,
      limbAmputations: [],
      flags: []
    };
  }
  const flags = [];
  let concussionIncapProb = 0;
  let survivalMultipliers = [1, 1, 1, 1];
  let criticalTimeSec = null;
  let stabilizationNote = 'Routine blast observation';
  let healingDaysMin = null;
  let healingDaysMax = null;
  let bleedOrderIdx = 0;

  if (peakOverpressureKpa >= 35) {
    flags.push('Tympanic Rupture');
  }
  if (peakOverpressureKpa >= 45) {
    flags.push('Blast Overpressure Concussion');
    const concSev = Math.min(1, (peakOverpressureKpa - 35) / 140);
    concussionIncapProb = Math.max(concussionIncapProb, 0.25 + 0.65 * concSev);
    survivalMultipliers = [0.96 - 0.14 * concSev, 0.98 - 0.08 * concSev, 0.99, 0.995];
    criticalTimeSec = 14400;
    stabilizationNote = 'Concussion / airway monitoring';
    healingDaysMin = 5;
    healingDaysMax = 14;
    bleedOrderIdx = 1;
  }
  if (peakOverpressureKpa >= 110) {
    flags.push('Pulmonary Blast Injury');
    const lungSev = Math.min(1, (peakOverpressureKpa - 110) / 260);
    concussionIncapProb = Math.max(concussionIncapProb, 0.75 + 0.24 * lungSev);
    survivalMultipliers = [
      Math.max(0.02, 0.55 - 0.48 * lungSev),
      Math.max(0.05, 0.68 - 0.45 * lungSev),
      Math.max(0.18, 0.85 - 0.40 * lungSev),
      Math.max(0.45, 0.95 - 0.30 * lungSev)
    ];
    criticalTimeSec = Math.round(Math.max(30, 420 - 340 * lungSev));
    stabilizationNote = 'Oxygen / chest decompression for blast lung';
    healingDaysMin = 28;
    healingDaysMax = 70;
    bleedOrderIdx = 4;
  }

  // Close-range blast shear / dynamic pressure limb avulsion per intact extremity
  const limbAmputations = [];
  if (combatant && rawOverpressureKpa >= 180) {
    const spSpec = getSpeciesSpec(combatant);
    const ampSet = new Set(Array.isArray(combatant.medical?.amputatedLimbs) ? combatant.medical.amputatedLimbs : []);
    const limbs = getSpeciesLimbs(combatant).filter((l) => !ampSet.has(l.key));
    const facingRad = ((combatant.pos?.facingDeg || 0) * Math.PI) / 180;
    const fx = Math.sin(facingRad);
    const fy = Math.cos(facingRad);
    const rx = Math.cos(facingRad);
    const ry = -Math.sin(facingRad);
    const latOffsetM = spSpec.isAnimal ? (spSpec.tokenSpec?.widthM || 0.4) * 0.42 : 0.16;
    const bodyLenM = spSpec.isAnimal ? (spSpec.tokenSpec?.lengthM || 1.2) * 0.38 : 0.45;
    const hTotalM = Math.max(0.35, bounds.maxHeightM - bounds.minHeightM);
    const massScale = Math.min(3.5, Math.max(0.45, Math.pow((combatant.massKg || 78) / 78, 0.30)));
    const armorPreset = combatant.bodyArmor && combatant.bodyArmor !== 'none' ? BODY_ARMOR_PRESETS[combatant.bodyArmor] : null;

    for (const limb of limbs) {
      const sideSign = limb.side === 'right' ? 1 : -1;
      let fwdOff = 0;
      let lz = bounds.minHeightM + 0.25 * hTotalM;
      if (spSpec.isAnimal) {
        if (bounds.posture === 'Reared') {
          fwdOff = 0.08 * sideSign;
          lz = limb.kind === 'foreleg' ? bounds.minHeightM + 0.72 * hTotalM : bounds.minHeightM + 0.25 * hTotalM;
        } else {
          fwdOff = limb.kind === 'foreleg' ? bodyLenM : -bodyLenM;
          lz = bounds.minHeightM + 0.22 * hTotalM;
        }
      } else if (bounds.posture === 'Prone') {
        fwdOff = limb.kind === 'arm' ? bodyLenM : -bodyLenM * 1.15;
        lz = bounds.minHeightM + 0.10;
      } else {
        lz = limb.kind === 'arm' ? (bounds.minHeightM + 0.62 * hTotalM) : (bounds.minHeightM + 0.22 * hTotalM);
      }

      const lx = cx + rx * (latOffsetM * sideSign) + fx * fwdOff;
      const ly = cy + ry * (latOffsetM * sideSign) + fy * fwdOff;
      const rLimb = Math.max(0.18, Math.hypot(lx - gx, ly - gy, lz - gz));
      const limbKpa = computeBlastOverpressureKpa(explosive, detonationPos, rLimb, environment) * blastShieldFactor;

      const armorCovers = Boolean(armorPreset && armorPreset.thicknessMm > 0 && hitZoneMatchesArmorCover(limb.label, armorPreset.covers));
      const armorMult = armorCovers ? 1.45 : 1.0;
      const typeMult = limb.kind === 'arm' ? 1.0 : limb.kind === 'foreleg' ? 1.08 : 1.24;
      const threshOnsetKpa = 320 * typeMult * massScale * armorMult;
      const threshFullKpa = 1350 * typeMult * massScale * armorMult;

      if (limbKpa >= threshOnsetKpa) {
        const tFrac = Math.min(1.0, (limbKpa - threshOnsetKpa) / Math.max(120, threshFullKpa - threshOnsetKpa));
        const riskPct = Math.round(8 + 91 * Math.pow(tFrac, 0.85));
        const baseBleed = isArmLimbKey(limb.key) ? 17.5 : 22.0;
        const stumpBleedMlSec = Math.round(Math.min(60, Math.max(6, baseBleed * Math.pow((combatant.massKg || 78) / 78, 0.65))) * 10) / 10;
        limbAmputations.push({
          limbKey: limb.key,
          limbLabel: getLimbLabel(limb.key),
          riskPct,
          guaranteed: riskPct >= 90,
          stumpBleedMlSec,
          mechanism: 'blast',
          limbOverpressureKpa: Math.round(limbKpa)
        });
      }
    }
    limbAmputations.sort((a, b) => b.riskPct - a.riskPct);
    const topBlastAmp = limbAmputations[0];
    if (topBlastAmp && topBlastAmp.riskPct >= 25) {
      flags.push(`Blast Limb Avulsion (${topBlastAmp.limbLabel}: ${topBlastAmp.riskPct}%)`);
      if (topBlastAmp.riskPct >= 50) {
        bleedOrderIdx = Math.max(bleedOrderIdx, 6);
        concussionIncapProb = Math.max(concussionIncapProb, Math.min(0.96, 0.55 + 0.40 * (topBlastAmp.riskPct / 100)));
        const pAmp = topBlastAmp.riskPct / 100;
        survivalMultipliers = [
          Math.min(survivalMultipliers[0], Math.max(0.05, 1 - 0.85 * pAmp)),
          Math.min(survivalMultipliers[1], Math.max(0.45, 1 - 0.25 * pAmp)),
          survivalMultipliers[2],
          survivalMultipliers[3]
        ];
        const ampCrit = Math.round(180 - 70 * pAmp);
        criticalTimeSec = Number.isFinite(criticalTimeSec) ? Math.min(criticalTimeSec, ampCrit) : ampCrit;
        stabilizationNote = 'Immediate tourniquet + blast trauma stabilization';
        healingDaysMin = Math.max(healingDaysMin || 0, 90);
        healingDaysMax = Math.max(healingDaysMax || 0, 180);
      }
    }
  }

  return {
    distanceM: distM,
    rawOverpressureKpa,
    peakOverpressureKpa,
    blastShieldFactor,
    shieldedByLabel,
    concussionIncapProb,
    survivalMultipliers,
    criticalTimeSec,
    stabilizationNote,
    healingDaysMin,
    healingDaysMax,
    bleedOrderIdx,
    limbAmputations,
    flags
  };
}

/**
 * Sample deterministic 3D solid-angle fragment trajectories directed at a combatant's posture box.
 */
export function generateFragmentRaysForCombatant({
  explosive,
  detonationPos,
  combatant,
  environment = null,
  rng = Math.random
}) {
  const fragCount = Math.max(0, Math.round(explosive?.fragCount || 0));
  const v0 = computeGurneyVelocityMs(explosive);
  if (fragCount <= 0 || v0 <= 10 || !combatant?.pos) return [];

  const gx = Number(detonationPos?.xM) || 0;
  const gy = Number(detonationPos?.yM) || 0;
  const gz = Math.max(0, Number(detonationPos?.zM) || 0);
  const cx = combatant.pos.xM;
  const cy = combatant.pos.yM;
  const bounds = getCombatantPostureBoundsM(combatant);

  const dx = cx - gx;
  const dy = cy - gy;
  const horizDist = Math.max(0.2, Math.hypot(dx, dy));
  const dist3D = Math.max(0.25, Math.hypot(horizDist, bounds.midHeightM - gz));
  if (dist3D > 45) return [];

  const boxWidthM = bounds.boxWidthCm * 0.01;
  const boxHeightM = Math.max(0.35, bounds.maxHeightM - bounds.minHeightM);
  const boxAreaM2 = boxWidthM * boxHeightM;
  const expectedInBox = fragCount * (boxAreaM2 / (4 * Math.PI * dist3D * dist3D));
  const whole = Math.floor(expectedInBox);
  const fracProb = expectedInBox - whole;
  const sampleCount = Math.min(48, whole + (rng() < fracProb ? 1 : 0));
  if (sampleCount <= 0) return [];

  const rhoAir = computeThrowAirDensity(environment);
  const baseGrains = Math.max(0.4, explosive?.fragMeanGrains || 2.2);
  const ux = dx / horizDist;
  const uy = dy / horizDist;
  const rx = uy;
  const ry = -ux;
  const blastToCombAzDeg = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
  const incomingFromAz = (blastToCombAzDeg + 180) % 360;

  const rays = [];
  for (let i = 0; i < sampleCount; i++) {
    const localXCm = (rng() - 0.5) * bounds.boxWidthCm;
    const hitZ = bounds.minHeightM + rng() * boxHeightM;
    const localYCm = hitZ * 100 + bounds.groundYCm;
    const latM = localXCm * 0.01;

    const ix = cx + rx * latM;
    const iy = cy + ry * latM;
    const rayDist3D = Math.max(0.2, Math.hypot(ix - gx, iy - gy, hitZ - gz));

    // Slight Mott mass variation around mean fragment weight
    const massGrains = Math.max(0.3, baseGrains * (0.55 + 0.90 * rng()));
    const massKg = massGrains * 0.00006479891;
    // Equivalent steel chunk diameter (rho steel ~ 7850 kg/m3)
    const diamM = Math.cbrt((6 * massKg) / (Math.PI * 7850));
    const diamMm = Math.round(diamM * 1000 * 100) / 100;
    const areaM2 = Math.PI * Math.pow(diamM * 0.5, 2);
    const kDrag = (0.5 * rhoAir * 1.15 * areaM2) / massKg;
    const vLaunch = v0 * (0.88 + 0.24 * rng());
    const impactVelocityMs = vLaunch * Math.exp(-kDrag * rayDist3D);
    const angleDeg = (Math.atan2(gz - hitZ, Math.max(0.2, Math.hypot(ix - gx, iy - gy))) * 180) / Math.PI;

    rays.push({
      combatant,
      origin: { xM: gx, yM: gy, zM: gz },
      targetPt: { xM: ix, yM: iy, zM: hitZ },
      distance3DM: rayDist3D,
      horizDistM: Math.max(0.2, Math.hypot(ix - gx, iy - gy)),
      localXCm,
      localYCm,
      incomingFromAz,
      impactVelocityMs,
      angleDeg,
      fragAmmo: {
        bulletType: 'Fragment',
        massGrains: Math.round(massGrains * 100) / 100,
        diameterMm: Math.max(1.2, diamMm),
        lengthMm: Math.max(1.5, Math.round(diamMm * 1.2 * 10) / 10)
      }
    });
  }
  return rays;
}

/**
 * Evaluate incendiary fuel splash + radiant thermal fireball burn on a combatant
 * accounting for 3D distance, cover wall shielding, and body armor/helmet insulation.
 */
export function evaluateIncendiaryOnCombatant({
  explosive,
  detonationPos,
  combatant,
  obstacles = [],
  bodyArmorId = 'none',
  helmetId = 'none',
  exposureSecOverride = null
}) {
  if (!explosive || explosive.category !== 'incendiary' || !combatant?.pos) return null;
  const gx = Number(detonationPos?.xM) || 0;
  const gy = Number(detonationPos?.yM) || 0;
  const gz = Math.max(0, Number(detonationPos?.zM) || 0);
  const cx = combatant.pos.xM;
  const cy = combatant.pos.yM;
  const bounds = getCombatantPostureBoundsM(combatant);
  const dx = cx - gx;
  const dy = cy - gy;
  const horizDistM = Math.hypot(dx, dy);
  const dist3DM = Math.max(0.15, Math.hypot(horizDistM, bounds.midHeightM - gz));
  const splashR = Math.max(0.5, Number(explosive.splashRadiusM) || 2.8);
  const flashR = splashR * 2.1;
  if (horizDistM > flashR) return null;

  // Obstacle shielding blocks liquid splash aggressively behind solid cover walls
  let shieldFactor = 1.0;
  let shieldedByLabel = null;
  for (const obs of obstacles) {
    const wdx = obs.x2M - obs.x1M;
    const wdy = obs.y2M - obs.y1M;
    const denom = dx * wdy - dy * wdx;
    if (Math.abs(denom) < 1e-8) continue;
    const qpx = obs.x1M - gx;
    const qpy = obs.y1M - gy;
    const u = (qpx * wdy - qpy * wdx) / denom;
    const v = (qpx * dy - qpy * dx) / denom;
    if (u > 0.01 && u < 0.99 && v >= 0 && v <= 1 && isObstacleBlockingAtT(obs, v)) {
      const rayZ = gz + u * (bounds.midHeightM - gz);
      const effObs = getEffectiveObstacleParams(obs);
      if (rayZ <= effObs.effHeightM + 0.1) {
        const fac = effObs.effHeightTier === 'high' ? 0.08 : effObs.effHeightTier === 'medium' ? 0.28 : 0.60;
        if (fac < shieldFactor) {
          shieldFactor = fac;
          shieldedByLabel = obs.label || obs.material;
        }
      }
    }
  }

  const baseFlux = Math.max(20, Number(explosive.heatFluxKwM2) || 75);
  const inSplashPool = horizDistM <= splashR && shieldFactor >= 0.25;
  const radialAtten = inSplashPool
    ? (1 - 0.38 * (horizDistM / splashR))
    : Math.max(0.12, Math.pow(splashR / Math.max(splashR, horizDistM), 1.8) * 0.55);

  const effFluxKwM2 = baseFlux * radialAtten * shieldFactor;
  const exposureSec = Number.isFinite(exposureSecOverride) && exposureSecOverride > 0
    ? exposureSecOverride
    : (inSplashPool ? 1.0 : 1.5);
  // Prone targets in fuel pool expose wider total surface area (~24-34% TBSA); standing exposes ~14-22%
  const rawTbsa = inSplashPool
    ? ((combatant.posture === 'Prone' ? 32 : 21) * (1 - 0.35 * (horizDistM / splashR)) * Math.min(1, shieldFactor * 1.15))
    : (9 * Math.max(0.25, 1 - (horizDistM - splashR) / Math.max(0.5, flashR - splashR)));
  const tbsaPct = Math.round(Math.max(1.5, rawTbsa) * 10) / 10;

  const primaryZone = combatant.posture === 'Standing' && !inSplashPool ? 'Head / Cranium' : 'Thorax (Center Mass)';
  const burnOutcome = evaluateBurnTerminal({
    hitZone: primaryZone,
    zoneProfile: null,
    anatomyHits: [],
    target: combatant,
    heatFluxKwM2: effFluxKwM2,
    exposureSec,
    coverageMode: 'custom',
    customTbsaPct: tbsaPct,
    bodyArmorId,
    helmetId,
    airwayExposed: inSplashPool && horizDistM <= splashR * 0.7
  });
  if (!burnOutcome) return null;

  burnOutcome.inSplashPool = inSplashPool;
  burnOutcome.rawFluxKwM2 = Math.round(effFluxKwM2 * 10) / 10;
  burnOutcome.distanceM = dist3DM;
  burnOutcome.shieldedByLabel = shieldedByLabel;
  burnOutcome.shieldFactor = shieldFactor;
  return burnOutcome;
}

