import { evaluateSightlineVisibility } from './visibility.js';

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

export const ENERGY_WEAPON_TYPES = Object.freeze({
  none: { key: 'none', label: 'Standard Kinetic / Projectile' },
  laser: { key: 'laser', label: 'Directed Thermal Laser (Optical Beam)' },
  plasma: { key: 'plasma', label: 'Magneto-Plasma Bolt (Thermal + Kinetic)' },
  emp: { key: 'emp', label: 'EMP / Ion Pulse Emitter (Electronics & Shields)' }
});

export const CYBERWARE_CATALOG = Object.freeze([
  {
    key: 'subdermal_weave',
    label: 'Subdermal Ceramic/Aramid Weave',
    hint: '+3.5 mm eq dermal armor vs projectiles/shrapnel, -18% external bleed; EMP-resilient',
    empSensitive: false,
    massKg: 1.8
  },
  {
    key: 'reflex_booster',
    label: 'Neural Reflex Booster (Synaptic Wire)',
    hint: '+1.5 Agility, +15% Action Pace, -25% OODA Reaction; EMP-sensitive',
    empSensitive: true,
    massKg: 0.4
  },
  {
    key: 'pain_editor',
    label: 'Cortical Pain Editor',
    hint: '-65% Pain Shock & Pain Skill Penalty; EMP-sensitive',
    empSensitive: true,
    massKg: 0.2
  },
  {
    key: 'cybereye_optics',
    label: 'Cybereye Multi-Spec Optics',
    hint: '+1.0 Marksmanship, Thermal + Low-Light sight boost; EMP-sensitive',
    empSensitive: true,
    massKg: 0.3
  },
  {
    key: 'stabilizer_servos',
    label: 'Gyro-Stabilized Servo Limbs',
    hint: '+1.5 Strength, +1.0 Melee Skill, -25% firearm recoil climb; EMP-sensitive',
    empSensitive: true,
    massKg: 3.2
  },
  {
    key: 'bio_monitor',
    label: 'Auto-Injector Bio-Monitor',
    hint: '-30% acute bleeding rate, faster concussion/shock recovery; EMP-sensitive',
    empSensitive: true,
    massKg: 0.3
  }
]);

const VALID_CYBERWARE_KEYS = new Set(CYBERWARE_CATALOG.map((c) => c.key));

export const ENERGY_SHIELD_PRESETS = Object.freeze({
  none: {
    key: 'none',
    label: 'No Energy Shield',
    capacityKj: 0,
    regenKjSec: 0,
    regenDelaySec: 4.0,
    thermalLeakPct: 100
  },
  light_belt: {
    key: 'light_belt',
    label: 'Light Kinetic Belt (1.5 kJ, 0.18 kJ/s)',
    capacityKj: 1.5,
    regenKjSec: 0.18,
    regenDelaySec: 4.0,
    thermalLeakPct: 18
  },
  combat_rig: {
    key: 'combat_rig',
    label: 'Combat Forcefield Harness (4.0 kJ, 0.35 kJ/s)',
    capacityKj: 4.0,
    regenKjSec: 0.35,
    regenDelaySec: 3.5,
    thermalLeakPct: 12
  },
  heavy_exo: {
    key: 'heavy_exo',
    label: 'Heavy Exo Deflector (9.0 kJ, 0.70 kJ/s)',
    capacityKj: 9.0,
    regenKjSec: 0.70,
    regenDelaySec: 3.0,
    thermalLeakPct: 6
  },
  veh_deflector: {
    key: 'veh_deflector',
    label: 'Vehicle / Mech Deflector Array (45 kJ, 3.5 kJ/s)',
    capacityKj: 45.0,
    regenKjSec: 3.5,
    regenDelaySec: 4.0,
    thermalLeakPct: 4
  }
});

/**
 * Normalize cyberware key list cleanly without duplicates.
 */
export function normalizeCyberwareList(raw) {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.map((k) => String(k || '').trim()).filter((k) => VALID_CYBERWARE_KEYS.has(k)))];
}

/**
 * Compute active cyberware modifiers for a combatant, honoring active EMP short-circuit timers.
 */
