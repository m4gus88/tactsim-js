/**
 * Disguise, Impersonation, Document Forgery & Counterfeiting Engine (zero DOM).
 * Universal across all eras & genres (medieval parchment/wax seals to biometric e-passports).
 *
 * Models:
 * 1. Physical Disguise & Impersonation (`mode: 'disguise'`):
 *    - Visual Acuity Seam Resolution: angular flaw size theta_arcmin = (seamMm / (1000 * distM)) * 3437.75
 *      compared against lighting-scaled human foveal acuity (~1.0 arcmin daylight -> 4.5 arcmin starlight).
 *    - Vocal & Behavioral Mimicry Fatigue over sustained `dialogueMin` conversation.
 *    - Inspector familiarity (stranger glance vs BOLO photo vs coworker vs close family).
 *    - Hygiene / bloodstain mismatch via `js/appearance.js`.
 * 2. Document Forgery & Counterfeiting (`mode: 'document_forgery'`):
 *    - Era-specific physical security layers (wax/parchment, typewriter/stamps, cotton/intaglio banknotes,
 *      UV/hologram/microprint IDs, and cryptographic RFID/PKI smart-cards).
 *    - Hard physical screening gates: UV/loupe checks expose improvised ink/paper; RFID/live registry
 *      checks catch unsigned counterfeits unless backed by stolen authentic stock or insider entry.
 *    - Two-step workflow: Roll Prep/Craft Quality (0-100%) -> Test Inspection (d100) against any checkpoint.
 */

import { getGameSettings, scaleSkillValue } from './settings.js';
import { computeEffectiveCapabilities } from './medical.js';
import { resolveCombatantAppearance } from './appearance.js';

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function round1(v) {
  return Math.round((Number(v) || 0) * 10) / 10;
}

export const FORG_MODES = Object.freeze({
  disguise: {
    key: 'disguise',
    label: 'Physical Disguise & Impersonation',
    shortLabel: 'Disguise',
    desc: 'Altering silhouette, face, wardrobe, and voice against viewing distance, ambient light, dialogue duration, and inspector familiarity.'
  },
  document_forgery: {
    key: 'document_forgery',
    label: 'Document Forgery & Counterfeiting',
    shortLabel: 'Forgery',
    desc: 'Crafting seals, letters, permits, banknotes, passports, or badges against visual, UV/loupe, forensic, or electronic registry checks.'
  }
});

export const FORG_DISGUISE_TIERS = Object.freeze({
  quick_wardrobe: {
    key: 'quick_wardrobe',
    label: 'Quick Wardrobe / Coat, Hat & Glasses (2 min — Silhouette Only)',
    prepMin: 2,
    baseDiff: 3.5,
    seamMm: 6.5, // easily spotted close up if inspector knows face
    masksIdentityMod: 0
  },
  character_makeup: {
    key: 'character_makeup',
    label: 'Character Makeup, Hair / Beard & Posture Shift (25 min)',
    prepMin: 25,
    baseDiff: 5.0,
    seamMm: 2.2,
    masksIdentityMod: 10
  },
  prosthetic_sfx: {
    key: 'prosthetic_sfx',
    label: 'Silicone Prosthetics, Nose/Jaw Appliances & Contacts (75 min)',
    prepMin: 75,
    baseDiff: 6.8,
    seamMm: 0.75,
    masksIdentityMod: 20
  },
  specific_impersonation: {
    key: 'specific_impersonation',
    label: 'Specific Named Individual Impersonation (90 min — High Scrutiny)',
    prepMin: 90,
    baseDiff: 7.8,
    seamMm: 1.1,
    masksIdentityMod: -12,
    isSpecificPerson: true
  }
});

