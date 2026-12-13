class_name Fighter
extends CharacterBody3D

## Reusable 3D Paper-Craft Paintball Trooper (Human Player or AI NPC).
## Features articulated Blender hierarchy animations (smooth continuous hop-walk,
## gun recoil, paper-fold dash), render-rate physics interpolation, responsive wall sliding,
## dynamic wet enemy paint stains, and crisp overhead/HUD health feedback.

const BASE_MOVE_SPEED: float = 7.14
const FLAG_CARRY_SPEED_MULT: float = 0.87
const DASH_SPEED: float = 16.83
const DASH_DURATION: float = 0.26
const DASH_COOLDOWN: float = 2.35
const FIRE_COOLDOWN: float = 0.27
const MAX_HP: float = 100.0
const RESPAWN_TIME: float = 3.5
const SPAWN_SHIELD_TIME: float = 1.2

const ACCEL_RATE: float = 14.9
const TURN_RATE: float = 18.7
const DECEL_RATE: float = 12.8

var team: int = GameState.Team.RED
var role: int = GameState.Role.STRIKER
var is_player: bool = false
var display_name: String = "Coral-1"
var spawn_pos: Vector3 = Vector3.ZERO

var hp: float = MAX_HP
var is_alive: bool = true
var respawn_timer: float = 0.0
var spawn_shield_timer: float = 0.0
var carried_flag: FlagEntity = null
var visual_yaw: float = 0.0

# External input state (populated by Player controller or FighterAI)
var move_input: Vector2 = Vector2.ZERO
var aim_dir: Vector3 = Vector3.RIGHT
var wants_fire: bool = false
var wants_dash: bool = false

# Runtime timers, smooth movement & animation state
var _fire_cd: float = 0.0
var _dash_cd: float = 0.0
var _dash_time: float = 0.0
var _dash_dir: Vector3 = Vector3.RIGHT
var _hit_flash: float = 0.0
var _hp_bar_flash: float = 0.0
var _shield_pulse: float = 0.0
var _recoil: float = 0.0
var _walk_phase: float = 0.0
var _move_blend: float = 0.0
var _dash_blend: float = 0.0
var _dash_scrap_accum: float = 0.0
var _move_vel: Vector3 = Vector3.ZERO
var _knockback_vel: Vector3 = Vector3.ZERO
var _prev_phys_pos: Vector3 = Vector3.ZERO
var _curr_phys_pos: Vector3 = Vector3.ZERO

# Articulated Blender child nodes under interpolated visual root
var _visual_root: Node3D
var _model_root: Node3D
var _body_pivot: Node3D
var _head_pivot: Node3D
var _gun_pivot: Node3D
var _left_arm_pivot: Node3D
var _left_foot: Node3D
var _right_foot: Node3D
var _muzzle_point: Node3D
var _flag_mount: Node3D
var _shader_mats: Array[ShaderMaterial] = []

# Ground indicator, aim line & crisp overhead paper HP bar
var _base_ring: MeshInstance3D
var _aim_line: MeshInstance3D
var _hp_bar_root: Node3D
var _hp_fill_mesh: MeshInstance3D
var _hp_fill_quad: QuadMesh
var _hp_fill_mat: StandardMaterial3D
var _shield_sphere: MeshInstance3D

var _splat_mgr: SplatManager
var _projectiles_parent: Node3D
var _camera_rig: Node3D
var _ai_brain: FighterAI


func setup(
	p_team: int,
	p_role: int,
	p_is_player: bool,
	p_name: String,
	p_spawn: Vector3,
	splat_mgr: SplatManager,
	proj_parent: Node3D,
	camera_rig: Node3D,
	match_ctrl: Node
) -> void:
	team = p_team
	role = p_role
	is_player = p_is_player
	display_name = p_name
	spawn_pos = p_spawn
	_splat_mgr = splat_mgr
	_projectiles_parent = proj_parent
	_camera_rig = camera_rig

	add_to_group("fighters")

	# Top-down floating CharacterBody3D config for effortless wall/cover sliding
	motion_mode = CharacterBody3D.MOTION_MODE_FLOATING
	wall_min_slide_angle = 0.0
	safe_margin = 0.02
	max_slides = 6

	collision_layer = 4
	collision_mask = 2 | 4
	position = spawn_pos
	_prev_phys_pos = spawn_pos
	_curr_phys_pos = spawn_pos
	visual_yaw = -PI * 0.5 if team == GameState.Team.RED else PI * 0.5
	aim_dir = Vector3.RIGHT if team == GameState.Team.RED else Vector3.LEFT

	# Capsule collider matching trooper silhouette
	var cs := CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = 0.50
	cap.height = 1.55
	cs.shape = cap
	cs.position = Vector3(0.0, 0.78, 0.0)
	add_child(cs)

	_build_visual_rig()

	# Always attach an AI brain (used for NPCs and also for the player slot during Title attract mode!)
	_ai_brain = FighterAI.new()
	_ai_brain.setup(self, match_ctrl)
	add_child(_ai_brain)

	respawn_instant()


