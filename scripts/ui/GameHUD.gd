class_name GameHUD
extends CanvasLayer

## Responsive Mobile-Friendly Paper-Craft Gameplay HUD.
## Features top folded-paper scoreboard, flag status badges, offscreen flag arrows,
## event feed ribbon, compact player HP card, dual touch joysticks, and Dash button.

var match_ctrl: MatchController

var _root: Control
var _red_score_lbl: Label
var _blue_score_lbl: Label
var _timer_lbl: Label
var _red_flag_badge: Label
var _blue_flag_badge: Label
var _red_pips: Array[Panel] = []
var _blue_pips: Array[Panel] = []

var _feed_panel: PanelContainer
var _feed_lbl: Label
var _feed_timer: float = 0.0

var _hp_bar_fill: ColorRect
var _hp_lbl: Label
var _carry_banner: PanelContainer
var _respawn_banner: PanelContainer
var _respawn_lbl: Label

var _touch_layer: Control
var _move_stick: PaperJoystick
var _aim_stick: PaperJoystick
var _dash_btn: Button
var _dash_fill: ColorRect
var _touch_toggle_btn: Button
var _mute_btn: Button

# Offscreen paper-arrow pointers for Coral Flag & Cobalt Flag
var _flag_pointers: Array[PanelContainer] = []


func setup(p_match: MatchController) -> void:
	match_ctrl = p_match
	layer = 10
	_build_ui()
	_connect_signals()
	_on_phase_changed(GameState.phase)


