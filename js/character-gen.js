/**
 * Realistic Character Generation & Non-Combat Profession Skills Engine (zero DOM).
 *
 * Models:
 * 1. Truncated Gaussian (Box-Muller) Attribute Rolling:
 *    - Centers human physical attributes (Strength, Agility, Endurance) on 5.0 (sigma ~ 1.35)
 *      in 0.5-point steps, producing realistic bell-curve falloff (~68% in 3.5-6.5, <5% extreme).
 *    - Correlates adult height (cm) and BMI-derived body mass (kg) with rolled Strength & Endurance.
 * 2. Era-Aware Profession Catalog & Experience Tiers:
 *    - 22 realistic professions across Modern, Noir, WWII, Wild West, Medieval, Fantasy & Sci-Fi.
 *    - Rolls both combat skills (`skill`, `marksmanship`, `archerySkill`, `meleeSkill`, `throwSkill`, `magicSkill`)
 *      and 12 orthogonal `nonCombatSkills` (`medicine`, `stealth`, `perception`, `athletics`, `survival`,
 *      `mechanics`, `electronics`, `explosives`, `persuasion`, `deception`, `animals`, `piloting`),
 *      aligned with `docs/guides/skills-and-progression.md`.
 * 3. Smart Gear Suggestion & Database Commit:
 *    - Auto-matches firearms, ammo, melee weapons, shields, armor, helmets, optics & starter inventory
 *      against whatever gear catalog is currently loaded in `db`.
 */

import { computeEffectiveCapabilities, normalizeMedicalState } from './medical.js';
import { normalizeDecisionState } from './decision.js';
import { normalizeMoveQueue } from './movement.js';
import { normalizeMartialArtsList } from './martial-arts.js';
import { normalizePhysiologyTraits, getSpeciesSpec } from './species.js';
import { normalizeEnergyShield } from './scifi.js';
import { BODY_ARMOR_PRESETS, HELMET_PRESETS } from './terminal.js';
import { OUTFIT_STYLE_PRESETS, APPEARANCE_TRAIT_PRESETS } from './appearance.js';

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function roundHalf(v) {
  return Math.round((Number(v) || 0) * 2) / 2;
}

export function sampleGaussian(rng = Math.random) {
  const r = rng || Math.random;
  const u1 = Math.max(1e-9, r());
  const u2 = r();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/**
 * Roll a 1–10 stat in 0.5 increments with Gaussian bell-curve falloff around `mean`.
 */
export function rollGaussianStat(mean = 5.0, sigma = 1.35, min = 1, max = 10, rng = Math.random) {
  const raw = mean + sampleGaussian(rng) * sigma;
  return clamp(roundHalf(raw), min, max);
}

export const NON_COMBAT_SKILL_CATALOG = Object.freeze({
  medicine: { key: 'medicine', label: 'Medicine / First Aid', shortLabel: 'Medicine', hint: 'Field first aid, trauma surgery, disease & triage' },
  stealth: { key: 'stealth', label: 'Stealth & Infiltration', shortLabel: 'Stealth', hint: 'Sneaking, shadowing, concealment & sleight' },
  perception: { key: 'perception', label: 'Perception & Forensics', shortLabel: 'Perception', hint: 'Spotting, tracking, SDR counter-surveillance & crime scenes' },
  athletics: { key: 'athletics', label: 'Athletics / Climb & Swim', shortLabel: 'Athletics', hint: 'Climbing, rappelling, swimming, SCUBA & parachuting' },
  survival: { key: 'survival', label: 'Survival & Fieldcraft', shortLabel: 'Survival', hint: 'Fire, hunting, fishing, foraging, water, shelter & navigation' },
  mechanics: { key: 'mechanics', label: 'Mechanics, Locks & Craft', shortLabel: 'Mechanics', hint: 'Lockpicking, hotwiring, mechanical breaching & crafting/repair' },
  electronics: { key: 'electronics', label: 'Electronics, Comms & Cyber', shortLabel: 'Electronics', hint: 'Hacking, alarms/CCTV bypass, radio comms, drones & EW' },
  explosives: { key: 'explosives', label: 'Demolitions & EOD', shortLabel: 'Explosives', hint: 'EOD disarming, structural demolition & explosive breaching' },
  persuasion: { key: 'persuasion', label: 'Negotiation & Coercion', shortLabel: 'Persuasion', hint: 'Bargaining, intimidation, leadership & interrogation' },
  deception: { key: 'deception', label: 'Deception & Disguise', shortLabel: 'Deception', hint: 'Bluffing, social engineering, disguise, forgery & pickpocketing' },
  animals: { key: 'animals', label: 'Animal Handling & Riding', shortLabel: 'Animals', hint: 'Horsemanship, mounted control, K9 command & wild calming' },
  piloting: { key: 'piloting', label: 'Driving, Piloting & EVA', shortLabel: 'Driving/EVA', hint: 'Tactical driving, vehicle chases & Zero-G EVA thrusters' }
});

export const NON_COMBAT_SKILL_KEYS = Object.freeze(Object.keys(NON_COMBAT_SKILL_CATALOG));

export function createEmptyNonCombatSkills() {
  const out = {};
  NON_COMBAT_SKILL_KEYS.forEach((k) => { out[k] = null; });
  return out;
}

export function normalizeNonCombatSkills(raw) {
  const out = createEmptyNonCombatSkills();
  if (!raw || typeof raw !== 'object') return out;
  NON_COMBAT_SKILL_KEYS.forEach((k) => {
    const v = raw[k];
    if (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v))) {
      out[k] = clamp(roundHalf(Number(v)), 1, 10);
    } else {
      out[k] = null;
    }
  });
  return out;
}

/**
 * Resolve a combatant's live effective non-combat skill (1–10), applying live medical/fatigue
 * degradation from `computeEffectiveCapabilities()` and falling back to general `skill` if unset.
 */
export function getEffectiveNonCombatSkill(combatant, skillKey, db = null, fallbackRaw = 5) {
  if (!combatant) return clamp(roundHalf(fallbackRaw), 1, 10);
  const caps = computeEffectiveCapabilities(combatant, db);
  const baseGeneral = Number.isFinite(Number(combatant.skill)) ? Number(combatant.skill) : fallbackRaw;
  const effGeneral = Number.isFinite(Number(caps?.effectiveSkill)) ? Number(caps.effectiveSkill) : baseGeneral;
  const medDelta = effGeneral - baseGeneral; // <= 0 when wounded/fatigued/impaired

  const nc = combatant.nonCombatSkills;
  const stored = nc && typeof nc === 'object' ? nc[skillKey] : null;
  if (stored !== null && stored !== undefined && stored !== '' && Number.isFinite(Number(stored))) {
    return clamp(roundHalf(Number(stored) + medDelta), 1, 10);
  }
  return clamp(roundHalf(effGeneral), 1, 10);
}

