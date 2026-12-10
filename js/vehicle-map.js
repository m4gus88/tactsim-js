/**
 * Procedural Winding Roadway / Chase Geometry & 2D Scaled SVG Renderer for `Vehicles` Mode.
 */

import { VEHICLE_ARCHETYPES, getEffectiveVehicleSpec, SURFACE_TYPES, normalizeAngleDeg, shortestAngleDiffDeg } from './vehicles.js';
import { SVG_NS, createSvgEl } from './map/state.js';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export const CHASE_OBSTACLE_PRESETS = {
  jersey_barrier: { key: 'jersey_barrier', label: 'Concrete Jersey Barrier', massKg: 1850, stiffnessKNm: 3200, thicknessMm: 380, heightM: 1.05, color: '#94a3b8' },
  wooden_barricade: { key: 'wooden_barricade', label: 'Timber Roadblock / Gate', massKg: 320, stiffnessKNm: 420, thicknessMm: 140, heightM: 1.20, color: '#a17a4d' },
  steel_hedgehog: { key: 'steel_hedgehog', label: 'Steel Czech Hedgehog', massKg: 480, stiffnessKNm: 5800, thicknessMm: 180, heightM: 1.40, color: '#64748b' },
  brick_wall: { key: 'brick_wall', label: 'Masonry / Brick Wall', massKg: 6500, stiffnessKNm: 4400, thicknessMm: 260, heightM: 2.20, color: '#b45309' },
  tree_trunk: { key: 'tree_trunk', label: 'Utility Pole / Heavy Tree', massKg: 3500, stiffnessKNm: 3600, thicknessMm: 420, heightM: 5.00, color: '#4d7c0f' }
};

export const CHASE_TERRAIN_COLORS = {
  dry_asphalt: '#334155',
  wet_asphalt: '#1d4ed8',
  gravel: '#a8a29e',
  dirt_mud: '#78350f',
  ice_snow: '#38bdf8',
  offroad_rough: '#4d7c0f'
};

export function normalizeChaseObstacle(raw, idx = 0) {
  const preset = CHASE_OBSTACLE_PRESETS[raw?.preset] || CHASE_OBSTACLE_PRESETS.jersey_barrier;
  const integrityPct = Math.min(100, Math.max(0, Number.isFinite(Number(raw?.integrityPct)) ? Number(raw.integrityPct) : 100));
  return {
    id: String(raw?.id || `vobs_${idx + 1}`),
    label: String(raw?.label || preset.label),
    preset: preset.key,
    x1M: Number.isFinite(Number(raw?.x1M)) ? Number(raw.x1M) : 0,
    y1M: Number.isFinite(Number(raw?.y1M)) ? Number(raw.y1M) : 0,
    x2M: Number.isFinite(Number(raw?.x2M)) ? Number(raw.x2M) : 6,
    y2M: Number.isFinite(Number(raw?.y2M)) ? Number(raw.y2M) : 0,
    massKg: Math.max(40, Number(raw?.massKg) || preset.massKg),
    stiffnessKNm: Math.max(80, Number(raw?.stiffnessKNm) || preset.stiffnessKNm),
    thicknessMm: Math.max(40, Number(raw?.thicknessMm) || preset.thicknessMm),
    heightM: Math.max(0.2, Number(raw?.heightM) || preset.heightM),
    integrityPct,
    destroyed: Boolean(raw?.destroyed || integrityPct <= 5)
  };
}

export function normalizeChaseTerrain(raw, idx = 0) {
  const surf = SURFACE_TYPES[raw?.surfaceKey] || SURFACE_TYPES.ice_snow;
  return {
    id: String(raw?.id || `vter_${idx + 1}`),
    label: String(raw?.label || surf.label),
    surfaceKey: surf.key,
    xM: Number.isFinite(Number(raw?.xM)) ? Number(raw.xM) : 0,
    yM: Number.isFinite(Number(raw?.yM)) ? Number(raw.yM) : 0,
    radiusM: Math.min(250, Math.max(3, Number(raw?.radiusM) || 18))
  };
}

function pointToSegmentDistM(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function segsIntersect2D(ax, ay, bx, by, cx, cy, dx, dy) {
  const ccw = (p1x, p1y, p2x, p2y, p3x, p3y) => (p3y - p1y) * (p2x - p1x) > (p2y - p1y) * (p3x - p1x);
  return ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy) &&
         ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy);
}

/**
 * Check if a moving vehicle (endpoint OR swept path from `prevPos`) collides with any intact Chase Map obstacle segment.
 */
