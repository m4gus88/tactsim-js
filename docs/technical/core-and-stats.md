# Core Architecture, Combatant Stats, Clock & Species Silhouettes

> **GM Guides:** [Map & Timeline](../guides/map-and-timeline.md) · [Skills & Progression](../guides/skills-and-progression.md) · [Technical Index](../../TECHNICAL.md)

All physics solvers operate in **SI base units** (`m`, `s`, `kg`, `Pa`, `N·s`, `J`, `rad`) internally and convert user-facing units (`grains`, `mm`, `in`, `hPa`, `°C`, `MOA`, `cm`) at module boundaries.

---

## 1. Architecture & Simulation Loop

```text
  Weapon + Ammo + TempC ──▶ simulateInternalBallistics() ──▶ Muzzle Velocity, Pressure, Burn %
                                      │
  Shooter + Env + Geo ────────────────▼
                          simulateBurstBallistics()       ──▶ External RK4 Trajectories, TOF, POA/POI, Recoil
                                      │
           ┌── TOF < 0.20s ───────────┴── TOF >= 0.20s ──▶ map.activeBullets (Encounter Clock flight)
           ▼                                                        │ (on arrival / Impact Now)
  collectRayMapEvents() + SVG isPointInFill() ◀─────────────────────┘
           │
           ▼
  propagateMapShots() ──▶ simulateTerminalBallistics()   ──▶ Sequential Cover → Armor → Tissue Stack
           │
           └──▶ combineBurstTerminalResults()            ──▶ Victim Summaries, Incap %, 4-Tier Survival

  Thrower + Explosive ──▶ simulateGrenadeThrow()         ──▶ map.activeExplosives (3D Arc + Bounces + Fuse)
                                      │ (on fuse / Detonate Now)
                                      ▼
  computeBlastOverpressureKpa() + generateFragmentRaysForCombatant()
           │
           └──▶ Sequential Cover → Armor → Tissue + Blast Combine ──▶ Victim Blast + Frag Prognosis
```

* **Zero Build Step & State Store**: Vanilla ES2022 modules (`js/*.js`) paired with HTML partials (`partials/*.html`) and SVG silhouettes (`assets/silhouettes/*.svg`). All state persists in `localStorage` (`ballistica_ttrpg_db_v1`) normalized via `normalizeDatabase()` in `js/data.js`.
* **Concurrency Guard**: `refreshBallisticsView()` in `js/app/workbench.js` serializes async SVG silhouette loading and terminal evaluation through a sequential promise queue (`refreshQueue`) and sequence counter (`refreshSeq`) so rapid UI inputs never interleave stale DOM updates.

---

## 2. Combatant Stats, Posture & Gear Mechanics

Abstract RPG attributes (`skill`, `strength`) and physical character descriptors (`posture`, `heightCm`, `massKg`, `zeroRangeM`, `muzzleDevice`, `choke`, `bodyArmor`, `helmet`) map continuously into the physics equations below.

### 2.1 `skill` (`1–10`)
Normalized to a dimensionless skill factor:
$$s = \frac{\text{clamp}(\text{skill}, 1, 10) - 1}{9} \in [0, 1]$$

1. **Firearm Aim Sway, Handling & Acquisition (`computeShooterDispersionParams`)**:
   * **Breathing/Heart-Rate Base Prone Sway (`MOA`, $1\sigma$)**:
     $$\sigma_{\text{prone}} = 0.35 + 2.15 \cdot (1 - s)^{1.5}$$
     Scaled by posture & hold-fatigue multipliers: $\sigma_{\text{sway}} = \sigma_{\text{prone}} \cdot M_{\text{posture}} \cdot M_{\text{fatigue}}$.
   * **Trigger Control / Anticipation (`MOA`, $1\sigma$)**:
     $$\sigma_{\text{handling}} = 0.15 + 3.0 \cdot (1 - s)^{1.8}$$
   * **Sight Acquisition Settling over `aimTimeSec`**:
     $$\sigma_{\text{snap}} = 6.0 + 24.0 \cdot (1 - s)^{1.4}, \qquad \tau = 0.25 + 0.55 \cdot (1 - s)$$
     $$\sigma_{\text{acquire}} = \sigma_{\text{snap}} \cdot e^{-t_{\text{aim}} / \tau}$$
   * Total shooter angular $1\sigma$ uncertainty (at `aimTimeSec = t`): $\sigma_{\text{total}} = \sqrt{\sigma_{\text{sway}}^2 + \sigma_{\text{handling}}^2 + \sigma_{\text{acquire}}^2}$.
