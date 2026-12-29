import { saveDatabase, normalizeInventoryList } from '../data.js';
import {
  createDefaultEconomyState,
  normalizeEconomyState,
  evaluateEconomyCatalog
} from '../economy.js';
import {
  readEconomyModalInputs,
  renderEconomyModal,
  renderEconomyAiState
} from '../ui.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForEconomyItem
} from '../ai-fill.js';
import { db, appHooks, persistAndRefresh } from './state.js';

let ecoAiBusy = false;
let ecoAiStatus = { msg: '', kind: '' };
let ecoFeedback = '';

function syncEcoAiUi() {
  const cfg = loadAiConfig();
  const keyIn = document.getElementById('eco-ai-key-input');
  const modIn = document.getElementById('eco-ai-model-input');
  if (keyIn && document.activeElement !== keyIn) keyIn.value = cfg.apiKey;
  if (modIn && document.activeElement !== modIn) modIn.value = cfg.model;
  renderEconomyAiState({
    hasKey: Boolean(cfg.apiKey),
    model: cfg.model,
    statusMsg: ecoAiStatus.msg,
    statusKind: ecoAiStatus.kind,
    busy: ecoAiBusy
  });
}

export function bindEconomyModalEvents() {
  const modal = document.getElementById('economy-modal');

  const renderEco = () => {
    renderEconomyModal(db.economyCalc, db, db.gameSettings, {
      onAddToCart(row) {
        const cur = normalizeEconomyState(db.economyCalc, db.gameSettings);
        const existing = cur.cart.find((c) => c.id === row.id);
        if (existing) {
          existing.qty += 1;
          existing.unitMw = row.effMw;
        } else {
          cur.cart.push({
            id: row.id,
            name: row.name,
            category: row.category,
            unit: row.unit,
            weightKg: row.weightKg || 0,
            unitMw: row.effMw,
            qty: 1
          });
        }
        db.economyCalc = cur;
        ecoFeedback = `Added "${row.name}" to cart.`;
        saveDatabase(db);
        renderEco();
      },
      onCartQty(itemId, delta) {
        const cur = normalizeEconomyState(db.economyCalc, db.gameSettings);
        const idx = cur.cart.findIndex((c) => c.id === itemId);
        if (idx >= 0) {
          cur.cart[idx].qty += delta;
          if (cur.cart[idx].qty <= 0) cur.cart.splice(idx, 1);
        }
        db.economyCalc = cur;
        saveDatabase(db);
        renderEco();
      },
      onDeleteCustom(itemId) {
        const cur = normalizeEconomyState(db.economyCalc, db.gameSettings);
        cur.customItems = cur.customItems.filter((it) => it.id !== itemId);
        db.economyCalc = cur;
        saveDatabase(db);
        renderEco();
      },
      onHaggleItem(row, ev) {
        modal?.classList.add('hidden');
        appHooks.openNegotiationWithPrice?.({
          dealName: `Purchase: ${row.name}`,
          askingPrice: Math.max(1, Math.round(row.rawAmount * 100) / 100),
          unitLabel: ev.unitLabel
        });
      }
    }, ecoFeedback);
  };

  const openModal = () => {
    db.economyCalc = normalizeEconomyState(db.economyCalc, db.gameSettings);
    ecoFeedback = '';
    renderEco();
    syncEcoAiUi();
    modal?.classList.remove('hidden');
  };
  const closeModal = () => modal?.classList.add('hidden');

  const updateFromInputs = (opts = {}) => {
    db.economyCalc = readEconomyModalInputs(db.economyCalc, db.gameSettings, opts);
    saveDatabase(db);
    renderEco();
  };

  document.getElementById('btn-open-economy')?.addEventListener('click', openModal);
  document.getElementById('btn-close-eco')?.addEventListener('click', closeModal);
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  document.getElementById('btn-eco-toggle-custom-cur')?.addEventListener('click', () => {
    document.getElementById('eco-custom-cur-drawer')?.classList.toggle('hidden');
  });
  document.getElementById('btn-eco-toggle-add-item')?.addEventListener('click', () => {
    document.getElementById('eco-add-item-drawer')?.classList.toggle('hidden');
  });

  document.getElementById('btn-eco-clear-custom-cur')?.addEventListener('click', () => {
    const cur = normalizeEconomyState(db.economyCalc, db.gameSettings);
    cur.customCurrency = '';
    cur.customMonthlyWage = null;
    db.economyCalc = cur;
    saveDatabase(db);
    renderEco();
  });

  document.getElementById('btn-eco-reset')?.addEventListener('click', () => {
    const prevCustom = db.economyCalc?.customItems || [];
    db.economyCalc = Object.assign(createDefaultEconomyState(db.gameSettings), { customItems: prevCustom });
    ecoAiStatus = { msg: '', kind: '' };
    ecoFeedback = '';
    saveDatabase(db);
    renderEco();
    syncEcoAiUi();
  });

  document.getElementById('btn-eco-save-custom-item')?.addEventListener('click', () => {
    const name = (document.getElementById('eco-new-name')?.value || '').trim();
    const cat = document.getElementById('eco-new-category')?.value || 'tools_gear';
    const price = parseFloat(document.getElementById('eco-new-price')?.value);
    const wt = parseFloat(document.getElementById('eco-new-weight')?.value);
    const unit = (document.getElementById('eco-new-unit')?.value || 'unit').trim();
    if (!name || !Number.isFinite(price) || price <= 0) {
      ecoFeedback = 'Enter a valid custom item name and positive price.';
      renderEco();
      return;
    }
    const ev = evaluateEconomyCatalog(db.economyCalc, db, db.gameSettings);
    const cur = normalizeEconomyState(db.economyCalc, db.gameSettings);
    const mwVal = price / Math.max(1, ev.effectiveMonthlyWage);
    cur.customItems.unshift({
      id: `eco_cust_${Date.now().toString(36)}`,
      category: cat,
      name,
      unit: unit || 'unit',
      weightKg: Number.isFinite(wt) && wt >= 0 ? wt : 0,
      mwVal,
      note: 'Custom GM catalog item',
      isCustom: true
    });
    db.economyCalc = cur;
    document.getElementById('eco-new-name').value = '';
    document.getElementById('eco-new-price').value = '';
    ecoFeedback = `Added custom item "${name}" (${Math.round(mwVal * 1000) / 10}% MW).`;
    saveDatabase(db);
    renderEco();
  });

  document.getElementById('btn-eco-clear-cart')?.addEventListener('click', () => {
    const cur = normalizeEconomyState(db.economyCalc, db.gameSettings);
    cur.cart = [];
    db.economyCalc = cur;
    ecoFeedback = 'Cart cleared.';
    saveDatabase(db);
    renderEco();
  });

  document.getElementById('btn-eco-cart-to-inv')?.addEventListener('click', () => {
    const charId = document.getElementById('eco-cart-target-char')?.value;
    const char = db.combatants.find((c) => c.id === charId);
    const cur = normalizeEconomyState(db.economyCalc, db.gameSettings);
    if (!char || cur.cart.length === 0) return;
    const existing = normalizeInventoryList(char.inventory);
    let added = 0;
    cur.cart.forEach((item) => {
      if (item.weightKg <= 0 && (item.category === 'services_wages' || item.category === 'transport')) return;
      existing.push({
        id: `inv_eco_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        name: item.name,
        qty: item.qty,
        weightKg: item.weightKg || 0.2
      });
      added += item.qty;
    });
    char.inventory = normalizeInventoryList(existing);
    ecoFeedback = added > 0
      ? `Added ${added} item(s) from cart into ${char.name}'s Inventory.`
      : `No physical weight-bearing items in cart to add to ${char.name}'s Inventory.`;
    persistAndRefresh();
    renderEco();
  });

  document.getElementById('btn-eco-cart-haggle')?.addEventListener('click', () => {
    const ev = evaluateEconomyCatalog(db.economyCalc, db, db.gameSettings);
    if (ev.cartRows.length === 0) return;
    closeModal();
    appHooks.openNegotiationWithPrice?.({
      dealName: `Party Purchase (${ev.cartRows.length} line item${ev.cartRows.length > 1 ? 's' : ''})`,
      askingPrice: Math.max(1, Math.round(ev.cartTotalAmt * 100) / 100),
      unitLabel: ev.unitLabel
    });
  });

  document.getElementById('btn-eco-ai-settings')?.addEventListener('click', () => {
    document.getElementById('eco-ai-settings')?.classList.toggle('hidden');
    syncEcoAiUi();
  });
  document.getElementById('btn-eco-ai-save-cfg')?.addEventListener('click', () => {
    const apiKey = document.getElementById('eco-ai-key-input')?.value || '';
    const model = document.getElementById('eco-ai-model-input')?.value || '';
    saveAiConfig({ apiKey, model });
    document.getElementById('eco-ai-settings')?.classList.add('hidden');
    ecoAiStatus = { msg: apiKey.trim() ? 'Gemini API settings saved locally.' : 'Saved model (no API key set).', kind: 'ok' };
    syncEcoAiUi();
  });
  document.getElementById('btn-eco-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    const keyIn = document.getElementById('eco-ai-key-input');
    if (keyIn) keyIn.value = '';
    ecoAiStatus = { msg: 'Stored Gemini API key cleared.', kind: 'ok' };
    syncEcoAiUi();
  });

  const runEcoAutofill = async () => {
    if (ecoAiBusy) return;
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      document.getElementById('eco-ai-settings')?.classList.remove('hidden');
      ecoAiStatus = { msg: 'Add your Gemini API key in API Settings first.', kind: 'err' };
      syncEcoAiUi();
      return;
    }
    const query = (document.getElementById('eco-ai-query')?.value || '').trim();
    if (!query) {
      ecoAiStatus = { msg: 'Enter an item, vehicle, food, or service to estimate.', kind: 'err' };
      syncEcoAiUi();
      return;
    }
    ecoAiBusy = true;
    const evNow = evaluateEconomyCatalog(db.economyCalc, db, db.gameSettings);
    ecoAiStatus = { msg: `Querying ${cfg.model} for "${query}" (${evNow.era.shortLabel})...`, kind: '' };
    syncEcoAiUi();
    try {
      const res = await queryGeminiForEconomyItem({
        apiKey: cfg.apiKey,
        model: cfg.model,
        query,
        eraLabel: evNow.era.label
      });
      const cur = normalizeEconomyState(db.economyCalc, db.gameSettings);
      cur.customItems.unshift(Object.assign({
        id: `eco_ai_${Date.now().toString(36)}`,
        isCustom: true
      }, res.item));
      db.economyCalc = cur;
      saveDatabase(db);
      ecoAiStatus = {
        msg: `Added "${res.item.name}" (~${Math.round(res.item.mwVal * 1000) / 10}% MW): ${res.item.note}`,
        kind: 'ok'
      };
      renderEco();
    } catch (err) {
      ecoAiStatus = { msg: err.message || 'Gemini price lookup failed.', kind: 'err' };
    } finally {
      ecoAiBusy = false;
      syncEcoAiUi();
    }
  };

  document.getElementById('btn-eco-ai-fill')?.addEventListener('click', runEcoAutofill);
  document.getElementById('eco-ai-query')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runEcoAutofill();
    }
  });

  document.getElementById('eco-era')?.addEventListener('change', () => updateFromInputs({ eraManuallyChanged: true }));
  ['eco-market', 'eco-quality', 'eco-category', 'eco-sync-settings', 'eco-include-db'].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', () => updateFromInputs());
  });
  ['eco-search', 'eco-custom-currency', 'eco-custom-wage'].forEach((id) => {
    document.getElementById(id)?.addEventListener('input', () => updateFromInputs());
  });
}
