/**
 * Standalone Land Navigation, Orienteering, Magnetic Declination, Naismith Climb,
 * Whiteout Veer & GPS/Celestial Position-Error Solver (zero DOM).
 */

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

export const NAV_GEAR_PRESETS = {
  dead_reckoning_bare: {
    key: 'dead_reckoning_bare',
    label: 'Bare Dead Reckoning (No Compass / No Topo Map)',
    headingScatterDeg: 11.5,
    paceErrPct: 16.0,
    gpsLock: false,
    usesCompass: false,
    usesMap: false,
    hasAltimeter: false,
    hasResection: false
  },
  lensatic_topo: {
    key: 'lensatic_topo',
    label: 'Lensatic Compass + Paper Topo Map',
    headingScatterDeg: 2.6,
    paceErrPct: 8.5,
    gpsLock: false,
    usesCompass: true,
    usesMap: true,
    hasAltimeter: false,
    hasResection: true
  },
  pace_altimeter: {
    key: 'pace_altimeter',
    label: 'Compass + Map + Pace Beads & Barometric Altimeter',
    headingScatterDeg: 2.0,
    paceErrPct: 4.5,
    gpsLock: false,
    usesCompass: true,
    usesMap: true,
    hasAltimeter: true,
    hasResection: true
  },
  handheld_gnss: {
    key: 'handheld_gnss',
    label: 'Handheld / Wrist GNSS (GPS + Digital Topo)',
    headingScatterDeg: 0.4,
    paceErrPct: 1.5,
    gpsLock: true,
    usesCompass: true,
    usesMap: true,
    hasAltimeter: true,
    hasResection: true
  }
};

export const NAV_TERRAIN_PRESETS = {
  open_trail: {
    key: 'open_trail',
    label: 'Open Road / Maintained Ridge Trail',
    speedKmh: 4.8,
    detourDriftDeg: 0.5,
    paceErrMult: 0.70,
    canopyMultipath: 0.05,
    effortKcalHr: 260
  },
  temperate_woods: {
    key: 'temperate_woods',
    label: 'Temperate Forest / Broken Brush',
    speedKmh: 2.9,
    detourDriftDeg: 2.3,
    paceErrMult: 1.10,
    canopyMultipath: 0.45,
    effortKcalHr: 345
  },
  alpine_talus: {
    key: 'alpine_talus',
    label: 'Steep Alpine Talus / Exposed Karst Ridge',
    speedKmh: 1.9,
    detourDriftDeg: 3.1,
    paceErrMult: 1.35,
    canopyMultipath: 0.15,
    effortKcalHr: 425
  },
  deep_jungle_bog: {
    key: 'deep_jungle_bog',
    label: 'Dense Canopy Jungle / Deep Snow / Bog',
    speedKmh: 1.3,
    detourDriftDeg: 4.8,
    paceErrMult: 1.65,
    canopyMultipath: 0.85,
    effortKcalHr: 485
  }
};

export const NAV_VISIBILITY_PRESETS = {
  daylight_clear: {
    key: 'daylight_clear',
    label: 'Clear Daylight (Sun Arc & Distant Peaks Visible)',
    celestialMode: 'sun',
    landmarkMult: 1.0,
    whiteoutVeerDeg: 0
  },
  overcast_canopy: {
    key: 'overcast_canopy',
    label: 'Heavy Overcast / Closed Canopy (No Sky Sight)',
    celestialMode: 'none',
    landmarkMult: 0.42,
    whiteoutVeerDeg: 1.5
  },
  fog_whiteout: {
    key: 'fog_whiteout',
    label: 'Dense Fog / Blizzard Whiteout (< 60 m Vis — Circular Veer!)',
    celestialMode: 'none',
    landmarkMult: 0.04,
    whiteoutVeerDeg: 9.5
  },
  clear_night: {
    key: 'clear_night',
    label: 'Clear Starry Night (Polaris / Southern Cross Celestial Fix)',
    celestialMode: 'stars',
    landmarkMult: 0.35,
    whiteoutVeerDeg: 1.8
  },
  moonless_storm: {
    key: 'moonless_storm',
    label: 'Moonless Heavy Storm / Pitch Darkness',
    celestialMode: 'none',
    landmarkMult: 0.0,
    whiteoutVeerDeg: 6.5
  }
};

