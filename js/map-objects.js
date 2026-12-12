/**
 * Combat Tactical Map Objects & Vehicle Chase Map Objects + Live Traffic Engine (zero DOM).
 * Provides natural foliage/rocks/trees, camp gear, interior furniture, industrial containers,
 * static vehicle cover, and highway-scale Chase Map props & live multi-lane traffic simulation.
 */

import { COVER_MATERIALS } from './terminal.js';
import { ROAD_PRESETS, getSeededRoadNetwork, sampleRoadPoseAtY } from './vehicle-map.js';
import { VEHICLE_ARCHETYPES, normalizeAngleDeg, shortestAngleDiffDeg } from './vehicles.js';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function round1(v) {
  return Math.round((Number(v) || 0) * 10) / 10;
}

function round2(v) {
  return Math.round((Number(v) || 0) * 100) / 100;
}

// ---------------------------------------------------------------------------
// 1. TACTICAL COMBAT MAP OBJECT PRESETS
// ---------------------------------------------------------------------------

export const MAP_OBJECT_CATEGORIES = [
  { key: 'natural', label: 'Natural (Trees, Bushes, Rocks)' },
  { key: 'camp', label: 'Camp & Fortification' },
  { key: 'furniture', label: 'Furniture & Interior' },
  { key: 'containers', label: 'Chests, Crates & Barriers' },
  { key: 'vehicles', label: 'Parked Vehicles & Wrecks' }
];

