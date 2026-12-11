/**
 * Deterministic Seeded Chase Map Network & Off-Road Obstacle Generator (zero DOM).
 * Generates organic multi-district City (`urban_city`) & Small Town (`small_town`) road graphs,
 * plus seeded off-road obstacles (buildings, trees, boulders, scrub, wrecks, poles) for all presets.
 */

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

function normalizeDeg(deg) {
  const d = Number(deg) || 0;
  return ((d % 360) + 360) % 360;
}

export function hashSeedString(seed) {
  const s = String(seed ?? 'sector-01').trim() || 'sector-01';
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1;
}

export function createSeededRng(seed) {
  let a = typeof seed === 'number' ? ((seed >>> 0) || 1) : hashSeedString(seed);
  return function rng() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomSeedTag() {
  const prefixes = ['sector', 'alpha', 'ridge', 'delta', 'metro', 'canyon', 'harbor', 'pine', 'iron', 'dusk'];
  const p = prefixes[Math.floor(Math.random() * prefixes.length)];
  const n = 100 + Math.floor(Math.random() * 900);
  return `${p}-${n}`;
}

export function pointToSegmentDistSq(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-6) {
    const ex = px - x1;
    const ey = py - y1;
    return { dist2: ex * ex + ey * ey, t: 0, projX: x1, projY: y1 };
  }
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  const ex = px - projX;
  const ey = py - projY;
  return { dist2: ex * ex + ey * ey, t, projX, projY };
}

function finalizeNetwork(roadKey, seedKey, rawSegments, parks = [], originPose = { xM: 0, yM: 0, facingDeg: 0 }) {
  const nodeMap = new Map();
  const nodes = [];
  const adjByNodeId = new Map();

  const getNodeId = (x, y) => {
    const qx = Math.round(x * 2) / 2;
    const qy = Math.round(y * 2) / 2;
    const k = `${qx.toFixed(1)},${qy.toFixed(1)}`;
    let node = nodeMap.get(k);
    if (!node) {
      node = { id: `n_${nodes.length + 1}`, xM: qx, yM: qy };
      nodeMap.set(k, node);
      nodes.push(node);
      adjByNodeId.set(node.id, []);
    }
    return node.id;
  };

  const segments = rawSegments.map((s, idx) => {
    const dx = s.x2 - s.x1;
    const dy = s.y2 - s.y1;
    const lenM = Math.hypot(dx, dy);
    const angleDeg = normalizeDeg(Math.atan2(dx, dy) * RAD_TO_DEG);
    const n1 = getNodeId(s.x1, s.y1);
    const n2 = getNodeId(s.x2, s.y2);
    const seg = {
      id: s.id || `seg_${idx + 1}`,
      x1: Math.round(s.x1 * 100) / 100,
      y1: Math.round(s.y1 * 100) / 100,
      x2: Math.round(s.x2 * 100) / 100,
      y2: Math.round(s.y2 * 100) / 100,
      minX: Math.min(s.x1, s.x2) - s.widthM,
      maxX: Math.max(s.x1, s.x2) + s.widthM,
      minY: Math.min(s.y1, s.y2) - s.widthM,
      maxY: Math.max(s.y1, s.y2) + s.widthM,
      widthM: s.widthM,
      lanes: s.lanes || (s.kind === 'main' || s.kind === 'diagonal' ? 4 : 2),
      kind: s.kind || 'side',
      lenM: Math.max(0.5, lenM),
      angleDeg,
      n1,
      n2
    };
    adjByNodeId.get(n1).push({ seg, atEnd: 1 });
    adjByNodeId.get(n2).push({ seg, atEnd: 2 });
    return seg;
  });

  return { roadKey, seedKey, segments, nodes, adjByNodeId, parks, originPose };
}

function rotPt(u, v, cosA, sinA) {
  return {
    x: u * cosA - v * sinA,
    y: u * sinA + v * cosA
  };
}