func _build_visual_rig() -> void:
	_visual_root = Node3D.new()
	_visual_root.name = "VisualRoot"
	add_child(_visual_root)

	var scene: PackedScene = load("res://assets/models/fighter_papercraft.glb")
	if scene:
		_model_root = scene.instantiate() as Node3D
		_visual_root.add_child(_model_root)
		_shader_mats = GameState.apply_paper_materials(_model_root, team, true)
		_body_pivot = _model_root.find_child("BodyPivot", true, false) as Node3D
		_head_pivot = _model_root.find_child("HeadPivot", true, false) as Node3D
		_gun_pivot = _model_root.find_child("GunPivot", true, false) as Node3D
		_left_arm_pivot = _model_root.find_child("LeftArmPivot", true, false) as Node3D
		_left_foot = _model_root.find_child("LeftFoot", true, false) as Node3D
		_right_foot = _model_root.find_child("RightFoot", true, false) as Node3D
		_muzzle_point = _model_root.find_child("MuzzlePoint", true, false) as Node3D
		_flag_mount = _model_root.find_child("FlagMount", true, false) as Node3D

		# Activate role-specific origami headgear crest!
		var c_striker := _model_root.find_child("Crest_Striker", true, false) as Node3D
		var c_scout := _model_root.find_child("Crest_Scout", true, false) as Node3D
		var c_def := _model_root.find_child("Crest_Defender", true, false) as Node3D
		if c_striker: c_striker.visible = (role == GameState.Role.STRIKER)
		if c_scout: c_scout.visible = (role == GameState.Role.SUPPORT)
		if c_def: c_def.visible = (role == GameState.Role.DEFENDER)

	# Ground soft contact shadow disc
	var shadow := MeshInstance3D.new()
	var sq := QuadMesh.new()
	sq.size = Vector2(1.55, 1.55)
	sq.orientation = PlaneMesh.FACE_Y
	shadow.mesh = sq
	var smat := StandardMaterial3D.new()
	smat.albedo_texture = GameState.contact_shadow_tex
	smat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	smat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	smat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	shadow.material_override = smat
	shadow.position = Vector3(0.0, 0.018, 0.0)
	shadow.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_visual_root.add_child(shadow)

	# Crisp team-colored / golden player ground indicator ring
	_base_ring = MeshInstance3D.new()
	var tor := TorusMesh.new()
	tor.inner_radius = 0.62 if is_player else 0.54
	tor.outer_radius = 0.76 if is_player else 0.63
	tor.rings = 24
	tor.ring_segments = 6
	_base_ring.mesh = tor
	var rmat := StandardMaterial3D.new()
	var rcol := GameState.COL_GOLD if is_player else GameState.get_team_color(team)
	rmat.albedo_color = rcol
	rmat.emission_enabled = true
	rmat.emission = rcol
	rmat.emission_energy_multiplier = 0.65 if is_player else 0.25
	rmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_base_ring.material_override = rmat
	_base_ring.scale = Vector3(1.0, 0.14, 1.0)
	_base_ring.position = Vector3(0.0, 0.032, 0.0)
	_base_ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_visual_root.add_child(_base_ring)

	# Aim line guide for human player (subtle warm paper aiming guide on the floor!)
	if is_player:
		_aim_line = MeshInstance3D.new()
		var box := BoxMesh.new()
		box.size = Vector3(0.10, 0.02, 5.2)
		_aim_line.mesh = box
		var amat := StandardMaterial3D.new()
		amat.albedo_color = Color(1.0, 0.94, 0.76, 0.58)
		amat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		amat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		_aim_line.material_override = amat
		_aim_line.position = Vector3(0.0, 0.08, -3.2)
		_aim_line.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_visual_root.add_child(_aim_line)

	# Translucent spawn-protection shield bubble
	_shield_sphere = MeshInstance3D.new()
	var ssph := SphereMesh.new()
	ssph.radius = 0.96
	ssph.height = 1.92
	ssph.radial_segments = 14
	ssph.rings = 8
	_shield_sphere.mesh = ssph
	var shmat := StandardMaterial3D.new()
	var scol := GameState.get_team_secondary(team)
	shmat.albedo_color = Color(scol.r, scol.g, scol.b, 0.28)
	shmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	shmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_shield_sphere.material_override = shmat
	_shield_sphere.position = Vector3(0.0, 0.86, 0.0)
	_shield_sphere.visible = false
	_shield_sphere.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_visual_root.add_child(_shield_sphere)

	# Clean floating billboard overhead paper HP bar (drains left-to-right reliably in WebGL2!)
	_hp_bar_root = Node3D.new()
	_hp_bar_root.position = Vector3(0.0, 2.08, 0.0)
	_visual_root.add_child(_hp_bar_root)

	var bg := MeshInstance3D.new()
	var bg_q := QuadMesh.new()
	bg_q.size = Vector2(1.16, 0.22)
	bg.mesh = bg_q
	var bg_m := StandardMaterial3D.new()
	bg_m.albedo_color = GameState.COL_DARK_INK
	bg_m.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	bg_m.billboard_keep_scale = true
	bg_m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	bg_m.no_depth_test = true
	bg_m.render_priority = 2
	bg.material_override = bg_m
	bg.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_hp_bar_root.add_child(bg)

	_hp_fill_mesh = MeshInstance3D.new()
	_hp_fill_quad = QuadMesh.new()
	_hp_fill_quad.size = Vector2(1.04, 0.12)
	_hp_fill_mesh.mesh = _hp_fill_quad
	_hp_fill_mat = StandardMaterial3D.new()
	_hp_fill_mat.albedo_color = GameState.get_team_color(team)
	_hp_fill_mat.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	_hp_fill_mat.billboard_keep_scale = true
	_hp_fill_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_hp_fill_mat.no_depth_test = true
	_hp_fill_mat.render_priority = 3
	_hp_fill_mesh.material_override = _hp_fill_mat
	_hp_fill_mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_hp_bar_root.add_child(_hp_fill_mesh)
	_hp_bar_root.visible = false