export function computeCombatantCyberwareBonuses(combatant) {
  const list = normalizeCyberwareList(combatant?.cyberware);
  const empDown = (combatant?.medical?.empDisruptedSec || 0) > 0;
  const active = new Set(list.filter((k) => {
    const spec = CYBERWARE_CATALOG.find((c) => c.key === k);
    return spec && (!spec.empSensitive || !empDown);
  }));

  return {
    installed: list,
    empDisrupted: empDown,
    empDisruptedSec: Math.round((combatant?.medical?.empDisruptedSec || 0) * 10) / 10,
    subdermalArmorMm: list.includes('subdermal_weave') ? 3.5 : 0,
    subdermalBleedMult: list.includes('subdermal_weave') ? 0.82 : 1.0,
    agilityAdd: active.has('reflex_booster') ? 1.5 : 0,
    actionPaceMult: active.has('reflex_booster') ? 1.15 : 1.0,
    oodaTimeMult: active.has('reflex_booster') ? 0.75 : 1.0,
    painMaskMult: active.has('pain_editor') ? 0.35 : 1.0,
    marksmanshipAdd: active.has('cybereye_optics') ? 1.0 : 0,
    hasCyberOptic: active.has('cybereye_optics'),
    strengthAdd: active.has('stabilizer_servos') ? 1.5 : 0,
    meleeSkillAdd: active.has('stabilizer_servos') ? 1.0 : 0,
    recoilMult: active.has('stabilizer_servos') ? 0.75 : 1.0,
    bioBleedMult: active.has('bio_monitor') ? 0.72 : 1.0
  };
}

/**
 * Normalize a personal or vehicle energy shield object.
 */
export function normalizeEnergyShield(rawShield, defaultPresetKey = 'none') {
  const fb = ENERGY_SHIELD_PRESETS[defaultPresetKey] || ENERGY_SHIELD_PRESETS.none;
  if (!rawShield || typeof rawShield !== 'object') {
    return {
      presetKey: fb.key,
      enabled: fb.key !== 'none' && fb.capacityKj > 0,
      capacityKj: fb.capacityKj,
      currentKj: fb.capacityKj,
      regenKjSec: fb.regenKjSec,
      regenDelaySec: fb.regenDelaySec,
      cooldownRemainingSec: 0,
      overloadedSec: 0
    };
  }
  const preset = ENERGY_SHIELD_PRESETS[rawShield.presetKey] || fb;
  const capacityKj = Number.isFinite(Number(rawShield.capacityKj))
    ? clamp(Number(rawShield.capacityKj), 0, 500)
    : preset.capacityKj;
  const enabled = rawShield.enabled !== undefined ? Boolean(rawShield.enabled) : (capacityKj > 0 && preset.key !== 'none');
  const currentKj = Number.isFinite(Number(rawShield.currentKj))
    ? clamp(Number(rawShield.currentKj), 0, Math.max(capacityKj, 0))
    : capacityKj;
  return {
    presetKey: ENERGY_SHIELD_PRESETS[rawShield.presetKey] ? rawShield.presetKey : preset.key,
    enabled,
    capacityKj: Math.round(capacityKj * 100) / 100,
    currentKj: Math.round(currentKj * 100) / 100,
    regenKjSec: Number.isFinite(Number(rawShield.regenKjSec)) ? clamp(Number(rawShield.regenKjSec), 0, 50) : preset.regenKjSec,
    regenDelaySec: Number.isFinite(Number(rawShield.regenDelaySec)) ? clamp(Number(rawShield.regenDelaySec), 0.2, 30) : preset.regenDelaySec,
    cooldownRemainingSec: Math.max(0, Number(rawShield.cooldownRemainingSec) || 0),
    overloadedSec: Math.max(0, Number(rawShield.overloadedSec) || 0)
  };
}

/**
 * Advance energy shield recharge timers and capacitor replenishment on the Encounter Clock.
 */
export function stepEnergyShield(rawShield, dtSec) {
  if (!rawShield || !rawShield.enabled || rawShield.capacityKj <= 0 || dtSec <= 0) return rawShield;
  if (rawShield.overloadedSec > 0) {
    rawShield.overloadedSec = Math.max(0, rawShield.overloadedSec - dtSec);
    if (rawShield.overloadedSec > 0) return rawShield;
  }
  if (rawShield.cooldownRemainingSec > 0) {
    rawShield.cooldownRemainingSec = Math.max(0, rawShield.cooldownRemainingSec - dtSec);
  }
  if (rawShield.cooldownRemainingSec <= 0 && rawShield.currentKj < rawShield.capacityKj) {
    rawShield.currentKj = Math.min(rawShield.capacityKj, Math.round((rawShield.currentKj + rawShield.regenKjSec * dtSec) * 1000) / 1000);
  }
  return rawShield;
}

