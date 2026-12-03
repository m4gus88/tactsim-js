/**
 * Standalone Vehicle Hotwiring, Steering Lock & Electronic Ignition Bypass Solver (zero DOM).
 * Models multi-gate vehicle security across eras (pre-1970 mechanicals, VATS resistor keys,
 * 1996-2012 RF transponders, 2012-2019 smart push-to-start CAN systems, and 2020+ SGW/UWB/CAN-FD),
 * steering column locks, alarm acoustics (dB @ 1 m), RF relay attenuation, fuse/lockout setbacks,
 * and multi-band tabletop d100 attempt resolution.
 */

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

export const HOTWIRE_IMMO_PRESETS = {
  none: {
    key: 'none',
    label: 'None (Direct Electrical Ignition)',
    baseDiff: 1.6,
    baseTimeSec: 22,
    lockoutSec: 0
  },
  resistor_vats: {
    key: 'resistor_vats',
    label: 'Analog Resistor Key (Late 80s–90s VATS)',
    baseDiff: 4.1,
    baseTimeSec: 65,
    lockoutSec: 210
  },
  rf_transponder: {
    key: 'rf_transponder',
    label: 'RF Transponder Chip (1996–2012)',
    baseDiff: 5.6,
    baseTimeSec: 95,
    lockoutSec: 180
  },
  smart_can: {
    key: 'smart_can',
    label: 'Push-to-Start Crypto / Unsegmented CAN (2012–2019)',
    baseDiff: 6.8,
    baseTimeSec: 80,
    lockoutSec: 240
  },
  hardened_uwb_sgw: {
    key: 'hardened_uwb_sgw',
    label: 'Hardened SGW + Auth CAN-FD + UWB (2020+)',
    baseDiff: 9.2,
    baseTimeSec: 240,
    lockoutSec: 600
  }
};

export const HOTWIRE_STEERING_PRESETS = {
  none: {
    key: 'none',
    label: 'None (Free Wheel / Toggle Start)',
    diffAdd: 0.0,
    timeAddSec: 0,
    breakNoiseDb: 0,
    requiresMechanicalBreak: false
  },
  mech_pin: {
    key: 'mech_pin',
    label: 'Mechanical Steering Column Lock Pin',
    diffAdd: 0.9,
    timeAddSec: 18,
    breakNoiseDb: 88,
    requiresMechanicalBreak: true
  },
  mech_club: {
    key: 'mech_club',
    label: 'Mechanical Pin + Steel Wheel Bar ("Club")',
    diffAdd: 1.8,
    timeAddSec: 45,
    breakNoiseDb: 94,
    requiresMechanicalBreak: true
  },
  escl_elec: {
    key: 'escl_elec',
    label: 'Electronic Steering Lock (ESCL — Releases w/ Auth)',
    diffAdd: 0.35,
    timeAddSec: 5,
    breakNoiseDb: 0,
    requiresMechanicalBreak: false
  }
};

export const HOTWIRE_SHROUD_PRESETS = {
  exposed: {
    key: 'exposed',
    label: 'Exposed Harness / Open Under-Dash',
    diffAdd: -0.45,
    timeMult: 0.72,
    noiseAddDb: -4
  },
  plastic: {
    key: 'plastic',
    label: 'Standard Plastic Shroud (Clips / Screws)',
    diffAdd: 0.25,
    timeMult: 1.0,
    noiseAddDb: 4
  },
  armored: {
    key: 'armored',
    label: 'Armored Column / Shear-Head Bolts',
    diffAdd: 1.45,
    timeMult: 1.55,
    noiseAddDb: 12
  }
};

export const HOTWIRE_WIRING_PRESETS = {
  color_coded: {
    key: 'color_coded',
    label: 'Standard Color-Coded Loom',
    diffAdd: 0.0,
    timeMult: 1.0,
    fuseRiskAdd: 0.0
  },
  monochrome: {
    key: 'monochrome',
    label: 'Monochrome / Unmarked / Multiplexed',
    diffAdd: 1.15,
    timeMult: 1.38,
    fuseRiskAdd: 0.08
  },
  corroded: {
    key: 'corroded',
    label: 'Corroded / Brittle / Patched Loom',
    diffAdd: 0.85,
    timeMult: 1.25,
    fuseRiskAdd: 0.12
  }
};

export const HOTWIRE_ALARM_PRESETS = {
  none: {
    key: 'none',
    label: 'None',
    tripBase: 0,
    alarmDb: 0,
    diffAdd: 0
  },
  factory_horn: {
    key: 'factory_horn',
    label: 'Factory Perimeter & Ignition Horn (112 dB)',
    tripBase: 0.24,
    alarmDb: 112,
    diffAdd: 0.45
  },
  tilt_backup: {
    key: 'tilt_backup',
    label: 'Tilt / Glass + Self-Powered Siren (118 dB)',
    tripBase: 0.40,
    alarmDb: 118,
    diffAdd: 0.95
  }
};

