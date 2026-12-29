import {
  ECONOMY_ERAS,
  ECONOMY_MARKETS,
  ECONOMY_QUALITIES,
  ECONOMY_CATEGORIES,
  normalizeEconomyState,
  evaluateEconomyCatalog
} from '../economy.js';

let ecoSelectsPopulated = false;

function fillSelectFromMap(id, mapObj, skipKeys = []) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  Object.entries(mapObj).forEach(([k, spec]) => {
    if (skipKeys.includes(k)) return;
    el.add(new Option(spec.label || k, k));
  });
}

function ensureEconomySelectsPopulated() {
  if (ecoSelectsPopulated) return;
  if (!document.getElementById('eco-era')) return;
  fillSelectFromMap('eco-era', ECONOMY_ERAS);
  fillSelectFromMap('eco-market', ECONOMY_MARKETS);
  fillSelectFromMap('eco-quality', ECONOMY_QUALITIES);
  fillSelectFromMap('eco-category', ECONOMY_CATEGORIES);
  fillSelectFromMap('eco-new-category', ECONOMY_CATEGORIES, ['all']);
  ecoSelectsPopulated = true;
}

export function readEconomyModalInputs(prevState, settings = null, { eraManuallyChanged = false } = {}) {
  const base = normalizeEconomyState(prevState, settings);
  const valStr = (id, fb = '') => {
    const el = document.getElementById(id);
    return el ? String(el.value ?? fb) : fb;
  };
  const valChk = (id, fb = false) => {
    const el = document.getElementById(id);
    return el ? Boolean(el.checked) : fb;
  };
  const rawWage = document.getElementById('eco-custom-wage')?.value;
  const parsedWage = rawWage !== undefined && String(rawWage).trim() !== '' ? parseFloat(rawWage) : null;
  const syncChk = eraManuallyChanged ? false : valChk('eco-sync-settings', base.syncWithSettings);

  return normalizeEconomyState(Object.assign({}, base, {
    eraKey: valStr('eco-era', base.eraKey),
    syncWithSettings: syncChk,
    marketKey: valStr('eco-market', base.marketKey),
    qualityKey: valStr('eco-quality', base.qualityKey),
    categoryFilter: valStr('eco-category', base.categoryFilter),
    searchQuery: valStr('eco-search', base.searchQuery),
    includeDbGear: valChk('eco-include-db', base.includeDbGear),
    customCurrency: valStr('eco-custom-currency', base.customCurrency),
    customMonthlyWage: Number.isFinite(parsedWage) && parsedWage > 0 ? parsedWage : null
  }), settings);
}

