/**
 * Standalone EOD, Booby-Trap Disarming & Explosive Rigging Solver (zero DOM).
 * Models fuzing/trigger compatibility (pull tripwires, cut-wire tension-release traps,
 * pressure/anti-lift plates, trembler switches, RF RCIEDs, timers), wire tension &
 * fine-motor hand tremor (HR/hypothermia/PPE gloves), cumulative diagnostic sweeps,
 * safe Blow-in-Place (BIP) radii, and Kinney-Graham + Gurney misfire trauma via explosives.js.
 */

import {
  computeBlastOverpressureKpa,
  computeDetonationBlastRadii,
  computeGurneyVelocityMs
} from './explosives.js';

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

export const EOD_ACTIVITY_MODES = {
  disarm: { key: 'disarm', label: 'Disarm / Render Safe Procedure (RSP)' },
  search: { key: 'search', label: 'Search & Threat Detection Sweep' },
  rigging: { key: 'rigging', label: 'Explosive Rigging & Trap Emplacement' },
  bip: { key: 'bip', label: 'Blow-in-Place (BIP) / Counter-Charge' }
};

export const EOD_TRIGGER_PRESETS = {
  pull_tripwire: { key: 'pull_tripwire', label: 'Pull Tripwire (Pin / Striker Release)', cuttableDirect: true, tremblerRisk: 0.25, diffMod: 0.4 },
  tension_release: { key: 'tension_release', label: 'Tension-Release (Cut-Wire Trap!)', cuttableDirect: false, tremblerRisk: 0.45, diffMod: 2.2 },
  pressure_plate: { key: 'pressure_plate', label: 'Pressure Plate / Crush-Wire Switch', cuttableDirect: true, tremblerRisk: 0.35, diffMod: 0.9 },
  pressure_release: { key: 'pressure_release', label: 'Pressure-Release (Anti-Lift / Mouse-Trap)', cuttableDirect: false, tremblerRisk: 0.70, diffMod: 2.5 },
  mercury_tilt: { key: 'mercury_tilt', label: 'Trembler / Anti-Tilt (Mercury / Ball Switch)', cuttableDirect: false, tremblerRisk: 1.0, diffMod: 2.8 },
  rcied_rf: { key: 'rcied_rf', label: 'Command RF / Cellular RCIED Trigger', cuttableDirect: true, tremblerRisk: 0.15, rfSensitive: true, diffMod: 1.8 },
  timer_chemical: { key: 'timer_chemical', label: 'Clockwork / Chemical Acid Pencil Delay', cuttableDirect: true, tremblerRisk: 0.30, diffMod: 1.5 },
  command_demolition: { key: 'command_demolition', label: 'Command Wire / Shock-Tube Demo Charge', cuttableDirect: true, tremblerRisk: 0.05, diffMod: -0.4 }
};

export const EOD_METHOD_PRESETS = {
  visual_probe: { key: 'visual_probe', label: 'Visual Mirror & Non-Metallic Prodder (Probe)', toolDiff: -0.2, standoffOverrideM: null, isProbe: true, diagGain: 45 },
  pin_bypass: { key: 'pin_bypass', label: 'Insert Safety Pin / Mechanical Block Wedge', toolDiff: 0.4, standoffOverrideM: null, pinsTension: true, diagGain: 30 },
  wire_cutters: { key: 'wire_cutters', label: 'Wire Cutters / Pliers (Direct Cut)', toolDiff: -0.4, standoffOverrideM: null, cutsDirect: true, diagGain: 20 },
  remote_hook_line: { key: 'remote_hook_line', label: 'J-Hook & 25 m Remote Pull Line', toolDiff: -0.8, standoffOverrideM: 25, diagGain: 25 },
  multimeter_shunt: { key: 'multimeter_shunt', label: 'Multimeter Trace & Shunt Jumper Bypass', toolDiff: 0.2, standoffOverrideM: null, electricBypass: true, diagGain: 48 },
  ecm_jammer: { key: 'ecm_jammer', label: 'Active ECM RF Jammer Bubble + Render Safe', toolDiff: -1.1, standoffOverrideM: null, blocksRf: true, diagGain: 35 },
  water_disruptor: { key: 'water_disruptor', label: 'Standoff Water-Jet Disruptor (18 m Shot)', toolDiff: -1.6, standoffOverrideM: 18, disruptor: true, diagGain: 60 },
  crimp_prime: { key: 'crimp_prime', label: 'Crimp Detonator, Prime & Circuit Test', toolDiff: 0.0, standoffOverrideM: null, riggingOnly: true, diagGain: 50 }
};

