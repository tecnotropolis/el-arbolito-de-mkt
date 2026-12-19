#!/usr/bin/env python3
"""
Mobile Legends AAA PBR 3D Character Compiler for Mi Árbol de Navidad.
Compiles ALL 11 characters (3 Nordic Elves, Krampus, Cyborg Elf, Battle Fairy,
Zombie Reindeer, Jefe Supremo, Zombie Santa Bazooka, Carnivore Unicorn, Fire Dragon)
into watertight, anatomically sculpted glTF 2.0 (.glb) models with full PBR textures:
  - baseColorTexture (studio contrast-enhanced, zero white halo)
  - normalTexture (synthesized micro-surface tangent-space normal map)
  - metallicRoughnessTexture (per-pixel gold/steel/chrome specular vs matte fabric/fur)
  - emissiveTexture (selective glowing eyes, molten runes, plasma visors, fire cores)
Also generates crisp 256x256 MLBB-style hero portraits in public/characters/portraits/.
"""

import io
import json
import os
import struct

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter
from scipy import ndimage

ART_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/ac4a91de-6e38-45ee-b22f-05502387a40c"
OUT_DIR = "/home/antigravity/el-arbolito-de-mkt/public/characters"
PORTRAIT_DIR = os.path.join(OUT_DIR, "portraits")

CHARACTERS = [
    {
        "id": "elf_noel",
        "front": "hyper_elf_noel_1797552016834.jpg",
        "back": "hyper_elf_noel_back_1797552119793.jpg",
        "max_depth": 0.21,
        "roughness": 0.72,
        "metalness": 0.22,
        "normal_scale": 1.15,
        "emissive_mode": "warm_gold",
        "portrait_crop": (0.14, 0.04, 0.86, 0.66),
        "accent_rgb": (255, 198, 92),
    },
    {
        "id": "elf_nieve",
        "front": "hyper_elf_nieve_1797552020653.jpg",
        "back": "hyper_elf_nieve_back_1797552122081.jpg",
        "max_depth": 0.21,
        "roughness": 0.70,
        "metalness": 0.24,
        "normal_scale": 1.15,
        "emissive_mode": "frost_cyan",
        "portrait_crop": (0.14, 0.04, 0.86, 0.66),
        "accent_rgb": (106, 212, 255),
    },
    {
        "id": "elf_beto",
        "front": "hyper_elf_beto_1797552019417.jpg",
        "back": "hyper_elf_beto_back_1797552122849.jpg",
        "max_depth": 0.21,
        "roughness": 0.72,
        "metalness": 0.22,
        "normal_scale": 1.15,
        "emissive_mode": "warm_gold",
        "portrait_crop": (0.14, 0.04, 0.86, 0.66),
        "accent_rgb": (94, 234, 152),
    },
    {
        "id": "elf_krampus",
        "front": "hyper_elf_krampus_1797552150864.jpg",
        "back": "hyper_elf_krampus_back_1797552193592.jpg",
        "max_depth": 0.22,
        "roughness": 0.62,
        "metalness": 0.38,
        "normal_scale": 1.35,
        "emissive_mode": "fiery_red",
        "portrait_crop": (0.12, 0.03, 0.88, 0.65),
        "accent_rgb": (255, 72, 62),
    },
    {
        "id": "cyborg_elf",
        "front": "hyper_cyborg_elf_1797552041972.jpg",
        "back": "hyper_cyborg_elf_back_1797552123091.jpg",
        "max_depth": 0.18,
        "roughness": 0.34,
        "metalness": 0.78,
        "normal_scale": 1.45,
        "emissive_mode": "neon_cyan",
        "portrait_crop": (0.14, 0.03, 0.86, 0.64),
        "accent_rgb": (56, 244, 255),
    },
    {
        "id": "battle_fairy",
        "front": "hyper_battle_fairy_1797552045412.jpg",
        "back": "hyper_battle_fairy_back_1797552149083.jpg",
        "max_depth": 0.17,
        "roughness": 0.42,
        "metalness": 0.52,
        "normal_scale": 1.25,
        "emissive_mode": "magic_pink",
        "portrait_crop": (0.14, 0.02, 0.86, 0.62),
        "accent_rgb": (255, 138, 240),
    },
    {
        "id": "zombie_reindeer",
        "front": "hyper_zombie_reindeer_1797552041610.jpg",
        "back": "hyper_zombie_reindeer_back_1797552160527.jpg",
        "max_depth": 0.22,
        "roughness": 0.68,
        "metalness": 0.26,
        "normal_scale": 1.35,
        "emissive_mode": "toxic_green",
        "portrait_crop": (0.10, 0.03, 0.90, 0.66),
        "accent_rgb": (126, 255, 90),
    },
    {
        "id": "jefe_supremo",
        "front": "mlbb_jefe_supremo_front_1797693441175.jpg",
        "back": "mlbb_jefe_supremo_back_v2_1797693466193.jpg",
        "max_depth": 0.23,
        "roughness": 0.36,
        "metalness": 0.82,
        "normal_scale": 1.55,
        "emissive_mode": "molten_fire",
        "portrait_crop": (0.20, 0.02, 0.80, 0.56),
        "accent_rgb": (255, 118, 38),
    },
    {
        "id": "zombie_santa",
        "front": "mlbb_zombie_santa_front_1797693441408.jpg",
        "back": "mlbb_zombie_santa_back_1797693443734.jpg",
        "max_depth": 0.22,
        "roughness": 0.56,
        "metalness": 0.55,
        "normal_scale": 1.4,
        "emissive_mode": "toxic_red",
        "portrait_crop": (0.20, 0.04, 0.82, 0.58),
        "accent_rgb": (110, 255, 118),
    },
    {
        "id": "carnivore_unicorn",
        "front": "mlbb_carnivore_unicorn_front_1797693473242.jpg",
        "back": "mlbb_carnivore_unicorn_back_1797693502960.jpg",
        "max_depth": 0.23,
        "roughness": 0.44,
        "metalness": 0.68,
        "normal_scale": 1.45,
        "emissive_mode": "fiery_red",
        "portrait_crop": (0.14, 0.02, 0.78, 0.58),
        "accent_rgb": (255, 58, 92),
    },
    {
        "id": "fire_dragon",
        "front": "mlbb_fire_dragon_front_1797693472436.jpg",
        "back": "mlbb_fire_dragon_back_1797693495725.jpg",
        "max_depth": 0.21,
        "roughness": 0.38,
        "metalness": 0.72,
        "normal_scale": 1.5,
        "emissive_mode": "molten_fire",
        "portrait_crop": (0.24, 0.04, 0.76, 0.58),
        "accent_rgb": (255, 152, 42),
    },
]