function buildUrbanCityNetwork(seedKey) {
  const rng = createSeededRng(`city::${seedKey}`);
  // Gentle district tilt (-6.5° .. +6.5°) so city feels real rather than axis-locked
  const cityTiltDeg = Math.round(((rng() - 0.5) * 13) * 10) / 10;
  const rad = cityTiltDeg * DEG_TO_RAD;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);

  const extent = 760;
  const buildAxisCoords = () => {
    const items = [{ c: 0, kind: 'main', widthM: 14.0, lanes: 4 }];
    [-1, 1].forEach((sign) => {
      let pos = 0;
      let stepCount = 0;
      while (Math.abs(pos) < extent) {
        stepCount++;
        const isMainNext = stepCount % 3 === 0;
        const gap = isMainNext ? (56 + rng() * 34) : (44 + rng() * 28);
        pos += sign * gap;
        if (Math.abs(pos) <= extent) {
          items.push({
            c: Math.round(pos * 10) / 10,
            kind: isMainNext ? 'main' : 'side',
            widthM: isMainNext ? (12.8 + rng() * 1.6) : (7.0 + rng() * 1.4),
            lanes: isMainNext ? 4 : 2
          });
        }
      }
    });
    items.sort((a, b) => a.c - b.c);
    return items;
  };

  const uCols = buildAxisCoords();
  const vRows = buildAxisCoords();

  // Organic curve/step offsets on far side streets & skipped segments for T-junctions/parks
  const rawSegments = [];
  const parks = [];
  let segSeq = 0;

  // Vertical N-S oriented streets (u fixed, v spans between rows)
  for (let i = 0; i < uCols.length; i++) {
    const col = uCols[i];
    for (let j = 0; j < vRows.length - 1; j++) {
      const r0 = vRows[j];
      const r1 = vRows[j + 1];
      // Keep main arterials continuous; omit ~22% of interior side street links for superblocks/parks
      const skipSide = col.kind === 'side' && Math.abs(col.c) > 20 && Math.abs(r0.c) > 20 && rng() < 0.22;
      if (skipSide) {
        if (i < uCols.length - 1 && rng() < 0.45) {
          const nextCol = uCols[i + 1];
          const pCenter = rotPt((col.c + nextCol.c) * 0.5, (r0.c + r1.c) * 0.5, cosA, sinA);
          parks.push({
            xM: pCenter.x,
            yM: pCenter.y,
            wM: Math.max(18, Math.abs(nextCol.c - col.c) - 18),
            dM: Math.max(18, Math.abs(r1.c - r0.c) - 18),
            rotDeg: -cityTiltDeg
          });
        }
        continue;
      }
      const p1 = rotPt(col.c, r0.c, cosA, sinA);
      const p2 = rotPt(col.c, r1.c, cosA, sinA);
      rawSegments.push({
        id: `cseg_${++segSeq}`,
        x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y,
        widthM: Math.round(col.widthM * 10) / 10,
        lanes: col.lanes,
        kind: col.kind
      });
    }
  }

  // Horizontal E-W oriented cross streets (v fixed, u spans between cols)
  for (let j = 0; j < vRows.length; j++) {
    const row = vRows[j];
    for (let i = 0; i < uCols.length - 1; i++) {
      const c0 = uCols[i];
      const c1 = uCols[i + 1];
      const skipSide = row.kind === 'side' && Math.abs(row.c) > 20 && Math.abs(c0.c) > 20 && rng() < 0.22;
      if (skipSide) continue;
      const p1 = rotPt(c0.c, row.c, cosA, sinA);
      const p2 = rotPt(c1.c, row.c, cosA, sinA);
      rawSegments.push({
        id: `cseg_${++segSeq}`,
        x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y,
        widthM: Math.round(row.widthM * 10) / 10,
        lanes: row.lanes,
        kind: row.kind
      });
    }
  }

  // Add 1-2 sweeping Diagonal Boulevards across downtown for organic city character!
  const diagCount = rng() < 0.65 ? 2 : 1;
  for (let d = 0; d < diagCount; d++) {
    const baseOff = (d === 0 ? 1 : -1) * (85 + rng() * 110);
    const slopeAngleDeg = (d === 0 ? 32 : -36) + (rng() - 0.5) * 14;
    const dr = slopeAngleDeg * DEG_TO_RAD;
    const dx = Math.sin(dr);
    const dy = Math.cos(dr);
    const span = 620;
    const pieces = 5;
    for (let p = 0; p < pieces; p++) {
      const t0 = -span + (p / pieces) * (span * 2);
      const t1 = -span + ((p + 1) / pieces) * (span * 2);
      const bend0 = Math.sin(t0 / 260) * 14;
      const bend1 = Math.sin(t1 / 260) * 14;
      const pt0 = rotPt(baseOff + dx * t0 + bend0, dy * t0, cosA, sinA);
      const pt1 = rotPt(baseOff + dx * t1 + bend1, dy * t1, cosA, sinA);
      rawSegments.push({
        id: `cseg_${++segSeq}`,
        x1: pt0.x, y1: pt0.y, x2: pt1.x, y2: pt1.y,
        widthM: 12.5,
        lanes: 4,
        kind: 'diagonal'
      });
    }
  }

  return finalizeNetwork('urban_city', seedKey, rawSegments, parks, { xM: 0, yM: 0, facingDeg: cityTiltDeg });
}

