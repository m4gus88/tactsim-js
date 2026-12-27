# Persistent Medical Physiology, Amputation & Visibility Optics

> **GM Guide:** [Medical, Burns, Visibility & Animals](../guides/medical-and-environment.md) · [Technical Index](../../TECHNICAL.md)

---

## 1. Wound Extraction & Roll-Under Incapacitation (`js/medical.js`)
When wounds are committed to `char.medical` (`buildWoundSpecFromOutcome`, `resolveIncapacitationRoll`), each hit/blast separates:
* **Compartmentalized Bleed Rates (`mL/s`)**: Extremity arteries/soft-tissue (`bleedExtremityMlSec`), junctional/neck/torso packable bleed (`bleedPackableMlSec`), and internal cavity bleed (`bleedInternalMlSec`: Heart `28–66 mL/s`, Liver `5.5–14 mL/s`, Lung `2–5 mL/s`, Viscera `1.5–4.5 mL/s`).
* **Threshold Decomposition, Cumulative Shock & Knockdown**: Separates `unconsciousPct` (CNS, cardiac collapse, severe blast/hypoxia shock) from full `incapPct` (spinal paralysis, weight-bearing leg/pelvis fracture `Prone` lock, arm trauma, and temporary `stunDurationSec` `4–28 s`), stacking `cumulIncapAdd` (`+48%` cap), `cumulUnconAdd` (`+42%` cap), and `cumulKdAdd` (`+30%` cap) from prior pain, concussion, blood loss, and wound count inside `applyWoundSpecToCombatant()`. A separate `d100 <= effectiveKdPct` Knockdown roll forces standing/crouched victims `Prone` and clears active aim/melee preps.
* **Global Realism Settings Scaling, Medical Era Ceilings & Wound Sepsis (`js/settings.js`, `js/survival.js`)**: `bleedRateMlSec` multiplies by `bleedRateScale`, pain/concussion/stun/incap & capability penalties scale with `woundEffectsScale`, mortality rates & fatal blood-loss (`0.52 / m_dead^0.35`) / anoxia (`180 / sqrt(m_dead)`) thresholds scale with `woundDeadliness`, IV/clot/decay/first-aid efficacy scale with `medicalCareScale`, and chemical/electric/radiation/burn loads scale with `hazardSeverityScale` (all `1.00×` identity by default). `applyMedicalEraSurvivalCap()` constrains Aid Station / Hospital ceilings and `TREATMENT_CATALOG` filters future treatments by `medicalEra` (adding `naniteGel` & `stasisBag` in `scifi`), while `stepCombatantSurvivalHours()` accumulates contamination- & era-scaled `infectionProgress` toward `wound_sepsis` (`js/conditions.js`).
* **Standard TTRPG `d100` Roll-Under (`1..100`)**:
  * Lethal CNS hits with `roll <= max(25, round(0.5 * unconsciousPct))` → **`dead`** (KIA).
  * `roll <= unconsciousPct` → **`unconscious`** (forces `Prone`, clears `actionQueue`).
  * `roll <= incapPct` → structural/stunned (`Paralyzed`, `Downed / Forced Prone`, `Stunned & Arm Disabled`, or `Stunned N s`).
  * `roll > incapPct` → resists acute incapacitation (`conscious`), carrying live physiological & capability penalties forward.

---

