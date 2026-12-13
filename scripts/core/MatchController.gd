class_name MatchController
extends Node3D

## Master 3v3 Capture the Flag Game Controller.
## Orchestrates ArenaBuilder, SplatManager, 6 Fighters (3 Coral vs 3 Cobalt),
## 2 Flags, CTF capture/return rules, desktop & mobile player input, and match flow.

var arena_builder: ArenaBuilder
var arena_grid: ArenaGrid
var splat_manager: SplatManager
var powerup_manager: PowerupManager
var camera_rig: CameraRig
var projectiles_root: Node3D

var fighters: Array[Fighter] = []
var player_fighter: Fighter
var flags: Array[FlagEntity] = []

const AUTO_AIM_RANGE: float = 20.5
const AUTO_FIRE_RANGE: float = 16.5
const ASSIST_CONE_DEG: float = 42.0
const ASSIST_CLOSE_CONE_DEG: float = 56.0
const ASSIST_STICKY_CONE_DEG: float = 48.0
const ASSIST_FULL_SNAP_DEG: float = 28.0
const PAINTBALL_SPEED: float = 22.5
const LEAD_STRENGTH: float = 0.90
const TAP_FIRE_BUFFER: float = 0.30
const MANUAL_AIM_RAY_MAX_DIST: float = 18.0

# Mobile virtual joystick & pure manual aim state (auto-aim & auto-fire disabled)
var auto_fire_enabled: bool = false
var auto_aim_enabled: bool = false
var touch_move_vec: Vector2 = Vector2.ZERO
var touch_move_active: bool = false
var touch_aim_vec: Vector2 = Vector2.ZERO
var touch_aim_active: bool = false
var touch_firing: bool = false
var locked_target: Fighter = null
var preview_target: Fighter = null
var _using_touch_mode: bool = false
var _tap_fire_timer: float = 0.0
var _tap_target: Fighter = null
var _tap_target_timer: float = 0.0
var _stickiness_target: Fighter = null
var _stickiness_timer: float = 0.0
var _lock_ring_3d: MeshInstance3D
var _manual_aim_hit_enemy: Fighter = null
var _red_roster_entries: Array = []
var _blue_roster_entries: Array = []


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

	# 4. Random Map Superpowers Manager
	powerup_manager = PowerupManager.new()
	powerup_manager.name = "PowerupManager"
	add_child(powerup_manager)

	# 5. Sunlit Diorama Camera Rig
	camera_rig = CameraRig.new()
	camera_rig.name = "CameraRig"
	add_child(camera_rig)

	# 6. Spawn Both Team Flags
	var red_flag := FlagEntity.new()
	red_flag.name = "CoralFlag"
	add_child(red_flag)
	red_flag.setup(GameState.Team.RED, arena_builder.red_base_pos)

	var blue_flag := FlagEntity.new()
	blue_flag.name = "CobaltFlag"
	add_child(blue_flag)
	blue_flag.setup(GameState.Team.BLUE, arena_builder.blue_base_pos)
	flags = [red_flag, blue_flag]

	# 7. Spawn 3v3 Squads (Coral: Player Striker + Scout + Guard | Cobalt: Striker + Scout + Guard)
	var red_roster := [
		{"role": GameState.Role.STRIKER, "player": true,  "name": "YOU (Coral)", "short": "YOU"},
		{"role": GameState.Role.SUPPORT, "player": false, "name": "Pip (Coral)", "short": "Pip"},
		{"role": GameState.Role.DEFENDER,"player": false, "name": "Bram (Coral)", "short": "Bram"},
	]
	var blue_roster := [
		{"role": GameState.Role.STRIKER, "player": false, "name": "Zed (Cobalt)", "short": "Zed"},
		{"role": GameState.Role.SUPPORT, "player": false, "name": "Nori (Cobalt)", "short": "Nori"},
		{"role": GameState.Role.DEFENDER,"player": false, "name": "Tuck (Cobalt)", "short": "Tuck"},
	]
	_red_roster_entries = []
	_blue_roster_entries = []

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
		_red_roster_entries.append({
			"name": rf.display_name,
			"short": red_roster[i]["short"],
			"is_player": rf.is_player,
		})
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
		_blue_roster_entries.append({
			"name": bf.display_name,
			"short": blue_roster[i]["short"],
			"is_player": false,
		})

	GameState.register_roster(_red_roster_entries, _blue_roster_entries)
	powerup_manager.setup(self, splat_manager)
	camera_rig.target_node = player_fighter

	# Pulsing 3D Coral-Gold visual halo beneath an enemy when your exact manual aim ray intersects them!
	_lock_ring_3d = MeshInstance3D.new()
	var tor := TorusMesh.new()
	tor.inner_radius = 0.86
	tor.outer_radius = 1.04
	tor.rings = 28
	tor.ring_segments = 8
	_lock_ring_3d.mesh = tor
	var lmat := StandardMaterial3D.new()
	lmat.albedo_color = Color(1.0, 0.50, 0.16, 1.0)
	lmat.emission_enabled = true
	lmat.emission = GameState.COL_RED_PRIMARY.lerp(GameState.COL_GOLD, 0.55)
	lmat.emission_energy_multiplier = 1.25
	lmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_lock_ring_3d.material_override = lmat
	_lock_ring_3d.scale = Vector3(1.0, 0.16, 1.0)
	_lock_ring_3d.visible = false
	_lock_ring_3d.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_lock_ring_3d)

	# Start in Title Screen with live 3v3 attract skirmish behind the banner!
	GameState.phase = GameState.MatchPhase.TITLE
	GameState.match_phase_changed.emit(GameState.phase)


