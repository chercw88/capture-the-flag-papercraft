class_name PaperJoystick
extends Control

## Multi-Touch + Mouse-Testable Paper-Craft Virtual Thumbstick.
## Captures initial touch in its generous thumb zone, then tracks drag & release
## globally via _input() so fast thumb sweeps outside the ring NEVER get stuck!

signal stick_changed(vec: Vector2, is_active: bool)
signal stick_pressed()

@export var accent_color: Color = GameState.COL_RED_PRIMARY
@export var is_aim_stick: bool = false
@export var max_radius: float = 72.0
@export var knob_radius: float = 33.0
@export var deadzone: float = 0.08
@export var manual_drag_threshold_px: float = 26.0
@export var follow_thumb: bool = true

var output_vector: Vector2 = Vector2.ZERO
var is_pressed: bool = false
var is_manual_aiming: bool = false
var is_locked_on: bool = false
var has_auto_target: bool = false

var _touch_index: int = -1
var _mouse_active: bool = false
var _base_center: Vector2 = Vector2.ZERO
var _touch_origin: Vector2 = Vector2.ZERO
var _knob_offset: Vector2 = Vector2.ZERO
var _pulse_time: float = 0.0


func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_STOP
	_base_center = size * 0.5
	resized.connect(func(): if not is_pressed: _base_center = size * 0.5)


func set_aim_feedback(locked: bool, auto_ready: bool) -> void:
	if is_locked_on != locked or has_auto_target != auto_ready:
		is_locked_on = locked
		has_auto_target = auto_ready
		queue_redraw()


func _process(delta: float) -> void:
	if is_aim_stick and is_visible_in_tree() and (is_pressed or is_locked_on or has_auto_target):
		_pulse_time += delta
		queue_redraw()


func reset_stick() -> void:
	_touch_index = -1
	_mouse_active = false
	is_pressed = false
	is_manual_aiming = false
	output_vector = Vector2.ZERO
	_knob_offset = Vector2.ZERO
	_base_center = size * 0.5
	_touch_origin = _base_center
	stick_changed.emit(Vector2.ZERO, false)
	queue_redraw()


func _gui_input(event: InputEvent) -> void:
	if not is_visible_in_tree():
		return

	if event is InputEventScreenTouch:
		var ev := event as InputEventScreenTouch
		if ev.pressed and _touch_index == -1:
			_touch_index = ev.index
			_begin_drag(ev.position)
			accept_event()

	elif event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		# Ignore emulated mouse events synthesized from touchscreens
		if mb.button_index == MOUSE_BUTTON_LEFT and mb.device != -1:
			if mb.pressed and _touch_index == -1 and not _mouse_active:
				_mouse_active = true
				_begin_drag(mb.position)
				accept_event()


func _input(event: InputEvent) -> void:
	if not is_visible_in_tree():
		if is_pressed:
			reset_stick()
		return

	# Track our active finger anywhere on screen so rapid swipes never get stuck!
	if _touch_index != -1:
		if event is InputEventScreenDrag:
			var ev := event as InputEventScreenDrag
			if ev.index == _touch_index:
				var local_pos := get_global_transform_with_canvas().affine_inverse() * ev.position
				_update_drag(local_pos)
		elif event is InputEventScreenTouch:
			var ev := event as InputEventScreenTouch
			if ev.index == _touch_index and not ev.pressed:
				reset_stick()

	elif _mouse_active:
		if event is InputEventMouseMotion:
			var mm := event as InputEventMouseMotion
			var local_pos := get_global_transform_with_canvas().affine_inverse() * mm.position
			_update_drag(local_pos)
		elif event is InputEventMouseButton:
			var mb := event as InputEventMouseButton
			if mb.button_index == MOUSE_BUTTON_LEFT and not mb.pressed:
				reset_stick()


func _clamp_base(pos: Vector2) -> Vector2:
	var pad := max_radius + 8.0
	return Vector2(
		clampf(pos.x, pad, maxf(pad, size.x - pad)),
		clampf(pos.y, pad, maxf(pad, size.y - pad))
	)


func _begin_drag(local_pos: Vector2) -> void:
	is_pressed = true
	is_manual_aiming = false
	_touch_origin = local_pos
	_base_center = _clamp_base(local_pos)
	_knob_offset = Vector2.ZERO
	output_vector = Vector2.ZERO
	stick_pressed.emit()
	_update_drag(local_pos)


func _update_drag(local_pos: Vector2) -> void:
	# For the aim stick, measure displacement from the EXACT initial touch point (_touch_origin)
	# so touching near the outer edge NEVER creates a fake direction vector that breaks auto-aim!
	if is_aim_stick:
		var raw_delta := local_pos - _touch_origin
		var raw_dist := raw_delta.length()
		if not is_manual_aiming and raw_dist >= manual_drag_threshold_px:
			is_manual_aiming = true
		elif is_manual_aiming and raw_dist < manual_drag_threshold_px * 0.55:
			is_manual_aiming = false

		if not is_manual_aiming:
			_knob_offset = raw_delta * 0.35
			output_vector = Vector2.ZERO
		else:
			var clamped_delta := raw_delta
			if raw_dist > max_radius and raw_dist > 0.001:
				clamped_delta = (raw_delta / raw_dist) * max_radius
			_knob_offset = clamped_delta
			output_vector = (raw_delta / raw_dist) * clampf((raw_dist - manual_drag_threshold_px * 0.5) / max_radius, 0.25, 1.0)
		stick_changed.emit(output_vector, is_pressed)
		queue_redraw()
		return

	var delta := local_pos - _base_center
	var dist := delta.length()

	# Soft thumb-follow recentering on movement stick so fast direction flips feel effortless
	var follow_limit := max_radius * 1.12
	if follow_thumb and dist > follow_limit and dist > 0.001:
		var dir := delta / dist
		_base_center = _clamp_base(local_pos - dir * follow_limit)
		delta = local_pos - _base_center
		dist = delta.length()

	if dist > max_radius and dist > 0.001:
		delta = (delta / dist) * max_radius
		dist = max_radius
	_knob_offset = delta

	var norm := dist / max_radius
	if norm < deadzone:
		output_vector = Vector2.ZERO
	else:
		var scaled := (norm - deadzone) / (1.0 - deadzone)
		output_vector = delta.normalized() * clampf(scaled, 0.0, 1.0)

	stick_changed.emit(output_vector, is_pressed)
	queue_redraw()


