import { isProtectedDataEntry } from '../data.js';
import {
  WEAPON_OPTIC_PRESETS,
  STOCK_PRESETS,
  GRIP_PRESETS,
  UNDERBARREL_PRESETS
} from '../attachments.js';
import {
  SPECIES_CATALOG,
  HUMAN_STANCE_PRESETS,
  TRAIT_WEAKNESS_CATALOG,
  getAllSpeciesCatalog,
  getSpeciesSpec,
  normalizePostureForSpecies,
  resolveCombatantPhysiologyTraits,
  normalizePhysiologyTraits
} from '../species.js';
import {
  CYBERWARE_CATALOG,
  ENERGY_SHIELD_PRESETS,
  normalizeCyberwareList
} from '../scifi.js';
import { getGameSettings } from '../settings.js';
import {
  NON_COMBAT_SKILL_CATALOG,
  NON_COMBAT_SKILL_KEYS,
  normalizeNonCombatSkills
} from '../character-gen.js';
import {
  VEHICLE_ARCHETYPES,
  VEHICLE_SILHOUETTE_TYPES,
  getVehicleArchetype
} from '../vehicles.js';
import {
  loadSilhouetteSvg,
  loadVehicleSilhouetteSvg,
  mountVehicleSvgSpec,
  parseAndSanitizeUploadedSvg,
  buildDownloadableSvgText
} from '../loader.js';
import { BODY_ARMOR_PRESETS, HELMET_PRESETS, coversArrayToMode } from '../terminal.js';
import { PPE_PROTECTION_PRESETS } from '../hazards.js';
import { computePhysicalProfile } from '../physique.js';
import { computeCombatantInventorySummary } from '../inventory.js';
import { OUTFIT_STYLE_PRESETS, APPEARANCE_TRAIT_PRESETS, resolveCombatantAppearance } from '../appearance.js';
import { MARTIAL_ARTS_CATALOG, normalizeMartialArtsList } from '../martial-arts.js';
import { populateVisionOpticSelect } from './tracker.js';

const DM_TAB_LABELS = {
  characters: 'Characters',
  weapons: 'Firearms',
  ammo: 'Ammunition',
  meleeWeapons: 'Melee',
  shields: 'Shields',
  armors: 'Armors',
  explosives: 'Explosives',
  environments: 'Environments',
  customSpecies: 'Target Types',
  customVehicleArchetypes: 'Vehicle Types'
};

const TARGET_ASPECTS = ['front', 'front-right', 'side-right', 'back-right', 'back', 'back-left', 'side-left', 'front-left'];
const VEHICLE_ASPECTS = ['front', 'front-right', 'side-right', 'back-right', 'back', 'back-left', 'side-left', 'front-left', 'top'];
const MIRROR_ASPECT_PAIR = {
  'front-right': 'front-left',
  'front-left': 'front-right',
  'side-right': 'side-left',
  'side-left': 'side-right',
  'back-right': 'back-left',
  'back-left': 'back-right'
};

function flattenSpeciesFormSource(sp) {
  const s = sp || SPECIES_CATALOG.canine;
  return {
    name: s.name || s.label || '',
    shortLabel: s.shortLabel || '',
    isAnimal: String(Boolean(s.isAnimal)),
    silhouetteBase: s.silhouetteBase || (s.key && SPECIES_CATALOG[s.key] ? s.key : 'canine'),
    canShoot: String(Boolean(s.canShoot)),
    canParryWeapon: String(Boolean(s.canParryWeapon)),
    canUseShield: String(Boolean(s.canUseShield)),
    refHeightCm: s.refHeightCm ?? 72,
    defaultHeightCm: s.defaultHeightCm ?? s.refHeightCm ?? 72,
    defaultMassKg: s.defaultMassKg ?? 38,
    defaultStrength: s.defaultStrength ?? 5,
    defaultAgility: s.defaultAgility ?? 5,
    defaultEndurance: s.defaultEndurance ?? 5,
    defaultSkill: s.defaultSkill ?? 1,
    defaultMeleeSkill: s.defaultMeleeSkill ?? 6,
    defaultMarksmanship: s.defaultMarksmanship ?? 1,
    defaultArcherySkill: s.defaultArcherySkill ?? 1,
    defaultThrowSkill: s.defaultThrowSkill ?? 1,
    defaultMeleeWeaponId: s.defaultMeleeWeaponId || 'mwpn_unarmed',
    walkMs: s.moveSpeedsMs?.walk ?? 2.0,
    tacticalMs: s.moveSpeedsMs?.tactical ?? 4.8,
    sprintMs: s.moveSpeedsMs?.sprint ?? 11.0,
    multCrouched: s.postureSpeedMult?.Crouched ?? 0.58,
    multProne: s.postureSpeedMult?.Prone ?? 0.24,
    tokenWidthM: s.tokenSpec?.widthM ?? 0.35,
    tokenLengthM: s.tokenSpec?.lengthM ?? 1.15,
    tokenHeadR: s.tokenSpec?.headR ?? 0.13,
    tokenHeadOffsetM: s.tokenSpec?.headOffsetM ?? 0.42,
    tokenEarShape: s.tokenSpec?.earShape || 'pointed',
    tokenColor: s.tokenSpec?.color || '#8b9dc3',
    groundYStanding: s.groundYByPosture?.Standing ?? -48,
    maxHStanding: s.maxHeightByPosture?.Standing ?? 84,
    midHStanding: s.midHeightByPosture?.Standing ?? 46,
    aimYStanding: s.defaultAimYByPosture?.Standing ?? 0,
    boxWStanding: s.boxWidthByPosture?.Standing ?? 125,
    groundYProne: s.groundYByPosture?.Prone ?? -14,
    maxHProne: s.maxHeightByPosture?.Prone ?? 34,
    aimYProne: s.defaultAimYByPosture?.Prone ?? -2,
    traitBloodless: Boolean(s.traits?.bloodless),
    traitPainless: Boolean(s.traits?.painless),
    traitNonBreathing: Boolean(s.traits?.nonBreathing),
    traitStunImmune: Boolean(s.traits?.stunImmune),
    traitRegenPerHour: s.traits?.regenPerHour ?? 0
  };
}

function flattenVehicleArchFormSource(arch) {
  const a = arch || VEHICLE_ARCHETYPES.civ_sedan;
  const eng = a.engine || {};
  const tr = a.transmission || {};
  const arm = a.armorSummary || {};
  return {
    name: a.name || a.label || '',
    category: a.category || 'civilian',
    silhouetteBase: a.silhouetteBase || (VEHICLE_SILHOUETTE_TYPES[a.svgClass] ? a.svgClass : 'sedan'),
    svgClass: a.svgClass || '',
    massKg: a.massKg ?? 1480,
    dimsM: `${a.lengthM ?? 4.75}, ${a.widthM ?? 1.84}, ${a.heightM ?? 1.44}`,
    wheelbaseM: a.wheelbaseM ?? 2.75,
    trackWidthM: a.trackWidthM ?? 1.58,
    cgHeightM: a.cgHeightM ?? 0.54,
    wheelRadiusM: a.wheelRadiusM ?? 0.32,
    groundClearanceM: a.groundClearanceM ?? 0.15,
    aeroStr: `${a.dragCd ?? 0.30}, ${a.frontalAreaM2 ?? 2.28}`,
    crumpleStiffnessKNm: a.crumpleStiffnessKNm ?? 420,
    driveType: a.driveType || 'fwd',
    wheelCount: a.wheelCount ?? 4,
    restraintLevel: a.restraintLevel || 'airbag_belt',
    maxSteerDeg: a.maxSteerDeg ?? 34,
    maxBrakeDecelG: a.maxBrakeDecelG ?? 0.96,
    engLabel: eng.label || '2.0L Turbo I4',
    engFuel: eng.fuelType || 'gasoline',
    engTorqueStr: `${eng.peakTorqueNm ?? 320} @ ${eng.peakTorqueRpm ?? 2600}`,
    engPowerStr: `${eng.peakPowerKw ?? 165} @ ${eng.peakPowerRpm ?? 5600}`,
    engRpmStr: `${eng.idleRpm ?? 750} / ${eng.stallRpm ?? 560} / ${eng.redlineRpm ?? 6500}`,
    transType: tr.type || 'auto',
    gearRatiosStr: (tr.gearRatios || [3.75, 2.22, 1.48, 1.12, 0.88]).join(', '),
    transMiscStr: `${tr.reverseRatio ?? 3.45}, ${tr.finalDrive ?? 3.65}, ${tr.efficiency ?? 0.88}, ${tr.shiftTimeSec ?? 0.28}`,
    armorMmStr: `${arm.frontMm ?? 1.4}, ${arm.sideMm ?? 1.1}, ${arm.rearMm ?? 1.1}, ${arm.roofMm ?? 0.9}`,
    hasEra: String(Boolean(arm.hasEra)),
    seatsSpec: (a.seats || []).map((s) => `${s.role}:${s.label}${s.exposed ? ':exposed' : ''}`).join('\n'),
    mountsSpec: (a.defaultMounts || []).map((m) => `${m.slot}:${m.weaponId}:${m.label}`).join('\n')
  };
}

const dmListGroupOpenState = new Map();
const dmFormSectionOpenState = new Map();
let dmFilterTab = '';
let dmFilterQuery = '';

