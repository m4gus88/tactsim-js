# Standalone Skill Solvers (Detection, Lockpicking & Hotwiring)

> **GM Guide:** [Standalone Skill Solvers](../guides/skill-solvers.md) · [Technical Index](../../TECHNICAL.md)

---

## 1. Stealth, Visual Spotting & Noise Detection (`js/detection.js`)
* **Dual-Channel Visual Recognition (`computeVisualAtRange`)**: Combines visible-spectrum Beer–Lambert light/fog/concealment extinction (`AMBIENT_LIGHT_PRESETS`, `VISION_OPTIC_PRESETS`) and LWIR thermal contrast (`DET_THERMAL_STATE_PRESETS`, `irSigMult`, `irTrans`), Johnson-criterion angular clarity ($\text{mrad}$ scaled by day zoom and target silhouette area), movement contrast multipliers (`DET_PACE_PRESETS`), peripheral FOV arc weighting (`DET_ARC_PRESETS`), and stealth vs. perception hazard rate $\lambda_{\text{vis}}$ into window probability $P_{\text{spot}} = 1 - e^{-\lambda_{\text{vis}} t_{\text{obs}}}$ and mean recognition time $1/\lambda_{\text{vis}}$.
* **Acoustic Attenuation & Masking (`computeAudioAtRange`)**: Propagates source sound levels $L_{1\text{m}}$ (or dynamic `footsteps` levels scaled by pace, ground surface, heavy gear rattle, and stealth skill) using spherical spreading $20\log_{10}(R)$, temperature/humidity-sensitive air absorption $\alpha_{\text{air}}(f) R$, foliage/wall insertion loss, and wind refraction (`DET_WIND_REL_PRESETS`), evaluating an independent ballistic Mach crack corridor when `hasMachCrack` is set. Compares earpro/TTS-adjusted received level against background noise floor (`SNR`) via a logistic detection curve, outputting hear chance, bearing error (`±deg`), max range, and unified `d100` roll-under verdict.

---

## 2. Lockpicking, Covert Bypass & Breaching (`js/lockpicking.js`)
* **Mechanism & Tool Compatibility (`resolveCompatibility`)**: Enforces real-world mechanical constraints between `LOCK_MECHANISM_PRESETS` (`warded`, `lever_tumbler`, `pin_tumbler`, `wafer`, `dimple`, `disc_detainer`, `tubular`, `safe_dial`) and `LOCK_METHOD_PRESETS` (`spp`, `ward_pick`, `rake`, `pick_gun`, `bump_key`, `shim_bypass`, `disc_tool`, `safe_manip`, `drill_core`, `bolt_pry`). For example, `shim_bypass` requires an unshielded latch/shackle, `disc_detainer` blocks hooks/rakes/bumps, and `warded` locks reject tension/pin-stack attacks while yielding quickly to `ward_pick` / `historical_set`.
* **Stochastic Time, Acoustic Noise & Cumulative State (`evaluateLockpickingScenario`, `applyLockpickingRoll`)**: Computes lock difficulty and expected open time from pin/lever/wheel count, security pins (`spools`, `serrated`, `sidebar` anti-rake multipliers), tolerance (`loose` $\to$ `high_sec`), paracentric warding vs. tool thickness, condition (`corroded`, `bound_frame`), tempo, posture/darkness, and stress (`adrenaline`, `one_hand`). Multi-attempt rolls accumulate `progressPct` and `falseSetActive` counter-rotation bonuses, shorten residual expected time, apply `+12 dB` acoustic spikes on slips/oversets, and handle broken-tip keyway jams (`jammed = true`) until cleared or drilled.
* **AI Lock Autofill (`queryGeminiForLock` in `js/ai-fill.js`)**: Strict Gemini JSON schema lookup populating mechanism, clamped pin/disc count, security pins, tolerances, keyway, bitting, condition, shielding, and summary note using the shared local API key (`tactsim_gemini_cfg_v1`).

---

## 3. Hotwiring & Electronic Ignition Bypass (`js/hotwiring.js`)
* **Multi-Gate Security & Era Compatibility (`checkHotwireCompatibility`, `evaluateHotwiringScenario`)**: Enforces hard hardware gates across 5 immobilizer generations (`none`, `resistor_vats`, `rf_transponder`, `smart_can`, `hardened_uwb_sgw`), 4 steering-column locks (`none`, `mech_pin`, `mech_club`, `escl_elec`), shroud access, wiring condition, alarms (`factory_horn` `112 dB`, `tilt_backup` `118 dB`), hidden kill switches, and factory GPS/telematics:
  * Wire-twisting / switch-pop / slide-hammer are hard-blocked by RF/CAN immobilizers (`cranks 1–2s and stalls`).
  * `rf_relay` requires `smart_can` + active proximity fob within wall-attenuated range (`open_air 28 m`, `wood_wall 18 m`, `masonry 10 m`); blocked by UWB time-of-flight (`hardened_uwb_sgw`), motion-sleep, or Faraday shielding, and flags a **no-restart warning** once started.
  * `obd_programmer` is heavily penalized by Security Gateways (`SGW`) on `2020+` vehicles, while authenticated CAN-FD blocks `can_inject`.
* **Two-Stage Steering & Setback Resolution (`applyHotwiringRoll`)**: Electrical bypasses on vehicles with mechanical steering pins resolve as **Engine Started — Steering Still Locked** until the column lock is sheared/pulled. Tracks blown main fuses (`fuseBlown`, `+25 s` bridge), ECU/VATS lockout cooldown timers (`lockoutSec`), tripped alarms (`alarmTripped`, `+12 s` horn cut), and schema-validated **Gemini AI Vehicle Autofill** (`queryGeminiForVehicle()` in `js/ai-fill.js`).

---
[← Medical & Visibility](medical-and-visibility.md) · [Technical Index](../../TECHNICAL.md)