export const FORG_FAMILIARITY_TIERS = Object.freeze({
  stranger_glance: {
    key: 'stranger_glance',
    label: 'Stranger / Routine Checkpoint Guard (+10%)',
    modPct: 10,
    vocalRate: 0.20
  },
  photo_bolo: {
    key: 'photo_bolo',
    label: 'Comparing Against Wanted Poster / BOLO Photo (+0%)',
    modPct: 0,
    vocalRate: 0.35
  },
  coworker_acquaintance: {
    key: 'coworker_acquaintance',
    label: 'Acquaintance / Coworker Who Knows Voice & Gait (-16%)',
    modPct: -16,
    vocalRate: 0.85
  },
  close_friend_family: {
    key: 'close_friend_family',
    label: 'Close Friend / Partner / Superior Officer (-32%)',
    modPct: -32,
    vocalRate: 1.45
  }
});

export const FORG_VIEW_LIGHTS = Object.freeze({
  harsh_bright: {
    key: 'harsh_bright',
    label: 'Harsh Indoor Fluorescent / Bright Sun (1.0′ Acuity)',
    acuityArcmin: 1.0,
    modPct: -6
  },
  normal_day: {
    key: 'normal_day',
    label: 'Normal Daylight / Lit Room (1.3′ Acuity)',
    acuityArcmin: 1.3,
    modPct: 0
  },
  dim_tavern_dusk: {
    key: 'dim_tavern_dusk',
    label: 'Dim Tavern / Twilight / Streetlamp (2.4′ Acuity, +10%)',
    acuityArcmin: 2.4,
    modPct: 10
  },
  dark_rain_fog: {
    key: 'dark_rain_fog',
    label: 'Night / Heavy Rain / Fog (4.2′ Acuity, +20%)',
    acuityArcmin: 4.2,
    modPct: 20
  }
});

export const FORG_DOC_TYPES = Object.freeze({
  medieval_wax_parchment: {
    key: 'medieval_wax_parchment',
    label: 'Medieval Parchment Charter / Signet Wax Seal / Writ',
    baseDiff: 4.5,
    craftMin: 45,
    uvSecurity: false,
    cryptoChip: false,
    minWorkshopRank: 0,
    desc: 'Relies on authentic calfskin/rag parchment aging, iron-gall ink tone, calligraphic hand, and carved signet wax impression.'
  },
  typed_paper_permit: {
    key: 'typed_paper_permit',
    label: '1920s–WW2 Typed Travel Pass / Rubber-Stamped Visa',
    baseDiff: 4.8,
    craftMin: 60,
    uvSecurity: false,
    cryptoChip: false,
    minWorkshopRank: 1,
    desc: 'Relies on period typewriter keybar alignment, cotton paper stock, wet-ink rubber stamps, and convincing official phrasing.'
  },
  banknote_currency: {
    key: 'banknote_currency',
    label: 'Counterfeit Currency / Bearer Bond (Intaglio & Watermark)',
    baseDiff: 7.4,
    craftMin: 360,
    uvSecurity: true,
    cryptoChip: false,
    minWorkshopRank: 2,
    desc: 'Defends with cotton-linen paper feel, raised intaglio ink relief, embedded watermarks, microprint, and UV security threads.'
  },
  modern_id_passport: {
    key: 'modern_id_passport',
    label: 'Modern Driver’s License / Passport / Security Badge',
    baseDiff: 6.8,
    craftMin: 180,
    uvSecurity: true,
    cryptoChip: false,
    minWorkshopRank: 2,
    desc: 'Defends with polycarbonate/laminate seams, holographic overlays, UV fluorescent fibers, microprint, and MRZ checksum digits.'
  },
  chip_rfid_biometric: {
    key: 'chip_rfid_biometric',
    label: 'Biometric e-Passport / Crypto Smart-Card / Sci-Fi Holo-ID',
    baseDiff: 8.2,
    craftMin: 240,
    uvSecurity: true,
    cryptoChip: true,
    minWorkshopRank: 2,
    desc: 'Signed PKI chip / live registry hash: visual clones fool human glances, but electronic readers reject unsigned chips instantly.'
  }
});