export const HOTWIRE_VEHICLE_PRESETS = {
  custom: { key: 'custom', label: 'Custom / AI-Filled Vehicle' },
  military_utility: {
    key: 'military_utility',
    label: 'Military Utility / HMMWV / Tractor (Toggle, 24V)',
    vehicleName: 'Military Utility / Tractor (Toggle Start)',
    immobilizer: 'none',
    steeringLock: 'none',
    shroudAccess: 'exposed',
    wiringCondition: 'color_coded',
    alarmType: 'none',
    hiddenKillSwitch: false,
    telematicsGps: false,
    notes: 'Direct toggle/push-button ignition with exposed loom, no column lock, and no electronic immobilizer.'
  },
  classic_pre70: {
    key: 'classic_pre70',
    label: 'Classic Car / Pickup (Pre-1970, No Column Lock)',
    vehicleName: 'Pre-1970 Classic Mechanical Vehicle',
    immobilizer: 'none',
    steeringLock: 'none',
    shroudAccess: 'exposed',
    wiringCondition: 'color_coded',
    alarmType: 'none',
    hiddenKillSwitch: false,
    telematicsGps: false,
    notes: 'Pre-1969 dash ignition cylinder without steering lock; BAT/IGN/CRANK terminals easily accessible.'
  },
  retro_70s_90s: {
    key: 'retro_70s_90s',
    label: '1970s–1994 Mechanical Car / Van (+ Steering Lock)',
    vehicleName: '1970s–1994 Mechanical Ignition Vehicle',
    immobilizer: 'none',
    steeringLock: 'mech_pin',
    shroudAccess: 'plastic',
    wiringCondition: 'color_coded',
    alarmType: 'none',
    hiddenKillSwitch: false,
    telematicsGps: false,
    notes: 'No electronic immobilizer, but steering column lock pin must be pulled or sheared to steer.'
  },
  budget_unprotected: {
    key: 'budget_unprotected',
    label: 'Unprotected Switch-Slot Trim (No Factory Immo)',
    vehicleName: 'Unprotected Key-Turn Trim (No Immo)',
    immobilizer: 'none',
    steeringLock: 'mech_pin',
    shroudAccess: 'plastic',
    wiringCondition: 'monochrome',
    alarmType: 'factory_horn',
    hiddenKillSwitch: false,
    telematicsGps: false,
    notes: 'Lacks factory RF immobilizer; popping plastic shroud exposes mechanical ignition switch shaft.'
  },
  analog_vats: {
    key: 'analog_vats',
    label: 'Late 80s–90s Analog Resistor Key (GM VATS)',
    vehicleName: '1990s Analog Resistor-Key Vehicle (VATS)',
    immobilizer: 'resistor_vats',
    steeringLock: 'mech_pin',
    shroudAccess: 'plastic',
    wiringCondition: 'color_coded',
    alarmType: 'factory_horn',
    hiddenKillSwitch: false,
    telematicsGps: false,
    notes: 'BCM verifies one of 15 fixed key-blade resistor values; wrong probe triggers ~3.5 min fuel/starter lockout.'
  },
  transponder_00s: {
    key: 'transponder_00s',
    label: '1996–2012 RF Transponder Sedan / SUV',
    vehicleName: '1996–2012 RF Transponder Vehicle',
    immobilizer: 'rf_transponder',
    steeringLock: 'mech_pin',
    shroudAccess: 'plastic',
    wiringCondition: 'monochrome',
    alarmType: 'factory_horn',
    hiddenKillSwitch: false,
    telematicsGps: false,
    notes: 'Passive RFID chip in key head; wire-twisting cranks and stalls. Requires OBD programming or ECU swap + steering lock defeat.'
  },
  push_start_10s: {
    key: 'push_start_10s',
    label: '2012–2019 Push-to-Start / Smart Key (Unseg. CAN)',
    vehicleName: '2012–2019 Smart Key Push-to-Start',
    immobilizer: 'smart_can',
    steeringLock: 'escl_elec',
    shroudAccess: 'armored',
    wiringCondition: 'monochrome',
    alarmType: 'factory_horn',
    hiddenKillSwitch: false,
    telematicsGps: true,
    notes: 'Rolling crypto fob + electronic steering lock; vulnerable to RF keyless relay, OBD key programming, or unencrypted CAN injection.'
  },
  hardened_20s: {
    key: 'hardened_20s',
    label: '2020+ Hardened Vehicle (SGW + Auth CAN-FD + UWB)',
    vehicleName: '2020+ Hardened SGW / UWB Vehicle',
    immobilizer: 'hardened_uwb_sgw',
    steeringLock: 'escl_elec',
    shroudAccess: 'armored',
    wiringCondition: 'monochrome',
    alarmType: 'tilt_backup',
    hiddenKillSwitch: false,
    telematicsGps: true,
    notes: 'UWB time-of-flight defeats RF relay; Security Gateway blocks OBD writes; MAC-authenticated CAN-FD blocks exterior injection.'
  }
};

export const HOTWIRE_METHOD_PRESETS = {
  wire_twist: {
    key: 'wire_twist',
    label: 'Direct Wire-Twist / Harness Jump',
    baseNoiseDb: 38,
    timeMult: 1.0,
    alarmMult: 1.0,
    fuseBase: 0.14,
    clearsMechSteering: false,
    electricalOnly: true
  },
  switch_pop: {
    key: 'switch_pop',
    label: 'Shroud Pop & Ignition Switch Turn',
    baseNoiseDb: 58,
    timeMult: 0.68,
    alarmMult: 1.15,
    fuseBase: 0.03,
    clearsMechSteering: true,
    electricalOnly: false
  },
  slide_hammer: {
    key: 'slide_hammer',
    label: 'Slide Hammer / Cylinder Pull & Column Break',
    baseNoiseDb: 91,
    timeMult: 0.62,
    alarmMult: 1.55,
    fuseBase: 0.02,
    clearsMechSteering: true,
    electricalOnly: false
  },
  resistor_probe: {
    key: 'resistor_probe',
    label: 'Multimeter & Resistor-Bridge Bypass (VATS)',
    baseNoiseDb: 34,
    timeMult: 1.12,
    alarmMult: 0.85,
    fuseBase: 0.06,
    clearsMechSteering: false,
    electricalOnly: true
  },
  obd_programmer: {
    key: 'obd_programmer',
    label: 'OBD-II Key Programmer / Diagnostic Bypass',
    baseNoiseDb: 28,
    timeMult: 1.18,
    alarmMult: 0.72,
    fuseBase: 0.01,
    clearsMechSteering: false,
    electricalOnly: false
  },
  can_inject: {
    key: 'can_inject',
    label: 'Exterior CAN-Bus Injector (Headlight / Bumper Tap)',
    baseNoiseDb: 42,
    timeMult: 0.82,
    alarmMult: 0.55,
    fuseBase: 0.03,
    clearsMechSteering: false,
    electricalOnly: false
  },
  rf_relay: {
    key: 'rf_relay',
    label: 'Dual-Unit RF Keyless Relay Attack',
    baseNoiseDb: 22,
    timeMult: 0.34,
    alarmMult: 0.18,
    fuseBase: 0.0,
    clearsMechSteering: false,
    electricalOnly: false
  },
  ecu_swap: {
    key: 'ecu_swap',
    label: 'Pre-Flashed "Immo-Off" ECU / BCM Module Swap',
    baseNoiseDb: 52,
    timeMult: 2.1,
    alarmMult: 1.15,
    fuseBase: 0.05,
    clearsMechSteering: false,
    electricalOnly: false
  }
};