func get_interpolated_position() -> Vector3:
	if not is_alive or global_position.distance_squared_to(_curr_phys_pos) > 2.0:
		return global_position
	var frac := clampf(Engine.get_physics_interpolation_fraction(), 0.0, 1.0)
	return _prev_phys_pos.lerp(_curr_phys_pos, frac)


func get_flag_mount_transform() -> Transform3D:
	if is_instance_valid(_flag_mount):
		return _flag_mount.global_transform
	return Transform3D(Basis.IDENTITY, get_interpolated_position() + Vector3(0.0, 1.0, 0.0))


func respawn_instant() -> void:
	is_alive = true
	hp = MAX_HP
	respawn_timer = 0.0
	spawn_shield_timer = SPAWN_SHIELD_TIME
	_fire_cd = 0.0
	_dash_cd = 0.0
	_dash_time = 0.0
	_hit_flash = 0.0
	_hp_bar_flash = 0.0
	_shield_pulse = 0.0
	_move_blend = 0.0
	_dash_blend = 0.0
	_move_vel = Vector3.ZERO
	_knockback_vel = Vector3.ZERO
	global_position = spawn_pos
	_prev_phys_pos = spawn_pos
	_curr_phys_pos = spawn_pos
	velocity = Vector3.ZERO
	visual_yaw = -PI * 0.5 if team == GameState.Team.RED else PI * 0.5
	aim_dir = Vector3.RIGHT if team == GameState.Team.RED else Vector3.LEFT
	visible = true
	set_collision_layer_value(3, true)
	if is_instance_valid(_visual_root):
		_visual_root.position = Vector3.ZERO
	if is_instance_valid(_model_root):
		_model_root.rotation.y = visual_yaw
		_model_root.scale = Vector3(0.15, 0.05, 0.15)
		var tw := create_tween()
		tw.tween_property(_model_root, "scale", Vector3.ONE, 0.28).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	_update_shader_fx()
	_update_hp_bar(0.0)
	_emit_player_hud()


