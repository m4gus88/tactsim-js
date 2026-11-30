# Session Handoff — Current State & Next Steps

## What Was Completed in Previous Sessions
1. **Core Tactical Workbench & Master Encounter Clock:**
   * Continuous time tracker (`T+ MM:SS.Xs`) with `+0.1s`, `+1.0s`, and `Next Event` advancement across queued combatant actions.
   * Tabbed Data Manager (`Characters`, `Weapons`, `Ammunition`, `Environment`) with `localStorage` persistence and JSON import/export.
2. **External Ballistics Solver (`js/ballistics.js`):**
   * 4th-order Runge-Kutta (`dt = 0.001s`) trajectory integration using G1 and G7 Mach-vs-Cd drag tables (`LB_IN2_TO_KG_M2 = 703.06958`).
   * Moist air density and speed of sound calculation from temperature, barometric pressure, and relative humidity.
   * Meteorological wind vector decomposition, 3D Coriolis acceleration, and gyroscopic spin drift.
   * Binary-search zero angle solver using `shooter.zeroRangeM`, plus toggleable **Zeroed Sight Offset** vs. **Raw Bore Line** display.
3. **Modular HTML/SVG Refactor & SVG-Driven Hit Detection:**
   * Split monolithic HTML into `partials/{tracker,ballistics,timeline,modals}.html` using `<template>` cloning in `js/ui.js`.
   * Extracted 9 aiming-stance silhouettes (`{standing,crouched,prone}-{front,oblique,side}.svg`) into `assets/silhouettes/`.
   * Implemented `detectHitZoneFromSvg()` in `js/ui.js` using `shape.isPointInFill(new DOMPoint(unscaledX, unscaledY))` prioritized by anatomical zone (`ZONE_PRIORITY`), scaled dynamically by `target.heightCm / 175`.
   * Moved `zeroRangeM` from `weapons` to `combatants` across `js/data.js`, `partials/modals.html`, `js/ui.js`, `js/ballistics.js`, and `js/app.js`.

## Known Quick Polish Items to Verify
* **On-Card Zero Range Control:** Consider adding a quick inline `Zero (m)` input or readout on the active shooter's Combatant Tracker card (`partials/tracker.html` + `js/ui.js`) so GMs can adjust optic zero mid-encounter without opening the Data Manager modal.
* **SVG Namespace Consistency:** Ensure `const NS = 'http://w3.org';` in `js/ui.js` remains a plain string literal.

## Planned Feature Roadmap (In Priority Order)
1. **Aim Point Selector:**
   * Add an aim-point selector (`Center Mass`, `Head`, `Neck`, `Pelvis`, or custom `(X, Y)` cm offset) in `partials/ballistics.html` so the shooter can shift the reticle `(0, 0)` onto a specific anatomical target zone (scaled by target posture and height).
2. **Internal Ballistics Module (`js/internal-ballistics.js`):**
   * Model chamber pressure curve, propellant burn rate, and barrel length effects on actual muzzle velocity rather than relying solely on static ammo velocity + flat percentage modifier.
3. **Terminal Ballistics & Armor Penetration Module (`js/terminal.js`):**
   * Compute impact kinetic energy density, sectional energy, NIJ/RHA armor penetration vs. defeat, bullet expansion/fragmentation thresholds, and tabletop shock/impairment/bleeding modifiers mapped to the hit zone returned by `detectHitZoneFromSvg()`.
4. **Stealth, Acoustics & Detection Module:**
   * Model supersonic crack vs. subsonic muzzle blast dB attenuation over distance, suppressor reduction, and visual/thermal spotting thresholds based on posture, cover, and lighting.
