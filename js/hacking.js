/**
 * Standalone Hacking, Cyber Intrusion & Electronic Access Solver (zero DOM).
 * Models real-world penetration testing & infosec constraints:
 * - Physical / network access gates (Air-Gap vs LAN vs Proximal Wi-Fi/RFID vs WAN)
 * - Quantitative password entropy (bits) vs KDF hash-cracking throughput (MD5/NTLM/PBKDF2/Argon2/Secure Enclave)
 * - Patch posture, exploit maturity (public script -> zero-day), and MFA/FIDO2 authentication barriers
 * - SOC / EDR / IDS detection buildup, alert/trace escalation, lockout states, and multi-stage progress (Foothold -> Root)
 */

import { scaleSkillValue } from './settings.js';

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function round1(v) {
  return Math.round((Number(v) || 0) * 10) / 10;
}

export const HACK_NETWORK_ISOLATIONS = Object.freeze({
  internet_exposed: {
    key: 'internet_exposed',
    label: 'Internet-Exposed / Cloud / WAN',
    allowedVectors: ['remote_wan', 'proximal_wireless', 'internal_lan', 'physical_console'],
    diffPenPct: 0,
    detectModPct: 0
  },
  wireless_local: {
    key: 'wireless_local',
    label: 'Local Wireless / RFID / IoT Only (No WAN)',
    allowedVectors: ['proximal_wireless', 'internal_lan', 'physical_console'],
    diffPenPct: 4,
    detectModPct: -4
  },
  segmented_lan: {
    key: 'segmented_lan',
    label: 'Segmented Internal VLAN / DMZ',
    allowedVectors: ['remote_wan', 'proximal_wireless', 'internal_lan', 'physical_console'],
    diffPenPct: 12,
    detectModPct: 10
  },
  air_gapped: {
    key: 'air_gapped',
    label: 'Strictly Air-Gapped (Physical Access Only)',
    allowedVectors: ['physical_console'],
    diffPenPct: 16,
    detectModPct: 12
  }
});

export const HACK_ACCESS_VECTORS = Object.freeze({
  remote_wan: {
    key: 'remote_wan',
    label: 'Remote Internet / WAN',
    modPct: -6,
    detectModPct: 6,
    bypassesAirGap: false,
    shortLabel: 'Remote WAN'
  },
  proximal_wireless: {
    key: 'proximal_wireless',
    label: 'Proximal Wi-Fi / BLE / RFID (≤ 30 m)',
    modPct: 2,
    detectModPct: -2,
    bypassesAirGap: false,
    shortLabel: 'Proximal RF'
  },
  internal_lan: {
    key: 'internal_lan',
    label: 'Internal LAN Drop / Ethernet Tap',
    modPct: 12,
    detectModPct: 4,
    bypassesAirGap: false,
    shortLabel: 'Internal LAN'
  },
  physical_console: {
    key: 'physical_console',
    label: 'Physical Terminal / USB / Hardware UART',
    modPct: 18,
    detectModPct: -6,
    bypassesAirGap: true,
    shortLabel: 'Physical'
  }
});

export const HACK_PATCH_LEVELS = Object.freeze({
  legacy_eol: {
    key: 'legacy_eol',
    label: 'Legacy / End-of-Life Firmware (Known Flaws)',
    exploitModPct: 22,
    generalModPct: 10
  },
  unpatched: {
    key: 'unpatched',
    label: 'Outdated / Unpatched (Months Behind)',
    exploitModPct: 10,
    generalModPct: 4
  },
  standard_patched: {
    key: 'standard_patched',
    label: 'Standard Patched (Current OS / Services)',
    exploitModPct: -8,
    generalModPct: -4
  },
  hardened_zt: {
    key: 'hardened_zt',
    label: 'Hardened / Zero-Trust / Sandboxed Kernel',
    exploitModPct: -24,
    generalModPct: -14
  }
});

export const HACK_AUTH_DEFENSES = Object.freeze({
  none_default: {
    key: 'none_default',
    label: 'No Auth / Default Factory Credentials',
    modPct: 22,
    blocksPhish: false
  },
  password_only: {
    key: 'password_only',
    label: 'Password / PIN Only (Single-Factor)',
    modPct: 4,
    blocksPhish: false
  },
  sms_push_mfa: {
    key: 'sms_push_mfa',
    label: 'Password + SMS / Push Notification MFA',
    modPct: -10,
    blocksPhish: false
  },
  totp_app: {
    key: 'totp_app',
    label: 'Password + Authenticator TOTP MFA',
    modPct: -18,
    blocksPhish: false
  },
  fido2_hw_key: {
    key: 'fido2_hw_key',
    label: 'Hardware Security Key (FIDO2 / Smartcard / Biometric)',
    modPct: -30,
    blocksPhish: true
  }
});

