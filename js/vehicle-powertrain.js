/**
 * Detailed Internal-Combustion Engine Thermodynamics, Forced Induction, Clutch/Differential,
 * Tire Compounds, Brake Fade, Suspension, Weight/Combat Mods & Simulated Dyno / 1/4-Mile Solver (zero DOM).
 * Internally operates in SI units (m, s, kg, N, N·m, W, °C, Pa) and exports user-friendly readout metrics.
 */

const TWO_PI = Math.PI * 2;
const GRAVITY = 9.80665;

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function round1(v) {
  return Math.round((Number(v) || 0) * 10) / 10;
}

function round2(v) {
  return Math.round((Number(v) || 0) * 100) / 100;
}

export const ENGINE_CONFIGS = Object.freeze({
  i3: { key: 'i3', label: 'Inline-3', cylinders: 3, strokeBoreRatio: 1.06, veMult: 0.96, inertiaMult: 0.84, cgDeltaM: 0, baseRedline: 6800 },
  i4: { key: 'i4', label: 'Inline-4', cylinders: 4, strokeBoreRatio: 1.02, veMult: 1.00, inertiaMult: 0.92, cgDeltaM: 0, baseRedline: 6800 },
  i5: { key: 'i5', label: 'Inline-5', cylinders: 5, strokeBoreRatio: 1.03, veMult: 1.02, inertiaMult: 0.98, cgDeltaM: 0, baseRedline: 7000 },
  i6: { key: 'i6', label: 'Inline-6', cylinders: 6, strokeBoreRatio: 1.00, veMult: 1.04, inertiaMult: 1.05, cgDeltaM: 0, baseRedline: 7000 },
  v6: { key: 'v6', label: 'V6', cylinders: 6, strokeBoreRatio: 0.94, veMult: 1.02, inertiaMult: 1.00, cgDeltaM: -0.01, baseRedline: 7000 },
  v8: { key: 'v8', label: 'V8', cylinders: 8, strokeBoreRatio: 0.92, veMult: 1.04, inertiaMult: 1.15, cgDeltaM: -0.01, baseRedline: 6600 },
  v10: { key: 'v10', label: 'V10', cylinders: 10, strokeBoreRatio: 0.88, veMult: 1.07, inertiaMult: 1.10, cgDeltaM: -0.02, baseRedline: 8200 },
  v12: { key: 'v12', label: 'V12', cylinders: 12, strokeBoreRatio: 0.86, veMult: 1.09, inertiaMult: 1.22, cgDeltaM: -0.02, baseRedline: 8000 },
  boxer4: { key: 'boxer4', label: 'Flat-4 (Boxer)', cylinders: 4, strokeBoreRatio: 0.88, veMult: 1.01, inertiaMult: 0.90, cgDeltaM: -0.04, baseRedline: 7200 },
  boxer6: { key: 'boxer6', label: 'Flat-6 (Boxer)', cylinders: 6, strokeBoreRatio: 0.80, veMult: 1.06, inertiaMult: 0.96, cgDeltaM: -0.05, baseRedline: 8200 },
  rotary: { key: 'rotary', label: '2-Rotor Wankel', cylinders: 2, strokeBoreRatio: 0.72, veMult: 0.95, inertiaMult: 0.65, cgDeltaM: -0.03, baseRedline: 9000 },
  electric: { key: 'electric', label: 'Electric Motor Array', cylinders: 0, strokeBoreRatio: 1.0, veMult: 1.0, inertiaMult: 0.55, cgDeltaM: -0.07, baseRedline: 14000 },
  turbine: { key: 'turbine', label: 'Gas Turbine', cylinders: 0, strokeBoreRatio: 1.0, veMult: 1.0, inertiaMult: 1.65, cgDeltaM: 0, baseRedline: 3600 }
});

export const ENGINE_FUEL_SPECS = Object.freeze({
  gasoline: { key: 'gasoline', label: 'Gasoline (Pump / Race)', defaultOctane: 91, bmepBaseBar: 10.6, coolingBonusC: 0, stoichAfr: 14.7, maxRpmScale: 1.0 },
  e85: { key: 'e85', label: 'E85 Ethanol Flex', defaultOctane: 105, bmepBaseBar: 11.2, coolingBonusC: 18, stoichAfr: 9.8, maxRpmScale: 1.03 },
  diesel: { key: 'diesel', label: 'Diesel (High Compression)', defaultOctane: 99, bmepBaseBar: 13.8, coolingBonusC: 4, stoichAfr: 18.0, maxRpmScale: 0.68 },
  turbine: { key: 'turbine', label: 'Jet / Multi-Fuel Turbine', defaultOctane: 100, bmepBaseBar: 14.0, coolingBonusC: 0, stoichAfr: 15.0, maxRpmScale: 1.0 },
  electric: { key: 'electric', label: 'HV Battery Electric', defaultOctane: 120, bmepBaseBar: 10.0, coolingBonusC: 0, stoichAfr: 14.7, maxRpmScale: 1.0 }
});

export const ASPIRATION_PRESETS = Object.freeze({
  na: { key: 'na', label: 'Naturally Aspirated (NA)', targetPsi: 0, spoolRpm: 0, turboAr: 0.65, lagTauSec: 0.1, crankDragFrac: 0, heatFactor: 1.0 },
  turbo_small: { key: 'turbo_small', label: 'Turbocharged (Quick-Spool Street)', targetPsi: 11.5, spoolRpm: 1950, turboAr: 0.52, lagTauSec: 0.42, crankDragFrac: 0.02, heatFactor: 1.24 },
  twin_turbo: { key: 'twin_turbo', label: 'Twin-Turbo (Sequential / Balanced)', targetPsi: 16.5, spoolRpm: 2350, turboAr: 0.68, lagTauSec: 0.55, crankDragFrac: 0.03, heatFactor: 1.38 },
  turbo_big: { key: 'turbo_big', label: 'Big Single Turbo (High Boost)', targetPsi: 23.0, spoolRpm: 3650, turboAr: 0.90, lagTauSec: 0.92, crankDragFrac: 0.03, heatFactor: 1.54 },
  supercharger: { key: 'supercharger', label: 'Supercharged (Roots / Twin-Screw)', targetPsi: 9.5, spoolRpm: 900, turboAr: 0.65, lagTauSec: 0.08, crankDragFrac: 0.12, heatFactor: 1.34 }
});

export const INTAKE_MODS = Object.freeze({
  stock: { key: 'stock', label: 'Stock Airbox', veTopDelta: 0, respScale: 1.0 },
  cai: { key: 'cai', label: 'Cold Air Intake (+Flow)', veTopDelta: 0.04, respScale: 1.08 },
  race_itb: { key: 'race_itb', label: 'ITBs / Velocity Stacks (+High RPM)', veTopDelta: 0.085, respScale: 1.18 }
});

export const EXHAUST_MODS = Object.freeze({
  stock: { key: 'stock', label: 'Stock Catalytic Exhaust', pumpMult: 1.0, veTopDelta: 0 },
  sport_catback: { key: 'sport_catback', label: 'High-Flow Catback', pumpMult: 0.80, veTopDelta: 0.035 },
  headers_straight: { key: 'headers_straight', label: 'Tubular Headers + Straight Pipe', pumpMult: 0.58, veTopDelta: 0.075 }
});

