# Melee Biomechanics, Dynamic Exchange & Grappling

> **GM Guide:** [Melee Combat & Grappling](../guides/melee-and-grappling.md) · [Technical Index](../../TECHNICAL.md)

---

## 1. Rotational Swing & Linear Thrust Kinematics (`js/melee.js`)
* **Swing Kinematics (`computeMeleeKinematics`)**: Couples arm rotational inertia ($I_{\text{arm}} = 0.14\text{ kg}\cdot\text{m}^2$) with weapon inertia $I_{\text{wpn}} = m_{\text{wpn}}(r_{\text{grip}} + L \cdot b_{\text{pct}})^2 + \frac{1}{12}m_{\text{wpn}} L^2$. Torque scales with `effectiveStrength` (`strScale = 0.62 + 0.082 * str`), grip (`1.24x` for `2h`), and `telegraph` $\tau \in [0, 1]$ (`0.72 + 0.63 * \tau`).
* **Thrust Kinematics**: Linear drive accelerates weapon plus committed torso/arm body mass (`extraBodyKg`), scaled by `(0.76 + 0.64 * \tau)` and posture (`0.62x` prone).
* **Wind-up Exposure, Setups & Feinting**:
  $$t_{\text{windup}} = \text{clamp}\Bigl((0.12 + \Delta_{\text{inertia}} + 0.42\,\tau)\,(1.12 - 0.024\,\text{skill}_{\text{melee}})\,k_{\text{prep}} + 0.22\,\mathbb{1}_{\text{feint}},\; 0.14,\; 1.35\Bigr)\text{ s}$$
  Feinting requires `effectiveMeleeSkill >= 3` and shifts defender choice reaction delay upward by $\Delta t_{\text{feint}} = \text{clamp}(0.08 + 0.03(\text{atkSkill} - \text{defSkill}), 0.04, 0.28)\text{ s}$.
* **Pre-Strike Tactical Setups (`MELEE_PREP_PRESETS`)**: Combatants hold at most one active setup on `combatant.meleePrep` (voided on real wound damage or forced non-shield defense; preserved by off-hand shield blocks):
  * `seme` (**Draw Opening**, `1.4 s` action, `5.0 s` TTL): `+15%` Hit, `+6%` Exact Hit, tight dispersion (`0.75x`).
  * `tame` (**Coiled Stance**, `1.8 s` action, `5.0 s` TTL, target-agnostic): `0.72x` wind-up (`-28%`), `+4%` Hit, `+4%` Exact Hit.
  * `bind` (**Weapon Bind / Beat**, `0.9 s` action, `4.0 s` TTL): `0.95x` wind-up, `+6%` Hit, `-18%` enemy Weapon Parry, `-12%` enemy Shield Block.
  * `step` (**Offline Angle Step**, `1.1 s` action, `4.5 s` TTL): `+5%` Hit, `+12%` Exact Hit, `-14%` enemy Shield Block.

---

## 2. Two-Roll Exchange, Recovery & Non-Ballistic Armor (`js/melee.js`)
* **Attacker Hit (`d100 <= hitChancePct`)**: Computed from `effectiveMeleeSkill`, `telegraph` accuracy penalty (`-14 * \tau`), posture, `atkPrep`, terrain, visibility, fatigue, reach validation (`reachMinM <= dist <= reachMaxM`), and dynamic `exchangeContext` modifiers. Marginal hits (`exactPct < rollAtk <= hitChancePct`) sample off-center drift along the swing plane or thrust cone.
* **Defender Reaction (`d100 <= defenseChancePct`)**: Choice visual/motor reaction time $t_{\text{react}}$ enters a logistic curve on $\Delta t = t_{\text{windup}} - t_{\text{react}}$, combined with skill differential, `atkPrep`, `defRecovery`, `exchangeContext`, and mode mechanics (`parryRating`, `shield.parryBonus`, or `dodge` minus armor encumbrance & limb injuries).
* **After-Strike Recovery (`computeMeleeRecoverySec`)**: Every resolved strike automatically unshifts a **Recover Guard** (`meleeRecovery`) action onto `attacker.actionQueue` (`0.25–1.65 s`, longest on whiffs/rebounds and heavy swings), applying defense penalties while active:
  * **Contact (`contact`)**: `+0.05 s` react; `-14%` Parry, `-18%` Dodge, `-6%` Shield.
  * **Parried / Rebound (`parried`)**: `+0.08 s` react; `-20%` Parry, `-20%` Dodge, `-8%` Shield.
  * **Whiff / Overextension (`whiff`)**: `+0.14 s` react; `-34%` Parry, `-32%` Dodge, `-15%` Shield.
