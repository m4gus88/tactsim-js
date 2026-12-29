# tactsim-js — Project Context & Engineering Guidelines

## Project Overview
`tactsim-js` is a deterministic, physics-driven Game Master (GM) workbench for running realistic tactical tabletop RPGs (inspired by *Phoenix Command* and *GURPS*). It replaces traditional abstractions and hit-point pools with continuous real-time action timelines and end-to-end internal, external, and terminal ballistics simulation.

## Tech Stack & Strict Architectural Rules
* **Zero Build Step:** Pure vanilla HTML5, CSS3, and modular ES2022+ JavaScript (`<script type="module">`). Do not introduce npm bundlers, React, TypeScript, or external runtime dependencies.
* **Offline-First & Portable:** All state persists in `localStorage` (`ballistica_ttrpg_db_v1`, migrated via `schemaVersion` in `normalizeDatabase()`) with full JSON export/import and **Reset Defaults** support so the app runs cleanly on static hosting or any local HTTP server.
* **Zero HTML Strings in JavaScript:**
  * UI layouts live in `partials/*.html` and are mounted asynchronously at startup by `js/loader.js`.
  * Repeated UI elements (combatant cards, swimlane rows, action chips, Data Manager forms, tissue layer rows) live inside native `<template>` tags in the HTML partials. `js/ui.js` clones them via `tpl.content.cloneNode(true)` and populates text/values via DOM APIs—never concatenate HTML strings inside `.js` files.
  * Target silhouettes live as standalone `.svg` files in `assets/silhouettes/` with SVG data attributes driving both hit detection and terminal tissue depth/anatomy—never hardcode target hitboxes or organ depth tables in `.js`.

