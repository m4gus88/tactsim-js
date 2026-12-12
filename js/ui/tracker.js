import { isArcheryWeapon } from '../archery.js';
import { computeCombatantInventorySummary } from '../inventory.js';
import { resolveEffectiveWeaponSetup, resolveCombatantLauncherSetup } from '../attachments.js';
import {
  HUMAN_STANCE_PRESETS,
  getSpeciesSpec,
  normalizePostureForSpecies,
  getLimbLabel,
  resolveCombatantPhysiologyTraits
} from '../species.js';
import { VISION_OPTIC_PRESETS } from '../visibility.js';
import { PPE_PROTECTION_PRESETS } from '../hazards.js';
import { getGameSettings } from '../settings.js';
import { getSuppressionTier, getInsanityTier } from '../stress.js';
import { normalizeMedicalState, computeEffectiveCapabilities, getActionSpeedForItem, getActionRemainingSec } from '../medical.js';
import {
  MOVE_PACE_PRESETS,
  computeCombatantMoveSpeedMs,
  getCombatantMoveRemainingSec,
  isActionPausedByMovement,
  isMovementPausedByAction
} from '../movement.js';
import { MELEE_PREP_PRESETS } from '../melee.js';

export function formatClock(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = secs.toFixed(1).padStart(4, '0');
  return 'T+ ' + mm + ':' + ss + 's';
}

let cachedMeleeWeaponsRef = [];
let cachedShieldsRef = [];

