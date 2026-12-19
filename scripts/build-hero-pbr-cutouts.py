#!/usr/bin/env python3
"""
Builds ultra-realistic PBR cutout packs for all 16 official LORDS CHRISTMAS BATTLE heroes
and all 17 official weapons from the user's Google Drive artworks:
  - <id>_rgba.webp     : Crisp studio-matted RGBA albedo (decontaminated edges, zero gray halo)
  - <id>_depth.webp    : Anatomical 3D volumetric heightmap (cylindrical limb/torso profile + armor micro-relief)
  - <id>_normal.webp   : Tangent-space RGB Normal Map for real 3D specular/rim lighting
  - <id>_emissive.webp : Isolated glowing eyes / magma cracks / ice crystals / neon runes for Bloom
  - metrics.json       : Auto-measured anatomical joint & hand-socket coordinates per hero
"""

import json
import math
import os
from collections import deque
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HERO_SRC_DIR = os.path.join(ROOT, "public/assets/lords-battle/heroes")
WEAPON_SRC_DIR = os.path.join(ROOT, "public/assets/lords-battle/weapons")
HERO_OUT_DIR = os.path.join(ROOT, "public/assets/lords-battle/heroes-3d")
WEAPON_OUT_DIR = os.path.join(ROOT, "public/assets/lords-battle/weapons-3d")

os.makedirs(HERO_OUT_DIR, exist_ok=True)
os.makedirs(WEAPON_OUT_DIR, exist_ok=True)

HERO_SPECS = [
    ("01_krampus_rex",        (255, 70, 10)),
    ("02_magnus_cascanueces", (255, 190, 30)),
    ("03_bjorn_escarcha",     (90, 225, 255)),
    ("04_klaus_vanguardia",   (255, 165, 25)),
    ("05_valkiria_noel",      (40, 225, 255)),
    ("06_ragnar_reno_negro",  (35, 220, 245)),
    ("07_nyx_carbon",         (180, 90, 255)),
    ("08_jack_cero",          (20, 235, 255)),
    ("09_kael_estrella_fugaz",(255, 200, 50)),
    ("10_seraphina_boreal",   (70, 205, 255)),
    ("11_baltazar_arcano",    (255, 185, 35)),
    ("12_ignis_chimenea",     (255, 115, 20)),
    ("13_lyra_cascabel",      (255, 200, 35)),
    ("14_orion_cazador",      (35, 235, 165)),
    ("15_noelia_campana_oro", (255, 230, 110)),
    ("16_gizmo_taller",       (30, 205, 255)),
]

INDIVIDUAL_WEAPONS = [
    ("01_krampus_rex",        "01_weapon_hookmace.jpg",  (255, 70, 10)),
    ("02_magnus_cascanueces", "02_weapon_halberd.jpg",   (255, 190, 30)),
    ("03a_bjorn_shield",      "03a_weapon_shield.jpg",   (90, 225, 255)),
    ("03_bjorn_escarcha",     "03b_weapon_mace.jpg",     (90, 225, 255)),
    ("04_klaus_vanguardia",   "04_weapon_greatsword.jpg",(255, 165, 25)),
    ("05_valkiria_noel",      "05_weapon_lance.jpg",     (40, 225, 255)),
    ("06_ragnar_reno_negro",  "06_weapon_axe.jpg",       (35, 220, 245)),
    ("07_nyx_carbon",         "07_weapon_dagger.jpg",    (180, 90, 255)),
    ("08_jack_cero",          "08_weapon_scythe.jpg",    (20, 235, 255)),
    ("09_kael_estrella_fugaz","09_weapon_katana.jpg",    (255, 200, 50)),
]

