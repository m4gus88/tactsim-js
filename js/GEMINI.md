# tactsim-js — Project Context & Engineering Guidelines

## Project Overview
`tactsim-js` is a deterministic, physics-driven Game Master (GM) workbench for running realistic tactical tabletop RPGs (inspired by *Phoenix Command* and *GURPS*). It replaces traditional tabletop abstractions and hit-point pools with continuous real-time action timelines and real-world physical simulation models.

## Tech Stack & Strict Architectural Rules
* **Zero Build Step:** Pure vanilla HTML5, CSS3, and modular ES2022+ JavaScript (`<script type="module">`). Do not introduce npm bundlers, React, TypeScript, or external runtime dependencies.
* **Offline-First & Portable:** All state persists in `localStorage` (`ballistica_ttrpg_db_v1`) with full JSON export/import support so the app runs cleanly on static hosting (GitHub Pages) or a local HTTP server.
* **Zero HTML Strings in JavaScript:**
  * UI layouts live in `partials/*.html` and are mounted asynchronously at startup by `js/loader.js`.
  * Repeated UI elements (combatant cards, swimlane rows, action chips, Data Manager forms) live inside native `<template>` tags in the HTML partials. `js/ui.js` clones them via `tpl.content.cloneNode(true)` and populates text/values via DOM APIs—never concatenate HTML strings inside `.js` files.
  * Target silhouettes live as standalone `.svg` files in `assets/silhouettes/` with `data-zone` attributes on anatomical shapes. Hit detection uses native browser `shape.isPointInFill(new DOMPoint(x, y))` directly against the SVG geometry rather than hardcoded coordinate math.

## Directory Structure
```text
tactsim-js/
├── index.html                  # Slim layout shell + top clock bar + partial mount points
├── partials/
│   ├── tracker.html            # Combatant Tracker panel + <template id="tpl-combatant-card">
│   ├── ballistics.html         # External Ballistics Simulator inputs, readout & target box
│   ├── timeline.html           # Collapsible Action Timeline drawer + swimlane/chip templates
│   └── modals.html             # Data Manager & Queue Action modals + form templates
├── assets/
│   └── silhouettes/            # 9 standalone .svg files: {standing,crouched,prone}-{front,oblique,side}.svg
├── css/
│   └── styles.css              # Dark tactical theme (#12161b bg, #1b2128 panels, #d99b38 amber, #d9534f danger)
└── js/
    ├── loader.js               # Async loader for HTML partials + cached SVG silhouette loader
    ├── data.js                 # Default presets, schemas, localStorage persistence & JSON I/O
    ├── ballistics.js           # Pure physics & RK4 solver (zero DOM dependencies, SI units internally)
    ├── ui.js                   # Template cloning, SVG target mounting, isPointInFill hit detection & forms
    └── app.js                  # State controller, encounter clock loop, event binding & init()
```

## Domain & Physics Conventions
* **Internal Units:** `js/ballistics.js` computes in metric SI (`m`, `m/s`, `kg`, `Pa`, `J`, `rad`) and converts shooter inputs (`grains`, `mm`, `inches`, `hPa`, `°C`, `°`) at the solver boundary.
* **Combatant-Owned Zero:** `zeroRangeM` belongs to the `combatant` object (reflecting an individual shooter's optic zero), not the `weapon` object.
* **TTRPG Mechanics Framing:** Frame terminal ballistics and trauma mechanics in objective physical and tabletop game terms (kinetic energy density, sectional density, RHA/NIJ armor penetration thresholds, permanent/temporary cavity dimensions in ballistic gelatin, and GURPS/Phoenix Command shock, incapacitation, and impairment modifiers).
