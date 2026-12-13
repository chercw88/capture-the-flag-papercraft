class_name FighterAI
extends Node

## Smart Tactical 3v3 CTF AI Brain.
## Handles dynamic Striker / Support / Defender roles, A* obstacle navigation,
## flag carrier interception & escort, flanking lanes, smooth predictive paintball aiming,
## and cover-aware strafing with difficulty scaling.

const PROFILE_ALLIED := {
	"move_mult": 0.90,
	"fire_cd_mult": 1.35,
	"dmg_mult": 0.85,
	"engage_range": 13.5,
	"spread": 0.14,
	"lead": 0.42,
	"reaction_delay": 0.28,
	"dash_rate": 0.48,
}

const PROFILE_CHILL := {
	"move_mult": 0.72,
	"fire_cd_mult": 2.15,
	"dmg_mult": 0.65,
	"engage_range": 10.5,
	"spread": 0.32,
	"lead": 0.05,
	"reaction_delay": 0.62,
	"dash_rate": 0.15,
}

const PROFILE_STANDARD := {
	"move_mult": 0.86,
	"fire_cd_mult": 1.50,
	"dmg_mult": 0.80,
	"engage_range": 12.8,
	"spread": 0.18,
	"lead": 0.30,
	"reaction_delay": 0.36,
	"dash_rate": 0.40,
}

const PROFILE_PRO := {
	"move_mult": 0.98,
	"fire_cd_mult": 1.10,
	"dmg_mult": 1.00,
	"engage_range": 15.2,
	"spread": 0.06,
	"lead": 0.72,
	"reaction_delay": 0.14,
	"dash_rate": 0.78,
}

var fighter: Fighter
var match_ctrl: Node

var _path: PackedVector3Array = PackedVector3Array()
var _path_idx: int = 0
var _repath_timer: float = 0.0
var _strafe_dir: float = 1.0
var _strafe_timer: float = 0.0
var _preferred_flank_z: float = 0.0
var _fire_burst_timer: float = 0.0
var _is_burst_firing: bool = true
var _aim_jitter_timer: float = 0.0
var _aim_jitter_offset: float = 0.0
var _smoothed_move_vec: Vector3 = Vector3.ZERO
var _last_target: Fighter = null
var _reaction_timer: float = 0.0


static func get_difficulty_profile(team: int, difficulty: int) -> Dictionary:
	if team == GameState.Team.RED:
		return PROFILE_ALLIED
	match difficulty:
		GameState.Difficulty.CHILL:
			return PROFILE_CHILL
		GameState.Difficulty.PRO:
			return PROFILE_PRO
		_:
			return PROFILE_STANDARD


func apply_profile_to_fighter() -> Dictionary:
	if not is_instance_valid(fighter):
		return PROFILE_STANDARD
	var prof := get_difficulty_profile(fighter.team, GameState.difficulty)
	if not fighter.is_player:
		fighter.ai_speed_mult = float(prof["move_mult"])
		fighter.ai_fire_cd_mult = float(prof["fire_cd_mult"])
		fighter.ai_damage_mult = float(prof["dmg_mult"])
	else:
		fighter.ai_speed_mult = 1.0
		fighter.ai_fire_cd_mult = 1.0
		fighter.ai_damage_mult = 1.0
	return prof


func reset_combat_state() -> void:
	_last_target = null
	_reaction_timer = 0.0
	_aim_jitter_timer = 0.0
	_is_burst_firing = true
	_fire_burst_timer = randf_range(0.9, 1.6)
	apply_profile_to_fighter()


func setup(p_fighter: Fighter, p_match_ctrl: Node) -> void:
	fighter = p_fighter
	match_ctrl = p_match_ctrl
	_strafe_dir = 1.0 if randf() < 0.5 else -1.0
	_preferred_flank_z = -9.6 if (fighter.role == GameState.Role.STRIKER) else 9.6
	_repath_timer = randf_range(0.05, 0.35)
	_fire_burst_timer = randf_range(0.9, 1.6)
	_is_burst_firing = true
	apply_profile_to_fighter()