export const CHARACTER_EXP_TIERS = Object.freeze({
  novice: { key: 'novice', label: 'Novice / Green (-1.5 Skill)', skillShift: -1.5, sigma: 0.9 },
  trained: { key: 'trained', label: 'Standard Trained (+0.0 Baseline)', skillShift: 0.0, sigma: 0.85 },
  veteran: { key: 'veteran', label: 'Seasoned Veteran (+1.0 Skill)', skillShift: 1.0, sigma: 0.8 },
  elite: { key: 'elite', label: 'Elite / Specialist (+2.0 Skill)', skillShift: 2.0, sigma: 0.7 }
});

export const CHARACTER_PROFESSIONS = Object.freeze({
  civilian: {
    key: 'civilian',
    label: 'Everyday Civilian / Bystander',
    eras: ['all', 'modern', 'ww2', 'noir', 'wild_west', 'historical', 'fantasy', 'scifi'],
    desc: 'Ordinary untrained adult with everyday driving, basic social skills, and minimal combat conditioning.',
    attrShifts: { strength: 0, agility: 0, endurance: -0.3 },
    combatMeans: { skill: 1.5, marksmanship: 1.5, archerySkill: 1.5, meleeSkill: 2.0, throwSkill: 2.5, magicSkill: 1.0 },
    nonCombatMeans: { medicine: 2.0, stealth: 2.5, perception: 3.5, athletics: 3.0, survival: 2.0, mechanics: 3.0, electronics: 3.5, explosives: 1.0, persuasion: 4.5, deception: 3.5, animals: 2.5, piloting: 4.5 },
    martialArts: [],
    outfitStyle: 'casual_plain',
    gearHints: { weaponRx: null, meleeRx: /unarmed|knife/i, armorRx: null, helmetRx: null, noFirearm: true }
  },
  infantry: {
    key: 'infantry',
    label: 'Infantry Rifleman / Line Soldier',
    eras: ['modern', 'ww2', 'scifi'],
    desc: 'Trained military rifleman drilled in assault rifles, grenades, fieldcraft, basic TCCC, and combatives.',
    attrShifts: { strength: 0.6, agility: 0.3, endurance: 0.9 },
    combatMeans: { skill: 5.5, marksmanship: 5.0, archerySkill: 2.0, meleeSkill: 4.5, throwSkill: 5.5, magicSkill: 1.0 },
    nonCombatMeans: { medicine: 4.0, stealth: 4.5, perception: 5.5, athletics: 6.0, survival: 5.0, mechanics: 3.5, electronics: 3.5, explosives: 4.0, persuasion: 3.5, deception: 2.5, animals: 2.0, piloting: 4.5 },
    martialArts: ['krav_combatives'],
    outfitStyle: 'tactical_uniform',
    gearHints: { weaponRx: /m4|ak74|akm|garand|carbine|rifle|pulse/i, meleeRx: /combat knife|bayonet/i, armorRx: /plate|carrier|kevlar|vest/i, helmetRx: /ach|mich|fast|helmet/i }
  },
  sof_operator: {
    key: 'sof_operator',
    label: 'Special Operations / Tier-1 Operator',
    eras: ['modern', 'scifi'],
    desc: 'Cross-trained CQB, breaching, stealth, airborne, diving, comms, and trauma care operator.',
    attrShifts: { strength: 1.0, agility: 0.9, endurance: 1.4 },
    combatMeans: { skill: 7.5, marksmanship: 7.0, archerySkill: 3.0, meleeSkill: 6.5, throwSkill: 6.5, magicSkill: 1.0 },
    nonCombatMeans: { medicine: 6.0, stealth: 7.0, perception: 7.0, athletics: 7.5, survival: 6.5, mechanics: 5.5, electronics: 5.5, explosives: 6.0, persuasion: 4.5, deception: 5.0, animals: 3.5, piloting: 6.0 },
    martialArts: ['krav_combatives', 'bjj'],
    outfitStyle: 'tactical_uniform',
    gearHints: { weaponRx: /m4|hk|scar|mp5|carbine|rifle/i, meleeRx: /combat knife|karambit/i, armorRx: /iv|plate|carrier|tactical/i, helmetRx: /fast|ops|ach|helmet/i, optic: 'red_dot', muzzle: 'suppressor' }
  },
  sniper_dmr: {
    key: 'sniper_dmr',
    label: 'Scout Sniper / Designated Marksman',
    eras: ['modern', 'ww2', 'scifi'],
    desc: 'Long-range ballistics, wind/mirage estimation, stalkcraft, tracking, and field camouflage specialist.',
    attrShifts: { strength: 0.4, agility: 0.5, endurance: 1.0 },
    combatMeans: { skill: 6.5, marksmanship: 8.0, archerySkill: 3.5, meleeSkill: 4.5, throwSkill: 4.5, magicSkill: 1.0 },
    nonCombatMeans: { medicine: 4.5, stealth: 7.5, perception: 8.0, athletics: 6.0, survival: 7.0, mechanics: 4.0, electronics: 4.5, explosives: 3.5, persuasion: 3.5, deception: 4.5, animals: 3.0, piloting: 4.5 },
    martialArts: ['krav_combatives'],
    outfitStyle: 'tactical_uniform',
    gearHints: { weaponRx: /m2010|m110|svd|sniper|bolt|dmr|remington 700|rail/i, meleeRx: /combat knife/i, armorRx: /iiia|soft|chest|plate/i, helmetRx: /fast|boonie|none/i, optic: 'scope_high', muzzle: 'suppressor' }
  },
  police_swat: {
    key: 'police_swat',
    label: 'Police Officer / SWAT / Detective',
    eras: ['modern', 'noir'],
    desc: 'Law enforcement handgun/shotgun/carbine training, room clearing, forensics, interrogation, and pursuit driving.',
    attrShifts: { strength: 0.4, agility: 0.3, endurance: 0.4 },
    combatMeans: { skill: 5.5, marksmanship: 4.5, archerySkill: 1.5, meleeSkill: 5.0, throwSkill: 4.5, magicSkill: 1.0 },
    nonCombatMeans: { medicine: 4.5, stealth: 4.0, perception: 6.5, athletics: 5.0, survival: 3.0, mechanics: 4.0, electronics: 4.0, explosives: 2.5, persuasion: 6.5, deception: 5.0, animals: 3.5, piloting: 6.5 },
    martialArts: ['judo_wrestling'],
    outfitStyle: 'tactical_uniform',
    gearHints: { weaponRx: /glock|m17|m1911|benelli|mp5|pistol|shotgun/i, meleeRx: /baton|tonfa|knife/i, armorRx: /iiia|vest|kevlar/i, helmetRx: /riot|ach|none/i }
  },
  combat_medic: {
    key: 'combat_medic',
    label: 'Combat Medic / Trauma Surgeon',
    eras: ['modern', 'ww2', 'noir', 'historical', 'fantasy', 'scifi'],
    desc: 'TCCC hemorrhage control, field surgery, pharmacology, internal medicine, and calm crisis triage.',
    attrShifts: { strength: 0.2, agility: 0.4, endurance: 0.5 },
    combatMeans: { skill: 4.0, marksmanship: 3.5, archerySkill: 1.5, meleeSkill: 3.5, throwSkill: 3.5, magicSkill: 2.0 },
    nonCombatMeans: { medicine: 8.0, stealth: 3.5, perception: 6.0, athletics: 4.5, survival: 4.5, mechanics: 3.5, electronics: 4.0, explosives: 1.5, persuasion: 5.5, deception: 3.5, animals: 3.0, piloting: 4.5 },
    martialArts: [],
    outfitStyle: 'work_field',
    gearHints: { weaponRx: /m4|pistol|m17|glock|carbine/i, meleeRx: /knife|unarmed/i, armorRx: /iiia|plate|vest/i, helmetRx: /ach|mich|none/i }
  },
  sapper_eod: {
    key: 'sapper_eod',
    label: 'Combat Engineer / EOD & Demolitionist',
    eras: ['modern', 'ww2', 'scifi'],
    desc: 'Booby-trap disarming, FM 5-250 structural demolition, mechanical/explosive breaching, and electrical rigging.',
    attrShifts: { strength: 0.7, agility: 0.3, endurance: 0.7 },
    combatMeans: { skill: 5.0, marksmanship: 4.5, archerySkill: 1.5, meleeSkill: 4.5, throwSkill: 5.5, magicSkill: 1.0 },
    nonCombatMeans: { medicine: 3.5, stealth: 4.0, perception: 6.5, athletics: 5.0, survival: 4.5, mechanics: 7.5, electronics: 6.5, explosives: 8.0, persuasion: 3.5, deception: 2.5, animals: 2.0, piloting: 5.0 },
    martialArts: ['krav_combatives'],
    outfitStyle: 'work_field',
    gearHints: { weaponRx: /m4|benelli|shotgun|carbine/i, meleeRx: /crowbar|knife|axe/i, armorRx: /plate|carrier|vest/i, helmetRx: /ach|fast|helmet/i }
  },
  spy_infiltrator: {
    key: 'spy_infiltrator',
    label: 'Intelligence Operative / Thief / Infiltrator',
    eras: ['all', 'modern', 'noir', 'historical', 'fantasy', 'scifi'],
    desc: 'Stealth, lockpicking, alarm bypass, disguise, forgery, sleight of hand, tailing/SDR, and social engineering.',
    attrShifts: { strength: 0.0, agility: 1.0, endurance: 0.4 },
    combatMeans: { skill: 5.0, marksmanship: 4.5, archerySkill: 3.0, meleeSkill: 5.5, throwSkill: 5.0, magicSkill: 1.0 },
    nonCombatMeans: { medicine: 3.5, stealth: 7.5, perception: 7.0, athletics: 6.5, survival: 4.0, mechanics: 7.0, electronics: 6.5, explosives: 3.5, persuasion: 6.5, deception: 8.0, animals: 3.0, piloting: 5.5 },
    martialArts: ['kali_escrima'],
    outfitStyle: 'business_formal',
    gearHints: { weaponRx: /makarov|glock|m17|pistol|mp5/i, meleeRx: /dagger|knife|stiletto/i, armorRx: /iiia|conceal|leather|none/i, helmetRx: null, muzzle: 'suppressor' }
  },
  hacker_ew: {
    key: 'hacker_ew',
    label: 'Cyber Operator / Signals & EW Specialist',
    eras: ['modern', 'scifi'],
    desc: 'Network intrusion, hash cracking, CCTV/alarm spoofing, RF jamming, drone links, and SIGINT DF.',
    attrShifts: { strength: -0.4, agility: 0.1, endurance: -0.2 },
    combatMeans: { skill: 3.0, marksmanship: 2.5, archerySkill: 1.0, meleeSkill: 2.5, throwSkill: 2.5, magicSkill: 1.0 },
    nonCombatMeans: { medicine: 2.5, stealth: 4.5, perception: 6.0, athletics: 3.0, survival: 2.5, mechanics: 6.0, electronics: 8.5, explosives: 3.0, persuasion: 4.5, deception: 6.0, animals: 1.5, piloting: 4.5 },
    martialArts: [],
    outfitStyle: 'casual_plain',
    gearHints: { weaponRx: /pistol|glock|m17|pdw/i, meleeRx: /knife|unarmed/i, armorRx: /iiia|none/i, helmetRx: null }
  },
  outdoorsman_hunter: {
    key: 'outdoorsman_hunter',
    label: 'Hunter / Wilderness Tracker / Survivalist',
    eras: ['all', 'modern', 'wild_west', 'historical', 'fantasy'],
    desc: 'Tracking, stalking, bow/rifle hunting, firecraft, shelter, land navigation, water sourcing, and animal sense.',
    attrShifts: { strength: 0.6, agility: 0.5, endurance: 1.1 },
    combatMeans: { skill: 5.0, marksmanship: 6.5, archerySkill: 6.5, meleeSkill: 4.5, throwSkill: 4.5, magicSkill: 1.0 },
    nonCombatMeans: { medicine: 4.5, stealth: 6.5, perception: 7.5, athletics: 6.5, survival: 8.0, mechanics: 5.5, electronics: 2.0, explosives: 1.5, persuasion: 3.5, deception: 3.0, animals: 6.5, piloting: 4.5 },
    martialArts: [],
    outfitStyle: 'work_field',
    gearHints: { weaponRx: /bow|rem870|m2010|bolt|hunting|rifle|lever/i, meleeRx: /knife|hatchet|axe/i, armorRx: /leather|none/i, helmetRx: null }
  },
  martial_artist: {
    key: 'martial_artist',
    label: 'Pro Fighter / Unarmed Martial Artist',
    eras: ['all', 'modern', 'noir', 'historical', 'fantasy', 'scifi'],
    desc: 'Peak footwork, striking, clinch grappling, breakfalls, conditioning, and pain tolerance.',
    attrShifts: { strength: 0.9, agility: 1.2, endurance: 1.2 },
    combatMeans: { skill: 2.5, marksmanship: 2.0, archerySkill: 2.0, meleeSkill: 7.5, throwSkill: 4.5, magicSkill: 1.0 },
    nonCombatMeans: { medicine: 3.5, stealth: 4.5, perception: 6.0, athletics: 7.5, survival: 3.5, mechanics: 2.5, electronics: 2.5, explosives: 1.0, persuasion: 4.5, deception: 3.5, animals: 3.0, piloting: 4.0 },
    martialArts: ['muay_thai', 'bjj'],
    outfitStyle: 'casual_plain',
    gearHints: { weaponRx: null, meleeRx: /unarmed|brass|knuckle|staff|stick/i, armorRx: null, helmetRx: null, noFirearm: true }
  },
  street_enforcer: {
    key: 'street_enforcer',
    label: 'Street Enforcer / Bruiser / Mercenary',
    eras: ['modern', 'noir', 'wild_west', 'scifi'],
    desc: 'Intimidation, close-quarters brawling, illegal firearms, hotwiring, and street survival.',
    attrShifts: { strength: 1.1, agility: 0.2, endurance: 0.6 },
    combatMeans: { skill: 4.5, marksmanship: 3.5, archerySkill: 1.5, meleeSkill: 6.0, throwSkill: 4.5, magicSkill: 1.0 },
    nonCombatMeans: { medicine: 2.5, stealth: 4.5, perception: 5.0, athletics: 5.0, survival: 3.0, mechanics: 5.5, electronics: 2.5, explosives: 2.5, persuasion: 6.5, deception: 5.0, animals: 2.5, piloting: 6.0 },
    martialArts: ['boxing'],
    outfitStyle: 'rough_worn',
    gearHints: { weaponRx: /akm|saiga|revolver|m1911|glock|shotgun|pistol/i, meleeRx: /bat|crowbar|knife|machete/i, armorRx: /iiia|leather|none/i, helmetRx: null }
  },
  negotiator_diplomat: {
    key: 'negotiator_diplomat',
    label: 'Fixer / Diplomat / Con Artist',
    eras: ['all', 'modern', 'noir', 'historical', 'fantasy', 'scifi'],
    desc: 'High-stakes bargaining, deception, reading tells, interrogation, disguise, and elite social polish.',
    attrShifts: { strength: -0.3, agility: 0.1, endurance: 0.0 },
    combatMeans: { skill: 3.0, marksmanship: 2.5, archerySkill: 1.5, meleeSkill: 3.0, throwSkill: 2.5, magicSkill: 1.5 },
    nonCombatMeans: { medicine: 3.0, stealth: 4.5, perception: 7.0, athletics: 3.5, survival: 2.5, mechanics: 3.0, electronics: 4.0, explosives: 1.0, persuasion: 8.0, deception: 7.5, animals: 3.5, piloting: 4.5 },
    martialArts: [],
    outfitStyle: 'luxury_tailored',
    gearHints: { weaponRx: /pistol|revolver|makarov|m1911/i, meleeRx: /cane|dagger|knife|unarmed/i, armorRx: /none/i, helmetRx: null }
  },
  medieval_knight: {
    key: 'medieval_knight',
    label: 'Knight / Heavy Man-at-Arms',
    eras: ['historical', 'fantasy'],
    desc: 'Armored HEMA longsword, poleaxe, shield wall, warhorse horsemanship, and heavy plate endurance.',
    attrShifts: { strength: 1.3, agility: 0.4, endurance: 1.3 },
    combatMeans: { skill: 1.0, marksmanship: 1.0, archerySkill: 3.0, meleeSkill: 7.5, throwSkill: 4.5, magicSkill: 1.0 },
    nonCombatMeans: { medicine: 3.0, stealth: 2.0, perception: 5.5, athletics: 6.5, survival: 4.5, mechanics: 3.5, electronics: 1.0, explosives: 1.0, persuasion: 6.0, deception: 3.0, animals: 7.5, piloting: 2.0 },
    martialArts: ['hema_longsword', 'sword_shield'],
    outfitStyle: 'tactical_uniform',
    gearHints: { weaponRx: null, meleeRx: /longsword|arming|mace|poleaxe|warhammer|sword/i, shieldRx: /heater|kite|buckler|shield/i, armorRx: /plate|mail|brigandine|hauberk/i, helmetRx: /sallet|bascinet|great helm|helm/i, noFirearm: true }
  },
  levy_militia: {
    key: 'levy_militia',
    label: 'Levy Spearman / Town Watchman',
    eras: ['historical', 'fantasy'],
    desc: 'Basic spear, shield, or crossbow militia drilled in formation discipline and watch patrol.',
    attrShifts: { strength: 0.5, agility: 0.1, endurance: 0.6 },
    combatMeans: { skill: 1.5, marksmanship: 2.0, archerySkill: 3.5, meleeSkill: 4.5, throwSkill: 3.5, magicSkill: 1.0 },
    nonCombatMeans: { medicine: 2.5, stealth: 3.0, perception: 5.0, athletics: 4.5, survival: 4.5, mechanics: 4.0, electronics: 1.0, explosives: 1.0, persuasion: 4.0, deception: 3.0, animals: 4.0, piloting: 2.0 },
    martialArts: ['spear_polearm'],
    outfitStyle: 'work_field',
    gearHints: { weaponRx: /crossbow/i, meleeRx: /spear|halberd|club|axe|sword/i, shieldRx: /round|wooden|heater|shield/i, armorRx: /gambeson|leather|mail/i, helmetRx: /kettle|helm|cap/i }
  },
  archer_ranger: {
    key: 'archer_ranger',
    label: 'Longbowman / Forest Ranger',
    eras: ['historical', 'fantasy'],
    desc: 'Heavy warbow draw strength, ballistic archery holdover, tracking, woodcraft, and stealth ambush.',
    attrShifts: { strength: 0.9, agility: 0.8, endurance: 1.0 },
    combatMeans: { skill: 2.0, marksmanship: 6.0, archerySkill: 7.5, meleeSkill: 5.0, throwSkill: 5.0, magicSkill: 1.5 },
    nonCombatMeans: { medicine: 4.5, stealth: 7.0, perception: 7.5, athletics: 6.5, survival: 7.5, mechanics: 4.5, electronics: 1.0, explosives: 1.0, persuasion: 3.5, deception: 3.5, animals: 6.0, piloting: 2.0 },
    martialArts: [],
    outfitStyle: 'work_field',
    gearHints: { weaponRx: /longbow|recurve|bow|crossbow/i, meleeRx: /dagger|knife|short sword|hatchet/i, armorRx: /gambeson|leather/i, helmetRx: null }
  },
  duelist_swashbuckler: {
    key: 'duelist_swashbuckler',
    label: 'Rapier Duelist / Swashbuckler',
    eras: ['historical', 'fantasy'],
    desc: 'Lightning thrust reach, parry-riposte bladework, acrobatics, charm, and roguish deception.',
    attrShifts: { strength: 0.2, agility: 1.4, endurance: 0.6 },
    combatMeans: { skill: 3.0, marksmanship: 3.0, archerySkill: 2.5, meleeSkill: 7.5, throwSkill: 5.0, magicSkill: 1.0 },
    nonCombatMeans: { medicine: 3.0, stealth: 5.5, perception: 6.5, athletics: 7.0, survival: 3.0, mechanics: 3.5, electronics: 1.0, explosives: 1.5, persuasion: 6.5, deception: 6.5, animals: 4.5, piloting: 3.5 },
    martialArts: ['fencing_rapier'],
    outfitStyle: 'luxury_tailored',
    gearHints: { weaponRx: /flintlock|pistol/i, meleeRx: /rapier|saber|sabre|estoc|dagger/i, shieldRx: /buckler/i, armorRx: /leather|none/i, helmetRx: null }
  },
  samurai_ronin: {
    key: 'samurai_ronin',
    label: 'Samurai / Ronin Swordsman',
    eras: ['historical', 'fantasy'],
    desc: 'Kenjutsu flowing cuts, Iaido draw precision, traditional archery, mounted command, and iron composure.',
    attrShifts: { strength: 0.8, agility: 1.0, endurance: 1.0 },
    combatMeans: { skill: 2.0, marksmanship: 4.5, archerySkill: 6.0, meleeSkill: 8.0, throwSkill: 4.0, magicSkill: 1.0 },
    nonCombatMeans: { medicine: 3.5, stealth: 4.0, perception: 7.0, athletics: 6.5, survival: 5.0, mechanics: 3.0, electronics: 1.0, explosives: 1.0, persuasion: 5.5, deception: 3.5, animals: 6.5, piloting: 2.0 },
    martialArts: ['kenjutsu'],
    outfitStyle: 'luxury_tailored',
    gearHints: { weaponRx: /bow|yumi/i, meleeRx: /katana|wakizashi|naginata|sword/i, armorRx: /lamellar|scale|plate|mail/i, helmetRx: /kabuto|helm/i }
  },
  frontier_gunslinger: {
    key: 'frontier_gunslinger',
    label: 'Frontier Gunslinger / Marshal',
    eras: ['wild_west'],
    desc: 'Fast-draw revolvers, lever-action rifles, frontier horsemanship, tracking, and poker-faced grit.',
    attrShifts: { strength: 0.4, agility: 1.0, endurance: 0.8 },
    combatMeans: { skill: 7.0, marksmanship: 6.5, archerySkill: 2.5, meleeSkill: 5.0, throwSkill: 5.0, magicSkill: 1.0 },
    nonCombatMeans: { medicine: 3.5, stealth: 5.0, perception: 7.0, athletics: 5.5, survival: 6.5, mechanics: 4.5, electronics: 1.0, explosives: 3.5, persuasion: 6.0, deception: 6.5, animals: 7.0, piloting: 3.0 },
    martialArts: ['boxing'],
    outfitStyle: 'rough_worn',
    gearHints: { weaponRx: /colt|revolver|winchester|lever|sharps|coach|shotgun/i, meleeRx: /bowie|knife/i, armorRx: /none/i, helmetRx: null }
  },
  cavalry_rider: {
    key: 'cavalry_rider',
    label: 'Cavalry Trooper / Mounted Scout',
    eras: ['historical', 'wild_west', 'fantasy'],
    desc: 'Warhorse control under gunfire, mounted sabre/lance charges, scouting, and animal care.',
    attrShifts: { strength: 0.6, agility: 0.8, endurance: 1.0 },
    combatMeans: { skill: 5.0, marksmanship: 4.5, archerySkill: 4.5, meleeSkill: 6.0, throwSkill: 4.0, magicSkill: 1.0 },
    nonCombatMeans: { medicine: 3.5, stealth: 4.5, perception: 6.5, athletics: 6.0, survival: 6.5, mechanics: 3.5, electronics: 1.0, explosives: 2.0, persuasion: 4.5, deception: 3.0, animals: 8.5, piloting: 3.0 },
    martialArts: ['fencing_rapier'],
    outfitStyle: 'tactical_uniform',
    gearHints: { weaponRx: /carbine|revolver|bow|lever/i, meleeRx: /saber|sabre|lance|spear|sword/i, armorRx: /cuirass|mail|leather|none/i, helmetRx: /helm|none/i }
  },
  battle_mage: {
    key: 'battle_mage',
    label: 'Battle Mage / Arcanist / Alchemist',
    eras: ['fantasy'],
    desc: 'High spellcraft discipline, alchemy/herbalism, lore perception, and defensive sidearm or staff.',
    attrShifts: { strength: -0.4, agility: 0.2, endurance: 0.3 },
    combatMeans: { skill: 2.5, marksmanship: 3.0, archerySkill: 2.5, meleeSkill: 3.5, throwSkill: 4.5, magicSkill: 7.5 },
    nonCombatMeans: { medicine: 6.0, stealth: 3.5, perception: 7.0, athletics: 3.5, survival: 4.5, mechanics: 4.5, electronics: 1.0, explosives: 4.0, persuasion: 6.0, deception: 5.5, animals: 3.5, piloting: 1.5 },
    martialArts: [],
    outfitStyle: 'luxury_tailored',
    gearHints: { weaponRx: null, meleeRx: /staff|dagger|knife/i, armorRx: /leather|none/i, helmetRx: null, noFirearm: true }
  },
  orbital_marine: {
    key: 'orbital_marine',
    label: 'Orbital Marine / Zero-G EVA Specialist',
    eras: ['scifi'],
    desc: 'Zero-G thruster maneuvering, hull-breach repair, directed-energy weapons, sealed EVA combat, and ship systems.',
    attrShifts: { strength: 0.7, agility: 0.9, endurance: 1.1 },
    combatMeans: { skill: 6.5, marksmanship: 6.5, archerySkill: 1.5, meleeSkill: 5.5, throwSkill: 5.5, magicSkill: 1.0 },
    nonCombatMeans: { medicine: 5.0, stealth: 5.0, perception: 6.5, athletics: 7.0, survival: 5.5, mechanics: 6.5, electronics: 7.0, explosives: 5.5, persuasion: 4.0, deception: 3.5, animals: 1.5, piloting: 8.0 },
    martialArts: ['krav_combatives'],
    outfitStyle: 'tactical_uniform',
    gearHints: { weaponRx: /laser|plasma|rail|pulse|m4|carbine/i, meleeRx: /knife|vibro|baton/i, armorRx: /exo|composite|plate|power/i, helmetRx: /eva|fast|helmet/i, ppe: 'eva_suit' }
  }
});

