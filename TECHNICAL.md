# tactsim-js — Technical & Mathematical Reference Index

All physics solvers in `tactsim-js` operate in **SI base units** (`m`, `s`, `kg`, `Pa`, `N·s`, `J`, `rad`) internally and convert user-facing units (`grains`, `mm`, `in`, `hPa`, `°C`, `MOA`, `cm`) at module boundaries.

The full mathematical reference is split into modular topic pages under `docs/technical/`:

| Technical Reference | Modules Covered | Matching GM Guide |
| :--- | :--- | :--- |
| [Core Architecture, Stats, Clock & Species](docs/technical/core-and-stats.md) | Simulation loop, `skill`/`strength`/`posture`/body-size formulas, gear modifiers, Encounter Clock, species SVG silhouettes | [Map & Timeline](docs/guides/map-and-timeline.md) · [Skills & Progression](docs/guides/skills-and-progression.md) |
| [Internal, External, Map Ray & Terminal Ballistics](docs/technical/ballistics.md) | `internal-ballistics.js` (Nobel–Abel/Vieille RK4), `ballistics.js` (G1/G7/SPHERE RK4, Rayleigh dispersion, recoil, shotguns), `map/geometry.js` (3D raytracing), `terminal.js` (Poncelet barriers, cavitation, 4-tier survival) | [Ballistics & Explosives](docs/guides/ballistics-and-explosives.md) |
| [Explosives, Grenades & Thermal Burns](docs/technical/explosives-and-burns.md) | `explosives.js` (3D flight/ricochet, Kinney–Graham airblast, Gurney frags), `burns.js` (Stoll–Chianta/Henriques dose, TBSA, Molotov pools, Parkland fluid leak, Modified Baux) | [Ballistics & Explosives](docs/guides/ballistics-and-explosives.md) · [Medical & Burns](docs/guides/medical-and-environment.md) |
| [Melee Biomechanics, Exchange & Grappling](docs/technical/melee-and-grappling.md) | `melee.js` (swing/thrust kinematics, prep/recovery, non-ballistic armor), `melee-exchange.js` (2D flank/cornering/overload, contested Measure, Stop-Hits/Double Hits, circling), `grappling.js` (1v1/2v1 clinch clusters, weapon pins, clock chokes/locks) | [Melee & Grappling](docs/guides/melee-and-grappling.md) |
| [Medical Physiology, Amputation & Visibility](docs/technical/medical-and-visibility.md) | `medical.js` (roll-under incap, ATLS HR/BP/MAP, `SpO2`, cerebral $DO_2$, `coreTempC` hypothermia & rewarming, treatments, limb amputation), `visibility.js` (Beer–Lambert extinction, wind-drifted smoke plumes, NVG/LWIR thermal/ENVG-B optics), `queryGeminiForAtmosphere` | [Medical & Environment](docs/guides/medical-and-environment.md) |
| [Standalone Skill Solvers](docs/technical/skill-solvers.md) | `detection.js` (visual/IR Johnson criterion + acoustic SNR/Mach crack), `lockpicking.js` (mechanism/tool gates, stochastic progress/false sets), `hotwiring.js` (multi-gate immobilizer/steering/RF relay/alarm), `comms.js` (RF FSPL/horizon, drone C2/Video/GPS failsafe, EW `J/S` jamming & SIGINT/DF CEP), `climbing.js` (friction/load/belay fall factor, anchor pullout, rappel heat, mechanical haul & direct fall trauma), `swimming.js` (Archimedes buoyancy, current drift, ford stability, cold-shock breath-hold & hypothermia), `eod.js` (trigger compatibility, tremor/tension, BIP standoff, Medical misfire & Tactical Map blast), `breaching.js` & `cover-damage.js` (dynamic cover wear, door swings, wall breach gaps, rams/Halligans/slugs/linear C4), `ai-fill.js` | [Skill Solvers](docs/guides/skill-solvers.md) |

---
[← Back to README](README.md) · [Project Conventions (GEMINI.md)](GEMINI.md)
