class_name Paintball
extends Node3D

## High-speed arcing glossy paintball projectile with rock-solid swept hit detection,
## smooth render-rate interpolation, vibrant paint trail, and persistent floor splatters.

const SPEED: float = 22.5
const INITIAL_UP_VEL: float = 0.55
const GRAVITY: float = 2.31
const BALL_RADIUS: float = 0.16
const FIGHTER_HIT_RADIUS: float = 0.78  # 0.50m fighter body + 0.28m crisp manual-aim paintball envelope
const FLOOR_IMPACT_Y: float = 0.14

var team: int = GameState.Team.RED
var shooter: Node3D = null
var velocity: Vector3 = Vector3.ZERO
var damage: float = 20.0
var max_life: float = 1.35

var _age: float = 0.0
var _splat_mgr: SplatManager
var _visual_root: Node3D
var _trail_mesh: MeshInstance3D
var _prev_phys_pos: Vector3 = Vector3.ZERO
var _curr_phys_pos: Vector3 = Vector3.ZERO
var _visual_offset: Vector3 = Vector3.ZERO
var _impacted: bool = false


func setup(
	start_pos: Vector3,
	dir: Vector3,
	p_team: int,
	p_shooter: Node3D,
	splat_mgr: SplatManager,
	visual_start_pos: Vector3 = Vector3.INF,
	p_damage: float = 20.0
) -> void:
	team = p_team
	shooter = p_shooter
	_splat_mgr = splat_mgr
	damage = p_damage
	position = start_pos
	_prev_phys_pos = start_pos
	_curr_phys_pos = start_pos

	if visual_start_pos.is_finite() and start_pos.distance_to(visual_start_pos) < 2.2:
		_visual_offset = visual_start_pos - start_pos
	else:
		_visual_offset = Vector3.ZERO

	var flat_dir := Vector3(dir.x, 0.0, dir.z)
	if flat_dir.length_squared() < 0.0001:
		flat_dir = Vector3.RIGHT
	else:
		flat_dir = flat_dir.normalized()
	velocity = flat_dir * SPEED + Vector3(0.0, INITIAL_UP_VEL, 0.0)

	_visual_root = Node3D.new()
	_visual_root.top_level = true
	add_child(_visual_root)

	# Glossy wet paintball core sphere
	var ball := MeshInstance3D.new()
	var sph := SphereMesh.new()
	sph.radius = BALL_RADIUS
	sph.height = BALL_RADIUS * 2.0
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
	_visual_root.add_child(ball)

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
	_visual_root.add_child(_trail_mesh)

	_visual_root.global_position = start_pos + _visual_offset
	if flat_dir.length_squared() > 0.001:
		_visual_root.rotation = Vector3(0.0, atan2(-flat_dir.x, -flat_dir.z), 0.0)


func _process(delta: float) -> void:
	if _impacted or not is_instance_valid(_visual_root):
		return
	var dt := minf(delta, 0.05)
	_visual_offset = _visual_offset.lerp(Vector3.ZERO, 1.0 - exp(-28.0 * dt))
	var frac := clampf(Engine.get_physics_interpolation_fraction(), 0.0, 1.0)
	var interp_pos := _prev_phys_pos.lerp(_curr_phys_pos, frac) + _visual_offset
	_visual_root.global_position = interp_pos
	var flat_v := Vector3(velocity.x, 0.0, velocity.z)
	if flat_v.length_squared() > 0.01:
		_visual_root.rotation = Vector3(0.0, atan2(-flat_v.x, -flat_v.z), 0.0)


