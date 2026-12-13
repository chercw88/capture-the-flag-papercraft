#!/usr/bin/env python3
"""
Master Blender 4.0 Asset Generator for Paper Clash: Capture the Flag.
Builds 11 bespoke paper-craft 3D models with faceted origami geometry,
folded cardstock layers, corrugated cardboard details, masking tape strips,
and articulated character hierarchy. Exports all models to assets/models/*.glb
and saves a master Blender source file at blender/papercraft_assets.blend.

Run with:
    blender --background --python blender/generate_all_assets.py
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.dirname(SCRIPT_DIR)
MODELS_DIR = os.path.join(PROJECT_DIR, "assets", "models")
sys.path.insert(0, SCRIPT_DIR)

from blender_common import (
    clear_scene,
    init_palette_materials,
    create_mesh_object,
    add_box,
    add_prism,
    add_icosphere,
    create_empty,
    join_objects,
    export_collection_to_glb,
)


def make_collection(name: str):
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    return col


# ---------------------------------------------------------------------------
# 1. ARTICULATED PAPER-CRAFT PAINTBALL TROOPER (faces +Y in Blender -> -Z in Godot)
# ---------------------------------------------------------------------------
def build_fighter(mats):
    col = make_collection("Asset_Fighter")
    root = create_empty("FighterRoot", (0, 0, 0), collection=col)
    body_pivot = create_empty("BodyPivot", (0, 0, 0.56), parent=root, collection=col)

    # --- Torso (folded origami pleated tunic + collar + belt + white paper hem trim) ---
    parts = []
    bm = bmesh.new()
    add_prism(bm, segments=8, radius1=0.38, radius2=0.31, depth=0.58, center=(0, 0, 0.08))
    parts.append(create_mesh_object("T_Core", bm, mats["mat_team_primary"], col, bevel_width=0.015))

    # Folded chest apron / team secondary vest flap
    bm = bmesh.new()
    add_box(bm, size=(0.44, 0.14, 0.40), center=(0, 0.25, 0.10), rot=(0.10, 0, 0))
    parts.append(create_mesh_object("T_ChestFlap", bm, mats["mat_team_secondary"], col, bevel_width=0.012))

    # Crisp white paper hem & shoulder collar trim (signature papercraft look!)
    bm = bmesh.new()
    add_prism(bm, segments=8, radius1=0.41, radius2=0.39, depth=0.07, center=(0, 0, -0.19))
    add_prism(bm, segments=8, radius1=0.34, radius2=0.32, depth=0.08, center=(0, 0, 0.36))
    parts.append(create_mesh_object("T_PaperTrim", bm, mats["mat_paper_cream"], col, bevel_width=0.008))

    # Waist belt + brass paper brad buckle
    bm = bmesh.new()
    add_prism(bm, segments=8, radius1=0.385, radius2=0.375, depth=0.09, center=(0, 0, -0.08))
    parts.append(create_mesh_object("T_Belt", bm, mats["mat_dark_ink"], col, bevel_width=0.006))

    bm = bmesh.new()
    add_box(bm, size=(0.15, 0.08, 0.12), center=(0, 0.36, -0.08))
    parts.append(create_mesh_object("T_Buckle", bm, mats["mat_gold"], col, bevel_width=0.006))

    # Backpack CO2 air tank rig
    bm = bmesh.new()
    add_box(bm, size=(0.40, 0.22, 0.42), center=(0, -0.32, 0.10), rot=(-0.06, 0, 0))
    parts.append(create_mesh_object("T_Pack", bm, mats["mat_cardboard"], col, bevel_width=0.012))

    bm = bmesh.new()
    add_prism(bm, segments=7, radius1=0.085, radius2=0.085, depth=0.40, center=(-0.11, -0.44, 0.12))
    add_prism(bm, segments=7, radius1=0.085, radius2=0.085, depth=0.40, center=(0.11, -0.44, 0.12))
    parts.append(create_mesh_object("T_Tanks", bm, mats["mat_team_dark"], col, bevel_width=0.008))

    bm = bmesh.new()
    add_prism(bm, segments=6, radius1=0.065, radius2=0.045, depth=0.09, center=(-0.11, -0.44, 0.34))
    add_prism(bm, segments=6, radius1=0.065, radius2=0.045, depth=0.09, center=(0.11, -0.44, 0.34))
    parts.append(create_mesh_object("T_Valves", bm, mats["mat_gold"], col, bevel_width=0.004))

    torso = join_objects(parts, "Torso", parent=body_pivot)
    torso.location = (0, 0, 0)

    # Flag mount behind backpack
    create_empty("FlagMount", (0, -0.38, 0.42), parent=body_pivot, collection=col)

    # --- Head Pivot (oversized expressive origami head + paintball mask/goggles) ---
    head_pivot = create_empty("HeadPivot", (0, 0, 0.44), parent=body_pivot, collection=col)
    hparts = []
    # Cream folded origami head block (octagonal faceted cube-sphere)
    bm = bmesh.new()
    add_icosphere(bm, subdivisions=1, radius=0.33, scale=(1.04, 1.0, 0.96), center=(0, 0, 0.27))
    hparts.append(create_mesh_object("H_Face", bm, mats["mat_paper_cream"], col, bevel_width=0.012))

    # Folded helmet shell wrapping back & top of head
    bm = bmesh.new()
    add_prism(bm, segments=8, radius1=0.37, radius2=0.29, depth=0.32, center=(0, -0.04, 0.41), rot=(-0.12, 0, 0))
    hparts.append(create_mesh_object("H_Helmet", bm, mats["mat_team_primary"], col, bevel_width=0.014))

    # White folded helmet brim / sweatband
    bm = bmesh.new()
    add_prism(bm, segments=8, radius1=0.38, radius2=0.37, depth=0.07, center=(0, -0.01, 0.30), rot=(-0.08, 0, 0))
    hparts.append(create_mesh_object("H_Band", bm, mats["mat_paper_white"], col, bevel_width=0.006))

    # Stylish folded paintball goggles frame + glossy dark lens
    bm = bmesh.new()
    add_box(bm, size=(0.50, 0.14, 0.21), center=(0, 0.28, 0.29))
    hparts.append(create_mesh_object("H_GoggleFrame", bm, mats["mat_team_secondary"], col, bevel_width=0.014))

    bm = bmesh.new()
    add_box(bm, size=(0.42, 0.08, 0.14), center=(0, 0.34, 0.29))
    hparts.append(create_mesh_object("H_GoggleLens", bm, mats["mat_visor_glass"], col, bevel_width=0.008))

    # Lower folded paintball breath mask guard
    bm = bmesh.new()
    add_prism(bm, segments=6, radius1=0.24, radius2=0.17, depth=0.18, center=(0, 0.24, 0.11), rot=(0.24, 0, 0))
    hparts.append(create_mesh_object("H_Mask", bm, mats["mat_dark_ink"], col, bevel_width=0.008))

    head = join_objects(hparts, "Head", parent=head_pivot)
    head.location = (0, 0, 0)

    # --- 3 Distinct Role Headgear Crests (toggled per squad role in Godot!) ---
    # 1. Striker: Sharp Origami Folded Mohawk / Paper Crown Fin
    sparts = []
    bm = bmesh.new()
    add_box(bm, size=(0.08, 0.44, 0.24), center=(0, -0.02, 0.64), rot=(-0.20, 0, 0))
    sparts.append(create_mesh_object("CS_Fin", bm, mats["mat_gold"], col, bevel_width=0.008))
    bm = bmesh.new()
    add_box(bm, size=(0.12, 0.30, 0.14), center=(0, 0.06, 0.57), rot=(-0.10, 0, 0))
    sparts.append(create_mesh_object("CS_Base", bm, mats["mat_paper_white"], col, bevel_width=0.006))
    crest_striker = join_objects(sparts, "Crest_Striker", parent=head_pivot)
    crest_striker.location = (0, 0, 0)

    # 2. Support / Scout: Folded Paper Winged Cap
    scparts = []
    bm = bmesh.new()
    add_box(bm, size=(0.46, 0.26, 0.06), center=(0, 0.32, 0.42), rot=(0.18, 0, 0))
    scparts.append(create_mesh_object("CC_Brim", bm, mats["mat_team_secondary"], col, bevel_width=0.008))
    bm = bmesh.new()
    add_box(bm, size=(0.06, 0.24, 0.22), center=(-0.38, -0.06, 0.46), rot=(0.35, -0.30, -0.25))
    add_box(bm, size=(0.06, 0.24, 0.22), center=(0.38, -0.06, 0.46), rot=(0.35, 0.30, 0.25))
    scparts.append(create_mesh_object("CC_Wings", bm, mats["mat_paper_white"], col, bevel_width=0.006))
    crest_scout = join_objects(scparts, "Crest_Scout", parent=head_pivot)
    crest_scout.location = (0, 0, 0)

    # 3. Defender: Broad Layered Origami Fortress Crest + Side Guards
    dparts = []
    bm = bmesh.new()
    add_box(bm, size=(0.56, 0.16, 0.16), center=(0, 0.08, 0.59), rot=(0.15, 0, 0))
    dparts.append(create_mesh_object("CD_Shield", bm, mats["mat_team_dark"], col, bevel_width=0.010))
    bm = bmesh.new()
    add_box(bm, size=(0.18, 0.08, 0.18), center=(0, 0.16, 0.60), rot=(0.15, 0, 0))
    dparts.append(create_mesh_object("CD_Emblem", bm, mats["mat_gold"], col, bevel_width=0.006))
    crest_def = join_objects(dparts, "Crest_Defender", parent=head_pivot)
    crest_def.location = (0, 0, 0)

    # --- Left Arm Pivot ---
    left_arm_pivot = create_empty("LeftArmPivot", (-0.42, 0.05, 0.24), parent=body_pivot, collection=col)
    laparts = []
    bm = bmesh.new()
    add_prism(bm, segments=6, radius1=0.11, radius2=0.09, depth=0.38, center=(-0.03, 0.08, -0.14), rot=(0.45, 0.18, 0))
    laparts.append(create_mesh_object("LA_Sleeve", bm, mats["mat_team_primary"], col, bevel_width=0.008))
    bm = bmesh.new()
    add_icosphere(bm, subdivisions=1, radius=0.105, center=(-0.06, 0.22, -0.26))
    laparts.append(create_mesh_object("LA_Hand", bm, mats["mat_paper_cream"], col, bevel_width=0.006))
    left_arm = join_objects(laparts, "LeftArm", parent=left_arm_pivot)
    left_arm.location = (0, 0, 0)

    # --- Gun Pivot (Right Arm + Chunky Paper-Craft Paintball Marker!) ---
    gun_pivot = create_empty("GunPivot", (0.40, 0.14, 0.16), parent=body_pivot, collection=col)
    gparts = []
    # Right sleeve + mitten
    bm = bmesh.new()
    add_prism(bm, segments=6, radius1=0.11, radius2=0.09, depth=0.32, center=(0.02, 0.10, -0.06), rot=(1.15, -0.15, 0))
    gparts.append(create_mesh_object("RA_Sleeve", bm, mats["mat_team_primary"], col, bevel_width=0.008))
    bm = bmesh.new()
    add_icosphere(bm, subdivisions=1, radius=0.10, center=(0.0, 0.26, -0.08))
    gparts.append(create_mesh_object("RA_Hand", bm, mats["mat_paper_cream"], col, bevel_width=0.006))

    # Paintball Marker Receiver (charcoal folded cardstock body)
    bm = bmesh.new()
    add_box(bm, size=(0.15, 0.52, 0.18), center=(0.0, 0.42, 0.02))
    # Pistol grip
    add_box(bm, size=(0.11, 0.12, 0.20), center=(0.0, 0.24, -0.12), rot=(-0.25, 0, 0))
    gparts.append(create_mesh_object("G_Body", bm, mats["mat_dark_ink"], col, bevel_width=0.008))

    # Team-colored folded barrel shroud & long paintball barrel
    bm = bmesh.new()
    add_prism(bm, segments=6, radius1=0.065, radius2=0.055, depth=0.58, center=(0.0, 0.86, 0.04), rot=(math.pi * 0.5, 0, 0))
    gparts.append(create_mesh_object("G_Barrel", bm, mats["mat_team_primary"], col, bevel_width=0.006))

    # White paper barrel ring & golden muzzle tip
    bm = bmesh.new()
    add_prism(bm, segments=6, radius1=0.085, radius2=0.085, depth=0.08, center=(0.0, 0.72, 0.04), rot=(math.pi * 0.5, 0, 0))
    gparts.append(create_mesh_object("G_Ring", bm, mats["mat_paper_white"], col, bevel_width=0.004))

    bm = bmesh.new()
    add_prism(bm, segments=6, radius1=0.075, radius2=0.088, depth=0.10, center=(0.0, 1.16, 0.04), rot=(math.pi * 0.5, 0, 0))
    gparts.append(create_mesh_object("G_Nozzle", bm, mats["mat_gold"], col, bevel_width=0.004))

    # Iconic Top Paintball Hopper (angled drum filled with glossy paintballs!)
    bm = bmesh.new()
    add_prism(bm, segments=8, radius1=0.13, radius2=0.15, depth=0.28, center=(0.05, 0.48, 0.26), rot=(1.35, 0.0, -0.18))
    gparts.append(create_mesh_object("G_Hopper", bm, mats["mat_team_secondary"], col, bevel_width=0.010))

    bm = bmesh.new()
    add_icosphere(bm, subdivisions=1, radius=0.065, center=(0.05, 0.56, 0.34))
    add_icosphere(bm, subdivisions=1, radius=0.055, center=(0.09, 0.48, 0.36))
    add_icosphere(bm, subdivisions=1, radius=0.055, center=(0.01, 0.44, 0.35))
    gparts.append(create_mesh_object("G_Paintballs", bm, mats["mat_paint_glossy"], col))

    # Bottom CO2 grip tank
    bm = bmesh.new()
    add_prism(bm, segments=6, radius1=0.055, radius2=0.055, depth=0.26, center=(0.0, 0.08, -0.16), rot=(math.pi * 0.5, 0, 0))
    gparts.append(create_mesh_object("G_Tank", bm, mats["mat_gold"], col, bevel_width=0.004))

    gun = join_objects(gparts, "PaintballMarker", parent=gun_pivot)
    gun.location = (0, 0, 0)
    create_empty("MuzzlePoint", (0.0, 1.24, 0.04), parent=gun_pivot, collection=col)

    # --- Chunky Origami Feet (independently animated hop-walk!) ---
    for side, name in [(-0.20, "LeftFoot"), (0.20, "RightFoot")]:
        fp = []
        bm = bmesh.new()
        add_box(bm, size=(0.22, 0.34, 0.17), center=(0, 0.04, 0.12))
        fp.append(create_mesh_object(name + "_Top", bm, mats["mat_team_dark"], col, bevel_width=0.012))
        bm = bmesh.new()
        add_box(bm, size=(0.25, 0.38, 0.06), center=(0, 0.04, 0.03))
        fp.append(create_mesh_object(name + "_Sole", bm, mats["mat_paper_white"], col, bevel_width=0.006))
        foot = join_objects(fp, name, parent=root)
        foot.location = (side, 0, 0)

    export_collection_to_glb(col, os.path.join(MODELS_DIR, "fighter_papercraft.glb"))
    return root


# ---------------------------------------------------------------------------
# 2. FLAG BASE FORTRESS PEDESTAL
# ---------------------------------------------------------------------------
def build_flag_base(mats):
    col = make_collection("Asset_FlagBase")
    root = create_empty("FlagBaseRoot", (0, 0, 0), collection=col)
    parts = []

    # 3 stepped layered cardstock octagonal tiers with crisp white rims
    bm = bmesh.new()
    add_prism(bm, segments=8, radius1=2.05, radius2=1.98, depth=0.14, center=(0, 0, 0.07))
    parts.append(create_mesh_object("FB_Step1Rim", bm, mats["mat_paper_white"], col, bevel_width=0.015))

    bm = bmesh.new()
    add_prism(bm, segments=8, radius1=1.82, radius2=1.74, depth=0.18, center=(0, 0, 0.20))
    parts.append(create_mesh_object("FB_Step2Team", bm, mats["mat_team_primary"], col, bevel_width=0.015))

    bm = bmesh.new()
    add_prism(bm, segments=8, radius1=1.22, radius2=1.15, depth=0.18, center=(0, 0, 0.34))
    parts.append(create_mesh_object("FB_Step3Cream", bm, mats["mat_paper_cream"], col, bevel_width=0.014))

    # Central brass flag socket ring
    bm = bmesh.new()
    add_prism(bm, segments=8, radius1=0.38, radius2=0.32, depth=0.22, center=(0, 0, 0.48))
    parts.append(create_mesh_object("FB_Socket", bm, mats["mat_gold"], col, bevel_width=0.012))

    # Rear twin miniature folded paper fortress turrets framing the flag!
    for sx in (-1.35, 1.35):
        bm = bmesh.new()
        add_prism(bm, segments=6, radius1=0.40, radius2=0.34, depth=1.65, center=(sx, -1.05, 0.85))
        parts.append(create_mesh_object("FB_Tower", bm, mats["mat_cardboard"], col, bevel_width=0.015))

        bm = bmesh.new()
        add_prism(bm, segments=6, radius1=0.50, radius2=0.04, depth=0.72, center=(sx, -1.05, 1.98))
        parts.append(create_mesh_object("FB_Roof", bm, mats["mat_team_primary"], col, bevel_width=0.012))

        bm = bmesh.new()
        add_prism(bm, segments=6, radius1=0.44, radius2=0.44, depth=0.10, center=(sx, -1.05, 1.62))
        parts.append(create_mesh_object("FB_Trim", bm, mats["mat_paper_white"], col, bevel_width=0.008))

        bm = bmesh.new()
        add_icosphere(bm, subdivisions=1, radius=0.10, center=(sx, -1.05, 2.38))
        parts.append(create_mesh_object("FB_Finial", bm, mats["mat_gold"], col))

    # Low rear battlement paper wall linking the two turrets
    bm = bmesh.new()
    add_box(bm, size=(2.5, 0.28, 0.82), center=(0, -1.25, 0.46))
    for mx in (-0.85, -0.28, 0.28, 0.85):
        add_box(bm, size=(0.34, 0.30, 0.26), center=(mx, -1.25, 0.98))
    parts.append(create_mesh_object("FB_Wall", bm, mats["mat_team_secondary"], col, bevel_width=0.014))

    # Central folded paper shield emblem on rear battlement
    bm = bmesh.new()
    add_prism(bm, segments=6, radius1=0.34, radius2=0.30, depth=0.08, center=(0, -1.09, 0.56), rot=(math.pi * 0.5, 0, 0))
    parts.append(create_mesh_object("FB_CrestRim", bm, mats["mat_paper_white"], col, bevel_width=0.006))
    bm = bmesh.new()
    add_prism(bm, segments=6, radius1=0.24, radius2=0.20, depth=0.08, center=(0, -1.05, 0.56), rot=(math.pi * 0.5, 0, 0))
    parts.append(create_mesh_object("FB_CrestCore", bm, mats["mat_gold"], col, bevel_width=0.006))

    # Masking tape tabs securing the base
    bm = bmesh.new()
    add_box(bm, size=(0.75, 0.24, 0.04), center=(-1.85, 0.72, 0.08), rot=(0, 0, -0.55))
    add_box(bm, size=(0.75, 0.24, 0.04), center=(1.85, 0.72, 0.08), rot=(0, 0, 0.55))
    parts.append(create_mesh_object("FB_Tape", bm, mats["mat_tape"], col))

    base = join_objects(parts, "FlagBaseMesh", parent=root)
    base.location = (0, 0, 0)
    export_collection_to_glb(col, os.path.join(MODELS_DIR, "flag_base.glb"))
    return root


# ---------------------------------------------------------------------------
# 3. FLUTTERING CUT-PAPER FLAG (with dedicated UV-mapped cloth/paper pennant!)
# ---------------------------------------------------------------------------
def build_flag_entity(mats):
    col = make_collection("Asset_Flag")
    root = create_empty("FlagRoot", (0, 0, 0), collection=col)

    # Wooden craft dowel pole + golden origami star finial
    pole_parts = []
    bm = bmesh.new()
    add_prism(bm, segments=8, radius1=0.065, radius2=0.055, depth=2.95, center=(0, 0, 1.48))
    pole_parts.append(create_mesh_object("Pole_Wood", bm, mats["mat_wood_dowel"], col, bevel_width=0.004))

    bm = bmesh.new()
    add_prism(bm, segments=8, radius1=0.11, radius2=0.11, depth=0.10, center=(0, 0, 2.86))
    add_icosphere(bm, subdivisions=1, radius=0.19, scale=(1.0, 1.0, 1.25), center=(0, 0, 3.06))
    pole_parts.append(create_mesh_object("Pole_Finial", bm, mats["mat_gold"], col, bevel_width=0.008))

    pole = join_objects(pole_parts, "FlagPole", parent=root)
    pole.location = (0, 0, 0)

    # Multi-segment swallowtail cut-paper pennant (custom UV: u=0 at pole -> u=1 at tip!)
    nx, nz = 10, 4
    flag_len = 1.65
    flag_h = 0.92
    z_bot = 1.90
    bm = bmesh.new()
    grid_verts = []
    for ix in range(nx + 1):
        u = ix / nx
        row = []
        for iz in range(nz + 1):
            v = iz / nz
            # Taper slightly + swallowtail V-notch at the trailing edge
            taper = 1.0 - u * 0.14
            z = z_bot + flag_h * (0.5 + (v - 0.5) * taper)
            notch = 0.0
            if ix == nx:
                notch = -0.34 * (1.0 - abs(v - 0.5) * 2.0)
            x = 0.06 + u * flag_len + notch
            # Slight folded paper crease zigzag in Y
            y = math.sin(u * math.pi * 2.5) * 0.04
            row.append(bm.verts.new((x, y, z)))
        grid_verts.append(row)

    bm.verts.ensure_lookup_table()
    for ix in range(nx):
        for iz in range(nz):
            f = bm.faces.new((
                grid_verts[ix][iz],
                grid_verts[ix + 1][iz],
                grid_verts[ix + 1][iz + 1],
                grid_verts[ix][iz + 1],
            ))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("FlagPennant_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    for poly in mesh.polygons:
        poly.use_smooth = False

    uv_layer = mesh.uv_layers.new(name="UVMap")
    for poly in mesh.polygons:
        for loop_idx in poly.loop_indices:
            co = mesh.vertices[mesh.loops[loop_idx].vertex_index].co
            u = max(0.0, min(1.0, (co.x - 0.06) / flag_len))
            v = max(0.0, min(1.0, (co.z - z_bot) / flag_h))
            uv_layer.data[loop_idx].uv = (u, v)

    pennant = bpy.data.objects.new("FlagPennant", mesh)
    pennant.data.materials.append(mats["mat_team_primary"])
    col.objects.link(pennant)
    pennant.parent = root

    export_collection_to_glb(col, os.path.join(MODELS_DIR, "flag_entity.glb"))
    return root


# ---------------------------------------------------------------------------
# 4. CORRUGATED CARDBOARD TACTICAL COVER WALL (with standee gussets + tape!)
# ---------------------------------------------------------------------------
def build_cover_cardboard_wall(mats):
    col = make_collection("Asset_CardboardWall")
    parts = []

    # Main corrugated cardboard wall panel (3.6m wide x 1.38m high x 0.44m thick)
    bm = bmesh.new()
    add_box(bm, size=(3.55, 0.42, 1.36), center=(0, 0, 0.68))
    parts.append(create_mesh_object("CW_Main", bm, mats["mat_cardboard"], col, bevel_width=0.025))

    # Recessed dark kraft core rim along top edge (looks like thick corrugated cardboard cut!)
    bm = bmesh.new()
    add_box(bm, size=(3.48, 0.30, 0.06), center=(0, 0, 1.37))
    parts.append(create_mesh_object("CW_Core", bm, mats["mat_cardboard_dark"], col, bevel_width=0.008))

    # Crisp white paper-cut accent chevron band on front & back
    bm = bmesh.new()
    add_box(bm, size=(3.60, 0.47, 0.22), center=(0, 0, 0.94))
    parts.append(create_mesh_object("CW_Stripe", bm, mats["mat_paper_cream"], col, bevel_width=0.010))

    # Triangular cardboard standee support buttresses front & back
    for sx in (-1.18, 1.18):
        for sy, ry in [(-0.36, 0.25), (0.36, -0.25)]:
            bm = bmesh.new()
            add_box(bm, size=(0.18, 0.44, 0.78), center=(sx, sy, 0.36), rot=(ry, 0, 0))
            parts.append(create_mesh_object("CW_Buttress", bm, mats["mat_cardboard_dark"], col, bevel_width=0.012))

    # Diagonal masking tape strips taping the barricade to the diorama!
    bm = bmesh.new()
    add_box(bm, size=(0.56, 0.16, 0.04), center=(-1.55, 0.28, 0.03), rot=(0, 0, 0.42))
    add_box(bm, size=(0.56, 0.16, 0.04), center=(1.55, -0.28, 0.03), rot=(0, 0, 0.42))
    add_box(bm, size=(0.18, 0.50, 0.46), center=(-1.74, 0.0, 0.72), rot=(0.24, 0, 0))
    add_box(bm, size=(0.18, 0.50, 0.46), center=(1.74, 0.0, 0.72), rot=(-0.22, 0, 0))
    parts.append(create_mesh_object("CW_Tape", bm, mats["mat_tape"], col))

    wall = join_objects(parts, "CoverCardboardWall")
    export_collection_to_glb(col, os.path.join(MODELS_DIR, "cover_cardboard_wall.glb"))
    return wall


# ---------------------------------------------------------------------------
# 5. STACKED FOLDED PAPER CRATES CLUSTER
# ---------------------------------------------------------------------------
def build_cover_paper_crates(mats):
    col = make_collection("Asset_PaperCrates")
    parts = []

    # Large lower cardboard crate
    bm = bmesh.new()
    add_box(bm, size=(1.42, 1.32, 1.15), center=(-0.38, -0.10, 0.575), rot=(0, 0, 0.08))
    parts.append(create_mesh_object("CR_Box1", bm, mats["mat_cardboard"], col, bevel_width=0.025))

    # Medium side crate rotated playfully
    bm = bmesh.new()
    add_box(bm, size=(1.08, 1.05, 0.92), center=(0.82, 0.22, 0.46), rot=(0, 0, -0.22))
    parts.append(create_mesh_object("CR_Box2", bm, mats["mat_cardboard_dark"], col, bevel_width=0.022))

    # Top smaller cream cardstock box
    bm = bmesh.new()
    add_box(bm, size=(0.82, 0.78, 0.64), center=(-0.26, -0.06, 1.46), rot=(0, 0, -0.28))
    parts.append(create_mesh_object("CR_Box3", bm, mats["mat_paper_cream"], col, bevel_width=0.020))

    # Masking tape cross-seams on all boxes
    bm = bmesh.new()
    add_box(bm, size=(1.45, 0.22, 0.04), center=(-0.38, -0.10, 1.16), rot=(0, 0, 0.08))
    add_box(bm, size=(1.10, 0.20, 0.04), center=(0.82, 0.22, 0.93), rot=(0, 0, -0.22))
    add_box(bm, size=(0.84, 0.16, 0.04), center=(-0.26, -0.06, 1.79), rot=(0, 0, -0.28))
    parts.append(create_mesh_object("CR_Tape", bm, mats["mat_tape"], col))

    # Paper shipping labels & folded paint bucket on the side crate
    bm = bmesh.new()
    add_box(bm, size=(0.48, 0.04, 0.34), center=(-0.40, 0.56, 0.65), rot=(0, 0, 0.08))
    parts.append(create_mesh_object("CR_Label", bm, mats["mat_paper_white"], col))

    bm = bmesh.new()
    add_prism(bm, segments=8, radius1=0.22, radius2=0.25, depth=0.38, center=(0.86, 0.18, 1.11))
    parts.append(create_mesh_object("CR_Bucket", bm, mats["mat_gold"], col, bevel_width=0.008))

    crates = join_objects(parts, "CoverPaperCrates")
    export_collection_to_glb(col, os.path.join(MODELS_DIR, "cover_paper_crates.glb"))
    return crates


# ---------------------------------------------------------------------------
# 6. ORIGAMI FACETED ROCK CLUSTER
# ---------------------------------------------------------------------------
def build_cover_origami_rock(mats):
    col = make_collection("Asset_OrigamiRock")
    parts = []

    bm = bmesh.new()
    add_icosphere(bm, subdivisions=1, radius=1.05, scale=(1.18, 0.92, 0.85), center=(-0.18, 0.05, 0.62), rot=(0.15, 0.22, 0.40))
    parts.append(create_mesh_object("RK_Main", bm, mats["mat_rock_light"], col, bevel_width=0.015))

    bm = bmesh.new()
    add_icosphere(bm, subdivisions=1, radius=0.76, scale=(1.05, 0.95, 0.78), center=(0.82, -0.26, 0.44), rot=(-0.2, 0.1, -0.6))
    add_icosphere(bm, subdivisions=1, radius=0.58, scale=(1.1, 0.85, 0.68), center=(-0.85, -0.35, 0.34), rot=(0.3, -0.2, 0.8))
    parts.append(create_mesh_object("RK_Sub", bm, mats["mat_rock_dark"], col, bevel_width=0.012))

    # Crisp paper base mat trim + tiny folded paper grass blades
    bm = bmesh.new()
    add_prism(bm, segments=7, radius1=1.42, radius2=1.35, depth=0.07, center=(0.05, -0.10, 0.035))
    parts.append(create_mesh_object("RK_Base", bm, mats["mat_paper_white"], col))

    bm = bmesh.new()
    for gx, gy, rz in [(0.45, 0.68, 0.3), (-0.75, 0.55, -0.4), (1.15, 0.32, 0.9)]:
        add_prism(bm, segments=4, radius1=0.14, radius2=0.01, depth=0.45, center=(gx, gy, 0.22), rot=(0.18, 0.12, rz))
    parts.append(create_mesh_object("RK_Grass", bm, mats["mat_foliage_mid"], col))

    rock = join_objects(parts, "CoverOrigamiRock")
    export_collection_to_glb(col, os.path.join(MODELS_DIR, "cover_origami_rock.glb"))
    return rock


# ---------------------------------------------------------------------------
# 7. CENTER MONUMENT (Origami Compass Plinth + Rotating Paper Pinwheel!)
# ---------------------------------------------------------------------------
def build_center_monument(mats):
    col = make_collection("Asset_CenterMonument")
    root = create_empty("CenterMonumentRoot", (0, 0, 0), collection=col)

    # Static tiered origami pedestal (chest-high tactical center cover!)
    base_parts = []
    bm = bmesh.new()
    add_prism(bm, segments=8, radius1=1.95, radius2=1.82, depth=0.22, center=(0, 0, 0.11))
    base_parts.append(create_mesh_object("CM_Tier1", bm, mats["mat_paper_white"], col, bevel_width=0.018))

    bm = bmesh.new()
    add_prism(bm, segments=8, radius1=1.55, radius2=1.42, depth=0.42, center=(0, 0, 0.42))
    base_parts.append(create_mesh_object("CM_Tier2", bm, mats["mat_cardboard"], col, bevel_width=0.018))

    bm = bmesh.new()
    add_prism(bm, segments=8, radius1=1.12, radius2=0.92, depth=0.68, center=(0, 0, 0.96))
    base_parts.append(create_mesh_object("CM_Tier3", bm, mats["mat_paper_cream"], col, bevel_width=0.016))

    # 4 Golden origami compass points on the plinth
    bm = bmesh.new()
    for k in range(4):
        ang = k * math.pi * 0.5
        add_box(bm, size=(0.24, 0.56, 0.20), center=(math.cos(ang) * 1.45, math.sin(ang) * 1.45, 0.68), rot=(0, 0, ang + math.pi * 0.5))
    base_parts.append(create_mesh_object("CM_Compass", bm, mats["mat_gold"], col, bevel_width=0.010))

    # Craft dowel mast holding the paper pinwheel
    bm = bmesh.new()
    add_prism(bm, segments=8, radius1=0.11, radius2=0.08, depth=1.65, center=(0, 0, 1.92))
    base_parts.append(create_mesh_object("CM_Mast", bm, mats["mat_wood_dowel"], col, bevel_width=0.006))

    pedestal = join_objects(base_parts, "MonumentPedestal", parent=root)
    pedestal.location = (0, 0, 0)

    # Rotating Origami Paper Pinwheel (animated in Godot!)
    wheel_pivot = create_empty("PinwheelSpinner", (0, 0, 2.72), parent=root, collection=col)
    wparts = []
    bm = bmesh.new()
    add_icosphere(bm, subdivisions=1, radius=0.18, center=(0, 0, 0))
    wparts.append(create_mesh_object("PW_Hub", bm, mats["mat_gold"], col))

    # 4 Alternating folded origami pinwheel blades!
    blade_mats = [mats["mat_team_primary"], mats["mat_paper_cream"], mats["mat_foliage_light"], mats["mat_gold"]]
    for k in range(4):
        ang = k * math.pi * 0.5
        bm = bmesh.new()
        add_box(bm, size=(0.86, 0.42, 0.05), center=(0.48, 0.14, 0.0), rot=(0.34, 0.0, 0.0))
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Euler((0, 0, ang), 'XYZ').to_matrix())
        wparts.append(create_mesh_object(f"PW_Blade{k}", bm, blade_mats[k], col, bevel_width=0.008))

    wheel = join_objects(wparts, "PinwheelBlades", parent=wheel_pivot)
    wheel.location = (0, 0, 0)

    export_collection_to_glb(col, os.path.join(MODELS_DIR, "center_monument.glb"))
    return root


# ---------------------------------------------------------------------------
# 8. LAYERED ORIGAMI PINE TREE (Pop-up Standee Style!)
# ---------------------------------------------------------------------------
def build_origami_tree(mats):
    col = make_collection("Asset_OrigamiTree")
    parts = []

    # Cardstock cross-stand base (signature tabletop miniature detail!)
    bm = bmesh.new()
    add_box(bm, size=(1.15, 0.14, 0.12), center=(0, 0, 0.06))
    add_box(bm, size=(0.14, 1.15, 0.12), center=(0, 0, 0.06))
    parts.append(create_mesh_object("TR_Stand", bm, mats["mat_paper_white"], col, bevel_width=0.006))

    # Folded hexagonal kraft trunk
    bm = bmesh.new()
    add_prism(bm, segments=6, radius1=0.24, radius2=0.17, depth=0.95, center=(0, 0, 0.52))
    parts.append(create_mesh_object("TR_Trunk", bm, mats["mat_cardboard_dark"], col, bevel_width=0.010))

    # 4 stacked pleated origami foliage cones alternating green paper tones!
    tiers = [
        (1.08, 1.18, 0.96, 0.00, mats["mat_foliage_dark"]),
        (1.66, 0.96, 0.88, 0.28, mats["mat_foliage_mid"]),
        (2.18, 0.74, 0.78, 0.56, mats["mat_foliage_light"]),
        (2.62, 0.48, 0.68, 0.84, mats["mat_foliage_mid"]),
    ]
    for idx, (cz, rad, h, rot_z, mat) in enumerate(tiers):
        bm = bmesh.new()
        add_prism(bm, segments=7, radius1=rad, radius2=0.04, depth=h, center=(0, 0, cz), rot=(0, 0, rot_z))
        parts.append(create_mesh_object(f"TR_Cone{idx}", bm, mat, col, bevel_width=0.014))

    tree = join_objects(parts, "OrigamiTree")
    export_collection_to_glb(col, os.path.join(MODELS_DIR, "prop_origami_tree.glb"))
    return tree


# ---------------------------------------------------------------------------
# 9. LAYERED DIE-CUT PAPER BUSH WITH ORIGAMI BLOSSOMS
# ---------------------------------------------------------------------------
def build_paper_bush(mats):
    col = make_collection("Asset_PaperBush")
    parts = []

    bm = bmesh.new()
    add_icosphere(bm, subdivisions=1, radius=0.68, scale=(1.15, 0.95, 0.72), center=(0, 0, 0.42))
    parts.append(create_mesh_object("PB_Core", bm, mats["mat_foliage_mid"], col, bevel_width=0.012))

    bm = bmesh.new()
    add_icosphere(bm, subdivisions=1, radius=0.46, scale=(1.0, 1.0, 0.78), center=(-0.48, 0.14, 0.30))
    add_icosphere(bm, subdivisions=1, radius=0.44, scale=(1.0, 1.0, 0.75), center=(0.46, -0.18, 0.28))
    parts.append(create_mesh_object("PB_Sides", bm, mats["mat_foliage_light"], col, bevel_width=0.010))

    # Paper-cut marigold flowers
    bm = bmesh.new()
    for fx, fy, fz in [(0.18, 0.42, 0.62), (-0.36, 0.28, 0.52), (0.42, -0.26, 0.50), (-0.08, -0.34, 0.66)]:
        add_prism(bm, segments=5, radius1=0.12, radius2=0.08, depth=0.06, center=(fx, fy, fz), rot=(0.4, 0.3, fx * 2.0))
    parts.append(create_mesh_object("PB_Flowers", bm, mats["mat_flower_accent"], col))

    bush = join_objects(parts, "PaperBush")
    export_collection_to_glb(col, os.path.join(MODELS_DIR, "prop_paper_bush.glb"))
    return bush


# ---------------------------------------------------------------------------
# 10. PERIMETER PAPER-CRAFT FENCE SECTION (4.0m wide)
# ---------------------------------------------------------------------------
def build_fence_section(mats):
    col = make_collection("Asset_FenceSection")
    parts = []

    # 3 wooden dowel fence posts
    bm = bmesh.new()
    for px in (-1.85, 0.0, 1.85):
        add_prism(bm, segments=6, radius1=0.12, radius2=0.10, depth=1.18, center=(px, 0, 0.59))
    parts.append(create_mesh_object("FN_Posts", bm, mats["mat_wood_dowel"], col, bevel_width=0.008))

    # Double cream cardstock horizontal rails
    bm = bmesh.new()
    add_box(bm, size=(3.95, 0.10, 0.18), center=(0, 0.08, 0.36))
    add_box(bm, size=(3.95, 0.10, 0.18), center=(0, 0.08, 0.80))
    parts.append(create_mesh_object("FN_Rails", bm, mats["mat_paper_cream"], col, bevel_width=0.008))

    # Folded cardboard picket slats along front
    bm = bmesh.new()
    for i in range(9):
        px = -1.6 + i * 0.40
        add_box(bm, size=(0.24, 0.08, 0.92), center=(px, 0.14, 0.50))
    parts.append(create_mesh_object("FN_Pickets", bm, mats["mat_cardboard"], col, bevel_width=0.008))

    # Golden paper brad caps on posts
    bm = bmesh.new()
    for px in (-1.85, 0.0, 1.85):
        add_prism(bm, segments=6, radius1=0.14, radius2=0.12, depth=0.07, center=(px, 0, 1.20))
    parts.append(create_mesh_object("FN_Caps", bm, mats["mat_gold"], col))

    fence = join_objects(parts, "FenceSection")
    export_collection_to_glb(col, os.path.join(MODELS_DIR, "prop_fence_section.glb"))
    return fence


# ---------------------------------------------------------------------------
# 11. DIORAMA CARDBOARD TRAY RIM (Frames the 42m x 28m playable arena!)
# ---------------------------------------------------------------------------
def build_diorama_tray(mats):
    col = make_collection("Asset_DioramaTray")
    parts = []

    half_w, half_d = 21.6, 14.6
    rim_t = 1.15
    rim_h = 0.92

    # Thick corrugated cardboard box tray surrounding the arena slab
    bm = bmesh.new()
    # Bottom solid base slab (sits below Y=0 ground plane)
    add_box(bm, size=(half_w * 2 + rim_t * 2, half_d * 2 + rim_t * 2, 0.70), center=(0, 0, -0.37))
    # 4 outer raised diorama cardboard tray lips
    add_box(bm, size=(half_w * 2 + rim_t * 2, rim_t, rim_h), center=(0, half_d + rim_t * 0.5, -0.18))
    add_box(bm, size=(half_w * 2 + rim_t * 2, rim_t, rim_h), center=(0, -half_d - rim_t * 0.5, -0.18))
    add_box(bm, size=(rim_t, half_d * 2, rim_h), center=(-half_w - rim_t * 0.5, 0, -0.18))
    add_box(bm, size=(rim_t, half_d * 2, rim_h), center=(half_w + rim_t * 0.5, 0, -0.18))
    parts.append(create_mesh_object("DT_Cardboard", bm, mats["mat_cardboard"], col, bevel_width=0.04))

    # Crisp layered white cardstock top edge trim around the whole tray
    bm = bmesh.new()
    add_box(bm, size=(half_w * 2 + rim_t * 2 + 0.1, rim_t + 0.1, 0.12), center=(0, half_d + rim_t * 0.5, 0.30))
    add_box(bm, size=(half_w * 2 + rim_t * 2 + 0.1, rim_t + 0.1, 0.12), center=(0, -half_d - rim_t * 0.5, 0.30))
    add_box(bm, size=(rim_t + 0.1, half_d * 2, 0.12), center=(-half_w - rim_t * 0.5, 0, 0.30))
    add_box(bm, size=(rim_t + 0.1, half_d * 2, 0.12), center=(half_w + rim_t * 0.5, 0, 0.30))
    parts.append(create_mesh_object("DT_WhiteRim", bm, mats["mat_paper_white"], col, bevel_width=0.02))

    # Oversized decorative brass corner paper brads!
    bm = bmesh.new()
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_prism(
                bm,
                segments=8,
                radius1=0.58,
                radius2=0.52,
                depth=0.20,
                center=(sx * (half_w + rim_t * 0.5), sy * (half_d + rim_t * 0.5), 0.40),
            )
    parts.append(create_mesh_object("DT_Brads", bm, mats["mat_gold"], col, bevel_width=0.02))

    # Hand-applied masking tape reinforcement strips near tray outer corners & midpoints
    bm = bmesh.new()
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_box(
                bm,
                size=(2.4, 0.55, 0.08),
                center=(sx * (half_w - 2.6), sy * (half_d + rim_t * 0.5), 0.37),
                rot=(0, 0, sx * sy * 0.14),
            )
            add_box(
                bm,
                size=(0.55, 2.2, 0.08),
                center=(sx * (half_w + rim_t * 0.5), sy * (half_d - 2.4), 0.37),
                rot=(0, 0, -sx * sy * 0.12),
            )
    parts.append(create_mesh_object("DT_CornerTape", bm, mats["mat_tape"], col))

    tray = join_objects(parts, "DioramaTray")
    export_collection_to_glb(col, os.path.join(MODELS_DIR, "diorama_tray.glb"))
    return tray


# ---------------------------------------------------------------------------
# 12. GIANT HEXAGONAL YELLOW WOODEN CRAFT PENCIL (Tabletop Studio Scale Prop!)
# ---------------------------------------------------------------------------
def build_craft_pencil(mats):
    col = make_collection("Asset_CraftPencil")
    parts = []

    # Rotated so local +Z aligns along +X and flat hex side sits flush on Z=0
    rot_x = (math.pi * 0.5, 0.0, math.pi * 0.5)
    r_hex = 0.64
    cz = r_hex * math.cos(math.pi / 6.0)  # ~0.554m so flat hex face rests on craft desk

    # Hexagonal yellow lacquered pencil shaft
    bm = bmesh.new()
    add_prism(bm, segments=6, radius1=r_hex, radius2=r_hex, depth=9.4, center=(0.2, 0.0, cz), rot=rot_x)
    parts.append(create_mesh_object("PN_Shaft", bm, mats["mat_pencil_yellow"], col, bevel_width=0.018))

    # Crimped metallic brass ferrule + 3 raised crimp rings
    bm = bmesh.new()
    add_prism(bm, segments=12, radius1=0.635, radius2=0.635, depth=1.55, center=(-5.25, 0.0, cz), rot=rot_x)
    for cx_ring in (-5.78, -5.25, -4.72):
        add_prism(bm, segments=12, radius1=0.675, radius2=0.675, depth=0.11, center=(cx_ring, 0.0, cz), rot=rot_x)
    parts.append(create_mesh_object("PN_Ferrule", bm, mats["mat_pencil_ferrule"], col, bevel_width=0.008))

    # Twin dark-ink painted band stripes on the brass ferrule
    bm = bmesh.new()
    for cx_stripe in (-5.52, -4.98):
        add_prism(bm, segments=12, radius1=0.652, radius2=0.652, depth=0.10, center=(cx_stripe, 0.0, cz), rot=rot_x)
    parts.append(create_mesh_object("PN_FerruleBands", bm, mats["mat_dark_ink"], col))

    # Pink rubber eraser cap (faceted cylindrical stub + beveled rounded dome end)
    bm = bmesh.new()
    add_prism(bm, segments=10, radius1=0.585, radius2=0.585, depth=1.18, center=(-6.58, 0.0, cz), rot=rot_x)
    add_prism(bm, segments=10, radius1=0.44, radius2=0.585, depth=0.26, center=(-7.28, 0.0, cz), rot=rot_x)
    parts.append(create_mesh_object("PN_Eraser", bm, mats["mat_pencil_pink"], col, bevel_width=0.018))

    # Sharpened cedar wood cone tapering cleanly from hex shaft to graphite tip
    bm = bmesh.new()
    add_prism(bm, segments=6, radius1=0.63, radius2=0.20, depth=1.95, center=(5.85, 0.0, cz), rot=rot_x)
    parts.append(create_mesh_object("PN_WoodCone", bm, mats["mat_pencil_wood"], col, bevel_width=0.010))

    # Dark graphite lead tip
    bm = bmesh.new()
    add_prism(bm, segments=6, radius1=0.20, radius2=0.025, depth=0.88, center=(7.24, 0.0, cz), rot=rot_x)
    parts.append(create_mesh_object("PN_LeadTip", bm, mats["mat_dark_ink"], col))

    pencil = join_objects(parts, "CraftPencil")
    export_collection_to_glb(col, os.path.join(MODELS_DIR, "prop_craft_pencil.glb"))
    return pencil


# ---------------------------------------------------------------------------
# 13. GIANT MASKING TAPE ROLL (Hollow Core + Peeled Loose Tape Tail!)
# ---------------------------------------------------------------------------
def _add_hollow_ring(bm, segments: int, r_inner: float, r_outer: float, z_bot: float, z_top: float):
    inner_bot = []
    inner_top = []
    outer_bot = []
    outer_top = []
    for i in range(segments):
        a = 2.0 * math.pi * i / segments
        ca, sa = math.cos(a), math.sin(a)
        inner_bot.append(bm.verts.new((ca * r_inner, sa * r_inner, z_bot)))
        inner_top.append(bm.verts.new((ca * r_inner, sa * r_inner, z_top)))
        outer_bot.append(bm.verts.new((ca * r_outer, sa * r_outer, z_bot)))
        outer_top.append(bm.verts.new((ca * r_outer, sa * r_outer, z_top)))
    bm.verts.ensure_lookup_table()
    for i in range(segments):
        j = (i + 1) % segments
        # Outer cylindrical wall
        bm.faces.new((outer_bot[i], outer_bot[j], outer_top[j], outer_top[i]))
        # Inner hollow wall
        bm.faces.new((inner_bot[j], inner_bot[i], inner_top[i], inner_top[j]))
        # Top ring cap
        bm.faces.new((inner_top[i], outer_top[i], outer_top[j], inner_top[j]))
        # Bottom ring cap
        bm.faces.new((inner_bot[j], outer_bot[j], outer_bot[i], inner_bot[i]))


def build_tape_roll(mats):
    col = make_collection("Asset_TapeRoll")
    parts = []

    segs = 20
    # Inner corrugated kraft cardboard tube core
    bm = bmesh.new()
    _add_hollow_ring(bm, segs, r_inner=1.74, r_outer=1.96, z_bot=0.0, z_top=1.82)
    parts.append(create_mesh_object("TR_CardboardCore", bm, mats["mat_cardboard_dark"], col, bevel_width=0.015))

    # Crisp white paper inner brand-label liner inside the hollow cardboard ring
    bm = bmesh.new()
    _add_hollow_ring(bm, segs, r_inner=1.71, r_outer=1.745, z_bot=0.34, z_top=1.48)
    parts.append(create_mesh_object("TR_InnerLabel", bm, mats["mat_paper_white"], col))

    # Main creamy masking tape roll body
    bm = bmesh.new()
    _add_hollow_ring(bm, segs, r_inner=1.96, r_outer=2.76, z_bot=0.02, z_top=1.80)
    # Playful peeled-out loose masking tape tab sticking off the tangent edge!
    add_box(bm, size=(1.55, 0.08, 1.72), center=(2.95, 1.05, 0.91), rot=(0.0, 0.0, 0.52))
    add_box(bm, size=(0.75, 0.07, 1.72), center=(3.78, 1.38, 0.91), rot=(0.0, 0.0, 0.16))
    parts.append(create_mesh_object("TR_TapeBody", bm, mats["mat_tape"], col, bevel_width=0.014))

    # Subtle layered cream paper ring step on top edge of tape roll
    bm = bmesh.new()
    _add_hollow_ring(bm, segs, r_inner=2.16, r_outer=2.56, z_bot=1.80, z_top=1.84)
    parts.append(create_mesh_object("TR_TopLayer", bm, mats["mat_paper_cream"], col))

    roll = join_objects(parts, "TapeRoll")
    export_collection_to_glb(col, os.path.join(MODELS_DIR, "prop_tape_roll.glb"))
    return roll


# ---------------------------------------------------------------------------
# 14. FESTIVE PAPER BUNTING BANNER (Curved Twine + Coral/Cobalt/Gold/Cream Pennants)
# ---------------------------------------------------------------------------
def build_bunting_banner(mats):
    col = make_collection("Asset_BuntingBanner")
    parts = []

    half_span = 4.6
    post_h = 3.35

    # Twin slim craft dowel posts framing the bunting garland
    bm = bmesh.new()
    for sx in (-half_span, half_span):
        add_prism(bm, segments=6, radius1=0.09, radius2=0.075, depth=post_h, center=(sx, 0.0, post_h * 0.5))
    parts.append(create_mesh_object("BN_Posts", bm, mats["mat_wood_dowel"], col, bevel_width=0.006))

    # Golden brass brad finials capping both dowel posts
    bm = bmesh.new()
    for sx in (-half_span, half_span):
        add_icosphere(bm, subdivisions=1, radius=0.14, center=(sx, 0.0, post_h + 0.07))
    parts.append(create_mesh_object("BN_Finials", bm, mats["mat_gold"], col))

    # Small masking tape base tabs holding posts to the diorama tray edge
    bm = bmesh.new()
    for sx in (-half_span, half_span):
        add_box(bm, size=(0.56, 0.22, 0.04), center=(sx, 0.0, 0.04), rot=(0, 0, 0.45))
        add_box(bm, size=(0.56, 0.22, 0.04), center=(sx, 0.0, 0.05), rot=(0, 0, -0.45))
    parts.append(create_mesh_object("BN_PostTape", bm, mats["mat_tape"], col))

    # Catenary twine string sagging gracefully between posts
    def catenary_z(t: float) -> float:
        u = 2.0 * t - 1.0  # -1..1
        return 3.16 - 0.94 * (1.0 - u * u)

    n_segs = 14
    bm = bmesh.new()
    for i in range(n_segs):
        t0 = i / n_segs
        t1 = (i + 1) / n_segs
        x0 = -half_span + t0 * (2.0 * half_span)
        x1 = -half_span + t1 * (2.0 * half_span)
        z0 = catenary_z(t0)
        z1 = catenary_z(t1)
        mx = 0.5 * (x0 + x1)
        mz = 0.5 * (z0 + z1)
        seg_len = math.hypot(x1 - x0, z1 - z0) + 0.04
        slope_ang = math.atan2(z1 - z0, x1 - x0)
        # Prism along Z rotated into XZ plane along segment direction
        add_prism(
            bm,
            segments=5,
            radius1=0.032,
            radius2=0.032,
            depth=seg_len,
            center=(mx, 0.0, mz),
            rot=(0.0, math.pi * 0.5 - slope_ang, 0.0),
        )
    parts.append(create_mesh_object("BN_Twine", bm, mats["mat_bunting_string"], col))

    # 9 festive triangular die-cut paper pennant flags hanging along the curve!
    pennant_mats = [
        mats["mat_bunting_coral"],
        mats["mat_paper_cream"],
        mats["mat_bunting_cobalt"],
        mats["mat_gold"],
        mats["mat_bunting_coral"],
        mats["mat_paper_cream"],
        mats["mat_bunting_cobalt"],
        mats["mat_gold"],
        mats["mat_bunting_coral"],
    ]
    n_flags = len(pennant_mats)
    seam_bm = bmesh.new()
    for idx in range(n_flags):
        t = 0.09 + 0.82 * (idx / (n_flags - 1))
        fx = -half_span + t * (2.0 * half_span)
        fz = catenary_z(t)
        # Tangent slope along curve
        dt = 0.01
        dz_dx = (catenary_z(min(1.0, t + dt)) - catenary_z(max(0.0, t - dt))) / (2.0 * dt * 2.0 * half_span)
        tilt_y = -math.atan(dz_dx) * 0.85
        flutter_x = 0.14 if (idx % 2 == 0) else -0.14

        # Build crisp 3D triangular folded pennant prism (front & back faces + thin cardstock edge)
        bm = bmesh.new()
        w_half = 0.38
        drop = 0.78
        thick = 0.022
        v_fl = bm.verts.new((-w_half, thick, 0.0))
        v_fr = bm.verts.new((w_half, thick, 0.0))
        v_fb = bm.verts.new((0.0, thick * 0.6, -drop))
        v_bl = bm.verts.new((-w_half, -thick, 0.0))
        v_br = bm.verts.new((w_half, -thick, 0.0))
        v_bb = bm.verts.new((0.0, -thick * 0.6, -drop))
        bm.faces.new((v_fl, v_fb, v_fr))
        bm.faces.new((v_br, v_bb, v_bl))
        bm.faces.new((v_fl, v_fr, v_br, v_bl))
        bm.faces.new((v_fr, v_fb, v_bb, v_br))
        bm.faces.new((v_fb, v_fl, v_bl, v_bb))

        xf = Matrix.Translation((fx, 0.0, fz - 0.02)) @ Euler((flutter_x, tilt_y, 0.0), 'XYZ').to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=xf, verts=bm.verts)
        parts.append(create_mesh_object(f"BN_Flag_{idx}", bm, pennant_mats[idx], col))

        # Crisp white top fold seam where each flag folds over the string
        add_box(seam_bm, size=(0.78, 0.075, 0.085), center=(fx, 0.0, fz), rot=(flutter_x, tilt_y, 0.0))

    parts.append(create_mesh_object("BN_Seams", seam_bm, mats["mat_paper_white"], col))

    bunting = join_objects(parts, "BuntingBanner")
    export_collection_to_glb(col, os.path.join(MODELS_DIR, "prop_bunting_banner.glb"))
    return bunting


# ---------------------------------------------------------------------------
# 15. FACETED ORIGAMI 3D POWER-UP STAR (Uses mat_gold + mat_paper_white!)
# ---------------------------------------------------------------------------
def build_powerup_star(mats):
    col = make_collection("Asset_PowerupStar")
    parts = []

    # Crisp 3D 5-pointed origami star crystal standing upright in XZ plane, centered at origin!
    bm = bmesh.new()
    r_outer = 0.56
    r_inner = 0.25
    depth_y = 0.23
    v_front = bm.verts.new((0.0, depth_y, 0.0))
    v_back = bm.verts.new((0.0, -depth_y, 0.0))
    ring = []
    for k in range(10):
        ang = math.pi * 0.5 + k * (2.0 * math.pi / 10.0)
        rad = r_outer if (k % 2 == 0) else r_inner
        ring.append(bm.verts.new((math.cos(ang) * rad, 0.0, math.sin(ang) * rad)))
    bm.verts.ensure_lookup_table()
    for k in range(10):
        nk = (k + 1) % 10
        bm.faces.new((v_front, ring[k], ring[nk]))
        bm.faces.new((v_back, ring[nk], ring[k]))
    parts.append(create_mesh_object("PU_StarCore", bm, mats["mat_gold"], col, bevel_width=0.010))

    # Die-cut white origami accent halo ring + miniature inner paper diamond bosses
    bm = bmesh.new()
    # Thin tilted faceted origami orbit ring around the star
    n_ring = 10
    r_halo_in = 0.62
    r_halo_out = 0.70
    ring_xf = Euler((0.36, 0.24, 0.0), 'XYZ').to_matrix().to_4x4()
    _add_hollow_ring(bm, n_ring, r_inner=r_halo_in, r_outer=r_halo_out, z_bot=-0.032, z_top=0.032)
    bmesh.ops.transform(bm, matrix=ring_xf, verts=bm.verts)
    # Crisp white paper center diamond gems on front & back apexes
    add_icosphere(bm, subdivisions=1, radius=0.11, scale=(1.0, 0.55, 1.0), center=(0.0, depth_y * 0.92, 0.0))
    add_icosphere(bm, subdivisions=1, radius=0.11, scale=(1.0, 0.55, 1.0), center=(0.0, -depth_y * 0.92, 0.0))
    parts.append(create_mesh_object("PU_WhiteHalo", bm, mats["mat_paper_white"], col, bevel_width=0.005))

    star = join_objects(parts, "PowerupStar")
    export_collection_to_glb(col, os.path.join(MODELS_DIR, "prop_powerup_star.glb"))
    return star


def main():
    clear_scene()
    os.makedirs(MODELS_DIR, exist_ok=True)
    mats = init_palette_materials()

    # Build & export every single asset cleanly at origin, then space them out for the master .blend showcase!
    builders = [
        (build_fighter, (0, 0, 0)),
        (build_flag_base, (5, 0, 0)),
        (build_flag_entity, (10, 0, 0)),
        (build_cover_cardboard_wall, (15, 0, 0)),
        (build_cover_paper_crates, (20, 0, 0)),
        (build_cover_origami_rock, (25, 0, 0)),
        (build_center_monument, (31, 0, 0)),
        (build_origami_tree, (36, 0, 0)),
        (build_paper_bush, (40, 0, 0)),
        (build_fence_section, (45, 0, 0)),
        (build_diorama_tray, (0, -24, 0)),
        (build_craft_pencil, (18, 12, 0)),
        (build_tape_roll, (34, 12, 0)),
        (build_bunting_banner, (48, 12, 0)),
        (build_powerup_star, (5, 10, 1.0)),
    ]

    for fn, showcase_pos in builders:
        obj = fn(mats)
        if obj is not None:
            obj.location = showcase_pos

    blend_path = os.path.join(SCRIPT_DIR, "papercraft_assets.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    print(f"Saved master Blender library: {blend_path}")


if __name__ == "__main__":
    main()