export const HACK_MONITORING_TIERS = Object.freeze({
  none: {
    key: 'none',
    label: 'None / Unmonitored Embedded Device',
    baseDetectPct: 4,
    alertGainMult: 0.45,
    lockoutRisk: false
  },
  basic_av_logs: {
    key: 'basic_av_logs',
    label: 'Basic Antivirus & Local Logs',
    baseDetectPct: 16,
    alertGainMult: 0.80,
    lockoutRisk: true
  },
  edr_ids: {
    key: 'edr_ids',
    label: 'Enterprise EDR + Network IDS Alerts',
    baseDetectPct: 30,
    alertGainMult: 1.15,
    lockoutRisk: true
  },
  soc_24x7: {
    key: 'soc_24x7',
    label: '24/7 Active SOC + SIEM Behavioral Telemetry',
    baseDetectPct: 44,
    alertGainMult: 1.45,
    lockoutRisk: true
  },
  active_counter_trace: {
    key: 'active_counter_trace',
    label: 'Hardened Military / Sci-Fi Active Counter-Trace',
    baseDetectPct: 58,
    alertGainMult: 1.80,
    lockoutRisk: true
  }
});

export const HACK_PASSWORD_POLICIES = Object.freeze({
  pin_4_6: {
    key: 'pin_4_6',
    label: '4–6 Digit PIN (~17 bits)',
    entropyBits: 17
  },
  common_dict: {
    key: 'common_dict',
    label: 'Common Dictionary / Reused (~26 bits)',
    entropyBits: 26
  },
  mixed_8: {
    key: 'mixed_8',
    label: '8-Char Mixed Alphanumeric (~38 bits)',
    entropyBits: 38
  },
  passphrase_12: {
    key: 'passphrase_12',
    label: '12+ Char Strong Passphrase (~52 bits)',
    entropyBits: 52
  },
  random_high: {
    key: 'random_high',
    label: '16+ Char Random Machine Key (~76 bits)',
    entropyBits: 76
  }
});

export const HACK_HASH_KDFS = Object.freeze({
  fast_md5_ntlm: {
    key: 'fast_md5_ntlm',
    label: 'Fast Hash (MD5 / NTLM / Unsalted SHA)',
    rateMult: 1.0,
    onlineRateLimited: false
  },
  wpa2_pbkdf2: {
    key: 'wpa2_pbkdf2',
    label: 'WPA2 / PBKDF2-SHA256 (~10k–100k iter)',
    rateMult: 1e-4,
    onlineRateLimited: false
  },
  bcrypt_argon2: {
    key: 'bcrypt_argon2',
    label: 'Modern Memory-Hard KDF (bcrypt / Argon2id)',
    rateMult: 1e-6,
    onlineRateLimited: false
  },
  hw_secure_enclave: {
    key: 'hw_secure_enclave',
    label: 'Hardware Secure Enclave / Rate-Limited Lockout',
    rateMult: 1e-9,
    onlineRateLimited: true
  }
});

export const HACK_HARDWARE_RIGS = Object.freeze({
  field_laptop: {
    key: 'field_laptop',
    label: 'Field Laptop / SBC (CPU Only, ~1e7 H/s base)',
    baseHashPerSec: 1e7,
    modPct: 0
  },
  gpu_laptop: {
    key: 'gpu_laptop',
    label: 'Tactical GPU Laptop (~2e9 H/s base)',
    baseHashPerSec: 2e9,
    modPct: 5
  },
  multi_gpu_rig: {
    key: 'multi_gpu_rig',
    label: 'Dedicated Multi-GPU Cracking Rig (~4e10 H/s base)',
    baseHashPerSec: 4e10,
    modPct: 10
  },
  cloud_cluster: {
    key: 'cloud_cluster',
    label: 'Distributed Cloud GPU Cluster (~5e11 H/s base)',
    baseHashPerSec: 5e11,
    modPct: 14
  },
  quantum_deck: {
    key: 'quantum_deck',
    label: 'Sci-Fi Co-Processor / Neural Cyberdeck (~1e14 H/s)',
    baseHashPerSec: 1e14,
    modPct: 22
  }
});

export const HACK_EXPLOIT_TIERS = Object.freeze({
  public_script: {
    key: 'public_script',
    label: 'Public Script / Known CVE Tool (+0%, Noisy)',
    modPct: 0,
    detectModPct: 14
  },
  custom_tuned: {
    key: 'custom_tuned',
    label: 'Custom Tuned Payload / Obfuscated (+10%, Low Noise)',
    modPct: 10,
    detectModPct: -4
  },
  private_zero_day: {
    key: 'private_zero_day',
    label: 'Private 0-Day Exploit Chain (+24%, Stealth)',
    modPct: 24,
    detectModPct: -14
  }
});

