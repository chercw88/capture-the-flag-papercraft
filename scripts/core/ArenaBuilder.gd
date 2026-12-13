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
var _dust_motes_mm: MultiMeshInstance3D
var _dust_motes_data: Array[Dictionary] = []
var _studio_prop_mat_cache: Dictionary = {}
var _time: float = 0.0


func build_arena() -> ArenaGrid:
	arena_grid = ArenaGrid.new()
	_setup_studio_lighting()
	_build_craft_table_and_floor()
	_build_diorama_tray_and_bounds()
	_build_tabletop_studio_props()
	_build_team_bases()
	_build_tactical_cover()
	_build_scenic_foliage()
	_build_sunlit_dust_motes()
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

	# Gentle floating sunlit studio dust motes & paper sparkles (1-draw-call WebGL2 MultiMesh)
	if is_instance_valid(_dust_motes_mm) and _dust_motes_mm.multimesh:
		var mm := _dust_motes_mm.multimesh
		for i in range(_dust_motes_data.size()):
			var d: Dictionary = _dust_motes_data[i]
			var base_pos: Vector3 = d["base"]
			var phase: float = d["phase"]
			var speed: float = d["speed"]
			var radius: float = d["radius"]
			var size_base: float = d["size"]
			var pos := Vector3(
				base_pos.x + sin(_time * speed * 0.65 + phase) * radius,
				base_pos.y + sin(_time * speed + phase * 1.7) * 0.55,
				base_pos.z + cos(_time * speed * 0.55 + phase * 1.2) * radius
			)
			var twinkle := 0.65 + 0.45 * sin(_time * (speed * 2.1) + phase * 2.3)
			var sc := size_base * twinkle
			var rot_y := _time * speed * 1.4 + phase
			var rot_x := _time * speed * 0.9 + phase * 0.7
			var b := Basis.from_euler(Vector3(rot_x, rot_y, 0.0)).scaled(Vector3.ONE * sc)
			mm.set_instance_transform(i, Transform3D(b, pos))


func _setup_studio_lighting() -> void:
	# Warm Sunlit Craft Studio WorldEnvironment (Filmic roll-off prevents blown-out whites!)
	var world_env := WorldEnvironment.new()
	var env := Environment.new()
	var sky := Sky.new()
	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color("#BFD9EC")
	sky_mat.sky_horizon_color = Color("#F2E3C9")
	sky_mat.ground_bottom_color = Color("#7A583B")
	sky_mat.ground_horizon_color = Color("#D8C09E")
	sky_mat.sun_angle_max = 26.0
	sky.sky_material = sky_mat

	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color("#D6C5B2")
	env.ambient_light_energy = 0.30
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.tonemap_exposure = 0.84
	env.tonemap_white = 5.0
	env.adjustment_enabled = true
	env.adjustment_contrast = 1.08
	env.adjustment_saturation = 1.11
	env.glow_enabled = true
	env.glow_intensity = 0.22
	env.glow_bloom = 0.05
	env.glow_hdr_threshold = 1.08
	world_env.environment = env
	add_child(world_env)

	# 1. Warm Key Sun Lamp (casts crisp tabletop diorama & craft desk shadows!)
	var sun := DirectionalLight3D.new()
	sun.name = "KeySunLight"
	sun.light_color = Color("#FFE8C8")
	sun.light_energy = 0.94
	sun.shadow_enabled = true
	sun.shadow_bias = 0.04
	sun.shadow_normal_bias = 1.2
	sun.shadow_blur = 1.65
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	sun.directional_shadow_max_distance = 86.0
	sun.rotation_degrees = Vector3(-50.0, -34.0, 0.0)
	add_child(sun)

	# 2. Cool Studio Sky Fill (adds rich cool-blue shadows to origami paper folds!)
	var fill := DirectionalLight3D.new()
	fill.name = "CoolFillLight"
	fill.light_color = Color("#96C4FF")
	fill.light_energy = 0.26
	fill.shadow_enabled = false
	fill.rotation_degrees = Vector3(-36.0, 142.0, 0.0)
	add_child(fill)

	# 3. Warm Back Rim Light (catches crisp white cardstock fold edges!)
	var rim := DirectionalLight3D.new()
	rim.name = "WarmRimLight"
	rim.light_color = Color("#FFD494")
	rim.light_energy = 0.18
	rim.shadow_enabled = false
	rim.rotation_degrees = Vector3(-24.0, 178.0, 0.0)
	add_child(rim)


