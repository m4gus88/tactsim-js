# tactsim-js — Complete Formulas & Pseudocode Porting Reference

> **Purpose:** A self-contained, engine-agnostic mathematical and algorithmic reference extracted directly from `tactsim-js`'s simulation modules. Designed for porting realistic ballistics, hit probabilities, melee biomechanics, trauma/medical physiology, vehicle dynamics, survival, and skill checks into video games, game mods (C#, C++, Lua, GDScript, Python, Rust), or other tactical engines.

---

## Table of Contents
1. [Conventions, Units & Reusable Math Primitives](#1-conventions-units--reusable-math-primitives)
2. [Core Attributes, Movement, Fatigue, OODA & Encumbrance](#2-core-attributes-movement-fatigue-ooda--encumbrance)
3. [Internal Ballistics & Archery Launch](#3-internal-ballistics--archery-launch)
4. [External Ballistics, Dispersion, Recoil, Shotguns & Marksmanship](#4-external-ballistics-dispersion-recoil-shotguns--marksmanship)
5. [Dynamic Cover, Explosives & Thermal Burns](#5-dynamic-cover-explosives--thermal-burns)
6. [Terminal Ballistics, Penetration & Damage Prognosis](#6-terminal-ballistics-penetration--damage-prognosis)
7. [Melee Biomechanics, Dynamic 2D Exchange & Grappling](#7-melee-biomechanics-dynamic-2d-exchange--grappling)
8. [Medical Physiology, Thermoregulation, Survival, Conditions & Hazards](#8-medical-physiology-thermoregulation-survival-conditions--hazards)
9. [Visibility, Optics & Advected Smoke Plumes](#9-visibility-optics--advected-smoke-plumes)
10. [Vehicle Dynamics, Crashes & Heavy Anti-Armor Ballistics](#10-vehicle-dynamics-crashes--heavy-anti-armor-ballistics)
11. [Standalone Skill Solvers (All 34 Solvers + Appearance/Hygiene)](#11-standalone-skill-solvers-all-34-solvers--appearancehygiene)
12. [Multi-Genre Rules, Low-G/Vacuum, Sci-Fi Shields, Magic & Mounts](#12-multi-genre-rules-low-gvacuum-sci-fi-shields-magic--mounts)

---

## 1. Conventions, Units & Reusable Math Primitives

### 1.1 Units & Coordinate Frame
* **SI Internally:** All physics run in `m`, `s`, `kg`, `N`, `Pa`, `J`, `W`, `rad`. Convert domain inputs (`grains`, `mm`, `inches`, `hPa`, `°C`, `MOA`, `cm`, `mL`) at boundaries:
  * `GRAINS_TO_KG = 6.479891e-5`
  * `IN_TO_M = 0.0254`, `LBF_TO_N = 4.4482216`
  * `MOA_TO_RAD = pi / 10800` (`1 MOA ≈ 2.9089 cm @ 100 m`)
  * `GRAVITY = 9.80665 m/s²`, `EARTH_OMEGA = 7.2921159e-5 rad/s`
* **Compass Azimuth:** `0° = +Y (North)`, `90° = +X (East)`. Facing angle from vector `(dx, dy)`:
  `facingDeg = (atan2(dx, dy) * 180 / pi + 360) % 360`.
* **Normalized Skill Scale (`1–10`):** Many formulas map skill `sk` to `s = (clamp(sk, 1, 10) - 1) / 9` in `[0, 1]` (neutral human baseline = `5`).
* **Roll-Under `d100` Convention:** Integer `roll in [1..100]`. Success when `roll <= pct`. For continuous video-game engines, simply replace `roll <= pct` with `Uniform(0, 1) < pct / 100`.

### 1.2 Reusable Sampling & Probability Primitives
```text
function clamp(x, lo, hi):
    return min(hi, max(lo, x))

// Box-Muller Standard Normal N(0, 1)
function randNormal():
    u1 = max(1e-9, randUniform(0, 1))
    u2 = randUniform(0, 1)
    return sqrt(-2 * ln(u1)) * cos(2 * pi * u2)

// Gaussian Character Stat & Correlated Human Build (`js/character-gen.js`)
// STR/AGI/END ~ clamp(roundHalf(5.0 + attrShift + 1.35 * randNormal()), 1, 10)
// heightCm    ~ clamp(round(174 + 1.6*(STR - 5) + 8.5 * randNormal()), 148, 206)
// massKg      ~ clamp(round((heightCm/100)^2 * clamp(22.8 + 1.15*(STR - 5) - 0.45*(END - 5) + 2.2*randNormal(), 17.5, 36.5)), 44, 145)
// Non-combat skills (12 keys) degrade by live medical delta: effNc = clamp(roundHalf(stored + (effGeneral - baseGeneral)), 1, 10)

// Era-Aware Wage-Index Pricing (`js/economy.js`)
// effMw      = baseMw[eraBand] * marketMult[category] * (category == 'services_wages' ? 0.6 + 0.4*qualMult : qualMult)
// rawPrice   = effMw * effectiveMonthlyWage   (22 workdays / 176 hrs = 1.00x MW)

// Rayleigh Radial Dispersion from a 1..100 quantile (lower roll = tighter center hit)
function sampleRayleighOffset(sigma, roll1to100, clockAngleRad):
    p = clamp((roll1to100 - 0.5) / 100.0, 0.005, 0.995)
    r = sigma * sqrt(-2 * ln(1 - p))
    return (x = r * sin(clockAngleRad), y = r * cos(clockAngleRad))

// Hazard-Rate Window Probability (constant rate lambda over window t)
function windowProb(lambda, t):
    return 1 - exp(-max(0, lambda) * max(0, t))

// Logistic Curve (smooth S-curve mapping margin x around midpoint x0)
function logistic(x, x0, k):
    return 1 / (1 + exp(-k * (x - x0)))

// Independent Multi-Hazard Combination (failure-free survival or non-detection)
function combineIndependentProbs(probs[]):
    noneProb = 1.0
    for p in probs: noneProb *= (1 - clamp(p, 0, 0.995))
    return 1 - noneProb
```

---

## 2. Core Attributes, Movement, Fatigue, OODA & Encumbrance

### 2.1 Posture & Body-Scaling Constants
| Parameter | Standing | Crouched | Prone |
| :--- | :---: | :---: | :---: |
| Aim Sway Multiplier (`M_posture`) | `3.0` | `1.8` | `1.0` |
| Aim Hold Fatigue Onset / Rate | `4.0 s` / `+0.08/s` | `6.0 s` / `+0.08/s` | `10.0 s` / `+0.03/s` |
| Recoil Stance Coupling / Recovery | `1.0` / `1.0` | `1.45` / `1.15` | `2.1` / `1.35` |
| Muzzle / Grenade Release Height | `0.84*h` / `0.88*h` | `0.54*h` / `0.58*h` | `0.28 m` / `0.30 m` |
| Throw Speed Multiplier | `1.0` | `0.85` | `0.62` |

* **Body Tissue Scale:** `bodyScale = clamp(sqrt((heightCm / 175) * (massKg / 78)), 0.75, 1.45)`
* **Blood Volume:** `V_max = 70 * max(4, massKg)` mL (e.g., `5460 mL` at `78 kg`).

### 2.2 Encumbrance & Domain Action Speed (`js/inventory.js`, `js/physique.js`)
```text
massScale  = clamp((bodyKg / 78)^(isAnimal ? 0.55 : 0.25), 0.5, 3.2)
baseLoadKg = 1.6 * effStr^1.15 * massScale
r          = carriedKg / baseLoadKg

// Piecewise linear movement encumbrance multiplier:
if      r <= 0.5: moveEncMult = 1.0
else if r <= 1.2: moveEncMult = 1.00 - ((r - 0.5) / 0.7) * 0.06   // 1.00 -> 0.94
else if r <= 2.5: moveEncMult = 0.94 - ((r - 1.2) / 1.3) * 0.16   // 0.94 -> 0.78
else if r <= 4.0: moveEncMult = 0.78 - ((r - 2.5) / 1.5) * 0.20   // 0.78 -> 0.58
else:             moveEncMult = max(0.24, 0.58 - (r - 4.0) * 0.11)

actionEncMult   = 0.45 + 0.55 * moveEncMult
dodgeEncPenPct  = clamp((r - 0.5) * 8.0, 0, 28)

// Domain Action Speed (shooting, archery, melee, movement, medical, etc.)
agiFactor   = 0.80 + 0.04 * agi
skillFactor = (domain == marksmanship) ? (0.80 + 0.045 * sk)
            : (domain in {shooting, archery, throwing, melee}) ? (0.85 + 0.03 * sk)
            : 1.0
encFactor   = (domain in {movement, melee}) ? moveEncMult : actionEncMult
domainSpeed = clamp(agiFactor * skillFactor * encFactor * medSpeedMult, 0.18, 1.60)
```
* **Physical Lift & Jump Capabilities:**
  * `twoHandLiftKg = (0.45 + 0.22 * str^1.05) * (78 * (massKg / 78)^0.68) * limbPullFactor`
  * `firemanCarryKg = 0.68 * twoHandLiftKg`; `dragKg = 0.92 * twoHandLiftKg`
  * `broadJumpM = clamp(1.92 * (0.62 + 0.088*agi) * (0.80 + 0.04*str) * moveEncMult * (heightCm/175), 0.4, 7.5)`
  * `breathHoldSec = clamp((26 + end * 6.8) * (spO2/98) * (1 - 0.9*lossFrac) * (1 - 0.0045*aeroFatigue), 8, 160)`

### 2.3 Continuous Movement (`js/movement.js`)
* Base human speeds: `walk = 1.45 m/s`, `tactical = 2.85 m/s`, `sprint = 5.80 m/s` (downgraded to `tactical` if `anaerobicReserve < 10` or `aerobicFatigue >= 92`).
* `speedMs = clamp(basePace * postureMult * domainSpeed_move * limbMult * fatigueMoveMult * terrainMult, 0, 22)`.
* **Concurrency Gating:** Sprinting pauses aiming/medical/extinguish actions; performing medical care pauses waypoint travel. Movement sub-steps at `<= 0.20 s` across terrain patches and clips against `high` blocking walls.

### 2.4 Dual-Pool Fatigue, Oxygen Debt & Adrenaline (`js/fatigue.js`)
Tracks five `[0..100]` pools: `aerobicFatigue`, `anaerobicReserve`, `oxygenDebt`, `adrenaline`, `adrenalineCrash`.
```text
function stepFatigue(state, dt, activity, end, spO2, lossFrac, loadRatio, terrainMoveMult):
    endScale   = 0.72 + end * 0.056
    o2Supply   = clamp((spO2 / 98) * (1 - 0.85 * lossFrac), 0.25, 1.06)
    loadStress = 1 + max(0, loadRatio - 0.35) * 0.85
    terrStrain = activity.moving ? clamp(1 / max(0.35, terrainMoveMult), 0.88, 2.35) : 1.0

    // Base demand (sprint 1.62, tactical 0.54, walk 0.18, stand 0.04, crouch 0.02, prone 0.0)
    demand = baseDemand(activity) * loadStress * terrStrain + actionAdder(activity)
    aeroCeiling = 0.64 * endScale * o2Supply

    if demand > aeroCeiling:
        overload = (demand - aeroCeiling) * speciesSprintBias
        anaDrain = ((overload * 6.4) / endScale) * (1 + 0.0018 * state.adrenaline)
        burned   = min(state.anaerobicReserve, anaDrain * dt)
        state.anaerobicReserve -= burned
        emptyPen = (state.anaerobicReserve < 10) ? anaDrain * 0.45 * dt : 0
        state.oxygenDebt       += burned * 0.72 + emptyPen * 0.60
        state.aerobicFatigue   += ((demand*0.24 + overload*0.52) / (endScale*o2Supply)) * dt + emptyPen*0.35
    else:
        margin   = max(0.05, aeroCeiling - demand) * o2Supply * endScale
        cleared  = min(state.oxygenDebt, 3.2 * margin * dt)
        state.oxygenDebt       -= cleared
        state.anaerobicReserve += 4.6 * margin * (1 - 0.0055 * state.aerobicFatigue) * dt
        restMult = !activity.moving ? (Prone: 1.35, Crouched: 1.15, Standing: 1.0) : 0.25
        state.aerobicFatigue   -= max(-0.5, (0.34 * margin * restMult - cleared * 0.04) * dt)

    // Adrenaline decay & post-surge crash
    floorAdr = (activity.pace == sprint) ? 24 : 0
    if state.adrenaline > floorAdr:
        drop = min(state.adrenaline - floorAdr, (0.55 + 0.016 * state.adrenaline) * dt)
        if state.adrenaline >= 40 and demand < 0.45:
            state.adrenalineCrash = min(65, state.adrenalineCrash + drop * 0.42)
        state.adrenaline -= drop
    else if state.adrenaline < floorAdr:
        state.adrenaline = min(100, state.adrenaline + 6.5 * dt)
    if state.adrenalineCrash > 0 and state.adrenaline < 45:
        state.adrenalineCrash = max(0, state.adrenalineCrash - (activity.moving ? 0.15 : 0.45) * o2Supply * dt)
```
* **Sympathetic Masking & Effects:** `sympMask = clamp((adrenaline - 15) / 65, 0, 0.72)` masks up to `32%` of pain (`painMaskMult = 1 - 0.45 * sympMask`) and speeds reaction up to `-0.05 s` in the `20–65` sweet spot, but hyper-arousal (`> 72`) degrades fine motor control (`+0.12 s` reaction, extra sway & melee hit/def penalties). Heart rate adds `0.58*oxygenDebt + 0.22*(100 - anaerobicReserve) + 0.20*aerobicFatigue + 0.50*adrenaline`.

### 2.5 OODA / Hick–Hyman Reaction Gate (`js/decision.js`)
Models cognitive latency before executing a new multi-step plan:
```text
baseSec  = { replan: 0.40, continuation: 0.15, surprise: 1.15, none: 0.0 }[context]
// Sum complexity across queued actions (repeating same domain halves weight; skill >= 7 gets 0.8x)
// Plus dual-track multitasking penalty if both action & movement queues are non-empty:
if hasActions and hasMoves:
    complexity += (hasSprint ? 1.85 : 1.35) * clamp(1.22 - 0.045 * relevantSkill, 0.75, 1.18)

slopeSec = 1.05 * 0.84^(relevantSkill - 1)
hickSec  = slopeSec * log2(1 + max(0.25, complexity))
visMult  = 1 + ambientPenalty * (hasOptic ? 0.25 : 1.0) + fogPenalty
hypoxia  = (spO2 < 90) ? clamp((90 - spO2) * 0.025, 0, 0.35) : 0
oodaSec  = clamp((baseSec + hickSec) * visMult + medReactDelayAdd + hypoxia, 0.15, 6.0)
```

---

## 3. Internal Ballistics & Archery Launch

### 3.1 Internal Ballistics — Nobel–Abel + Vieille + Lagrange (`js/internal-ballistics.js`)
Solves chamber pressure $P(t)$, burn fraction $z(t)$, bullet position $x(t)$, and velocity $v(t)$ up the barrel.
* **Constants:** $\rho_p = 1600\text{ kg/m}^3$, gas covolume $\eta = 0.0010\text{ m}^3/\text{kg}$, $\gamma = 1.24$, thermal efficiency `0.85`.
* **Propellant Classes (`[impetus J/kg, k_burn @ 100 MPa, alpha, shotStart MPa, lambda, theta]`):**
  * `black_powder_coarse`: `[280k, 720, 0.34, 4.0, 0.32, 0.00]`
  * `shotgun_flake`: `[1020k, 2900, 0.65, 8.0, 0.30, 0.00]`
  * `fast_pistol`: `[1060k, 3400, 0.72, 16.0, 0.30, 0.05]`
  * `intermediate_rifle`: `[1030k, 840, 0.70, 26.0, 0.30, 0.15]`
  * `medium_rifle`: `[1075k, 680, 0.70, 30.0, 0.30, 0.25]`
  * `slow_magnum`: `[1090k, 510, 0.70, 34.0, 0.28, 0.45]`
```text
function simulateInternalBallistics(weapon, ammo, tempC):
    m_b   = (ammo.massGrains * ammo.pelletCount + ammo.wadMassGrains) * GRAINS_TO_KG
    m_p   = ammo.chargeGrains * GRAINS_TO_KG
    r     = (ammo.boreDiameterMm > 0 ? ammo.boreDiameterMm : ammo.diameterMm) * 0.0005
    A     = pi * r^2
    // Rotational inertia equivalent mass (0 for smoothbore / twist <= 0)
    m_rot = (twistIn > 0) ? (0.42 * m_b * r^2) * (2*pi / (twistIn * 0.0254))^2 : 0
    m_eff = m_b + m_rot
    kBurn = prop.burnRate100Mpa * clamp(1 + 0.0012 * (tempC - 15), 0.80, 1.25)
    fEff  = prop.impetus * 0.85

    function pressures(x, v, z):
        zc     = clamp(z, 0, 1)
        vol    = v0 - m_p * (1 - zc) / 1600.0 + A * x
        V_free = max(1e-9, vol - 0.0010 * m_p * zc)
        E_kin  = 0.5 * (m_eff + m_p / 3) * v^2
        E_prim = 4e6 * max(1e-7, vol - m_p / 1600.0) * max(0, 1 - 8 * zc)
        E_gas  = max(0, fEff * m_p * zc + E_prim - (gamma - 1) * E_kin)
        P_mean = E_gas / V_free
        P_base = P_mean / (1 + m_p / (3 * m_eff))      // Lagrange gradient
        P_brch = P_base * (1 + m_p / (2 * m_eff))
        return (P_mean, P_base, P_brch)

    // Integrate with 4-stage RK4, dt = 2e-6 s, until x >= travelM or t >= 0.025 s
    x = 0; v = 0; z = 0.015; unlocked = false
    while x < travelM and t < 0.025:
        (P_mean, P_base, P_brch) = pressures(x, v, z)
        if P_base >= pStartPa: unlocked = true
        // ODEs:
        // dz/dt = (z < 1) ? kBurn * (1 - z)^lambda * (1 + theta * z) * (P_mean / 1e8)^alpha : 0
        // dv/dt = unlocked ? A * (0.96 * P_base - 101325) / m_eff : 0
        // dx/dt = unlocked ? v : 0
        stepRK4(x, v, z, dt)
        z = min(1.0, z)
    // Linearly interpolate exact exit v at x = travelM
```

### 3.2 Archery & Crossbow Virtual-Mass Launch (`js/archery.js`)
* **Profiles (`[curveFullnessK, efficiency, virtualMassGrains]`):** `longbow [0.47, 0.74, 260]`, `recurve [0.58, 0.79, 220]`, `compound [0.74, 0.85, 165]`, `crossbow [0.62, 0.76, 420]`.
```text
maxComfortLbs = (28 + 14 * strength) * bowFatigueMult
// Hand bows suffer over-bowing pull reduction & sway; crossbows lock mechanically
if !isCrossbow and drawLbs > maxComfortLbs:
    effDrawRatio    = clamp(sqrt(maxComfortLbs / drawLbs), 0.52, 1.0)
    overbowSwayMoa += clamp((drawLbs / maxComfortLbs - 1) * 14.0, 0, 28.0)
else:
    effDrawRatio = 1.0

powerStrokeM = max(2.0, drawLenIn - braceIn) * 0.0254
effStrokeM   = isCrossbow ? powerStrokeM : powerStrokeM * effDrawRatio^0.75
drawForceN   = (drawLbs * effDrawRatio) * LBF_TO_N
tempFactor   = clamp(1 + 0.0012 * (15 - tempC), 0.94, 1.06)
E_stored     = drawForceN * effStrokeM * curveK * efficiency * tempFactor
v_launch     = sqrt(2 * E_stored / (m_arrow + m_virtual))
```

---

## 4. External Ballistics, Dispersion, Recoil, Shotguns & Marksmanship

### 4.1 Atmosphere & Drag Tables (`js/ballistics.js`)
```text
// Moist air density & speed of sound
T_K   = tempC + 273.15
P_sat = 610.78 * exp(17.27 * tempC / (tempC + 237.3))
P_v   = (humidityPct / 100) * P_sat
P_d   = max(0, pressureHpa * 100 - P_v)
rho   = P_d / (287.058 * T_K) + P_v / (461.495 * T_K)
c     = 331.3 * sqrt(T_K / 273.15) * (1 + 0.0016 * (P_v / (pressureHpa * 100)))
```
* **Aerodynamic Metric BC (`kg/m²`):**
  * `G1` / `G7`: `bcMetric = BC * 703.06958`
  * `SPHERE` (pellets/buckshot): `bcMetric = m_kg / (pi * r^2)`
  * `ARROW`: `bcMetric = (m_kg / (pi * r_shaft^2)) * clamp(BC, 0.35, 2.5)`
* **Key Drag Anchors `Cd(Mach)` (piecewise linear between points):**
  * **G1:** `(0, .263), (0.8, .250), (0.95, .338), (1.0, .431), (1.2, .586), (1.4, .604), (2.0, .536), (3.0, .427), (5.0, .338)`
  * **G7:** `(0, .120), (0.9, .120), (1.0, .214), (1.2, .371), (1.3, .374), (2.0, .308), (3.0, .234), (5.0, .175)`
  * **SPHERE:** `(0, .47), (0.7, .52), (0.95, .74), (1.0, .84), (1.4, 1.01), (2.0, .95), (4.0, .89)`
  * **ARROW:** `(0, 2.10), (0.5, 2.25), (0.8, 2.40), (1.0, 2.85), (1.5, 3.10)`

### 4.2 3D RK4 Trajectory, Zeroing & Spin Drift
Frame: `x` = downrange, `y` = up, `z` = right.
```text
function integrateTrajectory(v0, pitchRad, yawRad, rangeM, env, aero):
    kDrag = env.rho / (2 * aero.bcMetric)
    // Earth rotation vector in range frame (lat, azimuth)
    omega = (W*cos(lat)*cos(az), W*sin(lat), -W*cos(lat)*sin(az))
    // Wind projection
    relWind = windDirRad - azRad
    wDown   = -windSpeed * cos(relWind)
    wCross  = -windSpeed * sin(relWind)

    pos = (0, -sightHeightM + startY, startZ)
    vel = (v0*cos(pitch)*cos(yaw), v0*sin(pitch), v0*cos(pitch)*sin(yaw))

    // Integrate RK4 with dt = 0.001 s (or 0.005 s in real-time games) while x < rangeM:
    function accel(v):
        vRel = (v.x - wDown, v.y, v.z - wCross)
        spd  = length(vRel)
        fD   = kDrag * interpCd(aero.table, spd / env.c) * spd
        cor  = -2 * cross(omega, v)
        return (-fD*vRel.x + cor.x, -fD*vRel.y - GRAVITY + cor.y, -fD*vRel.z + cor.z)

    // Linearly interpolate exact impact (y, z, vx, vy, vz, t) at x = rangeM
```
* **Zeroing:** 28-step bisection on `boreAngleRad in [-0.05, 0.72]` under standard ICAO air (`rho=1.225`, `c=340.3`, zero wind) until `y(zeroRangeM) == 0`.
* **Miller Gyroscopic Stability & Spin Drift (rifled firearms only):**
  * $S_g = \max\left(1, \frac{30 m_{\text{gr}}}{t_{\text{cal}}^2 d_{\text{in}}^3 l_{\text{cal}}(1 + l_{\text{cal}}^2)} \left(\frac{v_{0,\text{fps}}}{2800}\right)^{1/3}\right)$
  * $\text{drift}_{\text{m}} = \pm 1.25 (S_g + 1.2) t^{1.83} \times 0.0254$ (`+` right-hand twist, `-` left-hand).

### 4.3 Shooter Dispersion & Hit Offset (`computeShooterDispersionParams`)
Six independent angular error sources (all in `MOA`, 1-sigma) combined in quadrature (`hypot`):
1. **Sway:** $\sigma_{\text{sway}} = (0.35 + 2.15 (1 - s)^{1.5}) \cdot M_{\text{posture}} \cdot M_{\text{fatigue}} \cdot M_{\text{med}} \cdot M_{\text{vis}} \cdot M_{\text{setup}}$
2. **Trigger / Handling:** $\sigma_{\text{handl}} = (0.15 + 3.0 (1 - s)^{1.8}) \cdot M_{\text{medHandl}} \cdot M_{\text{setup}}$
3. **Snap-Aim Acquisition:** $\sigma_{\text{acq}} = (6.0 + 24.0 (1 - s)^{1.4}) \cdot \exp\left(-t_{\text{aim}} / [(0.25 + 0.55(1 - s)) M_{\tau}]\right)$
   *(Moving caps effective `t_aim`: walk `<=0.90 s`, jog `<=0.55 s`, sprint `<=0.25 s`; unstabilized vehicle `<=0.35–0.65 s`.)*
4. **Visibility Degradation ($u = 1 - \text{contrast}$):**
   $\sigma_{\text{vis}} = 4 u^{1.6} + [u > 0.55]\, 28 \left(\frac{u - 0.55}{0.45}\right)^{1.7} + [u > 0.90]\, 68 \left(\frac{u - 0.90}{0.10}\right)^{1.6}$
5. **Shooter Movement:** On foot: piecewise base (`8*(v/1.45)` walking, `14 + 11*(v-1.8)` tactical, `34 + 20*(v-3.6)` sprint) $\times (1.15 - 0.03\,\text{agi})(1.25 - 0.055\,\text{skill})$. In vehicle: `(1.5 + 0.14*v + 16*latG + 18*isDrifting) * surfaceRough * (1 + 0.45*blownTires) * stabMult` (`2-axis = 0.14`, `mounted = 0.68`, `freehand = 1.0`).
6. **Moving Target Lead & Panning:** $\text{pan} = 0.14 \cdot \omega_{\text{cross,MOA/s}}$, $\text{leadErr}_{\text{m}} = (0.22 v_{\text{cross}} + 0.06 v_{\text{rad}} + 0.28 v_{\text{shooterCross}}) \cdot t_{\text{flight}}$, scaled by `(1.25 - 0.055*sk)(1.12 - 0.024*agi)`.

* **Final Shot Offset:**
  * Mechanical weapon error: rejection-sampled 2D Gaussian with $\sigma = \text{MOA}/4$ bounded at radius `MOA/2`.
  * Shooter error: Rayleigh sample with $\sigma_{\text{eff}} = \sqrt{\sigma_{\text{total}}^2 + \sigma_{\text{recoilExtra}}^2 + \sigma_{\text{overbow}}^2}$.
  * Total offset = `(weapon + shooter + recoil + shotgunPattern + dialedHoldover) * MOA_TO_RAD`.

### 4.4 Recoil Accumulation, Bursts & Shotgun Chokes
```text
impulseNs     = (m_ejecta + kGas * m_propellant) * v_muzzle
rawPitchKick  = climbMult * (impulseNs / sqrt(weaponMassKg)) * (18.0 / (stanceCoupling * clamp(massKg/78, 0.75, 1.25)))
recoveryRate  = (1.6 + 6.8 * s^1.1) * postureRecMult * medRecMult * setupRecMult

// For each follow-up shot i > 0 spaced by dt = 60 / cyclicRpm:
pitchKick     = rawPitchKick * (0.85 + 0.30 * randUniform(0, 1))
yawKick       = rawPitchKick * (0.14*(1.15 - 0.65*s) + 0.28*randNormal()*(1.15 - 0.55*s)) * yawWalkMult
pitchDecay    = exp(-recoveryRate * dt)
yawDecay      = exp(-1.15 * recoveryRate * dt)
recoilPitch   = (recoilPitch + pitchKick) * pitchDecay
recoilYaw     = (recoilYaw + yawKick) * yawDecay
recoilExtra   = min(18, rawPitchKick * (1 - pitchDecay) * 0.18 * (1.2 - 0.65*s))
```
* **Shotgun Pellets:** Share the shell's weapon/shooter/recoil POI, then each pellet adds independent 2D Gaussian choke spread ($\sigma_{\text{choke}} \in \{34, 26, 20, 14\}\text{ MOA} \times \text{patternMod}$) and stack velocity jitter $\text{clamp}(1 + 0.022 N(0,1), 0.85, 1.12)$.

### 4.5 Marksmanship Perceived Holdover (`js/marksmanship.js`)
Instead of giving players an exact ballistic computer, sample perceived range, wind, and atmospheric compensation from Marksmanship skill `p = (mk - 1) / 9`:
* `rangeSigmaFrac = (0.12 - 0.102 * p^0.90) * effortMult * visErrMult * opticRangeErrMult`
* `windSigmaMs = (0.35 + 2.15 * (1 - p)^1.35) * effortMult * visErrMult`
* `densityCompFrac = clamp((0.18 + 0.82 * p^0.85) * (hasty ? 0.72 : 1.0), 0.12, 1.0)`
* Feed perceived `(estRange, estWind, estAtmosphere)` into `solveExactBallisticHoldover()` (3 fixed-point iterations adjusting `elevMoa` and `windMoa`) so skilled snipers dial tighter dope and novices under-call wind/density/spin drift.

---

## 5. Dynamic Cover, Explosives & Thermal Burns

### 5.1 Dynamic Cover Wear & Breaching (`js/cover-damage.js`)
* **Damage Budget:** Doors: `clamp(1200 + sqrt(ry) * thickMm * 2.2 * lockHpMult, 1200, 65000) J`. Walls: `clamp(ry * thickMm^1.08 * 1.45 * tierFactor, 900, 450000) J`.
* **Degraded Thickness:** `effThicknessMm = max(1.5, baseThickMm * (0.28 + 0.72 * integrityPct / 100))`. Integrity `<= 35%` downgrades wall height tier (`high -> medium -> low`); `0%` collapses or opens a breach gap (`mergeGapIntoObstacle`).
* **Blast Cover Damage:** Wall failure threshold `baseFailKpa = clamp(ry * 0.85 * (thickMm / 80)^1.15, 35, 1600)` kPa; `dmgPct = clamp(100 * kpa / baseFailKpa, 0, 100)`.

### 5.2 Grenade Throw, Launcher Flight, Airblast & Fragmentation (`js/explosives.js`)
* **Throw Max Speed & Scatter:**
  * `vMax = 20.8 * (0.68 + 0.064*str) * postureThrowMult * (0.40 / max(0.12, massKg))^0.30`
  * Fixed `42°` lob with Rayleigh angular scatter $\sigma_\theta = (6.5 - 4.7 s^{0.85})(0.45 + 0.75 f_{\text{reach}})$ deg and speed scatter $\sigma_v = (0.14 - 0.10 s^{0.85})(0.45 + 0.65 f_{\text{reach}})$.
  * 3D Euler (`dt = 0.01 s`, `Cd = 0.48`): bounces off walls (`restitution`, `*0.82` horiz) and ground (`*0.48` horiz, rolls at `-8.5 m/s²`), or shatters on first contact (`incendiary`).
* **Kinney–Graham Chemical Airblast (Hopkinson–Cranz Scaled Distance):**
  ```text
  surfaceFactor = (detZ <= 0.35 m) ? 1.7 : 1.0
  W_eff         = (fillerMassG * 0.001) * tntEquiv * surfaceFactor
  Z             = max(0.15, dist3D) / cbrt(W_eff)
  P_kPa         = P_atm_kPa * (808 * (1 + (Z / 4.5)^2))
                / (sqrt(1 + (Z / 0.048)^2) * sqrt(1 + (Z / 0.32)^2) * sqrt(1 + (Z / 1.35)^2))
  // Cover diffraction multiplier along LOS: high = 0.30, medium = 0.52, low = 0.72
  P_peak        = P_kPa * blastShieldFactor
  ```
  * **Blast Injury Thresholds:** `>= 35 kPa` tympanic rupture; `>= 45 kPa` concussion; `>= 110 kPa` pulmonary blast injury; `>= 180 kPa` per-limb avulsion check (`threshOnset = 320 * typeMult * (massKg/78)^0.30 * armorMult`, `threshFull = 1350 * ...`).
* **Gurney Fragmentation & Mott Sampling:**
  * Initial frag velocity: $V_0 = 0.76 \cdot G \cdot (M_{\text{case}} / C_{\text{filler}} + 0.6)^{-0.5}$ ($G \approx 2500\text{ m/s}$).
  * Expected hits in target bounding box: $E[N] = N_{\text{frag}} \frac{W_{\text{box}} H_{\text{box}}}{4 \pi R^2}$.
  * Each sampled fragment draws Mott mass `baseGrains * (0.55 + 0.90*U)`, steel sphere area ($\rho = 7850$), chunk drag `Cd = 1.15`, and impact velocity $v_{\text{imp}} = V_0 (0.88 + 0.24 U) \exp(-k_{\text{drag}} R)$, then routes through the standard Poncelet terminal solver.

### 5.3 Thermal Burns — Stoll–Chianta, Parkland & Modified Baux (`js/burns.js`)
```text
// Armor flash attenuation vs sustained thermal soak (2..14 s)
soakFrac  = clamp((tSec - 2.0) / 12.0, 0, 1)
trans     = (1 - flashAtten) * (1 - soakFrac) + sustainedFactor * soakFrac
qEff      = qRaw * trans
effSec    = (meltRisk and qRaw * tSec >= 240) ? tSec * 1.35 : tSec

// Net thermal dose above 4.0 kW/m^2 continuous pain threshold
netDose   = max(0, (qEff - 4.0) * effSec)   // kJ/m^2
// Degree: <12 = 0°, 12..37 = 1°, 38..114 = 2°, 115..259 = 3°, >=260 = 4°

// Parkland capillary fluid leak (deepTbsa >= 10% where burnDegree >= 2)
burnFluidLossMlSec = clamp((4 * massKg * deepTbsa) / (2 * 8 * 3600) * (deg >= 3 ? 1.35 : 1.0), 0.04, 1.4)

// Modified Baux 4-tier logistic survival
baux        = 28 + deepTbsa + (hasAirwayRisk ? 17 : 0)
P_hosp      = clamp(1 / (1 + exp((baux - 108) / 13.5)), 0.02, 0.99)
P_aid       = clamp(1 / (1 + exp((baux -  92) / 13.0)), 0.01, 0.99)
P_firstAid  = clamp(1 / (1 + exp((baux -  72) / 12.0)), 0.01, 0.99)
P_untreated = clamp(1 / (1 + exp((baux -  54) / 11.0)), 0.01, 0.99)
```

---

## 6. Terminal Ballistics, Penetration & Damage Prognosis

### 6.1 Sequential Poncelet Barrier & Tissue Solver (`js/terminal.js`)
The same Poncelet deceleration law solves **Cover → Armor/Helmet → Tissue Layers**:
$$F_{\text{resist}}(v) = \tfrac{1}{2} \rho C_d A_{\text{eff}} v^2 + A_{\text{eff}} R_{\text{yield}}$$
* **Key Material Yield Strengths (`R_yield` MPa / $\rho$ kg/m³):**
  * *Tissues:* `skin (2.5 / 1100)`, `muscle (0.40 / 1060)`, `lung (0.22 / 420)`, `heart (0.38 / 1060)`, `liver (0.34 / 1060)`, `brain (0.18 / 1040)`, `artery (0.45 / 1060)`, `rib_bone (40 / 1400)`, `bone (100 / 1850)`.
  * *Cover:* `drywall (18 / 800)`, `softwood (55 / 520)`, `sandbag (140 / 1650)`, `brick (380 / 1950)`, `concrete (680 / 2350)`, `mild_steel (2400 / 7850)`, `rha_steel (7600 / 7850)`.
  * *Armor:* `kevlar_iiia (1350 / 1440, spitzerCut=0.18)`, `uhmwpe_iii (3250 / 970)`, `steel_iii (9200 / 7850)`, `ceramic_iv (3600 / 2550)`.
```text
function penetrateBarrier(proj, vIn, mat, nominalMm, obliqDeg, isArmor):
    effMm = nominalMm / max(0.45, cos(min(62 deg, |obliqDeg|)))
    rMpa  = mat.ryieldMpa
    if isArmor and proj.isSpitzer and vIn > 480: rMpa *= mat.spitzerCut
    if proj.type in {AP, Bodkin}:                rMpa *= mat.apFactor
    else if proj.type in {JHP, Broadhead}:       rMpa *= 1.15
    cd    = (JHP ? 0.85 : AP/Bodkin ? 0.55 : 0.72)

    v = vIn; ds = 0.00025
    for step in 1 .. round(effMm * 0.001 / ds):
        if v <= 5.0: v = 0; break
        F     = 0.5 * mat.rho * cd * proj.aFront * v^2 + proj.aFront * (rMpa * 1e6)
        E_new = max(0, 0.5 * proj.mKg * v^2 - F * ds)
        v     = sqrt(2 * E_new / proj.mKg)
    return (vOut = v, penetrated = v > 0, destabilized = (mat.hard or isArmor) and proj.type != AP)
```
* **Behind-Armor Blunt Trauma (BFD):** When armor stops a bullet (`vOut == 0`), $\text{BFD}_{\text{mm}} = \text{clamp}(\sqrt{E_{\text{abs}}} \cdot \text{bfdScale}, 1, 55)$. Thresholds: `>= 38 mm` severe blunt trauma (`35%` body / `55%` head incap), `22–37 mm` moderate (`15% / 28%`), `< 22 mm` minor bruising (`4%`).

```text
function simulateTissueStack(proj, vImpact, layers, preDestabilized):
    expFactor  = (JHP) ? 1 + (bt.maxExpand - 1) * clamp((vImpact - 250) / 140, 0, 1) : bt.maxExpand
    fragMult   = (vImpact > bt.fragThresholdMs) ? 1 + min(0.55, (vImpact - bt.fragThresholdMs) / 380) : 1.0
    s = 0; v = vImpact; boneBoost = preDestabilized ? 0.35 : 0; ds = 0.001

    for layer in layers:
        maxDedx = 0; crushVol = 0; eIn = 0.5 * proj.mKg * v^2
        for step in 1 .. round(layer.thicknessCm * 0.01 / ds):
            if v <= 5.0: v = 0; break
            s += ds
            if JHP:
                grow = min(1, s / 0.045)
                aEff = pi * (0.5 * proj.dM * (1 + (expFactor - 1) * grow))^2
                cd   = bt.cdPoint + 0.52 * grow
            else if proj.isSpitzer and (s > proj.neckM or boneBoost > 0):
                u    = max(boneBoost, (s - proj.neckM) / max(0.07, proj.lM * 3.2))
                sin2 = sin(min(0.82 * pi, u * 0.5 * pi))^2
                aEff = proj.aFront * (1 - sin2) + proj.aSide * sin2 * fragMult
                cd   = bt.cdPoint * (1 - sin2) + bt.cdYaw * sin2
            else:
                aEff = proj.aFront * bt.maxExpand^2
                cd   = bt.cdPoint + (boneBoost > 0 ? 0.08 : 0)

            if layer.isBone: boneBoost = max(boneBoost, 0.45)
            rPa    = layer.ryieldMpa * 1e6 * (layer.isBone and AP ? 0.45 : 1.0)
            fTotal = 0.5 * layer.rho * cd * aEff * v^2 + aEff * rPa
            dE     = min(0.5 * proj.mKg * v^2, fTotal * ds)
            v      = sqrt(2 * max(0, 0.5 * proj.mKg * v^2 - dE) / proj.mKg)
            maxDedx   = max(maxDedx, fTotal)
            crushVol += aEff * ds

        // Temporary cavitation envelope (0 in bone, capped at 22 cm)
        tempCavityPeakCm = layer.isBone ? 0 : min(22.0, 0.17 * sqrt(maxDedx))
        energyDepositedJ = eIn - 0.5 * proj.mKg * v^2
```

### 6.2 Organ Hazards, Amputation & Multi-Hit Aggregation
* **Systemic Shock:** `shock = clamp(((E * 0.025 + crushCm3 * 0.7 + maxTempCav * 1.1) * clamp(78/massKg, 0.7, 1.3)) / 100, 0.02, 0.75)`.
* **Organ Hazard Multiplication:** Each damaged organ independently multiplies `ableProb *= (1 - incap_k)` and each survival tier `surv[0..3] *= rate_k[0..3]`, taking `min(criticalSec)`:
  * **Brain (`E > 10 J`):** `incap = 0.94 + 0.05*sev`, `crit = 2 s` (if rupture/severe) else `180 s`, hospital survival `<= 28%`.
  * **Heart (`E > 15 J`):** `incap = 0.70–0.88`, `crit = 10–40 s` (rupture) / `150 s`, hospital survival `<= 48%`.
  * **Carotid / Extremity Artery (Severed):** Carotid `crit = 60 s`, untreated `5%`; Extremity `crit = 120–240 s`, untreated `12%` → First Aid `80%`.
  * **Liver / Lung / Viscera / Spine / Bone:** Progressively longer critical windows (`360 s` to `24 h`) and distinct structural effects (pneumothorax, paralysis, limb loss-of-use).
* **Ballistic Limb Amputation:** Requires bone fracture or `cavToWidth >= 1.38`. `eCrit = 1350 * (depthCm/10)^1.55 * distalMult * (massKg/78)^0.32`; `severity = 0.54*(E/eCrit) + 0.30*(cavToWidth/1.48) + 0.16*(crush/(0.24*crossVol)) + (boneFrac ? 0.08 : -0.10)`. Triggers risk at `>= 0.76` (guaranteed at `riskPct >= 90%`).
* **Multi-Hit Aggregation (`combineBurstTerminalResults`):**
  * Pools superficial non-vital hits (`E < 35 J`, e.g., birdshot) into a single cumulative load so 40 tiny pellets don't unrealistically multiply lethality to 100%.
  * Multiplies independent survival & able probabilities across major hits, blasts, and burns, and compresses critical bleed window by `1 / (1 + 0.25 * (activeBleedCount - 1))`.

---

## 7. Melee Biomechanics, Dynamic 2D Exchange & Grappling

### 7.1 Swing & Thrust Kinematics (`js/melee.js`)
Let `tel in [0..1]` (`snap=0.10`, `balanced=0.35`, `heavy=0.75`), `strScale = 0.62 + 0.082*str`, `techScale = 0.90 + 0.018*mSkill`, `agiMult = 0.94 + 0.012*agi`.
* **Rotational Swing:**
  * $I = 0.14 + m_w \left((0.32 + L \cdot b_{\text{pct}})^2 + L^2 / 12\right)$
  * $\omega = \sqrt{115 \cdot \text{strScale} \cdot (1.24_{\text{2h}}) \cdot \text{techScale} / I} \cdot (0.72 + 0.63\,\text{tel})$
  * $v_{\text{raw}} = \text{clamp}(\omega \cdot \min(1.85, 0.58 + 0.85 L) \cdot 0.68,\ 5.2,\ 26.5)\text{ m/s}$
  * $m_{\text{eff}} = m_w \cdot r_{\text{eff}} + m_{\text{extraBody}}(0.78 + 0.62\,\text{tel})$
* **Linear Thrust:**
  * $m_{\text{move}} = 1.9 + 0.5 m_w + m_{\text{extraBody}}(0.76 + 0.64\,\text{tel})$
  * $W_{\text{drive}} = 92 \cdot \text{strScale} \cdot (1.48_{\text{2h}}) \cdot \text{techScale} \cdot (0.68 + 0.64\,\text{tel})$
  * $v_{\text{raw}} = \text{clamp}(0.90 \sqrt{2 W_{\text{drive}} / m_{\text{move}}},\ 3.6,\ 13.5)\text{ m/s}$
* **Final Energy & Timing:**
  * $v = v_{\text{raw}} \cdot \text{agiMult} \cdot M_{\text{posture}} \cdot \sqrt{M_{\text{terr}} M_{\text{fat}}} \cdot M_{\text{tech}} + 0.35 \min(6, v_{\text{closing}})$
  * $E_k = \tfrac{1}{2} m_{\text{eff}} v^2$, $J = m_{\text{eff}} v$
  * $\text{inertiaDelay} = \text{clamp}(0.20\sqrt{I}, 0.05, 0.32)\text{ s}$
  * $\text{windupSec} = \text{clamp}((0.12 + \text{inertiaDelay} + 0.42\,\text{tel}) \cdot M_{\text{sk}} M_{\text{agi}} M_{\text{enc}} M_{\text{setup}} + 0.22_{\text{feint}},\ 0.14,\ 1.45)$
  * $\text{recoverySec} = \text{baseRecovery} \times \{ \text{hit}: 1.0,\ \text{parried}: 1.22,\ \text{dodged}: 1.48/1.28,\ \text{whiff}: 1.62/1.35 \}$.

### 7.2 Hit Chance & Reaction-Gated Defense (`computeMeleeProbabilities`)
```text
// Attacker Hit & Exact Precision % (including defender vulnerability bonuses)
// targetVulnHitMod: Unconscious +38% (telPen=0), Paralyzed +34% (telPen=0), Stunned +26% (telPen=0),
//                   Undefended +15% (telPen*0.4), Downed/Prone +10%, Arms Disabled +8%
hitPct   = clamp(42 + 5.4*atkSkill - telPen + reachMod + postureMod + feint(4) + setup + tech + ctx + targetVulnHitMod - crowdPen - visPen - movePen, 5, hitMaxCap)
exactPct = clamp(hitPct * clamp(0.48 + 0.035*atkSkill - telExactPen + mods, 0.22, 0.90), 3, hitPct)

// Defender Choice Reaction vs Attacker Wind-up
feintDelay = canFeint ? clamp(0.08 + 0.03 * (atkSkill - defSkill), 0.04, 0.28) : 0
reactDelay = clamp(0.40 - 0.018*defSkill + 0.012*(5 - defAgi) + physDelay + feintDelay + setupDelay + recovDelay + visDelay + ctxDelay, 0.16, 1.15)
reactFactor = 1 / (1 + exp(-8.5 * (windupSec - reactDelay + 0.05)))

// Active Defense % (choose Dodge, Shield Block, or Weapon Parry):
dodgePct  = clamp(18 + 4.2*defSk + 3.8*(defAgi-5) + (defStr-5) + 2.8*(defSk-atkSk) + 44*(reactFactor - 0.5) + mods - encPen - mobPen - recovPen - visPen, 4, 92)
shieldPct = clamp(26 + 4.4*defSk + 100*shieldBonus + 2.5*(defSk-atkSk) + 40*(reactFactor - 0.5) + mods - armPen - pronePen - recovPen - visPen, 6, 95)
parryPct  = clamp(14 + 4.8*defSk + 26*parryRating + 3.2*(defSk-atkSk) + 42*(reactFactor - 0.5) + mods - reachDiffPen - armPen - recovPen - visPen, 4, 90)
cleanDefPct = round(defPct * cleanMult)   // ~0.52-0.72 depending on mode & recovery state

// Two-Roll Resolution:
// 1) rollAtk > hitPct -> Miss
//    rollAtk > exactPct -> Marginal glancing hit (energy *= 0.85, impact drifts by (0.35..1.5)*dispersionCm)
// 2) rollDef <= cleanDefPct -> Clean Dodge/Parry (energy = 0) or Shield Intercept
//    rollDef <= defPct      -> Partial Deflection (energy *= 0.45 shield / 0.60 parry-dodge, impact deflected off-center)
//    rollDef > defPct       -> Passive Shield check -> else Clean Hit (energy *= 1.0)
```

### 7.3 Non-Ballistic Armor & Cut / Pierce / Blunt Trauma (`evaluateMeleeTerminal`)
* **Armor Gates:**
  * *Blunt:* `effDamp = clamp(bluntDamping / crushMult, 0.08, 0.92)`; passes `(1 - effDamp)` of energy & impulse.
  * *Cut:* Stopped if `E <= cutDefeatJ` (bleeds `0.75*(1 - bluntDamping)*E` as blunt BFD if `bfdMm >= 14`); else penetrates with `E -= 0.65 * cutDefeatJ`.
  * *Pierce:* `thresh = pierceDefeatJ * clamp(tipMm2 / 7.5, 0.35, 1.45) * pierceTipFactor / gapMult`; if penetrated, `E -= 0.55 * thresh`.
* **Tissue Damage:**
  * *Blunt:* `stress = E / sqrt(areaCm2)`; bone fracture evaluates `boneStress = stress + 0.42*J` against `1.05 * boneThresh` (`rib 20`, `long bone 28`, `skull 34`); closed-skull concussion drives KO (`gSev = clamp((2.2*J + 0.42*stress)*koMult / 115, 0.08, 1.0)`) without triggering penetrating brain hemorrhage unless the skull fractures; body/limb blunt hits add mechanical pain (`7 + 0.62*stress + 0.34*J`) and visceral shock incap.
  * *Cut / Pierce:* Sharpness scales `eAvail` by `24 / bevelDeg` (cut) or `22 / taperDeg` (pierce). Consumes linear energy per cm (`skin ~12–21`, `muscle ~4.8–9`, `rib 12–18`, `bone 38–52 J/cm`, with cut wedging `1 + 0.16*sCm`). Unfractured bone halts penetration immediately. Uses low-velocity penetrating organ thresholds (`3.5 J`, matching arrows) plus depth-scaled blade pain, bleed, and shock.

### 7.4 Dynamic 2D Map Modifiers, Clashes & Stop-Hits (`js/melee-exchange.js`)
* **Spatial Modifiers:**
  * *Arc vs Facing:* `> 125°` Rear (`-38%` def, `+0.26 s` react, blocks parry/shield); `> 55°` Flank (`95°` with Shield Wall: `-20%` def, `+0.11 s` react).
  * *Cornered (wall `< 0.75 m` behind):* Disables `give_ground`, `-10%` Dodge.
  * *Allied Crowding (`< 1.25 m` ally):* `-14%` hit on `swing`.
  * *Multi-Fighter Overload (`n` defenses in last `1.8 s`):* `-min(36, 16*n)%` def, `+min(0.24, 0.09*n) s` react.
  * *Counter-Opening (`2.5 s` TTL, earned on clean defense/miss):* `0.78x` wind-up, `+10%` hit, `-10%` enemy defense.
* **Stop-Hit / Double-Hit:** Both roll undefended. `defArrival = defWindup + 0.55 * reactDelay`. If `defLanded && defArrival <= atkWindup - 0.12` → **Stop-Hit Interrupt** (cancels attacker); else if both hit → **Simultaneous Double-Hit**.

### 7.5 Grappling & Encounter-Clock Submissions (`js/grappling.js`)
* **7-Step Position Ladder:** `standing_tieup (0)` → `standing_dom (+12)` → `standing_back (+20, choke/lock)` → `ground_guard (+4, lock)` → `ground_side (+18, choke/lock)` → `ground_mount (+26, choke/lock)` → `ground_back (+28, choke/lock)`.
* **Biomechanical Grapple Power:**
  `P = (4.4*str + 5.0*skill + 1.6*agi) * (0.72 + 0.28*sqrt(massKg/78)) * styleMult * injuryMult * (1 - painPen - aeroPen - anaLowPen) * assistMult`
  *(2v1/3v1 Assist: `+42%` for 1st helper, `+20%` each for 2nd/3rd.)*
* **Action Resolution:** `successPct = clamp(50 + 48 * (P_actor - P_opp) / max(20, 0.5*(P_actor + P_opp)) + posMod, 6, 94)`; decisive crit at `<= 0.35 * successPct`.
* **Clock Submissions:** Blood choke / guillotine sets `thresholdSec = (5.5..9.0 s) * subClockMult` (`0.78x` BJJ); joint lock sets `(3.8..4.5 s) * subClockMult` (or immediate break on decisive crit). When `hold.elapsedSec >= thresholdSec`, blood choke forces `unconscious` (`+35` concussion) and joint lock disables the targeted limb (`+52–58` pain).

---

## 8. Medical Physiology, Thermoregulation, Survival, Conditions & Hazards

### 8.1 Compartmentalized Bleed, ATLS Vitals, Partial Field Care & Physiology Tick (`js/medical.js`)
Every wound splits fluid loss into four treatable compartments: `bleedExtremity` (Tourniquet `0.05x`), `bleedPackable` (Hemostatic Packing `0.38x`), `bleedInternal` (unstoppable in field; requires surgery), and `burnFluidLoss` (Parkland plasma leak; countered by IV `14.0 mL/s`). Skill-gated field treatments (§11.2 #10b) store `treatmentQuality[key]` (`1.0` full placement vs. `0.55` partial placement), linearly interpolating treatment efficacy (`1 - q*(1 - fullFactor)` for bleed/pneumo reduction, `q * 14.0 mL/s` for IV, `q * 8` for O2). Any bleeding wound (`totalBleedMlSec >= 0.3`) automatically sets `survival.bloodstained = true` and lowers `survival.hygienePct` (cleared via `deconWash` to `>= 68%` or `washAndGroomCombatant()` to `100%`).
```text
// 1. Live Vitals Snapshot
V_max      = 70 * max(4, massKg)                     // mL
lossFrac   = clamp(bloodLossMl / V_max, 0, 1)
// ATLS Class I (<15%): HR 74->100, SBP 120->114; Class II (15-30%): HR 100->128, SBP 116->98;
// Class III (30-42%): HR 128->152, SBP 98->62; Class IV (>=42%): pre-terminal bradycardia HR 152->37, SBP 62->20
// Cardiac damage/load scales SBP by (1 - clamp(0.78 * effCardiac, 0, 0.88))
MAP        = DBP + (SBP - DBP) / 3
effPneumo  = pneumoSeverity * (chestSeal ? 0.35 : 1.0)
SpO2       = clamp(98 - 34*effPneumo + (oxygen ? 8 : 0) - 0.25*max(0, 70 - MAP)
                   - 1.4*max(0, 33.5 - coreTempC) - 26*nerveTox*(atropine ? 0.15 : 1) - condSpO2Drop, 38, 100)

coagMult   = (coreTempC < 35) ? 1 + clamp((35 - coreTempC) * 0.12, 0, 0.45) : 1.0
bleedRate  = (ext*extFac + pack*packFac + internal + burnLeak) * coagMult * clamp(0.45 + 0.55*clamp(MAP/75, 0, 1.15), 0.2, 1.25)

cerebralDO2 = clamp((MAP/93) * (SpO2/98) * (0.35 + 0.65*(1 - lossFrac)) * coldMult * poisonMult * 100, 0, 120)

// 2. Continuous Physiology Step (sub-stepped h <= 0.5 s)
function stepMedical(med, dt):
    stepFatigue(med.fatigue, dt)
    bloodLossMl = clamp(bloodLossMl + (bleedRate - (ivResus ? 14.0 : 0.0)) * dt, 0, V_max)
    if 0 < bleedRate < 1.5: bleedExt *= exp(-0.004*dt); bleedPack *= exp(-0.004*dt)   // clotting
    if pneumoSeverity > 0.15 and !chestSeal: pneumoSeverity = min(0.96, pneumoSeverity + 0.0025*dt)
    painLoad       = max(0, painLoad - 0.12 * dt)   // paused while activeBurns present
    concussionLoad = max(0, concussionLoad - 0.08 * dt)
    stepThermalBalance(med, dt)

    // Dynamic Collapse & Anoxia Death Gates
    if cerebralDO2 < 52 or MAP < 55 or SpO2 < 75 or coreTempC < 30.5 or coreTempC > 41.2 or dehydration >= 11.5:
        consciousness = UNCONSCIOUS; posture = PRONE
    if cerebralDO2 < 35 or MAP < 35 or SpO2 < 55: anoxiaSec += dt
    else:                                         anoxiaSec = max(0, anoxiaSec - 0.5 * dt)
    if lossFrac >= 0.52 or MAP <= 26 or anoxiaSec >= 180 or dehydration >= 14.2 or coreTempC < 26.0 or coreTempC >= 42.6:
        consciousness = DEAD
```
* **Roll-Under Wound Commit (`d100`) & Cumulative Shock Escalation:**
  * On meaningful hits (`incapPct >= 6` or `painAdd >= 6`), prior trauma escalates the roll: `cumulIncapAdd = clamp(0.36*prePainEff + 0.42*preConc + 70*preLossFrac + min(20, 4*priorWounds), 0, 48)`, `cumulUnconAdd = clamp(0.45*preConc + 55*preLossFrac + 0.25*max(0, prePainEff - 30), 0, 42)`.
  1. `lethalCns && roll <= max(25, 0.5*effectiveUnconPct)` → **Dead**
  2. `roll <= effectiveUnconPct` → **Unconscious**
  3. `roll <= effectiveIncapPct` → **Paralyzed / Downed / Stunned** (`4–24 s`)
  4. Else → **Conscious** (still takes pain, bleed, adrenaline surge, and capability penalties).
* **Live Capability Impairment (`computeEffectiveCapabilities`):**
  * Skill penalties sum from pain (`1.9 * painFrac * painMask`), concussion (`2.4 * concFrac`), high HR (`>115`), hypoxia (`SpO2 < 93`), hypotension (`MAP < 78`), thermal extremes (`<36.2 °C` or `>38.4 °C`), dehydration, sleep debt, frostbite, missing/broken limbs, and active conditions.
  * Strength scales by `(1 - 0.95*lossFrac) * pain * spO2 * limb * thermal * fatigue * conditions` (clamped `[0.20..1.04]`).
  * Sway multiplier `clamp(1 + 0.65*pain*mask + 0.60*conc + max(0,(HR-115)/80) + limb + thermal + fatigue + cond, 1.0, 3.5)`.

### 8.2 Single-Source Thermoregulation (`stepThermalBalanceSec`)
```text
thermalMass = max(15000, bodyMassKg * 3470)   // J/K
bsa         = clamp(0.024265 * massKg^0.5378 * 176^0.3964, 0.7, 3.0)   // m^2
effAirC     = envTempC + sunLoad*6.5 - (envTempC < 15 ? min(18, effWind*0.75*(15 - envTempC)*0.04) : 0)
effClo      = max(0.16, clo * (1 - 0.68*wetFrac) / (1 + 0.045*effWind))
rTotal      = effClo * 0.155 + rVasoconstriction + 1 / (8.5 + 11.5 * sqrt(max(0.1, effWind)))

basalW      = 86 * (massKg / 78) * (kcalReserve < 400 ? 0.82 : 1.0)
shiverW     = (31.8 <= core < 36.2) ? 245 * clamp((36.2 - core)/2.2, 0.25, 1) * starvedPen : 0
genW        = basalW + shiverW + activityWatts + shelterHeatW
sensibleW   = ((effAirC - core) * bsa) / max(0.08, rTotal)
evapCoolW   = 365 * sweatDrive * clamp(1 - 0.65*RH/100, 0.24, 1) * vaporPerm * dehydrationLimit
coreTempC   = clamp(core + ((genW + sensibleW - evapCoolW) * dt) / thermalMass, 22.0, 43.0)
```

### 8.3 Campaign Survival, Conditions & Environmental Hazards (`js/survival.js`, `js/conditions.js`, `js/hazards.js`)
* **Hourly Survival (`0.25 h` sub-steps):**
  * Calories: `bmrHr = (1950 * massKg / 78) / 24`, multiplied by `1 + 0.65*(bmrMult - 1)` + cold shivering (`+22 kcal/h`); deficit burns body mass at `7700 kcal/kg`.
  * Water: `base = 48*(massKg/78) mL/h` + sweat `(max(0, envT + 6*sun - 21)*12.5 + 0.58*actW)*sqrt(sweatMult)` + condition dehydration → adds to `dehydrationPct` (`0–15%`; unconscious `>=11.5%`, dead `>=14.2%`).
  * Sleep: awake `> 16 h` builds `sleepDebt += 0.65/h`; sleeping clears `awake -= 2.2*effSleep/h` and `debt -= 0.9*effSleep/h` (collapse at `>= 78 h` awake).
  * Frostbite: builds when wind-chilled air `< -2 °C` at `clamp((-T_wc - 2)*0.85*(1 + 1.4*wetFrac)*(1.1 - frostProtect), 0, 28) %/h`.
  * Personal Hygiene & Delayed Sepsis (`js/appearance.js`, `js/survival.js`): `hygienePct` (`0–100%`) decays hourly from activity sweat, ambient heat (`> 22 °C`), and armor heat-trapping (`~0.25–2.2 %/h`). Hygiene tier scales delayed `wound_sepsis` infection buildup via `hygieneSepsisMult`: Clean (`>= 75%`, `1.0×`), Dusty/Sweaty (`45–74%`, `1.10×`), Grimy/Muddy (`20–44%`, `1.25×`), Filthy/Bloodstained (`< 20%` or `bloodstained`, `1.45×`).
* **Conditions & Pharmacology (`js/conditions.js`):** Timed or chronic states scaled by severity (`mild 0.65`, `moderate 1.0`, `severe 1.50`), aggregating skill penalties, sway, reaction delay, pain masking (`opioid 0.30`, `stimulant 0.65`), HR/BP/`SpO2` shifts, fever (`+1.4..+1.9 °C`), and delayed crash transitions (`stimulant_amphet -> stimulant_crash`).
* **Environmental Hazards (`js/hazards.js`):**
  * *Chemical Burns:* Coagulation acids use $\sqrt{t}$ (`sulfuric`, `HCl`); liquefaction alkalis/HF/WP/mustard scale linearly in $t$. Degree `1°..4°` at `rawDose >= 0.42 / 1.35 / 3.2`.
  * *Electric Shock (IEC 60479-1):* `totalZ = max(260, 0.45*pathOhm + skinOhm*(1-0.78*wet)*hvBreakdown + ppeOhm)`, `I_mA = (effV / totalZ)*1000`, `acEquiv = isAc ? I : 0.30*I`, let-go lock `>= 12 mA`, respiratory arrest `>= 30 mA`, V-fib probability from `chargeEquiv = acEquiv * sqrt(t) >= 65`.
  * *Ionizing Radiation:* Exponential HVL cover attenuation $\prod 0.5^{t_{\text{mm}} / \text{HVL}_{\text{mm}}}$ (`steel 22`, `concrete 62`, `earth 95`, `wood 210 mm`). Cumulative ARS triggers at `0.7 / 2.0 / 6.0 / 10.0 Gy`.
  * *Toxic Gas Plumes:* Haber $Ct = C \cdot \frac{\Delta t}{60} \cdot \text{gasPen}$ against `ICt50` (`CS 4`, `Cl2 45`, `CO 400`, `Sarin 10`, `VX 5 mg·min/m³`).

---

## 9. Visibility, Optics & Advected Smoke Plumes

*Source: `js/visibility.js`*

* **Ambient Naked-Eye Caps:** `daylight 10000 m`, `twilight 160 m`, `starlight 24 m`, `pitch_dark 4 m`.
* **Optics Effective Atmospheric Range:**
  * *NVG (Gen 2+/3):* Caps night visibility at `95 / 260 m` (twilight `180 / 420 m`), still blocked by visible smoke (`~1.02–1.05x`).
  * *Thermal (LWIR):* Cuts through fog (`1.85–2.15x`) and standard smoke (`0.04–0.05x`), but blocked by IR-obscurant smoke (`0.82–0.85x`) and degrades when air temperature nears skin temp (`|35 - tempC| < 12`).
  * *Fusion (ENVG-B):* Takes `max(nvgRange, thermalRange)`.
* **Wind-Drifted Smoke Lobes:** `vDrift = 0.55 * windSpeedMs`, `plumeSpan = min(28, max(minSpan, vDrift * min(age, 12)))` (truncated by high walls), `windDilution = 1 / (1 + 0.12 * windSpeedMs)`. Spawns `3` or `6` overlapping circular Gaussian lobes whose radius expands with $\sqrt{d_{\text{downwind}}}$ and peak extinction $\kappa$ decays linearly `(1 - 0.38*t)` downwind.
* **Beer–Lambert Optical Depth Along Sightline:**
  $$\tau_{\text{total}} = \frac{3.0 R}{V_{\text{eff}}} + \int_0^R \kappa_{\text{smoke}}(s)\,ds + 0.85 \max(\kappa_{\text{atk}}, \kappa_{\text{tgt}})\min(1.5, R) + \tau_{\text{terrain}}$$
  $$\text{contrast} = e^{-\tau_{\text{total}}}$$
  Feeds directly into firearm `visSigmaMoa` (§4.3) and melee hit/defense/reaction penalties (§7.2).

---

## 10. Vehicle Dynamics, Crashes & Heavy Anti-Armor Ballistics

### 10.1 Engine Thermodynamics, Dyno, Drivetrain & Planar Slip-Circle Grip (`js/vehicle-powertrain.js`, `js/vehicles.js`)
Sub-stepped at `h <= 0.05 s`:
```text
// 0. Physical Engine Builder (optional per-vehicle `usePhysicalBuilder`)
// Vd_m3 = (pi/4) * bore_m^2 * stroke_m * cylinders
// redline <= (maxPistonSpeed_ms * 30) / stroke_m   (22.8 m/s cast, 27.8 m/s forged)
// boostPsi spools toward targetBoost * spool(RPM) * load with lag tau = 1.15 * turbo_AR
// T_gross = (BMEP_bar * 1e5 * Vd_m3) / (4*pi) * knockRetard * afrFactor
// T_net   = clamp(T_gross - T_fmep + T_n2o, -engBrake, clutchCap * clutchTempMult)

// 1. Engine Torque & Drive Force (4WD Low-Range = 2.42x)
F_drive = (T_net * gearRatio * finalDrive * lowRangeMult * transEff * transHealth * converterMult) / wheelRadius

// 2. Dynamic Axle Load Transfer, Tire Compound & Brake Thermal Fade
W         = m * g * cos(slope)
dLoad     = clamp(m * a_x_prev * (h_cg / wheelbase), -0.35*W, 0.35*W)
muSurfEff = mu_surface * tireCompound[surface] * coldRubberPenalty(tempC < 5)
brakeFade = brakeTempC > thermalCap ? clamp(1 - (brakeTempC - thermalCap)/360, 0.42, 1.0) : 1.0
Fx_F      = clamp(Fx_cmdF, -muMax*Fz_F, muMax*Fz_F)
Fx_R      = clamp(Fx_cmdR, -muMax*Fz_R, muMax*Fz_R)

// 3. Lateral Slip Angles, Differential, Suspension & Friction Circle
Fy_capF = sqrt(max(0, (muMax * Fz_F * (1 - 0.5*slowDrag))^2 - (0.85 * Fx_F)^2))
Fy_capR = sqrt(max(0, (muMax * Fz_R * (handbrake ? 0.32 : 1.0) * diffTraction)^2 - (0.90 * Fx_R)^2))
Fy_rawF = -11.8 * Fz_F * cornerStiffMult * atan(alpha_F)
Fy_rawR = -11.4 * Fz_R * (hasEsc ? 1.15 : 1.0) * cornerStiffMult * atan(alpha_R)

// 4. Local-Frame Rigid Body Integration, Deferred Manual Checks & SSF Rollover
SSF = (trackWidth / (2 * cgHeight)) * suspSsfMult
// Routine lane-following requires zero rolls; high-risk turns, obstacle evasion, ram/PIT,
// drifting, skids, or crash trauma (>= 6 G) surface via `inspectVehicleDriveCheck()` so
// the GM/player enters a manual d100 (or clicks Random) instead of silent auto-rolling.
```

### 10.2 Crash Impulse, Peak G & Occupant Trauma (`resolveVehicleImpactPhysics`)
* Reduced mass $\mu = \frac{m_A m_B}{m_A + m_B}$, series crumple stiffness $k_{\text{eff}} = \frac{k_A k_B}{k_A + k_B}$.
* $\Delta v_A = (1 + e) v_{\text{closing}} \frac{m_B}{m_A + m_B}$, pulse duration $t_p = \text{clamp}\left(\frac{\pi}{2}\sqrt{\mu / k_{\text{eff}}},\ 0.045,\ 0.22\right)\text{ s}$.
* **Peak G-Load:** $G_{\text{peak},A} = \frac{1.5\,\Delta v_A}{g\,t_p}$.
* **Occupant Effective G:** `G_occ = G_peak * { none: 1.45, belt: 0.72, airbag_belt: 0.52, harness_4pt: 0.36 }`. Ejection risk if unrestrained and `v_closing >= 7.5 m/s`.

### 10.3 Heavy Ordnance, Oblique RHAe, ERA & Spall (`js/vehicle-weapons.js`, `js/vehicle-terminal.js`)
* **Armor RHAe Multipliers (`KE / CE`):** `auto_steel (0.72/0.65)`, `ballistic_glass (0.36/0.34)`, `aluminum_5083 (0.48/0.45)`, `rha_steel (1.0/1.0)`, `hh_steel (1.18/1.05)`, `composite_chobham (1.25/1.85)`.
* **Velocity Penetration Decay:** KE/APFSDS: $P(r) = P_0 (v(r)/v_0)^{1.45\text{–}1.55}$ with $v(r) = v_0 e^{-\alpha r}$. HEAT/HE penetration is range-independent. Small arms convert via $P_{\text{RHAe}} = \text{clamp}(3.8\times 10^{-6}\cdot \text{SD}\cdot v^{1.35}\cdot k_{\text{AP}}, 0.5, 32)\text{ mm}$.
* **3D Obliquity & ERA:**
  * $\theta = \arccos(\max(0.08, \cos\theta_{\text{slope}}\cos\theta_{\text{az}}))$; $\text{LOS}_{\text{mm}} = t_{\text{mm}} / \cos\theta$; $\text{RHAe} = \text{LOS}_{\text{mm}} \cdot M_{\text{KE/CE}}$.
  * Intact ERA adds `+420 mm` vs non-tandem HEAT (`+65 mm` tandem) or `+145 mm` vs APFSDS (`+45 mm` tandem), then is consumed.
  * Ricochet if $\theta \ge \theta_{\text{ric}}$ and $\text{caliber} / t_{\text{mm}} < 1.35$ (not HE).
* **Penetration Ratio (`R = penMm / totalRhaeMm`):**
  * `R < 0.78` → **Stopped**
  * `0.78 <= R < 1.0` & brittle plate (`>= 6 mm`) → **Partial Spall** (`3 + 5*spallFactor` frags)
  * `R >= 1.0` → **Perforated**: `excess = (R - 1) / max(0.4, R)`, `v_res = v_imp * sqrt(excess)`, generates behind-armor spall cone (`24°` HEAT / `36°` KE), interior overpressure, fire risk, and ammo cook-off roll; direct-ray crew receive residual penetrator + spall fragments through the standard §6 terminal solver.

---

## 11. Standalone Skill Solvers (All 34 Solvers + Appearance/Hygiene)

### 11.1 Universal Architecture Pattern
All 34 solvers share a zero-DOM functional pipeline that maps cleanly to any game or mod:
```text
// 3 reusable probability templates used across all 34 solvers:
// Template A (Time-Window x Skill Cap — lockpicking, hotwiring, detection):
P_success = 100 * (1 - exp(-t_window / T_expected)) * (1 / (1 + exp(k * (diff - effSkill - offset))))

// Template B (Logistic Signal Margin / Generic Skill — generic skill, acoustics, RF comms/EW, SIGINT):
P_success = clamp(100 / (1 + exp(-k * (margin - midpoint))), 1, 99)

// Template C (Linear Skill Margin + Multi-Band Partition — survival, fieldcraft, clinical, hacking, social):
P_success = clamp(basePct + k * (effSkill - diffScore) + envMods, lo, hi)
// Partition d100 into: [1..crit] Decisive | [..P_success] Pass | [..band3] Partial/Snag | [..100] Fault/Hazard
```

### 11.2 Tactical, Cyber & Technical Solvers (0–8)
0. **Generic Skill Check & Opposed Contest (`js/generic-skill.js`):**
   * Scales `effectiveSkill = clamp(scaleSkillValue(baseSkill - medPenalty), 1, 10)` from live combatant medical/fatigue impairment.
   * *Static:* `z = 0.48 * (effectiveSkill - difficultyLevel) + 0.62` (`65%` at parity); *Opposed:* `z = 0.52 * (effectiveSkill - opponentSkill)` (`50%` at parity).
   * `chancePct = clamp(100 / (1 + exp(-z)) + pacingMod + toolMod + customMod, 2, 98)` (`2%` if incapacitated); `critSuccessMax = max(2, round(0.15 * chancePct))`, `critFailMin = (chancePct >= 75 ? 97 : 96)`.
1. **Stealth, Spotting, Acoustics & Olfactory Scent (`js/detection.js`):**
   * *Visual:* Beer–Lambert contrast $C_{\text{vis}} = C_{\text{camo}} e^{-(\tau_{\text{atm}}+\tau_{\text{light}})} T_{\text{vis}}$ (or LWIR thermal contrast), Johnson angular size $\theta_{\text{mrad}} = (\sqrt{A}/R)1000\cdot\text{zoom}^{0.78}$, hazard rate $\lambda_{\text{vis}} = 1.45\,\frac{\theta}{\theta+2.6}\,C^{1.15}\,\text{motion}^{0.72}\,\text{arc}\cdot\text{alert}\cdot\text{skillFac}$, $P_{\text{spot}} = 1 - e^{-\lambda t}$.
   * *Audio:* $L_{\text{rx}} = L_{1\text{m}} - 20\log_{10} R - \alpha_{\text{air}} R - L_{\text{fol}} - L_{\text{wall}} - w_{\text{wind}}(R/100)$ + independent ballistic Mach crack ($L_{\text{mach0}} - 13.5\log_{10} d_{\text{miss}}$). Logistic on `SNR` (`k = 0.34, x0 = 3 dB`), multi-step binomial $1 - (1 - p)^n$.
   * *Olfactory / Scent (`computeOlfactoryAtRange`):* Effective reach $R_{\text{scent}} = R_{\text{species}} \cdot m_{\text{odor}} \cdot m_{\text{wind}} \cdot m_{\text{wall}} \cdot (0.8 + 0.04\,\text{perc})$, where $R_{\text{species}}$ is `95 m` (`canine`), `75 m` (`deer`), or `5.5 / 1.5 m` (`human`), $m_{\text{odor}} \in [0.45..1.75]$ (`SCENT_PROFILE_PRESETS`), $m_{\text{wind}} \in \{1.0\text{ downwind}, 0.45\text{ crosswind}, 0.08\text{ upwind}\}$, and $m_{\text{wall}} = 0.12$ for `solid_wall`. Logistic decay $P_{\text{scent}} = \text{clamp}(\frac{100}{1 + \exp(3.4(R/R_{\text{scent}} - 0.72))} \cdot \text{clamp}(0.75 + 0.04 t_{\text{obs}}, 0.75, 1.15), 0, 96)$; combined $1 - (1 - P_{\text{spot}})(1 - P_{\text{hear}})(1 - P_{\text{scent}})$.
1b. **Pickpocketing, Sleight of Hand & Concealment / Frisk (`js/sleight.js`):**
   * *Fitts's Law Reach & Gaze Margin:* $T_{\text{fitts}} = (0.28 + 0.24\log_2(2D / W_{\text{eff}}) + 0.22\,c_{\text{closure}})\cdot m_{\text{speed}}$ (`1.35×` if cold/injured hands) vs. `attn.windowSec` (`0.25–2.2 s`).
   * *Decoupled Sleight & Notice:* `actionPct = clamp(52 + 5.8*(sk - perc) + 2.8*(agi - 5) + modeShift + attnMod + timingMod + bumpMod + accompMod + lightMod + blendMod - impairPen - closurePen - bulkPen, 4, 96)`; independent `noticePct` folds garment `tactileMaskPct`, `bumpMod` (Weber's Law), `blend.noticeAdd`, and window overrun to partition `d100` into Clean Lift, Clean Abort, Lifted-Felt-Tug, or Caught Red-Handed.
   * *Concealment vs. Screening:* Printing ratio $r_{\text{print}} = V_{\text{item}}(0.45 + 0.55\,\text{rigidity}) / V_{\text{drape}}$. `metal_wand_arch` detects conductive mass `>= 18 g` (`70–99%`) regardless of coat bulk while passing non-metallic ceramic/polymer; `xray_millimeter` scales by `xrayContrast` minus `decoyShielding` (`-18%`); `strip_cavity` eliminates drape outside `deep_conceal_rig`.
1c. **Tailing, Urban Surveillance & Counter-Surveillance (`js/surveillance.js`):**
   * *Stand-Off Geometry:* Tight stand-off (`< optMinM`) boosts contact up to `+14%` while adding up to `+34%` burn; wide stand-off (`> optMaxM`) trims burn `-18%` while risking `-38%` lost contact on turns.
   * *Bayesian Familiarity Heat:* Accumulates per leg by `leg.heatAdd * crowd.heatGainMult * formation.heatGainMult` (`solo 1.15×`, `2-man A/B 0.58×`, `4-man Box 0.30×`; `-18%` via one-time coat/hat swap), adding `0.45*heat + 0.55*max(0, heat - 65)` to `burnPct`. Dual `d100` leg rolls resolve `tail_target` (Contact vs. Burn/Slip/Lost) or `run_sdr` (Spot Tail vs. Shake Tail).
2. **Lockpicking & Covert Bypass (`js/lockpicking.js`):**
   * Hard mechanism-vs-method gates (`warded`, `lever`, `pin`, `wafer`, `dimple`, `disc`, `tubular`, `safe_dial`). Expected time scales by $(N_{\text{pins}}/5)^{1.15} e^{0.24(\text{diff}-\text{skill})}$, shortened by cumulative `progressPct` (`-72%`) and `falseSetActive` (`-14%`). Uses Template A (`k = 0.62`, anti-rake ceiling on security pins). 4-band `d100`: Open / False-Set Progress / Acoustic Slip (`+12 dB`, `-15%` prog) / Broken-Tip Jam.
3. **Vehicle Hotwiring & Electronic Bypass (`js/hotwiring.js`):**
   * Multi-gate immobilizer matrix (`none`, `VATS`, `RF transponder`, `smart CAN`, `hardened UWB/SGW`) + steering lock + RF relay range wall-attenuation (`open 28 m`, `wood 18 m`, `masonry 10 m`). Uses Template A (`k = 0.60`, `0.23` time exp). Two-stage outcome: electrical bypass with mechanical pin yields `Engine Running — Steering Locked`; 4-band `d100` tracks Progress, ECU Lockout / Blown Fuse (`+25 s`), and `112–118 dB` Tripped Alarm (`+12 s`).
4. **Radio Comms, Drone Links & EW Jamming / SIGINT (`js/comms.js`):**
   * $P_{\text{rx}} = 10\log_{10}(1000 P_{\text{W}}) + G_{\text{tx}} + G_{\text{rx}} - L_{\text{body}} + 1.4(\text{sk}-5) - (\text{FSPL} + L_{2\text{ray}} + L_{\text{terr}} + L_{\text{weather}} + L_{\text{horizon}})$ with 4/3-Earth horizon $d_h = 4.12(\sqrt{h_1} + \sqrt{h_2})\text{ km}$ (HF skywave bypasses horizon).
   * *Jamming:* $J/S = P_{J,\text{rx}} - P_{\text{rx}}$ vs modulation resistance (`+17 dB` FHSS barrage / `+10 dB` spot); binary-searches burn-through distance. *Drone:* Video runs `10–15 dB` tighter; GNSS (`1575 MHz`) fails easily under GPS jamming → `RTH` vs `Drift/Crash`. *SIGINT/DF:* Template B on enemy SNR + $6.5\log_{10}(t_{\text{tx}})$, CEP $= 1000 d_{\text{sig}}\tan\theta_{\text{eff}}$.
4b. **Hacking, Cyber Intrusion & Electronic Access (`js/hacking.js`):**
   * *Hard Gates:* `air_gapped` restricts access to `physical_console`; `wireless_local` blocks `remote_wan`; `fido2_hw_key` blocks `phish_social`; `lateral_pivot` requires foothold (`progressPct >= 50%`).
   * *Entropy & KDF Hash Cracking:* Effective entropy $H_{\text{eff}} = \max(8, H_{\text{policy}} - 6\cdot\mathbb{1}_{\text{intel}})$, median guesses $2^{H_{\text{eff}}-1}$, throughput $R_{\text{eff}} = R_{\text{rig}} \cdot m_{\text{KDF}}$ (`MD5/NTLM 1.0`, `PBKDF2 1e-4`, `bcrypt/Argon2 1e-6`, `Secure Enclave 1e-9`), median crack time $t_{\text{crack}} = 2^{H_{\text{eff}}-1} / R_{\text{eff}}$ scored against time budget (`+16%` instant to `-34%` infeasible).
   * *Kill-Chain & SOC Trace:* `stepPct` advances `progressPct` (`0 → 50%` Foothold → `100%` Root/Admin) while noisy/failed attempts escalate `alertPct` (`* alertGainMult`) toward `lockoutActive` (`100%`); `cover_tracks` scrubs `-24..38%` alert.
4c. **Electronic Security Bypass — Alarms, Sensors & CCTV (`js/security-bypass.js`):**
   * *Physical Telemetry:* Thermal contrast $\Delta T = |T_{\text{eff}} - T_{\text{amb}}|$ (`0.18×` with thermal/glass baffle), angular crossing speed $\omega = (v/R)(180/\pi)\;^\circ/\text{s}$, PTZ sweep margin $t_{\text{sweep}} - W/v$, and pressure-mat load ratio $m_{\text{body+kit}} / m_{\text{thresh}}$.
   * *Hard Gates:* Blocks `video_loop_inject` on non-cameras or `encrypted_bus` without specialist kit; blocks `wiring_eol_bridge` on EOL loops with bare tools or encrypted buses; blocks mains `jam_power_cut` when `battery_ups` is present; penalizes RF jamming on `wireless_supervised` heartbeat sensors.
   * *Odds & Alarm Partition:* `chancePct = clamp(54 + 7.8*(effSkill - sensor.baseDiff) + methodMod + toolMod + physicsMod + (mappedRecon ? 14 : 0) - 15_underFire, 5, 97)`; failed attempts trip alarm when `roll > chancePct + (100 - chancePct)*(100 - failAlarmRiskPct)/100` (or `>= 95`, `>= 96` on safe recon).
5. **Climbing, Rappelling, Rope Rigging & Fall Trauma (`js/climbing.js`):**
   * Load ratio vs physique lift cap; UIAA belay shock $F_{\text{shock}} = F_{\text{static}}(1 + \sqrt{1 + 2\,FF\,E_{\text{rope}}/F_{\text{static}}})$ vs rope/anchor kN rating; fast-rope friction heat; haul MA `1:1 / 3:1 / 5:1`.
   * *Fall Impact:* Air-dragged speed $v = 54\tanh(\sqrt{2gh}/54)$, breakfall (PLF) adds stopping distance, water stiffens at $v > 12\text{ m/s}$, $G = v^2/(2 g d_{\text{stop}})$ → generates `medical.js` trauma spec. Template C (`58 + 9.5*(eff - diff)`).
6. **Swimming, River Crossing & Cold-Water Survival (`js/swimming.js`):**
   * Archimedes net buoyancy $B_{\text{net}} = 1.7(m/78) + B_{\text{float}} - m_{\text{kit}} f_{\text{sink}}$; ferry crossing drift; river ford stability ratio $F_{\text{hold}} / (\frac{1}{2}\rho A_{\text{sub}} C_d v_{\text{curr}}^2)$; cold-shock breath-hold cut (`-74%` max below `15 °C`); 5 s Euler water-immersion cooling $Q_{\text{loss}} = 4.8\,\text{BSA}(T_{\text{core}} - T_w)/R_{\text{eff}}$ projecting `35 / 32 / 28 °C` horizons. Template C + pulmonary aspiration on crit fail.
6b. **SCUBA, Free-Diving & Underwater Operations (`js/diving.js`):**
   * *Boyle / Dalton / Henry:* $P_{\text{ATA}} = P_{\text{surf}}/1013.25 + d/(10.0\text{ salt}\mid 10.3\text{ fresh})$; open-circuit gas burn $\dot{V} = \text{SAC}\cdot P_{\text{ATA}}\cdot m_{\text{exert}}\cdot m_{\text{cold}}$ (vs. depth-independent CCR metabolic $\text{O}_2$ burn + `180 min` scrubber cap); $\text{ppO}_2 = f_{\text{O}_2} P_{\text{ATA}}$ (hypoxia `< 0.16`, CNS $\text{O}_2$ seizure risk `>= 1.60 bar`); $\text{EAD}/\text{END} = ((f_{\text{N}_2}/0.79)P_{\text{ATA}} - 1)\cdot 10\text{ m}$ (narcosis onset `>= 29 m`, Bühlmann table `ndlMin`).
   * *Decompression, Barotrauma & Apnea:* Omitted deco stops + ascent `> 10 m/min` + altitude ratio drive `dcsRiskPct` (`dcs_bends` condition in `js/conditions.js`); breath-held SCUBA ascent lung expansion $P_{\text{ATA}}/P_{\text{surf}}$ drives `barotraumaRiskPct` (pneumothorax + AGE wound); `free_dive` checks apnea margin & hyperventilation Shallow-Water Blackout, committing cooling & trauma to `js/medical.js`.
6c. **Parachuting, HALO/HAHO, BASE & Paragliding (`js/airborne.js`):**
   * *Aerodynamics & Wind Drift:* Wing loading $W_L = (m_{\text{body}} + m_{\text{kit}} + m_{\text{rig}})/A$ scales sink/airspeed by $\sqrt{W_L/W_{L,\text{ref}}}$; freefall terminal speed scales by $1/\sqrt{e^{-z/8500}}$; exit temperature $T_0 - 6.5(z/1000)$ with hypoxia gate `> 4000 m` without $\text{O}_2$; canopy glide reach integrates ground speed $(v_{\text{air}} \pm v_{\text{wind,aloft}})$ over `openAltM / sinkMs`.
   * *Reserve Gate & PLF Impact:* Cutaway + reserve requires `mode.hasReserve && openAltM >= 220 m`; touchdown vertical & horizontal speed maps to equivalent drop height $h_{\text{eq}} = (v_z^2 + k\,v_h^2)/(2g)$ evaluated via `evaluateFallImpact()` (`js/climbing.js`) and committed to `js/medical.js`.
6d. **Animal Handling, Horsemanship & Mounted Control (`js/animal-handling.js`):**
   * *Startle & Load Kinematics:* Effective startle penalty `round(((stim.startlePenPct + preyAdd) * sp.startleMult) / max(0.4, tr.noiseResist))` + bloodstain odor (`12%` non-war prey / `8%` non-war predator) + animal wound (`22%`); load ratio `100*(riderBodyKg + riderKitKg)/mountMassKg` penalizes `min(30, round((loadPct - 20)*1.8))` above `20%`; jump clearance penalizes `jumpHeightM / maxJumpM > 0.85` (and `+14%` refusal if speed `< 5 m/s`). `controlPct = clamp(60 + 6.8*(sk - 5) + tr.modPct + seatMod + footingMod - rawStartlePen - bloodPen - woundPen - overloadPen - speedPen - jumpPen, 4, 97)`.
   * *Unhorsing Trauma & Dismount:* Thrown equivalent drop height $h_{\text{eq}} = \max(1.1,\ h_{\text{saddle}} + 0.28 v^2 / (2g) + 0.45 h_{\text{jump}})$ evaluated via `evaluateFallImpact()` (`js/climbing.js`); `applyAnimalOutcomeToCombatant()` clears `mountId = null`, forces `Prone`, and commits fall fractures or defensive hoof-kick / bite trauma to `js/medical.js`.
7. **EOD, Booby-Trap Disarming & Explosive Rigging (`js/eod.js`):**
   * Fine-motor score penalizes high HR (`>105`), shivering (`<36.2 °C`), fatigue, 1-arm, and bomb-suit dexterity (`-1.8`); tension-release wire hard-traps direct cuts; `diagnosticPct` unlocks anti-handling detection at `>= 45%`. Delegates blast/evac radii to Kinney–Graham (§5.2). Template C (`64 + 8.5*(FM - diff)`); snag tightens `triggerToleranceMm *= 0.72`; misfire emits blast/frag/hand-amputation `woundSpec`.
7b. **Large-Scale Structural Demolition Engineering (`js/demolition.js`):**
   * *FM 5-250 Charge Sizing:* Concrete/masonry/building collapse $W_{\text{TNT}} = (3.28084\,R)^3 K_{\text{mat}} C_{\text{tamp}} \cdot 0.453592 \cdot N_{\text{pts}}$ (`C_t` `1.0` borehole → `3.6` untamped); steel cutting $W_{\text{TNT}} = K_{\text{steel}}(0.155\,A_{\text{cm}^2})\cdot 0.453592\cdot m_{\text{tamp}}\cdot m_{\text{LSC}}\cdot N_{\text{pts}}$ (`0.38×` LSC copper jet; hard-blocks `black_powder` on steel); timber $D_{\text{in}}^2/40$ external vs. $D_{\text{in}}^2/250$ borehole. Required explosive mass $= W_{\text{TNT}} / \text{RE}$.
   * *Blast, MSD & Collapse Footprint:* Binary-searches `computeBlastOverpressureKpa()` (`§5.2`) up to `1,800 m` for `140 / 35 / 7 kPa`; missile MSD $85 W_{\text{TNT}}^{1/3}$ open vs. $22 W_{\text{TNT}}^{1/3}$ behind cover; collapse debris footprint $H \cdot m_{\text{pattern}} + 1.8 W_{\text{TNT}}^{1/3}$ (`0.50×H` sequenced implosion vs. `1.25×H` directional topple); 4-band `d100` resolves Clean Drop, Partial Collapse, Misfire/UXO, or Premature Blast (`buildDemolitionBlastWoundSpec()` → `js/medical.js`).
7c. **Zero-G EVA & Hull Breach Repair (`js/eva.js`):**
   * *Thruster $\Delta v$ & Spin Arrest:* $\Delta v_{\text{req}} = 2(d/t) + v_{\text{rel}} + \frac{I\omega}{m_{\text{tot}} r_{\text{thr}}}$ ($I = \frac{1}{12}m_{\text{tot}} L^2$, $r_{\text{thr}} = 0.35\;\text{m}$) checked against `deltaVBudgetMs`; tumble vestibular penalty `>= 15 RPM` (`-38%` G-LOC `>= 60 RPM`).
   * *Sonic Decompression & Life Support:* $P(t) = P_0 e^{-t/\tau}$ with $\tau = V/(0.65\cdot A \cdot 235.6)$, $t_{250} = \tau\ln(P_0/250)$, $t_{\text{Arm}} = \tau\ln(P_0/62.5)$, suction $F = P_0 A$; suit $\text{O}_2$ & $\text{CO}_2$ scrubber scale with exertion (`0.6×–2.6×`), committing `vacuum_ebullism`, hypercapnia, thermal drift, or Zero-G hull impact directly to `js/medical.js`.
8. **Mechanical, Ballistic & Explosive Breaching (`js/breaching.js`):**
   * Barrier energy budget from `ryieldMpa`, thickness, and lock `hpMult` (outswing ram efficiency drops to `0.22x`); ballistic `45°` cut reduces spall to `0.35x`; explosive energy `42 * massG * tampBoost * tntEquiv` with MSD `= max(2.5, W_tnt^(1/3) * (4.2 wall or 8.5))` and stack overpressure check. Template C + cumulative barrier `integrityPct` wear.

### 11.3 Fieldcraft, Survival & Investigative Solvers (9–18)
9. **Field Tracking & Bleed Trails (`js/tracking.js`):**
   * Ground pressure $P = m_{\text{tot}} g f_{\text{gait}} / (1000 A_{\text{foot}})$ vs substrate $P_{\text{yield}}$ (`14–5000 kPa`); print & blood sign decay $S_0 e^{-\lambda t}$ (wind/rain/traffic); effective blood clotting time $t_{\text{eff}} = 60 t(1 + 0.025(T-18) + 0.008(50-\text{RH}))$. Template C (`followPct` + `forensicDetailPct`).
10. **Crime-Scene Forensics & PMI (`js/forensics.js`):**
    * Plateau-shifted Henssge algor mortis $T_{\text{core}} = T_{\text{env}} + (37.2 - T_{\text{env}})e^{-\max(0, t-0.6)/\tau}$; rigor/livor stage tables; bloodstain angle $\theta = \arcsin(W/L)$; time & staging penalties. Template C (`findEvidencePct` + `reconstructPct`).
10b. **Clinical Medicine, Trauma Surgery, Diseases & Skill-Gated Field First Aid (`js/clinical-medicine.js`):**
    * *Skill-Gated Field First Aid (`evaluateFieldTreatmentCheck`):* `chancePct = clamp(62 + 8.5*(effSkill - procDiff) + kitMod + selfAidPen - underFirePen - darkPen - collapsedVeinPen, 5, 98)`; `roll <= chancePct` sets `treatmentQuality = 1.0`, `roll <= chancePct + 18` yields partial placement (`quality = 0.55`), invasive crit-fail (`>= 96`) adds minor bleed/pain.
    * *Trauma & Surgery (`mode: 'trauma'`):* `chancePct = clamp(54 + 7.5*(effSkill - complexity) + facilityMod + teamMod - facilityGapPen + anesMod + shockBloodMod - hypoPen - lethalTriadPen + eraMod, 4, 97)` (`partialMax = chancePct + 16`), evaluating the **Lethal Triad** (`coreTempC < 35 && shockClass >= 3 && bleed >= 1.5 mL/s`), peri-operative `mortalityPct`, and `postOpSepsisPct` (elevated by `+10%` in field/aid-station or `+5%` in hospital when `patientHygienePct < 40` or `patientBloodstained`; successful clinical procedures scrub `bloodstained = false`, `hygienePct >= 75`).
    * *Disease, Toxicology & Internal Medicine (`mode: 'disease'`):* 16 clinical profiles (`CLINICAL_DISEASE_PROFILES`) evaluating `therapyMatchMod` (`+24..32%` first-line match, `+8%` supportive adjunct, `-18%` mismatched therapy such as antibiotics vs. viral illness/venom), diagnostic certainty, endurance, dehydration, extreme fever/hypothermia, and delayed-care log decay (`onsetDelayHours`), comparing untreated vs. treated mortality and committing cures, severity downgrades, antidote reversal, or crisis escalation directly to `combatant.medical.conditions[]`.
11. **Fire-Starting, Combustion & Smoke Signaling (`js/firestarting.js`):**
    * Moisture bypass & wind-stoking sweet spot (`0.8–3.6 m/s`); heat output $P_{\text{heat}}$, altitude boil $T_{\text{boil}} = 100 + 28.5\ln(P/1013.25)$, 1 L boil time, plume height / day smoke / night glow / NVG / IR / downwind scent detection ranges. Template C with cumulative `emberProgressPct`; feeds hearth heat into §8.2 thermal balance.
12. **Hunting, Snaring & Trapping (`js/hunting.js`):**
    * Downwind scent cone $d_{\text{scent}} = 110 \cdot \text{sense}\cdot(0.65+0.14 v)\cdot\text{leak}\cdot m_{\text{scentProfile}}$ (`scent_masked 0.45×` to `heavy_sweat_blood 1.75×`, auto-derived via `deriveScentProfile()`); trapline binomial $1 - (1 - p)^{N}$; broadhead (`15x` cutting hemorrhage) vs ballistic energy & overkill meat loss; butcher yield & spoilage $165 e^{-0.118 T}\text{ hr}$. Active hunt multiplies `approachPct * killPct / 100`.
13. **Fishing & Aquatic Trapping (`js/fishing.js`):**
    * Ectotherm water-temp curve (optimal `10–23 °C`), barometric bonus (`<= 1004 hPa`), turbidity vs spear/hook/trap optics, net kcal/hr, spoilage $82 e^{-0.135 T}\text{ hr}$. Dual `d100`: Catch (Template C) + Line Snap (`38*(F_fight/F_line - 1)`).
14. **Botanical Foraging & Food Preservation (`js/gathering.js`):**
    * *Foraging:* Dual `d100` (Find + Botanical ID against toxic lookalike base risk `2–36%`), frozen-ground dig penalty, net kcal/hr after prep/leaching.
    * *Preservation:* Evaporative drying drive $D_{\text{evap}} = 0.9(T+10) + 0.55(100-\text{RH}) + 4.5 v + \text{heat}$, mold/fly loss %, fat-rancidity shelf life $d_0 e^{-0.045(T-12)}/(1 + 3.2 f_{\text{fat}} k)$.
15. **Water Sourcing & Purification (`js/water-sourcing.js`):**
    * Altitude boil (`3 min` hold if $<95^\circ\text{C}$), rain tarp (`0.88 * rainMmHr * A`) & solar still yields minus work sweat; latent snow-melt + sensible boil fuel mass; 3-layer multiplicative safety `bioPass * viralClear * chemSafe` (freeze-cracked microfilter drops bio kill `97% -> 22%`, `0.1 µm` filter removes only `12%` of viruses, saline blocks everything except distillation).
16. **Shelter Construction & Overnight Thermoregulation (`js/shelter.js`):**
    * NOAA windchill, interior microclimate & clear-sky radiative loss, ground conduction sink $Q_{\text{ground}}$ (`165 W` bare earth → `9 W` air pad), total R-value, CO hazard & sweat-chill flags, plus 96-step (`8 hr`) core temperature simulation via §8.2 `stepThermalBalanceSec()`. Template C (`buildPct` → quality `1.12 / 1.0 / 0.72`).
17. **Land Navigation & Orienteering (`js/navigation.js`):**
    * Naismith travel time $D/v + \Delta z / 600\text{ hr}$; systematic declination + iron anomaly bias $d_{\text{bias}} = D\sin\delta$; angular scatter $\sigma_\theta$ (gear, terrain detour, whiteout veer, sleep/cold, celestial fix); $\text{CEP}_{95} = d_{\text{bias}} + 1.96\sqrt{(0.78 D\tan\sigma_\theta)^2 + (0.55 E_{\text{dist}})^2}$. GNSS fails on jamming, `<= -24 °C`, or heavy canopy multipath.
18. **Salvage, Cooking, Repair & Crafting (`js/crafting.js`):**
    * Four modes gated by Tool Tier (`0..3`) and active fire/coals:
      * *Salvage/Butcher:* `54 + 4.6*sk + tool + str - cold`, mass scales by `qualScale`, hazard risk on fail.
      * *Field Cooking:* `62 + 4.4*sk`, outputs cooked mass, kcal, water mL, 300 g portion ref, and wet river-rock shrapnel risk (`34%`).
      * *Gear Repair:* `50 + 4.8*sk + tool + sev + 14_jury`, permanent requires `minPermTier`, jury-rig carries `6–65%` stress re-break risk.
      * *Craft Project:* `48 + 5.0*sk + tool + str - 26_greenWood - 14_volatile`, deflagration/warp hazard on crit fail.

### 11.4 Social, Appearance & Behavioral Solvers (19–22 + `js/appearance.js`)
* **Shared Appearance & Hygiene Derivation (`js/appearance.js`):** Combines `outfitStyle`, `appearanceTrait`, `hygienePct`, and `bloodstained` via `resolveCombatantAppearance()` to auto-populate Presentation, Presence, Soiled Detainee, and Scent Profile presets across Social, Hunting, and Stealth solvers.
19. **Negotiation & Bargaining — BATNA / ZOPA (`js/negotiation.js`):**
    * Effective counterpart limit shifts by integrative `sweetenerValue`; `zopaSpan = ourLimit - effTheirLimit` (lower-better) or reversed. Negative ZOPA caps round success (`4–34%`) and drains patience `1.45x`.
    * `roundPct = clamp(42 + 4.8*sk + 0.75*(ourBatna - theirBatna) + urg + trust + tactic + presMod - impair - impasse - extremeAnchor, 8, 96)` (`presMod` from `+8%` `polished_status` to `-14%` `filthy_battered`, also shifting `walkAwayRiskPct` by `-4..+10%`); target equilibrium inside ZOPA `leverageShare = clamp(0.50 + (netLev + urg + 4*(sk-5))/140, 0.15, 0.90)`. Multi-round concessions converge offers while draining `patiencePct` toward walk-away collapse.
20. **Deception, Bluffing & Pretexting (`js/deception.js`):**
    * Truth-default vs scrutiny baseline; **Forged Credential Trap** (`failsDigitalDb && checksDb` → `-28%` and disables soft-probe safety); physical tells softened to `0.40x` in poor light (auto-flagged when `bloodstained` or `hygienePct < 30`); **Cognitive Load** accumulates each round (`+4..38%`, `1.35x` if sleep-deprived) and penalizes `0.45*(cogLoad - 35)%` above `35%`.
    * `passPct = clamp(36 + 4.8*sk + scrutiny + pretext + plaus + effProp + verify + presMod - tell - impair - cogPen, 4, 96)` (`presMod` from `+6%` `matched_clean` to `-24%` `filthy_bloodied`). Strong sell (`<= 0.60*passPct`) or holding past Round 1 closes bluff; soft misses erode `coverIntegrityPct` (`-28..85%`) before blowing cover.
20b. **Disguise, Impersonation & Document Forgery (`js/forgery.js`):**
    * *Disguise Acuity & Vocal Fatigue:* Angular seam resolution $\theta_{\text{arcmin}} = (\text{seamMm} / (1000\,d))\cdot 3437.75$ vs. eye acuity (`1.0′` harsh sun to `4.2′` night/rain); vocal mimicry drift `min(36, round(sqrt(dialogueMin) * 5.2 * fam.vocalRate * specMult))`; hygiene/bloodstain attire mismatch `-22%`.
    * *Document Forensics & Two-Step Craft:* Workshop rank-gap penalty `-18%` per missing tier; UV/loupe check scales by `workshop.uvPassBonus` (`-28%` improvised to `+26%` authentic blank); unsigned cryptographic RFID chips cap at `<= 6%` against electronic readers. `rollForgeryCraftPrep()` sets live `craftedQualityPct` (`20–99%`), feeding `qualityMod = round((qual - 65) * 0.65..0.72)` into `rollForgeryInspection()`.
21. **Intimidation, Coercion & Surrender (`js/coercion.js`):**
    * Force ratio `clamp(14 * log2(ourCount / theirCount), -28, 32)`; lunge-only weapon distance decay beyond `5 m`; demonstrated shot `+12%`; target wounded `+18%`; target armed `-10%`.
    * `complyPct = clamp(38 + 4.2*sk + strMod + posture + presMod + ratio + demo + wound + armed + escape - morale - cost - distPen, 4, 95)` (`presMod` from `-8%` `disheveled_weak` to `+8%` `authority_uniform`/`imposing_scarred` and `+12%` `bloodied_menacing`).
    * **Dynamic Non-Compliance Split (Golden Bridge vs. Cornered Shootout):** Remainder `100 - complyPct` splits via `escBias = clamp(45 + costFight + escFight + presFightAdd + (armed ? 18 : -22) + 0.6*morale - 12_wounded, 8, 94)%` into `fightBackPct` vs `flightPct`. Single `d100` resolves **Comply**, **Panic Flight**, or **Violent Backfire**.
22. **Interrogation & Intelligence Elicitation — HIG / PEACE & SUE (`js/interrogation.js`):**
    * Decouples **making them talk** from **getting true intel**:
      * `breakTalkPct = clamp(32 + 4.6*sk + approach + evidence + 0.35*(100 - resistancePct) + woundShift + (soiled ? 8 : 0) - subjectRes - langPen - rushPen, 5, 96)`.
      * `trueIntelPct = clamp(56 + 2.4*sk + appAcc + eviAcc - round(uninformedFabRisk * falseConfMult * woundCoerciveMult) - (soiled ? 10 : 0) - 10_lang, 8, min(97, maxTrueKnowledge + 10))`.
    * Dual `d100` (`breakRoll` + `truthRoll`): failed break erodes `resistancePct` by `resDropPerRound` (`1.2x` with SUE dossier); successful break + passed truth yields **Verified True Intel**, whereas failed truth yields a **False Confession / Fabricated Intel**.

---

## 12. Multi-Genre Rules, Low-G/Vacuum, Sci-Fi Shields, Magic & Mounts

1. **Realism Multipliers & Medical Era Ceilings (`js/settings.js`):**
   * `scaleSkillValue`: $\text{clamp}(\text{skill}\cdot m_{\text{skill}},\, 1,\, 10)$.
   * `scaleSurvivalProb`: $p' = \text{clamp}(p^{m_{\text{dead}}},\, 0.005,\, 0.999)$; `criticalTimeSec' = criticalTimeSec / m_dead`.
   * `scaleEventProb`: $p' = 1 - (1 - p)^{m_{\text{eff}}}$ (`incapPct`, `unconsciousPct`, `knockdownPct`).
   * `applyMedicalEraSurvivalCap`: caps `aid` / `hospital` recovery to era ceilings (`medieval` `60 / 69%`, `19th_century` `70 / 80%`, `ww2_noir` `84 / 93%`, `modern` `96 / 99%`, `scifi` `99 / 99.8%`); `wound_sepsis` accumulates when wound/soil contamination exceeds `(era.sepsisRiskMult)`.
2. **Planetary Gravity (`gravityG` `0.05–5.0`) & Hard Vacuum (`pressureHpa < 0.5–1.5 hPa`):**
   * Ballistic gravity drop, grenade/throw range, vehicle tire normal load, and muscle lift/jump scale inversely/linearly with $g_{\text{eff}} = 9.80665 \cdot \text{gravityG}$.
   * Near-vacuum ($\rho \to 0$ below `0.5 hPa`) disables aerodynamic drag, wind drift, spin drift, airborne acoustic propagation, and Kinney–Graham airblast (`0 kPa` below `1.5 hPa`); unsealed or chest/head-breached `eva_suit` combatants below `250 / 65 hPa` accrue rapid hypoxia, pneumothorax, and `vacuum_ebullism`.
3. **Suppression, Sanity, Mooks & Luck (`js/stress.js`, `js/medical.js`):**
   * `evaluateBallisticSuppression` / `applyBlastSuppressionToCombatant`: adds stress into `suppressionPct` (`Suppressed >= 24%`, `Pinned >= 58%`, `Broken >= 88%`), decaying on Encounter Clock ticks.
   * `applySanityShock`: rolls `d100 <= sanityPct`; failure deducts Sanity and rolls `acute_panic` / `cosmic_catatonia` when single shock $\ge 15\%$ or `sanityPct <= 35%`.
   * `isMook` converts stunned/meaningful hits (`incap +45%`, `uncon +35%`) into Fast-KO; `luckPoints` gives `-25 d100` offensive shot boost or halves incoming incapacitation/bleed (`Flesh Wound`).
4. **Supernatural Physiology Traits & Weaknesses (`js/species.js`, `js/medical.js`):**
   * `bloodless` (`bleed = 0`), `painless` (`pain = 0`), `nonBreathing` (`SpO2 = 100%`), `stunImmune`, and `regenPerHour` (`0–3600 %/hr`) modify vitals/wounds directly. Matched weaknesses (`fire`, `silver`, `cold_iron`, `emp`, `radiant`, `salt`) multiply incap (`1.45× + 22`), unconsciousness (`1.40× + 18`), bleed (`1.5×`), pain (`1.35× + 10`), and suppress regeneration for `120 s`.
5. **Sci-Fi Directed Energy, Energy Shields, Cyberware & Hover/Walker Drives (`js/scifi.js`, `js/burns.js`, `js/vehicles.js`):**
   * `interceptEnergyShield`: drains `incomingKj * (3.5 if emp | 1.55 if plasma | 1.0)` against `currentKj`, leaking `clamp(1 - currentKj / drain, 0, 1)` past collapse (`12 s` overload on EMP collapse).
   * `evaluateDirectedEnergyPropagation`: optical laser $T = e^{-0.55(\tau_{\text{env}} + 0.72\tau_{\text{smoke}})}$, zero gravity drop, spot heating → `evaluateBurnTerminal()`; `emp` drains shields `3.5×` and sets `empDisruptedSec` (`8–60 s`) disabling active cyberware (`reflex_booster`, `pain_editor`, `cybereye_optics`, `stabilizer_servos`, `bio_monitor`) and vehicle FCS (`scifi_hover_tank`, `scifi_walker_mech`).
6. **Freeform Coupled Magic, Black-Powder & Mounted Cavalry (`js/magic.js`, `js/movement.js`, `js/melee.js`):**
   * `computeSpellCastProfile` / `resolveMagicCast`: range-agnostic casting with editable `casterSkill` (`1–10`, degraded by medical mental-focus penalty), `difficulty` (`1–10`), and `overchargeScale` (`0.5×–2.0×`): `chancePct = clamp(68 + 9*(effectiveSkill - difficulty) + mode.castBonusPct - 18*(scale - 1.0), 5, 98)`. Physical resource drain scales with `diffFactor = 0.35 + 0.13*difficulty` × `scale` (`fatigue`: `24*df*scale%` anaerobic + `9*df*scale%` aerobic; `blood`: `280*df*scale mL`; `sanity`: `9*df*scale%`; `reagent`: `0`), with `+18%` Concussion backlash on `roll >= 96`, leaving all spell effects to GM tools or custom projectiles/grenades.
   * `isBlackPowder`: adds high-humidity (`>= 74%`) / fog damp-powder misfire roll and spawns `22 s` white muzzle smoke into `db.map.smokeClouds`.
   * `mountId`: `syncMountedRiders()` couples rider/mount speed & movement (`unhorsed` if down), while mounted melee raises closing velocity boost up to `0.45 * min(14, v_close)` and `+10.5 kg` lance coupling mass.