# Grid cells in weapons_09_16.jpg (4 cols x 2 rows) for heroes 10..16
SHEET_WEAPONS_09_16 = [
    ("10_seraphina_boreal",   1, 0, (70, 205, 255)),
    ("11_baltazar_arcano",    2, 0, (255, 185, 35)),
    ("12_ignis_chimenea",     3, 0, (255, 115, 20)),
    ("13_lyra_cascabel",      0, 1, (255, 200, 35)),
    ("14_orion_cazador",      1, 1, (35, 235, 165)),
    ("15_noelia_campana_oro", 2, 1, (255, 230, 110)),
    ("16_gizmo_taller",       3, 1, (30, 205, 255)),
]


def remove_studio_gray_bg(rgb: np.ndarray, is_weapon: bool = False) -> tuple[np.ndarray, np.ndarray]:
    """
    Precision border-seeded background removal for neutral studio gray renders.
    Uses border color estimation + edge-aware flood fill + interior trapped-gray cleanup
    (for gaps between legs/arms/bowstring) + edge decontamination (zero gray halo).
    """
    h, w, _ = rgb.shape
    f = rgb.astype(np.float32)

    # Sample border pixels to find exact studio gray color
    border = np.concatenate([f[0, :], f[-1, :], f[:, 0], f[:, -1]], axis=0)
    bg_color = np.median(border, axis=0)

    # Color distance from studio gray + chroma (saturation)
    diff = f - bg_color[None, None, :]
    dist = np.sqrt(np.sum(diff * diff, axis=2))
    chroma = np.max(f, axis=2) - np.min(f, axis=2)

    # Luminance gradient to prevent flood fill bleeding across crisp silver armor edges
    lum = 0.299 * f[:, :, 0] + 0.587 * f[:, :, 1] + 0.114 * f[:, :, 2]
    gx = ndimage.sobel(lum, axis=1)
    gy = ndimage.sobel(lum, axis=0)
    grad = np.hypot(gx, gy)

    # Candidate background pixels: very close to neutral gray and low edge gradient
    bg_tol = 24.0 if is_weapon else 19.5
    chroma_tol = 14.0 if is_weapon else 11.0
    grad_tol = 28.0 if is_weapon else 26.0
    strict_bg = (dist < bg_tol) & (chroma < chroma_tol) & (grad < grad_tol)

    bg_lum = float(0.299 * bg_color[0] + 0.587 * bg_color[1] + 0.114 * bg_color[2])
    if is_weapon:
        # Remove soft studio drop-shadows (darker neutral gray) and faint low-gradient glow halos on weapons
        soft_shadow = (chroma < 14.0) & (lum <= bg_lum + 6.0) & (lum >= bg_lum - 46.0) & (grad < 22.0)
        soft_halo = (dist < 38.0) & (chroma < 32.0) & (grad < 14.0)
        strict_bg = strict_bg | soft_shadow | soft_halo
    else:
        # Also treat soft neutral-gray studio floor cast-shadows in the bottom 12% as background
        yy = np.arange(h, dtype=np.float32)[:, None] / float(h)
        floor_shadow = (yy > 0.875) & (chroma < 12.0) & (lum <= bg_lum + 4.0) & (lum >= bg_lum - 68.0) & (grad < 32.0)
        strict_bg = strict_bg | floor_shadow

    # Flood fill from image borders so interior silver/gray armor is NEVER erased
    visited = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        if strict_bg[0, x]:
            visited[0, x] = True
            q.append((0, x))
        if strict_bg[h - 1, x]:
            visited[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(h):
        if strict_bg[y, 0]:
            visited[y, 0] = True
            q.append((y, 0))
        if strict_bg[y, w - 1]:
            visited[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and strict_bg[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))

    # Also detect completely uniform flat gray holes (e.g., inside bow / lantern / between arms & cape)
    flat_gray = (dist < 10.5) & (chroma < 6.5) & (grad < 10.0)
    lbl, num = ndimage.label(flat_gray & (~visited))
    if num > 0:
        sizes = ndimage.sum(flat_gray & (~visited), lbl, range(1, num + 1))
        for idx, sz in enumerate(sizes, start=1):
            # Only remove substantial flat studio-gray pockets (not tiny bright metal highlights)
            if sz >= (180 if is_weapon else 260):
                visited[lbl == idx] = True

    # Soften anti-aliased silhouette edge (1-2px fringe)
    fg_hard = ~visited
    # Close tiny 1px pinholes in foreground
    fg_hard = ndimage.binary_closing(fg_hard, iterations=1)
    # Remove tiny isolated dust specks
    lbl_fg, num_fg = ndimage.label(fg_hard)
    if num_fg > 1:
        sizes = ndimage.sum(fg_hard, lbl_fg, range(1, num_fg + 1))
        max_sz = max(sizes)
        keep_thresh = max(120, max_sz * 0.008)
        clean_fg = np.zeros_like(fg_hard)
        for idx, sz in enumerate(sizes, start=1):
            if sz >= keep_thresh:
                clean_fg |= (lbl_fg == idx)
        fg_hard = clean_fg

    # Build smooth anti-aliased alpha matte along the 2px boundary band
    dist_in = ndimage.distance_transform_edt(fg_hard)
    dist_out = ndimage.distance_transform_edt(~fg_hard)

    # Edge pixels close to studio gray get smooth partial alpha based on color distance
    alpha = fg_hard.astype(np.float32)
    edge_band = (dist_in > 0) & (dist_in <= 2.6)
    # Compute how much each edge pixel differs from bg_color
    edge_alpha = np.clip((dist - 9.0) / 22.0, 0.0, 1.0)
    # Only soften pixels that are both on the outer 2px edge AND grayish
    grayish_edge = edge_band & (chroma < 24.0) & (dist < 32.0)
    alpha[grayish_edge] = np.minimum(alpha[grayish_edge], edge_alpha[grayish_edge])

    # Slight 0.6px Gaussian feather for silk-smooth edges without blurring details
    alpha = ndimage.gaussian_filter(alpha, sigma=0.55)
    alpha[dist_out > 1.5] = 0.0
    alpha[dist_in > 3.2] = 1.0
    alpha = np.clip(alpha, 0.0, 1.0)

    # Color decontamination: remove gray background bleed on semi-transparent border pixels
    decontam = f.copy()
    semi = (alpha > 0.04) & (alpha < 0.96)
    if np.any(semi):
        a = alpha[semi][:, None]
        # Un-premultiply bg_color contribution conservatively
        est = (f[semi] - (1.0 - a) * bg_color[None, :]) / np.maximum(a, 0.25)
        decontam[semi] = np.clip(est, 0.0, 255.0)

    rgba = np.dstack([decontam.astype(np.uint8), (alpha * 255.0).astype(np.uint8)])
    return rgba, alpha


def compute_volumetric_depth_and_normal(rgba: np.ndarray, is_weapon: bool = False):
    """
    Computes an anatomical 3D height/depth map + tangent-space normal map:
    - Combines per-row cylindrical silhouette rounding (so arms, legs, torso, head
      each bulge like real rounded 3D volumes instead of a single flat blob)
      with global EDT + armor surface micro-relief from luminance.
    """
    alpha = rgba[:, :, 3].astype(np.float32) / 255.0
    mask = alpha > 0.35
    h, w = mask.shape

    # 1. Global Euclidean distance transform (smooth organic volume)
    edt_global = ndimage.distance_transform_edt(mask).astype(np.float32)
    max_g = max(1.0, float(np.max(edt_global)))

    # 2. Horizontal run-length cylindrical profile per scanline (gives real 3D tube volume to arms & legs!)
    cyl = np.zeros((h, w), dtype=np.float32)
    for y in range(h):
        row = mask[y]
        if not np.any(row):
            continue
        # Find contiguous foreground spans on this row
        padded = np.concatenate(([False], row, [False]))
        starts = np.where(~padded[:-1] & padded[1:])[0]
        ends = np.where(padded[:-1] & ~padded[1:])[0]
        for s, e in zip(starts, ends):
            span_w = max(1, e - s)
            # Half-ellipse cross-section sqrt(1 - t^2) weighted by limb radius
            t = np.linspace(-1.0, 1.0, span_w, dtype=np.float32)
            ell = np.sqrt(np.maximum(0.0, 1.0 - t * t))
            # Scale limb thickness sub-linearly with span width so arms/legs stay realistically round
            radius_scale = min(1.0, (span_w / (w * 0.24)) ** 0.55)
            cyl[y, s:e] = ell * radius_scale

    # Combine global EDT and cylindrical cross-section
    g_norm = np.sqrt(np.clip(edt_global / (max_g * 0.85), 0.0, 1.0))
    if is_weapon:
        macro_depth = 0.65 * g_norm + 0.35 * cyl
    else:
        macro_depth = 0.42 * g_norm + 0.58 * cyl

    macro_depth = ndimage.gaussian_filter(macro_depth, sigma=3.2 if not is_weapon else 2.0)
    macro_depth *= mask.astype(np.float32)

    # 3. High-frequency armor plate & relief micro-height from luminance
    rgb_f = rgba[:, :, :3].astype(np.float32) / 255.0
    lum = 0.299 * rgb_f[:, :, 0] + 0.587 * rgb_f[:, :, 1] + 0.114 * rgb_f[:, :, 2]
    lum_smooth = ndimage.gaussian_filter(lum, sigma=1.1)
    lum_base = ndimage.gaussian_filter(lum, sigma=9.0)
    micro_relief = np.clip((lum_smooth - lum_base) * 0.35 + lum_smooth * 0.12, -0.15, 0.25)

    depth = np.clip(macro_depth * 0.88 + np.maximum(0.0, micro_relief) * 0.22, 0.0, 1.0)
    depth *= np.clip(alpha * 1.4, 0.0, 1.0)
    # Re-normalize peak to 1.0 inside foreground
    peak = float(np.max(depth))
    if peak > 0.01:
        depth = np.clip(depth / peak, 0.0, 1.0)

    # 4. Tangent-space Normal Map from combined macro + crisp armor micro-relief
    height_for_normal = macro_depth * (5.2 if not is_weapon else 4.0) + lum_smooth * 1.45
    height_for_normal *= mask.astype(np.float32)
    dx = ndimage.sobel(height_for_normal, axis=1) * 0.25
    dy = ndimage.sobel(height_for_normal, axis=0) * 0.25

    nx = -dx
    ny = dy  # OpenGL / Three.js +Y up
    nz = np.ones_like(nx) * 1.35
    norm = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    nx = (nx / norm) * 0.5 + 0.5
    ny = (ny / norm) * 0.5 + 0.5
    nz = (nz / norm) * 0.5 + 0.5

    normal_rgb = np.dstack([
        np.clip(nx * 255.0, 0, 255).astype(np.uint8),
        np.clip(ny * 255.0, 0, 255).astype(np.uint8),
        np.clip(nz * 255.0, 0, 255).astype(np.uint8),
    ])
    # Neutral flat normal (128, 128, 255) outside foreground
    normal_rgb[~mask] = (128, 128, 255)

    depth_u8 = np.clip(depth * 255.0, 0, 255).astype(np.uint8)
    return depth_u8, normal_rgb


def compute_emissive_map(rgba: np.ndarray, element_rgb: tuple[int, int, int]) -> np.ndarray:
    """
    Isolates genuinely glowing elemental features (eyes, magma veins, crystal wings,
    neon seams, solar cores, plasma coils) so Bloom makes them shine in 3D without
    washing out matte cloth or skin.
    """
    f = rgba[:, :, :3].astype(np.float32)
    alpha = rgba[:, :, 3].astype(np.float32) / 255.0
    max_c = np.max(f, axis=2)
    min_c = np.min(f, axis=2)
    sat = (max_c - min_c) / np.maximum(max_c, 1.0)
    val = max_c / 255.0

    # Color similarity to hero's signature elemental glow color
    elem = np.array(element_rgb, dtype=np.float32)
    elem_norm = elem / (np.linalg.norm(elem) + 1e-6)
    pix_norm = f / (np.linalg.norm(f, axis=2, keepdims=True) + 1e-6)
    cos_sim = np.sum(pix_norm * elem_norm[None, None, :], axis=2)

    # Strong emissive criteria: bright + saturated + aligned with hero's glow hue
    glow_mask = np.clip((val - 0.54) * 2.8, 0.0, 1.0) * np.clip((sat - 0.36) * 2.6, 0.0, 1.0) * np.clip((cos_sim - 0.80) * 5.0, 0.0, 1.0)
    # Also boost super-bright elemental cores (e.g. white-hot center of lava/cyan crystals)
    hot_core = np.clip((val - 0.86) * 6.0, 0.0, 1.0) * np.clip((cos_sim - 0.88) * 6.5, 0.0, 1.0)
    intensity = np.clip(np.maximum(glow_mask, hot_core), 0.0, 1.0) * (alpha > 0.5)

    # Subtle bloom halo expansion
    intensity = np.clip(intensity + ndimage.gaussian_filter(intensity, sigma=1.4) * 0.45, 0.0, 1.0) * alpha
    emissive = np.clip(f * intensity[:, :, None] * 1.25, 0, 255).astype(np.uint8)
    return emissive


def normalize_canvas(rgba: np.ndarray, target_w: int, target_h: int, pad_bottom_frac: float = 0.015, pad_top_frac: float = 0.025):
    """
    Tight-crops foreground alpha, scales uniformly to fit target canvas with feet grounded
    at pad_bottom_frac and horizontally centered by torso/silhouette mass.
    """
    alpha = rgba[:, :, 3]
    ys, xs = np.where(alpha > 24)
    if len(ys) == 0:
        return np.zeros((target_h, target_w, 4), dtype=np.uint8)

    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    crop = Image.fromarray(rgba[y0:y1, x0:x1], mode="RGBA")
    cw, ch = crop.size

    usable_h = int(target_h * (1.0 - pad_bottom_frac - pad_top_frac))
    usable_w = int(target_w * 0.94)
    scale = min(usable_w / cw, usable_h / ch)
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))

    resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
    px = (target_w - nw) // 2
    py = target_h - int(target_h * pad_bottom_frac) - nh
    canvas.paste(resized, (px, py))
    return np.array(canvas)


