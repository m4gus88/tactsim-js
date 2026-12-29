/**
 * Electronic Security Bypass Engine — Alarms, Motion Sensors, CCTV, Reed Switches,
 * Glass-Break, Laser Grids & Seismic / Pressure Triggers (zero DOM).
 * Models real sensor physics & electrical supervision invariants:
 * - PIR & LWIR Thermal contrast (|T_surface - T_ambient|) & slow-creep angular crossing
 * - Dual-Tech PIR + Microwave Doppler defeating naive thermal shielding
 * - CCTV FOV / PTZ pan-sweep timing margin vs. crossing time & glare/loop spoofing
 * - Magnetic reed switch polarity bridging vs. Single/Dual-EOL resistor supervision
 * - Acoustic glass-break dual-band flex + shatter verification vs. tape dampening
 * - Active IR/Laser modulated beams & acrobatic gap threading
 * - Pressure floor mats (operator + kit mass vs. threshold) & vault seismic geophones
 * - Battery UPS survival & wireless RF jam-detection heartbeat alarms
 */

import { getGameSettings, scaleSkillValue } from './settings.js';
import { computeEffectiveCapabilities } from './medical.js';
import { computeCombatantInventorySummary } from './inventory.js';
import { getEffectiveNonCombatSkill } from './character-gen.js';

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function round1(v) {
  return Math.round((Number(v) || 0) * 10) / 10;
}

export const SEC_SENSOR_TYPES = Object.freeze({
  pir_motion: {
    key: 'pir_motion',
    label: 'Passive Infrared (PIR) Motion Sensor',
    shortLabel: 'PIR Motion',
    baseDiff: 4.2,
    isThermal: true,
    isOptical: false,
    isContact: false,
    desc: 'Detects body heat ΔT crossing Fresnel beam zones. Very slow creep (<0.15 m/s) or thermal baffles reduce contrast.'
  },
  dual_tech_mw: {
    key: 'dual_tech_mw',
    label: 'Dual-Tech PIR + Microwave Doppler Sensor',
    shortLabel: 'Dual-Tech PIR+MW',
    baseDiff: 6.4,
    isThermal: true,
    isOptical: false,
    isContact: false,
    desc: 'Combines PIR heat with X-band Microwave Doppler; defeats cardboard/thermal baffles unless motion stays near-zero.'
  },
  cctv_optical: {
    key: 'cctv_optical',
    label: 'Optical / Low-Light CCTV Camera (Fixed / PTZ)',
    shortLabel: 'Optical CCTV',
    baseDiff: 4.8,
    isThermal: false,
    isOptical: true,
    isContact: false,
    desc: 'Visible / 850nm IR camera. Vulnerable to PTZ sweep gaps, under-dome blind spots, IR glare washout, or inline feed loops.'
  },
  cctv_thermal: {
    key: 'cctv_thermal',
    label: 'LWIR Thermal Perimeter Camera',
    shortLabel: 'Thermal CCTV',
    baseDiff: 6.8,
    isThermal: true,
    isOptical: true,
    isContact: false,
    desc: 'Long-wave IR sees cleanly in pitch dark & fog, but is opaque to standard glass panes and degrades near 33–37 °C crossover.'
  },
  mag_reed_contact: {
    key: 'mag_reed_contact',
    label: 'Magnetic Door / Window Reed Contact',
    shortLabel: 'Magnetic Reed',
    baseDiff: 3.8,
    isThermal: false,
    isOptical: false,
    isContact: true,
    desc: 'Reed switch held closed by frame magnet. Vulnerable to polarity-matched neodymium magnet bridge or supervised EOL jumper.'
  },
  glass_break: {
    key: 'glass_break',
    label: 'Acoustic / Flex Glass-Break Detector',
    shortLabel: 'Glass-Break',
    baseDiff: 4.6,
    isThermal: false,
    isOptical: false,
    isContact: true,
    desc: 'Listens for low-Hz flex thump (40–100 Hz) + high-Hz shatter (4–12 kHz). Taped scoring & suction removal suppresses acoustic signature.'
  },
  laser_ir_beam: {
    key: 'laser_ir_beam',
    label: 'Modulated IR / Laser Photoelectric Tripgrid',
    shortLabel: 'IR / Laser Grid',
    baseDiff: 6.5,
    isThermal: false,
    isOptical: true,
    isContact: false,
    desc: 'Modulated 38 kHz beam array. Requires IR viewer/mist to visualize; evaded via tight agility threading or matched-pulse mirror spoof.'
  },
  pressure_seismic: {
    key: 'pressure_seismic',
    label: 'Pressure Floor Mat / Vault Seismic Geophone',
    shortLabel: 'Pressure / Seismic',
    baseDiff: 6.2,
    isThermal: false,
    isOptical: false,
    isContact: true,
    desc: 'Triggers on floor load exceeding threshold (kg) or structural drill/impact vibration; defeated by weight bridging or damped isolation.'
  }
});

export const SEC_SUPERVISION_TIERS = Object.freeze({
  unsupervised_nc: {
    key: 'unsupervised_nc',
    label: 'Unsupervised NC/NO Loop (Basic / Older)',
    wireDiffAdd: 0,
    tamperRiskAdd: 0,
    blocksNaiveWire: false,
    blocksCoaxLoop: false,
    jamDetect: false
  },
  single_eol: {
    key: 'single_eol',
    label: 'Single End-of-Line (EOL) Supervised Resistor',
    wireDiffAdd: 1.5,
    tamperRiskAdd: 10,
    blocksNaiveWire: false,
    blocksCoaxLoop: false,
    jamDetect: false
  },
  dual_eol_tamper: {
    key: 'dual_eol_tamper',
    label: 'Dual-EOL + 24h Cover Tamper Microswitch',
    wireDiffAdd: 2.8,
    tamperRiskAdd: 20,
    blocksNaiveWire: false,
    blocksCoaxLoop: false,
    jamDetect: false
  },
  wireless_supervised: {
    key: 'wireless_supervised',
    label: 'Wireless RF Supervised (Heartbeat + Jam Detect)',
    wireDiffAdd: 1.8,
    tamperRiskAdd: 14,
    blocksNaiveWire: false,
    blocksCoaxLoop: false,
    jamDetect: true
  },
  encrypted_bus: {
    key: 'encrypted_bus',
    label: 'Encrypted RS-485 Bus / Signed PoE TLS Stream',
    wireDiffAdd: 4.0,
    tamperRiskAdd: 24,
    blocksNaiveWire: true,
    blocksCoaxLoop: true,
    jamDetect: true
  }
});

