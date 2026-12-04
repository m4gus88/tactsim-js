/**
 * Standalone Climbing, Rappelling, Rope Rigging & Fall Trauma Solver (zero DOM).
 * Models power-to-weight load, slope/surface friction, grip endurance pump,
 * capstan rappel friction & fast-rope palm heat, Z-rig haul mechanical advantage,
 * Fall Factor arrest shock vs. anchor pullout, and direct Fall/Drop blunt trauma
 * integrated directly with Medical (applyWoundSpecToCombatant) & Physique.
 */

const G = 9.80665;

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

function round2(val) {
  return Math.round((Number(val) || 0) * 100) / 100;
}

export const CLIMB_ACTIVITY_MODES = {
  free_climb: { key: 'free_climb', label: 'Free / Lead Climbing' },
  rappel: { key: 'rappel', label: 'Rappelling & Tactical Fast-Rope' },
  fixed_haul: { key: 'fixed_haul', label: 'Fixed-Line Ascent & Hauling (Z-Rig)' },
  direct_fall: { key: 'direct_fall', label: 'Direct Fall / Drop Simulation (Medical Trauma)' }
};

export const CLIMB_SCENARIO_PRESETS = {
  urban_masonry: {
    key: 'urban_masonry',
    label: 'Urban Brick / Concrete Facade (14 m)',
    mode: 'free_climb',
    routeName: '4-Story Brick & Concrete Wall',
    heightM: 14,
    angleDeg: 90,
    surface: 'brick_masonry',
    condition: 'dry',
    holdQuality: 'moderate',
    ropeType: 'static_tactical',
    ropeLengthM: 30,
    belayMethod: 'top_rope',
    anchorType: 'rooftop_structure',
    landingSurface: 'concrete_rock',
    notes: 'Vertical brick ledges, window sills, and conduit seams (~4 floors). Unforgiving concrete landing below.'
  },
  granite_pitch: {
    key: 'granite_pitch',
    label: 'Granite Crack & Face Pitch (28 m)',
    mode: 'free_climb',
    routeName: 'Granite Crack Pitch (5.9 / V3)',
    heightM: 28,
    angleDeg: 88,
    surface: 'granite_rough',
    condition: 'dry',
    holdQuality: 'good',
    ropeType: 'dynamic_kernmantle',
    ropeLengthM: 60,
    belayMethod: 'lead_pro',
    anchorType: 'solid_cam_rock',
    landingSurface: 'concrete_rock',
    notes: 'High-friction granite pitch with solid crack protection intervals and dynamic lead rope.'
  },
  overhang_wet: {
    key: 'overhang_wet',
    label: 'Wet Limestone Overhang (18 m, 108°)',
    mode: 'free_climb',
    routeName: 'Slick Limestone Overhang',
    heightM: 18,
    angleDeg: 108,
    surface: 'smooth_limestone',
    condition: 'wet_rain',
    holdQuality: 'poor',
    ropeType: 'dynamic_kernmantle',
    ropeLengthM: 50,
    belayMethod: 'lead_pro',
    anchorType: 'two_bolt_eq',
    landingSurface: 'mud_gravel',
    notes: 'Overhanging wet rock rapidly pumps forearm grip; foot slips swing onto lead gear.'
  },
  helo_fastrope: {
    key: 'helo_fastrope',
    label: 'Helo / Rooftop Fast-Rope (22 m)',
    mode: 'rappel',
    routeName: 'Tactical Fast-Rope Insertion',
    heightM: 22,
    angleDeg: 90,
    surface: 'smooth_concrete',
    condition: 'dry',
    ropeType: 'static_tactical',
    ropeLengthM: 30,
    device: 'fast_rope',
    rappelSpeed: 'tactical_rapid',
    anchorType: 'massive_beam',
    landingSurface: 'soil_turf',
    notes: 'Rapid tactical fast-rope descent (no harness friction device). Heavy gloves required to avoid severe palm burns.'
  },
  cliff_rappel: {
    key: 'cliff_rappel',
    label: 'Night Tactical Cliff Rappel (35 m)',
    mode: 'rappel',
    routeName: 'Steep Cliff Abseil (35 m)',
    heightM: 35,
    angleDeg: 85,
    surface: 'granite_rough',
    condition: 'dry',
    ropeType: 'static_tactical',
    ropeLengthM: 50,
    device: 'atc_fig8',
    rappelSpeed: 'controlled',
    anchorType: 'massive_beam',
    landingSurface: 'mud_gravel',
    notes: 'Controlled night tactical abseil using Figure-8/ATC off a bombproof tree/anchor.'
  },
  casualty_haul: {
    key: 'casualty_haul',
    label: 'Ravine Casualty / Kit Haul (3:1 Z-Rig, 18 m)',
    mode: 'fixed_haul',
    routeName: 'Ravine 3:1 Z-Rig Haul',
    heightM: 18,
    angleDeg: 82,
    surface: 'granite_rough',
    condition: 'wet_rain',
    ropeType: 'static_tactical',
    ropeLengthM: 60,
    haulRatio: 'z_3_1',
    haulLoadKg: 95,
    anchorType: 'massive_beam',
    landingSurface: 'mud_gravel',
    notes: 'Mechanical-advantage 3:1 Z-rig haul lifting a 95 kg casualty or heavy weapon case up an 18 m slope.'
  },
  ice_wall: {
    key: 'ice_wall',
    label: 'Alpine Ice Wall Pitch (24 m)',
    mode: 'free_climb',
    routeName: 'Steep Alpine Water Ice',
    heightM: 24,
    angleDeg: 84,
    surface: 'glacier_ice',
    condition: 'icy',
    holdQuality: 'moderate',
    footwear: 'crampons_tools',
    ropeType: 'dynamic_kernmantle',
    ropeLengthM: 60,
    belayMethod: 'lead_pro',
    anchorType: 'ice_screw',
    landingSurface: 'deep_snow_brush',
    notes: 'Requires crampons & ice tools; ice screws can shear on high fall-factor shock loads.'
  },
  direct_fall_drop: {
    key: 'direct_fall_drop',
    label: 'Direct Fall / Ledge Drop (10 m)',
    mode: 'direct_fall',
    routeName: '3-Story Window / Ledge Fall',
    heightM: 10,
    fallDistanceM: 10,
    angleDeg: 90,
    surface: 'smooth_concrete',
    landingSurface: 'concrete_rock',
    notes: 'Standalone free-fall impact trauma calculator (independent of ropes or climbing).'
  }
};

