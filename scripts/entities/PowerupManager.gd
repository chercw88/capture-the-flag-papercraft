class_name PowerupManager
extends Node3D

## Spawns and manages random origami superpower pickups across balanced tactical arena spots.
## Supports deterministic spawning via spawn_powerup_at() for automated verification.

const INITIAL_SPAWN_DELAY: float = 2.5
const SPAWN_INTERVAL: float = 8.5
const MAX_ACTIVE_PICKUPS: int = 3

# Symmetric, obstacle-free tactical spawn positions (north/south lanes, center monument flanks, mid-lanes)
const SPAWN_SPOTS: Array[Vector3] = [
	Vector3(0.0, 0.0, -10.5),   # North flanking lane
	Vector3(0.0, 0.0, 10.5),    # South flanking lane
	Vector3(0.0, 0.0, -4.4),    # Center monument north flank
	Vector3(0.0, 0.0, 4.4),     # Center monument south flank
	Vector3(-5.2, 0.0, 0.0),    # Mid-west open lane
	Vector3(5.2, 0.0, 0.0),     # Mid-east open lane
	Vector3(-9.6, 0.0, -7.8),   # Northwest tactical lane
	Vector3(9.6, 0.0, 7.8),     # Southeast tactical lane
	Vector3(-9.6, 0.0, 7.8),    # Southwest tactical lane
	Vector3(9.6, 0.0, -7.8),    # Northeast tactical lane
]

var active_pickups: Array[PowerupPickup] = []

var _match_ctrl: Node = null
var _splat_mgr: SplatManager = null
var _spawn_timer: float = INITIAL_SPAWN_DELAY
var _type_bag: Array[int] = []


func setup(p_match_ctrl: Node, p_splat_mgr: SplatManager) -> void:
	_match_ctrl = p_match_ctrl
	_splat_mgr = p_splat_mgr
	reset_for_match()


func reset_for_match() -> void:
	clear_all()
	_spawn_timer = INITIAL_SPAWN_DELAY
	_refill_type_bag()


func clear_all() -> void:
	for p in active_pickups:
		if is_instance_valid(p):
			p.queue_free()
	active_pickups.clear()


func _refill_type_bag() -> void:
	_type_bag = [
		PowerupPickup.Type.IMMUNITY,
		PowerupPickup.Type.TWIN_SHOT,
		PowerupPickup.Type.OBSTACLE_JUMP,
		PowerupPickup.Type.TURBO,
	]
	_type_bag.shuffle()


func _next_random_type() -> int:
	if _type_bag.is_empty():
		_refill_type_bag()
	return _type_bag.pop_back()


func spawn_powerup_at(pos: Vector3, ptype: int, slot_idx: int = -1) -> PowerupPickup:
	var pickup := PowerupPickup.new()
	pickup.name = "Powerup_%d_%d" % [ptype, Time.get_ticks_msec()]
	add_child(pickup)
	pickup.setup(ptype, pos, slot_idx)
	active_pickups.append(pickup)
	return pickup


func spawn_random_powerup() -> PowerupPickup:
	_prune_invalid()
	if active_pickups.size() >= MAX_ACTIVE_PICKUPS:
		return null

	var occupied: Dictionary = {}
	for p in active_pickups:
		if p.spawn_slot_idx >= 0:
			occupied[p.spawn_slot_idx] = true

	var candidate_indices: Array[int] = []
	for idx in range(SPAWN_SPOTS.size()):
		if occupied.has(idx):
			continue
		var spot := SPAWN_SPOTS[idx]
		var too_close := false
		for p in active_pickups:
			if p.global_position.distance_to(spot) < 3.5:
				too_close = true
				break
		if not too_close:
			candidate_indices.append(idx)

	if candidate_indices.is_empty():
		return null

	var chosen_idx: int = candidate_indices[randi() % candidate_indices.size()]
	var ptype := _next_random_type()
	return spawn_powerup_at(SPAWN_SPOTS[chosen_idx], ptype, chosen_idx)


func get_nearest_pickup(from_pos: Vector3, max_dist: float) -> PowerupPickup:
	_prune_invalid()
	var best: PowerupPickup = null
	var best_d := max_dist
	for p in active_pickups:
		if p.is_collected:
			continue
		var d := Vector2(p.global_position.x - from_pos.x, p.global_position.z - from_pos.z).length()
		if d <= best_d:
			best_d = d
			best = p
	return best


func _physics_process(delta: float) -> void:
	if GameState.phase != GameState.MatchPhase.PLAYING:
		return
	if not is_instance_valid(_match_ctrl):
		return

	_prune_invalid()

	# Periodic random superpower spawns (initial 2.5s, every 8.5s up to 3 active)
	if active_pickups.size() < MAX_ACTIVE_PICKUPS:
		_spawn_timer -= delta
		if _spawn_timer <= 0.0:
			spawn_random_powerup()
			_spawn_timer = SPAWN_INTERVAL

	# Check collection by any alive fighter (player or AI)
	var i := active_pickups.size() - 1
	while i >= 0:
		var pickup := active_pickups[i]
		if not is_instance_valid(pickup) or pickup.is_collected:
			active_pickups.remove_at(i)
			i -= 1
			continue

		var collector: Fighter = null
		var best_dist := PowerupPickup.PICKUP_RADIUS
		for f_raw in _match_ctrl.fighters:
			var f := f_raw as Fighter
			if not is_instance_valid(f) or not f.is_alive:
				continue
			var horiz_d := Vector2(f.global_position.x - pickup.global_position.x, f.global_position.z - pickup.global_position.z).length()
			if horiz_d <= best_dist:
				best_dist = horiz_d
				collector = f

		if collector != null:
			_collect_pickup(pickup, collector)
			active_pickups.remove_at(i)
		i -= 1


func _collect_pickup(pickup: PowerupPickup, collector: Fighter) -> void:
	pickup.is_collected = true
	var ptype := pickup.powerup_type
	var pos := pickup.global_position
	var info := PowerupPickup.get_info(ptype)

	collector.apply_powerup(ptype)

	AudioManager.play_sfx("flag_pickup", -4.5 if collector.is_player else -10.5, 0.14)
	if is_instance_valid(_splat_mgr):
		_splat_mgr.spawn_confetti_burst(pos, collector.team, 20, false)

	if GameState.phase == GameState.MatchPhase.PLAYING:
		GameState.feed_event.emit("%s ACTIVATED %s!" % [collector.display_name, info["hud_label"]], info["color"])

	pickup.queue_free()


func _prune_invalid() -> void:
	var i := active_pickups.size() - 1
	while i >= 0:
		if not is_instance_valid(active_pickups[i]) or active_pickups[i].is_collected:
			active_pickups.remove_at(i)
		i -= 1
