extends Node

enum Team { RED = 0, BLUE = 1 }
enum Role { STRIKER = 0, SUPPORT = 1, DEFENDER = 2 }
enum Difficulty { CHILL = 0, STANDARD = 1, PRO = 2 }
enum MatchPhase { TITLE = 0, PLAYING = 1, PAUSED = 2, VICTORY = 3 }

signal score_changed(red_score: int, blue_score: int)
signal timer_changed(seconds_left: float, is_overtime: bool)
signal flag_status_changed(team: int, state: String, carrier_name: String)
signal feed_event(text: String, accent_color: Color)
signal match_phase_changed(phase: int)
signal player_hud_updated(hp: float, max_hp: float, dash_ratio: float, carrying_flag: bool, respawn_left: float)
signal player_stats_changed(kills: int, captures: int)
signal roster_kills_changed(red_entries: Array, blue_entries: Array)
signal player_powerup_changed(powerup_id: String, label: String, time_left: float, duration: float, accent: Color)

const ARENA_HALF_W: float = 20.4
const ARENA_HALF_D: float = 13.4
const WIN_SCORE: int = 3
const MATCH_DURATION: float = 180.0

# Deliberate Paper-Craft Color Palette
const COL_RED_PRIMARY := Color("#E84A43")
const COL_RED_SECONDARY := Color("#F79D7E")
const COL_RED_DARK := Color("#9E2A2B")
const COL_RED_PAINT := Color("#FF463D")

const COL_BLUE_PRIMARY := Color("#2E74D6")
const COL_BLUE_SECONDARY := Color("#6EC1E4")
const COL_BLUE_DARK := Color("#1D4480")
const COL_BLUE_PAINT := Color("#2384FF")

const COL_PAPER_CREAM := Color("#F6EFE0")
const COL_PAPER_WHITE := Color("#FCF9F2")
const COL_CARDBOARD := Color("#C59A6B")
const COL_CARDBOARD_DARK := Color("#936D47")
const COL_TAPE := Color("#EDE1BC")
const COL_GOLD := Color("#F2B738")
const COL_DARK_INK := Color("#2E2C33")
const COL_VISOR := Color("#172033")
const COL_WOOD := Color("#D4AF7A")
const COL_FOLIAGE_DARK := Color("#3B734E")
const COL_FOLIAGE_MID := Color("#599465")
const COL_FOLIAGE_LIGHT := Color("#84BA7D")
const COL_ROCK_LIGHT := Color("#B8B3A6")
const COL_ROCK_DARK := Color("#8C8982")
const COL_FLOWER := Color("#F8C642")

var phase: int = MatchPhase.TITLE
var difficulty: int = Difficulty.STANDARD
var show_touch_controls: bool = true

var scores: Array[int] = [0, 0]
var time_left: float = MATCH_DURATION
var is_overtime: bool = false
var winner_team: int = -1

# Per-match stats for victory summary & live top HUD killboard
var player_tags: int = 0
var player_captures: int = 0
var player_returns: int = 0
var red_total_tags: int = 0
var blue_total_tags: int = 0
var red_roster_stats: Array = []
var blue_roster_stats: Array = []

# Shared procedural textures, fonts & shader cache
var paper_shader: Shader
var paper_albedo: Texture2D
var paper_normal: Texture2D
var cardboard_albedo: Texture2D
var cardboard_normal: Texture2D
var contact_shadow_tex: Texture2D
var splat_textures: Array[Texture2D] = []
var font_display: FontVariation
var font_body: FontVariation
var _shared_mat_cache: Dictionary = {}


func _ready() -> void:
	paper_shader = load("res://shaders/paper_craft.gdshader")
	paper_albedo = load("res://assets/textures/paper_grain_albedo.png")
	paper_normal = load("res://assets/textures/paper_grain_normal.png")
	cardboard_albedo = load("res://assets/textures/cardboard_albedo.png")
	cardboard_normal = load("res://assets/textures/cardboard_normal.png")
	contact_shadow_tex = load("res://assets/textures/contact_shadow.png")
	for i in range(3):
		splat_textures.append(load("res://assets/textures/paint_splat_%d.png" % i))
	font_display = FontVariation.new()
	font_display.base_font = load("res://assets/fonts/Fredoka.ttf")
	font_display.variation_opentype = { 2003265652: 700 }
	font_body = FontVariation.new()
	font_body.base_font = load("res://assets/fonts/Nunito.ttf")
	font_body.variation_opentype = { 2003265652: 700 }
	# Auto-enable touch controls on mobile, and keep them on by default with a quick HUD toggle
	show_touch_controls = true


