import * as THREE from 'three';

const decalTexCache = new Map();

/**
 * Generates cached High-Definition 512x512 CanvasTextures for signature MOBA ground seals:
 * - 'gears'     : Magnus Cascanueces concentric golden clockwork gears
 * - 'snowflake' : Seraphina Boreal giant 6-branch fractal snowflake rune ring
 * - 'solar8'    : Baltazar Arcano 8-point astral solar seal
 * - 'rose'      : Noelia Campana de Oro sacred golden cathedral rose window
 */
function getRunicDecalTexture(style = 'solar8') {
  if (decalTexCache.has(style)) return decalTexCache.get(style);
  const s = 512;
  const cx = s / 2;
  const cy = s / 2;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, s, s);
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.lineCap = 'round';

  // Outer runic circle
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, 232, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 206, 0, Math.PI * 2);
  ctx.stroke();

  if (style === 'gears') {
    // Concentric clockwork gear teeth (Magnus Cascanueces)
    for (const [r, teeth, lw] of [
      [190, 24, 10],
      [126, 16, 8],
      [68, 12, 6],
    ]) {
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 12, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < teeth; i++) {
        const a = (i / teeth) * Math.PI * 2;
        ctx.save();
        ctx.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        ctx.rotate(a);
        ctx.fillRect(-10, -lw / 2, 20, lw);
        ctx.restore();
      }
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * 185, cy + Math.sin(a) * 185);
      ctx.stroke();
    }
  } else if (style === 'snowflake') {
    // 6-branch fractal snowflake crystal (Seraphina Boreal)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a);
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(205, 0);
      ctx.stroke();
      for (const dist of [75, 132, 175]) {
        const len = dist === 175 ? 28 : 42;
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(dist, 0);
        ctx.lineTo(dist + len * 0.65, -len * 0.72);
        ctx.moveTo(dist, 0);
        ctx.lineTo(dist + len * 0.65, len * 0.72);
        ctx.stroke();
      }
      ctx.restore();
    }
  } else if (style === 'rose') {
    // Sacred 12-petal cathedral rose window (Noelia Campana de Oro)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(122, 0, 74, 24, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, 48, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // 8-point astral solar seal (Baltazar Arcano & default)
    ctx.lineWidth = 5;
    for (let k = 0; k < 2; k++) {
      const rot = (k * Math.PI) / 4;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = rot + (i * Math.PI) / 2;
        const px = cx + Math.cos(a) * 202;
        const py = cy + Math.sin(a) * 202;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(cx, cy, 92, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  decalTexCache.set(style, tex);
  return tex;
}

/**
 * Builds a multi-part Holographic Fresnel Steam Locomotive + glowing rails for Gizmo Taller's Ultimate ("Expreso Polar").
 */
function buildHolographicPolarExpress(colorHex = '#00E5FF') {
  const g = new THREE.Group();
  const holoMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const wireMat = new THREE.MeshBasicMaterial({
    color: '#e0f2fe',
    wireframe: true,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });

  // Boiler cylinder
  const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.58, 2.35, 16), holoMat);
  boiler.rotation.x = Math.PI / 2;
  boiler.position.set(0, 0.92, 0.35);
  g.add(boiler, new THREE.Mesh(boiler.geometry, wireMat).translateY(0.92).translateZ(0.35));

  // Engineer Cab
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.24, 1.35, 1.15), holoMat);
  cab.position.set(0, 1.12, -1.15);
  g.add(cab);

  // Smokestack funnel
  const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.14, 0.65, 12), holoMat);
  stack.position.set(0, 1.65, 1.12);
  g.add(stack);

  // Cowcatcher plow
  const plow = new THREE.Mesh(new THREE.ConeGeometry(0.68, 0.72, 4), holoMat);
  plow.rotation.x = Math.PI / 2;
  plow.position.set(0, 0.45, 1.82);
  g.add(plow);

  // Glowing Holographic Rails beneath the locomotive
  const railGeo = new THREE.BoxGeometry(0.1, 0.08, 6.2);
  const railL = new THREE.Mesh(railGeo, holoMat);
  railL.position.set(-0.62, 0.06, 0.2);
  const railR = new THREE.Mesh(railGeo, holoMat);
  railR.position.set(0.62, 0.06, 0.2);
  g.add(railL, railR);

  return g;
}

/**
 * Pooled 3D VFX Engine with zero memory leaks:
 * - Curved SlashRibbonMesh synced with weapon swings
 * - High-Definition CanvasTexture runic ground seals (Magnus gears, Seraphina snowflake, Baltazar solar8, Noelia rose)
 * - Translucent Fresnel spherical shields & vertical orbital laser pillars
 * - Multi-part Holographic Polar Express locomotive on glowing rails (Gizmo Taller)
 * - 90ms white emissive hit-flash, color-coded floating damage/heal numbers, micro camera-shake & esports banners
 */
