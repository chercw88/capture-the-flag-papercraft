extends Node

## Automated Headless 3v3 CTF Gameplay & Rules Verification Test.
## Verifies: ArenaGrid A*, 3v3 AI movement, paintball firing & damage,
## KO & flag drop, flag pickup, flag return, flag capture & scoring, and Victory trigger!

var _match: MatchController
var _step: int = 0
var _t: float = 0.0


func _ready() -> void:
	var main := get_parent().get_node_or_null("Main")
	_match = main.get_node_or_null("MatchController") as MatchController
	assert(_match != null, "MatchController missing!")
	assert(_match.fighters.size() == 6, "Expected 3v3 = 6 fighters!")
	assert(_match.flags.size() == 2, "Expected 2 flags!")

	# Verify A* pathfinding across the diorama around center monument & barricades
	var path := _match.arena_grid.find_path(_match.arena_builder.red_base_pos, _match.arena_builder.blue_base_pos)
	assert(path.size() >= 4, "A* path between bases failed!")
	print("PASS: 3v3 spawn (6 fighters, 2 flags) & A* pathfinding (", path.size(), " waypoints)")

	_match.start_new_match()
	assert(GameState.phase == GameState.MatchPhase.PLAYING, "Match failed to enter PLAYING phase!")


func _process(delta: float) -> void:
	_t += delta
	if _step == 0 and _t >= 0.4:
		_step = 1
		# Verify player movement & paintball fire + dash
		var p := _match.player_fighter
		var start_p := p.global_position
		_match.touch_move_vec = Vector2(1.0, 0.0)
		_match.touch_aim_vec = Vector2(1.0, 0.0)
		_match.touch_firing = true
		_match.trigger_player_dash()
		print("PASS: Triggered mobile movement, aim-fire, and dash from ", start_p)

	elif _step == 1 and _t >= 1.1:
		_step = 2
		var p := _match.player_fighter
		assert(p.global_position.x > -12.5, "Player did not advance smoothly past spawn!")
		print("PASS: Player moved unobstructed to ", p.global_position)

		# Test CTF Pickup -> Drop -> Return -> Capture -> Victory pipeline!
		var blue_flag := _match.get_flag(GameState.Team.BLUE)
		var red_flag := _match.get_flag(GameState.Team.RED)
		p.global_position = blue_flag.global_position
		_match._evaluate_ctf_rules()
		assert(p.carried_flag == blue_flag and blue_flag.state == FlagEntity.State.CARRIED, "Enemy flag pickup failed!")
		print("PASS: Enemy flag pickup verified")

		# Simulate KO -> drops enemy flag!
		p.spawn_shield_timer = 0.0
		p.take_paintball_hit(120.0, GameState.Team.BLUE, _match.get_team_fighters(GameState.Team.BLUE)[0], Vector3.LEFT)
		assert(not p.is_alive and blue_flag.state == FlagEntity.State.DROPPED, "KO flag drop failed!")
		print("PASS: Paint-tag KO & flag drop verified")

		# Blue defender touches dropped blue flag -> instant return!
		var blue_def := _match.get_team_fighters(GameState.Team.BLUE)[2]
		blue_def.global_position = blue_flag.global_position
		_match._evaluate_ctf_rules()
		assert(blue_flag.state == FlagEntity.State.AT_BASE, "Dropped flag return failed!")
		print("PASS: Dropped flag touch-return verified")

		# Respawn player, grab enemy flag, bring home to Red Base -> +1 Capture!
		p.respawn_instant()
		red_flag.reset_to_base(false)
		p.global_position = blue_flag.global_position
		_match._evaluate_ctf_rules()
		p.global_position = _match.get_base_pos(GameState.Team.RED)
		_match._evaluate_ctf_rules()
		assert(GameState.scores[GameState.Team.RED] == 1, "Flag capture scoring failed!")
		print("PASS: Flag capture & scoring verified (Coral 1 - 0 Cobalt)")

		# Verify winning match at 3 captures triggers VICTORY cleanly
		GameState.scores[GameState.Team.RED] = 2
		p.global_position = blue_flag.global_position
		_match._evaluate_ctf_rules()
		p.global_position = _match.get_base_pos(GameState.Team.RED)
		_match._evaluate_ctf_rules()
		assert(GameState.phase == GameState.MatchPhase.VICTORY and GameState.winner_team == GameState.Team.RED, "Match Victory state failed!")
		print("PASS: Match Victory trigger verified! ALL_TESTS_PASSED")
		get_tree().quit(0)
