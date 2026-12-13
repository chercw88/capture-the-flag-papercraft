class_name CameraRig
extends Node3D

## Sunlit Tabletop Diorama Camera Rig.
## Uses a subtle telephoto FOV (36 deg) tilted at ~50 deg for an unmistakable
## physical papercraft miniature look, with smooth player follow, dynamic lead,
## subtle micro-shake, and a sweeping Title Screen showcase orbit!

var camera: Camera3D
var target_node: Node3D = null

var _trauma: float = 0.0
var _orbit_time: float = 0.0
var _focus_pos: Vector3 = Vector3.ZERO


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
		_focus_pos = _clamped_focus(target_node.global_position)


func _process(delta: float) -> void:
	_trauma = maxf(0.0, _trauma - delta * 2.4)

	if GameState.phase == GameState.MatchPhase.TITLE:
		_orbit_time += delta
		_apply_showcase_pose(_orbit_time)
		return

	if is_instance_valid(target_node):
		var desired := target_node.global_position
		if target_node is Fighter:
			var f := target_node as Fighter
			desired += Vector3(f.aim_dir.x, 0.0, f.aim_dir.z) * 1.9
		desired = _clamped_focus(desired)
		_focus_pos = _focus_pos.lerp(desired, clampf(delta * 5.8, 0.0, 1.0))

	# Elevated tilted top-down diorama vantage (shows both vertical paper-craft depth AND tactical arena overview!)
	var cam_offset := Vector3(0.0, 23.5, 18.8)
	var shake_val := _trauma * _trauma * 0.55
	var shake_vec := Vector3(
		randf_range(-shake_val, shake_val),
		randf_range(-shake_val * 0.4, shake_val * 0.4),
		randf_range(-shake_val, shake_val)
	)
	camera.global_position = _focus_pos + cam_offset + shake_vec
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
