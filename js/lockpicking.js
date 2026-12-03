/**
 * Standalone Lockpicking, Covert Bypass & Destructive Entry Physics Solver (zero DOM).
 * Models modern & historical lock mechanisms (warded, lever tumbler, pin-tumbler, wafer,
 * dimple, disc detainer, tubular, safe dial), security pins/false gates, machining tolerances,
 * bitting/warding/corrosion, improvised/historical/pro tools, cumulative progress & false sets,
 * acoustic emission (dB @ 1 m), pick/bit breakage, and multi-outcome d100 resolution.
 */

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

export const LOCK_MECHANISM_PRESETS = {
  warded: { key: 'warded', label: 'Warded Lock (Historical Iron / Brass)', baseDiff: 1.8, baseTimeSec: 10, family: 'historical', maxPins: 5, labelUnit: 'wards' },
  lever_tumbler: { key: 'lever_tumbler', label: 'Lever Tumbler (Mortise / Strongbox / Chubb)', baseDiff: 4.8, baseTimeSec: 28, family: 'lever', maxPins: 8, labelUnit: 'levers' },
  pin_tumbler: { key: 'pin_tumbler', label: 'Pin-Tumbler Cylinder (4–7 Pins)', baseDiff: 3.6, baseTimeSec: 20, family: 'pin', maxPins: 7, labelUnit: 'pins' },
  wafer: { key: 'wafer', label: 'Wafer Tumbler (Desk / Car / Utility)', baseDiff: 2.0, baseTimeSec: 9, family: 'pin', maxPins: 6, labelUnit: 'wafers' },
  dimple: { key: 'dimple', label: 'Dimple / Flag Cylinder (EU Armored)', baseDiff: 6.4, baseTimeSec: 42, family: 'dimple', maxPins: 8, labelUnit: 'pins' },
  disc_detainer: { key: 'disc_detainer', label: 'Disc Detainer (Abloy / Heavy Security)', baseDiff: 7.4, baseTimeSec: 55, family: 'disc', maxPins: 11, labelUnit: 'discs' },
  tubular: { key: 'tubular', label: 'Tubular Radial Cylinder (Safe / Lockbox)', baseDiff: 4.4, baseTimeSec: 22, family: 'tubular', maxPins: 8, labelUnit: 'pins' },
  safe_dial: { key: 'safe_dial', label: 'Mechanical Safe Dial (3–4 Wheel Pack)', baseDiff: 8.2, baseTimeSec: 420, family: 'safe', maxPins: 4, labelUnit: 'wheels' }
};

export const LOCK_SECURITY_PRESETS = {
  none: { key: 'none', label: 'Standard / Tapered Only', diffAdd: 0.0, falseSetProb: 0.05, timeMult: 1.0, antiRakeMult: 1.0 },
  spools: { key: 'spools', label: 'Spool Pins / False Gates', diffAdd: 1.45, falseSetProb: 0.42, timeMult: 1.45, antiRakeMult: 0.36 },
  serrated: { key: 'serrated', label: 'Serrated Pins / Anti-Pick Notches', diffAdd: 1.65, falseSetProb: 0.14, timeMult: 1.55, antiRakeMult: 0.28 },
  serrated_spool: { key: 'serrated_spool', label: 'Spools + Serrated + Trap Pins', diffAdd: 2.35, falseSetProb: 0.36, timeMult: 1.85, antiRakeMult: 0.16 },
  sidebar: { key: 'sidebar', label: 'Active Sidebar / Interactive Element', diffAdd: 2.75, falseSetProb: 0.18, timeMult: 2.05, antiRakeMult: 0.08 }
};

export const LOCK_TOLERANCE_PRESETS = {
  loose: { key: 'loose', label: 'Loose Hardware / Crude Forging', diffAdd: -0.9, timeMult: 0.72, resetRisk: 0.08 },
  commercial: { key: 'commercial', label: 'Standard Commercial Machining', diffAdd: 0.2, timeMult: 1.0, resetRisk: 0.16 },
  tight: { key: 'tight', label: 'Tight Precision / Master Core', diffAdd: 1.35, timeMult: 1.45, resetRisk: 0.28 },
  high_sec: { key: 'high_sec', label: 'High-Security / Anti-Drill Armor', diffAdd: 2.25, timeMult: 1.80, resetRisk: 0.36 }
};

export const LOCK_KEYWAY_PRESETS = {
  open_kw: { key: 'open_kw', label: 'Open / Wide Keyway', diffAdd: -0.25, timeMult: 0.90, breakAdd: 0.0 },
  medium_kw: { key: 'medium_kw', label: 'Standard Warded Profile', diffAdd: 0.35, timeMult: 1.05, breakAdd: 0.03 },
  paracentric: { key: 'paracentric', label: 'Tight Paracentric / Curtain Shield', diffAdd: 1.45, timeMult: 1.35, breakAdd: 0.09 }
};

export const LOCK_BITTING_PRESETS = {
  mild: { key: 'mild', label: 'Gentle / Flat Bitting', diffAdd: -0.35, timeMult: 0.88 },
  varied: { key: 'varied', label: 'Normal Varied Cuts', diffAdd: 0.25, timeMult: 1.0 },
  extreme: { key: 'extreme', label: 'Steep High-Low Guard Cuts', diffAdd: 1.15, timeMult: 1.28 }
};