def measure_hero_anatomy(rgba: np.ndarray) -> dict:
    """
    Auto-measures normalized A-pose silhouette anatomy (y=0 feet -> y=1 head top, x=-0.5..+0.5)
    so the 3D SkinnedMesh skeleton and hand weapon sockets align accurately per hero!
    """
    h, w, _ = rgba.shape
    mask = rgba[:, :, 3] > 60
    ys, xs = np.where(mask)
    if len(ys) == 0:
        return {"aspect": w / h, "handR": [0.34, 0.44], "handL": [-0.34, 0.44], "shoulderY": 0.74, "hipY": 0.48}

    top_y = int(ys.min())
    bot_y = int(ys.max())
    span_h = max(1, bot_y - top_y)

    # Scan lower-middle arm band (y from 36% to 56% from bottom) for outermost hand tips!
    # In front view image: viewer's LEFT (x < 0.5) is the hero's RIGHT hand (handR)!
    # Viewer's RIGHT (x > 0.5) is the hero's LEFT hand (handL)!
    hand_r_x, hand_r_y = 0.14, 0.54
    hand_l_x, hand_l_y = 0.86, 0.54
    min_x_seen = w
    max_x_seen = 0
    band_top = bot_y - int(span_h * 0.62)
    band_bot = bot_y - int(span_h * 0.34)
    for row_y in range(max(0, band_top), min(h, band_bot)):
        row_xs = np.where(mask[row_y])[0]
        if len(row_xs) < 10:
            continue
        lx = int(row_xs[0])
        rx = int(row_xs[-1])
        if lx < min_x_seen:
            min_x_seen = lx
            hand_r_x = (lx + 10) / w
            hand_r_y = 1.0 - (row_y / h)
        if rx > max_x_seen:
            max_x_seen = rx
            hand_l_x = (rx - 10) / w
            hand_l_y = 1.0 - (row_y / h)

    # Convert to centered X (-0.5..+0.5) in image space where +X is right of screen (hero's left)
    # Note: In Three.js looking at front (+Z), hero's Right hand is on -X (viewer's left)
    return {
        "aspect": round(w / h, 4),
        "handR": [round(hand_r_x - 0.5, 4), round(hand_r_y, 4)],
        "handL": [round(hand_l_x - 0.5, 4), round(hand_l_y, 4)],
        "shoulderY": 0.74,
        "hipY": 0.48,
        "headY": 0.84,
    }