func _build_craft_table_and_floor() -> void:
	# Surrounding Warm Studio Walnut Plank Craft Desk
	var table := MeshInstance3D.new()
	table.name = "CraftDesk"
	var t_mesh := PlaneMesh.new()
	t_mesh.size = Vector2(128.0, 96.0)
	table.mesh = t_mesh
	var t_mat := StandardMaterial3D.new()
	t_mat.albedo_texture = load("res://assets/textures/craft_table_albedo.png")
	t_mat.normal_enabled = true
	t_mat.normal_texture = load("res://assets/textures/craft_table_normal.png")
	t_mat.normal_scale = 0.65
	t_mat.uv1_scale = Vector3(8.0, 6.0, 1.0)
	t_mat.roughness = 0.64
	t_mat.specular_mode = BaseMaterial3D.SPECULAR_SCHLICK_GGX
	table.material_override = t_mat
	table.position = Vector3(0.0, -0.72, 0.0)
	add_child(table)

	# Self-Healing Studio Craft Cutting Mat framing the diorama tray with crisp ruler contrast!
	var mat_tex: Texture2D = load("res://assets/textures/craft_cutting_mat_albedo.png")
	if mat_tex:
		var cmat_node := MeshInstance3D.new()
		cmat_node.name = "CraftCuttingMat"
		var cmat_box := BoxMesh.new()
		cmat_box.size = Vector3(50.6, 0.05, 34.8)
		cmat_node.mesh = cmat_box
		var cmat_std := StandardMaterial3D.new()
		cmat_std.albedo_texture = mat_tex
		cmat_std.roughness = 0.86
		cmat_std.metallic = 0.0
		cmat_node.material_override = cmat_std
		cmat_node.position = Vector3(0.0, -0.695, 0.0)
		cmat_node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(cmat_node)

	# Playable 43.2m x 29.2m Layered Cardstock Diorama Floor (2048x2048)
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
	gmat.set_shader_parameter("normal_tile", 20.0)
	gmat.set_shader_parameter("normal_depth", 0.52)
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


