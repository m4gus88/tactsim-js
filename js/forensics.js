/**
 * Standalone Crime-Scene Forensics, Ballistic Reconstruction, Bloodstain Angle & PMI Solver (zero DOM).
 */

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

export const FORENSIC_ACTIVITY_MODES = {
  ballistic_scene: { key: 'ballistic_scene', label: 'Ballistic & Shooting Reconstruction', mod: 0 },
  blood_spatter: { key: 'blood_spatter', label: 'Bloodstain Pattern & Cast-Off Vector', mod: 0.2 },
  body_tod: { key: 'body_tod', label: 'Body Exam & Time-of-Death (PMI / Algor / Rigor)', mod: 0.4 },
  melee_toolmark: { key: 'melee_toolmark', label: 'Blade, Blunt Trauma & Struggle Toolmarks', mod: 0 }
};

export const FORENSIC_KIT_PRESETS = {
  naked_eye: { key: 'naked_eye', label: 'No Kit (Visual Inspection & Pocket Light)', bonus: -1.4, timeMult: 1.0 },
  basic_field_kit: { key: 'basic_field_kit', label: 'Field CSI Pouch (Swabs, Protractor, Laser, Loupe)', bonus: 0.8, timeMult: 1.0 },
  forensic_scene_kit: { key: 'forensic_scene_kit', label: 'Full Scene Case (Luminol, GSR Test, Casting, Macro)', bonus: 2.1, timeMult: 0.85 },
  lab_trace_suite: { key: 'lab_trace_suite', label: 'Mobile Crime Lab & Ballistic Comparison Rig', bonus: 3.4, timeMult: 0.72 }
};

export const FORENSIC_LIGHT_PRESETS = {
  overhead_room: { key: 'overhead_room', label: 'Bright Flood / Scene Work Lights (0.0)', mod: 0.4 },
  uv_alternate_light: { key: 'uv_alternate_light', label: 'Alternate Light / Luminol UV (+1.0 Trace Pop)', mod: 1.0 },
  raking_flashlight: { key: 'raking_flashlight', label: 'Low-Angle Raking Beam (+0.6 Floor Brass/Prints)', mod: 0.6 },
  dim_twilight: { key: 'dim_twilight', label: 'Dim Interior / Flashlight Sweep (-1.2)', mod: -1.2 },
  dark_unaided: { key: 'dark_unaided', label: 'Darkness Unaided (-4.2)', mod: -4.2 }
};

export const FORENSIC_CONTAM_PRESETS = {
  untouched: { key: 'untouched', label: 'Untouched / Sealed Scene (100% Integrity)', pen: 0, integrityPct: 98 },
  first_responder_walked: { key: 'first_responder_walked', label: 'Walked Through by Medics / Guards (-1.4)', pen: 1.4, integrityPct: 68 },
  rain_fire_hose: { key: 'rain_fire_hose', label: 'Weather / Washdown / Fire Suppression (-2.9)', pen: 2.9, integrityPct: 36 },
  deliberately_staged: { key: 'deliberately_staged', label: 'Deliberately Cleaned / Staged Scene (Contested)', pen: 2.4, integrityPct: 45 }
};

export const FORENSIC_WOUND_PRESETS = {
  rifle_hv_cavitation: { key: 'rifle_hv_cavitation', label: 'High-Velocity Rifle (Wide Temporary Cavity / Bone Avulsion)', velClass: 'High-Velocity (> 700 m/s)' },
  small_caliber_fmj: { key: 'small_caliber_fmj', label: 'Handgun / Subsonic FMJ (Clean Crush Channel / Small Exit)', velClass: 'Low/Med Velocity (260–420 m/s)' },
  shotgun_wad_pellets: { key: 'shotgun_wad_pellets', label: 'Shotgun Buckshot / Birdshot (Wad Petal & Pattern Spread)', velClass: 'Multi-Pellet Cone' },
  edged_blade: { key: 'edged_blade', label: 'Knife / Machete Cut or Stab (V-Edge Kerf, Cartilage Nick)', velClass: 'Edged Steel Toolmark' },
  heavy_blunt: { key: 'heavy_blunt', label: 'Blunt Club / Crowbar / Impact (Depressed Fracture & Cast-Off)', velClass: 'Med-Velocity Crush' },
  blast_frag: { key: 'blast_frag', label: 'Explosive / Grenade Fragmentation (Peppering, Soot & Rupture)', velClass: 'Supersonic Blast + Frags' }
};

