import { COVER_MATERIALS, COVER_HEIGHT_TIERS } from '../terminal.js';
import { isObstacleBlockingAtT, getEffectiveObstacleParams } from '../cover-damage.js';
import { intersectMapObjectRay } from '../map-objects.js';
import {
  getSpeciesSpec,
  getCombatantGroundYCm,
  getCombatantScale,
  normalizePostureForSpecies
} from '../species.js';

export function roundTenth(n) {
  return Math.round(n * 10) / 10;
}

export function getShooterWeaponHeightM(shooter) {
  const spSpec = getSpeciesSpec(shooter);
  const posture = normalizePostureForSpecies(spSpec.key, shooter?.posture);
  const hM = ((shooter && Number.isFinite(shooter.heightCm) ? shooter.heightCm : spSpec.refHeightCm) / 100);
  if (spSpec.isAnimal) {
    if (posture === 'Prone') return roundTenth(Math.max(0.14, hM * 0.35));
    if (posture === 'Reared') return roundTenth(hM * 1.45);
    return roundTenth(hM * 0.92);
  }
  if (posture === 'Prone') return 0.28;
  if (posture === 'Crouched') return roundTenth(hM * 0.54);
  return roundTenth(hM * 0.84);
}

export function getTargetImpactHeightM(target, impactYCm = 33, clampGround = true) {
  const spSpec = getSpeciesSpec(target);
  const posture = normalizePostureForSpecies(spSpec.key, target?.posture);
  const scale = getCombatantScale(target);
  const groundYCm = getCombatantGroundYCm(target, posture);
  const defY = (spSpec.defaultAimYByPosture[posture] ?? 0) * scale;
  const safeY = Number.isFinite(impactYCm) ? impactYCm : defY;
  const raw = (safeY - groundYCm) * 0.01;
  return clampGround ? Math.max(0.05, raw) : raw;
}

export function resolveRelativeAspect(targetFacingDeg, incomingFromAzDeg) {
  const signedDeg = (((targetFacingDeg - incomingFromAzDeg) + 540) % 360) - 180;
  if (signedDeg >= -22.5 && signedDeg < 22.5) return 'front';
  if (signedDeg >= -67.5 && signedDeg < -22.5) return 'front-right';
  if (signedDeg >= -112.5 && signedDeg < -67.5) return 'side-right';
  if (signedDeg >= -157.5 && signedDeg < -112.5) return 'back-right';
  if (signedDeg >= 22.5 && signedDeg < 67.5) return 'front-left';
  if (signedDeg >= 67.5 && signedDeg < 112.5) return 'side-left';
  if (signedDeg >= 112.5 && signedDeg < 157.5) return 'back-left';
  return 'back';
}

export function intersectObstacleRay(sx, sy, rdx, rdy, rayLen, obs) {
  const wdx = obs.x2M - obs.x1M;
  const wdy = obs.y2M - obs.y1M;
  const wLen = Math.hypot(wdx, wdy);
  if (wLen < 0.05) return null;

  const denom = rdx * wdy - rdy * wdx;
  if (Math.abs(denom) < 1e-8) return null;

  const qpx = obs.x1M - sx;
  const qpy = obs.y1M - sy;
  const u = (qpx * wdy - qpy * wdx) / denom;
  const v = (qpx * rdy - qpy * rdx) / denom;
  if (u <= 0.005 || v < 0 || v > 1) return null;
  if (!isObstacleBlockingAtT(obs, v)) return null;

  const cosInc = Math.min(1, Math.max(0.1, Math.abs((wdx / wLen) * (rdy / rayLen) - (wdy / wLen) * (rdx / rayLen))));
  const obliquityDeg = (Math.acos(cosInc) * 180) / Math.PI;
  const mat = COVER_MATERIALS[obs.material] || COVER_MATERIALS.concrete;
  const eff = getEffectiveObstacleParams(obs);
  return {
    u,
    hitT: v,
    distanceM: u * rayLen,
    hitXM: sx + u * rdx,
    hitYM: sy + u * rdy,
    obliquityDeg,
    coverHeightM: eff.effHeightM,
    thicknessMm: eff.effThicknessMm,
    heightTier: eff.effHeightTier,
    label: obs.label || mat.label
  };
}