var _aim_visual_target: Fighter = null


func set_aim_visual(target: Fighter) -> void:
	_aim_visual_target = target


func _process(delta: float) -> void:
	if GameState.phase == GameState.MatchPhase.PAUSED or GameState.phase == GameState.MatchPhase.VICTORY:
		return
	if not is_alive:
		return

	var dt := minf(delta, 0.05)

	# Smoothly interpolate visuals between physics steps (zero jitter at 60/90/120Hz or variable WebGL FPS!)
	if is_instance_valid(_visual_root):
		_visual_root.position = get_interpolated_position() - global_position

	# Frame-rate independent smooth facing yaw toward aim direction (or movement if idle)
	var look_v := Vector3(aim_dir.x, 0.0, aim_dir.z)
	if look_v.length_squared() < 0.01 and velocity.length() > 0.4:
		look_v = velocity
	if look_v.length_squared() > 0.01:
		var target_yaw := atan2(-look_v.x, -look_v.z)
		visual_yaw = lerp_angle(visual_yaw, target_yaw, 1.0 - exp(-20.0 * dt))

	if is_instance_valid(_model_root):
		_model_root.rotation.y = visual_yaw

	if is_instance_valid(_aim_line):
		_aim_line.visible = (GameState.phase == GameState.MatchPhase.PLAYING) and is_alive
		var aim_fwd := Vector3(-sin(visual_yaw), 0.0, -cos(visual_yaw))
		var locked := is_instance_valid(_aim_visual_target) and _aim_visual_target.is_alive
		var beam_len := 5.2
		if locked:
			var dist_t := get_interpolated_position().distance_to(_aim_visual_target.get_interpolated_position())
			beam_len = clampf(dist_t - 0.85, 1.4, 16.5)
		_aim_line.scale = Vector3(1.5 if locked else 1.0, 1.0, beam_len / 5.2)
		_aim_line.rotation.y = visual_yaw
		_aim_line.position = aim_fwd * (0.75 + beam_len * 0.5) + Vector3(0.0, 0.08, 0.0)
		var amat := _aim_line.material_override as StandardMaterial3D
		if amat:
			amat.albedo_color = Color(1.0, 0.72, 0.24, 0.86) if locked else Color(1.0, 0.94, 0.76, 0.48)

	_animate_papercraft_rig(dt)
	_update_shader_fx()
	_update_hp_bar(dt)