export const CAM_MODS = Object.freeze({
  stock: { key: 'stock', label: 'Stock Street Cam', durationDeg: 218, peakShiftRpm: 0, veGain: 0, lowEndMult: 1.0, idleAdd: 0, stallAdd: 0 },
  street_sport: { key: 'street_sport', label: 'Stage 1 Street-Sport Cam', durationDeg: 244, peakShiftRpm: 750, veGain: 0.065, lowEndMult: 0.95, idleAdd: 120, stallAdd: 60 },
  track_hot: { key: 'track_hot', label: 'Stage 3 Race / Hot Cam', durationDeg: 276, peakShiftRpm: 1650, veGain: 0.14, lowEndMult: 0.84, idleAdd: 340, stallAdd: 170 }
});

export const INTERCOOLER_MODS = Object.freeze({
  none: { key: 'none', label: 'None / Non-Intercooled', eff: 0.08, pressureDropPsi: 0.2 },
  stock_smic: { key: 'stock_smic', label: 'OEM Side/Top Intercooler', eff: 0.58, pressureDropPsi: 1.1 },
  fmic_race: { key: 'fmic_race', label: 'Race Front-Mount Bar-Plate (FMIC)', eff: 0.86, pressureDropPsi: 0.6 }
});

export const INTERNALS_MODS = Object.freeze({
  cast_stock: { key: 'cast_stock', label: 'OEM Cast Pistons & Rods', maxPistonMs: 22.8, maxBoostPsi: 15.0, redlineAdd: 0 },
  forged_rods_pistons: { key: 'forged_rods_pistons', label: 'Forged Pistons, H-Beam Rods & Billet Crank', maxPistonMs: 27.8, maxBoostPsi: 38.0, redlineAdd: 900 }
});

export const ECU_MODS = Object.freeze({
  stock: { key: 'stock', label: 'Factory OEM Calibration', boostAddPsi: 0, timingAddDeg: 0, redlineAdd: 0, afrOffset: 0 },
  stage1_93: { key: 'stage1_93', label: 'Stage 1 Flash (93 Octane)', boostAddPsi: 3.5, timingAddDeg: 3.0, redlineAdd: 350, afrOffset: -0.4 },
  e85_flex: { key: 'e85_flex', label: 'E85 Ethanol Flex Tune', boostAddPsi: 6.5, timingAddDeg: 5.5, redlineAdd: 600, afrOffset: -0.6 },
  standalone_race: { key: 'standalone_race', label: 'Standalone Race ECU (Anti-Lag/Map)', boostAddPsi: 9.0, timingAddDeg: 6.5, redlineAdd: 1100, afrOffset: -0.8 }
});

export const COOLING_MODS = Object.freeze({
  stock: { key: 'stock', label: 'OEM Radiator', rejectMult: 1.0 },
  alu_radiator: { key: 'alu_radiator', label: 'Twin-Pass Aluminum Rad + Oil Cooler', rejectMult: 1.52 }
});

export const FLYWHEEL_MODS = Object.freeze({
  stock: { key: 'stock', label: 'OEM Dual-Mass Flywheel', inertiaMult: 1.0, shiftMult: 1.0, stallPenRpm: 0 },
  lightweight_chromoly: { key: 'lightweight_chromoly', label: 'Lightweight Chromoly Flywheel', inertiaMult: 0.62, shiftMult: 0.86, stallPenRpm: 45 },
  ultra_light_billet: { key: 'ultra_light_billet', label: 'Ultra-Light Billet Flywheel', inertiaMult: 0.40, shiftMult: 0.74, stallPenRpm: 95 }
});

export const NITROUS_MODS = Object.freeze({
  none: { key: 'none', label: 'None', extraKw: 0, bottleSec: 0 },
  wet_50kw: { key: 'wet_50kw', label: 'Wet N2O Shot (+50 kW / +67 HP)', extraKw: 50, bottleSec: 18 },
  wet_100kw: { key: 'wet_100kw', label: 'Direct-Port N2O Shot (+100 kW / +134 HP)', extraKw: 100, bottleSec: 14 }
});

export const CLUTCH_PRESETS = Object.freeze({
  stock_organic: { key: 'stock_organic', label: 'Stock Organic Clutch', torqueMult: 1.24, shiftMult: 1.0, stallAddRpm: 0 },
  sport_stage2: { key: 'sport_stage2', label: 'Stage 2 Kevlar/Ceramic', torqueMult: 1.78, shiftMult: 0.85, stallAddRpm: 35 },
  twin_plate_race: { key: 'twin_plate_race', label: 'Twin-Plate Sintered Race', torqueMult: 2.65, shiftMult: 0.70, stallAddRpm: 85 }
});

export const DIFF_PRESETS = Object.freeze({
  open: { key: 'open', label: 'Open Differential', cornerTraction: 0.72, driftMult: 1.06, slowDrag: 0 },
  helical_lsd: { key: 'helical_lsd', label: 'Helical / Torsen LSD', cornerTraction: 0.94, driftMult: 0.96, slowDrag: 0.01 },
  clutch_lsd: { key: 'clutch_lsd', label: '2-Way Clutch LSD', cornerTraction: 0.97, driftMult: 0.84, slowDrag: 0.03 },
  welded_locked: { key: 'welded_locked', label: 'Welded / Spool Locked', cornerTraction: 0.90, driftMult: 0.68, slowDrag: 0.08 }
});

export const TIRE_COMPOUNDS = Object.freeze({
  economy_allseason: { key: 'economy_allseason', label: 'Street All-Season', dryScale: 1.00, wetScale: 1.00, gravelScale: 0.95, mudScale: 0.90, iceScale: 1.00, coldPen: 0.06 },
  sport_summer: { key: 'sport_summer', label: 'UHP Sport Summer', dryScale: 1.12, wetScale: 0.92, gravelScale: 0.78, mudScale: 0.65, iceScale: 0.55, coldPen: 0.16 },
  semi_slick: { key: 'semi_slick', label: 'R-Compound Semi-Slicks', dryScale: 1.28, wetScale: 0.74, gravelScale: 0.62, mudScale: 0.45, iceScale: 0.35, coldPen: 0.24 },
  all_terrain: { key: 'all_terrain', label: 'All-Terrain (A/T)', dryScale: 0.94, wetScale: 0.96, gravelScale: 1.24, mudScale: 1.28, iceScale: 1.15, coldPen: 0.04 },
  mud_terrain: { key: 'mud_terrain', label: 'Mud-Terrain Knobby (M/T)', dryScale: 0.87, wetScale: 0.88, gravelScale: 1.32, mudScale: 1.52, iceScale: 1.10, coldPen: 0.04 },
  studded_winter: { key: 'studded_winter', label: 'Studded Ice & Snow', dryScale: 0.91, wetScale: 0.95, gravelScale: 1.12, mudScale: 1.05, iceScale: 1.88, coldPen: 0.0 }
});