## 2. Coupled Cardiovascular & Respiratory Clock Model (`stepCombatantPhysiology`)
Sub-stepped at $h \le 0.5\text{ s}$ across each `advanceClock` step:
* **Blood Volume, Partial Field Care & ATLS Shock Classes I–IV**: Baseline $V_{\max} = 70\cdot m_{\text{kg}}\text{ mL}$. Bleed scales with pressure $(0.45 + 0.55 \cdot \text{clamp}(\text{MAP}/75, 0, 1.15))$, minus treatments (`Tourniquet`: extremity bleed `0.05x`; `Hemostatic Packing`: packable bleed `0.38x`; `IV Resuscitation`: `+14 mL/s` fluid replacement). Skill-gated field treatments (`js/clinical-medicine.js`) store `med.treatmentQuality[key]` (`1.0` full vs. `0.55` partial placement) interpolating hemorrhage, pneumothorax, IV, and O2 efficacy smoothly, while bleeding wounds (`>= 0.3 mL/s`) set `survival.bloodstained = true` and drop `survival.hygienePct` (cleared via `deconWash` or clinical prep).
* **HR & Blood Pressure (`HR`, `SBP/DBP`, `MAP`)**: Piecewise ATLS compensation curves (`Class I < 15%`, `Class II 15–30%`, `Class III 30–42%`, `Class IV > 42%` pre-terminal bradycardia) boosted by `painLoad` / `concussionLoad` stress and degraded up to `-85%` SBP/DBP by cardiac damage (`cardiacDamage`).
* **Oxygenation (`SpO2 %`) & Cerebral Delivery (`cerebralDO2Pct`)**:
  $$\text{SpO}_2 = \text{clamp}\bigl(98 - 34 \cdot p_{\text{pneumo,eff}} + 8\cdot \mathbb{1}_{\text{O}_2} - 0.25\max(0, 70 - \text{MAP}) - 1.4\max(0, 33.5 - T_{\text{core}}),\; 42,\; 100\bigr)$$
  where `chestSeal` drops pneumothorax severity to `0.35x` (untreated pneumothorax worsens at `+0.0025/s`). Cerebral $DO_2 \propto (\text{MAP}/93)(\text{SpO}_2/98)(0.35 + 0.65 f_{\text{blood}}) \cdot m_{\text{cold}}$ triggers **dynamic unconsciousness** below `52%` ($< 55\text{ mmHg}$ MAP, $< 75\%\text{ SpO}_2$, $T_{\text{core}} < 30.5\,^\circ\text{C}$, or $> 41.2\,^\circ\text{C}$), and death (`dead`) at $\ge 52\%$ blood loss, $\text{MAP} \le 26$, `180 s` cumulative severe anoxia, $T_{\text{core}} < 26.0\,^\circ\text{C}$ without warming, or $\ge 42.6\,^\circ\text{C}$.
* **Core Temperature, Wetness & Rewarming (`stepThermalBalanceSec`)**: Single-source heat balance shared between `stepCombatantPhysiology()` (`0.1 s` combat sprints, heavy armor evaporative block, stationary rain/windchill) and `stepCombatantSurvivalHours()` (`0.25 h` campaign ticks). Combines BMR (`~85 W`) + action/shivering heat (`0–420 W`) against convective/radiative cooling through wet-degraded clothing insulation ($I_{\text{cl,eff}}$) and vapor-permeability-limited sweat evaporation ($\text{RH}, v_{\text{wind}}$). Drives shivering/heatstroke sway, bradycardia/coagulopathy (`< 35 °C`), unconsciousness (`< 30.5 °C` / `> 41.2 °C`), and arrest (`< 26.0 °C` / `>= 42.6 °C`).

---

## 3. Campaign Survival, Metabolism, Hydration & Sleep (`js/survival.js`)
* **Caloric Reserve & Catabolism**: Tracks `kcalReserve` (`0–2600 kcal`) against activity BMR multipliers (`0.95x–3.50x`) + cold shivering load; exhausted reserves accumulate `kcalDeficitTotal` and catabolize human body mass at `7700 kcal/kg`, imposing Strength, Speed, and Fatigue penalties.
* **Dehydration (`dehydrationPct`)**: Combines basal insensible water loss (`52 mL/h` scaled by mass) and heat/work/armor sweat loss (`up to ~1.2 L/h`), increasing resting HR, lowering BP, amplifying aerobic fatigue, causing unconsciousness at `>= 11.5%` and death at `>= 14.2%`.
* **Sleep Deprivation, Frostbite & Personal Hygiene**: Accumulates `awakeHours` and `sleepDebtHours` (degrading `effectiveSkill`, reaction time, sway, and triggering microsleep collapse at `78h` awake); `stepCombatantSurvivalHours()` also integrates windchill `frostbitePct` (`< -2 °C`), advances stabilized `wounds[].healProgressDays` during `>= 8h` rest (`healWoundsOnRest`), decays `survival.hygienePct` across exertion/heat/armor, and multiplies delayed `wound_sepsis` accumulation by `hygieneSepsisMult` (`1.0×` clean → `1.45×` filthy/bloodstained; restored to `100%` via `washAndGroomCombatant()`).
* **Food/Drink Intake & Nutrition Lookup**: `applyNutritionIntakeToCombatant()` restores `kcalReserve` & rehydrates `dehydrationPct` by mass water volume, with minor warming/cooling for hot/cold drinks, fed by `FOOD_DRINK_PRESETS`, custom inputs, or `queryGeminiForNutrition()` (`js/ai-fill.js`).