export const HOTWIRE_TOOL_PRESETS = {
  improvised: {
    key: 'improvised',
    label: 'Improvised (Knife, Paperclip, Flathead)',
    skillMod: -1.4,
    timeMult: 1.45,
    fuseMult: 1.75,
    noiseAddDb: 5,
    tier: 1
  },
  mechanic: {
    key: 'mechanic',
    label: 'Auto Mechanic Kit (Multimeter, Strippers, Puller)',
    skillMod: 0.35,
    timeMult: 0.96,
    fuseMult: 0.65,
    noiseAddDb: 0,
    tier: 2
  },
  pro_elec: {
    key: 'pro_elec',
    label: 'Pro Auto-Locksmith / OBD + CAN + RF Rig',
    skillMod: 1.15,
    timeMult: 0.82,
    fuseMult: 0.45,
    noiseAddDb: -3,
    tier: 3
  }
};

export const HOTWIRE_TEMPO_PRESETS = {
  careful: {
    key: 'careful',
    label: 'Careful / Covert (-6 dB, Low Fault Risk)',
    skillMod: 0.45,
    timeMult: 1.55,
    noiseAddDb: -6,
    alarmMult: 0.72,
    faultMult: 0.65
  },
  standard: {
    key: 'standard',
    label: 'Standard Working Pace',
    skillMod: 0.0,
    timeMult: 1.0,
    noiseAddDb: 0,
    alarmMult: 1.0,
    faultMult: 1.0
  },
  rushed: {
    key: 'rushed',
    label: 'Rushed / Smash-and-Go (+8 dB, High Fault Risk)',
    skillMod: -1.15,
    timeMult: 0.62,
    noiseAddDb: 8,
    alarmMult: 1.50,
    faultMult: 1.70
  }
};

export const HOTWIRE_LIGHT_PRESETS = {
  daylight: {
    key: 'daylight',
    label: 'Daylight / Clear Cabin View',
    skillMod: 0.0,
    timeMult: 1.0,
    fuseMult: 1.0
  },
  dome_penlight: {
    key: 'dome_penlight',
    label: 'Penlight / Headlamp / Dim Streetlight',
    skillMod: -0.45,
    timeMult: 1.16,
    fuseMult: 1.20
  },
  dark_footwell: {
    key: 'dark_footwell',
    label: 'Pitch-Dark Footwell (By Touch Only)',
    skillMod: -1.85,
    timeMult: 1.65,
    fuseMult: 1.85
  }
};

export const HOTWIRE_STRESS_PRESETS = {
  calm: {
    key: 'calm',
    label: 'Calm / Unhurried',
    skillMod: 0.0,
    timeMult: 1.0,
    faultMult: 1.0
  },
  watched: {
    key: 'watched',
    label: 'Time Pressure / Patrols Nearby',
    skillMod: -0.65,
    timeMult: 1.14,
    faultMult: 1.25
  },
  adrenaline: {
    key: 'adrenaline',
    label: 'Under Fire / Adrenaline Shakes',
    skillMod: -1.75,
    timeMult: 1.45,
    faultMult: 1.75
  },
  one_hand: {
    key: 'one_hand',
    label: 'Injured / Single-Handed / Cramped Cab',
    skillMod: -2.2,
    timeMult: 1.85,
    faultMult: 1.65
  }
};

export const HOTWIRE_FOB_BARRIER_PRESETS = {
  open_air: { key: 'open_air', label: 'Open Air / Pocket / Glass', maxRangeM: 28, diffAdd: 0.0 },
  wood_wall: { key: 'wood_wall', label: 'Wood Frame / Drywall Interior', maxRangeM: 18, diffAdd: 0.65 },
  masonry: { key: 'masonry', label: 'Brick / Concrete Exterior Wall', maxRangeM: 10, diffAdd: 1.55 }
};

export const HOTWIRE_FOB_STATE_PRESETS = {
  active: { key: 'active', label: 'Active Proximity Fob (Awake)' },
  motion_sleep: { key: 'motion_sleep', label: 'Motion-Sensor Sleep (Idle > 3 min)' },
  faraday: { key: 'faraday', label: 'Faraday Pouch / Metal Shielded' }
};

export function createDefaultHotwiringState() {
  return {
    vehiclePreset: 'retro_70s_90s',
    vehicleName: '1970s–1994 Mechanical Ignition Vehicle',
    immobilizer: 'none',
    steeringLock: 'mech_pin',
    shroudAccess: 'plastic',
    wiringCondition: 'color_coded',
    alarmType: 'none',
    hiddenKillSwitch: false,
    telematicsGps: false,
    notes: HOTWIRE_VEHICLE_PRESETS.retro_70s_90s.notes,
    method: 'wire_twist',
    toolQuality: 'mechanic',
    operatorSkill: 6,
    attemptWindowSec: 30,
    tempo: 'standard',
    lighting: 'dome_penlight',
    stress: 'calm',
    fobDistanceM: 8,
    fobBarrier: 'wood_wall',
    fobState: 'active',
    progressPct: 0,
    attempts: 0,
    elapsedTotalSec: 0,
    steeringCleared: false,
    alarmTripped: false,
    alarmDisarmed: false,
    fuseBlown: false,
    lockoutSec: 0,
    started: false,
    driveable: false,
    noRestartWarn: false,
    d100Roll: null,
    lastRollOutcome: null
  };
}

