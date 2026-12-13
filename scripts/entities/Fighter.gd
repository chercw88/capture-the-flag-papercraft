class_name Fighter
extends CharacterBody3D

## Reusable 3D Paper-Craft Paintball Trooper (Human Player or AI NPC).
## Features articulated Blender hierarchy animations (smooth continuous hop-walk,
## gun recoil, paper-fold dash), render-rate physics interpolation, responsive wall sliding,
## dynamic wet enemy paint stains, and crisp overhead/HUD health feedback.

const BASE_MOVE_SPEED: float = 5.71
const FLAG_CARRY_SPEED_MULT: float = 0.87
const DASH_SPEED: float = 13.46
const DASH_DURATION: float = 0.32
const DASH_COOLDOWN: float = 2.94
const FIRE_COOLDOWN: float = 0.40
const MAX_HP: float = 100.0
const RESPAWN_TIME: float = 3.5
const SPAWN_SHIELD_TIME: float = 1.2

const ACCEL_RATE: float = 11.9
const TURN_RATE: float = 15.0
const DECEL_RATE: float = 10.2

# Superpower tuning constants
const OBSTACLE_JUMP_DURATION: float = 0.65
const OBSTACLE_JUMP_PEAK_Y: float = 2.65
const OBSTACLE_JUMP_SPEED: float = 9.12
const OBSTACLE_JUMP_COOLDOWN: float = 1.06
const TWIN_SHOT_OFFSET: float = 0.26
const TWIN_SHOT_DAMAGE: float = 18.0
const TURBO_SPEED_MULT: float = 1.30
const TURBO_FIRE_RATE_MULT: float = 1.25
const AIM_SEG_COUNT: int = 16

var team: int = GameState.Team.RED
var role: int = GameState.Role.STRIKER
var is_player: bool = false
var display_name: String = "Coral-1"
var spawn_pos: Vector3 = Vector3.ZERO

# AI difficulty multipliers (updated by FighterAI; applied when not is_player)
var ai_speed_mult: float = 1.0
var ai_fire_cd_mult: float = 1.0
var ai_damage_mult: float = 1.0

var hp: float = MAX_HP
var is_alive: bool = true
var respawn_timer: float = 0.0
var spawn_shield_timer: float = 0.0
var carried_flag: FlagEntity = null
var visual_yaw: float = 0.0

# Active Superpower state
var active_powerup: int = -1
var powerup_timer: float = 0.0
var powerup_duration: float = 1.0

# External input state (populated by Player controller or FighterAI)
var move_input: Vector2 = Vector2.ZERO
var aim_dir: Vector3 = Vector3.RIGHT
var wants_fire: bool = false
var wants_dash: bool = false

# Runtime timers, smooth movement, obstacle leap & animation state
var _fire_cd: float = 0.0
var _dash_cd: float = 0.0
var _dash_time: float = 0.0
var _dash_dir: Vector3 = Vector3.RIGHT
var _jump_time: float = 0.0
var _jump_height: float = 0.0
var _jump_dir: Vector3 = Vector3.RIGHT
var _jump_auto_cd: float = 0.0
var _turbo_trail_accum: float = 0.0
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

