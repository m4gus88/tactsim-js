# Standalone Skill Solvers (Detection, Lockpicking, Hotwiring, Comms/EW, Climbing, Swimming, EOD & Breaching)

> **GM Guide:** [Standalone Skill Solvers](../guides/skill-solvers.md) · [Technical Index](../../TECHNICAL.md)

---

## 0. Generic Skill Check & Opposed Contest (`js/generic-skill.js`)
* **Logistic Ad-Hoc Resolution (`evaluateGenericSkillCheck`, `resolveGenericSkillRoll`)**: Maps `effectiveSkill = clamp(scaleSkillValue(baseSkill - medPenalty), 1, 10)` against static `difficultyLevel` (`z = 0.48*(eff - diff) + 0.62`, `65%` at parity) or opposed `opponentSkill` (`z = 0.52*(eff - opp)`, `50%` at parity) via `100 / (1 + exp(-z))`, layering `GENERIC_PACING_MODS` (`-15%` to `+18%`), `GENERIC_TOOL_MODS` (`-18%` to `+18%`), and situational `%` modifiers (`±60%`) into `chancePct` (`[2..98]`), `critSuccessMax`, and `critFailMin`.

---

## 1. Stealth, Visual Spotting, Noise & Olfactory Detection (`js/detection.js`)
* **Dual-Channel Visual Recognition (`computeVisualAtRange`)**: Combines visible-spectrum Beer–Lambert light/fog/concealment extinction (`AMBIENT_LIGHT_PRESETS`, `VISION_OPTIC_PRESETS`) and LWIR thermal contrast (`DET_THERMAL_STATE_PRESETS`, `irSigMult`, `irTrans`), Johnson-criterion angular clarity ($\text{mrad}$ scaled by day zoom and target silhouette area), movement contrast multipliers (`DET_PACE_PRESETS`), peripheral FOV arc weighting (`DET_ARC_PRESETS`), and stealth vs. perception hazard rate $\lambda_{\text{vis}}$ into window probability $P_{\text{spot}} = 1 - e^{-\lambda_{\text{vis}} t_{\text{obs}}}$ and mean recognition time $1/\lambda_{\text{vis}}$.
* **Acoustic Attenuation & Masking (`computeAudioAtRange`)**: Propagates source sound levels $L_{1\text{m}}$ (or dynamic `footsteps` levels scaled by pace, ground surface, heavy gear rattle, and stealth skill) using spherical spreading $20\log_{10}(R)$, temperature/humidity-sensitive air absorption $\alpha_{\text{air}}(f) R$, foliage/wall insertion loss, and wind refraction (`DET_WIND_REL_PRESETS`), evaluating an independent ballistic Mach crack corridor when `hasMachCrack` is set. Compares earpro/TTS-adjusted received level against background noise floor (`SNR`) via a logistic detection curve, outputting hear chance, bearing error (`±deg`), and max range.
* **Olfactory / Downwind Scent Channel (`computeOlfactoryAtRange`)**: Models species scent sensitivity (`canine 95 m`, `deer 75 m`, `human 1.5–5.5 m`) scaled by `SCENT_PROFILE_PRESETS` (`scent_masked 0.45×` to `heavy_sweat_blood 1.75×`, auto-derived from combatant `hygienePct`/`bloodstained`), wind alignment (`downwind 1.0`, `crosswind 0.45`, `upwind 0.08`), solid-wall blocking (`0.12×`), and perception skill, combining independently with visual and acoustic detection ($1 - (1-P_{\text{spot}})(1-P_{\text{hear}})(1-P_{\text{scent}})$).

---

## 1b. Pickpocketing, Sleight of Hand & Concealment / Frisk (`js/sleight.js`)
* **Fitts's Law Reach & Gaze Window (`evaluateSleightScenario`)**: Computes extraction duration $T = (0.28 + 0.24\log_2(2D/W_{\text{eff}}) + 0.22\,c_{\text{closure}})\cdot m_{\text{speed}}$ (`1.35×` slower with cold/injured hands) against `SLEIGHT_ATTENTION_TIERS[attn].windowSec` (`0.25–2.2 s`), combining Weber's Law bump/jostle tactile masking (`+14%` action / `-14%` notice), garment tactile insulation (`SLEIGHT_GARMENT_LAYERS`), and crowd-blend appearance (`deriveSleightAppearanceBlend()` from `js/appearance.js`).
* **Decoupled Action & Notice Resolution (`applySleightRoll`)**: Evaluates `actionPct` (`d100`) alongside an independent `noticePct` check (`0%` on critical success, `-10%` on clean action, `+15%` on failed action), partitioning outcomes into `crit_clean`, `clean_success`, `success_noticed` (Got It — Felt Tug), `clean_abort`, or `caught`.
* **Concealment vs. Physical Screening (`mode: 'conceal_search'`)**: Evaluates visual/tactile printing ratio $r_{\text{print}} = V_{\text{item}}(0.45 + 0.55\,\text{rigidity}) / V_{\text{drape}}$ and enforces material-specific sensor physics across `visual_glance`, `cursory_pat`, `thorough_frisk`, `metal_wand_arch` (detects `metalMassG >= 18 g` regardless of garment bulk while passing non-metallic ceramic/polymer), `xray_millimeter` (`xrayContrast` offset by `decoyShielding`), and `strip_cavity`, plus `queryGeminiForSleight()` in `js/ai-fill.js`.

---

