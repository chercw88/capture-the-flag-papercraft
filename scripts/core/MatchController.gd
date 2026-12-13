class_name MatchController
extends Node3D

## Master 3v3 Capture the Flag Game Controller.
## Orchestrates ArenaBuilder, SplatManager, 6 Fighters (3 Coral vs 3 Cobalt),
## 2 Flags, CTF capture/return rules, desktop & mobile player input, and match flow.

var arena_builder: ArenaBuilder
var arena_grid: ArenaGrid
var splat_manager: SplatManager
var camera_rig: CameraRig
var projectiles_root: Node3D

var fighters: Array[Fighter] = []
var player_fighter: Fighter
var flags: Array[FlagEntity] = []

const AUTO_AIM_RANGE: float = 19.5
const ASSIST_CONE_DEG: float = 34.0
const ASSIST_CLOSE_CONE_DEG: float = 48.0
const ASSIST_STICKY_CONE_DEG: float = 42.0
const ASSIST_FULL_SNAP_DEG: float = 20.0
const PAINTBALL_SPEED: float = 26.5
const LEAD_STRENGTH: float = 0.88
const TAP_FIRE_BUFFER: float = 0.26

# Mobile virtual joystick inputs fed from GameHUD
var touch_move_vec: Vector2 = Vector2.ZERO
var touch_move_active: bool = false
var touch_aim_vec: Vector2 = Vector2.ZERO
var touch_aim_active: bool = false
var touch_firing: bool = false
var locked_target: Fighter = null
var preview_target: Fighter = null
var _using_touch_mode: bool = false
var _tap_fire_timer: float = 0.0
var _stickiness_target: Fighter = null
var _stickiness_timer: float = 0.0


func _ready() -> void:
	# 1. Build Paper-Craft Diorama Arena
	arena_builder = ArenaBuilder.new()
	arena_builder.name = "Arena"
	add_child(arena_builder)
	arena_grid = arena_builder.build_arena()

	# 2. Glossy Splatters & Paper Confetti Manager
	splat_manager = SplatManager.new()
	splat_manager.name = "SplatManager"
	add_child(splat_manager)

	# 3. Projectiles Container
	projectiles_root = Node3D.new()
	projectiles_root.name = "Projectiles"
	add_child(projectiles_root)

	# 4. Sunlit Diorama Camera Rig
	camera_rig = CameraRig.new()
	camera_rig.name = "CameraRig"
	add_child(camera_rig)

	# 5. Spawn Both Team Flags
	var red_flag := FlagEntity.new()
	red_flag.name = "CoralFlag"
	add_child(red_flag)
	red_flag.setup(GameState.Team.RED, arena_builder.red_base_pos)

	var blue_flag := FlagEntity.new()
	blue_flag.name = "CobaltFlag"
	add_child(blue_flag)
	blue_flag.setup(GameState.Team.BLUE, arena_builder.blue_base_pos)
	flags = [red_flag, blue_flag]

	# 6. Spawn 3v3 Squads (Coral: Player Striker + Scout + Guard | Cobalt: Striker + Scout + Guard)
	var red_roster := [
		{"role": GameState.Role.STRIKER, "player": true,  "name": "YOU (Coral)"},
		{"role": GameState.Role.SUPPORT, "player": false, "name": "Pip (Coral)"},
		{"role": GameState.Role.DEFENDER,"player": false, "name": "Bram (Coral)"},
	]
	var blue_roster := [
		{"role": GameState.Role.STRIKER, "player": false, "name": "Zed (Cobalt)"},
		{"role": GameState.Role.SUPPORT, "player": false, "name": "Nori (Cobalt)"},
		{"role": GameState.Role.DEFENDER,"player": false, "name": "Tuck (Cobalt)"},
	]

	for i in range(3):
		var rf := Fighter.new()
		rf.name = "RedFighter_%d" % i
		add_child(rf)
		rf.setup(
			GameState.Team.RED,
			red_roster[i]["role"],
			red_roster[i]["player"],
			red_roster[i]["name"],
			arena_builder.red_spawns[i],
			splat_manager,
			projectiles_root,
			camera_rig,
			self
		)
		fighters.append(rf)
		if rf.is_player:
			player_fighter = rf

		var bf := Fighter.new()
		bf.name = "BlueFighter_%d" % i
		add_child(bf)
		bf.setup(
			GameState.Team.BLUE,
			blue_roster[i]["role"],
			false,
			blue_roster[i]["name"],
			arena_builder.blue_spawns[i],
			splat_manager,
			projectiles_root,
			camera_rig,
			self
		)
		fighters.append(bf)

	camera_rig.target_node = player_fighter
	# Start in Title Screen with live 3v3 attract skirmish behind the banner!
	GameState.phase = GameState.MatchPhase.TITLE
	GameState.match_phase_changed.emit(GameState.phase)