export const HACK_METHOD_PRESETS = Object.freeze({
  cred_crack: {
    key: 'cred_crack',
    label: 'Password / Hash Cracking (Offline / Online)',
    durationMin: 10,
    progressGainPct: 48,
    baseDetectPct: 8,
    requiresPhysical: false,
    desc: 'Uses real password entropy vs. KDF speed and attacker GPU throughput to recover credentials.'
  },
  exploit_cve: {
    key: 'exploit_cve',
    label: 'Software Exploit / Service Vulnerability',
    durationMin: 6,
    progressGainPct: 55,
    baseDetectPct: 18,
    requiresPhysical: false,
    desc: 'Exploits OS, firmware, or web/service vulnerabilities; strongly governed by Patch Posture and Exploit Tier.'
  },
  rfid_badge_clone: {
    key: 'rfid_badge_clone',
    label: 'RFID / NFC / Wireless Credential Clone',
    durationMin: 2,
    progressGainPct: 60,
    baseDetectPct: 6,
    requiresProximalOrPhys: true,
    desc: 'Clones proximal 125 kHz / MIFARE / wireless access tokens or captures WPA2 handshakes.'
  },
  phish_social: {
    key: 'phish_social',
    label: 'Spear-Phishing / MFA Fatigue Harvest',
    durationMin: 15,
    progressGainPct: 52,
    baseDetectPct: 20,
    requiresPhysical: false,
    desc: 'Targets human users to bypass patched software and SMS/Push MFA (blocked by FIDO2 Hardware Keys).'
  },
  usb_implant: {
    key: 'usb_implant',
    label: 'Physical USB Drop / Hardware Implant / Firmware Flash',
    durationMin: 3,
    progressGainPct: 62,
    baseDetectPct: 10,
    requiresPhysical: true,
    desc: 'Bridges air-gapped networks or flashes physical consoles directly via USB/UART/hardware tap.'
  },
  lateral_pivot: {
    key: 'lateral_pivot',
    label: 'Lateral Movement & Privilege Escalation (To Root)',
    durationMin: 8,
    progressGainPct: 55,
    baseDetectPct: 22,
    requiresFoothold: true,
    desc: 'Pivots across segmented VLANs or escalates from Initial Foothold to full Admin / Root control.'
  },
  cover_tracks: {
    key: 'cover_tracks',
    label: 'Scrub Logs / Suppress SOC Trace (-Alert %)',
    durationMin: 4,
    progressGainPct: 0,
    baseDetectPct: -12,
    reducesAlert: true,
    desc: 'Cleans intrusion telemetry and rotates session indicators to lower Alert / Trace % before lockout.'
  }
});