const FIRST_NAMES_POOL = [
  'Alex', 'Elena', 'Marcus', 'Nadia', 'Tomas', 'Hannah', 'Viktor', 'Claire',
  'Daniel', 'Sora', 'Lucas', 'Maya', 'Gideon', 'Iris', 'Owen', 'Klara',
  'Caleb', 'Mina', 'Julian', 'Tessa', 'Roman', 'Freya', 'Hector', 'Naomi',
  'Arthur', 'Beatrice', 'Kenji', 'Anya', 'Wyatt', 'Rosa', 'Darius', 'Lin'
];

const LAST_NAMES_POOL = [
  'Vance', 'Kovacs', 'Mercer', 'Sato', 'Novak', 'Holloway', 'Reyes', 'Lindqvist',
  'Bauer', 'Alvarez', 'Thorne', 'Volkov', 'Sterling', 'Okafor', 'Gallagher', 'Chen',
  'Morales', 'Keller', 'Ashford', 'Takeda', 'Briggs', 'Ferreira', 'Caldwell', 'Dumont'
];

export function rollRandomCharacterName(rng = Math.random) {
  const r = rng || Math.random;
  const f = FIRST_NAMES_POOL[Math.floor(r() * FIRST_NAMES_POOL.length)];
  const l = LAST_NAMES_POOL[Math.floor(r() * LAST_NAMES_POOL.length)];
  return `${f} ${l}`;
}

