class_name ArenaBuilder
extends Node3D

## Builds the entire sunlit tabletop Paper-Craft Diorama Arena using Blender GLB models,
## custom paper shaders, warm studio lighting, soft contact shadows, and ArenaGrid obstacles.

var arena_grid: ArenaGrid
var red_base_pos := Vector3(-15.5, 0.0, 0.0)
var blue_base_pos := Vector3(15.5, 0.0, 0.0)
var red_spawns: Array[Vector3] = [
	Vector3(-13.8, 0.0, -3.4),
	Vector3(-13.8, 0.0, 3.4),
	Vector3(-14.6, 0.0, 0.0),
]
var blue_spawns: Array[Vector3] = [
	Vector3(13.8, 0.0, -3.4),
	Vector3(13.8, 0.0, 3.4),
	Vector3(14.6, 0.0, 0.0),
]

var _pinwheel_node: Node3D
var _sway_trees: Array[Dictionary] = []
var _capture_rings: Array[MeshInstance3D] = []
var _time: float = 0.0


func build_arena() -> ArenaGrid:
	arena_grid = ArenaGrid.new()
	_setup_studio_lighting()
	_build_craft_table_and_floor()
	_build_diorama_tray_and_bounds()
	_build_team_bases()
	_build_tactical_cover()
	_build_scenic_foliage()
	return arena_grid


func _process(delta: float) -> void:
	_time += delta
	if is_instance_valid(_pinwheel_node):
		_pinwheel_node.rotation.y += delta * 1.35

	# Subtle gentle craft-room breeze rustling origami trees & bushes
	for item in _sway_trees:
		var node: Node3D = item["node"]
		var phase: float = item["phase"]
		if is_instance_valid(node):
			node.rotation.z = sin(_time * 1.45 + phase) * 0.025
			node.rotation.x = cos(_time * 1.10 + phase * 1.3) * 0.018

	# Gentle pulse on team base capture rings
	for i in range(_capture_rings.size()):
		var ring := _capture_rings[i]
		if is_instance_valid(ring):
			var s := 1.0 + sin(_time * 2.6 + float(i) * PI) * 0.035
			ring.scale = Vector3(s, 1.0, s)


func _setup_studio_lighting() -> void:
	# Warm Sunlit Craft Studio WorldEnvironment
	var world_env := WorldEnvironment.new()
	var env := Environment.new()
	var sky := Sky.new()
	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color("#C8E0F0")
	sky_mat.sky_horizon_color = Color("#F5E8D2")
	sky_mat.ground_bottom_color = Color("#8C6A4A")
	sky_mat.ground_horizon_color = Color("#DEC8A8")
	sky_mat.sun_angle_max = 28.0
	sky.sky_material = sky_mat

	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color("#DCCAB4")
	env.ambient_light_energy = 0.32
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.tonemap_exposure = 0.86
	env.tonemap_white = 4.2
	env.adjustment_enabled = true
	env.adjustment_contrast = 1.07
	env.adjustment_saturation = 1.12
	env.glow_enabled = true
	env.glow_intensity = 0.28
	env.glow_bloom = 0.08
	env.glow_hdr_threshold = 0.94
	world_env.environment = env
	add_child(world_env)

	# 1. Warm Key Sun Lamp (casts crisp tabletop diorama shadows!)
	var sun := DirectionalLight3D.new()
	sun.name = "KeySunLight"
	sun.light_color = Color("#FFEBD0")
	sun.light_energy = 0.96
	sun.shadow_enabled = true
	sun.shadow_bias = 0.04
	sun.shadow_normal_bias = 1.2
	sun.shadow_blur = 1.5
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	sun.directional_shadow_max_distance = 72.0
	sun.rotation_degrees = Vector3(-52.0, -34.0, 0.0)
	add_child(sun)

	# 2. Cool Studio Sky Fill (adds rich cool-blue shadows to paper folds!)
	var fill := DirectionalLight3D.new()
	fill.name = "CoolFillLight"
	fill.light_color = Color("#9CC8FF")
	fill.light_energy = 0.24
	fill.shadow_enabled = false
	fill.rotation_degrees = Vector3(-38.0, 142.0, 0.0)
	add_child(fill)

	# 3. Warm Back Rim Light (catches crisp white cardstock fold edges!)
	var rim := DirectionalLight3D.new()
	rim.name = "WarmRimLight"
	rim.light_color = Color("#FFD699")
	rim.light_energy = 0.16
	rim.shadow_enabled = false
	rim.rotation_degrees = Vector3(-24.0, 178.0, 0.0)
	add_child(rim)