func register_roster(red_entries: Array, blue_entries: Array) -> void:
	red_roster_stats = []
	blue_roster_stats = []
	for item in red_entries:
		var d: Dictionary = item
		var full_name := str(d.get("name", "Coral"))
		var short_name := str(d.get("short", full_name.split(" ")[0]))
		red_roster_stats.append({
			"name": full_name,
			"short": short_name,
			"kills": 0,
			"is_player": bool(d.get("is_player", false)),
		})
	for item in blue_entries:
		var d: Dictionary = item
		var full_name := str(d.get("name", "Cobalt"))
		var short_name := str(d.get("short", full_name.split(" ")[0]))
		blue_roster_stats.append({
			"name": full_name,
			"short": short_name,
			"kills": 0,
			"is_player": bool(d.get("is_player", false)),
		})
	roster_kills_changed.emit(red_roster_stats, blue_roster_stats)


func record_fighter_kill(killer_name: String, killer_team: int, killer_is_player: bool) -> void:
	var roster: Array = red_roster_stats if killer_team == Team.RED else blue_roster_stats
	var matched := false
	for i in range(roster.size()):
		var entry: Dictionary = roster[i]
		if (killer_is_player and bool(entry.get("is_player", false))) or str(entry.get("name", "")) == killer_name or str(entry.get("short", "")) == killer_name:
			entry["kills"] = int(entry.get("kills", 0)) + 1
			roster[i] = entry
			matched = true
			break
	if not matched and not killer_name.is_empty():
		var short_fallback := "YOU" if killer_is_player else killer_name.split(" ")[0]
		roster.append({
			"name": killer_name,
			"short": short_fallback,
			"kills": 1,
			"is_player": killer_is_player,
		})

	if killer_team == Team.RED:
		red_total_tags += 1
	else:
		blue_total_tags += 1

	if killer_is_player:
		record_player_kill()

	roster_kills_changed.emit(red_roster_stats, blue_roster_stats)


func emit_player_powerup(powerup_id: String, label: String, time_left_val: float, duration: float, accent: Color) -> void:
	player_powerup_changed.emit(powerup_id, label, time_left_val, duration, accent)


func reset_match_stats() -> void:
	scores = [0, 0]
	time_left = MATCH_DURATION
	is_overtime = false
	winner_team = -1
	player_tags = 0
	player_captures = 0
	player_returns = 0
	red_total_tags = 0
	blue_total_tags = 0
	for i in range(red_roster_stats.size()):
		var entry: Dictionary = red_roster_stats[i]
		entry["kills"] = 0
		red_roster_stats[i] = entry
	for i in range(blue_roster_stats.size()):
		var entry: Dictionary = blue_roster_stats[i]
		entry["kills"] = 0
		blue_roster_stats[i] = entry
	score_changed.emit(0, 0)
	timer_changed.emit(time_left, false)
	player_stats_changed.emit(0, 0)
	roster_kills_changed.emit(red_roster_stats, blue_roster_stats)
	player_powerup_changed.emit("", "", 0.0, 1.0, Color.WHITE)


func record_player_kill() -> void:
	player_tags += 1
	player_stats_changed.emit(player_tags, player_captures)


func record_player_capture() -> void:
	player_captures += 1
	player_stats_changed.emit(player_tags, player_captures)


func get_team_name(team: int) -> String:
	return "CORAL" if team == Team.RED else "COBALT"


func get_team_color(team: int) -> Color:
	return COL_RED_PRIMARY if team == Team.RED else COL_BLUE_PRIMARY


func get_team_secondary(team: int) -> Color:
	return COL_RED_SECONDARY if team == Team.RED else COL_BLUE_SECONDARY


func get_team_dark(team: int) -> Color:
	return COL_RED_DARK if team == Team.RED else COL_BLUE_DARK


func get_team_paint_color(team: int) -> Color:
	return COL_RED_PAINT if team == Team.RED else COL_BLUE_PAINT


func get_role_name(role: int) -> String:
	match role:
		Role.STRIKER: return "Striker"
		Role.SUPPORT: return "Scout"
		Role.DEFENDER: return "Guard"
	return "Trooper"


