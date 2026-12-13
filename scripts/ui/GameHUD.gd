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

var _killboard_row: HBoxContainer
var _red_kill_panel: PanelContainer
var _blue_kill_panel: PanelContainer
var _red_kill_box: HBoxContainer
var _blue_kill_box: HBoxContainer
var _last_red_kills_sum: int = 0
var _last_blue_kills_sum: int = 0

var _feed_panel: PanelContainer
var _feed_lbl: Label
var _feed_timer: float = 0.0

var _powerup_banner: PanelContainer
var _powerup_dot: Panel
var _powerup_lbl: Label
var _powerup_bar_bg: Panel
var _powerup_bar_fill: ColorRect
var _active_powerup_id: String = ""
var _powerup_time_left: float = 0.0
var _powerup_duration: float = 1.0
var _powerup_accent: Color = GameState.COL_GOLD
var _is_jump_btn_styled: bool = false

var _hp_panel: PanelContainer
var _hp_bar_bg: Panel
var _hp_bar_trail: ColorRect
var _hp_bar_fill: ColorRect
var _hp_lbl: Label
var _damage_flash_frame: Panel
var _carry_banner: PanelContainer
var _respawn_banner: PanelContainer
var _respawn_lbl: Label

var _last_hp: float = 100.0
var _hp_pct: float = 1.0
var _hp_trail_pct: float = 1.0
var _hp_flash_timer: float = 0.0
var _hud_anim_time: float = 0.0

var _reticle_overlay: TargetReticleOverlay
var _stats_panel: PanelContainer
var _kills_val_lbl: Label
var _captures_val_lbl: Label
var _touch_layer: Control
var _move_stick: PaperJoystick
var _aim_stick: PaperJoystick
var _dash_btn: Button
var _dash_fill: ColorRect
var _touch_toggle_btn: Button
var _mute_btn: Button

# Offscreen paper-arrow pointers for Coral Flag & Cobalt Flag
var _flag_pointers: Array[PanelContainer] = []


class TargetReticleOverlay extends Control:
	var target_pos: Vector2 = Vector2.ZERO
	var show_reticle: bool = false
	var is_locked: bool = false
	var anim_time: float = 0.0

	func _ready() -> void:
		mouse_filter = Control.MOUSE_FILTER_IGNORE
		set_anchors_preset(Control.PRESET_FULL_RECT)

	func update_reticle(visible_now: bool, screen_pos: Vector2, locked: bool, t: float) -> void:
		var changed := (show_reticle != visible_now) or (is_locked != locked) or (visible_now and target_pos.distance_squared_to(screen_pos) > 0.25)
		show_reticle = visible_now
		target_pos = screen_pos
		is_locked = locked
		anim_time = t
		if show_reticle or changed:
			queue_redraw()

	func _draw() -> void:
		if not show_reticle:
			return
		var pulse := 0.5 + 0.5 * sin(anim_time * (9.0 if is_locked else 4.0))
		var r := (24.0 + pulse * 4.5) if is_locked else (29.0 + pulse * 3.0)
		var arm := 10.0 if is_locked else 8.0
		var col := GameState.COL_RED_PRIMARY if is_locked else GameState.COL_GOLD
		var alpha := 0.94 if is_locked else 0.58
		var stroke := 3.6 if is_locked else 2.4
		var draw_col := Color(col.r, col.g, col.b, alpha)
		var shadow_col := Color(0.14, 0.10, 0.08, 0.35 * alpha)

		# 4 crisp paper-cut corner brackets around targeted enemy
		var corners := [
			[Vector2(-1, -1), Vector2(1, 0), Vector2(0, 1)],
			[Vector2(1, -1), Vector2(-1, 0), Vector2(0, 1)],
			[Vector2(-1, 1), Vector2(1, 0), Vector2(0, -1)],
			[Vector2(1, 1), Vector2(-1, 0), Vector2(0, -1)],
		]
		for item in corners:
			var corner_dir: Vector2 = item[0]
			var dx: Vector2 = item[1]
			var dy: Vector2 = item[2]
			var p := target_pos + corner_dir * r
			draw_line(p + Vector2(0, 2), p + dx * arm + Vector2(0, 2), shadow_col, stroke + 1.0, true)
			draw_line(p + Vector2(0, 2), p + dy * arm + Vector2(0, 2), shadow_col, stroke + 1.0, true)
			draw_line(p, p + dx * arm, draw_col, stroke, true)
			draw_line(p, p + dy * arm, draw_col, stroke, true)

		if is_locked:
			draw_arc(target_pos, 5.5, 0.0, TAU, 16, Color(1.0, 0.98, 0.92, 0.92), 2.2, true)


func setup(p_match: MatchController) -> void:
	match_ctrl = p_match
	layer = 10
	_build_ui()
	_connect_signals()
	_refresh_killboard_strip(GameState.red_roster_stats, GameState.blue_roster_stats, false)
	_on_phase_changed(GameState.phase)


