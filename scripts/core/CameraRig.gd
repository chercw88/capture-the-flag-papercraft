class_name CameraRig
extends Node3D

## Sunlit Tabletop Diorama Camera Rig.
## Uses a subtle telephoto FOV (36 deg) tilted at ~50 deg for an unmistakable
## physical papercraft miniature look, with render-rate interpolated player follow,
## smoothly damped aim & velocity look-ahead, tactile trauma shake, and showcase orbit!

const CAM_OFFSET := Vector3(0.0, 23.5, 18.8)

var camera: Camera3D
var target_node: Node3D = null

var _trauma: float = 0.0
var _shake_time: float = 0.0
var _orbit_time: float = 0.0
var _focus_pos: Vector3 = Vector3.ZERO
var _aim_lead_offset: Vector3 = Vector3.ZERO
var _vel_lead_offset: Vector3 = Vector3.ZERO


func _ready() -> void:
	camera = Camera3D.new()
	camera.name = "DioramaCamera"
	camera.fov = 36.0
	camera.near = 0.5
	camera.far = 140.0
	camera.current = true
	add_child(camera)
	_focus_pos = Vector3.ZERO
	_apply_showcase_pose(0.0)


func add_trauma(amount: float) -> void:
	_trauma = clampf(_trauma + amount, 0.0, 1.0)


func snap_to_player() -> void:
	if is_instance_valid(target_node):
		var target_pos := _get_target_pos()
		_aim_lead_offset = Vector3.ZERO
		_vel_lead_offset = Vector3.ZERO
		_focus_pos = _clamped_focus(target_pos)
		if is_instance_valid(camera):
			camera.global_position = _focus_pos + CAM_OFFSET
			camera.look_at(_focus_pos, Vector3.UP)


func _get_target_pos() -> Vector3:
	if not is_instance_valid(target_node):
		return Vector3.ZERO
	if target_node.has_method("get_interpolated_position"):
		return target_node.get_interpolated_position()
	return target_node.global_position


func _process(delta: float) -> void:
	var dt := minf(delta, 0.05)
	_trauma = maxf(0.0, _trauma - dt * 2.5)
	_shake_time += dt

	if GameState.phase == GameState.MatchPhase.TITLE:
		_orbit_time += dt
		_apply_showcase_pose(_orbit_time)
		return

	if is_instance_valid(target_node):
		var target_pos := _get_target_pos()
		var desired_aim_lead := Vector3.ZERO
		var desired_vel_lead := Vector3.ZERO
		if target_node is Fighter:
			var f := target_node as Fighter
			var aim_flat := Vector3(f.aim_dir.x, 0.0, f.aim_dir.z)
			if aim_flat.length_squared() > 0.001:
				desired_aim_lead = aim_flat.normalized() * 1.55
			desired_vel_lead = Vector3(f.velocity.x, 0.0, f.velocity.z) * 0.16

		# Smooth look-ahead separately so aim snaps / target switches never yank the camera!
		_aim_lead_offset = _aim_lead_offset.lerp(desired_aim_lead, 1.0 - exp(-5.2 * dt))
		_vel_lead_offset = _vel_lead_offset.lerp(desired_vel_lead, 1.0 - exp(-4.5 * dt))

		var desired := _clamped_focus(target_pos + _aim_lead_offset + _vel_lead_offset)
		_focus_pos = _focus_pos.lerp(desired, 1.0 - exp(-8.5 * dt))

	# Smooth high-frequency trauma shake (consistent tactile feel at 30/60/120Hz)
	var shake_val := _trauma * _trauma * 0.55
	var shake_vec := Vector3(
		(sin(_shake_time * 47.0) * 0.65 + cos(_shake_time * 73.0) * 0.35) * shake_val,
		sin(_shake_time * 59.0) * shake_val * 0.35,
		(cos(_shake_time * 41.0) * 0.65 + sin(_shake_time * 67.0) * 0.35) * shake_val
	)
	camera.global_position = _focus_pos + CAM_OFFSET + shake_vec
	camera.look_at(_focus_pos, Vector3.UP)


func _clamped_focus(p: Vector3) -> Vector3:
	return Vector3(
		clampf(p.x, -10.8, 10.8),
		0.0,
		clampf(p.z, -5.2, 5.2)
	)


func _apply_showcase_pose(t: float) -> void:
	# Gentle sunlit craft-tabletop diorama sweep showing the full 3v3 battlefield!
	var ang := sin(t * 0.16) * 0.42
	var cam_pos := Vector3(sin(ang) * 12.0, 25.0 + cos(t * 0.25) * 1.4, 24.5 * cos(ang))
	camera.global_position = cam_pos
	camera.look_at(Vector3(0.0, 0.5, 0.0), Vector3.UP)