# Ground indicator, segmented manual aim laser + crosshair, superpower FX & overhead HP bar
var _shadow_mesh: MeshInstance3D
var _base_ring: MeshInstance3D
var _base_ring_mat: StandardMaterial3D
var _aim_line: MeshInstance3D
var _aim_guide_root: Node3D
var _aim_core_mat: StandardMaterial3D
var _aim_segments: Array[MeshInstance3D] = []
var _aim_seg_mat: StandardMaterial3D
var _aim_crosshair_root: Node3D
var _aim_crosshair_ring: MeshInstance3D
var _aim_crosshair_mat: StandardMaterial3D
var _aim_anim_t: float = 0.0
var _manual_aim_dir: Vector3 = Vector3.RIGHT
var _manual_aim_dist: float = 12.0
var _manual_aim_on_enemy: bool = false
var _hp_bar_root: Node3D
var _hp_fill_mesh: MeshInstance3D
var _hp_fill_quad: QuadMesh
var _hp_fill_mat: StandardMaterial3D
var _shield_sphere: MeshInstance3D
var _immunity_sphere: MeshInstance3D
var _immunity_mat: StandardMaterial3D
var _immunity_halo: MeshInstance3D
var _wings_root: Node3D
var _left_wing: Node3D
var _right_wing: Node3D
var _twin_muzzle_glow: MeshInstance3D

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
	_shadow_mesh = MeshInstance3D.new()
	var sq := QuadMesh.new()
	sq.size = Vector2(1.55, 1.55)
	sq.orientation = PlaneMesh.FACE_Y
	_shadow_mesh.mesh = sq
	var smat := StandardMaterial3D.new()
	smat.albedo_texture = GameState.contact_shadow_tex
	smat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	smat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	smat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	_shadow_mesh.material_override = smat
	_shadow_mesh.position = Vector3(0.0, 0.018, 0.0)
	_shadow_mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_visual_root.add_child(_shadow_mesh)

	# Crisp team-colored / golden player ground indicator ring
	_base_ring = MeshInstance3D.new()
	var tor := TorusMesh.new()
	tor.inner_radius = 0.62 if is_player else 0.54
	tor.outer_radius = 0.76 if is_player else 0.63
	tor.rings = 24
	tor.ring_segments = 6
	_base_ring.mesh = tor
	_base_ring_mat = StandardMaterial3D.new()
	var rcol := GameState.COL_GOLD if is_player else GameState.get_team_color(team)
	_base_ring_mat.albedo_color = rcol
	_base_ring_mat.emission_enabled = true
	_base_ring_mat.emission = rcol
	_base_ring_mat.emission_energy_multiplier = 0.65 if is_player else 0.25
	_base_ring_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_base_ring.material_override = _base_ring_mat
	_base_ring.scale = Vector3(1.0, 0.14, 1.0)
	_base_ring.position = Vector3(0.0, 0.032, 0.0)
	_base_ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_visual_root.add_child(_base_ring)

	# High-visibility pure-manual segmented 3D aim laser + glowing ground crosshair ring (player only!)
	if is_player:
		_aim_guide_root = Node3D.new()
		_aim_guide_root.name = "ManualAimGuide"
		_visual_root.add_child(_aim_guide_root)

		# Subtle continuous core trajectory beam
		_aim_line = MeshInstance3D.new()
		var core_box := BoxMesh.new()
		core_box.size = Vector3(0.075, 0.020, 1.0)
		_aim_line.mesh = core_box
		_aim_core_mat = StandardMaterial3D.new()
		_aim_core_mat.albedo_color = Color(0.96, 0.52, 0.12, 0.58)
		_aim_core_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		_aim_core_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		_aim_core_mat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
		_aim_line.material_override = _aim_core_mat
		_aim_line.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_aim_guide_root.add_child(_aim_line)

		# Crisp dotted/segmented animated laser dashes along exact manual aim ray
		_aim_seg_mat = StandardMaterial3D.new()
		_aim_seg_mat.albedo_color = Color(0.98, 0.56, 0.14, 0.94)
		_aim_seg_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		_aim_seg_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		_aim_seg_mat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
		var seg_mesh := BoxMesh.new()
		seg_mesh.size = Vector3(0.17, 0.026, 0.54)
		_aim_segments.clear()
		for _s in range(AIM_SEG_COUNT):
			var seg := MeshInstance3D.new()
			seg.mesh = seg_mesh
			seg.material_override = _aim_seg_mat
			seg.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			seg.visible = false
			_aim_guide_root.add_child(seg)
			_aim_segments.append(seg)

		# Glowing ground crosshair ring at exact wall / enemy stop point
		_aim_crosshair_root = Node3D.new()
		_aim_guide_root.add_child(_aim_crosshair_root)
		_aim_crosshair_mat = StandardMaterial3D.new()
		_aim_crosshair_mat.albedo_color = Color(0.98, 0.54, 0.12, 0.96)
		_aim_crosshair_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		_aim_crosshair_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		_aim_crosshair_mat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED

		# Subtle dark-ink contrast outline ring underneath crosshair so it pops over pale sand!
		var outline_ring := MeshInstance3D.new()
		var otor := TorusMesh.new()
		otor.inner_radius = 0.38
		otor.outer_radius = 0.61
		otor.rings = 24
		otor.ring_segments = 6
		outline_ring.mesh = otor
		outline_ring.scale = Vector3(1.0, 0.14, 1.0)
		outline_ring.position = Vector3(0.0, -0.015, 0.0)
		var omat := StandardMaterial3D.new()
		omat.albedo_color = Color(GameState.COL_DARK_INK.r, GameState.COL_DARK_INK.g, GameState.COL_DARK_INK.b, 0.45)
		omat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		omat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		omat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
		outline_ring.material_override = omat
		outline_ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_aim_crosshair_root.add_child(outline_ring)

		_aim_crosshair_ring = MeshInstance3D.new()
		var ctor := TorusMesh.new()
		ctor.inner_radius = 0.42
		ctor.outer_radius = 0.56
		ctor.rings = 24
		ctor.ring_segments = 6
		_aim_crosshair_ring.mesh = ctor
		_aim_crosshair_ring.scale = Vector3(1.0, 0.16, 1.0)
		_aim_crosshair_ring.material_override = _aim_crosshair_mat
		_aim_crosshair_ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_aim_crosshair_root.add_child(_aim_crosshair_ring)

		var dot := MeshInstance3D.new()
		var dot_cyl := CylinderMesh.new()
		dot_cyl.top_radius = 0.13
		dot_cyl.bottom_radius = 0.13
		dot_cyl.height = 0.03
		dot_cyl.radial_segments = 12
		dot.mesh = dot_cyl
		dot.material_override = _aim_crosshair_mat
		dot.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_aim_crosshair_root.add_child(dot)

		var tick_mesh := BoxMesh.new()
		tick_mesh.size = Vector3(0.11, 0.025, 0.30)
		for k in range(4):
			var tick := MeshInstance3D.new()
			tick.mesh = tick_mesh
			tick.material_override = _aim_crosshair_mat
			var ang := float(k) * PI * 0.5
			tick.position = Vector3(sin(ang) * 0.64, 0.0, cos(ang) * 0.64)
			tick.rotation.y = ang
			tick.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			_aim_crosshair_root.add_child(tick)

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

	# Invincible Golden Origami Shield Sphere (IMMUNITY superpower)
	_immunity_sphere = MeshInstance3D.new()
	var isph := SphereMesh.new()
	isph.radius = 1.08
	isph.height = 2.16
	isph.radial_segments = 10
	isph.rings = 5
	_immunity_sphere.mesh = isph
	_immunity_mat = StandardMaterial3D.new()
	_immunity_mat.albedo_color = Color(1.0, 0.85, 0.24, 0.34)
	_immunity_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_immunity_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_immunity_sphere.material_override = _immunity_mat
	_immunity_sphere.position = Vector3(0.0, 0.90, 0.0)
	_immunity_sphere.visible = false
	_immunity_sphere.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_visual_root.add_child(_immunity_sphere)

	_immunity_halo = MeshInstance3D.new()
	var htor := TorusMesh.new()
	htor.inner_radius = 1.06
	htor.outer_radius = 1.18
	htor.rings = 16
	htor.ring_segments = 6
	_immunity_halo.mesh = htor
	var hmat := StandardMaterial3D.new()
	hmat.albedo_color = Color(1.0, 0.92, 0.45, 0.90)
	hmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	hmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_immunity_halo.material_override = hmat
	_immunity_halo.rotation_degrees = Vector3(24.0, 0.0, 14.0)
	_immunity_halo.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_immunity_sphere.add_child(_immunity_halo)

	# Cute fluttering golden/white Origami Wings on trooper's back (OBSTACLE_JUMP superpower!)
	var wing_parent: Node3D = _body_pivot if is_instance_valid(_body_pivot) else _model_root
	if is_instance_valid(wing_parent):
		_wings_root = Node3D.new()
		_wings_root.name = "OrigamiWings"
		_wings_root.position = Vector3(0.0, 0.26, 0.32)
		_wings_root.visible = false
		wing_parent.add_child(_wings_root)

		var gold_wmat := StandardMaterial3D.new()
		gold_wmat.albedo_color = Color("#F5C23B")
		gold_wmat.roughness = 0.45
		gold_wmat.emission_enabled = true
		gold_wmat.emission = Color("#F5C23B")
		gold_wmat.emission_energy_multiplier = 0.25

		var white_wmat := StandardMaterial3D.new()
		white_wmat.albedo_color = GameState.COL_PAPER_WHITE
		white_wmat.roughness = 0.72

		_left_wing = _make_origami_wing(-1.0, gold_wmat, white_wmat)
		_right_wing = _make_origami_wing(1.0, gold_wmat, white_wmat)
		_wings_root.add_child(_left_wing)
		_wings_root.add_child(_right_wing)

	# Subtle twin-shot coral-gold muzzle aura on the paintball blaster
	if is_instance_valid(_gun_pivot):
		_twin_muzzle_glow = MeshInstance3D.new()
		var ttor := TorusMesh.new()
		ttor.inner_radius = 0.14
		ttor.outer_radius = 0.22
		ttor.rings = 14
		ttor.ring_segments = 6
		_twin_muzzle_glow.mesh = ttor
		var tgmat := StandardMaterial3D.new()
		tgmat.albedo_color = Color("#FF6A4D")
		tgmat.emission_enabled = true
		tgmat.emission = Color("#FF6A4D")
		tgmat.emission_energy_multiplier = 1.2
		tgmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		_twin_muzzle_glow.material_override = tgmat
		_twin_muzzle_glow.rotation_degrees = Vector3(90.0, 0.0, 0.0)
		_twin_muzzle_glow.position = Vector3(0.0, 0.04, -0.52)
		_twin_muzzle_glow.visible = false
		_twin_muzzle_glow.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_gun_pivot.add_child(_twin_muzzle_glow)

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


