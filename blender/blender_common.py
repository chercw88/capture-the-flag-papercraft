"""Shared Blender 4.0 helpers for building tactile, faceted paper-craft 3D assets."""

import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_or_create_material(name: str, base_color=(0.9, 0.87, 0.8, 1.0), roughness=0.88, metallic=0.0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = base_color
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    return mat


def init_palette_materials():
    """Creates semantic paper-craft materials so Godot can bind custom paper shaders by slot name."""
    palette = {
        "mat_team_primary":   ((0.91, 0.29, 0.26, 1.0), 0.88, 0.0),  # Vivid Coral (swapped to Cobalt for blue team)
        "mat_team_secondary": ((0.97, 0.61, 0.49, 1.0), 0.88, 0.0),  # Soft Apricot / Sky Cyan
        "mat_team_dark":      ((0.62, 0.16, 0.17, 1.0), 0.90, 0.0),  # Deep fold shadow tint
        "mat_paper_cream":    ((0.96, 0.93, 0.87, 1.0), 0.90, 0.0),  # Heavy cotton cardstock cream
        "mat_paper_white":    ((0.99, 0.98, 0.95, 1.0), 0.90, 0.0),  # Die-cut white paper rim
        "mat_cardboard":      ((0.77, 0.60, 0.42, 1.0), 0.92, 0.0),  # Corrugated kraft cardboard
        "mat_cardboard_dark": ((0.58, 0.43, 0.28, 1.0), 0.93, 0.0),  # Inner kraft corrugation
        "mat_tape":           ((0.93, 0.88, 0.74, 1.0), 0.78, 0.0),  # Masking tape
        "mat_gold":           ((0.95, 0.72, 0.22, 1.0), 0.55, 0.25), # Brass paper brad / marigold foil
        "mat_dark_ink":       ((0.18, 0.17, 0.20, 1.0), 0.72, 0.05), # Charcoal cardstock / gun body
        "mat_visor_glass":    ((0.10, 0.14, 0.22, 1.0), 0.16, 0.10), # Glossy paintball goggles
        "mat_wood_dowel":     ((0.83, 0.69, 0.48, 1.0), 0.82, 0.0),  # Craft dowel wood
        "mat_foliage_dark":   ((0.24, 0.45, 0.31, 1.0), 0.89, 0.0),  # Pine origami dark green
        "mat_foliage_mid":    ((0.35, 0.58, 0.40, 1.0), 0.88, 0.0),  # Meadow cardstock green
        "mat_foliage_light":  ((0.52, 0.73, 0.49, 1.0), 0.87, 0.0),  # Mint highlight leaf
        "mat_rock_light":     ((0.72, 0.70, 0.65, 1.0), 0.91, 0.0),  # Warm taupe origami stone
        "mat_rock_dark":      ((0.55, 0.54, 0.51, 1.0), 0.92, 0.0),  # Slate shadow paper facet
        "mat_paint_glossy":   ((0.98, 0.34, 0.28, 1.0), 0.14, 0.0),  # Wet acrylic paintballs
        "mat_flower_accent":  ((0.98, 0.78, 0.26, 1.0), 0.85, 0.0),  # Marigold paper flower
        "mat_pencil_yellow":  ((0.96, 0.76, 0.14, 1.0), 0.44, 0.0),  # Classic No.2 yellow craft pencil shaft
        "mat_pencil_pink":    ((0.93, 0.55, 0.59, 1.0), 0.92, 0.0),  # Matte rubber pink eraser
        "mat_pencil_ferrule": ((0.88, 0.72, 0.30, 1.0), 0.32, 0.65), # Crimped brass pencil ferrule
        "mat_pencil_wood":    ((0.88, 0.72, 0.50, 1.0), 0.86, 0.0),  # Sharpened cedar wood cone
        "mat_bunting_coral":  ((0.91, 0.29, 0.26, 1.0), 0.88, 0.0),  # Festive Coral bunting pennant
        "mat_bunting_cobalt": ((0.18, 0.45, 0.84, 1.0), 0.88, 0.0),  # Festive Cobalt bunting pennant
        "mat_bunting_string": ((0.64, 0.53, 0.39, 1.0), 0.90, 0.0),  # Craft baker's twine cord
    }
    return {k: get_or_create_material(k, col, r, m) for k, (col, r, m) in palette.items()}


def create_mesh_object(name: str, bm: bmesh.types.BMesh, material, collection=None, flat_shade=True, bevel_width=0.0):
    if bevel_width > 0.0 and len(bm.edges) > 0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel_width,
            segments=1,
            affect='EDGES',
            clamp_overlap=True,
        )
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    # Crisp flat-shaded origami look!
    for poly in mesh.polygons:
        poly.use_smooth = not flat_shade

    # Generate clean cubic box UVs so paper-grain textures wrap uniformly without stretching
    uv_layer = mesh.uv_layers.new(name="UVMap")
    for poly in mesh.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop_idx in poly.loop_indices:
            v = mesh.vertices[mesh.loops[loop_idx].vertex_index].co
            if az >= ax and az >= ay:
                u, w = v.x * 0.5, v.y * 0.5
            elif ax >= ay and ax >= az:
                u, w = v.y * 0.5, v.z * 0.5
            else:
                u, w = v.x * 0.5, v.z * 0.5
            uv_layer.data[loop_idx].uv = (u, w)

    obj = bpy.data.objects.new(name, mesh)
    if material is not None:
        obj.data.materials.append(material)
    target_col = collection if collection is not None else bpy.context.scene.collection
    target_col.objects.link(obj)
    return obj


def add_box(bm, size=(1, 1, 1), center=(0, 0, 0), rot=(0, 0, 0)):
    mat = Matrix.Translation(center) @ Euler(rot, 'XYZ').to_matrix().to_4x4() @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    bmesh.ops.create_cube(bm, size=1.0, matrix=mat)


def add_prism(bm, segments=8, radius1=0.5, radius2=0.5, depth=1.0, center=(0, 0, 0), rot=(0, 0, 0)):
    mat = Matrix.Translation(center) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segments,
        radius1=radius1,
        radius2=radius2,
        depth=depth,
        matrix=mat,
    )


def add_icosphere(bm, subdivisions=1, radius=0.5, scale=(1, 1, 1), center=(0, 0, 0), rot=(0, 0, 0)):
    mat = Matrix.Translation(center) @ Euler(rot, 'XYZ').to_matrix().to_4x4() @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
    bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=radius, matrix=mat)


def create_empty(name: str, location=(0, 0, 0), parent=None, collection=None):
    emp = bpy.data.objects.new(name, None)
    emp.location = location
    target_col = collection if collection is not None else bpy.context.scene.collection
    target_col.objects.link(emp)
    if parent is not None:
        emp.parent = parent
    return emp


def join_objects(objects, new_name: str, parent=None):
    """Joins a list of mesh objects preserving their separate material slots."""
    if not objects:
        return None
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    res = bpy.context.view_layer.objects.active
    res.name = new_name
    if parent is not None:
        res.parent = parent
    return res


def export_collection_to_glb(collection, filepath: str):
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    for obj in collection.all_objects:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_materials='EXPORT',
        export_normals=True,
        export_texcoords=True,
    )
    print(f"Exported GLB: {filepath} ({len(collection.all_objects)} objects)")