export const BRAKE_KITS = Object.freeze({
  stock_disc: { key: 'stock_disc', label: 'Stock Cast-Iron Brakes', decelMult: 1.00, fadeStartC: 360, fadeSpanC: 240, coolRate: 1.0 },
  vented_sport: { key: 'vented_sport', label: 'Slotted 6-Piston Big Brake Kit', decelMult: 1.14, fadeStartC: 540, fadeSpanC: 280, coolRate: 1.35 },
  carbon_ceramic: { key: 'carbon_ceramic', label: 'Carbon-Ceramic Track Rotors', decelMult: 1.25, fadeStartC: 820, fadeSpanC: 320, coolRate: 1.65 }
});

export const SUSPENSION_KITS = Object.freeze({
  stock: { key: 'stock', label: 'OEM Factory Suspension', cgDeltaM: 0, clearDeltaM: 0, cornerStiffMult: 1.0, ssfMult: 1.0, offroadScale: 1.0 },
  sport_coilovers: { key: 'sport_coilovers', label: 'Lowered Sport Coilovers + Swaybars', cgDeltaM: -0.06, clearDeltaM: -0.03, cornerStiffMult: 1.18, ssfMult: 1.14, offroadScale: 0.92 },
  track_stiff: { key: 'track_stiff', label: 'Track Stiff Aero/Race Suspension', cgDeltaM: -0.09, clearDeltaM: -0.05, cornerStiffMult: 1.34, ssfMult: 1.26, offroadScale: 0.78 },
  offroad_lift: { key: 'offroad_lift', label: 'Long-Travel Off-Road Lift Kit', cgDeltaM: 0.07, clearDeltaM: 0.12, cornerStiffMult: 0.88, ssfMult: 0.90, offroadScale: 1.25 }
});

export const WEIGHT_MODS = Object.freeze({
  none: { key: 'none', label: 'Full Trim Weight', massDeltaKg: 0 },
  strip_interior: { key: 'strip_interior', label: 'Stripped Interior (-110 kg)', massDeltaKg: -110 },
  strip_race_cf: { key: 'strip_race_cf', label: 'Race Stripped + Carbon Panels (-240 kg)', massDeltaKg: -240 }
});

/**
 * Compute displacement in Litres from bore (mm), stroke (mm), and cylinder count.
 */
export function computeDisplacementFromBoreStroke(boreMm, strokeMm, cylinders = 4) {
  if (!cylinders || cylinders <= 0) return 0;
  const rM = (Number(boreMm) || 86) * 0.0005;
  const sM = (Number(strokeMm) || 86) * 0.001;
  return Math.round(Math.PI * rM * rM * sM * cylinders * 1000 * 100) / 100;
}

/**
 * Infer bore and stroke (mm) from target displacement (L) and architecture layout.
 */
export function computeBoreStrokeFromDisplacement(displacementL, configKey = 'i4') {
  const cfg = ENGINE_CONFIGS[configKey] || ENGINE_CONFIGS.i4;
  if (cfg.cylinders <= 0) return { boreMm: 0, strokeMm: 0 };
  const dispCm3 = clamp(Number(displacementL) || 2.0, 0.2, 25.0) * 1000;
  const volPerCylMm3 = (dispCm3 / cfg.cylinders) * 1000;
  // V = pi/4 * B^2 * (r * B) -> B = cbrt(4*V / (pi * r))
  const boreMm = Math.cbrt((4 * volPerCylMm3) / (Math.PI * cfg.strokeBoreRatio));
  const strokeMm = boreMm * cfg.strokeBoreRatio;
  return {
    boreMm: round1(clamp(boreMm, 45, 195)),
    strokeMm: round1(clamp(strokeMm, 40, 210))
  };
}

/**
 * Infer sensible realistic engine geometry + bolt-ons matching any factory vehicle archetype.
 */
export function buildDefaultPowertrainForArchetype(arch) {
  const eng = arch?.engine || {};
  const label = String(eng.label || '');
  const fuelType = ENGINE_FUEL_SPECS[eng.fuelType] ? eng.fuelType : 'gasoline';
  const parsedDisp = parseFloat((label.match(/([\d.]+)\s*L/i) || [])[1]);
  const dispMatchCc = parseFloat((label.match(/(\d{3,4})\s*cc/i) || [])[1]);
  let config = 'i4';
  if (fuelType === 'electric') config = 'electric';
  else if (fuelType === 'turbine') config = 'turbine';
  else if (/I3|Inline-3/i.test(label)) config = 'i3';
  else if (/I5|Inline-5/i.test(label)) config = 'i5';
  else if (/I6|Inline-6/i.test(label)) config = 'i6';
  else if (/V6/i.test(label)) config = 'v6';
  else if (/V8/i.test(label)) config = 'v8';
  else if (/V10/i.test(label)) config = 'v10';
  else if (/V12/i.test(label)) config = 'v12';
  else if (/Boxer|Flat-4/i.test(label)) config = 'boxer4';
  else if (/Flat-6/i.test(label)) config = 'boxer6';
  else if (/Rotary|Wankel/i.test(label)) config = 'rotary';
  else if (eng.peakTorqueNm >= 1100) config = 'v8';
  else if (eng.peakTorqueNm >= 480) config = 'v8';

  const displacementL = Number.isFinite(parsedDisp)
    ? clamp(parsedDisp, 0.5, 22.0)
    : Number.isFinite(dispMatchCc)
      ? clamp(dispMatchCc / 1000, 0.25, 4.0)
      : (fuelType === 'electric' ? 0 : arch?.category === 'military' ? 6.5 : 2.0);

  let aspiration = 'na';
  if (fuelType !== 'electric' && fuelType !== 'turbine') {
    if (/twin[\s-]?turbo/i.test(label)) aspiration = 'twin_turbo';
    else if (/supercharg/i.test(label)) aspiration = 'supercharger';
    else if (/turbo/i.test(label) || fuelType === 'diesel') aspiration = 'turbo_small';
  }

  const aspSpec = ASPIRATION_PRESETS[aspiration] || ASPIRATION_PRESETS.na;
  const bs = computeBoreStrokeFromDisplacement(displacementL, config);
  const compRatio = fuelType === 'diesel' ? 17.2 : (aspiration === 'na' ? 10.5 : 9.2);
  const camDur = config === 'i4' && eng.redlineRpm >= 9000 ? 256 : (fuelType === 'diesel' ? 208 : 220);

  const isHeavyTruckOrMil = arch?.category === 'military' || (arch?.massKg || 1500) >= 4000;
  let tireCompound = 'economy_allseason';
  if (arch?.svgClass === 'coupe' || arch?.svgClass === 'moto') tireCompound = 'sport_summer';
  else if (isHeavyTruckOrMil || arch?.driveType === '4wd') tireCompound = 'all_terrain';

  const diffType = (arch?.driveType === 'awd' || arch?.driveType === '4wd' || arch?.svgClass === 'coupe')
    ? 'helical_lsd'
    : 'open';

  return {
    usePhysicalBuilder: false, // False preserves factory archetype torque curve exactly until modded or edited in Builder!
    config,
    displacementL: round2(displacementL),
    boreMm: bs.boreMm,
    strokeMm: bs.strokeMm,
    fuelType,
    compressionRatio: compRatio,
    aspiration,
    targetBoostPsi: aspSpec.targetPsi,
    turboAr: aspSpec.turboAr,
    spoolRpm: aspSpec.spoolRpm,
    valvesPerCyl: /DOHC|V10|V12|Turbo|Moto|Sport|Coupe/i.test(label) || arch?.svgClass === 'coupe' ? 4 : (fuelType === 'diesel' ? 4 : 2),
    hasVvt: fuelType === 'gasoline' && !isHeavyTruckOrMil && (eng.redlineRpm || 6500) >= 6200,
    camDurationDeg: camDur,
    fuelOctane: ENGINE_FUEL_SPECS[fuelType]?.defaultOctane ?? 91,
    targetAfr: fuelType === 'gasoline' ? 12.8 : (fuelType === 'e85' ? 8.6 : 18.0),
    sparkAdvanceDeg: fuelType === 'diesel' ? 18 : 26,
    boltOns: {
      intake: 'stock',
      exhaust: 'stock',
      camProfile: 'stock',
      intercooler: aspiration.includes('turbo') || aspiration === 'supercharger' ? 'stock_smic' : 'none',
      internals: isHeavyTruckOrMil ? 'forged_rods_pistons' : 'cast_stock',
      ecuTune: 'stock',
      cooling: 'stock',
      flywheel: 'stock',
      nitrous: 'none'
    },
    drivetrain: {
      clutchType: 'stock_organic',
      diffType,
      hasLowRange: arch?.driveType === '4wd'
    },
    tireCompound,
    brakeKit: arch?.svgClass === 'coupe' ? 'vented_sport' : 'stock_disc',
    suspensionKit: 'stock',
    weightMod: 'none',
    extras: {
      rollCage: false,
      bullbar: false,
      cabinArmor: false
    }
  };
}