function classifyDataManagerEntry(activeTab, item) {
  const name = String(item?.name || item?.label || '');
  if (activeTab === 'characters') {
    const spSpec = getSpeciesSpec(item?.species);
    return !spSpec.isAnimal
      ? { key: 'human', label: 'Human Combatants', order: 0 }
      : { key: 'animal', label: 'Animals & Wildlife', order: 1 };
  }
  if (activeTab === 'weapons') {
    const cat = item?.weaponCategory || 'firearm';
    if (cat === 'launcher') {
      return { key: 'launchers', label: 'Grenade Launchers', order: 4 };
    }
    if (cat === 'bow' || cat === 'crossbow') {
      return { key: 'archery', label: 'Bows & Crossbows', order: 3 };
    }
    const isShotgun = item?.barrelTwistInches === 0 || /\b(12ga|20ga|410|shotgun|benelli|saiga|870)\b/i.test(name);
    if (isShotgun) return { key: 'shotguns', label: 'Shotguns', order: 2 };
    const isPistol = item?.hands === 1
      || (item?.hands !== 2 && ((Number.isFinite(item?.barrelLengthMm) && item.barrelLengthMm <= 180)
      || /\b(sidearm|pistol|revolver|makarov|m17|m1911|686|glock)\b/i.test(name)));
    if (isPistol) return { key: 'pistols', label: 'Pistols & Revolvers', order: 1 };
    return { key: 'rifles', label: 'Rifles, Carbines & DMRs', order: 0 };
  }
  if (activeTab === 'ammo') {
    const dm = item?.dragModel || 'G1';
    const bt = item?.bulletType || 'FMJ';
    const pc = item?.propellantClass || 'medium_rifle';
    if (dm === 'ARROW' || ['Broadhead', 'Bodkin', 'FieldPoint'].includes(bt)) {
      return { key: 'arrows', label: 'Arrows & Bolts', order: 4 };
    }
    if (pc === 'shotgun_flake' || bt === 'Pellet' || bt === 'Slug' || dm === 'SPHERE') {
      return { key: 'shotgun', label: 'Shotgun Shells', order: 3 };
    }
    if (pc === 'fast_pistol') {
      return { key: 'pistol', label: 'Pistol & Rimfire', order: 0 };
    }
    if (pc === 'intermediate_rifle') {
      return { key: 'intermediate', label: 'Intermediate Rifle', order: 1 };
    }
    if (pc === 'medium_rifle' || pc === 'slow_magnum') {
      return { key: 'rifle_magnum', label: 'Full-Power & Magnum', order: 2 };
    }
    return { key: 'black_powder', label: 'Black Powder & Other', order: 5 };
  }
  if (activeTab === 'meleeWeapons') {
    const era = item?.era || 'modern';
    if (era === 'natural' || item?.category === 'natural' || item?.category === 'unarmed') {
      return { key: 'natural', label: 'Unarmed & Natural', order: 2 };
    }
    if (era === 'modern' || era === 'ww2') {
      return { key: 'modern', label: 'Modern & Tactical', order: 0 };
    }
    return { key: 'historical', label: 'Historical & Frontier', order: 1 };
  }
  if (activeTab === 'shields') {
    const era = item?.era || 'modern';
    if (era === 'modern' || era === 'ww2') {
      return { key: 'modern', label: 'Modern & Tactical', order: 0 };
    }
    return { key: 'historical', label: 'Historical & Universal', order: 1 };
  }
  if (activeTab === 'armors') {
    if (item?.id === 'none' || Number(item?.massKg) <= 0) {
      return { key: 'none', label: 'Unarmored / None', order: 0 };
    }
    if (item?.slot === 'helmet') {
      return { key: 'helmet', label: 'Helmets & Headgear', order: 3 };
    }
    const era = item?.era || 'modern';
    if (era === 'modern' || era === 'ww2') {
      return { key: 'body_modern', label: 'Body Armor — Modern', order: 1 };
    }
    return { key: 'body_hist', label: 'Body Armor — Historical & Hide', order: 2 };
  }
  if (activeTab === 'explosives') {
    if (item?.delivery === 'launcher') {
      return { key: 'launcher', label: '40mm Launcher Rounds', order: 2 };
    }
    const cat = item?.category || 'frag';
    if (cat === 'smoke' || cat === 'incendiary') {
      return { key: 'utility', label: 'Smoke & Incendiary', order: 1 };
    }
    return { key: 'lethal', label: 'Frag & Blast', order: 0 };
  }
  if (activeTab === 'environments') {
    return (item?.ambientLight || 'daylight') === 'daylight'
      ? { key: 'day', label: 'Daylight & Weather', order: 0 }
      : { key: 'night', label: 'Twilight & Night', order: 1 };
  }
  if (activeTab === 'customSpecies') {
    return item?.isAnimal !== false
      ? { key: 'animal_types', label: 'Custom Animals / Creatures', order: 0 }
      : { key: 'biped_types', label: 'Custom Humanoids / Bipeds', order: 1 };
  }
  if (activeTab === 'customVehicleArchetypes') {
    return item?.category === 'military'
      ? { key: 'mil_veh', label: 'Military & Armored Types', order: 1 }
      : { key: 'civ_veh', label: 'Civilian Vehicle Types', order: 0 };
  }
  return { key: 'all', label: DM_TAB_LABELS[activeTab] || 'Entries', order: 0 };
}

function syncDmListToggleButton(btn, container) {
  if (!btn || !container) return;
  const groups = [...container.querySelectorAll('details.dm-list-group')];
  const anyClosed = groups.some((g) => !g.open);
  btn.textContent = anyClosed ? '▾ All' : '▸ Collapse';
  btn.title = anyClosed ? 'Expand all item categories' : 'Collapse all item categories';
  btn.disabled = groups.length <= 1;
}

function syncDmSectionToggleButton(btn, formEl) {
  if (!btn || !formEl) return;
  const sections = [...formEl.querySelectorAll('details.dm-form-section')].filter((s) => !s.classList.contains('hidden'));
  const anyClosed = sections.some((s) => !s.open);
  btn.textContent = anyClosed ? 'Expand All' : 'Collapse All';
  btn.title = anyClosed ? 'Open all editable field categories' : 'Collapse all editable field categories';
}

function syncConditionalFormVisibility(formEl, activeTab) {
  if (!formEl) return;
  if (activeTab === 'characters') {
    const spKey = formEl.elements.namedItem('species')?.value || 'human';
    const spSpec = getSpeciesSpec(spKey);
    const ubKey = formEl.elements.namedItem('underbarrel')?.value || 'none';
    const hasUbgl = !spSpec.isAnimal && Boolean(UNDERBARREL_PRESETS[ubKey]?.glSpec);
    formEl.querySelectorAll('[data-human-only="true"]').forEach((el) => {
      el.classList.toggle('hidden', spSpec.isAnimal);
    });
    formEl.querySelectorAll('[data-ubgl-only="true"]').forEach((el) => {
      el.classList.toggle('hidden', spSpec.isAnimal || !hasUbgl);
    });
    const showScifi = Boolean(getGameSettings()?.enabledFeatures?.scifiRules);
    formEl.querySelectorAll('[data-scifi-only="true"]').forEach((el) => {
      el.classList.toggle('hidden', !showScifi);
    });
    const posSel = formEl.elements.namedItem('posture');
    if (posSel) {
      [...posSel.options].forEach((opt) => {
        const ok = spSpec.postures.includes(opt.value);
        opt.hidden = !ok;
        opt.disabled = !ok;
      });
      posSel.value = normalizePostureForSpecies(spSpec.key, posSel.value);
    }
  } else if (activeTab === 'weapons') {
    const cat = formEl.elements.namedItem('weaponCategory')?.value || 'firearm';
    const isArch = cat === 'bow' || cat === 'crossbow';
    const isLauncher = cat === 'launcher';
    formEl.querySelectorAll('[data-archery-only="true"]').forEach((el) => el.classList.toggle('hidden', !isArch));
    formEl.querySelectorAll('[data-firearm-only="true"]').forEach((el) => el.classList.toggle('hidden', isArch));
    formEl.querySelectorAll('[data-launcher-only="true"]').forEach((el) => el.classList.toggle('hidden', !isLauncher));
  } else if (activeTab === 'ammo') {
    const dm = formEl.elements.namedItem('dragModel')?.value || 'G1';
    const bt = formEl.elements.namedItem('bulletType')?.value || 'FMJ';
    const isArr = dm === 'ARROW' || ['Broadhead', 'Bodkin', 'FieldPoint'].includes(bt);
    formEl.querySelectorAll('[data-arrow-only="true"]').forEach((el) => el.classList.toggle('hidden', !isArr));
    formEl.querySelectorAll('[data-firearm-ammo-only="true"]').forEach((el) => el.classList.toggle('hidden', isArr));
  } else if (activeTab === 'explosives') {
    const cat = formEl.elements.namedItem('category')?.value || 'frag';
    const deliv = formEl.elements.namedItem('delivery')?.value || 'thrown';
    const smokeSec = formEl.querySelector('details.dm-form-section[data-section="smoke"]');
    if (smokeSec) {
      smokeSec.classList.toggle('hidden', cat !== 'smoke');
      if (cat === 'smoke') smokeSec.open = true;
    }
    const isLauncherExp = deliv === 'launcher';
    formEl.querySelectorAll('[data-launcher-exp-only="true"]').forEach((el) => el.classList.toggle('hidden', !isLauncherExp));
    const launcherSec = formEl.querySelector('details.dm-form-section[data-section="launcher"]');
    if (launcherSec && isLauncherExp) launcherSec.open = true;
  } else if (activeTab === 'customSpecies') {
    const isAnim = formEl.elements.namedItem('isAnimal')?.value !== 'false';
    formEl.querySelectorAll('[data-sp-biped-only="true"]').forEach((el) => el.classList.toggle('hidden', isAnim));
  }
}

function resolveTargetCollection(db, tab) {
  const key = tab === 'characters' ? 'combatants' : tab;
  return Array.isArray(db?.[key]) ? db[key] : [];
}