def extract_foreground_mask(rgb: np.ndarray) -> np.ndarray:
    """Flood-fill near-white studio background from borders so white fur/beards stay intact."""
    h, w, _ = rgb.shape
    r = rgb[:, :, 0].astype(np.int16)
    g = rgb[:, :, 1].astype(np.int16)
    b = rgb[:, :, 2].astype(np.int16)
    maxc = np.maximum(np.maximum(r, g), b)
    minc = np.minimum(np.minimum(r, g), b)
    sat = maxc - minc
    lum = (r + g + b) // 3

    bg_cand = (lum >= 232) & (sat <= 24)
    seed = np.zeros((h, w), dtype=bool)
    seed[0, :] = bg_cand[0, :]
    seed[-1, :] = bg_cand[-1, :]
    seed[:, 0] = bg_cand[:, 0]
    seed[:, -1] = bg_cand[:, -1]

    bg = ndimage.binary_propagation(seed, mask=bg_cand)
    halo_cand = (lum >= 216) & (sat <= 30)
    bg = ndimage.binary_dilation(bg, iterations=2) & (bg | halo_cand)
    fg = ~bg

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


def bleed_colors(rgb: np.ndarray, mask: np.ndarray) -> np.ndarray:
    eroded = ndimage.binary_erosion(mask, iterations=2)
    if not np.any(eroded):
        eroded = mask
    _, nearest_idx = ndimage.distance_transform_edt(~eroded, return_indices=True)
    return rgb[nearest_idx[0], nearest_idx[1]]