## 1c. Tailing, Urban Surveillance & Counter-Surveillance (`js/surveillance.js`)
* **Stand-Off Geometry & Crowd Occlusion (`evaluateSurveillanceScenario`)**: Compares `standoffM` against platform optimal bands (`foot_urban 18–42 m`, `vehicle_city 35–110 m`, `mixed_transit 12–30 m`), applying asymmetric contact-vs-burn tradeoffs across `SURV_CROWD_TIERS` (`empty_night` `+30%` burn / `1.75×` heat vs. `dense_rush` `-14%` burn / `-14%` contact) and `deriveSurvAppearanceProfile()` from `js/appearance.js`.
* **Multi-Leg Bayesian Familiarity Heat & Formations (`applySurveillanceLegRoll`, `applySurveillanceDisguiseSwap`)**: Accumulates `heatPct` per leg scaled by `crowd.heatGainMult * form.heatGainMult` (`solo_tail 1.15×`, `two_man_abc 0.58×`, `box_team_4 0.30×`), inflating burn probability steeply above `65%` heat while allowing a one-time `-18%` coat/hat disguise swap. Evaluates dual independent `d100` leg rolls for `tail_target` (**Contact Held / Slipping / Lost / Burned**) and `run_sdr` (**Spotted & Shook / Tail Spotted / Shook Tail / Tail Holds**), plus `queryGeminiForSurveillance()` in `js/ai-fill.js`.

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

## 4b. Hacking, Cyber Intrusion & Electronic Access (`js/hacking.js`)
* **Hard Access & Auth Gates (`evaluateHackingScenario`)**: Enforces real network and cryptographic invariants before computing `d100` odds: `air_gapped` targets restrict `allowedVectors` strictly to `physical_console`, `wireless_local` blocks `remote_wan`, `usb_implant` requires `physical_console`, `rfid_badge_clone` rejects `remote_wan`, `fido2_hw_key` sets `blocksPhish = true` against `phish_social`, and `lateral_pivot` requires `accessLevel !== 'none'` (`progressPct >= 50`).
* **Entropy vs. KDF Hash-Cracking Duration (`computeHashCrackMetrics`)**: Computes effective entropy $H_{\text{eff}} = \max(8, H_{\text{policy}} - 6 \cdot \mathbf{1}_{\text{intel}})$ bits, median keyspace guesses $2^{H_{\text{eff}}-1}$, and effective throughput $R_{\text{eff}} = R_{\text{rig}} \cdot m_{\text{KDF}}$ (`fast_md5_ntlm: 1.0`, `wpa2_pbkdf2: 1e-4`, `bcrypt_argon2: 1e-6`, `hw_secure_enclave: 1e-9` with hard online rate-limiting) to derive median crack duration $t_{\text{crack}} = 2^{H_{\text{eff}}-1} / R_{\text{eff}}$ and time-budget feasibility modifier.
* **Cumulative Kill-Chain, SOC Trace & Lockout (`applyHackingAttempt`)**: Scales operator skill through `scaleSkillValue()` (`js/settings.js`), tracks `progressPct` (`0 → 50%` Foothold → `100%` `admin_root`), escalates `alertPct` scaled by `HACK_MONITORING_TIERS[tier].alertGainMult` (triggering `lockoutActive = true` at `100%` when `lockoutRisk` is enabled), supports `cover_tracks` log scrubbing (`-24%` to `-38%` Alert), and integrates schema-validated **Gemini AI Target Autofill** (`queryGeminiForHacking()` in `js/ai-fill.js`).

---

## 4c. Electronic Security Bypass — Alarms, Sensors & CCTV (`js/security-bypass.js`)
* **Sensor Physics & Telemetry (`evaluateSecurityBypassScenario`)**: Evaluates 8 sensor classes (`pir_motion`, `dual_tech_mw`, `cctv_optical`, `cctv_thermal`, `mag_reed_contact`, `glass_break`, `laser_ir_beam`, `pressure_seismic`):
  * *Thermal & Motion:* Effective thermal delta $\Delta T = |T_{\text{eff}} - T_{\text{amb}}|$ (thermal/glass baffle compresses $\Delta T$ by `0.18×`) and angular crossing rate $\omega = (v_{\text{cross}} / R)\cdot(180/\pi)\;^\circ/\text{s}$; `dual_tech_mw` ignores thermal baffles on its microwave Doppler channel.
  * *CCTV Sweep Timing:* Crossing time $t_{\text{cross}} = W / v_{\text{cross}}$ vs. PTZ sweep gap $t_{\text{sweep}}$ (`sweepMarginSec`), ambient lighting/glare (`SEC_LIGHT_CONDITIONS`), and LWIR darkness immunity.
  * *Load & Acoustic/Beam:* Pressure-mat ratio $r_{\text{load}} = m_{\text{total}} / m_{\text{thresh}}$ (pulling live body + inventory kg via `buildSecurityBypassPullFromScene()`), dual-band glass-break dampening, and unmapped invisible beam penalties (`-18%` until `mappedRecon`).
* **Hard Electrical & Supervision Gates (`SEC_SUPERVISION_TIERS`, `SEC_BACKUP_POWER`)**: Blocks `video_loop_inject` on non-camera sensors or `encrypted_bus` without specialist decryption tooling; blocks `wiring_eol_bridge` on `single_eol`/`dual_eol_tamper` with bare improvised tools or on `encrypted_bus`; blocks mains `jam_power_cut` when `battery_ups` is fitted; penalizes RF jamming under `wireless_supervised` heartbeat jam-detection.
* **Staged Recon & Alarm Partition (`applySecurityBypassRoll`)**: Safe `recon_probe` (`0.15×` alarm risk, trips only on `>= 96`) sets `mappedRecon = true` (`+14%` bypass bonus). Failed bypass rolls partition into close-call aborts vs. `alarmTriggered = true` (`local_siren`, `silent_dispatch`, `mantrap_lockdown`), plus schema-validated **Gemini AI Security Device Autofill** (`queryGeminiForSecurityBypass()` in `js/ai-fill.js`).

---

