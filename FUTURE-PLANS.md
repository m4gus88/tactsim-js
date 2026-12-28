# Future Plans — Physics-Backed Skill Solvers & Systems

Planned standalone skill solvers for `tactsim-js`, each grounded in real-world physics, engineering, psychophysics, or quantitative operational models. (Existing implemented solvers — including **Breaching**, **EOD**, **Lockpicking**, **Hotwiring**, **Comms / EW**, **Stealth / Spot**, **Climbing**, **Swimming**, **Tracking**, **Forensics**, **Survival / Fieldcraft**, **Social**, and **Generic Skill Check** — are documented in [docs/guides/skill-solvers.md](docs/guides/skill-solvers.md).)

---

## Planned Standalone Skill Solvers

### 1. Hacking, Cyber Intrusion & Electronic Access (`Hacking / Cyber`)
* **Menu / Genre Gate:** `Skill Solvers ▾` (gated by `enabledFeatures.modernTechSolvers` or `enabledFeatures.scifiRules`).
* **Real-World Model:** Multi-stage kill-chain & quantitative infosec mechanics instead of single abstract rolls:
  * **Access Vector:** Physical USB/Console, Proximal Wi-Fi/BLE/RFID/NFC Badge Clone, Internal LAN Pivot, Remote WAN, or Air-Gapped (strictly blocks remote vectors until physically bridged).
  * **Credential & Hash Cracking:** Password entropy (bits) vs. KDF cost (`MD5/NTLM` vs. `bcrypt`/`Argon2`/`PBKDF2`) and hardware throughput (`H/s`) → realistic crack duration (`seconds` to `years`).
  * **Exploit & Privilege Escalation:** Patch posture (`Legacy`, `Unpatched`, `Hardened`, `Zero-Day`), MFA/Hardware Token gates, and network segmentation.
  * **Detection & Dwell Time:** Log noise vs. SOC/EDR/IDS monitoring tier → cumulative **Alert / Lockout %** across intrusion phases, plus optional **Gemini AI Target System Autofill**.

### 2. Electronic Security Bypass (`Alarms, Sensors & CCTV`)
* **Menu / Genre Gate:** `Skill Solvers ▾` (companion to mechanical **Lockpicking**; gated by `enabledFeatures.modernTechSolvers` or `enabledFeatures.scifiRules`).
* **Real-World Model:** Sensor physics & coverage geometry:
  * **PIR Motion Sensors:** Thermal contrast ($\Delta T$ between body/clothing and room ambient temperature) + angular crossing speed.
  * **CCTV & Thermal Cameras:** Field-of-view geometry, pan sweep window (`s`), glare/low-light washout, and signal-loop spoofing.
  * **Perimeter Triggers:** Magnetic reed switch polarity bridging, glass-break acoustic frequency spectrum, laser/IR beam geometry, and pressure-mat weight thresholds.

### 3. Pickpocketing, Sleight of Hand & Concealment / Frisk (`Sleight & Concealment`)
* **Menu / Genre Gate:** `Skill Solvers ▾` (universal across all eras/genres).
* **Real-World Model:** Visual/tactile psychophysics & geometry:
  * **Pickpocketing / Planting:** Gaze-diversion window (change blindness), Fitts's Law reach/extract time, pocket depth/closure tightness, and tactile tug threshold through garment layers.
  * **Concealment vs. Search:** Object volume & rigid-edge "printing" vs. clothing bulk, pat-down thoroughness (`Cursory`, `Thorough`, `Strip`), handheld wand / archway eddy-current metal detection, and X-ray density contrast.

### 4. SCUBA, Free-Diving & Underwater Operations (`Diving & Barotrauma`)
* **Menu / Genre Gate:** `Skill Solvers ▾` or `Survival ▾` (companion to **Swimming / Cold Water**).
* **Real-World Model:** Boyle's, Dalton's, and Henry's Gas Laws:
  * **Air Supply:** Surface Air Consumption (`SAC`) × ambient depth pressure ($\text{ATA} = 1 + d/10$) × exertion → remaining bottom time.
  * **Gas Toxicity & Narcosis:** Nitrogen narcosis depth onset (`> 30 m`) and CNS oxygen toxicity ($\text{ppO}_2 > 1.4\text{–}1.6\text{ bar}$ for Nitrox/Trimix/rebreathers).
  * **Decompression & Trauma Integration:** Nitrogen tissue saturation vs. ascent rate (`m/min`) → Decompression Sickness ("the bends") and pulmonary barotrauma, feeding directly into `js/medical.js`.

### 5. Tailing, Urban Surveillance & Counter-Surveillance (`Surveillance / SDR`)
* **Menu / Genre Gate:** `Skill Solvers ▾` or `Social ▾` (universal across modern, noir, and historical urban settings).
* **Real-World Model:** Line-of-sight occlusion & Bayesian suspicion tracking across multi-leg routes:
  * Foot vs. vehicle following distance, crowd/traffic density (tradeoff between losing visual contact vs. being spotted), solo tail vs. multi-operator box/leapfrog teams.
  * **Surveillance Detection Route (SDR):** Tracks cumulative heat/burn index across turns, stops, and deliberate counter-surveillance traps.

