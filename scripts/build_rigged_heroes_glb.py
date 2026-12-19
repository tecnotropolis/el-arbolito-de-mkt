#!/usr/bin/env python3
"""
Builds TRUE glTF 2.0 Rigged & Animated 3D Hero Models (.glb) with:
  - Embedded 8-bone hierarchical Skeleton (skins + joints + column-major inverseBindMatrices)
  - Smooth GPU vertex skinning (JOINTS_0 + WEIGHTS_0)
  - Full PBR textures (baseColor, normal, metallicRoughness, selective emissive)
  - 4 embedded glTF AnimationClips ready for Three.js AnimationMixer / drei useAnimations:
      * Idle         (2.8s seamless loop)
      * Basic_Attack (0.65s sharp combat slash)
      * Skill_01     (0.95s heroic spinning slam)
      * Ultimate     (1.65s cinematic leap & earth-shattering impact at ~44%)

Outputs:
  - public/models/heroes/guerrero.glb         (El Jefe Supremo — default Hero Showcase model)
  - public/models/heroes/cyborg.glb           (Duende Cyborg)
  - public/models/heroes/hada.glb             (Hada de Batalla)
  - public/models/heroes/dragon.glb           (Dragón Lanzallamas)
  - public/models/heroes/santa_zombi.glb      (Santa Zombi Bazuca)
  - public/models/heroes/unicornio.glb        (Unicornio Carnívoro)
  - public/models/heroes/krampus.glb          (Krampus)
  - public/models/heroes/reno_zombi.glb       (Reno Zombi)
  - public/models/heroes/noel.glb             (Duende Noel)
"""

import json
import math
import os
import struct
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_mlbb_characters import (
    ART_DIR,
    CHARACTERS,
    build_sculpted_mesh,
    crop_and_normalize,
    generate_emissive_map,
    generate_metallic_roughness_map,
    generate_normal_map,
    pil_to_jpeg_bytes,
)

OUT_HERO_DIR = "/home/antigravity/el-arbolito-de-mkt/public/models/heroes"

HERO_EXPORTS = [
    ("guerrero", "jefe_supremo", "biped"),
    ("cyborg", "cyborg_elf", "biped"),
    ("hada", "battle_fairy", "fairy"),
    ("dragon", "fire_dragon", "fairy"),
    ("santa_zombi", "zombie_santa", "biped"),
    ("unicornio", "carnivore_unicorn", "quadruped"),
    ("krampus", "elf_krampus", "biped"),
    ("reno_zombi", "zombie_reindeer", "quadruped"),
    ("noel", "elf_noel", "biped"),
]

CHAR_MAP = {c["id"]: c for c in CHARACTERS}


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def euler_xyz_to_quat(rx, ry, rz):
    """Returns normalized glTF quaternion [x, y, z, w] from XYZ Euler angles (radians)."""
    cx, sx = math.cos(rx * 0.5), math.sin(rx * 0.5)
    cy, sy = math.cos(ry * 0.5), math.sin(ry * 0.5)
    cz, sz = math.cos(rz * 0.5), math.sin(rz * 0.5)
    x = sx * cy * cz + cx * sy * sz
    y = cx * sy * cz - sx * cy * sz
    z = cx * cy * sz + sx * sy * cz
    w = cx * cy * cz - sx * sy * sz
    n = math.sqrt(x * x + y * y + z * z + w * w) or 1.0
    return [x / n, y / n, z / n, w / n]