## 5. Climbing, Rappelling, Rope Rigging & Fall Trauma (`js/climbing.js`)
* **Biomechanics, Surface Friction & Tool Gating (`evaluateClimbingScenario`)**: Combines total suspended mass ($m_{\text{total}} = m_{\text{body}} + m_{\text{kit}}$), operator Strength/Agility/Endurance and live fatigue/wounds, surface friction (`CLIMB_SURFACE_PRESETS`), moisture/icing (`CLIMB_CONDITION_PRESETS`), hold density (`CLIMB_HOLD_PRESETS`), wind sway, and footwear/tools (`CLIMB_FOOTWEAR_PRESETS`: requiring `iceCapable` crampons/tools on `glacier_ice` and penalizing bare hands or one-arm climbs). Computes effective load ratio against operator **Physique** lift capacity and climb/rappel pace in `m/s` vs `heightM`.
* **Belay Fall Factor, Anchor Pullout & Rope Rigging**: Evaluates `CLIMB_ROPE_PRESETS`, `CLIMB_BELAY_MODES` (`none_solo`, `top_rope`, `lead_pro`), and `ANCHOR_PRESETS` (`1.45x` redundant backup multiplier), computing potential drop distance, Fall Factor ($FF = h_{\text{fall}} / L_{\text{rope out}}$), peak arrest tension ($\text{kN}$) against dynamic/static stretch, and anchor safety factor (`pulloutMargin`), flagging `ropeShortfall` when `ropeLengthM < heightM`.
* **Rappel Capstan Control & Haul Mechanical Advantage**: Evaluates descenders (`RAPPEL_DEVICE_PRESETS`: `autostop_grigri`, `atc_fig8`, `munter`, `dulfersitz`, `fast_rope`) for hand-brake margin and friction heat (`buildRopeBurnWoundSpec`), plus haul mechanical advantage across `HAUL_RATIO_PRESETS` (`jumar_solo`, `direct_1_1`, `z_3_1`, `compound_5_1`) with pulley efficiency losses.
* **Fall Impact Physics & Medical Integration (`evaluateFallImpact`, `applyClimbingRoll`)**: Computes vertical impact speed $v = \sqrt{2 g h}$ (capped with air drag and breakfall reduction on a `direct_fall` or climbing/rappel failure), stopping distance and peak deceleration (`G`) against `LANDING_SURFACE_PRESETS` (`concrete_rock`, `soil_turf`, `mud_gravel`, `deep_snow_brush`, `shallow_water`, `deep_water`), generates a structured `woundSpec` (`Blunt Impact` / concussion / fracture or palm rope-burn) compatible with `applyWoundSpecToCombatant()` in `js/medical.js`, deducts aerobic exertion via `applyCombatantExertion()`, and supports schema-validated **Gemini AI Route Autofill** (`queryGeminiForClimbing()` in `js/ai-fill.js`).

---

## 6. Swimming, River Crossing & Cold-Water Survival (`js/swimming.js`)
* **Archimedes Buoyancy & Submerged Kit Density (`evaluateSwimmingScenario`)**: Balances resting body lift ($\approx 1.7\,\text{kgf}$) plus `SWIM_FLOTATION_PRESETS` (`none`, `fins_only`, `improvised_pack_float`, `lifejacket_pfd`, `tactical_lpu_inflatable`, `tether_belay_line`) against `carriedKg * sinkFrac` across `SWIM_KIT_DENSITY_PRESETS` (`cloth_light 0.18`, `mixed_tactical 0.48`, `heavy_armor_metals 0.76`), comparing negative buoyancy against `treadReserveKg` and supporting immediate mid-crossing `ditchHeavyKitInWater()`.
* **Vector River Crossing & Ford Hydrodynamic Stability**: Computes true ferry angle and downstream sweep (`downstreamDriftM`) from swim speed vs. `currentSpeedMs` across `SWIM_SEA_STATE_PRESETS`; in `river_ford`, compares fluid drag $\tfrac{1}{2}\rho A_{\text{sub}} C_d v_{\text{curr}}^2$ against submerged body normal weight $\mu_{\text{bed}} W_{\text{net}}$ (`SWIM_BED_PRESETS`) + safety tether anchorage.
* **Cold Shock Breath-Hold & Heat-Transfer Cooling (`stepCoreTempInWater`)**: Applies involuntary `< 15 °C` cold-shock reduction to **Physique** breath-hold (`25 + 6 * endurance`) buffered by suit thermal insulation (`SWIM_EXPOSURE_PRESETS`: `bare_swimwear`, `wet_bdu_uniform`, `wetsuit_3mm`, `wetsuit_7mm`, `drysuit_immersion`), and sub-steps conductive/convective core heat loss vs. shivering & stroke work (`SPECIFIC_HEAT_BODY = 3470 J/(kg·°C)`), predicting time to hand numbness, `< 35 °C`, `< 32 °C`, and `< 28 °C`.
* **Medical Exposure Transfer (`buildWaterExposureSpec`, `applyWaterExposureToCombatant`)**: Commits updated `coreTempC`, `wetnessPct`, anaerobic/aerobic exhaustion, cold-shock adrenaline, and near-drowning pulmonary aspiration (`buildAspirationWoundSpec()`) straight to `combatant.medical`, plus **Gemini AI Waterway Autofill** (`queryGeminiForWater()` in `js/ai-fill.js`).

---

## 6b. SCUBA, Free-Diving & Underwater Operations (`js/diving.js`)
* **Gas Laws (`evaluateDivingScenario`, `computeNdlMinutes`)**:
  * **Ambient Pressure & Gas Consumption (`Boyle`)**: $P_{\text{ATA}} = P_{\text{surf}}/1013.25 + d / (10.0\text{ salt} \mid 10.3\text{ fresh})$; open-circuit burn $\dot{V} = \text{SAC} \cdot P_{\text{ATA}} \cdot m_{\text{exert}} \cdot m_{\text{cold}}$ against cylinder volume (`L * bar`, `50 bar` reserve), vs. depth-independent metabolic $\text{O}_2$ burn + `180 min` scrubber cap on `combat_ccr`.
  * **Partial Pressures (`Dalton`)**: $\text{ppO}_2 = f_{\text{O}_2}\cdot P_{\text{ATA}}$ (hypoxia `< 0.16`, elevated `> 1.40`, acute CNS convulsion `>= 1.60 bar`); Equivalent Air/Narcotic Depth $\text{EAD}/\text{END} = ((f_{\text{N}_2}/0.79)P_{\text{ATA}} - 1)\cdot 10\text{ m}$ (narcosis skill penalty `-1.0 / -2.4 / -4.0` above `29 / 38 / 52 m`).
  * **Decompression & Barotrauma (`Henry` & `Boyle`)**: Interpolates Bühlmann-style `ndlMin` from `EAD`, accumulates omitted decompression stop risk + rapid ascent (`> 10 m/min`) + altitude factor into `dcsRiskPct`, evaluates trapped-gas lung expansion $P_{\text{ATA}} / P_{\text{surf}}$ for `barotraumaRiskPct`, and models apnea breath-hold margin & hyperventilation Shallow-Water Blackout in `free_dive`.
