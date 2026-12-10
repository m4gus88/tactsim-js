import { TERRAIN_PRESETS } from '../terrain.js';
import { MAP_OBJECT_CATEGORIES, MAP_OBJECT_PRESETS } from '../map-objects.js';

export const SVG_NS = 'http://www.w3.org/2000/svg';

export function createSvgEl(tag, attrs, parent) {
  const el = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
  if (parent) parent.appendChild(el);
  return el;
}

export const mapViewState = {
  svgEl: null,
  dbRef: null,
  callbacks: null,
  drag: null,
  hoverWorldPt: null,
  brushEl: null
};

export function populateTerrainTypeSelect(selectEl) {
  if (!selectEl || selectEl.options.length > 0) return;
  Object.values(TERRAIN_PRESETS).forEach((preset) => {
    const opt = document.createElement('option');
    opt.value = preset.key;
    opt.textContent = `${preset.label} (${preset.moveMult.toFixed(2)}x Spd)`;
    selectEl.appendChild(opt);
  });
}

export function populateMapObjectPresetSelect(selectEl) {
  if (!selectEl || selectEl.options.length > 0) return;
  MAP_OBJECT_CATEGORIES.forEach((cat) => {
    const grp = document.createElement('optgroup');
    grp.label = cat.label;
    Object.values(MAP_OBJECT_PRESETS)
      .filter((p) => p.category === cat.key)
      .forEach((p) => {
        const opt = document.createElement('option');
        opt.value = p.key;
        opt.textContent = p.label;
        grp.appendChild(opt);
      });
    if (grp.children.length > 0) selectEl.appendChild(grp);
  });
}

export function clientToWorldM(svgEl, clientX, clientY) {
  const ctm = svgEl.getScreenCTM();
  if (!ctm) return null;
  const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
  return { xM: pt.x, yM: -pt.y };
}

export function formatDeg(deg) {
  return String(((Math.round(deg) % 360) + 360) % 360).padStart(3, '0') + '°';
}