def get_skeleton_spec(rig_type="biped"):
    """8-bone hierarchy: [Hips, Spine, Head, HatTip, LeftArm, RightArm, LeftLeg, RightLeg]."""
    if rig_type == "fairy":
        locals_t = [
            (0.0, 0.28, 0.0),
            (0.0, 0.18, 0.0),
            (0.0, 0.16, 0.0),
            (0.0, 0.20, 0.0),
            (-0.12, 0.08, 0.0),
            (0.12, 0.08, 0.0),
            (-0.07, -0.02, 0.0),
            (0.07, -0.02, 0.0),
        ]
    elif rig_type == "quadruped":
        locals_t = [
            (0.0, 0.34, 0.0),
            (0.0, 0.12, 0.0),
            (-0.04, 0.14, 0.0),
            (0.0, 0.20, 0.0),
            (-0.10, -0.14, 0.0),
            (0.04, -0.14, 0.0),
            (0.12, -0.04, 0.0),
            (0.20, -0.04, 0.0),
        ]
    else:
        locals_t = [
            (0.0, 0.25, 0.0),
            (0.0, 0.17, 0.0),
            (0.0, 0.16, 0.0),
            (0.0, 0.22, 0.0),
            (-0.14, 0.07, 0.0),
            (0.14, 0.07, 0.0),
            (-0.075, -0.02, 0.0),
            (0.075, -0.02, 0.0),
        ]

    parents = [-1, 0, 1, 2, 1, 1, 0, 0]
    names = ["Hips", "Spine", "Head", "HatTip", "LeftArm", "RightArm", "LeftLeg", "RightLeg"]

    worlds = []
    for i in range(8):
        lx, ly, lz = locals_t[i]
        p = parents[i]
        if p == -1:
            worlds.append((lx, ly, lz))
        else:
            px, py, pz = worlds[p]
            worlds.append((px + lx, py + ly, pz + lz))

    # Column-major 4x4 inverse bind matrices (pure translation inverse = T(-wx, -wy, -wz))
    ibms = np.zeros((8, 16), dtype=np.float32)
    for i, (wx, wy, wz) in enumerate(worlds):
        m = np.eye(4, dtype=np.float32)
        # In column-major flat layout, translation column is indices 12, 13, 14
        flat = m.T.ravel()
        flat[12] = -wx
        flat[13] = -wy
        flat[14] = -wz
        ibms[i] = flat

    return names, parents, locals_t, ibms