function buildSheetHeroData(activeTab, formEl, db, currentItem) {
  const str = (n, fb = '') => {
    const el = formEl?.elements?.namedItem(n);
    return el ? String(el.value ?? '').trim() : fb;
  };
  const num = (n, fb = 0) => {
    const v = parseFloat(formEl?.elements?.namedItem(n)?.value);
    return Number.isFinite(v) ? v : fb;
  };
  const selLabel = (n, fb = '—') => {
    const el = formEl?.elements?.namedItem(n);
    if (!el || el.tagName !== 'SELECT') return fb;
    return el.options[el.selectedIndex]?.text || fb;
  };

  const title = str('name') || (currentItem ? (currentItem.name || currentItem.label || currentItem.id) : `New ${DM_TAB_LABELS[activeTab] || activeTab}`);
  const targetKey = activeTab === 'characters' ? 'combatants' : activeTab;
  const isProt = currentItem ? isProtectedDataEntry(targetKey, currentItem) : false;
  const badge = currentItem ? (isProt ? `${DM_TAB_LABELS[activeTab]} • Core` : (DM_TAB_LABELS[activeTab] || activeTab)) : 'New Entry';
  let sub = currentItem ? `ID: ${currentItem.id}` : 'Unsaved draft — review specs and click Save Entry';
  const metrics = [];

  if (activeTab === 'characters') {
    const spKey = str('species', 'human');
    const spSpec = getSpeciesSpec(spKey);
    const hCm = num('heightCm', 175);
    const mKg = num('massKg', 78);
    const st = num('strength', 5);
    const ag = num('agility', 5);
    const en = num('endurance', 5);
    const prof = computePhysicalProfile({
      id: currentItem?.id || 'dm_hero',
      name: title,
      species: spKey,
      massKg: mKg,
      heightCm: hCm,
      strength: st,
      agility: ag,
      endurance: en
    }, 0);
    const wpnName = spSpec.isAnimal ? selLabel('meleeWeaponId', 'Natural') : (str('weaponId') ? selLabel('weaponId', 'None') : selLabel('meleeWeaponId', 'Unarmed'));
    sub = `${spSpec.label.split(' (')[0]} • ${str('posture', 'Standing')}${!spSpec.isAnimal ? ` • ${wpnName}` : ''}`;
    metrics.push({ label: 'Body', val: `${Math.round(hCm)} cm / ${mKg} kg` });
    metrics.push({ label: 'STR / AGI / END', val: `${st} / ${ag} / ${en}` });
    if (prof) {
      metrics.push({ label: 'Sprint', val: `${prof.baseline.speeds.sprintMs.toFixed(1)} m/s` });
      metrics.push({ label: prof.isAnimal ? 'Drag Cap' : 'Carry / 2H Lift', val: prof.isAnimal ? `${prof.baseline.dragCapacityKg} kg` : `${prof.baseline.carryCapacityKg} / ${prof.baseline.twoHandLiftKg} kg` });
    }
    if (currentItem) {
      const invSum = computeCombatantInventorySummary(currentItem, db);
      metrics.push({ label: 'Carried Load', val: `${invSum.totalCarriedKg.toFixed(1)} kg` });
      const wCnt = currentItem.medical?.wounds?.length || 0;
      const cCnt = currentItem.medical?.conditions?.length || 0;
      metrics.push({ label: 'Status', val: wCnt > 0 || cCnt > 0 ? `${wCnt}W / ${cCnt}C` : 'Healthy' });
      const ap = resolveCombatantAppearance(currentItem);
      metrics.push({ label: 'Hygiene', val: `${ap.hygienePct}%${ap.bloodstained ? ' (Blood)' : ''}` });
    }
  } else if (activeTab === 'weapons') {
    const cat = str('weaponCategory', 'firearm');
    const isArch = cat === 'bow' || cat === 'crossbow';
    sub = `${selLabel('weaponCategory', cat)} • ${selLabel('energyWeaponType', 'Kinetic')}`;
    metrics.push({ label: 'Mass', val: `${num('massKg', 0).toFixed(2)} kg` });
    metrics.push({ label: 'Accuracy', val: `${num('accuracyMoa', 0).toFixed(1)} MOA` });
    if (isArch) {
      metrics.push({ label: 'Draw', val: `${num('drawWeightLbs', 70)} lbs @ ${num('drawLengthIn', 29)}"` });
      metrics.push({ label: 'Efficiency', val: `${Math.round(num('bowEfficiency', 0.78) * 100)}%` });
    } else {
      metrics.push({ label: 'Barrel', val: `${Math.round(num('barrelLengthMm', 0))} mm` });
      const tw = num('barrelTwistInches', 0);
      metrics.push({ label: 'Twist', val: tw > 0 ? `1:${tw}"` : 'Smoothbore' });
    }
    metrics.push({ label: 'Cyclic Rate', val: `${Math.round(num('cyclicRpm', 0))} RPM` });
    metrics.push({ label: 'Mag Cap', val: `${Math.round(num('magCapacity', 0))} rds` });
  } else if (activeTab === 'ammo') {
    const bt = str('bulletType', 'FMJ');
    const dm = str('dragModel', 'G1');
    sub = `${selLabel('bulletType', bt)} • Drag ${dm} • ${selLabel('materialTag', 'Standard')}`;
    metrics.push({ label: 'Proj Mass', val: `${num('massGrains', 0)} gr` });
    metrics.push({ label: 'Diameter', val: `${num('diameterMm', 0).toFixed(2)} mm` });
    metrics.push({ label: 'BC / Scale', val: `${num('ballisticCoefficient', 0).toFixed(3)}` });
    const pCnt = Math.round(num('pelletCount', 1));
    if (dm === 'ARROW' || ['Broadhead', 'Bodkin', 'FieldPoint'].includes(bt)) {
      metrics.push({ label: 'Blade / Tip', val: `${num('bladeWidthMm', 0)} mm / ${num('tipAreaMm2', 0)} mm²` });
    } else {
      metrics.push({ label: 'Charge', val: `${num('propellantMassGrains', 0)} gr` });
      metrics.push({ label: 'Payload', val: pCnt > 1 ? `${pCnt} pellets` : 'Single Proj' });
    }
  } else if (activeTab === 'meleeWeapons') {
    sub = `${selLabel('era', 'Modern')} • ${selLabel('grip', '1H')} • ${selLabel('materialTag', 'Standard')}`;
    metrics.push({ label: 'Mass', val: `${num('massKg', 0).toFixed(2)} kg` });
    metrics.push({ label: 'Length', val: `${num('lengthM', 0).toFixed(2)} m` });
    metrics.push({ label: 'Reach Band', val: `${num('reachMinM', 0).toFixed(2)}–${num('reachMaxM', 0).toFixed(2)} m` });
    metrics.push({ label: 'Parry Rating', val: `${num('parryRating', 0).toFixed(2)}` });
    metrics.push({ label: 'Swing / Thrust', val: `${str('swingDamageType', 'none')} / ${str('thrustDamageType', 'none')}` });
  } else if (activeTab === 'shields') {
    sub = `${selLabel('era', 'Modern')} Protective Shield`;
    metrics.push({ label: 'Dimensions', val: `${Math.round(num('widthCm', 0))}×${Math.round(num('heightCm', 0))} cm` });
    metrics.push({ label: 'Mass', val: `${num('massKg', 0).toFixed(1)} kg` });
    metrics.push({ label: 'Parry Bonus', val: `+${Math.round(num('parryBonus', 0) * 100)}%` });
    metrics.push({ label: 'Passive Cover', val: `${Math.round(num('passiveCoverFrac', 0) * 100)}%` });
    metrics.push({ label: 'Cut / Pierce', val: `${Math.round(num('cutDefeatJ', 0))} / ${Math.round(num('pierceDefeatJ', 0))} J` });
  } else if (activeTab === 'armors') {
    sub = `${selLabel('slot', 'Body')} • ${selLabel('era', 'Modern')} • ${selLabel('coversMode', '')}`;
    metrics.push({ label: 'Weight', val: `${num('massKg', 0).toFixed(1)} kg` });
    metrics.push({ label: 'Thickness', val: `${num('thicknessMm', 0).toFixed(1)} mm` });
    metrics.push({ label: 'Yield / Density', val: `${Math.round(num('ryieldMpa', 0))} MPa` });
    metrics.push({ label: 'Cut / Pierce', val: `${Math.round(num('cutDefeatJ', 0))} / ${Math.round(num('pierceDefeatJ', 0))} J` });
    metrics.push({ label: 'Flash Shield', val: `${Math.round(num('flashAtten', 0) * 100)}%` });
  } else if (activeTab === 'explosives') {
    sub = `${selLabel('category', 'Frag')} • ${selLabel('delivery', 'Thrown')}`;
    metrics.push({ label: 'Total / Filler', val: `${Math.round(num('totalMassG', 0))} / ${Math.round(num('fillerMassG', 0))} g` });
    metrics.push({ label: 'TNT Equiv', val: `${num('tntEquiv', 1).toFixed(2)} RE` });
    metrics.push({ label: 'Fuse', val: `${num('fuseSec', 0).toFixed(1)} s` });
    metrics.push({ label: 'Fragments', val: `${Math.round(num('fragCount', 0))}` });
    metrics.push({ label: 'Gurney', val: `${Math.round(num('gurneyConstMs', 0))} m/s` });
  } else if (activeTab === 'environments') {
    sub = `${selLabel('ambientLight', 'Daylight')} Atmospheric Preset`;
    metrics.push({ label: 'Temp', val: `${num('tempC', 15)} °C` });
    metrics.push({ label: 'Pressure', val: `${num('pressureHpa', 1013)} hPa` });
    metrics.push({ label: 'Humidity', val: `${Math.round(num('humidityPct', 50))}%` });
    metrics.push({ label: 'Wind', val: `${num('windSpeedMs', 0)} m/s @ ${Math.round(num('windDirDeg', 0))}°` });
    metrics.push({ label: 'Visibility', val: `${Math.round(num('visibilityM', 5000))} m` });
  } else if (activeTab === 'customSpecies') {
    sub = `${selLabel('isAnimal', 'Creature')} • Silhouette: ${selLabel('silhouetteBase', '')}`;
    metrics.push({ label: 'Ref / Def Height', val: `${Math.round(num('refHeightCm', 0))} / ${Math.round(num('defaultHeightCm', 0))} cm` });
    metrics.push({ label: 'Mass', val: `${num('defaultMassKg', 0)} kg` });
    metrics.push({ label: 'STR / AGI / END', val: `${num('defaultStrength', 5)} / ${num('defaultAgility', 5)} / ${num('defaultEndurance', 5)}` });
    metrics.push({ label: 'Sprint', val: `${num('sprintMs', 0)} m/s` });
  } else if (activeTab === 'customVehicleArchetypes') {
    sub = `${selLabel('category', 'Civilian')} • ${selLabel('driveType', 'FWD').toUpperCase()} • ${str('engLabel', 'Engine')}`;
    metrics.push({ label: 'Curb Mass', val: `${Math.round(num('massKg', 0))} kg` });
    metrics.push({ label: 'Torque', val: str('engTorqueStr', '—') });
    metrics.push({ label: 'Power', val: str('engPowerStr', '—') });
    metrics.push({ label: 'Armor (mm)', val: str('armorMmStr', '—') });
  }

  return { title, badge, sub, metrics };
}