export const CLIMB_SURFACE_PRESETS = {
  granite_rough: { key: 'granite_rough', label: 'Rough Granite / Textured Rock', mu: 0.85, diffMod: -0.4 },
  brick_masonry: { key: 'brick_masonry', label: 'Brick / Masonry / Industrial Steel', mu: 0.70, diffMod: 0.3 },
  tree_bark: { key: 'tree_bark', label: 'Tree Trunk / Heavy Bark', mu: 0.72, diffMod: 0.4 },
  smooth_limestone: { key: 'smooth_limestone', label: 'Polished Limestone / Smooth Pipe', mu: 0.50, diffMod: 1.4 },
  smooth_concrete: { key: 'smooth_concrete', label: 'Smooth Concrete / Glass Sill', mu: 0.48, diffMod: 1.8 },
  loose_scree: { key: 'loose_scree', label: 'Crumbling Rock / Rotten Shale', mu: 0.56, diffMod: 1.6, holdBreakRisk: 0.14 },
  glacier_ice: { key: 'glacier_ice', label: 'Alpine Glacier / Water Ice', mu: 0.18, diffMod: 2.8, requiresTools: true }
};

export const CLIMB_CONDITION_PRESETS = {
  dry: { key: 'dry', label: 'Dry / Good Traction', muMult: 1.0, diffAdd: 0.0, slipMult: 1.0 },
  dusty_mud: { key: 'dusty_mud', label: 'Dusty / Mud-Slicked', muMult: 0.72, diffAdd: 0.9, slipMult: 1.45 },
  wet_rain: { key: 'wet_rain', label: 'Wet / Driving Rain', muMult: 0.58, diffAdd: 1.6, slipMult: 1.85 },
  icy: { key: 'icy', label: 'Verglas / Glazed Ice', muMult: 0.34, diffAdd: 2.6, slipMult: 2.6 }
};

export const CLIMB_HOLD_PRESETS = {
  ladder_jugs: { key: 'ladder_jugs', label: 'Rungs / Deep Jugs / Ladder', diffAdd: -2.4, paceMult: 1.6, pumpMult: 0.45 },
  good: { key: 'good', label: 'Positive Ledges & Solid Cracks', diffAdd: -0.6, paceMult: 1.05, pumpMult: 0.85 },
  moderate: { key: 'moderate', label: 'Intermediate Crimps / Window Sills', diffAdd: 0.8, paceMult: 0.85, pumpMult: 1.15 },
  poor: { key: 'poor', label: 'Thin Micro-Edges / Slopers / Smears', diffAdd: 2.3, paceMult: 0.60, pumpMult: 1.55 },
  blank: { key: 'blank', label: 'Near-Featureless Smooth Wall (Tool/Jam Req.)', diffAdd: 4.0, paceMult: 0.40, pumpMult: 1.95 }
};

export const CLIMB_FOOTWEAR_PRESETS = {
  bare_casual: { key: 'bare_casual', label: 'Bare Hands & Casual Sneakers', muBonus: 0.0, iceCapable: false, diffAdd: 0.5 },
  combat_boots: { key: 'combat_boots', label: 'Combat Boots + Tactical Gloves', muBonus: 0.05, iceCapable: false, diffAdd: 0.35, gloveProtect: true },
  climbing_shoes: { key: 'climbing_shoes', label: 'Climbing Shoes + Chalk Bag', muBonus: 0.25, iceCapable: false, diffAdd: -1.1 },
  crampons_tools: { key: 'crampons_tools', label: 'Crampons + Dual Ice Tools', muBonus: 0.42, iceCapable: true, diffAdd: -1.4, gloveProtect: true }
};

export const CLIMB_ROPE_PRESETS = {
  none: { key: 'none', label: 'No Rope (Free Solo / Unbelayed)', strengthKn: 0, modulusKn: 0, dynamic: false },
  dynamic_kernmantle: { key: 'dynamic_kernmantle', label: 'Dynamic Climbing Rope (UIAA ~22 kN)', strengthKn: 22.0, modulusKn: 21.0, dynamic: true },
  static_tactical: { key: 'static_tactical', label: 'Static Tactical / Rescue Rope (~24 kN)', strengthKn: 24.0, modulusKn: 62.0, dynamic: false },
  paracord_improv: { key: 'paracord_improv', label: '550 Paracord / Improvised Utility Line (~2.4 kN)', strengthKn: 2.4, modulusKn: 48.0, dynamic: false }
};

export const CLIMB_BELAY_MODES = {
  none_solo: { key: 'none_solo', label: 'No Belay / Unprotected Solo', arrestProb: 0, maxFallM: 999 },
  top_rope: { key: 'top_rope', label: 'Top-Rope / Anchor Above (Short Catch)', arrestProb: 0.96, defaultFallM: 1.2 },
  lead_pro: { key: 'lead_pro', label: 'Lead Climbing w/ Placed Protection', arrestProb: 0.88, defaultFallM: 4.2 }
};

export const RAPPEL_DEVICE_PRESETS = {
  autostop_grigri: { key: 'autostop_grigri', label: 'Auto-Stop Descender (GriGri / RIG)', handRatio: 0.06, slipPenalty: -1.4, burnFactor: 0.05 },
  atc_fig8: { key: 'atc_fig8', label: 'Figure-8 / ATC Belay Tube', handRatio: 0.14, slipPenalty: 0.0, burnFactor: 0.15 },
  munter: { key: 'munter', label: 'Munter Hitch Carabiner', handRatio: 0.17, slipPenalty: 0.5, burnFactor: 0.25 },
  dulfersitz: { key: 'dulfersitz', label: 'Body Wrap (Dulfersitz — No Hardware)', handRatio: 0.29, slipPenalty: 1.8, burnFactor: 0.55 },
  fast_rope: { key: 'fast_rope', label: 'Tactical Fast-Rope (Gloves Only)', handRatio: 0.42, slipPenalty: 1.5, burnFactor: 1.0 }
};

export const RAPPEL_SPEED_PRESETS = {
  controlled: { key: 'controlled', label: 'Controlled Descent (~1.2 m/s)', speedMs: 1.2, diffAdd: 0.0, heatMult: 0.45 },
  tactical_rapid: { key: 'tactical_rapid', label: 'Tactical Rapid Bound (~3.0 m/s)', speedMs: 3.0, diffAdd: 1.3, heatMult: 1.0 },
  aussie_run: { key: 'aussie_run', label: 'Aussie Face-Down Run (~4.5 m/s)', speedMs: 4.5, diffAdd: 2.2, heatMult: 1.35 }
};

