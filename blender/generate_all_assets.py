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
    add_tube_segment,
    add_pleated_cone,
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

    # --- Torso (folded origami pleated tunic + collar + epaulets + scarf + belt + CO2 rig) ---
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

    # Crisp folded shoulder epaulets (layered mat_paper_white base + mat_team_secondary chevron + gold brad!)
    bm_ep_w = bmesh.new()
    bm_ep_s = bmesh.new()
    bm_ep_g = bmesh.new()
    for side in (-1.0, 1.0):
        # Lower folded white cardstock epaulet wing
        add_box(
            bm_ep_w,
            size=(0.25, 0.28, 0.052),
            center=(side * 0.37, 0.01, 0.34),
            rot=(0.04, side * 0.26, side * -0.06),
        )
        # Stepped outer lip fold
        add_box(
            bm_ep_w,
            size=(0.06, 0.26, 0.085),
            center=(side * 0.48, 0.01, 0.295),
            rot=(0.04, side * 0.32, side * -0.06),
        )
        # Upper team-secondary origami epaulet plate
        add_box(
            bm_ep_s,
            size=(0.19, 0.21, 0.046),
            center=(side * 0.365, 0.01, 0.376),
            rot=(0.04, side * 0.26, side * -0.06),
        )
        # Brass paper brad pinning each epaulet near the collar
        add_prism(
            bm_ep_g,
            segments=6,
            radius1=0.036,
            radius2=0.030,
            depth=0.032,
            center=(side * 0.29, 0.02, 0.415),
            rot=(0.04, side * 0.22, 0.0),
        )
    parts.append(create_mesh_object("T_EpauletsWhite", bm_ep_w, mats["mat_paper_white"], col, bevel_width=0.007))
    parts.append(create_mesh_object("T_EpauletsTeam", bm_ep_s, mats["mat_team_secondary"], col, bevel_width=0.006))
    parts.append(create_mesh_object("T_EpauletBrads", bm_ep_g, mats["mat_gold"], col, bevel_width=0.003))

    # Folded origami scarf / cape tab draped behind the collar (cleanly framing upper backpack)
    bm_sc_main = bmesh.new()
    bm_sc_trim = bmesh.new()
    # Folded neckerchief band wrapping upper collar
    add_prism(bm_sc_main, segments=8, radius1=0.355, radius2=0.335, depth=0.068, center=(0, -0.02, 0.395), rot=(-0.06, 0, 0))
    # Rear folded origami cape/scarf tail split into twin fluttering paper tabs (clears FlagMount at y=-0.38, z=0.42)
    for side, z_off, yaw in [(-1.0, 0.0, 0.16), (1.0, -0.03, -0.22)]:
        add_box(
            bm_sc_main,
            size=(0.18, 0.055, 0.26),
            center=(side * 0.16, -0.36, 0.29 + z_off),
            rot=(-0.48, side * 0.12, yaw),
        )
        # Crisp white paper hem fold at bottom of each scarf tab
        add_box(
            bm_sc_trim,
            size=(0.195, 0.062, 0.048),
            center=(side * 0.18, -0.435, 0.175 + z_off),
            rot=(-0.56, side * 0.12, yaw),
        )
    parts.append(create_mesh_object("T_ScarfMain", bm_sc_main, mats["mat_team_secondary"], col, bevel_width=0.007))
    parts.append(create_mesh_object("T_ScarfTrim", bm_sc_trim, mats["mat_paper_white"], col, bevel_width=0.005))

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
    # Crossbar manifold joining twin CO2 tank valves
    add_tube_segment(bm, (-0.11, -0.44, 0.34), (0.11, -0.44, 0.34), radius1=0.026, segments=6)
    parts.append(create_mesh_object("T_Valves", bm, mats["mat_gold"], col, bevel_width=0.004))

    # Coiled/angled air-hose connecting right CO2 backpack tank to paintball marker!
    hose_pts = [
        (0.11, -0.44, -0.07),
        (0.24, -0.43, -0.14),
        (0.38, -0.34, -0.15),
        (0.45, -0.18, -0.11),
        (0.45, -0.02, -0.05),
        (0.41,  0.11, -0.01),
    ]
    bm_hose = bmesh.new()
    for i in range(len(hose_pts) - 1):
        add_tube_segment(bm_hose, hose_pts[i], hose_pts[i + 1], radius1=0.030, segments=6)
    parts.append(create_mesh_object("T_AirHose", bm_hose, mats["mat_dark_ink"], col, bevel_width=0.003))

    # Coiled ribbed brass hose collars & coupler rings along the air-hose
    bm_rings = bmesh.new()
    for i in range(len(hose_pts) - 1):
        p0 = Vector(hose_pts[i])
        p1 = Vector(hose_pts[i + 1])
        for frac in (0.30, 0.70):
            c = p0.lerp(p1, frac)
            d = (p1 - p0).normalized()
            add_tube_segment(bm_rings, c - d * 0.014, c + d * 0.014, radius1=0.041, segments=6)
    parts.append(create_mesh_object("T_AirHoseCoils", bm_rings, mats["mat_gold"], col, bevel_width=0.002))

    torso = join_objects(parts, "Torso", parent=body_pivot)
    torso.location = (0, 0, 0)

    # Flag mount behind backpack
    create_empty("FlagMount", (0, -0.38, 0.42), parent=body_pivot, collection=col)

    # --- Head Pivot (oversized expressive origami head + recessed visor bevel goggles) ---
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

    # Recessed Paintball Visor: outer team-secondary housing + stepped crisp white bevel frame + recessed glossy lens!
    bm = bmesh.new()
    # Outer goggle chassis shell (hollowed front silhouette created by recessed framing bars)
    add_box(bm, size=(0.54, 0.14, 0.24), center=(0, 0.255, 0.29))
    hparts.append(create_mesh_object("H_GoggleFrame", bm, mats["mat_team_secondary"], col, bevel_width=0.014))

    # Crisp recessed white paper bevel bezel framing the visor lens (top, bottom, left, right + nose bridge!)
    bm = bmesh.new()
    add_box(bm, size=(0.50, 0.085, 0.044), center=(0, 0.335, 0.382))     # Top visor brow lip
    add_box(bm, size=(0.48, 0.075, 0.040), center=(0, 0.332, 0.198))     # Bottom visor cheek lip
    add_box(bm, size=(0.055, 0.085, 0.22), center=(-0.232, 0.332, 0.29)) # Left side visor frame
    add_box(bm, size=(0.055, 0.085, 0.22), center=(0.232, 0.332, 0.29))  # Right side visor frame
    add_box(bm, size=(0.085, 0.065, 0.062), center=(0.0, 0.342, 0.215), rot=(0.28, 0, 0))  # Origami nose bridge notch
    hparts.append(create_mesh_object("H_VisorBevel", bm, mats["mat_paper_white"], col, bevel_width=0.006))

    # Recessed dark glossy paintball visor lens sitting cleanly behind the white bevel frame
    bm = bmesh.new()
    add_box(bm, size=(0.41, 0.055, 0.155), center=(0, 0.338, 0.29))
    hparts.append(create_mesh_object("H_GoggleLens", bm, mats["mat_visor_glass"], col, bevel_width=0.006))

    # Elastic dark-ink goggle strap around helmet + brass temple rivets
    bm = bmesh.new()
    add_prism(bm, segments=8, radius1=0.365, radius2=0.365, depth=0.055, center=(0, -0.02, 0.285))
    hparts.append(create_mesh_object("H_GoggleStrap", bm, mats["mat_dark_ink"], col, bevel_width=0.004))

    bm = bmesh.new()
    for sx in (-0.275, 0.275):
        add_prism(bm, segments=6, radius1=0.032, radius2=0.028, depth=0.036, center=(sx, 0.27, 0.29), rot=(0, math.pi * 0.5, 0))
    hparts.append(create_mesh_object("H_GoggleRivets", bm, mats["mat_gold"], col, bevel_width=0.003))

    # Lower folded paintball breath mask guard
    bm = bmesh.new()
    add_prism(bm, segments=6, radius1=0.24, radius2=0.17, depth=0.18, center=(0, 0.24, 0.11), rot=(0.24, 0, 0))
    hparts.append(create_mesh_object("H_Mask", bm, mats["mat_dark_ink"], col, bevel_width=0.008))

    head = join_objects(hparts, "Head", parent=head_pivot)
    head.location = (0, 0, 0)

    # --- 3 Distinct Role Headgear Crests (toggled per squad role in Godot & Three.js!) ---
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

    # Bottom CO2 grip tank + rear air-hose intake brass coupler
    bm = bmesh.new()
    add_prism(bm, segments=6, radius1=0.055, radius2=0.055, depth=0.26, center=(0.0, 0.08, -0.16), rot=(math.pi * 0.5, 0, 0))
    add_prism(bm, segments=6, radius1=0.044, radius2=0.036, depth=0.08, center=(0.0, -0.06, -0.16), rot=(math.pi * 0.5, 0, 0))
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

    # Layered folded paper coat-of-arms heater shield on the rear battlement!
    def _add_heater_shield(bm, w: float, h: float, thick: float, y_pos: float, z_center: float):
        """Extruded 5-sided pointed heraldic origami shield facing +Y."""
        pts_2d = [
            (-w * 0.50,  h * 0.48),
            ( w * 0.50,  h * 0.48),
            ( w * 0.44, -h * 0.10),
            ( 0.0,      -h * 0.54),
            (-w * 0.44, -h * 0.10),
        ]
        y_back = y_pos - thick * 0.5
        y_front = y_pos + thick * 0.5
        v_back = [bm.verts.new((px, y_back, z_center + pz)) for (px, pz) in pts_2d]
        v_front = [bm.verts.new((px, y_front, z_center + pz)) for (px, pz) in pts_2d]
        bm.verts.ensure_lookup_table()
        bm.faces.new(tuple(v_front))
        bm.faces.new(tuple(reversed(v_back)))
        n_p = len(pts_2d)
        for i in range(n_p):
            j = (i + 1) % n_p
            bm.faces.new((v_back[i], v_back[j], v_front[j], v_front[i]))

    # Layer 1: Outer crisp die-cut white cardstock shield rim
    bm = bmesh.new()
    _add_heater_shield(bm, w=0.84, h=0.86, thick=0.065, y_pos=-1.08, z_center=0.58)
    parts.append(create_mesh_object("FB_ShieldRim", bm, mats["mat_paper_white"], col, bevel_width=0.006))

    # Layer 2: Recessed team-primary origami shield body
    bm = bmesh.new()
    _add_heater_shield(bm, w=0.70, h=0.72, thick=0.055, y_pos=-1.035, z_center=0.58)
    parts.append(create_mesh_object("FB_ShieldBody", bm, mats["mat_team_primary"], col, bevel_width=0.005))

    # Layer 3: Folded heraldic chevron sash across shield face
    bm = bmesh.new()
    add_box(bm, size=(0.38, 0.045, 0.10), center=(-0.12, -1.00, 0.59), rot=(0, -0.46, 0))
    add_box(bm, size=(0.38, 0.045, 0.10), center=( 0.12, -1.00, 0.59), rot=(0,  0.46, 0))
    parts.append(create_mesh_object("FB_ShieldChevron", bm, mats["mat_team_secondary"], col, bevel_width=0.004))

    # Layer 4: Embossed golden heraldic diamond crest, top mini-crown & corner brass rivets
    bm = bmesh.new()
    add_box(bm, size=(0.20, 0.055, 0.20), center=(0.0, -0.975, 0.60), rot=(0, math.pi * 0.25, 0))
    add_prism(bm, segments=4, radius1=0.14, radius2=0.04, depth=0.14, center=(0.0, -1.04, 1.04))
    for rx, rz in [(-0.28, 0.88), (0.28, 0.88), (0.0, 0.24)]:
        add_prism(bm, segments=6, radius1=0.035, radius2=0.030, depth=0.04, center=(rx, -1.00, rz), rot=(math.pi * 0.5, 0, 0))
    parts.append(create_mesh_object("FB_ShieldGold", bm, mats["mat_gold"], col, bevel_width=0.004))

    # Miniature corner paper lantern posts with warm golden caps framing the pedestal!
    lantern_coords = [
        (-1.42,  0.96),
        ( 1.42,  0.96),
        (-1.62, -0.14),
        ( 1.62, -0.14),
    ]
    bm_lpost = bmesh.new()
    bm_ltrim = bmesh.new()
    bm_lglow = bmesh.new()
    bm_lcage = bmesh.new()
    bm_lcap = bmesh.new()
    for lx, ly in lantern_coords:
        # White paper socket base collar on Step 1/2 rim
        add_prism(bm_ltrim, segments=6, radius1=0.14, radius2=0.11, depth=0.08, center=(lx, ly, 0.20))
        # Slim hexagonal craft dowel post
        add_prism(bm_lpost, segments=6, radius1=0.055, radius2=0.048, depth=0.86, center=(lx, ly, 0.64))
        # Upper lantern tray collar
        add_prism(bm_ltrim, segments=6, radius1=0.15, radius2=0.12, depth=0.055, center=(lx, ly, 1.07))
        # Warm folded paper lantern body (amber-marigold glowing paper core!)
        add_prism(bm_lglow, segments=6, radius1=0.135, radius2=0.155, depth=0.28, center=(lx, ly, 1.23))
        # Delicate dark-ink corner frame ribs around the paper lantern
        for k in range(3):
            a = k * (math.pi / 3.0)
            add_box(bm_lcage, size=(0.31, 0.025, 0.28), center=(lx, ly, 1.23), rot=(0, 0, a))
        # Warm golden origami pyramid lantern roof cap + tiny finial bead
        add_prism(bm_lcap, segments=6, radius1=0.23, radius2=0.025, depth=0.19, center=(lx, ly, 1.46))
        add_icosphere(bm_lcap, subdivisions=1, radius=0.052, center=(lx, ly, 1.58))

    parts.append(create_mesh_object("FB_LanternPosts", bm_lpost, mats["mat_wood_dowel"], col, bevel_width=0.005))
    parts.append(create_mesh_object("FB_LanternTrim", bm_ltrim, mats["mat_paper_white"], col, bevel_width=0.005))
    parts.append(create_mesh_object("FB_LanternGlow", bm_lglow, mats["mat_flower_accent"], col, bevel_width=0.006))
    parts.append(create_mesh_object("FB_LanternCage", bm_lcage, mats["mat_dark_ink"], col))
    parts.append(create_mesh_object("FB_LanternCaps", bm_lcap, mats["mat_gold"], col, bevel_width=0.006))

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
# 4. CORRUGATED CARDBOARD TACTICAL COVER WALL (with standee gussets, top flutes + tape!)
# ---------------------------------------------------------------------------
def build_cover_cardboard_wall(mats):
    col = make_collection("Asset_CardboardWall")
    parts = []

    # Main corrugated cardboard wall panel (3.55m wide x 1.36m high x 0.42m thick)
    bm = bmesh.new()
    add_box(bm, size=(3.55, 0.42, 1.36), center=(0, 0, 0.68))
    parts.append(create_mesh_object("CW_Main", bm, mats["mat_cardboard"], col, bevel_width=0.025))

    # Recessed dark kraft core channel along cut top rim
    bm = bmesh.new()
    add_box(bm, size=(3.46, 0.30, 0.05), center=(0, 0, 1.365))
    parts.append(create_mesh_object("CW_Core", bm, mats["mat_cardboard_dark"], col, bevel_width=0.006))

    # Visible folded cardboard corrugation ribs (front/back kraft liners + zigzag S-wave flutes!)
    bm_flutes = bmesh.new()
    # Thin outer front & back kraft liner walls framing the cut top corrugation channel
    add_box(bm_flutes, size=(3.52, 0.045, 0.095), center=(0,  0.175, 1.39))
    add_box(bm_flutes, size=(3.52, 0.045, 0.095), center=(0, -0.175, 1.39))
    # Rhythmic alternating zigzag corrugation wave ribs across the entire top cut edge
    n_ribs = 26
    x_start, x_end = -1.66, 1.66
    step_x = (x_end - x_start) / n_ribs
    for i in range(n_ribs):
        x0 = x_start + i * step_x
        x1 = x0 + step_x
        y0 = -0.135 if (i % 2 == 0) else 0.135
        y1 =  0.135 if (i % 2 == 0) else -0.135
        mx = 0.5 * (x0 + x1)
        my = 0.5 * (y0 + y1)
        rib_len = math.hypot(x1 - x0, y1 - y0) + 0.015
        rib_ang = math.atan2(y1 - y0, x1 - x0)
        add_box(bm_flutes, size=(rib_len, 0.036, 0.088), center=(mx, my, 1.395), rot=(0, 0, rib_ang))
    parts.append(create_mesh_object("CW_CorrugationRibs", bm_flutes, mats["mat_cardboard"], col, bevel_width=0.004))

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

    # Rich hand-applied diagonal masking tape tabs taping the barricade, top corners & seams!
    bm = bmesh.new()
    # Base floor-anchoring diagonal tape tabs at outer corners & buttress feet
    add_box(bm, size=(0.58, 0.18, 0.04), center=(-1.55,  0.28, 0.03), rot=(0, 0,  0.42))
    add_box(bm, size=(0.58, 0.18, 0.04), center=( 1.55, -0.28, 0.03), rot=(0, 0,  0.42))
    add_box(bm, size=(0.54, 0.16, 0.04), center=(-1.18, -0.58, 0.03), rot=(0, 0, -0.36))
    add_box(bm, size=(0.54, 0.16, 0.04), center=( 1.18,  0.58, 0.03), rot=(0, 0, -0.36))
    # Side-edge folded masking tape wraps
    add_box(bm, size=(0.18, 0.50, 0.46), center=(-1.74, 0.0, 0.72), rot=( 0.24, 0, 0))
    add_box(bm, size=(0.18, 0.50, 0.46), center=( 1.74, 0.0, 0.72), rot=(-0.22, 0, 0))
    # Extra diagonal top-rim wrap-over masking-tape tabs
    add_box(bm, size=(0.24, 0.54, 0.045), center=(-1.38, 0.0, 1.445), rot=(0, 0,  0.34))
    add_box(bm, size=(0.24, 0.54, 0.045), center=( 1.40, 0.0, 1.445), rot=(0, 0, -0.38))
    add_box(bm, size=(0.24, 0.045, 0.34), center=(-1.38,  0.245, 1.29), rot=(0, -0.26, 0))
    add_box(bm, size=(0.24, 0.045, 0.34), center=( 1.40, -0.245, 1.29), rot=(0,  0.28, 0))
    # Extra diagonal face patch masking-tape tabs across the front & back paper stripe
    add_box(bm, size=(0.56, 0.045, 0.16), center=(-0.48,  0.245, 0.94), rot=(0,  0.48, 0))
    add_box(bm, size=(0.56, 0.045, 0.16), center=( 0.52, -0.245, 0.94), rot=(0, -0.44, 0))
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
# 7. CENTER MONUMENT (Origami Lotus Compass Plinth + Rotating Paper Pinwheel!)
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

    # Layered folded origami lotus / compass petals ringing the plinth base!
    def _add_lotus_petal(bm, length: float, width: float, thick: float, radial_dist: float, z_base: float, tilt_up: float, ang_z: float):
        """Crisp folded origami diamond petal pointing radially outward along +X, tilted upward."""
        # Folded center crease ridge lifts the middle of the diamond petal!
        p_in   = (0.0,           0.0,           0.0)
        p_midl = (length * 0.42,  width * 0.50,  thick * 0.65)
        p_midr = (length * 0.42, -width * 0.50,  thick * 0.65)
        p_tip  = (length,        0.0,           thick * 0.20)
        p_bot  = (length * 0.42,  0.0,          -thick * 0.85)
        v_in = bm.verts.new(p_in)
        v_ml = bm.verts.new(p_midl)
        v_mr = bm.verts.new(p_midr)
        v_tp = bm.verts.new(p_tip)
        v_bt = bm.verts.new(p_bot)
        # 6 crisp origami diamond faces
        bm.faces.new((v_in, v_ml, v_tp))
        bm.faces.new((v_in, v_tp, v_mr))
        bm.faces.new((v_in, v_bt, v_ml))
        bm.faces.new((v_in, v_mr, v_bt))
        bm.faces.new((v_tp, v_ml, v_bt))
        bm.faces.new((v_tp, v_bt, v_mr))
        xf = (
            Euler((0.0, 0.0, ang_z), 'XYZ').to_matrix().to_4x4()
            @ Matrix.Translation((radial_dist, 0.0, z_base))
            @ Euler((0.0, -tilt_up, 0.0), 'XYZ').to_matrix().to_4x4()
        )
        bmesh.ops.transform(bm, matrix=xf, verts=[v_in, v_ml, v_mr, v_tp, v_bt])

    # Outer ring: 8 broad folded cream origami lotus petals with crisp white backing petals
    bm_petal_w = bmesh.new()
    bm_petal_c = bmesh.new()
    for k in range(8):
        ang = k * (math.pi * 0.25)
        _add_lotus_petal(bm_petal_w, length=0.78, width=0.58, thick=0.065, radial_dist=1.52, z_base=0.22, tilt_up=0.26, ang_z=ang)
        _add_lotus_petal(bm_petal_c, length=0.64, width=0.44, thick=0.055, radial_dist=1.48, z_base=0.27, tilt_up=0.38, ang_z=ang)
    base_parts.append(create_mesh_object("CM_LotusWhite", bm_petal_w, mats["mat_paper_white"], col, bevel_width=0.006))
    base_parts.append(create_mesh_object("CM_LotusCream", bm_petal_c, mats["mat_paper_cream"], col, bevel_width=0.005))

    # Interleaved inner lotus petals cradling Tier 2 (alternating team secondary & gold at 22.5° offset!)
    bm_petal_s = bmesh.new()
    bm_petal_g = bmesh.new()
    for k in range(8):
        ang = (k + 0.5) * (math.pi * 0.25)
        target_bm = bm_petal_g if (k % 2 == 0) else bm_petal_s
        _add_lotus_petal(target_bm, length=0.52, width=0.38, thick=0.055, radial_dist=1.34, z_base=0.46, tilt_up=0.62, ang_z=ang)
    base_parts.append(create_mesh_object("CM_LotusAccent", bm_petal_s, mats["mat_team_secondary"], col, bevel_width=0.005))
    base_parts.append(create_mesh_object("CM_LotusGold", bm_petal_g, mats["mat_gold"], col, bevel_width=0.005))

    # 4 Golden origami compass points on the plinth
    bm = bmesh.new()
    for k in range(4):
        ang = k * math.pi * 0.5
        add_box(bm, size=(0.24, 0.56, 0.20), center=(math.cos(ang) * 1.45, math.sin(ang) * 1.45, 0.68), rot=(0, 0, ang + math.pi * 0.5))
    base_parts.append(create_mesh_object("CM_Compass", bm, mats["mat_gold"], col, bevel_width=0.010))

    # Craft dowel mast holding the paper pinwheel + brass collar at plinth top
    bm = bmesh.new()
    add_prism(bm, segments=8, radius1=0.11, radius2=0.08, depth=1.65, center=(0, 0, 1.92))
    base_parts.append(create_mesh_object("CM_Mast", bm, mats["mat_wood_dowel"], col, bevel_width=0.006))

    bm = bmesh.new()
    add_prism(bm, segments=8, radius1=0.22, radius2=0.17, depth=0.14, center=(0, 0, 1.34))
    base_parts.append(create_mesh_object("CM_MastCollar", bm, mats["mat_gold"], col, bevel_width=0.006))

    pedestal = join_objects(base_parts, "MonumentPedestal", parent=root)
    pedestal.location = (0, 0, 0)

    # Rotating Origami Paper Pinwheel (animated in Godot & Three.js!)
    wheel_pivot = create_empty("PinwheelSpinner", (0, 0, 2.72), parent=root, collection=col)
    wparts = []
    # Layered brass paper-brad hub + white cardstock washer ring
    bm = bmesh.new()
    add_icosphere(bm, subdivisions=1, radius=0.19, scale=(1.0, 1.0, 0.72), center=(0, 0, 0.04))
    add_prism(bm, segments=8, radius1=0.14, radius2=0.14, depth=0.16, center=(0, 0, -0.04))
    wparts.append(create_mesh_object("PW_Hub", bm, mats["mat_gold"], col, bevel_width=0.006))

    bm = bmesh.new()
    add_prism(bm, segments=8, radius1=0.25, radius2=0.25, depth=0.045, center=(0, 0, 0.02))
    wparts.append(create_mesh_object("PW_Washer", bm, mats["mat_paper_white"], col, bevel_width=0.004))

    # 4 Alternating folded origami pinwheel blades + brass pinwheel rivets & crisp white corner-fold tabs!
    blade_mats = [mats["mat_team_primary"], mats["mat_paper_cream"], mats["mat_foliage_light"], mats["mat_gold"]]
    bm_rivets = bmesh.new()
    bm_tips = bmesh.new()
    for k in range(4):
        ang = k * math.pi * 0.5
        rot_mat = Euler((0, 0, ang), 'XYZ').to_matrix()
        bm = bmesh.new()
        add_box(bm, size=(0.88, 0.44, 0.05), center=(0.49, 0.14, 0.0), rot=(0.34, 0.0, 0.0))
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=rot_mat)
        wparts.append(create_mesh_object(f"PW_Blade{k}", bm, blade_mats[k], col, bevel_width=0.008))

        # Brass pinwheel rivets pinning each folded blade near the hub & mid-rib!
        for rx, ry, rz, rad in [(0.26, 0.08, 0.055, 0.048), (0.68, 0.16, 0.075, 0.038)]:
            v_pos = rot_mat @ Vector((rx, ry, rz))
            add_prism(bm_rivets, segments=6, radius1=rad, radius2=rad * 0.85, depth=0.06, center=v_pos, rot=(0.34, 0.0, ang))

        # Folded white cardstock accent cuff at each blade outer corner
        v_tip = rot_mat @ Vector((0.86, 0.28, 0.055))
        add_box(bm_tips, size=(0.17, 0.17, 0.064), center=v_tip, rot=(0.34, 0.0, ang + 0.35))

    wparts.append(create_mesh_object("PW_Rivets", bm_rivets, mats["mat_gold"], col, bevel_width=0.003))
    wparts.append(create_mesh_object("PW_BladeTips", bm_tips, mats["mat_paper_white"], col, bevel_width=0.004))

    wheel = join_objects(wparts, "PinwheelBlades", parent=wheel_pivot)
    wheel.location = (0, 0, 0)

    export_collection_to_glb(col, os.path.join(MODELS_DIR, "center_monument.glb"))
    return root


