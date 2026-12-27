/**
 * Tactical Vehicle Dynamics, Drivetrain, Gearbox, Slip-Circle Grip, Drift, Rollover & Crash Engine (zero DOM).
 * Uses tactsim-js world coordinates: +x = East, +y = North, headingDeg = clockwise azimuth (0° = North, 90° = East).
 * All internal physics run in SI metric units (m, s, kg, N, N·m, rad, W, m/s).
 */

const GRAVITY = 9.80665;
import { getGameSettings, scaleSkillValue } from './settings.js';
import { normalizeEnergyShield, stepEnergyShield } from './scifi.js';
import {
  computeEffectivePowertrainSpec,
  evaluateThermodynamicEngineAtRpm
} from './vehicle-powertrain.js';
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const TWO_PI = Math.PI * 2;

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function round1(v) {
  return Math.round((Number(v) || 0) * 10) / 10;
}

function round2(v) {
  return Math.round((Number(v) || 0) * 100) / 100;
}

export function normalizeAngleDeg(deg) {
  let d = Number(deg) || 0;
  d = ((d % 360) + 360) % 360;
  return d;
}

export function shortestAngleDiffDeg(fromDeg, toDeg) {
  return ((((toDeg - fromDeg) % 360) + 540) % 360) - 180;
}

export const SURFACE_TYPES = {
  dry_asphalt: { key: 'dry_asphalt', label: 'Dry Asphalt', muPeak: 1.02, muSlide: 0.84, crr: 0.012, bumpFactor: 0.05, trackBonus: 0.92 },
  wet_asphalt: { key: 'wet_asphalt', label: 'Wet Asphalt', muPeak: 0.72, muSlide: 0.54, crr: 0.015, bumpFactor: 0.06, trackBonus: 0.95 },
  gravel: { key: 'gravel', label: 'Loose Gravel', muPeak: 0.58, muSlide: 0.48, crr: 0.028, bumpFactor: 0.25, trackBonus: 1.25 },
  dirt_mud: { key: 'dirt_mud', label: 'Dirt / Mud', muPeak: 0.42, muSlide: 0.34, crr: 0.055, bumpFactor: 0.45, trackBonus: 1.65 },
  ice_snow: { key: 'ice_snow', label: 'Ice / Packed Snow', muPeak: 0.22, muSlide: 0.16, crr: 0.022, bumpFactor: 0.12, trackBonus: 1.35 },
  offroad_rough: { key: 'offroad_rough', label: 'Rough Off-Road', muPeak: 0.48, muSlide: 0.38, crr: 0.075, bumpFactor: 0.85, trackBonus: 1.58 }
};

export const DRIVER_DISTRACTION_PRESETS = {
  none: { key: 'none', label: 'None (Focused)', loadPct: 0, watchMult: 1.0, steerMult: 1.0, pedalMult: 1.0, oneHanded: false },
  passenger_talk: { key: 'passenger_talk', label: 'Passenger Talk / Radio (15%)', loadPct: 15, watchMult: 0.94, steerMult: 0.96, pedalMult: 0.97, oneHanded: false },
  phone_glance: { key: 'phone_glance', label: 'Glancing at Phone / GPS (35%)', loadPct: 35, watchMult: 0.65, steerMult: 0.88, pedalMult: 0.92, oneHanded: false },
  gear_shift: { key: 'gear_shift', label: 'Manual Gear Shift (32%)', loadPct: 32, watchMult: 0.92, steerMult: 0.62, pedalMult: 0.62, oneHanded: true },
  phone_texting: { key: 'phone_texting', label: 'Texting / Watching Phone (55%)', loadPct: 55, watchMult: 0.42, steerMult: 0.66, pedalMult: 0.82, oneHanded: true },
  shooting_driver: { key: 'shooting_driver', label: 'Driver Aiming / Shooting (62%)', loadPct: 62, watchMult: 0.50, steerMult: 0.56, pedalMult: 0.72, oneHanded: true },
  reloading_jam: { key: 'reloading_jam', label: 'Reloading / Clearing Weapon (78%)', loadPct: 78, watchMult: 0.34, steerMult: 0.38, pedalMult: 0.62, oneHanded: true },
  wrestling_crisis: { key: 'wrestling_crisis', label: 'Cockpit Struggle / Medical Crisis (85%)', loadPct: 85, watchMult: 0.28, steerMult: 0.34, pedalMult: 0.45, oneHanded: true },
  custom: { key: 'custom', label: 'Custom Distraction (%)', loadPct: 40, watchMult: 0.82, steerMult: 0.82, pedalMult: 0.85, oneHanded: false }
};

export const VEHICLE_MANEUVER_MODES = {
  manual: { key: 'manual', label: 'Manual Pedal / Wheel Control' },
  cruise: { key: 'cruise', label: 'Hold Target Speed' },
  pursuit: { key: 'pursuit', label: 'Pursue / Follow Waypoint' },
  ram: { key: 'ram', label: 'Full-Throttle Ram Intercept' },
  pit: { key: 'pit', label: 'PIT Maneuver (Rear Quarter Strike)' },
  brake_check: { key: 'brake_check', label: 'Hard Brake / Evade Stop' },
  apex_drift: { key: 'apex_drift', label: 'Aggressive Corner / Power Drift' },
  reverse_j: { key: 'reverse_j', label: 'Reverse / J-Turn Escape' }
};

export const VEHICLE_SILHOUETTE_TYPES = {
  sedan: 'Sedan (4-Door)',
  wagon: 'Station Wagon / Estate',
  coupe: 'Sports Coupe (2-Door)',
  pickup: 'Pickup Truck / Technical',
  suv: 'SUV / Armored 4x4',
  truck: 'Heavy Semi Cargo Truck',
  moto: 'Motorcycle',
  humvee: 'Light Tactical 4x4 (Humvee)',
  mrap: 'MRAP V-Hull Patrol',
  apc: '8x8 Wheeled APC',
  ifv: 'Tracked IFV',
  mbt: 'Main Battle Tank (MBT)'
};

