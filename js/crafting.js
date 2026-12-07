/**
 * Standalone Wilderness Salvage, Carcass Butchery Byproducts, Field Cooking & Bioavailability,
 * Gear Repair vs. Jury-Rigging, and Tool-Gated Crafting Solver (zero DOM).
 */

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

function round2(val) {
  return Math.round((Number(val) || 0) * 100) / 100;
}

export const CRAFT_ACTIVITY_MODES = {
  salvage_butcher: { key: 'salvage_butcher', label: '1. Salvage Parts & Butcher Carcass Materials' },
  field_cooking: { key: 'field_cooking', label: '2. Field Cooking, Bioavailability & Rations' },
  gear_repair: { key: 'gear_repair', label: '3. Gear Repair & Field Jury-Rigging' },
  craft_project: { key: 'craft_project', label: '4. Toolmaking & Improvised Crafting' }
};

export const CRAFT_TOOL_TIERS = {
  bare_improvised: { key: 'bare_improvised', label: 'Bare Hands / Flaked Rock (Tier 0)', tier: 0, modPct: -18 },
  knife_multitool: { key: 'knife_multitool', label: 'Hunting Knife / Pocket Multi-Tool (Tier 1)', tier: 1, modPct: 0 },
  field_kit: { key: 'field_kit', label: 'Field Roll: Sewing Awl, File, Wire & Pliers (Tier 2)', tier: 2, modPct: 10 },
  workshop_bench: { key: 'workshop_bench', label: 'Workshop Bench: Vise, Coals Forge & Press (Tier 3)', tier: 3, modPct: 20 }
};

export const SALVAGE_SOURCE_PRESETS = {
  wrecked_vehicle: {
    key: 'wrecked_vehicle',
    label: 'Wrecked 4x4 Truck / Machinery',
    isCarcass: false,
    minTier: 1,
    rateKgHr: 3.4,
    effortKcalHr: 295,
    hazardPctBase: 16,
    hazardNote: 'Rust lacerations, sharp sheet metal & leaking battery acid / fuel vapor.',
    materialsSummary: (h, q) => {
      const spring = round1(1.8 * h * q);
      const wire = round1(0.65 * h * q);
      const web = round1(0.45 * h * q);
      return `${spring} kg Leaf-Spring High-Carbon Steel, ${wire} kg Copper Wire/Clamps, ${web} kg Seatbelt Webbing`;
    }
  },
  urban_ruin: {
    key: 'urban_ruin',
    label: 'Ruined Structure / Residential Interior',
    isCarcass: false,
    minTier: 0,
    rateKgHr: 3.0,
    effortKcalHr: 265,
    hazardPctBase: 12,
    hazardNote: 'Broken glass, rusted nails & unstable overhead lath/masonry.',
    materialsSummary: (h, q) => {
      const iron = round1(1.4 * h * q);
      const pipe = round1(0.9 * h * q);
      const sheet = round1(0.7 * h * q);
      return `${iron} kg Rebar/Hardware, ${pipe} kg Copper/PVC Pipe, ${sheet} kg Plastic Tarp/Cordage`;
    }
  },
  tactical_gear: {
    key: 'tactical_gear',
    label: 'Damaged Tactical Gear & Ammunition',
    isCarcass: false,
    minTier: 1,
    rateKgHr: 1.3,
    effortKcalHr: 170,
    hazardPctBase: 14,
    hazardNote: 'Live primer/powder ignition risk when pulling corroded bullets without kinetic puller.',
    materialsSummary: (h, q) => {
      const nylon = round1(0.6 * h * q);
      const brass = round1(0.45 * h * q);
      return `${nylon} kg Ripstop/Aramid & Buckles, ${brass} kg Reclaimed Brass/Lead/Powder & Springs`;
    }
  },
  carcass_small: {
    key: 'carcass_small',
    label: 'Carcass Byproducts: Rabbit / Fox / Waterfowl (~2 kg)',
    isCarcass: true,
    minTier: 0,
    totalMassKg: 0.55,
    workHours: 0.6,
    effortKcalHr: 160,
    hazardPctBase: 4,
    hazardNote: 'Small knife slip & tularemia raw-blood exposure on open hand cuts.',
    materialsSummary: (_h, q) => `Thin Pelt (${round2(0.2 * q)} m²), Short Sinew (${round1(1.4 * q)} m), Needle Bones (${round2(0.14 * q)} kg), 4h Tanning`
  },
  carcass_deer: {
    key: 'carcass_deer',
    label: 'Carcass Byproducts: Deer / Medium Ungulate (~55 kg)',
    isCarcass: true,
    minTier: 1,
    totalMassKg: 7.4,
    workHours: 2.2,
    effortKcalHr: 255,
    hazardPctBase: 7,
    hazardNote: 'Heavy spine disarticulation; raw green hide spoils in ~24h unless brain/bark tanned or salted.',
    materialsSummary: (_h, q) => `Hide (${round1(1.4 * q)} m² / ${round1(3.8 * q)} kg), Backstrap Sinew (${round1(8.5 * q)} m), Canon Bones (${round1(1.7 * q)} kg), Tallow (${round1(1.5 * q)} kg)`
  },
  carcass_heavy: {
    key: 'carcass_heavy',
    label: 'Carcass Byproducts: Wild Boar / Bear (~120+ kg)',
    isCarcass: true,
    minTier: 1,
    totalMassKg: 18.8,
    workHours: 3.5,
    effortKcalHr: 325,
    hazardPctBase: 11,
    hazardNote: 'Tough gristle dulls blades fast (knife slip risk) + wear gloves for Swine Brucellosis / Trichinella!',
    materialsSummary: (_h, q) => `Thick Hide (${round1(2.2 * q)} m² / ${round1(7.2 * q)} kg), Heavy Sinew (${round1(14 * q)} m), Rendered Lard/Grease (${round1(8.2 * q)} kg!), Dense Bones (${round1(3.4 * q)} kg)`
  }
};