func _build_ui() -> void:
	_root = Control.new()
	_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_root)

	# --- 0. SUBTLE WARM CRAFT-STUDIO EDGE VIGNETTE + HIT FLASH + TARGET RETICLE ---
	var vig := TextureRect.new()
	vig.name = "CraftEdgeVignette"
	vig.set_anchors_preset(Control.PRESET_FULL_RECT)
	vig.mouse_filter = Control.MOUSE_FILTER_IGNORE
	vig.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	vig.stretch_mode = TextureRect.STRETCH_SCALE
	var vig_tex := GradientTexture2D.new()
	vig_tex.width = 256
	vig_tex.height = 256
	vig_tex.fill = GradientTexture2D.FILL_RADIAL
	vig_tex.fill_from = Vector2(0.5, 0.5)
	vig_tex.fill_to = Vector2(1.0, 0.5)
	var vig_grad := Gradient.new()
	vig_grad.offsets = PackedFloat32Array([0.0, 0.62, 0.84, 1.0])
	vig_grad.colors = PackedColorArray([
		Color(0.18, 0.11, 0.05, 0.0),
		Color(0.18, 0.11, 0.05, 0.0),
		Color(0.18, 0.11, 0.05, 0.07),
		Color(0.16, 0.09, 0.04, 0.21),
	])
	vig_tex.gradient = vig_grad
	vig.texture = vig_tex
	_root.add_child(vig)

	_damage_flash_frame = Panel.new()
	_damage_flash_frame.set_anchors_preset(Control.PRESET_FULL_RECT)
	_damage_flash_frame.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var dmg_sb := StyleBoxFlat.new()
	dmg_sb.draw_center = false
	dmg_sb.border_color = Color(GameState.COL_RED_PAINT.r, GameState.COL_RED_PAINT.g, GameState.COL_RED_PAINT.b, 0.72)
	dmg_sb.set_border_width_all(12)
	_damage_flash_frame.add_theme_stylebox_override("panel", dmg_sb)
	_damage_flash_frame.modulate = Color(1.0, 1.0, 1.0, 0.0)
	_root.add_child(_damage_flash_frame)

	_reticle_overlay = TargetReticleOverlay.new()
	_root.add_child(_reticle_overlay)

	# --- 1. TOP-CENTER FOLDED PAPER SCOREBOARD BANNER ---
	var top_bar := HBoxContainer.new()
	top_bar.anchor_left = 0.5
	top_bar.anchor_right = 0.5
	top_bar.anchor_top = 0.0
	top_bar.anchor_bottom = 0.0
	top_bar.offset_left = -290
	top_bar.offset_right = 290
	top_bar.offset_top = 10
	top_bar.offset_bottom = 74
	top_bar.alignment = BoxContainer.ALIGNMENT_CENTER
	top_bar.add_theme_constant_override("separation", 10)
	top_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(top_bar)

	# Coral Score Wing
	var red_card := _make_team_score_card(GameState.Team.RED)
	top_bar.add_child(red_card)

	# Center Match Timer Tag
	var timer_panel := PanelContainer.new()
	timer_panel.custom_minimum_size = Vector2(118, 58)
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

	# --- 1B. COMPACT PER-PLAYER KILLBOARD STRIP (DIRECTLY BELOW TOP SCOREBOARD) ---
	_killboard_row = HBoxContainer.new()
	_killboard_row.name = "KillboardStrip"
	_killboard_row.anchor_left = 0.5
	_killboard_row.anchor_right = 0.5
	_killboard_row.anchor_top = 0.0
	_killboard_row.anchor_bottom = 0.0
	_killboard_row.offset_left = -310
	_killboard_row.offset_right = 310
	_killboard_row.offset_top = 77
	_killboard_row.offset_bottom = 107
	_killboard_row.alignment = BoxContainer.ALIGNMENT_CENTER
	_killboard_row.add_theme_constant_override("separation", 12)
	_killboard_row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(_killboard_row)

	_red_kill_panel = _make_killboard_wing(GameState.Team.RED)
	_red_kill_panel.name = "RedKillPanel"
	_killboard_row.add_child(_red_kill_panel)

	_blue_kill_panel = _make_killboard_wing(GameState.Team.BLUE)
	_blue_kill_panel.name = "BlueKillPanel"
	_killboard_row.add_child(_blue_kill_panel)

	# --- 2. EVENT RIBBON TICKER (SHIFTED LOWER SO IT NEVER COVERS KILLBOARD) ---
	_feed_panel = PanelContainer.new()
	_feed_panel.anchor_left = 0.5
	_feed_panel.anchor_right = 0.5
	_feed_panel.anchor_top = 0.0
	_feed_panel.offset_left = -250
	_feed_panel.offset_right = 250
	_feed_panel.offset_top = 112
	_feed_panel.offset_bottom = 148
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

	# --- 3B. TOP-LEFT PAPER-CRAFT STATS CARD (KILLS & FLAGS CAPTURED) ---
	_stats_panel = PanelContainer.new()
	_stats_panel.anchor_left = 0.0
	_stats_panel.anchor_top = 0.0
	_stats_panel.offset_left = 14
	_stats_panel.offset_right = 238
	_stats_panel.offset_top = 56
	_stats_panel.offset_bottom = 104
	_stats_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_stats_panel.add_theme_stylebox_override("panel", PaperStyle.make_card_style(GameState.COL_PAPER_CREAM, GameState.COL_PAPER_WHITE, 14, 3, 7))
	var stats_row := HBoxContainer.new()
	stats_row.alignment = BoxContainer.ALIGNMENT_CENTER
	stats_row.add_theme_constant_override("separation", 12)
	stats_row.mouse_filter = Control.MOUSE_FILTER_IGNORE

	var kills_box := HBoxContainer.new()
	kills_box.add_theme_constant_override("separation", 5)
	var k_lbl := Label.new()
	k_lbl.text = "KILLS"
	PaperStyle.style_label(k_lbl, 12, GameState.COL_CARDBOARD_DARK, false)
	_kills_val_lbl = Label.new()
	_kills_val_lbl.text = "0"
	PaperStyle.style_label(_kills_val_lbl, 20, GameState.COL_RED_PRIMARY, true)
	kills_box.add_child(k_lbl)
	kills_box.add_child(_kills_val_lbl)
	stats_row.add_child(kills_box)

	var sep_lbl := Label.new()
	sep_lbl.text = "|"
	PaperStyle.style_label(sep_lbl, 16, GameState.COL_CARDBOARD, true)
	stats_row.add_child(sep_lbl)

	var caps_box := HBoxContainer.new()
	caps_box.add_theme_constant_override("separation", 5)
	var c_lbl := Label.new()
	c_lbl.text = "FLAGS"
	PaperStyle.style_label(c_lbl, 12, GameState.COL_CARDBOARD_DARK, false)
	_captures_val_lbl = Label.new()
	_captures_val_lbl.text = "0"
	PaperStyle.style_label(_captures_val_lbl, 20, GameState.COL_BLUE_PRIMARY, true)
	caps_box.add_child(c_lbl)
	caps_box.add_child(_captures_val_lbl)
	stats_row.add_child(caps_box)

	_stats_panel.add_child(stats_row)
	_root.add_child(_stats_panel)

	# --- 4. BOTTOM-CENTER PLAYER HEALTH CARD + SUPERPOWER PILL + FLAG CARRIER BANNER ---
	var bot_box := VBoxContainer.new()
	bot_box.anchor_left = 0.5
	bot_box.anchor_right = 0.5
	bot_box.anchor_top = 1.0
	bot_box.anchor_bottom = 1.0
	bot_box.offset_left = -170
	bot_box.offset_right = 170
	bot_box.offset_top = -168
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

	# Superpower Active Folded-Paper Pill (positioned cleanly right above HP bar)
	_powerup_banner = PanelContainer.new()
	_powerup_banner.name = "SuperpowerBanner"
	_powerup_banner.custom_minimum_size = Vector2(276, 42)
	_powerup_banner.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	_powerup_banner.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var p_sb := PaperStyle.make_card_style(GameState.COL_PAPER_CREAM, GameState.COL_GOLD, 14, 4, 7)
	p_sb.content_margin_top = 5
	p_sb.content_margin_bottom = 5
	p_sb.content_margin_left = 12
	p_sb.content_margin_right = 12
	_powerup_banner.add_theme_stylebox_override("panel", p_sb)

	var p_vb := VBoxContainer.new()
	p_vb.alignment = BoxContainer.ALIGNMENT_CENTER
	p_vb.add_theme_constant_override("separation", 4)
	p_vb.mouse_filter = Control.MOUSE_FILTER_IGNORE

	var p_top := HBoxContainer.new()
	p_top.alignment = BoxContainer.ALIGNMENT_CENTER
	p_top.add_theme_constant_override("separation", 7)
	p_top.mouse_filter = Control.MOUSE_FILTER_IGNORE

	_powerup_dot = Panel.new()
	_powerup_dot.custom_minimum_size = Vector2(12, 12)
	_powerup_dot.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	_powerup_dot.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var pd_sb := StyleBoxFlat.new()
	pd_sb.bg_color = GameState.COL_GOLD
	pd_sb.border_color = GameState.COL_PAPER_WHITE
	pd_sb.set_border_width_all(2)
	pd_sb.set_corner_radius_all(6)
	_powerup_dot.add_theme_stylebox_override("panel", pd_sb)
	p_top.add_child(_powerup_dot)

	_powerup_lbl = Label.new()
	_powerup_lbl.text = "IMMUNITY 5.0s"
	_powerup_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	PaperStyle.style_label(_powerup_lbl, 14, GameState.COL_DARK_INK, true)
	p_top.add_child(_powerup_lbl)
	p_vb.add_child(p_top)

	_powerup_bar_bg = Panel.new()
	_powerup_bar_bg.custom_minimum_size = Vector2(236, 9)
	_powerup_bar_bg.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	_powerup_bar_bg.clip_contents = true
	_powerup_bar_bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var pbg_sb := StyleBoxFlat.new()
	pbg_sb.bg_color = Color("#DFD5C3")
	pbg_sb.set_corner_radius_all(5)
	_powerup_bar_bg.add_theme_stylebox_override("panel", pbg_sb)

	_powerup_bar_fill = ColorRect.new()
	_powerup_bar_fill.color = GameState.COL_GOLD
	_powerup_bar_fill.position = Vector2(1, 1)
	_powerup_bar_fill.size = Vector2(234, 7)
	_powerup_bar_fill.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_powerup_bar_bg.add_child(_powerup_bar_fill)
	p_vb.add_child(_powerup_bar_bg)

	_powerup_banner.add_child(p_vb)
	_powerup_banner.visible = false
	bot_box.add_child(_powerup_banner)

	_hp_panel = PanelContainer.new()
	_hp_panel.custom_minimum_size = Vector2(276, 46)
	_hp_panel.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	_hp_panel.add_theme_stylebox_override("panel", PaperStyle.make_card_style(GameState.COL_PAPER_CREAM, GameState.COL_PAPER_WHITE, 14, 4, 7))
	var hp_row := HBoxContainer.new()
	hp_row.add_theme_constant_override("separation", 10)
	hp_row.alignment = BoxContainer.ALIGNMENT_CENTER

	var hp_tag := Label.new()
	hp_tag.text = "HP"
	PaperStyle.style_label(hp_tag, 16, GameState.COL_RED_PRIMARY, true)
	hp_row.add_child(hp_tag)

	_hp_bar_bg = Panel.new()
	_hp_bar_bg.custom_minimum_size = Vector2(165, 18)
	_hp_bar_bg.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	_hp_bar_bg.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	_hp_bar_bg.clip_contents = true
	var bg_sb := StyleBoxFlat.new()
	bg_sb.bg_color = Color("#DFD5C3")
	bg_sb.set_corner_radius_all(8)
	_hp_bar_bg.add_theme_stylebox_override("panel", bg_sb)

	_hp_bar_trail = ColorRect.new()
	_hp_bar_trail.color = GameState.COL_GOLD
	_hp_bar_trail.position = Vector2(2, 2)
	_hp_bar_trail.size = Vector2(161, 14)
	_hp_bar_bg.add_child(_hp_bar_trail)

	_hp_bar_fill = ColorRect.new()
	_hp_bar_fill.color = GameState.COL_RED_PRIMARY
	_hp_bar_fill.position = Vector2(2, 2)
	_hp_bar_fill.size = Vector2(161, 14)
	_hp_bar_bg.add_child(_hp_bar_fill)
	hp_row.add_child(_hp_bar_bg)

	_hp_lbl = Label.new()
	_hp_lbl.text = "100"
	_hp_lbl.custom_minimum_size = Vector2(36, 0)
	_hp_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	PaperStyle.style_label(_hp_lbl, 16, GameState.COL_DARK_INK, true)
	hp_row.add_child(_hp_lbl)
	_hp_panel.add_child(hp_row)
	bot_box.add_child(_hp_panel)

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

	# Left Movement Virtual Joystick (large 108px wheel & generous 332x310 thumb landing zone!)
	_move_stick = PaperJoystick.new()
	_move_stick.accent_color = GameState.COL_RED_PRIMARY
	_move_stick.is_aim_stick = false
	_move_stick.max_radius = 108.0
	_move_stick.knob_radius = 44.0
	_move_stick.deadzone = 0.08
	_move_stick.anchor_left = 0.0
	_move_stick.anchor_top = 1.0
	_move_stick.anchor_bottom = 1.0
	_move_stick.offset_left = 16
	_move_stick.offset_right = 348
	_move_stick.offset_top = -320
	_move_stick.offset_bottom = -10
	_move_stick.stick_changed.connect(func(v: Vector2, active: bool):
		if is_instance_valid(match_ctrl):
			match_ctrl.touch_move_vec = v
			match_ctrl.touch_move_active = active
	)
	_touch_layer.add_child(_move_stick)

	# Right Manual Aim & Fire Virtual Joystick (large 108px wheel + angular smoothing!)
	_aim_stick = PaperJoystick.new()
	_aim_stick.accent_color = GameState.COL_GOLD
	_aim_stick.is_aim_stick = true
	_aim_stick.max_radius = 108.0
	_aim_stick.knob_radius = 44.0
	_aim_stick.follow_thumb = false
	_aim_stick.manual_drag_threshold_px = 10.0
	_aim_stick.deadzone = 0.06
	_aim_stick.anchor_left = 1.0
	_aim_stick.anchor_right = 1.0
	_aim_stick.anchor_top = 1.0
	_aim_stick.anchor_bottom = 1.0
	_aim_stick.offset_left = -348
	_aim_stick.offset_right = -16
	_aim_stick.offset_top = -320
	_aim_stick.offset_bottom = -10
	_aim_stick.stick_pressed.connect(func():
		if is_instance_valid(match_ctrl):
			match_ctrl.notify_touch_aim_tap()
	)
	_aim_stick.stick_changed.connect(func(v: Vector2, active: bool):
		if is_instance_valid(match_ctrl):
			match_ctrl.touch_aim_vec = v
			match_ctrl.touch_aim_active = active
			match_ctrl.touch_firing = active
	)
	_touch_layer.add_child(_aim_stick)

	# Large Tactile Paper-Cut DASH / JUMP! Button (shifted cleanly above larger right aim wheel!)
	_dash_btn = Button.new()
	_dash_btn.text = "DASH"
	_dash_btn.anchor_left = 1.0
	_dash_btn.anchor_right = 1.0
	_dash_btn.anchor_top = 1.0
	_dash_btn.anchor_bottom = 1.0
	_dash_btn.offset_left = -144
	_dash_btn.offset_right = -32
	_dash_btn.offset_top = -418
	_dash_btn.offset_bottom = -342
	PaperStyle.style_button(_dash_btn, GameState.COL_RED_PRIMARY, GameState.COL_PAPER_WHITE, 18, 22)
	_dash_btn.gui_input.connect(func(ev: InputEvent):
		if ev is InputEventScreenTouch:
			var te := ev as InputEventScreenTouch
			if te.pressed and is_instance_valid(match_ctrl):
				match_ctrl.trigger_player_dash()
				_dash_btn.accept_event()
	)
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