export const VEHICLE_ARCHETYPES = {
  civ_sedan: {
    key: 'civ_sedan',
    label: 'Midsize Sedan (FWD 6-Spd)',
    category: 'civilian',
    svgClass: 'sedan',
    massKg: 1480,
    lengthM: 4.75,
    widthM: 1.84,
    heightM: 1.44,
    wheelbaseM: 2.75,
    trackWidthM: 1.58,
    cgHeightM: 0.54,
    dragCd: 0.29,
    frontalAreaM2: 2.28,
    wheelRadiusM: 0.32,
    groundClearanceM: 0.15,
    crumpleStiffnessKNm: 420,
    restraintLevel: 'airbag_belt',
    driveType: 'fwd',
    isTracked: false,
    wheelCount: 4,
    runFlatTires: false,
    hasAbs: true,
    hasEsc: true,
    maxSteerDeg: 34,
    maxBrakeDecelG: 0.96,
    engine: {
      label: '2.0L Turbo I4',
      fuelType: 'gasoline',
      peakTorqueNm: 320,
      peakTorqueRpm: 2600,
      peakPowerKw: 165,
      peakPowerRpm: 5600,
      idleRpm: 750,
      stallRpm: 560,
      redlineRpm: 6500,
      flywheelInertiaKgM2: 0.22
    },
    transmission: {
      type: 'auto',
      gearRatios: [3.75, 2.22, 1.48, 1.12, 0.88, 0.72],
      reverseRatio: 3.45,
      finalDrive: 3.65,
      efficiency: 0.88,
      shiftTimeSec: 0.28
    },
    armorSummary: { frontMm: 1.4, sideMm: 1.1, rearMm: 1.1, roofMm: 0.9, glassType: 'tempered', hasEra: false },
    seats: [
      { role: 'driver', label: 'Driver (FL)', exposed: false, hatchCanOpen: false },
      { role: 'passenger', label: 'Front Pass (FR)', exposed: false, hatchCanOpen: false },
      { role: 'passenger', label: 'Rear Left (RL)', exposed: false, hatchCanOpen: false },
      { role: 'passenger', label: 'Rear Right (RR)', exposed: false, hatchCanOpen: false }
    ],
    defaultMounts: []
  },
  civ_wagon: {
    key: 'civ_wagon',
    label: 'Station Wagon / Estate (AWD 6-Spd)',
    category: 'civilian',
    svgClass: 'wagon',
    massKg: 1660,
    lengthM: 4.82,
    widthM: 1.85,
    heightM: 1.49,
    wheelbaseM: 2.79,
    trackWidthM: 1.59,
    cgHeightM: 0.56,
    dragCd: 0.31,
    frontalAreaM2: 2.36,
    wheelRadiusM: 0.33,
    groundClearanceM: 0.16,
    crumpleStiffnessKNm: 440,
    restraintLevel: 'airbag_belt',
    driveType: 'awd',
    isTracked: false,
    wheelCount: 4,
    runFlatTires: false,
    hasAbs: true,
    hasEsc: true,
    maxSteerDeg: 35,
    maxBrakeDecelG: 0.94,
    engine: {
      label: '2.5L Turbo Boxer / I5',
      fuelType: 'gasoline',
      peakTorqueNm: 380,
      peakTorqueRpm: 2800,
      peakPowerKw: 210,
      peakPowerRpm: 5800,
      idleRpm: 740,
      stallRpm: 540,
      redlineRpm: 6700,
      flywheelInertiaKgM2: 0.24
    },
    transmission: {
      type: 'auto',
      gearRatios: [3.82, 2.28, 1.52, 1.14, 0.89, 0.72],
      reverseRatio: 3.45,
      finalDrive: 3.70,
      efficiency: 0.87,
      shiftTimeSec: 0.28
    },
    armorSummary: { frontMm: 1.4, sideMm: 1.1, rearMm: 1.1, roofMm: 0.9, glassType: 'tempered', hasEra: false },
    seats: [
      { role: 'driver', label: 'Driver (FL)', exposed: false, hatchCanOpen: false },
      { role: 'passenger', label: 'Front Pass (FR)', exposed: false, hatchCanOpen: false },
      { role: 'passenger', label: 'Rear Left (RL)', exposed: false, hatchCanOpen: false },
      { role: 'passenger', label: 'Rear Right (RR)', exposed: false, hatchCanOpen: false }
    ],
    defaultMounts: []
  },
  civ_sports_coupe: {
    key: 'civ_sports_coupe',
    label: 'Sports Coupe (RWD Manual 6-Spd)',
    category: 'civilian',
    svgClass: 'coupe',
    massKg: 1390,
    lengthM: 4.52,
    widthM: 1.88,
    heightM: 1.31,
    wheelbaseM: 2.66,
    trackWidthM: 1.62,
    cgHeightM: 0.46,
    dragCd: 0.31,
    frontalAreaM2: 2.12,
    wheelRadiusM: 0.33,
    groundClearanceM: 0.12,
    crumpleStiffnessKNm: 470,
    restraintLevel: 'airbag_belt',
    driveType: 'rwd',
    isTracked: false,
    wheelCount: 4,
    runFlatTires: false,
    hasAbs: true,
    hasEsc: false, // Allows drift & power oversteer easily
    maxSteerDeg: 38,
    maxBrakeDecelG: 1.12,
    engine: {
      label: '3.0L Twin-Turbo I6',
      fuelType: 'gasoline',
      peakTorqueNm: 500,
      peakTorqueRpm: 3200,
      peakPowerKw: 310,
      peakPowerRpm: 6200,
      idleRpm: 820,
      stallRpm: 620,
      redlineRpm: 7200,
      flywheelInertiaKgM2: 0.18
    },
    transmission: {
      type: 'manual',
      gearRatios: [3.95, 2.38, 1.56, 1.18, 1.00, 0.80],
      reverseRatio: 3.60,
      finalDrive: 3.46,
      efficiency: 0.92,
      shiftTimeSec: 0.32
    },
    armorSummary: { frontMm: 1.4, sideMm: 1.1, rearMm: 1.0, roofMm: 0.9, glassType: 'tempered', hasEra: false },
    seats: [
      { role: 'driver', label: 'Driver (FL)', exposed: false, hatchCanOpen: false },
      { role: 'passenger', label: 'Co-Driver (FR)', exposed: false, hatchCanOpen: false }
    ],
    defaultMounts: []
  },
  civ_pickup_4x4: {
    key: 'civ_pickup_4x4',
    label: '4x4 Utility Pickup / Technical',
    category: 'civilian',
    svgClass: 'pickup',
    massKg: 2350,
    lengthM: 5.45,
    widthM: 1.98,
    heightM: 1.88,
    wheelbaseM: 3.35,
    trackWidthM: 1.72,
    cgHeightM: 0.78,
    dragCd: 0.44,
    frontalAreaM2: 3.15,
    wheelRadiusM: 0.40,
    groundClearanceM: 0.25,
    crumpleStiffnessKNm: 620,
    restraintLevel: 'airbag_belt',
    driveType: '4wd',
    isTracked: false,
    wheelCount: 4,
    runFlatTires: false,
    hasAbs: true,
    hasEsc: false,
    maxSteerDeg: 33,
    maxBrakeDecelG: 0.84,
    engine: {
      label: '3.0L Turbodiesel / 5.0L V8',
      fuelType: 'diesel',
      peakTorqueNm: 540,
      peakTorqueRpm: 2200,
      peakPowerKw: 225,
      peakPowerRpm: 4200,
      idleRpm: 700,
      stallRpm: 500,
      redlineRpm: 4800,
      flywheelInertiaKgM2: 0.34
    },
    transmission: {
      type: 'manual',
      gearRatios: [4.25, 2.52, 1.58, 1.14, 0.88, 0.72],
      reverseRatio: 3.90,
      finalDrive: 3.90,
      efficiency: 0.89,
      shiftTimeSec: 0.38
    },
    armorSummary: { frontMm: 2.0, sideMm: 1.4, rearMm: 1.4, roofMm: 1.1, glassType: 'tempered', hasEra: false },
    seats: [
      { role: 'driver', label: 'Driver (FL)', exposed: false, hatchCanOpen: false },
      { role: 'passenger', label: 'Cab Passenger (FR)', exposed: false, hatchCanOpen: false },
      { role: 'gunner', label: 'Bed Pintle Gunner', exposed: true, hatchCanOpen: false },
      { role: 'passenger', label: 'Bed Rear Crew', exposed: true, hatchCanOpen: false }
    ],
    defaultMounts: [
      { slot: 'bed_pintle', label: 'Rear Bed Pintle (.50 BMG / Dishka)', weaponId: 'vw_m2hb_50', stabilizer: 'none', traverseRateDegS: 55, poweredTraverse: false, autoloader: false, baseReloadSec: 8.5, gunAzimuthDeg: 180 }
    ]
  },
  civ_suv_armored: {
    key: 'civ_suv_armored',
    label: 'Executive Armored SUV (VPAM B6)',
    category: 'civilian',
    svgClass: 'suv',
    massKg: 3580,
    lengthM: 5.20,
    widthM: 2.05,
    heightM: 1.92,
    wheelbaseM: 3.08,
    trackWidthM: 1.74,
    cgHeightM: 0.76,
    dragCd: 0.38,
    frontalAreaM2: 3.25,
    wheelRadiusM: 0.39,
    groundClearanceM: 0.22,
    crumpleStiffnessKNm: 780,
    restraintLevel: 'airbag_belt',
    driveType: 'awd',
    isTracked: false,
    wheelCount: 4,
    runFlatTires: true,
    hasAbs: true,
    hasEsc: true,
    maxSteerDeg: 32,
    maxBrakeDecelG: 0.86,
    engine: {
      label: '6.2L Supercharged V8',
      fuelType: 'gasoline',
      peakTorqueNm: 820,
      peakTorqueRpm: 3600,
      peakPowerKw: 430,
      peakPowerRpm: 5900,
      idleRpm: 720,
      stallRpm: 540,
      redlineRpm: 6400,
      flywheelInertiaKgM2: 0.32
    },
    transmission: {
      type: 'auto',
      gearRatios: [4.55, 2.85, 1.92, 1.44, 1.15, 0.95, 0.78, 0.65],
      reverseRatio: 3.80,
      finalDrive: 3.42,
      efficiency: 0.87,
      shiftTimeSec: 0.26
    },
    armorSummary: { frontMm: 7.5, sideMm: 6.5, rearMm: 6.5, roofMm: 4.5, glassType: 'ballistic_35mm', hasEra: false },
    seats: [
      { role: 'driver', label: 'Driver (FL)', exposed: false, hatchCanOpen: false },
      { role: 'commander', label: 'Detail Lead (FR)', exposed: false, hatchCanOpen: false },
      { role: 'passenger', label: 'VIP Rear Left', exposed: false, hatchCanOpen: false },
      { role: 'passenger', label: 'VIP Rear Right', exposed: false, hatchCanOpen: false }
    ],
    defaultMounts: []
  },
  civ_semi_truck: {
    key: 'civ_semi_truck',
    label: 'Heavy Tractor-Cab Cargo Truck (6x4)',
    category: 'civilian',
    svgClass: 'truck',
    massKg: 9200,
    lengthM: 7.40,
    widthM: 2.52,
    heightM: 3.45,
    wheelbaseM: 4.95,
    trackWidthM: 2.08,
    cgHeightM: 1.38,
    dragCd: 0.68,
    frontalAreaM2: 7.20,
    wheelRadiusM: 0.52,
    groundClearanceM: 0.30,
    crumpleStiffnessKNm: 1250,
    restraintLevel: 'belt',
    driveType: 'rwd',
    isTracked: false,
    wheelCount: 6,
    runFlatTires: false,
    hasAbs: true,
    hasEsc: false,
    maxSteerDeg: 38,
    maxBrakeDecelG: 0.58,
    engine: {
      label: '12.8L Heavy Turbodiesel I6',
      fuelType: 'diesel',
      peakTorqueNm: 2250,
      peakTorqueRpm: 1200,
      peakPowerKw: 355,
      peakPowerRpm: 1800,
      idleRpm: 580,
      stallRpm: 440,
      redlineRpm: 2250,
      flywheelInertiaKgM2: 1.35
    },
    transmission: {
      type: 'manual',
      gearRatios: [9.50, 6.80, 4.90, 3.55, 2.58, 1.88, 1.38, 1.00, 0.78],
      reverseRatio: 8.80,
      finalDrive: 3.58,
      efficiency: 0.89,
      shiftTimeSec: 0.65
    },
    armorSummary: { frontMm: 2.5, sideMm: 1.6, rearMm: 1.8, roofMm: 1.4, glassType: 'laminated', hasEra: false },
    seats: [
      { role: 'driver', label: 'Driver (FL)', exposed: false, hatchCanOpen: false },
      { role: 'passenger', label: 'Sleeper / Shotgun (FR)', exposed: false, hatchCanOpen: false }
    ],
    defaultMounts: []
  },
  civ_moto_sport: {
    key: 'civ_moto_sport',
    label: 'Pursuit / Dual-Sport Motorcycle',
    category: 'civilian',
    svgClass: 'moto',
    massKg: 215,
    lengthM: 2.12,
    widthM: 0.78,
    heightM: 1.15,
    wheelbaseM: 1.44,
    trackWidthM: 0.42, // Effective roll width under rider lean
    cgHeightM: 0.58,
    dragCd: 0.62,
    frontalAreaM2: 0.74,
    wheelRadiusM: 0.31,
    groundClearanceM: 0.16,
    crumpleStiffnessKNm: 180,
    restraintLevel: 'none',
    driveType: 'moto',
    isTracked: false,
    wheelCount: 2,
    runFlatTires: false,
    hasAbs: true,
    hasEsc: false,
    maxSteerDeg: 32,
    maxBrakeDecelG: 0.98,
    engine: {
      label: '998cc Inline-4',
      fuelType: 'gasoline',
      peakTorqueNm: 112,
      peakTorqueRpm: 9500,
      peakPowerKw: 128,
      peakPowerRpm: 12200,
      idleRpm: 1250,
      stallRpm: 920,
      redlineRpm: 14000,
      flywheelInertiaKgM2: 0.045
    },
    transmission: {
      type: 'manual',
      gearRatios: [2.65, 2.05, 1.68, 1.42, 1.24, 1.12],
      reverseRatio: 0.0,
      finalDrive: 4.55,
      efficiency: 0.94,
      shiftTimeSec: 0.18
    },
    armorSummary: { frontMm: 1.0, sideMm: 0.8, rearMm: 0.8, roofMm: 0.0, glassType: 'none', hasEra: false },
    seats: [
      { role: 'driver', label: 'Rider', exposed: true, hatchCanOpen: false },
      { role: 'passenger', label: 'Pillion Passenger', exposed: true, hatchCanOpen: false }
    ],
    defaultMounts: []
  },
  mil_humvee_uparmored: {
    key: 'mil_humvee_uparmored',
    label: 'M1151 Up-Armored Light Tactical 4x4',
    category: 'military',
    svgClass: 'humvee',
    massKg: 5490,
    lengthM: 4.93,
    widthM: 2.31,
    heightM: 1.98,
    wheelbaseM: 3.30,
    trackWidthM: 1.82,
    cgHeightM: 0.78,
    dragCd: 0.65,
    frontalAreaM2: 3.95,
    wheelRadiusM: 0.47,
    groundClearanceM: 0.41,
    crumpleStiffnessKNm: 1450,
    restraintLevel: 'harness_4pt',
    driveType: '4wd',
    isTracked: false,
    wheelCount: 4,
    runFlatTires: true,
    hasAbs: false,
    hasEsc: false,
    maxSteerDeg: 32,
    maxBrakeDecelG: 0.68,
    engine: {
      label: '6.5L GEP Turbodiesel V8',
      fuelType: 'diesel',
      peakTorqueNm: 596,
      peakTorqueRpm: 1700,
      peakPowerKw: 153,
      peakPowerRpm: 3400,
      idleRpm: 680,
      stallRpm: 480,
      redlineRpm: 3800,
      flywheelInertiaKgM2: 0.45
    },
    transmission: {
      type: 'auto',
      gearRatios: [2.48, 1.48, 1.00, 0.75],
      reverseRatio: 2.08,
      finalDrive: 5.90, // 3.08 diff * 1.92 portal hubs
      efficiency: 0.84,
      shiftTimeSec: 0.42
    },
    armorSummary: { frontMm: 14.0, sideMm: 12.5, rearMm: 10.0, roofMm: 8.0, glassType: 'ballistic_45mm', hasEra: false },
    seats: [
      { role: 'driver', label: 'Driver (FL)', exposed: false, hatchCanOpen: false },
      { role: 'commander', label: 'Vehicle Cmdr (FR)', exposed: false, hatchCanOpen: false },
      { role: 'gunner', label: 'Turret Ring Gunner', exposed: false, hatchCanOpen: true },
      { role: 'passenger', label: 'Rear Left Seat', exposed: false, hatchCanOpen: false }
    ],
    defaultMounts: [
      { slot: 'turret_ring', label: 'Roof Shielded Turret (.50 M2HB)', weaponId: 'vw_m2hb_50', stabilizer: 'none', traverseRateDegS: 48, poweredTraverse: false, autoloader: false, baseReloadSec: 9.0, gunAzimuthDeg: 0 }
    ]
  },
  mil_mrap: {
    key: 'mil_mrap',
    label: 'MRAP V-Hull 4x4 (Armored Patrol)',
    category: 'military',
    svgClass: 'mrap',
    massKg: 14600,
    lengthM: 6.45,
    widthM: 2.55,
    heightM: 2.85,
    wheelbaseM: 3.90,
    trackWidthM: 2.10,
    cgHeightM: 1.24, // High CG -> rollover risk on violent swerves!
    dragCd: 0.74,
    frontalAreaM2: 5.90,
    wheelRadiusM: 0.58,
    groundClearanceM: 0.46,
    crumpleStiffnessKNm: 2600,
    restraintLevel: 'harness_4pt',
    driveType: '4wd',
    isTracked: false,
    wheelCount: 4,
    runFlatTires: true,
    hasAbs: true,
    hasEsc: false,
    maxSteerDeg: 30,
    maxBrakeDecelG: 0.62,
    engine: {
      label: '7.2L Caterpillar C7 Turbodiesel',
      fuelType: 'diesel',
      peakTorqueNm: 1166,
      peakTorqueRpm: 1450,
      peakPowerKw: 275,
      peakPowerRpm: 2400,
      idleRpm: 650,
      stallRpm: 450,
      redlineRpm: 2650,
      flywheelInertiaKgM2: 0.95
    },
    transmission: {
      type: 'auto',
      gearRatios: [3.49, 1.86, 1.41, 1.00, 0.75, 0.65],
      reverseRatio: 5.03,
      finalDrive: 5.29,
      efficiency: 0.85,
      shiftTimeSec: 0.45
    },
    armorSummary: { frontMm: 28.0, sideMm: 22.0, rearMm: 18.0, roofMm: 16.0, glassType: 'ballistic_65mm', hasEra: false },
    seats: [
      { role: 'driver', label: 'Driver', exposed: false, hatchCanOpen: true },
      { role: 'commander', label: 'Commander', exposed: false, hatchCanOpen: true },
      { role: 'gunner', label: 'RWS / Turret Gunner', exposed: false, hatchCanOpen: true },
      { role: 'passenger', label: 'Dismount Squad #1', exposed: false, hatchCanOpen: false },
      { role: 'passenger', label: 'Dismount Squad #2', exposed: false, hatchCanOpen: false }
    ],
    defaultMounts: [
      { slot: 'rws_roof', label: 'CROWS RWS (.50 M2HB / Mk19)', weaponId: 'vw_mk19_40', stabilizer: '2axis', traverseRateDegS: 65, poweredTraverse: true, autoloader: false, baseReloadSec: 11.0, gunAzimuthDeg: 0 }
    ]
  },
  mil_apc_wheeled: {
    key: 'mil_apc_wheeled',
    label: '8x8 Wheeled APC (Heavy RWS)',
    category: 'military',
    svgClass: 'apc',
    massKg: 18800,
    lengthM: 7.35,
    widthM: 2.74,
    heightM: 2.65,
    wheelbaseM: 4.30,
    trackWidthM: 2.28,
    cgHeightM: 1.05,
    dragCd: 0.72,
    frontalAreaM2: 5.60,
    wheelRadiusM: 0.56,
    groundClearanceM: 0.43,
    crumpleStiffnessKNm: 3400,
    restraintLevel: 'harness_4pt',
    driveType: 'awd',
    isTracked: false,
    wheelCount: 8,
    runFlatTires: true,
    hasAbs: true,
    hasEsc: false,
    maxSteerDeg: 32,
    maxBrakeDecelG: 0.65,
    engine: {
      label: '9.0L Inline-6 Military Diesel',
      fuelType: 'diesel',
      peakTorqueNm: 1450,
      peakTorqueRpm: 1400,
      peakPowerKw: 336,
      peakPowerRpm: 2200,
      idleRpm: 650,
      stallRpm: 450,
      redlineRpm: 2500,
      flywheelInertiaKgM2: 1.05
    },
    transmission: {
      type: 'auto',
      gearRatios: [3.85, 2.25, 1.52, 1.12, 0.85, 0.68],
      reverseRatio: 4.50,
      finalDrive: 5.85,
      efficiency: 0.85,
      shiftTimeSec: 0.35
    },
    armorSummary: { frontMm: 42.0, sideMm: 24.0, rearMm: 18.0, roofMm: 14.0, glassType: 'periscope_armored', hasEra: false },
    seats: [
      { role: 'driver', label: 'Driver', exposed: false, hatchCanOpen: true },
      { role: 'commander', label: 'Vehicle Commander', exposed: false, hatchCanOpen: true },
      { role: 'gunner', label: 'Gunner (RWS)', exposed: false, hatchCanOpen: false },
      { role: 'passenger', label: 'Troop Bay #1', exposed: false, hatchCanOpen: false },
      { role: 'passenger', label: 'Troop Bay #2', exposed: false, hatchCanOpen: false }
    ],
    defaultMounts: [
      { slot: 'main_rws', label: '14.5mm KPVT / 30mm RWS', weaponId: 'vw_kpvt_145', stabilizer: '2axis', traverseRateDegS: 55, poweredTraverse: true, autoloader: false, baseReloadSec: 12.0, gunAzimuthDeg: 0 }
    ]
  },
  mil_ifv_tracked: {
    key: 'mil_ifv_tracked',
    label: 'Tracked IFV (25mm/30mm Autocannon + ATGM)',
    category: 'military',
    svgClass: 'ifv',
    massKg: 27600,
    lengthM: 6.55,
    widthM: 3.28,
    heightM: 2.98,
    wheelbaseM: 3.92,
    trackWidthM: 2.74,
    cgHeightM: 1.08,
    dragCd: 0.88,
    frontalAreaM2: 7.40,
    wheelRadiusM: 0.34, // Drive sprocket pitch radius
    groundClearanceM: 0.43,
    crumpleStiffnessKNm: 5800,
    restraintLevel: 'harness_4pt',
    driveType: 'tracked',
    isTracked: true,
    wheelCount: 2, // Left/Right track assemblies
    runFlatTires: true,
    hasAbs: false,
    hasEsc: false,
    maxSteerDeg: 40, // Differential skid steering yaw authority
    maxBrakeDecelG: 0.78,
    engine: {
      label: 'Cummins VTA-903T Diesel V8',
      fuelType: 'diesel',
      peakTorqueNm: 1850,
      peakTorqueRpm: 1650,
      peakPowerKw: 447,
      peakPowerRpm: 2600,
      idleRpm: 700,
      stallRpm: 480,
      redlineRpm: 2800,
      flywheelInertiaKgM2: 1.40
    },
    transmission: {
      type: 'hydrostatic',
      gearRatios: [4.20, 2.55, 1.56, 1.05],
      reverseRatio: 3.60,
      finalDrive: 6.10,
      efficiency: 0.80,
      shiftTimeSec: 0.25
    },
    armorSummary: { frontMm: 115.0, sideMm: 48.0, rearMm: 28.0, roofMm: 22.0, glassType: 'periscope_armored', hasEra: true },
    seats: [
      { role: 'driver', label: 'Driver (Hull Left)', exposed: false, hatchCanOpen: true },
      { role: 'commander', label: 'Commander (Turret Right)', exposed: false, hatchCanOpen: true },
      { role: 'gunner', label: 'Gunner (Turret Left)', exposed: false, hatchCanOpen: false },
      { role: 'passenger', label: 'Infantry Dismount #1', exposed: false, hatchCanOpen: false },
      { role: 'passenger', label: 'Infantry Dismount #2', exposed: false, hatchCanOpen: false }
    ],
    defaultMounts: [
      { slot: 'main_gun', label: '25mm M242 Bushmaster (Stabilized)', weaponId: 'vw_bushmaster_25', stabilizer: '2axis', traverseRateDegS: 60, poweredTraverse: true, autoloader: true, baseReloadSec: 0.30, gunAzimuthDeg: 0 },
      { slot: 'coax_mg', label: '7.62mm Coaxial MG', weaponId: 'vw_coax_762', stabilizer: '2axis', traverseRateDegS: 60, poweredTraverse: true, autoloader: true, baseReloadSec: 0.10, gunAzimuthDeg: 0 },
      { slot: 'atgm_pod', label: 'Dual TOW-2A ATGM Launcher', weaponId: 'vw_tow2a_atgm', stabilizer: '2axis', traverseRateDegS: 60, poweredTraverse: true, autoloader: false, baseReloadSec: 18.0, gunAzimuthDeg: 0 }
    ]
  },
  mil_mbt: {
    key: 'mil_mbt',
    label: 'Main Battle Tank (120mm Smoothbore + Composite/ERA)',
    category: 'military',
    svgClass: 'mbt',
    massKg: 62500,
    lengthM: 7.93, // Hull length
    widthM: 3.66,
    heightM: 2.44,
    wheelbaseM: 4.58,
    trackWidthM: 2.86,
    cgHeightM: 1.02,
    dragCd: 0.92,
    frontalAreaM2: 7.80,
    wheelRadiusM: 0.36,
    groundClearanceM: 0.45,
    crumpleStiffnessKNm: 12000,
    restraintLevel: 'harness_4pt',
    driveType: 'tracked',
    isTracked: true,
    wheelCount: 2,
    runFlatTires: true,
    hasAbs: false,
    hasEsc: false,
    maxSteerDeg: 38,
    maxBrakeDecelG: 0.72,
    engine: {
      label: 'AGT1500 Gas Turbine / 1500 HP Diesel',
      fuelType: 'diesel',
      peakTorqueNm: 3950,
      peakTorqueRpm: 1600,
      peakPowerKw: 1119,
      peakPowerRpm: 3000,
      idleRpm: 800,
      stallRpm: 500,
      redlineRpm: 3400,
      flywheelInertiaKgM2: 2.40
    },
    transmission: {
      type: 'hydrostatic',
      gearRatios: [4.60, 2.75, 1.68, 1.10],
      reverseRatio: 2.95,
      finalDrive: 6.45,
      efficiency: 0.78,
      shiftTimeSec: 0.25
    },
    armorSummary: { frontMm: 620.0, sideMm: 145.0, rearMm: 52.0, roofMm: 45.0, glassType: 'periscope_armored', hasEra: true },
    seats: [
      { role: 'driver', label: 'Driver (Center Hull)', exposed: false, hatchCanOpen: true },
      { role: 'commander', label: 'Commander (Cupola / CITV)', exposed: false, hatchCanOpen: true },
      { role: 'gunner', label: 'Gunner (GPS / FCS)', exposed: false, hatchCanOpen: false },
      { role: 'loader', label: 'Loader (Turret Left)', exposed: false, hatchCanOpen: true }
    ],
    defaultMounts: [
      { slot: 'main_gun', label: '120mm L/44 M256 Smoothbore', weaponId: 'vw_tank_120', stabilizer: '2axis', traverseRateDegS: 42, poweredTraverse: true, autoloader: false, baseReloadSec: 6.2, gunAzimuthDeg: 0 },
      { slot: 'coax_mg', label: '7.62mm M240 Coaxial MG', weaponId: 'vw_coax_762', stabilizer: '2axis', traverseRateDegS: 42, poweredTraverse: true, autoloader: true, baseReloadSec: 0.10, gunAzimuthDeg: 0 },
      { slot: 'cupola_mg', label: 'Commander .50 M2HB CWS', weaponId: 'vw_m2hb_50', stabilizer: 'none', traverseRateDegS: 60, poweredTraverse: true, autoloader: false, baseReloadSec: 8.5, gunAzimuthDeg: 0 }
    ]
  },
  scifi_hover_tank: {
    key: 'scifi_hover_tank',
    label: 'Grav-Hover Skimmer Tank (Sci-Fi)',
    category: 'military',
    scifiOnly: true,
    propulsionType: 'hover',
    svgClass: 'mbt',
    massKg: 38000,
    lengthM: 8.4,
    widthM: 3.8,
    heightM: 2.1,
    wheelbaseM: 5.0,
    trackWidthM: 3.1,
    cgHeightM: 0.72,
    dragCd: 0.42,
    frontalAreaM2: 5.4,
    wheelRadiusM: 0.45,
    groundClearanceM: 0.95,
    crumpleStiffnessKNm: 9800,
    restraintLevel: 'harness_4pt',
    driveType: 'hover',
    isTracked: false,
    isHover: true,
    wheelCount: 0,
    runFlatTires: true,
    hasAbs: true,
    hasEsc: true,
    maxSteerDeg: 44,
    maxBrakeDecelG: 1.35,
    energyShieldPreset: 'veh_deflector',
    engine: {
      label: 'Fusion Grav-Turbine Drive',
      fuelType: 'electric',
      peakTorqueNm: 5400,
      peakTorqueRpm: 2200,
      peakPowerKw: 1850,
      peakPowerRpm: 4500,
      idleRpm: 1000,
      stallRpm: 200,
      redlineRpm: 6000,
      flywheelInertiaKgM2: 0.9
    },
    transmission: {
      type: 'hydrostatic',
      gearRatios: [3.2, 2.0, 1.35, 0.92],
      reverseRatio: 2.2,
      finalDrive: 4.1,
      efficiency: 0.92,
      shiftTimeSec: 0.14
    },
    armorSummary: { frontMm: 480.0, sideMm: 140.0, rearMm: 65.0, roofMm: 50.0, glassType: 'periscope_armored', hasEra: true },
    seats: [
      { role: 'driver', label: 'Pilot / Helm', exposed: false, hatchCanOpen: true },
      { role: 'commander', label: 'Commander / Sensor Tech', exposed: false, hatchCanOpen: true },
      { role: 'gunner', label: 'Weapons Officer', exposed: false, hatchCanOpen: false }
    ],
    defaultMounts: [
      { slot: 'main_gun', label: '120mm Railgun / Heavy Cannon', weaponId: 'vw_tank_120', stabilizer: '2axis', traverseRateDegS: 55, poweredTraverse: true, autoloader: true, baseReloadSec: 4.2, gunAzimuthDeg: 0 },
      { slot: 'coax_mg', label: 'Point-Defense Pulse MG', weaponId: 'vw_coax_762', stabilizer: '2axis', traverseRateDegS: 55, poweredTraverse: true, autoloader: true, baseReloadSec: 0.08, gunAzimuthDeg: 0 }
    ]
  },
  scifi_walker_mech: {
    key: 'scifi_walker_mech',
    label: 'Bipedal Assault Walker-Mech (Sci-Fi)',
    category: 'military',
    scifiOnly: true,
    propulsionType: 'walker',
    svgClass: 'ifv',
    massKg: 24500,
    lengthM: 4.2,
    widthM: 3.4,
    heightM: 4.6,
    wheelbaseM: 2.8,
    trackWidthM: 2.6,
    cgHeightM: 1.85,
    dragCd: 0.95,
    frontalAreaM2: 9.2,
    wheelRadiusM: 0.55,
    groundClearanceM: 1.45,
    crumpleStiffnessKNm: 8200,
    restraintLevel: 'harness_4pt',
    driveType: 'walker',
    isTracked: true,
    isWalker: true,
    wheelCount: 2,
    runFlatTires: true,
    hasAbs: true,
    hasEsc: true,
    maxSteerDeg: 45,
    maxBrakeDecelG: 1.15,
    energyShieldPreset: 'veh_deflector',
    engine: {
      label: 'Compact Fission Myomer Actuators',
      fuelType: 'electric',
      peakTorqueNm: 4200,
      peakTorqueRpm: 1600,
      peakPowerKw: 980,
      peakPowerRpm: 3600,
      idleRpm: 600,
      stallRpm: 150,
      redlineRpm: 4500,
      flywheelInertiaKgM2: 1.1
    },
    transmission: {
      type: 'hydrostatic',
      gearRatios: [4.2, 2.4, 1.5, 1.05],
      reverseRatio: 3.0,
      finalDrive: 5.2,
      efficiency: 0.88,
      shiftTimeSec: 0.18
    },
    armorSummary: { frontMm: 260.0, sideMm: 110.0, rearMm: 55.0, roofMm: 45.0, glassType: 'periscope_armored', hasEra: false },
    seats: [
      { role: 'driver', label: 'Mech Pilot (Torso Pod)', exposed: false, hatchCanOpen: true },
      { role: 'gunner', label: 'Weapons Specialist', exposed: false, hatchCanOpen: false }
    ],
    defaultMounts: [
      { slot: 'main_gun', label: '30mm Rotary Autocannon Arm', weaponId: 'vw_bushmaster_30', stabilizer: '2axis', traverseRateDegS: 68, poweredTraverse: true, autoloader: true, baseReloadSec: 0.25, gunAzimuthDeg: 0 },
      { slot: 'coax_mg', label: 'Torso Coax MG', weaponId: 'vw_coax_762', stabilizer: '2axis', traverseRateDegS: 68, poweredTraverse: true, autoloader: true, baseReloadSec: 0.1, gunAzimuthDeg: 0 }
    ]
  }
};

