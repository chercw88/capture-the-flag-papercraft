class_name SplatManager
extends Node3D

## Manages persistent glossy paintball splatters on the paper arena,
## wet paint splash droplets, paper-dash flutter scraps, and festive confetti bursts!

const MAX_SPLATS: int = 160

var _splat_shader: Shader
var _splat_quad: QuadMesh
var _splats: Array[MeshInstance3D] = []
var _splat_cursor: int = 0
var _y_layer: float = 0.0

# Lightweight animated 3D scrap/droplet pool (zero GC hiccups on mobile!)
var _particles: Array[Dictionary] = []
var _droplet_mesh: SphereMesh
var _confetti_mesh: BoxMesh


func _ready() -> void:
	_splat_shader = load("res://shaders/paint_splat.gdshader")
	_splat_quad = QuadMesh.new()
	_splat_quad.size = Vector2(1.0, 1.0)
	_splat_quad.orientation = PlaneMesh.FACE_Y

	_droplet_mesh = SphereMesh.new()
	_droplet_mesh.radius = 0.08
	_droplet_mesh.height = 0.16
	_droplet_mesh.radial_segments = 6
	_droplet_mesh.rings = 4

	_confetti_mesh = BoxMesh.new()
	_confetti_mesh.size = Vector3(0.20, 0.025, 0.14)


func _process(delta: float) -> void:
	var i := _particles.size() - 1
	while i >= 0:
		var p := _particles[i]
		p["age"] += delta
		var mi: MeshInstance3D = p["node"]
		if p["age"] >= p["life"] or not is_instance_valid(mi):
			if is_instance_valid(mi):
				mi.queue_free()
			_particles.remove_at(i)
		else:
			var vel: Vector3 = p["vel"]
			vel.y -= float(p["grav"]) * delta
			if p["drag"] > 0.0:
				vel *= maxf(0.0, 1.0 - float(p["drag"]) * delta)
			p["vel"] = vel
			mi.position += vel * delta
			if mi.position.y < 0.04:
				mi.position.y = 0.04
				vel.y = 0.0
				vel.x *= 0.6
				vel.z *= 0.6
				p["vel"] = vel
			mi.rotation += (p["spin"] as Vector3) * delta
			var ratio := float(p["age"]) / float(p["life"])
			var s := float(p["scale"]) * (1.0 - maxf(0.0, (ratio - 0.65) / 0.35))
			mi.scale = Vector3.ONE * maxf(0.01, s)
		i -= 1


func clear_all_splats() -> void:
	for s in _splats:
		if is_instance_valid(s):
			s.queue_free()
	_splats.clear()
	_splat_cursor = 0
	_y_layer = 0.0


func spawn_floor_splat(world_pos: Vector3, team: int, radius: float = 1.05) -> void:
	_y_layer = fmod(_y_layer + 0.0005, 0.032)
	var pos := Vector3(
		clampf(world_pos.x, -GameState.ARENA_HALF_W + 0.6, GameState.ARENA_HALF_W - 0.6),
		0.022 + _y_layer,
		clampf(world_pos.z, -GameState.ARENA_HALF_D + 0.6, GameState.ARENA_HALF_D - 0.6)
	)

	var mi: MeshInstance3D
	if _splats.size() < MAX_SPLATS:
		mi = MeshInstance3D.new()
		mi.mesh = _splat_quad
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		var smat := ShaderMaterial.new()
		smat.shader = _splat_shader
		mi.material_override = smat
		add_child(mi)
		_splats.append(mi)
	else:
		mi = _splats[_splat_cursor]
		_splat_cursor = (_splat_cursor + 1) % MAX_SPLATS

	var mat := mi.material_override as ShaderMaterial
	var tex_idx := randi() % GameState.splat_textures.size()
	mat.set_shader_parameter("splat_tex", GameState.splat_textures[tex_idx])
	var paint_col := GameState.get_team_paint_color(team)
	# Subtle hue/value variation per splatter for rich painterliness!
	paint_col = paint_col.lightened(randf_range(-0.06, 0.09))
	mat.set_shader_parameter("paint_color", paint_col)
	mat.set_shader_parameter("opacity", randf_range(0.88, 0.98))

	mi.position = pos
	mi.rotation = Vector3(0.0, randf() * TAU, 0.0)
	var final_s := radius * randf_range(0.82, 1.24)
	mi.scale = Vector3.ONE * (final_s * 0.25)
	var tw := create_tween()
	tw.tween_property(mi, "scale", Vector3(final_s, 1.0, final_s), 0.14).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)