## Directory Structure
```text
tactsim-js/
├── index.html                    # Slim layout shell + top clock bar + partial mount points
├── GEMINI.md                     # Project context, SVG contract & engineering guidelines
├── README.md                     # Slim project overview, Quick Start & links to docs/guides/*
├── TECHNICAL.md                  # Technical reference index linking to docs/technical/*
├── player.html                   # Dedicated second-screen Player Map display (2D Tactical & Vehicle Chase views)
├── docs/
│   ├── guides/                   # Modular GM How-To guides (map-and-timeline, ballistics-and-explosives, melee-and-grappling, vehicles-and-chases, medical-and-environment, skill-solvers, skills-and-progression)
│   └── technical/                # Modular math & physics reference pages (core-and-stats, ballistics, explosives-and-burns, melee-and-grappling, vehicles, medical-and-visibility, skill-solvers)
├── partials/
│   ├── map.html                  # Main 2D overhead 1m-grid tactical map + token bar
│   ├── tracker.html              # Hideable Combatant Tracker right-dock panel + card template
│   ├── ballistics.html           # Ranged Workbench (Full / Direct / Explosive), Readout & Terminal panel
│   ├── melee.html                # Dedicated Melee & Close-Quarters Grappling dock panel (Standing Exchange & Clinch/Ground)
│   ├── timeline.html             # Collapsible Action Timeline drawer + swimlane/chip templates
│   └── modals/                   # Modular modal partials + skills/ standalone skill-solver modals + form <template>s
│       ├── data-manager.html     # Full-screen Data Manager workbench (Character Sheet, Gear Jump Links, Target/Vehicle Types, AI Autofill & global Delete All Data) & entity form <template>s
│       ├── char-generator.html   # Realistic Character Generator modal (Gaussian bell-curve stats, 22 professions, 12 non-combat skills, editable gear & live encumbrance)
│       ├── economy.html          # Era-Aware Price List & Wage-Index Economy modal (7 eras, % / × Monthly Wage, live DB gear, Shopping Cart → Inventory, Haggle → Negotiation & Gemini lookup)
│       ├── ai-setup.html         # Full-scene AI Encounter & Vehicle Chase Setup modal (Gemini, with protected PC selection)
│       ├── silhouette-studio.html # Interactive multi-angle SVG vector silhouette, organ anatomy & vehicle armor studio
│       ├── settings.html         # Global Realism & Difficulty Settings modal (9 sliders, 4 presets, selective JSON transfer)
│       ├── notebook.html         # GM Notebook modal (notes, categories, pins, clock timestamps & JSON export/import)
│       ├── vehicle-editor.html   # Selected vehicle powertrain, chassis & archetype customization modal
│       ├── action-queue.html     # Action & Move queue modal
│       ├── medical.html          # Medical trauma & vitals modal
│       ├── transfer.html         # Selective JSON Export & Import modals
│       ├── inventory.html        # Equipment Weight & Inventory modal (with live encumbrance limits bar)
│       ├── physique.html         # Combatant Physical Profile modal (Baseline vs Live Strength/Agility/Endurance)
│       ├── survival.html         # Survival Metabolism, Hydration, Sleep & Extreme Climate modal (with Gemini Nutrition Lookup)
│       ├── atmosphere.html       # Environment & Atmosphere modal
│       ├── magic.html            # Fantasy / Alchemy Spellcasting modal (gated by `enabledFeatures.fantasyRules`)
│       └── skills/               # Standalone skill-solver modals (generic-skill.html, detection.html, sleight.html, surveillance.html, lockpicking.html, hotwiring.html, comms.html, hacking.html, security-bypass.html, clinical-medicine.html, climbing.html, swimming.html, diving.html, airborne.html, animal-handling.html, eod.html, demolition.html, eva.html, breaching.html, tracking.html, forensics.html, firestarting.html, hunting.html, fishing.html, gathering.html, water-sourcing.html, shelter.html, navigation.html, crafting.html, negotiation.html, deception.html, forgery.html, coercion.html, interrogation.html)
├── assets/
│   └── silhouettes/              # Subdirectories by species (human/, canine/, feline/, boar/, bear/, deer/, horse/) with 8 directional SVGs per pose (shooter, melee-1h/2h/shield, crouched-melee, standing, prone, reared)
├── css/                          # Modular dark tactical stylesheets (#12161b bg, #1b2128 panels, #d99b38 amber)
│   ├── base.css                  # Theme tokens, layout shell, top bar, buttons & forms
│   ├── map.css                   # 2D SVG map viewport, toolbar & selection bar
│   ├── tracker.css               # Combatant tracker dock & cards
│   ├── workbench.css             # Ballistics/Explosives workbench, readouts & terminal panels
│   ├── melee.css                 # Dedicated Melee & Grappling dock panel styling
│   ├── timeline.css              # Collapsible Action Timeline drawer & swimlanes
│   ├── modals.css                # Shared modal chrome, Data Manager, Medical, Inventory & Transfer modals
│   └── skills.css                # Standalone skill-solver modal styling
└── js/
    ├── loader.js                 # Async loader for HTML partials + configurable-base-URL cached SVG silhouette loader
    ├── silhouette-eval.js        # Off-screen `#svg-hit-scratch` target & vehicle SVG armor/anatomy hit evaluators
    ├── sdk/                      # Browser-game ESM library barrels (index, ballistics, melee, medical, vehicles, skills, silhouettes, data)
    ├── species.js                # Species catalog (human + 6 animals + custom target registry), melee stance resolution & posture bounds
    ├── settings.js               # Global Realism & Difficulty multiplier catalog, presets & probability scalers (zero DOM)
    ├── notebook.js               # GM Notebook data normalization, search, category & timestamp helpers
    ├── player-sync.js            # BroadcastChannel + storage sync for GM → Player Map view
    ├── player-view.js            # Standalone Player-Only Map viewer controller (player.html)
    ├── map-objects.js            # Tactical map & chase map object catalog, cover/los/speed effects, interactive flips & traffic vehicles
    ├── data.js                   # schemaVersion migration, localStorage & JSON I/O (imports js/data/defaults.js)
    ├── data/                     # Extracted default database catalog (defaults.js)
    ├── ai-fill.js                # Shared Gemini REST API structured-JSON autofill (Data Manager, Atmosphere, Nutrition, Tracking, Forensics, Firestarting, Hunting, Fishing, Gathering, WaterSourcing, Shelter, Navigation, Crafting, Negotiation, Deception, Coercion, Interrogation, Vehicles, Locks, Comms/Drones, Climbing, Water, EOD, Breaching)
    ├── map.js                    # Barrel re-exporting 2D overhead map modules (js/map/*.js)
    ├── map/                      # Split map geometry/raytracing (geometry.js), shared SVG state (state.js), renderer (render.js) & pointer controls (interactions.js)
    ├── internal-ballistics.js    # Nobel–Abel + Vieille + Lagrange RK4 chamber/barrel solver (zero DOM)
    ├── ballistics.js             # External RK4 solver (G1/G7/SPHERE), dispersion, recoil & shotgun patterns
    ├── explosives.js             # 3D grenade throw/bounce, Kinney–Graham blast, Gurney frags & Molotov incendiary solver
    ├── visibility.js             # Beer–Lambert sightline/melee visibility, smoke grenades & wind-drifted Gaussian plumes
    ├── melee.js                  # Swing/thrust kinematics, hit vs parry/shield/dodge d100 & Cut/Pierce/Blunt solver
    ├── martial-arts.js           # Armed/unarmed/historical martial arts catalog, style prerequisites & technique modifiers
    ├── melee-exchange.js         # Dynamic 2D map footwork, wall-cornering, multi-fighter flank/overload, Initiative & Stop-Hit/Double-Hit
    ├── grappling.js              # 1v1 & 2v1 clinch clusters, position ladder, 2-on-1 weapon pinning, takedowns & clock chokes/locks
    ├── burns.js                  # Stoll–Chianta/Henriques thermal burn dose, TBSA %, Parkland leak & Modified Baux solver
    ├── generic-skill.js          # Standalone Generic Skill Check & Opposed Contest solver (logistic d100)
    ├── character-gen.js          # Gaussian bell-curve character generator, 22 era-aware professions, 12 non-combat skills & smart gear suggester (zero DOM)
    ├── economy.js                # Era-aware price list & wage-index economy engine (7 eras, £/s/d, gp/sp/cp, $, Cr, live DB gear pricing, market scarcity & cart; zero DOM)
    ├── appearance.js             # Personal Hygiene, Clothing Style, Grooming/Looks & Scent Profile engine (zero DOM)
    ├── detection.js              # Standalone Stealth / Spotting, Acoustic & Downwind Olfactory Detection solver
    ├── sleight.js                # Standalone Pickpocketing, Sleight of Hand & Concealment / Frisk solver (Fitts's Law, Weber bump masking, Metal Detector & X-Ray + Gemini AI Autofill)
    ├── surveillance.js           # Standalone Tailing, Urban Surveillance & Counter-Surveillance (SDR) solver (stand-off geometry, box formations, Bayesian heat & Gemini AI Autofill)
    ├── lockpicking.js            # Standalone Lockpicking & Mechanical Bypass solver (with Gemini AI Lock Autofill)
    ├── hotwiring.js              # Standalone Vehicle Hotwiring & Electronic Ignition Bypass solver (with Gemini AI Vehicle Autofill)
    ├── comms.js                  # Standalone Radio Comms, Drone Links & EW Jamming / SIGINT DF solver (with Gemini AI Radio/Drone Autofill)
    ├── hacking.js                # Standalone Hacking, Cyber Intrusion & KDF Hash Cracking solver (with Gemini AI Target Autofill)
    ├── security-bypass.js        # Standalone Electronic Security Bypass solver — PIR/Dual-Tech, CCTV, Reed, Glass-Break, Laser Grids & Pressure/Seismic (with Gemini AI Autofill)
    ├── clinical-medicine.js      # Skill-gated Field First Aid, Aid Station / OR Trauma Surgery (10 procedures) & Disease/Internal Medicine (16 profiles) solver (with Gemini AI Case Autofill)
    ├── climbing.js               # Standalone Climbing, Rappelling, Rope Rigging & Direct Fall Trauma solver (with Gemini AI Route Autofill)
    ├── swimming.js               # Standalone Swimming, River Crossing & Cold-Water Survival solver (with Gemini AI Waterway Autofill)
    ├── diving.js                 # Standalone SCUBA, Free-Diving, Rebreather & Barotrauma solver (Boyle/Dalton/Henry + Medical DCS/AGE integration & Gemini AI Autofill)
    ├── airborne.js               # Standalone Parachuting, HALO/HAHO, BASE & Paragliding solver (wing loading, wind drift, reserve cutaway & PLF trauma + Gemini AI Autofill)
    ├── animal-handling.js        # Standalone Animal Handling, Horsemanship, Working K9 & Mounted Control solver (startle dB, load ratio, jumps, unhorsing fall trauma & dismount + Gemini AI Autofill)
    ├── eod.js                    # Standalone EOD, Booby-Trap Disarming & Explosive Rigging solver (with Gemini AI Ordnance Autofill + Blast/Map integration)
    ├── demolition.js             # Standalone Large-Scale Structural Demolition Engineering solver — FM 5-250 concrete/steel/timber/building collapse, MSD & Map/Medical blast (with Gemini AI Autofill)
    ├── eva.js                    # Standalone Zero-G EVA & Hull Breach Repair solver — thruster Δv, spin arrest, suit O2/CO2, P(t)=P0*e^(-t/tau) decompression & vacuum_ebullism integration (with Gemini AI Autofill)
    ├── breaching.js              # Standalone Mechanical, Ballistic & Explosive Breaching solver (integrated with cover-damage.js & Gemini AI Barrier Autofill)
    ├── tracking.js               # Standalone Field Tracking, Ground Pressure (kPa), Substrate Decay & Bleed Trail solver (with Gemini AI Trail Autofill)
    ├── forensics.js              # Standalone Crime-Scene Forensics, Ballistic Reconstruction, Spatter Vector & PMI solver (with Gemini AI Scene Autofill)
    ├── firestarting.js           # Standalone Fire-Starting, Ember Time, Smoke Signaling & Radiant Hearth Warming solver (with Gemini AI Site Autofill)
    ├── hunting.js                # Standalone Hunting, Snaring, Trapping, Butcher Yield (kg/kcal/water) & Spoilage solver (with Gemini AI Hunt Autofill)
    ├── fishing.js                # Standalone Fishing, Aquatic Trapping, Fillet Yield (kg/kcal/hr) & Spoilage solver (with Gemini AI Waterway Autofill)
    ├── gathering.js              # Standalone Botanical Foraging, Toxic Lookalike ID & Food Preservation (Dry/Smoke/Salt/Cache) solver (with Gemini AI Biome Autofill)
    ├── water-sourcing.js         # Standalone Water Sourcing, Altitude Boil, Microfilter/Chemical Pathogen, Salinity & Hydration Balance solver (with Gemini AI Hydrology Autofill)
    ├── shelter.js                # Shelter Construction, Ground R-Value, Windchill, Overnight Core Projection & Medical Warm/Cool/Dry solver (with Gemini AI Site Autofill)
    ├── navigation.js             # Standalone Land Navigation, Magnetic Declination, Naismith Climb, Whiteout Veer & GPS/Celestial Drift solver (with Gemini AI Route Autofill)
    ├── crafting.js               # Standalone Vehicle/Urban Salvage, Carcass Byproducts (Hide/Sinew/Bone/Lard), Cooking, Repair/Jury-Rig & Crafting solver (with Gemini AI Task Autofill)
    ├── negotiation.js            # Standalone Social BATNA/ZOPA Bargaining, Leverage, Patience & Multi-Round Concession solver (with Gemini AI Deal Autofill)
    ├── deception.js              # Standalone Social Truth-Default, Pretext Plausibility, Prop Traps & Cognitive-Load Deception solver (with Gemini AI Pretext Autofill)
    ├── forgery.js                # Standalone Disguise, Impersonation & Document Forgery / Counterfeiting solver (visual acuity seams, vocal fatigue, UV/RFID gates & Gemini AI Autofill)
    ├── coercion.js               # Standalone Intimidation, Threat Credibility, Golden Bridge Escape & Surrender vs. Shootout solver (with Gemini AI Standoff Autofill)
    ├── interrogation.js          # Standalone HIG/PEACE Rapport, SUE Evidence & Coercive False-Confession Interrogation solver (with Gemini AI Session Autofill)
    ├── cover-damage.js           # Dynamic / Destroyable Cover, Door Swing States, Gunfire/Blast Wear & Breach Gap Engine
    ├── terminal.js               # Cover/Armor/Poncelet tissue solver, wound profile & medical prognosis
    ├── physique.js               # Strength/Agility/Endurance capability readout (lift, carry, speed, jump, sprint endurance)
    ├── vehicles.js               # Civilian & military vehicle archetypes, torque/gearbox/stall, slip-circle grip, drifting, rollover & crash G-physics
    ├── vehicle-powertrain.js     # Zero-DOM thermodynamic engine builder (bore/stroke/VE/boost spool/knock), bolt-ons, live dyno, 1/4-mile pull, tires, diffs, brakes & chassis mods
    ├── vehicle-weapons.js        # Heavy ordnance catalog (.50/14.5/25/30/105/120/125/155mm/ATGM), RHAe oblique pen, ERA & behind-armor spall
    ├── vehicle-terminal.js       # Multi-aspect SVG armor/module/crew `isPointInFill` solver & crew station readiness
    ├── vehicle-map.js            # Procedural & seeded organic chase map renderer + barrier/traffic/terrain layers
    ├── vehicle-map-gen.js        # Seeded PRNG organic road/street/twin-highway/small-town/offroad layout generator
    ├── hazards.js                # Environmental Hazards engine (chemical burns, electrocution, radiation/ARS, vacuum/EVA decompression, gas plumes & PPE)
    ├── scifi.js                  # Sci-Fi Directed-Energy beam/EMP propagation, personal/vehicle Energy Shields & Cyberware implants (zero DOM)
    ├── magic.js                  # Fantasy & Alchemy spells coupled to Fatigue, Blood Sacrifice & Sanity (zero DOM)
    ├── stress.js                 # Combat stress (near-miss suppression/pinning), Horror Sanity/Panic checks & Pulp Luck/Mook helpers (zero DOM)
    ├── conditions.js             # Preexisting medical conditions, alcohol/BAC, pharmacology, sepsis, vacuum ebullism & acute panic catalog (zero DOM)
    ├── survival.js               # Campaign hourly/daily metabolism, hydration, sleep debt, extreme heat/cold & custom intake solver
    ├── medical.js                # Persistent wounds, ATLS/Parkland hemorrhage/HR/BP/SpO2, single-source coreTempC & care
    ├── ui.js                     # Barrel re-exporting modular UI renderers & template cloners (js/ui/*.js)
    ├── ui/                       # Split UI modules (tracker, timeline, target-svg, terminal-panel, workbench-*, melee-panel, modals-*)
    ├── app.js                    # Slim startup shell, top-bar chrome & partial bootstrapper orchestrating js/app/*.js
    └── app/                      # Split controller modules (state, clock, workbench, workbench-combat, melee-panel, vehicles-panel, map-events, modals-char, modals-data, modals-magic, modals-notebook, modals-settings, silhouette-studio, modals-lockpicking, modals-hotwiring, modals-comms, modals-climbing, modals-swimming, modals-eod, modals-breaching, modals-tracking, modals-forensics, modals-firestarting, modals-hunting, modals-fishing, modals-gathering, modals-water-sourcing, modals-shelter, modals-navigation, modals-crafting, modals-negotiation, modals-deception, modals-coercion, modals-interrogation, modals-survival)
