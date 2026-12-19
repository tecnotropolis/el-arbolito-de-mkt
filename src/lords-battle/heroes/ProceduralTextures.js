import * as THREE from 'three';

const textureSetCache = new Map();

/**
 * Generates cached procedural CanvasTexture PBR triplets (roughnessMap, bumpMap, emissiveMap)
 * for brushed metal, lava cracks, ice veins, glowing runes, royal fabric, and brass gears.
 */
export function getProceduralPbrMaps(kind = 'brushed_metal', accentHex = '#00E5FF') {
  const cacheKey = `${kind}:${accentHex}`;
  if (textureSetCache.has(cacheKey)) return textureSetCache.get(cacheKey);

  const size = 256;
  const roughCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  const emiCanvas = document.createElement('canvas');
  roughCanvas.width = bumpCanvas.width = emiCanvas.width = size;
  roughCanvas.height = bumpCanvas.height = emiCanvas.height = size;

  const rCtx = roughCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const eCtx = emiCanvas.getContext('2d');

  // Base fills
  rCtx.fillStyle = kind === 'royal_fabric' ? '#c8c8c8' : kind === 'ice_veins' ? '#424242' : '#646464';
  rCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  if (kind === 'brushed_metal' || kind === 'brass_gears') {
    for (let y = 0; y < size; y += 2) {
      const v = 70 + Math.floor((Math.sin(y * 0.7) * 0.5 + 0.5) * 44);
      rCtx.fillStyle = `rgb(${v},${v},${v})`;
      rCtx.fillRect(0, y, size, 1);
      bCtx.fillStyle = `rgb(${115 + (v % 26)},${115 + (v % 26)},${115 + (v % 26)})`;
      bCtx.fillRect(0, y, size, 1);
    }
    // Armor plate seams & rivets
    bCtx.strokeStyle = '#303030';
    bCtx.lineWidth = 3;
    bCtx.strokeRect(10, 10, size - 20, size - 20);
    bCtx.strokeRect(10, size / 2, size - 20, size / 2 - 10);
    if (kind === 'brass_gears') {
      bCtx.strokeStyle = '#d4d4d4';
      bCtx.lineWidth = 4;
      for (const [cx, cy, rad] of [[68, 72, 34], [176, 168, 42]]) {
        bCtx.beginPath();
        bCtx.arc(cx, cy, rad, 0, Math.PI * 2);
        bCtx.stroke();
      }
      eCtx.strokeStyle = accentHex;
      eCtx.lineWidth = 2;
      eCtx.beginPath();
      eCtx.arc(176, 168, 16, 0, Math.PI * 2);
      eCtx.stroke();
    }
  } else if (kind === 'lava_obsidian') {
    // Cracked obsidian stone with glowing magma veins
    rCtx.fillStyle = '#929292';
    rCtx.fillRect(0, 0, size, size);
    const drawCrack = (x0, y0, x1, y1, width) => {
      bCtx.strokeStyle = '#181818';
      bCtx.lineWidth = width + 2;
      bCtx.beginPath();
      bCtx.moveTo(x0, y0);
      bCtx.quadraticCurveTo((x0 + x1) * 0.5 + 18, (y0 + y1) * 0.5 - 16, x1, y1);
      bCtx.stroke();

      eCtx.strokeStyle = accentHex;
      eCtx.lineWidth = width;
      eCtx.shadowColor = accentHex;
      eCtx.shadowBlur = 8;
      eCtx.beginPath();
      eCtx.moveTo(x0, y0);
      eCtx.quadraticCurveTo((x0 + x1) * 0.5 + 18, (y0 + y1) * 0.5 - 16, x1, y1);
      eCtx.stroke();
      eCtx.shadowBlur = 0;

      rCtx.strokeStyle = '#222222';
      rCtx.lineWidth = width;
      rCtx.beginPath();
      rCtx.moveTo(x0, y0);
      rCtx.quadraticCurveTo((x0 + x1) * 0.5 + 18, (y0 + y1) * 0.5 - 16, x1, y1);
      rCtx.stroke();
    };
    drawCrack(16, 20, 236, 130, 4);
    drawCrack(110, 8, 64, 244, 3);
    drawCrack(180, 70, 240, 242, 3);
    drawCrack(20, 175, 192, 212, 3);
  } else if (kind === 'ice_veins') {
    // Crystalline ice facets & frost fractures
    for (let i = 0; i < 16; i++) {
      const x = (i * 53) % size;
      const y = (i * 89) % size;
      bCtx.strokeStyle = '#dcefff';
      bCtx.lineWidth = 2;
      bCtx.beginPath();
      bCtx.moveTo(x, y);
      bCtx.lineTo(x + 48, y + 32);
      bCtx.lineTo(x + 18, y + 64);
      bCtx.closePath();
      bCtx.stroke();

      eCtx.strokeStyle = accentHex;
      eCtx.globalAlpha = 0.45;
      eCtx.lineWidth = 1.6;
      eCtx.beginPath();
      eCtx.moveTo(x, y);
      eCtx.lineTo(x + 48, y + 32);
      eCtx.stroke();
      eCtx.globalAlpha = 1;
    }
  } else if (kind === 'arcane_runes') {
    // Geometric glowing runes etched into dark armor/cloth
    eCtx.strokeStyle = accentHex;
    eCtx.lineWidth = 2.6;
    eCtx.shadowColor = accentHex;
    eCtx.shadowBlur = 7;
    bCtx.strokeStyle = '#e5e5e5';
    bCtx.lineWidth = 3;
    for (let cx = 64; cx < size; cx += 128) {
      for (let cy = 64; cy < size; cy += 128) {
        eCtx.beginPath();
        eCtx.arc(cx, cy, 34, 0, Math.PI * 2);
        eCtx.moveTo(cx, cy - 34);
        eCtx.lineTo(cx + 28, cy + 18);
        eCtx.lineTo(cx - 28, cy + 18);
        eCtx.closePath();
        eCtx.stroke();

        bCtx.beginPath();
        bCtx.arc(cx, cy, 34, 0, Math.PI * 2);
        bCtx.stroke();
      }
    }
    eCtx.shadowBlur = 0;
  } else {
    // Royal fabric weave & gold embroidery stripes
    for (let y = 0; y < size; y += 4) {
      bCtx.fillStyle = y % 8 === 0 ? '#909090' : '#727272';
      bCtx.fillRect(0, y, size, 2);
    }
    eCtx.strokeStyle = accentHex;
    eCtx.globalAlpha = 0.25;
    eCtx.lineWidth = 3;
    eCtx.strokeRect(18, 18, size - 36, size - 36);
    eCtx.globalAlpha = 1;
  }

  const wrap = (canvas, isColor = false) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  const result = {
    roughnessMap: wrap(roughCanvas, false),
    bumpMap: wrap(bumpCanvas, false),
    emissiveMap: wrap(emiCanvas, true),
  };
  textureSetCache.set(cacheKey, result);
  return result;
}