def enhance_albedo(im: Image.Image) -> Image.Image:
    im = ImageEnhance.Contrast(im).enhance(1.07)
    im = ImageEnhance.Color(im).enhance(1.08)
    im = im.filter(ImageFilter.UnsharpMask(radius=1.4, percent=125, threshold=3))
    return im


def crop_and_normalize(img_path: str, flip_x: bool = False, tex_size: int = 640):
    im = Image.open(img_path).convert("RGB")
    if flip_x:
        im = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    rgb = np.array(im)
    fg = extract_foreground_mask(rgb)

    ys, xs = np.where(fg)
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1

    bh = y1 - y0
    bw = x1 - x0
    pad_y = max(4, int(bh * 0.018))
    pad_x = max(4, int(bw * 0.018))
    y0 = max(0, y0 - pad_y)
    y1 = min(rgb.shape[0], y1 + pad_y)
    x0 = max(0, x0 - pad_x)
    x1 = min(rgb.shape[1], x1 + pad_x)

    crop_rgb = rgb[y0:y1, x0:x1]
    crop_fg = fg[y0:y1, x0:x1]
    aspect = crop_rgb.shape[1] / float(crop_rgb.shape[0])

    bled = bleed_colors(crop_rgb, crop_fg)
    tex_img = Image.fromarray(bled).resize((tex_size, tex_size), Image.Resampling.LANCZOS)
    tex_img = enhance_albedo(tex_img)
    mask_img = Image.fromarray((crop_fg.astype(np.uint8) * 255)).resize(
        (tex_size, tex_size), Image.Resampling.BILINEAR
    )
    norm_mask = np.array(mask_img) > 127
    return tex_img, norm_mask, aspect, crop_rgb, crop_fg