func start_new_match() -> void:
	_clear_projectiles()
	_reset_touch_input_state()
	splat_manager.clear_all_splats()
	GameState.reset_match_stats()
	for fl in flags:
		fl.reset_to_base(false)
	for f in fighters:
		f.respawn_instant()
	camera_rig.snap_to_player()
	GameState.phase = GameState.MatchPhase.PLAYING
	GameState.match_phase_changed.emit(GameState.phase)
	GameState.feed_event.emit("CAPTURE THE COBALT FLAG! FIRST TO %d WINS!" % GameState.WIN_SCORE, GameState.COL_GOLD)
	AudioManager.start_bgm()


func set_paused(paused: bool) -> void:
	if GameState.phase != GameState.MatchPhase.PLAYING and GameState.phase != GameState.MatchPhase.PAUSED:
		return
	GameState.phase = GameState.MatchPhase.PAUSED if paused else GameState.MatchPhase.PLAYING
	GameState.match_phase_changed.emit(GameState.phase)


func return_to_title() -> void:
	_clear_projectiles()
	_reset_touch_input_state()
	GameState.phase = GameState.MatchPhase.TITLE
	GameState.match_phase_changed.emit(GameState.phase)
	AudioManager.stop_bgm()


func _reset_touch_input_state() -> void:
	touch_move_vec = Vector2.ZERO
	touch_move_active = false
	touch_aim_vec = Vector2.ZERO
	touch_aim_active = false
	touch_firing = false
	locked_target = null
	preview_target = null
	_stickiness_target = null
	_stickiness_timer = 0.0
	_tap_fire_timer = 0.0


func trigger_player_dash() -> void:
	if is_instance_valid(player_fighter) and GameState.phase == GameState.MatchPhase.PLAYING:
		player_fighter.wants_dash = true


func notify_touch_aim_tap() -> void:
	"""Buffers a brief auto-aim shot so quick taps on the right stick always fire cleanly."""
	_tap_fire_timer = TAP_FIRE_BUFFER
	if GameState.phase == GameState.MatchPhase.PLAYING:
		_process_player_input()


func get_aim_target() -> Fighter:
	if is_instance_valid(locked_target) and locked_target.is_alive:
		return locked_target
	return null


func get_preview_target() -> Fighter:
	if is_instance_valid(preview_target) and preview_target.is_alive:
		return preview_target
	return null


func _clear_projectiles() -> void:
	for c in projectiles_root.get_children():
		c.queue_free()


func get_flag(team: int) -> FlagEntity:
	return flags[team]


func get_base_pos(team: int) -> Vector3:
	return arena_builder.red_base_pos if team == GameState.Team.RED else arena_builder.blue_base_pos


func get_team_fighters(team: int) -> Array[Fighter]:
	var out: Array[Fighter] = []
	for f in fighters:
		if f.team == team:
			out.append(f)
	return out


func _process(delta: float) -> void:
	if Input.is_action_just_pressed("ui_cancel"):
		if GameState.phase == GameState.MatchPhase.PLAYING:
			set_paused(true)
		elif GameState.phase == GameState.MatchPhase.PAUSED:
			set_paused(false)

	if GameState.phase == GameState.MatchPhase.PAUSED or GameState.phase == GameState.MatchPhase.VICTORY:
		return

	if _tap_fire_timer > 0.0:
		_tap_fire_timer = maxf(0.0, _tap_fire_timer - delta)
	if _stickiness_timer > 0.0:
		_stickiness_timer = maxf(0.0, _stickiness_timer - delta)
		if _stickiness_timer <= 0.0 or not is_instance_valid(_stickiness_target) or not _stickiness_target.is_alive:
			_stickiness_target = null

	if GameState.phase == GameState.MatchPhase.PLAYING:
		_process_player_input()
		_tick_match_timer(delta)

	_evaluate_ctf_rules()