# ---------------------------------------------------------------------------
# 8. LUSH 5-TIER PLEATED ORIGAMI PINE TREE (Pop-up Standee + Base Flower Tuft!)
# ---------------------------------------------------------------------------
def build_origami_tree(mats):
    col = make_collection("Asset_OrigamiTree")
    parts = []

    # Cardstock cross-stand base (signature tabletop miniature detail!)
    bm = bmesh.new()
    add_box(bm, size=(1.18, 0.14, 0.12), center=(0, 0, 0.06))
    add_box(bm, size=(0.14, 1.18, 0.12), center=(0, 0, 0.06))
    parts.append(create_mesh_object("TR_Stand", bm, mats["mat_paper_white"], col, bevel_width=0.006))

    # Folded hexagonal kraft trunk
    bm = bmesh.new()
    add_prism(bm, segments=6, radius1=0.24, radius2=0.16, depth=0.98, center=(0, 0, 0.54))
    parts.append(create_mesh_object("TR_Trunk", bm, mats["mat_cardboard_dark"], col, bevel_width=0.010))

    # Lush 5-tier accordion-pleated origami pine cones transitioning to a crisp mint crown!
    tiers = [
        (1.06, 1.24, 0.96, 0.88, 0.00, mats["mat_foliage_dark"]),
        (1.56, 1.06, 0.82, 0.80, 0.22, mats["mat_foliage_mid"]),
        (2.02, 0.86, 0.66, 0.74, 0.44, mats["mat_foliage_dark"]),
        (2.44, 0.66, 0.50, 0.66, 0.66, mats["mat_foliage_mid"]),
        (2.82, 0.46, 0.34, 0.60, 0.88, mats["mat_foliage_light"]),  # Crisp mint top crown!
    ]
    for idx, (cz, r_out, r_in, h, rot_z, mat) in enumerate(tiers):
        bm = bmesh.new()
        add_pleated_cone(bm, pleats=7, r_outer=r_out, r_inner=r_in, r_top=0.05, height=h, center=(0, 0, cz), rot_z=rot_z)
        parts.append(create_mesh_object(f"TR_Cone{idx}", bm, mat, col, bevel_width=0.010))

    # Crisp folded white paper snow/highlight tip cap on the pine apex + subtle accent highlight tips on crown!
    bm_snow = bmesh.new()
    add_pleated_cone(bm_snow, pleats=7, r_outer=0.24, r_inner=0.17, r_top=0.02, height=0.30, center=(0, 0, 3.04), rot_z=0.88)
    parts.append(create_mesh_object("TR_CrownHighlight", bm_snow, mats["mat_paper_white"], col, bevel_width=0.005))

    # Tiny folded paper grass & marigold flower tuft nestled at the X-stand base!
    bm_tuft = bmesh.new()
    for gx, gy, rz in [(0.36, 0.34, 0.25), (0.46, 0.24, 1.05), (0.26, 0.44, -0.55), (-0.36, -0.34, 2.20), (-0.28, -0.44, 2.95)]:
        add_prism(bm_tuft, segments=4, radius1=0.085, radius2=0.012, depth=0.30, center=(gx, gy, 0.16), rot=(0.24, 0.16, rz))
    parts.append(create_mesh_object("TR_BaseGrass", bm_tuft, mats["mat_foliage_light"], col))

    bm_petals = bmesh.new()
    bm_centers = bmesh.new()
    for fx, fy, fz, tilt_x, tilt_y in [(0.37, 0.35, 0.30, 0.22, -0.18), (-0.34, -0.36, 0.26, -0.20, 0.22)]:
        for k in range(5):
            a = k * (2.0 * math.pi / 5.0)
            px = fx + math.cos(a) * 0.075
            py = fy + math.sin(a) * 0.075
            add_prism(bm_petals, segments=5, radius1=0.058, radius2=0.042, depth=0.032, center=(px, py, fz), rot=(tilt_x, tilt_y, a))
        add_icosphere(bm_centers, subdivisions=1, radius=0.046, scale=(1.0, 1.0, 0.65), center=(fx, fy, fz + 0.015))
    parts.append(create_mesh_object("TR_BaseFlowerPetals", bm_petals, mats["mat_flower_accent"], col, bevel_width=0.003))
    parts.append(create_mesh_object("TR_BaseFlowerCenters", bm_centers, mats["mat_paper_white"], col))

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
    root = create_empty("BuntingBannerRoot", (0, 0, 0), collection=col)
    post_parts = []

    half_span = 4.6
    post_h = 3.35

    # Twin slim craft dowel posts framing the bunting garland
    bm = bmesh.new()
    for sx in (-half_span, half_span):
        add_prism(bm, segments=6, radius1=0.09, radius2=0.075, depth=post_h, center=(sx, 0.0, post_h * 0.5))
    post_parts.append(create_mesh_object("BN_Posts", bm, mats["mat_wood_dowel"], col, bevel_width=0.006))

    # Golden brass brad finials capping both dowel posts
    bm = bmesh.new()
    for sx in (-half_span, half_span):
        add_icosphere(bm, subdivisions=1, radius=0.14, center=(sx, 0.0, post_h + 0.07))
    post_parts.append(create_mesh_object("BN_Finials", bm, mats["mat_gold"], col))

    # Small masking tape base tabs holding posts to the diorama tray edge
    bm = bmesh.new()
    for sx in (-half_span, half_span):
        add_box(bm, size=(0.56, 0.22, 0.04), center=(sx, 0.0, 0.04), rot=(0, 0, 0.45))
        add_box(bm, size=(0.56, 0.22, 0.04), center=(sx, 0.0, 0.05), rot=(0, 0, -0.45))
    post_parts.append(create_mesh_object("BN_PostTape", bm, mats["mat_tape"], col))

    posts_obj = join_objects(post_parts, "BuntingPosts", parent=root)
    posts_obj.location = (0, 0, 0)

    # Child pivot at twine height Z=3.16 so Three.js can gently wind-sway the garland while posts stay anchored!
    garland_pivot_z = 3.16
    garland_pivot = create_empty("BuntingGarland", (0, 0, garland_pivot_z), parent=root, collection=col)
    garland_parts = []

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
        z0 = catenary_z(t0) - garland_pivot_z
        z1 = catenary_z(t1) - garland_pivot_z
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
    garland_parts.append(create_mesh_object("BN_Twine", bm, mats["mat_bunting_string"], col))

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
        fz = catenary_z(t) - garland_pivot_z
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
        garland_parts.append(create_mesh_object(f"BN_Flag_{idx}", bm, pennant_mats[idx], col))

        # Crisp white top fold seam where each flag folds over the string
        add_box(seam_bm, size=(0.78, 0.075, 0.085), center=(fx, 0.0, fz), rot=(flutter_x, tilt_y, 0.0))

    garland_parts.append(create_mesh_object("BN_Seams", seam_bm, mats["mat_paper_white"], col))

    garland_mesh = join_objects(garland_parts, "GarlandMesh", parent=garland_pivot)
    garland_mesh.location = (0, 0, 0)
    export_collection_to_glb(col, os.path.join(MODELS_DIR, "prop_bunting_banner.glb"))
    return root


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


