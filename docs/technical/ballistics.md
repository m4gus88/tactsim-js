# Internal, External, Map Ray & Terminal Ballistics

> **GM Guide:** [Ballistics, Direct Hits & Explosives](../guides/ballistics-and-explosives.md) · [Technical Index](../../TECHNICAL.md)

---

## 1. Internal Ballistics (`js/internal-ballistics.js`)

Zero-DOM chamber-and-barrel solver integrating projectile travel $x$, velocity $v$, and burnt propellant fraction $z \in [0.015, 1.0]$ with **4th-order Runge-Kutta (RK4)** at time step $\Delta t = 2 \times 10^{-6}\text{ s}$ up to $t_{\max} = 25\text{ ms}$ (linearly interpolated at $x = x_{\text{travel}}$).

* **Payload & Bore Geometry**:
  * Supports bottleneck cartridges and multi-pellet smoothbore shells:
    $$m_b = \bigl(m_{\text{pellet}} \cdot N_{\text{pellets}} + m_{\text{wad}}\bigr) \cdot 6.479891\times 10^{-5}\text{ kg}$$
  * Effective bore cross-sectional area $A = \pi (d_{\text{bore}}/2)^2$ uses `ammo.boreDiameterMm` when $>0$ (12ga wads/shot cups) or `ammo.diameterMm` otherwise.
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
  * Projectile remains locked until $P_{\text{base}} \ge P_{\text{start}}$, then accelerates under $F_{\text{net}} = A\,(0.96 P_{\text{base}} - P_{\text{atm}})$ (~4% barrel/engraving friction).

---

## 2. External Ballistics, Dispersion, Bursts & Shotguns (`js/ballistics.js`)

### 2.1 Atmosphere & Drag Tables
* **Moist Air Density (`computeAtmosphere`)**: Computes saturation vapor pressure via the Magnus formula $610.78 \exp\bigl(17.27 T_C / (T_C + 237.3)\bigr)$, partial dry/vapor pressures $P_d, P_v$, moist gas density $\rho = P_d / (R_d T_K) + P_v / (R_v T_K)$, and humid speed of sound $c = 331.3\sqrt{T_K / 273.15}(1 + 0.0016\, P_v/P)$.
* **Drag Models (`G1`, `G7`, `SPHERE`)**:
  * `G1` and `G7` convert empirical BC (`lb/in²`) via $1\text{ lb/in}^2 = 703.06958\text{ kg/m}^2$ and piecewise-linearly interpolate $C_d(M)$ across Mach `0.0–5.0`.
  * `SPHERE` (buckshot/birdshot pellets) derives cross-sectional area directly from pellet mass & diameter ($BC_{\text{metric}} = m_{\text{kg}} / A_{\text{sphere}}$) and uses compressible sphere drag $C_d(M) \in [0.47, 1.01]$.

### 2.2 3D RK4 Trajectory Integration (`integrateTrajectory`)
Integrates downrange $x$, vertical $y$, lateral $z$ (and velocities $v_x, v_y, v_z$) with **RK4** at $\Delta t = 0.001\text{ s}$ up to `targetRangeM` (max `15 s`), linearly interpolating at $x = \text{targetRangeM}$:
* Relative airspeed $\mathbf{v}_{\text{rel}} = (v_x - w_x,\; v_y,\; v_z - w_z)$ from wind speed/azimuth relative to shooter azimuth.
* Drag acceleration: $\mathbf{a}_{\text{drag}} = -\frac{\rho}{2\,BC_{\text{metric}}}\,C_d(M)\,|\mathbf{v}_{\text{rel}}|\,\mathbf{v}_{\text{rel}}$.
* Gravity: $-g = -9.80665\text{ m/s}^2$ along $y$.
* 3D Coriolis acceleration: $\mathbf{a}_{\text{cor}} = -2\,\boldsymbol{\Omega} \times \mathbf{v}$ from Earth rotation $\Omega = 7.2921159\times 10^{-5}\text{ rad/s}$, `latitudeDeg`, and `azimuthDeg` (vertical Eötvös term reported as `coriolisVertCm`).
* **Gyroscopic Spin Drift (`computeSpinDriftMeters`)**: Disabled when `dragModel === 'SPHERE'` or `barrelTwistInches <= 0`; otherwise computes Miller gyroscopic stability $S_g \ge 1$ and Litz's empirical curve $\text{drift}_{\text{in}} = 1.25\,(S_g + 1.2)\,t^{1.83}$ signed by twist direction.