export function renderDataManager(db, activeTab, selectedId, callbacks) {
  const listEl = document.getElementById('modal-entry-list');
  const formEl = document.getElementById('modal-entry-form');

  if (dmFilterTab !== activeTab) {
    dmFilterTab = activeTab;
    dmFilterQuery = '';
  }

  const collection = db[activeTab] || [];
  const targetKey = activeTab === 'characters' ? 'combatants' : activeTab;
  const currentItem = collection.find((item) => item.id === selectedId) || null;
  const keepSilDraftBase = (activeTab === 'customSpecies' || activeTab === 'customVehicleArchetypes')
    && !currentItem
    && formEl?.dataset?.dmTab === activeTab
    && formEl?.dataset?.dmIsNew === '1';
  const prevSilBase = keepSilDraftBase ? (formEl.elements.namedItem('silhouetteBase')?.value || '') : '';
  if (formEl) {
    formEl.dataset.dmTab = activeTab;
    formEl.dataset.dmIsNew = currentItem ? '0' : '1';
  }

  const listActions = document.createElement('div');
  listActions.className = 'modal-list-actions';

  const newBtn = document.createElement('button');
  newBtn.type = 'button';
  newBtn.className = 'btn btn-primary btn-sm';
  newBtn.id = 'btn-dm-new';
  newBtn.textContent = '+ New Entry';
  newBtn.addEventListener('click', () => {
    if (formEl) delete formEl.dataset.dmTab;
    callbacks.onSelectEntry(null);
  });
  listActions.appendChild(newBtn);

  if (activeTab === 'characters') {
    const genBtn = document.createElement('button');
    genBtn.type = 'button';
    genBtn.className = 'btn btn-accent-outline btn-sm';
    genBtn.id = 'btn-dm-generate-char';
    genBtn.textContent = '🎲 Generate';
    genBtn.title = 'Open Realistic Character Generator (bell-curve stats, professions, non-combat skills & gear)';
    genBtn.addEventListener('click', () => callbacks.onGenerateCharacter?.());
    listActions.appendChild(genBtn);
  }

  const deletableCount = activeTab === 'characters'
    ? Math.max(0, collection.length - 1)
    : collection.filter((it) => !isProtectedDataEntry(targetKey, it)).length;
  const delAllBtn = document.createElement('button');
  delAllBtn.type = 'button';
  delAllBtn.className = 'btn btn-danger btn-sm';
  delAllBtn.id = 'btn-dm-delete-all';
  delAllBtn.textContent = 'Delete All ' + (DM_TAB_LABELS[activeTab] || activeTab);
  delAllBtn.disabled = deletableCount === 0;
  delAllBtn.title = deletableCount === 0
    ? 'No deletable entries in this category'
    : `Delete ${deletableCount} item${deletableCount === 1 ? '' : 's'} (protected core defaults stay safe)`;
  delAllBtn.addEventListener('click', () => callbacks.onDeleteAllCategory?.(activeTab));
  listActions.appendChild(delAllBtn);

  const filterBar = document.createElement('div');
  filterBar.className = 'dm-list-filter-bar';

  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.id = 'dm-list-search';
  searchInput.className = 'input-sm dm-list-search';
  searchInput.placeholder = `Filter ${DM_TAB_LABELS[activeTab] || activeTab}...`;
  searchInput.value = dmFilterQuery;
  filterBar.appendChild(searchInput);

  const toggleGroupsBtn = document.createElement('button');
  toggleGroupsBtn.type = 'button';
  toggleGroupsBtn.id = 'btn-dm-toggle-list-groups';
  toggleGroupsBtn.className = 'btn btn-sm dm-toggle-groups-btn';
  filterBar.appendChild(toggleGroupsBtn);

  const groupsWrap = document.createElement('div');
  groupsWrap.id = 'modal-entry-list-groups';
  groupsWrap.className = 'dm-list-groups';

  listEl.replaceChildren(listActions, filterBar, groupsWrap);

  const buildEntryGroups = () => {
    const q = dmFilterQuery.trim().toLowerCase();
    const filtered = q
      ? collection.filter((item) => String(item.name || item.label || '').toLowerCase().includes(q))
      : collection;

    const bucketMap = new Map();
    filtered.forEach((item) => {
      const cat = classifyDataManagerEntry(activeTab, item);
      if (!bucketMap.has(cat.key)) {
        bucketMap.set(cat.key, { key: cat.key, label: cat.label, order: cat.order, items: [] });
      }
      bucketMap.get(cat.key).items.push(item);
    });

    const groups = [...bucketMap.values()].sort((a, b) => a.order - b.order);
    groupsWrap.replaceChildren();

    if (groups.length === 0) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'muted-text dm-list-empty';
      emptyEl.textContent = q ? `No matches for "${dmFilterQuery.trim()}"` : 'No entries in this category.';
      groupsWrap.appendChild(emptyEl);
      syncDmListToggleButton(toggleGroupsBtn, groupsWrap);
      return;
    }

    groups.forEach((grp, idx) => {
      const stateKey = `${activeTab}:${grp.key}`;
      const hasSelected = grp.items.some((it) => it.id === selectedId);
      const det = document.createElement('details');
      det.className = 'dm-list-group';
      det.dataset.group = grp.key;
      if (q.length > 0) {
        det.open = true;
      } else if (dmListGroupOpenState.has(stateKey)) {
        det.open = Boolean(dmListGroupOpenState.get(stateKey)) || hasSelected;
      } else {
        det.open = collection.length <= 5 || hasSelected || (!selectedId && idx === 0);
      }

      const sum = document.createElement('summary');
      sum.className = 'dm-list-group-summary';
      const titleSpan = document.createElement('span');
      titleSpan.textContent = grp.label;
      const countSpan = document.createElement('span');
      countSpan.className = 'dm-cat-count';
      countSpan.textContent = String(grp.items.length);
      sum.append(titleSpan, countSpan);
      det.appendChild(sum);

      const itemsBox = document.createElement('div');
      itemsBox.className = 'dm-list-group-items';
      grp.items.forEach((item) => {
        const isProt = isProtectedDataEntry(targetKey, item) || (activeTab === 'characters' && collection.length <= 1);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'list-item-btn' + (item.id === selectedId ? ' selected' : '') + (isProt ? ' is-protected' : '');
        btn.textContent = (item.name || item.label) + (isProt && targetKey !== 'combatants' ? ' (Core)' : '');
        if (isProt) btn.title = 'Protected core item (cannot be deleted)';
        btn.addEventListener('click', () => callbacks.onSelectEntry(item.id));
        itemsBox.appendChild(btn);
      });
      det.appendChild(itemsBox);

      det.addEventListener('toggle', () => {
        if (dmFilterQuery.trim().length === 0) {
          dmListGroupOpenState.set(stateKey, det.open);
        }
        syncDmListToggleButton(toggleGroupsBtn, groupsWrap);
      });

      groupsWrap.appendChild(det);
    });

    syncDmListToggleButton(toggleGroupsBtn, groupsWrap);
  };

  searchInput.addEventListener('input', () => {
    dmFilterQuery = searchInput.value;
    buildEntryGroups();
  });

  toggleGroupsBtn.addEventListener('click', () => {
    const groups = [...groupsWrap.querySelectorAll('details.dm-list-group')];
    const openAll = groups.some((g) => !g.open);
    groups.forEach((g) => {
      g.open = openAll;
      dmListGroupOpenState.set(`${activeTab}:${g.dataset.group}`, openAll);
    });
    syncDmListToggleButton(toggleGroupsBtn, groupsWrap);
  });

  buildEntryGroups();

  const formTpl = document.getElementById('tpl-form-' + activeTab);
  const actionsTpl = document.getElementById('tpl-form-actions');
  const heroTpl = document.getElementById('tpl-dm-sheet-hero');
  const metricTpl = document.getElementById('tpl-dm-hero-metric');

  const heroFrag = heroTpl ? heroTpl.content.cloneNode(true) : null;
  const heroEl = heroFrag?.querySelector('.dm-sheet-hero') || null;
  const toggleSectionsBtn = heroEl?.querySelector('#btn-dm-toggle-form-sections') || null;

  const sheetGrid = document.createElement('div');
  sheetGrid.className = 'dm-sheet-grid ' + (activeTab === 'characters' ? 'is-character-sheet' : 'is-data-sheet');
  sheetGrid.appendChild(formTpl.content.cloneNode(true));
  sheetGrid.querySelectorAll('.dm-starter-bar, details.dm-form-section[data-section="silhouettes"], details.dm-form-section[data-section="crew_mounts"]').forEach((el) => {
    el.classList.add('dm-span-full');
  });

  if (heroEl) {
    formEl.replaceChildren(heroEl, sheetGrid, actionsTpl.content.cloneNode(true));
  } else {
    formEl.replaceChildren(sheetGrid, actionsTpl.content.cloneNode(true));
  }

  if (heroEl && activeTab === 'characters' && currentItem) {
    const qLinks = heroEl.querySelector('.dm-hero-quick-links');
    if (qLinks) {
      qLinks.classList.remove('hidden');
      qLinks.querySelectorAll('[data-char-modal]').forEach((btn) => {
        btn.addEventListener('click', () => callbacks.onOpenCharSubModal?.(btn.dataset.charModal, currentItem.id));
      });
    }
  }

  const refreshSheetHero = () => {
    if (!heroEl) return;
    const hData = buildSheetHeroData(activeTab, formEl, db, currentItem);
    const tEl = heroEl.querySelector('.dm-hero-title');
    const bEl = heroEl.querySelector('.dm-hero-badge');
    const sEl = heroEl.querySelector('.dm-hero-sub');
    const mWrap = heroEl.querySelector('.dm-hero-metrics');
    if (tEl) tEl.textContent = hData.title;
    if (bEl) bEl.textContent = hData.badge;
    if (sEl) sEl.textContent = hData.sub;
    if (mWrap && metricTpl) {
      mWrap.replaceChildren();
      hData.metrics.forEach((m) => {
        const mf = metricTpl.content.cloneNode(true);
        mf.querySelector('.dm-hm-label').textContent = m.label;
        mf.querySelector('.dm-hm-val').textContent = m.val;
        mWrap.appendChild(mf);
      });
    }
  };

  formEl.querySelectorAll('details.dm-form-section').forEach((sec) => {
    const secKey = sec.dataset.section || '';
    const stateKey = `${activeTab}:${secKey}`;
    if (dmFormSectionOpenState.has(stateKey)) {
      sec.open = Boolean(dmFormSectionOpenState.get(stateKey));
    }
    sec.addEventListener('toggle', () => {
      dmFormSectionOpenState.set(stateKey, sec.open);
      syncDmSectionToggleButton(toggleSectionsBtn, formEl);
    });
  });

  toggleSectionsBtn?.addEventListener('click', () => {
    const sections = [...formEl.querySelectorAll('details.dm-form-section')].filter((s) => !s.classList.contains('hidden'));
    const openAll = sections.some((s) => !s.open);
    sections.forEach((s) => {
      s.open = openAll;
      dmFormSectionOpenState.set(`${activeTab}:${s.dataset.section || ''}`, openAll);
    });
    syncDmSectionToggleButton(toggleSectionsBtn, formEl);
  });

  if (activeTab === 'characters') {
    const spSel = formEl.querySelector('[name="species"]');
    const stanceSel = formEl.querySelector('[name="stance"]');
    const outfitSel = formEl.querySelector('[name="outfitStyle"]');
    const appearSel = formEl.querySelector('[name="appearanceTrait"]');
    const wpnSel = formEl.querySelector('[name="weaponId"]');
    const ammoSel = formEl.querySelector('[name="ammoId"]');
    const meleeSel = formEl.querySelector('[name="meleeWeaponId"]');
    const shieldSel = formEl.querySelector('[name="shieldId"]');
    const armorSel = formEl.querySelector('[name="bodyArmor"]');
    const helmSel = formEl.querySelector('[name="helmet"]');
    const opticSel = formEl.querySelector('[name="visionOptic"]');
    const ppeSel = formEl.querySelector('[name="ppeGear"]');
    const wpOpticSel = formEl.querySelector('[name="weaponOptic"]');
    const stockSel = formEl.querySelector('[name="stockMod"]');
    const gripSel = formEl.querySelector('[name="gripMod"]');
    const ubSel = formEl.querySelector('[name="underbarrel"]');
    const glAmmoSel = formEl.querySelector('[name="glAmmoId"]');
    const mountSel = formEl.querySelector('[name="mountId"]');
    const shieldPresetSel = formEl.querySelector('[name="energyShieldPreset"]');
    if (spSel) Object.entries(getAllSpeciesCatalog()).forEach(([k, s]) => spSel.add(new Option(s.label, k)));
    if (stanceSel) Object.entries(HUMAN_STANCE_PRESETS).forEach(([k, st]) => stanceSel.add(new Option(st.label, k)));
    if (outfitSel) Object.values(OUTFIT_STYLE_PRESETS).forEach((o) => outfitSel.add(new Option(o.label, o.key)));
    if (appearSel) Object.values(APPEARANCE_TRAIT_PRESETS).forEach((a) => appearSel.add(new Option(a.label, a.key)));
    if (wpnSel) {
      wpnSel.add(new Option('None (No Firearm)', ''));
      db.weapons.forEach((w) => wpnSel.add(new Option(w.name, w.id)));
    }
    if (ammoSel) {
      ammoSel.add(new Option('None (No Ammunition)', ''));
      db.ammo.forEach((a) => ammoSel.add(new Option(a.name, a.id)));
    }
    if (meleeSel) (db.meleeWeapons || []).forEach((mw) => meleeSel.add(new Option(mw.name, mw.id)));
    if (shieldSel) (db.shields || []).forEach((sh) => shieldSel.add(new Option(sh.name, sh.id)));
    if (armorSel) Object.entries(BODY_ARMOR_PRESETS).forEach(([k, a]) => armorSel.add(new Option(a.label, k)));
    if (helmSel) Object.entries(HELMET_PRESETS).forEach(([k, h]) => helmSel.add(new Option(h.label, k)));
    populateVisionOpticSelect(opticSel);
    if (ppeSel) Object.values(PPE_PROTECTION_PRESETS).forEach((p) => ppeSel.add(new Option(p.label, p.key)));
    if (wpOpticSel) Object.values(WEAPON_OPTIC_PRESETS).forEach((o) => wpOpticSel.add(new Option(o.label, o.key)));
    if (stockSel) Object.values(STOCK_PRESETS).forEach((s) => stockSel.add(new Option(s.label, s.key)));
    if (gripSel) Object.values(GRIP_PRESETS).forEach((g) => gripSel.add(new Option(g.label, g.key)));
    if (ubSel) Object.values(UNDERBARREL_PRESETS).forEach((u) => ubSel.add(new Option(u.label, u.key)));
    if (glAmmoSel) {
      glAmmoSel.add(new Option('Auto / Caliber Default', ''));
      (db.explosives || []).filter((e) => e.delivery === 'launcher').forEach((e) => {
        glAmmoSel.add(new Option(e.name, e.id));
      });
    }
    if (mountSel) {
      mountSel.add(new Option('Unmounted (On Foot)', ''));
      (db.combatants || []).filter((c) => c.id !== currentItem?.id && getSpeciesSpec(c).isAnimal).forEach((m) => {
        mountSel.add(new Option(m.name + ' (' + getSpeciesSpec(m).shortLabel + ')', m.id));
      });
    }
    if (shieldPresetSel) {
      Object.values(ENERGY_SHIELD_PRESETS).forEach((pr) => shieldPresetSel.add(new Option(pr.label, pr.key)));
    }
    const chkTpl = document.getElementById('tpl-dm-check-opt');
    const populateChkGrid = (gridId, items, fieldName, selectedSet) => {
      const gridEl = formEl.querySelector('#' + gridId);
      if (!gridEl || !chkTpl) return;
      gridEl.replaceChildren();
      items.forEach((it) => {
        const frag = chkTpl.content.cloneNode(true);
        const lbl = frag.querySelector('.dm-martial-opt');
        const chk = frag.querySelector('input[type="checkbox"]');
        const span = frag.querySelector('.dm-martial-lbl');
        if (chk) {
          chk.name = fieldName;
          chk.value = it.key;
          chk.checked = selectedSet.has(it.key);
        }
        if (span) span.textContent = it.label;
        if (lbl && it.hint) lbl.title = it.hint;
        gridEl.appendChild(frag);
      });
    };
    const charTraits = resolveCombatantPhysiologyTraits(currentItem || {});
    populateChkGrid('dm-char-weakness-grid', TRAIT_WEAKNESS_CATALOG, 'traitWeaknesses', new Set(charTraits.weaknesses || []));
    populateChkGrid('dm-char-cyberware-grid', CYBERWARE_CATALOG, 'cyberware', new Set(normalizeCyberwareList(currentItem?.cyberware)));
    const maGrid = formEl.querySelector('#dm-martial-grid');
    const maTpl = document.getElementById('tpl-dm-martial-opt');
    if (maGrid && maTpl) {
      maGrid.replaceChildren();
      const activeStyles = new Set(normalizeMartialArtsList(currentItem?.martialArts));
      Object.values(MARTIAL_ARTS_CATALOG).forEach((spec) => {
        const frag = maTpl.content.cloneNode(true);
        const optLbl = frag.querySelector('.dm-martial-opt');
        const chk = frag.querySelector('input[type="checkbox"]');
        const span = frag.querySelector('.dm-martial-lbl');
        if (chk) {
          chk.value = spec.key;
          chk.checked = activeStyles.has(spec.key);
        }
        if (span) span.textContent = spec.label;
        if (optLbl) optLbl.title = `${spec.era}: ${spec.summary}`;
        maGrid.appendChild(frag);
      });
    }
    const ncGrid = formEl.querySelector('#dm-nc-skills-grid');
    const ncTpl = document.getElementById('tpl-dm-nc-skill');
    if (ncGrid && ncTpl) {
      ncGrid.replaceChildren();
      const curNc = normalizeNonCombatSkills(currentItem?.nonCombatSkills);
      NON_COMBAT_SKILL_KEYS.forEach((k) => {
        const spec = NON_COMBAT_SKILL_CATALOG[k];
        const frag = ncTpl.content.cloneNode(true);
        const lblWrap = frag.querySelector('label');
        const span = frag.querySelector('.dm-nc-lbl');
        const inp = frag.querySelector('.dm-nc-input');
        if (lblWrap) lblWrap.title = `${spec.label}: ${spec.hint}`;
        if (span) span.textContent = spec.shortLabel;
        if (inp) {
          inp.dataset.ncKey = k;
          inp.value = curNc[k] !== null && curNc[k] !== undefined ? String(curNc[k]) : '';
        }
        ncGrid.appendChild(frag);
      });
    }
  }

  const firstWeapon = db.weapons.at(0) || null;
  const defaults = {
    characters: { name: '', profession: '', species: 'human', stance: 'auto', outfitStyle: 'work_field', appearanceTrait: 'unremarkable', weaponId: firstWeapon?.id ?? '', ammoId: db.ammo.at(0)?.id ?? '', ammoInMag: firstWeapon ? (Number.isFinite(firstWeapon.magCapacity) ? firstWeapon.magCapacity : 30) : '', meleeWeaponId: db.meleeWeapons?.find((m) => m.id !== 'mwpn_unarmed' && m.era !== 'natural')?.id || 'mwpn_unarmed', shieldId: 'shd_none', posture: 'Standing', heightCm: 175, massKg: 78, luckMax: 0, isMook: false, mountId: '', zeroRangeM: 50, skill: 5, marksmanship: 5, archerySkill: 5, meleeSkill: 5, throwSkill: 5, magicSkill: 5, strength: 5, agility: 5, endurance: 5, muzzleDevice: 'none', weaponOptic: 'standard', stockMod: 'standard', gripMod: 'standard', underbarrel: 'none', glAmmoId: '', glRoundsLeft: 1, choke: 'none', bodyArmor: 'none', helmet: 'none', visionOptic: 'none', ppeGear: 'none', traitBloodless: false, traitPainless: false, traitNonBreathing: false, traitStunImmune: false, traitRegenPerHour: 0, energyShieldPreset: 'none' },
    weapons: { name: '', weaponCategory: 'firearm', energyWeaponType: 'none', isBlackPowder: false, hands: '', launcherCaliber: '40x46', bowProfile: 'recurve', drawWeightLbs: 70, drawLengthIn: 29, braceHeightIn: 6.5, bowEfficiency: 0.78, virtualMassGrains: 220, sightHeightMm: 48, barrelLengthMm: 508, barrelTwistInches: 11.25, twistDirection: 'right', accuracyMoa: 2.0, massKg: 3.8, cyclicRpm: 600, magCapacity: 30 },
    ammo: { name: '', materialTag: 'none', energyWeaponType: 'none', beamPowerKw: '', empYieldKj: '', massGrains: 175, diameterMm: 7.82, lengthMm: 31.5, pelletCount: 1, boreDiameterMm: 0, wadMassGrains: 0, patternModifier: 1.0, ballisticCoefficient: 0.505, dragModel: 'G1', bulletType: 'FMJ', tipAreaMm2: 14.0, bladeWidthMm: 26.0, caseCapacityGrH2O: 54.0, propellantMassGrains: 44.0, propellantClass: 'medium_rifle' },
    meleeWeapons: { name: '', era: 'modern', grip: '1h', materialTag: 'none', massKg: 0.5, lengthM: 0.45, balancePct: 0.5, reachMinM: 0.25, reachMaxM: 1.25, parryRating: 0.65, swingDamageType: 'cut', swingContactLenCm: 8.5, thrustDamageType: 'pierce', thrustTipAreaMm2: 5.5 },
    shields: { name: '', era: 'modern', widthCm: 48, heightCm: 76, massKg: 3.2, parryBonus: 0.28, passiveCoverFrac: 0.40, cutDefeatJ: 600, pierceDefeatJ: 400, bluntDamping: 0.65 },
    armors: { name: '', slot: 'body', era: 'modern', coversMode: 'thorax_abd', massKg: 4.5, thicknessMm: 8.0, rho: 1440, ryieldMpa: 1350, apFactor: 0.45, spitzerCut: 0.25, bfdScale: 0.90, cutDefeatJ: 120, pierceDefeatJ: 40, pierceTipFactor: 0.45, bluntDamping: 0.25, flashAtten: 0.80, sustainedFactor: 0.36, meltRisk: 'false' },
    explosives: { name: '', category: 'frag', delivery: 'thrown', launcherCaliber: '40x46', muzzleVelMs: 76, projMassG: 185, armingDistM: 14, detonateOnImpact: 'false', bounceAirburstHeightM: 0, shapedChargePenMm: 0, totalMassG: 400, fillerMassG: 180, tntEquiv: 1.35, caseMassG: 205, fragCount: 1150, fragMeanGrains: 2.2, gurneyConstMs: 2770, fuseSec: 4.5, diameterMm: 64, restitution: 0.35, smokeRadiusM: 6.0, smokeDurationSec: 90, smokeDensity: 0.95 },
    environments: { name: '', tempC: 15, pressureHpa: 1013, humidityPct: 50, windSpeedMs: 0, windDirDeg: 0, latitudeDeg: 45, visibilityM: 5000, ambientLight: 'daylight' },
    customSpecies: flattenSpeciesFormSource(SPECIES_CATALOG.canine),
    customVehicleArchetypes: flattenVehicleArchFormSource(VEHICLE_ARCHETYPES.civ_sedan)
  }[activeTab];

  let source = currentItem || defaults;
  if (activeTab === 'characters' && currentItem) {
    const tr = resolveCombatantPhysiologyTraits(currentItem);
    source = Object.assign({}, currentItem, {
      mountId: currentItem.mountId || '',
      traitBloodless: tr.bloodless,
      traitPainless: tr.painless,
      traitNonBreathing: tr.nonBreathing,
      traitStunImmune: tr.stunImmune,
      traitRegenPerHour: tr.regenPerHour || 0,
      energyShieldPreset: currentItem.energyShield?.enabled ? (currentItem.energyShield.presetKey || 'combat_rig') : 'none'
    });
  } else if (activeTab === 'customSpecies') {
    const spTraits = normalizePhysiologyTraits((currentItem || SPECIES_CATALOG.canine)?.traits);
    const spWeakGrid = formEl.querySelector('#dm-sp-weakness-grid');
    const chkTplSp = document.getElementById('tpl-dm-check-opt');
    if (spWeakGrid && chkTplSp) {
      spWeakGrid.replaceChildren();
      const wSet = new Set(spTraits.weaknesses || []);
      TRAIT_WEAKNESS_CATALOG.forEach((it) => {
        const frag = chkTplSp.content.cloneNode(true);
        const chk = frag.querySelector('input[type="checkbox"]');
        const span = frag.querySelector('.dm-martial-lbl');
        if (chk) {
          chk.name = 'traitWeaknesses';
          chk.value = it.key;
          chk.checked = wSet.has(it.key);
        }
        if (span) span.textContent = it.label;
        spWeakGrid.appendChild(frag);
      });
    }
    const cloneSrcSel = formEl.querySelector('#dm-sp-clone-src');
    const silBaseSel = formEl.elements.namedItem('silhouetteBase');
    const natMeleeSel = formEl.elements.namedItem('defaultMeleeWeaponId');
    Object.values(SPECIES_CATALOG).forEach((sp) => {
      cloneSrcSel?.add(new Option(sp.label, sp.key));
      silBaseSel?.add(new Option(sp.label, sp.key));
    });
    (db.meleeWeapons || []).forEach((mw) => natMeleeSel?.add(new Option(mw.name, mw.id)));
    if (currentItem) source = flattenSpeciesFormSource(currentItem);
  } else if (activeTab === 'customVehicleArchetypes') {
    const cloneSrcSel = formEl.querySelector('#dm-va-clone-src');
    const silBaseSel = formEl.elements.namedItem('silhouetteBase');
    Object.values(VEHICLE_ARCHETYPES).forEach((a) => {
      cloneSrcSel?.add(new Option(a.label, a.key));
    });
    Object.entries(VEHICLE_SILHOUETTE_TYPES).forEach(([k, lbl]) => {
      silBaseSel?.add(new Option(lbl, k));
    });
    if (currentItem) source = flattenVehicleArchFormSource(currentItem);
  } else if (activeTab === 'explosives' && currentItem) {
    source = Object.assign({}, currentItem, {
      detonateOnImpact: String(Boolean(currentItem.detonateOnImpact))
    });
  } else if (activeTab === 'meleeWeapons' && currentItem) {
    source = Object.assign({}, currentItem, {
      swingDamageType: currentItem.swing ? currentItem.swing.damageType : 'none',
      swingContactLenCm: currentItem.swing ? currentItem.swing.contactLenCm : 8.0,
      thrustDamageType: currentItem.thrust ? currentItem.thrust.damageType : 'none',
      thrustTipAreaMm2: currentItem.thrust ? currentItem.thrust.tipAreaMm2 : 5.5
    });
  } else if (activeTab === 'armors' && currentItem) {
    source = Object.assign({}, currentItem, {
      name: currentItem.name || currentItem.label || '',
      coversMode: coversArrayToMode(currentItem.covers, currentItem.slot),
      meltRisk: String(Boolean(currentItem.meltRisk))
    });
  }
  applyDataManagerFormValues(formEl, activeTab, source);
  if (prevSilBase && formEl.elements.namedItem('silhouetteBase')) {
    formEl.elements.namedItem('silhouetteBase').value = prevSilBase;
  }

  // Sync checkboxes for customSpecies & customVehicleArchetypes
  if (activeTab === 'customSpecies') {
    const spSrc = currentItem || SPECIES_CATALOG.canine;
    const allowedSet = new Set(spSrc.postures || ['Standing', 'Prone']);
    formEl.querySelectorAll('input[name="spPostures"]').forEach((chk) => {
      chk.checked = allowedSet.has(chk.value);
    });
    formEl.elements.namedItem('isAnimal')?.addEventListener('change', () => {
      syncConditionalFormVisibility(formEl, 'customSpecies');
    });
    let silUiHandle = null;
    formEl.querySelector('#btn-dm-sp-clone-apply')?.addEventListener('click', () => {
      const k = formEl.querySelector('#dm-sp-clone-src')?.value || 'canine';
      const tmpl = SPECIES_CATALOG[k] || SPECIES_CATALOG.canine;
      const flat = flattenSpeciesFormSource(tmpl);
      if (currentItem) flat.name = formEl.elements.namedItem('name')?.value || flat.name;
      applyDataManagerFormValues(formEl, 'customSpecies', flat);
      const tSet = new Set(tmpl.postures || ['Standing', 'Prone']);
      formEl.querySelectorAll('input[name="spPostures"]').forEach((chk) => {
        chk.checked = tSet.has(chk.value);
      });
      silUiHandle?.refresh?.();
    });
    formEl.elements.namedItem('silhouetteBase')?.addEventListener('change', () => {
      silUiHandle?.refresh?.();
    });
    silUiHandle = mountSilhouetteManagerUi({
      container: formEl.querySelector('#dm-sil-manager'),
      mode: 'target',
      item: currentItem,
      fallbackPack: source.silhouetteBase || 'canine',
      getFallbackPack: () => formEl.elements.namedItem('silhouetteBase')?.value || source.silhouetteBase || 'canine',
      customSilhouettes: db.customSilhouettes || {},
      callbacks
    });
  } else if (activeTab === 'customVehicleArchetypes') {
    const archSrc = currentItem || VEHICLE_ARCHETYPES.civ_sedan;
    const setChk = (n, v) => {
      const el = formEl.elements.namedItem(n);
      if (el) el.checked = Boolean(v);
    };
    setChk('hasAbs', archSrc.hasAbs);
    setChk('hasEsc', archSrc.hasEsc);
    setChk('runFlatTires', archSrc.runFlatTires);
    let silUiHandle = null;
    formEl.querySelector('#btn-dm-va-clone-apply')?.addEventListener('click', () => {
      const k = formEl.querySelector('#dm-va-clone-src')?.value || 'civ_sedan';
      const tmpl = getVehicleArchetype(k);
      const flat = flattenVehicleArchFormSource(tmpl);
      if (currentItem) {
        flat.name = formEl.elements.namedItem('name')?.value || flat.name;
        flat.svgClass = formEl.elements.namedItem('svgClass')?.value || flat.svgClass;
      } else {
        flat.svgClass = '';
      }
      applyDataManagerFormValues(formEl, 'customVehicleArchetypes', flat);
      setChk('hasAbs', tmpl.hasAbs);
      setChk('hasEsc', tmpl.hasEsc);
      setChk('runFlatTires', tmpl.runFlatTires);
      silUiHandle?.refresh?.();
    });
    formEl.elements.namedItem('silhouetteBase')?.addEventListener('change', () => {
      silUiHandle?.refresh?.();
    });
    silUiHandle = mountSilhouetteManagerUi({
      container: formEl.querySelector('#dm-sil-manager'),
      mode: 'vehicle',
      item: currentItem,
      fallbackPack: source.silhouetteBase || 'sedan',
      getFallbackPack: () => formEl.elements.namedItem('silhouetteBase')?.value || source.silhouetteBase || 'sedan',
      customSilhouettes: db.customSilhouettes || {},
      callbacks
    });
  }

  if (activeTab === 'armors') {
    const slotSel = formEl.elements.namedItem('slot');
    const covSel = formEl.elements.namedItem('coversMode');
    slotSel?.addEventListener('change', () => {
      if (!covSel) return;
      if (slotSel.value === 'helmet') covSel.value = 'head';
      else if (covSel.value === 'head') covSel.value = 'thorax_abd';
    });
  }

  if (activeTab === 'characters') {
    const updateDmPhysPreview = () => {
      const prevEl = formEl.querySelector('#dm-char-phys-preview');
      if (!prevEl) return;
      const gNum = (name, fb) => {
        const v = parseFloat(formEl.elements.namedItem(name)?.value);
        return Number.isFinite(v) ? v : fb;
      };
      const spKey = formEl.elements.namedItem('species')?.value || 'human';
      const prof = computePhysicalProfile({
        id: 'dm_preview',
        name: 'Preview',
        species: spKey,
        massKg: gNum('massKg', 78),
        heightCm: gNum('heightCm', 175),
        strength: gNum('strength', 5),
        agility: gNum('agility', 5),
        endurance: gNum('endurance', 5)
      }, 0);
      if (!prof) return;
      const b = prof.baseline;
      const jumpTxt = `Jump ${b.broadJumpM.toFixed(2)}m`;
      const liftTxt = prof.isAnimal ? `Drag ${b.dragCapacityKg} kg` : `2H Lift ${b.twoHandLiftKg} kg • Carry ${b.carryCapacityKg} kg • Combat Load <= ${b.encThresholds.mediumMaxKg} kg`;
      prevEl.textContent = `Baseline: Sprint ${b.speeds.sprintMs.toFixed(2)} m/s (${b.sprintDurationSec.toFixed(1)}s / ${b.sprintDistanceM.toFixed(0)}m) • ${jumpTxt} • Breath ${b.breathHoldSec}s • ${liftTxt}`;
    };

    formEl.elements.namedItem('species')?.addEventListener('change', () => {
      const spKey = formEl.elements.namedItem('species')?.value || 'human';
      const spSpec = getSpeciesSpec(spKey);
      if (!currentItem) {
        const setF = (name, v) => {
          const f = formEl.elements.namedItem(name);
          if (f && v !== undefined) f.value = v;
        };
        setF('heightCm', spSpec.defaultHeightCm);
        setF('massKg', spSpec.defaultMassKg);
        setF('strength', spSpec.defaultStrength);
        setF('agility', spSpec.defaultAgility ?? 5);
        setF('endurance', spSpec.defaultEndurance ?? 5);
        setF('meleeSkill', spSpec.defaultMeleeSkill);
        setF('throwSkill', spSpec.defaultThrowSkill ?? 5);
        setF('archerySkill', spSpec.defaultArcherySkill ?? 5);
        setF('marksmanship', spSpec.defaultMarksmanship ?? 5);
        setF('skill', spSpec.defaultSkill);
        setF('meleeWeaponId', spSpec.defaultMeleeWeaponId);
        if (spSpec.isAnimal) {
          setF('shieldId', 'shd_none');
          setF('helmet', 'none');
          setF('visionOptic', 'none');
          setF('ppeGear', 'none');
        }
      }
      syncConditionalFormVisibility(formEl, 'characters');
      syncDmSectionToggleButton(toggleSectionsBtn, formEl);
      updateDmPhysPreview();
    });
    ['strength', 'agility', 'endurance', 'massKg', 'heightCm'].forEach((fname) => {
      formEl.elements.namedItem(fname)?.addEventListener('input', updateDmPhysPreview);
    });
    formEl.elements.namedItem('underbarrel')?.addEventListener('change', () => {
      syncConditionalFormVisibility(formEl, 'characters');
      syncDmSectionToggleButton(toggleSectionsBtn, formEl);
    });
    updateDmPhysPreview();
    const condPrev = formEl.querySelector('#dm-char-cond-preview');
    const condBtn = formEl.querySelector('#btn-dm-edit-conditions');
    if (condPrev && condBtn) {
      const badges = currentItem?.medical?.conditions || [];
      if (!currentItem) {
        condPrev.textContent = 'Save character first to manage preexisting conditions.';
        condBtn.disabled = true;
      } else {
        condPrev.textContent = badges.length > 0
          ? `Active Conditions (${badges.length}): ${badges.map((c) => c.type.replace('_', ' ')).join(', ')}`
          : 'Preexisting Conditions: None';
        condBtn.disabled = false;
        condBtn.addEventListener('click', () => callbacks.onEditConditions?.(currentItem.id));
      }
    }
  }

  if (activeTab === 'weapons') {
    formEl.elements.namedItem('weaponCategory')?.addEventListener('change', () => {
      const cat = formEl.elements.namedItem('weaponCategory')?.value || 'firearm';
      if (!currentItem) {
        const setW = (n, v) => {
          const el = formEl.elements.namedItem(n);
          if (el) el.value = v;
        };
        if (cat === 'bow' || cat === 'crossbow') {
          setW('bowProfile', cat === 'crossbow' ? 'crossbow' : 'recurve');
          setW('drawWeightLbs', cat === 'crossbow' ? 185 : 70);
          setW('drawLengthIn', cat === 'crossbow' ? 15 : 29);
          setW('braceHeightIn', cat === 'crossbow' ? 4.5 : 6.5);
          setW('bowEfficiency', cat === 'crossbow' ? 0.76 : 0.79);
          setW('virtualMassGrains', cat === 'crossbow' ? 380 : 220);
          setW('magCapacity', 1);
          setW('cyclicRpm', cat === 'crossbow' ? 10 : 20);
          setW('accuracyMoa', cat === 'crossbow' ? 4.0 : 7.0);
        } else if (cat === 'launcher') {
          setW('launcherCaliber', '40x46');
          setW('barrelLengthMm', 356);
          setW('barrelTwistInches', 48);
          setW('massKg', 2.93);
          setW('magCapacity', 1);
          setW('cyclicRpm', 25);
          setW('accuracyMoa', 9.0);
        } else {
          setW('magCapacity', 30);
          setW('cyclicRpm', 600);
          setW('accuracyMoa', 2.0);
        }
      }
      syncConditionalFormVisibility(formEl, 'weapons');
      syncDmSectionToggleButton(toggleSectionsBtn, formEl);
    });
  }

  if (activeTab === 'ammo') {
    const onAmmoChange = () => {
      syncConditionalFormVisibility(formEl, 'ammo');
      syncDmSectionToggleButton(toggleSectionsBtn, formEl);
    };
    formEl.elements.namedItem('dragModel')?.addEventListener('change', () => {
      if (formEl.elements.namedItem('dragModel')?.value === 'ARROW') {
        const btEl = formEl.elements.namedItem('bulletType');
        if (btEl && !['Broadhead', 'Bodkin', 'FieldPoint'].includes(btEl.value)) {
          btEl.value = 'Broadhead';
        }
      }
      onAmmoChange();
    });
    formEl.elements.namedItem('bulletType')?.addEventListener('change', onAmmoChange);
  }

  if (activeTab === 'explosives') {
    const onExpFormChange = () => {
      syncConditionalFormVisibility(formEl, 'explosives');
      syncDmSectionToggleButton(toggleSectionsBtn, formEl);
    };
    formEl.elements.namedItem('category')?.addEventListener('change', onExpFormChange);
    formEl.elements.namedItem('delivery')?.addEventListener('change', onExpFormChange);
  }

  syncDmSectionToggleButton(toggleSectionsBtn, formEl);

  const syncJumpButtons = () => {
    formEl.querySelectorAll('.dm-jump-btn[data-jump-tab][data-jump-field]').forEach((btn) => {
      const targetTab = btn.dataset.jumpTab;
      const fieldName = btn.dataset.jumpField;
      const selEl = formEl.elements.namedItem(fieldName);
      const val = selEl ? String(selEl.value || '') : '';
      const exists = Boolean(val) && resolveTargetCollection(db, targetTab).some((it) => it.id === val);
      btn.disabled = !exists;
      btn.title = exists
        ? `Open "${selEl.options?.[selEl.selectedIndex]?.text || val}" in ${DM_TAB_LABELS[targetTab] || targetTab}`
        : `No editable ${DM_TAB_LABELS[targetTab] || targetTab} entry selected`;
    });
  };
  formEl.querySelectorAll('.dm-jump-btn[data-jump-tab][data-jump-field]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetTab = btn.dataset.jumpTab;
      const fieldName = btn.dataset.jumpField;
      const selEl = formEl.elements.namedItem(fieldName);
      const val = selEl ? String(selEl.value || '') : '';
      if (!val) return;
      if (resolveTargetCollection(db, targetTab).some((it) => it.id === val)) {
        callbacks.onJumpToEntry?.(targetTab, val);
      }
    });
  });
  formEl.oninput = refreshSheetHero;
  formEl.onchange = () => {
    syncJumpButtons();
    refreshSheetHero();
  };
  syncJumpButtons();
  refreshSheetHero();

  formEl.onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(formEl);
    const data = Object.fromEntries(fd.entries());
    if (activeTab === 'characters') {
      data.martialArts = fd.getAll('martialArts');
      data.traitWeaknesses = fd.getAll('traitWeaknesses');
      data.cyberware = fd.getAll('cyberware');
      const ncMap = {};
      formEl.querySelectorAll('#dm-nc-skills-grid input[data-nc-key]').forEach((inp) => {
        const k = inp.dataset.ncKey;
        const raw = String(inp.value ?? '').trim();
        ncMap[k] = raw === '' ? null : parseFloat(raw);
      });
      data.nonCombatSkills = ncMap;
      data.isMook = Boolean(formEl.elements.namedItem('isMook')?.checked);
      data.traitBloodless = Boolean(formEl.elements.namedItem('traitBloodless')?.checked);
      data.traitPainless = Boolean(formEl.elements.namedItem('traitPainless')?.checked);
      data.traitNonBreathing = Boolean(formEl.elements.namedItem('traitNonBreathing')?.checked);
      data.traitStunImmune = Boolean(formEl.elements.namedItem('traitStunImmune')?.checked);
    }
    if (activeTab === 'weapons') {
      data.isBlackPowder = Boolean(formEl.elements.namedItem('isBlackPowder')?.checked);
    }
    if (activeTab === 'customSpecies') {
      data.spPostures = fd.getAll('spPostures');
      data.traitWeaknesses = fd.getAll('traitWeaknesses');
      data.traitBloodless = Boolean(formEl.elements.namedItem('traitBloodless')?.checked);
      data.traitPainless = Boolean(formEl.elements.namedItem('traitPainless')?.checked);
      data.traitNonBreathing = Boolean(formEl.elements.namedItem('traitNonBreathing')?.checked);
      data.traitStunImmune = Boolean(formEl.elements.namedItem('traitStunImmune')?.checked);
    }
    if (activeTab === 'customVehicleArchetypes') {
      data.hasAbs = Boolean(formEl.elements.namedItem('hasAbs')?.checked);
      data.hasEsc = Boolean(formEl.elements.namedItem('hasEsc')?.checked);
      data.runFlatTires = Boolean(formEl.elements.namedItem('runFlatTires')?.checked);
    }
    callbacks.onSaveEntry(activeTab, currentItem ? currentItem.id : null, data);
  };

  const copyBtn = formEl.querySelector('#btn-dm-copy');
  const delBtn = formEl.querySelector('#btn-dm-delete');
  if (!currentItem) {
    copyBtn?.remove();
    delBtn.remove();
  } else {
    copyBtn?.addEventListener('click', () => {
      const fd = new FormData(formEl);
      const data = Object.fromEntries(fd.entries());
      if (activeTab === 'characters') {
        data.martialArts = fd.getAll('martialArts');
        data.traitWeaknesses = fd.getAll('traitWeaknesses');
        data.cyberware = fd.getAll('cyberware');
        data.isMook = Boolean(formEl.elements.namedItem('isMook')?.checked);
        data.traitBloodless = Boolean(formEl.elements.namedItem('traitBloodless')?.checked);
        data.traitPainless = Boolean(formEl.elements.namedItem('traitPainless')?.checked);
        data.traitNonBreathing = Boolean(formEl.elements.namedItem('traitNonBreathing')?.checked);
        data.traitStunImmune = Boolean(formEl.elements.namedItem('traitStunImmune')?.checked);
      }
      if (activeTab === 'weapons') {
        data.isBlackPowder = Boolean(formEl.elements.namedItem('isBlackPowder')?.checked);
      }
      if (activeTab === 'customSpecies') {
        data.spPostures = fd.getAll('spPostures');
        data.traitWeaknesses = fd.getAll('traitWeaknesses');
        data.traitBloodless = Boolean(formEl.elements.namedItem('traitBloodless')?.checked);
        data.traitPainless = Boolean(formEl.elements.namedItem('traitPainless')?.checked);
        data.traitNonBreathing = Boolean(formEl.elements.namedItem('traitNonBreathing')?.checked);
        data.traitStunImmune = Boolean(formEl.elements.namedItem('traitStunImmune')?.checked);
      }
      if (activeTab === 'customVehicleArchetypes') {
        data.hasAbs = Boolean(formEl.elements.namedItem('hasAbs')?.checked);
        data.hasEsc = Boolean(formEl.elements.namedItem('hasEsc')?.checked);
        data.runFlatTires = Boolean(formEl.elements.namedItem('runFlatTires')?.checked);
      }
      callbacks.onCopyEntry?.(activeTab, currentItem.id, data);
    });
    const isProtected = isProtectedDataEntry(targetKey, currentItem) || (activeTab === 'characters' && collection.length <= 1);
    if (isProtected) {
      delBtn.disabled = true;
      delBtn.title = activeTab === 'characters'
        ? 'At least one combatant must remain'
        : 'Protected core item (required so Nothing / Animal attacks never break)';
    } else {
      delBtn.addEventListener('click', () => callbacks.onDeleteEntry(activeTab, currentItem.id));
    }
  }
}

