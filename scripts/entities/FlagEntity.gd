class_name FlagEntity
extends Node3D

## Interactive Paper-Craft CTF Flag with animated fluttering banner shader,
## pedestal aura, carrier mount attachment, and dropped auto-return countdown.

enum State { AT_BASE = 0, CARRIED = 1, DROPPED = 2 }

const PICKUP_RADIUS: float = 1.65
const AUTO_RETURN_TIME: float = 10.0

var team: int = GameState.Team.RED
var state: int = State.AT_BASE
var home_position: Vector3 = Vector3.ZERO
var carrier: Fighter = null
var drop_timer: float = 0.0

var _visual_root: Node3D
var _beacon_ring: MeshInstance3D
var _bob_time: float = 0.0


func setup(p_team: int, p_home: Vector3) -> void:
	team = p_team
	home_position = p_home
	position = p_home

	var flag_scene: PackedScene = load("res://assets/models/flag_entity.glb")
	if flag_scene:
		_visual_root = flag_scene.instantiate() as Node3D
		add_child(_visual_root)
		GameState.apply_paper_materials(_visual_root, team, false)
		# Upgrade FlagPennant to our animated fluttering cut-paper shader!
		var pennant := _visual_root.find_child("FlagPennant", true, false) as MeshInstance3D
		if pennant:
			var fmat := ShaderMaterial.new()
			fmat.shader = load("res://shaders/flag_flutter.gdshader")
			fmat.set_shader_parameter("flag_color", GameState.get_team_color(team))
			fmat.set_shader_parameter("stripe_color", GameState.COL_PAPER_WHITE)
			fmat.set_shader_parameter("paper_albedo_tex", GameState.paper_albedo)
			fmat.set_shader_parameter("paper_normal_tex", GameState.paper_normal)
			fmat.set_shader_parameter("wave_speed", 4.8)
			fmat.set_shader_parameter("wave_amp", 0.14)
			pennant.set_surface_override_material(0, fmat)

	# Ground highlight beacon ring (pulses brightly when dropped or ready at base!)
	_beacon_ring = MeshInstance3D.new()
	var tor := TorusMesh.new()
	tor.inner_radius = 0.95
	tor.outer_radius = 1.18
	tor.rings = 24
	tor.ring_segments = 8
	_beacon_ring.mesh = tor
	var bmat := StandardMaterial3D.new()
	bmat.albedo_color = GameState.COL_GOLD
	bmat.emission_enabled = true
	bmat.emission = GameState.get_team_color(team).lerp(GameState.COL_GOLD, 0.5)
	bmat.emission_energy_multiplier = 0.9
	_beacon_ring.material_override = bmat
	_beacon_ring.scale = Vector3(1.0, 0.18, 1.0)
	_beacon_ring.position = Vector3(0.0, 0.08, 0.0)
	_beacon_ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_beacon_ring)

	reset_to_base(false)


func _process(delta: float) -> void:
	_bob_time += delta
	if state == State.CARRIED and is_instance_valid(carrier):
		var mount := carrier.get_flag_mount_transform()
		global_position = mount.origin
		rotation = Vector3(-0.28, carrier.visual_yaw + PI, 0.0)
		scale = Vector3.ONE * 0.84
		_beacon_ring.visible = false
	else:
		scale = Vector3.ONE
		if _visual_root:
			_visual_root.position.y = (0.48 if state == State.AT_BASE else 0.08) + sin(_bob_time * 3.0) * 0.07
			_visual_root.rotation.y = sin(_bob_time * 0.85) * 0.14 + (0.0 if team == GameState.Team.RED else PI)
		_beacon_ring.visible = true
		var pulse := 1.0 + sin(_bob_time * (6.0 if state == State.DROPPED else 2.5)) * 0.12
		_beacon_ring.scale = Vector3(pulse, 0.18, pulse)

	if state == State.DROPPED:
		drop_timer -= delta
		if drop_timer <= 0.0:
			reset_to_base(true)
			GameState.feed_event.emit("%s FLAG AUTO-RETURNED!" % GameState.get_team_name(team), GameState.get_team_color(team))


func pickup_by(fighter: Fighter) -> void:
	state = State.CARRIED
	carrier = fighter
	fighter.carried_flag = self
	AudioManager.play_sfx("flag_pickup", -4.0, 0.04)
	GameState.flag_status_changed.emit(team, "CARRIED", fighter.display_name)
	GameState.feed_event.emit("%s GRABBED THE %s FLAG!" % [fighter.display_name, GameState.get_team_name(team)], GameState.get_team_color(fighter.team))


func drop_at(world_pos: Vector3) -> void:
	if is_instance_valid(carrier):
		carrier.carried_flag = null
	carrier = null
	state = State.DROPPED
	drop_timer = AUTO_RETURN_TIME
	global_position = Vector3(
		clampf(world_pos.x, -GameState.ARENA_HALF_W + 1.5, GameState.ARENA_HALF_W - 1.5),
		0.0,
		clampf(world_pos.z, -GameState.ARENA_HALF_D + 1.5, GameState.ARENA_HALF_D - 1.5)
	)
	rotation = Vector3.ZERO
	GameState.flag_status_changed.emit(team, "DROPPED", "")
	GameState.feed_event.emit("%s FLAG DROPPED!" % GameState.get_team_name(team), GameState.COL_GOLD)


func reset_to_base(play_sound: bool = true) -> void:
	if is_instance_valid(carrier):
		carrier.carried_flag = null
	carrier = null
	state = State.AT_BASE
	drop_timer = 0.0
	global_position = home_position
	rotation = Vector3.ZERO
	if play_sound:
		AudioManager.play_sfx("flag_return", -5.0, 0.05)
	GameState.flag_status_changed.emit(team, "AT_BASE", "")