func _build_ui() -> void:
	_root = Control.new()
	_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_root)

	# --- 1. TOP-CENTER FOLDED PAPER SCOREBOARD BANNER ---
	var top_bar := HBoxContainer.new()
	top_bar.anchor_left = 0.5
	top_bar.anchor_right = 0.5
	top_bar.anchor_top = 0.0
	top_bar.anchor_bottom = 0.0
	top_bar.offset_left = -290
	top_bar.offset_right = 290
	top_bar.offset_top = 12
	top_bar.offset_bottom = 78
	top_bar.alignment = BoxContainer.ALIGNMENT_CENTER
	top_bar.add_theme_constant_override("separation", 10)
	top_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(top_bar)

	# Coral Score Wing
	var red_card := _make_team_score_card(GameState.Team.RED)
	top_bar.add_child(red_card)

	# Center Match Timer Tag
	var timer_panel := PanelContainer.new()
	timer_panel.custom_minimum_size = Vector2(118, 60)
	timer_panel.add_theme_stylebox_override("panel", PaperStyle.make_card_style(GameState.COL_PAPER_CREAM, GameState.COL_PAPER_WHITE, 14, 4, 8))
	var tv := VBoxContainer.new()
	tv.alignment = BoxContainer.ALIGNMENT_CENTER
	tv.add_theme_constant_override("separation", -2)
	var tcap := Label.new()
	tcap.text = "FIRST TO %d" % GameState.WIN_SCORE
	tcap.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	PaperStyle.style_label(tcap, 11, GameState.COL_CARDBOARD_DARK, false)
	_timer_lbl = Label.new()
	_timer_lbl.text = "03:00"
	_timer_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	PaperStyle.style_label(_timer_lbl, 24, GameState.COL_DARK_INK, true)
	tv.add_child(tcap)
	tv.add_child(_timer_lbl)
	timer_panel.add_child(tv)
	top_bar.add_child(timer_panel)

	# Cobalt Score Wing
	var blue_card := _make_team_score_card(GameState.Team.BLUE)
	top_bar.add_child(blue_card)

	# --- 2. EVENT RIBBON TICKER ---
	_feed_panel = PanelContainer.new()
	_feed_panel.anchor_left = 0.5
	_feed_panel.anchor_right = 0.5
	_feed_panel.anchor_top = 0.0
	_feed_panel.offset_left = -250
	_feed_panel.offset_right = 250
	_feed_panel.offset_top = 86
	_feed_panel.offset_bottom = 124
	_feed_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_feed_panel.add_theme_stylebox_override("panel", PaperStyle.make_card_style(GameState.COL_DARK_INK, GameState.COL_PAPER_WHITE, 12, 3, 6))
	_feed_lbl = Label.new()
	_feed_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_feed_lbl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	PaperStyle.style_label(_feed_lbl, 16, GameState.COL_PAPER_WHITE, true)
	_feed_panel.add_child(_feed_lbl)
	_feed_panel.visible = false
	_root.add_child(_feed_panel)

	# --- 3. TOP-RIGHT COMPACT PAPER UTILITY BUTTONS ---
	var util_box := HBoxContainer.new()
	util_box.anchor_left = 1.0
	util_box.anchor_right = 1.0
	util_box.anchor_top = 0.0
	util_box.offset_left = -212
	util_box.offset_right = -14
	util_box.offset_top = 14
	util_box.offset_bottom = 58
	util_box.add_theme_constant_override("separation", 8)
	util_box.alignment = BoxContainer.ALIGNMENT_END
	_root.add_child(util_box)

	_touch_toggle_btn = Button.new()
	_touch_toggle_btn.text = "TOUCH"
	_touch_toggle_btn.custom_minimum_size = Vector2(72, 42)
	PaperStyle.style_button(_touch_toggle_btn, GameState.COL_CARDBOARD, GameState.COL_PAPER_WHITE, 13, 12)
	_touch_toggle_btn.pressed.connect(_on_toggle_touch)
	util_box.add_child(_touch_toggle_btn)

	_mute_btn = Button.new()
	_mute_btn.text = "SFX"
	_mute_btn.custom_minimum_size = Vector2(54, 42)
	PaperStyle.style_button(_mute_btn, GameState.COL_FOLIAGE_MID, GameState.COL_PAPER_WHITE, 13, 12)
	_mute_btn.pressed.connect(_on_toggle_mute)
	util_box.add_child(_mute_btn)

	var pause_btn := Button.new()
	pause_btn.text = "||"
	pause_btn.custom_minimum_size = Vector2(46, 42)
	PaperStyle.style_button(pause_btn, GameState.COL_DARK_INK, GameState.COL_PAPER_WHITE, 16, 12)
	pause_btn.pressed.connect(func():
		AudioManager.play_sfx("ui_click", -8.0)
		match_ctrl.set_paused(true)
	)
	util_box.add_child(pause_btn)

	# --- 4. BOTTOM-CENTER PLAYER HEALTH CARD + FLAG CARRIER BANNER ---
	var bot_box := VBoxContainer.new()
	bot_box.anchor_left = 0.5
	bot_box.anchor_right = 0.5
	bot_box.anchor_top = 1.0
	bot_box.anchor_bottom = 1.0
	bot_box.offset_left = -155
	bot_box.offset_right = 155
	bot_box.offset_top = -104
	bot_box.offset_bottom = -16
	bot_box.alignment = BoxContainer.ALIGNMENT_END
	bot_box.add_theme_constant_override("separation", 6)
	bot_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(bot_box)

	_carry_banner = PanelContainer.new()
	_carry_banner.add_theme_stylebox_override("panel", PaperStyle.make_card_style(GameState.COL_GOLD, GameState.COL_PAPER_WHITE, 12, 3, 6))
	var clbl := Label.new()
	clbl.text = "CARRYING COBALT FLAG — RUN HOME!"
	clbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	PaperStyle.style_label(clbl, 14, GameState.COL_DARK_INK, true)
	_carry_banner.add_child(clbl)
	_carry_banner.visible = false
	bot_box.add_child(_carry_banner)

	var hp_panel := PanelContainer.new()
	hp_panel.custom_minimum_size = Vector2(270, 46)
	hp_panel.add_theme_stylebox_override("panel", PaperStyle.make_card_style(GameState.COL_PAPER_CREAM, GameState.COL_PAPER_WHITE, 14, 4, 7))
	var hp_row := HBoxContainer.new()
	hp_row.add_theme_constant_override("separation", 10)
	hp_row.alignment = BoxContainer.ALIGNMENT_CENTER

	var hp_tag := Label.new()
	hp_tag.text = "HP"
	PaperStyle.style_label(hp_tag, 16, GameState.COL_RED_PRIMARY, true)
	hp_row.add_child(hp_tag)

	var bar_bg := Panel.new()
	bar_bg.custom_minimum_size = Vector2(165, 18)
	bar_bg.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var bg_sb := StyleBoxFlat.new()
	bg_sb.bg_color = Color("#DFD5C3")
	bg_sb.set_corner_radius_all(8)
	bar_bg.add_theme_stylebox_override("panel", bg_sb)

	_hp_bar_fill = ColorRect.new()
	_hp_bar_fill.color = GameState.COL_RED_PRIMARY
	_hp_bar_fill.position = Vector2(2, 2)
	_hp_bar_fill.size = Vector2(161, 14)
	bar_bg.add_child(_hp_bar_fill)
	hp_row.add_child(bar_bg)

	_hp_lbl = Label.new()
	_hp_lbl.text = "100"
	_hp_lbl.custom_minimum_size = Vector2(36, 0)
	_hp_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	PaperStyle.style_label(_hp_lbl, 16, GameState.COL_DARK_INK, true)
	hp_row.add_child(_hp_lbl)
	hp_panel.add_child(hp_row)
	bot_box.add_child(hp_panel)

	# Respawn Countdown Card (center-screen when tagged out)
	_respawn_banner = PanelContainer.new()
	_respawn_banner.anchor_left = 0.5
	_respawn_banner.anchor_right = 0.5
	_respawn_banner.anchor_top = 0.5
	_respawn_banner.anchor_bottom = 0.5
	_respawn_banner.offset_left = -175
	_respawn_banner.offset_right = 175
	_respawn_banner.offset_top = -38
	_respawn_banner.offset_bottom = 38
	_respawn_banner.add_theme_stylebox_override("panel", PaperStyle.make_card_style(GameState.COL_PAPER_CREAM, GameState.COL_RED_PRIMARY, 18, 5, 10))
	_respawn_lbl = Label.new()
	_respawn_lbl.text = "TAGGED OUT! REFOLDING IN 3.5s"
	_respawn_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_respawn_lbl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	PaperStyle.style_label(_respawn_lbl, 18, GameState.COL_DARK_INK, true)
	_respawn_banner.add_child(_respawn_lbl)
	_respawn_banner.visible = false
	_root.add_child(_respawn_banner)

	# --- 5. MOBILE TWIN-STICK & DASH LAYER ---
	_touch_layer = Control.new()
	_touch_layer.set_anchors_preset(Control.PRESET_FULL_RECT)
	_touch_layer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(_touch_layer)

	# Left Movement Virtual Joystick (generous thumb landing zone with notch-safe margin!)
	_move_stick = PaperJoystick.new()
	_move_stick.accent_color = GameState.COL_RED_PRIMARY
	_move_stick.is_aim_stick = false
	_move_stick.anchor_left = 0.0
	_move_stick.anchor_top = 1.0
	_move_stick.anchor_bottom = 1.0
	_move_stick.offset_left = 30
	_move_stick.offset_right = 278
	_move_stick.offset_top = -268
	_move_stick.offset_bottom = -20
	_move_stick.stick_changed.connect(func(v: Vector2, _active: bool):
		if is_instance_valid(match_ctrl):
			match_ctrl.touch_move_vec = v
	)
	_touch_layer.add_child(_move_stick)

	# Right Aim & Auto-Fire Virtual Joystick (generous thumb landing zone!)
	_aim_stick = PaperJoystick.new()
	_aim_stick.accent_color = GameState.COL_GOLD
	_aim_stick.is_aim_stick = true
	_aim_stick.anchor_left = 1.0
	_aim_stick.anchor_right = 1.0
	_aim_stick.anchor_top = 1.0
	_aim_stick.anchor_bottom = 1.0
	_aim_stick.offset_left = -278
	_aim_stick.offset_right = -30
	_aim_stick.offset_top = -268
	_aim_stick.offset_bottom = -20
	_aim_stick.stick_changed.connect(func(v: Vector2, active: bool):
		if is_instance_valid(match_ctrl):
			match_ctrl.touch_aim_vec = v
			match_ctrl.touch_firing = active and v.length() > 0.20
	)
	_touch_layer.add_child(_aim_stick)

	# Large Tactile Paper-Cut DASH Button (above Aim Stick with notch-safe margin)
	_dash_btn = Button.new()
	_dash_btn.text = "DASH"
	_dash_btn.anchor_left = 1.0
	_dash_btn.anchor_right = 1.0
	_dash_btn.anchor_top = 1.0
	_dash_btn.anchor_bottom = 1.0
	_dash_btn.offset_left = -140
	_dash_btn.offset_right = -36
	_dash_btn.offset_top = -352
	_dash_btn.offset_bottom = -276
	PaperStyle.style_button(_dash_btn, GameState.COL_RED_PRIMARY, GameState.COL_PAPER_WHITE, 18, 22)
	_dash_btn.pressed.connect(func():
		if is_instance_valid(match_ctrl):
			match_ctrl.trigger_player_dash()
	)
	_touch_layer.add_child(_dash_btn)

	_dash_fill = ColorRect.new()
	_dash_fill.color = Color(0.15, 0.12, 0.10, 0.45)
	_dash_fill.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_dash_fill.anchor_left = 0.0
	_dash_fill.anchor_right = 1.0
	_dash_fill.anchor_bottom = 1.0
	_dash_fill.offset_top = 72
	_dash_btn.add_child(_dash_fill)

	# --- 6. OFFSCREEN PAPER FLAG EDGE POINTERS ---
	for team_i in range(2):
		var ptr := PanelContainer.new()
		ptr.mouse_filter = Control.MOUSE_FILTER_IGNORE
		ptr.custom_minimum_size = Vector2(96, 34)
		ptr.add_theme_stylebox_override("panel", PaperStyle.make_card_style(GameState.get_team_color(team_i), GameState.COL_PAPER_WHITE, 12, 3, 5))
		var pl := Label.new()
		pl.text = "CORAL FLAG" if team_i == 0 else "COBALT FLAG"
		pl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		PaperStyle.style_label(pl, 12, GameState.COL_PAPER_WHITE, true)
		ptr.add_child(pl)
		ptr.visible = false
		_root.add_child(ptr)
		_flag_pointers.append(ptr)