func _make_origami_wing(side: float, gold_mat: StandardMaterial3D, white_mat: StandardMaterial3D) -> Node3D:
	var pivot := Node3D.new()
	pivot.position = Vector3(side * 0.14, 0.0, 0.0)

	var outer := MeshInstance3D.new()
	var obox := BoxMesh.new()
	obox.size = Vector3(0.56, 0.30, 0.04)
	outer.mesh = obox
	outer.material_override = gold_mat
	outer.position = Vector3(side * 0.28, 0.08, 0.06)
	outer.rotation_degrees = Vector3(12.0, -side * 18.0, side * 16.0)
	outer.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	pivot.add_child(outer)

	var inner := MeshInstance3D.new()
	var ibox := BoxMesh.new()
	ibox.size = Vector3(0.38, 0.20, 0.042)
	inner.mesh = ibox
	inner.material_override = white_mat
	inner.position = Vector3(side * 0.20, -0.08, 0.09)
	inner.rotation_degrees = Vector3(16.0, -side * 14.0, side * 4.0)
	inner.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	pivot.add_child(inner)

	return pivot


func get_interpolated_position() -> Vector3:
	if not is_alive or global_position.distance_squared_to(_curr_phys_pos) > 2.0:
		return global_position
	var frac := clampf(Engine.get_physics_interpolation_fraction(), 0.0, 1.0)
	return _prev_phys_pos.lerp(_curr_phys_pos, frac)


func get_flag_mount_transform() -> Transform3D:
	if is_instance_valid(_flag_mount):
		return _flag_mount.global_transform
	return Transform3D(Basis.IDENTITY, get_interpolated_position() + Vector3(0.0, 1.0, 0.0))


func has_powerup(ptype: int) -> bool:
	return active_powerup == ptype and powerup_timer > 0.0


func is_jumping() -> bool:
	return _jump_time > 0.0


func get_jump_height() -> float:
	return _jump_height