export function rollCorrelatedBody(strength, endurance, rng = Math.random) {
  const heightCm = Math.round(clamp(174 + (strength - 5) * 1.6 + sampleGaussian(rng) * 8.5, 148, 206));
  const hM = heightCm * 0.01;
  const bmi = clamp(22.8 + (strength - 5) * 1.15 - (endurance - 5) * 0.45 + sampleGaussian(rng) * 2.2, 17.5, 36.5);
  const massKg = Math.round(clamp(hM * hM * bmi, 44, 145));
  return { heightCm, massKg };
}

export function rollAppearanceTrait(rng = Math.random) {
  // Bell-curve weighted: Unremarkable (~52%), Pleasant/Scarred/Rugged (~38%), Striking/Disfigured (~10%)
  const z = Math.abs(sampleGaussian(rng));
  const keys = Object.keys(APPEARANCE_TRAIT_PRESETS);
  if (z < 0.72) return APPEARANCE_TRAIT_PRESETS.unremarkable ? 'unremarkable' : keys[0];
  if (z < 1.55) {
    const mid = ['pleasant_groomed', 'rugged_scarred', 'unremarkable'].filter((k) => APPEARANCE_TRAIT_PRESETS[k]);
    return mid[Math.floor((rng || Math.random)() * mid.length)] || 'unremarkable';
  }
  const rare = ['striking_charismatic', 'gaunt_disfigured', 'rugged_scarred'].filter((k) => APPEARANCE_TRAIT_PRESETS[k]);
  return rare[Math.floor((rng || Math.random)() * rare.length)] || 'unremarkable';
}