func _make_killboard_wing(team: int) -> PanelContainer:
	var panel := PanelContainer.new()
	panel.custom_minimum_size = Vector2(278, 28)
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var bg_col := Color("#FCF3EA") if team == GameState.Team.RED else Color("#EEF5FD")
	var border_col := GameState.COL_RED_PRIMARY if team == GameState.Team.RED else GameState.COL_BLUE_PRIMARY
	var sb := PaperStyle.make_card_style(bg_col, border_col, 11, 2, 4)
	sb.shadow_offset = Vector2(0.0, 2.5)
	sb.content_margin_left = 10
	sb.content_margin_right = 10
	sb.content_margin_top = 2
	sb.content_margin_bottom = 2
	panel.add_theme_stylebox_override("panel", sb)

	var hb := HBoxContainer.new()
	hb.alignment = BoxContainer.ALIGNMENT_CENTER
	hb.add_theme_constant_override("separation", 6)
	hb.mouse_filter = Control.MOUSE_FILTER_IGNORE
	panel.add_child(hb)

	if team == GameState.Team.RED:
		_red_kill_box = hb
	else:
		_blue_kill_box = hb
	return panel


func _populate_kill_wing(box: HBoxContainer, entries: Array, team: int) -> void:
	if not is_instance_valid(box):
		return
	for child in box.get_children():
		child.queue_free()

	var display_entries := entries
	if display_entries.is_empty():
		if team == GameState.Team.RED:
			display_entries = [
				{"short": "YOU", "kills": 0, "is_player": true},
				{"short": "Pip", "kills": 0, "is_player": false},
				{"short": "Bram", "kills": 0, "is_player": false},
			]
		else:
			display_entries = [
				{"short": "Zed", "kills": 0, "is_player": false},
				{"short": "Nori", "kills": 0, "is_player": false},
				{"short": "Tuck", "kills": 0, "is_player": false},
			]

	var team_accent := GameState.COL_RED_PRIMARY if team == GameState.Team.RED else GameState.COL_BLUE_PRIMARY
	for idx in range(display_entries.size()):
		if idx > 0:
			var dot := Label.new()
			dot.text = "•"
			dot.mouse_filter = Control.MOUSE_FILTER_IGNORE
			PaperStyle.style_label(dot, 12, GameState.COL_CARDBOARD, false)
			box.add_child(dot)

		var e: Dictionary = display_entries[idx]
		var short_name := str(e.get("short", "???"))
		var kills_val := int(e.get("kills", 0))
		var is_pl := bool(e.get("is_player", false))

		if is_pl:
			var pill := PanelContainer.new()
			pill.mouse_filter = Control.MOUSE_FILTER_IGNORE
			var psb := StyleBoxFlat.new()
			psb.bg_color = GameState.COL_GOLD
			psb.border_color = GameState.COL_PAPER_WHITE
			psb.set_border_width_all(1)
			psb.set_corner_radius_all(7)
			psb.content_margin_left = 6
			psb.content_margin_right = 6
			psb.content_margin_top = 0
			psb.content_margin_bottom = 0
			pill.add_theme_stylebox_override("panel", psb)

			var pl_row := HBoxContainer.new()
			pl_row.add_theme_constant_override("separation", 4)
			pl_row.mouse_filter = Control.MOUSE_FILTER_IGNORE
			var n_lbl := Label.new()
			n_lbl.text = short_name
			n_lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
			PaperStyle.style_label(n_lbl, 12, GameState.COL_DARK_INK, true)
			n_lbl.remove_theme_color_override("font_shadow_color")
			var k_lbl := Label.new()
			k_lbl.text = str(kills_val)
			k_lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
			PaperStyle.style_label(k_lbl, 13, GameState.COL_RED_DARK, true)
			k_lbl.remove_theme_color_override("font_shadow_color")
			pl_row.add_child(n_lbl)
			pl_row.add_child(k_lbl)
			pill.add_child(pl_row)
			box.add_child(pill)
		else:
			var item_row := HBoxContainer.new()
			item_row.add_theme_constant_override("separation", 4)
			item_row.mouse_filter = Control.MOUSE_FILTER_IGNORE
			var n_lbl := Label.new()
			n_lbl.text = short_name
			n_lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
			PaperStyle.style_label(n_lbl, 12, GameState.COL_DARK_INK, false)
			n_lbl.remove_theme_color_override("font_shadow_color")
			var k_lbl := Label.new()
			k_lbl.text = str(kills_val)
			k_lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
			PaperStyle.style_label(k_lbl, 13, team_accent, true)
			k_lbl.remove_theme_color_override("font_shadow_color")
			item_row.add_child(n_lbl)
			item_row.add_child(k_lbl)
			box.add_child(item_row)


