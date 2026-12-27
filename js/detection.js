/**
 * Standalone Stealth, Visual Spotting & Acoustic Noise Detection Solver (zero DOM).
 * Combines Beer-Lambert optical/IR contrast, Johnson-criterion angular recognition,
 * FOV arc & motion sensitivity, inverse-square + atmospheric + barrier dB attenuation,
 * background noise masking, and supersonic Mach crack ambiguity into GM d100 checks.
 */

import { AMBIENT_LIGHT_PRESETS, VISION_OPTIC_PRESETS } from './visibility.js';
import { SCENT_PROFILE_PRESETS } from './appearance.js';
export { SCENT_PROFILE_PRESETS };

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

export const DET_TARGET_PROFILE_PRESETS = {
  standing: { key: 'standing', label: 'Human Standing (~0.68 m²)', areaM2: 0.68, heightM: 1.75, thermalBase: 0.92, blocksByHalfWall: false },
  crouched: { key: 'crouched', label: 'Human Crouched (~0.42 m²)', areaM2: 0.42, heightM: 1.10, thermalBase: 0.90, blocksByHalfWall: false },
  prone: { key: 'prone', label: 'Human Prone (~0.18 m²)', areaM2: 0.18, heightM: 0.35, thermalBase: 0.84, blocksByHalfWall: true },
  peeking: { key: 'peeking', label: 'Peeking Head / Small Drone (~0.04 m²)', areaM2: 0.04, heightM: 0.22, thermalBase: 0.78, blocksByHalfWall: false },
  canine: { key: 'canine', label: 'Canine / Wolf (~0.26 m²)', areaM2: 0.26, heightM: 0.72, thermalBase: 0.85, blocksByHalfWall: true },
  bear: { key: 'bear', label: 'Bear / Large Predator (~1.05 m²)', areaM2: 1.05, heightM: 1.45, thermalBase: 0.92, blocksByHalfWall: false },
  horse: { key: 'horse', label: 'Horse / Vehicle (~1.65 m²)', areaM2: 1.65, heightM: 1.85, thermalBase: 0.94, blocksByHalfWall: false },
  custom: { key: 'custom', label: 'Custom Area (m²)', areaM2: 0.50, heightM: 1.0, thermalBase: 0.88, blocksByHalfWall: false }
};

export const DET_CAMO_PRESETS = {
  high_contrast: { key: 'high_contrast', label: 'High Contrast / Silhouetted', visContrastMult: 1.25, irSigMult: 1.0 },
  neutral: { key: 'neutral', label: 'Subdued Solid / Urban Clothing', visContrastMult: 0.90, irSigMult: 0.96 },
  matched: { key: 'matched', label: 'Terrain-Matched Camo Pattern', visContrastMult: 0.58, irSigMult: 0.90 },
  ghillie: { key: 'ghillie', label: 'Ghillie / Prepared Hide', visContrastMult: 0.34, irSigMult: 0.55 },
  thermal_suit: { key: 'thermal_suit', label: 'Multispectral / Thermal-Shielded Suit', visContrastMult: 0.44, irSigMult: 0.18 }
};

export const DET_THERMAL_STATE_PRESETS = {
  warm: { key: 'warm', label: 'Warm Living Body (~37°C)', heatMult: 1.0 },
  cold: { key: 'cold', label: 'Cold / Ambient Object', heatMult: 0.06 },
  hot_weapon: { key: 'hot_weapon', label: 'Hot Barrel / Open Fire / Engine', heatMult: 1.40 }
};

export const DET_PACE_PRESETS = {
  stationary: { key: 'stationary', label: 'Stationary / Holding Still', motionVisMult: 1.0, stepDb1m: 0, cadenceHz: 0 },
  creep: { key: 'creep', label: 'Creep / Slow Stalk (~0.5 m/s)', motionVisMult: 1.32, stepDb1m: 31, cadenceHz: 0.8 },
  walk: { key: 'walk', label: 'Walk (~1.4 m/s)', motionVisMult: 1.90, stepDb1m: 49, cadenceHz: 1.6 },
  tactical: { key: 'tactical', label: 'Tactical Jog (~3.0 m/s)', motionVisMult: 3.05, stepDb1m: 60, cadenceHz: 2.5 },
  sprint: { key: 'sprint', label: 'Sprint (~6.5 m/s)', motionVisMult: 4.75, stepDb1m: 71, cadenceHz: 3.5 }
};