func _physics_process(delta: float) -> void:
	if GameState.phase == GameState.MatchPhase.PAUSED or GameState.phase == GameState.MatchPhase.VICTORY:
		return

	if not is_alive:
		respawn_timer -= delta
		if respawn_timer <= 0.0:
			respawn_instant()
		else:
			_emit_player_hud()
		return

	# Detect external position teleport (e.g. scripted reset) so interpolation never streaks
	if global_position.distance_squared_to(_curr_phys_pos) > 2.0:
		_prev_phys_pos = global_position
		_curr_phys_pos = global_position
	else:
		_prev_phys_pos = global_position

	_fire_cd = maxf(0.0, _fire_cd - delta)
	_dash_cd = maxf(0.0, _dash_cd - delta)
	spawn_shield_timer = maxf(0.0, spawn_shield_timer - delta)
	_hit_flash = maxf(0.0, _hit_flash - delta * 5.2)
	_hp_bar_flash = maxf(0.0, _hp_bar_flash - delta * 6.0)
	_shield_pulse = maxf(0.0, _shield_pulse - delta * 6.5)
	_recoil = maxf(0.0, _recoil - delta * 8.5)

	# Drive AI for NPCs, OR for everyone during Title Screen live attract mode!
	var use_ai := (not is_player) or (GameState.phase == GameState.MatchPhase.TITLE)
	if use_ai and is_instance_valid(_ai_brain):
		_ai_brain.tick_ai(delta)

	# Handle Paper-Fold Dash trigger
	if wants_dash and _dash_cd <= 0.0 and _dash_time <= 0.0:
		_dash_time = DASH_DURATION
		_dash_cd = DASH_COOLDOWN
		var mdir := Vector3(move_input.x, 0.0, move_input.y)
		_dash_dir = mdir.normalized() if mdir.length() > 0.15 else Vector3(aim_dir.x, 0.0, aim_dir.z).normalized()
		if _dash_dir.length_squared() < 0.01:
			_dash_dir = Vector3.RIGHT
		AudioManager.play_sfx("dash", -7.0, 0.10)
		if is_instance_valid(_splat_mgr):
			for _k in range(4):
				_splat_mgr.spawn_dash_scrap(global_position, team)
	wants_dash = false

	# Movement & collision with frame-rate independent exponential smoothing
	var speed := BASE_MOVE_SPEED * (FLAG_CARRY_SPEED_MULT if carried_flag != null else 1.0)
	if role == GameState.Role.SUPPORT:
		speed *= 1.06
	elif role == GameState.Role.DEFENDER:
		speed *= 0.96

	if _dash_time > 0.0:
		_dash_time = maxf(0.0, _dash_time - delta)
		var progress := 1.0 - clampf(_dash_time / DASH_DURATION, 0.0, 1.0)
		# Crisp burst with smooth ease-out over final 35% into running speed
		var dash_spd := DASH_SPEED
		if progress > 0.65:
			var t := (progress - 0.65) / 0.35
			dash_spd = lerpf(DASH_SPEED, speed * 1.15, t * t)
		_move_vel = _dash_dir * dash_spd
		_dash_scrap_accum += delta
		if _dash_scrap_accum >= 0.045 and is_instance_valid(_splat_mgr):
			_dash_scrap_accum = 0.0
			_splat_mgr.spawn_dash_scrap(global_position, team)
	else:
		var raw_in := Vector2(move_input.x, move_input.y)
		var in_len := raw_in.length()
		var target_vel := Vector3.ZERO
		if in_len > 0.001:
			var clamped_len := minf(in_len, 1.0)
			# Subtle analog response curve for smooth micro-control while keeping rim at 100%
			var curved_len := pow(clamped_len, 1.15) if (is_player and clamped_len < 0.96) else clamped_len
			var dir2 := raw_in / in_len
			target_vel = Vector3(dir2.x, 0.0, dir2.y) * (speed * curved_len)

		var rate := DECEL_RATE
		if target_vel.length_squared() > 0.01:
			if _move_vel.length_squared() > 0.25 and _move_vel.normalized().dot(target_vel.normalized()) < 0.35:
				rate = TURN_RATE
			else:
				rate = ACCEL_RATE
		_move_vel = _move_vel.lerp(target_vel, 1.0 - exp(-rate * delta))

	# Smoothly decay hit knockback velocity
	_knockback_vel *= exp(-12.0 * delta)
	if _knockback_vel.length_squared() < 0.002:
		_knockback_vel = Vector3.ZERO

	velocity = _move_vel + _knockback_vel
	velocity.y = 0.0
	move_and_slide()

	# Keep stored move velocity aligned when gliding along walls so corner exits feel snappy
	if get_slide_collision_count() > 0:
		var slid_move := Vector3(velocity.x, 0.0, velocity.z) - _knockback_vel
		_move_vel = _move_vel.lerp(slid_move, 0.45)

	global_position.y = 0.0
	global_position.x = clampf(global_position.x, -GameState.ARENA_HALF_W, GameState.ARENA_HALF_W)
	global_position.z = clampf(global_position.z, -GameState.ARENA_HALF_D, GameState.ARENA_HALF_D)
	_curr_phys_pos = global_position

	# Firing paintballs!
	if wants_fire and _fire_cd <= 0.0 and _dash_time <= 0.0:
		_fire_paintball()

	_emit_player_hud()