func tick_ai(delta: float) -> void:
	if not is_instance_valid(fighter) or not is_instance_valid(match_ctrl):
		return

	var prof := apply_profile_to_fighter()
	var engage_range: float = float(prof["engage_range"])
	var spread: float = float(prof["spread"])
	var lead_mult: float = float(prof["lead"])
	var reaction_delay: float = float(prof["reaction_delay"])
	var dash_rate: float = float(prof["dash_rate"])

	_repath_timer -= delta
	_strafe_timer -= delta
	_fire_burst_timer -= delta
	_aim_jitter_timer -= delta

	if _strafe_timer <= 0.0:
		_strafe_timer = randf_range(0.9, 1.9)
		_strafe_dir = -_strafe_dir

	if _fire_burst_timer <= 0.0:
		_is_burst_firing = not _is_burst_firing
		_fire_burst_timer = randf_range(1.15, 1.85) if _is_burst_firing else randf_range(0.24, 0.44)

	var own_flag: FlagEntity = match_ctrl.get_flag(fighter.team)
	var enemy_flag: FlagEntity = match_ctrl.get_flag(1 - fighter.team)
	var home_base: Vector3 = match_ctrl.get_base_pos(fighter.team)
	var enemy_base: Vector3 = match_ctrl.get_base_pos(1 - fighter.team)

	# 1. Choose Strategic CTF Objective Target Position
	var goal_pos := _choose_objective(own_flag, enemy_flag, home_base, enemy_base)

	# 2. Recalculate A* Path smoothly
	if _repath_timer <= 0.0:
		_repath_timer = randf_range(0.36, 0.54)
		var grid: ArenaGrid = match_ctrl.arena_grid
		if grid != null:
			_path = grid.find_path(fighter.global_position, goal_pos)
			_path_idx = 0

	# 3. Follow path waypoints + smooth teammate separation
	var move_vec := Vector3.ZERO
	if _path.size() > 0:
		while _path_idx < _path.size() - 1 and fighter.global_position.distance_to(_path[_path_idx]) < 1.35:
			_path_idx += 1
		var wp := _path[_path_idx]
		var to_wp := Vector3(wp.x - fighter.global_position.x, 0.0, wp.z - fighter.global_position.z)
		if to_wp.length() > 0.35:
			move_vec = to_wp.normalized()

	# Teammate separation so squadmates fan out naturally
	for ally_raw in match_ctrl.get_team_fighters(fighter.team):
		var ally := ally_raw as Fighter
		if ally == fighter or not ally.is_alive:
			continue
		var diff: Vector3 = fighter.global_position - ally.global_position
		diff.y = 0.0
		var d: float = diff.length()
		if d > 0.01 and d < 2.2:
			move_vec += diff.normalized() * ((2.2 - d) / 2.2) * 0.85

	# 4. Target Selection & Smooth Predictive Paintball Combat
	var target: Fighter = _pick_combat_target(own_flag, engage_range + 1.5)
	var engaged := false
	if is_instance_valid(target):
		var to_t := target.global_position - fighter.global_position
		to_t.y = 0.0
		var dist := to_t.length()
		var has_los := _has_line_of_sight(fighter.global_position, target.global_position)

		if dist < engage_range and has_los:
			engaged = true
			if _last_target != target:
				_last_target = target
				_reaction_timer = reaction_delay
			else:
				_reaction_timer = maxf(0.0, _reaction_timer - delta)

			if _aim_jitter_timer <= 0.0:
				_aim_jitter_timer = randf_range(0.24, 0.36)
				_aim_jitter_offset = randf_range(-spread, spread)

			var travel_t := dist / Paintball.SPEED
			var pred_pos := target.global_position + target.velocity * (travel_t * lead_mult)
			var aim_v := pred_pos - fighter.global_position
			aim_v.y = 0.0
			if aim_v.length_squared() > 0.01:
				var base_ang := atan2(aim_v.z, aim_v.x) + _aim_jitter_offset
				fighter.aim_dir = Vector3(cos(base_ang), 0.0, sin(base_ang))

			# Punchy rhythmic burst fire gated by difficulty reaction delay!
			fighter.wants_fire = (_reaction_timer <= 0.0) and (_is_burst_firing or dist < 6.5)

			# Tactical combat strafing when not carrying flag
			if fighter.carried_flag == null and dist < 9.5 and to_t.length_squared() > 0.01:
				var perp := Vector3(-to_t.z, 0.0, to_t.x).normalized() * _strafe_dir
				var blended := move_vec * 0.65 + perp * 0.65
				if blended.length_squared() > 0.01:
					move_vec = blended.normalized()

			# Smart paper-fold dash scaled by difficulty dash_rate when low HP or escaping with enemy flag!
			if (fighter.carried_flag != null and dist < 6.5) or (fighter.hp <= 40.0 and dist < 8.0):
				if randf() < delta * dash_rate:
					fighter.wants_dash = true
		else:
			_last_target = null
			fighter.wants_fire = false
	else:
		_last_target = null
		fighter.wants_fire = false

	if move_vec.length_squared() > 0.01:
		move_vec = move_vec.normalized()
	_smoothed_move_vec = _smoothed_move_vec.lerp(move_vec, 1.0 - exp(-10.0 * delta))

	if not engaged and _smoothed_move_vec.length_squared() > 0.05:
		fighter.aim_dir = _smoothed_move_vec.normalized()

	var out_move := _smoothed_move_vec
	if out_move.length() > 1.0:
		out_move = out_move.normalized()
	fighter.move_input = Vector2(out_move.x, out_move.z)