### 2.3 Dispersion (`d100Roll` & Weapon Cone)
* **Weapon Mechanical Dispersion**: Rejection-sampled 2D Gaussian strictly bounded within radial radius $R = \text{accuracyMoa}/2$ with $\sigma = R/2$.
* **Shooter Rayleigh Quantile Dispersion (`sampleShooterDispersionMoa`)**:
  * Combines $\sigma_{\text{total}}$ from `skill`, `posture`, `aimTimeSec`, and hold-fatigue: if $t_{\text{aim}} > t_{\text{fatigue}}$, multiplies sway by $\min(2.5, 1 + r_{\text{fatigue}}(t_{\text{aim}} - t_{\text{fatigue}}))$.
  * Player `d100Roll` ($k \in [1, 100]$, lower = tighter) maps via inverse Rayleigh CDF to exact radial angular error:
    $$p = \frac{k - 0.5}{100}, \qquad r_{\text{MOA}} = \sigma_{\text{eff}}\sqrt{-2 \ln(1 - p)}$$
  * `clockHour` ($1..12$) sets angle $\theta = (h \bmod 12)\cdot 30^\circ$, decomposed as $x = r \sin\theta$, $y = r \cos\theta$.

### 2.4 Bursts & Multi-Pellet Shotguns (`simulateBurstBallistics`)
* **Burst Timing & Impulse**: Round interval $\Delta t = 60 / \text{cyclicRpm}$. Total ejecta + gas impulse:
  $$I_{\text{recoil}} = \bigl(m_{\text{payload}} + k_{\text{gas}} m_{\text{propellant}}\bigr)\,V_{\text{muzzle}}$$
* **Cumulative Climb & Recovery**: Uncompensated climb per shot $\Delta\theta_{\text{kick}} = \text{climbMult}\,(I / \sqrt{m_{\text{wpn}}})\,(18.0 / (\text{stanceCoupling}\cdot\text{shooterMassScale}))$. Between shots ($i > 0$), pitch and yaw accumulate kick and decay exponentially by $e^{-r_{\text{rec}}\Delta t}$ and $e^{-1.15 r_{\text{rec}}\Delta t}$.
* **Shotgun Shells**: All pellets in a single pull share `sharedWeaponDisp`, `sharedShooterDisp`, and recoil offset, while each pellet samples independent 2D Gaussian choke offsets $\mathcal{N}(0, \sigma_{\text{pattern}}^2)$, minor muzzle-velocity jitter $\mathcal{N}(1, 0.022^2)$ clamped `[0.85, 1.12]`, and uniform disk bore exit offsets ($r \le 0.85\,r_{\text{bore}}$).

---

## 3. 2D/3D Map Geometry, Relative Aspect & Ray Propagation (`js/map/geometry.js`, `js/ui/target-svg.js`)