/**
 * Intercept incoming kinetic, laser, plasma, or EMP energy against an active shield capacitor.
 * Returns how much leaked through (0..1) and mutates shield state when applyToState is true.
 */
export function interceptEnergyShield({
  shield,
  incomingKj = 0,
  empYieldKj = 0,
  damageKind = 'kinetic',
  applyToState = true
} = {}) {
  if (!shield || !shield.enabled || shield.capacityKj <= 0 || shield.currentKj <= 0 || shield.overloadedSec > 0) {
    return {
      active: Boolean(shield?.enabled),
      intercepted: false,
      blocked: false,
      leakedFraction: 1.0,
      absorbedKj: 0,
      remainingKj: shield ? Math.max(0, Number(shield.currentKj) || 0) : 0,
      overloaded: Boolean(shield?.overloadedSec > 0),
      note: shield?.overloadedSec > 0 ? 'Shield Overloaded (Bypassed)' : null
    };
  }

  const rawIncoming = Math.max(0.05, Number(incomingKj) || 0);
  const rawEmp = Math.max(0, Number(empYieldKj) || 0);
  const empDrainMultiplier = damageKind === 'emp' ? 3.5 : damageKind === 'plasma' ? 1.55 : 1.0;
  const totalDrainKj = rawIncoming * empDrainMultiplier + rawEmp * 3.5;

  const beforeKj = shield.currentKj;
  let remainingKj = Math.max(0, beforeKj - totalDrainKj);
  let overloaded = false;
  if (remainingKj <= 0.001 && (damageKind === 'emp' || rawEmp > 0)) {
    remainingKj = 0;
    overloaded = true;
  }

  const absorbedFraction = clamp(beforeKj / Math.max(0.05, totalDrainKj), 0, 1);
  const leakedFraction = damageKind === 'emp'
    ? clamp(1 - absorbedFraction * 0.72, 0.28, 1.0)
    : clamp(1 - absorbedFraction, 0, 1);

  if (applyToState) {
    shield.currentKj = Math.round(remainingKj * 100) / 100;
    shield.cooldownRemainingSec = shield.regenDelaySec || 3.5;
    if (overloaded) {
      shield.overloadedSec = Math.max(shield.overloadedSec || 0, 12.0);
    }
  }

  const blocked = leakedFraction <= 0.02;
  return {
    active: true,
    intercepted: true,
    blocked,
    overloaded,
    absorbedKj: Math.round((beforeKj - remainingKj) * 100) / 100,
    remainingKj: Math.round(remainingKj * 100) / 100,
    leakedFraction: Math.round(leakedFraction * 1000) / 1000,
    note: blocked
      ? `Energy Shield Absorbed (${Math.round(remainingKj * 10) / 10}/${shield.capacityKj} kJ left)`
      : overloaded
        ? 'Energy Shield COLLAPSED & EMP-OVERLOADED!'
        : `Energy Shield Saturated (${Math.round((1 - leakedFraction) * 100)}% absorbed, 0 kJ left)`
  };
}

/**
 * Evaluate zero-gravity / straight-line directed energy propagation (Laser, Plasma, EMP)
 * through Beer-Lambert atmospheric fog/rain/dust/smokeclouds.
 */
