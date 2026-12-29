import { loadPartials } from './loader.js';
import { saveDatabase } from './data.js';
import { db, appState, togglePanel, syncDockVisibility, syncMapGeometryToSimulator, persistAndRefresh } from './app/state.js';
import { openPlayerScreenWindow, bindGmPlayerSyncResponder, broadcastPlayerState } from './player-sync.js';
import { bindClockEvents } from './app/clock.js';
import { bindMapPanelEvents } from './app/map-events.js';
import { bindWorkbenchEvents, syncEnvStateToDom, syncTargetControls, refreshBallisticsView } from './app/workbench.js';
import { bindCombatWorkbenchEvents } from './app/workbench-combat.js';
import { bindMeleePanelEvents, refreshMeleePanelView } from './app/melee-panel.js';
import { bindVehiclesPanelEvents, refreshVehiclesView } from './app/vehicles-panel.js';
import { bindCharModalsEvents } from './app/modals-char.js';
import { bindLockpickingModalEvents } from './app/modals-lockpicking.js';
import { bindHotwiringModalEvents } from './app/modals-hotwiring.js';
import { bindCommsModalEvents } from './app/modals-comms.js';
import { bindHackingModalEvents } from './app/modals-hacking.js';
import { bindSecurityBypassModalEvents } from './app/modals-security-bypass.js';
import { bindSleightModalEvents } from './app/modals-sleight.js';
import { bindSurveillanceModalEvents } from './app/modals-surveillance.js';
import { bindClinicalModalEvents } from './app/modals-clinical.js';
import { bindClimbingModalEvents } from './app/modals-climbing.js';
import { bindSwimmingModalEvents } from './app/modals-swimming.js';
import { bindDivingModalEvents } from './app/modals-diving.js';
import { bindAirborneModalEvents } from './app/modals-airborne.js';
import { bindAnimalHandlingModalEvents } from './app/modals-animal-handling.js';
import { bindEodModalEvents } from './app/modals-eod.js';
import { bindDemolitionModalEvents } from './app/modals-demolition.js';
import { bindEvaModalEvents } from './app/modals-eva.js';
import { bindBreachingModalEvents } from './app/modals-breaching.js';
import { bindTrackingModalEvents } from './app/modals-tracking.js';
import { bindForensicsModalEvents } from './app/modals-forensics.js';
import { bindFirestartingModalEvents } from './app/modals-firestarting.js';
import { bindHuntingModalEvents } from './app/modals-hunting.js';
import { bindFishingModalEvents } from './app/modals-fishing.js';
import { bindGatheringModalEvents } from './app/modals-gathering.js';
import { bindWaterSourcingModalEvents } from './app/modals-water-sourcing.js';
import { bindShelterModalEvents } from './app/modals-shelter.js';
import { bindNavigationModalEvents } from './app/modals-navigation.js';
import { bindCraftingModalEvents } from './app/modals-crafting.js';
import { bindNegotiationModalEvents } from './app/modals-negotiation.js';
import { bindDeceptionModalEvents } from './app/modals-deception.js';
import { bindForgeryModalEvents } from './app/modals-forgery.js';
import { bindCoercionModalEvents } from './app/modals-coercion.js';
import { bindInterrogationModalEvents } from './app/modals-interrogation.js';
import { bindSurvivalModalEvents } from './app/modals-survival.js';
import { bindDataModalsEvents } from './app/modals-data.js';
import { bindCharGenModalEvents } from './app/modals-char-gen.js';
import { bindEconomyModalEvents } from './app/modals-economy.js';
import { bindSilhouetteStudioEvents } from './app/silhouette-studio.js';
import { bindNotebookModalEvents } from './app/modals-notebook.js';
import { bindSettingsModalEvents } from './app/modals-settings.js';
import { bindMagicModalEvents } from './app/modals-magic.js';
import { bindAiSetupModalEvents } from './app/modals-ai-setup.js';
import { bindGenericSkillModalEvents } from './app/modals-generic-skill.js';

