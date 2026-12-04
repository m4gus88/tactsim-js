/**
 * Dynamic / Destroyable Cover & Door State Engine (zero DOM).
 * Manages structural integrity (0-100%), door swing/open states, localized breach gaps
 * along long walls, ballistic chip/penetration wear, and Kinney-Graham explosive blast breaching.
 */

import { COVER_MATERIALS, COVER_HEIGHT_TIERS } from './terminal.js';

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

export const OBS_LOCK_PRESETS = {
  none: { key: 'none', label: 'Unlocked / Unlatched', hpMult: 0.45 },
  latch: { key: 'latch', label: 'Standard Spring Latch', hpMult: 0.75 },
  deadbolt: { key: 'deadbolt', label: 'Grade-1 Deadbolt', hpMult: 1.15 },
  security_3pt: { key: 'security_3pt', label: 'Reinforced 3-Point Bolt', hpMult: 1.75 },
  barricaded: { key: 'barricaded', label: 'Wedge / Barricaded Frame', hpMult: 2.10 }
};

export function getObstacleLengthM(obs) {
  if (!obs) return 0;
  return Math.hypot((obs.x2M || 0) - (obs.x1M || 0), (obs.y2M || 0) - (obs.y1M || 0));
}

export function normalizeObstacleObject(raw, idx = 0) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const validTiers = ['low', 'medium', 'high'];
  const validLocks = ['none', 'latch', 'deadbolt', 'security_3pt', 'barricaded'];
  const rawGaps = Array.isArray(o.breachGaps) ? o.breachGaps : [];
  const breachGaps = rawGaps
    .filter((g) => g && Number.isFinite(g.t0) && Number.isFinite(g.t1) && g.t1 > g.t0)
    .map((g) => ({
      t0: clamp(g.t0, 0, 1),
      t1: clamp(g.t1, 0, 1),
      widthM: Number.isFinite(g.widthM) ? g.widthM : 1.0,
      kind: g.kind || 'breach'
    }));

  const integrityPct = Number.isFinite(Number(o.integrityPct)) ? clamp(Math.round(Number(o.integrityPct) * 10) / 10, 0, 100) : 100;
  const obsKind = o.obsKind === 'door' ? 'door' : 'wall';
  const doorOpen = obsKind === 'door' ? Boolean(o.doorOpen) : false;

  return {
    id: o.id || ('obs_' + (idx + 1)),
    label: o.label || (obsKind === 'door' ? 'Door' : 'Cover Wall'),
    x1M: Number.isFinite(o.x1M) ? o.x1M : 0,
    y1M: Number.isFinite(o.y1M) ? o.y1M : 0,
    x2M: Number.isFinite(o.x2M) ? o.x2M : 2,
    y2M: Number.isFinite(o.y2M) ? o.y2M : 0,
    material: o.material && COVER_MATERIALS[o.material] ? o.material : 'concrete',
    thicknessMm: Number.isFinite(o.thicknessMm) ? Math.max(0.5, o.thicknessMm) : 100,
    heightTier: validTiers.includes(o.heightTier) ? o.heightTier : 'medium',
    obsKind,
    doorSwing: o.doorSwing === 'outswing' ? 'outswing' : 'inswing',
    lockState: validLocks.includes(o.lockState) ? o.lockState : (obsKind === 'door' ? 'deadbolt' : 'none'),
    integrityPct,
    doorOpen,
    breached: Boolean(o.breached) || doorOpen || (integrityPct <= 0 && breachGaps.length === 0),
    breachGaps
  };
}

export function isObstacleFullyPassable(obs) {
  if (!obs) return true;
  if (obs.obsKind === 'door' && obs.doorOpen) return true;
  if (obs.breached && (!Array.isArray(obs.breachGaps) || obs.breachGaps.length === 0)) return true;
  if (Number.isFinite(obs.integrityPct) && obs.integrityPct <= 0 && (!Array.isArray(obs.breachGaps) || obs.breachGaps.length === 0)) {
    return true;
  }
  return false;
}

export function isObstacleBlockingAtT(obs, t) {
  if (isObstacleFullyPassable(obs)) return false;
  const gaps = Array.isArray(obs.breachGaps) ? obs.breachGaps : [];
  for (const g of gaps) {
    if (t >= g.t0 && t <= g.t1) return false;
  }
  return true;
}