func start_new_match() -> void:
	_clear_projectiles()
	_reset_touch_input_state()
	splat_manager.clear_all_splats()
	powerup_manager.reset_for_match()
	GameState.reset_match_stats()
	GameState.register_roster(_red_roster_entries, _blue_roster_entries)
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
	powerup_manager.clear_all()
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
	_manual_aim_hit_enemy = null
	_tap_target = null
	_tap_target_timer = 0.0
	_stickiness_target = null
	_stickiness_timer = 0.0
	_tap_fire_timer = 0.0
	if is_instance_valid(_lock_ring_3d):
		_lock_ring_3d.visible = false


func trigger_player_dash() -> void:
	if is_instance_valid(player_fighter) and GameState.phase == GameState.MatchPhase.PLAYING:
		player_fighter.wants_dash = true


func toggle_auto_fire() -> bool:
	auto_fire_enabled = not auto_fire_enabled
	return auto_fire_enabled


func notify_touch_aim_tap() -> void:
	"""Buffers a brief auto-aim shot so quick taps on the right stick always fire cleanly."""
	_tap_fire_timer = TAP_FIRE_BUFFER
	if GameState.phase == GameState.MatchPhase.PLAYING:
		_process_player_input()


func try_tap_target_at_screen_pos(screen_pos: Vector2) -> bool:
	"""Allows mobile players to tap directly on any enemy on screen to lock on and fire a burst!"""
	if GameState.phase != GameState.MatchPhase.PLAYING or not is_instance_valid(player_fighter) or not player_fighter.is_alive:
		return false
	if camera_rig == null or camera_rig.camera == null:
		return false
	var cam := camera_rig.camera
	var best_foe: Fighter = null
	var best_px := 105.0
	for foe in get_team_fighters(1 - player_fighter.team):
		if not foe.is_alive:
			continue
		var wp := foe.get_interpolated_position() + Vector3(0.0, 0.9, 0.0)
		if cam.is_position_behind(wp):
			continue
		var sp := cam.unproject_position(wp)
		var dpx := sp.distance_to(screen_pos)
		if dpx < best_px:
			best_px = dpx
			best_foe = foe
	if best_foe != null:
		_tap_target = best_foe
		_tap_target_timer = 1.35
		_stickiness_target = best_foe
		_stickiness_timer = 1.35
		_tap_fire_timer = maxf(_tap_fire_timer, 0.55)
		_process_player_input()
		return true
	return false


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
	if _tap_target_timer > 0.0:
		_tap_target_timer = maxf(0.0, _tap_target_timer - delta)
		if _tap_target_timer <= 0.0 or not is_instance_valid(_tap_target) or not _tap_target.is_alive:
			_tap_target = null
	if _stickiness_timer > 0.0:
		_stickiness_timer = maxf(0.0, _stickiness_timer - delta)
		if _stickiness_timer <= 0.0 or not is_instance_valid(_stickiness_target) or not _stickiness_target.is_alive:
			_stickiness_target = null

	if GameState.phase == GameState.MatchPhase.PLAYING:
		_process_player_input()
		_update_manual_aim_raycast()
		_tick_match_timer(delta)
	else:
		_manual_aim_hit_enemy = null

	_update_3d_lock_ring()
	_evaluate_ctf_rules()