* **Medical & Hyperbaric Integration (`resolveDivingRoll`, `applyDivingOutcomeToCombatant`)**: Commits projected `coreTempC`, `wetnessPct`, aerobic/anaerobic exertion, `dcs_bends` condition (`js/conditions.js`, linked to `decompression_sickness` in `js/clinical-medicine.js`), Pulmonary Barotrauma/AGE pneumothorax wounds, or CNS $\text{O}_2$/blackout aspiration straight to `combatant.medical`, plus `queryGeminiForDiving()` in `js/ai-fill.js`.

---

## 6c. Parachuting, HALO/HAHO, BASE & Paragliding (`js/airborne.js`)
* **Wing Loading, Density & Glide Physics (`evaluateAirborneScenario`)**: Computes total suspended mass ($m_{\text{body}} + m_{\text{kit}} + m_{\text{rig}}$), wing loading $W_L = m_{\text{tot}} / A_{\text{canopy}}$ scaling sink & airspeed by $\sqrt{W_L / W_{L,\text{ref}}}$, altitude air density $\rho/\rho_0 = e^{-z/8500}$ (`freefallSinkMs = v0 / sqrt(rho/rho0)`), lapse cooling $T_{\text{exit}} = T_0 - 6.5(z/1000)$, hypoxia gating above `4,000 m` without $\text{O}_2$, multi-layer wind shear drift, glide reach (`km`), opening shock (`G`), and DZ `CEP95` (`±m`).
* **Reserve Altitude Gate & PLF Fall Trauma (`resolveAirborneRoll`, `applyAirborneOutcomeToCombatant`)**: Requires `openAltM >= 220 m` (and `mode.hasReserve`) for main cutaway + reserve recovery; converts touchdown speeds into equivalent drop height $h_{\text{eq}} = (v_z^2 + k\,v_h^2)/(2g)$ passed directly into `evaluateFallImpact()` (`js/climbing.js`) and `applyWoundSpecToCombatant()` (`js/medical.js`), plus `queryGeminiForAirborne()` in `js/ai-fill.js`.

---

## 6d. Animal Handling, Horsemanship & Mounted Control (`js/animal-handling.js`)
* **Startle Thresholds, Bloodstain Odor & Load Kinematics (`evaluateAnimalHandlingScenario`, `buildAnimalPullFromScene`)**: Pulls handler skill/agility/strength, carried kit weight, live `bloodstained` status (`resolveCombatantAppearance()`), and active linked mount mass/wounds (`getCombatantActiveMount()` in `js/movement.js`). Scales acoustic/sensory shock (`startlePenPct + preyExtraPen`) by species `startleMult / max(0.4, tr.noiseResist)`, adds bloodstain (`-12%` prey / `-8%` non-war predator), animal-wounded (`-22%`), rider+kit load overload (`> 20%` of mount mass, warning `> 22%`), lateral speed (`> 6 m/s`), and jump clearance ratio (`jumpHeightM / maxJumpM` + `< 5 m/s` refusal penalty) against saddle/tack seat security and footing.
* **Unhorsing Impact & Medical Dismount (`resolveAnimalHandlingRoll`, `applyAnimalOutcomeToCombatant`)**: Computes speed-coupled thrown-rider equivalent fall height $h_{\text{eq}} = \max(1.1,\ h_{\text{saddle}} + 0.28 v^2 / (2g) + 0.45 h_{\text{jump}})$ and delegates impact G-load & blunt trauma directly to `evaluateFallImpact()` (`js/climbing.js`). Committing via `applyAnimalOutcomeToCombatant()` clears `combatant.mountId = null`, forces `posture = 'Prone'`, clears `aimState`, and applies either unhorsing fall trauma or defensive hoof-kick / bite wounds via `applyWoundSpecToCombatant()` (`js/medical.js`), plus `queryGeminiForAnimalHandling()` in `js/ai-fill.js`.

---

## 7. EOD, Booby-Trap Disarming & Explosive Rigging (`js/eod.js`)
* **Trigger Compatibility, Tremor & Diagnostics (`evaluateEodScenario`)**: Enforces real mechanical/electrical constraints across `EOD_TRIGGER_PRESETS` (`pull_tripwire`, `tension_release` snap-on-cut, `pressure_plate`, `pressure_release`, `mercury_tilt`, `rcied_rf`, `timer_chemical`, `command_demolition`) and `EOD_METHOD_PRESETS` (`visual_probe`, `pin_bypass`, `wire_cutters`, `remote_hook_line`, `multimeter_shunt`, `ecm_jammer`, `water_disruptor`, `crimp_prime`). Combines operator HR tremor (`> 105 bpm`), `coreTempC` shivering (`< 36.2 °C`), PPE glove dexterity penalties (`EOD_PPE_PRESETS`), wire tension (`N`), slip tolerance (`mm`), and hidden secondary anti-handling discovery (`diagnosticPct`).
* **Blast Standoff, Misfire Trauma & Map Detonation (`buildEodExplosiveSpec`, `buildEodMisfireWoundSpec`)**: Delegates point-blank/standoff overpressure (`kPa`), Gurney fragment velocity (`m/s`), and BIP evacuation radii directly to `js/explosives.js` (`computeBlastOverpressureKpa`, `computeDetonationBlastRadii`, `computeGurneyVelocityMs`), attenuating lethal blast and close-range hand/arm trauma by `EOD_PPE_PRESETS` (`bomb_suit_shield` `0.28x` blast / `0.14x` frag), with live Tactical Map detonation and **Gemini AI Ordnance Autofill** (`queryGeminiForEod()` in `js/ai-fill.js`).

