class_name MenuController
extends CanvasLayer

## Handcrafted Paper-Craft Title Screen, Pause Menu, and Victory/Defeat Summary.
## Sits cleanly over the live sunlit 3D papercraft arena diorama!

var match_ctrl: MatchController

var _title_overlay: Control
var _pause_overlay: Control
var _victory_overlay: Control

var _diff_buttons: Array[Button] = []
var _vic_title_lbl: Label
var _vic_score_lbl: Label
var _vic_stats_lbl: Label
var _vic_card: PanelContainer
var _vic_red_roster_box: VBoxContainer
var _vic_blue_roster_box: VBoxContainer


func setup(p_match: MatchController) -> void:
	match_ctrl = p_match
	layer = 20
	_build_title_overlay()
	_build_pause_overlay()
	_build_victory_overlay()
	GameState.match_phase_changed.connect(_on_phase_changed)
	_on_phase_changed(GameState.phase)


func _build_title_overlay() -> void:
	_title_overlay = Control.new()
	_title_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(_title_overlay)

	# Subtle warm vignette scrim along bottom/edges while keeping the sunlit diorama brightly visible!
	var scrim := ColorRect.new()
	scrim.set_anchors_preset(Control.PRESET_FULL_RECT)
	scrim.color = Color(0.14, 0.10, 0.06, 0.18)
	scrim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_title_overlay.add_child(scrim)

	var center := CenterContainer.new()
	center.set_anchors_preset(Control.PRESET_FULL_RECT)
	_title_overlay.add_child(center)

	var card := PanelContainer.new()
	card.custom_minimum_size = Vector2(540, 410)
	card.add_theme_stylebox_override("panel", PaperStyle.make_card_style(Color(0.97, 0.94, 0.88, 0.96), GameState.COL_PAPER_WHITE, 26, 6, 18))
	center.add_child(card)

	var vb := VBoxContainer.new()
	vb.alignment = BoxContainer.ALIGNMENT_CENTER
	vb.add_theme_constant_override("separation", 14)
	card.add_child(vb)

	# Team Ribbon Pill
	var pill := PanelContainer.new()
	pill.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	pill.add_theme_stylebox_override("panel", PaperStyle.make_card_style(GameState.COL_GOLD, GameState.COL_PAPER_WHITE, 14, 3, 4))
	var plbl := Label.new()
	plbl.text = "3v3 PAPER-CRAFT PAINTBALL"
	PaperStyle.style_label(plbl, 14, GameState.COL_DARK_INK, true)
	pill.add_child(plbl)
	vb.add_child(pill)

	# Hero Title
	var title := Label.new()
	title.text = "CAPTURE THE FLAG"
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	PaperStyle.style_label(title, 46, GameState.COL_RED_PRIMARY, true)
	vb.add_child(title)

	var sub := Label.new()
	sub.text = "Grab the Cobalt Flag, splatter rivals with paintballs, and bring it home!"
	sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	sub.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	PaperStyle.style_label(sub, 16, GameState.COL_DARK_INK, false)
	vb.add_child(sub)

	# Difficulty Paper Pill Row
	var diff_row := HBoxContainer.new()
	diff_row.alignment = BoxContainer.ALIGNMENT_CENTER
	diff_row.add_theme_constant_override("separation", 10)
	var diff_names := ["CHILL", "STANDARD", "PRO"]
	for i in range(3):
		var db := Button.new()
		db.text = diff_names[i]
		db.custom_minimum_size = Vector2(118, 42)
		var idx := i
		db.pressed.connect(func():
			AudioManager.play_sfx("ui_click", -7.0)
			GameState.difficulty = idx
			_refresh_diff_buttons()
		)
		diff_row.add_child(db)
		_diff_buttons.append(db)
	vb.add_child(diff_row)
	_refresh_diff_buttons()

	# Big Tactile Play Button
	var play_btn := Button.new()
	play_btn.text = "PLAY 3v3 MATCH"
	play_btn.custom_minimum_size = Vector2(300, 62)
	play_btn.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	PaperStyle.style_button(play_btn, GameState.COL_RED_PRIMARY, GameState.COL_PAPER_WHITE, 26, 20)
	play_btn.pressed.connect(func():
		AudioManager.play_sfx("ui_click", -5.0)
		match_ctrl.start_new_match()
	)
	vb.add_child(play_btn)

	# Mobile & Desktop Control Tip
	var tip := Label.new()
	tip.text = "Mobile: Twin-Stick + DASH   |   Desktop: WASD + Mouse + Space"
	tip.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	PaperStyle.style_label(tip, 13, GameState.COL_CARDBOARD_DARK, false)
	vb.add_child(tip)