export const COOK_RECIPE_PRESETS = {
  game_stew_broth: {
    key: 'game_stew_broth',
    label: 'Pot Stew & Bone Broth (100% Fat + Hydration)',
    needsPot: true,
    needsFire: true,
    kcalPerKgFinal: 1650,
    yieldMassRatio: 1.15, // broth water retained
    waterFracFinal: 0.68,
    bioGainPct: 24,
    cookHoursBase: 1.4,
    effortKcalHr: 120,
    shelfDaysRawRoom: 1,
    note: 'Holds 100% rendered tallow & bone collagen; rolling simmer kills Trichinella/bacteria cleanly.'
  },
  open_spit_roast: {
    key: 'open_spit_roast',
    label: 'Open Flame Spit Roast (-18% Drip Fat Loss, Zero Pot)',
    needsPot: false,
    needsFire: true,
    kcalPerKgFinal: 1850,
    yieldMassRatio: 0.72,
    waterFracFinal: 0.48,
    bioGainPct: 16,
    cookHoursBase: 0.8,
    effortKcalHr: 135,
    shelfDaysRawRoom: 2,
    note: 'Dripping fat feeds flames & cuts calories slightly; char outside stays tough without slow turn.'
  },
  hot_rock_pit: {
    key: 'hot_rock_pit',
    label: 'Hot-Rock Earth Pit Oven (Zero Pot — River Stone Burst Risk!)',
    needsPot: false,
    needsFire: true,
    kcalPerKgFinal: 1680,
    yieldMassRatio: 0.86,
    waterFracFinal: 0.60,
    bioGainPct: 22,
    cookHoursBase: 2.5,
    effortKcalHr: 220,
    riverRockHazard: true,
    shelfDaysRawRoom: 2,
    note: 'CAUTION: Damp porous river rocks trapped in fire burst like shrapnel when superheated steam expands!'
  },
  starch_porridge: {
    key: 'starch_porridge',
    label: 'Boiled Wild Roots / Leached Acorn Mash (+35% Bioavailable kcal)',
    needsPot: true,
    needsFire: true,
    kcalPerKgFinal: 1240,
    yieldMassRatio: 1.25,
    waterFracFinal: 0.72,
    bioGainPct: 35,
    cookHoursBase: 1.1,
    effortKcalHr: 125,
    shelfDaysRawRoom: 2,
    note: 'Gelatinizes tough wild starches raw stomachs cannot break down (~35% more absorbed energy).'
  },
  pemmican_cake: {
    key: 'pemmican_cake',
    label: 'Pemmican Trail Blocks (Jerky + Rendered Tallow + Berries)',
    needsPot: true,
    needsFire: true,
    kcalPerKgFinal: 4850,
    yieldMassRatio: 0.88,
    waterFracFinal: 0.06,
    bioGainPct: 28,
    cookHoursBase: 1.8,
    effortKcalHr: 155,
    shelfDaysRawRoom: 180,
    note: 'Pound crisp dry jerky into powder, mix 1:1 with warm tallow; shelf-stable expedition rocket fuel!'
  }
};