export function normalizeHotwiringState(raw) {
  const def = createDefaultHotwiringState();
  const s = raw && typeof raw === 'object' ? raw : {};
  const steeringLock = HOTWIRE_STEERING_PRESETS[s.steeringLock] ? s.steeringLock : def.steeringLock;
  const steeringCleared = steeringLock === 'none' ? true : Boolean(s.steeringCleared);
  return {
    vehiclePreset: HOTWIRE_VEHICLE_PRESETS[s.vehiclePreset] ? s.vehiclePreset : def.vehiclePreset,
    vehicleName: typeof s.vehicleName === 'string' && s.vehicleName.trim() ? s.vehicleName.trim() : def.vehicleName,
    immobilizer: HOTWIRE_IMMO_PRESETS[s.immobilizer] ? s.immobilizer : def.immobilizer,
    steeringLock,
    shroudAccess: HOTWIRE_SHROUD_PRESETS[s.shroudAccess] ? s.shroudAccess : def.shroudAccess,
    wiringCondition: HOTWIRE_WIRING_PRESETS[s.wiringCondition] ? s.wiringCondition : def.wiringCondition,
    alarmType: HOTWIRE_ALARM_PRESETS[s.alarmType] ? s.alarmType : def.alarmType,
    hiddenKillSwitch: Boolean(s.hiddenKillSwitch),
    telematicsGps: Boolean(s.telematicsGps),
    notes: typeof s.notes === 'string' ? s.notes.trim() : '',
    method: HOTWIRE_METHOD_PRESETS[s.method] ? s.method : def.method,
    toolQuality: HOTWIRE_TOOL_PRESETS[s.toolQuality] ? s.toolQuality : def.toolQuality,
    operatorSkill: Number.isFinite(Number(s.operatorSkill)) ? clamp(Number(s.operatorSkill), 1, 10) : def.operatorSkill,
    attemptWindowSec: Number.isFinite(Number(s.attemptWindowSec)) ? clamp(Number(s.attemptWindowSec), 5, 600) : def.attemptWindowSec,
    tempo: HOTWIRE_TEMPO_PRESETS[s.tempo] ? s.tempo : def.tempo,
    lighting: HOTWIRE_LIGHT_PRESETS[s.lighting] ? s.lighting : def.lighting,
    stress: HOTWIRE_STRESS_PRESETS[s.stress] ? s.stress : def.stress,
    fobDistanceM: Number.isFinite(Number(s.fobDistanceM)) ? clamp(Number(s.fobDistanceM), 0.5, 80) : def.fobDistanceM,
    fobBarrier: HOTWIRE_FOB_BARRIER_PRESETS[s.fobBarrier] ? s.fobBarrier : def.fobBarrier,
    fobState: HOTWIRE_FOB_STATE_PRESETS[s.fobState] ? s.fobState : def.fobState,
    progressPct: Number.isFinite(Number(s.progressPct)) ? clamp(Math.round(Number(s.progressPct)), 0, 100) : 0,
    attempts: Number.isFinite(Number(s.attempts)) ? Math.max(0, Math.round(Number(s.attempts))) : 0,
    elapsedTotalSec: Number.isFinite(Number(s.elapsedTotalSec)) ? Math.max(0, Math.round(Number(s.elapsedTotalSec) * 10) / 10) : 0,
    steeringCleared,
    alarmTripped: Boolean(s.alarmTripped),
    alarmDisarmed: Boolean(s.alarmDisarmed),
    fuseBlown: Boolean(s.fuseBlown),
    lockoutSec: Number.isFinite(Number(s.lockoutSec)) ? Math.max(0, Math.round(Number(s.lockoutSec))) : 0,
    started: Boolean(s.started),
    driveable: Boolean(s.driveable),
    noRestartWarn: Boolean(s.noRestartWarn),
    d100Roll: s.d100Roll === null || s.d100Roll === '' || s.d100Roll === undefined
      ? null
      : (Number.isFinite(Number(s.d100Roll)) ? clamp(Math.round(Number(s.d100Roll)), 1, 100) : null),
    lastRollOutcome: s.lastRollOutcome && typeof s.lastRollOutcome === 'object' ? s.lastRollOutcome : null
  };
}

