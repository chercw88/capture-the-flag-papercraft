class_name PaperJoystick
extends Control

## Multi-Touch + Mouse-Testable Paper-Craft Virtual Thumbstick.
## Captures initial touch in its generous thumb zone, then tracks drag & release
## globally via _input() so fast thumb sweeps outside the ring NEVER get stuck!

signal stick_changed(vec: Vector2, is_active: bool)

@export var accent_color: Color = GameState.COL_RED_PRIMARY
@export var is_aim_stick: bool = false
@export var max_radius: float = 70.0
@export var knob_radius: float = 32.0
@export var deadzone: float = 0.12

var output_vector: Vector2 = Vector2.ZERO
var is_pressed: bool = false

var _touch_index: int = -1
var _mouse_active: bool = false
var _base_center: Vector2 = Vector2.ZERO
var _knob_offset: Vector2 = Vector2.ZERO


func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_STOP
	_base_center = size * 0.5
	resized.connect(func(): if not is_pressed: _base_center = size * 0.5)


func reset_stick() -> void:
	_touch_index = -1
	_mouse_active = false
	is_pressed = false
	output_vector = Vector2.ZERO
	_knob_offset = Vector2.ZERO
	_base_center = size * 0.5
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


func _begin_drag(local_pos: Vector2) -> void:
	is_pressed = true
	_base_center = Vector2(
		clampf(local_pos.x, max_radius + 8.0, maxf(max_radius + 8.0, size.x - max_radius - 8.0)),
		clampf(local_pos.y, max_radius + 8.0, maxf(max_radius + 8.0, size.y - max_radius - 8.0))
	)
	_update_drag(local_pos)


func _update_drag(local_pos: Vector2) -> void:
	var delta := local_pos - _base_center
	var dist := delta.length()
	if dist > max_radius:
		delta = delta.normalized() * max_radius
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
	var base_alpha := 0.92 if is_pressed else 0.62

	# Soft warm drop shadow under cardstock ring
	draw_circle(c + Vector2(0, 5), max_radius + 4.0, Color(0.14, 0.10, 0.07, 0.24 * base_alpha))

	# Outer die-cut white paper ring + translucent cream core
	draw_circle(c, max_radius, Color(0.96, 0.93, 0.87, 0.36 * base_alpha))
	draw_arc(c, max_radius, 0.0, TAU, 36, Color(0.99, 0.98, 0.95, 0.90 * base_alpha), 5.0, true)

	# Stitched inner guide ring
	var segs := 16
	for i in range(segs):
		var a0 := float(i) * TAU / float(segs)
		var a1 := a0 + (TAU / float(segs)) * 0.52
		draw_arc(c, max_radius * 0.66, a0, a1, 4, Color(accent_color.r, accent_color.g, accent_color.b, 0.48 * base_alpha), 2.5, true)

	# 4 small directional cardstock notches
	for k in range(4):
		var ang := float(k) * PI * 0.5
		var p0 := c + Vector2(cos(ang), sin(ang)) * (max_radius - 11.0)
		var p1 := c + Vector2(cos(ang), sin(ang)) * (max_radius - 3.0)
		draw_line(p0, p1, Color(accent_color.r, accent_color.g, accent_color.b, 0.68 * base_alpha), 3.0, true)

	# Raised tactile cardstock thumb puck!
	var kc := c + _knob_offset
	draw_circle(kc + Vector2(0, 4), knob_radius, Color(0.12, 0.08, 0.05, 0.32))
	draw_circle(kc, knob_radius, Color(GameState.COL_PAPER_CREAM.r, GameState.COL_PAPER_CREAM.g, GameState.COL_PAPER_CREAM.b, 0.96))
	draw_arc(kc, knob_radius, 0.0, TAU, 28, accent_color, 5.0, true)
	draw_circle(kc, knob_radius * 0.42, accent_color if is_pressed else Color(accent_color.r, accent_color.g, accent_color.b, 0.74))

	if is_aim_stick:
		var r := knob_radius * 0.24
		draw_line(kc + Vector2(-r, 0), kc + Vector2(r, 0), GameState.COL_PAPER_WHITE, 2.5, true)
		draw_line(kc + Vector2(0, -r), kc + Vector2(0, r), GameState.COL_PAPER_WHITE, 2.5, true)
	else:
		draw_circle(kc, 5.5, GameState.COL_PAPER_WHITE)