2. **Burst Recoil Control & Recovery (`computeRecoilDynamics`, `simulateBurstBallistics`)**:
   * **Posture-Modified Recovery Rate (`MOA/s` decay exponent)**:
     $$r_{\text{rec}} = \bigl(1.6 + 6.8 \cdot s^{1.1}\bigr) \cdot M_{\text{rec,posture}}$$
     where $M_{\text{rec,posture}}$ is `1.35` (`Prone`), `1.15` (`Crouched`), or `1.0` (`Standing`).
   * **Lateral Yaw Walk & Burst Dispersion**: Each follow-up round ($i > 0$) picks up systematic lateral bias $0.14(1.15 - 0.65 s)$, random yaw jitter $\mathcal{N}(0, 0.28(1.15 - 0.55 s))$, and extra dynamic sight-picture dispersion proportional to $(1.2 - 0.65 s)$.
3. **Grenade Throw Accuracy (`simulateGrenadeThrow`)**:
   * Let $f_{\text{reach}} = \min\bigl(1.5, d_{\text{target}} / \max(5, R_{\max})\bigr)$ be the fraction of the thrower's max throw range.
   * Lateral angular $1\sigma$ scatter (degrees):
     $$\sigma_{\theta} = \bigl(6.5 - 4.7 \cdot s^{0.85}\bigr) \cdot \bigl(0.45 + 0.75 f_{\text{reach}}\bigr)$$
   * Launch speed / range fractional $1\sigma$ scatter:
     $$\sigma_v = \bigl(0.14 - 0.10 \cdot s^{0.85}\bigr) \cdot \bigl(0.45 + 0.65 f_{\text{reach}}\bigr)$$

| Skill | Tier / Archetype | Example Preset | Prone 1.2s Aim ($1\sigma$) | Standing 1.2s Aim ($1\sigma$) | Snap Shot 0.5s Stand ($1\sigma$) | Recoil Recovery | Grenade Max-Range Scatter |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `1–2` | Untrained / Panicked Novice | — | `7.81 – 6.18 MOA` | `10.53 – 8.68 MOA` | `18.00 – 15.09 MOA` | `1.60 – 2.21 /s` | `6.50° / 14%` – `5.77° / 12.5%` |
| `3–4` | Basic Conscript / Irregular | `Insurgent Rashid (4)` | `4.77 – 3.56 MOA` | `7.03 – 5.59 MOA` | `12.41 – 9.96 MOA` | `2.90 – 3.63 /s` | `5.19° / 11.2%` – `4.65° / 10.1%` |
| `5` | Baseline Trained Adult (Model Midpoint) | — | `2.57 MOA` | `4.35 MOA` | `7.78 MOA` | `4.39 /s` | `4.14° / 9.0%` |
| `6–7` | Competent Soldier / Veteran | `Cpl. Davis (6)` | `1.78 – 1.18 MOA` | `3.31 – 2.46 MOA` | `5.86 – 4.24 MOA` | `5.16 – 5.95 /s` | `3.65° / 7.9%` – `3.17° / 6.9%` |
| `8–9` | Professional Marksman / SOF | `Sgt. Miller (8)` | `0.76 – 0.50 MOA` | `1.80 – 1.31 MOA` | `2.92 – 1.93 MOA` | `6.76 – 7.57 /s` | `2.70° / 5.9%` – `2.25° / 5.0%` |
| `10` | Elite Tier-1 / Olympic Peak | — | `0.38 MOA` | `1.06 MOA` | `1.34 MOA` | `8.40 /s` | `1.80° / 4.0%` |

