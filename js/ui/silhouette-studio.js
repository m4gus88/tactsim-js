/**
 * DOM & SVG Rendering / Geometry Helpers for the Multi-Angle Silhouette Studio (`partials/modals/silhouette-studio.html`).
 * Uses native SVG DOM APIs and `<template>` cloning with zero HTML strings.
 */

import { TISSUE_PROPERTIES } from '../terminal.js';
import { VEHICLE_ARMOR_MATERIALS } from '../vehicle-weapons.js';

export const SVG_NS = 'http://www.w3.org/2000/svg';

export function createStudioSvgEl(tag, attrs = {}, parent = null) {
  const el = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([k, v]) => {
    if (v !== null && v !== undefined) el.setAttribute(k, String(v));
  });
  if (parent) parent.appendChild(el);
  return el;
}

export function initSilhouetteStudioDropdowns() {
  const populateTissue = (selId) => {
    const sel = document.getElementById(selId);
    if (!sel || sel.options.length > 0) return;
    Object.entries(TISSUE_PROPERTIES).forEach(([k, spec]) => {
      sel.add(new Option(spec.label || k, k));
    });
  };
  populateTissue('ss-ts-tissue');
  populateTissue('ss-to-tissue');

  const matSel = document.getElementById('ss-va-mat');
  if (matSel && matSel.options.length === 0) {
    Object.entries(VEHICLE_ARMOR_MATERIALS).forEach(([k, m]) => {
      matSel.add(new Option(m.label || k, k));
    });
  }
}

export function parseViewBox(vbStr = '-150 -150 300 300') {
  const parts = String(vbStr || '-150 -150 300 300').trim().split(/[\s,]+/).map(Number);
  if (parts.length === 4 && parts.every(Number.isFinite) && parts[2] > 0 && parts[3] > 0) {
    return { x: parts[0], y: parts[1], w: parts[2], h: parts[3] };
  }
  return { x: -150, y: -150, w: 300, h: 300 };
}

export function renderStudioGrid(gridEl, viewBoxStr, showGrid = true) {
  if (!gridEl) return;
  gridEl.replaceChildren();
  if (!showGrid) return;
  const vb = parseViewBox(viewBoxStr);
  const step = vb.w > 350 ? 50 : 25;
  const xStart = Math.ceil(vb.x / step) * step;
  const yStart = Math.ceil(vb.y / step) * step;

  for (let gx = xStart; gx <= vb.x + vb.w; gx += step) {
    createStudioSvgEl('line', {
      x1: gx, y1: vb.y, x2: gx, y2: vb.y + vb.h,
      stroke: gx === 0 ? '#3b4a5e' : '#1b2430',
      'stroke-width': gx === 0 ? 1.1 : 0.6
    }, gridEl);
  }
  for (let gy = yStart; gy <= vb.y + vb.h; gy += step) {
    createStudioSvgEl('line', {
      x1: vb.x, y1: gy, x2: vb.x + vb.w, y2: gy,
      stroke: gy === 0 ? '#3b4a5e' : '#1b2430',
      'stroke-width': gy === 0 ? 1.1 : 0.6
    }, gridEl);
  }
  createStudioSvgEl('circle', { cx: 0, cy: 0, r: vb.w > 350 ? 3.5 : 2, fill: 'none', stroke: '#d99b38', 'stroke-width': 0.8, opacity: 0.7 }, gridEl);
}

export function getShapeEditLayerType(el) {
  if (!el) return 'shell';
  const layerGroup = el.closest('[data-layer]');
  const dl = layerGroup?.getAttribute('data-layer');
  if (dl === 'anatomy' || dl === 'internals') return 'internal';
  if (dl === 'detail') return 'detail';
  return 'shell';
}