export const FORG_WORKSHOP_TIERS = Object.freeze({
  field_improvised: {
    key: 'field_improvised',
    label: 'Field Improvised (Pen, Candle Wax, Scissors / Basic Kit, -20%)',
    rank: 0,
    modPct: -20,
    uvPassBonus: -28
  },
  artisan_print_kit: {
    key: 'artisan_print_kit',
    label: 'Artisan / Print-Shop / Theatrical Makeup Kit (+0%)',
    rank: 1,
    modPct: 0,
    uvPassBonus: -10
  },
  pro_counterfeit_lab: {
    key: 'pro_counterfeit_lab',
    label: 'Syndicate / Intel Lab (Intaglio, UV Ink, Foil, Silicone SFX, +16%)',
    rank: 2,
    modPct: 16,
    uvPassBonus: 12
  },
  insider_authentic_blank: {
    key: 'insider_authentic_blank',
    label: 'Stolen Authentic Blank Stock / Official Signet / Backstopped (+24%)',
    rank: 3,
    modPct: 24,
    uvPassBonus: 26,
    hasAuthenticBlank: true
  }
});

export const FORG_INSPECTION_TIERS = Object.freeze({
  cursory_visual: {
    key: 'cursory_visual',
    label: 'Cursory Visual Glance (3 s Gate Guard / Bouncer)',
    modPct: 14,
    checksUv: false,
    checksForensic: false,
    checksCrypto: false
  },
  uv_loupe_tactile: {
    key: 'uv_loupe_tactile',
    label: 'Tactile Paper Feel, Magnifying Loupe & UV Blacklight',
    modPct: -8,
    checksUv: true,
    checksForensic: false,
    checksCrypto: false
  },
  forensic_lab_exam: {
    key: 'forensic_lab_exam',
    label: 'Forensic Document Lab (Ink Spectroscopy & Microscopy)',
    modPct: -26,
    checksUv: true,
    checksForensic: true,
    checksCrypto: false
  },
  rfid_live_database: {
    key: 'rfid_live_database',
    label: 'Electronic RFID / Biometric / Live Registry Cross-Check',
    modPct: -18,
    checksUv: true,
    checksForensic: false,
    checksCrypto: true
  }
});