export const DET_CONCEALMENT_PRESETS = {
  open: { key: 'open', label: 'Open Line of Sight', visTrans: 1.0, irTrans: 1.0, wallDbLoss: 0, foliageDbPerM: 0, halfWall: false },
  grass: { key: 'grass', label: 'Tall Grass / Light Weeds', visTrans: 0.70, irTrans: 0.82, wallDbLoss: 1, foliageDbPerM: 0.04, halfWall: false },
  bushes: { key: 'bushes', label: 'Medium Bushes / Brushwood', visTrans: 0.44, irTrans: 0.62, wallDbLoss: 3, foliageDbPerM: 0.12, halfWall: false },
  dense_foliage: { key: 'dense_foliage', label: 'Dense Forest / Heavy Undergrowth', visTrans: 0.20, irTrans: 0.38, wallDbLoss: 6, foliageDbPerM: 0.24, halfWall: false },
  smoke_std: { key: 'smoke_std', label: 'Standard Smoke Screen', visTrans: 0.08, irTrans: 0.94, wallDbLoss: 0, foliageDbPerM: 0.02, halfWall: false },
  smoke_ir: { key: 'smoke_ir', label: 'Multispectral IR-Block Smoke', visTrans: 0.06, irTrans: 0.14, wallDbLoss: 0, foliageDbPerM: 0.02, halfWall: false },
  partial_wall: { key: 'partial_wall', label: 'Waist-High Wall (~50% Cover)', visTrans: 0.52, irTrans: 0.52, wallDbLoss: 9, foliageDbPerM: 0, halfWall: true },
  solid_wall: { key: 'solid_wall', label: 'Solid Wall / Closed Door (No LOS)', visTrans: 0.0, irTrans: 0.0, wallDbLoss: 20, foliageDbPerM: 0, halfWall: false }
};

export const DET_ALERT_PRESETS = {
  casual: { key: 'casual', label: 'Unaware / Casual Routine', visRateMult: 0.55, hearShiftDb: -3 },
  patrol: { key: 'patrol', label: 'Alert / Routine Watch', visRateMult: 1.0, hearShiftDb: 0 },
  searching: { key: 'searching', label: 'Actively Scanning Sector', visRateMult: 1.68, hearShiftDb: +3 }
};

export const DET_ARC_PRESETS = {
  foveal: { key: 'foveal', label: 'Direct Foveal Cone (0–20°)', arcVisMult: 1.0, periphMotionBoost: 1.0 },
  near_periph: { key: 'near_periph', label: 'Near Peripheral (20–55°)', arcVisMult: 0.46, periphMotionBoost: 1.35 },
  outer_periph: { key: 'outer_periph', label: 'Outer Peripheral (55–95°)', arcVisMult: 0.16, periphMotionBoost: 1.75 },
  blind: { key: 'blind', label: 'Behind / Blind Arc (> 95°)', arcVisMult: 0.0, periphMotionBoost: 1.0 }
};

export const DET_OBSERVER_SPECIES_PRESETS = {
  human: { key: 'human', label: 'Human Observer', visSkillBonus: 0, hearShiftDb: 0, nightVisBonus: 1.0 },
  canine: { key: 'canine', label: 'Canine / Wolf Predator', visSkillBonus: 0.5, hearShiftDb: +12, nightVisBonus: 1.9 },
  deer: { key: 'deer', label: 'Deer / Alert Prey', visSkillBonus: 0.8, hearShiftDb: +14, nightVisBonus: 2.2 }
};

export const DET_EAR_PRESETS = {
  normal: { key: 'normal', label: 'Unaided Ears', quietGainDb: 0, blastReductionDb: 0 },
  active_earpro: { key: 'active_earpro', label: 'Active Electronic Earpro (+4 dB)', quietGainDb: +4, blastReductionDb: 24 },
  plugs: { key: 'plugs', label: 'Foam Earplugs / Heavy Muffs (-22 dB)', quietGainDb: -22, blastReductionDb: 26 },
  ringing: { key: 'ringing', label: 'Post-Blast Ear Ringing / TTS (-18 dB)', quietGainDb: -18, blastReductionDb: 12 }
};

