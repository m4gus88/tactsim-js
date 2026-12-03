# Skill Benchmarks, Training & Campaign Progression (`1–10`)

> **Technical Reference:** [Combatant Stat Formulas (`skill`, `strength`, `posture`)](../technical/core-and-stats.md#2-combatant-stats-posture--gear-mechanics)

Combat skills in `tactsim-js` (`skill`, `marksmanship`, `archerySkill`, `meleeSkill`, `throwSkill`) scale from **`1` to `10`** in **`0.5`-point steps** (`5` = baseline trained adult midpoint). Because dispersion and error drop non-linearly at higher tiers, real-world skill gain follows an exponential training curve with **drill ceilings**—low-intensity drills stop improving a skill once you outgrow them.

---

## Training Hours / XP Curve
*(Rule of thumb: `1 XP ≈ 1 hour` of focused deliberate practice; live combat/stress reps count `1.5×–2.5×`, unstructured plinking `~0.25×`.)*

| Skill | Benchmark Archetype | Cumulative Hours (XP) | Incremental | Training / Experience That Gets You There |
| :--- | :--- | :--- | :--- | :--- |
| **`1`** | Untrained Novice | `0 h` | — | No formal practice; heavy flinch, poor stance/sight picture, wild over-telegraphing. |
| **`2`** | Familiarized Novice | `5–10 h` | `+5–10 h` | Basic safety orientation, grip, sight alignment, weekend intro clinic (~`100–250` rds / `5` lessons). |
| **`3`** | Raw Conscript / Militia | `25–40 h` | `+20–30 h` | Static 25–100 m zeroing, basic fundamentals, footwork & guard drills (~`400–800` rds / `15–20` sessions). |
| **`4`** | Basic Irregular (`Insurgent Rashid`) | `70–100 h` | `+45–60 h` | Infantry basic training / regular club drills, basic recoil management, light controlled sparring (~`1,000–2,000` rds). |
| **`5`** | Baseline Trained Adult | `160–220 h` | `+90–120 h` | Armed qualification, timed reloads/transitions, prone/crouched drills, unscripted sparring (~`2,500–4,500` rds). |
| **`6`** | Competent Veteran (`Cpl. Davis`) | `350–500 h` | `+190–280 h` | Force-on-force (`Simunition`/sparring), shooting on the move, cover drills, full-contact bouts (~`6,000–12,000` rds). |
| **`7`** | Seasoned Veteran / Instructor | `750–1,000 h` | `+400–500 h` | Live deployments or `A`-class competition, UKD/wind clinics, multi-adversary drills (~`15,000–25,000` rds). |
| **`8`** | SOF / Marksman (`Sgt. Miller`) | `1,600–2,200 h` | `+850–1,200 h` | Full-time SOF CQB & shoothouses, sniper/DMR schools, national-level martial arts / archery (~`35,000–60,000+` rds). |
| **`9`** | Top Tier-1 Operator / Pro | `3,500–5,000 h` | `+1,900–2,800 h` | Tier-1 SMU training volume or Grandmaster/national champion circuit (~`80,000–150,000` rds, `10+` yrs). |
| **`10`** | Theoretical Human Peak / Olympic | `7,500–10,000+ h` | `+4,000–5,000+ h` | World champion / Olympic peak (`200,000+` rds, `12–15+` yrs); decays back to `8.5–9` within months without maintenance. |

---

## Activity Ceilings & Specialization
* **Flat-range / solo drills cap at `~3–4`**; advancing to **`5–6`** requires shot timers, recoil splits, fatigue/cover transitions, and technical sparring; advancing **`7–10`** requires unpredictable stress, moving targets, force-on-force, or live combat.
* **`skill` vs `marksmanship`**: `skill` reflects gunhandling, trigger/recoil control, and snap shooting, while **`marksmanship`** reflects external ballistics math, wind/mirage reading, and range estimation at `300–1,000+ m` (`400–800 h` of dedicated long-range study + UKD shooting can yield `marksmanship 7–8` independently of CQB `skill`).
* **`archerySkill` / `meleeSkill` / `throwSkill`**: Archery couples form consistency with **strength** conditioning for heavy draw weights; Melee above **`4`** strictly requires uncooperative sparring against varied opponents; Throwing scales cleanly for trained athletes (`~5–6`) yet armored/cover combat throws require weighted inert drills.

## Campaign Downtime Rule of Thumb (`+0.5` Increments)
* **Combat Experience**: `+0.5` after `1–3` firefights/skirmishes at skill `1–4`, `4–8` at `5–6`, and `10–20+` engagements + dedicated range camps at `7+`.
* **Full-Time Downtime (`~40 h/wk` structured training)**: `1 wk` per `+0.5–1.0` (`1–3`), `2–3 wks` per `+0.5` (`4–5`), `2–3 mos` per `+0.5` (`6–7`), and `6–12+ mos` per `+0.5` (`8+`).

---
[← Skill Solvers](skill-solvers.md) · [Back to README](../../README.md)
