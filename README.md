# tactsim-js

A zero-dependency, physics-driven Game Master (GM) workbench for running realistic tactical tabletop RPGs (inspired by *Phoenix Command* and *GURPS*), built in modular vanilla ES2022+ JavaScript, HTML5, CSS3, and inline SVG.

---

## Quick Start

Because the app uses `<script type="module">` and fetches HTML partials and SVG silhouettes, serve the repository over any static HTTP server (no build step or `npm install` needed):

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000/index.html` in a modern browser.

All combatants, gear, presets, overrides, and encounter clock state persist automatically in `localStorage` (`ballistica_ttrpg_db_v1`). Use **Export JSON** / **Import JSON** to back up encounters, or **Reset Defaults** in the top bar to restore factory presets (`schemaVersion: 7`).

---

## GM Usage Guide

### 1. 2D Tactical Map, Encounter Clock & Combatant Panels
* **2D Overhead Map (Main View)**:
  * Displays all combatants and cover obstacles on a **`1 m` grid** (thinning smoothly when zoomed out, zoom `6–300 m` via scroll wheel or `+`/`−`/`Fit`, drag background to pan).
  * Tokens show **position**, **facing wedge/handle** (`0° = North`, `90° = East`), **role rings** (amber Shooter, red Target), and **posture footprint** (`Standing`, `Crouched`, `Prone`). Drag a token to move (`Shift` snaps to `0.5 m`), drag the forward nose dot to rotate (`Shift` snaps to `15°`), or edit coordinates/facing/posture in the selection bar below the map.
  * **Walls & Stance-Height Cover**: Switch to **Add Wall / Cover**, pick material, thickness (`mm`), and stance height (**Prone `0.45 m`**, **Crouching `1.10 m`**, or **Standing Wall `2.40 m`**), and click-drag on the map to place cover segments (auto-returns to **Select / Move**). Click any wall or its label to drag it, resize its endpoints, edit properties, or delete it.
  * **3D Ray Propagation, Overpenetration & Multi-Target Hits**: Every simulated shot, burst round, and shotgun pellet traces chronologically across the entire 2D map through cover barriers, armor, combatants (against their 3D posture & relative facing silhouette), and ground. Shots that miss or **overpenetrate** continue as dashed orange trails downrange to strike secondary cover or bystanders, updating map stop/exit markers, per-token hit summaries, and the **Downrange & Multi-Target Hits** panel. Clicking **Inspect Wound** on any struck combatant switches both the Wound UI, **Target Plane** silhouette (showing exact hit dots from that combatant's incoming facing angle), and **Armor & Cover Overrides** to that specific victim.
  * When **Sync Geo** is active, **Range (`m`)**, **Azimuth (`°`)**, and **Target Aspect** (all 8 compass views: `Front`, `Front-Right`, `Side-Right`, `Back-Right`, `Back`, `Back-Left`, `Side-Left`, `Front-Left`) automatically follow Shooter ↔ Target placement and facing.
* **Hideable Side & Bottom Panels**: Use **Hide** inside **Combatant Tracker** / **Ballistics Workbench**, or toggle **Combatants** / **Ballistics & Med** in the top bar and the **Action Timeline** drawer at the bottom to expand the map cleanly.
* **Top Bar (`T+ MM:SS.Xs`)**: Advance real-time action queues by `+0.1s`, `+1.0s`, or jump directly to `Next Event` across all combatants.
* **Combatant Cards**: Switch **Posture** (`Standing`, `Crouched`, `Prone`), queue timed actions (`+ Action`), and click **Set Shooter** / **Set Target** to assign the active matchup.
* **Data Manager (`Manage Data`)**: Create or edit **Characters** (height, mass, skill `1–10`, zero range, muzzle device, shotgun choke, body armor, helmet), **Weapons** (base firearm templates: sight height, barrel length, twist `in` or `0` for smoothbore, MOA accuracy, mass, cyclic RPM), **Ammunition** (projectile mass/dimensions, pellet count, bore diameter, wad mass, pattern multiplier, BC, `G1`/`G7`/`SPHERE` drag model, terminal type, case capacity, propellant charge & class), and **Environment Presets**.

### 2. Target Plane, Aiming & X-Ray
* Click anywhere on the **Target Plane** (or pick presets like `Center Mass`, `Head`, `Neck`, `Pelvis`, `Origin`) to move the Point of Aim (POA).
* Switch target aspect across all 8 directions (`Front`, `Front-Right`, `Side-Right`, `Back-Right`, `Back`, `Back-Left`, `Side-Left`, `Front-Left`), or let the 2D map pick it automatically.
* Toggle **X-Ray** to inspect internal organ and bone geometry stored directly inside `assets/silhouettes/*.svg`.

### 3. Simulation Modes
* **Full Ballistics**:
  1. Set **Engagement Geometry** (Range, Elevation, Azimuth, Latitude) and **Atmosphere & Wind** (or load a preset).
  2. Set **Aim Time (s)** and optional player **d100 Roll (1–100)** (`1` = dead center of the shooter's Rayleigh dispersion cone, `100` = outer edge, blank = Auto) and **Clock Dir** (`1:00–12:00` or Random).
  3. Choose **Fire Mode**:
     * **Single Shot (1 rd)**: Fires 1 round (or 1 multi-pellet shotgun shell).
     * **Auto Burst (0.5 s)**: Fires the number of rounds/shells dictated by the weapon's `cyclicRpm` inside a `0.5 s` window. Shot #1 uses the player `d100 Roll`; follow-up shots accumulate physical recoil climb and lateral walk while the shooter recovers between shots according to `skill`, `posture`, `massKg`, and `muzzleDevice`.
     * **Custom Burst (N Shots)**: Simulate an exact number of trigger pulls (`1–30`).
* **Place Shot (Direct)**:
  * Skips internal and external ballistics so you can place arbitrary impacts directly on the target silhouette. Load bullet presets or enter **Bullet Type** (`FMJ`, `OTM`, `JHP`, `AP`, `Pellet`, `Slug`), **Mass**, **Diameter**, **Length**, **Impact Velocity (m/s)**, and **Angle of Fall (°)**, then click the target or click **Evaluate Placed Shot**.

### 4. Inspecting Multi-Shot Bursts & Shotguns
* **Bursts**: Every shot appears as a numbered marker (`1..N`) along the recoil path. Click any marker on the target or any pill in the **Burst Summary Bar** (positioned directly above the Wound UI) to view that round's individual readout, recoil offset, wound profile SVG, and tissue layer table, while the summary grid aggregates combined hits, total energy, trauma flags (including `Bullet Retained / Lodged` when a projectile stops inside tissue), incapacitation %, critical window, and 4-tier survival %.
* **Shotguns (Buckshot, Birdshot & Slugs)**:
  * **Cpl. Davis** comes pre-equipped with the **Benelli M4 (NATO 12ga Tactical)**, `Improved Cylinder` choke, and **12ga 00 Buckshot (9-Pellet, Mil M162)** for immediate testing; `#4 Buckshot (27-Pellet)`, `#7.5 Birdshot (350-Pellet)`, and `1oz Foster Slug` presets are also included under **Ammunition**.
  * Internal ballistics accelerates the full payload (`pelletCount * massGrains + wadMassGrains`) across the shotgun bore (`boreDiameterMm`) with zero spin inertia (`barrelTwistInches = 0`). External ballistics traces each pellet separately using spherical drag (`SPHERE`), a shared shell POI (gun + shooter + recoil), and an independent 2D Gaussian choke pattern cone + velocity variance.

### 5. Cover, Armor Overrides & Terminal Recalculation
Penetration is evaluated in order: **Cover → Body Armor / Helmet → Body Tissues**.
* Each character wears equipped `bodyArmor` and `helmet` presets (`NIJ IIIA Soft Kevlar`, `NIJ III UHMWPE`, `NIJ III AR500 Steel`, `NIJ IV Ceramic`, `ACH Kevlar`, `High-Cut UHMWPE`, `SSh-68 Steel`, `Altyn Titanium`).
* Inside **Terminal Ballistics & Wound Profile**, **Cover Material** defaults to **`Auto (From Map)`**, which automatically injects all map cover walls intersected at the shot ray's height (including multiple consecutive walls and impact obliquity). Cover, Body Armor, and Helmet overrides are stored per combatant (`terminalOverridesByCombatant`) so you can inspect any primary or downrange victim, tweak their protection, and click **Recalculate Terminal** without re-rolling dispersion or recoil.

---

## Architecture Notes
See [js/GEMINI.md](file:///c:/Users/m4gus/tactsim-js/tactsim-js/js/GEMINI.md) for the physics pipeline, SVG data-attribute contracts, and engineering guidelines.
