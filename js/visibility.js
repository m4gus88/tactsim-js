export const SMOKE_DENSITY_PRESETS = {
  light: {
    key: 'light',
    label: 'Light Haze',
    kappa: 0.28,
    defaultRadiusM: 5.0
  },
  tactical: {
    key: 'tactical',
    label: 'Tactical Smoke',
    kappa: 0.72,
    defaultRadiusM: 5.5
  },
  dense: {
    key: 'dense',
    label: 'Dense Obscurant',
    kappa: 1.25,
    defaultRadiusM: 6.5
  }
};

export const SMOKE_COLOR_PRESETS = {
  '#cbd5e1': 'White / Gray',
  '#a3e635': 'Green M18',
  '#f87171': 'Red M18',
  '#facc15': 'Yellow M18',
  '#c084fc': 'Violet M18'
};

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

export function computeDownwindVector(windDirDeg = 0) {
  const dir = Number.isFinite(windDirDeg) ? windDirDeg : 0;
  const downAzDeg = (((dir + 180) % 360) + 360) % 360;
  const rad = (downAzDeg * Math.PI) / 180;
  return {
    downAzDeg,
    wx: Math.sin(rad),
    wy: Math.cos(rad)
  };
}

/**
 * Resolve downwind-advected smoke plume lobes for a single smoke cloud/emitter.
 * Uses meteorological windDirDeg ("from" bearing) and windSpeedMs for plume stretch,
 * turbulent broadening, wind-shear dilution, build-up ramp, and burnout dissipation.
 */
export function computeSmokePlumeLobes(cloud, environment = null, obstacles = []) {
  if (!cloud || cloud.dissipated) return [];
  const x0 = Number(cloud.xM) || 0;
  const y0 = Number(cloud.yM) || 0;
  const baseR = clamp(Number(cloud.baseRadiusM) || 5.5, 1.5, 28);
  const presetSpec = SMOKE_DENSITY_PRESETS[cloud.preset] || SMOKE_DENSITY_PRESETS.tactical;
  const peakKappa = Number.isFinite(cloud.peakDensity) && cloud.peakDensity > 0
    ? cloud.peakDensity
    : presetSpec.kappa;

  const ageSec = Math.max(0, Number(cloud.ageSec) || 0);
  const hasDuration = Number.isFinite(cloud.durationSec) && cloud.durationSec > 0;
  const burnDur = hasDuration ? cloud.durationSec : Infinity;
  const fadeDur = Math.max(2, Number(cloud.fadeOutSec) || 12);

  if (ageSec >= burnDur + fadeDur) return [];

  const rampUpSec = cloud.isGmManual ? 0.1 : Math.max(1.0, Number(cloud.rampUpSec) || 7.0);
  const buildFactor = cloud.isGmManual
    ? 1.0
    : clamp(0.28 + 0.72 * (ageSec / rampUpSec), 0.28, 1.0);
  const fadeFactor = ageSec > burnDur
    ? clamp(1 - (ageSec - burnDur) / fadeDur, 0, 1)
    : 1.0;

  const windSpeedMs = Math.max(0, Number(environment?.windSpeedMs) || 0);
  const windDirDeg = Number(environment?.windDirDeg) || 0;
  const { wx, wy } = computeDownwindVector(windDirDeg);

  // Near-ground advective drift speed (~55% of 10m wind)
  const vDrift = 0.55 * windSpeedMs;
  const plumeTime = cloud.isGmManual ? Math.max(8.0, ageSec) : Math.max(1.5, ageSec);
  const tailStart = ageSec > burnDur ? vDrift * (ageSec - burnDur) : 0;
  const minSpan = windSpeedMs < 0.6 ? baseR * 0.25 : baseR * 0.65;
  let plumeSpan = Math.min(28, Math.max(minSpan, vDrift * Math.min(plumeTime, 12)));

  // High solid walls contain/truncate the downwind plume stretch slightly past contact
  if (Array.isArray(obstacles) && obstacles.length > 0 && plumeSpan > 0.5) {
    const startX = x0 + wx * tailStart;
    const startY = y0 + wy * tailStart;
    const rayLen = plumeSpan + baseR * 0.4;
    let nearestWallDist = Infinity;
    for (const obs of obstacles) {
      if (obs.heightTier !== 'high') continue;
      const wdx = obs.x2M - obs.x1M;
      const wdy = obs.y2M - obs.y1M;
      const denom = (wx * rayLen) * wdy - (wy * rayLen) * wdx;
      if (Math.abs(denom) < 1e-8) continue;
      const qpx = obs.x1M - startX;
      const qpy = obs.y1M - startY;
      const u = (qpx * wdy - qpy * wdx) / denom;
      const v = (qpx * (wy * rayLen) - qpy * (wx * rayLen)) / denom;
      if (u > 0.005 && v >= 0 && v <= 1) {
        const distM = u * rayLen;
        if (distM < nearestWallDist) nearestWallDist = distM;
      }
    }
    if (Number.isFinite(nearestWallDist)) {
      plumeSpan = Math.min(plumeSpan, Math.max(0.4, nearestWallDist + 0.6));
    }
  }

  const tailEnd = tailStart + plumeSpan;
  const windDilution = 1 / (1 + 0.12 * windSpeedMs);
  const lobeCount = windSpeedMs < 0.6 && tailStart < 0.2 ? 3 : 6;
  const lobes = [];

  for (let i = 0; i < lobeCount; i++) {
    const t = lobeCount > 1 ? i / (lobeCount - 1) : 0;
    const distDown = tailStart + t * (tailEnd - tailStart);
    const r = baseR * (0.64 + 0.42 * Math.sqrt(distDown / Math.max(2.5, baseR)));
    const taper = 1 - 0.38 * t;
    const kappa = peakKappa * buildFactor * fadeFactor * windDilution * taper;
    if (kappa <= 0.005) continue;
    lobes.push({
      cx: x0 + wx * distDown,
      cy: y0 + wy * distDown,
      r,
      kappa,
      distDown,
      opacity: clamp(0.11 + 0.42 * kappa, 0.06, 0.72)
    });
  }
  return lobes;
}

