# Standalone Skill Solvers (Detection, Lockpicking, Hotwiring & Comms/EW)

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

## 4. Radio Comms, Drone Links & EW Jamming / SIGINT (`js/comms.js`)
* **RF Link Budget, Two-Ray Ground Loss & Radio Horizon (`evaluateCommsScenario`)**: Converts TX power to $\text{dBm}$ ($10\log_{10}(1000 P_{\text{W}})$) and sums antenna gains (`stubby`, `whip`, `long_whip`, `vehicle_mast`, `directional_patch`, `yagi_high_gain`), body/cable loss, and operator Comms/EW fieldcraft against:
  * **Free-Space Path Loss**: $\text{FSPL} = 32.44 + 20\log_{10}(d_{\text{km}}) + 20\log_{10}(f_{\text{MHz}})$ plus two-ray ground-bounce excess loss beyond Fresnel break-point $d_b = 4 h_1 h_2 / \lambda$ (negligible for elevated drones/masts).
  * **4/3-Earth Radio Horizon**: $d_{\text{horizon}} = 4.12(\sqrt{h_{\text{TX}}} + \sqrt{h_{\text{RX}}})\text{ km}$; HF (`10 MHz`) bypasses Earth curvature via NVIS/Skywave bounce while VHF/UHF/GHz accumulate frequency-scaled diffraction loss beyond the horizon.
  * **Frequency-Scaled Obstacles & Weather**: Differentiates penetration across `open_los`, `light_foliage`, `dense_forest`, `urban_streets`, `concrete_interior`, `basement_bunker`, and `hill_nlos`, plus `heavy_rain`, `storm_snow`, and `ionospheric_disturbance`. Binary-searches max clean unjammed range.
* **Drone Dual-Link & GNSS Failsafe**: Evaluates wideband Video margin (`10–15 dB` tighter than narrowband C2) and weak `1575 MHz` GNSS/GPS margin under structural shielding or GPS jamming, resolving `Full C2 + Video`, `Video Lost / Telemetry Only`, `GPS Return-to-Home (RTH)`, or `Drift / Forced Landing / Crash`.
* **EW Jamming (`J/S` Ratio & Burn-Through)**: Computes received jammer power (barrage spectral dilution vs. spot/follower concentration, terrain shielding, and directional RX side-lobe rejection), comparing $J/S = P_{\text{J,rx}} - P_{\text{S,rx}}$ against modulation anti-jam resistance (`analog_fm` vs. `fhss_enc` processing gain) and binary-searching exact burn-through distance $d_{\text{BT}}$.
* **SIGINT Intercept & Direction Finding (`DF`)**: Combines enemy receiver sensitivity (`patrol_scanner`, `tactical_df_team`, `ew_array_airborne`), LPI/FHSS and directional antenna side-lobe suppression, and $\log_{10}(t_{\text{TX}})$ transmission duration to compute Intercept %, DF Lock %, triangulation CEP radius ($d \tan\theta_{\text{err}}$ in `±m`), plaintext vs. encrypted content status, unified `d100` roll resolution (`applyCommsRoll`), and **Gemini AI Radio/Drone Autofill** (`queryGeminiForComms()` in `js/ai-fill.js`).

---
[← Medical & Visibility](medical-and-visibility.md) · [Technical Index](../../TECHNICAL.md)