func _fire_paintball() -> void:
	_fire_cd = FIRE_COOLDOWN
	_recoil = 1.0
	var shoot_dir := Vector3(aim_dir.x, 0.0, aim_dir.z)
	if shoot_dir.length_squared() < 0.001:
		shoot_dir = Vector3(-sin(visual_yaw), 0.0, -cos(visual_yaw))
	else:
		shoot_dir = shoot_dir.normalized()

	# Physics origin aligned cleanly with fighter chest center (eliminates 0.40m lateral gun parallax
	# and 1.38m close-range overshoot while visually emerging smoothly from the barrel!)
	var chest_origin := global_position + Vector3(0.0, 0.84, 0.0) + shoot_dir * 0.28
	var visual_muzzle := chest_origin + shoot_dir * 0.55
	if is_instance_valid(_muzzle_point):
		visual_muzzle = _muzzle_point.global_position
		visual_muzzle.y = clampf(visual_muzzle.y, 0.65, 1.02)

	if is_instance_valid(_projectiles_parent):
		var pb := Paintball.new()
		_projectiles_parent.add_child(pb)
		pb.setup(chest_origin, shoot_dir, team, self, _splat_mgr, visual_muzzle)

	# Subtle muzzle paint puff!
	if is_instance_valid(_splat_mgr):
		_splat_mgr.spawn_paint_splash(visual_muzzle, team, 2)

	var vol := -7.5 if is_player else -15.5
	AudioManager.play_sfx("shoot", vol, 0.12)


func _animate_papercraft_rig(dt: float) -> void:
	var spd := Vector2(velocity.x, velocity.z).length()
	var spd_ratio := clampf(spd / maxf(BASE_MOVE_SPEED, 0.1), 0.0, 1.0)
	_move_blend = lerpf(_move_blend, spd_ratio, 1.0 - exp(-12.0 * dt))
	_dash_blend = lerpf(_dash_blend, 1.0 if _dash_time > 0.0 else 0.0, 1.0 - exp(-18.0 * dt))

	var phase_speed := lerpf(2.1, 11.5, _move_blend) * lerpf(1.0, 1.70, _dash_blend)
	_walk_phase += dt * phase_speed

	var hop_amp := lerpf(0.022, 0.155, _move_blend)
	var hop := absf(sin(_walk_phase)) * hop_amp
	if is_instance_valid(_body_pivot):
		_body_pivot.position.y = 0.56 + hop
		# Continuous paper-toy tilt & squash-stretch (zero binary snapping!)
		var lean_fwd := lerpf(-0.09 * _move_blend, -0.24, _dash_blend)
		var waddle := sin(_walk_phase) * lerpf(0.014, 0.105, _move_blend)
		_body_pivot.rotation = Vector3(lean_fwd, 0.0, waddle)
		var stretch_amp := lerpf(0.14, 0.52, _move_blend)
		var stretch := 1.0 + (hop - hop_amp * 0.45) * stretch_amp
		var squash := 1.0 / sqrt(maxf(0.65, stretch))
		_body_pivot.scale = Vector3(squash, stretch, squash)

	if is_instance_valid(_head_pivot):
		_head_pivot.rotation.z = -sin(_walk_phase) * lerpf(0.018, 0.075, _move_blend)
		_head_pivot.rotation.x = sin(_walk_phase * 2.0) * lerpf(0.018, 0.038, _move_blend)

	if is_instance_valid(_left_foot) and is_instance_valid(_right_foot):
		var stride := 0.24 * _move_blend
		var lift := 0.15 * _move_blend
		_left_foot.position.z = sin(_walk_phase) * stride
		_left_foot.position.y = maxf(0.0, cos(_walk_phase)) * lift
		_right_foot.position.z = -sin(_walk_phase) * stride
		_right_foot.position.y = maxf(0.0, -cos(_walk_phase)) * lift

	if is_instance_valid(_gun_pivot):
		# Crisp recoil kickback along local +Z (away from -Z barrel)
		_gun_pivot.position.z = -0.14 + _recoil * 0.22
		_gun_pivot.rotation.x = _recoil * 0.24

	if is_instance_valid(_left_arm_pivot):
		_left_arm_pivot.rotation.x = sin(_walk_phase) * lerpf(0.04, 0.44, _move_blend)

	if is_instance_valid(_shield_sphere):
		_shield_sphere.visible = spawn_shield_timer > 0.0
		if _shield_sphere.visible:
			var sp := 1.0 + sin(_walk_phase * 2.5) * 0.05 + _shield_pulse * 0.14
			_shield_sphere.scale = Vector3.ONE * sp


