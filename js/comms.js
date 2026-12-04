/**
 * Standalone Radio Comms, Drone Links & EW Jamming / SIGINT Direction Finding Solver
 * Zero DOM dependencies — pure RF link-budget, Fresnel/horizon diffraction, J/S jamming,
 * burn-through range, drone C2/Video/GNSS failsafe, and DF triangulation physics.
 */

export const COMMS_SYSTEM_PRESETS = {
  prc152_vhf: {
    key: 'prc152_vhf',
    label: 'AN/PRC-152 Tactical VHF Handheld (5 W, FHSS)',
    systemName: 'AN/PRC-152 Tactical Handheld',
    band: 'vhf_low_50',
    txPowerW: 5,
    antenna: 'long_whip',
    modulation: 'fhss_enc',
    isDrone: false,
    txHeightM: 1.7,
    rxHeightM: 1.7,
    notes: 'Military multiband SINCGARS handheld (5 W VHF/UHF, AES-256 + frequency hopping). Strong woods penetration and solid jam resistance.'
  },
  baofeng_civ: {
    key: 'baofeng_civ',
    label: 'Civilian Handheld Walkie-Talkie (Baofeng UV-5R, 4 W FM)',
    systemName: 'Civilian VHF/UHF Walkie-Talkie (UV-5R)',
    band: 'vhf_high_150',
    txPowerW: 4,
    antenna: 'stubby',
    modulation: 'analog_fm',
    isDrone: false,
    txHeightM: 1.6,
    rxHeightM: 1.6,
    notes: 'Unencrypted analog FM handheld with short rubber-duck antenna. Easy to intercept, vulnerable to spot jamming, degrades gradually into static.'
  },
  vehicle_sincgars: {
    key: 'vehicle_sincgars',
    label: 'Vehicle Mounted SINCGARS / Tactical VHF (50 W, Mast)',
    systemName: 'Vehicle SINCGARS 50 W VHF',
    band: 'vhf_low_50',
    txPowerW: 50,
    antenna: 'vehicle_mast',
    modulation: 'fhss_enc',
    isDrone: false,
    txHeightM: 3.5,
    rxHeightM: 2.5,
    notes: 'High-power 50 W vehicle transceiver with elevated whip mast. Long ground range and strong burn-through, but high TX power enlarges SIGINT/DF footprint.'
  },
  ww2_scr300: {
    key: 'ww2_scr300',
    label: 'WWII Manpack FM (SCR-300 Walkie-Talkie, 0.3 W)',
    systemName: 'WWII SCR-300 Manpack FM',
    band: 'vhf_low_50',
    txPowerW: 0.3,
    antenna: 'long_whip',
    modulation: 'analog_fm',
    isDrone: false,
    txHeightM: 2.2,
    rxHeightM: 2.2,
    notes: '1943 vacuum-tube low-VHF backpack radio (40–48 MHz, 0.3 W). Plaintext FM, ~3–5 km open ground range, sensitive to wet canopy and ridges.'
  },
  hf_manpack: {
    key: 'hf_manpack',
    label: 'HF Manpack NVIS / Skywave (PRC-150, 20 W)',
    systemName: 'HF Manpack NVIS/Skywave (20 W)',
    band: 'hf_15',
    txPowerW: 20,
    antenna: 'long_whip',
    modulation: 'digital_enc',
    isDrone: false,
    txHeightM: 3.0,
    rxHeightM: 3.0,
    notes: 'High-Frequency (3–30 MHz) ionospheric bounce bypasses hills and Earth curvature for over-the-horizon comms, but suffers during geomagnetic storms.'
  },
  tactical_mesh_uhf: {
    key: 'tactical_mesh_uhf',
    label: 'Encrypted Tactical Mesh / MANET (Silvus / MPU5, 4 W UHF)',
    systemName: 'Tactical UHF Mesh Radio (MANET)',
    band: 'uhf_900',
    txPowerW: 4,
    antenna: 'whip',
    modulation: 'fhss_enc',
    isDrone: false,
    txHeightM: 1.7,
    rxHeightM: 1.7,
    notes: 'Broadband encrypted UHF mesh for squad voice + ATAK data. Clean inside urban streets, shorter forest reach than low-VHF.'
  },
  drone_dji_quad: {
    key: 'drone_dji_quad',
    label: 'Commercial Quadcopter (DJI Mavic / OcuSync 2.4 GHz)',
    systemName: 'Commercial Recon Quadcopter (OcuSync)',
    band: 'ghz_24',
    txPowerW: 0.5,
    antenna: 'directional_patch',
    modulation: 'drone_ctrl_vid',
    isDrone: true,
    txHeightM: 1.6,
    rxHeightM: 120,
    notes: 'Encrypted 2.4/5.8 GHz digital C2 + HD video with GPS Return-to-Home (RTH). High altitude clears ground clutter, but dense canopy or 2.4 GHz + GPS jammers force drift/landing.'
  },
  drone_fpv_combat: {
    key: 'drone_fpv_combat',
    label: 'Combat FPV Drone (ELRS 900 MHz C2 + 5.8 GHz Analog Video)',
    systemName: 'Combat FPV Drone (ELRS 900 + 5.8G Vid)',
    band: 'uhf_900',
    txPowerW: 1.0,
    antenna: 'yagi_high_gain',
    modulation: 'drone_ctrl_vid',
    isDrone: true,
    txHeightM: 2.0,
    rxHeightM: 60,
    notes: 'Hardened 900 MHz FHSS control link paired with analog 5.8 GHz video (usually no GPS RTH). Video snows before C2 drops; terminal low-altitude dive risks radio horizon loss.'
  },
  custom: {
    key: 'custom',
    label: 'Custom / AI-Filled Radio or Drone Link',
    systemName: 'Custom RF System',
    band: 'vhf_high_150',
    txPowerW: 5,
    antenna: 'whip',
    modulation: 'digital_enc',
    isDrone: false,
    txHeightM: 1.7,
    rxHeightM: 1.7,
    notes: 'Custom or Gemini AI-autofilled RF parameters.'
  }
};