/**
 * Evaluate the peak optical extinction coefficient (m^-1) across all active smoke
 * clouds at point (xM, yM).
 */
export function evaluatePointSmokeExtinction(smokeClouds, xM, yM, environment = null, obstacles = []) {
  if (!Array.isArray(smokeClouds) || smokeClouds.length === 0) {
    return { totalKappa: 0, maxCloudKappa: 0, activeClouds: 0 };
  }
  let totalKappa = 0;
  let maxCloudKappa = 0;
  let activeClouds = 0;
  for (const cloud of smokeClouds) {
    const lobes = computeSmokePlumeLobes(cloud, environment, obstacles);
    if (lobes.length === 0) continue;
    let cloudK = 0;
    for (const lobe of lobes) {
      const d = Math.hypot(xM - lobe.cx, yM - lobe.cy);
      if (d < lobe.r) {
        const w = 1 - Math.pow(d / lobe.r, 2);
        const k = lobe.kappa * w;
        if (k > cloudK) cloudK = k;
      }
    }
    if (cloudK > 0) {
      totalKappa += cloudK;
      if (cloudK > maxCloudKappa) maxCloudKappa = cloudK;
      activeClouds++;
    }
  }
  return { totalKappa, maxCloudKappa, activeClouds };
}

/**
 * Compute Beer-Lambert sightline visibility, visual contrast, and firearm dispersion penalty
 * between shooter and target (using map endpoints when available, else ambient range).
 */
