# tactsim-js — Technical & Mathematical Reference

This document details the internal simulation pipeline, mathematical models, physical constants, and abstract character-stat mechanics powering `tactsim-js`. All physics solvers operate in **SI base units** (`m`, `s`, `kg`, `Pa`, `N·s`, `J`, `rad`) internally and convert user-facing units (`grains`, `mm`, `in`, `hPa`, `°C`, `MOA`, `cm`) at module boundaries.

---

## Table of Contents
1. [Architecture & Simulation Loop](#1-architecture--simulation-loop)
2. [Combatant Stats, Posture & Gear Mechanics](#2-combatant-stats-posture--gear-mechanics)
3. [Internal Ballistics (`js/internal-ballistics.js`)](#3-internal-ballistics-jsinternal-ballisticsjs)
4. [External Ballistics, Dispersion, Bursts & Shotguns (`js/ballistics.js`)](#4-external-ballistics-dispersion-bursts--shotguns-jsballisticsjs)
5. [2D/3D Map Geometry, Relative Aspect & Ray Propagation (`js/map.js`, `js/ui.js`)](#5-2d3d-map-geometry-relative-aspect--ray-propagation-jsmapjs-jsuijs)
6. [Terminal Ballistics & Medical Prognosis (`js/terminal.js`)](#6-terminal-ballistics--medical-prognosis-jsterminaljs)
7. [Explosives, Grenade Throws & Detonation Physics (`js/explosives.js`)](#7-explosives-grenade-throws--detonation-physics-jsexplosivesjs)
8. [Encounter Clock & In-Flight Projectiles (`js/app.js`)](#8-encounter-clock--in-flight-projectiles-jsappjs)
9. [Persistent Combatant Physiology & Medical Effects (`js/medical.js`)](#9-persistent-combatant-physiology--medical-effects-jsmedicaljs)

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

* **Zero Build Step & State Store**: Vanilla ES2022 modules (`js/*.js`) paired with HTML partials (`partials/*.html`) and SVG silhouettes (`assets/silhouettes/*.svg`). All state persists in `localStorage` (`ballistica_ttrpg_db_v1`, currently `schemaVersion: 8`) normalized via `normalizeDatabase()` in `js/data.js`.
* **Concurrency Guard**: `refreshBallisticsView()` in `js/app/workbench.js` serializes async SVG silhouette loading and terminal evaluation through a sequential promise queue (`refreshQueue`) and sequence counter (`refreshSeq`) so rapid UI inputs never interleave stale DOM updates.

---

## 2. Combatant Stats, Posture & Gear Mechanics

Abstract RPG attributes (`skill`, `strength`) and physical character descriptors (`posture`, `heightCm`, `massKg`, `zeroRangeM`, `muzzleDevice`, `choke`, `bodyArmor`, `helmet`) map continuously into the physics equations below.

### 2.1 `skill` (`1–10`)
Normalized to a dimensionless skill factor:
$$s = \frac{\text{clamp}(\text{skill}, 1, 10) - 1}{9} \in [0, 1]$$

`skill` governs four mechanics:

1. **Firearm Aim Sway, Handling & Acquisition (`computeShooterDispersionParams`)**:
   * **Breathing/Heart-Rate Base Prone Sway (`MOA`, $1\sigma$)**:
     $$\sigma_{\text{prone}} = 0.35 + 2.15 \cdot (1 - s)^{1.5}$$
     Scaled by posture & hold-fatigue multipliers (see §2.3 & §4.3): $\sigma_{\text{sway}} = \sigma_{\text{prone}} \cdot M_{\text{posture}} \cdot M_{\text{fatigue}}$.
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

**GM Scale & Real-World Benchmark (`skill = 5` is the baseline midpoint fallback):**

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
`strength` (`5` = baseline average adult fallback) currently governs **grenade launch velocity and maximum throw distance** (`computeMaxThrowSpeedMs`):
$$V_{\max} = 20.8 \cdot (0.68 + 0.064 \cdot \text{strength}) \cdot M_{\text{posture,throw}} \cdot \left(\frac{0.40}{\max(0.12, m_{\text{kg}})}\right)^{0.30}$$
Heavier grenades scale down speed cleanly via $(0.40 / m_{\text{kg}})^{0.30}$.

**GM Scale & M67 (`400 g`, `175 cm` thrower) Range Benchmarks:**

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
| Firearm Muzzle Height (`m`, $h_m = \text{heightCm}/100$) | `0.84 * h_m` | `0.54 * h_m` | `0.28 m` | `map.js` |
| Grenade Release Height (`m`) | `0.88 * h_m` | `0.58 * h_m` | `0.30 m` | `explosives.js` |
| Grenade Throw Speed Mult ($M_{\text{posture,throw}}$) | `1.0x` | `0.85x` | `0.62x` | `explosives.js` |
| Bounding Height Above Ground (`m`, scaled by $h_m/1.75$) | `0.05 – 1.82` | `0.05 – 1.18` | `0.05 – 0.42` | `explosives.js` |
| Ground Y Offset in Silhouette Space (`cm`, scaled) | `-105` | `-60` | `-16` | `map.js`, `explosives.js` |

### 2.4 Body Size (`heightCm`, `massKg`)
* **Tissue Stack Scaling (`buildTissueStack`)**:
  $$\text{bodyScale} = \text{clamp}\!\left(\sqrt{\frac{\text{heightCm}}{175} \cdot \frac{\text{massKg}}{78}},\; 0.75,\; 1.45\right)$$
  All anatomical tissue layer thicknesses scale by $\text{bodyScale} \cdot \text{obliquity}$.
* **Silhouette Vertical Coordinate Scaling (`ui.js`)**: Target silhouette Y coordinates scale by $\text{heightCm}/175$, while X width stays at `1.0`.
* **Recoil Mass Coupling (`computeRecoilDynamics`)**: $\text{shooterMassScale} = \text{clamp}(\text{massKg} / 78, 0.75, 1.25)$ scales uncompensated recoil climb inversely.
* **Systemic Shock Normalization (`computeMedicalPrognosis`)**: $\text{massNorm} = \text{clamp}(78 / \max(30, \text{massKg}), 0.7, 1.3)$ scales systemic shock contribution inversely with body mass.

### 2.5 Combatant-Owned Gear (`zeroRangeM`, `muzzleDevice`, `choke`, `bodyArmor`, `helmet`)
* `zeroRangeM`: Optic zero distance solved in vacuum/ICAO air ($15^\circ\text{C}$, $1.225\text{ kg/m}^3$, windless) via 24-iteration bisection on `integrateTrajectory()`.
* `muzzleDevice`: Modifies gas impulse factor $k_{\text{gas}}$ and climb multiplier:
  * `none`: $k_{\text{gas}} = 1.55$, `climbMult = 1.00`
  * `flash_hider`: $k_{\text{gas}} = 1.45$, `climbMult = 0.94`
  * `suppressor`: $k_{\text{gas}} = 1.15$, `climbMult = 0.80`
  * `brake`: $k_{\text{gas}} = 0.72$, `climbMult = 0.58`
* `choke`: Multi-pellet Gaussian 1σ base cone (`none` / `cylinder = 34.0 MOA`, `improved_cylinder = 26.0 MOA`, `modified = 20.0 MOA`, `full = 14.0 MOA`), multiplied by `ammo.patternModifier`.
* `bodyArmor` / `helmet`: Equipped armor presets protecting specific `hitZone` prefixes (`Thorax`/`Abdomen` vs `Head`).

---

## 3. Internal Ballistics (`js/internal-ballistics.js`)

Zero-DOM chamber-and-barrel solver integrating projectile travel $x$, velocity $v$, and burnt propellant fraction $z \in [0.015, 1.0]$ with **4th-order Runge-Kutta (RK4)** at time step $\Delta t = 2 \times 10^{-6}\text{ s}$ up to $t_{\max} = 25\text{ ms}$ (linearly interpolated at $x = x_{\text{travel}}$).

* **Payload & Bore Geometry**:
  * Supports bottleneck cartridges and multi-pellet smoothbore shells:
    $$m_b = \bigl(m_{\text{pellet}} \cdot N_{\text{pellets}} + m_{\text{wad}}\bigr) \cdot 6.479891\times 10^{-5}\text{ kg}$$
  * Effective bore cross-sectional area $A = \pi (d_{\text{bore}}/2)^2$ uses `ammo.boreDiameterMm` when $>0$ (essential for 12ga wads/shot cups) or `ammo.diameterMm` otherwise.
  * **Rotational Inertia Equivalent Mass**: When `barrelTwistInches > 0` (disabled for smoothbore `0`), rifling spin acceleration adds:
    $$m_{\text{rot}} = \left(0.42\,m_b r^2\right)\left(\frac{2\pi}{\text{twist}_{\text{m}}}\right)^2, \qquad m_{\text{eff}} = m_b + m_{\text{rot}}$$
* **Nobel–Abel Equation of State & Lagrange Gradient**:
  * Chamber free volume at $(x, z)$ with propellant solid density $\rho_p = 1600\text{ kg/m}^3$ and gas covolume $\eta = 0.0010\text{ m}^3/\text{kg}$:
    $$V_{\text{free}} = \max\!\left(10^{-9},\; V_0 - \frac{m_p (1 - z)}{\rho_p} + A x - \eta m_p z\right)$$
  * Energy balance with effective thermal efficiency $0.85$, specific heat ratio $\gamma = 1.24$, and decaying primer igniter pulse:
    $$E_{\text{gas}} = 0.85\,F_{\text{impetus}} m_p z + E_{\text{primer}} - (\gamma - 1)\cdot \frac{1}{2}\left(m_{\text{eff}} + \frac{m_p}{3}\right)v^2$$
  * Mean, projectile-base, and breech pressures (Lagrange gradient):
    $$P_{\text{mean}} = \frac{E_{\text{gas}}}{V_{\text{free}}}, \qquad P_{\text{base}} = \frac{P_{\text{mean}}}{1 + m_p / (3 m_{\text{eff}})}, \qquad P_{\text{breech}} = P_{\text{base}}\left(1 + \frac{m_p}{2 m_{\text{eff}}}\right)$$
* **Vieille Burn Law + Form Function + Temperature Sensitivity**:
  * Ambient propellant temperature adjusts burn coefficient:
    $$k_T = \text{clamp}\bigl(1 + 0.0012\,(T_C - 15),\; 0.8,\; 1.25\bigr)$$
  * Form function $\phi(z) = (1 - z)^{\lambda}(1 + \theta z)$ and burn rate:
    $$\frac{dz}{dt} = k_{\text{burn,100MPa}}\,k_T\,\phi(z)\left(\frac{P_{\text{mean}}}{10^8\text{ Pa}}\right)^{\alpha}$$
  * Projectile remains locked until $P_{\text{base}} \ge P_{\text{start}}$, then accelerates under $F_{\text{net}} = A\,(0.96 P_{\text{base}} - P_{\text{atm}})$ (modeling ~4% barrel/engraving friction).

---

## 4. External Ballistics, Dispersion, Bursts & Shotguns (`js/ballistics.js`)

### 4.1 Atmosphere & Drag Tables
* **Moist Air Density (`computeAtmosphere`)**: Computes saturation vapor pressure via the Magnus formula $610.78 \exp\bigl(17.27 T_C / (T_C + 237.3)\bigr)$, partial dry/vapor pressures $P_d, P_v$, moist gas density $\rho = P_d / (R_d T_K) + P_v / (R_v T_K)$, and humid speed of sound $c = 331.3\sqrt{T_K / 273.15}(1 + 0.0016\, P_v/P)$.
* **Drag Models (`G1`, `G7`, `SPHERE`)**:
  * `G1` and `G7` convert empirical BC (`lb/in²`) via $1\text{ lb/in}^2 = 703.06958\text{ kg/m}^2$ and piecewise-linearly interpolate $C_d(M)$ across Mach `0.0–5.0`.
  * `SPHERE` (buckshot/birdshot pellets) derives cross-sectional area directly from pellet mass & diameter ($BC_{\text{metric}} = m_{\text{kg}} / A_{\text{sphere}}$) and uses compressible sphere drag $C_d(M) \in [0.47, 1.01]$.

### 4.2 3D RK4 Trajectory Integration (`integrateTrajectory`)
Integrates downrange $x$, vertical $y$, lateral $z$ (and velocities $v_x, v_y, v_z$) with **RK4** at $\Delta t = 0.001\text{ s}$ up to `targetRangeM` (max `15 s`), linearly interpolating at $x = \text{targetRangeM}$:
* Relative airspeed $\mathbf{v}_{\text{rel}} = (v_x - w_x,\; v_y,\; v_z - w_z)$ from wind speed/azimuth relative to shooter azimuth.
* Drag acceleration: $\mathbf{a}_{\text{drag}} = -\frac{\rho}{2\,BC_{\text{metric}}}\,C_d(M)\,|\mathbf{v}_{\text{rel}}|\,\mathbf{v}_{\text{rel}}$.
* Gravity: $-g = -9.80665\text{ m/s}^2$ along $y$.
* 3D Coriolis acceleration: $\mathbf{a}_{\text{cor}} = -2\,\boldsymbol{\Omega} \times \mathbf{v}$ from Earth rotation $\Omega = 7.2921159\times 10^{-5}\text{ rad/s}$, `latitudeDeg`, and `azimuthDeg` (vertical Eötvös term reported as `coriolisVertCm`).
* **Gyroscopic Spin Drift (`computeSpinDriftMeters`)**: Disabled when `dragModel === 'SPHERE'` or `barrelTwistInches <= 0`; otherwise computes Miller gyroscopic stability $S_g \ge 1$ and Litz's empirical curve $\text{drift}_{\text{in}} = 1.25\,(S_g + 1.2)\,t^{1.83}$ signed by twist direction.

### 4.3 Dispersion (`d100Roll` & Weapon Cone)
* **Weapon Mechanical Dispersion**: Rejection-sampled 2D Gaussian strictly bounded within radial radius $R = \text{accuracyMoa}/2$ with $\sigma = R/2$.
* **Shooter Rayleigh Quantile Dispersion (`sampleShooterDispersionMoa`)**:
  * Combines $\sigma_{\text{total}}$ from `skill`, `posture`, `aimTimeSec`, and hold-fatigue:
    if $t_{\text{aim}} > t_{\text{fatigue}}$, multiplies sway by $\min(2.5, 1 + r_{\text{fatigue}}(t_{\text{aim}} - t_{\text{fatigue}}))$.
  * Player `d100Roll` ($k \in [1, 100]$, lower = tighter) maps via inverse Rayleigh CDF to exact radial angular error:
    $$p = \frac{k - 0.5}{100}, \qquad r_{\text{MOA}} = \sigma_{\text{eff}}\sqrt{-2 \ln(1 - p)}$$
  * `clockHour` ($1..12$) sets angle $\theta = (h \bmod 12)\cdot 30^\circ$, decomposed as $x = r \sin\theta$, $y = r \cos\theta$.

### 4.4 Bursts & Multi-Pellet Shotguns (`simulateBurstBallistics`)
* **Burst Timing & Impulse**: Round interval $\Delta t = 60 / \text{cyclicRpm}$. Total ejecta + gas impulse:
  $$I_{\text{recoil}} = \bigl(m_{\text{payload}} + k_{\text{gas}} m_{\text{propellant}}\bigr)\,V_{\text{muzzle}}$$
* **Cumulative Climb & Recovery**: Uncompensated climb per shot $\Delta\theta_{\text{kick}} = \text{climbMult}\,(I / \sqrt{m_{\text{wpn}}})\,(18.0 / (\text{stanceCoupling}\cdot\text{shooterMassScale}))$. Between shots ($i > 0$), pitch and yaw accumulate kick and decay exponentially by $e^{-r_{\text{rec}}\Delta t}$ and $e^{-1.15 r_{\text{rec}}\Delta t}$.
* **Shotgun Shells**: All pellets in a single pull share `sharedWeaponDisp`, `sharedShooterDisp`, and recoil offset, while each pellet samples independent 2D Gaussian choke offsets $\mathcal{N}(0, \sigma_{\text{pattern}}^2)$, minor muzzle-velocity jitter $\mathcal{N}(1, 0.022^2)$ clamped `[0.85, 1.12]`, and uniform disk bore exit offsets ($r \le 0.85\,r_{\text{bore}}$).

---

## 5. 2D/3D Map Geometry, Relative Aspect & Ray Propagation (`js/map.js`, `js/ui.js`)

* **Shooter–Target Geometry (`computeShooterTargetGeometry`)**: Compass azimuth ($0^\circ = \text{North/+Y}$, $90^\circ = \text{East/+X}$), horizontal distance, and relative 8-way target facing aspect (`resolveRelativeAspect`) partitioned into `45°` sectors (`±22.5°` centered at `0°, ±45°, ±90°, ±135°, 180°`).
* **Cover Height Tiers (`COVER_HEIGHT_TIERS`)**: `low = 0.45 m` (Prone), `medium = 1.10 m` (Crouched), `high = 2.40 m` (Standing Wall).
* **3D Ray Intersections (`collectRayMapEvents`)**:
  1. Casts a 3D line from shooter weapon height $h_{\text{shooter}}$ at $(x_s, y_s)$ through the lateral/vertical target-plane coordinates $(x_{\text{cm}}, y_{\text{cm}})$ at $(x_t, y_t)$ and extends downrange to `max(120, 2.5 * range, range + 45)` m or ground impact ($z = 0$).
  2. Collects every obstacle segment crossed where $0 \le z_{\text{ray}} \le h_{\text{cover}}$ (computing horizontal obliquity angle $\cos^{-1}|\hat{w} \times \hat{r}|$) and every bystander combatant within lateral aperture $\pm 105\text{ cm}$ and vertical range $[-0.05, 2.2]\text{ m}$, sorting chronologically by distance.
  3. **Silhouette SVG Hit Query (`isPointInFill`)**: Loads cached standalone SVG (`assets/silhouettes/{posture}-{aspect}.svg`) and tests `(unscaledX, unscaledY)` via `SVGGeometryElement.isPointInFill()`. Internal organs (`<g data-layer="anatomy">`) carry `data-z-ranges` normalized `0.0–1.0` ray depth fractions resolved into centimeter intervals (`buildTissueStack()`).
  4. **Overpenetration Air Attenuation**: Between consecutive events along the ray, velocity decays via $v' = v \cdot e^{-k_{\text{air}}\Delta d}$ where $k_{\text{air}} = \ln(v_0 / v_{\text{impact}}) / d_{\text{target}}$. If a projectile exits cover or a combatant with $v_{\text{exit}} > 15\text{ m/s}$, propagation continues downrange with `preDestabilized` carried forward.

---

## 6. Terminal Ballistics & Medical Prognosis (`js/terminal.js`)

Barriers are solved sequentially: **Cover(s) → Body Armor / Helmet → Body Tissues**.

### 6.1 Cover & Editable Armor Catalog (`penetrateBarrier`, `syncArmorCatalog`)
* **User-Editable Armor & Helmets (`db.armors`)**: Armor entries live in `db.armors` (`schemaVersion: 15`, editable in **Data Manager → Armors** and synchronized live into `BODY_ARMOR_PRESETS` / `HELMET_PRESETS` via `syncArmorCatalog()`), storing ballistic (`thicknessMm`, `rho`, `ryieldMpa`, `spitzerCut`, `apFactor`, `bfdScale`, `covers`), melee (`cutDefeatJ`, `pierceDefeatJ`, `pierceTipFactor`, `bluntDamping`), and thermal (`flashAtten`, `sustainedFactor`, `meltRisk`) properties cleanly alongside a fixed `none` unarmored baseline.
* **Effective Oblique Thickness**: $t_{\text{eff}} = t_{\text{nom}} / \max(0.45, \cos(\min(62^\circ, |\theta_{\text{total}}|)))$, combining vertical angle of fall and horizontal wall obliquity.
* **Modified Yield Strength $R_y$**:
  * For armor hit by Spitzer projectiles ($L/D \ge 2.2$) at $v > 480\text{ m/s}$: $R_y \leftarrow R_y \cdot \text{spitzerCut}$ (models sharp rifle cores slicing soft Kevlar/UHMWPE fibers).
  * `AP` projectiles scale $R_y \leftarrow R_y \cdot \text{apFactor}$; `JHP` scales $R_y \leftarrow 1.15 R_y$.
* **Poncelet Stepwise Deceleration** (`ds = 0.25 mm` steps (stopping at $v \le 5.0\text{ m/s}$) through $t_{\text{eff}}$):
  $$F = \frac{1}{2}\rho_{\text{mat}}\,C_d\,A_{\text{front}}\,v^2 + A_{\text{front}}\,R_y, \qquad \Delta E = F\,\Delta s$$
  where $C_d = 0.85$ (`JHP`), `0.55` (`AP`), or `0.72` (all other types). Non-`AP` hits on hard cover or armor flag `destabilized = true`.
* **Behind-Armor Blunt Trauma (`buildBluntTraumaResult`)**: When body armor or helmet stops a shot ($v_{\text{exit}} = 0$), backface deformation scales by $\text{BFD}_{\text{mm}} = \text{clamp}\bigl(\sqrt{E_{\text{abs}}}\cdot \text{bfdScale},\; 1,\; 55\bigr)$ with blunt trauma tiers at `≥ 22 mm` (`15%` torso / `28%` head incap) and `≥ 38 mm` (`35%` torso / `55%` head incap).

### 6.2 Tissue Penetration & Cavity Model (`simulateTerminalBallistics`)
Integrates through the ordered tissue stack (`Skin`, `Skeletal Muscle`, `Lung`, `Heart`, `Liver`, `Brain`, `Viscera`, `Major Artery`, `Rib/Sternum`, `Cortical Bone`) at step $\Delta s = 1\text{ mm}$ ($v_{\text{stop}} \le 5\text{ m/s}$):
* **Effective Area $A_{\text{eff}}$ & Drag $C_d$**:
  * **JHP**: Expands radially over first $45\text{ mm}$ to $1 + (e_{\max} - 1)\cdot \text{clamp}((v_{\text{impact}} - 250)/140, 0, 1)$, raising $C_d$ by $+0.52\cdot\text{grow}$.
  * **Spitzer (FMJ / OTM / AP)**: Remains nose-on for neck length $L_{\text{neck}} = 3.8 L \cdot f_{\text{neck}}$, then yaws smoothly up to $\sin^2\psi$ transitioning toward broadside area $A_{\text{side}} \cdot f_{\text{frag}}$ (if $v_{\text{impact}} > v_{\text{frag}}$, fragmenting factor up to `1.55x`) and yaw drag $C_{d,\text{yaw}}$. Hard bone hits or prior cover/armor destabilization jumpstart yaw ($\ge 0.35$–$0.45$).
  * **Pellet / Slug / Fragment**: Fixed $e_{\max}$ area factor with `Fragment` using blunt chunk drag $C_{d,\text{point}} = 0.72$, $e_{\max} = 1.0$.
* **Step Energy Loss & Cavitation**:
  $$F_{\text{total}} = \frac{1}{2}\rho_{\text{tissue}}\,C_d\,A_{\text{eff}}\,v^2 + A_{\text{eff}}\,R_{y,\text{tissue}}$$
  (Bone yield $R_y$ reduced to `0.45x` for `AP`).
  * **Permanent Crush Volume**: $\Delta V_{\text{crush}} = A_{\text{eff}}\,\Delta s$.
  * **Temporary Cavity Diameter (`cm`)**: $D_{\text{temp}} = \min(22.0,\; 0.17\sqrt{F_{\text{total}}})$ in soft tissues (`0` in bone).
  * **Lodged / Retained Check**: Exited if $v > 0$ and $\text{penetrationCm} \ge \text{totalDepthCm} - 0.15$; otherwise flags `Bullet Retained / Lodged`.

### 6.3 Incapacitation & 4-Tier Survival (`computeMedicalPrognosis`, `combineBurstTerminalResults`)
* **4-Tier Survival (`Untreated`, `First Aid / TCCC`, `Aid Station / Trauma`, `Hospital / Surgery`)**: Starts at `[0.99, 0.995, 0.998, 0.999]` and multiplies survival modifiers for overall energy/crush load plus each compromised structure (Brain, Heart, Carotid vs extremity Artery, Liver, Lung, Viscera, Cervical vs Thoracic/Lumbar Spine, Dense Bone).
* **Single-Hit Incapacitation (`incapacitationPct`)**: Combines independent terms $P(\text{able}) = \prod (1 - p_i)$, starting with baseline `systemicShock`:
  $$p_{\text{sys}} = \text{clamp}\!\left(\frac{(0.025 E_{\text{dep}} + 0.7 V_{\text{crush}} + 1.1 D_{\text{temp,max}})\,\text{massNorm}}{100},\; 0.02,\; 0.75\right)$$
  followed by organ/fracture hazard terms (`Brain 0.94–0.99`, `Cervical Spine 0.95`, `Thoracic Spine 0.82`, `Heart 0.70–0.88`, `Carotid 0.75`, `Femoral Artery 0.45`, `Weight-bearing Bone 0.76`, `Liver 0.35–0.67`, `Lung 0.25–0.53`, `Viscera 0.20–0.44`, `Limb Bone 0.42`, `Rib 0.20`). Clamped `1%–99%`.
* **Multi-Hit & Blast Combination (`combineBurstTerminalResults`)**: Multiplies `(1 - incap)` across major hits, aggregates superficial `< 35 J` non-vital hits (`minorShock`), multiplies by `(1 - concussionIncapProb)` and blast survival multipliers, tightens critical window via $t_{\text{crit}} / (1 + 0.25(\text{bleedCount} - 1))$, and unions all trauma flags.

---

## 7. Explosives, Grenade Throws & Detonation Physics (`js/explosives.js`)

### 7.1 3D Grenade Throw Trajectory & Bounces
* **Launch Envelope**: Nominal lob angle $\theta = 42^\circ$, aerodynamic drag parameter $k_d = \frac{1}{2}\rho_{\text{air}} C_d A_{\text{grenade}} / m_{\text{kg}}$ ($C_d = 0.48$), air density $\rho_{\text{air}} = P / (287.058\,T_K)$. Ideal required launch speed adjusted for drag and modest post-landing ground roll distance (`min(1.6, 0.14 d)`), clamped at $V_{\max}$ (from `strength`, `posture`, and grenade mass).
* **Rayleigh Throw Scatter**: Applies `d100Roll` quantile radial factor $\sqrt{-2\ln(1-q)}$ and `clockHour` (`12:00` = long/overshoot, `6:00` = short, `3:00` = right) with `skill`-governed lateral & range error (§2.1).
* **3D Integration (`stepThrowFlight`)**: Semi-implicit Euler at $\Delta t = 0.01\text{ s}$ up to `fuseSec`:
  * **Air Drag**: $\mathbf{a} = -k_d |\mathbf{v}|\mathbf{v} - g\hat{z}$.
  * **Cover Wall Reflection**: When $z_{\text{avg}} \le h_{\text{cover}}$ across a map obstacle segment with inward normal $\hat{n}$ ($\mathbf{v}\cdot\hat{n} < 0$), reflects horizontal velocity $\mathbf{v}' = (\mathbf{v} - (1 + e)\mathbf{v}_n)\cdot 0.82$ and scales $v_z$ by `0.85`.
  * **Ground Bounce & Roll**: On $z \le 0$, if $|v_z| > 0.75\text{ m/s}$, rebounds vertically ($e \in [0.15, 0.65]$) and dampens horizontal speed by `0.48`; otherwise transitions to ground roll with `8.5 m/s²` sliding friction until stopping.

### 7.2 Kinney–Graham Chemical Airblast & Cover Shielding
* **TNT-Equivalent Scaled Distance (Hopkinson–Cranz)**:
  $$W_{\text{eff}} = m_{\text{filler,kg}} \cdot \text{RE} \cdot f_{\text{surface}}, \qquad Z = \frac{\max(0.15, d_{3\text{D}})}{W_{\text{eff}}^{1/3}}$$
  where $f_{\text{surface}} = 1.7$ for near-ground bursts ($z \le 0.35\text{ m}$) to model surface shock reflection, else `1.0`.
* **Peak Incident Overpressure (`computeBlastOverpressureKpa`)**:
  $$P_{\text{raw}} = P_{\text{atm,kPa}} \cdot \frac{808\bigl(1 + (Z / 4.5)^2\bigr)}{\sqrt{1 + (Z / 0.048)^2}\sqrt{1 + (Z / 0.32)^2}\sqrt{1 + (Z / 1.35)^2}}$$
* **Obstacle Diffraction Shielding (`evaluateBlastOnCombatant`)**: Intersecting a map wall along the ray to combatant mid-height applies attenuation `0.30x` (`Standing Wall`), `0.52x` (`Crouching Cover`), or `0.72x` (`Prone Cover`).
* **Radii & Injury Thresholds**: Binary-searches `140 kPa` (lethal blast circle) and `35 kPa` (concussion circle). Medical flags trigger at `>= 35 kPa` (`Tympanic Rupture`), `>= 45 kPa` (`Blast Overpressure Concussion`, `25%–90%` incap), and `>= 110 kPa` (`Pulmonary Blast Injury`, `75%–99%` incap & critical decompression hazard).

### 7.3 Gurney Fragmentation & Solid-Angle Sampling
* **Gurney Initial Velocity (`computeGurneyVelocityMs`)**: For munitions with `fragCount > 0` and casing mass $M > 0.005\text{ kg}$:
  $$V_0 = 0.76 \cdot G \cdot \left(\frac{M_{\text{case}}}{C_{\text{filler}}} + 0.6\right)^{-0.5}$$
* **Solid-Angle Ray Sampling (`generateFragmentRaysForCombatant`)**: Using a deterministic FNV-1a seeded PRNG (`createSeededRng`) keyed on detonation ID + coordinates:
  * Expected fragments intersecting a combatant's posture bounding box at 3D distance $d$:
    $$E[N] = N_{\text{frag}} \cdot \frac{w_{\text{box}}\,h_{\text{box}}}{4\pi d^2}$$
    rounded stochastically (capped at `48` sampled rays/combatant; max `45 m`).
  * **Mott Mass Distribution & Chunk Drag**: Each sampled fragment draws mass $m \sim m_{\text{mean}}\cdot U(0.55, 1.45)$, equivalent steel sphere diameter ($d = (6m / (\pi \cdot 7850))^{1/3}$), initial speed $V_0 \cdot U(0.88, 1.12)$, and air drag deceleration $v_{\text{impact}} = v_{\text{launch}} e^{-k_{\text{drag}} d_{\text{ray}}}$ with $C_d = 1.15$, before evaluating cover obstacles, armor, and exact SVG silhouette anatomy using `BULLET_TERMINAL_TYPES.Fragment`.

---

## 8. Encounter Clock & In-Flight Projectiles (`js/app.js`)

* **Clock Advancement**: Stepping `+0.1s`, `+1.0s`, or `Next Event` advances `db.clock` (`1 ms` internal precision, `0.1 s` readout), steps sequential combatant `actionQueue` tasks, and advances active projectiles simultaneously:
  * **Grenades (`db.map.activeExplosives`)**: Track `elapsedSec` across `flying` → `armed` (`elapsedSec >= flightTimeToGroundSec`) → `detonated` (`elapsedSec >= fuseSec`). While non-detonated, grenades appear in **In-Flight Projectiles** in the Action Timeline and are removed from the tracker upon detonation.
  * **Long-Range Bullets (`db.map.activeBullets`)**: Shots with `max(timeOfFlight) >= 0.20 s` enter real-time flight (`status: 'flying'`) instead of resolving immediately on click. They show in **In-Flight Projectiles** (`Action Timeline`), **In-Flight Bullets** (with **Impact Now**), and animated cyan tracer dots on the 2D map (`elapsedSec - shotTimeSec` / `timeOfFlight`), resolving external/terminal impact and removing themselves from the tracker once `elapsedSec >= impactTimeSec`.

---

## 9. Persistent Combatant Physiology & Medical Effects (`js/medical.js`)

### 9.1 Wound Extraction & Roll-Under Incapacitation (`buildWoundSpecFromOutcome`, `resolveIncapacitationRoll`)
When wounds are committed to `char.medical`, each hit/blast separates:
* **Compartmentalized Bleed Rates (`mL/s`)**: Extremity arteries/soft-tissue (`bleedExtremityMlSec`), junctional/neck/torso packable bleed (`bleedPackableMlSec`), and internal cavity bleed (`bleedInternalMlSec` from Heart `28–66 mL/s`, Liver `5.5–14 mL/s`, Lung `2–5 mL/s`, Viscera `1.5–4.5 mL/s`).
* **Threshold Decomposition**: Separates `unconsciousPct` (CNS, cardiac collapse, severe blast/hypoxia shock) from full `incapPct` (which includes spinal paralysis, weight-bearing leg/pelvis fracture `Prone` lock, arm trauma, and temporary `stunDurationSec` `4–28 s`).
* **Standard TTRPG `d100` Roll-Under (`1..100`)**:
  * Lethal CNS hits with `roll <= max(25, round(0.5 * unconsciousPct))` → **`dead`** (KIA).
  * `roll <= unconsciousPct` → **`unconscious`** (forces `Prone`, clears `actionQueue`).
  * `roll <= incapPct` → structural/stunned (`Paralyzed`, `Downed / Forced Prone`, `Stunned & Arm Disabled`, or `Stunned N s`).
  * `roll > incapPct` → resists acute incapacitation (`conscious`), carrying live physiological & capability penalties forward.

### 9.2 Coupled Cardiovascular & Respiratory Clock Model (`stepCombatantPhysiology`, `recomputeVitalsSnapshot`)
Sub-stepped at $h \le 0.5\text{ s}$ across each `advanceClock` step:
* **Blood Volume & ATLS Shock Classes I–IV**: Baseline $V_{\max} = 70\cdot m_{\text{kg}}\text{ mL}$. Bleed scales with pressure $(0.45 + 0.55 \cdot \text{clamp}(\text{MAP}/75, 0, 1.15))$, minus treatments (`Tourniquet`: extremity bleed `0.05x`; `Hemostatic Packing`: packable bleed `0.38x`; `IV Resuscitation`: `+14 mL/s` fluid replacement).
* **HR & Blood Pressure (`HR`, `SBP/DBP`, `MAP`)**: Piecewise ATLS compensation curves (`Class I < 15%`, `Class II 15–30%`, `Class III 30–42%`, `Class IV > 42%` pre-terminal bradycardia) boosted by `painLoad` / `concussionLoad` stress and degraded up to `-85%` SBP/DBP by cardiac damage (`cardiacDamage`).
* **Oxygenation (`SpO2 %`) & Cerebral Delivery (`cerebralDO2Pct`)**:
  $$\text{SpO}_2 = \text{clamp}\bigl(98 - 34 \cdot p_{\text{pneumo,eff}} + 8\cdot \mathbb{1}_{\text{O}_2} - 0.25\max(0, 70 - \text{MAP}),\; 42,\; 100\bigr)$$
  where `chestSeal` drops pneumothorax severity to `0.35x` (untreated pneumothorax worsens at `+0.0025/s`). Cerebral $DO_2 \propto (\text{MAP}/93)(\text{SpO}_2/98)(0.35 + 0.65 f_{\text{blood}})$ triggers **dynamic unconsciousness** below `52%` ($< 55\text{ mmHg}$ MAP or $< 75\%\text{ SpO}_2$), and death (`dead`) at $\ge 52\%$ blood loss, $\text{MAP} \le 26$, or `180 s` cumulative severe anoxia.

### 9.3 Live Combat Capability Feedback (`computeEffectiveCapabilities`)
Conscious impaired combatants feed live penalties into `buildEffectiveCombatant()` (shooting & grenade throwing) and `advanceClock()`:
* **`effectiveSkill`**: $\text{skill} - (\text{painPen} + \text{concPen} + \text{hrPen} + \text{hypoxiaPen} + \text{hypoMapPen} + \text{armPen})$, floored at `1.0`.
* **`effectiveStrength`**: $\text{strength} \cdot (1 - 0.95 f_{\text{loss}})(1 - 0.25 p_{\text{pain}})(0.82\text{ if SpO}_2 < 92)(0.55\text{ if armDisabled})$, floored at `1.0`.
* **`resolveSurvivalRoll()`, Critical Extensions & `healSingleWound()`**: Each persisted wound retains its full anatomical `layerResults`, subsampled wound channel `profile`, `totalCrushCm3`, `maxTempCavityCm`, `penetrationCm`, `criticalRemainingSec`, `stabilizationNote`, `healingLabel`, and baseline `survivalRates`. Applying or queuing active field care calls `applyTreatmentExtensionToWound()`, reversibly adding hazard-matched stabilization time to `criticalRemainingSec` (e.g., `tourniquet` `+1500 s` / pauses extremity bleeds, `chestSeal` `+900 s` / pauses pneumothorax, `hemostaticPacking` `+480 s`, `ivResuscitation` `+600 s`, `oxygen` `+180 s`) and slowing unpaused bleed countdowns (`0.45x`). `computeAggregateWoundPrognosis()` outputs 3 live tiers (`currentPct`, `aidStationPct`, `hospitalPct`), interpolating `currentPct` from `untreatedPct` toward `firstAidPct` and partial `aidStationPct` via hazard-weighted treatment `coverage` and applying hypovolemia/hypoxia/expired-timer penalties, feeding standard roll-under **Survival Checks** (`roll <= careTierPct`). Individual wounds can also be cleared via `healSingleWound()`, removing their proportional blood-loss share and recomputing residual medical flags or resetting to `Healthy` if no wounds remain.
* **Sway, Recoil, Reaction Latency & Transparency (`drivers`, `deltaSummary`)**: `extraSwayMult` (`1.0–3.0x`) multiplies aim sway/handling in `ballistics.js`, `recoilRecoveryMult` (`0.30–1.0x`) slows burst recovery, `actionSpeedMult` (`0.35–1.0x`) slows queued actions, `reactDelayAddSec` (`0.16 * concussionLoad/100 + 0.08 * painLoad/100`) widens melee defender choice reaction latency in `melee.js`, and `legsDisabled` / `paralyzed` locks posture to `Prone`. Every non-zero physiological stressor (`Pain Load`, `Concussion`, `Blood Loss`, `Tachycardia`, `Hypoxia`, `Low BP (MAP)`, `Arm Trauma`, `Leg Fracture`, `Limb Amputation`) is emitted in `computeEffectiveCapabilities().drivers` and rendered directly on Combatant Cards, the Medical modal modifier grid, and Workbench impairment callouts.

### 9.4 Traumatic Amputation & Asymmetric Limb Capabilities (`terminal.js`, `explosives.js`, `melee.js`, `medical.js`)
* **Limb Taxonomy (`js/species.js`)**: Human extremities map to `right_arm`, `left_arm`, `right_leg`, `left_leg`; quadruped animals map to `front_right`, `front_left`, `rear_right`, `rear_left`. Every limb SVG shape and anatomical bone/artery in `assets/silhouettes/*/*.svg` carries `data-limb` and `data-stump="x,y"`. `detectHitZoneFromSvg()`, `detectAnatomyFromSvg()`, and `evaluateCachedSilhouetteHit()` skip severed limbs in `char.medical.amputatedLimbs` and resolve intact limb names cleanly (`Left Arm`, `Right Leg`, `Front-Left Leg`, etc.).
* **Amputation Evaluators (`evaluateLimbAmputation` & `evaluateBlastOnCombatant`)**:
  * **Ballistic (`js/terminal.js`)**: Evaluates single-shot and burst/pellet cumulative `evaluateLimbAmputation()` on shattered bone or wide cavitation (`cavToWidth >= 1.38`), weighting deposited energy vs $E_{\text{crit}} = 1350\,\text{depthScale}^{1.55}\cdot\text{distalMult}\cdot\text{massScale}^{0.32}\text{ J}$, cavitation/crush ratios, and stump bleed rate (`17.5–24 mL/s` scaled by body mass).
  * **Blast (`js/explosives.js`)**: For each intact limb at detonation distance $R$, scales reflected overpressure (`320–1350 kPa` onset $\to$ full avulsion) by charge TNT mass scale, limb armor factor (`0.58x` covered), and explosive shock boost.
  * **Melee Cut (`js/melee.js`)**: Heavy chopping cleaves that fracture limb bone compare deposited energy to $E_{\text{cut,crit}} = 115\,\text{depthScale}^{1.42}\cdot\text{distalMult}\cdot\text{massScale}^{0.35}\text{ J}$.
* **Roll Resolution & Capability Gates**: `applyWoundSpecToCombatant()` rolls independent `d100 <= riskPct` checks per candidate limb, persists `med.amputatedLimbs`, adds acute arterial stump bleed + `+26` pain + critical window (`<= 150 s`), and falls back stances (`melee_2h`/`melee_shield` $\to$ `melee_1h`). `computeEffectiveCapabilities()` exposes `usablePostures`, `moveLimbSpeedMult`, `canUseTwoHanded`, `canUseOffhandShield`, `canUseOneHanded`, and `reloadTimeMult` (`1.6x` 1-handed reload) enforced across firing (`isTwoHandedWeapon()`), launchers, melee, throwing, timeline queues, and locomotion (`movement.js`).

---

## 10. Melee Combat Physics (`js/melee.js`)

### 10.1 Rotational Swing & Linear Thrust Kinematics (`computeMeleeKinematics`)
* **Swing Kinematics**: Couples arm rotational inertia ($I_{\text{arm}} = 0.14\text{ kg}\cdot\text{m}^2$) with weapon inertia $I_{\text{wpn}} = m_{\text{wpn}}(r_{\text{grip}} + L \cdot b_{\text{pct}})^2 + \frac{1}{12}m_{\text{wpn}} L^2$. Torque scales with `effectiveStrength` (`strScale = 0.62 + 0.082 * str`), grip (`1.24x` for `2h`), and `telegraph` $\tau \in [0, 1]$ (`0.72 + 0.63 * \tau`).
* **Thrust Kinematics**: Linear drive accelerates weapon plus committed torso/arm body mass (`extraBodyKg`), scaled by `(0.76 + 0.64 * \tau)` and posture (`0.62x` prone).
* **Wind-up Exposure, Preparation & Feinting**:
  $$t_{\text{windup}} = \text{clamp}\Bigl((0.12 + \Delta_{\text{inertia}} + 0.42\,\tau)\,(1.12 - 0.024\,\text{skill}_{\text{melee}})\,k_{\text{prep}} + 0.22\,\mathbb{1}_{\text{feint}},\; 0.14,\; 0.95\Bigr)\text{ s}$$
  Feinting requires `effectiveMeleeSkill >= 3` and shifts the defender's choice reaction delay upward by $\Delta t_{\text{feint}} = \text{clamp}(0.08 + 0.03(\text{atkSkill} - \text{defSkill}), 0.04, 0.28)\text{ s}$.
* **Pre-Strike Tactical Setups (`MELEE_PREP_PRESETS`)**: Combatants can hold at most one active setup on `combatant.meleePrep` (queued from the dedicated Melee Panel or **Queue Action** modal and armed upon completion on the Encounter Clock):
  * `seme` (**Draw Opening**, `1.4 s` action, `5.0 s` TTL): `+15%` Hit, `+6%` Exact Hit, tight aim dispersion, `1.0x` wind-up.
  * `tame` (**Coiled Stance**, `1.8 s` action, `5.0 s` TTL, target-agnostic): `0.72x` wind-up (`-28%` wind-up time), `+4%` Hit, `+4%` Exact Hit.
  * `bind` (**Weapon Bind / Beat**, `0.9 s` action, `4.0 s` TTL): `0.95x` wind-up, `+6%` Hit, `-18%` enemy Weapon Parry, `-12%` enemy Shield Block.
  * `step` (**Offline Angle Step**, `1.1 s` action, `4.5 s` TTL): `+5%` Hit, `+12%` Exact Hit, `-14%` enemy Shield Block.
  * **Invalidation**: Consumed upon resolving a melee strike, expired after TTL or loss of consciousness, and voided immediately if the combatant receives applied wound damage (`!stoppedBy`, `incapPct >= 8`, or bleeding > 0) or is forced into a non-shield defense (`parried`, `dodged`, `deflected_hit`); parrying with an off-hand/shield (`defenseMode === 'shield'` / `shield_blocked`) preserves the main-weapon setup.

### 10.2 Two-Roll Exchange, Recovery & Defense Vulnerability
* **Attacker Hit (`d100 <= hitChancePct`)**: Computed from `effectiveMeleeSkill`, `telegraph` accuracy penalty (`-14 * \tau`), posture, `atkPrep` hit/exact modifiers, and map reach validation (`reachMinM <= dist <= reachMaxM`). Marginal hits (`exactPct < rollAtk <= hitChancePct`) sample off-center drift proportional to $\sigma_{\text{aim}}$ along the swing plane or thrust cone.
* **Defender Reaction (`d100 <= defenseChancePct`)**: Choice visual/motor reaction time $t_{\text{react}} = \text{clamp}(0.40 - 0.018\cdot\text{defSkill} + \text{pain/conc} + \Delta t_{\text{feint}} + \Delta t_{\text{defRec}}, 0.18, 0.72)\text{ s}$ enters a logistic curve on $\Delta t = t_{\text{windup}} - t_{\text{react}}$, combined with skill differential, `atkPrep` parry/shield penalties, `defRecovery` penalties, and mode mechanics (`parryRating` for weapon parries, `shield.parryBonus` for shield blocks, and strength minus armor/shield encumbrance & limb injuries for `dodge`).
* **After-Strike Recovery (`computeMeleeRecoverySec`)**: Every resolved strike (both **Strike Now** and **Queue Strike**) automatically unshifts a **Recover Guard** (`meleeRecovery`) action onto `attacker.actionQueue` scaled from weapon rotational inertia, grip/balanced weight, skill, `telegraph` commitment, and outcome multiplier (`1.0x` contact, `1.22x` rebound on `parried`/`shield_blocked`, `1.48x` swing / `1.28x` thrust miss/dodge `whiff`, clamped `0.25–1.65 s`). While recovering at `actionQueue[0]`, a defender suffers realistic biomechanically scaled defense penalties (`defRecovery`):
  * **Contact / Guard Recovery (`contact`)**: `+0.05 s` reaction delay; `-14%` Weapon Parry, `-18%` Dodge, `-6%` Shield Block.
  * **Parried / Rebound (`parried`)**: `+0.08 s` reaction delay; `-20%` Weapon Parry, `-20%` Dodge, `-8%` Shield Block.
  * **Whiff / Overextension (`whiff`)**: `+0.14 s` reaction delay; `-34%` Weapon Parry, `-32%` Dodge, `-15%` Shield Block.
* **Combined Outcomes (`resolveMeleeExchange`)**:
  * `rollDef <= cleanDefPct`: **Clean Parry / Shield Block / Dodge** (0 tissue injury unless heavy blunt shock transfers through a shield).
  * `cleanDefPct < rollDef <= defenseChancePct`: **Glancing / Redirected Defense** — kinetic energy drops (`0.45–0.60x`) and the impact point shifts laterally outward (`+14–22 cm`) onto peripheral zones (limbs, ribs, or off-silhouette miss) before SVG hit detection runs.

### 10.3 Non-Ballistic Armor & Cut / Pierce / Blunt Tissue Model (`evaluateMeleeTerminal`)
* **Armor Differentiation**: Presets specify `cutDefeatJ`, `pierceDefeatJ` (scaled by `pierceTipFactor * (tipAreaMm2 / 7.5)` so fine stiletto/knife thrusts bypass soft Kevlar weave while failing against `stab_vest`, `chainmail`, `brigandine`, and rigid plates), and `bluntDamping`.
* **Cut / Pierce Layer Integration**: Consumes energy across `buildTissueStack()` layers via edge/tip resistance (`J/cm`), arresting shallow cuts on bone while severing superficial muscle & vessels (`meleeBleedBonusMlSec`) and creating realistic wide-gash lacerations (`Cut`) or narrow deep channels (`Pierce`).
* **Blunt Impulse Model**: Computes stress concentration and cranial/thoracic $G$-impulse to trigger bone fractures (`Skull`, `Ribs`, `Femur`, `Humerus`), blunt pulmonary contusions, and concussive unconsciousness risk (`meleeConcussionAdd`, `meleeUnconProb`) without penetrating skin unless ridge tearing thresholds are exceeded.

---

## 11. Thermal Burn Physics, Molotov Incendiary & Parkland Shock (`js/burns.js`)

### 11.1 Thermal Dose, Degree Depth & Rule-of-Nines TBSA (`evaluateBurnTerminal`)
* **Incident Thermal Dose & Armor Shielding**: Given radiant/convective heat flux $q$ (`kW/m²`) and exposure time $t_{\text{exp}}$ (`s`), raw thermal dose $Q_{\text{raw}} = q \cdot t_{\text{exp}}$ (`kJ/m²`) passes through thermal properties of equipped `bodyArmor` and `helmet` (`THERMAL_ARMOR_PROPS`), attenuating short flashes (`0.12x–0.38x`) unless sustained burning fuel triggers synthetic-fiber melt soak (`UHMWPE` / `Aramid` melt penalty `1.18x–1.35x`).
* **Burn Depth Classification (Stoll–Chianta / Henriques Thresholds)**:
  * `< 14 kJ/m²`: Sub-threshold heat (`0` burn injury).
  * `14–37 kJ/m²`: **1st-Degree Superficial** (epidermal erythema, high pain).
  * `38–114 kJ/m²`: **2nd-Degree Partial-Thickness** (dermal blistering, plasma extravasation).
  * `115–259 kJ/m²`: **3rd-Degree Full-Thickness** (eschar, nerve-ending destruction, vascular thrombosis, escharotomy/contracture risk).
  * `>= 260 kJ/m²`: **4th-Degree Deep Char** (deep subcutaneous/fascial/muscle necrosis).
* **TBSA Coverage Modes (`computeZoneBurnTbsa`, `computeBurnAreaStats`)**: Uses SVG anatomical `hitZone` ceilings (`ZONE_TBSA_LIMITS`) scaled by coverage preset: `spot` (`~35%` of struck zone), `region` (`~70%` of zone), `aspect` (exposed half-zone), `whole_facing` (`~42%` TBSA whole-facing body flash), or `custom` (`0.5–95%` manual TBSA), projecting body-clipped SVG burn area radii via Mosteller BSA ($\text{BSA} = \sqrt{H \cdot m / 3600}$).

### 11.2 Molotov Cocktail & Time-Based Continuous Burns (`js/explosives.js`, `js/medical.js`)
* **First-Impact Shatter (`breakOnFirstImpact`)**: `category === 'incendiary'` (`exp_molotov`) terminates 3D flight on its very first cover wall collision or ground impact (`fuseOnImpact`), triggering immediate ignition (`detonated`).
* **Fuel Splash Pool & Radiant Flash (`evaluateIncendiaryOnCombatant`)**:
  * Inside `splashRadiusM` (`2.8 m`): Ignites a continuous `Molotov Fuel Splash` (`activeBurns`, initial `0.5 s` splash, clinging `18 s` or fed continuously while standing in the burning `45 s` ground pool) that escalates `1° → 2° → 3° → 4°` and armor melt-soak second-by-second on the Encounter Clock until extinguished (`Stop Burn`, `Extinguish Fire`, or `4.0 s` `Drop & Roll`).
  * Between `splashRadiusM` and `thermalFlashRadiusM` (`1.65 * splashRadiusM` overlay / `2.1 * splashRadiusM` radiant envelope), attenuated by intervening map cover obstacles: Delivers a brief `1.5 s` radiant fireball flash across the exposed facing aspect.
* **GM Start / Stop Active Burns (`startActiveBurnOnCombatant`, `stopActiveBurnOnCombatant`)**: Any Direct Burn can be evaluated instantaneously OR ignited continuously onto a combatant, stepping `stepCombatantPhysiology` across clock increments and updating the single accumulated burn wound in `med.wounds` cleanly until extinguished.

### 11.3 Parkland Capillary Fluid Leak, Airway Edema & Modified Baux Survival (`js/medical.js`)
* **Parkland Fluid Shift (`burnFluidLossMlSec`)**: Partial/full-thickness burns (`>= 2°`, scaling up strongly above `15% TBSA`) lose intravascular plasma continuously per $4\,\text{mL}\cdot m_{\text{kg}}\cdot \text{TBSA}_{\%}$ over `8 h` (`+50%` accelerated early shift rate in combat timescale), draining circulating volume and driving hypovolemic tachycardia/hypotension just like hemorrhage—except **Tourniquets** do not stop capillary third-spacing, whereas **IV Resuscitation** restores intravascular volume directly (`+14 mL/s`).
* **Thermal Inhalation / Airway Edema (`burnInhalationSev`)**: Head/neck/face burns and fuel-flash inhalations progressively narrow alveolar gas exchange in `stepCombatantPhysiology()`, depressed proportionally until stabilized with **Airway / O2**.
* **Modified Baux Score**: Evaluates 4-tier survival (`Untreated`, `First Aid`, `Aid Station`, `Hospital`) from $B = 28 + \text{TBSA}_{\%}\cdot f_{\text{depth}} + 17\cdot\mathbb{1}_{\text{inhalation}}$ plus shock/critical-window curves.

---

## 12. Optical Visibility, Wind-Drifted Smoke & Sightline Obscuration (`js/visibility.js`)

### 12.1 Ambient Illumination, Meteorological Visibility & Beer–Lambert Extinction
* **Ambient Illumination (`ambientLight`) & Atmospheric Fog (`visibilityM`, `1–10000 m`)**: Separated cleanly in `db.environment` and `db.environments` presets (`ICAO Clear`, `Arid Highland`, `Cold Alpine`, `Dusk / Light Fog`, `Dense Fog`, `Starlight Clear`, `Moonless Pitch Dark`):
  * **`AMBIENT_LIGHT_PRESETS`**: `daylight` (unaided `10000 m`), `twilight` (`160 m`), `starlight` (`24 m`), `pitch_dark` (`4 m`).
  * Effective unaided range is $V_{\text{eff,unaided}} = \min(V_{\text{atm}},\, V_{\text{light}})$, giving $\sigma_{\text{env}} = 3.0 / V_{\text{eff}}\;\text{m}^{-1}$.
* **Wind-Drifted Smoke Plumes (`computeSmokePlumeLobes`)**: Ignited smoke grenades (`exp_m18_smoke`, `exp_rdg2_smoke`) and GM-placed map smoke clouds (`db.map.smokeClouds`) transport downwind along $\text{downAz} = (\text{windDirDeg} + 180^\circ) \bmod 360^\circ$ at surface drift speed $v_{\text{drift}} = 0.55\,v_{\text{wind}}$, spreading crosswind across overlapping Gaussian lobes while diluting optical density via $1 / (1 + 0.12\,v_{\text{wind}})$ and clipping downwind span against `high` solid walls. Grenades ramp up over `7 s`, persist through `smokeDurationSec`, detach downwind at burnout, and fade over `12 s`. Each cloud also supports an **`irBlocking`** flag distinguishing multispectral brass/carbon IR-screening smoke from standard visible screening smoke (`M18`/`RDG-2B`).
* **Sightline & Close-Quarters Integration**:
  * **Firearm Sightlines (`evaluateSightlineVisibility`)**: Integrates Beer–Lambert optical depth $\tau = 3d/V_{\text{eff}} + \int \kappa_{\text{smoke}}(s)\,m_{\text{optic}}\,ds + \tau_{\text{local}}$ along Shooter → Target (`16–48` samples across active plumes). Visual contrast $C = e^{-\tau}$ adds pointing dispersion $\sigma_{\text{vis}}$ (`MOA`: mild haze $\to$ faint silhouette $\to$ `+96 MOA` blind obscuration) and aim-sway scaling `(1 + 0.65 * (1 - C))` in `js/ballistics.js`.
  * **Asymmetric Melee Contrast (`evaluateMeleeVisibility`)**: Evaluates attacker contrast (`atkContrast`) and defender contrast (`defContrast`) independently in `js/melee.js`, penalizing attacker `hitChancePct` (`-up to 44%`), `exactPct`, and `dispersionCm` (`up to 2.4x`) while independently penalizing defender `reactDelaySec` (`+ up to 0.28 s`), `Weapon Parry` (`-42%`), `Dodge` (`-36%`), `Shield Block` (`-24%`), plus tube-FOV peripheral penalties (`meleeDefModPct`) when fighting in goggles.

### 12.2 Night Vision ($I^2$) & Thermal (LWIR) Optics (`VISION_OPTIC_PRESETS`)
Each combatant carries a `visionOptic` equipment slot evaluated inside `resolveEffectiveAmbientVisibility()` and `getSmokeOpticMultiplier()`:
* **Image Intensifiers (`nvg_gen2`, `nvg_gen3`)**: Boost `twilight` (`180 m` / `420 m`) and `starlight`/`pitch_dark` (`95 m` / `260 m`) vision cleanly (`autoFlipDaylight: true` reverts to unaided eyes in bright daylight), remain vulnerable to water-droplet fog (`fogMult: 0.92–0.95`) and standard smoke (`smokeMult: 1.02–1.05`), and apply mild binocular/monocular close-quarters peripheral defense penalties (`-4%` Gen 2+, `-2%` Gen 3).
* **LWIR Thermal Optics (`thermal_handheld`, `thermal_wps`)**: Operate independently of ambient illumination (`0 lx` pitch dark clear up to `450 m` / `950 m`), penetrate haze/fog (`fogMult: 1.85–2.15`) and standard non-IR smoke (`smokeMult: 0.04–0.05` / `0.03–0.06` across Light–Dense visible clouds), yet are blocked by multispectral **`IR-Block`** smoke (`irSmokeMult: 0.85 / 0.82`) and suffer mild thermal-crossover attenuation when ambient `tempC` approaches body temperature (`30–40 °C`). Note that **`thermal_wps`** (Weapon Sight) has `appliesToMelee: false`, so a rifle thermal optic does not improve close-quarters melee fighting, whereas unmagnified **`thermal_handheld`** has `appliesToMelee: true` alongside a rifle-pointing scatter cap (`aimAssistFactor: 0.68`) when naked eyes cannot see the target.
* **Fusion Goggles (`fusion_envg` ENVG-B)**: Combines Gen 3 $I^2$ clarity (`320 m` in darkness, `maxRangeM: 650 m`) with LWIR thermal smoke penetration (`smokeMult: 0.05`, `irSmokeMult: 0.82`, `appliesToMelee: true`, `-2%` melee defense FOV penalty).

---

## 13. Species Silhouettes, Human Melee Stances & Animal Targets (`js/species.js`)
* **Directory Layout (`assets/silhouettes/{species}/{pose}-{aspect}.svg`)**:
  * Each limb `[data-zone]` path/rect and `[data-organ]` bone/artery element carries `data-limb` (`right_arm` / `left_arm` / `right_leg` / `left_leg` on humans; `front_right` / `front_left` / `rear_right` / `rear_left` on animals) and unscaled stump anchor `data-stump="x,y"`, allowing `renderTargetSVG()` to hide amputated limbs, draw stump markers, and exclude lost limbs from live raytracing.
  * **`human/`**: Shooter silhouettes (`standing`, `crouched`, `prone`) plus four 8-directional melee fighter guards (`melee-1h`, `melee-2h`, `melee-shield`, `crouched-melee`). When `combatant.stance` is `'auto'`, `resolveSilhouetteKey()` displays melee guards automatically during `Melee Combat` mode (matching equipped 1H, 2H, or held shield gear) and shooter silhouettes during ballistic firefights, or follows explicit GM overrides via `#target-stance-select` / Data Manager.
  * **Animal Subdirectories (`canine/`, `feline/`, `boar/`, `bear/`, `deer/`, `horse/`)**: Each holds 8 directional SVGs generated via 3D right-handed anatomical ellipsoid/capsule projection for `standing` and `prone` (plus upright `reared` for `bear`), matching zone priority (`Head / Cranium`, `Neck`, `Thorax (Center Mass)`, `Abdomen / Pelvis`, `Legs`, plus raised forelimbs on `Reared` Bears) and scaled by `target.heightCm / species.refHeightCm`.
* **Quadruped Ballistic & Medical Physics**:
  * **Species Mass & BSA Scaling**: `computeMaxBloodVolumeMl()` (`70 mL/kg` clamped down to `4 kg`) and `computeBurnAreaStats()` scale circulating blood volume (`2,660 mL` canine vs. `20,300 mL` grizzly vs. `35,000 mL` horse) and thermal burn area accurately across non-human targets, while species thick hides (`boar`, `bear`) increase surface `data-skin-cm`.
  * **Natural Attacks & Defense Restrictions**: Six `natural` weapons (`mwpn_nat_canine_bite`, `mwpn_nat_feline_claws`, `mwpn_nat_boar_tusks`, `mwpn_nat_bear_maul`, `mwpn_nat_deer_antlers`, `mwpn_nat_horse_hoof`) integrate cleanly into melee strike and timeline queues, while `canCombatantShoot()` prevents animal combatants from firing guns or throwing grenades and `computeMeleeProbabilities()` routes animal defenders from Weapon Parry/Shield Block to `Dodge / Evade`.

---

## 14. Standalone Stealth, Visual Spotting & Noise Detection Tool (`js/detection.js`)
* **Dual-Channel Visual Recognition (`computeVisualAtRange`)**: Combines visible-spectrum Beer–Lambert light/fog/concealment extinction (`AMBIENT_LIGHT_PRESETS`, `VISION_OPTIC_PRESETS`) and LWIR thermal contrast (`DET_THERMAL_STATE_PRESETS`, `irSigMult`, `irTrans`), Johnson-criterion angular clarity ($\text{mrad}$ scaled by day zoom and target silhouette area), movement contrast multipliers (`DET_PACE_PRESETS`), peripheral FOV arc weighting (`DET_ARC_PRESETS`), and stealth vs. perception hazard rate $\lambda_{\text{vis}}$ into window probability $P_{\text{spot}} = 1 - e^{-\lambda_{\text{vis}} t_{\text{obs}}}$ and mean recognition time $1/\lambda_{\text{vis}}$.
* **Acoustic Attenuation & Masking (`computeAudioAtRange`)**: Propagates source sound levels $L_{1\text{m}}$ (or dynamic `footsteps` levels scaled by pace, ground surface, heavy gear rattle, and stealth skill) using spherical spreading $20\log_{10}(R)$, temperature/humidity-sensitive air absorption $\alpha_{\text{air}}(f) R$, foliage/wall insertion loss, and wind refraction (`DET_WIND_REL_PRESETS`), evaluating an independent ballistic Mach crack corridor when `hasMachCrack` is set. Compares earpro/TTS-adjusted received level against background noise floor (`SNR`) via a logistic detection curve across observation cues, outputting hear chance, bearing error (`±deg`), max range, and unified `d100` roll-under verdict in `#detection-modal`.

---

## 15. Standalone Lockpicking, Bypass & Breaching Tool (`js/lockpicking.js`)
* **Mechanism & Tool Compatibility (`resolveCompatibility`)**: Enforces real-world mechanical constraints between `LOCK_MECHANISM_PRESETS` (`warded`, `lever_tumbler`, `pin_tumbler`, `wafer`, `dimple`, `disc_detainer`, `tubular`, `safe_dial`) and `LOCK_METHOD_PRESETS` (`spp`, `ward_pick`, `rake`, `pick_gun`, `bump_key`, `shim_bypass`, `disc_tool`, `safe_manip`, `drill_core`, `bolt_pry`). For example, `shim_bypass` requires an unshielded latch/shackle, `disc_detainer` blocks hooks/rakes/bumps, and `warded` locks reject tension/pin-stack attacks while yielding quickly to `ward_pick` / `historical_set`.
* **Stochastic Time, Acoustic Noise & Cumulative State (`evaluateLockpickingScenario`, `applyLockpickingRoll`)**: Computes lock difficulty and expected open time from pin/lever/wheel count, security pins (`spools`, `serrated`, `sidebar` anti-rake multipliers), tolerance (`loose` $\to$ `high_sec`), paracentric warding vs. tool thickness, condition (`corroded`, `bound_frame`), tempo, posture/darkness, and stress (`adrenaline`, `one_hand`). Multi-attempt rolls accumulate `progressPct` and `falseSetActive` counter-rotation bonuses, shorten residual expected time, apply `+12 dB` acoustic spikes on slips/oversets, and handle broken-tip keyway jams (`jammed = true`) until cleared or drilled. Supports optional schema-validated **Gemini AI Lock Autofill** (`queryGeminiForLock()` in `js/ai-fill.js`).

---

## 16. Dynamic Melee Exchange & Grappling (`js/melee-exchange.js`, `js/grappling.js`)
* **Multi-Fighter 2D Spatial Analysis (`analyzeMeleeSituation`)**: Evaluates pairwise distance & Measure Band (`out_of_reach`, `long_edge`, `sweet_spot`, `inside_reach`, `clinch_range`), incoming attack arc vs. defender `facingDeg` (`flank > 55°`: `-20%` Def / `+0.11 s` react; `rear > 125°`: `-38%` Def / `+0.26 s` react, blocks Parry & Shield), obstacle ray-checks `0.75 m` behind the defender (`defenderCornered` disables `Give Ground` and penalizes Dodge `-10%`), allied swing crowding within `1.25 m` (`-14%` wide swings), recent defense timestamps within `1.8 s` (**Defense Overload**: `-16%` Def & `+0.09 s` react per stacked defense), and third-party clinch exposure (`-42%` Def, no Parry).
* **Initiative, Footwork & Stop-Hits (`resolveDynamicMeleeExchange`)**: Resolves Lead Actions (`strike`, `feint_strike`, `press_close` with longer-reach `Entry Intercept` checks, `beat_bind`, `crash_clinch`) vs. Responses (`parry`, `shield`, `dodge`, `stop_hit`, `crash_clinch`, `none`). Clean parries, slips, and stuffed clinches grant timed `counterOpening` (`2.5 s` TTL: `0.78x` wind-up, `+10%` Hit, `-10%` enemy Def) and shift tokens `0.35–0.85 m` on the 2D map with obstacle clamping. `stop_hit` compares arrival times (`defArrival <= atkArrival - 0.12 s` cleanly interrupts; otherwise both roll for potential simultaneous **Double Hits** evaluated via cached SVG silhouettes).
* **Clinch & Ground Grappling (`js/grappling.js`)**: Models 1v1 and 2v1 clinch clusters (`db.map.meleeClinches`) across 7 positions (`standing_tieup` $\to$ `standing_dom` $\to$ `standing_back` $\to$ `ground_guard` / `ground_side` / `ground_mount` / `ground_back`), using biomechanical grapple power $P = (4.4\,\text{Str} + 5.0\,\text{Skill} + 1.6\,\text{Agi})(0.72 + 0.28\sqrt{m/78})$ degraded by pain, limb loss, and anaerobic fatigue, with diminishing-return 2v1 assist leverage (`+42%` first helper). Supports 2-on-1 weapon pinning (`weaponControl = 'pinned'`), takedown ground slams, disarms, short-range clinch strikes, and Encounter-Clock-ticked `blood_choke` (`~7–9 s` to cerebral hypoxia unconsciousness) and `joint_lock` (`~4.5 s` to arm break) via `stepActiveClinches()`.

---

## 17. Standalone Hotwiring & Electronic Ignition Bypass (`js/hotwiring.js`)
* **Multi-Gate Security & Era Compatibility (`checkHotwireCompatibility`, `evaluateHotwiringScenario`)**: Enforces hard hardware gates across 5 immobilizer generations (`none`, `resistor_vats`, `rf_transponder`, `smart_can`, `hardened_uwb_sgw`), 4 steering-column locks (`none`, `mech_pin`, `mech_club`, `escl_elec`), shroud access, wiring condition, alarms (`factory_horn` `112 dB`, `tilt_backup` `118 dB`), hidden kill switches, and factory GPS/telematics. Wire-twisting is blocked by RF/CAN immobilizers; UWB time-of-flight, Faraday shielding, motion-sleep fobs, and wall-attenuated RF range limits block `rf_relay`; Security Gateways (`SGW`) heavily penalize `obd_programmer` and authenticated CAN-FD blocks `can_inject`.
* **Two-Stage Steering & Setback Resolution (`applyHotwiringRoll`)**: Electrical bypasses on vehicles with mechanical steering pins resolve as **Engine Started — Steering Still Locked** until the column lock is cleared. Tracks blown main fuses (`fuseBlown`, `+25 s` bridge), ECU/VATS lockout cooldown timers (`lockoutSec`), tripped alarms (`alarmTripped`, `+12 s` horn cut), and optional schema-validated **Gemini AI Vehicle Autofill** (`queryGeminiForVehicle()` in `js/ai-fill.js`).