func _update_manual_aim_raycast() -> void:
	"""Purely visual raycast along the player's exact manual aim_dir against cover (layer 2) & enemies (layer 4). Zero aim snapping!"""
	_manual_aim_hit_enemy = null
	if not is_instance_valid(player_fighter) or not player_fighter.is_alive:
		return

	var dir := Vector3(player_fighter.aim_dir.x, 0.0, player_fighter.aim_dir.z)
	if dir.length_squared() < 0.0001:
		dir = Vector3(-sin(player_fighter.visual_yaw), 0.0, -cos(player_fighter.visual_yaw))
	else:
		dir = dir.normalized()

	var p_pos := player_fighter.get_interpolated_position()
	var origin_3d := Vector3(p_pos.x, 0.84, p_pos.z)
	var max_dist := MANUAL_AIM_RAY_MAX_DIST
	var end_dist := max_dist
	var hit_enemy: Fighter = null

	var w3d := get_world_3d()
	if w3d != null and w3d.direct_space_state != null:
		var space := w3d.direct_space_state

		# 1. Exact cover / wall stop distance (layer 2)
		var wall_from := origin_3d + dir * 0.25
		var wall_to := origin_3d + dir * max_dist
		var wall_q := PhysicsRayQueryParameters3D.create(wall_from, wall_to)
		wall_q.collision_mask = 2
		wall_q.hit_from_inside = true
		var wall_hit := space.intersect_ray(wall_q)
		if not wall_hit.is_empty():
			var wp: Vector3 = wall_hit["position"]
			end_dist = clampf(Vector2(wp.x - p_pos.x, wp.z - p_pos.z).length(), 0.9, max_dist)

		# 2. Check enemy fighters along exact manual ray (layer 4 physics raycast, skipping teammates)
		var best_enemy_dist := end_dist
		var exclude_rids: Array[RID] = [player_fighter.get_rid()]
		for _iter in range(6):
			var fq := PhysicsRayQueryParameters3D.create(origin_3d, origin_3d + dir * best_enemy_dist)
			fq.collision_mask = 4
			fq.hit_from_inside = true
			fq.exclude = exclude_rids
			var fhit := space.intersect_ray(fq)
			if fhit.is_empty():
				break
			var col: Object = fhit["collider"]
			if col is Fighter:
				var foe := col as Fighter
				if foe.team != player_fighter.team and foe.is_alive:
					var fp := foe.get_interpolated_position()
					var fd := Vector2(fp.x - p_pos.x, fp.z - p_pos.z).length()
					if fd <= best_enemy_dist:
						best_enemy_dist = fd
						hit_enemy = foe
					break
				exclude_rids.append(foe.get_rid())
			else:
				break

		# 3. Also match Paintball's swept hit envelope (0.78m) along the exact manual ray with cover LOS check!
		var dir2 := Vector2(dir.x, dir.z)
		for foe in get_team_fighters(1 - player_fighter.team):
			if not is_instance_valid(foe) or not foe.is_alive:
				continue
			if foe.get_jump_height() > 1.35:
				continue
			var fp := foe.get_interpolated_position()
			var to_f := Vector2(fp.x - p_pos.x, fp.z - p_pos.z)
			var proj := to_f.dot(dir2)
			if proj <= 0.35 or proj >= best_enemy_dist:
				continue
			var perp := absf(to_f.x * dir2.y - to_f.y * dir2.x)
			if perp <= Paintball.FIGHTER_HIT_RADIUS * 0.94:
				var los_q := PhysicsRayQueryParameters3D.create(origin_3d, Vector3(fp.x, 0.84, fp.z))
				los_q.collision_mask = 2
				los_q.hit_from_inside = true
				if space.intersect_ray(los_q).is_empty():
					best_enemy_dist = proj
					hit_enemy = foe

		if hit_enemy != null:
			end_dist = best_enemy_dist

	_manual_aim_hit_enemy = hit_enemy
	player_fighter.set_manual_aim_ray(dir, end_dist, hit_enemy != null, hit_enemy)


func _update_3d_lock_ring() -> void:
	if not is_instance_valid(_lock_ring_3d):
		return
	if GameState.phase == GameState.MatchPhase.PLAYING and is_instance_valid(_manual_aim_hit_enemy) and _manual_aim_hit_enemy.is_alive:
		var ep := _manual_aim_hit_enemy.get_interpolated_position()
		_lock_ring_3d.visible = true
		_lock_ring_3d.position = Vector3(ep.x, 0.06, ep.z)
		var pulse := 1.06 + sin(Time.get_ticks_msec() * 0.015) * 0.10
		_lock_ring_3d.scale = Vector3(pulse, 0.16, pulse)
	else:
		_lock_ring_3d.visible = false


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

	# Auto-aim & auto-fire are turned OFF: pure manual aiming everywhere!
	locked_target = null
	preview_target = null
	var touch_mode := _using_touch_mode or DisplayServer.is_touchscreen_available() or touch_move_active

	var has_manual_drag := touch_aim_vec.length() > 0.08
	var aim_engaged := touch_aim_active or touch_firing or _tap_fire_timer > 0.0 or has_manual_drag

	if aim_engaged:
		if has_manual_drag:
			player_fighter.aim_dir = Vector3(touch_aim_vec.x, 0.0, touch_aim_vec.y).normalized()
		elif mv.length() > 0.12:
			player_fighter.aim_dir = Vector3(mv.x, 0.0, mv.y).normalized()
		player_fighter.wants_fire = touch_firing or touch_aim_active or _tap_fire_timer > 0.0
	elif touch_mode:
		player_fighter.wants_fire = false
		if mv.length() > 0.12:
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
		GameState.record_player_capture()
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