/**
 * Trace a 3D bullet ray from shooter muzzle height at (sx, sy) to target impact height at
 * lateral offset `impactXCm` and elevation `impactYCm` on the target plane.
 * Returns all intersected obstacles between shooter and target sorted by distance, noting clearance.
 */
export function traceMapCoversForShot({ shooter, target, obstacles = [], mapObjects = [], impactXCm = 0, impactYCm = 33 }) {
  if (!shooter || !target || shooter.id === target.id || !shooter.pos || !target.pos) return [];
  const hasObs = Array.isArray(obstacles) && obstacles.length > 0;
  const hasObjs = Array.isArray(mapObjects) && mapObjects.length > 0;
  if (!hasObs && !hasObjs) return [];

  const sx = shooter.pos.xM;
  const sy = shooter.pos.yM;
  const tx = target.pos.xM;
  const ty = target.pos.yM;
  const dx = tx - sx;
  const dy = ty - sy;
  const baseRange = Math.hypot(dx, dy);
  if (baseRange < 0.1) return [];

  const ux = dx / baseRange;
  const uy = dy / baseRange;
  const rx = uy;
  const ry = -ux;
  const latM = (Number(impactXCm) || 0) * 0.01;
  const ix = tx + rx * latM;
  const iy = ty + ry * latM;

  const rdx = ix - sx;
  const rdy = iy - sy;
  const rayLen = Math.hypot(rdx, rdy);
  if (rayLen < 0.1) return [];

  const hShooter = getShooterWeaponHeightM(shooter);
  const hImpact = getTargetImpactHeightM(target, impactYCm, true);

  const hits = [];
  for (const obs of obstacles) {
    const isect = intersectObstacleRay(sx, sy, rdx, rdy, rayLen, obs);
    if (!isect || isect.u >= 0.995) continue;

    const rayHeightM = hShooter + isect.u * (hImpact - hShooter);
    const blocked = rayHeightM <= isect.coverHeightM;
    hits.push({
      obstacleId: obs.id,
      hitT: isect.hitT,
      label: isect.label,
      material: obs.material,
      thicknessMm: isect.thicknessMm,
      heightTier: isect.heightTier,
      coverHeightM: isect.coverHeightM,
      rayHeightM,
      obliquityDeg: isect.obliquityDeg,
      blocked,
      u: isect.u,
      distanceM: isect.distanceM,
      hitXM: isect.hitXM,
      hitYM: isect.hitYM
    });
  }

  for (const obj of (mapObjects || [])) {
    const isect = intersectMapObjectRay(sx, sy, rdx, rdy, rayLen, obj);
    if (!isect || isect.u >= 0.995) continue;
    const rayHeightM = hShooter + isect.u * (hImpact - hShooter);
    const blocked = rayHeightM <= isect.coverHeightM;
    hits.push({
      obstacleId: obj.id,
      objectId: obj.id,
      hitT: 0.5,
      label: isect.label,
      material: isect.material,
      thicknessMm: isect.thicknessMm,
      heightTier: isect.heightTier,
      coverHeightM: isect.coverHeightM,
      rayHeightM,
      obliquityDeg: isect.obliquityDeg,
      blocked,
      u: isect.u,
      distanceM: isect.distanceM,
      hitXM: isect.hitXM,
      hitYM: isect.hitYM
    });
  }

  hits.sort((a, b) => a.u - b.u);
  return hits;
}

/**
 * Collect all distance-ordered map events (obstacles + combatants + optional ground strike)
 * along a full 3D ray extending beyond the primary target up to `maxRayDistM`.
 */