export const SEC_BACKUP_POWER = Object.freeze({
  mains_only: {
    key: 'mains_only',
    label: 'Mains Power Only (Drops on Breaker Cut)',
    survivesPowerCut: false
  },
  battery_ups: {
    key: 'battery_ups',
    label: '12V SLA Battery / UPS Backup (Survives Cut)',
    survivesPowerCut: true
  }
});

export const SEC_ALARM_MODES = Object.freeze({
  local_siren: {
    key: 'local_siren',
    label: 'Audible Local Siren (115 dB Klaxon)',
    shortLabel: '115 dB Siren',
    isSilent: false,
    locksDoors: false
  },
  silent_dispatch: {
    key: 'silent_dispatch',
    label: 'Silent Monitoring / Security Dispatch',
    shortLabel: 'Silent Dispatch',
    isSilent: true,
    locksDoors: false
  },
  mantrap_lockdown: {
    key: 'mantrap_lockdown',
    label: 'Silent Dispatch + Automated Lockdown',
    shortLabel: 'Lockdown + Dispatch',
    isSilent: true,
    locksDoors: true
  }
});

export const SEC_BYPASS_METHODS = Object.freeze({
  recon_probe: {
    key: 'recon_probe',
    label: 'Scan & Map Blind Spots / Supervision (Safe Recon)',
    stepSec: 25,
    baseModPct: 16,
    alarmMult: 0.15,
    isRecon: true,
    progressGain: 25,
    desc: 'Use IR camera/viewer, aerosol mist, mirror probe, or voltage sniffer to map FOV cones, EOL wiring, and tamper switches (+14% next step).'
  },
  stealth_traverse: {
    key: 'stealth_traverse',
    label: 'Physical Evasion / Slow Creep / PTZ Timing / Threading',
    stepSec: 20,
    baseModPct: 0,
    alarmMult: 1.0,
    isRecon: false,
    progressGain: 100,
    desc: 'Bypass without touching hardware: ultra-slow creep through PIR zones, dash during PTZ sweep gap, hug camera blind spots, or thread laser gaps.'
  },
  sensor_mask_spoof: {
    key: 'sensor_mask_spoof',
    label: 'Mask, Blind or Physically Spoof Sensor',
    stepSec: 35,
    baseModPct: 8,
    alarmMult: 0.85,
    isRecon: false,
    progressGain: 100,
    desc: 'Thermal/glass baffle vs. PIR/LWIR, neodymium magnet bridge vs. reed, tape+cutter vs. glass-break, IR-LED dazzler vs. CCTV, or plank bridge vs. floor mat.'
  },
  wiring_eol_bridge: {
    key: 'wiring_eol_bridge',
    label: 'Wiring Tap, Jumper & EOL Resistor Bridge',
    stepSec: 45,
    baseModPct: 4,
    alarmMult: 1.15,
    isRecon: false,
    progressGain: 60,
    desc: 'Tap sensor conduit, measure loop impedance, and insert a matched resistor shunt to defeat contact/motion loops cleanly.'
  },
  video_loop_inject: {
    key: 'video_loop_inject',
    label: 'Inline CCTV Video Loop / Frame Spoofer',
    stepSec: 50,
    baseModPct: 6,
    alarmMult: 1.05,
    isRecon: false,
    progressGain: 60,
    desc: 'Splice a compact video capture/loop injector into the camera feed to replay an empty corridor while the team crosses.'
  },
  jam_power_cut: {
    key: 'jam_power_cut',
    label: 'Cut Mains Breaker / RF Jam Wireless Sensor',
    stepSec: 15,
    baseModPct: 12,
    alarmMult: 1.35,
    isRecon: false,
    progressGain: 100,
    desc: 'Kill building mains (defeated by Battery UPS) or flood 315/433/915 MHz sensor bands (triggers jam-detect supervision if armed).'
  }
});

export const SEC_TOOL_TIERS = Object.freeze({
  bare_improvised: {
    key: 'bare_improvised',
    label: 'Bare Hands / Improvised (Tape, Cardboard, Pocket Knife)',
    modPct: -14,
    canMatchEol: false,
    canDecryptBus: false
  },
  field_b_and_e: {
    key: 'field_b_and_e',
    label: 'Field B&E Kit (Neodymium Magnets, Multimeter, Glass Cutter, IR Phone)',
    modPct: 0,
    canMatchEol: true,
    canDecryptBus: false
  },
  specialist_tech: {
    key: 'specialist_tech',
    label: 'Specialist Intrusion Rig (Decade Resistor Box, Video Looper, RF/Laser Analyzer)',
    modPct: 14,
    canMatchEol: true,
    canDecryptBus: true
  },
  scifi_bypass_rig: {
    key: 'scifi_bypass_rig',
    label: 'Sci-Fi Optical Cloak / Bus Protocol Emulator (+24%)',
    modPct: 24,
    canMatchEol: true,
    canDecryptBus: true
  }
});

