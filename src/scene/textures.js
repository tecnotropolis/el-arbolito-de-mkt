import * as THREE from 'three';

const textureCache = new Map();

function cached(key, factory) {
  if (textureCache.has(key)) return textureCache.get(key);
  const tex = factory();
  textureCache.set(key, tex);
  return tex;
}

/**
 * Chanel Holiday Edition inspired haute-couture cotton-linen box texture:
 * - Subtle woven heavyweight cotton grain
 * - Fine twinkling silver & gold micro-glitter flecks dusted across the surface
 * - Delicate embossed gold-foil celestial botanical wreaths & tiny starbursts
 */
export function createCoutureBoxTexture(baseHex, style = 'matte') {
  return cached(`couture_box:${baseHex}:${style}`, () => {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);

    const c = new THREE.Color(baseHex);
    const luma = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
    const isLightPaper = luma > 0.58;

    // 1. Subtle woven cotton-rag paper fibers
    ctx.strokeStyle = isLightPaper ? 'rgba(130, 118, 102, 0.055)' : 'rgba(255, 250, 240, 0.045)';
    ctx.lineWidth = 1;
    for (let i = 0; i < size; i += 6) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }

    // Soft vignette depth near box edges
    const vig = ctx.createRadialGradient(size / 2, size / 2, size * 0.15, size / 2, size / 2, size * 0.72);
    vig.addColorStop(0, 'rgba(255,255,255,0.04)');
    vig.addColorStop(1, 'rgba(0,0,0,0.16)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, size, size);

    // Deterministic RNG
    let seed = 7331 + baseHex.charCodeAt(1) * 19;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // 2. Signature Chanel Holiday fine glittering stardust micro-speckles across paper
    const speckCount = style === 'printed' ? 950 : 620;
    for (let i = 0; i < speckCount; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 0.55 + rand() * 1.45;
      const gold = rand() > 0.35;
      if (isLightPaper) {
        ctx.fillStyle = gold
          ? `rgba(182, 142, 68, ${0.28 + rand() * 0.45})`
          : `rgba(92, 96, 115, ${0.18 + rand() * 0.3})`;
      } else {
        ctx.fillStyle = gold
          ? `rgba(248, 224, 168, ${0.32 + rand() * 0.52})`
          : `rgba(235, 242, 255, ${0.26 + rand() * 0.44})`;
      }
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Delicate embossed gold-foil celestial wreaths & mini stars (signature Chanel Holiday motif!)
    const goldInk = isLightPaper ? 'rgba(176, 134, 58, 0.72)' : 'rgba(236, 202, 130, 0.68)';
    const goldSoft = isLightPaper ? 'rgba(176, 134, 58, 0.32)' : 'rgba(236, 202, 130, 0.3)';

    const drawWreath = (cx, cy, radius) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = goldInk;
      ctx.lineWidth = 1.4;
      // Outer dotted/laurel circle
      for (let k = 0; k < 18; k++) {
        const a = (k / 18) * Math.PI * 2;
        const lx = Math.cos(a) * radius;
        const ly = Math.sin(a) * radius;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(a + Math.PI / 2);
        ctx.beginPath();
        ctx.ellipse(0, 0, 4.5, 2.0, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      // Subtle inner ring + tiny 4-point star center
      ctx.strokeStyle = goldSoft;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.64, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = goldInk;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const rad = i % 2 === 0 ? radius * 0.34 : radius * 0.1;
        const a = (i * Math.PI) / 4;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    const drawStarburst = (cx, cy, r) => {
      ctx.fillStyle = goldInk;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const rad = i % 2 === 0 ? r : r * 0.24;
        const a = (i * Math.PI) / 4;
        if (i === 0) ctx.moveTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
        else ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
    };

    // Place refined embossed wreaths symmetrically like luxury atelier wrapping
    drawWreath(118, 134, 42);
    drawWreath(392, 372, 46);
    drawStarburst(374, 126, 13);
    drawStarburst(138, 388, 12);
    drawStarburst(258, 92, 8);
    drawStarburst(258, 424, 9);

    // Optional extra pattern overlays for 'printed' (constellations) & 'striped' (fine pinstripes)
    if (style === 'printed') {
      for (let row = 0; row < 6; row++) {
        for (let col = 0; col < 6; col++) {
          const x = 44 + col * 86 + (row % 2 ? 42 : 0);
          const y = 44 + row * 86;
          drawStarburst(x, y, 7.5);
        }
      }
    } else if (style === 'striped') {
      ctx.save();
      ctx.translate(size / 2, size / 2);
      ctx.rotate(-Math.PI / 4);
      for (let x = -size * 1.4; x < size * 1.4; x += 36) {
        ctx.fillStyle = goldSoft;
        ctx.fillRect(x, -size * 1.4, 3.5, size * 2.8);
      }
      ctx.restore();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  });
}

/**
 * Woven glittery grosgrain luxury ribbon texture with metallic gold "MKT · 2026"
 * lettering repeating cleanly along the ribbon (inspired by the Chanel Holiday ribbon!).
 */
export function createWovenGrosgrainRibbonTexture(ribbonHex) {
  return cached(`grosgrain_v2:${ribbonHex}`, () => {
    const w = 512;
    const h = 128;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = ribbonHex;
    ctx.fillRect(0, 0, w, h);

    const c = new THREE.Color(ribbonHex);
    const luma = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
    const isLightRibbon = luma > 0.62;

    // 1. Fine woven grosgrain cross-ribbing
    ctx.strokeStyle = isLightRibbon ? 'rgba(110, 95, 80, 0.12)' : 'rgba(255, 248, 236, 0.1)';
    ctx.lineWidth = 2;
    for (let x = 0; x < w; x += 5) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }

    // Woven stitched selvedge edges along top and bottom of ribbon
    ctx.strokeStyle = isLightRibbon ? 'rgba(155, 118, 54, 0.55)' : 'rgba(238, 206, 134, 0.52)';
    ctx.lineWidth = 3;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, 10);
    ctx.lineTo(w, 10);
    ctx.moveTo(0, h - 10);
    ctx.lineTo(w, h - 10);
    ctx.stroke();
    ctx.setLineDash([]);

    // 2. Subtle shimmering metallic threads woven into the grosgrain
    let seed = 5123 + ribbonHex.charCodeAt(1) * 11;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 340; i++) {
      const x = rand() * w;
      const y = rand() * h;
      ctx.fillStyle = isLightRibbon
        ? `rgba(176, 138, 66, ${0.22 + rand() * 0.38})`
        : `rgba(252, 234, 186, ${0.25 + rand() * 0.45})`;
      ctx.fillRect(x, y, 2, 1.5);
    }

    // 3. Crisp metallic gold typography "MKT · 2026" stamped cleanly along center of ribbon
    ctx.fillStyle = isLightRibbon ? '#855c1c' : '#fae09e';
    ctx.shadowColor = isLightRibbon ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 2;
    ctx.font = '700 32px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('M K T  ·  2 0 2 6', w * 0.25, h / 2);
    ctx.fillText('M K T  ·  2 0 2 6', w * 0.75, h / 2);
    ctx.shadowBlur = 0;

    // Subtle frosted snow flecks along ribbon edges (matching Chanel winter photo)
    for (let i = 0; i < 65; i++) {
      const x = rand() * w;
      const topEdge = rand() > 0.5;
      const y = topEdge ? rand() * 14 : h - rand() * 14;
      ctx.fillStyle = `rgba(255, 253, 250, ${0.42 + rand() * 0.45})`;
      ctx.beginPath();
      ctx.arc(x, y, 1.2 + rand() * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.set(1.25, 1);
    tex.anisotropy = 4;
    return tex;
  });
}

/**
 * Honed Calacatta Warm Ivory / Snow marble texture for the minimalist crystal pedestal.
 */
export function createMarblePedestalTexture(atmosphere = 'sunset_snow') {
  return cached(`calacatta_v3:${atmosphere}`, () => {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createRadialGradient(size / 2, size / 2, 18, size / 2, size / 2, size / 2);
    if (atmosphere === 'velada') {
      grad.addColorStop(0, '#fbf4ea');
      grad.addColorStop(0.68, '#efe3d2');
      grad.addColorStop(1, '#decab1');
    } else if (atmosphere === 'aurora') {
      grad.addColorStop(0, '#f4f9ff');
      grad.addColorStop(0.68, '#e2eef8');
      grad.addColorStop(1, '#c7dced');
    } else {
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.68, '#f7f2f6');
      grad.addColorStop(1, '#e8dfeb');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    let seed = 9157;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let v = 0; v < 9; v++) {
      const isGold = v % 3 === 0;
      ctx.strokeStyle = isGold ? 'rgba(208, 174, 112, 0.16)' : 'rgba(138, 128, 146, 0.08)';
      ctx.lineWidth = isGold ? 0.9 : 1.6 + rand() * 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      let x = rand() * size;
      let y = rand() * size;
      ctx.moveTo(x, y);
      for (let s = 0; s < 6; s++) {
        const cx = x + (rand() - 0.5) * 90;
        const cy = y + (rand() - 0.5) * 90;
        x += (rand() - 0.5) * 120;
        y += (rand() - 0.5) * 120;
        ctx.quadraticCurveTo(cx, cy, x, y);
      }
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  });
}

export function createPedestalGlowRingTexture() {
  return cached('pedestal:under_glow', () => {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.24, size / 2, size / 2, size * 0.5);
    grad.addColorStop(0, 'rgba(255, 206, 130, 0.0)');
    grad.addColorStop(0.35, 'rgba(255, 208, 134, 0.45)');
    grad.addColorStop(0.62, 'rgba(240, 174, 96, 0.24)');
    grad.addColorStop(1, 'rgba(220, 140, 60, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  });
}

export function createGlowTexture() {
  return cached('glow:radial_warm', () => {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255, 253, 245, 1)');
    grad.addColorStop(0.2, 'rgba(255, 236, 188, 0.85)');
    grad.addColorStop(0.5, 'rgba(250, 198, 114, 0.28)');
    grad.addColorStop(1, 'rgba(240, 170, 80, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  });
}

export function createSnowflakeTexture() {
  return cached('snow:soft_v2', () => {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255, 252, 248, 0.96)');
    grad.addColorStop(0.45, 'rgba(255, 248, 240, 0.62)');
    grad.addColorStop(1, 'rgba(255, 242, 230, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  });
}

/**
 * Powdery snow micro-grain texture with subtle icy frost highlights for 3D tree boughs & snowdrifts.
 */
export function createFrostSnowTexture() {
  return cached('snow:frost_grain_v1', () => {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#f8f5f2';
    ctx.fillRect(0, 0, size, size);

    let seed = 31415;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Soft velvety snow shadows & powder pillows
    for (let i = 0; i < 180; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 10 + rand() * 26;
      const g = ctx.createRadialGradient(x, y, 1, x, y, r);
      const bright = rand() > 0.45;
      g.addColorStop(0, bright ? 'rgba(255,255,255,0.28)' : 'rgba(214,218,232,0.18)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp micro-ice frost glints
    for (let i = 0; i < 420; i++) {
      const x = rand() * size;
      const y = rand() * size;
      ctx.fillStyle = rand() > 0.3 ? 'rgba(255,255,255,0.75)' : 'rgba(255,244,218,0.55)';
      ctx.fillRect(x, y, 1.5, 1.5);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    return tex;
  });
}

/**
 * Smooth feathered radial alpha map so the sculpted 3D snowdrift skirt melts
 * seamlessly into the surrounding snowy landscape with zero hard floating rim.
 */
export function createSnowSkirtAlphaTexture() {
  return cached('snow:skirt_alpha_v2', () => {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);

    const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.14, size / 2, size / 2, size * 0.49);
    grad.addColorStop(0.0, '#ffffff');
    grad.addColorStop(0.36, '#d8d8d8');
    grad.addColorStop(0.62, '#787878');
    grad.addColorStop(0.84, '#242424');
    grad.addColorStop(1.0, '#000000');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    return tex;
  });
}

/**
 * Warm organic spruce bark texture for the Christmas tree trunk.
 */
export function createBarkTexture() {
  return cached('wood:spruce_bark_v1', () => {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#5a3a26';
    ctx.fillRect(0, 0, size, size);

    let seed = 8821;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 160; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const h = 24 + rand() * 70;
      const w = 2 + rand() * 5;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(38,22,14,0.38)' : 'rgba(128,88,60,0.28)';
      ctx.fillRect(x, y, w, h);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  });
}