export const HAUL_RATIO_PRESETS = {
  jumar_solo: { key: 'jumar_solo', label: 'Solo Fixed-Line Ascent (Jumar / Prusik)', ma: 1.0, efficiency: 0.95, isAscent: true },
  direct_1_1: { key: 'direct_1_1', label: '1:1 Direct Haul (No Pulley Advantage)', ma: 1.0, efficiency: 0.80, isAscent: false },
  z_3_1: { key: 'z_3_1', label: '3:1 Z-Rig Haul System', ma: 3.0, efficiency: 0.74, isAscent: false },
  compound_5_1: { key: 'compound_5_1', label: '5:1 Compound Pulley System', ma: 5.0, efficiency: 0.68, isAscent: false }
};

export const ANCHOR_PRESETS = {
  massive_beam: { key: 'massive_beam', label: 'Massive Oak / Steel I-Beam / Bollard (~35 kN)', ratingKn: 35.0, slipRisk: 0.01 },
  two_bolt_eq: { key: 'two_bolt_eq', label: '2-Bolt Equalized Hanger Station (~24 kN)', ratingKn: 24.0, slipRisk: 0.02 },
  solid_cam_rock: { key: 'solid_cam_rock', label: 'Solid Cam / Chock in Sound Rock (~14 kN)', ratingKn: 14.0, slipRisk: 0.06 },
  ice_screw: { key: 'ice_screw', label: '19cm Ice Screw / Driven Piton (~10 kN)', ratingKn: 10.0, slipRisk: 0.12 },
  rooftop_structure: { key: 'rooftop_structure', label: 'Rooftop Vent / Railing / Drain Mount (~7.5 kN)', ratingKn: 7.5, slipRisk: 0.15 },
  hasty_marginal: { key: 'hasty_marginal', label: 'Hasty / Rotten Rock / Single Weak Point (~3.2 kN)', ratingKn: 3.2, slipRisk: 0.30 }
};

export const LANDING_SURFACE_PRESETS = {
  concrete_rock: { key: 'concrete_rock', label: 'Concrete / Asphalt / Jagged Rock', stopDistM: 0.06, softFactor: 1.0, isWater: false },
  soil_turf: { key: 'soil_turf', label: 'Packed Soil / Forest Turf', stopDistM: 0.22, softFactor: 0.74, isWater: false },
  mud_gravel: { key: 'mud_gravel', label: 'Loose Gravel / Deep Mud / Sand', stopDistM: 0.34, softFactor: 0.62, isWater: false },
  deep_snow_brush: { key: 'deep_snow_brush', label: 'Deep Powder Snow / Dense Canopy Brush', stopDistM: 0.90, softFactor: 0.42, isWater: false },
  shallow_water: { key: 'shallow_water', label: 'Shallow Water (< 1.5 m Depth)', stopDistM: 1.05, softFactor: 0.48, isWater: true },
  deep_water: { key: 'deep_water', label: 'Deep Open Water (> 3 m Depth)', stopDistM: 2.50, softFactor: 0.28, isWater: true }
};

export function createDefaultClimbingState() {
  const p = CLIMB_SCENARIO_PRESETS.urban_masonry;
  return {
    preset: p.key,
    mode: p.mode,
    routeName: p.routeName,
    notes: p.notes,
    heightM: p.heightM,
    progressM: 0,
    elapsedSec: 0,
    attempts: 0,
    angleDeg: p.angleDeg,
    surface: p.surface,
    condition: p.condition,
    holdQuality: p.holdQuality,
    footwear: 'combat_boots',
    ropeType: p.ropeType,
    ropeLengthM: p.ropeLengthM,
    belayMethod: p.belayMethod,
    device: 'atc_fig8',
    rappelSpeed: 'controlled',
    haulRatio: 'z_3_1',
    haulLoadKg: 95,
    anchorType: p.anchorType,
    backupAnchor: true,
    landingSurface: p.landingSurface,
    fallDistanceM: 8.0,
    breakfallAttempt: true,
    operatorSkill: 5,
    strength: 5,
    agility: 5,
    endurance: 5,
    bodyMassKg: 78,
    carriedKg: 10,
    oneArmImpaired: false,
    fatiguePct: 0,
    pumpAccumPct: 0,
    windSpeedMs: 2,
    glovesWorn: true,
    d100Roll: null,
    lastRollOutcome: null
  };
}