export const DET_NOISE_SOURCE_PRESETS = {
  none: { key: 'none', label: 'Silent (No Discrete Noise)', db1m: 0, freqBand: 'mid', hasMachCrack: false, isContinuous: false },
  footsteps: { key: 'footsteps', label: 'Footsteps (Uses Pace & Surface)', db1m: null, freqBand: 'mid', hasMachCrack: false, isContinuous: true },
  whisper: { key: 'whisper', label: 'Whisper / Low Murmur (~38 dB)', db1m: 38, freqBand: 'high', hasMachCrack: false, isContinuous: false },
  gear_reload: { key: 'gear_reload', label: 'Gear Click / Reload / Door Latch (~62 dB)', db1m: 62, freqBand: 'high', hasMachCrack: false, isContinuous: false },
  speech: { key: 'speech', label: 'Normal Speech / Callout (~68 dB)', db1m: 68, freqBand: 'mid', hasMachCrack: false, isContinuous: false },
  shout: { key: 'shout', label: 'Loud Shout / Door Kick (~90 dB)', db1m: 90, freqBand: 'mid', hasMachCrack: false, isContinuous: false },
  bow_loose: { key: 'bow_loose', label: 'Bow / Crossbow Loose (~56 dB)', db1m: 56, freqBand: 'high', hasMachCrack: false, isContinuous: false },
  suppressed_sub: { key: 'suppressed_sub', label: 'Suppressed Subsonic Shot (~116 dB)', db1m: 116, freqBand: 'high', hasMachCrack: false, isContinuous: false },
  suppressed_super: { key: 'suppressed_super', label: 'Suppressed Supersonic Rifle (~134 dB + Crack)', db1m: 134, freqBand: 'mid', hasMachCrack: true, machDb: 141, isContinuous: false },
  unsuppressed_pistol: { key: 'unsuppressed_pistol', label: 'Unsuppressed Handgun (~156 dB)', db1m: 156, freqBand: 'mid', hasMachCrack: false, isContinuous: false },
  unsuppressed_rifle: { key: 'unsuppressed_rifle', label: 'Unsuppressed Rifle (~164 dB)', db1m: 164, freqBand: 'mid', hasMachCrack: true, machDb: 142, isContinuous: false },
  brake_magnum: { key: 'brake_magnum', label: 'Muzzle-Braked Magnum (~171 dB)', db1m: 171, freqBand: 'low', hasMachCrack: true, machDb: 145, isContinuous: false },
  gl_launch: { key: 'gl_launch', label: '40mm Grenade Launcher (~152 dB)', db1m: 152, freqBand: 'low', hasMachCrack: false, isContinuous: false },
  he_blast: { key: 'he_blast', label: 'Hand Grenade / HE Blast (~184 dB)', db1m: 184, freqBand: 'low', hasMachCrack: false, isContinuous: false },
  custom: { key: 'custom', label: 'Custom Noise Level (dB @ 1 m)', db1m: 70, freqBand: 'mid', hasMachCrack: false, isContinuous: false }
};

export const DET_SURFACE_PRESETS = {
  grass: { key: 'grass', label: 'Grass / Soft Soil (+0 dB)', dbMod: 0 },
  road: { key: 'road', label: 'Paved Road / Concrete (+4 dB)', dbMod: 4 },
  mud: { key: 'mud', label: 'Wet Mud / Bog (+2 dB)', dbMod: 2 },
  snow: { key: 'snow', label: 'Crusted Snow / Ice (+8 dB)', dbMod: 8 },
  dry_brush: { key: 'dry_brush', label: 'Dry Leaves / Twigs / Gravel (+10 dB)', dbMod: 10 }
};

export const DET_NOISE_FLOOR_PRESETS = {
  dead_quiet: { key: 'dead_quiet', label: '22 dB — Dead Still Night / Indoors', db: 22 },
  forest_breeze: { key: 'forest_breeze', label: '34 dB — Quiet Forest / Light Breeze', db: 34 },
  mod_wind_rain: { key: 'mod_wind_rain', label: '48 dB — Moderate Wind / Light Rain', db: 48 },
  heavy_rain_street: { key: 'heavy_rain_street', label: '64 dB — Heavy Rain / Traffic / Engine', db: 64 },
  active_firefight: { key: 'active_firefight', label: '84 dB — Active Firefight Nearby', db: 84 },
  custom: { key: 'custom', label: 'Custom Noise Floor (dB)', db: 40 }
};

export const DET_WIND_REL_PRESETS = {
  downwind: { key: 'downwind', label: 'Downwind (Subject → Observer)', dbPer100m: -3.5 },
  crosswind: { key: 'crosswind', label: 'Crosswind / Calm', dbPer100m: 0.0 },
  upwind: { key: 'upwind', label: 'Upwind (Observer → Subject)', dbPer100m: +7.5 }
};

export function createDefaultDetectionState() {
  return {
    rangeM: 60,
    obsWindowSec: 5.0,
    perceptionSkill: 5,
    observerSpecies: 'human',
    observerAlert: 'patrol',
    observerArc: 'foveal',
    visionOptic: 'none',
    dayMagnification: 1,
    observerEar: 'normal',
    ambientLight: 'daylight',
    visibilityM: 5000,
    windRel: 'crosswind',
    tempC: 18,
    humidityPct: 55,
    pressureHpa: 1013,
    targetProfile: 'standing',
    customAreaM2: 0.5,
    stealthSkill: 5,
    pace: 'walk',
    camo: 'neutral',
    thermalState: 'warm',
    concealment: 'open',
    subjectOdor: 'clean_neutral',
    muzzleFlashSpike: false,
    heavyGearRattle: false,
    noiseSource: 'footsteps',
    customNoiseDb: 70,
    surface: 'grass',
    noiseFloorPreset: 'forest_breeze',
    customFloorDb: 40,
    d100Roll: null
  };
}

