/**
 * Paintable 2D tactical terrain catalog & continuous spatial physics queries
 * (movement speed, melee footing stability/traction/snagging, and foliage concealment).
 */

export const TERRAIN_PRESETS = {
  road: {
    key: 'road',
    label: 'Paved Road / Firm Track',
    shortLabel: 'Road',
    footingLabel: 'Firm Paved Footing',
    color: '#64748b',
    fillOpacity: 0.48,
    strokeAccent: '#94a3b8',
    defaultRadiusM: 2.0,
    moveMult: 1.12,
    meleeHitModPct: 2,
    meleeDefModPct: 2,
    meleeDodgePenAdd: 0,
    meleePowerMult: 1.0,
    meleeWindupMult: 1.0,
    meleeReactAddSec: 0,
    concealKappa: 0,
    irOpacityMult: 0
  },
  tall_grass: {
    key: 'tall_grass',
    label: 'Tall Grass / Meadow',
    shortLabel: 'Grass',
    footingLabel: 'Uneven Sod',
    color: '#65a30d',
    fillOpacity: 0.28,
    strokeAccent: '#84cc16',
    defaultRadiusM: 3.0,
    moveMult: 0.90,
    meleeHitModPct: -2,
    meleeDefModPct: -2,
    meleeDodgePenAdd: 1,
    meleePowerMult: 0.97,
    meleeWindupMult: 1.02,
    meleeReactAddSec: 0,
    concealKappa: 0.08,
    irOpacityMult: 0.45
  },
  bushes: {
    key: 'bushes',
    label: 'Bushes / Brushwood',
    shortLabel: 'Bushes',
    footingLabel: 'Entangling Brush',
    color: '#3f6212',
    fillOpacity: 0.46,
    strokeAccent: '#65a30d',
    defaultRadiusM: 2.2,
    moveMult: 0.62,
    meleeHitModPct: -8,
    meleeDefModPct: -10,
    meleeDodgePenAdd: 4,
    meleePowerMult: 0.86,
    meleeWindupMult: 1.08,
    meleeReactAddSec: 0.02,
    concealKappa: 0.28,
    irOpacityMult: 0.65
  },
  foliage: {
    key: 'foliage',
    label: 'Dense Foliage / Undergrowth',
    shortLabel: 'Foliage',
    footingLabel: 'Heavy Undergrowth',
    color: '#14532d',
    fillOpacity: 0.54,
    strokeAccent: '#22c55e',
    defaultRadiusM: 2.8,
    moveMult: 0.48,
    meleeHitModPct: -14,
    meleeDefModPct: -16,
    meleeDodgePenAdd: 6,
    meleePowerMult: 0.78,
    meleeWindupMult: 1.14,
    meleeReactAddSec: 0.04,
    concealKappa: 0.45,
    irOpacityMult: 0.75
  },
  mud: {
    key: 'mud',
    label: 'Deep Mud / Bog',
    shortLabel: 'Mud',
    footingLabel: 'Unstable Mud Footing',
    color: '#78350f',
    fillOpacity: 0.50,
    strokeAccent: '#b45309',
    defaultRadiusM: 2.5,
    moveMult: 0.45,
    meleeHitModPct: -12,
    meleeDefModPct: -16,
    meleeDodgePenAdd: 8,
    meleePowerMult: 0.82,
    meleeWindupMult: 1.06,
    meleeReactAddSec: 0.05,
    concealKappa: 0,
    irOpacityMult: 0
  },
  shallow_water: {
    key: 'shallow_water',
    label: 'Shallow Water / Stream',
    shortLabel: 'Water',
    footingLabel: 'Submerged Footing',
    color: '#0369a1',
    fillOpacity: 0.44,
    strokeAccent: '#38bdf8',
    defaultRadiusM: 2.4,
    moveMult: 0.56,
    meleeHitModPct: -9,
    meleeDefModPct: -12,
    meleeDodgePenAdd: 6,
    meleePowerMult: 0.88,
    meleeWindupMult: 1.05,
    meleeReactAddSec: 0.03,
    concealKappa: 0,
    irOpacityMult: 0
  },
  gravel_rubble: {
    key: 'gravel_rubble',
    label: 'Rubble / Loose Scree',
    shortLabel: 'Rubble',
    footingLabel: 'Shifting Rubble Footing',
    color: '#78716c',
    fillOpacity: 0.46,
    strokeAccent: '#a8a29e',
    defaultRadiusM: 2.2,
    moveMult: 0.68,
    meleeHitModPct: -9,
    meleeDefModPct: -11,
    meleeDodgePenAdd: 5,
    meleePowerMult: 0.90,
    meleeWindupMult: 1.04,
    meleeReactAddSec: 0.03,
    concealKappa: 0.05,
    irOpacityMult: 0.25
  },
  ice_slick: {
    key: 'ice_slick',
    label: 'Ice / Slick Surface',
    shortLabel: 'Ice',
    footingLabel: 'Zero-Traction Slick Ice',
    color: '#0284c7',
    fillOpacity: 0.34,
    strokeAccent: '#bae6fd',
    defaultRadiusM: 2.5,
    moveMult: 0.72,
    meleeHitModPct: -16,
    meleeDefModPct: -22,
    meleeDodgePenAdd: 12,
    meleePowerMult: 0.76,
    meleeWindupMult: 1.04,
    meleeReactAddSec: 0.06,
    concealKappa: 0,
    irOpacityMult: 0
  },
  acid_pool: {
    key: 'acid_pool',
    label: 'Hazard: Acid / Chemical Spill',
    shortLabel: 'Acid',
    footingLabel: 'Corrosive Chemical Pool',
    color: '#84cc16',
    fillOpacity: 0.45,
    strokeAccent: '#bef264',
    defaultRadiusM: 2.4,
    moveMult: 0.68,
    meleeHitModPct: -10,
    meleeDefModPct: -12,
    meleeDodgePenAdd: 6,
    meleePowerMult: 0.88,
    meleeWindupMult: 1.05,
    meleeReactAddSec: 0.04,
    concealKappa: 0,
    irOpacityMult: 0,
    isHazard: true,
    defaultHazardAgent: 'sulfuric_acid',
    defaultHazardIntensity: 0.90
  },
  electrified_water: {
    key: 'electrified_water',
    label: 'Hazard: Electrified Water / Live Cable',
    shortLabel: 'Shock',
    footingLabel: 'Live High-Voltage Water',
    color: '#0891b2',
    fillOpacity: 0.48,
    strokeAccent: '#fde047',
    defaultRadiusM: 2.6,
    moveMult: 0.56,
    meleeHitModPct: -12,
    meleeDefModPct: -14,
    meleeDodgePenAdd: 7,
    meleePowerMult: 0.85,
    meleeWindupMult: 1.06,
    meleeReactAddSec: 0.05,
    concealKappa: 0,
    irOpacityMult: 0,
    isHazard: true,
    defaultHazardVoltageV: 400
  },
  rad_hotspot: {
    key: 'rad_hotspot',
    label: 'Hazard: Radioactive Fallout / Source',
    shortLabel: 'Rad',
    footingLabel: 'Ionizing Fallout Ground',
    color: '#eab308',
    fillOpacity: 0.28,
    strokeAccent: '#facc15',
    defaultRadiusM: 4.5,
    moveMult: 0.92,
    meleeHitModPct: -2,
    meleeDefModPct: -2,
    meleeDodgePenAdd: 1,
    meleePowerMult: 0.96,
    meleeWindupMult: 1.01,
    meleeReactAddSec: 0.01,
    concealKappa: 0,
    irOpacityMult: 0,
    isHazard: true,
    defaultHazardDoseGyHr: 12.0
  },
  cryo_spill: {
    key: 'cryo_spill',
    label: 'Hazard: Cryogenic LN2 / Freeze Spill',
    shortLabel: 'Cryo',
    footingLabel: 'Cryogenic Frost Slick',
    color: '#7dd3fc',
    fillOpacity: 0.42,
    strokeAccent: '#e0f2fe',
    defaultRadiusM: 2.2,
    moveMult: 0.65,
    meleeHitModPct: -14,
    meleeDefModPct: -18,
    meleeDodgePenAdd: 10,
    meleePowerMult: 0.80,
    meleeWindupMult: 1.05,
    meleeReactAddSec: 0.05,
    concealKappa: 0.12,
    irOpacityMult: 0.35,
    isHazard: true
  },
  bio_sludge: {
    key: 'bio_sludge',
    label: 'Hazard: Biohazard / Toxic Sludge',
    shortLabel: 'Bio',
    footingLabel: 'Contaminated Waste Bog',
    color: '#4d7c0f',
    fillOpacity: 0.50,
    strokeAccent: '#a3e635',
    defaultRadiusM: 2.5,
    moveMult: 0.50,
    meleeHitModPct: -12,
    meleeDefModPct: -15,
    meleeDodgePenAdd: 8,
    meleePowerMult: 0.84,
    meleeWindupMult: 1.06,
    meleeReactAddSec: 0.05,
    concealKappa: 0,
    irOpacityMult: 0,
    isHazard: true
  }
};

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