export function listEditableShapes(workLayer, mode = 'target') {
  if (!workLayer) return [];
  const raw = Array.from(workLayer.querySelectorAll('path, polygon, rect, ellipse, circle'));
  return raw.map((el, idx) => {
    const layer = getShapeEditLayerType(el);
    let badge = 'Shell';
    let label = el.tagName.toLowerCase();
    if (layer === 'detail') {
      badge = 'Detail';
      label = `${el.tagName.toLowerCase()} stroke`;
    } else if (layer === 'internal') {
      if (mode === 'vehicle') {
        if (el.hasAttribute('data-seat-role')) {
          badge = 'Seat';
          label = el.getAttribute('data-seat-label') || el.getAttribute('data-seat-role') || 'Seat';
        } else {
          badge = 'Mod';
          label = el.getAttribute('data-module-label') || el.getAttribute('data-module') || 'Module';
        }
      } else {
        badge = 'Organ';
        const org = el.getAttribute('data-organ') || 'Organ';
        const tis = el.getAttribute('data-tissue') || 'muscle';
        label = `${org} (${tis})`;
      }
    } else if (mode === 'vehicle') {
      badge = el.hasAttribute('data-wheel-key') ? 'Wheel' : 'Armor';
      const az = el.getAttribute('data-armor-zone') || 'Hull Plate';
      const mm = el.getAttribute('data-thickness-mm') || '?';
      label = `${az} (${mm}mm)`;
    } else {
      badge = 'Zone';
      const zn = el.getAttribute('data-zone') || 'Untagged';
      const lm = el.getAttribute('data-limb');
      label = lm ? `${zn} [${lm}]` : zn;
    }
    return { el, idx, layer, badge, label };
  });
}

export function renderShapeList(listEl, shapes, selectedEl, onSelect) {
  if (!listEl) return;
  const tpl = document.getElementById('tpl-ss-shape-row');
  if (!tpl) return;
  listEl.replaceChildren();
  shapes.forEach((item) => {
    const frag = tpl.content.cloneNode(true);
    const btn = frag.querySelector('.ss-shape-row');
    const bSpan = frag.querySelector('.ss-shape-badge');
    const nSpan = frag.querySelector('.ss-shape-name');
    if (bSpan) bSpan.textContent = item.badge;
    if (nSpan) nSpan.textContent = item.label;
    if (btn) {
      btn.classList.toggle('is-selected', item.el === selectedEl);
      btn.addEventListener('click', () => onSelect?.(item.el));
    }
    listEl.appendChild(frag);
  });
}

export function parsePolygonPoints(el) {
  const raw = (el?.getAttribute('points') || '').trim();
  if (!raw) return [];
  const nums = raw.split(/[\s,]+/).map(Number).filter(Number.isFinite);
  const pts = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    pts.push({ x: nums[i], y: nums[i + 1] });
  }
  return pts;
}