export const EOD_WIRING_PRESETS = {
  clean_single: { key: 'clean_single', label: 'Simple Mechanical / Single Firing Line', diffAdd: -0.3 },
  dual_color: { key: 'dual_color', label: 'Standard Color-Coded 2–4 Lead Circuit', diffAdd: 0.6 },
  monocolor_ratsnest: { key: 'monocolor_ratsnest', label: 'Monocolor Rats-Nest / Concealed Splices', diffAdd: 2.3 }
};

export const EOD_PPE_PRESETS = {
  none: { key: 'none', label: 'No Armor / Bare Hands (Full Dexterity)', blastAtten: 1.0, fragMult: 1.0, handAmputRiskMult: 1.0, dexPen: 0.0, weightKg: 0 },
  tactical_armor: { key: 'tactical_armor', label: 'Plate Carrier + Helmet + Tactical Gloves', blastAtten: 0.78, fragMult: 0.42, handAmputRiskMult: 0.85, dexPen: 0.45, weightKg: 11 },
  bomb_suit_shield: { key: 'bomb_suit_shield', label: 'Heavy EOD Bomb Suit & Armored Visor (~35 kg)', blastAtten: 0.28, fragMult: 0.14, handAmputRiskMult: 0.35, dexPen: 1.8, weightKg: 35 }
};

export const EOD_SCENARIO_PRESETS = {
  door_frag_trap: {
    key: 'door_frag_trap',
    label: 'Door-Jamb Fragmentation Grenade Tripwire',
    mode: 'disarm',
    deviceName: 'M67 Grenade Door-Jamb Trap',
    triggerType: 'pull_tripwire',
    method: 'pin_bypass',
    wiring: 'clean_single',
    hasAntiHandling: false,
    fillerMassG: 180,
    caseMassG: 210,
    tntEquiv: 1.28,
    gurneyConstMs: 2700,
    wireTensionN: 14,
    triggerToleranceMm: 4.0,
    corrodedPinned: false,
    concealedCamo: 2,
    notes: 'Taut fishing line pinned behind door trim pulling an M67 spoon/ring.'
  },
  cut_wire_tension: {
    key: 'cut_wire_tension',
    label: 'Tension-Release (Cut-Wire Trap)',
    mode: 'disarm',
    deviceName: 'Spring-Loaded Cut-Wire Trap',
    triggerType: 'tension_release',
    method: 'pin_bypass',
    wiring: 'clean_single',
    hasAntiHandling: false,
    fillerMassG: 220,
    caseMassG: 180,
    tntEquiv: 1.34,
    gurneyConstMs: 2650,
    wireTensionN: 26,
    triggerToleranceMm: 2.0,
    corrodedPinned: false,
    concealedCamo: 4,
    notes: 'Wire holds spring striker open; cutting directly without pinning/clamping detonates immediately!'
  },
  artillery_ied: {
    key: 'artillery_ied',
    label: '155 mm Artillery Shell Road IED (Crush + Anti-Lift)',
    mode: 'disarm',
    deviceName: 'Buried 155 mm M107 Shell IED',
    triggerType: 'pressure_plate',
    method: 'multimeter_shunt',
    wiring: 'monocolor_ratsnest',
    hasAntiHandling: true,
    fillerMassG: 6860,
    caseMassG: 36000,
    tntEquiv: 1.20,
    gurneyConstMs: 2600,
    wireTensionN: 4,
    triggerToleranceMm: 1.5,
    corrodedPinned: true,
    concealedCamo: 5,
    notes: 'Heavy steel fragmentation shell with concealed secondary micro-switch underneath; diagnose carefully or BIP from cover.'
  },
  claymore_ambush: {
    key: 'claymore_ambush',
    label: 'M18A1 Claymore Pull-Tripwire Ambush',
    mode: 'disarm',
    deviceName: 'M18A1 Directional Fragmentation Mine',
    triggerType: 'pull_tripwire',
    method: 'pin_bypass',
    wiring: 'dual_color',
    hasAntiHandling: false,
    fillerMassG: 680,
    caseMassG: 750,
    tntEquiv: 1.34,
    gurneyConstMs: 2800,
    wireTensionN: 10,
    triggerToleranceMm: 3.5,
    corrodedPinned: false,
    concealedCamo: 5,
    notes: 'Directional face packed with ~700 steel spheres; do not stand in front of the convex face while working!'
  },
  rcied_vehicle: {
    key: 'rcied_vehicle',
    label: 'Under-Vehicle Magnetic RCIED + Tilt Trembler',
    mode: 'disarm',
    deviceName: 'Under-Chassis Magnetic Semtex RCIED',
    triggerType: 'rcied_rf',
    method: 'ecm_jammer',
    wiring: 'monocolor_ratsnest',
    hasAntiHandling: true,
    fillerMassG: 1200,
    caseMassG: 450,
    tntEquiv: 1.35,
    gurneyConstMs: 2800,
    wireTensionN: 0,
    triggerToleranceMm: 1.2,
    corrodedPinned: false,
    concealedCamo: 6,
    notes: 'Dual-tone RF receiver backed up by a mercury anti-tilt trembler; run ECM jammer and shunt leads without jarring chassis.'
  },
  s_mine_uxo: {
    key: 's_mine_uxo',
    label: 'Buried Bounding AP Mine (Corroded Prongs)',
    mode: 'disarm',
    deviceName: 'Corroded S-Mine / Bounding Fragmentation UXO',
    triggerType: 'pressure_plate',
    method: 'visual_probe',
    wiring: 'clean_single',
    hasAntiHandling: true,
    fillerMassG: 360,
    caseMassG: 2800,
    tntEquiv: 1.0,
    gurneyConstMs: 2300,
    wireTensionN: 0,
    triggerToleranceMm: 1.8,
    corrodedPinned: true,
    concealedCamo: 7,
    notes: 'Severely rusted fuze well makes hands-on safing perilous; consider probe ID followed by remote pull or Blow-in-Place.'
  },
  rig_c4_breach: {
    key: 'rig_c4_breach',
    label: 'Rigging C4 Wall / Door Breach Charge',
    mode: 'rigging',
    deviceName: 'C4 Slab Command-Detonated Breach',
    triggerType: 'command_demolition',
    method: 'crimp_prime',
    wiring: 'clean_single',
    hasAntiHandling: false,
    fillerMassG: 900,
    caseMassG: 50,
    tntEquiv: 1.34,
    gurneyConstMs: 2800,
    wireTensionN: 0,
    triggerToleranceMm: 8.0,
    corrodedPinned: false,
    concealedCamo: 1,
    notes: 'Priming and checking firing line continuity under tactical pressure before stepping behind blast cover.'
  },
  uxo_bip_disposal: {
    key: 'uxo_bip_disposal',
    label: '82 mm Mortar UXO Blow-in-Place (BIP)',
    mode: 'bip',
    deviceName: '82 mm Mortar Shell + 450 g C4 Donor Charge',
    triggerType: 'command_demolition',
    method: 'crimp_prime',
    wiring: 'clean_single',
    hasAntiHandling: false,
    fillerMassG: 870, // UXO + donor
    caseMassG: 2950,
    tntEquiv: 1.15,
    gurneyConstMs: 2450,
    wireTensionN: 0,
    triggerToleranceMm: 6.0,
    corrodedPinned: true,
    concealedCamo: 2,
    notes: 'Places donor C4 against UXO nose/body without shifting round; evacuate beyond BIP fragmentation safe distance.'
  }
};

