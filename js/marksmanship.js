import { solveExactBallisticHoldover } from './ballistics.js';
import { resolveEffectiveWeaponSetup } from './attachments.js';
import { getGameSettings, scaleSkillValue } from './settings.js';

const DEG_TO_RAD = Math.PI / 180;
const MOA_TO_RAD = Math.PI / (180 * 60);

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function sampleStandardNormal(rng = Math.random) {
  let u1 = 0;
  while (u1 <= 1e-12) u1 = rng();
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/**
 * Inverse normal CDF (Acklam's approximation) for mapping d100 rolls onto signed z-scores.
 */
function inverseNormalCdf(p) {
  const c = clamp(p, 0.002, 0.998);
  const a1 = -3.969683028665376e1;
  const a2 = 2.209460984245205e2;
  const a3 = -2.759285104469687e2;
  const a4 = 1.38357751867269e2;
  const a5 = -3.066479806614716e1;
  const a6 = 2.506628277459239;
  const b1 = -5.447609879822406e1;
  const b2 = 1.615858368580409e2;
  const b3 = -1.556989798598866e2;
  const b4 = 6.680131188771972e1;
  const b5 = -1.328068155288572e1;
  const c1 = -7.784894002430293e-3;
  const c2 = -3.223964580411365e-1;
  const c3 = -2.400758277161838;
  const c4 = -2.549732539343734;
  const c5 = 4.374664141464968;
  const c6 = 2.938163982698783;
  const d1 = 7.784695709041462e-3;
  const d2 = 3.224671290700398e-1;
  const d3 = 2.445134137142996;
  const d4 = 3.754408661907416;
  const plow = 0.02425;
  const phigh = 1 - plow;

  if (c < plow) {
    const q = Math.sqrt(-2 * Math.log(c));
    return (((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) /
      ((((d1 * q + d2) * q + d3) * q + d4) * q + 1);
  }
  if (c > phigh) {
    const q = Math.sqrt(-2 * Math.log(1 - c));
    return -(((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) /
      ((((d1 * q + d2) * q + d3) * q + d4) * q + 1);
  }
  const q = c - 0.5;
  const r = q * q;
  return ((((((a1 * r + a2) * r + a3) * r + a4) * r + a5) * r + a6) * q) /
    (((((b1 * r + b2) * r + b3) * r + b4) * r + b5) * r + 1);
}

/**
 * Normalize a persisted combatant firingSolution state (or return null).
 */
export function normalizeFiringSolution(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (!Number.isFinite(raw.elevMoa) && !Number.isFinite(raw.windMoa)) return null;
  return {
    active: raw.active !== false,
    applyHold: raw.applyHold !== false,
    effort: ['deliberate', 'hasty', 'manual'].includes(raw.effort) ? raw.effort : 'deliberate',
    elevMoa: Math.round((Number(raw.elevMoa) || 0) * 100) / 100,
    windMoa: Math.round((Number(raw.windMoa) || 0) * 100) / 100,
    exactElevMoa: Math.round((Number(raw.exactElevMoa) || 0) * 100) / 100,
    exactWindMoa: Math.round((Number(raw.exactWindMoa) || 0) * 100) / 100,
    targetId: raw.targetId || null,
    weaponId: raw.weaponId || null,
    ammoId: raw.ammoId || null,
    sightMode: raw.sightMode === 'bore' ? 'bore' : 'zeroed',
    solvedAtClockSec: Number.isFinite(raw.solvedAtClockSec) ? raw.solvedAtClockSec : 0,
    solvedRangeM: Number.isFinite(raw.solvedRangeM) ? raw.solvedRangeM : 100,
    solvedShooterX: Number.isFinite(raw.solvedShooterX) ? raw.solvedShooterX : 0,
    solvedShooterY: Number.isFinite(raw.solvedShooterY) ? raw.solvedShooterY : 0,
    solvedTargetX: Number.isFinite(raw.solvedTargetX) ? raw.solvedTargetX : 0,
    solvedTargetY: Number.isFinite(raw.solvedTargetY) ? raw.solvedTargetY : 0,
    solvedWindSpeed: Number.isFinite(raw.solvedWindSpeed) ? raw.solvedWindSpeed : 0,
    solvedWindDir: Number.isFinite(raw.solvedWindDir) ? raw.solvedWindDir : 0,
    solvedTempC: Number.isFinite(raw.solvedTempC) ? raw.solvedTempC : 18,
    solvedPressureHpa: Number.isFinite(raw.solvedPressureHpa) ? raw.solvedPressureHpa : 1013,
    qualityPct: Number.isFinite(raw.qualityPct) ? clamp(Math.round(raw.qualityPct), 0, 100) : 100,
    durationSec: Number.isFinite(raw.durationSec) ? Math.max(0.2, raw.durationSec) : 2.0,
    estRangeM: Number.isFinite(raw.estRangeM) ? raw.estRangeM : 100,
    estWindCrossMs: Number.isFinite(raw.estWindCrossMs) ? raw.estWindCrossMs : 0,
    residualErrCm: Number.isFinite(raw.residualErrCm) ? raw.residualErrCm : 0,
    d100Roll: Number.isFinite(raw.d100Roll) ? Math.round(raw.d100Roll) : null,
    isAutoRoll: raw.isAutoRoll !== false,
    breakdown: raw.breakdown && typeof raw.breakdown === 'object' ? Object.assign({}, raw.breakdown) : null
  };
}

/**
 * Compute real-time duration (seconds) required to calculate a long-range firing solution
 * (range estimation, wind reading, slope & density adjustment, scope dialing).
 */
export function computeCalcSolutionDurationSec({
  shooter,
  weapon = null,
  geometry = {},
  environment = {},
  effort = 'deliberate',
  visibility = null
} = {}) {
  const gs = getGameSettings();
  const rawMk = Number.isFinite(shooter?.marksmanship) ? shooter.marksmanship : (Number.isFinite(shooter?.skill) ? shooter.skill : 5);
  const mk = shooter?._medCaps ? clamp(rawMk, 1, 10) : scaleSkillValue(rawMk, gs);
  const p = (mk - 1) / 9;
  const rangeM = Math.max(1, Number(geometry?.rangeM) || 100);
  const windMs = Math.max(0, Number(environment?.windSpeedMs) || 0);
  const elevDeg = Math.abs(Number(geometry?.elevationDeg) || 0);
  const tempC = Number.isFinite(environment?.tempC) ? environment.tempC : 18;
  const pressHpa = Number.isFinite(environment?.pressureHpa) ? environment.pressureHpa : 1013;

  // Base mental/dope calculation grows logarithmically with distance
  let sec = 0.65 + 1.45 * Math.log1p(rangeM / 85);
  if (windMs >= 1.2) sec += 0.55;
  if (windMs >= 5.0) sec += 0.45;
  if (elevDeg >= 5) sec += 0.40;
  if (Math.abs(tempC - 15) >= 14 || Math.abs(pressHpa - 1013) >= 35) sec += 0.35;
  if (visibility && Number.isFinite(visibility.contrastPct) && visibility.contrastPct < 65) {
    sec += 0.45;
  }

  // Skilled marksmen work faster and recognize dope holds immediately; scopes/bipods help steady the read
  const setup = weapon ? resolveEffectiveWeaponSetup(weapon, shooter, { rangeM }) : null;
  const skillTimeMult = 1.45 - 0.80 * Math.pow(p, 0.85);
  const effortMult = effort === 'hasty' ? 0.45 : effort === 'manual' ? 0.35 : 1.0;
  // Slightly faster if using night/thermal imaging contrast aids or magnified scope reticle
  const opticBonus = shooter?.visionOptic && shooter.visionOptic !== 'none' ? 0.94 : 1.0;
  const attBonus = setup ? setup.calcTimeMult : 1.0;

  const pace = Math.max(0.25, gs?.actionPaceScale ?? 1.0);
  return Math.round(clamp((sec * skillTimeMult * effortMult * opticBonus * attBonus) / pace, 0.4, 18.0) * 10) / 10;
}

/**
 * Calculate a physical ballistic firing solution (elevation & windage hold/dial)
 * driven by Marksmanship skill, calculation effort/time, visibility, and environmental estimation.
 */
export function computeFiringSolution({
  shooter,
  weapon,
  ammo,
  geometry,
  environment,
  visibility = null,
  effort = 'deliberate',
  d100Roll = null,
  sightMode = 'zeroed',
  clockSec = 0,
  target = null,
  rng = Math.random
}) {
  const gs = getGameSettings();
  const rawMk = Number.isFinite(shooter?.marksmanship) ? shooter.marksmanship : (Number.isFinite(shooter?.skill) ? shooter.skill : 5);
  const mk = shooter?._medCaps ? clamp(rawMk, 1, 10) : scaleSkillValue(rawMk, gs);
  const p = (mk - 1) / 9;

  const trueRangeM = Math.max(1, Number(geometry?.rangeM) || 100);
  const trueElevDeg = Number(geometry?.elevationDeg) || 0;
  const trueAzDeg = Number(geometry?.azimuthDeg) || 0;
  const trueLatDeg = Number(geometry?.latitudeDeg) || 0;
  const trueTempC = Number.isFinite(environment?.tempC) ? environment.tempC : 18;
  const truePressHpa = Number.isFinite(environment?.pressureHpa) ? environment.pressureHpa : 1013;
  const trueHumPct = Number.isFinite(environment?.humidityPct) ? environment.humidityPct : 55;
  const trueWindMs = Math.max(0, Number(environment?.windSpeedMs) || 0);
  const trueWindDir = Number(environment?.windDirDeg) || 0;

  const relWindRad = (trueWindDir - trueAzDeg) * DEG_TO_RAD;
  const trueWindDownMs = -trueWindMs * Math.cos(relWindRad);
  const trueWindCrossMs = -trueWindMs * Math.sin(relWindRad);

  // Compute exact true-physics holdover first (for residual accuracy & breakdown)
  const exact = solveExactBallisticHoldover({
    shooter,
    weapon,
    ammo,
    geometry: {
      rangeM: trueRangeM,
      elevationDeg: trueElevDeg,
      azimuthDeg: trueAzDeg,
      latitudeDeg: trueLatDeg
    },
    environment: {
      tempC: trueTempC,
      pressureHpa: truePressHpa,
      humidityPct: trueHumPct,
      windSpeedMs: trueWindMs,
      windDirDeg: trueWindDir
    },
    sightMode,
    includeSpinDrift: true,
    includeCoriolis: true
  });

  // Determine estimation error multipliers from Marksmanship skill, effort, scope optics & visibility
  const setup = weapon ? resolveEffectiveWeaponSetup(weapon, shooter, { rangeM: trueRangeM }) : null;
  const effortErrMult = effort === 'hasty' ? 1.65 : 1.0;
  const contrastPct = visibility && Number.isFinite(visibility.contrastPct) ? visibility.contrastPct : 100;
  const visErrMult = contrastPct < 100 ? clamp(1 + (100 - contrastPct) * 0.0085, 1.0, 2.1) : 1.0;

  const rangeSigmaFrac = (0.12 - 0.102 * Math.pow(p, 0.90)) * effortErrMult * visErrMult * (setup?.rangeErrMult ?? 1.0);
  const windSigmaMs = (0.35 + 2.15 * Math.pow(1 - p, 1.35)) * effortErrMult * visErrMult;

  const densityCompFrac = clamp((0.18 + 0.82 * Math.pow(p, 0.85)) * (effort === 'hasty' ? 0.72 : 1.0), 0.12, 1.0);
  const elevAngleCompFrac = clamp((0.25 + 0.75 * Math.pow(p, 0.85)) * (effort === 'hasty' ? 0.78 : 1.0), 0.18, 1.0);
  const aeroCompFrac = clamp((p - 0.18) / 0.82 * (effort === 'hasty' ? 0.65 : 1.0), 0, 1.0);

  const hasCustomRoll = Number.isFinite(d100Roll) && d100Roll >= 1 && d100Roll <= 100;
  const usedRoll = hasCustomRoll ? Math.round(d100Roll) : (Math.floor(rng() * 100) + 1);

  let zRange = 0;
  let zWind = 0;
  if (hasCustomRoll) {
    // Low d100 = tiny error (1 -> ~0.04 sigma), High d100 = large misread
    const mag = inverseNormalCdf(0.5 + 0.495 * ((usedRoll - 0.5) / 100));
    const rangeSign = usedRoll === 1 ? 1 : (usedRoll % 2 === 0 ? -1 : 1);
    const windSign = usedRoll === 1 ? 1 : (usedRoll % 3 === 0 ? 1 : -1);
    zRange = rangeSign * mag * 0.85;
    zWind = windSign * mag * 0.90;
  } else {
    zRange = sampleStandardNormal(rng);
    zWind = sampleStandardNormal(rng);
  }

  // Range misestimation fades to tiny (<0.5m) inside close CQB range
  const rawRangeErrFrac = clamp(zRange * rangeSigmaFrac, -0.32, 0.35);
  const estRangeM = trueRangeM <= 35
    ? trueRangeM
    : Math.max(10, Math.round(trueRangeM * (1 + rawRangeErrFrac) * 10) / 10);

  // Wind estimation error (crosswind error dominates horizontal POI; partial downrange estimate)
  const crossErrMs = zWind * windSigmaMs * (trueWindMs < 0.3 ? 0.25 : 1.0);
  const estWindCrossMs = trueWindCrossMs + crossErrMs;
  const estWindDownMs = trueWindDownMs + 0.4 * crossErrMs;
  const estWindSpeedMs = Math.max(0, Math.hypot(estWindCrossMs, estWindDownMs));
  // Convert perceived (windDown, windCross) back to windDirDeg relative to trueAzDeg
  const estRelWindRad = estWindSpeedMs > 0.01 ? Math.atan2(-estWindCrossMs, -estWindDownMs) : 0;
  const estWindDirDeg = ((trueAzDeg + estRelWindRad / DEG_TO_RAD) % 360 + 360) % 360;

  // Perceived atmosphere (low skill ignores temp/pressure/humidity deviation from ICAO standard)
  const estTempC = 15 + (trueTempC - 15) * densityCompFrac;
  const estPressHpa = 1013 + (truePressHpa - 1013) * densityCompFrac;
  const estHumPct = 50 + (trueHumPct - 50) * densityCompFrac;
  const estElevDeg = trueElevDeg * elevAngleCompFrac;

  const perceived = solveExactBallisticHoldover({
    shooter,
    weapon,
    ammo,
    geometry: {
      rangeM: estRangeM,
      elevationDeg: estElevDeg,
      azimuthDeg: trueAzDeg,
      latitudeDeg: trueLatDeg
    },
    environment: {
      tempC: estTempC,
      pressureHpa: estPressHpa,
      humidityPct: estHumPct,
      windSpeedMs: estWindSpeedMs,
      windDirDeg: estWindDirDeg
    },
    sightMode,
    includeSpinDrift: aeroCompFrac >= 0.45,
    includeCoriolis: aeroCompFrac >= 0.55
  });

  // Apply fractional Coriolis/Spin compensation smoothly across mid-tier Marksmanship (0.2..0.6)
  let dialElevMoa = perceived.elevMoa;
  let dialWindMoa = perceived.windMoa;
  if (aeroCompFrac > 0 && aeroCompFrac < 0.55) {
    const exactNoAero = solveExactBallisticHoldover({
      shooter,
      weapon,
      ammo,
      geometry: { rangeM: estRangeM, elevationDeg: estElevDeg, azimuthDeg: trueAzDeg, latitudeDeg: trueLatDeg },
      environment: { tempC: estTempC, pressureHpa: estPressHpa, humidityPct: estHumPct, windSpeedMs: estWindSpeedMs, windDirDeg: estWindDirDeg },
      sightMode,
      includeSpinDrift: false,
      includeCoriolis: false
    });
    dialElevMoa = exactNoAero.elevMoa + (perceived.elevMoa - exactNoAero.elevMoa) * aeroCompFrac;
    dialWindMoa = exactNoAero.windMoa + (perceived.windMoa - exactNoAero.windMoa) * aeroCompFrac;
  }

  const cmPerMoa = Math.max(0.01, trueRangeM * 100 * MOA_TO_RAD);
  const dElevMoa = dialElevMoa - exact.elevMoa;
  const dWindMoa = dialWindMoa - exact.windMoa;
  const errMoa = Math.hypot(dElevMoa, dWindMoa);
  const residualErrCm = Math.round(errMoa * cmPerMoa * 10) / 10;
  const uncompTotCm = Math.max(1, Math.hypot(exact.uncompXCm, exact.uncompYCm));
  const improvementRatio = clamp(1 - residualErrCm / Math.max(uncompTotCm, trueRangeM * 0.14), 0, 1);
  const qualityPct = Math.round(improvementRatio * 100);
  const durationSec = computeCalcSolutionDurationSec({ shooter, weapon, geometry, environment, effort, visibility });

  return {
    active: true,
    applyHold: true,
    effort,
    elevMoa: Math.round(dialElevMoa * 100) / 100,
    windMoa: Math.round(dialWindMoa * 100) / 100,
    exactElevMoa: Math.round(exact.elevMoa * 100) / 100,
    exactWindMoa: Math.round(exact.windMoa * 100) / 100,
    targetId: target?.id || null,
    weaponId: weapon?.id || null,
    ammoId: ammo?.id || null,
    sightMode,
    solvedAtClockSec: Math.round(clockSec * 10) / 10,
    solvedRangeM: Math.round(trueRangeM * 10) / 10,
    solvedShooterX: shooter?.pos?.xM ?? 0,
    solvedShooterY: shooter?.pos?.yM ?? 0,
    solvedTargetX: target?.pos?.xM ?? 0,
    solvedTargetY: target?.pos?.yM ?? 0,
    solvedWindSpeed: trueWindMs,
    solvedWindDir: trueWindDir,
    solvedTempC: trueTempC,
    solvedPressureHpa: truePressHpa,
    qualityPct,
    durationSec,
    estRangeM,
    estWindCrossMs: Math.round(estWindCrossMs * 100) / 100,
    residualErrCm,
    d100Roll: usedRoll,
    isAutoRoll: !hasCustomRoll,
    breakdown: {
      marksmanshipUsed: mk,
      uncompDropCm: Math.round(exact.uncompYCm * 10) / 10,
      uncompWindCm: Math.round(exact.uncompXCm * 10) / 10,
      spinDriftCm: Math.round(exact.spinDriftCm * 10) / 10,
      coriolisHorizCm: Math.round(exact.coriolisHorizCm * 10) / 10,
      coriolisVertCm: Math.round(exact.coriolisVertCm * 10) / 10,
      densityCompPct: Math.round(densityCompFrac * 100),
      slopeCompPct: Math.round(elevAngleCompFrac * 100),
      aeroCompPct: Math.round(aeroCompFrac * 100),
      rangeErrPct: Math.round(((estRangeM - trueRangeM) / trueRangeM) * 1000) / 10,
      windErrMs: Math.round((estWindCrossMs - trueWindCrossMs) * 100) / 100
    }
  };
}

/**
 * Evaluate whether the shooter's firing solution is fresh, stale, off, or unnecessary (point-blank).
 */
export function evaluateFiringSolutionState(shooter, target, geometry = {}, environment = {}) {
  const sol = shooter?.firingSolution;
  const zeroM = Math.max(5, Number(shooter?.zeroRangeM) || 50);
  const rangeM = Math.max(1, Number(geometry?.rangeM) || 100);
  const windMs = Math.max(0, Number(environment?.windSpeedMs) || 0);
  const isPointBlank = rangeM <= zeroM + 35 && windMs < 4.5 && Math.abs(Number(geometry?.elevationDeg) || 0) < 12;

  if (!sol || !sol.active) {
    return {
      status: isPointBlank ? 'point_blank' : 'none',
      isApplied: false,
      isStale: false,
      staleReason: null,
      isLongRange: !isPointBlank,
      badgeText: isPointBlank ? `Point-Blank (${Math.round(rangeM)}m Zero)` : `Uncompensated (${Math.round(rangeM)}m)`
    };
  }

  const reasons = [];
  if (shooter?.weaponId && sol.weaponId && shooter.weaponId !== sol.weaponId) reasons.push('Weapon changed');
  if (shooter?.ammoId && sol.ammoId && shooter.ammoId !== sol.ammoId) reasons.push('Ammo changed');
  if (target?.id && sol.targetId && target.id !== sol.targetId) reasons.push('Target changed');
  const dRange = Math.abs(rangeM - (sol.solvedRangeM || rangeM));
  if (dRange > Math.max(10, (sol.solvedRangeM || rangeM) * 0.10)) {
    reasons.push(`Range ${dRange >= 0 ? 'shifted ' : ''}${Math.round(rangeM)}m`);
  }
  if (target?.pos) {
    const tMoved = Math.hypot((target.pos.xM || 0) - (sol.solvedTargetX || 0), (target.pos.yM || 0) - (sol.solvedTargetY || 0));
    if (tMoved > 6) reasons.push(`Target moved ${tMoved.toFixed(0)}m`);
  }
  if (shooter?.pos) {
    const sMoved = Math.hypot((shooter.pos.xM || 0) - (sol.solvedShooterX || 0), (shooter.pos.yM || 0) - (sol.solvedShooterY || 0));
    if (sMoved > 5) reasons.push('Shooter moved');
  }
  const dWind = Math.abs(windMs - (sol.solvedWindSpeed || 0));
  const angDiff = Math.abs((((Number(environment?.windDirDeg) || 0) - (sol.solvedWindDir || 0) + 540) % 360) - 180);
  if (dWind > 1.8 || (windMs >= 1.5 && angDiff > 30)) {
    reasons.push('Wind changed');
  }

  const isStale = reasons.length > 0;
  const isApplied = sol.applyHold !== false;
  const elevDir = sol.elevMoa >= 0 ? '↑' : '↓';
  const windDir = sol.windMoa >= 0 ? '→' : '←';
  const dialStr = `${Math.abs(sol.elevMoa).toFixed(1)}${elevDir} ${Math.abs(sol.windMoa).toFixed(1)}${windDir} MOA`;

  let badgeText = `Hold ${dialStr}`;
  if (!isApplied) {
    badgeText = `Hold Off (${dialStr})`;
  } else if (isStale) {
    badgeText = `Stale (${reasons[0]}) • ${dialStr}`;
  } else if (sol.effort === 'manual') {
    badgeText = `Manual ${dialStr}`;
  } else {
    badgeText = `Hold ${dialStr} (${sol.qualityPct}% Fit)`;
  }

  return {
    status: !isApplied ? 'off' : (isStale ? 'stale' : 'fresh'),
    isApplied,
    isStale,
    staleReason: reasons.join(', ') || null,
    isLongRange: !isPointBlank,
    badgeText
  };
}
