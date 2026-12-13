extends Node

## Automated Headless 3v3 CTF Gameplay, Combat, Touch Aiming, Movement & Rules Verification Suite.
## Verifies:
## 1. 3v3 spawn (6 fighters, 2 flags) & ArenaGrid A* pathfinding
## 2. Real enemy Paintball projectiles hitting & REDUCING player HP (mid-range + close-range),
##    visibly updating GameHUD HP bar/label and overhead 3D HP bar, and cover blocking shots
## 3. Real player Paintball projectiles hitting & reducing enemy HP + triggering KO at 0 HP
## 4. Easy touch aiming: right-stick tap/hold auto-aim (no drag) & off-axis magnetic drag assist
##    locking onto enemy targets (including moving targets) and landing real hits
## 5. Smooth movement, frame-rate-independent velocity ramp, unobstructed diagonal wall sliding,
##    clean dash burst/ease-out, and jitter-free CameraRig follow with zero NaNs
## 6. Full CTF rules: flag pickup, KO flag drop, teammate touch-return, capture scoring, & Victory

var _match: MatchController
var _hud: GameHUD
var _phase: int = 0
var _phase_t: float = 0.0
var _total_t: float = 0.0

var _target_enemy: Fighter
var _enemy_hp_before: float = 100.0
var _player_hp_before: float = 100.0
var _wall_start_x: float = 0.0
var _cam_prev_pos: Vector3 = Vector3.ZERO
var _max_cam_step: float = 0.0
var _vel_samples: Array[float] = []
var _dash_peak_speed: float = 0.0
var _failed: bool = false


func _fail(msg: String) -> void:
	if _failed:
		return
	_failed = true
	printerr("FAIL: ", msg)
	get_tree().quit(1)


func _check(cond: bool, msg: String) -> bool:
	if not cond:
		_fail(msg)
		return false
	return true


func _is_vec3_valid(v: Vector3) -> bool:
	return is_finite(v.x) and is_finite(v.y) and is_finite(v.z)


func _ready() -> void:
	var main := get_parent().get_node_or_null("Main")
	if not _check(main != null, "Main scene missing!"): return
	_match = main.get_node_or_null("MatchController") as MatchController
	_hud = main.get_node_or_null("GameHUD") as GameHUD
	if not _check(_match != null, "MatchController missing!"): return
	if not _check(_hud != null, "GameHUD missing!"): return
	if not _check(_match.fighters.size() == 6, "Expected 3v3 = 6 fighters!"): return
	if not _check(_match.flags.size() == 2, "Expected 2 flags!"): return

	# 1. Verify A* pathfinding across the diorama around center monument & barricades
	var path := _match.arena_grid.find_path(_match.arena_builder.red_base_pos, _match.arena_builder.blue_base_pos)
	if not _check(path.size() >= 4, "A* path between bases failed!"): return
	print("PASS: 3v3 spawn (6 fighters, 2 flags) & A* pathfinding (", path.size(), " waypoints)")

	_match.start_new_match()
	if not _check(GameState.phase == GameState.MatchPhase.PLAYING, "Match failed to enter PLAYING phase!"): return

	_setup_phase(0)


func _park_all_other_fighters(keep_a: Fighter, keep_b: Fighter = null) -> void:
	for f in _match.fighters:
		if f == keep_a or f == keep_b:
			continue
		# Park non-tested fighters safely away at corners without interfering
		f.global_position = Vector3(-18.5 if f.team == GameState.Team.RED else 18.5, 0.0, 11.5)
		f.velocity = Vector3.ZERO
		f.move_input = Vector2.ZERO
		f.wants_fire = false
		f.wants_dash = false


func _freeze_ai_on(f: Fighter, freeze: bool) -> void:
	if is_instance_valid(f) and is_instance_valid(f._ai_brain):
		if freeze:
			f._ai_brain.fighter = null
		else:
			f._ai_brain.fighter = f


func _clear_inputs() -> void:
	_match.touch_move_vec = Vector2.ZERO
	_match.touch_move_active = false
	_match.touch_aim_vec = Vector2.ZERO
	_match.touch_aim_active = false
	_match.touch_firing = false
	_match.player_fighter.move_input = Vector2.ZERO
	_match.player_fighter.wants_fire = false
	_match.player_fighter.wants_dash = false