function bindTopbarShellEvents() {
  document.getElementById('btn-toggle-tracker')?.addEventListener('click', () => togglePanel('tracker'));
  document.getElementById('btn-toggle-ballistics')?.addEventListener('click', () => togglePanel('ballistics'));
  document.getElementById('btn-open-player-view')?.addEventListener('click', () => {
    openPlayerScreenWindow();
    const activeEng = (db.simMode === 'direct' || db.simMode === 'explosive' || db.simMode === 'melee' || appState.lastSimResult) ? appState.lastMapEngagement : null;
    broadcastPlayerState(db, activeEng);
  });
  document.getElementById('btn-workbench-adv')?.addEventListener('click', () => {
    if (!db.uiPanels) db.uiPanels = {};
    db.uiPanels.workbenchAdvanced = !Boolean(db.uiPanels.workbenchAdvanced);
    saveDatabase(db);
    syncDockVisibility();
  });
  document.getElementById('btn-card-mode-selected')?.addEventListener('click', () => {
    if (!db.uiPanels) db.uiPanels = {};
    db.uiPanels.cardMode = 'selected';
    persistAndRefresh();
  });
  document.getElementById('btn-card-mode-all')?.addEventListener('click', () => {
    if (!db.uiPanels) db.uiPanels = {};
    db.uiPanels.cardMode = 'all';
    persistAndRefresh();
  });
  document.getElementById('btn-toggle-animal-bar')?.addEventListener('click', (e) => {
    const bar = document.getElementById('tracker-animal-bar');
    if (!bar) return;
    const isNowOpen = bar.classList.toggle('hidden') === false;
    e.currentTarget.classList.toggle('active', isNowOpen);
  });

  const topbarMenus = [];
  const bindTopbarMenu = (wrapId, btnId, dropdownId) => {
    const dropdown = document.getElementById(dropdownId);
    const btn = document.getElementById(btnId);
    if (!dropdown || !btn) return;
    const entry = { wrapId, btn, dropdown };
    topbarMenus.push(entry);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = dropdown.classList.contains('hidden');
      topbarMenus.forEach((m) => {
        if (m !== entry) {
          m.dropdown.classList.add('hidden');
          m.btn.classList.remove('active');
        }
      });
      dropdown.classList.toggle('hidden', !willOpen);
      btn.classList.toggle('active', willOpen);
    });
    dropdown.addEventListener('click', (e) => {
      if (e.target.closest('button')) {
        dropdown.classList.add('hidden');
        btn.classList.remove('active');
      }
    });
  };
  bindTopbarMenu('survival-menu-wrap', 'btn-survival-menu', 'survival-menu-dropdown');
  bindTopbarMenu('skills-menu-wrap', 'btn-skills-menu', 'skills-menu-dropdown');
  bindTopbarMenu('social-menu-wrap', 'btn-social-menu', 'social-menu-dropdown');
  bindTopbarMenu('data-menu-wrap', 'btn-data-menu', 'data-menu-dropdown');
  document.addEventListener('click', (e) => {
    topbarMenus.forEach((m) => {
      if (!m.dropdown.classList.contains('hidden') && !e.target.closest('#' + m.wrapId)) {
        m.dropdown.classList.add('hidden');
        m.btn.classList.remove('active');
      }
    });
  });

}