func _refresh_diff_buttons() -> void:
	for i in range(_diff_buttons.size()):
		var active := (i == GameState.difficulty)
		var col := GameState.COL_BLUE_PRIMARY if active else GameState.COL_CARDBOARD
		PaperStyle.style_button(_diff_buttons[i], col, GameState.COL_PAPER_WHITE, 15, 14)


func _build_pause_overlay() -> void:
	_pause_overlay = Control.new()
	_pause_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(_pause_overlay)

	var scrim := ColorRect.new()
	scrim.set_anchors_preset(Control.PRESET_FULL_RECT)
	scrim.color = Color(0.10, 0.08, 0.06, 0.48)
	_pause_overlay.add_child(scrim)

	var center := CenterContainer.new()
	center.set_anchors_preset(Control.PRESET_FULL_RECT)
	_pause_overlay.add_child(center)

	var card := PanelContainer.new()
	card.custom_minimum_size = Vector2(360, 290)
	card.add_theme_stylebox_override("panel", PaperStyle.make_card_style(GameState.COL_PAPER_CREAM, GameState.COL_PAPER_WHITE, 22, 5, 14))
	center.add_child(card)

	var vb := VBoxContainer.new()
	vb.alignment = BoxContainer.ALIGNMENT_CENTER
	vb.add_theme_constant_override("separation", 14)
	card.add_child(vb)

	var hdr := Label.new()
	hdr.text = "MATCH PAUSED"
	hdr.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	PaperStyle.style_label(hdr, 32, GameState.COL_DARK_INK, true)
	vb.add_child(hdr)

	var resume_btn := Button.new()
	resume_btn.text = "RESUME"
	resume_btn.custom_minimum_size = Vector2(230, 50)
	resume_btn.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	PaperStyle.style_button(resume_btn, GameState.COL_FOLIAGE_MID, GameState.COL_PAPER_WHITE, 20, 16)
	resume_btn.pressed.connect(func():
		AudioManager.play_sfx("ui_click", -6.0)
		match_ctrl.set_paused(false)
	)
	vb.add_child(resume_btn)

	var restart_btn := Button.new()
	restart_btn.text = "RESTART MATCH"
	restart_btn.custom_minimum_size = Vector2(230, 48)
	restart_btn.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	PaperStyle.style_button(restart_btn, GameState.COL_BLUE_PRIMARY, GameState.COL_PAPER_WHITE, 18, 16)
	restart_btn.pressed.connect(func():
		AudioManager.play_sfx("ui_click", -6.0)
		match_ctrl.start_new_match()
	)
	vb.add_child(restart_btn)

	var title_btn := Button.new()
	title_btn.text = "MAIN TITLE"
	title_btn.custom_minimum_size = Vector2(230, 46)
	title_btn.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	PaperStyle.style_button(title_btn, GameState.COL_CARDBOARD, GameState.COL_PAPER_WHITE, 17, 16)
	title_btn.pressed.connect(func():
		AudioManager.play_sfx("ui_click", -6.0)
		match_ctrl.return_to_title()
	)
	vb.add_child(title_btn)