function buildSmallTownNetwork(seedKey) {
  const rng = createSeededRng(`town::${seedKey}`);
  const rawSegments = [];
  const parks = [];
  let segSeq = 0;

  // 1. Winding Main Street / Rural Route Spine passing near (0, 0) from Y=-850 to +850
  const spineAmp1 = 18 + rng() * 26;
  const spineAmp2 = 8 + rng() * 14;
  const spinePhase = (rng() - 0.5) * 0.8;
  const spineSampleX = (y) => {
    const raw = spineAmp1 * Math.sin(y / 210 + spinePhase) + spineAmp2 * Math.sin(y / 95);
    const originShift = spineAmp1 * Math.sin(spinePhase);
    return raw - originShift; // guarantees x(0) === 0
  };
  const spineStep = 45;
  const spinePts = [];
  for (let y = -855; y <= 855; y += spineStep) {
    spinePts.push({ x: spineSampleX(y), y });
  }
  for (let i = 0; i < spinePts.length - 1; i++) {
    rawSegments.push({
      id: `tseg_${++segSeq}`,
      x1: spinePts[i].x, y1: spinePts[i].y,
      x2: spinePts[i + 1].x, y2: spinePts[i + 1].y,
      widthM: 10.2,
      lanes: 2,
      kind: 'main'
    });
  }

  // 2. Angled County Cross-Road cutting organically through town near Y = +25..+95
  const crossY0 = 35 + rng() * 55;
  const snapSpine = spinePts.reduce((best, p) => (Math.abs(p.y - crossY0) < Math.abs(best.y - crossY0) ? p : best), spinePts[0]);
  const crossAngleRad = (74 + rng() * 32) * DEG_TO_RAD; // ~74°..106°
  const cdx = Math.sin(crossAngleRad);
  const cdy = Math.cos(crossAngleRad);
  const makeBranchChain = (sx, sy, angRad, totalLen, segLen, widthM, kind, curveAmp = 0) => {
    const steps = Math.max(2, Math.round(totalLen / segLen));
    let px = sx;
    let py = sy;
    for (let k = 1; k <= steps; k++) {
      const stepAng = angRad + Math.sin(k * 0.7) * curveAmp;
      const nx = px + Math.sin(stepAng) * (totalLen / steps);
      const ny = py + Math.cos(stepAng) * (totalLen / steps);
      rawSegments.push({
        id: `tseg_${++segSeq}`,
        x1: px, y1: py, x2: nx, y2: ny,
        widthM,
        lanes: 2,
        kind
      });
      px = nx;
      py = ny;
    }
    return { endX: px, endY: py };
  };
  makeBranchChain(snapSpine.x, snapSpine.y, crossAngleRad, 780, 65, 9.2, 'main', 0.06);
  makeBranchChain(snapSpine.x, snapSpine.y, crossAngleRad + Math.PI, 780, 65, 9.2, 'main', 0.06);

  // 3. Branching Town Side Streets, 1-2 Short Loops & Cul-de-Sacs within town core (±240m)
  const townAttachIndices = [];
  spinePts.forEach((p, idx) => {
    if (p.y >= -180 && p.y <= 210 && Math.abs(p.y - snapSpine.y) > 38 && idx % 2 === 0) {
      townAttachIndices.push(idx);
    }
  });
  const selectedAttach = townAttachIndices.slice(0, 6);
  const loopAnchorsLeft = [];
  const loopAnchorsRight = [];

  selectedAttach.forEach((idx, bIdx) => {
    const p = spinePts[idx];
    const pNext = spinePts[Math.min(spinePts.length - 1, idx + 1)];
    const spineAng = Math.atan2(pNext.x - p.x, pNext.y - p.y);
    const goRight = (bIdx % 2 === 0);
    const branchAng = spineAng + (goRight ? 1 : -1) * ((76 + rng() * 28) * DEG_TO_RAD);
    const len = 75 + rng() * 95;
    const mid = makeBranchChain(p.x, p.y, branchAng, len, 45, 7.2, 'side', 0.14);
    if (goRight) loopAnchorsRight.push(mid);
    else loopAnchorsLeft.push(mid);

    // Optional small residential spur off longer side streets (cul-de-sac feel)
    if (rng() < 0.65) {
      const spurAng = branchAng + (rng() < 0.5 ? 1 : -1) * ((72 + rng() * 35) * DEG_TO_RAD);
      makeBranchChain(mid.endX, mid.endY, spurAng, 42 + rng() * 48, 30, 6.4, 'side', 0.10);
    }
  });

  // Connect adjacent town street ends on one or both sides into realistic town back-streets!
  [loopAnchorsRight, loopAnchorsLeft].forEach((arr) => {
    for (let i = 0; i < arr.length - 1; i++) {
      if (rng() < 0.72) {
        rawSegments.push({
          id: `tseg_${++segSeq}`,
          x1: arr[i].endX, y1: arr[i].endY,
          x2: arr[i + 1].endX, y2: arr[i + 1].endY,
          widthM: 6.8,
          lanes: 2,
          kind: 'side'
        });
      }
    }
  });

  // Subtle green town park near town square
  parks.push({
    xM: snapSpine.x - cdy * 42 + (rng() - 0.5) * 18,
    yM: snapSpine.y + cdx * 42 + 32,
    wM: 28,
    dM: 24,
    rotDeg: Math.round((rng() - 0.5) * 14)
  });

  const p0 = spinePts.find((p) => p.y >= 0) || { x: 0, y: 0 };
  const p1 = spinePts.find((p) => p.y > 0) || { x: 0, y: 45 };
  const startHeading = normalizeDeg(Math.atan2(p1.x - p0.x, p1.y - p0.y) * RAD_TO_DEG);
  return finalizeNetwork('small_town', seedKey, rawSegments, parks, { xM: 0, yM: 0, facingDeg: Math.round(startHeading * 10) / 10 });
}