async function init() {
  await loadPartials([
    { url: 'partials/map.html', mountId: 'mount-map' },
    { url: 'partials/tracker.html', mountId: 'mount-tracker' },
    { url: 'partials/ballistics.html', mountId: 'mount-ballistics' },
    { url: 'partials/melee.html', mountId: 'mount-melee' },
    { url: 'partials/vehicles.html', mountId: 'mount-vehicles' },
    { url: 'partials/timeline.html', mountId: 'mount-timeline' },
    {
      mountId: 'mount-modals',
      urls: [
        'partials/modals/data-manager.html',
        'partials/modals/char-generator.html',
        'partials/modals/economy.html',
        'partials/modals/silhouette-studio.html',
        'partials/modals/action-queue.html',
        'partials/modals/medical.html',
        'partials/modals/notebook.html',
        'partials/modals/settings.html',
        'partials/modals/transfer.html',
        'partials/modals/vehicle-editor.html',
        'partials/modals/inventory.html',
        'partials/modals/physique.html',
        'partials/modals/survival.html',
        'partials/modals/atmosphere.html',
        'partials/modals/magic.html',
        'partials/modals/ai-setup.html',
        'partials/modals/skills/generic-skill.html',
        'partials/modals/skills/detection.html',
        'partials/modals/skills/lockpicking.html',
        'partials/modals/skills/hotwiring.html',
        'partials/modals/skills/comms.html',
        'partials/modals/skills/hacking.html',
        'partials/modals/skills/security-bypass.html',
        'partials/modals/skills/sleight.html',
        'partials/modals/skills/surveillance.html',
        'partials/modals/skills/clinical-medicine.html',
        'partials/modals/skills/climbing.html',
        'partials/modals/skills/swimming.html',
        'partials/modals/skills/diving.html',
        'partials/modals/skills/airborne.html',
        'partials/modals/skills/animal-handling.html',
        'partials/modals/skills/eod.html',
        'partials/modals/skills/demolition.html',
        'partials/modals/skills/eva.html',
        'partials/modals/skills/breaching.html',
        'partials/modals/skills/tracking.html',
        'partials/modals/skills/forensics.html',
        'partials/modals/skills/firestarting.html',
        'partials/modals/skills/hunting.html',
        'partials/modals/skills/fishing.html',
        'partials/modals/skills/gathering.html',
        'partials/modals/skills/water-sourcing.html',
        'partials/modals/skills/shelter.html',
        'partials/modals/skills/navigation.html',
        'partials/modals/skills/crafting.html',
        'partials/modals/skills/negotiation.html',
        'partials/modals/skills/deception.html',
        'partials/modals/skills/forgery.html',
        'partials/modals/skills/coercion.html',
        'partials/modals/skills/interrogation.html'
      ]
    }
  ]);

  bindTopbarShellEvents();
  bindGmPlayerSyncResponder(() => ({
    db,
    engagement: (db.simMode === 'direct' || db.simMode === 'explosive' || db.simMode === 'melee' || appState.lastSimResult) ? appState.lastMapEngagement : null
  }));
  bindClockEvents();
  bindMapPanelEvents();
  bindWorkbenchEvents();
  bindCombatWorkbenchEvents();
  bindMeleePanelEvents();
  bindVehiclesPanelEvents();
  bindCharModalsEvents();
  bindLockpickingModalEvents();
  bindHotwiringModalEvents();
  bindCommsModalEvents();
  bindHackingModalEvents();
  bindSecurityBypassModalEvents();
  bindSleightModalEvents();
  bindSurveillanceModalEvents();
  bindClinicalModalEvents();
  bindClimbingModalEvents();
  bindSwimmingModalEvents();
  bindDivingModalEvents();
  bindAirborneModalEvents();
  bindAnimalHandlingModalEvents();
  bindEodModalEvents();
  bindDemolitionModalEvents();
  bindEvaModalEvents();
  bindBreachingModalEvents();
  bindTrackingModalEvents();
  bindForensicsModalEvents();
  bindFirestartingModalEvents();
  bindHuntingModalEvents();
  bindFishingModalEvents();
  bindGatheringModalEvents();
  bindWaterSourcingModalEvents();
  bindShelterModalEvents();
  bindNavigationModalEvents();
  bindCraftingModalEvents();
  bindNegotiationModalEvents();
  bindDeceptionModalEvents();
  bindForgeryModalEvents();
  bindCoercionModalEvents();
  bindInterrogationModalEvents();
  bindSurvivalModalEvents();
  bindDataModalsEvents();
  bindCharGenModalEvents();
  bindEconomyModalEvents();
  bindSilhouetteStudioEvents();
  bindNotebookModalEvents();
  bindSettingsModalEvents();
  bindMagicModalEvents();
  bindAiSetupModalEvents();
  bindGenericSkillModalEvents();
  syncEnvStateToDom();
  syncTargetControls();
  persistAndRefresh();
  refreshMeleePanelView();
  if (db.uiPanels?.vehicles) refreshVehiclesView();
  await refreshBallisticsView();
}

init();