* **Glancing Redirection (`resolveMeleeExchange`)**: `cleanDefPct < rollDef <= defenseChancePct` reduces energy (`0.45–0.60x`) and shifts impact coordinates laterally outward (`+14–22 cm`) onto peripheral anatomy before SVG hit detection.
* **Non-Ballistic Armor & Cut / Pierce / Blunt Tissue (`evaluateMeleeTerminal`)**:
  * Armor presets specify `cutDefeatJ`, `pierceDefeatJ` (scaled by `pierceTipFactor * (tipAreaMm2 / 7.5)` so narrow blades bypass soft Kevlar weave while failing against `stab_vest`, `chainmail`, `brigandine`, and rigid plates), and `bluntDamping`.
  * **Cut / Pierce** integrates edge/tip energy resistance (`J/cm`) across `buildTissueStack()`; **Blunt** evaluates cranial/thoracic $G$-impulse for bone fractures, pulmonary contusions, and concussive unconsciousness without penetrating skin.

---

## 3. Dynamic 2D Exchange, Multi-Fighter Awareness & Footwork (`js/melee-exchange.js`)
* **Multi-Fighter Spatial Analysis (`analyzeMeleeSituation`)**:
  * **Measure Band**: `out_of_reach`, `long_edge`, `sweet_spot`, `inside_reach`, `clinch_range` (`<= 0.72 m`).
  * **Attack Arc vs. `facingDeg`**: `flank` (`> 55°`: `-20%` Def, `+0.11 s` react); `rear` (`> 125°`: `-38%` Def, `+0.26 s` react, blocks Parry & Shield).
  * **Wall-Behind Cornering**: Casts an obstacle ray `0.75 m` behind the defender (`defenderCornered` disables `Give Ground` and penalizes Dodge `-10%`).
  * **Allied Swing Crowding**: Another living combatant within `1.25 m` penalizes wide swings `-14%`.
  * **Defense Overload**: Tracks timestamped `recentDefenses` within `1.8 s`, stacking `-16%` Def and `+0.09 s` react per rapid sequential defense (up to `-36%` / `+0.24 s`).
  * **Third-Party Clinch Exposure**: Targets currently clinched with another fighter suffer `-42%` Def, `+0.20 s` react, and cannot weapon-parry.