export function normalizeDetectionState(raw) {
  const def = createDefaultDetectionState();
  if (!raw || typeof raw !== 'object') return def;
  return {
    rangeM: Number.isFinite(Number(raw.rangeM)) ? clamp(Number(raw.rangeM), 0.5, 4000) : def.rangeM,
    obsWindowSec: Number.isFinite(Number(raw.obsWindowSec)) ? clamp(Number(raw.obsWindowSec), 0.5, 300) : def.obsWindowSec,
    perceptionSkill: Number.isFinite(Number(raw.perceptionSkill)) ? clamp(Number(raw.perceptionSkill), 1, 10) : def.perceptionSkill,
    observerSpecies: DET_OBSERVER_SPECIES_PRESETS[raw.observerSpecies] ? raw.observerSpecies : def.observerSpecies,
    observerAlert: DET_ALERT_PRESETS[raw.observerAlert] ? raw.observerAlert : def.observerAlert,
    observerArc: DET_ARC_PRESETS[raw.observerArc] ? raw.observerArc : def.observerArc,
    visionOptic: VISION_OPTIC_PRESETS[raw.visionOptic] ? raw.visionOptic : def.visionOptic,
    dayMagnification: Number.isFinite(Number(raw.dayMagnification)) ? clamp(Number(raw.dayMagnification), 1, 25) : def.dayMagnification,
    observerEar: DET_EAR_PRESETS[raw.observerEar] ? raw.observerEar : def.observerEar,
    ambientLight: AMBIENT_LIGHT_PRESETS[raw.ambientLight] ? raw.ambientLight : def.ambientLight,
    visibilityM: Number.isFinite(Number(raw.visibilityM)) ? clamp(Number(raw.visibilityM), 1, 10000) : def.visibilityM,
    windRel: DET_WIND_REL_PRESETS[raw.windRel] ? raw.windRel : def.windRel,
    tempC: Number.isFinite(Number(raw.tempC)) ? clamp(Number(raw.tempC), -50, 55) : def.tempC,
    humidityPct: Number.isFinite(Number(raw.humidityPct)) ? clamp(Number(raw.humidityPct), 0, 100) : def.humidityPct,
    pressureHpa: Number.isFinite(Number(raw.pressureHpa)) ? clamp(Number(raw.pressureHpa), 0, 1100) : def.pressureHpa,
    targetProfile: DET_TARGET_PROFILE_PRESETS[raw.targetProfile] ? raw.targetProfile : def.targetProfile,
    customAreaM2: Number.isFinite(Number(raw.customAreaM2)) ? clamp(Number(raw.customAreaM2), 0.01, 25) : def.customAreaM2,
    stealthSkill: Number.isFinite(Number(raw.stealthSkill)) ? clamp(Number(raw.stealthSkill), 1, 10) : def.stealthSkill,
    pace: DET_PACE_PRESETS[raw.pace] ? raw.pace : def.pace,
    camo: DET_CAMO_PRESETS[raw.camo] ? raw.camo : def.camo,
    thermalState: DET_THERMAL_STATE_PRESETS[raw.thermalState] ? raw.thermalState : def.thermalState,
    concealment: DET_CONCEALMENT_PRESETS[raw.concealment] ? raw.concealment : def.concealment,
    subjectOdor: SCENT_PROFILE_PRESETS[raw.subjectOdor] ? raw.subjectOdor : 'clean_neutral',
    muzzleFlashSpike: Boolean(raw.muzzleFlashSpike),
    heavyGearRattle: Boolean(raw.heavyGearRattle),
    noiseSource: DET_NOISE_SOURCE_PRESETS[raw.noiseSource] ? raw.noiseSource : def.noiseSource,
    customNoiseDb: Number.isFinite(Number(raw.customNoiseDb)) ? clamp(Number(raw.customNoiseDb), 15, 210) : def.customNoiseDb,
    surface: DET_SURFACE_PRESETS[raw.surface] ? raw.surface : def.surface,
    noiseFloorPreset: DET_NOISE_FLOOR_PRESETS[raw.noiseFloorPreset] ? raw.noiseFloorPreset : def.noiseFloorPreset,
    customFloorDb: Number.isFinite(Number(raw.customFloorDb)) ? clamp(Number(raw.customFloorDb), 15, 120) : def.customFloorDb,
    d100Roll: Number.isFinite(Number(raw.d100Roll)) && Number(raw.d100Roll) >= 1 && Number(raw.d100Roll) <= 100
      ? Math.round(Number(raw.d100Roll))
      : null
  };
}

