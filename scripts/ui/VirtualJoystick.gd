class_name PaperJoystick
extends Control

## Multi-Touch + Mouse-Testable Paper-Craft Virtual Thumbstick.
## Captures initial touch in its generous thumb zone, then tracks drag & release
## globally via _input() so fast thumb sweeps outside the ring NEVER get stuck!

signal stick_changed(vec: Vector2, is_active: bool)
signal stick_pressed()

@export var accent_color: Color = GameState.COL_RED_PRIMARY
@export var is_aim_stick: bool = false
@export var max_radius: float = 108.0
@export var knob_radius: float = 44.0
@export var deadzone: float = 0.08
@export var manual_drag_threshold_px: float = 10.0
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
var _smoothed_aim_dir: Vector2 = Vector2.ZERO
var _raw_aim_dir: Vector2 = Vector2.ZERO
var _raw_aim_dist: float = 0.0


func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_STOP
	if is_aim_stick:
		max_radius = maxf(max_radius, 108.0)
		manual_drag_threshold_px = 10.0
	_base_center = size * 0.5
	resized.connect(func(): if not is_pressed: _base_center = size * 0.5)


func set_aim_feedback(locked: bool, auto_ready: bool) -> void:
	if is_locked_on != locked or has_auto_target != auto_ready:
		is_locked_on = locked
		has_auto_target = auto_ready
		queue_redraw()


func _process(delta: float) -> void:
	if is_aim_stick and is_visible_in_tree():
		if is_pressed and is_manual_aiming and _raw_aim_dir.length_squared() > 0.5 and _smoothed_aim_dir.length_squared() > 0.5:
			var rem := absf(_smoothed_aim_dir.angle_to(_raw_aim_dir))
			if rem > 0.002:
				var settle := 1.0 - exp(-22.0 * delta)
				var new_ang := lerp_angle(_smoothed_aim_dir.angle(), _raw_aim_dir.angle(), settle)
				_smoothed_aim_dir = Vector2.from_angle(new_ang)
				var clamped_len := minf(_raw_aim_dist, max_radius)
				_knob_offset = _smoothed_aim_dir * clamped_len
				var mag := clampf((_raw_aim_dist - manual_drag_threshold_px * 0.45) / maxf(1.0, max_radius - manual_drag_threshold_px * 0.45), 0.32, 1.0)
				output_vector = _smoothed_aim_dir * mag
				stick_changed.emit(output_vector, is_pressed)
		if is_pressed or is_locked_on or has_auto_target:
			_pulse_time += delta
			queue_redraw()


func reset_stick() -> void:
	_touch_index = -1
	_mouse_active = false
	is_pressed = false
	is_manual_aiming = false
	output_vector = Vector2.ZERO
	_knob_offset = Vector2.ZERO
	_smoothed_aim_dir = Vector2.ZERO
	_raw_aim_dir = Vector2.ZERO
	_raw_aim_dist = 0.0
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
	var pad := max_radius + 10.0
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
	_smoothed_aim_dir = Vector2.ZERO
	_raw_aim_dir = Vector2.ZERO
	_raw_aim_dist = 0.0
	output_vector = Vector2.ZERO
	stick_pressed.emit()
	_update_drag(local_pos)