export const REPAIR_TARGET_PRESETS = {
  firearm_mech: {
    key: 'firearm_mech',
    label: 'Firearm Extractor / Trigger / Bolt Assembly',
    minPermTier: 2,
    permHours: 1.8,
    juryHours: 0.4,
    baseStressFailPct: 22,
    matPerm: 'Spare spring/pin or filed carbon steel + gun oil',
    matJury: 'Paperclip/bent wire + scavenged coil spring'
  },
  wood_haft_stock: {
    key: 'wood_haft_stock',
    label: 'Cracked Rifle Stock / Spear Haft / Bow Limb',
    minPermTier: 2,
    permHours: 2.5,
    juryHours: 0.6,
    baseStressFailPct: 26,
    matPerm: 'Hide/epoxy resin + hardwood dowel pins + wrap',
    matJury: 'Wet rawhide shrink-collar or sinew/paracord whipping'
  },
  pack_armor_boots: {
    key: 'pack_armor_boots',
    label: 'Plate Carrier Strap / Heavy Pack / Boot Sole',
    minPermTier: 1,
    permHours: 1.2,
    juryHours: 0.3,
    baseStressFailPct: 16,
    matPerm: 'Heavy awl, braided nylon/sinew thread & leather/webbing patch',
    matJury: '550-cord lashings, safety wire or duct-tape cuff'
  },
  tarp_bladder: {
    key: 'tarp_bladder',
    label: 'Waterproof Tarp Rip / Cantine / Sleeping Pad Leak',
    minPermTier: 1,
    permHours: 0.8,
    juryHours: 0.2,
    baseStressFailPct: 19,
    matPerm: 'Clean alcohol prep, TPU/rubber patch + pine-pitch/adhesive cure',
    matJury: 'Duct tape pinch or hot pine-pitch smear'
  },
  optics_radio: {
    key: 'optics_radio',
    label: 'Field Radio Antenna / Battery Lead / Sight Mount',
    minPermTier: 2,
    permHours: 1.6,
    juryHours: 0.5,
    baseStressFailPct: 28,
    matPerm: 'Solder iron/resin rosin, copper lead & heat-shrink insulation',
    matJury: 'Twisted copper splice + electrical/tape strain relief'
  }
};

export const REPAIR_SEVERITY_PRESETS = {
  minor_foul: { key: 'minor_foul', label: 'Minor Tear / Fouled Mechanism', diffMod: 10, timeMult: 0.6, failMult: 0.5 },
  structural_tear: { key: 'structural_tear', label: 'Split Grain / Ripped Seam / Bent Link', diffMod: 0, timeMult: 1.0, failMult: 1.0 },
  broken_critical: { key: 'broken_critical', label: 'Snapped Load-Bearing Part / Shattered Mount', diffMod: -16, timeMult: 1.7, failMult: 1.55 }
};

export const CRAFT_BLUEPRINT_PRESETS = {
  cordage_lashing: {
    key: 'cordage_lashing',
    label: 'Twisted Inner-Bark Cordage / Rawhide Lashings (10 m)',
    minTier: 0,
    needsHeat: false,
    hoursBase: 1.4,
    outputWeightKg: 0.35,
    effortKcalHr: 165,
    matReq: 'Tree phloem fibers, nettle, or soaked rawhide strips'
  },
  bone_spear: {
    key: 'bone_spear',
    label: 'Fire-Hardened Spear + Carved Bone Awl / Fish Gorges',
    minTier: 1,
    needsHeat: false,
    hoursBase: 2.0,
    outputWeightKg: 1.35,
    effortKcalHr: 215,
    matReq: 'Straight sapling shaft + split leg bones + sinew wrap'
  },
  self_bow_sinew: {
    key: 'self_bow_sinew',
    label: 'Split-Wood Hunting Self-Bow + Twisted Sinew String',
    minTier: 1,
    needsHeat: false,
    isWoodStave: true,
    hoursBase: 7.5,
    outputWeightKg: 0.85,
    effortKcalHr: 255,
    matReq: 'Seasoned ash/osage/hazel stave + 3 m backstrap sinew'
  },
  tanned_hide_gear: {
    key: 'tanned_hide_gear',
    label: 'Sewn Buckskin Mitts / Mocassins / Heavy Utility Pack',
    minTier: 2,
    needsHeat: false,
    hoursBase: 4.5,
    outputWeightKg: 0.95,
    effortKcalHr: 190,
    matReq: 'Tanned hide (~0.7 m²), bone/steel awl & waxed sinew thread'
  },
  leaf_spring_blade: {
    key: 'leaf_spring_blade',
    label: 'Forged Truck Leaf-Spring Machete / Camp Hatchet',
    minTier: 2,
    needsHeat: true,
    hoursBase: 5.5,
    outputWeightKg: 0.90,
    effortKcalHr: 390,
    matReq: 'High-carbon leaf spring, coal forge/bellows, quench oil & file/stone'
  },
  filter_smoke_rack: {
    key: 'filter_smoke_rack',
    label: 'Charcoal-Sand Water Filter Barrel / Timber Smoke Rack',
    minTier: 1,
    needsHeat: false,
    hoursBase: 2.5,
    outputWeightKg: 3.20,
    effortKcalHr: 245,
    matReq: 'Wood charcoal, washed gravel/sand, cloth & lashed frame'
  },
  ordnance_reload: {
    key: 'ordnance_reload',
    label: 'Reloaded Cartridges / Black Powder / Pull-Wire Fuse Trap',
    minTier: 3,
    needsHeat: false,
    isVolatileOrd: true,
    hoursBase: 2.2,
    outputWeightKg: 0.65,
    effortKcalHr: 155,
    matReq: 'Reclaimed brass, cast lead, smokeless/BP charge, press & dry bench'
  }
};