export const FORG_SCENARIO_PRESETS = Object.freeze({
  medieval_royal_writ: {
    key: 'medieval_royal_writ',
    label: 'Medieval Forged Lord’s Safe-Conduct Writ & Wax Seal',
    sceneName: 'Forged Baronial Safe-Conduct Writ',
    mode: 'document_forgery',
    disguiseTier: 'character_makeup',
    familiarity: 'stranger_glance',
    viewLight: 'dim_tavern_dusk',
    viewDistM: 2.0,
    dialogueMin: 2,
    docType: 'medieval_wax_parchment',
    workshopTier: 'artisan_print_kit',
    inspectionTier: 'cursory_visual',
    hasReferenceSample: true,
    attireMismatch: false,
    notes: 'Replicating a baron’s signet seal and calligraphic hand on aged parchment to bluff past a torchlit city gate.'
  },
  noir_border_papers: {
    key: 'noir_border_papers',
    label: '1940s Border Crossing — Forged Typed Visa vs. Loupe',
    sceneName: 'Wartime Border Transit Visa',
    mode: 'document_forgery',
    disguiseTier: 'character_makeup',
    familiarity: 'photo_bolo',
    viewLight: 'normal_day',
    viewDistM: 1.5,
    dialogueMin: 3,
    docType: 'typed_paper_permit',
    workshopTier: 'pro_counterfeit_lab',
    inspectionTier: 'uv_loupe_tactile',
    hasReferenceSample: true,
    attireMismatch: false,
    notes: 'High-grade print-shop visa checked closely under a desk lamp & magnifier at a suspicious rail checkpoint.'
  },
  modern_passport_scanner: {
    key: 'modern_passport_scanner',
    label: 'Modern Airport — Forged e-Passport vs. RFID Scanner Trap',
    sceneName: 'Airport e-Passport Chip Check',
    mode: 'document_forgery',
    disguiseTier: 'character_makeup',
    familiarity: 'stranger_glance',
    viewLight: 'harsh_bright',
    viewDistM: 1.2,
    dialogueMin: 1,
    docType: 'chip_rfid_biometric',
    workshopTier: 'pro_counterfeit_lab',
    inspectionTier: 'rfid_live_database',
    hasReferenceSample: true,
    attireMismatch: false,
    notes: 'Looks flawless under UV, but an unsigned RFID chip trips electronic border readers unless backstopped via insider/authentic stock!'
  },
  prosthetic_vip_impersonation: {
    key: 'prosthetic_vip_impersonation',
    label: 'Close-Up Silicone Prosthetic Disguise & Accent Mimicry',
    sceneName: 'Executive Prosthetic Impersonation',
    mode: 'disguise',
    disguiseTier: 'prosthetic_sfx',
    familiarity: 'coworker_acquaintance',
    viewLight: 'normal_day',
    viewDistM: 2.2,
    dialogueMin: 8,
    docType: 'modern_id_passport',
    workshopTier: 'pro_counterfeit_lab',
    inspectionTier: 'cursory_visual',
    hasReferenceSample: true,
    attireMismatch: false,
    notes: 'Prosthetic cheekbones hide identity at 2 m, but sustained 8-minute dialogue against an acquaintance stresses vocal mimicry.'
  },
  street_bolo_evasion: {
    key: 'street_bolo_evasion',
    label: 'Quick Coat/Hat/Glasses Disguise Passing Patrol BOLO (10 m)',
    sceneName: 'Rainy Street BOLO Evasion',
    mode: 'disguise',
    disguiseTier: 'quick_wardrobe',
    familiarity: 'photo_bolo',
    viewLight: 'dark_rain_fog',
    viewDistM: 10.0,
    dialogueMin: 0,
    docType: 'modern_id_passport',
    workshopTier: 'field_improvised',
    inspectionTier: 'cursory_visual',
    hasReferenceSample: false,
    attireMismatch: false,
    notes: 'Zero dialogue at 10 m in rain lets a quick wardrobe/glasses swap defeat a routine patrol BOLO.'
  },
  custom: {
    key: 'custom',
    label: 'Custom Disguise or Forgery Scenario',
    sceneName: 'Custom Forgery / Disguise',
    mode: 'disguise',
    disguiseTier: 'character_makeup',
    familiarity: 'photo_bolo',
    viewLight: 'normal_day',
    viewDistM: 3.0,
    dialogueMin: 2,
    docType: 'modern_id_passport',
    workshopTier: 'artisan_print_kit',
    inspectionTier: 'uv_loupe_tactile',
    hasReferenceSample: true,
    attireMismatch: false,
    notes: 'Custom disguise or counterfeit document setup.'
  }
});

export function createDefaultForgeryState() {
  const p = FORG_SCENARIO_PRESETS.medieval_royal_writ;
  return {
    preset: p.key,
    sceneName: p.sceneName,
    mode: p.mode,
    disguiseTier: p.disguiseTier,
    familiarity: p.familiarity,
    viewLight: p.viewLight,
    viewDistM: p.viewDistM,
    dialogueMin: p.dialogueMin,
    docType: p.docType,
    workshopTier: p.workshopTier,
    inspectionTier: p.inspectionTier,
    actorSkill: 5,
    inspectorSkill: 5,
    hasReferenceSample: p.hasReferenceSample,
    attireMismatch: p.attireMismatch,
    craftedQualityPct: 65, // 0..100 live quality from Prep/Craft roll (default 65 = solid baseline)
    craftedLabel: 'Untested Baseline (65%)',
    notes: p.notes,
    lastRollOutcome: null
  };
}