---

## 3a. Preexisting Conditions, Pharmacokinetics & Chronic Afflictions (`js/conditions.js`)
* **Catalog & Severity Scaling (`CONDITION_CATALOG`, `CONDITION_SEVERITIES`)**: 13 structured condition archetypes scaled across `mild` (`0.65x`), `moderate` (`1.0x`), and `severe` (`1.50x`), covering alcohol/hangover (`alcohol_intox` at `0.06% / 0.13% / 0.22%` BAC with `+0.35` cold vasodilation factor & `+45 mL/h` dehydration), pharmacology (`opioid_morphine` `0.30x` analgesia mask & `-5% SpO2` / `-8 mmHg` BP, `stimulant_amphet` with `14h` sleep masking & `+28 bpm` HR, `sedative_benzo`, `hallucinogen_cannabis`), acute illness (`fever_infection` `+1.8 °C` severity-scaled core-temp shift & `+75 mL/h` fluid loss, `dysentery_gi` `+145 mL/h` fluid loss, `migraine_vertigo`), and chronic states (`asthma_copd` `-4%` base / `-6%` extra `SpO2` under `aerobicFatiguePct >= 45` or smoke, `chronic_pain_injury`, `withdrawal_shakes`).
* **Unified Clock & Survival Wear-Off (`stepConditionsOverHours`)**: Temporary conditions count down `remainingHours` inside both `stepCombatantPhysiology()` (`dtSec / 3600` on the Encounter Clock) and `stepCombatantSurvivalHour()` (`dtHours` campaign ticks), while `isChronic: true` conditions persist until removed by the GM. Expired `stimulant_amphet` transitions automatically into `stimulant_crash` (`2.5h` duration).
* **Isolation of Reset Controls**: `resetCombatantMedical()` clears combat wounds, burns, blood loss, and shock while preserving preexisting `conditions`; `clearCombatantConditions()` handles condition removal separately. `computeConditionsAggregate()` feeds HR/BP/`SpO2`, pain masking (`painMaskMult`), `sleepMaskHours`, Strength/Agility/Speed multipliers, Marksmanship/Melee/Throw/Skill penalties, `+Sway`, and `+React` delay directly into `recomputeVitalsSnapshot()` and `computeEffectiveCapabilities()`.

---