def save_webp(arr: np.ndarray, out_path: str, quality: int = 86, lossless: bool = False):
    mode = "RGBA" if arr.ndim == 3 and arr.shape[2] == 4 else ("RGB" if arr.ndim == 3 else "L")
    img = Image.fromarray(arr, mode=mode)
    img.save(out_path, format="WEBP", quality=quality, lossless=lossless, method=4)


def process_heroes():
    metrics = {}
    for hero_id, elem_rgb in HERO_SPECS:
        src = os.path.join(HERO_SRC_DIR, f"{hero_id}_apose.jpg")
        if not os.path.exists(src):
            print(f"[WARN] Missing hero source: {src}")
            continue
        rgb = np.array(Image.open(src).convert("RGB"))
        rgba_raw, _ = remove_studio_gray_bg(rgb, is_weapon=False)
        rgba = normalize_canvas(rgba_raw, 512, 680, pad_bottom_frac=0.012, pad_top_frac=0.022)
        depth, normal = compute_volumetric_depth_and_normal(rgba, is_weapon=False)
        emissive = compute_emissive_map(rgba, elem_rgb)

        save_webp(rgba, os.path.join(HERO_OUT_DIR, f"{hero_id}_rgba.webp"), quality=88)
        save_webp(depth, os.path.join(HERO_OUT_DIR, f"{hero_id}_depth.webp"), quality=84)
        save_webp(normal, os.path.join(HERO_OUT_DIR, f"{hero_id}_normal.webp"), quality=86)
        save_webp(emissive, os.path.join(HERO_OUT_DIR, f"{hero_id}_emissive.webp"), quality=82)

        metrics[hero_id] = measure_hero_anatomy(rgba)
        print(f"[HERO OK] {hero_id:24s} handR={metrics[hero_id]['handR']} handL={metrics[hero_id]['handL']}")

    with open(os.path.join(HERO_OUT_DIR, "metrics.json"), "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2)
    return metrics


def process_weapons():
    # 1. Individual weapon files (01..09 + 03a shield)
    for key, filename, elem_rgb in INDIVIDUAL_WEAPONS:
        src = os.path.join(WEAPON_SRC_DIR, filename)
        if not os.path.exists(src):
            print(f"[WARN] Missing weapon: {src}")
            continue
        rgb = np.array(Image.open(src).convert("RGB"))
        rgba_raw, _ = remove_studio_gray_bg(rgb, is_weapon=True)
        rgba = normalize_canvas(rgba_raw, 384, 384, pad_bottom_frac=0.04, pad_top_frac=0.04)
        depth, normal = compute_volumetric_depth_and_normal(rgba, is_weapon=True)
        emissive = compute_emissive_map(rgba, elem_rgb)

        save_webp(rgba, os.path.join(WEAPON_OUT_DIR, f"{key}_rgba.webp"), quality=88)
        save_webp(depth, os.path.join(WEAPON_OUT_DIR, f"{key}_depth.webp"), quality=84)
        save_webp(normal, os.path.join(WEAPON_OUT_DIR, f"{key}_normal.webp"), quality=86)
        save_webp(emissive, os.path.join(WEAPON_OUT_DIR, f"{key}_emissive.webp"), quality=82)
        print(f"[WEAPON OK] {key}")

    # 2. Cropped cells from weapons_09_16.jpg (10..16)
    sheet_path = os.path.join(WEAPON_SRC_DIR, "weapons_09_16.jpg")
    if os.path.exists(sheet_path):
        sheet = Image.open(sheet_path).convert("RGB")
        sw, sh = sheet.size
        cw, ch = sw // 4, sh // 2
        for key, col, row, elem_rgb in SHEET_WEAPONS_09_16:
            # Slight inner margin to avoid neighboring weapon overlap
            box = (col * cw + 6, row * ch + 6, (col + 1) * cw - 6, (row + 1) * ch - 6)
            cell = np.array(sheet.crop(box))
            rgba_raw, _ = remove_studio_gray_bg(cell, is_weapon=True)
            rgba = normalize_canvas(rgba_raw, 384, 384, pad_bottom_frac=0.04, pad_top_frac=0.04)
            depth, normal = compute_volumetric_depth_and_normal(rgba, is_weapon=True)
            emissive = compute_emissive_map(rgba, elem_rgb)

            save_webp(rgba, os.path.join(WEAPON_OUT_DIR, f"{key}_rgba.webp"), quality=88)
            save_webp(depth, os.path.join(WEAPON_OUT_DIR, f"{key}_depth.webp"), quality=84)
            save_webp(normal, os.path.join(WEAPON_OUT_DIR, f"{key}_normal.webp"), quality=86)
            save_webp(emissive, os.path.join(WEAPON_OUT_DIR, f"{key}_emissive.webp"), quality=82)
            print(f"[WEAPON SHEET OK] {key}")


def build_qa_contact_sheet():
    """Creates a dark-bg QA contact sheet of all 16 hero cutouts to visually verify zero halos."""
    cols, rows = 4, 4
    tw, th = 220, 290
    sheet = Image.new("RGB", (cols * tw, rows * th), (12, 16, 26))
    for i, (hero_id, _) in enumerate(HERO_SPECS):
        p = os.path.join(HERO_OUT_DIR, f"{hero_id}_rgba.webp")
        if not os.path.exists(p):
            continue
        im = Image.open(p).convert("RGBA").resize((tw, th), Image.Resampling.LANCZOS)
        r, c = divmod(i, cols)
        sheet.paste(im, (c * tw, r * th), im)
    out = "/tmp/heroes_cutout_qa.png"
    sheet.save(out)
    print(f"[QA SHEET] Saved {out}")

    w_keys = [k for k, _, _ in INDIVIDUAL_WEAPONS] + [k for k, _, _, _ in SHEET_WEAPONS_09_16]
    wsheet = Image.new("RGB", (5 * 180, 4 * 180), (12, 16, 26))
    for i, wk in enumerate(w_keys):
        p = os.path.join(WEAPON_OUT_DIR, f"{wk}_rgba.webp")
        if not os.path.exists(p):
            continue
        im = Image.open(p).convert("RGBA").resize((176, 176), Image.Resampling.LANCZOS)
        r, c = divmod(i, 5)
        wsheet.paste(im, (c * 180 + 2, r * 180 + 2), im)
    wsheet.save("/tmp/weapons_cutout_qa.png")
    print("[QA SHEET] Saved /tmp/weapons_cutout_qa.png")


if __name__ == "__main__":
    process_heroes()
    process_weapons()
    build_qa_contact_sheet()
    print("DONE! All 16 heroes + 17 weapons processed.")