export const FORENSIC_GSR_PRESETS = {
  none: { key: 'none', label: 'No Firearms Discharge / No GSR Sampled', rangeEst: 'N/A (Non-ballistic or no GSR)' },
  contact_soot_star: { key: 'contact_soot_star', label: 'Stellate Muzzle Tear, Carboxyhemoglobin & Heavy Soot', rangeEst: 'Tight Contact Shot (0–2 cm)' },
  close_tattoo_lt60cm: { key: 'close_tattoo_lt60cm', label: 'Dense Unburned Powder Tattooing + Vapor Halo', rangeEst: 'Close Range (5–55 cm)' },
  intermediate_60_120cm: { key: 'intermediate_60_120cm', label: 'Sparse Pepper Stippling, Zero Soot Ring', rangeEst: 'Intermediate Range (0.6–1.4 m)' },
  distant_gt120cm: { key: 'distant_gt120cm', label: 'Clean Bullet Wipe Rim Only (Zero Powder Stipple)', rangeEst: 'Distant Shot (> 1.5 m)' }
};

export const FORENSIC_BRASS_PRESETS = {
  none_absent: { key: 'none_absent', label: 'No Brass Expected / Revolver / Manual Action', cue: 'No auto-ejected casings left on floor' },
  tight_extractor: { key: 'tight_extractor', label: 'Tight 1–2 m Right-Rear Cluster + Extractor Fluting Marks', cue: 'Stationary shooter firing semi-auto / bolt' },
  scattered_auto: { key: 'scattered_auto', label: 'Wide Moving Brass Arc Across Room (4–6 m)', cue: 'Mobile gunfight or sustained full-auto burst' },
  policed_missing: { key: 'policed_missing', label: 'Rifled Bullet Holes Present, Casings Deliberately Policed', cue: 'Professionally cleaned brass or revolver/catcher used' }
};

export const FORENSIC_SPATTER_PRESETS = {
  none: { key: 'none', label: 'Minimal / Contained Blood Only', specDesc: 'Passive bleed < 0.2 mL/s' },
  passive_drip: { key: 'passive_drip', label: 'Circular Vertical Drops + Satellite Scallops', specDesc: 'Slow stationary drip / low velocity' },
  arterial_spurt: { key: 'arterial_spurt', label: 'Pulsing Wave Arcs & Large High-Wall Runs', specDesc: 'Major arterial breach under systolic pressure' },
  medium_blunt_swing: { key: 'medium_blunt_swing', label: '1–3 mm Droplets + Linear Overhead Cast-Off Line', specDesc: '2+ repeated blunt/edged blows (1–3 m/s droplets)' },
  high_vel_gunshot: { key: 'high_vel_gunshot', label: '< 1 mm Fine Vapor Mist Cone (Forward + Drawback Spatter)', specDesc: 'Supersonic gunshot misting (> 30 m/s)' }
};

export const FORENSIC_CLOTHING_PRESETS = {
  nude: { key: 'nude', label: 'Unclothed / Wet (Fast Cooling 0.85×)', cf: 0.85 },
  light_shirt: { key: 'light_shirt', label: 'Light Shirt & Trousers (Standard 1.05×)', cf: 1.05 },
  heavy_jacket: { key: 'heavy_jacket', label: 'Heavy Winter Coat / Body Armor (Slow Cooling 1.45×)', cf: 1.45 }
};