export function detectVehicleObstacleCollision(vehicle, obstacles = [], prevPos = null) {
  if (!vehicle || !Array.isArray(obstacles) || obstacles.length === 0) return null;
  const arch = getEffectiveVehicleSpec(vehicle);
  const hitRadius = Math.max(arch.widthM, arch.lengthM * 0.65) * 0.52;
  const vx = vehicle.pos?.xM || 0;
  const vy = vehicle.pos?.yM || 0;
  const px = prevPos?.xM ?? vx;
  const py = prevPos?.yM ?? vy;
  const sweptMoved = Math.hypot(vx - px, vy - py) > 0.05;

  for (const obs of obstacles) {
    if (!obs || obs.destroyed || (obs.integrityPct ?? 100) <= 5) continue;
    const dist = pointToSegmentDistM(vx, vy, obs.x1M, obs.y1M, obs.x2M, obs.y2M);
    const sweptHit = sweptMoved && segsIntersect2D(px, py, vx, vy, obs.x1M, obs.y1M, obs.x2M, obs.y2M);
    const sweptMidDist = sweptMoved ? pointToSegmentDistM((px + vx) * 0.5, (py + vy) * 0.5, obs.x1M, obs.y1M, obs.x2M, obs.y2M) : Infinity;

    if (sweptHit || dist <= hitRadius + (obs.thicknessMm || 250) * 0.0005 || sweptMidDist <= hitRadius) {
      const obsDeg = normalizeAngleDeg(Math.atan2(obs.x2M - obs.x1M, obs.y2M - obs.y1M) * RAD_TO_DEG);
      const rel = Math.abs(shortestAngleDiffDeg(vehicle.pos?.facingDeg || 0, obsDeg));
      const impactAngleDeg = Math.round(Math.max(0, 90 - Math.min(90, Math.abs(rel - 90) === 90 ? 0 : rel)));
      return { hit: true, obs, distM: dist, impactAngleDeg };
    }
  }
  return null;
}

export const ROAD_PRESETS = {
  highway_sweep: {
    key: 'highway_sweep',
    label: 'Sweeping 2-Lane Highway',
    roadWidthM: 12.0,
    centerFn: (yM) => {
      // Smooth S-curves along Northbound +Y axis up to multi-km chase distance
      const x = 42 * Math.sin(yM / 180) + 18 * Math.sin(yM / 75);
      return x;
    }
  },
  mountain_switchback: {
    key: 'mountain_switchback',
    label: 'Mountain Switchbacks',
    roadWidthM: 9.0,
    centerFn: (yM) => 68 * Math.sin(yM / 95) + 26 * Math.cos(yM / 48)
  },
  urban_grid: {
    key: 'urban_grid',
    label: 'Urban Grid / Cross-Streets',
    roadWidthM: 14.0,
    centerFn: (yM) => {
      // Gentle avenue with perpendicular cross streets rendered visually
      return 12 * Math.sin(yM / 280);
    },
    hasCrossStreets: true
  },
  desert_flats: {
    key: 'desert_flats',
    label: 'Open Desert / Armor Flats',
    roadWidthM: 0,
    centerFn: () => 0
  }
};

export function sampleRoadPoseAtY(roadKey, yM) {
  const preset = ROAD_PRESETS[roadKey] || ROAD_PRESETS.highway_sweep;
  if (!preset.roadWidthM) {
    return { xM: 0, yM, tangentDeg: 0, widthM: 0 };
  }
  const dy = 2.0;
  const x0 = preset.centerFn(yM - dy);
  const x1 = preset.centerFn(yM + dy);
  const dx = x1 - x0;
  const tangentDeg = normalizeAngleDeg(Math.atan2(dx, 2 * dy) * RAD_TO_DEG);
  return { xM: preset.centerFn(yM), yM, tangentDeg, widthM: preset.roadWidthM };
}

/**
 * Compute world coordinates `(xM, yM, facingDeg)` squarely inside a road lane at `atYM`.
 */
export function placePoseOnRoad(roadKey, atYM = 0, laneOffsetM = 2.2) {
  const pose = sampleRoadPoseAtY(roadKey, atYM);
  if (!pose.widthM) {
    return {
      xM: Math.round((Number(laneOffsetM) || 0) * 10) / 10,
      yM: Math.round(atYM * 10) / 10,
      facingDeg: 0
    };
  }
  const maxLane = Math.max(0, pose.widthM * 0.5 - 1.5);
  const lane = Math.max(-maxLane, Math.min(maxLane, Number(laneOffsetM) || 0));
  const rad = pose.tangentDeg * DEG_TO_RAD;
  return {
    xM: Math.round((pose.xM + Math.cos(rad) * lane) * 10) / 10,
    yM: Math.round((pose.yM - Math.sin(rad) * lane) * 10) / 10,
    facingDeg: Math.round(pose.tangentDeg * 10) / 10
  };
}

/**
 * Detect whether an intact Chase Obstacle sits within the vehicle's forward corridor at speed,
 * returning emergency swerve direction & evasion flag for high-speed avoidance checks.
 */