func _make_team_score_card(team: int) -> PanelContainer:
	var panel := PanelContainer.new()
	panel.custom_minimum_size = Vector2(215, 60)
	panel.add_theme_stylebox_override("panel", PaperStyle.make_card_style(GameState.get_team_color(team), GameState.COL_PAPER_WHITE, 14, 4, 8))

	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 10)
	row.alignment = BoxContainer.ALIGNMENT_CENTER

	var info := VBoxContainer.new()
	info.alignment = BoxContainer.ALIGNMENT_CENTER
	info.add_theme_constant_override("separation", 3)

	var name_lbl := Label.new()
	name_lbl.text = "%s TEAM" % GameState.get_team_name(team)
	PaperStyle.style_label(name_lbl, 13, GameState.COL_PAPER_WHITE, true)
	info.add_child(name_lbl)

	var flag_lbl := Label.new()
	flag_lbl.text = "FLAG: SAFE"
	PaperStyle.style_label(flag_lbl, 11, Color(1.0, 0.96, 0.82, 0.95), false)
	info.add_child(flag_lbl)

	var pip_row := HBoxContainer.new()
	pip_row.add_theme_constant_override("separation", 5)
	var pips_arr: Array[Panel] = []
	for _i in range(GameState.WIN_SCORE):
		var pip := Panel.new()
		pip.custom_minimum_size = Vector2(14, 14)
		var psb := StyleBoxFlat.new()
		psb.bg_color = Color(1.0, 1.0, 1.0, 0.25)
		psb.border_color = GameState.COL_PAPER_WHITE
		psb.set_border_width_all(2)
		psb.set_corner_radius_all(7)
		pip.add_theme_stylebox_override("panel", psb)
		pip_row.add_child(pip)
		pips_arr.append(pip)
	info.add_child(pip_row)

	var score_lbl := Label.new()
	score_lbl.text = "0"
	score_lbl.custom_minimum_size = Vector2(36, 0)
	score_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	PaperStyle.style_label(score_lbl, 34, GameState.COL_PAPER_WHITE, true)

	if team == GameState.Team.RED:
		_red_score_lbl = score_lbl
		_red_flag_badge = flag_lbl
		_red_pips = pips_arr
		row.add_child(info)
		row.add_child(score_lbl)
	else:
		_blue_score_lbl = score_lbl
		_blue_flag_badge = flag_lbl
		_blue_pips = pips_arr
		row.add_child(score_lbl)
		row.add_child(info)

	panel.add_child(row)
	return panel