export function createDefaultVehicleModules(arch) {
  const mods = {
    engine: 100,
    radiator: 100,
    fuel_tank: 100,
    transmission: 100,
    steering: 100,
    optics_fcs: 100,
    turret_ring: 100,
    ammo_rack: 100,
    engineTempC: 90,
    brakeTempC: 35,
    clutchTempC: 45,
    heatSoakPct: 0,
    fuelLitres: arch.category === 'military' ? 680 : 62,
    fuelLeaking: false,
    onFire: false
  };
  if (arch.isTracked) {
    mods.wheels = [
      { key: 'left_track', label: 'Left Track', hpPct: 100, blown: false },
      { key: 'right_track', label: 'Right Track', hpPct: 100, blown: false }
    ];
  } else if (arch.wheelCount === 2) {
    mods.wheels = [
      { key: 'front', label: 'Front Tire', hpPct: 100, blown: false },
      { key: 'rear', label: 'Rear Tire', hpPct: 100, blown: false }
    ];
  } else {
    mods.wheels = [
      { key: 'fl', label: 'Front-Left Tire', hpPct: 100, blown: false },
      { key: 'fr', label: 'Front-Right Tire', hpPct: 100, blown: false },
      { key: 'rl', label: 'Rear-Left Tire', hpPct: 100, blown: false },
      { key: 'rr', label: 'Rear-Right Tire', hpPct: 100, blown: false }
    ];
  }
  return mods;
}

let customVehicleArchetypesMap = {};

/**
 * Normalize a custom Vehicle Archetype definition to match `VEHICLE_ARCHETYPES` schema.
 */
export function normalizeVehicleArchetypeDef(raw, idx = 0) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const baseKey = VEHICLE_ARCHETYPES[src.baseArchetype] ? src.baseArchetype : (VEHICLE_ARCHETYPES[src.key] ? src.key : 'civ_sedan');
  const base = VEHICLE_ARCHETYPES[baseKey] || VEHICLE_ARCHETYPES.civ_sedan;
  const rawId = String(src.id || src.key || `varch_custom_${idx + 1}`).toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  const label = String(src.name || src.label || `Custom Vehicle ${idx + 1}`).trim() || `Custom Vehicle ${idx + 1}`;
  const silBase = VEHICLE_SILHOUETTE_TYPES[src.silhouetteBase] ? src.silhouetteBase : (VEHICLE_SILHOUETTE_TYPES[src.svgClass] ? src.svgClass : base.svgClass);
  const svgClass = String(src.svgClass || rawId).toLowerCase().replace(/[^a-z0-9_-]/g, '_') || silBase;

  const validRatios = Array.isArray(src.transmission?.gearRatios) && src.transmission.gearRatios.length > 0
    ? src.transmission.gearRatios.map((r) => clamp(Number(r) || 1.5, 0.4, 18.0))
    : base.transmission.gearRatios.slice();
  const driveType = ['fwd', 'rwd', 'awd', '4wd', 'tracked', 'moto'].includes(src.driveType) ? src.driveType : base.driveType;
  const isTracked = src.isTracked !== undefined ? Boolean(src.isTracked) : (driveType === 'tracked');
  const defaultSeats = Array.isArray(src.seats) && src.seats.length > 0
    ? src.seats.map((s) => ({
        role: ['driver', 'gunner', 'commander', 'loader', 'passenger'].includes(s?.role) ? s.role : 'passenger',
        label: String(s?.label || s?.role || 'Crew').trim(),
        exposed: Boolean(s?.exposed),
        hatchCanOpen: Boolean(s?.hatchCanOpen)
      }))
    : structuredClone(base.seats || [{ role: 'driver', label: 'Driver', exposed: false, hatchCanOpen: false }]);

  const defaultMounts = Array.isArray(src.defaultMounts)
    ? src.defaultMounts.map((m) => ({
        slot: String(m?.slot || 'main_gun'),
        label: String(m?.label || 'Mount'),
        weaponId: String(m?.weaponId || 'vw_m2hb_50'),
        ammoKey: m?.ammoKey || null,
        stabilizer: ['none', '1axis', '2axis'].includes(m?.stabilizer) ? m.stabilizer : 'none',
        traverseRateDegS: clamp(Number(m?.traverseRateDegS) || 40, 2, 180),
        poweredTraverse: Boolean(m?.poweredTraverse),
        autoloader: Boolean(m?.autoloader),
        baseReloadSec: clamp(Number(m?.baseReloadSec) || 6, 0.5, 30),
        roundsReady: Math.max(1, Math.round(Number(m?.roundsReady) || 40))
      }))
    : structuredClone(base.defaultMounts || []);

  return {
    id: rawId,
    key: rawId,
    name: label,
    label,
    isCustom: true,
    category: src.category === 'military' ? 'military' : 'civilian',
    svgClass,
    silhouetteBase: silBase,
    massKg: clamp(Number(src.massKg) || base.massKg, 80, 120000),
    lengthM: clamp(Number(src.lengthM) || base.lengthM, 1.5, 22),
    widthM: clamp(Number(src.widthM) || base.widthM, 0.5, 5.5),
    heightM: clamp(Number(src.heightM) || base.heightM, 0.8, 5.5),
    wheelbaseM: clamp(Number(src.wheelbaseM) || base.wheelbaseM, 1.0, 14),
    trackWidthM: clamp(Number(src.trackWidthM) || base.trackWidthM, 0.35, 4.5),
    cgHeightM: clamp(Number(src.cgHeightM) || base.cgHeightM, 0.25, 2.8),
    dragCd: clamp(Number(src.dragCd) || base.dragCd, 0.16, 1.4),
    frontalAreaM2: clamp(Number(src.frontalAreaM2) || base.frontalAreaM2, 0.4, 15),
    wheelRadiusM: clamp(Number(src.wheelRadiusM) || base.wheelRadiusM, 0.18, 0.95),
    groundClearanceM: clamp(Number(src.groundClearanceM) || base.groundClearanceM || 0.20, 0.05, 1.2),
    crumpleStiffnessKNm: clamp(Number(src.crumpleStiffnessKNm) || base.crumpleStiffnessKNm || 420, 80, 15000),
    restraintLevel: ['none', 'belt', 'airbag_belt', 'harness_4pt'].includes(src.restraintLevel) ? src.restraintLevel : base.restraintLevel,
    driveType,
    propulsionType: ['wheeled', 'tracked', 'hover', 'walker'].includes(src.propulsionType)
      ? src.propulsionType
      : (base.propulsionType || (isTracked ? 'tracked' : 'wheeled')),
    isTracked,
    isHover: src.isHover !== undefined ? Boolean(src.isHover) : (src.propulsionType === 'hover' || Boolean(base.isHover)),
    isWalker: src.isWalker !== undefined ? Boolean(src.isWalker) : (src.propulsionType === 'walker' || Boolean(base.isWalker)),
    wheelCount: Math.max(2, Math.min(12, Math.round(Number(src.wheelCount) || base.wheelCount || 4))),
    runFlatTires: src.runFlatTires !== undefined ? Boolean(src.runFlatTires) : Boolean(base.runFlatTires),
    hasAbs: src.hasAbs !== undefined ? Boolean(src.hasAbs) : Boolean(base.hasAbs),
    hasEsc: src.hasEsc !== undefined ? Boolean(src.hasEsc) : Boolean(base.hasEsc),
    maxSteerDeg: clamp(Number(src.maxSteerDeg) || base.maxSteerDeg, 14, 55),
    maxBrakeDecelG: clamp(Number(src.maxBrakeDecelG) || base.maxBrakeDecelG, 0.25, 1.55),
    engine: {
      label: String(src.engine?.label || base.engine.label),
      fuelType: ['gasoline', 'diesel', 'turbine', 'electric'].includes(src.engine?.fuelType) ? src.engine.fuelType : base.engine.fuelType,
      peakTorqueNm: clamp(Number(src.engine?.peakTorqueNm) || base.engine.peakTorqueNm, 40, 8000),
      peakTorqueRpm: clamp(Number(src.engine?.peakTorqueRpm) || base.engine.peakTorqueRpm, 800, 14000),
      peakPowerKw: clamp(Number(src.engine?.peakPowerKw) || base.engine.peakPowerKw, 15, 3500),
      peakPowerRpm: clamp(Number(src.engine?.peakPowerRpm) || base.engine.peakPowerRpm, 1200, 16000),
      idleRpm: clamp(Number(src.engine?.idleRpm) || base.engine.idleRpm, 400, 2500),
      stallRpm: clamp(Number(src.engine?.stallRpm) || base.engine.stallRpm, 250, 1800),
      redlineRpm: clamp(Number(src.engine?.redlineRpm) || base.engine.redlineRpm, 1800, 18000),
      flywheelInertiaKgM2: clamp(Number(src.engine?.flywheelInertiaKgM2) || base.engine.flywheelInertiaKgM2 || 0.24, 0.05, 5.0)
    },
    transmission: {
      type: ['auto', 'manual', 'hydrostatic'].includes(src.transmission?.type) ? src.transmission.type : base.transmission.type,
      gearRatios: validRatios,
      reverseRatio: clamp(Number(src.transmission?.reverseRatio) || base.transmission.reverseRatio, 0, 18),
      finalDrive: clamp(Number(src.transmission?.finalDrive) || base.transmission.finalDrive, 1.0, 12.0),
      efficiency: clamp(Number(src.transmission?.efficiency) || base.transmission.efficiency, 0.55, 0.98),
      shiftTimeSec: clamp(Number(src.transmission?.shiftTimeSec) || base.transmission.shiftTimeSec, 0.05, 1.5)
    },
    armorSummary: {
      frontMm: Number.isFinite(Number(src.armorSummary?.frontMm)) ? Math.max(0.5, Number(src.armorSummary.frontMm)) : base.armorSummary.frontMm,
      sideMm: Number.isFinite(Number(src.armorSummary?.sideMm)) ? Math.max(0.5, Number(src.armorSummary.sideMm)) : base.armorSummary.sideMm,
      rearMm: Number.isFinite(Number(src.armorSummary?.rearMm)) ? Math.max(0.5, Number(src.armorSummary.rearMm)) : base.armorSummary.rearMm,
      roofMm: Number.isFinite(Number(src.armorSummary?.roofMm)) ? Math.max(0, Number(src.armorSummary.roofMm)) : base.armorSummary.roofMm,
      glassType: String(src.armorSummary?.glassType || base.armorSummary?.glassType || 'tempered'),
      hasEra: src.armorSummary?.hasEra !== undefined ? Boolean(src.armorSummary.hasEra) : Boolean(base.armorSummary?.hasEra)
    },
    seats: defaultSeats,
    defaultMounts
  };
}

export function syncCustomVehicleArchetypes(list = []) {
  const next = {};
  (Array.isArray(list) ? list : []).forEach((item, idx) => {
    const norm = normalizeVehicleArchetypeDef(item, idx);
    if (norm.key && !VEHICLE_ARCHETYPES[norm.key]) {
      next[norm.key] = norm;
    }
  });
  customVehicleArchetypesMap = next;
  return customVehicleArchetypesMap;
}

export function getAllVehicleArchetypes() {
  return Object.assign({}, VEHICLE_ARCHETYPES, customVehicleArchetypesMap);
}

export function getVehicleArchetype(key) {
  const k = typeof key === 'string' ? key.trim() : '';
  return customVehicleArchetypesMap[k] || VEHICLE_ARCHETYPES[k] || VEHICLE_ARCHETYPES.civ_sedan;
}

export function getCustomVehicleFallbackMap() {
  const out = {};
  Object.values(customVehicleArchetypesMap).forEach((arch) => {
    if (arch.svgClass && !VEHICLE_SILHOUETTE_TYPES[arch.svgClass]) {
      out[arch.svgClass] = arch.silhouetteBase || 'sedan';
    }
  });
  return out;
}

/**
 * Resolve effective chassis, engine, gearbox, and armor specs by merging optional user `customSpec`
 * overrides onto the base `VEHICLE_ARCHETYPES` (or custom archetype) template.
 */
export function getEffectiveVehicleSpec(vehicleOrKey) {
  if (!vehicleOrKey || typeof vehicleOrKey === 'string') {
    const baseOnly = getVehicleArchetype(vehicleOrKey);
    const ptBase = computeEffectivePowertrainSpec(baseOnly, null, null);
    return {
      ...baseOnly,
      powertrain: ptBase.powertrain,
      tireSpec: ptBase.tireSpec,
      diffSpec: ptBase.diffSpec,
      clutchSpec: ptBase.clutchSpec,
      brakeSpec: ptBase.brakeSpec,
      suspSpec: ptBase.suspSpec,
      dyno: ptBase.dyno,
      engine: {
        ...baseOnly.engine,
        _powertrain: ptBase.powertrain,
        coolingMult: ptBase.engine.coolingMult
      }
    };
  }
  const base = getVehicleArchetype(vehicleOrKey.archetypeKey);
  const cs = vehicleOrKey.customSpec;
  const ptSpec = computeEffectivePowertrainSpec(base, cs || null, null);
  if (!cs || typeof cs !== 'object') {
    return {
      ...base,
      powertrain: ptSpec.powertrain,
      tireSpec: ptSpec.tireSpec,
      diffSpec: ptSpec.diffSpec,
      clutchSpec: ptSpec.clutchSpec,
      brakeSpec: ptSpec.brakeSpec,
      suspSpec: ptSpec.suspSpec,
      dyno: ptSpec.dyno,
      engine: {
        ...base.engine,
        _powertrain: ptSpec.powertrain,
        coolingMult: ptSpec.engine.coolingMult
      }
    };
  }

  const validRatios = Array.isArray(cs.transmission?.gearRatios) && cs.transmission.gearRatios.length > 0
    ? cs.transmission.gearRatios.map((r) => clamp(Number(r) || 1.5, 0.4, 18.0))
    : base.transmission.gearRatios;

  const driveType = ['fwd', 'rwd', 'awd', '4wd', 'tracked', 'moto'].includes(cs.driveType) ? cs.driveType : base.driveType;
  const isTracked = cs.isTracked !== undefined ? Boolean(cs.isTracked) : (driveType === 'tracked');
  const usePhys = Boolean(ptSpec.powertrain.usePhysicalBuilder);
  const mergedEngine = usePhys
    ? {
        ...base.engine,
        ...ptSpec.engine,
        _powertrain: ptSpec.powertrain
      }
    : {
        ...base.engine,
        label: String(cs.engine?.label || base.engine.label),
        fuelType: ['gasoline', 'e85', 'diesel', 'turbine', 'electric'].includes(cs.engine?.fuelType) ? cs.engine.fuelType : base.engine.fuelType,
        peakTorqueNm: clamp(Number(cs.engine?.peakTorqueNm) || base.engine.peakTorqueNm, 40, 8000),
        peakTorqueRpm: clamp(Number(cs.engine?.peakTorqueRpm) || base.engine.peakTorqueRpm, 800, 14000),
        peakPowerKw: clamp(Number(cs.engine?.peakPowerKw) || base.engine.peakPowerKw, 15, 3500),
        peakPowerRpm: clamp(Number(cs.engine?.peakPowerRpm) || base.engine.peakPowerRpm, 1200, 16000),
        idleRpm: clamp(Number(cs.engine?.idleRpm) || base.engine.idleRpm, 400, 2500),
        stallRpm: clamp(Number(cs.engine?.stallRpm) || base.engine.stallRpm, 250, 1800),
        redlineRpm: clamp(Number(cs.engine?.redlineRpm) || base.engine.redlineRpm, 1800, 18000),
        flywheelInertiaKgM2: ptSpec.engine.flywheelInertiaKgM2,
        coolingMult: ptSpec.engine.coolingMult,
        _powertrain: ptSpec.powertrain
      };

  return {
    ...base,
    svgClass: (typeof cs.svgClass === 'string' && cs.svgClass.trim()) ? cs.svgClass.trim() : base.svgClass,
    massKg: clamp(ptSpec.massKg, 80, 120000),
    lengthM: clamp(Number(cs.lengthM) || base.lengthM, 1.5, 22),
    widthM: clamp(Number(cs.widthM) || base.widthM, 0.5, 5.5),
    heightM: clamp(Number(cs.heightM) || base.heightM, 0.8, 5.5),
    wheelbaseM: clamp(Number(cs.wheelbaseM) || base.wheelbaseM, 1.0, 14),
    trackWidthM: clamp(Number(cs.trackWidthM) || base.trackWidthM, 0.35, 4.5),
    cgHeightM: clamp(ptSpec.cgHeightM, 0.25, 2.8),
    groundClearanceM: clamp(ptSpec.groundClearanceM, 0.05, 1.4),
    dragCd: clamp(Number(cs.dragCd) || base.dragCd, 0.16, 1.4),
    frontalAreaM2: clamp(Number(cs.frontalAreaM2) || base.frontalAreaM2, 0.4, 15),
    wheelRadiusM: clamp(Number(cs.wheelRadiusM) || base.wheelRadiusM, 0.18, 0.95),
    driveType,
    propulsionType: ['wheeled', 'tracked', 'hover', 'walker'].includes(cs.propulsionType)
      ? cs.propulsionType
      : (base.propulsionType || (isTracked ? 'tracked' : 'wheeled')),
    isTracked,
    isHover: cs.isHover !== undefined ? Boolean(cs.isHover) : (cs.propulsionType === 'hover' || Boolean(base.isHover)),
    isWalker: cs.isWalker !== undefined ? Boolean(cs.isWalker) : (cs.propulsionType === 'walker' || Boolean(base.isWalker)),
    hasAbs: cs.hasAbs !== undefined ? Boolean(cs.hasAbs) : base.hasAbs,
    hasEsc: cs.hasEsc !== undefined ? Boolean(cs.hasEsc) : base.hasEsc,
    runFlatTires: cs.runFlatTires !== undefined ? Boolean(cs.runFlatTires) : base.runFlatTires,
    restraintLevel: ['none', 'belt', 'airbag_belt', 'harness_4pt'].includes(cs.restraintLevel) ? cs.restraintLevel : base.restraintLevel,
    maxSteerDeg: clamp(Number(cs.maxSteerDeg) || base.maxSteerDeg, 14, 55),
    maxBrakeDecelG: clamp(ptSpec.maxBrakeDecelG, 0.25, 1.75),
    engine: mergedEngine,
    transmission: {
      ...base.transmission,
      type: ['auto', 'manual', 'hydrostatic'].includes(cs.transmission?.type) ? cs.transmission.type : base.transmission.type,
      gearRatios: validRatios,
      reverseRatio: clamp(Number(cs.transmission?.reverseRatio) || base.transmission.reverseRatio, 0, 18),
      finalDrive: clamp(Number(cs.transmission?.finalDrive) || base.transmission.finalDrive, 1.0, 12.0),
      efficiency: clamp(Number(cs.transmission?.efficiency) || base.transmission.efficiency, 0.55, 0.98),
      shiftTimeSec: ptSpec.shiftTimeSec
    },
    armorSummary: {
      ...base.armorSummary,
      frontMm: ptSpec.armorSummary.frontMm,
      sideMm: ptSpec.armorSummary.sideMm,
      rearMm: ptSpec.armorSummary.rearMm,
      roofMm: ptSpec.armorSummary.roofMm,
      hasEra: ptSpec.armorSummary.hasEra
    },
    powertrain: ptSpec.powertrain,
    tireSpec: ptSpec.tireSpec,
    diffSpec: ptSpec.diffSpec,
    clutchSpec: ptSpec.clutchSpec,
    brakeSpec: ptSpec.brakeSpec,
    suspSpec: ptSpec.suspSpec,
    dyno: ptSpec.dyno
  };
}

