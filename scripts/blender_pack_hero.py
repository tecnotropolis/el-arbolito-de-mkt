#!/usr/bin/env python3
"""
Headless Blender NLA Track Packer for LORDS CHRISTMAS BATTLE (Mi Árbol de Navidad · 3D)
© 2026 Marlon Pérez Gómez. Todos los derechos reservados.

Uso por consola:
  blender --background --python scripts/blender_pack_hero.py -- <heroId>
  blender --background --python scripts/blender_pack_hero.py -- 01_krampus_rex --raw-dir raw --out raw/01_krampus_rex.glb

Qué hace:
1. Escanea `raw/<heroId>/` buscando archivos `.fbx` o `.glb` para las 6 animaciones:
   Idle, Run, Attack_01, Skill_01, Skill_02, Ultimate (también reconoce alias comunes
   de Mixamo/Meshy como Walking, Running, Slash, Punch, Dash, Shield, Special, etc.).
2. Importa la malla y armadura base del héroe (priorizando `<heroId>_base`, `Idle` o el primero).
3. Importa cada animación restante, extrae su `Action`, la renombra al nombre canónico y la
   empaqueta como una NLA Track independiente sobre la única armadura del héroe.
4. Limpia mallas/armaduras temporales y exporta `raw/<heroId>.glb` listo para `npm run build:heroes`.
"""

import argparse
import os
import re
import sys
from pathlib import Path

try:
    import bpy
except ImportError:
    print(
        "[blender_pack_hero] Este script debe ejecutarse dentro de Blender:\n"
        "  blender --background --python scripts/blender_pack_hero.py -- <heroId>",
        file=sys.stderr,
    )
    sys.exit(1)

CANONICAL_ORDER = ["Idle", "Run", "Attack_01", "Skill_01", "Skill_02", "Ultimate"]

ALIAS_RULES = [
    ("Ultimate", re.compile(r"ultimate|\bult\b|special|super|finisher|slam|meteor|combo_?3", re.I)),
    ("Skill_02", re.compile(r"skill[._\-\s]?0?2|ability[._\-\s]?0?2|cast[._\-\s]?0?2|shield|block|guard|roar|buff|jump|combo_?2", re.I)),
    ("Skill_01", re.compile(r"skill[._\-\s]?0?1|ability[._\-\s]?0?1|cast[._\-\s]?0?1|dash|lunge|thrust|spin|hook|heavy|charge|blink", re.I)),
    ("Attack_01", re.compile(r"attack[._\-\s]?0?1|basic|slash|punch|swing|strike|jab|shoot|fire|melee|attack|combo_?1", re.I)),
    ("Run", re.compile(r"\brun\b|running|walk|walking|jog|sprint|locomotion|move", re.I)),
    ("Idle", re.compile(r"idle|stand|standing|breath|pose|wait", re.I)),
]


def classify_clip_name(stem: str):
    if stem in CANONICAL_ORDER:
        return stem
    for canonical, pattern in ALIAS_RULES:
        if pattern.search(stem):
            return canonical
    return None


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_asset(filepath: Path):
    ext = filepath.suffix.lower()
    before_objs = set(bpy.data.objects)
    before_actions = set(bpy.data.actions)

    if ext == ".fbx":
        bpy.ops.import_scene.fbx(filepath=str(filepath), automatic_bone_orientation=True)
    elif ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=str(filepath))
    else:
        raise ValueError(f"Formato no soportado: {filepath.name}")

    new_objs = [o for o in bpy.data.objects if o not in before_objs]
    new_actions = [a for a in bpy.data.actions if a not in before_actions]
    return new_objs, new_actions


def find_armature(objects):
    for o in objects:
        if o.type == "ARMATURE":
            return o
    return None


def push_action_to_nla(armature, action, track_name: str):
    if armature.animation_data is None:
        armature.animation_data_create()
    action.name = track_name
    action.use_fake_user = True
    track = armature.animation_data.nla_tracks.new()
    track.name = track_name
    start_frame = int(round(action.frame_range[0])) if action.frame_range else 1
    strip = track.strips.new(track_name, start_frame, action)
    strip.name = track_name
    track.mute = False
    print(f"[blender_pack_hero]  + NLA Track '{track_name}' ({int(action.frame_range[0])}..{int(action.frame_range[1])})")


def remove_objects(objects):
    for obj in list(objects):
        if obj.name in bpy.data.objects:
            bpy.data.objects.remove(obj, do_unlink=True)


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    parser = argparse.ArgumentParser(description="Empaca clips FBX/GLB de un héroe como NLA Tracks en un solo .glb")
    parser.add_argument("hero_id", help="ID oficial del héroe (ej. 01_krampus_rex)")
    parser.add_argument("--raw-dir", default="raw", help="Carpeta raíz de modelos sin optimizar (default: raw)")
    parser.add_argument("--out", default=None, help="Ruta de salida .glb (default: raw/<heroId>.glb)")
    return parser.parse_args(argv)