func _build_craft_table_and_floor() -> void:
	# Surrounding Honey-Oak Studio Craft Desk
	var table := MeshInstance3D.new()
	table.name = "CraftDesk"
	var t_mesh := PlaneMesh.new()
	t_mesh.size = Vector2(120.0, 90.0)
	table.mesh = t_mesh
	var t_mat := StandardMaterial3D.new()
	t_mat.albedo_texture = load("res://assets/textures/craft_table_albedo.png")
	t_mat.normal_enabled = true
	t_mat.normal_texture = load("res://assets/textures/craft_table_normal.png")
	t_mat.normal_scale = 0.55
	t_mat.uv1_scale = Vector3(10.0, 8.0, 1.0)
	t_mat.roughness = 0.72
	table.material_override = t_mat
	table.position = Vector3(0.0, -0.72, 0.0)
	add_child(table)

	# Playable 43.2m x 29.2m Layered Cardstock Diorama Floor
	var floor_body := StaticBody3D.new()
	floor_body.name = "ArenaFloor"
	floor_body.collision_layer = 1
	floor_body.collision_mask = 0
	var floor_mesh := MeshInstance3D.new()
	var plane := PlaneMesh.new()
	plane.size = Vector2(43.2, 29.2)
	floor_mesh.mesh = plane
	var gmat := ShaderMaterial.new()
	gmat.shader = load("res://shaders/ground_paper.gdshader")
	gmat.set_shader_parameter("arena_albedo_tex", load("res://assets/textures/arena_ground_albedo.png"))
	gmat.set_shader_parameter("paper_normal_tex", GameState.paper_normal)
	gmat.set_shader_parameter("normal_tile", 18.0)
	gmat.set_shader_parameter("normal_depth", 0.55)
	floor_mesh.material_override = gmat
	floor_body.add_child(floor_mesh)

	var col := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(46.0, 0.5, 32.0)
	col.shape = box
	col.position = Vector3(0.0, -0.25, 0.0)
	floor_body.add_child(col)
	add_child(floor_body)


func _build_diorama_tray_and_bounds() -> void:
	# Corrugated Cardboard Diorama Tray exported from Blender!
	var tray_scene: PackedScene = load("res://assets/models/diorama_tray.glb")
	if tray_scene:
		var tray := tray_scene.instantiate()
		GameState.apply_paper_materials(tray, GameState.Team.RED, false)
		add_child(tray)

	# Perimeter Paper-Craft Fence Sections framing North & South & Ends
	var fence_scene: PackedScene = load("res://assets/models/prop_fence_section.glb")
	if fence_scene:
		# North & South fences (10 segments each)
		for i in range(-5, 5):
			var fx := (float(i) + 0.5) * 4.1
			for sz in [-14.2, 14.2]:
				var f := fence_scene.instantiate() as Node3D
				f.position = Vector3(fx, 0.0, sz)
				f.rotation.y = 0.0 if sz < 0.0 else PI
				GameState.apply_paper_materials(f, GameState.Team.RED, false)
				add_child(f)
		# West & East fences (7 segments each)
		for j in range(-3, 4):
			var fz := float(j) * 4.05
			for sx in [-21.2, 21.2]:
				var f := fence_scene.instantiate() as Node3D
				f.position = Vector3(sx, 0.0, fz)
				f.rotation.y = PI * 0.5 if sx < 0.0 else -PI * 0.5
				GameState.apply_paper_materials(f, GameState.Team.RED, false)
				add_child(f)

	# Invisible smooth perimeter StaticBody walls so fighters & paintballs stay cleanly inside
	var walls_cfg := [
		[Vector3(0.0, 1.5, -14.0), Vector3(44.0, 3.0, 1.0)],
		[Vector3(0.0, 1.5, 14.0), Vector3(44.0, 3.0, 1.0)],
		[Vector3(-21.0, 1.5, 0.0), Vector3(1.0, 3.0, 30.0)],
		[Vector3(21.0, 1.5, 0.0), Vector3(1.0, 3.0, 30.0)],
	]
	for w in walls_cfg:
		var sb := StaticBody3D.new()
		sb.collision_layer = 2
		sb.collision_mask = 0
		var cs := CollisionShape3D.new()
		var bs := BoxShape3D.new()
		bs.size = w[1]
		cs.shape = bs
		sb.position = w[0]
		sb.add_child(cs)
		add_child(sb)