/**
 * Normalize a vehicle's powertrain/mod blueprint safely.
 */
export function normalizePowertrainConfig(rawPt, baseArch) {
  const def = buildDefaultPowertrainForArchetype(baseArch);
  if (!rawPt || typeof rawPt !== 'object') return def;
  const config = ENGINE_CONFIGS[rawPt.config] ? rawPt.config : def.config;
  const fuelType = ENGINE_FUEL_SPECS[rawPt.fuelType] ? rawPt.fuelType : def.fuelType;
  const aspiration = ASPIRATION_PRESETS[rawPt.aspiration] ? rawPt.aspiration : def.aspiration;
  const aspSpec = ASPIRATION_PRESETS[aspiration] || ASPIRATION_PRESETS.na;
  const cfgSpec = ENGINE_CONFIGS[config] || ENGINE_CONFIGS.i4;

  let boreMm = Number.isFinite(Number(rawPt.boreMm)) && Number(rawPt.boreMm) > 0 ? clamp(Number(rawPt.boreMm), 45, 195) : def.boreMm;
  let strokeMm = Number.isFinite(Number(rawPt.strokeMm)) && Number(rawPt.strokeMm) > 0 ? clamp(Number(rawPt.strokeMm), 40, 210) : def.strokeMm;
  let displacementL = Number.isFinite(Number(rawPt.displacementL)) && Number(rawPt.displacementL) >= 0 ? clamp(Number(rawPt.displacementL), 0, 25) : def.displacementL;

  if (cfgSpec.cylinders > 0) {
    if (rawPt._syncFromBoreStroke) {
      displacementL = computeDisplacementFromBoreStroke(boreMm, strokeMm, cfgSpec.cylinders);
    } else if (Number.isFinite(Number(rawPt.displacementL)) && Number(rawPt.displacementL) > 0) {
      const bs = computeBoreStrokeFromDisplacement(displacementL, config);
      if (!Number.isFinite(Number(rawPt.boreMm)) || !rawPt._customBoreStroke) {
        boreMm = bs.boreMm;
        strokeMm = bs.strokeMm;
      } else {
        displacementL = computeDisplacementFromBoreStroke(boreMm, strokeMm, cfgSpec.cylinders);
      }
    }
  } else {
    boreMm = 0;
    strokeMm = 0;
  }

  const rawBolt = rawPt.boltOns && typeof rawPt.boltOns === 'object' ? rawPt.boltOns : {};
  const rawDt = rawPt.drivetrain && typeof rawPt.drivetrain === 'object' ? rawPt.drivetrain : {};
  const rawEx = rawPt.extras && typeof rawPt.extras === 'object' ? rawPt.extras : {};

  return {
    usePhysicalBuilder: Boolean(rawPt.usePhysicalBuilder),
    config,
    displacementL: round2(displacementL),
    boreMm: round1(boreMm),
    strokeMm: round1(strokeMm),
    _customBoreStroke: Boolean(rawPt._customBoreStroke),
    fuelType,
    compressionRatio: Number.isFinite(Number(rawPt.compressionRatio)) ? clamp(Number(rawPt.compressionRatio), 7.2, 23.0) : def.compressionRatio,
    aspiration,
    targetBoostPsi: Number.isFinite(Number(rawPt.targetBoostPsi)) ? clamp(Number(rawPt.targetBoostPsi), 0, 42) : aspSpec.targetPsi,
    turboAr: Number.isFinite(Number(rawPt.turboAr)) ? clamp(Number(rawPt.turboAr), 0.38, 1.25) : aspSpec.turboAr,
    spoolRpm: Number.isFinite(Number(rawPt.spoolRpm)) ? clamp(Number(rawPt.spoolRpm), 600, 6500) : aspSpec.spoolRpm,
    valvesPerCyl: Number(rawPt.valvesPerCyl) === 2 ? 2 : 4,
    hasVvt: rawPt.hasVvt !== undefined ? Boolean(rawPt.hasVvt) : def.hasVvt,
    camDurationDeg: Number.isFinite(Number(rawPt.camDurationDeg)) ? clamp(Number(rawPt.camDurationDeg), 195, 310) : def.camDurationDeg,
    fuelOctane: Number.isFinite(Number(rawPt.fuelOctane)) ? clamp(Number(rawPt.fuelOctane), 82, 120) : (ENGINE_FUEL_SPECS[fuelType]?.defaultOctane ?? 91),
    targetAfr: Number.isFinite(Number(rawPt.targetAfr)) ? clamp(Number(rawPt.targetAfr), 7.5, 22.0) : (ENGINE_FUEL_SPECS[fuelType]?.stoichAfr ?? 12.8),
    sparkAdvanceDeg: Number.isFinite(Number(rawPt.sparkAdvanceDeg)) ? clamp(Number(rawPt.sparkAdvanceDeg), 6, 42) : def.sparkAdvanceDeg,
    boltOns: {
      intake: INTAKE_MODS[rawBolt.intake] ? rawBolt.intake : def.boltOns.intake,
      exhaust: EXHAUST_MODS[rawBolt.exhaust] ? rawBolt.exhaust : def.boltOns.exhaust,
      camProfile: CAM_MODS[rawBolt.camProfile] ? rawBolt.camProfile : def.boltOns.camProfile,
      intercooler: INTERCOOLER_MODS[rawBolt.intercooler] ? rawBolt.intercooler : def.boltOns.intercooler,
      internals: INTERNALS_MODS[rawBolt.internals] ? rawBolt.internals : def.boltOns.internals,
      ecuTune: ECU_MODS[rawBolt.ecuTune] ? rawBolt.ecuTune : def.boltOns.ecuTune,
      cooling: COOLING_MODS[rawBolt.cooling] ? rawBolt.cooling : def.boltOns.cooling,
      flywheel: FLYWHEEL_MODS[rawBolt.flywheel] ? rawBolt.flywheel : def.boltOns.flywheel,
      nitrous: NITROUS_MODS[rawBolt.nitrous] ? rawBolt.nitrous : def.boltOns.nitrous
    },
    drivetrain: {
      clutchType: CLUTCH_PRESETS[rawDt.clutchType] ? rawDt.clutchType : def.drivetrain.clutchType,
      diffType: DIFF_PRESETS[rawDt.diffType] ? rawDt.diffType : def.drivetrain.diffType,
      hasLowRange: rawDt.hasLowRange !== undefined ? Boolean(rawDt.hasLowRange) : def.drivetrain.hasLowRange
    },
    tireCompound: TIRE_COMPOUNDS[rawPt.tireCompound] ? rawPt.tireCompound : def.tireCompound,
    brakeKit: BRAKE_KITS[rawPt.brakeKit] ? rawPt.brakeKit : def.brakeKit,
    suspensionKit: SUSPENSION_KITS[rawPt.suspensionKit] ? rawPt.suspensionKit : def.suspensionKit,
    weightMod: WEIGHT_MODS[rawPt.weightMod] ? rawPt.weightMod : def.weightMod,
    extras: {
      rollCage: Boolean(rawEx.rollCage),
      bullbar: Boolean(rawEx.bullbar),
      cabinArmor: Boolean(rawEx.cabinArmor)
    }
  };
}