* **Contested Measure, Initiative & Stop-Hits (`evaluateTacticalClashOdds`, `resolveDynamicMeleeExchange`)**:
  * **Press & Close (`press_close`)**: Resolves a contested Measure & Initiative `d100` roll driven by Reach Advantage (`×14`), Agility/Load (`×4.2`), Melee Skill (`×3.8`), and Wall Cornering (`+14%`), plus automatic **Entry Intercept** checks when crossing into a longer weapon.
  * **Initiative (*Vor / Nach / Indes*) & Counter-Openings**: Clean parries, slips, stuffed clinches, and disengaged binds grant timed `counterOpening` (`2.5 s` TTL: `0.78x` wind-up, `+10%` Hit, `-10%` enemy Def); hits and won presses grant `vor` (`3.0 s` TTL: `+7%` Hit, `+0.06 s` pressure), while attacking recklessly from `nach` without a Counter-Opening incurs `-5%` Hit and `1.12x` wind-up hesitation.
  * **Single-Tempo Counter-Strike / Opposition (`counter_strike`) & Mutual Contact / Bind (`contactState`)**: Unlike bare `stop_hit`, `counter_strike` resolves an opposed check (`oppPct` / `cleanOppPct`) incorporating guard cover, `oppositionModPct`, and `defTechSpec`. Clean opposition deflects/slips and lands a single-tempo counter; partial opposition (or close Weapon/Arm Parry / won `beat_bind`) establishes a `4.5 s` `contactState` (`blade_bind` or `hand_trap`, `hard` / `soft` / `neutral` pressure), unlocking 5 pressure-weighted *Indes* follow-ups (`bind_wind`, `bind_disengage`, `bind_wrap`, `bind_slice`, `bind_clinch`).
  * **Stop-Hit / Simultaneous Double Hit**: Compares launch arrival times (`defArrival <= atkArrival - 0.12 s`, shifted by `guard.counterArrivalAddSec`, cleanly interrupts; otherwise both sides roll for potential simultaneous **Double Hits** evaluated via cached offscreen SVG silhouettes).
  * **Reflexive Defense Precedence & Melee Advanced Overrides**: `queueTargetMeleeDefenseInFront()` inserts active defenses (`parry`, `shield`, `dodge`, `stop_hit`, `clinch_crash`) at index `0` of `defender.actionQueue` so they execute immediately and delay pending OODA decisions (`defender.decision`) and subsequent actions/moves. `partials/melee.html` exposes an Advanced Overrides drawer matching Ballistics (Cover, Body Armor, Helmet, Knockdown & Strike Energy overrides), while `evaluateMeleeTerminal()` feeds `computeKnockdownMetrics()` (`js/terminal.js`) for sweep/impact knockdown checks.
  * **Automatic 2D Map Footwork & Circling (`applyMapStep`, `applyCircleStep`)**: Shifts tokens `0.35–0.85 m` with obstacle clamping; `Step In / Circle` steps laterally offline (`~0.45–0.65 m`) + inward (`~0.25–0.35 m`), flipping direction if blocked by a wall and re-facing toward the attacker.

---

## 4. Clinch & Ground Grappling (`js/grappling.js`)
* **1v1 & 2v1 Clinch Clusters (`db.map.meleeClinches`)**: Tracks `controllerId`, `targetId`, `assistIds`, `position` (7-step ladder: `standing_tieup`, `standing_dom`, `standing_back`, `ground_guard`, `ground_side`, `ground_mount`, `ground_back`), `weaponControl` (`free`, `contested`, `pinned`), and `activeHold`.
* **Biomechanical Grapple Power (`computeGrapplePower`)**:
  $$P = (4.4\,\text{Str} + 5.0\,\text{Skill} + 1.6\,\text{Agi})\cdot\left(0.72 + 0.28\sqrt{\frac{m_{\text{kg}}}{78}}\right) \cdot k_{\text{style}}$$
  degraded by consciousness, limb loss/disability, pain, and anaerobic fatigue, with diminishing-return 2v1 assist leverage (`+42%` first helper, `+20%` each additional).
* **Weapon Pinning, Throws, Style Locks & Clock-Driven Submissions (`resolveGrappleAction`, `stepActiveClinches`)**:
  * `weaponControl = 'pinned'` blocks armed clinch strikes until freed or disarmed; weapons with `reachMinM > 0.65 m` are blocked inside clinch.
  * `takedown`, `double_leg`, and `hip_throw` drop targets `Prone` with ground-slam trauma (halved by Judo/BJJ *Ukemi Breakfall*); `blood_choke`, `guillotine`, `joint_lock`, `armbar_kimura`, and `heel_hook` (`leg_lock`, disabling legs!) tick on the Encounter Clock (`0.78x` faster for BJJ) via `stepActiveClinches()`.

---

