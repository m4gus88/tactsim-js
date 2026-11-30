const GRAINS_TO_KG = 0.00006479891;
const DEG_TO_RAD = Math.PI / 180;

export const TISSUE_PROPERTIES = {
  skin: { label: 'Skin', rho: 1100.0, ryieldMpa: 2.5, elasticity: 1.0, color: '#8d6e63' },
  muscle: { label: 'Skeletal Muscle', rho: 1060.0, ryieldMpa: 0.40, elasticity: 0.85, color: '#7f3b43' },
  lung: { label: 'Lung (Aerated)', rho: 420.0, ryieldMpa: 0.22, elasticity: 0.90, color: '#9e5c70' },
  heart: { label: 'Heart / Vessels', rho: 1060.0, ryieldMpa: 0.38, elasticity: 0.25, color: '#b83244' },
  liver: { label: 'Liver / Spleen', rho: 1060.0, ryieldMpa: 0.34, elasticity: 0.20, color: '#7a2b3d' },
  brain: { label: 'Brain Tissue', rho: 1040.0, ryieldMpa: 0.18, elasticity: 0.12, color: '#c46b8e' },
  viscera: { label: 'Abdominal Viscera', rho: 1020.0, ryieldMpa: 0.28, elasticity: 0.55, color: '#8e5a4f' },
  artery: { label: 'Major Artery', rho: 1060.0, ryieldMpa: 0.45, elasticity: 0.35, color: '#cf3838' },
  rib_bone: { label: 'Rib / Sternum', rho: 1400.0, ryieldMpa: 40.0, elasticity: 0.08, color: '#cfc5b0' },
  bone: { label: 'Cortical Bone', rho: 1850.0, ryieldMpa: 100.0, elasticity: 0.05, color: '#ded5c3' }
};

export const BULLET_TERMINAL_TYPES = {
  FMJ: { label: 'FMJ (Full Metal Jacket)', cdPoint: 0.24, cdYaw: 1.05, maxExpand: 1.02, neckFactor: 1.10, fragThresholdMs: 950.0 },
  OTM: { label: 'OTM / Match HPBT', cdPoint: 0.25, cdYaw: 1.15, maxExpand: 1.12, neckFactor: 0.72, fragThresholdMs: 640.0 },
  JHP: { label: 'JHP / Soft Point', cdPoint: 0.30, cdYaw: 1.05, maxExpand: 1.72, neckFactor: 0.35, fragThresholdMs: 500.0 },
  AP: { label: 'AP (Armor-Piercing)', cdPoint: 0.22, cdYaw: 0.98, maxExpand: 1.00, neckFactor: 1.45, fragThresholdMs: 1250.0 }
};

function hasOrgan(organs, ...names) {
  return names.some((n) => organs.includes(n));
}

