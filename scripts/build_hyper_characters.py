#!/usr/bin/env python3
"""
Builds watertight, volumetric 3D glTF 2.0 (.glb) character models from matched
hyper-realistic front & back studio renders (768x768 embedded JPEG textures,
smooth Euclidean-distance quarter-circle 3D inflation, zero white halo via
edge color bleeding, outward smooth vertex normals, feet resting at y = 0).
"""

import io
import json
import math
import os
import struct
from collections import deque

import numpy as np
from PIL import Image
from scipy import ndimage

ART_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/ac4a91de-6e38-45ee-b22f-05502387a40c"
OUT_DIR = "/home/antigravity/el-arbolito-de-mkt/public/characters"

CHARACTERS = [
    {
        "id": "elf_noel",
        "front": "hyper_elf_noel_1797552016834.jpg",
        "back": "hyper_elf_noel_back_1797552119793.jpg",
        "max_depth": 0.19,
        "roughness": 0.78,
        "metalness": 0.04,
    },
    {
        "id": "elf_nieve",
        "front": "hyper_elf_nieve_1797552020653.jpg",
        "back": "hyper_elf_nieve_back_1797552122081.jpg",
        "max_depth": 0.19,
        "roughness": 0.78,
        "metalness": 0.04,
    },
    {
        "id": "elf_beto",
        "front": "hyper_elf_beto_1797552019417.jpg",
        "back": "hyper_elf_beto_back_1797552122849.jpg",
        "max_depth": 0.19,
        "roughness": 0.78,
        "metalness": 0.04,
    },
    {
        "id": "elf_krampus",
        "front": "hyper_elf_krampus_1797552150864.jpg",
        "back": "hyper_elf_krampus_back_1797552193592.jpg",
        "max_depth": 0.19,
        "roughness": 0.72,
        "metalness": 0.08,
    },
    {
        "id": "cyborg_elf",
        "front": "hyper_cyborg_elf_1797552041972.jpg",
        "back": "hyper_cyborg_elf_back_1797552123091.jpg",
        "max_depth": 0.15,
        "roughness": 0.36,
        "metalness": 0.42,
    },
    {
        "id": "battle_fairy",
        "front": "hyper_battle_fairy_1797552045412.jpg",
        "back": "hyper_battle_fairy_back_1797552149083.jpg",
        "max_depth": 0.145,
        "roughness": 0.48,
        "metalness": 0.22,
    },
    {
        "id": "zombie_reindeer",
        "front": "hyper_zombie_reindeer_1797552041610.jpg",
        "back": "hyper_zombie_reindeer_back_1797552160527.jpg",
        "max_depth": 0.19,
        "roughness": 0.80,
        "metalness": 0.03,
    },
]


def extract_foreground_mask(rgb: np.ndarray) -> np.ndarray:
    """Flood-fill near-white studio background from borders so white beards/fur stay intact."""
    h, w, _ = rgb.shape
    r = rgb[:, :, 0].astype(np.int16)
    g = rgb[:, :, 1].astype(np.int16)
    b = rgb[:, :, 2].astype(np.int16)
    maxc = np.maximum(np.maximum(r, g), b)
    minc = np.minimum(np.minimum(r, g), b)
    sat = maxc - minc
    lum = (r + g + b) // 3

    # Background candidate: bright neutral white/off-white connected to image border
    bg_cand = (lum >= 232) & (sat <= 22)

    # Seed flood-fill from all border pixels
    seed = np.zeros((h, w), dtype=bool)
    seed[0, :] = bg_cand[0, :]
    seed[-1, :] = bg_cand[-1, :]
    seed[:, 0] = bg_cand[:, 0]
    seed[:, -1] = bg_cand[:, -1]

    bg = ndimage.binary_propagation(seed, mask=bg_cand)
    # Slightly expand bg by 1px into bright anti-aliased halo pixels
    halo_cand = (lum >= 216) & (sat <= 28)
    bg = ndimage.binary_dilation(bg, iterations=2) & (bg | halo_cand)
    fg = ~bg
    # Keep largest connected component(s) that are meaningful (handles floating crown on Battle Fairy!)
    labeled, ncomp = ndimage.label(fg)
    if ncomp > 1:
        sizes = ndimage.sum(fg, labeled, range(1, ncomp + 1))
        max_sz = float(np.max(sizes))
        keep = np.zeros_like(fg)
        for idx, sz in enumerate(sizes, start=1):
            if sz >= max(120, max_sz * 0.008):
                keep |= labeled == idx
        fg = keep
    return fg