func _update_hp_bar(_dt: float) -> void:
	if not is_instance_valid(_hp_bar_root):
		return
	_hp_bar_root.visible = is_alive and (hp < MAX_HP - 0.5 or carried_flag != null)
	if _hp_bar_root.visible and is_instance_valid(_hp_fill_mesh) and _hp_fill_quad != null:
		var r := clampf(hp / MAX_HP, 0.0, 1.0)
		_hp_fill_mesh.visible = r > 0.005
		_hp_fill_quad.size.x = maxf(0.02, 1.04 * r)
		_hp_fill_quad.center_offset = Vector3(-0.52 * (1.0 - r), 0.0, 0.0)
		if _hp_fill_mat != null:
			var base_col := GameState.get_team_color(team)
			if r <= 0.35:
				base_col = base_col.lerp(GameState.COL_GOLD, 0.45)
			_hp_fill_mat.albedo_color = base_col.lerp(Color.WHITE, clampf(_hp_bar_flash, 0.0, 0.85))


func _update_shader_fx() -> void:
	var stain := clampf((MAX_HP - hp) / MAX_HP, 0.0, 1.0) * 0.92
	for m in _shader_mats:
		m.set_shader_parameter("hit_flash", _hit_flash)
		m.set_shader_parameter("paint_stain_amount", stain)


func take_paintball_hit(dmg: float, attacker_team: int, attacker: Node3D, knock_dir: Vector3) -> bool:
	if not is_alive or attacker_team == team:
		return false
	if spawn_shield_timer > 0.0:
		_shield_pulse = 1.0
		AudioManager.play_sfx("ui_click", -14.0, 0.15)
		return false

	hp = maxf(0.0, hp - dmg)
	_hit_flash = 1.0
	_hp_bar_flash = 1.0

	var knock_flat := Vector3(knock_dir.x, 0.0, knock_dir.z)
	if knock_flat.length_squared() > 0.001:
		_knockback_vel += knock_flat.normalized() * 4.2
		if _knockback_vel.length() > 6.5:
			_knockback_vel = _knockback_vel.normalized() * 6.5

	if is_instance_valid(_camera_rig) and _camera_rig.has_method("add_trauma"):
		if is_player:
			_camera_rig.add_trauma(0.24)
		elif is_instance_valid(attacker) and attacker is Fighter and (attacker as Fighter).is_player:
			_camera_rig.add_trauma(0.06)

	_update_shader_fx()
	_update_hp_bar(0.0)

	if hp <= 0.0:
		_on_tagged_out(attacker)
	else:
		_emit_player_hud()
	return true


func _on_tagged_out(attacker: Node3D) -> void:
	is_alive = false
	hp = 0.0
	respawn_timer = RESPAWN_TIME
	visible = false
	set_collision_layer_value(3, false)
	wants_fire = false
	_move_vel = Vector3.ZERO
	_knockback_vel = Vector3.ZERO
	velocity = Vector3.ZERO

	# Drop carried flag right where tagged out!
	if is_instance_valid(carried_flag):
		carried_flag.drop_at(global_position)

	# Joyful papercraft confetti + glossy paint splash KO burst!
	if is_instance_valid(_splat_mgr):
		_splat_mgr.spawn_confetti_burst(global_position, team, 26, false)
		_splat_mgr.spawn_floor_splat(global_position, 1 - team, 1.75)
		_splat_mgr.spawn_paint_splash(global_position + Vector3(0, 0.6, 0), 1 - team, 14)

	AudioManager.play_sfx("ko", -5.0, 0.08)

	if is_instance_valid(_camera_rig) and _camera_rig.has_method("add_trauma"):
		_camera_rig.add_trauma(0.34 if is_player else 0.14)

	if GameState.phase == GameState.MatchPhase.PLAYING:
		if team == GameState.Team.RED:
			GameState.blue_total_tags += 1
		else:
			GameState.red_total_tags += 1
		if is_instance_valid(attacker) and attacker is Fighter:
			var att := attacker as Fighter
			if att.is_player:
				GameState.record_player_kill()
			GameState.feed_event.emit("%s TAGGED %s!" % [att.display_name, display_name], GameState.get_team_color(att.team))

	_emit_player_hud()


func _emit_player_hud() -> void:
	if is_player:
		var dash_ready := clampf(1.0 - (_dash_cd / DASH_COOLDOWN), 0.0, 1.0)
		GameState.player_hud_updated.emit(hp, MAX_HP, dash_ready, carried_flag != null, respawn_timer if not is_alive else 0.0)
