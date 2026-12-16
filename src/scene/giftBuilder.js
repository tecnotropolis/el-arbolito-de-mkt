import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GIFT_COLORS, RIBBON_COLORS } from '../data/catalog.js';
import {
  createCoutureBoxTexture,
  createWovenGrosgrainRibbonTexture,
} from './textures.js';

function createBoxMaterial(colorHex, materialId) {
  const coutureMap = createCoutureBoxTexture(colorHex, materialId);

  switch (materialId) {
    case 'matte':
      return new THREE.MeshStandardMaterial({
        map: coutureMap,
        roughness: 0.78,
        metalness: 0.06,
      });
    case 'glossy':
      return new THREE.MeshStandardMaterial({
        map: coutureMap,
        roughness: 0.16,
        metalness: 0.18,
      });
    case 'metallic':
      return new THREE.MeshStandardMaterial({
        map: coutureMap,
        roughness: 0.2,
        metalness: 0.85,
      });
    case 'holographic':
      return new THREE.MeshStandardMaterial({
        map: coutureMap,
        roughness: 0.14,
        metalness: 0.62,
      });
    case 'printed':
    case 'striped':
    default:
      return new THREE.MeshStandardMaterial({
        map: coutureMap,
        roughness: 0.52,
        metalness: 0.1,
      });
  }
}

function createRibbonMaterial(ribbonHex) {
  return new THREE.MeshStandardMaterial({
    map: createWovenGrosgrainRibbonTexture(ribbonHex),
    roughness: 0.48,
    metalness: 0.24,
  });
}

const goldCharmMat = new THREE.MeshStandardMaterial({
  color: 0xf9dc88,
  emissive: 0x9c6e18,
  emissiveIntensity: 0.36,
  metalness: 0.94,
  roughness: 0.16,
});

const pearlCharmMat = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  roughness: 0.12,
  metalness: 0.22,
});

const freshSnowMat = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  roughness: 0.9,
  metalness: 0.0,
});

let cachedCometStarGeom = null;
function getCometStarCharmGeometry() {
  if (cachedCometStarGeom) return cachedCometStarGeom;
  // Iconic Chanel Holiday asymmetric 5-point comet star charm (prominent & gleaming!)
  const shape = new THREE.Shape();
  const points = 5;
  for (let i = 0; i < points * 2; i++) {
    const isOuter = i % 2 === 0;
    const isLongTail = i === 6; // elongated comet point
    const r = isOuter ? (isLongTail ? 0.088 : 0.062) : 0.022;
    const a = (i * Math.PI) / points + Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  cachedCometStarGeom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.01,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  cachedCometStarGeom.center();
  return cachedCometStarGeom;
}

/**
 * Dense, continuous, powdery fresh snow ridge resting naturally along the top rim
 * of the gift box (exact signature look from the Chanel Holiday reference photo!).
 */
const sharedSnowPuffGeom = new THREE.SphereGeometry(1, 6, 5);

function createSnowRidge(w, d, yTop, isRound = false, radius = 0.23) {
  const count = 24;
  const inst = new THREE.InstancedMesh(sharedSnowPuffGeom, freshSnowMat, count);
  const dummy = new THREE.Object3D();
  let seed = Math.round((w + d + radius) * 1000) + 29;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < count; i++) {
    const t = i / count;
    let x, z;
    if (isRound) {
      const a = t * Math.PI * 2;
      x = Math.cos(a) * (radius * 0.94);
      z = Math.sin(a) * (radius * 0.94);
    } else {
      const perim = t * 4;
      const hw = w * 0.485;
      const hd = d * 0.485;
      if (perim < 1) {
        x = THREE.MathUtils.lerp(-hw, hw, perim);
        z = hd;
      } else if (perim < 2) {
        x = hw;
        z = THREE.MathUtils.lerp(hd, -hd, perim - 1);
      } else if (perim < 3) {
        x = THREE.MathUtils.lerp(hw, -hw, perim - 2);
        z = -hd;
      } else {
        x = -hw;
        z = THREE.MathUtils.lerp(-hd, hd, perim - 3);
      }
    }
    const rx = 0.03 + rand() * 0.022;
    const ry = 0.018 + rand() * 0.013;
    dummy.position.set(x + (rand() - 0.5) * 0.014, yTop + ry * 0.48, z + (rand() - 0.5) * 0.014);
    dummy.scale.set(rx, ry, rx);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  return inst;
}

/**
 * Signature Chanel Holiday FRONT-FACING Couture Bow tied right across the front of the box:
 * - Sculpted woven grosgrain center knot dusted with fresh snow
 * - Lush double-winged loops angled out to left & right with snow flecks on top crests
 * - Two crisp wide diagonal ribbon tails displaying metallic gold "MKT · 2026" lettering
 * - Gleaming winter pearl + prominent 3D brushed-gold asymmetric 5-point comet star charm!
 */
function createChanelFrontCoutureBow(ribbonMat, scale = 1) {
  const bow = new THREE.Group();

  // Center knotted grosgrain pillow
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.038 * scale, 12, 10), ribbonMat);
  knot.scale.set(1.18, 0.95, 0.72);
  bow.add(knot);

  // Soft snow dusting resting on top of the knot
  const snowKnot = new THREE.Mesh(new THREE.SphereGeometry(0.02 * scale, 8, 6), freshSnowMat);
  snowKnot.scale.set(1.3, 0.55, 0.9);
  snowKnot.position.set(0, 0.032 * scale, 0.012 * scale);
  bow.add(snowKnot);

  // Left & right wide sculptural grosgrain bow loops
  const loopGeom = new THREE.TorusGeometry(0.072 * scale, 0.024 * scale, 10, 20);
  [-1, 1].forEach((dir) => {
    const loop = new THREE.Mesh(loopGeom, ribbonMat);
    loop.scale.set(1.32, 0.68, 0.48);
    loop.position.set(dir * 0.088 * scale, 0.024 * scale, 0.016 * scale);
    loop.rotation.z = dir * 0.24;
    loop.rotation.y = -dir * 0.28;
    bow.add(loop);

    // Snow crest delicately resting on top of each bow wing
    const wingSnow = new THREE.Mesh(new THREE.SphereGeometry(0.022 * scale, 8, 6), freshSnowMat);
    wingSnow.scale.set(1.6, 0.48, 0.8);
    wingSnow.position.set(dir * 0.088 * scale, 0.068 * scale, 0.018 * scale);
    wingSnow.rotation.z = dir * 0.2;
    bow.add(wingSnow);
  });

  // Two wide crisp diagonal ribbon tails draping down left & right with "MKT · 2026" typography!
  const tailGeom = new THREE.BoxGeometry(0.165 * scale, 0.056 * scale, 0.008 * scale);
  [-1, 1].forEach((dir) => {
    const tail = new THREE.Mesh(tailGeom, ribbonMat);
    tail.position.set(dir * 0.095 * scale, -0.056 * scale, 0.024 * scale);
    tail.rotation.z = -dir * 0.42;
    tail.rotation.y = -dir * 0.14;
    bow.add(tail);
  });

  // White winter pearl + large gleaming 3D brushed-gold asymmetric comet star charm!
  const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.02 * scale, 10, 10), pearlCharmMat);
  pearl.position.set(-0.008 * scale, -0.036 * scale, 0.036 * scale);
  bow.add(pearl);

  const starCharm = new THREE.Mesh(getCometStarCharmGeometry(), goldCharmMat);
  starCharm.scale.setScalar(scale * 1.12);
  starCharm.position.set(0.004 * scale, -0.092 * scale, 0.044 * scale);
  starCharm.rotation.z = -0.16;
  bow.add(starCharm);

  return bow;
}

