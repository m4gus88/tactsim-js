# Standalone Skill Solvers (`Skill Solvers ▾`)

> **Technical Reference:** [Detection, Lockpicking, Hotwiring, Comms/EW, Climbing & Swimming Models](../technical/skill-solvers.md)

All Skill Solvers live under **`Skill Solvers ▾`** on the top bar. Each solver works standalone from manual GM inputs (so you can use any character sheet or skill granularity) and includes optional **Pull Operator / Scene** helpers to import lighting, distance, optics, injury, or adrenaline from the active encounter.

---

## 1. Stealth, Visual Spotting & Noise Detection (`Stealth / Spot`)
* **Visual Spotting**: Models observation window (`s`), observer perception (`1–10`), alert state, species vision (`Human`, `Canine`, `Deer`), look angle (`Foveal` to `Blind Arc`), optics (`Unaided`, `NVG Gen 2+/3`, `Thermal`, `ENVG-B`, plus day scope zoom), target size/posture, movement contrast, camouflage, and intervening foliage, smoke (`Standard` vs `IR-Block`), or solid cover.
* **Acoustic / Noise Detection**: Models source `dB SPL @ 1 m` across `Footsteps` (scaled by Pace, Surface, and heavy gear rattle), speech, bows, suppressed subsonic vs. supersonic gunfire (including ballistic **Supersonic Mach Crack Ambiguity**), launchers, and blasts against ambient noise floor, wind direction, air absorption, barrier loss, and earpro / post-blast ringing.
* **Outputs**: Visual Spot % (mean time & max range), Audio Hear % (received `dB`, SNR, bearing `±°`, max audible range), and a **Combined Verdict** with interactive **`Roll d100`**.

## 2. Lockpicking, Covert Bypass & Breaching (`Lockpicking`)
* **AI Lock Autofill (Gemini)**: Enter any real-world or historical lock (e.g., *"Master Lock No. 3"*, *"Abloy Protec2"*, *"1890s Chubb safe"*) to auto-populate mechanism, pin/disc count, security pins, tolerances, keyway, bitting, condition, and housing armor. Shares the same browser-local Gemini API key as Data Manager (`tactsim_gemini_cfg_v1`).
* **Modern & Historical Locks**: Covers **Warded**, **Lever Tumbler**, **Wafer**, **Pin-Tumbler** (`4–7` pins with Spool/Serrated/Trap/Sidebar security), **Dimple**, **Disc Detainer**, **Tubular**, and **Mechanical Safe Dial**.
* **Covert vs. Destructive Methods**: Compare quiet **Single-Pin / Lever Picking (`~31 dB`)**, **Ward Pick**, **Raking**, **Shim Bypass (`~26 dB`)**, **Disc Tool**, and **Safe Dial Manipulation (`~24 dB`)** against loud **Snap Gun / Bump Key (`~64–68 dB`)**, **Carbide Core Drill (`~96 dB`)**, and **Bolt Cutters / Pry Bar (`~90 dB`)**.
* **Cumulative Multi-Attempt Resolution**: Tracks attempt progress %, elapsed time, **False Sets (+Bonus)**, `+12 dB` acoustic slip pings, and broken-tip keyway jams across consecutive `d100` rolls.

## 3. Hotwiring & Electronic Ignition Bypass (`Hotwiring / Bypass`)
* **AI Vehicle Autofill (Gemini)**: Enter any year, make, and model (e.g., *"1989 Honda Civic"*, *"2016 Kia Soul base"*, *"2022 Ford F-150"*, *"1993 HMMWV"*) to auto-fill factory immobilizer generation, steering lock, shroud access, wiring condition, alarm, and telematics.
* **Multi-Gate Vehicle Security Across Eras**: Enforces real hardware gates across 8 presets (*Military/Tractor Toggle*, *Pre-1970 Classic*, *1970s–1994 Mechanical*, *Unprotected Switch-Slot*, *Late 80s–90s Analog VATS*, *1996–2012 RF Transponder*, *2012–2019 Smart Key / Unsegmented CAN*, and *2020+ Hardened SGW + Authenticated CAN-FD + UWB*).
* **Methods, Two-Stage Steering Locks & Setbacks**: Compare **Wire-Twist**, **Switch-Slot Pop**, **Slide Hammer (`~91 dB`)**, **Multimeter / VATS Resistor Bridge**, **OBD-II Key Programmer**, **Exterior CAN-Bus Injector**, **Dual-Unit RF Keyless Relay** (with fob distance, wall attenuation, motion-sleep, UWB blocking, and no-restart warning), and **Immo-Off ECU Swap**.
* **Active Vehicle States**: Tracks two-stage *Engine Running — Steering Still Locked* states, blown main fuses (**Bridge Fuse** `+25 s`), ECU/VATS lockout timers (**Wait Lockout**), and `112–118 dB` tripped alarms (**Cut Alarm** `+12 s`).

