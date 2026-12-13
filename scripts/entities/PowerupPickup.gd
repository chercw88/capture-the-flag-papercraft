class_name PowerupPickup
extends Node3D

## Collectible Random Map Origami Superpower Pickup.
## Supports 4 tactile superpowers: IMMUNITY, TWIN_SHOT, OBSTACLE_JUMP, and TURBO.
## Loads Blender prop_powerup_star.glb when available, with a crisp procedural
## faceted origami star/crystal fallback, glowing floor beacon ring, and 3D billboard badge.

enum Type {
	IMMUNITY = 0,
	TWIN_SHOT = 1,
	OBSTACLE_JUMP = 2,
	TURBO = 3,
}

const PICKUP_RADIUS: float = 1.65
const STAR_GLB_PATH: String = "res://assets/models/prop_powerup_star.glb"

var powerup_type: int = Type.IMMUNITY
var is_collected: bool = false
var spawn_slot_idx: int = -1

var _spin_root: Node3D
var _floor_ring: MeshInstance3D
var _badge_lbl: Label3D
var _anim_t: float = 0.0


static func get_info(ptype: int) -> Dictionary:
	match ptype:
		Type.IMMUNITY:
			return {
				"id": "IMMUNITY",
				"hud_label": "IMMUNITY",
				"badge": "IMMUNITY",
				"duration": 5.0,
				"color": Color("#F5C23B"),
			}
		Type.TWIN_SHOT:
			return {
				"id": "TWIN_SHOT",
				"hud_label": "2x PAINTBALL",
				"badge": "2x FIRE",
				"duration": 8.0,
				"color": Color("#FF5C4D"),
			}
		Type.OBSTACLE_JUMP:
			return {
				"id": "OBSTACLE_JUMP",
				"hud_label": "OBSTACLE JUMP",
				"badge": "JUMP",
				"duration": 9.0,
				"color": Color("#3CD4A0"),
			}
		Type.TURBO:
			return {
				"id": "TURBO",
				"hud_label": "TURBO",
				"badge": "TURBO",
				"duration": 6.5,
				"color": Color("#36B5FF"),
			}
	return {
		"id": "IMMUNITY",
		"hud_label": "IMMUNITY",
		"badge": "IMMUNITY",
		"duration": 5.0,
		"color": Color("#F5C23B"),
	}


func setup(p_type: int, world_pos: Vector3, slot_idx: int = -1) -> void:
	powerup_type = clampi(p_type, 0, 3)
	spawn_slot_idx = slot_idx
	is_collected = false
	position = Vector3(world_pos.x, 0.0, world_pos.z)
	_anim_t = randf() * TAU

	var info := get_info(powerup_type)
	var accent: Color = info["color"]
	var badge_text: String = info["badge"]

	# Soft tabletop contact shadow
	var shadow := MeshInstance3D.new()
	var sq := QuadMesh.new()
	sq.size = Vector2(1.9, 1.9)
	sq.orientation = PlaneMesh.FACE_Y
	shadow.mesh = sq
	var smat := StandardMaterial3D.new()
	smat.albedo_texture = GameState.contact_shadow_tex
	smat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	smat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	smat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	shadow.material_override = smat
	shadow.position = Vector3(0.0, 0.016, 0.0)
	shadow.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(shadow)

	# Glowing colored floor ring + subtle translucent pad
	_floor_ring = MeshInstance3D.new()
	var tor := TorusMesh.new()
	tor.inner_radius = 0.72
	tor.outer_radius = 0.90
	tor.rings = 28
	tor.ring_segments = 8
	_floor_ring.mesh = tor
	var rmat := StandardMaterial3D.new()
	rmat.albedo_color = accent
	rmat.emission_enabled = true
	rmat.emission = accent
	rmat.emission_energy_multiplier = 1.15
	rmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_floor_ring.material_override = rmat
	_floor_ring.scale = Vector3(1.0, 0.16, 1.0)
	_floor_ring.position = Vector3(0.0, 0.042, 0.0)
	_floor_ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_floor_ring)

	var pad := MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.top_radius = 0.70
	cyl.bottom_radius = 0.70
	cyl.height = 0.02
	cyl.radial_segments = 16
	pad.mesh = cyl
	var pmat := StandardMaterial3D.new()
	pmat.albedo_color = Color(accent.r, accent.g, accent.b, 0.24)
	pmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	pmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	pmat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	pad.material_override = pmat
	pad.position = Vector3(0.0, 0.025, 0.0)
	pad.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(pad)

	# Bobbing & spinning origami star/crystal container
	_spin_root = Node3D.new()
	_spin_root.position = Vector3(0.0, 0.95, 0.0)
	add_child(_spin_root)

	var loaded_glb := false
	if ResourceLoader.exists(STAR_GLB_PATH):
		var scene: PackedScene = load(STAR_GLB_PATH)
		if scene:
			var inst := scene.instantiate() as Node3D
			if inst:
				_spin_root.add_child(inst)
				_tint_glb_recursive(inst, accent)
				loaded_glb = true

	if not loaded_glb:
		_build_procedural_origami_star(_spin_root, accent)

	# Crisp floating billboard 3D name badge
	_badge_lbl = Label3D.new()
	_badge_lbl.text = badge_text
	_badge_lbl.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	_badge_lbl.no_depth_test = true
	_badge_lbl.render_priority = 6
	_badge_lbl.pixel_size = 0.0105
	_badge_lbl.font_size = 46
	_badge_lbl.outline_size = 15
	_badge_lbl.modulate = accent.lerp(Color.WHITE, 0.35)
	_badge_lbl.outline_modulate = GameState.COL_DARK_INK
	if GameState.font_display != null:
		_badge_lbl.font = GameState.font_display
	_badge_lbl.position = Vector3(0.0, 2.05, 0.0)
	add_child(_badge_lbl)

	# Joyful pop-in scale animation
	scale = Vector3(0.12, 0.05, 0.12)
	var tw := create_tween()
	tw.tween_property(self, "scale", Vector3.ONE, 0.34).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)