def compute_skin_attributes(positions: np.ndarray, rig_type="biped"):
    x = positions[:, 0]
    y = positions[:, 1]
    n = positions.shape[0]
    w = np.zeros((n, 8), dtype=np.float32)

    if rig_type == "fairy":
        wing_band = smoothstep(0.26, 0.42, y) * (1.0 - smoothstep(0.84, 0.96, y))
        lw = smoothstep(-0.11, -0.22, x) * wing_band
        rw = smoothstep(0.11, 0.22, x) * wing_band
        leg = 1.0 - smoothstep(0.18, 0.34, y)
        ll = leg * (1.0 - smoothstep(-0.025, 0.025, x))
        rl = leg * smoothstep(-0.025, 0.025, x)
        core = np.maximum(0.0, 1.0 - lw - rw - leg)
        hat = core * smoothstep(0.78, 0.90, y)
        head = core * smoothstep(0.55, 0.67, y) * (1.0 - smoothstep(0.78, 0.90, y))
        spine = core * smoothstep(0.30, 0.46, y) * (1.0 - smoothstep(0.55, 0.67, y))
        hips = np.maximum(0.0, core - hat - head - spine)
        w[:, 0], w[:, 1], w[:, 2], w[:, 3] = hips, spine, head, hat
        w[:, 4], w[:, 5], w[:, 6], w[:, 7] = lw, rw, ll, rl
    elif rig_type == "quadruped":
        leg = 1.0 - smoothstep(0.20, 0.36, y)
        front = 1.0 - smoothstep(-0.02, 0.08, x)
        fl = leg * front * (1.0 - smoothstep(-0.10, -0.02, x))
        fr = leg * front * smoothstep(-0.10, -0.02, x)
        rl = leg * (1.0 - front) * (1.0 - smoothstep(0.10, 0.18, x))
        rr = leg * (1.0 - front) * smoothstep(0.10, 0.18, x)
        core = np.maximum(0.0, 1.0 - leg)
        hat = core * smoothstep(0.72, 0.86, y)
        head = core * smoothstep(0.46, 0.60, y) * (1.0 - smoothstep(0.72, 0.86, y))
        spine = core * (1.0 - smoothstep(0.46, 0.60, y)) * (1.0 - smoothstep(0.06, 0.18, x))
        hips = np.maximum(0.0, core - hat - head - spine)
        w[:, 0], w[:, 1], w[:, 2], w[:, 3] = hips, spine, head, hat
        w[:, 4], w[:, 5], w[:, 6], w[:, 7] = fl, fr, rl, rr
    else:
        arm_band = smoothstep(0.20, 0.32, y) * (1.0 - smoothstep(0.54, 0.65, y))
        la = smoothstep(-0.11, -0.19, x) * arm_band
        ra = smoothstep(0.11, 0.19, x) * arm_band
        leg = 1.0 - smoothstep(0.14, 0.28, y)
        ll = leg * (1.0 - smoothstep(-0.025, 0.025, x))
        rl = leg * smoothstep(-0.025, 0.025, x)
        core = np.maximum(0.0, 1.0 - la - ra - leg)
        hat = core * smoothstep(0.74, 0.87, y)
        head = core * smoothstep(0.49, 0.61, y) * (1.0 - smoothstep(0.74, 0.87, y))
        spine = core * smoothstep(0.25, 0.40, y) * (1.0 - smoothstep(0.49, 0.61, y))
        hips = np.maximum(0.0, core - hat - head - spine)
        w[:, 0], w[:, 1], w[:, 2], w[:, 3] = hips, spine, head, hat
        w[:, 4], w[:, 5], w[:, 6], w[:, 7] = la, ra, ll, rl

    # Pick top 4 joint influences per vertex and normalize strictly to 1.0
    order = np.argsort(-w, axis=1)[:, :4]
    top_w = np.take_along_axis(w, order, axis=1)
    sums = top_w.sum(axis=1, keepdims=True)
    sums = np.where(sums < 1e-6, 1.0, sums)
    top_w = (top_w / sums).astype(np.float32)
    joints = order.astype(np.uint16)
    return joints, top_w