function computeVisualAtRange(s, rangeM) {
  const lightSpec = AMBIENT_LIGHT_PRESETS[s.ambientLight] || AMBIENT_LIGHT_PRESETS.daylight;
  const opticSpec = VISION_OPTIC_PRESETS[s.visionOptic] || VISION_OPTIC_PRESETS.none;
  const obsSpecies = DET_OBSERVER_SPECIES_PRESETS[s.observerSpecies] || DET_OBSERVER_SPECIES_PRESETS.human;
  const alertSpec = DET_ALERT_PRESETS[s.observerAlert] || DET_ALERT_PRESETS.patrol;
  const arcSpec = DET_ARC_PRESETS[s.observerArc] || DET_ARC_PRESETS.foveal;
  const profileSpec = DET_TARGET_PROFILE_PRESETS[s.targetProfile] || DET_TARGET_PROFILE_PRESETS.standing;
  const camoSpec = DET_CAMO_PRESETS[s.camo] || DET_CAMO_PRESETS.neutral;
  const thermSpec = DET_THERMAL_STATE_PRESETS[s.thermalState] || DET_THERMAL_STATE_PRESETS.warm;
  const paceSpec = DET_PACE_PRESETS[s.pace] || DET_PACE_PRESETS.walk;
  const concSpec = DET_CONCEALMENT_PRESETS[s.concealment] || DET_CONCEALMENT_PRESETS.open;

  const targetAreaM2 = s.targetProfile === 'custom' ? s.customAreaM2 : profileSpec.areaM2;
  const visTrans = concSpec.halfWall && profileSpec.blocksByHalfWall ? 0.0 : concSpec.visTrans;
  const irTrans = concSpec.halfWall && profileSpec.blocksByHalfWall ? 0.0 : concSpec.irTrans;

  if (arcSpec.arcVisMult <= 0 || (visTrans <= 0 && irTrans <= 0)) {
    return {
      spotPct: 0,
      perSecPct: 0,
      meanTimeSec: Infinity,
      effContrastPct: 0,
      angularMrad: 0,
      dominantChannel: arcSpec.arcVisMult <= 0 ? 'Blind Arc' : 'Blocked LOS',
      reason: arcSpec.arcVisMult <= 0 ? 'Behind observer blind arc (>95°)' : 'Blocked by solid cover / half-wall'
    };
  }

  // Visible light path
  let visRangeCap = lightSpec.nakedMaxVisM;
  if (opticSpec.kind === 'nvg' || opticSpec.kind === 'fusion') {
    if (s.ambientLight === 'pitch_dark' || s.ambientLight === 'starlight') {
      visRangeCap = opticSpec.nightCapM || lightSpec.nakedMaxVisM;
    } else if (s.ambientLight === 'twilight') {
      visRangeCap = opticSpec.twilightCapM || lightSpec.nakedMaxVisM;
    }
  } else if (opticSpec.kind === 'none' || opticSpec.key === 'none') {
    if (s.ambientLight !== 'daylight') {
      visRangeCap *= obsSpecies.nightVisBonus;
    }
  }

  const visFogMult = opticSpec.kind === 'thermal' ? 1.0 : opticSpec.fogMult;
  const tauAtmVis = (3.0 * rangeM) / Math.max(1, s.visibilityM * visFogMult);
  const tauLight = s.ambientLight === 'daylight' ? 0 : 1.55 * Math.pow(rangeM / Math.max(2, visRangeCap), 2);
  let visContrast = camoSpec.visContrastMult * Math.exp(-(tauAtmVis + tauLight)) * visTrans;
  if (s.muzzleFlashSpike && visTrans > 0.05) {
    const flashBonus = s.ambientLight === 'daylight' ? 0.25 : 0.85;
    visContrast = clamp(visContrast + flashBonus * Math.exp(-tauAtmVis * 0.65) * visTrans, 0, 1.35);
  }

  // Thermal LWIR path
  let irContrast = 0;
  if (opticSpec.kind === 'thermal' || opticSpec.kind === 'fusion') {
    const tauAtmIr = (3.0 * rangeM) / Math.max(1, s.visibilityM * opticSpec.fogMult);
    const tauIrMax = 1.15 * Math.pow(rangeM / Math.max(50, opticSpec.maxRangeM), 2.2);
    const flashIr = s.muzzleFlashSpike ? 0.22 : 0;
    irContrast = clamp(
      (profileSpec.thermalBase * thermSpec.heatMult * camoSpec.irSigMult + flashIr) * Math.exp(-(tauAtmIr + tauIrMax)) * irTrans,
      0,
      1.35
    );
  }

  const effContrast = opticSpec.kind === 'thermal'
    ? irContrast
    : opticSpec.kind === 'fusion'
      ? Math.min(1.4, Math.max(visContrast, 0.94 * irContrast) + 0.10 * Math.min(visContrast, irContrast))
      : visContrast;

  const zoom = s.visionOptic === 'none' || opticSpec.kind === 'nvg' ? clamp(s.dayMagnification, 1, 25) : Math.max(1, s.dayMagnification > 1 ? s.dayMagnification : 1);
  const zoomFovPenalty = zoom > 1.5 ? clamp(1 - 0.14 * Math.log2(zoom), 0.55, 1.0) : 1.0;
  const arcMult = arcSpec.key === 'foveal'
    ? arcSpec.arcVisMult * zoomFovPenalty
    : arcSpec.arcVisMult * (paceSpec.motionVisMult > 1.25 ? arcSpec.periphMotionBoost : 1.0);

  const angularMrad = (Math.sqrt(Math.max(0.005, targetAreaM2)) / Math.max(0.5, rangeM)) * 1000 * Math.pow(zoom, 0.78);
  const sizeFactor = clamp(angularMrad / (angularMrad + 2.6), 0, 1);

  const effPerc = clamp(s.perceptionSkill + obsSpecies.visSkillBonus, 1, 11);
  const stealthPenalty = s.pace === 'stationary' || s.pace === 'creep'
    ? 1.12 - 0.075 * (s.stealthSkill - 5)
    : 1.06 - 0.045 * (s.stealthSkill - 5);
  const skillFactor = clamp((0.68 + 0.075 * effPerc) * clamp(stealthPenalty, 0.45, 1.55), 0.25, 2.6);

  // Visual hazard rate lambda (1/sec)
  const motionGain = Math.pow(paceSpec.motionVisMult, 0.72);
  const contrastGain = effContrast < 0.03 ? 0 : Math.pow(clamp(effContrast, 0, 1.3), 1.15);
  const lambdaVis = 1.45 * sizeFactor * contrastGain * motionGain * arcMult * alertSpec.visRateMult * skillFactor;

  const perSecPct = Math.round(clamp((1 - Math.exp(-lambdaVis)) * 100, 0, 99));
  const spotPct = Math.round(clamp((1 - Math.exp(-lambdaVis * s.obsWindowSec)) * 100, 0, 99));
  const meanTimeSec = lambdaVis > 0.0005 ? Math.round((1 / lambdaVis) * 10) / 10 : Infinity;

  const dominantChannel = opticSpec.kind === 'thermal'
    ? 'Thermal (LWIR)'
    : opticSpec.kind === 'fusion'
      ? (irContrast >= visContrast ? 'Fusion (Thermal Cue)' : 'Fusion (I² Visible)')
      : (opticSpec.kind === 'nvg' ? opticSpec.shortLabel : 'Visible Eye');

  return {
    spotPct,
    perSecPct,
    meanTimeSec,
    effContrastPct: Math.round(clamp(effContrast, 0, 1) * 100),
    angularMrad: Math.round(angularMrad * 10) / 10,
    dominantChannel,
    reason: effContrast < 0.03 ? 'Target contrast too faint through light/fog/concealment' : ''
  };
}