*(Note: $1\sigma$ Rayleigh dispersion means `50%` of shots fall within $\approx 1.18\sigma$, `90%` within $\approx 2.15\sigma$, and `99%` (`d100 = 99`) within $\approx 3.03\sigma$.)*

### 2.2 `strength` (`1–10`)
`strength` (`5` = baseline average adult fallback) governs **grenade launch velocity**, **melee torque/drive**, **grappling leverage**, and **carried weight encumbrance**. For throws (`computeMaxThrowSpeedMs`):
$$V_{\max} = 20.8 \cdot (0.68 + 0.064 \cdot \text{strength}) \cdot M_{\text{posture,throw}} \cdot \left(\frac{0.40}{\max(0.12, m_{\text{kg}})}\right)^{0.30}$$

| Strength | Physical Tier | Example Preset | Standing $V_{\max}$ | Standing Max Throw | Crouched Max Throw | Prone Max Throw |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `1–2` | Frail / Severely Underbuilt | — | `15.5 – 16.8 m/s` | `22.6 – 26.4 m` | `16.2 – 19.0 m` | `8.5 – 10.0 m` |
| `3–4` | Slight / Below-Average Adult | — | `18.1 – 19.5 m/s` | `30.6 – 35.1 m` | `22.0 – 25.3 m` | `11.6 – 13.3 m` |
| `5` | Average Fit Adult (Model Midpoint) | `Insurgent Rashid (5)` | `20.8 m/s` | `39.9 m` | `28.8 m` | `15.1 m` |
| `6–7` | Athletic / Strong Soldier | `Sgt. Miller (6)`, `Cpl. Davis (7)` | `22.1 – 23.5 m/s` | `45.0 – 50.5 m` | `32.5 – 36.4 m` | `17.1 – 19.2 m` |
| `8–9` | Heavy Strength Athlete / Powerlifter | — | `24.8 – 26.1 m/s` | `56.2 – 62.3 m` | `40.6 – 45.0 m` | `21.4 – 23.8 m` |
| `10` | Peak Human / Elite Javelin-Quarterback Arm | — | `27.5 m/s` | `68.7 m` | `49.6 m` | `26.2 m` |

### 2.3 `posture` (`Standing`, `Crouched`, `Prone`)
| Parameter | Standing | Crouched | Prone | Source |
| :--- | :--- | :--- | :--- | :--- |
| Firearm Sway Multiplier ($M_{\text{posture}}$) | `3.0x` | `1.8x` | `1.0x` | `ballistics.js` |
| Aim Fatigue Onset / Rate (`s` / `+mult/s`) | `4.0s` / `0.08` | `6.0s` / `0.08` | `10.0s` / `0.03` | `ballistics.js` |
| Recoil Stance Coupling | `1.0x` | `1.45x` | `2.1x` | `ballistics.js` |
| Recoil Recovery Multiplier | `1.0x` | `1.15x` | `1.35x` | `ballistics.js` |
| Firearm Muzzle Height (`m`, $h_m = \text{heightCm}/100$) | `0.84 * h_m` | `0.54 * h_m` | `0.28 m` | `map/geometry.js` |
| Grenade Release Height (`m`) | `0.88 * h_m` | `0.58 * h_m` | `0.30 m` | `explosives.js` |
| Grenade Throw Speed Mult ($M_{\text{posture,throw}}$) | `1.0x` | `0.85x` | `0.62x` | `explosives.js` |
| Bounding Height Above Ground (`m`, scaled by $h_m/1.75$) | `0.05 – 1.82` | `0.05 – 1.18` | `0.05 – 0.42` | `explosives.js` |
| Ground Y Offset in Silhouette Space (`cm`, scaled) | `-105` | `-60` | `-16` | `map/geometry.js`, `explosives.js` |

### 2.4 Body Size (`heightCm`, `massKg`) & Combatant-Owned Gear
* **Tissue Stack Scaling (`buildTissueStack`)**:
  $$\text{bodyScale} = \text{clamp}\!\left(\sqrt{\frac{\text{heightCm}}{175} \cdot \frac{\text{massKg}}{78}},\; 0.75,\; 1.45\right)$$