func _refresh_killboard_strip(red_entries: Array, blue_entries: Array, animate: bool) -> void:
	_populate_kill_wing(_red_kill_box, red_entries, GameState.Team.RED)
	_populate_kill_wing(_blue_kill_box, blue_entries, GameState.Team.BLUE)

	var red_sum := 0
	for e in red_entries:
		red_sum += int((e as Dictionary).get("kills", 0))
	var blue_sum := 0
	for e in blue_entries:
		blue_sum += int((e as Dictionary).get("kills", 0))

	if animate:
		if red_sum > _last_red_kills_sum and is_instance_valid(_red_kill_panel):
			_pulse_panel(_red_kill_panel)
		if blue_sum > _last_blue_kills_sum and is_instance_valid(_blue_kill_panel):
			_pulse_panel(_blue_kill_panel)

	_last_red_kills_sum = red_sum
	_last_blue_kills_sum = blue_sum


func _pulse_panel(panel: Control) -> void:
	panel.pivot_offset = panel.size * 0.5
	var tw := create_tween()
	tw.tween_property(panel, "scale", Vector2(1.06, 1.08), 0.08).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	tw.tween_property(panel, "scale", Vector2.ONE, 0.14).set_trans(Tween.TRANS_SINE)


func _make_team_score_card(team: int) -> PanelContainer:
	var panel := PanelContainer.new()
	panel.custom_minimum_size = Vector2(215, 58)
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
	GameState.player_stats_changed.connect(_on_player_stats_changed)
	GameState.roster_kills_changed.connect(_on_roster_kills_changed)
	GameState.player_powerup_changed.connect(_on_player_powerup_changed)