export function createDefaultEodState() {
  const p = EOD_SCENARIO_PRESETS.door_frag_trap;
  return {
    preset: p.key,
    mode: p.mode,
    deviceName: p.deviceName,
    notes: p.notes,
    triggerType: p.triggerType,
    method: p.method,
    wiring: p.wiring,
    ppe: 'tactical_armor',
    hasAntiHandling: p.hasAntiHandling,
    antiHandlingSpotted: false,
    diagnosticPct: 0,
    elapsedSec: 0,
    attempts: 0,
    fillerMassG: p.fillerMassG,
    caseMassG: p.caseMassG,
    tntEquiv: p.tntEquiv,
    gurneyConstMs: p.gurneyConstMs,
    wireTensionN: p.wireTensionN,
    triggerToleranceMm: p.triggerToleranceMm,
    corrodedPinned: p.corrodedPinned,
    concealedCamo: p.concealedCamo,
    standoffM: 0.55,
    dimLightPenalty: false,
    ecmActive: false,
    operatorSkill: 5,
    agility: 5,
    hrBpm: 78,
    coreTempC: 37.0,
    fatiguePct: 0,
    oneArmImpaired: false,
    d100Roll: null,
    lastRollOutcome: null
  };
}

export function normalizeEodState(raw) {
  const def = createDefaultEodState();
  if (!raw || typeof raw !== 'object') return def;
  return {
    preset: raw.preset === 'custom' || EOD_SCENARIO_PRESETS[raw.preset] ? raw.preset : def.preset,
    mode: EOD_ACTIVITY_MODES[raw.mode] ? raw.mode : def.mode,
    deviceName: String(raw.deviceName || def.deviceName).trim() || def.deviceName,
    notes: String(raw.notes || ''),
    triggerType: EOD_TRIGGER_PRESETS[raw.triggerType] ? raw.triggerType : def.triggerType,
    method: EOD_METHOD_PRESETS[raw.method] ? raw.method : def.method,
    wiring: EOD_WIRING_PRESETS[raw.wiring] ? raw.wiring : def.wiring,
    ppe: EOD_PPE_PRESETS[raw.ppe] ? raw.ppe : def.ppe,
    hasAntiHandling: Boolean(raw.hasAntiHandling),
    antiHandlingSpotted: Boolean(raw.antiHandlingSpotted),
    diagnosticPct: clamp(Number.isFinite(Number(raw.diagnosticPct)) ? Number(raw.diagnosticPct) : 0, 0, 100),
    elapsedSec: Math.max(0, Number.isFinite(Number(raw.elapsedSec)) ? Number(raw.elapsedSec) : 0),
    attempts: Math.max(0, Math.round(Number(raw.attempts) || 0)),
    fillerMassG: clamp(Number.isFinite(Number(raw.fillerMassG)) ? Number(raw.fillerMassG) : def.fillerMassG, 10, 50000),
    caseMassG: clamp(Number.isFinite(Number(raw.caseMassG)) ? Number(raw.caseMassG) : def.caseMassG, 0, 120000),
    tntEquiv: clamp(Number.isFinite(Number(raw.tntEquiv)) ? Number(raw.tntEquiv) : def.tntEquiv, 0.3, 2.0),
    gurneyConstMs: clamp(Number.isFinite(Number(raw.gurneyConstMs)) ? Number(raw.gurneyConstMs) : def.gurneyConstMs, 1000, 3500),
    wireTensionN: clamp(Number.isFinite(Number(raw.wireTensionN)) ? Number(raw.wireTensionN) : def.wireTensionN, 0, 150),
    triggerToleranceMm: clamp(Number.isFinite(Number(raw.triggerToleranceMm)) ? Number(raw.triggerToleranceMm) : def.triggerToleranceMm, 0.3, 25),
    corrodedPinned: Boolean(raw.corrodedPinned),
    concealedCamo: clamp(Number.isFinite(Number(raw.concealedCamo)) ? Number(raw.concealedCamo) : def.concealedCamo, 0, 10),
    standoffM: clamp(Number.isFinite(Number(raw.standoffM)) ? Number(raw.standoffM) : 0.55, 0.3, 100),
    dimLightPenalty: Boolean(raw.dimLightPenalty),
    ecmActive: Boolean(raw.ecmActive),
    operatorSkill: clamp(Number.isFinite(Number(raw.operatorSkill)) ? Number(raw.operatorSkill) : 5, 1, 10),
    agility: clamp(Number.isFinite(Number(raw.agility)) ? Number(raw.agility) : 5, 1, 10),
    hrBpm: clamp(Number.isFinite(Number(raw.hrBpm)) ? Number(raw.hrBpm) : 78, 40, 200),
    coreTempC: clamp(Number.isFinite(Number(raw.coreTempC)) ? Number(raw.coreTempC) : 37.0, 24, 42),
    fatiguePct: clamp(Number.isFinite(Number(raw.fatiguePct)) ? Number(raw.fatiguePct) : 0, 0, 100),
    oneArmImpaired: Boolean(raw.oneArmImpaired),
    d100Roll: Number.isFinite(Number(raw.d100Roll)) && Number(raw.d100Roll) >= 1 && Number(raw.d100Roll) <= 100
      ? Math.round(Number(raw.d100Roll))
      : null,
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

/**
 * Convert current EOD parameters into an explosive object compatible with js/explosives.js.
 */
export function buildEodExplosiveSpec(rawState) {
  const s = normalizeEodState(rawState);
  const hasShell = s.caseMassG >= 20;
  return {
    id: 'exp_eod_custom',
    name: s.deviceName || 'IED / Explosive Device',
    category: 'frag',
    fillerMassG: s.fillerMassG,
    caseMassG: s.caseMassG,
    totalMassG: Math.max(50, s.fillerMassG + s.caseMassG),
    tntEquiv: s.tntEquiv,
    gurneyConstMs: s.gurneyConstMs,
    fragCount: hasShell ? Math.round(clamp(s.caseMassG * 0.85, 30, 1400)) : 20,
    fragMassGrains: hasShell ? round1(clamp(Math.sqrt(s.caseMassG) * 0.45, 2.5, 48)) : 3.5,
    fuseSec: 0,
    restitution: 0.1
  };
}

/**
 * Build a close-range / standoff EOD misfire trauma woundSpec compatible with Medical.
 */
export function buildEodMisfireWoundSpec(rawState, environment = null) {
  const s = normalizeEodState(rawState);
  const ppe = EOD_PPE_PRESETS[s.ppe] || EOD_PPE_PRESETS.none;
  const meth = EOD_METHOD_PRESETS[s.method] || EOD_METHOD_PRESETS.pin_bypass;
  const exp = buildEodExplosiveSpec(s);

  const effStandoff = meth.standoffOverrideM ? Math.max(s.standoffM, meth.standoffOverrideM) : s.standoffM;
  const rawKpa = computeBlastOverpressureKpa(exp, { xM: 0, yM: 0, zM: 0.35 }, effStandoff, environment);
  const effKpa = round1(rawKpa * ppe.blastAtten);
  const gurneyMs = Math.round(computeGurneyVelocityMs(exp));

  // Scale fragment / blast incapacitation & bleeding by overpressure + casing weight + standoff
  const closeHandsBonus = effStandoff <= 1.2 ? 1.0 : effStandoff <= 2.5 ? 0.4 : 0.0;
  const fragLoadFactor = clamp((s.caseMassG / Math.max(100, s.caseMassG + 400)) * (1.5 / Math.max(0.4, effStandoff)), 0, 1.8) * ppe.fragMult;
  const isLethalBlast = effKpa >= 180 || (effKpa >= 85 && fragLoadFactor >= 0.45 && ppe.key === 'none');

  const bleedExt = round1(clamp((effKpa * 0.14 + fragLoadFactor * 16) * (effStandoff <= 1.8 ? 1.3 : 0.45), 0, 34));
  const bleedInt = round1(clamp((effKpa >= 90 ? (effKpa - 75) * 0.08 : 0) + fragLoadFactor * 5.5, 0, 28));
  const totalBleed = round1(bleedExt + bleedInt);
  const pneumoAdd = clamp(effKpa >= 70 ? (effKpa - 65) / 220 : 0, 0, 0.85);
  const concAdd = Math.round(clamp(effKpa * 0.65, 6, 98));
  const painAdd = Math.round(clamp(20 + effKpa * 0.4 + fragLoadFactor * 30, 15, 95));
  const unconPct = Math.round(clamp(effKpa >= 45 ? 12 + (effKpa - 45) * 0.52 + fragLoadFactor * 18 : fragLoadFactor * 14, 2, 99));
  const incapPct = Math.round(clamp(Math.max(unconPct + 8, effKpa * 0.68 + fragLoadFactor * 36 + closeHandsBonus * 22), 5, 99));

  const handTrauma = closeHandsBonus >= 0.8 && rawKpa >= 55 && Math.random() < (0.72 * ppe.handAmputRiskMult);
  const critSec = totalBleed >= 12 ? 90 : totalBleed >= 4 ? 210 : pneumoAdd >= 0.35 ? 300 : null;

  const flags = [`${effKpa} kPa Blast (${effStandoff.toFixed(1)} m)`];
  if (effKpa >= 35) flags.push('Tympanic Barotrauma');
  if (effKpa >= 110) flags.push('Pulmonary Blast Lung');
  if (s.caseMassG >= 50 && fragLoadFactor >= 0.12) flags.push(`High-Vel Frags (~${gurneyMs} m/s)`);
  if (handTrauma) flags.push('Point-Blank Hand / Arm Blast Injury');
  if (ppe.key !== 'none') flags.push(`PPE: ${ppe.key === 'bomb_suit_shield' ? 'EOD Bomb Suit' : 'Armor/Helmet'}`);

  return {
    label: `EOD Misfire Blast (${s.deviceName} @ ${effStandoff.toFixed(1)} m)`,
    hitZone: effStandoff <= 1.2 ? 'Hands / Arms & Thorax (Blast)' : 'Full Facing Body (Blast / Frag)',
    bleedExtremityMlSec: bleedExt,
    bleedPackableMlSec: 0,
    bleedInternalMlSec: bleedInt,
    totalBleedMlSec: totalBleed,
    pneumoAdd,
    cardiacAdd: effKpa >= 220 ? 0.32 : 0,
    paralyzed: false,
    legsDisabled: effKpa >= 150 || fragLoadFactor >= 0.8,
    armsDisabled: handTrauma || effStandoff <= 1.0 && rawKpa >= 40,
    lethalCns: isLethalBlast && effStandoff <= 0.9,
    incapPct,
    unconsciousPct: unconPct,
    concussionAdd: concAdd,
    painAdd,
    fracture: effKpa >= 95 || handTrauma,
    incapCategory: handTrauma ? 'arm' : 'concussion',
    criticalTimeSec: critSec,
    criticalTimeLabel: critSec ? `${Math.round(critSec / 60)} min` : 'Monitor',
    stabilizationNote: totalBleed >= 6 ? 'Immediate extremity tourniquet, chest seal & blast resuscitation' : 'Ear/concussion triage',
    healingLabel: totalBleed >= 10 || handTrauma ? '8–16 weeks' : '2–6 weeks',
    survivalRates: {
      untreatedPct: isLethalBlast ? 18 : clamp(Math.round(96 - totalBleed * 2.5 - pneumoAdd * 45), 12, 97),
      firstAidPct: isLethalBlast ? 42 : clamp(Math.round(98 - totalBleed * 1.2 - pneumoAdd * 25), 35, 99),
      aidStationPct: clamp(Math.round(99 - totalBleed * 0.7 - (isLethalBlast ? 25 : 0)), 52, 99),
      hospitalPct: clamp(Math.round(99 - (isLethalBlast ? 15 : totalBleed * 0.3)), 72, 99)
    },
    flags
  };
}

/**
 * Evaluate EOD disarming, threat detection sweep, explosive rigging, or BIP safe radii.
 */
export function evaluateEodScenario(rawState, environment = null) {
  const s = normalizeEodState(rawState);
  const trig = EOD_TRIGGER_PRESETS[s.triggerType] || EOD_TRIGGER_PRESETS.pull_tripwire;
  const meth = EOD_METHOD_PRESETS[s.method] || EOD_METHOD_PRESETS.pin_bypass;
  const wire = EOD_WIRING_PRESETS[s.wiring] || EOD_WIRING_PRESETS.clean_single;
  const ppe = EOD_PPE_PRESETS[s.ppe] || EOD_PPE_PRESETS.tactical_armor;

  const expSpec = buildEodExplosiveSpec(s);
  const radii = computeDetonationBlastRadii(expSpec, { xM: 0, yM: 0, zM: 0.35 }, environment);
  const effStandoff = meth.standoffOverrideM ? Math.max(s.standoffM, meth.standoffOverrideM) : s.standoffM;
  const rawKpaAtStandoff = round1(computeBlastOverpressureKpa(expSpec, { xM: 0, yM: 0, zM: 0.35 }, effStandoff, environment));
  const ppeKpaAtStandoff = round1(rawKpaAtStandoff * ppe.blastAtten);
  // Safe BIP distance where overpressure < 12 kPa and small frag danger drops low
  const safeFragEvacM = round1(Math.max(radii.concussionRadiusM * 2.4, Math.cbrt(s.fillerMassG * 0.001) * 32 + (s.caseMassG >= 100 ? Math.sqrt(s.caseMassG) * 1.35 : 0)));

  // Hand tremor & fine motor score
  const hrTremor = s.hrBpm > 105 ? ((s.hrBpm - 105) / 55) * 1.35 : 0;
  const coldShiver = s.coreTempC < 36.2 ? clamp((36.2 - s.coreTempC) * 1.15, 0.2, 3.2) : 0;
  const fatPen = (s.fatiguePct / 100) * 1.5;
  const armPen = s.oneArmImpaired ? 2.4 : 0;
  const lightPen = s.dimLightPenalty ? 1.1 : 0;
  const fineMotorScore = s.operatorSkill * 0.58 + s.agility * 0.28 - ppe.dexPen - hrTremor - coldShiver - fatPen - armPen - lightPen;

  // Hard method/trap mismatches
  let instantTrapHazard = false;
  let compatWarn = '';
  if (s.mode === 'disarm') {
    if (s.triggerType === 'tension_release' && meth.cutsDirect) {
      instantTrapHazard = true;
      compatWarn = 'DANGER: Tension-Release (Cut-Wire Trap)! Cutting directly releases the striker spring — pin/clamp first or use Remote Pull!';
    } else if (s.triggerType === 'rcied_rf' && !meth.blocksRf && !s.ecmActive && !meth.disruptor) {
      compatWarn = 'UNJAMMED RCIED: Triggerman outside could detonate remotely! Activate ECM Jammer Bubble first.';
    } else if (s.hasAntiHandling && !s.antiHandlingSpotted && !meth.isProbe && !meth.disruptor && !meth.standoffOverrideM) {
      compatWarn = 'Unknown secondary circuit: Run Probe / Multimeter diagnostics before lifting or moving charge!';
    }
  } else if (s.mode === 'rigging' && s.triggerType === 'tension_release' && s.wireTensionN > 35) {
    compatWarn = 'High pre-load tension on release trap (> 35 N) — tight slip tolerance during arming pin pull.';
  }

  // Trigger sensitivity & mechanical penalties
  const tensionPen = s.wireTensionN > 5 ? clamp((s.wireTensionN - 5) * 0.06, 0, 2.6) : 0;
  const hairTrigPen = s.triggerToleranceMm < 3.0 ? (3.0 - s.triggerToleranceMm) * 1.05 : 0;
  const rustPen = s.corrodedPinned ? 1.5 : 0;
  const tremorTriggerPenalty = trig.tremblerRisk * (hrTremor * 0.8 + coldShiver * 0.9 + (s.oneArmImpaired ? 1.2 : 0));
  const diagBonus = (s.diagnosticPct / 100) * 1.8 + (s.antiHandlingSpotted ? 0.6 : 0);

  let successPct = 70;
  let misfireAt = 92;
  let stepLabel = 'Execute RSP Step';
  let expectedStepSec = 25;

  if (s.mode === 'search') {
    stepLabel = 'Sweep & Trace Wires';
    expectedStepSec = round1(clamp(16 + s.concealedCamo * 2.5 - s.operatorSkill * 0.8, 6, 60));
    const searchSkill = s.operatorSkill * 0.60 + s.agility * 0.25 - lightPen - fatPen * 0.6;
    const searchDiff = 3.2 + s.concealedCamo * 0.68 + (s.hasAntiHandling ? 0.8 : 0) + (meth.isProbe ? -1.1 : 0);
    successPct = Math.round(clamp(68 + (searchSkill - searchDiff) * 8.5, 6, 98));
    misfireAt = Math.min(99, Math.max(successPct + 24, 92 - Math.round(hairTrigPen * 2)));
  } else if (s.mode === 'disarm') {
    stepLabel = meth.isProbe ? 'Diagnose / Trace Leads' : meth.disruptor ? 'Aim & Fire Disruptor' : 'Bypass / Neutralize';
    expectedStepSec = round1(clamp((meth.disruptor ? 35 : 22) + (s.wiring === 'monocolor_ratsnest' ? 18 : 0) + (ppe.key === 'bomb_suit_shield' ? 14 : 0), 8, 95));
    const diffScore =
      3.5 +
      trig.diffMod +
      meth.toolDiff +
      wire.diffAdd +
      tensionPen +
      hairTrigPen +
      rustPen +
      tremorTriggerPenalty -
      diagBonus;
    successPct = instantTrapHazard
      ? 6
      : Math.round(clamp(64 + (fineMotorScore - diffScore) * 8.5, 4, 98));
    misfireAt = instantTrapHazard
      ? 12
      : Math.min(99, Math.max(successPct + 16, 88 - Math.round(hairTrigPen * 3 + tremorTriggerPenalty * 2 + (s.hasAntiHandling && !s.antiHandlingSpotted ? 8 : 0))));
  } else if (s.mode === 'rigging') {
    stepLabel = 'Assemble, Shunt & Arm';
    expectedStepSec = round1(clamp(18 + (s.triggerType === 'tension_release' ? 18 : 0) + (ppe.key === 'bomb_suit_shield' ? 12 : 0), 10, 80));
    const rigDiff = 2.9 + trig.diffMod * 0.65 + tensionPen * 0.7 + hairTrigPen * 0.65 + tremorTriggerPenalty * 0.6;
    successPct = Math.round(clamp(74 + (fineMotorScore - rigDiff) * 8.5, 10, 99));
    misfireAt = Math.min(99, Math.max(successPct + 22, 94 - Math.round(tremorTriggerPenalty * 2)));
  } else {
    // 'bip'
    stepLabel = 'Place Donor & Clear BIP';
    expectedStepSec = round1(25 + safeFragEvacM * 0.35);
    const bipDiff = 2.6 + (s.corrodedPinned ? 1.0 : 0) + (s.hasAntiHandling ? 0.9 : 0) + tremorTriggerPenalty * 0.5;
    successPct = Math.round(clamp(76 + (fineMotorScore - bipDiff) * 8.5, 12, 99));
    misfireAt = Math.min(99, Math.max(successPct + 22, 94));
  }

  let verdict = 'Controlled EOD';
  let verdictTone = 'good';
  if (instantTrapHazard || misfireAt <= 65) {
    verdict = instantTrapHazard ? 'TRAP DETONATES IF CUT!' : 'Extreme Hair-Trigger';
    verdictTone = 'bad';
  } else if (successPct < 45 || compatWarn) {
    verdict = compatWarn && s.hasAntiHandling && !s.antiHandlingSpotted ? 'Unchecked Secondary!' : 'High Misfire Hazard';
    verdictTone = 'warn';
  } else if (successPct >= 78) {
    verdict = 'Solid Safe Margin';
    verdictTone = 'good';
  }

  const misfirePreview = buildEodMisfireWoundSpec(s, environment);

  return {
    state: s,
    trig,
    meth,
    wire,
    ppe,
    expSpec,
    radii,
    effStandoff: round1(effStandoff),
    rawKpaAtStandoff,
    ppeKpaAtStandoff,
    safeFragEvacM,
    fineMotorScore: round1(fineMotorScore),
    instantTrapHazard,
    compatWarn,
    stepLabel,
    expectedStepSec,
    successPct,
    misfireAt,
    verdict,
    verdictTone,
    misfirePreview
  };
}

/**
 * Resolve one d100 EOD / rigging / search roll and update diagnostic / armed / rendered-safe state.
 */
export function applyEodRoll(rawState, explicitRoll = null, environment = null, rng = Math.random) {
  const prev = normalizeEodState(rawState);
  const ev = evaluateEodScenario(prev, environment);
  const hasCustom = Number.isFinite(explicitRoll) && explicitRoll >= 1 && explicitRoll <= 100;
  const roll = hasCustom ? Math.round(explicitRoll) : (Math.floor(rng() * 100) + 1);

  const next = Object.assign({}, prev);
  next.attempts = prev.attempts + 1;
  next.elapsedSec = round1(prev.elapsedSec + ev.expectedStepSec);
  next.d100Roll = roll;
  if (ev.meth.blocksRf) next.ecmActive = true;

  let outcome = 'progress';
  let summary = '';
  let misfireWoundSpec = null;

  if (roll <= ev.successPct && !ev.instantTrapHazard) {
    if (prev.mode === 'search') {
      next.diagnosticPct = Math.min(100, prev.diagnosticPct + 65);
      if (prev.hasAntiHandling) next.antiHandlingSpotted = true;
      outcome = 'spotted';
      summary = `d100=${roll} (<= ${ev.successPct}%) → Trap layout mapped (${next.diagnosticPct}% Diag)${next.antiHandlingSpotted ? ' — HIDDEN ANTI-HANDLING SWITCH SPOTTED!' : '!'}`;
    } else if (ev.meth.isProbe && prev.diagnosticPct < 80) {
      next.diagnosticPct = Math.min(100, prev.diagnosticPct + ev.meth.diagGain);
      if (prev.hasAntiHandling && next.diagnosticPct >= 45) next.antiHandlingSpotted = true;
      outcome = 'diagnosed';
      summary = `d100=${roll} (<= ${ev.successPct}%) → Probe diagnostics ${next.diagnosticPct}%${next.antiHandlingSpotted ? ' — Secondary anti-lift switch identified!' : ' — Firing train clear to neutralize.'}`;
    } else {
      next.diagnosticPct = 100;
      if (prev.hasAntiHandling) next.antiHandlingSpotted = true;
      outcome = prev.mode === 'rigging' ? 'armed' : prev.mode === 'bip' ? 'bip_ready' : 'rendered_safe';
      summary = prev.mode === 'rigging'
        ? `d100=${roll} (<= ${ev.successPct}%) → Charge primed & armed cleanly (${ev.expectedStepSec}s)! Evacuate > ${ev.safeFragEvacM} m before firing.`
        : prev.mode === 'bip'
          ? `d100=${roll} (<= ${ev.successPct}%) → Donor charge placed cleanly. Clear area beyond ${ev.safeFragEvacM} m and detonate!`
          : `d100=${roll} (<= ${ev.successPct}%) → DEVICE RENDERED SAFE (${ev.expectedStepSec}s)! Firing train neutralized.`;
    }
  } else if (roll > ev.misfireAt || ev.instantTrapHazard) {
    outcome = 'misfire_detonation';
    misfireWoundSpec = buildEodMisfireWoundSpec(next, environment);
    summary = ev.instantTrapHazard
      ? `d100=${roll} → SNAP-BACK DETONATION! Tension-release wire fired immediately upon cut (${ev.ppeKpaAtStandoff} kPa @ ${ev.effStandoff} m) — Apply Misfire or Detonate on Map!`
      : `d100=${roll} (> ${ev.misfireAt}% MISFIRE!) → PREMATURE DETONATION (${ev.ppeKpaAtStandoff} kPa @ ${ev.effStandoff} m)! Apply Misfire → Medical or Detonate on Map!`;
  } else {
    next.triggerToleranceMm = round1(Math.max(0.4, prev.triggerToleranceMm * 0.72));
    outcome = 'snag_stall';
    summary = `d100=${roll} (${ev.successPct + 1}–${ev.misfireAt}%) → Slip / Snag Stall! No blast, but hair-trigger tolerance tightened to ${next.triggerToleranceMm} mm.`;
  }

  next.lastRollOutcome = {
    roll,
    outcome,
    standoffM: ev.effStandoff,
    misfireWoundSpec,
    summary
  };

  return {
    nextState: normalizeEodState(next),
    evaluation: evaluateEodScenario(next, environment)
  };
}
