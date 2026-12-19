import * as THREE from 'three';
import { getProceduralPbrMaps } from './ProceduralTextures.js';

/**
 * Helper: Sculpted curved LatheGeometry from 2D profile points [[r, y], ...]
 */
function createLathe(points, segments = 18) {
  const pts = points.map(([r, y]) => new THREE.Vector2(r, y));
  return new THREE.LatheGeometry(pts, segments);
}

/**
 * Helper: Beveled ExtrudeGeometry from 2D shape points [[x, y], ...]
 */
function createExtrudedBlade(points, depth = 0.04, bevelSize = 0.015) {
  const shape = new THREE.Shape();
  points.forEach(([x, y], idx) => {
    if (idx === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

/**
 * Helper: Curved TubeGeometry along 3D Catmull-Rom path
 */
function createCurvedTube(points3, radius = 0.032, tubularSegments = 16, radialSegments = 8) {
  const curve = new THREE.CatmullRomCurve3(points3.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  return new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false);
}

/**
 * Injects subtle Fresnel ice/rim brilliance on translucent frost armor plates (Bjorn Escarcha & crystalline parts).
 */
function createFresnelIceMaterial(hex = '#66E0FF') {
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(hex),
    emissive: new THREE.Color(hex),
    emissiveIntensity: 0.38,
    roughness: 0.14,
    metalness: 0.12,
    transmission: 0.42,
    transparent: true,
    opacity: 0.88,
    ior: 1.35,
    thickness: 0.5,
  });
  return mat;
}

function createHeroMaterials(spec) {
  const p = spec.palette;
  const pbr = getProceduralPbrMaps(p.texKind || 'brushed_metal', p.accent);
  const isCloth = p.texKind === 'royal_fabric';

  const armor = new THREE.MeshStandardMaterial({
    color: new THREE.Color(p.primary),
    roughness: isCloth ? 0.82 : 0.36,
    metalness: isCloth ? 0.18 : 0.72,
    roughnessMap: pbr.roughnessMap,
    bumpMap: pbr.bumpMap,
    bumpScale: 0.028,
    emissive: new THREE.Color(p.accent),
    emissiveMap: pbr.emissiveMap,
    emissiveIntensity: p.texKind === 'lava_obsidian' || p.texKind === 'arcane_runes' ? 1.55 : 0.55,
  });

  const trim = new THREE.MeshStandardMaterial({
    color: new THREE.Color(p.secondary),
    roughness: 0.32,
    metalness: 0.78,
    bumpMap: pbr.bumpMap,
    bumpScale: 0.016,
  });

  const gold = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#D4AF37'),
    roughness: 0.24,
    metalness: 0.92,
  });

  const emissive = new THREE.MeshStandardMaterial({
    color: new THREE.Color(p.accent),
    emissive: new THREE.Color(p.accent),
    emissiveIntensity: 1.9,
    roughness: 0.18,
    metalness: 0.35,
    toneMapped: false,
  });

  const skin = new THREE.MeshStandardMaterial({
    color: new THREE.Color(p.skin || '#e5c4a8'),
    roughness: 0.68,
    metalness: 0.04,
  });

  const darkMetal = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#131822'),
    roughness: 0.42,
    metalness: 0.76,
  });

  const ice = createFresnelIceMaterial(p.accent);

  return { armor, trim, gold, emissive, skin, darkMetal, ice };
}