def generate_normal_map(albedo_img: Image.Image, size: int = 512, strength: float = 2.6) -> Image.Image:
    """Synthesizes a crisp tangent-space normal map from micro-luminance gradients."""
    arr = np.asarray(albedo_img.resize((size, size), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0
    lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    # Multi-scale detail height: fine armor bevels + medium fold relief
    h_fine = ndimage.gaussian_filter(lum, sigma=0.7)
    h_med = ndimage.gaussian_filter(lum, sigma=2.2)
    h_map = 0.65 * h_fine + 0.35 * h_med

    gx = ndimage.sobel(h_map, axis=1) * strength
    gy = ndimage.sobel(h_map, axis=0) * strength

    nx = -gx
    ny = gy  # glTF tangent-space Y+ up
    nz = np.ones_like(nx)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    nx *= inv_len
    ny *= inv_len
    nz *= inv_len

    out = np.stack([(nx * 0.5 + 0.5), (ny * 0.5 + 0.5), (nz * 0.5 + 0.5)], axis=-1)
    return Image.fromarray(np.clip(out * 255.0, 0, 255).astype(np.uint8))


def generate_metallic_roughness_map(
    albedo_img: Image.Image, base_roughness: float, base_metalness: float, size: int = 384
) -> Image.Image:
    """
    glTF 2.0 MetallicRoughness texture:
      G channel = roughness (0 glossy .. 1 matte)
      B channel = metalness (0 dielectric .. 1 metal)
    Detects gold/bronze armor trim, chrome/steel plates, and glossy eyes/gems automatically.
    """
    arr = np.asarray(albedo_img.resize((size, size), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    maxc = np.maximum(np.maximum(r, g), b)
    minc = np.minimum(np.minimum(r, g), b)
    sat = (maxc - minc) / (maxc + 1e-5)
    lum = 0.299 * r + 0.587 * g + 0.114 * b

    # Gold / brass armor detector
    is_gold = np.clip((r - b - 0.16) * 3.2, 0, 1) * np.clip((g - b - 0.06) * 3.5, 0, 1) * np.clip((lum - 0.22) * 2.5, 0, 1)
    # Dark obsidian / chrome steel detector (low saturation, medium-high contrast specular)
    is_steel = np.clip((0.24 - sat) * 4.5, 0, 1) * np.clip((lum - 0.15) * 2.5, 0, 1) * np.clip((0.76 - lum) * 3.0, 0, 1)

    metal_mask = np.clip(np.maximum(is_gold * 1.15, is_steel * 0.85), 0.0, 1.0)
    metal_mask = ndimage.gaussian_filter(metal_mask, sigma=0.8)

    metal_ch = np.clip(base_metalness * (0.28 + 0.92 * metal_mask), 0.04, 0.96)
    rough_ch = np.clip(base_roughness * (1.12 - 0.56 * metal_mask) - 0.08 * np.clip(lum - 0.65, 0, 1), 0.20, 0.92)

    out = np.zeros((size, size, 3), dtype=np.uint8)
    out[:, :, 0] = 255  # R unused / AO=1
    out[:, :, 1] = np.clip(rough_ch * 255.0, 0, 255).astype(np.uint8)
    out[:, :, 2] = np.clip(metal_ch * 255.0, 0, 255).astype(np.uint8)
    return Image.fromarray(out)


def generate_emissive_map(albedo_img: Image.Image, mode: str, size: int = 384) -> Image.Image:
    """Selective emissive map so ONLY molten runes, neon eyes, plasma visors, and fire glow."""
    arr = np.asarray(albedo_img.resize((size, size), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    if mode == "molten_fire":
        # Bright molten orange/yellow runes, fiery blade edges, blazing dragon chest
        mask = np.clip((r - 0.72) * 4.2, 0, 1) * np.clip((r - b - 0.35) * 3.2, 0, 1) * np.clip((g - 0.28) * 2.6, 0, 1)
    elif mode == "fiery_red":
        # Glowing crimson eyes, electrified red unicorn horn, krampus coals
        mask = np.clip((r - 0.68) * 3.8, 0, 1) * np.clip((r - g - 0.22) * 3.2, 0, 1) * np.clip((r - b - 0.22) * 3.2, 0, 1)
    elif mode == "neon_cyan":
        # Cybernetic blue/cyan visor & chest core
        mask = np.clip((b - 0.55) * 3.2, 0, 1) * np.clip((g - 0.52) * 3.0, 0, 1) * np.clip((b - r - 0.15) * 3.5, 0, 1)
    elif mode == "magic_pink":
        # Glowing fairy wings, crystal sword, starry crown
        mask = np.clip((r - 0.65) * 3.0, 0, 1) * np.clip((b - 0.62) * 3.0, 0, 1) * np.clip((np.minimum(r, b) - g - 0.08) * 4.0, 0, 1)
    elif mode == "toxic_green":
        # Neon toxic green zombie eyes & glowing nose
        g_mask = np.clip((g - 0.55) * 3.5, 0, 1) * np.clip((g - b - 0.18) * 3.5, 0, 1)
        r_mask = np.clip((r - 0.72) * 4.0, 0, 1) * np.clip((r - g - 0.28) * 3.5, 0, 1)
        mask = np.maximum(g_mask, r_mask)
    elif mode == "toxic_red":
        # Zombie Santa glowing emerald eyes + electrified candy-cane rocket tip
        g_mask = np.clip((g - 0.58) * 4.0, 0, 1) * np.clip((g - b - 0.22) * 3.8, 0, 1)
        r_mask = np.clip((r - 0.80) * 4.5, 0, 1) * np.clip((r - b - 0.32) * 3.5, 0, 1) * np.clip((g - 0.35) * 3.0, 0, 1)
        mask = np.maximum(g_mask, r_mask * 0.75)
    elif mode == "frost_cyan":
        mask = np.clip((b - 0.66) * 3.4, 0, 1) * np.clip((g - 0.60) * 3.0, 0, 1) * np.clip((b - r - 0.12) * 3.5, 0, 1)
    else:  # warm_gold
        mask = np.clip((r - 0.80) * 4.0, 0, 1) * np.clip((g - 0.66) * 3.8, 0, 1) * np.clip((r - b - 0.30) * 3.5, 0, 1)

    mask = ndimage.gaussian_filter(mask, sigma=1.1)
    emissive = arr * mask[:, :, None] * 1.15
    return Image.fromarray(np.clip(emissive * 255.0, 0, 255).astype(np.uint8))


def build_sculpted_mesh(
    mask_full: np.ndarray,
    front_img: Image.Image,
    back_img: Image.Image,
    aspect: float,
    max_depth: float,
    grid_n: int = 84,
):
    """
    Watertight double-sided 3D sculpted mesh:
    - Quarter-circle Euclidean dome inflation
    - Plus independent front & back anatomical luminance relief sculpting
    - Seamless z=0 welded boundary normals
    """
    m_im = Image.fromarray((mask_full.astype(np.uint8) * 255)).resize(
        (grid_n + 1, grid_n + 1), Image.Resampling.BILINEAR
    )
    m = np.array(m_im) > 110
    m = ndimage.binary_closing(m, iterations=1)
    m = ndimage.binary_opening(m, iterations=1)

    edt = ndimage.distance_transform_edt(m)
    max_edt = float(edt.max()) if edt.max() > 0 else 1.0

    r_ref = max(4.5, max_edt * 0.72)
    rn = np.clip(edt / r_ref, 0.0, 1.0)
    dome = np.sqrt(np.clip(2.0 * rn - rn * rn, 0.0, 1.0))
    dome = dome * (0.70 + 0.30 * np.sqrt(np.clip(edt / max_edt, 0.0, 1.0)))
    dome = ndimage.gaussian_filter(dome, sigma=1.05)
    dome[~m] = 0.0

    # Anatomical relief from front & back luminance contrast (makes muscles/armor/weapons bulge!)
    def relief_field(img):
        arr = np.asarray(img.resize((grid_n + 1, grid_n + 1), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0
        lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
        local = ndimage.gaussian_filter(lum, sigma=0.9) - ndimage.gaussian_filter(lum, sigma=4.5)
        return np.clip(local * 1.35, -0.18, 0.24)

    f_rel = relief_field(front_img)
    b_rel = relief_field(back_img)

    interior = ndimage.binary_erosion(m, iterations=1)
    perimeter = m & (~interior)

    z_front = dome * max_depth * (1.0 + f_rel * 0.65)
    z_back = dome * max_depth * (1.0 + b_rel * 0.55)
    z_front = np.maximum(0.0, z_front)
    z_back = np.maximum(0.0, z_back)
    z_front[perimeter] = 0.0
    z_back[perimeter] = 0.0

    quads = []
    used = np.zeros((grid_n + 1, grid_n + 1), dtype=bool)
    for r in range(grid_n):
        for c in range(grid_n):
            c00, c10 = m[r, c], m[r, c + 1]
            c01, c11 = m[r + 1, c], m[r + 1, c + 1]
            cnt = int(c00) + int(c10) + int(c01) + int(c11)
            if cnt == 4:
                quads.append((r, c, 0))
                used[r, c] = used[r, c + 1] = used[r + 1, c] = used[r + 1, c + 1] = True
            elif cnt == 3:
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

    vid_map = np.full((grid_n + 1, grid_n + 1), -1, dtype=np.int32)
    f_coords = []
    b_coords = []
    uvs = []
    idx_counter = 0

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
            y = (bottom_row - r) / float(row_span)
            f_coords.append((x, y, float(z_front[r, c])))
            b_coords.append((x, y, -float(z_back[r, c])))
            uvs.append((u, v))

    front_tris = []
    back_tris = []
    for r, c, mode in quads:
        a = int(vid_map[r, c])
        b = int(vid_map[r, c + 1])
        d = int(vid_map[r + 1, c])
        e = int(vid_map[r + 1, c + 1])
        if mode == 0:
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

    front_pos = np.array(f_coords, dtype=np.float32)
    back_pos = np.array(b_coords, dtype=np.float32)
    front_uv = np.array(uvs, dtype=np.float32)
    back_uv = front_uv.copy()

    def compute_vertex_normals(pos, tris):
        nrm = np.zeros_like(pos, dtype=np.float64)
        t = np.array(tris, dtype=np.int32)
        v0, v1, v2 = pos[t[:, 0]], pos[t[:, 1]], pos[t[:, 2]]
        fn = np.cross(v1 - v0, v2 - v0)
        np.add.at(nrm, t[:, 0], fn)
        np.add.at(nrm, t[:, 1], fn)
        np.add.at(nrm, t[:, 2], fn)
        lens = np.linalg.norm(nrm, axis=1, keepdims=True)
        lens = np.where(lens < 1e-8, 1.0, lens)
        return (nrm / lens).astype(np.float32)

    front_nrm = compute_vertex_normals(front_pos, front_tris)
    back_nrm = compute_vertex_normals(back_pos, back_tris)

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


def pil_to_jpeg_bytes(im: Image.Image, quality: int = 84) -> bytes:
    buf = io.BytesIO()
    im.save(buf, format="JPEG", quality=quality, optimize=True)
    return buf.getvalue()


def export_pbr_glb(out_path: str, textures: dict, mesh_data, normal_scale: float):
    """Exports full PBR glTF 2.0 .glb with baseColor + normal + metallicRoughness + emissive."""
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

    f_pos_acc = add_accessor(f_pos, 5126, "VEC3", 34962, with_minmax=True)
    f_nrm_acc = add_accessor(f_nrm, 5126, "VEC3", 34962)
    f_uv_acc = add_accessor(f_uv, 5126, "VEC2", 34962)
    f_idx_acc = add_accessor(f_idx, 5123, "SCALAR", 34963)

    b_pos_acc = add_accessor(b_pos, 5126, "VEC3", 34962, with_minmax=True)
    b_nrm_acc = add_accessor(b_nrm, 5126, "VEC3", 34962)
    b_uv_acc = add_accessor(b_uv, 5126, "VEC2", 34962)
    b_idx_acc = add_accessor(b_idx, 5123, "SCALAR", 34963)

    img_keys = [
        "f_base", "b_base",
        "f_nrm", "b_nrm",
        "f_mr", "b_mr",
        "f_emi", "b_emi",
    ]
    images = []
    tex_defs = []
    for idx, k in enumerate(img_keys):
        bv = add_chunk(textures[k])
        images.append({"bufferView": bv, "mimeType": "image/jpeg"})
        tex_defs.append({"sampler": 0, "source": idx})

    bin_blob = b"".join(bin_chunks)

    gltf = {
        "asset": {"version": "2.0", "generator": "MiArbol3D-MLBB-PBR-Sculptor"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "name": "MLBBHero"}],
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
                "name": "MLBBHeroMesh",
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


def generate_hero_portrait(crop_rgb: np.ndarray, crop_fg: np.ndarray, crop_box, accent_rgb, out_path: str):
    """Generates a dramatic 256x256 MLBB hero portrait with glowing dark backdrop."""
    h, w, _ = crop_rgb.shape
    x0 = int(w * crop_box[0])
    y0 = int(h * crop_box[1])
    x1 = max(x0 + 32, int(w * crop_box[2]))
    y1 = max(y0 + 32, int(h * crop_box[3]))

    # Make square crop centered on region
    cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
    side = max(x1 - x0, y1 - y0)
    half = side // 2

    # Pad onto transparent RGBA canvas so square crop never clips
    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[:, :, :3] = crop_rgb
    # Smooth anti-aliased alpha from foreground mask
    alpha_f = ndimage.gaussian_filter(crop_fg.astype(np.float32), sigma=0.8)
    rgba[:, :, 3] = np.clip(alpha_f * 255.0, 0, 255).astype(np.uint8)

    pad = side
    padded = np.zeros((h + pad * 2, w + pad * 2, 4), dtype=np.uint8)
    padded[pad : pad + h, pad : pad + w] = rgba
    pcx, pcy = cx + pad, cy + pad
    sq = padded[pcy - half : pcy - half + side, pcx - half : pcx - half + side]
    fg_im = Image.fromarray(sq, mode="RGBA").resize((256, 256), Image.Resampling.LANCZOS)

    # Create MLBB radial dark-accent studio background
    yy, xx = np.mgrid[0:256, 0:256].astype(np.float32)
    dist = np.sqrt(((xx - 128.0) / 140.0) ** 2 + ((yy - 110.0) / 140.0) ** 2)
    glow = np.clip(1.0 - dist, 0.0, 1.0) ** 1.6
    bg = np.zeros((256, 256, 3), dtype=np.float32)
    ar, ag, ab = accent_rgb
    bg[:, :, 0] = 14 + glow * ar * 0.42
    bg[:, :, 1] = 18 + glow * ag * 0.42
    bg[:, :, 2] = 32 + glow * ab * 0.46
    bg_im = Image.fromarray(np.clip(bg, 0, 255).astype(np.uint8), mode="RGB").convert("RGBA")

    composed = Image.alpha_composite(bg_im, fg_im).convert("RGB")
    composed = ImageEnhance.Contrast(composed).enhance(1.08)
    composed = ImageEnhance.Color(composed).enhance(1.10)
    composed.save(out_path, format="JPEG", quality=88, optimize=True)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(PORTRAIT_DIR, exist_ok=True)

    for cfg in CHARACTERS:
        f_path = os.path.join(ART_DIR, cfg["front"])
        b_path = os.path.join(ART_DIR, cfg["back"])
        f_im, f_mask, f_aspect, f_crop_rgb, f_crop_fg = crop_and_normalize(f_path, flip_x=False, tex_size=640)
        b_im, _, _, _, _ = crop_and_normalize(b_path, flip_x=True, tex_size=640)

        mesh_data = build_sculpted_mesh(f_mask, f_im, b_im, f_aspect, cfg["max_depth"], grid_n=82)

        f_nrm_im = generate_normal_map(f_im, size=448, strength=2.6)
        b_nrm_im = generate_normal_map(b_im, size=448, strength=2.4)
        f_mr_im = generate_metallic_roughness_map(f_im, cfg["roughness"], cfg["metalness"], size=320)
        b_mr_im = generate_metallic_roughness_map(b_im, cfg["roughness"], cfg["metalness"], size=320)
        f_emi_im = generate_emissive_map(f_im, cfg["emissive_mode"], size=320)
        b_emi_im = generate_emissive_map(b_im, cfg["emissive_mode"], size=320)

        textures = {
            "f_base": pil_to_jpeg_bytes(f_im, quality=85),
            "b_base": pil_to_jpeg_bytes(b_im, quality=84),
            "f_nrm": pil_to_jpeg_bytes(f_nrm_im, quality=82),
            "b_nrm": pil_to_jpeg_bytes(b_nrm_im, quality=80),
            "f_mr": pil_to_jpeg_bytes(f_mr_im, quality=78),
            "b_mr": pil_to_jpeg_bytes(b_mr_im, quality=78),
            "f_emi": pil_to_jpeg_bytes(f_emi_im, quality=80),
            "b_emi": pil_to_jpeg_bytes(b_emi_im, quality=80),
        }

        out_path = os.path.join(OUT_DIR, f"{cfg['id']}.glb")
        export_pbr_glb(out_path, textures, mesh_data, cfg["normal_scale"])

        portrait_path = os.path.join(PORTRAIT_DIR, f"{cfg['id']}.jpg")
        generate_hero_portrait(f_crop_rgb, f_crop_fg, cfg["portrait_crop"], cfg["accent_rgb"], portrait_path)

        size_kb = os.path.getsize(out_path) / 1024.0
        n_tris = (len(mesh_data[3]) + len(mesh_data[7])) // 3
        print(f"Built PBR {cfg['id']}.glb: {size_kb:.1f} KB | {n_tris} tris | aspect={f_aspect:.2f} | portrait OK")


if __name__ == "__main__":
    main()
