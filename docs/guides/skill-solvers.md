# Standalone Skill Solvers (`Skill Solvers ▾`)

> **Technical Reference:** [Detection, Lockpicking & Hotwiring Models](../technical/skill-solvers.md)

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

---
[← Medical & Environment](medical-and-environment.md) · [Next: Skills & Progression Benchmarks →](skills-and-progression.md)