## 4. Radio Comms, Drone Links & EW Jamming (`Comms / EW`)
* **AI Radio / Drone Autofill (Gemini)**: Enter any real-world or historical radio or UAV (e.g., *"AN/PRC-148 MBITR"*, *"DJI Mavic 3"*, *"Motorola XTS 5000"*, *"WWII SCR-300"*) to auto-fill frequency band, TX power (`W`), antenna type, modulation/encryption, drone dual-link mode, GPS RTH capability, and typical heights.
* **RF Propagation Across Bands**: Covers 8 system presets across **HF (`10 MHz` NVIS/Skywave)**, **VHF Low (`50 MHz`)**, **VHF High (`150 MHz`)**, **UHF (`450 / 900 MHz`)**, **2.4 GHz**, and **5.8 GHz**. Automatically calculates 4/3-Earth radio horizon, free-space & two-ray ground path loss, frequency-dependent forest/urban/concrete/basement/ridge attenuation, weather/ionospheric fade, and max clean range (`km`).
* **Drone Dual-Link & Failsafe Verdicts**: Independently tracks narrowband **Control (C2)**, wideband **Video Downlink**, and weak **GPS/GNSS (`1.575 GHz`)** reception, producing clear operational outcomes (*Full C2 + Clean Video*, *Video Lost / Flying Blind*, *C2 Lost → GPS RTH Failsafe*, or *C2 + GPS Denied → Drift / Crash*).
* **EW Jamming (`J/S` & Burn-Through) + SIGINT / DF**: Models handheld anti-drone guns, convoy barrage jammers, tactical follower/spot EW rigs, and heavy theatre jammers against FHSS anti-jam processing gain, directional antenna rejection, and terrain shielding — outputting **`J/S` ratio**, **burn-through distance (`km`)**, **Intercept %**, **DF Triangulation Lock %**, and **estimated fix radius (`±m`)** alongside a unified **`Roll Check` (`d100`)**.

## 5. Climbing, Rappelling, Rope Rigging & Fall Trauma (`Climbing / Rappel`)
* **AI Route / Structure Autofill (Gemini)**: Enter any real or improvised obstacle (e.g., *"30 m wet granite chimney"*, *"4-story brick rain gutter"*, *"18 m frozen waterfall"*, *"12 m helicopter fast-rope in 15 m/s wind"*) to auto-fill route height, surface material, weather/moisture, hold quality, recommended footwear/tools, landing substrate, and anchor options. Shares the browser-local Gemini API key (`tactsim_gemini_cfg_v1`).
* **Four Modes (`Free Climb`, `Rappel / Fast-Rope`, `Fixed-Line Haul`, `Direct Fall / Drop`)**:
  * **Free / Lead Climbing**: Tracks total suspended mass (`operator kg + kit kg`), **Strength-to-Weight Load Ratio**, surface friction vs. footwear/crampons/ice axes (requiring crampons/axes on sheer glacier ice), hold density, rope diameter/strength, anchor pullout margin against peak arrest force (`kN`), lead **Fall Factor**, forearm pump / exertion accumulation, and cumulative route progress (`m` & `%`).
  * **Rappelling & Fast-Rope**: Models capstan brake friction across descenders (`Figure-8`, `ATC / Tube`, `Auto-Lock Belay / GriGri`, `Munter Hitch`, `Body Wrap`, `Fast-Rope`) vs. heavy load, wet/icy rope lubrication, gloves vs. bare-hand friction burn (`deg1`–`deg2` palm burns), rope length shortfall warnings, and rapid/fast-rope descent rates (`m/s`).
  * **Fixed-Line Hauling**: Compares **Solo Ascender / Jumar**, **Direct 1:1 Pull**, **3:1 Z-Rig**, and **5:1 Compound Pulley** mechanical advantage against total suspended weight, pulley friction efficiency, and anchor pullout safety factor.
  * **Direct Fall / Drop + `Apply Trauma → Medical`**: Can be triggered either automatically after a climbing/rappel/anchor failure **or directly at any time** from `Direct Fall / Drop` mode (for roof drops, blown stairs, ledges, or blast knockoffs) — resolving breakfall `d100`, impact speed (`m/s`), stopping depth & peak deceleration (`G`), landing surface trauma (*Concrete/Rock*, *Packed Dirt*, *Mud/Brush*, *Deep Snow*, *Deep Water*), and applying persistent blunt fractures/concussion or palm rope-burns straight into the selected combatant's **`Medical`** sheet.

## 6. Swimming, River Crossing & Cold-Water Survival (`Swimming / Cold Water`)
* **AI Waterway / Sea Autofill (Gemini)**: Enter any real river, canal, or sea condition (e.g., *"Spring snowmelt alpine river"*, *"North Atlantic winter chop"*) to auto-fill width, depth, water temp (`°C`), current speed (`m/s`), wave/rapids state, and bed footing.
* **Four Modes (`Surface Swim`, `River Ford / Tethered Line`, `Submerged / Breath-Hold`, `Cold Immersion / Treading`)**:
  * **Archimedes Buoyancy vs. Kit Density**: Calculates net static lift (`kgf` / `N`) from body/lung lift + PFD/LPU/pack float aids minus submerged armor/weapons/pack weight (`~18%` light cloth vs `~48%` mixed kit vs `~76%` steel/rifles). Sinking swimmers must pass tough checks or hit **`Ditch Heavy Kit`** (`carried → 1.5 kg`).
  * **River Vector Drift & Ford Sweep-Off**: Resolves ferry angle, downstream drift (`m`), and ford streambed friction (`sand_firm` to `slick_boulders`) vs. waist/chest-deep water drag (`m/s²`).
  * **Cold Shock, Hypothermia & `Apply Exposure → Medical`**: Models the 1–3 min **Cold Shock** gasp reflex (`< 15 °C`, slashing **Physique** breath-hold capacity), peripheral hand numbness, core heat transfer across suits (*Bare*, *Soaked BDUs*, *3mm / 7mm Wetsuit*, *Drysuit*) and H.E.L.P. posture vs. thrashing, and pushes live **`Core Temp (°C)`**, **`Surface Wet (%)`**, anaerobic exhaustion, and any near-drowning **Pulmonary Aspiration** (`SpO2` drop) directly onto the combatant's **`Medical`** sheet.

---
[← Medical & Environment](medical-and-environment.md) · [Next: Skills & Progression Benchmarks →](skills-and-progression.md)