function buildHeadgear(kind, headGroup, mats, spec) {
  if (kind === 'krampus_horns') {
    const helm = new THREE.Mesh(
      createLathe([[0.01, 0.2], [0.16, 0.18], [0.19, 0.06], [0.17, -0.02]], 14),
      mats.armor
    );
    headGroup.add(helm);
    for (const s of [-1, 1]) {
      const horn = new THREE.Mesh(
        createCurvedTube(
          [[s * 0.12, 0.12, 0.02], [s * 0.28, 0.26, -0.04], [s * 0.36, 0.46, 0.06], [s * 0.24, 0.58, 0.14]],
          0.036,
          16
        ),
        mats.trim
      );
      headGroup.add(horn);
    }
  } else if (kind === 'imperial_shako') {
    const shako = new THREE.Mesh(
      createLathe([[0.15, 0.06], [0.17, 0.14], [0.21, 0.36], [0.19, 0.4], [0.01, 0.4]], 16),
      mats.trim
    );
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.022, 8, 20), mats.gold);
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.14;
    const emblem = new THREE.Mesh(new THREE.IcosahedronGeometry(0.052, 0), mats.emissive);
    emblem.position.set(0, 0.26, 0.19);
    headGroup.add(shako, band, emblem);
  } else if (kind === 'viking_horned_helm') {
    const dome = new THREE.Mesh(
      createLathe([[0.01, 0.22], [0.16, 0.19], [0.185, 0.05], [0.16, -0.02]], 16),
      mats.armor
    );
    const crest = new THREE.Mesh(
      createExtrudedBlade([[-0.03, 0.05], [0.03, 0.05], [0.02, 0.25], [-0.02, 0.25]], 0.22, 0.01),
      mats.ice
    );
    crest.rotation.y = Math.PI / 2;
    headGroup.add(dome, crest);
    for (const s of [-1, 1]) {
      const h = new THREE.Mesh(
        createCurvedTube([[s * 0.14, 0.1, 0], [s * 0.3, 0.2, 0.04], [s * 0.32, 0.36, 0.12]], 0.034),
        mats.trim
      );
      headGroup.add(h);
    }
  } else if (kind === 'paladin_crown' || kind === 'astral_crown' || kind === 'ice_needle_crown') {
    const crownGeo = createExtrudedBlade(
      [[-0.18, 0], [-0.14, 0.16], [-0.07, 0.07], [0, 0.22], [0.07, 0.07], [0.14, 0.16], [0.18, 0]],
      0.03,
      0.01
    );
    const crownMat = kind === 'ice_needle_crown' ? mats.ice : mats.gold;
    const c1 = new THREE.Mesh(crownGeo, crownMat);
    c1.position.set(0, 0.13, 0.13);
    const c2 = c1.clone();
    c2.position.set(0, 0.13, -0.13);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.02, 8, 22), crownMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.14;
    headGroup.add(c1, c2, ring);
  } else if (kind === 'winged_diadem') {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.018, 8, 20), mats.gold);
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.13;
    headGroup.add(band);
    for (const s of [-1, 1]) {
      const wing = new THREE.Mesh(
        createExtrudedBlade([[0, 0], [s * 0.18, 0.06], [s * 0.24, 0.2], [s * 0.1, 0.14]], 0.018, 0.006),
        mats.emissive
      );
      wing.position.set(s * 0.12, 0.12, 0.02);
      headGroup.add(wing);
    }
  } else if (kind === 'antler_helm') {
    const helm = new THREE.Mesh(createLathe([[0.01, 0.2], [0.17, 0.16], [0.18, 0.03]], 14), mats.armor);
    headGroup.add(helm);
    for (const s of [-1, 1]) {
      const main = new THREE.Mesh(
        createCurvedTube([[s * 0.1, 0.15, 0], [s * 0.24, 0.34, -0.02], [s * 0.38, 0.56, 0.06]], 0.024),
        mats.emissive
      );
      const fork = new THREE.Mesh(
        createCurvedTube([[s * 0.22, 0.31, 0], [s * 0.18, 0.48, 0.1]], 0.018),
        mats.emissive
      );
      headGroup.add(main, fork);
    }
  } else if (kind === 'angular_hood' || kind === 'ranger_hood') {
    const hood = new THREE.Mesh(
      createLathe([[0.01, 0.27], [0.14, 0.22], [0.22, 0.06], [0.21, -0.06]], 8),
      mats.armor
    );
    hood.position.z = -0.02;
    headGroup.add(hood);
  } else if (kind === 'frost_mask') {
    const mask = new THREE.Mesh(
      createExtrudedBlade([[-0.12, -0.08], [0.12, -0.08], [0.14, 0.08], [0, 0.14], [-0.14, 0.08]], 0.05, 0.012),
      mats.ice
    );
    mask.position.set(0, 0.02, 0.12);
    headGroup.add(mask);
  } else if (kind === 'samurai_crest') {
    const kabuto = new THREE.Mesh(
      createLathe([[0.01, 0.2], [0.18, 0.15], [0.22, 0.02]], 14),
      mats.armor
    );
    const vCrest = new THREE.Mesh(
      createExtrudedBlade([[0, 0], [-0.24, 0.22], [-0.18, 0.25], [0, 0.07], [0.18, 0.25], [0.24, 0.22]], 0.02, 0.008),
      mats.gold
    );
    vCrest.position.set(0, 0.13, 0.15);
    headGroup.add(kabuto, vCrest);
  } else if (kind === 'furnace_helm') {
    const helm = new THREE.Mesh(createLathe([[0.02, 0.24], [0.17, 0.2], [0.19, 0.02], [0.17, -0.05]], 10), mats.armor);
    const grate = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.05), mats.emissive);
    grate.position.set(0, 0.03, 0.15);
    headGroup.add(helm, grate);
  } else if (kind === 'holo_visor') {
    const visor = new THREE.Mesh(
      createCurvedTube([[-0.15, 0.04, 0.06], [0, 0.04, 0.18], [0.15, 0.04, 0.06]], 0.028),
      mats.emissive
    );
    headGroup.add(visor);
  } else if (kind === 'radiant_halo') {
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.022, 10, 32), mats.emissive);
    halo.position.set(0, 0.22, -0.14);
    headGroup.add(halo);
  } else if (kind === 'tesla_goggles') {
    for (const s of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.014, 8, 16), mats.gold);
      rim.position.set(s * 0.065, 0.045, 0.145);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.048, 14), mats.emissive);
      lens.position.set(s * 0.065, 0.045, 0.152);
      headGroup.add(rim, lens);
    }
  }

  // Sculpted beard if defined (Bjorn Escarcha, Klaus Vanguardia)
  if (spec.build.beard) {
    const beardMat = new THREE.MeshStandardMaterial({ color: spec.build.beard, roughness: 0.85, metalness: 0.05 });
    const beard = new THREE.Mesh(
      createExtrudedBlade([[-0.12, 0], [0.12, 0], [0.07, -0.22], [0, -0.28], [-0.07, -0.22]], 0.08, 0.02),
      beardMat
    );
    beard.position.set(0, -0.06, 0.1);
    headGroup.add(beard);
  }
}