export const MAP_OBJECT_PRESETS = {
  // --- Natural ---
  tree_oak: {
    key: 'tree_oak',
    category: 'natural',
    label: 'Hardwood Tree (Oak / Maple)',
    shortLabel: 'Oak Tree',
    shape: 'circle',
    radiusM: 0.38,
    canopyRadiusM: 2.6,
    heightM: 2.40,
    solid: true,
    blocksMove: true,
    material: 'hardwood',
    thicknessMm: 380,
    concealKappa: 0.24,
    irOpacityMult: 0.72,
    moveMult: 0.85,
    color: '#6b4c30',
    accentColor: '#2d6a36'
  },
  tree_pine: {
    key: 'tree_pine',
    category: 'natural',
    label: 'Evergreen Pine / Conifer',
    shortLabel: 'Pine Tree',
    shape: 'circle',
    radiusM: 0.30,
    canopyRadiusM: 2.1,
    heightM: 2.40,
    solid: true,
    blocksMove: true,
    material: 'softwood',
    thicknessMm: 300,
    concealKappa: 0.34,
    irOpacityMult: 0.78,
    moveMult: 0.75,
    color: '#7c5a3a',
    accentColor: '#1f5434'
  },
  bush_dense: {
    key: 'bush_dense',
    category: 'natural',
    label: 'Dense Scrub / Hedgerow Bush',
    shortLabel: 'Bush',
    shape: 'circle',
    radiusM: 1.15,
    canopyRadiusM: 1.15,
    heightM: 1.25,
    solid: false,
    blocksMove: false,
    material: 'softwood',
    thicknessMm: 8,
    concealKappa: 0.52,
    irOpacityMult: 0.70,
    moveMult: 0.56,
    color: '#3f6b24',
    accentColor: '#65a30d'
  },
  boulder: {
    key: 'boulder',
    category: 'natural',
    label: 'Granite Boulder',
    shortLabel: 'Boulder',
    shape: 'circle',
    radiusM: 1.05,
    heightM: 1.25,
    solid: true,
    blocksMove: true,
    material: 'concrete',
    thicknessMm: 950,
    concealKappa: 0,
    color: '#64748b',
    accentColor: '#94a3b8'
  },
  log_fallen: {
    key: 'log_fallen',
    category: 'natural',
    label: 'Fallen Timber Log',
    shortLabel: 'Fallen Log',
    shape: 'rect',
    widthM: 3.4,
    depthM: 0.52,
    heightM: 0.52,
    solid: true,
    blocksMove: false,
    material: 'softwood',
    thicknessMm: 420,
    concealKappa: 0,
    color: '#7c5832',
    accentColor: '#a17a4d'
  },

  // --- Camp & Field ---
  campfire: {
    key: 'campfire',
    category: 'camp',
    label: 'Campfire / Fire Pit',
    shortLabel: 'Campfire',
    shape: 'circle',
    radiusM: 0.55,
    heightM: 0.30,
    solid: false,
    blocksMove: false,
    isHeatSource: true,
    defaultLit: true,
    heatFluxKwM2: 46,
    burnRadiusM: 0.70,
    warmRadiusM: 3.5,
    material: 'sandbag',
    thicknessMm: 80,
    concealKappa: 0,
    color: '#ea580c',
    accentColor: '#fbbf24'
  },
  tent_field: {
    key: 'tent_field',
    category: 'camp',
    label: 'Canvas Field Tent',
    shortLabel: 'Tent',
    shape: 'rect',
    widthM: 3.2,
    depthM: 2.3,
    heightM: 1.95,
    solid: true,
    blocksMove: false,
    material: 'drywall',
    thicknessMm: 4,
    concealKappa: 1.60,
    irOpacityMult: 0.85,
    color: '#6b7048',
    accentColor: '#969c6c'
  },
  sandbag_nest: {
    key: 'sandbag_nest',
    category: 'camp',
    label: 'Sandbag Emplacement',
    shortLabel: 'Sandbags',
    shape: 'rect',
    widthM: 2.4,
    depthM: 0.72,
    heightM: 1.10,
    solid: true,
    blocksMove: true,
    material: 'sandbag',
    thicknessMm: 340,
    concealKappa: 0,
    color: '#b59f6b',
    accentColor: '#d4be8a'
  },

  // --- Furniture & Interior ---
  table_wood: {
    key: 'table_wood',
    category: 'furniture',
    label: 'Heavy Oak Table',
    shortLabel: 'Table',
    shape: 'rect',
    widthM: 1.85,
    depthM: 0.90,
    heightM: 0.78,
    flippedHeightM: 1.12,
    flippable: true,
    solid: true,
    blocksMove: false,
    material: 'hardwood',
    thicknessMm: 45,
    concealKappa: 0,
    color: '#7c5832',
    accentColor: '#a67c52'
  },
  desk_steel: {
    key: 'desk_steel',
    category: 'furniture',
    label: 'Steel Desk / Counter',
    shortLabel: 'Steel Desk',
    shape: 'rect',
    widthM: 1.65,
    depthM: 0.80,
    heightM: 0.76,
    flippedHeightM: 1.05,
    flippable: true,
    solid: true,
    blocksMove: true,
    material: 'mild_steel',
    thicknessMm: 3.0,
    concealKappa: 0,
    color: '#475569',
    accentColor: '#7b8ea3'
  },
  sofa_couch: {
    key: 'sofa_couch',
    category: 'furniture',
    label: 'Sofa / Lounge Couch',
    shortLabel: 'Sofa',
    shape: 'rect',
    widthM: 2.15,
    depthM: 0.95,
    heightM: 0.82,
    solid: true,
    blocksMove: true,
    material: 'softwood',
    thicknessMm: 75,
    concealKappa: 0,
    color: '#5b4b63',
    accentColor: '#826e8d'
  },
  bookshelf: {
    key: 'bookshelf',
    category: 'furniture',
    label: 'Bookshelf / Filing Cabinet',
    shortLabel: 'Cabinet',
    shape: 'rect',
    widthM: 1.45,
    depthM: 0.48,
    heightM: 1.95,
    solid: true,
    blocksMove: true,
    material: 'hardwood',
    thicknessMm: 165,
    concealKappa: 0,
    color: '#6b4c30',
    accentColor: '#9c7853'
  },
  bed_frame: {
    key: 'bed_frame',
    category: 'furniture',
    label: 'Bed / Barracks Cot',
    shortLabel: 'Bed',
    shape: 'rect',
    widthM: 2.05,
    depthM: 1.35,
    heightM: 0.62,
    solid: true,
    blocksMove: false,
    material: 'softwood',
    thicknessMm: 60,
    concealKappa: 0,
    color: '#4e5d6c',
    accentColor: '#cbd5e1'
  },

  // --- Containers & Industrial ---
  chest_wood: {
    key: 'chest_wood',
    category: 'containers',
    label: 'Wooden Chest / Supply Box',
    shortLabel: 'Chest',
    shape: 'rect',
    widthM: 1.15,
    depthM: 0.65,
    heightM: 0.60,
    solid: true,
    blocksMove: false,
    material: 'hardwood',
    thicknessMm: 45,
    concealKappa: 0,
    color: '#855830',
    accentColor: '#d99b38'
  },
  crate_metal: {
    key: 'crate_metal',
    category: 'containers',
    label: 'Steel Cargo Crate / Footlocker',
    shortLabel: 'Steel Crate',
    shape: 'rect',
    widthM: 1.30,
    depthM: 0.95,
    heightM: 0.98,
    solid: true,
    blocksMove: true,
    material: 'mild_steel',
    thicknessMm: 4.5,
    concealKappa: 0,
    color: '#4b5563',
    accentColor: '#94a3b8'
  },
  drum_fuel: {
    key: 'drum_fuel',
    category: 'containers',
    label: '55-Gal Fuel / Metal Drum',
    shortLabel: 'Fuel Drum',
    shape: 'circle',
    radiusM: 0.34,
    heightM: 0.90,
    solid: true,
    blocksMove: true,
    material: 'mild_steel',
    thicknessMm: 2.5,
    concealKappa: 0,
    color: '#991b1b',
    accentColor: '#ef4444'
  },
  jersey_barrier: {
    key: 'jersey_barrier',
    category: 'containers',
    label: 'Concrete Jersey Barrier',
    shortLabel: 'Jersey Barrier',
    shape: 'rect',
    widthM: 2.8,
    depthM: 0.65,
    heightM: 1.05,
    solid: true,
    blocksMove: true,
    material: 'concrete',
    thicknessMm: 420,
    concealKappa: 0,
    color: '#6b7280',
    accentColor: '#cbd5e1'
  },

  // --- Static Vehicles & Wrecks ---
  car_sedan: {
    key: 'car_sedan',
    category: 'vehicles',
    label: 'Parked Sedan / Coupe',
    shortLabel: 'Sedan',
    shape: 'rect',
    widthM: 1.84,
    depthM: 4.65,
    heightM: 1.40,
    solid: true,
    blocksMove: true,
    material: 'car_door',
    thicknessMm: 5.5,
    concealKappa: 0,
    color: '#3b4b5e',
    accentColor: '#67a4c4'
  },
  pickup_truck: {
    key: 'pickup_truck',
    category: 'vehicles',
    label: 'Parked Pickup / Technical',
    shortLabel: 'Pickup',
    shape: 'rect',
    widthM: 1.98,
    depthM: 5.30,
    heightM: 1.78,
    solid: true,
    blocksMove: true,
    material: 'car_door',
    thicknessMm: 6.5,
    concealKappa: 0,
    color: '#4a5568',
    accentColor: '#67a4c4'
  },
  van_boxtruck: {
    key: 'van_boxtruck',
    category: 'vehicles',
    label: 'Box Van / Delivery Truck',
    shortLabel: 'Box Van',
    shape: 'rect',
    widthM: 2.20,
    depthM: 6.10,
    heightM: 2.50,
    solid: true,
    blocksMove: true,
    material: 'car_door',
    thicknessMm: 4.5,
    concealKappa: 0,
    color: '#526070',
    accentColor: '#94a3b8'
  },
  apc_wreck: {
    key: 'apc_wreck',
    category: 'vehicles',
    label: 'Disabled APC / Armored Wreck',
    shortLabel: 'APC Wreck',
    shape: 'rect',
    widthM: 2.74,
    depthM: 6.90,
    heightM: 2.20,
    solid: true,
    blocksMove: true,
    material: 'rha_steel',
    thicknessMm: 24.0,
    concealKappa: 0,
    color: '#3f4a3c',
    accentColor: '#7c8a6e'
  }
};

export function normalizeMapObject(raw, idx = 0) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const preset = MAP_OBJECT_PRESETS[o.preset] || MAP_OBJECT_PRESETS.crate_metal;
  const integrityPct = clamp(round1(Number.isFinite(Number(o.integrityPct)) ? Number(o.integrityPct) : 100), 0, 100);
  const scale = clamp(Number(o.scale) || 1.0, 0.4, 3.0);
  const flipped = Boolean(o.flipped && preset.flippable);
  const baseH = flipped && preset.flippedHeightM ? preset.flippedHeightM : preset.heightM;
  return {
    id: String(o.id || `mobj_${idx + 1}`),
    preset: preset.key,
    label: String(o.label || preset.label),
    xM: Number.isFinite(Number(o.xM)) ? Number(o.xM) : 0,
    yM: Number.isFinite(Number(o.yM)) ? Number(o.yM) : 0,
    rotationDeg: normalizeAngleDeg(Number.isFinite(Number(o.rotationDeg)) ? Number(o.rotationDeg) : 0),
    scale,
    shape: preset.shape,
    radiusM: round2((Number(o.radiusM) || preset.radiusM || 0.8) * (Number(o.radiusM) ? 1 : scale)),
    canopyRadiusM: preset.canopyRadiusM ? round2(preset.canopyRadiusM * scale) : 0,
    widthM: round2((Number(o.widthM) || preset.widthM || 1.2) * (Number(o.widthM) ? 1 : scale)),
    depthM: round2((Number(o.depthM) || preset.depthM || 1.2) * (Number(o.depthM) ? 1 : scale)),
    heightM: Number.isFinite(Number(o.heightM)) ? Math.max(0.15, Number(o.heightM)) : round2(baseH * scale),
    material: o.material && COVER_MATERIALS[o.material] ? o.material : preset.material,
    thicknessMm: Number.isFinite(Number(o.thicknessMm)) ? Math.max(0.5, Number(o.thicknessMm)) : preset.thicknessMm,
    solid: o.solid !== undefined ? Boolean(o.solid) : preset.solid,
    lit: o.lit !== undefined ? Boolean(o.lit) : Boolean(preset.defaultLit),
    flipped,
    integrityPct,
    destroyed: Boolean(o.destroyed || integrityPct <= 0)
  };
}

