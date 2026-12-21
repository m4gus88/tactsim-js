# Melee Combat & Grappling

> **Technical Reference:** [Melee Kinematics, Dynamic Exchange & Grappling](../technical/melee-and-grappling.md)

---

## 1. Dedicated Melee Panel (`Melee` Top-Bar Button)
Toggle **Melee** in the top bar to open the standalone **Melee & Close Quarters** dock panel (`partials/melee.html`). It works independently of Ballistics (so you can run a close-quarters fight right beside the 2D Map) and supports both **1v1 duels** and **multi-fighter brawls (2v3 / 3v2)**.

* **Engaged Fighters Roster Strip**: Lists all combatants sorted by distance to the Lead Fighter with live chips (`LEAD`, `TARGET`, `CLINCH`, `COUNTER!`, `Recov Xs`, `Prone`) and 1-click **Lead / Target** switching.
* **Two Clean Sub-Views**: **Standing Exchange** ↔ **Clinch & Ground** (automatically switches to Clinch when a grab/crash succeeds).

## 2. Automatic 2D-Map Multi-Fighter Awareness
Whenever you pick an Acting Fighter and Target, the situation strip automatically evaluates the 2D map:
* **Measure Band**: `Out of Reach` · `Edge of Reach` · `Sweet Spot` · `Inside Min Reach` · `Clinch Range`.
* **Attack Arc**: `Frontal`, `Flank (>55°: -20% Def, +0.11s React)`, or `Rear Blind (>125°: -38% Def, No Parry/Shield)`.
* **Wall-Behind Cornering**: Ray-checks `0.75 m` behind the defender against map walls; when cornered, `Give Ground` is blocked and Dodge takes `-10%`.
* **Defense Overload**: Tracks recent defenses within `1.8 s` so multiple attackers piling on stack `-16% Def` / `+0.09s React` per rapid defense.
* **Allied Swing Crowding & Third-Party Clinch Exposure**: Flags nearby fighters crowding wide horizontal swings (`-14%`, favoring thrusts/overheads) and penalizes targets tied up grappling someone else (`-42% Def`, no weapon parry).

## 3. Universal Guards, Grips, Tempo (*Vor / Nach / Indes*) & Exchanges
* **Persistent Guards & Orthogonal Weapon Grips (All Fighting Styles)**: Each fighter maintains a persistent **Guard / Stance** (`Neutral`, `High`, `Mid Centerline`, `Hanging`, `Low / Bait`, `Coiled / Concealed`, `Extended Point`) and (for compatible weapons) a **Grip Mode** (`Standard`, `Half-Sword / Soete / Choked Haft`, `Mordhau / Reversed / Icepick`, `Sheathed Quick-Draw`). Labels automatically adapt to each combatant's active Martial Art style (e.g., *Vom Tag / Pflug / Ochs / Alber / Langenort* for HEMA, *Jodan / Chudan / Hasso / Gedan / Waki-gamae* for Kenjutsu, *High Shell / Long Guard / Philly Shell / Low Wrestling* for Unarmed). Attacking *into* a covered line boosts defense (`+8–12%`); attacking an open line penalizes defense (`-6–10%`). Change instantly or click **`Q 0.35s`** to queue a timed guard shift on the Encounter Clock.
* **Initiative & Tempo (*Vor / Nach / Indes*)**: Fights start at **`Neutral Tempo`**—**anyone can always act** (no rigid turn lock).
  * **Vor / Lead (`3.0 s` TTL)**: Earned by winning a Measure Press, Beat/Bind, or landing a hit (`+7% Hit`, `+0.06s` opponent reaction pressure, `+8%` Bind/Clinch edge). Attacking recklessly from **Nach / Back-Foot** without a Counter-Opening incurs `-5% Hit` and `+12%` wind-up hesitation.
  * **Counter-Opening (`2.5 s` TTL)**: Stolen by scoring a **Clean Parry**, **Clean Slip**, stuffing a clinch, or slipping a bind (`-22%` faster wind-up, `+10% Hit`, `-10%` enemy Def), lighting up the one-click **`⇄ Counter / Swap`** button.
