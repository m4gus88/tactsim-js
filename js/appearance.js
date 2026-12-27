/**
 * Personal Hygiene, Clothing Style / Cleanliness, Physical Presentation & Scent Engine (zero DOM).
 * Single-source model shared across:
 * - Character Sheet & Campaign Survival (`hygienePct`, `bloodstained`, `outfitStyle`, `appearanceTrait`)
 * - Medical & Clinical Sepsis risk (`hygieneSepsisMult`)
 * - Social Solvers (Deception, Negotiation, Coercion / Intimidation, Interrogation)
 * - Sensory Fieldcraft (Hunting downwind scent reach & Stealth canine/animal olfactory detection)
 */

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

export const OUTFIT_STYLE_PRESETS = Object.freeze({
  rags_tattered: {
    key: 'rags_tattered',
    label: 'Rags / Tattered / Improvised',
    shortLabel: 'Rags',
    socialModPct: -12,
    authorityModPct: -10,
    menaceModPct: 2
  },
  work_field: {
    key: 'work_field',
    label: 'Field / Tactical / Workwear',
    shortLabel: 'Field / Tactical',
    socialModPct: 0,
    authorityModPct: 2,
    menaceModPct: 4
  },
  civilian_everyday: {
    key: 'civilian_everyday',
    label: 'Everyday Civilian / Streetwear',
    shortLabel: 'Civilian',
    socialModPct: 2,
    authorityModPct: -2,
    menaceModPct: -2
  },
  official_uniform: {
    key: 'official_uniform',
    label: 'Crisp Uniform / Official Insignia',
    shortLabel: 'Uniform',
    socialModPct: 6,
    authorityModPct: 12,
    menaceModPct: 4
  },
  formal_tailored: {
    key: 'formal_tailored',
    label: 'Formal / Tailored / High-Status',
    shortLabel: 'Formal',
    socialModPct: 12,
    authorityModPct: 8,
    menaceModPct: -4
  }
});

export const APPEARANCE_TRAIT_PRESETS = Object.freeze({
  unremarkable: {
    key: 'unremarkable',
    label: 'Unremarkable / Blends In (+4% Deception)',
    shortLabel: 'Unremarkable',
    negModPct: 0,
    decepModPct: 4,
    coercModPct: 0
  },
  polished_striking: {
    key: 'polished_striking',
    label: 'Well-Groomed / Commanding (+8% Neg, +6% Decep)',
    shortLabel: 'Well-Groomed',
    negModPct: 8,
    decepModPct: 6,
    coercModPct: 2
  },
  weather_beaten: {
    key: 'weather_beaten',
    label: 'Weathered / Rugged / Road-Worn (+4% Intim)',
    shortLabel: 'Weathered',
    negModPct: -2,
    decepModPct: 0,
    coercModPct: 4
  },
  scarred_imposing: {
    key: 'scarred_imposing',
    label: 'Scarred / Hard-Faced / Imposing (+10% Intim, -6% Social)',
    shortLabel: 'Scarred / Imposing',
    negModPct: -6,
    decepModPct: -6,
    coercModPct: 10
  },
  unkempt_gaunt: {
    key: 'unkempt_gaunt',
    label: 'Disheveled / Gaunt / Haggard (-10% Neg, -8% Decep)',
    shortLabel: 'Haggard',
    negModPct: -10,
    decepModPct: -8,
    coercModPct: 2
  }
});

export const HYGIENE_TIERS = Object.freeze({
  clean: {
    key: 'clean',
    label: 'Clean & Fresh',
    sepsisMult: 1.0,
    scentMult: 1.0,
    socialModPct: 4,
    menaceBonusPct: 0,
    tone: 'good'
  },
  dusty_sweaty: {
    key: 'dusty_sweaty',
    label: 'Dusty / Sweaty',
    sepsisMult: 1.12,
    scentMult: 1.25,
    socialModPct: -2,
    menaceBonusPct: 0,
    tone: 'warn'
  },
  grimy_muddy: {
    key: 'grimy_muddy',
    label: 'Grimy / Muddy / Odorous',
    sepsisMult: 1.28,
    scentMult: 1.50,
    socialModPct: -10,
    menaceBonusPct: 2,
    tone: 'warn'
  },
  filthy_bloodied: {
    key: 'filthy_bloodied',
    label: 'Filthy / Blood-Soaked',
    sepsisMult: 1.45,
    scentMult: 1.75,
    socialModPct: -18,
    menaceBonusPct: 8,
    tone: 'bad'
  }
});