export const COMMS_BAND_PRESETS = {
  hf_15: {
    key: 'hf_15',
    label: 'HF (10 MHz — NVIS / Skywave)',
    freqMHz: 10,
    isSkywave: true,
    horizonSlopeDb: 0,
    rainLossDb: 0,
    stormNoiseDb: 7,
    ionosphereLossDb: 24,
    terrainLossDb: {
      open_los: 0,
      light_foliage: 2,
      dense_forest: 5,
      urban_streets: 8,
      concrete_interior: 12,
      basement_bunker: 22,
      hill_nlos: 4
    }
  },
  vhf_low_50: {
    key: 'vhf_low_50',
    label: 'VHF Low (50 MHz — Military SINCGARS)',
    freqMHz: 50,
    isSkywave: false,
    horizonSlopeDb: 14,
    rainLossDb: 0.5,
    stormNoiseDb: 5,
    ionosphereLossDb: 1,
    terrainLossDb: {
      open_los: 0,
      light_foliage: 5,
      dense_forest: 12,
      urban_streets: 14,
      concrete_interior: 17,
      basement_bunker: 32,
      hill_nlos: 18
    }
  },
  vhf_high_150: {
    key: 'vhf_high_150',
    label: 'VHF High (150 MHz — Tactical / Marine / Civ)',
    freqMHz: 150,
    isSkywave: false,
    horizonSlopeDb: 18,
    rainLossDb: 1,
    stormNoiseDb: 3,
    ionosphereLossDb: 0,
    terrainLossDb: {
      open_los: 0,
      light_foliage: 7,
      dense_forest: 15,
      urban_streets: 17,
      concrete_interior: 20,
      basement_bunker: 36,
      hill_nlos: 23
    }
  },
  uhf_450: {
    key: 'uhf_450',
    label: 'UHF (450 MHz — Urban / Police / FRS)',
    freqMHz: 450,
    isSkywave: false,
    horizonSlopeDb: 24,
    rainLossDb: 1.5,
    stormNoiseDb: 2,
    ionosphereLossDb: 0,
    terrainLossDb: {
      open_los: 0,
      light_foliage: 10,
      dense_forest: 20,
      urban_streets: 20,
      concrete_interior: 24,
      basement_bunker: 42,
      hill_nlos: 28
    }
  },
  uhf_900: {
    key: 'uhf_900',
    label: 'UHF 900 MHz (ELRS Drone / Tactical Mesh)',
    freqMHz: 900,
    isSkywave: false,
    horizonSlopeDb: 28,
    rainLossDb: 2,
    stormNoiseDb: 1,
    ionosphereLossDb: 0,
    terrainLossDb: {
      open_los: 0,
      light_foliage: 12,
      dense_forest: 24,
      urban_streets: 24,
      concrete_interior: 28,
      basement_bunker: 46,
      hill_nlos: 33
    }
  },
  ghz_24: {
    key: 'ghz_24',
    label: '2.4 GHz (Wi-Fi / OcuSync Drone C2 & Vid)',
    freqMHz: 2450,
    isSkywave: false,
    horizonSlopeDb: 38,
    rainLossDb: 3.5,
    stormNoiseDb: 2,
    ionosphereLossDb: 0,
    terrainLossDb: {
      open_los: 0,
      light_foliage: 18,
      dense_forest: 33,
      urban_streets: 30,
      concrete_interior: 35,
      basement_bunker: 56,
      hill_nlos: 42
    }
  },
  ghz_58: {
    key: 'ghz_58',
    label: '5.8 GHz (FPV Video / Short-Range LOS)',
    freqMHz: 5800,
    isSkywave: false,
    horizonSlopeDb: 48,
    rainLossDb: 7.5,
    stormNoiseDb: 3,
    ionosphereLossDb: 0,
    terrainLossDb: {
      open_los: 0,
      light_foliage: 24,
      dense_forest: 43,
      urban_streets: 38,
      concrete_interior: 45,
      basement_bunker: 66,
      hill_nlos: 52
    }
  }
};

export const COMMS_ANTENNA_PRESETS = {
  stubby: {
    key: 'stubby',
    label: 'Short Rubber Duck / Stubby (-3 dBi)',
    gainDbi: -3,
    directionalRejectionDb: 0,
    sigintSideLobeDb: 0
  },
  whip: {
    key: 'whip',
    label: 'Standard Quarter-Wave Whip (0 dBi)',
    gainDbi: 0,
    directionalRejectionDb: 0,
    sigintSideLobeDb: 0
  },
  long_whip: {
    key: 'long_whip',
    label: 'Tactical Folding Blade / Long Whip (+3 dBi)',
    gainDbi: 3,
    directionalRejectionDb: 0,
    sigintSideLobeDb: 0
  },
  vehicle_mast: {
    key: 'vehicle_mast',
    label: 'Vehicle / Base Elevated Mast (+5 dBi)',
    gainDbi: 5,
    directionalRejectionDb: 0,
    sigintSideLobeDb: 0
  },
  directional_patch: {
    key: 'directional_patch',
    label: 'Directional Patch / Helical (+8 dBi, Narrow Beam)',
    gainDbi: 8,
    directionalRejectionDb: 7,
    sigintSideLobeDb: 6
  },
  yagi_high_gain: {
    key: 'yagi_high_gain',
    label: 'High-Gain Yagi / Dish (+13 dBi, Tight Beam)',
    gainDbi: 13,
    directionalRejectionDb: 12,
    sigintSideLobeDb: 11
  }
};