export function getEffectiveMapObjectParams(obj) {
  const preset = MAP_OBJECT_PRESETS[obj?.preset] || MAP_OBJECT_PRESETS.crate_metal;
  const mat = COVER_MATERIALS[obj?.material] || COVER_MATERIALS[preset.material] || COVER_MATERIALS.concrete;
  const pct = clamp(Number.isFinite(Number(obj?.integrityPct)) ? Number(obj.integrityPct) : 100, 0, 100);
  const scale = clamp(Number(obj?.scale) || 1.0, 0.4, 3.0);
  const destroyed = Boolean(obj?.destroyed || pct <= 0);

  let effHeightM = Number.isFinite(Number(obj?.heightM)) ? Number(obj.heightM) : (preset.heightM * scale);
  if (obj?.flipped && preset.flippedHeightM && !Number.isFinite(Number(obj?.heightM))) {
    effHeightM = preset.flippedHeightM * scale;
  }
  if (pct <= 35 && effHeightM > 0.5) effHeightM *= 0.65;
  const baseThk = Number.isFinite(Number(obj?.thicknessMm)) ? Number(obj.thicknessMm) : preset.thicknessMm;
  const effThicknessMm = Math.max(1.0, round1(baseThk * (0.28 + 0.72 * (pct / 100))));

  let effTier = 'low';
  if (effHeightM >= 1.65) effTier = 'high';
  else if (effHeightM >= 0.75) effTier = 'medium';

  return {
    preset,
    material: obj?.material || preset.material,
    materialSpec: mat,
    effHeightM,
    effHeightTier: effTier,
    effThicknessMm,
    integrityPct: pct,
    destroyed
  };
}

/**
 * Intersect a 2D map ray S + u * (rdx, rdy) (u in (0, 1)) against a circle or oriented rectangle object.
 */