/**
 * Resolve effective height tier & degraded cover thickness from remaining structural integrity.
 */
export function getEffectiveObstacleParams(obs) {
  const mat = COVER_MATERIALS[obs?.material] || COVER_MATERIALS.concrete;
  const pct = Number.isFinite(obs?.integrityPct) ? clamp(obs.integrityPct, 0, 100) : 100;
  let effTier = COVER_HEIGHT_TIERS[obs?.heightTier] ? obs.heightTier : 'medium';

  if (obs?.obsKind !== 'door' && pct <= 35 && (!Array.isArray(obs?.breachGaps) || obs.breachGaps.length === 0)) {
    if (effTier === 'high') effTier = 'medium';
    else if (effTier === 'medium') effTier = 'low';
  }
  const baseThick = Number.isFinite(obs?.thicknessMm) ? obs.thicknessMm : (mat.defaultMm || 100);
  const effThicknessMm = Math.max(1.5, Math.round(baseThick * (0.28 + 0.72 * (pct / 100)) * 10) / 10);
  const tierInfo = COVER_HEIGHT_TIERS[effTier] || COVER_HEIGHT_TIERS.medium;

  return {
    material: obs?.material || 'concrete',
    materialSpec: mat,
    effHeightTier: effTier,
    effHeightM: tierInfo.heightM,
    effThicknessMm,
    integrityPct: pct
  };
}

/**
 * Split an obstacle line (0..1) into contiguous solid vs breached-gap segments for SVG rendering.
 */
export function getObstacleSolidSubSegments(obs) {
  if (!obs) return [];
  const x1 = obs.x1M || 0;
  const y1 = obs.y1M || 0;
  const dx = (obs.x2M || 0) - x1;
  const dy = (obs.y2M || 0) - y1;
  const gaps = (Array.isArray(obs.breachGaps) ? obs.breachGaps : [])
    .slice()
    .sort((a, b) => a.t0 - b.t0);

  if (isObstacleFullyPassable(obs)) {
    return [{ t0: 0, t1: 1, x1M: x1, y1M: y1, x2M: x1 + dx, y2M: y1 + dy, isGap: true }];
  }
  if (gaps.length === 0) {
    return [{ t0: 0, t1: 1, x1M: x1, y1M: y1, x2M: x1 + dx, y2M: y1 + dy, isGap: false }];
  }

  const out = [];
  let cursor = 0;
  for (const g of gaps) {
    if (g.t0 > cursor + 0.01) {
      out.push({
        t0: cursor,
        t1: g.t0,
        x1M: x1 + dx * cursor,
        y1M: y1 + dy * cursor,
        x2M: x1 + dx * g.t0,
        y2M: y1 + dy * g.t0,
        isGap: false
      });
    }
    out.push({
      t0: g.t0,
      t1: g.t1,
      x1M: x1 + dx * g.t0,
      y1M: y1 + dy * g.t0,
      x2M: x1 + dx * g.t1,
      y2M: y1 + dy * g.t1,
      isGap: true
    });
    cursor = Math.max(cursor, g.t1);
  }
  if (cursor < 0.99) {
    out.push({
      t0: cursor,
      t1: 1,
      x1M: x1 + dx * cursor,
      y1M: y1 + dy * cursor,
      x2M: x1 + dx,
      y2M: y1 + dy,
      isGap: false
    });
  }
  return out;
}

/**
 * Structural fracture / breach energy budget (effective Joules) for an obstacle.
 */
export function computeObstacleDamageBudgetJ(obs) {
  const mat = COVER_MATERIALS[obs?.material] || COVER_MATERIALS.concrete;
  const ry = Math.max(12, mat.ryieldMpa || 100);
  const thick = Math.max(2, obs?.thicknessMm || mat.defaultMm || 50);
  const tierFactor = obs?.heightTier === 'high' ? 1.25 : obs?.heightTier === 'low' ? 0.65 : 1.0;

  if (obs?.obsKind === 'door') {
    const lockSpec = OBS_LOCK_PRESETS[obs.lockState] || OBS_LOCK_PRESETS.deadbolt;
    return Math.round(clamp(1200 + Math.sqrt(ry) * thick * 2.2 * lockSpec.hpMult, 1200, 65000));
  }
  // Fragile drywall/glass degrades in a handful of rifle shots or 1 grenade; concrete/steel takes sustained heavy firepower/C4
  return Math.round(clamp(ry * Math.pow(thick, 1.08) * 1.45 * tierFactor, 900, 450000));
}