## 5. Universal Guards, Grips, Martial Arts & Techniques (`js/martial-arts.js`)
* **Universal Guards (`MELEE_GUARDS`) & Orthogonal Grip Modes (`MELEE_GRIP_MODES`)**: 7 biomechanical stances (`neutral`, `high_guard`, `mid_point`, `hanging_guard`, `low_guard`, `coiled_guard`, `extended_guard`) plus 4 persistent grip modes (`standard`, `choked_grip`, `reversed_grip`, `sheathed`) stored on `combatant.meleeState`. `getStyleGuardLabel()` and `getStyleGripLabel()` project style-authentic labels across HEMA, Kenjutsu, Wushu, Rapier, Polearms, and Unarmed arts. `evaluateLineVsGuard()` scores incoming cut clock lines and target regions against each guard's `coveredLines` / `weakLines` (`+8–12%` covered Def, `-6–10%` open Def), while guard-breaking *Meisterhau* (`hema_zwerchhau`, `hema_krumphau`, `wushu_nian_cut`) negate covered-line bonuses.
* **Catalog (`MARTIAL_ARTS_CATALOG`)**: Stores 12 unarmed, combative, and historical armed fighting styles on `combatant.martialArts[]` (including `wushu_jian_dao` and `kali_escrima`). `getCombatantStyleModifiers()` derives passive speed, clinch leverage, shield block, intercept, bind, opposition, breakfall, and knuckle-conditioning multipliers.
* **Requirement Checks & Weapon/Armor-Gap Resolution (`evaluateTechniqueAccess`, `resolveWeaponForTechnique`)**: Enforces matching `requiredStyles`, `minSkill`, weapon category, shield, and limb integrity. `choked_grip` / `hema_halfsword` / `ken_tsuki` shorten reach (`0.72x`, `0.22 m` min), boost Parry (`+14%`), Bind (`+18%`), and Grapple leverage (`1.12x`), and pair with explicit `armor_gap` targeting (`-16%` Hit standing, `+14%` Hit vs. Prone/Stunned/Clinched; `2.6x` rigid-plate pierce bypass) and `hand_wrist` sniping (`Disarm Risk`). Armed clinch moves (`hilt_pommel_strike`, `weapon_hook_throw`, `weapon_lever_lock`, `backup_dagger_gap`) extend `js/grappling.js` to *Ringen am Schwert*, *Kumi-uchi*, and tactical CQB.

---

## 6. Mounted Cavalry Pairing, Charge Kinetics & Special Material Tags (`js/movement.js`, `js/melee.js`)

* **Rider/Mount Pairing & Synchronization (`combatant.mountId`, `syncMountedRiders`)**: Linking a humanoid `rider` to an alive standing quadruped `mount` causes `computeCombatantMoveSpeedMs()` and `stepCombatantMovement()` to move the mount/rider pair at mount speed regardless of which combatant receives movement waypoints, while `getCombatantMotionState()` propagates `{ ...mState, isMounted: true }` into ranged and melee solvers.
* **Unhorsing**: Whenever either mount or rider falls `Prone`, `unconscious`, `dead`, or `legsDisabled`, `syncMountedRiders()` clears `rider.mountId`, drops the rider `Prone`, clears active `aimState`, and records an `unhorsed` event in the Resolved Event Strip.
* **Mounted Charge Momentum & `materialTag`**: When `atkMotion.isMounted` is true in `computeMeleeKinematics()`, closing charge velocity bonus scales up to `min(14.0, closingSpeedMs) * 0.45` (`+10.5 kg` effective mass for couched thrust / lances, `+4.5 kg` for mounted swings). `evaluateMeleeTerminal()` also forwards `atkWeapon.materialTag` (`silver`, `cold_iron`, `radiant`, `salt`) to trigger `TRAIT_WEAKNESS_CATALOG` trauma multipliers.

---
[← Explosives & Burns](explosives-and-burns.md) · [Next: Medical & Visibility →](medical-and-visibility.md)