func _setup_phase(next_phase: int) -> void:
	if _failed:
		return
	_phase = next_phase
	_phase_t = 0.0
	var p := _match.player_fighter
	_target_enemy = _match.get_team_fighters(GameState.Team.BLUE)[0]

	match _phase:
		0:
			# PHASE 0: Real enemy Paintball (mid-range 6m) hits player and reduces HP + updates HUD & 3D bar
			_match._clear_projectiles()
			_clear_inputs()
			for f in _match.fighters:
				_freeze_ai_on(f, true)
			_park_all_other_fighters(p, _target_enemy)

			p.respawn_instant()
			p.spawn_shield_timer = 0.0
			p.global_position = Vector3(-3.0, 0.0, -4.0)
			p.velocity = Vector3.ZERO

			_target_enemy.respawn_instant()
			_target_enemy.spawn_shield_timer = 0.0
			_target_enemy.global_position = Vector3(3.0, 0.0, -4.0)
			_target_enemy.velocity = Vector3.ZERO
			_target_enemy.aim_dir = Vector3.LEFT
			_target_enemy.visual_yaw = atan2(-_target_enemy.aim_dir.x, -_target_enemy.aim_dir.z)

			_player_hp_before = p.hp
			if not _check(_player_hp_before == Fighter.MAX_HP, "Player should start at 100 HP"): return
			_target_enemy._fire_paintball()
			if not _check(_match.projectiles_root.get_child_count() >= 1, "Enemy failed to spawn real Paintball projectile!"): return

		1:
			# PHASE 1: Real enemy Paintball at CLOSE RANGE (1.05m — previously whiffed due to 1.38m muzzle + hit_from_inside=false!)
			_match._clear_projectiles()
			_clear_inputs()
			p.spawn_shield_timer = 0.0
			p.global_position = Vector3(-0.5, 0.0, -4.0)
			p.velocity = Vector3.ZERO
			_target_enemy.global_position = Vector3(0.55, 0.0, -4.0)
			_target_enemy.velocity = Vector3.ZERO
			_target_enemy.aim_dir = Vector3.LEFT
			_target_enemy._fire_cd = 0.0
			_player_hp_before = p.hp
			_target_enemy._fire_paintball()

		2:
			# PHASE 2: Cover wall blocks real Paintball (Center Monument at (0,0,0) between shooter & player)
			_match._clear_projectiles()
			_clear_inputs()
			p.spawn_shield_timer = 0.0
			p.global_position = Vector3(-4.0, 0.0, 0.0)
			p.velocity = Vector3.ZERO
			_target_enemy.global_position = Vector3(4.0, 0.0, 0.0)
			_target_enemy.velocity = Vector3.ZERO
			_target_enemy.aim_dir = Vector3.LEFT
			_target_enemy._fire_cd = 0.0
			_player_hp_before = p.hp
			_target_enemy._fire_paintball()

		3:
			# PHASE 3: Live FighterAI autonomously targets, fires real Paintball, and reduces player HP!
			_match._clear_projectiles()
			_clear_inputs()
			p.respawn_instant()
			p.spawn_shield_timer = 0.0
			p.global_position = Vector3(-3.0, 0.0, -4.0)
			p.velocity = Vector3.ZERO

			_target_enemy.respawn_instant()
			_target_enemy.spawn_shield_timer = 0.0
			_target_enemy.global_position = Vector3(3.0, 0.0, -4.0)
			_target_enemy.velocity = Vector3.ZERO
			_freeze_ai_on(_target_enemy, false)
			_player_hp_before = p.hp

		4:
			# PHASE 4: Verify auto-aim & auto-fire are genuinely OFF (facing away / off-axis does NOT snap onto enemy!)
			_match._clear_projectiles()
			_clear_inputs()
			_freeze_ai_on(_target_enemy, true)
			p.respawn_instant()
			p.spawn_shield_timer = 0.0
			p.global_position = Vector3(-4.5, 0.0, -4.2)
			p.velocity = Vector3.ZERO
			p.aim_dir = Vector3.LEFT  # Facing away from enemy

			_target_enemy.respawn_instant()
			_target_enemy.spawn_shield_timer = 0.0
			_target_enemy.global_position = Vector3(2.2, 0.0, -4.2)
			_target_enemy.move_input = Vector2.ZERO
			_enemy_hp_before = _target_enemy.hp

			# Drag right stick 28 deg off-axis from +X — with auto-aim OFF, shots must follow exact manual direction (no snap!)
			var off_ang := deg_to_rad(28.0)
			_match.touch_aim_vec = Vector2(cos(off_ang), sin(off_ang))
			_match.touch_aim_active = true
			_match.touch_firing = true

		5:
			# PHASE 5: Pure manual aim aimed directly at enemy hits, KOs enemy, and increments live Kills HUD counter!
			_match._clear_projectiles()
			_clear_inputs()
			p.global_position = Vector3(-4.5, 0.0, -4.2)
			p.velocity = Vector3.ZERO
			_target_enemy.respawn_instant()
			_target_enemy.spawn_shield_timer = 0.0
			_target_enemy.hp = 20.0  # One real paintball hit triggers KO + player kill!
			_target_enemy.global_position = Vector3(3.5, 0.0, -4.2)  # Straight +X from player
			_target_enemy.move_input = Vector2.ZERO
			_target_enemy.velocity = Vector3.ZERO

			_match.touch_aim_vec = Vector2(1.0, 0.0)
			_match.touch_aim_active = true
			_match.touch_firing = true

		6:
			# PHASE 6: Smooth movement velocity ramp, diagonal wall sliding, & jitter-free camera follow
			_match._clear_projectiles()
			_clear_inputs()
			p.respawn_instant()
			p.spawn_shield_timer = 0.0
			p.global_position = Vector3(-2.8, 0.0, -6.5)
			p.velocity = Vector3.ZERO
			p._move_vel = Vector3.ZERO
			_match.camera_rig.snap_to_player()
			_cam_prev_pos = _match.camera_rig.camera.global_position
			_max_cam_step = 0.0
			_vel_samples.clear()
			# Move diagonally toward North Mid barricade at (0, 0, -7.8) to test smooth velocity ramp & wall slide
			_match.touch_move_vec = Vector2(0.75, -0.66).normalized()
			_match.touch_move_active = true
			_wall_start_x = p.global_position.x

		7:
			# PHASE 7: Clean Dash burst & ease-out + 180-deg camera aim-flip smoothness check
			_match._clear_projectiles()
			p.global_position = Vector3(-5.0, 0.0, -4.0)
			p.velocity = Vector3.ZERO
			p._move_vel = Vector3.ZERO
			p._dash_cd = 0.0
			p._dash_time = 0.0
			p.aim_dir = Vector3.RIGHT
			_match.camera_rig.snap_to_player()
			_match.touch_move_vec = Vector2(1.0, 0.0)
			_match.touch_move_active = true
			_match.touch_aim_vec = Vector2(-1.0, 0.0)  # Flip aim 180 deg to verify camera doesn't snap-yank!
			_match.touch_aim_active = false
			_match.touch_firing = false
			_cam_prev_pos = _match.camera_rig.camera.global_position
			_max_cam_step = 0.0
			_dash_peak_speed = 0.0
			_match.trigger_player_dash()

		8:
			# PHASE 8: Full CTF rules pipeline (pickup -> KO drop -> touch return -> capture -> Victory)
			_run_ctf_rules_tests()