export const SEC_LIGHT_CONDITIONS = Object.freeze({
  daylight_clear: {
    key: 'daylight_clear',
    label: 'Bright / Well-Lit Corridor (+0% CCTV Penalty)',
    cctvModPct: 0
  },
  dim_ir_led: {
    key: 'dim_ir_led',
    label: 'Dim / Night Vision IR-LED Illuminated (+6% Stealth)',
    cctvModPct: 6
  },
  bright_backlit_glare: {
    key: 'bright_backlit_glare',
    label: 'Strong Backlight / Glare Washout (+16% Stealth)',
    cctvModPct: 16
  },
  pitch_dark_no_ir: {
    key: 'pitch_dark_no_ir',
    label: 'Pitch Dark — No IR Illuminator (+28% Optical Stealth)',
    cctvModPct: 28
  }
});

export const SEC_TARGET_PRESETS = Object.freeze({
  retail_pir_reed: {
    key: 'retail_pir_reed',
    label: 'Storefront / Warehouse PIR + Unsupervised Loop',
    targetName: 'Warehouse Hallway PIR Motion Sensor',
    sensorType: 'pir_motion',
    supervision: 'unsupervised_nc',
    backupPower: 'battery_ups',
    alarmMode: 'local_siren',
    ambientTempC: 20,
    subjectSurfaceTempC: 30,
    rangeM: 6,
    crossingWidthM: 4,
    crossingSpeedMs: 0.14,
    sweepWindowSec: 0,
    weightThresholdKg: 20,
    lightCondition: 'dim_ir_led',
    hasThermalBaffle: false,
    recommendedMethod: 'stealth_traverse',
    notes: 'Standard commercial PIR mounted at 2.4 m. Ultra-slow creep or a room-temp shield dramatically drops thermal zone triggering.'
  },
  office_cctv_ptz: {
    key: 'office_cctv_ptz',
    label: 'Corporate Lobby PTZ CCTV Corridor (Coax / Single-EOL)',
    targetName: 'Lobby PTZ Dome Camera',
    sensorType: 'cctv_optical',
    supervision: 'single_eol',
    backupPower: 'battery_ups',
    alarmMode: 'silent_dispatch',
    ambientTempC: 21,
    subjectSurfaceTempC: 30,
    rangeM: 12,
    crossingWidthM: 6,
    crossingSpeedMs: 2.2,
    sweepWindowSec: 5.5,
    weightThresholdKg: 20,
    lightCondition: 'dim_ir_led',
    hasThermalBaffle: false,
    recommendedMethod: 'stealth_traverse',
    notes: 'Sweeping PTZ leaves a 5.5 s blind window across the 6 m corridor; alternatively splice an inline BNC frame looper in the ceiling plenum.'
  },
  jewelry_glass_dualtech: {
    key: 'jewelry_glass_dualtech',
    label: 'Jewelry Gallery Dual-Tech PIR/Microwave + Dual-EOL',
    targetName: 'Gallery Dual-Tech Motion Array',
    sensorType: 'dual_tech_mw',
    supervision: 'dual_eol_tamper',
    backupPower: 'battery_ups',
    alarmMode: 'silent_dispatch',
    ambientTempC: 20,
    subjectSurfaceTempC: 30,
    rangeM: 7,
    crossingWidthM: 5,
    crossingSpeedMs: 0.12,
    sweepWindowSec: 0,
    weightThresholdKg: 15,
    lightCondition: 'dim_ir_led',
    hasThermalBaffle: false,
    recommendedMethod: 'wiring_eol_bridge',
    notes: 'X-band microwave Doppler defeats cardboard/mylar heat shields; inspect wiring and match Dual-EOL resistance with a specialist kit.'
  },
  museum_laser_mat: {
    key: 'museum_laser_mat',
    label: 'Museum Gallery Modulated IR/Laser Tripgrid',
    targetName: 'Exhibit Hall Modulated Laser Grid',
    sensorType: 'laser_ir_beam',
    supervision: 'dual_eol_tamper',
    backupPower: 'battery_ups',
    alarmMode: 'mantrap_lockdown',
    ambientTempC: 20,
    subjectSurfaceTempC: 30,
    rangeM: 5,
    crossingWidthM: 4,
    crossingSpeedMs: 0.4,
    sweepWindowSec: 0,
    weightThresholdKg: 12,
    lightCondition: 'dim_ir_led',
    hasThermalBaffle: false,
    recommendedMethod: 'recon_probe',
    notes: 'Invisible 38 kHz modulated beams. Scan with IR viewer / fine mist first, then thread gaps using high Agility or spoof with matched pulse mirrors.'
  },
  bank_vault_seismic: {
    key: 'bank_vault_seismic',
    label: 'Bank Vault Pressure Floor Mat / Seismic Sensor',
    targetName: 'Vault Floor Pressure & Seismic Grid',
    sensorType: 'pressure_seismic',
    supervision: 'dual_eol_tamper',
    backupPower: 'battery_ups',
    alarmMode: 'mantrap_lockdown',
    ambientTempC: 19,
    subjectSurfaceTempC: 30,
    rangeM: 4,
    crossingWidthM: 3.5,
    crossingSpeedMs: 0.3,
    sweepWindowSec: 0,
    weightThresholdKg: 18,
    lightCondition: 'dim_ir_led',
    hasThermalBaffle: false,
    recommendedMethod: 'sensor_mask_spoof',
    notes: 'Floor tiles trigger above 18 kg load and seismic geophones flag sharp impacts. Distribute load with bridging planks or isolate vibrations.'
  },
  compound_thermal_cctv: {
    key: 'compound_thermal_cctv',
    label: 'Perimeter LWIR Thermal Camera (Encrypted PoE)',
    targetName: 'Perimeter LWIR Thermal Mast',
    sensorType: 'cctv_thermal',
    supervision: 'encrypted_bus',
    backupPower: 'battery_ups',
    alarmMode: 'silent_dispatch',
    ambientTempC: 12,
    subjectSurfaceTempC: 28,
    rangeM: 28,
    crossingWidthM: 10,
    crossingSpeedMs: 3.0,
    sweepWindowSec: 6.0,
    weightThresholdKg: 25,
    lightCondition: 'pitch_dark_no_ir',
    hasThermalBaffle: false,
    recommendedMethod: 'sensor_mask_spoof',
    notes: 'Signed PoE TLS stream blocks naive coax loopers, and pitch darkness offers zero cover; exploit glass/mylar LWIR shielding or sweep timing.'
  },
  door_mag_reed: {
    key: 'door_mag_reed',
    label: 'Back Office Magnetic Door Reed Contact (Single-EOL)',
    targetName: 'Service Door Magnetic Reed Switch',
    sensorType: 'mag_reed_contact',
    supervision: 'single_eol',
    backupPower: 'battery_ups',
    alarmMode: 'local_siren',
    ambientTempC: 20,
    subjectSurfaceTempC: 30,
    rangeM: 1,
    crossingWidthM: 1,
    crossingSpeedMs: 0.5,
    sweepWindowSec: 0,
    weightThresholdKg: 20,
    lightCondition: 'dim_ir_led',
    hasThermalBaffle: false,
    recommendedMethod: 'sensor_mask_spoof',
    notes: 'Slide a matched-polarity neodymium magnet against the upper frame before cracking the door, or shunt the EOL loop.'
  },
  store_glass_break: {
    key: 'store_glass_break',
    label: 'Display Window Acoustic Glass-Break Sensor (Wireless)',
    targetName: 'Display Glass-Break Detector',
    sensorType: 'glass_break',
    supervision: 'wireless_supervised',
    backupPower: 'battery_ups',
    alarmMode: 'silent_dispatch',
    ambientTempC: 18,
    subjectSurfaceTempC: 30,
    rangeM: 2,
    crossingWidthM: 1.2,
    crossingSpeedMs: 0.4,
    sweepWindowSec: 0,
    weightThresholdKg: 20,
    lightCondition: 'dim_ir_led',
    hasThermalBaffle: false,
    recommendedMethod: 'sensor_mask_spoof',
    notes: 'Wireless RF jam-detect prevents simple jamming; tape the pane, score cleanly with a glass cutter, and pull with suction cups to avoid the shatter spectrum.'
  },
  custom: {
    key: 'custom',
    label: 'Custom Security Device / Sensor',
    targetName: 'Custom Security Sensor',
    sensorType: 'pir_motion',
    supervision: 'single_eol',
    backupPower: 'battery_ups',
    alarmMode: 'silent_dispatch',
    ambientTempC: 20,
    subjectSurfaceTempC: 30,
    rangeM: 8,
    crossingWidthM: 4,
    crossingSpeedMs: 0.5,
    sweepWindowSec: 4,
    weightThresholdKg: 20,
    lightCondition: 'dim_ir_led',
    hasThermalBaffle: false,
    recommendedMethod: 'stealth_traverse',
    notes: 'Custom electronic security setup.'
  }
});

