/**
 * Era-Aware Price List & Wage-Index Economy Engine (zero DOM).
 *
 * Models realistic historical, modern, and sci-fi relative prices anchored to an
 * average unskilled/common worker's Monthly Wage (`1.00× MW`), displaying every item in:
 *   1) Era-accurate currency (`£/s/d`, `gp/sp/cp`, `1880s $`, `1920s $`, `1940s $`, `Modern $`, `Sci-Fi Cr`,
 *      or any custom GM currency & monthly wage override), AND
 *   2) Fraction / multiple of an average person's monthly wage (`% MW` / `× MW` + work-hours/days/months).
 *
 * Dynamically prices live database gear (`db.weapons`, `db.ammo`, `db.meleeWeapons`, `db.shields`,
 * `db.armors`, `db.explosives`) alongside curated era benchmarks across 7 categories.
 */

import { BODY_ARMOR_PRESETS, HELMET_PRESETS } from './terminal.js';

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function round2(v) {
  return Math.round((Number(v) || 0) * 100) / 100;
}

export const ECONOMY_ERAS = Object.freeze({
  medieval: {
    key: 'medieval',
    label: 'Historical Medieval (c. 1350–1450 — £ / s / d)',
    shortLabel: 'Medieval (£/s/d)',
    currencyStyle: 'lsd',
    currencySymbol: 'd',
    unitLabel: 'pence (d)',
    monthlyWageBase: 60, // 60 pence = 5 shillings (~2.5d/day common laborer)
    skilledWageMult: 2.0,
    wageNote: 'Common laborer ~5s (60d)/mo; skilled mason/carpenter ~10s (120d)/mo; man-at-arms ~15s/mo.',
    band: 'premodern'
  },
  fantasy: {
    key: 'fantasy',
    label: 'Fantasy / Low-Magic (Silver Standard — gp / sp / cp)',
    shortLabel: 'Fantasy (gp/sp/cp)',
    currencyStyle: 'gsc',
    currencySymbol: 'cp',
    unitLabel: 'sp',
    monthlyWageBase: 1500, // 1500 cp = 15 sp = 1.5 gp common monthly wage
    skilledWageMult: 2.2,
    wageNote: 'Common worker ~15 sp/mo (1.5 gp); skilled artisan ~33 sp/mo; mercenary ~30–45 sp/mo.',
    band: 'premodern'
  },
  wild_west: {
    key: 'wild_west',
    label: '1800s Wild West (c. 1880 — US $)',
    shortLabel: '1880s Wild West ($)',
    currencyStyle: 'dollar',
    currencySymbol: '$',
    unitLabel: '$ (1880s)',
    monthlyWageBase: 30, // $30/month ($1/day ranch hand / laborer)
    skilledWageMult: 2.2,
    wageNote: 'Ranch hand / laborer ~$30/mo ($1/day); skilled blacksmith/clerk ~$65/mo; marshal ~$100/mo.',
    band: 'industrial_1800s'
  },
  noir_1920s: {
    key: 'noir_1920s',
    label: '1920s Noir / Interwar (c. 1925 — US $)',
    shortLabel: '1920s Noir ($)',
    currencyStyle: 'dollar',
    currencySymbol: '$',
    unitLabel: '$ (1920s)',
    monthlyWageBase: 120, // ~$120/mo average factory/clerical wage
    skilledWageMult: 1.9,
    wageNote: 'Average worker ~$120/mo; detective/skilled tradesman ~$225/mo; doctor/lawyer ~$450+/mo.',
    band: 'interwar_ww2'
  },
  ww2: {
    key: 'ww2',
    label: 'World War II (c. 1943 — US $)',
    shortLabel: 'WWII 1940s ($)',
    currencyStyle: 'dollar',
    currencySymbol: '$',
    unitLabel: '$ (1940s)',
    monthlyWageBase: 160, // ~$160/mo wartime civilian worker (GI base ~$50 + room/board)
    skilledWageMult: 1.8,
    wageNote: 'Civilian worker ~$160/mo (enlisted GI ~$50/mo + quarters/rations); skilled machinist ~$285/mo.',
    band: 'interwar_ww2'
  },
  modern: {
    key: 'modern',
    label: 'Modern Realistic / Survival (2020s — US $)',
    shortLabel: 'Modern ($)',
    currencyStyle: 'dollar',
    currencySymbol: '$',
    unitLabel: '$',
    monthlyWageBase: 3800, // ~$3,800/mo median adult wage
    skilledWageMult: 1.85,
    wageNote: 'Median worker ~$3,800/mo (~$21.50/hr); skilled specialist/contractor ~$7,000/mo.',
    band: 'modern'
  },
  scifi: {
    key: 'scifi',
    label: 'Sci-Fi / Orbital / Cyberpunk (Credits — Cr)',
    shortLabel: 'Sci-Fi (Cr)',
    currencyStyle: 'credits',
    currencySymbol: 'Cr',
    unitLabel: 'Cr',
    monthlyWageBase: 3000, // 3,000 Cr/mo baseline colony/station worker
    skilledWageMult: 2.1,
    wageNote: 'Baseline station worker ~3,000 Cr/mo; EVA tech/pilot ~6,300 Cr/mo; corporate merc ~9,000 Cr/mo.',
    band: 'scifi'
  }
});

export const ECONOMY_MARKETS = Object.freeze({
  standard_city: {
    key: 'standard_city',
    label: 'Standard Town / City Market (1.0×)',
    mults: { food_lodging: 1.0, clothing_hygiene: 1.0, weapons_armor: 1.0, medical: 1.0, tools_gear: 1.0, transport: 1.0, services_wages: 1.0 }
  },
  rural_frontier: {
    key: 'rural_frontier',
    label: 'Rural / Frontier Outpost (Food -20%, Manufactured +25%)',
    mults: { food_lodging: 0.80, clothing_hygiene: 1.15, weapons_armor: 1.25, medical: 1.35, tools_gear: 1.25, transport: 0.88, services_wages: 0.90 }
  },
  warzone_scarcity: {
    key: 'warzone_scarcity',
    label: 'Warzone / Siege / Survival Scarcity (Food 3×, Meds 3.5×, Ammo 2.4×)',
    mults: { food_lodging: 3.0, clothing_hygiene: 1.4, weapons_armor: 2.4, medical: 3.5, tools_gear: 2.0, transport: 2.6, services_wages: 1.8 }
  },
  black_market: {
    key: 'black_market',
    label: 'Black Market / Restricted Contraband (Weapons/IDs 2.5×, Meds 1.8×)',
    mults: { food_lodging: 1.25, clothing_hygiene: 1.1, weapons_armor: 2.5, medical: 1.8, tools_gear: 1.9, transport: 1.6, services_wages: 2.2 }
  },
  wholesale_surplus: {
    key: 'wholesale_surplus',
    label: 'Wholesale / Military Surplus / Bulk (-25%)',
    mults: { food_lodging: 0.75, clothing_hygiene: 0.75, weapons_armor: 0.75, medical: 0.80, tools_gear: 0.75, transport: 0.82, services_wages: 0.85 }
  }
});