export const FORENSIC_SCENARIO_PRESETS = {
  apartment_gunfight: {
    key: 'apartment_gunfight',
    label: 'Apartment Shooting (9mm + Close-Range Execute + 4 Casings)',
    sceneName: 'Third-Floor Apartment Hallway',
    notes: 'High-contrast bullet mist on drywall, powder stippling around entry, and clustered 9mm brass.',
    mode: 'ballistic_scene',
    woundClass: 'small_caliber_fmj',
    gsrStipple: 'close_tattoo_lt60cm',
    brassPattern: 'tight_extractor',
    spatterType: 'high_vel_gunshot',
    impactAngleDeg: 32,
    bulletCaliberMm: 9.0,
    actualHoursDead: 3.5,
    envTempC: 21,
    envWindMs: 0.3,
    bodyClothing: 'light_shirt',
    sceneContam: 'untouched',
    culpritDeceptionSkill: 4
  },
  rifle_ambush: {
    key: 'rifle_ambush',
    label: 'Warehouse Rifle Ambush (5.56mm Window Shot, Policed Brass)',
    sceneName: 'Industrial Loading Bay',
    notes: 'High-velocity cavitation mist cone on steel column; distant shot with clean bullet wipe and missing casings.',
    mode: 'ballistic_scene',
    woundClass: 'rifle_hv_cavitation',
    gsrStipple: 'distant_gt120cm',
    brassPattern: 'policed_missing',
    spatterType: 'high_vel_gunshot',
    impactAngleDeg: 18,
    bulletCaliberMm: 5.56,
    actualHoursDead: 6.0,
    envTempC: 16,
    envWindMs: 1.5,
    bodyClothing: 'heavy_jacket',
    sceneContam: 'deliberately_staged',
    culpritDeceptionSkill: 7
  },
  blunt_struggle: {
    key: 'blunt_struggle',
    label: 'Garage Blunt Assault (Cast-Off Ceiling Arcs & Walked-Through)',
    sceneName: 'Auto Workshop Floor',
    notes: 'Medium-velocity 2 mm spatter droplets and 3 distinct ceiling cast-off arcs from overhead blows.',
    mode: 'blood_spatter',
    woundClass: 'heavy_blunt',
    gsrStipple: 'none',
    brassPattern: 'none_absent',
    spatterType: 'medium_blunt_swing',
    impactAngleDeg: 48,
    bulletCaliberMm: 0,
    actualHoursDead: 9.0,
    envTempC: 14,
    envWindMs: 0.4,
    bodyClothing: 'light_shirt',
    sceneContam: 'first_responder_walked',
    culpritDeceptionSkill: 4
  },
  cold_body_dump: {
    key: 'cold_body_dump',
    label: 'Cold Alley Body Discovery (Winter Coat, Algor/Rigor PMI)',
    sceneName: 'Frozen Service Courtyard',
    notes: 'Insulated heavy jacket slows post-mortem cooling despite near-freezing outside air.',
    mode: 'body_tod',
    woundClass: 'edged_blade',
    gsrStipple: 'none',
    brassPattern: 'none_absent',
    spatterType: 'arterial_spurt',
    impactAngleDeg: 62,
    bulletCaliberMm: 0,
    actualHoursDead: 11.5,
    envTempC: 2,
    envWindMs: 3.5,
    bodyClothing: 'heavy_jacket',
    sceneContam: 'untouched',
    culpritDeceptionSkill: 5
  }
};