* **Silhouette Vertical Scaling**: Target silhouette Y coordinates scale by $\text{heightCm}/175$, while X width stays at `1.0`.
* **Recoil Mass Coupling**: $\text{shooterMassScale} = \text{clamp}(\text{massKg} / 78, 0.75, 1.25)$ scales uncompensated recoil climb inversely.
* **Systemic Shock Normalization**: $\text{massNorm} = \text{clamp}(78 / \max(30, \text{massKg}), 0.7, 1.3)$.
* **`zeroRangeM`**: Optic zero distance solved in ICAO air ($15^\circ\text{C}$, $1.225\text{ kg/m}^3$, windless) via 24-iteration bisection on `integrateTrajectory()`.
* **`muzzleDevice`**: `none` ($k_{\text{gas}}=1.55$, climb `1.00`), `flash_hider` ($1.45$, `0.94`), `suppressor` ($1.15$, `0.80`), `brake` ($0.72$, `0.58`).
* **`choke`**: Multi-pellet Gaussian $1\sigma$ base cone (`none`/`cylinder = 34.0 MOA`, `improved_cylinder = 26.0 MOA`, `modified = 20.0 MOA`, `full = 14.0 MOA`), multiplied by `ammo.patternModifier`.

### 2.5 Physical Capability Benchmarks (`js/physique.js`)
* **`computePhysicalProfile(combatant, dbOrCarried)`**: Computes both a healthy, rested, unloaded Standing baseline and live effective values factoring carried kit (`computeEncumbranceProfile`), fatigue (`fatigue.js`), wounds, limb amputations, and active terrain:
  * **Lift, Carry & Drag**: 2-Hand Max Lift $L_{2\text{H}} = \bigl(0.45 + 0.22\,\text{str}^{1.05}\bigr) \cdot \bigl(78\,(m_{\text{kg}}/78)^{0.68}\bigr)$ scaled by arm/leg condition (`animals 1.15×`), **Fireman Carry** ($0.68\,L_{2\text{H}}$), **Casualty/Object Drag** ($0.92\,L_{2\text{H}}$), **1-Hand Lift** ($1.95 \cdot \text{baseLoadKg}$), `400 g` / `2 kg` throw ranges (`computeMaxThrowSpeedMs`), and **Grapple Power** (`computeGrapplePower`).
  * **Speed, Jump & Posture Shifts**: Evaluates Walk, Tactical Jog, Sprint, and Prone Crawl speeds via `computeCombatantMoveSpeedMs()`, standing Broad Jump / Vertical Leap, visual-motor choice reaction latency (`ms`), and Drop-Prone / Stand-Up timing (`s`).
  * **Sprint Burst & Endurance Simulation**: Steps `stepFatigueAndAdrenaline()` forward in `0.5 s` increments until anaerobic sprint throttling (`anaerobicReservePct < 10`) to report exact max sprint time (`s`) and distance (`m`), plus `5 s`-stepped Tactical Jog sustainability (`Sustainable 60+ min` when aerobic demand stays below ceiling, or exact exhaustion time in minutes under heavy load), recovery time (`10% → 90%`), and hypoxic breath-hold window (`26 + 6.8·End` scaled by `SpO2`, blood loss, and aerobic fatigue).

