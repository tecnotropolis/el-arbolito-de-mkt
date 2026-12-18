#!/usr/bin/env python3
"""
Builds AAA Unreal Engine 5 battle assets for Christmas Battle 3D:
  - public/battle/citadel_enemy.glb & public/battle/citadel_enemy.png
  - public/battle/citadel_ally.glb  & public/battle/citadel_ally.png
  - public/battle/kingdom_terrain_ue5.jpg + kingdom_terrain_bump.jpg
  - public/battle/battle_sky_dome.jpg
"""
import glob
import io
import json
import os
import struct
import sys
import numpy as np
from PIL import Image, ImageFilter, ImageEnhance
from scipy.ndimage import distance_transform_edt, gaussian_filter

ART_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/ac4a91de-6e38-45ee-b22f-05502387a40c"
OUT_DIR = "/home/antigravity/el-arbolito-de-mkt/public/battle"
os.makedirs(OUT_DIR, exist_ok=True)


def find_latest(prefix):
    files = sorted(glob.glob(os.path.join(ART_DIR, f"{prefix}_*.jpg")))
    if not files:
        raise FileNotFoundError(f"No artifact matching {prefix}_*.jpg")
    return files[-1]


def extract_chroma_rgba(img_path, out_size=640):
    img = Image.open(img_path).convert("RGB")
    arr = np.asarray(img, dtype=np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    # Magenta chroma score: high R & B, very low G
    magenta_score = np.minimum(r, b) - g
    bg_mask = (magenta_score > 58) & (r > 135) & (b > 135) & (g < 130)

    # Flood-fill from borders so interior purples/reds are preserved
    h, w = bg_mask.shape
    visited = np.zeros((h, w), dtype=bool)
    stack = []
    for x in range(w):
        if bg_mask[0, x]:
            stack.append((0, x))
            visited[0, x] = True
        if bg_mask[h - 1, x]:
            stack.append((h - 1, x))
            visited[h - 1, x] = True
    for y in range(h):
        if bg_mask[y, 0]:
            stack.append((y, 0))
            visited[y, 0] = True
        if bg_mask[y, w - 1]:
            stack.append((y, w - 1))
            visited[y, w - 1] = True

    while stack:
        cy, cx = stack.pop()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and bg_mask[ny, nx]:
                visited[ny, nx] = True
                stack.append((ny, nx))

    fg = ~visited
    # Trim 1px magenta halo & despill edge pixels
    dist = distance_transform_edt(fg)
    alpha = np.clip((dist - 1.1) / 1.5, 0.0, 1.0)

    # Despill magenta fringes near silhouette
    fringe = (dist > 0) & (dist < 4.5) & (magenta_score > 20)
    rgb = arr.copy()
    if np.any(fringe):
        avg_rb = np.minimum(rgb[fringe, 0], rgb[fringe, 2])
        despill = np.clip((avg_rb - rgb[fringe, 1]) * 0.72, 0, 255)
        rgb[fringe, 0] = np.clip(rgb[fringe, 0] - despill, 0, 255)
        rgb[fringe, 2] = np.clip(rgb[fringe, 2] - despill, 0, 255)

    # Crop tight around non-transparent pixels
    ys, xs = np.where(alpha > 0.08)
    y0, y1 = max(0, ys.min() - 4), min(h, ys.max() + 5)
    x0, x1 = max(0, xs.min() - 4), min(w, xs.max() + 5)

    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[:, :, :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    rgba[:, :, 3] = np.clip(alpha * 255, 0, 255).astype(np.uint8)

    cropped = Image.fromarray(rgba[y0:y1, x0:x1], mode="RGBA")
    cw, ch = cropped.size
    side = max(cw, ch)
    square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    square.paste(cropped, ((side - cw) // 2, side - ch))
    return square.resize((out_size, out_size), Image.LANCZOS)


def build_relief_glb(front_rgba, back_rgba, out_glb, grid_res=34, depth_scale=0.38):
    """Builds a solid, closed, front+back volumetric 3D citadel GLB with embedded JPEG texture."""
    # Combine front (left half) and back (right half) into one crisp atlas
    tex_w, tex_h = 1024, 512
    atlas = Image.new("RGB", (tex_w, tex_h), (26, 28, 36))
    f_rgb = Image.new("RGB", (512, 512), (26, 28, 36))
    f_res = front_rgba.resize((512, 512), Image.LANCZOS)
    f_rgb.paste(f_res, (0, 0), f_res)
    b_rgb = Image.new("RGB", (512, 512), (26, 28, 36))
    b_res = back_rgba.resize((512, 512), Image.LANCZOS)
    b_rgb.paste(b_res, (0, 0), b_res)
    atlas.paste(f_rgb, (0, 0))
    atlas.paste(b_rgb, (512, 0))

    tex_buf = io.BytesIO()
    atlas.save(tex_buf, format="JPEG", quality=88, optimize=True)
    tex_bytes = tex_buf.getvalue()

    # Silhouette & volumetric depth map from front alpha
    alpha_img = front_rgba.split()[3].resize((grid_res, grid_res), Image.LANCZOS)
    alpha_arr = np.asarray(alpha_img, dtype=np.float32) / 255.0
    mask = alpha_arr > 0.35

    dist = distance_transform_edt(mask)
    max_d = max(1.0, float(dist.max()))
    norm_d = np.clip(dist / max_d, 0.0, 1.0)
    # Sculpted fortress thickness: thicker base & central keep, crisp silhouette walls
    z_profile = np.power(norm_d, 0.45) * depth_scale
    z_profile = gaussian_filter(z_profile, sigma=0.8) * mask

    positions = []
    uvs = []
    indices = []

    front_idx = np.full((grid_res, grid_res), -1, dtype=np.int32)
    back_idx = np.full((grid_res, grid_res), -1, dtype=np.int32)

    for iy in range(grid_res):
        v_norm = iy / (grid_res - 1)
        y_world = 1.0 - v_norm  # bottom=0, top=1
        for ix in range(grid_res):
            if not mask[iy, ix]:
                continue
            u_norm = ix / (grid_res - 1)
            x_world = u_norm - 0.5
            z = float(z_profile[iy, ix]) + 0.025

            # Front vertex
            front_idx[iy, ix] = len(positions)
            positions.append([x_world, y_world, z])
            uvs.append([u_norm * 0.498 + 0.001, v_norm * 0.996 + 0.002])

            # Back vertex (mirrored U into right atlas half)
            back_idx[iy, ix] = len(positions)
            positions.append([x_world, y_world, -z])
            uvs.append([0.501 + (1.0 - u_norm) * 0.498, v_norm * 0.996 + 0.002])

    # Front & Back faces
    for iy in range(grid_res - 1):
        for ix in range(grid_res - 1):
            a, b = front_idx[iy, ix], front_idx[iy, ix + 1]
            c, d = front_idx[iy + 1, ix], front_idx[iy + 1, ix + 1]
            if a >= 0 and b >= 0 and c >= 0 and d >= 0:
                indices.extend([a, c, b, b, c, d])
                ba, bb = back_idx[iy, ix], back_idx[iy, ix + 1]
                bc, bd = back_idx[iy + 1, ix], back_idx[iy + 1, ix + 1]
                indices.extend([ba, bb, bc, bb, bd, bc])

    # Stitch outer rim wall so side views are 100% solid stone!
    for iy in range(grid_res - 1):
        for ix in range(grid_res - 1):
            # Horizontal boundary edges
            for (y0, x0, y1, x1) in ((iy, ix, iy, ix + 1), (iy, ix, iy + 1, ix)):
                f0, f1 = front_idx[y0, x0], front_idx[y1, x1]
                b0, b1 = back_idx[y0, x0], back_idx[y1, x1]
                if f0 >= 0 and f1 >= 0:
                    # Check if boundary (at least one neighbor outside)
                    is_edge = False
                    if y0 == y1:
                        if y0 == 0 or y0 == grid_res - 1 or (not mask[y0 - 1, x0]) or (not mask[y0 + 1, x0]):
                            is_edge = True
                    else:
                        if x0 == 0 or x0 == grid_res - 1 or (not mask[y0, x0 - 1]) or (not mask[y0, x0 + 1]):
                            is_edge = True
                    if is_edge:
                        indices.extend([f0, f1, b0, b0, f1, b1])
                        indices.extend([f0, b0, f1, b0, b1, f1])

    pos_arr = np.asarray(positions, dtype=np.float32)
    uv_arr = np.asarray(uvs, dtype=np.float32)
    idx_arr = np.asarray(indices, dtype=np.uint32)

    # Smooth vertex normals
    normals = np.zeros_like(pos_arr)
    tris = idx_arr.reshape(-1, 3)
    v0 = pos_arr[tris[:, 0]]
    v1 = pos_arr[tris[:, 1]]
    v2 = pos_arr[tris[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    np.add.at(normals, tris[:, 0], fn)
    np.add.at(normals, tris[:, 1], fn)
    np.add.at(normals, tris[:, 2], fn)
    lens = np.linalg.norm(normals, axis=1, keepdims=True)
    normals = np.divide(normals, np.maximum(lens, 1e-6))

    pos_bytes = pos_arr.tobytes()
    norm_bytes = normals.astype(np.float32).tobytes()
    uv_bytes = uv_arr.tobytes()
    idx_bytes = idx_arr.tobytes()

    def pad4(b):
        rem = len(b) % 4
        return b + b"\x00" * ((4 - rem) % 4)

    chunks = [pad4(pos_bytes), pad4(norm_bytes), pad4(uv_bytes), pad4(idx_bytes), pad4(tex_bytes)]
    offsets = []
    off = 0
    for c in chunks:
        offsets.append(off)
        off += len(c)
    bin_blob = b"".join(chunks)

    gltf = {
        "asset": {"version": "2.0", "generator": "MiArbolBattleBuilder"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "name": "Citadel"}],
        "meshes": [
            {
                "primitives": [
                    {
                        "attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2},
                        "indices": 3,
                        "material": 0,
                    }
                ]
            }
        ],
        "materials": [
            {
                "name": "CitadelPBR",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": 0},
                    "metallicFactor": 0.14,
                    "roughnessFactor": 0.62,
                },
                "doubleSided": True,
            }
        ],
        "textures": [{"sampler": 0, "source": 0}],
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
        "images": [{"bufferView": 4, "mimeType": "image/jpeg"}],
        "buffers": [{"byteLength": len(bin_blob)}],
        "bufferViews": [
            {"buffer": 0, "byteOffset": offsets[0], "byteLength": len(pos_bytes), "target": 34962},
            {"buffer": 0, "byteOffset": offsets[1], "byteLength": len(norm_bytes), "target": 34962},
            {"buffer": 0, "byteOffset": offsets[2], "byteLength": len(uv_bytes), "target": 34962},
            {"buffer": 0, "byteOffset": offsets[3], "byteLength": len(idx_bytes), "target": 34963},
            {"buffer": 0, "byteOffset": offsets[4], "byteLength": len(tex_bytes)},
        ],
        "accessors": [
            {
                "bufferView": 0,
                "componentType": 5126,
                "count": len(pos_arr),
                "type": "VEC3",
                "min": pos_arr.min(axis=0).tolist(),
                "max": pos_arr.max(axis=0).tolist(),
            },
            {"bufferView": 1, "componentType": 5126, "count": len(normals), "type": "VEC3"},
            {"bufferView": 2, "componentType": 5126, "count": len(uv_arr), "type": "VEC2"},
            {"bufferView": 3, "componentType": 5125, "count": len(idx_arr), "type": "SCALAR"},
        ],
    }

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_blob)
    with open(out_glb, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total_len))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(bin_blob), 0x004E4942))
        f.write(bin_blob)
    print(f"Built {out_glb}: {total_len/1024:.1f} KB ({len(pos_arr)} verts)")