func apply_powerup(ptype: int) -> void:
	var clamped := clampi(ptype, 0, 3)
	var info := PowerupPickup.get_info(clamped)
	active_powerup = clamped
	powerup_duration = float(info["duration"])
	powerup_timer = powerup_duration
	_turbo_trail_accum = 0.0

	if clamped == PowerupPickup.Type.OBSTACLE_JUMP:
		# Allow immediate obstacle leap right after pickup!
		_dash_cd = 0.0
		_jump_auto_cd = 0.0

	_refresh_base_ring_style()
	if is_player:
		_emit_player_powerup_hud()
		_emit_player_hud()


func clear_powerup() -> void:
	var had_any := active_powerup != -1
	active_powerup = -1
	powerup_timer = 0.0
	powerup_duration = 1.0
	_turbo_trail_accum = 0.0
	_refresh_base_ring_style()
	if is_player and had_any:
		GameState.emit_player_powerup("", "", 0.0, 1.0, Color.WHITE)


func _refresh_base_ring_style() -> void:
	if _base_ring_mat == null:
		return
	var rcol := GameState.COL_GOLD if is_player else GameState.get_team_color(team)
	var energy := 0.65 if is_player else 0.25
	if active_powerup != -1 and powerup_timer > 0.0:
		var info := PowerupPickup.get_info(active_powerup)
		rcol = info["color"]
		energy = 1.15
	_base_ring_mat.albedo_color = rcol
	_base_ring_mat.emission = rcol
	_base_ring_mat.emission_energy_multiplier = energy


func _emit_player_powerup_hud() -> void:
	if not is_player:
		return
	if active_powerup != -1 and powerup_timer > 0.0:
		var info := PowerupPickup.get_info(active_powerup)
		GameState.emit_player_powerup(
			str(info["id"]),
			str(info["hud_label"]),
			powerup_timer,
			maxf(0.1, powerup_duration),
			info["color"] as Color
		)
	else:
		GameState.emit_player_powerup("", "", 0.0, 1.0, Color.WHITE)


func respawn_instant() -> void:
	is_alive = true
	hp = MAX_HP
	respawn_timer = 0.0
	spawn_shield_timer = SPAWN_SHIELD_TIME
	_fire_cd = 0.0
	_dash_cd = 0.0
	_dash_time = 0.0
	_jump_time = 0.0
	_jump_height = 0.0
	_jump_auto_cd = 0.0
	_hit_flash = 0.0
	_hp_bar_flash = 0.0
	_shield_pulse = 0.0
	_move_blend = 0.0
	_dash_blend = 0.0
	_move_vel = Vector3.ZERO
	_knockback_vel = Vector3.ZERO
	clear_powerup()
	collision_mask = 2 | 4
	global_position = spawn_pos
	_prev_phys_pos = spawn_pos
	_curr_phys_pos = spawn_pos
	velocity = Vector3.ZERO
	visual_yaw = -PI * 0.5 if team == GameState.Team.RED else PI * 0.5
	aim_dir = Vector3.RIGHT if team == GameState.Team.RED else Vector3.LEFT
	_manual_aim_dir = aim_dir
	_manual_aim_dist = 12.0
	_manual_aim_on_enemy = false
	visible = true
	set_collision_layer_value(3, true)
	if is_instance_valid(_visual_root):
		_visual_root.position = Vector3.ZERO
	if is_instance_valid(_model_root):
		_model_root.rotation.y = visual_yaw
		_model_root.scale = Vector3(0.15, 0.05, 0.15)
		var tw := create_tween()
		tw.tween_property(_model_root, "scale", Vector3.ONE, 0.28).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	if is_instance_valid(_ai_brain):
		_ai_brain.reset_combat_state()
	_update_shader_fx()
	_update_hp_bar(0.0)
	_emit_player_hud()


var _aim_visual_target: Fighter = null


func set_aim_visual(target: Fighter) -> void:
	_aim_visual_target = target


func set_manual_aim_ray(dir: Vector3, hit_dist: float, on_enemy: bool, hit_enemy: Fighter = null) -> void:
	"""Purely visual manual aim laser feedback — never alters aim_dir or auto-snaps!"""
	var flat := Vector3(dir.x, 0.0, dir.z)
	if flat.length_squared() > 0.0001:
		_manual_aim_dir = flat.normalized()
	_manual_aim_dist = clampf(hit_dist, 0.9, 18.0)
	_manual_aim_on_enemy = on_enemy
	_aim_visual_target = hit_enemy