export function normalizeVehicleState(raw, idx = 0) {
  const baseArch = getVehicleArchetype(raw?.archetypeKey);
  const customSpec = raw?.customSpec && typeof raw.customSpec === 'object' ? structuredClone(raw.customSpec) : null;
  const arch = getEffectiveVehicleSpec({ archetypeKey: baseArch.key, customSpec });
  const modsDef = createDefaultVehicleModules(arch);
  const rawMods = raw?.modules && typeof raw.modules === 'object' ? raw.modules : {};
  const mergedMods = Object.assign({}, modsDef, rawMods);
  mergedMods.wheels = modsDef.wheels.map((w) => {
    const existing = Array.isArray(rawMods.wheels) ? rawMods.wheels.find((rw) => rw.key === w.key) : null;
    return existing ? { key: w.key, label: w.label, hpPct: clamp(Number(existing.hpPct ?? 100), 0, 100), blown: Boolean(existing.blown || existing.hpPct <= 0) } : w;
  });

  const mountsSrc = Array.isArray(raw?.mounts) && raw.mounts.length > 0 ? raw.mounts : arch.defaultMounts;
  const seatsSrc = Array.isArray(raw?.seats) && raw.seats.length > 0 ? raw.seats : arch.seats;

  return {
    id: String(raw?.id || `veh_${arch.key}_${idx + 1}`),
    name: String(raw?.name || `${arch.label.split(' (')[0]} #${idx + 1}`),
    archetypeKey: baseArch.key,
    customSpec,
    faction: raw?.faction === 'friendly' || raw?.faction === 'hostile' ? raw.faction : 'neutral',
    driverSkill: clamp(Number.isFinite(Number(raw?.driverSkill)) ? Number(raw.driverSkill) : 6, 1, 10),
    pos: {
      xM: Number.isFinite(Number(raw?.pos?.xM)) ? Number(raw.pos.xM) : 0,
      yM: Number.isFinite(Number(raw?.pos?.yM)) ? Number(raw.pos.yM) : idx * -18,
      facingDeg: normalizeAngleDeg(raw?.pos?.facingDeg ?? 0)
    },
    vel: {
      vxFwdMs: Number.isFinite(Number(raw?.vel?.vxFwdMs)) ? Number(raw.vel.vxFwdMs) : 0,
      vyRightMs: Number.isFinite(Number(raw?.vel?.vyRightMs)) ? Number(raw.vel.vyRightMs) : 0,
      yawRateDegS: Number.isFinite(Number(raw?.vel?.yawRateDegS)) ? Number(raw.vel.yawRateDegS) : 0
    },
    drivetrain: {
      gearMode: (raw?.drivetrain?.gearMode === 'auto' || raw?.drivetrain?.gearMode === 'manual')
        ? raw.drivetrain.gearMode
        : (arch.transmission.type === 'manual' ? 'manual' : 'auto'),
      gear: Number.isFinite(Number(raw?.drivetrain?.gear)) ? Number(raw.drivetrain.gear) : 1, // -1 = R, 0 = N, 1..N = Forward gears
      rpm: clamp(Number(raw?.drivetrain?.rpm) || arch.engine.idleRpm, 0, arch.engine.redlineRpm + 800),
      engineStalled: Boolean(raw?.drivetrain?.engineStalled),
      restartRemainingSec: Math.max(0, Number(raw?.drivetrain?.restartRemainingSec) || 0),
      shiftDelaySec: Math.max(0, Number(raw?.drivetrain?.shiftDelaySec) || 0),
      boostPsi: Math.max(0, Number(raw?.drivetrain?.boostPsi) || 0),
      nitrousArmed: Boolean(raw?.drivetrain?.nitrousArmed),
      nitrousRemainingSec: Number.isFinite(Number(raw?.drivetrain?.nitrousRemainingSec)) ? clamp(Number(raw.drivetrain.nitrousRemainingSec), 0, 30) : 12,
      lowRangeEngaged: Boolean(raw?.drivetrain?.lowRangeEngaged),
      clutchSlipPct: clamp(Number(raw?.drivetrain?.clutchSlipPct) || 0, 0, 100)
    },
    telemetry: {
      speedMs: Number(raw?.telemetry?.speedMs) || 0,
      speedKmh: Number(raw?.telemetry?.speedKmh) || 0,
      driftAngleDeg: Number(raw?.telemetry?.driftAngleDeg) || 0,
      latAccelG: Number(raw?.telemetry?.latAccelG) || 0,
      longAccelG: Number(raw?.telemetry?.longAccelG) || 0,
      isDrifting: Boolean(raw?.telemetry?.isDrifting),
      isSpunOut: Boolean(raw?.telemetry?.isSpunOut),
      rolledOver: Boolean(raw?.telemetry?.rolledOver),
      immobilized: Boolean(raw?.telemetry?.immobilized),
      lastDriveCheck: raw?.telemetry?.lastDriveCheck || null
    },
    control: {
      mode: VEHICLE_MANEUVER_MODES[raw?.control?.mode] ? raw.control.mode : 'cruise',
      targetSpeedKmh: clamp(Number.isFinite(Number(raw?.control?.targetSpeedKmh)) ? Number(raw.control.targetSpeedKmh) : 60, -40, 260),
      targetVehicleId: raw?.control?.targetVehicleId || null,
      throttle: clamp(Number(raw?.control?.throttle) || 0, 0, 1),
      brake: clamp(Number(raw?.control?.brake) || 0, 0, 1),
      handbrake: Boolean(raw?.control?.handbrake),
      steerRatio: clamp(Number(raw?.control?.steerRatio) || 0, -1, 1) // -1 full left .. +1 full right
    },
    driverAttention: {
      watchPct: clamp(Number.isFinite(Number(raw?.driverAttention?.watchPct)) ? Number(raw.driverAttention.watchPct) : 100, 0, 100),
      steerPct: clamp(Number.isFinite(Number(raw?.driverAttention?.steerPct)) ? Number(raw.driverAttention.steerPct) : 100, 0, 100),
      pedalPct: clamp(Number.isFinite(Number(raw?.driverAttention?.pedalPct)) ? Number(raw.driverAttention.pedalPct) : 100, 0, 100),
      distractionKey: DRIVER_DISTRACTION_PRESETS[raw?.driverAttention?.distractionKey] ? raw.driverAttention.distractionKey : 'none',
      distractionPct: clamp(Number.isFinite(Number(raw?.driverAttention?.distractionPct)) ? Number(raw.driverAttention.distractionPct) : 0, 0, 95),
      autoDistract: raw?.driverAttention?.autoDistract !== undefined ? Boolean(raw.driverAttention.autoDistract) : true,
      tempDistractionKey: DRIVER_DISTRACTION_PRESETS[raw?.driverAttention?.tempDistractionKey] ? raw.driverAttention.tempDistractionKey : null,
      tempDistractionPct: clamp(Number(raw?.driverAttention?.tempDistractionPct) || 0, 0, 95),
      tempRemainingSec: Math.max(0, Number(raw?.driverAttention?.tempRemainingSec) || 0),
      activeHazardTag: String(raw?.driverAttention?.activeHazardTag || ''),
      hazardReactionTimerSec: Math.max(0, Number(raw?.driverAttention?.hazardReactionTimerSec) || 0),
      actThrottle: clamp(Number.isFinite(Number(raw?.driverAttention?.actThrottle)) ? Number(raw.driverAttention.actThrottle) : (Number(raw?.control?.throttle) || 0), 0, 1),
      actBrake: clamp(Number.isFinite(Number(raw?.driverAttention?.actBrake)) ? Number(raw.driverAttention.actBrake) : (Number(raw?.control?.brake) || 0), 0, 1),
      actSteer: clamp(Number.isFinite(Number(raw?.driverAttention?.actSteer)) ? Number(raw.driverAttention.actSteer) : (Number(raw?.control?.steerRatio) || 0), -1, 1)
    },
    modules: Object.assign(mergedMods, {
      empDisabledSec: Math.max(0, Number(rawMods.empDisabledSec) || 0),
      brakeTempC: clamp(Number.isFinite(Number(rawMods.brakeTempC)) ? Number(rawMods.brakeTempC) : 35, 10, 980),
      clutchTempC: clamp(Number.isFinite(Number(rawMods.clutchTempC)) ? Number(rawMods.clutchTempC) : 45, 15, 520),
      heatSoakPct: clamp(Number.isFinite(Number(rawMods.heatSoakPct)) ? Number(rawMods.heatSoakPct) : 0, 0, 100)
    }),
    energyShield: normalizeEnergyShield(raw?.energyShield, arch.energyShieldPreset || 'none'),
    seats: seatsSrc.map((s, sIdx) => ({
      id: String(s.id || `seat_${sIdx}`),
      role: s.role || 'passenger',
      label: s.label || `Seat ${sIdx + 1}`,
      combatantId: s.combatantId || null,
      exposed: Boolean(s.exposed),
      hatchCanOpen: Boolean(s.hatchCanOpen),
      hatchOpen: Boolean(s.hatchOpen)
    })),
    mounts: mountsSrc.map((m, mIdx) => ({
      id: String(m.id || `mnt_${mIdx}`),
      slot: m.slot || 'main_gun',
      label: m.label || 'Weapon Mount',
      weaponId: m.weaponId || 'vw_m2hb_50',
      ammoKey: m.ammoKey || null,
      stabilizer: m.stabilizer || 'none',
      traverseRateDegS: Number(m.traverseRateDegS) || 45,
      poweredTraverse: Boolean(m.poweredTraverse),
      autoloader: Boolean(m.autoloader),
      baseReloadSec: Number(m.baseReloadSec) || 6.0,
      reloadRemainingSec: Math.max(0, Number(m.reloadRemainingSec) || 0),
      gunAzimuthDeg: normalizeAngleDeg(m.gunAzimuthDeg ?? 0),
      targetAzimuthDeg: normalizeAngleDeg(m.targetAzimuthDeg ?? m.gunAzimuthDeg ?? 0),
      roundsReady: Number.isFinite(Number(m.roundsReady)) ? Number(m.roundsReady) : 40
    })),
    hullIntegrityPct: clamp(Number.isFinite(Number(raw?.hullIntegrityPct)) ? Number(raw.hullIntegrityPct) : 100, 0, 100)
  };
}

/**
 * Evaluate continuous engine shaft torque (N·m) from RPM across idle -> peakTorque -> peakPower -> redline.
 */
export function computeEngineTorqueNm(engineSpec, rpm, throttle = 1.0, engineHealthPct = 100, stalled = false, dynCtx = null) {
  if (stalled || engineHealthPct <= 15 || rpm <= 100) return 0;
  if (engineSpec?._powertrain?.usePhysicalBuilder) {
    return evaluateThermodynamicEngineAtRpm(engineSpec._powertrain, rpm, {
      throttle,
      boostPsiOverride: dynCtx?.boostPsiOverride ?? null,
      nitrousActive: Boolean(dynCtx?.nitrousActive),
      env: dynCtx?.env || null,
      heatSoakPct: dynCtx?.heatSoakPct || 0,
      engineHealthPct
    }).torqueNm;
  }
  const t = clamp(throttle, 0, 1);
  const { peakTorqueNm, peakTorqueRpm, peakPowerKw, peakPowerRpm, idleRpm, redlineRpm } = engineSpec;
  const healthFactor = engineHealthPct >= 75 ? 1.0 : clamp(0.28 + 0.72 * (engineHealthPct / 75), 0.12, 1.0);

  let wotTorque = 0;
  const torqueAtPeakPower = (peakPowerKw * 1000) / Math.max(1, (peakPowerRpm * TWO_PI) / 60);

  if (rpm < idleRpm) {
    wotTorque = peakTorqueNm * 0.42 * clamp(rpm / idleRpm, 0.2, 1.0);
  } else if (rpm <= peakTorqueRpm) {
    const f = (rpm - idleRpm) / Math.max(100, peakTorqueRpm - idleRpm);
    wotTorque = peakTorqueNm * (0.58 + 0.42 * Math.sin(f * Math.PI * 0.5));
  } else if (rpm <= peakPowerRpm) {
    const f = (rpm - peakTorqueRpm) / Math.max(100, peakPowerRpm - peakTorqueRpm);
    wotTorque = peakTorqueNm + (torqueAtPeakPower - peakTorqueNm) * f;
  } else if (rpm <= redlineRpm) {
    const f = (rpm - peakPowerRpm) / Math.max(100, redlineRpm - peakPowerRpm);
    wotTorque = torqueAtPeakPower * (1.0 - 0.24 * f);
  } else {
    // Hard rev limiter cut above redline
    wotTorque = Math.max(0, torqueAtPeakPower * 0.76 * (1 - clamp((rpm - redlineRpm) / 350, 0, 1)));
  }

  // Idle governor torque when off-throttle near idle
  const engineBrakingNm = rpm > idleRpm * 1.15 ? -peakTorqueNm * 0.14 * ((rpm - idleRpm) / Math.max(1000, redlineRpm - idleRpm)) : 0;
  const commanded = wotTorque * t + engineBrakingNm * (1 - t);
  return commanded * healthFactor;
}

/**
 * Set a vehicle's instantaneous live speed (`km/h`) cleanly for chase/encounter setup,
 * auto-selecting an appropriate gear and matching engine RPM.
 */
export function setVehicleInstantSpeed(vehicle, targetKmh = 0, opts = {}) {
  if (!vehicle) return null;
  const prevDrift = Number(vehicle.telemetry?.driftAngleDeg) || 0;
  const v = normalizeVehicleState(vehicle);
  const arch = getEffectiveVehicleSpec(v);
  const kmh = clamp(Number(targetKmh) || 0, -45, 280);
  const vMs = round2(kmh / 3.6);

  v.vel.vxFwdMs = vMs;
  v.vel.vyRightMs = 0;
  v.vel.yawRateDegS = 0;
  v.control.targetSpeedKmh = round1(kmh);
  v.telemetry.speedMs = round2(Math.abs(vMs));
  v.telemetry.speedKmh = round1(Math.abs(kmh));
  v.telemetry.driftAngleDeg = 0;
  v.telemetry.isDrifting = false;
  v.telemetry.isSpunOut = false;

  const ratios = arch.transmission.gearRatios || [3.5, 2.1, 1.4, 1.0, 0.8];
  if (Math.abs(vMs) < 0.3) {
    v.drivetrain.gear = v.drivetrain.gear === -1 ? -1 : 1;
    v.drivetrain.rpm = arch.engine.idleRpm;
  } else if (vMs < 0) {
    v.drivetrain.gear = -1;
    v.drivetrain.engineStalled = false;
    const revRpm = (Math.abs(vMs) / arch.wheelRadiusM) * (60 / TWO_PI) * arch.transmission.reverseRatio * arch.transmission.finalDrive;
    v.drivetrain.rpm = Math.round(clamp(revRpm, arch.engine.idleRpm, arch.engine.redlineRpm));
  } else {
    let bestGear = 1;
    let bestRpm = arch.engine.idleRpm;
    const idealRpm = arch.engine.peakTorqueRpm * 0.95;
    let bestDiff = Infinity;
    for (let i = 0; i < ratios.length; i++) {
      const rpm = (vMs / arch.wheelRadiusM) * (60 / TWO_PI) * ratios[i] * arch.transmission.finalDrive;
      if (rpm <= arch.engine.redlineRpm * 0.92 && rpm >= arch.engine.idleRpm * 0.9) {
        const diff = Math.abs(rpm - idealRpm);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestGear = i + 1;
          bestRpm = rpm;
        }
      }
    }
    if (!Number.isFinite(bestDiff)) {
      bestGear = ratios.length;
      bestRpm = (vMs / arch.wheelRadiusM) * (60 / TWO_PI) * ratios[ratios.length - 1] * arch.transmission.finalDrive;
    }
    v.drivetrain.gear = bestGear;
    v.drivetrain.engineStalled = false;
    v.drivetrain.rpm = Math.round(clamp(bestRpm, arch.engine.idleRpm, arch.engine.redlineRpm));
  }
  if (opts?.preserveDrift && Math.abs(prevDrift) >= 0.5) {
    return setVehicleInstantDrift(v, prevDrift);
  }
  return v;
}

/**
 * Set a vehicle's instantaneous live lateral slip / drift angle (`deg`, -85..+85)
 * while preserving total ground speed and updating telemetry drift/spinout flags.
 */
