# Medical Physiology, Burns, Visibility & Animal Targets

> **Technical Reference:** [Medical Physiology, Amputation & Visibility Optics](../technical/medical-and-visibility.md) · [Thermal Burns & Parkland Shock](../technical/explosives-and-burns.md#4-thermal-burn-physics-molotov-incendiary--parkland-shock-jsburnsjs) · [Species Silhouettes](../technical/core-and-stats.md#4-species-silhouettes-human-melee-stances--animal-targets-jsspeciesjs)

---

## 1. Persistent Medical Trauma & Roll-Under Incapacitation
* **Preview First, Commit on Roll**: Ballistics, Explosives, Melee, and Grappling preview trauma safely before modifying combatant health. Enter an optional `d100` (blank = Auto) and click **Apply Wound & Roll** (or **Apply All Casualties** for multi-victim blasts/overpenetration).
* **Standard Roll-Under (`d100 <= Threshold`) & Cumulative Shock**:
  * `roll <= Unconscious %`: Collapses **Unconscious** (or **Dead** on lethal CNS trauma), forcing `Prone` and clearing queued actions.
  * `roll <= Incap %`: Inflicts structural/shock impairment (**Paralyzed**, **Downed / Forced Prone**, **Arm Disabled**, or **Stunned X s**). Prior untreated wounds, pain, concussion, and blood loss stack **cumulative shock escalation** onto subsequent hits (`+Incap %`, `+Uncon %`, `+Knockdown %`).
  * `Knockdown Roll (d100 <= Knockdown %)`: Kinetic impulse, high-velocity armor slams, blasts, and sweeping melee strikes roll an independent Knockdown check alongside trauma; failing forces the combatant `Prone` and clears active aim/melee preps.
  * `roll > Incap %`: Resists acute collapse while retaining bleeding, pain, concussion, and live capability penalties.
* **Difficulty & Realism Tuning (`Settings`)**: All lethal thresholds, hemorrhage rates, pain/concussion/stun/incap severity, knockdown rates, medical care efficacy, and hazard stress default to `1.00×` realism and can be tuned up or down anytime via the top-bar **Settings** modal.
* **Live Physiology on the Encounter Clock**: Sub-steps arterial/packable/internal hemorrhage, ATLS Class I–IV HR/BP/MAP, pneumothorax hypoxia (`SpO2`), Parkland burn plasma leak, and cerebral $DO_2$ collapse.
* **Exertion, Fatigue & Adrenaline**: Combatants burn **Anaerobic Burst** and build **Aerobic Fatigue** during sprints, heavy terrain/encumbrance, melee/grappling, throws, and bow/crossbow draws (scaled by `Endurance 1–10`). Gunfire, blasts, and wounds spike **Adrenaline** (masking pain at the cost of tachycardia aim sway and later **Adrenaline Crash**), while depleted Burst throttles `Sprint` down to `Tactical Jog` (`Gassed`). Use **Medical** presets (**Rested**, **Marched**, **Winded**, **Gassed**), manual overrides, or **Trigger Adrenaline** anytime.
* **Field Treatments & Prognosis**: Apply or queue **Tourniquet**, **Hemostatic Packing**, **Chest Seal**, **Oxygen**, **IV Resuscitation**, and **Thermal Wrap / Active Rewarm** to extend critical countdowns, rewarm cold casualties, and improve **Survival Checks** (`Current`, `Aid Station`, `Hospital`), or heal individual wounds / **Full Heal**.
* **Core Temperature, Heatstroke & Hypothermia (`coreTempC`, `wetnessPct`)**: Tracks live single-source body temperature (`22–43 °C`, baseline `37.0 °C`) and wetness (`0–100%`) shared across **Survival** hourly ticks, cold-water **Swimming**, and live `0.1 s` Combat **Encounter Clock** exertion/windchill ticks. Mild hypothermia (`35.0–36.2 °C`) triggers shivering tachycardia and `+Sway`; severe cold (`< 35 °C` / `< 32 °C`) causes bradycardia, cold coagulopathy (`+bleed`), slow actions, Strength/Agility drops, and arrest (`< 26 °C`); heat stress (`> 38.4 °C` / `>= 40 °C`) degrades focus and causes fatal heatstroke (`>= 42.6 °C`).
* **Preexisting Conditions, Alcohol, Drugs & Chronic Afflictions**: Open **Medical Status** (`Preexisting Conditions` panel, or click **Preexisting Conditions…** in Data Manager) to apply any of 13 conditions across **Mild**, **Moderate**, and **Severe** tiers: **Alcohol Intoxication** (`0.06–0.22% BAC`, vasodilation in cold, dehydration, sway/reaction penalties), **Hangover**, **Opioids / Morphine** (strong analgesia `0.30×` pain mask with respiratory/BP depression), **Combat Stimulant / Amphetamine** (temporary reaction/pain/sleep boost that automatically crashes into **Stimulant Comedown / Crash** when expired), **Sedatives / Benzos**, **Cannabis / Hallucinogen**, **Fever / Infection** (`+1.8 °C` base core temp shift scaled by severity), **GI Dysentery**, **Asthma / COPD** (drops `SpO2` further under fatigue/smoke), **Chronic Pain / Old Injury**, **Migraine / Vertigo**, and **Withdrawal Tremors**. Temporary conditions wear off automatically on both the **Encounter Clock** and **Survival** hourly ticks; **Chronic** conditions persist until manually removed by the GM. Compact badges appear on Tracker Cards, while **Full Heal / Reset** heals only combat wounds/burns (preserving preexisting conditions) and **Clear Conditions** removes conditions separately.

## 2. Campaign Survival: Metabolism, Hydration, Sleep & Climate (`Survival ▾`)
* **Hourly & Daily Ticks (`+1h` / `+4h` / `+8h` / `+24h`)**: Open **Survival ▾ → Metabolism & Climate** to step selected or **All Alive** combatants across camp activity rates (`Sleeping`, `Light Camp`, `Patrol March`, `Forced March`) and shelters (`Exposed`, `Tree Shade / Windbreak`, `Tent / Bivy`, `Heated Camp`), using live **Atmosphere** temperature, humidity, and windspeed.
* **Hunger, Hydration & Sleep Debt**: Models daily kcal reserves (`0–2600 kcal`) and lean/fat catabolism (`7700 kcal/kg`), sweat-driven `%` body-water dehydration (triggering hypovolemic tachycardia, fatigue, and collapse at `>= 11.5%` / `>= 14.2%`), awake hours & circadian sleep debt, clothing `clo` insulation (`0.45–3.20 clo` + heavy-armor heat-trapping), frostbite %, and optional stabilized **wound/pain recovery on ≥ 8h sleep**.
* **Custom Ration Intake & Gemini Nutrition Lookup**: Give presets (`Water`, `1L Canteen`, `Hot Tea`, `MRE`, `Camp Stew`) or custom portions (`Item Name`, `kcal`, `Water mL`, `Warm/Hot Drink`), or query **Gemini AI Food & Drink Nutrition Lookup** with any portion text (e.g., *"2 apples & 500 mL hot tea"*) sharing your browser-local API key.

## 2. Left/Right Limb Tracking & Traumatic Amputation
* Human hits resolve distinctly to **Left / Right Arm** and **Left / Right Leg**; animals resolve to all four legs across `160` directional SVG silhouettes (`data-limb`, `data-stump`).
* Three physical mechanisms can sever limbs: **high-energy ballistic bone avulsion**, **close-proximity blast overpressure (`320–1350 kPa`)**, and **heavy chopping cleaves**.
* Amputated limbs hide cleanly on the target silhouette, display stump markers, prevent re-hits, inject severe arterial stump bleed unless tourniquet-controlled, and enforce hard capability gates:
  * **1 Arm Lost (Human)**: Blocks 2H firearms, bows, crossbows, launchers, 2H melee, and weapon + shield; allows 1H sidearms/melee/throws with slower `1.6×` reloads.
  * **2 Arms Lost**: Blocks all armed/manual attacks.
  * **1 Leg Lost (Human)**: Locks **Prone** (`0.55×` crawl, no sprint); **2 Legs Lost**: `Immobile`.
  * **Quadruped Animals**: **1 Leg Lost** causes a `0.48×` limp (no sprint/rear); **2+ Legs Lost** locks **Prone** (`Immobile`).

## 3. Thermal Burns & Active Fire
* Evaluates Stoll–Chianta/Henriques heat flux dose (`kW/m² × s`) across `1°–4°` depth and Rule-of-Nines TBSA %, modeling armor flash shielding vs. synthetic UHMWPE/aramid melt-soak.
* **Active Burns**: Molotov fuel splashes (`45 s` ground fire pools) and Direct-Mode **Ignite / Start Active Burn** escalate live on the Encounter Clock until extinguished (**Stop Burn**, **Extinguish Fire**, or `4.0 s` **Drop & Roll**). Severe burns trigger **Parkland capillary plasma loss** (treated with **IV Resuscitation**) and **airway inhalation edema** (treated with **Oxygen**).

## 3a. Environmental Hazards, Toxic Plumes & PPE (`js/hazards.js`)
* **Respirator / Hazmat PPE (`ppeGear`)**: Equip **Half-Face Respirator**, **Full-Face CBRN Gas Mask**, **Level-A Hazmat Suit + SCBA**, or **Dielectric Arc-Flash Suit** on combatants in Data Manager. PPE scales gas inhalation penetration, eye sealing (tear gas), chemical splash contact, electrical insulation impedance ($\Omega$), arc flash, cryo chill, and alpha/beta fallout dust.
* **Manual GM Exposure (`Medical Status` → `Environmental Hazards`) & Map Terrain / Gas Plumes**:
  * **Chemical & Acid/Alkali Burns**: Coagulation acids ($\text{H}_2\text{SO}_4, \text{HCl}$), deep **Hydrofluoric Acid ($\text{HF}$)** hypocalcemic cardiac toxicity, progressive linear alkalis (**NaOH / Lye**), pyrophoric **White Phosphorus**, and **Sulfur Mustard**. Unwashed agents continue escalating pain/bleed/fluid loss on the clock until treated with **Decontaminate / Flush Wash**.
  * **Electric Shock & Electrocution**: Ohm's Law current ($I_{\text{mA}} = V / Z_{\text{body}}$) driven by skin wetness / water immersion and PPE resistance against IEC 60479-1 zones (tetanic lock, respiratory arrest, ventricular fibrillation risk treated with **CPR / AED Defibrillation**, deep Joule heating, and Arc Flash burns).
  * **Ionizing Radiation & Fallout**: Inverse-square dose rates ($\text{Gy/hr}$) attenuated by map wall Half-Value Layers (HVL) plus surface fallout dust contamination, feeding cumulative dose ($\text{Gy}$) into **ARS** Prodromal (`0.7–2 Gy`), Hematopoietic (`2–6 Gy`), GI (`6–10 Gy`), and CNS (`>10 Gy`) syndromes.
  * **Toxic Gas Clouds, Cryo & Biohazard**: Attach **CS Tear Gas**, **Chlorine**, **CO / HCN**, **Sarin**, or **VX** onto wind-drifted map smoke clouds (`Gas / Agent`), or paint **Acid Spill**, **Electrified Water**, **Radioactive Hotspot**, **Cryo $\text{LN}_2$ Spill**, and **Biohazard Sludge** terrain patches—countered with **Flush / Decon**, **Atropine / 2-PAM Auto-Injector**, **Oxygen**, and **CPR / AED**.

## 4. Visibility, Wind-Drifted Smoke, NVG & Thermal Optics
* **Ambient Light vs. Fog & AI Weather Autofill**: Atmosphere separates **Ambient Illumination** (`Daylight`, `Twilight`, `Starlight`, `Pitch Dark`) from **Atmospheric Visibility (`1–10000 m`)**, and includes **Gemini AI Weather Autofill** to populate temperature, pressure, humidity, wind, visibility, lighting, and latitude from natural prompts (e.g., *"Mediterranean Fall day weather"*).
* **Combatant Optics (`visionOptic`)**:
  * **NVG Gen 2+ / Gen 3**: Amplifies night sightlines (`95–260 m`) and auto-flips in daylight, but stays blocked by fog/smoke with minor melee FOV penalties.
  * **Thermal (LWIR Handheld / Weapon Sight)**: Sees in pitch darkness (`450–950 m`) and cuts through fog and standard smoke (**M18**, **RDG-2B**)—unless a cloud has **`IR-Block` (Multispectral)** enabled. Rifle **Thermal Weapon Sight** improves shooting only, not melee.
  * **ENVG-B Fusion**: Combines Gen 3 clarity with thermal smoke penetration.
* **Map Smoke**: Throw **M18 / RDG-2B** smoke grenades or paint custom **Light / Tactical / Dense** (and optional **`IR-Block`**) map smoke plumes that drift downwind on the Encounter Clock.

## 5. Human Melee Stances & Animal Targets
* Humans auto-switch between Shooter and Melee (`1H`, `2H`, `Shield`, `Crouched Melee`) silhouettes (or pin manually via `#target-stance-select`).
* Click **`+ Animal`** in Combatants to spawn **Canine**, **Feline**, **Wild Boar**, **Bear** (`Standing`, `Reared`, `Prone`), **Deer**, or **Horse** with proportioned 8-direction SVG anatomy, species blood volume/thick hides, and innate natural attacks (Bite, Claws, Tusks, Maul, Antlers, Hoof Kick).

---
[← Melee & Grappling](melee-and-grappling.md) · [Next: Standalone Skill Solvers →](skill-solvers.md)