export function getProfessionsForGenre(genreProfile = 'modern_realistic', showAll = false) {
  const list = Object.values(CHARACTER_PROFESSIONS);
  if (showAll) return list;
  const map = {
    modern_realistic: 'modern',
    modern_survival: 'modern',
    modern_cinematic: 'modern',
    ww2: 'ww2',
    noir_pulp: 'noir',
    noir_1920s: 'noir',
    lovecraft: 'noir',
    wild_west_1800s: 'wild_west',
    medieval: 'historical',
    historical_medieval: 'historical',
    fantasy: 'fantasy',
    fantasy_low_magic: 'fantasy',
    scifi: 'scifi',
    scifi_hard: 'scifi'
  };
  const eraTag = map[genreProfile] || 'modern';
  return list.filter((p) => p.eras.includes('all') || p.eras.includes(eraTag));
}

function pickCompatibleAmmo(weapon, ammoList) {
  if (!weapon || !Array.isArray(ammoList) || ammoList.length === 0) return '';
  const isBow = weapon.weaponCategory === 'bow' || weapon.weaponCategory === 'crossbow';
  if (isBow) {
    const arr = ammoList.find((a) => a.dragModel === 'ARROW' || ['Broadhead', 'Bodkin', 'FieldPoint'].includes(a.bulletType));
    return arr ? arr.id : '';
  }
  const isShotgun = weapon.barrelTwistInches === 0 || /12ga|shotgun|870|benelli|saiga/i.test(weapon.name || '');
  if (isShotgun) {
    const sh = ammoList.find((a) => a.propellantClass === 'shotgun_flake' || a.dragModel === 'SPHERE' || /12ga|buck|slug/i.test(a.name || ''));
    return sh ? sh.id : ammoList[0].id;
  }
  const isPistol = weapon.hands === 1 || (Number.isFinite(weapon.barrelLengthMm) && weapon.barrelLengthMm <= 185);
  if (isPistol) {
    const p = ammoList.find((a) => a.propellantClass === 'fast_pistol');
    return p ? p.id : ammoList[0].id;
  }
  const r = ammoList.find((a) => a.propellantClass === 'intermediate_rifle' || a.propellantClass === 'medium_rifle');
  return r ? r.id : ammoList[0].id;
}