export function detectUpcomingObstacleEvasion(vehicle, obstacles = []) {
  if (!vehicle || !Array.isArray(obstacles) || obstacles.length === 0) return { evading: false, swerveSteer: null };
  const speedMs = Math.abs(vehicle.vel?.vxFwdMs || 0);
  if (speedMs < 9.0) return { evading: false, swerveSteer: null };
  const arch = getEffectiveVehicleSpec(vehicle);
  const headRad = normalizeAngleDeg(vehicle.pos?.facingDeg || 0) * DEG_TO_RAD;
  const fwdX = Math.sin(headRad);
  const fwdY = Math.cos(headRad);
  const rightX = Math.cos(headRad);
  const rightY = -Math.sin(headRad);
  const lookDistM = Math.max(22, Math.min(55, speedMs * 1.85));
  const clearanceHalfW = arch.widthM * 0.72 + 0.6;

  let closestDist = Infinity;
  let swerveSign = 0;

  for (const obs of obstacles) {
    if (!obs || obs.destroyed || (obs.integrityPct ?? 100) <= 5) continue;
    for (let k = 0; k <= 6; k++) {
      const t = k / 6;
      const ox = obs.x1M + (obs.x2M - obs.x1M) * t;
      const oy = obs.y1M + (obs.y2M - obs.y1M) * t;
      const dx = ox - vehicle.pos.xM;
      const dy = oy - vehicle.pos.yM;
      const along = dx * fwdX + dy * fwdY;
      const lat = dx * rightX + dy * rightY;
      if (along > 1.5 && along <= lookDistM && Math.abs(lat) <= clearanceHalfW) {
        if (along < closestDist) {
          closestDist = along;
          // Prefer swerving toward whichever endpoint leaves clearer lateral room
          const midLat = ((obs.x1M + obs.x2M) * 0.5 - vehicle.pos.xM) * rightX + ((obs.y1M + obs.y2M) * 0.5 - vehicle.pos.yM) * rightY;
          swerveSign = midLat >= 0 ? -1 : 1;
        }
      }
    }
  }

  if (!Number.isFinite(closestDist)) return { evading: false, swerveSteer: null };
  const urgency = Math.max(0.45, Math.min(1.0, 1 - (closestDist - 8) / lookDistM));
  return { evading: true, swerveSteer: swerveSign * urgency, distM: closestDist };
}

/**
 * Compute smooth lane-keeping steering bias so vehicles follow curved highways reliably
 * without wandering off-road, unless manually overridden or avoiding an obstacle.
 */
export function resolveRoadGuidanceSteer(vehicle, roadKey) {
  const preset = ROAD_PRESETS[roadKey] || ROAD_PRESETS.highway_sweep;
  if (!preset.roadWidthM) return undefined;
  const headRad = normalizeAngleDeg(vehicle.pos.facingDeg) * DEG_TO_RAD;
  const dirSign = Math.cos(headRad) >= -0.25 ? 1 : -1;
  const speedMs = Math.abs(vehicle.vel?.vxFwdMs || 0);
  const lookAheadM = Math.max(8, Math.min(18, 7 + speedMs * 0.30));

  const here = sampleRoadPoseAtY(roadKey, vehicle.pos.yM);
  const ahead = sampleRoadPoseAtY(roadKey, vehicle.pos.yM + dirSign * lookAheadM);
  const desiredTangentDeg = dirSign >= 0 ? ahead.tangentDeg : normalizeAngleDeg(ahead.tangentDeg + 180);

  // Preserve vehicle's current road lane clamped safely inside pavement width (never cross lanes blindly)
  const maxSafeLane = Math.max(0.5, preset.roadWidthM * 0.5 - 2.0);
  const rawLat = (vehicle.pos.xM - here.xM) * Math.cos(here.tangentDeg * DEG_TO_RAD);
  const laneKeep = Math.max(-maxSafeLane, Math.min(maxSafeLane, rawLat));
  const targetXHere = here.xM + Math.cos(here.tangentDeg * DEG_TO_RAD) * laneKeep;
  const crossTrackErrX = targetXHere - vehicle.pos.xM;
  const headingErrDeg = shortestAngleDiffDeg(vehicle.pos.facingDeg, desiredTangentDeg);
  const crossTrackAngleDeg = Math.atan2(dirSign * crossTrackErrX, Math.max(8, lookAheadM * 0.7)) * RAD_TO_DEG * dirSign;

  const totalErrDeg = Math.max(-45, Math.min(45, headingErrDeg + crossTrackAngleDeg * 0.65));
  // Convert 14m lookahead angle error into proportional front-wheel steer ratio (avoid over-cranking on smooth highway curves)
  const steerGainDeg = Math.abs(totalErrDeg) > 16 ? 34 : 58;
  return Math.max(-0.85, Math.min(0.85, totalErrDeg / steerGainDeg));
}

/**
 * Resolve surface under vehicle: explicit painted terrain patches take precedence over road/shoulder.
 */
export function resolveVehicleRoadSurface(vehicle, roadKey, baseSurfaceKey, terrainZones = []) {
  const vx = vehicle.pos?.xM || 0;
  const vy = vehicle.pos?.yM || 0;
  if (Array.isArray(terrainZones)) {
    for (let i = terrainZones.length - 1; i >= 0; i--) {
      const z = terrainZones[i];
      if (!z) continue;
      if (Math.hypot(vx - z.xM, vy - z.yM) <= (z.radiusM || 15)) {
        return { surfaceKey: z.surfaceKey || baseSurfaceKey, offRoad: false, hitGuardrail: false, terrainZone: z };
      }
    }
  }
  const preset = ROAD_PRESETS[roadKey] || ROAD_PRESETS.highway_sweep;
  if (!preset.roadWidthM) return { surfaceKey: baseSurfaceKey, offRoad: true, hitGuardrail: false, terrainZone: null };
  const roadX = preset.centerFn(vy);
  const latDist = Math.abs(vx - roadX);
  const halfW = preset.roadWidthM * 0.5;
  if (latDist <= halfW) {
    return { surfaceKey: baseSurfaceKey, offRoad: false, hitGuardrail: false, terrainZone: null };
  }
  const hitGuardrail = latDist >= halfW + 4.5 && latDist <= halfW + 6.2;
  return {
    surfaceKey: baseSurfaceKey === 'ice_snow' ? 'ice_snow' : 'dirt_mud',
    offRoad: true,
    hitGuardrail,
    terrainZone: null
  };
}

