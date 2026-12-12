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

## 3. Initiative, Standing Exchanges & Footwork
* **Initiative & Tempo**: Fights start at **`Neutral Tempo`**—**anyone can always act** (no rigid turn lock).
  * **Initiative (`3.0 s` TTL)**: Earned by winning a Measure Press, Beat/Bind, or landing a hit (`+5% Hit`, `+0.04s` opponent reaction pressure, `+8%` Bind/Clinch edge).
  * **Counter-Opening (`2.5 s` TTL)**: Stolen by scoring a **Clean Parry**, **Clean Slip**, stuffing a clinch, or slipping a bind (`-22%` faster wind-up, `+10% Hit`, `-10%` enemy Def), lighting up the one-click **`⇄ Counter / Swap`** button.
* **Lead Actions**:
  * **Strike** / **Feint & Strike** (**Technique**, `Swing` with `12:00–10:30` line or `Thrust`, Target Region, and `Snap` / `Balanced` / `Heavy` Commitment).
  * **Martial Arts Styles & Style-Gated Techniques**: Assign fighting styles on each combatant in **Data Manager → Characters** (`Boxing`, `Muay Thai`, `Judo / Wrestling`, `BJJ`, `Military Combatives`, `Knightly / HEMA Longsword`, `Fencing / Rapier`, `Sword & Shield`, `Spear & Polearm`, `Kenjutsu`). Styles grant passive biomechanics and unlock matching **Techniques** (`Jab`, `Teep Push Kick` knockback, `Low Leg Kick`, `Elbow/Knee`, `Half-Sword` armor-gap thrust, `Mordhau` pommel smash, `Deep Lunge`, `Shield Bash`, `Halberd Hook`, `Iaijutsu`) and **Defense Techs** (`Bob & Weave Slip`, `Shin Frame`, `Sprawl & Ukemi Breakfall`, `Master Guard`, `Shield Wall`). Incompatible or unlearned styles lock clearly until trained or equipped.
  * **Press & Close Distance**: Contested **Measure & Initiative** `d100` roll (Reach + Agility/Load + Skill + Cornering) that shifts both tokens on the map and checks for **Entry Intercepts** if crossing into a longer weapon.
  * **Beat / Bind Weapon**: Displaces opponent guard (`-18% Parry / -12% Shield` on next strike) or grants them a Counter-Opening if they disengage.
  * **Crash to Clinch / Grab**: Forces entry into standing clinch & grappling.
* **Plain-English Tactical Setups**: Queue brief setups onto the Encounter Clock (**Draw Opening**, **Coiled Stance**, **Weapon Bind**, **Angle Step**), voided by real wound damage or non-shield forced defenses.
* **Responder Actions & Footwork**: Choose **Weapon Parry**, **Shield Block**, **Slip / Evade**, **Stop-Hit / Counter** (can cleanly interrupt a slow wind-up *or* produce a realistic **Double Hit**!), **Crash Inside (Clinch)**, or **Caught / No Defense**, paired with **Hold Ground**, **Give Ground** (steps back on the map), or **Step In / Circle** (physically steps laterally offline + inward around the attacker to cut angles on the map!).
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
  * **Disarm** & **Break Free**: Strip pinned weapons or shove back `~1.25 m` to return to Standing Exchange.

---
[← Ballistics & Explosives](ballistics-and-explosives.md) · [Next: Medical, Burns, Visibility & Animals →](medical-and-environment.md)