func _process(delta: float) -> void:
	if GameState.phase == GameState.MatchPhase.PAUSED or GameState.phase == GameState.MatchPhase.VICTORY:
		return
	if not is_alive:
		return

	var dt := minf(delta, 0.05)

	# Smoothly interpolate visuals between physics steps (zero jitter at 60/90/120Hz or variable WebGL FPS!)
	var interp_pos := get_interpolated_position()
	if is_instance_valid(_visual_root):
		_visual_root.position = interp_pos - global_position

	# Keep ground contact shadow & floor indicator projected onto arena floor during Obstacle Jump!
	var interp_y := maxf(0.0, interp_pos.y)
	if is_instance_valid(_shadow_mesh):
		_shadow_mesh.position.y = 0.018 - interp_y
		var sh_scale := clampf(1.0 - (interp_y / OBSTACLE_JUMP_PEAK_Y) * 0.38, 0.55, 1.0)
		_shadow_mesh.scale = Vector3(sh_scale, 1.0, sh_scale)
	if is_instance_valid(_base_ring):
		_base_ring.position.y = 0.032 - interp_y

	# Extra-snappy facing yaw tracking for pure manual player aim!
	var look_v := Vector3(aim_dir.x, 0.0, aim_dir.z)
	if look_v.length_squared() < 0.01 and velocity.length() > 0.4:
		look_v = velocity
	if look_v.length_squared() > 0.01:
		var target_yaw := atan2(-look_v.x, -look_v.z)
		var yaw_rate := 34.0 if is_player else 22.0
		visual_yaw = lerp_angle(visual_yaw, target_yaw, 1.0 - exp(-yaw_rate * dt))

	if is_instance_valid(_model_root):
		_model_root.rotation.y = visual_yaw

	if is_player:
		_update_manual_aim_guide(dt, interp_y)

	_animate_papercraft_rig(dt)
	_update_shader_fx()
	_update_hp_bar(dt)


func _update_manual_aim_guide(dt: float, interp_y: float) -> void:
	if not is_instance_valid(_aim_guide_root):
		return
	var show_guide := (GameState.phase == GameState.MatchPhase.PLAYING) and is_alive
	_aim_guide_root.visible = show_guide
	if not show_guide:
		return

	_aim_anim_t += dt
	_aim_guide_root.position.y = -interp_y

	var dir := _manual_aim_dir
	if dir.length_squared() < 0.001:
		dir = Vector3(-sin(visual_yaw), 0.0, -cos(visual_yaw))
	var ray_yaw := atan2(-dir.x, -dir.z)
	var dist := _manual_aim_dist
	var on_target := _manual_aim_on_enemy

	# High-contrast warm amber-gold (crisp over both meadow & cream sand) -> vivid Coral-Red ("ON TARGET!")
	var col_core := Color(1.0, 0.30, 0.14, 0.80) if on_target else Color(0.96, 0.52, 0.12, 0.58)
	var col_seg := Color(1.0, 0.24, 0.12, 0.98) if on_target else Color(0.98, 0.56, 0.14, 0.94)
	var col_ring := Color(1.0, 0.22, 0.10, 1.0) if on_target else Color(0.98, 0.54, 0.12, 0.96)

	if _aim_core_mat != null:
		_aim_core_mat.albedo_color = col_core
	if _aim_seg_mat != null:
		_aim_seg_mat.albedo_color = col_seg
	if _aim_crosshair_mat != null:
		_aim_crosshair_mat.albedo_color = col_ring

	# Continuous core beam from muzzle floor projection to exact wall/enemy stop point
	var start_offset := 0.82
	var beam_len := maxf(0.15, dist - start_offset)
	if is_instance_valid(_aim_line):
		_aim_line.scale = Vector3(1.85 if on_target else 1.0, 1.0, beam_len)
		_aim_line.rotation.y = ray_yaw
		_aim_line.position = dir * (start_offset + beam_len * 0.5) + Vector3(0.0, 0.09, 0.0)

	# Animated dotted/segmented laser dashes scrolling along exact manual ray
	var spacing := 1.05
	var scroll := fmod(_aim_anim_t * (5.2 if on_target else 3.2), spacing)
	var max_seg_dist := dist - 0.52
	for i in range(_aim_segments.size()):
		var seg := _aim_segments[i]
		var d := start_offset + 0.18 + scroll + float(i) * spacing
		if d <= max_seg_dist:
			seg.visible = true
			seg.position = dir * d + Vector3(0.0, 0.115, 0.0)
			seg.rotation.y = ray_yaw
			seg.scale = Vector3(1.38 if on_target else 1.0, 1.0, 1.15 if on_target else 1.0)
		else:
			seg.visible = false

	# Glowing ground crosshair ring accurately stopping at the wall or enemy
	if is_instance_valid(_aim_crosshair_root):
		_aim_crosshair_root.position = dir * dist + Vector3(0.0, 0.10, 0.0)
		var pulse := (1.22 + sin(_aim_anim_t * 14.0) * 0.10) if on_target else (0.94 + sin(_aim_anim_t * 4.5) * 0.04)
		_aim_crosshair_root.scale = Vector3(pulse, 1.0, pulse)
		_aim_crosshair_root.rotation.y = _aim_anim_t * (3.2 if on_target else 0.8)


func _start_obstacle_jump(override_dir: Vector3 = Vector3.ZERO) -> void:
	_jump_time = OBSTACLE_JUMP_DURATION
	_jump_height = 0.0
	_dash_cd = OBSTACLE_JUMP_COOLDOWN
	_dash_time = 0.0

	var dir := Vector3(override_dir.x, 0.0, override_dir.z)
	if dir.length_squared() < 0.01:
		var mdir := Vector3(move_input.x, 0.0, move_input.y)
		dir = mdir if mdir.length() > 0.12 else Vector3(aim_dir.x, 0.0, aim_dir.z)
	if dir.length_squared() < 0.01:
		dir = Vector3.RIGHT
	_jump_dir = dir.normalized()

	# Temporarily disable wall cover collision (layer 2) while airborne so we soar cleanly over obstacles!
	collision_mask = 0

	AudioManager.play_sfx("dash", -5.5, 0.16)
	if is_instance_valid(_splat_mgr):
		_splat_mgr.spawn_confetti_burst(global_position, team, 8, false)


