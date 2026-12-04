/**
 * Standalone Field Tracking, Ground Pressure (kPa), Environmental Sign Decay & Bleed Trail Solver (zero DOM).
 */

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

export const TRACKING_ACTIVITY_MODES = {
  follow_trail: { key: 'follow_trail', label: 'Follow & Hold Active Trail', skillMod: 0 },
  locate_sign: { key: 'locate_sign', label: 'Cut / Locate Initial Sign (Sweep)', skillMod: -0.6 },
  blood_follow: { key: 'blood_follow', label: 'Follow Blood & Casualty Sign', skillMod: 0.4 },
  counter_track: { key: 'counter_track', label: 'Detect Counter-Tracking / Deception', skillMod: -0.8 }
};

export const TRACKING_SUBSTRATE_PRESETS = {
  wet_mud: { key: 'wet_mud', label: 'Wet Mud / Riverbank Silt (18 kPa)', yieldKpa: 18, maxDepthMm: 65, washSens: 1.25, windSens: 0.12, transferOnly: false },
  fresh_snow: { key: 'fresh_snow', label: 'Fresh Powder Snow (14 kPa)', yieldKpa: 14, maxDepthMm: 140, washSens: 0.70, windSens: 1.45, transferOnly: false },
  crusted_snow: { key: 'crusted_snow', label: 'Wind-Crusted / Packed Snow (65 kPa)', yieldKpa: 65, maxDepthMm: 40, washSens: 0.50, windSens: 0.65, transferOnly: false },
  soft_sand: { key: 'soft_sand', label: 'Soft Dry Sand / Dunes (45 kPa)', yieldKpa: 45, maxDepthMm: 55, washSens: 0.85, windSens: 1.85, transferOnly: false },
  forest_duff: { key: 'forest_duff', label: 'Forest Duff / Moss / Leaf Litter (75 kPa)', yieldKpa: 75, maxDepthMm: 35, washSens: 0.60, windSens: 0.35, transferOnly: false },
  tall_grass: { key: 'tall_grass', label: 'Tall Grass / Meadow (55 kPa, Stem Break)', yieldKpa: 55, maxDepthMm: 22, washSens: 0.65, windSens: 0.75, transferOnly: false },
  dry_hardpack: { key: 'dry_hardpack', label: 'Dry Dirt / Hardpack Trail (175 kPa)', yieldKpa: 175, maxDepthMm: 16, washSens: 0.90, windSens: 0.50, transferOnly: false },
  gravel_scree: { key: 'gravel_scree', label: 'Loose Gravel / Rocky Scree (280 kPa)', yieldKpa: 280, maxDepthMm: 14, washSens: 0.45, windSens: 0.18, transferOnly: false },
  asphalt_rock: { key: 'asphalt_rock', label: 'Asphalt / Concrete / Bare Rock (Transfer Only)', yieldKpa: 5000, maxDepthMm: 1, washSens: 1.75, windSens: 0.40, transferOnly: true }
};

export const TRACKING_QUARRY_PRESETS = {
  human_light: { key: 'human_light', label: 'Unloaded Human / Sneaker (80 kg, 0.024 m²)', massKg: 80, areaM2: 0.024, footprintLabel: 'Athletic / Light Boot' },
  human_heavy: { key: 'human_heavy', label: 'Combat-Loaded Soldier (112 kg, 0.025 m²)', massKg: 112, areaM2: 0.025, footprintLabel: 'Lugged Combat Boot' },
  human_carrying: { key: 'human_carrying', label: 'Carrying Casualty / Heavy Pack (172 kg, 0.025 m²)', massKg: 172, areaM2: 0.025, footprintLabel: 'Deep Splayed Boot Print' },
  canine_wolf: { key: 'canine_wolf', label: 'Canine / Wolf (42 kg, 0.0045 m²)', massKg: 42, areaM2: 0.0045, footprintLabel: '4-Toe Clawed Paw' },
  bear_adult: { key: 'bear_adult', label: 'Brown Bear (260 kg, 0.022 m²)', massKg: 260, areaM2: 0.022, footprintLabel: 'Wide Plantigrade Clawed Print' },
  deer_stag: { key: 'deer_stag', label: 'Deer / Stag (110 kg, 0.0028 m²)', massKg: 110, areaM2: 0.0028, footprintLabel: 'Split Pointed Hooves' },
  atv_vehicle: { key: 'atv_vehicle', label: 'Quad ATV / Light Off-Road Tire (340 kg, 0.036 m²)', massKg: 340, areaM2: 0.036, footprintLabel: 'Knobby Tire Tread' }
};