export function setPolygonPoints(el, pts) {
  if (!el) return;
  el.setAttribute('points', pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '));
}

export function parseLeadingTranslate(el) {
  const tr = el?.getAttribute('transform') || '';
  const m = tr.match(/^\s*translate\(\s*([-+0-9.eE]+)[\s,]+([-+0-9.eE]+)\s*\)(.*)$/);
  if (m) {
    return { tx: parseFloat(m[1]) || 0, ty: parseFloat(m[2]) || 0, rest: m[3] || '' };
  }
  return { tx: 0, ty: 0, rest: tr };
}

export function translateSvgElement(el, dx, dy) {
  if (!el || (!dx && !dy)) return;
  const tag = el.tagName.toLowerCase();
  if (tag === 'rect') {
    const x = parseFloat(el.getAttribute('x')) || 0;
    const y = parseFloat(el.getAttribute('y')) || 0;
    el.setAttribute('x', (x + dx).toFixed(1));
    el.setAttribute('y', (y + dy).toFixed(1));
  } else if (tag === 'circle' || tag === 'ellipse') {
    const cx = parseFloat(el.getAttribute('cx')) || 0;
    const cy = parseFloat(el.getAttribute('cy')) || 0;
    el.setAttribute('cx', (cx + dx).toFixed(1));
    el.setAttribute('cy', (cy + dy).toFixed(1));
  } else if (tag === 'polygon' || tag === 'polyline') {
    const pts = parsePolygonPoints(el).map((p) => ({ x: p.x + dx, y: p.y + dy }));
    setPolygonPoints(el, pts);
  } else {
    const { tx, ty, rest } = parseLeadingTranslate(el);
    const nextRest = rest.trim() ? ' ' + rest.trim() : '';
    el.setAttribute('transform', `translate(${(tx + dx).toFixed(1)}, ${(ty + dy).toFixed(1)})${nextRest}`);
  }
}

export function getElementCanvasBBox(el, canvasEl) {
  if (!el) return null;
  try {
    const b = el.getBBox();
    // Apply any transform matrix relative to canvas root if wrapped (e.g. imported <g transform="scale(...)">)
    const ctm = el.getCTM?.();
    const rootCtm = canvasEl?.getCTM?.();
    if (ctm && rootCtm) {
      const inv = rootCtm.inverse();
      const rel = inv.multiply(ctm);
      const p1 = new DOMPoint(b.x, b.y).matrixTransform(rel);
      const p2 = new DOMPoint(b.x + b.width, b.y + b.height).matrixTransform(rel);
      return {
        x: Math.min(p1.x, p2.x),
        y: Math.min(p1.y, p2.y),
        width: Math.abs(p2.x - p1.x),
        height: Math.abs(p2.y - p1.y)
      };
    }
    return b;
  } catch (_) {
    return null;
  }
}

export function renderSelectionHandles(handlesLayer, canvasEl, selectedEl, polyDraftPts = [], testHitPt = null, viewBoxStr = '-150 -150 300 300') {
  if (!handlesLayer) return;
  handlesLayer.replaceChildren();
  const vb = parseViewBox(viewBoxStr);
  const scaleU = vb.w / 300;
  const hR = 3.6 * scaleU;
  const strokeW = 1.2 * scaleU;

  if (selectedEl) {
    const bbox = getElementCanvasBBox(selectedEl, canvasEl);
    if (bbox) {
      createStudioSvgEl('rect', {
        x: bbox.x, y: bbox.y, width: Math.max(1, bbox.width), height: Math.max(1, bbox.height),
        fill: 'none', stroke: '#f59e0b', 'stroke-width': strokeW,
        'stroke-dasharray': `${3 * scaleU} ${2 * scaleU}`,
        'pointer-events': 'none'
      }, handlesLayer);
    }

    const tag = selectedEl.tagName.toLowerCase();
    const hasCustomTransform = Boolean((selectedEl.getAttribute('transform') || '').trim() || selectedEl.closest('g[transform]'));

    if (!hasCustomTransform && tag === 'polygon') {
      const pts = parsePolygonPoints(selectedEl);
      pts.forEach((p, idx) => {
        createStudioSvgEl('circle', {
          cx: p.x, cy: p.y, r: hR,
          fill: '#fbbf24', stroke: '#111827', 'stroke-width': strokeW * 0.9,
          'data-ss-handle': 'poly-vert',
          'data-ss-vidx': idx,
          style: 'cursor:pointer;'
        }, handlesLayer);
        const next = pts[(idx + 1) % pts.length];
        createStudioSvgEl('circle', {
          cx: (p.x + next.x) * 0.5, cy: (p.y + next.y) * 0.5, r: hR * 0.68,
          fill: '#38bdf8', stroke: '#0f172a', 'stroke-width': strokeW * 0.7,
          'data-ss-handle': 'poly-mid',
          'data-ss-vidx': idx,
          style: 'cursor:copy;'
        }, handlesLayer);
      });
    } else if (!hasCustomTransform && tag === 'rect') {
      const rx = parseFloat(selectedEl.getAttribute('x')) || 0;
      const ry = parseFloat(selectedEl.getAttribute('y')) || 0;
      const rw = parseFloat(selectedEl.getAttribute('width')) || 10;
      const rh = parseFloat(selectedEl.getAttribute('height')) || 10;
      [
        { k: 'nw', x: rx, y: ry },
        { k: 'ne', x: rx + rw, y: ry },
        { k: 'se', x: rx + rw, y: ry + rh },
        { k: 'sw', x: rx, y: ry + rh }
      ].forEach((c) => {
        createStudioSvgEl('rect', {
          x: c.x - hR * 0.85, y: c.y - hR * 0.85, width: hR * 1.7, height: hR * 1.7,
          fill: '#fbbf24', stroke: '#111827', 'stroke-width': strokeW * 0.8,
          'data-ss-handle': 'rect-corner',
          'data-ss-corner': c.k,
          style: 'cursor:nwse-resize;'
        }, handlesLayer);
      });
    } else if (!hasCustomTransform && (tag === 'ellipse' || tag === 'circle')) {
      const cx = parseFloat(selectedEl.getAttribute('cx')) || 0;
      const cy = parseFloat(selectedEl.getAttribute('cy')) || 0;
      const rx = tag === 'circle' ? (parseFloat(selectedEl.getAttribute('r')) || 10) : (parseFloat(selectedEl.getAttribute('rx')) || 10);
      const ry = tag === 'circle' ? rx : (parseFloat(selectedEl.getAttribute('ry')) || 10);
      [
        { k: 'rx', x: cx + rx, y: cy },
        { k: 'ry', x: cx, y: cy + ry }
      ].forEach((c) => {
        createStudioSvgEl('circle', {
          cx: c.x, cy: c.y, r: hR,
          fill: '#fbbf24', stroke: '#111827', 'stroke-width': strokeW * 0.8,
          'data-ss-handle': 'ellipse-axis',
          'data-ss-axis': c.k,
          style: 'cursor:ew-resize;'
        }, handlesLayer);
      });
    }
  }

  if (Array.isArray(polyDraftPts) && polyDraftPts.length > 0) {
    createStudioSvgEl('polyline', {
      points: polyDraftPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
      fill: 'none', stroke: '#38bdf8', 'stroke-width': strokeW * 1.1,
      'stroke-dasharray': `${3 * scaleU} ${2 * scaleU}`,
      'pointer-events': 'none'
    }, handlesLayer);
    polyDraftPts.forEach((p, idx) => {
      createStudioSvgEl('circle', {
        cx: p.x, cy: p.y, r: idx === 0 ? hR * 1.25 : hR * 0.85,
        fill: idx === 0 ? '#22c55e' : '#38bdf8',
        stroke: '#0f172a', 'stroke-width': strokeW * 0.8,
        'pointer-events': 'none'
      }, handlesLayer);
    });
  }

  if (testHitPt) {
    const rM = 5 * scaleU;
    createStudioSvgEl('circle', { cx: testHitPt.x, cy: testHitPt.y, r: rM, fill: 'none', stroke: '#ef4444', 'stroke-width': strokeW * 1.3, 'pointer-events': 'none' }, handlesLayer);
    createStudioSvgEl('line', { x1: testHitPt.x - rM * 1.5, y1: testHitPt.y, x2: testHitPt.x + rM * 1.5, y2: testHitPt.y, stroke: '#ef4444', 'stroke-width': strokeW, 'pointer-events': 'none' }, handlesLayer);
    createStudioSvgEl('line', { x1: testHitPt.x, y1: testHitPt.y - rM * 1.5, x2: testHitPt.x, y2: testHitPt.y + rM * 1.5, stroke: '#ef4444', 'stroke-width': strokeW, 'pointer-events': 'none' }, handlesLayer);
  }
}

export function renderShapeInspector(selectedEl, mode = 'target') {
  const emptyEl = document.getElementById('ss-insp-empty');
  const tsEl = document.getElementById('ss-insp-target-shell');
  const toEl = document.getElementById('ss-insp-target-organ');
  const vaEl = document.getElementById('ss-insp-veh-armor');
  const viEl = document.getElementById('ss-insp-veh-internal');
  [emptyEl, tsEl, toEl, vaEl, viEl].forEach((el) => el?.classList.add('hidden'));

  if (!selectedEl) {
    emptyEl?.classList.remove('hidden');
    return;
  }

  const layer = getShapeEditLayerType(selectedEl);
  if (layer === 'detail') {
    emptyEl?.classList.remove('hidden');
    if (emptyEl) emptyEl.textContent = 'Detail decorative stroke selected (non-blocking). Use Bring Forward / Send Back or Delete, or select a Zone / Organ / Module shape.';
    return;
  }

  const setV = (id, v) => {
    const el = document.getElementById(id);
    if (el && document.activeElement !== el) el.value = v ?? '';
  };

  if (mode === 'target') {
    if (layer === 'internal') {
      toEl?.classList.remove('hidden');
      setV('ss-to-organ', selectedEl.getAttribute('data-organ') || 'Organ');
      setV('ss-to-tissue', selectedEl.getAttribute('data-tissue') || 'heart');
      const zr = (selectedEl.getAttribute('data-z-ranges') || '4.0-14.0').split(',')[0].split('-').map(Number);
      setV('ss-to-z0', Number.isFinite(zr[0]) ? zr[0] : 4.0);
      setV('ss-to-z1', Number.isFinite(zr[1]) ? zr[1] : 14.0);
      setV('ss-to-limb', selectedEl.getAttribute('data-limb') || '');
      const f = selectedEl.getAttribute('fill') || '#c93b4b';
      setV('ss-to-fill', /^#[0-9a-f]{6}$/i.test(f) ? f : '#c93b4b');
    } else {
      tsEl?.classList.remove('hidden');
      setV('ss-ts-zone', selectedEl.getAttribute('data-zone') || 'Thorax (Center Mass)');
      setV('ss-ts-depth', selectedEl.getAttribute('data-depth-cm') || 22);
      setV('ss-ts-skin', selectedEl.getAttribute('data-skin-cm') || 0.3);
      setV('ss-ts-tissue', selectedEl.getAttribute('data-fill-tissue') || 'muscle');
      setV('ss-ts-limb', selectedEl.getAttribute('data-limb') || '');
      const f = selectedEl.getAttribute('fill') || '#3b4654';
      setV('ss-ts-fill', /^#[0-9a-f]{6}$/i.test(f) ? f : '#3b4654');
    }
  } else {
    if (layer === 'internal') {
      viEl?.classList.remove('hidden');
      const isSeat = selectedEl.hasAttribute('data-seat-role');
      setV('ss-vi-kind', isSeat ? 'seat' : 'module');
      document.querySelectorAll('[data-vi-mod]').forEach((el) => el.classList.toggle('hidden', isSeat));
      document.querySelectorAll('[data-vi-seat]').forEach((el) => el.classList.toggle('hidden', !isSeat));
      setV('ss-vi-mod', selectedEl.getAttribute('data-module') || 'engine');
      setV('ss-vi-seat', selectedEl.getAttribute('data-seat-role') || 'driver');
      setV('ss-vi-label', isSeat
        ? (selectedEl.getAttribute('data-seat-label') || 'Driver')
        : (selectedEl.getAttribute('data-module-label') || 'Engine Block'));
      const zr = (selectedEl.getAttribute('data-z-ranges') || '0.20-0.80').split(',')[0].split('-').map(Number);
      setV('ss-vi-z0', Number.isFinite(zr[0]) ? zr[0] : 0.20);
      setV('ss-vi-z1', Number.isFinite(zr[1]) ? zr[1] : 0.80);
      const f = selectedEl.getAttribute('fill') || (isSeat ? '#f59e0b' : '#ef4444');
      setV('ss-vi-fill', /^#[0-9a-f]{6}$/i.test(f) ? f : '#ef4444');
    } else {
      vaEl?.classList.remove('hidden');
      setV('ss-va-zone', selectedEl.getAttribute('data-armor-zone') || 'Hull Plate');
      setV('ss-va-mat', selectedEl.getAttribute('data-material') || 'rha_steel');
      setV('ss-va-thick', selectedEl.getAttribute('data-thickness-mm') || 4.0);
      setV('ss-va-slope', selectedEl.getAttribute('data-slope-deg') || 15);
      setV('ss-va-era', selectedEl.getAttribute('data-era') === 'true' ? 'true' : 'false');
      setV('ss-va-wheel', selectedEl.getAttribute('data-wheel-key') || '');
      const f = selectedEl.getAttribute('fill') || '#3b4757';
      setV('ss-va-fill', /^#[0-9a-f]{6}$/i.test(f) ? f : '#3b4757');
    }
  }
}

export function serializeWorkLayerMarkup(workLayer) {
  if (!workLayer) return '';
  const ser = new XMLSerializer();
  return Array.from(workLayer.childNodes)
    .map((node) => ser.serializeToString(node))
    .join('\n')
    .replace(/\s+xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, '');
}