export const CRAFT_SCENARIO_PRESETS = {
  butcher_boar_materials: {
    key: 'butcher_boar_materials',
    label: 'Butcher 120 kg Wild Boar for Hide, Sinew, Bone & Lard',
    sceneName: 'Wild Boar Carcass Breakdown',
    notes: 'Beyond meat: yields heavy rendered lard (~8 kg), tough spine sinew, dense bone tools & heavy hide.',
    mode: 'salvage_butcher',
    toolTier: 'knife_multitool',
    salvageSource: 'carcass_heavy',
    cookRecipe: 'game_stew_broth',
    repairTarget: 'pack_armor_boots',
    repairSeverity: 'structural_tear',
    craftBlueprint: 'tanned_hide_gear',
    workHours: 3.5,
    batchKg: 5.0,
    isJuryRig: false,
    fireReady: true,
    porosityRisk: false,
    greenWood: false,
    airTempC: 10,
    humidityPct: 68
  },
  wreck_truck_salvage: {
    key: 'wreck_truck_salvage',
    label: 'Strip Wrecked 4x4 Truck (Leaf Springs, Wire & Webbing)',
    sceneName: 'Abandoned Pickup Salvage',
    notes: 'Recovers spring steel stock for heavy blades, copper wire & seatbelt webbing; watch acid & rust cuts.',
    mode: 'salvage_butcher',
    toolTier: 'field_kit',
    salvageSource: 'wrecked_vehicle',
    cookRecipe: 'game_stew_broth',
    repairTarget: 'firearm_mech',
    repairSeverity: 'broken_critical',
    craftBlueprint: 'leaf_spring_blade',
    workHours: 2.0,
    batchKg: 3.0,
    isJuryRig: false,
    fireReady: false,
    porosityRisk: false,
    greenWood: false,
    airTempC: 16,
    humidityPct: 52
  },
  cook_pemmican_batch: {
    key: 'cook_pemmican_batch',
    label: 'Render & Press 3.5 kg Pemmican Trail Rations (4,850 kcal/kg)',
    sceneName: 'Expedition Pemmican Batch',
    notes: 'Combines pounded dried jerky with rendered lard for dense 6-month unrefrigerated trail energy.',
    mode: 'field_cooking',
    toolTier: 'knife_multitool',
    salvageSource: 'carcass_deer',
    cookRecipe: 'pemmican_cake',
    repairTarget: 'pack_armor_boots',
    repairSeverity: 'minor_foul',
    craftBlueprint: 'tanned_hide_gear',
    workHours: 2.0,
    batchKg: 3.5,
    isJuryRig: false,
    fireReady: true,
    porosityRisk: false,
    greenWood: false,
    airTempC: 12,
    humidityPct: 55
  },
  cook_stew_pot: {
    key: 'cook_stew_pot',
    label: 'Simmer 3 kg Wild Boar Stew & Bone Broth (Trichinella Kill)',
    sceneName: 'Dutch-Oven Camp Game Stew',
    notes: 'Retains 100% fat & bone minerals; reaches >= 74 C internal temp cleanly to neutralize Trichinella cysts.',
    mode: 'field_cooking',
    toolTier: 'knife_multitool',
    salvageSource: 'carcass_heavy',
    cookRecipe: 'game_stew_broth',
    repairTarget: 'pack_armor_boots',
    repairSeverity: 'minor_foul',
    craftBlueprint: 'bone_spear',
    workHours: 1.5,
    batchKg: 3.0,
    isJuryRig: false,
    fireReady: true,
    porosityRisk: false,
    greenWood: false,
    airTempC: 8,
    humidityPct: 65
  },
  juryrig_rifle_stock: {
    key: 'juryrig_rifle_stock',
    label: 'Jury-Rig Cracked Rifle Stock with Rawhide & Wire in Rain',
    sceneName: 'Field Stock Emergency Splint',
    notes: 'Quick rawhide/wire cuff restores field firing in 36 min, but carries recoil re-split stress risk.',
    mode: 'gear_repair',
    toolTier: 'knife_multitool',
    salvageSource: 'tactical_gear',
    cookRecipe: 'open_spit_roast',
    repairTarget: 'wood_haft_stock',
    repairSeverity: 'broken_critical',
    craftBlueprint: 'bone_spear',
    workHours: 1.0,
    batchKg: 1.0,
    isJuryRig: true,
    fireReady: false,
    porosityRisk: false,
    greenWood: false,
    airTempC: 7,
    humidityPct: 86
  },
  craft_leaf_machete: {
    key: 'craft_leaf_machete',
    label: 'Forge Truck Leaf-Spring Machete (Coal Heat-Treat)',
    sceneName: 'Coal-Forge Field Machete',
    notes: 'Requires Tier 2+ files/vise and glowing coal forge bed to anneal, bevel & quench high-carbon steel.',
    mode: 'craft_project',
    toolTier: 'workshop_bench',
    salvageSource: 'wrecked_vehicle',
    cookRecipe: 'open_spit_roast',
    repairTarget: 'firearm_mech',
    repairSeverity: 'structural_tear',
    craftBlueprint: 'leaf_spring_blade',
    workHours: 5.5,
    batchKg: 1.2,
    isJuryRig: false,
    fireReady: true,
    porosityRisk: false,
    greenWood: false,
    airTempC: 15,
    humidityPct: 50
  }
};