---

## 7b. Large-Scale Structural Demolition Engineering (`js/demolition.js`)
* **FM 5-250 / ATP 3-34.82 Charge Sizing (`evaluateDemolitionScenario`)**:
  * *Concrete / Masonry / Building Collapse:* $W_{\text{TNT}} = (3.28084\,R)^3 \cdot K_{\text{mat}} \cdot C_{\text{tamp}} \cdot 0.453592 \cdot N_{\text{pts}}$ across `DEMO_MATERIALS` (`K = 0.30–0.80`) and `DEMO_TAMPING` (`C_t = 1.0` stemmed borehole → `3.6` untamped surface), divided by `DEMO_EXPLOSIVES[exp].re` (`C-4 1.34`, `TNT 1.0`, `ANFO 0.78`, `Black Powder 0.40`).
  * *Structural Steel Cutting:* $W_{\text{TNT}} = K_{\text{steel}}\cdot(0.155\,A_{\text{cm}^2})\cdot 0.453592\cdot m_{\text{tamp}}\cdot m_{\text{LSC}}\cdot N_{\text{pts}}$ (`0.38×` for `lsc_copper` Munroe jet; hard-blocks `black_powder` on solid steel and penalizes low-VoD explosives `-26%`).
  * *Timber Pilings & Masts:* External $D_{\text{in}}^2/40$ lb vs. internal borehole $D_{\text{in}}^2/250$ lb (`6.25×` less explosive).
* **Blast Radii, MSD, Collapse Footprint & Execution (`resolveDemolitionRoll`, `buildDemolitionBlastWoundSpec`, `applyDemolitionOutcomeToCombatant`)**: Binary-searches `computeBlastOverpressureKpa()` (`js/explosives.js`) up to `1,800 m` for `140 / 35 / 7 kPa` radii (honoring live atmospheric pressure / vacuum), computes FM 5-250 missile MSD ($85\,W_{\text{TNT}}^{1/3}$ open vs. $22\,W_{\text{TNT}}^{1/3}$ behind cover), evaluates structural collapse debris radius ($H \cdot m_{\text{pattern}} + 1.8 W_{\text{TNT}}^{1/3}$ with millisecond delay-cap sequencing enforcement for `implosion_sequenced`), and resolves `d100` into `textbook_drop`, `clean_drop`, `partial_damage`, `misfire_dud`, or `premature_blast` with Medical trauma & Tactical Map detonation hooks, plus `queryGeminiForDemolition()` in `js/ai-fill.js`.

---

## 7c. Zero-G EVA & Hull Breach Repair (`js/eva.js`)
* **Orbital Mechanics & Sonic Decompression (`evaluateEvaScenario`, `buildEvaPullFromScene`)**:
  * *Thruster $\Delta v$ & Spin Arrest:* Computes transfer burn $\Delta v_{\text{trans}} = 2(d/t) + v_{\text{rel}}$ and spin-arrest $\Delta v_{\text{spin}} = (I\omega)/(m_{\text{tot}} r_{\text{thr}})$ ($I = \frac{1}{12}m_{\text{tot}} L^2$, $r_{\text{thr}} = 0.35\;\text{m}$) against `deltaVBudgetMs` (`-42%` when propellant exhausted untethered; vestibular tumble penalty `>= 15 RPM` / `>= 60 RPM`).
  * *Sonic Choked-Flow Decompression:* Models $P(t) = P_0 e^{-t/\tau}$ with $\tau = V / (C_d A c^*)$ ($C_d = 0.65$, $c^* = 235.6\;\text{m/s}$), exact hypoxia ($t_{250} = \tau\ln(P_0/250)$) and Armstrong limit ($t_{62.5} = \tau\ln(P_0/62.5)$) windows, and breach suction force $F_{\text{suct}} = P_0 A$.
  * *Spacesuit $\text{O}_2$ & $\text{CO}_2$ Scrubber:* Scales suit endurance across `EVA_SUIT_PRESETS` and `EVA_EXERTION_LEVELS` (`0.6×–2.6×` burn), flagging `o2Depleted` and `co2Toxicity`.
* **Resolution & Vacuum Ebullism Integration (`resolveEvaRoll`, `applyEvaOutcomeToCombatant`)**: Resolves `d100` into `textbook_eva`, `clean_ops`, `partial_snag`, or `critical_eva_emergency`, committing exertion fatigue, thermal drift, hypercapnia, `vacuum_ebullism` (`js/conditions.js`), `hypoxiaPoisonLoad`, `pneumoSeverity`, or Zero-G hull-collision blunt trauma straight onto `combatant.medical`, plus `queryGeminiForEva()` in `js/ai-fill.js`.

---

## 8. Mechanical, Ballistic & Explosive Breaching (`js/breaching.js`) & Dynamic Cover (`js/cover-damage.js`)
* **Door Swing Mechanics, Method Gates & Energy Budgets (`evaluateBreachingScenario`, `computeBarrierStrengthJ`)**: Derives structural shear budgets from `COVER_MATERIALS[material]` (`ryieldMpa`), `thicknessMm`, and `OBS_LOCK_PRESETS` (`none`, `latch`, `deadbolt`, `security_3pt`, `barricaded`). Enforces real *Inswing* vs. *Outswing* (`ramMult = 0.22`) frame-stop blocks against battering rams while supporting `halligan_pry`, `bolt_cutters`, `shotgun_frangible` (`45°` standoff vs. perpendicular spall risk), and water-tamped linear charges (`det_cord_strip`, `water_impulse_charge` `2.1x` boost), plus stack blast evaluation via `computeBlastOverpressureKpa()` (`js/explosives.js`), back-spall/blast trauma via `buildBreachTraumaSpec()`, and **Gemini AI Barrier Autofill** (`queryGeminiForBreaching()` in `js/ai-fill.js`).
* **Unified Dynamic / Destroyable Cover (`js/cover-damage.js`)**: Adds persistent `obsKind` (`wall`/`door`), `doorSwing`, `lockState`, `integrityPct` (`0–100%`), `doorOpen`, `breached`, and localized `breachGaps` (`[t0, t1]` openings) onto `db.map.obstacles[]`. Enforced uniformly across `intersectObstacleRay()` (`js/map/geometry.js`), movement (`js/movement.js`), blast diffraction & grenade bounce (`js/explosives.js`), and downwind smoke blocking (`js/visibility.js`), updating dynamically from Breaching actions, gunfire energy wear (`applyBallisticDamageToObstacle`), and explosive detonations (`applyBlastDamageToObstacles`).