func _on_roster_kills_changed(red_entries: Array, blue_entries: Array) -> void:
	_refresh_killboard_strip(red_entries, blue_entries, true)


func _on_player_powerup_changed(powerup_id: String, label: String, time_left: float, duration: float, accent: Color) -> void:
	var is_active := (not powerup_id.is_empty()) and time_left > 0.01
	var newly_activated := is_active and (powerup_id != _active_powerup_id)

	_active_powerup_id = powerup_id if is_active else ""
	_powerup_time_left = maxf(0.0, time_left) if is_active else 0.0
	_powerup_duration = maxf(0.05, duration)
	_powerup_accent = accent

	if is_instance_valid(_powerup_banner):
		_powerup_banner.visible = is_active
		if is_active:
			_powerup_lbl.text = "%s  %.1fs" % [label, _powerup_time_left]
			var p_sb := PaperStyle.make_card_style(GameState.COL_PAPER_CREAM, accent, 14, 4, 7)
			p_sb.content_margin_top = 5
			p_sb.content_margin_bottom = 5
			p_sb.content_margin_left = 12
			p_sb.content_margin_right = 12
			_powerup_banner.add_theme_stylebox_override("panel", p_sb)

			var pd_sb := StyleBoxFlat.new()
			pd_sb.bg_color = accent
			pd_sb.border_color = GameState.COL_PAPER_WHITE
			pd_sb.set_border_width_all(2)
			pd_sb.set_corner_radius_all(6)
			_powerup_dot.add_theme_stylebox_override("panel", pd_sb)

			_powerup_bar_fill.color = accent
			var pct := clampf(_powerup_time_left / _powerup_duration, 0.0, 1.0)
			var track_w := maxf(0.0, (_powerup_bar_bg.size.x if _powerup_bar_bg.size.x > 10.0 else 236.0) - 2.0)
			_powerup_bar_fill.size.x = track_w * pct
			_powerup_banner.modulate = Color.WHITE

			if newly_activated:
				_pulse_panel(_powerup_banner)

	_set_dash_jump_style(is_active and powerup_id == "OBSTACLE_JUMP")