export function setVehicleInstantDrift(vehicle, driftDeg = 0) {
  if (!vehicle) return null;
  const v = normalizeVehicleState(vehicle);
  const clampedDeg = clamp(Number(driftDeg) || 0, -85, 85);
  const driftRad = clampedDeg * DEG_TO_RAD;
  const speedMs = Math.hypot(v.vel.vxFwdMs || 0, v.vel.vyRightMs || 0);
  const fwdSign = (v.vel.vxFwdMs || 0) < -0.4 ? -1 : 1;

  if (speedMs >= 0.4) {
    v.vel.vxFwdMs = round2(fwdSign * speedMs * Math.cos(driftRad));
    v.vel.vyRightMs = round2(speedMs * Math.sin(driftRad));
  } else {
    v.vel.vyRightMs = 0;
  }
  if (Math.abs(clampedDeg) < 0.5) {
    v.vel.vyRightMs = 0;
    v.vel.yawRateDegS = 0;
  }

  const newSpeedMs = Math.hypot(v.vel.vxFwdMs, v.vel.vyRightMs);
  const actualDriftDeg = newSpeedMs > 1.8
    ? round1(Math.atan2(v.vel.vyRightMs, Math.max(0.5, Math.abs(v.vel.vxFwdMs))) * RAD_TO_DEG)
    : round1(clampedDeg);
  v.telemetry.speedMs = round2(newSpeedMs);
  v.telemetry.speedKmh = round1(newSpeedMs * 3.6);
  v.telemetry.driftAngleDeg = Math.abs(clampedDeg) < 0.5 ? 0 : actualDriftDeg;
  v.telemetry.isDrifting = Math.abs(v.telemetry.driftAngleDeg) >= 10 && Math.abs(v.telemetry.driftAngleDeg) <= 55 && newSpeedMs > 5.0;
  v.telemetry.isSpunOut = Math.abs(v.telemetry.driftAngleDeg) > 55 && newSpeedMs > 4.0;
  return v;
}

/**
 * Trigger a manual or auto starter crank attempt on a stalled vehicle.
 */
export function attemptRestartEngine(vehicle, driverSkill = null) {
  const v = normalizeVehicleState(vehicle);
  const arch = getEffectiveVehicleSpec(v);
  const skill = clamp(Number.isFinite(driverSkill) ? driverSkill : v.driverSkill, 1, 10);
  if (v.modules.engine <= 15 || v.modules.fuelLitres <= 0.1 || v.telemetry.rolledOver) {
    return { vehicle: v, started: false, crankSec: 0, reason: v.modules.fuelLitres <= 0.1 ? 'Out of fuel' : 'Engine mechanically destroyed or rolled over' };
  }
  const healthPenalty = v.modules.engine < 60 ? 1.55 : 1.0;
  const crankSec = round2(clamp((2.6 - 0.12 * skill) * healthPenalty, 1.1, 4.5));
  if (v.drivetrain.gearMode === 'manual' && Math.abs(v.drivetrain.gear) >= 2 && Math.abs(v.vel.vxFwdMs) < 5) {
    // Clutch in & drop down to 1st before cranking so stalled truck doesn't re-lug immediately
    v.drivetrain.gear = 1;
  }
  v.drivetrain.restartRemainingSec = crankSec;
  return { vehicle: v, started: true, crankSec, reason: 'Cranking starter...' };
}

/**
 * Compute air density in kg/m³ from TactSim environment.
 */
export function computeAirDensityKgM3(env = null) {
  const tempK = (Number.isFinite(env?.tempC) ? env.tempC : 18) + 273.15;
  const pressurePa = (Number.isFinite(env?.pressureHpa) ? env.pressureHpa : 1013) * 100;
  return clamp(pressurePa / (287.058 * Math.max(180, tempK)), 0.45, 1.65);
}

/**
 * Trigger a temporary distraction on a vehicle's driver (e.g. firing a weapon from the driver seat,
 * or shifting gears in a manual-transmission vehicle).
 */
export function triggerDriverTemporaryDistraction(vehicle, presetKey = 'shooting_driver', durationSec = 3.0) {
  if (!vehicle) return null;
  if (!vehicle.driverAttention || typeof vehicle.driverAttention !== 'object') {
    vehicle.driverAttention = normalizeVehicleState(vehicle).driverAttention;
  }
  const att = vehicle.driverAttention;
  if (att.autoDistract === false) return att;
  const preset = DRIVER_DISTRACTION_PRESETS[presetKey] || DRIVER_DISTRACTION_PRESETS.shooting_driver;
  const curLoad = att.tempRemainingSec > 0 ? (att.tempDistractionPct || 0) : 0;
  // Keep higher-priority concurrent distraction or refresh same preset timer
  if (preset.loadPct >= curLoad || att.tempDistractionKey === presetKey) {
    att.tempDistractionKey = preset.key;
    att.tempDistractionPct = preset.loadPct;
  }
  att.tempRemainingSec = Math.max(att.tempRemainingSec || 0, Math.max(0.25, Number(durationSec) || 1.0));
  return att;
}

/**
 * Compute per-aspect Driver Effectiveness (`effWatch`, `effSteer`, `effPedal`) and derived physical
 * reaction latency, steering authority, counter-steer, pedal caps, speed-keeping stability & shift penalty.
 */
export function computeDriverEffectiveness(vehicle, opts = {}) {
  const v = vehicle || {};
  const att = v.driverAttention || {};
  const hasDriver = opts.hasDriver !== false;
  const driverConscious = opts.driverConscious !== false;
  const gs = getGameSettings();
  const rawSkill = scaleSkillValue(
    clamp(Number.isFinite(opts.driverSkill) ? Number(opts.driverSkill) : (v.driverSkill ?? 6), 1, 10),
    gs
  );
  const skillPenalty = Math.max(0, Number(opts.skillPenalty) || 0);
  const effectiveSkill = clamp(rawSkill - skillPenalty, 1, 10);

  if (!hasDriver || !driverConscious) {
    return {
      hasDriver,
      driverConscious,
      effectiveSkill: 0,
      effWatch: 0,
      effSteer: 0,
      effPedal: 0,
      combinedLoadPct: 100,
      oneHanded: false,
      activeDistLabel: !hasDriver ? 'Unmanned' : 'Unconscious',
      tempLabel: '',
      tempRemainingSec: 0,
      reactionTimeSec: 99,
      lookAheadScale: 0,
      maxSteerRatePerSec: 0.2,
      counterSteerScale: 0,
      steerWanderAmp: 0,
      maxThrottleScale: 0,
      maxBrakeScale: 0,
      pedalRatePerSec: 0.2,
      speedKeepToleranceKmh: 0,
      manualShiftDelayMult: 2.5,
      pedalStallPenalty: 0,
      rollPenaltyBase: 100
    };
  }

  const watchPct = clamp(Number.isFinite(Number(att.watchPct)) ? Number(att.watchPct) : 100, 0, 100);
  const steerPct = clamp(Number.isFinite(Number(att.steerPct)) ? Number(att.steerPct) : 100, 0, 100);
  const pedalPct = clamp(Number.isFinite(Number(att.pedalPct)) ? Number(att.pedalPct) : 100, 0, 100);

  const primaryKey = DRIVER_DISTRACTION_PRESETS[att.distractionKey] ? att.distractionKey : 'none';
  const primaryPreset = DRIVER_DISTRACTION_PRESETS[primaryKey];
  const primaryLoad = primaryKey === 'custom'
    ? clamp(Number(att.distractionPct) || 0, 0, 95)
    : primaryPreset.loadPct;

  const tempRem = Math.max(0, Number(att.tempRemainingSec) || 0);
  const isManualShifting = (v.drivetrain?.shiftDelaySec || 0) > 0 && v.drivetrain?.gearMode === 'manual';
  const effectiveTempKey = tempRem > 0 && DRIVER_DISTRACTION_PRESETS[att.tempDistractionKey]
    ? att.tempDistractionKey
    : (isManualShifting && att.autoDistract !== false ? 'gear_shift' : null);
  const tempPreset = effectiveTempKey ? DRIVER_DISTRACTION_PRESETS[effectiveTempKey] : null;
  const tempLoad = effectiveTempKey === att.tempDistractionKey && Number(att.tempDistractionPct) > 0
    ? Number(att.tempDistractionPct)
    : (tempPreset ? tempPreset.loadPct : 0);

  const mainLoad = Math.max(primaryLoad, tempLoad);
  const secondaryLoad = Math.min(primaryLoad, tempLoad);
  const combinedLoadPct = round1(clamp(mainLoad + secondaryLoad * 0.30, 0, 95));

  const watchDistMult = Math.min(primaryLoad > 0 ? primaryPreset.watchMult : 1.0, tempPreset ? tempPreset.watchMult : 1.0);
  const steerDistMult = Math.min(primaryLoad > 0 ? primaryPreset.steerMult : 1.0, tempPreset ? tempPreset.steerMult : 1.0);
  const pedalDistMult = Math.min(primaryLoad > 0 ? primaryPreset.pedalMult : 1.0, tempPreset ? tempPreset.pedalMult : 1.0);
  const oneHanded = Boolean((primaryLoad > 0 && primaryPreset.oneHanded) || tempPreset?.oneHanded);

  const medFactor = clamp(1 - skillPenalty * 0.06, 0.38, 1.0);
  const globalFactor = clamp(1 - 0.68 * Math.pow(combinedLoadPct / 100, 1.12), 0.14, 1.0);

  const effWatch = round2(clamp((watchPct / 100) * globalFactor * watchDistMult * medFactor, 0.05, 1.0));
  const effSteer = round2(clamp((steerPct / 100) * globalFactor * steerDistMult * medFactor, 0.05, 1.0));
  const effPedal = round2(clamp((pedalPct / 100) * globalFactor * pedalDistMult * medFactor, 0.05, 1.0));

  // Real-world perception-response time (PRT): ~0.78 s alert baseline -> 3.0–4.5 s when eyes off road
  const basePrtSec = 0.65 + (10 - effectiveSkill) * 0.032;
  const reactionTimeSec = round2(clamp(basePrtSec / Math.max(0.20, effWatch), 0.55, 4.8));
  const lookAheadScale = round2(clamp(0.28 + 0.72 * effWatch, 0.28, 1.0));

  // Steering: max wheel rate + counter-steer gain + wandering amplitude
  const maxSteerRatePerSec = round2(clamp(0.45 + 2.35 * effSteer * (oneHanded ? 0.60 : 1.0), 0.32, 2.8));
  const counterSteerScale = round2(clamp(0.14 + 0.86 * effSteer, 0.14, 1.0));
  const steerWanderAmp = round2(effSteer < 0.85 ? (0.85 - effSteer) * 0.24 : 0);

  // Pedals: accel/brake ceiling, pedal ramp speed, speed-keeping wander & manual clutch shift penalty
  const maxThrottleScale = round2(clamp(0.22 + 0.78 * effPedal, 0.20, 1.0));
  const maxBrakeScale = round2(clamp(0.32 + 0.68 * effPedal, 0.25, 1.0));
  const pedalRatePerSec = round2(clamp(0.65 + 3.85 * effPedal, 0.55, 4.5));
  const speedKeepToleranceKmh = round1((1 - effPedal) * 18);
  const manualShiftDelayMult = round2(1 / clamp(0.42 + 0.58 * effPedal, 0.42, 1.0));
  const pedalStallPenalty = round1((1 - effPedal) * 145);

  const rollPenaltyBase = Math.round((1 - effWatch) * 18 + (1 - effSteer) * 18 + (1 - effPedal) * 12);

  return {
    hasDriver,
    driverConscious,
    effectiveSkill,
    effWatch,
    effSteer,
    effPedal,
    combinedLoadPct,
    oneHanded,
    activeDistLabel: primaryLoad > 0 ? (primaryKey === 'custom' ? `Custom (${Math.round(primaryLoad)}%)` : primaryPreset.label) : 'Focused',
    tempLabel: tempPreset ? `${tempPreset.label.split(' (')[0]}${tempRem > 0 ? ` (${tempRem.toFixed(1)}s)` : ''}` : '',
    tempRemainingSec: round1(tempRem),
    reactionTimeSec,
    lookAheadScale,
    maxSteerRatePerSec,
    counterSteerScale,
    steerWanderAmp,
    maxThrottleScale,
    maxBrakeScale,
    pedalRatePerSec,
    speedKeepToleranceKmh,
    manualShiftDelayMult,
    pedalStallPenalty,
    rollPenaltyBase
  };
}

/**
 * Resolve tactical maneuver intent (Pursuit, Ram, PIT, Brake Check, Drift, Cruise) into pedal/wheel inputs.
 */
export function computeManeuverIntentInputs(vehicle, allVehicles = [], opts = {}) {
  const v = vehicle;
  const skill = clamp(Number.isFinite(opts.driverSkill) ? opts.driverSkill : v.driverSkill, 1, 10);
  const eff = opts.driverEff || computeDriverEffectiveness(v, { driverSkill: skill });
  const mode = v.control?.mode || 'cruise';
  if (mode === 'manual') {
    return {
      throttle: clamp(v.control.throttle ?? 0, 0, 1),
      brake: clamp(v.control.brake ?? 0, 0, 1),
      handbrake: Boolean(v.control.handbrake),
      steerRatio: clamp(v.control.steerRatio ?? 0, -1, 1),
      targetGear: v.drivetrain.gear
    };
  }

  const speedMs = v.vel.vxFwdMs;
  const speedKmh = speedMs * 3.6;
  const targetVeh = v.control?.targetVehicleId ? allVehicles.find((o) => o.id === v.control.targetVehicleId) : null;
  let desiredKmh = v.control?.targetSpeedKmh ?? 60;
  let steerRatio = clamp(v.control?.steerRatio ?? 0, -1, 1);
  let handbrake = false;

  if (opts.roadSteerRatio !== undefined && Number.isFinite(opts.roadSteerRatio)) {
    steerRatio = clamp(opts.roadSteerRatio, -1, 1);
  }

  if (mode === 'brake_check') {
    return { throttle: 0, brake: 1.0, handbrake: false, steerRatio: steerRatio * 0.3, targetGear: v.drivetrain.gear };
  }

  if (mode === 'reverse_j') {
    if (speedKmh > 6) return { throttle: 0, brake: 1.0, handbrake: true, steerRatio: 0.9, targetGear: v.drivetrain.gear };
    return { throttle: 0.85, brake: 0, handbrake: false, steerRatio: -0.75, targetGear: -1 };
  }

  if ((mode === 'pursuit' || mode === 'ram' || mode === 'pit') && targetVeh) {
    let aimX = targetVeh.pos.xM;
    let aimY = targetVeh.pos.yM;
    if (mode === 'pit') {
      // Aim just beside & behind target rear quarter
      const tHeadRad = normalizeAngleDeg(targetVeh.pos.facingDeg) * DEG_TO_RAD;
      const rearDist = 1.9;
      const sideOffset = shortestAngleDiffDeg(targetVeh.pos.facingDeg, v.pos.facingDeg) >= 0 ? 1.4 : -1.4;
      aimX += -Math.sin(tHeadRad) * rearDist + Math.cos(tHeadRad) * sideOffset;
      aimY += -Math.cos(tHeadRad) * rearDist - Math.sin(tHeadRad) * sideOffset;
    } else if (mode === 'ram') {
      const leadSec = clamp(Math.hypot(aimX - v.pos.xM, aimY - v.pos.yM) / Math.max(12, Math.abs(speedMs) + 5), 0, 1.5);
      const tRad = normalizeAngleDeg(targetVeh.pos.facingDeg) * DEG_TO_RAD;
      aimX += Math.sin(tRad) * targetVeh.vel.vxFwdMs * leadSec * 0.7;
      aimY += Math.cos(tRad) * targetVeh.vel.vxFwdMs * leadSec * 0.7;
    }
    const dx = aimX - v.pos.xM;
    const dy = aimY - v.pos.yM;
    const dist = Math.hypot(dx, dy);
    const bearingDeg = normalizeAngleDeg(Math.atan2(dx, dy) * RAD_TO_DEG);
    const errDeg = shortestAngleDiffDeg(v.pos.facingDeg, bearingDeg);
    steerRatio = clamp(errDeg / (28 - skill * 1.1), -1, 1);

    const tSpeedKmh = (targetVeh.vel?.vxFwdMs || 0) * 3.6;
    if (mode === 'ram') {
      desiredKmh = Math.max(tSpeedKmh + 40, v.control?.targetSpeedKmh || 120);
    } else if (mode === 'pit') {
      desiredKmh = dist < 12 ? tSpeedKmh + 12 : tSpeedKmh + 28;
    } else {
      desiredKmh = dist > 22 ? tSpeedKmh + 22 : Math.max(0, tSpeedKmh + (dist - 10) * 1.1);
    }
  } else if (mode === 'apex_drift') {
    desiredKmh = v.control?.targetSpeedKmh || 75;
    if (Math.abs(steerRatio) > 0.45 && speedKmh > 35 && Math.abs(v.telemetry?.driftAngleDeg || 0) < 18) {
      handbrake = true;
    }
  }

  // Automatic drift counter-steer stabilization scales directly with Steering effectiveness
  const slipDeg = v.telemetry?.driftAngleDeg || 0;
  if (Math.abs(slipDeg) > 6 && speedMs > 5 && mode !== 'apex_drift' && !handbrake) {
    const counterGain = 0.024 * (0.45 + 0.065 * skill) * (eff.counterSteerScale ?? 1.0);
    steerRatio = clamp(steerRatio + clamp(-slipDeg * counterGain, -0.75, 0.75), -1, 1);
  }

  // Speed-keeping accuracy degrades when Pedalling attention is low (sag & slow oscillatory creep)
  if ((eff.effPedal ?? 1.0) < 0.96 && desiredKmh > 6) {
    const posPhase = ((v.pos?.xM || 0) * 0.03 + (v.pos?.yM || 0) * 0.025);
    const sagKmh = (1 - eff.effPedal) * (-7.5 + 11.5 * Math.sin(posPhase));
    desiredKmh = Math.max(4, desiredKmh + sagKmh);
  }

  const speedErrKmh = desiredKmh - speedKmh;
  const pedalGainScale = 0.38 + 0.62 * (eff.effPedal ?? 1.0);
  const deadband = 1.5 + (1 - (eff.effPedal ?? 1.0)) * 5.5;
  let throttle = 0;
  let brake = 0;
  if (speedErrKmh > deadband) {
    throttle = clamp((speedErrKmh / 18) * pedalGainScale, 0.08, 1.0);
  } else if (speedErrKmh < -(2.5 + deadband)) {
    brake = clamp(((-speedErrKmh - 2.0) / 28) * pedalGainScale, 0.05, 1.0);
  } else if (desiredKmh > 5) {
    throttle = 0.14 * (eff.effPedal ?? 1.0); // Light cruise maintenance
  }

  // Traction-limit throttle modulation for high-skill & attentive drivers
  if (skill >= 7 && (eff.effPedal ?? 1.0) >= 0.70 && Math.abs(slipDeg) > 32 && mode !== 'apex_drift') {
    throttle = Math.min(throttle, 0.35);
  }

  return { throttle, brake, handbrake, steerRatio, targetGear: v.drivetrain.gear };
}

