/**
 * Global Realism & Difficulty Settings (pure zero-DOM module).
 * Every multiplier defaults to 1.00 (realistic simulation baseline).
 */

export const DEFAULT_GAME_SETTINGS = Object.freeze({
  skillEffectiveness: 1.0,
  aimDispersionScale: 1.0,
  actionPaceScale: 1.0,
  woundDeadliness: 1.0,
  bleedRateScale: 1.0,
  woundEffectsScale: 1.0,
  knockdownScale: 1.0,
  medicalCareScale: 1.0,
  hazardSeverityScale: 1.0
});

export const GAME_SETTINGS_META = [
  {
    key: 'skillEffectiveness',
    group: 'skills',
    label: 'Skill Effectiveness',
    min: 0.4,
    max: 2.0,
    step: 0.05,
    unit: '×',
    hint: 'Scales effective combat, marksmanship, melee, driving & skill levels (< 1.0 makes checks harder, > 1.0 sharpens skilled performance).'
  },
  {
    key: 'aimDispersionScale',
    group: 'skills',
    label: 'Firearm / Bow Dispersion & Sway',
    min: 0.4,
    max: 2.0,
    step: 0.05,
    unit: '×',
    hint: 'Scales breathing sway, trigger handling, movement dispersion & recoil climb (< 1.0 tighter groups, > 1.0 wider spread).'
  },
  {
    key: 'actionPaceScale',
    group: 'skills',
    label: 'Action & Reaction Speed',
    min: 0.5,
    max: 2.0,
    step: 0.05,
    unit: '×',
    hint: 'Scales combat action speed, dope calculation & OODA decision pace (> 1.0 faster heroic actions, < 1.0 slower tactical pace).'
  },
  {
    key: 'woundDeadliness',
    group: 'deadliness',
    label: 'Wound Deadliness & Mortality',
    min: 0.25,
    max: 2.5,
    step: 0.05,
    unit: '×',
    hint: 'Scales organ/tissue mortality odds, critical survival windows & fatal blood-loss thresholds (< 1.0 more forgiving, > 1.0 deadlier).'
  },
  {
    key: 'bleedRateScale',
    group: 'deadliness',
    label: 'Bleeding & Exsanguination Rate',
    min: 0.25,
    max: 2.5,
    step: 0.05,
    unit: '×',
    hint: 'Scales external, packable, internal arterial & burn plasma loss rates (mL/sec).'
  },
  {
    key: 'woundEffectsScale',
    group: 'effects',
    label: 'Pain, Shock, Stun & Penalties',
    min: 0.0,
    max: 2.5,
    step: 0.05,
    unit: '×',
    hint: 'Scales acute stun/incapacitation chances, pain/concussion accumulation, and ongoing stat/aim penalties (0.00 disables wound penalties).'
  },
  {
    key: 'knockdownScale',
    group: 'effects',
    label: 'Knockdown Chance',
    min: 0.0,
    max: 2.5,
    step: 0.05,
    unit: '×',
    hint: 'Scales physical knockdown probability from ballistic impulse, armor slam, and melee strikes.'
  },
  {
    key: 'medicalCareScale',
    group: 'care',
    label: 'First Aid & Trauma Care Effectiveness',
    min: 0.25,
    max: 2.5,
    step: 0.05,
    unit: '×',
    hint: 'Scales IV resuscitation, clot stabilization, pain/concussion recovery & survival care benefits.'
  },
  {
    key: 'hazardSeverityScale',
    group: 'care',
    label: 'Burns, Hazards & Thermal Stress',
    min: 0.25,
    max: 2.5,
    step: 0.05,
    unit: '×',
    hint: 'Scales thermal burns, chemical/electric/radiation hazard load & environmental temperature stress.'
  }
];