def sample_clip_keyframes(clip_name: str, rig_type: str, base_hips_y: float):
    """Generates smooth keyframe tracks for Hips translation + all 8 joint rotations."""
    if clip_name == "Idle":
        dur, steps = 2.8, 29
    elif clip_name == "Basic_Attack":
        dur, steps = 0.65, 20
    elif clip_name == "Skill_01":
        dur, steps = 0.95, 26
    else:  # Ultimate
        dur, steps = 1.65, 36

    times = np.linspace(0.0, dur, steps, dtype=np.float32)
    hips_pos = np.zeros((steps, 3), dtype=np.float32)
    joint_quats = [np.zeros((steps, 4), dtype=np.float32) for _ in range(8)]

    for i, t in enumerate(times):
        p = float(t / dur)
        # Default Euler angles per bone
        e = [[0.0, 0.0, 0.0] for _ in range(8)]
        hy = base_hips_y
        hz = 0.0

        if clip_name == "Idle":
            ang = p * math.tau
            b = math.sin(ang)
            s = math.sin(ang * 0.5)
            hy = base_hips_y + b * 0.015
            e[1] = [b * 0.045, math.sin(ang) * 0.07, 0.0]
            e[2] = [-b * 0.03, -math.sin(ang) * 0.11, math.cos(ang) * 0.04]
            e[3] = [0.0, 0.0, math.sin(ang - 0.6) * 0.08]
            if rig_type == "fairy":
                flap = math.sin(ang * 3.0) * 0.30
                e[4] = [0.0, -0.25 - flap, 0.0]
                e[5] = [0.0, 0.25 + flap, 0.0]
            else:
                e[4] = [b * 0.05, 0.0, -0.07 - b * 0.04]
                e[5] = [-b * 0.05, 0.0, 0.07 + b * 0.04]

        elif clip_name == "Basic_Attack":
            # Windup (0..0.32) -> Explosive forward slash (0.32..0.62) -> Recovery (0.62..1.0)
            if p < 0.32:
                k = math.sin((p / 0.32) * math.pi * 0.5)
                hy = base_hips_y - 0.025 * k
                e[1] = [-0.14 * k, -0.45 * k, 0.06 * k]
                e[5] = [-0.95 * k, 0.25 * k, 0.35 * k]
                e[4] = [0.25 * k, 0.0, -0.22 * k]
            elif p < 0.62:
                k = (p - 0.32) / 0.30
                s = math.sin(k * math.pi * 0.5)
                hy = base_hips_y + 0.045 * math.sin(k * math.pi)
                hz = 0.09 * math.sin(k * math.pi)
                e[1] = [-0.14 + 0.42 * s, -0.45 + 0.98 * s, 0.06 - 0.18 * s]
                e[5] = [-0.95 + 1.55 * s, 0.25 - 0.55 * s, 0.35 - 0.15 * s]
                e[4] = [0.25 - 0.55 * s, 0.0, -0.22]
                e[2] = [-0.10 * s, -0.22 * s, 0.0]
            else:
                k = 1.0 - (p - 0.62) / 0.38
                e[1] = [0.28 * k, 0.53 * k, -0.12 * k]
                e[5] = [0.60 * k, -0.30 * k, 0.20 * k]
                e[4] = [-0.30 * k, 0.0, -0.22 * k]
            if rig_type == "fairy":
                e[4] = [0.0, -0.45 - math.sin(p * math.pi) * 0.55, 0.0]
                e[5] = [0.0, 0.45 + math.sin(p * math.pi) * 0.55, 0.0]

        elif clip_name == "Skill_01":
            # Heroic spinning slam with shoulder lunge
            arc = math.sin(p * math.pi)
            spin = math.sin(p * math.tau)
            hy = base_hips_y + arc * 0.11
            hz = arc * 0.12
            e[0] = [0.08 * arc, spin * 0.48, 0.0]
            e[1] = [0.28 * arc, spin * 0.42, -0.12 * spin]
            e[2] = [-0.12 * arc, -spin * 0.28, 0.0]
            e[3] = [-0.20 * arc, 0.0, 0.14 * spin]
            if rig_type == "fairy":
                e[4] = [0.0, -0.55 - arc * 0.65, 0.0]
                e[5] = [0.0, 0.55 + arc * 0.65, 0.0]
            else:
                e[4] = [-0.85 * arc, 0.0, -0.35 * arc]
                e[5] = [-1.15 * arc, 0.0, 0.35 * arc]
                e[6] = [0.35 * arc, 0.0, 0.0]
                e[7] = [-0.35 * arc, 0.0, 0.0]

        else:  # Ultimate — charge (0..0.24) -> high leap (0.24..0.44) -> IMPACT at 0.44 -> shockwave hold (0.44..0.72) -> return
            if p < 0.24:
                k = math.sin((p / 0.24) * math.pi * 0.5)
                hy = base_hips_y - 0.06 * k
                e[1] = [0.22 * k, 0.0, 0.0]
                e[2] = [0.16 * k, 0.0, 0.0]
                e[4] = [-0.45 * k, 0.0, -0.45 * k]
                e[5] = [-0.45 * k, 0.0, 0.45 * k]
            elif p < 0.44:
                k = (p - 0.24) / 0.20
                lift = math.sin(k * math.pi * 0.72)
                hy = base_hips_y + 0.28 * lift
                hz = 0.06 * k
                e[1] = [-0.32 * lift, -0.25 * lift, 0.0]
                e[2] = [-0.18 * lift, 0.0, 0.0]
                e[4] = [-1.25 * lift, 0.0, -0.42 * lift]
                e[5] = [-1.35 * lift, 0.0, 0.42 * lift]
                e[6] = [0.42 * lift, 0.0, 0.0]
                e[7] = [-0.28 * lift, 0.0, 0.0]
            elif p < 0.72:
                k = (p - 0.44) / 0.28
                slam = 1.0 - 0.3 * k
                hy = base_hips_y - 0.05 * slam
                hz = 0.14 * slam
                e[1] = [0.44 * slam, 0.34 * slam, 0.0]
                e[2] = [-0.18 * slam, -0.20 * slam, 0.0]
                e[3] = [-0.26 * slam, 0.0, 0.0]
                e[4] = [0.45 * slam, 0.0, -0.55 * slam]
                e[5] = [0.68 * slam, 0.0, 0.55 * slam]
            else:
                k = 1.0 - (p - 0.72) / 0.28
                hy = base_hips_y - 0.035 * k
                hz = 0.10 * k
                e[1] = [0.30 * k, 0.24 * k, 0.0]
                e[4] = [0.30 * k, 0.0, -0.38 * k]
                e[5] = [0.48 * k, 0.0, 0.38 * k]
            if rig_type == "fairy":
                flare = math.sin(min(1.0, p * 1.4) * math.pi)
                e[4] = [0.0, -0.40 - flare * 0.85, 0.0]
                e[5] = [0.0, 0.40 + flare * 0.85, 0.0]

        hips_pos[i] = [0.0, hy, hz]
        for j in range(8):
            joint_quats[j][i] = euler_xyz_to_quat(*e[j])

    return times, hips_pos, joint_quats