func _connect_signals() -> void:
	GameState.score_changed.connect(_on_score_changed)
	GameState.timer_changed.connect(_on_timer_changed)
	GameState.flag_status_changed.connect(_on_flag_status_changed)
	GameState.feed_event.connect(_on_feed_event)
	GameState.match_phase_changed.connect(_on_phase_changed)
	GameState.player_hud_updated.connect(_on_player_hud_updated)


func _on_phase_changed(p: int) -> void:
	_root.visible = (p == GameState.MatchPhase.PLAYING)
	_touch_layer.visible = GameState.show_touch_controls
	if p != GameState.MatchPhase.PLAYING:
		_move_stick.reset_stick()
		_aim_stick.reset_stick()


func _on_score_changed(red_s: int, blue_s: int) -> void:
	_red_score_lbl.text = str(red_s)
	_blue_score_lbl.text = str(blue_s)
	for i in range(_red_pips.size()):
		var sb := (_red_pips[i].get_theme_stylebox("panel") as StyleBoxFlat).duplicate() as StyleBoxFlat
		sb.bg_color = GameState.COL_GOLD if i < red_s else Color(1.0, 1.0, 1.0, 0.25)
		_red_pips[i].add_theme_stylebox_override("panel", sb)
	for i in range(_blue_pips.size()):
		var sb := (_blue_pips[i].get_theme_stylebox("panel") as StyleBoxFlat).duplicate() as StyleBoxFlat
		sb.bg_color = GameState.COL_GOLD if i < blue_s else Color(1.0, 1.0, 1.0, 0.25)
		_blue_pips[i].add_theme_stylebox_override("panel", sb)