export function normalizeForgeryState(raw) {
  const def = createDefaultForgeryState();
  if (!raw || typeof raw !== 'object') return def;
  const pick = (k, map, fb) => (map[k] ? k : fb);
  const num = (v, min, max, fb) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  return {
    preset: pick(raw.preset, FORG_SCENARIO_PRESETS, def.preset),
    sceneName: String(raw.sceneName || def.sceneName).slice(0, 96),
    mode: pick(raw.mode, FORG_MODES, def.mode),
    disguiseTier: pick(raw.disguiseTier, FORG_DISGUISE_TIERS, def.disguiseTier),
    familiarity: pick(raw.familiarity, FORG_FAMILIARITY_TIERS, def.familiarity),
    viewLight: pick(raw.viewLight, FORG_VIEW_LIGHTS, def.viewLight),
    viewDistM: round1(num(raw.viewDistM, 0.4, 80, def.viewDistM)),
    dialogueMin: round1(num(raw.dialogueMin, 0, 120, def.dialogueMin)),
    docType: pick(raw.docType, FORG_DOC_TYPES, def.docType),
    workshopTier: pick(raw.workshopTier, FORG_WORKSHOP_TIERS, def.workshopTier),
    inspectionTier: pick(raw.inspectionTier, FORG_INSPECTION_TIERS, def.inspectionTier),
    actorSkill: round1(num(raw.actorSkill, 1, 10, def.actorSkill)),
    inspectorSkill: round1(num(raw.inspectorSkill, 1, 10, def.inspectorSkill)),
    hasReferenceSample: Boolean(raw.hasReferenceSample),
    attireMismatch: Boolean(raw.attireMismatch),
    craftedQualityPct: Math.round(num(raw.craftedQualityPct, 10, 100, 65)),
    craftedLabel: String(raw.craftedLabel || def.craftedLabel).slice(0, 72),
    notes: String(raw.notes || '').slice(0, 320),
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

/**
 * Pull Actor Skill, Hygiene/Bloodstain Attire Mismatch (`js/appearance.js`), Inspector Skill & Atmosphere Light.
 */
export function buildForgeryPullFromScene(prevState, actor, inspector, db) {
  const cur = normalizeForgeryState(prevState);
  if (actor) {
    const caps = computeEffectiveCapabilities(actor, db);
    cur.actorSkill = clamp(Math.round((caps.effectiveSkill || actor.skill || 5) * 2) / 2, 1, 10);
    const ap = resolveCombatantAppearance(actor);
    cur.attireMismatch = Boolean(ap.bloodstained || ap.hygienePct < 35);
  }
  if (inspector) {
    const iCaps = computeEffectiveCapabilities(inspector, db);
    cur.inspectorSkill = clamp(Math.round((iCaps.effectiveSkill || inspector.skill || 5) * 2) / 2, 1, 10);
  }
  const light = db?.environment?.ambientLight;
  if (light === 'daylight') cur.viewLight = 'normal_day';
  else if (light === 'twilight') cur.viewLight = 'dim_tavern_dusk';
  else if (light === 'starlight' || light === 'pitch_dark') cur.viewLight = 'dark_rain_fog';
  return normalizeForgeryState(cur);
}

/**
 * Evaluate Craft/Prep Success % AND Checkpoint Inspection Pass % across Disguise or Document Forgery.
 */
export function evaluateForgeryScenario(rawState) {
  const s = normalizeForgeryState(rawState);
  const effSkill = clamp(scaleSkillValue(s.actorSkill, getGameSettings()), 1, 10);
  const effInsp = clamp(s.inspectorSkill, 1, 10);
  const workshop = FORG_WORKSHOP_TIERS[s.workshopTier];
  const warnings = [];
  const factors = [`Skill ${effSkill.toFixed(1)} vs Insp ${effInsp.toFixed(1)}`];

  if (s.mode === 'disguise') {
    const tier = FORG_DISGUISE_TIERS[s.disguiseTier];
    const fam = FORG_FAMILIARITY_TIERS[s.familiarity];
    const light = FORG_VIEW_LIGHTS[s.viewLight];

    // 1. Visual Acuity Seam Resolution at viewing distance
    // Angular size of makeup/prosthetic seam in arcminutes: theta = (seamMm / (1000 * distM)) * 3437.75
    const seamArcmin = round1((tier.seamMm / (1000 * Math.max(0.4, s.viewDistM))) * 3437.75);
    const acuityRatio = round1(seamArcmin / light.acuityArcmin);
    const acuityPen = acuityRatio <= 0.75
      ? 14 // Below visual resolution threshold -> seams invisible!
      : acuityRatio <= 1.5
        ? 0
        : -Math.min(34, Math.round((acuityRatio - 1.4) * 11));

    // 2. Vocal & Mannerism Mimicry Fatigue over sustained dialogueMin
    const vocalPen = s.dialogueMin > 0
      ? Math.min(36, Math.round(Math.sqrt(s.dialogueMin) * 5.2 * fam.vocalRate * (tier.isSpecificPerson ? 1.35 : 1.0)))
      : 0;
    const mismatchPen = s.attireMismatch ? -22 : 0;
    const refBonus = s.hasReferenceSample ? 8 : 0;

    // Prep / Application Check %
    const craftPct = Math.round(clamp(
      58 + (effSkill - tier.baseDiff) * 7.5 + Math.round(workshop.modPct * 0.6) + refBonus,
      6,
      97
    ));

    // Inspection Pass % incorporates live craftedQualityPct (65 = neutral)
    const qualityMod = Math.round((s.craftedQualityPct - 65) * 0.65);
    const rawPass = 52 + (effSkill - effInsp) * 4.5 + tier.masksIdentityMod + fam.modPct + light.modPct
      + acuityPen - vocalPen + mismatchPen + qualityMod;
    const passInspectionPct = Math.round(clamp(rawPass, 3, 97));

    if (acuityPen < -10) {
      warnings.push(`Close viewing (${s.viewDistM} m, ${seamArcmin}′ seam vs ${light.acuityArcmin}′ acuity) exposes makeup/wardrobe flaws — increase distance or dim light.`);
    }
    if (vocalPen >= 14) {
      warnings.push(`Sustained dialogue (${s.dialogueMin} min) causes vocal/accent mimicry drift (-${vocalPen}%) — keep exchanges brief!`);
    }
    if (s.attireMismatch) {
      warnings.push('Bloodstained / filthy clothing or hygiene mismatch sharply undermines disguise credibility (-22%).');
    }

    if (acuityPen !== 0) factors.push(`Acuity ${acuityPen > 0 ? '+' : ''}${acuityPen}%`);
    if (vocalPen > 0) factors.push(`Vocal Fatigue -${vocalPen}%`);
    if (qualityMod !== 0) factors.push(`Prep Quality ${qualityMod > 0 ? '+' : ''}${qualityMod}%`);

    let verdict = 'Convincing Disguise';
    let verdictTone = 'ok';
    if (passInspectionPct < 38) { verdict = 'Easily Spotted'; verdictTone = 'danger'; }
    else if (passInspectionPct < 66) { verdict = 'Fragile Cover'; verdictTone = 'warn'; }

    return {
      mode: 'disguise',
      state: s,
      effSkill: round1(effSkill),
      craftPct,
      passInspectionPct,
      prepTimeMin: tier.prepMin,
      physicsLabel: `Seam ${seamArcmin}′ vs ${light.acuityArcmin}′ Eye Acuity (${acuityRatio}×) • Talk ${s.dialogueMin} min`,
      factors,
      warnings,
      verdict,
      verdictTone
    };
  }

  // --- DOCUMENT FORGERY & COUNTERFEITING ---
  const doc = FORG_DOC_TYPES[s.docType];
  const insp = FORG_INSPECTION_TIERS[s.inspectionTier];
  const refBonus = s.hasReferenceSample ? 12 : -10;
  const rankGap = Math.max(0, doc.minWorkshopRank - workshop.rank);
  const rankGapPen = rankGap * 18;

  // Hard physical screening traps
  let cryptoBlocked = false;
  let uvPen = 0;
  if (doc.cryptoChip && insp.checksCrypto && !workshop.hasAuthenticBlank) {
    cryptoBlocked = true;
    warnings.push('CRYPTOGRAPHIC / REGISTRY GATE: Unsigned forged RFID/biometric chip fails electronic database verification unless backstopped via Authentic Blank / Hacking!');
  }
  if (doc.uvSecurity && insp.checksUv) {
    uvPen = workshop.uvPassBonus;
    if (uvPen < 0) {
      warnings.push(`UV / Loupe check exposes missing cotton substrate, UV fibers, or microprint (${uvPen}%) without a Pro Lab or Authentic Blank.`);
    }
  }
  if (rankGap > 0) {
    warnings.push(`Workshop (${workshop.label.split(' (')[0]}) lacks specialized press/foil/stock for ${doc.label.split(' (')[0]} (-${rankGapPen}%).`);
  }

  const craftPct = Math.round(clamp(
    54 + (effSkill - doc.baseDiff) * 7.8 + workshop.modPct + refBonus - rankGapPen,
    4,
    97
  ));

  const qualityMod = Math.round((s.craftedQualityPct - 65) * 0.72);
  let rawPass = 54 + (effSkill - effInsp) * 4.2 + insp.modPct + uvPen + qualityMod - Math.round(rankGapPen * 0.65);
  if (cryptoBlocked) rawPass = Math.min(rawPass, 6);
  const passInspectionPct = Math.round(clamp(rawPass, 2, 97));

  if (workshop.modPct !== 0) factors.push(`Tools ${workshop.modPct > 0 ? '+' : ''}${workshop.modPct}%`);
  if (qualityMod !== 0) factors.push(`Doc Quality ${qualityMod > 0 ? '+' : ''}${qualityMod}%`);
  if (uvPen !== 0) factors.push(`UV/Loupe ${uvPen > 0 ? '+' : ''}${uvPen}%`);

  let verdict = 'Passable Forgery';
  let verdictTone = 'ok';
  if (cryptoBlocked || passInspectionPct < 36) {
    verdict = cryptoBlocked ? 'CRYPTO / DB TRAP' : 'Likely Exposed';
    verdictTone = 'danger';
  } else if (passInspectionPct < 66) {
    verdict = 'Holds Under Light Check';
    verdictTone = 'warn';
  }

  return {
    mode: 'document_forgery',
    state: s,
    effSkill: round1(effSkill),
    craftPct,
    passInspectionPct,
    prepTimeMin: doc.craftMin,
    cryptoBlocked,
    physicsLabel: `${doc.uvSecurity ? 'UV/Microprint' : 'Period Paper/Seal'}${doc.cryptoChip ? ' + Crypto Chip' : ''} • Prep ~${doc.craftMin} min`,
    factors,
    warnings,
    verdict,
    verdictTone
  };
}

/**
 * Step 1 Roll: Craft / Apply the Disguise or Forged Document, setting live `craftedQualityPct` (25–98%).
 */
export function rollForgeryCraftPrep(rawState, rawRoll = null, rng = Math.random) {
  const ev = evaluateForgeryScenario(rawState);
  const next = Object.assign({}, ev.state);
  const hasCustom = rawRoll !== null && rawRoll !== '' && Number.isFinite(Number(rawRoll)) && Number(rawRoll) >= 1 && Number(rawRoll) <= 100;
  const roll = hasCustom ? Math.round(Number(rawRoll)) : (Math.floor((rng || Math.random)() * 100) + 1);

  const margin = ev.craftPct - roll;
  const crit = roll <= Math.max(4, Math.round(ev.craftPct * 0.16));
  const pass = roll <= ev.craftPct;

  let qual = 65;
  let label = 'Passable (65%)';
  if (crit) {
    qual = clamp(90 + Math.round(margin * 0.15), 90, 99);
    label = `Masterwork (${qual}%)`;
  } else if (pass) {
    qual = clamp(68 + Math.round(margin * 0.45), 68, 89);
    label = `Convincing (${qual}%)`;
  } else if (roll <= ev.craftPct + 18) {
    qual = clamp(45 + Math.round(margin * 0.6), 42, 62);
    label = `Flawed / Rough (${qual}%)`;
  } else {
    qual = clamp(25 + Math.round((100 - roll) * 0.4), 20, 40);
    label = `Botched / Obvious (${qual}%)`;
  }

  next.craftedQualityPct = qual;
  next.craftedLabel = label;
  const outcome = {
    action: 'craft',
    success: pass,
    roll,
    isAuto: !hasCustom,
    chancePct: ev.craftPct,
    craftedQualityPct: qual,
    summary: `PREP ${pass ? (crit ? 'MASTERWORK' : 'COMPLETE') : 'FLAWED'} (${hasCustom ? 'Roll' : 'Auto'} ${roll} ${pass ? '≤' : '>'} ${ev.craftPct}%) — Quality set to ${label} (${ev.prepTimeMin} min). Now test against any checkpoint!`
  };
  next.lastRollOutcome = outcome;
  return { state: normalizeForgeryState(next), evalRes: evaluateForgeryScenario(next), outcome };
}

/**
 * Step 2 Roll: Test the prepared Disguise or Forged Document against an Inspector / Checkpoint (`d100 <= passInspectionPct`).
 */
export function rollForgeryInspection(rawState, rawRoll = null, rng = Math.random) {
  const ev = evaluateForgeryScenario(rawState);
  const next = Object.assign({}, ev.state);
  const hasCustom = rawRoll !== null && rawRoll !== '' && Number.isFinite(Number(rawRoll)) && Number(rawRoll) >= 1 && Number(rawRoll) <= 100;
  const roll = hasCustom ? Math.round(Number(rawRoll)) : (Math.floor((rng || Math.random)() * 100) + 1);

  const pass = roll <= ev.passInspectionPct;
  const softSuspicion = !pass && !ev.cryptoBlocked && roll <= Math.min(95, ev.passInspectionPct + 15);
  const noun = next.mode === 'disguise' ? 'Disguise' : 'Forged Document';

  let tier = 'exposed';
  let detail = '';
  if (pass) {
    tier = 'passed';
    detail = `${noun} passed inspection cleanly (${next.craftedLabel}) — waved straight through!`;
  } else if (softSuspicion) {
    tier = 'probing';
    detail = `Inspector frowns & asks a probing follow-up / takes a closer look — switch to Deception or talk your way out!`;
  } else {
    tier = 'exposed';
    detail = ev.cryptoBlocked
      ? `ELECTRONIC REJECT! Reader flagged invalid cryptographic signature / missing registry record — immediate detention alert!`
      : `COUNTERFEIT / DISGUISE BLOWN! Inspector spotted obvious physical flaws (${next.craftedLabel}) and raises an alarm!`;
  }

  const outcome = {
    action: 'inspect',
    tier,
    success: pass,
    roll,
    isAuto: !hasCustom,
    chancePct: ev.passInspectionPct,
    summary: `${tier === 'passed' ? 'PASSED CHECK' : tier === 'probing' ? 'SUSPICIOUS PROBE' : 'EXPOSED!'} (${hasCustom ? 'Roll' : 'Auto'} ${roll} ${pass ? '≤' : '>'} ${ev.passInspectionPct}%) — ${detail}`
  };
  next.lastRollOutcome = outcome;
  return { state: normalizeForgeryState(next), evalRes: ev, outcome };
}