func _set_dash_jump_style(is_jump: bool) -> void:
	if not is_instance_valid(_dash_btn) or _is_jump_btn_styled == is_jump:
		return
	_is_jump_btn_styled = is_jump
	if is_jump:
		_dash_btn.text = "JUMP!"
		var mint_col := Color("#2FB882")
		PaperStyle.style_button(_dash_btn, mint_col, GameState.COL_PAPER_WHITE, 19, 22)
		# Golden cardstock border highlight so mobile players instantly spot Obstacle Jump!
		for state_name in ["normal", "hover", "pressed"]:
			var sb := (_dash_btn.get_theme_stylebox(state_name) as StyleBoxFlat).duplicate() as StyleBoxFlat
			sb.border_color = GameState.COL_GOLD
			sb.set_border_width_all(5)
			_dash_btn.add_theme_stylebox_override(state_name, sb)
		_pulse_panel(_dash_btn)
	else:
		_dash_btn.text = "DASH"
		PaperStyle.style_button(_dash_btn, GameState.COL_RED_PRIMARY, GameState.COL_PAPER_WHITE, 18, 22)


func _on_player_stats_changed(kills: int, captures: int) -> void:
	if is_instance_valid(_kills_val_lbl):
		_kills_val_lbl.text = str(kills)
	if is_instance_valid(_captures_val_lbl):
		_captures_val_lbl.text = str(captures)
	if is_instance_valid(_stats_panel) and (kills > 0 or captures > 0):
		_stats_panel.pivot_offset = _stats_panel.size * 0.5
		var tw := create_tween()
		tw.tween_property(_stats_panel, "scale", Vector2(1.09, 1.09), 0.09).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
		tw.tween_property(_stats_panel, "scale", Vector2.ONE, 0.14).set_trans(Tween.TRANS_SINE)