export function evaluateDirectedEnergyPropagation({
  weapon = null,
  ammo = null,
  rangeM = 25,
  shooter = null,
  target = null,
  environment = null,
  smokeClouds = [],
  obstacles = [],
  terrainFeatures = [],
  mapObjects = []
} = {}) {
  const mode = (ammo?.energyWeaponType && ENERGY_WEAPON_TYPES[ammo.energyWeaponType] && ammo.energyWeaponType !== 'none')
    ? ammo.energyWeaponType
    : (weapon?.energyWeaponType && ENERGY_WEAPON_TYPES[weapon.energyWeaponType] ? weapon.energyWeaponType : 'none');
  if (mode === 'none') return null;

  const safeRangeM = Math.max(0.5, Number(rangeM) || 25);
  const vis = evaluateSightlineVisibility({
    shooter,
    target,
    rangeM: safeRangeM,
    environment,
    smokeClouds,
    obstacles,
    terrainFeatures,
    mapObjects,
    opticKey: 'none'
  });

  // Base optical extinction; IR/Thermal lasers cut smoke better than visible beams, plasma drops faster in rain/air
  const beamPowerKw = Math.max(5, Number(ammo?.beamPowerKw ?? weapon?.beamPowerKw) || (mode === 'laser' ? 180 : mode === 'plasma' ? 240 : 45));
  const pulseSec = clamp(Number(ammo?.pulseDurationSec ?? weapon?.pulseDurationSec) || (mode === 'laser' ? 0.35 : mode === 'plasma' ? 0.25 : 0.15), 0.05, 3.0);
  const empYieldKj = Math.max(0, Number(ammo?.empYieldKj ?? weapon?.empYieldKj) || (mode === 'emp' ? 6.0 : mode === 'plasma' ? 1.2 : 0));

  let transmission = 1.0;
  let spotRadiusCm = 1.5;
  let heatFluxKwM2 = 0;
  let pulseEnergyKj = 0;

  if (mode === 'laser') {
    // Coherent IR laser suffers optical extinction tau * 0.72 (thermal blooming/aerosol scattering)
    const opticalTau = (vis.envOpticalDepth + vis.smokeOpticalDepth * 0.72) * 0.55;
    transmission = clamp(Math.exp(-opticalTau), 0.04, 1.0);
    // Diffraction + turbulence spot spread (~0.18 mrad divergence from 35mm emitter)
    spotRadiusCm = clamp(1.75 + safeRangeM * 0.018, 1.2, 16);
    const spotAreaM2 = Math.PI * Math.pow(spotRadiusCm * 0.01, 2);
    pulseEnergyKj = beamPowerKw * pulseSec * transmission;
    // Cap localized skin flux model scale so burn mechanics integrate cleanly without unphysical NaN
    heatFluxKwM2 = clamp((beamPowerKw * transmission) / Math.max(0.0005, spotAreaM2) * 0.012, 18, 1800);
  } else if (mode === 'plasma') {
    // Superheated magnetically contained plasmoid decays exponentially with air density & range
    const airRatio = clamp(Number.isFinite(Number(environment?.pressureHpa)) ? Number(environment.pressureHpa) / 1013.25 : 1.0, 0.02, 2.0);
    const plasmaDecay = Math.exp(-safeRangeM * (0.0045 * airRatio + (vis.smokeOpticalDepth * 0.08)));
    transmission = clamp(plasmaDecay, 0.08, 1.0);
    spotRadiusCm = clamp(3.2 + safeRangeM * 0.045, 2.5, 24);
    pulseEnergyKj = beamPowerKw * pulseSec * transmission;
    heatFluxKwM2 = clamp((pulseEnergyKj / Math.max(0.08, pulseSec)) * 6.5, 35, 1600);
  } else if (mode === 'emp') {
    // Directed microwave/EMP pulse drops by inverse distance exponent ~1.25 for focused dish emitter
    transmission = clamp(Math.pow(15 / Math.max(15, safeRangeM), 0.75), 0.12, 1.0);
    spotRadiusCm = clamp(12 + safeRangeM * 0.25, 12, 180);
    pulseEnergyKj = Math.round(empYieldKj * transmission * 100) / 100;
    heatFluxKwM2 = 0;
  }

  return {
    mode,
    modeLabel: ENERGY_WEAPON_TYPES[mode]?.label || mode.toUpperCase(),
    rangeM: safeRangeM,
    transmissionPct: Math.round(transmission * 100),
    transmission,
    beamPowerKw,
    pulseSec,
    pulseEnergyKj: Math.round(pulseEnergyKj * 100) / 100,
    empYieldKj: mode === 'emp' ? pulseEnergyKj : Math.round(empYieldKj * transmission * 100) / 100,
    heatFluxKwM2: Math.round(heatFluxKwM2 * 10) / 10,
    spotRadiusCm: Math.round(spotRadiusCm * 10) / 10,
    flightTimeSec: mode === 'laser' || mode === 'emp' ? 0.001 : Math.round((safeRangeM / 420) * 1000) / 1000,
    dropM: mode === 'laser' || mode === 'emp' ? 0 : Math.round(0.5 * 9.81 * (Number.isFinite(environment?.gravityG) ? environment.gravityG : 1.0) * Math.pow(safeRangeM / 420, 2) * 1000) / 1000
  };
}