export const ECONOMY_QUALITIES = Object.freeze({
  shoddy_used: { key: 'shoddy_used', label: 'Used / Shoddy / Field-Worn (0.50×)', mult: 0.50 },
  standard: { key: 'standard', label: 'Standard Commercial / Issue (1.00×)', mult: 1.00 },
  fine_milspec: { key: 'fine_milspec', label: 'Fine / Mil-Spec / Tailored (1.75×)', mult: 1.75 },
  masterwork_luxury: { key: 'masterwork_luxury', label: 'Masterwork / Luxury / Bespoke (3.50×)', mult: 3.50 }
});

export const ECONOMY_CATEGORIES = Object.freeze({
  all: { key: 'all', label: 'All Categories' },
  food_lodging: { key: 'food_lodging', label: 'Food, Drink & Lodging' },
  clothing_hygiene: { key: 'clothing_hygiene', label: 'Clothing, Grooming & Hygiene' },
  weapons_armor: { key: 'weapons_armor', label: 'Weapons, Ammo & Armor (incl. Live DB)' },
  medical: { key: 'medical', label: 'Medical Care, Drugs & Surgery' },
  tools_gear: { key: 'tools_gear', label: 'Tools, Fieldcraft & Tech Gear' },
  transport: { key: 'transport', label: 'Animals, Vehicles & Transport' },
  services_wages: { key: 'services_wages', label: 'Services, Hirelings, Bribes & Wages' }
});

export function resolveEconomyEraFromSettings(settings = null) {
  const gp = settings?.genreProfile || 'modern_realistic';
  if (gp === 'medieval' || gp === 'historical_medieval') return 'medieval';
  if (gp === 'fantasy' || gp === 'fantasy_low_magic') return 'fantasy';
  if (gp === 'wild_west_1800s') return 'wild_west';
  if (gp === 'noir_pulp' || gp === 'lovecraft' || gp === 'noir_1920s') return 'noir_1920s';
  if (gp === 'ww2') return 'ww2';
  if (gp === 'scifi' || gp === 'scifi_hard') return 'scifi';
  return 'modern';
}

/**
 * Format a numeric base-currency amount into era-accurate currency notation.
 */
export function formatEraCurrency(amount, eraKey = 'modern', customCurrency = '') {
  const amt = Math.max(0, Number(amount) || 0);
  const era = ECONOMY_ERAS[eraKey] || ECONOMY_ERAS.modern;

  if (customCurrency && String(customCurrency).trim()) {
    const sym = String(customCurrency).trim();
    const formatted = amt >= 100 ? Math.round(amt).toLocaleString('en-US')
      : amt >= 10 ? (Math.round(amt * 10) / 10).toFixed(amt % 1 === 0 ? 0 : 1)
      : (Math.round(amt * 100) / 100).toFixed(2);
    return `${formatted} ${sym}`;
  }

  if (era.currencyStyle === 'lsd') {
    // 1£ = 20s = 240d
    if (amt < 0.75) return `${Math.max(0.25, Math.round(amt * 4) / 4)}d`;
    if (amt < 12) return `${Math.round(amt * 2) / 2}d`;
    const totalPence = Math.round(amt);
    const pounds = Math.floor(totalPence / 240);
    const remS = totalPence % 240;
    const shillings = Math.floor(remS / 12);
    const pence = remS % 12;
    const parts = [];
    if (pounds > 0) parts.push(`£${pounds.toLocaleString('en-US')}`);
    if (shillings > 0) parts.push(`${shillings}s`);
    if (pence > 0 && pounds < 10) parts.push(`${pence}d`);
    return parts.join(' ') || '1d';
  }

  if (era.currencyStyle === 'gsc') {
    // 1 gp = 10 sp = 100 cp
    const cpTotal = Math.max(1, Math.round(amt));
    if (cpTotal < 100) return `${cpTotal} cp`;
    if (cpTotal < 1000) {
      const sp = Math.floor(cpTotal / 100);
      const cp = cpTotal % 100;
      return cp > 0 && sp < 5 ? `${sp} sp ${cp} cp` : `${Math.round(cpTotal / 10) / 10} sp`;
    }
    const gp = cpTotal / 1000;
    if (gp >= 20) return `${Math.round(gp).toLocaleString('en-US')} gp`;
    const wholeGp = Math.floor(gp);
    const remSp = Math.round((cpTotal % 1000) / 100);
    return remSp > 0 ? `${wholeGp} gp ${remSp} sp` : `${wholeGp} gp`;
  }

  if (era.currencyStyle === 'credits') {
    const val = amt >= 50 ? Math.round(amt).toLocaleString('en-US') : (Math.round(amt * 10) / 10).toFixed(amt % 1 === 0 ? 0 : 1);
    return `${val} Cr`;
  }

  // Dollar styles ($0.25, $4.50, $1,250)
  if (amt >= 100) return `$${Math.round(amt).toLocaleString('en-US')}`;
  if (amt >= 10) return `$${(Math.round(amt * 2) / 2).toFixed(amt % 1 === 0 ? 0 : 2)}`;
  return `$${(Math.round(amt * 100) / 100).toFixed(2)}`;
}

/**
 * Format an item's price relative to an average person's Monthly Wage (`MW`, assuming 22 workdays / 176 hrs).
 */
export function formatWageReference(mwRatio) {
  const mw = Math.max(0, Number(mwRatio) || 0);
  if (mw <= 0) return '0% MW';
  const pct = mw * 100;
  const workHours = mw * 176;
  const workDays = mw * 22;

  if (mw >= 12) {
    const yrs = round2(mw / 12);
    return `${Math.round(mw * 10) / 10}× MW (~${yrs} yrs' wages)`;
  }
  if (mw >= 0.95) {
    const mo = Math.round(mw * 10) / 10;
    return `${mo}× MW (~${mo} mo wages)`;
  }
  if (workDays >= 1.0) {
    const d = Math.round(workDays * 10) / 10;
    return `${Math.round(pct * 10) / 10}% MW (~${d} days)`;
  }
  if (workHours >= 1.0) {
    const h = Math.round(workHours * 10) / 10;
    return `${Math.round(pct * 100) / 100}% MW (~${h} hrs)`;
  }
  const mins = Math.max(1, Math.round(workHours * 60));
  return `${Math.round(pct * 100) / 100}% MW (~${mins} min)`;
}