function computeAudioAtRange(s, rangeM) {
  const noiseSpec = DET_NOISE_SOURCE_PRESETS[s.noiseSource] || DET_NOISE_SOURCE_PRESETS.footsteps;
  const paceSpec = DET_PACE_PRESETS[s.pace] || DET_PACE_PRESETS.walk;
  const surfSpec = DET_SURFACE_PRESETS[s.surface] || DET_SURFACE_PRESETS.grass;
  const concSpec = DET_CONCEALMENT_PRESETS[s.concealment] || DET_CONCEALMENT_PRESETS.open;
  const floorSpec = DET_NOISE_FLOOR_PRESETS[s.noiseFloorPreset] || DET_NOISE_FLOOR_PRESETS.forest_breeze;
  const obsSpecies = DET_OBSERVER_SPECIES_PRESETS[s.observerSpecies] || DET_OBSERVER_SPECIES_PRESETS.human;
  const alertSpec = DET_ALERT_PRESETS[s.observerAlert] || DET_ALERT_PRESETS.patrol;
  const earSpec = DET_EAR_PRESETS[s.observerEar] || DET_EAR_PRESETS.normal;
  const windSpec = DET_WIND_REL_PRESETS[s.windRel] || DET_WIND_REL_PRESETS.crosswind;

  const floorDb = s.noiseFloorPreset === 'custom' ? s.customFloorDb : floorSpec.db;
  if ((Number(s.pressureHpa) ?? 1013) < 15) {
    return {
      hearPct: 0,
      sourceDb1m: 0,
      receivedDb: 0,
      floorDb: 0,
      snrDb: -99,
      bearingErrDeg: null,
      dominantSource: 'Vacuum (No Airborne Sound)',
      machAmbiguity: false
    };
  }

  let sourceDb = 0;
  let freqBand = noiseSpec.freqBand || 'mid';
  let isContinuous = Boolean(noiseSpec.isContinuous);
  if (noiseSpec.key === 'footsteps') {
    if (paceSpec.stepDb1m > 0) {
      const stealthStepShift = s.pace === 'creep' || s.pace === 'walk'
        ? -0.9 * (s.stealthSkill - 5)
        : -0.35 * (s.stealthSkill - 5);
      const gearAdd = s.heavyGearRattle ? 6 : 0;
      sourceDb = clamp(paceSpec.stepDb1m + surfSpec.dbMod + gearAdd + stealthStepShift, 18, 95);
    }
  } else if (noiseSpec.key === 'custom') {
    sourceDb = s.customNoiseDb;
  } else {
    sourceDb = noiseSpec.db1m || 0;
  }

  if (sourceDb <= 0) {
    return {
      hearPct: 0,
      sourceDb1m: 0,
      receivedDb: 0,
      floorDb,
      snrDb: -99,
      bearingErrDeg: null,
      dominantSource: 'Silent',
      machAmbiguity: false
    };
  }

  // Atmospheric absorption coefficient (dB/m) depends on frequency, humidity & temperature
  const dryBoost = s.humidityPct < 30 ? 1.3 : 1.0;
  const coldBoost = s.tempC < 5 ? 1.15 : 1.0;
  const alphaAir = (freqBand === 'high' ? 0.020 : freqBand === 'low' ? 0.0022 : 0.0085) * dryBoost * coldBoost;

  const spreadLoss = 20 * Math.log10(Math.max(1, rangeM));
  const airLoss = alphaAir * rangeM;
  const foliageLoss = concSpec.foliageDbPerM * Math.min(rangeM, 38);
  const barrierLoss = concSpec.wallDbLoss * (freqBand === 'low' ? 0.65 : freqBand === 'high' ? 1.2 : 1.0);
  const windShift = windSpec.dbPer100m * (rangeM / 100);

  const primaryRxDb = sourceDb - spreadLoss - airLoss - foliageLoss - barrierLoss - windShift;

  // Check optional supersonic ballistic N-wave crack if gunfire has supersonic projectile
  let machRxDb = -999;
  if (noiseSpec.hasMachCrack && rangeM <= 1200) {
    // Line-source cylindrical spreading (~13 log10) near projectile corridor up to ~120 m off-axis
    const estMissM = clamp(rangeM * 0.14, 2, 120);
    machRxDb = (noiseSpec.machDb || 141) - 13.5 * Math.log10(estMissM) - 0.014 * estMissM - barrierLoss * 0.4;
  }

  const machDominates = machRxDb > primaryRxDb + 5;
  const rawRxDb = Math.max(primaryRxDb, machRxDb);

  // Earpro: clips dangerously loud shots (> 105 dB), otherwise applies quietGainDb
  const earModDb = rawRxDb >= 105 ? -earSpec.blastReductionDb : earSpec.quietGainDb;
  const effPercShift = (s.perceptionSkill - 5) * 0.9;
  const effectiveRxDb = rawRxDb + earModDb;
  const snrDb = effectiveRxDb + obsSpecies.hearShiftDb + alertSpec.hearShiftDb + effPercShift - floorDb;

  // Single-event logistic hearing probability
  const pSingle = 1 / (1 + Math.exp(-0.34 * (snrDb - 3.0)));
  // Continuous footsteps within observation window give multiple independent acoustic cues
  const nCues = isContinuous && paceSpec.cadenceHz > 0
    ? clamp(Math.floor(s.obsWindowSec * paceSpec.cadenceHz * 0.35) + 1, 1, 5)
    : 1;
  const pHeard = snrDb < -8 ? 0 : 1 - Math.pow(1 - pSingle, nCues);
  const hearPct = Math.round(clamp(pHeard * 100, 0, 99));

  const bearingErrDeg = hearPct < 10
    ? null
    : Math.round(clamp(44 - 1.55 * Math.max(0, snrDb), 5, 48));

  return {
    hearPct,
    sourceDb1m: Math.round(sourceDb * 10) / 10,
    receivedDb: Math.round(Math.max(0, effectiveRxDb) * 10) / 10,
    floorDb: Math.round(floorDb),
    snrDb: Math.round(snrDb * 10) / 10,
    bearingErrDeg,
    dominantSource: machDominates ? 'Supersonic Ballistic Crack' : noiseSpec.label.split(' (')[0],
    machAmbiguity: Boolean(noiseSpec.hasMachCrack && machRxDb >= primaryRxDb - 3)
  };
}