function mergeGapIntoObstacle(obs, centerT, gapWidthM) {
  const lenM = Math.max(0.2, getObstacleLengthM(obs));
  if (lenM <= 1.65 || gapWidthM >= lenM * 0.72) {
    obs.integrityPct = 0;
    obs.breached = true;
    obs.breachGaps = [];
    return;
  }
  const halfSpanT = clamp((gapWidthM * 0.5) / lenM, 0.06, 0.45);
  let t0 = clamp(centerT - halfSpanT, 0, 1);
  let t1 = clamp(centerT + halfSpanT, 0, 1);
  if (t0 < 0.08) t0 = 0;
  if (t1 > 0.92) t1 = 1;

  if (!Array.isArray(obs.breachGaps)) obs.breachGaps = [];
  obs.breachGaps.push({ t0, t1, widthM: round1((t1 - t0) * lenM), kind: 'breach' });
  // Merge overlapping gaps
  obs.breachGaps.sort((a, b) => a.t0 - b.t0);
  const merged = [];
  for (const g of obs.breachGaps) {
    const last = merged[merged.length - 1];
    if (last && g.t0 <= last.t1 + 0.03) {
      last.t1 = Math.max(last.t1, g.t1);
      last.widthM = round1((last.t1 - last.t0) * lenM);
    } else {
      merged.push(Object.assign({}, g));
    }
  }
  obs.breachGaps = merged;
  const coveredT = merged.reduce((acc, g) => acc + (g.t1 - g.t0), 0);
  if (coveredT >= 0.85) {
    obs.integrityPct = 0;
    obs.breached = true;
    obs.breachGaps = [];
  } else {
    obs.breached = true;
    obs.integrityPct = Math.max(15, round1(obs.integrityPct));
  }
}

export function applyCoverDamageToObstacle(obs, dmgPct, { holeCenterT = 0.5, holeWidthM = 1.05 } = {}) {
  if (!obs || !Number.isFinite(dmgPct) || dmgPct <= 0) return { changed: false, newlyBreached: false };
  if (isObstacleFullyPassable(obs)) return { changed: false, newlyBreached: false };

  const prevPct = Number.isFinite(obs.integrityPct) ? obs.integrityPct : 100;
  const nextPct = Math.max(0, round1(prevPct - dmgPct));
  obs.integrityPct = nextPct;

  let newlyBreached = false;
  if (nextPct <= 0) {
    newlyBreached = !obs.breached;
    if (obs.obsKind === 'door') {
      obs.doorOpen = true;
      obs.breached = true;
      obs.lockState = 'none';
    } else {
      mergeGapIntoObstacle(obs, holeCenterT, holeWidthM);
    }
  }
  return {
    changed: nextPct < prevPct || newlyBreached,
    prevPct,
    nextPct,
    newlyBreached
  };
}

/**
 * Apply ballistic gunfire / fragment energy wear to a map obstacle along ray intersection `hitT`.
 */
export function applyBallisticDamageToObstacle(obs, { depositedJ = 0, hitT = 0.5, caliberMm = 7.62 } = {}) {
  if (!obs || isObstacleFullyPassable(obs)) return { changed: false, dmgPct: 0, newlyBreached: false };
  const budgetJ = computeObstacleDamageBudgetJ(obs);
  const effJ = Math.max(0, Number(depositedJ) || 0) * (caliberMm >= 12 ? 1.85 : caliberMm >= 7 ? 1.2 : 1.0);
  const rawPct = (effJ / budgetJ) * 100;
  const dmgPct = clamp(round1(rawPct), 0.4, 100);
  const res = applyCoverDamageToObstacle(obs, dmgPct, { holeCenterT: hitT, holeWidthM: caliberMm >= 18 ? 1.0 : 0.85 });
  return Object.assign(res, { dmgPct });
}