/**
 * Evaluate exact instantaneous shaft torque (N·m) and boost target at RPM & throttle using
 * piston thermodynamics, volumetric efficiency, boost pressure, knock limit, and parasitic losses.
 */
export function evaluateThermodynamicEngineAtRpm(pt, rpm, {
  throttle = 1.0,
  boostPsiOverride = null,
  nitrousActive = false,
  env = null,
  heatSoakPct = 0,
  engineHealthPct = 100
} = {}) {
  const cfg = ENGINE_CONFIGS[pt.config] || ENGINE_CONFIGS.i4;
  const fuel = ENGINE_FUEL_SPECS[pt.fuelType] || ENGINE_FUEL_SPECS.gasoline;
  const asp = ASPIRATION_PRESETS[pt.aspiration] || ASPIRATION_PRESETS.na;
  const intake = INTAKE_MODS[pt.boltOns?.intake] || INTAKE_MODS.stock;
  const exhaust = EXHAUST_MODS[pt.boltOns?.exhaust] || EXHAUST_MODS.stock;
  const cam = CAM_MODS[pt.boltOns?.camProfile] || CAM_MODS.stock;
  const ic = INTERCOOLER_MODS[pt.boltOns?.intercooler] || INTERCOOLER_MODS.none;
  const intl = INTERNALS_MODS[pt.boltOns?.internals] || INTERNALS_MODS.cast_stock;
  const ecu = ECU_MODS[pt.boltOns?.ecuTune] || ECU_MODS.stock;
  const n2o = NITROUS_MODS[pt.boltOns?.nitrous] || NITROUS_MODS.none;

  const pAmbHpa = Number.isFinite(Number(env?.pressureHpa)) ? clamp(Number(env.pressureHpa), 50, 1200) : 1013.25;
  const tAmbC = Number.isFinite(Number(env?.tempC)) ? clamp(Number(env.tempC), -50, 60) : 15;
  const airRatioAmb = pAmbHpa / 1013.25;

  // Derived geometry limits: mean piston speed -> mechanical redline
  const strokeM = Math.max(0.04, (pt.strokeMm || 86) * 0.001);
  const pistonSpeedLimitRpm = cfg.cylinders > 0
    ? Math.round((intl.maxPistonMs * 30) / strokeM)
    : cfg.baseRedline;
  const baseArchRedline = cfg.config === 'rotary' ? 9000 : Math.min(cfg.baseRedline, pistonSpeedLimitRpm);
  const redlineRpm = Math.round(clamp((baseArchRedline + ecu.redlineAdd + (cam.peakShiftRpm * 0.45)) * fuel.maxRpmScale, 2800, 15000));
  const idleRpm = Math.round(clamp((pt.fuelType === 'diesel' ? 680 : 750) + cam.idleAdd, 450, 1800));
  const stallRpm = Math.round(clamp(idleRpm * 0.72 + cam.stallAdd, 300, 1400));

  if (pt.fuelType === 'electric' || pt.config === 'electric') {
    const baseKw = Math.max(40, Number(pt._basePowerKw) || 180);
    const ecuMult = ecu.key === 'standalone_race' ? 1.32 : (ecu.key === 'stage1_93' ? 1.15 : 1.0);
    const maxKw = baseKw * ecuMult;
    const basePeakNm = Math.max(120, Number(pt._baseTorqueNm) || 400) * ecuMult;
    const wotNm = Math.min(basePeakNm, (maxKw * 1000) / Math.max(1, (Math.max(rpm, 500) * TWO_PI) / 60));
    const health = engineHealthPct >= 75 ? 1.0 : clamp(0.28 + 0.72 * (engineHealthPct / 75), 0.12, 1.0);
    const netNm = (wotNm * clamp(throttle, 0, 1) - (throttle < 0.05 && rpm > 400 ? basePeakNm * 0.18 : 0)) * health;
    return { torqueNm: netNm, powerKw: (netNm * rpm * TWO_PI) / 60000, targetBoostPsi: 0, knockSeverity: 0, redlineRpm: 14000, idleRpm: 500, stallRpm: 150, meanPistonSpeedMs: 0 };
  }

  // Cam + Head + VVT Volumetric Efficiency (VE) curve
  const effCamDur = Math.max(pt.camDurationDeg || 220, cam.durationDeg);
  const rpmNorm = clamp((rpm - idleRpm) / Math.max(1000, redlineRpm - idleRpm), 0, 1.25);
  const veCenter = clamp(0.56 + (effCamDur - 218) * 0.0045 + (cam.peakShiftRpm / 10000), 0.35, 0.90);
  const widthSigma = pt.hasVvt ? 0.56 : 0.38;
  const bellVe = Math.exp(-Math.pow((rpmNorm - veCenter) / widthSigma, 2));
  const valveTopMult = pt.valvesPerCyl === 4 ? (1.0 + 0.14 * rpmNorm) : (1.0 - 0.16 * Math.max(0, rpmNorm - 0.55));
  const lowRpmCamFactor = rpmNorm < 0.30 ? cam.lowEndMult : 1.0;

  let ve = (0.64 + 0.31 * bellVe) * cfg.veMult * lowRpmCamFactor * valveTopMult * (1 + intake.veTopDelta * rpmNorm + (cam.veGain + exhaust.veTopDelta) * clamp(rpmNorm, 0.15, 1.0));
  if (pt.aspiration === 'na' && pt.valvesPerCyl === 4) ve *= 1.04;
  ve = clamp(ve, 0.35, 1.24);

  // Forced Induction boost curve (wastegate cap + spool threshold + high-RPM small-turbo choke)
  const rawWastegatePsi = Math.max(0, (Number(pt.targetBoostPsi) || asp.targetPsi) + ecu.boostAddPsi);
  const arRatio = clamp(pt.turboAr || asp.turboAr, 0.40, 1.20);
  const arSpoolShift = (arRatio - 0.65) * 2100;
  const effSpoolRpm = Math.max(700, (pt.spoolRpm || asp.spoolRpm) + arSpoolShift);
  const smallTurboChoke = (pt.aspiration.includes('turbo') && arRatio < 0.65 && rpmNorm > 0.72)
    ? 1 - (0.65 - arRatio) * 1.15 * (rpmNorm - 0.72)
    : 1.0;
  let targetBoostPsi = 0;
  if (pt.aspiration === 'supercharger') {
    targetBoostPsi = rawWastegatePsi * clamp(0.55 + 0.45 * (rpm / Math.max(1200, idleRpm * 2)), 0.4, 1.0) * clamp(throttle, 0.05, 1);
  } else if (pt.aspiration !== 'na' && rawWastegatePsi > 0) {
    const spoolFrac = clamp((rpm - effSpoolRpm * 0.62) / Math.max(600, effSpoolRpm * 0.75), 0, 1);
    const loadFrac = clamp((throttle - 0.18) / 0.62, 0, 1);
    targetBoostPsi = rawWastegatePsi * spoolFrac * loadFrac * smallTurboChoke;
  }

  const activeBoostPsi = Number.isFinite(boostPsiOverride) ? clamp(boostPsiOverride, 0, 48) : targetBoostPsi;
  const boostRatio = 1 + (activeBoostPsi / 14.696);
  // NA loses power in thin air; Turbo compensates partly up to compressor surge/pressure limit
  const manifoldAirRatio = pt.aspiration === 'na'
    ? airRatioAmb * (288.15 / (273.15 + tAmbC))
    : Math.max(0.45, airRatioAmb * 0.35 + 0.65) * boostRatio * (288.15 / (273.15 + tAmbC + activeBoostPsi * 3.8 * (1 - ic.eff) + heatSoakPct * 0.32));

  // Knock check: compression + effective boost + octane + heat soak
  const compEff = 0.86 + clamp((pt.compressionRatio - 8.0) * 0.028, -0.05, 0.22);
  const knockIndex = (pt.compressionRatio * (1 + activeBoostPsi * 0.042)) + (ecu.timingAddDeg * 0.18) + (heatSoakPct * 0.03) - ((pt.fuelOctane - 91) * 0.38) - (pt.fuelType === 'e85' ? 4.2 : 0) - (pt.fuelType === 'diesel' ? 12 : 0);
  const knockSeverity = clamp((knockIndex - 11.2) / 6.0, 0, 1.0);
  const knockRetardMult = 1.0 - knockSeverity * 0.24;

  // AFR richness tuning modifier
  const afrFactor = pt.fuelType === 'gasoline'
    ? (pt.targetAfr >= 11.8 && pt.targetAfr <= 13.3 ? 1.02 : (pt.targetAfr > 14.2 ? 0.90 : 0.96))
    : 1.0;

  // Displacement BMEP (N·m = BMEP_Pa * V_d / (4*pi) for 4-stroke)
  const vdM3 = Math.max(0.0004, (pt.displacementL || 2.0) * 0.001);
  const strokeCycleDiv = cfg.key === 'rotary' ? TWO_PI : (2 * TWO_PI);
  const bmepBar = fuel.bmepBaseBar * ve * manifoldAirRatio * compEff * knockRetardMult * afrFactor;
  const grossTorqueNm = (bmepBar * 100000 * vdM3) / strokeCycleDiv;

  // Pumping + mechanical friction + supercharger parasitic drag
  const fmepLossNm = grossTorqueNm * ((0.065 + 0.085 * rpmNorm * rpmNorm) * exhaust.pumpMult) + (asp.crankDragFrac * grossTorqueNm * 0.65);
  let wotNm = Math.max(0, grossTorqueNm - fmepLossNm);

  if (rpm > redlineRpm) {
    wotNm *= Math.max(0, 1 - clamp((rpm - redlineRpm) / 320, 0, 1));
  }
  if (nitrousActive && n2o.extraKw > 0 && rpm > idleRpm * 1.4 && throttle >= 0.7) {
    wotNm += (n2o.extraKw * 1000) / Math.max(1, (rpm * TWO_PI) / 60);
  }

  const t = clamp(throttle, 0, 1);
  const engBrake = rpm > idleRpm * 1.15 ? -((vdM3 * 1000) * 18.0 + wotNm * 0.11) * ((rpm - idleRpm) / Math.max(1000, redlineRpm - idleRpm)) : 0;
  const health = engineHealthPct >= 75 ? 1.0 : clamp(0.28 + 0.72 * (engineHealthPct / 75), 0.12, 1.0);
  const torqueNm = (wotNm * t + engBrake * (1 - t)) * health;
  const meanPistonSpeedMs = cfg.cylinders > 0 ? round1((2 * strokeM * rpm) / 60) : 0;

  return {
    torqueNm,
    powerKw: (torqueNm * rpm * TWO_PI) / 60000,
    targetBoostPsi: round1(targetBoostPsi),
    knockSeverity: round2(knockSeverity),
    redlineRpm,
    idleRpm,
    stallRpm,
    meanPistonSpeedMs,
    safePistonSpeedMs: intl.maxPistonMs,
    maxSafeBoostPsi: intl.maxBoostPsi,
    volumetricEff: round2(ve)
  };
}

