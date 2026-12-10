import { evaluateTerrainSightlineOpticalDepth } from './terrain.js';
import { evaluateMapObjectsSightlineOpticalDepth } from './map-objects.js';
import { isObstacleBlockingAtT, getEffectiveObstacleParams } from './cover-damage.js';

export const AMBIENT_LIGHT_PRESETS = {
  daylight: {
    key: 'daylight',
    label: 'Daylight (Full Sun / Overcast)',
    shortLabel: 'Daylight',
    nakedMaxVisM: 10000
  },
  twilight: {
    key: 'twilight',
    label: 'Twilight / Dusk / Dawn',
    shortLabel: 'Twilight',
    nakedMaxVisM: 160
  },
  starlight: {
    key: 'starlight',
    label: 'Night (Starlight / Quarter Moon)',
    shortLabel: 'Night',
    nakedMaxVisM: 24
  },
  pitch_dark: {
    key: 'pitch_dark',
    label: 'Pitch Dark / Moonless Blackout',
    shortLabel: 'Pitch Dark',
    nakedMaxVisM: 4
  }
};

export const VISION_OPTIC_PRESETS = {
  none: {
    key: 'none',
    label: 'Unaided Eye (Visible Spectrum)',
    shortLabel: 'Unaided',
    kind: 'visible',
    mount: 'eye',
    massKg: 0.0,
    appliesToMelee: true,
    nightCapM: null,
    twilightCapM: null,
    fogMult: 1.0,
    smokeMult: 1.0,
    irSmokeMult: 1.0,
    maxRangeM: 10000,
    aimAssistFactor: 1.0,
    meleeDefModPct: 0
  },
  nvg_gen2: {
    key: 'nvg_gen2',
    label: 'NVG Gen 2+ (I² Goggles)',
    shortLabel: 'NVG Gen2+',
    kind: 'nvg',
    mount: 'head',
    massKg: 0.58,
    appliesToMelee: true,
    nightCapM: 95,
    twilightCapM: 180,
    fogMult: 0.92,
    smokeMult: 1.05,
    irSmokeMult: 1.05,
    maxRangeM: 350,
    aimAssistFactor: 0.95,
    meleeDefModPct: -4
  },
  nvg_gen3: {
    key: 'nvg_gen3',
    label: 'NVG Gen 3 Omni-VIII (Dual-Tube I²)',
    shortLabel: 'NVG Gen3',
    kind: 'nvg',
    mount: 'head',
    massKg: 0.52,
    appliesToMelee: true,
    nightCapM: 260,
    twilightCapM: 420,
    fogMult: 0.95,
    smokeMult: 1.02,
    irSmokeMult: 1.02,
    maxRangeM: 600,
    aimAssistFactor: 1.0,
    meleeDefModPct: -2
  },
  thermal_handheld: {
    key: 'thermal_handheld',
    label: 'Thermal Monocular (Handheld LWIR)',
    shortLabel: 'Thermal Mono',
    kind: 'thermal',
    mount: 'handheld',
    massKg: 0.42,
    appliesToMelee: true,
    nightCapM: 280,
    twilightCapM: 280,
    fogMult: 1.85,
    smokeMult: 0.05,
    irSmokeMult: 0.85,
    maxRangeM: 240,
    aimAssistFactor: 0.68,
    meleeDefModPct: -3
  },
  thermal_wps: {
    key: 'thermal_wps',
    label: 'Thermal Weapon Sight (LWIR Scope)',
    shortLabel: 'Thermal Sight',
    kind: 'thermal',
    mount: 'weapon',
    massKg: 0.78,
    appliesToMelee: false,
    nightCapM: 900,
    twilightCapM: 900,
    fogMult: 2.15,
    smokeMult: 0.04,
    irSmokeMult: 0.82,
    maxRangeM: 950,
    aimAssistFactor: 1.0,
    meleeDefModPct: 0
  },
  fusion_envg: {
    key: 'fusion_envg',
    label: 'ENVG-B Fusion (Gen 3 + Thermal Overlay)',
    shortLabel: 'Fusion ENVG',
    kind: 'fusion',
    mount: 'head',
    massKg: 0.62,
    appliesToMelee: true,
    nightCapM: 320,
    twilightCapM: 480,
    fogMult: 2.0,
    smokeMult: 0.05,
    irSmokeMult: 0.82,
    maxRangeM: 650,
    aimAssistFactor: 1.0,
    meleeDefModPct: -2
  }
};