export function normalizeClimbingState(raw) {
  const def = createDefaultClimbingState();
  if (!raw || typeof raw !== 'object') return def;
  return {
    preset: raw.preset === 'custom' || CLIMB_SCENARIO_PRESETS[raw.preset] ? raw.preset : def.preset,
    mode: CLIMB_ACTIVITY_MODES[raw.mode] ? raw.mode : def.mode,
    routeName: String(raw.routeName || def.routeName).trim() || def.routeName,
    notes: String(raw.notes || ''),
    heightM: clamp(Number.isFinite(Number(raw.heightM)) ? Number(raw.heightM) : def.heightM, 1, 500),
    progressM: clamp(Number.isFinite(Number(raw.progressM)) ? Number(raw.progressM) : 0, 0, 500),
    elapsedSec: Math.max(0, Number.isFinite(Number(raw.elapsedSec)) ? Number(raw.elapsedSec) : 0),
    attempts: Math.max(0, Math.round(Number(raw.attempts) || 0)),
    angleDeg: clamp(Number.isFinite(Number(raw.angleDeg)) ? Number(raw.angleDeg) : def.angleDeg, 25, 135),
    surface: CLIMB_SURFACE_PRESETS[raw.surface] ? raw.surface : def.surface,
    condition: CLIMB_CONDITION_PRESETS[raw.condition] ? raw.condition : def.condition,
    holdQuality: CLIMB_HOLD_PRESETS[raw.holdQuality] ? raw.holdQuality : def.holdQuality,
    footwear: CLIMB_FOOTWEAR_PRESETS[raw.footwear] ? raw.footwear : def.footwear,
    ropeType: CLIMB_ROPE_PRESETS[raw.ropeType] ? raw.ropeType : def.ropeType,
    ropeLengthM: clamp(Number.isFinite(Number(raw.ropeLengthM)) ? Number(raw.ropeLengthM) : def.ropeLengthM, 2, 300),
    belayMethod: CLIMB_BELAY_MODES[raw.belayMethod] ? raw.belayMethod : def.belayMethod,
    device: RAPPEL_DEVICE_PRESETS[raw.device] ? raw.device : def.device,
    rappelSpeed: RAPPEL_SPEED_PRESETS[raw.rappelSpeed] ? raw.rappelSpeed : def.rappelSpeed,
    haulRatio: HAUL_RATIO_PRESETS[raw.haulRatio] ? raw.haulRatio : def.haulRatio,
    haulLoadKg: clamp(Number.isFinite(Number(raw.haulLoadKg)) ? Number(raw.haulLoadKg) : def.haulLoadKg, 5, 400),
    anchorType: ANCHOR_PRESETS[raw.anchorType] ? raw.anchorType : def.anchorType,
    backupAnchor: Boolean(raw.backupAnchor),
    landingSurface: LANDING_SURFACE_PRESETS[raw.landingSurface] ? raw.landingSurface : def.landingSurface,
    fallDistanceM: clamp(Number.isFinite(Number(raw.fallDistanceM)) ? Number(raw.fallDistanceM) : def.fallDistanceM, 0.5, 400),
    breakfallAttempt: raw.breakfallAttempt !== false,
    operatorSkill: clamp(Number.isFinite(Number(raw.operatorSkill)) ? Number(raw.operatorSkill) : 5, 1, 10),
    strength: clamp(Number.isFinite(Number(raw.strength)) ? Number(raw.strength) : 5, 1, 10),
    agility: clamp(Number.isFinite(Number(raw.agility)) ? Number(raw.agility) : 5, 1, 10),
    endurance: clamp(Number.isFinite(Number(raw.endurance)) ? Number(raw.endurance) : 5, 1, 10),
    bodyMassKg: clamp(Number.isFinite(Number(raw.bodyMassKg)) ? Number(raw.bodyMassKg) : 78, 12, 400),
    carriedKg: clamp(Number.isFinite(Number(raw.carriedKg)) ? Number(raw.carriedKg) : 10, 0, 200),
    oneArmImpaired: Boolean(raw.oneArmImpaired),
    fatiguePct: clamp(Number.isFinite(Number(raw.fatiguePct)) ? Number(raw.fatiguePct) : 0, 0, 100),
    pumpAccumPct: clamp(Number.isFinite(Number(raw.pumpAccumPct)) ? Number(raw.pumpAccumPct) : 0, 0, 100),
    windSpeedMs: clamp(Number.isFinite(Number(raw.windSpeedMs)) ? Number(raw.windSpeedMs) : 2, 0, 45),
    glovesWorn: raw.glovesWorn !== false,
    d100Roll: Number.isFinite(Number(raw.d100Roll)) && Number(raw.d100Roll) >= 1 && Number(raw.d100Roll) <= 100
      ? Math.round(Number(raw.d100Roll))
      : null,
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

function computeAnchorRatingKn(anchorSpec, backupAnchor) {
  const baseKn = anchorSpec?.ratingKn ?? 10.0;
  return round1(backupAnchor ? baseKn * 1.45 : baseKn);
}

/**
 * Evaluate ground or water fall impact mechanics & generate a trauma spec compatible with Medical.
 */
export function evaluateFallImpact({
  dropHeightM = 6,
  bodyMassKg = 78,
  carriedKg = 0,
  agility = 5,
  strength = 5,
  landingSurface = 'concrete_rock',
  breakfallAttempt = true,
  breakfallSucceeded = null,
  d100Roll = null
} = {}) {
  const h = clamp(Number(dropHeightM) || 0, 0.2, 400);
  const totalMassKg = Math.max(12, (Number(bodyMassKg) || 78) + (Number(carriedKg) || 0));
  const surf = LANDING_SURFACE_PRESETS[landingSurface] || LANDING_SURFACE_PRESETS.concrete_rock;

  // Mild quadratic air drag caps human terminal speed near ~54 m/s
  const vVacuum = Math.sqrt(2 * G * h);
  const vTerminal = 54.0;
  const vImpactMs = round1(vTerminal * Math.tanh(vVacuum / vTerminal));
  const kineticEnergyJ = Math.round(0.5 * totalMassKg * vImpactMs * vImpactMs);

  // Breakfall / Parachute Landing Fall (PLF) mitigates low/moderate drops into survivable rolls
  const agi = clamp(Number(agility) || 5, 1, 10);
  const str = clamp(Number(strength) || 5, 1, 10);
  const kitRatio = clamp((Number(carriedKg) || 0) / Math.max(30, Number(bodyMassKg) || 78), 0, 1.0);
  const breakfallChancePct = breakfallAttempt
    ? Math.round(clamp(18 + agi * 7.2 - kitRatio * 22 - Math.max(0, h - 4) * 3.8, 5, 92))
    : 0;
  const plfOk = breakfallSucceeded !== null
    ? Boolean(breakfallSucceeded)
    : (breakfallAttempt && Number.isFinite(d100Roll) ? d100Roll <= breakfallChancePct : false);

  let effectiveStopM = surf.stopDistM;
  if (plfOk && !surf.isWater) {
    effectiveStopM += clamp(0.28 + agi * 0.045 - kitRatio * 0.14, 0.12, 0.72);
  }
  // High-speed water surface tension acts firmer (> 14 m/s)
  if (surf.isWater && vImpactMs > 12) {
    effectiveStopM = Math.max(0.35, surf.stopDistM * Math.pow(12 / vImpactMs, 0.85));
  }

  const decelG = round1((vImpactMs * vImpactMs) / (2 * G * Math.max(0.05, effectiveStopM)));
  const shockScale = (decelG / 14.0) * (totalMassKg / 85) * surf.softFactor * (plfOk ? 0.62 : 1.0);

  const severityRatio = clamp((h - (plfOk ? 2.4 : 1.4)) / (surf.isWater ? 26 : 13.5), 0, 1.8) * Math.sqrt(Math.max(0.35, surf.softFactor));
  const rawSeverity = clamp(0.15 * shockScale + 0.85 * severityRatio, 0, 2.0);

  const incapPct = Math.round(clamp(rawSeverity * 72 + (h >= 5 && !plfOk && !surf.isWater ? 18 : 0), 4, 99));
  const unconsciousPct = Math.round(clamp(Math.max(0, rawSeverity - 0.25) * 62, 0, 99));
  const fracture = !surf.isWater && (rawSeverity >= 0.38 || (h >= 3.8 && !plfOk && surf.key === 'concrete_rock'));
  const legsDisabled = fracture && h >= 4.2 && !surf.isWater;
  const paralyzed = !surf.isWater && rawSeverity >= 1.15;
  const lethalCns = rawSeverity >= 1.55 || (surf.isWater && vImpactMs >= 32);

  const bleedInternalMlSec = rawSeverity >= 0.55
    ? round1(clamp((rawSeverity - 0.50) * 14.5 * (totalMassKg / 80), 0.5, 28))
    : 0;
  const concussionAdd = rawSeverity >= 0.35 ? Math.round(clamp(rawSeverity * 38, 6, 85)) : 0;
  const painAdd = Math.round(clamp(10 + rawSeverity * 52, 8, 95));
  const pneumoAdd = rawSeverity >= 0.72 ? round2(clamp((rawSeverity - 0.65) * 0.48, 0.08, 0.75)) : 0;

  let zone = 'Lower Extremities & Pelvis';
  let summary = 'Minor Impact / Contusion';
  if (lethalCns || rawSeverity >= 1.35) {
    zone = 'Pelvis, Spine & Cranium (Polytrauma)';
    summary = 'Catastrophic High-Energy Impact Polytrauma';
  } else if (fracture && h >= 7.5) {
    zone = 'Femur, Pelvis & Lumbar Spine';
    summary = 'Severe Fall Trauma (Lower-Extremity / Pelvic Fracture)';
  } else if (fracture) {
    zone = 'Lower Leg / Ankle (Tibia-Fibula)';
    summary = 'Compound Limb Impact / Fracture';
  } else if (rawSeverity >= 0.22) {
    zone = 'Thorax & Extremities (Blunt Impact)';
    summary = 'Moderate Blunt Fall / Sprain Shock';
  } else {
    summary = plfOk ? 'Clean Breakfall / PLF Roll (Minimal Injury)' : 'Light Landing Impact';
  }

  const critSec = bleedInternalMlSec >= 3.0
    ? Math.round(clamp(4200 / Math.max(1, bleedInternalMlSec), 30, 1800))
    : null;
  const flags = [];
  if (plfOk) flags.push('Breakfall / PLF Mitigated');
  if (fracture) flags.push('Bone Fracture');
  if (concussionAdd >= 25) flags.push('Concussion / Blunt CNS');
  if (pneumoAdd >= 0.15) flags.push('Pulmonary Contusion / Pneumothorax');
  if (paralyzed) flags.push('Spinal Compression');
  if (surf.isWater && h >= 14) flags.push('High-Speed Water Impact');

  const woundSpec = {
    label: `Fall Impact (${h.toFixed(1)} m → ${surf.label})`,
    hitZone: zone,
    summary,
    incapPct,
    unconsciousPct,
    lethalCns,
    paralyzed,
    legsDisabled,
    armsDisabled: false,
    bleedExtremityMlSec: 0,
    bleedPackableMlSec: 0,
    bleedInternalMlSec,
    pneumoAdd,
    cardiacAdd: rawSeverity >= 1.25 ? 0.35 : 0,
    concussionAdd,
    painAdd,
    fracture,
    incapCategory: paralyzed || lethalCns ? 'cns' : 'shock',
    criticalTimeSec: critSec,
    flags
  };

  return {
    dropHeightM: round1(h),
    totalMassKg: round1(totalMassKg),
    vImpactMs,
    kineticEnergyJ,
    decelG,
    breakfallChancePct,
    breakfallSucceeded: plfOk,
    landingSurface: surf,
    severityScore: round2(rawSeverity),
    woundSpec
  };
}

/**
 * Build a thermal burn wound spec when a fast-rope descent overheats bare or inadequately protected hands.
 */
export function buildRopeBurnWoundSpec(heatC = 140) {
  const severe = heatC >= 165;
  return {
    label: `Fast-Rope Palmar Friction Burn (~${Math.round(heatC)}°C)`,
    hitZone: 'Hands / Palms (Friction Burn)',
    summary: severe ? '2°–3° Palmar Rope Burn (Grip Compromised)' : '1°–2° Palmar Friction Burn',
    incapPct: severe ? 34 : 16,
    unconsciousPct: severe ? 4 : 0,
    lethalCns: false,
    paralyzed: false,
    legsDisabled: false,
    armsDisabled: severe,
    bleedExtremityMlSec: 0,
    bleedPackableMlSec: 0,
    bleedInternalMlSec: 0,
    pneumoAdd: 0,
    cardiacAdd: 0,
    concussionAdd: 0,
    painAdd: severe ? 42 : 22,
    fracture: false,
    incapCategory: 'pain',
    criticalTimeSec: null,
    flags: ['Friction Thermal Burn', severe ? 'Severe Grip Impairment' : 'Blistered Palms']
  };
}

/**
 * Compute full physical probabilities, rope/anchor loads (`kN`), shock safety, and fall hazard.
 */
export function evaluateClimbingScenario(rawState) {
  const s = normalizeClimbingState(rawState);
  const surf = CLIMB_SURFACE_PRESETS[s.surface] || CLIMB_SURFACE_PRESETS.granite_rough;
  const cond = CLIMB_CONDITION_PRESETS[s.condition] || CLIMB_CONDITION_PRESETS.dry;
  const hold = CLIMB_HOLD_PRESETS[s.holdQuality] || CLIMB_HOLD_PRESETS.moderate;
  const foot = CLIMB_FOOTWEAR_PRESETS[s.footwear] || CLIMB_FOOTWEAR_PRESETS.combat_boots;
  const rope = CLIMB_ROPE_PRESETS[s.ropeType] || CLIMB_ROPE_PRESETS.dynamic_kernmantle;
  const belay = CLIMB_BELAY_MODES[s.belayMethod] || CLIMB_BELAY_MODES.top_rope;
  const dev = RAPPEL_DEVICE_PRESETS[s.device] || RAPPEL_DEVICE_PRESETS.atc_fig8;
  const rSpd = RAPPEL_SPEED_PRESETS[s.rappelSpeed] || RAPPEL_SPEED_PRESETS.controlled;
  const haul = HAUL_RATIO_PRESETS[s.haulRatio] || HAUL_RATIO_PRESETS.z_3_1;
  const anchor = ANCHOR_PRESETS[s.anchorType] || ANCHOR_PRESETS.rooftop_structure;

  const anchorRatingKn = computeAnchorRatingKn(anchor, s.backupAnchor);
  const angleRad = (s.angleDeg * Math.PI) / 180;
  const sinA = Math.sin(angleRad);
  const cosA = Math.cos(angleRad); // negative when overhanging (> 90 deg)

  const totalMassKg = round1(s.bodyMassKg + s.carriedKg);
  const staticLoadKn = round2((totalMassKg * G) / 1000);
  const activeWeightKn = round2(s.mode === 'fixed_haul' && !haul.isAscent ? (s.haulLoadKg * G) / 1000 : staticLoadKn);

  // Max 2H pull capability aligned with physique.js
  const bodyScale = clamp(Math.pow(s.bodyMassKg / 78, 0.68), 0.35, 3.8);
  const armFactor = s.oneArmImpaired ? 0.42 : 1.0;
  const fatigueScale = 1 - (s.fatiguePct / 100) * 0.30 - (s.pumpAccumPct / 100) * 0.25;
  const liftCapKg = round1((0.45 + 0.22 * Math.pow(s.strength, 1.05)) * (bodyScale * 78) * armFactor * Math.max(0.4, fatigueScale));
  const loadToStrRatio = totalMassKg / Math.max(30, liftCapKg * 0.68);

  const effMu = round2(clamp(surf.mu * cond.muMult + foot.muBonus, 0.08, 1.2));

  // Mode-specific difficulty, time, force, and fall modeling
  let successPct = 75;
  let stepLabel = 'Climb 1 Pitch';
  let stepSpanM = Math.min(12, Math.max(3, s.heightM - s.progressM));
  let expectedStepSec = 25;
  let compatBlocked = false;
  let compatReason = '';

  let handBrakeKg = 0;
  let requiredPullKg = 0;
  let ropeShortfall = false;
  let fastRopeHeatC = 25;
  let shockForceKn = staticLoadKn;
  let fallFactor = 0;
  let ropeSnapsOnFall = false;
  let anchorFailsOnFall = false;

  const angleOverhangPenalty = s.angleDeg > 90
    ? (s.angleDeg - 90) * 0.13
    : (s.angleDeg - 65) * 0.05;

  const effSkill = s.operatorSkill * 0.50 + s.agility * 0.30 + s.strength * 0.20;
  const armPenalty = s.oneArmImpaired ? (s.mode === 'rappel' ? 2.0 : 3.2) : 0.0;
  const windPenalty = Math.max(0, s.windSpeedMs - 10) * 0.14;
  const fatiguePenalty = (s.fatiguePct * 0.025) + (s.pumpAccumPct * 0.032);

  if (s.mode === 'free_climb') {
    if (surf.requiresTools && !foot.iceCapable) {
      compatBlocked = true;
      compatReason = 'Steep ice requires Crampons & Ice Tools (impossible in regular footwear without chopped steps).';
    }
    const diffScore =
      4.2 +
      surf.diffMod +
      cond.diffAdd +
      hold.diffAdd +
      foot.diffAdd +
      angleOverhangPenalty +
      (loadToStrRatio - 0.85) * 3.4 +
      armPenalty +
      windPenalty +
      fatiguePenalty;
    const margin = effSkill - diffScore;
    successPct = compatBlocked ? 0 : Math.round(clamp(58 + margin * 9.5, 4, 98));

    const climbRateMs = clamp((0.36 + effSkill * 0.05) * hold.paceMult * Math.max(0.45, 1.15 - loadToStrRatio * 0.35), 0.10, 1.3);
    stepSpanM = round1(Math.min(10, Math.max(2, s.heightM - s.progressM || Math.min(10, s.heightM))));
    expectedStepSec = round1(stepSpanM / climbRateMs);
    stepLabel = s.heightM - s.progressM <= stepSpanM ? 'Finish Top-Out' : `Climb +${stepSpanM} m`;

    const estFallH = rope.key === 'none'
      ? Math.max(2, s.progressM + stepSpanM * 0.5)
      : (s.belayMethod === 'top_rope' ? belay.defaultFallM : clamp(belay.defaultFallM + (hold.key === 'poor' ? 1.8 : 0), 1.5, s.heightM));
    const ropeOutM = Math.max(2.0, s.progressM + 2.5);
    fallFactor = rope.key === 'none' ? 0 : round2(clamp(estFallH / ropeOutM, 0.1, 2.0));
    if (rope.key !== 'none') {
      shockForceKn = round1(staticLoadKn * (1 + Math.sqrt(1 + (2 * fallFactor * rope.modulusKn) / Math.max(0.4, staticLoadKn))));
      ropeSnapsOnFall = shockForceKn > rope.strengthKn;
      anchorFailsOnFall = shockForceKn > anchorRatingKn;
    }
  } else if (s.mode === 'rappel') {
    stepLabel = 'Execute Rappel';
    ropeShortfall = rope.key === 'none' || s.ropeLengthM < s.heightM;
    handBrakeKg = round1(totalMassKg * dev.handRatio * (1 + (rSpd.speedMs - 1.2) * 0.18));
    fastRopeHeatC = round1(25 + dev.burnFactor * rSpd.heatMult * (totalMassKg / 85) * (s.heightM * 2.8) * (s.glovesWorn ? 0.55 : 1.55));
    const handLoadRatio = handBrakeKg / Math.max(8, liftCapKg * 0.25);

    if (rope.key === 'none') {
      compatBlocked = true;
      compatReason = 'No rope rigged — cannot rappel without a rope.';
    } else if (s.ropeLengthM < s.heightM) {
      compatReason = `WARNING: Rope length (${s.ropeLengthM} m) is shorter than drop height (${s.heightM} m) — risk of rappelling off the ends!`;
    }

    const diffScore =
      3.4 +
      dev.slipPenalty +
      rSpd.diffAdd +
      cond.diffAdd * 0.75 +
      (handLoadRatio - 0.8) * 2.5 +
      armPenalty +
      windPenalty +
      fatiguePenalty;
    const margin = effSkill - diffScore;
    successPct = compatBlocked ? 0 : Math.round(clamp(72 + margin * 8.5 - (s.ropeLengthM < s.heightM ? 28 : 0), 6, 99));
    expectedStepSec = round1(clamp(s.heightM / Math.max(0.5, rSpd.speedMs) + 3.5, 4, 180));
    shockForceKn = round1(staticLoadKn * (1.25 + rSpd.speedMs * 0.18));
    ropeSnapsOnFall = shockForceKn > rope.strengthKn;
    anchorFailsOnFall = shockForceKn > anchorRatingKn;
  } else if (s.mode === 'fixed_haul') {
    if (rope.key === 'none') {
      compatBlocked = true;
      compatReason = 'Hauling / fixed-line ascent requires a rigged rope.';
    } else if (!haul.isAscent && s.ropeLengthM < s.heightM) {
      compatReason = `Note: Z-rig haul requires enough rope length for ${s.heightM} m lift.`;
    }
    const loadKg = haul.isAscent ? totalMassKg : s.haulLoadKg;
    requiredPullKg = round1((loadKg * clamp(sinA, 0.4, 1.0)) / (haul.ma * haul.efficiency));
    const pullRatio = requiredPullKg / Math.max(15, liftCapKg * 0.72);
    stepSpanM = round1(Math.min(10, Math.max(2, s.heightM - s.progressM || Math.min(10, s.heightM))));
    stepLabel = haul.isAscent ? `Jumar +${stepSpanM} m` : `Haul Load +${stepSpanM} m`;

    const diffScore =
      3.8 +
      (pullRatio - 0.75) * 5.2 +
      cond.diffAdd * 0.5 +
      armPenalty +
      fatiguePenalty;
    const margin = (s.strength * 0.55 + s.endurance * 0.25 + s.operatorSkill * 0.20) - diffScore;
    successPct = compatBlocked ? 0 : Math.round(clamp(70 + margin * 9.5, 4, 98));
    expectedStepSec = round1(stepSpanM * (haul.isAscent ? 2.4 : haul.ma * 1.4) * clamp(0.8 + pullRatio * 0.4, 0.7, 2.8));
    shockForceKn = round1((loadKg * G / 1000) * 1.35);
    ropeSnapsOnFall = rope.key !== 'none' && shockForceKn > rope.strengthKn;
    anchorFailsOnFall = shockForceKn > anchorRatingKn;
  } else {
    // direct_fall mode
    stepLabel = 'Roll Direct Fall';
    expectedStepSec = round2(Math.sqrt((2 * s.fallDistanceM) / G));
    successPct = 0;
  }

  // Fall preview calculation
  const previewDropM = s.mode === 'direct_fall'
    ? s.fallDistanceM
    : (s.mode === 'free_climb'
        ? (rope.key === 'none' || s.belayMethod === 'none_solo' ? Math.max(2, s.progressM + 3) : (ropeSnapsOnFall || anchorFailsOnFall ? Math.max(3, s.progressM + 3) : 0))
        : (ropeShortfall ? Math.max(2, s.heightM - s.ropeLengthM) : s.heightM * 0.5));
  const fallPreview = evaluateFallImpact({
    dropHeightM: Math.max(0.5, previewDropM || s.fallDistanceM),
    bodyMassKg: s.bodyMassKg,
    carriedKg: s.carriedKg,
    agility: s.agility,
    strength: s.strength,
    landingSurface: s.landingSurface,
    breakfallAttempt: s.breakfallAttempt,
    breakfallSucceeded: false
  });
  const ropeBurnRisk = s.mode === 'rappel' && fastRopeHeatC >= 115;

  let verdictBadge = 'Favorable Odds';
  if (s.mode === 'direct_fall') {
    verdictBadge = `Impact ${fallPreview.vImpactMs} m/s • ${fallPreview.woundSpec.incapPct}% Incap`;
  } else if (compatBlocked) {
    verdictBadge = 'Blocked (Gear / Rope)';
  } else if (ropeSnapsOnFall || anchorFailsOnFall) {
    verdictBadge = 'Rigging Failure Risk!';
  } else if (s.progressM >= s.heightM) {
    verdictBadge = 'Route Complete';
  } else if (successPct >= 80) {
    verdictBadge = 'Solid Margin';
  } else if (successPct >= 55) {
    verdictBadge = 'Contested / Tricky';
  } else if (successPct >= 30) {
    verdictBadge = 'High Slip Risk';
  } else {
    verdictBadge = 'Severe Fall Hazard';
  }

  return {
    state: s,
    surf,
    cond,
    hold,
    foot,
    rope,
    belay,
    dev,
    rSpd,
    haul,
    anchor,
    anchorRatingKn,
    totalMassKg,
    staticLoadKn,
    activeWeightKn,
    liftCapKg,
    loadToStrRatio: round2(loadToStrRatio),
    effMu,
    successPct,
    stepLabel,
    stepSpanM,
    expectedStepSec,
    compatBlocked,
    compatReason,
    handBrakeKg,
    requiredPullKg,
    ropeShortfall,
    fastRopeHeatC,
    ropeBurnRisk,
    shockForceKn,
    fallFactor,
    ropeSnapsOnFall,
    anchorFailsOnFall,
    fallPreview,
    verdictBadge
  };
}

/**
 * Resolve one climbing pitch/rappel/haul or direct fall d100 roll.
 */
export function applyClimbingRoll(rawState, explicitRoll = null) {
  const ev = evaluateClimbingScenario(rawState);
  const s = Object.assign({}, ev.state);
  const roll = Number.isFinite(explicitRoll) && explicitRoll >= 1 && explicitRoll <= 100
    ? Math.round(explicitRoll)
    : (Math.floor(Math.random() * 100) + 1);

  s.d100Roll = roll;
  s.attempts += 1;

  // Standalone Direct Fall simulation
  if (s.mode === 'direct_fall') {
    const breakfallRes = evaluateFallImpact({
      dropHeightM: s.fallDistanceM,
      bodyMassKg: s.bodyMassKg,
      carriedKg: s.carriedKg,
      agility: s.agility,
      strength: s.strength,
      landingSurface: s.landingSurface,
      breakfallAttempt: s.breakfallAttempt,
      d100Roll: roll
    });
    const text = s.breakfallAttempt
      ? `Direct Fall (${s.fallDistanceM.toFixed(1)} m → ${ev.fallPreview.landingSurface.label}): Breakfall d100=${roll} (${breakfallRes.breakfallSucceeded ? 'MITIGATED <= ' + breakfallRes.breakfallChancePct + '%' : 'HARD IMPACT > ' + breakfallRes.breakfallChancePct + '%'}) → ${breakfallRes.vImpactMs} m/s (${breakfallRes.kineticEnergyJ} J), ${breakfallRes.woundSpec.incapPct}% Incap.`
      : `Direct Fall (${s.fallDistanceM.toFixed(1)} m → ${ev.fallPreview.landingSurface.label}): Uncontrolled Impact → ${breakfallRes.vImpactMs} m/s (${breakfallRes.kineticEnergyJ} J), ${breakfallRes.woundSpec.incapPct}% Incap.`;

    s.elapsedSec = round1(s.elapsedSec + ev.expectedStepSec);
    s.lastRollOutcome = {
      roll,
      kind: 'fall_impact',
      text,
      pendingWoundSpec: breakfallRes.woundSpec,
      exertionCostPct: 0
    };
    return { nextState: normalizeClimbingState(s), eval: ev };
  }

  if (ev.compatBlocked) {
    s.lastRollOutcome = {
      roll,
      kind: 'blocked',
      text: ev.compatReason,
      pendingWoundSpec: null,
      exertionCostPct: 0
    };
    return { nextState: normalizeClimbingState(s), eval: ev };
  }

  const decThresh = Math.max(5, Math.round(ev.successPct * 0.30));
  const slipThresh = Math.min(97, Math.round(ev.successPct + (100 - ev.successPct) * 0.45));

  const pumpAdd = s.mode === 'free_climb'
    ? round1(clamp((ev.hold.pumpMult * (ev.loadToStrRatio * 14 + (s.angleDeg > 90 ? 12 : 4))) / (0.7 + s.endurance * 0.06), 4, 34))
    : (s.mode === 'fixed_haul' ? 12 : 5);
  s.pumpAccumPct = clamp(round1(s.pumpAccumPct + pumpAdd), 0, 100);

  if (roll <= ev.successPct) {
    const clean = roll <= decThresh;
    const stepTime = round1(ev.expectedStepSec * (clean ? 0.80 : 1.0));
    s.elapsedSec = round1(s.elapsedSec + stepTime);
    if (s.mode === 'rappel') {
      if (ev.ropeShortfall) {
        const dropH = Math.max(1.5, s.heightM - s.ropeLengthM);
        const fRes = evaluateFallImpact({
          dropHeightM: dropH,
          bodyMassKg: s.bodyMassKg,
          carriedKg: s.carriedKg,
          agility: s.agility,
          strength: s.strength,
          landingSurface: s.landingSurface,
          breakfallAttempt: s.breakfallAttempt,
          breakfallSucceeded: clean
        });
        s.progressM = s.heightM;
        s.lastRollOutcome = {
          roll,
          kind: 'rope_short_drop',
          text: `d100=${roll} → Rappelled cleanly down ${s.ropeLengthM} m rope, then dropped remaining ${dropH.toFixed(1)} m off the end! Impact ${fRes.vImpactMs} m/s (${fRes.woundSpec.incapPct}% Incap).`,
          pendingWoundSpec: fRes.woundSpec,
          exertionCostPct: pumpAdd
        };
      } else {
        s.progressM = s.heightM;
        const burnSpec = ev.ropeBurnRisk ? buildRopeBurnWoundSpec(ev.fastRopeHeatC) : null;
        s.lastRollOutcome = {
          roll,
          kind: 'rappel_complete',
          text: `d100=${roll} (<= ${ev.successPct}%) → Descent COMPLETE (${s.heightM} m in ${stepTime.toFixed(1)}s)${ev.ropeBurnRisk ? ` — Rope friction burn risk (~${Math.round(ev.fastRopeHeatC)}°C)!` : '.'}`,
          pendingWoundSpec: burnSpec,
          exertionCostPct: pumpAdd
        };
      }
    } else {
      const gainM = s.progressM + ev.stepSpanM * (clean ? 1.15 : 1.0);
      s.progressM = round1(Math.min(s.heightM, gainM));
      const done = s.progressM >= s.heightM;
      s.lastRollOutcome = {
        roll,
        kind: done ? 'route_complete' : 'progress',
        text: done
          ? `d100=${roll} (<= ${ev.successPct}%) → TOPPED OUT (${s.heightM} m total in ${s.elapsedSec.toFixed(1)}s)!`
          : `d100=${roll} (<= ${ev.successPct}%) → ${clean ? 'Crisp' : 'Steady'} advance to ${s.progressM.toFixed(1)} / ${s.heightM} m (${stepTime.toFixed(1)}s, Pump ${s.pumpAccumPct}%).`,
        pendingWoundSpec: null,
        exertionCostPct: pumpAdd
      };
    }
    return { nextState: normalizeClimbingState(s), eval: ev };
  }

  // Minor Slip / Stall (caught on holds or brake hand before full fall)
  if (roll <= slipThresh && !(s.mode === 'free_climb' && s.angleDeg > 95)) {
    const delaySec = round1(ev.expectedStepSec * 0.65);
    s.elapsedSec = round1(s.elapsedSec + delaySec);
    s.pumpAccumPct = clamp(round1(s.pumpAccumPct + 14), 0, 100);
    s.lastRollOutcome = {
      roll,
      kind: 'slip_recover',
      text: `d100=${roll} (Slip Band <= ${slipThresh}%) → Foot/grip slip recovered with +${delaySec.toFixed(1)}s stall & extra pump (${s.pumpAccumPct}%).`,
      pendingWoundSpec: null,
      exertionCostPct: pumpAdd + 10
    };
    return { nextState: normalizeClimbingState(s), eval: ev };
  }

  // Full Fall / Anchor Failure
  s.elapsedSec = round1(s.elapsedSec + 2.5);
  const currentPosM = Math.max(1.5, s.progressM > 0 ? s.progressM : (s.mode === 'rappel' ? s.heightM * 0.55 : 4.5));
  const belayed = (s.mode === 'free_climb' && ev.rope.key !== 'none' && s.belayMethod !== 'none_solo') || s.mode === 'rappel';

  if (belayed && !ev.ropeSnapsOnFall && !ev.anchorFailsOnFall) {
    const arrestFallM = s.mode === 'free_climb'
      ? (s.belayMethod === 'top_rope' ? 1.5 : clamp(ev.belay.defaultFallM, 2.0, currentPosM))
      : 3.5;
    s.progressM = round1(Math.max(0, s.progressM - 1.5));
    const hardCatch = ev.shockForceKn >= 9.0 || !ev.rope.dynamic;
    const burnSpec = s.mode === 'rappel' && ev.ropeBurnRisk ? buildRopeBurnWoundSpec(ev.fastRopeHeatC + 25) : null;
    s.lastRollOutcome = {
      roll,
      kind: 'fall_arrested',
      text: `d100=${roll} (> ${slipThresh}%) → FALL ARRESTED! Dropped ~${arrestFallM.toFixed(1)} m on ${ev.rope.label} (${ev.shockForceKn} kN arrest vs ${ev.anchorRatingKn} kN anchor).${hardCatch ? ' Harsh static catch — possible harness/rib bruise.' : ' Dynamic catch held clean.'}`,
      pendingWoundSpec: burnSpec,
      exertionCostPct: pumpAdd + 15
    };
  } else {
    const failReason = !belayed
      ? 'Unbelayed Ground Fall'
      : ev.anchorFailsOnFall
        ? `Anchor Pulled Out (${ev.shockForceKn} kN > ${ev.anchorRatingKn} kN)!`
        : `Rope Snapped (${ev.shockForceKn} kN > ${ev.rope.strengthKn} kN)!`;
    const fRes = evaluateFallImpact({
      dropHeightM: currentPosM,
      bodyMassKg: s.bodyMassKg,
      carriedKg: s.carriedKg,
      agility: s.agility,
      strength: s.strength,
      landingSurface: s.landingSurface,
      breakfallAttempt: s.breakfallAttempt,
      breakfallSucceeded: false
    });
    s.progressM = 0;
    s.lastRollOutcome = {
      roll,
      kind: 'ground_fall',
      text: `d100=${roll} (> ${slipThresh}%) → ${failReason} Ground impact from ${currentPosM.toFixed(1)} m onto ${fRes.landingSurface.label} (${fRes.vImpactMs} m/s, ${fRes.kineticEnergyJ} J, ${fRes.woundSpec.incapPct}% Incap)!`,
      pendingWoundSpec: fRes.woundSpec,
      exertionCostPct: pumpAdd + 20
    };
  }

  return { nextState: normalizeClimbingState(s), eval: ev };
}