func _on_phase_changed(p: int) -> void:
	_root.visible = (p == GameState.MatchPhase.PLAYING)
	_touch_layer.visible = GameState.show_touch_controls
	if p != GameState.MatchPhase.PLAYING:
		_move_stick.reset_stick()
		_aim_stick.reset_stick()
		_hp_flash_timer = 0.0
		_damage_flash_frame.modulate.a = 0.0
		_reticle_overlay.update_reticle(false, Vector2.ZERO, false, 0.0)
		_active_powerup_id = ""
		_powerup_time_left = 0.0
		if is_instance_valid(_powerup_banner):
			_powerup_banner.visible = false
		_set_dash_jump_style(false)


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


func _get_hp_track_width() -> float:
	if is_instance_valid(_hp_bar_bg) and _hp_bar_bg.size.x > 10.0:
		return maxf(0.0, _hp_bar_bg.size.x - 4.0)
	return 161.0


func _on_player_hud_updated(hp: float, max_hp: float, dash_ratio: float, carrying: bool, respawn_left: float) -> void:
	var safe_max := maxf(1.0, max_hp)
	var hp_clamped := clampf(hp, 0.0, safe_max)
	var pct := hp_clamped / safe_max
	var track_w := _get_hp_track_width()

	if hp_clamped < _last_hp - 0.5:
		_hp_flash_timer = 0.36
		_hp_trail_pct = maxf(_hp_trail_pct, _hp_pct)
	elif hp_clamped > _last_hp + 1.0:
		_hp_trail_pct = pct

	_last_hp = hp_clamped
	_hp_pct = pct

	_hp_bar_fill.size.x = track_w * pct
	_hp_bar_fill.visible = pct > 0.001
	_hp_bar_trail.size.x = track_w * maxf(pct, _hp_trail_pct)
	_hp_bar_trail.visible = _hp_trail_pct > 0.001
	_hp_lbl.text = str(int(ceil(hp_clamped)))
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
	_hud_anim_time += delta

	if _feed_timer > 0.0:
		_feed_timer -= delta
		if _feed_timer <= 0.0:
			_feed_panel.visible = false

	# Gentle pulse on superpower pill during final 1.5s countdown
	if is_instance_valid(_powerup_banner) and _powerup_banner.visible:
		if _powerup_time_left > 0.0 and _powerup_time_left < 1.5:
			var warn_p := 0.86 + 0.14 * sin(_hud_anim_time * 14.0)
			_powerup_banner.modulate = Color(1.0, 1.0, 1.0, warn_p)
		else:
			_powerup_banner.modulate = Color.WHITE

	# Animate HP damage flash, trailing damage chunk, and low-HP warning pulse
	if _hp_flash_timer > 0.0:
		_hp_flash_timer = maxf(0.0, _hp_flash_timer - delta)
	if _hp_trail_pct > _hp_pct:
		_hp_trail_pct = move_toward(_hp_trail_pct, _hp_pct, delta * 0.65)
	else:
		_hp_trail_pct = _hp_pct

	var track_w := _get_hp_track_width()
	_hp_bar_fill.size.x = track_w * _hp_pct
	_hp_bar_trail.size.x = track_w * _hp_trail_pct
	_hp_bar_trail.visible = _hp_trail_pct > 0.001

	var flash_t := clampf(_hp_flash_timer / 0.36, 0.0, 1.0)
	var base_hp_col := GameState.COL_RED_PRIMARY
	if _hp_pct < 0.35 and _hp_pct > 0.0:
		var warn := 0.5 + 0.5 * sin(_hud_anim_time * 11.0)
		base_hp_col = GameState.COL_RED_DARK.lerp(Color("#FF5A36"), warn)
	_hp_bar_fill.color = base_hp_col.lerp(GameState.COL_PAPER_WHITE, flash_t * 0.82)
	_hp_panel.modulate = Color.WHITE.lerp(Color(1.0, 0.86, 0.82, 1.0), flash_t * 0.75)
	_damage_flash_frame.modulate.a = flash_t * 0.62

	if not _root.visible or not is_instance_valid(match_ctrl) or not is_instance_valid(match_ctrl.camera_rig):
		return

	var cam := match_ctrl.camera_rig.camera
	var vp_size := get_viewport().get_visible_rect().size

	# Update Target Reticle & Right Aim Stick visual feedback (reflects pure manual ray on-target!)
	var locked_t := match_ctrl.get_aim_target()
	var preview_t := match_ctrl.get_preview_target()
	var manual_hit_raw: Variant = match_ctrl.get("_manual_aim_hit_enemy")
	var manual_hit: Fighter = manual_hit_raw as Fighter if (manual_hit_raw is Fighter and is_instance_valid(manual_hit_raw) and (manual_hit_raw as Fighter).is_alive) else null
	var on_target: Fighter = locked_t if locked_t != null else manual_hit
	_aim_stick.set_aim_feedback(on_target != null, preview_t != null)

	var reticle_target: Fighter = on_target if on_target != null else (preview_t if GameState.show_touch_controls else null)
	if is_instance_valid(reticle_target) and cam != null:
		var world_p := reticle_target.global_position + Vector3(0.0, 0.95, 0.0)
		if not cam.is_position_behind(world_p):
			var sp := cam.unproject_position(world_p)
			_reticle_overlay.update_reticle(true, sp, on_target != null, _hud_anim_time)
		else:
			_reticle_overlay.update_reticle(false, Vector2.ZERO, false, _hud_anim_time)
	else:
		_reticle_overlay.update_reticle(false, Vector2.ZERO, false, _hud_anim_time)

	# Update clean edge-clamped offscreen flag indicators!
	var pad := Vector2(68.0, 116.0)
	for i in range(2):
		var fl := match_ctrl.get_flag(i)
		var ptr := _flag_pointers[i]
		if not is_instance_valid(fl) or cam == null:
			ptr.visible = false
			continue
		var sp := cam.unproject_position(fl.global_position + Vector3(0.0, 1.8, 0.0))
		var behind := cam.is_position_behind(fl.global_position + Vector3(0.0, 1.8, 0.0))
		var on_screen := (not behind) and sp.x >= 40.0 and sp.x <= vp_size.x - 40.0 and sp.y >= 112.0 and sp.y <= vp_size.y - 40.0
		if on_screen:
			ptr.visible = false
		else:
			ptr.visible = true
			if behind:
				sp = vp_size - sp
			var max_y := vp_size.y - (468.0 if GameState.show_touch_controls else 95.0)
			var clamped := Vector2(
				clampf(sp.x, pad.x, vp_size.x - pad.x - ptr.size.x),
				clampf(sp.y, 116.0, maxf(130.0, max_y))
			)
			ptr.position = clamped