function buildBackMount(kind, backMount, mats, animParts) {
  if (kind === 'clockwork_gears') {
    for (const [x, y, rad, dir] of [[-0.14, 0.1, 0.19, 1], [0.16, -0.05, 0.15, -1]]) {
      const gearGroup = new THREE.Group();
      gearGroup.position.set(x, y, -0.18);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.028, 8, 20), mats.gold);
      gearGroup.add(ring);
      for (let t = 0; t < 8; t++) {
        const a = (t / 8) * Math.PI * 2;
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.055, 0.03), mats.gold);
        tooth.position.set(Math.cos(a) * (rad + 0.03), Math.sin(a) * (rad + 0.03), 0);
        tooth.rotation.z = a;
        gearGroup.add(tooth);
      }
      backMount.add(gearGroup);
      animParts.gears.push({ obj: gearGroup, dir });
    }
  } else if (kind === 'crystal_wings') {
    for (const s of [-1, 1]) {
      const wingPivot = new THREE.Group();
      wingPivot.position.set(s * 0.14, 0.12, -0.12);
      for (let f = 0; f < 4; f++) {
        const feather = new THREE.Mesh(
          createExtrudedBlade([[0, 0], [s * (0.48 - f * 0.06), 0.14 - f * 0.06], [s * (0.62 - f * 0.08), 0.02 - f * 0.09], [s * 0.1, -0.05]], 0.022, 0.008),
          f % 2 === 0 ? mats.ice : mats.emissive
        );
        feather.position.y = 0.08 - f * 0.08;
        wingPivot.add(feather);
      }
      backMount.add(wingPivot);
      animParts.wings.push({ obj: wingPivot, side: s });
    }
  } else if (kind === 'floating_crystals' || kind === 'solar_orbs') {
    const orbitGroup = new THREE.Group();
    orbitGroup.position.set(0, 0.1, -0.14);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const gem = new THREE.Mesh(
        new THREE.IcosahedronGeometry(kind === 'solar_orbs' ? 0.11 : 0.12, kind === 'solar_orbs' ? 1 : 0),
        kind === 'solar_orbs' ? mats.emissive : mats.ice
      );
      gem.position.set(Math.cos(a) * 0.42, Math.sin(a) * 0.22 + 0.12, Math.sin(a) * 0.18 - 0.12);
      orbitGroup.add(gem);
    }
    backMount.add(orbitGroup);
    animParts.orbiters.push(orbitGroup);
  } else if (kind === 'imperial_cape' || kind === 'floating_scarf' || kind === 'golden_ribbon' || kind === 'astral_ribbon') {
    const w = kind === 'floating_scarf' ? 0.18 : 0.44;
    const len = kind === 'floating_scarf' ? 0.85 : 1.05;
    const cape = new THREE.Mesh(
      createExtrudedBlade([[-w * 0.65, 0], [w * 0.65, 0], [w, -len], [-w, -len]], 0.025, 0.008),
      kind === 'golden_ribbon' || kind === 'astral_ribbon' ? mats.emissive : mats.armor
    );
    cape.position.set(0, 0.16, -0.18);
    cape.rotation.x = 0.14;
    backMount.add(cape);
    animParts.capes.push(cape);
  } else if (kind === 'reactor_drone') {
    // Reactor backpack + floating Tesla companion drone on right shoulder!
    const pack = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.34, 10), mats.darkMetal);
    pack.position.set(0, 0.02, -0.18);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.28, 10), mats.emissive);
    tube.position.set(0, 0.04, -0.25);
    backMount.add(pack, tube);

    const drone = new THREE.Group();
    drone.position.set(0.5, 0.46, -0.05);
    const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12, 1), mats.gold);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), mats.emissive);
    eye.position.z = 0.1;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.016, 8, 20), mats.emissive);
    ring.rotation.x = Math.PI / 2;
    drone.add(body, eye, ring);
    backMount.add(drone);
    animParts.drones.push(drone);
  } else if (kind === 'energy_quiver') {
    const quiver = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.055, 0.52, 8), mats.trim);
    quiver.position.set(-0.14, 0.04, -0.18);
    quiver.rotation.z = -0.32;
    const tips = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.14, 6), mats.emissive);
    tips.position.set(-0.22, 0.32, -0.18);
    backMount.add(quiver, tips);
  } else if (kind === 'smoke_stacks') {
    for (const s of [-1, 1]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.42, 8), mats.darkMetal);
      pipe.position.set(s * 0.18, 0.22, -0.16);
      pipe.rotation.z = -s * 0.22;
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), mats.emissive);
      glow.position.set(s * 0.23, 0.43, -0.16);
      backMount.add(pipe, glow);
    }
  } else if (kind === 'lava_chains') {
    for (const s of [-1, 1]) {
      const chain = new THREE.Mesh(
        createCurvedTube([[s * 0.16, 0.15, -0.15], [s * 0.28, -0.1, -0.22], [s * 0.14, -0.45, -0.18]], 0.024),
        mats.emissive
      );
      backMount.add(chain);
    }
  }
}