## 3b. Environmental Hazards, Toxicology & Field Decon (`js/hazards.js`)
* **Chemical & Corrosive Kinetics (`evaluateChemicalExposure`)**: Models square-root coagulation necrosis ($\propto k C \sqrt{t}$) for strong mineral acids ($\text{H}_2\text{SO}_4, \text{HCl}$) vs. linear liquefaction/deep-tissue kinetics ($\propto k C t$) for alkalis ($\text{NaOH}$), **White Phosphorus**, **Mustard**, and **Hydrofluoric Acid ($\text{HF}$)** (which injects `cardiacLoad` hypocalcemic toxicity), gated by `ppeGear.chemAtten`. Active unwashed chemical contamination persists inside `med.activeHazards[]` across Encounter Clock steps until removed via **`deconWash` (`decontaminateCombatant`)**.
* **Ohm's Law & IEC 60479-1 Electrocution (`evaluateElectricShock`)**: Evaluates $I_{\text{mA}} = (V_{\text{eff}} / Z_{\text{total}}) \cdot 1000$ combining pathway resistance, dielectric skin puncture ($\ge 450\text{–}1000\text{ V}$), wet skin / pool immersion impedance reduction (`med.wetnessPct`), and `ppeGear.elecInsulOhm`. Derives let-go tetanic lock ($\ge 12\text{ mA AC equiv.}$), respiratory lock ($\ge 30\text{ mA}$), VFib arrest probability ($I \sqrt{t} \ge 65$), internal $I^2 R t$ heating, and secondary Arc Flash burns ($\ge 480\text{ V}$). Reversed via **`cprDefib`** treatment.
* **Radiation Attenuation & ARS (`computeRadiationCoverAttenuation`, `applyRadiationDoseToCombatant`)**: Computes $\dot{D}(r) = \dot{D}_{1\text{m}} / \max(0.25, r^2)$ attenuated through intersected `high`/`medium` cover obstacles using material Half-Value Layers (`GAMMA_HVL_MM`), accumulating `med.radiationDoseGy` and triggering Prodromal (`0.7–2 Gy`), Hematopoietic (`2–6 Gy`), GI (`6–10 Gy`), and CNS (`> 10 Gy`) syndromes in `js/conditions.js`.
* **Haber's Law Gas Plumes, Vacuum Decompression & Hazard Map Stepping (`stepCombatantEnvironmentalHazards`)**: Evaluates `acid_pool`, `electrified_water` ($1/r$ step voltage), `rad_hotspot`, `cryo_spill`, `bio_sludge` terrain zones and wind-advected toxic `smokeClouds[]` (`riot_cs`, `choking_cl2`, `asphyx_co`, `nerve_sarin`, `nerve_vx`) gated by `gasPen`/`eyeSeal` into `nerveToxLoad` (treated by **`atropineOxime`**), `hypoxiaPoisonLoad` (`cerebralDO2Pct` reduction), `pneumoSeverity`, and `coreTempC`. Below `250 hPa` (and Armstrong ebullism `< 65 hPa`), unsealed or torso/head-breached `eva_suit` combatants accrue rapid `hypoxiaPoisonLoad`, `pneumoSeverity`, thermal chill, and `vacuum_ebullism` (`js/conditions.js`).
* **Combat Stress, Suppression, Sanity & Pulp Rules (`js/stress.js`)**: `evaluateBallisticSuppression()` and `applyBlastSuppressionToCombatant()` integrate near-miss Mach shockwaves, burst volume, and cover shielding into `med.suppressionPct` (`Suppressed >= 24%`, `Pinned >= 58%`, `Broken >= 88%`), decaying naturally via `stepCombatantSuppression()` (`js/medical.js`). `applySanityShock()` evaluates Composure/Sanity `d100` checks, escalating heavy losses or low Sanity (`<= 35%`) into `acute_panic` / `cosmic_catatonia` (`js/conditions.js`), while safe rest restores Sanity (`js/survival.js`). `applyWoundSpecToCombatant()` supports `combatant.isMook` Fast-KO escalation and victim/attacker `luckPoints` (`useLuck` mitigation & `-25 d100` shooting boost).

---

## 3. Live Capability Feedback, Treatments & Survival (`computeEffectiveCapabilities`)
* **`effectiveSkill`**: $\text{skill} - (\text{painPen} + \text{concPen} + \text{hrPen} + \text{hypoxiaPen} + \text{hypoMapPen} + \text{armPen})$, floored at `1.0`.
* **`effectiveStrength`**: $\text{strength} \cdot (1 - 0.95 f_{\text{loss}})(1 - 0.25 p_{\text{pain}})(0.82\text{ if SpO}_2 < 92)(0.55\text{ if armDisabled})$, floored at `1.0`.
* **Treatment Extensions & Survival (`resolveSurvivalRoll`, `healSingleWound`)**: Field care calls `applyTreatmentExtensionToWound()`, reversibly adding stabilization time (`tourniquet +1500 s`, `chestSeal +900 s`, `hemostaticPacking +480 s`, `ivResuscitation +600 s`, `oxygen +180 s`) and slowing unpaused bleed countdowns (`0.45x`). `computeAggregateWoundPrognosis()` outputs 3 live tiers (`currentPct`, `aidStationPct`, `hospitalPct`) for roll-under Survival Checks.
* **Sway, Recoil & Reaction Feedback**: `extraSwayMult` (`1.0–3.0x`), `recoilRecoveryMult` (`0.30–1.0x`), `actionSpeedMult` (`0.35–1.0x`), `reactDelayAddSec` (`0.16 * concussionLoad/100 + 0.08 * painLoad/100`), and posture locks feed live into shooting, throwing, melee, and movement.

---