---

## 9. Field Tracking & Bleed Trails (`js/tracking.js`)
* **Bearing Pressure & Plasticity (`computeGroundPressureKpa`, `evaluateTrackingScenario`)**: Evaluates $P_{\text{ground}} = (m_{\text{body}}+m_{\text{kit}})\,g\,f_{\text{gait}} / (1000\,A_{\text{contact}})\;\text{kPa}$ against `TRACKING_SUBSTRATE_PRESETS` shear/bearing thresholds (`14–5000 kPa`), deriving impression depth (`mm`) vs. transfer-only sign on rock/asphalt.
* **Weathering & Bleed Clotting Kinetics**: Applies exponential survival $\exp(-\lambda\,t)$ driven by wind speed ($v_{\text{wind}}^{1.45}$), precipitation wash, and traffic disturbance alongside bleed volume-loss prognosis (`bleedRateMlSec * elapsedSeconds`), temperature/humidity droplet drying/oxidation, raking-light relief bonuses, counter-tracking skill penalties, and `applyTrackingRoll()`, plus `queryGeminiForTracking()`.

---

## 10. Crime-Scene Forensics & PMI Reconstruction (`js/forensics.js`)
* **Post-Mortem Interval (`evaluatePmiBiology`)**: Uses a plateau-shifted Henssge exponential cooling model scaled by `FORENSIC_CLOTHING_PRESETS` and convective wind degradation paired with **Rigor Mortis** and **Livor Mortis** stages (`estCoreTempC`, `rigorStage`, `livorStage`).
* **Spatter Trigonometry, GSR & Scene Staging (`evaluateForensicsScenario`)**: Computes ellipse impact ratio $\sin\theta = W/L$, firearm discharge range tiers (`FORENSIC_GSR_PRESETS`), extractor/brass dispersion (`FORENSIC_BRASS_PRESETS`), scene time/kit curves (`FORENSIC_KIT_PRESETS`), deliberate staging deception penalties, and two-tier reconstruction rolls (`applyForensicsRoll()`), plus `queryGeminiForForensics()`.

---

## 10b. Clinical Medicine, Trauma Surgery & Skill-Gated Field First Aid (`js/clinical-medicine.js`)
* **Field First Aid Skill Checks (`evaluateFieldTreatmentCheck`, `resolveFieldTreatmentRoll`)**: Maps every treatment in `TREATMENT_CATALOG` to baseline procedure difficulty (`1.8–5.8`), `selfAidPenPct`, `cannotSelfApply` (`cprDefib`), and kit multipliers (`FIELD_KIT_TIERS`), plus collapsed-vein IV penalties in ATLS Class III/IV shock. Resolves `roll <= chancePct` (`quality = 1.0`), `chancePct < roll <= chancePct + 18` (`quality = 0.55`, scaled inside `recomputeVitalsSnapshot()` and `stepCombatantPhysiology()` via `med.treatmentQuality`), and invasive critical fails (`>= 96`).
* **Aid Station, Hospital Surgery & Internal Medicine (`evaluateClinicalScenario`, `resolveClinicalProcedureRoll`, `applyClinicalOutcomeToCombatant`)**: Supports both `mode: 'trauma'` (10 surgical procedures in `CLINICAL_PROCEDURES` against facility sterility, anesthesia, blood support, antibiotics, team size, **Medical Era**, **Lethal Triad**, and unwashed/bloodstained skin-prep `postOpSepsisPct` elevation, scrubbing `bloodstained = false` and `hygienePct >= 75` upon clinical completion) and `mode: 'disease'` (16 profiles in `CLINICAL_DISEASE_PROFILES` linked to `CONDITION_CATALOG` in `js/conditions.js`, evaluating pharmacological match across `CLINICAL_THERAPY_TIERS`, `CLINICAL_DIAGNOSTIC_TIERS`, onset delay, dehydration, radiation Gy, untreated vs. treated mortality, and contagion advisories), committing repairs, condition cures/downgrades, antidote reversal, rehydration, or complications straight back to `combatant.medical`, plus dual-mode `queryGeminiForClinical()` in `js/ai-fill.js`.

---

## 11. Fire-Starting, Combustion & Smoke Signaling (`js/firestarting.js`)
* **Ignition & Wind Physics (`evaluateFirestartingScenario`)**: Combines effective fuel moisture (`effMoisturePct` scaled by `splitHeartwood` `0.64×` and accelerants), wind stoking (`0.8–3.6 m/s`) vs. blowout chill, solar blocking, cold-hand dexterity loss (`< 35 °C`), altitude boiling temperature ($T_{\text{boil}} \approx 100 + 28.5\ln(P/1013.25)$), and staged `applyFirestartingRoll()` ember-to-flame progression with friction exertion cost.
* **Signatures & Hearth Warming (`applyFireWarmthToCombatants`)**: Outputs daytime smoke plume height/tilt/visibility (`km`), night flame glow (`unaidedM`, `nvgM`), LWIR detection (`irDetectKm` masked by `dakota_hole` & forest canopy), and downwind scent reach (`scentDownwindM`), then feeds `shelterHeatW` cleanly into single-source `stepThermalBalanceSec()` (`js/medical.js`), plus `queryGeminiForFirestarting()`.

---