function buildWeapon(kind, handGroup, mats) {
  if (!kind || kind === 'none') return null;
  const g = new THREE.Group();
  let tipPos = new THREE.Vector3(0, 0.95, 0.15);

  if (kind === 'infernal_hook_mace') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, 1.15, 8), mats.darkMetal);
    shaft.position.y = 0.42;
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 0), mats.armor);
    head.position.y = 0.96;
    const hook = new THREE.Mesh(createCurvedTube([[0, 0.98, 0], [0.22, 1.12, 0.06], [0.16, 0.85, 0.12]], 0.03), mats.emissive);
    g.add(shaft, head, hook);
    tipPos.set(0.16, 1.08, 0.08);
  } else if (kind === 'clockwork_halberd') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 1.48, 8), mats.darkMetal);
    shaft.position.y = 0.56;
    const axe = new THREE.Mesh(createExtrudedBlade([[0, 0.92], [0.34, 1.06], [0.28, 1.32], [0, 1.2]], 0.036, 0.012), mats.gold);
    const hammer = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.24, 6), mats.armor);
    hammer.rotation.z = Math.PI / 2;
    hammer.position.set(-0.14, 1.08, 0);
    const spear = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.3, 6), mats.emissive);
    spear.position.y = 1.42;
    g.add(shaft, axe, hammer, spear);
    tipPos.set(0.24, 1.38, 0);
  } else if (kind === 'glacier_maul') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.034, 1.18, 8), mats.darkMetal);
    shaft.position.y = 0.44;
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.46, 6), mats.ice);
    head.rotation.z = Math.PI / 2;
    head.position.y = 0.98;
    g.add(shaft, head);
    tipPos.set(0, 1.05, 0);
  } else if (kind === 'boreal_monolith_shield') {
    const shield = new THREE.Mesh(
      createExtrudedBlade([[-0.28, 0.46], [0.28, 0.46], [0.34, 0.05], [0, -0.52], [-0.34, 0.05]], 0.08, 0.02),
      mats.ice
    );
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12, 0), mats.emissive);
    core.position.z = 0.08;
    shield.position.set(-0.08, 0.06, 0.12);
    g.add(shield, core);
    tipPos.set(-0.08, 0.42, 0.18);
  } else if (kind === 'runic_greatsword') {
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.34, 8), mats.darkMetal);
    const guard = new THREE.Mesh(createExtrudedBlade([[-0.24, 0.14], [0.24, 0.14], [0.16, 0.22], [-0.16, 0.22]], 0.05, 0.01), mats.gold);
    const blade = new THREE.Mesh(
      createExtrudedBlade([[-0.11, 0.22], [0.11, 0.22], [0.08, 1.28], [0, 1.54], [-0.08, 1.28]], 0.032, 0.014),
      mats.armor
    );
    const runeEdge = new THREE.Mesh(new THREE.BoxGeometry(0.036, 1.14, 0.055), mats.emissive);
    runeEdge.position.y = 0.82;
    g.add(hilt, guard, blade, runeEdge);
    tipPos.set(0, 1.52, 0);
  } else if (kind === 'astral_lance') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 1.65, 8), mats.gold);
    shaft.position.y = 0.65;
    const tip = new THREE.Mesh(createLathe([[0.09, 1.32], [0.11, 1.46], [0.005, 2.02]], 8), mats.emissive);
    g.add(shaft, tip);
    tipPos.set(0, 1.98, 0);
  } else if (kind === 'frost_axe') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.82, 8), mats.darkMetal);
    shaft.position.y = 0.3;
    const blade = new THREE.Mesh(createExtrudedBlade([[0.02, 0.44], [0.34, 0.62], [0.28, 0.88], [0.02, 0.72]], 0.026, 0.01), mats.emissive);
    g.add(shaft, blade);
    tipPos.set(0.3, 0.82, 0);
  } else if (kind === 'obsidian_dagger') {
    const blade = new THREE.Mesh(createExtrudedBlade([[-0.04, 0], [0.04, 0], [0.08, -0.42], [0, -0.62], [-0.05, -0.36]], 0.02, 0.008), mats.emissive);
    g.add(blade);
    tipPos.set(0, -0.6, 0);
  } else if (kind === 'crystal_scythe') {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 1.62, 8), mats.darkMetal);
    pole.position.y = 0.64;
    const blade = new THREE.Mesh(
      createExtrudedBlade([[0, 1.38], [0.58, 1.46], [0.84, 1.15], [0.62, 1.24], [0.04, 1.24]], 0.026, 0.012),
      mats.emissive
    );
    g.add(pole, blade);
    tipPos.set(0.82, 1.16, 0);
  } else if (kind === 'astral_katana') {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.3, 8), mats.darkMetal);
    const tsuba = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.02, 12), mats.gold);
    tsuba.position.y = 0.16;
    const blade = new THREE.Mesh(
      createExtrudedBlade([[-0.032, 0.17], [0.032, 0.17], [0.05, 1.38], [0.01, 1.52], [-0.018, 1.36]], 0.016, 0.006),
      mats.emissive
    );
    g.add(grip, tsuba, blade);
    tipPos.set(0.02, 1.5, 0);
  } else if (kind === 'fractal_scepter' || kind === 'bell_staff') {
    const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 1.65, 8), mats.gold);
    staff.position.y = 0.62;
    if (kind === 'fractal_scepter') {
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), mats.emissive);
      crystal.position.y = 1.56;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.018, 8, 6), mats.ice);
      ring.position.y = 1.56;
      g.add(staff, crystal, ring);
    } else {
      const bell = new THREE.Mesh(createLathe([[0.01, 0.22], [0.1, 0.18], [0.15, 0.06], [0.2, 0]], 16), mats.gold);
      bell.position.y = 1.42;
      const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), mats.emissive);
      clapper.position.y = 1.41;
      g.add(staff, bell, clapper);
    }
    tipPos.set(0, 1.6, 0);
  } else if (kind === 'floating_grimoire') {
    const coverL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.26, 0.022), mats.armor);
    coverL.position.set(-0.08, 0.14, 0.14);
    coverL.rotation.y = 0.4;
    const coverR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.26, 0.022), mats.armor);
    coverR.position.set(0.08, 0.14, 0.14);
    coverR.rotation.y = -0.4;
    const glow = new THREE.Mesh(new THREE.IcosahedronGeometry(0.065, 0), mats.emissive);
    glow.position.set(0, 0.18, 0.22);
    g.add(coverL, coverR, glow);
    tipPos.set(0, 0.2, 0.24);
  } else if (kind === 'arcane_orb_focus') {
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12, 1), mats.emissive);
    orb.position.set(0, 0.16, 0.18);
    g.add(orb);
    tipPos.set(0, 0.16, 0.2);
  } else if (kind === 'censer_lantern') {
    const chain = new THREE.Mesh(createCurvedTube([[0, 0, 0], [0, -0.36, 0.14]], 0.016), mats.gold);
    const lantern = new THREE.Mesh(createLathe([[0.02, 0.16], [0.14, 0.1], [0.12, -0.1], [0.02, -0.16]], 8), mats.darkMetal);
    lantern.position.set(0, -0.42, 0.16);
    const fire = new THREE.Mesh(new THREE.IcosahedronGeometry(0.09, 0), mats.emissive);
    fire.position.set(0, -0.42, 0.16);
    g.add(chain, lantern, fire);
    tipPos.set(0, -0.42, 0.18);
  } else if (kind === 'pulse_cannon_rifle') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.72), mats.trim);
    body.position.set(0, 0.06, 0.32);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.56, 10), mats.darkMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.08, 0.72);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.16, 12), mats.gold);
    drum.position.set(0, -0.02, 0.34);
    const muzzle = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.016, 8, 16), mats.emissive);
    muzzle.position.set(0, 0.08, 1.0);
    g.add(body, barrel, drum, muzzle);
    tipPos.set(0, 0.08, 1.04);
  } else if (kind === 'compound_bow') {
    const bow = new THREE.Mesh(
      createCurvedTube([[0, -0.58, -0.14], [0, -0.22, 0.18], [0, 0.22, 0.18], [0, 0.58, -0.14]], 0.025),
      mats.trim
    );
    const string = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.12, 6), mats.emissive);
    string.position.z = -0.14;
    g.add(bow, string);
    tipPos.set(0, 0, 0.28);
  } else if (kind === 'laser_arrow') {
    const arrow = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.75, 6), mats.emissive);
    arrow.rotation.x = Math.PI / 2;
    arrow.position.z = 0.24;
    g.add(arrow);
    tipPos.set(0, 0, 0.62);
  } else if (kind === 'tesla_wrench') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.88, 8), mats.gold);
    shaft.position.y = 0.34;
    const jaw = new THREE.Mesh(
      createExtrudedBlade([[-0.18, 0.74], [-0.08, 0.74], [-0.08, 0.9], [0.08, 0.9], [0.08, 0.74], [0.18, 0.74], [0.16, 1.02], [-0.16, 1.02]], 0.04, 0.01),
      mats.darkMetal
    );
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.018, 8, 16), mats.emissive);
    coil.position.y = 0.84;
    g.add(shaft, jaw, coil);
    tipPos.set(0, 0.98, 0);
  }

  const tipAnchor = new THREE.Object3D();
  tipAnchor.position.copy(tipPos);
  g.add(tipAnchor);
  handGroup.add(g);
  return { group: g, tipAnchor };
}