def bleed_colors(rgb: np.ndarray, mask: np.ndarray, iterations: int = 18) -> np.ndarray:
    """Extend interior foreground colors outward into background so UV sampling never hits white."""
    # Erode mask slightly first so boundary white-blended pixels get replaced by crisp inner colors
    eroded = ndimage.binary_erosion(mask, iterations=2)
    if not np.any(eroded):
        eroded = mask
    _, nearest_idx = ndimage.distance_transform_edt(~eroded, return_indices=True)
    bled = rgb[nearest_idx[0], nearest_idx[1]]
    return bled


def crop_and_normalize(img_path: str, flip_x: bool = False, tex_size: int = 768):
    im = Image.open(img_path).convert("RGB")
    if flip_x:
        im = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    rgb = np.array(im)
    fg = extract_foreground_mask(rgb)

    ys, xs = np.where(fg)
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1

    # Add small 2% padding around tight crop
    bh = y1 - y0
    bw = x1 - x0
    pad_y = max(4, int(bh * 0.02))
    pad_x = max(4, int(bw * 0.02))
    y0 = max(0, y0 - pad_y)
    y1 = min(rgb.shape[0], y1 + pad_y)
    x0 = max(0, x0 - pad_x)
    x1 = min(rgb.shape[1], x1 + pad_x)

    crop_rgb = rgb[y0:y1, x0:x1]
    crop_fg = fg[y0:y1, x0:x1]
    aspect = crop_rgb.shape[1] / float(crop_rgb.shape[0])

    # Color-bleed foreground pixels out into background BEFORE resizing so bilinear resize has ZERO white fringe!
    bled = bleed_colors(crop_rgb, crop_fg)
    tex_img = Image.fromarray(bled).resize((tex_size, tex_size), Image.Resampling.LANCZOS)
    mask_img = Image.fromarray((crop_fg.astype(np.uint8) * 255)).resize((tex_size, tex_size), Image.Resampling.BILINEAR)
    norm_mask = np.array(mask_img) > 127
    return tex_img, norm_mask, aspect