def main():
    # 1. Enemy Citadel (Crimson & Gold)
    enemy_f = extract_chroma_rgba(find_latest("battle_citadel_front"), 640)
    enemy_b = extract_chroma_rgba(find_latest("battle_citadel_back"), 640)
    enemy_f.resize((512, 512), Image.LANCZOS).save(os.path.join(OUT_DIR, "citadel_enemy.png"), optimize=True)
    build_relief_glb(enemy_f, enemy_b, os.path.join(OUT_DIR, "citadel_enemy.glb"))

    # 2. Ally Citadel (Royal Emerald & Gold)
    ally_f = extract_chroma_rgba(find_latest("battle_citadel_ally_front"), 640)
    ally_f.resize((512, 512), Image.LANCZOS).save(os.path.join(OUT_DIR, "citadel_ally.png"), optimize=True)
    build_relief_glb(ally_f, ally_f.transpose(Image.FLIP_LEFT_RIGHT), os.path.join(OUT_DIR, "citadel_ally.glb"))

    # 3. Ultra-HD Winter Kingdom Terrain Diffuse + Bump Map
    terr = Image.open(find_latest("battle_terrain_ue5")).convert("RGB").resize((1600, 900), Image.LANCZOS)
    terr = ImageEnhance.Contrast(terr).enhance(1.08)
    terr = ImageEnhance.Color(terr).enhance(1.12)
    terr.save(os.path.join(OUT_DIR, "kingdom_terrain_ue5.jpg"), quality=88, optimize=True)

    # Real micro-relief bump/height map from luminance + edge contrast
    gray = terr.convert("L")
    bump = ImageEnhance.Contrast(gray.filter(ImageFilter.DETAIL)).enhance(1.65)
    bump.resize((1024, 576), Image.LANCZOS).save(os.path.join(OUT_DIR, "kingdom_terrain_bump.jpg"), quality=82, optimize=True)

    # 4. Panoramic Battle Sky Dome
    sky = Image.open(find_latest("battle_sky_dome")).convert("RGB").resize((1600, 900), Image.LANCZOS)
    sky.save(os.path.join(OUT_DIR, "battle_sky_dome.jpg"), quality=86, optimize=True)
    print("All AAA UE5 Battle assets built cleanly!")


if __name__ == "__main__":
    main()