func _draw() -> void:
	var c := _base_center if is_pressed else size * 0.5
	var base_alpha := 0.94 if is_pressed else 0.68
	var ring_col := GameState.COL_RED_PRIMARY if (is_aim_stick and is_locked_on) else accent_color

	# Soft warm drop shadow under cardstock ring
	draw_circle(c + Vector2(0, 5), max_radius + 4.0, Color(0.14, 0.10, 0.07, 0.24 * base_alpha))

	# Outer die-cut white paper ring + translucent cream core
	draw_circle(c, max_radius, Color(0.96, 0.93, 0.87, 0.38 * base_alpha))
	draw_arc(c, max_radius, 0.0, TAU, 36, Color(0.99, 0.98, 0.95, 0.92 * base_alpha), 5.0, true)

	# Aim stick magnetic lock-on / auto-target pulse halo
	if is_aim_stick and (is_locked_on or has_auto_target):
		var pulse := 0.5 + 0.5 * sin(_pulse_time * (8.5 if is_locked_on else 3.8))
		var halo_r := max_radius + (6.0 + pulse * 3.5 if is_locked_on else 4.0)
		var halo_a := (0.78 + 0.20 * pulse) if is_locked_on else (0.34 + 0.18 * pulse)
		var halo_col := GameState.COL_RED_PRIMARY if is_locked_on else GameState.COL_GOLD
		draw_arc(c, halo_r, 0.0, TAU, 36, Color(halo_col.r, halo_col.g, halo_col.b, halo_a), 3.8 if is_locked_on else 2.6, true)

	# Stitched inner guide ring
	var segs := 16
	for i in range(segs):
		var a0 := float(i) * TAU / float(segs)
		var a1 := a0 + (TAU / float(segs)) * 0.52
		draw_arc(c, max_radius * 0.66, a0, a1, 4, Color(ring_col.r, ring_col.g, ring_col.b, 0.52 * base_alpha), 2.5, true)

	# 4 small directional cardstock notches
	for k in range(4):
		var ang := float(k) * PI * 0.5
		var p0 := c + Vector2(cos(ang), sin(ang)) * (max_radius - 11.0)
		var p1 := c + Vector2(cos(ang), sin(ang)) * (max_radius - 3.0)
		draw_line(p0, p1, Color(ring_col.r, ring_col.g, ring_col.b, 0.72 * base_alpha), 3.0, true)

	# Directional aim indicator wedge on the outer ring when manually dragging the aim stick
	if is_aim_stick and is_pressed and output_vector.length() > 0.08:
		var aim_ang := output_vector.angle()
		var tip := c + Vector2(cos(aim_ang), sin(aim_ang)) * (max_radius + 11.0)
		var left_pt := c + Vector2(cos(aim_ang - 0.16), sin(aim_ang - 0.16)) * (max_radius - 1.0)
		var right_pt := c + Vector2(cos(aim_ang + 0.16), sin(aim_ang + 0.16)) * (max_radius - 1.0)
		draw_colored_polygon(PackedVector2Array([tip, left_pt, right_pt]), ring_col)

	# Raised tactile cardstock thumb puck!
	var kc := c + _knob_offset
	draw_circle(kc + Vector2(0, 4), knob_radius, Color(0.12, 0.08, 0.05, 0.32))
	draw_circle(kc, knob_radius, Color(GameState.COL_PAPER_CREAM.r, GameState.COL_PAPER_CREAM.g, GameState.COL_PAPER_CREAM.b, 0.96))
	draw_arc(kc, knob_radius, 0.0, TAU, 28, ring_col, 5.0, true)
	draw_circle(kc, knob_radius * 0.44, ring_col if is_pressed else Color(ring_col.r, ring_col.g, ring_col.b, 0.78))

	if is_aim_stick:
		var r := knob_radius * 0.26
		draw_line(kc + Vector2(-r, 0), kc + Vector2(r, 0), GameState.COL_PAPER_WHITE, 2.6, true)
		draw_line(kc + Vector2(0, -r), kc + Vector2(0, r), GameState.COL_PAPER_WHITE, 2.6, true)
		if is_locked_on or has_auto_target:
			draw_arc(kc, knob_radius * 0.64, 0.0, TAU, 20, Color(ring_col.r, ring_col.g, ring_col.b, 0.85 if is_locked_on else 0.45), 2.2, true)
	else:
		draw_circle(kc, 5.5, GameState.COL_PAPER_WHITE)
