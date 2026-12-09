# 2D Map, Encounter Clock, Combatants & Data Manager

> **Technical Reference:** [Core Architecture, Stats & Encounter Clock](../technical/core-and-stats.md) · [3D Ray Propagation & Map Geometry](../technical/ballistics.md#3-2d3d-map-geometry-relative-aspect--ray-propagation-jsmapgeometryjs-jsuitarget-svgjs)

---

## 1. 2D Overhead Tactical Map
* Displays all combatants, cover obstacles, smoke plumes, and painted terrain on a **`1 m` grid** (zoom `6–300 m` via scroll wheel or `+`/`−`/`Fit`; drag background to pan).
* **Combatant Tokens**: Show position, facing wedge/handle (`0° = North`, `90° = East`), role rings (amber Attacker `[A]`, red Target `[T]`), and posture footprint (`Standing`, `Crouched`, `Prone`). Drag a token to move (`Shift` snaps to `0.5 m`), drag the nose dot to rotate (`Shift` snaps to `15°`), or edit coordinates/facing/posture in the selection bar below the map.
* **Walls, Doors & Dynamic Destroyable Cover**: Switch to **Add Wall / Cover**, choose **Kind** (*Wall / Barrier*, *Door (Inswing)*, or *Door (Outswing)*), material, thickness (`mm`), and stance height (**Prone `0.45 m`**, **Crouching `1.10 m`**, or **Standing Wall `2.40 m`**), and click-drag on the map to place segments. Click any obstacle in **Select / Drag** to edit hardware/integrity (`0–100%`), toggle **Open / Close Door**, click **Repair**, or click **`Breach...`** to jump straight into the [Breaching Solver](skill-solvers.md#8-mechanical-ballistic--explosive-breaching-breaching--dynamic-cover). Gunfire, grenades, EOD detonations, and breaches degrade cover integrity dynamically—dropping fragile cover into lower rubble tiers, swinging breached doors open, or punching passable gaps (`1.0+ m`) through walls for bullets, sightlines, blasts, and footsteps.
* **Paintable Terrain Features**: Switch to **Paint Terrain**, choose surface/foliage type (**Road / Paved**, **Tall Grass**, **Bushes / Brush**, **Dense Foliage / Woods**, **Deep Mud**, **Shallow Water**, **Gravel / Rubble**, **Ice / Slick**) and brush radius (`0.5–15 m`), and click or drag across the map. Terrain scales movement speed (`1.12×` Road vs `0.45×` Deep Mud), modifies melee footing/power/reaction, and attenuates sightline & melee visibility.
* **Sync Geometry (`Sync Geo`)**: Automatically syncs **Range (`m`)**, **Azimuth (`°`)**, and 8-way **Target Aspect** (`Front`, `Front-Right`, `Side-Right`, `Back-Right`, `Back`, `Back-Left`, `Side-Left`, `Front-Left`) between Attacker and Target.

## 2. Minimalist Workspace & Top Bar Panels
* **Three Independent Dock Panels (`Combatants | Ballistics | Melee`)**:
  * Starts cleanly in **Map + Action Timeline + Selected Combatant Card** mode.
  * **Combatants** shows a clickable **Roster Strip** plus either the currently **Selected** combatant card or **All Cards**. Cards start in **Simple** summary view (`Status`, `Stamina %`, `Readiness`, `+ Action`, `+ Move`, `Posture`, `Set Attacker/Target`) with full vitals, stamina/burst bars, inventory load, ammo override/reload, and **Medical / Inventory** buttons under **More Info ▾**.
  * **Ballistics** opens the ranged workbench (**Full Ballistics**, **Place Hit (Direct)**, **Explosive / Grenade**) with **Simple** vs **Advanced ▾** progressive disclosure.
  * **Melee** opens the dedicated **Melee & Close Quarters** panel (see [Melee & Grappling Guide](melee-and-grappling.md)).
* **Top Bar Utilities**: **Atmosphere** opens weather/wind/ambient light settings anywhere; **Skill Solvers ▾** launches standalone GM calculators; **Data / Save ▾** groups **Data Manager**, **Export JSON**, **Import JSON**, and **Reset Defaults**; `+ Animal` inside Combatants spawns quadruped species.

## 3. Encounter Clock, Dual-Track Timeline & OODA Decision Gate
* Advance real-time combat action queues (`actionQueue`), concurrent locomotion/posture queues (`moveQueue`), grenade flight/fuse timers, active burns, active grappling chokes/locks, and long-range bullets (`TOF >= 0.20 s`) by **`+0.1s`**, **`+1.0s`**, or **`Next Event`**.
* **Multi-Combatant Sizing & Resolved Event Feedback**: Drag the top edge of the Action Timeline (`#timeline-resize-handle`) to resize freely (`150px–70vh`), click **`Expand ⤢` / `Compact ⤡`**, or toggle **`All` / `Active Only`**; empty `Move` and `OODA` subrows auto-collapse to fit 5+ combatants even at default height. Stepping or jumping via **`Next Event`** preserves resolved completions in a header pill (visible even when collapsed), a clickable **Resolved Event Strip** with an expandable **`History (N)`** log, and green **`✓ Done`** chips inside each combatant's swimlane so completed actions, moves, decisions, detonations, and impacts remain visible after advancing.
* **OODA Decision Gate**: Queueing new orders assigns a skill-weighted **Decision Time** gate (`Shooting`, `Archery`, `Throwing`, `Melee`, `Movement`, `Medical`, or dual-track `Move + Action`), clickable on cards/swimlanes to skip immediately or switchable via **OODA Context** (`Re-plan`, `Continuation`, `Surprise`, `Instant`).
* **Concurrent Movement (`Queue Move` / `+ Move`)**: Click waypoints on the map (`Walk`, `Tactical Jog`, `Sprint`, blocked automatically by tall walls) or queue posture shifts and turns alongside actions (`Sprint` pauses precision `Aim` and `Medical` care). Moving shooters add stride dispersion (`Move +σ`) and crossing targets add lead-tracking error (`Lead +σ`).

## 4. Combatant Loadout, Magazine Tracking & Weapon Attachments
* **Magazine & Arrow/Bolt Counters**: Track and override loaded rounds directly on Combatant Cards (`MAG X / Cap`, `ARROW 1 / 1`, `BOLT 1 / 1`) with one-click **Reload**—auto-decrementing on shots/bursts, capping bursts to remaining ammo, blocking dry-fire at `0`, and refilling on weapon swap or timeline **Reload** completion.
* **Inventory, Encumbrance & Physical Profile (`Physique`)**: Open **Inventory** to swap gear/attachments and track weighed items (`qty × kg`) against continuous **Strength vs. Carried Weight** encumbrance limits (**Minimal / Light / Combat / Heavy / Overloaded** + carry/drag/lift caps). Click **Physique** on any Combatant Card's drawer (or inside Inventory) to compare **Baseline Unloaded** vs **Live Effective (Kit + Wounds + Fatigue)** benchmarks—1H/2H max lift, fireman carry, ground drag, grenade/2 kg throw range, walk/jog/sprint/crawl speeds, jump distance, reaction ms, max sprint burst time/distance, sustained jog time, and breath-hold resistance. **Data Manager → Skills & Physical Attributes** also previews baseline limits live while editing character attributes.
* **Weapon Attachments**: Assign per combatant in **Data Manager** or **Inventory**:
  * **Day Sight / Scope**: `Iron Sights`, `Red Dot`, `Holo + 3×`, `4× Prism`, `1–6× LPVO`, `4–16× FFP`, `5–25× Match` (kept separate from Night/Thermal `visionOptic`). Aids long-range Marksmanship speed/ranging and sets height-over-bore parallax.
  * **Stock / Grip / Underbarrel / Muzzle Device**: `PRS`, `Light Carbine`, `Folded`, `VFG`, `AFG`, `Bipod`, `Rail Laser`, `M203/GP-25 UBGL`, `Flash Hider`, `Brake`, `Suppressor` (`~1%` freebore velocity boost + mass). Bipods auto-deploy when **Prone** (or manually under **Advanced ▾**).

## 5. Data Manager, AI Autofill & JSON Packs
* Open **Data / Save ▾ → Data Manager** to edit Characters, Firearms, Ammunition, Melee Weapons, Shields, Armors, Explosives, and Environments in collapsible sub-categories with live search (`#dm-list-search`) and collapsible form sections.
* Supports **Copy Entry**, **AI Autofill (Gemini)** (BYO API key stored only in browser `localStorage` `'tactsim_gemini_cfg_v1'`, never exported), single delete, per-tab **Delete All**, and a header **Delete All Data** button that wipes all non-protected entries across every category while keeping protected core defaults (`Unarmed`, animal natural attacks, `None (No Shield)`, and 1 combatant).
* Use **Export JSON** / **Import JSON** (`Merge` or `Replace`) with ready-to-import packs in `data/` (`modern-default.json`, `historical-medieval.json`, `ww2.json`, `1800s-wild-west.json`).

---
[← Back to README](../../README.md) · [Next: Ballistics & Explosives →](ballistics-and-explosives.md)