### 2.6 Character Generation & Non-Combat Profession Skills (`js/character-gen.js`)
* **Truncated Gaussian Rolling (`rollGaussianStat`, `rollCorrelatedBody`, `rollAppearanceTrait`)**: Uses Box–Muller normal sampling centered on `5.0 + attrShift` ($\sigma = 1.35$, rounded to `0.5` steps in `[1, 10]`) for human `strength`, `agility`, and `endurance`. Adult height is drawn from $\mathcal{N}(174 + 1.6(\text{STR}-5),\; 8.5^2)\;\text{cm}$ (`148–206 cm`), and body mass from $h^2 \cdot \text{BMI}$ with $\text{BMI} = 22.8 + 1.15(\text{STR}-5) - 0.45(\text{END}-5) + \mathcal{N}(0, 2.2^2)$.
* **22 Professions & 12 Orthogonal `nonCombatSkills` (`CHARACTER_PROFESSIONS`, `NON_COMBAT_SKILL_CATALOG`, `getEffectiveNonCombatSkill`)**: Generates both combat skills and `combatant.nonCombatSkills` (`medicine`, `stealth`, `perception`, `athletics`, `survival`, `mechanics`, `electronics`, `explosives`, `persuasion`, `deception`, `animals`, `piloting`), editable in both the Character Generator and Data Manager Character Sheet. `getEffectiveNonCombatSkill(combatant, skillKey, db)` applies live medical/fatigue impairment deltas from `computeEffectiveCapabilities()` and falls back seamlessly to general `skill` whenever a non-combat entry is unset (`null`).
* **Smart Loadout & Spawn (`suggestGearForProfession`, `buildCombatantFromDraft`)**: Matches profession regex hints against live `db.weapons`, `db.ammo`, `db.meleeWeapons`, `db.shields`, `BODY_ARMOR_PRESETS`, and `HELMET_PRESETS`, then places the new combatant at an unoccupied coordinate near `db.map.viewCenterX/Y`.

### 2.7 Era-Aware Price List & Wage-Index Economy (`js/economy.js`)
* **Wage-Anchored Relative Economics (`ECONOMY_ERAS`, `ECONOMY_CATALOG`, `evaluateEconomyCatalog`)**: Stores every catalog item's baseline cost as an era-band fraction/multiple of an average unskilled worker's Monthly Wage (`mw` across `premodern`, `industrial_1800s`, `interwar_ww2`, `modern`, `scifi`), multiplied by category-specific Market Scarcity (`ECONOMY_MARKETS`) and Quality (`ECONOMY_QUALITIES`) factors, then multiplied by the era's `monthlyWageBase` (or GM `customMonthlyWage`).
* **Era Formatting & Live DB Gear Valuation (`formatEraCurrency`, `formatWageReference`, `buildLiveDbPriceEntries`)**: Formats authentic `£/s/d` (`1£ = 20s = 240d`), `gp/sp/cp` (`1 gp = 10 sp = 100 cp`), historical/modern `$`, `Cr`, or custom currencies alongside human work-time equivalents (`22 workdays / 176 hrs` per month). Dynamically prices every live entry in `db.weapons`, `db.ammo`, `db.meleeWeapons`, `db.shields`, `db.armors`, and `db.explosives`, integrates with `Negotiation & Bargaining` (`appHooks.openNegotiationWithPrice`), combatant `Inventory`, and `queryGeminiForEconomyItem()` (`js/ai-fill.js`).

---

## 3. Encounter Clock & In-Flight Projectiles (`js/app/clock.js`)

* **Clock Advancement**: Stepping `+0.1s`, `+1.0s`, or `Next Event` advances `db.clock` (`1 ms` internal precision, `0.1 s` readout), steps sequential combatant `actionQueue` tasks, concurrent `moveQueue` locomotion, medical physiology, active burns, active grappling holds (`stepActiveClinches`), smoke plumes, and active projectiles simultaneously:
  * **Staged Attack Queue Resolution**: When queued `Fire Shot` / `Aim` or standing `Melee Strike` orders complete, `clock.js` stages the shot/strike into the active workbench (`workbench-combat.js` / `melee-panel.js`) rather than firing on random hidden rolls, letting the GM/player enter tabletop `d100` rolls before resolution.
  * **Grenades (`db.map.activeExplosives`)**: Track `elapsedSec` across `flying` → `armed` (`elapsedSec >= flightTimeToGroundSec`) → `detonated` (`elapsedSec >= fuseSec`).
  * **Long-Range Bullets (`db.map.activeBullets`)**: Shots with `max(timeOfFlight) >= 0.20 s` enter real-time flight (`status: 'flying'`) with animated cyan map tracers and resolve impact once `elapsedSec >= impactTimeSec`.