export const TRACKING_GAIT_PRESETS = {
  walk: { key: 'walk', label: 'Normal Walk (1.30× Dynamic Peak)', mult: 1.30, strideCm: 76, blurPen: 0 },
  jog_run: { key: 'jog_run', label: 'Tactical Jog / Run (1.95×, Longer Stride)', mult: 1.95, strideCm: 122, blurPen: 0.2 },
  sprint: { key: 'sprint', label: 'Full Sprint (2.65× Toe-Dig & Heel Throw)', mult: 2.65, strideCm: 168, blurPen: 0.3 },
  sneak: { key: 'sneak', label: 'Slow Stalk / Rolled Footfall (1.06×)', mult: 1.06, strideCm: 54, blurPen: 0.8 },
  limp: { key: 'limp', label: 'Wounded Limp (Asymmetric 1.55× + Short Step)', mult: 1.55, strideCm: 52, blurPen: -0.6 },
  crawl_drag: { key: 'crawl_drag', label: 'Crawl / Casualty Drag Furrow (Broad Scuff)', mult: 0.65, strideCm: 40, blurPen: -1.4 }
};

export const TRACKING_PRECIP_PRESETS = {
  none: { key: 'none', label: 'Dry / No Precipitation', rainDecayHr: 0, bloodWashHr: 0 },
  dew_fog: { key: 'dew_fog', label: 'Heavy Dew / Coastal Fog', rainDecayHr: 0.035, bloodWashHr: 0.08 },
  light_rain: { key: 'light_rain', label: 'Light Rain / Drizzle', rainDecayHr: 0.14, bloodWashHr: 0.45 },
  heavy_rain: { key: 'heavy_rain', label: 'Downpour / Storm Washout', rainDecayHr: 0.46, bloodWashHr: 1.45 },
  snowfall: { key: 'snowfall', label: 'Active Snowfall (Filling Tracks)', rainDecayHr: 0.34, bloodWashHr: 0.60 }
};

export const TRACKING_DISTURBANCE_PRESETS = {
  isolated: { key: 'isolated', label: 'Isolated Wilderness (Zero Traffic)', rateHr: 0.006 },
  wildlife: { key: 'wildlife', label: 'Moderate Game / Bird Activity', rateHr: 0.025 },
  moderate_foot: { key: 'moderate_foot', label: 'Used Rural Trail (Periodic Hikers)', rateHr: 0.11 },
  heavy_traffic: { key: 'heavy_traffic', label: 'Busy Road / Crowd Disturbance', rateHr: 0.45 }
};

export const TRACKING_PACE_PRESETS = {
  fast_scout: { key: 'fast_scout', label: 'Fast Scout Pace (3.6 km/h • -2.4 Skill)', speedKmh: 3.6, skillMod: -2.4 },
  standard_track: { key: 'standard_track', label: 'Standard Tracking Pace (1.6 km/h • 0.0)', speedKmh: 1.6, skillMod: 0.0 },
  methodical: { key: 'methodical', label: 'Methodical Cut-for-Sign (0.7 km/h • +1.2)', speedKmh: 0.7, skillMod: 1.2 },
  forensic_crawl: { key: 'forensic_crawl', label: 'Detailed Sign Study (0.2 km/h • +2.4)', speedKmh: 0.2, skillMod: 2.4 }
};