/**
 * Curated Era-Aware Benchmark Catalog.
 * `mw` maps economic bands (`premodern`, `industrial_1800s`, `interwar_ww2`, `modern`, `scifi`) to
 * realistic fractions/multiples of a common worker's Monthly Wage (`1.00 = 1 month's pay`).
 */
export const ECONOMY_CATALOG = Object.freeze([
  // --- 1. FOOD, DRINK & LODGING ---
  { id: 'eco_bread', category: 'food_lodging', name: 'Loaf of Bread / Basic Staples (1 day)', unit: 'day', weightKg: 0.6, eras: 'all', mw: { premodern: 0.012, industrial_1800s: 0.005, interwar_ww2: 0.003, modern: 0.0018, scifi: 0.0015 }, note: 'Simple bread, porridge, or mass-produced synth-ration.' },
  { id: 'eco_meal_common', category: 'food_lodging', name: 'Tavern / Diner Hot Meal', unit: 'meal', weightKg: 0.5, eras: 'all', mw: { premodern: 0.025, industrial_1800s: 0.012, interwar_ww2: 0.006, modern: 0.0045, scifi: 0.005 }, note: 'Stew & bread, diner plate, or station noodle bowl.' },
  { id: 'eco_meal_fine', category: 'food_lodging', name: 'Fine Restaurant / Noble Feast Meal', unit: 'meal', weightKg: 0.6, eras: 'all', mw: { premodern: 0.16, industrial_1800s: 0.06, interwar_ww2: 0.035, modern: 0.026, scifi: 0.035 }, note: 'Multi-course fresh meat/wine dining (hydroponic/real meat in Sci-Fi!).' },
  { id: 'eco_drink_ale', category: 'food_lodging', name: 'Mug of Ale / Beer / Coffee', unit: 'drink', weightKg: 0.4, eras: 'all', mw: { premodern: 0.008, industrial_1800s: 0.003, interwar_ww2: 0.002, modern: 0.0018, scifi: 0.002 }, note: 'Standard tavern pour or coffee.' },
  { id: 'eco_spirits', category: 'food_lodging', name: 'Bottle of Spirits / Wine / Whiskey', unit: 'bottle', weightKg: 1.1, eras: 'all', mw: { premodern: 0.08, industrial_1800s: 0.04, interwar_ww2: 0.028, modern: 0.009, scifi: 0.015 }, note: 'Decent bottle of whiskey, wine, or rum (prohibition multiplies in Noir!).' },
  { id: 'eco_rations_week', category: 'food_lodging', name: 'Trail Rations / MRE Pack (7 Days)', unit: '7-day pack', weightKg: 4.5, eras: 'all', mw: { premodern: 0.14, industrial_1800s: 0.07, interwar_ww2: 0.05, modern: 0.024, scifi: 0.022 }, note: 'Hardtack/jerky, canned field rations, or vacuum-sealed MREs (~17,500 kcal).' },
  { id: 'eco_water_clean', category: 'food_lodging', name: 'Purified Drinking Water (4 L Jug)', unit: '4 L', weightKg: 4.0, eras: 'all', mw: { premodern: 0.003, industrial_1800s: 0.001, interwar_ww2: 0.0005, modern: 0.0008, scifi: 0.0035 }, note: 'Cheap on Earth; priced as a real life-support commodity on orbital stations!' },
  { id: 'eco_lodging_cheap', category: 'food_lodging', name: 'Common Inn Floor / Flophouse / Capsule Berth', unit: 'night', weightKg: 0, eras: 'all', mw: { premodern: 0.018, industrial_1800s: 0.015, interwar_ww2: 0.012, modern: 0.018, scifi: 0.015 }, note: 'Shared hall, bunkhouse, budget hostel, or station sleeper pod.' },
  { id: 'eco_lodging_std', category: 'food_lodging', name: 'Private Inn Room / Standard Motel / Cabin', unit: 'night', weightKg: 0, eras: 'all', mw: { premodern: 0.065, industrial_1800s: 0.05, interwar_ww2: 0.035, modern: 0.035, scifi: 0.042 }, note: 'Lockable private room with washbasin or shower.' },
  { id: 'eco_lodging_lux', category: 'food_lodging', name: 'Luxury Hotel Suite / High-Spire Quarters', unit: 'night', weightKg: 0, eras: 'all', mw: { premodern: 0.35, industrial_1800s: 0.20, interwar_ww2: 0.14, modern: 0.13, scifi: 0.18 }, note: 'High-status suites, attendants, and private security.' },
  { id: 'eco_rent_month', category: 'food_lodging', name: 'Modest Apartment / Cottage Rent', unit: 'month', weightKg: 0, eras: 'all', mw: { premodern: 0.22, industrial_1800s: 0.25, interwar_ww2: 0.28, modern: 0.38, scifi: 0.36 }, note: 'Typical working-class monthly housing rent.' },

  // --- 2. CLOTHING, GROOMING & HYGIENE (coupled to appearance.js) ---
  { id: 'eco_cloth_rags', category: 'clothing_hygiene', name: 'Tattered / Secondhand Peasant Clothes', unit: 'outfit', weightKg: 1.4, eras: 'all', mw: { premodern: 0.18, industrial_1800s: 0.07, interwar_ww2: 0.03, modern: 0.006, scifi: 0.008 }, note: 'Matches Outfit Style: Ragged / Tattered.' },
  { id: 'eco_cloth_work', category: 'clothing_hygiene', name: 'Sturdy Work / Field Attire & Boots', unit: 'outfit', weightKg: 2.8, eras: 'all', mw: { premodern: 0.65, industrial_1800s: 0.28, interwar_ww2: 0.14, modern: 0.055, scifi: 0.06 }, note: 'Matches Outfit Style: Work / Field / Tactical Utility.' },
  { id: 'eco_cloth_formal', category: 'clothing_hygiene', name: 'Business Suit / Burgher Wool Attire', unit: 'outfit', weightKg: 2.0, eras: 'all', mw: { premodern: 2.2, industrial_1800s: 0.75, interwar_ww2: 0.38, modern: 0.16, scifi: 0.18 }, note: 'Matches Outfit Style: Business / Formal.' },
  { id: 'eco_cloth_luxury', category: 'clothing_hygiene', name: 'Tailored Noble / Bespoke Designer Outfit', unit: 'outfit', weightKg: 2.2, eras: 'all', mw: { premodern: 12.0, industrial_1800s: 3.0, interwar_ww2: 1.6, modern: 0.85, scifi: 1.1 }, note: 'Matches Outfit Style: Luxury / Tailored (+Social leverage).' },
  { id: 'eco_cloth_winter', category: 'clothing_hygiene', name: 'Heavy Winter Coat / Insulated Parka / Furs', unit: 'coat', weightKg: 3.0, eras: 'all', mw: { premodern: 1.8, industrial_1800s: 0.55, interwar_ww2: 0.28, modern: 0.08, scifi: 0.10 }, note: 'Essential thermal protection below freezing (Survival / Shelter).' },
  { id: 'eco_hygiene_kit', category: 'clothing_hygiene', name: 'Soap, Razor, Brush & Field Grooming Kit', unit: 'kit', weightKg: 0.4, eras: 'all', mw: { premodern: 0.09, industrial_1800s: 0.035, interwar_ww2: 0.015, modern: 0.005, scifi: 0.006 }, note: 'Restores Hygiene % cleanly in the field.' },
  { id: 'eco_bath_barber', category: 'clothing_hygiene', name: 'Hot Bath, Barber Shave & Laundry Service', unit: 'visit', weightKg: 0, eras: 'all', mw: { premodern: 0.025, industrial_1800s: 0.018, interwar_ww2: 0.012, modern: 0.012, scifi: 0.014 }, note: 'Scrubs bloodstains & restores Hygiene to 100%.' },

  // --- 3. MEDICAL CARE, DRUGS & SURGERY ---
  { id: 'eco_med_bandages', category: 'medical', name: 'Clean Linen Bandages / Gauze Roll', unit: 'pack', weightKg: 0.25, eras: 'all', mw: { premodern: 0.04, industrial_1800s: 0.015, interwar_ww2: 0.008, modern: 0.004, scifi: 0.004 }, note: 'Basic field wound wrapping.' },
  { id: 'eco_med_ifak', category: 'medical', name: 'Apothecary Satchel / Field IFAK Trauma Kit', unit: 'kit', weightKg: 0.9, eras: 'all', mw: { premodern: 0.85, industrial_1800s: 0.35, interwar_ww2: 0.16, modern: 0.045, scifi: 0.075 }, note: 'Tourniquet, hemostatic gauze, chest seal, antiseptics (or medieval herbs/sutures).' },
  { id: 'eco_med_antibiotics', category: 'medical', name: 'Antiseptic / Broad-Spectrum Antibiotics Course', unit: 'course', weightKg: 0.1, eras: ['ww2', 'modern', 'scifi'], mw: { interwar_ww2: 0.18, modern: 0.015, scifi: 0.02 }, note: 'Treats bacterial wound sepsis & systemic infection.' },
  { id: 'eco_med_visit', category: 'medical', name: 'Barber-Surgeon / Physician Clinic Visit', unit: 'visit', weightKg: 0, eras: 'all', mw: { premodern: 0.20, industrial_1800s: 0.10, interwar_ww2: 0.06, modern: 0.065, scifi: 0.07 }, note: 'Stitching lacerations, setting bones, or diagnosing illness.' },
  { id: 'eco_med_surgery', category: 'medical', name: 'Major Trauma Surgery (Hospital / OR / AutoDoc)', unit: 'procedure', weightKg: 0, eras: 'all', mw: { premodern: 1.5, industrial_1800s: 1.8, interwar_ww2: 1.6, modern: 4.5, scifi: 2.2 }, note: 'Laparotomy, bullet extraction, or arterial repair (uninsured baseline).' },
  { id: 'eco_med_biogel', category: 'medical', name: 'Sci-Fi Trauma Biogel / Nanite Stabilizer Injector', unit: 'dose', weightKg: 0.2, eras: ['scifi'], mw: { scifi: 0.15 }, note: 'Rapid battlefield hemostasis & tissue stabilization.' },
  { id: 'eco_med_cyberware', category: 'medical', name: 'Cyberware Implant + Surgical Installation', unit: 'implant', weightKg: 0.5, eras: ['scifi'], mw: { scifi: 4.0 }, note: 'Reflex booster, cybereye optics, pain editor, or subdermal weave.' },

  // --- 4. TOOLS, FIELDCRAFT & TECH GEAR ---
  { id: 'eco_tool_rope', category: 'tools_gear', name: '30 m Hemp / Dynamic Climbing Rope', unit: '30 m coil', weightKg: 2.4, eras: 'all', mw: { premodern: 0.25, industrial_1800s: 0.12, interwar_ww2: 0.08, modern: 0.038, scifi: 0.035 }, note: 'Climbing, rappelling, hauling, and rigging.' },
  { id: 'eco_tool_tent', category: 'tools_gear', name: '2-Person Canvas / Alpine Tent & Bedroll', unit: 'set', weightKg: 3.4, eras: 'all', mw: { premodern: 1.2, industrial_1800s: 0.45, interwar_ww2: 0.22, modern: 0.075, scifi: 0.08 }, note: 'Weatherproof shelter & ground insulation.' },
  { id: 'eco_tool_light', category: 'tools_gear', name: 'Oil Lantern / Tactical LED Flashlight', unit: 'unit', weightKg: 0.35, eras: 'all', mw: { premodern: 0.22, industrial_1800s: 0.06, interwar_ww2: 0.025, modern: 0.015, scifi: 0.012 }, note: 'Essential night navigation & close-quarters illumination.' },
  { id: 'eco_tool_locks', category: 'tools_gear', name: 'Lockpick Roll / Tension Wrench & Bypass Kit', unit: 'kit', weightKg: 0.3, eras: 'all', mw: { premodern: 0.75, industrial_1800s: 0.25, interwar_ww2: 0.14, modern: 0.032, scifi: 0.08 }, note: 'Precision picks or electronic bypass shim kit.' },
  { id: 'eco_tool_optics', category: 'tools_gear', name: 'Field Binoculars / Brass Spyglass', unit: 'unit', weightKg: 0.75, eras: 'all', mw: { premodern: 4.5, industrial_1800s: 0.65, interwar_ww2: 0.35, modern: 0.08, scifi: 0.09 }, note: 'Long-range reconnaissance & spotting.' },
  { id: 'eco_tool_radio', category: 'tools_gear', name: 'Encrypted Tactical Handheld Radio / Comms', unit: 'unit', weightKg: 0.65, eras: ['ww2', 'modern', 'scifi'], mw: { interwar_ww2: 1.4, modern: 0.22, scifi: 0.10 }, note: 'Squad VHF/UHF radio or encrypted orbital transceiver.' },
  { id: 'eco_tool_nvg', category: 'tools_gear', name: 'Gen-3 Night Vision / Thermal Monocular', unit: 'unit', weightKg: 0.55, eras: ['modern', 'scifi'], mw: { modern: 1.15, scifi: 0.45 }, note: 'Image intensifier or LWIR thermal scope.' },
  { id: 'eco_tool_cyberdeck', category: 'tools_gear', name: 'Field Laptop / Signal Analyzer / Cyberdeck', unit: 'unit', weightKg: 1.8, eras: ['modern', 'scifi'], mw: { modern: 0.45, scifi: 0.65 }, note: 'Hacking, SDR signal analysis, and hash cracking rig.' },
  { id: 'eco_tool_scuba', category: 'tools_gear', name: 'Open-Circuit SCUBA Rig (Tank, Reg, BCD, Fins)', unit: 'full rig', weightKg: 18.0, eras: ['modern', 'scifi'], mw: { modern: 0.58, scifi: 0.42 }, note: 'Standard compressed-air diving setup (CCR costs ~3×).' },
  { id: 'eco_tool_chute', category: 'tools_gear', name: 'Ram-Air Parachute / HALO Main + Reserve Rig', unit: 'rig', weightKg: 12.0, eras: ['ww2', 'modern', 'scifi'], mw: { interwar_ww2: 1.8, modern: 1.65, scifi: 1.2 }, note: 'Steerable canopy, harness, reserve & altimeter.' },
  { id: 'eco_tool_c4', category: 'tools_gear', name: 'Demolition Explosive (1 kg C-4 / TNT / Dynamite + Caps)', unit: '1 kg', weightKg: 1.1, eras: ['wild_west', 'noir_1920s', 'ww2', 'modern', 'scifi'], mw: { industrial_1800s: 0.08, interwar_ww2: 0.05, modern: 0.09, scifi: 0.08 }, note: 'Commercial dynamite or restricted military C-4 (Black Market scales up!).' },
  { id: 'eco_tool_eva', category: 'tools_gear', name: 'Vacuum-Rated EVA Spacesuit & SAFER Thruster Pack', unit: 'suit', weightKg: 58.0, eras: ['scifi'], mw: { scifi: 6.5 }, note: 'Pressurized hard-torso or MCP biosuit with O₂/CO₂ scrubber & Δv pack.' },

  // --- 5. ANIMALS, VEHICLES & TRANSPORT ---
  { id: 'eco_trans_mule', category: 'transport', name: 'Pack Mule / Donkey & Panniers', unit: 'animal', weightKg: 0, eras: ['medieval', 'fantasy', 'wild_west'], mw: { premodern: 3.5, industrial_1800s: 1.8 }, note: 'Surefooted pack animal capable of ~90 kg load.' },
  { id: 'eco_trans_horse', category: 'transport', name: 'Riding Horse, Bridle & Saddle', unit: 'animal', weightKg: 0, eras: ['medieval', 'fantasy', 'wild_west', 'noir_1920s', 'modern'], mw: { premodern: 10.0, industrial_1800s: 2.8, interwar_ww2: 1.6, modern: 1.5 }, note: 'Trail-broke riding mount with saddle and tack.' },
  { id: 'eco_trans_warhorse', category: 'transport', name: 'Trained Destrier / Gun-Broke Cavalry Warhorse', unit: 'animal', weightKg: 0, eras: ['medieval', 'fantasy', 'wild_west'], mw: { premodern: 45.0, industrial_1800s: 6.5 }, note: 'Conditioned against steel, smoke, and gunfire — massive status symbol in medieval eras!' },
  { id: 'eco_trans_k9', category: 'transport', name: 'Trained Working K9 / Guard Hound', unit: 'animal', weightKg: 0, eras: 'all', mw: { premodern: 2.0, industrial_1800s: 0.85, interwar_ww2: 0.75, modern: 1.8, scifi: 1.4 }, note: 'Obedient tracking, patrol, or bite-hold working dog.' },
  { id: 'eco_trans_ticket', category: 'transport', name: 'Regional Coach / Rail / Economy Flight Ticket', unit: 'ticket', weightKg: 0, eras: 'all', mw: { premodern: 0.25, industrial_1800s: 0.22, interwar_ww2: 0.14, modern: 0.085, scifi: 0.15 }, note: 'Inter-city passenger transit (~300–800 km).' },
  { id: 'eco_trans_car_used', category: 'transport', name: 'Used Civilian Car / Wagon / Ground Rover', unit: 'vehicle', weightKg: 0, eras: ['wild_west', 'noir_1920s', 'ww2', 'modern', 'scifi'], mw: { industrial_1800s: 3.5, interwar_ww2: 2.8, modern: 2.6, scifi: 3.2 }, note: 'Reliable everyday wagon, used sedan, or colony rover.' },
  { id: 'eco_trans_truck_new', category: 'transport', name: 'New 4×4 Pickup / Tactical Utility Truck', unit: 'vehicle', weightKg: 0, eras: ['noir_1920s', 'ww2', 'modern', 'scifi'], mw: { interwar_ww2: 7.5, modern: 11.5, scifi: 10.0 }, note: 'Heavy off-road 4×4 truck or armored utility rig.' },
  { id: 'eco_trans_orbital', category: 'transport', name: 'Low-Orbit Shuttle Passage (1 Seat + 40 kg Gear)', unit: 'seat', weightKg: 0, eras: ['scifi'], mw: { scifi: 1.6 }, note: 'Surface-to-orbit commercial shuttle ticket.' },
  { id: 'eco_trans_fuel', category: 'transport', name: 'Full Fuel Tank (60 L) / 1 Week Horse Stabling & Feed', unit: 'refill', weightKg: 0, eras: 'all', mw: { premodern: 0.18, industrial_1800s: 0.12, interwar_ww2: 0.04, modern: 0.018, scifi: 0.04 }, note: 'Stabling/oats for a horse or a full fuel/charge fill-up.' },

  // --- 6. SERVICES, HIRELINGS, BRIBES & WAGES ---
  { id: 'eco_srv_laborer', category: 'services_wages', name: 'Unskilled Laborer / Porter Wage', unit: 'day', weightKg: 0, eras: 'all', mw: { premodern: 0.045, industrial_1800s: 0.045, interwar_ww2: 0.045, modern: 0.045, scifi: 0.045 }, note: 'Exact 1-day baseline reference (1/22 of Monthly Wage).' },
  { id: 'eco_srv_artisan', category: 'services_wages', name: 'Skilled Artisan / Mechanic / Technician Wage', unit: 'day', weightKg: 0, eras: 'all', mw: { premodern: 0.095, industrial_1800s: 0.10, interwar_ww2: 0.085, modern: 0.085, scifi: 0.095 }, note: 'Blacksmith, auto mechanic, electrician, or shipwright.' },
  { id: 'eco_srv_guard_day', category: 'services_wages', name: 'Armed Guard / Mercenary / Bodyguard', unit: 'day', weightKg: 0, eras: 'all', mw: { premodern: 0.11, industrial_1800s: 0.12, interwar_ww2: 0.11, modern: 0.12, scifi: 0.14 }, note: 'Daily hazard pay for a competent armed escort.' },
  { id: 'eco_srv_merc_mo', category: 'services_wages', name: 'Professional Soldier / Mercenary Retainer', unit: 'month', weightKg: 0, eras: 'all', mw: { premodern: 2.2, industrial_1800s: 1.5, interwar_ww2: 1.4, modern: 1.85, scifi: 2.4 }, note: 'Full monthly contract (excluding heavy casualties/loot share).' },
  { id: 'eco_srv_guide', category: 'services_wages', name: 'Local Wilderness Guide / Tracker', unit: 'day', weightKg: 0, eras: 'all', mw: { premodern: 0.10, industrial_1800s: 0.11, interwar_ww2: 0.10, modern: 0.09, scifi: 0.11 }, note: 'Knows local terrain, hazards, and safe routes.' },
  { id: 'eco_srv_bribe_petty', category: 'services_wages', name: 'Petty Bribe (Gate Guard / Clerk / Bouncer)', unit: 'bribe', weightKg: 0, eras: 'all', mw: { premodern: 0.15, industrial_1800s: 0.15, interwar_ww2: 0.12, modern: 0.06, scifi: 0.08 }, note: 'Look the other way on a minor infraction or rumor.' },
  { id: 'eco_srv_bribe_major', category: 'services_wages', name: 'Major Bribe (Customs Officer / Detective / Official)', unit: 'bribe', weightKg: 0, eras: 'all', mw: { premodern: 2.5, industrial_1800s: 2.0, interwar_ww2: 1.8, modern: 1.4, scifi: 1.8 }, note: 'Risking career/prison — scales sharply with official rank.' },
  { id: 'eco_srv_forged_id', category: 'services_wages', name: 'Forged Travel Papers / Fake Passport / Biometric ID', unit: 'document', weightKg: 0.05, eras: 'all', mw: { premodern: 1.2, industrial_1800s: 0.85, interwar_ww2: 0.9, modern: 0.75, scifi: 1.4 }, note: 'Quality forgery able to pass routine inspection.' },
  { id: 'eco_srv_safehouse', category: 'services_wages', name: 'No-Questions-Asked Safe House Rental', unit: 'week', weightKg: 0, eras: 'all', mw: { premodern: 0.45, industrial_1800s: 0.40, interwar_ww2: 0.42, modern: 0.45, scifi: 0.55 }, note: 'Cash/untraceable bolthole off the grid.' }
]);