export const NAV_OBJECTIVE_PRESETS = {
  pinpoint_cache: { key: 'pinpoint_cache', label: 'Pinpoint Cache / Hidden Shelter (40 m Target)', widthM: 40 },
  camp_clearing: { key: 'camp_clearing', label: 'Creek Bend / Bridge / Valley Trail (180 m)', widthM: 180 },
  linear_handrail: { key: 'linear_handrail', label: 'Linear Handrail (River / Highway / Ridge, 1,200 m)', widthM: 1200 }
};

export const NAV_SCENARIO_PRESETS = {
  declination_trap: {
    key: 'declination_trap',
    label: '10 km Forest Compass March (15° Declination Blunder!)',
    sceneName: 'Timbered Ridge Compass Leg',
    notes: 'Forgetting a 15° E/W magnetic declination drives a deterministic ~2.59 km lateral miss over 10 km!',
    gear: 'lensatic_topo',
    terrain: 'temperate_woods',
    visibility: 'overcast_canopy',
    objective: 'camp_clearing',
    legDistanceKm: 10.0,
    elevationGainM: 320,
    targetBearingDeg: 45,
    declinationDeg: 15,
    declinationApplied: false,
    ironAnomalyNear: false,
    celestialCheckUsed: false,
    aimingOff: false,
    gpsJammed: false,
    airTempC: 11,
    navigatorSkill: 6,
    sleepDeprived: false,
    coldHandsImpaired: false
  },
  whiteout_glacier: {
    key: 'whiteout_glacier',
    label: 'Arctic Blizzard Whiteout Traverse (Zero-Vis Circular Veer)',
    sceneName: 'Whiteout Plateau Crossing',
    notes: 'Without compass discipline or rope teams, fog/whiteout causes strong curved-circle drift + sub-zero GPS battery fade.',
    gear: 'pace_altimeter',
    terrain: 'alpine_talus',
    visibility: 'fog_whiteout',
    objective: 'camp_clearing',
    legDistanceKm: 5.5,
    elevationGainM: 420,
    targetBearingDeg: 310,
    declinationDeg: -14,
    declinationApplied: true,
    ironAnomalyNear: false,
    celestialCheckUsed: false,
    aimingOff: true,
    gpsJammed: false,
    airTempC: -18,
    navigatorSkill: 6,
    sleepDeprived: false,
    coldHandsImpaired: false
  },
  night_celestial_fix: {
    key: 'night_celestial_fix',
    label: 'Clear Night Star Navigation (Polaris Celestial Fix)',
    sceneName: 'Moonlit Scrub Night March',
    notes: 'Polaris / Southern Cross night checks cancel magnetic iron & declination error without glowing screens.',
    gear: 'lensatic_topo',
    terrain: 'open_trail',
    visibility: 'clear_night',
    objective: 'camp_clearing',
    legDistanceKm: 8.0,
    elevationGainM: 120,
    targetBearingDeg: 15,
    declinationDeg: 12,
    declinationApplied: true,
    ironAnomalyNear: false,
    celestialCheckUsed: true,
    aimingOff: false,
    gpsJammed: false,
    airTempC: 7,
    navigatorSkill: 7,
    sleepDeprived: false,
    coldHandsImpaired: false
  },
  jungle_gps_denied: {
    key: 'jungle_gps_denied',
    label: 'Dense Jungle / EW-Denied Handheld GPS Fallback',
    sceneName: 'Double-Canopy Valley Infil',
    notes: 'Heavy triple-canopy multipath or hostile EW jamming drops handheld GNSS back onto wet lensatic backup.',
    gear: 'handheld_gnss',
    terrain: 'deep_jungle_bog',
    visibility: 'overcast_canopy',
    objective: 'pinpoint_cache',
    legDistanceKm: 4.5,
    elevationGainM: 280,
    targetBearingDeg: 135,
    declinationDeg: -4,
    declinationApplied: true,
    ironAnomalyNear: false,
    celestialCheckUsed: false,
    aimingOff: false,
    gpsJammed: true,
    airTempC: 27,
    navigatorSkill: 6,
    sleepDeprived: false,
    coldHandsImpaired: false
  },
  alpine_handrail: {
    key: 'alpine_handrail',
    label: 'Precision Aiming-Off onto Linear River Crossing',
    sceneName: 'Upper Valley River Intercept',
    notes: 'Deliberately offsetting ~6° left ensures when you hit the linear river you turn right cleanly without searching both banks.',
    gear: 'pace_altimeter',
    terrain: 'temperate_woods',
    visibility: 'daylight_clear',
    objective: 'linear_handrail',
    legDistanceKm: 9.0,
    elevationGainM: 250,
    targetBearingDeg: 220,
    declinationDeg: 9,
    declinationApplied: true,
    ironAnomalyNear: false,
    celestialCheckUsed: true,
    aimingOff: true,
    gpsJammed: false,
    airTempC: 14,
    navigatorSkill: 6,
    sleepDeprived: false,
    coldHandsImpaired: false
  }
};