func _tint_glb_recursive(node: Node, accent: Color) -> void:
	if node is MeshInstance3D:
		var mi := node as MeshInstance3D
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
		var mesh := mi.mesh
		if mesh:
			var sc := mesh.get_surface_count()
			for i in range(sc):
				var orig_mat := mi.get_active_material(i)
				var mname := ""
				if orig_mat and not orig_mat.resource_name.is_empty():
					mname = orig_mat.resource_name.split(".")[0]
				if mname == "mat_paper_white":
					var wmat := StandardMaterial3D.new()
					wmat.albedo_color = GameState.COL_PAPER_WHITE
					wmat.roughness = 0.65
					wmat.emission_enabled = true
					wmat.emission = accent.lerp(Color.WHITE, 0.72)
					wmat.emission_energy_multiplier = 0.35
					mi.set_surface_override_material(i, wmat)
				else:
					var mat := StandardMaterial3D.new()
					mat.albedo_color = accent
					mat.roughness = 0.32
					mat.metallic = 0.24
					mat.emission_enabled = true
					mat.emission = accent
					mat.emission_energy_multiplier = 0.58
					mi.set_surface_override_material(i, mat)
	for child in node.get_children():
		_tint_glb_recursive(child, accent)


func _build_procedural_origami_star(parent: Node3D, accent: Color) -> void:
	"""Builds a crisp multi-faceted folded origami crystal star when GLB is unavailable."""
	var main_mat := StandardMaterial3D.new()
	main_mat.albedo_color = accent
	main_mat.roughness = 0.38
	main_mat.metallic = 0.18
	main_mat.emission_enabled = true
	main_mat.emission = accent
	main_mat.emission_energy_multiplier = 0.52

	var trim_mat := StandardMaterial3D.new()
	trim_mat.albedo_color = GameState.COL_PAPER_WHITE
	trim_mat.roughness = 0.65
	trim_mat.emission_enabled = true
	trim_mat.emission = accent.lerp(Color.WHITE, 0.65)
	trim_mat.emission_energy_multiplier = 0.38

	# Primary diamond octahedron core (faceted sphere with 4 radial segments, 2 rings)
	var core := MeshInstance3D.new()
	var oct := SphereMesh.new()
	oct.radius = 0.52
	oct.height = 1.12
	oct.radial_segments = 4
	oct.rings = 1
	core.mesh = oct
	core.material_override = main_mat
	core.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	parent.add_child(core)

	# Second interlocking rotated origami star layer (8-point silhouette)
	var cross_star := MeshInstance3D.new()
	var oct2 := SphereMesh.new()
	oct2.radius = 0.48
	oct2.height = 0.78
	oct2.radial_segments = 4
	oct2.rings = 1
	cross_star.mesh = oct2
	cross_star.rotation_degrees = Vector3(0.0, 45.0, 0.0)
	cross_star.material_override = trim_mat
	cross_star.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	parent.add_child(cross_star)

	# Equatorial folded paper band accent
	var band := MeshInstance3D.new()
	var bmesh := BoxMesh.new()
	bmesh.size = Vector3(0.76, 0.12, 0.76)
	band.mesh = bmesh
	band.rotation_degrees = Vector3(0.0, 22.5, 0.0)
	band.material_override = main_mat
	parent.add_child(band)


func _process(delta: float) -> void:
	if is_collected:
		return
	var dt := minf(delta, 0.05)
	_anim_t += dt

	if is_instance_valid(_spin_root):
		_spin_root.position.y = 0.96 + sin(_anim_t * 3.2) * 0.20
		_spin_root.rotation.y += dt * 2.15
		_spin_root.rotation.z = sin(_anim_t * 2.3) * 0.14

	if is_instance_valid(_floor_ring):
		var pulse := 1.0 + sin(_anim_t * 4.2) * 0.08
		_floor_ring.scale = Vector3(pulse, 0.16, pulse)

	if is_instance_valid(_badge_lbl):
		_badge_lbl.position.y = 2.05 + sin(_anim_t * 3.2 + 0.5) * 0.12