export const LOCK_CONDITION_PRESETS = {
  clean: { key: 'clean', label: 'Clean / Lubricated', diffAdd: 0.0, timeMult: 1.0, breakAdd: 0.0, dbAdd: 0 },
  dusty: { key: 'dusty', label: 'Dry / Dirty Mechanism', diffAdd: 0.55, timeMult: 1.18, breakAdd: 0.04, dbAdd: 2 },
  corroded: { key: 'corroded', label: 'Weathered / Rusted Springs', diffAdd: 1.35, timeMult: 1.48, breakAdd: 0.14, dbAdd: 4 },
  bound_frame: { key: 'bound_frame', label: 'Warped Frame / Heavy Latch Bind', diffAdd: 0.95, timeMult: 1.25, breakAdd: 0.10, dbAdd: 6 }
};

export const LOCK_SHIELD_PRESETS = {
  unshielded: { key: 'unshielded', label: 'Unshielded Spring Latch / Loose Shackle', bypassable: true, cutDifficulty: 1.0, antiDrill: false },
  deadbolt: { key: 'deadbolt', label: 'Standard Deadbolt / Guarded Shackle', bypassable: false, cutDifficulty: 1.45, antiDrill: false },
  shrouded_armor: { key: 'shrouded_armor', label: 'Shrouded Hardened Steel + Anti-Drill Plates', bypassable: false, cutDifficulty: 2.8, antiDrill: true },
  vault_relocker: { key: 'vault_relocker', label: 'Vault Armor + Thermal/Drill Relocker', bypassable: false, cutDifficulty: 4.5, antiDrill: true }
};

export const LOCK_PRESET_PROFILES = {
  custom: { key: 'custom', label: 'Custom Lock Configuration' },
  medieval_chest: {
    key: 'medieval_chest',
    label: 'Medieval Iron Chest (Warded, Rusted)',
    mechanism: 'warded',
    pinCount: 3,
    securityPins: 'none',
    tolerance: 'loose',
    keyway: 'medium_kw',
    bitting: 'mild',
    condition: 'corroded',
    shielding: 'deadbolt'
  },
  victorian_mortise: {
    key: 'victorian_mortise',
    label: '19th-Century 5-Lever Mortise / Strongbox',
    mechanism: 'lever_tumbler',
    pinCount: 5,
    securityPins: 'spools',
    tolerance: 'commercial',
    keyway: 'medium_kw',
    bitting: 'varied',
    condition: 'dusty',
    shielding: 'deadbolt'
  },
  chubb_safe: {
    key: 'chubb_safe',
    label: 'Historical Chubb Detector Safe (6-Lever)',
    mechanism: 'lever_tumbler',
    pinCount: 6,
    securityPins: 'serrated_spool',
    tolerance: 'tight',
    keyway: 'paracentric',
    bitting: 'extreme',
    condition: 'clean',
    shielding: 'shrouded_armor'
  },
  desk_wafer: {
    key: 'desk_wafer',
    label: 'Desk Cabinet / Early Auto Wafer Lock',
    mechanism: 'wafer',
    pinCount: 4,
    securityPins: 'none',
    tolerance: 'loose',
    keyway: 'open_kw',
    bitting: 'mild',
    condition: 'clean',
    shielding: 'unshielded'
  },
  padlock_cheap: {
    key: 'padlock_cheap',
    label: 'Hardware Store Padlock (4-Pin)',
    mechanism: 'pin_tumbler',
    pinCount: 4,
    securityPins: 'none',
    tolerance: 'loose',
    keyway: 'open_kw',
    bitting: 'varied',
    condition: 'clean',
    shielding: 'unshielded'
  },
  residential_door: {
    key: 'residential_door',
    label: 'Modern Residential Deadbolt (5-Pin)',
    mechanism: 'pin_tumbler',
    pinCount: 5,
    securityPins: 'spools',
    tolerance: 'commercial',
    keyway: 'medium_kw',
    bitting: 'varied',
    condition: 'clean',
    shielding: 'deadbolt'
  },
  military_padlock: {
    key: 'military_padlock',
    label: 'Military Shrouded Padlock (6-Pin Spools)',
    mechanism: 'pin_tumbler',
    pinCount: 6,
    securityPins: 'serrated_spool',
    tolerance: 'tight',
    keyway: 'paracentric',
    bitting: 'extreme',
    condition: 'dusty',
    shielding: 'shrouded_armor'
  },
  eu_dimple: {
    key: 'eu_dimple',
    label: 'Armored EU Door (6-Pin Dimple + Trap Pins)',
    mechanism: 'dimple',
    pinCount: 6,
    securityPins: 'serrated_spool',
    tolerance: 'high_sec',
    keyway: 'paracentric',
    bitting: 'extreme',
    condition: 'clean',
    shielding: 'shrouded_armor'
  },
  abloy_disc: {
    key: 'abloy_disc',
    label: 'High-Security Disc Detainer Padlock',
    mechanism: 'disc_detainer',
    pinCount: 8,
    securityPins: 'sidebar',
    tolerance: 'high_sec',
    keyway: 'paracentric',
    bitting: 'varied',
    condition: 'clean',
    shielding: 'shrouded_armor'
  },
  sg_safe: {
    key: 'sg_safe',
    label: 'S&G Mechanical 3-Wheel Safe Dial',
    mechanism: 'safe_dial',
    pinCount: 3,
    securityPins: 'sidebar',
    tolerance: 'high_sec',
    keyway: 'paracentric',
    bitting: 'extreme',
    condition: 'clean',
    shielding: 'vault_relocker'
  }
};