/**
 * Estimate a realistic Monthly-Wage fraction (`mw`) for any live DB weapon, ammo box, melee weapon,
 * shield, armor, or explosive based on its physical properties & era band.
 */
export function estimateDbGearWageFraction(kind, item, eraKey = 'modern') {
  const band = (ECONOMY_ERAS[eraKey] || ECONOMY_ERAS.modern).band;
  const isPremod = band === 'premodern';
  const name = String(item?.name || item?.label || '');

  if (kind === 'weapons') {
    const cat = item?.weaponCategory || 'firearm';
    if (cat === 'bow' || cat === 'crossbow') {
      const isCross = cat === 'crossbow';
      return isPremod ? (isCross ? 2.4 : 0.75) : (isCross ? 0.22 : 0.16);
    }
    if (cat === 'launcher') return band === 'modern' || band === 'scifi' ? 0.95 : 2.2;
    if (item?.energyWeaponType && item.energyWeaponType !== 'none') return 2.4;
    if (item?.isBlackPowder) return band === 'industrial_1800s' ? 0.65 : (isPremod ? 4.5 : 0.25);
    const isAuto = (Number(item?.cyclicRpm) || 0) >= 350;
    const isSniper = /sniper|m2010|m110|svd|50\s*bmg|barrett/i.test(name) || (Number(item?.accuracyMoa) || 3) <= 1.1;
    const isPistol = item?.hands === 1 || (Number.isFinite(item?.barrelLengthMm) && item.barrelLengthMm <= 185);
    const isShotgun = item?.barrelTwistInches === 0 || /12ga|shotgun|870|benelli|saiga/i.test(name);
    if (band === 'industrial_1800s') return isPistol ? 0.50 : 0.85;
    if (band === 'interwar_ww2') return isAuto ? 1.4 : (isPistol ? 0.35 : 0.55);
    if (band === 'scifi') return isSniper ? 1.35 : (isPistol ? 0.25 : 0.55);
    // Modern baseline (~$3,800 MW: pistol ~$600 = 0.16 MW, shotgun ~$750 = 0.20, carbine ~$1,300 = 0.34, DMR/sniper ~$3,600 = 0.95)
    if (isSniper) return 0.95;
    if (isPistol) return 0.16;
    if (isShotgun) return 0.20;
    return isAuto ? 0.42 : 0.32;
  }

  if (kind === 'ammo') {
    const isArrow = item?.dragModel === 'ARROW' || ['Broadhead', 'Bodkin', 'FieldPoint'].includes(item?.bulletType);
    if (isArrow) return isPremod ? 0.10 : 0.025; // Quiver of 12 arrows
    if (item?.energyWeaponType && item.energyWeaponType !== 'none') return 0.045; // Power cell
    const isHeavy = (Number(item?.massGrains) || 0) >= 200 || /338|300\s*win|50\s*bmg|7\.62x51|308/i.test(name);
    const isPistol = item?.propellantClass === 'fast_pistol';
    if (band === 'industrial_1800s') return 0.032; // Box of 20/50
    if (band === 'interwar_ww2') return isPistol ? 0.014 : 0.022;
    return isHeavy ? 0.014 : (isPistol ? 0.0055 : 0.0085); // Box of 20 rds modern (~$18–$55)
  }

  if (kind === 'meleeWeapons') {
    const mass = Number(item?.massKg) || 0.5;
    if (/longsword|katana|rapier|sabre|saber|greatsword|claymore|sword/i.test(name)) {
      return isPremod ? 3.2 : (band === 'industrial_1800s' ? 0.55 : 0.14);
    }
    if (/halberd|poleaxe|spear|lance|axe|mace|warhammer/i.test(name)) {
      return isPremod ? 0.95 : 0.06;
    }
    if (/knife|dagger|bowie|machete|bayonet|baton/i.test(name)) {
      return isPremod ? 0.25 : (band === 'industrial_1800s' ? 0.08 : 0.028);
    }
    return isPremod ? Math.max(0.12, mass * 0.8) : Math.max(0.015, mass * 0.04);
  }

  if (kind === 'shields') {
    const mass = Number(item?.massKg) || 3.0;
    if (/ballistic|riot|tactical|iiia/i.test(name)) return 0.55;
    return isPremod ? clamp(0.45 + mass * 0.18, 0.45, 2.2) : 0.12;
  }

  if (kind === 'armors') {
    const mass = Number(item?.massKg) || 3.0;
    const isHelmet = item?.slot === 'helmet';
    if (/plate|cuirass|hauberk|mail|brigandine/i.test(name) || item?.era === 'medieval') {
      if (isHelmet) return isPremod ? 3.5 : 0.25;
      return isPremod ? clamp(mass * 0.85, 3.0, 24.0) : 0.65;
    }
    if (/gambeson|leather/i.test(name)) return isPremod ? 1.1 : 0.09;
    if (/exo|power|composite/i.test(name)) return 3.2;
    if (isHelmet) return 0.18;
    // Modern body armor (IIIA soft ~$700 = 0.18 MW, Level IV plates + carrier ~$1,600 = 0.42 MW)
    return mass >= 6 ? 0.42 : 0.20;
  }

  if (kind === 'explosives') {
    if (/molotov/i.test(name)) return 0.004;
    if (item?.category === 'smoke') return 0.022;
    return band === 'interwar_ww2' ? 0.05 : 0.065;
  }

  return 0.10;
}