function findMaxEffectiveRangeM(evalFn, thresholdPct = 15, maxCapM = 3000) {
  let lo = 1;
  let hi = maxCapM;
  if (evalFn(1) < thresholdPct) return 0;
  if (evalFn(maxCapM) >= thresholdPct) return maxCapM;
  for (let i = 0; i < 16; i++) {
    const mid = 0.5 * (lo + hi);
    if (evalFn(mid) >= thresholdPct) lo = mid;
    else hi = mid;
  }
  return Math.round(lo);
}

function computeOlfactoryAtRange(s, rangeM) {
  const odorSpec = SCENT_PROFILE_PRESETS[s.subjectOdor] || SCENT_PROFILE_PRESETS.clean_neutral;
  const concSpec = DET_CONCEALMENT_PRESETS[s.concealment] || DET_CONCEALMENT_PRESETS.open;
  const wallMult = s.concealment === 'solid_wall' ? 0.12 : 1.0;
  const windMult = s.windRel === 'downwind' ? 1.0 : s.windRel === 'crosswind' ? 0.45 : 0.08;
  // Base effective downwind scent detection range by observer species
  const speciesBaseM = s.observerSpecies === 'canine'
    ? 95
    : s.observerSpecies === 'deer'
      ? 75
      : (odorSpec.scentMult >= 1.4 ? 5.5 : 1.5);
  const effMaxM = Math.max(0, speciesBaseM * odorSpec.scentMult * windMult * wallMult * (0.8 + s.perceptionSkill * 0.04));
  if (effMaxM < 1 || rangeM > effMaxM * 1.35) {
    return { scentPct: 0, maxRangeM: Math.round(effMaxM) };
  }
  const ratio = rangeM / Math.max(1, effMaxM);
  const rawP = 1 / (1 + Math.exp(3.4 * (ratio - 0.72)));
  const scentPct = Math.round(clamp(rawP * 100 * clamp(0.75 + s.obsWindowSec * 0.04, 0.75, 1.15), 0, 96));
  return { scentPct, maxRangeM: Math.round(effMaxM) };
}