* **Shooter–Target Geometry (`computeShooterTargetGeometry`)**: Compass azimuth ($0^\circ = \text{North/+Y}$, $90^\circ = \text{East/+X}$), horizontal distance, and relative 8-way target facing aspect (`resolveRelativeAspect`) partitioned into `45°` sectors (`±22.5°` centered at `0°, ±45°, ±90°, ±135°, 180°`).
* **Cover Height Tiers (`COVER_HEIGHT_TIERS`)**: `low = 0.45 m` (Prone), `medium = 1.10 m` (Crouched), `high = 2.40 m` (Standing Wall).
* **3D Ray Intersections (`collectRayMapEvents`)**:
  1. Casts a 3D line from shooter weapon height $h_{\text{shooter}}$ at $(x_s, y_s)$ through $(x_{\text{cm}}, y_{\text{cm}})$ at $(x_t, y_t)$ and extends downrange to `max(120, 2.5 * range, range + 45)` m or ground impact ($z = 0$).
  2. Collects every obstacle segment crossed where $0 \le z_{\text{ray}} \le h_{\text{cover}}$ (horizontal obliquity $\cos^{-1}|\hat{w} \times \hat{r}|$) and every bystander combatant within lateral aperture $\pm 105\text{ cm}$ and vertical range $[-0.05, 2.2]\text{ m}$, sorted chronologically by distance.
  3. **Silhouette SVG Hit Query (`isPointInFill`)**: Loads cached standalone SVG (`assets/silhouettes/{species}/{pose}-{aspect}.svg`) and tests `(unscaledX, unscaledY)` via `SVGGeometryElement.isPointInFill()`. Internal organs (`<g data-layer="anatomy">`) carry `data-z-ranges` normalized `0.0–1.0` ray depth fractions resolved into centimeter intervals (`buildTissueStack()`).
  4. **Overpenetration Air Attenuation**: Between consecutive events along the ray, velocity decays via $v' = v \cdot e^{-k_{\text{air}}\Delta d}$ where $k_{\text{air}} = \ln(v_0 / v_{\text{impact}}) / d_{\text{target}}$. If a projectile exits cover or a combatant with $v_{\text{exit}} > 15\text{ m/s}$, propagation continues downrange with `preDestabilized` carried forward.

---

## 4. Terminal Ballistics & Medical Prognosis (`js/terminal.js`)

Barriers are solved sequentially: **Cover(s) → Body Armor / Helmet → Body Tissues**.

### 4.1 Cover & Editable Armor Catalog (`penetrateBarrier`, `syncArmorCatalog`)
* **User-Editable Armor & Helmets (`db.armors`)**: Synchronized live into `BODY_ARMOR_PRESETS` / `HELMET_PRESETS`, storing ballistic (`thicknessMm`, `rho`, `ryieldMpa`, `spitzerCut`, `apFactor`, `bfdScale`, `covers`), melee (`cutDefeatJ`, `pierceDefeatJ`, `pierceTipFactor`, `bluntDamping`), and thermal (`flashAtten`, `sustainedFactor`, `meltRisk`) properties alongside a fixed `none` unarmored baseline.
* **Effective Oblique Thickness**: $t_{\text{eff}} = t_{\text{nom}} / \max(0.45, \cos(\min(62^\circ, |\theta_{\text{total}}|)))$, combining vertical angle of fall and horizontal wall obliquity.
* **Modified Yield Strength $R_y$**:
  * For armor hit by Spitzer projectiles ($L/D \ge 2.2$) at $v > 480\text{ m/s}$: $R_y \leftarrow R_y \cdot \text{spitzerCut}$ (sharp rifle cores slicing soft Kevlar/UHMWPE fibers).
  * `AP` projectiles scale $R_y \leftarrow R_y \cdot \text{apFactor}$; `JHP` scales $R_y \leftarrow 1.15 R_y$.
* **Poncelet Stepwise Deceleration** (`ds = 0.25 mm` steps, stopping at $v \le 5.0\text{ m/s}$) through $t_{\text{eff}}$:
  $$F = \frac{1}{2}\rho_{\text{mat}}\,C_d\,A_{\text{front}}\,v^2 + A_{\text{front}}\,R_y, \qquad \Delta E = F\,\Delta s$$
  where $C_d = 0.85$ (`JHP`), `0.55` (`AP`), or `0.72` (other). Non-`AP` hits on hard cover or armor flag `destabilized = true`.