export function buildLiveDbPriceEntries(db, eraKey = 'modern') {
  if (!db) return [];
  const entries = [];
  (db.weapons || []).forEach((w) => {
    entries.push({
      id: `db_wpn_${w.id}`,
      category: 'weapons_armor',
      name: w.name,
      unit: 'weapon',
      weightKg: Number(w.massKg) || 2.5,
      source: 'DB Firearm',
      mwVal: estimateDbGearWageFraction('weapons', w, eraKey),
      note: `${w.weaponCategory || 'firearm'} • ${(Number(w.massKg) || 0).toFixed(2)} kg (from active database)`
    });
  });
  (db.ammo || []).forEach((a) => {
    const isArrow = a.dragModel === 'ARROW' || ['Broadhead', 'Bodkin', 'FieldPoint'].includes(a.bulletType);
    entries.push({
      id: `db_ammo_${a.id}`,
      category: 'weapons_armor',
      name: `${a.name} (${isArrow ? '12 Arrows' : 'Box of 20'})`,
      unit: isArrow ? '12 pcs' : '20 rds',
      weightKg: isArrow ? 0.45 : 0.32,
      source: 'DB Ammo',
      mwVal: estimateDbGearWageFraction('ammo', a, eraKey),
      note: `${a.bulletType || 'FMJ'} • ${a.massGrains || 0} gr (from active database)`
    });
  });
  (db.meleeWeapons || []).filter((m) => m.id !== 'mwpn_unarmed' && m.era !== 'natural').forEach((m) => {
    entries.push({
      id: `db_mw_${m.id}`,
      category: 'weapons_armor',
      name: m.name,
      unit: 'weapon',
      weightKg: Number(m.massKg) || 0.8,
      source: 'DB Melee',
      mwVal: estimateDbGearWageFraction('meleeWeapons', m, eraKey),
      note: `${m.grip || '1h'} • ${(Number(m.massKg) || 0).toFixed(2)} kg (from active database)`
    });
  });
  (db.shields || []).filter((s) => s.id !== 'shd_none').forEach((s) => {
    entries.push({
      id: `db_shd_${s.id}`,
      category: 'weapons_armor',
      name: s.name,
      unit: 'shield',
      weightKg: Number(s.massKg) || 3.2,
      source: 'DB Shield',
      mwVal: estimateDbGearWageFraction('shields', s, eraKey),
      note: `${(Number(s.massKg) || 0).toFixed(1)} kg (from active database)`
    });
  });
  const armorList = Array.isArray(db.armors) && db.armors.length > 0
    ? db.armors
    : [
        ...Object.entries(BODY_ARMOR_PRESETS).filter(([k]) => k !== 'none').map(([id, v]) => Object.assign({ id, slot: 'body' }, v)),
        ...Object.entries(HELMET_PRESETS).filter(([k]) => k !== 'none').map(([id, v]) => Object.assign({ id, slot: 'helmet' }, v))
      ];
  armorList.filter((a) => a && a.id !== 'none' && Number(a.massKg) > 0).forEach((a) => {
    entries.push({
      id: `db_arm_${a.id}`,
      category: 'weapons_armor',
      name: a.label || a.name,
      unit: a.slot === 'helmet' ? 'helmet' : 'armor',
      weightKg: Number(a.massKg) || 3.0,
      source: 'DB Armor',
      mwVal: estimateDbGearWageFraction('armors', a, eraKey),
      note: `${a.slot === 'helmet' ? 'Helmet' : 'Body Armor'} • ${(Number(a.massKg) || 0).toFixed(1)} kg (from active database)`
    });
  });
  (db.explosives || []).forEach((e) => {
    entries.push({
      id: `db_exp_${e.id}`,
      category: 'weapons_armor',
      name: e.name,
      unit: 'unit',
      weightKg: round2((Number(e.totalMassG) || 400) / 1000),
      source: 'DB Ordnance',
      mwVal: estimateDbGearWageFraction('explosives', e, eraKey),
      note: `${e.category || 'frag'} • ${e.totalMassG || 400} g (from active database)`
    });
  });
  return entries;
}

