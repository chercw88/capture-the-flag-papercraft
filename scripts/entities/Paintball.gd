class_name Paintball
extends Node3D

## High-speed arcing glossy paintball projectile with swept raycast hit detection,
## vibrant glowing paint trail, and persistent glossy floor splatters on impact.

var team: int = GameState.Team.RED
var shooter: Node3D = null
var velocity: Vector3 = Vector3.ZERO
var damage: float = 20.0
var max_life: float = 1.15

var _age: float = 0.0
var _splat_mgr: SplatManager
var _trail_mesh: MeshInstance3D


func setup(start_pos: Vector3, dir: Vector3, p_team: int, p_shooter: Node3D, splat_mgr: SplatManager) -> void:
	team = p_team
	shooter = p_shooter
	_splat_mgr = splat_mgr
	position = start_pos
	var flat_dir := Vector3(dir.x, 0.0, dir.z).normalized()
	velocity = flat_dir * 26.5 + Vector3(0.0, 1.35, 0.0)

	# Glossy wet paintball core sphere
	var ball := MeshInstance3D.new()
	var sph := SphereMesh.new()
	sph.radius = 0.16
	sph.height = 0.32
	sph.radial_segments = 10
	sph.rings = 6
	ball.mesh = sph
	var mat := StandardMaterial3D.new()
	var col := GameState.get_team_paint_color(team)
	mat.albedo_color = col
	mat.roughness = 0.12
	mat.metallic_specular = 0.85
	mat.emission_enabled = true
	mat.emission = col
	mat.emission_energy_multiplier = 0.45
	ball.material_override = mat
	ball.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	add_child(ball)

	# Elongated glossy paint streak behind the ball for crisp readability from top-down!
	_trail_mesh = MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.top_radius = 0.11
	cyl.bottom_radius = 0.02
	cyl.height = 0.72
	cyl.radial_segments = 6
	_trail_mesh.mesh = cyl
	var tmat := StandardMaterial3D.new()
	tmat.albedo_color = Color(col.r, col.g, col.b, 0.62)
	tmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	tmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_trail_mesh.material_override = tmat
	_trail_mesh.rotation.x = PI * 0.5
	_trail_mesh.position = Vector3(0.0, 0.0, 0.36)
	_trail_mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_trail_mesh)

	if flat_dir.length_squared() > 0.001:
		look_at(start_pos + flat_dir, Vector3.UP)


func _physics_process(delta: float) -> void:
	_age += delta
	if _age >= max_life:
		_impact(position, null)
		return

	velocity.y -= 5.8 * delta
	var prev_pos := global_position
	var next_pos := prev_pos + velocity * delta

	# Swept raycast against world cover (layer 2) and fighters (layer 4)
	var space := get_world_3d().direct_space_state
	var query := PhysicsRayQueryParameters3D.create(prev_pos, next_pos)
	query.collision_mask = 2 | 4
	if is_instance_valid(shooter) and shooter is CollisionObject3D:
		query.exclude = [(shooter as CollisionObject3D).get_rid()]
	var hit := space.intersect_ray(query)

	if not hit.is_empty():
		var collider: Object = hit["collider"]
		var hit_pos: Vector3 = hit["position"]
		if collider is Fighter:
			var target := collider as Fighter
			if target.team == team or not target.is_alive:
				# Pass cleanly through teammates or defeated fighters
				global_position = next_pos
				return
			target.take_paintball_hit(damage, team, shooter, velocity.normalized())
			_impact(hit_pos, target)
			return
		else:
			_impact(hit_pos, null)
			return

	global_position = next_pos
	if global_position.y <= 0.14:
		_impact(Vector3(global_position.x, 0.14, global_position.z), null)


func _impact(pos: Vector3, hit_fighter: Fighter) -> void:
	if is_instance_valid(_splat_mgr):
		var splat_radius := 1.15 if hit_fighter != null else 0.92
		_splat_mgr.spawn_floor_splat(pos, team, splat_radius)
		_splat_mgr.spawn_paint_splash(pos, team, 8 if hit_fighter != null else 5)
	AudioManager.play_sfx("splat", -11.0 if hit_fighter == null else -6.0, 0.14)
	queue_free()