# ---------------------------------------------------------------------------
# 16. GIANT WOODEN & BRASS CRAFT STUDIO RULER (Tabletop Studio Scale Prop!)
# ---------------------------------------------------------------------------
def build_craft_ruler(mats):
    col = make_collection("Asset_CraftRuler")
    parts = []

    length = 18.0
    width = 2.65
    thick = 0.34
    half_l = length * 0.5
    half_w = width * 0.5

    # Warm wood ruler main body with a classic sloped drafting bevel along the +Y measuring edge!
    bm = bmesh.new()
    # Cross-section in YZ plane extruded cleanly along X (-half_l .. +half_l):
    # Flat bottom at Z=0, full thickness at back (-Y), angled drafting bevel toward front (+Y)
    prof_yz = [
        (-half_w,        0.0),
        ( half_w,        0.0),
        ( half_w,        0.11),
        ( half_w - 0.68, thick),
        (-half_w,        thick),
    ]
    v_left = [bm.verts.new((-half_l, py, pz)) for (py, pz) in prof_yz]
    v_right = [bm.verts.new((half_l, py, pz)) for (py, pz) in prof_yz]
    bm.verts.ensure_lookup_table()
    bm.faces.new(tuple(reversed(v_left)))
    bm.faces.new(tuple(v_right))
    n_p = len(prof_yz)
    for i in range(n_p):
        j = (i + 1) % n_p
        bm.faces.new((v_left[i], v_right[i], v_right[j], v_left[j]))
    parts.append(create_mesh_object("RL_WoodBody", bm, mats["mat_pencil_wood"], col, bevel_width=0.016))

    # Gleaming inlaid brass straightedge bar running along the beveled +Y measuring edge
    bm = bmesh.new()
    add_box(bm, size=(length + 0.04, 0.24, 0.095), center=(0.0, half_w - 0.09, 0.115), rot=(-0.32, 0.0, 0.0))
    # Brass end-cap protection strips on left & right ruler ends
    add_box(bm, size=(0.14, width - 0.12, thick + 0.02), center=(-half_l + 0.04, -0.04, thick * 0.5))
    add_box(bm, size=(0.14, width - 0.12, thick + 0.02), center=( half_l - 0.04, -0.04, thick * 0.5))
    parts.append(create_mesh_object("RL_BrassEdge", bm, mats["mat_pencil_ferrule"], col, bevel_width=0.008))

    # Crisp cream cardstock center scale inlay strip on top face
    bm = bmesh.new()
    add_box(bm, size=(length - 1.5, 0.72, 0.03), center=(0.35, -0.42, thick + 0.012))
    parts.append(create_mesh_object("RL_ScaleStrip", bm, mats["mat_paper_cream"], col, bevel_width=0.004))

    # Dark ink measurement tick marks along the beveled measuring edge (major, half, and quarter ticks!)
    bm_ticks = bmesh.new()
    bevel_slope = -0.32  # Matches the sloped +Y drafting bevel face
    # Spanning 16 major craft units across [-7.8 .. +8.2]
    n_major = 16
    x_origin = -7.6
    unit_step = 0.96
    for i in range(n_major * 4 + 1):
        tx = x_origin + i * (unit_step * 0.25)
        if tx > half_l - 0.55:
            break
        if i % 4 == 0:
            # Major unit tick (long, crisp, bold dark ink mark + tiny index bar on top flat!)
            tick_len = 0.62
            tick_w = 0.058
            ty = half_w - 0.20 - tick_len * 0.45
            tz = 0.12 + (half_w - ty) * 0.315 + 0.018
            add_box(bm_ticks, size=(tick_w, tick_len, 0.026), center=(tx, ty, tz), rot=(bevel_slope, 0.0, 0.0))
            # Bold top-face unit index marker bar (reads super crisply from overhead camera!)
            add_box(bm_ticks, size=(0.14, 0.18, 0.024), center=(tx, 0.38, thick + 0.014))
        elif i % 2 == 0:
            # Half-unit medium tick
            tick_len = 0.44
            tick_w = 0.042
            ty = half_w - 0.20 - tick_len * 0.42
            tz = 0.12 + (half_w - ty) * 0.315 + 0.016
            add_box(bm_ticks, size=(tick_w, tick_len, 0.022), center=(tx, ty, tz), rot=(bevel_slope, 0.0, 0.0))
        else:
            # Quarter-unit fine tick
            tick_len = 0.26
            tick_w = 0.030
            ty = half_w - 0.18 - tick_len * 0.42
            tz = 0.12 + (half_w - ty) * 0.315 + 0.014
            add_box(bm_ticks, size=(tick_w, tick_len, 0.020), center=(tx, ty, tz), rot=(bevel_slope, 0.0, 0.0))

    # Secondary fine metric tick row along the back (-Y) edge for authentic studio drafting look
    for i in range(33):
        tx = x_origin + i * (unit_step * 0.5)
        if tx > half_l - 0.55:
            break
        is_big = (i % 2 == 0)
        add_box(
            bm_ticks,
            size=(0.045 if is_big else 0.030, 0.36 if is_big else 0.22, 0.022),
            center=(tx, -half_w + (0.20 if is_big else 0.13), thick + 0.012),
        )
    parts.append(create_mesh_object("RL_InkTicks", bm_ticks, mats["mat_dark_ink"], col))

    # Brass hanging eyelet grommet near left end + playful masking tape studio label on right end!
    bm_eyelet = bmesh.new()
    _add_hollow_ring(bm_eyelet, segments=12, r_inner=0.26, r_outer=0.40, z_bot=thick - 0.02, z_top=thick + 0.05)
    bmesh.ops.transform(bm_eyelet, matrix=Matrix.Translation((-half_l + 0.85, -0.30, 0.0)), verts=bm_eyelet.verts)
    parts.append(create_mesh_object("RL_BrassEyelet", bm_eyelet, mats["mat_gold"], col, bevel_width=0.004))

    bm_hole = bmesh.new()
    add_prism(bm_hole, segments=12, radius1=0.25, radius2=0.25, depth=0.04, center=(-half_l + 0.85, -0.30, thick + 0.005))
    parts.append(create_mesh_object("RL_EyeletCore", bm_hole, mats["mat_dark_ink"], col))

    bm_tape = bmesh.new()
    add_box(bm_tape, size=(1.55, 0.56, 0.032), center=(half_l - 1.55, -0.45, thick + 0.026), rot=(0.0, 0.0, 0.14))
    parts.append(create_mesh_object("RL_TapeLabel", bm_tape, mats["mat_tape"], col))

    ruler = join_objects(parts, "CraftRuler")
    export_collection_to_glb(col, os.path.join(MODELS_DIR, "prop_craft_ruler.glb"))
    return ruler