func _on_timer_changed(seconds_left: float, is_ot: bool) -> void:
	if is_ot:
		_timer_lbl.text = "OT!"
		_timer_lbl.add_theme_color_override("font_color", GameState.COL_RED_PRIMARY)
	else:
		var m := int(seconds_left) / 60
		var s := int(seconds_left) % 60
		_timer_lbl.text = "%02d:%02d" % [m, s]
		_timer_lbl.add_theme_color_override("font_color", GameState.COL_RED_PRIMARY if seconds_left < 20.0 else GameState.COL_DARK_INK)


func _on_flag_status_changed(team: int, st: String, _carrier: String) -> void:
	var lbl := _red_flag_badge if team == GameState.Team.RED else _blue_flag_badge
	match st:
		"AT_BASE": lbl.text = "FLAG: SAFE"
		"CARRIED": lbl.text = "FLAG: STOLEN!"
		"DROPPED": lbl.text = "FLAG: DROPPED"


func _on_feed_event(text: String, accent_color: Color) -> void:
	_feed_lbl.text = text
	_feed_panel.add_theme_stylebox_override("panel", PaperStyle.make_card_style(accent_color.darkened(0.18), GameState.COL_PAPER_WHITE, 12, 3, 6))
	_feed_panel.visible = true
	_feed_timer = 3.2


func _on_player_hud_updated(hp: float, max_hp: float, dash_ratio: float, carrying: bool, respawn_left: float) -> void:
	var pct := clampf(hp / maxf(1.0, max_hp), 0.0, 1.0)
	_hp_bar_fill.size.x = 161.0 * pct
	_hp_lbl.text = str(int(ceil(hp)))
	_carry_banner.visible = carrying
	_respawn_banner.visible = respawn_left > 0.01
	if _respawn_banner.visible:
		_respawn_lbl.text = "TAGGED OUT! REFOLDING IN %.1fs" % respawn_left
	_dash_fill.offset_top = 72.0 * dash_ratio
	_dash_btn.modulate = Color.WHITE if dash_ratio >= 0.99 else Color(0.88, 0.88, 0.88, 0.85)


func _on_toggle_touch() -> void:
	AudioManager.play_sfx("ui_click", -8.0)
	GameState.show_touch_controls = not GameState.show_touch_controls
	_touch_layer.visible = GameState.show_touch_controls
	_touch_toggle_btn.text = "TOUCH" if GameState.show_touch_controls else "KEYS"


func _on_toggle_mute() -> void:
	var is_m := AudioManager.toggle_mute()
	_mute_btn.text = "MUTE" if is_m else "SFX"


func _process(delta: float) -> void:
	if _feed_timer > 0.0:
		_feed_timer -= delta
		if _feed_timer <= 0.0:
			_feed_panel.visible = false

	if not _root.visible or not is_instance_valid(match_ctrl) or not is_instance_valid(match_ctrl.camera_rig):
		return

	# Update clean edge-clamped offscreen flag indicators!
	var cam := match_ctrl.camera_rig.camera
	var vp_size := get_viewport().get_visible_rect().size
	var pad := Vector2(68.0, 92.0)
	for i in range(2):
		var fl := match_ctrl.get_flag(i)
		var ptr := _flag_pointers[i]
		if not is_instance_valid(fl) or cam == null:
			ptr.visible = false
			continue
		var sp := cam.unproject_position(fl.global_position + Vector3(0.0, 1.8, 0.0))
		var behind := cam.is_position_behind(fl.global_position + Vector3(0.0, 1.8, 0.0))
		var on_screen := (not behind) and sp.x >= 40.0 and sp.x <= vp_size.x - 40.0 and sp.y >= 80.0 and sp.y <= vp_size.y - 40.0
		if on_screen:
			ptr.visible = false
		else:
			ptr.visible = true
			if behind:
				sp = vp_size - sp
			var max_y := vp_size.y - (355.0 if GameState.show_touch_controls else 95.0)
			var clamped := Vector2(
				clampf(sp.x, pad.x, vp_size.x - pad.x - ptr.size.x),
				clampf(sp.y, 92.0, maxf(120.0, max_y))
			)
			ptr.position = clamped