export function intersectMapObjectRay(sx, sy, rdx, rdy, rayLen, obj) {
  if (!obj || obj.destroyed || (obj.integrityPct ?? 100) <= 0) return null;
  const eff = getEffectiveMapObjectParams(obj);
  if (!obj.solid && eff.preset.concealKappa <= 0) return null;
  if (!obj.solid) return null;

  if (obj.shape === 'circle') {
    const cx = obj.xM || 0;
    const cy = obj.yM || 0;
    const r = Math.max(0.1, obj.radiusM || 0.5);
    const fx = sx - cx;
    const fy = sy - cy;
    const a = rdx * rdx + rdy * rdy;
    if (a < 1e-8) return null;
    const b = 2 * (fx * rdx + fy * rdy);
    const c = fx * fx + fy * fy - r * r;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return null;
    const sd = Math.sqrt(disc);
    const u1 = (-b - sd) / (2 * a);
    const u2 = (-b + sd) / (2 * a);
    const u = u1 > 0.005 ? u1 : (u2 > 0.005 ? u2 : -1);
    if (u <= 0.005 || u >= 0.995) return null;
    const hx = sx + u * rdx;
    const hy = sy + u * rdy;
    const nx = (hx - cx) / r;
    const ny = (hy - cy) / r;
    const cosInc = clamp(Math.abs((rdx / rayLen) * nx + (rdy / rayLen) * ny), 0.1, 1);
    const obliq = (Math.acos(cosInc) * RAD_TO_DEG);
    // Chord length scaling for solid cylindrical cover vs thin shell (drums)
    const chordM = Math.max(0.05, ((u2 - Math.max(0, u1)) * rayLen));
    const effThk = eff.preset.key === 'drum_fuel'
      ? eff.effThicknessMm
      : Math.min(eff.effThicknessMm, Math.round(chordM * 1000));
    return {
      objectId: obj.id,
      u,
      distanceM: u * rayLen,
      hitXM: hx,
      hitYM: hy,
      obliquityDeg: obliq,
      coverHeightM: eff.effHeightM,
      thicknessMm: effThk,
      heightTier: eff.effHeightTier,
      material: eff.material,
      label: obj.label || eff.preset.label
    };
  }

  // Oriented Bounding Box (OBB) rotated by obj.rotationDeg (0 deg = North/+Y forward axis matching vehicles)
  const rad = (obj.rotationDeg || 0) * DEG_TO_RAD;
  const sinR = Math.sin(rad);
  const cosR = Math.cos(rad);
  const hw = Math.max(0.15, (obj.widthM || 1.2) * 0.5);
  const hd = Math.max(0.15, (obj.depthM || 1.2) * 0.5);

  const relSx = sx - (obj.xM || 0);
  const relSy = sy - (obj.yM || 0);
  // Local frame: localX = right axis, localY = forward nose (+Y at rot=0)
  const lsx = relSx * cosR - relSy * sinR;
  const lsy = relSx * sinR + relSy * cosR;
  const ldx = rdx * cosR - rdy * sinR;
  const ldy = rdx * sinR + rdy * cosR;

  let tMin = 0.005;
  let tMax = 0.995;
  let hitNormalLocal = [1, 0];

  if (Math.abs(ldx) < 1e-8) {
    if (lsx < -hw || lsx > hw) return null;
  } else {
    let t1 = (-hw - lsx) / ldx;
    let t2 = (hw - lsx) / ldx;
    let n1 = [-1, 0];
    if (t1 > t2) { [t1, t2] = [t2, t1]; n1 = [1, 0]; }
    if (t1 > tMin) { tMin = t1; hitNormalLocal = n1; }
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  if (Math.abs(ldy) < 1e-8) {
    if (lsy < -hd || lsy > hd) return null;
  } else {
    let t1 = (-hd - lsy) / ldy;
    let t2 = (hd - lsy) / ldy;
    let n1 = [0, -1];
    if (t1 > t2) { [t1, t2] = [t2, t1]; n1 = [0, 1]; }
    if (t1 > tMin) { tMin = t1; hitNormalLocal = n1; }
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  if (tMin <= 0.005 || tMin >= 0.995) return null;
  const cosInc = clamp(Math.abs((ldx / rayLen) * hitNormalLocal[0] + (ldy / rayLen) * hitNormalLocal[1]), 0.1, 1);
  return {
    objectId: obj.id,
    u: tMin,
    distanceM: tMin * rayLen,
    hitXM: sx + tMin * rdx,
    hitYM: sy + tMin * rdy,
    obliquityDeg: Math.acos(cosInc) * RAD_TO_DEG,
    coverHeightM: eff.effHeightM,
    thicknessMm: eff.effThicknessMm,
    heightTier: eff.effHeightTier,
    material: eff.material,
    label: obj.label || eff.preset.label
  };
}

/**
 * Beer-Lambert optical concealment through tree canopies, bushes & canvas tents.
 */
export function evaluateMapObjectsSightlineOpticalDepth(objects = [], sx, sy, tx, ty, optic = null) {
  if (!Array.isArray(objects) || objects.length === 0) return { opticalDepth: 0, hitFoliage: false };
  const dx = tx - sx;
  const dy = ty - sy;
  const segLen = Math.hypot(dx, dy);
  if (segLen < 0.2) return { opticalDepth: 0, hitFoliage: false };

  const conceals = objects.filter((o) => {
    if (!o || o.destroyed) return false;
    const pr = MAP_OBJECT_PRESETS[o.preset];
    return pr && (pr.concealKappa || 0) > 0;
  });
  if (conceals.length === 0) return { opticalDepth: 0, hitFoliage: false };

  const steps = Math.min(40, Math.max(12, Math.ceil(segLen * 1.5)));
  const ds = segLen / steps;
  let opticalDepth = 0;
  let hitFoliage = false;

  for (let i = 0; i < steps; i++) {
    const u = (i + 0.5) / steps;
    const px = sx + dx * u;
    const py = sy + dy * u;
    let bestK = 0;
    for (const o of conceals) {
      const pr = MAP_OBJECT_PRESETS[o.preset];
      let inside = false;
      if (o.shape === 'circle') {
        const cr = o.canopyRadiusM || o.radiusM || 1.2;
        inside = Math.hypot(px - (o.xM || 0), py - (o.yM || 0)) <= cr;
      } else {
        const rad = (o.rotationDeg || 0) * DEG_TO_RAD;
        const rx = px - (o.xM || 0);
        const ry = py - (o.yM || 0);
        const lx = rx * Math.cos(rad) - ry * Math.sin(rad);
        const ly = rx * Math.sin(rad) + ry * Math.cos(rad);
        inside = Math.abs(lx) <= (o.widthM || 1) * 0.5 && Math.abs(ly) <= (o.depthM || 1) * 0.5;
      }
      if (inside) {
        let k = pr.concealKappa || 0.25;
        if (optic?.isThermal) k *= (pr.irOpacityMult ?? 0.65);
        if (k > bestK) bestK = k;
      }
    }
    if (bestK > 0) {
      hitFoliage = true;
      opticalDepth += bestK * ds;
    }
  }
  return { opticalDepth, hitFoliage };
}

/**
 * Evaluate movement multiplier & campfire contact hazard at `(xM, yM)`.
 */
export function evaluateMapObjectsAtPoint(objects = [], xM = 0, yM = 0) {
  if (!Array.isArray(objects) || objects.length === 0) return null;
  let moveMult = 1.0;
  let activeCampfire = null;
  let canopyLabel = null;

  for (const o of objects) {
    if (!o || o.destroyed) continue;
    const pr = MAP_OBJECT_PRESETS[o.preset];
    if (!pr) continue;
    const dist = Math.hypot(xM - (o.xM || 0), yM - (o.yM || 0));
    const checkR = o.canopyRadiusM || o.radiusM || 1.0;
    if (o.shape === 'circle' && dist <= checkR) {
      if (pr.moveMult && pr.moveMult < moveMult) {
        moveMult = pr.moveMult;
        canopyLabel = o.label || pr.shortLabel;
      }
      if (pr.isHeatSource && o.lit && dist <= Math.max(0.65, (o.radiusM || 0.55) * 1.15)) {
        activeCampfire = o;
      }
    }
  }
  if (moveMult === 1.0 && !activeCampfire && !canopyLabel) return null;
  return { moveMult, activeCampfire, canopyLabel };
}

export function applyCoverWearFromMapObjectShot(obj, impactEnergyJ = 0, perforated = false) {
  if (!obj || obj.destroyed) return false;
  const mat = COVER_MATERIALS[obj.material] || COVER_MATERIALS.concrete;
  const hardScale = mat.hard ? 2600 : 1200;
  const pctLoss = clamp(((impactEnergyJ || 120) / hardScale) * (perforated ? 1.0 : 0.45), 0.5, 22);
  obj.integrityPct = clamp(round1((obj.integrityPct ?? 100) - pctLoss), 0, 100);
  if (obj.integrityPct <= 0) obj.destroyed = true;
  return true;
}

export function applyBlastDamageToMapObjects({ objects = [], explosive, detonationPos, computeOverpressureFn }) {
  const damaged = [];
  if (!Array.isArray(objects) || !explosive || !detonationPos || !computeOverpressureFn) return damaged;
  objects.forEach((o) => {
    if (!o || o.destroyed) return;
    const d = Math.hypot((o.xM || 0) - detonationPos.xM, (o.yM || 0) - detonationPos.yM);
    const kpa = computeOverpressureFn(explosive, detonationPos, Math.max(0.4, d));
    if (kpa < 18) return;
    const mat = COVER_MATERIALS[o.material] || COVER_MATERIALS.concrete;
    const thresh = mat.hard ? 240 : 75;
    const loss = clamp((kpa / thresh) * 85, 4, 100);
    o.integrityPct = clamp(round1((o.integrityPct ?? 100) - loss), 0, 100);
    if (o.integrityPct <= 0) o.destroyed = true;
    damaged.push({ id: o.id, label: o.label, integrityPct: o.integrityPct });
  });
  return damaged;
}


// ---------------------------------------------------------------------------
// 2. VEHICLE CHASE MAP OBJECT PRESETS
// ---------------------------------------------------------------------------

export const CHASE_OBJECT_PRESETS = {
  vobj_tree_clump: {
    key: 'vobj_tree_clump',
    label: 'Heavy Roadside Tree',
    shortLabel: 'Tree',
    shape: 'circle',
    radiusM: 2.2,
    solidRadiusM: 0.65,
    massKg: 4200,
    stiffnessKNm: 4200,
    heightM: 7.5,
    color: '#2d6a36',
    stroke: '#6b4c30'
  },
  vobj_bush: {
    key: 'vobj_bush',
    label: 'Roadside Scrub / Hedge',
    shortLabel: 'Scrub',
    shape: 'circle',
    radiusM: 3.0,
    solidRadiusM: 0,
    massKg: 65,
    stiffnessKNm: 90,
    heightM: 1.4,
    nonBlocking: true,
    color: '#4d7c0f',
    stroke: '#84cc16'
  },
  vobj_boulder: {
    key: 'vobj_boulder',
    label: 'Rockslide / Heavy Boulder',
    shortLabel: 'Boulder',
    shape: 'circle',
    radiusM: 1.8,
    solidRadiusM: 1.6,
    massKg: 5800,
    stiffnessKNm: 5400,
    heightM: 2.0,
    color: '#64748b',
    stroke: '#cbd5e1'
  },
  vobj_building: {
    key: 'vobj_building',
    label: 'Roadside Structure / Building',
    shortLabel: 'Building',
    shape: 'rect',
    widthM: 10.0,
    depthM: 8.0,
    massKg: 85000,
    stiffnessKNm: 12000,
    heightM: 6.0,
    color: '#334155',
    stroke: '#94a3b8'
  },
  vobj_light_pole: {
    key: 'vobj_light_pole',
    label: 'Streetlight / Utility Pole',
    shortLabel: 'Pole',
    shape: 'circle',
    radiusM: 0.55,
    solidRadiusM: 0.45,
    massKg: 360,
    stiffnessKNm: 1150,
    heightM: 8.0,
    color: '#64748b',
    stroke: '#e2e8f0'
  },
  vobj_wreck: {
    key: 'vobj_wreck',
    label: 'Abandoned Car Wreck',
    shortLabel: 'Wreck',
    shape: 'rect',
    widthM: 1.9,
    depthM: 4.7,
    massKg: 1480,
    stiffnessKNm: 1650,
    heightM: 1.45,
    color: '#52525b',
    stroke: '#f59e0b'
  },
  vobj_barrel_cluster: {
    key: 'vobj_barrel_cluster',
    label: 'Water Barrels / Construction Cones',
    shortLabel: 'Barrels',
    shape: 'circle',
    radiusM: 1.6,
    solidRadiusM: 1.2,
    massKg: 210,
    stiffnessKNm: 260,
    heightM: 1.0,
    color: '#ea580c',
    stroke: '#fdba74'
  },
  vobj_campfire: {
    key: 'vobj_campfire',
    label: 'Burning Debris / Road Flare',
    shortLabel: 'Fire / Flare',
    shape: 'circle',
    radiusM: 1.4,
    solidRadiusM: 0,
    massKg: 90,
    stiffnessKNm: 120,
    heightM: 0.5,
    nonBlocking: true,
    color: '#ef4444',
    stroke: '#fde047'
  }
};

export function normalizeChaseObject(raw, idx = 0) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const preset = CHASE_OBJECT_PRESETS[o.preset] || CHASE_OBJECT_PRESETS.vobj_tree_clump;
  const integrityPct = clamp(round1(Number.isFinite(Number(o.integrityPct)) ? Number(o.integrityPct) : 100), 0, 100);
  const scale = clamp(Number(o.scale) || 1.0, 0.4, 4.0);
  return {
    id: String(o.id || `vcobj_${idx + 1}`),
    preset: preset.key,
    label: String(o.label || preset.label),
    shape: preset.shape,
    xM: Number.isFinite(Number(o.xM)) ? Number(o.xM) : 0,
    yM: Number.isFinite(Number(o.yM)) ? Number(o.yM) : 0,
    rotationDeg: normalizeAngleDeg(Number.isFinite(Number(o.rotationDeg)) ? Number(o.rotationDeg) : 0),
    scale,
    radiusM: round2((preset.radiusM || 1.5) * scale),
    solidRadiusM: preset.nonBlocking ? 0 : round2((preset.solidRadiusM || 1.2) * scale),
    widthM: Number.isFinite(Number(o.widthM)) && Number(o.widthM) >= 1.2 ? Math.min(48, round2(Number(o.widthM))) : round2((preset.widthM || 4.0) * scale),
    depthM: Number.isFinite(Number(o.depthM)) && Number(o.depthM) >= 1.2 ? Math.min(48, round2(Number(o.depthM))) : round2((preset.depthM || 4.0) * scale),
    massKg: Math.max(40, Number(o.massKg) || Math.round(preset.massKg * scale)),
    stiffnessKNm: Math.max(60, Number(o.stiffnessKNm) || preset.stiffnessKNm),
    heightM: preset.heightM,
    nonBlocking: Boolean(preset.nonBlocking),
    generated: Boolean(o.generated),
    integrityPct,
    destroyed: Boolean(o.destroyed || integrityPct <= 5)
  };
}

export function detectVehicleChaseObjectCollision(vehicle, chaseObjects = [], prevPos = null) {
  if (!vehicle || !Array.isArray(chaseObjects) || chaseObjects.length === 0) return null;
  const vehArch = VEHICLE_ARCHETYPES[vehicle.archetypeKey] || VEHICLE_ARCHETYPES.civ_sedan;
  const vehRad = Math.max(vehArch.widthM, vehArch.lengthM * 0.52) * 0.52;
  const vx = vehicle.pos?.xM || 0;
  const vy = vehicle.pos?.yM || 0;
  const px = prevPos?.xM ?? vx;
  const py = prevPos?.yM ?? vy;
  const midX = (vx + px) * 0.5;
  const midY = (vy + py) * 0.5;

  for (const obj of chaseObjects) {
    if (!obj || obj.destroyed || obj.nonBlocking || (obj.integrityPct ?? 100) <= 5) continue;
    const objRad = obj.shape === 'circle'
      ? Math.max(0.3, obj.solidRadiusM || obj.radiusM || 1.0)
      : Math.max(obj.widthM, obj.depthM) * 0.48;
    const dEnd = Math.hypot(vx - obj.xM, vy - obj.yM);
    const dMid = Math.hypot(midX - obj.xM, midY - obj.yM);
    if (Math.min(dEnd, dMid) <= vehRad + objRad) {
      return { hit: true, obj, distM: Math.min(dEnd, dMid), impactAngleDeg: 18 };
    }
  }
  return null;
}


// ---------------------------------------------------------------------------
// 3. LIVE ROAD TRAFFIC ENGINE
// ---------------------------------------------------------------------------

export const TRAFFIC_DENSITY_PRESETS = {
  off: { key: 'off', label: 'Off', count: 0 },
  light: { key: 'light', label: 'Light (4)', count: 4 },
  moderate: { key: 'moderate', label: 'Moderate (8)', count: 8 },
  heavy: { key: 'heavy', label: 'Heavy (14)', count: 14 }
};

export const TRAFFIC_FLOW_MODES = {
  two_way: { key: 'two_way', label: 'Two-Way Flow' },
  same_dir: { key: 'same_dir', label: 'One-Way Pack' },
  gridlock: { key: 'gridlock', label: 'Slow / Gridlock' }
};

const TRAFFIC_ARCH_WEIGHTED = [
  'civ_sedan', 'civ_sedan', 'civ_sedan',
  'civ_wagon', 'civ_suv', 'civ_suv',
  'civ_pickup', 'civ_coupe', 'civ_truck', 'civ_moto'
];

export function normalizeTrafficVehicle(raw, idx = 0) {
  const t = raw && typeof raw === 'object' ? raw : {};
  const arch = VEHICLE_ARCHETYPES[t.archetypeKey] || VEHICLE_ARCHETYPES.civ_sedan;
  const integrityPct = clamp(round1(Number.isFinite(Number(t.integrityPct)) ? Number(t.integrityPct) : 100), 0, 100);
  return {
    id: String(t.id || `trf_${idx + 1}`),
    label: String(t.label || `Traffic ${arch.shortLabel || arch.label}`),
    archetypeKey: arch.key,
    xM: Number.isFinite(Number(t.xM)) ? Number(t.xM) : 0,
    yM: Number.isFinite(Number(t.yM)) ? Number(t.yM) : 0,
    facingDeg: normalizeAngleDeg(Number.isFinite(Number(t.facingDeg)) ? Number(t.facingDeg) : 0),
    dirSign: t.dirSign === -1 ? -1 : 1,
    axis: t.axis === 'ew' ? 'ew' : 'ns',
    carriageway: t.carriageway === 'south' ? 'south' : 'north',
    segId: t.segId || null,
    segT: Number.isFinite(Number(t.segT)) ? clamp(Number(t.segT), 0, 1) : 0,
    roadCoordM: Number.isFinite(Number(t.roadCoordM)) ? Number(t.roadCoordM) : 0,
    laneOffsetM: Number.isFinite(Number(t.laneOffsetM)) ? Number(t.laneOffsetM) : 2.6,
    cruiseKmh: clamp(Number(t.cruiseKmh) || 75, 0, 160),
    speedMs: Number.isFinite(Number(t.speedMs)) ? Number(t.speedMs) : ((Number(t.cruiseKmh) || 75) / 3.6),
    integrityPct,
    damaged: Boolean(t.damaged || integrityPct <= 35)
  };
}

/**
 * Populate a spread of ambient traffic vehicles along the current road near the chase centroid.
 */
export function populateTrafficPack({
  roadKey = 'highway_sweep',
  densityKey = 'moderate',
  flowMode = 'two_way',
  cruiseKmh = 75,
  centerXM = 0,
  centerYM = 0,
  mapSeed = 'sector-01',
  spanM = 460
} = {}) {
  const den = TRAFFIC_DENSITY_PRESETS[densityKey] || TRAFFIC_DENSITY_PRESETS.moderate;
  if (den.count <= 0) return [];
  const preset = ROAD_PRESETS[roadKey] || ROAD_PRESETS.highway_sweep;
  const halfW = preset.roadWidthM > 0 ? preset.roadWidthM * 0.5 : 8.0;
  const laneMag = Math.max(2.0, halfW * 0.44);

  let net = null;
  let candidateSegs = [];
  if (preset.isNetwork) {
    net = getSeededRoadNetwork(preset.key, mapSeed);
    candidateSegs = net.segments
      .filter((s) => {
        if (s.lenM < 22) return false;
        const mx = (s.x1 + s.x2) * 0.5;
        const my = (s.y1 + s.y2) * 0.5;
        return Math.hypot(mx - centerXM, my - centerYM) <= 260;
      })
      .sort((a, b) => {
        const wa = a.kind === 'main' || a.kind === 'diagonal' ? 0 : 1;
        const wb = b.kind === 'main' || b.kind === 'diagonal' ? 0 : 1;
        if (wa !== wb) return wa - wb;
        return Math.hypot((a.x1 + a.x2) * 0.5 - centerXM, (a.y1 + a.y2) * 0.5 - centerYM) -
               Math.hypot((b.x1 + b.x2) * 0.5 - centerXM, (b.y1 + b.y2) * 0.5 - centerYM);
      });
    if (candidateSegs.length === 0) candidateSegs = net.segments.slice(0, 12);
  }

  const list = [];
  for (let i = 0; i < den.count; i++) {
    const archKey = TRAFFIC_ARCH_WEIGHTED[(i * 7 + 3) % TRAFFIC_ARCH_WEIGHTED.length];
    const arch = VEHICLE_ARCHETYPES[archKey] || VEHICLE_ARCHETYPES.civ_sedan;
    const isOpposite = flowMode === 'two_way' && (i % 2 === 1);
    const dirSign = isOpposite ? -1 : 1;

    let xM = 0;
    let yM = 0;
    let facingDeg = 0;
    let laneOffsetM = laneMag;
    let carriageway = 'north';
    let segId = null;
    let segT = 0;

    if (preset.isNetwork && candidateSegs.length > 0) {
      const seg = candidateSegs[(i * 3 + 1) % candidateSegs.length];
      segId = seg.id;
      segT = clamp(0.22 + ((i * 0.37) % 0.56), 0.15, 0.85);
      const px = seg.x1 + (seg.x2 - seg.x1) * segT;
      const py = seg.y1 + (seg.y2 - seg.y1) * segT;
      const segLane = Math.max(1.4, seg.widthM * 0.24);
      laneOffsetM = isOpposite
        ? -segLane
        : (flowMode === 'same_dir' && i % 2 === 1 ? -segLane : segLane);
      const effDeg = dirSign < 0 ? normalizeAngleDeg(seg.angleDeg + 180) : seg.angleDeg;
      const effRad = effDeg * DEG_TO_RAD;
      // Right-of-travel offset for lane
      xM = px + Math.cos(effRad) * Math.abs(laneOffsetM);
      yM = py - Math.sin(effRad) * Math.abs(laneOffsetM);
      if (Math.hypot(xM - centerXM, yM - centerYM) < 20) {
        segT = segT < 0.5 ? 0.82 : 0.18;
        const nx = seg.x1 + (seg.x2 - seg.x1) * segT;
        const ny = seg.y1 + (seg.y2 - seg.y1) * segT;
        xM = nx + Math.cos(effRad) * Math.abs(laneOffsetM);
        yM = ny - Math.sin(effRad) * Math.abs(laneOffsetM);
      }
      facingDeg = effDeg;
    } else {
      const frac = (i + 0.5) / den.count;
      yM = centerYM - spanM * 0.42 + frac * spanM;
      if (Math.abs(yM - centerYM) < 22) yM += (yM >= centerYM ? 26 : -26);

      if (preset.hasOppositeCarriageway && flowMode === 'two_way') {
        carriageway = isOpposite ? 'south' : 'north';
        const cwHalf = ((carriageway === 'south' ? preset.parallelOppositeWidthM : preset.roadWidthM) || preset.roadWidthM) * 0.5;
        const cwLane = Math.max(1.8, cwHalf * 0.45);
        laneOffsetM = (Math.floor(i / 2) % 2 === 0) ? cwLane : -cwLane;
      } else {
        carriageway = 'north';
        laneOffsetM = isOpposite
          ? -laneMag
          : (flowMode === 'same_dir' && i % 2 === 1 ? -laneMag : laneMag);
      }

      const pose = sampleRoadPoseAtY(roadKey, yM, carriageway, mapSeed);
      const rad = pose.tangentDeg * DEG_TO_RAD;
      xM = pose.xM + Math.cos(rad) * laneOffsetM;
      facingDeg = normalizeAngleDeg(pose.tangentDeg + (dirSign < 0 ? 180 : 0));
    }

    const baseKmh = flowMode === 'gridlock' ? 14 : cruiseKmh;
    const variance = archKey === 'civ_truck' ? 0.84 : (0.90 + ((i % 5) * 0.05));
    const finalKmh = Math.round(clamp(baseKmh * variance, 8, 150));

    list.push(normalizeTrafficVehicle({
      id: `trf_${Date.now().toString(36).slice(-4)}_${i + 1}`,
      label: `Civilian ${arch.label.split(' ')[0]}`,
      archetypeKey: arch.key,
      xM: round2(xM),
      yM: round2(yM),
      facingDeg: round1(facingDeg),
      dirSign,
      carriageway,
      segId,
      segT: round2(segT),
      laneOffsetM: round2(laneOffsetM),
      cruiseKmh: finalKmh,
      speedMs: round2(finalKmh / 3.6),
      integrityPct: 100,
      damaged: false
    }, i));
  }
  return list;
}

/**
 * Step all ambient traffic vehicles forward along the roadway, respecting safe longitudinal headway,
 * turning through intersections on City/Town networks, and recycling cars near the chase bubble.
 */
export function stepTrafficVehicles(traffic = [], {
  roadKey = 'highway_sweep',
  focusXM = 0,
  focusYM = 0,
  mapSeed = 'sector-01',
  dtSec = 1.0,
  spanM = 480
} = {}) {
  if (!Array.isArray(traffic) || traffic.length === 0 || dtSec <= 0) return [];
  const preset = ROAD_PRESETS[roadKey] || ROAD_PRESETS.highway_sweep;
  const net = preset.isNetwork ? getSeededRoadNetwork(preset.key, mapSeed) : null;
  const segById = net ? new Map(net.segments.map((s) => [s.id, s])) : null;
  const subDt = 0.25;
  const steps = Math.max(1, Math.ceil(dtSec / subDt));
  const h = dtSec / steps;

  let cur = traffic.map((t) => ({ ...t }));
  for (let s = 0; s < steps; s++) {
    for (let i = 0; i < cur.length; i++) {
      const t = cur[i];
      if (t.damaged || t.integrityPct <= 35) {
        t.speedMs = Math.max(0, t.speedMs - 5.5 * h);
        const rad = (t.facingDeg || 0) * DEG_TO_RAD;
        t.xM = round2(t.xM + Math.sin(rad) * t.speedMs * h);
        t.yM = round2(t.yM + Math.cos(rad) * t.speedMs * h);
        continue;
      }

      // Check headway to nearest traffic car ahead in same corridor & direction
      let targetSpeedMs = (t.cruiseKmh || 75) / 3.6;
      for (let j = 0; j < cur.length; j++) {
        if (i === j) continue;
        const other = cur[j];
        if (net && t.segId) {
          if (other.segId !== t.segId || other.dirSign !== t.dirSign) continue;
          const seg = segById.get(t.segId);
          if (!seg) continue;
          const fwdDist = ((other.segT || 0) - (t.segT || 0)) * seg.lenM * t.dirSign;
          if (fwdDist > 0 && fwdDist < 22) {
            targetSpeedMs = Math.min(targetSpeedMs, Math.max(0, (other.speedMs || 0) * (fwdDist < 10 ? 0.45 : 0.92)));
          }
          continue;
        }
        if (preset.hasOppositeCarriageway && (other.carriageway || 'north') !== (t.carriageway || 'north')) continue;
        if (other.dirSign !== t.dirSign || Math.abs((other.laneOffsetM || 0) - (t.laneOffsetM || 0)) > 1.8) continue;
        const fwdDist = (other.yM - t.yM) * t.dirSign;
        if (fwdDist > 0 && fwdDist < 22) {
          targetSpeedMs = Math.min(targetSpeedMs, Math.max(0, (other.speedMs || 0) * (fwdDist < 10 ? 0.45 : 0.92)));
        }
      }
      t.speedMs = t.speedMs + clamp(targetSpeedMs - t.speedMs, -6 * h, 3 * h);

      if (net && segById) {
        let seg = segById.get(t.segId) || net.segments[0];
        if (!seg) continue;
        t.segId = seg.id;
        t.segT = (t.segT || 0) + (t.dirSign * t.speedMs * h) / seg.lenM;
        if (t.segT > 1 || t.segT < 0) {
          const hitNodeId = t.segT > 1 ? seg.n2 : seg.n1;
          const options = (net.adjByNodeId.get(hitNodeId) || []).filter((e) => e.seg.id !== seg.id);
          if (options.length > 0) {
            // Prefer straightest continuing street at intersection (deterministic pick)
            const curRad = (t.dirSign > 0 ? seg.angleDeg : seg.angleDeg + 180) * DEG_TO_RAD;
            const cfx = Math.sin(curRad);
            const cfy = Math.cos(curRad);
            let bestOpt = options[0];
            let bestDot = -2;
            options.forEach((opt) => {
              const outDir = opt.atEnd === 1 ? 1 : -1;
              const oRad = (outDir > 0 ? opt.seg.angleDeg : opt.seg.angleDeg + 180) * DEG_TO_RAD;
              const dot = cfx * Math.sin(oRad) + cfy * Math.cos(oRad);
              if (dot > bestDot) {
                bestDot = dot;
                bestOpt = opt;
              }
            });
            seg = bestOpt.seg;
            t.segId = seg.id;
            t.dirSign = bestOpt.atEnd === 1 ? 1 : -1;
            t.segT = bestOpt.atEnd === 1 ? 0.04 : 0.96;
          } else {
            // Cul-de-sac / map boundary turnaround
            t.dirSign = -t.dirSign;
            t.segT = clamp(t.segT, 0.02, 0.98);
          }
        }
        const px = seg.x1 + (seg.x2 - seg.x1) * t.segT;
        const py = seg.y1 + (seg.y2 - seg.y1) * t.segT;
        const effDeg = t.dirSign < 0 ? normalizeAngleDeg(seg.angleDeg + 180) : seg.angleDeg;
        const effRad = effDeg * DEG_TO_RAD;
        const stLane = Math.max(1.4, seg.widthM * 0.24);
        t.xM = round2(px + Math.cos(effRad) * stLane);
        t.yM = round2(py - Math.sin(effRad) * stLane);
        t.facingDeg = round1(effDeg);
      } else if (preset.roadWidthM > 0) {
        t.yM += t.dirSign * t.speedMs * h;
        // Continuous highway recycling if car leaves chase bubble
        if (t.yM - focusYM > spanM * 0.58) t.yM = focusYM - spanM * 0.52;
        else if (focusYM - t.yM > spanM * 0.58) t.yM = focusYM + spanM * 0.52;

        const cw = preset.hasOppositeCarriageway && (t.carriageway === 'south' || t.dirSign === -1) ? 'south' : 'north';
        const pose = sampleRoadPoseAtY(roadKey, t.yM, cw, mapSeed);
        const rad = pose.tangentDeg * DEG_TO_RAD;
        t.xM = round2(pose.xM + Math.cos(rad) * (t.laneOffsetM || 2.5));
        t.yM = round2(t.yM);
        t.facingDeg = round1(normalizeAngleDeg(pose.tangentDeg + (t.dirSign < 0 ? 180 : 0)));
      } else {
        // Open desert flats straight cruise
        const rad = (t.facingDeg || 0) * DEG_TO_RAD;
        t.xM = round2(t.xM + Math.sin(rad) * t.speedMs * h);
        t.yM = round2(t.yM + Math.cos(rad) * t.speedMs * h);
      }
    }
  }
  return cur;
}

/**
 * Detect swept or endpoint collision between a fleet vehicle and any intact traffic car.
 */
export function detectVehicleTrafficCollision(vehicle, traffic = [], prevPos = null, prevTraffic = null) {
  if (!vehicle || !Array.isArray(traffic) || traffic.length === 0) return null;
  const vArch = VEHICLE_ARCHETYPES[vehicle.archetypeKey] || VEHICLE_ARCHETYPES.civ_sedan;
  const vx = vehicle.pos?.xM || 0;
  const vy = vehicle.pos?.yM || 0;
  const px = prevPos?.xM ?? vx;
  const py = prevPos?.yM ?? vy;
  const prevById = Array.isArray(prevTraffic)
    ? new Map(prevTraffic.map((pt) => [pt.id, pt]))
    : null;

  for (const t of traffic) {
    if (!t || t.integrityPct <= 10) continue;
    const tArch = VEHICLE_ARCHETYPES[t.archetypeKey] || VEHICLE_ARCHETYPES.civ_sedan;
    const hitDist = (vArch.widthM + tArch.widthM) * 0.48 + 0.35;
    const longDist = (vArch.lengthM + tArch.lengthM) * 0.36;
    const thresh = Math.max(hitDist, longDist * 0.68);
    const pt = prevById?.get(t.id);
    // Test continuous relative path between vehicle(0->1) and traffic(0->1)
    const ptx = pt ? pt.xM : t.xM;
    const pty = pt ? pt.yM : t.yM;
    const rx0 = px - ptx;
    const ry0 = py - pty;
    const rx1 = vx - t.xM;
    const ry1 = vy - t.yM;
    const rdx = rx1 - rx0;
    const rdy = ry1 - ry0;
    const len2 = rdx * rdx + rdy * rdy;
    const uStar = len2 > 1e-6 ? clamp(-(rx0 * rdx + ry0 * rdy) / len2, 0, 1) : 0;
    const dMin = Math.hypot(rx0 + uStar * rdx, ry0 + uStar * rdy);
    if (dMin <= thresh) {
      const relDeg = Math.abs(shortestAngleDiffDeg(vehicle.pos?.facingDeg || 0, t.facingDeg || 0));
      return {
        hit: true,
        traffic: t,
        arch: tArch,
        distM: dMin,
        impactAngleDeg: Math.round(Math.min(90, relDeg))
      };
    }
  }
  return null;
}

/**
 * Build a pseudo-obstacle evasion signal when a fleet vehicle approaches traffic in its lane.
 */
export function detectUpcomingTrafficEvasion(vehicle, traffic = [], roadKey = 'highway_sweep', mapSeed = 'sector-01', opts = {}) {
  if (!vehicle || !Array.isArray(traffic) || traffic.length === 0) return { evading: false, swerveSteer: null };
  const speed = Math.max(0, vehicle.vel?.vxFwdMs || 0);
  if (speed < 5) return { evading: false, swerveSteer: null };
  const lookScale = Math.max(0.25, Math.min(1.0, Number(opts?.lookAheadScale ?? 1.0)));
  const lookAhead = clamp(speed * 2.2 * lookScale, 8, 55);
  const rad = (vehicle.pos?.facingDeg || 0) * DEG_TO_RAD;
  const fx = Math.sin(rad);
  const fy = Math.cos(rad);
  const rx = Math.cos(rad);
  const ry = -Math.sin(rad);

  for (const t of traffic) {
    if (!t || t.integrityPct <= 10) continue;
    const dx = t.xM - vehicle.pos.xM;
    const dy = t.yM - vehicle.pos.yM;
    const fwd = dx * fx + dy * fy;
    const lat = dx * rx + dy * ry;
    if (fwd > 2.5 && fwd < lookAhead && Math.abs(lat) < 2.2) {
      if (ROAD_PRESETS[roadKey]?.isNetwork) {
        const sideSign = lat >= 0 ? -1 : 1;
        const steerAmt = sideSign * clamp(0.42 * (1 - fwd / lookAhead) + 0.14, 0.15, 0.55);
        return { evading: true, swerveSteer: steerAmt, trafficLabel: t.label };
      }
      // Nudge safely toward open opposite lane side inside road bounds
      const preset = ROAD_PRESETS[roadKey] || ROAD_PRESETS.highway_sweep;
      const cw = preset.hasOppositeCarriageway && (t.carriageway === 'south' || t.dirSign === -1) ? 'south' : 'north';
      const roadX = preset.roadWidthM > 0 ? sampleRoadPoseAtY(roadKey, t.yM, cw, mapSeed).xM : t.xM;
      const sideSign = t.xM > roadX ? -1 : 1;
      const steerAmt = sideSign * clamp(0.42 * (1 - fwd / lookAhead) + 0.14, 0.15, 0.55);
      return { evading: true, swerveSteer: steerAmt, trafficLabel: t.label };
    }
  }
  return { evading: false, swerveSteer: null };
}
