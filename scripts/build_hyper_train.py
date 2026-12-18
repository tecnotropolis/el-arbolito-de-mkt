#!/usr/bin/env python3
"""
Builds watertight, volumetric 3D glTF 2.0 (.glb) Polar Express train car models
from hyper-realistic Pixar/UE5 side-profile studio renders.
Each car's nose faces +X in raw image space -> rotated cleanly onto +Z in treeBuilder.js.
"""

import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_hyper_characters import (
    ART_DIR,
    bleed_colors,
    build_volumetric_mesh,
    export_glb,
    pil_to_jpeg_bytes,
)

OUT_DIR = "/home/antigravity/el-arbolito-de-mkt/public/train"

TRAIN_CARS = [
    {
        "id": "train_loco",
        "img": "hyper_train_loco_1797610848476.jpg",
        "max_depth": 0.25,
        "roughness": 0.42,
        "metalness": 0.32,
        "sat_tol": 44,  # trims faint warm headlamp haze on white background cleanly
        "lum_tol": 226,
    },
    {
        "id": "train_wagon_gifts",
        "img": "hyper_train_wagon_gifts_1797610849535.jpg",
        "max_depth": 0.25,
        "roughness": 0.54,
        "metalness": 0.16,
        "sat_tol": 24,
        "lum_tol": 232,
    },
    {
        "id": "train_wagon_coach",
        "img": "hyper_train_wagon_coach_1797610851255.jpg",
        "max_depth": 0.25,
        "roughness": 0.44,
        "metalness": 0.28,
        "sat_tol": 24,
        "lum_tol": 232,
    },
    {
        "id": "train_wagon_caboose",
        "img": "hyper_train_wagon_caboose_1797610849204.jpg",
        "max_depth": 0.25,
        "roughness": 0.46,
        "metalness": 0.26,
        "sat_tol": 24,
        "lum_tol": 232,
    },
]


def extract_train_mask(rgb: np.ndarray, lum_tol: int = 232, sat_tol: int = 24) -> np.ndarray:
    h, w, _ = rgb.shape
    r = rgb[:, :, 0].astype(np.int16)
    g = rgb[:, :, 1].astype(np.int16)
    b = rgb[:, :, 2].astype(np.int16)
    maxc = np.maximum(np.maximum(r, g), b)
    minc = np.minimum(np.minimum(r, g), b)
    sat = maxc - minc
    lum = (r + g + b) // 3

    bg_cand = (lum >= lum_tol) & (sat <= sat_tol)
    seed = np.zeros((h, w), dtype=bool)
    seed[0, :] = bg_cand[0, :]
    seed[-1, :] = bg_cand[-1, :]
    seed[:, 0] = bg_cand[:, 0]
    seed[:, -1] = bg_cand[:, -1]

    bg = ndimage.binary_propagation(seed, mask=bg_cand)
    halo_cand = (lum >= lum_tol - 14) & (sat <= sat_tol + 10)
    bg = ndimage.binary_dilation(bg, iterations=2) & (bg | halo_cand)
    fg = ~bg
    labeled, ncomp = ndimage.label(fg)
    if ncomp > 1:
        sizes = ndimage.sum(fg, labeled, range(1, ncomp + 1))
        max_sz = float(np.max(sizes))
        fg = labeled == (int(np.argmax(sizes)) + 1)
    return fg


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for cfg in TRAIN_CARS:
        path = os.path.join(ART_DIR, cfg["img"])
        im = Image.open(path).convert("RGB")
        rgb = np.array(im)
        fg = extract_train_mask(rgb, cfg["lum_tol"], cfg["sat_tol"])
        ys, xs = np.where(fg)
        y0, y1 = max(0, int(ys.min()) - 6), min(rgb.shape[0], int(ys.max()) + 7)
        x0, x1 = max(0, int(xs.min()) - 6), min(rgb.shape[1], int(xs.max()) + 7)
        crop_rgb = rgb[y0:y1, x0:x1]
        crop_fg = fg[y0:y1, x0:x1]
        aspect = crop_rgb.shape[1] / float(crop_rgb.shape[0])

        bled = bleed_colors(crop_rgb, crop_fg)
        tex_f = Image.fromarray(bled).resize((768, 512), Image.Resampling.LANCZOS)
        # Symmetric right & left train sides (mirror back texture horizontally so wheels/cab align identically on both sides!)
        tex_b = tex_f
        mask_im = Image.fromarray((crop_fg.astype(np.uint8) * 255)).resize((768, 512), Image.Resampling.BILINEAR)
        norm_mask = np.array(mask_im) > 127

        mesh_data = build_volumetric_mesh(norm_mask, aspect, cfg["max_depth"], grid_n=80)
        f_jpg = pil_to_jpeg_bytes(tex_f, quality=89)
        b_jpg = pil_to_jpeg_bytes(tex_b, quality=89)

        out_path = os.path.join(OUT_DIR, f"{cfg['id']}.glb")
        export_glb(out_path, f_jpg, b_jpg, mesh_data, cfg["roughness"], cfg["metalness"])
        size_kb = os.path.getsize(out_path) / 1024.0
        n_tris = (len(mesh_data[3]) + len(mesh_data[7])) // 3
        print(f"Built {cfg['id']}.glb: {size_kb:.1f} KB | {n_tris} tris | aspect={aspect:.2f} | bbox=({x0},{y0})->({x1},{y1})")


if __name__ == "__main__":
    main()