export const SCENT_PROFILE_PRESETS = Object.freeze({
  scent_masked: {
    key: 'scent_masked',
    label: 'Scent-Masked / Earth-Rubbed / Scent-Free (0.55× Odor)',
    scentMult: 0.55
  },
  clean_neutral: {
    key: 'clean_neutral',
    label: 'Clean / Normal Human Scent (1.0×)',
    scentMult: 1.0
  },
  smoke_soap_cologne: {
    key: 'smoke_soap_cologne',
    label: 'Campfire Smoke / Perfumed Soap / Cologne (1.40× Odor)',
    scentMult: 1.40
  },
  heavy_sweat_blood: {
    key: 'heavy_sweat_blood',
    label: 'Days Unwashed Sweat / Mud / Fresh Blood (1.75× Odor)',
    scentMult: 1.75
  }
});

export const DECEP_PRESENTATION_PRESETS = Object.freeze({
  matched_clean: {
    key: 'matched_clean',
    label: 'Role-Matched, Clean & Well-Groomed (+6%)',
    modPct: 6
  },
  casual_neutral: {
    key: 'casual_neutral',
    label: 'Neutral / Ordinary Street Appearance (+0%)',
    modPct: 0
  },
  mismatched_outfit: {
    key: 'mismatched_outfit',
    label: 'Out-of-Place / Wrong Dress Tier (-10%)',
    modPct: -10
  },
  dirty_unkempt: {
    key: 'dirty_unkempt',
    label: 'Dirty, Sweaty, Odorous or Disheveled (-14%)',
    modPct: -14
  },
  filthy_bloodied: {
    key: 'filthy_bloodied',
    label: 'Visibly Filthy / Blood-Stained / Suspicious (-24%)',
    modPct: -24
  }
});

export const NEG_PRESENTATION_PRESETS = Object.freeze({
  polished_status: {
    key: 'polished_status',
    label: 'Polished / High-Status / Clean Attire (+8% Trust & Cred)',
    modPct: 8,
    walkRiskAdd: -4
  },
  neat_neutral: {
    key: 'neat_neutral',
    label: 'Clean & Practical / Neutral Presentation (+0%)',
    modPct: 0,
    walkRiskAdd: 0
  },
  scruffy_travel: {
    key: 'scruffy_travel',
    label: 'Dusty / Travel-Worn / Unkempt (-6%)',
    modPct: -6,
    walkRiskAdd: 4
  },
  filthy_battered: {
    key: 'filthy_battered',
    label: 'Filthy, Ragged or Bloodied (Signals Desperation, -14%)',
    modPct: -14,
    walkRiskAdd: 10
  }
});

export const COERCION_PRESENCE_PRESETS = Object.freeze({
  unremarkable: {
    key: 'unremarkable',
    label: 'Ordinary / Neutral Appearance (+0%)',
    modPct: 0,
    fightBackAdd: 0
  },
  authority_uniform: {
    key: 'authority_uniform',
    label: 'Crisp Official Uniform / Command Bearing (+8% Comply)',
    modPct: 8,
    fightBackAdd: -6
  },
  imposing_scarred: {
    key: 'imposing_scarred',
    label: 'Scarred / Rugged / Hardened Enforcer Look (+8% Menace)',
    modPct: 8,
    fightBackAdd: -2
  },
  bloodied_menacing: {
    key: 'bloodied_menacing',
    label: 'Blood-Spattered / Battle-Filthy Menace (+12% Terror)',
    modPct: 12,
    fightBackAdd: 4
  },
  disheveled_weak: {
    key: 'disheveled_weak',
    label: 'Ragged / Gaunt / Unconvincing Presence (-8%)',
    modPct: -8,
    fightBackAdd: 6
  }
});