export function suggestGearForProfession(professionKey, db) {
  const prof = CHARACTER_PROFESSIONS[professionKey] || CHARACTER_PROFESSIONS.civilian;
  const hints = prof.gearHints || {};
  const weapons = Array.isArray(db?.weapons) ? db.weapons : [];
  const ammo = Array.isArray(db?.ammo) ? db.ammo : [];
  const meleeWeapons = Array.isArray(db?.meleeWeapons) ? db.meleeWeapons : [];
  const shields = Array.isArray(db?.shields) ? db.shields : [];

  let weaponId = '';
  let ammoId = '';
  if (!hints.noFirearm && weapons.length > 0) {
    const matched = hints.weaponRx ? weapons.find((w) => hints.weaponRx.test(w.name || '') || hints.weaponRx.test(w.id || '')) : null;
    const chosen = matched || weapons[0];
    if (chosen) {
      weaponId = chosen.id;
      ammoId = pickCompatibleAmmo(chosen, ammo);
    }
  }

  const nonNaturalMelee = meleeWeapons.filter((m) => m.era !== 'natural');
  const matchedMelee = hints.meleeRx
    ? nonNaturalMelee.find((m) => hints.meleeRx.test(m.name || '') || hints.meleeRx.test(m.id || ''))
    : null;
  const meleeWeaponId = matchedMelee?.id || nonNaturalMelee.find((m) => m.id !== 'mwpn_unarmed')?.id || 'mwpn_unarmed';

  const matchedShield = hints.shieldRx
    ? shields.find((s) => s.id !== 'shd_none' && (hints.shieldRx.test(s.name || '') || hints.shieldRx.test(s.id || '')))
    : null;
  const shieldId = matchedShield?.id || 'shd_none';

  const bodyArmorKeys = Object.keys(BODY_ARMOR_PRESETS);
  const matchedArmor = hints.armorRx
    ? bodyArmorKeys.find((k) => k !== 'none' && (hints.armorRx.test(k) || hints.armorRx.test(BODY_ARMOR_PRESETS[k]?.label || '')))
    : null;
  const bodyArmor = matchedArmor || 'none';

  const helmetKeys = Object.keys(HELMET_PRESETS);
  const matchedHelmet = hints.helmetRx
    ? helmetKeys.find((k) => k !== 'none' && (hints.helmetRx.test(k) || hints.helmetRx.test(HELMET_PRESETS[k]?.label || '')))
    : null;
  const helmet = matchedHelmet || 'none';

  return {
    weaponId,
    ammoId,
    zeroRangeM: weaponId ? (hints.optic === 'scope_high' ? 100 : 50) : 50,
    meleeWeaponId,
    shieldId,
    bodyArmor,
    helmet,
    visionOptic: 'none',
    ppeGear: hints.ppe || 'none',
    weaponOptic: hints.optic || 'standard',
    muzzleDevice: hints.muzzle || 'none',
    stockMod: 'standard',
    gripMod: 'standard',
    underbarrel: 'none',
    choke: 'none'
  };
}