func _finish_obstacle_jump() -> void:
	_jump_time = 0.0
	_jump_height = 0.0
	global_position.y = 0.0
	collision_mask = 2 | 4
	_nudge_out_of_cover()
	if is_instance_valid(_splat_mgr):
		for _k in range(4):
			_splat_mgr.spawn_dash_scrap(global_position, team)


func _is_overlapping_cover(test_pos: Vector3) -> bool:
	var w3d := get_world_3d()
	if w3d == null or w3d.direct_space_state == null:
		return false
	var q := PhysicsShapeQueryParameters3D.new()
	var sph := SphereShape3D.new()
	sph.radius = 0.52
	q.shape = sph
	q.transform = Transform3D(Basis.IDENTITY, Vector3(test_pos.x, 0.78, test_pos.z))
	q.collision_mask = 2
	var hits := w3d.direct_space_state.intersect_shape(q, 1)
	return not hits.is_empty()


func _nudge_out_of_cover() -> void:
	"""Ensures landing from an Obstacle Jump never leaves the trooper stuck inside a wall, crate, or monument."""
	var base_p := Vector3(
		clampf(global_position.x, -GameState.ARENA_HALF_W + 0.55, GameState.ARENA_HALF_W - 0.55),
		0.0,
		clampf(global_position.z, -GameState.ARENA_HALF_D + 0.55, GameState.ARENA_HALF_D - 0.55)
	)
	if not _is_overlapping_cover(base_p):
		global_position = base_p
		return

	var fwd := _jump_dir if _jump_dir.length_squared() > 0.01 else Vector3.RIGHT
	var side := Vector3(-fwd.z, 0.0, fwd.x)
	var dirs: Array[Vector3] = [
		fwd,
		(fwd + side * 0.5).normalized(),
		(fwd - side * 0.5).normalized(),
		side,
		-side,
		(-fwd + side * 0.5).normalized(),
		(-fwd - side * 0.5).normalized(),
		-fwd,
	]
	var dists: Array[float] = [0.45, 0.90, 1.35, 1.85, 2.40, 3.00]
	for dist in dists:
		for d in dirs:
			var cand: Vector3 = base_p + d * dist
			cand.x = clampf(cand.x, -GameState.ARENA_HALF_W + 0.55, GameState.ARENA_HALF_W - 0.55)
			cand.z = clampf(cand.z, -GameState.ARENA_HALF_D + 0.55, GameState.ARENA_HALF_D - 0.55)
			if not _is_overlapping_cover(cand):
				global_position = cand
				return
	global_position = base_p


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
	_jump_auto_cd = maxf(0.0, _jump_auto_cd - delta)
	spawn_shield_timer = maxf(0.0, spawn_shield_timer - delta)
	_hit_flash = maxf(0.0, _hit_flash - delta * 5.2)
	_hp_bar_flash = maxf(0.0, _hp_bar_flash - delta * 6.0)
	_shield_pulse = maxf(0.0, _shield_pulse - delta * 6.5)
	_recoil = maxf(0.0, _recoil - delta * 8.5)

	# Tick active superpower countdown
	if active_powerup != -1:
		powerup_timer -= delta
		if powerup_timer <= 0.0:
			clear_powerup()
		elif is_player:
			_emit_player_powerup_hud()

	# Drive AI for NPCs, OR for everyone during Title Screen live attract mode!
	var use_ai := (not is_player) or (GameState.phase == GameState.MatchPhase.TITLE)
	if use_ai and is_instance_valid(_ai_brain):
		_ai_brain.tick_ai(delta)

	# Handle Dash / Obstacle Jump trigger
	if wants_dash and _dash_cd <= 0.0 and _dash_time <= 0.0 and _jump_time <= 0.0:
		if has_powerup(PowerupPickup.Type.OBSTACLE_JUMP):
			_start_obstacle_jump()
		else:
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
	if not is_player:
		speed *= ai_speed_mult
	if role == GameState.Role.SUPPORT:
		speed *= 1.06
	elif role == GameState.Role.DEFENDER:
		speed *= 0.96
	if has_powerup(PowerupPickup.Type.TURBO):
		speed *= TURBO_SPEED_MULT

	if _jump_time > 0.0:
		# Smooth parabolic Obstacle Jump arc soaring cleanly over cardboard walls, crates, rocks, and monument!
		_jump_time = maxf(0.0, _jump_time - delta)
		var p := 1.0 - clampf(_jump_time / OBSTACLE_JUMP_DURATION, 0.0, 1.0)
		_jump_height = 4.0 * OBSTACLE_JUMP_PEAK_Y * p * (1.0 - p)

		# Keep crisp forward flight momentum with light air steering
		var steer := Vector3(move_input.x, 0.0, move_input.y)
		if steer.length() > 0.15:
			var steer_n := steer.normalized()
			_jump_dir = _jump_dir.lerp(steer_n, 1.0 - exp(-2.4 * delta)).normalized()
		_move_vel = _jump_dir * OBSTACLE_JUMP_SPEED
		_knockback_vel *= exp(-12.0 * delta)

		velocity = _move_vel
		velocity.y = 0.0
		collision_mask = 0
		move_and_slide()

		global_position.x = clampf(global_position.x, -GameState.ARENA_HALF_W + 0.45, GameState.ARENA_HALF_W - 0.45)
		global_position.z = clampf(global_position.z, -GameState.ARENA_HALF_D + 0.45, GameState.ARENA_HALF_D - 0.45)
		global_position.y = _jump_height

		_dash_scrap_accum += delta
		if _dash_scrap_accum >= 0.065 and is_instance_valid(_splat_mgr):
			_dash_scrap_accum = 0.0
			_splat_mgr.spawn_dash_scrap(global_position, team)

		if _jump_time <= 0.0:
			_finish_obstacle_jump()
	else:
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
		collision_mask = 2 | 4
		move_and_slide()

		# Keep stored move velocity aligned when gliding along walls so corner exits feel snappy
		var hit_interior_cover := false
		var cover_push_dir := Vector3.ZERO
		if get_slide_collision_count() > 0:
			var slid_move := Vector3(velocity.x, 0.0, velocity.z) - _knockback_vel
			_move_vel = _move_vel.lerp(slid_move, 0.45)

			# Auto-leap over cover when OBSTACLE_JUMP is active and moving briskly into an interior obstacle!
			if has_powerup(PowerupPickup.Type.OBSTACLE_JUMP) and _jump_auto_cd <= 0.0 and move_input.length() > 0.65:
				var in_dir := Vector3(move_input.x, 0.0, move_input.y).normalized()
				var inside_arena := absf(global_position.x) < GameState.ARENA_HALF_W - 0.95 and absf(global_position.z) < GameState.ARENA_HALF_D - 0.95
				if inside_arena:
					for c_idx in range(get_slide_collision_count()):
						var col := get_slide_collision(c_idx)
						var col_obj := col.get_collider()
						if col_obj is StaticBody3D and ((col_obj as StaticBody3D).collision_layer & 2) != 0:
							var n := Vector3(col.get_normal().x, 0.0, col.get_normal().z)
							if n.length_squared() > 0.01 and in_dir.dot(-n.normalized()) > 0.42:
								hit_interior_cover = true
								cover_push_dir = in_dir
								break

		global_position.y = 0.0
		global_position.x = clampf(global_position.x, -GameState.ARENA_HALF_W, GameState.ARENA_HALF_W)
		global_position.z = clampf(global_position.z, -GameState.ARENA_HALF_D, GameState.ARENA_HALF_D)

		if hit_interior_cover:
			_jump_auto_cd = 0.90
			_start_obstacle_jump(cover_push_dir)

	# Golden paper-confetti speed trail while TURBO superpower is active!
	if has_powerup(PowerupPickup.Type.TURBO) and Vector2(velocity.x, velocity.z).length() > 1.5:
		_turbo_trail_accum += delta
		if _turbo_trail_accum >= 0.095 and is_instance_valid(_splat_mgr):
			_turbo_trail_accum = 0.0
			_splat_mgr.spawn_confetti_burst(global_position, team, 2, false)

	_curr_phys_pos = global_position

	# Firing paintballs!
	if wants_fire and _fire_cd <= 0.0 and _dash_time <= 0.0:
		_fire_paintball()

	_emit_player_hud()