func _input(event: InputEvent) -> void:
	if event is InputEventScreenTouch or event is InputEventScreenDrag:
		_using_touch_mode = true
	elif event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.device != -1:
			_using_touch_mode = false
	elif event is InputEventKey and event.pressed:
		_using_touch_mode = false


func _process_player_input() -> void:
	if not is_instance_valid(player_fighter) or not player_fighter.is_alive:
		locked_target = null
		preview_target = null
		return

	# 1. Movement: merge Keyboard WASD/Arrows + Mobile Left Virtual Joystick
	var kb := Input.get_vector("move_left", "move_right", "move_up", "move_down")
	var mv := touch_move_vec if touch_move_vec.length() > 0.06 else kb
	player_fighter.move_input = mv

	if Input.is_action_just_pressed("dash"):
		player_fighter.wants_dash = true

	# Keep nearest auto-aim preview updated so HUD reticle & tap-fire feel instantaneous
	preview_target = _select_auto_aim_target()

	# 2. Aim & Fire: Mobile Right Virtual Joystick (Tap/Hold Auto-Aim OR Drag Magnetic Assist) OR Desktop Mouse
	var has_manual_drag := touch_aim_vec.length() > 0.07
	var aim_engaged := touch_aim_active or touch_firing or _tap_fire_timer > 0.0 or has_manual_drag

	if aim_engaged:
		if has_manual_drag:
			var raw_aim := Vector3(touch_aim_vec.x, 0.0, touch_aim_vec.y).normalized()
			player_fighter.aim_dir = _apply_touch_aim_assist(raw_aim)
			player_fighter.wants_fire = touch_firing or touch_aim_active or _tap_fire_timer > 0.0
		else:
			# Tap or hold right stick without dragging: auto-lock onto nearest visible enemy in range & fire!
			if is_instance_valid(preview_target):
				locked_target = preview_target
				_stickiness_target = preview_target
				_stickiness_timer = 0.50
				player_fighter.aim_dir = _predict_aim_dir(preview_target)
			else:
				locked_target = null
				if mv.length() > 0.12:
					player_fighter.aim_dir = Vector3(mv.x, 0.0, mv.y).normalized()
			player_fighter.wants_fire = true
	elif _using_touch_mode or DisplayServer.is_touchscreen_available() or touch_move_active:
		# On touchscreens, releasing right stick stops firing and smoothly faces movement without fighting left stick
		locked_target = null
		player_fighter.wants_fire = false
		if mv.length() > 0.12:
			player_fighter.aim_dir = Vector3(mv.x, 0.0, mv.y).normalized()
	else:
		# Desktop mouse aim projected cleanly onto Y = 0.85 plane
		locked_target = null
		var mouse_fire := Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT) and not _is_pointer_over_ui()
		player_fighter.wants_fire = mouse_fire
		if camera_rig and camera_rig.camera:
			var mpos := get_viewport().get_mouse_position()
			var ray_origin := camera_rig.camera.project_ray_origin(mpos)
			var ray_dir := camera_rig.camera.project_ray_normal(mpos)
			if absf(ray_dir.y) > 0.001:
				var t := (0.85 - ray_origin.y) / ray_dir.y
				if t > 0.0:
					var hit_p := ray_origin + ray_dir * t
					var aim_v := hit_p - player_fighter.global_position
					aim_v.y = 0.0
					if aim_v.length() > 0.25:
						player_fighter.aim_dir = aim_v.normalized()
		elif mv.length() > 0.12:
			player_fighter.aim_dir = Vector3(mv.x, 0.0, mv.y).normalized()


func _has_clear_shot(foe: Fighter) -> bool:
	var w3d := get_world_3d()
	if w3d == null or w3d.direct_space_state == null:
		return true
	var from_p := player_fighter.global_position + Vector3(0.0, 0.88, 0.0)
	var to_p := foe.global_position + Vector3(0.0, 0.88, 0.0)
	var query := PhysicsRayQueryParameters3D.create(from_p, to_p)
	query.collision_mask = 2
	return w3d.direct_space_state.intersect_ray(query).is_empty()