export const TRACKING_COUNTER_PRESETS = {
  none: { key: 'none', label: 'None (Natural Unconcealed Movement)', penBase: 0 },
  walk_hard_rock: { key: 'walk_hard_rock', label: 'Stick to Rocks / Fallen Logs (+Pen)', penBase: 1.8 },
  stream_wade: { key: 'stream_wade', label: 'Stream Wading / Break Exit Sign', penBase: 2.8 },
  indian_file: { key: 'indian_file', label: 'Step in Leader’s Prints (Hide Count)', penBase: 1.1 },
  brush_sweep: { key: 'brush_sweep', label: 'Brushing Out / Dragging Pine Boughs', penBase: 2.2 },
  false_spoor: { key: 'false_spoor', label: 'Backtrack Jump / False Split Trail', penBase: 2.6 }
};

export const TRACKING_LIGHT_PRESETS = {
  daylight: { key: 'daylight', label: 'Daylight (Clear Overhead)', mod: 0.2, maxVisScore: 1.0 },
  low_raking_sun: { key: 'low_raking_sun', label: 'Low Sun / Raking Side Flashlight (+Relief Shadow)', mod: 1.1, maxVisScore: 1.05 },
  twilight: { key: 'twilight', label: 'Twilight / Heavy Canopy Shade (-0.9)', mod: -0.9, maxVisScore: 0.85 },
  starlight_flashlight: { key: 'starlight_flashlight', label: 'Night + Direct Flashlight (-1.1)', mod: -1.1, maxVisScore: 0.82 },
  pitch_dark_unaided: { key: 'pitch_dark_unaided', label: 'Darkness (Unaided Eyes • -4.5)', mod: -4.5, maxVisScore: 0.22 },
  nvg: { key: 'nvg', label: 'NVG Goggles (Flat Contrast • -1.4)', mod: -1.4, maxVisScore: 0.76 },
  thermal_optic: { key: 'thermal_optic', label: 'Thermal LWIR Only (Misses Old Cold Prints)', mod: -2.8, maxVisScore: 0.50 }
};