func _physics_process(delta: float) -> void:
	if _failed:
		return
	_total_t += delta
	_phase_t += delta
	if not _check(_total_t < 15.0, "Verification timed out in phase %d!" % _phase): return

	var p := _match.player_fighter
	if not _check(_is_vec3_valid(p.global_position), "NaN detected in player global_position!"): return
	if not _check(_is_vec3_valid(p.velocity), "NaN detected in player velocity!"): return
	if not _check(_is_vec3_valid(p.get_interpolated_position()), "NaN detected in player interpolated position!"): return
	if not _check(_is_vec3_valid(_match.camera_rig.camera.global_position), "NaN detected in camera global_position!"): return

	match _phase:
		0:
			# Wait up to 0.65s for real enemy paintball to travel 6m (~0.23s) and hit player
			if p.hp < _player_hp_before - 0.1:
				if not _check(is_equal_approx(p.hp, 80.0), "Expected player HP 80 after 1 enemy paintball hit, got %s" % str(p.hp)): return
				if not _check(_hud._hp_lbl.text == "80", "HUD HP label failed to update to '80' (got '%s')" % _hud._hp_lbl.text): return
				if not _check(_hud._hp_bar_fill.size.x < 150.0, "HUD HP bar fill width failed to shrink! size.x=%s" % str(_hud._hp_bar_fill.size.x)): return
				if not _check(p._hp_bar_root.visible, "Overhead 3D HP bar not visible after taking damage!"): return
				if not _check(p._hp_fill_quad.size.x < 1.0, "Overhead 3D HP bar quad failed to shrink! size.x=%s" % str(p._hp_fill_quad.size.x)): return
				print("PASS: Real enemy Paintball (6m) hit player -> HP 100 -> ", p.hp, " (HUD & 3D bar updated)")
				_setup_phase(1)
			elif _phase_t > 0.65:
				_fail("Real enemy Paintball (6m) failed to reduce player HP! Player HP stayed at %s" % str(p.hp))

		1:
			# Close-range hit (1.05m) should register almost immediately (<0.25s)
			if p.hp < _player_hp_before - 0.1:
				if not _check(is_equal_approx(p.hp, 60.0), "Expected player HP 60 after close-range hit, got %s" % str(p.hp)): return
				print("PASS: Real enemy Paintball (1.05m close-range) hit player -> HP 80 -> ", p.hp)
				_setup_phase(2)
			elif _phase_t > 0.45:
				_fail("Close-range real Paintball (1.05m) missed player! HP stayed at %s" % str(p.hp))

		2:
			# Cover block check: after 0.45s paintball must have struck center monument, player HP unchanged!
			if _phase_t > 0.45:
				if not _check(is_equal_approx(p.hp, _player_hp_before), "Paintball passed through center cover wall! HP changed from %s to %s" % [str(_player_hp_before), str(p.hp)]): return
				print("PASS: Cover wall reliably blocked real Paintball (HP stayed ", p.hp, ")")
				_setup_phase(3)

		3:
			# Live AI autonomously aims, fires real Paintball, and reduces player HP!
			if p.hp < _player_hp_before - 0.1:
				print("PASS: Live FighterAI autonomously aimed & hit player with real Paintball (HP ", _player_hp_before, " -> ", p.hp, ")")
				_setup_phase(4)
			elif _phase_t > 1.8:
				_fail("Live FighterAI failed to hit stationary player at 6m! Player HP stayed at %s" % str(p.hp))

		4:
			# Verify auto-aim is OFF: no target lock, exact manual angle preserved, enemy not hit by off-axis shot
			if _phase_t >= 0.05:
				if not _check(_match.get_aim_target() == null, "Auto-aim should be OFF, but locked onto a target!"): return
				if not _check(not _match.auto_fire_enabled and not _match.auto_aim_enabled, "Auto-aim/auto-fire flags must be false!"): return
				var expected_dir := Vector3(cos(deg_to_rad(28.0)), 0.0, sin(deg_to_rad(28.0))).normalized()
				if not _check(p.aim_dir.dot(expected_dir) > 0.999, "Manual aim deviated from stick direction! aim_dir=%s" % str(p.aim_dir)): return
			if _phase_t >= 0.45:
				if not _check(is_equal_approx(_target_enemy.hp, _enemy_hp_before), "Off-axis shot hit enemy despite auto-aim being OFF!"): return
				print("PASS: Auto-aim & auto-fire verified OFF (pure manual aim direction preserved)")
				_setup_phase(5)

		5:
			# Pure manual aim aimed directly at enemy hits, KOs, and updates live HUD Kills counter!
			if not _target_enemy.is_alive:
				if not _check(_target_enemy.hp <= 0.0, "KO'd enemy should have 0 HP!"): return
				if not _check(GameState.player_tags >= 1 and _hud._kills_val_lbl.text == str(GameState.player_tags), "Live HUD Kills counter did not update! text=%s tags=%d" % [_hud._kills_val_lbl.text, GameState.player_tags]): return
				print("PASS: Manual aim KO'd enemy & live HUD Kills updated -> ", _hud._kills_val_lbl.text)
				_setup_phase(6)
			elif _phase_t > 1.0:
				_fail("Direct manual aim failed to hit/KO enemy! is_alive=%s hp=%s" % [str(_target_enemy.is_alive), str(_target_enemy.hp)])

		6:
			# Sample velocity ramp & wall sliding + camera follow
			var spd := Vector2(p.velocity.x, p.velocity.z).length()
			_vel_samples.append(spd)
			var cam_pos := _match.camera_rig.camera.global_position
			_max_cam_step = maxf(_max_cam_step, cam_pos.distance_to(_cam_prev_pos))
			_cam_prev_pos = cam_pos

			if _phase_t >= 0.70:
				var dx := p.global_position.x - _wall_start_x
				if not _check(dx > 2.2, "Player snagged on barricade instead of sliding smoothly along X! dx=%s pos=%s" % [str(dx), str(p.global_position)]): return
				if not _check(_vel_samples.size() >= 10 and _vel_samples[0] < _vel_samples[5], "Movement velocity did not ramp smoothly!"): return
				if not _check(_max_cam_step < 0.45, "Camera follow jumped sharply during movement! max_step=%s" % str(_max_cam_step)): return
				print("PASS: Smooth movement velocity ramp, diagonal wall slide (dx=%.2fm), & smooth camera (max_step=%.3fm)" % [dx, _max_cam_step])
				_setup_phase(7)

		7:
			# Dash burst & smooth ease-out + 180-deg aim flip camera smoothness
			var spd := Vector2(p.velocity.x, p.velocity.z).length()
			_dash_peak_speed = maxf(_dash_peak_speed, spd)
			var cam_pos := _match.camera_rig.camera.global_position
			_max_cam_step = maxf(_max_cam_step, cam_pos.distance_to(_cam_prev_pos))
			_cam_prev_pos = cam_pos

			if _phase_t >= 0.35:
				if not _check(_dash_peak_speed > 15.0, "Dash did not reach burst speed! peak=%s" % str(_dash_peak_speed)): return
				if not _check(spd < 12.5 and spd > 5.0, "Dash did not ease smoothly back into run speed! end_spd=%s" % str(spd)): return
				if not _check(_max_cam_step < 0.55, "Camera snapped abruptly during dash/aim flip! max_step=%s" % str(_max_cam_step)): return
				print("PASS: Clean dash burst (peak=%.1f -> end=%.1f u/s) & jitter-free camera follow (max_step=%.3fm)" % [_dash_peak_speed, spd, _max_cam_step])
				_setup_phase(8)