## 4. Traumatic Amputation & Asymmetric Limb Capabilities
* **Limb Taxonomy (`js/species.js`)**: Human extremities map to `right_arm`, `left_arm`, `right_leg`, `left_leg`; quadrupeds map to `front_right`, `front_left`, `rear_right`, `rear_left`.
* **Amputation Evaluators (`evaluateLimbAmputation`, `evaluateBlastOnCombatant`)**:
  * **Ballistic (`js/terminal.js`)**: Evaluates shattered bone or wide cavitation (`cavToWidth >= 1.38`) vs $E_{\text{crit}} = 1350\,\text{depthScale}^{1.55}\cdot\text{distalMult}\cdot\text{massScale}^{0.32}\text{ J}$ with acute stump bleed (`17.5–24 mL/s`).
  * **Blast (`js/explosives.js`)**: Scales reflected overpressure (`320–1350 kPa`) by TNT mass scale and limb armor factor (`0.58x` covered).
  * **Melee Cut (`js/melee.js`)**: Compares bone-fracturing cleave energy to $E_{\text{cut,crit}} = 115\,\text{depthScale}^{1.42}\cdot\text{distalMult}\cdot\text{massScale}^{0.35}\text{ J}$.
* **Capability Gates**: `computeEffectiveCapabilities()` exposes `usablePostures`, `moveLimbSpeedMult`, `canUseTwoHanded`, `canUseOffhandShield`, `canUseOneHanded`, and `reloadTimeMult` (`1.6x` 1-handed reload) enforced across firing, launchers, melee, throwing, timeline queues, and locomotion.

---

## 5. Optical Visibility, Smoke Plumes & Night/Thermal Optics (`js/visibility.js`)

### 5.1 Ambient Illumination, Fog & Beer–Lambert Extinction
* **`AMBIENT_LIGHT_PRESETS` & AI Weather Autofill**: `daylight` (`10000 m`), `twilight` (`160 m`), `starlight` (`24 m`), `pitch_dark` (`4 m`). Effective unaided range $V_{\text{eff,unaided}} = \min(V_{\text{atm}},\, V_{\text{light}})$, giving $\sigma_{\text{env}} = 3.0 / V_{\text{eff}}\;\text{m}^{-1}$. Atmosphere supports schema-validated Gemini weather autofill (`queryGeminiForAtmosphere` in `js/ai-fill.js`) populating `tempC`, `pressureHpa`, `humidityPct`, `windSpeedMs`, `windDirDeg`, `visibilityM`, `ambientLight`, and `latitudeDeg`.
* **Wind-Drifted Smoke Plumes (`computeSmokePlumeLobes`)**: Smoke clouds drift downwind along $(\text{windDirDeg} + 180^\circ) \bmod 360^\circ$ at $v_{\text{drift}} = 0.55\,v_{\text{wind}}$, spreading across overlapping Gaussian lobes while diluting via $1 / (1 + 0.12\,v_{\text{wind}})$ and clipping against `high` solid walls. Grenades ramp over `7 s`, persist through `smokeDurationSec`, detach downwind at burnout, and fade over `12 s`. Each cloud supports **`irBlocking`** for multispectral IR screening.
* **Sightline & Melee Integration**:
  * **Firearms (`evaluateSightlineVisibility`)**: Integrates Beer–Lambert optical depth $\tau = 3d/V_{\text{eff}} + \int \kappa_{\text{smoke}}(s)\,m_{\text{optic}}\,ds + \tau_{\text{local}}$ (`16–48` samples). Visual contrast $C = e^{-\tau}$ adds pointing dispersion $\sigma_{\text{vis}}$ (up to `+96 MOA`) and sway scaling `(1 + 0.65 * (1 - C))`.
  * **Asymmetric Melee Contrast (`evaluateMeleeVisibility`)**: Evaluates attacker (`atkContrast`) and defender (`defContrast`) independently, penalizing hit % (`-up to 44%`), exact %, dispersion (`up to 2.4x`), defender reaction (`+up to 0.28 s`), Parry (`-42%`), Dodge (`-36%`), Shield (`-24%`), and goggle peripheral FOV.