* **Behind-Armor Blunt Trauma (`buildBluntTraumaResult`)**: When body armor or helmet stops a shot ($v_{\text{exit}} = 0$), backface deformation scales by $\text{BFD}_{\text{mm}} = \text{clamp}\bigl(\sqrt{E_{\text{abs}}}\cdot \text{bfdScale},\; 1,\; 55\bigr)$ with blunt trauma tiers at `≥ 22 mm` (`15%` torso / `28%` head incap) and `≥ 38 mm` (`35%` torso / `55%` head incap).

### 4.2 Tissue Penetration & Cavity Model (`simulateTerminalBallistics`)
Integrates through the ordered tissue stack (`Skin`, `Skeletal Muscle`, `Lung`, `Heart`, `Liver`, `Brain`, `Viscera`, `Major Artery`, `Rib/Sternum`, `Cortical Bone`) at step $\Delta s = 1\text{ mm}$ ($v_{\text{stop}} \le 5\text{ m/s}$):
* **Effective Area $A_{\text{eff}}$ & Drag $C_d$**:
  * **JHP**: Expands radially over first $45\text{ mm}$ to $1 + (e_{\max} - 1)\cdot \text{clamp}((v_{\text{impact}} - 250)/140, 0, 1)$, raising $C_d$ by $+0.52\cdot\text{grow}$.
  * **Spitzer (FMJ / OTM / AP)**: Remains nose-on for neck length $L_{\text{neck}} = 3.8 L \cdot f_{\text{neck}}$, then yaws smoothly up to $\sin^2\psi$ transitioning toward broadside area $A_{\text{side}} \cdot f_{\text{frag}}$ (fragmenting up to `1.55x` if $v_{\text{impact}} > v_{\text{frag}}$) and yaw drag $C_{d,\text{yaw}}$. Hard bone hits or prior cover/armor destabilization jumpstart yaw ($\ge 0.35$–$0.45$).
  * **Pellet / Slug / Fragment**: Fixed $e_{\max}$ area factor with `Fragment` using blunt chunk drag $C_{d,\text{point}} = 0.72$, $e_{\max} = 1.0$.
* **Step Energy Loss & Cavitation**:
  $$F_{\text{total}} = \frac{1}{2}\rho_{\text{tissue}}\,C_d\,A_{\text{eff}}\,v^2 + A_{\text{eff}}\,R_{y,\text{tissue}}$$
  (Bone yield $R_y$ reduced to `0.45x` for `AP`).
  * **Permanent Crush Volume**: $\Delta V_{\text{crush}} = A_{\text{eff}}\,\Delta s$.
  * **Temporary Cavity Diameter (`cm`)**: $D_{\text{temp}} = \min(22.0,\; 0.17\sqrt{F_{\text{total}}})$ in soft tissues (`0` in bone).
  * **Lodged / Retained Check**: Exited if $v > 0$ and $\text{penetrationCm} \ge \text{totalDepthCm} - 0.15$; otherwise flags `Bullet Retained / Lodged`.