func _predict_aim_dir(foe: Fighter) -> Vector3:
	"""Computes 2-step predictive ballistic intercept direction so moving enemies are easy to hit."""
	var from_pos := player_fighter.global_position
	var target_pos := foe.global_position
	var to_foe := target_pos - from_pos
	to_foe.y = 0.0
	var dist := to_foe.length()
	if dist < 0.05:
		return player_fighter.aim_dir

	var foe_vel := Vector3(foe.velocity.x, 0.0, foe.velocity.z)
	var lead_pos := target_pos
	if foe_vel.length_squared() > 0.04:
		var t0 := clampf(dist / PAINTBALL_SPEED, 0.0, 0.70)
		var p1 := target_pos + foe_vel * (t0 * LEAD_STRENGTH)
		var dist1 := Vector2(p1.x - from_pos.x, p1.z - from_pos.z).length()
		var t1 := clampf(dist1 / PAINTBALL_SPEED, 0.0, 0.70)
		lead_pos = target_pos + foe_vel * (t1 * LEAD_STRENGTH)
		lead_pos.x = clampf(lead_pos.x, -GameState.ARENA_HALF_W, GameState.ARENA_HALF_W)
		lead_pos.z = clampf(lead_pos.z, -GameState.ARENA_HALF_D, GameState.ARENA_HALF_D)

	var aim_v := lead_pos - from_pos
	aim_v.y = 0.0
	return aim_v.normalized() if aim_v.length_squared() > 0.0001 else (to_foe / dist)


func _select_auto_aim_target() -> Fighter:
	"""Selects the best enemy in range for tap/hold auto-aim, prioritizing clear LOS, proximity, flag carrier, and sticky target."""
	var best_foe: Fighter = null
	var best_score: float = INF
	var enemy_team := 1 - player_fighter.team

	for foe in get_team_fighters(enemy_team):
		if not foe.is_alive:
			continue
		var diff := foe.global_position - player_fighter.global_position
		diff.y = 0.0
		var dist := diff.length()
		if dist > AUTO_AIM_RANGE or dist < 0.25:
			continue

		var has_los := _has_clear_shot(foe)
		if not has_los and dist > 7.5:
			continue

		var score := dist
		if not has_los:
			score += 14.0
		if foe.carried_flag != null:
			score -= 2.8
		if foe == _stickiness_target:
			score -= 1.8
		if foe.hp < 45.0:
			score -= 1.2
		if foe.spawn_shield_timer > 0.0:
			score += 8.0

		if score < best_score:
			best_score = score
			best_foe = foe

	return best_foe


func _apply_touch_aim_assist(raw_dir: Vector3) -> Vector3:
	"""Wide magnetic aim assist with cover LOS awareness, soft target stickiness, and predictive lead."""
	var best_foe: Fighter = null
	var best_pred_dir := raw_dir
	var best_score: float = INF
	var best_angle_deg: float = 999.0
	var best_cone_deg: float = ASSIST_CONE_DEG
	var enemy_team := 1 - player_fighter.team

	for foe in get_team_fighters(enemy_team):
		if not foe.is_alive:
			continue
		var diff := foe.global_position - player_fighter.global_position
		diff.y = 0.0
		var dist := diff.length()
		if dist > AUTO_AIM_RANGE or dist < 0.25:
			continue

		var direct_dir := diff / dist
		var pred_dir := _predict_aim_dir(foe)
		var dp := maxf(raw_dir.dot(direct_dir), raw_dir.dot(pred_dir))
		var angle_deg := rad_to_deg(acos(clampf(dp, -1.0, 1.0)))

		var cone_deg := ASSIST_CONE_DEG
		if dist < 5.5:
			cone_deg = lerpf(ASSIST_CLOSE_CONE_DEG, ASSIST_CONE_DEG, clampf((dist - 1.5) / 4.0, 0.0, 1.0))
		if foe == _stickiness_target:
			cone_deg = maxf(cone_deg, ASSIST_STICKY_CONE_DEG)

		if angle_deg > cone_deg:
			continue

		var has_los := _has_clear_shot(foe)
		if not has_los and dist > 7.5:
			continue

		var score := angle_deg * 0.28 + dist * 0.22
		if not has_los:
			score += 9.5
		if foe == _stickiness_target:
			score -= 2.2
		if foe.carried_flag != null:
			score -= 1.5
		if foe.spawn_shield_timer > 0.0:
			score += 4.5

		if score < best_score:
			best_score = score
			best_foe = foe
			best_pred_dir = pred_dir
			best_angle_deg = angle_deg
			best_cone_deg = cone_deg

	if best_foe == null:
		locked_target = null
		return raw_dir

	locked_target = best_foe
	_stickiness_target = best_foe
	_stickiness_timer = 0.50

	var weight := 1.0
	if best_angle_deg > ASSIST_FULL_SNAP_DEG:
		var t := clampf((best_angle_deg - ASSIST_FULL_SNAP_DEG) / maxf(1.0, best_cone_deg - ASSIST_FULL_SNAP_DEG), 0.0, 1.0)
		var smooth_t := t * t * (3.0 - 2.0 * t)
		weight = lerpf(1.0, 0.40, smooth_t)

	return raw_dir.lerp(best_pred_dir, weight).normalized()