/**
 * Sweep idle -> redline and compile an entire physical engine/drivetrain/chassis summary + dyno points.
 */
export function computeEffectivePowertrainSpec(baseArch, rawCustomSpec = null, env = null) {
  const cs = rawCustomSpec && typeof rawCustomSpec === 'object' ? rawCustomSpec : {};
  const pt = normalizePowertrainConfig(cs.powertrain, baseArch);
  pt._baseTorqueNm = cs.engine?.peakTorqueNm ?? baseArch.engine?.peakTorqueNm ?? 350;
  pt._basePowerKw = cs.engine?.peakPowerKw ?? baseArch.engine?.peakPowerKw ?? 180;

  const asp = ASPIRATION_PRESETS[pt.aspiration] || ASPIRATION_PRESETS.na;
  const cam = CAM_MODS[pt.boltOns?.camProfile] || CAM_MODS.stock;
  const fw = FLYWHEEL_MODS[pt.boltOns?.flywheel] || FLYWHEEL_MODS.stock;
  const clutch = CLUTCH_PRESETS[pt.drivetrain?.clutchType] || CLUTCH_PRESETS.stock_organic;
  const diff = DIFF_PRESETS[pt.drivetrain?.diffType] || DIFF_PRESETS.open;
  const tire = TIRE_COMPOUNDS[pt.tireCompound] || TIRE_COMPOUNDS.economy_allseason;
  const brake = BRAKE_KITS[pt.brakeKit] || BRAKE_KITS.stock_disc;
  const susp = SUSPENSION_KITS[pt.suspensionKit] || SUSPENSION_KITS.stock;
  const wMod = WEIGHT_MODS[pt.weightMod] || WEIGHT_MODS.none;
  const cfg = ENGINE_CONFIGS[pt.config] || ENGINE_CONFIGS.i4;
  const cool = COOLING_MODS[pt.boltOns?.cooling] || COOLING_MODS.stock;

  // Sweep Dyno Points from 700 RPM -> redline
  let engineCurve = [];
  let peakTorqueNm = 0;
  let peakTorqueRpm = 2800;
  let peakPowerKw = 0;
  let peakPowerRpm = 5600;
  let maxKnock = 0;
  let redlineRpm = 6500;
  let idleRpm = 750;
  let stallRpm = 520;
  let meanPistonSpeedMs = 0;
  let safePistonSpeedMs = 22.8;
  let maxSafeBoostPsi = 15;

  if (pt.usePhysicalBuilder) {
    const probe = evaluateThermodynamicEngineAtRpm(pt, 3000, { throttle: 1, env });
    redlineRpm = probe.redlineRpm;
    idleRpm = probe.idleRpm;
    stallRpm = probe.stallRpm;
    safePistonSpeedMs = probe.safePistonSpeedMs;
    maxSafeBoostPsi = probe.maxSafeBoostPsi;
    const stepRpm = Math.max(200, Math.round((redlineRpm - idleRpm) / 22));
    for (let rpm = Math.max(500, idleRpm - 200); rpm <= redlineRpm + 100; rpm += stepRpm) {
      const r = Math.min(redlineRpm, rpm);
      const ptOut = evaluateThermodynamicEngineAtRpm(pt, r, { throttle: 1, env });
      engineCurve.push({ rpm: Math.round(r), torqueNm: round1(ptOut.torqueNm), powerKw: round1(ptOut.powerKw), powerHp: round1(ptOut.powerKw * 1.34102) });
      if (ptOut.torqueNm > peakTorqueNm) {
        peakTorqueNm = round1(ptOut.torqueNm);
        peakTorqueRpm = Math.round(r);
      }
      if (ptOut.powerKw > peakPowerKw) {
        peakPowerKw = round1(ptOut.powerKw);
        peakPowerRpm = Math.round(r);
      }
      if (ptOut.knockSeverity > maxKnock) maxKnock = ptOut.knockSeverity;
      meanPistonSpeedMs = ptOut.meanPistonSpeedMs;
      if (r >= redlineRpm) break;
    }
  } else {
    // Legacy factory archetype spec (preserves exact existing vehicles)
    const engSrc = Object.assign({}, baseArch.engine, cs.engine || {});
    peakTorqueNm = Number(engSrc.peakTorqueNm) || 320;
    peakTorqueRpm = Number(engSrc.peakTorqueRpm) || 2600;
    peakPowerKw = Number(engSrc.peakPowerKw) || 165;
    peakPowerRpm = Number(engSrc.peakPowerRpm) || 5600;
    idleRpm = Number(engSrc.idleRpm) || 750;
    stallRpm = Number(engSrc.stallRpm) || 540;
    redlineRpm = Number(engSrc.redlineRpm) || 6500;
    const strokeM = Math.max(0.04, (pt.strokeMm || 86) * 0.001);
    meanPistonSpeedMs = cfg.cylinders > 0 ? round1((2 * strokeM * redlineRpm) / 60) : 0;
  }

  // Mass & Armor Adjustments
  const baseMass = Number.isFinite(Number(cs.massKg)) ? Number(cs.massKg) : baseArch.massKg;
  const exMassKg = (pt.extras?.rollCage ? 42 : 0) + (pt.extras?.bullbar ? 38 : 0) + (pt.extras?.cabinArmor ? 95 : 0);
  const effMassKg = Math.max(85, Math.round(baseMass + wMod.massDeltaKg + exMassKg));

  const baseCg = Number.isFinite(Number(cs.cgHeightM)) ? Number(cs.cgHeightM) : baseArch.cgHeightM;
  const effCgM = round2(clamp(baseCg + susp.cgDeltaM + (cfg.cgDeltaM || 0), 0.25, 2.8));
  const baseClear = Number.isFinite(Number(cs.groundClearanceM)) ? Number(cs.groundClearanceM) : (baseArch.groundClearanceM || 0.16);
  const effClearM = round2(clamp(baseClear + susp.clearDeltaM, 0.05, 1.4));

  const baseBrakeG = Number.isFinite(Number(cs.maxBrakeDecelG)) ? Number(cs.maxBrakeDecelG) : baseArch.maxBrakeDecelG;
  const effBrakeG = round2(clamp(baseBrakeG * brake.decelMult, 0.25, 1.75));

  const baseArmorFront = Number.isFinite(Number(cs.armorSummary?.frontMm)) ? Number(cs.armorSummary.frontMm) : (baseArch.armorSummary?.frontMm || 1.4);
  const baseArmorSide = Number.isFinite(Number(cs.armorSummary?.sideMm)) ? Number(cs.armorSummary.sideMm) : (baseArch.armorSummary?.sideMm || 1.1);
  const armorAddMm = pt.extras?.cabinArmor ? 4.0 : 0;

  const baseFly = Number(baseArch.engine?.flywheelInertiaKgM2) || 0.24;
  const effFlywheelKgM2 = round2(clamp(baseFly * cfg.inertiaMult * fw.inertiaMult, 0.06, 5.0));

  const baseShift = Number(cs.transmission?.shiftTimeSec) || Number(baseArch.transmission?.shiftTimeSec) || 0.28;
  const effShiftSec = round2(clamp(baseShift * fw.shiftMult * clutch.shiftMult, 0.06, 1.4));

  const clutchBaseNm = Math.max(260, (baseArch.engine?.peakTorqueNm || 320));
  const clutchCapNm = Math.round(clutchBaseNm * clutch.torqueMult);

  return {
    powertrain: pt,
    engineLabel: pt.usePhysicalBuilder
      ? `${pt.displacementL > 0 ? pt.displacementL.toFixed(1) + 'L ' : ''}${cfg.label}${pt.aspiration !== 'na' ? ' ' + asp.label.split(' (')[0] : ''}${pt.boltOns?.ecuTune !== 'stock' ? ' [Tuned]' : ''}`
      : (cs.engine?.label || baseArch.engine?.label || 'Engine'),
    engine: {
      label: pt.usePhysicalBuilder
        ? `${pt.displacementL > 0 ? pt.displacementL.toFixed(1) + 'L ' : ''}${cfg.label}${pt.aspiration !== 'na' ? ' ' + asp.label.split(' (')[0] : ''}`
        : (cs.engine?.label || baseArch.engine?.label),
      fuelType: pt.fuelType,
      peakTorqueNm: Math.round(peakTorqueNm),
      peakTorqueRpm: Math.round(peakTorqueRpm),
      peakPowerKw: Math.round(peakPowerKw),
      peakPowerRpm: Math.round(peakPowerRpm),
      idleRpm: Math.round(idleRpm),
      stallRpm: Math.round(stallRpm + fw.stallPenRpm + clutch.stallAddRpm),
      redlineRpm: Math.round(redlineRpm),
      flywheelInertiaKgM2: effFlywheelKgM2,
      displacementL: pt.displacementL,
      boreMm: pt.boreMm,
      strokeMm: pt.strokeMm,
      coolingMult: cool.rejectMult,
      aspSpec: asp,
      camSpec: cam
    },
    shiftTimeSec: effShiftSec,
    massKg: effMassKg,
    cgHeightM: effCgM,
    groundClearanceM: effClearM,
    maxBrakeDecelG: effBrakeG,
    armorSummary: {
      frontMm: round1(baseArmorFront + armorAddMm),
      sideMm: round1(baseArmorSide + armorAddMm),
      rearMm: Number.isFinite(Number(cs.armorSummary?.rearMm)) ? Number(cs.armorSummary.rearMm) : (baseArch.armorSummary?.rearMm || 1.1),
      roofMm: Number.isFinite(Number(cs.armorSummary?.roofMm)) ? Number(cs.armorSummary.roofMm) : (baseArch.armorSummary?.roofMm || 0.9),
      hasEra: cs.armorSummary?.hasEra !== undefined ? Boolean(cs.armorSummary.hasEra) : Boolean(baseArch.armorSummary?.hasEra)
    },
    tireSpec: tire,
    diffSpec: diff,
    clutchSpec: Object.assign({}, clutch, { capacityNm: clutchCapNm }),
    brakeSpec: brake,
    suspSpec: susp,
    dyno: {
      curve: engineCurve,
      peakTorqueNm: Math.round(peakTorqueNm),
      peakTorqueLbFt: Math.round(peakTorqueNm * 0.737562),
      peakTorqueRpm: Math.round(peakTorqueRpm),
      peakPowerKw: Math.round(peakPowerKw),
      peakPowerHp: Math.round(peakPowerKw * 1.34102),
      peakPowerRpm: Math.round(peakPowerRpm),
      idleRpm: Math.round(idleRpm),
      stallRpm: Math.round(stallRpm),
      redlineRpm: Math.round(redlineRpm),
      meanPistonSpeedMs,
      safePistonSpeedMs,
      maxSafeBoostPsi,
      knockRiskPct: Math.round(maxKnock * 100),
      clutchCapNm,
      clutchSlipping: peakTorqueNm > clutchCapNm,
      overPistonSpeed: meanPistonSpeedMs > safePistonSpeedMs,
      overBoost: pt.targetBoostPsi > maxSafeBoostPsi
    }
  };
}