* **Lead Actions & Mutual Blade Bind / Hand-Trap (*Fühlen*)**:
  * **Strike** / **Feint & Strike** (**Technique**, `Swing` with `12:00–10:30` line or `Thrust`, Target Region including **Weapon Hand / Wrist** and **Armor Gap**, and `Snap` / `Balanced` / `Heavy` Commitment).
  * **Martial Arts Styles & Style-Gated Techniques**: Assign fighting styles on each combatant in **Data Manager → Characters** (`Boxing`, `Muay Thai`, `Judo / Wrestling`, `BJJ`, `Military Combatives`, `Knightly / HEMA Longsword`, `Fencing / Rapier`, `Sword & Shield`, `Spear & Polearm`, `Kenjutsu`, `Chinese Jian & Dao / Wushu`, `Filipino Kali / Escrima`). Styles grant passive biomechanics and unlock matching **Techniques** (`Zornhau`, `Zwerchhau`, `Krumphau`, `Half-Sword`, `Mordhau`, `Tsuki`, `Kote`, `Nian-Zhan`, `Defang`, `Jab`, `Teep`, `Low Leg Kick`, `Elbow/Knee`, `Deep Lunge`, `Shield Bash`, `Halberd Hook`, `Iaijutsu`) and **Defense Techs** (`Bob & Weave Slip`, `Shin Frame`, `Sprawl & Ukemi Breakfall`, `Master Guard`, `Shield Wall`, `Single-Tempo Opposition`).
  * **Press & Close Distance**: Contested **Measure & Vor** `d100` roll (Reach + Agility/Load + Skill + Guard + Cornering) that shifts both tokens on the map and checks for **Entry Intercepts** if crossing into a longer weapon or `Extended Point` guard.
  * **Beat / Bind / Hand-Trap & *Indes* Bind Follow-Ups**: Winning a Beat/Bind, executing a close Weapon/Arm Parry, or tying a Counter-Strike locks both fighters into a live **Blade Bind** or **Hand-Trap** (`HARD` vs. `SOFT` pressure), dynamically unlocking 5 *Indes* follow-ups: **Wind & Drive**, **Disengage / Level-Change** (beats `HARD`), **Wrap / Double Around** (beats high guards), **Draw-Slice / Wrist Cut** (beats `SOFT`), and **Bind → Crash to Clinch**.
  * **Crash to Clinch / Grab**: Forces entry into standing clinch & grappling.
* **Plain-English Tactical Setups**: Queue brief setups onto the Encounter Clock (**Draw Opening**, **Coiled Stance**, **Weapon Bind**, **Angle Step**), voided by real wound damage or non-shield forced defenses.
* **Responder Actions & Footwork**: Choose **Weapon / Arm Parry**, **Shield Block**, **Slip / Evade**, **Counter-Strike / Opposition** (*Meisterhau / Suriage / Slip-Cross* — single-tempo opposed defense that cleanly deflects & counters, locks into a Bind on partial opposition, or risks a hit on failure!), **Stop-Hit / Trade** (interrupts slow wind-ups or causes a **Double Hit**), **Crash Inside (Clinch)**, or **Caught / No Defense**, paired with **Hold Ground**, **Give Ground**, or **Step In / Circle**.
* **Staged Queueing & Reflexive Defense Precedence**: Click **Resolve Exchange** for instant resolution or **Queue** to stage any standing melee attack onto the Encounter Clock — when its wind-up completes on **Next Event**, the workbench opens pre-filled so players can input their physical attack/defense `d100` rolls before clicking **Resolve Exchange**. When a chosen active defense (**Weapon Parry**, **Shield Block**, **Slip / Evade**, **Stop-Hit**, **Crash Inside**) is queued, **`queueTargetMeleeDefenseInFront()`** places `React: ...` **at the very front** of the defender's queue ahead of active OODA decision time and any existing queued actions/moves (delaying them cleanly until the defense resolves).
* **Melee Advanced Overrides & Inline SVG Trauma Cards**: Toggle **Advanced ▾** on the Melee Panel to inspect/override target **Cover**, **Body Armor**, **Helmet**, strike energy/mode, and knockdown parameters — matching the Ballistics workbench. Every landed blow evaluates posture- & species-accurate SVG silhouette anatomy, non-ballistic armor defeat, penetration depth, bleed rate, Incap %, and **Knockdown %**; click **Apply Wound** right on the card to commit damage into Medical.

## 4. Clinch & Ground Grappling (`Clinch & Ground` Sub-View)
* **1v1 & 2v1 Clinch Clusters**: Start a standing clinch, crash inside a swing, or click **Join Target's Clinch (2v1)** with a nearby ally for combined leverage (`+42%` first helper).
* **7-Step Positional Ladder**: `Standing Tie-Up` → `Dominant Clinch` → `Back Clinch` → `Ground: Guard` → `Side Control` → `Full Mount` → `Back Control` (grounded positions automatically set targets `Prone` on the map).
* **Grapple Actions** (Instant or **Queue on Clock**):
  * **Control / Pin Weapon Arm**: Lock 2-on-1 wrist control to block enemy weapon strikes (or free your pinned arm).
  * **Takedown / Throw**: Dump target `Prone` with a Ground Slam trauma card.
  * **Advance Position / Sweep**: Climb positional control or reverse from underneath.
  * **Clinch Strike**: Close-range knee/elbow or short blade (`long weapons blocked` inside clinch).
  * **Blood Choke & Joint Lock**: Lock vascular carotid chokes (`~7–9 s` to unconsciousness) or arm/shoulder locks (`~4.5 s` to break) that tick live on the **Encounter Clock** straight into **Medical**.
  * **Armed Clinch (*Ringen am Schwert* / *Kumi-uchi* / CQB)**: Execute **Hilt / Pommel / Butt Strikes** (*Knaufschlag / Tsuka-ate*, valid even with long weapons), **Weapon-Lever Hook / Trips**, **Weapon-Lever Arm Locks (*Schwerthebel*)**, and **Armor-Gap Dagger / Tanto Finishes** (*Rondel / Yoroi-doshi*) from Dominant/Ground Control to bypass rigid plate.
  * **Disarm** & **Break Free**: Strip pinned weapons or shove back `~1.25 m` to return to Standing Exchange.

---
[← Ballistics & Explosives](ballistics-and-explosives.md) · [Next: Medical, Burns, Visibility & Animals →](medical-and-environment.md)