func _build_team_bases() -> void:
	var base_scene: PackedScene = load("res://assets/models/flag_base.glb")
	for cfg in [
		{"team": GameState.Team.RED, "pos": red_base_pos, "rot_y": -PI * 0.5},
		{"team": GameState.Team.BLUE, "pos": blue_base_pos, "rot_y": PI * 0.5},
	]:
		var team: int = cfg["team"]
		var pos: Vector3 = cfg["pos"]
		var rot_y: float = cfg["rot_y"]

		if base_scene:
			var b := base_scene.instantiate() as Node3D
			b.position = pos
			b.rotation.y = rot_y
			GameState.apply_paper_materials(b, team, false)
			add_child(b)

		_add_contact_shadow(pos, 4.6)

		# Subtle luminous paper-cut capture zone ring around each base!
		var ring_mi := MeshInstance3D.new()
		var torus := TorusMesh.new()
		torus.inner_radius = 2.22
		torus.outer_radius = 2.42
		torus.rings = 28
		torus.ring_segments = 8
		ring_mi.mesh = torus
		var rmat := StandardMaterial3D.new()
		rmat.albedo_color = GameState.get_team_color(team)
		rmat.emission_enabled = true
		rmat.emission = GameState.get_team_color(team)
		rmat.emission_energy_multiplier = 0.55
		rmat.roughness = 0.7
		ring_mi.material_override = rmat
		ring_mi.position = Vector3(pos.x, 0.04, pos.z)
		ring_mi.scale = Vector3(1.0, 0.15, 1.0)
		ring_mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(ring_mi)
		_capture_rings.append(ring_mi)

		# Solid collision only on the rear turret wall behind the flag so players freely walk over the pedestal!
		var rear_dir := -1.0 if team == GameState.Team.RED else 1.0
		var rear_pos := pos + Vector3(rear_dir * 1.25, 0.0, 0.0)
		_add_box_collider(rear_pos, Vector3(0.95, 2.2, 3.1), 0.0)
		arena_grid.register_box_obstacle(rear_pos, Vector2(0.55, 1.65), 0.0, 0.55)