export const TRACKING_SCENARIO_PRESETS = {
  muddy_patrol: {
    key: 'muddy_patrol',
    label: 'Muddy Forest Logging Road (2h Old, Heavy Squad)',
    trailName: 'Muddy Forest Logging Road',
    notes: 'Soft mud preserves deep boot lug geometry and pack weight shifts clearly for hours.',
    mode: 'follow_trail',
    substrate: 'wet_mud',
    quarryPreset: 'human_heavy',
    totalMassKg: 112,
    contactAreaM2: 0.025,
    gait: 'walk',
    groupCount: 3,
    bleedRateMlSec: 0,
    elapsedHours: 2.0,
    windSpeedMs: 2.5,
    precip: 'none',
    disturbance: 'isolated',
    airTempC: 14,
    humidityPct: 68,
    lightCondition: 'low_raking_sun',
    counterTracking: 'none',
    quarryStealthSkill: 4
  },
  rain_washed: {
    key: 'rain_washed',
    label: 'Rain-Washed Dirt Track (4h Old, Light Rain)',
    trailName: 'Rain-Washed Dirt Track',
    notes: 'Drizzle melts crisp tread edges and washes away faint transfer smears.',
    mode: 'locate_sign',
    substrate: 'dry_hardpack',
    quarryPreset: 'human_light',
    totalMassKg: 82,
    contactAreaM2: 0.024,
    gait: 'jog_run',
    groupCount: 1,
    bleedRateMlSec: 0,
    elapsedHours: 4.0,
    windSpeedMs: 4.0,
    precip: 'light_rain',
    disturbance: 'wildlife',
    airTempC: 11,
    humidityPct: 88,
    lightCondition: 'twilight',
    counterTracking: 'none',
    quarryStealthSkill: 5
  },
  wounded_fleeing: {
    key: 'wounded_fleeing',
    label: 'Wounded Target Fleeing Through Pine Duff (25 min, Bleed)',
    trailName: 'Wounded Suspect Escape Trail',
    notes: 'Fresh dark-red venous droplets and asymmetric limping stride in pine needles.',
    mode: 'blood_follow',
    substrate: 'forest_duff',
    quarryPreset: 'human_heavy',
    totalMassKg: 98,
    contactAreaM2: 0.025,
    gait: 'limp',
    groupCount: 1,
    bleedRateMlSec: 1.6,
    elapsedHours: 0.4,
    windSpeedMs: 1.8,
    precip: 'none',
    disturbance: 'isolated',
    airTempC: 16,
    humidityPct: 55,
    lightCondition: 'daylight',
    counterTracking: 'none',
    quarryStealthSkill: 4
  },
  desert_dunes: {
    key: 'desert_dunes',
    label: 'Wind-Scoured Desert Sand (6h Old, 11 m/s Wind)',
    trailName: 'Open Desert Dune Ridge',
    notes: 'Loose sand yields deeply at first, then fills rapidly as saltating sand drifts across prints.',
    mode: 'follow_trail',
    substrate: 'soft_sand',
    quarryPreset: 'human_heavy',
    totalMassKg: 116,
    contactAreaM2: 0.025,
    gait: 'walk',
    groupCount: 4,
    bleedRateMlSec: 0,
    elapsedHours: 6.0,
    windSpeedMs: 11.0,
    precip: 'none',
    disturbance: 'isolated',
    airTempC: 38,
    humidityPct: 16,
    lightCondition: 'low_raking_sun',
    counterTracking: 'none',
    quarryStealthSkill: 4
  },
  snow_wolves: {
    key: 'snow_wolves',
    label: 'Snowy Alpine Valley (Wolf Pack, 3h Old, Breeze)',
    trailName: 'Snow-Covered Pine Draw',
    notes: 'High-contrast deep paw troughs hold clean gait spacing until wind fills them in.',
    mode: 'follow_trail',
    substrate: 'fresh_snow',
    quarryPreset: 'canine_wolf',
    totalMassKg: 42,
    contactAreaM2: 0.0045,
    gait: 'jog_run',
    groupCount: 4,
    bleedRateMlSec: 0,
    elapsedHours: 3.0,
    windSpeedMs: 5.5,
    precip: 'none',
    disturbance: 'isolated',
    airTempC: -7,
    humidityPct: 60,
    lightCondition: 'daylight',
    counterTracking: 'indian_file',
    quarryStealthSkill: 5
  },
  stream_evasion: {
    key: 'stream_evasion',
    label: 'Gravel Creek Bank & Stream Wading Counter-Track',
    trailName: 'Rocky Creek Crossing',
    notes: 'Quarry wades 200 m downstream over cobbles before stepping out onto moss.',
    mode: 'counter_track',
    substrate: 'gravel_scree',
    quarryPreset: 'human_light',
    totalMassKg: 84,
    contactAreaM2: 0.024,
    gait: 'sneak',
    groupCount: 2,
    bleedRateMlSec: 0,
    elapsedHours: 1.5,
    windSpeedMs: 2.0,
    precip: 'none',
    disturbance: 'wildlife',
    airTempC: 12,
    humidityPct: 72,
    lightCondition: 'daylight',
    counterTracking: 'stream_wade',
    quarryStealthSkill: 7
  },
  urban_blood_transfer: {
    key: 'urban_blood_transfer',
    label: 'Urban Concrete Alley (Fresh Blood & Mud Transfer)',
    trailName: 'Concrete Service Alley',
    notes: 'Zero footprint depth on concrete; tracking relies entirely on blood smears and wet mud transfer.',
    mode: 'blood_follow',
    substrate: 'asphalt_rock',
    quarryPreset: 'human_light',
    totalMassKg: 82,
    contactAreaM2: 0.024,
    gait: 'sprint',
    groupCount: 1,
    bleedRateMlSec: 3.8,
    elapsedHours: 0.15,
    windSpeedMs: 2.2,
    precip: 'none',
    disturbance: 'moderate_foot',
    airTempC: 18,
    humidityPct: 50,
    lightCondition: 'starlight_flashlight',
    counterTracking: 'walk_hard_rock',
    quarryStealthSkill: 5
  }
};