### 6. Parachuting, HALO/HAHO & Paragliding (`Airborne / Jump`)
* **Menu / Genre Gate:** `Skill Solvers ▾` (modern / WW2 / sci-fi).
* **Real-World Model:** Aerodynamics & terminal velocity:
  * Canopy wing loading (`kg/m²`), multi-layer wind drift integration from exit altitude to Drop Zone CEP (`±m`), opening shock `G`, and malfunction / reserve cutaway time vs. altitude AGL.
  * Landing flare & impact velocity feeding directly into the fall-trauma calculator (`js/medical.js`).

### 7. Disguise, Forgery & Document Counterfeiting (`Forgery & Disguise`)
* **Menu / Genre Gate:** `Social ▾` (companion to **Deception**; universal across eras).
* **Real-World Model:** Visual acuity & physical document forensics:
  * Viewing distance & ambient light vs. makeup/prosthetic seam resolution, plus vocal/accent mimicry fatigue over sustained dialogue.
  * Physical security checks across eras (wax seals & parchment ink, cotton rag paper, UV fluorescence, intaglio relief, holograms, microprint, and RFID/database cross-checks).

### 8. Animal Handling, Horsemanship & Mounted Control (`Animal Handling / Riding`)
* **Menu / Genre Gate:** `Skill Solvers ▾` or `Survival ▾` (especially valuable for Historical, Medieval, Fantasy, Wild West, and Survival campaigns).
* **Real-World Model:** Startle stimulus thresholds & riding biomechanics:
  * Gunfire/blast `dB`, fire, blood scent, or predator proximity vs. training tier (`Green`, `Trail`, `Warhorse`, `Working K9`).
  * Rider seat balance vs. lateral acceleration, rough terrain, or jump clearance → **Spook / Bolt / Buck** outcomes and unhorsing fall trauma integrated with `syncMountedRiders()` and `js/medical.js`.

### 9. Large-Scale Structural Demolition (`Demolition Engineering`)
* **Menu / Genre Gate:** `Skill Solvers ▾` (distinct from single-door/wall **Breaching**; focuses on bridges, load-bearing columns, towers, and building collapses; gated by `enabledFeatures.explosiveOrdnance`).
* **Real-World Model:** Military demolition cutting formulas:
  * Steel beam cutting ($P = K \cdot A$) and reinforced concrete/masonry breaching ($C = R^3 \cdot K \cdot C_{\text{tamp}}$), charge placement/tamping efficiency, minimum safe stand-off distance, and structural debris collapse radius.

### 10. Zero-G EVA & Hull Breach Repair (`Sci-Fi EVA`)
* **Menu / Genre Gate:** `Skill Solvers ▾` (gated by `enabledFeatures.scifiRules`).
* **Real-World Model:** Orbital & vacuum physics:
  * Thruster $\Delta v$ fuel budget (`m/s`), rotational inertia spin-arrest, spacesuit $\text{O}_2$ / $\text{CO}_2$ scrubber consumption vs. exertion, and compartment decompression decay $P(t) = P_0 e^{-t/\tau}$ from puncture area vs. cabin volume (integrating with `vacuum_ebullism` in `js/hazards.js` & `js/medical.js`).

### 11. Clinical Medicine, Trauma Surgery & Skill-Gated Field First Aid (`Medical / Surgery`)
* **Menu / Genre Gate:** `Skill Solvers ▾` + integrated directly into the **Combatant Medical Modal** (universal across all eras, scaled by active **Medical Era** from *Ancient/Medieval* to *Modern Trauma* and *Sci-Fi Medbay*).
* **Real-World Model:** Evidence-based trauma care, surgical physiology & clinical skill checks:
  * **Aid Station & Hospital / Surgery Procedures:** Pulls live wounds, retained projectiles, internal hemorrhage, ATLS shock class, TBSA burns, `coreTempC`, `SpO2`, and sepsis state directly from `js/medical.js`. Models damage-control surgery (internal cavity bleed ligation, bullet/fragment extraction, chest tube thoracostomy, open-fracture fixation, burn debridement & Parkland IV resuscitation, blood transfusion/typing, anesthesia/airway risk, and era-gated antisepsis/antibiotics), updating wound healing windows, surgical complications, and survival odds directly on the patient.
  * **Skill-Gated Field First Aid (`Medical` Modal Upgrade):** Upgrades existing combatant field treatments (tourniquets, hemostatic wound packing, vented chest seals, nasopharyngeal airways, burn dressings, field splints, warming/cooling) so they require **Medic Skill (`1–10`)** `d100` checks modified by kit quality (`Improvised`, `IFAK`, `CLS / Aid Bag`), lighting, under-fire stress, and medic injury/tremor—with realistic partial/failed outcomes (residual bleed, delayed application time, or wasted supplies) instead of automatic guaranteed success.

---

## Implementation Checklist
- [x] Hacking, Cyber Intrusion & Electronic Access
- [x] Electronic Security Bypass (Alarms, Sensors & CCTV)
- [x] Pickpocketing, Sleight of Hand & Concealment / Frisk
- [x] SCUBA, Free-Diving & Underwater Operations
- [x] Tailing, Urban Surveillance & Counter-Surveillance (SDR)
- [ ] Parachuting, HALO/HAHO & Paragliding
- [ ] Disguise, Forgery & Document Counterfeiting
- [ ] Animal Handling, Horsemanship & Mounted Control
- [ ] Large-Scale Structural Demolition
- [ ] Zero-G EVA & Hull Breach Repair
- [x] Clinical Medicine, Trauma Surgery & Skill-Gated Field First Aid
