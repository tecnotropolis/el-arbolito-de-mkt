#!/usr/bin/env python3
"""
Builds watertight, deep volumetric 3D glTF 2.0 (.glb) Christmas house models + crisp shop thumbnails
from matched Pixar / Unreal Engine 5 front & back studio renders.
"""

import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_hyper_characters import (
    ART_DIR,
    build_volumetric_mesh,
    crop_and_normalize,
    export_glb,
    pil_to_jpeg_bytes,
)

OUT_DIR = "/home/antigravity/el-arbolito-de-mkt/public/houses"
THUMB_DIR = os.path.join(OUT_DIR, "thumbs")

HOUSES = [
    {
        "id": "cabin_nordic",
        "front": "house_cabin_nordic_front_1797610018643.jpg",
        "back": "house_cabin_nordic_back_1797610058351.jpg",
        "max_depth": 0.30,
        "roughness": 0.72,
        "metalness": 0.05,
    },
    {
        "id": "gingerbread_mansion",
        "front": "house_gingerbread_front_1797610021524.jpg",
        "back": "house_gingerbread_back_1797610057633.jpg",
        "max_depth": 0.28,
        "roughness": 0.65,
        "metalness": 0.06,
    },
    {
        "id": "victorian_manor",
        "front": "house_victorian_front_1797610018749.jpg",
        "back": "house_victorian_back_1797610066384.jpg",
        "max_depth": 0.28,
        "roughness": 0.66,
        "metalness": 0.08,
    },
    {
        "id": "alpine_palace",
        "front": "house_alpine_palace_front_1797610023093.jpg",
        "back": "house_alpine_palace_back_1797610060588.jpg",
        "max_depth": 0.26,
        "roughness": 0.56,
        "metalness": 0.14,
    },
]


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(THUMB_DIR, exist_ok=True)
    for cfg in HOUSES:
        f_path = os.path.join(ART_DIR, cfg["front"])
        b_path = os.path.join(ART_DIR, cfg["back"])
        f_im, f_mask, f_aspect = crop_and_normalize(f_path, flip_x=False, tex_size=768)
        b_im, b_mask, b_aspect = crop_and_normalize(b_path, flip_x=True, tex_size=768)

        mesh_data = build_volumetric_mesh(f_mask, f_aspect, cfg["max_depth"], grid_n=84)
        f_jpg = pil_to_jpeg_bytes(f_im, quality=90)
        b_jpg = pil_to_jpeg_bytes(b_im, quality=90)

        out_path = os.path.join(OUT_DIR, f"{cfg['id']}.glb")
        export_glb(out_path, f_jpg, b_jpg, mesh_data, cfg["roughness"], cfg["metalness"])

        # Save crisp 256x256 square thumbnail for Shop UI cards
        raw_front = Image.open(f_path).convert("RGB").resize((256, 256), Image.Resampling.LANCZOS)
        raw_front.save(os.path.join(THUMB_DIR, f"{cfg['id']}.jpg"), format="JPEG", quality=88, optimize=True)

        size_kb = os.path.getsize(out_path) / 1024.0
        n_tris = (len(mesh_data[3]) + len(mesh_data[7])) // 3
        print(f"Built {cfg['id']}.glb: {size_kb:.1f} KB | {n_tris} tris | aspect={f_aspect:.2f}")


if __name__ == "__main__":
    main()