function checkHotwireCompatibility(s) {
  const toolSpec = HOTWIRE_TOOL_PRESETS[s.toolQuality] || HOTWIRE_TOOL_PRESETS.mechanic;
  const steerSpec = HOTWIRE_STEERING_PRESETS[s.steeringLock] || HOTWIRE_STEERING_PRESETS.none;
  const barrierSpec = HOTWIRE_FOB_BARRIER_PRESETS[s.fobBarrier] || HOTWIRE_FOB_BARRIER_PRESETS.wood_wall;

  if (s.fuseBlown) {
    return {
      ok: false,
      reason: 'Main ignition/starter fusible link is blown — bridge or replace fuse before cranking.'
    };
  }
  if (s.lockoutSec > 0) {
    return {
      ok: false,
      reason: `ECU / Immobilizer lockout active (${s.lockoutSec}s remaining) — wait cooldown or swap ECU.`
    };
  }

  // If the engine is already started and only the mechanical steering lock remains, allow breaking it!
  if (s.started && !s.steeringCleared && steerSpec.requiresMechanicalBreak) {
    if (s.method === 'rf_relay' || s.method === 'obd_programmer' || s.method === 'can_inject' || s.method === 'wire_twist' || s.method === 'resistor_probe') {
      return {
        ok: false,
        reason: 'Engine is running, but mechanical steering lock is engaged — switch to Slide Hammer or Shroud Pop to free wheel.'
      };
    }
    return {
      ok: true,
      mode: 'steering_only',
      diffMod: 0.0,
      effMult: 1.0,
      note: 'Final gate: breaking mechanical steering column lock so vehicle can steer.'
    };
  }

  // Method vs Immobilizer & Tool hardware gates
  if (s.method === 'wire_twist' || s.method === 'switch_pop' || s.method === 'slide_hammer') {
    if (s.immobilizer === 'rf_transponder' || s.immobilizer === 'smart_can' || s.immobilizer === 'hardened_uwb_sgw') {
      return {
        ok: false,
        reason: 'Blocked by Electronic Immobilizer — engine will crank 1–2s then ECU cuts fuel/spark. Use OBD Programmer, CAN Injector, RF Relay, or ECU Swap.'
      };
    }
    if (s.immobilizer === 'resistor_vats' && s.method !== 'slide_hammer') {
      return {
        ok: false,
        reason: 'Analog VATS resistor check blocks plain wire-twist — use Resistor-Bridge Bypass (or OBD/ECU swap).'
      };
    }
    if (s.immobilizer === 'resistor_vats' && s.method === 'slide_hammer') {
      return {
        ok: false,
        reason: 'Pulling cylinder destroys mechanical lock, but VATS resistor sensor still kills fuel injectors — pair with Resistor-Bridge Bypass.'
      };
    }
    if (s.method === 'slide_hammer' && toolSpec.tier < 2) {
      return {
        ok: false,
        reason: 'Slide-hammer cylinder pull requires at least Auto Mechanic tools (heavy puller / dent hammer).'
      };
    }
    if (s.method === 'switch_pop' && s.shroudAccess === 'armored') {
      return {
        ok: false,
        reason: 'Armored steel column shroud prevents simple plastic-shroud pop; use Slide Hammer or direct harness access.'
      };
    }
    return {
      ok: true,
      mode: 'full',
      diffMod: s.method === 'switch_pop' ? -0.6 : 0.0,
      effMult: 1.0,
      note: s.method === 'wire_twist' && steerSpec.requiresMechanicalBreak && !s.steeringCleared
        ? 'Wire-twist starts engine, but mechanical steering lock must also be broken/cleared to steer.'
        : ''
    };
  }

  if (s.method === 'resistor_probe') {
    if (s.immobilizer === 'rf_transponder' || s.immobilizer === 'smart_can' || s.immobilizer === 'hardened_uwb_sgw') {
      return {
        ok: false,
        reason: 'Digital RF/crypto immobilizer cannot be bridged with passive resistors — requires OBD, CAN, RF Relay, or ECU Swap.'
      };
    }
    if (toolSpec.tier < 2) {
      return {
        ok: false,
        reason: 'VATS resistance probing requires a multimeter and resistor assortment (Mechanic or Pro kit).'
      };
    }
    return {
      ok: true,
      mode: 'full',
      diffMod: s.immobilizer === 'resistor_vats' ? -0.3 : 0.2,
      effMult: 1.0,
      note: s.immobilizer === 'resistor_vats'
        ? 'Probing VATS resistance ladder & bridging BCM sense wires.'
        : 'Using multimeter to map BAT/IGN/CRANK circuits cleanly.'
    };
  }

  if (s.method === 'obd_programmer') {
    if (s.immobilizer === 'none' || s.immobilizer === 'resistor_vats') {
      return {
        ok: false,
        reason: 'Pre-OBD-II / non-transponder vehicle has no programmable digital immobilizer — use Wire-Twist or Resistor Bypass.'
      };
    }
    if (toolSpec.tier < 3) {
      return {
        ok: false,
        reason: 'OBD-II key programming requires a Pro Auto-Locksmith / Diagnostic programmer tablet.'
      };
    }
    if (s.immobilizer === 'hardened_uwb_sgw') {
      return {
        ok: true,
        mode: 'full',
        diffMod: 2.0,
        effMult: 0.45,
        note: 'Security Gateway (SGW) firewall active — must bypass gateway behind dash & extract rolling PIN.'
      };
    }
    return {
      ok: true,
      mode: 'full',
      diffMod: -0.4,
      effMult: 1.05,
      note: steerSpec.requiresMechanicalBreak && !s.steeringCleared
        ? 'OBD programs immobilizer auth, but mechanical steering lock pin still needs mechanical defeat.'
        : 'OBD-II session registers emulator/blank key and releases electronic steering lock.'
    };
  }

  if (s.method === 'can_inject') {
    if (s.immobilizer === 'none' || s.immobilizer === 'resistor_vats') {
      return {
        ok: false,
        reason: 'Vehicle lacks a CAN-bus ignition/BCM network — use electrical wire-twist instead.'
      };
    }
    if (s.immobilizer === 'rf_transponder') {
      return {
        ok: false,
        reason: '1st/2nd-gen RF transponder vehicles rarely expose an unsegmented ignition CAN bus externally — use OBD Programmer or ECU Swap.'
      };
    }
    if (s.immobilizer === 'hardened_uwb_sgw') {
      return {
        ok: false,
        reason: 'Blocked by MAC-authenticated CAN-FD & segmented gateway — forged bus frames are rejected.'
      };
    }
    if (toolSpec.tier < 3) {
      return {
        ok: false,
        reason: 'CAN-bus frame injection requires a specialized Pro CAN injector rig.'
      };
    }
    return {
      ok: true,
      mode: 'full',
      diffMod: -0.5,
      effMult: 1.1,
      note: 'Tapping exterior headlight/bumper CAN harness to unlock doors, release ESCL, and authorize start.'
    };
  }

  if (s.method === 'rf_relay') {
    if (s.immobilizer !== 'smart_can' && s.immobilizer !== 'hardened_uwb_sgw') {
      return {
        ok: false,
        reason: 'RF Keyless Relay only applies to Passive Keyless Entry (push-to-start) smart-key vehicles.'
      };
    }
    if (s.immobilizer === 'hardened_uwb_sgw') {
      return {
        ok: false,
        reason: 'Blocked by Ultra-Wideband (UWB) Time-of-Flight ranging — key measures nanosecond radio travel time and rejects relayed signal.'
      };
    }
    if (toolSpec.tier < 3) {
      return {
        ok: false,
        reason: 'Requires a paired Pro LF/UHF RF relay unit (2 operators or staged booster).'
      };
    }
    if (s.fobState === 'motion_sleep') {
      return {
        ok: false,
        reason: 'Key fob accelerometer entered sleep mode after sitting still — no LF wake response to relay.'
      };
    }
    if (s.fobState === 'faraday') {
      return {
        ok: false,
        reason: 'Key fob is inside a Faraday pouch/metal tin — RF signal attenuated below noise floor.'
      };
    }
    if (s.fobDistanceM > barrierSpec.maxRangeM) {
      return {
        ok: false,
        reason: `Key fob (${s.fobDistanceM} m through ${barrierSpec.label.split(' /')[0]}) exceeds relay link ceiling (~${barrierSpec.maxRangeM} m).`
      };
    }
    const rangeRatio = s.fobDistanceM / Math.max(1, barrierSpec.maxRangeM);
    return {
      ok: true,
      mode: 'full',
      diffMod: barrierSpec.diffAdd + rangeRatio * 1.6 - 1.2,
      effMult: clamp(1.3 - rangeRatio * 0.45, 0.55, 1.3),
      note: `Relaying PKE handshake (${s.fobDistanceM} m / ${barrierSpec.maxRangeM} m max). Warning: engine cannot restart if shut off!`
    };
  }

  if (s.method === 'ecu_swap') {
    if (s.immobilizer === 'none') {
      return {
        ok: false,
        reason: 'No electronic immobilizer present — swapping ECU is unnecessary; use Wire-Twist or Switch Pop.'
      };
    }
    if (toolSpec.tier < 2) {
      return {
        ok: false,
        reason: 'Swapping an ECU/BCM requires at least Auto Mechanic tools (sockets, security Torx, spare flashed module).'
      };
    }
    return {
      ok: true,
      mode: 'full',
      diffMod: s.immobilizer === 'hardened_uwb_sgw' ? 0.6 : -0.6,
      effMult: 0.92,
      note: 'Requires under-hood access & matching pre-flashed "immo-off" ECU/BCM module.'
    };
  }

  return { ok: true, mode: 'full', diffMod: 0, effMult: 1.0, note: '' };
}