### 5.2 Night Vision ($I^2$) & Thermal (LWIR) Optics (`VISION_OPTIC_PRESETS`)
* **Image Intensifiers (`nvg_gen2`, `nvg_gen3`)**: Boost `twilight` (`180 / 420 m`) and `starlight`/`pitch_dark` (`95 / 260 m`), auto-flip in daylight, stay blocked by fog (`fogMult 0.92–0.95`) and standard smoke (`1.02–1.05`), with mild melee FOV penalties (`-4%` / `-2%`).
* **LWIR Thermal Optics (`thermal_handheld`, `thermal_wps`)**: Clear in `0 lx` darkness (`450 / 950 m`), penetrate fog (`1.85–2.15`) and visible smoke (`0.03–0.06`), blocked by **`IR-Block`** smoke (`0.85 / 0.82`), with mild thermal-crossover attenuation near `30–40 °C`. `thermal_wps` has `appliesToMelee: false`.
* **Fusion Goggles (`fusion_envg` ENVG-B)**: Combines Gen 3 clarity (`320 m` dark, `650 m` max) with LWIR smoke penetration (`smokeMult 0.05`, `irSmokeMult 0.82`, `appliesToMelee: true`, `-2%` melee FOV).

---

## 6. Supernatural Physiology Traits, Cyberware & Coupled Magic (`js/species.js`, `js/scifi.js`, `js/magic.js`)

* **Physiology Traits (`resolveCombatantPhysiologyTraits`, `med._traits`)**:
  * `bloodless`: Zeroes external/packable/internal/burn fluid bleed rates (`bleedRateMlSec = 0`), prevents hypovolemic shock, and blocks bleeding/MAP death.
  * `painless`: Zeroes acute wound `painAdd` and keeps `painLoad = 0`.
  * `nonBreathing`: Locks `spO2Pct = 100`, bypasses `pneumoSeverity` & gas hypoxia, and skips vacuum anoxia collapse.
  * `stunImmune`: Converts stunned roll outcomes cleanly back to `conscious` and scales concussion load (`0.25×`).
  * `regenPerHour` (`0–3600 %/hr`): Decays open wound bleeding, blood loss, pain, concussion, pneumothorax, and cardiac damage every Encounter Clock tick, pausing for `120 s` (`regenSuppressedSec`) if struck by an exploited weakness.
  * **Weaknesses (`fire`, `silver`, `cold_iron`, `emp`, `radiant`, `salt`)**: Matching `damageTags` or `materialTag` scales wound `incapPct` (`1.45× + 22%`), `unconsciousPct` (`1.40× + 18%`), `knockdownPct` (`+18%`), bleeding (`1.5×`), and pain (`1.35× + 10`), and logs `WEAKNESS VULNERABLE (...)`.
* **Cyberware & Shield Clock Dynamics (`computeCombatantCyberwareBonuses`, `stepEnergyShield`)**:
  * Powered cyberware (`reflex_booster` `+1.5 Agi, 1.15× Pace, 0.75× OODA`, `pain_editor` `0.35× Pain`, `cybereye_optics` `+1.0 Marksmanship`, `stabilizer_servos` `+1.5 Str, +1.0 Melee, 0.75× Recoil`, `bio_monitor` `0.72× Bleed`) operates until `empDisruptedSec > 0` disables electronic implants; `subdermal_weave` (`+3.5 mm` dermal armor, `0.82× Bleed`) remains passive and EMP-immune. Personal Energy Shields recharge `regenKjSec` once `cooldownRemainingSec` and `overloadedSec` expire.
* **Freeform Fatigue / Blood / Sanity-Coupled Magic (`computeSpellCastProfile`, `resolveMagicCast`)**: Resolves range-agnostic casting rolls from `casterSkill` (`1–10`, degraded by medical mental-focus penalties from `computeEffectiveCapabilities()`), `difficulty` (`1–10`), and `overchargeScale` (`0.5×–2.0×`) via `chancePct = clamp(68 + (effectiveSkill - difficulty) * 9 + mode.castBonusPct - (scale - 1.0) * 18, 5, 98)`. Physical resource drain scales with `diffFactor = 0.35 + 0.13 * difficulty` × `scale` across `fatigue`, `blood`, `sanity`, or zero-drain `reagent` channels (with `+18%` Concussion backlash on roll ≥ 96), leaving all spell effects to GM tools or custom projectiles/grenades.

---
[← Melee & Grappling](melee-and-grappling.md) · [Next: Skill Solvers →](skill-solvers.md)