export function buildTissueStack({ hitZone, organs = [], aspect = 'front', angleOfFallDeg = 0, target = null }) {
  if (!hitZone || hitZone === 'Miss') return [];

  const hScale = ((target && Number.isFinite(target.heightCm) ? target.heightCm : 175) / 175);
  const mScale = ((target && Number.isFinite(target.massKg) ? target.massKg : 78) / 78);
  const bodyScale = Math.min(1.45, Math.max(0.75, Math.sqrt(hScale * mScale)));
  const obliq = 1.0 / Math.max(0.55, Math.cos(Math.min(55, Math.abs(angleOfFallDeg || 0)) * DEG_TO_RAD));
  const scaleDepth = (cm) => Math.round(cm * bodyScale * obliq * 10) / 10;

  const isSide = aspect === 'side';
  const isProne = target && target.posture === 'Prone';
  const rawLayers = [];

  if (hitZone === 'Head / Cranium') {
    const cranialSpan = isSide ? 13.5 : 16.0;
    rawLayers.push({ type: 'skin', label: 'Scalp / Skin', cm: 0.4 });
    rawLayers.push({ type: 'bone', label: 'Cranium (Entry)', cm: 0.7 });
    if (hasOrgan(organs, 'Brain')) {
      rawLayers.push({ type: 'brain', label: 'Brain Parenchyma', cm: cranialSpan - 2.2 });
    } else {
      rawLayers.push({ type: 'muscle', label: 'Cranial / Facial Tissue', cm: cranialSpan - 4.0 });
    }
    rawLayers.push({ type: 'bone', label: 'Cranium (Exit)', cm: 0.7 });
    rawLayers.push({ type: 'skin', label: 'Scalp / Skin', cm: 0.4 });
  } else if (hitZone === 'Neck') {
    rawLayers.push({ type: 'skin', label: 'Skin', cm: 0.2 });
    rawLayers.push({ type: 'muscle', label: 'Neck Muscle', cm: 1.8 });
    if (hasOrgan(organs, 'Carotid Artery')) {
      rawLayers.push({ type: 'artery', label: 'Carotid / Jugular', cm: 1.2 });
    }
    if (hasOrgan(organs, 'Cervical Spine')) {
      rawLayers.push({ type: 'viscera', label: 'Trachea / Soft Tissue', cm: 3.2 });
      rawLayers.push({ type: 'bone', label: 'Cervical Spine', cm: 3.4 });
    } else {
      rawLayers.push({ type: 'muscle', label: 'Deep Neck Tissue', cm: 5.5 });
    }
    rawLayers.push({ type: 'muscle', label: 'Posterior Muscle', cm: 1.8 });
    rawLayers.push({ type: 'skin', label: 'Skin', cm: 0.2 });
  } else if (hitZone.includes('Thorax')) {
    const proneLongitudinal = isProne && aspect === 'front' ? 1.55 : 1.0;
    const chestMult = (isSide ? 1.35 : 1.0) * proneLongitudinal;
    rawLayers.push({ type: 'skin', label: 'Skin', cm: 0.25 });
    rawLayers.push({ type: 'muscle', label: 'Chest Wall Muscle', cm: 2.2 * (isSide ? 1.3 : 1.0) });

    if (hasOrgan(organs, 'Sternum', 'Rib')) {
      rawLayers.push({ type: 'rib_bone', label: hasOrgan(organs, 'Sternum') ? 'Sternum' : 'Rib (Entry)', cm: 1.1 });
    }

    if (hasOrgan(organs, 'Heart')) {
      rawLayers.push({ type: 'lung', label: 'Anterior Lung', cm: 2.5 * chestMult });
      rawLayers.push({ type: 'heart', label: 'Heart / Pericardium', cm: 7.5 * (isSide ? 1.1 : 1.0) });
      rawLayers.push({ type: 'viscera', label: 'Mediastinum', cm: 3.5 * chestMult });
    } else if (hasOrgan(organs, 'Lung')) {
      rawLayers.push({ type: 'lung', label: 'Lung Parenchyma', cm: 13.5 * chestMult });
    } else {
      rawLayers.push({ type: 'muscle', label: 'Thoracic Soft Tissue', cm: 11.5 * chestMult });
    }

    if (hasOrgan(organs, 'Thoracic Spine')) {
      rawLayers.push({ type: 'bone', label: 'Thoracic Spine', cm: 4.0 });
    } else if (hasOrgan(organs, 'Rib')) {
      rawLayers.push({ type: 'rib_bone', label: 'Rib (Exit)', cm: 1.0 });
    }
    rawLayers.push({ type: 'muscle', label: 'Back Muscle', cm: 2.4 });
    rawLayers.push({ type: 'skin', label: 'Skin', cm: 0.25 });
  } else if (hitZone.includes('Abdomen') || hitZone.includes('Pelvis')) {
    const depthMult = isSide ? 1.28 : 1.0;
    rawLayers.push({ type: 'skin', label: 'Skin', cm: 0.25 });
    rawLayers.push({ type: 'muscle', label: 'Abdominal Wall', cm: 2.4 });

    if (hasOrgan(organs, 'Pelvic Bone')) {
      rawLayers.push({ type: 'bone', label: 'Pelvic Bone (Entry)', cm: 1.8 });
      rawLayers.push({ type: 'viscera', label: 'Pelvic Viscera', cm: 10.5 * depthMult });
      rawLayers.push({ type: 'bone', label: 'Pelvic Bone (Exit)', cm: 1.6 });
    } else if (hasOrgan(organs, 'Liver')) {
      rawLayers.push({ type: 'liver', label: 'Liver', cm: 9.8 * depthMult });
      rawLayers.push({ type: 'viscera', label: 'Retroperitoneum', cm: 4.2 });
    } else if (hasOrgan(organs, 'Spleen')) {
      rawLayers.push({ type: 'liver', label: 'Spleen', cm: 6.0 });
      rawLayers.push({ type: 'viscera', label: 'Abdominal Viscera', cm: 8.0 * depthMult });
    } else {
      rawLayers.push({ type: 'viscera', label: 'GI / Abdominal Viscera', cm: 13.8 * depthMult });
    }

    if (hasOrgan(organs, 'Lumbar Spine')) {
      rawLayers.push({ type: 'bone', label: 'Lumbar Spine', cm: 4.4 });
    }
    rawLayers.push({ type: 'muscle', label: 'Posterior Muscle', cm: 2.4 });
    rawLayers.push({ type: 'skin', label: 'Skin', cm: 0.25 });
  } else if (hitZone.includes('Legs')) {
    rawLayers.push({ type: 'skin', label: 'Skin', cm: 0.2 });
    rawLayers.push({ type: 'muscle', label: 'Leg Muscle (Entry)', cm: 5.2 });
    if (hasOrgan(organs, 'Femoral Artery')) {
      rawLayers.push({ type: 'artery', label: 'Femoral Artery', cm: 1.2 });
    }
    if (hasOrgan(organs, 'Femur', 'Tibia')) {
      const boneName = hasOrgan(organs, 'Femur') ? 'Femur' : 'Tibia / Fibula';
      rawLayers.push({ type: 'bone', label: boneName, cm: hasOrgan(organs, 'Femur') ? 3.2 : 2.5 });
    } else {
      rawLayers.push({ type: 'muscle', label: 'Deep Compartment', cm: 2.8 });
    }
    rawLayers.push({ type: 'muscle', label: 'Leg Muscle (Exit)', cm: 5.2 });
    rawLayers.push({ type: 'skin', label: 'Skin', cm: 0.2 });
  } else {
    // Arms / Weapon
    rawLayers.push({ type: 'skin', label: 'Skin', cm: 0.2 });
    rawLayers.push({ type: 'muscle', label: 'Arm Muscle', cm: 3.8 });
    rawLayers.push({ type: 'bone', label: 'Humerus / Forearm Bone', cm: 1.8 });
    rawLayers.push({ type: 'muscle', label: 'Arm Muscle (Exit)', cm: 3.6 });
    rawLayers.push({ type: 'skin', label: 'Skin', cm: 0.2 });
  }

  return rawLayers.map((l) => ({
    type: l.type,
    label: l.label,
    thicknessCm: Math.max(0.2, scaleDepth(l.cm))
  }));
}