export function evaluateSightlineVisibility({
  shooter = null,
  target = null,
  rangeM = 20,
  environment = null,
  smokeClouds = [],
  obstacles = [],
  useMapEndpoints = true
} = {}) {
  const envVisM = clamp(
    Number.isFinite(environment?.visibilityM) ? environment.visibilityM : 5000,
    1,
    10000
  );
  const safeRangeM = Math.max(0.5, Number.isFinite(rangeM) ? rangeM : 20);
  const envTau = (3.0 * safeRangeM) / envVisM;

  let smokeTau = 0;
  let atkInSmoke = false;
  let tgtInSmoke = false;
  let maxLocalKappa = 0;

  const hasPositions = Boolean(
    useMapEndpoints &&
    shooter?.pos &&
    target?.pos &&
    Number.isFinite(shooter.pos.xM) &&
    Number.isFinite(target.pos.xM) &&
    Math.hypot(target.pos.xM - shooter.pos.xM, target.pos.yM - shooter.pos.yM) > 0.1
  );

  if (hasPositions && Array.isArray(smokeClouds) && smokeClouds.length > 0) {
    const sx = shooter.pos.xM;
    const sy = shooter.pos.yM;
    const tx = target.pos.xM;
    const ty = target.pos.yM;
    const segLen = Math.hypot(tx - sx, ty - sy);

    const cloudLobes = smokeClouds
      .map((c) => computeSmokePlumeLobes(c, environment, obstacles))
      .filter((l) => l.length > 0);

    if (cloudLobes.length > 0) {
      const steps = Math.min(48, Math.max(16, Math.ceil(segLen / 1.0)));
      const ds = segLen / steps;
      for (let i = 0; i < steps; i++) {
        const u = (i + 0.5) / steps;
        const px = sx + (tx - sx) * u;
        const py = sy + (ty - sy) * u;
        for (const lobes of cloudLobes) {
          let cloudK = 0;
          for (const lobe of lobes) {
            const d = Math.hypot(px - lobe.cx, py - lobe.cy);
            if (d < lobe.r) {
              const w = 1 - Math.pow(d / lobe.r, 2);
              const k = lobe.kappa * w;
              if (k > cloudK) cloudK = k;
            }
          }
          smokeTau += cloudK * ds;
        }
      }

      const atkPt = evaluatePointSmokeExtinction(smokeClouds, sx, sy, environment, obstacles);
      const tgtPt = evaluatePointSmokeExtinction(smokeClouds, tx, ty, environment, obstacles);
      atkInSmoke = atkPt.totalKappa >= 0.08;
      tgtInSmoke = tgtPt.totalKappa >= 0.08;
      maxLocalKappa = Math.max(atkPt.totalKappa, tgtPt.totalKappa);
    }
  }

  // Standing inside an emitter plume degrades silhouette clarity even over short paths
  const localTau = 0.85 * maxLocalKappa * Math.min(1.5, safeRangeM);
  const totalTau = envTau + smokeTau + localTau;
  const contrast = Math.exp(-totalTau);
  const contrastPct = Math.round(contrast * 100);
  const effectiveVisibilityM = totalTau > 1e-4
    ? Math.min(envVisM, Math.round(((3.0 * safeRangeM) / totalTau) * 10) / 10)
    : envVisM;

  // Map visual contrast loss u = 1 - contrast into shooter angular error (MOA) and sway multiplier
  const u = clamp(1 - contrast, 0, 1);
  const hazeSigma = 4.0 * Math.pow(u, 1.6);
  const silhouetteSigma = u > 0.55 ? 28.0 * Math.pow((u - 0.55) / 0.45, 1.7) : 0;
  const blindSigma = u > 0.90 ? 68.0 * Math.pow((u - 0.90) / 0.10, 1.6) : 0;
  const visSigmaMoa = Math.round((hazeSigma + silhouetteSigma + blindSigma) * 100) / 100;
  const swayMult = Math.round((1 + 0.65 * u) * 100) / 100;

  let label = 'Clear Sightline';
  if (contrastPct <= 10) label = 'Blind / Opaque Obscuration';
  else if (contrastPct <= 35) label = 'Heavy Obscuration';
  else if (contrastPct <= 70) label = 'Degraded Visibility';
  else if (contrastPct < 92) label = 'Light Haze';

  return {
    envVisibilityM: envVisM,
    effectiveVisibilityM,
    rangeM: safeRangeM,
    envOpticalDepth: Math.round(envTau * 100) / 100,
    smokeOpticalDepth: Math.round((smokeTau + localTau) * 100) / 100,
    contrast,
    contrastPct,
    impairmentFrac: u,
    visSigmaMoa,
    swayMult,
    atkInSmoke,
    tgtInSmoke,
    inSmoke: atkInSmoke || tgtInSmoke || smokeTau >= 0.25,
    label
  };
}