export const LOCK_METHOD_PRESETS = {
  spp: { key: 'spp', label: 'Single-Pin / Lever Picking (Quiet Precision)', noiseDb: 31, timeMult: 1.0, noisy: false, destructive: false },
  ward_pick: { key: 'ward_pick', label: 'Skeleton Key / Ward Pick (Historical)', noiseDb: 33, timeMult: 0.42, noisy: false, destructive: false },
  rake: { key: 'rake', label: 'Raking / Kinetic Scrubbing (Fast Covert)', noiseDb: 47, timeMult: 0.32, noisy: false, destructive: false },
  pick_gun: { key: 'pick_gun', label: 'Snap Gun / Electric Pick (Loud Clack)', noiseDb: 64, timeMult: 0.24, noisy: true, destructive: false },
  bump_key: { key: 'bump_key', label: 'Bump Key + Mallet Taps (Forensic Marks)', noiseDb: 68, timeMult: 0.28, noisy: true, destructive: false },
  shim_bypass: { key: 'shim_bypass', label: 'Latch Card / Padlock Shim Bypass', noiseDb: 26, timeMult: 0.20, noisy: false, destructive: false },
  disc_tool: { key: 'disc_tool', label: 'Disc Detainer / Tubular / Curtain Tool', noiseDb: 34, timeMult: 0.90, noisy: false, destructive: false },
  safe_manip: { key: 'safe_manip', label: 'Auditory / Contact Wheel Manipulation', noiseDb: 24, timeMult: 1.0, noisy: false, destructive: false },
  drill_core: { key: 'drill_core', label: 'Noisy: Carbide Core Drill / Snapper', noiseDb: 96, timeMult: 0.45, noisy: true, destructive: true },
  bolt_pry: { key: 'bolt_pry', label: 'Noisy: Bolt Cutters / Heavy Pry Bar', noiseDb: 90, timeMult: 0.26, noisy: true, destructive: true }
};

export const LOCK_TOOL_PRESETS = {
  improvised: { key: 'improvised', label: 'Improvised (Paperclip, Hairpin, Nail, Card)', skillShift: -2.2, timeMult: 1.55, breakBase: 0.22, paracentricPen: 2.0 },
  historical_set: { key: 'historical_set', label: 'Traditional / Blacksmith Set (Skeleton Keys & Lever Wires)', skillShift: -0.4, timeMult: 1.15, breakBase: 0.08, paracentricPen: 1.4 },
  pocket_kit: { key: 'pocket_kit', label: 'Standard Lockpick Set (0.025" Spring Steel)', skillShift: 0.0, timeMult: 1.0, breakBase: 0.06, paracentricPen: 1.0 },
  pro_kit: { key: 'pro_kit', label: 'Pro Locksmith / Breacher Kit (0.015" Thin + Spec Tools)', skillShift: +1.15, timeMult: 0.78, breakBase: 0.025, paracentricPen: 0.55 }
};

export const LOCK_TEMPO_PRESETS = {
  careful: { key: 'careful', label: 'Careful / Light Tension', timeMult: 1.38, skillMod: +0.6, breakMult: 0.45, slipMult: 0.55, dbAdd: -4 },
  standard: { key: 'standard', label: 'Standard Working Tempo', timeMult: 1.0, skillMod: 0.0, breakMult: 1.0, slipMult: 1.0, dbAdd: 0 },
  rushed: { key: 'rushed', label: 'Rushed / Under Pressure', timeMult: 0.58, skillMod: -1.1, breakMult: 1.95, slipMult: 1.75, dbAdd: +6 }
};

export const LOCK_ACCESS_PRESETS = {
  comfortable: { key: 'comfortable', label: 'Comfortable Posture & Lit Keyway', skillMod: 0.0, timeMult: 1.0 },
  awkward: { key: 'awkward', label: 'Awkward Sill / Upside-Down Plug', skillMod: -0.75, timeMult: 1.24 },
  blind_dark: { key: 'blind_dark', label: 'Pitch Dark (Pure Tactile Feel)', skillMod: -0.45, timeMult: 1.30 }
};

export const LOCK_STRESS_PRESETS = {
  calm: { key: 'calm', label: 'Calm / Steady Hands', skillMod: 0.0, timeMult: 1.0, breakMult: 1.0 },
  adrenaline: { key: 'adrenaline', label: 'High Adrenaline / Pain Tremor', skillMod: -1.25, timeMult: 1.20, breakMult: 1.45 },
  one_hand: { key: 'one_hand', label: '1 Arm / Hand Impaired (Clamp Tension)', skillMod: -2.5, timeMult: 2.35, breakMult: 1.55 }
};

export function createDefaultLockpickingState() {
  return {
    lockPreset: 'residential_door',
    lockName: 'Residential Deadbolt (5-Pin, Spools)',
    mechanism: 'pin_tumbler',
    pinCount: 5,
    securityPins: 'spools',
    tolerance: 'commercial',
    keyway: 'medium_kw',
    bitting: 'varied',
    condition: 'clean',
    shielding: 'deadbolt',
    notes: '',
    method: 'spp',
    toolQuality: 'pocket_kit',
    operatorSkill: 5,
    tempo: 'standard',
    access: 'comfortable',
    stress: 'calm',
    attemptWindowSec: 30,
    d100Roll: null,
    progressPct: 0,
    attempts: 0,
    elapsedTotalSec: 0,
    falseSetActive: false,
    jammed: false,
    opened: false,
    lastRollOutcome: null
  };
}