const NETWORK_CACHE = new Map();

export function getSeededRoadNetwork(roadKey, rawSeed = 'sector-01') {
  const cleanSeed = String(rawSeed ?? 'sector-01').trim() || 'sector-01';
  const cacheKey = `${roadKey}::${cleanSeed}`;
  if (NETWORK_CACHE.has(cacheKey)) {
    return NETWORK_CACHE.get(cacheKey);
  }
  const net = roadKey === 'small_town'
    ? buildSmallTownNetwork(cleanSeed)
    : buildUrbanCityNetwork(cleanSeed);
  if (NETWORK_CACHE.size >= 16) {
    const firstKey = NETWORK_CACHE.keys().next().value;
    NETWORK_CACHE.delete(firstKey);
  }
  NETWORK_CACHE.set(cacheKey, net);
  return net;
}

/**
 * Find the best road segment in a network near `(xM, yM)`, biasing toward segments aligned with `facingDeg`.
 */
export function findNearestNetworkSegment(net, xM, yM, facingDeg = null) {
  if (!net || !Array.isArray(net.segments) || net.segments.length === 0) return null;
  const hasDir = Number.isFinite(facingDeg);
  const fRad = hasDir ? facingDeg * DEG_TO_RAD : 0;
  const fx = Math.sin(fRad);
  const fy = Math.cos(fRad);

  let bestPhys = null;
  let bestPhysEdgeGap = Infinity;
  let bestGuided = null;
  let bestScore = Infinity;

  for (const seg of net.segments) {
    if (xM < seg.minX - 60 || xM > seg.maxX + 60 || yM < seg.minY - 60 || yM > seg.maxY + 60) continue;
    const hit = pointToSegmentDistSq(xM, yM, seg.x1, seg.y1, seg.x2, seg.y2);
    const distM = Math.sqrt(hit.dist2);
    const edgeGap = distM - seg.widthM * 0.5;
    if (edgeGap < bestPhysEdgeGap) {
      bestPhysEdgeGap = edgeGap;
      bestPhys = { seg, distM, edgeGap, t: hit.t, projX: hit.projX, projY: hit.projY };
    }
    if (hasDir) {
      const sRad = seg.angleDeg * DEG_TO_RAD;
      const align = Math.abs(fx * Math.sin(sRad) + fy * Math.cos(sRad));
      // Strongly prefer segments the car is actually on & aligned with
      const onPavementBonus = edgeGap <= 0.5 ? -8.0 : 0;
      const score = distM + (1 - align) * 14.0 + onPavementBonus;
      if (score < bestScore) {
        bestScore = score;
        bestGuided = { seg, distM, edgeGap, t: hit.t, projX: hit.projX, projY: hit.projY };
      }
    }
  }

  if (!bestPhys) {
    for (const seg of net.segments) {
      const hit = pointToSegmentDistSq(xM, yM, seg.x1, seg.y1, seg.x2, seg.y2);
      const distM = Math.sqrt(hit.dist2);
      const edgeGap = distM - seg.widthM * 0.5;
      if (edgeGap < bestPhysEdgeGap) {
        bestPhysEdgeGap = edgeGap;
        bestPhys = { seg, distM, edgeGap, t: hit.t, projX: hit.projX, projY: hit.projY };
      }
    }
  }
  return { nearest: bestPhys, guided: bestGuided || bestPhys };
}