export const COMMS_MODULATION_PRESETS = {
  analog_fm: {
    key: 'analog_fm',
    label: 'Analog FM Voice (Unencrypted, Graceful Static)',
    rxSensitivityDbm: -108,
    jamResistBarrageDb: 4,
    jamResistSpotDb: -2,
    encrypted: false,
    lpiReductionDb: 0,
    gracefulStatic: true,
    isDroneLink: false
  },
  digital_clear: {
    key: 'digital_clear',
    label: 'Digital Clear Voice / Data (DMR / P25 Clear)',
    rxSensitivityDbm: -106,
    jamResistBarrageDb: 6,
    jamResistSpotDb: 0,
    encrypted: false,
    lpiReductionDb: 2,
    gracefulStatic: false,
    isDroneLink: false
  },
  digital_enc: {
    key: 'digital_enc',
    label: 'Digital Encrypted (AES-256 Tactical)',
    rxSensitivityDbm: -105,
    jamResistBarrageDb: 7,
    jamResistSpotDb: 1,
    encrypted: true,
    lpiReductionDb: 3,
    gracefulStatic: false,
    isDroneLink: false
  },
  fhss_enc: {
    key: 'fhss_enc',
    label: 'FHSS Anti-Jam Encrypted (SINCGARS / LPI Mesh)',
    rxSensitivityDbm: -106,
    jamResistBarrageDb: 17,
    jamResistSpotDb: 10,
    encrypted: true,
    lpiReductionDb: 14,
    gracefulStatic: false,
    isDroneLink: false
  },
  drone_ctrl_vid: {
    key: 'drone_ctrl_vid',
    label: 'Drone Dual-Link (FHSS Control + Video + GNSS)',
    rxSensitivityDbm: -98,
    jamResistBarrageDb: 14,
    jamResistSpotDb: 7,
    encrypted: true,
    lpiReductionDb: 6,
    gracefulStatic: false,
    isDroneLink: true
  }
};

export const COMMS_TERRAIN_PRESETS = {
  open_los: { key: 'open_los', label: 'Open Terrain / Clear Line-of-Sight' },
  light_foliage: { key: 'light_foliage', label: 'Light Woods / Hedgerows / Suburbs' },
  dense_forest: { key: 'dense_forest', label: 'Dense Wet Forest / Jungle Canopy' },
  urban_streets: { key: 'urban_streets', label: 'Dense Urban Canyon / Steel Buildings' },
  concrete_interior: { key: 'concrete_interior', label: 'Reinforced Concrete Interior Walls' },
  basement_bunker: { key: 'basement_bunker', label: 'Basement / Underground Rebar Bunker' },
  hill_nlos: { key: 'hill_nlos', label: 'Ridge / Hill Obstruction (Non-LOS)' }
};

export const COMMS_WEATHER_PRESETS = {
  clear: { key: 'clear', label: 'Clear / Dry Atmosphere', rainScale: 0, stormScale: 0, ionoScale: 0 },
  heavy_rain: { key: 'heavy_rain', label: 'Heavy Rain / Wet Canopy', rainScale: 1.0, stormScale: 0.25, ionoScale: 0 },
  storm_snow: { key: 'storm_snow', label: 'Thunderstorm / Blizzard (Static + Fade)', rainScale: 1.2, stormScale: 1.0, ionoScale: 0.1 },
  ionospheric_disturbance: { key: 'ionospheric_disturbance', label: 'Solar Storm / Ionospheric Blackout', rainScale: 0, stormScale: 0.3, ionoScale: 1.0 }
};

export const COMMS_JAMMER_PRESETS = {
  none: {
    key: 'none',
    label: 'No Active EW Jamming',
    powerW: 0,
    gainDbi: 0,
    mode: 'none',
    jamsGpsDefault: false
  },
  handheld_drone_gun: {
    key: 'handheld_drone_gun',
    label: 'Handheld Directional Anti-Drone Gun (25 W)',
    powerW: 25,
    gainDbi: 9,
    mode: 'barrage',
    jamsGpsDefault: true
  },
  vehicle_barrage: {
    key: 'vehicle_barrage',
    label: 'Vehicle Dome / Convoy Barrage Jammer (100 W)',
    powerW: 100,
    gainDbi: 3,
    mode: 'barrage',
    jamsGpsDefault: true
  },
  tactical_spot_ew: {
    key: 'tactical_spot_ew',
    label: 'Tactical Follower / Spot EW Jammer (150 W)',
    powerW: 150,
    gainDbi: 8,
    mode: 'spot',
    jamsGpsDefault: true
  },
  heavy_theatre_ew: {
    key: 'heavy_theatre_ew',
    label: 'Heavy Theatre EW Rig (Krasukha / 1000 W)',
    powerW: 1000,
    gainDbi: 11,
    mode: 'spot',
    jamsGpsDefault: true
  }
};

export const COMMS_JAMMER_SHIELD_PRESETS = {
  open_los: { key: 'open_los', label: 'Open LOS to Jammer (0 dB)', lossDb: 0 },
  foliage_urban: { key: 'foliage_urban', label: 'Trees / Buildings Shielding Jammer (-14 dB)', lossDb: 14 },
  hill_bunker: { key: 'hill_bunker', label: 'Terrain Ridge / Concrete Shielding (-28 dB)', lossDb: 28 }
};