func _update_drag(local_pos: Vector2) -> void:
	# For the aim stick, measure displacement from the EXACT initial touch point (_touch_origin)
	# so touching near the outer edge NEVER jumps aim sideways!
	if is_aim_stick:
		var raw_delta := local_pos - _touch_origin
		var raw_dist := raw_delta.length()
		_raw_aim_dist = raw_dist
		var thresh := manual_drag_threshold_px
		if not is_manual_aiming and raw_dist >= thresh:
			is_manual_aiming = true
		elif is_manual_aiming and raw_dist < thresh * 0.60:
			is_manual_aiming = false

		if not is_manual_aiming:
			_knob_offset = raw_delta * 0.55
			_smoothed_aim_dir = Vector2.ZERO
			_raw_aim_dir = Vector2.ZERO
			output_vector = Vector2.ZERO
		else:
			var target_dir := raw_delta / maxf(raw_dist, 0.001)
			_raw_aim_dir = target_dir
			if _smoothed_aim_dir.length_squared() < 0.01:
				# Instant initial lock-in when crossing the 10px threshold
				_smoothed_aim_dir = target_dir
			else:
				# Adaptive angular low-pass filter: damps thumb micro-tremor, stays snappy on rapid sweeps
				var ang_diff := absf(_smoothed_aim_dir.angle_to(target_dir))
				var blend := clampf(remap(ang_diff, 0.04, 0.42, 0.34, 0.86), 0.34, 0.86)
				var new_ang := lerp_angle(_smoothed_aim_dir.angle(), target_dir.angle(), blend)
				_smoothed_aim_dir = Vector2.from_angle(new_ang)

			var clamped_len := minf(raw_dist, max_radius)
			_knob_offset = _smoothed_aim_dir * clamped_len
			var mag := clampf((raw_dist - thresh * 0.45) / maxf(1.0, max_radius - thresh * 0.45), 0.32, 1.0)
			output_vector = _smoothed_aim_dir * mag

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
	var base_alpha := 0.95 if is_pressed else 0.70
	var ring_col := GameState.COL_RED_PRIMARY if (is_aim_stick and is_locked_on) else accent_color

	# Soft warm drop shadow under cardstock ring
	draw_circle(c + Vector2(0, 5), max_radius + 4.0, Color(0.14, 0.10, 0.07, 0.24 * base_alpha))

	# Outer die-cut white paper ring + translucent cream core
	draw_circle(c, max_radius, Color(0.96, 0.93, 0.87, 0.38 * base_alpha))
	draw_arc(c, max_radius, 0.0, TAU, 44, Color(0.99, 0.98, 0.95, 0.94 * base_alpha), 5.0, true)

	if is_aim_stick:
		# Glowing active fire rim when pressed / aiming / on-target
		if is_pressed or is_locked_on or has_auto_target:
			var pulse := 0.5 + 0.5 * sin(_pulse_time * (9.5 if is_locked_on else 6.0))
			var active_col := GameState.COL_RED_PRIMARY if is_locked_on else (GameState.COL_RED_PRIMARY.lerp(GameState.COL_GOLD, 0.45) if is_manual_aiming else GameState.COL_GOLD)
			var halo_r := max_radius + (5.5 + pulse * 3.0 if (is_locked_on or is_manual_aiming) else 3.5)
			var halo_a := (0.82 + 0.16 * pulse) if (is_locked_on or is_manual_aiming) else (0.48 + 0.18 * pulse)
			draw_arc(c, halo_r, 0.0, TAU, 44, Color(active_col.r, active_col.g, active_col.b, halo_a), 4.0 if (is_locked_on or is_manual_aiming) else 2.8, true)

		# Inner fire-threshold ring (lights up crisply once dragged past 10px)
		var fire_ring_r := max_radius * 0.50
		var fire_ring_col := GameState.COL_RED_PRIMARY if is_locked_on else (GameState.COL_GOLD if is_manual_aiming else ring_col)
		var fire_ring_a := 0.86 if is_manual_aiming else (0.42 * base_alpha)
		var segs := 20
		for i in range(segs):
			var a0 := float(i) * TAU / float(segs)
			var a1 := a0 + (TAU / float(segs)) * 0.55
			draw_arc(c, fire_ring_r, a0, a1, 4, Color(fire_ring_col.r, fire_ring_col.g, fire_ring_col.b, fire_ring_a), 2.6 if is_manual_aiming else 2.0, true)

		# Subtle 8-way compass tick marks (4 bold cardinals + 4 crisp diagonals)
		for k in range(8):
			var ang := float(k) * PI * 0.25
			var is_cardinal := (k % 2 == 0)
			var inner_r := max_radius - (13.0 if is_cardinal else 9.0)
			var outer_r := max_radius - 3.0
			var p0 := c + Vector2(cos(ang), sin(ang)) * inner_r
			var p1 := c + Vector2(cos(ang), sin(ang)) * outer_r
			var tick_a := (0.82 if is_cardinal else 0.52) * base_alpha
			draw_line(p0, p1, Color(ring_col.r, ring_col.g, ring_col.b, tick_a), 3.0 if is_cardinal else 2.0, true)

		# Crisp manual aim guide line, directional highlight arc & outer pointer arrow
		if is_pressed and output_vector.length() > 0.08:
			var aim_ang := output_vector.angle()
			var aim_dir_v := Vector2(cos(aim_ang), sin(aim_ang))
			var dial_col := GameState.COL_RED_PRIMARY if is_locked_on else GameState.COL_RED_PRIMARY.lerp(GameState.COL_GOLD, 0.35)
			draw_line(c, c + aim_dir_v * (max_radius - 2.0), Color(dial_col.r, dial_col.g, dial_col.b, 0.45), 3.5, true)
			draw_arc(c, max_radius, aim_ang - 0.30, aim_ang + 0.30, 14, dial_col, 5.5, true)

			var tip := c + aim_dir_v * (max_radius + 14.0)
			var left_pt := c + Vector2(cos(aim_ang - 0.16), sin(aim_ang - 0.16)) * (max_radius - 2.0)
			var right_pt := c + Vector2(cos(aim_ang + 0.16), sin(aim_ang + 0.16)) * (max_radius - 2.0)
			draw_colored_polygon(PackedVector2Array([tip, left_pt, right_pt]), dial_col)
			draw_polyline(PackedVector2Array([left_pt, tip, right_pt]), GameState.COL_PAPER_WHITE, 2.2, true)
	else:
		# Movement stick stitched inner guide ring + 4 cardinal notches
		var segs := 16
		for i in range(segs):
			var a0 := float(i) * TAU / float(segs)
			var a1 := a0 + (TAU / float(segs)) * 0.52
			draw_arc(c, max_radius * 0.66, a0, a1, 4, Color(ring_col.r, ring_col.g, ring_col.b, 0.52 * base_alpha), 2.5, true)

		for k in range(4):
			var ang := float(k) * PI * 0.5
			var p0 := c + Vector2(cos(ang), sin(ang)) * (max_radius - 11.0)
			var p1 := c + Vector2(cos(ang), sin(ang)) * (max_radius - 3.0)
			draw_line(p0, p1, Color(ring_col.r, ring_col.g, ring_col.b, 0.72 * base_alpha), 3.0, true)

	# Raised tactile cardstock thumb puck!
	var kc := c + _knob_offset
	var puck_col := (GameState.COL_RED_PRIMARY if is_locked_on else ring_col) if is_aim_stick else ring_col
	draw_circle(kc + Vector2(0, 4), knob_radius, Color(0.12, 0.08, 0.05, 0.32))
	draw_circle(kc, knob_radius, Color(GameState.COL_PAPER_CREAM.r, GameState.COL_PAPER_CREAM.g, GameState.COL_PAPER_CREAM.b, 0.96))
	draw_arc(kc, knob_radius, 0.0, TAU, 32, puck_col, 5.0, true)
	draw_circle(kc, knob_radius * 0.44, puck_col if is_pressed else Color(puck_col.r, puck_col.g, puck_col.b, 0.78))

	if is_aim_stick:
		var r := knob_radius * 0.28
		draw_line(kc + Vector2(-r, 0), kc + Vector2(r, 0), GameState.COL_PAPER_WHITE, 2.6, true)
		draw_line(kc + Vector2(0, -r), kc + Vector2(0, r), GameState.COL_PAPER_WHITE, 2.6, true)
		if is_manual_aiming or is_locked_on:
			draw_arc(kc, knob_radius * 0.66, 0.0, TAU, 24, Color(puck_col.r, puck_col.g, puck_col.b, 0.88 if is_locked_on else 0.58), 2.2, true)
	else:
		draw_circle(kc, 5.5, GameState.COL_PAPER_WHITE)