### 4.3 Incapacitation, Knockdown & 4-Tier Survival (`computeMedicalPrognosis`, `computeKnockdownMetrics`, `combineBurstTerminalResults`)
* **4-Tier Survival (`Untreated`, `First Aid / TCCC`, `Aid Station / Trauma`, `Hospital / Surgery`)**: Starts at `[0.99, 0.995, 0.998, 0.999]` and multiplies survival modifiers for energy/crush load plus each compromised structure, scaled cleanly by `settings.woundDeadliness` ($p^{m_{\text{dead}}}$) and `criticalTimeSec / m_{\text{dead}}$.
* **Single-Hit Incapacitation (`incapacitationPct`) & Remembered Aim State**: Combines independent terms $P(\text{able}) = \prod (1 - p_i)$, starting with `systemicShock` (exponential saturation on `E_dep^0.78`, `V_crush`, and `D_temp^1.18`), followed by organ/fracture hazard terms (`Brain 0.94–0.99`, `Cervical Spine 0.95`, `Thoracic Spine 0.82`, `Heart 0.70–0.88`, `Carotid 0.75`, `Femoral Artery 0.45`, `Weight-bearing Bone 0.86`, `Liver 0.46–0.80`, `Lung 0.38–0.72`, `Viscera 0.34–0.64`, `Limb Bone 0.58`, `Rib 0.32`), then scaled via `scaleEventProb(..., settings.woundEffectsScale)`. Combatant `aimState` tracks accumulated aim duration across clock ticks until firing, target change, or sprinting.
* **Ballistic / Kinetic Knockdown (`computeKnockdownMetrics`)**: Independent `1 - exp(...)` collapse model driven by deposited impulse $\Delta p_{\text{N}\cdot\text{s}}$, deposited energy, velocity shock ($> 380\text{ m/s}$), temporary cavity, kinetic armor plate slam, posture (`Reared 1.35×`, `Standing 1.0×`, `Crouched 0.68×`, `Prone 0`), and weight-bearing bone/CNS fractures (`78–95%`), scaled by `settings.knockdownScale`.
* **Multi-Hit & Blast Combination (`combineBurstTerminalResults`)**: Multiplies `(1 - incap)`, `(1 - knockdown)`, and survival probabilities across major hits, aggregates superficial `< 35 J` non-vital hits (`minorShock`), multiplies by `(1 - concussionIncapProb)` and blast survival multipliers, tightens critical window via $t_{\text{crit}} / (1 + 0.25(\text{bleedCount} - 1))$, and unions all trauma flags.

---

## 5. Directed Energy, Personal Energy Shields, Subdermal Armor & Black-Powder (`js/scifi.js`, `js/burns.js`)

* **Directed-Energy Propagation (`evaluateDirectedEnergyPropagation`, `simulateBurstBallistics`)**:
  * **Laser (`laser`)**: Travels at $c$ (`dropM = 0`, `windageDriftCm = 0`) with Beer–Lambert optical extinction $T = \text{clamp}(e^{-0.55(\tau_{\text{env}} + 0.72\tau_{\text{smoke}})}, 0.04, 1.0)$ from `evaluateSightlineVisibility()`, spot diffraction widening (`spotRadiusCm`), and incident thermal irradiance feeding `evaluateDirectedEnergyTerminal()` → `evaluateBurnTerminal()`. Solid opaque cover stops optical lasers, while `glass` transmits at `0.92×`.
  * **Magneto-Plasma (`plasma`)**: High-temperature plasmoid (`420 m/s` ballistics) decaying in atmospheric density (`airRatio * range`) and smoke, dealing localized spot burn trauma (`evaluateBurnTerminal`) plus `+28%` knockdown splash and `1.55×` energy-shield drain.
  * **EMP / Ion Pulse (`emp`)**: Microwave/ion emitter propagating through non-shielded cover (attenuated by `steel >= 8 mm` Faraday walls), inflicting `3.5×` drain + `12.0 s` overload collapse on Energy Shields and `empDisruptedSec` (`8–60 s`) on Cyberware implants and `emp`-weak targets.
* **Personal Energy Shields & Subdermal Cyberware (`interceptEnergyShield`, `simulateTerminalBallistics`)**:
  * Active `combatant.energyShield` intercepts incoming projectile/energy loads (`incomingKj`) **before** Body Armor or Tissue. Shields drain capacitor energy (`currentKj`), trigger recharge cooldown (`regenDelaySec`) on hit, deflect shots cleanly when capacity covers the load, and allow leaked/saturated energy fractions through on collapse.
  * `subdermal_weave` cyberware applies an internal `3.5 mm eq` ceramic/aramid stop layer (`Step 2.5`) after outer body armor before tissue trauma.
* **Black-Powder Ignition & Muzzle Smoke (`isBlackPowder`)**: High ambient humidity (`>= 74% RH`) or wet fog (`visibilityM <= 450 m`) triggers a damp-powder misfire check (`10–26%`, bypassed by Luck); successful shots emit a wind-drifted `22 s` sulfurous white muzzle smoke puff into `db.map.smokeClouds`.

---
[← Core & Stats](core-and-stats.md) · [Next: Explosives & Burns →](explosives-and-burns.md)