func _choose_objective(own_flag: FlagEntity, enemy_flag: FlagEntity, home_base: Vector3, enemy_base: Vector3) -> Vector3:
	# Priority 1: I am carrying the enemy flag!
	if fighter.carried_flag != null:
		if own_flag.state == FlagEntity.State.AT_BASE:
			return home_base
		elif own_flag.state == FlagEntity.State.DROPPED:
			return own_flag.global_position
		else:
			# Hold safe defensive spot near our base while teammates recover our flag
			var side := -1.0 if fighter.team == GameState.Team.RED else 1.0
			return home_base + Vector3(-side * 2.5, 0.0, _strafe_dir * 4.2)

	# Priority 2: Recover our dropped flag if nearby or if Defender/Support
	if own_flag.state == FlagEntity.State.DROPPED:
		var d_own := fighter.global_position.distance_to(own_flag.global_position)
		if fighter.role != GameState.Role.STRIKER or d_own < 12.0:
			return own_flag.global_position

	# Priority 2.5: Opportunistically detour to grab a nearby map superpower within 5.5m!
	if fighter.active_powerup == -1 and match_ctrl.powerup_manager != null:
		var near_pu: PowerupPickup = match_ctrl.powerup_manager.get_nearest_pickup(fighter.global_position, 5.5)
		if is_instance_valid(near_pu):
			return near_pu.global_position

	# Priority 3: Intercept enemy carrying our flag!
	if own_flag.state == FlagEntity.State.CARRIED and is_instance_valid(own_flag.carrier):
		if fighter.role == GameState.Role.DEFENDER or fighter.role == GameState.Role.SUPPORT:
			return own_flag.carrier.global_position

	# Priority 4: Escort friendly teammate who has the enemy flag!
	if enemy_flag.state == FlagEntity.State.CARRIED and is_instance_valid(enemy_flag.carrier):
		if enemy_flag.carrier != fighter and fighter.role == GameState.Role.SUPPORT:
			return enemy_flag.carrier.global_position + Vector3(0.0, 0.0, _strafe_dir * 2.6)

	# Priority 5: Role-specific CTF positioning
	var dir_to_enemy := 1.0 if fighter.team == GameState.Team.RED else -1.0
	match fighter.role:
		GameState.Role.STRIKER:
			if enemy_flag.state != FlagEntity.State.CARRIED:
				# Use flanking meadow lane until close, then dive for flag!
				var dist_x := absf(fighter.global_position.x - enemy_flag.global_position.x)
				if dist_x > 13.0 and absf(fighter.global_position.z) < 6.5:
					return Vector3(fighter.global_position.x + dir_to_enemy * 6.0, 0.0, _preferred_flank_z)
				return enemy_flag.global_position
			return Vector3(dir_to_enemy * 4.0, 0.0, _preferred_flank_z * 0.6)

		GameState.Role.SUPPORT:
			if enemy_flag.state == FlagEntity.State.DROPPED:
				return enemy_flag.global_position
			# Patrol midfield / opportunistic push toward enemy flag
			var t := Time.get_ticks_msec() * 0.0007
			if sin(t) > 0.35 and enemy_flag.state == FlagEntity.State.AT_BASE:
				return enemy_flag.global_position
			return Vector3(dir_to_enemy * 2.5, 0.0, sin(t * 1.4) * 7.8)

		GameState.Role.DEFENDER:
			# Guard base approaches; rush intruders within 12m of home flag!
			var nearest_intruder: Fighter = null
			var best_d := 12.0
			for foe_raw in match_ctrl.get_team_fighters(1 - fighter.team):
				var foe := foe_raw as Fighter
				if not foe.is_alive:
					continue
				var df: float = foe.global_position.distance_to(home_base)
				if df < best_d:
					best_d = df
					nearest_intruder = foe
			if is_instance_valid(nearest_intruder):
				return nearest_intruder.global_position
			var patrol_z := sin(Time.get_ticks_msec() * 0.0011) * 5.2
			return home_base + Vector3(dir_to_enemy * 4.4, 0.0, patrol_z)

	return enemy_base


func _pick_combat_target(own_flag: FlagEntity, max_range: float = 17.5) -> Fighter:
	var best: Fighter = null
	var best_score := -1e9
	for foe_raw in match_ctrl.get_team_fighters(1 - fighter.team):
		var foe := foe_raw as Fighter
		if not foe.is_alive or foe.spawn_shield_timer > 0.0:
			continue
		var d: float = fighter.global_position.distance_to(foe.global_position)
		if d > max_range:
			continue
		var score: float = 20.0 - d
		# High priority on whoever stole our flag!
		if own_flag.carrier == foe:
			score += 14.0
		# Bonus for wounded targets
		score += (100.0 - foe.hp) * 0.05
		if score > best_score:
			best_score = score
			best = foe
	return best


func _has_line_of_sight(from_p: Vector3, to_p: Vector3) -> bool:
	var p0 := from_p + Vector3(0.0, 0.84, 0.0)
	var p1 := to_p + Vector3(0.0, 0.84, 0.0)
	if p0.distance_squared_to(p1) < 0.001:
		return true
	var space := fighter.get_world_3d().direct_space_state
	var q := PhysicsRayQueryParameters3D.create(p0, p1)
	q.collision_mask = 2  # Cover walls only
	q.hit_from_inside = true
	var hit := space.intersect_ray(q)
	return hit.is_empty()
