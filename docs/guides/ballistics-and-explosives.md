# Ballistics, Direct Hits & Explosives

> **Technical Reference:** [Internal, External & Terminal Ballistics](../technical/ballistics.md) · [Explosives & Thermal Burns](../technical/explosives-and-burns.md)

---

## 1. Target Plane, Aiming & X-Ray
* Click anywhere on the **Target Plane** (or pick presets: `Center Mass`, `Head`, `Neck`, `Pelvis`, `Origin`) to move the Point of Aim (POA).
* Switch target aspect across all 8 compass views (`Front`, `Front-Right`, `Side-Right`, `Back-Right`, `Back`, `Back-Left`, `Side-Left`, `Front-Left`), or let **Sync Geo** track the 2D map automatically.
* Toggle **X-Ray** to inspect internal organ and bone geometry stored directly in `assets/silhouettes/*.svg`.

## 2. Full Ballistics Mode
1. **Geometry & Atmosphere**: Set Range, Elevation, Azimuth, Latitude, and Atmosphere/Wind/Visibility (including planetary **Gravity (`g`)** and **Pressure down to `0 hPa`** hard vacuum, plus **Moon / Mars** presets when Sci-Fi Mode is enabled). Low visibility, fog, and smoke plumes along the sightline widen aim sway and pointing dispersion, while hard vacuum removes air drag, spin drift, wind push, and airborne blast waves.
2. **Long-Range Precision & Marksmanship (`marksmanship` `1–10`)**: Beyond point-blank zero, gravity drop, drag, crosswind, elevation angle, and spin/Coriolis drift deflect uncompensated shots. Click **Calc Hold (X.Xs)** (or queue **Calculate Firing Solution**) to spend real Encounter Clock time computing elevation/windage hold (`MOA`), toggling **Apply Hold** in Simple mode or inspecting factor errors and manual MOA dials under **Advanced ▾**. Solutions flag **Stale** if fighters move significantly, gear changes, or wind shifts.
3. **Shot, Remembered Aim Time & Roll**: Set **Aim Time (s)**, optional **d100 Roll (1–100)** (`1` = dead center of Rayleigh cone, `100` = outer edge, blank = Auto), and **Clock Dir** (`1:00–12:00` or Random). Aim actions remember accumulated `aimState` against the current target/weapon for the next attack instead of forcing you to manually track prior aim seconds (cleared automatically on target switch, heavy movement/sprint, weapon swap, or after firing).
4. **Fire Modes & Staged Queued Shots**:
   * **Single Shot (1 rd)** / **Auto Burst (0.5 s)** / **Custom Burst (1–30 Shots)**: Follow-up shots step by `60 / cyclicRpm`, accumulating recoil climb and lateral walk with `skill`/`posture`/`muzzleDevice` recovery.
   * **Queued Shots Stage Instead of Auto-Rolling**: When a queued `Fire Shot` / `Aim` finishes on the Encounter Clock, it stages its saved weapon/mode/target parameters into the Ballistics Workbench so players can enter their physical `d100` roll before clicking **Fire / Simulate**.
5. **In-Flight Projectiles**: Long-range shots (`TOF >= 0.20 s`) enter real-time flight on the Encounter Clock with animated map tracers and an **Impact Now** override.
6. **3D Ray Propagation, Knockdown, Suppression & Luck**: Every bullet, pellet, and fragment traces chronologically across the full 2D map through cover barriers, armor, and bystanders. Overpenetrating rounds continue downrange as dashed orange trails; click **Inspect Wound** in **Downrange & Multi-Target Hits** to switch the Target Plane and overrides to any struck victim. Near-miss bursts and nearby detonations accumulate **Suppression / Pinning** (`Suppressed` / `Pinned` / `Pinned / Shaken`) on defenders (`Rally / Clear` in Medical or automatic recovery on the Encounter Clock), while combatants with **Luck / Grit Tokens** can spend `1 ★` on shooting (`-25 d100`) or incoming trauma (`Use 1 Luck`: halves incapacitation & bleeding to a **Flesh Wound**). High-velocity impacts also compute **Knockdown %** (`roll <= Knockdown %` drops standing/crouched targets `Prone` and clears `aimState` / `meleePrep`).