func make_paper_material(slot_name: String, team: int = Team.RED, unique: bool = false) -> ShaderMaterial:
	var cache_key := "%s_%d" % [slot_name, team]
	if not unique and _shared_mat_cache.has(cache_key):
		return _shared_mat_cache[cache_key]

	var mat := ShaderMaterial.new()
	mat.shader = paper_shader
	mat.set_shader_parameter("paper_albedo_tex", paper_albedo)
	mat.set_shader_parameter("paper_normal_tex", paper_normal)
	mat.set_shader_parameter("edge_paper_color", COL_PAPER_WHITE)
	mat.set_shader_parameter("grain_scale", 1.6)
	mat.set_shader_parameter("grain_strength", 0.25)
	mat.set_shader_parameter("normal_strength", 0.50)
	mat.set_shader_parameter("roughness_val", 0.90)
	mat.set_shader_parameter("metallic_val", 0.0)
	mat.set_shader_parameter("paper_rim_strength", 0.24)

	var col := COL_PAPER_CREAM
	match slot_name:
		"mat_team_primary":
			col = get_team_color(team)
			mat.set_shader_parameter("paper_rim_strength", 0.28)
		"mat_team_secondary":
			col = get_team_secondary(team)
		"mat_team_dark":
			col = get_team_dark(team)
		"mat_paper_cream":
			col = COL_PAPER_CREAM
		"mat_paper_white":
			col = COL_PAPER_WHITE
			mat.set_shader_parameter("grain_strength", 0.14)
		"mat_cardboard":
			col = Color(0.86, 0.77, 0.66, 1.0)
			mat.set_shader_parameter("paper_albedo_tex", cardboard_albedo)
			mat.set_shader_parameter("paper_normal_tex", cardboard_normal)
			mat.set_shader_parameter("grain_strength", 0.90)
			mat.set_shader_parameter("normal_strength", 0.80)
			mat.set_shader_parameter("grain_scale", 1.15)
			mat.set_shader_parameter("roughness_val", 0.93)
		"mat_cardboard_dark":
			col = Color(0.62, 0.52, 0.42, 1.0)
			mat.set_shader_parameter("paper_albedo_tex", cardboard_albedo)
			mat.set_shader_parameter("paper_normal_tex", cardboard_normal)
			mat.set_shader_parameter("grain_strength", 0.90)
			mat.set_shader_parameter("normal_strength", 0.80)
			mat.set_shader_parameter("roughness_val", 0.94)
		"mat_tape":
			col = COL_TAPE
			mat.set_shader_parameter("roughness_val", 0.76)
			mat.set_shader_parameter("paper_rim_strength", 0.14)
		"mat_gold":
			col = COL_GOLD
			mat.set_shader_parameter("roughness_val", 0.42)
			mat.set_shader_parameter("metallic_val", 0.35)
			mat.set_shader_parameter("grain_strength", 0.12)
		"mat_dark_ink":
			col = COL_DARK_INK
			mat.set_shader_parameter("roughness_val", 0.72)
		"mat_visor_glass":
			col = COL_VISOR
			mat.set_shader_parameter("roughness_val", 0.14)
			mat.set_shader_parameter("metallic_val", 0.15)
			mat.set_shader_parameter("normal_strength", 0.05)
			mat.set_shader_parameter("grain_strength", 0.0)
			mat.set_shader_parameter("paper_rim_strength", 0.35)
		"mat_wood_dowel":
			col = COL_WOOD
			mat.set_shader_parameter("roughness_val", 0.82)
		"mat_foliage_dark":
			col = COL_FOLIAGE_DARK
		"mat_foliage_mid":
			col = COL_FOLIAGE_MID
		"mat_foliage_light":
			col = COL_FOLIAGE_LIGHT
		"mat_rock_light":
			col = COL_ROCK_LIGHT
		"mat_rock_dark":
			col = COL_ROCK_DARK
		"mat_paint_glossy":
			col = get_team_paint_color(team)
			mat.set_shader_parameter("roughness_val", 0.14)
			mat.set_shader_parameter("normal_strength", 0.05)
			mat.set_shader_parameter("grain_strength", 0.0)
		"mat_flower_accent":
			col = COL_FLOWER
		_:
			col = COL_PAPER_CREAM

	mat.set_shader_parameter("base_color", col)
	mat.set_shader_parameter("paint_stain_color", get_team_paint_color(1 - team))

	if not unique:
		_shared_mat_cache[cache_key] = mat
	return mat


func apply_paper_materials(root: Node, team: int = Team.RED, unique: bool = false) -> Array[ShaderMaterial]:
	"""Walks an imported Blender GLB hierarchy and upgrades every mesh surface to our custom paper shader."""
	var mats_out: Array[ShaderMaterial] = []
	_apply_recursive(root, team, unique, mats_out)
	return mats_out


func _apply_recursive(node: Node, team: int, unique: bool, mats_out: Array[ShaderMaterial]) -> void:
	if node is MeshInstance3D:
		var mi := node as MeshInstance3D
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
		var mesh := mi.mesh
		if mesh:
			var sc := mesh.get_surface_count()
			for i in range(sc):
				var orig_mat := mi.get_active_material(i)
				var mname := "mat_paper_cream"
				if orig_mat and not orig_mat.resource_name.is_empty():
					# Strip any Blender .001 numeric suffix if present
					mname = orig_mat.resource_name.split(".")[0]
				var pmat := make_paper_material(mname, team, unique)
				mi.set_surface_override_material(i, pmat)
				mats_out.append(pmat)
	for child in node.get_children():
		_apply_recursive(child, team, unique, mats_out)