def main():
    args = parse_args()
    hero_id = args.hero_id.strip()
    raw_root = Path(args.raw_dir).resolve()
    hero_dir = raw_root / hero_id
    out_path = Path(args.out).resolve() if args.out else (raw_root / f"{hero_id}.glb")

    if not hero_dir.is_dir():
        print(f"[blender_pack_hero] Error: No existe la carpeta {hero_dir}", file=sys.stderr)
        sys.exit(1)

    files = sorted(
        [p for p in hero_dir.iterdir() if p.is_file() and p.suffix.lower() in (".fbx", ".glb", ".gltf")],
        key=lambda p: p.name.lower(),
    )
    if not files:
        print(f"[blender_pack_hero] Error: No se encontraron archivos .fbx/.glb en {hero_dir}", file=sys.stderr)
        sys.exit(1)

    # Map files to canonical actions (and optionally a dedicated base mesh)
    base_mesh_file = None
    mapped_files = {}
    extra_files = []

    for f in files:
        stem = f.stem
        if stem.lower() in (hero_id.lower(), f"{hero_id.lower()}_base", "base", "character", "mesh"):
            base_mesh_file = f
            continue
        canonical = classify_clip_name(stem)
        if canonical and canonical not in mapped_files:
            mapped_files[canonical] = f
        else:
            extra_files.append((stem, f))

    if base_mesh_file is None:
        base_mesh_file = mapped_files.get("Idle") or files[0]

    print(f"[blender_pack_hero] Empacando héroe '{hero_id}' desde {hero_dir}")
    print(f"[blender_pack_hero] Malla/Armadura base: {base_mesh_file.name}")

    clear_scene()
    base_objs, base_actions = import_asset(base_mesh_file)
    armature = find_armature(base_objs)
    if armature is None:
        print(f"[blender_pack_hero] Error: {base_mesh_file.name} no contiene una Armadura válida.", file=sys.stderr)
        sys.exit(1)

    # Clear active action before pushing NLA tracks
    if armature.animation_data:
        armature.animation_data.action = None
        for tr in list(armature.animation_data.nla_tracks):
            armature.animation_data.nla_tracks.remove(tr)

    packed_tracks = set()

    # If the base file itself corresponds to a canonical clip (e.g. Idle.fbx), keep its action
    base_canonical = classify_clip_name(base_mesh_file.stem)
    if base_canonical and base_actions:
        push_action_to_nla(armature, base_actions[0], base_canonical)
        packed_tracks.add(base_canonical)

    # Import remaining canonical clips in order and transfer their Actions onto the unified Armature
    for canonical in CANONICAL_ORDER:
        clip_file = mapped_files.get(canonical)
        if not clip_file or canonical in packed_tracks:
            continue
        if clip_file == base_mesh_file:
            continue
        temp_objs, new_actions = import_asset(clip_file)
        if new_actions:
            action_copy = new_actions[0].copy()
            push_action_to_nla(armature, action_copy, canonical)
            packed_tracks.add(canonical)
        else:
            print(f"[blender_pack_hero]  ! Aviso: {clip_file.name} no contenía ninguna Action animada.")
        remove_objects(temp_objs)

    # Also pack any extra custom clips found in the directory
    for stem, clip_file in extra_files:
        if clip_file == base_mesh_file:
            continue
        temp_objs, new_actions = import_asset(clip_file)
        if new_actions:
            action_copy = new_actions[0].copy()
            push_action_to_nla(armature, action_copy, stem)
            packed_tracks.add(stem)
        remove_objects(temp_objs)

    # Ensure active action is None so glTF exporter writes every NLA Track cleanly
    if armature.animation_data:
        armature.animation_data.action = None

    # Remove orphan unused actions to keep .glb lean
    used_actions = {s.action for t in armature.animation_data.nla_tracks for s in t.strips if s.action}
    for act in list(bpy.data.actions):
        if act not in used_actions:
            bpy.data.actions.remove(act, do_unlink=True)

    # Select only base objects for clean GLB export
    bpy.ops.object.select_all(action="DESELECT")
    for obj in base_objs:
        if obj.name in bpy.data.objects:
            obj.select_set(True)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_animations=True,
        export_nla_strips=True,
        export_yup=True,
        export_apply=False,
    )

    print(
        f"[blender_pack_hero] LISTO -> {out_path} "
        f"({len(packed_tracks)} NLA Tracks: {', '.join(sorted(packed_tracks))})\n"
        f"[blender_pack_hero] Siguiente paso: ejecuta `npm run build:heroes` para comprimir Draco/WebP y sellar copyright."
    )


if __name__ == "__main__":
    main()