/**
 * Evaluate transparent tabletop `d100 <= Target %` driving control check for demanding maneuvers,
 * slick surfaces, blown tires, or active drifting.
 */
export function evaluateDrivingControlCheck(vehicle, {
  arch,
  surface,
  effectiveSkill,
  skillPenalty = 0,
  driverEff = null,
  steerCmd = 0,
  handbrake = false,
  blownCount = 0,
  evadingObstacle = false,
  trippedCurb = false,
  d100Roll = null,
  deferRoll = false,
  rng = Math.random
} = {}) {
  const eff = driverEff || computeDriverEffectiveness(vehicle, { driverSkill: effectiveSkill + skillPenalty, skillPenalty });
  const speedMs = Math.hypot(vehicle.vel?.vxFwdMs || 0, vehicle.vel?.vyRightMs || 0);
  const speedKmh = round1(speedMs * 3.6);
  const prevDrift = Math.abs(vehicle.telemetry?.driftAngleDeg || 0);
  const mode = vehicle.control?.mode || 'cruise';
  const speedNorm = clamp(speedMs / 45, 0, 1);
  const effMaxSteerRad = (arch.maxSteerDeg || 34) * (arch.isTracked ? 1.0 : (1.0 - 0.55 * speedNorm)) * DEG_TO_RAD;
  const ackermannDelta = Math.abs(steerCmd) * effMaxSteerRad;
  const estLatG = clamp((speedMs * speedMs * Math.tan(ackermannDelta)) / (Math.max(1.4, arch.wheelbaseM || 2.7) * GRAVITY), 0, 2.0);
  const muEff = arch.isTracked ? Math.min(1.05, surface.muPeak * surface.trackBonus) : surface.muPeak;

  const isDelibDrift = Boolean(handbrake || mode === 'apex_drift' || mode === 'reverse_j');
  const isDelibRamOrPit = Boolean(mode === 'ram' || mode === 'pit');
  const isSharpTurnHighSpeed = speedMs >= 11.1 && (Math.abs(steerCmd) >= 0.55 || estLatG > muEff * 0.68);
  const isHighSpeedEvasion = Boolean(evadingObstacle && speedMs >= 10.5);
  const isRecoveringSkid = prevDrift >= 10 && speedMs >= 7.0;
  const isBlownTireSpeed = blownCount > 0 && speedMs >= 12.0;

  let dangerReason = '';
  if (isDelibDrift) dangerReason = 'Deliberate Drift / Handbrake';
  else if (isDelibRamOrPit) dangerReason = mode === 'pit' ? 'Deliberate PIT Maneuver' : 'Deliberate Ramming';
  else if (isHighSpeedEvasion) dangerReason = 'High-Speed Obstacle Avoidance';
  else if (trippedCurb) dangerReason = 'Off-Road Curb / Guardrail Impact';
  else if (isSharpTurnHighSpeed) dangerReason = 'Sharp Turn at High Speed';
  else if (isRecoveringSkid) dangerReason = 'Skid Recovery';
  else if (isBlownTireSpeed) dangerReason = 'Driving with Blown Tire(s) at Speed';

  // Normal road driving, lane keeping & standard maneuvers do NOT trigger hidden failure rolls
  // unless attention drops dangerously low at highway/urban chase speeds!
  const severelyDistracted = eff.combinedLoadPct >= 50 || eff.effWatch < 0.45 || eff.effSteer < 0.45;
  if (!dangerReason && severelyDistracted && speedMs >= 14.0) {
    dangerReason = eff.tempLabel
      ? `Distracted Lane Control (${eff.tempLabel.split(' (')[0]})`
      : 'Distracted High-Speed Driving';
  }
  const needsCheck = speedMs >= 4.5 && Boolean(dangerReason);

  const factors = [`Base Skill ${effectiveSkill.toFixed(1)}`];
  let targetPct = 46 + effectiveSkill * 5.2;
  if (arch.hasEsc) { targetPct += 10; factors.push('ESC +10%'); }
  if (muEff < 0.70) {
    const muPen = Math.round((0.75 - muEff) * 40);
    targetPct -= muPen;
    factors.push(`${surface.label} -${muPen}%`);
  }
  if (estLatG > muEff * 0.65) {
    const overPen = Math.round(clamp((estLatG / Math.max(0.15, muEff) - 0.65) * 42, 2, 28));
    targetPct -= overPen;
    factors.push(`Corner Demand -${overPen}%`);
  }
  if (isHighSpeedEvasion) {
    const evPen = Math.round(clamp((speedMs - 10) * 1.1, 4, 22));
    targetPct -= evPen;
    factors.push(`Obstacle Evasion -${evPen}%`);
  }
  if (blownCount > 0) {
    const tirePen = blownCount * 16;
    targetPct -= tirePen;
    factors.push(`Blown Tire(s) -${tirePen}%`);
  }
  if (isDelibDrift) {
    targetPct -= 10;
    factors.push('Drift / Handbrake -10%');
  }
  if (skillPenalty > 0.2) {
    factors.push(`Crew Penalty -${Math.round(skillPenalty * 5)}%`);
  }

  // Channel-weighted Driver Attention & Distraction penalties
  const defW = Math.max(0, 1 - eff.effWatch);
  const defS = Math.max(0, 1 - eff.effSteer);
  const defP = Math.max(0, 1 - eff.effPedal);
  if (defW > 0.04 || defS > 0.04 || defP > 0.04) {
    let wWeight = 16;
    let sWeight = 18;
    let pWeight = 10;
    if (isHighSpeedEvasion || trippedCurb) { wWeight = 32; sWeight = 18; pWeight = 6; }
    else if (isSharpTurnHighSpeed || isRecoveringSkid || isBlownTireSpeed) { wWeight = 14; sWeight = 32; pWeight = 10; }
    else if (isDelibDrift || isDelibRamOrPit) { wWeight = 12; sWeight = 24; pWeight = 18; }
    const penW = Math.round(defW * wWeight);
    const penS = Math.round(defS * sWeight);
    const penP = Math.round(defP * pWeight);
    const totalAttnPen = penW + penS + penP;
    if (totalAttnPen > 0) {
      targetPct -= totalAttnPen;
      if (penW > 0) factors.push(`Road Watch ${Math.round(eff.effWatch * 100)}% -${penW}%`);
      if (penS > 0) factors.push(`Steering ${Math.round(eff.effSteer * 100)}% -${penS}%`);
      if (penP > 0) factors.push(`Pedals ${Math.round(eff.effPedal * 100)}% -${penP}%`);
      if (eff.combinedLoadPct >= 10) factors.push(`Distraction ${Math.round(eff.combinedLoadPct)}%`);
    }
  }

  targetPct = Math.round(clamp(targetPct, 5, 98));

  if (!needsCheck) {
    return {
      triggered: false,
      pending: false,
      passed: true,
      isAuto: true,
      roll: null,
      targetPct,
      margin: targetPct,
      dangerReason: '',
      headline: `Routine Driving — No Roll Needed (${surface.label})`,
      reason: `Competent driving (${speedKmh} km/h on ${surface.label}) — staying on road inside grip envelope.`,
      factors
    };
  }

  const hasCustom = Number.isFinite(Number(d100Roll)) && d100Roll !== null && d100Roll !== '' && Number(d100Roll) >= 1 && Number(d100Roll) <= 100;
  if (deferRoll && !hasCustom) {
    return {
      triggered: true,
      pending: true,
      passed: null,
      isAuto: false,
      roll: null,
      targetPct,
      margin: null,
      dangerReason,
      headline: `ROLL NEEDED: ${dangerReason} (Target ≤ ${targetPct}%)`,
      reason: `Awaiting d100 roll (${factors.join(', ')})`,
      factors
    };
  }
  const roll = hasCustom ? Math.round(Number(d100Roll)) : (Math.floor((rng || Math.random)() * 100) + 1);
  const passed = roll <= targetPct;
  const margin = targetPct - roll;
  return {
    triggered: true,
    pending: false,
    passed,
    isAuto: !hasCustom,
    roll,
    targetPct,
    margin,
    dangerReason,
    headline: `${dangerReason}: ${passed ? 'PASSED' : 'FAILED'} (${hasCustom ? 'Roll' : 'Auto'} ${roll} ${passed ? '≤' : '>'} ${targetPct}%)`,
    reason: passed
      ? `Driver held control (${factors.join(', ')})`
      : `Lost grip / over-cooked maneuver by ${Math.abs(margin)} (${factors.join(', ')})`,
    factors
  };
}

/**
 * Non-mutating pre-step inspection: determines whether stepping `rawVehicle`
 * requires a tabletop driving control d100 roll before advancing physics.
 */
export function inspectVehicleDriveCheck(rawVehicle, inputOpts = {}) {
  const v = normalizeVehicleState(rawVehicle);
  const arch = getEffectiveVehicleSpec(v);
  const surface = SURFACE_TYPES[inputOpts.surfaceKey] || SURFACE_TYPES.dry_asphalt;
  const driverSkill = clamp(Number.isFinite(inputOpts.driverSkill) ? inputOpts.driverSkill : v.driverSkill, 1, 10);
  const allVehicles = Array.isArray(inputOpts.allVehicles) ? inputOpts.allVehicles : [];
  const skillPenVal = Number(inputOpts.skillPenalty) || 0;
  const effectiveSkill = clamp(driverSkill - skillPenVal, 1, 10);
  const driverConscious = inputOpts.driverConscious !== false;
  const hasDriver = inputOpts.hasDriver !== false;

  if (!hasDriver || !driverConscious || v.telemetry.rolledOver) {
    return {
      triggered: false,
      pending: false,
      passed: !v.telemetry.rolledOver && hasDriver && driverConscious,
      isAuto: true,
      roll: null,
      targetPct: 0,
      margin: 0,
      dangerReason: '',
      headline: v.telemetry.rolledOver ? 'ROLLED OVER' : (!hasDriver ? 'UNMANNED VEHICLE' : 'DRIVER INCAPACITATED'),
      reason: 'No active driving check required.',
      factors: []
    };
  }

  const eff = computeDriverEffectiveness(v, {
    driverSkill,
    skillPenalty: skillPenVal,
    driverConscious,
    hasDriver
  });
  const roadSteer = typeof inputOpts.roadSteerFn === 'function'
    ? inputOpts.roadSteerFn(v, eff)
    : inputOpts.roadSteerRatio;
  const preBlown = v.modules.wheels.filter((w) => w.blown).length;
  const previewPedal = computeManeuverIntentInputs(v, allVehicles, {
    driverSkill: effectiveSkill,
    driverEff: eff,
    roadSteerRatio: roadSteer
  });

  return evaluateDrivingControlCheck(v, {
    arch,
    surface,
    effectiveSkill,
    skillPenalty: skillPenVal,
    driverEff: eff,
    steerCmd: previewPedal.steerRatio,
    handbrake: previewPedal.handbrake,
    blownCount: preBlown,
    evadingObstacle: Boolean(inputOpts.evadingObstacle),
    trippedCurb: Boolean(inputOpts.trippedCurb),
    d100Roll: inputOpts.d100Roll ?? null,
    deferRoll: true
  });
}

/**
 * Step a single vehicle through `dtSec` of physical drivetrain, slip-circle grip,
 * weight transfer, drifting, overheating, and rollover dynamics.
 */
