# Explosives, Grenade Throws & Thermal Burn Physics

> **GM Guides:** [Ballistics & Explosives](../guides/ballistics-and-explosives.md) · [Medical & Burns](../guides/medical-and-environment.md) · [Technical Index](../../TECHNICAL.md)

---

## 1. 3D Grenade Throw Trajectory & Bounces (`js/explosives.js`)
* **Launch Envelope**: Nominal lob angle $\theta = 42^\circ$, aerodynamic drag parameter $k_d = \frac{1}{2}\rho_{\text{air}} C_d A_{\text{grenade}} / m_{\text{kg}}$ ($C_d = 0.48$), air density $\rho_{\text{air}} = P / (287.058\,T_K)$. Ideal required launch speed adjusted for drag and post-landing ground roll distance (`min(1.6, 0.14 d)`), clamped at $V_{\max}$ (from `strength`, `posture`, and grenade mass).
* **Rayleigh Throw Scatter**: Applies `d100Roll` quantile radial factor $\sqrt{-2\ln(1-q)}$ and `clockHour` (`12:00` = long/overshoot, `6:00` = short, `3:00` = right) with `skill`-governed lateral & range error.
* **3D Integration (`stepThrowFlight`)**: Semi-implicit Euler at $\Delta t = 0.01\text{ s}$ up to `fuseSec`:
  * **Air Drag**: $\mathbf{a} = -k_d |\mathbf{v}|\mathbf{v} - g\hat{z}$.
  * **Cover Wall Reflection**: When $z_{\text{avg}} \le h_{\text{cover}}$ across a map obstacle segment with inward normal $\hat{n}$ ($\mathbf{v}\cdot\hat{n} < 0$), reflects horizontal velocity $\mathbf{v}' = (\mathbf{v} - (1 + e)\mathbf{v}_n)\cdot 0.82$ and scales $v_z$ by `0.85`.
  * **Ground Bounce & Roll**: On $z \le 0$, if $|v_z| > 0.75\text{ m/s}$, rebounds vertically ($e \in [0.15, 0.65]$) and dampens horizontal speed by `0.48`; otherwise transitions to ground roll with `8.5 m/s²` sliding friction until stopping.

---

## 2. Kinney–Graham Chemical Airblast & Cover Shielding (`js/explosives.js`)
* **TNT-Equivalent Scaled Distance (Hopkinson–Cranz)**:
  $$W_{\text{eff}} = m_{\text{filler,kg}} \cdot \text{RE} \cdot f_{\text{surface}}, \qquad Z = \frac{\max(0.15, d_{3\text{D}})}{W_{\text{eff}}^{1/3}}$$
  where $f_{\text{surface}} = 1.7$ for near-ground bursts ($z \le 0.35\text{ m}$) to model surface shock reflection, else `1.0`.
* **Peak Incident Overpressure (`computeBlastOverpressureKpa`)**:
  $$P_{\text{raw}} = P_{\text{atm,kPa}} \cdot \frac{808\bigl(1 + (Z / 4.5)^2\bigr)}{\sqrt{1 + (Z / 0.048)^2}\sqrt{1 + (Z / 0.32)^2}\sqrt{1 + (Z / 1.35)^2}}$$
* **Obstacle Diffraction Shielding (`evaluateBlastOnCombatant`)**: Intersecting a map wall along the ray to combatant mid-height applies attenuation `0.30x` (`Standing Wall`), `0.52x` (`Crouching Cover`), or `0.72x` (`Prone Cover`).
* **Radii & Injury Thresholds**: Binary-searches `140 kPa` (lethal blast circle) and `35 kPa` (concussion circle). Medical flags trigger at `>= 35 kPa` (`Tympanic Rupture`), `>= 45 kPa` (`Blast Overpressure Concussion`, `25%–90%` incap), and `>= 110 kPa` (`Pulmonary Blast Injury`, `75%–99%` incap & critical decompression hazard).

---

## 3. Gurney Fragmentation & Solid-Angle Sampling (`js/explosives.js`)
* **Gurney Initial Velocity (`computeGurneyVelocityMs`)**: For munitions with `fragCount > 0` and casing mass $M > 0.005\text{ kg}$:
  $$V_0 = 0.76 \cdot G \cdot \left(\frac{M_{\text{case}}}{C_{\text{filler}}} + 0.6\right)^{-0.5}$$
* **Solid-Angle Ray Sampling (`generateFragmentRaysForCombatant`)**: Using a deterministic FNV-1a seeded PRNG (`createSeededRng`) keyed on detonation ID + coordinates:
  * Expected fragments intersecting a combatant's posture bounding box at 3D distance $d$:
    $$E[N] = N_{\text{frag}} \cdot \frac{w_{\text{box}}\,h_{\text{box}}}{4\pi d^2}$$
    rounded stochastically (capped at `48` sampled rays/combatant; max `45 m`).
  * **Mott Mass Distribution & Chunk Drag**: Each sampled fragment draws mass $m \sim m_{\text{mean}}\cdot U(0.55, 1.45)$, equivalent steel sphere diameter ($d = (6m / (\pi \cdot 7850))^{1/3}$), initial speed $V_0 \cdot U(0.88, 1.12)$, and air drag deceleration $v_{\text{impact}} = v_{\text{launch}} e^{-k_{\text{drag}} d_{\text{ray}}}$ with $C_d = 1.15$, before evaluating cover obstacles, armor, and exact SVG silhouette anatomy using `BULLET_TERMINAL_TYPES.Fragment`.