func _build_tactical_cover() -> void:
	# 1. Centerpiece Origami Compass Monument + Spinning Paper Pinwheel at (0, 0, 0)
	var center_scene: PackedScene = load("res://assets/models/center_monument.glb")
	if center_scene:
		var mon := center_scene.instantiate() as Node3D
		mon.position = Vector3.ZERO
		GameState.apply_paper_materials(mon, GameState.Team.RED, false)
		add_child(mon)
		_pinwheel_node = mon.find_child("PinwheelSpinner", true, false) as Node3D
	_add_contact_shadow(Vector3.ZERO, 4.4)
	_add_cylinder_collider(Vector3.ZERO, 1.62, 2.0)
	arena_grid.register_circle_obstacle(Vector3.ZERO, 1.62, 0.65)

	# 2. Symmetric Corrugated Cardboard Barricade Walls (3-lane tactical CTF cover!)
	var wall_scene: PackedScene = load("res://assets/models/cover_cardboard_wall.glb")
	var wall_placements := [
		# Mid-North & Mid-South choke dividers
		[Vector3(0.0, 0.0, -7.8), 0.0],
		[Vector3(0.0, 0.0, 7.8), PI],
		# Coral forward angled bunkers
		[Vector3(-7.6, 0.0, -4.0), 0.32],
		[Vector3(-7.6, 0.0, 4.0), -0.32],
		# Cobalt mirror forward angled bunkers
		[Vector3(7.6, 0.0, -4.0), -0.32],
		[Vector3(7.6, 0.0, 4.0), 0.32],
		# Base front-shield low lane splitters
		[Vector3(-11.4, 0.0, 0.0), PI * 0.5],
		[Vector3(11.4, 0.0, 0.0), PI * 0.5],
	]
	for wp in wall_placements:
		var pos: Vector3 = wp[0]
		var ry: float = wp[1]
		if wall_scene:
			var w := wall_scene.instantiate() as Node3D
			w.position = pos
			w.rotation.y = ry
			GameState.apply_paper_materials(w, GameState.Team.RED, false)
			add_child(w)
		_add_contact_shadow(pos, 3.6, 1.35, ry)
		_add_box_collider(pos, Vector3(3.6, 1.6, 0.72), ry)
		arena_grid.register_box_obstacle(pos, Vector2(1.80, 0.42), ry, 0.68)

	# 3. Stacked Folded Paper Crates along North/South flanking routes
	var crate_scene: PackedScene = load("res://assets/models/cover_paper_crates.glb")
	var crate_placements := [
		[Vector3(-6.2, 0.0, -10.3), 0.25],
		[Vector3(6.2, 0.0, -10.3), -0.25],
		[Vector3(-6.2, 0.0, 10.3), -0.25],
		[Vector3(6.2, 0.0, 10.3), 0.25],
	]
	for cp in crate_placements:
		var pos: Vector3 = cp[0]
		var ry: float = cp[1]
		if crate_scene:
			var c := crate_scene.instantiate() as Node3D
			c.position = pos
			c.rotation.y = ry
			GameState.apply_paper_materials(c, GameState.Team.RED, false)
			add_child(c)
		_add_contact_shadow(pos, 2.9)
		_add_box_collider(pos, Vector3(2.4, 1.8, 1.7), ry)
		arena_grid.register_box_obstacle(pos, Vector2(1.22, 0.88), ry, 0.65)

	# 4. Faceted Origami Rock Clusters protecting diagonal base approaches
	var rock_scene: PackedScene = load("res://assets/models/cover_origami_rock.glb")
	var rock_placements := [
		[Vector3(-13.4, 0.0, -7.2), 0.4],
		[Vector3(-13.4, 0.0, 7.2), -0.4],
		[Vector3(13.4, 0.0, -7.2), 2.7],
		[Vector3(13.4, 0.0, 7.2), -2.7],
	]
	for rp in rock_placements:
		var pos: Vector3 = rp[0]
		var ry: float = rp[1]
		if rock_scene:
			var r := rock_scene.instantiate() as Node3D
			r.position = pos
			r.rotation.y = ry
			GameState.apply_paper_materials(r, GameState.Team.RED, false)
			add_child(r)
		_add_contact_shadow(pos, 3.1)
		_add_cylinder_collider(pos, 1.38, 1.7)
		arena_grid.register_circle_obstacle(pos, 1.38, 0.65)