func _build_victory_overlay() -> void:
	_victory_overlay = Control.new()
	_victory_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(_victory_overlay)

	var scrim := ColorRect.new()
	scrim.set_anchors_preset(Control.PRESET_FULL_RECT)
	scrim.color = Color(0.10, 0.08, 0.06, 0.42)
	_victory_overlay.add_child(scrim)

	var center := CenterContainer.new()
	center.set_anchors_preset(Control.PRESET_FULL_RECT)
	_victory_overlay.add_child(center)

	_vic_card = PanelContainer.new()
	_vic_card.custom_minimum_size = Vector2(540, 438)
	_vic_card.add_theme_stylebox_override("panel", PaperStyle.make_card_style(GameState.COL_PAPER_CREAM, GameState.COL_GOLD, 24, 6, 16))
	center.add_child(_vic_card)

	var vb := VBoxContainer.new()
	vb.alignment = BoxContainer.ALIGNMENT_CENTER
	vb.add_theme_constant_override("separation", 12)
	_vic_card.add_child(vb)

	_vic_title_lbl = Label.new()
	_vic_title_lbl.text = "CORAL TEAM WINS!"
	_vic_title_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	PaperStyle.style_label(_vic_title_lbl, 38, GameState.COL_RED_PRIMARY, true)
	vb.add_child(_vic_title_lbl)

	_vic_score_lbl = Label.new()
	_vic_score_lbl.text = "CORAL 3  -  1 COBALT"
	_vic_score_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	PaperStyle.style_label(_vic_score_lbl, 24, GameState.COL_DARK_INK, true)
	vb.add_child(_vic_score_lbl)

	_vic_stats_lbl = Label.new()
	_vic_stats_lbl.text = "Kills: 0   |   Flags Captured: 0   |   Returns: 0"
	_vic_stats_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	PaperStyle.style_label(_vic_stats_lbl, 15, GameState.COL_CARDBOARD_DARK, false)
	vb.add_child(_vic_stats_lbl)

	# All 6 Players' Final Kills Scoreboard (Coral vs Cobalt)
	var roster_row := HBoxContainer.new()
	roster_row.alignment = BoxContainer.ALIGNMENT_CENTER
	roster_row.add_theme_constant_override("separation", 14)

	var red_panel := _make_victory_roster_card(GameState.Team.RED)
	var blue_panel := _make_victory_roster_card(GameState.Team.BLUE)
	roster_row.add_child(red_panel)
	roster_row.add_child(blue_panel)
	vb.add_child(roster_row)

	var btn_row := HBoxContainer.new()
	btn_row.alignment = BoxContainer.ALIGNMENT_CENTER
	btn_row.add_theme_constant_override("separation", 14)

	var again_btn := Button.new()
	again_btn.text = "PLAY AGAIN"
	again_btn.custom_minimum_size = Vector2(190, 54)
	PaperStyle.style_button(again_btn, GameState.COL_RED_PRIMARY, GameState.COL_PAPER_WHITE, 20, 18)
	again_btn.pressed.connect(func():
		AudioManager.play_sfx("ui_click", -5.0)
		match_ctrl.start_new_match()
	)
	btn_row.add_child(again_btn)

	var home_btn := Button.new()
	home_btn.text = "TITLE"
	home_btn.custom_minimum_size = Vector2(130, 54)
	PaperStyle.style_button(home_btn, GameState.COL_CARDBOARD, GameState.COL_PAPER_WHITE, 19, 18)
	home_btn.pressed.connect(func():
		AudioManager.play_sfx("ui_click", -5.0)
		match_ctrl.return_to_title()
	)
	btn_row.add_child(home_btn)

	vb.add_child(btn_row)