export function createDefaultCraftingState() {
  const p = CRAFT_SCENARIO_PRESETS.butcher_boar_materials;
  return {
    preset: p.key,
    sceneName: p.sceneName,
    notes: p.notes,
    mode: p.mode,
    toolTier: p.toolTier,
    salvageSource: p.salvageSource,
    cookRecipe: p.cookRecipe,
    repairTarget: p.repairTarget,
    repairSeverity: p.repairSeverity,
    craftBlueprint: p.craftBlueprint,
    workHours: p.workHours,
    batchKg: p.batchKg,
    isJuryRig: p.isJuryRig,
    fireReady: p.fireReady,
    porosityRisk: p.porosityRisk,
    greenWood: p.greenWood,
    airTempC: p.airTempC,
    humidityPct: p.humidityPct,
    crafterSkill: 6,
    crafterStrength: 5,
    coldHandsImpaired: false,
    hoursSpent: 0,
    completedCount: 0,
    totalOutputKg: 0,
    totalCookedKcal: 0,
    lastRollOutcome: null
  };
}

export function normalizeCraftingState(raw) {
  const def = createDefaultCraftingState();
  if (!raw || typeof raw !== 'object') return def;
  const num = (v, fb, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  return {
    preset: (raw.preset === 'custom' || CRAFT_SCENARIO_PRESETS[raw.preset]) ? raw.preset : def.preset,
    sceneName: String(raw.sceneName || def.sceneName).slice(0, 120),
    notes: String(raw.notes || ''),
    mode: CRAFT_ACTIVITY_MODES[raw.mode] ? raw.mode : def.mode,
    toolTier: CRAFT_TOOL_TIERS[raw.toolTier] ? raw.toolTier : def.toolTier,
    salvageSource: SALVAGE_SOURCE_PRESETS[raw.salvageSource] ? raw.salvageSource : def.salvageSource,
    cookRecipe: COOK_RECIPE_PRESETS[raw.cookRecipe] ? raw.cookRecipe : def.cookRecipe,
    repairTarget: REPAIR_TARGET_PRESETS[raw.repairTarget] ? raw.repairTarget : def.repairTarget,
    repairSeverity: REPAIR_SEVERITY_PRESETS[raw.repairSeverity] ? raw.repairSeverity : def.repairSeverity,
    craftBlueprint: CRAFT_BLUEPRINT_PRESETS[raw.craftBlueprint] ? raw.craftBlueprint : def.craftBlueprint,
    workHours: num(raw.workHours, def.workHours, 0.3, 24),
    batchKg: num(raw.batchKg, def.batchKg, 0.3, 25),
    isJuryRig: Boolean(raw.isJuryRig),
    fireReady: Boolean(raw.fireReady),
    porosityRisk: Boolean(raw.porosityRisk),
    greenWood: Boolean(raw.greenWood),
    airTempC: num(raw.airTempC, def.airTempC, -45, 55),
    humidityPct: num(raw.humidityPct, def.humidityPct, 5, 100),
    crafterSkill: num(raw.crafterSkill, def.crafterSkill, 1, 10),
    crafterStrength: num(raw.crafterStrength, def.crafterStrength, 1, 10),
    coldHandsImpaired: Boolean(raw.coldHandsImpaired),
    hoursSpent: Math.max(0, round1(Number(raw.hoursSpent) || 0)),
    completedCount: Math.max(0, Math.round(Number(raw.completedCount) || 0)),
    totalOutputKg: Math.max(0, round1(Number(raw.totalOutputKg) || 0)),
    totalCookedKcal: Math.max(0, Math.round(Number(raw.totalCookedKcal) || 0)),
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

export function evaluateCraftingScenario(rawState) {
  const st = normalizeCraftingState(rawState);
  const tools = CRAFT_TOOL_TIERS[st.toolTier];
  const coldHandsPen = st.coldHandsImpaired ? 12 : 0;
  const strBonus = Math.round((st.crafterStrength - 5) * 1.8);

  let blockedReason = '';
  let hazardText = 'Workspace, tooling & environment compatible.';
  let successPct = 70;
  let estHours = st.workHours;
  let effortKcal = 200;
  let primaryReadout = '';
  let secondaryReadout = '';
  let outputMassKg = 0;
  let outputKcal = 0;
  let portion300gKcal = 0;
  let portion300gWaterMl = 0;
  let rebreakOrHazardPct = 0;

  if (st.mode === 'salvage_butcher') {
    const src = SALVAGE_SOURCE_PRESETS[st.salvageSource];
    if (tools.tier < src.minTier && src.minTier >= 2) {
      blockedReason = `${src.label} requires at least Tier ${src.minTier} tools (${tools.label} insufficient).`;
    }
    const qualScale = clamp(0.65 + st.crafterSkill * 0.055 + tools.tier * 0.08, 0.55, 1.35);
    estHours = src.isCarcass ? round1(src.workHours * clamp(1.25 - st.crafterSkill * 0.04, 0.75, 1.35)) : st.workHours;
    effortKcal = Math.round(estHours * src.effortKcalHr);
    outputMassKg = src.isCarcass ? round1(src.totalMassKg * qualScale) : round1(src.rateKgHr * estHours * qualScale);
    const tierDiff = (tools.tier < src.minTier ? -22 : 0);
    successPct = blockedReason ? 0 : Math.round(clamp(54 + st.crafterSkill * 4.6 + tools.modPct + tierDiff + strBonus - coldHandsPen, 10, 97));
    rebreakOrHazardPct = Math.round(clamp(src.hazardPctBase - (st.crafterSkill - 5) * 1.6 + (tools.tier === 0 ? 10 : 0) + (st.coldHandsImpaired ? 6 : 0), 2, 48));
    hazardText = `Salvage Injury / Contamination Hazard (~${rebreakOrHazardPct}% on failed roll): ${src.hazardNote}`;
    primaryReadout = src.materialsSummary(estHours, qualScale);
    secondaryReadout = `Recovered Mass: ~${outputMassKg.toFixed(1)} kg • Time: ${estHours}h (-${effortKcal} kcal effort)`;
  } else if (st.mode === 'field_cooking') {
    const rec = COOK_RECIPE_PRESETS[st.cookRecipe];
    if (rec.needsFire && !st.fireReady) {
      blockedReason = `${rec.label.split(' (')[0]} requires active campfire, stove or coals (check Fire / Stove Active).`;
    } else if (rec.needsPot && tools.tier === 0 && st.cookRecipe !== 'pemmican_cake') {
      // allow pot only if not bare-rock? Actually keep fireReady primary; only warn if bare hands?
    }
    const humidSmokePen = st.humidityPct >= 88 ? 8 : 0;
    successPct = blockedReason ? 0 : Math.round(clamp(62 + st.crafterSkill * 4.4 + (tools.tier >= 1 ? 6 : -6) - humidSmokePen - coldHandsPen * 0.6, 12, 98));
    const yieldScale = clamp(0.88 + (st.crafterSkill - 5) * 0.025, 0.80, 1.08);
    outputMassKg = round1(st.batchKg * rec.yieldMassRatio * yieldScale);
    outputKcal = Math.round(outputMassKg * rec.kcalPerKgFinal);
    const totalWaterMl = Math.round(outputMassKg * 1000 * rec.waterFracFinal);
    portion300gKcal = Math.round(0.30 * rec.kcalPerKgFinal);
    portion300gWaterMl = Math.round(300 * rec.waterFracFinal);
    estHours = round1(rec.cookHoursBase + (st.batchKg > 4 ? (st.batchKg - 4) * 0.15 : 0));
    effortKcal = Math.round(estHours * rec.effortKcalHr);
    rebreakOrHazardPct = (rec.riverRockHazard && st.porosityRisk) ? 34 : 0;
    hazardText = rebreakOrHazardPct > 0
      ? `WET RIVER STONE SHRAPNEL RISK (${rebreakOrHazardPct}%): Porous damp stones crack/explode violently in fire!`
      : `${rec.note}`;
    primaryReadout = `Cooked Output: ${outputMassKg.toFixed(1)} kg (${outputKcal} kcal, +${totalWaterMl} mL broth/water, +${rec.bioGainPct}% Bioavailable)`;
    secondaryReadout = `300 g Portion Ref: ${portion300gKcal} kcal • ${portion300gWaterMl} mL water • Room Safe: ~${rec.shelfDaysRawRoom} days`;
  } else if (st.mode === 'gear_repair') {
    const tgt = REPAIR_TARGET_PRESETS[st.repairTarget];
    const sev = REPAIR_SEVERITY_PRESETS[st.repairSeverity];
    if (!st.isJuryRig && tools.tier < tgt.minPermTier) {
      blockedReason = `Permanent repair on ${tgt.label} requires Tier ${tgt.minPermTier}+ Kit (switch to Field Jury-Rig or upgrade tools).`;
    }
    const dampCurePen = (st.humidityPct >= 82 || st.airTempC <= 2) && (st.repairTarget === 'tarp_bladder' || st.repairTarget === 'wood_haft_stock') ? 10 : 0;
    const juryBonus = st.isJuryRig ? 14 : 0;
    successPct = blockedReason ? 0 : Math.round(clamp(50 + st.crafterSkill * 4.8 + tools.modPct + sev.diffMod + juryBonus - dampCurePen - coldHandsPen, 8, 97));
    estHours = round1((st.isJuryRig ? tgt.juryHours : tgt.permHours) * sev.timeMult);
    effortKcal = Math.round(estHours * 165);
    rebreakOrHazardPct = st.isJuryRig
      ? Math.round(clamp(tgt.baseStressFailPct * sev.failMult - (st.crafterSkill - 5) * 1.8, 6, 65))
      : Math.round(clamp(4 - (st.crafterSkill - 5) * 0.5, 1, 8));
    hazardText = st.isJuryRig
      ? `JURY-RIG STRESS FAILURE RISK: ~${rebreakOrHazardPct}% jam / re-break chance under full recoil, soak, or heavy load!`
      : `Permanent True Restore: Restores full structural reliability (~${rebreakOrHazardPct}% residual fatigue).`;
    primaryReadout = `${st.isJuryRig ? 'Jury-Rig Fix' : 'True Repair'}: ${tgt.label} (${estHours}h)`;
    secondaryReadout = `Materials Used: ${st.isJuryRig ? tgt.matJury : tgt.matPerm}`;
  } else {
    // craft_project
    const bp = CRAFT_BLUEPRINT_PRESETS[st.craftBlueprint];
    if (tools.tier < bp.minTier) {
      blockedReason = `${bp.label} requires Tier ${bp.minTier}+ tools (${CRAFT_TOOL_TIERS[st.toolTier].label} cannot execute precision/hardening).`;
    } else if (bp.needsHeat && !st.fireReady) {
      blockedReason = `${bp.label} requires glowing coal forge/fire + quench oil (check Fire / Coals Active).`;
    }
    const greenPen = (bp.isWoodStave && st.greenWood) ? 26 : 0;
    const volatilePen = bp.isVolatileOrd ? 14 : 0;
    successPct = blockedReason ? 0 : Math.round(clamp(48 + st.crafterSkill * 5.0 + tools.modPct + strBonus - greenPen - volatilePen - coldHandsPen, 8, 96));
    estHours = round1(bp.hoursBase * clamp(1.22 - st.crafterSkill * 0.035, 0.72, 1.35));
    effortKcal = Math.round(estHours * bp.effortKcalHr);
    outputMassKg = bp.outputWeightKg;
    rebreakOrHazardPct = bp.isVolatileOrd ? Math.round(clamp(22 - st.crafterSkill * 1.8, 3, 28)) : (bp.isWoodStave && st.greenWood ? 38 : 0);
    if (blockedReason) hazardText = blockedReason;
    else if (bp.isVolatileOrd) hazardText = `DEFLAGRATION / STATIC RISK (~${rebreakOrHazardPct}% on crit fail): Keep open flame away from loose powder & primers!`;
    else if (bp.isWoodStave && st.greenWood) hazardText = `GREEN UNSEASONED WOOD (~${rebreakOrHazardPct}% Hinge/Warp): Unseasoned stave loses cast & takes severe string follow!`;
    else hazardText = `Clean Crafting Execution — Materials: ${bp.matReq}`;
    primaryReadout = `Project: ${bp.label} (${outputMassKg.toFixed(2)} kg Item Weight)`;
    secondaryReadout = `Req: ${bp.matReq} • Build Time: ${estHours}h (-${effortKcal} kcal effort)`;
  }

  let verdictLabel = 'Clean Execution';
  if (blockedReason) verdictLabel = 'Tool / Heat Blocked';
  else if (rebreakOrHazardPct >= 28) verdictLabel = 'High Failure / Hazard';
  else if (successPct < 35) verdictLabel = 'Difficult Fieldwork';
  else if (successPct >= 82) verdictLabel = 'Reliable Craft / Prep';

  return {
    state: st,
    blockedReason,
    hazardText,
    successPct,
    estHours,
    effortKcal,
    primaryReadout,
    secondaryReadout,
    outputMassKg,
    outputKcal,
    portion300gKcal,
    portion300gWaterMl,
    rebreakOrHazardPct,
    verdictLabel
  };
}

export function applyCraftingRoll(prevState, rollInput = null) {
  const st = normalizeCraftingState(prevState);
  const ev = evaluateCraftingScenario(st);
  if (ev.blockedReason) {
    const next = Object.assign({}, st, {
      lastRollOutcome: { roll: 0, success: false, summary: ev.blockedReason }
    });
    return { state: normalizeCraftingState(next), evalRes: ev };
  }

  const roll = Number.isFinite(Number(rollInput)) && Number(rollInput) >= 1 && Number(rollInput) <= 100
    ? Math.round(Number(rollInput))
    : Math.floor(Math.random() * 100) + 1;

  const next = Object.assign({}, st, {
    hoursSpent: round1(st.hoursSpent + ev.estHours)
  });

  let summary = '';
  let success = false;
  const isCrit = roll <= Math.max(5, Math.round(ev.successPct * 0.15));

  if (roll <= ev.successPct) {
    success = true;
    next.completedCount += 1;
    next.totalOutputKg = round1(next.totalOutputKg + ev.outputMassKg);
    next.totalCookedKcal += ev.outputKcal;
    if (st.mode === 'field_cooking') {
      summary = `Rolled ${roll} <= ${ev.successPct}%: COOKED ${ev.outputMassKg.toFixed(1)} kg (+${ev.outputKcal} kcal safe @ >=74 °C; 300g = ${ev.portion300gKcal} kcal, ${ev.portion300gWaterMl} mL water).`;
    } else if (st.mode === 'salvage_butcher') {
      summary = `Rolled ${roll} <= ${ev.successPct}%: RECOVERED ~${ev.outputMassKg.toFixed(1)} kg materials (${ev.primaryReadout}).`;
    } else if (st.mode === 'gear_repair') {
      summary = `Rolled ${roll} <= ${ev.successPct}%: ${st.isJuryRig ? 'JURY-RIGGED' : 'PERMANENTLY REPAIRED'}${isCrit ? ' (CLEAN ALIGNMENT!)' : ''} in ${ev.estHours}h.`;
    } else {
      summary = `Rolled ${roll} <= ${ev.successPct}%: CRAFTED ${CRAFT_BLUEPRINT_PRESETS[st.craftBlueprint].label.split(' (')[0]} (${ev.outputMassKg.toFixed(2)} kg${isCrit ? ' — MASTERWORK QUALITY!' : ' — Solid Field Grade'}).`;
    }
  } else {
    if (st.mode === 'field_cooking') {
      const salvagedKcal = Math.round(ev.outputKcal * 0.45);
      next.totalCookedKcal += salvagedKcal;
      summary = `Rolled ${roll} > ${ev.successPct}%: Scorched / Under-boiled batch (~55% wasted, salvaged ${salvagedKcal} kcal${ev.rebreakOrHazardPct > 0 ? ' — RIVER ROCK SHRAPNEL!' : ''}).`;
    } else if (st.mode === 'salvage_butcher') {
      summary = `Rolled ${roll} > ${ev.successPct}%: Botched cut / snapped rusty bolt — poor yield (~35% usable scrap) + minor hand cut risk!`;
    } else if (st.mode === 'gear_repair') {
      summary = `Rolled ${roll} > ${ev.successPct}%: Failed fix / stripped fastener — wasted parts & still inoperable (${ev.estHours}h lost).`;
    } else {
      const misfireNote = (st.craftBlueprint === 'ordnance_reload' && roll >= 92)
        ? ' PRIMER/POWDER FLASH BURN RISK IN WORKSPACE!'
        : (st.craftBlueprint === 'self_bow_sinew' ? ' Stave split / took severe belly chrysals!' : ' Flawed / unusable blank — scrap ruined.');
      summary = `Rolled ${roll} > ${ev.successPct}%: Project Failed.${misfireNote}`;
    }
  }

  next.lastRollOutcome = { roll, success, summary };
  const norm = normalizeCraftingState(next);
  return { state: norm, evalRes: evaluateCraftingScenario(norm) };
}