export function normalizeLockpickingState(raw) {
  const def = createDefaultLockpickingState();
  if (!raw || typeof raw !== 'object') return def;
  const mech = LOCK_MECHANISM_PRESETS[raw.mechanism] ? raw.mechanism : def.mechanism;
  const maxPins = LOCK_MECHANISM_PRESETS[mech]?.maxPins || 8;
  const presetKey = LOCK_PRESET_PROFILES[raw.lockPreset] ? raw.lockPreset : 'custom';
  const defaultName = LOCK_PRESET_PROFILES[presetKey]?.label || def.lockName;
  return {
    lockPreset: presetKey,
    lockName: typeof raw.lockName === 'string' && raw.lockName.trim() ? raw.lockName.trim() : defaultName,
    mechanism: mech,
    pinCount: Number.isFinite(Number(raw.pinCount)) ? clamp(Math.round(Number(raw.pinCount)), 1, maxPins) : def.pinCount,
    securityPins: LOCK_SECURITY_PRESETS[raw.securityPins] ? raw.securityPins : def.securityPins,
    tolerance: LOCK_TOLERANCE_PRESETS[raw.tolerance] ? raw.tolerance : def.tolerance,
    keyway: LOCK_KEYWAY_PRESETS[raw.keyway] ? raw.keyway : def.keyway,
    bitting: LOCK_BITTING_PRESETS[raw.bitting] ? raw.bitting : def.bitting,
    condition: LOCK_CONDITION_PRESETS[raw.condition] ? raw.condition : def.condition,
    shielding: LOCK_SHIELD_PRESETS[raw.shielding] ? raw.shielding : def.shielding,
    notes: typeof raw.notes === 'string' ? raw.notes.trim() : '',
    method: LOCK_METHOD_PRESETS[raw.method] ? raw.method : def.method,
    toolQuality: LOCK_TOOL_PRESETS[raw.toolQuality] ? raw.toolQuality : def.toolQuality,
    operatorSkill: Number.isFinite(Number(raw.operatorSkill)) ? clamp(Number(raw.operatorSkill), 1, 10) : def.operatorSkill,
    tempo: LOCK_TEMPO_PRESETS[raw.tempo] ? raw.tempo : def.tempo,
    access: LOCK_ACCESS_PRESETS[raw.access] ? raw.access : def.access,
    stress: LOCK_STRESS_PRESETS[raw.stress] ? raw.stress : def.stress,
    attemptWindowSec: Number.isFinite(Number(raw.attemptWindowSec)) ? clamp(Number(raw.attemptWindowSec), 2, 1800) : def.attemptWindowSec,
    d100Roll: Number.isFinite(Number(raw.d100Roll)) && Number(raw.d100Roll) >= 1 && Number(raw.d100Roll) <= 100
      ? Math.round(Number(raw.d100Roll))
      : null,
    progressPct: Number.isFinite(Number(raw.progressPct)) ? clamp(Math.round(Number(raw.progressPct)), 0, 100) : 0,
    attempts: Number.isFinite(Number(raw.attempts)) ? Math.max(0, Math.round(Number(raw.attempts))) : 0,
    elapsedTotalSec: Number.isFinite(Number(raw.elapsedTotalSec)) ? Math.max(0, Math.round(Number(raw.elapsedTotalSec) * 10) / 10) : 0,
    falseSetActive: Boolean(raw.falseSetActive),
    jammed: Boolean(raw.jammed),
    opened: Boolean(raw.opened),
    lastRollOutcome: raw.lastRollOutcome && typeof raw.lastRollOutcome === 'object' ? raw.lastRollOutcome : null
  };
}

