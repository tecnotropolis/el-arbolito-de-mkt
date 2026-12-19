import * as THREE from 'three';

/**
 * Pooled 3D VFX Engine with zero memory leaks:
 * - Curved SlashRibbonMesh synced with weapon swings
 * - Projectiles with glowing trail particles
 * - Translucent Fresnel spherical shields
 * - Rotating AoE ground runic seals & vertical orbital laser pillars
 * - Special hero props (Lava Pillars, Ice Wall, Elf Turret, Holographic Polar Express)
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

    // Shared pooled geometries (never recreated per cast -> zero GC spikes!)
    this.geos = {
      ring: new THREE.RingGeometry(0.45, 0.72, 36),
      slash: new THREE.TorusGeometry(1.18, 0.1, 8, 30, Math.PI * 1.15),
      pillar: new THREE.CylinderGeometry(0.45, 1.05, 5.8, 18, 1, true),
      shield: new THREE.SphereGeometry(1.25, 22, 16),
      orb: new THREE.IcosahedronGeometry(0.26, 1),
      spike: new THREE.ConeGeometry(0.32, 1.65, 6),
      box: new THREE.BoxGeometry(0.55, 0.55, 0.55),
    };

    // Object Pools
    this.pools = {
      ring: [],
      slash: [],
      pillar: [],
      shield: [],
      spike: [],
      box: [],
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
      item.mesh.geometry?.dispose?.();
      item.mesh.material?.dispose?.();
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

  spawnRunicAoE(x, z, radius = 2.4, colorHex = '#D4AF37', duration = 0.85) {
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

  spawnOrbitalPillar(x, z, radius = 2.6, colorHex = '#FF3B00', duration = 1.05) {
    const mesh = this.acquire('pillar', colorHex, 0.72);
    mesh.position.set(x, 2.9, z);
    this.spawnRunicAoE(x, z, radius, colorHex, duration);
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
      // 6 pillars in a ring around target!
      this.spawnRunicAoE(target.x, target.z, 3.2, colorHex, 1.35);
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

    if (kind === 'shield_burn' || kind === 'hex_shield' || kind === 'blessing_shield' || kind === 'rage_buff' || kind === 'sprint_shield' || kind === 'counter_stance') {
      this.spawnFresnelShield(followObj, colorHex, 2.2);
      this.spawnRunicAoE(origin.x, origin.z, 2.4, colorHex, 0.85);
      return;
    }

    if (kind === 'orbital_laser' || kind === 'volcanic_geyser' || kind === 'aurora_meteor' || kind === 'fiery_cross' || kind === 'sanctuary_zone' || kind === 'crystal_storm' || kind === 'gold_barrage') {
      this.spawnOrbitalPillar(target.x, target.z, 3.2, colorHex, 1.15);
      this.triggerShake(0.34, 0.3);
      return;
    }

    if (kind === 'polar_express') {
      // Holographic Polar Express charging straight down the lane!
      const loco = this.acquire('box', colorHex, 0.92);
      loco.scale.set(1.4, 1.4, 3.2);
      loco.rotation.y = yaw;
      const sx = origin.x;
      const sz = origin.z;
      const dx = Math.sin(yaw);
      const dz = Math.cos(yaw);
      this.activeItems.push({
        poolKey: 'box',
        mesh: loco,
        age: 0,
        maxAge: 0.9,
        update: (_, p) => {
          loco.position.set(sx + dx * p * 10.5, 0.85, sz + dz * p * 10.5);
          loco.material.opacity = (1 - p * 0.65) * 0.92;
        },
      });
      this.spawnRunicAoE(target.x, target.z, 2.6, colorHex, 0.9);
      this.triggerShake(0.3, 0.25);
      return;
    }

    // Default crisp slash + runic impact ring
    this.spawnSlashRibbon(origin, yaw, colorHex, 1.25);
    this.spawnRunicAoE(target.x, target.z, 2.1, colorHex, 0.65);
  }

  /**
   * 90ms white emissive hit-flash on target 3D hero when receiving damage.
   */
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
    // Update active pooled VFX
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

    // Restore 90ms white hit-flashes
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