export function stepVehiclePhysics(rawVehicle, inputOpts = {}, env = null, dtSec = 0.1) {
  const v = normalizeVehicleState(rawVehicle);
  const arch = getEffectiveVehicleSpec(v);
  const totalDt = clamp(Number(dtSec) || 0, 0, 5.0);
  if (totalDt <= 0) return v;

  const surface = SURFACE_TYPES[inputOpts.surfaceKey] || SURFACE_TYPES.dry_asphalt;
  const driverSkill = clamp(Number.isFinite(inputOpts.driverSkill) ? inputOpts.driverSkill : v.driverSkill, 1, 10);
  const slopeDeg = clamp(Number(inputOpts.slopeDeg) || 0, -25, 25);
  const allVehicles = Array.isArray(inputOpts.allVehicles) ? inputOpts.allVehicles : [];

  // Driver capability caps (wounds/intoxication + attention allocation + distractions)
  const skillPenVal = Number(inputOpts.skillPenalty) || 0;
  const effectiveSkill = clamp(driverSkill - skillPenVal, 1, 10);
  const driverConscious = inputOpts.driverConscious !== false;
  const hasDriver = inputOpts.hasDriver !== false;

  let eff = computeDriverEffectiveness(v, {
    driverSkill,
    skillPenalty: skillPenVal,
    driverConscious,
    hasDriver
  });

  // Track perception-response delay when a new hazard appears and Road Watch < 96%
  const hazardTag = inputOpts.evadingObstacle
    ? 'evade'
    : (v.control?.mode === 'brake_check' ? 'brake_check' : '');
  if (hazardTag && hazardTag !== v.driverAttention.activeHazardTag) {
    v.driverAttention.activeHazardTag = hazardTag;
    if (eff.effWatch < 0.96) {
      v.driverAttention.hazardReactionTimerSec = Math.max(0, round2(eff.reactionTimeSec - 0.65));
    }
  } else if (!hazardTag) {
    v.driverAttention.activeHazardTag = '';
    v.driverAttention.hazardReactionTimerSec = 0;
  }

  const getRoadSteer = (veh, effCtx = eff) => {
    if (typeof inputOpts.roadSteerFn === 'function') return inputOpts.roadSteerFn(veh, effCtx);
    return inputOpts.roadSteerRatio;
  };

  // Evaluate ONE transparent tabletop Driving Check for this step
  const preBlown = v.modules.wheels.filter((w) => w.blown).length;
  const previewPedal = (!hasDriver || !driverConscious || v.telemetry.rolledOver)
    ? { throttle: 0, brake: 0, handbrake: false, steerRatio: 0 }
    : computeManeuverIntentInputs(v, allVehicles, { driverSkill: effectiveSkill, driverEff: eff, roadSteerRatio: getRoadSteer(v, eff) });
  const driveCheck = (!hasDriver || !driverConscious)
    ? {
        triggered: true,
        passed: false,
        isAuto: true,
        roll: 100,
        targetPct: 0,
        margin: -100,
        headline: !hasDriver ? 'UNMANNED VEHICLE (No Driver)' : 'DRIVER INCAPACITATED',
        reason: 'Zero steering/throttle control; vehicle coasts uncontrollably.',
        factors: []
      }
    : evaluateDrivingControlCheck(v, {
        arch,
        surface,
        effectiveSkill,
        skillPenalty: skillPenVal,
        driverEff: eff,
        steerCmd: previewPedal.steerRatio,
        handbrake: previewPedal.handbrake,
        blownCount: preBlown,
        evadingObstacle: Boolean(inputOpts.evadingObstacle),
        trippedCurb: Boolean(inputOpts.trippedCurb),
        d100Roll: inputOpts.d100Roll,
        rng: inputOpts.rng
      });
  if (driveCheck.triggered && !driveCheck.passed && Math.hypot(v.vel.vxFwdMs, v.vel.vyRightMs) > 6) {
    // Failed control check kicks yaw/slip proportionate to fail margin
    const kickDir = Math.abs(previewPedal.steerRatio) > 0.08 ? Math.sign(previewPedal.steerRatio) : (Math.sign(v.vel.yawRateDegS) || 1);
    const kickScale = clamp(12 + Math.abs(driveCheck.margin) * 0.75, 10, 55);
    v.vel.yawRateDegS = (v.vel.yawRateDegS || 0) + kickDir * kickScale * Math.min(1, totalDt);
  }

  const subSteps = Math.max(1, Math.ceil(totalDt / 0.05));
  const h = totalDt / subSteps;
  const rhoAir = computeAirDensityKgM3(env);

  for (let s = 0; s < subSteps; s++) {
    // Tick down temporary distractions (driver shooting, manual shifting) and hazard reaction queue
    if (v.driverAttention.tempRemainingSec > 0) {
      v.driverAttention.tempRemainingSec = Math.max(0, v.driverAttention.tempRemainingSec - h);
      if (v.driverAttention.tempRemainingSec <= 0.001) {
        v.driverAttention.tempRemainingSec = 0;
        v.driverAttention.tempDistractionKey = null;
        v.driverAttention.tempDistractionPct = 0;
      }
    }
    if (v.driverAttention.hazardReactionTimerSec > 0) {
      v.driverAttention.hazardReactionTimerSec = Math.max(0, v.driverAttention.hazardReactionTimerSec - h);
    }

    eff = computeDriverEffectiveness(v, {
      driverSkill,
      skillPenalty: skillPenVal,
      driverConscious,
      hasDriver
    });

    // Starter crank countdown
    if (v.drivetrain.engineStalled && v.drivetrain.restartRemainingSec > 0) {
      v.drivetrain.restartRemainingSec = Math.max(0, v.drivetrain.restartRemainingSec - h);
      if (v.drivetrain.restartRemainingSec <= 0.001 && v.modules.engine > 15 && v.modules.fuelLitres > 0.1) {
        v.drivetrain.engineStalled = false;
        v.drivetrain.rpm = arch.engine.idleRpm;
      }
    }

    if (v.drivetrain.shiftDelaySec > 0) {
      v.drivetrain.shiftDelaySec = Math.max(0, v.drivetrain.shiftDelaySec - h);
    }
    if ((v.modules.empDisabledSec || 0) > 0) {
      v.modules.empDisabledSec = Math.max(0, v.modules.empDisabledSec - h);
    }
    if (v.energyShield?.enabled) {
      stepEnergyShield(v.energyShield, h);
    }

    // Coolant thermal load if radiator damaged + intercooler heat soak
    if (!v.drivetrain.engineStalled && v.modules.engine > 15) {
      const heatGen = 0.08 * (v.drivetrain.rpm / Math.max(1000, arch.engine.redlineRpm));
      const coolMult = arch.engine?.coolingMult || 1.0;
      const radCooling = 0.10 * (v.modules.radiator / 100) * coolMult;
      v.modules.engineTempC = clamp((v.modules.engineTempC ?? 90) + (heatGen - radCooling) * 8.5 * h, 75, 138);
      if (v.modules.engineTempC > 118) {
        v.modules.engine = clamp(v.modules.engine - (v.modules.engineTempC - 118) * 0.25 * h, 0, 100);
      }
    }
    if (arch.powertrain?.aspiration && arch.powertrain.aspiration !== 'na') {
      const boostLoad = Math.max(0, (v.drivetrain.boostPsi || 0) - 4);
      const icMode = arch.powertrain.boltOns?.intercooler || 'none';
      const icGain = icMode === 'fmic_race' ? 0.22 : (icMode === 'stock_smic' ? 0.55 : 1.0);
      const airflowCool = 1.6 + Math.abs(v.vel.vxFwdMs) * 0.14;
      v.modules.heatSoakPct = clamp((v.modules.heatSoakPct || 0) + (boostLoad * 0.65 * icGain - airflowCool) * h, 0, 100);
    } else {
      v.modules.heatSoakPct = Math.max(0, (v.modules.heatSoakPct || 0) - 3.5 * h);
    }

    if (v.modules.engine <= 15 || v.modules.fuelLitres <= 0.05 || v.telemetry.rolledOver || ((v.modules.empDisabledSec || 0) > 0 && (arch.engine?.fuelType === 'electric' || arch.propulsionType === 'hover' || arch.propulsionType === 'walker'))) {
      v.drivetrain.engineStalled = true;
      v.drivetrain.rpm = 0;
    }

    let pedal;
    if (!hasDriver || !driverConscious || v.telemetry.rolledOver) {
      pedal = { throttle: 0, brake: 0, handbrake: false, steerRatio: v.control.steerRatio * 0.5, targetGear: v.drivetrain.gear };
      v.driverAttention.actThrottle = 0;
      v.driverAttention.actBrake = 0;
      v.driverAttention.actSteer = pedal.steerRatio;
    } else {
      const reactionFrozen = v.driverAttention.hazardReactionTimerSec > 0;
      const rawIntent = computeManeuverIntentInputs(v, allVehicles, {
        driverSkill: effectiveSkill,
        driverEff: eff,
        roadSteerRatio: getRoadSteer(v, { ...eff, waitingReaction: reactionFrozen })
      });

      if (reactionFrozen) {
        // Still looking away / reacting to sudden obstacle or brake cue — holds prior pedal & sluggish steer
        rawIntent.brake = Math.min(rawIntent.brake, v.driverAttention.actBrake);
        rawIntent.throttle = Math.max(rawIntent.throttle, v.driverAttention.actThrottle * 0.85);
      }

      const tgtThrottle = clamp(rawIntent.throttle * eff.maxThrottleScale, 0, 1);
      const tgtBrake = clamp(rawIntent.brake * eff.maxBrakeScale, 0, 1);
      const distPhase = ((v.pos?.xM || 0) * 0.09 + (v.pos?.yM || 0) * 0.07);
      const steerWander = eff.steerWanderAmp > 0 ? Math.sin(distPhase) * eff.steerWanderAmp : 0;
      const tgtSteer = clamp(rawIntent.steerRatio + steerWander, -1, 1);

      const moveToward = (cur, tgt, maxStep) => {
        const diff = tgt - cur;
        return Math.abs(diff) <= maxStep ? tgt : cur + Math.sign(diff) * maxStep;
      };

      // Focused drivers act immediately at baseline responsiveness; distracted drivers ramp slower
      const fastTrack = eff.effSteer >= 0.97 && eff.effPedal >= 0.97;
      v.driverAttention.actThrottle = fastTrack ? tgtThrottle : moveToward(v.driverAttention.actThrottle, tgtThrottle, eff.pedalRatePerSec * h);
      v.driverAttention.actBrake = fastTrack ? tgtBrake : moveToward(v.driverAttention.actBrake, tgtBrake, eff.pedalRatePerSec * h);
      v.driverAttention.actSteer = fastTrack ? tgtSteer : moveToward(v.driverAttention.actSteer, tgtSteer, eff.maxSteerRatePerSec * h);

      pedal = {
        throttle: v.driverAttention.actThrottle,
        brake: v.driverAttention.actBrake,
        handbrake: rawIntent.handbrake,
        steerRatio: v.driverAttention.actSteer,
        targetGear: rawIntent.targetGear
      };
    }

    // Check blown tires / thrown tracks & drivetrain mobility
    const blownCount = v.modules.wheels.filter((w) => w.blown).length;
    const isThrownTrack = arch.isTracked && blownCount >= 1;
    v.telemetry.immobilized = v.telemetry.rolledOver || isThrownTrack || (v.drivetrain.engineStalled && Math.abs(v.vel.vxFwdMs) < 0.3);

    // Steering angle degraded by steering module damage + high speed sensitivity
    const steerHealth = clamp(v.modules.steering / 100, 0.15, 1.0);
    const speedNorm = clamp(Math.abs(v.vel.vxFwdMs) / 45, 0, 1);
    const maxEffSteerDeg = arch.maxSteerDeg * steerHealth * (arch.isTracked ? 1.0 : (1.0 - 0.55 * speedNorm));
    const deltaRad = pedal.steerRatio * maxEffSteerDeg * DEG_TO_RAD;

    // Gearbox ratio lookup, shift logic & temporary manual gear-shift distraction
    const ratios = arch.transmission.gearRatios;
    const transHealth = clamp(v.modules.transmission / 100, 0.15, 1.0);
    const lowRangeMult = (arch.powertrain?.drivetrain?.hasLowRange && v.drivetrain.lowRangeEngaged) ? 2.42 : 1.0;
    const prevGear = v.drivetrain.gear;
    const isManualCar = arch.transmission.type === 'manual' || v.drivetrain.gearMode === 'manual';
    let gear = prevGear;
    if (v.drivetrain.gearMode === 'auto' && !v.drivetrain.engineStalled && v.drivetrain.shiftDelaySec <= 0) {
      if (pedal.targetGear === -1 && v.vel.vxFwdMs < 2.0) {
        gear = -1;
      } else {
        if (gear < 1) gear = 1;
        const currRatio = ratios[clamp(gear - 1, 0, ratios.length - 1)] * arch.transmission.finalDrive * lowRangeMult;
        const estRpm = (Math.abs(v.vel.vxFwdMs) / arch.wheelRadiusM) * (60 / TWO_PI) * currRatio;
        const upShiftRpm = arch.engine.peakPowerRpm * (0.85 + 0.013 * effectiveSkill);
        const downShiftRpm = Math.max(arch.engine.idleRpm * 1.45, arch.engine.peakTorqueRpm * 0.72);
        if (estRpm > upShiftRpm && gear < ratios.length && pedal.throttle > 0.25) {
          gear += 1;
          v.drivetrain.shiftDelaySec = arch.transmission.shiftTimeSec * (1.2 - 0.04 * effectiveSkill) * (isManualCar ? eff.manualShiftDelayMult : 1.0);
        } else if (estRpm < downShiftRpm && gear > 1) {
          gear -= 1;
          v.drivetrain.shiftDelaySec = arch.transmission.shiftTimeSec * 0.75 * (isManualCar ? eff.manualShiftDelayMult : 1.0);
        }
      }
    } else if (v.drivetrain.gearMode === 'manual') {
      gear = clamp(Math.round(pedal.targetGear ?? gear), -1, ratios.length);
      if (gear !== prevGear && !v.drivetrain.engineStalled) {
        v.drivetrain.shiftDelaySec = arch.transmission.shiftTimeSec * (1.15 - 0.03 * effectiveSkill) * eff.manualShiftDelayMult;
      }
    }
    if (gear !== prevGear && isManualCar && !v.drivetrain.engineStalled) {
      const shiftDistDur = clamp((arch.transmission.shiftTimeSec || 0.48) * 1.85 * eff.manualShiftDelayMult, 0.70, 1.8);
      triggerDriverTemporaryDistraction(v, 'gear_shift', shiftDistDur);
    }
    v.drivetrain.gear = gear;

    // Coupled engine RPM, forced induction spool, N2O & clutch slip
    let driveForceN = 0;
    const isNeutralOrShifting = gear === 0 || v.drivetrain.shiftDelaySec > 0;
    const rawGearRatio = gear === -1 ? -arch.transmission.reverseRatio : (gear > 0 ? ratios[gear - 1] : 0);
    const totalRatio = rawGearRatio * arch.transmission.finalDrive * lowRangeMult;
    const pt = arch.powertrain;

    if (v.drivetrain.engineStalled) {
      v.drivetrain.rpm = 0;
      v.drivetrain.boostPsi = 0;
      v.drivetrain.clutchSlipPct = 0;
    } else if (isNeutralOrShifting || isThrownTrack) {
      const freeTarget = arch.engine.idleRpm + pedal.throttle * (arch.engine.redlineRpm - arch.engine.idleRpm);
      v.drivetrain.rpm += (freeTarget - v.drivetrain.rpm) * clamp(6.0 * h, 0, 1);
      v.drivetrain.boostPsi = Math.max(0, (v.drivetrain.boostPsi || 0) - 24 * h);
      v.drivetrain.clutchSlipPct = 0;
    } else {
      const wheelRpm = (v.vel.vxFwdMs / arch.wheelRadiusM) * (60 / TWO_PI);
      const coupledRpm = wheelRpm * totalRatio;
      const isAutoOrHydro = arch.transmission.type === 'auto' || arch.transmission.type === 'hydrostatic';
      // Torque converter / skilled clutch slip protects launch below 12 km/h (degrades if Pedalling attention is low)
      const pedalFocusReady = (eff.effPedal ?? 1.0) >= 0.45;
      const clutchLaunchProtect = isAutoOrHydro
        ? Math.max(arch.engine.idleRpm, Math.abs(coupledRpm))
        : (Math.abs(gear) <= 1 && ((pedal.throttle > 0.1 && pedalFocusReady) || (effectiveSkill >= 5 && pedalFocusReady))
          ? Math.max(arch.engine.idleRpm * (0.95 + 0.04 * effectiveSkill), coupledRpm)
          : coupledRpm);

      v.drivetrain.rpm = clamp(clutchLaunchProtect, 0, arch.engine.redlineRpm + 600);

      // Physical stall check: lugging in too tall a gear OR heavy brake lock without clutch in manual
      const lugThreshold = arch.engine.stallRpm * (1.0 - 0.03 * effectiveSkill) + eff.pedalStallPenalty;
      const brakeSkillFloor = Math.max(3, effectiveSkill - (1 - (eff.effPedal ?? 1.0)) * 4);
      const wheelLockManualStall = !isAutoOrHydro && pedal.brake > 0.72 && Math.abs(v.vel.vxFwdMs) < 3.5 && brakeSkillFloor < 7;
      if ((v.drivetrain.rpm < lugThreshold && Math.abs(gear) >= 2 && !isAutoOrHydro) || wheelLockManualStall) {
        v.drivetrain.engineStalled = true;
        v.drivetrain.rpm = 0;
        v.drivetrain.boostPsi = 0;
        v.drivetrain.clutchSlipPct = 0;
      } else {
        // Turbo / Supercharger dynamic boost spool lag
        if (pt?.usePhysicalBuilder && pt.aspiration && pt.aspiration !== 'na') {
          const tgtPsi = evaluateThermodynamicEngineAtRpm(pt, v.drivetrain.rpm, { throttle: pedal.throttle, env }).targetBoostPsi;
          const lagTau = pt.aspiration === 'supercharger' ? 0.06 : Math.max(0.14, (pt.turboAr || 0.65) * 1.15);
          const spoolStep = clamp(h / lagTau, 0, 1);
          const dropStep = clamp(h / 0.16, 0, 1);
          const alpha = tgtPsi >= (v.drivetrain.boostPsi || 0) ? spoolStep : dropStep;
          v.drivetrain.boostPsi = round1(Math.max(0, (v.drivetrain.boostPsi || 0) + (tgtPsi - (v.drivetrain.boostPsi || 0)) * alpha));
        } else {
          v.drivetrain.boostPsi = 0;
        }

        // Nitrous oxide (N2O) arm & bottle duration
        const hasN2o = Boolean(pt?.boltOns?.nitrous && pt.boltOns.nitrous !== 'none');
        const nitrousActive = hasN2o && Boolean(v.drivetrain.nitrousArmed) && (v.drivetrain.nitrousRemainingSec || 0) > 0 && pedal.throttle >= 0.7;
        if (nitrousActive) {
          v.drivetrain.nitrousRemainingSec = Math.max(0, (v.drivetrain.nitrousRemainingSec || 0) - h);
        }

        const rawEngTorque = computeEngineTorqueNm(arch.engine, v.drivetrain.rpm, pedal.throttle, v.modules.engine, false, {
          boostPsiOverride: pt?.usePhysicalBuilder ? v.drivetrain.boostPsi : null,
          nitrousActive,
          env,
          heatSoakPct: v.modules.heatSoakPct || 0
        });

        // Clutch torque capacity clamp & thermal overheat fade
        const clutchThermMult = (v.modules.clutchTempC || 45) > 250
          ? clamp(1 - ((v.modules.clutchTempC - 250) / 280), 0.52, 1.0)
          : 1.0;
        const clutchCap = Math.max(100, (arch.clutchSpec?.capacityNm || 99999) * clutchThermMult);
        let effTorque = rawEngTorque;
        const checkClutchSlip = !isAutoOrHydro || v.drivetrain.gearMode === 'manual';
        if (checkClutchSlip && rawEngTorque > clutchCap) {
          v.drivetrain.clutchSlipPct = round1(clamp(((rawEngTorque - clutchCap) / Math.max(1, rawEngTorque)) * 100, 0, 95));
          effTorque = clutchCap;
          v.modules.clutchTempC = clamp((v.modules.clutchTempC || 45) + (rawEngTorque - clutchCap) * 0.14 * h, 45, 520);
        } else {
          v.drivetrain.clutchSlipPct = 0;
          v.modules.clutchTempC = Math.max(45, (v.modules.clutchTempC || 45) - 6.5 * h);
        }

        const converterMult = isAutoOrHydro && Math.abs(v.vel.vxFwdMs) < 6 ? 1.55 : 1.0;
        const fuelBurnL = Math.max(0.0002, Math.abs(effTorque) * 0.000018 * h);
        v.modules.fuelLitres = Math.max(0, v.modules.fuelLitres - (v.modules.fuelLeaking ? fuelBurnL * 8 : fuelBurnL));
        driveForceN = (effTorque * totalRatio * arch.transmission.efficiency * transHealth * converterMult) / arch.wheelRadiusM;
      }
    }

    // Tracked / hover / tire-compound surface traction & flat tire degradation
    const propTypeTraction = arch.propulsionType || (arch.isHover ? 'hover' : arch.isWalker ? 'walker' : arch.isTracked ? 'tracked' : 'wheeled');
    const tireSpec = arch.tireSpec || { dryScale: 1, wetScale: 1, gravelScale: 1, mudScale: 1, iceScale: 1, coldPen: 0 };
    let compoundScale = 1.0;
    if (propTypeTraction === 'wheeled') {
      if (surface.key === 'dry_asphalt') compoundScale = tireSpec.dryScale ?? 1.0;
      else if (surface.key === 'wet_asphalt') compoundScale = tireSpec.wetScale ?? 1.0;
      else if (surface.key === 'gravel') compoundScale = tireSpec.gravelScale ?? 1.0;
      else if (surface.key === 'dirt_mud' || surface.key === 'offroad_rough') compoundScale = tireSpec.mudScale ?? 1.0;
      else if (surface.key === 'ice_snow') compoundScale = tireSpec.iceScale ?? 1.0;
      const coldPen = tireSpec.coldPen ?? tireSpec.coldGripPenalty ?? 0;
      if (Number.isFinite(Number(env?.tempC)) && Number(env.tempC) < 5 && coldPen > 0) {
        compoundScale *= 1 - coldPen * clamp((5 - Number(env.tempC)) / 15, 0, 1);
      }
    }
    const tireWetRainFactor = env?.rainIntensity ? clamp(1 - 0.25 * env.rainIntensity, 0.7, 1.0) : 1.0;
    const baseMuPeak = (propTypeTraction === 'hover'
      ? Math.max(0.78, surface.muPeak)
      : arch.isTracked
        ? Math.min(1.05, surface.muPeak * surface.trackBonus)
        : surface.muPeak * compoundScale) * tireWetRainFactor;
    const baseMuSlide = (propTypeTraction === 'hover'
      ? Math.max(0.68, surface.muSlide)
      : arch.isTracked
        ? Math.min(0.92, surface.muSlide * surface.trackBonus)
        : surface.muSlide * compoundScale) * tireWetRainFactor;
    const flatGripLoss = blownCount > 0
      ? (arch.runFlatTires ? clamp(1 - 0.16 * blownCount, 0.45, 1.0) : clamp(1 - 0.34 * blownCount, 0.22, 1.0))
      : 1.0;

    // Static + dynamic axle loads (scaled by local planetary gravityG)
    const effGravity = GRAVITY * clamp(Number.isFinite(Number(env?.gravityG)) ? Number(env.gravityG) : 1.0, 0.05, 5.0);
    const weightN = arch.massKg * effGravity * Math.cos(slopeDeg * DEG_TO_RAD);
    const prevAx = (v._lastAxMs2 || 0);
    const dLoad = clamp(arch.massKg * prevAx * (arch.cgHeightM / Math.max(1.2, arch.wheelbaseM)), -0.35 * weightN, 0.35 * weightN);
    const fzFront = Math.max(0.15 * weightN, 0.52 * weightN - dLoad);
    const fzRear = Math.max(0.15 * weightN, 0.48 * weightN + dLoad);

    // Braking thermal heating/fade + front/rear balance (65/35; handbrake locks rear!)
    const brakeSpec = arch.brakeSpec || { fadeStartC: 360, fadeSpanC: 240, coolRate: 1.0 };
    const absEfficiency = arch.hasAbs || effectiveSkill >= 8 ? 0.96 : 0.78;
    const brakePowerWatt = pedal.brake * arch.massKg * effGravity * arch.maxBrakeDecelG * Math.abs(v.vel.vxFwdMs);
    const brakeHeatAdd = (brakePowerWatt / Math.max(18000, arch.massKg * 26)) * h;
    const brakeCoolDrop = (1.8 + Math.abs(v.vel.vxFwdMs) * 0.28) * (brakeSpec.coolRate || 1.0) * h;
    v.modules.brakeTempC = round1(clamp((v.modules.brakeTempC ?? 35) + brakeHeatAdd - brakeCoolDrop, Math.max(15, Number(env?.tempC ?? 20)), 980));
    const fadeStart = brakeSpec.fadeStartC ?? 360;
    const fadeSpan = brakeSpec.fadeSpanC ?? 240;
    const brakeFadeMult = v.modules.brakeTempC > fadeStart
      ? clamp(1 - ((v.modules.brakeTempC - fadeStart) / Math.max(80, fadeSpan)) * 0.58, 0.42, 1.0)
      : 1.0;

    const maxBrakeForce = arch.massKg * effGravity * arch.maxBrakeDecelG * absEfficiency * flatGripLoss * brakeFadeMult;
    const speedSign = Math.abs(v.vel.vxFwdMs) > 0.15 ? Math.sign(v.vel.vxFwdMs) : 0;
    const brakeForceTotal = pedal.brake * maxBrakeForce;
    const fxBrakeFront = -speedSign * brakeForceTotal * 0.65;
    const fxBrakeRear = -speedSign * (brakeForceTotal * 0.35 + (pedal.handbrake ? maxBrakeForce * 0.45 : 0));

    // Distribute drive force by drivetrain layout
    let fxDriveFront = 0;
    let fxDriveRear = 0;
    if (arch.driveType === 'fwd') fxDriveFront = driveForceN;
    else if (arch.driveType === 'rwd' || arch.driveType === 'moto') fxDriveRear = driveForceN;
    else {
      fxDriveFront = driveForceN * 0.45;
      fxDriveRear = driveForceN * 0.55;
    }

    // Clamp longitudinal wheel force to surface friction circle
    const muMaxF = baseMuPeak * flatGripLoss;
    const muMaxR = baseMuPeak * flatGripLoss;
    const fxFrontCmd = fxDriveFront + fxBrakeFront;
    const fxRearCmd = fxDriveRear + fxBrakeRear;
    const fxFront = isThrownTrack ? -speedSign * weightN * 0.45 : clamp(fxFrontCmd, -muMaxF * fzFront, muMaxF * fzFront);
    const fxRear = isThrownTrack ? -speedSign * weightN * 0.45 : clamp(fxRearCmd, -muMaxR * fzRear, muMaxR * fzRear);

    // Lateral slip angles in local (fwd, right) coordinates
    const vxAbs = Math.abs(v.vel.vxFwdMs);
    const vxSafe = Math.max(1.2, vxAbs);
    const yawRadS = v.vel.yawRateDegS * DEG_TO_RAD;
    const halfWb = arch.wheelbaseM * 0.5;

    const alphaFront = Math.atan2(v.vel.vyRightMs + halfWb * yawRadS, vxSafe) - (v.vel.vxFwdMs >= -0.5 ? deltaRad : -deltaRad);
    const alphaRear = Math.atan2(v.vel.vyRightMs - halfWb * yawRadS, vxSafe);

    // Friction circle budget remaining for lateral grip after drive/brake + differential/suspension behavior
    const diffSpec = arch.diffSpec || { cornerTraction: 0.72, driftMult: 1.06, slowDrag: 0 };
    const suspSpec = arch.suspSpec || { cornerStiffMult: 1.0, ssfMult: 1.0 };
    const diffThrottleBoost = 1.0 + ((diffSpec.cornerTraction ?? 0.72) - 0.72) * 0.28 * clamp(pedal.throttle, 0, 1);
    const latMuScaleR = (pedal.handbrake ? 0.32 : 1.0) * diffThrottleBoost;
    const fyCapFront = Math.sqrt(Math.max(0, (muMaxF * fzFront * (1 - (diffSpec.slowDrag || 0) * 0.5)) ** 2 - (0.85 * fxFront) ** 2));
    const fyCapRear = Math.sqrt(Math.max(0, (muMaxR * fzRear * latMuScaleR) ** 2 - (0.90 * fxRear) ** 2));

    const cornerStiffF = 11.8 * fzFront * (suspSpec.cornerStiffMult || 1.0);
    const cornerStiffR = 11.4 * fzRear * (arch.hasEsc ? 1.15 : 1.0) * (suspSpec.cornerStiffMult || 1.0);
    const fyFrontRaw = -cornerStiffF * Math.atan(alphaFront);
    const fyRearRaw = -cornerStiffR * Math.atan(alphaRear);

    const fyFront = Math.abs(fyFrontRaw) > fyCapFront
      ? Math.sign(fyFrontRaw) * Math.min(Math.abs(fyFrontRaw), fyCapFront * (baseMuSlide / Math.max(0.1, baseMuPeak)))
      : fyFrontRaw;
    const fyRear = Math.abs(fyRearRaw) > fyCapRear
      ? Math.sign(fyRearRaw) * Math.min(Math.abs(fyRearRaw), fyCapRear * (baseMuSlide / Math.max(0.1, baseMuPeak)))
      : fyRearRaw;

    // Aero drag + rolling resistance + slope + uneven flat-tire pull yaw
    const propType = arch.propulsionType || (arch.isHover ? 'hover' : arch.isWalker ? 'walker' : arch.isTracked ? 'tracked' : 'wheeled');
    const dragN = 0.5 * rhoAir * arch.dragCd * arch.frontalAreaM2 * v.vel.vxFwdMs * vxAbs;
    const baseCrrEff = propType === 'hover'
      ? 0.014
      : propType === 'walker'
        ? Math.min(surface.crr, 0.032)
        : (arch.isTracked ? surface.crr * 0.65 : surface.crr);
    const crrEff = baseCrrEff * (1 + 0.45 * blownCount);
    const rollN = speedSign * crrEff * weightN;
    const gradeN = -arch.massKg * effGravity * Math.sin(slopeDeg * DEG_TO_RAD);

    let flatPullTorqueNm = 0;
    v.modules.wheels.forEach((w) => {
      if (!w.blown) return;
      if (w.key === 'fl' || w.key === 'rl' || w.key === 'left_track') flatPullTorqueNm -= 1450 * clamp(vxAbs / 12, 0.2, 1.5);
      if (w.key === 'fr' || w.key === 'rr' || w.key === 'right_track') flatPullTorqueNm += 1450 * clamp(vxAbs / 12, 0.2, 1.5);
    });

    // Equations of motion in local frame (include Coriolis centripetal term)
    const sumFx = fxFront + fxRear - dragN - rollN + gradeN;
    const sumFy = fyFront + fyRear;
    const iz = (1 / 12) * arch.massKg * (arch.lengthM ** 2 + arch.widthM ** 2);
    // Tracked vehicles have massive neutral/differential yaw torque authority
    const trackYawTorque = arch.isTracked ? pedal.steerRatio * arch.massKg * 1.45 * clamp(1 - vxAbs / 24, 0.35, 1.0) : 0;
    const yawDamping = -yawRadS * arch.massKg * (arch.isTracked ? 3.8 : 1.35);
    const sumMz = halfWb * fyFront - halfWb * fyRear + flatPullTorqueNm + trackYawTorque + yawDamping;

    const axLocal = sumFx / arch.massKg;
    const ayLocal = sumFy / arch.massKg;
    v._lastAxMs2 = axLocal;

    const dvx = (axLocal + yawRadS * v.vel.vyRightMs) * h;
    const dvy = (ayLocal - yawRadS * v.vel.vxFwdMs) * h;
    const dYaw = (sumMz / iz) * h;

    // Prevent micro rolling jitter at full stop when braking
    if (Math.abs(v.vel.vxFwdMs) < 0.25 && Math.abs(pedal.throttle) < 0.05 && (pedal.brake > 0.1 || Math.abs(driveForceN) < 50)) {
      v.vel.vxFwdMs = 0;
      v.vel.vyRightMs = 0;
      v.vel.yawRateDegS = 0;
    } else {
      v.vel.vxFwdMs += dvx;
      v.vel.vyRightMs += dvy;
      v.vel.yawRateDegS = (yawRadS + dYaw) * RAD_TO_DEG;
    }

    // Update world position & heading (heading 0° = +y North, 90° = +x East)
    const midHeadRad = normalizeAngleDeg(v.pos.facingDeg + 0.5 * v.vel.yawRateDegS * h) * DEG_TO_RAD;
    const worldVx = v.vel.vxFwdMs * Math.sin(midHeadRad) + v.vel.vyRightMs * Math.cos(midHeadRad);
    const worldVy = v.vel.vxFwdMs * Math.cos(midHeadRad) - v.vel.vyRightMs * Math.sin(midHeadRad);
    v.pos.xM = round2(v.pos.xM + worldVx * h);
    v.pos.yM = round2(v.pos.yM + worldVy * h);
    v.pos.facingDeg = round2(normalizeAngleDeg(v.pos.facingDeg + v.vel.yawRateDegS * h));

    // Rollover stability check: lateral G vs SSF = track / (2 * cgHeight) * suspension SSF modifier
    const ssf = (arch.trackWidthM / Math.max(0.4, 2 * arch.cgHeightM)) * (arch.suspSpec?.ssfMult ?? 1.0);
    const latG = Math.abs(ayLocal) / GRAVITY;
    const tripFactor = inputOpts.trippedCurb ? 0.72 : (surface.key === 'offroad_rough' ? 0.88 : 1.05);
    if (propType !== 'hover' && propType !== 'walker' && latG > ssf * tripFactor && Math.hypot(v.vel.vxFwdMs, v.vel.vyRightMs) > 9.5) {
      v.telemetry.rolledOver = true;
    }

    v.telemetry.latAccelG = round2(ayLocal / GRAVITY);
    v.telemetry.longAccelG = round2(axLocal / GRAVITY);
  }

  delete v._lastAxMs2;

  const totalSpeedMs = Math.hypot(v.vel.vxFwdMs, v.vel.vyRightMs);
  const driftRad = totalSpeedMs > 1.8 ? Math.atan2(v.vel.vyRightMs, Math.max(0.5, Math.abs(v.vel.vxFwdMs))) : 0;
  const driftDeg = round1(driftRad * RAD_TO_DEG);

  v.vel.vxFwdMs = round2(v.vel.vxFwdMs);
  v.vel.vyRightMs = round2(v.vel.vyRightMs);
  v.vel.yawRateDegS = round1(v.vel.yawRateDegS);
  v.drivetrain.rpm = Math.round(v.drivetrain.rpm);
  v.telemetry.speedMs = round2(totalSpeedMs);
  v.telemetry.speedKmh = round1(totalSpeedMs * 3.6);
  v.telemetry.driftAngleDeg = driftDeg;
  v.telemetry.isDrifting = Math.abs(driftDeg) >= 10 && Math.abs(driftDeg) <= 55 && totalSpeedMs > 5.0;
  v.telemetry.isSpunOut = Math.abs(driftDeg) > 55 && totalSpeedMs > 4.0;

  let whyExtra = `Slip ${driftDeg.toFixed(1)}° on ${surface.label} (${Math.abs(v.telemetry.latAccelG || 0).toFixed(2)} G lat, ${v.drivetrain.engineStalled ? 'STALLED' : `G${v.drivetrain.gear} @ ${v.drivetrain.rpm} RPM`}).`;
  if (v.telemetry.rolledOver) whyExtra = `ROLLOVER! Lateral load exceeded stability limit on ${surface.label}.`;
  else if (v.telemetry.isSpunOut) whyExtra = `SPINOUT (${driftDeg.toFixed(1)}° slip): rear tires saturated beyond counter-steer authority.`;
  else if (v.telemetry.isDrifting) whyExtra = `DRIFT (${driftDeg.toFixed(1)}° slip): rear axle broke lateral grip limit (${surface.label}).`;
  else if (v.drivetrain.engineStalled) whyExtra = `ENGINE STALLED (RPM fell below ${arch.engine.stallRpm} stall threshold in gear ${v.drivetrain.gear}).`;

  v.telemetry.driverEff = computeDriverEffectiveness(v, {
    driverSkill,
    skillPenalty: skillPenVal,
    driverConscious,
    hasDriver
  });
  v.telemetry.lastDriveCheck = Object.assign({}, driveCheck, { whyText: whyExtra });

  return v;
}