function resolveCompatibility(s) {
  const m = s.method;
  const mech = s.mechanism;
  const tool = s.toolQuality;
  const shieldSpec = LOCK_SHIELD_PRESETS[s.shielding] || LOCK_SHIELD_PRESETS.deadbolt;

  if (m === 'bolt_pry' && !shieldSpec.antiDrill && mech !== 'safe_dial') {
    return { allowed: true, effMult: 1.0, diffMod: 0, note: '' };
  }
  if (m === 'bolt_pry' && (mech === 'safe_dial' || s.shielding === 'vault_relocker')) {
    return { allowed: false, effMult: 0, diffMod: 99, note: 'Vault / heavy armor housing cannot be cut or pried with hand tools' };
  }
  if (m === 'bolt_pry' && s.shielding === 'shrouded_armor') {
    return { allowed: tool === 'pro_kit', effMult: 0.45, diffMod: 3.2, note: tool === 'pro_kit' ? 'Shrouded hardened steel — extreme hydraulic force needed' : 'Need Pro Breacher hydraulic cutters for shrouded hardened shackle' };
  }
  if (m === 'drill_core') {
    if (mech === 'safe_dial' && s.shielding === 'vault_relocker') {
      return { allowed: tool === 'pro_kit', effMult: 0.40, diffMod: 3.5, note: 'Hardplate + thermal relocker risks immediate bolt lockout unless Pro Carbide rig used' };
    }
    if (shieldSpec.antiDrill) {
      return { allowed: true, effMult: 0.65, diffMod: 2.0, note: 'Anti-drill hardened steel pins/plates consume extra bits & time' };
    }
    return { allowed: true, effMult: 1.0, diffMod: 0, note: '' };
  }

  if (m === 'shim_bypass') {
    if (!shieldSpec.bypassable) {
      return { allowed: false, effMult: 0, diffMod: 99, note: 'Blocked by deadbolt / shielded shackle (no accessible spring latch)' };
    }
    return { allowed: true, effMult: 1.0, diffMod: -1.5, note: 'Direct latch / shackle bypass ignores pin security' };
  }

  if (m === 'ward_pick') {
    if (mech === 'warded') return { allowed: true, effMult: 1.25, diffMod: -1.0, note: 'Skeleton / ward pick suited for fixed historical wards' };
    if (mech === 'lever_tumbler' && tool === 'historical_set') {
      return { allowed: true, effMult: 0.72, diffMod: 1.6, note: '2-in-1 traditional wires struggle with precision lever tension' };
    }
    return { allowed: false, effMult: 0, diffMod: 99, note: 'Skeleton / ward picks cannot set spring pin/disc stacks' };
  }

  if (m === 'safe_manip') {
    if (mech === 'safe_dial') return { allowed: true, effMult: 1.0, diffMod: 0, note: 'Listening & reading wheel contact point notches' };
    return { allowed: false, effMult: 0, diffMod: 99, note: 'Contact manipulation only applies to mechanical combination dials' };
  }

  if (mech === 'safe_dial') {
    return { allowed: false, effMult: 0, diffMod: 99, note: 'Safe dial has no keyway — use Auditory Manipulation or Carbide Drill' };
  }

  if (mech === 'warded') {
    if (m === 'spp') return { allowed: true, effMult: 0.70, diffMod: 0.8, note: 'Probing wards slowly with hook pick (skeleton/ward pick faster)' };
    if (m === 'rake') return { allowed: true, effMult: 0.45, diffMod: 1.8, note: 'Raking randomly around fixed iron wards' };
    return { allowed: false, effMult: 0, diffMod: 99, note: 'Warded lock has no spring pins for pick guns, bump keys, or disc tools' };
  }

  if (mech === 'disc_detainer') {
    if (m === 'disc_tool') return { allowed: true, effMult: 1.0, diffMod: 0, note: 'Dedicated disc-detainer front/tip tensioning' };
    return { allowed: false, effMult: 0, diffMod: 99, note: 'Disc detainers are immune to hooks, rakes, bump keys, and pick guns (use Disc Tool or Drill)' };
  }

  if (mech === 'lever_tumbler') {
    if (m === 'spp' || m === 'disc_tool') {
      return {
        allowed: true,
        effMult: m === 'disc_tool' ? 1.15 : 0.90,
        diffMod: m === 'disc_tool' ? -0.3 : 0.5,
        note: tool === 'historical_set' ? 'Traditional 2-in-1 curtain wire + lever lift' : 'Curtain tension + individual lever lift'
      };
    }
    return { allowed: false, effMult: 0, diffMod: 99, note: 'Lever tumblers require lever/curtain picks — immune to pin rakes/bump/snap guns' };
  }

  if (mech === 'tubular') {
    if (m === 'disc_tool' || m === 'spp') {
      return { allowed: true, effMult: m === 'disc_tool' ? 1.2 : 0.75, diffMod: m === 'disc_tool' ? -0.6 : 1.0, note: m === 'disc_tool' ? 'Tubular impressioning tool' : 'Manual pin-by-pin radial picking' };
    }
    return { allowed: false, effMult: 0, diffMod: 99, note: 'Radial keyway incompatible with linear rakes/bump keys' };
  }

  if (mech === 'dimple') {
    if (m === 'spp' || m === 'disc_tool') {
      const hasThinFlag = tool === 'pro_kit' || tool === 'pocket_kit';
      return { allowed: true, effMult: hasThinFlag ? 1.0 : 0.55, diffMod: hasThinFlag ? 0 : 1.8, note: hasThinFlag ? 'Flag rotation against dimple pins' : 'Improvised/historical wire lacks narrow flag clearance' };
    }
    if (m === 'rake') return { allowed: true, effMult: 0.35, diffMod: 2.8, note: 'Dimple raking very limited against precision side pins' };
    return { allowed: false, effMult: 0, diffMod: 99, note: 'Dimple core incompatible with standard pin-tumbler pick gun / bump key' };
  }

  // pin_tumbler / wafer
  if (m === 'disc_tool') {
    return { allowed: false, effMult: 0, diffMod: 99, note: 'Disc/tubular tool does not fit standard pin/wafer keyway' };
  }
  return { allowed: true, effMult: 1.0, diffMod: 0, note: '' };
}

/**
 * Compute full Lockpicking / Entry physics metrics & outcome bands for the current lock & attempt state.
 */