/**
 * Distance from a 2D point (px, py) to segment [(x1, y1), (x2, y2)], returning { distM, closestT }.
 */
export function distancePointToObstacleSegment(px, py, obs) {
  const x1 = obs.x1M || 0;
  const y1 = obs.y1M || 0;
  const dx = (obs.x2M || 0) - x1;
  const dy = (obs.y2M || 0) - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return { distM: Math.hypot(px - x1, py - y1), closestT: 0.5 };
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
  return {
    distM: Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy)),
    closestT: t
  };
}

/**
 * Apply structural blast damage to nearby map obstacles when a grenade, HEDP, or EOD/C4 charge detonates.
 */
export function applyBlastDamageToObstacles({
  obstacles = [],
  explosive,
  detonationPos,
  computeOverpressureFn
} = {}) {
  if (!Array.isArray(obstacles) || obstacles.length === 0 || !explosive || !detonationPos || typeof computeOverpressureFn !== 'function') {
    return [];
  }
  if (explosive.category === 'smoke' || explosive.category === 'incendiary') return [];

  const gx = Number(detonationPos.xM) || 0;
  const gy = Number(detonationPos.yM) || 0;
  const results = [];

  obstacles.forEach((obs) => {
    if (isObstacleFullyPassable(obs)) return;
    const { distM, closestT } = distancePointToObstacleSegment(gx, gy, obs);
    if (!isObstacleBlockingAtT(obs, closestT)) return;
    if (distM > 12) return;

    const kpa = computeOverpressureFn(explosive, detonationPos, Math.max(0.25, distM));
    if (kpa < 18) return;

    const mat = COVER_MATERIALS[obs.material] || COVER_MATERIALS.concrete;
    const lockSpec = obs.obsKind === 'door' ? (OBS_LOCK_PRESETS[obs.lockState] || OBS_LOCK_PRESETS.deadbolt) : null;
    // Required side-on overpressure threshold to destroy ~100% of one structural span
    const baseFailKpa = obs.obsKind === 'door'
      ? (45 + (mat.ryieldMpa || 50) * 0.45 * (obs.thicknessMm / 45) * (lockSpec?.hpMult || 1))
      : clamp((mat.ryieldMpa || 100) * 0.85 * Math.pow((obs.thicknessMm || 100) / 80, 1.15), 35, 1600);

    const dmgPct = clamp(round1((kpa / Math.max(25, baseFailKpa)) * 100), 0, 100);
    if (dmgPct < 4) return;

    const applied = applyCoverDamageToObstacle(obs, dmgPct, {
      holeCenterT: closestT,
      holeWidthM: clamp(0.95 + (explosive.fillerMassG || 180) / 1400, 0.9, 2.4)
    });
    if (applied.changed) {
      results.push({
        obstacleId: obs.id,
        label: obs.label,
        kpa: round1(kpa),
        dmgPct,
        nextPct: applied.nextPct,
        newlyBreached: applied.newlyBreached
      });
    }
  });
  return results;
}

/**
 * Immediately breach/open or punch a clean doorway hole through an obstacle from the Breaching solver.
 */
export function applyBreachActionToObstacle(obs, { holeCenterT = 0.5, holeWidthM = 1.1, openDoorOnly = false } = {}) {
  if (!obs) return null;
  if (obs.obsKind === 'door' || openDoorOnly) {
    obs.obsKind = 'door';
    obs.doorOpen = true;
    obs.breached = true;
    obs.lockState = 'none';
    if (!openDoorOnly) obs.integrityPct = Math.min(obs.integrityPct ?? 100, 25);
  } else {
    obs.integrityPct = Math.min(obs.integrityPct ?? 100, 35);
    mergeGapIntoObstacle(obs, holeCenterT, holeWidthM);
  }
  return obs;
}

export function repairObstacleToIntact(obs) {
  if (!obs) return null;
  obs.integrityPct = 100;
  obs.breached = false;
  obs.doorOpen = false;
  obs.breachGaps = [];
  if (obs.obsKind === 'door' && obs.lockState === 'none') {
    obs.lockState = 'deadbolt';
  }
  return obs;
}