/**
 * Generate a complete editable Character Draft from a chosen profession & experience tier.
 */
export function generateCharacterDraft({
  professionKey = 'infantry',
  expTierKey = 'trained',
  db = null,
  rng = Math.random
} = {}) {
  const prof = CHARACTER_PROFESSIONS[professionKey] || CHARACTER_PROFESSIONS.civilian;
  const tier = CHARACTER_EXP_TIERS[expTierKey] || CHARACTER_EXP_TIERS.trained;
  const r = rng || Math.random;

  const strength = rollGaussianStat(5.0 + (prof.attrShifts?.strength || 0), 1.35, 1, 10, r);
  const agility = rollGaussianStat(5.0 + (prof.attrShifts?.agility || 0), 1.35, 1, 10, r);
  const endurance = rollGaussianStat(5.0 + (prof.attrShifts?.endurance || 0), 1.35, 1, 10, r);
  const body = rollCorrelatedBody(strength, endurance, r);

  const rollSkill = (baseMean) => {
    const shifted = baseMean <= 1.5 ? baseMean + Math.max(0, tier.skillShift * 0.25) : baseMean + tier.skillShift;
    return rollGaussianStat(shifted, tier.sigma, 1, 10, r);
  };

  const cm = prof.combatMeans || {};
  const ncm = prof.nonCombatMeans || {};
  const nonCombatSkills = createEmptyNonCombatSkills();
  NON_COMBAT_SKILL_KEYS.forEach((k) => {
    nonCombatSkills[k] = rollSkill(ncm[k] ?? 3.0);
  });

  const gear = suggestGearForProfession(prof.key, db);

  return {
    name: rollRandomCharacterName(r),
    professionKey: prof.key,
    profession: prof.label,
    expTierKey: tier.key,
    species: 'human',
    posture: 'Standing',
    stance: 'auto',
    heightCm: body.heightCm,
    massKg: body.massKg,
    strength,
    agility,
    endurance,
    skill: rollSkill(cm.skill ?? 3.0),
    marksmanship: rollSkill(cm.marksmanship ?? 3.0),
    archerySkill: rollSkill(cm.archerySkill ?? 2.0),
    meleeSkill: rollSkill(cm.meleeSkill ?? 3.5),
    throwSkill: rollSkill(cm.throwSkill ?? 3.5),
    magicSkill: rollSkill(cm.magicSkill ?? 1.0),
    martialArts: normalizeMartialArtsList(prof.martialArts || []),
    nonCombatSkills,
    outfitStyle: OUTFIT_STYLE_PRESETS[prof.outfitStyle] ? prof.outfitStyle : 'work_field',
    appearanceTrait: rollAppearanceTrait(r),
    luckMax: 0,
    isMook: false,
    ...gear
  };
}

export function rerollCharacterDraftSection(draft, section, db = null, rng = Math.random) {
  const cur = structuredClone(draft || generateCharacterDraft({ db, rng }));
  const prof = CHARACTER_PROFESSIONS[cur.professionKey] || CHARACTER_PROFESSIONS.civilian;
  const tier = CHARACTER_EXP_TIERS[cur.expTierKey] || CHARACTER_EXP_TIERS.trained;
  const r = rng || Math.random;

  if (section === 'name') {
    cur.name = rollRandomCharacterName(r);
  } else if (section === 'attributes') {
    cur.strength = rollGaussianStat(5.0 + (prof.attrShifts?.strength || 0), 1.35, 1, 10, r);
    cur.agility = rollGaussianStat(5.0 + (prof.attrShifts?.agility || 0), 1.35, 1, 10, r);
    cur.endurance = rollGaussianStat(5.0 + (prof.attrShifts?.endurance || 0), 1.35, 1, 10, r);
    const body = rollCorrelatedBody(cur.strength, cur.endurance, r);
    cur.heightCm = body.heightCm;
    cur.massKg = body.massKg;
  } else if (section === 'skills') {
    const rollSkill = (baseMean) => {
      const shifted = baseMean <= 1.5 ? baseMean + Math.max(0, tier.skillShift * 0.25) : baseMean + tier.skillShift;
      return rollGaussianStat(shifted, tier.sigma, 1, 10, r);
    };
    const cm = prof.combatMeans || {};
    const ncm = prof.nonCombatMeans || {};
    cur.skill = rollSkill(cm.skill ?? 3.0);
    cur.marksmanship = rollSkill(cm.marksmanship ?? 3.0);
    cur.archerySkill = rollSkill(cm.archerySkill ?? 2.0);
    cur.meleeSkill = rollSkill(cm.meleeSkill ?? 3.5);
    cur.throwSkill = rollSkill(cm.throwSkill ?? 3.5);
    cur.magicSkill = rollSkill(cm.magicSkill ?? 1.0);
    cur.martialArts = normalizeMartialArtsList(prof.martialArts || []);
    cur.nonCombatSkills = createEmptyNonCombatSkills();
    NON_COMBAT_SKILL_KEYS.forEach((k) => {
      cur.nonCombatSkills[k] = rollSkill(ncm[k] ?? 3.0);
    });
  } else if (section === 'appearance') {
    cur.appearanceTrait = rollAppearanceTrait(r);
    cur.outfitStyle = OUTFIT_STYLE_PRESETS[prof.outfitStyle] ? prof.outfitStyle : 'work_field';
  } else if (section === 'gear') {
    Object.assign(cur, suggestGearForProfession(prof.key, db));
  }
  return cur;
}