/**
 * Builds a Chanel Holiday Edition inspired 3D gift box with speckled starry cotton paper,
 * embossed gold wreaths, vertical + horizontal woven 'MKT · 2026' grosgrain ribbon,
 * lush front-facing couture bow, thick powdery snow ridge on top, and gleaming gold comet star charm!
 */
export function buildGiftMesh(giftData) {
  const colorEntry = GIFT_COLORS.find((c) => c.id === giftData.color) || GIFT_COLORS[0];
  const ribbonEntry = RIBBON_COLORS.find((r) => r.id === giftData.ribbon) || RIBBON_COLORS[0];

  const boxMat = createBoxMaterial(colorEntry.hex, giftData.material);
  const ribbonMat = createRibbonMaterial(ribbonEntry.hex);

  const root = new THREE.Group();
  root.userData.giftId = giftData.id;

  const lidGroup = new THREE.Group();
  lidGroup.name = 'lidGroup';

  const shape = giftData.shape || 'cube';
  let bodyH = 0.36;

  if (shape === 'hatbox') {
    const radius = 0.235;
    bodyH = 0.31;
    const lidH = 0.082;
    const bandW = 0.062;

    const body = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.01, bodyH, 32), boxMat);
    body.position.y = bodyH / 2;
    root.add(body);

    // Horizontal belly ribbon + vertical front ribbon wrap
    const horizBand = new THREE.Mesh(
      new THREE.CylinderGeometry(radius + 0.008, radius + 0.008, bandW, 32, 1, true),
      ribbonMat
    );
    horizBand.position.y = bodyH * 0.54;
    root.add(horizBand);

    const vertBand = new THREE.Mesh(
      new THREE.BoxGeometry(bandW, bodyH + 0.006, radius * 2 + 0.016),
      ribbonMat
    );
    vertBand.position.y = bodyH / 2;
    root.add(vertBand);

    const lidY = bodyH - lidH * 0.2;
    const lid = new THREE.Mesh(
      new THREE.CylinderGeometry(radius + 0.018, radius + 0.018, lidH, 32),
      boxMat
    );
    lid.position.y = lidY;
    lidGroup.add(lid);

    const topBand = new THREE.Mesh(
      new THREE.BoxGeometry(bandW, lidH + 0.01, (radius + 0.02) * 2),
      ribbonMat
    );
    topBand.position.y = lidY;
    lidGroup.add(topBand);

    const lidTopY = lidY + lidH * 0.5;
    lidGroup.add(createSnowRidge(0, 0, lidTopY, true, radius + 0.016));

    // Signature front-facing couture bow + gold comet star!
    const frontBow = createChanelFrontCoutureBow(ribbonMat, 1.05);
    frontBow.position.set(0, bodyH * 0.54, radius + 0.016);
    root.add(frontBow);
  } else {
    let w = 0.42;
    let d = 0.36;
    let lidH = 0.076;
    if (shape === 'tall') {
      w = 0.36;
      d = 0.3;
      bodyH = 0.49;
      lidH = 0.082;
    } else if (shape === 'flat') {
      w = 0.48;
      d = 0.36;
      bodyH = 0.27;
      lidH = 0.062;
    } else {
      w = 0.42;
      d = 0.35;
      bodyH = 0.36;
      lidH = 0.076;
    }

    const body = new THREE.Mesh(new RoundedBoxGeometry(w, bodyH, d, 2, 0.015), boxMat);
    body.position.y = bodyH / 2;
    root.add(body);

    const bandW = 0.064;
    // Vertical ribbon wrapping front -> top -> back
    const vertBand = new THREE.Mesh(
      new THREE.BoxGeometry(bandW, bodyH + 0.008, d + 0.014),
      ribbonMat
    );
    vertBand.position.y = bodyH / 2;
    root.add(vertBand);

    // Horizontal belly ribbon wrapping all 4 sides around the center (just like the Chanel photo!)
    const horizBand = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.014, bandW, d + 0.014),
      ribbonMat
    );
    horizBand.position.y = bodyH * 0.54;
    root.add(horizBand);

    const lidW = w + 0.024;
    const lidD = d + 0.024;
    const lidY = bodyH - lidH * 0.22;
    const lid = new THREE.Mesh(new RoundedBoxGeometry(lidW, lidH, lidD, 2, 0.012), boxMat);
    lid.position.y = lidY;
    lidGroup.add(lid);

    const topBandZ = new THREE.Mesh(
      new THREE.BoxGeometry(bandW, lidH + 0.01, lidD + 0.012),
      ribbonMat
    );
    topBandZ.position.y = lidY;
    lidGroup.add(topBandZ);

    const lidTopY = lidY + lidH * 0.5;
    lidGroup.add(createSnowRidge(lidW, lidD, lidTopY, false));

    // Iconic Chanel FRONT-FACING Couture Bow + Gold Comet Star right on the front face!
    const frontBow = createChanelFrontCoutureBow(ribbonMat, shape === 'flat' ? 0.94 : 1.08);
    frontBow.position.set(0, bodyH * 0.54, d * 0.5 + 0.014);
    root.add(frontBow);
  }

  root.add(lidGroup);
  root.userData.lidGroup = lidGroup;
  root.userData.baseHeight = bodyH;

  // Visually distinguish Grande (20 ❤️) vs Pequeño (10 ❤️) gifts in 3D!
  const isLarge = giftData.size === 'large' || (!giftData.size && (shape === 'tall' || shape === 'hatbox'));
  const sizeScale = isLarge ? 1.15 : 0.94;
  root.scale.setScalar(sizeScale);

  root.traverse((child) => {
    if (child.isMesh) {
      child.userData.giftId = giftData.id;
    }
  });

  return root;
}

/**
 * ALL gifts sit grounded snugly in the snowy winter pavilion (r = 1.66..2.02),
 * strictly OUTSIDE the sculpted 3D snowy fir boughs (max r = 1.32) with front Chanel bows
 * facing outward so you admire every gold comet star charm as you orbit 360°!
 */
export function computeGiftPlacement(index, total) {
  const innerMax = 9;
  const isOuter = index >= innerMax;
  const ringIndex = isOuter ? index - innerMax : index;
  const ringCount = isOuter
    ? Math.max(9, total - innerMax)
    : Math.min(innerMax, Math.max(total, 6));

  const baseAngle = isOuter ? 0.34 : 0.16;
  const angle = baseAngle + (ringIndex / ringCount) * Math.PI * 2;

  const radius = isOuter ? 2.04 : 1.68 + (index % 2) * 0.17;
  // Face the front Chanel bow & gleaming gold comet star charm outward toward the viewer!
  const rotY = Math.atan2(Math.cos(angle), Math.sin(angle)) + ((index % 3) - 1) * 0.14;

  return {
    x: Math.cos(angle) * radius,
    y: 0.048,
    z: Math.sin(angle) * radius,
    rotY,
  };
}