export const HACK_TARGET_PRESETS = Object.freeze({
  home_soho: {
    key: 'home_soho',
    label: 'Home Wi-Fi Router / Smart Lock / Consumer PC',
    targetName: 'Consumer Wi-Fi & Smart Lock',
    networkIsolation: 'wireless_local',
    patchLevel: 'unpatched',
    authDefense: 'password_only',
    monitoringTier: 'none',
    passwordPolicy: 'common_dict',
    hashKdf: 'wpa2_pbkdf2',
    recommendedVector: 'proximal_wireless',
    recommendedMethod: 'cred_crack',
    notes: 'Typical consumer WPA2 router or residential smart lock; weak dictionary password and zero active monitoring.'
  },
  small_biz_lan: {
    key: 'small_biz_lan',
    label: 'Small Business / Warehouse Office LAN',
    targetName: 'Warehouse Office LAN',
    networkIsolation: 'internet_exposed',
    patchLevel: 'unpatched',
    authDefense: 'sms_push_mfa',
    monitoringTier: 'basic_av_logs',
    passwordPolicy: 'mixed_8',
    hashKdf: 'fast_md5_ntlm',
    recommendedVector: 'remote_wan',
    recommendedMethod: 'exploit_cve',
    notes: 'Unpatched VPN/file server with reused NTLM hashes and basic antivirus logs.'
  },
  cctv_iot_badge: {
    key: 'cctv_iot_badge',
    label: 'Facility CCTV NVR & RFID Access Controller',
    targetName: 'Facility CCTV & Badge Controller',
    networkIsolation: 'wireless_local',
    patchLevel: 'legacy_eol',
    authDefense: 'password_only',
    monitoringTier: 'basic_av_logs',
    passwordPolicy: 'pin_4_6',
    hashKdf: 'fast_md5_ntlm',
    recommendedVector: 'proximal_wireless',
    recommendedMethod: 'rfid_badge_clone',
    notes: 'Legacy embedded security controller with proximal RFID readers and weak local PIN/default admin accounts.'
  },
  corp_enterprise: {
    key: 'corp_enterprise',
    label: 'Corporate Enterprise Network (AD + EDR + 24/7 SOC)',
    targetName: 'Corporate Enterprise Active Directory',
    networkIsolation: 'segmented_lan',
    patchLevel: 'standard_patched',
    authDefense: 'totp_app',
    monitoringTier: 'soc_24x7',
    passwordPolicy: 'passphrase_12',
    hashKdf: 'bcrypt_argon2',
    recommendedVector: 'internal_lan',
    recommendedMethod: 'exploit_cve',
    notes: 'Segmented VLANs, 24/7 SOC telemetry, TOTP MFA, and modern KDF password hashing.'
  },
  industrial_scada: {
    key: 'industrial_scada',
    label: 'Industrial SCADA / Power Grid PLC',
    targetName: 'Substation SCADA PLC',
    networkIsolation: 'air_gapped',
    patchLevel: 'legacy_eol',
    authDefense: 'none_default',
    monitoringTier: 'basic_av_logs',
    passwordPolicy: 'pin_4_6',
    hashKdf: 'fast_md5_ntlm',
    recommendedVector: 'physical_console',
    recommendedMethod: 'usb_implant',
    notes: 'Air-gapped legacy PLC with minimal authentication once physically bridged via USB or maintenance port.'
  },
  gov_scif_airgap: {
    key: 'gov_scif_airgap',
    label: 'Hardened Military / Gov SCIF (Air-Gapped + FIDO2)',
    targetName: 'Classified SCIF Workstation',
    networkIsolation: 'air_gapped',
    patchLevel: 'hardened_zt',
    authDefense: 'fido2_hw_key',
    monitoringTier: 'active_counter_trace',
    passwordPolicy: 'random_high',
    hashKdf: 'hw_secure_enclave',
    recommendedVector: 'physical_console',
    recommendedMethod: 'usb_implant',
    notes: 'Air-gapped zero-trust workstation with smartcard/FIDO2 auth, hardware encryption, and active tamper alerts.'
  },
  mobile_smartphone: {
    key: 'mobile_smartphone',
    label: 'Modern Encrypted Smartphone (Secure Enclave)',
    targetName: 'Encrypted Modern Smartphone',
    networkIsolation: 'wireless_local',
    patchLevel: 'hardened_zt',
    authDefense: 'fido2_hw_key',
    monitoringTier: 'basic_av_logs',
    passwordPolicy: 'pin_4_6',
    hashKdf: 'hw_secure_enclave',
    recommendedVector: 'physical_console',
    recommendedMethod: 'exploit_cve',
    notes: 'Hardware Secure Enclave enforces progressive lockout/wipe against brute-force PIN cracking; requires exploit or unlocked session.'
  },
  scifi_cyberdeck: {
    key: 'scifi_cyberdeck',
    label: 'Sci-Fi Corporate Mainframe / Active ICE Node',
    targetName: 'Megacorp Mainframe Node',
    networkIsolation: 'segmented_lan',
    patchLevel: 'hardened_zt',
    authDefense: 'fido2_hw_key',
    monitoringTier: 'active_counter_trace',
    passwordPolicy: 'random_high',
    hashKdf: 'bcrypt_argon2',
    recommendedVector: 'internal_lan',
    recommendedMethod: 'exploit_cve',
    notes: 'High-security sci-fi architecture with automated active trace countermeasures and hardened quantum-resistant KDF.'
  },
  custom: {
    key: 'custom',
    label: 'Custom Target System',
    targetName: 'Custom Target System',
    networkIsolation: 'segmented_lan',
    patchLevel: 'standard_patched',
    authDefense: 'password_only',
    monitoringTier: 'basic_av_logs',
    passwordPolicy: 'mixed_8',
    hashKdf: 'wpa2_pbkdf2',
    recommendedVector: 'remote_wan',
    recommendedMethod: 'exploit_cve',
    notes: ''
  }
});

export function createDefaultHackingState() {
  const p = HACK_TARGET_PRESETS.small_biz_lan;
  return {
    targetPreset: p.key,
    targetName: p.targetName,
    networkIsolation: p.networkIsolation,
    patchLevel: p.patchLevel,
    authDefense: p.authDefense,
    monitoringTier: p.monitoringTier,
    passwordPolicy: p.passwordPolicy,
    hashKdf: p.hashKdf,
    accessVector: p.recommendedVector,
    method: p.recommendedMethod,
    hardwareRig: 'field_laptop',
    exploitTier: 'public_script',
    operatorSkill: 5,
    timeBudgetMin: 15,
    underFire: false,
    hasInsideIntel: false,
    progressPct: 0,
    alertPct: 0,
    accessLevel: 'none', // none | foothold | admin_root
    lockoutActive: false,
    elapsedMin: 0,
    attempts: 0,
    notes: p.notes,
    lastRollOutcome: null
  };
}