├── package.json                  # Browser-game ES module package manifest (`tactsim-engine` subpath exports)
└── types/                        # TypeScript declarations (`index.d.ts`) for all SDK entrypoints
```

## SVG Hit-Zone & Anatomy Contract (`assets/silhouettes/*.svg`)
* External silhouette shapes carry `data-zone` plus `data-depth-cm`, `data-skin-cm`, and `data-fill-tissue` (default tissue depth and surface/fill layer when no deep organ intersects the ray).
* Internal anatomy shapes live inside `<g data-layer="anatomy">` and carry `data-organ`, `data-tissue`, and `data-z-ranges` (normalized `0.0–1.0` depth intervals along the shot ray, scaled by zone depth and `getCombatantScale(target)` = `target.heightCm / species.refHeightCm`).
* `js/ui/target-svg.js` (re-exported via `js/ui.js`) queries hits via `shape.isPointInFill(new DOMPoint(unscaledX, unscaledY))` and passes the resolved `zoneProfile` and `anatomyHits` to `js/terminal.js` (`buildTissueStack()`). Keep `const SVG_NS = 'http://www.w3.org/2000/svg'` as a plain string literal in `js/ui/target-svg.js` (and `js/map/state.js`).

## Domain & Physics Conventions
* **Internal Units:** Physics modules (`js/internal-ballistics.js`, `js/ballistics.js`, `js/explosives.js`, `js/terminal.js`) operate in metric SI (`m`, `m/s`, `kg`, `Pa`, `N·s`, `J`, `rad`) and convert shooter/cartridge units (`grains`, `mm`, `inches`, `hPa`, `°C`, `MOA`) at solver boundaries.
* **Internal Ballistics:** Supports bottleneck rifles/pistols and cylindrical low-pressure 12ga shotgun hulls (`shotgun_flake`). Multi-pellet shells accelerate `pelletCount * massGrains + wadMassGrains` across `boreDiameterMm`, and `barrelTwistInches = 0` disables rotational mass inertia and gyroscopic spin drift.
* **External Ballistics, Bursts & Shotguns:**
  * Single projectiles use `G1` or `G7` drag tables; spherical pellets use `SPHERE` compressible drag derived from pellet mass and cross-sectional area.
  * Shot #1 accepts optional `d100Roll` (Rayleigh quantile) and `clockHour`; burst follow-ups advance by `dt = 60 / cyclicRpm`, accumulate recoil climb/yaw with `skill`/`posture` recovery, and auto-roll random dispersion.
  * Multi-pellet shells share weapon/shooter/recoil dispersion at the shell POI and sample independent 2D Gaussian choke spread + minor stack velocity jitter per pellet.
* **Terminal Ballistics, Map Ray Propagation & Medical Prognosis:**
  * Solves barriers sequentially (`Cover(s) → Body Armor/Helmet → Body Tissues`), supporting `Auto (From Map)` chronological 3D obstacle + combatant raytracing across the entire map (via `collectRayMapEvents()`, `evaluateSingleCoverBarrier()`, and cached silhouette SVG hit-testing), including overpenetration continuation with residual exit velocity/destabilization, per-combatant terminal overrides (`terminalOverridesByCombatant`), Target Plane silhouette switching across struck victims, `Bullet Retained / Lodged` trauma flagging on non-exiting tissue impacts, and manual terminal recalculation (`#btn-rerun-terminal`) without re-rolling external coordinates.
  * Computes permanent crush cavity, temporary cavitation envelope, Behind-Armor Blunt Trauma (BFD), incapacitation %, critical window before survival roll, healing time, and 4-tier survival (`Untreated`, `First Aid / TCCC`, `Aid Station / Trauma`, `Hospital / Surgery`), plus cumulative multi-hit aggregation via `combineBurstTerminalResults()`.
* **Combatant-Owned Gear & Setup:** `zeroRangeM`, `muzzleDevice`, `choke`, `bodyArmor`, `helmet`, `meleeWeaponId`, `shieldId`, `meleeSkill`, and `strength` (`1–10`) belong to each `combatant` object, not weapon templates; `meleeWeapons` & `shields` remain cleanly separated from firearm `weapons` & `ammo`.
* **Dedicated Melee & Grappling Panel (`js/melee.js`, `js/martial-arts.js`, `js/melee-exchange.js`, `js/grappling.js`):** Lives in its own top-level dock panel (`partials/melee.html`, `css/melee.css`). Models rotational swing & linear thrust kinematics, 10 style-gated unarmed/armed/historical Martial Arts (`Boxing`, `Muay Thai`, `Judo/Wrestling`, `BJJ`, `Krav Maga`, `HEMA Longsword`, `Fencing`, `Sword & Shield`, `Spear/Polearm`, `Kenjutsu`) assigned on combatants in Data Manager, Commitment/Telegraphing, skill-gated Feinting, plain-English timed setups (**Draw Opening**, **Coiled Stance**, **Weapon Bind**, **Angle Step**), automatic after-strike **Recover Guard** actions, 2D-map spatial awareness (**Measure Band**, **Frontal / Flank / Rear Blind Arc**, **Wall-Behind Cornering**, **Allied Swing Crowding**, **Multi-Fighter Defense Overload**, and **Third-Party Clinch Exposure**), live **Initiative / Counter-Opening** handoff (`⇄ Counter / Swap`), **Stop-Hit / Simultaneous Double-Hit** exchanges, **Entry Intercepts**, automatic map stepping, and a full **Clinch & Ground Grappling** sub-view (1v1 & 2v1 clinch clusters, 7-step positional ladder, 2-on-1 weapon pinning, Judo throws/double-legs, disarms, anaerobic drain, Thai plum knees, and Encounter-Clock-driven blood chokes, guillotines, armbars & heel hooks integrated into `js/medical.js`).
* **Standalone Skill Solvers, Dynamic Cover & Shared Gemini AI Autofill (`js/ai-fill.js`, `js/cover-damage.js`, `js/detection.js`, `js/lockpicking.js`, `js/hotwiring.js`, `js/comms.js`, `js/climbing.js`, `js/swimming.js`, `js/eod.js`, `js/breaching.js`):** Standalone GM modals under `Skill Solvers ▾` covering **Stealth / Spot** (Beer–Lambert optical/IR + acoustic SNR/Mach crack), **Lockpicking** (modern/historical locks, cumulative progress/false sets, breakage/noise + `queryGeminiForLock()`), **Hotwiring / Bypass** (multi-gate steering lock, electrical ignition, VATS/transponder/CAN/UWB/SGW immobilizers, RF relay attenuation, 112–118 dB alarms + `queryGeminiForVehicle()`), **Comms / EW** (HF/VHF/UHF/GHz FSPL + two-ray/horizon/foliage/concrete attenuation, drone C2/Video/GPS failsafes, `J/S` jamming & burn-through, SIGINT/DF triangulation CEP + `queryGeminiForComms()`), **Climbing / Rappel** (mass + kit load, surface friction, lead belay fall-factor/anchor pullout, rappel heat/burn, 1:1/3:1/5:1 haul rigging, standalone Direct Fall trauma into `js/medical.js` + `queryGeminiForClimbing()`), **Swimming / Cold Water** (Archimedes buoyancy vs. submerged kit drag & `Ditch Heavy Kit`, current vector drift, ford stability, cold-shock breath-hold, and hypothermia trajectory into `js/medical.js` + `queryGeminiForWater()`), **EOD / Explosives** (tripwires, cut-wire tension traps, anti-lift/tremblers, RCIED ECM blocking, PPE bomb-suit tradeoffs, BIP evacuation radii, Medical misfire trauma & live Tactical Map detonation via `js/explosives.js` + `queryGeminiForEod()`), and **Breaching** (inswing vs. outswing doors, battering rams/Halligans/cutters, 12ga frangible/FMJ spall, water-tamped linear charges + MSD, wall mouse-holes, direct Tactical Map obstacle linking via `js/cover-damage.js` + `queryGeminiForBreaching()`), plus **Atmosphere AI Weather Autofill** (`queryGeminiForAtmosphere()`), sharing the same browser-local Gemini API key as Data Manager (`tactsim_gemini_cfg_v1`).
* **Explosives, Grenade Flight & Detonation Physics (`js/explosives.js`):**
  * **3D Throw & Ricochet:** Models throw impulse vs grenade mass from thrower `strength`, Rayleigh `d100Roll`/`clockHour` angular throw error from `skill`, RK2/Euler air-drag flight with 2D cover wall intersection (`HeightTier`) and ground bounce restitution, synchronized against `fuseSec` on the top-bar Encounter Clock. `incendiary` munitions (`exp_molotov`) shatter on first wall or ground contact (`breakOnFirstImpact`).
  * **Kinney–Graham Airblast & Cover Shielding:** Scales TNT-equivalent mass (`chargeKg * reFactor`) via Hopkinson–Cranz scaled distance $Z = R / W^{1/3}$ with height-of-burst surface reflection boost (`1.6x` near ground) and obstacle line-of-sight diffraction shielding (`0.42x` behind tall walls, `0.65x` behind crouching cover), feeding Tympanic Rupture (`>= 35 kPa`), Blast Concussion (`>= 45 kPa`), and Pulmonary Blast Injury (`>= 110 kPa`) into `combineBurstTerminalResults(shotTerminals, blastOutcome)`.
  * **Gurney Fragmentation & Silhouette Integration:** Computes fragment initial velocity $V_0 = \sqrt{2E} / \sqrt{M/C + 0.5}$ (spherical/cylindrical geometry), samples deterministic solid-angle fragment rays (`createSeededRng`) with Mott mass distribution and chunk drag (`Cd = 1.15`) against each combatant's posture bounds and 8-aspect SVG silhouette (`BULLET_TERMINAL_TYPES.Fragment`), propagating through cover obstacles and per-victim `terminalOverridesByCombatant`.
* **SVG Target Overlays (`js/ui.js`):** Renders impact markers calibrated to damage geometry: focal dots for bullets/stabs, full-length `contactLenCm` multi-zone sampled laceration paths (`sampleCutSegmentOnSvg`) for cuts, contact-area rings for blunt blows, and Mosteller-BSA body-clipped `<clipPath>` burn overlays for `spot`/`region`/`aspect`/`whole_facing`/`custom` burns.
* **Thermal / Burn Injuries & Incendiary Pools (`js/burns.js`, `js/medical.js`):** Evaluates incident heat flux ($\text{kW/m}^2 \times \text{s}$) via Stoll–Chianta/Henriques dose thresholds (`1°–4°` depth), Rule-of-Nines TBSA % across SVG zones (`spot`, `region`, `aspect`, `whole_facing`, `custom`), armor flash attenuation vs sustained UHMWPE/aramid melt soak, Molotov splash/radiant ignition (`evaluateIncendiaryOnCombatant`), live Encounter Clock `activeBurns` (`startActiveBurnOnCombatant`, `stopActiveBurnOnCombatant`, `4.0 s` `Drop & Roll`, and `45 s` ground Molotov fire pools), Parkland capillary plasma loss (`burnFluidLossMlSec`, countered by `IV Resuscitation`), thermal inhalation airway edema (`burnInhalationSev`, countered by `Oxygen`), and Modified Baux survival scoring.
* **Encounter Clock & In-Flight Projectiles:** Flying/armed explosives (`db.map.activeExplosives`) and long-range shots with `timeOfFlight >= 0.20 s` (`db.map.activeBullets`) tick forward on the Encounter Clock (`advanceClock` / `advanceToNextEvent`), render moving positions on the 2D map and inside the **In-Flight Projectiles** Action Timeline swimlane, and auto-clear from the tracker upon detonation or impact.
* **Persistent Medical State & Vitals Simulation (`js/medical.js`):** Each combatant carries `char.medical` (`schemaVersion: 9`), committing applied wounds via standard TTRPG `d100` roll-under checks (`roll <= unconsciousPct` → Unconscious/KIA; `<= incapPct` → Paralyzed/Downed/Stunned; `> incapPct` → Conscious/Resisted). `stepCombatantPhysiology()` integrates blood loss, ATLS Class I–IV HR/BP/MAP, alveolar `SpO2`, cerebral $DO_2$ collapse/anoxia, and queued/instant interventions (`Tourniquet`, `Hemostatic Packing`, `Chest Seal`, `Oxygen`, `IV Resuscitation`) on the Encounter Clock, feeding live capability penalties (`effectiveSkill`, `effectiveStrength`, sway/recoil multipliers, posture locks, and action speed) back into shooting, throwing, and timeline execution via `buildEffectiveCombatant()`.