/**
 * Deterministic simulated launch + 1/4-mile acceleration pull using the resolved engine curve,
 * gear ratios, final drive, tire peak grip, clutch slip clamp, mass, and aero drag.
 */
export function computeQuarterMilePerformance(effSpec, curveSampleFn) {
  const massKg = Math.max(85, Number(effSpec?.massKg) || 1500);
  const wheelR = Math.max(0.18, Number(effSpec?.wheelRadiusM) || 0.33);
  const dragCd = Math.max(0.16, Number(effSpec?.dragCd) || 0.30);
  const areaM2 = Math.max(0.4, Number(effSpec?.frontalAreaM2) || 2.28);
  const ratios = effSpec?.transmission?.gearRatios || [3.5, 2.2, 1.5, 1.1, 0.85];
  const finalDrive = Math.max(1.0, Number(effSpec?.transmission?.finalDrive) || 3.6);
  const transEff = clamp(Number(effSpec?.transmission?.efficiency) || 0.88, 0.55, 0.98);
  const shiftSec = Math.max(0.05, Number(effSpec?.shiftTimeSec) || 0.25);
  const clutchCap = effSpec?.clutchSpec?.capacityNm || 99999;
  const tireDry = effSpec?.tireSpec?.dryScale || 1.0;
  const driveMult = (effSpec?.driveType === 'awd' || effSpec?.driveType === '4wd' || effSpec?.isTracked) ? 0.98 : (effSpec?.driveType === 'fwd' ? 0.54 : 0.60);
  const maxTractN = massKg * GRAVITY * 0.96 * tireDry * driveMult;

  let vMs = 0;
  let distM = 0;
  let tSec = 0;
  let gear = 1;
  let shiftRem = 0;
  let zeroTo100Sec = null;
  let zeroTo60MphSec = null;
  let quarterMileSec = null;
  let quarterMileTrapKmh = null;
  let topSpeedKmh = 0;
  const dt = 0.05;
  const redline = effSpec?.engine?.redlineRpm || 6500;

  for (let step = 0; step < 900; step++) {
    tSec += dt;
    if (shiftRem > 0) {
      shiftRem = Math.max(0, shiftRem - dt);
      const dragN = 0.5 * 1.225 * dragCd * areaM2 * vMs * vMs;
      vMs = Math.max(0, vMs - ((dragN + 0.015 * massKg * GRAVITY) / massKg) * dt);
      distM += vMs * dt;
    } else {
      const ratio = ratios[clamp(gear - 1, 0, ratios.length - 1)] * finalDrive;
      const wheelRpm = (vMs / wheelR) * (60 / TWO_PI);
      const rpm = clamp(Math.max(effSpec?.engine?.idleRpm || 800, wheelRpm * ratio), 600, redline + 100);
      if (rpm >= redline * 0.96 && gear < ratios.length) {
        gear += 1;
        shiftRem = shiftSec;
      }
      const rawEngNm = typeof curveSampleFn === 'function' ? curveSampleFn(effSpec.engine, rpm, 1.0) : (effSpec?.engine?.peakTorqueNm || 320);
      const clampedNm = Math.min(rawEngNm, clutchCap);
      const wheelN = Math.min(maxTractN, (clampedNm * ratio * transEff) / wheelR);
      const dragN = 0.5 * 1.225 * dragCd * areaM2 * vMs * vMs;
      const rollN = 0.015 * massKg * GRAVITY;
      const ax = (wheelN - dragN - rollN) / massKg;
      vMs = Math.max(0, vMs + ax * dt);
      distM += vMs * dt;
    }

    const kmh = vMs * 3.6;
    if (kmh > topSpeedKmh) topSpeedKmh = kmh;
    if (zeroTo60MphSec === null && kmh >= 96.56) zeroTo60MphSec = round2(tSec);
    if (zeroTo100Sec === null && kmh >= 100.0) zeroTo100Sec = round2(tSec);
    if (quarterMileSec === null && distM >= 402.336) {
      quarterMileSec = round2(tSec);
      quarterMileTrapKmh = round1(kmh);
    }
    if (tSec >= 35.0) break;
  }

  const peakHp = (effSpec?.engine?.peakPowerKw || 150) * 1.34102;
  return {
    zeroTo100Sec: zeroTo100Sec ?? 35.0,
    zeroTo60MphSec: zeroTo60MphSec ?? 35.0,
    quarterMileSec: quarterMileSec ?? 35.0,
    quarterMileTrapKmh: quarterMileTrapKmh ?? round1(topSpeedKmh),
    topSpeedKmh: round1(topSpeedKmh),
    powerToWeightHpTonne: round1(peakHp / Math.max(0.1, massKg / 1000))
  };
}