## 12. Hunting, Snaring & Trapping (`js/hunting.js`)
* **Scent Cone, Lethality & Traplines (`evaluateHuntingScenario`)**: Models downwind scent reach (`scentReachM`) across `HUNT_WIND_ANGLE_PRESETS` and `SCENT_PROFILE_PRESETS` (`0.45×–1.75×`, auto-derived from hunter hygiene/bloodstains), ground-noise stalk vs. zero-motion stand ambush, `Broadhead` bleeding equivalence vs. ballistic shock KE and small-game overkill meat loss (`meatLossFrac`), and multi-trap binomial catch odds ($1 - (1-p)^N$) with quarry size-class trapping gates (`trapSizeBlocked`).
* **Butcher Yield & Spoilage (`applyHuntingRoll`)**: Converts harvested `liveMassKg * edibleFrac` into edible weight (`kg`), total `kcal`, 300 g cooked portion reference (`kcal`, `waterMl`), exponential temperature spoilage windows (`rawSafeHours`), and smoked shelf-life (`smokedShelfDays`), plus `queryGeminiForHunting()`.

---

## 13. Fishing & Aquatic Trapping (`js/fishing.js`)
* **Ectotherm Activity, Flow & Tackle Physics (`evaluateFishingScenario`)**: Models cold-blooded `waterTempC` metabolism drops (`< 6 °C` torpid strikes, `> 23 °C` warm low-$O_2$), pre-storm barometric boost (`pressureHpa <= 1004`), method-specific turbidity optics (`hand_spear` Snell sight-loss vs. muddy trap/hook cover), flow gates (`stone_weir` requiring `>= 0.25 m/s` vs. flood washout), funnel trap size-class limits (`small` only), and fight-force vs. `lineRatingKg` snap risk (`snapRiskPct`).
* **Fillet Yield, Calorie Efficiency & Spoilage (`applyFishingRoll`)**: Outputs expected `expectedNetKcalHr` net of method labor `effortKcalHr`, edible fillet weight (`perCatchEdibleKg`), **300 g** cooked portion reference (`kcal`, `waterMl`), exponential fish spoilage (`rawSafeHours` with `3.5×` cool-water live stringer extension), and `queryGeminiForFishing()`.

---

## 14. Gathering, Botanical ID & Food Preservation (`js/gathering.js`)
* **Biome/Season Yield & Lookalike Toxicology (`evaluateGatheringScenario`)**: Evaluates seasonal crop density multipliers (`richnessBySeason`), frozen soil root digging penalties, net `expectedNetKcalHr` comparing greens hydration vs. mast nut calorie surplus, independent **Find % × Botanical ID Clean %** gating (`applyGatheringRoll`) against hemlock/amatoxin lookalikes, and `needsLeaching` / `needsBoil` detox warnings.
* **Vapor-Drive Drying, Salting & Rancidity (`preserve_food` mode)**: Models ambient temperature/RH/wind evaporative drive, humidity excess mold & fly-blow spoilage (`rawSpoilLossPct`), smoke/snow-cache prerequisite blocks, raw-to-dried shrinkage (`finishedWeightKg`, `savedWeightKg`), salt mass consumption (`saltNeededKg`), fat-oxidation shelf life (`shelfLifeDays`), and `queryGeminiForGathering()`.

---

## 15. Water Sourcing & Purification (`js/water-sourcing.js`)
* **Hydrology, Altitude Boiling & Sweat Balance (`evaluateWaterSourcingScenario`)**: Computes rainfall collector capture (`rainMmHr × area × 0.88`), latent-fusion snow/ice melt fuel load (`fuelWoodKg`), barometric boiling temp ($T_{\text{boil}} \approx 100 + 28.5\ln(P/1013.25)$), and `netHydrationGainMl = yieldMl - sweatSpentMl` during desert still/seep digging.
* **Pathogen, Virus, Salt & Freeze-Crack Gates (`applyWaterSourcingRoll`)**: Separates bacterial/protozoal filtration from `0.1 µm` enteric virus penetration (`viralClearPct`), turbidity clogging (`clogRiskPct`), wet-frozen fiber failure (`freezeDamagedFilter`), salinity osmotic blocks (`isSaline` vs. `condenser_still`), and `queryGeminiForWaterSourcing()`.

---

## 16. Shelter Construction & Thermoregulation (`js/shelter.js`)
* **Envelope R-Value, Conduction & Overnight Rest (`evaluateShelterScenario`)**: Combines wall shielding (`windShield`, `rainBlock`, `sunShield`, `rWall`) with ground conduction drain (`groundLossW`), NOAA windchill equivalents, warm-slush snow-cave collapse blocks, tight-cavity fire CO alerts, heavy winter exertion sweating alerts, and an 8-hour stepped simulation across `stepThermalBalanceSec()`.
* **Build Pitch & Direct Medical Thermal Integration (`applyShelterBuildRoll`, `applyShelterToCombatants`)**: Supports `d100` shelter craftsmanship (`1.12×` expert vs. `0.72×` drafty leak) and applies shelter interior temperature, air movement, fire radiation, or leaky rain wetting onto combatants' single-source `coreTempC`, `wetnessPct`, and `frostbitePct`, plus `queryGeminiForShelter()`.

---

## 17. Land Navigation & Orienteering (`js/navigation.js`)
* **Magnetic Drift, Naismith Time & CEP95 (`evaluateNavigationScenario`)**: Computes Naismith climb addition (`elevationGainM / 600` hours), systematic lateral drift ($D \cdot \sin(\text{biasDeg})$) from unadjusted `declinationDeg` and iron anomalies, terrain/whiteout/sleep-deprived angular scatter (`randomDeg`), `cep95M`, and GNSS health checks (`gpsJammed`, `canopyMultipath >= 0.75`, `airTempC <= -24`).
* **Course Resolution (`applyNavigationRoll`)**: Resolves `d100 <= navSuccessPct` clean objective hits (with resection & linear handrail aiming-off bonuses) versus signed left/right miss distances (`expectedLateralMissM`) and recovery box-search time (`+0.5–4.5h`), plus `queryGeminiForNavigation()`.

---