---

## 4. Thermal Burn Physics, Molotov Incendiary & Parkland Shock (`js/burns.js`)

### 4.1 Thermal Dose, Degree Depth & Rule-of-Nines TBSA (`evaluateBurnTerminal`)
* **Incident Thermal Dose & Armor Shielding**: Given radiant/convective heat flux $q$ (`kW/m²`) and exposure time $t_{\text{exp}}$ (`s`), raw thermal dose $Q_{\text{raw}} = q \cdot t_{\text{exp}}$ (`kJ/m²`) passes through thermal properties of equipped `bodyArmor` and `helmet` (`THERMAL_ARMOR_PROPS`), attenuating short flashes (`0.12x–0.38x`) unless sustained burning fuel triggers synthetic-fiber melt soak (`UHMWPE` / `Aramid` melt penalty `1.18x–1.35x`).
* **Burn Depth Classification (Stoll–Chianta / Henriques Thresholds)**:
  * `< 14 kJ/m²`: Sub-threshold heat (`0` burn injury).
  * `14–37 kJ/m²`: **1st-Degree Superficial** (epidermal erythema, high pain).
  * `38–114 kJ/m²`: **2nd-Degree Partial-Thickness** (dermal blistering, plasma extravasation).
  * `115–259 kJ/m²`: **3rd-Degree Full-Thickness** (eschar, nerve-ending destruction, vascular thrombosis, escharotomy/contracture risk).
  * `>= 260 kJ/m²`: **4th-Degree Deep Char** (deep subcutaneous/fascial/muscle necrosis).
* **TBSA Coverage Modes (`computeZoneBurnTbsa`, `computeBurnAreaStats`)**: Uses SVG anatomical `hitZone` ceilings (`ZONE_TBSA_LIMITS`) scaled by coverage preset: `spot` (`~35%` of struck zone), `region` (`~70%` of zone), `aspect` (exposed half-zone), `whole_facing` (`~42%` TBSA whole-facing body flash), or `custom` (`0.5–95%` manual TBSA), projecting body-clipped SVG burn area radii via Mosteller BSA ($\text{BSA} = \sqrt{H \cdot m / 3600}$).

### 4.2 Molotov Cocktail & Time-Based Continuous Burns (`js/explosives.js`, `js/medical.js`)
* **First-Impact Shatter (`breakOnFirstImpact`)**: `category === 'incendiary'` (`exp_molotov`) terminates 3D flight on its first cover wall collision or ground impact (`fuseOnImpact`), triggering immediate ignition (`detonated`).
* **Fuel Splash Pool & Radiant Flash (`evaluateIncendiaryOnCombatant`)**:
  * Inside `splashRadiusM` (`2.8 m`): Ignites a continuous `Molotov Fuel Splash` (`activeBurns`, initial `0.5 s` splash, clinging `18 s` or fed continuously while standing in the `45 s` ground pool) escalating `1° → 2° → 3° → 4°` and armor melt-soak on the Encounter Clock until extinguished (`Stop Burn`, `Extinguish Fire`, or `4.0 s` `Drop & Roll`).
  * Between `splashRadiusM` and `thermalFlashRadiusM` (`1.65 * splashRadiusM` overlay / `2.1 * splashRadiusM` radiant envelope), attenuated by intervening map cover obstacles: delivers a `1.5 s` radiant fireball flash across the exposed facing aspect.
* **GM Start / Stop Active Burns (`startActiveBurnOnCombatant`, `stopActiveBurnOnCombatant`)**: Any Direct Burn can be evaluated instantaneously OR ignited continuously onto a combatant, stepping `stepCombatantPhysiology` across clock increments cleanly until extinguished.

### 4.3 Parkland Capillary Fluid Leak, Airway Edema & Modified Baux Survival
* **Parkland Fluid Shift (`burnFluidLossMlSec`)**: Partial/full-thickness burns (`>= 2°`, scaling up strongly above `15% TBSA`) lose intravascular plasma continuously per $4\,\text{mL}\cdot m_{\text{kg}}\cdot \text{TBSA}_{\%}$ over `8 h` (`+50%` accelerated early shift rate in combat timescale), driving hypovolemic shock. Tourniquets do not stop capillary third-spacing; **IV Resuscitation** restores intravascular volume directly (`+14 mL/s`).
* **Thermal Inhalation / Airway Edema (`burnInhalationSev`)**: Head/neck/face burns and fuel-flash inhalations progressively narrow alveolar gas exchange until stabilized with **Airway / O2**.
* **Modified Baux Score**: Evaluates 4-tier survival (`Untreated`, `First Aid`, `Aid Station`, `Hospital`) from $B = 28 + \text{TBSA}_{\%}\cdot f_{\text{depth}} + 17\cdot\mathbb{1}_{\text{inhalation}}$ plus shock/critical-window curves.

---
[← Ballistics](ballistics.md) · [Next: Melee & Grappling →](melee-and-grappling.md)