export const GAME_SETTING_PRESETS = {
  realistic: {
    label: 'Realistic Baseline (Default)',
    summary: 'Pure physics & physiological simulation (all sliders at 1.00×).',
    values: Object.assign({}, DEFAULT_GAME_SETTINGS)
  },
  cinematic: {
    label: 'Cinematic Action (Forgiving)',
    summary: 'Sharper aim, faster actions, lower mortality & slower bleedout.',
    values: {
      skillEffectiveness: 1.25,
      aimDispersionScale: 0.75,
      actionPaceScale: 1.20,
      woundDeadliness: 0.55,
      bleedRateScale: 0.55,
      woundEffectsScale: 0.65,
      knockdownScale: 0.70,
      medicalCareScale: 1.40,
      hazardSeverityScale: 0.75
    }
  },
  heroic: {
    label: 'Heroic Pulp (Low Lethality)',
    summary: 'High skill competence, minimal wound penalties, forgiving survival.',
    values: {
      skillEffectiveness: 1.35,
      aimDispersionScale: 0.65,
      actionPaceScale: 1.25,
      woundDeadliness: 0.35,
      bleedRateScale: 0.40,
      woundEffectsScale: 0.40,
      knockdownScale: 0.50,
      medicalCareScale: 1.65,
      hazardSeverityScale: 0.50
    }
  },
  hardcore: {
    label: 'Gritty / Hardcore (Brutal)',
    summary: 'Harsher sway, punishing shock/bleeding, and unforgiving trauma mortality.',
    values: {
      skillEffectiveness: 0.90,
      aimDispersionScale: 1.25,
      actionPaceScale: 0.90,
      woundDeadliness: 1.45,
      bleedRateScale: 1.50,
      woundEffectsScale: 1.40,
      knockdownScale: 1.35,
      medicalCareScale: 0.80,
      hazardSeverityScale: 1.35
    }
  }
};

const META_BY_KEY = Object.fromEntries(GAME_SETTINGS_META.map((m) => [m.key, m]));

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function normalizeGameSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  GAME_SETTINGS_META.forEach((m) => {
    const num = Number(src[m.key]);
    const val = Number.isFinite(num) ? clamp(num, m.min, m.max) : DEFAULT_GAME_SETTINGS[m.key];
    out[m.key] = Math.round(val * 100) / 100;
  });
  return out;
}

let activeGameSettings = Object.assign({}, DEFAULT_GAME_SETTINGS);

export function syncGameSettings(raw) {
  activeGameSettings = normalizeGameSettings(raw);
  return activeGameSettings;
}

export function getGameSettings() {
  return activeGameSettings;
}

export function areGameSettingsDefault(settings = activeGameSettings) {
  const s = settings || DEFAULT_GAME_SETTINGS;
  return GAME_SETTINGS_META.every((m) => Math.abs((Number(s[m.key]) ?? 1) - DEFAULT_GAME_SETTINGS[m.key]) < 0.005);
}

/** Scale a 1-10 skill rating cleanly by `skillEffectiveness` (identity at 1.00). */
export function scaleSkillValue(rawSkill, settings = activeGameSettings) {
  const base = clamp(Number.isFinite(rawSkill) ? rawSkill : 5, 1, 10);
  const mult = Number.isFinite(settings?.skillEffectiveness) ? settings.skillEffectiveness : 1.0;
  if (Math.abs(mult - 1.0) < 0.001) return base;
  return Math.round(clamp(base * mult, 1, 10) * 10) / 10;
}

/** Proportional-hazard survival probability scaling (`p^mult`, exact identity at 1.00). */
export function scaleSurvivalProb(prob01, mult = 1.0) {
  const p = clamp(Number.isFinite(prob01) ? prob01 : 0.99, 0.005, 0.999);
  const m = Number.isFinite(mult) ? Math.max(0.05, mult) : 1.0;
  if (Math.abs(m - 1.0) < 0.001) return p;
  return clamp(Math.pow(p, m), 0.005, 0.999);
}

/** Complement-hazard event probability scaling (`1 - (1 - p)^mult`, exact 0 at 0, exact p at 1.00). */
export function scaleEventProb(prob01, mult = 1.0) {
  const p = clamp(Number.isFinite(prob01) ? prob01 : 0, 0, 0.995);
  const m = Number.isFinite(mult) ? Math.max(0, mult) : 1.0;
  if (m <= 0.0001) return 0;
  if (Math.abs(m - 1.0) < 0.001) return p;
  return clamp(1 - Math.pow(1 - p, m), 0, 0.995);
}