/**
 * Generate seeded interactive/collidable off-road obstacles & roadside buildings (`generated: true`)
 * for the selected Chase preset and seed, keeping all road corridors strictly clear.
 */
export function generateSeededOffroadProps({
  roadKey = 'highway_sweep',
  seed = 'sector-01',
  centerXM = 0,
  centerYM = 0,
  roadPreset = null,
  sampleRoadPoseAtYFn = null
} = {}) {
  const cleanSeed = String(seed ?? 'sector-01').trim() || 'sector-01';
  const rng = createSeededRng(`props::${roadKey}::${cleanSeed}`);
  const ts = hashSeedString(`${roadKey}::${cleanSeed}`).toString(36).slice(0, 5);
  const props = [];
  let seq = 0;

  const isTooCloseToPlaced = (x, y, padM) => {
    for (const p of props) {
      const rOther = p.shape === 'rect' ? Math.max(p.widthM || 6, p.depthM || 6) * 0.55 : (p.radiusM || 2.5);
      if (Math.hypot(x - p.xM, y - p.yM) < rOther + padM) return true;
    }
    return false;
  };

  if (roadKey === 'urban_city' || roadKey === 'small_town') {
    const net = getSeededRoadNetwork(roadKey, cleanSeed);
    const isCity = roadKey === 'urban_city';
    const minBandX = Math.round(centerXM) - 360;
    const maxBandX = Math.round(centerXM) + 360;
    const minBandY = Math.round(centerYM) - 360;
    const maxBandY = Math.round(centerYM) + 360;

    const minDistToAllRoads = (x, y, halfDiag) => {
      let minGap = Infinity;
      for (const seg of net.segments) {
        if (x < seg.minX - 50 || x > seg.maxX + 50 || y < seg.minY - 50 || y > seg.maxY + 50) continue;
        const d = Math.sqrt(pointToSegmentDistSq(x, y, seg.x1, seg.y1, seg.x2, seg.y2).dist2);
        const gap = d - (seg.widthM * 0.5 + halfDiag);
        if (gap < minGap) minGap = gap;
      }
      return minGap;
    };

    // Place buildings flanking street segments inside valid lots + light poles + town/park trees
    net.segments.forEach((seg, sIdx) => {
      if (seg.maxX < minBandX || seg.minX > maxBandX || seg.maxY < minBandY || seg.minY > maxBandY) return;
      if (seg.lenM < 22) return;
      const segRad = seg.angleDeg * DEG_TO_RAD;
      const fwdX = Math.sin(segRad);
      const fwdY = Math.cos(segRad);
      const rightX = Math.cos(segRad);
      const rightY = -Math.sin(segRad);
      const halfW = seg.widthM * 0.5;

      // Occasional streetlight pole along main avenues / Main St
      if (seg.kind === 'main' && sIdx % 2 === 0 && rng() < 0.75) {
        const side = rng() < 0.5 ? 1 : -1;
        const along = seg.lenM * (0.35 + rng() * 0.30);
        const px = seg.x1 + fwdX * along + rightX * side * (halfW + 1.4);
        const py = seg.y1 + fwdY * along + rightY * side * (halfW + 1.4);
        if (!isTooCloseToPlaced(px, py, 4.0) && props.length < 95) {
          props.push({
            id: `vcg_${ts}_${++seq}`,
            preset: 'vobj_light_pole',
            label: 'Streetlight',
            xM: Math.round(px * 10) / 10,
            yM: Math.round(py * 10) / 10,
            rotationDeg: 0,
            scale: 1.0,
            generated: true
          });
        }
      }

      // Buildings set back from street edge (denser in City, detached lots in Small Town)
      const stepAlong = isCity ? 34 : (Math.hypot(seg.x1, seg.y1) < 260 ? 38 : 95);
      for (let dAlong = 18; dAlong <= seg.lenM - 18; dAlong += stepAlong) {
        if (props.length >= 90) break;
        const sides = isCity ? [-1, 1] : [rng() < 0.5 ? -1 : 1];
        for (const side of sides) {
          if (rng() > (isCity ? 0.62 : 0.42)) continue;
          const bw = isCity ? (11 + rng() * 14) : (7.5 + rng() * 6.0);
          const bd = isCity ? (9 + rng() * 11) : (6.5 + rng() * 4.5);
          const setback = isCity ? (4.0 + bd * 0.5 + rng() * 2.5) : (5.5 + bd * 0.5 + rng() * 5.0);
          const bx = seg.x1 + fwdX * dAlong + rightX * side * (halfW + setback);
          const by = seg.y1 + fwdY * dAlong + rightY * side * (halfW + setback);
          const halfDiag = Math.hypot(bw, bd) * 0.5;
          if (minDistToAllRoads(bx, by, halfDiag) < 2.2) continue;
          if (isTooCloseToPlaced(bx, by, halfDiag + 3.0)) continue;
          props.push({
            id: `vcg_${ts}_${++seq}`,
            preset: 'vobj_building',
            label: isCity ? (bw > 18 ? 'Commercial Block' : 'City Building') : (bw > 11 ? 'Town Storefront' : 'House / Lot'),
            xM: Math.round(bx * 10) / 10,
            yM: Math.round(by * 10) / 10,
            rotationDeg: Math.round(seg.angleDeg),
            scale: 1.0,
            widthM: Math.round(bw * 10) / 10,
            depthM: Math.round(bd * 10) / 10,
            generated: true
          });
        }
      }
    });

    // Trees inside parks & Small Town countryside outskirts
    (net.parks || []).forEach((pk) => {
      for (let t = 0; t < 4 && props.length < 110; t++) {
        const tx = pk.xM + (rng() - 0.5) * Math.max(6, pk.wM - 6);
        const ty = pk.yM + (rng() - 0.5) * Math.max(6, pk.dM - 6);
        if (minDistToAllRoads(tx, ty, 3.0) < 2.5 || isTooCloseToPlaced(tx, ty, 3.5)) continue;
        props.push({
          id: `vcg_${ts}_${++seq}`,
          preset: 'vobj_tree_clump',
          label: 'Park Tree',
          xM: Math.round(tx * 10) / 10,
          yM: Math.round(ty * 10) / 10,
          rotationDeg: 0,
          scale: Math.round((0.85 + rng() * 0.55) * 10) / 10,
          generated: true
        });
      }
    });

    const treeCount = isCity ? 18 : 34;
    for (let k = 0; k < treeCount * 3 && props.length < 120; k++) {
      const tx = centerXM + (rng() - 0.5) * 620;
      const ty = centerYM + (rng() - 0.5) * 620;
      if (isCity && Math.hypot(tx, ty) < 80) continue;
      if (minDistToAllRoads(tx, ty, 3.2) < 3.0 || isTooCloseToPlaced(tx, ty, 4.5)) continue;
      const presetKey = (!isCity && rng() < 0.22) ? 'vobj_boulder' : (rng() < 0.35 ? 'vobj_bush' : 'vobj_tree_clump');
      props.push({
        id: `vcg_${ts}_${++seq}`,
        preset: presetKey,
        label: presetKey === 'vobj_boulder' ? 'Field Boulder' : (presetKey === 'vobj_bush' ? 'Scrub / Hedge' : 'Roadside Tree'),
        xM: Math.round(tx * 10) / 10,
        yM: Math.round(ty * 10) / 10,
        rotationDeg: 0,
        scale: Math.round((0.8 + rng() * 0.7) * 10) / 10,
        generated: true
      });
    }
    return props;
  }

  // Analytical Roads: highway_sweep, mountain_switchback, desert_flats
  const yMin = centerYM - 320;
  const yMax = centerYM + 460;
  const sampleFn = sampleRoadPoseAtYFn || (() => ({ xM: 0, yM: 0, tangentDeg: 0, widthM: 12 }));

  const isOffRoadSafe = (xM, yM, objR) => {
    if (roadKey === 'desert_flats') return Math.hypot(xM - centerXM, yM - centerYM) > 18;
    const pN = sampleFn(roadKey, yM, 'north');
    const halfN = (pN.widthM || 12) * 0.5;
    if (Math.abs(xM - pN.xM) < halfN + objR + 3.2) return false;
    if (roadPreset?.hasOppositeCarriageway) {
      const pS = sampleFn(roadKey, yM, 'south');
      const halfS = (pS.widthM || 10.5) * 0.5;
      if (Math.abs(xM - pS.xM) < halfS + objR + 3.2) return false;
    }
    return true;
  };

  if (roadKey === 'desert_flats') {
    for (let k = 0; k < 56; k++) {
      const xM = centerXM + (rng() - 0.5) * 560;
      const yM = centerYM + (rng() - 0.5) * 560;
      const scale = Math.round((0.75 + rng() * 1.15) * 10) / 10;
      if (!isOffRoadSafe(xM, yM, 2.2 * scale) || isTooCloseToPlaced(xM, yM, 7.0)) continue;
      const r = rng();
      const preset = r < 0.52 ? 'vobj_boulder' : (r < 0.90 ? 'vobj_bush' : 'vobj_wreck');
      props.push({
        id: `vcg_${ts}_${++seq}`,
        preset,
        label: preset === 'vobj_boulder' ? 'Desert Outcrop' : (preset === 'vobj_wreck' ? 'Burned Wreck' : 'Desert Scrub'),
        xM: Math.round(xM * 10) / 10,
        yM: Math.round(yM * 10) / 10,
        rotationDeg: Math.round(rng() * 360),
        scale,
        generated: true
      });
    }
    return props;
  }

  // highway_sweep / mountain_switchback corridor props
  const isMtn = roadKey === 'mountain_switchback';
  const stepY = isMtn ? 22 : 26;
  for (let yM = yMin; yM <= yMax; yM += stepY) {
    const pN = sampleFn(roadKey, yM, 'north');
    const pS = roadPreset?.hasOppositeCarriageway ? sampleFn(roadKey, yM, 'south') : pN;
    // Outer flank props on both left & right sides
    for (const side of [-1, 1]) {
      if (rng() > (isMtn ? 0.85 : 0.72)) continue;
      const baseAnchorX = side < 0 ? (pS.xM - (pS.widthM || 10.5) * 0.5) : (pN.xM + (pN.widthM || 12) * 0.5);
      const latOut = 6.0 + rng() * 38.0;
      const xM = baseAnchorX + side * latOut;
      const scale = Math.round((0.8 + rng() * 0.85) * 10) / 10;
      if (!isOffRoadSafe(xM, yM, 2.4 * scale) || isTooCloseToPlaced(xM, yM, 5.5)) continue;
      const r = rng();
      let preset = 'vobj_tree_clump';
      let label = isMtn ? 'Alpine Pine' : 'Roadside Tree';
      if (isMtn && r < 0.36) {
        preset = 'vobj_boulder';
        label = 'Rockslide Boulder';
      } else if (r > 0.76) {
        preset = 'vobj_bush';
        label = 'Roadside Scrub';
      } else if (!isMtn && latOut < 11.0 && r > 0.62) {
        preset = 'vobj_light_pole';
        label = 'Highway Light Pole';
      }
      props.push({
        id: `vcg_${ts}_${++seq}`,
        preset,
        label,
        xM: Math.round(xM * 10) / 10,
        yM: Math.round(yM * 10) / 10,
        rotationDeg: Math.round(rng() * 360),
        scale,
        generated: true
      });
    }

    // Wide highway median scatter (only where opposing carriageways are far enough apart)
    if (roadPreset?.hasOppositeCarriageway && rng() < 0.35) {
      const gapC2C = pN.xM - pS.xM;
      if (gapC2C >= 25) {
        const medX = (pN.xM + pS.xM) * 0.5 + (rng() - 0.5) * 4.0;
        const scale = Math.round((0.75 + rng() * 0.5) * 10) / 10;
        if (isOffRoadSafe(medX, yM, 2.4 * scale) && !isTooCloseToPlaced(medX, yM, 6.0)) {
          const preset = rng() < 0.65 ? 'vobj_tree_clump' : 'vobj_bush';
          props.push({
            id: `vcg_${ts}_${++seq}`,
            preset,
            label: preset === 'vobj_tree_clump' ? 'Median Tree' : 'Median Scrub',
            xM: Math.round(medX * 10) / 10,
            yM: Math.round(yM * 10) / 10,
            rotationDeg: 0,
            scale,
            generated: true
          });
        }
      }
    }
  }
  return props;
}