const DM_AI_PLACEHOLDERS = {
  weapons: 'Describe a firearm (e.g. "M1918A2 BAR .30-06", "1874 Sharps Buffalo Rifle")...',
  ammo: 'Describe 1 or more cartridges (e.g. ".30-06 M2 Ball and M2 AP", "12ga 00 Buckshot")...',
  meleeWeapons: 'Describe a melee weapon (e.g. "WW2 Soviet NR-40 Combat Knife", "Viking Broadaxe")...',
  shields: 'Describe a shield (e.g. "Roman Scutum", "NIJ III Ballistic Breacher Shield")...',
  armors: 'Describe body armor or helmet (e.g. "Soviet 6B2 Titanium Vest", "Steel Kettle Helm")...',
  explosives: 'Describe a grenade or explosive (e.g. "WW2 Japanese Type 97 Grenade", "Claymore")...',
  environments: 'Describe weather/visibility (e.g. "Stalingrad Winter Blizzard -18C", "Desert Sandstorm")...',
  characters: 'Describe a combatant (e.g. "Veteran WW2 US Paratrooper with M1 Garand", "Grizzly Bear")...'
};

export function applyDataManagerFormValues(formEl, activeTab, source) {
  if (!formEl || !source) return;
  Object.entries(source).forEach(([key, val]) => {
    const field = formEl.elements.namedItem(key);
    if (field && val !== undefined) {
      if (field.type === 'checkbox') field.checked = Boolean(val);
      else field.value = val === null ? '' : val;
    }
  });
  syncConditionalFormVisibility(formEl, activeTab);
  if (activeTab === 'characters') {
    formEl.elements.namedItem('strength')?.dispatchEvent(new Event('input'));
  }
  formEl.dispatchEvent(new Event('change'));
}