/**
 * Render scaled Chase Map SVG (grid, procedural road/curbs/lane markings, cross streets, vehicles & turret vectors).
 */
export function renderVehicleMapSvg(svgEl, db, state, onSelectVehicle, options = {}) {
  if (!svgEl) return;
  const playerMode = Boolean(options?.playerMode);
  svgEl.replaceChildren();

  const vm = db.vehicleMap || {};
  const widthM = Math.max(40, Math.min(2400, Number(vm.viewWidthM) || 240));
  const rect = svgEl.getBoundingClientRect();
  const aspect = rect.width > 10 && rect.height > 10 ? rect.height / rect.width : 0.68;
  const heightM = widthM * aspect;

  let cx = Number(vm.viewCenterX) || 0;
  let cy = Number(vm.viewCenterY) || 0;
  const activeVeh = (db.vehicles || []).find((v) => v.id === vm.selectedVehicleId) || (db.vehicles || [])[0];
  if (vm.followSelected && activeVeh && !state?.isDraggingVehicle) {
    cx = activeVeh.pos.xM;
    cy = activeVeh.pos.yM;
    vm.viewCenterX = cx;
    vm.viewCenterY = cy;
  }

  // Note SVG y = -worldY (matching main tactsim map convention!)
  const minX = cx - widthM * 0.5;
  const minY = -(cy + heightM * 0.5);
  svgEl.setAttribute('viewBox', `${minX.toFixed(2)} ${minY.toFixed(2)} ${widthM.toFixed(2)} ${heightM.toFixed(2)}`);

  const gridStep = widthM > 700 ? 100 : (widthM > 220 ? 50 : 20);
  const gGrid = createSvgEl('g', { stroke: '#1e2732', 'stroke-width': Math.max(0.15, widthM * 0.0014) }, svgEl);
  const xStart = Math.floor(minX / gridStep) * gridStep;
  const xEnd = cx + widthM * 0.5 + gridStep;
  const yWorldMin = cy - heightM * 0.5 - gridStep;
  const yWorldMax = cy + heightM * 0.5 + gridStep;
  const yStart = Math.floor(yWorldMin / gridStep) * gridStep;

  for (let gx = xStart; gx <= xEnd; gx += gridStep) {
    createSvgEl('line', { x1: gx, y1: -yWorldMax, x2: gx, y2: -yWorldMin }, gGrid);
  }
  for (let gy = yStart; gy <= yWorldMax; gy += gridStep) {
    createSvgEl('line', { x1: xStart, y1: -gy, x2: xEnd, y2: -gy }, gGrid);
  }

  // Procedural Road Ribbon
  const roadPreset = ROAD_PRESETS[vm.roadPreset] || ROAD_PRESETS.highway_sweep;
  if (roadPreset.roadWidthM > 0) {
    const sampleStep = Math.max(4, heightM / 45);
    const ptsCenter = [];
    const ptsLeft = [];
    const ptsRight = [];
    const halfW = roadPreset.roadWidthM * 0.5;
    for (let yw = yWorldMin - 40; yw <= yWorldMax + 40; yw += sampleStep) {
      const p = sampleRoadPoseAtY(roadPreset.key, yw);
      const tRad = p.tangentDeg * DEG_TO_RAD;
      const nx = Math.cos(tRad);
      const ny = -Math.sin(tRad);
      ptsCenter.push(`${p.xM.toFixed(1)},${(-yw).toFixed(1)}`);
      ptsLeft.push(`${(p.xM - nx * halfW).toFixed(1)},${(-(yw - ny * halfW)).toFixed(1)}`);
      ptsRight.push(`${(p.xM + nx * halfW).toFixed(1)},${(-(yw + ny * halfW)).toFixed(1)}`);
    }
    const polyPts = [...ptsLeft, ...ptsRight.reverse()].join(' ');
    createSvgEl('polygon', { points: polyPts, fill: '#222a35', stroke: '#475569', 'stroke-width': Math.max(0.25, widthM * 0.003) }, svgEl);
    createSvgEl('polyline', {
      points: ptsCenter.join(' '),
      fill: 'none',
      stroke: '#eab308',
      'stroke-width': Math.max(0.18, widthM * 0.0018),
      'stroke-dasharray': `${(gridStep * 0.16).toFixed(1)} ${(gridStep * 0.14).toFixed(1)}`,
      opacity: '0.7'
    }, svgEl);

    if (roadPreset.hasCrossStreets) {
      for (let cyStreet = Math.floor(yWorldMin / 140) * 140; cyStreet <= yWorldMax; cyStreet += 140) {
        createSvgEl('rect', {
          x: xStart,
          y: -cyStreet - 5,
          width: xEnd - xStart,
          height: 10,
          fill: '#202833',
          opacity: '0.85'
        }, svgEl);
      }
    }
  }

  // Render Vehicles & Custom Obstacles / Terrain Zones
  const scaleTag = Math.max(1.0, widthM / 150);

  // Terrain Patches (under vehicles)
  const terGroup = createSvgEl('g', {}, svgEl);
  (vm.terrainZones || []).forEach((t) => {
    const isSel = !playerMode && t.id === vm.selectedTerrainId;
    const col = CHASE_TERRAIN_COLORS[t.surfaceKey] || '#64748b';
    const tg = createSvgEl('g', { 'data-veh-ter-id': t.id, style: playerMode ? 'pointer-events:none;' : 'cursor:pointer;' }, terGroup);
    createSvgEl('circle', {
      cx: t.xM.toFixed(2),
      cy: (-t.yM).toFixed(2),
      r: (t.radiusM || 18).toFixed(2),
      fill: col,
      'fill-opacity': '0.28',
      stroke: isSel ? '#d99b38' : col,
      'stroke-width': Math.max(0.22, (isSel ? 0.45 : 0.28) * scaleTag),
      'stroke-dasharray': isSel ? 'none' : '3 2'
    }, tg);
    const tLbl = createSvgEl('text', {
      x: t.xM.toFixed(1),
      y: (-t.yM).toFixed(1),
      'text-anchor': 'middle',
      fill: '#e2e8f0',
      'font-size': (2.6 * scaleTag).toFixed(2)
    }, tg);
    tLbl.textContent = `${t.label} (${Math.round(t.radiusM)}m)`;
  });

  // Chase Obstacles & Barriers
  const obsGroup = createSvgEl('g', {}, svgEl);
  (vm.obstacles || []).forEach((o) => {
    const preset = CHASE_OBSTACLE_PRESETS[o.preset] || CHASE_OBSTACLE_PRESETS.jersey_barrier;
    const isSel = !playerMode && o.id === vm.selectedObstacleId;
    const col = o.destroyed ? '#475569' : (preset.color || '#94a3b8');
    const og = createSvgEl('g', { 'data-veh-obs-id': o.id, style: playerMode ? 'pointer-events:none;' : 'cursor:pointer;' }, obsGroup);
    createSvgEl('line', {
      x1: o.x1M.toFixed(2),
      y1: (-o.y1M).toFixed(2),
      x2: o.x2M.toFixed(2),
      y2: (-o.y2M).toFixed(2),
      stroke: isSel ? '#d99b38' : col,
      'stroke-width': Math.max(0.7, 1.15 * scaleTag),
      'stroke-linecap': 'round',
      'stroke-dasharray': o.destroyed ? '2 2' : 'none',
      opacity: o.destroyed ? '0.45' : '0.95'
    }, og);
    const mx = (o.x1M + o.x2M) * 0.5;
    const my = -(o.y1M + o.y2M) * 0.5;
    const oLbl = createSvgEl('text', {
      x: mx.toFixed(1),
      y: (my - 1.8 * scaleTag).toFixed(1),
      'text-anchor': 'middle',
      fill: o.destroyed ? '#64748b' : '#f8fafc',
      'font-size': (2.4 * scaleTag).toFixed(2)
    }, og);
    oLbl.textContent = o.destroyed ? `${o.label} (Smashed)` : `${o.label} (${Math.round(o.integrityPct)}%)`;
  });

  // Roadside & Scene Map Objects (trees, scrub, boulders, buildings, wrecks, barrels, light poles, flares)
  const objGroup = createSvgEl('g', {}, svgEl);
  (vm.objects || []).forEach((o) => {
    const isSel = !playerMode && o.id === vm.selectedObjectId;
    const og = createSvgEl('g', {
      'data-veh-obj-id': o.id,
      transform: `translate(${(o.xM || 0).toFixed(2)}, ${(-(o.yM || 0)).toFixed(2)}) rotate(${(o.rotationDeg || 0).toFixed(1)})`,
      opacity: o.destroyed ? '0.38' : '0.94',
      style: playerMode ? 'pointer-events:none;' : 'cursor:move;'
    }, objGroup);
    if (o.shape === 'circle') {
      const r = Math.max(0.45, o.radiusM || 1.6);
      createSvgEl('circle', { cx: 0, cy: 0, r: Math.max(r, 1.4 * scaleTag), fill: 'transparent' }, og);
      if (isSel) {
        createSvgEl('circle', { cx: 0, cy: 0, r: (r + 1.1 * scaleTag).toFixed(2), fill: 'none', stroke: '#38bdf8', 'stroke-width': Math.max(0.25, 0.38 * scaleTag), 'stroke-dasharray': '2.5 1.5' }, og);
      }
      if (o.preset === 'vobj_tree_clump') {
        createSvgEl('circle', { cx: 0, cy: 0, r: r.toFixed(2), fill: '#2d6a36', 'fill-opacity': '0.58', stroke: '#4ade80', 'stroke-opacity': '0.55', 'stroke-width': Math.max(0.22, 0.30 * scaleTag) }, og);
        createSvgEl('circle', { cx: 0, cy: 0, r: Math.max(0.35, (o.solidRadiusM || r * 0.35)).toFixed(2), fill: '#6b4c30' }, og);
      } else if (o.preset === 'vobj_bush') {
        createSvgEl('circle', { cx: 0, cy: 0, r: r.toFixed(2), fill: '#4d7c0f', 'fill-opacity': '0.50', stroke: '#84cc16', 'stroke-width': Math.max(0.2, 0.25 * scaleTag) }, og);
      } else if (o.preset === 'vobj_boulder') {
        createSvgEl('circle', { cx: 0, cy: 0, r: r.toFixed(2), fill: '#64748b', stroke: '#cbd5e1', 'stroke-width': Math.max(0.22, 0.30 * scaleTag) }, og);
      } else if (o.preset === 'vobj_light_pole') {
        createSvgEl('circle', { cx: 0, cy: 0, r: (r * 2.2).toFixed(2), fill: '#fde047', 'fill-opacity': '0.16' }, og);
        createSvgEl('circle', { cx: 0, cy: 0, r: Math.max(0.45, 0.7 * scaleTag).toFixed(2), fill: '#94a3b8', stroke: '#fef08a', 'stroke-width': Math.max(0.2, 0.25 * scaleTag) }, og);
      } else if (o.preset === 'vobj_barrel_cluster') {
        createSvgEl('circle', { cx: (-r * 0.35).toFixed(2), cy: (-r * 0.25).toFixed(2), r: (r * 0.42).toFixed(2), fill: '#ea580c', stroke: '#fdba74', 'stroke-width': Math.max(0.16, 0.22 * scaleTag) }, og);
        createSvgEl('circle', { cx: (r * 0.38).toFixed(2), cy: (-r * 0.20).toFixed(2), r: (r * 0.42).toFixed(2), fill: '#f97316', stroke: '#fdba74', 'stroke-width': Math.max(0.16, 0.22 * scaleTag) }, og);
        createSvgEl('circle', { cx: 0, cy: (r * 0.38).toFixed(2), r: (r * 0.42).toFixed(2), fill: '#ea580c', stroke: '#fdba74', 'stroke-width': Math.max(0.16, 0.22 * scaleTag) }, og);
      } else if (o.preset === 'vobj_campfire') {
        createSvgEl('circle', { cx: 0, cy: 0, r: r.toFixed(2), fill: '#ea580c', 'fill-opacity': '0.45', stroke: '#fbbf24', 'stroke-width': Math.max(0.2, 0.28 * scaleTag) }, og);
        createSvgEl('circle', { cx: 0, cy: 0, r: (r * 0.48).toFixed(2), fill: '#fde047' }, og);
      } else {
        createSvgEl('circle', { cx: 0, cy: 0, r: r.toFixed(2), fill: '#475569', stroke: '#94a3b8', 'stroke-width': Math.max(0.2, 0.28 * scaleTag) }, og);
      }
    } else {
      const w = Math.max(1.2, o.widthM || 4.0);
      const d = Math.max(1.2, o.depthM || 4.0);
      if (isSel) {
        createSvgEl('rect', { x: (-w * 0.5 - scaleTag).toFixed(2), y: (-d * 0.5 - scaleTag).toFixed(2), width: (w + 2 * scaleTag).toFixed(2), height: (d + 2 * scaleTag).toFixed(2), rx: '0.6', fill: 'none', stroke: '#38bdf8', 'stroke-width': Math.max(0.25, 0.38 * scaleTag) }, og);
      }
      if (o.preset === 'vobj_wreck') {
        createSvgEl('rect', { x: (-w * 0.5).toFixed(2), y: (-d * 0.5).toFixed(2), width: w.toFixed(2), height: d.toFixed(2), rx: '0.35', fill: '#3f3f46', stroke: '#f59e0b', 'stroke-width': Math.max(0.22, 0.30 * scaleTag) }, og);
        createSvgEl('line', { x1: (-w * 0.35).toFixed(2), y1: (-d * 0.35).toFixed(2), x2: (w * 0.35).toFixed(2), y2: (d * 0.35).toFixed(2), stroke: '#ef4444', 'stroke-width': Math.max(0.2, 0.28 * scaleTag) }, og);
      } else {
        createSvgEl('rect', { x: (-w * 0.5).toFixed(2), y: (-d * 0.5).toFixed(2), width: w.toFixed(2), height: d.toFixed(2), rx: '0.4', fill: '#334155', stroke: '#94a3b8', 'stroke-width': Math.max(0.25, 0.35 * scaleTag) }, og);
        createSvgEl('rect', { x: (-w * 0.42).toFixed(2), y: (-d * 0.42).toFixed(2), width: (w * 0.84).toFixed(2), height: (d * 0.84).toFixed(2), fill: 'none', stroke: '#475569', 'stroke-width': Math.max(0.18, 0.25 * scaleTag) }, og);
      }
      if (isSel) {
        const hy = -d * 0.5 - 3.0 * scaleTag;
        createSvgEl('line', { x1: 0, y1: (-d * 0.5).toFixed(2), x2: 0, y2: hy.toFixed(2), stroke: '#38bdf8', 'stroke-width': Math.max(0.2, 0.25 * scaleTag) }, og);
        createSvgEl('circle', { 'data-veh-obj-rotate-id': o.id, cx: 0, cy: hy.toFixed(2), r: Math.max(1.0, 1.2 * scaleTag), fill: '#38bdf8', stroke: '#0f1419', 'stroke-width': Math.max(0.15, 0.2 * scaleTag), style: 'cursor:grab;' }, og);
      }
    }
    if (widthM <= 480 || isSel) {
      const oLbl = createSvgEl('text', {
        x: (o.xM || 0).toFixed(1),
        y: (-(o.yM || 0) - ((o.shape === 'circle' ? o.radiusM : o.depthM * 0.5) + 1.4 * scaleTag)).toFixed(1),
        'text-anchor': 'middle',
        fill: isSel ? '#7dd3fc' : '#cbd5e1',
        'font-size': (2.2 * scaleTag).toFixed(2),
        'pointer-events': 'none'
      }, objGroup);
      oLbl.textContent = o.destroyed ? `${o.label} (Destroyed)` : o.label;
    }
  });

  // Live Ambient Road Traffic Vehicles
  const trfGroup = createSvgEl('g', {}, svgEl);
  (vm.traffic || []).forEach((t) => {
    const tArch = VEHICLE_ARCHETYPES[t.archetypeKey] || VEHICLE_ARCHETYPES.civ_sedan;
    const isSel = !playerMode && t.id === vm.selectedTrafficId;
    const tw = Math.max(tArch.widthM || 1.85, 1.0 * scaleTag * 0.45);
    const tl = Math.max(tArch.lengthM || 4.6, 2.0 * scaleTag * 0.45);
    const tg = createSvgEl('g', {
      'data-veh-trf-id': t.id,
      transform: `translate(${(t.xM || 0).toFixed(2)}, ${(-(t.yM || 0)).toFixed(2)})`,
      style: playerMode ? 'pointer-events:none;' : 'cursor:pointer;'
    }, trfGroup);
    if (isSel) {
      createSvgEl('circle', { cx: 0, cy: 0, r: Math.max(tl * 0.78, 3.0 * scaleTag), fill: 'none', stroke: '#38bdf8', 'stroke-width': Math.max(0.22, 0.34 * scaleTag) }, tg);
    }
    const th = createSvgEl('g', { transform: `rotate(${(t.facingDeg || 0).toFixed(1)})` }, tg);
    createSvgEl('rect', {
      x: (-tw * 0.5).toFixed(2), y: (-tl * 0.5).toFixed(2),
      width: tw.toFixed(2), height: tl.toFixed(2), rx: (tw * 0.18).toFixed(2),
      fill: t.damaged ? '#7c2d12' : '#475569',
      stroke: isSel ? '#38bdf8' : (t.damaged ? '#f97316' : '#cbd5e1'),
      'stroke-width': Math.max(0.16, 0.24 * scaleTag)
    }, th);
    // Roof cabin + Headlights (-Y front) + Taillights (+Y rear)
    createSvgEl('rect', {
      x: (-tw * 0.38).toFixed(2), y: (-tl * 0.22).toFixed(2),
      width: (tw * 0.76).toFixed(2), height: (tl * 0.42).toFixed(2), rx: '0.2',
      fill: '#1e293b'
    }, th);
    if (!t.damaged) {
      createSvgEl('circle', { cx: (-tw * 0.32).toFixed(2), cy: (-tl * 0.48).toFixed(2), r: Math.max(0.22, 0.24 * scaleTag), fill: '#fef08a' }, th);
      createSvgEl('circle', { cx: (tw * 0.32).toFixed(2), cy: (-tl * 0.48).toFixed(2), r: Math.max(0.22, 0.24 * scaleTag), fill: '#fef08a' }, th);
      createSvgEl('circle', { cx: (-tw * 0.32).toFixed(2), cy: (tl * 0.48).toFixed(2), r: Math.max(0.20, 0.22 * scaleTag), fill: '#ef4444' }, th);
      createSvgEl('circle', { cx: (tw * 0.32).toFixed(2), cy: (tl * 0.48).toFixed(2), r: Math.max(0.20, 0.22 * scaleTag), fill: '#ef4444' }, th);
    }
    if (widthM <= 360 || isSel) {
      const tTxt = createSvgEl('text', {
        x: 0, y: (-tl * 0.68 - 1.5 * scaleTag).toFixed(1),
        'text-anchor': 'middle', fill: isSel ? '#7dd3fc' : '#94a3b8',
        'font-size': (2.1 * scaleTag).toFixed(2), 'pointer-events': 'none'
      }, tg);
      tTxt.textContent = t.damaged ? `${t.label} (Wreck)` : `${t.label} (${Math.round((t.speedMs || 0) * 3.6)})`;
    }
  });

  if (!playerMode && state?.vehObsPreview) {
    const p = state.vehObsPreview;
    createSvgEl('line', {
      x1: p.x1M.toFixed(2),
      y1: (-p.y1M).toFixed(2),
      x2: p.x2M.toFixed(2),
      y2: (-p.y2M).toFixed(2),
      stroke: '#d99b38',
      'stroke-width': Math.max(0.5, 0.9 * scaleTag),
      'stroke-dasharray': '2.5 1.8'
    }, svgEl);
  }
  if (!playerMode && state?.vehPlacePreview) {
    const p = state.vehPlacePreview;
    const rad = (p.facingDeg || 0) * DEG_TO_RAD;
    const tipX = p.xM + Math.sin(rad) * 8 * scaleTag;
    const tipY = p.yM + Math.cos(rad) * 8 * scaleTag;
    createSvgEl('line', {
      x1: p.xM.toFixed(2),
      y1: (-p.yM).toFixed(2),
      x2: tipX.toFixed(2),
      y2: (-tipY).toFixed(2),
      stroke: '#38bdf8',
      'stroke-width': Math.max(0.55, 0.9 * scaleTag),
      'stroke-linecap': 'round'
    }, svgEl);
    createSvgEl('circle', {
      cx: p.xM.toFixed(2),
      cy: (-p.yM).toFixed(2),
      r: Math.max(1.2, 1.5 * scaleTag),
      fill: '#38bdf8',
      'fill-opacity': '0.35',
      stroke: '#38bdf8',
      'stroke-width': Math.max(0.25, 0.35 * scaleTag)
    }, svgEl);
  }

  const vehicles = db.vehicles || [];

  vehicles.forEach((v) => {
    const arch = getEffectiveVehicleSpec(v);
    const vx = v.pos.xM;
    const vySvg = -v.pos.yM;
    const isSel = !playerMode && v.id === vm.selectedVehicleId;
    const isTgt = !playerMode && v.id === vm.targetVehicleId;
    const color = v.faction === 'friendly' ? '#38bdf8' : (v.faction === 'hostile' ? '#ef4444' : '#f59e0b');

    const g = createSvgEl('g', {
      'data-vehicle-id': v.id,
      transform: `translate(${vx.toFixed(2)}, ${vySvg.toFixed(2)})`,
      style: playerMode ? 'pointer-events:none;' : 'cursor:move;'
    }, svgEl);

    if (isSel || isTgt) {
      createSvgEl('circle', {
        cx: 0,
        cy: 0,
        r: Math.max(arch.lengthM * 0.8, 3.2 * scaleTag),
        fill: 'none',
        stroke: isSel ? '#d99b38' : '#ef4444',
        'stroke-width': Math.max(0.22, 0.32 * scaleTag),
        'stroke-dasharray': isTgt && !isSel ? '2 1.5' : 'none'
      }, g);
    }

    // Rotated Vehicle Hull Footprint
    const hullG = createSvgEl('g', { transform: `rotate(${v.pos.facingDeg.toFixed(1)})` }, g);
    const visLen = Math.max(arch.lengthM, 2.2 * scaleTag * 0.45);
    const visWid = Math.max(arch.widthM, 1.1 * scaleTag * 0.45);
    createSvgEl('rect', {
      x: (-visWid * 0.5).toFixed(2),
      y: (-visLen * 0.5).toFixed(2),
      width: visWid.toFixed(2),
      height: visLen.toFixed(2),
      rx: (visWid * 0.16).toFixed(2),
      fill: v.telemetry?.rolledOver ? '#7f1d1d' : '#1e293b',
      stroke: color,
      'stroke-width': Math.max(0.18, 0.26 * scaleTag)
    }, hullG);

    // Front Nose Indicator Triangle
    createSvgEl('polygon', {
      points: `0,${(-visLen * 0.46).toFixed(2)} ${(visWid * 0.32).toFixed(2)},${(-visLen * 0.12).toFixed(2)} ${(-visWid * 0.32).toFixed(2)},${(-visLen * 0.12).toFixed(2)}`,
      fill: color,
      opacity: '0.85'
    }, hullG);

    if (isSel) {
      const handleY = -visLen * 0.5 - 3.6 * scaleTag;
      createSvgEl('line', {
        x1: 0,
        y1: (-visLen * 0.5).toFixed(2),
        x2: 0,
        y2: handleY.toFixed(2),
        stroke: '#d99b38',
        'stroke-width': Math.max(0.18, 0.25 * scaleTag)
      }, hullG);
      createSvgEl('circle', {
        'data-veh-rotate-id': v.id,
        cx: 0,
        cy: handleY.toFixed(2),
        r: Math.max(1.1, 1.35 * scaleTag),
        fill: '#d99b38',
        stroke: '#0f1419',
        'stroke-width': Math.max(0.15, 0.2 * scaleTag),
        style: 'cursor:grab;'
      }, hullG);
    }

    // Main Weapon Turret Barrel if armed
    if (v.mounts && v.mounts.length > 0) {
      const mnt = v.mounts[0];
      const barrelG = createSvgEl('g', { transform: `rotate(${(mnt.gunAzimuthDeg || 0).toFixed(1)})` }, hullG);
      createSvgEl('line', {
        x1: 0,
        y1: 0,
        x2: 0,
        y2: (-visLen * 0.72).toFixed(2),
        stroke: '#e2e8f0',
        'stroke-width': Math.max(0.20, 0.28 * scaleTag)
      }, barrelG);
    }

    // Drift Slip Vector
    if (v.telemetry?.isDrifting) {
      createSvgEl('text', {
        x: (visWid * 0.8 + 1.5 * scaleTag).toFixed(1),
        y: (2.2 * scaleTag).toFixed(1),
        fill: '#fbbf24',
        'font-size': (2.6 * scaleTag).toFixed(2),
        'font-weight': 'bold'
      }, g).textContent = `DRIFT ${Math.round(Math.abs(v.telemetry.driftAngleDeg))}°`;
    }

    const lbl = createSvgEl('text', {
      x: 0,
      y: (-visLen * 0.7 - 2.2 * scaleTag).toFixed(1),
      'text-anchor': 'middle',
      fill: '#f1f5f9',
      'font-size': (3.0 * scaleTag).toFixed(2),
      'font-weight': '600'
    }, g);
    lbl.textContent = `${v.name} (${Math.round(v.telemetry?.speedKmh || 0)} km/h)`;
  });
}