export function createDefaultSecurityBypassState() {
  const p = SEC_TARGET_PRESETS.retail_pir_reed;
  return {
    targetPreset: p.key,
    targetName: p.targetName,
    sensorType: p.sensorType,
    supervision: p.supervision,
    backupPower: p.backupPower,
    alarmMode: p.alarmMode,
    method: p.recommendedMethod,
    toolTier: 'field_b_and_e',
    operatorSkill: 5,
    operatorAgility: 5,
    operatorMassKg: 82,
    ambientTempC: p.ambientTempC,
    subjectSurfaceTempC: p.subjectSurfaceTempC,
    rangeM: p.rangeM,
    crossingWidthM: p.crossingWidthM,
    crossingSpeedMs: p.crossingSpeedMs,
    sweepWindowSec: p.sweepWindowSec,
    weightThresholdKg: p.weightThresholdKg,
    lightCondition: p.lightCondition,
    hasThermalBaffle: p.hasThermalBaffle,
    underFire: false,
    mappedRecon: false,
    bypassProgressPct: 0,
    alarmTriggered: false,
    bypassed: false,
    elapsedSec: 0,
    attempts: 0,
    notes: p.notes,
    lastRollOutcome: null
  };
}

export function normalizeSecurityBypassState(raw) {
  const def = createDefaultSecurityBypassState();
  if (!raw || typeof raw !== 'object') return def;
  const pick = (k, map, fb) => (map[k] ? k : fb);
  const num = (v, min, max, fb) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  return {
    targetPreset: pick(raw.targetPreset, SEC_TARGET_PRESETS, def.targetPreset),
    targetName: String(raw.targetName || def.targetName).slice(0, 96),
    sensorType: pick(raw.sensorType, SEC_SENSOR_TYPES, def.sensorType),
    supervision: pick(raw.supervision, SEC_SUPERVISION_TIERS, def.supervision),
    backupPower: pick(raw.backupPower, SEC_BACKUP_POWER, def.backupPower),
    alarmMode: pick(raw.alarmMode, SEC_ALARM_MODES, def.alarmMode),
    method: pick(raw.method, SEC_BYPASS_METHODS, def.method),
    toolTier: pick(raw.toolTier, SEC_TOOL_TIERS, def.toolTier),
    operatorSkill: round1(num(raw.operatorSkill, 1, 10, def.operatorSkill)),
    operatorAgility: round1(num(raw.operatorAgility, 1, 10, def.operatorAgility)),
    operatorMassKg: round1(num(raw.operatorMassKg, 20, 300, def.operatorMassKg)),
    ambientTempC: round1(num(raw.ambientTempC, -40, 55, def.ambientTempC)),
    subjectSurfaceTempC: round1(num(raw.subjectSurfaceTempC, -10, 45, def.subjectSurfaceTempC)),
    rangeM: round1(num(raw.rangeM, 0.5, 250, def.rangeM)),
    crossingWidthM: round1(num(raw.crossingWidthM, 0.5, 80, def.crossingWidthM)),
    crossingSpeedMs: Math.round(num(raw.crossingSpeedMs, 0.05, 8.0, def.crossingSpeedMs) * 100) / 100,
    sweepWindowSec: round1(num(raw.sweepWindowSec, 0, 60, def.sweepWindowSec)),
    weightThresholdKg: round1(num(raw.weightThresholdKg, 1, 150, def.weightThresholdKg)),
    lightCondition: pick(raw.lightCondition, SEC_LIGHT_CONDITIONS, def.lightCondition),
    hasThermalBaffle: Boolean(raw.hasThermalBaffle),
    underFire: Boolean(raw.underFire),
    mappedRecon: Boolean(raw.mappedRecon),
    bypassProgressPct: Math.round(num(raw.bypassProgressPct, 0, 100, 0)),
    alarmTriggered: Boolean(raw.alarmTriggered),
    bypassed: Boolean(raw.bypassed),
    elapsedSec: Math.max(0, Math.round(Number(raw.elapsedSec) || 0)),
    attempts: Math.max(0, Math.round(Number(raw.attempts) || 0)),
    notes: String(raw.notes || '').slice(0, 320),
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

/**
 * Pull operator skill, Agility, total body+kit mass, and scene ambient temp/lighting into security bypass state.
 */
export function buildSecurityBypassPullFromScene(prevState, combatant, db) {
  const cur = normalizeSecurityBypassState(prevState);
  if (combatant) {
    const caps = computeEffectiveCapabilities(combatant, db);
    const inv = computeCombatantInventorySummary(combatant, db);
    cur.operatorSkill = getEffectiveNonCombatSkill(combatant, 'electronics', db, 5);
    cur.operatorAgility = clamp(Math.round((caps.effectiveAgility || combatant.agility || 5) * 2) / 2, 1, 10);
    cur.operatorMassKg = round1((Number(combatant.massKg) || 78) + (Number(inv?.totalCarriedKg) || 0));
    cur.underFire = Boolean(
      (combatant.medical?.painLoad >= 30) ||
      (combatant.medical?.suppressionPct >= 25)
    );
  }
  const env = db?.environment;
  if (env) {
    if (Number.isFinite(Number(env.tempC))) cur.ambientTempC = round1(Number(env.tempC));
    if (env.ambientLight === 'daylight') cur.lightCondition = 'daylight_clear';
    else if (env.ambientLight === 'pitch_dark') cur.lightCondition = 'pitch_dark_no_ir';
    else cur.lightCondition = 'dim_ir_led';
  }
  return normalizeSecurityBypassState(cur);
}

/**
 * Evaluate physical sensor coverage, thermal/timing/load margins, hard hardware gates,
 * d100 bypass odds, and alarm trigger probability.
 */
export function evaluateSecurityBypassScenario(rawState) {
  const s = normalizeSecurityBypassState(rawState);
  const sensor = SEC_SENSOR_TYPES[s.sensorType];
  const sup = SEC_SUPERVISION_TIERS[s.supervision];
  const pwr = SEC_BACKUP_POWER[s.backupPower];
  const alarm = SEC_ALARM_MODES[s.alarmMode];
  const method = SEC_BYPASS_METHODS[s.method];
  const tool = SEC_TOOL_TIERS[s.toolTier];
  const light = SEC_LIGHT_CONDITIONS[s.lightCondition];
  const effSkill = clamp(scaleSkillValue(s.operatorSkill, getGameSettings()), 1, 10);

  const factors = [`Eff Skill ${effSkill.toFixed(1)}`, sensor.shortLabel];
  const warnings = [];
  let blockedReason = '';

  // Compute physical sensor telemetry
  const effSurfaceC = s.hasThermalBaffle
    ? s.ambientTempC + (s.subjectSurfaceTempC - s.ambientTempC) * 0.18
    : s.subjectSurfaceTempC;
  const deltaTC = round1(Math.abs(effSurfaceC - s.ambientTempC));
  const crossingTimeSec = round1(s.crossingWidthM / Math.max(0.05, s.crossingSpeedMs));
  const sweepMarginSec = s.sweepWindowSec > 0 ? round1(s.sweepWindowSec - crossingTimeSec) : null;
  const angularVelDegSec = round1((s.crossingSpeedMs / Math.max(0.8, s.rangeM)) * (180 / Math.PI));
  const loadRatio = round1(s.operatorMassKg / Math.max(1, s.weightThresholdKg));

  // Hard physical & electrical compatibility gates
  if (s.alarmTriggered) {
    warnings.push(`ALARM ALREADY TRIGGERED (${alarm.shortLabel}) — reset session if attempting a fresh bypass.`);
  }
  if (s.method === 'video_loop_inject' && !sensor.isOptical) {
    blockedReason = 'Video Loop Injection applies only to Optical or Thermal CCTV cameras.';
  } else if (s.method === 'video_loop_inject' && s.sensorType === 'laser_ir_beam') {
    blockedReason = 'Laser/IR Tripgrids have no video feed — use Mask/Spoof (mirror/pulse emitter) or Wiring EOL Bridge.';
  } else if (s.method === 'video_loop_inject' && sup.blocksCoaxLoop && !tool.canDecryptBus) {
    blockedReason = 'Encrypted Signed PoE/TLS stream blocks analog coax loopers — requires Specialist Intrusion Rig or Sci-Fi Protocol Emulator.';
  } else if (s.method === 'wiring_eol_bridge' && sup.blocksNaiveWire && !tool.canDecryptBus) {
    blockedReason = 'Encrypted RS-485 bus rejects passive resistor jumpers — requires Specialist Intrusion Rig or Physical Evasion.';
  } else if (s.method === 'wiring_eol_bridge' && (s.supervision === 'single_eol' || s.supervision === 'dual_eol_tamper') && !tool.canMatchEol) {
    blockedReason = 'EOL Supervised loop requires at least a Field B&E Kit (multimeter + resistors); bare wire-cutting trips tamper immediately.';
  } else if (s.method === 'jam_power_cut' && s.supervision !== 'wireless_supervised' && pwr.survivesPowerCut) {
    blockedReason = 'Hardwired sensor has 12V Battery/UPS Backup — cutting mains breaker will NOT disable it (and logs AC-loss fault).';
  } else if (s.method === 'stealth_traverse' && s.sensorType === 'mag_reed_contact') {
    blockedReason = 'Opening a door with a Magnetic Reed contact cannot be "crept past" — use Mask/Spoof (magnet bridge) or Wiring Bridge.';
  } else if (s.method === 'stealth_traverse' && s.sensorType === 'glass_break') {
    blockedReason = 'Breaking glass cannot be stealth-traversed without masking — use Mask/Spoof (tape + glass cutter) or Wiring Bridge.';
  }

  let physicsLabel = 'Standard Sensor Envelope';
  let physicsModPct = 0;

  if (!blockedReason) {
    if (s.method === 'recon_probe') {
      physicsModPct = 10 + (s.toolTier === 'specialist_tech' || s.toolTier === 'scifi_bypass_rig' ? 8 : 0);
      physicsLabel = `Diagnostic Scan (${s.rangeM} m, ${sup.key.replace(/_/g, ' ')})`;
    } else if (s.method === 'stealth_traverse') {
      if (s.sensorType === 'pir_motion') {
        // Thermal contrast ΔT & slow angular crossing physics
        const thermalMod = deltaTC <= 2.2 ? 22 : deltaTC <= 5.0 ? 10 : deltaTC >= 12 ? -12 : -4;
        const speedMod = angularVelDegSec <= 1.6 ? 18 : angularVelDegSec <= 3.5 ? 6 : angularVelDegSec >= 10 ? -22 : -8;
        physicsModPct = thermalMod + speedMod + Math.round((s.operatorAgility - 5) * 2.2);
        physicsLabel = `PIR ΔT ${deltaTC}°C • Angular ${angularVelDegSec}°/s (${crossingTimeSec}s cross)`;
        if (deltaTC > 6 && angularVelDegSec > 4) {
          warnings.push(`High thermal contrast (${deltaTC}°C) at ${angularVelDegSec}°/s will rapidly cross Fresnel zones — slow to <= 0.15 m/s or use a thermal baffle.`);
        }
      } else if (s.sensorType === 'dual_tech_mw') {
        // Microwave Doppler ignores thermal baffle! Only ultra-slow movement helps
        const speedMod = s.crossingSpeedMs <= 0.08 ? 8 : s.crossingSpeedMs <= 0.16 ? -6 : -26;
        physicsModPct = speedMod + (deltaTC <= 2.5 ? 8 : -8);
        physicsLabel = `Dual-Tech MW Doppler (${s.crossingSpeedMs} m/s) + PIR ΔT ${deltaTC}°C`;
        if (s.hasThermalBaffle) {
          warnings.push('Microwave Doppler ignores thermal baffles — shield only masks the PIR half; keep velocity ultra-low or bridge wiring.');
        }
      } else if (s.sensorType === 'cctv_optical') {
        const sweepMod = sweepMarginSec === null
          ? -14 // Fixed camera with no sweep gap (must hug blind spot)
          : sweepMarginSec >= 1.5
            ? 16
            : sweepMarginSec >= 0
              ? 4
              : Math.max(-34, Math.round(sweepMarginSec * 12));
        physicsModPct = sweepMod + light.cctvModPct + Math.round((s.operatorAgility - 5) * 2.5);
        physicsLabel = sweepMarginSec !== null
          ? `PTZ Sweep ${s.sweepWindowSec}s vs Cross ${crossingTimeSec}s (Margin ${sweepMarginSec >= 0 ? '+' : ''}${sweepMarginSec}s)`
          : `Fixed Optical FOV (${light.key.replace(/_/g, ' ')}, Cross ${crossingTimeSec}s)`;
        if (sweepMarginSec !== null && sweepMarginSec < 0) {
          warnings.push(`Crossing (${crossingTimeSec}s) exceeds PTZ sweep gap (${s.sweepWindowSec}s) — move faster or loop feed!`);
        }
      } else if (s.sensorType === 'cctv_thermal') {
        const crossoverBonus = deltaTC <= 2.5 ? 24 : deltaTC <= 5.0 ? 10 : -14;
        const sweepMod = sweepMarginSec === null ? -10 : (sweepMarginSec >= 1.0 ? 14 : sweepMarginSec >= 0 ? 2 : -22);
        physicsModPct = crossoverBonus + sweepMod + Math.round((s.operatorAgility - 5) * 2.0);
        physicsLabel = `LWIR ΔT ${deltaTC}°C${sweepMarginSec !== null ? ` • Sweep Margin ${sweepMarginSec >= 0 ? '+' : ''}${sweepMarginSec}s` : ' • Fixed LWIR'}`;
        if (s.lightCondition === 'pitch_dark_no_ir' && deltaTC > 6) {
          warnings.push('LWIR Thermal camera sees clearly in pitch darkness — darkness provides zero concealment without a thermal/glass baffle.');
        }
      } else if (s.sensorType === 'laser_ir_beam') {
        const agiMod = Math.round((s.operatorAgility - 5) * 6.5);
        const mappedBonus = s.mappedRecon ? 14 : -18;
        physicsModPct = agiMod + mappedBonus;
        physicsLabel = `Beam Threading • Agility ${s.operatorAgility} • ${s.mappedRecon ? 'Beams Visualized' : 'Blind Threading (-18%)'}`;
        if (!s.mappedRecon) {
          warnings.push('Invisible IR/Laser beams not yet mapped — run Scan & Map Recon first or risk tripping an unseen beam!');
        }
      } else if (s.sensorType === 'pressure_seismic') {
        const loadPen = loadRatio <= 0.85 ? 18 : loadRatio <= 1.15 ? -4 : Math.max(-36, Math.round(-(loadRatio - 1) * 14));
        physicsModPct = loadPen + Math.round((s.operatorAgility - 5) * 3.0);
        physicsLabel = `Total Load ${s.operatorMassKg} kg vs ${s.weightThresholdKg} kg Threshold (${loadRatio}×)`;
        if (loadRatio > 1.2) {
          warnings.push(`Body + kit (${s.operatorMassKg} kg) exceeds floor trigger (${s.weightThresholdKg} kg) — use Mask/Spoof weight-bridging planks or ditch heavy kit.`);
        }
      }
    } else if (s.method === 'sensor_mask_spoof') {
      if (s.sensorType === 'pir_motion') {
        physicsModPct = s.hasThermalBaffle ? 20 : 8;
        physicsLabel = `Thermal Baffle / Glass Pane Mask (ΔT → ${deltaTC}°C)`;
      } else if (s.sensorType === 'dual_tech_mw') {
        physicsModPct = -10;
        physicsLabel = 'Dual-Tech Masking (MW Doppler Resists Shielding)';
        warnings.push('Physical baffles mask PIR but microwave Doppler penetrates drywall/cardboard — high trip risk.');
      } else if (s.sensorType === 'cctv_optical') {
        physicsModPct = s.lightCondition === 'pitch_dark_no_ir' ? 18 : 10;
        physicsLabel = 'IR-LED Glare Dazzler / Lens Paint / Blind-Spot Mask';
      } else if (s.sensorType === 'cctv_thermal') {
        physicsModPct = s.hasThermalBaffle ? 18 : 4;
        physicsLabel = `Glass / Mylar LWIR Thermal Shield (ΔT ${deltaTC}°C)`;
      } else if (s.sensorType === 'mag_reed_contact') {
        physicsModPct = s.supervision === 'dual_eol_tamper' ? 4 : 16;
        physicsLabel = 'Matched-Polarity Neodymium Magnet Reed Bridge';
      } else if (s.sensorType === 'glass_break') {
        physicsModPct = 14;
        physicsLabel = 'Taped Scoring + Suction Extraction (Suppresses 4–12 kHz Shatter)';
      } else if (s.sensorType === 'laser_ir_beam') {
        physicsModPct = s.toolTier === 'specialist_tech' || s.toolTier === 'scifi_bypass_rig' ? 12 : -14;
        physicsLabel = '38 kHz Modulated Receiver Spoof / Mirror Redirect';
        if (s.toolTier === 'bare_improvised') {
          warnings.push('Plain flashlights fail against 38 kHz modulated IR receivers — use Specialist rig or stealth threading.');
        }
      } else if (s.sensorType === 'pressure_seismic') {
        physicsModPct = loadRatio <= 4.5 ? 14 : 2;
        physicsLabel = `Load-Spreading Plank Bridge / Damped Isolation (${s.operatorMassKg} kg)`;
      }
    } else if (s.method === 'wiring_eol_bridge') {
      physicsModPct = -Math.round(sup.wireDiffAdd * 5.5);
      physicsLabel = `Loop Tap & Impedance Match (${sup.key.replace(/_/g, ' ')})`;
    } else if (s.method === 'video_loop_inject') {
      physicsModPct = sup.blocksCoaxLoop ? -14 : 10;
      physicsLabel = sup.blocksCoaxLoop ? 'Encrypted PoE Stream Interception & Replay' : 'Analog Coax / Unencrypted Frame Loop Tap';
    } else if (s.method === 'jam_power_cut') {
      if (s.supervision === 'wireless_supervised') {
        physicsModPct = -16;
        physicsLabel = 'RF Band Jamming vs. Heartbeat Jam-Detect (-16%)';
        warnings.push('Wireless sensor runs active RF heartbeat supervision — jamming risks triggering an immediate tamper/jam alert!');
      } else {
        physicsModPct = 22;
        physicsLabel = 'Mains Breaker Cut (No Battery UPS Backup)';
      }
    }
  }

  const reconBonus = (s.mappedRecon && !method.isRecon) ? 14 : 0;
  const stressPen = s.underFire ? -15 : 0;
  const rawChance = 54 + (effSkill - sensor.baseDiff) * 7.8 + method.baseModPct + tool.modPct + physicsModPct + reconBonus + stressPen;
  const chancePct = blockedReason ? 0 : Math.round(clamp(rawChance, 5, 97));

  if (physicsModPct !== 0) factors.push(`Physics ${physicsModPct > 0 ? '+' : ''}${physicsModPct}%`);
  if (tool.modPct !== 0) factors.push(`Kit ${tool.modPct > 0 ? '+' : ''}${tool.modPct}%`);
  if (reconBonus > 0) factors.push('Mapped +14%');
  if (stressPen < 0) factors.push('Under Fire -15%');

  // Conditional alarm trip risk if a roll fails (higher on tamper switches, jam-detect, or invasive wiring)
  const rawFailTrip = (28 + sup.tamperRiskAdd + (s.underFire ? 10 : 0) + (s.method === 'jam_power_cut' && sup.jamDetect ? 35 : 0)) * method.alarmMult;
  const failAlarmRiskPct = blockedReason ? 0 : Math.round(clamp(rawFailTrip, 4, 96));

  // Unconditional per-attempt alarm trip probability (useful summary for GM)
  const netTripRiskPct = blockedReason ? 0 : Math.round(clamp(((100 - chancePct) * failAlarmRiskPct) / 100, 1, 95));

  let verdict = 'Viable Bypass';
  let verdictTone = 'ok';
  if (s.alarmTriggered) {
    verdict = `ALARM TRIPPED (${alarm.shortLabel})`;
    verdictTone = 'danger';
  } else if (s.bypassed) {
    verdict = 'SENSOR BYPASSED — CLEAR';
    verdictTone = 'ok';
  } else if (blockedReason) {
    verdict = 'BLOCKED — HARDWARE GATE';
    verdictTone = 'danger';
  } else if (chancePct < 42 || netTripRiskPct >= 38) {
    verdict = 'High Trip Hazard';
    verdictTone = 'danger';
  } else if (chancePct < 68) {
    verdict = 'Tricky — Recon Advised';
    verdictTone = 'warn';
  }

  return {
    state: s,
    effSkill: round1(effSkill),
    blockedReason,
    chancePct,
    failAlarmRiskPct,
    netTripRiskPct,
    stepSec: method.stepSec,
    progressGainPct: method.progressGain,
    deltaTC,
    crossingTimeSec,
    sweepMarginSec,
    angularVelDegSec,
    loadRatio,
    physicsLabel,
    factors,
    warnings,
    verdict,
    verdictTone
  };
}

/**
 * Execute one Security Bypass attempt (d100 <= chancePct), updating cumulative progress,
 * recon mapping, bypass completion, or alarm trip state.
 */
export function applySecurityBypassRoll(rawState, rawRoll = null, rng = Math.random) {
  const ev = evaluateSecurityBypassScenario(rawState);
  const next = Object.assign({}, ev.state);

  if (ev.blockedReason) {
    const outcome = {
      blocked: true,
      success: false,
      alarmTripped: false,
      roll: null,
      chancePct: 0,
      summary: `BLOCKED: ${ev.blockedReason}`
    };
    next.lastRollOutcome = outcome;
    return { state: normalizeSecurityBypassState(next), evalRes: ev, outcome };
  }

  const hasCustom = rawRoll !== null && rawRoll !== '' && Number.isFinite(Number(rawRoll)) && Number(rawRoll) >= 1 && Number(rawRoll) <= 100;
  const roll = hasCustom ? Math.round(Number(rawRoll)) : (Math.floor((rng || Math.random)() * 100) + 1);
  const method = SEC_BYPASS_METHODS[next.method];
  const alarm = SEC_ALARM_MODES[next.alarmMode];

  const critSuccess = roll <= Math.max(4, Math.round(ev.chancePct * 0.16));
  const success = roll <= ev.chancePct;
  next.attempts += 1;
  next.elapsedSec += ev.stepSec;

  let alarmTripped = false;
  let detail = '';

  if (method.isRecon) {
    if (success) {
      next.mappedRecon = true;
      next.bypassProgressPct = Math.min(90, next.bypassProgressPct + (critSuccess ? 35 : 25));
      detail = `Sensor envelope, blind spots & supervision mapped cleanly (+14% bonus unlocked on bypass).`;
    } else if (roll >= 96) {
      alarmTripped = true;
      next.alarmTriggered = true;
      detail = `CRITICAL RECON SLIP — tripped tamper/sensor during scan! ${alarm.label} activated!`;
    } else {
      detail = `Inconclusive scan — no alarm tripped, retry recon or switch approach.`;
    }
  } else if (success) {
    const gain = critSuccess ? 100 : method.progressGain;
    next.bypassProgressPct = Math.min(100, next.bypassProgressPct + gain);
    if (next.bypassProgressPct >= 100) {
      next.bypassed = true;
      detail = `${next.targetName} cleanly bypassed via ${method.label.split(' (')[0]} (${ev.stepSec}s). Passage clear!`;
    } else {
      detail = `Partial tap/prep complete (${next.bypassProgressPct}% progress, ${ev.stepSec}s) — one more step completes silent bypass.`;
    }
  } else {
    // Failed attempt: evaluate alarm trigger vs recoverable close-call abort
    const tripThreshold = Math.min(99, ev.chancePct + Math.round(((100 - ev.chancePct) * (100 - ev.failAlarmRiskPct)) / 100));
    if (roll > tripThreshold || roll >= 95) {
      alarmTripped = true;
      next.alarmTriggered = true;
      detail = alarm.isSilent
        ? `SILENT ALARM TRIPPED (${alarm.label}) — security dispatch alerted without audible warning!`
        : `ALARM TRIGGERED — ${alarm.label} blaring!`;
    } else {
      detail = `Close call — aborted step before tripping sensor (${ev.stepSec}s lost; ${next.bypassProgressPct}% progress held).`;
    }
  }

  const tag = alarmTripped
    ? 'ALARM TRIPPED'
    : critSuccess
      ? 'CRIT BYPASS'
      : success
        ? (next.bypassed ? 'BYPASSED' : 'PROGRESS')
        : 'ABORTED / MISS';

  const outcome = {
    blocked: false,
    success,
    critSuccess,
    alarmTripped,
    roll,
    isAuto: !hasCustom,
    chancePct: ev.chancePct,
    summary: `${tag} (${hasCustom ? 'Roll' : 'Auto'} ${roll} ${success ? '≤' : '>'} ${ev.chancePct}%) — ${detail}`
  };
  next.lastRollOutcome = outcome;

  return { state: normalizeSecurityBypassState(next), evalRes: ev, outcome };
}