---

## 4. Species Silhouettes, Custom Types & Interactive Silhouette Studio (`js/species.js`, `js/app/silhouette-studio.js`)

* **Directory Layout (`assets/silhouettes/{species}/{pose}-{aspect}.svg`)**:
  * Each limb `[data-zone]` and `[data-organ]` bone/artery carries `data-limb` (`right_arm`, `left_arm`, `right_leg`, `left_leg` on humans; `front_right`, `front_left`, `rear_right`, `rear_left` on animals) and unscaled stump anchor `data-stump="x,y"`, allowing `renderTargetSVG()` to hide amputated limbs, draw stump markers, and exclude lost limbs from live raytracing.
  * **`human/`**: Shooter/Standing silhouettes (`standing`, `crouched`, `prone`) plus four 8-directional melee fighter guards (`melee-1h`, `melee-2h`, `melee-shield`, `crouched-melee`).
  * **Animal Subdirectories (`canine/`, `feline/`, `boar/`, `bear/`, `deer/`, `horse/`)**: 8 directional SVGs per posture (`standing`, `prone`, plus `reared` for `bear`), scaled by `target.heightCm / species.refHeightCm`.
* **Custom Target Types (`db.customSpecies`), Custom Silhouettes (`db.customSilhouettes`) & Multi-Angle Silhouette Studio**:
  * `normalizeSpeciesDef()` + `syncCustomSpeciesCatalog()` register custom species seamlessly alongside built-in species across combat, ballistics, melee, medical, and tracking; `loadSilhouetteSvg()` checks `db.customSilhouettes[packKey][aspect]` first before falling back to starter disk `.svg` assets.
  * **Silhouette Studio (`partials/modals/silhouette-studio.html`)** works on both saved custom entries and **built-in default packs** (`human/standing`, `canine/standing`, `vehicles/mbt`, etc.), supporting polygon/rect/ellipse drawing, vertex handle dragging, X-Ray organ/module inspectors, **Auto-Fit Bounds** (`groundYByPosture`, `maxHeightByPosture`, `defaultAimYByPosture`, `boxWidthByPosture`), L↔R horizontal mirroring (`Mirror → Opposite` swapping limb/wheel keys), and live SVG `isPointInFill` ray hit testing.
* **Quadruped Ballistic & Medical Physics**: `computeMaxBloodVolumeMl()` (`70 mL/kg` clamped down to `4 kg`) and `computeBurnAreaStats()` scale blood volume (`2,660 mL` canine vs `20,300 mL` grizzly vs `35,000 mL` horse) and burn area accurately, while thick hides (`boar`, `bear`) increase surface `data-skin-cm`. Six innate `natural` weapons integrate into melee/timeline queues, `canCombatantShoot()` prevents animals from firing guns/throwing grenades, and `computeMeleeProbabilities()` routes animal defenders to `Dodge / Evade`.

---

## 5. Global Realism & Difficulty Settings, Map Objects, Notebook & Player Map