export function evaluateLockpickingScenario(rawState) {
  const s = normalizeLockpickingState(rawState);
  const mechSpec = LOCK_MECHANISM_PRESETS[s.mechanism] || LOCK_MECHANISM_PRESETS.pin_tumbler;
  const secSpec = LOCK_SECURITY_PRESETS[s.securityPins] || LOCK_SECURITY_PRESETS.none;
  const tolSpec = LOCK_TOLERANCE_PRESETS[s.tolerance] || LOCK_TOLERANCE_PRESETS.commercial;
  const kwSpec = LOCK_KEYWAY_PRESETS[s.keyway] || LOCK_KEYWAY_PRESETS.medium_kw;
  const bitSpec = LOCK_BITTING_PRESETS[s.bitting] || LOCK_BITTING_PRESETS.varied;
  const condSpec = LOCK_CONDITION_PRESETS[s.condition] || LOCK_CONDITION_PRESETS.clean;
  const shieldSpec = LOCK_SHIELD_PRESETS[s.shielding] || LOCK_SHIELD_PRESETS.deadbolt;
  const methodSpec = LOCK_METHOD_PRESETS[s.method] || LOCK_METHOD_PRESETS.spp;
  const toolSpec = LOCK_TOOL_PRESETS[s.toolQuality] || LOCK_TOOL_PRESETS.pocket_kit;
  const tempoSpec = LOCK_TEMPO_PRESETS[s.tempo] || LOCK_TEMPO_PRESETS.standard;
  const accSpec = LOCK_ACCESS_PRESETS[s.access] || LOCK_ACCESS_PRESETS.comfortable;
  const stressSpec = LOCK_STRESS_PRESETS[s.stress] || LOCK_STRESS_PRESETS.calm;

  const compat = resolveCompatibility(s);

  // If cylinder is jammed from a snapped pick and user tries covert pick (non-destructive), block until extracted or drilled
  if (s.jammed && !methodSpec.destructive) {
    return {
      state: s,
      compatible: false,
      incompatReason: 'Keyway jammed with broken pick tip — Reset / Extract Tip or switch to Carbide Drill / Pry',
      openPct: 0,
      falseSetPct: 0,
      slipPct: 0,
      snapPct: 0,
      expectedTimeSec: Infinity,
      p90TimeSec: Infinity,
      noiseDb1m: 26,
      audibleHint: 'Silent / Blocked',
      mechanismDifficulty: 10,
      effSkill: 0,
      verdictTitle: 'Keyway Jammed — Broken Tool Tip',
      verdictKind: 'jammed',
      summaryNote: 'Switch to Carbide Drill / Pry or click Clear Jam.'
    };
  }

  if (!compat.allowed) {
    return {
      state: s,
      compatible: false,
      incompatReason: compat.note,
      openPct: 0,
      falseSetPct: 0,
      slipPct: 0,
      snapPct: 0,
      expectedTimeSec: Infinity,
      p90TimeSec: Infinity,
      noiseDb1m: methodSpec.noiseDb,
      audibleHint: 'Method Ineffective',
      mechanismDifficulty: 10,
      effSkill: 0,
      verdictTitle: 'Method / Lock Mismatch',
      verdictKind: 'impossible',
      summaryNote: compat.note
    };
  }

  // Acoustic output
  const noiseDb1m = Math.round(clamp(methodSpec.noiseDb + tempoSpec.dbAdd + condSpec.dbAdd * (methodSpec.noisy ? 0.5 : 1.0), 20, 112));
  const audibleHint = noiseDb1m >= 85
    ? 'Audible across buildings / ~400+ m'
    : noiseDb1m >= 60
      ? 'Audible inside building / ~45–90 m'
      : noiseDb1m >= 42
        ? 'Audible in quiet hall / ~12–25 m'
        : 'Subtle tactile clicks / < 6 m';

  // Destructive methods (Carbide Drill / Bolt Cutters) depend on physical armor/cutDifficulty + tool/skill, not pins!
  let openPct = 0;
  let falseSetPct = 0;
  let slipPct = 0;
  let snapPct = 0;
  let expectedTimeSec = 10;
  let mechDiff = 5;
  let effSkill = clamp(s.operatorSkill + toolSpec.skillShift + tempoSpec.skillMod + accSpec.skillMod + stressSpec.skillMod, 0.5, 11);

  if (methodSpec.destructive) {
    const structDiff = s.method === 'bolt_pry'
      ? 2.2 * shieldSpec.cutDifficulty
      : 2.8 * (shieldSpec.antiDrill ? 2.1 : 1.0) * (s.tolerance === 'high_sec' ? 1.35 : 1.0);
    mechDiff = Math.round(clamp(structDiff + compat.diffMod, 1, 10) * 10) / 10;
    const baseSec = s.method === 'bolt_pry'
      ? 5.5 * shieldSpec.cutDifficulty
      : 14.0 * (shieldSpec.antiDrill ? 2.4 : 1.0) * (s.tolerance === 'high_sec' ? 1.4 : 1.0);
    expectedTimeSec = Math.round(clamp(baseSec * toolSpec.timeMult * tempoSpec.timeMult * stressSpec.timeMult * (1.28 - 0.05 * effSkill), 2.5, 480) * 10) / 10;

    // Cumulative progress shortens remaining cut/drill time
    const remFrac = clamp(1 - (s.progressPct / 100) * 0.78, 0.22, 1.0);
    expectedTimeSec = Math.round(expectedTimeSec * remFrac * 10) / 10;
    const windowRatio = s.attemptWindowSec / Math.max(1, expectedTimeSec);
    const skillMargin = effSkill - mechDiff + 1.5;
    const rawP = clamp((1 - Math.exp(-1.15 * windowRatio * Math.max(0.25, compat.effMult))) * (1 / (1 + Math.exp(-0.55 * skillMargin))), 0.04, 0.99);
    openPct = Math.round(clamp(rawP * 100, 2, 99));
    snapPct = s.method === 'drill_core'
      ? Math.round(clamp((0.05 + (shieldSpec.antiDrill ? 0.14 : 0.02)) * tempoSpec.breakMult * (toolSpec.key === 'improvised' ? 2.5 : 1.0) * 100, 1, 55))
      : Math.round(clamp(0.02 * shieldSpec.cutDifficulty * tempoSpec.breakMult * 100, 1, 25));
    falseSetPct = Math.round(clamp((100 - openPct - snapPct) * 0.60, 0, 60));
    slipPct = Math.max(0, 100 - openPct - falseSetPct - snapPct);
  } else {
    // Covert Picking / Bypass / Manipulation physics
    const pinScale = s.method === 'shim_bypass'
      ? 1.0
      : Math.pow(s.pinCount / (mechSpec.key === 'safe_dial' ? 3 : 5), 1.15);

    const isRake = s.method === 'rake' || s.method === 'pick_gun';
    const secPenalty = s.method === 'shim_bypass'
      ? 0
      : secSpec.diffAdd * (isRake ? (1 / Math.max(0.12, secSpec.antiRakeMult)) * 0.45 : 1.0);

    mechDiff = clamp(
      mechSpec.baseDiff * (0.72 + 0.28 * pinScale) + secPenalty + tolSpec.diffAdd + kwSpec.diffAdd + bitSpec.diffAdd + condSpec.diffAdd + compat.diffMod,
      0.8,
      11.5
    );
    mechDiff = Math.round(mechDiff * 10) / 10;

    // Historical tools work cleanly on historical locks; improvised tools hate paracentric keyways
    const kwPenalty = s.keyway === 'paracentric' ? (toolSpec.paracentricPen - 1.0) * 1.1 : 0;
    effSkill = clamp(effSkill - kwPenalty, 0.5, 11.5);

    // Base expected open time from lock complexity & tool/operator skill
    const diffGap = mechDiff - effSkill;
    const skillTimeMult = Math.exp(0.24 * clamp(diffGap, -5, 5));
    const fullExpectedSec = mechSpec.baseTimeSec
      * pinScale
      * methodSpec.timeMult
      * secSpec.timeMult
      * tolSpec.timeMult
      * kwSpec.timeMult
      * bitSpec.timeMult
      * condSpec.timeMult
      * toolSpec.timeMult
      * tempoSpec.timeMult
      * accSpec.timeMult
      * stressSpec.timeMult
      * skillTimeMult
      / Math.max(0.25, compat.effMult);

    // Progress & false-set boost from prior attempts!
    const progressFactor = clamp(1 - (s.progressPct / 100) * 0.72 - (s.falseSetActive ? 0.14 : 0), 0.18, 1.0);
    expectedTimeSec = Math.round(clamp(fullExpectedSec * progressFactor, 1.5, 2400) * 10) / 10;

    const lambdaPick = 1 / Math.max(1.2, expectedTimeSec);
    const rakeCeiling = (s.method === 'rake' || s.method === 'pick_gun') && secSpec.antiRakeMult < 0.5
      ? clamp(0.45 + 0.55 * secSpec.antiRakeMult + 0.04 * (effSkill - 5), 0.08, 0.88)
      : 0.99;

    const pWindow = 1 - Math.exp(-lambdaPick * s.attemptWindowSec);
    const pSkillCap = 1 / (1 + Math.exp(0.62 * (mechDiff - effSkill - 1.8)));
    const falseBonus = (s.progressPct * 0.22) + (s.falseSetActive ? 14 : 0);

    openPct = Math.round(clamp(pWindow * pSkillCap * rakeCeiling * 100 + falseBonus * 0.45, 1, 99));

    // Breakage risk: spring tension, corroded frame, tight paracentric keyway, rushed/improvised tool
    const rawBreak = (toolSpec.breakBase + kwSpec.breakAdd + condSpec.breakAdd)
      * tempoSpec.breakMult
      * stressSpec.breakMult
      * (s.method === 'shim_bypass' ? 0.5 : s.method === 'safe_manip' ? 0.05 : 1.0)
      * clamp(1.25 - 0.07 * effSkill, 0.45, 1.65);
    snapPct = s.method === 'safe_manip' ? 0 : Math.round(clamp(rawBreak * 100, 1, 45));

    const remBand = Math.max(0, 100 - openPct - snapPct);
    const progShare = s.method === 'shim_bypass' ? 0.35 : clamp(0.42 + 0.03 * effSkill + (secSpec.falseSetProb * 0.35), 0.25, 0.75);
    falseSetPct = Math.round(remBand * progShare);
    slipPct = Math.max(0, remBand - falseSetPct);
  }

  const p90TimeSec = Math.round(expectedTimeSec * 2.15 * 10) / 10;

  let verdictTitle = 'Tough / Technical Lock';
  let verdictKind = 'marginal';
  if (openPct >= 75) {
    verdictTitle = s.progressPct >= 50 ? 'Nearly Open (High Odds)' : 'Clean Open Likely';
    verdictKind = 'high';
  } else if (openPct >= 40) {
    verdictTitle = s.falseSetActive ? 'False Set — Ease Tension to Pop' : 'Moderate Odds / Multi-Attempt';
    verdictKind = 'marginal';
  } else if (snapPct >= 20) {
    verdictTitle = 'High Tool Breakage / Noise Risk';
    verdictKind = 'hard';
  } else {
    verdictTitle = 'Very Difficult / Slow Progress';
    verdictKind = 'hard';
  }

  return {
    state: s,
    compatible: true,
    incompatReason: '',
    openPct,
    falseSetPct,
    slipPct,
    snapPct,
    expectedTimeSec,
    p90TimeSec,
    noiseDb1m,
    audibleHint,
    mechanismDifficulty: mechDiff,
    effSkill: Math.round(effSkill * 10) / 10,
    verdictTitle,
    verdictKind,
    summaryNote: compat.note || `${s.pinCount} ${mechSpec.labelUnit} • ${secSpec.label.split(' (')[0]} • Eff Skill ${effSkill.toFixed(1)}`
  };
}