export function createDefaultNavigationState() {
  const p = NAV_SCENARIO_PRESETS.declination_trap;
  return {
    preset: p.key,
    sceneName: p.sceneName,
    notes: p.notes,
    gear: p.gear,
    terrain: p.terrain,
    visibility: p.visibility,
    objective: p.objective,
    legDistanceKm: p.legDistanceKm,
    elevationGainM: p.elevationGainM,
    targetBearingDeg: p.targetBearingDeg,
    declinationDeg: p.declinationDeg,
    declinationApplied: p.declinationApplied,
    ironAnomalyNear: p.ironAnomalyNear,
    celestialCheckUsed: p.celestialCheckUsed,
    aimingOff: p.aimingOff,
    gpsJammed: p.gpsJammed,
    airTempC: p.airTempC,
    navigatorSkill: p.navigatorSkill,
    sleepDeprived: p.sleepDeprived,
    coldHandsImpaired: p.coldHandsImpaired,
    totalKmMarched: 0,
    hoursSpent: 0,
    legsCompleted: 0,
    lastRollOutcome: null
  };
}

export function normalizeNavigationState(raw) {
  const def = createDefaultNavigationState();
  if (!raw || typeof raw !== 'object') return def;
  const num = (v, fb, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  return {
    preset: (raw.preset === 'custom' || NAV_SCENARIO_PRESETS[raw.preset]) ? raw.preset : def.preset,
    sceneName: String(raw.sceneName || def.sceneName).slice(0, 120),
    notes: String(raw.notes || ''),
    gear: NAV_GEAR_PRESETS[raw.gear] ? raw.gear : def.gear,
    terrain: NAV_TERRAIN_PRESETS[raw.terrain] ? raw.terrain : def.terrain,
    visibility: NAV_VISIBILITY_PRESETS[raw.visibility] ? raw.visibility : def.visibility,
    objective: NAV_OBJECTIVE_PRESETS[raw.objective] ? raw.objective : def.objective,
    legDistanceKm: num(raw.legDistanceKm, def.legDistanceKm, 0.2, 80),
    elevationGainM: num(raw.elevationGainM, def.elevationGainM, 0, 4000),
    targetBearingDeg: ((num(raw.targetBearingDeg, def.targetBearingDeg, 0, 359) % 360) + 360) % 360,
    declinationDeg: num(raw.declinationDeg, def.declinationDeg, -30, 30),
    declinationApplied: raw.declinationApplied !== false,
    ironAnomalyNear: Boolean(raw.ironAnomalyNear),
    celestialCheckUsed: Boolean(raw.celestialCheckUsed),
    aimingOff: Boolean(raw.aimingOff),
    gpsJammed: Boolean(raw.gpsJammed),
    airTempC: num(raw.airTempC, def.airTempC, -50, 55),
    navigatorSkill: num(raw.navigatorSkill, def.navigatorSkill, 1, 10),
    sleepDeprived: Boolean(raw.sleepDeprived),
    coldHandsImpaired: Boolean(raw.coldHandsImpaired),
    totalKmMarched: Math.max(0, round1(Number(raw.totalKmMarched) || 0)),
    hoursSpent: Math.max(0, round1(Number(raw.hoursSpent) || 0)),
    legsCompleted: Math.max(0, Math.round(Number(raw.legsCompleted) || 0)),
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

export function evaluateNavigationScenario(rawState) {
  const st = normalizeNavigationState(rawState);
  const gSpec = NAV_GEAR_PRESETS[st.gear];
  const tSpec = NAV_TERRAIN_PRESETS[st.terrain];
  const vSpec = NAV_VISIBILITY_PRESETS[st.visibility];
  const oSpec = NAV_OBJECTIVE_PRESETS[st.objective];

  // 1. GNSS (GPS) Health vs Canopy Multipath / EW Jamming / Arctic Cold Battery
  let gpsStatus = 'Not Equipped';
  let gpsHealthy = false;
  if (gSpec.gpsLock) {
    if (st.gpsJammed) {
      gpsStatus = 'EW Jammed / Spoofed — Compass Fallback';
    } else if (st.airTempC <= -24) {
      gpsStatus = 'Li-Ion Battery Frozen (< -24 °C) — Fallback';
    } else if (tSpec.canopyMultipath >= 0.75) {
      gpsStatus = 'Heavy Canopy Multipath Blocked — Fallback';
    } else {
      gpsHealthy = true;
      gpsStatus = '3D Satellite Lock Active (~8–15 m CEP)';
    }
  }

  // 2. Travel Pace & Naismith's Rule Vertical Climb Time
  const fatiguePaceMult = st.sleepDeprived ? 0.84 : 1.0;
  const effSpeedKmh = round1(tSpec.speedKmh * fatiguePaceMult);
  const horizHours = st.legDistanceKm / Math.max(0.5, effSpeedKmh);
  const naismithClimbHours = st.elevationGainM / 600;
  const estHours = round1(horizHours + naismithClimbHours);
  const marchKcalBurned = Math.round(estHours * tSpec.effortKcalHr);

  // 3. Heading Bias (Unadjusted Declination + Iron Anomaly) & Random Angular Scatter
  const celestialAvailable = vSpec.celestialMode !== 'none' && st.celestialCheckUsed;
  let biasDeg = 0;
  if (!gpsHealthy) {
    if (gSpec.usesCompass && !st.declinationApplied && !celestialAvailable) {
      biasDeg += st.declinationDeg;
    }
    if (gSpec.usesCompass && st.ironAnomalyNear && !celestialAvailable) {
      biasDeg += (st.declinationDeg >= 0 ? 7.0 : -7.0);
    }
  }

  const skillFactor = clamp(1.38 - st.navigatorSkill * 0.08, 0.55, 1.35);
  const fatigueErrMult = (st.sleepDeprived ? 1.32 : 1.0) * (st.coldHandsImpaired ? 1.15 : 1.0);
  const celestialTrim = celestialAvailable ? 0.62 : 1.0;
  const veerDeg = gSpec.usesCompass ? vSpec.whiteoutVeerDeg * 0.25 : vSpec.whiteoutVeerDeg * 1.15;

  const randomDeg = gpsHealthy
    ? 0.35
    : round1((gSpec.headingScatterDeg * skillFactor + tSpec.detourDriftDeg + veerDeg) * fatigueErrMult * celestialTrim);

  // 4. Lateral Miss, Distance Overshoot & 95% Error Radius (m)
  const distM = st.legDistanceKm * 1000;
  const sysBiasM = Math.round(distM * Math.abs(Math.sin((biasDeg * Math.PI) / 180)));
  const randomLatSigmaM = distM * Math.tan((randomDeg * Math.PI) / 180);
  const expectedLateralMissM = gpsHealthy ? 12 : Math.round(Math.hypot(sysBiasM, randomLatSigmaM * 0.78));
  const paceErrPct = gpsHealthy ? 0.5 : round1(gSpec.paceErrPct * tSpec.paceErrMult * skillFactor * (st.sleepDeprived ? 1.25 : 1.0));
  const distOvershootM = gpsHealthy ? 10 : Math.round(distM * (paceErrPct / 100));
  const cep95M = gpsHealthy ? 15 : Math.round(sysBiasM + 1.96 * Math.hypot(randomLatSigmaM * 0.78, distOvershootM * 0.55));

  // Track made good direction
  const courseMadeGoodDeg = Math.round((((st.targetBearingDeg + biasDeg) % 360) + 360) % 360);

  // 5. Objective Catch / Leg Success Odds
  const resectionBonus = (gSpec.hasResection && vSpec.landmarkMult >= 0.35) ? 14 : 0;
  const altimeterBonus = gSpec.hasAltimeter && st.elevationGainM >= 100 ? 8 : 0;
  const aimOffBonus = st.aimingOff && st.objective === 'linear_handrail' ? 14 : 0;
  const ratioPen = clamp((expectedLateralMissM / Math.max(30, oSpec.widthM * 0.65)) * 28, 0, 68);
  const declBlunderPen = (!gpsHealthy && gSpec.usesCompass && !st.declinationApplied && Math.abs(st.declinationDeg) >= 6) ? 18 : 0;
  const celestBlocked = Boolean(st.celestialCheckUsed && vSpec.celestialMode === 'none');

  const baseOdds = gpsHealthy ? 94 : (46 + st.navigatorSkill * 4.4 + resectionBonus + altimeterBonus + aimOffBonus - ratioPen - declBlunderPen - (st.sleepDeprived ? 10 : 0) - (st.coldHandsImpaired ? 6 : 0));
  const navSuccessPct = Math.round(clamp(baseOdds, 5, 98));

  let hazardNote = 'Dead-reckoning parameters clean.';
  if (gSpec.gpsLock && !gpsHealthy) {
    hazardNote = `GPS DENIED (${gpsStatus}) — Relying on ${gSpec.usesCompass ? 'compass' : 'dead reckoning'} (~${expectedLateralMissM} m lateral miss)!`;
  } else if (!gpsHealthy && gSpec.usesCompass && !st.declinationApplied && Math.abs(st.declinationDeg) >= 4) {
    hazardNote = `DECLINATION BLUNDER: Unadjusted ${st.declinationDeg}° magnetic offset shifts track ~${sysBiasM} m (${courseMadeGoodDeg}° true vs ${st.targetBearingDeg}° map)!`;
  } else if (!gpsHealthy && st.ironAnomalyNear) {
    hazardNote = 'MAGNETIC IRON ANOMALY: Steel/ore cliff deflects compass needle ~7°!';
  } else if (celestBlocked) {
    hazardNote = 'CELESTIAL BLOCKED: Overcast / fog / storm hides sun & Polaris sightings.';
  } else if (vSpec.whiteoutVeerDeg >= 6 && !gpsHealthy) {
    hazardNote = `WHITEOUT VEER RISK: Zero horizon cues causes ±${randomDeg}° curved drift!`;
  }

  let verdictLabel = 'Solid Track';
  if (navSuccessPct < 30 || sysBiasM >= 1200) verdictLabel = 'High Lost / Drift Risk';
  else if (navSuccessPct < 58 || !st.declinationApplied) verdictLabel = 'Moderate Error Envelope';
  else if (navSuccessPct >= 82) verdictLabel = 'Pinpoint Course Fix';

  return {
    state: st,
    gpsHealthy,
    gpsStatus,
    effSpeedKmh,
    naismithClimbHours: round1(naismithClimbHours),
    estHours,
    marchKcalBurned,
    biasDeg: round1(biasDeg),
    randomDeg,
    sysBiasM,
    expectedLateralMissM,
    distOvershootM,
    cep95M,
    courseMadeGoodDeg,
    celestBlocked,
    navSuccessPct,
    hazardNote,
    verdictLabel
  };
}

export function applyNavigationRoll(prevState, rollInput = null, sideRoll = null) {
  const st = normalizeNavigationState(prevState);
  const ev = evaluateNavigationScenario(st);
  const roll = Number.isFinite(Number(rollInput)) && Number(rollInput) >= 1 && Number(rollInput) <= 100
    ? Math.round(Number(rollInput))
    : Math.floor(Math.random() * 100) + 1;

  const sideSign = ev.biasDeg !== 0
    ? (ev.biasDeg > 0 ? 'RIGHT (Clockwise / Eastward)' : 'LEFT (Counter-Clockwise / Westward)')
    : ((Number(sideRoll) || Math.random()) < 0.5 ? 'LEFT' : 'RIGHT');

  const next = Object.assign({}, st, {
    totalKmMarched: round1(st.totalKmMarched + st.legDistanceKm),
    hoursSpent: round1(st.hoursSpent + ev.estHours),
    legsCompleted: st.legsCompleted + 1
  });

  let summary = '';
  let success = false;
  if (roll <= ev.navSuccessPct) {
    success = true;
    const tightNote = st.aimingOff && st.objective === 'linear_handrail'
      ? ` (Aimed off onto ${NAV_OBJECTIVE_PRESETS[st.objective].label.split(' (')[0]} cleanly — turn on handrail)`
      : '';
    summary = `Rolled ${roll} <= ${ev.navSuccessPct}%: ON OBJECTIVE! Covered ${st.legDistanceKm} km (+${st.elevationGainM} m climb) in ${ev.estHours}h (~${ev.expectedLateralMissM} m residual offset)${tightNote}.`;
  } else {
    const recoveryHours = round1(clamp(ev.expectedLateralMissM / 1100 + 0.4, 0.5, 4.5));
    next.hoursSpent = round1(next.hoursSpent + recoveryHours);
    summary = `Rolled ${roll} > ${ev.navSuccessPct}%: MISSED TARGET / DRIFTED! Off-course ~${ev.expectedLateralMissM} m ${sideSign} (~${ev.distOvershootM} m range error). Box-search / re-orientation adds +${recoveryHours}h!`;
  }

  next.lastRollOutcome = { roll, success, summary };
  const norm = normalizeNavigationState(next);
  return { state: norm, evalRes: evaluateNavigationScenario(norm) };
}