func _fire_paintball() -> void:
	var cd := FIRE_COOLDOWN
	if not is_player:
		cd *= ai_fire_cd_mult
	if has_powerup(PowerupPickup.Type.TURBO):
		cd /= TURBO_FIRE_RATE_MULT
	_fire_cd = cd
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
		visual_muzzle.y = clampf(visual_muzzle.y, global_position.y + 0.65, global_position.y + 1.02)

	var dmg_mult := 1.0 if is_player else ai_damage_mult
	if has_powerup(PowerupPickup.Type.TWIN_SHOT):
		# TWIN_SHOT superpower: fire 2 parallel lines of paintballs simultaneously (18 dmg each)!
		var right_v := Vector3(-shoot_dir.z, 0.0, shoot_dir.x)
		var sides: Array[float] = [-1.0, 1.0]
		if is_instance_valid(_projectiles_parent):
			for side in sides:
				var lat: Vector3 = right_v * (side * TWIN_SHOT_OFFSET)
				var pb := Paintball.new()
				_projectiles_parent.add_child(pb)
				pb.setup(chest_origin + lat, shoot_dir, team, self, _splat_mgr, visual_muzzle + lat, TWIN_SHOT_DAMAGE * dmg_mult)
		if is_instance_valid(_splat_mgr):
			_splat_mgr.spawn_paint_splash(visual_muzzle + right_v * TWIN_SHOT_OFFSET, team, 2)
			_splat_mgr.spawn_paint_splash(visual_muzzle - right_v * TWIN_SHOT_OFFSET, team, 2)
	else:
		if is_instance_valid(_projectiles_parent):
			var pb := Paintball.new()
			_projectiles_parent.add_child(pb)
			pb.setup(chest_origin, shoot_dir, team, self, _splat_mgr, visual_muzzle, 20.0 * dmg_mult)
		if is_instance_valid(_splat_mgr):
			_splat_mgr.spawn_paint_splash(visual_muzzle, team, 2)

	var vol := -7.5 if is_player else -15.5
	AudioManager.play_sfx("shoot", vol, 0.12)


