# tactsim-js

A zero-dependency, physics-driven Game Master (GM) workbench for running realistic tactical tabletop RPGs (inspired by *Phoenix Command* and *GURPS*), built in modular vanilla ES2022+ JavaScript, HTML5, CSS3, and inline SVG.

---

## Quick Start

Because the app uses `<script type="module">` and fetches HTML partials and SVG silhouettes, serve the repository over any static HTTP server (no build step or `npm install` needed):

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000/index.html` in a modern browser.

All combatants, gear, presets, overrides, and encounter clock state persist automatically in `localStorage` (`ballistica_ttrpg_db_v1`). Use **Export JSON** to selectively export specific categories, individual entries, or scene state into separate JSON packs, **Import JSON** to **Merge into Existing** data (`Overwrite`, `Skip`, or `Duplicate as Copies`) or **Replace Entire Database**, or **Reset Defaults** in the top bar to restore factory presets (`schemaVersion: 15`).

---

## GM Usage Guide

### 1. 2D Tactical Map, Encounter Clock & Combatant Panels
* **2D Overhead Map (Main View)**:
  * Displays all combatants and cover obstacles on a **`1 m` grid** (thinning smoothly when zoomed out, zoom `6–300 m` via scroll wheel or `+`/`−`/`Fit`, drag background to pan).
  * Tokens show **position**, **facing wedge/handle** (`0° = North`, `90° = East`), **role rings** (amber Attacker `[A]`, red Target `[T]`), and **posture footprint** (`Standing`, `Crouched`, `Prone`). Drag a token to move (`Shift` snaps to `0.5 m`), drag the forward nose dot to rotate (`Shift` snaps to `15°`), or edit coordinates/facing/posture in the selection bar below the map.
  * **Walls & Stance-Height Cover**: Switch to **Add Wall / Cover**, pick material, thickness (`mm`), and stance height (**Prone `0.45 m`**, **Crouching `1.10 m`**, or **Standing Wall `2.40 m`**), and click-drag on the map to place cover segments (auto-returns to **Select / Move**). Click any wall or its label to edit its label/material/thickness/height, drag endpoints to resize, drag the wall to move, or delete it.
  * **3D Ray Propagation, Overpenetration & Multi-Target Hits**: Every simulated shot, burst round, shotgun pellet, and explosive fragment traces chronologically across the entire 2D map through cover barriers, armor, combatants (against their 3D posture & relative facing silhouette), and ground. Shots that miss or **overpenetrate** continue as dashed orange trails downrange to strike secondary cover or bystanders, updating map stop/exit markers, per-token hit summaries, and the **Downrange & Multi-Target Hits** panel. Clicking **Inspect Wound** on any struck combatant switches both the Wound UI, **Target Plane** silhouette (showing exact hit dots from that combatant's incoming facing angle), and **Armor & Cover Overrides** to that specific victim.
  * When **Sync Geo** is active, **Range (`m`)**, **Azimuth (`°`)**, and **Target Aspect** (all 8 compass views: `Front`, `Front-Right`, `Side-Right`, `Back-Right`, `Back`, `Back-Left`, `Side-Left`, `Front-Left`) automatically follow Attacker ↔ Target placement and facing.
* **Hideable Side & Bottom Panels**: Use **Hide** inside **Combatant Tracker** / **Ballistics Workbench**, or toggle **Combatants** / **Ballistics & Med** in the top bar and the **Action Timeline** drawer at the bottom to expand the map cleanly.
* **Top Bar (`T+ MM:SS.Xs`) & Action Timeline**: Advance real-time action queues, grenade flight/fuse timers, and long-range bullet flight (`TOF >= 0.20s`) by `+0.1s`, `+1.0s`, or `Next Event`. Active flying grenades and in-flight long-range bullets appear inside the **In-Flight Projectiles** swimlane (and animate on the 2D map) and are automatically removed from the tracker upon detonation or impact (click any chip's `×` to cancel/remove early).
* **Combatant Cards**: Switch **Posture** (`Standing`, `Crouched`, `Prone`), queue timed actions (`+ Action`), and click **Set Attacker** / **Set Target** to assign the active matchup.
* **Data Manager (`Manage Data`)**: Create or edit **Characters** (height, mass, skill `1–10`, strength `1–10`, zero range, muzzle device, shotgun choke, body armor, helmet), **Weapons** (base firearm templates: sight height, barrel length, twist `in` or `0` for smoothbore, MOA accuracy, mass, cyclic RPM), **Ammunition** (projectile mass/dimensions, pellet count, bore diameter, wad mass, pattern multiplier, BC, `G1`/`G7`/`SPHERE` drag model, terminal type, case capacity, propellant charge & class), **Explosives** (mass, explosive filler & TNT RE factor, Gurney constant, fragment count & mean mass, fuse time, blast & frag radii), and **Environment Presets**.

### 2. Target Plane, Aiming & X-Ray
* Click anywhere on the **Target Plane** (or pick presets like `Center Mass`, `Head`, `Neck`, `Pelvis`, `Origin`) to move the Point of Aim (POA).
* Switch target aspect across all 8 directions (`Front`, `Front-Right`, `Side-Right`, `Back-Right`, `Back`, `Back-Left`, `Side-Left`, `Front-Left`), or let the 2D map pick it automatically.
* Toggle **X-Ray** to inspect internal organ and bone geometry stored directly inside `assets/silhouettes/*.svg`.

### 3. Simulation Modes
* **Full Ballistics**:
  1. Set **Engagement Geometry** (Range, Elevation, Azimuth, Latitude) and **Atmosphere, Wind & Visibility** (Temp, Pressure, Humidity, Wind, and **Visibility (m)**, or load a preset such as *Dusk / Light Fog*, *Dense Fog*, or *Moonless Night*). Low visibility and smoke clouds along the line of sight realistically widen aim sway and pointing dispersion.
  2. Set **Aim Time (s)** and optional player **d100 Roll (1–100)** (`1` = dead center of the shooter's Rayleigh dispersion cone, `100` = outer edge, blank = Auto) and **Clock Dir** (`1:00–12:00` or Random).
  3. Choose **Fire Mode**:
     * **Single Shot (1 rd)**: Fires 1 round (or 1 multi-pellet shotgun shell).
     * **Auto Burst (0.5 s)**: Fires the number of rounds/shells dictated by the weapon's `cyclicRpm` inside a `0.5 s` window. Shot #1 uses the player `d100 Roll`; follow-up shots accumulate physical recoil climb and lateral walk while the shooter recovers between shots according to `skill`, `posture`, `massKg`, and `muzzleDevice`.
     * **Custom Burst (N Shots)**: Simulate an exact number of trigger pulls (`1–30`).
  4. **In-Flight Long-Range Shots**: Shots with `Time of Flight >= 0.20 s` enter real-time flight instead of resolving instantly—showing live countdowns in **In-Flight Bullets** (right under **Simulate Shot**) and the **Action Timeline** plus moving tracer dots on the 2D map. Step time forward (`+0.1s`, `+1.0s`, or `Next Event`) or click **Impact Now** to resolve impact and populate the wound profile.
* **Place Hit (Direct)**:
  * Skips ballistic/melee attack rolls so you can place arbitrary **Ballistic Projectiles**, **Melee Cuts / Slashes** (rendering full-length cut paths across crossed body zones & organs), **Melee Pierces / Stabs**, **Melee Blunt / Crush** impacts, or **Thermal / Burn** exposures (`Spot`, `Region / Limb`, `Exposed Half-Zone`, `Whole Facing Body`, or `Custom TBSA %`, rendered as body-clipped thermal size overlays). Use **Evaluate Placed Hit** for instant testing or click **Ignite / Start Active Burn** (with one-click **Extinguish** on Combatant Cards & Medical modal) to let fire escalate over time on the Encounter Clock.
* **Explosive / Grenade**:
  * Switch to **Explosive / Grenade** to throw fuse-delayed grenades (**Throw (Arc + Fuse)**) or evaluate instant standalone detonations (**Place Explosion (Instant)** at custom `(X, Y, Z)` coordinates). Click **Pick Point on Map** to set coordinates directly on the 2D tactical map.

### 4. Inspecting Multi-Shot Bursts & Shotguns
* **Bursts**: Every shot appears as a numbered marker (`1..N`) along the recoil path. Click any marker on the target or any pill in the **Burst Summary Bar** (positioned directly above the Wound UI) to view that round's individual readout, recoil offset, wound profile SVG, and tissue layer table, while the summary grid aggregates combined hits, total energy, trauma flags (including `Bullet Retained / Lodged` when a projectile stops inside tissue), incapacitation %, critical window, and 4-tier survival %.
* **Shotguns (Buckshot, Birdshot & Slugs)**:
  * **Cpl. Davis** comes pre-equipped with the **Benelli M4 (NATO 12ga Tactical)**, `Improved Cylinder` choke, and **12ga 00 Buckshot (9-Pellet, Mil M162)** for immediate testing; `#4 Buckshot (27-Pellet)`, `#7.5 Birdshot (350-Pellet)`, and `1oz Foster Slug` presets are also included under **Ammunition**.
  * Internal ballistics accelerates the full payload (`pelletCount * massGrains + wadMassGrains`) across the shotgun bore (`boreDiameterMm`) with zero spin inertia (`barrelTwistInches = 0`). External ballistics traces each pellet separately using spherical drag (`SPHERE`), a shared shell POI (gun + shooter + recoil), and an independent 2D Gaussian choke pattern cone + velocity variance.

### 5. Cover, Armor Overrides & Terminal Recalculation
Penetration is evaluated in order: **Cover → Body Armor / Helmet → Body Tissues**.
* Each character wears user-editable **Body Armor** & **Helmet** presets from **Data Manager → Armors** (`NIJ IIIA Soft Kevlar`, `NIJ III UHMWPE`, `NIJ III AR500 Steel`, `NIJ IV Ceramic`, `ACH Kevlar`, `High-Cut UHMWPE`, `SSh-68 Steel`, `Altyn Titanium`, plus historical Gambeson, Chainmail, Brigandine, Steel Cuirass, Nasal/Great Helms, or custom armor/helmets you create).
* Inside **Terminal Ballistics & Wound Profile**, **Cover Material** defaults to **`Auto (From Map)`**, which automatically injects all map cover walls intersected at the shot ray's height (including multiple consecutive walls and impact obliquity). Cover, Body Armor, and Helmet overrides are stored per combatant (`terminalOverridesByCombatant`) so you can inspect any primary or downrange victim, tweak their protection, and click **Recalculate Terminal** without re-rolling dispersion or recoil.

### 6. Explosives, Grenade Throws & Detonation Physics
1. Select the throwing combatant with **Set Shooter** (throw distance and velocity scale with character `strength` `1–10` and `posture`, while dispersion scales with `skill`).
2. Switch to **Explosive / Grenade**, pick a munition preset (**M67**, **RGD-5**, **F-1**, **MK3A2** concussion, or **Molotov Cocktail** incendiary), and enter or **Pick Point on Map** for the target coordinates.
3. For **Throw (Arc + Fuse)**, set optional **Throw d100 (1–100)** and **Clock Dir**, then click **Throw Grenade (Fuse X.Xs)** (or **Throw Molotov (Shatters on Impact)**) to trace its 3D trajectory, air drag, and wall/ground ricochets. Thrown frag/concussion grenades count down until their fuse expires; **Molotov Cocktails** shatter immediately on first wall or ground contact (`BURNING`), igniting fuel pools (`2.8 m` splash + radiant flash cone) for splash & thermal burns (triggering **Parkland capillary fluid shift** & **Thermal Inhalation** shock treated via **IV Resuscitation** & **Oxygen**). Click **View Blast** on any detonated ordnance to revisit its effects later.
4. For **Place Explosion (Instant)**, set **Map X**, **Map Y**, and **Height Z (m)** (e.g., ground or mid-air burst), then click **Place & Detonate Now**.
5. **Detonation Resolution**:
   * **Blast Overpressure & Cover Shielding**: Evaluates Kinney–Graham chemical airblast peak overpressure (`kPa`) with near-ground reflection and diffractive cover attenuation behind map obstacles, feeding Tympanic Rupture, Blast Overpressure Concussion, and Pulmonary Blast Injury into combined prognosis.
   * **Gurney Fragmentation & Casualty Inspection**: Fragmenting grenades trace 3D solid-angle fragment rays (`Fragment` terminal type) through map cover, armor, and each victim's 8-aspect SVG silhouette; **MK3A2** concussion grenades deliver pure blast trauma with `0` fragments. Inspect each victim in **Downrange & Multi-Target Hits**, switch fragment pills (`P1..PN`) above the Wound UI, and tweak per-victim **Armor & Cover Overrides** just like gunshots.

### 7. Persistent Medical Effects, Vitals & Combat Care
* **Applying Wounds & Roll-Under Incapacitation (`d100 <= Threshold`)**:
  * Simulating shots or explosions lets you preview damage safely first. When ready to injure the combatant(s), enter an optional player/GM `d100` roll (blank = Auto) and click **Apply Wound & Roll** inside **Terminal Ballistics & Wound Profile** (or **Apply All Casualties** inside **Downrange & Multi-Target Hits**).
  * One roll-under `d100` determines the outcome (`roll <= Unconscious %` collapses **Unconscious** / **Dead** on lethal CNS trauma; `roll <= Incap %` triggers specific structural/shock impairment such as **Paralyzed**, **Downed / Forced Prone**, or **Stunned X s**; higher rolls resist collapse while retaining bleeding and capability penalties).
* **Live Physiology on the Encounter Clock**: Wounded combatants show condition badges (`Healthy`, `Impaired`, `Stunned`, `Unconscious`, `Dead (KIA)`) and live vitals (`HR`, `BP`, `SpO2`, active `Bleed mL/s`) on their Combatant Cards and 2D Map tokens. Advancing the Encounter Clock simulates arterial/internal blood loss, ATLS hemorrhagic shock classes, oxygen desaturation from pneumothorax/blast lung, and dynamic shock collapse.
* **Conscious Capability Penalties & Treatments**: Conscious wounded combatants show live penalty lines directly on their Combatant Card (`Shoot`, `Melee`, `Str`, `Speed`), inline warning callouts inside the Workbench (`Attacker` / `Defender` penalties + hover deltas), and a full **Capability Impact Breakdown** inside the **Medical** modal mapping each physiological driver (**Pain Load**, **Concussion**, **Blood Loss**, **Tachycardia**, **Hypoxia**, **Hypotension**, **Arm/Leg Trauma**) to **Effective Skills**, **Strength**, **Aim Sway**, **Recoil Recovery**, **Action Speed**, **Reaction Delay**, and **`Prone`** locks. Click **Medical** on any combatant card to inspect **Combined Critical Window & Live Survival Prognosis** (`Current (With Care)`, `Aid Station`, `Hospital / Surgery`), click any applied wound to view its full wound channel SVG, penetration/energy/cavity stats, and layer-by-layer tissue breakdown, roll **`d100` Survival Checks** (`Roll Survival`), toggle interventions (**Tourniquet**, **Hemostatic Packing**, **Chest Seal / Decompression**, **Airway / O2**, **IV Fluid**) via **Apply Now** or **Queue (Xs)** on a self/buddy medic's timeline (actively extending critical survival windows and boosting live `Current` survival odds), click **Heal** on an individual wound to treat/remove it, or click **Full Heal / Reset**.

### 8. Melee Combat (Modern & Historical)
* **Separated Gear & Skills**: Characters track separate **Shooting Skill** (`skill`) and **Melee Skill** (`meleeSkill`), plus dedicated **Melee Weapon** (`meleeWeapons`: modern Combat Knife, Bayonet, Machete, Tomahawk, Baton, Sledgehammer + historical Rondel, Arming Sword, Longsword, Rapier, Battle Axe, Halberd, Spear, Mace, Warhammer + Unarmed) and **Held Shield** (`shields`: Lexan Riot, Entry Ballistic, Buckler, Heater, Kite) slots in **Data Manager**.
* **Kinematics, Telegraphing & Feinting**: Switch to **Melee Combat**, click the Target Plane SVG to pick an aim spot (and **Swing Direction** `12:00–10:30` for swings), then tune **Telegraph / Commitment (`0–100%`)** (trading longer wind-up exposure time for higher velocity, committed body mass, and energy) or toggle **Feint** (`Melee Skill >= 3`) to delay the defender's reaction at the cost of `+0.22 s` wind-up.
* **Dual `d100` Resolution & Non-Ballistic Armor**: Choose Defender Action (**Weapon Parry**, **Shield Block**, **Dodge / Evade**, or **No Defense**) and optional **Attacker / Defender `d100`** inputs. Click **Strike Now** or **Queue Strike** onto the attacker's Action Timeline; partial parries/dodges redirect the strike outward onto peripheral anatomy and re-evaluate SVG zones. Soft Kevlar resists slashes yet stops narrow thrusts poorly compared to **Anti-Stab Vests**, **Chainmail**, or **Steel/Ceramic Plates**, while **Blunt** blows transfer shock and fracture/concussion impulse even without skin penetration.
* **Melee Preparation & After-Strike Recovery**: Queue one of four timed pre-strike setups (**Seek Opening / Seme**, **Coiled Set / Tame**, **Blade Beat / Bind**, or **Angle / Offline Step**) from the Melee Workbench or **+ Queue Action** modal to trade `0.9–2.0 s` of timeline setup for faster wind-up (`-28%`), tighter accuracy (`+15% Hit` / `+12% Exact`), or suppressed parries/shields (`-18% Parry`) over a `4–5 s` window. Taking real wound trauma or being forced into a weapon parry/dodge breaks your prep—while blocking with an off-hand shield preserves main-weapon prep. Every resolved strike (**Strike Now** or **Queue Strike**) automatically adds a **Recover Guard** action (`0.25–1.65 s`, longest on whiffs/rebounds and heavy swings) to the attacker's timeline (removable via `×`), imposing realistic parry, dodge, shield, and reaction penalties while mid-recovery.

### 9. Visibility, Smoke Screens, Night Vision & Thermal Optics
* **Ambient Illumination & Visibility (`sim-ambient-light` / `sim-visibility`)**: Atmosphere presets and workbench controls separate **Ambient Light** (**Daylight**, **Twilight / Dusk**, **Starlight / Overcast Night**, **Moonless Pitch Dark**) from **Fog / Atmospheric Visibility (`1–10000 m`)**, scaling contrast across gunfights and asymmetrically affecting melee Hit %, Exact %, and Parry/Block/Dodge reactions.
* **Combatant Optics (`visionOptic`)**: Assign **Unaided Eye**, **NVG Gen 2+**, **NVG Gen 3**, **Thermal Monocular (Handheld)**, **Thermal Weapon Sight**, or **ENVG-B Fusion** per combatant in **Data Manager** or straight from the **Shot & Player Roll** / **Melee Combat** optic selector:
  * **NVG Gen 2+ / Gen 3** amplify starlight/pitch-dark sightlines (`95–260 m`) cleanly (and flip up automatically in daylight) yet remain blocked by fog and standard smoke, with slight peripheral FOV penalties in melee.
  * **Thermal (LWIR)** sees clearly in pitch darkness (`450–950 m`), partially cuts through water fog, and pierces standard smoke screens (**M18**, **RDG-2B**, **GM Smoke**) cleanly—unless a smoke cloud has **`IR-Block` (Multispectral)** enabled. **Thermal Weapon Sight** improves shooting only (not close-quarters melee), while **ENVG-B Fusion** blends Gen 3 clarity with thermal smoke penetration.
* **Smoke Grenades & Map Smoke**: Select **M18 Colored Smoke** or **RDG-2B White Smoke** under **Explosive / Grenade** to throw fuse-delayed smoke canisters, or click **Add Smoke** on the 2D Tactical Map toolbar to drop custom **Light / Tactical / Dense** smoke screens (with optional **`IR-Block`** multispectral screening) that drift downwind live on the Encounter Clock.

### 10. Human Melee Stances & Animal Targets
* **Human Melee Guard Silhouettes (`target-stance-select`)**: Human combatants automatically adopt **Melee (1H)**, **Melee (2H)**, **Melee (Shield)**, or **Crouched Melee** silhouettes in **Melee Combat** mode (or can be pinned manually from the Target Plane header or Data Manager), keeping their torso bladed cleanly without a rifle obscuring chest organs.
* **Spawning Animals (`+ Add Animal`)**: Use the quick-spawn selector at the top of the **Combatant Tracker** (or set **Species** in **Data Manager**) to place **Canine (Wolf / Guard Dog)**, **Feline (Cougar / Panther)**, **Wild Boar**, **Bear (Brown / Grizzly)** (with quadruped **Standing**, **Reared**, and **Prone** postures), **Deer / Stag**, or **Horse (Riding / Warhorse)** onto the 2D map.
* **Species Physics & Natural Attacks**: Animals appear on the map with proportioned quadruped silhouettes, 8-directional anatomical hitboxes and X-Ray internals, realistic species body mass/blood volume, and innate **Natural Weapons** (Bite, Claws, Tusk Gore, Bear Maul, Antlers, Hoof Kick) for **Melee Combat** and **Action Timeline** actions, while Firearm Simulation and Grenade Throwing are restricted to human combatants.

---

## Architecture Notes
See [TECHNICAL.md](TECHNICAL.md) for the full mathematical and physical models, and [GEMINI.md](GEMINI.md) for project conventions and SVG contracts.