func spawn_paint_splash(world_pos: Vector3, team: int, count: int = 8) -> void:
	var mat := StandardMaterial3D.new()
	mat.albedo_color = GameState.get_team_paint_color(team)
	mat.roughness = 0.15
	mat.emission_enabled = true
	mat.emission = mat.albedo_color * 0.25

	for i in range(count):
		var mi := MeshInstance3D.new()
		mi.mesh = _droplet_mesh
		mi.material_override = mat
		mi.position = world_pos + Vector3(randf_range(-0.15, 0.15), randf_range(0.05, 0.25), randf_range(-0.15, 0.15))
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(mi)
		var ang := randf() * TAU
		var spd := randf_range(2.2, 6.2)
		_particles.append({
			"node": mi,
			"vel": Vector3(cos(ang) * spd, randf_range(2.6, 5.5), sin(ang) * spd),
			"spin": Vector3(randf_range(-8, 8), randf_range(-8, 8), randf_range(-8, 8)),
			"grav": 16.0,
			"drag": 0.4,
			"age": 0.0,
			"life": randf_range(0.32, 0.56),
			"scale": randf_range(0.7, 1.45)
		})


func spawn_confetti_burst(world_pos: Vector3, team: int, count: int = 24, celebratory: bool = false) -> void:
	var palette := [
		GameState.get_team_color(team),
		GameState.get_team_secondary(team),
		GameState.COL_GOLD,
		GameState.COL_PAPER_WHITE,
		GameState.COL_FOLIAGE_LIGHT
	]
	for i in range(count):
		var mi := MeshInstance3D.new()
		mi.mesh = _confetti_mesh
		var mat := StandardMaterial3D.new()
		mat.albedo_color = palette[i % palette.size()]
		mat.roughness = 0.85
		mat.cull_mode = BaseMaterial3D.CULL_DISABLED
		mi.material_override = mat
		mi.position = world_pos + Vector3(randf_range(-0.3, 0.3), randf_range(0.4, 1.2), randf_range(-0.3, 0.3))
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(mi)

		var ang := randf() * TAU
		var spd := randf_range(3.2, 8.8) if celebratory else randf_range(2.0, 5.4)
		var up := randf_range(7.0, 12.5) if celebratory else randf_range(4.2, 7.8)
		_particles.append({
			"node": mi,
			"vel": Vector3(cos(ang) * spd, up, sin(ang) * spd),
			"spin": Vector3(randf_range(-12, 12), randf_range(-10, 10), randf_range(-12, 12)),
			"grav": 7.8,
			"drag": 2.4,
			"age": 0.0,
			"life": randf_range(1.1, 1.9) if celebratory else randf_range(0.65, 1.15),
			"scale": randf_range(0.9, 1.65) if celebratory else randf_range(0.75, 1.25)
		})


func spawn_dash_scrap(world_pos: Vector3, team: int) -> void:
	var mi := MeshInstance3D.new()
	mi.mesh = _confetti_mesh
	var mat := StandardMaterial3D.new()
	mat.albedo_color = GameState.COL_PAPER_WHITE if randf() < 0.5 else GameState.get_team_secondary(team)
	mat.roughness = 0.88
	mi.material_override = mat
	mi.position = world_pos + Vector3(randf_range(-0.25, 0.25), randf_range(0.25, 0.7), randf_range(-0.25, 0.25))
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)
	_particles.append({
		"node": mi,
		"vel": Vector3(randf_range(-1.4, 1.4), randf_range(1.2, 2.8), randf_range(-1.4, 1.4)),
		"spin": Vector3(randf_range(-9, 9), randf_range(-9, 9), randf_range(-9, 9)),
		"grav": 4.0,
		"drag": 3.0,
		"age": 0.0,
		"life": 0.42,
		"scale": 1.1
	})