export function collectRayMapEvents({
  shooter,
  target,
  obstacles = [],
  mapObjects = [],
  combatants = [],
  impactXCm = 0,
  impactYCm = 33,
  maxRayDistM = 120
}) {
  if (!shooter || !target || shooter.id === target.id || !shooter.pos || !target.pos) return null;

  const sx = shooter.pos.xM;
  const sy = shooter.pos.yM;
  const tx = target.pos.xM;
  const ty = target.pos.yM;
  const dx = tx - sx;
  const dy = ty - sy;
  const baseRange = Math.hypot(dx, dy);
  if (baseRange < 0.1) return null;

  const ux = dx / baseRange;
  const uy = dy / baseRange;
  const rx = uy;
  const ry = -ux;
  const latM = (Number(impactXCm) || 0) * 0.01;
  const ix = tx + rx * latM;
  const iy = ty + ry * latM;

  const rdx = ix - sx;
  const rdy = iy - sy;
  const rayLen = Math.hypot(rdx, rdy);
  if (rayLen < 0.1) return null;

  const rux = rdx / rayLen;
  const ruy = rdy / rayLen;
  const rrx = ruy;
  const rry = -rux;
  const rayAzDeg = ((Math.atan2(rux, ruy) * 180) / Math.PI + 360) % 360;
  const incomingFromAz = (rayAzDeg + 180) % 360;

  const hShooter = getShooterWeaponHeightM(shooter);
  const hAtPlane = getTargetImpactHeightM(target, impactYCm, false);
  const slopeDzDu = hAtPlane - hShooter;

  const maxDistM = Math.max(maxRayDistM, baseRange * 2.5, rayLen + 45);
  const maxU = maxDistM / rayLen;

  let groundDistM = maxDistM;
  let hasGroundStop = false;
  if (slopeDzDu < -1e-4) {
    const uGround = -hShooter / slopeDzDu;
    if (uGround > 0.02 && uGround <= maxU) {
      groundDistM = uGround * rayLen;
      hasGroundStop = true;
    }
  }

  const events = [];

  for (const obs of obstacles) {
    const isect = intersectObstacleRay(sx, sy, rdx, rdy, rayLen, obs);
    if (!isect || isect.u > maxU) continue;
    if (isect.distanceM > groundDistM) continue;

    const rayHeightM = hShooter + isect.u * slopeDzDu;
    const blocked = rayHeightM >= 0 && rayHeightM <= isect.coverHeightM;
    events.push({
      kind: 'obstacle',
      u: isect.u,
      hitT: isect.hitT,
      distanceM: isect.distanceM,
      xM: isect.hitXM,
      yM: isect.hitYM,
      rayHeightM,
      blocked,
      obstacleId: obs.id,
      label: isect.label,
      material: obs.material,
      thicknessMm: isect.thicknessMm,
      heightTier: isect.heightTier,
      coverHeightM: isect.coverHeightM,
      obliquityDeg: isect.obliquityDeg
    });
  }

  for (const obj of (mapObjects || [])) {
    const isect = intersectMapObjectRay(sx, sy, rdx, rdy, rayLen, obj);
    if (!isect || isect.u > maxU) continue;
    if (isect.distanceM > groundDistM) continue;

    const rayHeightM = hShooter + isect.u * slopeDzDu;
    const blocked = rayHeightM >= 0 && rayHeightM <= isect.coverHeightM;
    events.push({
      kind: 'obstacle',
      u: isect.u,
      hitT: 0.5,
      distanceM: isect.distanceM,
      xM: isect.hitXM,
      yM: isect.hitYM,
      rayHeightM,
      blocked,
      obstacleId: obj.id,
      objectId: obj.id,
      label: isect.label,
      material: isect.material,
      thicknessMm: isect.thicknessMm,
      heightTier: isect.heightTier,
      coverHeightM: isect.coverHeightM,
      obliquityDeg: isect.obliquityDeg
    });
  }

  for (const c of combatants) {
    if (!c || c.id === shooter.id || !c.pos) continue;
    const cx = c.pos.xM;
    const cy = c.pos.yM;
    const dAlong = (cx - sx) * rux + (cy - sy) * ruy;
    const u = dAlong / rayLen;
    if (dAlong <= 0.15 || u > maxU || dAlong > groundDistM + 0.05) continue;

    const hitXM = sx + dAlong * rux;
    const hitYM = sy + dAlong * ruy;
    const localXCm = ((hitXM - cx) * rrx + (hitYM - cy) * rry) * 100;
    if (Math.abs(localXCm) > 105) continue;

    const rayHeightM = hShooter + u * slopeDzDu;
    if (rayHeightM < -0.05 || rayHeightM > 2.2) continue;

    const scale = (Number.isFinite(c.heightCm) ? c.heightCm : 175) / 175;
    const posture = c.posture || 'Standing';
    const groundYCm = posture === 'Prone' ? -16 * scale : posture === 'Crouched' ? -60 * scale : -105 * scale;
    const localYCm = rayHeightM * 100 + groundYCm;
    const aspect = resolveRelativeAspect(c.pos.facingDeg || 0, incomingFromAz);

    events.push({
      kind: 'combatant',
      u,
      distanceM: dAlong,
      xM: hitXM,
      yM: hitYM,
      rayHeightM,
      combatant: c,
      isPrimaryTarget: c.id === target.id,
      localXCm,
      localYCm,
      aspect
    });
  }

  events.sort((a, b) => a.distanceM - b.distanceM);

  return {
    origin: { xM: sx, yM: sy, heightM: hShooter },
    targetRangeM: rayLen,
    dir: { x: rux, y: ruy, rayAzDeg },
    maxEnd: {
      xM: sx + groundDistM * rux,
      yM: sy + groundDistM * ruy,
      distanceM: groundDistM,
      hitGround: hasGroundStop
    },
    events
  };
}