/**
 * Evaluate full standalone Stealth, Visual Spotting & Acoustic Detection scenario.
 */
export function evaluateDetectionScenario(rawState) {
  const s = normalizeDetectionState(rawState);
  const vis = computeVisualAtRange(s, s.rangeM);
  const aud = computeAudioAtRange(s, s.rangeM);
  const olf = computeOlfactoryAtRange(s, s.rangeM);

  const maxVisRangeM = findMaxEffectiveRangeM((r) => computeVisualAtRange(s, r).spotPct, 15, 2500);
  const maxAudioRangeM = findMaxEffectiveRangeM((r) => computeAudioAtRange(s, r).hearPct, 15, 3500);

  const combinedPct = Math.round(clamp((1 - (1 - vis.spotPct / 100) * (1 - aud.hearPct / 100) * (1 - olf.scentPct / 100)) * 100, 0, 99));

  let verdictTitle = 'Stealth Holds (Undetected)';
  let verdictKind = 'hidden';
  if (vis.spotPct >= 65 && aud.hearPct >= 65) {
    verdictTitle = 'Compromised (Seen & Clearly Heard)';
    verdictKind = 'detected';
  } else if (vis.spotPct >= 50) {
    verdictTitle = 'Visually Exposed';
    verdictKind = 'spotted';
  } else if (aud.hearPct >= 55) {
    verdictTitle = aud.machAmbiguity
      ? 'Supersonic Crack / Muzzle Report Heard'
      : 'Heard Clearly — Suspicious Alert';
    verdictKind = 'heard';
  } else if (olf.scentPct >= 50) {
    verdictTitle = 'Scented Downwind (Olfactory Alert)';
    verdictKind = 'scented';
  } else if (combinedPct >= 25) {
    verdictTitle = 'Marginal / Uncertain Signature';
    verdictKind = 'marginal';
  }

  let rollEvaluation = null;
  if (Number.isFinite(s.d100Roll)) {
    const r = s.d100Roll;
    const hitVis = r <= vis.spotPct;
    const hitAud = r <= aud.hearPct;
    const hitOlf = r <= olf.scentPct;
    const hitAny = r <= combinedPct;
    let outcome = 'Undetected — Stealth Holds';
    if (hitVis && hitAud) {
      outcome = 'SPOTTED & HEARD — Full Contact!';
    } else if (hitVis) {
      outcome = 'VISUALLY SPOTTED (Silent)';
    } else if (hitAud) {
      outcome = aud.bearingErrDeg
        ? `HEARD NOISE ONLY (±${aud.bearingErrDeg}° bearing — Visually Unseen)`
        : 'HEARD NOISE ONLY (Visually Unseen)';
    } else if (hitOlf) {
      outcome = `SCENTED DOWNWIND (Odor Detected — Visually Unseen)`;
    } else if (hitAny) {
      outcome = 'SUSPICIOUS CUE (Combined Threshold Triggered)';
    }
    rollEvaluation = {
      roll: r,
      hitVis,
      hitAud,
      hitOlf,
      hitAny,
      outcome
    };
  }

  return {
    state: s,
    visual: Object.assign(vis, { maxRangeM: maxVisRangeM }),
    acoustic: Object.assign(aud, { maxRangeM: maxAudioRangeM }),
    olfactory: olf,
    combinedPct,
    verdictTitle,
    verdictKind,
    rollEvaluation
  };
}