/**
 * Convert an editable Character Draft into a full, database-ready combatant object
 * placed cleanly at an unoccupied coordinate near the map center.
 */
export function buildCombatantFromDraft(draft, db = null) {
  const spSpec = getSpeciesSpec('human');
  const id = `char_gen_${Date.now().toString(36)}_${Math.floor(Math.random() * 1000).toString(36)}`;

  // Pick a clean spawn position near the map center that doesn't overlap existing combatants
  const cx = Number(db?.map?.viewCenterX) || 0;
  const cy = Number(db?.map?.viewCenterY) || 0;
  const existing = Array.isArray(db?.combatants) ? db.combatants : [];
  let spawnX = Math.round(cx * 10) / 10;
  let spawnY = Math.round(cy * 10) / 10;
  for (let ring = 0; ring < 24; ring++) {
    const angle = ring * 1.15;
    const rad = ring === 0 ? 0 : 1.5 + Math.floor(ring / 6) * 1.5;
    const tx = Math.round((cx + Math.cos(angle) * rad) * 10) / 10;
    const ty = Math.round((cy + Math.sin(angle) * rad) * 10) / 10;
    const clash = existing.some((c) => Math.hypot((c.pos?.xM || 0) - tx, (c.pos?.yM || 0) - ty) < 1.1);
    if (!clash) {
      spawnX = tx;
      spawnY = ty;
      break;
    }
  }

  const wpnId = draft.weaponId || null;
  const wpnObj = wpnId ? (db?.weapons || []).find((w) => w.id === wpnId) : null;
  const ammoInMag = wpnId ? (Number.isFinite(wpnObj?.magCapacity) ? wpnObj.magCapacity : 30) : null;
  const lMax = clamp(Math.round(Number(draft.luckMax) || 0), 0, 10);

  const combatant = {
    id,
    name: String(draft.name || 'Generated Character').trim().slice(0, 80) || 'Generated Character',
    profession: String(draft.profession || '').trim().slice(0, 80),
    species: 'human',
    canShoot: true,
    posture: ['Standing', 'Crouched', 'Prone'].includes(draft.posture) ? draft.posture : 'Standing',
    stance: draft.stance || 'auto',
    heightCm: clamp(Math.round(Number(draft.heightCm) || 175), 120, 240),
    massKg: clamp(Math.round(Number(draft.massKg) || 78), 35, 220),
    strength: clamp(roundHalf(draft.strength || 5), 1, 10),
    agility: clamp(roundHalf(draft.agility || 5), 1, 10),
    endurance: clamp(roundHalf(draft.endurance || 5), 1, 10),
    skill: clamp(roundHalf(draft.skill || 5), 1, 10),
    marksmanship: clamp(roundHalf(draft.marksmanship || 5), 1, 10),
    archerySkill: clamp(roundHalf(draft.archerySkill || 5), 1, 10),
    meleeSkill: clamp(roundHalf(draft.meleeSkill || 5), 1, 10),
    throwSkill: clamp(roundHalf(draft.throwSkill || 5), 1, 10),
    magicSkill: clamp(roundHalf(draft.magicSkill || 5), 1, 10),
    martialArts: normalizeMartialArtsList(draft.martialArts || []),
    nonCombatSkills: normalizeNonCombatSkills(draft.nonCombatSkills),
    weaponId: wpnId,
    ammoId: wpnId ? (draft.ammoId || null) : null,
    ammoInMag,
    zeroRangeM: Number.isFinite(Number(draft.zeroRangeM)) ? Number(draft.zeroRangeM) : 50,
    meleeWeaponId: draft.meleeWeaponId || 'mwpn_unarmed',
    shieldId: draft.shieldId || 'shd_none',
    muzzleDevice: draft.muzzleDevice || 'none',
    weaponOptic: draft.weaponOptic || 'standard',
    stockMod: draft.stockMod || 'standard',
    gripMod: draft.gripMod || 'standard',
    underbarrel: draft.underbarrel || 'none',
    glAmmoId: null,
    glRoundsLeft: 0,
    bipodDeployed: null,
    choke: draft.choke || 'none',
    bodyArmor: draft.bodyArmor || 'none',
    helmet: draft.helmet || 'none',
    visionOptic: draft.visionOptic || 'none',
    ppeGear: draft.ppeGear || 'none',
    outfitStyle: OUTFIT_STYLE_PRESETS[draft.outfitStyle] ? draft.outfitStyle : 'work_field',
    appearanceTrait: APPEARANCE_TRAIT_PRESETS[draft.appearanceTrait] ? draft.appearanceTrait : 'unremarkable',
    isMook: Boolean(draft.isMook),
    luckMax: lMax,
    luckPoints: lMax,
    mountId: null,
    traits: normalizePhysiologyTraits(null, spSpec.traits),
    cyberware: [],
    energyShield: normalizeEnergyShield(null, 'none'),
    inventory: [],
    actionQueue: [],
    moveQueue: normalizeMoveQueue([]),
    decision: normalizeDecisionState(null),
    firingSolution: null,
    meleePrep: null,
    aimState: null,
    pos: { xM: spawnX, yM: spawnY, facingDeg: 90 }
  };

  combatant.medical = normalizeMedicalState(null, combatant);
  return combatant;
}