export function normalizeTerrainFeaturesList(rawList) {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .filter((t) => t && typeof t === 'object' && Array.isArray(t.pts) && t.pts.length > 0)
    .map((t, idx) => {
      const type = TERRAIN_PRESETS[t.type] ? t.type : 'mud';
      const preset = TERRAIN_PRESETS[type];
      const radiusM = Number.isFinite(t.radiusM) ? clamp(t.radiusM, 0.5, 15.0) : preset.defaultRadiusM;
      const pts = t.pts
        .filter((p) => p && Number.isFinite(p.xM) && Number.isFinite(p.yM))
        .map((p) => ({ xM: Math.round(p.xM * 100) / 100, yM: Math.round(p.yM * 100) / 100 }));
      return {
        id: t.id || ('ter_' + (idx + 1) + '_' + Math.random().toString(36).slice(2, 6)),
        type,
        label: String(t.label || preset.shortLabel),
        radiusM: Math.round(radiusM * 100) / 100,
        pts: pts.length > 0 ? pts : [{ xM: 0, yM: 0 }],
        hazardAgent: t.hazardAgent || preset.defaultHazardAgent || null,
        hazardIntensity: Number.isFinite(Number(t.hazardIntensity)) ? clamp(Number(t.hazardIntensity), 0.05, 1.0) : (preset.defaultHazardIntensity || null),
        hazardVoltageV: Number.isFinite(Number(t.hazardVoltageV)) ? clamp(Number(t.hazardVoltageV), 12, 50000) : (preset.defaultHazardVoltageV || null),
        hazardDoseGyHr: Number.isFinite(Number(t.hazardDoseGyHr)) ? clamp(Number(t.hazardDoseGyHr), 0.01, 500) : (preset.defaultHazardDoseGyHr || null)
      };
    });
}

function distSqToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-8) {
    const ox = px - ax;
    const oy = py - ay;
    return ox * ox + oy * oy;
  }
  const u = clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1);
  const cx = ax + u * dx;
  const cy = ay + u * dy;
  const ox = px - cx;
  const oy = py - cy;
  return ox * ox + oy * oy;
}

export function isPointInTerrainFeature(feat, xM, yM) {
  if (!feat || !Array.isArray(feat.pts) || feat.pts.length === 0) return false;
  const r = Math.max(0.25, feat.radiusM || 2.0);
  const rSq = r * r;
  if (feat.pts.length === 1) {
    const p = feat.pts[0];
    const dx = xM - p.xM;
    const dy = yM - p.yM;
    return dx * dx + dy * dy <= rSq;
  }
  for (let i = 0; i < feat.pts.length - 1; i++) {
    const a = feat.pts[i];
    const b = feat.pts[i + 1];
    if (distSqToSegment(xM, yM, a.xM, a.yM, b.xM, b.yM) <= rSq) {
      return true;
    }
  }
  return false;
}

/**
 * Evaluate effective surface terrain modifiers at world coordinates (xM, yM).
 * A road painted later overrides prior ground/mud beneath it; non-road obstacles
 * painted on top stack by worst movement/stability impediment + foliage concealment.
 */