export const SMOKE_DENSITY_PRESETS = {
  light: {
    key: 'light',
    label: 'Light Haze',
    kappa: 0.28,
    irKappaFactor: 0.03,
    defaultRadiusM: 5.0
  },
  tactical: {
    key: 'tactical',
    label: 'Tactical Smoke',
    kappa: 0.72,
    irKappaFactor: 0.04,
    defaultRadiusM: 5.5
  },
  dense: {
    key: 'dense',
    label: 'Dense Obscurant',
    kappa: 1.25,
    irKappaFactor: 0.06,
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
      if (getEffectiveObstacleParams(obs).effHeightTier !== 'high') continue;
      const wdx = obs.x2M - obs.x1M;
      const wdy = obs.y2M - obs.y1M;
      const denom = (wx * rayLen) * wdy - (wy * rayLen) * wdx;
      if (Math.abs(denom) < 1e-8) continue;
      const qpx = obs.x1M - startX;
      const qpy = obs.y1M - startY;
      const u = (qpx * wdy - qpy * wdx) / denom;
      const v = (qpx * (wy * rayLen) - qpy * (wx * rayLen)) / denom;
      if (u > 0.005 && v >= 0 && v <= 1 && isObstacleBlockingAtT(obs, v)) {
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

export function resolveEffectiveAmbientVisibility({
  opticKey = 'none',
  environment = null,
  isMelee = false
} = {}) {
  const rawOptic = VISION_OPTIC_PRESETS[opticKey] || VISION_OPTIC_PRESETS.none;
  const activeOptic = isMelee && !rawOptic.appliesToMelee ? VISION_OPTIC_PRESETS.none : rawOptic;
  const light = AMBIENT_LIGHT_PRESETS[environment?.ambientLight] || AMBIENT_LIGHT_PRESETS.daylight;
  const envFogM = clamp(Number.isFinite(environment?.visibilityM) ? environment.visibilityM : 5000, 1, 10000);
  const tempC = Number.isFinite(environment?.tempC) ? environment.tempC : 18;

  // Thermal contrast degrades modestly near skin temperature (~34-38°C ambient crossover)
  const tempDelta = Math.abs(35 - tempC);
  const thermalTempFactor = tempDelta < 12 ? clamp(0.66 + 0.34 * (tempDelta / 12), 0.66, 1.0) : 1.0;

  let effAtmosM = Math.min(envFogM, light.nakedMaxVisM);
  let opticFlippedDaylight = false;

  if (activeOptic.kind === 'nvg') {
    if (light.key === 'daylight') {
      effAtmosM = envFogM;
      opticFlippedDaylight = true;
    } else {
      const lightCap = light.key === 'twilight' ? (activeOptic.twilightCapM || 180) : (activeOptic.nightCapM || 95);
      effAtmosM = Math.min(envFogM * activeOptic.fogMult, lightCap);
    }
  } else if (activeOptic.kind === 'thermal') {
    const thermFogM = Math.min(activeOptic.maxRangeM || 800, envFogM * activeOptic.fogMult);
    effAtmosM = thermFogM * thermalTempFactor;
  } else if (activeOptic.kind === 'fusion') {
    const nvgRange = light.key === 'daylight'
      ? envFogM
      : Math.min(envFogM * 0.98, light.key === 'twilight' ? (activeOptic.twilightCapM || 450) : (activeOptic.nightCapM || 320));
    const thermRange = Math.min(activeOptic.maxRangeM || 650, envFogM * activeOptic.fogMult) * thermalTempFactor;
    effAtmosM = Math.max(nvgRange, thermRange);
  }

  return {
    optic: activeOptic,
    rawOptic,
    opticFlippedDaylight,
    light,
    envFogM,
    effAtmosM: Math.max(0.5, effAtmosM),
    thermalTempFactor
  };
}

function getSmokeOpticMultiplier(cloud, optic) {
  if (!optic || optic.kind === 'visible' || optic.kind === 'nvg') {
    return optic?.smokeMult || 1.0;
  }
  if (cloud?.irBlocking) return optic.irSmokeMult || 0.85;
  const presetSpec = SMOKE_DENSITY_PRESETS[cloud?.preset] || SMOKE_DENSITY_PRESETS.tactical;
  return Math.max(optic.smokeMult || 0.14, presetSpec.irKappaFactor || 0.14);
}

/**
 * Evaluate the peak optical extinction coefficient (m^-1) across all active smoke
 * clouds at point (xM, yM) for a given vision optic.
 */
export function evaluatePointSmokeExtinction(smokeClouds, xM, yM, environment = null, obstacles = [], optic = null) {
  if (!Array.isArray(smokeClouds) || smokeClouds.length === 0) {
    return { totalKappa: 0, maxCloudKappa: 0, activeClouds: 0 };
  }
  let totalKappa = 0;
  let maxCloudKappa = 0;
  let activeClouds = 0;
  for (const cloud of smokeClouds) {
    const lobes = computeSmokePlumeLobes(cloud, environment, obstacles);
    if (lobes.length === 0) continue;
    const mult = getSmokeOpticMultiplier(cloud, optic);
    let cloudK = 0;
    for (const lobe of lobes) {
      const d = Math.hypot(xM - lobe.cx, yM - lobe.cy);
      if (d < lobe.r) {
        const w = 1 - Math.pow(d / lobe.r, 2);
        const k = lobe.kappa * mult * w;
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
 * between shooter and target (using map endpoints and shooter's equipped vision optic).
 */
export function evaluateSightlineVisibility({
  shooter = null,
  target = null,
  rangeM = 20,
  environment = null,
  smokeClouds = [],
  obstacles = [],
  terrainFeatures = [],
  mapObjects = [],
  useMapEndpoints = true,
  opticKey = null
} = {}) {
  const chosenOpticKey = opticKey || shooter?.visionOptic || 'none';
  const amb = resolveEffectiveAmbientVisibility({
    opticKey: chosenOpticKey,
    environment,
    isMelee: false
  });
  const optic = amb.optic;
  const safeRangeM = Math.max(0.5, Number.isFinite(rangeM) ? rangeM : 20);
  const envTau = (3.0 * safeRangeM) / amb.effAtmosM;

  let smokeTau = 0;
  let atkInSmoke = false;
  let tgtInSmoke = false;
  let maxLocalKappa = 0;
  let irBlockedHit = false;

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

    const cloudEntries = smokeClouds
      .map((c) => ({ cloud: c, lobes: computeSmokePlumeLobes(c, environment, obstacles) }))
      .filter((e) => e.lobes.length > 0);

    if (cloudEntries.length > 0) {
      const steps = Math.min(48, Math.max(16, Math.ceil(segLen / 1.0)));
      const ds = segLen / steps;
      for (let i = 0; i < steps; i++) {
        const u = (i + 0.5) / steps;
        const px = sx + (tx - sx) * u;
        const py = sy + (ty - sy) * u;
        for (const entry of cloudEntries) {
          const mult = getSmokeOpticMultiplier(entry.cloud, optic);
          let cloudK = 0;
          for (const lobe of entry.lobes) {
            const d = Math.hypot(px - lobe.cx, py - lobe.cy);
            if (d < lobe.r) {
              const w = 1 - Math.pow(d / lobe.r, 2);
              const k = lobe.kappa * mult * w;
              if (k > cloudK) cloudK = k;
            }
          }
          if (cloudK > 0) {
            if (entry.cloud.irBlocking) irBlockedHit = true;
            smokeTau += cloudK * ds;
          }
        }
      }

      const atkPt = evaluatePointSmokeExtinction(smokeClouds, sx, sy, environment, obstacles, optic);
      const tgtPt = evaluatePointSmokeExtinction(smokeClouds, tx, ty, environment, obstacles, optic);
      atkInSmoke = atkPt.totalKappa >= 0.06;
      tgtInSmoke = tgtPt.totalKappa >= 0.06;
      maxLocalKappa = Math.max(atkPt.totalKappa, tgtPt.totalKappa);
    }
  }

  // Standing inside an emitter plume degrades silhouette clarity even over short paths
  const localTau = 0.85 * maxLocalKappa * Math.min(1.5, safeRangeM);
  const terrainRes = hasPositions && Array.isArray(terrainFeatures) && terrainFeatures.length > 0
    ? evaluateTerrainSightlineOpticalDepth(terrainFeatures, shooter.pos.xM, shooter.pos.yM, target.pos.xM, target.pos.yM, optic)
    : { opticalDepth: 0, hitFoliage: false };
  const objRes = hasPositions && Array.isArray(mapObjects) && mapObjects.length > 0
    ? evaluateMapObjectsSightlineOpticalDepth(mapObjects, shooter.pos.xM, shooter.pos.yM, target.pos.xM, target.pos.yM, optic)
    : { opticalDepth: 0, hitFoliage: false };
  const terrainTau = (terrainRes.opticalDepth || 0) + (objRes.opticalDepth || 0);
  const totalTau = envTau + smokeTau + localTau + terrainTau;
  const contrast = Math.exp(-totalTau);
  const contrastPct = Math.round(contrast * 100);
  const effectiveVisibilityM = totalTau > 1e-4
    ? Math.min(Math.round(amb.effAtmosM * 10) / 10, Math.round(((3.0 * safeRangeM) / totalTau) * 10) / 10)
    : Math.round(amb.effAtmosM * 10) / 10;

  // Map visual contrast loss u = 1 - contrast into shooter angular error (MOA) and sway multiplier
  const u = clamp(1 - contrast, 0, 1);
  const hazeSigma = 4.0 * Math.pow(u, 1.6);
  const silhouetteSigma = u > 0.55 ? 28.0 * Math.pow((u - 0.55) / 0.45, 1.7) : 0;
  const blindSigma = u > 0.90 ? 68.0 * Math.pow((u - 0.90) / 0.10, 1.6) : 0;
  // Handheld thermal monocular cannot act as a zeroed rifle optic; when unaided eye can't see target, apply ~3.8 MOA pointing scatter floor
  let visSigmaMoa = hazeSigma + silhouetteSigma + blindSigma;
  if (optic.aimAssistFactor < 1.0 && amb.light.nakedMaxVisM < safeRangeM) {
    visSigmaMoa = Math.max(visSigmaMoa, 3.8 * (1 - optic.aimAssistFactor) * 3.0);
  }
  visSigmaMoa = Math.round(visSigmaMoa * 100) / 100;
  const swayMult = Math.round((1 + 0.65 * u) * 100) / 100;

  let label = 'Clear Sightline';
  if (contrastPct <= 10) label = 'Blind / Opaque Obscuration';
  else if (contrastPct <= 35) label = 'Heavy Obscuration';
  else if (contrastPct <= 70) label = 'Degraded Visibility';
  else if (contrastPct < 92) label = 'Light Haze';

  return {
    envVisibilityM: amb.envFogM,
    ambientLight: amb.light.key,
    ambientLightLabel: amb.light.shortLabel,
    opticKey: optic.key,
    opticShortLabel: amb.opticFlippedDaylight ? 'Unaided (Day)' : optic.shortLabel,
    effectiveVisibilityM,
    rangeM: safeRangeM,
    envOpticalDepth: Math.round(envTau * 100) / 100,
    smokeOpticalDepth: Math.round((smokeTau + localTau) * 100) / 100,
    terrainOpticalDepth: Math.round(terrainTau * 100) / 100,
    inFoliage: Boolean(terrainRes.hitFoliage),
    irBlockedHit,
    contrast,
    contrastPct,
    impairmentFrac: u,
    visSigmaMoa,
    swayMult,
    atkInSmoke,
    tgtInSmoke,
    inSmoke: atkInSmoke || tgtInSmoke || smokeTau >= 0.18,
    label
  };
}

/**
 * Evaluate short-range visual contrast & local smoke immersion for melee exchanges,
 * resolving attacker and defender equipped optics independently.
 */
export function evaluateMeleeVisibility({
  attacker = null,
  defender = null,
  distanceM = 1.0,
  environment = null,
  smokeClouds = [],
  obstacles = [],
  terrainFeatures = [],
  mapObjects = []
} = {}) {
  const dist = clamp(Number.isFinite(distanceM) ? distanceM : 1.0, 0.4, 5.0);

  const evalSide = (combatant, other) => {
    const opticKey = combatant?.visionOptic || 'none';
    const amb = resolveEffectiveAmbientVisibility({ opticKey, environment, isMelee: true });
    const optic = amb.optic;
    const envTau = (3.0 * dist) / amb.effAtmosM;

    let localMaxKappa = 0;
    let smokeChordTau = 0;
    let terrainChordTau = 0;
    let selfInSmoke = false;
    let otherInSmoke = false;

    if (((Array.isArray(smokeClouds) && smokeClouds.length > 0) || (Array.isArray(terrainFeatures) && terrainFeatures.length > 0) || (Array.isArray(mapObjects) && mapObjects.length > 0)) && combatant?.pos && other?.pos) {
      const sPt = evaluatePointSmokeExtinction(smokeClouds, combatant.pos.xM, combatant.pos.yM, environment, obstacles, optic);
      const oPt = evaluatePointSmokeExtinction(smokeClouds, other.pos.xM, other.pos.yM, environment, obstacles, optic);
      selfInSmoke = sPt.totalKappa >= 0.06;
      otherInSmoke = oPt.totalKappa >= 0.06;
      localMaxKappa = Math.max(sPt.totalKappa, oPt.totalKappa);

      const sight = evaluateSightlineVisibility({
        shooter: combatant,
        target: other,
        rangeM: dist,
        environment,
        smokeClouds,
        obstacles,
        terrainFeatures,
        mapObjects,
        useMapEndpoints: true,
        opticKey: optic.key
      });
      smokeChordTau = sight.smokeOpticalDepth || 0;
      terrainChordTau = sight.terrainOpticalDepth || 0;
    }

    const smokeMeleeTau = Math.max(smokeChordTau, 1.55 * localMaxKappa);
    const totalTau = envTau + smokeMeleeTau + terrainChordTau;
    const contrast = Math.exp(-totalTau);
    const contrastPct = Math.round(contrast * 100);
    const effectiveVisibilityM = totalTau > 1e-4
      ? Math.min(Math.round(amb.effAtmosM * 10) / 10, Math.round(((3.0 * dist) / totalTau) * 10) / 10)
      : Math.round(amb.effAtmosM * 10) / 10;

    return {
      opticKey: optic.key,
      opticShortLabel: amb.opticFlippedDaylight ? 'Unaided (Day)' : optic.shortLabel,
      meleeDefModPct: amb.opticFlippedDaylight ? 0 : (optic.meleeDefModPct || 0),
      contrast,
      contrastPct,
      effectiveVisibilityM,
      selfInSmoke,
      otherInSmoke,
      inSmoke: selfInSmoke || otherInSmoke || smokeMeleeTau >= 0.18,
      inFoliage: terrainChordTau >= 0.08
    };
  };

  const atkSide = evalSide(attacker, defender);
  const defSide = evalSide(defender, attacker);
  const anySmoke = atkSide.inSmoke || defSide.inSmoke;
  const anyFoliage = atkSide.inFoliage || defSide.inFoliage;

  let label = 'Clear';
  if (anyFoliage && !anySmoke) {
    if (atkSide.contrastPct <= 25) label = 'Heavy Foliage';
    else if (atkSide.contrastPct <= 60) label = 'Dense Brush / Foliage';
    else if (atkSide.contrastPct < 90) label = 'Light Foliage';
  } else if (anyFoliage && anySmoke) {
    if (atkSide.contrastPct <= 25) label = 'Blinded / Smoke + Foliage';
    else if (atkSide.contrastPct <= 60) label = 'Smoke + Foliage';
    else if (atkSide.contrastPct < 90) label = 'Haze + Foliage';
  } else {
    if (atkSide.contrastPct <= 25) label = 'Blinded / Dense Smoke';
    else if (atkSide.contrastPct <= 60) label = 'Dim / Smoky';
    else if (atkSide.contrastPct < 90) label = 'Low Light / Haze';
  }

  return {
    envVisibilityM: clamp(Number.isFinite(environment?.visibilityM) ? environment.visibilityM : 5000, 1, 10000),
    effectiveVisibilityM: atkSide.effectiveVisibilityM,
    contrast: atkSide.contrast,
    atkContrast: atkSide.contrast,
    defContrast: defSide.contrast,
    contrastPct: atkSide.contrastPct,
    defContrastPct: defSide.contrastPct,
    atkOpticShort: atkSide.opticShortLabel,
    defOpticShort: defSide.opticShortLabel,
    defOpticDefModPct: defSide.meleeDefModPct,
    impairmentFrac: clamp(1 - atkSide.contrast, 0, 1),
    atkInSmoke: atkSide.selfInSmoke,
    defInSmoke: defSide.selfInSmoke,
    inSmoke: anySmoke,
    inFoliage: anyFoliage,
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