## 3. Multi-Shot Bursts & Shotguns
* **Bursts**: Every round appears as a numbered marker (`1..N`) along the recoil path. Click any dot or **Burst Summary Bar** pill to inspect individual shot layers, while the summary aggregates combined hits, energy, `Bullet Retained / Lodged` flags, incapacitation %, critical window, and 4-tier survival %.
* **Shotguns (`12ga` Buckshot, Birdshot & Slugs)**: Internal ballistics accelerates the full payload (`pelletCount * massGrains + wadMassGrains`) across `boreDiameterMm` with zero spin inertia (`barrelTwistInches = 0`). External ballistics traces each spherical pellet (`SPHERE`) using a shared shell POI plus an independent 2D Gaussian choke pattern cone.

## 4. Cover, Armor Overrides & Terminal Recalculation
* Penetration solves sequentially: **Cover(s) → Body Armor / Helmet → Body Tissues**.
* **Cover Material** defaults to **`Auto (From Map)`**, automatically inserting every intersected map wall at the ray's height with horizontal + vertical obliquity.
* Cover, Body Armor, and Helmet overrides are stored **per combatant** (`terminalOverridesByCombatant`). Change protection on any victim and click **Recalculate Terminal** without re-rolling dispersion or recoil.

## 5. Place Hit (Direct) Mode
* Skips attack rolls to test arbitrary **Ballistic Projectiles**, **Melee Cuts** (full multi-zone laceration path), **Melee Pierces**, **Melee Blunt** impacts, or **Thermal / Burn** exposures (`Spot`, `Region / Limb`, `Exposed Half-Zone`, `Whole Facing Body`, `Custom TBSA %`).
* Use **Evaluate Placed Hit** for instant testing or **Ignite / Start Active Burn** to run live fire escalation on the Encounter Clock.

## 6. Explosives, Grenades & Launchers
* **Throw (Arc + Fuse)**: Hand throw range/speed scale with `strength` (`1–10`) and `posture`; scatter scales with `throwSkill`. Traces 3D drag, wall ricochets, ground bounces, and fuse countdown on the Encounter Clock.
* **Launch (GL)**: Supports standalone (**M79**, **Milkor MGL-140**) and underbarrel (**M203/M320**, **GP-25**) launchers (`Direct` flat vs `High-Angle` mortar arcs). Impacts inside **`armingDistM`** (`14–15 m`) hit as **Unarmed Duds** (~`600 J` blunt kinetic impact); armed **M433 HEDP** direct hits fire a shaped-charge jet alongside blast and frags.
* **Place Explosion (Instant)**: Detonate any munition immediately at custom `(X, Y, Z)` coordinates.
* **Molotov Cocktails & Smoke**: Molotovs shatter on first wall/ground impact (`2.8 m` burning pool for `45 s` + radiant flash cone); **M18 / RDG-2B** smoke canisters emit wind-drifted Gaussian plumes.
* **Blast & Fragmentation**: Combines Kinney–Graham airblast (`kPa` with ground reflection and wall diffraction shielding) with Gurney solid-angle fragments (`Fragment` terminal type) traced against every victim's 8-aspect SVG silhouette.

## 7. Directed-Energy Weapons & Black-Powder Firearms
* **Directed Energy (`Thermal Laser`, `Magneto-Plasma`, `EMP / Ion Disruptor`)**: Loaded via Data Manager (`energyWeaponType`) or the **`data/sci-fi.json`** pack (`LR-9 Laser Carbine`, `P-4 Plasma Carbine`, `EM-12 EMP Disruptor`). Laser & EMP pulses propagate speed-of-light with zero drop; laser irradiance is attenuated by Beer–Lambert fog, rain, and smoke plumes while solid opaque walls block optical beams (`glass` passes beams with attenuation). EMP discharges drain/overload **Energy Shields (`3.5×`)** and short out powered cyberware & vehicle electronics.
* **Black-Powder Ignition & Muzzle Smoke (`isBlackPowder` / `black_powder_*`)**: Firing flintlocks, muskets, or percussion black-powder weapons in high humidity (`>= 74% RH`) or wet fog rolls a damp-powder misfire check (`Luck` guarantees ignition), and every black-powder shot spawns a lingering white sulfurous muzzle smoke cloud onto the 2D tactical map.

---
[← Map & Timeline](map-and-timeline.md) · [Next: Melee & Grappling →](melee-and-grappling.md)