export function createDefaultForensicsState() {
  const p = FORENSIC_SCENARIO_PRESETS.apartment_gunfight;
  return {
    preset: p.key,
    sceneName: p.sceneName,
    notes: p.notes,
    mode: p.mode,
    woundClass: p.woundClass,
    gsrStipple: p.gsrStipple,
    brassPattern: p.brassPattern,
    spatterType: p.spatterType,
    impactAngleDeg: p.impactAngleDeg,
    bulletCaliberMm: p.bulletCaliberMm,
    actualHoursDead: p.actualHoursDead,
    envTempC: p.envTempC,
    envWindMs: p.envWindMs,
    bodyClothing: p.bodyClothing,
    sceneContam: p.sceneContam,
    culpritDeceptionSkill: p.culpritDeceptionSkill,
    investigatorSkill: 7,
    kitTier: 'forensic_scene_kit',
    lightCondition: 'raking_flashlight',
    availableMinutes: 35,
    phasesCompleted: 0,
    lastRollOutcome: null
  };
}

export function normalizeForensicsState(raw) {
  const def = createDefaultForensicsState();
  if (!raw || typeof raw !== 'object') return def;
  const num = (v, fb, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  return {
    preset: (raw.preset === 'custom' || FORENSIC_SCENARIO_PRESETS[raw.preset]) ? raw.preset : def.preset,
    sceneName: String(raw.sceneName || def.sceneName).slice(0, 120),
    notes: String(raw.notes || ''),
    mode: FORENSIC_ACTIVITY_MODES[raw.mode] ? raw.mode : def.mode,
    woundClass: FORENSIC_WOUND_PRESETS[raw.woundClass] ? raw.woundClass : def.woundClass,
    gsrStipple: FORENSIC_GSR_PRESETS[raw.gsrStipple] ? raw.gsrStipple : def.gsrStipple,
    brassPattern: FORENSIC_BRASS_PRESETS[raw.brassPattern] ? raw.brassPattern : def.brassPattern,
    spatterType: FORENSIC_SPATTER_PRESETS[raw.spatterType] ? raw.spatterType : def.spatterType,
    impactAngleDeg: num(raw.impactAngleDeg, def.impactAngleDeg, 5, 90),
    bulletCaliberMm: num(raw.bulletCaliberMm, def.bulletCaliberMm, 0, 45),
    actualHoursDead: num(raw.actualHoursDead, def.actualHoursDead, 0.1, 168),
    envTempC: num(raw.envTempC, def.envTempC, -30, 50),
    envWindMs: num(raw.envWindMs, def.envWindMs, 0, 35),
    bodyClothing: FORENSIC_CLOTHING_PRESETS[raw.bodyClothing] ? raw.bodyClothing : def.bodyClothing,
    sceneContam: FORENSIC_CONTAM_PRESETS[raw.sceneContam] ? raw.sceneContam : def.sceneContam,
    culpritDeceptionSkill: num(raw.culpritDeceptionSkill, def.culpritDeceptionSkill, 1, 10),
    investigatorSkill: num(raw.investigatorSkill, def.investigatorSkill, 1, 10),
    kitTier: FORENSIC_KIT_PRESETS[raw.kitTier] ? raw.kitTier : def.kitTier,
    lightCondition: FORENSIC_LIGHT_PRESETS[raw.lightCondition] ? raw.lightCondition : def.lightCondition,
    availableMinutes: num(raw.availableMinutes, def.availableMinutes, 2, 480),
    phasesCompleted: Math.max(0, Math.round(Number(raw.phasesCompleted) || 0)),
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

/**
 * Evaluate Algor Mortis core cooling (simplified Henssge model), Rigor Mortis, and Livor Mortis for PMI estimation.
 */
export function evaluatePmiBiology({ hoursDead, envTempC, envWindMs = 0, bodyClothing = 'light_shirt' }) {
  const cfSpec = FORENSIC_CLOTHING_PRESETS[bodyClothing] || FORENSIC_CLOTHING_PRESETS.light_shirt;
  const effCf = cfSpec.cf / (1 + Math.min(0.32, envWindMs * 0.04));
  const coolingHalfHr = 7.2 * effCf;
  const tempDiff = 37.2 - envTempC;
  // Plateau lag ~1.2h before linear/exponential cooling dominates
  const adjH = Math.max(0, hoursDead - 0.6);
  const estCoreTempC = round1(envTempC + tempDiff * Math.exp(-adjH / Math.max(2.5, coolingHalfHr)));

  let rigorStage = 'Flaccid (Primary Muscle Relaxation • < 2 h)';
  if (hoursDead >= 40) rigorStage = 'Passed / Flaccid Again (Secondary Relaxation • > 38 h)';
  else if (hoursDead >= 26) rigorStage = 'Breaking Down in Small Joints (24–38 h)';
  else if (hoursDead >= 6.5) rigorStage = 'Full Generalized Rigor (6.5–24 h)';
  else if (hoursDead >= 2.0) rigorStage = 'Developing in Jaw & Fingers (2–6.5 h)';

  let livorStage = 'None / Faint Pooling (< 1 h)';
  if (hoursDead >= 10) livorStage = 'Fixed Non-Blanching Hypostasis (> 10 h)';
  else if (hoursDead >= 2.5) livorStage = 'Present, Blanches on Thumb Pressure (2.5–10 h)';
  else if (hoursDead >= 0.8) livorStage = 'Early Blanching Patches (1–2.5 h)';

  return { estCoreTempC, rigorStage, livorStage, effCf: round1(effCf) };
}

export function evaluateForensicsScenario(rawState) {
  const st = normalizeForensicsState(rawState);
  const modeSpec = FORENSIC_ACTIVITY_MODES[st.mode];
  const kitSpec = FORENSIC_KIT_PRESETS[st.kitTier];
  const lightSpec = FORENSIC_LIGHT_PRESETS[st.lightCondition];
  const contamSpec = FORENSIC_CONTAM_PRESETS[st.sceneContam];
  const woundSpec = FORENSIC_WOUND_PRESETS[st.woundClass];
  const gsrSpec = FORENSIC_GSR_PRESETS[st.gsrStipple];
  const brassSpec = FORENSIC_BRASS_PRESETS[st.brassPattern];
  const spatterSpec = FORENSIC_SPATTER_PRESETS[st.spatterType];

  // Bloodstain ellipse aspect sin(theta) = Width / Length
  const thetaRad = (clamp(st.impactAngleDeg, 5, 90) * Math.PI) / 180;
  const spatterWlRatio = Math.round(Math.sin(thetaRad) * 100) / 100;
  const trajectoryHint = st.impactAngleDeg >= 70
    ? `Near-perpendicular (${st.impactAngleDeg}° • W/L ${spatterWlRatio}): source directly opposite surface`
    : st.impactAngleDeg <= 25
      ? `Shallow grazing streak (${st.impactAngleDeg}° • W/L ${spatterWlRatio}): low origin / tangential pass`
      : `Oblique vector (${st.impactAngleDeg}° • W/L ${spatterWlRatio}): converges cleanly along tail axis`;

  const pmi = evaluatePmiBiology({
    hoursDead: st.actualHoursDead,
    envTempC: st.envTempC,
    envWindMs: st.envWindMs,
    bodyClothing: st.bodyClothing
  });

  // Caliber / Energy signature summary
  let ballisticSignature = `${woundSpec.velClass}`;
  if (st.bulletCaliberMm > 0 && ['rifle_hv_cavitation', 'small_caliber_fmj', 'shotgun_wad_pellets'].includes(st.woundClass)) {
    ballisticSignature = `~${st.bulletCaliberMm.toFixed(2)} mm Class • ${woundSpec.velClass}`;
  }

  // Investigator time & skill math
  const timeNeededMin = Math.round(32 * kitSpec.timeMult * (st.sceneContam === 'deliberately_staged' ? 1.35 : 1.0));
  const timeMod = st.availableMinutes < timeNeededMin
    ? -clamp(((timeNeededMin - st.availableMinutes) / timeNeededMin) * 2.8, 0.2, 2.8)
    : clamp((st.availableMinutes - timeNeededMin) / 60, 0, 1.0);

  const stagingPen = st.sceneContam === 'deliberately_staged'
    ? contamSpec.pen + (st.culpritDeceptionSkill - 4) * 0.45
    : contamSpec.pen;

  const effSkill = clamp(
    st.investigatorSkill + modeSpec.mod + kitSpec.bonus + lightSpec.mod + timeMod - stagingPen,
    0.5,
    13.5
  );

  const findEvidencePct = Math.round(clamp(28 + effSkill * 6.8 + (contamSpec.integrityPct - 70) * 0.22, 4, 98));
  const reconstructPct = Math.round(clamp(findEvidencePct * (0.58 + (kitSpec.bonus + 2) * 0.065), 2, Math.max(2, findEvidencePct - 4)));

  // PMI uncertainty shrinks cleanly with investigator skill & kit
  const pmiUncFrac = clamp(0.45 - (st.investigatorSkill + kitSpec.bonus) * 0.032, 0.08, 0.55);
  const pmiMin = round1(Math.max(0.1, st.actualHoursDead * (1 - pmiUncFrac)));
  const pmiMax = round1(st.actualHoursDead * (1 + pmiUncFrac));
  const pmiWindowText = `${pmiMin.toFixed(1)}–${pmiMax.toFixed(1)} hrs PMI (Core ~${pmi.estCoreTempC.toFixed(1)} °C)`;

  let verdictLabel = 'Solid Forensics';
  if (findEvidencePct < 30) verdictLabel = 'Compromised Scene';
  else if (findEvidencePct < 55) verdictLabel = 'Fragmentary Evidence';
  else if (reconstructPct >= 75) verdictLabel = 'Airtight Reconstruction';

  return {
    state: st,
    effSkill: round1(effSkill),
    sceneIntegrityPct: contamSpec.integrityPct,
    findEvidencePct,
    reconstructPct,
    spatterWlRatio,
    trajectoryHint,
    ballisticSignature,
    gsrSummary: gsrSpec.rangeEst,
    brassCue: brassSpec.cue,
    spatterDesc: spatterSpec.specDesc,
    pmi,
    pmiWindowText,
    timeNeededMin,
    verdictLabel
  };
}

export function applyForensicsRoll(prevState, rollInput = null) {
  const st = normalizeForensicsState(prevState);
  const ev = evaluateForensicsScenario(st);
  const roll = Number.isFinite(Number(rollInput)) && Number(rollInput) >= 1 && Number(rollInput) <= 100
    ? Math.round(Number(rollInput))
    : Math.floor(Math.random() * 100) + 1;

  const found = roll <= ev.findEvidencePct;
  const fullChain = roll <= ev.reconstructPct;
  const next = Object.assign({}, st);
  let tier = 'Inconclusive';
  let summary = '';

  if (fullChain) {
    tier = 'Full Chain Reconstruction';
    next.phasesCompleted += 1;
    summary = `Rolled ${roll} <= ${ev.reconstructPct}%: Full scene solved! Confirmed ${ev.ballisticSignature}, ${ev.gsrSummary}, ${ev.trajectoryHint}, PMI ${ev.pmiWindowText}.`;
  } else if (found) {
    tier = 'Key Trace Recovered';
    next.phasesCompleted += 1;
    summary = `Rolled ${roll} <= ${ev.findEvidencePct}%: Recovered physical clues (${ev.brassCue}; ${ev.spatterDesc}), broad PMI ${ev.pmiWindowText}. Lab work or more time needed for shooter triangle.`;
  } else {
    tier = 'Contaminated / Missed Trace';
    summary = `Rolled ${roll} > ${ev.findEvidencePct}%: No conclusive physical lead extracted in ${st.availableMinutes} min (need ~${ev.timeNeededMin} min or better lighting/kit).`;
  }

  next.lastRollOutcome = {
    roll,
    findEvidencePct: ev.findEvidencePct,
    reconstructPct: ev.reconstructPct,
    found,
    fullChain,
    tier,
    summary
  };
  return normalizeForensicsState(next);
}
