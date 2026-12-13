extends Node

## Automated Visual Inspection & Gameplay Verification Harness.
## Runs inside Godot with Mesa/Xvfb, lets the 3v3 AI battle unfold for a few seconds,
## and captures 4 high-res screenshots for visual Art Director review:
##  1. title_screen.png      — Live diorama Title Screen
##  2. gameplay_hud.png      — Active 3v3 paintball CTF gameplay with mobile HUD & splatters
##  3. hero_closeup.png      — Close-up of Blender papercraft troopers, markers & cover
##  4. diorama_overview.png  — Full sunlit tabletop diorama overview

const OUT_DIR := "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/49ce6e78-90b2-4c41-aa8b-197067b86f9b/scratch"

var _elapsed: float = 0.0
var _stage: int = 0
var _match: MatchController
var _hud: GameHUD
var _menus: MenuController


func _ready() -> void:
	DirAccess.make_dir_recursive_absolute(OUT_DIR)
	var main := get_parent().get_node_or_null("Main")
	if main:
		_match = main.get_node_or_null("MatchController") as MatchController
		_hud = main.get_node_or_null("GameHUD") as GameHUD
		_menus = main.get_node_or_null("MenuController") as MenuController


func _process(delta: float) -> void:
	_elapsed += delta
	if _match == null:
		return

	# Stage 0: Let live attract mode skirmish run 1.4s -> capture Title Screen!
	if _stage == 0 and _elapsed >= 1.4:
		_stage = 1
		_save_shot("title_screen.png")
		# Start a real 3v3 match!
		_match.start_new_match()
		# Seed vibrant mid-battle paint splatters & sample per-player killboard stats!
		for i in range(14):
			var px := randf_range(-10.0, 10.0)
			var pz := randf_range(-7.5, 7.5)
			_match.splat_manager.spawn_floor_splat(Vector3(px, 0.0, pz), i % 2, randf_range(0.95, 1.55))
		# Populate realistic live match kills on the top per-player killboard
		GameState.record_fighter_kill("YOU (Coral)", GameState.Team.RED, true)
		GameState.record_fighter_kill("YOU (Coral)", GameState.Team.RED, true)
		GameState.record_fighter_kill("Pip (Coral)", GameState.Team.RED, false)
		GameState.record_fighter_kill("Zed (Cobalt)", GameState.Team.BLUE, false)
		# Spawn visible origami star superpower pickups in midfield + activate TWIN_SHOT on player!
		_match.powerup_manager.clear_all()
		_match.powerup_manager.spawn_powerup_at(Vector3(0.0, 0.0, -4.4), PowerupPickup.Type.IMMUNITY)
		_match.powerup_manager.spawn_powerup_at(Vector3(0.0, 0.0, 4.4), PowerupPickup.Type.OBSTACLE_JUMP)
		_match.player_fighter.apply_powerup(PowerupPickup.Type.TWIN_SHOT)

	# Stage 1: Move player toward midfield & fire twin paintballs with manual aim laser + HUD!
	elif _stage == 1:
		_match.touch_move_vec = Vector2(0.85, -0.18)
		_match.touch_aim_vec = Vector2(0.95, 0.15)
		_match.touch_aim_active = true
		_match.touch_firing = true
		if _elapsed >= 3.3:
			_stage = 2
			# Spawn a celebratory burst near midfield for dynamic motion!
			_match.splat_manager.spawn_confetti_burst(Vector3(2.0, 0.5, -1.5), GameState.Team.RED, 18, false)
			_save_shot("gameplay_hud.png")

	# Stage 2: Close-up hero shot of Blender papercraft troopers, superpower star, wings, cover & flag!
	elif _stage == 2 and _elapsed >= 3.6:
		_stage = 3
		_match.touch_move_vec = Vector2.ZERO
		_match.touch_aim_active = false
		_match.touch_firing = false
		if _hud:
			_hud.visible = false
		var p := _match.player_fighter
		if p and _match.camera_rig and _match.camera_rig.camera:
			# Place one Cobalt rival, one Coral teammate with origami wings, & a glowing origami superpower star nearby!
			_match.powerup_manager.clear_all()
			_match.powerup_manager.spawn_powerup_at(Vector3(-0.6, 0.0, 2.5), PowerupPickup.Type.IMMUNITY)
			p.global_position = Vector3(-3.2, 0.0, 1.6)
			p.aim_dir = Vector3(1.0, 0.0, -0.3).normalized()
			p.visual_yaw = atan2(-p.aim_dir.x, -p.aim_dir.z)
			p.hp = 60.0 # Shows subtle wet Cobalt paint stains on Coral cardstock!
			p.apply_powerup(PowerupPickup.Type.OBSTACLE_JUMP)
			var blue0 := _match.get_team_fighters(GameState.Team.BLUE)[0]
			blue0.respawn_instant()
			blue0.spawn_shield_timer = 0.0
			blue0.global_position = Vector3(1.8, 0.0, -0.4)
			blue0.aim_dir = Vector3(-1.0, 0.0, 0.35).normalized()
			blue0.visual_yaw = atan2(-blue0.aim_dir.x, -blue0.aim_dir.z)
			var red1 := _match.get_team_fighters(GameState.Team.RED)[1]
			red1.respawn_instant()
			red1.spawn_shield_timer = 0.0
			red1.global_position = Vector3(-5.0, 0.0, -1.6)
			red1.aim_dir = Vector3(1.0, 0.0, 0.1).normalized()
			# Pause camera follow briefly so we control the close-up hero lens
			_match.camera_rig.set_process(false)
			var cam := _match.camera_rig.camera
			cam.global_position = Vector3(-1.5, 4.6, 8.8)
			cam.look_at(Vector3(-0.8, 0.9, 0.2), Vector3.UP)

	elif _stage == 3 and _elapsed >= 3.85:
		_stage = 4
		_save_shot("hero_closeup.png")
		# Stage 4: Full sunlit tabletop diorama overview showing giant pencil, tape rolls & bunting!
		var cam := _match.camera_rig.camera
		cam.global_position = Vector3(0.0, 32.5, 32.0)
		cam.look_at(Vector3(0.0, 0.0, 0.0), Vector3.UP)

	elif _stage == 4 and _elapsed >= 4.1:
		_stage = 5
		_save_shot("diorama_overview.png")
		print("VISUAL_CAPTURE_COMPLETE")
		get_tree().quit(0)


func _save_shot(filename: String) -> void:
	var img := get_viewport().get_texture().get_image()
	var path := OUT_DIR.path_join(filename)
	img.save_png(path)
	print("Saved screenshot: ", path)