## 18. Salvage, Butchery Materials, Cooking, Repair & Crafting (`js/crafting.js`)
* **Mode-Switched Workshop & Physics Gates (`evaluateCraftingScenario`)**: Evaluates 4-tier tooling gates (`bare_improvised` through `workshop_bench`), carcass byproduct tables (`carcass_small`, `carcass_deer`, `carcass_heavy`), urban/vehicle salvage rates & tetanus/acid hazards, cooking caloric bioavailability (`bioGainPct`) + wet river-rock shrapnel risk (`porosityRisk`), permanent vs. jury-rig stress failure probabilities (`rebreakOrHazardPct`), and coal-heat/green-wood/ordnance misfire crafting gates (`applyCraftingRoll()`), plus `queryGeminiForCrafting()`.

---

## 19. Negotiation & Bargaining (`js/negotiation.js`)
* **BATNA/ZOPA Bounds & Leverage Math (`evaluateNegotiationScenario`)**: Maps `ourWalkLimit` vs. `effTheirLimit` (shifted by `sweetenerValue` under `integrative_bundle`) across `lower_better` and `higher_better` goals to compute ZOPA width/impasse gaps (`zopaSpan`), leverage-weighted equilibrium (`estEquilibrium`), extreme-anchor outrage penalties, and `walkAwayRiskPct`.
* **Diminishing Concessions & Patience Curve (`applyNegotiationRound`, `acceptTheirCurrentOffer`)**: Steps `theirCurrentOffer` and `ourCurrentOffer` inside `[zopaLow, zopaHigh]`, tracks cumulative `patiencePct` exhaustion (`walked` state) vs. surplus capture (`surplusCapturedPct`), plus `queryGeminiForNegotiation()`.

---

## 20. Deception, Bluffing & Social Engineering (`js/deception.js`)
* **Scrutiny, Prop Traps & Lighting Masking (`evaluateDeceptionScenario`)**: Models `DECEP_SCRUTINY_TIERS` modifiers and `cogDecayMult`, detects `forged_paper × live_radio_db` exposure clashes (`-28%`), scales visual tell penalties by `0.40×` under `poorLightCover`, and integrates cumulative working-memory drift (`cogPenalty`) above `35%` cognitive load.
* **Staged Probe Progression (`applyDeceptionRound`)**: Updates `cogLoadPct` and `coverIntegrityPct` on `d100` checks, separating Truth-Default borderline **Probing Follow-Ups** from critical **Cover Blown** collapses and **Cover Sold** passes, plus `queryGeminiForDeception()`.

---

## 20b. Disguise, Impersonation & Document Forgery (`js/forgery.js`)
* **Visual Acuity Seam Resolution & Vocal Drift (`mode: 'disguise'`)**: Computes angular flaw size $\theta_{\text{arcmin}} = (\text{seamMm} / (1000\,d))\cdot 3437.75$ against lighting-scaled human foveal acuity (`1.0–4.2′`), penalizing close-range bright inspection while hiding flaws beyond resolution limits. Models vocal mimicry drift (`sqrt(dialogueMin) * 5.2 * fam.vocalRate`), inspector familiarity, and hygiene/bloodstain mismatch pulled via `resolveCombatantAppearance()`.
* **Multi-Era Document Forensics (`mode: 'document_forgery'`)**: Evaluates substrate/ink/seal/UV/intaglio/chip tiers (`FORG_DOC_TYPES`) against `FORG_WORKSHOP_TIERS` rank gaps and `FORG_INSPECTION_TIERS`, capping unsigned cryptographic chips (`cryptoChip && checksCrypto && !hasAuthenticBlank`) at `<= 6%`. Two-step resolution (`rollForgeryCraftPrep()` → `craftedQualityPct`, `rollForgeryInspection()` → `passed` / `probing` / `exposed`), plus `queryGeminiForForgery()` in `js/ai-fill.js`.

---

## 21. Intimidation, Coercion & Tactical Surrender (`js/coercion.js`)
* **Force Ratio, Credibility & Non-Compliance Partition (`evaluateCoercionScenario`, `applyCoercionRoll`)**: Combines `log2(ourCount / theirCount)` leverage, weapon posture credibility, lunge-range distance decay, morale resistance, compliance cost, and escape-route options (`clear_exit` vs. `cornered_trapped`), splitting non-compliant `100 - complyPct` mass dynamically into `flightPct` vs. `fightBackPct`, plus `queryGeminiForCoercion()`.

---

## 22. Interrogation & Intelligence Elicitation (`js/interrogation.js`)
* **Erosion vs. Distortion (`evaluateInterrogationScenario`, `applyInterrogationRound`)**: Computes session `breakTalkPct` (boosted by `resistancePct` erosion, `subjectSoiledDeprived` `+8%`, and SUE `solid_dossier` proof) separately from conditional `trueIntelPct` (penalized by `harsh_coercion` × `uninformedFabricationRisk` and `subjectSoiledDeprived` `-10%`), resolving dual `Break` + `Truth` `d100` rolls into **Verified True Intel** vs. **False Confession / Bad Intel**, plus `queryGeminiForInterrogation()`.

---

## 23. Personal Hygiene, Clothing Style, Appearance & Scent Engine (`js/appearance.js`)
* **Single-Source Presentation & Derivation**: Stores `outfitStyle` (`OUTFIT_STYLE_PRESETS`) and `appearanceTrait` (`APPEARANCE_TRAIT_PRESETS`) on each combatant alongside live `medical.survival.hygienePct` (`0–100%`) and `bloodstained`. `resolveCombatantAppearance()` classifies live cleanliness (`HYGIENE_TIERS` with `hygieneSepsisMult` `1.0–1.45×`), while `deriveDeceptionPresentation()`, `deriveNegotiationPresentation()`, `deriveCoercionPresence()`, and `deriveScentProfile()` auto-populate attire/presence/odor selectors when pulling an operator into Deception, Negotiation, Coercion, Interrogation, Hunting, or Stealth/Detection.

---
[← Medical & Visibility](medical-and-visibility.md) · [Technical Index](../../TECHNICAL.md)