# ---------------------------------------------------------------------------
# 17. TABLETOP ACRYLIC PAINT POT & RESTING WOODEN BRUSH (Flush on Z=0!)
# ---------------------------------------------------------------------------
def build_paint_pot(mats):
    col = make_collection("Asset_PaintPot")
    parts = []

    # 1. Crisp die-cut white paper coaster base ring (bottom flush on Z=0)
    bm = bmesh.new()
    add_prism(bm, segments=12, radius1=1.38, radius2=1.34, depth=0.14, center=(0, 0, 0.07))
    parts.append(create_mesh_object("PP_BaseRim", bm, mats["mat_paper_white"], col, bevel_width=0.012))

    # 2. Cream cardstock / studio jar body
    bm = bmesh.new()
    add_prism(bm, segments=12, radius1=1.28, radius2=1.24, depth=1.50, center=(0, 0, 0.88))
    parts.append(create_mesh_object("PP_Body", bm, mats["mat_paper_cream"], col, bevel_width=0.016))

    # 3. Wrap-around team-colored acrylic paint label band + front paper badge + ink stripes
    bm = bmesh.new()
    _add_hollow_ring(bm, 12, r_inner=1.24, r_outer=1.32, z_bot=0.38, z_top=1.22)
    parts.append(create_mesh_object("PP_LabelBand", bm, mats["mat_team_primary"], col, bevel_width=0.008))

    bm = bmesh.new()
    add_box(bm, size=(0.98, 0.12, 0.54), center=(0, 1.27, 0.80))
    parts.append(create_mesh_object("PP_LabelCard", bm, mats["mat_paper_white"], col, bevel_width=0.006))

    bm = bmesh.new()
    add_box(bm, size=(0.74, 0.06, 0.10), center=(0, 1.32, 0.88))
    add_box(bm, size=(0.52, 0.06, 0.07), center=(0, 1.32, 0.72))
    parts.append(create_mesh_object("PP_LabelInk", bm, mats["mat_dark_ink"], col))

    # 4. Upper open pot neck rim & dark inner well liner
    bm = bmesh.new()
    _add_hollow_ring(bm, 12, r_inner=0.92, r_outer=1.22, z_bot=1.60, z_top=1.94)
    parts.append(create_mesh_object("PP_Rim", bm, mats["mat_paper_white"], col, bevel_width=0.010))

    bm = bmesh.new()
    _add_hollow_ring(bm, 12, r_inner=0.90, r_outer=0.94, z_bot=1.45, z_top=1.90)
    parts.append(create_mesh_object("PP_InnerWall", bm, mats["mat_team_dark"], col))

    # 5. Thick glossy wet acrylic paint pool inside pot + playful rim drip
    bm = bmesh.new()
    add_prism(bm, segments=12, radius1=0.92, radius2=0.92, depth=0.28, center=(0, 0, 1.64))
    add_icosphere(bm, subdivisions=1, radius=0.16, scale=(1.1, 0.65, 1.3), center=(0.42, 1.12, 1.88))
    add_tube_segment(bm, (0.42, 1.18, 1.86), (0.45, 1.28, 1.32), radius1=0.075, radius2=0.055, segments=6)
    add_icosphere(bm, subdivisions=1, radius=0.085, center=(0.45, 1.28, 1.28))
    # Wet paint smudge inside the flipped-open lid
    add_icosphere(bm, subdivisions=1, radius=0.22, scale=(1.1, 0.35, 1.1), center=(0, -1.41, 2.80), rot=(1.92, 0, 0))
    parts.append(create_mesh_object("PP_WetPaint", bm, mats["mat_paint_glossy"], col))

    # 6. Popped-open flip-top cap hinged on rear (-Y) rim
    bm = bmesh.new()
    add_box(bm, size=(0.52, 0.18, 0.16), center=(0, -1.24, 1.90))
    add_prism(bm, segments=12, radius1=0.94, radius2=0.94, depth=0.12, center=(0, -1.46, 2.82), rot=(1.92, 0, 0))
    parts.append(create_mesh_object("PP_CapInner", bm, mats["mat_team_secondary"], col, bevel_width=0.008))

    bm = bmesh.new()
    add_prism(bm, segments=12, radius1=1.18, radius2=1.14, depth=0.22, center=(0, -1.58, 2.86), rot=(1.92, 0, 0))
    parts.append(create_mesh_object("PP_FlipCap", bm, mats["mat_team_primary"], col, bevel_width=0.014))

    # 7. Masking tape tab anchoring coaster base
    bm = bmesh.new()
    add_box(bm, size=(0.76, 0.24, 0.045), center=(1.15, 0.72, 0.06), rot=(0, 0, -0.58))
    parts.append(create_mesh_object("PP_Tape", bm, mats["mat_tape"], col))

    # 8. Resting Wooden Craft Paintbrush leaning cleanly from desk (Z>=0.03) up across pot rim
    p_butt = (-2.38, 0.32, 0.12)
    p_grip = (-1.68, 0.20, 1.15)
    p_rim = (-1.06, 0.09, 2.07)
    p_ferrule_start = (-0.82, 0.05, 2.42)
    p_ferrule_end = (-0.48, -0.01, 2.93)
    p_bristle_mid = (-0.26, -0.05, 3.25)
    p_bristle_tip = (-0.06, -0.08, 3.55)

    bm = bmesh.new()
    add_tube_segment(bm, p_butt, p_grip, radius1=0.085, radius2=0.145, segments=8)
    add_tube_segment(bm, p_grip, p_rim, radius1=0.145, radius2=0.115, segments=8)
    add_tube_segment(bm, p_rim, p_ferrule_start, radius1=0.115, radius2=0.120, segments=8)
    parts.append(create_mesh_object("PP_BrushWood", bm, mats["mat_wood_dowel"], col, bevel_width=0.005))

    bm = bmesh.new()
    add_tube_segment(bm, p_ferrule_start, p_ferrule_end, radius1=0.120, radius2=0.130, segments=10)
    # Crimped ferrule rings
    v_fs = Vector(p_ferrule_start)
    v_fe = Vector(p_ferrule_end)
    v_fd = (v_fe - v_fs).normalized()
    for frac in (0.28, 0.72):
        rc = v_fs.lerp(v_fe, frac)
        add_tube_segment(bm, rc - v_fd * 0.025, rc + v_fd * 0.025, radius1=0.142, radius2=0.142, segments=10)
    parts.append(create_mesh_object("PP_BrushFerrule", bm, mats["mat_gold"], col, bevel_width=0.004))

    bm = bmesh.new()
    add_tube_segment(bm, p_ferrule_end, p_bristle_mid, radius1=0.132, radius2=0.145, segments=8)
    parts.append(create_mesh_object("PP_BrushBristles", bm, mats["mat_dark_ink"], col))

    bm = bmesh.new()
    add_tube_segment(bm, p_bristle_mid, p_bristle_tip, radius1=0.142, radius2=0.048, segments=8)
    parts.append(create_mesh_object("PP_BrushWetTip", bm, mats["mat_paint_glossy"], col))

    pot = join_objects(parts, "PaintPot")
    export_collection_to_glb(col, os.path.join(MODELS_DIR, "prop_paint_pot.glb"))
    return pot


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
        (build_craft_ruler, (18, 18, 0)),
        (build_paint_pot, (30, 18, 0)),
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