export function renderCombatantTracker(db, callbacks) {
  cachedMeleeWeaponsRef = Array.isArray(db.meleeWeapons) ? db.meleeWeapons : [];
  cachedShieldsRef = Array.isArray(db.shields) ? db.shields : [];
  const listEl = document.getElementById('combatant-list');
  const rosterEl = document.getElementById('tracker-roster-strip');
  const rosterTpl = document.getElementById('tpl-roster-pill');
  const matchupBadge = document.getElementById('active-matchup-label');
  const tpl = document.getElementById('tpl-combatant-card');

  const shooter = db.combatants.find((c) => c.id === db.shooterId);
  const target = db.combatants.find((c) => c.id === db.targetId);
  matchupBadge.textContent = (shooter ? shooter.name : 'None') + ' → ' + (target ? target.name : 'None');

  const cardMode = db.uiPanels?.cardMode === 'all' ? 'all' : 'selected';
  const detailsExpanded = Boolean(db.uiPanels?.cardDetailsOpen);
  document.getElementById('btn-card-mode-selected')?.classList.toggle('active', cardMode === 'selected');
  document.getElementById('btn-card-mode-all')?.classList.toggle('active', cardMode === 'all');

  const selectedCid = db.combatants.some((c) => c.id === db.map?.selectedCombatantId)
    ? db.map.selectedCombatantId
    : (db.combatants.at(0)?.id || null);

  if (rosterEl && rosterTpl) {
    rosterEl.replaceChildren();
    db.combatants.forEach((char) => {
      const medR = normalizeMedicalState(char.medical, char);
      const capsR = computeEffectiveCapabilities(char, db);
      const fatR = capsR.fatigue?.fatigue || medR.fatigue || { aerobicFatiguePct: 0 };
      const stamR = Math.round(Math.max(0, 100 - (fatR.aerobicFatiguePct || 0)));

      const pillFrag = rosterTpl.content.cloneNode(true);
      const pill = pillFrag.querySelector('.roster-pill');
      const dot = pillFrag.querySelector('.rp-dot');
      const nameEl = pillFrag.querySelector('.rp-name');
      const roleEl = pillFrag.querySelector('.rp-role');
      const stamEl = pillFrag.querySelector('.rp-stam');

      pill.classList.toggle('is-selected', char.id === selectedCid);
      pill.classList.toggle('is-dead', medR.consciousness === 'dead');
      if (dot) {
        dot.classList.remove('is-healthy', 'is-impaired', 'is-dead');
        dot.classList.add(medR.consciousness === 'dead' || medR.consciousness === 'unconscious' ? 'is-dead' : (capsR.isImpaired ? 'is-impaired' : 'is-healthy'));
      }
      if (nameEl) nameEl.textContent = char.name;
      if (roleEl) {
        const roles = [];
        if (char.id === db.shooterId) roles.push('A');
        if (char.id === db.targetId) roles.push('T');
        if (roles.length > 0) {
          roleEl.textContent = roles.join('/');
          roleEl.classList.remove('hidden');
        } else {
          roleEl.classList.add('hidden');
        }
      }
      if (stamEl) {
        stamEl.textContent = medR.consciousness === 'dead' ? 'KIA' : (medR.consciousness === 'unconscious' ? 'KO' : `${stamR}%`);
      }
      pill.addEventListener('click', () => callbacks.onSelectCombatant?.(char.id));
      rosterEl.appendChild(pillFrag);
    });
  }

  const visibleCombatants = cardMode === 'all'
    ? db.combatants
    : db.combatants.filter((c) => c.id === selectedCid);

  listEl.replaceChildren();

  visibleCombatants.forEach((char) => {
    const spSpec = getSpeciesSpec(char);
    const weapon = spSpec.canShoot ? db.weapons.find((w) => w.id === char.weaponId) : null;
    const ammo = spSpec.canShoot ? db.ammo.find((a) => a.id === char.ammoId) : null;
    const meleeWpn = cachedMeleeWeaponsRef.find((m) => m.id === char.meleeWeaponId);
    const isShooter = char.id === db.shooterId;
    const isTarget = char.id === db.targetId;

    const med = normalizeMedicalState(char.medical, char);
    const caps = computeEffectiveCapabilities(char, db);

    const currentAct = char.actionQueue.at(0) || null;
    const actSpeed = currentAct ? getActionSpeedForItem(caps, currentAct) : 1.0;
    const baseRemaining = currentAct ? Math.max(0, currentAct.duration - currentAct.elapsed) : 0;
    const remaining = currentAct ? getActionRemainingSec(caps, currentAct) : 0;
    const pct = currentAct ? Math.min(100, (currentAct.elapsed / currentAct.duration) * 100) : 100;

    const frag = tpl.content.cloneNode(true);
    const card = frag.querySelector('.combatant-card');
    if (isShooter) card.classList.add('is-shooter');
    if (isTarget) card.classList.add('is-target');
    if (char.id === selectedCid) card.classList.add('is-selected');
    if (detailsExpanded) card.classList.add('is-expanded');

    const moreBtn = card.querySelector('.btn-card-more');
    if (moreBtn) {
      moreBtn.classList.toggle('active', detailsExpanded);
      moreBtn.textContent = detailsExpanded ? 'Less Info ▴' : 'More Info ▾';
      moreBtn.addEventListener('click', () => callbacks.onToggleCardDetails?.());
    }

    if (med.consciousness === 'dead') card.classList.add('is-dead');
    else if (med.consciousness === 'unconscious') card.classList.add('is-unconscious');

    card.querySelector('.card-name').textContent = char.name;
    if (spSpec.isAnimal) {
      const natLabel = meleeWpn ? meleeWpn.name.replace(' (Natural)', '') : 'Natural Attacks';
      card.querySelector('.card-gear').textContent = `${spSpec.label} • ${natLabel} (${Math.round(char.massKg || spSpec.defaultMassKg)} kg)`;
    } else {
      const opticShort = char.visionOptic && char.visionOptic !== 'none'
        ? (VISION_OPTIC_PRESETS[char.visionOptic]?.shortLabel || char.visionOptic)
        : '';
      const stanceTag = char.stance && char.stance !== 'auto'
        ? (HUMAN_STANCE_PRESETS[char.stance]?.label.split(' (')[0] || char.stance)
        : '';
      const setup = weapon ? resolveEffectiveWeaponSetup(weapon, char) : null;
      const attTags = [];
      if (setup?.optic?.shortLabel) attTags.push(setup.optic.shortLabel);
      if (setup?.muzzle?.key === 'suppressor') attTags.push(setup.muzzle.shortLabel);
      if (setup?.isBipodEquipped) attTags.push(setup.isBipodDeployed ? 'Bipod On' : 'Bipod');
      if (setup?.underbarrel?.glSpec && setup.underbarrel.shortLabel) attTags.push(setup.underbarrel.shortLabel);
      if (opticShort) attTags.push(opticShort);
      if (char.ppeGear && char.ppeGear !== 'none') {
        attTags.push(PPE_PROTECTION_PRESETS[char.ppeGear]?.shortLabel || char.ppeGear);
      }
      card.querySelector('.card-gear').textContent =
        (weapon ? weapon.name : 'Unarmed') +
        ' • ' +
        (ammo ? ammo.name : 'No Ammo') +
        (stanceTag ? ' • ' + stanceTag : '') +
        (attTags.length > 0 ? ' • ' + attTags.join(' • ') : '');
    }

    const postureSel = card.querySelector('.posture-select');
    const usablePostures = Array.isArray(caps.usablePostures) ? caps.usablePostures : spSpec.postures;
    [...postureSel.options].forEach((opt) => {
      const allowed = usablePostures.includes(opt.value);
      opt.hidden = !allowed;
      opt.disabled = !allowed;
    });
    const clampedPosture = usablePostures.includes(normalizePostureForSpecies(spSpec.key, char.posture))
      ? normalizePostureForSpecies(spSpec.key, char.posture)
      : (usablePostures[0] || 'Prone');
    postureSel.value = clampedPosture;
    postureSel.disabled = usablePostures.length <= 1 && med.consciousness !== 'dead';
    postureSel.addEventListener('change', (e) => callbacks.onPostureChange(char.id, e.target.value));

    const condBadge = card.querySelector('.med-cond-badge');
    const vitalsText = card.querySelector('.med-vitals-text');
    const ampCount = caps.amputatedLimbs?.length || 0;
    if (condBadge && vitalsText) {
      condBadge.classList.remove('is-healthy', 'is-impaired', 'is-stunned', 'is-unconscious', 'is-dead');
      if (med.consciousness === 'dead') {
        condBadge.textContent = 'Dead (KIA)';
        condBadge.classList.add('is-dead');
        vitalsText.textContent = 'HR 0 • 0/0 • Arrest';
      } else if (med.consciousness === 'unconscious') {
        condBadge.textContent = 'Unconscious';
        condBadge.classList.add('is-unconscious');
      } else if (med.consciousness === 'stunned') {
        condBadge.textContent = 'Stunned (' + (med.stunRemainingSec || 0).toFixed(1) + 's)';
        condBadge.classList.add('is-stunned');
      } else if (caps.isImpaired) {
        condBadge.textContent = med.paralyzed
          ? 'Paralyzed'
          : (ampCount > 0 && !med.legsDisabled)
            ? ('Amputated (' + ampCount + ')')
            : med.legsDisabled
              ? (ampCount > 0 ? 'Downed (Amp)' : 'Downed')
              : 'Impaired';
        condBadge.classList.add('is-impaired');
      } else {
        condBadge.textContent = 'Healthy';
        condBadge.classList.add('is-healthy');
      }
      if (med.consciousness !== 'dead') {
        const v = med.vitals;
        const bleedPart = v.bleedRateMlSec >= 0.1 ? ' • -' + v.bleedRateMlSec.toFixed(1) + 'mL/s' : '';
        vitalsText.textContent =
          'HR ' + v.hrBpm + ' • ' + v.sbpMmHg + '/' + v.dbpMmHg + ' • SpO2 ' + v.spO2Pct + '%' + bleedPart;
      }
    }
    const fatBar = card.querySelector('.card-fatigue-bar');
    if (fatBar) {
      const fat = caps.fatigue?.fatigue || med.fatigue || { aerobicFatiguePct: 0, anaerobicReservePct: 100, adrenalinePct: 0, adrenalineCrashPct: 0 };
      const stamPct = Math.round(Math.max(0, 100 - (fat.aerobicFatiguePct || 0)));
      const burstPct = Math.round(fat.anaerobicReservePct ?? 100);
      const adrPct = Math.round(fat.adrenalinePct ?? 0);
      const crashPct = Math.round(fat.adrenalineCrashPct ?? 0);

      const aeroFill = fatBar.querySelector('.fat-fill-aero');
      const aeroVal = fatBar.querySelector('.fat-val-aero');
      const anaFill = fatBar.querySelector('.fat-fill-ana');
      const anaVal = fatBar.querySelector('.fat-val-ana');
      const adrBadge = fatBar.querySelector('.card-adr-badge');

      if (aeroFill) {
        aeroFill.style.width = (med.consciousness === 'dead' ? 0 : stamPct) + '%';
        aeroFill.style.backgroundColor = stamPct <= 25 ? '#d9534f' : stamPct <= 60 ? '#d99b38' : '#3fb950';
      }
      if (aeroVal) aeroVal.textContent = med.consciousness === 'dead' ? '0%' : `${stamPct}%`;
      if (anaFill) {
        anaFill.style.width = (med.consciousness === 'dead' ? 0 : burstPct) + '%';
        anaFill.style.backgroundColor = burstPct < 15 ? '#d9534f' : burstPct < 40 ? '#d99b38' : '#38bdf8';
      }
      if (anaVal) anaVal.textContent = med.consciousness === 'dead' ? '0%' : `${burstPct}%`;
      if (adrBadge) {
        adrBadge.classList.remove('is-calm', 'is-alert', 'is-surge', 'is-crash');
        if (med.consciousness === 'dead') {
          adrBadge.textContent = '—';
          adrBadge.classList.add('is-calm');
        } else if (adrPct >= 65) {
          adrBadge.textContent = `Surge ${adrPct}%`;
          adrBadge.classList.add('is-surge');
        } else if (adrPct >= 20) {
          adrBadge.textContent = `Adr ${adrPct}%`;
          adrBadge.classList.add('is-alert');
        } else if (crashPct >= 14) {
          adrBadge.textContent = 'Crash';
          adrBadge.classList.add('is-crash');
        } else {
          adrBadge.textContent = 'Calm';
          adrBadge.classList.add('is-calm');
        }
      }
    }

    const capsLine = card.querySelector('.card-caps-line');
    if (capsLine) {
      if (!caps.canAct) {
        capsLine.textContent = caps.deltaSummary;
        capsLine.title = caps.deltaSummary;
        capsLine.classList.remove('hidden');
      } else if ((caps.isImpaired || caps.drivers.length > 0 || ampCount > 0) && (ampCount > 0 || caps.drivers.length > 0 || caps.effectiveSkill < caps.baseSkill || caps.effectiveArcherySkill < caps.baseArcherySkill || caps.effectiveThrowSkill < caps.baseThrowSkill || caps.effectiveMeleeSkill < caps.baseMeleeSkill || caps.effectiveStrength < caps.baseStrength || caps.effectiveAgility < caps.baseAgility || caps.actionSpeedMult < 0.98)) {
        const limbTag = ampCount > 0 ? ' • ' + caps.amputatedLimbs.map((k) => getLimbLabel(k)).join(', ') + ' Lost' : '';
        const extraTag = (med.paralyzed || med.legsDisabled ? ' • Prone' : (med.armsDisabled ? ' • Arm Dis.' : '')) + limbTag;
        const shootPart = spSpec.canShoot ? `Shoot ${caps.baseSkill}→${caps.effectiveSkill} • Arch ${caps.baseArcherySkill}→${caps.effectiveArcherySkill} • Throw ${caps.baseThrowSkill}→${caps.effectiveThrowSkill} • ` : '';
        capsLine.textContent =
          `${shootPart}Melee ${caps.baseMeleeSkill}→${caps.effectiveMeleeSkill} • Str ${caps.baseStrength}→${caps.effectiveStrength} • Agi ${caps.baseAgility}→${caps.effectiveAgility} • Spd ${Math.round(caps.actionSpeedMult * 100)}%${extraTag}`;
        capsLine.title = caps.deltaSummary;
        capsLine.classList.remove('hidden');
      } else {
        capsLine.classList.add('hidden');
        capsLine.textContent = '';
        capsLine.title = '';
      }
    }
    card.querySelector('.btn-open-med')?.addEventListener('click', () => callbacks.onOpenMedicalModal?.(char.id));

    const condChipsBox = card.querySelector('.card-cond-chips');
    const condPillTpl = document.getElementById('tpl-card-genre-pill') || document.getElementById('tpl-card-cond-pill');
    const genreBox = card.querySelector('.card-genre-pills');
    const gsCard = getGameSettings();
    if (genreBox && condPillTpl) {
      genreBox.replaceChildren();
      const addGPill = (text, cls) => {
        const frag = condPillTpl.content.cloneNode(true);
        const pill = frag.querySelector('.card-genre-pill') || frag.querySelector('.card-cond-pill');
        if (pill) {
          pill.className = 'badge card-genre-pill ' + cls;
          pill.textContent = text;
        }
        genreBox.appendChild(frag);
      };
      if (char.isMook) addGPill('Mook / Fast KO', 'is-mook');
      if ((char.luckMax || 0) > 0 || (char.luckPoints || 0) > 0) {
        addGPill(`★ Luck ${char.luckPoints || 0}/${char.luckMax || 0}`, 'is-luck');
      }
      const suppPct = Math.round(med.suppressionPct || 0);
      if (suppPct >= 15) {
        const sTier = getSuppressionTier(suppPct);
        addGPill(`${sTier.label} ${suppPct}%`, suppPct >= 58 ? 'is-pinned' : 'is-supp');
      }
      if (gsCard.enabledFeatures?.horrorRules) {
        const sanVal = Math.round(med.sanityPct ?? 100);
        const sanTier = getInsanityTier(sanVal, med.conditions);
        addGPill(`San ${sanVal}% (${sanTier.label.split(' ')[0]})`, 'is-san');
      }
      if (char.ppeGear === 'eva_suit') {
        const evaBreached = (med.wounds || []).some((w) => !w.stoppedBy && /(Thorax|Chest|Abdomen|Head)/i.test(w.hitZone || ''));
        addGPill(evaBreached ? 'EVA BREACHED' : 'EVA Sealed', evaBreached ? 'is-pinned' : 'is-eva');
      }
      if (char.energyShield?.enabled && char.energyShield.capacityKj > 0) {
        const sh = char.energyShield;
        addGPill(
          sh.overloadedSec > 0
            ? `Shield OVERLOAD ${Math.ceil(sh.overloadedSec)}s`
            : `Shield ${Number(sh.currentKj || 0).toFixed(1)}/${Number(sh.capacityKj || 0).toFixed(1)} kJ`,
          sh.overloadedSec > 0 ? 'is-pinned' : 'is-eva'
        );
      }
      if ((med.empDisruptedSec || 0) > 0 && (char.cyberware?.length || 0) > 0) {
        addGPill(`EMP Short ${Math.ceil(med.empDisruptedSec)}s`, 'is-pinned');
      }
      if (char.mountId) {
        const mnt = (db.combatants || []).find((c) => c.id === char.mountId);
        if (mnt) addGPill(`Mounted: ${mnt.name}`, 'is-luck');
      }
      const pTraits = resolveCombatantPhysiologyTraits(char);
      const traitBadges = [];
      if (pTraits.bloodless) traitBadges.push('Bloodless');
      if (pTraits.painless) traitBadges.push('Painless');
      if (pTraits.nonBreathing) traitBadges.push('Non-Breath');
      if (pTraits.regenPerHour > 0) traitBadges.push(`Regen ${pTraits.regenPerHour}%/h`);
      if ((pTraits.weaknesses || []).length > 0) traitBadges.push(`Weak: ${pTraits.weaknesses.join('/')}`);
      if (traitBadges.length > 0) addGPill(traitBadges.join(' • '), 'is-san');
      genreBox.classList.toggle('hidden', genreBox.children.length === 0);
    }

    const condPillTplLegacy = document.getElementById('tpl-card-cond-pill');
    const condBadges = caps.conditions?.badges || [];
    if (condChipsBox && condPillTplLegacy) {
      condChipsBox.replaceChildren();
      condChipsBox.classList.toggle('hidden', condBadges.length === 0);
      condBadges.forEach((b) => {
        const frag = condPillTplLegacy.content.cloneNode(true);
        const pill = frag.querySelector('.card-cond-pill');
        if (pill) pill.textContent = b.text;
        condChipsBox.appendChild(frag);
      });
    }

    const invSummary = computeCombatantInventorySummary(char, db);
    const enc = caps.encumbrance;
    const invBadge = card.querySelector('.inv-load-badge');
    const invText = card.querySelector('.inv-breakdown-text');
    if (invBadge) {
      invBadge.classList.remove('is-minimal', 'is-light', 'is-medium', 'is-heavy', 'is-overloaded');
      if (enc?.badgeClass) invBadge.classList.add(enc.badgeClass);
      invBadge.textContent = enc
        ? `Load: ${invSummary.totalCarriedKg.toFixed(1)} kg • ${enc.band} (${enc.loadRatio.toFixed(2)}× BL)`
        : `Load: ${invSummary.totalCarriedKg.toFixed(1)} kg`;
      invBadge.title = enc
        ? `Base Load ${enc.baseLoadKg.toFixed(1)} kg • Shoot Spd ${Math.round(caps.speedByDomain.shooting * 100)}% • Throw Spd ${Math.round(caps.speedByDomain.throwing * 100)}% • Melee Spd ${Math.round(caps.speedByDomain.melee * 100)}% • Move Spd ${Math.round(caps.speedByDomain.movement * 100)}%`
        : '';
    }
    if (invText) {
      const itemCount = invSummary.carriedItems.reduce((sum, it) => sum + (it.qty || 1), 0);
      const itemCountLabel = Number.isInteger(itemCount) ? itemCount : itemCount.toFixed(1);
      const mvPct = Math.round((caps.speedByDomain?.movement ?? caps.actionSpeedMult ?? 1) * 100);
      const shPct = Math.round((caps.speedByDomain?.shooting ?? caps.actionSpeedMult ?? 1) * 100);
      const mlPct = Math.round((caps.speedByDomain?.melee ?? caps.actionSpeedMult ?? 1) * 100);
      const spdPart = spSpec.canShoot ? `S:${shPct}% M:${mlPct}% Mv:${mvPct}%` : `M:${mlPct}% Mv:${mvPct}%`;
      invText.textContent = `Gear ${invSummary.equippedMassKg.toFixed(1)} + ${itemCountLabel} item${itemCount === 1 ? '' : 's'} (${invSummary.carriedMassKg.toFixed(1)} kg) • ${spdPart}`;
    }
    card.querySelector('.btn-open-physique')?.addEventListener('click', () => callbacks.onOpenPhysiqueModal?.(char.id));
    card.querySelector('.btn-open-inv')?.addEventListener('click', () => callbacks.onOpenInventoryModal?.(char.id));

    const ammoBar = card.querySelector('.card-ammo-bar');
    if (ammoBar) {
      const weapon = char.weaponId ? (db.weapons || []).find((w) => w.id === char.weaponId) : null;
      if (spSpec.canShoot && weapon) {
        const magCap = Number.isFinite(weapon.magCapacity) && weapon.magCapacity >= 0
          ? Math.round(weapon.magCapacity)
          : 30;
        const magRem = Number.isFinite(char.ammoInMag)
          ? Math.max(0, Math.round(char.ammoInMag))
          : magCap;
        const badge = ammoBar.querySelector('.card-ammo-badge');
        const isArch = isArcheryWeapon(weapon);
        const isCrossbow = weapon.weaponCategory === 'crossbow';
        const isLauncher = weapon.weaponCategory === 'launcher';
        if (badge) {
          badge.classList.remove('is-full', 'is-low', 'is-empty');
          if (magRem <= 0) badge.classList.add('is-empty');
          else if (magCap > 0 && magRem <= Math.max(1, Math.floor(magCap * 0.25))) badge.classList.add('is-low');
          else badge.classList.add('is-full');
          badge.textContent = isLauncher
            ? (magCap > 1 ? `CYL ${magRem} / ${magCap}` : `GL ${magRem} / ${magCap}`)
            : isCrossbow
              ? `BOLT ${magRem} / ${magCap}`
              : (isArch ? `ARROW ${magRem} / ${magCap}` : `MAG ${magRem} / ${magCap}`);
        }
        const txt = ammoBar.querySelector('.card-ammo-text');
        if (txt) txt.textContent = magRem <= 0 ? 'EMPTY' : (isLauncher ? '40mm' : isArch ? (isCrossbow ? 'ready' : 'nocked') : 'rds');
        const input = ammoBar.querySelector('.card-ammo-input');
        if (input) {
          if (document.activeElement !== input) input.value = String(magRem);
          input.addEventListener('change', (e) => {
            const val = parseInt(e.target.value, 10);
            callbacks.onSetMagAmmo?.(char.id, Number.isFinite(val) ? Math.max(0, val) : magRem);
          });
        }
        ammoBar.querySelector('.btn-reload-mag')?.addEventListener('click', () => {
          callbacks.onReloadMag?.(char.id);
        });
        ammoBar.classList.remove('hidden');
      } else {
        ammoBar.classList.add('hidden');
      }
    }

    const glBar = card.querySelector('.card-gl-bar');
    const launcherSetup = spSpec.canShoot ? resolveCombatantLauncherSetup(char, db.weapons) : null;
    if (glBar) {
      if (launcherSetup && launcherSetup.isUnderbarrel) {
        const glCap = launcherSetup.magCapacity || 1;
        const glRem = Number.isFinite(char.glRoundsLeft) ? Math.max(0, Math.round(char.glRoundsLeft)) : glCap;
        const glBadge = glBar.querySelector('.card-gl-badge');
        if (glBadge) {
          glBadge.classList.remove('is-full', 'is-low', 'is-empty');
          glBadge.classList.add(glRem <= 0 ? 'is-empty' : 'is-full');
          glBadge.textContent = `GL ${glRem} / ${glCap}`;
        }
        const glTxt = glBar.querySelector('.card-gl-text');
        if (glTxt) glTxt.textContent = glRem <= 0 ? 'EMPTY' : (launcherSetup.caliber === 'vog25' ? 'VOG-25' : '40mm');
        const glInput = glBar.querySelector('.card-gl-input');
        if (glInput) {
          if (document.activeElement !== glInput) glInput.value = String(glRem);
          glInput.addEventListener('change', (e) => {
            const val = parseInt(e.target.value, 10);
            callbacks.onSetGlAmmo?.(char.id, Number.isFinite(val) ? Math.max(0, val) : glRem);
          });
        }
        glBar.querySelector('.btn-reload-gl')?.addEventListener('click', () => {
          callbacks.onReloadGl?.(char.id);
        });
        glBar.classList.remove('hidden');
      } else {
        glBar.classList.add('hidden');
      }
    }

    const burnBar = card.querySelector('.card-burn-bar');
    if (burnBar) {
      const activeBurns = med.consciousness !== 'dead' ? (med.activeBurns || []) : [];
      if (activeBurns.length > 0) {
        const topBurn = activeBurns.reduce((best, b) => ((b.burnTbsaPct || 0) > (best?.burnTbsaPct || 0) ? b : best), activeBurns[0]);
        const bBadge = burnBar.querySelector('.card-burn-badge');
        if (bBadge) {
          bBadge.textContent = `BURNING (${topBurn.elapsedSec.toFixed(1)}s • ${topBurn.lastDegree || 0}° • ${(topBurn.burnTbsaPct || 0).toFixed(0)}%)`;
        }
        burnBar.classList.remove('hidden');
        burnBar.querySelector('.btn-stop-burn')?.addEventListener('click', () => callbacks.onStopBurn?.(char.id));
      } else {
        burnBar.classList.add('hidden');
      }
    }

    const prepLine = card.querySelector('.card-prep-line');
    if (prepLine) {
      const recObj = currentAct?.meleeRecovery || null;
      const prepObj = char.meleePrep && (char.meleePrep.expiresAtClockSec ?? Infinity) > db.clock ? char.meleePrep : null;
      const prepSpec = prepObj ? MELEE_PREP_PRESETS[prepObj.type] : null;
      const aimSec = Math.max(0, Number(char.aimState?.accumulatedSec) || 0);
      const parts = [];
      let isRecov = false;
      if (recObj) {
        parts.push(`Recovering Guard (${remaining.toFixed(2)}s • Exposed to Counter)`);
        isRecov = true;
      } else if (prepSpec) {
        const ttlLeft = Math.max(0, (prepObj.expiresAtClockSec ?? db.clock) - db.clock);
        parts.push(`Melee Prep: ${prepSpec.shortLabel} (${ttlLeft.toFixed(1)}s left)`);
      }
      if (aimSec > 0) {
        parts.push(`Aimed: ${aimSec.toFixed(2)}s Ready`);
      }
      if (parts.length > 0) {
        prepLine.textContent = parts.join(' • ');
        prepLine.classList.remove('hidden');
        prepLine.classList.toggle('is-recovering', isRecov);
      } else {
        prepLine.classList.add('hidden');
        prepLine.classList.remove('is-recovering');
        prepLine.textContent = '';
      }
    }

    const decBar = card.querySelector('.card-decision-bar');
    const dec = char.decision || null;
    if (decBar) {
      if (dec && (dec.duration || 0) > 0) {
        const decRem = Math.max(0, (dec.duration || 0) - (dec.elapsed || 0));
        const decPct = Math.min(100, Math.max(0, ((dec.elapsed || 0) / Math.max(0.05, dec.duration || 0.1)) * 100));
        const decTxt = decBar.querySelector('.decision-status-text');
        const decFill = decBar.querySelector('.decision-progress-fill');
        const dualTag = dec.isDualTrack ? ' • Dual' : '';
        if (decTxt) {
          decTxt.textContent = `OODA ${dec.label || 'Decide'}: ${decRem.toFixed(2)}s (${dec.domainLabel || 'General'}${dualTag})`;
        }
        if (decFill) decFill.style.width = decPct + '%';
        decBar.classList.remove('hidden');
        decBar.addEventListener('click', (e) => {
          e.stopPropagation();
          callbacks.onCancelDecision?.(char.id);
        });
      } else {
        decBar.classList.add('hidden');
      }
    }

    const firstMove = Array.isArray(char.moveQueue) ? (char.moveQueue.at(0) || null) : null;
    const actPaused = Boolean(currentAct && firstMove && isActionPausedByMovement(currentAct, firstMove));
    const actBlocked = Boolean(currentAct && actSpeed <= 0);
    const decWaitSuffix = dec ? ' [Waiting: Decide]' : '';
    const actStatusWrap = card.querySelector('.card-action-status');
    card.querySelector('.status-text').textContent = currentAct
      ? currentAct.label + ': ' + remaining.toFixed(1) + 's remaining' + (actBlocked ? ' [Blocked]' : '') + (actPaused ? ' [Paused: Sprint]' : '') + decWaitSuffix
      : 'Ready / Idle';
    if (actStatusWrap) {
      actStatusWrap.title = currentAct
        ? (actSpeed > 0
            ? `Base ${baseRemaining.toFixed(1)}s remaining @ ${Math.round(actSpeed * 100)}% speed`
            : 'Blocked (0% action speed)')
        : '';
    }
    card.querySelector('.queued-count').textContent = char.actionQueue.length > 1 ? '+' + (char.actionQueue.length - 1) + ' queued' : '';
    const actFill = card.querySelector('.action-progress-fill') || card.querySelector('.card-action-status + .progress-track .progress-fill');
    if (actFill) actFill.style.width = pct + '%';

    const mvBar = card.querySelector('.card-move-status');
    const mvText = card.querySelector('.move-status-text');
    const mvQ = card.querySelector('.move-queued-count');
    const mvFill = card.querySelector('.move-progress-fill');
    const moveQueue = Array.isArray(char.moveQueue) ? char.moveQueue : [];
    const curMove = moveQueue.at(0) || null;
    if (mvBar && mvText && mvQ && mvFill) {
      mvBar.classList.toggle('is-moving', Boolean(curMove));
      if (!curMove) {
        mvText.textContent = 'Move: Idle';
        mvQ.textContent = '';
        mvFill.style.width = '0%';
      } else {
        const terrainFeatures = db.map?.terrainFeatures || [];
        const mvPaused = isMovementPausedByAction(curMove, currentAct) || (curMove.type === 'waypoint' && !caps.canMove);
        const remSec = getCombatantMoveRemainingSec(char, caps, curMove, terrainFeatures);
        let mvPct = 0;
        if (curMove.type === 'waypoint') {
          const paceLbl = MOVE_PACE_PRESETS[curMove.pace]?.shortLabel || 'Move';
          const spdMs = computeCombatantMoveSpeedMs(char, curMove.pace, caps, terrainFeatures);
          const pos = char.pos || { xM: 0, yM: 0 };
          const remDist = Math.hypot((curMove.targetX ?? pos.xM) - pos.xM, (curMove.targetY ?? pos.yM) - pos.yM);
          const totalD = Math.max(0.05, curMove.totalDistM || ((curMove.coveredM || 0) + remDist));
          mvPct = Math.min(100, Math.max(0, (1 - remDist / totalD) * 100));
          const etaPart = Number.isFinite(remSec) ? `${remSec.toFixed(1)}s` : `${remDist.toFixed(1)}m`;
          mvText.textContent = `${paceLbl} → (${curMove.targetX.toFixed(1)}, ${curMove.targetY.toFixed(1)}): ${etaPart} @ ${spdMs.toFixed(1)}m/s` + (mvPaused ? ' [Paused]' : '') + decWaitSuffix;
        } else {
          const mvRem = Number.isFinite(remSec) ? remSec : Math.max(0, (curMove.duration || 0.5) - (curMove.elapsed || 0));
          mvPct = Math.min(100, ((curMove.elapsed || 0) / Math.max(0.1, curMove.duration || 0.5)) * 100);
          mvText.textContent = `${curMove.label}: ${mvRem.toFixed(1)}s` + (mvPaused ? ' [Paused]' : '') + decWaitSuffix;
        }
        mvQ.textContent = moveQueue.length > 1 ? '+' + (moveQueue.length - 1) + ' queued' : '';
        mvFill.style.width = mvPct + '%';
      }
    }

    const simpleCond = card.querySelector('.card-simple-cond');
    if (simpleCond && condBadge) {
      simpleCond.textContent = condBadge.textContent;
      simpleCond.classList.remove('is-healthy', 'is-impaired', 'is-stunned', 'is-unconscious', 'is-dead');
      if (med.consciousness === 'dead') simpleCond.classList.add('is-dead');
      else if (med.consciousness === 'unconscious') simpleCond.classList.add('is-unconscious');
      else if (med.consciousness === 'stunned') simpleCond.classList.add('is-stunned');
      else if (caps.isImpaired) simpleCond.classList.add('is-impaired');
      else simpleCond.classList.add('is-healthy');
    }
    const simpleStam = card.querySelector('.card-simple-stam');
    if (simpleStam) {
      const fatS = caps.fatigue?.fatigue || med.fatigue || { aerobicFatiguePct: 0 };
      const stamS = Math.round(Math.max(0, 100 - (fatS.aerobicFatiguePct || 0)));
      simpleStam.textContent = med.consciousness === 'dead' ? '0%' : `${stamS}%`;
    }
    const simpleAmmo = card.querySelector('.card-simple-ammo');
    if (simpleAmmo) {
      if (spSpec.canShoot && weapon) {
        const capS = Number.isFinite(weapon.magCapacity) && weapon.magCapacity >= 0 ? Math.round(weapon.magCapacity) : 30;
        const remS = Number.isFinite(char.ammoInMag) ? Math.max(0, Math.round(char.ammoInMag)) : capS;
        const glNote = launcherSetup?.isUnderbarrel
          ? ` • GL ${Number.isFinite(char.glRoundsLeft) ? Math.max(0, Math.round(char.glRoundsLeft)) : launcherSetup.magCapacity}/${launcherSetup.magCapacity}`
          : '';
        simpleAmmo.textContent = `${remS} / ${capS}${glNote}`;
      } else {
        simpleAmmo.textContent = meleeWpn ? (meleeWpn.name.split(' ')[0] || 'Melee') : 'Melee';
      }
    }

    const mvWrap = card.querySelector('.card-move-wrap');
    if (mvWrap) mvWrap.classList.toggle('hidden', !curMove);

    card.querySelector('.btn-add-act').addEventListener('click', () => callbacks.onOpenActionModal(char.id));
    card.querySelector('.btn-add-move')?.addEventListener('click', () => callbacks.onOpenMoveModal?.(char.id));

    const shooterBtn = card.querySelector('[data-role="shooter"]');
    const targetBtn = card.querySelector('[data-role="target"]');
    if (isShooter) shooterBtn.classList.add('active-shooter');
    if (isTarget) targetBtn.classList.add('active-target');
    shooterBtn.addEventListener('click', () => callbacks.onSelectRole('shooter', char.id));
    targetBtn.addEventListener('click', () => callbacks.onSelectRole('target', char.id));

    listEl.appendChild(frag);
  });
}


export function populateVisionOpticSelect(selectEl) {
  if (!selectEl || selectEl.options.length > 0) return;
  Object.entries(VISION_OPTIC_PRESETS).forEach(([k, o]) => selectEl.add(new Option(o.label, k)));
}


export function getCachedMeleeWeaponsRef() {
  return cachedMeleeWeaponsRef;
}

export function getCachedShieldsRef() {
  return cachedShieldsRef;
}