* **Realism & Difficulty Multipliers, Genre Profiles & Medical Era (`js/settings.js`, `db.gameSettings`)**: 9 pure normalized multipliers (`1.00×` Realistic Baseline defaults), 4 difficulty presets (`realistic`, `cinematic`, `heroic`, `hardcore`), 8 **Genre / Era Profiles** (`modern_realistic`, `modern_survival`, `ww2`, `noir_pulp`, `lovecraft`, `medieval`, `fantasy`, `scifi`) gating UI visibility (`applyGenreUiVisibility`) + bundled `data/*.json` pack loading (`1920s-noir.json`, `fantasy.json`, `sci-fi.json`, `ww2.json`, `historical-medieval.json`, `1800s-wild-west.json`, `modern-default.json`), and 5 **Medical Era** ceilings (`medieval` → `scifi`), persisted and JSON-transferable via `includeSettings` in `js/data.js`:
* **Supernatural Traits, Directed Energy, Energy Shields, Cyberware & Magic (`js/scifi.js`, `js/magic.js`, `js/species.js`)**: `resolveCombatantPhysiologyTraits()` controls bloodless/painless/non-breathing/stun-immune/regeneration mechanics and elemental/material weaknesses (`fire`, `silver`, `cold_iron`, `emp`, `radiant`, `salt`); `evaluateDirectedEnergyPropagation()` + `evaluateDirectedEnergyTerminal()` handle Beer–Lambert-attenuated lasers, plasma bolts, and `3.5×` shield-draining EMP pulses; `CYBERWARE_CATALOG` & `ENERGY_SHIELD_PRESETS` integrate with clock regeneration and capability modifiers; `resolveMagicCast()` couples fantasy spells and alchemical brews to anaerobic fatigue, bloodletting (`mL`), and sanity checks.
* **Black-Powder & Mounted Cavalry (`js/app/workbench.js`, `js/movement.js`, `js/melee.js`)**: `isBlackPowder` adds RH/wet-fog misfire probability and spawns wind-drifted muzzle smoke clouds; `mountId` + `syncMountedRiders()` couples rider/mount movement and mounted melee lance/charge kinetic shock inertia.
* **Planetary Gravity (`environment.gravityG`) & Vacuum (`pressureHpa -> 0`)**: `db.environment.gravityG` (`0.05–5.0 g`) scales vertical ballistic gravity acceleration in `js/ballistics.js`, grenade & launcher flight + max ranges in `js/explosives.js`, lift/jump/throw curves in `js/physique.js`, and tire normal loads / G-telemetry in `js/vehicles.js`. Below `50 Pa` (`0.5 hPa`), air density ($\rho = 0$) eliminates aerodynamic drag/wind/spin drift and airborne acoustic detection (`js/detection.js`), and Kinney–Graham airblast drops to `0 kPa` below `1.5 hPa`.
  * **Skill Scaling**: $\text{skill}_{\text{eff}} = \text{clamp}(\text{skill}\cdot m_{\text{skill}},\, 1,\, 10)$ before subtracting scaled capability penalties.
  * **Proportional-Hazard Survival (`scaleSurvivalProb`)**: Scales mortality odds without boundary clipping as $p_{\text{surv}}' = \text{clamp}\bigl(p_{\text{surv}}^{\,m_{\text{dead}}},\, 0.005,\, 0.999\bigr)$ (`criticalTimeSec / m_dead`), invariant across burst/pellet multiplications since $\prod p_i^{m} = (\prod p_i)^m$.
  * **Complement-Hazard Event Scaling (`scaleEventProb`)**: Scales acute incapacitation, unconsciousness, and physical knockdown probability via $p_{\text{evt}}' = 1 - (1 - p_{\text{evt}})^{m_{\text{eff}}}$, vanishing cleanly to `0` when set to `0.00×`.
  * **Bleed, Care, Pace & Hazards**: Multiplies hemorrhage `bleedRateMlSec` by `bleedRateScale`, IV/clot/decay & first-aid coverage by `medicalCareScale`, OODA/solution/action speed by `actionPaceScale`, dispersion/recoil climb by `aimDispersionScale`, and burn/chemical/electric/radiation loads by `hazardSeverityScale`.
* **Map Objects, Traffic & AI Map Autofill (`js/map-objects.js`, `js/ai-fill.js`)**: Tactically interactive 2D props (`Natural`, `Furniture`, `Containers & Camp`, `Wrecks & Vehicles`, `Traffic`) contributing material cover penetration, sightline attenuation, movement speed scaling, ignite/flip state changes, plus Gemini prompt-to-scene generation (`queryGeminiForMap`, `queryGeminiForVehicleMap`).
* **GM Notebook & Player Map (`js/notebook.js`, `player.html`, `js/player-sync.js`, `js/player-view.js`)**: Persistent searchable/pinned/tagged GM notes (`db.notes`) included in selective JSON transfer; `BroadcastChannel` + `localStorage` one-way sanitized state sync driving the player-only second monitor display.

---
[← Technical Index](../../TECHNICAL.md) · [Next: Ballistics Physics →](ballistics.md)