export function createDefaultEconomyState(settings = null) {
  return {
    eraKey: resolveEconomyEraFromSettings(settings),
    syncWithSettings: true,
    marketKey: 'standard_city',
    qualityKey: 'standard',
    categoryFilter: 'all',
    searchQuery: '',
    includeDbGear: true,
    customCurrency: '',
    customMonthlyWage: null,
    customItems: [],
    cart: []
  };
}

export function normalizeEconomyState(raw, settings = null) {
  const def = createDefaultEconomyState(settings);
  if (!raw || typeof raw !== 'object') return def;
  const pick = (k, map, fb) => (map[k] ? k : fb);
  const syncWithSettings = raw.syncWithSettings !== undefined ? Boolean(raw.syncWithSettings) : def.syncWithSettings;
  const eraKey = syncWithSettings && settings
    ? resolveEconomyEraFromSettings(settings)
    : pick(raw.eraKey, ECONOMY_ERAS, def.eraKey);

  const customWageNum = raw.customMonthlyWage !== null && raw.customMonthlyWage !== '' && Number.isFinite(Number(raw.customMonthlyWage)) && Number(raw.customMonthlyWage) > 0
    ? Number(raw.customMonthlyWage)
    : null;

  const customItems = Array.isArray(raw.customItems)
    ? raw.customItems.filter((it) => it && it.name).map((it, idx) => ({
        id: String(it.id || `eco_cust_${idx + 1}`),
        category: ECONOMY_CATEGORIES[it.category] && it.category !== 'all' ? it.category : 'tools_gear',
        name: String(it.name).trim().slice(0, 96),
        unit: String(it.unit || 'unit').trim().slice(0, 24),
        weightKg: Math.max(0, round2(Number(it.weightKg) || 0)),
        mwVal: clamp(Number(it.mwVal) || 0.05, 0.0001, 500),
        note: String(it.note || 'Custom entry').trim().slice(0, 180),
        isCustom: true
      }))
    : [];

  const cart = Array.isArray(raw.cart)
    ? raw.cart.filter((c) => c && c.name && Number(c.qty) > 0).map((c) => ({
        id: String(c.id),
        name: String(c.name),
        category: String(c.category || 'tools_gear'),
        unit: String(c.unit || 'unit'),
        weightKg: Math.max(0, round2(Number(c.weightKg) || 0)),
        unitMw: Math.max(0, Number(c.unitMw) || 0),
        qty: Math.max(1, Math.round(Number(c.qty) || 1))
      }))
    : [];

  return {
    eraKey,
    syncWithSettings,
    marketKey: pick(raw.marketKey, ECONOMY_MARKETS, def.marketKey),
    qualityKey: pick(raw.qualityKey, ECONOMY_QUALITIES, def.qualityKey),
    categoryFilter: pick(raw.categoryFilter, ECONOMY_CATEGORIES, def.categoryFilter),
    searchQuery: String(raw.searchQuery || '').slice(0, 80),
    includeDbGear: raw.includeDbGear !== false,
    customCurrency: String(raw.customCurrency || '').trim().slice(0, 20),
    customMonthlyWage: customWageNum,
    customItems,
    cart
  };
}