/**
 * Evaluate short-range visual contrast & local smoke immersion for melee exchanges.
 */
export function evaluateMeleeVisibility({
  attacker = null,
  defender = null,
  distanceM = 1.0,
  environment = null,
  smokeClouds = [],
  obstacles = []
} = {}) {
  const envVisM = clamp(
    Number.isFinite(environment?.visibilityM) ? environment.visibilityM : 5000,
    1,
    10000
  );
  const dist = clamp(Number.isFinite(distanceM) ? distanceM : 1.0, 0.4, 5.0);
  const envTau = (3.0 * dist) / envVisM;

  let localMaxKappa = 0;
  let chordTau = 0;
  let atkInSmoke = false;
  let defInSmoke = false;

  if (Array.isArray(smokeClouds) && smokeClouds.length > 0 && attacker?.pos && defender?.pos) {
    const atkPt = evaluatePointSmokeExtinction(smokeClouds, attacker.pos.xM, attacker.pos.yM, environment, obstacles);
    const defPt = evaluatePointSmokeExtinction(smokeClouds, defender.pos.xM, defender.pos.yM, environment, obstacles);
    atkInSmoke = atkPt.totalKappa >= 0.08;
    defInSmoke = defPt.totalKappa >= 0.08;
    localMaxKappa = Math.max(atkPt.totalKappa, defPt.totalKappa);

    const sight = evaluateSightlineVisibility({
      shooter: attacker,
      target: defender,
      rangeM: dist,
      environment,
      smokeClouds,
      obstacles,
      useMapEndpoints: true
    });
    chordTau = sight.smokeOpticalDepth;
  }

  // Dense smoke inside close quarters overwhelms close-range contrast faster than ambient fog
  const smokeMeleeTau = Math.max(chordTau, 1.55 * localMaxKappa);
  const totalTau = envTau + smokeMeleeTau;
  const contrast = Math.exp(-totalTau);
  const contrastPct = Math.round(contrast * 100);
  const effectiveVisibilityM = totalTau > 1e-4
    ? Math.min(envVisM, Math.round(((3.0 * dist) / totalTau) * 10) / 10)
    : envVisM;

  let label = 'Clear';
  if (contrastPct <= 25) label = 'Blinded / Dense Smoke';
  else if (contrastPct <= 60) label = 'Dim / Smoky';
  else if (contrastPct < 90) label = 'Low Light / Haze';

  return {
    envVisibilityM: envVisM,
    effectiveVisibilityM,
    contrast,
    contrastPct,
    impairmentFrac: clamp(1 - contrast, 0, 1),
    atkInSmoke,
    defInSmoke,
    inSmoke: atkInSmoke || defInSmoke || smokeMeleeTau >= 0.25,
    label
  };
}

/**
 * Step active smoke clouds forward on the Encounter Clock and remove dissipated plumes.
 */
export function stepSmokeClouds(smokeClouds, dtSec) {
  if (!Array.isArray(smokeClouds) || smokeClouds.length === 0 || dtSec <= 0) {
    return Array.isArray(smokeClouds) ? smokeClouds : [];
  }
  const next = [];
  for (const c of smokeClouds) {
    if (!c) continue;
    const ageSec = Math.round(((Number(c.ageSec) || 0) + dtSec) * 100) / 100;
    const hasDur = Number.isFinite(c.durationSec) && c.durationSec > 0;
    const fadeDur = Math.max(2, Number(c.fadeOutSec) || 12);
    if (hasDur && ageSec >= c.durationSec + fadeDur) {
      continue;
    }
    next.push(Object.assign({}, c, { ageSec }));
  }
  return next;
}