function classifyLayerDamage(layerType, energyDepositedJ, crushVolCm3, tempCavityPeakCm) {
  if (layerType === 'bone' || layerType === 'rib_bone') {
    const shatterThreshold = layerType === 'rib_bone' ? 25 : 55;
    if (energyDepositedJ >= shatterThreshold) return 'Fractured / Shattered';
    if (energyDepositedJ >= 10) return 'Chipped / Cracked';
    return 'Intact';
  }
  if (layerType === 'artery') {
    if (crushVolCm3 >= 0.35 || energyDepositedJ >= 8) return 'Severed (Massive Bleed)';
    return 'Grazed';
  }
  if (layerType === 'brain' || layerType === 'heart' || layerType === 'liver') {
    if (tempCavityPeakCm >= 7.5 || crushVolCm3 >= 4.5) return 'Cavitation Rupture';
    if (energyDepositedJ >= 30) return 'Severe Laceration';
    return 'Penetrated';
  }
  if (tempCavityPeakCm >= 13.0) return 'Severe Cavitation';
  if (energyDepositedJ >= 20) return 'Wound Channel';
  return 'Minor Laceration';
}

function summarizeTrauma(layerResults, totalEnergyJ, totalCrushCm3, hitZone) {
  const flags = [];
  let bleedRate = 'Minimal';
  let incapacitation = 'Light / Pain';

  const brokenBone = layerResults.some((l) => (l.type === 'bone' || l.type === 'rib_bone') && l.status.includes('Fractured'));
  const hitBrain = layerResults.some((l) => l.type === 'brain' && l.energyDepositedJ > 10);
  const hitHeart = layerResults.some((l) => l.type === 'heart' && l.energyDepositedJ > 15);
  const hitLiver = layerResults.some((l) => l.type === 'liver' && l.energyDepositedJ > 20);
  const hitLung = layerResults.some((l) => l.type === 'lung' && l.energyDepositedJ > 15);
  const hitArtery = layerResults.some((l) => l.type === 'artery' && l.status.includes('Severed'));
  const hitSpine = layerResults.some((l) => l.label.includes('Spine') && l.status.includes('Fractured'));

  if (hitBrain) {
    flags.push('CNS Destruction');
    incapacitation = 'Immediate Incapacitation';
    bleedRate = 'Critical';
  }
  if (hitSpine) {
    flags.push('Spinal Cord Trauma');
    incapacitation = 'Immediate Paralysis / Incap.';
  }
  if (hitHeart) {
    flags.push('Cardiac Rupture');
    bleedRate = 'Catastrophic (Seconds)';
    if (incapacitation === 'Light / Pain') incapacitation = 'Rapid Collapse (5–15s)';
  }
  if (hitArtery) {
    flags.push('Arterial Hemorrhage');
    if (bleedRate === 'Minimal') bleedRate = 'Severe (30–90s)';
    if (incapacitation === 'Light / Pain') incapacitation = 'Severe Hemorrhage / Shock';
  }
  if (hitLiver) {
    flags.push('Hepatic / Splenic Rupture');
    if (bleedRate === 'Minimal') bleedRate = 'Heavy Internal';
    if (incapacitation === 'Light / Pain') incapacitation = 'Severe Shock';
  }
  if (hitLung) {
    flags.push('Pneumothorax');
    if (bleedRate === 'Minimal') bleedRate = 'Moderate Internal';
    if (incapacitation === 'Light / Pain') incapacitation = 'Impaired / Shock';
  }
  if (brokenBone) {
    flags.push('Bone Fracture');
    if (hitZone.includes('Legs') && incapacitation === 'Light / Pain') {
      incapacitation = 'Mobility Loss';
    } else if (incapacitation === 'Light / Pain') {
      incapacitation = 'Moderate Shock';
    }
  }

  if (incapacitation === 'Light / Pain') {
    if (totalEnergyJ >= 350 || totalCrushCm3 >= 25) {
      incapacitation = 'Severe Soft-Tissue Shock';
      if (bleedRate === 'Minimal') bleedRate = 'Moderate';
    } else if (totalEnergyJ >= 100) {
      incapacitation = 'Pain / Impairment';
      if (bleedRate === 'Minimal') bleedRate = 'Low-Moderate';
    }
  }

  return { flags, bleedRate, incapacitation };
}