/**
 * Evaluate the complete filtered, era-priced, wage-indexed catalog + shopping cart totals.
 */
export function evaluateEconomyCatalog(rawState, db = null, settings = null) {
  const s = normalizeEconomyState(rawState, settings);
  const era = ECONOMY_ERAS[s.eraKey];
  const market = ECONOMY_MARKETS[s.marketKey];
  const qual = ECONOMY_QUALITIES[s.qualityKey];
  const effectiveMonthlyWage = s.customMonthlyWage || era.monthlyWageBase;
  const band = era.band;
  const q = s.searchQuery.trim().toLowerCase();

  const resolveMw = (item) => {
    if (Number.isFinite(item.mwVal)) return item.mwVal;
    const m = item.mw || {};
    return m[band] ?? m.modern ?? m.premodern ?? 0.05;
  };

  const priceRow = (rawItem) => {
    const baseMw = resolveMw(rawItem);
    const marketMult = market.mults[rawItem.category] ?? 1.0;
    // Wages & rent aren't scaled by item "quality" as steeply as gear, while goods scale cleanly
    const qualMult = rawItem.category === 'services_wages' ? (0.6 + 0.4 * qual.mult) : qual.mult;
    const effMw = baseMw * marketMult * qualMult;
    const rawAmount = effMw * effectiveMonthlyWage;
    return {
      id: rawItem.id,
      category: rawItem.category,
      categoryLabel: ECONOMY_CATEGORIES[rawItem.category]?.label || rawItem.category,
      name: rawItem.name,
      unit: rawItem.unit || 'unit',
      weightKg: Number(rawItem.weightKg) || 0,
      source: rawItem.source || (rawItem.isCustom ? 'Custom' : 'Benchmark'),
      isCustom: Boolean(rawItem.isCustom),
      note: rawItem.note || '',
      effMw,
      rawAmount,
      priceFormatted: formatEraCurrency(rawAmount, s.eraKey, s.customCurrency),
      wageRefLabel: formatWageReference(effMw)
    };
  };

  const combined = [];
  ECONOMY_CATALOG.forEach((it) => {
    if (it.eras !== 'all' && Array.isArray(it.eras) && !it.eras.includes(s.eraKey)) return;
    combined.push(priceRow(it));
  });
  if (s.includeDbGear && db) {
    buildLiveDbPriceEntries(db, s.eraKey).forEach((it) => combined.push(priceRow(it)));
  }
  s.customItems.forEach((it) => combined.push(priceRow(it)));

  const filtered = combined.filter((row) => {
    if (s.categoryFilter !== 'all' && row.category !== s.categoryFilter) return false;
    if (q) {
      const hay = `${row.name} ${row.note} ${row.source} ${row.categoryLabel}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  // Shopping Cart totals
  let cartTotalMw = 0;
  let cartTotalWeightKg = 0;
  const cartRows = s.cart.map((c) => {
    const lineMw = c.unitMw * c.qty;
    const lineAmt = lineMw * effectiveMonthlyWage;
    cartTotalMw += lineMw;
    cartTotalWeightKg += (c.weightKg || 0) * c.qty;
    return Object.assign({}, c, {
      lineMw,
      lineAmt,
      linePriceFormatted: formatEraCurrency(lineAmt, s.eraKey, s.customCurrency),
      lineWageRef: formatWageReference(lineMw)
    });
  });

  const cartTotalAmt = cartTotalMw * effectiveMonthlyWage;
  return {
    state: s,
    era,
    market,
    quality: qual,
    effectiveMonthlyWage,
    unitLabel: s.customCurrency || era.unitLabel,
    monthlyWageFormatted: formatEraCurrency(effectiveMonthlyWage, s.eraKey, s.customCurrency),
    skilledWageFormatted: formatEraCurrency(effectiveMonthlyWage * era.skilledWageMult, s.eraKey, s.customCurrency),
    dayWageFormatted: formatEraCurrency(effectiveMonthlyWage / 22, s.eraKey, s.customCurrency),
    totalItemsCount: combined.length,
    rows: filtered,
    cartRows,
    cartTotalMw,
    cartTotalAmt,
    cartTotalFormatted: formatEraCurrency(cartTotalAmt, s.eraKey, s.customCurrency),
    cartTotalWageRef: formatWageReference(cartTotalMw),
    cartTotalWeightKg: round2(cartTotalWeightKg)
  };
}