func _physics_process(delta: float) -> void:
	if _impacted:
		return

	_age += delta
	if _age >= max_life:
		_impact(global_position, null)
		return

	velocity.y -= GRAVITY * delta
	var prev_pos := global_position
	var next_pos := prev_pos + velocity * delta
	_prev_phys_pos = prev_pos

	var space := get_world_3d().direct_space_state

	# 1. Check solid cover/walls first (layer 2) so cover reliably blocks shots
	var seg_end := next_pos
	var hit_wall := false
	if prev_pos.distance_squared_to(next_pos) > 0.000001:
		var wall_q := PhysicsRayQueryParameters3D.create(prev_pos, next_pos)
		wall_q.collision_mask = 2
		wall_q.hit_from_inside = true
		var wall_hit := space.intersect_ray(wall_q)
		if not wall_hit.is_empty():
			seg_end = wall_hit["position"]
			hit_wall = true

	# 2. Swept-segment hit detection against all alive enemy fighters (accounts for ball radius,
	#    zero hit_from_inside misses, passes cleanly through teammates, respects cover walls!)
	var best_enemy: Fighter = null
	var best_t: float = 2.0
	var best_hit_pos: Vector3 = seg_end

	var seg_xz := Vector2(seg_end.x - prev_pos.x, seg_end.z - prev_pos.z)
	var seg_len_sq := seg_xz.length_squared()

	var tree := get_tree()
	if tree != null:
		for node in tree.get_nodes_in_group("fighters"):
			var f := node as Fighter
			if not is_instance_valid(f) or f == shooter or not f.is_alive or f.team == team:
				continue

			var f_pos := f.global_position
			var t := 0.0
			if seg_len_sq > 0.000001:
				var to_f_xz := Vector2(f_pos.x - prev_pos.x, f_pos.z - prev_pos.z)
				t = clampf(to_f_xz.dot(seg_xz) / seg_len_sq, 0.0, 1.0)

			var p_at_t := prev_pos.lerp(seg_end, t)
			if p_at_t.y < f_pos.y - 0.12 or p_at_t.y > f_pos.y + 1.65:
				continue

			var horiz_d := Vector2(p_at_t.x - f_pos.x, p_at_t.z - f_pos.z).length()
			if horiz_d <= FIGHTER_HIT_RADIUS and t < best_t:
				# Ensure no cover wall sits between projectile point and enemy torso
				var torso_pt := Vector3(f_pos.x, clampf(p_at_t.y, f_pos.y + 0.35, f_pos.y + 1.30), f_pos.z)
				var blocked := false
				if p_at_t.distance_squared_to(torso_pt) > 0.0004:
					var los_q := PhysicsRayQueryParameters3D.create(p_at_t, torso_pt)
					los_q.collision_mask = 2
					los_q.hit_from_inside = true
					blocked = not space.intersect_ray(los_q).is_empty()
				if not blocked:
					best_t = t
					best_enemy = f
					best_hit_pos = p_at_t

	# 3. Fallback physics raycast on fighter layer (layer 4) with hit_from_inside = true
	if best_enemy == null and prev_pos.distance_squared_to(seg_end) > 0.000001:
		var exclude_rids: Array[RID] = []
		if is_instance_valid(shooter) and shooter is CollisionObject3D:
			exclude_rids.append((shooter as CollisionObject3D).get_rid())
		for _iter in range(6):
			var fq := PhysicsRayQueryParameters3D.create(prev_pos, seg_end)
			fq.collision_mask = 4
			fq.hit_from_inside = true
			fq.exclude = exclude_rids
			var fhit := space.intersect_ray(fq)
			if fhit.is_empty():
				break
			var col: Object = fhit["collider"]
			if col is Fighter:
				var target := col as Fighter
				if target.team != team and target.is_alive:
					best_enemy = target
					best_hit_pos = fhit["position"]
					break
				exclude_rids.append(target.get_rid())
			else:
				break

	if is_instance_valid(best_enemy):
		var knock := Vector3(velocity.x, 0.0, velocity.z)
		if knock.length_squared() > 0.001:
			knock = knock.normalized()
		var dealt_damage := best_enemy.take_paintball_hit(damage, team, shooter, knock)
		_impact(best_hit_pos, best_enemy if dealt_damage else null)
		return

	if hit_wall:
		_impact(seg_end, null)
		return

	global_position = next_pos
	_curr_phys_pos = next_pos
	if global_position.y <= FLOOR_IMPACT_Y:
		_impact(Vector3(global_position.x, FLOOR_IMPACT_Y, global_position.z), null)


func _impact(pos: Vector3, hit_fighter: Fighter) -> void:
	if _impacted:
		return
	_impacted = true
	if is_instance_valid(_splat_mgr):
		var splat_radius := 1.15 if hit_fighter != null else 0.92
		_splat_mgr.spawn_floor_splat(pos, team, splat_radius)
		_splat_mgr.spawn_paint_splash(pos, team, 8 if hit_fighter != null else 5)
	AudioManager.play_sfx("splat", -11.0 if hit_fighter == null else -6.0, 0.14)
	queue_free()