func _make_victory_roster_card(team: int) -> PanelContainer:
	var panel := PanelContainer.new()
	panel.custom_minimum_size = Vector2(226, 118)
	var bg_col := Color("#FCF3EA") if team == GameState.Team.RED else Color("#EEF5FD")
	var accent := GameState.get_team_color(team)
	var sb := PaperStyle.make_card_style(bg_col, accent, 14, 3, 5)
	sb.content_margin_left = 12
	sb.content_margin_right = 12
	sb.content_margin_top = 8
	sb.content_margin_bottom = 8
	panel.add_theme_stylebox_override("panel", sb)

	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 4)
	panel.add_child(vb)

	if team == GameState.Team.RED:
		_vic_red_roster_box = vb
	else:
		_vic_blue_roster_box = vb
	return panel


func _populate_victory_roster(box: VBoxContainer, entries: Array, team: int) -> void:
	if not is_instance_valid(box):
		return
	for child in box.get_children():
		child.queue_free()

	var accent := GameState.get_team_color(team)
	var hdr := Label.new()
	hdr.text = "%s SQUAD KILLS" % GameState.get_team_name(team)
	hdr.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	PaperStyle.style_label(hdr, 12, accent, true)
	hdr.remove_theme_color_override("font_shadow_color")
	box.add_child(hdr)

	var display_entries := entries
	if display_entries.is_empty():
		if team == GameState.Team.RED:
			display_entries = [
				{"short": "YOU", "kills": GameState.player_tags, "is_player": true},
				{"short": "Pip", "kills": 0, "is_player": false},
				{"short": "Bram", "kills": 0, "is_player": false},
			]
		else:
			display_entries = [
				{"short": "Zed", "kills": 0, "is_player": false},
				{"short": "Nori", "kills": 0, "is_player": false},
				{"short": "Tuck", "kills": 0, "is_player": false},
			]

	for item in display_entries:
		var e: Dictionary = item
		var is_pl := bool(e.get("is_player", false))
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 8)

		var name_lbl := Label.new()
		name_lbl.text = str(e.get("short", "???")) + (" ★" if is_pl else "")
		name_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		PaperStyle.style_label(name_lbl, 15, GameState.COL_RED_DARK if is_pl else GameState.COL_DARK_INK, is_pl)
		name_lbl.remove_theme_color_override("font_shadow_color")

		var kills_lbl := Label.new()
		kills_lbl.text = "%d" % int(e.get("kills", 0))
		kills_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		PaperStyle.style_label(kills_lbl, 16, GameState.COL_GOLD.darkened(0.25) if is_pl else accent, true)
		kills_lbl.remove_theme_color_override("font_shadow_color")

		row.add_child(name_lbl)
		row.add_child(kills_lbl)
		box.add_child(row)


func _on_phase_changed(p: int) -> void:
	_title_overlay.visible = (p == GameState.MatchPhase.TITLE)
	_pause_overlay.visible = (p == GameState.MatchPhase.PAUSED)
	_victory_overlay.visible = (p == GameState.MatchPhase.VICTORY)
	if p == GameState.MatchPhase.VICTORY:
		var red_won := (GameState.winner_team == GameState.Team.RED)
		_vic_title_lbl.text = "CORAL VICTORY!" if red_won else "COBALT WINS!"
		_vic_title_lbl.add_theme_color_override("font_color", GameState.COL_RED_PRIMARY if red_won else GameState.COL_BLUE_PRIMARY)
		_vic_score_lbl.text = "CORAL  %d   -   %d  COBALT" % [GameState.scores[0], GameState.scores[1]]
		_vic_stats_lbl.text = "Your Kills: %d   |   Flags Captured: %d   |   Returns: %d   |   Team Kills: %d - %d" % [
			GameState.player_tags, GameState.player_captures, GameState.player_returns,
			GameState.red_total_tags, GameState.blue_total_tags
		]
		_populate_victory_roster(_vic_red_roster_box, GameState.red_roster_stats, GameState.Team.RED)
		_populate_victory_roster(_vic_blue_roster_box, GameState.blue_roster_stats, GameState.Team.BLUE)