def export_rigged_animated_glb(out_path: str, textures: dict, mesh_data, normal_scale: float, rig_type: str):
    f_pos, f_nrm, f_uv, f_idx, b_pos, b_nrm, b_uv, b_idx = mesh_data
    f_joints, f_weights = compute_skin_attributes(f_pos, rig_type)
    b_joints, b_weights = compute_skin_attributes(b_pos, rig_type)
    bone_names, parents, locals_t, ibms = get_skeleton_spec(rig_type)

    bin_chunks = []
    buffer_views = []
    accessors = []

    def add_chunk(raw_bytes: bytes, target=None):
        offset = sum(len(c) for c in bin_chunks)
        pad = (4 - (len(raw_bytes) % 4)) % 4
        bin_chunks.append(raw_bytes + (b"\x00" * pad))
        bv = {"buffer": 0, "byteOffset": offset, "byteLength": len(raw_bytes)}
        if target is not None:
            bv["target"] = target
        idx = len(buffer_views)
        buffer_views.append(bv)
        return idx

    def add_accessor(arr: np.ndarray, comp_type: int, acc_type: str, target=None, with_minmax=False):
        bv_idx = add_chunk(arr.tobytes(), target=target)
        acc = {
            "bufferView": bv_idx,
            "componentType": comp_type,
            "count": int(arr.shape[0]),
            "type": acc_type,
        }
        if with_minmax:
            if arr.ndim == 1:
                acc["min"] = [float(arr.min())]
                acc["max"] = [float(arr.max())]
            else:
                acc["min"] = [float(x) for x in arr.min(axis=0)]
                acc["max"] = [float(x) for x in arr.max(axis=0)]
        idx = len(accessors)
        accessors.append(acc)
        return idx

    # Geometry & Skinning attributes
    f_pos_acc = add_accessor(f_pos, 5126, "VEC3", 34962, with_minmax=True)
    f_nrm_acc = add_accessor(f_nrm, 5126, "VEC3", 34962)
    f_uv_acc = add_accessor(f_uv, 5126, "VEC2", 34962)
    f_jnt_acc = add_accessor(f_joints, 5123, "VEC4", 34962)
    f_wgt_acc = add_accessor(f_weights, 5126, "VEC4", 34962)
    f_idx_acc = add_accessor(f_idx, 5123, "SCALAR", 34963)

    b_pos_acc = add_accessor(b_pos, 5126, "VEC3", 34962, with_minmax=True)
    b_nrm_acc = add_accessor(b_nrm, 5126, "VEC3", 34962)
    b_uv_acc = add_accessor(b_uv, 5126, "VEC2", 34962)
    b_jnt_acc = add_accessor(b_joints, 5123, "VEC4", 34962)
    b_wgt_acc = add_accessor(b_weights, 5126, "VEC4", 34962)
    b_idx_acc = add_accessor(b_idx, 5123, "SCALAR", 34963)

    # Inverse bind matrices (8 x MAT4)
    ibm_acc = add_accessor(ibms, 5126, "MAT4")

    # Nodes: 0 = HeroMesh (skinned), 1..8 = 8 Joints, 9 = HeroRoot
    joint_node_ids = list(range(1, 9))
    nodes = [{"name": "HeroMesh", "mesh": 0, "skin": 0}]
    children_map = {i: [] for i in range(8)}
    for i, p in enumerate(parents):
        if p >= 0:
            children_map[p].append(i + 1)

    for i in range(8):
        node = {
            "name": bone_names[i],
            "translation": [float(v) for v in locals_t[i]],
            "rotation": [0.0, 0.0, 0.0, 1.0],
        }
        if children_map[i]:
            node["children"] = children_map[i]
        nodes.append(node)
    nodes.append({"name": "HeroRoot", "children": [0, 1]})

    # Build 4 real glTF AnimationClips: Idle, Basic_Attack, Skill_01, Ultimate
    animations = []
    base_hips_y = float(locals_t[0][1])
    for clip_name in ["Idle", "Basic_Attack", "Skill_01", "Ultimate"]:
        times, hips_pos, joint_quats = sample_clip_keyframes(clip_name, rig_type, base_hips_y)
        t_acc = add_accessor(times, 5126, "SCALAR", with_minmax=True)
        hpos_acc = add_accessor(hips_pos, 5126, "VEC3")

        samplers = [{"input": t_acc, "interpolation": "LINEAR", "output": hpos_acc}]
        channels = [{"sampler": 0, "target": {"node": 1, "path": "translation"}}]

        for j in range(8):
            q_acc = add_accessor(joint_quats[j], 5126, "VEC4")
            s_idx = len(samplers)
            samplers.append({"input": t_acc, "interpolation": "LINEAR", "output": q_acc})
            channels.append({"sampler": s_idx, "target": {"node": j + 1, "path": "rotation"}})

        animations.append({"name": clip_name, "channels": channels, "samplers": samplers})

    # Embedded PBR textures
    img_keys = ["f_base", "b_base", "f_nrm", "b_nrm", "f_mr", "b_mr", "f_emi", "b_emi"]
    images = []
    tex_defs = []
    for idx, k in enumerate(img_keys):
        bv = add_chunk(textures[k])
        images.append({"bufferView": bv, "mimeType": "image/jpeg"})
        tex_defs.append({"sampler": 0, "source": idx})

    bin_blob = b"".join(bin_chunks)

    gltf = {
        "asset": {"version": "2.0", "generator": "MiArbol3D-R3F-RiggedHeroCompiler"},
        "scene": 0,
        "scenes": [{"nodes": [9]}],
        "nodes": nodes,
        "skins": [{"name": "HeroSkeleton", "inverseBindMatrices": ibm_acc, "joints": joint_node_ids, "skeleton": 1}],
        "animations": animations,
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
        "images": images,
        "textures": tex_defs,
        "materials": [
            {
                "name": "FrontPBR",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": 0},
                    "metallicRoughnessTexture": {"index": 4},
                    "roughnessFactor": 1.0,
                    "metallicFactor": 1.0,
                },
                "normalTexture": {"index": 2, "scale": normal_scale},
                "emissiveTexture": {"index": 6},
                "emissiveFactor": [1.0, 1.0, 1.0],
            },
            {
                "name": "BackPBR",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": 1},
                    "metallicRoughnessTexture": {"index": 5},
                    "roughnessFactor": 1.0,
                    "metallicFactor": 1.0,
                },
                "normalTexture": {"index": 3, "scale": normal_scale},
                "emissiveTexture": {"index": 7},
                "emissiveFactor": [1.0, 1.0, 1.0],
            },
        ],
        "meshes": [
            {
                "name": "HeroRiggedMesh",
                "primitives": [
                    {
                        "attributes": {
                            "POSITION": f_pos_acc,
                            "NORMAL": f_nrm_acc,
                            "TEXCOORD_0": f_uv_acc,
                            "JOINTS_0": f_jnt_acc,
                            "WEIGHTS_0": f_wgt_acc,
                        },
                        "indices": f_idx_acc,
                        "material": 0,
                    },
                    {
                        "attributes": {
                            "POSITION": b_pos_acc,
                            "NORMAL": b_nrm_acc,
                            "TEXCOORD_0": b_uv_acc,
                            "JOINTS_0": b_jnt_acc,
                            "WEIGHTS_0": b_wgt_acc,
                        },
                        "indices": b_idx_acc,
                        "material": 1,
                    },
                ],
            }
        ],
        "buffers": [{"byteLength": len(bin_blob)}],
        "bufferViews": buffer_views,
        "accessors": accessors,
    }

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    json_pad = (4 - (len(json_bytes) % 4)) % 4
    json_bytes += b" " * json_pad

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_blob)
    header = struct.pack("<4sII", b"glTF", 2, total_len)
    json_chunk = struct.pack("<II", len(json_bytes), 0x4E4F534A) + json_bytes
    bin_chunk = struct.pack("<II", len(bin_blob), 0x004E4942) + bin_blob

    with open(out_path, "wb") as f:
        f.write(header)
        f.write(json_chunk)
        f.write(bin_chunk)