export function evaluateLosCoverSummary(shooter, target, obstacles = [], mapObjects = []) {
  if (!shooter || !target || shooter.id === target.id) return { state: 'none', hits: [], blockedHits: [] };
  const posture = target.posture || 'Standing';
  const chestY = posture === 'Prone' ? 4 : posture === 'Crouched' ? 12 : 33;
  const headY = posture === 'Prone' ? 14 : posture === 'Crouched' ? 42 : 68;

  const chestHits = traceMapCoversForShot({ shooter, target, obstacles, mapObjects, impactXCm: 0, impactYCm: chestY });
  if (chestHits.length === 0) return { state: 'none', hits: [], blockedHits: [] };

  const headHits = traceMapCoversForShot({ shooter, target, obstacles, mapObjects, impactXCm: 0, impactYCm: headY });
  const chestBlocked = chestHits.filter((h) => h.blocked);
  const headBlocked = headHits.filter((h) => h.blocked);

  if (chestBlocked.length > 0 && headBlocked.length > 0) {
    return { state: 'full', hits: chestHits, blockedHits: chestBlocked };
  }
  if (chestBlocked.length > 0 || headBlocked.length > 0) {
    return { state: 'partial', hits: chestHits, blockedHits: chestBlocked.length > 0 ? chestBlocked : headBlocked };
  }
  return { state: 'over', hits: chestHits, blockedHits: [] };
}

/**
 * Derive Range (m), Compass Azimuth (deg, 0=North/+Y, 90=East/+X), and
 * Target Facing Aspect ('front' | 'oblique' | 'side') from two map tokens.
 */
export function computeShooterTargetGeometry(shooter, target) {
  const sp = shooter && shooter.pos ? shooter.pos : { xM: -10, yM: 0, facingDeg: 90 };
  const tp = target && target.pos ? target.pos : { xM: 10, yM: 0, facingDeg: 270 };
  const dx = tp.xM - sp.xM;
  const dy = tp.yM - sp.yM;
  const rawRange = Math.hypot(dx, dy);
  const rangeM = Math.max(1, roundTenth(rawRange));
  const rawAz = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
  const azimuthDeg = rawRange > 0.01 ? Math.round(rawAz) % 360 : 90;

  // Signed angle (-180..+180) between target facing vector and vector pointing back toward shooter
  const incomingAz = (rawAz + 180) % 360;
  const aspect = resolveRelativeAspect(tp.facingDeg, incomingAz);

  return { rangeM, azimuthDeg, aspect, dx, dy, exactRangeM: rawRange };
}

export function formatAspectLabel(aspect) {
  return (aspect || 'front')
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}
