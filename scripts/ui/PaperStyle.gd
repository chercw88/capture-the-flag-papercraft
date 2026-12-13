class_name PaperStyle
extends RefCounted

## Cohesive Paper-Craft UI Style Factory.
## Produces tactile die-cut cardstock panels, buttons, badges, and rounded fonts
## matching the 3D tabletop diorama palette.

static func display_font() -> Font:
	return GameState.font_display


static func body_font() -> Font:
	return GameState.font_body


static func make_card_style(
	bg_color: Color = GameState.COL_PAPER_CREAM,
	border_color: Color = GameState.COL_PAPER_WHITE,
	radius: int = 16,
	border_w: int = 4,
	shadow_size: int = 8
) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg_color
	sb.border_color = border_color
	sb.set_border_width_all(border_w)
	sb.set_corner_radius_all(radius)
	sb.shadow_color = Color(0.14, 0.10, 0.07, 0.34)
	sb.shadow_size = shadow_size
	sb.shadow_offset = Vector2(0.0, 5.0)
	sb.content_margin_left = 14
	sb.content_margin_right = 14
	sb.content_margin_top = 8
	sb.content_margin_bottom = 8
	return sb


static func style_button(
	btn: Button,
	bg_color: Color,
	text_color: Color = GameState.COL_PAPER_WHITE,
	font_size: int = 22,
	radius: int = 16
) -> void:
	btn.add_theme_font_override("font", display_font())
	btn.add_theme_font_size_override("font_size", font_size)
	btn.add_theme_color_override("font_color", text_color)
	btn.add_theme_color_override("font_hover_color", text_color)
	btn.add_theme_color_override("font_pressed_color", text_color)
	btn.focus_mode = Control.FOCUS_NONE

	var normal := make_card_style(bg_color, GameState.COL_PAPER_WHITE, radius, 4, 8)
	var hover := make_card_style(bg_color.lightened(0.08), GameState.COL_PAPER_WHITE, radius, 4, 10)
	var pressed := make_card_style(bg_color.darkened(0.10), GameState.COL_PAPER_WHITE, radius, 4, 3)
	pressed.shadow_offset = Vector2(0.0, 2.0)

	btn.add_theme_stylebox_override("normal", normal)
	btn.add_theme_stylebox_override("hover", hover)
	btn.add_theme_stylebox_override("pressed", pressed)
	btn.add_theme_stylebox_override("disabled", make_card_style(bg_color.darkened(0.35), GameState.COL_PAPER_CREAM, radius, 3, 2))


static func style_label(lbl: Label, size: int = 20, col: Color = GameState.COL_DARK_INK, use_display: bool = true) -> void:
	lbl.add_theme_font_override("font", display_font() if use_display else body_font())
	lbl.add_theme_font_size_override("font_size", size)
	lbl.add_theme_color_override("font_color", col)
	lbl.add_theme_color_override("font_shadow_color", Color(0.12, 0.09, 0.06, 0.28))
	lbl.add_theme_constant_override("shadow_offset_x", 0)
	lbl.add_theme_constant_override("shadow_offset_y", 2)