export function renderDataManagerAiState({
  activeTab = 'weapons',
  apiConfig = { apiKey: '', model: 'gemini-2.5-flash' },
  busy = false,
  statusMsg = '',
  statusKind = '',
  stagedAmmo = [],
  onToggleAmmoChecked = null
} = {}) {
  const keyBadge = document.getElementById('dm-ai-key-status');
  const queryEl = document.getElementById('dm-ai-query');
  const fillBtn = document.getElementById('btn-dm-ai-fill');
  const ammoOpts = document.getElementById('dm-ai-ammo-opts');
  const statusEl = document.getElementById('dm-ai-status');
  const previewBox = document.getElementById('dm-ai-ammo-preview');
  const ammoListEl = document.getElementById('dm-ai-ammo-list');
  const ammoSumEl = document.getElementById('dm-ai-ammo-summary');
  const addNowBtn = document.getElementById('btn-dm-ai-add-ammo-now');
  const tpl = document.getElementById('tpl-dm-ai-ammo-item');

  const aiBox = document.getElementById('dm-ai-box');
  if (aiBox) {
    aiBox.classList.toggle('hidden', activeTab === 'customSpecies' || activeTab === 'customVehicleArchetypes');
  }
  if (keyBadge) {
    const hasKey = Boolean(apiConfig?.apiKey);
    keyBadge.textContent = hasKey ? `Key Set • ${apiConfig.model || 'gemini-2.5-flash'}` : 'API Key Needed';
    keyBadge.classList.toggle('is-ready', hasKey);
  }
  if (queryEl) {
    queryEl.placeholder = DM_AI_PLACEHOLDERS[activeTab] || 'Describe item to generate...';
    queryEl.disabled = busy;
  }
  if (fillBtn) {
    fillBtn.disabled = busy;
    fillBtn.textContent = busy ? 'Generating...' : 'Fill New Entry';
  }
  if (ammoOpts) {
    ammoOpts.classList.toggle('hidden', activeTab !== 'weapons');
  }
  if (statusEl) {
    statusEl.classList.remove('is-ok', 'is-err');
    if (statusMsg) {
      statusEl.textContent = statusMsg;
      statusEl.classList.remove('hidden');
      if (statusKind === 'ok') statusEl.classList.add('is-ok');
      if (statusKind === 'err') statusEl.classList.add('is-err');
    } else {
      statusEl.classList.add('hidden');
      statusEl.textContent = '';
    }
  }

  if (previewBox && ammoListEl && tpl) {
    const list = Array.isArray(stagedAmmo) ? stagedAmmo : [];
    previewBox.classList.toggle('hidden', list.length === 0);
    ammoListEl.replaceChildren();
    const checkedCount = list.filter((a) => a._checked !== false).length;
    if (ammoSumEl) {
      ammoSumEl.textContent = `Generated Ammunition (${checkedCount}/${list.length} selected — auto-saves with Save Entry)`;
    }
    if (addNowBtn) addNowBtn.disabled = checkedCount === 0 || busy;

    list.forEach((a, idx) => {
      const frag = tpl.content.cloneNode(true);
      const chk = frag.querySelector('.dm-ai-ammo-chk');
      const nameEl = frag.querySelector('.dm-ai-ammo-name');
      const metaEl = frag.querySelector('.dm-ai-ammo-meta');
      if (chk) {
        chk.checked = a._checked !== false;
        chk.addEventListener('change', () => onToggleAmmoChecked?.(idx, chk.checked));
      }
      if (nameEl) nameEl.textContent = a.name || 'Generated Load #' + (idx + 1);
      if (metaEl) {
        metaEl.textContent = `${a.massGrains} gr • ${a.diameterMm} mm • ${a.bulletType} • ${a.propellantClass} • BC ${a.ballisticCoefficient} (${a.dragModel}) • Chg ${a.propellantMassGrains} gr`;
      }
      ammoListEl.appendChild(frag);
    });
  }
}