export function getHygieneTierFromValues(hygienePct = 90, bloodstained = false) {
  const pct = clamp(Number.isFinite(Number(hygienePct)) ? Number(hygienePct) : 90, 0, 100);
  if (bloodstained || pct < 20) return HYGIENE_TIERS.filthy_bloodied;
  if (pct < 45) return HYGIENE_TIERS.grimy_muddy;
  if (pct < 75) return HYGIENE_TIERS.dusty_sweaty;
  return HYGIENE_TIERS.clean;
}

export function resolveCombatantAppearance(combatant) {
  const outfitStyle = OUTFIT_STYLE_PRESETS[combatant?.outfitStyle] ? combatant.outfitStyle : 'work_field';
  const appearanceTrait = APPEARANCE_TRAIT_PRESETS[combatant?.appearanceTrait] ? combatant.appearanceTrait : 'unremarkable';
  const surv = combatant?.medical?.survival || {};
  const hygienePct = clamp(Number.isFinite(Number(surv.hygienePct)) ? Number(surv.hygienePct) : 90, 0, 100);
  const bloodstained = Boolean(surv.bloodstained);
  const outfitSpec = OUTFIT_STYLE_PRESETS[outfitStyle];
  const traitSpec = APPEARANCE_TRAIT_PRESETS[appearanceTrait];
  const hygieneSpec = getHygieneTierFromValues(hygienePct, bloodstained);

  return {
    outfitStyle,
    outfitSpec,
    appearanceTrait,
    traitSpec,
    hygienePct: Math.round(hygienePct),
    bloodstained,
    hygieneTier: hygieneSpec.key,
    hygieneSpec,
    summaryLabel: `${outfitSpec.shortLabel} • ${hygieneSpec.label} (${Math.round(hygienePct)}%)${bloodstained ? ' [Bloodied]' : ''}`
  };
}

export function deriveDeceptionPresentation(combatant) {
  const ap = resolveCombatantAppearance(combatant);
  if (ap.bloodstained || ap.hygienePct < 25) return 'filthy_bloodied';
  if (ap.hygienePct < 50 || ap.appearanceTrait === 'unkempt_gaunt' || ap.outfitStyle === 'rags_tattered') return 'dirty_unkempt';
  if (ap.outfitStyle === 'formal_tailored' || ap.outfitStyle === 'official_uniform' || ap.appearanceTrait === 'polished_striking') return 'matched_clean';
  return 'casual_neutral';
}

export function deriveNegotiationPresentation(combatant) {
  const ap = resolveCombatantAppearance(combatant);
  if (ap.bloodstained || ap.hygienePct < 25 || ap.outfitStyle === 'rags_tattered') return 'filthy_battered';
  if (ap.hygienePct < 55 || ap.appearanceTrait === 'unkempt_gaunt' || ap.appearanceTrait === 'scarred_imposing') return 'scruffy_travel';
  if ((ap.outfitStyle === 'formal_tailored' || ap.outfitStyle === 'official_uniform' || ap.appearanceTrait === 'polished_striking') && ap.hygienePct >= 70) {
    return 'polished_status';
  }
  return 'neat_neutral';
}

export function deriveCoercionPresence(combatant) {
  const ap = resolveCombatantAppearance(combatant);
  if (ap.bloodstained) return 'bloodied_menacing';
  if (ap.outfitStyle === 'official_uniform' && ap.hygienePct >= 55) return 'authority_uniform';
  if (ap.appearanceTrait === 'scarred_imposing' || ap.appearanceTrait === 'weather_beaten') return 'imposing_scarred';
  if (ap.appearanceTrait === 'unkempt_gaunt' || ap.outfitStyle === 'rags_tattered') return 'disheveled_weak';
  return 'unremarkable';
}

export function deriveScentProfile(combatant) {
  const ap = resolveCombatantAppearance(combatant);
  if (ap.bloodstained || ap.hygienePct < 45) return 'heavy_sweat_blood';
  if (ap.outfitStyle === 'formal_tailored' && ap.appearanceTrait === 'polished_striking' && ap.hygienePct >= 85) {
    return 'smoke_soap_cologne';
  }
  return 'clean_neutral';
}