func _build_scenic_foliage() -> void:
	# Origami Pine Trees & Paper Blossoming Bushes around diorama borders (pure papercraft charm!)
	var tree_scene: PackedScene = load("res://assets/models/prop_origami_tree.glb")
	var bush_scene: PackedScene = load("res://assets/models/prop_paper_bush.glb")

	var tree_spots := [
		[Vector3(-19.2, 0.0, -11.6), 1.15],
		[Vector3(-16.8, 0.0, -12.3), 0.92],
		[Vector3(-19.2, 0.0, 11.6), 1.10],
		[Vector3(-16.8, 0.0, 12.3), 0.88],
		[Vector3(19.2, 0.0, -11.6), 1.15],
		[Vector3(16.8, 0.0, -12.3), 0.92],
		[Vector3(19.2, 0.0, 11.6), 1.10],
		[Vector3(16.8, 0.0, 12.3), 0.88],
		[Vector3(-2.6, 0.0, -12.4), 1.05],
		[Vector3(2.6, 0.0, -12.4), 0.95],
		[Vector3(-2.6, 0.0, 12.4), 1.05],
		[Vector3(2.6, 0.0, 12.4), 0.95],
		[Vector3(-10.5, 0.0, -12.3), 0.85],
		[Vector3(10.5, 0.0, -12.3), 0.85],
		[Vector3(-10.5, 0.0, 12.3), 0.85],
		[Vector3(10.5, 0.0, 12.3), 0.85],
	]
	for idx in range(tree_spots.size()):
		var pos: Vector3 = tree_spots[idx][0]
		var sc: float = tree_spots[idx][1]
		if tree_scene:
			var t := tree_scene.instantiate() as Node3D
			t.position = pos
			t.rotation.y = float(idx) * 1.1
			t.scale = Vector3.ONE * sc
			GameState.apply_paper_materials(t, GameState.Team.RED, false)
			add_child(t)
			_sway_trees.append({"node": t, "phase": float(idx) * 0.9})
		_add_contact_shadow(pos, 2.2 * sc)
		_add_cylinder_collider(pos, 0.65 * sc, 2.5)
		arena_grid.register_circle_obstacle(pos, 0.72 * sc, 0.55)

	var bush_spots := [
		Vector3(-18.6, 0.0, -8.5), Vector3(-18.6, 0.0, 8.5),
		Vector3(18.6, 0.0, -8.5), Vector3(18.6, 0.0, 8.5),
		Vector3(-12.2, 0.0, -11.8), Vector3(12.2, 0.0, -11.8),
		Vector3(-12.2, 0.0, 11.8), Vector3(12.2, 0.0, 11.8),
		Vector3(0.0, 0.0, -12.5), Vector3(0.0, 0.0, 12.5),
	]
	for idx in range(bush_spots.size()):
		var pos: Vector3 = bush_spots[idx]
		if bush_scene:
			var b := bush_scene.instantiate() as Node3D
			b.position = pos
			b.rotation.y = float(idx) * 1.7
			b.scale = Vector3.ONE * randf_range(0.88, 1.15)
			GameState.apply_paper_materials(b, GameState.Team.RED, false)
			add_child(b)
			_sway_trees.append({"node": b, "phase": float(idx) * 1.3 + 2.0})
		_add_contact_shadow(pos, 1.6)


func _add_box_collider(pos: Vector3, size: Vector3, rot_y: float) -> void:
	var sb := StaticBody3D.new()
	sb.collision_layer = 2
	sb.collision_mask = 0
	sb.position = Vector3(pos.x, size.y * 0.5, pos.z)
	sb.rotation.y = rot_y
	var cs := CollisionShape3D.new()
	var bs := BoxShape3D.new()
	bs.size = size
	cs.shape = bs
	sb.add_child(cs)
	add_child(sb)


func _add_cylinder_collider(pos: Vector3, radius: float, height: float) -> void:
	var sb := StaticBody3D.new()
	sb.collision_layer = 2
	sb.collision_mask = 0
	sb.position = Vector3(pos.x, height * 0.5, pos.z)
	var cs := CollisionShape3D.new()
	var cy := CylinderShape3D.new()
	cy.radius = radius
	cy.height = height
	cs.shape = cy
	sb.add_child(cs)
	add_child(sb)


func _add_contact_shadow(pos: Vector3, size_x: float, size_z: float = -1.0, rot_y: float = 0.0) -> void:
	if size_z < 0.0:
		size_z = size_x
	var mi := MeshInstance3D.new()
	var q := QuadMesh.new()
	q.size = Vector2(size_x, size_z)
	q.orientation = PlaneMesh.FACE_Y
	mi.mesh = q
	var mat := StandardMaterial3D.new()
	mat.albedo_texture = GameState.contact_shadow_tex
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	mi.material_override = mat
	mi.position = Vector3(pos.x, 0.012, pos.z)
	mi.rotation.y = rot_y
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)