export const COMMS_SIGINT_PRESETS = {
  none: {
    key: 'none',
    label: 'No Enemy SIGINT / DF Monitoring',
    rxSensitivityDbm: -100,
    gainDbi: 0,
    bearingErrorDeg: 15,
    minDfSec: 999,
    isAirborne: false
  },
  patrol_scanner: {
    key: 'patrol_scanner',
    label: 'Patrol Radio Scanner / Handheld DF',
    rxSensitivityDbm: -92,
    gainDbi: 2,
    bearingErrorDeg: 9.0,
    minDfSec: 12,
    isAirborne: false
  },
  tactical_df_team: {
    key: 'tactical_df_team',
    label: 'Tactical Ground EW / DF Triangulation Team',
    rxSensitivityDbm: -102,
    gainDbi: 6,
    bearingErrorDeg: 3.2,
    minDfSec: 4.5,
    isAirborne: false
  },
  ew_array_airborne: {
    key: 'ew_array_airborne',
    label: 'Airborne / UAV SIGINT & Precision DF Array',
    rxSensitivityDbm: -108,
    gainDbi: 9,
    bearingErrorDeg: 1.4,
    minDfSec: 1.8,
    isAirborne: true
  }
};

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function finiteOr(v, fallback) {
  if (v === null || v === undefined || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function wattsToDbm(watts) {
  const safeW = Math.max(0.001, Number(watts) || 0.001);
  return 10 * Math.log10(safeW * 1000);
}

function fsplDb(distKm, freqMHz) {
  const d = Math.max(0.005, distKm);
  const f = Math.max(1, freqMHz);
  return 32.44 + 20 * Math.log10(d) + 20 * Math.log10(f);
}

/**
 * Compute two-ray ground reflection + Fresnel clearance excess loss when both endpoints are low.
 * Beyond break-point d_b = 4*h1*h2/lambda, terrestrial signals roll off at ~40 dB/decade (+20 dB/dec over FSPL).
 * Elevated drones / hilltop masts keep break-point large and stay near free-space propagation.
 */
function twoRayExcessLossDb(distKm, freqMHz, h1M, h2M) {
  const distM = Math.max(5, distKm * 1000);
  const lambdaM = 300 / Math.max(1, freqMHz);
  const effH1 = Math.max(0.5, h1M);
  const effH2 = Math.max(0.5, h2M);
  const breakDistM = Math.max(20, (4 * effH1 * effH2) / lambdaM);
  if (distM <= breakDistM) return 0;
  // +20 dB/decade above FSPL (40 dB/dec total), plus modest ground-clutter fade for low antennas
  const lowClutterDb = Math.min(effH1, effH2) < 6 && Math.max(effH1, effH2) < 15 ? 8 : 0;
  const excess = 20 * Math.log10(distM / breakDistM) + lowClutterDb;
  return clamp(excess, 0, 48);
}

export function createDefaultCommsState() {
  const p = COMMS_SYSTEM_PRESETS.prc152_vhf;
  return {
    systemPreset: p.key,
    systemName: p.systemName,
    band: p.band,
    txPowerW: p.txPowerW,
    antenna: p.antenna,
    modulation: p.modulation,
    isDrone: p.isDrone,
    droneHasGpsRth: true,
    distanceKm: 2.5,
    txHeightM: p.txHeightM,
    rxHeightM: p.rxHeightM,
    terrain: 'light_foliage',
    weather: 'clear',
    operatorSkill: 6,
    jammerPreset: 'none',
    jammerPowerW: 0,
    jammerDistKm: 1.5,
    jammerShield: 'open_los',
    jammerJamsGps: false,
    sigintPreset: 'tactical_df_team',
    sigintDistKm: 4.0,
    txDurationSec: 8,
    notes: p.notes,
    d100Roll: null,
    lastRollOutcome: null
  };
}

export function normalizeCommsState(raw) {
  const def = createDefaultCommsState();
  const s = raw && typeof raw === 'object' ? raw : {};
  const systemPreset = COMMS_SYSTEM_PRESETS[s.systemPreset] ? s.systemPreset : def.systemPreset;
  const band = COMMS_BAND_PRESETS[s.band] ? s.band : def.band;
  const antenna = COMMS_ANTENNA_PRESETS[s.antenna] ? s.antenna : def.antenna;
  const modulation = COMMS_MODULATION_PRESETS[s.modulation] ? s.modulation : def.modulation;
  const terrain = COMMS_TERRAIN_PRESETS[s.terrain] ? s.terrain : def.terrain;
  const weather = COMMS_WEATHER_PRESETS[s.weather] ? s.weather : def.weather;
  const jammerPreset = COMMS_JAMMER_PRESETS[s.jammerPreset] ? s.jammerPreset : def.jammerPreset;
  const jammerShield = COMMS_JAMMER_SHIELD_PRESETS[s.jammerShield] ? s.jammerShield : def.jammerShield;
  const sigintPreset = COMMS_SIGINT_PRESETS[s.sigintPreset] ? s.sigintPreset : def.sigintPreset;
  const isDrone = typeof s.isDrone === 'boolean' ? s.isDrone : modulation === 'drone_ctrl_vid';
  const jamSpec = COMMS_JAMMER_PRESETS[jammerPreset];
  const rawJamW = finiteOr(s.jammerPowerW, jamSpec.powerW);

  return {
    systemPreset,
    systemName: typeof s.systemName === 'string' && s.systemName.trim()
      ? s.systemName.trim()
      : (COMMS_SYSTEM_PRESETS[systemPreset]?.systemName || def.systemName),
    band,
    txPowerW: clamp(finiteOr(s.txPowerW, def.txPowerW), 0.01, 2000),
    antenna,
    modulation,
    isDrone,
    droneHasGpsRth: typeof s.droneHasGpsRth === 'boolean' ? s.droneHasGpsRth : true,
    distanceKm: clamp(finiteOr(s.distanceKm, def.distanceKm), 0.01, 500),
    txHeightM: clamp(finiteOr(s.txHeightM, def.txHeightM), 0.3, 12000),
    rxHeightM: clamp(finiteOr(s.rxHeightM, def.rxHeightM), 0.3, 12000),
    terrain,
    weather,
    operatorSkill: clamp(finiteOr(s.operatorSkill, def.operatorSkill), 1, 10),
    jammerPreset,
    jammerPowerW: jammerPreset === 'none' ? 0 : clamp(rawJamW, 1, 5000),
    jammerDistKm: clamp(finiteOr(s.jammerDistKm, def.jammerDistKm), 0.02, 200),
    jammerShield,
    jammerJamsGps: jammerPreset === 'none' ? false : Boolean(s.jammerJamsGps),
    sigintPreset,
    sigintDistKm: clamp(finiteOr(s.sigintDistKm, def.sigintDistKm), 0.05, 300),
    txDurationSec: clamp(finiteOr(s.txDurationSec, def.txDurationSec), 1, 600),
    notes: typeof s.notes === 'string' ? s.notes : '',
    d100Roll: s.d100Roll === null || s.d100Roll === '' || s.d100Roll === undefined
      ? null
      : (Number.isFinite(Number(s.d100Roll)) ? clamp(Math.round(Number(s.d100Roll)), 1, 100) : null),
    lastRollOutcome: s.lastRollOutcome && typeof s.lastRollOutcome === 'object' ? s.lastRollOutcome : null
  };
}

/**
 * Evaluate full RF link budget, horizon, drone dual-link/GPS failsafe, EW J/S jamming,
 * burn-through range, and SIGINT/DF triangulation fix accuracy.
 */
export function evaluateCommsScenario(rawState) {
  const s = normalizeCommsState(rawState);
  const band = COMMS_BAND_PRESETS[s.band];
  const ant = COMMS_ANTENNA_PRESETS[s.antenna];
  const mod = COMMS_MODULATION_PRESETS[s.modulation];
  const weather = COMMS_WEATHER_PRESETS[s.weather];
  const jamSpec = COMMS_JAMMER_PRESETS[s.jammerPreset];
  const jamShield = COMMS_JAMMER_SHIELD_PRESETS[s.jammerShield];
  const sigSpec = COMMS_SIGINT_PRESETS[s.sigintPreset];

  const txDbm = wattsToDbm(s.txPowerW);
  const rxAntGainDbi = s.isDrone ? 2 : Math.min(ant.gainDbi, 5); // Paired drone omni or squad handset/mast
  const bodyCableLossDb = s.antenna === 'vehicle_mast' || s.antenna === 'yagi_high_gain' ? 3.0 : 7.0;
  const skillFieldcraftDb = (s.operatorSkill - 5) * 1.4;

  // 4/3-Earth radio horizon in km
  const radioHorizonKm = 4.12 * (Math.sqrt(s.txHeightM) + Math.sqrt(s.rxHeightM));
  const beyondHorizon = !band.isSkywave && s.distanceKm > radioHorizonKm;

  const terrainLossDb = band.terrainLossDb[s.terrain] ?? 10;
  const weatherLossDb =
    band.rainLossDb * weather.rainScale +
    band.stormNoiseDb * weather.stormScale +
    band.ionosphereLossDb * weather.ionoScale;

  let pathLossDb = 0;
  let horizonExcessDb = 0;
  if (band.isSkywave) {
    // HF NVIS/Skywave bounce has relatively flat path loss over 10-300 km
    const skyBase = 108 + 7 * Math.log10(Math.max(1, s.distanceKm));
    pathLossDb = skyBase + terrainLossDb * 0.5 + weatherLossDb;
  } else {
    const fspl = fsplDb(s.distanceKm, band.freqMHz);
    const twoRay = twoRayExcessLossDb(s.distanceKm, band.freqMHz, s.txHeightM, s.rxHeightM);
    if (beyondHorizon) {
      const ratio = (s.distanceKm - radioHorizonKm) / Math.max(1.5, radioHorizonKm * 0.55);
      horizonExcessDb = clamp(ratio * band.horizonSlopeDb, 0, 75);
    }
    pathLossDb = fspl + twoRay + terrainLossDb + weatherLossDb + horizonExcessDb;
  }

  const rxSignalDbm = txDbm + ant.gainDbi + rxAntGainDbi - bodyCableLossDb + skillFieldcraftDb - pathLossDb;
  const thermalMarginDb = rxSignalDbm - mod.rxSensitivityDbm;

  // Compute maximum unjammed clean range (where thermalMarginDb = 0) via binary search
  const evalThermalMarginAtDist = (distKm) => {
    if (band.isSkywave) {
      const skyBase = 108 + 7 * Math.log10(Math.max(1, distKm));
      const loss = skyBase + terrainLossDb * 0.5 + weatherLossDb;
      return txDbm + ant.gainDbi + rxAntGainDbi - bodyCableLossDb + skillFieldcraftDb - loss - mod.rxSensitivityDbm;
    }
    const fspl = fsplDb(distKm, band.freqMHz);
    const twoRay = twoRayExcessLossDb(distKm, band.freqMHz, s.txHeightM, s.rxHeightM);
    let hLoss = 0;
    if (distKm > radioHorizonKm) {
      const ratio = (distKm - radioHorizonKm) / Math.max(1.5, radioHorizonKm * 0.55);
      hLoss = clamp(ratio * band.horizonSlopeDb, 0, 75);
    }
    const loss = fspl + twoRay + terrainLossDb + weatherLossDb + hLoss;
    return txDbm + ant.gainDbi + rxAntGainDbi - bodyCableLossDb + skillFieldcraftDb - loss - mod.rxSensitivityDbm;
  };

  let lo = 0.01;
  let hi = band.isSkywave ? 500 : 250;
  for (let i = 0; i < 24; i += 1) {
    const mid = (lo + hi) * 0.5;
    if (evalThermalMarginAtDist(mid) >= 0) lo = mid;
    else hi = mid;
  }
  const maxUnjammedRangeKm = Math.round(lo * 100) / 100;

  // --- EW JAMMING (J/S Ratio & Burn-Through) ---
  const jammerActive = s.jammerPreset !== 'none' && s.jammerPowerW > 0;
  let jamRxDbm = -200;
  let jsRatioDb = -99;
  let jamResistThresholdDb = 0;
  let jamMarginDb = 99;
  let burnThroughKm = null;
  let jamStatus = 'None';
  let jamVerdictKind = 'high';

  if (jammerActive) {
    const jamTxDbm = wattsToDbm(s.jammerPowerW);
    const jamFspl = fsplDb(s.jammerDistKm, band.freqMHz);
    const jamTwoRay = band.isSkywave ? 0 : twoRayExcessLossDb(s.jammerDistKm, band.freqMHz, 3.0, s.rxHeightM);
    // Spectral efficiency: barrage spreads across band, spot targets channel
    const modeSpreadLossDb = jamSpec.mode === 'barrage' ? 10 : 1;
    // Directional receiver rejects off-axis jammer
    const dirRejectDb = ant.directionalRejectionDb;
    jamRxDbm = jamTxDbm + jamSpec.gainDbi + rxAntGainDbi - jamFspl - jamTwoRay - jamShield.lossDb - modeSpreadLossDb - dirRejectDb;

    jsRatioDb = jamRxDbm - rxSignalDbm;
    const baseResist = jamSpec.mode === 'spot' ? mod.jamResistSpotDb : mod.jamResistBarrageDb;
    jamResistThresholdDb = baseResist + (s.operatorSkill - 5) * 1.1;
    jamMarginDb = jamResistThresholdDb - jsRatioDb;

    // Solve burn-through range where both thermalMargin >= 0 and (jamResist - (jamRx - rxSig)) >= 0
    const evalEffectiveAtDist = (distKm) => {
      const tMargin = evalThermalMarginAtDist(distKm);
      const sigAtDist = tMargin + mod.rxSensitivityDbm;
      const jMargin = jamResistThresholdDb - (jamRxDbm - sigAtDist);
      return Math.min(tMargin, jMargin);
    };
    let bLo = 0.01;
    let bHi = Math.max(0.05, maxUnjammedRangeKm);
    if (evalEffectiveAtDist(bLo) < 0) {
      burnThroughKm = 0;
    } else {
      for (let i = 0; i < 24; i += 1) {
        const mid = (bLo + bHi) * 0.5;
        if (evalEffectiveAtDist(mid) >= 0) bLo = mid;
        else bHi = mid;
      }
      burnThroughKm = Math.round(bLo * 100) / 100;
    }

    if (jamMarginDb >= 6) {
      jamStatus = 'Burn-Through / Unaffected';
      jamVerdictKind = 'high';
    } else if (jamMarginDb >= -4) {
      jamStatus = 'Degraded / Heavy Static';
      jamVerdictKind = 'marginal';
    } else {
      jamStatus = 'JAMMED (Link Denied)';
      jamVerdictKind = 'low';
    }
  }

  const effectiveMarginDb = jammerActive ? Math.min(thermalMarginDb, jamMarginDb) : thermalMarginDb;

  // Link reliability % from effective margin (logistic curve)
  // At 0 dB margin -> ~55% (graceful analog slightly higher readability at -3 dB)
  const marginShift = mod.gracefulStatic ? 2.5 : 0;
  const steepness = mod.gracefulStatic ? 0.24 : 0.34;
  const linkSuccessPct = clamp(
    Math.round(100 / (1 + Math.exp(-steepness * (effectiveMarginDb + marginShift)))),
    1,
    99
  );

  // --- DRONE DUAL-LINK (Video Downlink + GNSS/GPS 1.575 GHz) ---
  let droneVideoMarginDb = null;
  let droneVideoOk = false;
  let droneGpsOk = true;
  let droneFailsafe = null;

  if (s.isDrone) {
    // Video link typically operates on 5.8 GHz (if C2 is UHF 900) or wider-BW 2.4 GHz (OcuSync), costing ~11-15 dB more margin
    const videoPenaltyDb = band.freqMHz < 2000 ? 15 : 10;
    droneVideoMarginDb = Math.round((effectiveMarginDb - videoPenaltyDb) * 10) / 10;
    droneVideoOk = droneVideoMarginDb >= -2;

    // GNSS / GPS at 1575 MHz arrives very weak (-130 dBm) at Earth surface
    let gpsMarginDb = 16; // Clear open sky margin
    if (s.terrain === 'dense_forest') gpsMarginDb -= 6;
    else if (s.terrain === 'urban_streets') gpsMarginDb -= 8;
    else if (s.terrain === 'concrete_interior') gpsMarginDb -= 22;
    else if (s.terrain === 'basement_bunker') gpsMarginDb -= 40;
    if (s.weather === 'ionospheric_disturbance') gpsMarginDb -= 8;

    if (jammerActive && s.jammerJamsGps) {
      const gpsJamTxDbm = wattsToDbm(s.jammerPowerW);
      const gpsJamRxDbm = gpsJamTxDbm + jamSpec.gainDbi - fsplDb(s.jammerDistKm, 1575) - jamShield.lossDb - 8;
      // GPS C/A code fails once jammer exceeds ~-106 dBm at the drone
      gpsMarginDb = Math.min(gpsMarginDb, -106 - gpsJamRxDbm);
    }
    droneGpsOk = gpsMarginDb >= 0;

    const c2Alive = effectiveMarginDb >= -3;
    if (c2Alive && droneVideoOk) {
      droneFailsafe = {
        code: 'full_ok',
        label: droneGpsOk ? 'Full C2 + Clean Video + GPS Lock' : 'Full C2 + Video (GPS Denied — Manual Atti)',
        kind: 'high'
      };
    } else if (c2Alive && !droneVideoOk) {
      droneFailsafe = {
        code: 'blind_c2',
        label: droneGpsOk ? 'Video Lost / Snow (C2 Telemetry Alive)' : 'Video + GPS Lost (Blind Manual C2)',
        kind: 'marginal'
      };
    } else if (!c2Alive && s.droneHasGpsRth && droneGpsOk) {
      droneFailsafe = {
        code: 'rth',
        label: 'C2 Lost → GPS Return-to-Home (RTH)',
        kind: 'marginal'
      };
    } else {
      droneFailsafe = {
        code: 'drift_crash',
        label: s.droneHasGpsRth ? 'C2 + GPS Jammed → Drift / Forced Landing' : 'C2 Lost (No RTH) → Uncontrolled Crash',
        kind: 'low'
      };
    }
  }

  // --- SIGINT INTERCEPT & DIRECTION FINDING (DF) ---
  const sigintActive = s.sigintPreset !== 'none';
  let interceptPct = 0;
  let dfLockPct = 0;
  let dfCepM = null;
  let sigintSnrDb = -99;
  let sigintContentNote = 'No hostile SIGINT monitoring.';
  let sigintVerdictKind = 'high';

  if (sigintActive) {
    const sigFspl = fsplDb(s.sigintDistKm, band.freqMHz);
    const sigTerrainLoss = sigSpec.isAirborne ? terrainLossDb * 0.35 : terrainLossDb * 0.75;
    const sigTwoRay = (band.isSkywave || sigSpec.isAirborne)
      ? 0
      : twoRayExcessLossDb(s.sigintDistKm, band.freqMHz, s.txHeightM, 4.0);
    const sigRxDbm =
      txDbm +
      ant.gainDbi -
      ant.sigintSideLobeDb +
      sigSpec.gainDbi -
      bodyCableLossDb -
      sigFspl -
      sigTwoRay -
      sigTerrainLoss -
      mod.lpiReductionDb;

    sigintSnrDb = sigRxDbm - sigSpec.rxSensitivityDbm;
    const durationBoostDb = 6.5 * Math.log10(Math.max(1, s.txDurationSec));
    const opSecPenaltyDb = (s.operatorSkill - 5) * 0.8; // Skilled operator uses concise bursts / terrain masking

    interceptPct = clamp(
      Math.round(100 / (1 + Math.exp(-0.22 * (sigintSnrDb + durationBoostDb - opSecPenaltyDb)))),
      1,
      99
    );

    const timeRatio = s.txDurationSec / sigSpec.minDfSec;
    const dfTimeFactor = clamp(timeRatio / (0.65 + timeRatio), 0.05, 1.0);
    const rawDfProb = 100 / (1 + Math.exp(-0.24 * (sigintSnrDb - 3 + durationBoostDb * 0.5 - opSecPenaltyDb)));
    dfLockPct = clamp(Math.round(Math.min(interceptPct, rawDfProb * dfTimeFactor)), 1, 99);

    // CEP triangulation radius: d * tan(bearingError), tightened slightly at high SNR / longer TX
    const snrImprove = clamp(1.25 - Math.max(0, sigintSnrDb) * 0.015, 0.55, 1.35);
    const durImprove = clamp(1.15 - Math.log10(Math.max(1, s.txDurationSec)) * 0.22, 0.6, 1.15);
    const effBearingDeg = sigSpec.bearingErrorDeg * snrImprove * durImprove;
    const cepM = s.sigintDistKm * 1000 * Math.tan((effBearingDeg * Math.PI) / 180);
    dfCepM = Math.max(15, Math.round(cepM / 5) * 5);

    if (dfLockPct >= 65) {
      sigintVerdictKind = 'low';
    } else if (interceptPct >= 45 || dfLockPct >= 30) {
      sigintVerdictKind = 'marginal';
    } else {
      sigintVerdictKind = 'high';
    }

    if (mod.encrypted) {
      sigintContentNote = `Traffic Encrypted (${mod.lpiReductionDb >= 8 ? 'LPI/FHSS burst' : 'AES-256'}) — Enemy hears metadata/bearing only.`;
    } else {
      sigintContentNote = 'PLAINTEXT VOICE/DATA — Hostile intercept reads full message content!';
    }
  }

  // Overall Link Verdict
  let linkVerdictTitle = 'Clear Copy';
  let linkVerdictKind = 'high';
  if (effectiveMarginDb >= 8) {
    linkVerdictTitle = s.isDrone ? 'Strong C2 Link' : 'Loud & Clear';
    linkVerdictKind = 'high';
  } else if (effectiveMarginDb >= 0) {
    linkVerdictTitle = mod.gracefulStatic ? 'Readable (Light Static)' : 'Clean (Thin Margin)';
    linkVerdictKind = 'high';
  } else if (effectiveMarginDb >= -5) {
    linkVerdictTitle = mod.gracefulStatic ? 'Broken / Heavy Static' : 'Intermittent / Dropping';
    linkVerdictKind = 'marginal';
  } else {
    linkVerdictTitle = jammerActive && jamMarginDb < thermalMarginDb ? 'Jammed / Denied' : 'No Signal / Out of Range';
    linkVerdictKind = 'low';
  }

  const limitReasons = [];
  if (beyondHorizon) limitReasons.push(`Beyond radio horizon (${radioHorizonKm.toFixed(1)} km)`);
  if (terrainLossDb >= 20) limitReasons.push(`Heavy obstacle attenuation (-${Math.round(terrainLossDb)} dB)`);
  if (weatherLossDb >= 5) limitReasons.push(`Weather/ionospheric fade (-${Math.round(weatherLossDb)} dB)`);
  if (jammerActive && jamMarginDb < 6) limitReasons.push(`EW Jamming J/S ${jsRatioDb >= 0 ? '+' : ''}${jsRatioDb.toFixed(1)} dB`);
  if (limitReasons.length === 0) limitReasons.push(`Clean RF path (${Math.round(pathLossDb)} dB total path loss)`);

  return {
    bandLabel: band.label,
    freqMHz: band.freqMHz,
    txDbm: Math.round(txDbm * 10) / 10,
    rxSignalDbm: Math.round(rxSignalDbm * 10) / 10,
    pathLossDb: Math.round(pathLossDb * 10) / 10,
    terrainLossDb: Math.round(terrainLossDb * 10) / 10,
    weatherLossDb: Math.round(weatherLossDb * 10) / 10,
    horizonExcessDb: Math.round(horizonExcessDb * 10) / 10,
    radioHorizonKm: Math.round(radioHorizonKm * 10) / 10,
    beyondHorizon,
    thermalMarginDb: Math.round(thermalMarginDb * 10) / 10,
    effectiveMarginDb: Math.round(effectiveMarginDb * 10) / 10,
    maxUnjammedRangeKm,
    linkSuccessPct,
    linkVerdictTitle,
    linkVerdictKind,
    limitSummary: limitReasons.join(' • '),

    jammerActive,
    jamRxDbm: Math.round(jamRxDbm * 10) / 10,
    jsRatioDb: Math.round(jsRatioDb * 10) / 10,
    jamResistThresholdDb: Math.round(jamResistThresholdDb * 10) / 10,
    jamMarginDb: Math.round(jamMarginDb * 10) / 10,
    burnThroughKm,
    jamStatus,
    jamVerdictKind,

    isDrone: s.isDrone,
    droneVideoMarginDb,
    droneVideoOk,
    droneGpsOk,
    droneFailsafe,

    sigintActive,
    sigintSnrDb: Math.round(sigintSnrDb * 10) / 10,
    interceptPct,
    dfLockPct,
    dfCepM,
    sigintContentNote,
    sigintVerdictKind
  };
}

/**
 * Resolve a single Comms / EW d100 roll-under check for link reception,
 * plus an independent enemy SIGINT/DF roll when hostile monitoring is active.
 */
export function applyCommsRoll(rawState, explicitLinkRoll = null, explicitSigintRoll = null) {
  const s = normalizeCommsState(rawState);
  const out = evaluateCommsScenario(s);
  const linkRoll = Number.isFinite(explicitLinkRoll)
    ? clamp(Math.round(explicitLinkRoll), 1, 100)
    : Math.floor(Math.random() * 100) + 1;
  const sigintRoll = Number.isFinite(explicitSigintRoll)
    ? clamp(Math.round(explicitSigintRoll), 1, 100)
    : Math.floor(Math.random() * 100) + 1;

  let linkKind = 'fail';
  let linkLabel = 'Link Failed';
  let linkDetail = '';

  const marginalCeiling = Math.min(99, out.linkSuccessPct + 12);
  if (linkRoll <= out.linkSuccessPct) {
    linkKind = 'success';
    linkLabel = s.isDrone ? 'C2 Link Established' : 'Message Received';
    if (s.isDrone && out.droneFailsafe) {
      linkDetail = out.droneVideoOk
        ? `Clean telemetry & video (${out.effectiveMarginDb >= 0 ? '+' : ''}${out.effectiveMarginDb} dB margin).`
        : 'Control link holds, but video feed is snowing/frozen — fly on telemetry.';
    } else {
      linkDetail = `Copy confirmed (${out.effectiveMarginDb >= 0 ? '+' : ''}${out.effectiveMarginDb} dB margin).`;
    }
  } else if (linkRoll <= marginalCeiling && out.effectiveMarginDb > -9) {
    linkKind = 'marginal';
    linkLabel = s.isDrone ? 'Glitchy C2 / Packet Loss' : 'Broken Copy / Static';
    linkDetail = s.isDrone
      ? 'Severe latency & video dropouts — pull altitude up or move closer.'
      : 'Key words cut out in static; repeat transmission or relocate to higher ground.';
  } else {
    linkKind = 'fail';
    if (s.isDrone && out.droneFailsafe) {
      linkLabel = out.droneFailsafe.code === 'rth' ? 'C2 Lost → RTH Triggered' : 'C2 Lost → Drone Drifts/Crashes';
      linkDetail = out.droneFailsafe.label;
    } else {
      linkLabel = out.jammerActive && out.jamMarginDb < out.thermalMarginDb ? 'Jammed Out' : 'No Copy / Dead Air';
      linkDetail = out.burnThroughKm !== null
        ? `Move within ${out.burnThroughKm} km to burn through jammer.`
        : `Beyond effective range (${out.maxUnjammedRangeKm} km in current terrain).`;
    }
  }

  let sigintTag = 'No SIGINT';
  let sigintTriggered = false;
  if (out.sigintActive) {
    if (sigintRoll <= out.dfLockPct) {
      sigintTriggered = true;
      sigintTag = `DF FIX LOCKED (±${out.dfCepM} m, d100=${sigintRoll})`;
    } else if (sigintRoll <= out.interceptPct) {
      sigintTriggered = true;
      sigintTag = `Intercepted — No Fix (d100=${sigintRoll})`;
    } else {
      sigintTag = `Undetected (d100=${sigintRoll})`;
    }
  }

  const outcome = {
    linkRoll,
    sigintRoll: out.sigintActive ? sigintRoll : null,
    linkKind,
    linkLabel,
    linkDetail,
    sigintTag,
    sigintTriggered
  };

  return {
    outcome,
    evaluation: out,
    nextState: Object.assign({}, s, {
      d100Roll: null,
      lastRollOutcome: outcome
    })
  };
}