function describeNoiseReach(db1m) {
  if (db1m <= 28) return 'Nearly silent (inaudible past ~3–5 m)';
  if (db1m <= 45) return 'Quiet cabin work (audible ~8–15 m in quiet night)';
  if (db1m <= 65) return 'Plastic/metal snaps (audible ~25–50 m outdoors)';
  if (db1m <= 95) return 'Loud column/cylinder break (audible ~150–300 m!)';
  return 'BLARING ALARM HORN / SIREN (audible 500 m+!)';
}

export function evaluateHotwiringScenario(rawState) {
  const s = normalizeHotwiringState(rawState);
  const immoSpec = HOTWIRE_IMMO_PRESETS[s.immobilizer] || HOTWIRE_IMMO_PRESETS.none;
  const steerSpec = HOTWIRE_STEERING_PRESETS[s.steeringLock] || HOTWIRE_STEERING_PRESETS.none;
  const shroudSpec = HOTWIRE_SHROUD_PRESETS[s.shroudAccess] || HOTWIRE_SHROUD_PRESETS.plastic;
  const wireSpec = HOTWIRE_WIRING_PRESETS[s.wiringCondition] || HOTWIRE_WIRING_PRESETS.color_coded;
  const alarmSpec = HOTWIRE_ALARM_PRESETS[s.alarmType] || HOTWIRE_ALARM_PRESETS.none;
  const methodSpec = HOTWIRE_METHOD_PRESETS[s.method] || HOTWIRE_METHOD_PRESETS.wire_twist;
  const toolSpec = HOTWIRE_TOOL_PRESETS[s.toolQuality] || HOTWIRE_TOOL_PRESETS.mechanic;
  const tempoSpec = HOTWIRE_TEMPO_PRESETS[s.tempo] || HOTWIRE_TEMPO_PRESETS.standard;
  const lightSpec = HOTWIRE_LIGHT_PRESETS[s.lighting] || HOTWIRE_LIGHT_PRESETS.dome_penlight;
  const stressSpec = HOTWIRE_STRESS_PRESETS[s.stress] || HOTWIRE_STRESS_PRESETS.calm;

  const compat = checkHotwireCompatibility(s);

  const isSteeringOnly = compat.ok && compat.mode === 'steering_only';
  const workNoiseBase = isSteeringOnly
    ? Math.max(methodSpec.baseNoiseDb, steerSpec.breakNoiseDb)
    : methodSpec.baseNoiseDb + (s.method === 'rf_relay' ? 0 : shroudSpec.noiseAddDb) + toolSpec.noiseAddDb + tempoSpec.noiseAddDb;
  const activeNoiseDb = s.alarmTripped && alarmSpec.alarmDb > 0
    ? Math.max(alarmSpec.alarmDb, workNoiseBase)
    : Math.round(clamp(workNoiseBase, 18, 120));
  const audibleHint = describeNoiseReach(activeNoiseDb);

  if (!compat.ok) {
    return {
      state: s,
      compatible: false,
      incompatReason: compat.reason,
      successPct: 0,
      progressBandPct: 0,
      complicationPct: 0,
      alarmBandPct: 0,
      expectedTimeSec: 0,
      p90TimeSec: 0,
      noiseDb1m: activeNoiseDb,
      audibleHint,
      systemDifficulty: 0,
      effSkill: s.operatorSkill,
      steeringPending: steerSpec.requiresMechanicalBreak && !s.steeringCleared,
      verdictTitle: s.fuseBlown ? 'Fuse Blown' : s.lockoutSec > 0 ? 'Immo Lockout' : 'Blocked / Incompatible',
      verdictKind: 'hard',
      summaryNote: compat.reason
    };
  }

  // Lighting affects physical wiring / mechanical tasks much more than RF relay
  const lightSkillPenalty = s.method === 'rf_relay' ? lightSpec.skillMod * 0.2 : lightSpec.skillMod;
  const lightTimeMult = s.method === 'rf_relay' ? 1.0 : lightSpec.timeMult;

  const effSkill = clamp(
    s.operatorSkill + toolSpec.skillMod + tempoSpec.skillMod + lightSkillPenalty + stressSpec.skillMod,
    0.5,
    11.5
  );

  const killDiff = s.hiddenKillSwitch && !isSteeringOnly ? 1.35 : 0;
  const killTimeMult = s.hiddenKillSwitch && !isSteeringOnly ? 1.45 : 1.0;
  const steeringDiff = (!s.steeringCleared && steerSpec.requiresMechanicalBreak) ? steerSpec.diffAdd : 0;
  const alarmDiff = (alarmSpec.alarmDb > 0 && !s.alarmDisarmed && !s.alarmTripped) ? alarmSpec.diffAdd : 0;
  const wireDiff = (s.method === 'wire_twist' || s.method === 'resistor_probe' || s.method === 'can_inject') ? wireSpec.diffAdd : wireSpec.diffAdd * 0.35;
  const shroudDiff = (s.method === 'rf_relay') ? 0 : shroudSpec.diffAdd;

  const rawSysDiff = isSteeringOnly
    ? clamp(2.8 + steerSpec.diffAdd + shroudSpec.diffAdd * 0.6, 1.2, 9.5)
    : clamp(
      immoSpec.baseDiff + steeringDiff * 0.65 + shroudDiff + wireDiff + alarmDiff + killDiff + compat.diffMod,
      0.8,
      11.5
    );
  const sysDiff = Math.round(rawSysDiff * 10) / 10;

  const baseTime = isSteeringOnly
    ? Math.max(12, steerSpec.timeAddSec)
    : (immoSpec.baseTimeSec + (methodSpec.clearsMechSteering && !s.steeringCleared ? steerSpec.timeAddSec * 0.7 : 0));

  const diffGap = sysDiff - effSkill;
  const skillTimeMult = Math.exp(0.23 * clamp(diffGap, -5, 5));
  const fullExpectedSec = baseTime
    * methodSpec.timeMult
    * (s.method === 'rf_relay' ? 1.0 : shroudSpec.timeMult)
    * (s.method === 'wire_twist' || s.method === 'resistor_probe' ? wireSpec.timeMult : 1.0)
    * toolSpec.timeMult
    * tempoSpec.timeMult
    * lightTimeMult
    * stressSpec.timeMult
    * killTimeMult
    * skillTimeMult
    / Math.max(0.25, compat.effMult);

  const progressFactor = clamp(1 - (s.progressPct / 100) * 0.70, 0.22, 1.0);
  const expectedTimeSec = Math.round(clamp(fullExpectedSec * progressFactor, 2.0, 2400) * 10) / 10;
  const p90TimeSec = Math.round(expectedTimeSec * 2.1 * 10) / 10;

  const lambda = 1 / Math.max(1.5, expectedTimeSec);
  const pWindow = 1 - Math.exp(-lambda * s.attemptWindowSec);
  const pSkillCap = 1 / (1 + Math.exp(0.60 * (sysDiff - effSkill - 1.7)));
  const progBoost = s.progressPct * 0.18;
  const successPct = Math.round(clamp(pWindow * pSkillCap * 100 + progBoost, 1, 98));

  // Alarm trip probability (only if alarm active and not already tripped/disarmed)
  const rawAlarm = (alarmSpec.tripBase > 0 && !s.alarmTripped && !s.alarmDisarmed)
    ? alarmSpec.tripBase * methodSpec.alarmMult * tempoSpec.alarmMult * stressSpec.faultMult * clamp(1.3 - 0.08 * effSkill, 0.35, 1.6)
    : 0;
  const alarmBandPct = rawAlarm > 0 ? Math.round(clamp(rawAlarm * 100, 2, 42)) : 0;

  // Setback probability: blown fuse (electrical), ECU lockout (VATS/OBD/CAN), or column jam/RF dropout
  const rawFault = (methodSpec.fuseBase + (methodSpec.electricalOnly ? wireSpec.fuseRiskAdd : 0.03) + (immoSpec.lockoutSec > 0 ? 0.06 : 0))
    * toolSpec.fuseMult
    * tempoSpec.faultMult
    * (methodSpec.electricalOnly ? lightSpec.fuseMult : 1.0)
    * stressSpec.faultMult
    * clamp(1.25 - 0.08 * effSkill, 0.35, 1.6);
  const maxRemAfterSuccess = Math.max(0, 100 - successPct);
  const clampedAlarm = Math.min(alarmBandPct, Math.floor(maxRemAfterSuccess * 0.65));
  const remAfterAlarm = Math.max(0, maxRemAfterSuccess - clampedAlarm);
  const complicationPct = Math.min(Math.round(clamp(rawFault * 100, 1, 35)), remAfterAlarm);
  const progressBandPct = Math.max(0, remAfterAlarm - complicationPct);

  let verdictTitle = 'Technical Bypass';
  let verdictKind = 'marginal';
  if (successPct >= 72) {
    verdictTitle = isSteeringOnly ? 'Column Break Likely' : 'Clean Start Likely';
    verdictKind = 'high';
  } else if (successPct >= 38) {
    verdictTitle = 'Moderate Odds / Staged Work';
    verdictKind = 'marginal';
  } else if (clampedAlarm >= 18 || complicationPct >= 18) {
    verdictTitle = 'High Alarm / Fault Risk';
    verdictKind = 'hard';
  } else {
    verdictTitle = 'Hardened Target / Slow';
    verdictKind = 'hard';
  }

  const steeringPending = steerSpec.requiresMechanicalBreak && !s.steeringCleared;
  const summaryParts = [];
  if (compat.note) summaryParts.push(compat.note);
  else summaryParts.push(`${immoSpec.label.split(' (')[0]} • Eff Skill ${effSkill.toFixed(1)}`);
  if (s.hiddenKillSwitch) summaryParts.push('Hidden Kill Switch (+time)');
  if (s.telematicsGps) summaryParts.push('GPS/Telematics active');

  return {
    state: s,
    compatible: true,
    isSteeringOnly,
    incompatReason: '',
    successPct,
    progressBandPct,
    complicationPct,
    alarmBandPct: clampedAlarm,
    expectedTimeSec,
    p90TimeSec,
    noiseDb1m: activeNoiseDb,
    audibleHint,
    systemDifficulty: sysDiff,
    effSkill: Math.round(effSkill * 10) / 10,
    steeringPending,
    verdictTitle,
    verdictKind,
    summaryNote: summaryParts.join(' • ')
  };
}