/**
 * Compute physical impulse, peak crash G-force, structural damage, and occupant crash G-severity
 * for vehicle-vs-barrier or vehicle-vs-vehicle collisions / ramming / PIT maneuvers.
 */
export function resolveVehicleImpactPhysics({
  vehicleA,
  vehicleB = null, // null = rigid barrier / tree / guardrail
  barrierMassKg = 1e7,
  barrierStiffnessKNm = 2800,
  impactAngleDeg = 0, // 0 = head-on along A's forward axis, 90 = broadside T-bone
  restitution = 0.20,
  isPitManeuver = false
}) {
  const a = normalizeVehicleState(vehicleA);
  const archA = getEffectiveVehicleSpec(a);
  const mA = archA.massKg;

  const b = vehicleB ? normalizeVehicleState(vehicleB) : null;
  const archB = b ? getEffectiveVehicleSpec(b) : null;
  const mB = archB ? archB.massKg : barrierMassKg;

  // Closing speed along impact axis
  const aWorldVx = a.vel.vxFwdMs * Math.sin(a.pos.facingDeg * DEG_TO_RAD) + a.vel.vyRightMs * Math.cos(a.pos.facingDeg * DEG_TO_RAD);
  const aWorldVy = a.vel.vxFwdMs * Math.cos(a.pos.facingDeg * DEG_TO_RAD) - a.vel.vyRightMs * Math.sin(a.pos.facingDeg * DEG_TO_RAD);
  const bWorldVx = b ? (b.vel.vxFwdMs * Math.sin(b.pos.facingDeg * DEG_TO_RAD) + b.vel.vyRightMs * Math.cos(b.pos.facingDeg * DEG_TO_RAD)) : 0;
  const bWorldVy = b ? (b.vel.vxFwdMs * Math.cos(b.pos.facingDeg * DEG_TO_RAD) - b.vel.vyRightMs * Math.sin(b.pos.facingDeg * DEG_TO_RAD)) : 0;

  const relVx = aWorldVx - bWorldVx;
  const relVy = aWorldVy - bWorldVy;
  const closingSpeedMs = Math.max(0.5, Math.hypot(relVx, relVy));
  const reducedMass = (mA * mB) / (mA + mB);

  const extrasA = archA.powertrain?.extras || {};
  const extrasB = archB?.powertrain?.extras || {};
  const bullbarBoostA = (extrasA.bullbar && Math.abs(impactAngleDeg) < 55) ? 1.22 : 1.0;
  const dvA = (1 + restitution) * closingSpeedMs * (mB / (mA + mB));
  const dvB = b ? (1 + restitution) * closingSpeedMs * (mA / (mA + mB)) * bullbarBoostA : 0;

  // Equivalent crumple stiffness -> collision pulse duration dt = pi/2 * sqrt(m_eff / k_eff)
  const kA = (archA.crumpleStiffnessKNm || 500) * 1000 * (extrasA.rollCage ? 1.45 : 1.0);
  const kB = (archB ? archB.crumpleStiffnessKNm : barrierStiffnessKNm) * 1000 * (extrasB.rollCage ? 1.45 : 1.0);
  const kEff = (kA * kB) / (kA + kB);
  const pulseDurationSec = clamp(0.5 * Math.PI * Math.sqrt(reducedMass / Math.max(50000, kEff)), 0.045, 0.22);

  // Peak deceleration G-load (1.5x sinusoidal peak over mean dv/dt)
  const peakG_A = round1((1.5 * dvA) / (GRAVITY * pulseDurationSec));
  const peakG_B = b ? round1((1.5 * dvB) / (GRAVITY * pulseDurationSec)) : 0;
  const crushEnergyKj = round1(0.5 * reducedMass * (closingSpeedMs ** 2) * (1 - restitution ** 2) * 0.001);

  // Apply post-impact speed drop & spin impulse
  const speedDropFracA = clamp(dvA / Math.max(1, Math.hypot(a.vel.vxFwdMs, a.vel.vyRightMs) + 2), 0.12, 0.92);
  a.vel.vxFwdMs = round2(a.vel.vxFwdMs * (1 - speedDropFracA));
  a.vel.vyRightMs = round2(a.vel.vyRightMs * (1 - speedDropFracA * 0.6));

  if (b) {
    if (isPitManeuver) {
      // PIT injects violent yaw torque onto target vehicle B's rear quarter scaled by chase speed
      const chaseSpeedMs = Math.max(closingSpeedMs, Math.hypot(a.vel.vxFwdMs, a.vel.vyRightMs), Math.hypot(b.vel.vxFwdMs, b.vel.vyRightMs));
      b.vel.yawRateDegS = round1((b.vel.yawRateDegS || 0) + (impactAngleDeg >= 0 ? 110 : -110) * clamp(chaseSpeedMs / 18, 0.5, 1.8));
      b.vel.vyRightMs = round2((b.vel.vyRightMs || 0) + Math.sign(impactAngleDeg || 1) * 4.5);
    } else {
      const speedDropFracB = clamp(dvB / Math.max(1, Math.hypot(b.vel.vxFwdMs, b.vel.vyRightMs) + 2), 0.1, 0.85);
      b.vel.vxFwdMs = round2(b.vel.vxFwdMs * (1 - speedDropFracB));
      b.vel.yawRateDegS = round1((b.vel.yawRateDegS || 0) + (Math.sin(impactAngleDeg * DEG_TO_RAD) * 48));
    }
  }

  // Structural module damage scaled by momentum shock, armor stiffness & bullbar protection
  const dmgScaleA = clamp((crushEnergyKj / Math.max(40, (archA.armorSummary.frontMm * 14 + mA * 0.06))), 0, 1.0);
  const bullbarProt = (extrasA.bullbar && Math.abs(impactAngleDeg) < 55) ? 0.45 : 1.0;
  if (Math.abs(impactAngleDeg) < 55) {
    a.modules.radiator = clamp(round1(a.modules.radiator - dmgScaleA * 65 * bullbarProt), 0, 100);
    a.modules.engine = clamp(round1(a.modules.engine - dmgScaleA * 38 * (extrasA.bullbar ? 0.65 : 1.0)), 0, 100);
  } else {
    a.modules.steering = clamp(round1(a.modules.steering - dmgScaleA * 42), 0, 100);
  }
  a.hullIntegrityPct = clamp(round1(a.hullIntegrityPct - dmgScaleA * 34 * (extrasA.rollCage ? 0.72 : 1.0)), 0, 100);
  if (a.modules.engine <= 15 || dmgScaleA >= 0.55) {
    a.drivetrain.engineStalled = true;
    a.drivetrain.rpm = 0;
  }

  if (b) {
    const dmgScaleB = clamp((crushEnergyKj / Math.max(40, (archB.armorSummary.sideMm * 16 + mB * 0.06))), 0, 1.0);
    b.hullIntegrityPct = clamp(round1(b.hullIntegrityPct - dmgScaleB * 30 * (extrasB.rollCage ? 0.72 : 1.0)), 0, 100);
    if (isPitManeuver) {
      b.modules.steering = clamp(round1(b.modules.steering - dmgScaleB * 28), 0, 100);
    }
  }

  // Seatbelt / restraint + roll-cage attenuation of peak occupant G-trauma
  const restraintFactor = { none: 1.45, belt: 0.72, airbag_belt: 0.52, harness_4pt: 0.36 };
  const occEffG_A = round1(peakG_A * (restraintFactor[archA.restraintLevel] ?? 0.65) * (extrasA.rollCage ? 0.68 : 1.0));
  const occEffG_B = b ? round1(peakG_B * (restraintFactor[archB.restraintLevel] ?? 0.65) * (extrasB.rollCage ? 0.68 : 1.0)) : 0;

  return {
    closingSpeedMs: round2(closingSpeedMs),
    closingSpeedKmh: round1(closingSpeedMs * 3.6),
    pulseDurationSec: round2(pulseDurationSec),
    crushEnergyKj,
    dvA_Ms: round2(dvA),
    dvB_Ms: round2(dvB),
    peakG_A,
    peakG_B,
    occupantEffectiveG_A: occEffG_A,
    occupantEffectiveG_B: occEffG_B,
    ejectionRiskA: archA.restraintLevel === 'none' && closingSpeedMs >= 7.5,
    ejectionRiskB: Boolean(archB && archB.restraintLevel === 'none' && closingSpeedMs >= 7.5),
    vehicleA: a,
    vehicleB: b
  };
}