export function simulateTerminalBallistics({
  ammo,
  impactVelocityMs,
  hitZone,
  organs = [],
  aspect = 'front',
  angleOfFallDeg = 0,
  target = null
}) {
  if (!hitZone || hitZone === 'Miss') return null;

  const layers = buildTissueStack({ hitZone, organs, aspect, angleOfFallDeg, target });
  if (layers.length === 0) return null;

  const btypeKey = ammo && BULLET_TERMINAL_TYPES[ammo.bulletType] ? ammo.bulletType : 'FMJ';
  const bt = BULLET_TERMINAL_TYPES[btypeKey];
  const mKg = ((ammo && Number.isFinite(ammo.massGrains) ? ammo.massGrains : 175) * GRAINS_TO_KG);
  const dM = ((ammo && Number.isFinite(ammo.diameterMm) ? ammo.diameterMm : 7.82) * 0.001);
  const lM = ((ammo && Number.isFinite(ammo.lengthMm) ? ammo.lengthMm : 31.5) * 0.001);

  const aFront = Math.PI * Math.pow(dM * 0.5, 2);
  const aSide = Math.max(aFront, dM * lM);
  const isSpitzer = lM / dM >= 2.2;
  const neckM = Math.max(0.03, lM * 3.8 * bt.neckFactor);

  const vImpact = Math.max(0, Number.isFinite(impactVelocityMs) ? impactVelocityMs : 0);
  const expFactor =
    btypeKey === 'JHP'
      ? 1.0 + (bt.maxExpand - 1.0) * Math.max(0.0, Math.min(1.0, (vImpact - 250.0) / 140.0))
      : bt.maxExpand;
  const fragMult =
    vImpact > bt.fragThresholdMs
      ? 1.0 + Math.min(0.55, (vImpact - bt.fragThresholdMs) / 380.0)
      : 1.0;

  const ds = 0.001;
  let s = 0.0;
  let v = vImpact;
  let boneHitBoost = 0.0;
  const totalDepthCm = layers.reduce((acc, l) => acc + l.thicknessCm, 0);

  const profile = [{ depthCm: 0, permRadiusCm: Math.sqrt(aFront / Math.PI) * 100, tempRadiusCm: 0 }];
  const layerResults = [];

  for (const layer of layers) {
    const tInfo = TISSUE_PROPERTIES[layer.type];
    const startDepthCm = Math.round(s * 1000) / 10;
    const steps = Math.max(1, Math.round((layer.thicknessCm * 0.01) / ds));
    const eIn = 0.5 * mKg * v * v;
    let crushVolM3 = 0.0;
    let maxDedx = 0.0;
    const isBone = layer.type === 'bone' || layer.type === 'rib_bone';
    let stepsRun = 0;

    for (let i = 0; i < steps; i++) {
      if (v <= 5.0) {
        v = 0.0;
        break;
      }
      stepsRun++;
      s += ds;

      let aEff = aFront;
      let cd = bt.cdPoint;
      if (btypeKey === 'JHP') {
        const grow = Math.min(1.0, s / 0.045);
        const curDiam = dM * (1.0 + (expFactor - 1.0) * grow);
        aEff = Math.PI * Math.pow(curDiam * 0.5, 2);
        cd = bt.cdPoint + 0.52 * grow;
      } else if (isSpitzer) {
        let yawSin2 = 0.0;
        if (s > neckM || boneHitBoost > 0) {
          const u = Math.max(boneHitBoost, (s - neckM) / Math.max(0.07, lM * 3.2));
          const angle = Math.min(Math.PI * 0.82, u * Math.PI * 0.5);
          yawSin2 = Math.pow(Math.sin(angle), 2);
        }
        aEff = aFront * (1.0 - yawSin2) + aSide * yawSin2 * fragMult;
        cd = bt.cdPoint * (1.0 - yawSin2) + bt.cdYaw * yawSin2;
      } else {
        aEff = aFront * (bt.maxExpand * bt.maxExpand);
        cd = bt.cdPoint + (boneHitBoost > 0 ? 0.08 : 0.0);
      }

      if (isBone && boneHitBoost < 0.45) {
        boneHitBoost = 0.45;
      }

      let rYieldPa = tInfo.ryieldMpa * 1.0e6;
      if (isBone && btypeKey === 'AP') {
        rYieldPa *= 0.45;
      }

      const dragForce = 0.5 * tInfo.rho * cd * aEff * v * v;
      const yieldForce = aEff * rYieldPa;
      const fTotal = dragForce + yieldForce;
      const de = Math.min(0.5 * mKg * v * v, fTotal * ds);
      maxDedx = Math.max(maxDedx, fTotal);
      crushVolM3 += aEff * ds;
      const eNew = Math.max(0.0, 0.5 * mKg * v * v - de);
      v = Math.sqrt((2.0 * eNew) / mKg);

      if (i % 2 === 0 || i === steps - 1 || v <= 0) {
        const permRadiusCm = Math.sqrt(aEff / Math.PI) * 100;
        const tempDiamCm = isBone ? permRadiusCm * 2 : Math.min(22.0, 0.17 * Math.sqrt(fTotal));
        profile.push({
          depthCm: Math.round(s * 1000) / 10,
          permRadiusCm,
          tempRadiusCm: tempDiamCm * 0.5
        });
      }
    }

    if (stepsRun === 0 && v <= 0) break;

    const eOut = 0.5 * mKg * v * v;
    const energyDepositedJ = Math.max(0, eIn - eOut);
    const crushVolCm3 = crushVolM3 * 1.0e6;
    const tempCavityPeakCm = isBone ? 0.0 : Math.min(22.0, 0.17 * Math.sqrt(maxDedx));
    const endDepthCm = Math.round(s * 1000) / 10;

    layerResults.push({
      type: layer.type,
      label: layer.label,
      color: tInfo.color,
      startDepthCm,
      endDepthCm,
      thicknessCm: layer.thicknessCm,
      energyDepositedJ,
      crushVolCm3,
      tempCavityPeakCm,
      exitVelMs: v,
      status: classifyLayerDamage(layer.type, energyDepositedJ, crushVolCm3, tempCavityPeakCm)
    });

    if (v <= 0) break;
  }

  const impactEnergyJ = 0.5 * mKg * vImpact * vImpact;
  const exitEnergyJ = 0.5 * mKg * v * v;
  const totalEnergyDepositedJ = Math.max(0, impactEnergyJ - exitEnergyJ);
  const totalCrushCm3 = layerResults.reduce((acc, l) => acc + l.crushVolCm3, 0);
  const maxTempCavityCm = layerResults.reduce((acc, l) => Math.max(acc, l.tempCavityPeakCm), 0);
  const penetrationCm = Math.round(s * 1000) / 10;
  const exited = v > 0 && penetrationCm >= totalDepthCm - 0.15;
  const trauma = summarizeTrauma(layerResults, totalEnergyDepositedJ, totalCrushCm3, hitZone);

  return {
    bulletType: btypeKey,
    hitZone,
    organs,
    totalDepthCm: Math.round(totalDepthCm * 10) / 10,
    penetrationCm,
    exited,
    exitVelocityMs: v,
    exitEnergyJ,
    totalEnergyDepositedJ,
    totalCrushCm3,
    maxTempCavityCm,
    layers,
    layerResults,
    profile,
    trauma
  };
}