/**
 * Builds a complete, sculpted AAA procedural 3D hero mounted on a real 14-pivot
 * hierarchical humanoid rig ready for 60fps skeletal combat animation.
 */
export function buildProceduralHero(spec) {
  const mats = createHeroMaterials(spec);
  const b = spec.build || {};
  const bulk = b.bulk || 1.0;

  const animParts = { gears: [], wings: [], orbiters: [], capes: [], drones: [] };

  // TRUE 14-PIVOT ARTICULATED SKELETON HIERARCHY
  const root = new THREE.Group();
  root.name = `hero_${spec.id}`;
  root.scale.setScalar(b.scale || 1.0);

  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.94, 0);
  root.add(pelvis);

  const spine = new THREE.Group();
  spine.position.set(0, 0.14, 0);
  pelvis.add(spine);

  const chest = new THREE.Group();
  chest.position.set(0, 0.24, 0);
  spine.add(chest);

  const head = new THREE.Group();
  head.position.set(0, 0.34, 0);
  chest.add(head);

  const backMount = new THREE.Group();
  backMount.position.set(0, 0.12, 0);
  chest.add(backMount);

  const shoulderL = new THREE.Group();
  shoulderL.position.set(-0.3 * bulk, 0.22, 0);
  chest.add(shoulderL);
  const elbowL = new THREE.Group();
  elbowL.position.set(0, -0.3, 0);
  shoulderL.add(elbowL);
  const handL = new THREE.Group();
  handL.position.set(0, -0.28, 0);
  elbowL.add(handL);

  const shoulderR = new THREE.Group();
  shoulderR.position.set(0.3 * bulk, 0.22, 0);
  chest.add(shoulderR);
  const elbowR = new THREE.Group();
  elbowR.position.set(0, -0.3, 0);
  shoulderR.add(elbowR);
  const handR = new THREE.Group();
  handR.position.set(0, -0.28, 0);
  elbowR.add(handR);

  const hipL = new THREE.Group();
  hipL.position.set(-0.14 * bulk, -0.04, 0);
  pelvis.add(hipL);
  const kneeL = new THREE.Group();
  kneeL.position.set(0, -0.44, 0);
  hipL.add(kneeL);
  const ankleL = new THREE.Group();
  ankleL.position.set(0, -0.44, 0);
  kneeL.add(ankleL);

  const hipR = new THREE.Group();
  hipR.position.set(0.14 * bulk, -0.04, 0);
  pelvis.add(hipR);
  const kneeR = new THREE.Group();
  kneeR.position.set(0, -0.44, 0);
  hipR.add(kneeR);
  const ankleR = new THREE.Group();
  ankleR.position.set(0, -0.44, 0);
  kneeR.add(ankleR);

  // --- SCULPTED ANATOMY & ARMOR PLATES ---
  // Pelvis + sculpted belt + buckle
  const beltMesh = new THREE.Mesh(
    createLathe([[0.17 * bulk, -0.08], [0.22 * bulk, 0.0], [0.21 * bulk, 0.1], [0.16 * bulk, 0.14]], 14),
    mats.trim
  );
  const buckle = new THREE.Mesh(new THREE.IcosahedronGeometry(0.068, 0), mats.gold);
  buckle.position.set(0, 0.03, 0.21 * bulk);
  pelvis.add(beltMesh, buckle);

  // Skirt / Tasset / Imperial Gown (LatheGeometry)
  if (b.skirt === 'imperial_gown' || b.skirt === 'imperial_coat' || b.skirt === 'military_coat') {
    const gown = new THREE.Mesh(
      createLathe([[0.21 * bulk, 0.04], [0.28 * bulk, -0.26], [0.42 * bulk, -0.78], [0.36 * bulk, -0.84]], 18),
      mats.armor
    );
    const goldHem = new THREE.Mesh(new THREE.TorusGeometry(0.39 * bulk, 0.018, 8, 22), mats.gold);
    goldHem.rotation.x = Math.PI / 2;
    goldHem.position.y = -0.78;
    pelvis.add(gown, goldHem);
  } else {
    // Beveled armored tassets on front/left/right
    const tassetGeo = createExtrudedBlade([[-0.11, 0], [0.11, 0], [0.08, -0.34], [0, -0.42], [-0.08, -0.34]], 0.03, 0.01);
    const frontTab = new THREE.Mesh(tassetGeo, mats.armor);
    frontTab.position.set(0, -0.02, 0.19 * bulk);
    const leftTab = new THREE.Mesh(tassetGeo, mats.trim);
    leftTab.position.set(-0.21 * bulk, -0.02, 0);
    leftTab.rotation.y = -Math.PI / 2;
    const rightTab = new THREE.Mesh(tassetGeo, mats.trim);
    rightTab.position.set(0.21 * bulk, -0.02, 0);
    rightTab.rotation.y = Math.PI / 2;
    pelvis.add(frontTab, leftTab, rightTab);
  }

  // Sculpted waist & cuirass chestplate (LatheGeometry + chest core)
  const waistMesh = new THREE.Mesh(
    createLathe([[0.15 * bulk, 0], [0.18 * bulk, 0.12], [0.22 * bulk, 0.26]], 14),
    mats.darkMetal
  );
  spine.add(waistMesh);

  const cuirass = new THREE.Mesh(
    createLathe([[0.21 * bulk, -0.04], [0.29 * bulk, 0.08], [0.31 * bulk, 0.22], [0.2 * bulk, 0.3], [0.1 * bulk, 0.32]], 14),
    mats.armor
  );
  cuirass.scale.set(1.06, 1, 0.8);
  chest.add(cuirass);

  const chestGem = new THREE.Mesh(
    new THREE.IcosahedronGeometry(b.chestCore ? 0.105 : 0.072, 0),
    b.chestCore
      ? new THREE.MeshStandardMaterial({ color: b.chestCore, emissive: b.chestCore, emissiveIntensity: 2.2, toneMapped: false })
      : mats.emissive
  );
  chestGem.position.set(0, 0.14, 0.24 * bulk);
  chest.add(chestGem);

  // Sculpted head + glowing eyes + bespoke headgear
  const headBase = new THREE.Mesh(
    createLathe([[0.05, -0.08], [0.135, -0.03], [0.15, 0.06], [0.13, 0.15], [0.01, 0.19]], 16),
    mats.skin
  );
  head.add(headBase);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), mats.emissive);
    eye.position.set(s * 0.052, 0.048, 0.132);
    head.add(eye);
  }
  buildHeadgear(b.headgear, head, mats, spec);

  // Sculpted curved pauldrons (LatheGeometry) + arms + gauntlets
  const pauldronGeo = createLathe([[0.02, 0.12], [0.14 * bulk, 0.1], [0.19 * bulk, 0.0], [0.16 * bulk, -0.1]], 14);
  const upperArmGeo = createLathe([[0.072 * bulk, 0], [0.082 * bulk, -0.14], [0.064 * bulk, -0.29]], 12);
  const forearmGeo = createLathe([[0.064 * bulk, 0], [0.082 * bulk, -0.16], [0.068 * bulk, -0.27]], 12);

  for (const [sh, el, hd, side] of [[shoulderL, elbowL, handL, -1], [shoulderR, elbowR, handR, 1]]) {
    const pauldron = new THREE.Mesh(pauldronGeo, spec.palette.fresnelIce ? mats.ice : mats.armor);
    pauldron.position.set(side * 0.04, 0.04, 0);
    pauldron.rotation.z = -side * 0.34;
    const trimRing = new THREE.Mesh(new THREE.TorusGeometry(0.15 * bulk, 0.016, 8, 16), mats.gold);
    trimRing.rotation.x = Math.PI / 2;
    trimRing.position.set(side * 0.04, -0.02, 0);
    const upper = new THREE.Mesh(upperArmGeo, mats.darkMetal);
    sh.add(pauldron, trimRing, upper);

    const fore = new THREE.Mesh(forearmGeo, mats.armor);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.074 * bulk, 0.014, 6, 12), mats.gold);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -0.22;
    el.add(fore, cuff);

    const fist = new THREE.Mesh(new THREE.IcosahedronGeometry(0.066 * bulk, 1), mats.trim);
    hd.add(fist);
  }

  // Sculpted armored thighs, greaves & sabaton boots
  const thighGeo = createLathe([[0.098 * bulk, 0], [0.105 * bulk, -0.2], [0.082 * bulk, -0.43]], 12);
  const greaveGeo = createLathe([[0.082 * bulk, 0], [0.102 * bulk, -0.18], [0.078 * bulk, -0.42]], 12);
  const bootGeo = createExtrudedBlade([[-0.08 * bulk, 0], [0.08 * bulk, 0], [0.095 * bulk, -0.09], [-0.095 * bulk, -0.09]], 0.24, 0.02);

  for (const [hp, kn, ak] of [[hipL, kneeL, ankleL], [hipR, kneeR, ankleR]]) {
    hp.add(new THREE.Mesh(thighGeo, mats.darkMetal));
    const greave = new THREE.Mesh(greaveGeo, mats.armor);
    const kneeCap = new THREE.Mesh(new THREE.IcosahedronGeometry(0.078 * bulk, 0), mats.gold);
    kneeCap.position.set(0, -0.02, 0.08 * bulk);
    kn.add(greave, kneeCap);

    const boot = new THREE.Mesh(bootGeo, mats.trim);
    boot.position.set(0, 0.03, 0.05);
    ak.add(boot);
  }

  // Back Mount & Weapons
  buildBackMount(b.back, backMount, mats, animParts);
  const weaponR = buildWeapon(b.weaponR, handR, mats);
  const weaponL = buildWeapon(b.weaponL, handL, mats);

  // Enable shadows cleanly on all meshes
  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  const pivots = {
    root,
    pelvis,
    spine,
    chest,
    head,
    shoulderL,
    elbowL,
    handL,
    shoulderR,
    elbowR,
    handR,
    hipL,
    kneeL,
    ankleL,
    hipR,
    kneeR,
    ankleR,
    backMount,
  };

  return {
    object: root,
    pivots,
    animParts,
    weaponTipR: weaponR?.tipAnchor || handR,
    weaponTipL: weaponL?.tipAnchor || handL,
    animations: [],
    isGlb: false,
    spec,
  };
}