export function createDefaultTrackingState() {
  const p = TRACKING_SCENARIO_PRESETS.muddy_patrol;
  return {
    preset: p.key,
    trailName: p.trailName,
    notes: p.notes,
    mode: p.mode,
    substrate: p.substrate,
    quarryPreset: p.quarryPreset,
    totalMassKg: p.totalMassKg,
    contactAreaM2: p.contactAreaM2,
    gait: p.gait,
    groupCount: p.groupCount,
    bleedRateMlSec: p.bleedRateMlSec,
    elapsedHours: p.elapsedHours,
    windSpeedMs: p.windSpeedMs,
    precip: p.precip,
    disturbance: p.disturbance,
    airTempC: p.airTempC,
    humidityPct: p.humidityPct,
    lightCondition: p.lightCondition,
    counterTracking: p.counterTracking,
    quarryStealthSkill: p.quarryStealthSkill,
    trackerSkill: 7,
    searchPace: 'standard_track',
    woundedTracker: false,
    segmentsFollowed: 0,
    distanceTrackedM: 0,
    lastRollOutcome: null
  };
}

export function normalizeTrackingState(raw) {
  const def = createDefaultTrackingState();
  if (!raw || typeof raw !== 'object') return def;
  const num = (v, fb, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  return {
    preset: (raw.preset === 'custom' || TRACKING_SCENARIO_PRESETS[raw.preset]) ? raw.preset : def.preset,
    trailName: String(raw.trailName || def.trailName).slice(0, 120),
    notes: String(raw.notes || ''),
    mode: TRACKING_ACTIVITY_MODES[raw.mode] ? raw.mode : def.mode,
    substrate: TRACKING_SUBSTRATE_PRESETS[raw.substrate] ? raw.substrate : def.substrate,
    quarryPreset: (raw.quarryPreset === 'custom' || TRACKING_QUARRY_PRESETS[raw.quarryPreset]) ? raw.quarryPreset : def.quarryPreset,
    totalMassKg: num(raw.totalMassKg, def.totalMassKg, 5, 2500),
    contactAreaM2: num(raw.contactAreaM2, def.contactAreaM2, 0.001, 0.4),
    gait: TRACKING_GAIT_PRESETS[raw.gait] ? raw.gait : def.gait,
    groupCount: Math.round(num(raw.groupCount, def.groupCount, 1, 50)),
    bleedRateMlSec: num(raw.bleedRateMlSec, def.bleedRateMlSec, 0, 50),
    elapsedHours: num(raw.elapsedHours, def.elapsedHours, 0, 336),
    windSpeedMs: num(raw.windSpeedMs, def.windSpeedMs, 0, 50),
    precip: TRACKING_PRECIP_PRESETS[raw.precip] ? raw.precip : def.precip,
    disturbance: TRACKING_DISTURBANCE_PRESETS[raw.disturbance] ? raw.disturbance : def.disturbance,
    airTempC: num(raw.airTempC, def.airTempC, -50, 55),
    humidityPct: num(raw.humidityPct, def.humidityPct, 0, 100),
    lightCondition: TRACKING_LIGHT_PRESETS[raw.lightCondition] ? raw.lightCondition : def.lightCondition,
    counterTracking: TRACKING_COUNTER_PRESETS[raw.counterTracking] ? raw.counterTracking : def.counterTracking,
    quarryStealthSkill: num(raw.quarryStealthSkill, def.quarryStealthSkill, 1, 10),
    trackerSkill: num(raw.trackerSkill, def.trackerSkill, 1, 10),
    searchPace: TRACKING_PACE_PRESETS[raw.searchPace] ? raw.searchPace : def.searchPace,
    woundedTracker: Boolean(raw.woundedTracker),
    segmentsFollowed: Math.max(0, Math.round(Number(raw.segmentsFollowed) || 0)),
    distanceTrackedM: Math.max(0, round1(Number(raw.distanceTrackedM) || 0)),
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

export function computeGroundPressureKpa(totalMassKg, contactAreaM2, gaitMult = 1.3) {
  const forceN = Math.max(10, totalMassKg) * 9.81 * Math.max(0.25, gaitMult);
  return (forceN / Math.max(0.001, contactAreaM2)) / 1000;
}

export function evaluateTrackingScenario(rawState) {
  const st = normalizeTrackingState(rawState);
  const modeSpec = TRACKING_ACTIVITY_MODES[st.mode];
  const subSpec = TRACKING_SUBSTRATE_PRESETS[st.substrate];
  const gaitSpec = TRACKING_GAIT_PRESETS[st.gait];
  const precSpec = TRACKING_PRECIP_PRESETS[st.precip];
  const distSpec = TRACKING_DISTURBANCE_PRESETS[st.disturbance];
  const paceSpec = TRACKING_PACE_PRESETS[st.searchPace];
  const lightSpec = TRACKING_LIGHT_PRESETS[st.lightCondition];
  const counterSpec = TRACKING_COUNTER_PRESETS[st.counterTracking];

  // 1. Bearing Pressure vs Substrate Plasticity
  const groundPressureKpa = round1(computeGroundPressureKpa(st.totalMassKg, st.contactAreaM2, gaitSpec.mult));
  const yieldRatio = groundPressureKpa / Math.max(1, subSpec.yieldKpa);

  let depthMm = 0;
  if (subSpec.transferOnly) {
    depthMm = 0;
  } else if (yieldRatio >= 0.35) {
    depthMm = round1(clamp((yieldRatio - 0.25) * 14, 0.5, subSpec.maxDepthMm));
  }

  // Initial print/sign strength before weathering
  let initialPrintScore = 0;
  if (subSpec.transferOnly) {
    initialPrintScore = st.bleedRateMlSec >= 0.15 ? clamp(42 + st.bleedRateMlSec * 14, 42, 92) : 14;
  } else {
    initialPrintScore = clamp(24 + Math.log10(Math.max(0.2, yieldRatio * 4.2)) * 46, 8, 96);
  }
  if (st.gait === 'crawl_drag') initialPrintScore = clamp(initialPrintScore + 14, 15, 98);
  const groupBoost = st.counterTracking === 'indian_file'
    ? Math.log2(Math.max(1, st.groupCount)) * 4
    : Math.log2(Math.max(1, st.groupCount)) * 11;
  initialPrintScore = clamp(initialPrintScore + groupBoost, 8, 99);

  // 2. Wind, Precipitation & Traffic Weathering Decay
  const windDecayHr = Math.pow(st.windSpeedMs / 5.0, 1.45) * 0.08 * subSpec.windSens;
  const rainDecayHr = precSpec.rainDecayHr * subSpec.washSens;
  const printLambdaHr = windDecayHr + rainDecayHr + distSpec.rateHr;
  const printSurviveFrac = Math.exp(-printLambdaHr * st.elapsedHours);

  // Blood/biological trail decay (fast rain wash, thermal dryness contrast)
  let bloodSignFrac = 0;
  let bloodLabel = 'No Bleed Sign';
  let clottingStage = '—';
  let quarryPrognosis = 'No acute hemorrhage detected on trail.';

  if (st.bleedRateMlSec > 0.05) {
    const bloodBase = clamp(32 + Math.sqrt(st.bleedRateMlSec) * 32, 30, 99);
    const bloodLambda = precSpec.bloodWashHr + distSpec.rateHr * 0.8 + (st.windSpeedMs * 0.01);
    const bloodSurvive = Math.exp(-bloodLambda * st.elapsedHours);
    bloodSignFrac = clamp((bloodBase / 100) * bloodSurvive, 0, 1);

    const mins = st.elapsedHours * 60;
    const dryMult = clamp(1 + (st.airTempC - 18) * 0.025 + (50 - st.humidityPct) * 0.008, 0.5, 2.2);
    const effMins = mins * dryMult;
    if (effMins < 6) clottingStage = 'Wet Glossy Bright Red (< 6 min eq)';
    else if (effMins < 30) clottingStage = 'Tacky Dark Crimson (5–30 min eq)';
    else if (effMins < 180) clottingStage = 'Matte Brown Drying Crust (0.5–3 h eq)';
    else clottingStage = 'Flaking Dark Blackened Crust (> 3 h eq)';

    bloodLabel = st.bleedRateMlSec >= 2.5
      ? `Arterial / Heavy Cast-Off (${st.bleedRateMlSec.toFixed(1)} mL/s)`
      : st.bleedRateMlSec >= 0.4
        ? `Steady Venous Drip (${st.bleedRateMlSec.toFixed(1)} mL/s)`
        : `Light Scuff / Trickle (${st.bleedRateMlSec.toFixed(2)} mL/s)`;

    const estLossMl = st.bleedRateMlSec * st.elapsedHours * 3600;
    const maxVol = Math.max(1800, st.totalMassKg * 70);
    const estPct = (estLossMl / maxVol) * 100;
    if (estPct >= 48) {
      quarryPrognosis = `Critical: ~${Math.round(estPct)}% blood volume lost over ${st.elapsedHours.toFixed(1)}h — likely collapsed / dead ahead unless treated.`;
    } else if (estPct >= 28) {
      quarryPrognosis = `Severe Shock (ATLS III, ~${Math.round(estPct)}% loss): pace rapidly slowing, frequent rest smears likely.`;
    } else if (estPct >= 12) {
      quarryPrognosis = `Compensated Shock (ATLS II, ~${Math.round(estPct)}% loss): tired, short uneven stride.`;
    } else {
      quarryPrognosis = `Walking Wounded (~${Math.round(estPct)}% loss): still mobile, clear blood droplets aiding pursuit.`;
    }
  }

  const remainingPrintPct = Math.round(initialPrintScore * printSurviveFrac);
  const effectiveBloodPct = Math.round(bloodSignFrac * 100);
  const combinedSignPct = clamp(Math.max(remainingPrintPct, Math.round(effectiveBloodPct * 0.92), Math.round(remainingPrintPct * 0.7 + effectiveBloodPct * 0.5)), 1, 99);

  // 3. Tracker Effective Skill & Roll-Under Odds
  const thermalPenalty = st.lightCondition === 'thermal_optic' && st.elapsedHours > 0.12 ? -1.8 : 0;
  const counterPenalty = st.counterTracking !== 'none'
    ? (counterSpec.penBase * (0.65 + (st.quarryStealthSkill / 10) * 0.7)) * (st.mode === 'counter_track' ? 0.85 : 1.0)
    : 0;
  const woundPen = st.woundedTracker ? 1.4 : 0;
  const signModifier = (combinedSignPct - 55) * 0.085; // +3.8 on 99% trail, -4.6 on 1% washed rock
  const speedEffPenalty = st.elapsedHours > 12 ? -clamp((st.elapsedHours - 12) * 0.04, 0, 1.5) : 0;

  const effSkill = clamp(
    st.trackerSkill +
    modeSpec.skillMod +
    paceSpec.skillMod +
    lightSpec.mod +
    thermalPenalty +
    gaitSpec.blurPen +
    signModifier +
    speedEffPenalty -
    counterPenalty -
    woundPen,
    0.5,
    12.5
  );

  // Acquire & Follow Odds (1..98%)
  const rawOdds = (26 + effSkill * 7.6) * lightSpec.maxVisScore;
  const followPct = Math.round(clamp(rawOdds, 2, 97));
  const forensicDetailPct = Math.round(clamp(followPct * (0.45 + combinedSignPct / 180), 1, Math.max(1, followPct - 6)));

  // Age bracket uncertainty widens cleanly when skill is low or sign is weathered
  const uncFrac = clamp(0.68 - (st.trackerSkill - 1) * 0.055 + (100 - combinedSignPct) * 0.005, 0.12, 1.15);
  const ageMinH = Math.max(0, round1(st.elapsedHours * (1 - uncFrac)));
  const ageMaxH = round1(Math.max(0.2, st.elapsedHours * (1 + uncFrac)));
  const ageWindowText = st.elapsedHours < 1.0
    ? `${Math.round(ageMinH * 60)}–${Math.round(ageMaxH * 60)} min ago`
    : `${ageMinH.toFixed(1)}–${ageMaxH.toFixed(1)} hrs ago`;

  const estSpeedKmh = round1(paceSpec.speedKmh * clamp(0.45 + combinedSignPct / 135, 0.35, 1.15));

  let verdictLabel = 'Clear Trail';
  if (followPct < 25) verdictLabel = 'Almost Erased';
  else if (followPct < 50) verdictLabel = 'Faint / Broken Sign';
  else if (followPct < 75) verdictLabel = 'Trackable Trail';

  const inferredMassTier = st.totalMassKg >= 145
    ? 'Overloaded / Carrying Weight'
    : st.totalMassKg >= 98
      ? 'Heavy Combat Load'
      : 'Light / Unburdened';

  return {
    state: st,
    groundPressureKpa,
    yieldKpa: subSpec.yieldKpa,
    yieldRatio: round1(yieldRatio),
    depthMm,
    remainingPrintPct,
    effectiveBloodPct,
    combinedSignPct,
    bloodLabel,
    clottingStage,
    quarryPrognosis,
    inferredMassTier,
    estStrideCm: gaitSpec.strideCm,
    effSkill: round1(effSkill),
    followPct,
    forensicDetailPct,
    ageWindowText,
    estSpeedKmh,
    counterPenalty: round1(counterPenalty),
    verdictLabel
  };
}

export function applyTrackingRoll(prevState, rollInput = null) {
  const st = normalizeTrackingState(prevState);
  const ev = evaluateTrackingScenario(st);
  const roll = Number.isFinite(Number(rollInput)) && Number(rollInput) >= 1 && Number(rollInput) <= 100
    ? Math.round(Number(rollInput))
    : Math.floor(Math.random() * 100) + 1;

  const success = roll <= ev.followPct;
  const fullForensics = roll <= ev.forensicDetailPct;
  const segStepM = Math.round(ev.estSpeedKmh * 1000 * 0.25); // 15-min tracking segment advance

  let tier = 'Lost Trail';
  let summary = '';
  const next = Object.assign({}, st);

  if (fullForensics) {
    tier = 'Full Read (Count, Load & Condition)';
    next.segmentsFollowed += 1;
    next.distanceTrackedM += segStepM;
    summary = `Rolled ${roll} <= ${ev.forensicDetailPct}%: Clean lock (+${segStepM} m). Reads count (${st.counterTracking === 'indian_file' ? `Indian file ~${st.groupCount}` : st.groupCount}), ${ev.inferredMassTier}, stride ${ev.estStrideCm} cm, age ${ev.ageWindowText}.`;
  } else if (success) {
    tier = 'Trail Held';
    next.segmentsFollowed += 1;
    next.distanceTrackedM += Math.round(segStepM * 0.75);
    summary = `Rolled ${roll} <= ${ev.followPct}%: Direction & pace held (+${Math.round(segStepM * 0.75)} m), minor detail obscured.`;
  } else if (roll <= ev.followPct + 15) {
    tier = 'Check Delayed (Cast Around)';
    summary = `Rolled ${roll} (Near Miss): Lost sign temporarily; re-cut perimeter (+15 min lost).`;
  } else {
    tier = 'Trail Lost / Cold Sign';
    summary = `Rolled ${roll} > ${ev.followPct}%: Quarry lost at current transition; need slower pace, better lighting, or wider cast.`;
  }

  next.lastRollOutcome = {
    roll,
    followPct: ev.followPct,
    forensicDetailPct: ev.forensicDetailPct,
    success,
    fullForensics,
    tier,
    summary
  };
  return normalizeTrackingState(next);
}
