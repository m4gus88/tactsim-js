# tactsim-js

A zero-dependency, physics-driven Game Master (GM) workbench for running realistic tactical tabletop RPGs (inspired by *Phoenix Command* and *GURPS*), built in modular vanilla ES2022+ JavaScript, HTML5, CSS3, and inline SVG.

Instead of hit-point pools and rigid turn order, `tactsim-js` simulates continuous `0.1 s` action/movement timelines, end-to-end internal/external/terminal ballistics, 3D explosives & thermal burns, dynamic multi-fighter melee & grappling, persistent ATLS medical physiology, and standalone physical skill solvers.

---

## Quick Start

Because the app uses `<script type="module">` and fetches HTML partials and SVG silhouettes, serve the repository over any static HTTP server (no build step or `npm install` needed):

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000/index.html` in a modern browser.

All combatants, gear, presets, overrides, and encounter clock state persist automatically in `localStorage` (`ballistica_ttrpg_db_v1`). Use **Data / Save ▾** to **Export JSON** (selective packs), **Import JSON** (`Merge` or `Replace`), or **Reset Defaults**. Ready-to-import equipment packs (`modern-default.json`, `historical-medieval.json`, `fantasy.json`, `ww2.json`, `1800s-wild-west.json`, `1920s-noir.json`, `sci-fi.json`) live in `data/`.

---

## GM How-To Guides

Each guide walks through the workflow and links directly to its underlying math and physics reference:

| Guide | What It Covers | Technical Reference |
| :--- | :--- | :--- |
| [Map, Timeline, Combatants & Data](docs/guides/map-and-timeline.md) | 2D tactical map, **Dynamic Cover & Breaching Doors**, **Map Objects & AI Scene / Map Setup**, Encounter Clock, staged attack queues & manual rolls, **GM Notebook**, **Era Price List & Wage-Index Economy (`Prices` — 7 Eras, `% / × Monthly Wage`, Live DB Gear, Cart → Inventory & Haggle + AI)**, **Realism, Difficulty & Genre Profiles (`Settings`)**, **Mounted Rider Pairing**, **Physiology Traits & Sci-Fi/Fantasy toggles**, **Realistic Character Generator (Gaussian Bell-Curve Stats, 22 Era-Aware Professions, 12 Non-Combat Skills & Loadouts)**, **Full-Screen Data Manager Character Sheet & Gear Jump Links** (**Custom Target Types & Multi-Angle Silhouette Studio**) & JSON transfer | [Core & Stats](docs/technical/core-and-stats.md) |
| [Ballistics, Direct Hits & Explosives](docs/guides/ballistics-and-explosives.md) | Target Plane & X-Ray, Full Ballistics (**Gravity `g`, Vacuum, Directed Energy: Laser/Plasma/EMP, Black-Powder Misfire/Smoke**), Marksmanship holds, **Remembered Aim Time**, bursts & shotguns, **Suppression, Luck & Ballistic Knockdown**, cover/armor/**Personal Energy Shield** overrides, Direct Hits, hand grenades & GLs | [Ballistics](docs/technical/ballistics.md) · [Explosives & Burns](docs/technical/explosives-and-burns.md) |
| [Melee Combat & Grappling](docs/guides/melee-and-grappling.md) | Dedicated Melee panel, **Melee Advanced Overrides**, **Mounted Cavalry Charge Momentum**, **Special Material Tags (`Silver`/`Cold Iron`)**, 2v3 map awareness, contested Measure & Initiative, Stop-Hits/Double Hits, **Reflexive Defense Queueing (delays OODA)**, **Knockdown**, 1v1 & 2v1 Clinch & Ground grappling | [Melee & Grappling](docs/technical/melee-and-grappling.md) |
| [Vehicles, Chases & Mechanized](docs/guides/vehicles-and-chases.md) | Dedicated **Vehicles** chase screen, **Seeded Organic Chase Maps (City Grid / Town / Twin Highway / Countryside)**, **Traffic & Chase Objects + AI Map**, **Physical Engine Builder & Live SVG Dyno (Bolt-Ons, Turbo Spool, `N₂O`, Bore × Stroke Blueprint, Differentials, Tire Compounds, Brake Fade, Roll Cage/Bullbar/Armor)**, torque/gearbox/stalling, **Sci-Fi Hover & Walker-Mech Chassis + Deflector Shields/EMP**, slip-circle drifting, **Driver Attention Sliders & GM Live Drift**, **Custom Vehicle Archetypes & Silhouette Studio**, 108 multi-aspect SVGs & unified crew ballistics | [Vehicles & Armor](docs/technical/vehicles.md) |
| [Medical, Burns, Visibility & Animals](docs/guides/medical-and-environment.md) | Persistent wounds, **Skill-Gated Field First Aid**, **Cumulative Shock & Knockdown**, **Mooks & Luck**, roll-under incap, **Medical Eras, Personal Hygiene & Sepsis**, ATLS vitals, **Preexisting Conditions & Pharmacology**, **Environmental Hazards (Chemical, Electric, Radiation, Vacuum/EVA, Toxic Gas)**, **Combat Suppression & Horror Sanity**, **Supernatural Physiology Traits/Regen/Weaknesses, Cyberware & Freeform Magic**, **Survival**, amputation, active burns, optics & animals | [Medical & Visibility](docs/technical/medical-and-visibility.md) |
| [Standalone Skill Solvers](docs/guides/skill-solvers.md) | `Skill Solvers ▾`, `Survival ▾` & `Social ▾` calculators (**34 Solvers**): **Generic Skill Check**, **Stealth / Spot** (Visual, Audio & Olfactory Scent), **Sleight & Concealment** (Pickpocketing, Planting, Palming, Frisks, Metal Detectors & X-Ray + AI), **Surveillance / SDR** (Foot/Vehicle Tailing, A/B & Box Teams, Bayesian Heat & Counter-Surveillance + AI), **Lockpicking** (+ AI), **Hotwiring / Bypass** (+ AI), **Comms / EW** (+ AI), **Hacking / Cyber** (+ AI), **Alarms & CCTV / Electronic Security Bypass** (+ AI), **Medical / Surgery & Disease** (+ AI), **Climbing / Rappel** (+ AI & Direct Fall), **Swimming / Cold Water** (+ AI & Hypothermia), **Diving & SCUBA** (Boyle/Dalton/Henry Gas Supply, Narcosis, CNS $\text{O}_2$, Free-Dive, CCR & DCS/Barotrauma + AI), **Airborne / Jump** (Parachuting, HALO/HAHO, BASE, Paragliding, Wing Loading, Wind Drift & PLF Trauma + AI), **Animal Handling / Riding** (Mounted Control, Gunfire Startle, Obstacles, Working K9 Recall, Calm Wild Beast & Unhorsing Trauma + AI), **EOD / Explosives** (+ AI & Map Blast), **Demolition Engineering** (FM 5-250 Concrete Breaching, Steel Girder/LSC Cutting, Timber/Mast Topple, Sequenced Building Collapse, MSD & Map Blast + AI), **Sci-Fi EVA / Zero-G** (Thruster $\Delta v$, Spin Arrest, Suit $\text{O}_2$/$\text{CO}_2$, Choked-Flow Decompression $P_0 e^{-t/\tau}$ & Vacuum Ebullism + AI), **Breaching** (Dynamic Cover, Door Swing & Linear Charges + AI), **Tracking & Field Sign** (+ AI), **Fire-Starting & Smoke** (+ AI & Warming), **Hunting & Trapping** (+ AI & Scent), **Fishing & Aquatic Trapping** (+ AI), **Gathering & Preservation** (+ AI), **Water Sourcing & Purification** (+ AI), **Shelter & Thermoregulation** (+ AI & Warm/Cool/Dry), **Land Navigation & Orienteering** (+ AI), **Salvage, Cooking, Repair & Craft** (+ AI), **Negotiation & Bargaining** (+ AI), **Deception & Social Engineering** (+ AI), **Forgery & Disguise** (Visual Acuity Seams, Vocal Mimicry, Seals, UV/Intaglio & RFID Chip Checks + AI), **Intimidation & Surrender** (+ AI), **Interrogation & Elicitation** (+ AI) (all coupled with **Personal Hygiene, Attire & Looks**), and **Crime-Scene Forensics** (+ AI) | [Skill Solvers](docs/technical/skill-solvers.md) |
| [Skill Benchmarks & Progression](docs/guides/skills-and-progression.md) | `1–10` skill benchmarks, realistic training hours / XP curves, drill ceilings, and campaign downtime rules | [Combatant Stat Formulas](docs/technical/core-and-stats.md#2-combatant-stats-posture--gear-mechanics) |

---

## Architecture & Developer Docs
* **Use as a Browser-Game Library (`tactsim-engine`)**: Import simulation modules directly into Phaser / Three.js / Canvas / Vite browser projects via [`package.json`](package.json) subpath exports (`tactsim-engine`, `tactsim-engine/ballistics`, `tactsim-engine/melee`, `tactsim-engine/medical`, `tactsim-engine/vehicles`, `tactsim-engine/skills`, `tactsim-engine/silhouettes`, `tactsim-engine/data`) backed by [`js/sdk/`](js/sdk/index.js) and [`types/index.d.ts`](types/index.d.ts), with off-screen SVG silhouette & vehicle armor evaluators ([`js/silhouette-eval.js`](js/silhouette-eval.js)) and `setAssetBaseUrl()`.
* [docs/FORMULAS_AND_PSEUDOCODE.md](docs/FORMULAS_AND_PSEUDOCODE.md) — Single-file, engine-agnostic formula & pseudocode reference for porting `tactsim-js` physics and solvers to video games or mods.
* [TECHNICAL.md](TECHNICAL.md) — Complete mathematical & physics reference index (`docs/technical/`).
* [GEMINI.md](GEMINI.md) — Project structure, zero-HTML-in-JS architecture, and SVG anatomy contracts.