func _animate_papercraft_rig(dt: float) -> void:
	var spd := Vector2(velocity.x, velocity.z).length()
	var spd_ratio := clampf(spd / maxf(BASE_MOVE_SPEED, 0.1), 0.0, 1.25)
	_move_blend = lerpf(_move_blend, minf(spd_ratio, 1.0), 1.0 - exp(-12.0 * dt))
	_dash_blend = lerpf(_dash_blend, 1.0 if (_dash_time > 0.0 or _jump_time > 0.0) else 0.0, 1.0 - exp(-18.0 * dt))

	var phase_speed := lerpf(2.1, 9.2, _move_blend) * lerpf(1.0, 1.70, _dash_blend)
	if has_powerup(PowerupPickup.Type.TURBO):
		phase_speed *= 1.22
	_walk_phase += dt * phase_speed

	var hop_amp := lerpf(0.022, 0.155, _move_blend)
	var hop := absf(sin(_walk_phase)) * hop_amp
	if is_instance_valid(_body_pivot):
		_body_pivot.position.y = 0.56 + (0.08 if _jump_time > 0.0 else hop)
		# Continuous paper-toy tilt & squash-stretch (zero binary snapping!)
		var lean_fwd := lerpf(-0.09 * _move_blend, -0.26, _dash_blend)
		var waddle := 0.0 if _jump_time > 0.0 else (sin(_walk_phase) * lerpf(0.014, 0.105, _move_blend))
		_body_pivot.rotation = Vector3(lean_fwd, 0.0, waddle)
		var stretch_amp := lerpf(0.14, 0.52, _move_blend)
		var stretch := 1.08 if _jump_time > 0.0 else (1.0 + (hop - hop_amp * 0.45) * stretch_amp)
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

	# Invincible golden origami shield vs spawn protection shield
	var is_immune := has_powerup(PowerupPickup.Type.IMMUNITY)
	if is_instance_valid(_immunity_sphere):
		_immunity_sphere.visible = is_immune
		if is_immune:
			var isp := 1.0 + sin(_walk_phase * 2.2) * 0.04 + _shield_pulse * 0.18
			_immunity_sphere.scale = Vector3.ONE * isp
			_immunity_sphere.rotation.y += dt * 1.45
			if is_instance_valid(_immunity_halo):
				_immunity_halo.rotation.y -= dt * 3.1
			if _immunity_mat != null:
				var alpha := clampf(0.32 + _shield_pulse * 0.34, 0.30, 0.68)
				_immunity_mat.albedo_color = Color(1.0, 0.86, 0.26, alpha)

	if is_instance_valid(_shield_sphere):
		_shield_sphere.visible = (not is_immune) and (spawn_shield_timer > 0.0)
		if _shield_sphere.visible:
			var sp := 1.0 + sin(_walk_phase * 2.5) * 0.05 + _shield_pulse * 0.14
			_shield_sphere.scale = Vector3.ONE * sp

	# Cute fluttering origami wings on back when OBSTACLE_JUMP is active!
	var show_wings := has_powerup(PowerupPickup.Type.OBSTACLE_JUMP) or _jump_time > 0.0
	if is_instance_valid(_wings_root):
		_wings_root.visible = show_wings
		if show_wings:
			var t_sec := Time.get_ticks_msec() * 0.001
			var flap_freq := 24.0 if _jump_time > 0.0 else 7.5
			var flap_amp := 0.58 if _jump_time > 0.0 else 0.22
			var flap := sin(t_sec * flap_freq) * flap_amp
			if is_instance_valid(_left_wing):
				_left_wing.rotation.y = 0.20 + flap
				_left_wing.rotation.z = 0.10 + flap * 0.35
			if is_instance_valid(_right_wing):
				_right_wing.rotation.y = -0.20 - flap
				_right_wing.rotation.z = -0.10 - flap * 0.35

	# Twin-shot coral-gold muzzle aura
	if is_instance_valid(_twin_muzzle_glow):
		var show_twin := has_powerup(PowerupPickup.Type.TWIN_SHOT)
		_twin_muzzle_glow.visible = show_twin
		if show_twin:
			var tp := 1.0 + sin(_walk_phase * 3.0) * 0.12
			_twin_muzzle_glow.scale = Vector3.ONE * tp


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
	if has_powerup(PowerupPickup.Type.IMMUNITY):
		_shield_pulse = 1.0
		AudioManager.play_sfx("ui_click", -9.5, 0.20)
		if is_instance_valid(_splat_mgr):
			_splat_mgr.spawn_confetti_burst(global_position + Vector3(0.0, 0.65, 0.0), team, 7, false)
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
	collision_mask = 2 | 4
	_jump_time = 0.0
	_jump_height = 0.0
	global_position.y = 0.0
	clear_powerup()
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
		if is_instance_valid(attacker) and attacker is Fighter:
			var att := attacker as Fighter
			GameState.record_fighter_kill(att.display_name, att.team, att.is_player)
			GameState.feed_event.emit("%s TAGGED %s!" % [att.display_name, display_name], GameState.get_team_color(att.team))
		else:
			if team == GameState.Team.RED:
				GameState.blue_total_tags += 1
			else:
				GameState.red_total_tags += 1

	_emit_player_hud()


func _emit_player_hud() -> void:
	if is_player:
		var cd_max := OBSTACLE_JUMP_COOLDOWN if has_powerup(PowerupPickup.Type.OBSTACLE_JUMP) else DASH_COOLDOWN
		var dash_ready := clampf(1.0 - (_dash_cd / maxf(0.1, cd_max)), 0.0, 1.0)
		GameState.player_hud_updated.emit(hp, MAX_HP, dash_ready, carried_flag != null, respawn_timer if not is_alive else 0.0)