export function evaluateTerrainAtPoint(terrainFeatures, xM, yM) {
  if (!Array.isArray(terrainFeatures) || terrainFeatures.length === 0) return null;
  const hits = [];
  for (const feat of terrainFeatures) {
    if (isPointInTerrainFeature(feat, xM, yM)) {
      hits.push(feat);
    }
  }
  if (hits.length === 0) return null;

  // Find latest road (a paved road clears mud/grass under it) and inspect any layers painted above that road
  let lastRoadIdx = -1;
  for (let i = hits.length - 1; i >= 0; i--) {
    if (hits[i].type === 'road') {
      lastRoadIdx = i;
      break;
    }
  }

  const effectiveHits = lastRoadIdx >= 0 ? hits.slice(lastRoadIdx) : hits;
  const topFeat = effectiveHits[effectiveHits.length - 1];
  const topPreset = TERRAIN_PRESETS[topFeat.type] || TERRAIN_PRESETS.mud;

  // If topmost feature is road and nothing was painted on top of it, return clean road boost
  if (effectiveHits.length === 1) {
    return Object.assign({}, topPreset, {
      featureId: topFeat.id,
      featureLabel: topFeat.label || topPreset.shortLabel
    });
  }

  // Combine multiple overlapping non-road features (e.g. bushes over mud, or rubble on a road)
  const nonRoad = effectiveHits.filter((h) => h.type !== 'road');
  const activeSet = nonRoad.length > 0 ? nonRoad : effectiveHits;
  let moveMult = 1.0;
  let meleeHitModPct = 0;
  let meleeDefModPct = 0;
  let meleeDodgePenAdd = 0;
  let meleePowerMult = 1.0;
  let meleeWindupMult = 1.0;
  let meleeReactAddSec = 0;
  let concealKappa = 0;
  let irOpacityMult = 0;
  let primaryPreset = topPreset;

  activeSet.forEach((f) => {
    const p = TERRAIN_PRESETS[f.type] || TERRAIN_PRESETS.mud;
    if (p.moveMult < moveMult) {
      moveMult = p.moveMult;
      primaryPreset = p;
    }
    meleeHitModPct = Math.min(meleeHitModPct, p.meleeHitModPct);
    meleeDefModPct = Math.min(meleeDefModPct, p.meleeDefModPct);
    meleeDodgePenAdd = Math.max(meleeDodgePenAdd, p.meleeDodgePenAdd);
    meleePowerMult = Math.min(meleePowerMult, p.meleePowerMult);
    meleeWindupMult = Math.max(meleeWindupMult, p.meleeWindupMult);
    meleeReactAddSec = Math.max(meleeReactAddSec, p.meleeReactAddSec);
    if (p.concealKappa > concealKappa) {
      concealKappa = p.concealKappa;
      irOpacityMult = p.irOpacityMult;
    }
  });

  const shortNames = [...new Set(activeSet.map((f) => TERRAIN_PRESETS[f.type]?.shortLabel || f.type))];
  const names = [...new Set(activeSet.map((f) => f.label || (TERRAIN_PRESETS[f.type]?.shortLabel || f.type)))];
  return {
    key: primaryPreset.key,
    label: primaryPreset.label,
    shortLabel: shortNames.join(' + '),
    footingLabel: primaryPreset.footingLabel,
    featureId: topFeat.id,
    featureLabel: names.join(' + '),
    moveMult,
    meleeHitModPct,
    meleeDefModPct,
    meleeDodgePenAdd,
    meleePowerMult,
    meleeWindupMult,
    meleeReactAddSec,
    concealKappa,
    irOpacityMult
  };
}

/**
 * Evaluate optical depth through leafy brush/foliage terrain along a 2D line segment.
 */
export function evaluateTerrainSightlineOpticalDepth(terrainFeatures, sx, sy, tx, ty, optic = null) {
  if (!Array.isArray(terrainFeatures) || terrainFeatures.length === 0) {
    return { opticalDepth: 0, hitFoliage: false };
  }
  const concealing = terrainFeatures.filter((f) => (TERRAIN_PRESETS[f.type]?.concealKappa || 0) > 0);
  if (concealing.length === 0) return { opticalDepth: 0, hitFoliage: false };

  const segLen = Math.hypot(tx - sx, ty - sy);
  if (segLen < 0.1) return { opticalDepth: 0, hitFoliage: false };

  const isThermal = optic?.band === 'lwir';
  const steps = Math.min(48, Math.max(16, Math.ceil(segLen / 0.8)));
  const ds = segLen / steps;
  let tau = 0;
  let hitFoliage = false;

  for (let i = 0; i < steps; i++) {
    const u = (i + 0.5) / steps;
    const px = sx + (tx - sx) * u;
    const py = sy + (ty - sy) * u;
    let bestKappa = 0;
    for (const f of concealing) {
      if (isPointInTerrainFeature(f, px, py)) {
        const p = TERRAIN_PRESETS[f.type];
        const k = isThermal ? p.concealKappa * (p.irOpacityMult ?? 0.6) : p.concealKappa;
        if (k > bestKappa) bestKappa = k;
      }
    }
    if (bestKappa > 0) {
      hitFoliage = true;
      tau += bestKappa * ds;
    }
  }

  return { opticalDepth: tau, hitFoliage };
}