export function renderEconomyAiState({ hasKey, model, statusMsg = '', statusKind = '', busy = false }) {
  const badge = document.getElementById('eco-ai-key-status');
  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'gemini'})` : 'API Key Needed';
    badge.classList.toggle('is-ready', Boolean(hasKey));
  }
  const btnFill = document.getElementById('btn-eco-ai-fill');
  if (btnFill) {
    btnFill.disabled = Boolean(busy);
    btnFill.textContent = busy ? 'Estimating...' : 'Estimate & Add';
  }
  const statusEl = document.getElementById('eco-ai-status');
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.toggle('is-ok', statusKind === 'ok');
    statusEl.classList.toggle('is-err', statusKind === 'err');
  }
}

export function renderEconomyModal(ecoState, db, settings, callbacks = {}, feedbackMsg = '') {
  const modal = document.getElementById('economy-modal');
  if (!modal) return null;
  ensureEconomySelectsPopulated();
  const ev = evaluateEconomyCatalog(ecoState, db, settings);
  const s = ev.state;

  const setField = (id, value) => {
    const el = document.getElementById(id);
    if (!el || document.activeElement === el) return;
    if (el.type === 'checkbox') el.checked = Boolean(value);
    else el.value = value === null || value === undefined ? '' : String(value);
  };
  const setText = (id, txt) => {
    const el = document.getElementById(id);
    if (el) el.textContent = txt;
  };

  setField('eco-era', s.eraKey);
  setField('eco-market', s.marketKey);
  setField('eco-quality', s.qualityKey);
  setField('eco-category', s.categoryFilter);
  setField('eco-search', s.searchQuery);
  setField('eco-sync-settings', s.syncWithSettings);
  setField('eco-include-db', s.includeDbGear);
  setField('eco-custom-currency', s.customCurrency);
  setField('eco-custom-wage', s.customMonthlyWage ?? '');

  setText('eco-era-badge', s.customCurrency ? `${ev.era.shortLabel.split(' (')[0]} (${s.customCurrency})` : ev.era.shortLabel);
  setText('eco-out-mw', ev.monthlyWageFormatted);
  setText('eco-out-day', ev.dayWageFormatted);
  setText('eco-out-skilled', ev.skilledWageFormatted);
  setText('eco-out-wage-note', s.customMonthlyWage
    ? `Custom baseline active: 1.0× Monthly Wage = ${ev.monthlyWageFormatted} (22 workdays / 176 hrs).`
    : ev.era.wageNote);
  setText('eco-result-count', `${ev.rows.length} of ${ev.totalItemsCount} items shown`);

  // Render price table rows via <template>
  const rowsHost = document.getElementById('eco-rows-list');
  const rowTpl = document.getElementById('tpl-eco-row');
  if (rowsHost && rowTpl) {
    rowsHost.replaceChildren();
    if (ev.rows.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'muted-text';
      empty.style.padding = '18px';
      empty.style.textAlign = 'center';
      empty.textContent = 'No items match your current filter.';
      rowsHost.appendChild(empty);
    } else {
      ev.rows.forEach((row) => {
        const frag = rowTpl.content.cloneNode(true);
        frag.querySelector('.eco-row-name').textContent = row.name;
        const srcTag = frag.querySelector('.eco-src-tag');
        srcTag.textContent = row.source;
        srcTag.classList.toggle('is-db', row.source.startsWith('DB '));
        srcTag.classList.toggle('is-custom', row.isCustom);
        frag.querySelector('.eco-row-note').textContent = row.note + (row.weightKg > 0 ? ` • ${row.weightKg} kg` : '');
        frag.querySelector('.eco-row-price').textContent = row.priceFormatted;
        frag.querySelector('.eco-row-unit').textContent = `/ ${row.unit}`;
        frag.querySelector('.eco-row-wage').textContent = row.wageRefLabel;

        frag.querySelector('.eco-btn-add')?.addEventListener('click', () => callbacks.onAddToCart?.(row));
        frag.querySelector('.eco-btn-haggle')?.addEventListener('click', () => callbacks.onHaggleItem?.(row, ev));
        const delBtn = frag.querySelector('.eco-btn-del');
        if (delBtn) {
          delBtn.classList.toggle('hidden', !row.isCustom);
          if (row.isCustom) {
            delBtn.addEventListener('click', () => callbacks.onDeleteCustom?.(row.id));
          }
        }
        rowsHost.appendChild(frag);
      });
    }
  }

  // Render Shopping Cart
  const cartHost = document.getElementById('eco-cart-list');
  const cartTpl = document.getElementById('tpl-eco-cart-row');
  if (cartHost && cartTpl) {
    cartHost.replaceChildren();
    if (ev.cartRows.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'muted-text';
      empty.style.padding = '12px 6px';
      empty.style.fontSize = '0.76rem';
      empty.textContent = 'Click "+ Cart" on any item to build a shopping list or party outfit tab.';
      cartHost.appendChild(empty);
    } else {
      ev.cartRows.forEach((cr) => {
        const frag = cartTpl.content.cloneNode(true);
        frag.querySelector('.eco-ci-name').textContent = cr.name;
        frag.querySelector('.eco-ci-meta').textContent = `${cr.linePriceFormatted} (${cr.lineWageRef})`;
        frag.querySelector('.eco-ci-qty').textContent = String(cr.qty);
        frag.querySelector('.eco-ci-dec')?.addEventListener('click', () => callbacks.onCartQty?.(cr.id, -1));
        frag.querySelector('.eco-ci-inc')?.addEventListener('click', () => callbacks.onCartQty?.(cr.id, 1));
        cartHost.appendChild(frag);
      });
    }
  }

  setText('eco-cart-total-price', ev.cartRows.length > 0 ? ev.cartTotalFormatted : '—');
  setText('eco-cart-total-wage', ev.cartRows.length > 0 ? ev.cartTotalWageRef : '0% MW');
  setText('eco-cart-total-wt', `${ev.cartTotalWeightKg.toFixed(1)} kg`);
  setText('eco-cart-feedback', feedbackMsg || '');

  const charSel = document.getElementById('eco-cart-target-char');
  if (charSel) {
    const prev = charSel.value || db?.map?.selectedCombatantId || db?.shooterId || '';
    charSel.replaceChildren();
    (db?.combatants || []).forEach((c) => charSel.add(new Option(c.name, c.id)));
    if ([...charSel.options].some((o) => o.value === prev)) charSel.value = prev;
  }

  const btnInv = document.getElementById('btn-eco-cart-to-inv');
  const btnHag = document.getElementById('btn-eco-cart-haggle');
  if (btnInv) btnInv.disabled = ev.cartRows.length === 0;
  if (btnHag) btnHag.disabled = ev.cartRows.length === 0;

  return ev;
}