/**
 * Apply one tabletop d100 lockpicking attempt against evaluated bands, advancing cumulative
 * attempt progress / false-set / elapsed time / jam state.
 */
export function applyLockpickingRoll(rawState, explicitRoll = null) {
  const s = normalizeLockpickingState(rawState);
  const evalOut = evaluateLockpickingScenario(s);
  if (!evalOut.compatible) return { nextState: s, evalOut, outcome: null };

  const roll = Number.isFinite(Number(explicitRoll)) && Number(explicitRoll) >= 1 && Number(explicitRoll) <= 100
    ? Math.round(Number(explicitRoll))
    : (Math.floor(Math.random() * 100) + 1);

  const next = Object.assign({}, s, { d100Roll: roll, attempts: s.attempts + 1 });
  const secSpec = LOCK_SECURITY_PRESETS[s.securityPins] || LOCK_SECURITY_PRESETS.none;
  const openEdge = evalOut.openPct;
  const falseEdge = openEdge + evalOut.falseSetPct;
  const slipEdge = falseEdge + evalOut.slipPct;

  let kind = 'clean';
  let label = '';
  let detail = '';
  let timeSpentSec = Math.min(s.attemptWindowSec, Math.max(1, Math.round(evalOut.expectedTimeSec * 10) / 10));

  if (roll <= openEdge) {
    kind = 'opened';
    next.progressPct = 100;
    next.opened = true;
    next.falseSetActive = false;
    timeSpentSec = Math.round(clamp(evalOut.expectedTimeSec * (0.45 + 0.75 * (roll / Math.max(1, openEdge))), 1, s.attemptWindowSec) * 10) / 10;
    label = `LOCK OPENED in ${timeSpentSec}s!`;
    detail = evalOut.noiseDb1m >= 60
      ? `Noisy entry (${evalOut.noiseDb1m} dB @ 1 m — ${evalOut.audibleHint}).`
      : `Clean covert entry (${evalOut.noiseDb1m} dB @ 1 m).`;
  } else if (roll <= falseEdge) {
    kind = 'progress';
    const gain = s.falseSetActive ? 22 : Math.round(25 + (1 - evalOut.mechanismDifficulty / 15) * 15);
    next.progressPct = clamp(s.progressPct + Math.max(15, gain), 15, 92);
    const triggersFalse = secSpec.falseSetProb >= 0.25 && !s.falseSetActive && s.method !== 'drill_core' && s.method !== 'bolt_pry';
    next.falseSetActive = s.falseSetActive || triggersFalse;
    timeSpentSec = s.attemptWindowSec;
    label = triggersFalse
      ? `FALSE SET / PARTIAL (${next.progressPct}% Set)`
      : `PARTIAL PROGRESS (${next.progressPct}% Set)`;
    detail = triggersFalse
      ? 'Plug rotated slightly — spool caught on shear line. Counter-rotate & continue!'
      : `Several ${LOCK_MECHANISM_PRESETS[s.mechanism]?.labelUnit || 'pins'} set; next attempt is faster & easier.`;
  } else if (roll <= slipEdge) {
    kind = 'slip';
    const drop = s.progressPct > 20 ? 15 : 0;
    next.progressPct = Math.max(0, s.progressPct - drop);
    next.falseSetActive = false;
    timeSpentSec = s.attemptWindowSec;
    const spikeDb = Math.min(115, evalOut.noiseDb1m + 12);
    label = `SLIP / OVERSET (+12 dB Ping -> ${spikeDb} dB!)`;
    detail = drop > 0
      ? `Tension wrench slipped or pin overset — lost progress (${next.progressPct}% remaining) with a metallic ping.`
      : 'Slipped off stack with a metallic ping; no net progress gained.';
  } else {
    kind = 'jammed';
    next.jammed = true;
    next.falseSetActive = false;
    timeSpentSec = Math.round(s.attemptWindowSec * 0.6 * 10) / 10;
    label = s.method === 'drill_core'
      ? 'DRILL BIT SNAPPED IN CORE — JAMMED!'
      : 'PICK TIP SNAPPED INSIDE KEYWAY!';
    detail = 'Broken metal lodged inside cylinder. Extract tip (Clear Jam) or switch to destructive breach.';
  }

  next.elapsedTotalSec = Math.round((next.elapsedTotalSec + timeSpentSec) * 10) / 10;
  next.lastRollOutcome = { roll, kind, label, detail, timeSpentSec };

  return {
    nextState: next,
    evalOut: evaluateLockpickingScenario(next),
    outcome: next.lastRollOutcome
  };
}