export function normalizeHackingState(raw) {
  const def = createDefaultHackingState();
  if (!raw || typeof raw !== 'object') return def;
  const pick = (k, map, fb) => (map[k] ? k : fb);
  const num = (v, min, max, fb) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  const prog = Math.round(num(raw.progressPct, 0, 100, 0));
  const accLvl = prog >= 100
    ? 'admin_root'
    : (prog >= 50 || raw.accessLevel === 'foothold')
      ? 'foothold'
      : 'none';
  return {
    targetPreset: pick(raw.targetPreset, HACK_TARGET_PRESETS, def.targetPreset),
    targetName: String(raw.targetName || def.targetName).slice(0, 72),
    networkIsolation: pick(raw.networkIsolation, HACK_NETWORK_ISOLATIONS, def.networkIsolation),
    patchLevel: pick(raw.patchLevel, HACK_PATCH_LEVELS, def.patchLevel),
    authDefense: pick(raw.authDefense, HACK_AUTH_DEFENSES, def.authDefense),
    monitoringTier: pick(raw.monitoringTier, HACK_MONITORING_TIERS, def.monitoringTier),
    passwordPolicy: pick(raw.passwordPolicy, HACK_PASSWORD_POLICIES, def.passwordPolicy),
    hashKdf: pick(raw.hashKdf, HACK_HASH_KDFS, def.hashKdf),
    accessVector: pick(raw.accessVector, HACK_ACCESS_VECTORS, def.accessVector),
    method: pick(raw.method, HACK_METHOD_PRESETS, def.method),
    hardwareRig: pick(raw.hardwareRig, HACK_HARDWARE_RIGS, def.hardwareRig),
    exploitTier: pick(raw.exploitTier, HACK_EXPLOIT_TIERS, def.exploitTier),
    operatorSkill: round1(num(raw.operatorSkill, 1, 10, 5)),
    timeBudgetMin: Math.round(num(raw.timeBudgetMin, 1, 1440, 15)),
    underFire: Boolean(raw.underFire),
    hasInsideIntel: Boolean(raw.hasInsideIntel),
    progressPct: prog,
    alertPct: Math.round(num(raw.alertPct, 0, 100, 0)),
    accessLevel: accLvl,
    lockoutActive: Boolean(raw.lockoutActive) || Math.round(num(raw.alertPct, 0, 100, 0)) >= 100,
    elapsedMin: round1(num(raw.elapsedMin, 0, 99999, 0)),
    attempts: Math.max(0, Math.round(Number(raw.attempts) || 0)),
    notes: String(raw.notes || '').slice(0, 320),
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

export function formatCrackDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '< 1 s';
  if (seconds < 1) return `${Math.max(0.1, round1(seconds))} s`;
  if (seconds < 60) return `${Math.round(seconds)} s`;
  if (seconds < 3600) return `${round1(seconds / 60)} min`;
  if (seconds < 86400) return `${round1(seconds / 3600)} hr`;
  if (seconds < 86400 * 365) return `${round1(seconds / 86400)} days`;
  const yrs = seconds / (86400 * 365);
  if (yrs < 1000) return `${round1(yrs)} yrs`;
  if (yrs < 1e6) return `${Math.round(yrs / 1000)}k yrs (Infeasible)`;
  return '> 1M yrs (Computationally Infeasible)';
}

/**
 * Compute quantitative password/hash cracking duration from entropy (bits),
 * KDF hash cost, and attacker compute rig throughput (H/s).
 */
export function computeHashCrackMetrics({
  passwordPolicy = 'mixed_8',
  hashKdf = 'wpa2_pbkdf2',
  hardwareRig = 'field_laptop',
  timeBudgetMin = 15,
  hasInsideIntel = false
} = {}) {
  const pol = HACK_PASSWORD_POLICIES[passwordPolicy] || HACK_PASSWORD_POLICIES.mixed_8;
  const kdf = HACK_HASH_KDFS[hashKdf] || HACK_HASH_KDFS.wpa2_pbkdf2;
  const rig = HACK_HARDWARE_RIGS[hardwareRig] || HACK_HARDWARE_RIGS.field_laptop;

  // Inside intel (targeted wordlist / OSINT) trims ~6 bits of effective password entropy
  const effEntropyBits = Math.max(8, pol.entropyBits - (hasInsideIntel ? 6 : 0));
  const medianGuesses = Math.pow(2, effEntropyBits - 1);
  const effHashRate = Math.max(0.05, rig.baseHashPerSec * kdf.rateMult);
  const crackSec = medianGuesses / effHashRate;
  const budgetSec = Math.max(60, (Number(timeBudgetMin) || 15) * 60);
  const ratio = crackSec / budgetSec;

  // Probability modifier derived from ratio of crack time vs available tactical time budget
  let crackChanceModPct = 0;
  let feasibility = 'Feasible in Time Window';
  if (kdf.onlineRateLimited) {
    crackChanceModPct = -52;
    feasibility = 'Hardware Rate-Limited / Lockout Wall';
  } else if (ratio <= 0.25) {
    crackChanceModPct = 22;
    feasibility = 'Rapid Crack (Well Within Window)';
  } else if (ratio <= 1.0) {
    crackChanceModPct = 8;
    feasibility = 'Cracks Within Time Budget';
  } else if (ratio <= 6.0) {
    crackChanceModPct = -12;
    feasibility = 'Tight Window (Partial Keyspace Covered)';
  } else if (ratio <= 60) {
    crackChanceModPct = -30;
    feasibility = 'Slow Crack (Low Keyspace Coverage)';
  } else {
    crackChanceModPct = -55;
    feasibility = 'Computationally Infeasible in Window';
  }

  return {
    entropyBits: effEntropyBits,
    effHashRate,
    crackSec,
    crackLabel: formatCrackDuration(crackSec),
    budgetSec,
    feasibility,
    crackChanceModPct
  };
}

/**
 * Evaluate live Hacking / Cyber Intrusion odds, hard physical/auth gates,
 * cracking duration, and SOC/IDS detection risk.
 */
export function evaluateHackingScenario(rawState) {
  const st = normalizeHackingState(rawState);
  const iso = HACK_NETWORK_ISOLATIONS[st.networkIsolation];
  const vec = HACK_ACCESS_VECTORS[st.accessVector];
  const patch = HACK_PATCH_LEVELS[st.patchLevel];
  const auth = HACK_AUTH_DEFENSES[st.authDefense];
  const mon = HACK_MONITORING_TIERS[st.monitoringTier];
  const meth = HACK_METHOD_PRESETS[st.method];
  const rig = HACK_HARDWARE_RIGS[st.hardwareRig];
  const exp = HACK_EXPLOIT_TIERS[st.exploitTier];

  const effSkill = clamp(scaleSkillValue(st.operatorSkill), 1, 10);
  const crack = computeHashCrackMetrics({
    passwordPolicy: st.passwordPolicy,
    hashKdf: st.hashKdf,
    hardwareRig: st.hardwareRig,
    timeBudgetMin: st.timeBudgetMin,
    hasInsideIntel: st.hasInsideIntel
  });

  // Check Hard Physical / Logical Gates
  let blockedReason = '';
  if (st.lockoutActive && st.method !== 'cover_tracks') {
    blockedReason = 'LOCKED OUT — Credentials revoked / SOC isolated session. Reset session or pivot physically.';
  } else if (!iso.allowedVectors.includes(vec.key)) {
    blockedReason = `${iso.label} blocks ${vec.shortLabel} — requires ${iso.allowedVectors.map((k) => HACK_ACCESS_VECTORS[k]?.shortLabel || k).join(' or ')}.`;
  } else if (meth.requiresPhysical && vec.key !== 'physical_console') {
    blockedReason = `${meth.label} strictly requires Physical Terminal / USB Access.`;
  } else if (meth.requiresProximalOrPhys && vec.key === 'remote_wan') {
    blockedReason = `${meth.label} cannot be executed over Remote WAN — move within Proximal RF range (≤ 30 m) or Physical access.`;
  } else if (meth.requiresFoothold && st.accessLevel === 'none') {
    blockedReason = 'Lateral Movement / PrivEsc requires an Initial Foothold (reach >= 50% Progress first).';
  } else if (meth.key === 'phish_social' && auth.blocksPhish) {
    blockedReason = 'FIDO2 / Hardware Smartcard cryptographic origin-binding blocks credential phishing.';
  } else if (meth.key === 'cover_tracks' && st.alertPct <= 0) {
    blockedReason = 'Alert / Trace is already 0% — no intrusion logs to scrub yet.';
  }

  const factors = [`Skill ${effSkill.toFixed(1)}`];
  let rawChance = 44 + (effSkill - 5) * 7.2 + vec.modPct - iso.diffPenPct + rig.modPct;
  if (st.hasInsideIntel) {
    rawChance += 12;
    factors.push('Inside Intel +12%');
  }
  if (st.underFire) {
    rawChance -= 14;
    factors.push('Under Fire / Stress -14%');
  }
  if (st.alertPct >= 60) {
    const alertPen = st.alertPct >= 85 ? 20 : 12;
    rawChance -= alertPen;
    factors.push(`Active SOC Hunt -${alertPen}%`);
  }

  // Method-specific engineering terms
  if (meth.key === 'cred_crack') {
    rawChance += crack.crackChanceModPct + Math.round(auth.modPct * 0.5);
    factors.push(`Crack ${crack.crackLabel} (${crack.crackChanceModPct >= 0 ? '+' : ''}${crack.crackChanceModPct}%)`);
  } else if (meth.key === 'exploit_cve') {
    rawChance += patch.exploitModPct + exp.modPct;
    factors.push(`${patch.key} (${patch.exploitModPct >= 0 ? '+' : ''}${patch.exploitModPct}%)`);
    if (exp.modPct) factors.push(`${exp.key} +${exp.modPct}%`);
  } else if (meth.key === 'rfid_badge_clone') {
    rawChance += Math.round(auth.modPct * 0.65) + patch.generalModPct;
    factors.push('Proximal RF/Badge Clone');
  } else if (meth.key === 'phish_social') {
    rawChance += Math.round(auth.modPct * 0.45) + 6;
    factors.push('Human Operator Vector');
  } else if (meth.key === 'usb_implant') {
    rawChance += patch.generalModPct + exp.modPct * 0.6 + 8;
    factors.push('Direct Hardware/USB Drop');
  } else if (meth.key === 'lateral_pivot') {
    rawChance += patch.exploitModPct * 0.6 + exp.modPct * 0.7 - (st.networkIsolation === 'segmented_lan' ? 8 : 0);
    factors.push('Foothold → Root Pivot');
  } else if (meth.key === 'cover_tracks') {
    rawChance += 12 - Math.round(mon.baseDetectPct * 0.35);
    factors.push('Log Scrubbing');
  }

  // Time budget bonus/penalty vs method baseline duration
  const timeRatio = st.timeBudgetMin / Math.max(1, meth.durationMin);
  if (timeRatio < 0.5) {
    rawChance -= 14;
    factors.push('Rushed Window -14%');
  } else if (timeRatio >= 3.0 && meth.key !== 'cred_crack') {
    rawChance += 8;
    factors.push('Careful Recon +8%');
  }

  const chancePct = blockedReason ? 0 : Math.round(clamp(rawChance, 4, 96));

  // SOC / IDS Detection probability per attempt
  let rawDetect = mon.baseDetectPct + meth.baseDetectPct + iso.detectModPct + vec.detectModPct + (meth.key === 'exploit_cve' ? exp.detectModPct : 0) - (effSkill - 5) * 2.5;
  if (st.underFire) rawDetect += 8;
  if (st.hasInsideIntel) rawDetect -= 6;
  const detectPct = blockedReason ? 0 : Math.round(clamp(rawDetect, 2, 95));

  // Verdict badge text
  let verdict = 'Moderate Intrusion Odds';
  let verdictTone = 'warn';
  if (st.accessLevel === 'admin_root') {
    verdict = 'ROOT / OBJECTIVE COMPROMISED';
    verdictTone = 'ok';
  } else if (st.lockoutActive) {
    verdict = 'SESSION BURNED / LOCKED OUT';
    verdictTone = 'danger';
  } else if (blockedReason) {
    verdict = 'VECTOR BLOCKED';
    verdictTone = 'danger';
  } else if (chancePct >= 70 && detectPct <= 30) {
    verdict = 'Clean Covert Vector';
    verdictTone = 'ok';
  } else if (chancePct >= 50) {
    verdict = detectPct >= 45 ? 'Viable — High Trace Risk' : 'Viable Intrusion Vector';
    verdictTone = 'warn';
  } else {
    verdict = 'Hardened Target — Low Odds';
    verdictTone = 'danger';
  }

  return {
    state: st,
    effSkill: round1(effSkill),
    blockedReason,
    chancePct,
    detectPct,
    crack,
    durationMin: meth.durationMin,
    progressGainPct: meth.progressGainPct,
    alertGainMult: mon.alertGainMult,
    verdict,
    verdictTone,
    factors
  };
}

/**
 * Execute one intrusion attempt (tabletop d100 roll), updating Progress %, Access Level,
 * SOC Alert / Trace %, Lockout state, and elapsed time.
 */
export function applyHackingAttempt(rawState, rawRoll = null, rng = Math.random) {
  const ev = evaluateHackingScenario(rawState);
  const next = Object.assign({}, ev.state);

  if (ev.blockedReason) {
    next.lastRollOutcome = {
      blocked: true,
      success: false,
      roll: null,
      chancePct: 0,
      summary: `Blocked: ${ev.blockedReason}`
    };
    return { state: next, evalRes: ev, outcome: next.lastRollOutcome };
  }

  const hasCustom = Number.isFinite(Number(rawRoll)) && rawRoll !== null && rawRoll !== '' && Number(rawRoll) >= 1 && Number(rawRoll) <= 100;
  const roll = hasCustom ? Math.round(Number(rawRoll)) : (Math.floor((rng || Math.random)() * 100) + 1);
  const success = roll <= ev.chancePct;
  const critSuccess = success && roll <= Math.max(4, Math.round(ev.chancePct * 0.18));
  const critFail = !success && roll >= 94;

  next.attempts += 1;
  next.elapsedMin = round1(next.elapsedMin + ev.durationMin);

  const meth = HACK_METHOD_PRESETS[next.method];
  let progDelta = 0;
  let alertDelta = 0;
  let detail = '';

  if (meth.reducesAlert) {
    if (success) {
      alertDelta = -(critSuccess ? 38 : 24);
      next.alertPct = clamp(next.alertPct + alertDelta, 0, 100);
      if (next.alertPct < 100) next.lockoutActive = false;
      detail = `Logs scrubbed (${alertDelta}% Alert → ${next.alertPct}%).`;
    } else {
      alertDelta = Math.round((critFail ? 22 : 10) * ev.alertGainMult);
      next.alertPct = clamp(next.alertPct + alertDelta, 0, 100);
      detail = `Scrubbing triggered anomaly (+${alertDelta}% Alert → ${next.alertPct}%).`;
    }
  } else if (success) {
    progDelta = Math.round(ev.progressGainPct * (critSuccess ? 1.45 : 1.0));
    next.progressPct = clamp(next.progressPct + progDelta, 0, 100);
    // Even successful loud actions generate some telemetry against active SOC/EDR
    const quietPass = critSuccess ? 0 : Math.max(0, Math.round((ev.detectPct - 18) * 0.35 * ev.alertGainMult));
    alertDelta = quietPass;
    next.alertPct = clamp(next.alertPct + alertDelta, 0, 100);
    if (next.progressPct >= 100) {
      next.accessLevel = 'admin_root';
      detail = `ROOT / FULL OBJECTIVE ACCESS ACHIEVED (+${progDelta}% Progress${alertDelta > 0 ? `, +${alertDelta}% Trace` : ', Zero Trace'})!`;
    } else if (next.progressPct >= 50 && next.accessLevel === 'none') {
      next.accessLevel = 'foothold';
      detail = `INITIAL FOOTHOLD GAINED (${next.progressPct}% Progress${alertDelta > 0 ? `, +${alertDelta}% Trace` : ''}) — Lateral Movement / PrivEsc unlocked!`;
    } else {
      detail = `Intrusion advanced +${progDelta}% (${next.progressPct}% total${alertDelta > 0 ? `, +${alertDelta}% Trace` : ''}).`;
    }
  } else {
    // Failed attempt spikes SOC/IDS trace proportional to monitoring tier
    alertDelta = Math.max(6, Math.round((ev.detectPct * 0.72 + (critFail ? 26 : 8)) * ev.alertGainMult));
    next.alertPct = clamp(next.alertPct + alertDelta, 0, 100);
    detail = critFail
      ? `CRITICAL DETECTION SPIKE (+${alertDelta}% Trace → ${next.alertPct}%) — IDS flagged payload!`
      : `Attempt stalled (+${alertDelta}% Trace → ${next.alertPct}%).`;
  }

  if (next.alertPct >= 100 && HACK_MONITORING_TIERS[next.monitoringTier]?.lockoutRisk) {
    next.lockoutActive = true;
    detail += ' [LOCKOUT TRIGGERED — SOC ISOLATED SESSION!]';
  }

  const outcome = {
    blocked: false,
    success,
    critSuccess,
    critFail,
    roll,
    isAuto: !hasCustom,
    chancePct: ev.chancePct,
    progDelta,
    alertDelta,
    summary: `${success ? (critSuccess ? 'CRIT SUCCESS' : 'PASSED') : (critFail ? 'CRIT FAIL' : 'FAILED')} (${hasCustom ? 'Roll' : 'Auto'} ${roll} ${success ? '≤' : '>'} ${ev.chancePct}%) — ${detail}`
  };
  next.lastRollOutcome = outcome;

  return { state: normalizeHackingState(next), evalRes: evaluateHackingScenario(next), outcome };
}