func _build_tabletop_studio_props() -> void:
	# Pure decorative tabletop studio craft props outside the playable tray (zero collider / ArenaGrid impact!)
	var props_root := Node3D.new()
	props_root.name = "TabletopStudioProps"
	add_child(props_root)

	# 1. Giant Hexagonal Yellow Craft Pencil resting along the North-East studio craft desk!
	var pencil_scene: PackedScene = load("res://assets/models/prop_craft_pencil.glb")
	if pencil_scene:
		var pencil := pencil_scene.instantiate() as Node3D
		pencil.name = "StudioCraftPencil"
		pencil.position = Vector3(13.8, -0.67, -18.5)
		pencil.rotation.y = -0.18
		pencil.scale = Vector3.ONE * 1.15
		_apply_studio_prop_materials(pencil)
		props_root.add_child(pencil)
		_add_contact_shadow(Vector3(13.8, 0.0, -18.5), 17.5, 2.8, -0.18, -0.655)

	# 2. Giant Masking Tape Rolls resting beside the diorama tray (North-West hero + East desk accent)
	var tape_scene: PackedScene = load("res://assets/models/prop_tape_roll.glb")
	if tape_scene:
		var tape_nw := tape_scene.instantiate() as Node3D
		tape_nw.name = "StudioTapeRollNW"
		tape_nw.position = Vector3(-18.6, -0.67, -18.8)
		tape_nw.rotation.y = 0.58
		tape_nw.scale = Vector3.ONE * 1.12
		_apply_studio_prop_materials(tape_nw)
		props_root.add_child(tape_nw)
		_add_contact_shadow(Vector3(-18.6, 0.0, -18.8), 7.4, 7.4, 0.0, -0.655)

		var tape_east := tape_scene.instantiate() as Node3D
		tape_east.name = "StudioTapeRollEast"
		tape_east.position = Vector3(26.4, -0.71, 6.0)
		tape_east.rotation.y = 2.45
		tape_east.scale = Vector3.ONE * 0.92
		_apply_studio_prop_materials(tape_east)
		props_root.add_child(tape_east)
		_add_contact_shadow(Vector3(26.4, 0.0, 6.0), 6.0, 6.0, 0.0, -0.695)

	# 3. Festive Paper Bunting Banners framing the North diorama tray edge & both Team Base fortresses!
	var bunting_scene: PackedScene = load("res://assets/models/prop_bunting_banner.glb")
	if bunting_scene:
		var bunting_spots := [
			[Vector3(-11.8, 0.34, -15.18), 0.0, 1.0],
			[Vector3(0.0, 0.34, -15.18), 0.0, 1.0],
			[Vector3(11.8, 0.34, -15.18), 0.0, 1.0],
			[Vector3(-22.15, 0.34, 0.0), PI * 0.5, 1.0],
			[Vector3(22.15, 0.34, 0.0), -PI * 0.5, 1.0],
		]
		for idx in range(bunting_spots.size()):
			var b := bunting_scene.instantiate() as Node3D
			b.name = "BuntingBanner_%d" % idx
			b.position = bunting_spots[idx][0]
			b.rotation.y = bunting_spots[idx][1]
			b.scale = Vector3.ONE * float(bunting_spots[idx][2])
			_apply_studio_prop_materials(b)
			props_root.add_child(b)


func _build_sunlit_dust_motes() -> void:
	# Lightweight 1-draw-call WebGL2-safe floating sunlit dust motes & paper-gold sparkles!
	var count := 42
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.use_colors = true
	mm.instance_count = count

	var flake := BoxMesh.new()
	flake.size = Vector3(0.11, 0.11, 0.025)
	mm.mesh = flake

	var mat := StandardMaterial3D.new()
	mat.vertex_color_use_as_albedo = true
	mat.albedo_color = Color(1.0, 0.96, 0.85, 0.62)
	mat.emission_enabled = true
	mat.emission = Color("#FFE6B0")
	mat.emission_energy_multiplier = 0.75
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED

	_dust_motes_mm = MultiMeshInstance3D.new()
	_dust_motes_mm.name = "SunlitDustMotes"
	_dust_motes_mm.multimesh = mm
	_dust_motes_mm.material_override = mat
	_dust_motes_mm.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_dust_motes_mm)

	var palette := [
		Color(1.0, 0.96, 0.82, 0.65),
		Color(1.0, 0.89, 0.62, 0.58),
		Color(0.99, 0.98, 0.94, 0.55),
	]
	_dust_motes_data.clear()
	for i in range(count):
		# Deterministic golden-angle spread across the diorama volume so shots look consistently rich
		var fi := float(i)
		var u := fmod(fi * 0.6180339887, 1.0)
		var v := fmod(fi * 0.3819660113 + 0.17, 1.0)
		var h := fmod(fi * 0.7548776662 + 0.29, 1.0)
		var base_pos := Vector3(
			lerpf(-20.0, 20.0, u),
			lerpf(1.4, 7.2, h),
			lerpf(-13.5, 13.5, v)
		)
		var sc := lerpf(0.65, 1.35, fmod(fi * 0.43, 1.0))
		_dust_motes_data.append({
			"base": base_pos,
			"phase": fi * 1.37,
			"speed": lerpf(0.45, 0.95, fmod(fi * 0.29, 1.0)),
			"radius": lerpf(0.45, 1.15, fmod(fi * 0.53, 1.0)),
			"size": sc,
		})
		mm.set_instance_transform(i, Transform3D(Basis.IDENTITY.scaled(Vector3.ONE * sc), base_pos))
		mm.set_instance_color(i, palette[i % palette.size()])


