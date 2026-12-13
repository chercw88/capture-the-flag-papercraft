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

# Mobile virtual joystick inputs fed from GameHUD
var touch_move_vec: Vector2 = Vector2.ZERO
var touch_aim_vec: Vector2 = Vector2.ZERO
var touch_firing: bool = false
var _using_touch_mode: bool = false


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
	GameState.phase = GameState.MatchPhase.TITLE
	GameState.match_phase_changed.emit(GameState.phase)
	AudioManager.stop_bgm()


func trigger_player_dash() -> void:
	if is_instance_valid(player_fighter) and GameState.phase == GameState.MatchPhase.PLAYING:
		player_fighter.wants_dash = true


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
		return

	# 1. Movement: merge Keyboard WASD/Arrows + Mobile Left Virtual Joystick
	var kb := Input.get_vector("move_left", "move_right", "move_up", "move_down")
	var mv := touch_move_vec if touch_move_vec.length() > 0.08 else kb
	player_fighter.move_input = mv

	if Input.is_action_just_pressed("dash"):
		player_fighter.wants_dash = true

	# 2. Aim & Fire: Mobile Right Virtual Joystick OR Desktop Mouse Aim + Left Click
	if touch_aim_vec.length() > 0.12:
		var raw_aim := Vector3(touch_aim_vec.x, 0.0, touch_aim_vec.y).normalized()
		player_fighter.aim_dir = _apply_touch_aim_assist(raw_aim)
		player_fighter.wants_fire = touch_firing
	elif _using_touch_mode or DisplayServer.is_touchscreen_available():
		# On touchscreens, only the Right Aim Stick fires (never accidental mouse emulation from Left Stick!)
		player_fighter.wants_fire = false
		if mv.length() > 0.15:
			player_fighter.aim_dir = Vector3(mv.x, 0.0, mv.y).normalized()
	else:
		# Desktop mouse aim projected cleanly onto Y = 0.85 plane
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
		elif mv.length() > 0.15:
			player_fighter.aim_dir = Vector3(mv.x, 0.0, mv.y).normalized()


func _apply_touch_aim_assist(raw_dir: Vector3) -> Vector3:
	"""Gentle 11-degree magnetic aim assist on mobile touchstick so paintball shots feel awesome!"""
	var best_dir := raw_dir
	var best_dot := cos(deg_to_rad(11.5))
	for foe in get_team_fighters(GameState.Team.BLUE):
		if not foe.is_alive:
			continue
		var diff := foe.global_position - player_fighter.global_position
		diff.y = 0.0
		var dist := diff.length()
		if dist > 15.5 or dist < 0.5:
			continue
		var dir := diff / dist
		var dp := raw_dir.dot(dir)
		if dp > best_dot:
			best_dot = dp
			best_dir = raw_dir.lerp(dir, 0.65).normalized()
	return best_dir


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