export class VFXEngine {
  constructor(scene, { floatLayer = null, bannerEl = null, camera = null } = {}) {
    this.scene = scene;
    this.floatLayer = floatLayer;
    this.bannerEl = bannerEl;
    this.camera = camera;

    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.activeItems = [];
    this.flashEntries = [];
    this.shake = { timeLeft: 0, duration: 0.25, amplitude: 0 };

    this.geos = {
      ring: new THREE.RingGeometry(0.45, 0.72, 36),
      decal: new THREE.PlaneGeometry(2.2, 2.2),
      slash: new THREE.TorusGeometry(1.18, 0.1, 8, 30, Math.PI * 1.15),
      pillar: new THREE.CylinderGeometry(0.45, 1.05, 5.8, 18, 1, true),
      shield: new THREE.SphereGeometry(1.25, 22, 16),
      orb: new THREE.IcosahedronGeometry(0.26, 1),
      spike: new THREE.ConeGeometry(0.32, 1.65, 6),
    };

    this.pools = {
      ring: [],
      decal: [],
      slash: [],
      pillar: [],
      shield: [],
      spike: [],
    };
  }

  acquire(poolKey, colorHex, opacity = 0.92) {
    let mesh = this.pools[poolKey].pop();
    if (!mesh) {
      let mat;
      if (poolKey === 'shield') {
        mat = new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(colorHex),
          emissive: new THREE.Color(colorHex),
          emissiveIntensity: 0.9,
          transparent: true,
          opacity: 0.36,
          roughness: 0.15,
          metalness: 0.1,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
      } else {
        mat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(colorHex),
          transparent: true,
          opacity,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        });
      }
      mesh = new THREE.Mesh(this.geos[poolKey], mat);
      this.root.add(mesh);
    } else {
      mesh.visible = true;
      mesh.material.color.set(colorHex);
      if (mesh.material.emissive) mesh.material.emissive.set(colorHex);
      mesh.material.opacity = opacity;
    }
    mesh.scale.set(1, 1, 1);
    mesh.rotation.set(0, 0, 0);
    return mesh;
  }

  release(item) {
    if (!item?.mesh) return;
    item.mesh.visible = false;
    if (this.pools[item.poolKey]) {
      this.pools[item.poolKey].push(item.mesh);
    } else {
      this.root.remove(item.mesh);
      item.mesh.traverse?.((c) => {
        if (c.isMesh) {
          c.geometry?.dispose?.();
          c.material?.dispose?.();
        }
      });
    }
  }

  spawnSlashRibbon(pos, yaw, colorHex = '#00E5FF', scale = 1.15) {
    const mesh = this.acquire('slash', colorHex, 0.92);
    mesh.position.set(pos.x, pos.y + 1.05, pos.z);
    mesh.rotation.set(Math.PI * 0.44, yaw, -0.9);
    mesh.scale.setScalar(scale);
    this.activeItems.push({
      poolKey: 'slash',
      mesh,
      age: 0,
      maxAge: 0.34,
      update: (dt, p) => {
        mesh.rotation.z += dt * 9.5;
        mesh.material.opacity = (1 - p) * 0.92;
      },
    });
  }

  spawnRunicAoE(x, z, radius = 2.4, colorHex = '#D4AF37', duration = 0.85, decalStyle = null) {
    if (decalStyle) {
      const mesh = this.acquire('decal', colorHex, 0.92);
      mesh.material.map = getRunicDecalTexture(decalStyle);
      mesh.material.needsUpdate = true;
      mesh.position.set(x, 0.08, z);
      mesh.rotation.set(-Math.PI / 2, 0, 0);
      this.activeItems.push({
        poolKey: 'decal',
        mesh,
        age: 0,
        maxAge: duration,
        update: (dt, p) => {
          const s = (0.65 + Math.min(1, p * 2.2) * 0.65) * radius;
          mesh.scale.set(s, s, 1);
          mesh.rotation.z += dt * 1.4;
          mesh.material.opacity = p > 0.72 ? (1 - (p - 0.72) / 0.28) * 0.92 : 0.92;
        },
      });
      return;
    }

    const mesh = this.acquire('ring', colorHex, 0.92);
    mesh.position.set(x, 0.08, z);
    mesh.rotation.x = -Math.PI / 2;
    this.activeItems.push({
      poolKey: 'ring',
      mesh,
      age: 0,
      maxAge: duration,
      update: (dt, p) => {
        const s = 0.55 + p * radius * 1.45;
        mesh.scale.set(s, s, 1);
        mesh.rotation.z += dt * 3.2;
        mesh.material.opacity = (1 - p) * 0.92;
      },
    });
  }

  spawnOrbitalPillar(x, z, radius = 2.6, colorHex = '#FF3B00', duration = 1.05, decalStyle = 'solar8') {
    const mesh = this.acquire('pillar', colorHex, 0.72);
    mesh.position.set(x, 2.9, z);
    this.spawnRunicAoE(x, z, radius, colorHex, duration * 1.15, decalStyle);
    this.activeItems.push({
      poolKey: 'pillar',
      mesh,
      age: 0,
      maxAge: duration,
      update: (dt, p) => {
        mesh.rotation.y += dt * 5.8;
        const w = (0.7 + p * 0.65) * (radius * 0.42);
        mesh.scale.set(w, 1, w);
        mesh.material.opacity = (1 - p) * 0.72;
      },
    });
  }

  spawnFresnelShield(followObj, colorHex = '#00E5FF', duration = 2.4) {
    const mesh = this.acquire('shield', colorHex, 0.38);
    this.activeItems.push({
      poolKey: 'shield',
      mesh,
      age: 0,
      maxAge: duration,
      update: (dt, p) => {
        if (followObj) {
          mesh.position.set(followObj.position.x, followObj.position.y + 1.05, followObj.position.z);
        }
        mesh.rotation.y += dt * 1.6;
        const pulse = 1 + Math.sin(p * Math.PI * 6) * 0.04;
        mesh.scale.setScalar(pulse);
        mesh.material.opacity = p > 0.8 ? (1 - (p - 0.8) / 0.2) * 0.38 : 0.38;
      },
    });
  }

  spawnSkillSpectacle(kind, origin, target, yaw, colorHex, followObj = null) {
    if (kind === 'lava_cage' || kind === 'stalagmite_crater') {
      this.spawnRunicAoE(target.x, target.z, 3.2, colorHex, 1.35, kind === 'stalagmite_crater' ? 'snowflake' : null);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const spike = this.acquire('spike', colorHex, 0.95);
        spike.position.set(target.x + Math.cos(a) * 1.9, 0.82, target.z + Math.sin(a) * 1.9);
        this.activeItems.push({
          poolKey: 'spike',
          mesh: spike,
          age: 0,
          maxAge: 1.5,
          update: (_, p) => {
            const rise = p < 0.2 ? p / 0.2 : p > 0.8 ? (1 - p) / 0.2 : 1;
            spike.scale.set(1, Math.max(0.05, rise), 1);
            spike.material.opacity = rise * 0.92;
          },
        });
      }
      this.triggerShake(0.32, 0.26);
      return;
    }

    if (kind === 'triple_quake') {
      // Magnus Cascanueces concentric golden clockwork gears!
      this.spawnRunicAoE(target.x, target.z, 3.4, colorHex, 1.45, 'gears');
      this.spawnSlashRibbon(origin, yaw, colorHex, 1.4);
      this.triggerShake(0.32, 0.28);
      return;
    }

    if (kind === 'frost_ring' || kind === 'crystal_storm') {
      // Seraphina Boreal giant fractal snowflake seal!
      this.spawnRunicAoE(target.x, target.z, 3.4, colorHex, 1.45, 'snowflake');
      if (kind === 'crystal_storm') this.spawnOrbitalPillar(target.x, target.z, 3.0, colorHex, 1.15, 'snowflake');
      this.triggerShake(0.28, 0.22);
      return;
    }

    if (kind === 'sanctuary_zone') {
      // Noelia Campana de Oro sacred cathedral rose window!
      this.spawnRunicAoE(origin.x, origin.z, 3.5, colorHex, 1.6, 'rose');
      this.spawnFresnelShield(followObj, colorHex, 2.2);
      return;
    }

    if (kind === 'shield_burn' || kind === 'hex_shield' || kind === 'blessing_shield' || kind === 'rage_buff' || kind === 'sprint_shield' || kind === 'counter_stance') {
      this.spawnFresnelShield(followObj, colorHex, 2.2);
      this.spawnRunicAoE(origin.x, origin.z, 2.4, colorHex, 0.9, kind === 'blessing_shield' ? 'rose' : null);
      return;
    }

    if (kind === 'orbital_laser' || kind === 'volcanic_geyser' || kind === 'aurora_meteor' || kind === 'fiery_cross' || kind === 'gold_barrage') {
      this.spawnOrbitalPillar(target.x, target.z, 3.3, colorHex, 1.2, 'solar8');
      this.triggerShake(0.34, 0.3);
      return;
    }

    if (kind === 'polar_express') {
      // Multi-part Holographic Fresnel Polar Express Locomotive on glowing cyan rails!
      const loco = buildHolographicPolarExpress(colorHex);
      loco.rotation.y = yaw;
      const sx = origin.x;
      const sz = origin.z;
      const dx = Math.sin(yaw);
      const dz = Math.cos(yaw);
      this.root.add(loco);
      this.activeItems.push({
        poolKey: null,
        mesh: loco,
        age: 0,
        maxAge: 1.05,
        update: (_, p) => {
          loco.position.set(sx + dx * p * 11.5, 0, sz + dz * p * 11.5);
          loco.traverse((c) => {
            if (c.isMesh && c.material) c.material.opacity = (1 - p * 0.65) * 0.8;
          });
        },
      });
      this.spawnRunicAoE(target.x, target.z, 2.8, colorHex, 0.95, 'gears');
      this.triggerShake(0.32, 0.28);
      return;
    }

    this.spawnSlashRibbon(origin, yaw, colorHex, 1.25);
    this.spawnRunicAoE(target.x, target.z, 2.1, colorHex, 0.65);
  }

  triggerHitFlash(object, durationSec = 0.09) {
    if (!object) return;
    const saved = [];
    object.traverse((c) => {
      if (!c.isMesh || !c.material || !c.material.emissive) return;
      saved.push({
        mat: c.material,
        color: c.material.emissive.clone(),
        intensity: c.material.emissiveIntensity,
      });
      c.material.emissive.set(0xffffff);
      c.material.emissiveIntensity = 2.4;
    });
    if (saved.length) {
      this.flashEntries.push({ saved, remaining: durationSec });
    }
  }

  triggerShake(duration = 0.26, amplitude = 0.22) {
    this.shake.duration = Math.max(this.shake.duration, duration);
    this.shake.timeLeft = Math.max(this.shake.timeLeft, duration);
    this.shake.amplitude = Math.max(this.shake.amplitude, amplitude);
  }

  getShakeOffset(dt) {
    if (this.shake.timeLeft <= 0) return { x: 0, y: 0 };
    this.shake.timeLeft = Math.max(0, this.shake.timeLeft - dt);
    const k = this.shake.timeLeft / Math.max(0.01, this.shake.duration);
    const amp = this.shake.amplitude * k * k;
    return {
      x: (Math.random() - 0.5) * 2 * amp,
      y: (Math.random() - 0.5) * 1.4 * amp,
    };
  }

  spawnFloatingText(worldPos, text, color = '#FF6B6B', canvasEl = null) {
    if (!this.floatLayer || !this.camera) return;
    const v = new THREE.Vector3(worldPos.x, worldPos.y, worldPos.z).project(this.camera);
    if (v.z > 1) return;
    const rect = (canvasEl || this.floatLayer).getBoundingClientRect();
    const sx = ((v.x + 1) / 2) * rect.width;
    const sy = ((-v.y + 1) / 2) * rect.height;
    const el = document.createElement('div');
    el.className = 'lcb-dmg-num';
    el.textContent = text;
    el.style.left = `${Math.round(sx)}px`;
    el.style.top = `${Math.round(sy)}px`;
    el.style.color = color;
    this.floatLayer.appendChild(el);
    setTimeout(() => el.remove(), 860);
  }

  showBanner(text, color = '#D4AF37') {
    if (!this.bannerEl) return;
    this.bannerEl.textContent = text;
    this.bannerEl.style.color = color;
    this.bannerEl.hidden = false;
    clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(() => {
      if (this.bannerEl) this.bannerEl.hidden = true;
    }, 2600);
  }

  update(dt) {
    for (let i = this.activeItems.length - 1; i >= 0; i--) {
      const it = this.activeItems[i];
      it.age += dt;
      const p = it.age / it.maxAge;
      if (p >= 1) {
        this.release(it);
        this.activeItems.splice(i, 1);
      } else {
        it.update(dt, p);
      }
    }

    for (let i = this.flashEntries.length - 1; i >= 0; i--) {
      const f = this.flashEntries[i];
      f.remaining -= dt;
      if (f.remaining <= 0) {
        for (const s of f.saved) {
          s.mat.emissive.copy(s.color);
          s.mat.emissiveIntensity = s.intensity;
        }
        this.flashEntries.splice(i, 1);
      }
    }
  }

  dispose() {
    for (const it of this.activeItems) this.release(it);
    this.activeItems.length = 0;
    for (const key of Object.keys(this.pools)) {
      for (const m of this.pools[key]) {
        m.material?.dispose?.();
      }
      this.pools[key].length = 0;
    }
    for (const g of Object.values(this.geos)) g.dispose?.();
    this.scene.remove(this.root);
  }
}