func _apply_studio_prop_materials(root: Node) -> void:
	if root is MeshInstance3D:
		var mi := root as MeshInstance3D
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
		var mesh := mi.mesh
		if mesh:
			for i in range(mesh.get_surface_count()):
				var orig_mat := mi.get_active_material(i)
				var mname := "mat_paper_cream"
				if orig_mat and not orig_mat.resource_name.is_empty():
					mname = orig_mat.resource_name.split(".")[0]
				var pmat := _make_studio_prop_material(mname)
				mi.set_surface_override_material(i, pmat)
	for child in root.get_children():
		_apply_studio_prop_materials(child)


func _make_studio_prop_material(slot_name: String) -> ShaderMaterial:
	if _studio_prop_mat_cache.has(slot_name):
		return _studio_prop_mat_cache[slot_name]

	var custom_specs := {
		"mat_pencil_yellow":  {"col": Color("#EAB526"), "rough": 0.46, "metal": 0.0,  "grain": 0.14, "nrm": 0.24, "rim": 0.18},
		"mat_pencil_pink":    {"col": Color("#E38890"), "rough": 0.92, "metal": 0.0,  "grain": 0.26, "nrm": 0.48, "rim": 0.16},
		"mat_pencil_ferrule": {"col": Color("#D8AE48"), "rough": 0.34, "metal": 0.55, "grain": 0.08, "nrm": 0.16, "rim": 0.20},
		"mat_pencil_wood":    {"col": Color("#D9B182"), "rough": 0.86, "metal": 0.0,  "grain": 0.34, "nrm": 0.52, "rim": 0.14},
		"mat_bunting_coral":  {"col": GameState.COL_RED_PRIMARY,  "rough": 0.88, "metal": 0.0, "grain": 0.24, "nrm": 0.48, "rim": 0.28},
		"mat_bunting_cobalt": {"col": GameState.COL_BLUE_PRIMARY, "rough": 0.88, "metal": 0.0, "grain": 0.24, "nrm": 0.48, "rim": 0.28},
		"mat_bunting_string": {"col": Color("#9E8464"), "rough": 0.92, "metal": 0.0,  "grain": 0.28, "nrm": 0.42, "rim": 0.10},
	}

	if custom_specs.has(slot_name):
		var spec: Dictionary = custom_specs[slot_name]
		var mat := ShaderMaterial.new()
		mat.shader = GameState.paper_shader
		mat.set_shader_parameter("base_color", spec["col"])
		mat.set_shader_parameter("edge_paper_color", GameState.COL_PAPER_WHITE)
		mat.set_shader_parameter("paper_albedo_tex", GameState.paper_albedo)
		mat.set_shader_parameter("paper_normal_tex", GameState.paper_normal)
		mat.set_shader_parameter("grain_scale", 1.55)
		mat.set_shader_parameter("grain_strength", float(spec["grain"]))
		mat.set_shader_parameter("normal_strength", float(spec["nrm"]))
		mat.set_shader_parameter("roughness_val", float(spec["rough"]))
		mat.set_shader_parameter("metallic_val", float(spec["metal"]))
		mat.set_shader_parameter("paper_rim_strength", float(spec["rim"]))
		_studio_prop_mat_cache[slot_name] = mat
		return mat

	var std_mat := GameState.make_paper_material(slot_name, GameState.Team.RED, false)
	_studio_prop_mat_cache[slot_name] = std_mat
	return std_mat


func _add_contact_shadow(pos: Vector3, size_x: float, size_z: float = -1.0, rot_y: float = 0.0, y_height: float = 0.012) -> void:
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
	mi.position = Vector3(pos.x, y_height, pos.z)
	mi.rotation.y = rot_y
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)