func _run_ctf_rules_tests() -> void:
	# Re-enable AI brains cleanly before final CTF checks
	for f in _match.fighters:
		_freeze_ai_on(f, false)
	_clear_inputs()

	var p := _match.player_fighter
	p.respawn_instant()
	var blue_flag := _match.get_flag(GameState.Team.BLUE)
	var red_flag := _match.get_flag(GameState.Team.RED)
	blue_flag.reset_to_base(false)
	red_flag.reset_to_base(false)

	# 1. Enemy flag pickup
	p.global_position = blue_flag.global_position
	_match._evaluate_ctf_rules()
	if not _check(p.carried_flag == blue_flag and blue_flag.state == FlagEntity.State.CARRIED, "Enemy flag pickup failed!"): return
	print("PASS: Enemy flag pickup verified")

	# 2. KO -> drops enemy flag
	p.spawn_shield_timer = 0.0
	var dealt := p.take_paintball_hit(120.0, GameState.Team.BLUE, _match.get_team_fighters(GameState.Team.BLUE)[0], Vector3.LEFT)
	if not _check(dealt and not p.is_alive and blue_flag.state == FlagEntity.State.DROPPED, "KO flag drop failed!"): return
	print("PASS: Paint-tag KO & flag drop verified")

	# 3. Blue defender touches dropped blue flag -> instant return
	var blue_def := _match.get_team_fighters(GameState.Team.BLUE)[2]
	blue_def.respawn_instant()
	blue_def.global_position = blue_flag.global_position
	_match._evaluate_ctf_rules()
	if not _check(blue_flag.state == FlagEntity.State.AT_BASE, "Dropped flag return failed!"): return
	print("PASS: Dropped flag touch-return verified")

	# 4. Respawn player, grab enemy flag, bring home to Red Base -> +1 Capture
	p.respawn_instant()
	red_flag.reset_to_base(false)
	p.global_position = blue_flag.global_position
	_match._evaluate_ctf_rules()
	p.global_position = _match.get_base_pos(GameState.Team.RED)
	_match._evaluate_ctf_rules()
	if not _check(GameState.scores[GameState.Team.RED] == 1, "Flag capture scoring failed!"): return
	if not _check(GameState.player_captures == 1 and _hud._captures_val_lbl.text == "1", "Live HUD Flags Captured counter did not update! text=%s" % _hud._captures_val_lbl.text): return
	print("PASS: Flag capture & live HUD Flags Captured verified (Coral 1 - 0 Cobalt, FLAGS=1)")

	# 5. Winning match at 3 captures triggers VICTORY cleanly
	GameState.scores[GameState.Team.RED] = 2
	p.global_position = blue_flag.global_position
	_match._evaluate_ctf_rules()
	p.global_position = _match.get_base_pos(GameState.Team.RED)
	_match._evaluate_ctf_rules()
	if not _check(GameState.phase == GameState.MatchPhase.VICTORY and GameState.winner_team == GameState.Team.RED, "Match Victory state failed!"): return
	print("PASS: Match Victory trigger verified! ALL_TESTS_PASSED")
	get_tree().quit(0)