export function applyHotwiringRoll(rawState, explicitRoll = null) {
  const s = normalizeHotwiringState(rawState);
  const evalOut = evaluateHotwiringScenario(s);
  if (!evalOut.compatible) return { nextState: s, evalOut, outcome: null };

  const roll = Number.isFinite(Number(explicitRoll)) && Number(explicitRoll) >= 1 && Number(explicitRoll) <= 100
    ? Math.round(Number(explicitRoll))
    : (Math.floor(Math.random() * 100) + 1);

  const next = Object.assign({}, s, { d100Roll: roll, attempts: s.attempts + 1 });
  const immoSpec = HOTWIRE_IMMO_PRESETS[s.immobilizer] || HOTWIRE_IMMO_PRESETS.none;
  const steerSpec = HOTWIRE_STEERING_PRESETS[s.steeringLock] || HOTWIRE_STEERING_PRESETS.none;
  const alarmSpec = HOTWIRE_ALARM_PRESETS[s.alarmType] || HOTWIRE_ALARM_PRESETS.none;
  const methodSpec = HOTWIRE_METHOD_PRESETS[s.method] || HOTWIRE_METHOD_PRESETS.wire_twist;

  const succEdge = evalOut.successPct;
  const progEdge = succEdge + evalOut.progressBandPct;
  const compEdge = progEdge + evalOut.complicationPct;

  let kind = 'progress';
  let label = '';
  let detail = '';
  let timeSpentSec = Math.min(s.attemptWindowSec, Math.max(2, Math.round(evalOut.expectedTimeSec * 10) / 10));

  if (roll <= succEdge) {
    timeSpentSec = Math.round(clamp(evalOut.expectedTimeSec * (0.45 + 0.72 * (roll / Math.max(1, succEdge))), 2, s.attemptWindowSec) * 10) / 10;

    if (evalOut.isSteeringOnly) {
      kind = 'driveable';
      next.steeringCleared = true;
      next.progressPct = 100;
      next.started = true;
      next.driveable = true;
      label = `STEERING UNLOCKED — DRIVEABLE (${timeSpentSec}s)!`;
      detail = `Column pin sheared/pulled (${evalOut.noiseDb1m} dB @ 1 m). Vehicle is running and ready to drive.` +
        (s.telematicsGps ? ' Note: GPS/Telematics still broadcasting.' : '');
    } else if (steerSpec.requiresMechanicalBreak && !s.steeringCleared && !methodSpec.clearsMechSteering) {
      kind = 'started_locked';
      next.started = true;
      next.progressPct = 85;
      label = `ENGINE STARTED — STEERING STILL LOCKED (${timeSpentSec}s)!`;
      detail = 'Ignition bypassed & engine idling, but mechanical steering column pin is still engaged. Switch to Slide Hammer or Shroud Pop to free the wheel!';
    } else {
      kind = 'driveable';
      next.started = true;
      next.steeringCleared = true;
      next.driveable = true;
      next.progressPct = 100;
      next.noRestartWarn = s.method === 'rf_relay';
      label = `VEHICLE STARTED & DRIVEABLE (${timeSpentSec}s)!`;
      const notes = [];
      if (s.method === 'rf_relay') notes.push('RF Relay: DO NOT shut off engine (cannot restart without fob)!');
      if (s.telematicsGps) notes.push('GPS/Telematics active unless jammed/cut.');
      if (s.alarmTripped) notes.push('Alarm horn still blaring!');
      else notes.push(`Peak noise ${evalOut.noiseDb1m} dB @ 1 m.`);
      detail = notes.join(' ');
    }
  } else if (roll <= progEdge) {
    kind = 'progress';
    const gain = Math.round(24 + (1 - evalOut.systemDifficulty / 15) * 16);
    next.progressPct = clamp(s.progressPct + Math.max(16, gain), 18, 90);
    timeSpentSec = s.attemptWindowSec;
    label = `PARTIAL PROGRESS (${next.progressPct}% Complete)`;
    if (s.method === 'obd_programmer' || s.method === 'can_inject') {
      detail = 'Diagnostic tap / ECU handshake advancing — next attempt is faster & easier.';
    } else if (s.method === 'rf_relay') {
      detail = 'Weak LF wake pulse detected — repositioning booster closer to fob.';
    } else if (s.hiddenKillSwitch && s.progressPct < 45) {
      detail = 'Shroud cleared & harness traced — located aftermarket kill-switch circuit.';
    } else {
      detail = 'Shroud removed / BAT-IGN-CRANK wires isolated — next attempt has higher odds.';
    }
  } else if (roll <= compEdge) {
    kind = 'fault';
    timeSpentSec = Math.round(s.attemptWindowSec * 0.65 * 10) / 10;
    if (s.method === 'wire_twist' || s.method === 'resistor_probe' || s.method === 'ecu_swap') {
      if (s.immobilizer === 'resistor_vats' && s.method === 'resistor_probe') {
        next.lockoutSec = immoSpec.lockoutSec;
        label = `VATS MISMATCH — ${immoSpec.lockoutSec}s LOCKOUT!`;
        detail = 'Wrong resistance value tripped BCM tamper timer — fuel/starter locked out until cooldown expires.';
      } else {
        next.fuseBlown = true;
        label = 'SHORT CIRCUIT — MAIN FUSE BLOWN!';
        detail = 'BAT wire arced against column steel (spark flash + pop). Bridge/replace fusible link before retrying.';
      }
    } else if (immoSpec.lockoutSec > 0 && (s.method === 'obd_programmer' || s.method === 'can_inject')) {
      next.lockoutSec = immoSpec.lockoutSec;
      label = `ECU SECURITY LOCKOUT (${immoSpec.lockoutSec}s)!`;
      detail = 'Failed seed-key handshake triggered immobilizer cooldown timer.';
    } else if (s.method === 'rf_relay') {
      next.progressPct = Math.max(0, s.progressPct - 15);
      label = 'RF HANDSHAKE DROPPED / INTERFERENCE';
      detail = 'Signal faded between relay units; re-acquire fob position and retry.';
    } else {
      next.progressPct = Math.max(0, s.progressPct - 15);
      const spikeDb = Math.min(110, evalOut.noiseDb1m + 10);
      label = `TOOL SLIP / DAMAGED CYLINDER (${spikeDb} dB!)`;
      detail = 'Tool slipped inside column housing with a loud metallic crack; lost some progress.';
    }
  } else {
    kind = 'alarm';
    next.alarmTripped = true;
    timeSpentSec = Math.round(s.attemptWindowSec * 0.5 * 10) / 10;
    label = `ALARM TRIPPED! (${alarmSpec.alarmDb || 112} dB HORN & LIGHTS!)`;
    detail = 'Door/ignition tamper triggered vehicle horn/siren & flashing hazards — cut horn/battery lead or finish fast under noise!';
  }

  next.elapsedTotalSec = Math.round((next.elapsedTotalSec + timeSpentSec) * 10) / 10;
  next.lastRollOutcome = { roll, kind, label, detail, timeSpentSec };

  return {
    nextState: next,
    evalOut: evaluateHotwiringScenario(next),
    outcome: next.lastRollOutcome
  };
}