def build_volumetric_mesh(mask_full: np.ndarray, aspect: float, max_depth: float, grid_n: int = 104):
    """
    Constructs a smooth, watertight double-sided volumetric 3D figurine mesh from
    a normalized silhouette mask.
    - Front shell: +z(u,v) with outward smooth normals
    - Back shell:  -z(u,v) with outward smooth normals (reversed winding)
    - Boundary vertices sit at z = 0 with radial edge normals so front & back join seamlessly!
    """
    # Downsample mask cleanly onto (grid_n + 1) x (grid_n + 1) vertex lattice
    m_im = Image.fromarray((mask_full.astype(np.uint8) * 255)).resize(
        (grid_n + 1, grid_n + 1), Image.Resampling.BILINEAR
    )
    m = np.array(m_im) > 110
    # Smooth tiny 1-cell notches
    m = ndimage.binary_closing(m, iterations=1)
    m = ndimage.binary_opening(m, iterations=1)

    # Euclidean distance transform inside silhouette
    edt = ndimage.distance_transform_edt(m)
    max_edt = float(edt.max()) if edt.max() > 0 else 1.0

    # Quarter-circle dome inflation: meets silhouette border at smooth rounded tangent!
    r_ref = max(4.5, max_edt * 0.72)
    rn = np.clip(edt / r_ref, 0.0, 1.0)
    dome = np.sqrt(np.clip(2.0 * rn - rn * rn, 0.0, 1.0))
    # Blend slightly with global distance so core torso/head are slightly fuller than outer limbs
    dome = dome * (0.72 + 0.28 * np.sqrt(np.clip(edt / max_edt, 0.0, 1.0)))
    dome = ndimage.gaussian_filter(dome, sigma=1.15)
    dome[~m] = 0.0

    # Ensure strictly zero thickness on silhouette perimeter vertices so front & back weld cleanly
    interior = ndimage.binary_erosion(m, iterations=1)
    perimeter = m & (~interior)
    z_grid = dome * max_depth
    z_grid[perimeter] = 0.0

    # Determine which grid quads belong to the figurine (at least 3 of 4 corners inside mask)
    quads = []
    used = np.zeros((grid_n + 1, grid_n + 1), dtype=bool)
    for r in range(grid_n):
        for c in range(grid_n):
            c00 = m[r, c]
            c10 = m[r, c + 1]
            c01 = m[r + 1, c]
            c11 = m[r + 1, c + 1]
            cnt = int(c00) + int(c10) + int(c01) + int(c11)
            if cnt == 4:
                quads.append((r, c, 0))  # full quad
                used[r, c] = used[r, c + 1] = used[r + 1, c] = used[r + 1, c + 1] = True
            elif cnt == 3:
                # Single clean triangle on diagonal silhouette boundary!
                if not c00:
                    quads.append((r, c, 1))
                    used[r, c + 1] = used[r + 1, c] = used[r + 1, c + 1] = True
                elif not c10:
                    quads.append((r, c, 2))
                    used[r, c] = used[r + 1, c] = used[r + 1, c + 1] = True
                elif not c01:
                    quads.append((r, c, 3))
                    used[r, c] = used[r, c + 1] = used[r + 1, c + 1] = True
                else:
                    quads.append((r, c, 4))
                    used[r, c] = used[r, c + 1] = used[r + 1, c] = True

    # Build vertex tables for front and back shells
    vid_map = np.full((grid_n + 1, grid_n + 1), -1, dtype=np.int32)
    coords = []
    uvs = []
    idx_counter = 0

    # Compute bottom-most used row so feet touch y = 0.0 exactly
    used_rows = np.where(used)[0]
    bottom_row = int(used_rows.max())
    top_row = int(used_rows.min())
    row_span = max(1, bottom_row - top_row)

    for r in range(grid_n + 1):
        for c in range(grid_n + 1):
            if not used[r, c]:
                continue
            vid_map[r, c] = idx_counter
            idx_counter += 1
            u = c / float(grid_n)
            v = r / float(grid_n)
            x = (u - 0.5) * aspect
            y = (bottom_row - r) / float(row_span)  # 0.0 at bottom of boots, 1.0 at top of hat!
            z = float(z_grid[r, c])
            coords.append((x, y, z))
            uvs.append((u, v))

    front_tris = []
    back_tris = []
    for r, c, mode in quads:
        a = int(vid_map[r, c])
        b = int(vid_map[r, c + 1])
        d = int(vid_map[r + 1, c])
        e = int(vid_map[r + 1, c + 1])
        if mode == 0:
            # Two CCW front triangles (y goes up as r decreases: a=top-left, b=top-right, d=bot-left, e=bot-right)
            front_tris.append((a, d, b))
            front_tris.append((b, d, e))
            back_tris.append((a, b, d))
            back_tris.append((b, e, d))
        elif mode == 1:
            front_tris.append((b, d, e))
            back_tris.append((b, e, d))
        elif mode == 2:
            front_tris.append((a, d, e))
            back_tris.append((a, e, d))
        elif mode == 3:
            front_tris.append((a, e, b))
            back_tris.append((a, b, e))
        elif mode == 4:
            front_tris.append((a, d, b))
            back_tris.append((a, b, d))

    front_pos = np.array(coords, dtype=np.float32)
    back_pos = front_pos.copy()
    back_pos[:, 2] = -back_pos[:, 2]

    front_uv = np.array(uvs, dtype=np.float32)
    back_uv = front_uv.copy()
    # Both front & flipped-back images share the exact same normalized (u, v) space!

    def compute_vertex_normals(pos, tris):
        nrm = np.zeros_like(pos, dtype=np.float64)
        t = np.array(tris, dtype=np.int32)
        v0 = pos[t[:, 0]]
        v1 = pos[t[:, 1]]
        v2 = pos[t[:, 2]]
        fn = np.cross(v1 - v0, v2 - v0)
        np.add.at(nrm, t[:, 0], fn)
        np.add.at(nrm, t[:, 1], fn)
        np.add.at(nrm, t[:, 2], fn)
        lens = np.linalg.norm(nrm, axis=1, keepdims=True)
        lens = np.where(lens < 1e-8, 1.0, lens)
        return (nrm / lens).astype(np.float32)

    front_nrm = compute_vertex_normals(front_pos, front_tris)
    back_nrm = compute_vertex_normals(back_pos, back_tris)

    # Blend edge normals smoothly onto z=0 perimeter so front & back light seamlessly with zero seam!
    edge_mask = np.abs(front_pos[:, 2]) < 1e-5
    if np.any(edge_mask):
        avg_edge = front_nrm[edge_mask] + back_nrm[edge_mask]
        avg_edge[:, 2] = 0.0
        el = np.linalg.norm(avg_edge, axis=1, keepdims=True)
        avg_edge = np.where(el > 1e-6, avg_edge / np.where(el > 1e-6, el, 1.0), np.array([0.0, 1.0, 0.0]))
        front_nrm[edge_mask] = avg_edge.astype(np.float32)
        back_nrm[edge_mask] = avg_edge.astype(np.float32)

    return (
        front_pos,
        front_nrm,
        front_uv,
        np.array(front_tris, dtype=np.uint16).ravel(),
        back_pos,
        back_nrm,
        back_uv,
        np.array(back_tris, dtype=np.uint16).ravel(),
    )