let dmSilSelectedPose = 'standing';
let dmSilSelectedAspect = 'front';
let dmSilMirrorOnUpload = false;

function mountSilhouetteManagerUi({ container, mode = 'target', item = null, fallbackPack = 'canine', getFallbackPack = null, customSilhouettes = {}, callbacks = {} }) {
  if (!container) return null;
  const tpl = document.getElementById('tpl-dm-sil-manager');
  if (!tpl) return null;
  const frag = tpl.content.cloneNode(true);
  container.replaceChildren(frag);

  const poseWrap = container.querySelector('.dm-sil-pose-wrap');
  const poseSel = container.querySelector('.dm-sil-pose-select');
  const hintEl = container.querySelector('.dm-sil-save-hint');
  const aspBar = container.querySelector('.dm-sil-aspect-bar');
  const svgEl = container.querySelector('.dm-sil-preview-svg');
  const metaEl = container.querySelector('.dm-sil-meta');
  const studioBtn = container.querySelector('.dm-sil-studio-btn');
  const uploadBtn = container.querySelector('.dm-sil-upload-btn');
  const mirrorBtn = container.querySelector('.dm-sil-upload-mirror-btn');
  const dlBtn = container.querySelector('.dm-sil-download-btn');
  const clearBtn = container.querySelector('.dm-sil-clear-btn');
  const fileIn = container.querySelector('.dm-sil-file-input');

  const aspects = mode === 'vehicle' ? VEHICLE_ASPECTS : TARGET_ASPECTS;
  if (!aspects.includes(dmSilSelectedAspect)) dmSilSelectedAspect = 'front';

  const resolveFb = () => String(typeof getFallbackPack === 'function' ? getFallbackPack() : (fallbackPack || (mode === 'vehicle' ? 'sedan' : 'canine'))).toLowerCase();

  const syncPoseOptions = () => {
    if (mode !== 'target' || !poseWrap || !poseSel) return;
    poseWrap.classList.remove('hidden');
    const fb = resolveFb();
    const isAnim = item ? item.isAnimal !== false : (fb !== 'human');
    const rawPostures = item ? (item.postures || ['Standing', 'Prone']) : (SPECIES_CATALOG[fb]?.postures || ['Standing', 'Prone']);
    const poseOpts = isAnim
      ? rawPostures.map((p) => ({ value: p.toLowerCase(), label: p }))
      : [
          { value: 'standing', label: 'Standing (Shooter)' },
          { value: 'crouched', label: 'Crouched' },
          { value: 'crouched-melee', label: 'Crouched Melee' },
          { value: 'melee-1h', label: 'Melee 1H' },
          { value: 'melee-2h', label: 'Melee 2H' },
          { value: 'melee-shield', label: 'Melee Shield' },
          { value: 'prone', label: 'Prone' }
        ];
    poseSel.replaceChildren();
    poseOpts.forEach((po) => poseSel.add(new Option(po.label, po.value)));
    if (!poseOpts.some((po) => po.value === dmSilSelectedPose)) {
      dmSilSelectedPose = poseOpts[0]?.value || 'standing';
    }
    poseSel.value = dmSilSelectedPose;
  };
  syncPoseOptions();

  const getPackKey = () => {
    const fb = resolveFb();
    if (mode === 'vehicle') {
      const cls = String(item?.svgClass || item?.key || fb || 'sedan').toLowerCase();
      return item ? `vehicles/${cls}` : `vehicles/${fb}`;
    }
    const basePose = dmSilSelectedPose || 'standing';
    if (!item) {
      const normP = fb === 'human' && basePose === 'shooter' ? 'standing' : basePose;
      return `${fb}/${normP}`;
    }
    return `${String(item.key || item.id).toLowerCase()}/${basePose}`;
  };

  const renderPreview = async () => {
    syncPoseOptions();
    const fb = resolveFb();
    const packKey = getPackKey();
    const asp = dmSilSelectedAspect;
    const hasCustom = Boolean(customSilhouettes[packKey]?.[asp]);

    if (hintEl) {
      hintEl.textContent = !item
        ? `Built-in Default Pack: ${packKey} (Studio / upload overrides default)`
        : `Pack: ${packKey}`;
    }
    if (studioBtn) {
      studioBtn.disabled = false;
      studioBtn.textContent = item ? 'Open Silhouette Studio…' : 'Open Silhouette Studio (Default)…';
    }
    uploadBtn.disabled = false;
    mirrorBtn.disabled = !MIRROR_ASPECT_PAIR[asp];
    clearBtn.disabled = !hasCustom;

    aspBar.replaceChildren();
    aspects.forEach((a) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'dm-sil-asp-btn' + (a === asp ? ' active' : '') + (customSilhouettes[packKey]?.[a] ? ' has-custom' : '');
      b.textContent = a;
      b.addEventListener('click', () => {
        dmSilSelectedAspect = a;
        renderPreview();
      });
      aspBar.appendChild(b);
    });

    try {
      if (mode === 'vehicle') {
        const cls = item ? (item.svgClass || item.key || fb) : fb;
        const spec = await loadVehicleSilhouetteSvg(cls, asp);
        mountVehicleSvgSpec(svgEl, spec);
        const zoneCount = svgEl.querySelectorAll('[data-armor-zone]').length;
        const modCount = svgEl.querySelectorAll('[data-layer="internals"] [data-module]').length;
        if (metaEl) {
          metaEl.textContent = `${hasCustom ? 'Custom / Edited SVG' : `Default Starter (${fb})`}\nAspect: ${asp}\nArmor Zones: ${zoneCount} • Internal Modules: ${modCount}`;
        }
      } else {
        const markup = await loadSilhouetteSvg(packKey, asp);
        const wrapped = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-150 -150 300 300"><g fill="#475569" stroke="#94a3b8" stroke-width="1.2">${markup}</g></svg>`;
        const doc = new DOMParser().parseFromString(wrapped, 'image/svg+xml');
        const gNode = doc.querySelector('g');
        svgEl.setAttribute('viewBox', '-150 -150 300 300');
        svgEl.replaceChildren();
        if (gNode) svgEl.appendChild(document.importNode(gNode, true));
        const zoneCount = svgEl.querySelectorAll('[data-zone]').length;
        const orgCount = svgEl.querySelectorAll('[data-layer="anatomy"] [data-organ]').length;
        if (metaEl) {
          metaEl.textContent = `${hasCustom ? 'Custom / Edited SVG' : `Default Starter (${fb})`}\nPose: ${dmSilSelectedPose} • Aspect: ${asp}\nHit Zones: ${zoneCount} • Organs: ${orgCount}`;
        }
      }
    } catch (err) {
      svgEl.replaceChildren();
      if (metaEl) metaEl.textContent = `Preview unavailable for ${packKey} (${asp}): ${err.message}`;
    }
  };

  poseSel?.addEventListener('change', () => {
    dmSilSelectedPose = poseSel.value;
    renderPreview();
  });

  studioBtn?.addEventListener('click', () => {
    callbacks.onOpenStudio?.({
      mode,
      itemId: item ? item.id : null,
      fallbackPack: resolveFb(),
      pose: dmSilSelectedPose || 'standing',
      aspect: dmSilSelectedAspect || 'front'
    });
  });

  uploadBtn?.addEventListener('click', () => {
    dmSilMirrorOnUpload = false;
    fileIn.click();
  });
  mirrorBtn?.addEventListener('click', () => {
    dmSilMirrorOnUpload = true;
    fileIn.click();
  });
  fileIn?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseAndSanitizeUploadedSvg(text, mode);
      const packKey = getPackKey();
      const asp = dmSilSelectedAspect;
      callbacks.onUploadSilhouette?.(packKey, asp, parsed, dmSilMirrorOnUpload ? (MIRROR_ASPECT_PAIR[asp] || null) : null);
    } catch (err) {
      alert('Invalid SVG upload: ' + err.message);
    }
  });
  dlBtn?.addEventListener('click', async () => {
    try {
      const fb = resolveFb();
      const targetArg = mode === 'vehicle'
        ? (item ? (item.svgClass || item.key || fb) : fb)
        : getPackKey();
      const svgText = await buildDownloadableSvgText(targetArg, dmSilSelectedAspect, mode);
      const blob = new Blob([svgText], { type: 'image/svg+xml' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${targetArg.replace('/', '_')}-${dmSilSelectedAspect}.svg`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      alert('Download failed: ' + err.message);
    }
  });
  clearBtn?.addEventListener('click', () => {
    callbacks.onClearSilhouette?.(getPackKey(), dmSilSelectedAspect);
  });

  renderPreview();
  return { refresh: renderPreview };
}

export function renderTransferCategoryList({
  listEl,
  categoriesMeta,
  itemsByCategory,
  selectedIdsByCategory,
  onChange
}) {
  if (!listEl) return;
  const catTpl = document.getElementById('tpl-transfer-category');
  const itemTpl = document.getElementById('tpl-transfer-item');
  if (!catTpl || !itemTpl) return;

  listEl.replaceChildren();
  const catControls = [];

  categoriesMeta.forEach(({ key, label }) => {
    const items = Array.isArray(itemsByCategory[key]) ? itemsByCategory[key] : [];
    if (items.length === 0) return;
    if (!(selectedIdsByCategory[key] instanceof Set)) {
      selectedIdsByCategory[key] = new Set();
    }
    const selSet = selectedIdsByCategory[key];

    const frag = catTpl.content.cloneNode(true);
    const card = frag.querySelector('.transfer-cat-card');
    const catChk = frag.querySelector('.transfer-cat-check');
    const lblEl = frag.querySelector('.transfer-cat-label');
    const cntEl = frag.querySelector('.transfer-cat-count');
    const expBtn = frag.querySelector('.transfer-cat-expand');
    const itemGrid = frag.querySelector('.transfer-item-grid');

    lblEl.textContent = label;
    const itemChks = [];

    const syncCatHeader = () => {
      const selCount = items.reduce((acc, it) => acc + (selSet.has(it.id) ? 1 : 0), 0);
      catChk.checked = selCount > 0 && selCount === items.length;
      catChk.indeterminate = selCount > 0 && selCount < items.length;
      cntEl.textContent = selCount + ' / ' + items.length;
    };

    items.forEach((item) => {
      const iFrag = itemTpl.content.cloneNode(true);
      const iChk = iFrag.querySelector('.transfer-item-check');
      const iName = iFrag.querySelector('.transfer-item-name');
      iName.textContent = item.name || item.label || item.id;
      iChk.checked = selSet.has(item.id);
      iChk.addEventListener('change', () => {
        if (iChk.checked) selSet.add(item.id);
        else selSet.delete(item.id);
        syncCatHeader();
        onChange?.();
      });
      itemChks.push(iChk);
      itemGrid.appendChild(iFrag);
    });

    catChk.addEventListener('change', () => {
      const checkAll = catChk.checked;
      itemChks.forEach((chk, idx) => {
        chk.checked = checkAll;
        if (checkAll) selSet.add(items[idx].id);
        else selSet.delete(items[idx].id);
      });
      syncCatHeader();
      onChange?.();
    });

    expBtn.addEventListener('click', () => {
      const opening = itemGrid.classList.contains('hidden');
      itemGrid.classList.toggle('hidden', !opening);
      expBtn.textContent = opening ? 'Items ▾' : 'Items ▸';
    });

    syncCatHeader();
    catControls.push({ key, items, selSet, itemChks, syncCatHeader, card });
    listEl.appendChild(frag);
  });

  return {
    setAll(checked) {
      catControls.forEach(({ items, selSet, itemChks, syncCatHeader }) => {
        itemChks.forEach((chk, idx) => {
          chk.checked = checked;
          if (checked) selSet.add(items[idx].id);
          else selSet.delete(items[idx].id);
        });
        syncCatHeader();
      });
      onChange?.();
    }
  };
}