def main():
    os.makedirs(OUT_HERO_DIR, exist_ok=True)
    for out_name, char_id, rig_type in HERO_EXPORTS:
        cfg = CHAR_MAP[char_id]
        f_path = os.path.join(ART_DIR, cfg["front"])
        b_path = os.path.join(ART_DIR, cfg["back"])
        f_im, f_mask, f_aspect, _, _ = crop_and_normalize(f_path, flip_x=False, tex_size=640)
        b_im, _, _, _, _ = crop_and_normalize(b_path, flip_x=True, tex_size=640)

        mesh_data = build_sculpted_mesh(f_mask, f_im, b_im, f_aspect, cfg["max_depth"], grid_n=76)
        textures = {
            "f_base": pil_to_jpeg_bytes(f_im, quality=85),
            "b_base": pil_to_jpeg_bytes(b_im, quality=84),
            "f_nrm": pil_to_jpeg_bytes(generate_normal_map(f_im, size=448, strength=2.7), quality=82),
            "b_nrm": pil_to_jpeg_bytes(generate_normal_map(b_im, size=448, strength=2.5), quality=80),
            "f_mr": pil_to_jpeg_bytes(generate_metallic_roughness_map(f_im, cfg["roughness"], cfg["metalness"], size=320), quality=78),
            "b_mr": pil_to_jpeg_bytes(generate_metallic_roughness_map(b_im, cfg["roughness"], cfg["metalness"], size=320), quality=78),
            "f_emi": pil_to_jpeg_bytes(generate_emissive_map(f_im, cfg["emissive_mode"], size=320), quality=80),
            "b_emi": pil_to_jpeg_bytes(generate_emissive_map(b_im, cfg["emissive_mode"], size=320), quality=80),
        }

        out_path = os.path.join(OUT_HERO_DIR, f"{out_name}.glb")
        export_rigged_animated_glb(out_path, textures, mesh_data, cfg["normal_scale"], rig_type)
        size_kb = os.path.getsize(out_path) / 1024.0
        print(f"Built RIGGED+ANIMATED {out_name}.glb ({size_kb:.1f} KB) | clips: Idle, Basic_Attack, Skill_01, Ultimate")


if __name__ == "__main__":
    main()