def pil_to_jpeg_bytes(im: Image.Image, quality: int = 88) -> bytes:
    buf = io.BytesIO()
    im.save(buf, format="JPEG", quality=quality, optimize=True)
    return buf.getvalue()


def export_glb(out_path: str, front_jpg: bytes, back_jpg: bytes, mesh_data, roughness: float, metalness: float):
    f_pos, f_nrm, f_uv, f_idx, b_pos, b_nrm, b_uv, b_idx = mesh_data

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
        bv_idx = len(buffer_views)
        buffer_views.append(bv)
        return bv_idx

    def add_accessor(arr: np.ndarray, comp_type: int, acc_type: str, target: int, with_minmax=False):
        bv_idx = add_chunk(arr.tobytes(), target=target)
        acc = {
            "bufferView": bv_idx,
            "componentType": comp_type,
            "count": int(arr.shape[0]),
            "type": acc_type,
        }
        if with_minmax:
            acc["min"] = [float(x) for x in arr.min(axis=0)]
            acc["max"] = [float(x) for x in arr.max(axis=0)]
        idx = len(accessors)
        accessors.append(acc)
        return idx

    # Front geometry accessors
    f_pos_acc = add_accessor(f_pos, 5126, "VEC3", 34962, with_minmax=True)
    f_nrm_acc = add_accessor(f_nrm, 5126, "VEC3", 34962)
    f_uv_acc = add_accessor(f_uv, 5126, "VEC2", 34962)
    f_idx_acc = add_accessor(f_idx, 5123, "SCALAR", 34963)

    # Back geometry accessors
    b_pos_acc = add_accessor(b_pos, 5126, "VEC3", 34962, with_minmax=True)
    b_nrm_acc = add_accessor(b_nrm, 5126, "VEC3", 34962)
    b_uv_acc = add_accessor(b_uv, 5126, "VEC2", 34962)
    b_idx_acc = add_accessor(b_idx, 5123, "SCALAR", 34963)

    # Embedded JPEG textures
    f_img_bv = add_chunk(front_jpg)
    b_img_bv = add_chunk(back_jpg)

    bin_blob = b"".join(bin_chunks)

    gltf = {
        "asset": {"version": "2.0", "generator": "MiArbol3D-HyperSculptor"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "name": "HyperCharacter"}],
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
        "images": [
            {"bufferView": f_img_bv, "mimeType": "image/jpeg"},
            {"bufferView": b_img_bv, "mimeType": "image/jpeg"},
        ],
        "textures": [
            {"sampler": 0, "source": 0},
            {"sampler": 0, "source": 1},
        ],
        "materials": [
            {
                "name": "FrontMat",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": 0},
                    "roughnessFactor": roughness,
                    "metallicFactor": metalness,
                },
            },
            {
                "name": "BackMat",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": 1},
                    "roughnessFactor": roughness,
                    "metallicFactor": metalness,
                },
            },
        ],
        "meshes": [
            {
                "name": "HyperCharacterMesh",
                "primitives": [
                    {
                        "attributes": {"POSITION": f_pos_acc, "NORMAL": f_nrm_acc, "TEXCOORD_0": f_uv_acc},
                        "indices": f_idx_acc,
                        "material": 0,
                    },
                    {
                        "attributes": {"POSITION": b_pos_acc, "NORMAL": b_nrm_acc, "TEXCOORD_0": b_uv_acc},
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
    os.makedirs(OUT_DIR, exist_ok=True)
    for cfg in CHARACTERS:
        f_path = os.path.join(ART_DIR, cfg["front"])
        b_path = os.path.join(ART_DIR, cfg["back"])
        f_im, f_mask, f_aspect = crop_and_normalize(f_path, flip_x=False, tex_size=640)
        b_im, b_mask, b_aspect = crop_and_normalize(b_path, flip_x=True, tex_size=640)

        # Use clean front silhouette for watertight 3D sculpting; back texture is already edge-bled!
        mesh_data = build_volumetric_mesh(f_mask, f_aspect, cfg["max_depth"], grid_n=80)
        f_jpg = pil_to_jpeg_bytes(f_im, quality=88)
        b_jpg = pil_to_jpeg_bytes(b_im, quality=88)

        out_path = os.path.join(OUT_DIR, f"{cfg['id']}.glb")
        export_glb(out_path, f_jpg, b_jpg, mesh_data, cfg["roughness"], cfg["metalness"])
        size_kb = os.path.getsize(out_path) / 1024.0
        n_tris = (len(mesh_data[3]) + len(mesh_data[7])) // 3
        print(f"Built {cfg['id']}.glb: {size_kb:.1f} KB | {n_tris} tris | aspect={f_aspect:.2f}")


if __name__ == "__main__":
    main()