func _is_pointer_over_ui() -> bool:
	var hovered := get_viewport().gui_get_hovered_control()
	return hovered != null and hovered.mouse_filter == Control.MOUSE_FILTER_STOP


func _tick_match_timer(delta: float) -> void:
	if GameState.is_overtime:
		GameState.timer_changed.emit(0.0, true)
		return
	GameState.time_left = maxf(0.0, GameState.time_left - delta)
	GameState.timer_changed.emit(GameState.time_left, false)
	if GameState.time_left <= 0.0:
		if GameState.scores[0] == GameState.scores[1]:
			GameState.is_overtime = true
			GameState.feed_event.emit("OVERTIME! NEXT CAPTURE WINS!", GameState.COL_GOLD)
			AudioManager.play_sfx("flag_pickup", -4.0, 0.0)
		else:
			_finish_match(GameState.Team.RED if GameState.scores[0] > GameState.scores[1] else GameState.Team.BLUE)


func _evaluate_ctf_rules() -> void:
	for f in fighters:
		if not f.is_alive:
			continue
		var own_flag := flags[f.team]
		var enemy_flag := flags[1 - f.team]

		# 1. Pick up enemy flag (from enemy base or dropped on field)
		if f.carried_flag == null and enemy_flag.state != FlagEntity.State.CARRIED:
			if f.global_position.distance_to(enemy_flag.global_position) <= FlagEntity.PICKUP_RADIUS:
				enemy_flag.pickup_by(f)

		# 2. Return own dropped flag on touch!
		if own_flag.state == FlagEntity.State.DROPPED:
			if f.global_position.distance_to(own_flag.global_position) <= FlagEntity.PICKUP_RADIUS:
				own_flag.reset_to_base(true)
				if f.is_player and GameState.phase == GameState.MatchPhase.PLAYING:
					GameState.player_returns += 1
				GameState.feed_event.emit("%s RETURNED THE %s FLAG!" % [f.display_name, GameState.get_team_name(f.team)], GameState.get_team_color(f.team))

		# 3. Capture enemy flag at home base (requires own flag to be safely AT_BASE!)
		if f.carried_flag == enemy_flag and own_flag.state == FlagEntity.State.AT_BASE:
			var home := get_base_pos(f.team)
			if f.global_position.distance_to(home) <= 2.35:
				_score_capture(f, enemy_flag)


func _score_capture(scorer: Fighter, captured_flag: FlagEntity) -> void:
	captured_flag.reset_to_base(false)
	var home := get_base_pos(scorer.team)

	# Massive festive paper-craft confetti fountain!
	splat_manager.spawn_confetti_burst(home, scorer.team, 58, true)
	splat_manager.spawn_confetti_burst(scorer.global_position, scorer.team, 28, true)
	AudioManager.play_sfx("capture", -3.0, 0.02)
	camera_rig.add_trauma(0.45)

	if GameState.phase != GameState.MatchPhase.PLAYING:
		return

	GameState.scores[scorer.team] += 1
	if scorer.is_player:
		GameState.player_captures += 1
	GameState.score_changed.emit(GameState.scores[0], GameState.scores[1])
	GameState.feed_event.emit("%s CAPTURED THE FLAG! (+1)" % scorer.display_name, GameState.COL_GOLD)

	if GameState.is_overtime or GameState.scores[scorer.team] >= GameState.WIN_SCORE:
		_finish_match(scorer.team)


func _finish_match(winning_team: int) -> void:
	GameState.winner_team = winning_team
	GameState.phase = GameState.MatchPhase.VICTORY
	GameState.match_phase_changed.emit(GameState.phase)
	AudioManager.play_sfx("capture", -2.0, 0.0)
	splat_manager.spawn_confetti_burst(Vector3.ZERO, winning_team, 75, true)
